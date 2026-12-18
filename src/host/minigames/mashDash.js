import * as THREE from 'three';
import { makeScene, rankBy } from './common.js';
import { createCharacter } from '../world/character.js';
import { esc } from '../hud.js';

const LENGTH = 40;
const LANE = 2;
const TIME_LIMIT = 25;
const TAP_BOOST = 1.25;
const DRAG = 2;

class MashDash {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera, lights } = makeScene({ shadowSize: 30 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(LENGTH / 2, 40, 20);
    lights.sun.target.position.set(LENGTH / 2, 0, 0);
    const n = ctx.players.length;
    const width = n * LANE;

    const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#6fcf5a' }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.01;
    grass.receiveShadow = true;
    scene.add(grass);

    // Lanes
    for (let i = 0; i < n; i++) {
      const lane = new THREE.Mesh(
        new THREE.PlaneGeometry(LENGTH + 8, LANE - 0.15),
        new THREE.MeshStandardMaterial({ color: i % 2 ? '#d9653b' : '#e0764a' }),
      );
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(LENGTH / 2, 0, this.laneZ(i));
      lane.receiveShadow = true;
      scene.add(lane);
    }
    const line = (x, color) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, width), new THREE.MeshStandardMaterial({ color }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.01, 0);
      scene.add(m);
    };
    line(0, '#ffffff');
    // Checkered finish line + arch
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 64;
    const g = c.getContext('2d');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * 4, y * 4, 4, 4);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(1, width), new THREE.MeshBasicMaterial({ map: tex }));
    fin.rotation.x = -Math.PI / 2;
    fin.position.set(LENGTH, 0.01, 0);
    scene.add(fin);
    const archMat = new THREE.MeshStandardMaterial({ color: '#ff4d5e' });
    for (const z of [-width / 2 - 0.6, width / 2 + 0.6]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 5, 10), archMat);
      pole.position.set(LENGTH, 2.5, z);
      pole.castShadow = true;
      scene.add(pole);
    }
    const bannerC = document.createElement('canvas');
    bannerC.width = 512;
    bannerC.height = 96;
    const bg = bannerC.getContext('2d');
    bg.fillStyle = '#ff4d5e';
    bg.fillRect(0, 0, 512, 96);
    bg.fillStyle = '#fff';
    bg.font = '900 64px system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.textBaseline = 'middle';
    bg.fillText('FINISH', 256, 52);
    const btex = new THREE.CanvasTexture(bannerC);
    btex.colorSpace = THREE.SRGBColorSpace;
    // Spans the lanes (z); box faces are +x, -x, +y, -y, +z, -z — text faces the runners.
    const textMat = new THREE.MeshBasicMaterial({ map: btex });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, width + 1.6), [
      textMat, textMat, archMat, archMat, archMat, archMat,
    ]);
    banner.position.set(LENGTH, 5, 0);
    scene.add(banner);

    // Distance markers and crowd of trees
    const markerMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
    for (let x = 10; x < LENGTH; x += 10) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.15, width), markerMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.01, 0);
      scene.add(m);
    }
    const leaf = new THREE.MeshStandardMaterial({ color: '#2e9e4f', flatShading: true });
    for (let x = -10; x < LENGTH + 20; x += 3.5) {
      const tree = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 0), leaf);
      tree.position.set(x + Math.random(), 1.2, -width / 2 - 4 - Math.random() * 3);
      tree.castShadow = true;
      scene.add(tree);
    }

    this.runners = ctx.players.map((p, i) => {
      const mesh = createCharacter(p, { label: true, labelScale: 1.2 });
      mesh.position.set(-0.8, 0, this.laneZ(i));
      mesh.rotation.y = Math.PI / 2; // face +x
      scene.add(mesh);
      return { p, mesh, x: -0.8, v: 0, taps: 0, finished: null };
    });
    this.time = 0;
    this.camX = 0;
    this.updateCamera(1);
  }

  laneZ(i) {
    const n = this.ctx.players.length;
    return (i - (n - 1) / 2) * LANE;
  }

  updateCamera(k) {
    const lead = Math.max(...this.runners.map((r) => r.x));
    const tail = Math.min(...this.runners.map((r) => r.x));
    const target = Math.min(LENGTH - 4, (lead + tail) / 2 + 2);
    this.camX += (target - this.camX) * k;
    const spread = Math.max(0, lead - tail);
    const back = 13 + this.ctx.players.length * 0.8 + spread * 0.25;
    this.camera.position.set(this.camX - 3, 7 + spread * 0.1, back);
    this.camera.lookAt(this.camX + 1, 0.5, 0);
  }

  view() {
    return { screen: 'mg', controls: 'mash', name: 'Mash Dash', hint: 'TAP TAP TAP!' };
  }

  input(p, msg) {
    if (msg.t !== 'tap' || !this.running) return;
    const r = this.runners.find((x) => x.p === p);
    if (!r || r.finished != null) return;
    const n = Math.min(5, Math.max(1, Number(msg.n) || 1));
    r.v = Math.min(14, r.v + TAP_BOOST * n);
    r.taps += n;
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        for (const r of this.runners) {
          if (r.finished == null) {
            r.v *= Math.exp(-DRAG * dt);
            r.x += r.v * dt;
            if (r.x >= LENGTH) {
              r.finished = this.time;
              sfx.coin();
              r.mesh.userData.cheer(10);
            }
          } else {
            r.v *= Math.exp(-4 * dt);
            r.x += r.v * dt;
          }
          r.mesh.position.x = r.x;
          r.mesh.userData.state.moving = Math.min(1, r.v / 4);
          r.mesh.userData.tick(dt * (0.6 + r.v / 6), t);
        }
        this.updateCamera(1 - Math.exp(-dt * 3));
        const left = TIME_LIMIT - this.time;
        hud.mg(`
          <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
          <div class="mg-scores">${this.runners
            .map(
              (r) =>
                `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${r.finished != null ? '🏁 ' + r.finished.toFixed(2) + 's' : Math.round(Math.min(100, (Math.max(0, r.x) / LENGTH) * 100)) + '%'}</b></div>`,
            )
            .join('')}</div>`);
        if (left <= 0 || this.runners.every((r) => r.finished != null)) {
          this.running = false;
          this.off();
          const entries = this.runners.map((r) => ({
            id: r.p.id,
            // finished runners rank by time; others by distance
            value: r.finished != null ? 1000 - r.finished : Math.max(0, r.x) / LENGTH,
            label: r.finished != null ? `${r.finished.toFixed(2)}s` : `${Math.round((Math.max(0, r.x) / LENGTH) * 100)}% of the way`,
          }));
          const results = rankBy(entries, true);
          this.off = engine.onUpdate((dt2, t2) => this.runners.forEach((r) => r.mesh.userData.tick(dt2, t2)));
          resolve(results);
        }
      });
    });
  }

  dispose() {
    this.off?.();
  }
}

export default {
  id: 'mash-dash',
  name: 'Mash Dash',
  howTo: 'A good old-fashioned foot race. Tap your phone as fast as you can to sprint to the finish line!',
  controlsText: 'Tap the button like crazy',
  create: (ctx) => new MashDash(ctx),
};
