import * as THREE from 'three';
import { makeScene, rankBy } from './common.js';
import { createCharacter } from '../world/character.js';
import { esc } from '../hud.js';

const ROUNDS = 3;
const EARLY_PENALTY = 1000;
const NO_SHOW_PENALTY = 1500;
const RESPONSE_WINDOW = 3;

class QuickDraw {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera, lights } = makeScene({ sky: '#ffb36b', shadowSize: 16 });
    this.scene = scene;
    this.camera = camera;
    scene.fog = new THREE.Fog('#ffb36b', 30, 90);
    lights.sun.color.set('#ffd2a1');
    lights.sun.position.set(-15, 20, 10);

    const sand = new THREE.Mesh(new THREE.CircleGeometry(100, 32), new THREE.MeshStandardMaterial({ color: '#e8b36a' }));
    sand.rotation.x = -Math.PI / 2;
    sand.receiveShadow = true;
    scene.add(sand);
    // Mesas in the distance
    const mesaMat = new THREE.MeshStandardMaterial({ color: '#c8643b', flatShading: true });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(4 + Math.random() * 3, 6 + Math.random() * 3, 6 + Math.random() * 5, 7), mesaMat);
      m.position.set(-40 + i * 16 + Math.random() * 5, 3, -35 - Math.random() * 10);
      scene.add(m);
    }
    // Cacti
    const cactusMat = new THREE.MeshStandardMaterial({ color: '#3f9b4a' });
    for (const [x, z] of [[-9, -4], [8, -6], [-12, 2], [11, 1], [3, -10]]) {
      const c = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 2.4, 4, 8), cactusMat);
      trunk.position.y = 1.5;
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.8, 4, 8), cactusMat);
      arm.position.set(0.55, 1.8, 0);
      const armBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.4, 4, 8), cactusMat);
      armBase.rotation.z = Math.PI / 2;
      armBase.position.set(0.35, 1.4, 0);
      c.add(trunk, arm, armBase);
      c.traverse((o) => (o.castShadow = true));
      c.position.set(x, 0, z);
      scene.add(c);
    }

    const n = ctx.players.length;
    this.gunners = ctx.players.map((p, i) => {
      const mesh = createCharacter(p, { label: true, labelScale: 1.1 });
      mesh.position.set((i - (n - 1) / 2) * 2.4, 0, 0);
      scene.add(mesh);
      return { p, mesh, total: 0, roundMs: null, history: [] };
    });
    camera.position.set(0, 4.5, 9 + n * 0.9);
    camera.lookAt(0, 1.2, 0);
    this.phase = 'idle';
    this.round = 0;
  }

  view() {
    return { screen: 'mg', controls: 'quickdraw', name: 'Quick Draw', phase: 'idle', text: 'Get ready…' };
  }

  input(p, msg) {
    if (msg.t !== 'react') return;
    const g = this.gunners.find((x) => x.p === p);
    if (!g || g.roundMs != null) return;
    if (this.phase === 'wait' || msg.early) {
      g.roundMs = EARLY_PENALTY;
      g.early = true;
      g.mesh.userData.sad(2);
      this.ctx.sfx.lose();
      this.ctx.setView(p, { screen: 'mg', controls: 'quickdraw', phase: 'result', text: 'Too early! +1.0s penalty' });
    } else if (this.phase === 'go') {
      g.roundMs = Math.max(50, Math.min(RESPONSE_WINDOW * 1000, Number(msg.ms) || NO_SHOW_PENALTY));
      this.ctx.setView(p, { screen: 'mg', controls: 'quickdraw', phase: 'result', text: `${Math.round(g.roundMs)} ms` });
    }
  }

  renderHud(extra = '') {
    this.ctx.hud.mg(`
      <div class="mg-timer small">Round ${this.round}/${ROUNDS}</div>
      <div class="mg-scores">${this.gunners
        .map((g) => {
          const r = g.roundMs == null ? '' : g.early ? 'EARLY!' : `${Math.round(g.roundMs)}ms`;
          return `<div class="mg-score" style="--c:${g.p.color}"><span>${esc(g.p.name)}</span><b>${r || (g.total ? (g.total / 1000).toFixed(2) + 's' : '–')}</b></div>`;
        })
        .join('')}</div>${extra}`);
  }

  async play() {
    const { engine, hud, sfx, setView } = this.ctx;
    for (this.round = 1; this.round <= ROUNDS; this.round++) {
      for (const g of this.gunners) {
        g.roundMs = null;
        g.early = false;
        setView(g.p, { screen: 'mg', controls: 'quickdraw', phase: 'wait', text: 'Wait for it…' });
      }
      this.phase = 'wait';
      this.renderHud();
      hud.countdown('Wait for it…');
      await engine.wait(1.5 + Math.random() * 3.5);

      this.phase = 'go';
      hud.countdown('DRAW!');
      sfx.go();
      for (const g of this.gunners)
        if (g.roundMs == null) setView(g.p, { screen: 'mg', controls: 'quickdraw', phase: 'go', text: 'TAP!' });
      let waited = 0;
      while (waited < RESPONSE_WINDOW && this.gunners.some((g) => g.roundMs == null)) {
        await engine.wait(0.1);
        waited += 0.1;
        this.renderHud();
      }
      this.phase = 'done';
      hud.countdown('');
      for (const g of this.gunners) {
        if (g.roundMs == null) {
          g.roundMs = NO_SHOW_PENALTY;
          setView(g.p, { screen: 'mg', controls: 'quickdraw', phase: 'result', text: 'Too slow!' });
        }
        g.total += g.roundMs;
        g.history.push(g.roundMs);
      }
      const best = this.gunners.filter((g) => !g.early).sort((a, b) => a.roundMs - b.roundMs)[0];
      if (best) {
        best.mesh.userData.cheer(2);
        sfx.coin();
      }
      this.renderHud(best ? `<div class="mg-note">Fastest: <b style="color:${best.p.color}">${esc(best.p.name)}</b> ${Math.round(best.roundMs)}ms</div>` : '');
      await engine.wait(2.2);
    }
    for (const g of this.gunners) g.roundMs = null;
    this.round = ROUNDS;
    this.renderHud();
    const results = rankBy(
      this.gunners.map((g) => ({ id: g.p.id, value: g.total, label: `${(g.total / 1000).toFixed(2)}s total` })),
      false,
    );
    for (const r of results) {
      const g = this.gunners.find((x) => x.p.id === r.id);
      if (r.place === 0) g.mesh.userData.cheer(6);
    }
    return results;
  }

  dispose() {
    this.offTick?.();
  }
}

export default {
  id: 'quick-draw',
  name: 'Quick Draw',
  howTo: 'Three rounds of pure reflexes. When the screen says DRAW!, tap your phone as fast as you can. Tap too early and you get a penalty. Lowest total time wins.',
  controlsText: 'Tap when your phone turns green',
  create: (ctx) => {
    const g = new QuickDraw(ctx);
    // characters idle-animate during the whole game
    g.offTick = ctx.engine.onUpdate((dt, t) => g.gunners.forEach((x) => x.mesh.userData.tick(dt, t)));
    return g;
  },
};
