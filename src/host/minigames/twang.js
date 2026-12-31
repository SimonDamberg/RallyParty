import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, makeShake, rankBy, scoreHud } from './common.js';
import { createCar } from '../world/car.js';
import { BRASS, CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { lettering } from '../world/nye/pictures.js';

/**
 * Twang!: a school desk, a row of rubber bands, and a target at the other end of it. Everybody pulls
 * back on their phone and everybody is let go at the same moment, so whoever gets there first is a
 * sitting duck. Three targets: the bullseye, one at the very edge of the desk, and one up a ramp on a
 * pile of books, which counts double.
 */

const SIDE = 8.8; // half the desk
const [BACK, END] = [6.4, -27];
const R = 0.95; // a car
const RINGS = [[0.95, 10], [2.05, 6], [3.2, 3], [4.45, 1]]; // how far out, and what it is worth
const G = 24;
const STEP = 1 / 120;
const PULL = 2.7;
const HILL = { z0: -10, z1: -15.6, z2: -23.8, w: 4.9, h: 1.35 }; // the ramp and the books
const ROUNDS = [
  { name: 'Mitt i prick', z: -17, tip: 'Dra bakåt, sikta och hoppas' },
  { name: 'Nära kanten', z: -24.3, tip: 'För långt, och du hamnar i papperskorgen' },
  { name: 'Uppe på böckerna', z: -19.6, tip: 'Dubbla poäng!', hill: true, times: 2 },
];

// lab:tuning:start
const TUNING = {
  aim: 9.5, // seconds to pull
  slow: 5.5, // speeds: a little pull…
  fast: 25.5, // …and all of it
  grip: 7, // how quickly a car slides to a stop
  bounce: 0.86,
};
// lab:tuning:end

const AIM = { z: 15.8, y: 9.4, look: -9 }; // the camera while everybody takes aim
const FONT = { font: 'Saira, sans-serif', weight: 800, style: 'italic' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ==================================================================== the classroom

function buildClassroom(S, lanes) {
  const { kit: K, pen: p, C } = S;
  K.summer();
  S.table(-15, 170);
  // the desk: boards along it, an apron underneath, a rounded edge
  const L = BACK - END;
  const mid = (BACK + END) / 2;
  const tones = ['#cfa06a', '#c99963', '#d3a672', '#cc9d67', '#d1a36d', '#c69660'];
  tones.forEach((c, k) => K.block((SIDE * 2) / 6 - 0.03, 0.7, L, c, { x: -SIDE + ((k + 0.5) * SIDE * 2) / 6, y: -0.7, z: mid, bevel: 0.05, kind: KIND.wood, gloss: 0.34 }));
  K.block(SIDE * 2 - 1.4, 2.2, L - 1.4, C.woodDark, { y: -2.9, z: mid, kind: KIND.wood });
  for (const x of [-1, 1]) for (const z of [BACK - 1.6, END + 1.6]) K.block(1, 12.4, 1, C.woodDark, { x: x * (SIDE - 1.5), y: -15, z, kind: KIND.wood });
  // what generations of drivers have left on it
  const label = (text, x, z, w, ry) => {
    const uv = S.picture(`tape:${text}`, Math.round(30 * text.length + 40), 62, (g, W, H) => {
      g.fillStyle = '#e9ddc0';
      g.fillRect(0, 0, W, H);
      lettering(g, text, W / 2, H / 2, W - 24, 40, '#4a3a34', FONT);
    });
    p.at(x, 0.014, z, ry, () => p.at(0, 0, 0, { rx: -Math.PI / 2 }, (q) => q.ink('#ffffff', { kind: CRAFT.paper }).picture(0, 0, 0, w, w / uv.aspect, uv)));
  };
  label('ANNA VAR HÄR', -6.3, -7.6, 3.4, 0.24);
  label('ÄLG + BUSS', 6.4, -12.4, 3, -0.3);
  label('5 × 7 = 34', 6.5, -5, 2.5, 0.2);
  // the line everybody starts from, and two pencil stubs in erasers for every rubber band
  K.stripe([-SIDE + 0.5, 0], [SIDE - 0.5, 0], 0.1, 0.014, '#fdf3df');
  for (const [x, c] of lanes) for (const s of [-1, 1]) p.at(x + s * 1.02, 0, 0.2, 0, () => {
    K.block(0.56, 0.34, 0.62, s > 0 ? '#e58a8a' : '#6d9fc4', { bevel: 0.07 });
    K.turned([[0.11, 0.3], [0.11, 1.0], [0.02, 1.26], [0, 1.27]], c, { seg: 7, gloss: 0.6 });
    K.dot(0.42, 0.8);
  });
  // left lying about
  K.pencil(-8.1, 0, -16, Math.PI / 2 + 0.05, { color: '#e6b04e', len: 7, r: 0.24 });
  K.pencil(8.2, 0, -19.4, Math.PI / 2 - 0.08, { color: '#2f6f86', len: 6, r: 0.24 });

  // the wall, the blackboard and what hangs beside it
  const W = -46;
  K.block(150, 44, 1, '#d7d3b4', { y: -6, z: W - 0.6, bevel: 0.02, kind: KIND.print });
  K.block(150, 9, 1.2, '#7fa391', { y: -15, z: W - 0.4, bevel: 0.02, kind: KIND.print });
  K.block(150, 0.5, 1.6, C.woodLight, { y: -6.2, z: W - 0.3, kind: KIND.wood });
  K.block(50.4, 13.6, 0.8, C.wood, { y: -4.2, z: W + 0.3, kind: KIND.wood, bevel: 0.16 });
  K.block(50, 0.5, 1.9, C.woodLight, { y: -4.7, z: W + 1, kind: KIND.wood });
  for (const [x, c] of [[-14, CARD], [-9, '#f2cf6a'], [12, CARD]]) K.rod([x, -4, W + 1.2], [x + 1.6, -4, W + 1.3], 0.17, c, { seg: 7 });
  K.block(3.4, 0.9, 1, '#3a3230', { x: 17, y: -4.2, z: W + 1.2, bevel: 0.1, kind: CRAFT.cloth });
  // a map of somewhere, and a clock
  p.at(-36, 0, W + 0.2, 0, () => {
    K.block(17, 20, 0.2, '#bcd6d8', { y: -1, bevel: 0.03 });
    K.cut([[-6, 2], [-2, 5], [2, 4], [5, 7], [6, 3], [3, -1], [4, -5], [0, -7], [-3, -4], [-6, -3]].map(([a, b]) => [a, b]), 0, 0.12, '#a8c47c', {});
    K.rod([-8.8, 19.2, 0.2], [8.8, 19.2, 0.2], 0.3, C.woodDark, { kind: KIND.wood });
    K.rod([-8.8, -1, 0.2], [8.8, -1, 0.2], 0.3, C.woodDark, { kind: KIND.wood });
    p.at(0, 9, 0.24, { rx: 0 }, () => {
      K.upright([[-5, 6.6], [-6.4, 2.8], [-4.6, -1.4], [-6, -5], [-3.6, -8], [0, -6.4], [1.4, -2.2], [4.4, -0.8], [6.2, 3.8], [3, 7.2], [0.4, 5.2], [-2.2, 8]], 0, 0.14, '#a8c47c');
      K.upright([[3.2, -4.4], [2.6, -7], [5, -8.2], [6.6, -6], [5.6, -3.8]], 0, 0.14, '#d9b56a');
    });
  });
  p.at(36, 13, W + 0.3, { rx: Math.PI / 2 }, () => {
    K.turned([[0, 0], [4.4, 0], [4.6, 0.5], [4.2, 0.8]], C.brand, { seg: 40, gloss: 0.5 });
    K.turned([[4.25, 0.5], [0, 0.52]], CARD, { seg: 40 });
    for (let k = 0; k < 12; k++) p.at(Math.sin((k / 12) * Math.PI * 2) * 3.5, 0.56, Math.cos((k / 12) * Math.PI * 2) * 3.5, (k / 12) * Math.PI * 2, () => K.block(0.24, 0.05, 0.7, '#3a3230', { bevel: 0.01 }));
    for (const [a, l] of [[0.5, 2.2], [2.4, 3.1]]) p.at(0, 0.62, 0, a, () => K.block(0.3, 0.06, l, '#3a3230', { z: l / 2 - 0.3, bevel: 0.01 }));
  });
  // a globe and a plant on the cupboard under the clock, books under the map
  K.block(24, 7, 8, C.wood, { x: 37, y: -15, z: W + 5, kind: KIND.wood, bevel: 0.12 });
  p.at(31.5, -8, W + 5, 0, () => {
    K.turned([[0, 0], [2.3, 0], [2.4, 0.3], [0.5, 0.7], [0.35, 2]], C.woodDark, { seg: 24, kind: KIND.wood });
    p.at(0, 5.4, 0, { rz: 0.4 }, () => {
      p.ink('#5f9fc0', { gloss: 0.6 }).ball(3.1, 26);
      for (const [a, b, s] of [[0.4, 0.3, 1.5], [1.5, -0.4, 1.2], [-0.9, 0.7, 1.1], [2.8, 0.2, 1.4], [0.2, -0.9, 0.9]]) p.at(Math.sin(a) * Math.cos(b) * 2.3, Math.sin(b) * 2.3, Math.cos(a) * Math.cos(b) * 2.3, { sx: 1, sy: 0.9 }, (q) => q.ink('#a8c47c', { gloss: 0.4 }).ball(s * 0.82, 9));
    });
    p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).tube(Array.from({ length: 15 }, (_, i) => [Math.cos(-1.2 + i * 0.22) * 3.5, 5.4 + Math.sin(-1.2 + i * 0.22) * 3.5, 0]), 0.14, 6);
  });
  p.at(42, -8, W + 5, 0, () => {
    K.turned([[0, 0], [1.6, 0], [2.2, 3.2], [2.4, 3.2], [2.4, 3.7], [2, 3.7]], '#c4683f', { seg: 24 });
    K.leaves(0, 5.6, 0, 3, { seed: 5, n: 9 });
  });
  K.shelfOfBooks(-46, -27, W + 4.4, { y: -8, seed: 4, d: 5 });
  K.block(22, 7, 8, C.wood, { x: -36.4, y: -15, z: W + 5, kind: KIND.wood, bevel: 0.12 });

  // the waste paper basket at the far end
  p.at(0, -15, END - 5.4, 0, () => {
    K.turned([[0, 0], [5.4, 0], [6.4, 10.4], [6.8, 10.5], [6.8, 11], [6.2, 11]], '#7a8f86', { seg: 36, kind: KIND.metal, gloss: 0.4 });
    K.turned([[6.1, 10.8], [5.2, 0.4]], '#5d6e67', { seg: 36 });
    for (let k = 0; k < 26; k++) p.at(Math.sin(k * 2.4) * (1.4 + (k % 4) * 1.15), 7.6 + (k % 3) * 0.7, Math.cos(k * 2.4) * (1.4 + (k % 4) * 1.15), { ry: k, rx: k * 1.7, sy: 0.86 }, (q) => q.ink(k % 5 ? CARD : ['#f3d77a', '#bcd6d8'][k % 2], { kind: CRAFT.paper }).ball(1.0 + (k % 3) * 0.2, 6));
  });
}

/** Rings painted on a sheet of paper; `cut`: how much of the far side of it is missing. */
function paintTarget(g, w, h, { size, cut, times }) {
  const u = w / size;
  g.fillStyle = '#e6ddc8';
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, (size / 2 - cut) * u);
  const colors = ['#c8293c', '#e9e1cd', '#2f6f9a', '#e0aa4a'];
  [...RINGS].reverse().forEach(([r, points], i) => {
    const k = RINGS.length - 1 - i;
    g.beginPath();
    for (let a = 0; a <= 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      const q = (r + Math.sin(t * 3 + k * 2) * 0.03 + Math.sin(t * 7 + k) * 0.018) * u;
      g[a ? 'lineTo' : 'moveTo'](Math.cos(t) * q, Math.sin(t) * q);
    }
    g.fillStyle = colors[k];
    g.fill();
    // (you can see the brush went round)
    g.save();
    g.clip();
    g.globalAlpha = 0.12;
    g.strokeStyle = k === 1 ? '#8a7a60' : '#ffffff';
    g.lineWidth = u * 0.05;
    for (let j = 0; j < 5; j++) {
      g.beginPath();
      g.arc(0, 0, (r - 0.16 - j * 0.17) * u, j * 1.3 + k, j * 1.3 + k + 2.6);
      g.stroke();
    }
    g.restore();
    const inner = RINGS[k - 1]?.[0] ?? 0;
    if (k) lettering(g, String(points * times), 0, ((r + inner) / 2) * u, u * 2, u * 0.72, k === 1 ? '#c8293c' : '#fbf6ea', FONT);
    else lettering(g, String(points * times), 0, 0, u * 1.6, u * 1.0, '#fbf6ea', FONT);
  });
  g.restore();
}

class Twang {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const gap = n > 4 ? 2.75 : 3.3;
    const { scene, camera, stage } = makeSet({
      fov: 40,
      wide: 0.4 + n * 0.2, // (the row of drivers)
      sim: ctx.sim,
      box: [-SIDE, SIDE, END, BACK],
      sun: { size: 24, elev: 52, azim: 232, target: [0, 0, -11], intensity: 2.9 },
      pool: [0, -12, 34, 40],
      lens: { near: [0.5, 0.9], far: [0.8, 2.2], size: 0.006 },
      look: { hemiIntensity: 1.25 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    const laneX = (i) => (i - (n - 1) / 2) * gap;
    if (!ctx.sim) buildClassroom(stage, ctx.players.map((p, i) => [laneX(i), p.color]));
    stage.finish();

    this.cars = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.35 });
      mesh.scale.setScalar(0.8);
      scene.add(mesh);
      const c = { p, lane: laneX(i), mesh, score: 0, got: [], near: 0, seen: '', buzz: 0, bad: false, note: '' };
      if (!ctx.sim) c.band = [0, 1].map(() => {
        const m = stage.solid((q) => q.ink('#a4553d', { gloss: 0.3 }).at(0, 0, 0, { rx: Math.PI / 2 }, (r) => r.cyl(0.06, 0.06, 1, 6, { cap: false })), { shadow: false });
        return m;
      });
      return c;
    });
    this.round = -1;
    this.time = 0;
    this.targets = [];
    if (!ctx.sim) {
      this.targets = ROUNDS.map((q) => {
        const size = q.hill ? 9.4 : 10;
        const [far, near] = q.hill ? [q.z - HILL.z2 - 0.12, HILL.z1 - q.z - 0.12] : [Math.min(size / 2, q.z - END - 0.35), size / 2];
        const cut = size / 2 - far;
        const d = far + near;
        const m = stage.painting(size, d, (g, w, h) => paintTarget(g, w, h, { size, cut, times: q.times || 1 }), { px: 768, z: 0 });
        m.userData.at = [0, (q.hill ? HILL.h : 0) + 0.02, q.z + (near - far) / 2];
        m.visible = false;
        return m;
      });
      this.hill = this.makeHill();
      this.black = stage.card(49.2, 12.3, () => {}, { px: 2048 });
      this.black.position.set(0, 2.6, -45.2);
      scene.add(this.black);
      this.planes = [[-11, 12, -20, 0], [9, 14, -26, 2], [14, 10.5, -14, 4]].map(([x, y, z, k]) => ({ x, y, z, k, m: stage.solid((p, K) => {
        p.ink(k ? CARD : '#f3d77a', { kind: CRAFT.paper });
        for (const s of [-1, 1]) {
          p.tri3([0, 0, 1.8], [s * 1.3, 0.24, -1.3], [0, 0, -1.3]);
          p.tri3([0, 0, 1.8], [0, 0, -1.3], [s * 1.3, 0.24, -1.3]);
          p.tri3([0, 0, 1.8], [0, -0.6, -1.2], [0, 0, -1.3]);
          p.tri3([0, 0, 1.8], [0, 0, -1.3], [0, -0.6, -1.2]);
        }
        K.rod([0, 0, 0], [0, 24, 0], 0.012, '#d9cdb8', { seg: 4 });
      }, { at: [x, y, z] }) }));
      this.puffs = makeParticles(scene, { max: 200 });
      this.confetti = makeConfetti(scene, 260);
      this.pops = makePops(scene);
      this.shake = makeShake();
    }
    this.cam = { ...AIM };
    this.next();
    this.updateCamera(0);
  }

  makeHill() {
    const g = new THREE.Group();
    this.stage.solid((p, K) => {
      const { z0, z1, z2, w, h } = HILL;
      const D = z1 - z2;
      const mid = (z1 + z2) / 2;
      // three books in a pile, and rulers leaning on them
      [['#2f6f86', 0.1, 0], ['#96142a', -0.12, 0.45], ['#4f7a5c', 0, 0.9]].forEach(([c, dx, y], i) => {
        const t = h / 3;
        K.block(w * 2 - 0.16, t - 0.1, D - 0.2, '#f2e6c8', { x: dx, y: y + 0.05, z: mid, bevel: 0.01, kind: CRAFT.paper });
        for (const q of [y, y + t - 0.06]) K.block(w * 2, 0.06, D, c, { x: dx * (i < 2 ? 1 : 0), y: q, z: mid, bevel: 0.02, kind: CRAFT.cloth });
        K.block(0.14, t, D, c, { x: -w + dx, y, z: mid, bevel: 0.04, kind: CRAFT.cloth });
      });
      const len = Math.hypot(z0 - z1, h) - 0.1;
      const a = Math.atan2(h, z0 - z1);
      const n = 6;
      for (let k = 0; k < n; k++) p.at((k - (n - 1) / 2) * ((w * 2) / n), h / 2 - 0.09, (z0 + z1) / 2 + 0.05, { rx: a }, () => p.at(0, 0, 0, Math.PI / 2, () => K.ruler(0, -0.02, 0, 0, { len, w: (w * 2) / n - 0.06 })));
    }, { parent: g });
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  /** How high the desk (or what is on it) is there; nothing where there is no desk. */
  ground(x, z) {
    if (Math.abs(x) > SIDE || z < END || z > BACK) return -Infinity;
    if (!ROUNDS[this.round].hill || Math.abs(x) > HILL.w || z > HILL.z0 || z < HILL.z2) return 0;
    return z > HILL.z1 ? (HILL.h * (HILL.z0 - z)) / (HILL.z0 - HILL.z1) : HILL.h;
  }

  // ------------------------------------------------------------------ rounds

  next() {
    this.round++;
    const q = ROUNDS[this.round];
    this.phase = 'aim';
    this.t = 0;
    for (const c of this.cars) {
      Object.assign(c, { pull: 0, ang: 0, lock: false, out: false, falling: false, still: false, x: c.lane, y: 0, z: 1.5, vx: 0, vy: 0, vz: 0, a: Math.PI, w: 0, air: false, pts: null, shown: 0, tumble: 0, note: '' });
      c.mesh.visible = true;
      this.sendView(c);
    }
    this.targets.forEach((m, k) => (m.visible = k === this.round));
    if (this.hill) this.hill.visible = !!q.hill;
    this.dropped = 0;
    this.paintBoard();
  }

  launch() {
    this.phase = 'go';
    this.t = 0;
    this.clock = 0;
    let most = 0;
    for (const c of this.cars) {
      this.place(c);
      const v = this.speed(c.pull);
      c.vx = Math.sin(c.ang) * v;
      c.vz = -Math.cos(c.ang) * v;
      most = Math.max(most, c.pull);
      this.sendView(c);
    }
    this.ctx.sfx.twang(most);
    this.ctx.sfx.whoosh();
    this.shake?.kick(0.35);
  }
  speed(p) {
    const { tune } = this;
    return p < 0.06 ? 1.5 : tune.slow + (tune.fast - tune.slow) * p;
  }
  /** Where the car sits with the band pulled back like that. */
  place(c) {
    c.x = c.lane - Math.sin(c.ang) * c.pull * PULL;
    c.z = 1.5 + Math.cos(c.ang) * c.pull * PULL;
    c.y = 0;
    c.a = Math.PI - c.ang;
  }

  step(dt) {
    this.time += dt;
    this.t += dt;
    if (this.phase === 'aim') {
      const left = Math.ceil(this.tune.aim - this.t);
      if (left !== this.chalked) {
        this.chalked = left;
        this.paintBoard();
      }
      for (const c of this.cars) this.place(c);
      const busy = this.cars.some((c) => !c.lock && c.p.connected !== false);
      if (this.t > this.tune.aim || (!busy && this.t > 1.6)) this.launch();
    } else if (this.phase === 'go') {
      this.clock += dt;
      while (this.clock >= STEP) {
        this.clock -= STEP;
        this.physics(STEP);
      }
      if (this.t > 0.6 && (this.t > 8 || this.cars.every((c) => c.out || (Math.hypot(c.vx, c.vz) < 0.2 && !c.air)))) this.count();
    } else if (this.phase === 'score' && this.t > 2.7) {
      if (this.round + 1 < ROUNDS.length) this.next();
      else this.phase = 'over';
    }
  }

  physics(dt) {
    const { cars, tune } = this;
    for (const c of cars) {
      if (c.out) continue;
      this.slide(c, dt);
    }
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) {
        const [a, b] = [cars[i], cars[j]];
        if (a.out || b.out || Math.abs(a.y - b.y) > 0.9) continue;
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz);
        if (d >= 2 * R || d < 1e-6) continue;
        const [nx, nz] = [dx / d, dz / d];
        const push = (2 * R - d) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (rel <= 0) continue;
        const j2 = (rel * (1 + tune.bounce)) / 2;
        a.vx -= nx * j2;
        a.vz -= nz * j2;
        b.vx += nx * j2;
        b.vz += nz * j2;
        const spin = clamp(((a.vx - b.vx) * nz - (a.vz - b.vz) * nx) * 0.35, -7, 7);
        a.w += spin + (Math.random() - 0.5) * rel * 0.3;
        b.w -= spin + (Math.random() - 0.5) * rel * 0.3;
        if (rel > 2.5) this.bang(a, b, rel);
      }
  }
  slide(c, dt) {
    const [nx, nz] = [c.x + c.vx * dt, c.z + c.vz * dt];
    if (this.ground(nx, nz) - c.y > 0.32) {
      // into the side of the books
      if (this.ground(nx, c.z) - c.y > 0.32) c.vx *= -0.55;
      else c.vz *= -0.55;
      c.w += (Math.random() - 0.5) * 4;
      if (!c.solo) this.ctx.sfx.thud();
    } else {
      c.x = nx;
      c.z = nz;
    }
    const h = this.ground(c.x, c.z);
    const y = c.y + c.vy * dt - 0.5 * G * dt * dt;
    if (y > h + 0.004) {
      c.y = y;
      c.vy -= G * dt;
      c.air = true;
      if (c.y < -1.4 && !c.falling && !c.solo) this.fall(c);
      if (c.y < -9) c.out = true;
      c.w *= Math.exp(-dt * 0.4);
    } else {
      if (c.air && c.vy < -3 && !c.solo) this.ctx.sfx.thud();
      c.vy = c.air ? 0 : (h - c.y) / dt;
      c.y = h;
      c.air = false;
      const v = Math.hypot(c.vx, c.vz);
      // (steeper costs speed, and rolls you back down again)
      const slope = (this.ground(c.x, c.z + 0.05) - this.ground(c.x, c.z - 0.05)) / 0.1;
      if (Number.isFinite(slope) && Math.abs(slope) < 1) c.vz -= slope * 15 * dt;
      const k = v > 0 ? Math.max(0, v - this.tune.grip * dt) / v : 0;
      c.vx *= k;
      c.vz *= k;
      c.w *= Math.exp(-dt * 2.6);
    }
    c.a += c.w * dt;
    c.w *= Math.exp(-dt * 0.8);
  }

  bang(a, b, rel) {
    this.ctx.sfx.clunk();
    this.shake?.kick(Math.min(0.5, rel * 0.03));
    if (this.puffs) for (let k = 0; k < 5; k++) this.puffs.emit({ pos: { x: (a.x + b.x) / 2, y: a.y + 0.6, z: (a.z + b.z) / 2 }, vel: { x: 0, y: 1.6, z: 0 }, spread: 3, color: k % 2 ? '#fffaf0' : '#f2cf6a', size: 0.4, grow: 1.2, life: 0.45 });
  }
  fall(c) {
    c.falling = true;
    c.buzz++;
    c.bad = true;
    this.ctx.sfx.lose();
    this.ctx.feel(c.p, 'För långt!', 'bad');
    c.note = 'Ner i papperskorgen!';
    this.pops?.pop(['HEJ DÅ!', 'HOPPSAN!', 'TJOHOO!', 'FÖR LÅNGT!'][Math.floor(Math.random() * 4)], { x: c.x, y: 1.6, z: c.z + 0.6 }, '#fffaf0', 1.5);
    this.sendView(c);
  }

  worth(c) {
    const q = ROUNDS[this.round];
    if (c.out || c.falling) return 0;
    if (q.hill && c.y < HILL.h - 0.1) return 0;
    const d = Math.hypot(c.x, c.z - q.z);
    return (RINGS.find(([r]) => d <= r)?.[1] ?? 0) * (q.times || 1);
  }
  /** Everybody has come to rest: points. */
  count() {
    const { sfx } = this.ctx;
    const q = ROUNDS[this.round];
    this.phase = 'score';
    this.t = 0;
    let best = null;
    for (const c of this.cars) {
      c.pts = this.worth(c);
      c.score += c.pts;
      c.got.push(c.falling || c.out ? 'x' : c.pts);
      c.near += c.falling || c.out ? 20 : Math.min(20, Math.hypot(c.x, c.z - q.z));
      c.buzz++;
      c.bad = !c.pts;
      if (!c.falling && !c.out) {
        c.note = c.pts ? `+${c.pts}!` : 'Bom!';
        const bull = c.pts === 10 * (q.times || 1);
        this.ctx.feel(c.p, bull ? 'Mitt i prick!' : c.note, bull ? 'win' : c.pts ? 'good' : 'bad');
      }
      if (c.pts && (!best || c.pts > best.pts)) best = c;
      if (!c.falling && !c.out) this.pops?.pop(c.pts === 10 * (q.times || 1) ? `MITT I PRICK! ${c.pts}` : c.pts ? `+${c.pts}` : '0', { x: c.x, y: c.y + 2.6, z: c.z }, c.pts ? '#ffe08a' : '#d9cdb8', c.pts ? 1.5 : 1);
      this.sendView(c);
    }
    if (best) {
      sfx.ding();
      best.mesh.userData.cheer?.(1.8);
      this.confetti?.burst({ x: best.x, y: best.y + 1.4, z: best.z }, [best.p.color, '#eec064', '#fffaf0'], 60, 5);
    } else sfx.crowdBoo();
    this.paintBoard();
  }

  // ------------------------------------------------------------------ the blackboard

  paintBoard() {
    this.black?.userData.draw((g, w, h) => {
      g.fillStyle = '#33504a';
      g.fillRect(0, 0, w, h);
      // wiped, but not very well
      g.globalAlpha = 0.05;
      g.fillStyle = '#ffffff';
      for (let k = 0; k < 14; k++) {
        g.beginPath();
        g.ellipse(((k * 0.37) % 1) * w, ((k * 0.61) % 1) * h, w * 0.12, h * 0.14, k, 0, 7);
        g.fill();
      }
      g.globalAlpha = 0.94;
      const chalk = (text, x, y, W, size, color = '#f3f0e4') => lettering(g, text, x, y, W, size, color, FONT);
      // what to hit, and how long there is left
      const q = ROUNDS[this.round];
      // (the top left corner is behind the game's logo: which round it is goes at the bottom)
      chalk(q.name.toUpperCase(), w * 0.21, h * 0.3, w * 0.222, h * 0.17, '#f2cf6a');
      if (this.phase === 'aim') {
        const left = Math.max(0, Math.ceil(this.tune.aim - this.t));
        chalk(String(left), w * 0.21, h * 0.61, w * 0.2, h * 0.46, left <= 3 ? '#f2a0a8' : '#f3f0e4');
      }
      chalk(`OMGÅNG ${this.round + 1} AV ${ROUNDS.length}`, w * 0.21, h * 0.89, w * 0.22, h * 0.1, '#a9c2b4');
      g.fillStyle = '#f3f0e4';
      g.fillRect(w * 0.335, h * 0.08, w * 0.0025, h * 0.84);
      // everybody's points so far
      const rows = this.cars.length;
      const top = h * 0.23;
      const rh = Math.min(h * 0.19, (h * 0.74) / rows);
      const col = (k) => w * (0.625 + k * 0.095);
      ['1', '2', '3 (×2)'].forEach((t, k) => chalk(t, col(k), h * 0.11, w * 0.09, h * 0.09, k === this.round ? '#f2cf6a' : '#a9c2b4'));
      chalk('SUMMA', w * 0.935, h * 0.11, w * 0.1, h * 0.09, '#a9c2b4');
      [...this.cars].forEach((c, i) => {
        const y = top + (i + 0.45) * rh;
        g.fillStyle = c.p.color;
        g.strokeStyle = '#f3f0e4';
        g.lineWidth = h * 0.008;
        g.beginPath();
        g.arc(w * 0.367, y, rh * 0.27, 0, 7);
        g.fill();
        g.stroke();
        chalk(c.p.name, w * 0.48, y, w * 0.18, rh * 0.68);
        c.got.forEach((v, k) => chalk(v === 'x' ? 'OJ!' : String(v), col(k), y, w * 0.085, rh * (v === 'x' ? 0.52 : 0.74), v === 'x' ? '#f2a0a8' : '#f3f0e4'));
        chalk(String(c.score), w * 0.935, y, w * 0.1, rh * 0.84, '#f2cf6a');
      });
      g.globalAlpha = 1;
    });
  }

  // ------------------------------------------------------------------ phones

  view(p) {
    const c = this.cars.find((x) => x.p === p);
    const q = ROUNDS[this.round];
    const base = { screen: 'mg', controls: 'sling', name: 'Slangbellan', buzz: c.buzz, bad: c.bad, k: this.round, rev: `r${this.round}` };
    if (this.phase === 'aim') return { ...base, phase: 'aim', secs: this.tune.aim, text: q.tip };
    return { ...base, phase: 'watch', secs: this.tune.aim, text: c.note || 'Tjohoooo!' };
  }
  sendView(c) {
    const v = this.view(c.p);
    const key = `${v.rev}|${v.phase}|${v.text}|${v.buzz}`;
    if (key === c.seen) return;
    c.seen = key;
    this.ctx.setView(c.p, v);
  }
  input(p, msg) {
    const c = this.cars.find((x) => x.p === p);
    if (!c || !this.running || this.phase !== 'aim' || c.lock || msg.t !== 'aim') return;
    const was = Math.floor((c.pull || 0) * 7);
    c.pull = clamp(Number(msg.p) || 0, 0, 1);
    // the rubber creaks, higher the further it goes
    if (Math.floor(c.pull * 7) > was) this.ctx.sfx.tok(6 - c.pull * 7);
    c.ang = clamp(Number(msg.a) || 0, -0.45, 0.45);
    if (msg.lock) {
      c.lock = true;
      this.ctx.sfx.click();
    }
  }

  // ------------------------------------------------------------------ what you see

  updateCamera(dt) {
    const q = ROUNDS[this.round];
    let want = { ...AIM };
    if (this.phase === 'go' || this.phase === 'score' || this.phase === 'over') {
      const lead = Math.min(...this.cars.filter((c) => !c.out).map((c) => c.z), 1.5);
      const u = this.phase === 'go' ? clamp((1.5 - lead) / (1.5 - q.z), 0, 1) : 1;
      want = { z: AIM.z + (q.z + 13 - AIM.z) * u, y: AIM.y + (10.8 - AIM.y) * u, look: AIM.look + (q.z - 0.6 - AIM.look) * u };
    }
    const k = dt ? 1 - Math.exp(-dt * (this.phase === 'aim' ? 2.6 : 3.4)) : 1;
    for (const a of ['z', 'y', 'look']) this.cam[a] += (want[a] - this.cam[a]) * k;
    this.camera.position.set(0, this.cam.y, this.cam.z);
    const s = this.shake?.offset(dt);
    if (s) this.camera.position.add(s);
    this.camera.lookAt(0, 0.2, this.cam.look);
  }

  effects(dt, t) {
    const { stage } = this;
    for (const c of this.cars) {
      const m = c.mesh;
      const shiver = this.phase === 'aim' && c.pull > 0.8 ? (c.pull - 0.8) * 0.3 : 0;
      m.position.set(c.x + (Math.random() - 0.5) * shiver, c.y, c.z + (Math.random() - 0.5) * shiver);
      m.rotation.order = 'YXZ';
      m.rotation.y = c.a;
      if (c.falling) c.tumble += dt;
      m.rotation.x = c.falling ? c.tumble * 3.2 : clamp(-c.vy * 0.03, -0.3, 0.3);
      m.visible = !(c.falling && c.y < -8.6);
      m.userData.ground = c.falling ? false : c.y - Math.max(0, this.ground(c.x, c.z));
      if (m.userData.label) m.userData.label.visible = !c.falling;
      m.userData.state.moving = clamp(Math.hypot(c.vx, c.vz) / 14, 0, 1);
      m.userData.tick(dt, t);
      // the band goes round the back of the car
      const here = this.phase === 'aim' || (this.phase === 'go' && c.z > 1.2);
      const back = here ? new THREE.Vector3(c.x + Math.sin(c.ang) * -0.95, 0.6, c.z + Math.cos(c.ang) * 0.95) : new THREE.Vector3(c.lane + Math.sin(this.t * 60) * 0.16 * Math.exp(-this.t * 3), 0.6, 0.24 + Math.cos(this.t * 60) * 0.5 * Math.exp(-this.t * 3));
      c.band?.forEach((b, i) => {
        const from = new THREE.Vector3(c.lane + (i ? 1.02 : -1.02), 0.6, 0.2);
        b.position.copy(from);
        b.lookAt(back);
        const L = from.distanceTo(back);
        const thin = 1 / Math.sqrt(Math.max(0.6, L / 1.6));
        b.scale.set(thin, thin, L);
      });
    }
    // the sheet with the rings comes down, and the books before it
    const drop = (at) => {
      const u = clamp((this.dropped - at) / 0.45, 0, 1);
      return (1 - u) ** 2 * 11 + (u >= 1 ? 0 : 0);
    };
    if (this.phase === 'aim') this.dropped += dt;
    const q = ROUNDS[this.round];
    const m = this.targets[this.round];
    if (m) m.position.set(m.userData.at[0], m.userData.at[1] + drop(q.hill ? 0.5 : 0.15), m.userData.at[2]);
    if (q.hill) {
      this.hill.position.y = drop(0);
      if (this.hill.position.y === 0 && !this.landed) {
        this.landed = true;
        this.ctx.sfx.crash();
        this.shake.kick(0.5);
        for (let k = 0; k < 14; k++) this.puffs.emit({ pos: { x: (k / 13 - 0.5) * 11, y: 0.2, z: k % 2 ? HILL.z0 : HILL.z1 }, vel: { x: (k - 7) * 0.4, y: 1, z: 2 }, spread: 1.6, color: '#efe2c6', size: 0.8, grow: 1.5, life: 0.7 });
      }
    }
    for (const a of this.planes) {
      a.m.position.set(a.x + Math.sin(t * 0.35 + a.k) * 1.6, a.y + Math.sin(t * 0.8 + a.k) * 0.3, a.z);
      a.m.rotation.set(Math.sin(t * 0.7 + a.k) * 0.1, Math.sin(t * 0.35 + a.k) * 0.9 + a.k, Math.sin(t * 0.5 + a.k) * 0.16);
    }
    stage.focus?.set(0, 0.5, this.cam.look + 3);
    this.puffs.update(dt);
    this.confetti.update(dt);
    this.pops.update(dt);
    this.updateCamera(dt);
  }

  board() {
    // (while they aim it is all on the blackboard, and the strip waits until that is out of its way)
    const onIt = (AIM.z - this.cam.z) / (AIM.z - ROUNDS[this.round].z - 13);
    if (this.phase === 'aim' || (this.phase === 'go' && onIt < 0.75)) return '';
    const scores = Object.fromEntries(this.cars.map((c) => [c.p.id, c.score]));
    return `<div class="mg-row"><div class="mg-big">${ROUNDS[this.round].name}</div></div>${scoreHud(this.cars.map((c) => c.p), scores, null).replace('<div class="mg-timer"></div>', '')}`;
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    this.t = 0;
    for (const c of this.cars) this.sendView(c);
    let tick = 0;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.step(dt);
        if (!this.ctx.sim) this.effects(dt, t);
        hud.mg(this.board());
        const left = this.phase === 'aim' ? Math.ceil(this.tune.aim - this.t) : 0;
        if (left !== tick && left > 0 && left <= 3) sfx.tick();
        tick = left;
        if (this.phase !== 'over') return;
        this.running = false;
        this.off();
        const results = rankBy(this.cars.map((c) => ({ id: c.p.id, value: c.score - Math.min(0.9, c.near / 100), label: `${c.score} poäng` })), true);
        const w = this.cars.find((c) => c.p.id === results.find((x) => x.place === 0).id);
        if (!w.out) {
          w.mesh.userData.cheer?.(8);
          this.confetti?.burst({ x: w.x, y: w.y + 2, z: w.z }, [w.p.color, '#eec064', '#fffaf0'], 120, 7);
        }
        sfx.crowdCheer();
        this.off = this.ctx.sim ? null : engine.onUpdate((d, tt) => this.effects(d, tt));
        resolve(results);
      });
    });
  }

  /** Where a car would stop with nobody in the way (the bots work it out). */
  alone(lane, pull, ang) {
    const c = { lane, pull, ang, y: 0, vy: 0, w: 0, solo: true };
    this.place(c);
    const v = this.speed(pull);
    c.vx = Math.sin(ang) * v;
    c.vz = -Math.cos(ang) * v;
    for (let k = 0; k < 900 && c.y > -1; k++) {
      this.slide(c, STEP);
      if (k > 9 && !c.air && Math.hypot(c.vx, c.vz) < 0.2) break;
    }
    return c;
  }

  labState() {
    return { scores: Object.fromEntries(this.cars.map((c) => [c.p.id, c.score])), out: [] };
  }
  labExtra() {
    return { fell: this.cars.map((c) => c.got.filter((v) => v === 'x').length / ROUNDS.length), hits: this.cars.map((c) => c.got.filter((v) => v !== 'x' && v > 0).length / ROUNDS.length) };
  }
  dispose() {
    this.off?.();
  }
}

/** Knows how far it should pull; how close it gets to that is a matter of skill. */
function bot(game, p, skill, rng) {
  const c = game.cars.find((x) => x.p === p);
  const wide = () => rng() + rng() + rng() - 1.5;
  let round = -1;
  let want = null;
  let wait = 0;
  let [pull, ang] = [0, 0];
  return {
    step(dt, t, view, send) {
      if (!game.running || game.phase !== 'aim' || c.lock) return;
      if (game.round !== round) {
        round = game.round;
        const q = ROUNDS[round];
        const a = Math.atan2(-c.lane, 1.5 - q.z);
        // (not everybody aims for the middle: the late ones like to barge in)
        const goal = q.z - (rng() < 0.3 ? 0.9 * rng() : 0);
        let [lo, hi] = [0.06, 1];
        for (let k = 0; k < 13; k++) {
          const m = (lo + hi) / 2;
          const e = game.alone(c.lane, m, a);
          if (e.y > -0.5 && e.z > goal) lo = m;
          else hi = m;
        }
        const miss = (1 - skill * 0.82) * (1 - round * 0.12);
        want = [clamp((lo + hi) / 2 + wide() * 0.16 * miss, 0.1, 1), a + wide() * 0.1 * miss];
        wait = 0.7 + rng() * 1.6;
        [pull, ang] = [0, 0];
      }
      if ((wait -= dt) > 0) return;
      const k = 1 - Math.exp(-dt * 3.2);
      pull += (want[0] * (1 + Math.sin(t * 5 + c.lane) * 0.03) - pull) * k;
      ang += (want[1] - ang) * k;
      const near = Math.abs(pull - want[0]) < 0.02 + game.t * 0.004 && Math.abs(ang - want[1]) < 0.02;
      const done = near && game.t > 3 + ((c.lane * 7.3 + round * 2.1 + 40) % 4);
      send({ t: 'aim', p: done ? want[0] : pull, a: done ? want[1] : ang, lock: done });
    },
  };
}

export default {
  id: 'twang',
  name: 'Slangbellan',
  howTo: 'Dra gummisnodden bakåt på mobilen, sikta och släpp för att låsa skottet. Sedan skjuts alla iväg samtidigt. Stanna så nära mitten du kan, eller knuffa bort någon annan. Tre måltavlor, och den sista räknas dubbelt.',
  controlsText: 'Dra bakåt, sikta, släpp',
  practice: 18,
  create: (ctx) => new Twang(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { aim: [7, 12, 0.5], slow: [4, 8, 0.5], fast: [22, 28, 0.5], grip: [5, 9, 0.5], bounce: [0.5, 1, 0.04] },
  labGoals: { duration: [28, 60] },
  labChecks: (records) => {
    const all = (k) => records.flatMap((q) => q.extra?.[k] || []);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return [
      { name: 'in the rings', value: mean(all('hits')), lo: 0.45, hi: 0.85, softLo: 0.2, softHi: 0.97, weight: 1 },
      { name: 'off the desk', value: mean(all('fell')), lo: 0.06, hi: 0.32, softLo: 0, softHi: 0.55, weight: 1 },
    ];
  },
};
