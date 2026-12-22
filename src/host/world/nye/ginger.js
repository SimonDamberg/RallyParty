// Look D, "Gingerbread": Uppsala baked, iced and set out for the party, the way Swedes build
// gingerbread houses every winter. Biscuit walls with icing piped along every edge, glaze
// running off the roofs, sugar-glass windows, a chocolate road between candy-cane kerbs, iced
// biscuits for spaces and a crowd of gingerbread people, under a pink evening sky.
import * as THREE from 'three';
import { sceneryTime } from '../scenery/textures.js';
import { Kit, TAU, V3, densify, numeral } from './kit.js';
import { KIND, stamp } from './pen.js';
import { circle, rect, starShape } from './pictures.js';
import { TownWorld, woods } from './town.js';
import { clamp, mix, noise, rng } from './util.js';

// ------------------------------------------------------------------ gingerbread people
/** The right half of a gingerbread person's outline, from between the feet to the neck. */
const HALF = {
  down: [[0.055, 0.24], [0.08, 0.06], [0.17, 0], [0.27, 0.03], [0.3, 0.14], [0.26, 0.4], [0.25, 0.58], [0.36, 0.55], [0.47, 0.56], [0.53, 0.66], [0.48, 0.77], [0.32, 0.82]],
  up: [[0.055, 0.24], [0.08, 0.06], [0.17, 0], [0.27, 0.03], [0.3, 0.14], [0.26, 0.4], [0.26, 0.6], [0.42, 0.8], [0.54, 0.98], [0.51, 1.09], [0.4, 1.09]],
  low: [[0.08, 0.04], [0.27, 0.02], [0.26, 0.52], [0.5, 0.58], [0.49, 0.76]],
};
const outlines = new Map();
function outline(right, left, lod) {
  const id = `${right}|${left}|${lod}`;
  if (outlines.has(id)) return outlines.get(id);
  const head = [];
  const n = lod > 1 ? 8 : 4;
  for (let i = 0; i <= n; i++) {
    const a = mix(-0.98, Math.PI / 2, i / n);
    head.push([Math.cos(a) * 0.25, 1.1 + Math.sin(a) * 0.25]);
  }
  const half = (k) => [...(lod > 1 ? HALF[k] : HALF.low), ...head];
  const pts = [[0, 0.32], ...half(right), ...half(left).slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  const m = pts.length;
  const inset = pts.map((p, i) => {
    const a = pts[(i - 1 + m) % m];
    const b = pts[(i + 1) % m];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / l) * 0.035, p[1] + (dx / l) * 0.035];
  });
  const o = { pts, inset };
  outlines.set(id, o);
  return o;
}

class GingerKit extends Kit {
  constructor(o) {
    super(o);
    this.snowT = 0.2;
    this.icicles = false;
    this.sill = false;
  }

  // --- icing ----------------------------------------------------------------------------
  /** A line of icing squeezed from a bag: its thickness wavers a little. */
  piped(points, r, { seg = 5, closed = false, color = this.C.icing, waver = 0.14 } = {}) {
    const n = points.length;
    const a = points[0][0] * 7 + points[0][1] * 3;
    this.p.ink(color, { kind: KIND.icing, gloss: 0.3 }).tube(points, waver ? (t) => r * (1 + waver * Math.sin(t * n * 2.1 + a)) : r, seg, { closed });
  }
  pipeline(a, b, r, step = 0.45) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
    this.piped(Array.from({ length: n + 1 }, (_, i) => a.map((v, k) => mix(v, b[k], i / n))), r);
  }
  wall(w, h, d, color, o = {}) {
    const kind = [KIND.wood, KIND.brick, KIND.stone].includes(o.kind) ? o.kind : KIND.cookie;
    super.wall(w, h, d, color, { foot: 0.6, head: 0.78, footH: 0.7, headH: 0.5, ...o, kind });
    const y0 = o.y ?? 0;
    if (kind === KIND.wood || kind === KIND.stone || y0 + h < 1.7 || Math.min(w, d) < 0.7) return;
    const r = clamp(Math.min(w, d) * 0.018, 0.06, 0.2);
    const low = Math.max(y0, 0.1);
    for (const a of [-1, 1]) for (const b of [-1, 1]) if (b > 0 || !(o.skip || '').includes('b')) this.pipeline([(o.x ?? 0) + a * (w / 2), low, (o.z ?? 0) + b * (d / 2)], [(o.x ?? 0) + a * (w / 2), y0 + h, (o.z ?? 0) + b * (d / 2)], r, h > 6 ? 1.2 : 0.6);
  }
  trim(w, h, d, o = {}) {
    this.p.ink(o.color ?? this.C.icing, { kind: KIND.icing, gloss: 0.3 }).box(w, h, d, { ...o, bevel: Math.min(w, h, d) * 0.42 });
  }
  snowOn(w, d, t, o = {}) {
    this.p.ink(this.C.icing, { kind: KIND.icing, gloss: 0.3 }).cap(w * 1.03, d * 1.03, t * 0.9, o);
  }
  /** Roofs are slabs of biscuit; the colour is that of the glaze poured over them. */
  roof(w, run, rise, o = {}) {
    this.glaze = o.color ?? this.C.roofs[0];
    super.roof(w, run, rise, { ...o, color: this.C.slab, wall: o.wall });
  }
  /** Glaze: smooth over the slope, running down over the eave in drips. */
  snowRoof(x0, x1, ze, ye, yr, { seed = 1, lod = 2 }) {
    const p = this.p;
    const L = Math.hypot(ze, yr - ye);
    const dz = ze / L;
    const dy = (ye - yr) / L;
    const T = 0.17;
    const w = x1 - x0;
    const big = Math.max(1, w / 12); // (the cathedral's drips are bigger)
    const n = lod > 1 ? Math.max(8, Math.round(w / (0.13 * big))) : Math.max(2, Math.round(w / 1.6));
    const drip = (x) => {
      if (lod < 2) return 0.1;
      const q = x / (0.36 * big) + seed * 5.3;
      const i = Math.floor(q);
      const f = q - i;
      const a = noise(i * 7.7 + 0.5, seed + 0.5);
      return big * (0.07 + (a < 0.3 ? 0.02 : 0.42 * a * a) * Math.pow(Math.max(0, 1 - (f * 2 - 1) ** 2), 0.55));
    };
    p.ink(this.glaze, { kind: KIND.icing, gloss: 0.45 });
    for (const s of [1, -1]) {
      const [a, b] = s > 0 ? [x0, x1] : [x1, x0];
      const on = (d, h) => [yr + d * dy + h * dz, s * (d * dz - h * dy)];
      const V = lod > 1 ? [0, 1, 2, 3, 4, 5] : [1, 3, 5];
      p.sheet(
        n,
        V,
        (u, v) => {
          const x = mix(a, b, u);
          const end = Math.min(u, 1 - u) * w;
          const k = Math.min(1, 0.35 + end / 0.3);
          const g = drip((s > 0 ? u : 1 - u) * w + (s > 0 ? 0 : 40));
          if (v === 0) return [x, ye - g, s * (ze + 0.03)];
          if (v === 1) return [x, ye - g * 0.55, s * (ze + 0.085)];
          if (v === 2) return [x, ye + T * 0.5 * k, s * (ze + 0.08)];
          const [y, z] = v === 3 ? on(L * 0.93, T * k) : v === 4 ? on(L * 0.5, T * k * (0.92 + 0.16 * noise(x * 0.8 + seed, 3))) : on(0, T * 1.05 * k);
          return [x, y, z];
        },
        { shade: (u, v) => (v === 0 ? 0.8 : 1) },
      );
      // its rounded ends
      for (const [u, f] of [[0, 1], [1, -1]]) {
        const x = mix(a, b, u);
        const q = [[x, ye, s * ze], [x, yr, 0], [x, ...on(0, T * 0.36)], [x, ...on(L * 0.93, T * 0.36)]];
        if (f > 0) p.quad(q[3], q[2], q[1], q[0], null, [0.9, 0.9, 0.7, 0.7]);
        else p.quad(q[0], q[1], q[2], q[3], null, [0.7, 0.7, 0.9, 0.9]);
      }
    }
  }
  /** Windows are panes of melted sugar with icing piped round them. */
  window(x, y, z, w, h, pic, { glow = 0.95, lod = 2 } = {}) {
    const p = this.p;
    if (pic === 'lancet' || pic === 'louvre' || pic === 'rose') {
      this.arch(x, y, z, w, h, pic, { glow, frame: this.C.icing, round: pic === 'rose' });
      return;
    }
    if (lod < 2) p.ink(this.C.icing, { kind: KIND.icing }).picture(x, y, z + 0.012, w + 0.2, h + 0.2, null);
    p.ink('#ffffff', { glow, gloss: 0.8 }).picture(x, y, z + 0.024, w, h, this.atlas.get(pic));
    if (lod < 2) return;
    const a = w / 2 + 0.03;
    const b = h / 2 + 0.03;
    const c = Math.min(0.12, w * 0.2);
    const ring = [[a - c, -b], [a, -b + c], [a, 0], [a, b - c], [a - c, b], [0, b + 0.02], [-a + c, b], [-a, b - c], [-a, 0], [-a, -b + c], [-a + c, -b], [0, -b - 0.02]];
    this.piped(ring.map(([u, v]) => [x + u, y + v, z + 0.04]), 0.062, { closed: true, seg: 5 });
  }

  // --- houses: sweets along the eaves ------------------------------------------------------
  houseTrim(h, wall, R) {
    const { C } = this;
    const { w: W, d: D, h: H, detail: lod } = h;
    const zf = D / 2;
    this.trim(W + 0.02, 0.15, 0.15, { y: H - 0.2, z: zf + 0.05 });
    if (lod < 2) return;
    // a wavy line of icing between the storeys
    const y = 0.45 + 1.92;
    if (h.floors > 1) {
      const n = Math.round(W / 0.22);
      this.piped(Array.from({ length: n + 1 }, (_, i) => [(i / n - 0.5) * (W - 0.3), y + (i % 2 ? 0.075 : -0.055), zf + 0.03]), 0.04, { seg: 4, waver: 0 });
    }
    const sweets = C.sweets;
    const m = Math.max(3, Math.round(W / 0.62));
    const k0 = Math.floor(R() * 9);
    for (let i = 0; i < m; i++) this.orb(((i + 0.5) / m - 0.5) * W, H - 0.38, zf + 0.05, 0.085, sweets[(k0 + i) % sweets.length], { gloss: 0.9, seg: 7, sy: 0.9 });
  }
  wreath(x, y, z, r) {
    // a ring of mint icing with sweets on it
    const ring = Array.from({ length: 10 }, (_, i) => [x + Math.cos((i / 10) * TAU) * r, y + Math.sin((i / 10) * TAU) * r, z]);
    this.piped(ring, 0.07, { closed: true, color: this.C.mint, waver: 0.3 });
    for (let k = 0; k < 4; k++) this.orb(x + Math.cos(k * 1.57 + 0.6) * r, y + Math.sin(k * 1.57 + 0.6) * r, z + 0.06, 0.035, this.C.sweets[k], { gloss: 0.9, seg: 5 });
  }
  turned(profile, color, o = {}) {
    // the spires are waffle cones, dipped
    if (color !== this.C.spire) return super.turned(profile, color, color === this.C.copper ? { ...o, kind: KIND.icing, gloss: 0.4, seg: Math.max(o.seg ?? 16, 10), crease: 9 } : o);
    const { p, C } = this;
    super.turned(profile, C.waffle, { ...o, kind: KIND.wood, seg: 14, crease: 9 });
    const y0 = profile[0][1];
    const y1 = profile.at(-1)[1];
    const rAt = (y) => {
      for (let i = 1; i < profile.length; i++) if (y <= profile[i][1]) return mix(profile[i - 1][0], profile[i][0], (y - profile[i - 1][1]) / (profile[i][1] - profile[i - 1][1]));
      return profile.at(-1)[0];
    };
    p.ink(C.icing, { kind: KIND.icing, gloss: 0.45 });
    p.sheet(28, [0, 0.03, 0.25, 0.6, 1], (u, v) => {
      const low = mix(y0, y1, 0.5) - (y1 - y0) * 0.17 * Math.pow(Math.abs(Math.sin(u * TAU * 2.5)), 0.7) * (0.6 + 0.4 * noise(u * 5, 3));
      const y = mix(low, y1 + 0.2, v);
      const r = rAt(Math.min(y, y1)) + (v === 0 ? 0.02 : 0.2 * (1 - v * 0.4));
      return [Math.cos(u * TAU) * r, y, -Math.sin(u * TAU) * r];
    }, { closed: true });
  }

  // --- plants -----------------------------------------------------------------------------------
  /**
   * One iced biscuit star of a tree: n rounded points, radius r, t thick, with green glaze
   * rising to a hub (`dome`) and white icing round its edge.
   */
  star(p, { r, y, t, n, turn = 0, dome = 0.1, sub = 4, glaze = this.C.fir }) {
    const { C } = this;
    const seg = n * sub;
    const near = sub > 2;
    const R = (u) => r * (0.8 + 0.2 * Math.cos(u * TAU * n));
    const at = (u, k, h) => {
      const a = u * TAU + turn;
      const q = mix(r * 0.5, R(u), clamp(k * 1.25)) * k;
      return [Math.cos(a) * q, h, -Math.sin(a) * q];
    };
    p.ink(C.biscuit, { kind: KIND.cookie });
    p.sheet(seg, near ? [0, 1, 2, 3] : [1, 3], (u, v) => (v === 0 ? at(u, 0.55, y - t * 0.05) : v === 1 ? at(u, 0.95, y) : v === 2 ? at(u, 1, y + t * 0.5) : at(u, 0.95, y + t)), { closed: true, shade: (u, v) => [0.35, 0.6, 1, 1][v] });
    p.ink(glaze, { kind: KIND.icing, gloss: 0.35 });
    const rows = [[0.96, t], [0.93, t + 0.07 * Math.min(1, r)], [0.8, t + 0.08 * Math.min(1, r)], [0.74, t + 0.05], [0.4, t + 0.05 + dome * 0.55], [0.08, t + 0.05 + dome]];
    p.sheet(seg, near ? [0, 1, 2, 3, 4, 5] : [0, 2, 3, 5], (u, v) => at(u, rows[v][0], y + rows[v][1]), { closed: true, tint: (u, v) => (v < 3 ? C.icing : glaze), shade: (u, v) => (v === 5 ? 0.6 : v === 4 ? 0.85 : 1) });
  }
  fir(k, lod = 2) {
    const { C } = this;
    return stamp(this.p.white, (p) => {
      const R = rng(k * 77 + 5);
      const near = lod > 1;
      const tiers = near ? 6 : 4;
      const H = 4.2;
      p.ink(C.icing, { kind: KIND.icing }).cyl(0.13, 0.13, 0.6, 7, { cap: false });
      for (let i = 0; i < tiers; i++) {
        const t = i / tiers;
        const gap = (H - 0.5) / tiers;
        this.star(p, { r: mix(1.5, 0.42, Math.pow(t, 0.9)), y: 0.42 + gap * i, t: gap * 0.42, n: near ? 6 : 5, sub: near ? 3 : 2, turn: (i % 2) * 0.52 + R() * 0.2, dome: gap * 0.62, glaze: i % 2 ? C.fir : C.firDark });
      }
      p.ink(C.sweets[k % 3], { gloss: 0.9 });
      p.at(0, H + 0.12, 0, 0, (q) => q.ball(0.2, near ? 9 : 5));
    });
  }
  boughs(p, { r, y, h, n }) {
    const { C } = this;
    this.star(p, { r: r * 1.02, y: y - 0.05, t: 0.42, n: Math.max(6, Math.round(n * 0.8)), sub: 5, turn: y, dome: h * (r < 1.1 ? 1.35 : 0.5), glaze: C.fir });
  }
  /** Candyfloss on a striped stick. */
  tree(k) {
    const { C } = this;
    return stamp(this.p.white, (p) => this.on(p, () => {
      const R = rng(k * 131 + 17);
      this.cane([[0, -0.1, 0], [0.02, 0.7, 0], [0, 1.5, 0.02], [0, 2.1, 0]], 0.085);
      const c = C.floss[k % C.floss.length];
      const lumps = [[0, 2.7, 0, 0.95], [0.55, 2.35, 0.2, 0.62], [-0.5, 2.4, 0.25, 0.66], [0.1, 2.3, -0.55, 0.62], [-0.15, 3.35, 0.05, 0.62], [0.4, 3.05, 0.35, 0.5]];
      for (const [i, [x, y, z, r]] of lumps.entries()) {
        p.ink(i % 2 ? c[0] : c[1], { kind: KIND.needle });
        p.at(x, y + R() * 0.1, z, { ry: R() * 6, sy: 0.86 }, (q) => q.ball(r * (0.94 + R() * 0.12), 11, { shade: (v) => mix(0.62, 1, clamp(v / r + 0.7)) }));
      }
    }));
  }
  /** Hedges are rows of sugared jelly drops. */
  hedge(line) {
    const { p, C } = this;
    densify(line, 0.78).forEach((q, i) => {
      p.ink(C.drops[i % C.drops.length], { kind: KIND.needle, gloss: 0.4 });
      p.at(q.x, 0, q.z, 0, (o) => o.lathe([[0.36, 0], [0.38, 0.12], [0.31, 0.5], [0.17, 0.64], [0, 0.68]], 10, { crease: 9, shade: (y) => (y < 0.05 ? 0.6 : 1) }));
    });
  }

  // --- gingerbread people ---------------------------------------------------------------------------
  person(o) {
    const { p, C } = this;
    const lod = o.lod ?? 2;
    const bake = C.skin[(o.hue * 3) % C.skin.length];
    const coat = C.coats[o.hue % C.coats.length];
    const w = (o.hue % 41) / 41;
    const ink = (c) => p.ink(c, { kind: KIND.person, gloss: w });
    const right = o.wave ? 'up' : 'down';
    const left = o.wave && o.k === 2 ? 'up' : 'down';
    const { pts, inset } = outline(right, left, lod);
    const n = pts.length;
    let tip = null;
    p.at(o.x, o.y, o.z, { ry: o.ry, s: o.s }, () => {
      const z = 0.125;
      ink(bake);
      const rows = lod > 1 ? [[inset, -z], [pts, -z + 0.045], [pts, z - 0.045], [inset, z]] : [[pts, -z], [pts, z]];
      p.sheet(Array.from({ length: n + 1 }, (_, i) => i), rows.map((_, i) => i), (u, v) => [...rows[v][0][u % n], rows[v][1]], { closed: true });
      for (const s of [1, -1]) {
        const face = lod > 1 ? inset : pts;
        const i0 = p.vert(0, 0.7, s * z, 0, 0, s);
        for (const [x, y] of face) p.vert(x, y, s * z, 0, 0, s, undefined, undefined, y < 0.12 ? 0.75 : 1);
        for (let i = 0; i < n; i++) {
          if (s > 0) p.tri(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % n));
          else p.tri(i0, i0 + 1 + ((i + 1) % n), i0 + 1 + i);
        }
      }
      if (o.wave) tip = V3(0.5, 1.14, 0).applyMatrix4(p.m);
      // hat and scarf, so that they can be told apart from above
      ink(coat);
      p.at(0, 1.2, 0, { sz: 0.82 }, (q) => q.lathe([[0.245, 0], [0.25, 0.05], [0.17, 0.17], [0.0, 0.23]], lod > 1 ? 10 : 6, { crease: 9 }));
      if (lod < 2) return;
      p.at(0, 0.83, 0, { sz: 0.9 }, (q) => q.lathe([[0.15, 0], [0.215, 0.055], [0.15, 0.11]], 10, { crease: 9 }));
      ink(C.icing);
      p.at(0, 1.45, 0, 0, (q) => q.ball(0.065, 6));
      // piped on: eyes, a smile, cuffs, buttons
      const f = z + 0.004;
      for (const s of [-1, 1]) {
        p.at(s * 0.085, 1.12, f, 0, (q) => q.disc(0.032, 8, { up: false }));
        p.tube([[s * 0.1, 0.17, f], [s * 0.15, 0.2, f], [s * 0.2, 0.17, f], [s * 0.25, 0.2, f]], 0.016, 4);
      }
      p.tube([[-0.09, 1.02, f], [-0.045, 0.985, f], [0.045, 0.985, f], [0.09, 1.02, f]], 0.016, 4);
      ink(C.sweets[o.hue % C.sweets.length]);
      for (const y of [0.46, 0.6, 0.73]) p.at(0, y, f, { sz: 0.6 }, (q) => q.ball(0.036, 6));
    });
    return tip;
  }

  // --- street furniture ------------------------------------------------------------------------------
  /** A rod of striped rock along points. */
  cane(points, r, seg = 8) {
    const p = this.p;
    const uv = this.atlas.get('cane');
    const P = points.map((q) => V3(...q));
    const rings = [];
    const nrm = V3(0, 0, 1);
    for (let i = 0; i < P.length; i++) {
      const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
      if (Math.abs(t.dot(nrm)) > 0.95) nrm.set(1, 0, 0);
      const b = t.clone().cross(nrm).normalize();
      nrm.copy(b).cross(t).normalize();
      rings.push([nrm.clone(), b]);
    }
    p.ink('#ffffff', { gloss: 0.8, kind: KIND.icing });
    for (let i = 0; i < P.length - 1; i++)
      p.sheet(seg, [0, 1], (u, v) => {
        const [a, b] = rings[i + v];
        const c = Math.cos(u * TAU) * r;
        const s = Math.sin(u * TAU) * r;
        const q = P[i + v];
        return [q.x + a.x * c + b.x * s, q.y + a.y * c + b.y * s, q.z + a.z * c + b.z * s];
      }, { closed: true, uv });
  }
  /** Lamps: a candy cane with a glowing fruit drop hanging from its crook. */
  lampPost(x, y, z, h = 3.5) {
    const { p, C } = this;
    p.at(x, y, z, x * 3.1 + z * 1.7, () => {
      p.ink(C.drops[Math.abs(Math.round(x + z)) % C.drops.length], { kind: KIND.needle, gloss: 0.4 }).lathe([[0.3, 0], [0.31, 0.08], [0.24, 0.3], [0.1, 0.38]], 12, { crease: 9 });
      const n = Math.max(4, Math.round(h / 0.45));
      const pts = Array.from({ length: n + 1 }, (_, i) => [0, (i / n) * h, 0]);
      const r = 0.36;
      for (let k = 1; k <= 7; k++) {
        const a = Math.PI - (k / 7) * Math.PI * 1.02;
        pts.push([r + Math.cos(a) * r, h + Math.sin(a) * r, 0]);
      }
      this.cane(pts, 0.09, 7);
      p.ink(C.icing, { kind: KIND.icing }).at(2 * r, h - 0.1, 0, 0, (q) => q.lathe([[0.2, 0], [0.12, 0.1], [0, 0.14]], 9, { crease: 9 }));
      p.ink(C.lampGlow, { glow: 1 }).at(2 * r, h - 0.32, 0, { sy: 1.08 }, (q) => q.ball(0.27, 10));
    });
  }
  bench(o) {
    const { p, C } = this;
    p.at(o.x, o.y, o.z, o.ry, () => {
      for (const s of [-0.6, 0.6]) this.cane([[s, 0, 0.14], [s, 0.42, 0.14]], 0.06, 6);
      for (const s of [-0.6, 0.6]) this.cane([[s, 0, -0.2], [s, 0.45, -0.2], [s, 0.95, -0.24]], 0.06, 6);
      this.block(1.6, 0.13, 0.46, C.wood, { y: 0.4, kind: KIND.wood, bevel: 0.03 });
      this.block(1.6, 0.36, 0.1, C.wood, { y: 0.58, z: -0.22, kind: KIND.wood, bevel: 0.03 });
      this.snowOn(1.5, 0.4, 0.09, { y: 0.52 });
    });
  }
  rinkBoards(o) {
    const { p, C } = this;
    const n = 72;
    const at = (i, k, y) => [o.x + Math.cos((i / n) * TAU) * (o.rx + k), y, o.z + Math.sin((i / n) * TAU) * (o.rz + k)];
    p.ink(C.wood, { kind: KIND.wood });
    p.sweep(Array.from({ length: n + 1 }, (_, i) => V3(...at(i, 0.15, 0))), [[-0.12, 0], [-0.12, 0.62], [0.12, 0.62], [0.12, 0]], { closed: true, shade: [0.6, 1, 1, 0.6] });
    this.cane(Array.from({ length: n + 1 }, (_, i) => at(i, 0.15, 0.7)), 0.15, 7);
  }

  // --- the circuit's furniture ----------------------------------------------------------------------------
  /** The start gantry: two big candy canes carrying an iced biscuit. */
  gantry(half) {
    const { p, C } = this;
    const x = half + 1.15;
    for (const s of [-1, 1]) {
      p.ink(C.biscuit, { kind: KIND.cookie }).at(s * x, 0, 0, 0, (q) => q.lathe([[0.66, 0], [0.72, 0.12], [0.64, 0.26], [0, 0.28]], 22, { shade: (y) => (y ? 1 : 0.5) }));
      p.ink(C.icing, { kind: KIND.icing, gloss: 0.3 }).at(s * x, 0.24, 0, 0, (q) => q.ball(0.56, 18, { sy: 0.4, bottom: 0 }));
      this.cane(Array.from({ length: 11 }, (_, i) => [s * x, 0.3 + i * 0.4, 0]), 0.23, 12);
    }
    const w = x * 2 + 1.1;
    p.ink(C.biscuit, { kind: KIND.cookie }).box(w, 1.06, 0.36, { y: 4.1, bevel: 0.1 });
    p.ink(C.brand, { kind: KIND.icing, gloss: 0.45, glow: 0.16 }).box(w - 0.26, 0.8, 0.46, { y: 4.23, bevel: 0.07 });
    const uv = this.atlas.get('start');
    for (const s of [1, -1])
      p.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => {
        const a = w / 2 - 0.17;
        const n = 26;
        const ring = [];
        for (let i = 0; i <= n; i++) ring.push([mix(-a, a, i / n), 4.24, 0.24]);
        for (let i = 0; i <= n; i++) ring.push([mix(a, -a, i / n), 5.02, 0.24]);
        this.piped(ring, 0.055, { closed: true });
        p.ink('#ffffff', { glow: 0.3 }).picture(0, s > 0 ? 4.63 : 4.8, 0.246, s > 0 ? 0.6 * uv.aspect : 0.4 * uv.aspect, s > 0 ? 0.6 : 0.4, uv);
      });
    this.snowOn(w + 0.04, 0.5, 0.26, { y: 5.12, n: 10, wave: (a) => 0.7 + 0.6 * noise(a * 0.8, 2) });
    // loops of icing with sweets, and the pods of the five start lights facing the grid (local -z)
    const g = Array.from({ length: 41 }, (_, k) => [(k / 40 - 0.5) * x * 1.9, 4.12 - 0.34 * Math.abs(Math.sin((k / 40) * Math.PI * 5)), 0.2]);
    this.piped(g, 0.05, { waver: 0 });
    for (let k = 0; k <= 5; k++) this.orb((k / 5 - 0.5) * x * 1.9, 4.1, 0.24, 0.13, C.sweets[k % C.sweets.length], { gloss: 0.9, seg: 10 });
    for (let i = 0; i < 5; i++) this.block(0.5, 0.56, 0.26, C.bark, { x: (i - 2) * 0.72, y: 3.86, z: -0.3 });
  }
  /** Spaces are big round biscuits with a scalloped edge, iced, the symbol piped in the middle. */
  space(n) {
    const { p, C } = this;
    p.at(n.pos.x, 0, n.pos.z, n.type === 'drs' ? Math.atan2(-n.dir.z, n.dir.x) : 0, () => {
      const wave = (u) => 1.5 + 0.055 * Math.cos(u * TAU * 16);
      p.ink(C.biscuit, { kind: KIND.cookie });
      p.sheet(64, [0, 1, 2, 3], (u, v) => {
        const r = wave(u) + [-0.05, 0, -0.03, -0.12][v];
        return [Math.cos(u * TAU) * r, [0, 0.09, 0.19, 0.23][v], -Math.sin(u * TAU) * r];
      }, { closed: true, shade: (u, v) => (v ? 1 : 0.5) });
      p.ink(C.biscuit, { kind: KIND.cookie }).disc(1.42, 40, { y: 0.225 });
      const [bg] = C.pads[n.type];
      p.ink(n.type === 'start' ? C.icing : bg, { kind: KIND.icing, gloss: 0.5 }).lathe([[1.31, 0.22], [1.33, 0.26], [1.29, 0.3], [1.2, 0.315]], 44, { crease: 9 });
      p.ink('#ffffff', { gloss: 0.5, glow: 0.05, kind: KIND.icing }).disc(1.21, 44, { y: 0.314, uv: this.atlas.get(`pad:${n.type}`) });
      // a ring of piped pearls
      p.ink(C.icing, { kind: KIND.icing, gloss: 0.3 });
      p.sheet(72, [0, 1, 2, 3], (u, v) => {
        const k = Math.pow(Math.abs(Math.sin(u * TAU * 18)), 0.6);
        const r = 1.345 + [-0.075, -0.03, 0.03, 0.075][v] * (0.35 + 0.65 * k);
        return [Math.cos(u * TAU) * r, 0.23 + [0, 0.1, 0.1, 0][v] * (0.3 + 0.7 * k), -Math.sin(u * TAU) * r];
      }, { closed: true, flip: true });
    });
    return 0.315;
  }
  /** Kerbs: sticks of rock laid along the corner. */
  kerb(run, side, hw, skip) {
    const { p, C } = this;
    const step = 2;
    const n = Math.floor((run.length - 1) / step);
    for (let k = 0; k < n; k++) {
      const pts = run.slice(k * step, k * step + step + 1);
      if (pts.some(skip)) continue;
      const a = hw + 0.02;
      const prof = [[a, 0], [a + 0.05, 0.15], [a + 0.2, 0.24], [a + 0.4, 0.24], [a + 0.55, 0.15], [a + 0.6, 0]];
      p.ink(C.kerb[k % 2], { gloss: 0.7, kind: KIND.icing });
      p.sweep(pts, side > 0 ? prof : prof.map(([o, y]) => [-o, y]).reverse(), { crease: false, lead: [run[k * step - 1], run[k * step + step + 1]] });
    }
  }
  /** Along the track: a border of whipped cream, piped in shells. */
  bank(run) {
    const { p, C } = this;
    const pts = [];
    for (let i = 1; i < run.pts.length; i++) {
      const [a, b] = [run.pts[i - 1], run.pts[i]];
      const n = Math.max(1, Math.round(a.distanceTo(b) / 0.21));
      for (let k = 0; k < n; k++) pts.push(a.clone().lerp(b, k / n));
    }
    pts.push(run.pts.at(-1));
    p.ink(C.icing, { kind: KIND.icing, gloss: 0.2 });
    const shell = (d) => {
      const f = (d / 1.15) % 1;
      return Math.pow(Math.sin(Math.PI * Math.pow(f, 0.62)), 0.7);
    };
    p.sweep(pts, [[-0.6, -0.03], [-0.52, 0.26], [-0.22, 0.5], [0.22, 0.5], [0.52, 0.26], [0.6, -0.03]], { crease: false, taper: 0.8, along: (i, d) => ({ h: 0.3 + 0.7 * shell(d), w: 0.55 + 0.45 * shell(d) }) });
  }
  /** The year: big biscuit numerals, iced, set with sweets that light up. */
  yearDigits(text) {
    const { p, C } = this;
    [...text].forEach((ch, k) => {
      p.at((k - (text.length - 1) / 2) * 4, 0.95, -0.2, { rx: Math.PI / 2 }, () => {
        for (const { pts, closed } of numeral(ch)) {
          const w = 0.44;
          const lay = (color, a, b, y0, y1, o) => {
            p.ink(color, o).sweep(pts, [[-a, y0], [-a, mix(y0, y1, 0.7)], [-b, y1], [b, y1], [a, mix(y0, y1, 0.7)], [a, y0]], { closed, crease: false, shade: [0.7, 1, 1, 1, 1, 0.7] });
            if (!closed)
              for (const e of [0, pts.length - 1]) {
                const q = pts[e];
                p.at(q.x, 0, q.z, 0, (r) => r.lathe([[a, y0], [a, mix(y0, y1, 0.7)], [b, y1], [0, y1]], 18));
              }
          };
          lay(C.biscuit, w + 0.2, w + 0.12, -0.1, 0.34, { kind: KIND.cookie });
          lay(C.brand, w, w - 0.1, 0.34, 0.5, { kind: KIND.icing, gloss: 0.5 });
          for (const s of [-1, 1]) {
            p.ink(C.icing, { kind: KIND.icing, gloss: 0.3 });
            p.sweep(pts, [[s * (w + 0.04) - 0.06, 0.33], [s * (w + 0.04) - 0.03, 0.42], [s * (w + 0.04) + 0.03, 0.42], [s * (w + 0.04) + 0.06, 0.33]], { closed, crease: false });
          }
          let L = 0;
          for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
          const n = Math.max(2, Math.round(L / 0.62));
          const gap = closed ? L / n : (L - 0.3) / (n - 1);
          let acc = 0;
          let want = closed ? 0 : 0.15;
          for (let i = 1; i < pts.length; i++) {
            const l = pts[i].distanceTo(pts[i - 1]);
            while (want <= acc + l + 1e-4 && want < L - (closed ? 0.01 : -0.01)) {
              const q = pts[i - 1].clone().lerp(pts[i], (want - acc) / l);
              this.bulb(q.x, 0.54, q.z, 0.15);
              want += gap;
            }
            acc += l;
          }
        }
      });
    });
  }
}

/** Sugar strands that keep their colour against the dark sky. */
function strands() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.35, fog: false });
  m.onBeforeCompile = (s) => (s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.75;'));
  return m;
}

export default class GingerWorld extends TownWorld {
  static lookId = 'ginger';
  static Kit = GingerKit;
  static palette = {
    icing: '#fff9f2',
    snow: '#fff9f2',
    snowWorn: '#f3dcc8',
    ice: '#d8eef4',
    biscuit: '#d9a05c',
    slab: '#8a4a24',
    waffle: '#dca35c',
    walls: ['#c07c40', '#a8602e', '#cf9250', '#97532a', '#b87038', '#d39a58', '#8a4925', '#b06834'],
    roofs: ['#fff9f2', '#f49ab0', '#fff9f2', '#9ddcc4', '#fff9f2', '#ffd98a'],
    trim: '#fff9f2',
    plinth: '#6b3a20',
    stone: '#d6a263',
    stoneLight: '#fff3e2',
    terrace: '#b8743a',
    brick: '#a4592b',
    brickDark: '#8a4622',
    copper: '#8fd6bd',
    spire: '#d9a15a',
    castle: '#f0a59a',
    timberRed: '#b3203e',
    doors: ['#b3203e', '#5b301c', '#2f9a7c', '#d98a2b'],
    shops: ['#b3203e', '#2f8f78', '#7d4a9a', '#d0762a', '#c44a78'],
    awnings: [['#d3284a', '#fff6ea'], ['#46b79a', '#fff6ea'], ['#f08fae', '#fff6ea'], ['#f3b23f', '#fff6ea']],
    canopy: ['#d3284a', '#fff6ea'],
    garage: '#c98244',
    garageKind: KIND.cookie,
    teams: ['#d3284a', '#f08a2c', '#3f7fd6', '#3aa76c', '#9a5fd0', '#2fb0a8'],
    wood: '#d8a05e',
    woodLight: '#ecc084',
    woodDark: '#6b3a20',
    iron: '#4a2819',
    boats: ['#d3284a', '#46b79a', '#f3b23f', '#9a5fd0'],
    fir: '#58b98a',
    firDark: '#3f9f78',
    mint: '#58b98a',
    floss: [['#ffc4d8', '#ffaeca'], ['#e2c4f4', '#d3aeec'], ['#ffd3cf', '#ffbdbd'], ['#cfe6f7', '#b7d8f2']],
    drops: ['#58b98a', '#f3b23f', '#e8436a', '#46b7c4'],
    sweets: ['#e0294c', '#ffc53d', '#3fb98a', '#ffffff', '#4f9be0', '#f58ab0'],
    bark: '#5b301c',
    lampGlow: '#ffd968',
    bulb: '#ffe9ae',
    treeBulbs: ['#ffe9ae', '#ffd0dc', '#ffe9ae'],
    baubles: ['#e0294c', '#ffc53d', '#ffffff', '#4f9be0'],
    coats: ['#d3284a', '#3f8fd0', '#f3b23f', '#3aa76c', '#9a5fd0', '#f0803c', '#46b7c4', '#f58ab0'],
    skin: ['#c58244', '#ad692f', '#96562a', '#d59a56', '#7d4422'],
    room: ['#ffe9a0', '#ffc759', '#f59a37'],
    glass: ['#d78aa2', '#b56a8c', 'rgba(255,255,255,.4)'],
    kerb: ['#d3203f', '#fffaf2'],
    pads: {
      start: ['#fffaf0', '#5b301c'],
      boost: ['#35ad6f', '#fffaf2'],
      penalty: ['#dc2f48', '#fffaf2'],
      radio: ['#3b8ede', '#fffaf2'],
      hazard: ['#f7bb34', '#5b301c'],
      drs: ['#1fb0a6', '#fffaf2'],
      quiz: ['#9a5cd2', '#fffaf2'],
    },
    track: '#5a3322',
    pitLane: '#7a4a30',
    water: '#46b9d6',
    rink: '#cfeaf4',
    litShare: 0.78,
  };
  static look = {
    ...TownWorld.look,
    camOverview: 20.5,
    sunElev: 31,
    sunAzim: 217,
    sunIntensity: 2.3,
    sunColor: '#ffd8b2',
    shadow: 0.9,
    hemiSky: '#d2aef0',
    hemiGround: '#a56f98',
    hemiIntensity: 1.5,
    envIntensity: 0.55,
    envGround: '#8a5a80',
    envLamp: '#ffd9a0',
    envLampPower: 4,
    flakes: { n: 700, size: 0.06, color: '#fff6ee', opacity: 0.85, speed: 0.8 },
    exposure: 0.98,
    bloom: 0.07,
    bloomRadius: 0.6,
    bloomThreshold: 0.98,
    toneMapping: 'neutral',
    saturation: 1.06,
    contrast: 1.04,
    vignette: 0.14,
    fogColor: '#c67ba8',
    fogNear: 150,
    fogFar: 760,
    lamp: 1.05,
    glow: 1.15,
    wrap: 0.45,
    flood: 0.3,
    startLights: 0.95,
  };

  skyColors() {
    return {
      stops: [[0, '#ffc9a0'], [0.03, '#ff9f98'], [0.075, '#d86b9c'], [0.15, '#9d4c97'], [0.34, '#643284'], [1, '#38215f']],
      glow: '#ffc890',
      glowPower: 0.2,
      stars: 0.8,
      moonAt: [-0.42, 0.2, -0.88],
    };
  }
  lightOptions() {
    return { reach: 0.95, colors: { lamp: '#ffd27a', window: '#ffc266', shop: '#ffcb78', rink: '#e6f4ff' }, power: { lamp: 0.9, window: 0.9, shop: 0.9, rink: 0.6 } };
  }

  // ------------------------------------------------------------------ surfaces
  hooks() {
    return {
      decl: `float gB;`,
      albedo: /* glsl */ `
        vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-4);
        vec2 q = abs(wn.y) > 0.7 ? vWP.xz : vec2(dot(vWP.xz, t), vWP.y);
        float fw = max(fwidth(q.x), fwidth(q.y));
        float near = 1.0 - smoothstep(0.02, 0.11, fw);
        gB = 0.0;
        if (kind == 8.0 || kind == 3.0 || kind == 5.0) {
          // biscuit: little air holes, baked darker towards its edges
          vec4 d = texture2D(uDetail, q * 0.8);
          float hole = smoothstep(0.34, 0.24, d.r) * near;
          diffuseColor.rgb *= 0.9 + 0.2 * texture2D(uDetail, q * 0.11).g;
          diffuseColor.rgb *= 1.0 - 0.3 * hole;
          if (kind != 5.0) diffuseColor.rgb *= mix(vec3(0.72, 0.58, 0.46), vec3(1.0), smoothstep(0.55, 1.0, vAux.x));
          gB = -hole * 0.02 + d.g * 0.012 * near;
          if (kind == 3.0) {
            // here and there a brick, piped in icing
            vec2 b = q * vec2(0.62, 1.25);
            b.x += 0.5 * mod(floor(b.y), 2.0);
            vec2 f = abs(fract(b) - 0.5) * vec2(1.6, 0.8);
            float e = abs(max(f.x - 0.58, f.y - 0.2));
            float aa = max(fw * 0.7, 0.012);
            float line = (1.0 - smoothstep(0.045, 0.045 + aa, e)) * step(0.72, hash12(floor(b))) * (1.0 - smoothstep(0.2, 0.5, fw));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.94, 0.88), line);
          }
        } else if (kind == 2.0) {
          // wafer: a waffle grid pressed into it
          vec2 f = abs(fract(q * 2.3) - 0.5);
          float ridge = smoothstep(0.3, 0.42, max(f.x, f.y));
          float k = 1.0 - smoothstep(0.08, 0.24, fw);
          diffuseColor.rgb *= mix(1.0, mix(0.8, 1.1, ridge), k);
          gB = ridge * 0.05 * k;
        } else if (kind == 11.0) {
          // sponge fingers side by side
          float x = fract(q.x * 1.15) - 0.5;
          float k = 1.0 - smoothstep(0.1, 0.4, fw);
          diffuseColor.rgb *= mix(1.0, 0.72 + 0.34 * sqrt(max(0.0, 1.0 - 4.0 * x * x)), k);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.93, 0.84), 0.3 * smoothstep(0.55, 0.7, texture2D(uDetail, q * 0.9).r) * near);
        } else if (kind == 10.0) {
          // grains of sugar
          float s = texture2D(uDetail, q * 1.7 + wn.xz).r;
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.94 + 0.12 * s), vec3(1.0), smoothstep(0.62, 0.74, s) * 0.55 * near);
        }`,
      rough: /* glsl */ `if (kind == 7.0) roughnessFactor = mix(0.55, 0.22, vAux.z); if (kind == 8.0) roughnessFactor = 0.86;`,
      normal: /* glsl */ `if (gB != 0.0) normal = bumpNormal(normal, -vViewPosition, gB);`,
      light: /* glsl */ `
        // icing glows a little from inside: its shadows are never grey
        if (kind == 7.0 || kind == 1.0) reflectedLight.indirectDiffuse += material.diffuseColor * vec3(0.12, 0.065, 0.08) * (0.35 + 0.65 * open);`,
    };
  }
  groundHooks() {
    return {
      decl: /* glsl */ `
        uniform sampler2D uSurf;
        float gPave, gCrumb, gBump;
        /** Broken biscuit: x how high the crumb here stands, y its own shade. */
        vec2 crumbs(vec2 p) {
          vec2 c = floor(p);
          vec2 f = p - c;
          vec2 best = vec2(0.0, 0.5);
          for (int j = -1; j <= 1; j++)
            for (int i = -1; i <= 1; i++) {
              vec2 g = vec2(i, j);
              float r = hash12(c + g);
              vec2 d = g + vec2(r, hash12(c + g + 17.3)) - f;
              float a = fract(r * 23.7) * 1.4 - 0.7;
              float h = 1.0 - max(abs(d.x + d.y * a), abs(d.y - d.x * a)) / (0.28 + 0.42 * fract(r * 17.1));
              if (h > best.x) best = vec2(h, fract(r * 31.7));
            }
          return best;
        }`,
      albedo: /* glsl */ `
        vec4 S = texture2D(uSurf, fieldUv(vWP.xz));
        vec4 d1 = texture2D(uDetail, vWP.xz * 0.045);
        vec4 d2 = texture2D(uDetail, vWP.xz * 0.5);
        float fw = fwidth(vWP.x) + fwidth(vWP.z);
        float near = 1.0 - smoothstep(0.05, 0.25, fw);
        // squares are paved with biscuits set in icing, streets and paths are crumbs, the rest is icing
        float e = S.b;
        float str = S.r;
        gPave = smoothstep(0.47, 0.53, e) * smoothstep(0.86, 0.95, wn.y);
        gCrumb = max(smoothstep(0.4, 0.6, str + (d2.g - 0.5) * 0.3), smoothstep(0.36, 0.62, S.g + (d2.g - 0.5) * 0.45)) * (1.0 - gPave) * smoothstep(0.8, 0.95, wn.y);
        // icing, spread with a knife
        float knife = texture2D(uDetail, vec2(dot(vWP.xz, vec2(0.8, 0.6)) * 0.016, dot(vWP.xz, vec2(-0.6, 0.8)) * 0.085) + d1.g * 0.05).g;
        vec3 sugar = vec3(1.0, 0.955, 0.94) * (0.93 + 0.08 * d1.g) * (0.95 + 0.1 * knife);
        vec2 bit = vec2(0.4, 0.5);
        if (near > 0.0 && gCrumb > 0.0) {
          vec2 b1 = crumbs(vWP.xz * 3.4);
          vec2 b2 = crumbs(vWP.xz * 7.1 + 3.3);
          bit = mix(bit, b1.x > 0.12 ? b1 + vec2(0.25, 0.0) : b2 * vec2(0.6, 1.0), near);
        }
        vec3 crumb = mix(vec3(0.41, 0.19, 0.075), vec3(0.72, 0.43, 0.2), bit.y) * mix(0.55, 1.0, smoothstep(0.0, 0.32, bit.x));
        const float SIDE = 2.1;
        vec2 g = vWP.xz / SIDE;
        vec2 id = floor(g);
        vec2 f = (fract(g) - 0.5) * SIDE;
        vec2 af = abs(f);
        // rounded corners: distance in from the edge of the biscuit
        vec2 q = af - (SIDE * 0.5 - 0.42);
        float edge = 0.42 - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
        float aa = 0.02 + fw * 0.6;
        float slab = smoothstep(0.1, 0.1 + aa, edge);
        float r1 = hash12(id + 0.5);
        vec3 bake = mix(vec3(0.41, 0.165, 0.052), vec3(0.6, 0.29, 0.105), fract(r1 * 7.3)) * (0.9 + 0.2 * d2.g);
        bake *= mix(0.62, 1.0, smoothstep(0.1, 0.32, edge));
        bake *= 1.0 - 0.35 * smoothstep(0.33, 0.22, texture2D(uDetail, vWP.xz * 0.8).r) * near;
        // on some of them someone has piped a star or a ring of dots
        float pattern = 0.0;
        if (fw < 0.12) {
          float r = length(f);
          float a = atan(f.y, f.x);
          float wx = 0.035;
          if (r1 > 0.86) {
            float k = abs(fract(a / 6.2832 * 6.0) - 0.5) / 6.0 * 6.2832 * r;
            float arm = 3.14159 / 6.0 * r - k;
            pattern = (1.0 - smoothstep(wx, wx + aa, arm)) * step(r, 0.66);
            pattern = max(pattern, (1.0 - smoothstep(wx, wx + aa, abs(r - 0.34 - 0.06 * cos(a * 6.0)))));
          } else if (r1 > 0.72) {
            float k = (fract(a / 6.2832 * 10.0) - 0.5) / 10.0 * 6.2832 * 0.55;
            pattern = 1.0 - smoothstep(0.07, 0.07 + aa, length(vec2(k, r - 0.55)));
            pattern = max(pattern, 1.0 - smoothstep(0.1, 0.1 + aa, r));
          }
        }
        vec3 joint = vec3(1.0, 0.93, 0.89);
        vec3 paved = mix(joint, mix(bake, joint, pattern), slab);
        diffuseColor.rgb = mix(mix(sugar, crumb, gCrumb * 0.92), paved, gPave);
        float rim = smoothstep(0.3, 0.47, e) * (1.0 - smoothstep(0.47, 0.53, e));
        gBump = mix((knife * 0.3 + d2.g * 0.02) * (1.0 - gCrumb) + min(bit.x, 0.5) * 0.1 * gCrumb * near, slab * 0.05 + pattern * 0.03, gPave) * (1.0 - smoothstep(0.1, 0.4, fw)) + rim * 0.12;`,
      rough: `roughnessFactor = mix(0.8, 0.88, gPave * slab);`,
      normal: `normal = bumpNormal(normal, -vViewPosition, gBump);`,
      light: `reflectedLight.indirectDiffuse += material.diffuseColor * vec3(0.09, 0.05, 0.065) * (1.0 - gPave) * (0.35 + 0.65 * open);`,
    };
  }
  trackHooks({ pit = false } = {}) {
    return {
      decl: `float tLine;`,
      albedo: /* glsl */ `
        float x = vUv.x * 2.0 - 1.0;
        // chocolate, spread along the road with a palette knife
        float s1 = texture2D(uDetail, vec2(vUv.x * 0.5, vUv.y * 0.008)).g;
        float s2 = texture2D(uDetail, vec2(vUv.x * 1.7, vUv.y * 0.03)).a;
        diffuseColor.rgb *= 0.8 + 0.36 * s1 + 0.05 * s2;
        // lines of icing, piped by hand
        float wob = (texture2D(uDetail, vec2(0.3 + x * 0.1, vUv.y * 0.04)).g - 0.5) * 0.02;
        float d = abs(abs(x) + wob - ${pit ? '0.84' : '0.85'});
        float w = ${pit ? '0.05' : '0.034'};
        tLine = lineOpen * (1.0 - smoothstep(w - 0.004, w + fwidth(x), d));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${pit ? 'vec3(1.0, 0.62, 0.16)' : 'vec3(1.0, 0.93, 0.88)'}, tLine);
        float hump = sqrt(max(0.0, 1.0 - d * d / (w * w))) * lineOpen;`,
      rough: `roughnessFactor = mix(0.26 + 0.16 * s1, 0.42, tLine);`,
      normal: `normal = bumpNormal(normal, -vViewPosition, hump * 0.07 + s2 * 0.006 + s1 * 0.09);`,
    };
  }
  waterHooks() {
    return {
      albedo: /* glsl */ `
        // blue jelly, with swirls of cream stirred in
        float n = texture2D(uDetail, vWP.xz * vec2(0.012, 0.05) + vec2(uTime * 0.003, 0.0)).g;
        float m = texture2D(uDetail, vWP.xz * vec2(0.03, 0.1) + n * 0.4).g;
        float off = abs(vUv.x * 2.0 - 1.0);
        diffuseColor.rgb *= 0.75 + 0.5 * m;
        float swirl = smoothstep(0.045, 0.01, abs(fract(m * 5.0 + n * 3.0) - 0.5)) * smoothstep(0.3, 0.6, n);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.97, 1.0), max(swirl * 0.7, smoothstep(0.86, 0.94, off + (m - 0.5) * 0.2) * 0.85));`,
      rough: `roughnessFactor = 0.1;`,
      normal: `normal = bumpNormal(normal, -vViewPosition, m * 0.3);`,
    };
  }
  iceHooks() {
    return {
      albedo: /* glsl */ `
        vec2 q = vWP.xz;
        float m = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          vec2 c = q - vec2(-35.5 + sin(fi * 2.4) * 9.0, 3.2 + cos(fi * 3.1) * 6.0);
          float r = length(c) * (0.7 + fi * 0.13);
          m = max(m, smoothstep(0.94, 1.0, abs(fract(r) * 2.0 - 1.0)) * smoothstep(0.48, 0.62, texture2D(uDetail, vec2(atan(c.y, c.x) * 0.24, floor(r) * 0.17)).g));
        }
        diffuseColor.rgb *= 0.93 + 0.12 * texture2D(uDetail, q * 0.05).g;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), m * 0.8 * (1.0 - smoothstep(0.03, 0.22, fwidth(q.x))));`,
      rough: `roughnessFactor = 0.13;`,
    };
  }
  pictures() {
    // melted sugar: amber, with icing bars and a shape piped on some
    const pane = (g, w, h, C, tone = 0) => {
      const l = g.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, h * 0.8);
      const T = [C.room, ['#ffdf9a', '#ffb347', '#ee8230'], ['#ffd9dc', '#ff9fae', '#e2637f']][tone];
      l.addColorStop(0, T[0]);
      l.addColorStop(0.55, T[1]);
      l.addColorStop(1, T[2]);
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
      // bubbles in the sugar
      g.fillStyle = 'rgba(255,255,255,.35)';
      for (let k = 0; k < 7; k++) {
        g.beginPath();
        g.arc(w * noise(k * 3.3, 1), h * noise(k * 5.1, 7), 2 + 3 * noise(k, 4), 0, TAU);
        g.fill();
      }
    };
    const icing = (g, w, C, pts) => {
      g.strokeStyle = C.icing;
      g.lineWidth = w * 0.085;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    };
    const cross = (g, w, h, C, y = 0.4) => {
      icing(g, w, C, [[w / 2, 0], [w / 2, h]]);
      icing(g, w, C, [[0, h * y], [w, h * y]]);
    };
    const heart = (g, x, y, s, c) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x, y + s);
      g.bezierCurveTo(x - s * 1.5, y, x - s * 0.8, y - s, x, y - s * 0.35);
      g.bezierCurveTo(x + s * 0.8, y - s, x + s * 1.5, y, x, y + s);
      g.fill();
    };
    return {
      win0: (g, w, h, C) => (pane(g, w, h, C), cross(g, w, h, C)),
      win1: (g, w, h, C) => {
        pane(g, w, h, C, 1);
        starShape(g, w / 2, h / 2, w * 0.4, w * 0.18, 6, C.icing);
      },
      win2: (g, w, h, C) => {
        pane(g, w, h, C);
        icing(g, w, C, [[0, h * 0.5], [w * 0.5, h * 0.2], [w, h * 0.5], [w * 0.5, h * 0.8], [0, h * 0.5]]);
      },
      win3: (g, w, h, C) => {
        pane(g, w, h, C, 2);
        heart(g, w / 2, h / 2, w * 0.27, C.icing);
      },
      win4: (g, w, h, C) => (pane(g, w, h, C, 1), cross(g, w, h, C, 0.5)),
      win5: (g, w, h, C) => (pane(g, w, h, C), icing(g, w, C, [[0, h * 0.34], [w, h * 0.34]]), icing(g, w, C, [[0, h * 0.67], [w, h * 0.67]])),
      dark: (g, w, h, C) => {
        rect(g, 0, 0, w, h, C.glass[1]);
        circle(g, w * 0.3, h * 0.25, w * 0.5, C.glass[0]);
        cross(g, w, h, C);
      },
      cane: (g, w, h, C) => {
        rect(g, 0, 0, w, h, C.icing);
        g.fillStyle = C.kerb[0];
        for (let k = -1; k <= 1; k++) {
          g.beginPath();
          g.moveTo(k * w, 0);
          g.lineTo(k * w + w * 0.5, 0);
          g.lineTo(k * w + w * 1.5, h);
          g.lineTo(k * w + w, h);
          g.fill();
        }
      },
    };
  }

  // ------------------------------------------------------------------ beyond the town
  buildHorizon(board) {
    // hills of whipped cream
    const hill = (z, y1, dy, top, foot, seed, wood = null) => {
      const n = 260;
      const a = new THREE.Color(top);
      const b = new THREE.Color(foot);
      const pos = [];
      const col = [];
      const idx = [];
      const land = (x) => {
        const q = x / 34 + seed * 3.7;
        const f = q - Math.floor(q);
        return y1 + dy * (noise(x * 0.007 + seed * 9, seed) - 0.5) * 2 + dy * 0.3 * Math.sqrt(Math.max(0, 1 - (f * 2 - 1) ** 2));
      };
      for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * 1600;
        const y = land(x);
        pos.push(x, -8, z, x, y - dy * 0.9 - 3, z, x, y, z);
        col.push(b.r, b.g, b.b, b.r, b.g, b.b, a.r, a.g, a.b);
        if (i < n) for (const k of [i * 3, i * 3 + 1]) idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
      m.userData.lab = 'sky';
      board.scene.add(m);
      if (wood) for (const [x, foot, tip, w] of woods({ land, floor: (x) => this.plan.floor(x, z), seed, ...wood })) trees.push([x, foot, z + 0.5 + trees.length * 0.004, tip - foot, w]);
    };
    const trees = [];
    hill(-226, 11, 4, '#fbdfe6', '#d9a0c4', 1, { size: [3.6, 9.5], step: 0.5, open: 0.42, wide: 0.33 });
    hill(-310, 21, 8, '#f0bdd2', '#c583b4', 2, { size: [3.6, 9], step: 0.55, open: 0.46, wide: 0.33 });
    hill(-420, 35, 13, '#dd9cc2', '#b271a9', 3);
    // iced biscuit trees along them, flat as the props on a stage
    const wood = new THREE.Mesh(
      stamp(this.atlas.white, (p) => {
        for (const [x, y, z, h, half] of trees) {
          const far = z < -260;
          for (let k = 0; k < 3; k++) {
            const w = half * (1 - k * 0.22);
            const y0 = y + h * (0.06 + k * 0.27);
            p.ink(far ? '#f3c9d8' : '#fbe3e8').poly([[x - w, y0], [x + w, y0], [x, y0 + h * 0.44]], z + k * 0.1);
            p.ink(far ? (k % 2 ? '#a88fae' : '#9c86a8') : k % 2 ? '#86a99c' : '#789d92').poly([[x - w * 0.86, y0 + h * 0.035], [x + w * 0.86, y0 + h * 0.035], [x, y0 + h * 0.42]], z + k * 0.1 + 0.05);
          }
        }
      }),
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }),
    );
    wood.userData.lab = 'sky';
    board.scene.add(wood);
    // clouds of candyfloss all the way round
    const R = rng(9);
    const g = stamp(this.atlas.white, (p) => {
      for (let k = 0; k < 15; k++) {
        const a = (k / 15) * TAU + R() * 0.2;
        const far = 420;
        const s = 13 + R() * 15;
        p.at(Math.cos(a) * far, 62 + R() * 66, Math.sin(a) * far, { ry: -a - Math.PI / 2, s }, () => {
          for (let i = 0; i < 7; i++) {
            const x = (i - 3) * 0.72 + (R() - 0.5) * 0.3;
            const r = 0.95 - Math.abs(i - 3) * 0.17 + R() * 0.2;
            p.ink(R() < 0.5 ? '#ffd3dc' : '#ffe3dd', { kind: KIND.icing });
            p.at(x, r * 0.32, (R() - 0.5) * 0.4, { sy: 0.78 }, (q) => q.ball(r, 12, { shade: (y) => mix(0.72, 1, clamp(y / r + 0.6)) }));
          }
        });
      }
    });
    const clouds = new THREE.Mesh(g, this.material);
    clouds.userData.lab = 'sky';
    clouds.frustumCulled = false;
    board.scene.add(clouds);
    board.updaters.push(() => (clouds.rotation.y = sceneryTime.value * 0.002));
  }

  /** Fireworks: handfuls of sugar strands. */
  showStyle() {
    return {
      geometry: new THREE.CapsuleGeometry(0.5, 1.9, 2, 6),
      material: strands(),
      rod: true,
      power: 1,
      size: 2.7,
      spread: 1.2,
      density: 1,
      flash: 0.06,
      kinds: ['peony', 'double'],
      colors: ['#e0294c', '#ffc53d', '#3fb98a', '#ffffff', '#4f9be0', '#f0803c'],
      gold: '#ffd35a',
    };
  }
}
