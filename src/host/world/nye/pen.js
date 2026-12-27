// The Pen: builds the whole town as a handful of merged meshes. It keeps a current
// transform, colour and surface (shade, glow, gloss, kind), and every shape drawn with
// it goes into the current chunk. One chunk is one draw call, so a town of hundreds of
// houses costs a few dozen.
//
// Every vertex carries, besides position, normal, uv and colour, four bytes (`aux`):
//   x shade  ambient occlusion painted by the shape itself (1 = open)
//   y glow   how much the surface lights itself (windows, bulbs)
//   z gloss  0 matte .. 1 glossy (for a person: their place in the cheering wave)
//   w kind   what it is made of, for the look's shader (see KIND)
import * as THREE from 'three';

/** Surface kinds, stored as kind / 15. A look's shader decides what each means. */
export const KIND = { plain: 0, snow: 1, wood: 2, brick: 3, dusted: 4, person: 5, metal: 6, icing: 7, cookie: 8, print: 9, needle: 10, stone: 11, edge: 12 };

class Chunk {
  constructor() {
    this.n = 0;
    this.i = 0;
    this.cap = 0;
    this.icap = 0;
    this.grow(4096);
    this.growIndex(8192);
  }
  grow(cap) {
    const copy = (T, k, old) => {
      const a = new T(cap * k);
      if (old) a.set(old);
      return a;
    };
    this.pos = copy(Float32Array, 3, this.pos);
    this.nor = copy(Float32Array, 3, this.nor);
    this.uv = copy(Float32Array, 2, this.uv);
    this.col = copy(Uint16Array, 4, this.col);
    this.aux = copy(Uint8Array, 4, this.aux);
    this.cap = cap;
  }
  growIndex(cap) {
    const a = new Uint32Array(cap);
    if (this.idx) a.set(this.idx);
    this.idx = a;
    this.icap = cap;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const inks = new Map();
const rgb = (hex) => {
  let v = inks.get(hex);
  if (!v) {
    _c.set(hex);
    inks.set(hex, (v = [_c.r, _c.g, _c.b]));
  }
  return v;
};

/** More points within `len` of either end of a path, so that an end can be shaped smoothly. */
function refineEnds(path, len) {
  const total = path.reduce((s, p, i) => (i ? s + p.distanceTo(path[i - 1]) : 0), 0);
  const out = [path[0]];
  let s = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const d = a.distanceTo(b);
    const n = s < len || total - s - d < len ? Math.ceil(d / (len / 14)) : 1;
    for (let k = 1; k <= n; k++) out.push(k === n ? b : a.clone().lerp(b, k / n));
    s += d;
  }
  return out;
}

export class Pen {
  constructor() {
    this.chunks = new Map();
    this.stack = [];
    this.m = new THREE.Matrix4();
    this.r = 1;
    this.g = 1;
    this.b = 1;
    this.shade = 1;
    this.glow = 0;
    this.gloss = 0;
    this.kind = 0;
    this.white = [0.0005, 0.0005]; // a white texel of the atlas
    this.chunk('main');
  }

  // --- state ---------------------------------------------------------------------------
  chunk(name) {
    let c = this.chunks.get(name);
    if (!c) this.chunks.set(name, (c = new Chunk()));
    this.c = c;
    return this;
  }
  /** Colour (hex string or [r, g, b] linear) and surface. */
  ink(color, { glow = 0, gloss = 0, kind = 0, shade = 1 } = {}) {
    const c = typeof color === 'string' ? rgb(color) : color;
    this.r = c[0];
    this.g = c[1];
    this.b = c[2];
    this.glow = glow;
    this.gloss = gloss;
    this.kind = kind;
    this.shade = typeof shade === 'number' ? shade : 1; // (lathe() takes a function by this name)
    return this;
  }
  /** Run fn with everything it draws placed at (x, y, z), turned and scaled. */
  at(x, y, z, o, fn) {
    const { rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s } = typeof o === 'number' ? { ry: o } : o || {};
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    return this.with(_m, fn);
  }
  with(matrix, fn) {
    this.stack.push(this.m.clone());
    this.m.multiply(matrix);
    fn(this);
    this.m = this.stack.pop();
    return this;
  }

  // --- vertices ---------------------------------------------------------------------------
  vert(x, y, z, nx, ny, nz, u = this.white[0], v = this.white[1], shade = 1) {
    const c = this.c;
    if (c.n >= c.cap) c.grow(c.cap * 2);
    const e = this.m.elements;
    const i = c.n++;
    const a = i * 3;
    c.pos[a] = e[0] * x + e[4] * y + e[8] * z + e[12];
    c.pos[a + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    c.pos[a + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    // normals: right for rotations and uniform scales, and good enough for mild stretches
    const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
    const sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6];
    const sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
    const px = nx / sx;
    const py = ny / sy;
    const pz = nz / sz;
    let ax = e[0] * px + e[4] * py + e[8] * pz;
    let ay = e[1] * px + e[5] * py + e[9] * pz;
    let az = e[2] * px + e[6] * py + e[10] * pz;
    const l = Math.hypot(ax, ay, az) || 1;
    c.nor[a] = ax / l;
    c.nor[a + 1] = ay / l;
    c.nor[a + 2] = az / l;
    c.uv[i * 2] = u;
    c.uv[i * 2 + 1] = v;
    const k = i * 4;
    c.col[k] = this.r * 65535;
    c.col[k + 1] = this.g * 65535;
    c.col[k + 2] = this.b * 65535;
    c.col[k + 3] = 65535;
    c.aux[k] = Math.min(1, shade * this.shade) * 255;
    c.aux[k + 1] = this.glow * 255;
    c.aux[k + 2] = this.gloss * 255;
    c.aux[k + 3] = (this.kind / 15) * 255;
    return i;
  }
  tri(a, b, c) {
    const k = this.c;
    if (k.i + 3 > k.icap) k.growIndex(k.icap * 2);
    k.idx[k.i++] = a;
    k.idx[k.i++] = b;
    k.idx[k.i++] = c;
  }

  // --- flat shapes ----------------------------------------------------------------------------
  /**
   * A flat quad a b c d, counter-clockwise seen from its front. uv: an atlas rectangle
   * { u0, v0, u1, v1 } with a at the bottom left. shade: one value per corner.
   */
  quad(a, b, c, d, uv = null, shade = null) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = d[0] - a[0];
    const vy = d[1] - a[1];
    const vz = d[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const [w0, w1] = this.white;
    const S = shade || [1, 1, 1, 1];
    const i0 = this.vert(...a, nx, ny, nz, uv ? uv.u0 : w0, uv ? uv.v0 : w1, S[0]);
    this.vert(...b, nx, ny, nz, uv ? uv.u1 : w0, uv ? uv.v0 : w1, S[1]);
    this.vert(...c, nx, ny, nz, uv ? uv.u1 : w0, uv ? uv.v1 : w1, S[2]);
    this.vert(...d, nx, ny, nz, uv ? uv.u0 : w0, uv ? uv.v1 : w1, S[3]);
    this.tri(i0, i0 + 1, i0 + 2);
    this.tri(i0, i0 + 2, i0 + 3);
    return this;
  }
  tri3(a, b, c, shade = null) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const S = shade || [1, 1, 1];
    const [u, v] = this.white;
    const i0 = this.vert(...a, nx / l, ny / l, nz / l, u, v, S[0]);
    this.vert(...b, nx / l, ny / l, nz / l, u, v, S[1]);
    this.vert(...c, nx / l, ny / l, nz / l, u, v, S[2]);
    this.tri(i0, i0 + 1, i0 + 2);
    return this;
  }
  /** An upright picture (window, sign) centred at (x, y, z), facing local +z. */
  picture(x, y, z, w, h, uv, shade = null) {
    return this.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], uv, shade);
  }
  /** A flat polygon ([x, y] points, counter-clockwise) at z, facing +z; fanned from its first point. */
  poly(points, z, shade = 1) {
    const i0 = this.c.n;
    for (const [x, y] of points) this.vert(x, y, z, 0, 0, 1, this.white[0], this.white[1], shade);
    for (let i = 1; i < points.length - 1; i++) this.tri(i0, i0 + i, i0 + i + 1);
    return this;
  }
  /** A flat disc on top (facing +y), or facing +z with { up: false }. */
  disc(r, seg = 24, { y = 0, z = 0, up = true, uv = null, sx = 1, sz = 1, shade = 1 } = {}) {
    const c = uv ? [(uv.u0 + uv.u1) / 2, (uv.v0 + uv.v1) / 2] : this.white;
    const ru = uv ? (uv.u1 - uv.u0) / 2 : 0;
    const rv = uv ? (uv.v1 - uv.v0) / 2 : 0;
    const n = up ? [0, 1, 0] : [0, 0, 1];
    const i0 = this.vert(0, y, z, ...n, c[0], c[1], shade);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = Math.cos(a);
      const s = Math.sin(a);
      if (up) this.vert(x * r * sx, y, z - s * r * sz, ...n, c[0] + x * ru, c[1] + s * rv, shade);
      else this.vert(x * r * sx, y + s * r * sz, z, ...n, c[0] + x * ru, c[1] + s * rv, shade);
    }
    for (let i = 0; i < seg; i++) this.tri(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % seg));
    return this;
  }

  // --- solids -----------------------------------------------------------------------------------
  /**
   * A box standing on y (its base), optionally with rounded edges (bevel) and darkened towards
   * the ground and under the eaves: foot / head are the shade there, over footH / headH metres.
   * skip: faces to leave out, e.g. 'xb' (l r = -x +x, b f = -z +z, d u = bottom top).
   */
  box(w, h, d, { x = 0, y = 0, z = 0, bevel = 0, foot = 1, head = 1, footH = 0.8, headH = 0.6, skip = '' } = {}) {
    const X0 = x - w / 2;
    const X1 = x + w / 2;
    const Z0 = z - d / 2;
    const Z1 = z + d / 2;
    const Y1 = y + h;
    if (bevel <= 0) {
      const cuts = [0];
      if (foot < 1 && h > footH * 1.3) cuts.push(footH);
      if (head < 1 && h > footH + headH + 0.1) cuts.push(h - headH);
      cuts.push(h);
      const at = (t) => (t < 1e-6 ? foot : t > h - 1e-6 ? head : 1);
      const strip = (a, b) => {
        for (let i = 0; i < cuts.length - 1; i++) {
          const s0 = at(cuts[i]);
          const s1 = at(cuts[i + 1]);
          this.quad([a[0], y + cuts[i], a[1]], [b[0], y + cuts[i], b[1]], [b[0], y + cuts[i + 1], b[1]], [a[0], y + cuts[i + 1], a[1]], null, [s0, s0, s1, s1]);
        }
      };
      if (!skip.includes('f')) strip([X0, Z1], [X1, Z1]);
      if (!skip.includes('b')) strip([X1, Z0], [X0, Z0]);
      if (!skip.includes('r')) strip([X1, Z1], [X1, Z0]);
      if (!skip.includes('l')) strip([X0, Z0], [X0, Z1]);
      if (!skip.includes('u')) this.quad([X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0], null, null);
      if (!skip.includes('d')) this.quad([X0, y, Z0], [X1, y, Z0], [X1, y, Z1], [X0, y, Z1], null, [foot, foot, foot, foot]);
      return this;
    }
    // rounded: every corner has three vertices (one per face), the edges blend between them
    const q = Math.min(bevel, w / 2.05, h / 2.05, d / 2.05);
    const xs = [X0, X1];
    const ys = [y, Y1];
    const zs = [Z0, Z1];
    const id = {};
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++)
        for (let k = 0; k < 2; k++) {
          const cx = xs[i] + (i ? -q : q);
          const cy = ys[j] + (j ? -q : q);
          const cz = zs[k] + (k ? -q : q);
          const s = j ? head : foot;
          id[`x${i}${j}${k}`] = this.vert(xs[i], cy, cz, i ? 1 : -1, 0, 0, this.white[0], this.white[1], s);
          id[`y${i}${j}${k}`] = this.vert(cx, ys[j], cz, 0, j ? 1 : -1, 0, this.white[0], this.white[1], s);
          id[`z${i}${j}${k}`] = this.vert(cx, cy, zs[k], 0, 0, k ? 1 : -1, this.white[0], this.white[1], s);
        }
    const Q = (a, b, c, e, flip) => {
      const [A, B, C, D] = [id[a], id[b], id[c], id[e]];
      if (flip) {
        this.tri(A, C, B);
        this.tri(A, D, C);
      } else {
        this.tri(A, B, C);
        this.tri(A, C, D);
      }
    };
    for (let i = 0; i < 2; i++) {
      if (!skip.includes(i ? 'r' : 'l')) Q(`x${i}01`, `x${i}00`, `x${i}10`, `x${i}11`, !i);
      if (!skip.includes(i ? 'u' : 'd')) Q(`y0${i}1`, `y1${i}1`, `y1${i}0`, `y0${i}0`, !i);
      if (!skip.includes(i ? 'f' : 'b')) Q(`z00${i}`, `z10${i}`, `z11${i}`, `z01${i}`, !i);
      for (let j = 0; j < 2; j++) {
        Q(`x${i}0${j}`, `x${i}1${j}`, `z${i}1${j}`, `z${i}0${j}`, i !== j); // upright edges
        Q(`y0${i}${j}`, `y1${i}${j}`, `z1${i}${j}`, `z0${i}${j}`, i === j); // along x
        Q(`x${i}${j}0`, `x${i}${j}1`, `y${i}${j}1`, `y${i}${j}0`, i === j); // along z
        for (let k = 0; k < 2; k++) {
          const [A, B, C] = [id[`x${i}${j}${k}`], id[`y${i}${j}${k}`], id[`z${i}${j}${k}`]];
          if ((i + j + k) % 2) this.tri(A, B, C);
          else this.tri(A, C, B);
        }
      }
    }
    return this;
  }

  /**
   * A smooth sheet: fn(u, v) → [x, y, z] for u, v in [0, 1] (or the given lists of values).
   * It faces the way (du × dv) points; flip turns it over. closed: u wraps round.
   * shade(u, v) paints shade; tint(u, v) may return a colour.
   */
  sheet(us, vs, fn, { flip = false, closed = false, shade = null, tint = null, uv = null } = {}) {
    const U = typeof us === 'number' ? Array.from({ length: us + 1 }, (_, i) => i / us) : us;
    const V = typeof vs === 'number' ? Array.from({ length: vs + 1 }, (_, i) => i / vs) : vs;
    const nu = U.length;
    const nv = V.length;
    const P = new Float64Array(nu * nv * 3);
    const N = new Float64Array(nu * nv * 3);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const p = fn(U[i], V[j]);
        const k = (j * nu + i) * 3;
        P[k] = p[0];
        P[k + 1] = p[1];
        P[k + 2] = p[2];
      }
    const face = (a, b, c) => {
      a *= 3;
      b *= 3;
      c *= 3;
      const ux = P[b] - P[a];
      const uy = P[b + 1] - P[a + 1];
      const uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a];
      const vy = P[c + 1] - P[a + 1];
      const vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        N[k] += x;
        N[k + 1] += y;
        N[k + 2] += z;
      }
    };
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < nu - 1; i++) {
        const a = j * nu + i;
        face(a, a + 1, a + nu + 1);
        face(a, a + nu + 1, a + nu);
      }
    if (closed)
      for (let j = 0; j < nv; j++) {
        const a = j * nu * 3;
        const b = (j * nu + nu - 1) * 3;
        for (let k = 0; k < 3; k++) N[a + k] = N[b + k] = N[a + k] + N[b + k];
      }
    const f = flip ? -1 : 1;
    const base = this.c.n;
    const keep = [this.r, this.g, this.b];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = (j * nu + i) * 3;
        const l = (Math.hypot(N[k], N[k + 1], N[k + 2]) || 1) * f;
        if (tint) {
          const c = tint(U[i], V[j]);
          if (c) [this.r, this.g, this.b] = typeof c === 'string' ? rgb(c) : c;
          else [this.r, this.g, this.b] = keep;
        }
        this.vert(P[k], P[k + 1], P[k + 2], N[k] / l, N[k + 1] / l, N[k + 2] / l, uv ? mixn(uv.u0, uv.u1, U[i]) : this.white[0], uv ? mixn(uv.v0, uv.v1, V[j]) : this.white[1], shade ? shade(U[i], V[j]) : 1);
      }
    [this.r, this.g, this.b] = keep;
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < nu - 1; i++) {
        const a = base + j * nu + i;
        if (flip) {
          this.tri(a, a + nu + 1, a + 1);
          this.tri(a, a + nu, a + nu + 1);
        } else {
          this.tri(a, a + 1, a + nu + 1);
          this.tri(a, a + nu + 1, a + nu);
        }
      }
    return this;
  }

  /** A shape turned round the y axis: profile [[radius, y], ...] from bottom to top. Sharp corners stay sharp. */
  lathe(profile, seg = 16, { from = 0, to = Math.PI * 2, shade = null, crease = 0.75 } = {}) {
    // split the profile where it turns sharply
    const parts = [[profile[0]]];
    for (let i = 1; i < profile.length; i++) {
      parts.at(-1).push(profile[i]);
      if (i < profile.length - 1) {
        const a = Math.atan2(profile[i][1] - profile[i - 1][1], profile[i][0] - profile[i - 1][0]);
        const b = Math.atan2(profile[i + 1][1] - profile[i][1], profile[i + 1][0] - profile[i][0]);
        const turn = Math.abs(((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (turn > crease) parts.push([profile[i]]);
      }
    }
    const closed = to - from > 6.28;
    for (const p of parts) {
      const V = p.map((_, i) => i / (p.length - 1));
      this.sheet(
        seg,
        V,
        (u, v) => {
          const [r, y] = p[Math.round(v * (p.length - 1))];
          const a = from + (to - from) * u;
          return [Math.cos(a) * r, y, -Math.sin(a) * r];
        },
        { closed, shade: shade && ((u, v) => shade(p[Math.round(v * (p.length - 1))][1])) },
      );
    }
    return this;
  }
  /** A cylinder or cone standing on y. */
  cyl(r0, r1, h, seg = 12, { y = 0, cap = true, shade = null } = {}) {
    const p = [];
    p.push([r0, y], [r1, y + h]);
    if (cap && r1 > 0.001) p.push([0, y + h]);
    return this.lathe(p, seg, { shade });
  }
  /** A cone standing on y. */
  cone(r, h, seg = 12, o) {
    return this.cyl(r, 0, h, seg, o);
  }
  ball(r, seg = 12, { y = 0, sy = 1, top = 1, bottom = -1, shade = null } = {}) {
    const n = Math.max(3, Math.round((seg / 2) * ((top - bottom) / 2)));
    const a0 = Math.asin(bottom);
    const a1 = Math.asin(top);
    const p = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      p.push([Math.cos(a) * r, y + Math.sin(a) * r * sy]);
    }
    return this.lathe(p, seg, { crease: 9, shade });
  }
  /** A round tube along [x, y, z] points; r may be a function of the position along it (0..1). */
  tube(points, r, seg = 6, { closed = false, caps = false } = {}) {
    const P = points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p)));
    const n = P.length;
    const rings = [];
    const t = new THREE.Vector3();
    const nrm = new THREE.Vector3(0, 1, 0);
    const bin = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      t.subVectors(P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]).normalize();
      if (i === 0) {
        nrm.set(0, 1, 0);
        if (Math.abs(t.y) > 0.9) nrm.set(1, 0, 0);
      }
      bin.crossVectors(t, nrm).normalize();
      nrm.crossVectors(bin, t).normalize();
      rings.push([nrm.clone(), bin.clone()]);
    }
    const V = Array.from({ length: closed ? n + 1 : n }, (_, i) => i);
    this.sheet(
      Array.from({ length: seg + 1 }, (_, i) => i / seg),
      V,
      (u, v) => {
        const i = v % n;
        const [a, b] = rings[i];
        const k = typeof r === 'function' ? r(v / (n - 1)) : r;
        const c = Math.cos(u * Math.PI * 2) * k;
        const s = Math.sin(u * Math.PI * 2) * k;
        const p = P[i];
        return [p.x + a.x * c + b.x * s, p.y + a.y * c + b.y * s, p.z + a.z * c + b.z * s];
      },
      { closed: true },
    );
    if (caps && !closed)
      for (const i of [0, n - 1]) {
        const k = typeof r === 'function' ? r(i / (n - 1)) : r;
        this.at(P[i].x, P[i].y, P[i].z, 0, () => this.ball(k, seg));
      }
    return this;
  }

  /**
   * A strip following a path on the ground (Vector3 points). profile: [[offset, y, colour?], ...]
   * across it from left to right of travel; y is added to the path's own height (p.y).
   * taper: metres over which the ends sink to nothing. along(i, s) may return { h, w } to
   * vary the height and width; uvs: give the strip uv = (offset, metres along). lead: the points
   * before and after the path, so that strips laid end to end meet at the same angle.
   */
  sweep(path, profile, { closed = false, taper = 0, along = null, uvs = false, crease = true, shade = null, flat = '', lead = [] } = {}) {
    path = path.filter((p, i) => !i || p.distanceToSquared(path[i - 1]) > 1e-8); // (closed curves repeat their first point)
    if (closed) taper = 0;
    if (taper) path = refineEnds(path, taper);
    const n = path.length;
    const dist = [0];
    for (let i = 1; i < n; i++) dist.push(dist[i - 1] + path[i].distanceTo(path[i - 1]));
    const L = dist[n - 1];
    const frame = path.map((p, i) => {
      const a = (!i && lead[0]) || path[closed ? (i - 1 + n - (i === 0 ? 1 : 0)) % n : Math.max(0, i - 1)];
      const b = (i === n - 1 && lead[1]) || path[closed ? (i === n - 1 ? 1 : i + 1) : Math.min(n - 1, i + 1)];
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1;
      return [-tz / l, tx / l];
    });
    const base = this.c.n;
    const m = profile.length;
    // profile normals (per segment when creased, so edges stay crisp)
    const segs = [];
    for (let k = 0; k < m - 1; k++) {
      const [o0, y0] = profile[k];
      const [o1, y1] = profile[k + 1];
      const l = Math.hypot(o1 - o0, y1 - y0) || 1;
      segs.push([-(y1 - y0) / l, (o1 - o0) / l]);
    }
    const cols = [];
    if (crease) for (let k = 0; k < m - 1; k++) cols.push([k, segs[k]], [k + 1, segs[k]]);
    else
      for (let k = 0; k < m; k++) {
        const a = segs[Math.max(0, k - 1)];
        const b = segs[Math.min(m - 2, k)];
        const x = a[0] + b[0];
        const y = a[1] + b[1];
        const l = Math.hypot(x, y) || 1;
        // (flat: 'a' and/or 'b': that end lies down on the ground and shades like it)
        cols.push([k, (k === 0 && flat.includes('a')) || (k === m - 1 && flat.includes('b')) ? [0, 1] : [x / l, y / l]]);
      }
    const keep = [this.r, this.g, this.b];
    for (let i = 0; i < n; i++) {
      const p = path[i];
      const [sx, sz] = frame[i];
      const s = dist[i];
      const v = along ? along(i, s) : null;
      let kh = v?.h ?? 1;
      let kw = v?.w ?? 1;
      let sink = 0;
      if (taper) {
        // the ends sink into the ground and narrow to a rounded tongue
        const t = Math.min(s, L - s, taper) / taper;
        const e = t * t * (3 - 2 * t);
        kh *= e;
        kw *= 0.3 + 0.7 * Math.sqrt(t * (2 - t));
        sink = 0.05 * (1 - e);
      }
      for (const [k, [no, ny]] of cols) {
        const [o, y, c] = profile[k];
        if (c) [this.r, this.g, this.b] = typeof c === 'string' ? rgb(c) : c;
        // (pressed flat, any side of it faces up)
        const a = no * kh;
        const b = ny * kw + 1e-4;
        const l = Math.hypot(a, b);
        this.vert(p.x + sx * o * kw, (p.y || 0) + (y > 0 ? y * kh : y) - sink, p.z + sz * o * kw, (sx * a) / l, b / l, (sz * a) / l, uvs ? o : this.white[0], uvs ? s : this.white[1], shade ? shade[k] : 1);
      }
    }
    [this.r, this.g, this.b] = keep;
    const w = cols.length;
    // facing up: which winding does that take for this profile's direction?
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < w - 1; k += crease ? 2 : 1) {
        const a = base + i * w + k;
        this.tri(a, a + 1, a + w + 1);
        this.tri(a, a + w + 1, a + w);
      }
    return this;
  }

  /** A copy of something stamped earlier (see stamp), placed where the pen is. */
  paste(g) {
    const { position, normal, uv, color, aux } = g.attributes;
    const c = this.c;
    const n = position.count;
    let cap = c.cap;
    while (c.n + n > cap) cap *= 2;
    if (cap > c.cap) c.grow(cap);
    let icap = c.icap;
    while (c.i + g.index.count > icap) icap *= 2;
    if (icap > c.icap) c.growIndex(icap);
    const e = this.m.elements;
    const s = Math.hypot(e[0], e[1], e[2]) || 1;
    const P = position.array;
    const N = normal.array;
    for (let i = 0, a = c.n * 3, k = 0; i < n; i++, a += 3, k += 3) {
      const [x, y, z] = [P[k], P[k + 1], P[k + 2]];
      c.pos[a] = e[0] * x + e[4] * y + e[8] * z + e[12];
      c.pos[a + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      c.pos[a + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const [u, v, w] = [N[k] / s, N[k + 1] / s, N[k + 2] / s];
      c.nor[a] = e[0] * u + e[4] * v + e[8] * w;
      c.nor[a + 1] = e[1] * u + e[5] * v + e[9] * w;
      c.nor[a + 2] = e[2] * u + e[6] * v + e[10] * w;
    }
    c.uv.set(uv.array, c.n * 2);
    c.col.set(color.array, c.n * 4);
    c.aux.set(aux.array, c.n * 4);
    const I = g.index.array;
    for (let i = 0; i < I.length; i++) c.idx[c.i++] = I[i] + c.n;
    c.n += n;
    return this;
  }

  // --- snow ---------------------------------------------------------------------------------------
  /** A soft pillow of snow on a flat top: w × d, t thick, standing on y. */
  cap(w, d, t, { x = 0, y = 0, z = 0, n = 0, wave = null } = {}) {
    const K = n ? Array.from({ length: n + 1 }, (_, i) => i / n) : [];
    const e = Math.min(0.16, t * 0.9);
    const line = (len) => {
      const k = Math.min(0.3, e / len);
      return [...new Set([0, k * 0.35, k, ...K.filter((v) => v > k * 1.5 && v < 1 - k * 1.5), 1 - k, 1 - k * 0.35, 1])];
    };
    const U = line(w);
    const V = line(d);
    const lift = (v, len) => {
      const m = Math.min(v, 1 - v) * len;
      return m >= e ? 1 : Math.sqrt(Math.max(0, 1 - (1 - m / e) ** 2));
    };
    return this.sheet(U, V, (u, v) => {
      const h = lift(u, w) * lift(v, d);
      const px = x + (u - 0.5) * w;
      const pz = z + (0.5 - v) * d;
      return [px, y + h * t * (wave ? wave(px, pz) : 1), pz];
    });
  }

  // --- output ----------------------------------------------------------------------------------------
  /** One chunk as a geometry. */
  geometry(name) {
    const c = this.chunks.get(name);
    if (!c || !c.i) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(c.pos.slice(0, c.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(c.nor.slice(0, c.n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(c.uv.slice(0, c.n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(c.col.slice(0, c.n * 4), 4, true));
    g.setAttribute('aux', new THREE.BufferAttribute(c.aux.slice(0, c.n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(c.n < 65536 ? new Uint16Array(c.idx.subarray(0, c.i)) : c.idx.slice(0, c.i), 1));
    g.computeBoundingSphere();
    return g;
  }
  /** Build every chunk as a mesh with `material(name)`; returns them. */
  build(material) {
    const out = [];
    for (const name of this.chunks.keys()) {
      const g = this.geometry(name);
      if (!g) continue;
      const mat = material(name);
      if (!mat) continue;
      const m = new THREE.Mesh(g, mat);
      m.name = name;
      m.castShadow = m.receiveShadow = true;
      out.push(m);
    }
    return out;
  }
}

const mixn = (a, b, t) => a + (b - a) * t;

/** Draw something once with its own Pen and return the geometry (for instanced props). */
export function stamp(white, draw) {
  const p = new Pen();
  p.white = white;
  draw(p);
  return p.geometry('main');
}
