import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, makeShake, rankBy, scoreHud } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { ToyKit } from '../world/model/toys.js';

/**
 * Incognito: the midsummer fair is full of camper vans, all with the same hat, glasses and false
 * moustache. Every driver is inside one of them, and has to find out which. Ram a van with a driver
 * in it and its disguise comes off; ram an innocent one and yours does.
 */

const X = 14.6; // the green
const Z = 9.2;
const R = 1.02; // a van
const FIND = 6; // seconds to find yourself
const TIME = 62;
const LIMIT = 44; // vans at most
const HATCH = [[-X - 1, 2.2], [X + 1, -2.4]]; // the gates

// lab:tuning:start
const TUNING = {
  crowd: 21, // innocent vans at first
  thin: 8, // …and at the end
  cruise: 3.1,
  turn: 3.4,
  ram: 12.5, // how fast
  ramTime: 0.3,
  ramCd: 2.4,
  bare: 3.2, // seconds without a disguise after ramming an innocent van
  cake: 5, // seconds between cakes
  tempt: 1.9, // seconds until an innocent van fancies it
};
// lab:tuning:end

/** What stands on the green: [x, z, radius, what the phone calls it]. */
const THINGS = [
  [0, -0.4, 2.75, 'the maypole'],
  [-9.8, -5, 1.75, 'the lemonade tent'],
  [9.4, -5.1, 1.15, 'the hay'],
  [11.2, -4.2, 1.1, 'the hay'],
  [-10.4, 5, 1.1, 'the hay'],
  [6.8, 5.3, 1.15, 'the long table'],
  [8.6, 5.3, 1.15, 'the long table'],
  [10.4, 5.3, 1.15, 'the long table'],
];
const PLACES = [[0, -0.4, 'the maypole'], [-9.8, -5, 'the lemonade tent'], [10.3, -4.6, 'the hay on the right'], [-10.4, 5, 'the hay on the left'], [8.6, 5.3, 'the long table'], [HATCH[0][0], HATCH[0][1], 'the left gate'], [HATCH[1][0], HATCH[1][1], 'the right gate'], [0, -Z, 'the top fence'], [0, Z, 'the bottom fence'], [-5.6, 0, 'the maypole'], [5.6, 0, 'the maypole']];

const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ==================================================================== the fair

/** A camper van in disguise. */
function disguise(p, K) {
  const T = new ToyKit({ pen: p, atlas: K.atlas, plan: K.plan, colors: K.C });
  T.stage = K.stage;
  T.on(p, () => {
    const [belt, top, W] = [0.86, 1.52, 1.42];
    const [cream, blue, dark] = ['#f6eeda', '#7fb0bd', '#2c3a44'];
    T.carve([[-1.3, 0.24, 0.12], [1.32, 0.24, 0.14], [1.3, belt], [-1.3, belt]], W, blue, { r: 0.1, steps: 2 });
    T.carve([[-1.3, belt - 0.01], [1.3, belt - 0.01], [1.16, top, 0.32], [-1.22, top, 0.26]], W, cream, { r: 0.13, foot: 0.95, steps: 2 });
    T.block(W + 0.05, 0.06, 2.68, CARD, { y: belt - 0.03, bevel: 0.02 });
    for (const s of [-1, 1]) {
      for (const [z, w] of [[0.72, 0.5], [0.08, 0.52], [-0.58, 0.52]]) p.ink(dark, { gloss: 0.8 }).at(s * (W / 2 + 0.004), 0, z, (s * Math.PI) / 2, (q) => q.picture(0, 1.17, 0, w, 0.34, null));
      for (const z of [0.82, -0.84]) p.at(s * 0.62, 0.31, z, { rz: Math.PI / 2 }, () => {
        T.turned([[0, -0.12], [0.31, -0.12], [0.31, 0.12], [0, 0.12]], '#2d2826', { seg: 14 });
        for (const q of [-1, 1]) T.turned([[0, q * 0.124], [0.16, q * 0.124]].sort((a, b) => q * (b[0] - a[0])), CARD, { seg: 12 });
      });
    }
    p.ink(dark, { gloss: 0.8 }).at(0, 1.18, -1.29, Math.PI, (q) => q.picture(0, 0, 0, 0.94, 0.3, null));
    for (const z of [1.36, -1.36]) T.block(W + 0.06, 0.13, 0.12, CARD, { y: 0.28, z, bevel: 0.04, gloss: 0.6 });
    // the glasses…
    for (const s of [-1, 1]) {
      p.at(s * 0.34, 1.2, 1.33, { rx: Math.PI / 2 - 0.16 }, () => {
        T.turned([[0.3, -0.02], [0.36, 0.03], [0.3, 0.08], [0.27, 0.04]], '#1f1a1c', { seg: 18, gloss: 0.6 });
        T.turned([[0.29, 0.02], [0.15, 0.06], [0, 0.07]], '#fffdf6', { seg: 14, gloss: 0.7, glow: 0.12 });
        p.at(0.06, 0, 0.06, 0, () => T.turned([[0.12, 0.05], [0.07, 0.11], [0, 0.12]], '#1f1a1c', { seg: 10, gloss: 0.8 }));
      });
      T.rod([s * 0.66, 1.24, 1.26], [s * 0.76, 1.24, 0.5], 0.035, '#1f1a1c', { seg: 5 });
      // …the eyebrows
      p.at(s * 0.36, 1.56, 1.3, { rz: s * -0.16 }, () => T.block(0.5, 0.11, 0.13, '#1f1a1c', { bevel: 0.04, kind: CRAFT.cloth }));
    }
    // …the nose, and the moustache
    p.at(0, 0.99, 1.44, { sy: 1.15, sz: 1.2 }, (q) => q.ink('#eda98a', { gloss: 0.4 }).ball(0.17, 10));
    const M = 20;
    const curl = (u) => Math.max(0, Math.abs(u) - 0.72) ** 1.4 * 1.9;
    const lip = [];
    for (let i = 0; i <= M; i++) {
      const u = (i / M) * 2 - 1;
      lip.push([u * 0.92, 0.6 - Math.sin(Math.min(1, Math.abs(u) * 1.35) * Math.PI) * 0.16 + curl(u) + Math.max(0, 1 - Math.abs(u) * 6) * 0.08]);
    }
    for (let i = M; i >= 0; i--) {
      const u = (i / M) * 2 - 1;
      lip.push([u * 0.92, 0.66 + Math.sin(Math.min(1, Math.abs(u) * 1.15) * Math.PI) * 0.15 + curl(u) + Math.max(0, 1 - Math.abs(u) * 6) * 0.12]);
    }
    p.at(0, 0.08, 1.42, { rx: -0.42 }, () => T.upright(lip, 0.2, 0.2, '#1f1a1c', { edge: '#1f1a1c' }));
    // the hat
    p.at(0, top - 0.02, -0.1, { rx: -0.05 }, () => {
      T.turned([[0, 0], [0.7, 0], [0.76, 0.06], [0.7, 0.07], [0.42, 0.05], [0.41, 0.2]], '#7a5136', { seg: 24, kind: CRAFT.cloth });
      T.turned([[0.425, 0.05], [0.425, 0.17]], '#96142a', { seg: 24, kind: CRAFT.cloth });
      T.turned([[0.415, 0.17], [0.38, 0.4], [0.3, 0.47], [0.12, 0.41], [0, 0.39]], '#7a5136', { seg: 24, kind: CRAFT.cloth });
      p.at(0.42, 0.12, 0.1, { rz: -0.35, rx: 0.3 }, () => T.block(0.03, 0.42, 0.12, '#e6b04e', { bevel: 0.01, kind: CRAFT.paper }));
    });
  });
}

function cake(p, K) {
  K.turned([[0, 0], [0.86, 0], [0.9, 0.05], [0.8, 0.07], [0.14, 0.06]], CARD, { seg: 26, gloss: 0.6 });
  K.turned([[0, 0.07], [0.7, 0.07], [0.7, 0.24]], '#e8bf86', { seg: 26, shade: null });
  K.turned([[0.72, 0.22], [0.74, 0.3], [0.72, 0.36]], '#d8405a', { seg: 26 });
  K.turned([[0.7, 0.36], [0.7, 0.54], [0.62, 0.62], [0, 0.62]], '#fffaf0', { seg: 26 });
  for (let k = 0; k < 9; k++) p.at(Math.cos((k / 9) * TAU) * 0.5, 0.68, Math.sin((k / 9) * TAU) * 0.5, { sy: 1.2 }, (q) => q.ink('#d8283c', { gloss: 0.6 }).ball(0.13, 8));
  p.at(0, 0.7, 0, 0, (q) => q.ink('#d8283c', { gloss: 0.6 }).ball(0.16, 8));
  p.at(0.02, 0.66, 0, 0, () => K.paperFlag(0.5, 0.3, '#e6b04e', { tail: true }));
}

const RED = 1; // which wall colour is barn red

function buildFair(S) {
  const { kit: K, pen: p, C } = S;
  K.summer();
  S.table(-1.3, 90);
  S.base([-25, 25, -19.5, 13.8], { plate: 'INCOGNITO' });
  K.lawn([-25, 25, -19.5, 13.8], { step: 2.5 });
  // trodden paths: in at one gate, round the maypole and out at the other
  const path = (pts, w) => pts.slice(1).forEach((b, i) => p.ink('#d9c596', { kind: KIND.snow }).quad(...[[pts[i], -1], [pts[i], 1], [b, 1], [b, -1]].map(([[x, z], s]) => [x + s * w * 0.12, 0.018, z - s * w * 0.5]).reverse()));
  path([[-25, 2.8], [-15.6, 2.2], [-10, 1.3], [-5, 0.2]], 3.2);
  path([[5, -0.8], [10, -1.8], [15.6, -2.4], [25, -2.9]], 3.2);
  p.ink('#d9c596', { kind: KIND.snow }).at(0, 0, -0.4, 0, (q) => q.disc(5.6, 40, { y: 0.022 }));
  p.ink('#86ad5c', { kind: KIND.snow }).at(0, 0, -0.4, 0, (q) => q.disc(3.1, 32, { y: 0.03 }));
  K.maypole(0, -0.4, { h: 6.6, ry: 0.16 });

  // the fence, with an opening on either side
  const [fx, fz] = [X + 0.9, Z + 0.95];
  K.fence([[-fx, 0], [-fx, -fz], [fx, -fz], [fx, -4.8]], { step: 1.5, h: 0.9 });
  K.fence([[fx, 0], [fx, fz], [-fx, fz], [-fx, 4.6]], { step: 1.5, h: 0.9 });
  for (const [x, z] of HATCH) for (const s of [-1, 1]) {
    K.pole(x, z + s * 2.4, 3, { r: 0.12 });
    K.garland([[x, 0.2, z + s * 2.4], [x, 2.9, z + s * 2.4]], 0.2, { seed: x + s, step: 0.3 });
  }

  // on the green
  K.tent(-9.8, -5, 0, { w: 3, d: 2.4, h: 1.9, colors: ['#e6b04e', CARD] });
  p.at(-9.8, 0, -4.6, 0, () => {
    K.block(2.6, 0.86, 0.8, C.woodLight, { kind: KIND.wood });
    K.block(2.8, 0.08, 1, CARD, { y: 0.86, bevel: 0.02 });
    const uv = S.word('LEMONAD', { bg: C.woodLight, fg: '#5a3520', h: 64, line: false });
    p.ink('#ffffff').picture(0, 0.48, 0.41, 2.2, 2.2 / uv.aspect, uv);
    for (const [x, c] of [[-0.9, '#f2cf6a'], [0, '#e6b04e'], [0.9, '#d8607a']]) p.at(x, 0.94, 0, 0, () => K.turned([[0, 0], [0.17, 0], [0.2, 0.46], [0.15, 0.5], [0, 0.5]], c, { seg: 12, gloss: 0.8 }));
    K.person({ x: 0, y: 0, z: -0.8, ry: 0, s: 1.1, hue: 7, k: 1, coat: '#2f6f86', hat: '#e6b04e', wave: true });
  });
  K.bale(9.4, -5.1, { r: 1.02, w: 1.7, ry: 0.5 });
  K.bale(11.2, -4.2, { r: 0.96, w: 1.6, ry: -0.5 });
  K.bale(-10.4, 5, { r: 1.0, w: 1.7, ry: 0.9 });
  K.longTable(8.6, 5.3, 0, { len: 4.6, guests: 4, seed: 2 });

  // round about: the farm, the fiddlers, and the birches
  K.cottage(-17, -15.6, 0.12, { w: 6.4, d: 4.2, floors: 1, hue: RED, seed: 3 });
  K.cottage(15.8, -15.8, -0.14, { w: 7, d: 4.4, floors: 1, hue: RED, seed: 8 });
  K.bandstand(-4.4, -14, 0.1);
  K.tent(4.6, -14.4, -0.1, { w: 5, d: 3, h: 2.2 });
  K.longTable(4.6, -13.4, -0.1, { len: 4, guests: 3, seed: 6, cloth: '#d8607a' });
  K.crowd(-4.6, -11.5, { n: 7, spread: 2.6, fz: 1, seed: 3 });
  K.crowd(10.2, -12.2, { n: 5, spread: 1.6, fz: 1, seed: 5 });
  for (const [x, z, s] of [[-22.6, -11, 1.3], [-20.4, -8.4, 1], [-11.4, -13.6, 1.25], [-22.4, -3.6, 1.1], [-22.8, 8.6, 1.2], [-20.6, 10.6, 0.95], [21, -9.6, 1.2], [22.8, -6.4, 1.05], [10, -16.6, 1.2], [22.4, 4, 1.15], [21, 9.4, 1.05], [23.4, 11.4, 1.2]]) K.birch(x, z, s);
  for (const [x, z, r] of [[-8.6, -12.4, 0.8], [-13.6, -11.8, 0.9], [13, -12, 0.9], [18.8, -11.8, 0.8], [-19.8, 5.4, 0.9], [19.6, 1.4, 0.8], [-14.5, 12, 0.7], [-7.5, 12.4, 0.62], [13.5, 12.2, 0.7], [18.6, 11.8, 0.9]]) K.bush(x, z, r, { flowers: 9 });
  K.bunting([-17, 3.2, -11.4], [-6.8, 3.7, -12.4], { n: 14, sag: 0.8, poles: true });
  K.bunting([7.4, 3.3, -12.6], [17, 3.2, -11.6], { n: 13, sag: 0.8, poles: true });
  for (let k = 0; k < 60; k++) {
    const a = Math.sin(k * 91.7) * 43758.5;
    const b = Math.sin(k * 47.3) * 24634.6;
    const [x, z] = [(a - Math.floor(a) - 0.5) * 48, (b - Math.floor(b)) * 32 - 18.6];
    if (Math.abs(x) < X + 1.6 && Math.abs(z) < Z + 1.6) continue;
    if (z < -11 && Math.abs(x) < 20) continue;
    K.flower(x, 0.1, z, 0.17, ['#fdf3df', '#e6b04e', '#d8607a', '#7f9fd0'][k % 4]);
  }
}

class Incognito {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    const { scene, camera, stage } = makeSet({
      fov: 31,
      wide: 1.65,
      sim: ctx.sim,
      box: [-25, 25, -19.5, 13.8],
      sun: { size: 25, elev: 56, azim: 215, target: [0, 0, -2], intensity: 3.6 },
      pool: [0, -1, 40, 34],
      lens: { near: [0.7, 1], far: [0.4, 0.8], size: 0.006 },
      look: { hemiIntensity: 1.2 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) {
      buildFair(stage);
      const sky = stage.sky({ r: 70, h: 40, z: -4, y: -4, sky: [[0, '#5fa6c8'], [0.6, '#a8d2d8'], [1, '#f3e2b4']], hills: [[0.8, 14, 0.006, '#9fbf8e'], [0.88, 10, 0.01, '#7fa66a']] });
      sky.material.color.set('#c9d2d6');
      sky.material.emissiveIntensity = 0.62;
    }
    stage.finish();

    // the vans: everybody but the drivers has nothing to hide
    this.vans = [];
    this.time = 0;
    const n = ctx.players.length;
    const spots = this.spread(Math.round(this.tune.crowd) + n);
    for (const [x, z] of spots) this.addVan(x, z, Math.random() * TAU);
    const order = [...this.vans].sort(() => Math.random() - 0.5);
    this.racers = ctx.players.map((p, i) => {
      const r = { p, van: null, joy: [0, 0], state: 'van', t: 0, cool: 0, score: 0, hits: 0, slips: 0, cakes: 0, seen: '', buzz: 0, bad: false, since: 0, car: null };
      if (!ctx.sim) {
        r.car = createCar(p, { label: true, labelScale: 1.7 });
        r.car.scale.setScalar(0.86);
        r.car.visible = false;
        scene.add(r.car);
      }
      this.sitIn(r, order[i]);
      return r;
    });
    this.cakes = [];
    this.nextCake = FIND + 1.5;
    this.nextMove = FIND + 2;
    this.news = '';
    this.shells = [];
    if (!ctx.sim) {
      const geo = (this.vanGeo = stage.stamp(disguise));
      this.fleet = stage.many(geo, LIMIT);
      this.obj = new THREE.Object3D();
      this.dolls = this.dancers();
      this.cakeMeshes = Array.from({ length: 3 }, () => {
        const m = stage.solid(cake);
        m.visible = false;
        return m;
      });
      this.puffs = makeParticles(scene, { max: 260 });
      this.confetti = makeConfetti(scene, 260);
      this.pops = makePops(scene);
      this.shake = makeShake();
      this.drawVans(0);
    }
    this.updateCamera(0);
  }

  /** Peg dolls in a ring round the maypole. */
  dancers() {
    const coats = [['#2f6f9a', '#e6b04e'], ['#c8402f', '#fdf3df'], ['#4f8a5f', '#e6b04e']];
    return coats.map(([coat, hat], k) => this.stage.many((p, K) => K.person({ x: 0, y: 0, z: 0, ry: 0, s: 1.05, hue: k * 5, k, coat, hat, wave: true, still: false }), 4));
  }

  spread(n) {
    const out = [];
    for (let k = 0; k < n * 60 && out.length < n; k++) {
      const [x, z] = [(Math.random() * 2 - 1) * (X - 1.2), (Math.random() * 2 - 1) * (Z - 1)];
      if (THINGS.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + R + 0.3)) continue;
      if (out.some(([a, b]) => Math.hypot(x - a, z - b) < 2.7 - k / (n * 60))) continue;
      out.push([x, z]);
    }
    return out;
  }

  addVan(x, z, a) {
    const v = { x, z, a, v: 0, dir: a, go: 0, kx: 0, kz: 0, r: null, act: null, t: Math.random() * 1.5, clue: 0, last: a, hop: 0, ram: 0, wind: 0, seed: Math.random() * 10, gone: false };
    this.vans.push(v);
    return v;
  }
  /** Put a driver in a van; what drove it before is out of a job. */
  sitIn(r, v) {
    v.r = r;
    v.act = null;
    r.van = v;
    r.state = 'van';
    r.t = 0;
    r.since = this.time;
    r.joy = [0, 0];
    r.buzz++;
    r.bad = false;
    r.near = this.where(v);
  }
  drop(v) {
    v.gone = true;
    this.vans = this.vans.filter((x) => x !== v);
  }

  // ------------------------------------------------------------------ innocent driving

  /** Somewhere on the green to go to. */
  somewhere() {
    for (let k = 0; k < 20; k++) {
      const [x, z] = [(Math.random() * 2 - 1) * (X - 1.5), (Math.random() * 2 - 1) * (Z - 1.2)];
      if (!THINGS.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + R + 0.5)) return [x, z];
    }
    return [5, 3];
  }
  /** Somewhere quiet, where nobody else is going, and not right across the green: or they would all meet at the maypole. */
  quiet(v) {
    let best = null;
    for (let k = 0; k < 6; k++) {
      const at = this.somewhere();
      let near = Math.hypot(at[0] - v.x, at[1] - v.z) / 9;
      for (const o of this.vans) {
        if (o === v) continue;
        const [x, z] = o.act?.to || [o.x, o.z];
        near += Math.max(0, 1 - Math.hypot(x - at[0], z - at[1]) / 5);
      }
      if (!best || near < best.near) best = { at, near };
    }
    return best.at;
  }
  think(v) {
    const u = Math.random();
    // (they also dither, turn round and round, and shake the wheel now and then: so do the drivers)
    if (u < 0.6) v.act = { kind: 'go', to: this.quiet(v), go: 0.7 + Math.random() * 0.3, end: 7 };
    else if (u < 0.76) v.act = { kind: 'wait', go: 0, end: 0.5 + Math.random() * 1.4 };
    else if (u < 0.88) v.act = { kind: 'dither', go: 0.9, end: 0.9 + Math.random() * 1.3, a: v.a };
    else v.act = { kind: 'spin', go: 0.8, end: 1 + Math.random() * 1.6, s: Math.random() < 0.5 ? -1 : 1 };
    v.t = v.act.end;
  }
  steer(v, dt) {
    if ((v.t -= dt) <= 0 || !v.act) this.think(v);
    const A = v.act;
    if (A.kind === 'wait') return void (v.go = 0);
    v.go = A.go;
    if (A.kind === 'dither') return void (v.dir = A.a + (Math.sin(v.t * 11) > 0 ? 1.1 : -1.1));
    if (A.kind === 'spin') return void (v.dir = v.a + A.s * 1.2);
    if (A.kind === 'cake' && !this.cakes.includes(A.cake)) return void (v.t = 0);
    // (out by way of the gate)
    if (A.via && (Math.abs(v.x) > X - 1.2 && Math.abs(v.z - A.via[1]) < 1.6)) A.via = null;
    const [tx, tz] = A.via || A.to;
    let [dx, dz] = [tx - v.x, tz - v.z];
    const d = Math.hypot(dx, dz);
    if (d < (A.kind === 'cake' ? 0.4 : 1.3) && A.kind !== 'leave') return void (v.t = 0);
    [dx, dz] = [dx / d, dz / d];
    // round what stands in the way, and round each other
    for (const [x, z, r] of THINGS) {
      const [ox, oz] = [v.x - x, v.z - z];
      const q = Math.hypot(ox, oz) - r - R;
      if (q < 1.7) {
        const w = (1 - Math.max(0, q) / 1.7) * 1.5;
        const l = Math.hypot(ox, oz) || 1;
        const side = Math.sign(ox * dz - oz * dx) || 1;
        dx += (ox / l) * w * 0.55 - (oz / l) * w * side;
        dz += (oz / l) * w * 0.55 + (ox / l) * w * side;
      }
    }
    for (const o of this.vans) {
      if (o === v) continue;
      const [ox, oz] = [v.x - o.x, v.z - o.z];
      const q = ox * ox + oz * oz;
      if (q < 12.25) {
        const l = Math.sqrt(q) || 1;
        const w = (1 - l / 3.5) * 1.3;
        // (those in front they pass on the right, all of them, or two would never get past each other)
        const right = -ox * dx - oz * dz > 0.4 * l ? w * 0.8 : 0;
        dx += (ox / l) * w + (oz / l) * right;
        dz += (oz / l) * w - (ox / l) * right;
      }
    }
    v.dir = Math.atan2(dx, dz);
  }

  // ------------------------------------------------------------------ the game

  step(dt) {
    this.time += dt;
    for (const r of this.racers) this.drive(r, dt);
    this.watchTraffic(dt);
    for (const v of [...this.vans]) {
      if (!v.r) this.steer(v, dt);
      const was = v.dir;
      this.move(v, dt);
      // what gives a driver away
      v.clue *= Math.exp(-dt * 0.13);
      if (Math.abs(wrap(was - v.last)) > 1) v.clue = Math.min(1, v.clue + 0.14);
      v.last = was;
    }
    this.collide(dt);
    this.traffic(dt);
    this.cakeTime(dt);
  }

  drive(r, dt) {
    const { tune } = this;
    r.t += dt;
    r.cool = Math.max(0, r.cool - dt);
    const [x, y] = r.joy;
    const mag = Math.min(1, Math.hypot(x, y));
    const v = r.van;
    if (r.state === 'van') {
      if (mag > 0.22) v.dir = Math.atan2(x, -y);
      v.go = mag > 0.22 ? Math.min(1, mag * 1.2) : 0;
      this.sendView(r); // (only goes out when it says something new)
    } else if (r.state === 'bare') {
      // out in the open: a little faster, and very visible
      if (r.t > 0.55) {
        if (mag > 0.22) v.dir = Math.atan2(x, -y);
        v.go = mag > 0.22 ? 1.4 : 0;
      } else v.go = 0;
      if (r.t > tune.bare) this.hide(r);
    } else if (r.state === 'hit') {
      v.go = 0;
      if (r.t > 1.7) this.hide(r);
    }
  }

  move(v, dt) {
    const { tune } = this;
    if (v.wind > 0) {
      // a breath in before the ram
      v.wind -= dt;
      v.v *= Math.exp(-dt * 14);
      if (v.wind <= 0) {
        v.ram = tune.ramTime;
        this.ctx.sfx.whoosh();
      }
    } else if (v.ram > 0) {
      v.ram -= dt;
      v.v = tune.ram;
      this.hitCheck(v);
    } else {
      const top = v.go * tune.cruise;
      v.v += clamp(top - v.v, -9 * dt, 6 * dt);
      if (v.v > tune.cruise * 1.5) v.v *= Math.exp(-dt * 7);
      const rate = tune.turn * (0.35 + 0.65 * Math.min(1, v.v / tune.cruise));
      v.a += clamp(wrap(v.dir - v.a), -rate * dt, rate * dt);
    }
    v.kx *= Math.exp(-dt * 4);
    v.kz *= Math.exp(-dt * 4);
    v.x += (Math.sin(v.a) * v.v + v.kx) * dt;
    v.z += (Math.cos(v.a) * v.v + v.kz) * dt;
    v.hop = Math.max(0, v.hop - dt * 2.4);
  }

  collide() {
    const { vans } = this;
    for (let i = 0; i < vans.length; i++) {
      const a = vans[i];
      for (let j = i + 1; j < vans.length; j++) {
        const b = vans[j];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const q = dx * dx + dz * dz;
        if (q > 4 * R * R || q < 1e-6) continue;
        const d = Math.sqrt(q);
        const push = (2 * R - d) / 2;
        a.x -= (dx / d) * push;
        a.z -= (dz / d) * push;
        b.x += (dx / d) * push;
        b.z += (dz / d) * push;
      }
      for (const [x, z, r] of THINGS) {
        const [dx, dz] = [a.x - x, a.z - z];
        const d = Math.hypot(dx, dz) || 1;
        if (d < r + R * 0.85) {
          a.x = x + (dx / d) * (r + R * 0.85);
          a.z = z + (dz / d) * (r + R * 0.85);
        }
      }
      const through = a.act?.kind === 'leave' || a.act?.kind === 'come';
      if (!(through && HATCH.some(([, z]) => Math.abs(a.z - z) < 1.7))) a.x = clamp(a.x, -X, X);
      a.z = clamp(a.z, -Z, Z);
    }
  }

  ram(r) {
    const v = r.van;
    if (!this.running || this.time < FIND || r.state !== 'van' || r.cool > 0 || v.wind > 0 || v.ram > 0) return;
    r.cool = this.tune.ramCd;
    v.wind = 0.13;
    v.clue = 1;
  }

  hitCheck(v) {
    const r = v.r;
    if (!r) return;
    for (const o of this.vans) {
      if (o === v) continue;
      const [dx, dz] = [o.x - v.x, o.z - v.z];
      const d = Math.hypot(dx, dz);
      if (d > 2 * R + 0.22 || Math.sin(v.a) * dx + Math.cos(v.a) * dz < 0.35 * d) continue;
      v.ram = 0;
      v.v = 0;
      if (o.r) this.unmask(o.r, r);
      else this.oops(r, o);
      return;
    }
  }

  /** Got one! */
  unmask(r, by) {
    if (r.state === 'hit') return;
    const { sfx } = this.ctx;
    const [v, w] = [r.van, by.van];
    const wasBare = r.state === 'bare';
    by.score += 2;
    by.hits++;
    r.state = 'hit';
    r.t = 0;
    r.buzz++;
    r.bad = true;
    r.lostTo = by.p;
    const d = Math.hypot(v.x - w.x, v.z - w.z) || 1;
    [v.kx, v.kz] = [((v.x - w.x) / d) * 11, ((v.z - w.z) / d) * 11];
    v.v = 0;
    this.news = `${esc(by.p.name)} unmasked ${esc(r.p.name)}!`;
    this.newsAt = this.time;
    sfx.crash();
    sfx.reveal();
    if (!wasBare) this.takeOff(r);
    r.car?.userData.sad?.(1.6);
    this.shake?.kick(0.55);
    this.pops?.pop('UNMASKED!', { x: v.x, y: 3.4, z: v.z }, '#ffe08a', 1.7);
    this.confetti?.burst({ x: v.x, y: 1.4, z: v.z }, [r.p.color, by.p.color, '#fffaf0'], 40, 5);
    this.sendView(r);
    this.sendView(by);
    this.ctx.feel(by.p, `Got ${r.p.name}! +2`, 'great');
    this.ctx.feel(r.p, 'Unmasked!', 'bad');
  }

  /** That was somebody's grandfather. */
  oops(r, o) {
    const { sfx } = this.ctx;
    r.slips++;
    r.state = 'bare';
    r.t = 0;
    r.buzz++;
    r.bad = true;
    o.hop = 1;
    o.act = { kind: 'wait', go: 0 };
    o.t = 1.3;
    const v = r.van;
    [v.kx, v.kz] = [-Math.sin(v.a) * 6, -Math.cos(v.a) * 6];
    sfx.thud();
    sfx.horn?.();
    this.takeOff(r);
    this.news = `${esc(r.p.name)} rammed an innocent van!`;
    this.newsAt = this.time;
    this.shake?.kick(0.3);
    this.pops?.pop(['HEY!', 'MY MOUSTACHE!', 'HOW RUDE!', 'I SELL CARPETS!', 'I HAVE A WIFE!'][Math.floor(Math.random() * 5)], { x: o.x, y: 3.2, z: o.z }, '#fffaf0', 1.35);
    this.sendView(r);
    this.ctx.feel(r.p, 'Wrong van!', 'bad');
  }

  /** The disguise flies off. */
  takeOff(r) {
    if (!r.car) return;
    const v = r.van;
    const m = new THREE.Mesh(this.vanGeo, this.stage.material);
    m.castShadow = true;
    m.position.set(v.x, 0.3, v.z);
    m.rotation.set(0, v.a, 0);
    this.scene.add(m);
    const s = v.x > 0 ? 1 : -1;
    this.shells.push({ m, t: 0, v: [s * (3 + Math.random() * 3), 12 + Math.random() * 2, 4 + Math.random() * 3], w: [Math.random() * 6 - 3, Math.random() * 4 - 2, -s * (4 + Math.random() * 3)] });
    this.puff(v.x, v.z, 9);
  }
  puff(x, z, n = 10) {
    for (let k = 0; k < n; k++) this.puffs?.emit({ pos: { x, y: 0.6, z }, vel: { x: Math.sin(k * 2.4) * 2.4, y: 1.4, z: Math.cos(k * 2.4) * 2.4 }, spread: 1.6, color: k % 3 ? '#fffaf0' : '#e9dcc4', size: 0.85, grow: 1.5, life: 0.75 });
  }

  /** Into another van. */
  hide(r) {
    const old = r.van;
    this.puff(old.x, old.z);
    this.ctx.sfx.pop();
    this.drop(old);
    const others = this.racers.filter((o) => o !== r).map((o) => o.van);
    const free = this.vans.filter((v) => !v.r && !['leave', 'come'].includes(v.act?.kind));
    const far = (v) => Math.min(Math.hypot(v.x - old.x, v.z - old.z) / 8, 1) + Math.min(...others.map((o) => Math.hypot(v.x - o.x, v.z - o.z) / 4), 1) + Math.random() * 0.7;
    let best = null;
    for (const v of free) {
      v.q = far(v);
      if (!best || v.q > best.q) best = v;
    }
    if (!best) {
      const [x, z] = this.somewhere();
      best = this.addVan(x, z, Math.random() * TAU);
    }
    best.clue = 0;
    this.sitIn(r, best);
    this.sendView(r);
  }

  /** Whoever is stuck in traffic for a while goes somewhere else. (The fun lab wants to know how often.) */
  watchTraffic(dt) {
    this.jam ||= [0, 0];
    for (const v of this.vans) {
      if (!v.r && v.act?.kind === 'go' && v.was && v.go) {
        const stuck = Math.hypot(v.x - v.was[0], v.z - v.was[1]) < v.go * this.tune.cruise * dt * 0.45;
        this.jam[1] += dt;
        if (stuck) this.jam[0] += dt;
        v.held = Math.max(0, (v.held || 0) + (stuck ? dt : -dt));
        if (v.held > 0.7) {
          v.held = 0;
          v.act = { kind: 'go', to: this.quiet(v), go: v.act.go, end: 7 };
          v.t = 7;
        }
      }
      v.was = [v.x, v.z];
    }
  }

  /** Vans go home one by one; new ones turn up when too many have lost their moustaches. */
  traffic(dt) {
    if ((this.nextMove -= dt) > 0) return;
    this.nextMove = 0.8;
    const { tune } = this;
    const k = clamp((this.time - FIND) / (TIME - FIND - 6), 0, 1);
    const want = Math.round(tune.crowd + (tune.thin - tune.crowd) * k);
    const free = this.vans.filter((v) => !v.r && v.act?.kind !== 'leave');
    if (free.length > want) {
      const v = free.filter((x) => x.act?.kind !== 'cake')[Math.floor(Math.random() * free.length)];
      if (v) {
        const [x, z] = HATCH[v.x < 0 ? 0 : 1];
        v.act = { kind: 'leave', to: [x * 1.55, z], via: [x * 0.94, z], go: 1 };
        v.t = 30;
      }
    } else if (free.length < want - 1) {
      const [x, z] = HATCH[Math.random() < 0.5 ? 0 : 1];
      const v = this.addVan(x * 1.5, z, x > 0 ? -Math.PI / 2 : Math.PI / 2);
      v.act = { kind: 'come', to: [x * 0.8, z], go: 1 };
      v.t = 5;
      v.v = tune.cruise;
    }
    for (const v of this.vans) {
      if (v.act?.kind === 'leave' && Math.abs(v.x) > X + 7) this.drop(v);
      if (v.act?.kind === 'come' && Math.abs(v.x) < X - 1) v.t = 0;
    }
  }

  cakeTime(dt) {
    const { tune } = this;
    if (this.time > FIND && (this.nextCake -= dt) <= 0 && this.cakes.length < 2 && this.time < TIME - 4) {
      this.nextCake = tune.cake * (0.8 + Math.random() * 0.4);
      let at = null;
      for (let k = 0; k < 24 && !at; k++) {
        const q = this.somewhere();
        if (this.racers.every((r) => Math.hypot(r.van.x - q[0], r.van.z - q[1]) > 3.6 - k * 0.1)) at = q;
      }
      if (at) {
        const c = { x: at[0], z: at[1], t: 0, fan: tune.tempt * (0.7 + Math.random() * 0.6), m: this.cakeMeshes?.find((m) => !m.visible) };
        if (c.m) {
          c.m.visible = true;
          c.m.position.set(c.x, 0, c.z);
        }
        this.cakes.push(c);
        this.ctx.sfx.ding();
      }
    }
    for (const c of this.cakes) {
      c.t += dt;
      // after a while innocent vans fancy some too
      if (c.t > c.fan) {
        c.fan += tune.tempt;
        const near = this.vans.filter((o) => !o.r && !['leave', 'come', 'cake'].includes(o.act?.kind)).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
        const o = near[Math.floor(Math.random() * Math.min(5, near.length))];
        if (o) {
          o.act = { kind: 'cake', to: [c.x, c.z], go: 0.85 + Math.random() * 0.15, cake: c };
          o.t = 9;
        }
      }
      if (c.t < 0.3) continue;
      const v = this.vans.find((o) => o.r?.state !== 'hit' && Math.hypot(o.x - c.x, o.z - c.z) < R + 0.45);
      if (!v) continue;
      this.cakes = this.cakes.filter((x) => x !== c);
      if (c.m) c.m.visible = false;
      v.clue = Math.min(1, v.clue + 0.45);
      this.ctx.sfx.coin();
      this.pops?.pop('NOM!', { x: c.x, y: 2.6, z: c.z }, '#fffaf0', 1.2);
      for (let k = 0; k < 9; k++) this.puffs?.emit({ pos: { x: c.x, y: 0.6, z: c.z }, vel: { x: Math.sin(k * 2.1) * 2, y: 3.2, z: Math.cos(k * 2.1) * 2 }, spread: 1.2, color: k % 2 ? '#fffaf0' : '#d8405a', size: 0.4, grow: 0.8, life: 0.6, gravity: 9 });
      if (v.r) {
        v.r.score++;
        v.r.cakes++;
        v.r.buzz++;
        v.r.bad = false;
        this.sendView(v.r);
        this.ctx.feel(v.r.p, 'Cake! +1', 'good');
      }
    }
  }

  // ------------------------------------------------------------------ what you see

  /** Roughly where a van is, for a driver who has lost themselves. */
  where(v) {
    let best = null;
    for (const [x, z, name] of PLACES) {
      const d = Math.hypot(v.x - x, v.z - z);
      if (!best || d < best[0]) best = [d, name];
    }
    return best[1];
  }
  view(p) {
    const r = this.racers.find((x) => x.p === p);
    const lost = this.time - r.since < 5 || this.time < FIND;
    let text;
    if (this.over) text = 'Hats off!';
    else if (r.state === 'hit') text = `${r.lostTo.name} got you!`;
    else if (r.state === 'bare') text = 'That van was innocent! Drive for it!';
    else if (lost) text = `You’re near ${r.near}. Wiggle!`;
    else text = 'Act natural. Ram the other drivers!';
    return { screen: 'mg', controls: 'joystick-jump', name: 'Incognito', btn: 'RAM', cool: this.tune.ramCd, text, buzz: r.buzz, bad: r.bad };
  }
  sendView(r) {
    const v = this.view(r.p);
    const key = `${v.text}|${v.buzz}`;
    if (key === r.seen) return;
    r.seen = key;
    this.ctx.setView(r.p, v);
  }
  input(p, msg) {
    const r = this.racers.find((x) => x.p === p);
    if (!r) return;
    if (msg.t === 'joy') r.joy = [clamp(Number(msg.x) || 0, -1, 1), clamp(Number(msg.y) || 0, -1, 1)];
    else if (msg.t === 'btn' && msg.down) this.ram(r);
  }

  updateCamera(dt) {
    const s = this.shake?.offset(dt);
    this.camera.position.set(0, 28.4, 23.4);
    if (s) this.camera.position.addScaledVector(s, 0.8);
    this.camera.lookAt(0, 0, -1.5);
  }

  drawVans(t) {
    const { obj, fleet } = this;
    let n = 0;
    obj.rotation.order = 'YXZ';
    for (const v of this.vans) {
      if (v.r && v.r.state !== 'van') continue;
      const roll = Math.min(1, v.v / 3);
      const hop = Math.sin(v.hop * Math.PI * 3) * v.hop;
      obj.position.set(v.x, Math.abs(Math.sin(t * 9 + v.seed)) * 0.05 * roll + Math.abs(hop) * 0.6, v.z);
      obj.rotation.set(v.wind > 0 ? -0.14 : v.ram > 0 ? 0.08 : Math.sin(t * 9 + v.seed) * 0.02 * roll, v.a, Math.sin(t * 7 + v.seed) * 0.03 * roll + hop * 0.12);
      const squash = v.wind > 0 ? 0.92 : 1;
      obj.scale.set(1 / squash, squash, v.ram > 0 ? 1.12 : squash);
      fleet.set(n++, obj);
    }
    fleet.done(n);
  }

  effects(dt, t) {
    this.drawVans(t);
    const { obj } = this;
    // round and round the maypole, a hop at a time
    this.dolls.forEach((d, k) => {
      for (let i = 0; i < 4; i++) {
        const a = ((i * 3 + k) / 12) * TAU + t * 0.35;
        obj.position.set(Math.cos(a) * 2.25, Math.abs(Math.sin(t * 5 + (k % 2) * 0.6)) * 0.28, -0.4 + Math.sin(a) * 2.25);
        obj.rotation.set(0, Math.PI - a + 0.3, 0);
        obj.scale.setScalar(1);
        d.set(i, obj);
      }
      d.done();
    });
    for (const c of this.cakes) {
      if (!c.m) continue;
      const k = Math.min(1, c.t / 0.35);
      c.m.scale.setScalar(k * (1 + Math.sin(k * Math.PI) * 0.25));
      c.m.position.y = Math.abs(Math.sin(t * 3)) * 0.12;
      c.m.rotation.y = t * 0.8;
    }
    for (const r of this.racers) {
      if (!r.car) continue;
      const v = r.van;
      r.car.visible = r.state !== 'van';
      if (r.car.visible) {
        r.car.position.set(v.x, r.state === 'hit' ? Math.max(0, Math.sin(Math.min(1, r.t / 0.6) * Math.PI)) * 1.5 : 0, v.z);
        r.car.rotation.y = v.a + (r.state === 'hit' ? (1 - Math.exp(-r.t * 3)) * 9 : r.t < 0.5 ? r.t * 12.6 : 0);
        r.car.userData.state.moving = Math.min(1, v.v / 4);
      }
      r.car.userData.tick(dt, t);
    }
    for (const s of [...this.shells]) {
      s.t += dt;
      s.v[1] -= 19 * dt;
      s.m.position.x += s.v[0] * dt;
      s.m.position.y += s.v[1] * dt;
      s.m.position.z += s.v[2] * dt;
      s.m.rotation.x += s.w[0] * dt;
      s.m.rotation.y += s.w[1] * dt;
      s.m.rotation.z += s.w[2] * dt;
      if (s.t > 1.3) {
        const k = Math.max(0, 1 - (s.t - 1.3) / 0.35);
        s.m.scale.setScalar(k);
        if (s.m.position.y < 0.5) s.m.position.y = 0.5;
      }
      if (s.t < 1.65) continue;
      this.puff(s.m.position.x, s.m.position.z, 5);
      s.m.removeFromParent();
      this.shells = this.shells.filter((x) => x !== s);
    }
    this.puffs.update(dt);
    this.confetti.update(dt);
    this.pops.update(dt);
    this.updateCamera(dt);
  }

  board() {
    const left = this.time < FIND + 2 ? null : TIME - this.time;
    const scores = Object.fromEntries(this.racers.map((r) => [r.p.id, r.score]));
    const head = this.time < FIND ? '<div class="mg-big">Which one are you?</div>' : this.time < FIND + 2 ? '<div class="mg-big">Happy hunting!</div>' : '';
    const news = this.news && this.time - this.newsAt < 3 ? `<div class="mg-news">${this.news}</div>` : '';
    return head + scoreHud(this.ctx.players, scores, left) + news;
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    let hunt = false;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.step(dt);
        if (!this.ctx.sim) this.effects(dt, t);
        hud.mg(this.board());
        if (!hunt && this.time > FIND) {
          hunt = true;
          sfx.go();
          for (const r of this.racers) this.sendView(r);
        }
        if (this.time < TIME) return;
        this.running = false;
        this.off();
        // hats off
        this.over = true;
        for (const r of this.racers) {
          if (r.state === 'van') this.takeOff(r);
          r.state = 'bare';
          r.t = 0.6;
          r.joy = [0, 0];
          this.sendView(r);
        }
        sfx.reveal();
        const results = rankBy(this.racers.map((r) => ({ id: r.p.id, value: r.score - r.slips * 0.01, label: `${r.score} point${r.score === 1 ? '' : 's'}` })), true);
        for (const r of this.racers)
          if (results.find((x) => x.id === r.p.id).place === 0) {
            r.car?.userData.cheer?.(8);
            this.confetti?.burst({ x: r.van.x, y: 2, z: r.van.z }, [r.p.color, '#eec064', '#fffaf0'], 110, 7);
          }
        this.off = engine.onUpdate((d, tt) => {
          for (const v of this.vans) {
            v.go = 0;
            this.move(v, d);
          }
          if (!this.ctx.sim) this.effects(d, tt);
        });
        engine.wait(1.4).then(() => resolve(results));
      });
    });
  }

  /** The winner hops to where there is room, with the maypole behind it. */
  victory(winners) {
    const best = this.racers.filter((r) => winners.includes(r.p));
    const others = this.vans.filter((v) => !best.some((r) => r.van === v));
    const free = (x, z) => Math.min(...others.map((v) => Math.hypot(v.x - x, v.z - z) - R), ...THINGS.map(([a, b, r]) => Math.hypot(a - x, b - z) - r), 5);
    const first = best[0].van;
    let spot = null;
    for (let x = -7; x <= 7; x += 0.7) {
      for (let z = 1; z <= 7.4; z += 0.8) {
        const q = free(x, z) - Math.hypot(x - first.x, z - first.z) * 0.08 - Math.abs(x) * 0.12;
        if (!spot || q > spot.q) spot = { x, z, q };
      }
    }
    const ways = best.map((r, i) => ({ v: r.van, x0: r.van.x, z0: r.van.z, x: spot.x + (i - (best.length - 1) / 2) * 2.3, car: r.car }));
    for (const w of ways) w.car.position.set(w.x, 0, spot.z); // (the camera looks at where they are going)
    const box = new THREE.Box3();
    for (const w of ways) {
      w.car.updateMatrixWorld(true);
      box.expandByObject(w.car.userData.body || w.car);
    }
    return {
      cars: ways.map((w) => w.car),
      box,
      tilt: 0.36,
      come: (k) => {
        for (const w of ways) {
          Object.assign(w.v, { x: w.x0 + (w.x - w.x0) * k, z: w.z0 + (spot.z - w.z0) * k, v: 0, kx: 0, kz: 0 });
          w.car.position.set(w.v.x, Math.sin(k * Math.PI) * 1.6, w.v.z);
        }
      },
    };
  }

  labState() {
    return { scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.score])), out: [] };
  }
  labExtra() {
    return { hits: this.racers.map((r) => r.hits), slips: this.racers.map((r) => r.slips), cakes: this.racers.map((r) => r.cakes), jam: this.jam };
  }
  dispose() {
    this.off?.();
  }
}

/**
 * Wiggles until it knows which van it is, then drives about like the rest, keeping an eye on vans
 * that do things only a driver would do. The better the bot, the better it reads them.
 */
function bot(game, p, skill, rng) {
  const r = game.racers.find((x) => x.p === p);
  let van = null;
  let state = '';
  let lost = 0;
  let to = null;
  let mark = null;
  let think = 0;
  let nerve = 0;
  let flip = 1;
  let greedy = null;
  const eye = new Map(); // how sure it is that there is somebody in a van
  const joy = (send, dx, dz, go = 1) => {
    const d = Math.hypot(dx, dz) || 1;
    send({ t: 'joy', x: (dx / d) * go, y: (-dz / d) * go });
  };
  return {
    step(dt, t, view, send) {
      if (!game.running) return;
      const v = r.van;
      for (const o of game.vans) {
        // a real driver never quite drives like the others: it shows after a while, to those who look
        const q = o.r && o.r !== r ? 0.13 * skill * rng() : 0.03 * (1 - skill) * rng();
        if (game.time > FIND) eye.set(o, Math.min(0.75, (eye.get(o) || 0) * (1 - dt * 0.05) + q * dt));
      }
      if (v !== van || r.state !== state) {
        if (v !== van) lost = 0.9 + (1 - skill) * 2.4 + rng() * 1.3;
        [van, state, mark, to, think, nerve] = [v, r.state, null, null, 0, 0.6 + rng() * (1.6 - skill)];
      }
      if (r.state === 'hit') return;
      if (r.state === 'bare') {
        // away from whoever is nearest
        let [dx, dz] = [-v.x * 0.05, -v.z * 0.08];
        for (const o of game.vans) if (o !== v) {
          const d = Math.hypot(v.x - o.x, v.z - o.z);
          if (d < 6) [dx, dz] = [dx + (v.x - o.x) / d ** 2, dz + (v.z - o.z) / d ** 2];
        }
        return joy(send, dx, dz);
      }
      if (lost > 0) {
        lost -= dt;
        if ((think -= dt) < 0) [think, flip] = [0.35 + rng() * 0.4, -flip];
        return joy(send, flip, Math.sin(t * 1.7 + flip) * 0.8);
      }
      if ((think -= dt) <= 0) {
        think = 0.3;
        if (game.time < FIND) mark = null;
        else {
          const late = (game.time - FIND) / (TIME - FIND);
          let best = null;
          for (const o of game.vans) {
            if (o === v || o.r?.state === 'hit' || Math.abs(o.x) > X) continue;
            const d = Math.hypot(o.x - v.x, o.z - v.z);
            const looks = o.r?.state === 'bare' ? 1.6 : o.clue * 0.62 + (eye.get(o) || 0) + (rng() - 0.5) * (1 - skill) * 0.4;
            const q = looks - d * 0.035 + (mark === o ? 0.18 : 0);
            if (!best || q > best[0]) best = [q, o];
          }
          mark = best && best[0] > 0.57 - late * 0.2 ? best[1] : null;
        }
        // cake? (once for every cake)
        const c = game.cakes.at(-1);
        if (c && c !== greedy) {
          greedy = c;
          if (rng() < 0.62) to = [c.x, c.z];
        }
      }
      if (mark && !mark.gone) {
        const [dx, dz] = [mark.x - v.x, mark.z - v.z];
        const d = Math.hypot(dx, dz);
        const off = Math.abs(wrap(Math.atan2(dx, dz) - v.a));
        if (d < 4.6 && off < 0.3 && r.cool <= 0 && (nerve -= dt) < 0) {
          nerve = 0.5 + rng() * (1.4 - skill);
          send({ t: 'btn', down: true });
        }
        return joy(send, dx + (mark.x - (mark.px ?? mark.x)) * 8, dz, d < 2.6 ? 0.5 : 1);
      }
      if (!to || Math.hypot(to[0] - v.x, to[1] - v.z) < 1.2) to = game.somewhere();
      // round the maypole and the tables
      let [dx, dz] = [to[0] - v.x, to[1] - v.z];
      const l = Math.hypot(dx, dz) || 1;
      [dx, dz] = [dx / l, dz / l];
      for (const [x, z, q] of THINGS) {
        const [ox, oz] = [v.x - x, v.z - z];
        const d = Math.hypot(ox, oz);
        if (d < q + R + 1.4) [dx, dz] = [dx + (ox / d) * 0.8 - (oz / d) * 0.9, dz + (oz / d) * 0.8 + (ox / d) * 0.9];
      }
      return joy(send, dx, dz, greedy && to[0] === greedy.x ? 1 : 0.8);
    },
  };
}

export default {
  id: 'incognito',
  name: 'Incognito',
  howTo: 'Every van here wears the same silly disguise, and you are in one of them. Find yourself without giving it away, then ram the other drivers: 2 points each. Ram an innocent van and your own disguise comes off. Cake is 1 point, if you dare.',
  controlsText: 'Steer gently · RAM when you’re sure',
  practice: 20,
  create: (ctx) => new Incognito(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { crowd: [14, 28, 1], thin: [4, 14, 1], cruise: [2.4, 4, 0.1], ramCd: [1.6, 4, 0.2], bare: [2, 4.5, 0.2], cake: [3.5, 9, 0.4], tempt: [0.8, 4, 0.2] },
  labGoals: { duration: [45, 75] },
  labChecks: (records) => {
    const all = (k) => records.flatMap((q) => q.extra?.[k] || []);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return [
      { name: 'unmaskings per driver', value: mean(all('hits')), lo: 1.2, hi: 4, softLo: 0.4, softHi: 7, weight: 1 },
      { name: 'innocent vans rammed', value: mean(all('slips')), lo: 0.5, hi: 2.4, softLo: 0.1, softHi: 4, weight: 1 },
      { name: 'cakes per driver', value: mean(all('cakes')), lo: 0.6, hi: 3, softLo: 0.1, softHi: 5, weight: 0.5 },
      { name: 'time held up in traffic', value: mean(records.filter((q) => q.extra?.jam).map((q) => q.extra.jam[0] / q.extra.jam[1])), lo: 0, hi: 0.2, softHi: 0.6, weight: 0.5 },
    ];
  },
};
