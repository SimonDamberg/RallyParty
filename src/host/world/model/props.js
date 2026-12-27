// Everything that stands on the sets of the minigames and the podium, made the way a model maker
// would: fences of matches, flags of paper, tyres of turned wood, hills of stacked card, and on
// the table round about, the tools it was all made with.
//
// SetKit adds these to the town's builders (craft.js, nye/kit.js), so a set can use both. Things
// that stand on the ground also leave a mark for the shade round their foot (dot, slab), and
// lamps one for the light they throw (see bakeSet in stage.js).
//
// Unless it says otherwise: y is up, a prop stands on y = 0 at (x, z), and faces local +z;
// `face(fx, fz)` is the turn that makes it look towards (fx, fz).
import * as THREE from 'three';
import { TAU, V3, star } from '../nye/kit.js';
import { KIND, stamp } from '../nye/pen.js';
import { STOREY } from '../nye/plan.js';
import { mix, noise, pick, rng, smooth } from '../nye/util.js';
import { BRASS, CARD, CRAFT, ModelKit } from './craft.js';

export const face = (fx, fz) => Math.atan2(fx, fz);
const stamps = new Map();
const once = (key, make) => {
  if (!stamps.has(key)) stamps.set(key, make());
  return stamps.get(key);
};

/** A closed outline round (0, 0) that a pair of scissors might have cut: [[x, z], ...]. */
export function wobble(rx, rz, { n = 28, amp = 0.12, seed = 1, waves = 1.6 } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    const k = 1 + (noise(Math.cos(a) * waves + seed * 7.3, Math.sin(a) * waves + seed * 3.1) - 0.5) * 2 * amp;
    return [Math.cos(a) * rx * k, Math.sin(a) * rz * k];
  });
}
/** The outline of a cloud: humps along the top of a flat base, [[x, y], ...] counter-clockwise. */
function cloudLine(w, h, seed) {
  const R = rng(seed * 31 + 7);
  const humps = [[-0.32, 0.42], [-0.1, 0.72], [0.15, 0.9], [0.36, 0.5]].map(([x, k]) => [x * w, h * k * (0.86 + R() * 0.24), w * (0.17 + R() * 0.05)]);
  const top = (x) => Math.max(0.1 * h, ...humps.map(([cx, hh, r]) => (Math.abs(x - cx) < r ? hh * Math.sqrt(1 - ((x - cx) / r) ** 2) : 0)));
  const out = [[-w / 2, 0], [w / 2, 0]];
  for (let k = 34; k >= 0; k--) {
    const x = (k / 34 - 0.5) * w;
    out.push([x, Math.max(top(x), h * 0.24 * Math.sqrt(Math.max(0, 1 - (x / (w / 2)) ** 2)))]);
  }
  return out;
}

export class SetKit extends ModelKit {
  /** Summer: no snow on anything drawn from here on. */
  summer() {
    this.noSnow = true;
    this.C = { ...this.C, snow: CARD, snowWorn: '#e3d3ae' };
    return this;
  }
  constructor(o) {
    super(o);
    this.stage = o.stage;
  }

  // ==================================================================== marks on the ground
  get grounded() {
    return this.stage && this.p === this.stage.pen;
  }
  /** Something round stands here (where the pen is). */
  dot(r, o = 0.8, x = 0, z = 0) {
    if (!this.grounded) return;
    const v = V3(x, 0, z).applyMatrix4(this.p.m);
    this.stage.dots.push({ x: v.x, z: v.z, r: r * Math.hypot(this.p.m.elements[0], this.p.m.elements[2]), o });
  }
  slab(w, d, o = 0.95, x = 0, z = 0) {
    if (!this.grounded) return;
    const e = this.p.m.elements;
    const s = Math.hypot(e[0], e[2]);
    const v = V3(x, 0, z).applyMatrix4(this.p.m);
    this.stage.dots.push({ x: v.x, z: v.z, w: w * s, d: d * s, ry: Math.atan2(-e[2], e[0]), o });
  }
  shine(x, h, z, { r = 8, power = 1, color = '#ffcf8a' } = {}) {
    if (!this.grounded) return;
    const v = V3(x, h, z).applyMatrix4(this.p.m);
    this.stage.lamps.push({ x: v.x, z: v.z, h, r, power, color });
  }

  // ==================================================================== shapes
  star(color, { R = 1, r = R * 0.44, d = R * 0.22, ...o } = {}) {
    this.p.ink(color, o);
    star(this.p, R, r, d);
  }
  /** A paper crown, as at a party: gold card with five points, a bead on each and a band round the foot. */
  crown({ R = 0.5, h = 0.52, n = 5, color = this.C.gold, bead = this.C.brand } = {}) {
    const p = this.p;
    const gold = { kind: KIND.metal, gloss: 0.8, glow: 0.25 };
    const edge = (u) => h * (0.46 + 0.54 * Math.abs(1 - 2 * ((u * n) % 1)));
    const wall = (r) => (u, v) => {
      const a = u * TAU;
      return [Math.cos(a) * (r + v * 0.06), v * edge(u), Math.sin(a) * (r + v * 0.06)];
    };
    p.ink(color, gold).sheet(n * 6, [0, 1], wall(R), { closed: true });
    p.sheet(n * 6, [0, 1], wall(R - 0.035), { closed: true, flip: true });
    this.turned([[R - 0.03, 0], [R + 0.045, 0], [R + 0.055, 0.05], [R + 0.05, 0.12], [R - 0.02, 0.13]], bead, { seg: 30, gloss: 0.4 });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      this.orb(Math.cos(a) * (R + 0.05), h + 0.03, Math.sin(a) * (R + 0.05), 0.075, bead, { gloss: 0.7, seg: 8 });
    }
  }
  /** A shape cut out of a sheet t thick, lying down with its underside at y: [[x, z], ...]. */
  cut(line, y, t, color, { edge = CARD, kind = KIND.print, edgeKind = 0, gloss = 0, glow = 0, foot = 0.7, uv = null, bottom = false } = {}) {
    const p = this.p;
    const pts = line.map(([x, z]) => new THREE.Vector2(x, z));
    if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    p.ink(color, { kind, gloss, glow });
    let i0 = p.c.n;
    for (const q of pts) {
      if (uv) p.vert(q.x, y + t, q.y, 0, 1, 0, ...uv(q.x, q.y));
      else p.vert(q.x, y + t, q.y, 0, 1, 0);
    }
    for (const [a, b, c] of tris) p.tri(i0 + a, i0 + c, i0 + b);
    if (bottom) {
      i0 = p.c.n;
      for (const q of pts) p.vert(q.x, y, q.y, 0, -1, 0);
      for (const [a, b, c] of tris) p.tri(i0 + a, i0 + b, i0 + c);
    }
    if (t > 0) {
      p.ink(edge, { kind: edgeKind, glow });
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const [a, b] = [pts[i], pts[(i + 1) % n]];
        p.quad([b.x, y, b.y], [a.x, y, a.y], [a.x, y + t, a.y], [b.x, y + t, b.y], null, [foot, foot, 1, 1]);
      }
    }
    return this;
  }
  /** The same standing up, facing +z, centred on z: [[x, y], ...]. */
  upright(line, z, t, color, o = {}) {
    this.p.at(0, 0, z - t / 2, { rx: Math.PI / 2 }, () => this.cut(line.map(([x, y]) => [x, -y]), 0, t, color, { bottom: true, foot: 1, ...o }));
    return this;
  }
  /** A sheet of paper w × h hanging from (0, 0) along +x and down, loose at the far end; both sides. */
  paperFlag(w, h, color, { uv = null, sway = 0.8, nx = 7, tail = false, back = color } = {}) {
    const p = this.p;
    const w0 = p.white;
    for (const s of [1, -1]) {
      p.ink(s > 0 ? color : back, { kind: CRAFT.paper });
      const i0 = p.c.n;
      for (let i = 0; i <= nx; i++)
        for (const v of [0, 1]) {
          const u = i / nx;
          p.gloss = sway * u;
          const y = tail ? -h * (v ? 1 - u * 0.5 : u * 0.5) : -h * v;
          const x = u * w;
          if (uv) p.vert(x, y, 0, 0, 0, s, mix(uv.u0, uv.u1, s > 0 ? u : 1 - u), mix(uv.v1, uv.v0, v));
          else p.vert(x, y, 0, 0, 0, s, w0[0], w0[1]);
        }
      for (let i = 0; i < nx; i++) {
        const a = i0 + i * 2;
        const [b, c, d] = [a + 1, a + 2, a + 3];
        p.tri(a, s > 0 ? b : d, s > 0 ? d : b);
        p.tri(a, s > 0 ? d : c, s > 0 ? c : d);
      }
    }
    return this;
  }
  /** Three points of paper, held at the first two. */
  flap(a, b, c, color, sway = 0.6) {
    const p = this.p;
    const n = V3(...b).sub(V3(...a)).cross(V3(...c).sub(V3(...a))).normalize();
    for (const s of [1, -1]) {
      p.ink(color, { kind: CRAFT.paper });
      const i = p.vert(...a, n.x * s, n.y * s, n.z * s);
      p.vert(...b, n.x * s, n.y * s, n.z * s);
      p.gloss = sway;
      p.vert(...c, n.x * s, n.y * s, n.z * s);
      if (s > 0) p.tri(i, i + 1, i + 2);
      else p.tri(i, i + 2, i + 1);
    }
  }
  /** A painted board lying down, its raw edge showing: w along x, d along z. */
  board(w, d, { x = 0, y = 0, z = 0, ry = 0, t = 0.08, color = this.C.track, edge = this.C.woodLight, along = 'z' } = {}) {
    const p = this.p;
    p.at(x, y, z, ry, () => {
      p.ink(edge, { kind: KIND.wood }).box(w, t, d, { skip: 'du' });
      p.ink(color, { kind: CRAFT.board, gloss: along === 'x' ? 0.7 : 0.2 }).quad([-w / 2, t, d / 2], [w / 2, t, d / 2], [w / 2, t, -d / 2], [-w / 2, t, -d / 2]);
    });
  }
  /** A road painted on board, laid into the snow between strips of beech: from x0 to x1 and z0 to z1. */
  road(x0, x1, z0, z1, { along = 'z', color = this.C.track, y = 0.012, trim = true, lines = 0.45, line = CARD } = {}) {
    this.p.ink(color, { kind: CRAFT.board, gloss: along === 'x' ? 0.7 : 0.2 }).quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
    const [L, m] = along === 'x' ? [x1 - x0, (x0 + x1) / 2] : [z1 - z0, (z0 + z1) / 2];
    for (const s of [0, 1]) {
      const side = s ? 1 : -1;
      const e = along === 'x' ? (s ? z1 : z0) : s ? x1 : x0;
      if (trim) this.p.at(along === 'x' ? m : e, 0, along === 'x' ? e : m, 0, () => this.block(along === 'x' ? L : 0.18, 0.07, along === 'x' ? 0.18 : L, this.C.woodLight, { kind: KIND.wood, bevel: 0.025 }));
      if (lines) {
        const q = e - side * lines;
        if (along === 'x') this.stripe([x0, q], [x1, q], 0.15, y + 0.01, line);
        else this.stripe([q, z0], [q, z1], 0.15, y + 0.01, line);
      }
    }
  }
  /** Squares of black and white across the rectangle. */
  chequers(x0, x1, z0, z1, { size = 0.6, y = 0.024, colors = ['#2a2527', CARD] } = {}) {
    const nx = Math.max(1, Math.round((x1 - x0) / size));
    const nz = Math.max(1, Math.round((z1 - z0) / size));
    const [w, d] = [(x1 - x0) / nx, (z1 - z0) / nz];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const [a, b] = [x0 + i * w, z0 + j * d];
        this.p.ink(colors[(i + j) % 2], { kind: KIND.print }).quad([a, y, b + d], [a + w, y, b + d], [a + w, y, b], [a, y, b]);
      }
  }
  /** A flat stripe of paint at height y, from a to b ([x, z]), w wide. */
  stripe(a, b, w, y, color, o = {}) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / d) * (w / 2);
    const nz = ((b[0] - a[0]) / d) * (w / 2);
    this.p.ink(color, o).quad([a[0] + nx, y, a[1] + nz], [b[0] + nx, y, b[1] + nz], [b[0] - nx, y, b[1] - nz], [a[0] - nx, y, a[1] - nz]);
  }
  /** A painted ring at height y. */
  hoop(r0, r1, y, color, { seg = 72, from = 0, to = TAU, ...o } = {}) {
    this.p.ink(color, o).sheet(seg, [0, 1], (u, v) => {
      const a = from + (to - from) * u;
      const r = v ? r0 : r1;
      return [Math.cos(a) * r, y, -Math.sin(a) * r];
    }, { closed: to - from > 6.28 });
  }

  // ==================================================================== round the track
  /** Painted blocks glued down in a row from a to b ([x, z]): a kerb. */
  blocks(a, b, { w = 0.6, h = 0.15, len = 1.3, colors = this.C.kerb, y = 0, gap = 0.05, seed = 3 } = {}) {
    const R = rng(seed);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / len));
    const ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      this.p.at(mix(a[0], b[0], t), y, mix(a[1], b[1], t), ry + (R() - 0.5) * 0.03, () => this.block(L / n - gap, h * (0.94 + R() * 0.12), w, colors[k % colors.length], { bevel: 0.035, gloss: 0.35, kind: KIND.wood }));
    }
  }
  /** The same round a circle. */
  blockRing(r, { w = 0.7, h = 0.16, n = 48, colors = this.C.kerb, y = 0, gap = 0.05, from = 0, to = TAU } = {}) {
    const p = this.p;
    const prof = [[-w / 2, 0], [-w / 2, h - 0.04], [-w / 2 + 0.05, h], [w / 2 - 0.05, h], [w / 2, h - 0.04], [w / 2, 0]];
    for (let k = 0; k < n; k++) {
      const a0 = from + ((to - from) * k) / n + gap / 2 / r;
      const a1 = from + ((to - from) * (k + 1)) / n - gap / 2 / r;
      const m = Math.max(2, Math.ceil((r * (a1 - a0)) / 0.5));
      const pts = Array.from({ length: m + 1 }, (_, i) => {
        const a = mix(a0, a1, i / m);
        return V3(Math.cos(a) * r, y, -Math.sin(a) * r);
      });
      p.ink(colors[k % colors.length], { gloss: 0.35, kind: KIND.wood }).sweep(pts, prof, { shade: [0.6, 1, 1, 1, 1, 0.6] });
      for (const [i, s] of [[0, -1], [m, 1]]) {
        const a = i ? a1 : a0;
        p.at(pts[i].x, y, pts[i].z, a + (s > 0 ? 0 : Math.PI) + Math.PI / 2 - Math.PI / 2, () => p.at(0, 0, 0, { ry: Math.PI }, () => p.poly([[-w / 2, 0], [w / 2, 0], [w / 2, h - 0.04], [w / 2 - 0.05, h], [-w / 2 + 0.05, h], [-w / 2, h - 0.04]], 0, 0.8)));
      }
    }
  }
  /** A tyre: a turned wooden ring, painted black (or as you like). */
  tyre(x, y, z, { s = 1, color = '#312c2e', rx = 0, ry = 0 } = {}) {
    this.p.at(x, y, z, { rx, ry, s }, () =>
      this.turned([[0.24, 0.05], [0.3, 0], [0.5, 0], [0.58, 0.07], [0.6, 0.16], [0.58, 0.25], [0.5, 0.32], [0.3, 0.32], [0.24, 0.27], [0.22, 0.16], [0.24, 0.05]], color, { seg: 20, gloss: 0.25, crease: 9, shade: (v) => (v < 0.03 ? 0.7 : 1) }));
  }
  /** A stack of them. */
  tyres(x, z, { n = 3, s = 1, colors = ['#312c2e'], seed = 1 } = {}) {
    const R = rng(seed * 17 + Math.round(x * 3 + z * 7));
    this.p.at(x, 0, z, 0, () => this.dot(0.62 * s, 0.9));
    for (let k = 0; k < n; k++) this.tyre(x + (R() - 0.5) * 0.12 * s, k * 0.32 * s, z + (R() - 0.5) * 0.12 * s, { s, color: colors[k % colors.length], ry: R() * 3 });
  }
  /** Turned and painted, on a square foot. */
  cone(x, z, { s = 1, y = 0, color = '#e8662a' } = {}) {
    this.p.at(x, y, z, { s, ry: (x * 13 + z * 7) % 1.5 }, () => {
      this.block(0.62, 0.07, 0.62, color, { gloss: 0.3, bevel: 0.03 });
      this.turned([[0.22, 0.06], [0.165, 0.27]], color, { seg: 14, gloss: 0.4 });
      this.turned([[0.165, 0.27], [0.12, 0.46]], CARD, { seg: 14, gloss: 0.4 });
      this.turned([[0.12, 0.46], [0.06, 0.7], [0.035, 0.73], [0, 0.735]], color, { seg: 14, gloss: 0.4 });
      if (!y) this.dot(0.34, 0.7);
    });
  }
  /** Advertising along the track: printed card on wooden feet, from a to b, facing left of the way it goes. */
  hoarding(a, b, words, { h = 0.95, y = 0.16, len = 5.6, colors = null } = {}) {
    const { p, C } = this;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / len));
    const w = L / n;
    const inks = colors || [[C.brand, CARD], [CARD, C.brand], ['#2e3f5c', '#f4cf83'], ['#e6b04e', '#4a2a22']];
    p.at(a[0], 0, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => {
      for (let k = 0; k < n; k++) {
        const [bg, fg] = inks[k % inks.length];
        const x = (k + 0.5) * w;
        this.block(w - 0.1, h, 0.1, bg, { x, y, bevel: 0 });
        const uv = this.stage.word(words[k % words.length], { bg, fg, line: false });
        const pw = Math.min(w - 0.4, h * 0.84 * uv.aspect);
        p.ink('#ffffff', { glow: 0.06 }).picture(x, y + h / 2, 0.056, pw, pw / uv.aspect, uv);
        p.ink(CARD).box(w - 0.1, 0.05, 0.13, { x, y: y + h - 0.01, skip: 'd' });
        for (const s of [-1, 1]) this.block(0.12, y + 0.22, 0.42, C.wood, { x: x + s * (w / 2 - 0.5), z: 0, kind: KIND.wood });
        this.slab(w - 0.1, 0.24, 0.85, x, 0);
      }
    });
  }
  /** A fence of matches from point to point ([[x, z], ...]). */
  fence(points, { step = 1.35, h = 0.8 } = {}) {
    const { C } = this;
    const R = rng(points.length * 7 + 5);
    const line = points.map(([x, z]) => V3(x, 0, z));
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const n = Math.max(1, Math.round(a.distanceTo(b) / step));
      const ry = Math.atan2(-(b.z - a.z), b.x - a.x);
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const q = a.clone().lerp(b, k / n);
        this.p.at(q.x, 0, q.z, { ry: ry + (R() - 0.5) * 0.2, rz: (R() - 0.5) * 0.07 }, () => {
          this.block(0.1, h, 0.1, C.woodLight, { bevel: 0, kind: KIND.wood });
          this.orb(0, h + 0.03, 0, 0.1, C.brand, { sy: 1.35, seg: 8, gloss: 0.15 });
          this.dot(0.15, 0.5);
        });
      }
      for (const y of [h * 0.36, h * 0.74]) this.rod([a.x, y + (R() - 0.5) * 0.05, a.z + 0.07], [b.x, y + (R() - 0.5) * 0.05, b.z + 0.07], 0.034, C.woodLight, { seg: 4, kind: KIND.wood });
    }
  }
  /** Paper pennants on a string from a to b ([x, y, z]). */
  bunting(a, b, { n = 0, sag = 0.7, colors = null, size = 0.5, poles = false } = {}) {
    const { C, p } = this;
    const cols = colors || [C.brand, CARD, C.gold, '#2f6f86'];
    const [A, B] = [V3(...a), V3(...b)];
    const L = A.distanceTo(B);
    const m = n || Math.round(L / (size * 1.5));
    const at = (t) => A.clone().lerp(B, t).add(V3(0, -sag * 4 * t * (1 - t), 0));
    p.ink('#d9cdb8').tube(Array.from({ length: 15 }, (_, i) => at(i / 14)), 0.02, 3);
    const d = B.clone().sub(A).setY(0).normalize().multiplyScalar(size * 0.46);
    for (let k = 0; k < m; k++) {
      const q = at((k + 0.5) / m);
      this.flap([q.x - d.x, q.y, q.z - d.z], [q.x + d.x, q.y, q.z + d.z], [q.x, q.y - size * 1.05, q.z], cols[k % cols.length], 0.5);
    }
    if (poles) for (const e of [A, B]) this.pole(e.x, e.z, e.y + 0.1);
  }
  /** A dowel standing in a turned foot, with a bead on top. */
  pole(x, z, h, { y = 0, r = 0.06, color = this.C.woodLight, bead = this.C.brand, foot = true } = {}) {
    const p = this.p;
    p.at(x, y, z, 0, () => {
      if (foot) this.turned([[0.26, 0], [0.26, 0.08], [0.14, 0.13]], this.C.woodDark, { seg: 14, kind: KIND.wood });
      p.ink(color, { kind: KIND.wood }).cyl(r, r * 0.92, h, 8, { cap: false });
      if (bead) this.orb(0, h + r, 0, r * 1.9, bead, { gloss: 0.6, seg: 10 });
      if (foot) this.dot(0.32, 0.7);
    });
  }
  /** A paper flag on a dowel. */
  flag(x, z, { color = this.C.brand, h = 3.2, w = 1.5, y = 0, ry = 0, tail = true, uv = null } = {}) {
    this.pole(x, z, h, { y });
    this.p.at(x, y + h - 0.04, z, ry, () => this.p.at(0.06, 0, 0, 0, () => this.paperFlag(w, w * 0.62, color, { tail, uv })));
  }
  /** An arch over the road, with the word (or, without one, gold stars) on both sides and bulbs along the top: w between the posts, y under the sign. */
  gateway(text, { x = 0, z = 0, ry = 0, w = 12, h = 1.3, y = 4.4, bg = this.C.brand, fg = CARD, bulbs = true } = {}) {
    const { p, C } = this;
    p.at(x, 0, z, ry, () => {
      for (const s of [-1, 1]) p.at((s * w) / 2, 0, 0, 0, () => {
        this.turned([[0.62, 0], [0.62, 0.16], [0.44, 0.26], [0.4, 0.5]], C.woodDark, { seg: 18, kind: KIND.wood, gloss: 0.2 });
        for (let k = 0; k < 8; k++) this.turned([[0.29, 0.5 + (k * (y + h - 0.4)) / 8], [0.29, 0.5 + ((k + 1) * (y + h - 0.4)) / 8]], k % 2 ? CARD : bg, { seg: 16, gloss: 0.5 });
        this.turned([[0.29, y + h + 0.1], [0.4, y + h + 0.16], [0.4, y + h + 0.28], [0.16, y + h + 0.36]], C.woodDark, { seg: 16, kind: KIND.wood });
        this.orb(0, y + h + 0.62, 0, 0.32, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 14 });
        this.dot(0.7, 0.85);
      });
      this.block(w + 0.1, h, 0.34, bg, { y, bevel: 0.04, gloss: 0.3, kind: KIND.wood });
      for (const yy of [y - 0.09, y + h - 0.03]) this.block(w + 0.2, 0.12, 0.5, CARD, { y: yy, bevel: 0.03, gloss: 0.3 });
      const uv = text && this.stage.word(text, { bg, fg, line: false, h: 110 });
      const pw = uv ? Math.min(w - 1.4, h * 0.86 * uv.aspect) : 0;
      const stars = uv ? (w / 2 - pw / 2 > 1.1 ? [-1, 1].map((s) => (s * (pw / 2 + w / 2)) / 2) : []) : Array.from({ length: Math.round(w / 2.6) | 1 }, (_, k, m = Math.round(w / 2.6) | 1) => ((k - (m - 1) / 2) / m) * (w - 1));
      for (const r of [0, Math.PI]) p.at(0, 0, 0, r, () => {
        if (uv) p.ink('#ffffff', { glow: 0.2 }).picture(0, y + h / 2, 0.175, pw, pw / uv.aspect, uv);
        for (const sx of stars) p.at(sx, y + h / 2, 0.18, 0, () => this.star(C.gold, { R: h * 0.27, d: 0.06, kind: KIND.metal, gloss: 0.7, glow: 0.1 }));
      });
      if (bulbs) for (let k = 0; k < Math.round(w / 0.62); k++) {
        this.bulb((k + 0.5) * (w / Math.round(w / 0.62)) - w / 2, y + h + 0.17, 0, 0.085);
        if (k % 4 === 1) this.shine((k + 0.5) * (w / Math.round(w / 0.62)) - w / 2, y, 0, { r: 7, power: 0.28 });
      }
    });
  }
  /** A sign with a word on it between two dowels, facing +z. */
  banner(text, { x = 0, z = 0, ry = 0, w = 6, h = 1.1, y = 3, bg, fg, serif = false, legs = true } = {}) {
    const { p, C } = this;
    p.at(x, 0, z, ry, () => {
      const uv = this.stage.word(text, { bg, fg, serif, h: 96 });
      this.block(w, h, 0.12, bg || C.brand, { y, bevel: 0.03 });
      p.ink(CARD).box(w + 0.1, 0.07, 0.16, { y: y + h - 0.02 }).box(w + 0.1, 0.07, 0.16, { y: y - 0.05 });
      const pw = Math.min(w - 0.2, h * 0.92 * uv.aspect);
      for (const r of [0, Math.PI]) p.at(0, 0, 0, r, () => p.ink('#ffffff', { glow: 0.16 }).picture(0, y + h / 2, 0.066, pw, pw / uv.aspect, uv));
      if (legs) for (const s of [-1, 1]) this.pole(s * (w / 2 + 0.12), 0, y + h + 0.2, { r: 0.1, bead: C.gold });
    });
  }

  // ==================================================================== people and shelter
  /** A group of peg dolls round (x, z), looking towards (fx, fz). wave: how many hold up a star. */
  crowd(x, z, { n = 6, spread = 2, fx = 0, fz = 1, y = 0, wave = 0.3, lod = 2, seed = 0, s = 1 } = {}) {
    const R = rng(Math.round(x * 13 + z * 29) + seed * 101 + 500);
    const at = [];
    for (let k = 0; k < n * 14 && at.length < n; k++) {
      const a = R() * TAU;
      const r = Math.sqrt(R()) * spread;
      const q = [x + Math.cos(a) * r, z + Math.sin(a) * r];
      if (at.some((o) => (o[0] - q[0]) ** 2 + (o[1] - q[1]) ** 2 < 0.44 * s * s)) continue;
      at.push(q);
      this.person({ x: q[0], y, z: q[1], ry: face(fx, fz) + (R() - 0.5) * 0.7, s: s * (0.9 + R() * 0.2), hue: Math.floor(R() * 97), wave: R() < wave, lod });
      this.p.at(q[0], 0, q[1], 0, () => this.dot(0.32 * s, 0.75));
    }
  }
  /** A timber grandstand full of peg dolls, len along x, looking towards +z. */
  grandstand(x, z, ry, len = 14) {
    this.p.at(x, 0, z, ry + Math.PI, () => {
      this.stand({ x: 0, z: 0, len, rot: 0 });
      this.slab(len + 0.4, 5.8, 0.95, 0, 2.3);
    });
  }
  /** A market stall, lit. */
  booth(x, z, ry, k = 0) {
    this.p.at(x, 0, z, ry, () => {
      this.stall({ x: 0, z: 0, ry: 0, k });
      this.slab(3, 2.1);
      this.shine(0, 1.7, 1.9, { r: 5, power: 0.6 });
    });
  }
  /** A striped paper awning on four dowels. */
  tent(x, z, ry, { w = 4, d = 3, h = 2.1, colors = [this.C.brand, CARD] } = {}) {
    const { p, C } = this;
    p.at(x, 0, z, ry, () => {
      for (const a of [-1, 1]) for (const b of [-1, 1]) p.at((a * w) / 2, 0, (b * d) / 2, 0, () => {
        p.ink(C.woodLight, { kind: KIND.wood }).cyl(0.06, 0.06, h, 7, { cap: false });
        this.dot(0.2, 0.6);
      });
      const apex = h + 1.05;
      const n = Math.max(4, Math.round(w / 0.62)) | 1;
      const m = Math.max(4, Math.round(d / 0.62)) | 1;
      for (let s = 0; s < 4; s++) {
        const [len, out, k] = s % 2 ? [d, w / 2, m] : [w, d / 2, n];
        p.at(0, 0, 0, (s * Math.PI) / 2, () => {
          const L = len + 0.3;
          const o = out + 0.15;
          for (let i = 0; i < k; i++) {
            const [a, b] = [(i / k - 0.5) * L, ((i + 1) / k - 0.5) * L];
            p.ink(colors[i % 2]);
            p.tri3([a, h, o], [b, h, o], [0, apex, 0]);
            p.tri3([b, h - 0.02, o], [a, h - 0.02, o], [0, apex - 0.03, 0], [0.55, 0.55, 0.55]);
          }
          this.scallops(L, o, h, colors);
        });
      }
      this.orb(0, apex + 0.06, 0, 0.12, C.gold, { gloss: 0.7, kind: KIND.metal });
      this.slab(w, d, 0.42);
    });
  }
  /** A lamp post with its pool of light. */
  lamp(x, z, h = 3.4, power = 0.8) {
    this.p.at(x, 0, z, 0, () => {
      this.lampPost(0, 0, 0, h);
      this.dot(0.32, 0.7);
      this.shine(0, h, 0, { r: 8.5, power });
    });
  }
  /** Fairy lights between two points, poles where asked for. */
  lights(a, b, { sag = 0.8, pole = '' } = {}) {
    this.string({ a: V3(...a), b: V3(...b), sag, pole });
  }

  // ==================================================================== houses
  /** One house of printed card. */
  cottage(x, z, ry, { w = 5, d = 4.2, floors = 2, hue = 0, seed = 1, shop = null, roof = 'gable', detail = 2, joinL = false, joinR = false, dormers = 0, chimney = true, y = 0 } = {}) {
    this.p.at(x, y, z, ry, () => {
      const rise = roof === 'front' ? w * 0.5 : d * 0.46 + 0.2;
      this.house({ x: 0, y: 0, z: 0, ry: 0, w: w - 0.04, d, floors, h: 0.45 + floors * STOREY, deep: 0, hue, seed, shop, roof, rise, detail, joinL, joinR, dormers, chimney });
      this.slab(w, d, 1);
      if (detail > 1) this.shine(0, 1.8, d / 2 + 0.8, { r: 5.5, power: shop ? 0.5 : 0.22 });
    });
  }
  /** Houses wall to wall from a to b ([x, z]), fronts to the left of the way it goes. */
  street(a, b, { seed = 1, floors = [2, 3], depth = 4.2, shops = 0, detail = 2, widths = [4.2, 5, 5.8], gap = 0, roofs = ['gable', 'gable', 'mansard', 'front'] } = {}) {
    const R = rng(seed * 97 + 13);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    const list = [];
    for (let s = 0; s < L - 2.4; ) {
      let w = pick(R, widths);
      if (s + w > L - 3) w = L - s;
      list.push([s + w / 2, Math.min(w, 7)]);
      s += w + gap;
    }
    const names = ['BAGERI', 'BÖCKER', 'KAFFE', 'LEKSAKER', 'GARN', 'BLOMMOR', 'URMAKARE', 'CYKLAR'];
    this.p.at(a[0], 0, a[1], ry, () =>
      list.forEach(([s, w], i) =>
        this.cottage(s, -depth / 2, 0, {
          w: w - 0.02, d: depth, floors: floors[0] + Math.floor(R() * (floors[1] - floors[0] + 1)), hue: Math.floor(R() * 40), seed: Math.floor(R() * 1e5), detail,
          roof: pick(R, w > 5.4 ? roofs.filter((r) => r !== 'front') : roofs), joinL: !gap && i > 0, joinR: !gap && i < list.length - 1,
          shop: detail > 1 && R() < shops ? names[(seed + i) % names.length] : null, dormers: R() < 0.4 ? 1 : 0, chimney: R() < 0.8,
        })));
  }

  // ==================================================================== plants, stones, hills, clouds
  /** A bottle-brush tree. */
  brush(x, z, s = 1, { y = 0, lod = 2, k = Math.abs(Math.round(x * 7 + z * 3)) % 3 } = {}) {
    const g = once(`fir${k}|${lod}`, () => this.fir(k, lod));
    this.p.at(x, y, z, { s, ry: (x * 1.7 + z * 2.3) % 6.28 }, () => {
      this.p.paste(g);
      this.dot(0.95, 0.85);
    });
  }
  /** A wood of them: n trees in the rectangle where free(x, z) says so, thinning out nowhere. */
  forest([x0, x1, z0, z1], n, { free = () => true, s = [0.8, 1.5], gap = 1.5, seed = 1, lod = 2, y = null } = {}) {
    const R = rng(seed * 71 + 3);
    const at = [];
    for (let k = 0; k < n * 20 && at.length < n; k++) {
      const [x, z] = [mix(x0, x1, R()), mix(z0, z1, R())];
      const size = mix(s[0], s[1], R() ** 1.5);
      if (!free(x, z) || at.some((o) => Math.hypot(o[0] - x, o[1] - z) < gap * 0.5 * (o[2] + size) * 1.1)) continue;
      at.push([x, z, size]);
      this.brush(x, z, size, { lod: typeof lod === 'function' ? lod(x, z) : lod, k: at.length % 3, y: y ? y(x, z) : 0 });
    }
    return at;
  }
  /** A bare tree of twigs, with fairy lights in it if you like. */
  twigs(x, z, s = 1, { fairy = true, k = Math.abs(Math.round(x * 5 + z * 11)) % 3, y = 0 } = {}) {
    const g = once(`tree${k}|${fairy}`, () => this.tree(k, fairy));
    this.p.at(x, y, z, { s, ry: (x + z * 3) % 6.28 }, () => {
      this.p.paste(g);
      this.dot(0.45, 0.7);
      if (fairy) this.shine(0, 2.6, 0, { r: 5, power: 0.3 });
    });
  }
  /** A stone of papier-mâché. */
  rock(x, z, { s = 1, y = 0, color = '#8f8a86', seed = 1, snow = true, flat = 0.72 } = {}) {
    const { p, C } = this;
    const k = seed + x * 3.1 + z * 1.7;
    p.at(x, y, z, { s, ry: k % 6 }, () => {
      const lump = (r) => (u, v) => {
        const [a, b] = [u * TAU, (v - 0.32) * Math.PI * 0.74];
        const d = [Math.cos(a) * Math.cos(b), Math.sin(b), -Math.sin(a) * Math.cos(b)];
        const n = noise(d[0] * 1.4 + k, d[2] * 1.4 + d[1] * 1.9 + k * 2);
        const q = r * (0.76 + 0.46 * n);
        return [d[0] * q, d[1] * q * flat, d[2] * q * 0.88];
      };
      p.ink(color, { kind: CRAFT.mache }).sheet(11, 8, lump(1), { closed: true, shade: (u, v) => 0.55 + 0.45 * smooth(0, 0.45, v) });
      if (snow) p.ink(C.snow, { kind: KIND.snow }).sheet(11, [0.72, 0.76, 0.86, 1], (u, v) => lump(v > 0.73 ? 1.07 : 1)(u, v), { closed: true });
      this.dot(1, 0.9);
    });
  }
  /** The volcano every school has built once: papier-mâché, with paint running down from the top. */
  volcano(x, z, { y = 0, r = 4, h = 5.5, seed = 1, color = '#5a4744', hot = ['#d8431f', '#ffab35'] } = {}) {
    const { p } = this;
    p.at(x, y, z, 0, () => {
      const R = (a, v) => {
        const n = noise(Math.cos(a) * 1.8 + seed * 9, Math.sin(a) * 1.8 + v * 2.6 + seed * 4);
        return r * mix(1, 0.24, v ** 0.62) * (0.82 + 0.36 * n * (1 - v * 0.5));
      };
      const at = (a, v, out = 0) => {
        const q = R(a, v) + out;
        return [Math.cos(a) * q, h * v + (v > 0.99 ? 0.25 * noise(Math.cos(a) * 2 + seed, Math.sin(a) * 2) : 0), -Math.sin(a) * q];
      };
      p.ink(color, { kind: CRAFT.mache }).sheet(30, [0, 0.12, 0.25, 0.4, 0.56, 0.72, 0.86, 1], (u, v) => at(u * TAU, v), { closed: true, shade: (u, v) => 0.6 + 0.4 * smooth(0, 0.3, v) });
      // the crater, and the paint that ran over
      p.ink(hot[1], { glow: 0.6, gloss: 0.6 }).disc(R(0, 1) * 1.02, 20, { y: h - 0.12 });
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + 0.5 * noise(k * 3.3, seed);
        const end = 0.36 + 0.42 * noise(k * 1.7 + seed, 2.2);
        const w = 0.16 + 0.12 * noise(k * 2.9, seed + 5);
        p.ink(hot[k % 2], { glow: 0.45, gloss: 0.55 }).sheet([-1, -0.6, 0, 0.6, 1], [0, 0.12, 0.35, 0.6, 0.8, 1], (u, v) => {
          const vv = mix(end, 1.01, v);
          const half = w * (v < 0.15 ? 1.15 : 0.72 + 0.4 * v);
          return at(a + u * half * Math.sqrt(Math.min(1, v * 5 + 0.02)), vv, 0.13 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.02);
        });
      }
      this.dot(r * 0.95, 0.95);
    });
  }
  /** A heap of wadding: a soft drift of snow rx × rz, h high. */
  drift(x, z, { rx = 2, rz = 1.2, h = 0.5, ry = 0, seed = 1, y = 0, color = this.C.snow } = {}) {
    const { p } = this;
    p.at(x, y, z, ry, () => {
      const at = (u, v) => {
        const a = u * TAU;
        const k = 1 + (noise(Math.cos(a) * 1.3 + seed * 5, Math.sin(a) * 1.3 + seed * 3) - 0.5) * 0.5;
        const r = 1 - v;
        return [Math.cos(a) * rx * r * k, h * (1 - r * r) ** 1.4 * (0.9 + 0.3 * noise(Math.cos(a) * r * 2 + seed, Math.sin(a) * r * 2)) - 0.02, -Math.sin(a) * rz * r * k];
      };
      p.ink(color, { kind: KIND.snow }).sheet(22, [0, 0.14, 0.32, 0.55, 0.8, 1], at, { closed: true });
    });
  }
  /**
   * A hill of card, layer on layer like the lines on a map, each one's cut edge showing. colors:
   * from the foot to the top; edge: the colour of the cuts (or a lighter shade of each layer's own).
   */
  layers(x, z, { rx = 6, rz = 5, h = 3, n = 9, colors = ['#7f9f8e', '#b3c5bb', this.C.snow, this.C.snow], edge = null, edgeKind = 0, seed = 1, y = 0, power = 0.62, amp = 0.16, lean = [0, 0], seg = 34, shade = true } = {}) {
    const { p } = this;
    const cs = colors.map((c) => new THREE.Color(c));
    const t = h / n;
    p.at(x, y, z, 0, () => {
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const r = Math.pow(1 - k, power);
        const q = Math.min(0.999, k + 0.5 / n) * (cs.length - 1);
        const c = cs[Math.floor(q)].clone().lerp(cs[Math.floor(q) + 1] || cs.at(-1), smooth(0.3, 0.7, q % 1));
        const line = wobble(rx * r, rz * r, { n: Math.max(12, Math.round(seg * (0.5 + 0.5 * r))), amp: amp * (0.7 + 0.5 * k), seed: seed + k * 0.16, waves: 1.7 }).map(([a, b]) => [a + lean[0] * k, b + lean[1] * k]);
        const rim = edge || c.clone().lerp(new THREE.Color(CARD), 0.3).toArray();
        p.at(0, 0, 0, 0, () => this.cut(line, i * t, t, c.toArray(), { edge: rim, edgeKind, foot: 0.7 }));
      }
      if (shade) this.dot(Math.min(rx, rz) * 0.96, 1);
    });
  }
  /**
   * A step in the land: sheets of card h high from x0 to x1, stacked from y up, their cut edges
   * facing +z along z (each a little further back), going back to zb.
   */
  terrace(x0, x1, z, zb, y, h, { n = 4, seed = 1, amp = 0.8, step = 0.35, color = '#c9b79c', edge = '#efdfc4', top = this.C.snow, topKind = KIND.snow } = {}) {
    const m = Math.max(4, Math.round((x1 - x0) / 1.7));
    for (let i = 0; i < n; i++) {
      const front = Array.from({ length: m + 1 }, (_, k) => {
        const x = mix(x0, x1, k / m);
        return [x, z - i * step + (noise(x * 0.17 + seed * 3.7, seed * 1.9 + i * 0.13) - 0.5) * 2 * amp];
      });
      this.cut([...front, [x1, zb], [x0, zb]], y + (i * h) / n, h / n, i === n - 1 ? top : color, { edge, kind: i === n - 1 ? topKind : KIND.print, foot: 0.62 });
    }
    if (!y) this.slab(x1 - x0, z - zb, 1, (x0 + x1) / 2, (z + zb) / 2);
  }
  /** The mouth of a tunnel, w wide and h high, for a road that comes out towards +z. */
  portal(x, z, { w = 9, h = 4.4, ry = 0, deep = 2, color = this.C.stone, trim = this.C.stoneLight } = {}) {
    const { p, C } = this;
    p.at(x, 0, z, ry, () => {
      const bow = (r, k) => Array.from({ length: 15 }, (_, i) => {
        const a = (i / 14) * Math.PI;
        return [Math.cos(a) * r, h * 0.45 + Math.sin(a) * h * k];
      });
      const [X, Y] = [w / 2 + 1.5, h + 1.1];
      this.upright([[X, 0], [X, Y], [-X, Y], [-X, 0], [-w / 2, 0], ...bow(w / 2, 0.55).reverse(), [w / 2, 0]], 0, 0.5, color, { kind: KIND.stone, edge: trim });
      this.upright([[w / 2 + 0.55, 0], ...bow(w / 2 + 0.55, 0.65), [-w / 2 - 0.55, 0], [-w / 2, 0], ...bow(w / 2, 0.55).reverse(), [w / 2, 0]], 0.32, 0.2, trim, { edge: CARD });
      p.ink('#171012').picture(0, Y / 2, -deep, X * 2, Y, null);
      p.ink('#2a1f1e').quad([-w / 2, 0, -deep], [-w / 2, 0, 0], [-w / 2, h, 0], [-w / 2, h, -deep]).quad([w / 2, 0, 0], [w / 2, 0, -deep], [w / 2, h, -deep], [w / 2, h, 0]);
      this.block(X * 2 + 0.4, 0.34, 0.9, trim, { y: Y, bevel: 0.05 });
      this.snowOn(X * 2 + 0.4, 0.9, 0.2, { y: Y + 0.34 });
      this.orb(0, h + 0.55, 0.42, 0.3, C.gold, { kind: KIND.metal, gloss: 0.7, sz: 0.5 });
      this.slab(X * 2, 1, 0.9);
    });
  }
  /** A little church of card, its tower at the left end, front towards +z. */
  chapel(x, z, { y = 0, ry = 0, s = 1, wall = '#f6ecd6', roof = this.C.roofs[0] } = {}) {
    const { p, C } = this;
    p.at(x, y, z, { ry, s }, () => {
      this.wall(8, 3.6, 4.4, wall, { x: 1.4 });
      p.at(1.4, 3.6, 0, 0, () => this.roof(8, 2.2, 2.7, { color: roof, wall, seed: 5 }));
      for (let k = 0; k < 4; k++) this.window(-1.3 + k * 1.8, 1.9, 2.2, 0.8, 1.7, this.winPic(rng(k + 3), 1)[0], { glow: 1 });
      this.wall(3, 8.2, 3, wall, { x: -4 });
      for (const f of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) p.at(-4, 0, 0, f, () => {
        p.ink('#ffffff', { glow: 0.8 }).at(0, 6.7, 1.53, 0, (q) => q.disc(0.85, 26, { up: false, uv: this.atlas.get('clock') }));
        this.window(0, 4.2, 1.5, 0.62, 1.2, this.winPic(rng(8), 1)[0], { glow: 0.9 });
      });
      this.block(3.4, 0.24, 3.4, C.trim, { x: -4, y: 8.2 });
      p.at(-4, 8.44, 0, Math.PI / 4, () => {
        this.turned([[2.3, 0], [1.5, 1.2], [0.7, 3.4], [0.05, 6.2]], C.copper, { seg: 4, crease: 0.1 });
        p.ink(C.snow, { kind: KIND.snow }).lathe([[2.2, 0.3], [1.42, 1.5], [1.0, 2.6]], 4, { crease: 0.1 });
      });
      p.at(-4, 14.9, 0, 0, () => this.star(C.gold, { R: 0.55, d: 0.14, kind: KIND.metal, gloss: 0.8, glow: 0.2 }));
      this.slab(11, 4.6, 1, 0, 0);
    });
  }
  /** A toy railway along x from x0 to x1: rails of beech on sleepers. */
  rails(x0, x1, z, { y = 0, gauge = 1.5 } = {}) {
    const { C } = this;
    const n = Math.round((x1 - x0) / 0.95);
    const R = rng(n + Math.round(z * 7));
    for (let k = 0; k < n; k++) this.p.at(mix(x0, x1, (k + 0.5) / n), y, z, (R() - 0.5) * 0.07, () => this.block(0.42, 0.14, gauge + 0.95, C.woodDark, { bevel: 0.03, kind: KIND.wood }));
    for (const s of [-1, 1]) this.block(x1 - x0, 0.17, 0.17, C.woodLight, { x: (x0 + x1) / 2, y: y + 0.13, z: z + (s * gauge) / 2, bevel: 0.03, kind: KIND.wood, gloss: 0.3 });
    if (!y) this.slab(x1 - x0, gauge + 0.9, 0.5, (x0 + x1) / 2, z);
  }
  /**
   * One piece of a wooden train, 5 long and facing +x, its wheels on y = 0:
   * 'engine', 'logs', 'gifts', 'people' or 'tank'.
   */
  wagon(kind, { color = this.C.brand, gauge = 1.5, hue = 3 } = {}) {
    const { p, C } = this;
    const wood = { kind: KIND.wood, gloss: 0.3 };
    const wheel = (x, r) => {
      for (const s of [-1, 1]) p.at(x, r, (s * gauge) / 2, { rx: Math.PI / 2 }, () => {
        this.turned([[0, -0.1], [r, -0.1], [r * 1.02, 0], [r, 0.1], [0, 0.1]], C.woodLight, { seg: 20, ...wood });
        for (const q of [-1, 1]) p.at(0, 0, 0, { rx: q > 0 ? 0 : Math.PI }, () => this.turned([[r * 0.3, 0.1], [r * 0.3, 0.14], [0, 0.17]], BRASS, { seg: 10, kind: KIND.metal, gloss: 0.7 }));
      });
    };
    this.block(4.5, 0.36, 1.7, C.wood, { y: 0.5, bevel: 0.06, ...wood });
    this.orb(2.5, 0.68, 0, 0.17, '#4a4442', { kind: KIND.metal, gloss: 0.6, seg: 10 });
    for (const x of [-1.5, 1.5]) wheel(x, 0.45);
    if (kind === 'engine') {
      wheel(0, 0.45);
      p.at(0, 1.62, 0, { rz: -Math.PI / 2 }, () => {
        this.turned([[0, -0.6], [0.72, -0.6], [0.72, 1.85], [0.78, 1.9], [0.78, 2.0], [0.6, 2.12], [0, 2.18]], color, { seg: 24, gloss: 0.7, crease: 0.6 });
        for (const y of [-0.1, 0.8, 1.6]) this.turned([[0.735, y], [0.745, y + 0.03], [0.745, y + 0.13], [0.735, y + 0.16]], BRASS, { seg: 24, kind: KIND.metal, gloss: 0.75 });
      });
      this.block(1.9, 2.1, 1.75, color, { x: -1.35, y: 0.85, bevel: 0.08, gloss: 0.6 });
      for (const s of [-1, 1]) {
        p.ink('#ffe7a6', { glow: 0.7 }).at(-1.35, 2.2, s * 0.885, s > 0 ? 0 : Math.PI, (q) => q.picture(0, 0, 0, 1, 0.8, null));
        p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).at(-1.35, 0, s * 0.89, 0, (q) => q.box(1.16, 0.07, 0.04, { y: 1.74 }).box(1.16, 0.07, 0.04, { y: 2.6 }));
      }
      this.block(2.3, 0.16, 2.05, '#3a3436', { x: -1.35, y: 2.95, bevel: 0.06, gloss: 0.4 });
      this.snowOn(2.2, 1.9, 0.14, { x: -1.35, y: 3.11 });
      p.at(1.3, 0, 0, 0, () => this.turned([[0.2, 2.2], [0.2, 2.9], [0.38, 3.25], [0.4, 3.4], [0.28, 3.4]], '#3a3436', { seg: 16, gloss: 0.4 }));
      this.turned([[0.3, 2.25], [0.3, 2.42], [0.2, 2.55], [0, 2.6]], BRASS, { seg: 16, kind: KIND.metal, gloss: 0.75 });
      p.at(2.16, 1.62, 0, { rz: -Math.PI / 2 }, () => this.turned([[0.3, 0], [0.32, 0.14], [0, 0.18]], '#fff1cf', { seg: 16, glow: 0.8 }));
      this.block(0.3, 0.3, 1.9, C.brand, { x: 2.3, y: 0.5, bevel: 0.04, gloss: 0.4 });
    } else if (kind === 'logs') {
      for (const [y, z] of [[1.12, -0.52], [1.12, 0], [1.12, 0.52], [1.56, -0.27], [1.56, 0.27], [2.0, 0]]) p.at(0, y, z, { rz: Math.PI / 2 }, () => this.turned([[0, -1.95], [0.26, -1.95], [0.27, 1.95], [0, 1.95]], C.bark, { seg: 12, kind: CRAFT.mache, crease: 0.4 }));
      for (const s of [-1, 1]) for (const [y, z] of [[1.12, -0.52], [1.12, 0], [1.12, 0.52], [1.56, -0.27], [1.56, 0.27], [2.0, 0]]) p.ink(C.woodLight, { kind: KIND.wood }).at(s * 1.96, y, z, { ry: (s * Math.PI) / 2 }, (q) => q.disc(0.24, 12, { up: false }));
      for (const x of [-1.6, 1.6]) for (const s of [-1, 1]) this.rod([x, 0.8, s * 0.82], [x, 2, s * 0.82], 0.06, color, { seg: 6 });
    } else if (kind === 'gifts') {
      this.block(4.2, 0.7, 1.6, color, { y: 0.86, bevel: 0.05, gloss: 0.5 });
      [[-1.3, 0.1, 1.1, 1.1, '#2f6f86', C.gold], [0, -0.15, 1.2, 0.8, CARD, C.brand], [1.25, 0.1, 1, 1.3, '#4f9a6a', CARD]].forEach(([x, z, w, h, c, r], i) => p.at(x, 1.5, z, 0.12 * (i - 1), () => {
        this.block(w, h, 1.05, c, { bevel: 0.03 });
        p.ink(r, { gloss: 0.5 }).box(0.17, h + 0.02, 1.08).box(w + 0.03, h + 0.02, 0.17);
        for (const s of [-1, 1]) this.orb(s * 0.17, h + 0.1, 0, 0.16, r, { sy: 0.7, gloss: 0.5, seg: 10 });
      }));
    } else if (kind === 'people') {
      this.block(4.2, 0.75, 1.65, color, { y: 0.86, bevel: 0.05, gloss: 0.6 });
      p.ink(CARD, { gloss: 0.4 }).box(4.22, 0.14, 1.67, { y: 1.3 });
      for (let k = 0; k < 4; k++) this.person({ x: -1.5 + k, y: 1.2, z: k % 2 ? 0.25 : -0.25, ry: Math.sin(k * 3) * 0.6 + 0.3, s: 1.05, hue: hue * 7 + k * 13, wave: k % 2 === 0 });
      for (const x of [-2, 2]) for (const s of [-1, 1]) this.rod([x, 1.5, s * 0.72], [x, 3, s * 0.72], 0.06, C.woodLight, { seg: 6, kind: KIND.wood });
      this.block(4.5, 0.14, 1.95, CARD, { y: 2.98, bevel: 0.05, gloss: 0.3 });
      this.snowOn(4.4, 1.85, 0.14, { y: 3.12 });
    } else if (kind === 'tank') {
      p.at(0, 1.7, 0, { rz: Math.PI / 2 }, () => this.turned([[0, -2], [0.6, -1.95], [0.8, -1.75], [0.8, 1.75], [0.6, 1.95], [0, 2]], color, { seg: 24, gloss: 0.7, crease: 0.9 }));
      for (const x of [-1.2, 1.2]) p.at(x, 1.7, 0, { rz: Math.PI / 2 }, () => this.turned([[0.81, -0.1], [0.83, 0], [0.81, 0.1]], CARD, { seg: 24, crease: 9 }));
      this.turned([[0.36, 2.4], [0.36, 2.66], [0.2, 2.74], [0, 2.74]], BRASS, { seg: 16, kind: KIND.metal, gloss: 0.7 });
    }
  }
  /** A boat folded from a sheet of paper, 4 long, its bow towards +x. */
  paperBoat({ x = 0, y = 0, z = 0, ry = 0, s = 1, color = '#f4efe4', band = null } = {}) {
    const { p } = this;
    p.at(x, y, z, { ry, s }, () => {
      const [A, B, C, D] = [[-2.1, 1.05, 0], [-1.15, -0.1, 0], [1.15, -0.1, 0], [2.1, 1.05, 0]];
      for (const q of [1, -1]) {
        const tri = (a, b, c, shade) => (q > 0 ? p.tri3(a, b, c, shade) : p.tri3(a, c, b, shade));
        const m = [0, 0.74, 0.82 * q];
        p.ink(color, { kind: CRAFT.paper });
        tri(A, B, m, [0.92, 0.7, 1]);
        tri(B, C, m, [0.72, 0.72, 1]);
        tri(C, D, m, [0.7, 0.92, 1]);
        if (band) {
          p.ink(band, { kind: CRAFT.paper });
          const up = (a, k) => [a[0] + (m[0] - a[0]) * k, a[1] + (m[1] - a[1]) * k + 0.004, a[2] + (m[2] - a[2]) * k + 0.012 * q];
          tri(up(A, 0.02), up(A, 0.3), up(m, 0), null);
          tri(up(D, 0.3), up(D, 0.02), up(m, 0), null);
        }
        // the sail in the middle, and the inside
        p.ink(color, { kind: CRAFT.paper });
        tri([-1.02, 0.66, 0], [0, 0.62, 0.36 * q], [0, 2.1, 0], [0.8, 0.75, 1]);
        tri([0, 0.62, 0.36 * q], [1.02, 0.66, 0], [0, 2.1, 0], [0.75, 0.88, 1]);
        p.shade = 0.62;
        tri(A, m, [0, 0.4, 0], [1, 0.8, 0.5]);
        tri(m, D, [0, 0.4, 0], [0.8, 1, 0.5]);
        p.shade = 1;
      }
    });
  }
  /** A cloud cut from card, facing +z. */
  paperCloud(x, y, z, { w = 6, h = 2.4, ry = 0, seed = 1, color = '#e9eef4', thread = 0 } = {}) {
    this.p.at(x, y, z, ry, () => {
      this.upright(cloudLine(w, h, seed), 0, 0.12, color, { edge: '#ffffff' });
      this.upright(cloudLine(w * 0.7, h * 0.66, seed + 4).map(([a, b]) => [a + w * 0.1, b + h * 0.05]), 0.32, 0.1, '#fbfcfd', { edge: '#ffffff' });
      if (thread) for (const s of [-0.25, 0.25]) this.rod([s * w, h * 0.5, 0], [s * w, h * 0.5 + thread, 0], 0.016, '#d9cdb8', { seg: 3 });
    });
  }
  /** A puff of cotton wool. */
  wool(x, y, z, s = 1, { seed = 1, color = '#f4f1ea', n = 6 } = {}) {
    const R = rng(seed * 13 + 1);
    this.p.at(x, y, z, { s }, () => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU;
        const r = k ? 0.62 : 0;
        this.orb(Math.cos(a) * r * 1.25, (R() - 0.4) * 0.34, Math.sin(a) * r * 0.7, 0.5 + R() * 0.26, color, { kind: KIND.snow, seg: 11 });
      }
    });
  }

  // ==================================================================== the table round about
  /** A pencil lying down along x, its point towards +x. */
  pencil(x, y, z, ry, { color = this.C.brand, len = 9, r = 0.33 } = {}) {
    const { p, C } = this;
    const X = [-len / 2, len / 2 - 1.5];
    p.at(x, y + r * 0.87, z, { ry }, () => p.at(0, 0, 0, { rz: -Math.PI / 2 }, () => {
      p.ink(color, { gloss: 0.62 }).lathe([[r, X[0] + 0.95], [r, X[1]]], 6, { crease: 0 });
      this.turned([[r * 0.98, X[1]], [r * 0.24, X[1] + 1.1]], C.woodLight, { seg: 12, kind: KIND.wood });
      this.turned([[r * 0.24, X[1] + 1.1], [0, X[1] + 1.5]], '#3a3436', { seg: 8, gloss: 0.4 });
      this.turned([[r * 0.98, X[0] + 0.45], [r * 1.04, X[0] + 0.55], [r * 0.98, X[0] + 0.7], [r * 1.04, X[0] + 0.85], [r, X[0] + 0.98]], BRASS, { seg: 14, kind: KIND.metal, gloss: 0.7 });
      this.turned([[0, X[0]], [r * 0.8, X[0]], [r * 0.95, X[0] + 0.12], [r * 0.95, X[0] + 0.46]], '#d98a86', { seg: 14 });
    }));
  }
  /** A brush lying along x, its hair (dipped in color) towards +x. */
  paintbrush(x, y, z, ry, { color = '#2f6f86', len = 9.5 } = {}) {
    const { p, C } = this;
    p.at(x, y + 0.3, z, { ry }, () => p.at(0, 0, 0, { rz: -Math.PI / 2 - 0.02 }, () => {
      const a = -len / 2;
      this.turned([[0, a], [0.09, a + 0.05], [0.14, a + 1], [0.27, a + len * 0.52], [0.2, a + len * 0.68]], C.brand, { seg: 12, gloss: 0.7, crease: 9 });
      this.turned([[0.21, a + len * 0.67], [0.25, a + len * 0.7], [0.23, a + len * 0.73], [0.27, a + len * 0.82]], BRASS, { seg: 14, kind: KIND.metal, gloss: 0.75 });
      this.turned([[0.26, a + len * 0.82], [0.3, a + len * 0.87], [0.24, a + len * 0.92]], '#6b4a33', { seg: 12, crease: 9 });
      this.turned([[0.24, a + len * 0.92], [0.13, a + len * 0.97], [0, a + len]], color, { seg: 12, gloss: 0.6, crease: 9 });
    }));
  }
  /** A pot of paint, its lid off (lying beside it) or on. */
  paintPot(x, y, z, color, { s = 1, lid = 'off', ry = 0 } = {}) {
    const { p } = this;
    p.at(x, y, z, { ry, s }, () => {
      this.turned([[1.0, 0], [1.06, 0.06], [1.06, 1.5], [1.0, 1.58], [1.08, 1.62], [1.08, 1.72], [0.98, 1.74]], '#cfd2d3', { seg: 26, kind: KIND.metal, gloss: 0.66, shade: (v) => (v < 0.05 ? 0.6 : 1) });
      p.ink(CARD, { kind: KIND.print }).lathe([[1.075, 0.3], [1.075, 1.24]], 26);
      p.ink(color, { gloss: 0.3 }).lathe([[1.085, 0.56], [1.085, 1.0]], 26);
      const top = (yy) => {
        this.turned([[0, yy], [1.0, yy], [1.12, yy + 0.05], [1.12, yy + 0.2], [1.0, yy + 0.24], [0.9, yy + 0.18], [0, yy + 0.18]], '#d8dadb', { seg: 26, kind: KIND.metal, gloss: 0.7 });
        this.orb(0.1, yy + 0.18, 0.12, 0.55, color, { sy: 0.12, gloss: 0.7, seg: 14 });
      };
      if (lid === 'on') top(1.7);
      else {
        p.ink(color, { gloss: 0.85 }).disc(0.97, 26, { y: 1.6 });
        p.ink(color, { gloss: 0.7 }).at(0.5, 0, 0.92, { rx: 0.08 }, (q) => q.box(0.26, 1.0, 0.05, { y: 0.72, bevel: 0.024 }));
        if (lid === 'off') p.at(1.9, 0, 1.2, { ry: 1 }, () => top(0));
      }
    });
  }
  /** A reel of thread, standing. */
  spool(x, y, z, color, { s = 1, lying = false, ry = 0 } = {}) {
    const { p, C } = this;
    const w = { seg: 22, kind: KIND.wood, gloss: 0.25 };
    p.at(x, y + (lying ? 0.8 * s : 0), z, { s, ry, rx: lying ? Math.PI / 2 : 0 }, () => p.at(0, lying ? -0.95 : 0, 0, 0, () => {
      this.turned([[0, 0], [0.78, 0], [0.8, 0.1], [0.74, 0.22], [0.5, 0.34]], C.woodLight, w);
      p.ink(color, { gloss: 0.12 }).lathe([[0.5, 0.3], [0.62, 0.36], ...Array.from({ length: 11 }, (_, i) => [0.62 + (i % 2) * 0.03, 0.4 + i * 0.11]), [0.62, 1.54], [0.5, 1.6]], 22, { crease: 9 });
      this.turned([[0.5, 1.56], [0.74, 1.68], [0.8, 1.8], [0.78, 1.9], [0.16, 1.9], [0.16, 1.7]], C.woodLight, w);
    }));
  }
  /** A steel rule lying along x, 14 long. */
  ruler(x, y, z, ry, { len = 15, w = 1.3 } = {}) {
    const { p } = this;
    const uv = this.stage.picture('ruler', 640, 56, (g, wide, h) => {
      g.fillStyle = '#e8c88f';
      g.fillRect(0, 0, wide, h);
      g.fillStyle = 'rgba(120,70,30,.1)';
      for (let i = 0; i < 9; i++) g.fillRect(0, (i * 13) % h, wide, 2);
      g.fillStyle = '#4a2f20';
      for (let i = 0; i <= 75; i++) g.fillRect(8 + i * 8.32, 0, i % 5 ? 1.2 : 2, i % 10 === 0 ? 22 : i % 5 === 0 ? 16 : 9);
      g.font = '700 17px Saira, sans-serif';
      g.textAlign = 'center';
      for (let i = 1; i <= 7; i++) g.fillText(String(i), 8 + i * 83.2, 42);
    });
    p.at(x, y, z, ry, () => {
      this.block(len, 0.14, w, this.C.woodLight, { bevel: 0.03, kind: KIND.wood });
      p.ink('#ffffff', { gloss: 0.3 }).quad([-len / 2, 0.145, w / 2], [len / 2, 0.145, w / 2], [len / 2, 0.145, -w / 2], [-len / 2, 0.145, -w / 2], uv);
    });
  }
  /** Scissors lying open, their points towards +x. */
  scissors(x, y, z, ry, { color = this.C.brand, open = 0.24 } = {}) {
    const { p } = this;
    p.at(x, y, z, ry, () => {
      for (const s of [-1, 1])
        p.at(0, 0.1 + (s > 0 ? 0.07 : 0), 0, { ry: s * open }, () => {
          this.cut([[-0.5, -0.24], [0.2, -0.32], [4.6, s > 0 ? -0.02 : -0.1], [4.6, s > 0 ? 0.1 : 0.02], [0.2, 0.32], [-0.5, 0.24]], 0, 0.09, '#d5d8da', { edge: '#aeb3b6', kind: KIND.metal, gloss: 0.78 });
          p.ink(color, { gloss: 0.6 }).tube([[-0.3, 0.06, 0], [-1.2, 0.08, -s * 0.24]], 0.17, 8);
          p.tube(Array.from({ length: 16 }, (_, i) => [-2.35 + Math.cos((i / 16) * TAU) * 1.12, 0.08, -s * 0.52 + Math.sin((i / 16) * TAU) * 0.72]), 0.17, 8, { closed: true });
        });
      this.turned([[0.24, 0.24], [0.24, 0.3], [0.12, 0.35], [0, 0.35]], BRASS, { seg: 14, kind: KIND.metal, gloss: 0.7 });
    });
  }
  /** An enamel mug of something hot. */
  mug(x, y, z, { ry = 0, s = 1, color = '#f6f1e4', rim = '#2f5a8b', drink = '#5a2f1c' } = {}) {
    const { p } = this;
    p.at(x, y, z, { ry, s }, () => {
      this.turned([[1.62, 0], [1.72, 0.08], [1.8, 3.5], [1.88, 3.62]], color, { seg: 34, gloss: 0.72, crease: 0.4, shade: (v) => (v < 0.05 ? 0.55 : 1) });
      this.turned([[1.88, 3.62], [1.9, 3.7], [1.82, 3.76], [1.74, 3.68]], rim, { seg: 34, gloss: 0.72, crease: 9 });
      p.ink(color, { gloss: 0.6, shade: 0.75 }).lathe([[1.74, 3.68], [1.7, 3.0]], 34);
      p.ink(drink, { gloss: 0.85 }).disc(1.71, 34, { y: 3.12 });
      p.ink(color, { gloss: 0.72 }).tube([[1.76, 2.95, 0], [2.4, 3.0, 0], [2.86, 2.5, 0], [2.86, 1.6, 0], [2.4, 0.96, 0], [1.72, 0.92, 0]], 0.2, 9);
    });
  }
  /** A roll of tape lying down. */
  tape(x, y, z, color, { s = 1 } = {}) {
    this.p.at(x, y, z, { s }, () => {
      this.turned([[0.86, 0], [0.86, 0.72]].reverse(), '#c9a57a', { seg: 28, kind: CRAFT.kraft });
      this.turned([[0.86, 0.72], [1.0, 0.73], [1.42, 0.73], [1.46, 0.68], [1.46, 0.05], [1.42, 0]].reverse(), color, { seg: 30, gloss: 0.3 });
    });
  }
  /** A bottle of glue. */
  glue(x, y, z, { ry = 0, s = 1 } = {}) {
    const { p } = this;
    const uv = this.stage.picture('glue', 256, 150, (g, w, h) => {
      g.fillStyle = '#2f5a8b';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f4cf83';
      g.fillRect(0, h * 0.72, w, h * 0.09);
      g.fillStyle = '#fffaf0';
      g.font = 'italic 800 62px Saira, sans-serif';
      g.textAlign = 'center';
      g.fillText('LIM', w / 2, h * 0.55);
    });
    p.at(x, y, z, { ry, s }, () => {
      this.turned([[1.05, 0], [1.14, 0.1], [1.14, 2.9], [0.96, 3.3], [0.5, 3.56], [0.46, 3.8]], '#fbf8ef', { seg: 24, gloss: 0.6, crease: 0.9 });
      p.ink('#ffffff', { gloss: 0.3 }).sheet(12, [0, 1], (u, v) => {
        const a = (u - 0.5) * 2.5;
        return [Math.sin(a) * 1.155, 0.6 + v * 1.7, Math.cos(a) * 1.155];
      }, { uv });
      this.turned([[0.52, 3.76], [0.56, 3.84], [0.54, 4.2], [0.3, 4.36], [0.14, 5.0], [0.08, 5.08], [0, 5.08]], '#e2782c', { seg: 18, gloss: 0.5 });
    });
  }
  /** A wooden clothes peg lying along x. */
  clothesPeg(x, y, z, ry, { color = null } = {}) {
    const { p, C } = this;
    p.at(x, y, z, ry, () => {
      for (const s of [-1, 1]) p.at(0, 0, s * 0.2, { ry: -s * 0.055 }, () => this.block(3.6, 0.44, 0.3, color || C.woodLight, { kind: KIND.wood, bevel: 0.06 }));
      p.ink('#b9bec1', { kind: KIND.metal, gloss: 0.8 });
      for (let k = 0; k < 4; k++) p.at(-0.2 + k * 0.1, 0.26, 0, { rz: Math.PI / 2 }, (q) => q.lathe([[0.26, -0.04], [0.31, 0], [0.26, 0.04]], 12, { crease: 9 }));
    });
  }
  /** A box of matches, a few of them out. */
  matchbox(x, y, z, ry, { out = 3 } = {}) {
    const { p, C } = this;
    const uv = this.stage.picture('matches', 256, 160, (g, w, h) => {
      g.fillStyle = '#e6b04e';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = g.fillStyle = '#830017';
      g.lineWidth = 7;
      g.strokeRect(11, 11, w - 22, h - 22);
      g.beginPath();
      g.arc(w / 2, h * 0.46, 36, 0, TAU);
      g.fill();
      g.fillStyle = '#fffaf0';
      g.fillRect(w / 2 - 3.5, h * 0.42, 7, 38);
      g.beginPath();
      g.ellipse(w / 2, h * 0.36, 8, 12, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#830017';
      g.font = '800 23px Saira, sans-serif';
      g.textAlign = 'center';
      g.fillText('TÄNDSTICKOR', w / 2, h * 0.86);
    });
    p.at(x, y, z, ry, () => {
      this.block(4, 0.9, 2.5, '#e6b04e', { bevel: 0.02 });
      p.ink('#6d4a3a').box(4.02, 0.7, 2.54, { y: 0.1, skip: 'dulr' });
      p.ink('#ffffff').quad([-1.98, 0.905, 1.24], [1.98, 0.905, 1.24], [1.98, 0.905, -1.24], [-1.98, 0.905, -1.24], uv);
      this.block(0.7, 0.76, 2.3, C.woodLight, { x: 2.1, y: 0.07, kind: KIND.wood, bevel: 0 });
      for (let k = 0; k < out; k++) p.at(3.6 + k * 0.7, 0, -0.6 + k * 0.9, { ry: 0.5 + k * 1.1 }, () => {
        this.block(3, 0.13, 0.13, C.woodLight, { kind: KIND.wood, bevel: 0 });
        this.orb(1.55, 0.09, 0, 0.13, C.brand, { seg: 8, sy: 0.9 });
      });
    });
  }
  /** A shelf on two brass brackets, w wide, sticking out d towards +z from the wall at z = 0; things go on y = 0. */
  wallShelf(x, y, z, w, d = 2.6) {
    const { p, C } = this;
    p.at(x, y, z, 0, () => {
      this.block(w, 0.3, d, C.wood, { y: -0.3, z: d / 2, bevel: 0.06, kind: KIND.wood, gloss: 0.25 });
      for (const s of [-1, 1]) p.at(s * (w / 2 - 1.1), -0.3, 0, 0, () => {
        p.ink(BRASS, { kind: KIND.metal, gloss: 0.65 }).box(0.24, 1.5, 0.08, { y: -1.5, z: 0.05 }).box(0.24, 0.08, d * 0.7, { y: -0.08, z: d * 0.35 });
        p.tube([[0, -1.4, 0.1], [0, -1.0, d * 0.28], [0, -0.1, d * 0.62]], 0.06, 6);
      });
    });
  }
  /** A desk lamp that is on, its arm reaching towards local +x. */
  deskLamp(x, y, z, ry = 0, { color = this.C.brand, s = 1 } = {}) {
    const { p } = this;
    const metal = { kind: KIND.metal, gloss: 0.7 };
    p.at(x, y, z, { ry, s }, () => {
      this.turned([[2.1, 0], [2.2, 0.14], [2.0, 0.4], [0.7, 0.62], [0.42, 0.9], [0, 0.9]], color, { seg: 34, gloss: 0.7, crease: 0.5 });
      this.rod([0, 0.7, 0], [-1.7, 6.4, 0], 0.15, BRASS, { seg: 9, ...metal });
      this.rod([-1.7, 6.4, 0], [2.7, 10.2, 0], 0.13, BRASS, { seg: 9, ...metal });
      for (const [a, b] of [[-1.7, 6.4], [2.7, 10.2]]) this.orb(a, b, 0, 0.32, color, { gloss: 0.7, seg: 14 });
      p.at(2.9, 10.3, 0, { rz: -2.55 }, () => {
        this.turned([[0, -0.2], [0.42, -0.1], [0.62, 0.5], [0.7, 0.9], [1.9, 2.5], [1.95, 2.62], [1.86, 2.62]], color, { seg: 34, gloss: 0.7, crease: 0.7 });
        p.ink('#ffedc2', { glow: 1 }).lathe([[1.86, 2.6], [0.66, 0.95], [0, 0.9]], 30);
        this.stage?.glow(new THREE.Vector3(0, 1.75, 0).applyMatrix4(p.m), 0.66 * s);
      });
    });
  }
  /** A jar with brushes standing in it. */
  jar(x, y, z, { s = 1, color = '#8fb3bd', colors = ['#c23a2e', '#2f6f86', '#e6b04e'] } = {}) {
    const { p, C } = this;
    p.at(x, y, z, { s, ry: x * 3 }, () => {
      this.turned([[1.1, 0], [1.2, 0.1], [1.2, 2.3], [1.08, 2.5], [1.14, 2.66], [1.0, 2.66], [0.98, 2.2]], color, { seg: 24, gloss: 0.7 });
      p.ink('#3d4c52').disc(1.02, 20, { y: 2.3 });
      colors.forEach((c, k) => p.at(Math.cos(k * 2.2) * 0.45, 0.6, Math.sin(k * 2.2) * 0.45, { rz: -Math.cos(k * 2.2) * 0.2, rx: Math.sin(k * 2.2) * 0.2 }, () => {
        this.turned([[0.1, 0], [0.17, 3], [0.13, 4.2]], k % 2 ? C.woodLight : C.brand, { seg: 9, gloss: 0.6, crease: 9 });
        this.turned([[0.15, 4.15], [0.17, 4.7]], BRASS, { seg: 10, kind: KIND.metal, gloss: 0.7 });
        this.turned([[0.17, 4.7], [0.24, 5.0], [0.12, 5.6], [0, 5.75]], c, { seg: 10, gloss: 0.3, crease: 9 });
      }));
    });
  }
  /** A button, and a brass drawing pin. */
  button(x, y, z, color, s = 1) {
    this.p.at(x, y, z, { s }, () => {
      this.turned([[0, 0], [0.5, 0], [0.56, 0.06], [0.56, 0.12], [0.48, 0.17], [0.4, 0.12], [0, 0.11]], color, { seg: 20, gloss: 0.6 });
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.p.ink('#4a3a34').disc(0.05, 6, { y: 0.115, z: b * 0.12 }).at(a * 0.12, 0, 0, 0, (q) => q.disc(0.05, 6, { y: 0.118, z: b * 0.12 }));
    });
  }
  /** A plate of ginger snaps: hearts and stars. */
  biscuits(x, y, z, { s = 1 } = {}) {
    const { p } = this;
    p.at(x, y, z, { s }, () => {
      this.turned([[1.5, 0], [1.6, 0.08], [2.6, 0.34], [2.7, 0.42], [2.6, 0.44], [1.6, 0.2], [0, 0.18]], '#f6f1e4', { seg: 34, gloss: 0.7, crease: 9 });
      p.ink('#2f5a8b', { gloss: 0.6 }).lathe([[2.71, 0.41], [2.66, 0.46], [2.58, 0.45]], 34, { crease: 9 });
      const heart = Array.from({ length: 22 }, (_, i) => {
        const a = (i / 22) * TAU;
        return [0.052 * 16 * Math.sin(a) ** 3, -0.052 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
      });
      const st = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * TAU;
        const r = i % 2 ? 0.46 : 0.92;
        return [Math.sin(a) * r, Math.cos(a) * r];
      });
      [[-0.8, 0.2, 0.5, heart, 0.3], [0.7, 0.2, 0.7, st, 0], [0.2, 0.2, -0.9, heart, 2.2], [0.1, 0.36, 0.1, heart, 1.1], [-0.7, 0.34, -0.3, st, 0.5]].forEach(([a, b, c, shape, ry]) =>
        p.at(a, b, c, { ry, rx: 0.05 }, () => this.cut(shape, 0, 0.13, '#a9662f', { edge: '#8a4f22', kind: CRAFT.mache })));
    });
  }
}

export { stamp };
