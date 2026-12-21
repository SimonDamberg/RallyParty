import * as THREE from 'three';
import { makeScene, rankBy, addGrass, addBoards } from './common.js';
import { Arena } from './arena.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { asphaltTexture, bannerTexture, checkerTexture, glowTexture } from '../world/textures.js';

const LENGTH = 60;
const LANE = 3.2;
const TIME_LIMIT = 25;
const TAP_BOOST = 1.8;
const DRAG = 2;
const MAX_V = 22;

class DragRace {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera, lights } = makeScene({ shadowSize: 40 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(LENGTH / 2 + 10, 40, 24);
    lights.sun.target.position.set(LENGTH / 2, 0, 0);
    const n = ctx.players.length;
    const width = n * LANE;

    addGrass(scene);
    // Strip
    const tex = asphaltTexture().clone();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set((LENGTH + 30) / 6, (width + 3) / 6);
    tex.needsUpdate = true;
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(LENGTH + 30, width + 3),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
    );
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(LENGTH / 2 + 5, 0, 0);
    strip.receiveShadow = true;
    scene.add(strip);
    const paint = new THREE.MeshStandardMaterial({ color: '#bdb6ae', roughness: 0.95 });
    const flat = (w, d, x, z, mat = paint) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.01, z);
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    // lane dividers (dashed) and edge lines
    for (let i = 0; i <= n; i++) {
      const z = -width / 2 + i * LANE;
      if (i === 0 || i === n) flat(LENGTH + 30, 0.16, LENGTH / 2 + 5, z);
      else for (let x = -8; x < LENGTH + 18; x += 4) flat(2, 0.12, x + 1, z);
    }
    // Start line and chequered finish
    flat(0.4, width, 0, 0);
    const fin = flat(1.6, width, LENGTH, 0, new THREE.MeshStandardMaterial({ map: checkerTexture(8), roughness: 0.8 }));
    fin.material.map = checkerTexture(8);
    // Kerbs along both sides
    const kerbMats = [
      new THREE.MeshStandardMaterial({ color: palette.brand[500], roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.6 }),
    ];
    const kerbGeo = new THREE.BoxGeometry(1.2, 0.08, 0.6);
    for (const side of [-1, 1]) {
      for (let k = 0, x = -14; x < LENGTH + 20; x += 1.2, k++) {
        const m = new THREE.Mesh(kerbGeo, kerbMats[k % 2]);
        m.position.set(x, 0.03, side * (width / 2 + 1.8));
        scene.add(m);
      }
    }
    addBoards(scene, { z: -width / 2 - 4, from: -12, to: LENGTH + 20 });
    if (!ctx.sim) this.dress(width);

    // Finish gantry
    const gantry = new THREE.MeshStandardMaterial({ color: palette.carbon[700], metalness: 0.6, roughness: 0.4 });
    for (const z of [-width / 2 - 2.6, width / 2 + 2.6]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6, 0.45), gantry);
      pole.position.set(LENGTH, 3, z);
      pole.castShadow = true;
      scene.add(pole);
    }
    const textMat = new THREE.MeshBasicMaterial({ map: bannerTexture('FINISH', { bg: palette.brand[600], accent: palette.gold[400], w: 512, h: 96 }) });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.4, width + 5.6), [textMat, textMat, gantry, gantry, gantry, gantry]);
    banner.position.set(LENGTH, 5.6, 0);
    banner.castShadow = true;
    scene.add(banner);

    // Start "tree": a post with lights per lane
    const tree = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.6, 0.3), gantry);
    post.position.y = 1.8;
    tree.add(post);
    this.treeLamps = [];
    for (let i = 0; i < 3; i++) {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 16, 12),
        new THREE.MeshStandardMaterial({ color: '#331a14', emissive: palette.flag.yellow, emissiveIntensity: 0 }),
      );
      lamp.position.set(0.15, 2.4 + i * 0.5, 0);
      tree.add(lamp);
      this.treeLamps.push(lamp);
    }
    const green = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#0c2a1b', emissive: palette.flag.green, emissiveIntensity: 0 }),
    );
    green.position.set(0.15, 1.8, 0);
    tree.add(green);
    this.treeLamps.push(green);
    tree.position.set(1.5, 0, width / 2 + 2.6);
    scene.add(tree);

    const flameTex = glowTexture();
    this.racers = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.2 });
      mesh.position.set(-1.6, 0, this.laneZ(i));
      mesh.rotation.y = Math.PI / 2; // nose to +x
      scene.add(mesh);
      // exhaust flame at the rear
      const flame = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: flameTex, color: '#ff8a2a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      flame.position.set(0, 0.42, -1.45);
      flame.scale.setScalar(0.01);
      mesh.add(flame);
      const core = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: flameTex, color: '#8fc4ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      core.position.set(0, 0.42, -1.3);
      core.scale.setScalar(0.01);
      mesh.add(core);
      return { p, mesh, flame, core, heat: 0, x: -1.6, v: 0, taps: 0, finished: null };
    });
    this.time = 0;
    this.camX = 0;
    this.setTree(0);
    this.updateCamera(1);
  }

  laneZ(i) {
    const n = this.ctx.players.length;
    return (i - (n - 1) / 2) * LANE;
  }

  /**
   * Grandstands behind the boards all the way down the strip, team tents and flags between
   * them, fans behind the near kerb, trees, hills and balloons beyond.
   */
  dress(width) {
    const W = width / 2;
    const A = new Arena(this.scene, { seed: 9 });
    for (let x = -12; x <= LENGTH + 20; x += 3) A.keep(x, -W - 4, 1.2);
    for (const x of [5, 25, 45]) A.stand(x, -W - 7.5, 0, 1, 16);
    A.tent(-9, -W - 7.5, 0.2, 1, { w: 4.4, d: 3.8 }).tent(LENGTH + 4, -W - 8, -0.2, 1, { w: 4.4, d: 3.8, color: '#4b86c7' });
    for (const x of [15, 35, 55]) A.flag(x, -W - 6.2, { color: x === 35 ? '#f0c34a' : null, h: 6 });
    // the near side: fans behind the kerb, tyre stacks at the start
    for (const x of [-6, 12, 30, 48, 66]) A.people(x, W + 3.9, { n: 9, spread: 2, fx: 0, fz: -1, flags: 0.35 });
    A.tyres(-11, W + 3.4, { n: 3, cluster: 3, band: '#e4503f' }).tyres(LENGTH + 12, W + 3.4, { n: 3, cluster: 2 });
    A.balloon(-6, 18, -W - 52).balloon(38, 22, -W - 70, { s: 0.9 }).balloon(78, 19, -W - 58);
    A.windmill(-30, -W - 34, 1, 1).barn(96, -W - 36, -1, 1);
    A.scatter({ x0: -45, x1: LENGTH + 70, z0: -W - 70, z1: -W - 14.5, density: 0.9, hills: 6, flowers: 18 });
    A.scatter({ x0: -45, x1: LENGTH + 70, z0: W + 7.5, z1: W + 22, density: 0.6, mix: [0.2, 0.6, 0.2], flowers: 24 });
    A.clouds(7, { x0: -60, x1: LENGTH + 90, z0: -W - 120, z1: -W - 60, y: [17, 27] });
    A.done();
  }

  setTree(k) {
    // k = number of amber lights lit (0..3), 4 = green
    this.treeLamps.forEach((l, i) => {
      l.material.emissiveIntensity = (i < 3 && i >= 3 - k && k < 4) || (i === 3 && k === 4) ? 3 : 0;
    });
  }

  updateCamera(k) {
    const lead = Math.max(...this.racers.map((r) => r.x));
    const tail = Math.min(...this.racers.map((r) => r.x));
    const target = Math.min(LENGTH - 6, (lead + tail) / 2 + 3);
    this.camX += (target - this.camX) * k;
    const spread = Math.max(0, lead - tail);
    const back = 14 + this.ctx.players.length * 1.3 + spread * 0.3;
    this.camera.position.set(this.camX - 6, 7.5 + spread * 0.12, back);
    this.camera.lookAt(this.camX + 1, 0.5, 0);
  }

  view() {
    return { screen: 'mg', controls: 'mash', name: 'Drag Race', hint: 'TAP TO ACCELERATE!' };
  }

  input(p, msg) {
    if (msg.t !== 'tap' || !this.running) return;
    const r = this.racers.find((x) => x.p === p);
    if (!r || r.finished != null) return;
    const n = Math.min(5, Math.max(1, Number(msg.n) || 1));
    r.v = Math.min(MAX_V, r.v + TAP_BOOST * n);
    r.heat = Math.min(1.4, r.heat + 0.35 * n);
    r.taps += n;
  }

  onCountdown(k) {
    this.setTree(k);
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        for (const r of this.racers) {
          if (r.finished == null) {
            r.v *= Math.exp(-DRAG * dt);
            r.x += r.v * dt;
            if (r.x >= LENGTH) {
              r.finished = this.time;
              sfx.coin();
              r.mesh.userData.cheer(10);
            }
          } else {
            r.v *= Math.exp(-3 * dt);
            r.x += r.v * dt;
          }
          r.heat *= Math.exp(-5 * dt);
          const f = r.heat * (0.8 + Math.random() * 0.4);
          r.flame.scale.set(0.4 + f * 1.1, 0.35 + f * 0.6, 1);
          r.flame.material.opacity = Math.min(1, f * 1.5);
          r.core.scale.setScalar(0.2 + f * 0.4);
          r.core.material.opacity = Math.min(1, f * 1.5);
          r.mesh.position.x = r.x;
          r.mesh.userData.state.moving = Math.min(1, r.v / 5);
          r.mesh.userData.tick(dt, t);
        }
        this.updateCamera(1 - Math.exp(-dt * 3));
        const left = TIME_LIMIT - this.time;
        hud.mg(`
          <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
          <div class="mg-scores">${this.racers
            .map(
              (r) =>
                `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${r.finished != null ? r.finished.toFixed(2) + 's' : Math.round(r.v * 14) + ' km/h'}</b></div>`,
            )
            .join('')}</div>`);
        if (left <= 0 || this.racers.every((r) => r.finished != null)) {
          this.running = false;
          this.off();
          const entries = this.racers.map((r) => ({
            id: r.p.id,
            // finishers rank by time; the rest by distance covered
            value: r.finished != null ? 1000 - r.finished : Math.max(0, r.x) / LENGTH,
            label: r.finished != null ? `${r.finished.toFixed(2)}s` : `${Math.round((Math.max(0, r.x) / LENGTH) * 100)}% of the strip`,
          }));
          const results = rankBy(entries, true);
          this.off = engine.onUpdate((dt2, t2) =>
            this.racers.forEach((r) => {
              r.heat *= Math.exp(-5 * dt2);
              r.flame.material.opacity = r.core.material.opacity = Math.min(1, r.heat);
              r.mesh.userData.tick(dt2, t2);
            }),
          );
          resolve(results);
        }
      });
    });
  }

  dispose() {
    this.off?.();
  }
}

/** Waits for green like a human (a reaction time), then taps at a steady, skill-based rate. */
function bot(game, p, skill, rng) {
  let go = null;
  let acc = 0;
  const rate = 4.8 + skill * 3.6 + (rng() - 0.5) * 0.6; // taps per second
  return {
    step(dt, t, view, send) {
      if (!game.running) return;
      go ??= t + 0.18 + (1 - skill) * 0.3 + rng() * 0.1;
      if (t < go) return;
      acc += rate * (0.85 + rng() * 0.3) * dt;
      if (acc >= 1) {
        const n = Math.min(5, Math.floor(acc));
        acc -= n;
        send({ t: 'tap', n });
      }
    },
  };
}

export default {
  id: 'drag-race',
  name: 'Drag Race',
  howTo: 'A flat-out sprint down the drag strip. Wait for the green light, then tap your phone as fast as you can — every tap is a burst of throttle. First across the line wins!',
  controlsText: 'Tap the throttle like crazy',
  create: (ctx) => new DragRace(ctx),
  bot,
};
