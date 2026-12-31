import * as THREE from 'three';
import { rankBy, makeParticles, makeConfetti, makePops, makeShake, phoneLine } from './common.js';
import { clamp } from '../engine.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { BRASS, CARD, KIND, makeSet } from '../world/model/stage.js';
import { noise, rng } from '../world/nye/util.js';
import { HillCar, makeTerrain, VEHICLE_PHYS, wrap } from './hillPhysics.js';
import { num, nth } from '../../shared/svenska.js';

// lab:tuning:start
const TUNING = {
  length: 300,
  steep: 1,
  kick: 1,
  power: 72,
  airTorque: 7.5,
};
// lab:tuning:end
const RANGES = { length: [240, 340], steep: [0.7, 1.3], kick: [0.7, 1.4], power: [55, 90], airTorque: [5, 11] };

const LANE = 2.6;
const TIME_LIMIT = 50;
const FINISH_GRACE = 10;
const CRASH_TIME = 1.3;
const BEHIND = 28; // m behind the leader: out of the picture, so balloons come for the car…
const DROP = 17; // …and let go of it this far behind the leader, or behind everybody else
const FLY = 2; // s, that takes

const mix = (a, b, t) => a + (b - a) * t;
const SHELVES = [
  // the sheets of card the hill is cut from, behind the lanes: [how far back it begins, how much higher, the card's colour]
  [3.2, 1.3, '#e3ebe9'],
  [10, 2.7, '#c3d5da'],
  [18, 3.4, '#93b0bd'],
  [27, 4.6, '#6a8fa3'],
];
const SHEETS = ['#bfd8df', '#86b1c1', '#5890a6', '#3a6f89', '#28546c', '#1c3f55', '#132d41']; // and in front of them, from the top down

/**
 * The hill is cut from sheets of card, one behind the other, and the lanes are strips of a wooden
 * toy road laid over its top edge. A gondola lift goes up behind them, all the way to the summit.
 */
function buildHill(S, { terrain: ter, zFront, zBack, lanes }) {
  const { pen: p, kit: K, C } = S;
  const L = ter.length;
  const [X0, X1] = [-36, L + 52];
  const N = Math.ceil(X1 - X0);
  const h = (x) => ter.height(Math.min(L + 40, Math.max(0, x)));
  const part = (x) => p.chunk(`hill${Math.floor((x - X0) / 48)}`);
  // the lie of the land, metre by metre, smoothed over 2w metres
  const profile = (w, fn) => Array.from({ length: N + 1 }, (_, i) => {
    let s = 0;
    for (let k = -4; k <= 4; k++) s += h(X0 + i + (k * w) / 4);
    return fn(X0 + i, s / 9, i);
  });
  const read = (list) => (x) => {
    const u = Math.min(N - 0.001, Math.max(0, x - X0));
    const i = Math.floor(u);
    return mix(list[i], list[i + 1], u - i);
  };
  const back = [];
  SHELVES.forEach(([dz, up], k) => {
    const under = back[k - 1]?.list;
    const list = profile(5 + k * 5, (x, y, i) => Math.max((under ? under[i] : y) + up + (noise(x * 0.07 + k * 9, k * 3.1) - 0.5) * (1.6 + k * 1.1), (under ? under[i] : h(x)) + 0.8));
    back.push({ list, y: read(list), z: zBack - dz });
  });
  const front = [];
  for (let k = 0; k < SHEETS.length; k++) {
    const above = front[k - 1]?.list;
    const list = profile(1.5 + k * 2.5, (x, y, i) => Math.min(y - 1.05 - k * 1.5 - k * k * 0.1 + (noise(x * 0.09 + k * 7, k * 5.3) - 0.5) * (0.5 + k * 0.5), (above ? above[i] : h(x)) - 0.75));
    front.push({ list, y: read(list), z: zFront + 0.8 * (k + 1) });
  }
  const isPit = (x, r = 0) => ter.pits.some((q) => x > q.x0 - 0.3 - r && x < q.x1 + 0.3 + r);

  // -------------------------------------------------------------- the strips it is all made of
  /** Every stretch of 48 m and every pit begins a strip of its own: fn(a, b, xs, inPit). */
  const cuts = [X0, X1, ...ter.pits.flatMap((q) => [q.x0 - 0.3, q.x1 + 0.3])];
  for (let x = X0 + 48; x < X1; x += 48) cuts.push(x);
  cuts.sort((a, b) => a - b);
  const stretch = (step, fn) => {
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1], cuts[i]];
      if (b - a < 0.01) continue;
      const pit = isPit((a + b) / 2);
      const n = Math.max(1, Math.round((b - a) / (pit ? 0.2 : step)));
      part((a + b) / 2);
      fn(a, b, Array.from({ length: n + 1 }, (_, k) => mix(a, b, k / n)), pit);
    }
  };
  /** Lying: from z1 at the front to z0 at the back. Standing: from y0(x) up to y1(x), facing the front. */
  const lie = (xs, z1, z0, y, color, o) => p.ink(color, o).sheet(xs, [z1, z0], (x, z) => [x, y(x), z]);
  const stand = (xs, z, y0, y1, color, o) => p.ink(color, o).sheet(xs, [0, 1], (x, v) => [x, v ? y1(x) : y0(x), z]);
  const snow = { kind: KIND.snow };

  // -------------------------------------------------------------- the top: snow, and a wooden road for every lane
  stretch(0.5, (a, b, xs, pit) => {
    const ground = (x) => h(x) - 0.07;
    if (pit) {
      lie(xs, zFront, zBack - 1.4, h, '#6d4a34');
    } else {
      let z = zFront;
      for (let i = 0; i < lanes; i++) {
        const c = -i * LANE;
        lie(xs, z, c + 0.98, ground, C.snow, snow);
        stand(xs, c + 0.98, ground, h, C.woodDark, { kind: KIND.wood });
        lie(xs, c + 0.98, c + 0.84, h, C.woodDark, { kind: KIND.wood });
        lie(xs, c + 0.84, c - 0.84, h, i % 2 ? '#c99c64' : '#d2a76f', { kind: KIND.wood, gloss: 0.3 });
        for (const s of [-1, 1]) lie(xs, c + s * 0.48 + 0.13, c + s * 0.48 - 0.13, (x) => h(x) + 0.008, '#8a5e3a', { kind: KIND.wood });
        lie(xs, c - 0.84, c - 0.98, h, C.woodDark, { kind: KIND.wood });
        z = c - 0.98;
        // the joints between the pieces of road
        for (let x = Math.ceil(a / 6) * 6; x < b; x += 6) {
          const [y0, y1] = [h(x - 0.04) + 0.012, h(x + 0.04) + 0.012];
          p.ink('#7a5233').quad([x - 0.04, y0, c + 0.84], [x + 0.04, y1, c + 0.84], [x + 0.04, y1, c - 0.84], [x - 0.04, y0, c - 0.84]);
        }
      }
      lie(xs, z, zBack - 1.4, ground, C.snow, snow);
    }
    // the cut edge: plies of pale and dark wood
    ['#ead2a6', '#a87848', '#ead2a6', '#a87848', '#ead2a6'].forEach((c, k) => stand(xs, zFront, (x) => h(x) - 0.07 - 0.13 * (k + 1), (x) => h(x) - 0.07 - 0.13 * k, c, { kind: KIND.wood }));
    stand(xs, zFront, (x) => front[0].y(x) - 0.3, (x) => h(x) - 0.72, SHEETS[0]);
  });
  // the sheets in front, each a little lower and a little darker
  front.forEach(({ y, z }, k) => {
    const next = front[k + 1];
    const color = SHEETS[k];
    const c = new THREE.Color(color);
    const edge = c.clone().lerp(new THREE.Color(CARD), 0.5).toArray();
    stretch(1, (a, b, xs) => {
      lie(xs, z, z - 0.8, y, k ? c.clone().lerp(new THREE.Color('#ffffff'), 0.12).toArray() : C.snow, k ? {} : snow);
      stand(xs, z, (x) => y(x) - 0.11, y, edge);
      stand(xs, z, (x) => (next ? next.y(x) - 0.3 : y(x) - 9), (x) => y(x) - 0.11, color);
    });
  });
  // the sheets behind, with snow on them
  back.forEach(({ y, z }, k) => {
    const under = back[k - 1]?.y || ((x) => h(x) - 0.07);
    const to = back[k + 1]?.z ?? z - 14;
    const edge = new THREE.Color(SHELVES[k][2]).lerp(new THREE.Color(CARD), 0.6).toArray();
    stretch(1, (a, b, xs) => {
      if (!k) lie(xs, zBack - 1.4, z, (x) => h(x) - 0.07, C.snow, snow);
      stand(xs, z, (x) => under(x) - 0.1, (x) => y(x) - 0.14, SHELVES[k][2]);
      stand(xs, z, (x) => y(x) - 0.14, y, edge);
      lie(xs, z, to, y, C.snow, snow);
    });
  });
  const ground = (x, z) => {
    if (z > zFront) return front[Math.min(SHEETS.length - 1, Math.floor((z - zFront) / 0.8))].y(x);
    let y = h(x);
    for (const b of back) if (z < b.z) y = b.y(x);
    return y;
  };

  // -------------------------------------------------------------- what stands on it
  const on = (x, z, fn, ry = 0) => {
    part(x);
    p.at(x, ground(x, z), z, ry, fn);
  };
  const R = rng(lanes * 3 + Math.round(ter.pits[0]?.x0 || 1));
  /** A fir cut from card, for the sheets in front. */
  const paperFir = (x, k, s) => on(x, front[k].z - 0.35, () => {
    const c = new THREE.Color(SHEETS[Math.min(k + 1, SHEETS.length - 1)]).lerp(new THREE.Color('#2f6a5c'), 0.35);
    const right = [];
    for (let i = 0; i < 4; i++) right.push([(0.62 - i * 0.13) * s, (0.3 + i * 0.48) * s], [(0.3 - i * 0.06) * s, (0.72 + i * 0.48) * s]);
    const line = [[0.07 * s, -0.4], [0.07 * s, 0.3 * s], ...right, [0, 2.5 * s], ...right.map(([a, b]) => [-a, b]).reverse(), [-0.07 * s, 0.3 * s], [-0.07 * s, -0.4]];
    K.upright(line, 0, 0.08, c.toArray(), { edge: c.clone().lerp(new THREE.Color(CARD), 0.4).toArray() });
  });
  for (let x = X0 + 2; x < X1 - 2; x += 0.7 + R() * 1.5) {
    const k = Math.floor(R() * 6);
    const s = 0.5 + k * 0.1 + R() * 0.35;
    if (front[k].y(x) + s * 2.5 < h(x) - 0.25) paperFir(x, k, s);
  }
  // metre marks on the first sheet, just under the lanes
  for (let d = 50; d < L - 10; d += 50) on(d, zFront + 0.4, () => K.banner(`${d} m`, { w: 2, h: 0.72, y: 0.12, bg: CARD, fg: C.brand, legs: false }));
  // a rope along the back of the lanes, and people behind it
  for (let x = X0 + 4; x < X1 - 6; x += 4) {
    if (isPit(x, 1) || isPit(x + 4, 1)) continue;
    on(x, zBack - 0.6, () => K.pole(0, 0, 0.95, { r: 0.055 }));
    p.ink(C.brand).tube(Array.from({ length: 7 }, (_, i) => [x + (i / 6) * 4, h(x + (i / 6) * 4) + 0.78 - Math.sin((i / 6) * Math.PI) * 0.14, zBack - 0.6]), 0.032, 5);
  }
  for (let x = 6, k = 0; x < L + 34; x += 15 + R() * 8, k++) {
    if (isPit(x, 3)) continue;
    part(x);
    p.at(0, h(x), 0, 0, () => K.crowd(x, zBack - 1.9, { n: 7 + (k % 3), spread: 1.7, fx: 0, fz: 1, wave: 0.4, lod: 1, seed: k }));
    on(x + 3.4, zBack - 1.6, () => K.flag(0, 0, { color: [C.brand, C.gold, '#2f6f86'][k % 3], h: 3.6, w: 1.5 }));
    if (k % 2) on(x - 4.4, zBack - 2, () => K.lamp(0, 0, 3.2, 0.9));
  }
  // houses with their lamps lit, and woods between and above them
  const homes = [];
  for (let x = -20, k = 0; x < L + 48; x += 21 + R() * 12, k++) {
    const row = k % 3 === 2 ? 1 : 0;
    const w = 4.6 + (k % 2);
    if (!row && x > L + 3 && x < L + 36) continue; // (the tree and the church stand there)
    homes.push([x, row]);
    on(x, back[row].z - 3.3, () => {
      p.at(0, -0.5, 0, 0, () => K.cottage(0, 0, (R() - 0.5) * 0.3, { w, d: 4, floors: 1 + (k % 2), hue: k, seed: 30 + k, detail: 1, roof: k % 3 ? 'gable' : 'front' }));
      K.shine(0, 1, 2.6, { r: 6, power: 0.5 });
    });
  }
  for (let x = X0 + 2; x < X1 - 2; x += 1.7) {
    const row = Math.floor(R() * 4);
    const near = back[row];
    const z = near.z - (row ? 1.6 : 3.4) - R() * (row === 3 ? 9 : row ? 6 : 2.8);
    if (homes.some(([a, b]) => b === row && Math.abs(a - x) < 4.4)) continue;
    part(x);
    K.brush(x, z, (0.85 + R() * 0.75) * (row ? 1.15 : 0.8), { y: near.y(x) - 0.1, lod: row ? 1 : 2 });
  }
  // mountains a long way off, and clouds on threads
  for (let x = -20, k = 0; x < L + 90; x += 27, k++) {
    part(x);
    const y = back[3].y(x) - 6;
    K.layers(x, zBack - 46 - (k % 2) * 8, { rx: 19 + R() * 5, rz: 9, h: 15 + R() * 9, n: 11, seed: 5 + k, y, colors: ['#4d7186', '#86a6b6', C.snow, C.snow] });
  }
  for (let x = -14, k = 0; x < L + 50; x += 19 + R() * 9, k++) {
    part(x);
    K.paperCloud(x, back[0].y(x) + 12.5 + R() * 4, zBack - 13 - R() * 9, { w: 5 + R() * 3, h: 1.9 + R() * 0.7, seed: k + 2, thread: 16 });
  }

  // -------------------------------------------------------------- the gates, the mud, the summit
  /** A gate across the lanes, seen from the side: a post at either end, a beam with bulbs, and a sign that faces us. */
  const gate = (x, text, w) => on(x, zBack - 0.5, () => {
    const D = zFront + 0.35 - (zBack - 0.5);
    for (const z of [0, D]) p.at(0, 0, z, 0, () => {
      K.turned([[0.42, -0.1], [0.42, 0.12], [0.24, 0.26]], C.woodDark, { seg: 16, kind: KIND.wood });
      for (let k = 0; k < 8; k++) K.turned([[0.16, 0.2 + k * 0.64], [0.16, 0.2 + (k + 1) * 0.64]], k % 2 ? CARD : C.brand, { seg: 14, gloss: 0.5 });
      K.orb(0, 5.55, 0, 0.26, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 14 });
    });
    K.block(0.3, 0.36, D, C.brand, { y: 4.95, z: D / 2, bevel: 0.04, gloss: 0.4 });
    for (let k = 1; k < D / 0.6; k++) for (const s of [-1, 1]) K.bulb(s * 0.2, 5.13, k * 0.6, 0.07);
    p.at(0, 0, D + 0.3, 0, () => {
      K.banner(text, { w, h: 1.15, y: 4.75, legs: false });
      for (let k = 0; k < w / 0.42; k++) K.bulb((k + 0.5) * 0.42 - w / 2, 6.03, 0, 0.085);
      for (const s of [-1, 1]) p.at(s * (w / 2 + 0.05), 5.32, 0.1, 0, () => K.star(C.gold, { R: 0.62, d: 0.1, kind: KIND.metal, gloss: 0.7, glow: 0.1 }));
    });
    K.shine(0, 4, D / 2, { r: 9, power: 0.8 });
  });
  gate(7.5, 'START', 4);
  gate(L, 'TOPPEN', 5);
  part(L);
  for (let i = 0; i < lanes; i++) p.at(0, h(L + 0.5) + 0.02, 0, 0, () => K.chequers(L - 0.1, L + 1.1, -i * LANE - 0.84, -i * LANE + 0.84, { size: 0.42 }));
  for (const q of ter.pits) {
    const y = q.floor + 0.35;
    part(q.x0);
    // the mud fills the dip in the road, whose cut edge runs on underneath it
    const wet = Array.from({ length: 97 }, (_, k) => mix(q.x0, q.x1, k / 96)).filter((x) => h(x) - 0.07 < y);
    const xs = Array.from({ length: 33 }, (_, k) => mix(wet[0], wet.at(-1), k / 32));
    lie(xs, zFront + 0.02, zBack - 1.4, () => y, '#4f3220', { gloss: 0.95 });
    stand(xs, zFront + 0.02, (x) => Math.min(y, h(x) - 0.07), () => y, '#5d3c27', { gloss: 0.8 });
    for (let k = 0; k < 14; k++) K.orb(mix(q.x0, q.x1, R()), y - 0.02, mix(zBack, zFront - 0.3, R()), 0.1 + R() * 0.16, '#5c3b26', { sy: 0.55, gloss: 0.95, seg: 10 });
    const x = q.x0 - 13;
    on(x, zBack - 0.9, () => {
      K.banner('HOPP!', { w: 3.4, h: 1.2, y: 1.5, bg: '#f0b92e', fg: '#4a1a10' });
      for (let k = 0; k < 9; k++) K.bulb((k - 4) * 0.38, 2.84, 0.05, 0.08);
      K.shine(0, 1.8, 1, { r: 5, power: 0.6 });
    });
    on(x, zFront + 0.4, () => K.banner('HOPP!', { w: 1.9, h: 0.72, y: 0.12, bg: '#f0b92e', fg: '#4a1a10', legs: false }));
  }
  on(L + 9.5, back[0].z - 3.2, () => {
    K.bigTree({ x: 0, y: -0.1, z: 0, r: 2.6, h: 8.6 });
    K.shine(0, 3, 1.5, { r: 12, power: 1.2 });
  });
  part(L + 22);
  K.chapel(L + 22, back[0].z - 3.6, { y: back[0].y(L + 22) - 0.1, s: 0.8 });
  for (let k = 0; k < 3; k++) on(L + 4 + k * 5.5, zBack - 2.2, () => K.crowd(0, 0, { n: 10, spread: 2, fz: 1, wave: 0.6, lod: 1, seed: 40 + k }));

  // -------------------------------------------------------------- the lift
  const masts = [];
  for (let x = X0 + 8; x < X1; x += 40) if (!masts.length || x < X1 - 4) masts.push(x);
  const zl = back[0].z - 2;
  const tops = masts.map((x) => back[0].y(x) + 8.4);
  const cable = (x) => {
    const u = Math.min(masts.length - 1.001, Math.max(0, (x - masts[0]) / 40));
    const i = Math.floor(u);
    return mix(tops[i], tops[i + 1], u - i) - Math.sin((u - i) * Math.PI) * 0.7;
  };
  masts.forEach((x, i) => on(x, zl, () => {
    K.turned([[0.5, -0.2], [0.5, 0.2], [0.26, 0.4], [0.17, 8.3], [0.24, 8.5], [0, 8.6]], C.brand, { seg: 14, gloss: 0.4, crease: 0.6 });
    K.block(0.24, 0.24, 1.9, CARD, { y: 8.35, bevel: 0.04 });
    if (i < masts.length - 1) p.at(-x, -ground(x, zl), -zl, 0, () => {
      p.ink('#3d3634', { gloss: 0.4 }).tube(Array.from({ length: 13 }, (_, k) => [x + (k / 12) * 40, cable(x + (k / 12) * 39.99), zl + 0.8]), 0.035, 5);
    });
  }));
  const span = masts.at(-1) - masts[0] - 6;
  const count = Math.floor(span / 21);
  const cabins = S.many((q, k) => {
    k.rod([0, 0, 0], [0, -0.9, 0], 0.045, BRASS, { seg: 6, kind: KIND.metal });
    k.block(0.5, 0.12, 0.2, BRASS, { y: -0.06, kind: KIND.metal, bevel: 0.03 });
    k.block(1.7, 1.45, 1.2, C.brand, { y: -2.4, bevel: 0.16, gloss: 0.6 });
    q.ink('#ffe3a0', { glow: 0.75 }).box(1.44, 0.6, 1.23, { y: -1.75 }).box(1.73, 0.6, 0.9, { y: -1.75 });
    q.ink(CARD, { gloss: 0.3 }).box(1.74, 0.1, 1.24, { y: -2.02 });
    k.snowOn(1.5, 1, 0.12, { y: -0.95 });
  }, count);
  const o = new THREE.Object3D();
  let went = 0;
  S.updaters.push((dt, t) => {
    went = (went + dt * 1.9) % 21;
    for (let i = 0; i < count; i++) {
      const x = masts[0] + 3 + i * 21 + went;
      o.position.set(x, cable(x) - 0.02, zl + 0.8);
      o.rotation.z = Math.sin(t * 1.3 + i * 2) * 0.05;
      cabins.set(i, o);
    }
    cabins.done();
  });
  const stars = [];
  for (let x = -20, k = 0; x < L + 50; x += 13 + R() * 8, k++) stars.push([x, back[0].y(x) + 13 + R() * 6, zBack - 9 - R() * 10, 0.9 + R() * 0.6, k % 3 ? 'gold' : 'white']);
  stars.push([L + 16, back[0].y(L + 16) + 17, zBack - 24, 2.4, 'moon']);
  S.hang(stars, { top: 26 });
  p.chunk('main');
  return { ground, sky: S.sky({ r: 130, h: 84, arc: 2.6, seed: 21 }) };
}

/**
 * Side-on hill climb, everyone in their own lane on the same hill. Hold GAS to climb; in the
 * air GAS tips the nose up and BRAKE tips it down. Land on your roof and you restart a bit
 * further back; fall short of a jump and you're in the mud. Whoever falls so far behind that
 * the camera would lose them is carried back to the others by balloons. First to the summit wins.
 */
class HillClimb {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    this.terrain = makeTerrain(Math.random, { length: this.T.length, steep: this.T.steep, kick: this.T.kick });
    this.zBack = -(n - 1) * LANE - 3.2;
    this.zFront = 1.6;
    const { scene, camera, stage } = makeSet({
      fov: 40,
      wide: 1.45,
      sim: ctx.sim,
      box: [-36, this.terrain.length + 52, this.zBack - 32, this.zFront + 6],
      sun: { size: 25, elev: 42 },
      pool: [0, 0, 46, 40],
      lens: { near: [0.4, 1], far: [0.36, 0.9] },
      floor: (x, z) => this.hill?.ground(x, z) ?? 0,
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) {
      this.hill = buildHill(stage, { terrain: this.terrain, zFront: this.zFront, zBack: this.zBack, lanes: n });
      stage.snow([-26, 26, -12, 16, -20, 14], 150, { round: camera.position });
    }
    stage.finish();
    this.racers = ctx.players.map((p, i) => {
      const type = VEHICLE_PHYS[p.car.type] ? p.car.type : 'f1';
      const car = new HillCar(type, this.terrain, 4, { power: this.T.power, airTorque: this.T.airTorque });
      const pivot = new THREE.Group();
      const mesh = createCar(p, { label: true, labelScale: 1.3 });
      mesh.userData.ground = false; // (it flies: no soft shade that goes up with it)
      mesh.rotation.y = Math.PI / 2; // nose along +x
      const inner = new THREE.Group();
      inner.position.set(-car.spec.com[0], -car.spec.com[1], 0);
      inner.add(mesh);
      pivot.add(inner);
      pivot.position.z = -i * LANE;
      scene.add(pivot);
      // keep the name tag upright above the car
      const label = mesh.userData.label;
      if (label) {
        mesh.remove(label);
        scene.add(label);
      }
      return { p, type, car, pivot, mesh, label, z: -i * LANE, gas: 0, brake: 0, crashT: 0, finish: null, crashes: 0, pits: 0, stuckT: 0, air: 0, spinAcc: 0, lastA: car.a, fade: 0, fly: null, lifts: 0, sunk: new Map() };
    });
    if (!ctx.sim) {
      const three = stage.stamp((q, K) => {
        for (const [x, y, z, r] of [[-0.85, 4.1, 0.15, 0.74], [0.8, 4.3, -0.2, 0.78], [0, 5.25, 0.05, 0.84]]) {
          K.turned([[0.07, -1.24 * r], [0.03, -1.12 * r], [0.42 * r, -0.86 * r], [0.84 * r, -0.36 * r], [r, 0.12 * r], [0.9 * r, 0.6 * r], [0.52 * r, 0.93 * r], [0, 1.02 * r]].map(([a, b]) => [a, b + y]), '#ffffff', { x, z, seg: 20, gloss: 0.75, crease: 9 });
          K.rod([x, y - 1.2 * r, z], [x * 0.35, 1, 0], 0.022, '#f6efe2', { seg: 4 });
        }
      });
      for (const r of this.racers) {
        r.balloons = new THREE.Mesh(three, stage.tint(r.p.color));
        r.balloons.castShadow = true;
        r.balloons.visible = false;
        scene.add(r.balloons);
      }
      this.pops = makePops(scene);
    }
    this.line = phoneLine(ctx, () => this.view());
    this.fx = makeParticles(scene, { max: 260 });
    this.confetti = makeConfetti(scene);
    this.shake = makeShake();
    this.time = 0;
    this.deadline = TIME_LIMIT;
    this.cam = { x: 8, y: 4, d: 18 };
    this.placeCamera(1);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
    this.sync();
  }

  view() {
    return { screen: 'mg', controls: 'pedals', name: 'Uppförsbacke', text: 'Håll in GAS för att klättra!' };
  }

  input(p, msg) {
    if (msg.t !== 'pedal') return;
    const r = this.racers.find((x) => x.p === p);
    if (!r) return;
    r.gas = msg.gas ? 1 : 0;
    r.brake = msg.brake ? 1 : 0;
  }

  /** Put the meshes where the physics says. */
  sync() {
    for (const r of this.racers) {
      r.pivot.position.set(r.car.x, r.car.y, r.z);
      r.pivot.rotation.z = r.car.a;
      if (r.fly && r.balloons) {
        r.balloons.position.set(r.car.x, r.car.y - 0.6, r.z);
        r.balloons.rotation.z = -r.car.a * 0.6 - 0.12;
      }
      if (r.label) r.label.position.set(r.car.x, r.car.y + 2.2, r.z);
    }
  }

  placeCamera(k, dt = 0) {
    const live = this.racers.map((r) => r.car.x);
    const lead = Math.max(...live);
    const tail = Math.max(Math.min(...live), lead - BEHIND - 1);
    const fx = (lead + tail) / 2 + 2.5;
    const spread = lead - tail;
    this.cam.x += (fx - this.cam.x) * k;
    const ter = this.terrain;
    const fy = (ter.height(Math.max(0, this.cam.x - 6)) + ter.height(this.cam.x) + ter.height(this.cam.x + 6)) / 3 + 1.2;
    this.cam.y += (fy - this.cam.y) * k;
    const d = 14.5 + this.ctx.players.length * 1.6 + spread * 0.5;
    this.cam.d += (d - this.cam.d) * k;
    const o = this.shake.offset(dt);
    const zMid = (this.zFront + this.zBack) / 2;
    this.camera.position.set(this.cam.x - 2 + o.x, this.cam.y + 3.5 + this.cam.d * 0.12 + o.y, zMid + this.cam.d + o.z);
    this.camera.lookAt(this.cam.x, this.cam.y + 0.6 + this.cam.d * 0.055, zMid);
    this.stage.focus.set(this.cam.x, this.cam.y, zMid);
    this.stage.follow(this.cam.x, this.cam.y, zMid);
    // the painted sky stays far behind, whichever way you drive
    this.hill?.sky.position.set(this.cam.x * 0.96 + 6, this.cam.y * 0.97 + 24, zMid + 10);
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    this.hum = sfx.engine?.();
    return new Promise((resolve) => {
      this.offPlay = engine.onUpdate((dt) => {
        this.time += dt;
        for (const r of this.racers) this.stepRacer(r, dt);
        this.lift();
        const busy = this.racers.filter((r) => r.finish == null && !r.fly && r.crashT <= 0);
        this.hum?.rev(busy.length ? busy.reduce((s, r) => s + (r.gas ? 0.35 + Math.min(0.65, r.car.speed / 16) : 0.05), 0) / busy.length : 0);
        const order = this.order();
        order.forEach((r, i) => this.line(r.p, r.finish != null ? `Framme! P${i + 1} på ${num(r.finish, 2)} s` : r.fly ? 'Upp, upp och iväg!' : r.crashT > 0 ? 'Krasch! Strax tillbaka…' : `P${i + 1} · ${Math.round(Math.max(0, r.car.x))} m`));
        const left = this.deadline - this.time;
        hud.mg(this.hudHtml(left));
        if (left <= 0 || this.racers.every((r) => r.finish != null)) {
          this.running = false;
          this.offPlay();
          this.hum?.stop();
          for (const r of this.racers) {
            if (r.fly) this.letGo(r);
            r.car.gas = r.car.brake = 0;
          }
          const results = rankBy(
            this.racers.map((r) => ({
              id: r.p.id,
              value: r.finish != null ? 10000 - r.finish : Math.round(Math.min(r.car.maxX, this.terrain.length) * 10) / 10,
              label: r.finish != null ? `Uppe på ${num(r.finish, 2)} s` : `Kom ${Math.round(Math.max(0, r.car.maxX))} m`,
            })),
            true,
          );
          for (const res of results) {
            const r = this.racers.find((x) => x.p.id === res.id);
            if (res.place === 0) r.mesh.userData.cheer(5);
          }
          resolve(results);
        }
      });
    });
  }

  get lead() {
    return Math.min(this.terrain.length, Math.max(...this.racers.map((r) => r.car.x)));
  }

  /** Where the balloons let go of a car: near the leader, but never in front of anybody, nor into a jump. */
  dropAt(r) {
    const { lead } = this;
    const others = this.racers.filter((o) => o !== r && !o.fly && o.car.x > lead - BEHIND).map((o) => o.car.x);
    let x = clamp(Math.min(lead - DROP, ...others.map((o) => o - 3)), lead - BEHIND + 5, lead - 4);
    for (const p of this.terrain.pits) if (x > p.x0 - 12 && x < p.x1 + 6) x = p.x1 + 7;
    return x;
  }

  /** Balloons for whoever is out of the picture. */
  lift() {
    for (const r of this.racers) if (r.finish == null && !r.fly && r.crashT <= 0 && this.lead - r.car.x >= BEHIND) this.flyTo(r);
  }

  flyTo(r, x = null) {
    const { car } = r;
    r.fly = { t: 0, x0: car.x, y0: car.y, x1: x ?? this.dropAt(r), follow: x == null };
    r.lifts++;
    r.air = r.spinAcc = r.stuckT = 0;
    this.ctx.sfx.whoosh();
    this.ctx.feel(r.p, 'Ballonger!', 'good');
    if (r.balloons) r.balloons.visible = true;
  }

  letGo(r) {
    const { car, fly } = r;
    r.fly = null;
    car.crashed = false;
    car.place(fly.x1);
    car.y += 1.5;
    r.lastA = car.a;
    this.ctx.sfx.pop();
    if (!r.balloons) return;
    r.balloons.visible = false;
    this.pops.pop('POFF!', { x: car.x, y: car.y + 4, z: r.z }, r.p.color, 1.1);
    this.fx.emit({ pos: { x: car.x, y: car.y + 4.4, z: r.z }, vel: { x: 0, y: 2, z: 0 }, spread: 5, color: r.p.color, size: 0.34, gravity: 9, life: 0.9, count: 16 });
  }

  stepRacer(r, dt) {
    const { sfx, float, feel } = this.ctx;
    const car = r.car;
    if (r.fly) {
      const f = r.fly;
      f.t += dt;
      const k = Math.min(1, f.t / FLY);
      const e = k * k * (3 - 2 * k);
      if (f.follow) f.x1 = Math.max(f.x1, this.dropAt(r)); // (the others drive on meanwhile)
      // (never seen coming from further away than the edge of the picture)
      const x0 = Math.max(f.x0, f.x1 - 24);
      const over = Math.max(this.terrain.height(mix(x0, f.x1, e)) + 2.6, mix(f.y0, this.terrain.height(f.x1) + 3, e));
      car.x = mix(x0, f.x1, e);
      car.y = mix(f.y0, over + Math.sin(k * Math.PI) * 2.6, Math.min(1, k * 4));
      car.a = Math.sin(f.t * 5) * 0.16;
      car.vx = car.vy = car.w = 0;
      if (k === 1) this.letGo(r);
      return;
    }
    if (r.finish != null) {
      // roll onto the summit plateau and stop there: once it stands still the brake is a reverse gear, and in
      // the air it tips the nose down
      car.gas = 0;
      car.brake = car.vx > 0.6 && !car.airTime ? 1 : 0;
      car.step(dt);
      if (car.crashed) {
        // (a somersault over the line: back on its wheels)
        car.crashed = false;
        car.place(Math.max(car.x, this.terrain.length + 2));
        r.fade = 1;
      }
      return;
    }
    if (r.crashT > 0) {
      r.crashT -= dt;
      car.gas = car.brake = 0;
      car.step(dt);
      if (r.crashT <= 0) {
        car.crashed = false;
        car.place(car.respawnX());
        r.fade = 1;
        r.stuckT = 0;
      }
      return;
    }
    car.gas = r.gas;
    car.brake = r.brake;
    const wasAir = !car.wheels.some((w) => w.contact);
    car.step(dt);
    const air = !car.wheels.some((w) => w.contact);
    // style: big air and flips
    if (air) {
      r.air += dt;
      r.spinAcc += wrap(car.a - r.lastA);
    } else {
      if (wasAir && r.air > 0.9 && !car.crashed) {
        float(new THREE.Vector3(car.x, car.y, r.z), `LUFTFÄRD ${num(r.air, 1)} s`, palette.gold[300]);
        feel(r.p, 'Luftfärd!', 'great');
        sfx.ding();
      }
      if (Math.abs(r.spinAcc) > Math.PI * 1.7 && !car.crashed) {
        float(new THREE.Vector3(car.x, car.y + 0.6, r.z), r.spinAcc > 0 ? 'BAKÅTVOLT!' : 'FRAMÅTVOLT!', palette.gold[400]);
        feel(r.p, r.spinAcc > 0 ? 'Bakåtvolt!' : 'Framåtvolt!', 'great');
        sfx.lucky();
      }
      if (wasAir && r.air > 0.5) {
        sfx.bump(Math.min(1, r.air * 0.7));
        feel(r.p, '', 'tick');
        this.fx.emit({ pos: { x: car.x, y: car.y - 0.4, z: r.z }, vel: { x: car.vx * 0.2, y: 1.5, z: 0 }, spread: 1.4, color: '#f6f2ea', size: 0.9, grow: 2, life: 0.7, count: 6 });
        this.shake.kick(Math.min(0.5, r.air * 0.25));
      }
      r.air = 0;
      r.spinAcc = 0;
    }
    r.lastA = car.a;
    // dust from the driven wheels
    if (car.gas && !air && Math.random() < dt * 25) {
      this.fx.emit({ pos: { x: car.x - 1, y: car.y - 0.3, z: r.z }, vel: { x: -2, y: 1.2, z: 0 }, spread: 0.6, color: '#f1e9dc', size: 0.5, grow: 2.2, life: 0.6 });
    }
    if (car.crashed) {
      r.crashes++;
      r.crashT = CRASH_TIME;
      sfx.crash();
      feel(r.p, 'Krasch!', 'bad');
      this.shake.kick(0.6);
      float(new THREE.Vector3(car.x, car.y, r.z), 'KRASCH!', palette.flag.red);
      this.fx.emit({ pos: { x: car.x, y: car.y, z: r.z }, vel: { x: car.vx * 0.2, y: 3, z: 0 }, spread: 3, color: '#a39a9c', size: 0.7, grow: 1.9, life: 1.1, count: 8 });
      this.fx.emit({ pos: { x: car.x, y: car.y, z: r.z }, vel: { x: 0, y: 1.6, z: 0 }, spread: 3.4, color: '#f1e9dc', size: 0.7, grow: 1.8, life: 0.9, count: 7 });
      this.fx.emit({ pos: { x: car.x, y: car.y, z: r.z + 0.4 }, vel: { x: 0, y: 3.4, z: 0.6 }, spread: 3.4, color: palette.gold[400], size: 0.5, grow: 1, life: 0.9, gravity: 6, count: 9, additive: true });
      r.mesh.userData.sad(1.2);
      return;
    }
    const pit = car.inPit;
    if (pit) {
      r.pits++;
      sfx.splash();
      feel(r.p, 'Plask!', 'bad');
      float(new THREE.Vector3(car.x, car.y, r.z), 'PLASK!', '#c9a27a');
      this.fx.emit({ pos: { x: car.x, y: car.y, z: r.z }, vel: { x: 0, y: 5, z: 0 }, spread: 2.5, color: '#5a4128', size: 0.7, grow: 1.4, life: 1, gravity: 9, count: 22 });
      const times = (r.sunk.get(pit) || 0) + 1;
      r.sunk.set(pit, times);
      // (the same mud twice is funny, a third time is not)
      if (times > 1) return void this.flyTo(r, pit.x1 + 7);
      car.place(car.respawnX());
      r.fade = 1;
      return;
    }
    // stuck against something with the gas down: put it back a little
    if (car.speed < 0.6 && car.gas) r.stuckT += dt;
    else r.stuckT = 0;
    if (r.stuckT > 2.2) {
      r.stuckT = 0;
      car.place(car.respawnX());
      r.fade = 1;
    }
    if (car.x >= this.terrain.length) {
      r.finish = this.time;
      if (this.deadline > this.time + FINISH_GRACE) {
        // first to the top: everyone else gets a short last call
        this.deadline = this.time + FINISH_GRACE;
        if (this.racers.length > 1) this.ctx.hud.toast?.(`<b>${FINISH_GRACE} sekunder</b> kvar att nå toppen!`, 2200);
        sfx.whistle?.();
      }
      const place = this.racers.filter((o) => o !== r && o.finish != null).length;
      feel(r.p, `${nth(place + 1)}!`, place ? 'good' : 'great');
      if (place) sfx.ding();
      else sfx.fanfare();
      float(new THREE.Vector3(car.x, car.y, r.z), `TOPPEN! ${num(this.time, 2)} s`, palette.gold[300]);
      this.confetti.burst({ x: car.x, y: car.y + 2, z: r.z }, [r.p.color, palette.gold[400], palette.ivory], 70);
    }
  }

  /** Who is in front? */
  order() {
    return [...this.racers].sort((a, b) => (a.finish ?? 1e9) - (b.finish ?? 1e9) || b.car.x - a.car.x);
  }

  hudHtml(left) {
    const L = this.terrain.length;
    const order = this.order();
    return `
      <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
      <div class="mg-progress">${this.racers
        .map((r) => `<i style="--c:${r.p.color};left:${(Math.min(1, Math.max(0, r.car.x) / L) * 100).toFixed(1)}%" title="${esc(r.p.name)}"></i>`)
        .join('')}<b>TOPPEN</b></div>
      <div class="mg-scores">${order
        .map(
          (r) =>
            `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${
              r.finish != null ? num(r.finish, 2) + ' s' : r.fly ? 'UPP!' : r.crashT > 0 ? 'KRASCH' : Math.round(Math.max(0, r.car.x)) + ' m'
            }</b></div>`,
        )
        .join('')}</div>`;
  }

  animate(dt, t) {
    if (!this.running) for (const r of this.racers) if (r.finish == null && !this.ended) r.car.step(dt); // settle before GO
    this.sync();
    for (const r of this.racers) {
      r.mesh.userData.state.moving = Math.min(1, r.car.speed / 6);
      r.mesh.userData.tick(dt, t);
      if (r.fade > 0) {
        r.fade = Math.max(0, r.fade - dt * 1.5);
        r.mesh.visible = Math.floor(r.fade * 10) % 2 === 0;
      } else r.mesh.visible = true;
    }
    this.fx.update(dt);
    this.pops?.update(dt);
    this.confetti.update(dt);
    this.placeCamera(1 - Math.exp(-dt * 3), dt);
  }

  /** On the plateau, seen from the side: along the lanes there would be humps in the way. */
  victory(winners) {
    return { cars: this.racers.filter((r) => winners.includes(r.p)).map((r) => r.mesh), turn: 0.1, tilt: 0.34, spin: 0.4 };
  }

  labState() {
    return {
      scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.finish != null ? 1000 - r.finish : Math.max(0, r.car.x)])),
      out: [],
    };
  }

  labExtra() {
    return {
      perType: this.racers.map((r) => ({ id: r.p.id, type: r.type, finish: r.finish, crashes: r.crashes, pits: r.pits })),
    };
  }

  dispose() {
    this.ended = true;
    this.hum?.stop();
    this.offPlay?.();
    this.offAnim?.();
  }
}

/** A human-ish driver: sees the screen a beat late, decides a few times a second, a bit greedy on the gas. */
function bot(game, p, skill, rng) {
  const hist = [];
  let next = 0;
  let gas = 0;
  let brake = 0;
  return {
    step(dt, t, view, send) {
      const r = game.racers.find((x) => x.p === p);
      const car = r.car;
      hist.unshift({ t, x: car.x, vx: car.vx, a: car.a, rel: car.relPitch, ground: car.wheels.some((w) => w.contact) });
      if (hist.length > 40) hist.pop();
      if (t < next || !game.running) return;
      next = t + 0.12 + (1 - skill) * 0.22 + rng() * 0.06;
      const lag = 0.12 + (1 - skill) * 0.22;
      const s = hist.find((h) => t - h.t >= lag) || hist[hist.length - 1];
      let g = 1;
      let b = 0;
      if (s.ground) {
        const lim = 0.45 + skill * 0.25 + (rng() - 0.5) * 0.3 * (1 - skill);
        if (s.rel > lim) {
          g = 0;
          b = s.rel > lim + 0.25 ? 1 : 0;
        }
      } else {
        const land = Math.atan(car.terrain.slopeAt(s.x + s.vx * 0.5));
        const err = wrap(s.a - land);
        const tol = 0.08 + (1 - skill) * 0.25;
        g = err < -tol ? 1 : 0;
        b = err > tol ? 1 : 0;
      }
      if (rng() < (1 - skill) * 0.25) {
        g = 1;
        b = 0;
      }
      if (g !== gas || b !== brake) {
        gas = g;
        brake = b;
        send({ t: 'pedal', gas, brake });
      }
    },
  };
}

export default {
  id: 'hill-climb',
  name: 'Uppförsbacke',
  endWord: 'I MÅL!',
  howTo:
    'Kör ikapp uppför en guppig backe, var och en i sitt eget spår. Håll in GAS för att klättra, men för mycket gas i branten och du slår runt! I luften lyfter GAS nosen och BROMS sänker den: landa på hjulen. Hoppa över lergroparna. Hamnar du långt efter hämtar ballongerna dig. Först till toppen vinner.',
  controlsText: 'Håll in GAS (höger) · BROMS (vänster) · luta bilen i luften',
  create: (ctx) => new HillClimb(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    // Vehicle fairness: the average finishing place per vehicle type should be close.
    const by = {};
    const crashes = [];
    for (const r of records) {
      const extra = r.extra?.perType || [];
      for (const e of extra) {
        const place = r.results.find((x) => x.id === e.id).place / Math.max(1, r.n - 1);
        (by[e.type] ||= []).push(place);
        crashes.push(e.crashes + e.pits);
      }
    }
    const means = Object.values(by).filter((a) => a.length >= 5).map((a) => a.reduce((x, y) => x + y, 0) / a.length);
    const spread = means.length ? Math.max(...means) - Math.min(...means) : 0;
    const mc = crashes.length ? crashes.reduce((a, b) => a + b, 0) / crashes.length : 0;
    return [
      { name: 'vehicle spread', value: spread, lo: 0, hi: 0.18, softHi: 0.45, weight: 1.5 },
      // a crash or two per run is part of the fun; constant crashing isn't
      { name: 'crashes/run', value: mc, lo: 0.6, hi: 2.5, softLo: 0.1, softHi: 5, weight: 1 },
    ];
  },
};
