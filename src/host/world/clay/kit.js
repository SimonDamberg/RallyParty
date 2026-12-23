// Clay look: shared materials, a batcher that merges static scenery into a few
// draw calls, a placement grid, and the clay restyle for cars, Anna and the dice.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOW_FX } from '../../engine.js';
import { lumpy, noiseTexture } from './toolkit.js';

let bumpTex = null;
/** Thumbprint noise shared by every clay material. */
export function clayBump() {
  return (bumpTex ||= noiseTexture(256, { scale: 10, octaves: 4, contrast: 1.4, seed: 11, repeat: [2, 2] }));
}

const mats = new Map();
/**
 * A clay material. Materials are cached per colour and options, so scenery
 * that shares a colour shares a material and can be merged.
 *   role: 'clay' (default), 'ground' (big flat areas, softer bump), 'decal'
 *   (printed texture, light bump), 'glass', 'water', 'gold'
 */
export function clay(color, { role = 'clay', map = null, transparent = false, side = THREE.FrontSide, opacity = 1, bumpScale = null, emissive = null } = {}) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const key = `${role}|${c.getHexString()}|${map?.uuid || ''}|${transparent}|${side}|${opacity}|${bumpScale}|${emissive}`;
  let m = mats.get(key);
  if (m) return m;
  const hsl = {};
  c.getHSL(hsl);
  const rough = { glass: 0.3, water: 0.42, gold: 0.55, decal: 0.8 }[role] ?? 0.9;
  const params = {
    color: c,
    map,
    roughness: rough,
    metalness: role === 'gold' ? 0.25 : 0,
    bumpMap: clayBump(),
    bumpScale: bumpScale ?? { ground: 1.1, decal: 0.6, water: 0.7, glass: 0.3 }[role] ?? 2.2,
    transparent,
    opacity,
    side,
    envMapIntensity: role === 'gold' || role === 'glass' || role === 'water' ? 1.2 : 0.6,
  };
  if (emissive) Object.assign(params, { emissive: new THREE.Color(emissive), emissiveIntensity: 0.35 });
  if (LOW_FX) m = new THREE.MeshStandardMaterial(params);
  else
    m = new THREE.MeshPhysicalMaterial({
      ...params,
      // The soft, slightly fuzzy edge of modelling clay.
      sheen: role === 'glass' || role === 'water' ? 0 : 0.7,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color().setHSL(hsl.h, hsl.s * 0.6, Math.min(0.85, hsl.l + 0.3)),
    });
  mats.set(key, m);
  return m;
}

/** Squish a geometry a little so it looks hand-made (no-op when amp is 0). */
export function squish(geo, amp = 0.06, seed = 0, freq = 1.6) {
  return amp > 0 ? lumpy(geo, amp, freq, seed) : geo;
}

// --- batching ----------------------------------------------------------------------
/**
 * Collects static meshes and merges them per material into one mesh each, so a
 * world of hundreds of trees and houses costs a few dozen draw calls.
 */
export class Batch {
  constructor() {
    this.groups = new Map();
  }
  /** Add `geo` with `material` placed by `matrix` (the geometry is copied). */
  add(geo, material, matrix) {
    let g = geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.morphAttributes = {};
    g.clearGroups();
    const key = `${material.uuid}|${g.index ? 'i' : 'n'}`;
    let grp = this.groups.get(key);
    if (!grp) this.groups.set(key, (grp = { material, geos: [] }));
    grp.geos.push(g);
  }
  /** Add every mesh under `obj` (its current world transforms). */
  addObject(obj) {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) this.add(o.geometry, o.material, o.matrixWorld);
    });
  }
  /** Merge and add to `parent`. Returns the meshes. */
  build(parent, { castShadow = true, receiveShadow = true, lab = 'scenery' } = {}) {
    const out = [];
    for (const { material, geos } of this.groups.values()) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, material);
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
      m.userData.lab = lab;
      parent.add(m);
      out.push(m);
    }
    this.groups.clear();
    return out;
  }
}

// --- placement ----------------------------------------------------------------------
/** Circles already taken by scenery, in a coarse grid for fast overlap tests. */
export class Taken {
  constructor(cell = 8) {
    this.cell = cell;
    this.grid = new Map();
  }
  _key(ix, iz) {
    return ix * 73856093 + iz * 19349663;
  }
  add(x, z, r) {
    const c = this.cell;
    for (let ix = Math.floor((x - r) / c); ix <= Math.floor((x + r) / c); ix++)
      for (let iz = Math.floor((z - r) / c); iz <= Math.floor((z + r) / c); iz++) {
        const k = this._key(ix, iz);
        let list = this.grid.get(k);
        if (!list) this.grid.set(k, (list = []));
        list.push([x, z, r]);
      }
  }
  hits(x, z, r) {
    const c = this.cell;
    for (let ix = Math.floor((x - r) / c); ix <= Math.floor((x + r) / c); ix++)
      for (let iz = Math.floor((z - r) / c); iz <= Math.floor((z + r) / c); iz++) {
        const list = this.grid.get(this._key(ix, iz));
        if (list) for (const [px, pz, pr] of list) if ((px - x) ** 2 + (pz - z) ** 2 < (pr + r) ** 2) return true;
      }
    return false;
  }
}

// --- restyling the game pieces ----------------------------------------------------------
/** Keep player colours recognisable but lift very dark ones so they read as clay. */
function lift(c, minL, sat) {
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * sat), Math.max(hsl.l, minL));
  return c;
}

let toyClay = null;
/** The vehicles (model/toys.js) moulded in clay: their colours are in the geometry. */
function clayToy(m) {
  if (!toyClay) {
    toyClay = clay('#ffffff', { role: 'decal', map: m.map }).clone();
    toyClay.vertexColors = true;
    toyClay.bumpScale = 1.4;
    if (toyClay.sheen) {
      toyClay.sheen = 0.35;
      toyClay.sheenColor.set('#9a918c');
    }
  }
  return toyClay;
}

/**
 * Turn the materials of a car, Anna or the dice into clay. Reversible with
 * unclay(), because the same objects move between worlds in the lobby.
 */
export function clayify(obj, { anna = false } = {}) {
  const conv = new Map();
  obj.traverse((o) => {
    if (!o.isMesh || o.isSprite || Array.isArray(o.material) || o.userData.preClay) return;
    const m = o.material;
    if (m.isMeshBasicMaterial || m.isShaderMaterial) {
      // ink hulls (Anna's outlines) don't belong in a clay world
      if (m.side === THREE.BackSide) {
        o.userData.preClay = { visible: o.visible };
        o.visible = false;
      }
      return;
    }
    let nm = conv.get(m);
    if (!nm) {
      const lum = m.color.r * 0.2126 + m.color.g * 0.7152 + m.color.b * 0.0722;
      let role = 'clay';
      let color = m.color.clone();
      if (m.map) role = 'decal';
      else if (m.emissive && m.emissiveIntensity > 0.2 && m.emissive.r + m.emissive.g + m.emissive.b > 0.3) role = 'lamp';
      else if (m.metalness >= 0.6) color.lerp(new THREE.Color('#a9a39b'), 0.5);
      else if (m.isMeshPhysicalMaterial && m.clearcoat >= 0.9 && m.roughness <= 0.12 && lum < 0.03) role = 'glass';
      else if (m.isMeshPhysicalMaterial && m.clearcoat > 0.3) lift(color, 0.22, 0.92);
      if (anna && m.color.getHexString() === '76767c') color = new THREE.Color('#9b9ba1');
      if (role === 'glass') color = new THREE.Color('#2d3550');
      if (role === 'lamp') nm = m;
      else if (m.userData.toy) nm = clayToy(m);
      else {
        nm = clay(color, { role: role === 'decal' ? 'decal' : role, map: m.map, transparent: m.transparent, opacity: m.opacity, side: m.side });
        if (m.polygonOffset) {
          nm = nm.clone();
          nm.polygonOffset = true;
          nm.polygonOffsetFactor = m.polygonOffsetFactor;
        }
        if (m.emissiveMap) {
          // the dice: keep its number readable but drop the glow
          nm = nm.clone();
          nm.emissive = new THREE.Color('#ffffff');
          nm.emissiveMap = m.emissiveMap;
          nm.emissiveIntensity = 0.12;
        }
      }
      conv.set(m, nm);
    }
    o.userData.preClay = { material: m };
    o.material = nm;
  });
  return obj;
}

/** Undo clayify(), and take off anything a world added (userData.clayExtra). */
export function unclay(obj) {
  const extras = [];
  obj.traverse((o) => {
    if (o.userData.clayExtra) extras.push(o);
    const pre = o.userData.preClay;
    if (!pre) return;
    if (pre.material) o.material = pre.material;
    if (pre.visible != null) o.visible = pre.visible;
    delete o.userData.preClay;
  });
  for (const o of extras) o.removeFromParent();
  return obj;
}
