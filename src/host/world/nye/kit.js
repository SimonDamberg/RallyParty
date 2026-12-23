// The town's builders: houses, landmarks, trees, people, the market, the rink and the
// circuit's own furniture, drawn with a Pen. The basic pieces at the top (a wall, a
// trim, snow on a flat top, a roof, a window) are what gives a look its character: a
// look extends this class, changes those (and its palette), and the whole town follows.
//
// The defaults here are soft and rounded, with thick snow (the film look).
import * as THREE from 'three';
import { KIND, stamp } from './pen.js';
import { STOREY } from './plan.js';
import { clamp, mix, noise, pick, rng, smooth } from './util.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

export class Kit {
  constructor({ pen, atlas, plan, colors }) {
    this.p = pen;
    this.atlas = atlas;
    this.plan = plan;
    this.C = colors;
    this.snowT = 0.26; // how thick snow lies on the roofs
    this.icicles = true;
    this.sill = true;
  }

  /** Draw with another pen for a while (for things stamped on their own). */
  on(pen, fn) {
    const was = this.p;
    this.p = pen;
    fn(pen);
    this.p = was;
  }

  // ==================================================================== basic pieces
  /** A big plain mass (walls): darker at the foot and under the eaves. */
  wall(w, h, d, color, o = {}) {
    this.p.ink(color, { kind: o.kind ?? 0, glow: o.glow ?? 0 }).box(w, h, d, { foot: 0.55, head: 0.72, footH: 0.9, headH: 0.55, skip: 'd', ...o });
  }
  /** A small block with softened edges: trims, steps, furniture. */
  block(w, h, d, color, o = {}) {
    this.p.ink(color, { kind: o.kind ?? 0, glow: o.glow ?? 0, gloss: o.gloss ?? 0 }).box(w, h, d, { bevel: o.bevel ?? Math.min(0.05, w / 5, h / 5, d / 5), ...o });
  }
  /** A light moulding on a building (cornice, band, corner strip). */
  trim(w, h, d, o = {}) {
    this.p.ink(o.color ?? this.C.trim).box(w, h, d, { skip: 'd', ...o });
  }
  /** Snow lying on a flat top. */
  snowOn(w, d, t, o = {}) {
    this.p.ink(this.C.snow, { kind: KIND.snow }).cap(w, d, t, o);
  }
  rod(a, b, r, color, o = {}) {
    this.p.ink(color, o).tube([a, b], r, o.seg ?? 6);
  }
  orb(x, y, z, r, color, o = {}) {
    this.p.ink(color, o);
    this.p.at(x, y, z, { sy: o.sy ?? 1 }, (p) => p.ball(r, o.seg ?? 10, o));
  }
  turned(profile, color, o = {}) {
    this.p.ink(color, o).lathe(profile, o.seg ?? 16, o);
  }
  bulb(x, y, z, r = 0.07, color = this.C.bulb) {
    this.p.ink(color, { glow: 1 });
    this.p.at(x, y, z, 0, (p) => p.ball(r, 6));
  }

  /**
   * A pitched roof, ridge along x, standing on the walls' top (y = 0): w long, run = half the
   * depth, rise to the ridge. joinL / joinR: a neighbour stands there (no overhang).
   */
  roof(w, run, rise, { over = 0.3, joinL = false, joinR = false, color = this.C.roofs[0], snow = this.snowT, wall = null, seed = 1, lod = 2 } = {}) {
    const p = this.p;
    const slope = rise / run;
    const oL = joinL ? 0 : 0.18;
    const oR = joinR ? 0 : 0.18;
    const x0 = -w / 2 - oL;
    const x1 = w / 2 + oR;
    const ze = run + over;
    const ye = -over * slope;
    const t = 0.12;
    // gable ends
    if (wall) {
      p.ink(wall);
      if (!joinR) p.tri3([w / 2, 0, run], [w / 2, 0, -run], [w / 2, rise, 0], [0.8, 0.8, 0.8]);
      if (!joinL) p.tri3([-w / 2, 0, -run], [-w / 2, 0, run], [-w / 2, rise, 0], [0.8, 0.8, 0.8]);
    }
    // the slabs: eaves, undersides and edges (their tops lie under the snow)
    p.ink(color);
    for (const s of [1, -1]) {
      const a = [s > 0 ? x0 : x1, ye, s * ze];
      const b = [s > 0 ? x1 : x0, ye, s * ze];
      p.quad(a, b, [b[0], ye + t, s * ze], [a[0], ye + t, s * ze]);
      p.quad([a[0], 0 - 0.001, s * run], [b[0], 0 - 0.001, s * run], b, a, null, [0.35, 0.35, 0.6, 0.6]);
      p.quad([a[0], ye + t, s * ze], [b[0], ye + t, s * ze], [b[0], rise + t, 0], [a[0], rise + t, 0]);
      for (const [x, join, d] of [[x1, joinR, 1], [x0, joinL, -1]])
        if (!join) {
          const q = [[x, ye, s * ze], [x, rise, 0], [x, rise + t, 0], [x, ye + t, s * ze]];
          if (s * d > 0) p.quad(q[0], q[1], q[2], q[3]);
          else p.quad(q[3], q[2], q[1], q[0]);
        }
    }
    this.snowRoof(x0, x1, ze, ye + t, rise + t, { snow, seed, lod });
  }
  /** A quilt of snow over both slopes, rolling over the eaves. */
  snowRoof(x0, x1, ze, ye, yr, { snow, seed = 1, lod = 2 }) {
    const p = this.p;
    const L = Math.hypot(ze, yr - ye);
    const dz = ze / L; // down the slope
    const dy = (ye - yr) / L;
    const T = snow;
    // across the roof: [distance down the slope from the ridge, height above it, extra out]
    const side = lod > 1
      ? [[L, 0], [L + 0.07, T * 0.2], [L + 0.09, T * 0.55], [L + 0.02, T * 0.9], [L - 0.22, T * 1.04], [L * 0.52, T], [L * 0.12, T * 0.98]]
      : [[L, 0], [L + 0.08, T * 0.5], [L - 0.15, T], [L * 0.12, T]];
    const line = [...side.map(([s, h]) => [s, h, 1]), [0, T * 1.12, 0], ...side.slice().reverse().map(([s, h]) => [s, h, -1])];
    const w = x1 - x0;
    const e = Math.min(0.14, w / 6);
    const mids = lod > 1 ? Math.max(2, Math.round(w / 1.3)) : 1;
    const U = [0, e * 0.3, e, ...Array.from({ length: mids - 1 }, (_, i) => ((i + 1) / mids) * w), w - e, w - e * 0.3, w];
    p.ink(this.C.snow, { kind: KIND.snow });
    p.sheet(
      U,
      line.map((_, i) => i),
      (u, v) => {
        const [s, h, sg] = line[v];
        const m = Math.min(u, w - u);
        const k = m >= e ? 1 : Math.sqrt(1 - (1 - m / e) ** 2);
        const n = 0.8 + 0.42 * noise(u * 0.9 + seed * 3.1, s * 0.8 + sg * 5);
        const hh = h * k * n;
        const ss = s > L ? L + (s - L) * k * n : s;
        return [x0 + u, yr + ss * dy + hh * (dz), sg * (ss * dz - hh * dy)];
      },
      { shade: (u, v) => (line[v][1] === 0 ? 0.7 : 1) },
    );
  }

  /** A window: a frame set into the wall, the picture of the lit room behind it, a snowy sill. */
  window(x, y, z, w, h, pic, { glow = 0.95, frame = this.C.trim, lod = 2, sill = this.sill } = {}) {
    if (pic === 'lancet' || pic === 'louvre' || pic === 'rose') return this.arch(x, y, z, w, h, pic, { glow, frame, round: pic === 'rose' });
    const p = this.p;
    const uv = this.atlas.get(pic);
    const f = 0.085;
    if (lod < 2) {
      p.ink(frame).picture(x, y, z + 0.02, w + f * 2, h + f * 2, null);
      p.ink('#ffffff', { glow }).picture(x, y, z + 0.035, w, h, uv);
      return;
    }
    const X0 = x - w / 2;
    const X1 = x + w / 2;
    const Y0 = y - h / 2;
    const Y1 = y + h / 2;
    const o = z + 0.11; // front of the frame
    const i = z + 0.012; // the glass
    p.ink(frame);
    // the ring, its outer edges and the reveal
    p.quad([X0 - f, Y0 - f, o], [X1 + f, Y0 - f, o], [X1, Y0, o], [X0, Y0, o]);
    p.quad([X1 + f, Y0 - f, o], [X1 + f, Y1 + f, o], [X1, Y1, o], [X1, Y0, o]);
    p.quad([X1 + f, Y1 + f, o], [X0 - f, Y1 + f, o], [X0, Y1, o], [X1, Y1, o]);
    p.quad([X0 - f, Y1 + f, o], [X0 - f, Y0 - f, o], [X0, Y0, o], [X0, Y1, o]);
    p.quad([X0 - f, Y0 - f, z], [X0 - f, Y0 - f, o], [X0 - f, Y1 + f, o], [X0 - f, Y1 + f, z]);
    p.quad([X1 + f, Y0 - f, o], [X1 + f, Y0 - f, z], [X1 + f, Y1 + f, z], [X1 + f, Y1 + f, o]);
    p.quad([X0 - f, Y1 + f, o], [X1 + f, Y1 + f, o], [X1 + f, Y1 + f, z], [X0 - f, Y1 + f, z]);
    const S = [0.7, 0.45, 0.45, 0.7];
    p.quad([X0, Y0, o], [X0, Y0, i], [X0, Y1, i], [X0, Y1, o], null, S);
    p.quad([X1, Y0, i], [X1, Y0, o], [X1, Y1, o], [X1, Y1, i], null, [0.45, 0.7, 0.7, 0.45]);
    p.quad([X0, Y1, i], [X1, Y1, i], [X1, Y1, o], [X0, Y1, o], null, [0.35, 0.35, 0.6, 0.6]);
    p.ink('#ffffff', { glow }).picture(x, y, i, w, h, uv);
    if (sill) {
      p.ink(frame).box(w + 0.26, 0.07, 0.17, { x, y: Y0 - f - 0.05, z: z + 0.085, skip: 'bd' });
      p.ink(this.C.snow, { kind: KIND.snow }).cap(w + 0.24, 0.17, 0.07, { x, y: Y0 - f + 0.02, z: z + 0.09 });
    }
  }

  /** A pointed-arch window (or, with round, a rose) in a stone surround. */
  arch(x, y, z, w, h, pic, { glow = 1, frame = this.C.stoneLight, round = false } = {}) {
    const p = this.p;
    const uv = this.atlas.get(pic);
    const line = (W, H) => {
      if (round) return Array.from({ length: 28 }, (_, i) => [Math.cos((i / 28) * TAU) * (W / 2), Math.sin((i / 28) * TAU) * (H / 2)]);
      // two arcs, each centred on the other side's spring point
      const s = H / 2 - W * 0.866;
      const out = [[-W / 2, -H / 2], [W / 2, -H / 2]];
      for (let i = 0; i <= 5; i++) out.push([-W / 2 + W * Math.cos((i / 5) * (Math.PI / 3)), s + W * Math.sin((i / 5) * (Math.PI / 3))]);
      for (let i = 4; i >= 0; i--) out.push([-out[2 + i][0], out[2 + i][1]]);
      return out;
    };
    const f = Math.min(0.34, w * 0.16);
    const A = line(w, h);
    const B = line(w + f * 2, h + f * 2);
    const n = A.length;
    p.at(x, y, z, 0, () => {
      p.ink('#ffffff', { glow });
      const i0 = p.c.n;
      for (const [a, b] of A) p.vert(a, b, -0.05, 0, 0, 1, uv.u0 + (a / w + 0.5) * (uv.u1 - uv.u0), uv.v0 + (b / h + 0.5) * (uv.v1 - uv.v0));
      for (let i = 1; i < n - 1; i++) p.tri(i0, i0 + i, i0 + i + 1);
      p.ink(frame);
      const o = 0.16;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        p.quad([...B[i], o], [...B[j], o], [...A[j], o], [...A[i], o]);
        p.quad([...A[i], o], [...A[j], o], [...A[j], -0.05], [...A[i], -0.05], null, [0.75, 0.75, 0.4, 0.4]);
        p.quad([...B[j], o], [...B[i], o], [...B[i], 0], [...B[j], 0], null, [1, 1, 0.7, 0.7]);
      }
    });
  }

  /** Which picture goes in a window: mostly lit rooms, now and then a star or a candlestick, some dark. */
  winPic(R, lit = this.C.litShare ?? 0.68) {
    const r = R();
    if (r > lit) return ['dark', 0.05];
    const list = this.C.litWindows;
    return [list[Math.floor((r / lit) * list.length)], 0.82 + R() * 0.18];
  }

  // ==================================================================== houses
  house(h) {
    const { p, C } = this;
    const R = rng(h.seed);
    const { w: W, d: D, floors: F, h: H, detail: lod } = h;
    const wall = C.walls[h.hue % C.walls.length];
    const roof = C.roofs[(h.hue * 7 + h.floors) % C.roofs.length];
    p.at(h.x, h.y, h.z, h.ry, () => {
      const zf = D / 2;
      // the foot goes down into the slope
      const deep = h.deep ?? 2;
      this.wall(W + (lod > 1 ? 0.08 : 0), 0.45 + deep, D + 0.08, C.plinth, { y: -deep, skip: 'du', foot: 0.5, head: 0.9 });
      const skip = 'd' + 'u' + (h.joinL ? '' : '') + (lod === 0 ? 'b' : '');
      this.wall(W, H - 0.4, D, wall, { y: 0.4, skip });
      // --- windows, storey by storey
      const cols = Math.max(2, Math.round(W / 1.36));
      const step = W / cols;
      const ww = Math.min(0.7, step * 0.54);
      const shop = h.shop && lod > 1;
      const door = shop ? cols - 1 : Math.floor(R() * cols);
      for (let f = shop ? 1 : 0; f < F; f++) {
        const y = 0.45 + f * STOREY + 0.95;
        for (let c = 0; c < cols; c++) {
          const x = (c - (cols - 1) / 2) * step;
          if (f === 0 && c === door && lod > 0) continue;
          const [pic, glow] = this.winPic(R);
          this.window(x, y, zf, ww, f === F - 1 && F > 2 ? 0.86 : 1.08, pic, { glow, lod });
          if (lod > 0 && R() < 0.9) p.at(0, 0, 0, Math.PI, () => {
            const [bp, bg] = this.winPic(R, 0.6);
            this.window(-x, y, zf, ww, 1.0, bp, { glow: bg, lod: 1 });
          });
        }
      }
      // windows in the free ends
      for (const [free, sd] of [[!h.joinL, -1], [!h.joinR, 1]])
        if (free && lod > 0)
          p.at(0, 0, 0, sd * Math.PI / 2, () => {
            for (let f = 0; f < F; f++)
              for (const u of [-0.24, 0.24]) {
                const [pic, glow] = this.winPic(R, 0.62);
                this.window(u * D, 0.45 + f * STOREY + 0.95, W / 2, 0.62, 1.0, pic, { glow, lod: Math.min(lod, 2) });
              }
          });
      if (lod > 0) this.houseTrim(h, wall, R);
      if (shop) this.shopFront(h);
      else if (lod > 0) this.door((door - (cols - 1) / 2) * step, zf, pick(R, C.doors), lod);
      // --- the roof
      p.at(0, H, 0, 0, () => this.houseRoof(h, roof, wall, R));
    });
  }
  houseTrim(h, wall, R) {
    const { w: W, d: D, h: H, detail: lod } = h;
    const zf = D / 2;
    this.trim(W + 0.02, 0.17, 0.16, { y: H - 0.17, z: zf + 0.06, skip: 'bd' });
    if (lod < 2) return;
    this.trim(W, 0.1, 0.08, { y: 0.45 + STOREY - 0.06, z: zf + 0.03, skip: 'bd' });
    for (const s of [-1, 1]) this.trim(0.15, H - 0.45, 0.07, { x: s * (W / 2 - 0.075), y: 0.42, z: zf + 0.02, skip: 'bdu', foot: 0.6 });
    // a downpipe on some
    if (R() < 0.4) this.rod([W / 2 - 0.22, 0.3, zf + 0.12], [W / 2 - 0.22, H - 0.2, zf + 0.12], 0.045, this.C.iron);
  }
  houseRoof(h, roof, wall, R) {
    const { w: W, d: D, detail: lod } = h;
    const { p, C } = this;
    const o = { joinL: h.joinL, joinR: h.joinR, color: roof, wall, seed: h.seed % 97, lod };
    if (h.roof === 'front') {
      // the gable faces the street
      const run = W / 2;
      p.at(0, 0, 0, Math.PI / 2, () => this.roof(D, run, h.rise, { ...o, joinL: false, joinR: false, over: 0.12 }));
      if (lod > 0) this.window(0, h.rise * 0.36, D / 2, 0.6, 0.72, pick(R, C.litWindows), { lod });
    } else if (h.roof === 'mansard' && lod > 0) {
      const inset = 0.5;
      const low = h.rise * 0.58;
      p.ink(roof);
      const x0 = -W / 2;
      const x1 = W / 2;
      for (const s of [1, -1]) {
        const a = s > 0 ? x0 : x1;
        const b = s > 0 ? x1 : x0;
        const z0 = s * (D / 2 + 0.12);
        const z1 = s * (D / 2 - inset);
        p.quad([a, -0.02, z0], [b, -0.02, z0], [b, 0.1, z0], [a, 0.1, z0]);
        p.quad([a, 0.1, z0], [b, 0.1, z0], [b, low, z1], [a, low, z1], null, [0.8, 0.8, 1, 1]);
      }
      p.ink(wall);
      for (const [join, s] of [[h.joinR, 1], [h.joinL, -1]]) {
        if (join) continue;
        const x = (s * W) / 2;
        const q = [[x, 0, s * (D / 2)], [x, 0, -s * (D / 2)], [x, low, -s * (D / 2 - inset)], [x, low, s * (D / 2 - inset)]];
        p.quad(...q);
      }
      // a ledge of snow at the foot of the steep part
      p.ink(C.snow, { kind: KIND.snow }).cap(W, 0.2, 0.12, { y: 0.08, z: D / 2 + 0.06 });
      p.at(0, low, 0, 0, () => this.roof(W, D / 2 - inset, h.rise - low, { ...o, over: 0.12 }));
      const n = h.dormers || (W > 5 ? 2 : 1);
      for (let k = 0; k < n; k++) this.dormer(((k + 0.5) / n - 0.5) * W, 0.16, D / 2 - 0.18, 0.86, 1.0, wall, R, lod);
    } else {
      this.roof(W, D / 2, h.rise, o);
      for (let k = 0; k < h.dormers; k++) this.dormer(((k + 0.5) / h.dormers - 0.5) * W * 0.86, 0.34, D / 2 - 0.62, 0.84, 0.95, wall, R, lod);
    }
    if (h.chimney && lod > 0) this.chimney((R() < 0.5 ? -1 : 1) * W * 0.27, h.rise - 0.35, h.roof === 'front' ? -D * 0.2 : 0);
    if (this.icicles && lod > 1 && h.roof !== 'front') {
      p.ink(C.ice, { gloss: 0.8 });
      const n = Math.round(W * 1.6);
      for (let k = 0; k < n; k++) {
        if (R() < 0.45) continue;
        const l = 0.1 + R() * R() * 0.34;
        p.at((k / n - 0.5) * W + 0.2, h.roof === 'mansard' ? 0 : -0.16, D / 2 + (h.roof === 'mansard' ? 0.12 : 0.28), { rx: Math.PI }, (q) => q.cyl(0.032, 0, l, 5));
      }
    }
  }
  dormer(x, y, z, w, h, wall, R, lod) {
    const { p, C } = this;
    p.at(x, y, z, 0, () => {
      this.wall(w, h, 1.3, wall, { z: -0.65, skip: 'dbu', foot: 0.8, head: 0.85 });
      this.window(0, h * 0.5, 0, w * 0.52, h * 0.66, pick(R, C.litWindows), { lod: Math.min(lod, 1) });
      p.at(0, h, -0.6, Math.PI / 2, () => this.roof(1.3, w / 2, 0.34, { over: 0.1, color: C.roofs[0], wall, snow: this.snowT * 0.7, lod: 1 }));
    });
  }
  chimney(x, y, z) {
    const { C } = this;
    this.wall(0.52, 1.25, 0.52, C.brick, { x, y, z, kind: KIND.brick, skip: 'du', foot: 0.8, head: 1 });
    this.block(0.64, 0.12, 0.64, C.stone, { x, y: y + 1.22, z });
    this.snowOn(0.66, 0.66, 0.16, { x, y: y + 1.33, z });
  }
  door(x, z, color, lod = 2) {
    const { p, C } = this;
    const w = 0.82;
    const h = 1.62;
    if (lod < 2) {
      p.ink(C.trim).picture(x, 0.2 + h / 2, z + 0.02, w + 0.2, h + 0.1);
      p.ink(color).picture(x, 0.16 + h / 2, z + 0.04, w, h);
      return;
    }
    this.block(w + 0.24, h + 0.16, 0.1, C.trim, { x, y: 0.3, z: z + 0.03, bevel: 0 });
    p.ink('#ffffff').picture(x, 0.3 + h / 2, z + 0.095, w, h, this.atlas.get(`door:${color}`));
    // steps, a lantern and a wreath
    this.block(w + 0.5, 0.16, 0.62, C.stone, { x, y: 0.02, z: z + 0.3 });
    this.block(w + 0.3, 0.16, 0.36, C.stone, { x, y: 0.17, z: z + 0.2 });
    this.snowOn(0.2, 0.5, 0.1, { x: x - w / 2 - 0.13, y: 0.18, z: z + 0.3 });
    this.snowOn(0.2, 0.5, 0.1, { x: x + w / 2 + 0.13, y: 0.18, z: z + 0.3 });
    this.wreath(x, 1.36, z + 0.13, 0.2);
    this.lantern(x + w / 2 + 0.3, 1.62, z + 0.14);
  }
  wreath(x, y, z, r) {
    const { p, C } = this;
    p.ink(C.fir);
    p.tube(Array.from({ length: 12 }, (_, i) => [x + Math.cos((i / 12) * TAU) * r, y + Math.sin((i / 12) * TAU) * r, z]), 0.06, 5, { closed: true });
    p.ink(C.brand);
    p.at(x, y - r, z + 0.04, 0, (q) => q.ball(0.06, 6));
  }
  lantern(x, y, z, s = 1) {
    const { p, C } = this;
    p.at(x, y, z, { s }, () => {
      p.ink(C.lampGlow, { glow: 1 }).box(0.13, 0.19, 0.13, { skip: 'd' });
      p.ink(C.iron).cyl(0.14, 0.02, 0.12, 4, { y: 0.19 });
      p.box(0.16, 0.03, 0.16, { y: -0.03 });
    });
  }
  shopFront(h) {
    const { p, C } = this;
    const { w: W, d: D } = h;
    const zf = D / 2;
    const color = C.shops[h.hue % C.shops.length];
    // a painted timber front with a big window, a door, a sign and an awning
    this.block(W - 0.34, 1.98, 0.12, color, { y: 0.02, z: zf + 0.05, bevel: 0 });
    const dw = 0.84;
    const winW = W - 0.34 - dw - 0.62;
    const xw = -W / 2 + 0.17 + 0.2 + winW / 2;
    this.window(xw, 1.02, zf + 0.12, winW, 1.24, `shop:${h.shop}`, { glow: 1, frame: color, lod: 2, sill: false });
    const xd = W / 2 - 0.17 - 0.2 - dw / 2;
    p.ink('#ffffff', { glow: 0.55 }).picture(xd, 0.98, zf + 0.125, dw, 1.62, this.atlas.get('shopdoor'));
    this.block(dw + 0.3, 0.12, 0.5, C.stone, { x: xd, y: 0.02, z: zf + 0.28 });
    const sw = Math.min(W - 0.7, 3.6);
    p.ink('#ffffff', { glow: 0.3 }).picture(0, 2.2, zf + 0.125, sw, sw / 8.5, this.atlas.get(`sign:${h.shop}`));
    this.awning(xw, 1.98, zf + 0.12, winW + 0.3, 0.95, C.awnings[h.hue % C.awnings.length]);
  }
  /** A striped awning with a scalloped edge, and snow lying on it. */
  awning(x, y, z, w, out, [a, b]) {
    const { p, C } = this;
    const n = Math.max(3, Math.round(w / 0.42)) | 1;
    const drop = out * 0.42;
    p.at(x, y, z, 0, () => {
      for (let i = 0; i < n; i++) {
        const x0 = (i / n - 0.5) * w;
        const x1 = ((i + 1) / n - 0.5) * w;
        p.ink(i % 2 ? b : a);
        p.quad([x0, -drop, out], [x1, -drop, out], [x1, 0, 0], [x0, 0, 0]);
        p.quad([x1, -drop, out], [x0, -drop, out], [x0, 0, 0], [x1, 0, 0], null, [0.5, 0.5, 0.5, 0.5]);
        const m = (x0 + x1) / 2;
        const r = (x1 - x0) / 2;
        const pts = [[x1, -drop], [x0, -drop]];
        for (let k = 0; k <= 4; k++) pts.push([m - Math.cos((k / 4) * Math.PI) * r, -drop - 0.07 - Math.sin((k / 4) * Math.PI) * r * 0.75]);
        p.poly(pts, out);
      }
      p.ink(C.snow, { kind: KIND.snow });
      const L = Math.hypot(out, drop);
      p.at(0, -drop * 0.42, out * 0.42, { rx: Math.atan2(drop, out) }, (q) => q.cap(w * 0.98, L * 0.78, 0.11));
    });
  }

  // ==================================================================== landmarks
  /** The cathedral: brick, two slim west towers with needle spires, a rose window over the portal. */
  cathedral(o) {
    const { p, C } = this;
    const B = C.brick;
    const D = C.brickDark;
    const S = C.stoneLight;
    const br = { kind: KIND.brick };
    const lancet = (x, y, z, w, h, ry = 0, pic = 'lancet', glow = 1) => p.at(x, y, z, ry, () => this.window(0, 0, 0, w, h, pic, { frame: S, sill: false, lod: 2, glow }));
    p.at(o.x, o.y, o.z, { ry: 0, s: o.s }, () => {
      // nave, aisles, transept, choir
      this.wall(8.4, 14, 32, B, { z: -18, y: -2, ...br, footH: 4, headH: 1.5 });
      p.at(0, 12, -18, Math.PI / 2, () => this.roof(32, 4.2, 5.2, { color: C.copper, wall: B, snow: 0.6, over: 0.4 }));
      for (const s of [-1, 1]) {
        this.wall(3.4, 9, 29, B, { x: s * 5.6, z: -17.5, y: -2, ...br, footH: 3, headH: 1 });
        p.ink(C.snow, { kind: KIND.snow });
        p.at(s * 5.7, 7.6, -17.5, { rz: -s * 0.42 }, (q) => q.cap(4.3, 29.6, 0.5));
        for (let k = 0; k < 6; k++) {
          const z = -5.2 - k * 4.7;
          if (z < -17 && z > -25) continue;
          p.at(s * 7.3, 0, z, (s * Math.PI) / 2, () => {
            this.window(0, 3.9, 0, 1.3, 4.2, 'lancet', { frame: S, sill: false });
            this.wall(0.9, 10.4, 1.3, D, { x: 2.3, y: -2, z: 0.4, ...br, footH: 3 });
            this.snowOn(1.0, 1.4, 0.3, { x: 2.3, y: 8.4, z: 0.4 });
          });
          lancet(s * 4.22, 10, z, 0.9, 2.2, (s * Math.PI) / 2);
        }
      }
      this.wall(23, 13.6, 7.4, B, { z: -21.5, y: -2, ...br, footH: 4 });
      p.at(0, 11.6, -21.5, 0, () => this.roof(23, 3.7, 4.8, { color: C.copper, wall: B, snow: 0.6, over: 0.4 }));
      for (const s of [-1, 1]) lancet(s * 11.52, 6.4, -21.5, 2.6, 6.6, (s * Math.PI) / 2);
      this.fleche(0, 17.6, -21.5);
      // the west front between the towers: portal, rose, gable
      this.wall(5.6, 18, 2, B, { y: -2, z: -1, ...br, footH: 5 });
      p.at(0, 16, -1, Math.PI / 2, () => this.roof(2, 2.8, 3.8, { color: C.copper, wall: B, snow: 0.4, over: 0.2 }));
      this.window(0, 11.8, 0.06, 4.0, 4.0, 'rose', { frame: S, sill: false, glow: 1 });
      p.ink(S);
      p.poly([[-2.5, 5.2], [2.5, 5.2], [0, 8.9]], 0.5);
      this.block(5, 5.4, 0.5, S, { y: -0.2, z: 0.24, bevel: 0 });
      p.ink('#ffffff', { glow: 0.5 }).picture(0, 2.35, 0.5, 3, 4.7, this.atlas.get('portal'));
      for (const s of [-1, 1]) this.tower(s * 5.4, s);
    });
  }
  fleche(x, y, z) {
    const { C } = this;
    this.p.at(x, y, z, 0, () => {
      this.turned([[1.3, -2], [1.1, 1.6], [1.35, 1.7], [0.9, 2.4], [0, 11]], C.copper, { seg: 8 });
      this.orb(0, 11.1, 0, 0.22, C.gold, { gloss: 1, kind: KIND.metal });
    });
  }
  tower(x, s) {
    const { p, C } = this;
    const B = C.brick;
    const S = C.stoneLight;
    const br = { kind: KIND.brick };
    p.at(x, 0, -1.4, 0, () => {
      this.wall(5.2, 12, 5.2, B, { y: -2, ...br, footH: 5, head: 1 });
      this.wall(4.9, 8, 4.9, B, { y: 10, ...br, foot: 1, head: 1 });
      this.wall(4.6, 9, 4.6, B, { y: 18, ...br, foot: 1, head: 0.8 });
      for (const [y, w] of [[9.9, 5.4], [17.9, 5.1], [26.7, 5.0]]) {
        this.trim(w, 0.42, w, { y, color: S, skip: '' });
        this.snowOn(w, w, 0.2, { y: y + 0.42 });
      }
      // corner buttresses
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        this.wall(0.9, 12.5, 0.9, C.brickDark, { x: a * 2.6, z: b * 2.6, y: -2, ...br, footH: 4 });
        this.turned([[0.42, 0], [0.42, 1.5], [0.6, 1.6], [0, 3.6]], C.copper, { seg: 4 });
        p.at(a * 2.1, 26.9, b * 2.1, Math.PI / 4, () => this.turned([[0.5, 0], [0.42, 1.3], [0, 3.4]], C.copper, { seg: 4 }));
      }
      for (const [ry, z] of [[0, 1], [(s * Math.PI) / 2, 1], [Math.PI, 1]])
        p.at(0, 0, 0, ry, () => {
          this.window(0, 5.2, 2.6, 1.2, 4.6, 'lancet', { frame: S, sill: false });
          for (const u of [-1.05, 1.05]) this.window(u, 14, 2.45, 0.9, 4.4, 'louvre', { frame: S, sill: false, glow: 0.25 });
          for (const u of [-1.0, 1.0]) this.window(u, 24.0, 2.3, 0.86, 3.6, 'louvre', { frame: S, sill: false, glow: 0.25 });
          // the clock
          p.ink('#ffffff', { glow: 0.85 });
          p.at(0, 20.3, 2.42 * z, 0, (q) => q.disc(1.25, 28, { up: false, uv: this.atlas.get('clock') }));
        });
      // the spire
      this.turned([[2.9, 27.1], [2.55, 28.6], [1.72, 33], [0.95, 38.5], [0.3, 44], [0.12, 46]], C.spire, { seg: 8, crease: 9 });
      p.ink(C.gold, { gloss: 1, kind: KIND.metal });
      p.at(0, 46.3, 0, 0, (q) => q.ball(0.34, 8));
      p.box(0.16, 1.7, 0.16, { y: 46.5 });
      p.box(0.9, 0.16, 0.16, { y: 47.4 });
    });
  }
  /**
   * The way up to the cathedral: a broad flight to a landing, a narrower one on to the terrace,
   * between low walls with snow on them, lanterns at every turn and a bed of small firs either side.
   */
  stairs(o) {
    const { p, C } = this;
    const blend = (k) => `#${new THREE.Color(C.stoneLight).lerp(new THREE.Color(C.stone), k).getHexString()}`;
    const masonry = C.terrace || blend(0.35);
    const riser = blend(0.4);
    const stone = { kind: KIND.stone };
    const T = 0.4; // half the thickness of the low walls
    const flight = (w, n, z0, z1, y0, y1) => {
      const dz = (z0 - z1) / n;
      const dy = (y1 - y0) / n;
      const x = w / 2;
      for (let k = 0; k < n; k++) {
        const z = z0 - k * dz;
        const y = y0 + (k + 1) * dy;
        p.ink(riser, stone).quad([-x, y - dy - 0.05, z], [x, y - dy - 0.05, z], [x, y, z], [-x, y, z], null, [0.72, 0.72, 1, 1]);
        p.ink(C.stoneLight, stone).quad([-x, y, z], [x, y, z], [x, y, z - dz - 0.02], [-x, y, z - dz - 0.02], null, [1, 1, 0.8, 0.8]);
      }
      const line = (at, up) => [V3(at, y0 + dy * 0.4 + up, z0 + 0.2), V3(at, y1 + up, z1 + dz * 0.6), V3(at, y1 + up, z1 - 0.1)];
      for (const s of [-1, 1]) {
        p.ink(masonry, stone).sweep(line(s * (x + T), 0.75), [[-T, -7], [-T, 0], [T, 0], [T, -7]]);
        p.ink(C.snow, { kind: KIND.snow });
        p.sweep(line(s * (x + T), 0.74), [[-T - 0.06, 0], [-T * 0.8, 0.2], [0, 0.27], [T * 0.8, 0.2], [T + 0.06, 0]], { crease: false });
        // swept to the sides
        const drift = [[-1.5, -0.12], [-0.9, 0.16], [-0.3, 0.3], [0.1, 0.34]];
        p.sweep(line(s * x, 0.16), s > 0 ? drift : drift.map(([a, b]) => [-a, b]).reverse(), { crease: false, along: (i) => ({ w: 0.8 + 0.3 * noise(i * 2.3 + y0, 5) }) });
      }
    };
    const pedestal = (x, y, z, h) => {
      this.block(1.05, h, 1.05, masonry, { x, y, z, kind: KIND.stone, bevel: 0.06, glow: 0.08 }); // (lit by its own lantern)
      this.block(1.3, 0.2, 1.3, C.stoneLight, { x, y: y + h - 0.02, z, kind: KIND.stone });
      this.snowOn(1.24, 1.24, 0.16, { x, y: y + h + 0.18, z });
    };
    p.at(o.x, 0, 0, 0, () => {
      const half = o.w / 2;
      const depth = o.za - o.z1;
      this.wall(o.w, o.ym + 1.5, depth, masonry, { y: -1.5, z: (o.za + o.z1) / 2, kind: KIND.stone });
      this.wall(o.w, o.y1 - o.ym + 0.5, o.z1 - o.z2, masonry, { y: o.ym - 0.5, z: (o.z1 + o.z2) / 2, kind: KIND.stone, footH: 1.6 });
      flight(o.low.w, o.low.n, o.z0, o.za, 0, o.ym);
      flight(o.high.w, o.high.n, o.zb, o.z1, o.ym, o.y1);
      for (const s of [-1, 1]) {
        // low walls round the landing and along the terrace
        const rail = (w, d, x, y, z) => {
          this.block(w, 0.8, d, masonry, { x: s * x, y, z, kind: KIND.stone, bevel: 0.05 });
          this.snowOn(w + 0.1, d + 0.1, 0.22, { x: s * x, y: y + 0.8, z });
        };
        rail(0.6, depth - 0.6, half - 0.3, o.ym, (o.za + o.z1) / 2 - 0.3);
        rail(half - o.high.w / 2 - 1.1, 0.6, (half + o.high.w / 2 + 1.1) / 2, o.y1, o.z1 - 0.3);
        // a bed of snow beside the upper flight, and two lit arches in the wall behind it
        const bed = half - o.high.w / 2 - 1.9;
        const bx = s * (o.high.w / 2 + 0.95 + bed / 2);
        this.block(bed, 0.5, o.zb - o.z1 - 0.5, C.stoneLight, { x: bx, y: o.ym, z: (o.zb + o.z1) / 2 - 0.1, kind: KIND.stone });
        this.snowOn(bed - 0.1, o.zb - o.z1 - 0.6, 0.34, { x: bx, y: o.ym + 0.45, z: (o.zb + o.z1) / 2 - 0.1 });
        this.snowOn(1.3, 1.9, 0.2, { x: s * (half - 1.3), y: o.ym, z: (o.za + o.zb) / 2 - 0.2 });
        for (const x of [-0.85, 0.85]) this.arch(bx + x, o.ym + 2.55, o.z1 + 0.03, 0.9, 2.1, C.litWindows[0], { glow: 0.8 });
        pedestal(s * 7.1, -0.2, o.z0 + 0.3, 1.5);
        pedestal(s * (half - 0.5), o.ym, o.za - 0.5, 0.8);
        pedestal(s * (o.high.w / 2 + 0.75), o.y1, o.z1 - 0.4, 0.8);
      }
    });
  }
  /** Uppsala castle: a long salmon-pink range with round, domed corner towers. */
  castle(o) {
    const { p, C } = this;
    const R = rng(5);
    const K = C.castle;
    p.at(o.x, o.y, o.z, { ry: o.ry, s: o.s }, () => {
      const L = 32;
      this.wall(L + 2, 6, 11, C.stone, { y: -4.6, kind: KIND.stone, footH: 3 });
      this.snowOn(L + 2.2, 11.2, 0.4, { y: 1.4 });
      this.wall(L, 10.4, 8.4, K, { y: 0, footH: 2.5, headH: 1 });
      this.trim(L + 0.3, 0.4, 8.8, { y: 10.2 });
      this.trim(L + 0.1, 0.22, 8.6, { y: 4.1 });
      p.at(0, 10.5, 0, 0, () => this.roof(L, 4.2, 4.4, { color: C.roofs[0], wall: K, snow: 0.5, over: 0.5, seed: 9 }));
      for (let f = 0; f < 3; f++)
        for (let k = 0; k < 12; k++) {
          const x = ((k + 0.5) / 12 - 0.5) * (L - 1.5);
          if (Math.abs(x) < 2.4 && f < 2) continue;
          const [pic, g] = this.winPic(R, 0.82);
          this.window(x, 2.5 + f * 3, 4.2, 1.0, f === 2 ? 1.2 : 1.7, pic, { glow: g });
        }
      // the gate with its gable
      this.wall(5, 12, 1.2, K, { y: 0, z: 4.6, footH: 2.5 });
      p.at(0, 12, 4.6, Math.PI / 2, () => this.roof(1.2, 2.5, 2.4, { color: C.roofs[0], wall: K, snow: 0.35, over: 0.15 }));
      p.ink('#ffffff', { glow: 0.5 }).picture(0, 2.2, 5.24, 2.6, 4.1, this.atlas.get('portal'));
      this.window(0, 7.6, 5.2, 1.4, 2.2, 'win1');
      for (const s of [-1, 1])
        p.at((s * (L + 5)) / 2, 0, 0.6, 0, () => {
          p.ink(K).lathe([[4.7, -4.6], [4.4, 0], [4.35, 11.6]], 26, { shade: (y) => (y < -1 ? 0.6 : 1) });
          this.turned([[4.35, 11.4], [4.75, 11.7], [4.75, 12.1], [4.3, 12.3]], C.trim, { seg: 26 });
          this.turned([[4.5, 12.2], [4.35, 13.4], [3.5, 15], [1.9, 16.1], [0.9, 16.5]], C.copper, { seg: 26, crease: 9 });
          p.ink(C.snow, { kind: KIND.snow }).lathe([[3.72, 14.9], [3.3, 15.75], [1.9, 16.55], [0.8, 16.8]], 26, { crease: 9 });
          this.turned([[0.85, 16.4], [0.8, 18.2], [1.1, 18.4], [0.75, 19.1], [0, 21.4]], C.copper, { seg: 10 });
          p.ink(C.lampGlow, { glow: 0.9 }).cyl(0.86, 0.84, 1.0, 10, { y: 16.9, cap: false });
          for (let k = 0; k < 7; k++)
            for (let f = 0; f < 3; f++) {
              const a = (k - 3) * 0.5;
              const [pic, g] = this.winPic(R, 0.7);
              p.at(Math.sin(a) * 4.32, 2.5 + f * 3.1, Math.cos(a) * 4.32, a, () => this.window(0, 0, 0, 0.9, 1.5, pic, { glow: g, sill: false }));
            }
        });
    });
  }
  /** Gunillaklockan: the bell in its little red timber tower by the castle. */
  bellTower(o) {
    const { p, C } = this;
    p.at(o.x, o.y, o.z, { ry: o.ry, s: o.s }, () => {
      for (const a of [-1, 1]) for (const b of [-1, 1]) this.rod([a * 1.5, -1, b * 1.5], [a * 1.0, 5.2, b * 1.0], 0.17, C.timberRed, { seg: 4 });
      for (const y of [1.4, 3.4]) this.block(2.9 - y * 0.2, 0.16, 2.9 - y * 0.2, C.timberRed, { y });
      this.block(2.9, 1.5, 2.9, C.timberRed, { y: 5.1 });
      this.turned([[0, 3.7], [0.62, 3.7], [0.5, 4.1], [0.36, 4.7], [0, 5]], C.gold, { gloss: 1, kind: KIND.metal });
      p.at(0, 6.6, 0, Math.PI / 4, () => {
        this.turned([[2.5, 0], [1.5, 1.1], [0.5, 2.0], [0.12, 3.6]], C.roofs[0], { seg: 4 });
        p.ink(C.snow, { kind: KIND.snow }).lathe([[2.35, 0.25], [1.4, 1.35], [0.5, 2.15]], 4, { crease: 0.1 });
      });
    });
  }

  // ==================================================================== the river
  /** Stone quays with snow along the top, both sides. */
  quays() {
    const { p, C, plan } = this;
    const w = plan.river.w / 2;
    const path = [];
    for (let x = -240; x <= 240; x += 3) path.push(V3(x, 0, plan.river.z(x)));
    p.ink(C.stone, { kind: KIND.stone });
    // travelling +x, the right-hand side is towards the camera (+z)
    p.sweep(path, [[-w - 1, 0.12], [-w, 0.12], [-w + 0.05, -1.7]], { shade: [1, 1, 0.45] });
    p.sweep(path, [[w - 0.05, -1.7], [w, 0.12], [w + 1, 0.12]], { shade: [0.45, 1, 1] });
    p.ink(C.snow, { kind: KIND.snow });
    const along = (i) => ({ h: 0.75 + 0.5 * noise(i * 0.31, 3) });
    p.sweep(path, [[-w - 1.7, 0], [-w - 1.2, 0.3], [-w - 0.5, 0.42], [-w - 0.02, 0.34], [-w + 0.05, 0.12]], { crease: false, along });
    p.sweep(path, [[w - 0.05, 0.12], [w + 0.02, 0.34], [w + 0.5, 0.42], [w + 1.2, 0.3], [w + 1.7, 0]], { crease: false, along });
  }
  bridge(b) {
    const { p, C } = this;
    const L = b.span + 3;
    const w = b.w;
    const n = 14;
    const top = (t) => 0.1 + 1.05 * Math.cos(t * Math.PI * 0.5) ** 2; // the deck's hump, t in -1..1
    const T = Array.from({ length: n + 1 }, (_, i) => (i / n) * 2 - 1);
    p.at(b.x, 0, b.z, Math.PI / 2, () => {
      const X = (t) => (t * L) / 2;
      const under = (t) => (Math.abs(t) > 0.66 ? -1.6 : -1.5 + 1.75 * Math.sqrt(Math.max(0, 1 - (t / 0.66) ** 2)));
      for (const s of [1, -1]) {
        p.ink(C.stoneLight, { kind: KIND.stone });
        for (let i = 0; i < n; i++) {
          const [a, c] = s > 0 ? [T[i], T[i + 1]] : [T[i + 1], T[i]];
          p.quad([X(a), under(a), (s * w) / 2], [X(c), under(c), (s * w) / 2], [X(c), top(c) + 0.62, (s * w) / 2], [X(a), top(a) + 0.62, (s * w) / 2], null, [0.55, 0.55, 1, 1]);
          p.quad([X(c), top(c), s * (w / 2 - 0.3)], [X(a), top(a), s * (w / 2 - 0.3)], [X(a), top(a) + 0.62, s * (w / 2 - 0.3)], [X(c), top(c) + 0.62, s * (w / 2 - 0.3)], null, [0.6, 0.6, 1, 1]);
        }
      }
      p.ink(C.stone);
      p.sheet(T, [0, 1], (t, v) => [X(t), under(t) - 0.01, (v - 0.5) * w], { shade: () => 0.4 });
      p.ink(C.snowWorn, { kind: KIND.snow });
      p.sheet(T, [0, 1], (t, v) => [X(t), top(t), (0.5 - v) * (w - 0.6)]);
      p.ink(C.snow, { kind: KIND.snow });
      for (const s of [1, -1])
        p.sheet(T, [0, 0.12, 0.5, 0.88, 1], (t, v) => [X(t), top(t) + 0.6 + 0.2 * Math.sqrt(Math.max(0, 1 - (v * 2 - 1) ** 4)), s * (w / 2 - 0.15) + (0.5 - v) * 0.44]);
      for (const a of [-0.98, 0.98]) for (const s of [1, -1]) this.lampPost(X(a), top(a) + 0.5, s * (w / 2 - 0.15), 2.1);
    });
  }
  boat(b) {
    const { p, C } = this;
    const R = rng(b.k * 91 + 7);
    const L = 3.8 + (b.k % 3) * 0.6;
    const hull = C.boats[b.k % C.boats.length];
    p.at(b.x, this.plan.river.water - 0.12, b.z, b.ry - Math.PI / 2 + Math.PI / 2, () => {
      const wid = (t) => 0.78 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 2.6)), 0.6);
      p.ink(hull, { gloss: 0.4 });
      const U = Array.from({ length: 13 }, (_, i) => i / 12);
      for (const s of [1, -1]) p.sheet(U, [0, 0.5, 1], (u, v) => [(u - 0.5) * L, v * 0.72 + (u * 2 - 1) ** 4 * 0.25 * v, s * wid(u) * (0.55 + 0.45 * Math.sqrt(v))], { flip: s < 0 });
      // the winter cover, with snow on it
      p.ink(C.snow, { kind: KIND.snow });
      p.sheet(U, [0, 0.15, 0.5, 0.85, 1], (u, v) => [(u - 0.5) * L * 0.985, 0.7 + (u * 2 - 1) ** 4 * 0.22 + 0.34 * Math.sqrt(Math.max(0, 1 - (v * 2 - 1) ** 2)) * (0.8 + 0.4 * noise(u * 5 + b.k, 1)), (0.5 - v) * 2 * wid(u) * 1.02]);
      this.rod([L * 0.36, 0.8, 0], [L * 0.36, 1.7 + R() * 0.6, 0], 0.035, C.woodDark);
    });
  }

  // ==================================================================== plants
  /** A snowy fir as its own geometry (for instancing). lod 2 near, 1 far. */
  fir(k, lod = 2) {
    const { C } = this;
    return stamp(this.p.white, (p) => {
      const R = rng(k * 77 + 5);
      const tiers = lod > 1 ? 6 : 3;
      const H = 4.1;
      p.ink(C.bark).cyl(0.17, 0.12, 0.9, 6, { cap: false });
      for (let i = 0; i < tiers; i++) {
        const t = i / tiers;
        const y = 0.46 + (H - 1.0) * Math.pow(t, 0.94);
        const r = mix(1.46, 0.36, Math.pow(t, 0.86)) * (0.96 + R() * 0.08);
        const h = (H / tiers) * (lod > 1 ? 1.62 : 1.5) * mix(1, 0.86, t);
        this.boughs(p, { r, y, h, n: lod > 1 ? 7 : 5, sub: lod > 1 ? 4 : 2, R, lod, out: i === tiers - 1 ? 0.55 : 0.8 });
      }
      p.ink(C.snow, { kind: KIND.snow });
      p.at(0, H + 0.12, 0, { sy: 1.5 }, (q) => q.ball(0.1, 6));
    });
  }
  /**
   * One ring of boughs: n rounded lobes that droop at their tips, dark beneath, with snow lying
   * on top. y is the height of the rim, h how far the ring reaches up the trunk.
   */
  boughs(p, { r, y, h, n, sub, R, lod = 2, snow = 1, droop = 0.24, out = 0.8 }) {
    const { C } = this;
    const seg = n * sub;
    const turn = R() * TAU;
    const size = Array.from({ length: n }, () => 0.93 + R() * 0.14);
    const arm = (u) => {
      const q = u * n;
      const i = Math.floor(q) % n;
      const f = Math.abs(Math.sin((q % 1) * Math.PI));
      return size[i] * (0.76 + 0.24 * Math.pow(f, 0.7));
    };
    const at = Array.from({ length: seg + 1 }, (_, j) => arm((j % seg) / seg));
    const A = (u) => at[Math.round(u * seg)];
    const pt = (u, rr, yy) => [Math.cos(u * TAU + turn) * rr, yy, -Math.sin(u * TAU + turn) * rr];
    const fall = (u, k) => (A(u) - 0.76) * -droop * 4 * r * 0.36 * k;
    p.ink(C.fir, { kind: KIND.needle });
    p.sheet(seg, [0, 0.3], (u, v) => pt(u, r * A(u) * (1 - v), y + h * v * 0.8 + fall(u, 1 - v)), { closed: true, shade: (u, v) => (v ? 0.7 : 1) });
    p.ink(C.firDark);
    p.sheet(seg, [0, 1], (u, v) => pt(u, r * mix(0.12, A(u), v), y + h * 0.2 * (1 - v) + fall(u, v)), { closed: true, shade: (u, v) => (v ? 0.62 : 0.3) });
    // the snow: a soft cushion set back a little from the tips
    const T = 0.15 * Math.min(1, r) * snow;
    const V = lod > 1 ? [0, 0.12, 0.42, 1] : [0, 0.22, 1];
    p.ink(C.snow, { kind: KIND.snow });
    p.sheet(
      seg,
      V,
      (u, v) => {
        // (each bough carries its own cushion: narrower than the bough, and pinched between them)
        const a = Math.pow(A(u), 1.9);
        const q = mix(out, 0.1, v); // share of the bough's length
        return pt(u, r * a * q, y + h * (1 - q) * mix(0.8, 1.05, v) + fall(u, q) + (v === 0 ? -0.01 : T * (0.7 + 0.3 * Math.min(1, v * 3))));
      },
      { closed: true, shade: (u, v) => (v === 0 ? 0.72 : 1) },
    );
  }
  /** A bare winter tree: branching limbs with snow on their upper sides; fairy: strings of small lights. */
  tree(k, fairy = false) {
    const { C } = this;
    return stamp(this.p.white, (p) => {
      const R = rng(k * 131 + 17);
      const bulbs = [];
      const q = new THREE.Quaternion();
      const grow = (a, dir, len, r, depth) => {
        const mid = a.clone().addScaledVector(dir, len * 0.5).add(V3((R() - 0.5) * len * 0.12, 0, (R() - 0.5) * len * 0.12));
        const b = a.clone().addScaledVector(dir, len).add(V3(0, len * 0.06, 0));
        p.ink(C.bark, { kind: KIND.dusted, shade: depth > 3 ? 0.85 : 1 });
        p.tube([a, mid, b], (t) => mix(r, r * 0.62, t), depth > 2 ? 6 : depth > 1 ? 4 : 3);
        if (fairy && depth <= 3) for (let i = 1; i < 4; i++) bulbs.push(a.clone().lerp(b, i / 4).add(V3((R() - 0.5) * 0.1, -0.06, (R() - 0.5) * 0.1)));
        if (depth === 0) return;
        const n = depth > 3 ? 4 : R() < 0.45 ? 3 : 2;
        const spin = R() * TAU;
        for (let i = 0; i < n; i++) {
          const az = spin + (i / n) * TAU + (R() - 0.5) * 0.6;
          const tilt = depth > 3 ? 0.62 : 0.42 + R() * 0.28;
          const side = V3(Math.cos(az), 0, Math.sin(az));
          q.setFromAxisAngle(V3(0, 1, 0).cross(side).normalize(), tilt);
          const d = V3(0, 1, 0).applyQuaternion(q).lerp(dir, 0.42).normalize();
          grow(b, d, len * (depth > 3 ? 0.62 : 0.72 + R() * 0.14), r * 0.6, depth - 1);
        }
      };
      grow(V3(0, -0.1, 0), V3(0, 1, 0), 1.7, 0.16, 4);
      p.ink(C.bulb, { glow: 1 });
      for (const b of bulbs) p.at(b.x, b.y, b.z, 0, (o) => o.ball(0.05, 4));
    });
  }
  hedge(line) {
    const { p, C } = this;
    const path = densify(line, 0.5);
    p.ink(C.hedge, { kind: KIND.needle });
    p.sweep(path, [[-0.42, -0.1], [-0.42, 0.5], [-0.3, 0.62], [0.3, 0.62], [0.42, 0.5], [0.42, -0.1]], { shade: [0.5, 1, 1, 1, 1, 0.5] });
    p.ink(C.snow, { kind: KIND.snow });
    p.sweep(path, [[-0.46, 0.5], [-0.42, 0.7], [-0.2, 0.84], [0.2, 0.84], [0.42, 0.7], [0.46, 0.5]], { crease: false, along: (i) => ({ h: 0.94 + 0.14 * noise(i * 0.6, 2) }) });
    for (const e of [path[0], path.at(-1)]) {
      p.ink(C.hedge, { kind: KIND.needle });
      p.at(e.x, 0, e.z, 0, (o) => o.cyl(0.42, 0.36, 0.64, 10));
      p.ink(C.snow, { kind: KIND.snow });
      p.at(e.x, 0.5, e.z, { sy: 0.75 }, (o) => o.ball(0.46, 10, { bottom: 0 }));
    }
  }

  // ==================================================================== people
  /**
   * A small person in winter clothes, feet at (x, y, z). They hop when the crowd cheers (the
   * shader does that: kind person, with gloss as their place in the wave). Returns the tip of
   * the raised hand if they are waving.
   */
  person(o) {
    const { p, C } = this;
    const lod = o.lod ?? 2;
    const coat = C.coats[o.hue % C.coats.length];
    const hat = C.coats[(o.hue * 5 + 3) % C.coats.length];
    const skin = C.skin[(o.hue * 3) % C.skin.length];
    const w = (o.hue % 41) / 41;
    const ink = (c) => p.ink(c, { kind: KIND.person, gloss: w });
    const S = lod > 1 ? 10 : 6;
    let tip = null;
    p.at(o.x, o.y, o.z, { ry: o.ry, s: o.s }, () => {
      if (lod > 1) {
        ink(C.trousers);
        for (const s of [-1, 1]) p.at(s * 0.09, 0, 0, 0, (q) => q.cyl(0.075, 0.08, 0.34, 5, { cap: false }));
      }
      ink(coat);
      const shade = (y) => (y < 0.3 ? 0.7 : 1);
      if (o.k === 1) p.lathe([[0.27, 0.2], [0.23, 0.55], [0.17, 0.86], [0.09, 0.95]], S, { crease: 9, shade });
      else p.lathe([[0.2, 0.26], [0.225, 0.45], [0.2, 0.8], [0.09, 0.95]], S, { crease: 9, shade });
      const arm = (s, up) => {
        const a = [s * 0.19, 0.82, 0];
        const b = up ? [s * 0.3, 1.0, 0.1] : [s * 0.27, 0.6, 0.06];
        const c = up ? [s * 0.33, 1.3, 0.14] : [s * 0.22, 0.44, 0.16];
        ink(coat);
        p.tube([a, b, c], 0.062, lod > 1 ? 5 : 3);
        ink(hat);
        p.at(...c, 0, (q) => q.ball(0.07, lod > 1 ? 5 : 4));
        return c;
      };
      if (lod > 1 || (o.wave && o.k === 2)) arm(-1, o.wave && o.k === 2);
      const h = lod > 1 || o.wave ? arm(1, o.wave) : null;
      if (o.wave) tip = V3(...h).applyMatrix4(p.m);
      if (lod > 1) {
        ink(C.scarves[o.hue % C.scarves.length]);
        p.at(0, 0.93, 0, 0, (q) => q.lathe([[0.1, 0], [0.145, 0.05], [0.1, 0.11]], 8, { crease: 9 }));
      }
      ink(skin);
      p.at(0, 1.13, 0, 0, (q) => q.ball(0.145, lod > 1 ? 9 : 6));
      if (lod > 1) {
        ink('#2a2228');
        for (const s of [-1, 1]) p.at(s * 0.055, 1.135, 0.143, 0, (q) => q.disc(0.017, 6, { up: false, sz: 1.35 }));
      }
      ink(hat);
      p.at(0, 1.15, 0, 0, (q) => q.lathe([[0.158, 0], [0.165, 0.05], [0.14, 0.12], [0.07, 0.18], [0, 0.2]], lod > 1 ? 9 : 6, { crease: 9 }));
      if (o.k !== 1 && lod > 1) {
        ink(C.snow);
        p.at(0, 1.38, 0, 0, (q) => q.ball(0.055, 5));
      }
    });
    return tip;
  }
  snowman(o) {
    const { p, C } = this;
    p.at(o.x, o.y - 0.05, o.z, { ry: o.ry, s: o.s }, () => {
      p.ink(C.snow, { kind: KIND.snow });
      p.at(0, 0.42, 0, { sy: 0.9 }, (q) => q.ball(0.55, 14));
      p.at(0, 1.1, 0, { sy: 0.92 }, (q) => q.ball(0.4, 12));
      p.at(0, 1.65, 0, 0, (q) => q.ball(0.28, 12));
      this.orb(-0.1, 1.72, 0.25, 0.035, C.iron, { seg: 6 });
      this.orb(0.1, 1.72, 0.25, 0.035, C.iron, { seg: 6 });
      p.ink('#e8812e');
      p.at(0, 1.64, 0.26, { rx: Math.PI / 2 }, (q) => q.cyl(0.05, 0, 0.3, 7));
      for (const y of [1.0, 1.18]) this.orb(0, y, 0.385, 0.04, C.iron, { seg: 6 });
      p.ink(C.brand);
      p.at(0, 1.4, 0, 0, (q) => q.lathe([[0.2, 0], [0.28, 0.05], [0.2, 0.12]], 12, { crease: 9 }));
      this.block(0.12, 0.42, 0.06, C.brand, { x: 0.14, y: 1.02, z: 0.32 });
      this.turned([[0.4, 1.86], [0.4, 1.9], [0.24, 1.92], [0.23, 2.24], [0, 2.26]], C.iron, { seg: 14 });
      for (const s of [-1, 1]) this.rod([s * 0.34, 1.2, 0], [s * 0.86, 1.52, 0.05], 0.025, C.bark, { seg: 4 });
    });
  }

  // ==================================================================== street furniture
  lampPost(x, y, z, h = 3.5) {
    const { p, C } = this;
    p.at(x, y, z, 0, () => {
      this.turned([[0.17, 0], [0.17, 0.14], [0.1, 0.24], [0.06, 0.5], [0.045, h - 0.1], [0.12, h]], C.iron, { seg: 8, crease: 9 });
      p.ink(C.lampGlow, { glow: 1 });
      p.at(0, h, 0, Math.PI / 4, (q) => q.lathe([[0.11, 0], [0.19, 0.42]], 4, { crease: 0.1 }));
      p.ink(C.iron);
      p.at(0, h + 0.42, 0, Math.PI / 4, (q) => q.lathe([[0.25, 0], [0.09, 0.17], [0.05, 0.3]], 4, { crease: 0.1 }));
      p.ink(C.snow, { kind: KIND.snow });
      p.at(0, h + 0.47, 0, { sy: 0.7 }, (q) => q.ball(0.2, 8, { bottom: 0 }));
    });
  }
  bench(o) {
    const { p, C } = this;
    p.at(o.x, o.y, o.z, o.ry, () => {
      for (const s of [-0.62, 0.62]) this.block(0.09, 0.42, 0.42, C.iron, { x: s, bevel: 0 });
      this.block(1.6, 0.07, 0.42, C.wood, { y: 0.42, kind: KIND.wood });
      this.block(1.6, 0.36, 0.06, C.wood, { y: 0.56, z: -0.22, kind: KIND.wood });
      this.snowOn(1.56, 0.4, 0.13, { y: 0.49 });
      this.snowOn(1.6, 0.1, 0.09, { y: 0.92, z: -0.22 });
    });
  }
  candle(o) {
    const { p, C } = this;
    p.at(o.x, o.y, o.z, 0, () => {
      p.ink(C.iron).cyl(0.11, 0.12, 0.12, 8);
      p.ink(C.flame, { glow: 1 });
      p.at(0, 0.12, 0, { sy: 2.4 }, (q) => q.ball(0.05, 5));
    });
  }
  fire(o) {
    const { p, C } = this;
    p.at(o.x, o.y, o.z, 0, () => {
      for (let k = 0; k < 3; k++) this.rod([Math.cos(k * 2.1) * 0.36, 0, Math.sin(k * 2.1) * 0.36], [Math.cos(k * 2.1) * 0.2, 0.55, Math.sin(k * 2.1) * 0.2], 0.03, C.iron, { seg: 4 });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        this.rod([Math.cos(a) * 0.2, 0.5, Math.sin(a) * 0.2], [Math.cos(a) * 0.38, 0.96, Math.sin(a) * 0.38], 0.022, C.iron, { seg: 4 });
      }
      for (let k = 0; k < 4; k++) this.rod([Math.cos(k * 1.6) * 0.24, 0.58, Math.sin(k * 1.6) * 0.24], [Math.cos(k * 1.6 + 2.6) * 0.2, 0.86, Math.sin(k * 1.6 + 2.6) * 0.2], 0.06, C.bark, { seg: 5 });
      p.ink(C.flame, { glow: 1 });
      for (let k = 0; k < 5; k++) p.at(Math.cos(k * 1.3) * 0.12, 0.72, Math.sin(k * 1.3) * 0.12, { rz: Math.cos(k * 1.3) * -0.2, rx: Math.sin(k * 1.3) * 0.2 }, (q) => q.lathe([[0.02, 0], [0.12, 0.16], [0.07, 0.42], [0, 0.62 + (k % 3) * 0.16]], 5, { crease: 9 }));
    });
  }
  bikes(o) {
    const { p, C } = this;
    p.at(o.x, 0, o.z, o.ry, () => {
      for (let k = 0; k < o.n; k++) {
        const c = C.coats[(o.k * 3 + k * 2) % C.coats.length];
        p.at((k - (o.n - 1) / 2) * 0.62, 0, 0.75, { ry: 0.12, rz: 0.06 }, () => {
          for (const z of [-0.48, 0.48]) {
            p.ink(C.iron);
            p.at(0, 0.32, z, { rz: Math.PI / 2 }, (q) => q.lathe([[0.27, -0.025], [0.32, 0], [0.27, 0.025]], 14, { crease: 9 }));
          }
          const f = (a, b, r = 0.025) => this.rod(a, b, r, c, { seg: 4 });
          f([0, 0.32, -0.48], [0, 0.34, -0.06]);
          f([0, 0.32, -0.48], [0, 0.72, -0.14]);
          f([0, 0.34, -0.06], [0, 0.72, -0.14]);
          f([0, 0.34, -0.06], [0, 0.74, 0.34]);
          f([0, 0.7, -0.14], [0, 0.74, 0.34]);
          f([0, 0.32, 0.48], [0, 0.9, 0.31]);
          this.rod([-0.2, 0.92, 0.26], [0.2, 0.92, 0.26], 0.022, C.iron, { seg: 4 });
          this.block(0.13, 0.07, 0.26, C.iron, { y: 0.74, z: -0.16 });
          this.snowOn(0.14, 0.26, 0.07, { y: 0.8, z: -0.16 });
        });
      }
    });
  }
  sled(o) {
    const { p, C } = this;
    p.at(o.x, o.y, o.z, { ry: o.ry, rx: -0.18 }, () => {
      for (const s of [-0.2, 0.2]) p.ink(C.iron).tube([[s, 0.04, -0.55], [s, 0.04, 0.45], [s, 0.16, 0.66], [s, 0.34, 0.7]], 0.025, 4);
      for (let k = -1; k <= 1; k++) this.block(0.13, 0.04, 1.05, C.brand, { x: k * 0.16, y: 0.24 });
      this.person({ x: 0, y: 0.05, z: -0.1, ry: 0, s: 0.72, hue: Math.round(20 + o.ry * 30), k: 0, wave: true });
    });
  }

  // ==================================================================== the squares
  /** The big Christmas tree. Bulbs and baubles in rings, a gold star on top. */
  bigTree(o) {
    const { p, C } = this;
    const R = rng(3);
    p.at(o.x, o.y ?? 0, o.z, 0, () => {
      p.ink(C.bark).cyl(0.42, 0.34, 1.6, 10, { cap: false });
      this.block(2.2, 0.4, 2.2, C.wood, { kind: KIND.wood });
      this.snowOn(2.2, 2.2, 0.18, { y: 0.4 });
      const tiers = 9;
      for (let i = 0; i < tiers; i++) {
        const t = i / tiers;
        const y = 1.15 + (o.h - 2.3) * Math.pow(t, 0.96);
        const r = mix(o.r, 0.52, Math.pow(t, 0.92));
        const n = Math.round(mix(13, 6, t));
        this.boughs(p, { r, y, h: 2.05 * mix(1, 0.8, t), n, sub: 4, R, snow: 0.6, droop: 0.2, out: 0.62 });
        // lights along each ring, baubles between them
        const m = Math.round(r * 8.5);
        for (let j = 0; j < m; j++) {
          const a = ((j + (i % 2) / 2) / m) * TAU;
          const q = r * 0.93;
          this.bulb(Math.cos(a) * q, y + 0.1, -Math.sin(a) * q, 0.085, C.treeBulbs[(i + j) % C.treeBulbs.length]);
          if (j % 3 === 1) this.orb(Math.cos(a + 0.12) * q * 0.9, y - 0.12, -Math.sin(a + 0.12) * q * 0.9, 0.17, C.baubles[(i + Math.floor(j / 3)) % C.baubles.length], { gloss: 1, seg: 9 });
        }
      }
      // the star, a full one from every side, carried by the tree's own tip
      const top = 1.15 + (o.h - 2.3) * Math.pow((tiers - 1) / tiers, 0.96);
      p.at(0, top, 0, 0, (q) => q.ink(C.fir, { kind: KIND.needle }).cyl(0.24, 0.07, o.h + 0.1 - top, 8, { cap: false }));
      p.ink(C.gold, { glow: 0.55, gloss: 1, kind: KIND.metal });
      for (const ry of [0, Math.PI / 2]) p.at(0, o.h + 0.42, 0, ry, () => star(p, 0.78, 0.33, 0.2));
    });
  }
  /** A market stall: a small timber hut, open towards local +z, with a lit counter and an awning roof. */
  stall(o) {
    const { p, C } = this;
    const col = C.awnings[o.k % C.awnings.length];
    const ware = ['shop:BAGERI', 'shop:LEKSAKER', 'shop:GARN', 'shop:BLOMMOR', 'shop:KONDITORI', 'shop:KAFFE', 'shop:BÖCKER'][o.k % 7];
    p.at(o.x, 0, o.z, o.ry, () => {
      const wood = { kind: KIND.wood };
      this.wall(3, 2.15, 0.12, C.wood, { z: -1.0, ...wood, foot: 0.6 });
      for (const s of [-1, 1]) this.wall(0.12, 2.15, 2.0, C.wood, { x: s * 1.44, ...wood, foot: 0.6 });
      this.block(3.0, 0.9, 0.14, C.wood, { z: 0.86, ...wood });
      this.block(3.14, 0.09, 0.52, C.woodLight, { y: 0.9, z: 0.84, ...wood });
      p.ink('#ffffff', { glow: 1 }).picture(0, 1.52, -0.9, 2.74, 1.24, this.atlas.get(ware));
      p.ink(C.lampGlow, { glow: 0.5 }).quad([-1.38, 0.92, 0.6], [1.38, 0.92, 0.6], [1.38, 0.92, -0.92], [-1.38, 0.92, -0.92]);
      for (let k = 0; k < 7; k++) {
        const c = C.wares[(o.k * 3 + k) % C.wares.length];
        const x = -1.2 + k * 0.4;
        if (k % 3 === 0) this.block(0.28, 0.16, 0.24, c, { x, y: 0.99, z: 0.86 });
        else this.orb(x, 1.07, 0.86, 0.1, c, { seg: 7, gloss: 0.3 });
      }
      // the shopkeeper
      this.person({ x: 0.3, y: 0.12, z: 0.1, ry: 0, s: 1, hue: o.k * 11 + 4, k: 0, wave: false });
      p.at(0, 2.1, 0, 0, () => {
        this.roof(3.1, 1.15, 0.86, { over: 0.42, color: col[0], wall: C.wood, snow: 0.2, seed: o.k });
        this.scallops(3.4, 1.58, -0.3, col);
        for (let k = 0; k <= 8; k++) this.bulb(-1.6 + k * 0.4, -0.42, 1.62, 0.05);
      });
    });
  }
  /** A row of scallops hanging from an eave (local x), at (y, z). */
  scallops(w, z, y, [a, b]) {
    const { p } = this;
    const n = Math.round(w / 0.42) | 1;
    for (let i = 0; i < n; i++) {
      const x0 = (i / n - 0.5) * w;
      const x1 = ((i + 1) / n - 0.5) * w;
      const m = (x0 + x1) / 2;
      const r = (x1 - x0) / 2;
      p.ink(i % 2 ? b : a);
      const pts = [[x1, y], [x0, y]];
      for (let k = 0; k <= 4; k++) pts.push([m - Math.cos((k / 4) * Math.PI) * r, y - 0.08 - Math.sin((k / 4) * Math.PI) * r * 0.8]);
      p.poly(pts, z);
    }
  }
  /** The boards round the rink. */
  rinkBoards(o) {
    const { p, C } = this;
    const n = 64;
    const path = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * TAU;
      return V3(o.x + Math.cos(a) * (o.rx + 0.15), 0, o.z + Math.sin(a) * (o.rz + 0.15));
    });
    p.ink(C.trim);
    p.sweep(path, [[-0.12, 0], [-0.12, 0.72], [0.12, 0.72], [0.12, 0]], { closed: true, shade: [0.6, 1, 1, 0.6] });
    p.ink(C.brand);
    p.sweep(path, [[-0.14, 0.52], [-0.14, 0.74], [0.14, 0.74], [0.14, 0.52]], { closed: true });
    p.ink(C.snow, { kind: KIND.snow });
    p.sweep(path, [[-0.17, 0.72], [-0.13, 0.84], [0.13, 0.84], [0.17, 0.72]], { closed: true, crease: false });
  }
  /** The tower with the clock that counts down. Returns where its faces are. */
  clockTower(o) {
    const { p, C } = this;
    const faces = [];
    p.at(o.x, 0, o.z, 0, () => {
      this.block(3.4, 0.3, 3.4, C.stone, {});
      this.snowOn(3.4, 3.4, 0.12, { y: 0.3 });
      this.block(2.6, 0.75, 2.6, C.stoneLight, { y: 0.28, bevel: 0.08 });
      this.block(1.9, 5.6, 1.9, C.brand, { y: 0.9, bevel: 0.06 });
      for (const a of [-1, 1]) for (const b of [-1, 1]) this.block(0.22, 5.6, 0.22, C.trim, { x: a * 0.88, z: b * 0.88, y: 0.95 });
      for (let k = 0; k < 4; k++)
        p.at(0, 0, 0, (k * Math.PI) / 2, () => {
          this.panel(0, 1.75, 0.95, 1.2, 1.1);
          if (k % 2) this.panel(0, 4.35, 0.95, 1.2, 3.6);
          else this.clockCase(0, 4.35, 0.95, 1.05, 3.4);
        });
      this.block(2.5, 0.3, 2.5, C.trim, { y: 6.4 });
      this.block(2.3, 2.3, 2.3, C.brand, { y: 6.65, bevel: 0.08 });
      for (let k = 0; k < 4; k++)
        p.at(0, 7.8, 0, (k * Math.PI) / 2, () => {
          p.ink(C.gold, { gloss: 1, kind: KIND.metal });
          p.at(0, 0, 1.13, { rx: Math.PI / 2 }, (q) => q.lathe([[0.9, 0], [1.08, 0], [1.08, 0.1], [0.98, 0.14], [0.9, 0.08]], 30));
          p.ink('#ffffff', { glow: 0.9 });
          p.at(0, 0, 1.17, 0, (q) => q.disc(0.95, 30, { up: false, uv: this.atlas.get('clock') }));
          faces.push(new THREE.Matrix4().multiplyMatrices(p.m, new THREE.Matrix4().makeTranslation(0, 0, 1.2)));
        });
      this.block(2.8, 0.26, 2.8, C.trim, { y: 8.95 });
      this.snowOn(2.8, 2.8, 0.16, { y: 9.2 });
      p.at(0, 9.2, 0, Math.PI / 4, () => {
        this.turned([[1.8, 0], [1.35, 0.7], [0.62, 1.35], [0.55, 1.8]], C.copper, { seg: 4 });
        p.ink(C.snow, { kind: KIND.snow }).lathe([[1.7, 0.22], [1.25, 0.95], [0.6, 1.5]], 4, { crease: 0.1 });
      });
      p.ink(C.lampGlow, { glow: 1 }).cyl(0.42, 0.42, 0.6, 8, { y: 10.95, cap: false });
      this.turned([[0.6, 11.5], [0.35, 11.9], [0.08, 12.7]], C.copper, { seg: 8 });
      this.orb(0, 12.8, 0, 0.17, C.gold, { gloss: 1, kind: KIND.metal });
    });
    return faces;
  }
  /** A raised panel with a gold line round it. */
  panel(x, y, z, w, h, color = this.C.brand, line = this.C.gold) {
    const l = 0.07;
    for (const s of [-1, 1]) {
      this.block(w, l, 0.05, line, { x, y: y + (s * (h - l)) / 2 - l / 2, z: z + 0.02, bevel: 0 });
      this.block(l, h, 0.05, line, { x: x + (s * (w - l)) / 2, y: y - h / 2, z: z + 0.02, bevel: 0 });
    }
    this.block(w - 0.34, h - 0.34, 0.05, color, { x, y: y - h / 2 + 0.17, z: z + 0.02, bevel: 0.02 });
  }
  /** The lit case behind glass where the clock's pendulum swings (the pendulum moves: town.js). */
  clockCase(x, y, z, w, h) {
    const { p, C } = this;
    p.ink('#ffffff', { glow: 0.8 }).picture(x, y, z + 0.012, w, h, this.atlas.get('case'));
    const l = 0.09;
    for (const s of [-1, 1]) {
      this.block(w + l * 2, l, 0.14, C.gold, { x, y: y + (s * (h + l)) / 2 - l / 2, z: z + 0.05, bevel: 0 });
      this.block(l, h + l * 2, 0.14, C.gold, { x: x + (s * (w + l)) / 2, y: y - h / 2 - l, z: z + 0.05, bevel: 0 });
    }
  }
  /** The pendulum, hanging from its origin. */
  pendulum() {
    return stamp(this.p.white, (p) => {
      p.ink(this.C.gold, { gloss: 1, kind: KIND.metal, glow: 0.2 });
      p.box(0.05, 2.5, 0.03, { y: -2.5 });
      p.at(0, -2.55, 0, { rx: Math.PI / 2 }, (q) => q.lathe([[0, -0.03], [0.3, -0.03], [0.3, 0.02], [0, 0.07]], 20));
    });
  }
  /** One hand of the clock, pointing up, as its own geometry. */
  clockHand(len, w) {
    return stamp(this.p.white, (p) => p.ink(this.C.iron).box(w, len + 0.16, 0.05, { y: -0.16, bevel: 0.02 }));
  }

  // ==================================================================== lights on strings
  string(s) {
    const { p, C } = this;
    const pts = [];
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const q = s.a.clone().lerp(s.b, t);
      q.y -= s.sag * 4 * t * (1 - t);
      pts.push(q);
    }
    p.ink(C.iron).tube(pts, 0.018, 3);
    for (let i = 1; i < n; i++) this.bulb(pts[i].x, pts[i].y - 0.07, pts[i].z, 0.075);
    for (const [e, on] of [[s.a, s.pole === 'both'], [s.b, !!s.pole]]) if (on) this.rod([e.x, 0, e.z], [e.x, e.y + 0.06, e.z], 0.05, C.iron);
  }

  // ==================================================================== the circuit's furniture
  /** Kerb along a corner run: short striped blocks that taper off at the ends. */
  kerb(run, side, hw, skip) {
    const { p, C } = this;
    const step = 4; // track points per block (about 1.6 m)
    const n = Math.floor((run.length - 1) / step);
    for (let k = 0; k < n; k++) {
      const pts = run.slice(k * step, k * step + step + 1);
      if (pts.some(skip)) continue;
      const end = Math.min(1, (Math.min(k, n - 1 - k) + 1) / 3);
      const h = 0.13 * end;
      const w = 0.68;
      const a = hw - 0.06;
      const prof = [[a, 0.02], [a + 0.05, 0.03 + h * 0.55], [a + w * 0.55, 0.03 + h], [a + w, 0.03 + h * 0.4], [a + w + 0.08, 0.0]];
      p.ink(C.kerb[k % 2], { gloss: 0.35 });
      p.sweep(pts, side > 0 ? prof : prof.map(([o, y]) => [-o, y]).reverse(), { crease: false, lead: [run[k * step - 1], run[k * step + step + 1]] });
    }
  }
  /** One space of the board: an enamel plate with a brass rim on a low stone. Returns its height. */
  space(n) {
    const { p, C } = this;
    p.at(n.pos.x, 0, n.pos.z, n.type === 'drs' ? Math.atan2(-n.dir.z, n.dir.x) : 0, () => {
      this.turned([[1.5, 0], [1.5, 0.1], [1.44, 0.16], [1.36, 0.17]], C.padBase, { seg: 36, shade: (y) => (y < 0.05 ? 0.6 : 1) });
      this.turned([[1.4, 0.16], [1.4, 0.22], [1.34, 0.27], [1.25, 0.27], [1.2, 0.23]], C.padRing, { seg: 40, gloss: 0.9, kind: KIND.metal });
      p.ink('#ffffff', { glow: C.padGlow ?? 0.24, gloss: 0.55 }).disc(1.23, 40, { y: 0.235, uv: this.atlas.get(`pad:${n.type}`) });
    });
    return 0.24;
  }
  /** Ploughed snow along the track. */
  bank(run) {
    const { p, C } = this;
    p.ink(C.snow, { kind: KIND.snow });
    const s = run.side;
    // steep towards the track, a long tail the other way
    const prof = [[-0.95, -0.06], [-0.8, 0.18], [-0.45, 0.5], [0, 0.58], [0.5, 0.4], [1.1, 0.15], [1.8, 0.03], [2.6, -0.03]];
    const turn = towardsTrack(run.pts, this.plan) > 0;
    p.sweep(run.pts, turn ? prof.map(([o, y]) => [-o, y]).reverse() : prof, {
      crease: false,
      flat: turn ? 'a' : 'b',
      taper: 5,
      along: (i, d) => ({ h: 0.72 + 0.62 * noise(d * 0.17 + s * 9, 4) + 0.16 * noise(d * 0.9, 7), w: 0.94 + 0.16 * noise(d * 0.23, 12) }),
    });
  }
  /** Six garages side by side behind the pit lane, their doors open, each in its team's colour. */
  garages(o) {
    const { p, C } = this;
    const n = 6;
    const w = o.len / n;
    p.at(o.x, 0, o.z, o.ry, () => {
      for (let k = 0; k < n; k++) {
        const x = (k - (n - 1) / 2) * w;
        const c = C.teams[k];
        p.at(x, 0, 0, 0, () => {
          this.wall(w, 2.4, 4.2, C.garage, { z: -2.1, kind: C.garageKind ?? KIND.brick, foot: 0.6 });
          // the open bay
          p.ink('#ffffff', { glow: 0.62 }).picture(0, 1.02, 0.03, w - 1.5, 2.04, this.atlas.get('garage'));
          this.block(w - 1.1, 0.26, 0.22, c, { y: 2.02, z: 0.06, bevel: 0.03 });
          for (const s of [-1, 1]) this.block(0.2, 2.1, 0.2, c, { x: s * (w / 2 - 0.65), z: 0.06, bevel: 0.03 });
          p.ink('#ffffff', { glow: 0.25 }).picture(-w / 2 + 0.36, 1.65, 0.05, 0.42, 0.42, this.atlas.get(`num${k + 1}`));
          p.at(0, 2.4, -2.1, Math.PI / 2, () => this.roof(4.2, w / 2, 1.25, { color: C.roofs[0], wall: C.garage, over: 0.16, snow: this.snowT, seed: k }));
          p.at(0, 0, 0.02, 0, () => {
            p.ink('#ffffff', { glow: 0.75 });
            if (k === 2 || k === 3) p.picture(0, 2.85, 0.06, 2.5, 0.42, this.atlas.get('depa'));
          });
          this.lantern(w / 2 - 0.02, 1.7, 0.1, 1.2);
        });
      }
    });
  }
  pitWall(o) {
    const { p, C } = this;
    p.at(o.x, 0, o.z, o.ry, () => {
      this.block(o.len, 0.62, 0.26, C.trim, { bevel: 0.04 });
      this.block(o.len + 0.02, 0.16, 0.28, C.brand, { y: 0.34, bevel: 0 });
      this.snowOn(o.len + 0.06, 0.34, 0.16, { y: 0.61, n: Math.round(o.len / 2), wave: (x) => 0.7 + 0.6 * noise(x * 0.7, 3) });
    });
  }
  /** A timber grandstand with a striped canopy; the crowd faces local -z (the track). */
  stand(g) {
    const { p, C } = this;
    const R = rng(Math.round(g.x * 7) + 99);
    const L = g.len;
    const tiers = 5;
    p.at(g.x, this.plan.Y(g.x, g.z), g.z, g.rot, () => {
      const sH = 0.55;
      const sD = 1.1;
      for (let i = 0; i < tiers; i++) {
        this.wall(L, sH * (i + 1) + 0.4, sD, C.wood, { y: -0.4, z: i * sD, kind: KIND.wood, foot: 0.7, head: 1, skip: 'db' });
        this.block(L, 0.07, 0.42, C.woodLight, { y: sH * (i + 1) + 0.2, z: i * sD + 0.2, kind: KIND.wood });
        const n = Math.floor(L / 0.66);
        for (let k = 0; k < n; k++) {
          if (R() < 0.2) continue;
          this.person({ x: -L / 2 + 0.4 + (k + 0.5) * ((L - 0.8) / n) + (R() - 0.5) * 0.16, y: sH * (i + 1), z: i * sD - 0.06, ry: Math.PI + (R() - 0.5) * 0.5, s: 0.92 + R() * 0.12, hue: Math.floor(R() * 97), k: Math.floor(R() * 3), wave: R() < 0.2, lod: 1 });
        }
      }
      for (const s of [-1, 1]) this.wall(0.2, tiers * sH + 1.1, tiers * sD + 0.3, C.wood, { x: s * (L / 2 + 0.1), y: -0.4, z: ((tiers - 1) * sD) / 2, kind: KIND.wood, foot: 0.7, head: 1 });
      const top = tiers * sH + 2.2;
      // closed at the back, up to the canopy
      this.wall(L, top + 0.8, 0.14, C.wood, { y: -0.4, z: (tiers - 0.5) * sD + 0.04, kind: KIND.wood, foot: 0.7, head: 0.8 });
      for (let k = 0; k <= 4; k++) for (const z of [-0.5, tiers * sD - 0.4]) this.rod([(k / 4 - 0.5) * L, 0, z], [(k / 4 - 0.5) * L, top + (z > 0 ? 0.5 : 0), z], 0.07, C.iron);
      // the canopy
      const n = Math.round(L / 1.1);
      const [a, b] = C.canopy;
      const z0 = -1.0;
      const z1 = tiers * sD + 0.2;
      for (let k = 0; k < n; k++) {
        const x0 = (k / n - 0.5) * (L + 0.8);
        const x1 = ((k + 1) / n - 0.5) * (L + 0.8);
        p.ink(k % 2 ? b : a);
        p.quad([x0, top + 0.55, z1], [x1, top + 0.55, z1], [x1, top, z0], [x0, top, z0]);
        p.quad([x1, top + 0.53, z1], [x0, top + 0.53, z1], [x0, top - 0.02, z0], [x1, top - 0.02, z0], null, [0.5, 0.5, 0.5, 0.5]);
      }
      p.at(0, 0, 0, Math.PI, () => this.scallops(L + 0.8, -z0, top, C.canopy));
      p.ink(C.snow, { kind: KIND.snow });
      p.at(0, top + 0.3, (z0 + z1) / 2, { rx: -Math.atan2(0.55, z1 - z0) }, (q) => q.cap(L + 0.7, (z1 - z0) * 0.96, 0.22, { n: 10, wave: (x, z) => 0.6 + 0.8 * noise(x * 0.4, z * 0.4 + 9) }));
      const uv = this.atlas.get('banner');
      p.at(0, 0, 0, Math.PI, () => p.ink('#ffffff', { glow: 0.12 }).picture(0, 0.3, sD / 2 + 0.03, Math.min(L - 1, 0.44 * uv.aspect), 0.44, uv));
      for (let k = 0; k <= 16; k++) this.bulb((k / 16 - 0.5) * L, top - 0.3, z0, 0.06);
    });
  }
  /** The start gantry, drawn round its own origin: local +z is the way the race goes. */
  gantry(half) {
    const { p, C } = this;
    const x = half + 1.15;
    for (const s of [-1, 1]) {
      this.block(0.8, 0.28, 0.8, C.stone, { x: s * x });
      this.snowOn(0.8, 0.8, 0.12, { x: s * x, y: 0.28 });
      this.block(0.36, 4.5, 0.36, C.trim, { x: s * x, y: 0.2 });
      this.block(0.38, 0.5, 0.38, C.brand, { x: s * x, y: 1.6 });
      this.block(0.38, 0.5, 0.38, C.brand, { x: s * x, y: 3.2 });
    }
    this.block(x * 2 + 0.7, 0.86, 0.42, C.brand, { y: 4.2, bevel: 0.06, glow: 0.3 }); // (as bright as the lettering on it)
    const uv = this.atlas.get('start');
    for (const s of [1, -1]) p.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => p.ink('#ffffff', { glow: 0.3 }).picture(0, s > 0 ? 4.63 : 4.8, 0.216, s > 0 ? 0.6 * uv.aspect : 0.44 * uv.aspect, s > 0 ? 0.6 : 0.44, uv));
    this.snowOn(x * 2 + 0.76, 0.5, 0.22, { y: 5.05, n: 8, wave: (a) => 0.7 + 0.6 * noise(a * 0.8, 2) });
    // a garland with lights
    p.ink(C.fir, { kind: KIND.needle });
    const g = [];
    for (let k = 0; k <= 24; k++) {
      const t = k / 24;
      g.push([(t - 0.5) * x * 2, 4.16 - 0.3 * Math.abs(Math.sin(t * Math.PI * 4)), 0.2]);
    }
    p.tube(g, 0.1, 6);
    g.forEach((q, k) => k % 2 && this.bulb(q[0], q[1] - 0.08, q[2] + 0.1, 0.055));
    // the pods of the five start lights face the grid (local -z)
    for (let i = 0; i < 5; i++) this.block(0.5, 0.56, 0.26, C.iron, { x: (i - 2) * 0.72, y: 3.86, z: -0.3 });
  }
  /** The stand the year is mounted on, at the front of the park. */
  yearStand(o) {
    const { p, C } = this;
    p.at(o.x, 0, o.z, 0, () => {
      this.block(17.2, 0.6, 2.6, C.stoneLight, { bevel: 0.1 });
      this.snowOn(17.2, 2.6, 0.24, { y: 0.6, n: 12, wave: (x, z) => 0.7 + 0.6 * noise(x * 0.5 + 40, z + 40) });
      for (let k = 0; k < 4; k++) for (const s of [-0.8, 0.8]) this.rod([(k - 1.5) * 4 + s, 0.6, -0.5], [(k - 1.5) * 4 + s, 2.6, -0.24], 0.07, C.iron);
    });
  }
  /** Four big standing numerals lined with bulbs. */
  yearDigits(text) {
    const { p, C } = this;
    [...text].forEach((ch, k) => {
      p.at((k - (text.length - 1) / 2) * 4, 0.95, -0.2, { rx: Math.PI / 2 }, () => {
        for (const { pts, closed } of numeral(ch)) {
          const path = pts;
          const w = 0.52;
          // a channel: burgundy sides, a cream rim, and the bulbs in the trough between them
          p.ink(C.brand, { gloss: 0.3 });
          p.sweep(path, [[-w, -0.1], [-w, 0.62]], { closed, shade: [0.7, 1] });
          p.sweep(path, [[w, 0.62], [w, -0.1]], { closed, shade: [1, 0.7] });
          p.ink(C.trim);
          p.sweep(path, [[-w, 0.62], [-w + 0.13, 0.62]], { closed });
          p.sweep(path, [[w - 0.13, 0.62], [w, 0.62]], { closed });
          p.ink(C.brand, { glow: 0.12 });
          p.sweep(path, [[-w + 0.13, 0.62], [-w + 0.13, 0.36], [w - 0.13, 0.36], [w - 0.13, 0.62]], { closed, shade: [1, 0.75, 0.75, 1] });
          if (!closed)
            for (const e of [0, path.length - 1]) {
              const a = path[e];
              const b = path[e ? e - 1 : 1];
              const ry = Math.atan2(a.x - b.x, a.z - b.z);
              p.ink(C.brand, { gloss: 0.3 });
              p.at(a.x, 0, a.z, ry, () => p.box(w * 2, 0.72, 0.1, { y: -0.1, z: 0.0 }));
              p.ink(C.trim);
              p.at(a.x, 0, a.z, ry, () => p.box(w * 2, 0.02, 0.13, { y: 0.61, z: -0.01 }));
            }
          // bulbs, evenly spaced
          let L = 0;
          for (let i = 1; i < path.length; i++) L += path[i].distanceTo(path[i - 1]);
          const n = Math.max(2, Math.round(L / 0.62));
          let acc = 0;
          let want = closed ? 0 : 0.28;
          const gap = closed ? L / n : (L - 0.56) / (n - 1);
          for (let i = 1; i < path.length; i++) {
            const l = path[i].distanceTo(path[i - 1]);
            while (want <= acc + l + 1e-4 && want < L - (closed ? 0.01 : -0.01)) {
              const q = path[i - 1].clone().lerp(path[i], (want - acc) / l);
              this.bulb(q.x, 0.5, q.z, 0.155);
              want += gap;
            }
            acc += l;
          }
        }
      });
    });
  }
  trophyCup() {
    const { p, C } = this;
    const gold = { gloss: 1, kind: KIND.metal, seg: 28 };
    this.turned([[0, 0], [0.55, 0], [0.55, 0.22], [0.42, 0.3], [0, 0.3]], C.brand, { seg: 24 });
    this.turned([[0.34, 0.3], [0.3, 0.38], [0.12, 0.5], [0.1, 0.72], [0.2, 0.8], [0.12, 0.88], [0.42, 1.0], [0.62, 1.35], [0.7, 1.78], [0.74, 1.8], [0.66, 1.78], [0.55, 1.36], [0, 1.1]], C.gold, gold);
    p.ink(C.gold, gold);
    for (const s of [-1, 1])
      p.tube(Array.from({ length: 9 }, (_, k) => {
        const a = -0.9 + (k / 8) * 2.7;
        return [s * (0.58 + Math.cos(a) * 0.3), 1.42 + Math.sin(a) * 0.26, 0];
      }), 0.05, 6);
    p.at(0, 1.4, 0.6, { rx: -0.2 }, () => star(p, 0.16, 0.07, 0.05));
  }
}

/** The strokes of a numeral as paths in the xz plane (up is -z), 2.9 wide and 4.6 high, standing on z = 0. */
export function numeral(ch) {
  const o = (cx, cy, rx, ry, a0 = 0, a1 = 360, n = 28) => Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
  const T = 4.6;
  const S = {
    0: [[o(0, 2.3, 1.05, 1.85), true]],
    1: [[[[-0.75, 3.5], [0.3, 4.2], [0.3, 0.45]]]],
    2: [[[...o(0, 3.12, 1.03, 1.05, 172, -28, 16), [0.55, 2.0], [-0.98, 0.45], [1.1, 0.45]]]],
    3: [[[...o(0, 3.22, 0.95, 0.95, 160, -75, 14), ...o(0, 1.45, 1.05, 1.0, 78, -155, 16)]]],
    4: [[[[0.55, 0.45], [0.55, 4.15], [-1.1, 1.5], [1.2, 1.5]]]],
    5: [[[[0.95, 4.15], [-0.75, 4.15], [-0.9, 2.45], ...o(0, 1.6, 1.08, 1.15, 128, -150, 18)]]],
    6: [[[[0.62, 4.15], [-0.35, 3.1], ...o(0, 1.6, 1.05, 1.15, 162, 195, 4)]], [o(0, 1.6, 1.05, 1.15), true]],
    7: [[[[-1.05, 4.15], [1.05, 4.15], [-0.25, 0.45]]]],
    8: [[o(0, 3.25, 0.86, 0.9), true], [o(0, 1.45, 1.06, 1.0), true]],
    9: [[o(0, 3.0, 1.05, 1.15), true], [[...o(0, 3.0, 1.05, 1.15, 15, -18, 4), [0.35, 1.5], [-0.62, 0.45]]]],
  }[ch];
  return S.map(([pts, closed]) => {
    // round the corners a little and space the points evenly
    const v = pts.map(([x, y]) => new THREE.Vector3(x, 0, -y));
    const out = [];
    for (let i = 0; i < v.length; i++) {
      if (closed || i === 0 || i === v.length - 1) {
        out.push(v[i]);
        continue;
      }
      const a = v[i - 1].clone().sub(v[i]);
      const b = v[i + 1].clone().sub(v[i]);
      if (a.angleTo(b) > 2.6) {
        out.push(v[i]);
        continue;
      }
      const r = 0.3;
      const p0 = v[i].clone().addScaledVector(a.normalize(), r);
      const p1 = v[i].clone().addScaledVector(b.normalize(), r);
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        out.push(p0.clone().multiplyScalar((1 - t) ** 2).addScaledVector(v[i], 2 * t * (1 - t)).addScaledVector(p1, t * t));
      }
    }
    return { pts: out, closed: !!closed, top: T };
  });
}

/** Which side of a run (its right = +1) is the track on? */
export function towardsTrack(run, plan) {
  const i = Math.floor(run.length / 2);
  const d = run[Math.min(run.length - 1, i + 1)].clone().sub(run[i - 1]).normalize();
  const p = run[i];
  return plan.dTrack(p.x - d.z, p.z + d.x) < plan.dTrack(p.x + d.z, p.z - d.x) ? 1 : -1;
}

/** A solid five-pointed star in the xy plane, centred. */
export function star(p, R, r, d) {
  const P = [];
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + (k / 10) * TAU;
    const q = k % 2 ? r : R;
    P.push([Math.cos(a) * q, Math.sin(a) * q]);
  }
  for (let k = 0; k < 10; k++) {
    const a = P[k];
    const b = P[(k + 1) % 10];
    p.tri3([0, 0, d], [a[0], a[1], 0], [b[0], b[1], 0]);
    p.tri3([0, 0, -d], [b[0], b[1], 0], [a[0], a[1], 0]);
  }
}

export function densify(line, step) {
  const curve = new THREE.CatmullRomCurve3(line, false, 'centripetal');
  return curve.getSpacedPoints(Math.max(2, Math.round(curve.getLength() / step)));
}

export { TAU, V3, clamp, smooth };
