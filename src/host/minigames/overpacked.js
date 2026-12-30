import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, makeShake, rankBy } from './common.js';
import { Boxes2D } from './boxes2d.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { BRASS, CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { LUGGAGE } from '../world/model/luggage.js';
import { noise } from '../world/nye/util.js';

/**
 * Overpacked: the queue for the ferry, and everybody stacks their holiday on the roof rack. A bag
 * swings to and fro over the car, a tap lets go of it. When the time is up the whole queue drives
 * over a speed bump, and only what is still up there counts.
 */

const RACK = 2.62; // how high the rack stands
const WIDE = 4.3; // …and how wide it is
const LOAD = 32; // seconds to pack
const STEP = 1 / 120;
const BUMP = 2.3; // how long the bump is
const DRIFT = 0.22; // how much of its swing a bag takes along

// lab:tuning:start
const TUNING = {
  gravity: 15,
  sway: 2.05, // how far the bags swing out
  pace: 1.75, // …and how fast, at first
  paceMore: 0.07,
  drop: 1.7, // how far over the top they hang
  lean: 0.009, // how much the car leans for a load that hangs over
  bump: 0.22,
  speed: 4.4,
  pull: 1.2, // how hard the queue sets off
};
// lab:tuning:end

const FIRST = ['suitcase', 'trunk', 'mattress'];
const REST = ['handbag', 'coolbox', 'skis', 'ball', 'moose', 'chair', 'cactus', 'fridge', 'gnome', 'tv', 'tub', 'flamingo', 'piano', 'suitcase', 'handbag'];

// ==================================================================== the quay

const waves = (k) => {
  const L = 2.9 + k * 0.4;
  const pts = [[-34, -1.4], [74, -1.4]];
  for (let i = 340; i >= 0; i--) {
    const x = -34 + (i / 340) * 108;
    const u = (((x / L + k * 0.31) % 1) + 1) % 1;
    const crest = u < 0.68 ? u / 0.68 : (1 - u) / 0.32;
    pts.push([x, 0.02 + crest ** 1.9 * (0.36 + 0.4 * noise(x * 0.19 + k * 9, k * 3.1))]);
  }
  return pts;
};

/** The ferry they are all queueing for. */
function buildFerry(S, x, z) {
  const { kit: K, pen: p, C } = S;
  const white = { gloss: 0.4 };
  p.at(x, -1.3, z, 0, () => {
    // the hull: red below, white above, the bow to the right
    K.upright([[-20, 0], [17, 0], [20.6, 3.9], [-20.6, 3.9]], -3, 6, C.brand, { edge: C.brand, gloss: 0.45 });
    K.upright([[-20.6, 3.9], [20.6, 3.9], [22, 5.9], [-20.8, 5.9]], -3, 6, CARD, { edge: CARD, ...white });
    p.ink(C.gold, { gloss: 0.5 }).box(41.4, 0.14, 0.05, { x: 0.1, y: 3.84, z: 3.02 });
    const name = S.word('BOTEN ANNA', { bg: CARD, fg: C.brand, line: false, h: 80 });
    p.ink('#ffffff').picture(9.6, 4.95, 3.03, 1.05 * name.aspect, 1.05, name);
    for (let k = 0; k < 11; k++) {
      p.at(-18.4 + k * 1.9, 4.9, 3.03, { rx: Math.PI / 2 }, () => {
        p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).cyl(0.42, 0.42, 0.05, 16);
        p.ink('#ffe2a0', { glow: 0.7 }).cyl(0.31, 0.31, 0.07, 16);
      });
    }
    // two decks of cabins, the bridge, the funnel
    K.block(33, 2.1, 4.8, CARD, { x: -2.4, y: 5.9, bevel: 0.08, ...white });
    K.block(24, 1.9, 4.2, CARD, { x: -4.4, y: 8, bevel: 0.08, ...white });
    K.block(5.4, 1.7, 4.8, CARD, { x: 9.6, y: 8, bevel: 0.08, ...white });
    p.ink('#2b4a5a', { gloss: 0.9 }).box(5, 0.8, 0.05, { x: 9.6, y: 8.5, z: 2.42 });
    for (let k = 0; k < 4; k++) p.ink(CARD).box(0.12, 0.84, 0.08, { x: 8 + k * 1.05, y: 8.48, z: 2.43 });
    for (let k = 0; k < 17; k++) p.ink(k % 5 === 3 ? '#7fa6b4' : '#ffdf9c', { glow: k % 5 === 3 ? 0 : 0.6, gloss: 0.6 }).box(1, 0.9, 0.05, { x: -17.6 + k * 1.86, y: 6.45, z: 2.41 });
    for (let k = 0; k < 12; k++) p.ink(k % 4 === 1 ? '#7fa6b4' : '#ffdf9c', { glow: k % 4 === 1 ? 0 : 0.6, gloss: 0.6 }).box(1, 0.8, 0.05, { x: -15.2 + k * 1.92, y: 8.55, z: 2.11 });
    for (const [x0, x1, y, d] of [[-18.8, 13.8, 8, 2.35], [-16.2, 7.4, 9.9, 2.05]]) {
      for (let k = 0; k <= Math.round((x1 - x0) / 1.5); k++) K.rod([x0 + k * 1.5, y, d], [x0 + k * 1.5, y + 0.62, d], 0.035, CARD, { seg: 4 });
      K.rod([x0, y + 0.62, d], [x1, y + 0.62, d], 0.045, C.woodLight, { seg: 5 });
    }
    p.at(-7, 9.9, 0, { rz: 0.07, sz: 0.66 }, () => {
      K.turned([[1.7, 0], [1.6, 2.6], [1.66, 2.6], [1.66, 3.1], [1.2, 3.1], [1.2, 2.9]], C.brand, { seg: 26, gloss: 0.45 });
      K.turned([[1.67, 1.3], [1.66, 2.1]], CARD, { seg: 26, gloss: 0.4 });
      p.at(0, 1.7, 1.72 / 0.66, 0, () => K.star(C.gold, { R: 0.42, r: 0.19, d: 0.05 }));
    });
    for (const bx of [-13, -1.4, 3]) {
      p.at(bx, 9.95, 2.3, 0, () => {
        p.at(0, 0.34, 0, { sx: 1.35, sy: 0.42, sz: 0.5 }, (q) => q.ink('#e08a2e', { gloss: 0.5 }).ball(1, 14));
        for (const s of [-1, 1]) p.ink(C.iron).tube([[s * 0.9, -0.1, -0.4], [s * 0.9, 1.1, -0.3], [s * 0.9, 1.2, 0.2]], 0.05, 5);
      });
    }
    K.pole(11.5, 0, 3, { y: 9.7 });
    K.lights([-20, 6.4, 0], [-7, 13.6, 0], { sag: 0.5 });
    K.lights([-7, 13.6, 0], [11.5, 12.6, 0], { sag: 0.9 });
    K.lights([11.5, 12.6, 0], [21.6, 6.2, 0], { sag: 0.5 });
  });
}

function buildQuay(S, { bumpAt, end }) {
  const { kit: K, pen: p, C } = S;
  K.summer();
  const X = [-30, end + 26];
  const mid = (X[0] + X[1]) / 2;
  const sand = '#e3c99a';
  S.table(-3.2, 170);
  // the ground: sand in front, the road, a pavement and the edge of the quay
  K.block(X[1] - X[0], 1.6, 16.6, sand, { x: mid, y: -1.6, z: 4.6, bevel: 0.1, kind: CRAFT.mache });
  K.road(X[0], X[1], -1.9, 2, { along: 'x', lines: 0, y: 0.02 });
  for (let x = X[0] + 1; x < X[1] - 1; x += 3.2) K.stripe([x, 1.62], [x + 1.6, 1.62], 0.1, 0.05, CARD);
  K.blocks([X[0], 2.3], [X[1], 2.3], { w: 0.5, h: 0.2, len: 2, colors: [C.stoneLight, C.stone] });
  for (let x = X[0] + 1.55; x < X[1]; x += 3.1) K.block(3.04, 0.16, 1.7, C.wood, { x, y: 0, z: -2.86, kind: KIND.wood, bevel: 0.04 });
  for (let x = X[0] + 2; x < X[1]; x += 5.4) {
    p.at(x, 0.16, -3.2, 0, () => K.turned([[0.3, 0], [0.2, 0.12], [0.18, 0.42], [0.34, 0.5], [0.3, 0.64], [0, 0.68]], '#3a3436', { seg: 14, gloss: 0.5 }));
    p.at(x + 2.6, -0.6, -3.86, { rx: Math.PI / 2 }, () => K.tyre(0, 0, 0, { s: 0.8 }));
  }
  p.ink('#1f5f75').quad([X[0] - 20, -2.6, -3], [X[1] + 20, -2.6, -3], [X[1] + 20, -2.6, -40], [X[0] - 20, -2.6, -40]);
  buildFerry(S, bumpAt + 3, -11.6);
  // skerries with red cottages
  for (const [x, z, rx, seed] of [[-24, -17, 7, 3], [bumpAt + 36, -16, 7.5, 6], [-8, -27, 6, 11]]) {
    K.layers(x, z, { rx, rz: 4.4, h: 2.6, n: 5, y: -2.7, seed, power: 0.42, colors: ['#a08d74', '#c9b48c', '#8faa6a', '#9ab573'] });
    p.at(x - 1, -0.55, z + 0.6, 0.12, () => K.cottage(0, 0, 0, { w: 3.6, d: 3, floors: 1, hue: 0, seed: seed + 60 }));
    for (const [a, b, s] of [[2.2, -0.6, 1.1], [3.4, 0.8, 0.8], [-3.8, -0.4, 0.95]]) K.brush(x + a, z + b, s, { y: -0.6 });
  }
  // along the road: lamps, flags, the sign to the ferry, people waving
  for (let x = X[0] + 6; x < X[1] - 4; x += 9) K.lamp(x, -2.7, 3.7, 0.6);
  for (let x = X[0] + 10.5; x < X[1] - 4; x += 9) K.flag(x, -2.8, { color: Math.round(x / 9) % 2 ? C.gold : C.brand, h: 4, w: 1.6 });
  K.bunting([X[0] + 6, 4.6, -2.7], [X[0] + 15, 4.6, -2.7], { n: 12, sag: 0.8 });
  // the front: beach huts, towels and a sandcastle, at the ends where they hide nobody
  const hut = (x, z, color) => p.at(x, 0, z, 0, () => {
    for (let k = 0; k < 6; k++) K.block(0.36, 2.2, 2, k % 2 ? CARD : color, { x: -0.92 + k * 0.37, bevel: 0.02, kind: KIND.wood });
    K.upright([[1.35, 2.15], [0, 3.35], [-1.35, 2.15]], -1.15, 2.3, color, { edge: CARD });
    p.ink('#4a2a22').box(0.72, 1.5, 0.05, { y: 0.05, z: 1.01 });
    K.slab(2.3, 2.1);
  });
  [['#2f6f86', -26.4], ['#c8402f', -23.6], ['#e0a83f', -20.8]].forEach(([c, x]) => hut(x, 5.4, c));
  for (const [x, z, c] of [[-14, 8.6, '#c8402f'], [-6.4, 9.2, '#2f6f86'], [4.4, 8.8, '#e0a83f'], [13.4, 9.3, '#4f8a5c'], [bumpAt + 14, 8.4, '#c8402f']]) {
    p.at(x, 0.02, z, (x % 1.7) - 0.6, () => {
      K.block(1.3, 0.05, 2.5, c, { bevel: 0, kind: CRAFT.cloth });
      for (const s of [-0.7, 0, 0.7]) p.ink(CARD, { kind: CRAFT.cloth }).box(1.31, 0.055, 0.2, { z: s });
    });
  }
  K.crowd(-17, 7, { n: 6, spread: 1.6, fx: 1, fz: -0.4, wave: 0.5 });
  K.crowd(bumpAt + 6, -2.9, { n: 9, spread: 0.7, fz: 1, wave: 0.7, y: 0.16 });
  K.crowd(bumpAt - 5, -2.9, { n: 6, spread: 0.6, fz: 1, wave: 0.7, y: 0.16 });
  // the bump
  p.at(bumpAt, 0, 0.05, 0, () => {
    const h = (u) => 0.32 * (0.5 + 0.5 * Math.cos(u * Math.PI * 2));
    for (let k = 0; k < 8; k++) {
      const [z0, z1] = [-1.95 + k * 0.49, -1.95 + (k + 1) * 0.49];
      p.ink(k % 2 ? CARD : C.brand, { gloss: 0.4 }).sheet(Array.from({ length: 13 }, (_, i) => i / 12 - 0.5), [z0, z1], (u, z) => [u * BUMP, h(u) + 0.02, z], { flip: true });
    }
  });
  p.at(bumpAt - 1.9, 0, -2.75, 0, () => {
    K.pole(0, 0, 3.2, { r: 0.09, y: 0.16 });
    p.at(0, 2.55, 0.12, { rz: Math.PI / 4 }, () => K.block(1.5, 1.5, 0.1, C.gold, { y: -0.75, bevel: 0.05, gloss: 0.4 }));
    K.upright([[0.62, 0], [0.3, 0.02], [0.18, 0.2], [0, 0.27], [-0.18, 0.2], [-0.3, 0.02], [-0.62, 0], [-0.62, -0.1], [0.62, -0.1]].map(([a, b]) => [a, b + 2.42]), 0.18, 0.04, '#2a2527');
  });
  p.at(end + 7, 0, -2.7, 0, () => K.banner('FERRY', { w: 4.2, h: 1.3, y: 2.9 }));
  // on threads: clouds, the sun, gulls
  for (const [x, y, w, s] of [[-19, 13.4, 7, 2], [2, 15.6, 8, 5], [23, 13.2, 6.4, 3], [44, 14.8, 7, 7], [62, 13, 6, 9]]) K.paperCloud(x, y, -24, { w, h: w * 0.38, seed: s, thread: 14 });
}

const gull = (p) => {
  p.ink(CARD, { kind: CRAFT.paper });
  p.at(0, 0, 0, { sx: 1.7, sy: 0.7, sz: 0.7 }, (q) => q.ball(0.2, 8));
  for (const s of [-1, 1]) {
    p.tri3([-0.16, 0.04, 0], [0.2, 0.04, 0], [-0.02, 0.32, s * 0.62]).tri3([0.2, 0.04, 0], [-0.16, 0.04, 0], [-0.02, 0.32, s * 0.62]);
    p.tri3([-0.02, 0.32, s * 0.62], [0.12, 0.2, s * 0.36], [-0.22, 0.22, s * 1.05]).tri3([0.12, 0.2, s * 0.36], [-0.02, 0.32, s * 0.62], [-0.22, 0.22, s * 1.05]);
  }
  p.at(0.34, 0, 0, { rz: -Math.PI / 2 }, (q) => q.ink('#e08a2e').cone(0.05, 0.16, 6));
  p.ink('#d9cdb8').cyl(0.012, 0.012, 16, 4, { y: 0.1, cap: false });
};

// ==================================================================== the game

class Overpacked {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const gap = n > 4 ? 5.3 : 6.4;
    this.last = ((n - 1) / 2) * gap; // the car in front
    this.bumpAt = this.last + 6.4;
    this.ride = (n - 1) * gap + 13; // how far the queue drives
    // the same bags for everybody, in the same order
    const mixed = [...REST].sort(() => Math.random() - 0.5);
    this.queue = [...FIRST].sort(() => Math.random() - 0.5).concat(mixed, mixed.slice().reverse());

    const { scene, camera, stage } = makeSet({
      fov: 30,
      wide: (this.last + WIDE / 2 + 1.2) / ((n > 4 ? 37.5 : 34) * Math.tan(Math.PI / 12)),
      sim: ctx.sim,
      box: [-34, this.last + this.ride + 34, -36, 13],
      sun: { size: 23, elev: 50, azim: 205, target: [0, 3, 0], intensity: 3.7 },
      pool: [0, 1, 48, 46],
      lens: { near: [0.6, 1], far: [0.35, 0.75], size: 0.007 },
      look: { hemiIntensity: 1.25 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) {
      buildQuay(stage, { bumpAt: this.bumpAt, end: this.last + this.ride });
      const sky = stage.sky({ r: 78, h: 44, arc: 3.4, x: this.ride / 2, z: 18, y: -6, sky: [[0, '#4f9cc4'], [0.5, '#8cc4d6'], [0.8, '#d8dcc0'], [1, '#f6d9a6']], hills: [[0.8, 18, 0.006, '#8fb7b4'], [0.87, 14, 0.01, '#6fa08a'], [0.93, 10, 0.014, '#4f8a72']] });
      sky.material.color.set('#c9d2d6');
      sky.material.emissiveIntensity = 0.62;
      this.water = Array.from({ length: 6 }, (_, k) => stage.solid((p, K) => K.upright(waves(k), 0, 0.12, ['#2f7f98', '#3f93a6', '#2a748f', '#4fa3b0', '#2f7f98', '#5fb0b8'][k], { edge: '#d6ecea' }), { shadow: false, at: [bumpMid(this), -1.7 - k * 0.04, -5.2 - k * 3.1 - (k > 1 ? 5 : 0)] }));
      this.gulls = [[-12, 11, -8], [6, 12.6, -10], [15, 10.6, -7], [34, 12, -9], [47, 11, -8]].map(([x, y, z], i) => ({ m: stage.solid(gull, { at: [x, y, z] }), x, y, i }));
    }
    stage.finish();

    this.geo = {};
    this.racers = ctx.players.map((p, i) => {
      const x = (i - (n - 1) / 2) * gap;
      const mesh = createCar(p, { label: true, labelScale: 1.15 });
      mesh.rotation.y = Math.PI / 2;
      mesh.position.set(x, 0.05, 0);
      scene.add(mesh);
      const world = new Boxes2D({ gravity: this.tune.gravity });
      const rack = world.add({ y: -0.09, w: WIDE, h: 0.18, heavy: 0, friction: 0.9 });
      const r = { p, x0: x, x, mesh, world, rack, tilt: 0, tiltV: 0, things: [], next: 0, phase: i % 2 ? Math.PI : 0, wait: 0.2, top: 0, hang: 3.4, seen: '', lost: 0, clock: 0, count: 0, buzz: 0 };
      if (!ctx.sim) this.buildRack(r);
      return r;
    });
    this.debris = [];
    if (!ctx.sim) {
      this.puffs = makeParticles(scene, { max: 180 });
      this.confetti = makeConfetti(scene, 260);
      this.pops = makePops(scene);
      this.shake = makeShake();
    }
    this.time = 0;
    this.phase = 'load';
    this.driven = 0;
    this.v = 0;
    this.camX = 0;
    stage.focus.set(0, 2, 0);
    this.updateCamera(0);
  }

  /** The rack: slats on four dowels, the same for a van and a bicycle. */
  buildRack(r) {
    const { stage: S } = this;
    r.frame = new THREE.Group();
    this.scene.add(r.frame);
    S.solid((p, K) => {
      const { C } = S;
      for (let k = 0; k < 8; k++) K.block(WIDE / 8 - 0.05, 0.1, 1.5, C.woodLight, { x: ((k + 0.5) / 8 - 0.5) * WIDE, y: -0.1, bevel: 0.03, kind: KIND.wood });
      for (const z of [-0.62, 0.62]) K.block(WIDE, 0.12, 0.14, r.p.color, { y: -0.21, z, bevel: 0.03, gloss: 0.5 });
      for (const sx of [-1, 1]) {
        K.block(0.08, 0.14, 1.5, r.p.color, { x: sx * (WIDE / 2 - 0.02), y: -0.12, bevel: 0.03, gloss: 0.5 });
        for (const z of [-0.95, 0.95]) K.rod([sx * 1.62, -0.12, z * 0.72], [sx * 1.74, -RACK + 0.42, z], 0.07, C.wood, { kind: KIND.wood });
      }
      for (const z of [-0.95, 0.95]) K.rod([-1.8, -RACK + 0.46, z], [1.8, -RACK + 0.46, z], 0.075, C.wood, { kind: KIND.wood });
      for (const z of [-0.95, 0.95]) for (const s of [-1, 1]) K.orb(s * 1.76, -RACK + 0.44, z, 0.12, C.gold, { seg: 10, kind: KIND.metal, gloss: 0.7 });
    }, { parent: r.frame });
    r.hook = S.solid((p, K) => {
      p.ink('#d9cdb8').cyl(0.022, 0.022, 24, 5, { y: 0.4, cap: false });
      K.turned([[0, 0.1], [0.13, 0.14], [0.13, 0.4], [0, 0.44]], S.C.brand, { seg: 12, gloss: 0.6 });
      p.ink(BRASS, { kind: KIND.metal, gloss: 0.8 }).tube([[0, 0.12, 0], [0, 0, 0], [0.11, -0.08, 0], [0.1, -0.2, 0], [-0.02, -0.24, 0], [-0.1, -0.16, 0]], 0.03, 6);
    }, { at: [r.x, 20, 0] });
  }

  thing(kind) {
    const S = this.stage;
    if (this.ctx.sim) return null;
    this.geo[kind] ||= S.stamp((p, K) => LUGGAGE[kind].draw(K, p));
    const m = new THREE.Mesh(this.geo[kind], S.material);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  // ------------------------------------------------------------------ packing

  /** Where the bag on r's hook is (its middle, from the middle of the rack) and how fast it swings. */
  swing(r, ahead = 0) {
    const { sway, pace, paceMore } = this.tune;
    const w = Math.min(2.9, pace + paceMore * r.next);
    const a = r.phase + w * ahead;
    return { x: Math.sin(a) * sway, v: Math.cos(a) * sway * w, w };
  }
  /** How long a bag let go of now takes to land. */
  fall() {
    return Math.sqrt((2 * this.tune.drop) / this.tune.gravity);
  }

  letGo(r) {
    const { ctx } = this;
    if (this.phase !== 'load' || r.wait > 0) return;
    const kind = this.queue[r.next % this.queue.length];
    const L = LUGGAGE[kind];
    const s = this.swing(r);
    const body = r.world.add({ x: s.x, y: r.hang, a: -s.v * 0.03, w: L.w, h: L.h, r: L.r || 0, heavy: L.heavy, friction: L.grip + 0.2, vx: s.v * DRIFT, vy: -0.4 });
    r.things.push({ kind, body, mesh: r.held || this.thing(kind), z: ((r.next * 37) % 7) * 0.02 - 0.06, landed: false });
    r.held = null;
    r.next++;
    r.wait = 0.95;
    ctx.sfx.click();
    this.sendView(r);
  }

  step(dt) {
    const { tune, racers } = this;
    this.time += dt;
    if (this.phase === 'load' && this.time >= LOAD) {
      this.phase = 'ready';
      this.t = 0;
      this.ctx.sfx.whistle();
      for (const r of racers) this.sendView(r);
    }
    // the queue: off, over the bump, and to a stop at the ferry
    let push = 0;
    if (this.phase !== 'load') {
      this.t += dt;
      if (this.phase === 'ready' && this.t > 1.5) {
        this.phase = 'drive';
        this.ctx.sfx.horn();
        this.t = 0;
      }
      if (this.phase === 'drive') {
        const left = this.ride - this.driven;
        const brake = tune.pull;
        const want = left < (this.v * this.v) / (2 * brake) + 0.02 ? 0 : tune.speed;
        const v0 = this.v;
        this.gas = Math.min(1, (want > this.v ? this.gas || 0 : 1) + dt * 1.4);
        this.v = want > this.v ? Math.min(want, this.v + tune.pull * this.gas * dt) : Math.max(0, this.v - brake * dt);
        push = dt ? (this.v - v0) / dt : 0;
        this.driven += this.v * dt;
        // everything up there rattles, and the quay holds its breath
        if ((this.rattle = (this.rattle ?? 0.6) - this.v * dt) < 0) {
          this.rattle = 0.7 + Math.random() * 0.9;
          this.ctx.sfx.rattle();
        }
        if (!this.gasped && racers.some((r) => r.x0 + this.driven > this.bumpAt - 4.5)) {
          this.gasped = true;
          this.ctx.sfx.gasp();
        }
        if (this.v === 0 && this.t > 1) {
          this.phase = 'stop';
          this.t = 0;
        }
      }
    }
    for (const r of racers) {
      r.x = r.x0 + this.driven;
      if (this.phase === 'drive') this.bumpety(r);
      const waited = r.wait > 0;
      r.wait -= dt;
      if (waited && r.wait <= 0) this.sendView(r); // (or the button on the phone stays grey)
      if (this.phase === 'load') {
        r.phase += this.swing(r).w * dt;
        if (!r.held && r.wait <= 0.25 && !this.ctx.sim) r.held = this.thing(this.queue[r.next % this.queue.length]);
      }
      r.clock += dt;
      while (r.clock >= STEP) {
        r.clock -= STEP;
        this.physics(r, STEP, push);
      }
      // what is still up there, and how high it goes
      let top = 0;
      let count = 0;
      for (const o of [...r.things]) {
        const b = o.body;
        if (b.y < -0.85 || Math.abs(b.x) > 5) this.fallOff(r, o);
        else {
          const up = b.r || (Math.abs(b.s) * b.w + Math.abs(b.c) * b.h) / 2;
          if (b.vy > -2.5 || b.y < 1) top = Math.max(top, b.y + up);
          if (!o.landed && r.world.touching(b).length) {
            o.landed = true;
            this.land(r, o);
          }
          if (o.landed) count++;
        }
      }
      r.top = top;
      r.hang += (Math.max(2.9, top + tune.drop + 0.6) - r.hang) * Math.min(1, dt * 3);
      if (count !== r.count) {
        r.count = count;
        this.sendView(r);
      }
    }
  }

  /** The front wheels, the back wheels, and then a look at the roof. */
  bumpety(r) {
    const { sfx, feel } = this.ctx;
    const over = (r.x + 1.25 > this.bumpAt) + (r.x - 1.25 > this.bumpAt);
    if (over > (r.over || 0)) {
      r.over = over;
      if (over === 1) {
        sfx.thud();
        feel(r.p, 'BUMP!', 'bad');
        this.shake?.kick(0.22);
      } else sfx.bump(0.7);
    }
    if (over < 2 || r.past || r.x - 1.25 < this.bumpAt + 2.4) return;
    r.past = true;
    if (!r.count || r.shed) return;
    sfx.ding();
    this.pops?.pop(pick(['STILL ALL THERE!', 'GLUE!', 'TA-DA!']), { x: r.x, y: RACK + r.top + 0.9, z: 1 }, '#ffe08a', 1.2);
    feel(r.p, 'Still all there!', 'great');
  }

  physics(r, dt, push) {
    const { tune } = this;
    // the load leans the car over
    let load = 0;
    for (const o of r.things) if (o.landed) load += o.body.m * Math.max(-3, Math.min(3, o.body.x));
    const want = Math.max(-0.17, Math.min(0.17, -load * tune.lean));
    r.tiltV += ((want - r.tilt) * 30 - r.tiltV * 4.4) * dt;
    r.tilt += r.tiltV * dt;
    // the wheels go over the bump, the front ones first
    const at = (x) => {
      const u = (x - this.bumpAt) / BUMP;
      return Math.abs(u) < 0.5 ? tune.bump * (0.5 + 0.5 * Math.cos(u * Math.PI * 2)) : 0;
    };
    const [front, back] = [at(r.x + 1.25), at(r.x - 1.25)];
    const up = (front + back) / 2;
    const nose = Math.atan2(front - back, 2.5) - push * 0.008;
    r.up = (r.up || 0) + (up - (r.up || 0)) * Math.min(1, dt * 34);
    r.nose = (r.nose || 0) + (nose - (r.nose || 0)) * Math.min(1, dt * 34);
    const a = r.tilt + r.nose;
    const b = r.rack;
    const [x, y] = [Math.sin(a) * 0.09, r.up - Math.cos(a) * 0.09];
    b.vx = (x - b.x) / dt;
    b.vy = (y - b.y) / dt;
    b.va = (a - b.a) / dt;
    r.world.g[0] = -push;
    // what is in the air rights itself: a good place should be a good place
    for (const o of r.things) if (!o.landed) o.body.va = -o.body.a * 9;
    r.world.step(dt);
  }

  land(r, o) {
    const { sfx } = this.ctx;
    this.ctx.feel(r.p, '', 'tick');
    if (o.kind === 'piano') [0, 1, 3].forEach((n) => sfx.note(n));
    else if (o.kind === 'ball' || o.kind === 'flamingo') sfx.bubble();
    else sfx.thud(0.5);
    if (this.puffs) for (let i = 0; i < 4; i++) this.puffs.emit({ pos: { x: r.x + o.body.x, y: RACK + o.body.y - 0.3, z: 0.7 }, vel: { x: 0, y: 0.8, z: 0.6 }, spread: 1.4, color: '#e9dcc4', size: 0.34, grow: 1.6, life: 0.5 });
  }

  fallOff(r, o) {
    const { sfx } = this.ctx;
    r.world.remove(o.body);
    r.things = r.things.filter((x) => x !== o);
    r.lost++;
    if (this.phase !== 'load') r.shed = (r.shed || 0) + 1;
    r.buzz++;
    sfx.clunk();
    r.mesh.userData.sad?.(0.8);
    this.sendView(r);
    // (one word is enough for a whole avalanche)
    if (this.time - (r.told ?? -9) > 0.8) {
      r.told = this.time;
      this.ctx.feel(r.p, 'Oh no!', 'bad');
    }
    if (!o.mesh) return;
    const b = o.body;
    this.debris.push({ m: o.mesh, r: LUGGAGE[o.kind].r || 0, w: b.w, h: b.h, x: r.x + b.x, y: RACK + b.y, z: 0.9, vx: b.vx + this.v * 0.9, vy: Math.min(0, b.vy), stop: 6.4 + Math.random() * 3.6, a: b.a, va: b.va + (Math.random() - 0.5) * 2 });
    this.pops?.pop(['NOT THE ' + LUGGAGE[o.kind].name.replace(/^Grandma's /, '').toUpperCase() + '!', 'OOPS!', 'CRASH!'][r.lost % 3], { x: r.x + b.x, y: RACK + 1, z: 1.5 }, r.p.color, 1.1);
  }

  /** Things that fell off lie about on the quay. */
  moveDebris(dt) {
    for (const d of this.debris) {
      if (d.still) continue;
      const low = d.r || (Math.abs(Math.sin(d.a)) * d.w + Math.abs(Math.cos(d.a)) * d.h) / 2;
      d.vy -= 18 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += (d.stop - d.z) * Math.min(1, dt * 3.4);
      d.a += d.va * dt;
      if (d.y < low) {
        d.y = low;
        if (d.vy < -3) this.ctx.sfx.thud(0.35);
        d.vy *= -0.32;
        const k = Math.exp(-dt * 14);
        d.vx *= d.r ? 0.99 : k;
        // onto the nearest side
        const flat = d.r ? d.a : Math.round(d.a / (Math.PI / 2)) * (Math.PI / 2);
        d.va = d.r ? -d.vx / d.r : (flat - d.a) * 9;
        if (!d.r && Math.abs(flat - d.a) < 0.02 && Math.abs(d.vx) + d.stop - d.z < 0.1 && Math.abs(d.vy) < 0.3) d.still = true;
      }
      d.m.position.set(d.x, d.y, d.z);
      d.m.rotation.set(0, 0, d.a);
    }
  }

  // ------------------------------------------------------------------ what you see

  view(p) {
    const r = this.racers.find((x) => x.p === p);
    const n = r.count;
    const base = { screen: 'mg', controls: 'trigger', name: 'Overpacked', buzz: r.buzz, bad: true, text: n ? `${n} thing${n > 1 ? 's' : ''} on the roof` : 'An empty roof' };
    if (this.phase !== 'load') return { ...base, label: 'HOLD ON!', sub: 'here comes the bump', wait: true };
    const L = LUGGAGE[this.queue[r.next % this.queue.length]];
    return { ...base, label: 'DROP', sub: L.name, wait: r.wait > 0 };
  }
  sendView(r) {
    const v = this.view(r.p);
    const key = `${v.label}|${v.sub}|${v.wait}|${v.text}|${v.buzz}`;
    if (key === r.seen) return;
    r.seen = key;
    this.ctx.setView(r.p, v);
  }
  input(p, msg) {
    const r = this.racers.find((x) => x.p === p);
    if (r && msg.t === 'btn' && msg.down && this.running) this.letGo(r);
  }

  updateCamera(dt) {
    const s = this.shake?.offset(dt);
    const aim = this.phase === 'load' ? 0 : Math.min(this.driven, this.ride) * 0.94;
    this.camX += (aim - this.camX) * (dt ? 1 - Math.exp(-dt * 5) : 1);
    // (further off when somebody builds a tower)
    const high = this.phase === 'load' ? RACK + Math.max(...this.racers.map((r) => r.hang)) + 1.4 : 0;
    const back = Math.max(this.racers.length > 4 ? 37.5 : 34, high * 3.3 - 5);
    this.back = this.back ? this.back + (back - this.back) * (1 - Math.exp(-dt * 1.6)) : back;
    this.camera.position.set(this.camX, 7.9, this.back);
    if (s) this.camera.position.addScaledVector(s, 0.7);
    this.camera.lookAt(this.camX, 6.35 + (this.back - 34) * 0.1, 0);
  }

  effects(dt, t) {
    for (const r of this.racers) {
      const m = r.mesh;
      m.position.set(r.x, 0.05 + (r.up || 0), 0);
      m.rotation.order = 'YXZ';
      m.rotation.x = -((r.nose || 0) + r.tilt * 0.55);
      m.userData.state.moving = Math.min(1, this.v / 5);
      m.userData.tick(dt, t);
      if (r.frame) {
        r.frame.position.set(r.x, RACK + (r.up || 0), 0);
        r.frame.rotation.z = r.tilt + (r.nose || 0);
        for (const o of r.things) {
          o.mesh.position.set(r.x + o.body.x, RACK + o.body.y, o.z);
          o.mesh.rotation.set(0, 0, o.body.a);
        }
        // the bag on its hook
        const s = this.swing(r);
        const come = Math.max(0, r.wait) ** 2 * 13;
        const gone = this.phase === 'load' ? 0 : this.time - LOAD;
        const y = r.hang + come + gone * 9;
        const L = LUGGAGE[this.queue[r.next % this.queue.length]];
        if (r.held) {
          r.held.position.set(r.x + s.x, RACK + y, 0);
          r.held.rotation.set(0, Math.sin(this.time * 1.3) * 0.12, -s.v * 0.03);
          r.held.visible = gone < 2;
        }
        r.hook.position.set(r.x + s.x, RACK + y + (L.r || L.h / 2) + 0.2, 0);
        r.hook.rotation.z = -s.v * 0.03;
        r.hook.visible = gone < 2;
      }
    }
    this.moveDebris(dt);
    this.water?.forEach((m, k) => {
      m.position.x = bumpMid(this) + Math.sin(t * 0.7 + k * 1.9) * 0.6;
      m.position.y = -1.7 - k * 0.04 + Math.sin(t * 1.1 + k * 1.3) * 0.08;
    });
    this.gulls?.forEach(({ m, x, y, i }) => {
      m.position.set(x + Math.sin(t * 0.4 + i * 2) * 2.4, y + Math.sin(t * 0.9 + i) * 0.4, m.position.z);
      m.rotation.y = Math.sin(t * 0.4 + i * 2 + Math.PI / 2) > 0 ? 0 : Math.PI;
    });
    this.stage.follow?.(this.camX, 3, 0);
    this.puffs?.update(dt);
    this.confetti?.update(dt);
    this.pops?.update(dt);
    this.updateCamera(dt);
  }

  board() {
    const left = Math.max(0, Math.ceil(LOAD - this.time));
    const head = this.phase === 'load' ? `<div class="mg-timer${left <= 5 ? ' last-call' : ''}">${left}</div>` : `<div class="mg-big">${this.phase === 'ready' ? 'Hold on!' : 'Speed bump!'}</div>`;
    return `${head}<div class="mg-scores">${this.racers.map((r) => `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${r.count}</b></div>`).join('')}</div>`;
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.step(dt);
        this.effects(dt, t);
        hud.mg(this.board());
        if (this.phase !== 'load') this.hum ||= sfx.engine?.();
        this.hum?.rev(this.phase === 'ready' ? 0.35 + 0.3 * Math.sin(this.t * 9) ** 2 : this.v / 6);
        if (this.phase !== 'stop' || this.t < 1.1) return;
        this.running = false;
        this.off();
        this.hum?.stop();
        const results = rankBy(this.racers.map((r) => ({ id: r.p.id, value: r.count + Math.min(0.9, r.top / 20), label: `${r.count} thing${r.count === 1 ? '' : 's'}${r.things.some((o) => o.kind === 'moose' && o.landed) ? ', moose included' : ''}` })), true);
        const w = this.racers.find((r) => r.p.id === results.find((x) => x.place === 0).id);
        sfx.crowdCheer();
        this.confetti?.burst({ x: w.x, y: RACK + w.top + 1.5, z: 0 }, [w.p.color, '#eec064', '#fffaf0'], 130, 7);
        for (const r of this.racers) if (r === w) r.mesh.userData.cheer?.(8);
        this.off = engine.onUpdate((d, tt) => {
          for (const r of this.racers) {
            r.clock += d;
            for (; r.clock >= STEP; r.clock -= STEP) this.physics(r, STEP, 0);
          }
          this.effects(d, tt);
        });
        resolve(results);
      });
    });
  }

  /** The car, and all that is still on it. */
  victory(winners) {
    const best = this.racers.filter((r) => winners.includes(r.p));
    const box = new THREE.Box3();
    for (const r of best) for (const o of [r.mesh.userData.body, r.frame, ...r.things.map((x) => x.mesh)]) box.expandByObject(o);
    return { cars: best.map((r) => r.mesh), box, spin: 0.35 };
  }

  labState() {
    return { scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.count + r.top / 20])), out: [] };
  }
  labExtra() {
    return { packed: this.racers.map((r) => r.next), kept: this.racers.map((r) => r.count), shed: this.racers.map((r) => r.shed || 0) };
  }
  dispose() {
    this.off?.();
    this.hum?.stop();
  }
}

const bumpMid = (g) => g.bumpAt - 6;
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/**
 * Looks for a low, level place that carries the middle of the bag, and lets go when it will land
 * there, give or take. The better the packer, the better they see it, and the sooner they know that
 * one more thing would only bring the rest down.
 */
function bot(game, p, skill, rng) {
  const r = game.racers.find((x) => x.p === p);
  const N = 36;
  const at = (k) => ((k + 0.5) / N - 0.5) * WIDE;
  const sees = Math.min(1, 0.1 + skill * 0.9);
  const tall = (L) => (L.r ? L.r * 2 : L.h);
  const weigh = (L) => L.heavy * (L.r ? 3 * L.r * L.r : L.w * L.h);
  /** → [where to put it, how likely it is to come down again (0..1)] */
  const plan = () => {
    const L = LUGGAGE[game.queue[r.next % game.queue.length]];
    const w = L.r ? L.r * 1.4 : L.w;
    // how high the load is, all along the rack
    const high = Array.from({ length: N }, () => 0);
    let load = 0;
    let mass = 0.01;
    for (const { body: b } of r.things) {
      load += b.m * b.x;
      mass += b.m;
      const [hw, hh] = b.r ? [b.r * 0.8, b.r + 0.3] : [(Math.abs(b.c) * b.w + Math.abs(b.s) * b.h) / 2, (Math.abs(b.s) * b.w + Math.abs(b.c) * b.h) / 2];
      for (let k = 0; k < N; k++) if (Math.abs(at(k) - b.x) < hw) high[k] = Math.max(high[k], b.y + hh);
    }
    let best = [Infinity, 0, 0];
    for (let x = -1.85; x <= 1.86; x += 0.1) {
      let top = 0;
      let sum = 0;
      let n = 0;
      for (let k = 0; k < N; k++) if (Math.abs(at(k) - x) < w / 2 + 0.07) {
        top = Math.max(top, high[k]);
        sum += high[k];
        n++;
      }
      // what it would rest on, and how far its middle hangs over
      let [lo, hi] = [9, -9];
      for (let k = 0; k < N; k++) if (Math.abs(at(k) - x) < w / 2 && high[k] > top - 0.06) [lo, hi] = [Math.min(lo, at(k)), Math.max(hi, at(k))];
      const over = Math.max(0, lo + 0.1 - x, x - hi + 0.1);
      const thin = L.r ? 0.5 : Math.max(0, L.h / L.w - 1.1) * 0.22 * (1 + top);
      const tips = Math.min(1, over * 3 + thin + Math.max(0, top + tall(L) - 2.7) * 0.4);
      // up against the edge or a neighbour: that leaves room for the next one
      let gap = 9;
      for (const side of [-1, 1]) {
        let k = Math.round(((x + (side * w) / 2) / WIDE + 0.5) * N - 0.5) + side;
        let d = 0;
        while (k >= 0 && k < N && high[k] < top + 0.2) [k, d] = [k + side, d + WIDE / N];
        gap = Math.min(gap, d);
      }
      const cost = top + (top - sum / n) * 0.7 + tips * 2.4 + Math.min(1.4, gap) * 0.45 + Math.abs(load + weigh(L) * x) * 0.05;
      if (cost < best[0]) best = [cost, x, tips];
    }
    const middle = -Math.max(-0.5, Math.min(0.5, (load / mass) * 0.5));
    return [middle + (best[1] - middle) * sees + (rng() + rng() - 1) * (1.15 - skill * 1.02), best[2]];
  };
  let want = 0;
  let rest = 0.4 + rng() * 0.6;
  let seen = -1;
  let dares = true;
  let greed = 0;
  return {
    step(dt, t, view, send) {
      if (!game.running || game.phase !== 'load' || r.wait > 0) return;
      if (r.next !== seen) {
        seen = r.next;
        const [x, tips] = plan();
        want = x;
        dares = r.count < 4 || tips < 1.25 - skill * 0.75 + rng() * 0.3 + greed;
        rest = 0.12 + rng() * (0.95 - skill * 0.35);
      }
      if ((rest -= dt) > 0) return;
      if (!dares) {
        // the longer it dangles there, the harder it is to leave it
        if (rest < -3) [seen, greed] = [-1, greed + 0.2];
        return;
      }
      const s = game.swing(r);
      const lands = s.x + s.v * DRIFT * game.fall();
      if (Math.abs(lands - want) < Math.abs(s.v) * dt * 0.6 + 0.05) {
        send({ t: 'btn', down: true });
        send({ t: 'btn', down: false });
      }
    },
  };
}

export default {
  id: 'overpacked',
  name: 'Overpacked',
  howTo: `You are off on holiday, and everything is coming with you. Tap to drop the bags onto your roof rack. After ${LOAD} seconds everyone drives over a speed bump, and only what stays on counts.`,
  controlsText: 'Tap to let go of the bag',
  create: (ctx) => new Overpacked(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { sway: [1.5, 2.3, 0.05], pace: [1.3, 2.4, 0.05], drop: [1.6, 3, 0.1], lean: [0.005, 0.04, 0.002], bump: [0.12, 0.5, 0.02], speed: [3.6, 6, 0.2], pull: [1, 4, 0.2] },
  labGoals: { duration: [35, 60] },
  labChecks: (records) => {
    const packed = records.flatMap((r) => r.extra?.packed || []);
    const kept = records.flatMap((r) => r.extra?.kept || []);
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    return [
      { name: 'things kept', value: kept.length ? sum(kept) / kept.length : null, lo: 3.6, hi: 10, softLo: 1.5, softHi: 16, weight: 1 },
      { name: 'share lost', value: sum(packed) ? 1 - sum(kept) / sum(packed) : null, lo: 0.3, hi: 0.72, softLo: 0.1, softHi: 0.92, weight: 1 },
    ];
  },
};
