// The town's night lighting, worked out once when the map loads and stored in two small
// top-down textures that every surface looks up by its place in the world:
//
//   A: rgb  light from street lamps, windows, fires and the tree (with the shadows that
//           houses, stalls, trees and people throw in it)
//      a    ambient shade: the soft darkening where things meet the ground
//   B: rg   which way that light mostly comes from (x, z)
//      b    ground height, so light fades with height above the ground, also on the hill
//      a    the lamps and windows themselves, for reflections in ice, water and wet asphalt
//
// It gives hundreds of lamps real pools of light for the price of two texture reads.
// `townShader` patches a standard material to use them, with hooks for each look's own touches.
import * as THREE from 'three';
import { AREA, insideHouse } from './plan.js';
import { clamp, fbm, smooth } from './util.js';

const K = 3; // texels per metre
export const FW = Math.round((AREA.x1 - AREA.x0) * K);
export const FH = Math.round((AREA.z1 - AREA.z0) * K);

const lin = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

/**
 * Bake the fields. colors: lamp, window, shop, fire, tree, rink (hex); power: a scale for
 * each; reach: how far lamps carry; shade: strength of the ambient shade.
 */
export function bakeFields(plan, { colors = {}, power = {}, reach = 1, shade = 1 } = {}) {
  const C = { lamp: '#ffb765', window: '#ffb35c', shop: '#ffc27a', fire: '#ff7a2a', tree: '#ffc98a', rink: '#dcecff', ...colors };
  const P = { lamp: 1, window: 1, shop: 1, fire: 1, tree: 1, rink: 1, ...power };
  const N = FW * FH;
  const L = new Float32Array(N * 3);
  const D = new Float32Array(N * 2);
  const emit = new Float32Array(N);
  const block = new Float32Array(N); // height of what stands here (0 = open ground)
  const occ = new Float32Array(N);
  const X = (x) => (x - AREA.x0) * K;
  const Z = (z) => (z - AREA.z0) * K;

  // --- what stands where ------------------------------------------------------------
  const rect = (o, w, d, fn) => {
    const r = Math.hypot(w, d) / 2 + 0.4;
    for (let j = Math.max(0, Math.floor(Z(o.z - r))); j <= Math.min(FH - 1, Math.ceil(Z(o.z + r))); j++)
      for (let i = Math.max(0, Math.floor(X(o.x - r))); i <= Math.min(FW - 1, Math.ceil(X(o.x + r))); i++) {
        if (insideHouse({ ...o, w, d }, AREA.x0 + (i + 0.5) / K, AREA.z0 + (j + 0.5) / K)) fn(j * FW + i);
      }
  };
  const disc = (x, z, r, fn) => {
    for (let j = Math.max(0, Math.floor(Z(z - r))); j <= Math.min(FH - 1, Math.ceil(Z(z + r))); j++)
      for (let i = Math.max(0, Math.floor(X(x - r))); i <= Math.min(FW - 1, Math.ceil(X(x + r))); i++) {
        const d = Math.hypot(AREA.x0 + (i + 0.5) / K - x, AREA.z0 + (j + 0.5) / K - z);
        if (d <= r) fn(j * FW + i, d / r);
      }
  };
  for (const h of plan.houses)
    rect({ x: h.x, z: h.z, ry: h.ry }, h.w + 0.1, h.d + 0.1, (k) => {
      block[k] = h.h;
      occ[k] = 1;
    });
  for (const s of plan.stalls)
    rect({ x: s.x, z: s.z, ry: s.ry }, 3, 2.2, (k) => {
      block[k] = 2.3;
      occ[k] = 0.95;
    });
  for (const g of plan.stands)
    rect({ x: g.x + Math.sin(g.rot) * 3, z: g.z + Math.cos(g.rot) * 3, ry: g.rot }, g.len, 6, (k) => {
      block[k] = 3;
      occ[k] = 1;
    });
  const dot = (x, z, r, h, o) =>
    disc(x, z, r, (k, d) => {
      block[k] = Math.max(block[k], h);
      occ[k] = Math.max(occ[k], o * (1 - d * d));
    });
  for (const t of plan.firs) if (!t.far) dot(t.x, t.z, 1.25 * t.s, 1.4 * t.s, 0.95);
  for (const t of plan.trees) dot(t.x, t.z, 0.45, 2.4, 0.8);
  for (const p of plan.people) dot(p.x, p.z, 0.34, 1.1, 0.75);
  for (const p of plan.snowmen) dot(p.x, p.z, 0.75 * p.s, 1.4, 0.9);
  for (const b of plan.benches) dot(b.x, b.z, 0.7, 0.5, 0.6);
  dot(plan.tree.x, plan.tree.z, plan.tree.r, 2, 0.95);
  dot(plan.clock.x, plan.clock.z, 1.7, 9, 1);
  disc(plan.cathedral.x, plan.cathedral.z, 7, (k) => (block[k] = 10));
  // the cathedral's own footprint (nave, transept)
  const cs = plan.cathedral.s;
  rect({ x: plan.cathedral.x, z: plan.cathedral.z - 17 * cs, ry: 0 }, 16 * cs, 40 * cs, (k) => {
    block[k] = 12;
    occ[k] = 1;
  });

  // --- light ------------------------------------------------------------------------------
  /** One light at height h over (x, z), reaching r metres; shadows: march towards it through `block`. */
  const add = (x, z, h, r, col, pow, { shadows = true, y = 0 } = {}) => {
    const i0 = Math.max(0, Math.floor(X(x - r)));
    const i1 = Math.min(FW - 1, Math.ceil(X(x + r)));
    const j0 = Math.max(0, Math.floor(Z(z - r)));
    const j1 = Math.min(FH - 1, Math.ceil(Z(z + r)));
    const lx = X(x);
    const lz = Z(z);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5 - lx) / K;
        const dz = (j + 0.5 - lz) / K;
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r) continue;
        const d = Math.sqrt(d2);
        let e = Math.pow((h * h) / (h * h + d2), 1.35) * smooth(r, r * 0.45, d) * pow;
        if (e < 0.004) continue;
        if (shadows && d > 0.8) {
          // soft shadow: how far below the tops of things does the ray pass?
          const n = Math.min(24, Math.ceil(d * 2.2));
          let open = 1;
          for (let q = 1; q < n; q++) {
            const t = q / n;
            const b = block[(Math.round(lz + (j - lz) * t) | 0) * FW + (Math.round(lx + (i - lx) * t) | 0)];
            if (b > 0) {
              const over = b - h * (1 - t);
              if (over > 0) open = Math.min(open, 1 - Math.min(1, over * 1.6));
              if (open <= 0.02) break;
            }
          }
          e *= open;
          if (e < 0.004) continue;
        }
        const k = j * FW + i;
        L[k * 3] += col[0] * e;
        L[k * 3 + 1] += col[1] * e;
        L[k * 3 + 2] += col[2] * e;
        const w = e / (d + 0.6);
        D[k * 2] -= dx * w;
        D[k * 2 + 1] -= dz * w;
      }
    if (y !== null) disc(x, z, 0.95, (k, q) => (emit[k] = Math.max(emit[k], (1 - q * q) ** 2 * Math.min(1, pow * 0.3))));
  };
  const lamp = lin(C.lamp);
  for (const l of plan.lamps) add(l.x, l.z, l.h + (l.over ?? 0), 12.5 * reach, lamp, 3.4 * P.lamp);
  for (const f of plan.fires) add(f.x, f.z, 1.3, 7, lin(C.fire), 3.2 * P.fire);
  for (const c of plan.candles) add(c.x, c.z, 0.5, 1.7, lin(C.fire), 1.2 * P.fire, { shadows: false, y: null });
  const win = lin(C.window);
  const shop = lin(C.shop);
  for (const h of plan.houses) {
    if (h.detail === 0) continue;
    const n = Math.max(1, Math.round(h.w / 1.9));
    const s = Math.sin(h.ry);
    const c = Math.cos(h.ry);
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * h.w;
      const v = h.d / 2 + 0.75;
      const x = h.x + u * c + v * s;
      const z = h.z - u * s + v * c;
      const lit = h.shop ? 1 : 0.55 + 0.45 * ((h.seed >> (i + 2)) & 1);
      add(x, z, h.shop ? 1.7 : 2.4, h.shop ? 6.2 : 5, h.shop ? shop : win, (h.shop ? 1.25 * P.shop : 0.42 * P.window) * lit, { shadows: false, y: null });
      // the windows as seen in reflections
      disc(h.x + u * c + (v - 0.6) * s, h.z - u * s + (v - 0.6) * c, 0.6, (k) => (emit[k] = Math.max(emit[k], (h.shop ? 0.55 : 0.34) * lit)));
    }
  }
  for (const s of plan.stalls) add(s.x + Math.sin(s.ry) * 1.6, s.z + Math.cos(s.ry) * 1.6, 1.7, 5.4, shop, 1.9 * P.shop, { shadows: false });
  const T = plan.tree;
  for (let k = 0; k < 10; k++) add(T.x + Math.cos(k * 0.628) * (T.r + 0.5), T.z + Math.sin(k * 0.628) * (T.r + 0.5), 2.6, 9, lin(C.tree), 0.55 * P.tree, { shadows: false, y: null });
  const Rk = plan.rink;
  for (let k = 0; k < 12; k++) add(Rk.x + Math.cos(k * 0.5236) * Rk.rx * 0.8, Rk.z + Math.sin(k * 0.5236) * Rk.rz * 0.8, 3.6, 8, lin(C.rink), 0.32 * P.rink, { shadows: false, y: null });
  for (const s of plan.strings)
    for (let k = 1; k < 7; k++) add(s.a.x + ((s.b.x - s.a.x) * k) / 7, s.a.z + ((s.b.z - s.a.z) * k) / 7, 3.6, 5, lamp, 0.16 * P.lamp, { shadows: false, y: null });

  // --- ambient shade ------------------------------------------------------------------------
  const near = blur(occ, FW, FH, 0.45 * K, 2);
  const wide = blur(occ, FW, FH, 1.9 * K, 2);
  const a = new Float32Array(N);
  for (let k = 0; k < N; k++) a[k] = 1 - shade * clamp(0.62 * near[k] + 0.55 * wide[k], 0, 0.86);

  // --- pack ------------------------------------------------------------------------------------
  const half = THREE.DataUtils.toHalfFloat;
  const A = new Uint16Array(N * 4);
  const B = new Uint16Array(N * 4);
  for (let j = 0; j < FH; j++)
    for (let i = 0; i < FW; i++) {
      const k = j * FW + i;
      // nothing at the very edge, so the clamped texture is dark beyond the area
      const edge = smooth(0, 14, Math.min(i, FW - 1 - i, j, FH - 1 - j));
      const x = AREA.x0 + (i + 0.5) / K;
      const z = AREA.z0 + (j + 0.5) / K;
      A[k * 4] = half(L[k * 3] * edge);
      A[k * 4 + 1] = half(L[k * 3 + 1] * edge);
      A[k * 4 + 2] = half(L[k * 3 + 2] * edge);
      A[k * 4 + 3] = half(1 - (1 - a[k]) * edge);
      const l = Math.hypot(D[k * 2], D[k * 2 + 1]);
      const w = L[k * 3] * 0.5 + L[k * 3 + 1] * 0.5 + 1e-4;
      const q = l > 0 ? Math.min(1, l / w) / l : 0;
      B[k * 4] = half(D[k * 2] * q);
      B[k * 4 + 1] = half(D[k * 2 + 1] * q);
      B[k * 4 + 3] = half(emit[k] * edge);
      if (!(i % 3) && !(j % 3)) {
        // the lie of the land is smooth: every third texel is enough
        const y = half(plan.floor(x, z));
        for (let jj = j; jj < Math.min(FH, j + 3); jj++) for (let ii = i; ii < Math.min(FW, i + 3); ii++) B[(jj * FW + ii) * 4 + 2] = y;
      }
    }
  const tex = (data) => {
    const t = new THREE.DataTexture(data, FW, FH, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  return { A: tex(A), B: tex(B), light: L, block, occ };
}

/** Repeated box blur of a w × h grid (close to a gaussian of radius r texels). */
export function blur(src, w, h, r, passes) {
  const R = Math.max(1, Math.round(r));
  let a = src.slice();
  let b = new Float32Array(src.length);
  const k = 1 / (2 * R + 1);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < h; j++) {
      let s = 0;
      const o = j * w;
      for (let i = -R; i <= R; i++) s += a[o + clamp(i, 0, w - 1)];
      for (let i = 0; i < w; i++) {
        b[o + i] = s * k;
        s += a[o + Math.min(w - 1, i + R + 1)] - a[o + Math.max(0, i - R)];
      }
    }
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let j = -R; j <= R; j++) s += b[clamp(j, 0, h - 1) * w + i];
      for (let j = 0; j < h; j++) {
        a[j * w + i] = s * k;
        s += b[Math.min(h - 1, j + R + 1) * w + i] - b[Math.max(0, j - R) * w + i];
      }
    }
  }
  return a;
}

// --- the ground plan as a texture ----------------------------------------------------------
/** Streets (red), trodden paths (green) and squares (blue), painted top-down at `k` texels per metre. */
export function surfaceMap(plan, k = 4) {
  const c = document.createElement('canvas');
  c.width = Math.round((AREA.x1 - AREA.x0) * k);
  c.height = Math.round((AREA.z1 - AREA.z0) * k);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = g.lineCap = 'round';
  const X = (x) => (x - AREA.x0) * k;
  const Z = (z) => (z - AREA.z0) * k;
  for (const q of plan.squares) {
    g.fillStyle = '#00f';
    g.beginPath();
    g.roundRect(X(q.x - q.rx), Z(q.z - q.rz), q.rx * 2 * k, q.rz * 2 * k, q.round * k);
    g.fill();
  }
  for (const kind of ['street', 'path']) {
    g.strokeStyle = g.fillStyle = kind === 'street' ? '#f00' : '#0f0';
    for (const w of plan.ways) {
      if (w.kind !== kind) continue;
      g.lineWidth = w.w * k;
      g.beginPath();
      w.pts.forEach((p, i) => (i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z))));
      if (w.closed) g.closePath();
      g.stroke();
    }
  }
  // soften the edges over about a metre: a shader can break them up with noise, or cut them clean
  const w = c.width;
  const h = c.height;
  const src = g.getImageData(0, 0, w, h).data;
  let a = new Uint8ClampedArray(src);
  let b = new Uint8ClampedArray(src);
  for (let pass = 0; pass < 4; pass++)
    for (const d of [4, w * 4]) {
      for (let j = 1; j < h - 1; j++)
        for (let i = 1; i < w - 1; i++) {
          const o = (j * w + i) * 4;
          for (let q = 0; q < 3; q++) b[o + q] = (a[o + q - d] + a[o + q] * 2 + a[o + q + d]) >> 2;
        }
      [a, b] = [b, a];
    }
  const t = new THREE.DataTexture(new Uint8Array(a.buffer), w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

let detail = null;
/** A tiling texture of surface detail: r fine grain, g soft clouds, b cobbles, a planks and streaks. (Made once.) */
export function detailTexture(size = 256) {
  if (detail) return detail;
  const wrapNoise = (x, y, n, seed) => {
    // value noise that repeats every n cells
    const h = (a, b) => {
      let v = Math.imul(((a % n) + n) % n, 374761393) + Math.imul(((b % n) + n) % n, 668265263) + seed * 1013;
      v = Math.imul(v ^ (v >>> 13), 1274126177);
      return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
    };
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const u = smooth(0, 1, x - ix);
    const v = smooth(0, 1, y - iy);
    return (h(ix, iy) * (1 - u) + h(ix + 1, iy) * u) * (1 - v) + (h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u) * v;
  };
  const octaves = (x, y, n, seed, k) => {
    let s = 0;
    let a = 0.5;
    let t = 0;
    for (let i = 0; i < k; i++) {
      s += a * wrapNoise(x * n, y * n, n, seed + i);
      t += a;
      a *= 0.55;
      n *= 2;
    }
    return s / t;
  };
  // cobbles: a jittered brick bond, height falling off towards the joints
  const CELLS = 8;
  const cob = (x, y) => {
    let best = 9;
    let second = 9;
    let id = 0;
    const cx = Math.floor(x * CELLS);
    const cy = Math.floor(y * CELLS);
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const a = cx + i;
        const b = cy + j;
        const off = ((b % 2) + 2) % 2 ? 0.5 : 0;
        const jx = 0.5 + off * 0.9 + (wrapNoise(a + 0.01, b + 0.01, CELLS, 5) - 0.5) * 0.42;
        const jy = 0.5 + (wrapNoise(a + 0.01, b + 0.01, CELLS, 6) - 0.5) * 0.36;
        const d = Math.max(Math.abs(x * CELLS - a - jx) * 0.95, Math.abs(y * CELLS - b - jy)) * 0.6 + Math.hypot(x * CELLS - a - jx, y * CELLS - b - jy) * 0.45;
        if (d < best) {
          second = best;
          best = d;
          id = wrapNoise(a + 0.01, b + 0.01, CELLS, 8);
        } else if (d < second) second = d;
      }
    return smooth(0.02, 0.24, second - best) * (0.72 + id * 0.28);
  };
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = i / size;
      const y = j / size;
      const k = (j * size + i) * 4;
      data[k] = octaves(x, y, 32, 1, 3) * 255;
      data[k + 1] = octaves(x, y, 4, 11, 5) * 255;
      data[k + 2] = cob(x, y) * 255;
      data[k + 3] = octaves(x * 1, y * 0.125, 32, 21, 2) * 255;
    }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return (detail = t);
}

// --- the shader --------------------------------------------------------------------------------
const COMMON = /* glsl */ `
  uniform sampler2D uFieldA;
  uniform sampler2D uFieldB;
  uniform vec4 uFieldBox;
  uniform sampler2D uDetail;
  uniform float uTime, uLamp, uGlow, uWrap;
  uniform vec4 uFlood[2];
  uniform vec3 uFloodColor;
  uniform vec4 uPool; // the middle (x, z) and the reach (x, z) of a lamp over the whole model
  uniform vec4 uSee; // what is being filmed (xyz), and how far round it the view is kept clear (0: it isn't)
  uniform float uGap; // what is no more than this in front of it stays
  varying vec3 vWP;
  varying vec3 vWN;
  varying vec4 vAux;
  vec2 fieldUv(vec2 xz) { return (xz - uFieldBox.xy) * uFieldBox.zw; }
  // a lamp post or a tree between the camera and what it films dissolves (its foot stays standing)
  bool inTheWay(vec3 p, float up) {
    if (uSee.w <= 0.0 || up < 0.5) return false;
    vec3 d = uSee.xyz - cameraPosition;
    float far = length(d);
    d /= far;
    vec3 q = p - cameraPosition;
    float t = dot(q, d);
    if (t > far - uGap) return false;
    float r = length(q - d * t) * far / (max(t, 0.1) * uSee.w);
    float gone = (1.0 - smoothstep(0.75, 1.15, r)) * smoothstep(0.5, 1.3, up);
    return gone > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  }
  float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // light the town's lamps throw on a surface at p with normal n
  vec3 lampLight(vec4 A, vec4 B, vec3 n, float up) {
    vec3 dir = normalize(vec3(B.x, 0.62 - up * 0.1, B.y) + 1e-4);
    float nd = clamp((dot(n, dir) + uWrap) / (1.0 + uWrap), 0.0, 1.0);
    return A.rgb * nd * (1.0 - smoothstep(2.4, 8.5, up)) * uLamp;
  }
  // the landmarks are floodlit from the ground in front of them
  vec3 floodLight(vec3 p, vec3 n, float up) {
    float s = 0.0;
    for (int i = 0; i < 2; i++) {
      float r = 1.0 - smoothstep(0.72, 1.0, length(p.xz - uFlood[i].xy) / uFlood[i].z);
      s += r * uFlood[i].w * (exp(-up * 0.075) + 0.16) * smoothstep(0.4, 3.0, up);
    }
    return uFloodColor * s * clamp(0.16 + 0.84 * dot(n, normalize(vec3(0.25, -0.12, 0.96))), 0.0, 1.0);
  }
  // the lamps and lit windows mirrored in a flat, slightly rough surface: they smear out towards the viewer
  float lampMirror(vec3 p, vec3 n) {
    vec3 r = reflect(normalize(p - cameraPosition), n);
    if (r.y < 0.03) return 0.0;
    vec2 k = r.xz / r.y;
    float s = 0.0;
    for (int i = 0; i < 9; i++) {
      float h = 0.9 + float(i) * 0.55;
      float w = 1.0 - abs(h - 3.1) / 3.0;
      s += texture2D(uFieldB, fieldUv(p.xz + k * h)).a * w * w;
    }
    return s * 0.42;
  }
  // bend a normal by a height (in metres) given at this pixel
  vec3 bumpNormal(vec3 n, vec3 vp, float h) {
    vec3 sx = dFdx(vp), sy = dFdy(vp);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - g);
  }
`;

/**
 * Make a material part of the town: lit by the baked lamps, shaded where it meets the ground,
 * with the per-vertex shade / glow / gloss / kind of the Pen (aux: false for ordinary geometry).
 * hooks (GLSL, all optional): decl, vertex, albedo, rough, normal, key (sun and sky light so far,
 * before the lamps), light (all of it), final, fog.
 * solid: the things that are filmed themselves (cars, Anna) never dissolve in front of the camera.
 * In scope: vWP, vWN (world position and normal), wn (normalised, facing us), kind, A and B (the fields),
 * up (height above the ground).
 */
export function townShader(mat, uniforms, hooks = {}, { aux = true, key = '', solid = false } = {}) {
  const id = `town|${key}|${aux}|${solid}|${Object.values(hooks).join('').length}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${aux ? 'attribute vec4 aux;' : ''}\nuniform float uTime, uCheer;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying vec4 vAux;\n${hooks.vertexDecl || ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vAux = ${aux ? 'aux' : 'vec4(1.0, 0.0, 0.0, 0.0)'};
        ${aux ? 'if (abs(aux.w * 15.0 - 5.0) < 0.3) transformed.y += uCheer * max(0.0, sin(uTime * 11.0 + aux.z * 40.0)) * 0.22;' : ''}
        ${hooks.vertex || ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        { vec4 tw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          tw = instanceMatrix * tw;
        #endif
        vWP = (modelMatrix * tw).xyz; }
        vWN = inverseTransformDirection(transformedNormal, viewMatrix);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${hooks.decl || ''}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wn = normalize(vWN) * (gl_FrontFacing ? 1.0 : -1.0);
        float kind = floor(vAux.w * 15.0 + 0.5);
        vec4 A = texture2D(uFieldA, fieldUv(vWP.xz));
        vec4 B = texture2D(uFieldB, fieldUv(vWP.xz));
        float up = max(0.0, vWP.y - B.z);
        ${solid ? '' : 'if (inTheWay(vWP, up)) discard;'}
        ${hooks.albedo || ''}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (kind != 5.0) roughnessFactor = mix(roughnessFactor, 0.2, vAux.z);
        ${hooks.rough || ''}`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${hooks.normal || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vAux.y * uGlow;`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        { vec3 bn = inverseTransformDirection(normal, viewMatrix);
          float open = mix(A.a, 1.0, smoothstep(0.0, 2.4, up)) * vAux.x;
          reflectedLight.indirectDiffuse *= open;
          reflectedLight.indirectSpecular *= open;
          reflectedLight.directDiffuse *= mix(1.0, vAux.x, 0.6);
          ${hooks.key || ''}
          vec3 lampE = lampLight(A, B, bn, up) * mix(1.0, vAux.x, 0.7) + floodLight(vWP, bn, up);
          reflectedLight.directDiffuse += lampE * BRDF_Lambert(material.diffuseColor);
          ${hooks.light || ''} }`,
      )
      .replace('#include <opaque_fragment>', `${hooks.final || ''}\n#include <opaque_fragment>`);
    if (hooks.pars) sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${hooks.pars}`);
    if (hooks.fog) sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', hooks.fog);
  };
  mat.customProgramCacheKey = () => id;
  // three's clone() doesn't copy the patch, and the board clones materials of things it fades
  const clone = mat.clone;
  mat.clone = function () {
    return townShader(clone.call(this), uniforms, hooks, { aux, key, solid });
  };
  return mat;
}

/** The uniforms every town material shares. */
export function townUniforms(fields, detail, { lamp = 1, glow = 1.4, wrap = 0.35, floodColor = '#ffc285' } = {}) {
  return {
    uFieldA: { value: fields.A },
    uFieldB: { value: fields.B },
    uFieldBox: { value: new THREE.Vector4(AREA.x0, AREA.z0, 1 / (AREA.x1 - AREA.x0), 1 / (AREA.z1 - AREA.z0)) },
    uDetail: { value: detail },
    uTime: { value: 0 },
    uCheer: { value: 0 },
    uLamp: { value: lamp },
    uGlow: { value: glow },
    uWrap: { value: wrap },
    uFlood: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
    uFloodColor: { value: new THREE.Color(floodColor) },
    uPool: { value: new THREE.Vector4(-6, -8, 108, 82) },
    uSee: { value: new THREE.Vector4(0, 0, 0, 0) },
    uGap: { value: 1.6 },
  };
}

export { fbm };
