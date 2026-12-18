// Building kit: plastered town houses (shopfront ground floor, windowed upper
// floors, cornice, chimneys, standing-seam roof) and Swedish wooden houses
// (board-and-batten walls, white corner boards, tiled roof). Every prototype
// is a handful of geometries drawn with instancing; paint colours come from
// per-instance colours through the textures' tint masks.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  facadeTextures,
  shopTextures,
  woodTextures,
  metalRoofTexture,
  tileRoofTexture,
  tintedMaterial,
} from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Box from y = y0 up, with side UVs in metres / (su, sv) so textures keep
 * their real size. Top and bottom map to a single texel `flat`.
 */
export function boxUV(w, h, d, su, sv, y0 = 0, flat = [0.05, 0.5], fit = false) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const sizes = [[d, h], [d, h], null, null, [w, h], [w, h]];
  sizes.forEach((sz, f) => {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      if (!sz) uv.setXY(k, flat[0], flat[1]);
      else if (fit) uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(sz[0] / su)), uv.getY(k) * Math.max(1, Math.round(sz[1] / sv)));
      else uv.setXY(k, (uv.getX(k) * sz[0]) / su, (uv.getY(k) * sz[1]) / sv);
    }
  });
  geo.translate(0, y0 + h / 2, 0);
  return geo;
}

/**
 * Flat-shaded polygons (convex, any winding) with UVs projected onto each
 * face in metres: u along the face's horizontal edge, v up the face.
 * constUV maps every vertex to one texel instead.
 */
export function facesGeometry(faces, su = 1, sv = 1, constUV = null) {
  const pos = [];
  const nrm = [];
  const uvs = [];
  for (let f of faces) {
    const n = new THREE.Vector3().crossVectors(f[1].clone().sub(f[0]), f[2].clone().sub(f[0])).normalize();
    // make faces point away from the polygon's own centroid axis (outwards/up)
    const c = f.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(f.length);
    const out = new THREE.Vector3(c.x, 0, c.z);
    if (n.y < -0.01 || (Math.abs(n.y) < 0.01 && n.dot(out) < 0)) {
      f = [...f].reverse();
      n.negate();
    }
    let ud = new THREE.Vector3().crossVectors(UP, n);
    if (ud.lengthSq() < 1e-6) ud.set(1, 0, 0);
    ud.normalize();
    const vd = new THREE.Vector3().crossVectors(n, ud).normalize();
    for (let i = 1; i < f.length - 1; i++) {
      for (const p of [f[0], f[i], f[i + 1]]) {
        pos.push(p.x, p.y, p.z);
        nrm.push(n.x, n.y, n.z);
        if (constUV) uvs.push(constUV[0], constUV[1]);
        else uvs.push(p.dot(ud) / su, p.dot(vd) / sv);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Gable roof along x over a w×d footprint at height y. Returns { roof, gables } faces. */
export function gableFaces(w, d, rise, y, over = 0.45) {
  const hw = w / 2 + over;
  const hd = d / 2 + over;
  const drop = (over / (d / 2)) * rise; // eaves dip below the wall top
  const roof = [
    [V(-hw, y - drop, -hd), V(hw, y - drop, -hd), V(hw, y + rise, 0), V(-hw, y + rise, 0)],
    [V(-hw, y - drop, hd), V(hw, y - drop, hd), V(hw, y + rise, 0), V(-hw, y + rise, 0)],
  ];
  const gw = w / 2;
  const gd = d / 2;
  const gables = [
    [V(-gw, y, -gd), V(-gw, y, gd), V(-gw, y + rise, 0)],
    [V(gw, y, gd), V(gw, y, -gd), V(gw, y + rise, 0)],
  ];
  return { roof, gables };
}

/** Hipped roof over a w×d footprint (w ≥ d) at height y. */
export function hipFaces(w, d, rise, y, over = 0.45) {
  const hw = w / 2 + over;
  const hd = d / 2 + over;
  const ridge = Math.max(0, (w - d) / 2);
  const drop = (over / (d / 2)) * rise;
  const yb = y - drop;
  const top = y + rise;
  if (ridge < 0.01) {
    const apex = V(0, top, 0);
    return [
      [V(-hw, yb, -hd), V(hw, yb, -hd), apex],
      [V(hw, yb, -hd), V(hw, yb, hd), apex],
      [V(hw, yb, hd), V(-hw, yb, hd), apex],
      [V(-hw, yb, hd), V(-hw, yb, -hd), apex],
    ];
  }
  return [
    [V(-hw, yb, -hd), V(hw, yb, -hd), V(ridge, top, 0), V(-ridge, top, 0)],
    [V(-hw, yb, hd), V(hw, yb, hd), V(ridge, top, 0), V(-ridge, top, 0)],
    [V(hw, yb, -hd), V(hw, yb, hd), V(ridge, top, 0)],
    [V(-hw, yb, hd), V(-hw, yb, -hd), V(-ridge, top, 0)],
  ];
}

/** Paint a geometry with a flat vertex colour (for merged trim pieces). */
export function painted(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) {
    col[i] = c.r;
    col[i + 1] = c.g;
    col[i + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function nonIndexed(geos) {
  return mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
}

const TRIM = '#efe9dc';
const BRICK = '#8a3b2a';
const STONE = '#9c968c';

// ---------------------------------------------------------------- prototypes

function townHouse({ w, d, floors, roof = 'gable', chimneys = 2 }) {
  const GH = 3.4;
  const FH = 3.2;
  const H = GH + floors * FH;
  const rise = roof === 'hip' ? Math.min(w, d) * 0.36 : d * 0.36;
  const ground = boxUV(w, GH, d, 5.2, GH, 0, [0.3, 0.5]);
  const parts = [boxUV(w, floors * FH, d, 2.6, FH, GH, [0.05, 0.5])];
  let roofFaces;
  if (roof === 'hip') roofFaces = hipFaces(w, d, rise, H + 0.3);
  else {
    const gf = gableFaces(w, d, rise, H + 0.3);
    roofFaces = gf.roof;
    parts.push(facesGeometry(gf.gables, 1, 1, [0.05, 0.5]));
  }
  const body = nonIndexed(parts);
  const trim = [
    painted(boxUV(w + 0.7, 0.42, d + 0.7, 1, 1, H - 0.12), TRIM),
    painted(boxUV(w + 0.4, 0.14, d + 0.4, 1, 1, H - 0.3), TRIM),
    painted(boxUV(w + 0.16, 0.28, d + 0.16, 1, 1, GH - 0.1), TRIM),
  ];
  for (let i = 0; i < chimneys; i++) {
    const x = (i ? 1 : -1) * w * 0.22;
    const z = (i ? -1 : 1) * d * 0.12;
    trim.push(painted(boxUV(0.8, rise + 1.4, 1.0, 1, 1, H), BRICK));
    trim[trim.length - 1].translate(x, 0, z);
    trim.push(painted(boxUV(1.0, 0.18, 1.2, 1, 1, H + rise + 1.4), STONE));
    trim[trim.length - 1].translate(x, 0, z);
  }
  return {
    footprint: [w, d],
    height: H + rise,
    parts: { ground, body, trim: nonIndexed(trim), roof: facesGeometry(roofFaces, 2, 2) },
    mats: { ground: 'shop', body: 'facade', trim: 'trim', roof: 'metal' },
  };
}

function woodHouse({ w, d, h, rise, roofMat = 'tile', chimney = true }) {
  const P = 0.55;
  const gf = gableFaces(w, d, rise, h + P, 0.5);
  const body = nonIndexed([boxUV(w, h, d, 2.4, 2.6, P, [0.08, 0.5]), facesGeometry(gf.gables, 2.4, 2.6)]);
  const trim = [painted(boxUV(w + 0.12, P, d + 0.12, 1, 1, 0), STONE)];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const g = painted(boxUV(0.2, h, 0.2, 1, 1, P), TRIM);
      g.translate((sx * w) / 2, 0, (sz * d) / 2);
      trim.push(g);
    }
  // white barge boards along the gable edges
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const len = Math.hypot(d / 2 + 0.5, rise + 0.3);
      const g = painted(new THREE.BoxGeometry(0.12, 0.28, len), TRIM);
      g.rotateX(sz * Math.atan2(rise + 0.3, d / 2 + 0.5));
      g.translate(sx * (w / 2 + 0.5), h + P + rise / 2 - 0.05, (sz * (d / 2 + 0.5)) / 2);
      trim.push(g);
    }
  }
  if (chimney) {
    const g = painted(boxUV(0.7, rise + 1.2, 0.7, 1, 1, h + P), BRICK);
    g.translate(w * 0.18, 0, -d * 0.1);
    trim.push(g);
  }
  return {
    footprint: [w, d],
    height: h + P + rise,
    parts: { body, trim: nonIndexed(trim), roof: facesGeometry(gf.roof, 2, 2) },
    mats: { body: 'wood', trim: 'trim', roof: roofMat },
  };
}

export const PROTOTYPES = {
  // town houses (w × d, floors above the shop floor)
  t7: () => townHouse({ w: 7.8, d: 11, floors: 2, chimneys: 1 }),
  t10: () => townHouse({ w: 10.4, d: 11, floors: 3 }),
  t13: () => townHouse({ w: 13, d: 12, floors: 3 }),
  t13h: () => townHouse({ w: 13, d: 12, floors: 4, roof: 'hip' }),
  t18h: () => townHouse({ w: 18.2, d: 13, floors: 4, roof: 'hip' }),
  t16: () => townHouse({ w: 15.6, d: 11, floors: 2 }),
  // wooden houses
  villa: () => woodHouse({ w: 9.6, d: 7.4, h: 5.2, rise: 3.2 }),
  cottage: () => woodHouse({ w: 7.2, d: 5.4, h: 2.8, rise: 2.6 }),
  barn: () => woodHouse({ w: 16.8, d: 9.5, h: 5.2, rise: 4.2, roofMat: 'metal', chimney: false }),
  shed: () => woodHouse({ w: 4.8, d: 3.6, h: 2.4, rise: 1.6, roofMat: 'metal', chimney: false }),
};

let MATS = null;
function materials() {
  if (MATS) return MATS;
  const f = facadeTextures();
  const s = shopTextures();
  const w = woodTextures();
  MATS = {
    facade: tintedMaterial(f.map, f.mask),
    shop: tintedMaterial(s.map, s.mask),
    wood: tintedMaterial(w.map, w.mask, { roughness: 0.92 }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    metal: new THREE.MeshStandardMaterial({ map: metalRoofTexture(), roughness: 0.42, metalness: 0.45 }),
    tile: new THREE.MeshStandardMaterial({ map: tileRoofTexture(), roughness: 0.78 }),
  };
  return MATS;
}

/** Collects building placements, then draws each prototype part with instancing. */
export class Town {
  constructor() {
    this.items = [];
    this.protos = {};
  }

  proto(kind) {
    return (this.protos[kind] ||= PROTOTYPES[kind]());
  }

  /** Footprint radius of a prototype (for spacing checks). */
  radius(kind) {
    const [w, d] = this.proto(kind).footprint;
    return Math.hypot(w, d) / 2;
  }

  add(kind, x, z, rotY, paint, roof, y = 0) {
    this.items.push({ kind, x, z, rotY, paint, roof, y });
  }

  build(scene) {
    const mats = materials();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const col = new THREE.Color();
    const byKind = {};
    for (const it of this.items) (byKind[it.kind] ||= []).push(it);
    for (const [kind, list] of Object.entries(byKind)) {
      const p = this.proto(kind);
      for (const [part, geo] of Object.entries(p.parts)) {
        const matKey = p.mats[part];
        const im = new THREE.InstancedMesh(geo, mats[matKey], list.length);
        list.forEach((it, i) => {
          q.setFromAxisAngle(UP, it.rotY);
          m.compose(new THREE.Vector3(it.x, it.y, it.z), q, one);
          im.setMatrixAt(i, m);
          if (part === 'roof') im.setColorAt(i, col.set(it.roof));
          else if (part !== 'trim') im.setColorAt(i, col.set(it.paint));
        });
        im.castShadow = true;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        scene.add(im);
      }
    }
  }
}
