import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, makeShake, rankBy, secs } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { BRASS, CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { num } from '../../shared/svenska.js';

/**
 * Slot Car Sprint: toy cars on a slot track that somebody has laid out over their desk. Hold the
 * trigger to go, let go before the bends: the slot only holds a car up to a certain speed, and past
 * it the tail slides out, until the car leaves the track for good. A clothes peg brings it back.
 */

const LANE = 1.55; // between two slots
const SIZE = { f1: 0.86, van: 0.84, estate: 0.98, bike: 1.22, scooter: 1.16 }; // next to other minigames: as big as a lane allows
const LAPS = 4;
const TIME_LIMIT = 80;
const LAST_CALL = 9;
const BRIDGE = 2.45;
const PAW = { half: 1.75, nose: 0.75, warn: 1.25, drop: 0.13, lie: 2, up: 0.7, reach: 26 }; // the cat's

// lab:tuning:start
const TUNING = {
  accel: 17,
  top: 32, // where the push of the motor and the air balance
  brake: 23,
  grip: 17, // how hard a bend the slot can hold
  slide: 5, // how fast the tail comes out past that
  settle: 2.4, // …and goes back in
  help: 0.08, // a little more current for whoever is behind
};
// lab:tuning:end

// ==================================================================== the track

const POINTS = [[-16, 11.6], [-7.5, 6.9], [0, 0.6], [7.5, -6.2], [15, -10.6], [23, -10.6], [29.4, -5.4], [30.4, 2.4], [26.4, 9.0], [19.4, 10.2], [12.6, 6.4], [6.4, 1.8], [0, -2.6], [-8, -7.8], [-16, -11], [-24.4, -9.6], [-30.4, -3.4], [-30.6, 4.6], [-25, 10.6]];

/** The middle of the track as many even steps: where it is, which way it goes, how it bends. A figure of eight, so that every lane is as long as the next. */
function layTrack(scale) {
  const n = POINTS.length;
  const pt = (i) => POINTS[((i % n) + n) % n];
  let pts = [];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      const [a, b, c, d] = [pt(i - 1), pt(i), pt(i + 1), pt(i + 2)];
      pts.push([0, 1].map((q) => scale * 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)));
    }
  const even = (list, step) => {
    const m = list.length;
    const cum = [0];
    for (let i = 1; i <= m; i++) cum.push(cum[i - 1] + Math.hypot(list[i % m][0] - list[i - 1][0], list[i % m][1] - list[i - 1][1]));
    const count = Math.round(cum[m] / step);
    let j = 0;
    return Array.from({ length: count }, (_, i) => {
      const s = (i / count) * cum[m];
      while (cum[j + 1] < s) j++;
      const t = (s - cum[j]) / (cum[j + 1] - cum[j]);
      return [0, 1].map((q) => list[j][q] + (list[(j + 1) % m][q] - list[j][q]) * t);
    });
  };
  pts = even(pts, 0.5);
  for (let k = 0; k < 60 * scale * scale; k++) pts = pts.map((p, i) => [0, 1].map((q) => (pts.at(i - 1)[q] + 2 * p[q] + pts[(i + 1) % pts.length][q]) / 4));
  pts = even(pts, 0.5);
  const N = pts.length;
  const at = (i) => pts[((i % N) + N) % N];
  let L = 0;
  for (let i = 0; i < N; i++) L += Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]);
  const ds = L / N;
  const steps = pts.map((p, i) => {
    const [a, b, c] = [at(i - 2), at(i), at(i + 2)];
    const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
    let turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - h1;
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    const [q, r] = [at(i - 1), at(i + 1)];
    const l = Math.hypot(r[0] - q[0], r[1] - q[1]);
    return { x: p[0], z: p[1], tx: (r[0] - q[0]) / l, tz: (r[1] - q[1]) / l, k: turn / (2 * ds), y: 0 };
  });
  // where it crosses itself: the first pass goes over
  let cross = [0, 0, Infinity];
  for (let i = 0; i < N; i++)
    for (let j = i + 40; j < N - 40; j++) {
      const d = Math.hypot(steps[i].x - steps[j].x, steps[i].z - steps[j].z);
      if (d < cross[2]) cross = [i, j, d];
    }
  return { N, L, ds, steps, over: cross[0] * ds, under: cross[1] * ds };
}

class Track {
  constructor(lanes) {
    this.lanes = lanes;
    this.scale = lanes > 4 ? 1 : 0.87;
    this.half = (lanes * LANE) / 2 + 0.5;
    Object.assign(this, layTrack(this.scale));
    // the bridge: up, over the other way, and down again
    const flat = this.half * 1.08 + 2.1;
    const ramp = 10 * this.scale;
    this.steps.forEach((q, i) => {
      let d = Math.abs(i * this.ds - this.over);
      d = Math.min(d, this.L - d);
      const t = Math.min(1, Math.max(0, (flat + ramp - d) / ramp));
      q.y = BRIDGE * t * t * (3 - 2 * t);
    });
    this.start = this.under - 14.5 * this.scale;
    this.tunnel = [this.over + 16.5 * this.scale, this.over + 30 * this.scale];
  }
  offset(lane) {
    return (lane - (this.lanes - 1) / 2) * LANE;
  }
  /** The place s along the middle and o to the right of it. */
  at(s, o = 0, out = {}) {
    const u = (((s / this.ds) % this.N) + this.N) % this.N;
    const i = Math.floor(u);
    const [a, b, t] = [this.steps[i], this.steps[(i + 1) % this.N], u - i];
    const tx = a.tx + (b.tx - a.tx) * t;
    const tz = a.tz + (b.tz - a.tz) * t;
    out.x = a.x + (b.x - a.x) * t - tz * o;
    out.z = a.z + (b.z - a.z) * t + tx * o;
    out.y = a.y + (b.y - a.y) * t;
    out.tx = tx;
    out.tz = tz;
    out.rise = (b.y - a.y) / this.ds;
    out.k = a.k + (b.k - a.k) * t;
    return out;
  }
  inTunnel(s) {
    const u = ((s % this.L) + this.L) % this.L;
    return u > this.tunnel[0] && u < this.tunnel[1];
  }
}

// ==================================================================== the desk

/** The track itself: painted board with a slot, two brass strips and a band of the driver's colour for every lane. */
function buildTrack(S, T, players, laneOf) {
  const { kit: K, pen: p, C } = S;
  const n = Math.round(T.L / 0.8);
  const us = Array.from({ length: n + 1 }, (_, i) => (i / n) * T.L);
  const q = {};
  const band = (o0, o1, y, color, o = {}) =>
    p.ink(color, o).sheet(us, [0, 1], (s, v) => {
      T.at(s, o0 + (o1 - o0) * v, q);
      return [q.x, q.y + y, q.z];
    }, { flip: true });
  const w = T.half;
  band(-w, w, 0.1, '#4b494f', { kind: CRAFT.board });
  // its edge, and the underside where it is off the table
  for (const s of [-1, 1]) {
    p.ink(C.woodLight, { kind: KIND.wood });
    for (const [a, b, ya, yb] of [[w, w + 0.2, 0.16, 0.16], [w + 0.2, w + 0.2, 0.16, -0.24], [w, w, 0.09, 0.16]])
      p.sheet(us, [0, 1], (u, v) => {
        T.at(u, s * (a + (b - a) * v), q);
        return [q.x, Math.max(-0.02, q.y + ya + (yb - ya) * v), q.z];
      }, { flip: s > 0 });
  }
  const over = us.filter((s) => T.at(s, 0, q).y > 0.05);
  p.ink(C.woodDark, { kind: KIND.wood }).sheet(over, [0, 1], (s, v) => {
    T.at(s, (v - 0.5) * 2 * (w + 0.2), q);
    return [q.x, q.y - 0.24, q.z];
  });
  for (let lane = 0; lane < T.lanes; lane++) {
    const o = T.offset(lane);
    const who = players.find((_, i) => laneOf(i) === lane);
    band(o - 0.27, o + 0.27, 0.108, who ? who.color : '#6a676d', { kind: KIND.print, gloss: 0.2 });
    for (const s of [-1, 1]) band(o + s * 0.17 - 0.05, o + s * 0.17 + 0.05, 0.114, BRASS, { kind: KIND.metal, gloss: 0.8 });
    band(o - 0.065, o + 0.065, 0.12, '#151214');
  }
  // the pieces it was put together from
  for (let s = 0; s < T.L - 4; s += 9.2 * T.scale) {
    const [a, b] = [T.at(s, -w, {}), T.at(s, w, {})];
    if (a.y < 0.01) K.stripe([a.x, a.z], [b.x, b.z], 0.07, 0.106, '#2e2b30');
  }
  // the line
  const line = 0.55;
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < Math.round((w * 2) / line); i++) {
      const [o0, o1] = [-w + i * line, -w + Math.min(w * 2, (i + 1) * line)];
      const c = [[T.start + (r - 1) * line, o0], [T.start + r * line, o0], [T.start + r * line, o1], [T.start + (r - 1) * line, o1]].map(([s, o]) => T.at(s, o, {}));
      p.ink((i + r) % 2 ? CARD : '#2a2527', { kind: KIND.print }).quad(...[c[0], c[3], c[2], c[1]].map((v) => [v.x, 0.125, v.z]).reverse());
    }
  // kerbs on the outside of the bends, on the table
  let run = 0;
  for (let s = 0; s < T.L; s += 1.25) {
    T.at(s, 0, q);
    if (Math.abs(q.k) < 0.045 || q.y > 0.02) continue;
    const side = -Math.sign(q.k);
    const e = T.at(s, side * (w + 0.52), {});
    p.at(e.x, 0, e.z, Math.atan2(-e.tz, e.tx), () => K.block(1.12, 0.2, 0.55, C.kerb[run++ % 2], { bevel: 0.05, gloss: 0.35, kind: KIND.wood }));
  }
}

/** Building bricks under the ramps, and a tunnel rolled from corrugated card. */
function buildBridge(S, T) {
  const { kit: K, pen: p, C } = S;
  const bricks = ['#c8402f', '#e6b04e', '#2f6f86', '#4f8a5c'];
  const q = {};
  const low = Array.from({ length: Math.ceil(36 / 0.8) }, (_, i) => T.at(T.under - 18 + i * 0.8, 0, {}));
  let k = 0;
  for (let d = -20; d <= 20; d += 2.6)
    for (const o of [-0.86, 0, 0.86]) {
      T.at(T.over + d * T.scale, o * T.half, q);
      if (q.y < 0.5) continue;
      if (low.some((l) => Math.hypot(l.x - q.x, l.z - q.z) < T.half + 0.95)) continue;
      const top = q.y - 0.24;
      p.at(q.x, 0, q.z, Math.atan2(-q.tz, q.tx), () => {
        const rows = Math.max(1, Math.round(top / 0.62));
        for (let r = 0; r < rows; r++) K.block(1.15, top / rows - 0.02, 1.15, bricks[k++ % bricks.length], { y: (r * top) / rows, bevel: 0.07, gloss: 0.45, kind: KIND.wood });
        K.slab(1.3, 1.3, 0.9);
      });
    }
  // a railing of pegs along the top
  for (const s of [-1, 1]) {
    const pts = [];
    for (let d = -9; d <= 9; d += 1.5) {
      T.at(T.over + d * T.scale, s * (T.half + 0.1), q);
      pts.push([q.x, q.y + 0.72, q.z]);
      K.block(0.16, 0.6, 0.16, CARD, { x: q.x, y: q.y + 0.14, z: q.z, bevel: 0.03 });
    }
    for (let i = 1; i < pts.length; i++) K.rod(pts[i - 1], pts[i], 0.07, C.brand, { gloss: 0.5 });
  }
  // the tunnel
  const [t0, t1] = T.tunnel;
  const us = Array.from({ length: 19 }, (_, i) => t0 + ((t1 - t0) * i) / 18);
  const R = T.half + 0.35;
  const arch = (r, h) => (s, v) => {
    const a = Math.PI * v;
    T.at(s, -Math.cos(a) * r, q);
    return [q.x, Math.sin(a) ** 0.72 * h, q.z];
  };
  const H = 3.5;
  p.ink('#c79c68', { kind: CRAFT.kraft }).sheet(us, 22, arch(R + 0.3, H + 0.3), { flip: true, shade: (s, v) => 0.62 + 0.38 * Math.sin(Math.PI * v) });
  p.ink('#3a2a22', { kind: KIND.print }).sheet(us, 22, arch(R, H));
  for (const [s, f] of [[t0, false], [t1, true]])
    p.ink('#e4c593').sheet(Array.from({ length: 23 }, (_, i) => i / 22), [0, 1], (v, u) => arch(R + u * 0.3, H + u * 0.3)(s, v), { flip: f });
  for (const s of us) K.slab(1.5, 1, 0.9, T.at(s, R + 0.2, {}).x, T.at(s, R + 0.2, {}).z);
  // its name, on a board over each end
  const name = S.word('TUNNEL', { bg: C.brand });
  for (const [s, f] of [[t0 - 0.1, -1], [t1 + 0.1, 1]]) {
    T.at(s, 0, q);
    p.at(q.x, H + 0.1, q.z, Math.atan2(q.tx * f, q.tz * f), () => {
      K.block(name.aspect * 1.1 + 0.3, 1.4, 0.16, C.woodLight, { y: 0, z: 0, kind: KIND.wood, bevel: 0.04 });
      p.ink('#ffffff', { glow: 0.2 }).picture(0, 0.7, 0.095, name.aspect * 1.1, 1.1, name);
    });
  }
}

/** What else is on the desk. */
function buildDesk(S, T) {
  const { kit: K, pen: p, C } = S;
  const k = T.scale;
  S.table(-0.12, 130);
  K.cuttingMat([-41 * k, 41 * k, -20.4 * k, 18.6 * k]);
  // the wall behind it, papered
  for (let x = -90; x < 90; x += 3) p.ink(Math.round(x / 3) % 2 ? '#7d2836' : '#8a3341', { kind: KIND.print }).quad([x, 1.6, -34], [x + 3, 1.6, -34], [x + 3, 44, -34], [x, 44, -34]);
  K.block(180, 1.7, 0.8, C.woodDark, { z: -33.8, kind: KIND.wood, bevel: 0.1 });
  // books against the wall, with room between them for a lamp, a jar and a clock
  K.shelfOfBooks(-52, 52, -29.6, { seed: 4, gaps: [[-31, -20], [-6.5, 7.5], [22, 33]] });
  K.deskLamp(-25.5, 0, -27, -0.5, { color: '#2f6f86', s: 1.15 });
  K.jar(24.6, 0, -29, { s: 1.35 });
  K.jar(29.5, 0, -28.6, { s: 1.1, color: '#c9694a', colors: ['#4f8a5c', '#e6b04e', '#96142a'] });
  // an alarm clock, five to midnight
  p.at(0.5, 0, -28.6, 0, () => {
    for (const s of [-1, 1]) {
      K.rod([s * 1.5, 0, 0], [s * 1.1, 1.2, 0], 0.22, BRASS, { kind: KIND.metal, gloss: 0.8 });
      p.at(s * 1.7, 6.1, 0, { rz: -s * 0.5 }, () => K.turned([[1.15, 0], [1.05, 0.5], [0.6, 0.95], [0, 1.08]], BRASS, { seg: 22, kind: KIND.metal, gloss: 0.8 }));
    }
    p.at(0, 3.4, 0, { rx: Math.PI / 2 }, () => K.turned([[0, -1], [2.8, -1], [3, -0.8], [3, 0.8], [2.8, 1], [2.55, 0.95]], C.brand, { seg: 40, gloss: 0.6 }));
    const face = S.picture('slot:clock', 256, 256, (g) => {
      g.fillStyle = '#fbf6ea';
      g.beginPath();
      g.arc(128, 128, 127, 0, 7);
      g.fill();
      g.strokeStyle = '#4a3a34';
      g.lineCap = 'round';
      const hand = (a, l, w) => {
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(128, 128);
        g.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l);
        g.stroke();
      };
      for (let i = 0; i < 12; i++) {
        g.lineWidth = i % 3 ? 5 : 11;
        g.beginPath();
        g.moveTo(128 + Math.sin((i / 6) * Math.PI) * 104, 128 - Math.cos((i / 6) * Math.PI) * 104);
        g.lineTo(128 + Math.sin((i / 6) * Math.PI) * 116, 128 - Math.cos((i / 6) * Math.PI) * 116);
        g.stroke();
      }
      hand(-0.05, 62, 13);
      hand(-Math.PI / 6, 92, 9);
    });
    p.at(0, 3.4, 0.96, 0, () => p.ink('#ffffff', { gloss: 0.5 }).disc(2.56, 40, { up: false, uv: face }));
    K.slab(5, 2.2);
  });

  // a village on a piece of felt, inside the right-hand loop
  p.at(18.4 * k, 0.06, -0.7 * k, 0, () => {
    const reach = T.lanes > 4 ? [5.6, 3.1] : [6.6 * k, 3.9 * k];
    K.cut(Array.from({ length: 26 }, (_, i) => {
      const a = (i / 26) * Math.PI * 2;
      const r = 1 + 0.07 * Math.sin(a * 3 + 1);
      return [Math.cos(a) * reach[0] * r, Math.sin(a) * reach[1] * r];
    }), 0.01, 0.09, C.snow, { edge: C.snow, kind: KIND.snow });
    p.at(0, 0.1, 0, { s: T.lanes > 4 ? 0.72 : 0.78 * k }, () => {
      K.chapel(-3.4, -1.4, { s: 0.75, ry: 0.3 });
      K.cottage(1.6, -2.2, -0.15, { w: 3.8, d: 3.2, floors: 1, hue: 1, seed: 3 });
      K.cottage(5.2, 0.4, -0.7, { w: 3.6, d: 3, floors: 1, hue: 4, seed: 6 });
      for (const [x, z, s] of [[-6, 0.8, 0.9], [-5.4, -2.6, 1.15], [-0.8, -3.6, 1], [3.6, 3, 0.8], [-3, 2.8, 0.75], [6.8, -2, 0.9]]) K.brush(x, z, s);
      K.lamp(0.2, 1, 3, 0.9);
      K.crowd(1.4, 2, { n: 6, spread: 1.4, fz: 1 });
    });
  });
  // cocoa and ginger snaps, inside the left-hand one
  K.mug(-19.6 * k, 0, -0.8 * k, { ry: 2.4, s: 1.35 * k, color: '#f1e2c3', rim: C.brand });
  K.biscuits(-13.2 * k, 0, 1 * k, { s: 1.12 * k });
  K.spool(-23.4 * k, 0, 2.6 * k, '#4f8a5c', { s: 0.8 * k });

  // round the outside
  const X = 38 * k;
  p.at(-X - 2.5, 0, -14, 0.25, () => {
    K.book(0, 0, 0, { color: '#2f5a6e', title: 'SEN INBROMSNING', w: 8, d: 10.4, t: 1.5 });
    K.book(0.4, 1.5, -0.2, { ry: 0.16, color: '#e0a83f', title: 'GRUS', w: 7.2, d: 9.6, t: 1.3 });
    K.book(0.2, 2.8, 0, { ry: -0.1, color: '#96142a', title: 'APEX', w: 6.6, d: 9, t: 1.1 });
    K.tape(0.3, 3.9, 0.4, '#e6b04e', { s: 1 });
  });
  K.grandstand(X + 3, -9 * k, -Math.PI / 2 - 0.25, 13);
  K.matchbox(-X - 1.5, 0, 6, 0.7, { out: 3 });
  K.scissors(X + 1.5, 0, 9, 0.5, { color: '#2f6f86' });
  K.paintPot(-X - 0.5, 0, 14, '#c8402f', { s: 1.1 });
  K.paintbrush(-X + 5, 0, 18.4 * k + 1, 0.16, { color: '#2f6f86' });
  K.ruler(-27 * k, 0.06, 17.2 * k, -0.05, { len: 17 });
  K.pencil(23 * k, 0, 17.6 * k, -0.12, { color: '#e6b04e', len: 10 });
  K.note(X - 1, 0, -20 * k, -0.18, ['HÅLL IN', 'FÖR GAS!'], { w: 5, h: 4.4 });
  K.note(-3, 0, -17.6 * k, 0.12, ['SLÄPP', 'I KURVAN'], { w: 5, h: 4, color: '#e8a48c' });
  for (const [x, z, c] of [[-31, 15.2, '#2f6f86'], [31.5, 13.4, '#c8402f'], [13, 14.6, '#e6b04e'], [-36, -5, '#4f8a5c']]) K.button(x * k, 0, z * k, c, 1.3);
  for (const s of [-1, 1]) for (const z of [-1, 1]) K.cone(s * 34.5 * k, z * 15 * k, { s: 1.3 });
}

/** What the drivers hold: a trigger each along the near edge of the desk, wired to the box that feeds the track. */
const BOX = [3.4, 14.2];
function buildController(S, player, x, z, i, n, k) {
  const { C } = S;
  const at = [x, 0, z];
  S.solid((p, K) => {
    K.block(1.5, 0.9, 3.4, '#35302f', { z: 0.6, bevel: 0.25, gloss: 0.5 });
    K.block(1.2, 0.2, 2.4, player.color, { y: 0.88, z: 0.8, bevel: 0.08, gloss: 0.6 });
    // the cable, lying in a curve on the mat
    const end = [BOX[0] * k + (i - (n - 1) / 2) * 0.62 - x, BOX[1] * k + 1.5 - z];
    p.ink(player.color, { gloss: 0.4 }).tube(Array.from({ length: 19 }, (_, j) => {
      const t = j / 18;
      const e = t * t * (3 - 2 * t);
      return [end[0] * e + Math.sin(t * 9 + i) * 0.22 * Math.sin(t * Math.PI), 0.42 - 0.24 * Math.min(1, t * 6), -1.05 + (end[1] + 1.05) * t];
    }), 0.12, 6);
  }, { at });
  return S.solid((p, K) => K.block(0.8, 0.5, 0.9, C.gold, { y: 0.2, z: -1.35, bevel: 0.16, gloss: 0.6 }), { at });
}
function buildPower(S, T) {
  const { kit: K, pen: p, C } = S;
  p.at(BOX[0] * T.scale, 0.05, BOX[1] * T.scale, 0, () => {
    K.block(5, 1.7, 2.7, '#3b3f46', { bevel: 0.2, gloss: 0.5 });
    K.block(4.4, 0.1, 2.1, C.gold, { y: 1.68, bevel: 0.03, gloss: 0.4 });
    const name = S.word('STRÖM', { bg: C.gold, fg: '#4a2a22' });
    p.ink('#ffffff').quad([-2, 1.79, 0.62], [0.9, 1.79, 0.62], [0.9, 1.79, -0.62], [-2, 1.79, -0.62], name);
    p.at(1.55, 1.78, 0, 0, () => K.turned([[0, 0], [0.5, 0], [0.5, 0.36], [0.42, 0.44], [0, 0.44]], '#2a2527', { seg: 20, gloss: 0.6 }));
    K.block(0.1, 0.06, 0.5, CARD, { x: 1.55, y: 2.21, z: -0.18, bevel: 0 });
    K.slab(5, 2.7, 0.95);
  });
  // and one lead to the track
  const e = T.at(T.over - 9 * T.scale, T.half + 0.3, {});
  const f = T.at(T.over - 9 * T.scale, -T.half - 0.3, {});
  const to = e.z > f.z ? e : f;
  const from = [BOX[0] * T.scale - 2.5, BOX[1] * T.scale];
  p.ink('#2a2527').tube(Array.from({ length: 12 }, (_, j) => {
    const t = j / 11;
    return [from[0] + (to.x - from[0]) * t, 0.2 + Math.sin(t * Math.PI) * 0.1, from[1] + (to.z - from[1]) * t + Math.sin(t * Math.PI) * 1.2];
  }), 0.16, 6);
}

// ==================================================================== the game

/** The cat's paw, felted from wool: ginger stripes and a white sock. Its toes are at -z, the arm goes on to +z. */
function buildPaw(S, half) {
  const paw = new THREE.Group();
  const tip = -half - 0.2;
  paw.add(S.solid((p, K) => {
    const arm = (a, b) => Array.from({ length: 7 }, (_, i) => [0, 1.5 + Math.max(0, a + ((b - a) * i) / 6 - tip - 5) * 0.055, a + ((b - a) * i) / 6]);
    const R = (z) => 1.32 + 0.22 * Math.exp(-(((z - tip - 1.2) / 1.6) ** 2)) + Math.max(0, z - tip - 6) * 0.016;
    let z = tip + 0.6;
    for (let i = 0; z < tip + PAW.reach; i++) {
      const w = i === 0 ? 4.4 : i % 2 ? 1.5 : 0.72;
      const [a, b] = [z, z + w + 0.02];
      p.ink(i === 0 ? '#fbf3e6' : i % 2 ? '#e5913f' : '#b9602a', { kind: KIND.snow }).tube(arm(a, b), (u) => R(a + (b - a) * u) * (i && i % 2 === 0 ? 1.012 : 1), 26);
      z += w;
    }
    // four toes, with a stitch of brown wool between them
    for (const x of [-1.12, -0.4, 0.4, 1.12]) K.orb(x, 0.86, tip + 0.62 + Math.abs(x) * 0.34, 0.66, '#fbf3e6', { seg: 18, sy: 0.92, kind: KIND.snow });
    K.orb(0, 1.36, tip + 1.35, 1.44, '#fbf3e6', { seg: 26, sy: 0.92, kind: KIND.snow });
    for (const x of [-0.78, 0, 0.78]) p.ink('#8a5a3c', { kind: KIND.snow }).tube(Array.from({ length: 6 }, (_, i) => [x * (1 - i * 0.03), 1.62 + 0.3 * Math.sin((i / 5) * 2.2) - (i / 5) ** 2 * 0.1 + 0.32 - Math.abs(x) * 0.22, tip + 0.18 + Math.abs(x) * 0.26 + i * 0.23]), 0.055, 6);
  }, { parent: null }));
  // where it is going to land
  const shade = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: '#160b10', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  shade.rotation.x = -Math.PI / 2;
  return { paw, shade };
}

class SlotCars {
  constructor(ctx) {
    this.ctx = ctx;
    const n = ctx.players.length;
    this.tune = { ...TUNING, ...ctx.tuning };
    const lanes = Math.max(4, n);
    const T = (this.track = new Track(lanes));
    const k = T.scale;
    const first = Math.floor((lanes - n) / 2);
    this.laneOf = (i) => first + i;
    const { scene, camera, stage } = makeSet({
      fov: 27,
      wide: 1.78,
      sim: ctx.sim,
      box: [-46, 46, -33, 24],
      sun: { size: 46, elev: 50, azim: 222, target: [0, 0, -4] },
      pool: [0, 0, 58, 40],
      lens: { near: [0.6, 1.3], far: [0.45, 0.7], size: 0.008 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) {
      buildTrack(stage, T, ctx.players, this.laneOf);
      buildBridge(stage, T);
      buildDesk(stage, T);
      buildPower(stage, T);
      const g = T.at(T.start, T.half + 1.1, {});
      const f = T.at(T.start, -T.half - 1.1, {});
      const chequer = stage.picture('slot:chequer', 96, 64, (c) => {
        for (let i = 0; i < 24; i++) {
          c.fillStyle = ((i % 6) + Math.floor(i / 6)) % 2 ? '#2a2527' : CARD;
          c.fillRect((i % 6) * 16, Math.floor(i / 6) * 16, 16, 16);
        }
      });
      for (const e of [f, g]) stage.kit.flag(e.x, e.z, { h: 4.4, w: 2.2, uv: chequer, tail: false });
      const near = f.z > g.z ? f : g;
      stage.kit.banner('START', { x: near.x + 3.4, z: near.z + 1.2, w: 4.2, h: 1.15, y: 1.3 });
    }
    stage.finish();

    this.racers = ctx.players.map((p, i) => {
      const lane = this.laneOf(i);
      const size = SIZE[p.car.type] || 0.86;
      const mesh = createCar(p, { label: true, labelScale: (n > 4 ? 2.3 : 2.05) / size });
      mesh.scale.setScalar(size);
      mesh.rotation.order = 'YXZ';
      mesh.userData.ground = 0; // (its shade stays on the table while it flies)
      scene.add(mesh);
      const r = { p, lane, o: T.offset(lane), mesh, dist: 0, v: 0, held: false, slip: 0, lean: 0, state: 'run', crashes: 0, finished: null, seen: '', puff: 0 };
      if (!ctx.sim) r.trigger = buildController(stage, p, (i - (n - 1) / 2) * 6.2 * k, 21.4 * k - 0.6, i, n, k);
      this.pose(r);
      return r;
    });
    if (!ctx.sim) {
      // the peg that brings them back
      const peg = stage.stamp((p, K) => {
        for (const s of [-1, 1]) p.at(s * 0.17, 0, 0, { rz: s * 0.09 }, () => K.block(0.26, 3, 0.55, stage.C.woodLight, { kind: KIND.wood, bevel: 0.05 }));
        p.at(0, 1.5, 0, { rx: Math.PI / 2 }, () => K.turned([[0.2, -0.3], [0.27, 0], [0.2, 0.3]], '#b9bec1', { seg: 12, kind: KIND.metal, gloss: 0.8 }));
        p.ink('#d9cdb8').cyl(0.05, 0.05, 40, 5, { y: 2.9, cap: false });
      });
      for (const r of this.racers) {
        r.peg = new THREE.Mesh(peg, stage.material);
        r.peg.castShadow = true;
        r.peg.visible = false;
        scene.add(r.peg);
      }
      this.cat = buildPaw(stage, T.half);
      this.cat.paw.visible = this.cat.shade.visible = false;
      scene.add(this.cat.paw, this.cat.shade);
      this.puffs = makeParticles(scene, { max: 220 });
      this.confetti = makeConfetti(scene, 240);
      this.pops = makePops(scene);
      this.shake = makeShake();
    }
    this.time = 0;
    this.nextCat = 7 + Math.random() * 3; // s: when it first wants to play
    this.leader = null;
    this.look = new THREE.Vector3(0, 0, 0.6 * k);
    this.home = new THREE.Vector3(0, 58 * k, 60 * k);
    stage.focus.set(0, 0, 0);
    this.updateCamera(0);
  }

  updateCamera(dt) {
    const s = this.shake?.offset(dt);
    this.camera.position.copy(this.home);
    if (s) this.camera.position.addScaledVector(s, 0.8);
    this.camera.lookAt(this.look);
  }

  /** How fast the slot can hold this car d metres further on. */
  limit(r, d = 0) {
    const q = this.track.at(this.track.start + r.dist + d, 0, (this._q ||= {}));
    const k = Math.abs(q.k) / Math.max(0.2, 1 - q.k * r.o);
    return Math.sqrt(this.tune.grip / Math.max(k, 1e-3));
  }

  /** How far it is from this car's pin to the middle of the cat's paw, on along the track (or back, below 0). */
  toPaw(r) {
    const { L, start } = this.track;
    const d = (((this.paw.s - start - r.dist) % L) + L) % L;
    return d > L / 2 ? d - L : d;
  }

  /** Where the cat could reach the track: the outside of a bend, away from the bridge and the tunnel. */
  reaches() {
    const { track: T } = this;
    if (this._reaches) return this._reaches;
    const list = [];
    for (let s = 0; s < T.L; s += 2) {
      const q = T.at(s, 0, {});
      const side = -Math.sign(q.k);
      const away = (x) => Math.min(Math.abs(s - x), T.L - Math.abs(s - x));
      if (Math.abs(q.k) < 0.05 || T.inTunnel(s - 4) || T.inTunnel(s + 4) || away(T.over) < 15 || away(T.under) < 12 || away(T.start) < 6) continue;
      const out = { x: -q.tz * side, z: q.tx * side };
      if (out.z > -0.3) list.push({ s, x: q.x, y: q.y, z: q.z, turn: Math.atan2(out.x, out.z) });
    }
    return (this._reaches = list);
  }

  /** The cat: every now and then a paw comes down on the track, right in front of whoever leads. */
  catPlays(dt) {
    const { ctx, track: T } = this;
    const { paw } = this;
    if (!paw) {
      if (this.firstHome != null || (this.nextCat -= dt) > 0) return;
      const lead = this.racers.reduce((a, r) => (r.dist > a.dist ? r : a));
      if (lead.dist > T.L * LAPS - 30) return;
      const far = (q) => (((q.s - T.start - lead.dist) % T.L) + T.L) % T.L;
      const near = this.reaches().filter((q) => far(q) > 23 && far(q) < 40);
      if (!near.length) return;
      this.paw = { ...near[Math.floor(Math.random() * near.length)], t: 0, down: false };
      this.cats = (this.cats || 0) + 1;
      ctx.sfx.meow();
      for (const r of this.racers) if (r.finished == null) ctx.feel(r.p, 'Katten!', 'tick');
      this.pops?.pop('MJAU!', { x: this.paw.x, y: this.paw.y + 3.4, z: this.paw.z }, '#e5913f', 1.7);
      return;
    }
    paw.t += dt;
    if (!paw.down && paw.t >= PAW.warn) {
      paw.down = true;
      ctx.sfx.thud();
      this.shake?.kick(0.5);
      for (let i = 0; i < 12; i++) this.puffs?.emit({ pos: { x: paw.x + (Math.random() - 0.5) * 3, y: paw.y + 0.3, z: paw.z + (Math.random() - 0.5) * 3 }, vel: { x: 0, y: 1.5, z: 0 }, spread: 7, color: '#f2ece0', size: 0.7, grow: 1.6, life: 0.6 });
      // whoever is under it goes flying
      for (const r of this.racers) if (r.state === 'run' && Math.abs(this.toPaw(r)) < PAW.half + PAW.nose) this.batted(r);
    }
    // somebody has to honk
    if (!paw.honk && this.racers.some((r) => r.wait && r.held)) paw.honk = paw.t + 0.45;
    if (paw.honk && !paw.honked && paw.t > paw.honk) {
      paw.honked = true;
      ctx.sfx.horn();
    }
    if (paw.t > PAW.warn + PAW.lie) {
      this.paw = null;
      this.gone = { ...paw, t: 0 };
      this.nextCat = 7.5 + Math.random() * 5;
    }
  }

  /** A paw on the bonnet. */
  batted(r) {
    this.ctx.sfx.boing();
    r.v = Math.max(r.v, 12);
    r.bats = (r.bats || 0) + 1;
    this.crash(r, ['DUTT!', 'KLATSCH!', 'MIN!']);
  }

  /** The paw hovers over the track, comes down, wiggles its toes and goes home again. */
  movePaw(dt, t) {
    const { paw, shade } = this.cat || {};
    if (!paw) return;
    const now = this.paw || this.gone;
    paw.visible = !!now;
    shade.visible = !!this.paw && !this.paw.down;
    if (!now) return;
    let [y, out, tilt] = [0, 0, 0];
    if (this.gone && !this.paw) {
      const k = Math.min(1, (this.gone.t += dt) / PAW.up);
      y = k * k * 7;
      out = k * k * PAW.reach;
      if (k >= 1) this.gone = null;
    } else if (!now.down) {
      const k = Math.min(1, now.t / (PAW.warn * 0.55));
      const e = 1 - (1 - k) ** 3;
      const fall = Math.max(0, (now.t - PAW.warn + PAW.drop) / PAW.drop);
      y = (5.4 + Math.sin(t * 9) * 0.35) * (1 - fall * fall);
      out = (1 - e) * PAW.reach;
      tilt = 0.2 * (1 - fall) + Math.sin(t * 13) * 0.05 * (1 - fall);
      shade.position.set(now.x, now.y + 0.17, now.z);
      shade.rotation.z = now.turn;
      shade.scale.set(PAW.half * (0.6 + 0.5 * e), (this.track.half + 0.7) * (0.6 + 0.4 * e), 1);
      shade.material.opacity = 0.5 * e;
    } else tilt = Math.max(0, Math.sin(now.t * 6.5)) * 0.045; // (it pats the track)
    const [sx, sz] = [Math.sin(now.turn), Math.cos(now.turn)];
    paw.position.set(now.x + sx * out, now.y + 0.12 + y, now.z + sz * out);
    paw.rotation.set(-tilt, now.turn, 0, 'YXZ');
  }

  /** Put the car where it is on the track: its pin in the slot, its tail out as far as it slides. */
  pose(r) {
    const { track: T } = this;
    const q = T.at(T.start + r.dist, r.o, (r.q ||= {}));
    const yaw = Math.atan2(q.tx, q.tz) + r.lean;
    const pin = 1.15 * r.mesh.scale.x;
    r.mesh.rotation.set(-Math.atan(q.rise), yaw, 0);
    r.mesh.position.set(q.x - Math.sin(yaw) * pin, q.y + 0.13, q.z - Math.cos(yaw) * pin);
    r.mesh.userData.ground = q.y + 0.13;
    r.hidden = T.inTunnel(T.start + r.dist);
    if (r.mesh.userData.label) r.mesh.userData.label.visible = !r.hidden;
  }

  view(p) {
    const r = this.racers.find((x) => x.p === p);
    const lap = Math.min(LAPS, Math.floor(r.dist / this.track.L) + 1);
    const place = this.rank ? `P${this.rank.indexOf(r) + 1} · ` : '';
    const base = { screen: 'mg', controls: 'trigger', name: 'Bilbanan', label: 'HÅLL IN', sub: this.paw ? 'akta katten!' : 'släpp före kurvorna' };
    if (r.finished != null) return { ...base, label: 'KLART', sub: '', wait: true, text: `${place}i mål på ${secs(r.finished)}` };
    if (r.state !== 'run') return { ...base, label: 'HOPPSAN', sub: 'klädnypan är på väg', wait: true, text: `${place}varv ${lap} av ${LAPS}`, buzz: r.crashes, bad: true };
    return { ...base, text: place + (r.held && r.wait ? 'katten är i vägen!' : lap === LAPS ? 'sista varvet!' : `varv ${lap} av ${LAPS}`), heat: [0, 0.35, 0.7, 1][Math.min(3, Math.floor(r.slip * 4))] };
  }

  sendView(r) {
    const v = this.view(r.p);
    const key = JSON.stringify(v);
    if (key === r.seen) return;
    r.seen = key;
    this.ctx.setView(r.p, v);
  }

  input(p, msg) {
    const r = this.racers.find((x) => x.p === p);
    if (r && msg.t === 'btn') r.held = !!msg.down;
    else if (r && msg.t === 'joy') r.held = false; // (the game lets go for a phone that dropped out)
  }

  crash(r, words = ['HOPPSAN!', 'OJDÅ!', 'TJOHOO!', 'UR SPÅR!']) {
    const { sfx } = this.ctx;
    const word = words[Math.floor(Math.random() * words.length)];
    this.ctx.feel(r.p, word, 'bad');
    r.state = 'off';
    r.peak = 0;
    r.t = 0;
    r.crashes++;
    sfx.crash();
    this.shake?.kick(0.35);
    const q = r.q;
    const side = -Math.sign(q.k);
    r.fly = { vx: q.tx * r.v * 0.62 - q.tz * side * r.v * 0.34, vz: q.tz * r.v * 0.62 + q.tx * side * r.v * 0.34, vy: 6.5 + Math.random() * 2, spin: side * -(5 + Math.random() * 4), roll: (Math.random() - 0.5) * 12, flips: 0 };
    r.v = 0;
    r.slip = 0;
    this.pops?.pop(word, { x: r.mesh.position.x, y: r.mesh.position.y + 2.4, z: r.mesh.position.z }, r.p.color, 1.5);
    for (let i = 0; i < 9; i++) this.puffs?.emit({ pos: r.mesh.position, vel: { x: 0, y: 3, z: 0 }, spread: 5, color: '#eadfcd', size: 0.7, grow: 1.5, life: 0.8, gravity: -3 });
  }

  /** Off the track: tumbling over the desk, then back on the end of a thread. */
  flight(r, dt) {
    r.t += dt;
    const m = r.mesh;
    if (r.state === 'off') {
      const f = r.fly;
      f.vy -= 24 * dt;
      m.position.x += f.vx * dt;
      m.position.z += f.vz * dt;
      m.position.y += f.vy * dt;
      m.rotation.y += f.spin * dt;
      m.rotation.z += f.roll * dt;
      m.userData.ground = 0;
      if (m.position.y < 0.1) {
        m.position.y = 0.1;
        if (f.vy < -4) this.ctx.sfx.clunk();
        f.vy *= -0.34;
        for (const a of ['vx', 'vz', 'spin']) f[a] *= 0.55;
        // it comes to rest on its wheels, or on its roof
        f.rest ??= Math.round(m.rotation.z / Math.PI) * Math.PI;
      }
      if (f.rest != null) {
        m.rotation.z += (f.rest - m.rotation.z) * Math.min(1, dt * 12);
        f.roll *= Math.exp(-dt * 9);
        f.vx *= Math.exp(-dt * 3);
        f.vz *= Math.exp(-dt * 3);
        f.spin *= Math.exp(-dt * 4);
      }
      if (r.t > 1.15) {
        r.state = 'peg';
        r.t = 0;
        r.from = m.position.clone();
        r.turn = [m.rotation.x, m.rotation.y, m.rotation.z];
        if (r.peg) r.peg.visible = true;
      }
      return;
    }
    // up, across and down on the slot again
    const k = Math.min(1, r.t / 0.95);
    const e = k * k * (3 - 2 * k);
    const q = this.track.at(this.track.start + r.dist, r.o, r.q);
    const yaw = Math.atan2(q.tx, q.tz);
    let turn = yaw - r.turn[1];
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    const up = Math.sin(Math.PI * Math.min(1, k * 1.02)) * 4.4;
    m.position.set(r.from.x + (q.x - Math.sin(yaw) * 0.76 - r.from.x) * e, Math.max(0.1, r.from.y + (q.y + 0.13 - r.from.y) * e + up), r.from.z + (q.z - Math.cos(yaw) * 0.76 - r.from.z) * e);
    m.rotation.set(r.turn[0] * (1 - e), r.turn[1] + turn * e, r.turn[2] * (1 - Math.min(1, k * 2)) + Math.sin(k * 14) * 0.2 * (1 - k));
    if (r.peg) r.peg.position.copy(m.position).setY(m.position.y + 1.15);
    if (k >= 1) {
      r.state = 'run';
      r.lean = 0;
      this.pose(r);
      this.ctx.sfx.clunk();
      if (r.peg) r.up = 0;
    }
  }

  drive(r, dt, lead) {
    const { tune, track: T, ctx } = this;
    const behind = Math.min(1, Math.max(0, lead - r.dist) / (T.L * 0.8));
    const boost = 1 + tune.help * behind;
    if (r.finished != null) r.held = false;
    if (r.held) r.v += tune.accel * boost * (1 - r.v / (tune.top * boost)) * dt;
    else r.v = Math.max(0, r.v - (r.finished != null ? tune.brake * 0.5 : tune.brake) * dt);
    const q = T.at(T.start + r.dist, 0, r.q);
    const k = Math.abs(q.k) / Math.max(0.2, 1 - q.k * r.o);
    const load = (r.v * r.v * k) / tune.grip;
    if (load > 1) r.slip += (load - 1) * tune.slide * dt;
    else r.slip = Math.max(0, r.slip - tune.settle * dt * (1.2 - load * 0.5));
    if (r.slip > 0.05) r.v -= r.slip * 4 * dt;
    if (r.slip > 1) return this.crash(r);
    // it slid, and it held
    r.peak = Math.max(r.peak || 0, r.slip);
    if (r.peak > 0.7 && r.slip < 0.3) {
      r.peak = 0;
      r.saves = (r.saves || 0) + 1;
      this.pops?.pop('PUH!', { x: r.mesh.position.x, y: r.mesh.position.y + 2.2, z: r.mesh.position.z }, r.p.color, 1.1);
      ctx.feel(r.p, 'Puh!', 'good');
    } else if (r.slip < 0.1) r.peak = 0;
    const lap = Math.floor(r.dist / T.L);
    r.dist += (r.v * dt) / Math.max(0.2, 1 - q.k * r.o);
    if (this.paw?.down && r.finished == null) {
      const d = this.toPaw(r) - PAW.half - PAW.nose;
      r.wait = d < 0.2 && d > -PAW.half * 2;
      if (d < 0 && d > -PAW.half * 2) {
        if (r.v > 9) return this.batted(r);
        r.dist += d;
        r.v = 0;
      }
    } else r.wait = false;
    if (Math.floor(r.dist / T.L) > lap && lap + 1 < LAPS) {
      const last = lap + 2 === LAPS;
      ctx.feel(r.p, last ? 'Sista varvet!' : `Varv ${lap + 2}`, 'good');
      if (this.lapSeen === lap + 1) ctx.sfx.tok(2);
      else {
        this.lapSeen = lap + 1;
        if (last) {
          for (const at of [0, 0.22, 0.44]) this.bells.push(this.time + at);
          ctx.hud.countdown('SISTA VARVET!');
          this.callOff = this.time + 1.3;
        } else ctx.sfx.ding();
      }
    }
    const out = Math.sign(q.k || 1) * (r.slip * 0.85 + Math.min(1, load) * 0.07);
    r.lean += (-out - r.lean) * Math.min(1, dt * 14);
    this.pose(r);
    if (this.puffs && r.slip > 0.3 && !r.hidden && (r.puff -= dt) < 0) {
      r.puff = 0.05;
      const yaw = r.mesh.rotation.y;
      this.puffs.emit({ pos: { x: r.mesh.position.x - Math.sin(yaw), y: r.mesh.position.y + 0.15, z: r.mesh.position.z - Math.cos(yaw) }, vel: { x: 0, y: 0.6, z: 0 }, spread: 0.6, color: '#f2ece0', size: 0.45 + r.slip * 0.4, grow: 1.6, life: 0.6 });
    }
    if (r.finished == null && r.dist >= T.L * LAPS) {
      r.finished = this.time - (r.dist - T.L * LAPS) / Math.max(4, r.v); // (to the thousandth, also between two frames)
      ctx.sfx.coin();
      const at = this.racers.filter((x) => x.finished != null).length;
      ctx.feel(r.p, `P${at}!`, at === 1 ? 'win' : 'good');
      r.mesh.userData.cheer(12);
      if (this.firstHome == null) {
        this.firstHome = r.finished;
        ctx.sfx.crowdCheer();
        const g = T.at(T.start, 0, {});
        this.confetti?.burst({ x: g.x, y: 4.5, z: g.z }, [r.p.color, '#eec064', '#fffaf0'], 110, 7);
      }
    }
  }

  /** Who is where; and a cheer for whoever takes the lead. */
  places(dt) {
    const { sfx, feel } = this.ctx;
    this.rank ||= [...this.racers];
    // (two that are level do not swap places all the time)
    const at = (r) => (r.finished != null ? 1e6 - r.finished : r.dist);
    for (let i = 1; i < this.rank.length; i++) for (let j = i; j > 0 && at(this.rank[j]) > at(this.rank[j - 1]) + 0.6; j--)
      [this.rank[j - 1], this.rank[j]] = [this.rank[j], this.rank[j - 1]];
    const [lead] = this.rank;
    this.sinceLead = (this.sinceLead ?? 0) + dt;
    if (lead !== this.leader && this.sinceLead > 1.1) {
      if (this.leader && this.time > 3 && lead.finished == null) {
        this.pops?.pop('P1!', { x: lead.mesh.position.x, y: lead.mesh.position.y + 2.6, z: lead.mesh.position.z }, lead.p.color, 1.4);
        feel(lead.p, 'P1!', 'great');
        sfx.whoosh();
      }
      this.leader = lead;
      this.sinceLead = 0;
    }
    while (this.bells.length && this.bells[0] <= this.time) {
      this.bells.shift();
      sfx.bell(0.35);
    }
    if (this.callOff && this.time > this.callOff) {
      this.callOff = null;
      this.ctx.hud.countdown('');
    }
    // the squeal of whoever slides the most
    const slide = Math.max(...this.racers.map((r) => (r.state === 'run' ? r.slip : 0)));
    if (slide > 0.3 && (this.squeal = (this.squeal ?? 0) - dt) < 0) {
      this.squeal = 0.12;
      sfx.skid(slide);
    }
    for (const r of this.racers) this.sendView(r);
  }

  board() {
    const { L } = this.track;
    const order = this.rank;
    const lead = order[0];
    const lap = Math.min(LAPS, Math.floor(lead.dist / L) + 1);
    const call = this.firstHome != null ? Math.ceil(Math.max(0, LAST_CALL - (this.time - this.firstHome))) : null;
    const head = call != null ? `<div class="mg-timer last-call">${call}</div>` : `<div class="mg-big">${lap === LAPS ? 'Sista varvet' : `Varv ${lap}<small>av ${LAPS}</small>`}</div>`;
    return `${head}<div class="mg-scores">${this.racers
      .map((r) => {
        const at = order.indexOf(r) + 1;
        const what = r.finished != null ? secs(r.finished) : r.state === 'run' ? `P${at}` : 'OJ!';
        return `<div class="mg-score ${r.state === 'run' ? '' : 'out'}" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${what}</b></div>`;
      })
      .join('')}</div>`;
  }

  effects(dt, t) {
    for (const r of this.racers) {
      r.mesh.userData.state.moving = r.state === 'run' ? Math.min(1, r.v / 8) : 0;
      r.mesh.userData.tick(dt, t);
      if (r.trigger) r.trigger.position.z += ((r.held ? 0.34 : 0) + r.home0 - r.trigger.position.z) * Math.min(1, dt * 22);
      // the peg goes back up on its own
      if (r.peg?.visible && r.state === 'run') {
        r.up += dt;
        r.peg.position.y += r.up * 26 * dt;
        if (r.up > 1.3) r.peg.visible = false;
      }
    }
    this.movePaw(dt, t);
    this.puffs?.update(dt);
    this.confetti?.update(dt);
    this.pops?.update(dt);
    this.updateCamera(dt);
  }

  onCountdown(k) {
    if (k === 4) this.hum ||= this.ctx.sfx.engine?.();
  }

  play() {
    const { engine, hud } = this.ctx;
    this.running = true;
    this.bells = [];
    for (const r of this.racers) r.home0 = r.trigger?.position.z ?? 0;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        const lead = Math.max(...this.racers.map((r) => r.dist));
        for (const r of this.racers) {
          if (r.state === 'run') this.drive(r, dt, lead);
          else this.flight(r, dt);
        }
        this.catPlays(dt);
        this.places(dt);
        this.effects(dt, t);
        this.hum?.rev(Math.min(1, this.racers.reduce((a, r) => a + r.v, 0) / this.racers.length / 24));
        hud.mg(this.board());
        const over = this.time > TIME_LIMIT || (this.firstHome != null && this.time - this.firstHome > LAST_CALL);
        if (!over && !this.racers.every((r) => r.finished != null)) return;
        this.running = false;
        this.off();
        this.hum?.stop();
        hud.countdown('');
        if (this.paw) this.gone = { ...this.paw, t: 0 };
        this.paw = null;
        const total = this.track.L * LAPS;
        const results = rankBy(
          this.racers.map((r) => ({
            id: r.p.id,
            value: r.finished != null ? 1e4 - r.finished : r.dist / total,
            label: r.finished != null ? secs(r.finished) : `${num(r.dist / this.track.L, 1)} varv`,
          })),
          true,
        );
        for (const r of this.racers) if (results.find((x) => x.id === r.p.id).place) r.mesh.userData.sad?.(5);
        this.off = engine.onUpdate((d, tt) => {
          for (const r of this.racers) {
            if (r.state !== 'run') this.flight(r, d);
            else if (r.v > 0) {
              r.v = Math.max(0, r.v - 16 * d);
              r.dist += r.v * d;
              r.lean *= Math.exp(-d * 6);
              this.pose(r);
            }
          }
          this.effects(d, tt);
        });
        resolve(results);
      });
    });
  }

  labState() {
    return { scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.dist + (r.finished != null ? 1e4 - r.finished : 0)])), out: this.racers.filter((r) => r.state !== 'run').map((r) => r.p.id) };
  }
  labExtra() {
    return { crashes: this.racers.map((r) => r.crashes), laps: this.racers.map((r) => r.finished), cats: this.cats || 0, bats: this.racers.reduce((a, r) => a + (r.bats || 0), 0), saves: this.racers.reduce((a, r) => a + (r.saves || 0), 0) };
  }

  dispose() {
    this.off?.();
    this.hum?.stop();
  }
}

/**
 * Looks ahead for the next bend and lets go when it thinks it has to. The better the driver, the
 * closer to the limit and the smaller the misjudgements; in the tunnel everybody guesses.
 */
function bot(game, p, skill, rng) {
  const r = game.racers.find((x) => x.p === p);
  const lag = 0.15 - skill * 0.05;
  const nerve = 0.985 + skill * 0.045;
  let down = false;
  let wait = 0;
  let slip = 0;
  let next = 0;
  let off = 0;
  let cat = null;
  let react = 0;
  const set = (on, send) => {
    down = on;
    wait = 0;
    send({ t: 'btn', down: on });
  };
  return {
    step(dt, t, view, send) {
      if (!game.running || r.finished != null) return;
      if (r.state !== 'run') {
        off = 0.25 + (1 - skill) * 0.35;
        if (down) set(false, send);
        return;
      }
      if ((off -= dt) > 0) return;
      if ((next -= dt) <= 0) {
        next = 0.6 + rng() * 1.1;
        slip = (rng() + rng() + rng() - 1.5) * (0.46 - skill * 0.17);
      }
      const dare = nerve + slip * (r.hidden ? 1.5 : 1) - r.slip * 0.2;
      let go = r.slip < 0.62 + skill * 0.1;
      // the cat: stop in front of the paw, unless there is time to slip under it
      let stop = 1e9;
      const { paw } = game;
      if (paw !== cat) {
        cat = paw;
        react = 0.3 + (1 - skill) * 0.45 + rng() * 0.25;
      }
      if (paw && paw.t > react) {
        const d = game.toPaw(r) - PAW.half - PAW.nose;
        const late = (d + PAW.half * 2 + 2) / Math.max(5, r.v) > PAW.warn - paw.t - 0.05 + (1 - skill) * 0.12;
        if (d > -1 && d < 30 && (paw.down || late)) stop = d - 0.6 - (1 - skill) * rng() * 0.6;
      }
      for (let d = 0; go && d < 28; d += 1.4) {
        const lim = d >= stop ? 0 : game.limit(r, d) * dare;
        if (r.v * r.v - 2 * game.tune.brake * Math.max(0, d - r.v * lag) > lim * lim) go = false;
      }
      if (go === down) wait = 0;
      else if ((wait += dt) > lag) set(go, send);
    },
  };
}

export default {
  id: 'slot-cars',
  name: 'Bilbanan',
  endWord: 'I MÅL!',
  howTo: `Någon har byggt en bilbana på skrivbordet! Håll in för att gasa och släpp före kurvorna: för fort, och du flyger av. Och akta katten: stanna när tassen ligger på banan. Först i mål efter ${LAPS} varv vinner.`,
  controlsText: 'Håll in för att gasa, släpp för att sakta ner',
  create: (ctx) => new SlotCars(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { grip: [13, 22, 1], slide: [3, 8, 0.5], brake: [17, 30, 1], help: [0, 0.12, 0.01] },
  labGoals: { duration: [30, 65] },
  labChecks: (records) => {
    const all = records.flatMap((r) => r.extra?.crashes || []);
    const home = records.flatMap((r) => r.extra?.laps || []);
    return [
      { name: 'times off the track', value: all.length ? all.reduce((a, b) => a + b, 0) / all.length : null, lo: 0.7, hi: 3, softLo: 0.2, softHi: 5, weight: 1 },
      { name: 'cats / race', value: records.length ? records.reduce((a, r) => a + (r.extra?.cats || 0), 0) / records.length : null, lo: 1.5, hi: 4.5, softLo: 0, softHi: 7, weight: 0.3 },
      { name: 'batted off', value: records.length ? records.reduce((a, r) => a + (r.extra?.bats || 0), 0) / records.length : null, lo: 0.4, hi: 3, softLo: 0, softHi: 6, weight: 0.3 },
      { name: 'reach the flag', value: home.length ? home.filter((x) => x != null).length / home.length : null, lo: 0.6, hi: 1, softLo: 0.3, softHi: 1.01, weight: 0.5 },
    ];
  },
};
