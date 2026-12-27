import * as THREE from 'three';
import { makeParticles, makePops, rankBy } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { CARD, KIND, face, makeSet } from '../world/model/stage.js';

const ROUNDS = 3;
const EARLY_PENALTY = 1000;
const NO_SHOW_PENALTY = 1500;
const RESPONSE_WINDOW = 3;
const SLOT = 3.4;
const GANTRY = 6; // how far in front of the grid the lights hang

const halfWidth = (n) => (Math.max(4, n) * SLOT + 4) / 2;

/**
 * The start straight seen from beyond the lights: the grid between two grandstands, and behind it
 * a small town on a hill of stacked card, the road coming out of a tunnel under it.
 */
function buildGrid(S, n) {
  const { pen: p, kit: K, C } = S;
  const W = halfWidth(n);
  const front = Math.max(7.4, 4.8 + n * 0.9); // the edge of the board stays at the foot of the picture
  // (drawn coming towards us along +z, and then turned round: the cars start towards -z)
  p.at(0, 0, 0, Math.PI, () => {
    S.table(-1.7, 150);
    S.base([-54, 54, -66, front], { plate: 'LIGHTS OUT' });
    // the road: wide at the grid, narrow through the town
    K.road(-W, W, -15, front, { lines: 0.6 });
    K.road(-4.6, 4.6, -33, -15, { lines: 0.5 });
    for (const s of [-1, 1]) {
      K.blocks([s * (W + 0.42), -14.6], [s * (W + 0.42), front - 0.1], { w: 0.62, h: 0.2, len: 1.5 });
      K.blocks([s * 5, -32], [s * 5, -16], { w: 0.5, h: 0.16, len: 1.5 });
    }
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * SLOT;
      K.stripe([x - 1.2, 2.1], [x + 1.2, 2.1], 0.16, 0.026, CARD);
      for (const s of [-1, 1]) K.stripe([x + s * 1.12, 1.1], [x + s * 1.12, 2.1], 0.14, 0.026, CARD);
    }
    for (let z = -13; z < -4; z += 3) for (let x = -W + 2; x < W - 1; x += 3.4) K.stripe([x - 0.9, z], [x + 0.9, z], 0.12, 0.026, CARD);
    K.gateway('', { z: -15.4, w: W * 2 + 2.4, y: 5 });

    // both sides: grandstands, flags, the people who could not get a seat
    for (const s of [-1, 1]) {
      K.grandstand(s * (W + 3.2), -5.5, -s * (Math.PI / 2), 15);
      K.flag(s * (W + 1.7), 3.4, { color: s < 0 ? C.brand : C.gold, h: 4.6, w: 1.8, ry: s < 0 ? 0.3 : 0.1 });
      K.crowd(s * (W + 3.4), 5.4, { n: 7, spread: 1.6, fx: -s, fz: -0.4, wave: 0.4 });
      K.lamp(s * (W + 1.6), -14.2, 3.8, 0.9);
      K.tyres(s * (W + 1.5), 6.8, { n: 3, colors: ['#312c2e', C.brand] });
      K.brush(s * (W + 6.6), 6.2, 1.15);
      K.brush(s * (W + 8.6), 4.4, 0.85);
    }
    // the town, step by step up the hill
    K.street([-50, -24], [-7.2, -24], { seed: 3, detail: 1, shops: 0.5 });
    K.street([7.2, -24], [50, -24], { seed: 8, detail: 1, shops: 0.5 });
    for (const [x, k] of [[-10.5, 1], [10.5, 3]]) K.booth(x, -20.4, face(-Math.sign(x), 1), k);
    for (const s of [-1, 1]) {
      K.crowd(s * 7, -19.4, { n: 7, spread: 1.7, fz: 1 });
      K.twigs(s * 15.5, -20.6, 1.05);
    }
    K.portal(0, -31.6, { w: 9, h: 4.2 });
    K.terrace(-54, 54, -34, -66, 0, 3.4, { seed: 2 });
    p.at(0, 3.4, 0, 0, () => {
      K.street([-49, -38], [49, -38], { seed: 14, detail: 0, floors: [2, 3] });
      K.terrace(-54, 54, -45.2, -66, 0.01, 3.2, { seed: 5, n: 3 });
      K.street([-46, -49], [-8, -49], { seed: 21, detail: 0, floors: [2, 3] });
      K.street([9, -49], [46, -49], { seed: 27, detail: 0, floors: [2, 3] });
      p.at(0, 3.2, 0, 0, () => K.chapel(1.6, -51, { s: 1.15 }));
    });
    for (const x of [-52, -50.6, 50.4, 52.2]) K.brush(x, -36.2, 1.1, { y: 3.4, lod: 1 });
    K.forest([-53, 53, -64, -57], 26, { y: () => 6.6, s: [1, 1.7], lod: 1, seed: 6 });

    // the gantry: a lattice of matchsticks with a string of bulbs on top, and the five lamps hanging from it
    const X = W + 1.05;
    const wood = { kind: KIND.wood, gloss: 0.15 };
    p.at(0, 0, GANTRY, 0, () => {
      for (const s of [-1, 1]) p.at(s * X, 0, 0, 0, () => {
        K.block(1.25, 0.34, 1.25, C.woodDark, { bevel: 0.06, ...wood });
        for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) K.block(0.15, 7.0, 0.15, C.woodLight, { x: a, z: b, y: 0.3, ...wood });
        for (let k = 0; k < 6; k++) for (const b of [-0.3, 0.3]) K.rod([k % 2 ? -0.3 : 0.3, 0.45 + k * 0.98, b], [k % 2 ? 0.3 : -0.3, 1.43 + k * 0.98, b], 0.045, k % 2 ? C.brand : CARD, { seg: 5 });
        K.orb(0, 7.52, 0, 0.3, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 14 });
        K.dot(1, 0.85);
      });
      for (const y of [6.36, 7.18]) for (const b of [-0.3, 0.3]) K.block(X * 2 - 0.4, 0.15, 0.15, C.woodLight, { y, z: b, ...wood });
      const m = Math.round((X * 2) / 0.95) & ~1;
      for (let k = 0; k < m; k++) {
        const [a, b] = [(k / m - 0.5) * X * 2, ((k + 1) / m - 0.5) * X * 2];
        for (const z of [-0.3, 0.3]) K.rod([a, k % 2 ? 6.44 : 7.24, z], [b, k % 2 ? 7.24 : 6.44, z], 0.045, k % 2 ? C.brand : CARD, { seg: 5 });
        K.bulb((a + b) / 2, 7.42, 0, 0.075);
      }
      for (let c = 0; c < 5; c++) p.at((c - 2) * 1.25, 0, 0, 0, () => {
        for (const s of [-0.28, 0.28]) K.rod([s, 6.1, 0], [s, 6.42, 0], 0.035, C.iron, { seg: 5 });
        K.block(0.98, 1.98, 0.5, '#2b2628', { y: 4.2, bevel: 0.07, gloss: 0.4 });
        for (const f of [0, Math.PI]) p.at(0, 0, 0, f, () => {
          for (const y of [4.75, 5.63]) {
            p.ink(C.gold, { kind: KIND.metal, gloss: 0.7 }).at(0, y, 0.25, { rx: Math.PI / 2 }, (q) => q.lathe([[0.3, 0], [0.38, 0], [0.38, 0.06], [0.31, 0.06]], 22));
            // a little peak over each lamp
            p.ink('#2b2628', { gloss: 0.4 }).at(0, y, 0.24, { rx: Math.PI / 2 }, (q) => q.lathe([[0.39, 0], [0.42, 0.34], [0.38, 0.34], [0.35, 0]], 14, { from: Math.PI, to: Math.PI * 2 }));
          }
        });
      });
    });
  });
  S.sky({ r: 116, h: 60, ry: Math.PI, y: -5, arc: 3.4 });
  S.hang([[-31, 17, -30, 1.5], [-20, 20, -26, 1.2, 'white'], [-11, 17.4, -34, 1.1], [12, 18.6, -34, 1.2, 'white'], [22, 20, -28, 1.5, 'moon'], [33, 16.6, -30, 1.5]].map(([x, y, z, ...o]) => [-x, y, -z, ...o]), { top: 40 });
}

/**
 * Reaction test, Grand Prix style: five red lights come on one by one,
 * then go out together after a random hold. Tap the instant they go out.
 */
class LightsOut {
  constructor(ctx) {
    this.ctx = ctx;
    const n = ctx.players.length;
    const { scene, camera, stage } = makeSet({
      wide: 0.3 + n * 0.2, // (the row of drivers)
      sim: ctx.sim,
      box: [-54, 54, -8.4, 66],
      // the lamp stands behind us, to the left
      sun: { size: 27, elev: 42, azim: 36, target: [0, 0, 6] },
      pool: [0, 10, 58, 50],
      lens: { near: [0.6, 1.2], far: [0.5, 0.8], size: 0.009 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) buildGrid(stage, n);
    stage.finish();

    // the lamps: glass on both sides, for the drivers and for us
    const glass = (p, K) => {
      for (const f of [-1, 1]) for (const y of [-0.44, 0.44]) K.orb(0, y, f * 0.27, 0.3, '#ffffff', { gloss: 0.7, seg: 18, sz: 0.35 });
    };
    this.lamps = Array.from({ length: 5 }, (_, c) => stage.lamp(glass, '#ff2a34', { off: '#5a1c1f', at: [(2 - c) * 1.25, 5.19, -GANTRY] })); // the first one on our left
    // and the red light they throw on the grid
    this.redLight = new THREE.PointLight('#ff3038', 0, 22, 1.5);
    this.redLight.position.set(0, 4.8, -GANTRY + 1.2);
    scene.add(this.redLight);

    this.drivers = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.1 });
      mesh.position.set(this.slotX(i), 0, 0);
      mesh.rotation.y = Math.PI; // facing the lights (-Z)
      scene.add(mesh);
      return { p, mesh, total: 0, roundMs: null, history: [], launch: 0 };
    });
    if (!ctx.sim) {
      this.puffs = makeParticles(scene, { max: 140 });
      this.pops = makePops(scene);
    }
    // Camera looks back at the cars from beyond the gantry, lights in frame.
    camera.position.set(0, 5.2, -15 - n * 0.9);
    camera.lookAt(0, 2.6, 0);
    stage.focus.set(0, 0.8, -1);
    this.phase = 'idle';
    this.round = 0;
    this.lit = 0;
  }

  slotX(i) {
    const n = this.ctx.players.length;
    return (i - (n - 1) / 2) * SLOT;
  }

  setLights(k) {
    this.lit = k;
    this.lamps.forEach((l, i) => l.userData.set(i < k));
  }

  /** A word over a driver's car. */
  pop(d, text, color) {
    this.pops?.pop(text, { x: d.mesh.position.x, y: 2.5, z: d.mesh.position.z }, color, 0.95);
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
      this.pop(d, '+1 s', '#ff6a5e');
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
        const { x, z } = best.mesh.position;
        this.puffs?.emit({ pos: { x, y: 1.6, z }, vel: { x: 0, y: 3.4, z: 0 }, spread: 2.6, color: '#ffc94d', size: 0.62, life: 1.1, gravity: 5, count: 16, additive: true });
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
        if (Math.random() < dt * 40) this.puffs?.emit({ pos: { x: d.mesh.position.x + (Math.random() - 0.5) * 1.2, y: 0.25, z: d.mesh.position.z + 1.4 }, vel: { x: 0, y: 0.8, z: 2.6 }, spread: 0.6, color: '#efece6', size: 0.75, grow: 1.9, life: 0.8 });
      } else {
        d.mesh.userData.state.moving = 0;
      }
      d.mesh.userData.tick(dt, t);
    }
    const glow = this.lit * 7;
    this.redLight.intensity += (glow - this.redLight.intensity) * Math.min(1, dt * (glow ? 14 : 26));
    this.puffs?.update(dt);
    this.pops?.update(dt);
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
