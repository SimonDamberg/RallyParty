// The land around the circuit: flat Uppland plain near the town, a ridge for
// the castle, the royal mounds at Gamla Uppsala, Fyrisån's channel, and gentle
// wooded hills on the horizon. One big mesh whose grid is dense in the middle
// and coarse far away.
import * as THREE from 'three';
import { meadowTexture } from './textures.js';

// --- smooth 2D value noise (not tiling) -----------------------------------
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * sx;
  const b = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * sx;
  return a + (b - a) * sy;
}
export function fbm(x, y, oct = 4) {
  let s = 0;
  let a = 0.5;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    s += vnoise(x, y) * a;
    n += a;
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return s / n;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const dome = (d, flat = 0) => (d < flat ? 1 : d < 1 ? 0.5 + 0.5 * Math.cos((Math.PI * (d - flat)) / (1 - flat)) : 0);

export const RIVER_W = 11;
export const RIVER_LEVEL = -0.9;
export const RIVER_BED = -2.4;
/** Fyrisån's centre line (z as a function of x). */
export function riverZ(x) {
  return -78 + Math.sin(x * 0.018) * 5 + Math.sin(x * 0.0071 + 1) * 6;
}

/**
 * Height field. `features` = { hills: [{x, z, rx, rz, h}], mounds: [{x, z, r, h}] }.
 */
export function makeHeight(features) {
  return (x, z) => {
    let h = 0;
    const r = Math.hypot(x / 1.25, z);
    const dr = Math.abs(z - riverZ(x));
    const far = smooth(220, 420, r) * smooth(14, 60, dr);
    if (far > 0) h += far * (fbm(x * 0.006 + 3, z * 0.006 + 7) * 34 - 9);
    for (const k of features.hills) h += k.h * dome(Math.hypot((x - k.x) / k.rx, (z - k.z) / k.rz), k.flat || 0);
    for (const m of features.mounds) {
      const d = Math.hypot(x - m.x, z - m.z) / m.r;
      if (d < 1) h += m.h * Math.pow(Math.cos((d * Math.PI) / 2), 1.4);
    }
    // the river channel
    if (dr < RIVER_W / 2 + 1.5) h = Math.min(h, RIVER_BED + (h - RIVER_BED) * smooth(RIVER_W / 2 - 1.8, RIVER_W / 2 + 0.6, dr));
    return h;
  };
}

/** Builds the terrain mesh for a height function. */
export function terrainMesh(height, { extent = 900, segments = 300 } = {}) {
  const N = segments;
  const map = (t) => extent * (0.22 * t + 0.78 * t ** 5);
  const coords = [];
  for (let i = 0; i <= N; i++) coords.push(map((i / N) * 2 - 1));
  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  const col = new Float32Array((N + 1) * (N + 1) * 3);
  const uv = new Float32Array((N + 1) * (N + 1) * 2);
  const c = new THREE.Color();
  const lush = new THREE.Color('#4a7434');
  const dry = new THREE.Color('#6f8a42');
  const dark = new THREE.Color('#33582c');
  const mud = new THREE.Color('#6e6a4a');
  let k = 0;
  for (let j = 0; j <= N; j++) {
    const z = coords[j];
    for (let i = 0; i <= N; i++) {
      const x = coords[i];
      const y = height(x, z);
      pos[k * 3] = x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = z;
      uv[k * 2] = x / 4;
      uv[k * 2 + 1] = z / 4;
      const n1 = fbm(x * 0.02, z * 0.02, 3);
      const n2 = fbm(x * 0.11 + 40, z * 0.11, 2);
      c.copy(lush).lerp(dry, THREE.MathUtils.clamp(n1 * 1.6 - 0.45, 0, 1));
      c.lerp(dark, THREE.MathUtils.clamp((0.5 - n2) * 0.8, 0, 0.45));
      if (y < -0.3) c.lerp(mud, THREE.MathUtils.clamp(-y / 1.2, 0, 1));
      col[k * 3] = c.r;
      col[k * 3 + 1] = c.g;
      col[k * 3 + 2] = c.b;
      k++;
    }
  }
  const idx = new Uint32Array(N * N * 6);
  let t = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i;
      const b = a + 1;
      const d = a + N + 1;
      const e = d + 1;
      idx.set([a, d, b, b, d, e], t);
      t += 6;
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  // pushed back in depth so flat patches laid on it (lawn, fields, squares) always win
  const mat = new THREE.MeshStandardMaterial({ map: meadowTexture(), vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * A flat patch (field, square, park) that follows the terrain: a subdivided
 * w×d plane at (x, z) rotated by rot, lifted `lift` above the ground.
 */
export function drapedPatch(height, x, z, w, d, rot, material, { lift = 0.06, uvScale = 1, step = 3 } = {}) {
  const geo = new THREE.PlaneGeometry(w, d, Math.max(1, Math.ceil(w / step)), Math.max(1, Math.ceil(d / step)));
  geo.rotateX(-Math.PI / 2);
  geo.rotateY(rot);
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const wx = p.getX(i) + x;
    const wz = p.getZ(i) + z;
    p.setXYZ(i, wx, height(wx, wz) + lift, wz);
    uv.setXY(i, (uv.getX(i) * w) / uvScale, (uv.getY(i) * d) / uvScale);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}
