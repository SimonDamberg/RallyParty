import * as THREE from 'three';
import { makeScene, rankBy, addGrass, addBoards } from './common.js';
import { Arena } from './arena.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { asphaltTexture, glowTexture } from '../world/textures.js';

const ROUNDS = 3;
const EARLY_PENALTY = 1000;
const NO_SHOW_PENALTY = 1500;
const RESPONSE_WINDOW = 3;
const SLOT = 3.4;

/**
 * Reaction test, Grand Prix style: five red lights come on one by one,
 * then go out together after a random hold. Tap the instant they go out.
 */
class LightsOut {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera, lights } = makeScene({ shadowSize: 18 });
    this.scene = scene;
    this.camera = camera;
    // Side light from the camera side: front-on sun makes the glossy cars glare.
    lights.sun.position.set(-26, 20, -8);
    lights.sun.intensity = 1.9;
    const n = ctx.players.length;
    const width = Math.max(4, n) * SLOT + 4;

    addGrass(scene);
    const tex = asphaltTexture().clone();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(width / 6, 80 / 6);
    tex.needsUpdate = true;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(width, 80), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    road.rotation.x = -Math.PI / 2;
    road.position.z = -20;
    road.receiveShadow = true;
    scene.add(road);
    const paint = new THREE.MeshStandardMaterial({ color: '#bdb6ae', roughness: 0.95 });
    const flat = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), paint);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.01, z);
      scene.add(m);
    };
    flat(0.2, 80, -width / 2 + 0.6, -20);
    flat(0.2, 80, width / 2 - 0.6, -20);
    // Grid boxes
    for (let i = 0; i < n; i++) {
      const x = this.slotX(i);
      flat(2.2, 0.14, x, -1.6);
      flat(0.14, 0.9, x - 1.03, -1.2);
      flat(0.14, 0.9, x + 1.03, -1.2);
    }
    addBoards(scene, { z: -26, from: -24, to: 24 });
    if (!ctx.sim) this.dress(width);

    // Gantry above the grid, facing the cars (which face -Z)
    const metal = new THREE.MeshStandardMaterial({ color: palette.carbon[700], metalness: 0.6, roughness: 0.4 });
    const gz = -6;
    for (const x of [-width / 2 + 0.4, width / 2 - 0.4]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), metal);
      pole.position.set(x, 3.5, gz);
      pole.castShadow = true;
      scene.add(pole);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.6, 0.6), metal);
    beam.position.set(0, 6.6, gz);
    scene.add(beam);
    this.lamps = [];
    const glowTex = glowTexture();
    const podGeo = new THREE.BoxGeometry(0.9, 1.9, 0.5);
    const lampGeo = new THREE.CircleGeometry(0.3, 24);
    for (let c = 0; c < 5; c++) {
      const x = (2 - c) * 1.2; // first lamp on the camera's left
      const pod = new THREE.Mesh(podGeo, new THREE.MeshStandardMaterial({ color: '#101012', roughness: 0.5 }));
      pod.position.set(x, 5.4, gz + 0.3);
      scene.add(pod);
      const col = [];
      // Lamps on both faces: the drivers see one side, the TV camera the other.
      const mat = new THREE.MeshBasicMaterial({ color: '#2a0709' });
      col.push(mat);
      for (const face of [1, -1]) {
        for (const y of [0.42, -0.42]) {
          const lamp = new THREE.Mesh(lampGeo, mat);
          lamp.position.set(x, 5.4 + y, gz + 0.3 + face * 0.26);
          if (face < 0) lamp.rotation.y = Math.PI;
          scene.add(lamp);
        }
      }
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTex, color: palette.flag.red, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      glow.position.set(x, 5.4, gz - 0.2);
      glow.scale.set(1.8, 2.8, 1);
      scene.add(glow);
      this.lamps.push({ col, glow });
    }

    this.drivers = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.1 });
      mesh.position.set(this.slotX(i), 0, 0);
      mesh.rotation.y = Math.PI; // facing the lights (-Z)
      scene.add(mesh);
      return { p, mesh, total: 0, roundMs: null, history: [], launch: 0 };
    });
    // Camera looks back at the cars from beyond the gantry, lights in frame.
    camera.position.set(0, 5.2, -15 - n * 0.9);
    camera.lookAt(0, 2.6, 0);
    this.phase = 'idle';
    this.round = 0;
    this.lit = 0;
  }

  /**
   * The start straight seen from the lights: grandstands down both sides, flags and fans along
   * the road, tents, bunting over the far end, trees, hills and balloons on the horizon.
   */
  dress(width) {
    const W = width / 2;
    const A = new Arena(this.scene, { seed: 4 });
    A.stand(-(W + 4.6), 6, 1, 0, 16).stand(W + 4.6, 6, -1, 0, 16);
    for (const sx of [-1, 1]) {
      for (const z of [-1.5, 15.5]) A.flag(sx * (W + 1.4), z, { color: z > 0 ? '#f0c34a' : null });
      A.people(sx * (W + 3.6), 19.5, { n: 8, spread: 2, fx: -sx, fz: -0.6, flags: 0.4 });
      A.tent(sx * (W + 7.5), 22.5, -sx * 0.6, -1, { w: 4.2, d: 3.6, color: sx < 0 ? null : '#4b86c7' });
      A.tyres(sx * (W + 1.6), 9, { n: 3, cluster: 2, band: '#e4503f' });
    }
    A.bunting(-W - 1, 21, W + 1, 21, { h: 5.4 });
    A.pitBuilding(-(W + 16), 30, 1, -0.4, { len: 18, h: 4.4 });
    A.balloon(-22, 17, 62).balloon(26, 21, 78, { s: 0.9 });
    A.windmill(34, 46, -1, -1);
    A.scatter({ x0: -70, x1: 70, z0: 9, z1: 90, density: 1, hills: 5, flowers: 16, free: (x, z, r) => z > 24 + r || Math.abs(x) > W + 3 + r });
    A.clouds(6, { x0: -80, x1: 80, z0: 60, z1: 130, y: [16, 26] });
    A.done();
  }

  slotX(i) {
    const n = this.ctx.players.length;
    return (i - (n - 1) / 2) * SLOT;
  }

  setLights(k) {
    this.lit = k;
    this.lamps.forEach((l, i) => {
      const on = i < k;
      for (const m of l.col) m.color.set(on ? '#ff2b36' : '#2a0709');
      l.glow.material.opacity = on ? 0.85 : 0;
    });
  }

  phoneView(extra) {
    return { screen: 'mg', controls: 'lights', name: 'Lights Out', lights: this.lit, ...extra };
  }

  view() {
    return this.phoneView({ phase: 'idle', text: 'Get ready…' });
  }

  input(p, msg) {
    if (msg.t !== 'react') return;
    const d = this.drivers.find((x) => x.p === p);
    if (!d || d.roundMs != null) return;
    if (this.phase === 'wait' || msg.early) {
      d.roundMs = EARLY_PENALTY;
      d.early = true;
      d.mesh.userData.sad(2);
      this.ctx.sfx.lose();
      this.ctx.setView(p, this.phoneView({ phase: 'result', text: 'Jump start! +1.0s' }));
    } else if (this.phase === 'go') {
      d.roundMs = Math.max(50, Math.min(RESPONSE_WINDOW * 1000, Number(msg.ms) || NO_SHOW_PENALTY));
      d.launch = 1;
      this.ctx.setView(p, this.phoneView({ phase: 'result', text: `${Math.round(d.roundMs)} ms` }));
    }
  }

  renderHud(extra = '') {
    this.ctx.hud.mg(`
      <div class="mg-timer small">Start ${this.round}/${ROUNDS}</div>
      <div class="mg-scores">${this.drivers
        .map((d) => {
          const r = d.roundMs == null ? '' : d.early ? 'JUMP START' : `${Math.round(d.roundMs)}ms`;
          return `<div class="mg-score" style="--c:${d.p.color}"><span>${esc(d.p.name)}</span><b>${r || (d.total ? (d.total / 1000).toFixed(2) + 's' : '–')}</b></div>`;
        })
        .join('')}</div>${extra}`);
  }

  sendAllWaiting(extra) {
    for (const d of this.drivers) if (d.roundMs == null) this.ctx.setView(d.p, this.phoneView(extra));
  }

  async play() {
    const { engine, hud, sfx } = this.ctx;
    for (this.round = 1; this.round <= ROUNDS; this.round++) {
      for (const d of this.drivers) {
        d.roundMs = null;
        d.early = false;
        d.launch = 0;
        d.mesh.position.z = 0;
      }
      this.setLights(0);
      this.phase = 'wait';
      this.renderHud();
      this.sendAllWaiting({ phase: 'wait', text: 'Wait for lights out…' });
      await engine.wait(1.2);
      for (let k = 1; k <= 5; k++) {
        this.setLights(k);
        sfx.countdown();
        this.sendAllWaiting({ phase: 'wait', text: 'Wait for lights out…' });
        this.renderHud();
        await engine.wait(0.8);
      }
      await engine.wait(0.4 + Math.random() * 2.6);

      this.phase = 'go';
      this.setLights(0);
      sfx.go();
      hud.countdown('LIGHTS OUT!');
      this.sendAllWaiting({ phase: 'go', text: 'GO!' });
      let waited = 0;
      while (waited < RESPONSE_WINDOW && this.drivers.some((d) => d.roundMs == null)) {
        await engine.wait(0.1);
        waited += 0.1;
        this.renderHud();
      }
      this.phase = 'done';
      hud.countdown('');
      for (const d of this.drivers) {
        if (d.roundMs == null) {
          d.roundMs = NO_SHOW_PENALTY;
          this.ctx.setView(d.p, this.phoneView({ phase: 'result', text: 'Stalled! Too slow' }));
        }
        d.total += d.roundMs;
        d.history.push(d.roundMs);
      }
      const best = this.drivers.filter((d) => !d.early).sort((a, b) => a.roundMs - b.roundMs)[0];
      if (best) {
        best.mesh.userData.cheer(2);
        sfx.coin();
      }
      this.renderHud(
        best ? `<div class="mg-note">Best launch: <b style="color:${best.p.color}">${esc(best.p.name)}</b> ${Math.round(best.roundMs)}ms</div>` : '',
      );
      await engine.wait(2.4);
    }
    for (const d of this.drivers) d.roundMs = null;
    this.round = ROUNDS;
    this.renderHud();
    const results = rankBy(
      this.drivers.map((d) => ({ id: d.p.id, value: d.total, label: `${(d.total / 1000).toFixed(2)}s total` })),
      false,
    );
    for (const r of results) {
      const d = this.drivers.find((x) => x.p.id === r.id);
      if (r.place === 0) d.mesh.userData.cheer(6);
    }
    return results;
  }

  tick(dt, t) {
    for (const d of this.drivers) {
      // launched cars surge forward a few metres
      if (d.launch > 0 && d.mesh.position.z > -4.5) {
        d.mesh.position.z -= dt * 9 * d.launch;
        d.mesh.userData.state.moving = 1;
      } else {
        d.mesh.userData.state.moving = 0;
      }
      d.mesh.userData.tick(dt, t);
    }
  }

  dispose() {
    this.offTick?.();
  }
}

/** Taps a human-ish reaction time after the lights go out; the odd nervous jump start. */
function bot(game, p, skill, rng) {
  let phase = null;
  let goAt = 0;
  let sent = false;
  let reaction = 0.3;
  let jumpAt = null;
  return {
    step(dt, t, view, send) {
      if (!view || view.controls !== 'lights') return;
      if (view.phase !== phase) {
        phase = view.phase;
        if (phase === 'wait') {
          sent = false;
          reaction = 0.19 + (1 - skill) * 0.22 + (rng() - 0.5) * 0.08;
          jumpAt = rng() < (1 - skill) * 0.12 ? t + 3 + rng() * 2.5 : null;
        } else if (phase === 'go') goAt = t;
      }
      if (sent) return;
      if (phase === 'wait' && jumpAt != null && t >= jumpAt) {
        sent = true;
        send({ t: 'react', early: true });
      } else if (phase === 'go' && t - goAt >= reaction) {
        sent = true;
        send({ t: 'react', ms: Math.round(reaction * 1000) });
      }
    },
  };
}

export default {
  id: 'lights-out',
  name: 'Lights Out',
  ownStart: true,
  howTo: 'Three standing starts. Five red lights come on one by one — when they ALL go out, tap as fast as you can. Tap while they are still lit and it’s a jump start (+1 second). Lowest total time wins.',
  controlsText: 'Tap the moment the lights go out',
  create: (ctx) => {
    const g = new LightsOut(ctx);
    g.offTick = ctx.engine.onUpdate((dt, t) => g.tick(dt, t));
    return g;
  },
  bot,
};
