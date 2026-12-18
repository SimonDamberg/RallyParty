// Trees built from alpha-tested leaf cards (the way games do foliage): a bark
// trunk with a few branches, and a crown of crossed cards whose normals point
// out from the crown centre so the whole tree shades like a soft volume.
// Each species is one geometry, drawn with instancing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './canvas.js';
import { leafTexture, spruceTexture, birchBarkTexture, barkTexture, foliageMaterial } from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);

/** A tapered cylinder from a to b, UVs in metres (u around, v up). */
function limb(a, b, r0, r1, segs = 7, uScale = 1, vScale = 2) {
  const len = a.distanceTo(b);
  const geo = new THREE.CylinderGeometry(r1, r0, len, segs, 1, true);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * Math.PI * 2 * r0) / uScale, (uv.getY(i) * len) / vScale);
  geo.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  geo.applyQuaternion(q);
  geo.translate(a.x, a.y, a.z);
  return geo;
}

/**
 * One card: quad centred at `c`, with right/up axes. Normal and colour are set
 * later from the crown shape.
 */
function card(c, right, up, w, h, uv = [0, 0, 1, 1]) {
  const p = [
    c.clone().addScaledVector(right, -w / 2).addScaledVector(up, -h / 2),
    c.clone().addScaledVector(right, w / 2).addScaledVector(up, -h / 2),
    c.clone().addScaledVector(right, w / 2).addScaledVector(up, h / 2),
    c.clone().addScaledVector(right, -w / 2).addScaledVector(up, h / 2),
  ];
  return { p, uv: [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]] };
}

function cardsGeometry(cards, normalOf, colorOf) {
  const pos = [];
  const nrm = [];
  const col = [];
  const uvs = [];
  const idx = [];
  for (const c of cards) {
    const base = pos.length / 3;
    c.p.forEach((p, i) => {
      pos.push(p.x, p.y, p.z);
      const n = normalOf(p);
      nrm.push(n.x, n.y, n.z);
      const k = colorOf(p, n);
      col.push(k, k, k);
      uvs.push(c.uv[i * 2], c.uv[i * 2 + 1]);
    });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

/** Random unit vector. */
function randDir(r) {
  const z = r() * 2 - 1;
  const a = r() * Math.PI * 2;
  const s = Math.sqrt(1 - z * z);
  return new THREE.Vector3(Math.cos(a) * s, z, Math.sin(a) * s);
}

/** Broad-leaved tree (birch or lime/oak). Returns { wood, leaves } geometries. */
function broadleaf(kind, seed) {
  const r = rng(seed);
  const birch = kind === 'birch';
  const H = birch ? 9.5 : 8.5; // overall height
  const trunkH = birch ? 8 : 4.2;
  const cy = birch ? 6.4 : 5.6; // crown centre
  const rad = birch ? new THREE.Vector3(2.1, 3.1, 2.1) : new THREE.Vector3(3.5, 2.9, 3.5);
  const wood = [];
  const lean = new THREE.Vector3((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4);
  const top = new THREE.Vector3(0, trunkH, 0).add(lean);
  wood.push(limb(new THREE.Vector3(0, -0.2, 0), top, birch ? 0.19 : 0.38, birch ? 0.07 : 0.2, 9));
  // branches reaching into the crown
  const nb = birch ? 6 : 7;
  for (let i = 0; i < nb; i++) {
    const t = birch ? 0.35 + r() * 0.55 : 0.75 + r() * 0.25;
    const from = new THREE.Vector3(0, 0, 0).lerp(top, t);
    const a = (i / nb) * Math.PI * 2 + r();
    const to = new THREE.Vector3(Math.cos(a) * rad.x * 0.75, cy + (r() - 0.3) * rad.y * 0.8, Math.sin(a) * rad.z * 0.75);
    wood.push(limb(from, to, birch ? 0.06 : 0.16, birch ? 0.02 : 0.05, 5));
  }
  // crown: clusters of three crossed cards scattered through an ellipsoid
  const cards = [];
  const clusters = birch ? 20 : 28;
  for (let i = 0; i < clusters; i++) {
    const d = randDir(r);
    const f = Math.pow(r(), 0.45);
    const c = new THREE.Vector3(d.x * rad.x * f, cy + d.y * rad.y * f, d.z * rad.z * f);
    if (birch) c.y -= (1 - Math.abs(d.y)) * 0.3; // drooping skirts
    const s = birch ? 1.7 + r() * 0.8 : 2.4 + r() * 1.0;
    for (let k = 0; k < 3; k++) {
      const n = randDir(r);
      const right = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
      const up = new THREE.Vector3().crossVectors(right, n).normalize();
      cards.push(card(c, right, up, s, s * (birch ? 1.25 : 1)));
    }
  }
  const centre = new THREE.Vector3(0, cy, 0);
  const leaves = cardsGeometry(
    cards,
    (p) => {
      const n = p.clone().sub(centre).divide(rad).normalize();
      return n.multiplyScalar(0.85).add(new THREE.Vector3(0, 0.3, 0)).normalize();
    },
    (p, n) => {
      // ambient occlusion: darker low down and deep inside the crown
      const depth = p.clone().sub(centre).divide(rad).length();
      return THREE.MathUtils.clamp(0.42 + depth * 0.42 + n.y * 0.16, 0.35, 1.05);
    },
  );
  void H;
  return { wood: mergeGeometries(wood), leaves };
}

/** Norway spruce: a straight trunk with tiers of drooping branch cards. */
function spruce(seed, tiers, perTier, widthK = 0.62) {
  const r = rng(seed);
  const H = 12;
  const wood = [limb(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, H - 1, 0), 0.32, 0.05, 7)];
  const cards = [];
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = 1.3 + f * (H - 2.8);
    const reach = 3.1 * Math.pow(1 - f, 1.1) + 0.45;
    for (let k = 0; k < perTier; k++) {
      const a = ((k + (t % 2) * 0.5) / perTier) * Math.PI * 2 + (r() - 0.5) * 0.5;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const droop = -0.32 - r() * 0.25 + f * 0.25;
      const along = out.clone().multiplyScalar(Math.cos(droop)).add(new THREE.Vector3(0, Math.sin(droop), 0)).normalize();
      const len = reach * (0.85 + r() * 0.3);
      const side = new THREE.Vector3().crossVectors(along, UP).normalize();
      // tilt the card so it is mostly horizontal but visible from the side too
      const flat = side.clone().applyAxisAngle(along, (r() - 0.5) * 0.9);
      const c = new THREE.Vector3(0, y, 0).addScaledVector(along, len / 2);
      cards.push(card(c, flat, along, Math.max(0.9, len * widthK), len));
    }
  }
  // the leader at the top
  for (const a of [0, Math.PI / 2]) {
    const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    cards.push(card(new THREE.Vector3(0, H - 1.1, 0), right, UP, 1.1, 2.2));
  }
  const leaves = cardsGeometry(
    cards,
    (p) => new THREE.Vector3(p.x, 0.55 + p.y * 0.02, p.z).normalize(),
    (p) => {
      const d = Math.hypot(p.x, p.z);
      const reach = 3.1 * Math.pow(1 - THREE.MathUtils.clamp((p.y - 1.3) / (H - 2.8), 0, 1), 1.1) + 0.45;
      return THREE.MathUtils.clamp(0.38 + (d / reach) * 0.55 + (p.y / H) * 0.2, 0.32, 1.05);
    },
  );
  return { wood: mergeGeometries(wood), leaves };
}

let SPECIES = null;
function species() {
  if (SPECIES) return SPECIES;
  const birchWood = new THREE.MeshStandardMaterial({ map: birchBarkTexture(), roughness: 0.75 });
  const brownWood = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 });
  const birchLeaves = foliageMaterial(leafTexture('birch'));
  const broadLeaves = foliageMaterial(leafTexture('broad'));
  const needles = foliageMaterial(spruceTexture(), { roughness: 0.9 });
  SPECIES = {
    birch: { ...broadleaf('birch', 3), woodMat: birchWood, leafMat: birchLeaves },
    lime: { ...broadleaf('lime', 5), woodMat: brownWood, leafMat: broadLeaves },
    spruce: { ...spruce(7, 12, 9), woodMat: brownWood, leafMat: needles },
    spruceFar: { ...spruce(9, 6, 6, 0.95), woodMat: brownWood, leafMat: needles },
  };
  return SPECIES;
}

const TINTS = {
  birch: ['#ffffff', '#f2ffe0', '#fff4d8', '#e8f4d0'],
  lime: ['#ffffff', '#e8f2d8', '#f6fbe6', '#dfe9cc'],
  spruce: ['#ffffff', '#e6efe6', '#f2f6ea', '#dfe6dc'],
  spruceFar: ['#d8e2dc', '#cdd8d2', '#e0e8e0'],
};

/** Collects tree placements, then builds one pair of instanced meshes per species. */
export class Forest {
  constructor() {
    this.list = { birch: [], lime: [], spruce: [], spruceFar: [] };
  }

  add(kind, x, z, scale = 1, y = 0) {
    this.list[kind].push({ x, z, s: scale, y });
  }

  get count() {
    return Object.values(this.list).reduce((a, l) => a + l.length, 0);
  }

  /**
   * Builds instanced meshes per species, split into square chunks of `cell`
   * metres so the camera and the sun's shadow pass can skip trees out of view.
   */
  build(scene, cell = 220) {
    const sp = species();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    const r = rng(77);
    const chunks = [];
    for (const [kind, all] of Object.entries(this.list)) {
      const cells = new Map();
      for (const t of all) {
        const key = `${Math.floor(t.x / cell)},${Math.floor(t.z / cell)}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(t);
      }
      for (const list of cells.values()) chunks.push([kind, list]);
    }
    for (const [kind, list] of chunks) {
      if (!list.length) continue;
      const s = sp[kind];
      // distant spruces are all needles from afar: skip their trunks
      const wood = kind === 'spruceFar' ? null : new THREE.InstancedMesh(s.wood, s.woodMat, list.length);
      const leaves = new THREE.InstancedMesh(s.leaves, s.leafMat, list.length);
      list.forEach((t, i) => {
        q.setFromAxisAngle(UP, r() * Math.PI * 2);
        const sy = t.s * (0.9 + r() * 0.25);
        m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.s, sy, t.s));
        wood?.setMatrixAt(i, m);
        leaves.setMatrixAt(i, m);
        const tints = TINTS[kind];
        leaves.setColorAt(i, col.set(tints[Math.floor(r() * tints.length)]));
      });
      leaves.castShadow = kind !== 'spruceFar';
      leaves.receiveShadow = true;
      leaves.computeBoundingSphere();
      scene.add(leaves);
      if (wood) {
        wood.castShadow = wood.receiveShadow = true;
        wood.computeBoundingSphere();
        scene.add(wood);
      }
    }
  }
}
