// Clay props for the scenery around the circuit: trees, bushes, rocks,
// flowers, houses, fences, clouds, hills, mountains, ponds and the themed
// pieces of each map (farm, seaside, winter). Static props go into the
// scenery Batch (merged per material, so hundreds of them cost a few draw
// calls); moving ones (windmill sails, boats, balloons, smoke) are their own
// meshes with an updater.
//
// Every prop takes the scenery context `ctx` from ClayWorld.buildScenery:
//   ctx.add(geo, color | material, matrix)   static geometry
//   ctx.scene, ctx.T (palette), ctx.R (seeded random), ctx.updaters
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clay, squish } from './kit.js';
import { canvasTexture, shadeHex } from './toolkit.js';

// --- helpers ----------------------------------------------------------------------------
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
/** Placement matrix: position, rotation (rx, ry, rz) and scale (s or sx/sy/sz). */
export function M(x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s } = {}) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
}

const geos = new Map();
/** A cached geometry (built once, shared by every world). */
export function G(key, make) {
  let g = geos.get(key);
  if (!g) geos.set(key, (g = make()));
  return g;
}
/** One of `n` lumpy variants of a shape, picked with r in [0, 1). */
export function V(key, n, r, make, amp, freq = 1.6) {
  const i = Math.min(n - 1, Math.floor(r * n));
  return G(`${key}#${i}`, () => squish(make(), amp, i * 7.3 + 1, freq));
}
export const roundBox = (w, h, d, r = 0.15) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

/** A triangular prism with soft edges, ridge along x (roofs). */
export function prism(w, d, h, bevel = 0.08) {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0);
  s.lineTo(d / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

/** Merge geometry parts [geo, matrix] into one mesh. */
export function merged(parts, material) {
  const list = parts.map(([g, m]) => {
    const c = g.clone();
    if (m) c.applyMatrix4(m);
    for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
    return c.index ? c.toNonIndexed() : c;
  });
  const mesh = new THREE.Mesh(mergeGeometries(list), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const texCache = new Map();
/** Horizontal bands (lighthouse, beach huts lying down…), along v. */
function bands(colors, count) {
  const key = `bands|${colors}|${count}`;
  if (!texCache.has(key)) {
    const t = canvasTexture(8, 64 * colors.length, (g, w, h) => {
      colors.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(0, (i * h) / colors.length, w, h / colors.length + 1);
      });
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, count);
    texCache.set(key, t);
  }
  return texCache.get(key);
}
/** Vertical bands, along u (awnings, umbrellas, balloons). */
export function stripes(colors, count) {
  const key = `stripes|${colors}|${count}`;
  if (!texCache.has(key)) {
    const t = canvasTexture(64 * colors.length, 8, (g, w, h) => {
      colors.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect((i * w) / colors.length, 0, w / colors.length + 1, h);
      });
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(count, 1);
    texCache.set(key, t);
  }
  return texCache.get(key);
}
const striped = (colors, count, o = {}) => clay('#ffffff', { map: stripes(colors, count), ...o });
const banded = (colors, count, o = {}) => clay('#ffffff', { map: bands(colors, count), ...o });

export const pick = (R, list) => list[Math.floor(R() * list.length)];

// --- plants ---------------------------------------------------------------------------------
/**
 * A tree. kinds: 'round' (blob canopy), 'pine' (stacked cones, optional
 * snow), 'poplar' (tall ellipsoid), 'palm', 'apple' (round with fruit),
 * 'birch' (white trunk).
 */
export function tree(ctx, x, z, { s = 1, kind = 'round', leaf = null, snow = false, ry = null } = {}) {
  const { T, R } = ctx;
  const rot = ry ?? R() * 6.28;
  const lean = (R() - 0.5) * 0.12;
  const colorL = leaf || pick(R, T.leaves);
  const trunkC = kind === 'birch' ? '#efe9df' : T.trunk;
  if (kind === 'pine') {
    ctx.add(G('trunkS', () => new THREE.CylinderGeometry(0.2, 0.28, 1, 8)), T.trunk, M(x, 0.5 * s, z, { s }));
    const tiers = 3;
    for (let i = 0; i < tiers; i++) {
      const r = (1.55 - i * 0.38) * s;
      const h = (1.7 - i * 0.25) * s;
      const y = (0.8 + i * 1.05) * s;
      const cone = V('pine', 4, R(), () => new THREE.ConeGeometry(1, 1, 12, 3), 0.05, 2.2);
      ctx.add(cone, colorL, M(x, y + h / 2, z, { ry: rot + i, sx: r, sy: h, sz: r }));
      if (snow) {
        const cap = V('pinecap', 3, R(), () => new THREE.ConeGeometry(1, 1, 12, 2, true), 0.04, 2.4);
        ctx.add(cap, T.snow, M(x, y + h * 0.72 + 0.03, z, { ry: rot + i * 2, sx: r * 0.62, sy: h * 0.56, sz: r * 0.62 }));
      }
    }
    return;
  }
  if (kind === 'palm') {
    // a bent trunk of stacked rings, leaves drooping from the top
    const segs = 7;
    const bend = 0.6 + R() * 0.8;
    const dir = R() * 6.28;
    let px = x;
    let pz = z;
    let py = 0;
    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const dx = Math.cos(dir) * bend * 0.12 * t * 2;
      const dz = Math.sin(dir) * bend * 0.12 * t * 2;
      const r = (0.3 - t * 0.1) * s;
      ctx.add(V('palmseg', 3, R(), () => new THREE.CylinderGeometry(0.85, 1, 1, 9), 0.04), i % 2 ? T.trunk : shadeHex(T.trunk, 0.06), M(px, py + 0.32 * s, pz, { sx: r, sy: 0.7 * s, sz: r, rz: -Math.cos(dir) * t * 0.25, rx: Math.sin(dir) * t * 0.25 }));
      px += dx * s;
      pz += dz * s;
      py += 0.62 * s;
    }
    const top = py + 0.2 * s;
    const fronds = 7;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * Math.PI * 2 + R() * 0.3;
      const frond = V('frond', 3, R(), () => new THREE.SphereGeometry(1, 12, 6), 0.03, 2);
      const len = (1.5 + R() * 0.4) * s;
      ctx.add(frond, i % 2 ? colorL : shadeHex(colorL, -0.06), M(px + Math.cos(a) * len * 0.62, top - 0.18 * s, pz + Math.sin(a) * len * 0.62, { ry: -a + Math.PI / 2, rx: 0.42, sx: 0.36 * s, sy: 0.09 * s, sz: len }));
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * 6.28;
      ctx.add(G('nut', () => new THREE.SphereGeometry(0.2, 10, 8)), '#7a5236', M(px + Math.cos(a) * 0.22 * s, top - 0.35 * s, pz + Math.sin(a) * 0.22 * s, { s }));
    }
    return;
  }
  const trunkH = (kind === 'poplar' ? 1.3 : 1.5) * s;
  ctx.add(G('trunk', () => new THREE.CylinderGeometry(0.17, 0.27, 1, 8)), trunkC, M(x, trunkH / 2, z, { sx: s, sy: trunkH, sz: s, rz: lean }));
  if (kind === 'birch') {
    for (let i = 0; i < 3; i++) ctx.add(G('birchmark', () => roundBox(0.24, 0.06, 0.2, 0.03)), '#3b3535', M(x + 0.12 * s, (0.4 + i * 0.4) * s, z + (R() - 0.5) * 0.1, { ry: R() * 6, s }));
  }
  if (kind === 'poplar') {
    ctx.add(V('blob', 5, R(), () => new THREE.SphereGeometry(1, 18, 12), 0.08, 1.8), colorL, M(x, trunkH + 1.55 * s, z, { ry: rot, sx: 0.9 * s, sy: 2.0 * s, sz: 0.9 * s }));
    return;
  }
  const main = (kind === 'birch' ? 0.95 : 1.15) * s;
  ctx.add(V('blob', 5, R(), () => new THREE.SphereGeometry(1, 18, 12), 0.08, 1.8), colorL, M(x, trunkH + main * 0.78, z, { ry: rot, sx: main, sy: main * 0.92, sz: main }));
  const extra = R() < 0.6 ? 2 : 1;
  for (let i = 0; i < extra; i++) {
    const a = rot + i * 2.4;
    const r = main * (0.62 + R() * 0.12);
    ctx.add(V('blob', 5, R(), () => new THREE.SphereGeometry(1, 18, 12), 0.08, 1.8), shadeHex(colorL, i ? 0.04 : -0.04), M(x + Math.cos(a) * main * 0.62, trunkH + main * (0.45 + R() * 0.4), z + Math.sin(a) * main * 0.62, { s: r }));
  }
  if (kind === 'apple')
    for (let i = 0; i < 6; i++) {
      const a = R() * 6.28;
      const h = trunkH + main * (0.35 + R() * 0.8);
      ctx.add(G('apple', () => new THREE.SphereGeometry(0.15, 8, 6)), i % 3 ? '#d9423a' : '#f0c34a', M(x + Math.cos(a) * main * 0.9, h, z + Math.sin(a) * main * 0.9, { s }));
    }
}

export function bush(ctx, x, z, { s = 1, color = null } = {}) {
  const { T, R } = ctx;
  const c = color || pick(R, T.leaves);
  const n = 2 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28;
    const r = (0.45 + R() * 0.25) * s;
    ctx.add(V('bush', 4, R(), () => new THREE.SphereGeometry(1, 14, 10), 0.09, 2), i ? shadeHex(c, 0.05) : c, M(x + Math.cos(a) * 0.35 * s * i, r * 0.6, z + Math.sin(a) * 0.35 * s * i, { sx: r, sy: r * 0.85, sz: r }));
  }
}

export function rock(ctx, x, z, { s = 1, color = null, sink = 0.3 } = {}) {
  const { T, R } = ctx;
  ctx.add(V('rock', 5, R(), () => new THREE.DodecahedronGeometry(1, 1), 0.12, 1.4), color || T.rock, M(x, s * (0.55 - sink), z, { ry: R() * 6, sx: s * (0.9 + R() * 0.4), sy: s * 0.65, sz: s }));
}

/** A small patch of flowers on stems. */
export function flowers(ctx, x, z, { n = 5, colors = null, spread = 0.7 } = {}) {
  const { T, R } = ctx;
  const cols = colors || T.flowers;
  for (let i = 0; i < n; i++) {
    const fx = x + (R() - 0.5) * spread * 2;
    const fz = z + (R() - 0.5) * spread * 2;
    const h = 0.28 + R() * 0.22;
    ctx.add(G('stem', () => new THREE.CylinderGeometry(0.025, 0.03, 1, 5)), T.leaves[0], M(fx, h / 2, fz, { sy: h }));
    ctx.add(G('petals', () => squish(new THREE.SphereGeometry(0.13, 10, 6), 0.02, 3, 6)), pick(R, cols), M(fx, h, fz, { sy: 0.55 }));
    ctx.add(G('eye', () => new THREE.SphereGeometry(0.055, 8, 5)), '#f6d14a', M(fx, h + 0.06, fz));
  }
}

/** Little clumps of grass blades. */
export function tuft(ctx, x, z, { s = 1, color = null } = {}) {
  const { T, R } = ctx;
  const c = color || T.grass2;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.28 + R();
    ctx.add(G('blade', () => new THREE.ConeGeometry(0.07, 0.5, 5)), c, M(x + Math.cos(a) * 0.08, 0.2 * s, z + Math.sin(a) * 0.08, { rx: Math.sin(a) * 0.35, rz: -Math.cos(a) * 0.35, s }));
  }
}

// --- buildings ------------------------------------------------------------------------------
/** A small house: walls, a gable roof, door, windows and a chimney. Front is local +z. */
export function house(ctx, x, z, ry, { w = 3.2, d = 2.6, h = 2.2, wall = null, roof = null, s = 1, chimney = true, snow = false, door = '#8a5a3c', windows = '#bfe3f0' } = {}) {
  const { T, R } = ctx;
  const wc = wall || pick(R, T.walls);
  const rc = roof || pick(R, T.roofs);
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(squish(roundBox(w, h, d, 0.18), 0.03, x + z, 1.2), wc, M(0, h / 2, 0));
  const rh = d * 0.55;
  put(squish(prism(w + 0.5, d + 0.7, rh, 0.1), 0.03, x - z, 1.2), rc, M(0, h - 0.05, 0));
  if (snow) put(squish(prism(w + 0.6, d + 0.8, rh * 0.62, 0.12), 0.04, x, 1.4), T.snow, M(0, h + rh * 0.42, 0));
  // door and windows on the front, a window on each side
  put(G('door', () => roundBox(0.7, 1.25, 0.14, 0.08)), door, M(w * 0.22, 0.63, d / 2 + 0.03));
  put(G('knob', () => new THREE.SphereGeometry(0.05, 6, 5)), T.gold, M(w * 0.22 + 0.2, 0.62, d / 2 + 0.11));
  const win = G('win', () => roundBox(0.6, 0.6, 0.1, 0.06));
  const frame = G('frame', () => roundBox(0.78, 0.78, 0.08, 0.08));
  const wins = [
    [-w * 0.22, h * 0.55, d / 2 + 0.03, 0],
    [w / 2 + 0.03, h * 0.55, 0, Math.PI / 2],
    [-w / 2 - 0.03, h * 0.55, 0, -Math.PI / 2],
  ];
  for (const [wx, wy, wz, wr] of wins) {
    put(frame, '#f6efe4', M(wx, wy, wz, { ry: wr }));
    put(win, windows, M(wx + Math.sin(wr) * 0.03, wy, wz + Math.cos(wr) * 0.03, { ry: wr }));
  }
  if (chimney) {
    put(G('chim', () => squish(roundBox(0.5, 1.1, 0.5, 0.1), 0.02, 2)), shadeHex(wc, -0.18), M(-w * 0.28, h + rh * 0.55, -d * 0.12));
    if (snow) put(G('chimsnow', () => squish(roundBox(0.62, 0.18, 0.62, 0.08), 0.02, 4)), T.snow, M(-w * 0.28, h + rh * 0.55 + 0.58, -d * 0.12));
  }
  return { x, z, top: h + rh, w, d, ry, s };
}

/** A fence along a polyline: posts and two rails. */
export function fence(ctx, pts, { color = '#f4ede1', post = 1.6, y = 0 } = {}) {
  const postGeo = G('fpost', () => squish(roundBox(0.18, 0.9, 0.18, 0.06), 0.01, 1));
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / post));
    const ry = Math.atan2(-(bz - az), bx - ax);
    for (let k = 0; k <= n; k++) {
      if (k === 0 && i > 0) continue;
      const t = k / n;
      ctx.add(postGeo, color, M(ax + (bx - ax) * t, y + 0.45, az + (bz - az) * t));
    }
    for (const ry2 of [0.35, 0.68]) ctx.add(G('frail', () => roundBox(1, 0.1, 0.07, 0.03)), color, M((ax + bx) / 2, y + ry2, (az + bz) / 2, { ry, sx: len }));
  }
}

// --- sky and land -----------------------------------------------------------------------------
/** A puffy clay cloud as its own mesh (so it can drift). */
export function cloud(ctx, x, y, z, { s = 1, color = null, flat = 0.75 } = {}) {
  const { T, R } = ctx;
  const parts = [];
  const n = 4 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    const r = (1.0 + R() * 0.7) * (1 - Math.abs(t) * 0.7);
    parts.push([V('cloudpuff', 4, R(), () => new THREE.SphereGeometry(1, 20, 14), 0.1, 1.1), M(t * 3.4, (R() - 0.2) * 0.5 + r * 0.25, (R() - 0.5) * 1.2, { s: r })]);
  }
  const mesh = merged(parts, clay(color || T.cloud, { bumpScale: 1.4 }));
  mesh.scale.set(s, s * flat, s);
  mesh.position.set(x, y, z);
  mesh.rotation.y = R() * 6.28;
  mesh.castShadow = false;
  ctx.scene.add(mesh);
  return mesh;
}

/** A soft grassy hill (a squashed lumpy dome). */
export function hill(ctx, x, z, { r = 8, h = 4, color = null, y = 0 } = {}) {
  const { T, R } = ctx;
  const dome = V('dome', 4, R(), () => new THREE.SphereGeometry(1, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.04, 2.2);
  ctx.add(dome, color || T.grass2, M(x, y - 0.05, z, { ry: R() * 6, sx: r, sy: h, sz: r * (0.8 + R() * 0.3) }), { ground: true });
}

/** A big lumpy mountain with an optional snow cap. */
export function mountain(ctx, x, z, { r = 30, h = 50, color = null, snow = 0.42, snowColor = null, y = 0 } = {}) {
  const { T, R } = ctx;
  const ry = R() * 6.28;
  const body = V('mount', 4, R(), () => new THREE.ConeGeometry(1, 1, 28, 12), 0.05, 2.6);
  ctx.add(body, color || T.mountain, M(x, y + h / 2, z, { ry, sx: r, sy: h, sz: r }));
  if (snow > 0) {
    const capH = h * snow;
    const cap = V('mountcap', 3, R(), () => new THREE.ConeGeometry(1, 1, 28, 6), 0.045, 3);
    const k = (capH / h) * 1.07;
    ctx.add(cap, snowColor || T.snow, M(x, y + h - capH / 2 + h * 0.01, z, { ry, sx: r * k, sy: capH, sz: r * k }));
    // drips of snow around the cap's edge
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + R() * 0.4;
      const rr = r * (capH / h) * 0.98;
      const blob = V('drip', 3, R(), () => new THREE.SphereGeometry(1, 12, 8), 0.06, 2);
      ctx.add(blob, snowColor || T.snow, M(x + Math.cos(a) * rr, y + h - capH - r * 0.02, z + Math.sin(a) * rr, { sx: r * 0.07, sy: r * (0.08 + R() * 0.06), sz: r * 0.07 }));
    }
  }
}

/** A pond: water with a sandy shore, pebbles and lily pads. Returns the water mesh. */
export function pond(ctx, x, z, { rx = 5, rz = 4, ry = 0, lilies = 3, water = null, shore = null, ice = false } = {}) {
  const { T, R } = ctx;
  const disc = G('pondDisc', () => new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2));
  ctx.add(disc, clay(shore || T.sand, { role: 'ground' }), M(x, 0.03, z, { ry, sx: rx + 1.1, sz: rz + 1.1 }));
  const wm = clay(water || (ice ? T.ice : T.water), { role: ice ? 'glass' : 'water' });
  ctx.add(disc, wm, M(x, 0.06, z, { ry, sx: rx, sz: rz }));
  const n = Math.round((rx + rz) * 2.2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + R() * 0.2;
    const lx = Math.cos(a) * (rx + 0.35);
    const lz = Math.sin(a) * (rz + 0.35);
    const c = Math.cos(ry);
    const sn = Math.sin(ry);
    const s = 0.28 + R() * 0.22;
    ctx.add(V('pebble', 4, R(), () => new THREE.SphereGeometry(1, 10, 7), 0.12, 2), R() < 0.5 ? T.rock : shadeHex(T.rock, 0.1), M(x + lx * c + lz * sn, 0.08, z - lx * sn + lz * c, { sx: s * 1.3, sy: s * 0.6, sz: s }));
  }
  if (!ice)
    for (let i = 0; i < lilies; i++) {
      const a = R() * 6.28;
      const d = R() * 0.6;
      const c = Math.cos(ry);
      const sn = Math.sin(ry);
      const lx = Math.cos(a) * rx * d;
      const lz = Math.sin(a) * rz * d;
      ctx.add(G('lily', () => new THREE.CircleGeometry(0.45, 16, 0.4, 5.6).rotateX(-Math.PI / 2)), T.leaves[2], M(x + lx * c + lz * sn, 0.08, z - lx * sn + lz * c, { ry: R() * 6 }));
    }
}

/** A floating mini-island with a tree or two, as its own bobbing mesh group. */
export function islet(ctx, x, y, z, { r = 4, top = null, side = null, trees = 1, kind = 'round', snow = false, bob = 0.6 } = {}) {
  const { T, R } = ctx;
  const g = new THREE.Group();
  const parts = [];
  const topC = top || T.grass;
  parts.push([V('isletTop', 3, R(), () => new THREE.CylinderGeometry(1, 0.92, 0.5, 20, 1), 0.04, 1.6), M(0, 0, 0, { sx: r, sz: r * 0.85 })]);
  const under = merged([[V('isletUnder', 3, R(), () => new THREE.ConeGeometry(1, 1, 16, 4), 0.08, 1.4), M(0, -r * 0.55 - 0.25, 0, { rx: Math.PI, sx: r * 0.88, sy: r * 1.1, sz: r * 0.75 })]], clay(side || T.soil));
  g.add(merged(parts, clay(topC, { role: 'ground' })), under);
  const subParts = [];
  const sub = { ...ctx, add: (geo, mat, m) => subParts.push([geo, typeof mat === 'string' ? clay(mat) : mat, m]) };
  for (let i = 0; i < trees; i++) tree(sub, (R() - 0.5) * r * 0.8, (R() - 0.5) * r * 0.6, { s: 0.7 + R() * 0.3, kind, snow });
  const byMat = new Map();
  for (const [geo, mat, m] of subParts) {
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push([geo, m.clone().premultiply(M(0, 0.25, 0))]);
  }
  for (const [mat, list] of byMat) g.add(merged(list, mat));
  g.position.set(x, y, z);
  ctx.scene.add(g);
  const ph = R() * 6;
  // Floating islands bob; ones sitting in water or lava keep still (bob 0).
  if (bob) ctx.updaters.push((dt, t) => (g.position.y = y + Math.sin(t * 0.6 + ph) * bob));
  return g;
}

// --- farm (Meadow) ----------------------------------------------------------------------------
export function barn(ctx, x, z, ry, { s = 1 } = {}) {
  const { T } = ctx;
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  const w = 7;
  const d = 5;
  const h = 3.6;
  put(squish(roundBox(w, h, d, 0.2), 0.04, 3, 1), T.barn, M(0, h / 2, 0));
  // gambrel roof: two prisms
  put(squish(prism(w + 0.6, d + 0.8, 1.4, 0.1), 0.04, 5, 1), T.barnRoof, M(0, h - 0.05, 0));
  put(squish(prism(w + 0.4, d * 0.62, 1.4, 0.1), 0.04, 6, 1), T.barnRoof, M(0, h + 0.85, 0));
  // big doors with white crosses
  put(roundBox(2.6, 2.6, 0.14, 0.08), shadeHex(T.barn, -0.08), M(0, 1.3, d / 2 + 0.04));
  for (const a of [0.78, -0.78]) put(roundBox(3.4, 0.18, 0.1, 0.05), '#f6efe4', M(0, 1.3, d / 2 + 0.13, { rz: a }));
  put(roundBox(2.9, 0.2, 0.12, 0.05), '#f6efe4', M(0, 2.65, d / 2 + 0.1));
  put(roundBox(1.0, 0.9, 0.12, 0.06), '#f6efe4', M(0, h + 0.5, d / 2 + 0.24));
  put(roundBox(0.7, 0.6, 0.1, 0.06), '#3a3236', M(0, h + 0.5, d / 2 + 0.31));
  for (const sx of [-1, 1]) put(roundBox(0.18, h, 0.16, 0.05), '#f6efe4', M(sx * (w / 2 - 0.05), h / 2, d / 2 + 0.04));
}

export function silo(ctx, x, z, { h = 7, r = 1.4 } = {}) {
  const { T } = ctx;
  ctx.add(G('siloBody', () => squish(new THREE.CylinderGeometry(1, 1, 1, 20, 4), 0.02, 2, 2)), T.silo, M(x, h / 2, z, { sx: r, sy: h, sz: r }));
  for (let i = 1; i < 4; i++) ctx.add(G('siloRing', () => new THREE.TorusGeometry(1, 0.05, 6, 24).rotateX(Math.PI / 2)), shadeHex(T.silo, -0.15), M(x, (h * i) / 4, z, { s: r * 1.02 }));
  ctx.add(G('siloCap', () => squish(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.03, 4)), T.barnRoof, M(x, h, z, { s: r * 1.05 }));
}

export function haybale(ctx, x, z, { ry = 0, s = 1 } = {}) {
  const { T } = ctx;
  ctx.add(G('hay', () => squish(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 18, 1), 0.04, 1, 2)), T.hay, M(x, 0.72 * s, z, { ry, rz: Math.PI / 2, s }));
  for (const sx of [-1, 1]) ctx.add(G('haySwirl', () => new THREE.TorusGeometry(0.4, 0.05, 6, 18)), shadeHex(T.hay, -0.12), M(x + Math.cos(ry) * sx * 0.61 * s, 0.72 * s, z - Math.sin(ry) * sx * 0.61 * s, { ry: ry + Math.PI / 2, s }));
}

export function sheep(ctx, x, z, { ry = 0, s = 1 } = {}) {
  const { R } = ctx;
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28;
    put(V('wool', 3, R(), () => new THREE.SphereGeometry(1, 12, 9), 0.1, 2.5), '#fbf8f2', M(Math.cos(a) * 0.25, 0.78 + Math.sin(a * 2) * 0.06, Math.sin(a) * 0.32, { s: 0.42 }));
  }
  put(G('sheepHead', () => squish(new THREE.SphereGeometry(0.26, 12, 9), 0.02, 2)), '#3d3538', M(0, 0.85, 0.62, { sz: 1.25 }));
  for (const ex of [-0.22, 0.22]) put(G('sheepEar', () => new THREE.SphereGeometry(0.1, 8, 6)), '#3d3538', M(ex, 0.95, 0.55, { sx: 1.6, sy: 0.6 }));
  for (const [lx, lz] of [[-0.2, -0.28], [0.2, -0.28], [-0.2, 0.28], [0.2, 0.28]]) put(G('sheepLeg', () => new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6)), '#3d3538', M(lx, 0.25, lz));
}

/** A ploughed field with rows of crops, `w` x `d` metres. */
export function field(ctx, x, z, ry, { w = 10, d = 7, crop = null, soil = null } = {}) {
  const { T, R } = ctx;
  const m = M(x, 0, z, { ry });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(squish(roundBox(w, 0.3, d, 0.14), 0.03, x, 0.6), soil || T.soil, M(0, 0.0, 0));
  const rows = Math.max(2, Math.floor(d / 1.15));
  const c = crop || pick(R, [T.leaves[1], T.leaves[3], '#f0c34a']);
  for (let i = 0; i < rows; i++) {
    const rz = -d / 2 + 0.6 + (i * (d - 1.2)) / (rows - 1);
    put(V('row', 3, R(), () => new THREE.CapsuleGeometry(0.28, 1, 4, 8).rotateZ(Math.PI / 2), 0.05, 2.5), c, M(0, 0.28, rz, { sx: (w - 1.2) / 1.56, sy: 0.8, sz: 1 }));
  }
}

/** A windmill whose sails turn. Returns the group. */
export function windmill(ctx, x, z, ry, { s = 1 } = {}) {
  const { T } = ctx;
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(G('millTower', () => squish(new THREE.CylinderGeometry(1.2, 1.9, 7, 16, 4), 0.04, 2, 1.4)), T.millWall, M(0, 3.5, 0));
  put(G('millCap', () => squish(new THREE.ConeGeometry(1.65, 1.9, 16, 2), 0.04, 3)), T.millRoof, M(0, 7.9, 0));
  put(G('millDoor', () => roundBox(0.9, 1.5, 0.3, 0.1)), '#8a5a3c', M(0, 0.75, 1.85));
  put(G('millWin', () => roundBox(0.55, 0.55, 0.2, 0.08)), '#bfe3f0', M(0, 4.4, 1.48));
  put(G('millHub', () => new THREE.CylinderGeometry(0.28, 0.28, 0.9, 12).rotateX(Math.PI / 2)), '#8a5a3c', M(0, 6.8, 1.55));
  const sails = new THREE.Group();
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const arm = M(0, 0, 0, { rz: a });
    parts.push([G('sailArm', () => roundBox(0.18, 4.2, 0.12, 0.05).translate(0, 2.1, 0)), arm]);
    parts.push([G('sailCloth', () => squish(roundBox(1.15, 3.1, 0.08, 0.04), 0.02, 5).translate(0.68, 2.55, 0)), arm]);
  }
  const p = parts.map(([g, mm]) => [g, mm]);
  sails.add(merged(p.filter((_, i) => i % 2 === 0), clay('#8a5a3c')), merged(p.filter((_, i) => i % 2 === 1), clay(T.sail)));
  sails.position.set(0, 6.8, 2.05);
  const holder = new THREE.Group();
  holder.position.set(x, 0, z);
  holder.rotation.y = ry;
  holder.scale.setScalar(s);
  holder.add(sails);
  ctx.scene.add(holder);
  ctx.updaters.push((dt) => (sails.rotation.z -= dt * 0.7));
  return holder;
}

/** A hot-air balloon drifting up and down. */
export function balloon(ctx, x, y, z, { colors = null, s = 1 } = {}) {
  const { T, R } = ctx;
  const g = new THREE.Group();
  const prof = new THREE.SplineCurve([[0.35, 0], [0.75, 0.45], [1.35, 1.15], [1.68, 1.95], [1.7, 2.65], [1.48, 3.25], [1.0, 3.65], [0.42, 3.86], [0, 3.9]].map(([px, py]) => new THREE.Vector2(px, py))).getPoints(24);
  const env = new THREE.Mesh(G('envelope', () => new THREE.LatheGeometry(prof, 24)), striped(colors || [pick(R, T.roofs), '#f6efe4'], 6));
  env.castShadow = true;
  const basket = new THREE.Mesh(G('basket', () => squish(roundBox(0.8, 0.6, 0.8, 0.12), 0.02, 1)), clay('#a0703f'));
  basket.position.y = -0.9;
  basket.castShadow = true;
  g.add(env, basket);
  for (const [rx, rz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
    const rope = new THREE.Mesh(G('rope', () => new THREE.CylinderGeometry(0.03, 0.03, 1.2, 4)), clay('#6f5a48'));
    rope.position.set(rx, -0.25, rz);
    g.add(rope);
  }
  g.scale.setScalar(s);
  g.position.set(x, y, z);
  ctx.scene.add(g);
  const ph = R() * 6;
  ctx.updaters.push((dt, t) => {
    g.position.y = y + Math.sin(t * 0.4 + ph) * 1.5;
    g.rotation.y = Math.sin(t * 0.2 + ph) * 0.3;
  });
  return g;
}

// --- seaside (Bay) ----------------------------------------------------------------------------
export function lighthouse(ctx, x, z, { s = 1 } = {}) {
  const { T } = ctx;
  const m = M(x, 0, z, { s });
  const put = (geo, mat, lm) => ctx.add(geo, mat, m.clone().multiply(lm));
  put(G('lhBase', () => squish(new THREE.CylinderGeometry(2.4, 2.8, 1.2, 18), 0.06, 1)), T.rock, M(0, 0.6, 0));
  put(G('lhTower', () => squish(new THREE.CylinderGeometry(1.15, 1.7, 9, 18, 6), 0.025, 2, 1.6)), banded([T.brandRed, '#f6efe4'], 3), M(0, 5.7, 0));
  put(G('lhGallery', () => squish(new THREE.CylinderGeometry(1.7, 1.6, 0.35, 18), 0.02, 3)), '#3a3236', M(0, 10.35, 0));
  put(G('lhRail', () => new THREE.TorusGeometry(1.6, 0.06, 6, 24).rotateX(Math.PI / 2)), '#3a3236', M(0, 10.9, 0));
  put(G('lhLamp', () => new THREE.CylinderGeometry(0.95, 0.95, 1.4, 12)), clay('#ffe9a3', { role: 'glass' }), M(0, 11.2, 0));
  put(G('lhRoof', () => squish(new THREE.ConeGeometry(1.35, 1.3, 16), 0.03, 4)), T.brandRed, M(0, 12.55, 0));
  put(G('lhBall', () => new THREE.SphereGeometry(0.25, 10, 8)), '#3a3236', M(0, 13.3, 0));
  put(G('lhDoor', () => roundBox(0.9, 1.6, 0.3, 0.1)), '#3a3236', M(0, 2.0, 1.56));
}

/** A striped beach hut, front local +z. */
export function beachHut(ctx, x, z, ry, { color = null } = {}) {
  const { T, R } = ctx;
  const c = color || pick(R, T.roofs);
  const m = M(x, 0, z, { ry });
  const put = (geo, mat, lm) => ctx.add(geo, mat, m.clone().multiply(lm));
  put(G('hutBody', () => squish(roundBox(1.8, 2.2, 1.8, 0.12), 0.02, 2)), striped([c, '#f6efe4'], 3), M(0, 1.1 + 0.2, 0));
  put(G('hutRoof', () => squish(prism(2.2, 2.3, 0.9, 0.08), 0.02, 3)), c, M(0, 2.4 + 0.2, 0));
  put(G('hutDoor', () => roundBox(0.8, 1.4, 0.1, 0.06)), shadeHex(c, -0.2), M(0, 0.95, 0.93));
  put(G('hutDeck', () => roundBox(2.2, 0.2, 2.6, 0.06)), T.wood, M(0, 0.1, 0.3));
}

export function umbrella(ctx, x, z, { color = null, towel = true } = {}) {
  const { T, R } = ctx;
  const c = color || pick(R, T.roofs);
  const tilt = (R() - 0.5) * 0.3;
  ctx.add(G('umbPole', () => new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6)), '#f6efe4', M(x, 1.15, z, { rz: tilt }));
  ctx.add(G('umbTop', () => squish(new THREE.ConeGeometry(1.4, 0.6, 16, 1, true), 0.02, 2)), striped([c, '#f6efe4'], 4, { side: THREE.DoubleSide }), M(x - Math.sin(tilt) * 1.1, 2.35, z, { rz: tilt }));
  if (towel) ctx.add(G('towel', () => roundBox(0.9, 0.06, 1.8, 0.03)), striped([pick(R, T.roofs), '#f6efe4'], 3), M(x + 1.2, 0.04, z + 0.4, { ry: R() * 0.6 }));
}

export function sandcastle(ctx, x, z, { s = 1 } = {}) {
  const { T } = ctx;
  const sand = shadeHex(T.sand, -0.05);
  ctx.add(G('scBase', () => squish(roundBox(1.6, 0.6, 1.6, 0.1), 0.03, 1)), sand, M(x, 0.3 * s, z, { s }));
  for (const [dx, dz] of [[-0.65, -0.65], [0.65, -0.65], [-0.65, 0.65], [0.65, 0.65]]) {
    ctx.add(G('scTower', () => squish(new THREE.CylinderGeometry(0.28, 0.32, 0.9, 10), 0.02, 2)), sand, M(x + dx * s, 0.45 * s, z + dz * s, { s }));
    ctx.add(G('scCone', () => new THREE.ConeGeometry(0.32, 0.4, 10)), sand, M(x + dx * s, 1.1 * s, z + dz * s, { s }));
  }
  ctx.add(G('scKeep', () => squish(new THREE.CylinderGeometry(0.42, 0.48, 1.3, 10), 0.02, 3)), sand, M(x, 0.95 * s, z, { s }));
  ctx.add(G('scFlag', () => new THREE.ConeGeometry(0.18, 0.4, 3).rotateZ(-Math.PI / 2)), T.brandRed, M(x + 0.2 * s, 2.0 * s, z, { s }));
  ctx.add(G('scPole', () => new THREE.CylinderGeometry(0.025, 0.025, 0.6, 4)), '#f6efe4', M(x, 1.85 * s, z, { s }));
}

/** A little sailing boat bobbing on the water (its own group). */
export function boat(ctx, x, z, { ry = 0, color = null, sail = true, s = 1, y = 0 } = {}) {
  const { T, R } = ctx;
  const c = color || pick(R, T.roofs);
  const g = new THREE.Group();
  const hullGeo = G('hull', () => {
    const geo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    geo.scale(0.9, 0.7, 2.1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setX(i, p.getX(i) * (1 - (p.getZ(i) / 2.1) * 0.55));
    geo.computeVertexNormals();
    return squish(geo, 0.02, 3);
  });
  const hull = new THREE.Mesh(hullGeo, clay(c));
  hull.position.y = 0.45;
  const deck = new THREE.Mesh(G('deck', () => new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(0.85, 1, 2.0)), clay(T.wood));
  deck.position.y = 0.44;
  hull.castShadow = true;
  g.add(hull, deck);
  if (sail) {
    const mast = new THREE.Mesh(G('mast', () => new THREE.CylinderGeometry(0.06, 0.07, 3.6, 6)), clay('#f6efe4'));
    mast.position.set(0, 2.2, 0.3);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0, 3.0);
    shape.lineTo(-1.6, 0.1);
    shape.closePath();
    const sailMesh = new THREE.Mesh(G('sail', () => squish(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 1 }).rotateY(-Math.PI / 2), 0.03, 4)), striped([pick(R, T.roofs), '#f6efe4'], 2));
    sailMesh.position.set(0, 0.75, 0.25);
    mast.castShadow = sailMesh.castShadow = true;
    g.add(mast, sailMesh);
  } else {
    const cabin = new THREE.Mesh(G('cabin', () => squish(roundBox(1.0, 0.7, 1.2, 0.15), 0.02, 2)), clay('#f6efe4'));
    cabin.position.set(0, 0.8, -0.3);
    cabin.castShadow = true;
    g.add(cabin);
  }
  g.position.set(x, y, z);
  g.rotation.y = ry;
  g.scale.setScalar(s);
  ctx.scene.add(g);
  const ph = R() * 6;
  ctx.updaters.push((dt, t) => {
    g.position.y = y + Math.sin(t * 1.3 + ph) * 0.12;
    g.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;
    g.rotation.x = Math.sin(t * 0.9 + ph * 2) * 0.04;
  });
  return g;
}

/** A wooden pier from (x0, z0) to (x1, z1) on posts, deck at height y. */
export function pier(ctx, x0, z0, x1, z1, { y = 0.5, w = 2.4, post = -3 } = {}) {
  const { T } = ctx;
  const len = Math.hypot(x1 - x0, z1 - z0);
  const ry = Math.atan2(x1 - x0, z1 - z0);
  const n = Math.round(len / 0.7);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    ctx.add(G('plank', () => squish(roundBox(1, 0.16, 0.6, 0.05), 0.01, 1)), i % 3 ? T.wood : shadeHex(T.wood, -0.06), M(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, { ry, sx: w }));
  }
  const posts = Math.round(len / 3);
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    for (const sd of [-1, 1]) {
      const px = x0 + (x1 - x0) * t + Math.cos(ry) * sd * (w / 2 - 0.1);
      const pz = z0 + (z1 - z0) * t - Math.sin(ry) * sd * (w / 2 - 0.1);
      ctx.add(G('pierPost', () => new THREE.CylinderGeometry(0.16, 0.16, 1, 8)), shadeHex(T.wood, -0.12), M(px, (y + post) / 2, pz, { sy: y - post }));
    }
  }
}

// --- winter (Frost) ---------------------------------------------------------------------------
export function snowman(ctx, x, z, { ry = 0, s = 1, scarf = null } = {}) {
  const { T, R } = ctx;
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  const ball = (r, y) => put(V('snowball', 3, R(), () => new THREE.SphereGeometry(1, 16, 12), 0.05, 2), T.snow, M(0, y, 0, { s: r }));
  ball(0.75, 0.62);
  ball(0.55, 1.65);
  ball(0.4, 2.45);
  put(G('nose', () => new THREE.ConeGeometry(0.08, 0.45, 8).rotateX(Math.PI / 2)), '#ee8a2a', M(0, 2.45, 0.55));
  for (const ex of [-0.14, 0.14]) put(G('coal', () => new THREE.SphereGeometry(0.06, 6, 5)), '#2e2a2c', M(ex, 2.58, 0.34));
  for (let i = 0; i < 3; i++) put(G('coal', () => new THREE.SphereGeometry(0.06, 6, 5)), '#2e2a2c', M(0, 1.45 + i * 0.22, 0.53 - Math.abs(i - 1) * 0.02));
  put(G('scarf', () => new THREE.TorusGeometry(0.38, 0.1, 8, 18).rotateX(Math.PI / 2)), scarf || T.brandRed, M(0, 2.1, 0));
  put(G('hatBrim', () => new THREE.CylinderGeometry(0.45, 0.45, 0.06, 16)), '#2e2a2c', M(0, 2.78, 0));
  put(G('hatTop', () => new THREE.CylinderGeometry(0.28, 0.3, 0.5, 16)), '#2e2a2c', M(0, 3.05, 0));
  for (const sd of [-1, 1]) put(G('arm', () => new THREE.CylinderGeometry(0.035, 0.045, 1.0, 5)), T.trunk, M(sd * 0.75, 1.85, 0, { rz: sd * -1.0 }));
}

export function penguin(ctx, x, z, { ry = 0, s = 1 } = {}) {
  const { R } = ctx;
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(V('pengBody', 2, R(), () => new THREE.CapsuleGeometry(0.32, 0.45, 4, 12), 0.02, 3), '#2f2d36', M(0, 0.58, 0));
  put(G('pengBelly', () => new THREE.SphereGeometry(0.28, 12, 10)), '#fbf8f2', M(0, 0.52, 0.12, { sx: 0.95, sy: 1.5, sz: 0.8 }));
  for (const ex of [-0.1, 0.1]) put(G('pengEye', () => new THREE.SphereGeometry(0.045, 6, 5)), '#fbf8f2', M(ex, 0.92, 0.26));
  put(G('beak', () => new THREE.ConeGeometry(0.07, 0.18, 6).rotateX(Math.PI / 2)), '#f0a030', M(0, 0.84, 0.36));
  for (const fx of [-0.12, 0.12]) put(G('pengFoot', () => new THREE.SphereGeometry(0.1, 8, 5)), '#f0a030', M(fx, 0.04, 0.12, { sx: 1, sy: 0.4, sz: 1.5 }));
  for (const sd of [-1, 1]) put(G('flipper', () => new THREE.SphereGeometry(0.1, 8, 6)), '#2f2d36', M(sd * 0.32, 0.6, 0, { sx: 0.4, sy: 1.8, sz: 0.9, rz: sd * 0.3 }));
}

export function igloo(ctx, x, z, ry, { s = 1 } = {}) {
  const { T } = ctx;
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(G('iglooDome', () => squish(new THREE.SphereGeometry(2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0.04, 2)), T.snow, M(0, 0, 0));
  put(G('iglooTunnel', () => squish(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), 0.03, 3)), T.snow, M(0, 0, 2.0));
  put(G('iglooDoor', () => new THREE.CircleGeometry(0.7, 16, 0, Math.PI)), '#3a4a5e', M(0, 0, 2.81));
  for (let i = 1; i < 4; i++) put(G('iglooRing', () => new THREE.TorusGeometry(1, 0.03, 4, 32).rotateX(Math.PI / 2)), shadeHex(T.snow, -0.08), M(0, i * 0.45, 0, { s: Math.sqrt(4 - (i * 0.45) ** 2) }));
}

/** A log cabin with a snowy roof and smoke from the chimney. */
export function cabin(ctx, x, z, ry, { s = 1 } = {}) {
  const { T, R } = ctx;
  const w = 3.4;
  const d = 2.8;
  const h = 2.2;
  house(ctx, x, z, ry, { w, d, h, s, wall: pick(R, T.walls), roof: pick(R, T.roofs), snow: true, door: '#5b3a26', windows: '#ffe6a6' });
  // log ends at the corners
  const m = M(x, 0, z, { ry, s });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (let i = 0; i < 4; i++) ctx.add(G('logEnd', () => new THREE.CylinderGeometry(0.13, 0.13, 0.3, 8).rotateZ(Math.PI / 2)), shadeHex(T.trunk, 0.12), m.clone().multiply(M(sx * (w / 2 + 0.02), 0.3 + i * 0.5, sz * (d / 2 - 0.12))));
  const top = new THREE.Vector3(-w * 0.28, h + d * 0.55 * 0.55 + 0.7, -d * 0.12).applyMatrix4(m);
  smoke(ctx, top.x, top.y, top.z);
}

/** Smoke puffs rising from (x, y, z), looping (own meshes). */
export function smoke(ctx, x, y, z) {
  const { R } = ctx;
  const puffs = [];
  const mat = clay('#eef1f4');
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(V('puff', 3, R(), () => new THREE.SphereGeometry(1, 12, 9), 0.1, 2), mat);
    ctx.scene.add(p);
    puffs.push({ p, ph: i / 4 });
  }
  ctx.updaters.push((dt, t) => {
    for (const q of puffs) {
      const k = (t * 0.25 + q.ph) % 1;
      q.p.position.set(x + Math.sin(k * 5) * 0.3 + k * 0.6, y + k * 3.2, z);
      q.p.scale.setScalar(0.25 + k * 0.45 * (1 - k * 0.6));
      q.p.visible = k < 0.92;
    }
  });
}

export function sled(ctx, x, z, ry) {
  const { T } = ctx;
  const m = M(x, 0, z, { ry });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(G('sledSeat', () => roundBox(0.8, 0.14, 1.5, 0.05)), T.brandRed, M(0, 0.38, 0));
  for (const sd of [-1, 1]) {
    put(G('sledRun', () => roundBox(0.08, 0.08, 1.7, 0.03)), '#3a3236', M(sd * 0.32, 0.06, 0));
    put(G('sledRunUp', () => roundBox(0.08, 0.4, 0.08, 0.03)), '#3a3236', M(sd * 0.32, 0.22, 0.85, { rx: -0.6 }));
    for (const zz of [-0.5, 0.45]) put(G('sledLeg', () => roundBox(0.07, 0.3, 0.07, 0.02)), '#3a3236', M(sd * 0.32, 0.2, zz));
  }
}

export function presentBox(ctx, x, z, { s = 0.6, color = null } = {}) {
  const { T, R } = ctx;
  const c = color || pick(R, T.roofs);
  const ry = R() * 6;
  ctx.add(G('gift', () => squish(roundBox(1, 1, 1, 0.1), 0.02, 2)), c, M(x, 0.5 * s, z, { ry, s }));
  for (const r of [0, Math.PI / 2]) ctx.add(G('ribbon', () => roundBox(1.04, 1.04, 0.16, 0.05)), '#f6efe4', M(x, 0.5 * s, z, { ry: ry + r, s }));
}

// --- shared bits ---------------------------------------------------------------------------
/** A string of bunting flags between two posts. */
export function bunting(ctx, x0, z0, x1, z1, { h = 3.2, colors = null, sag = 0.6 } = {}) {
  const { T } = ctx;
  const cols = colors || T.crowd;
  for (const [px, pz] of [[x0, z0], [x1, z1]]) ctx.add(G('bpost', () => new THREE.CylinderGeometry(0.08, 0.1, 1, 6)), '#f6efe4', M(px, h / 2, pz, { sy: h }));
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(3, Math.round(len / 0.9));
  const ry = Math.atan2(-(z1 - z0), x1 - x0);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const y = h - 0.1 - Math.sin(t * Math.PI) * sag;
    ctx.add(G('flag', () => squish(new THREE.ConeGeometry(0.22, 0.45, 3), 0.01, 1).rotateX(Math.PI)), cols[i % cols.length], M(x0 + (x1 - x0) * t, y - 0.24, z0 + (z1 - z0) * t, { ry, sz: 0.35 }));
  }
}
