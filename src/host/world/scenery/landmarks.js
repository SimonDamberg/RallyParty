// Uppsala's landmarks, modelled in some detail: the cathedral, the castle and
// its bell tower, the Gustavianum, University Hall and the old church at
// Gamla Uppsala. Each returns a THREE.Group with its base at y = 0 and its
// main front facing +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxUV, facesGeometry, gableFaces, hipFaces } from './buildings.js';
import {
  brickTexture,
  stoneTexture,
  metalRoofTexture,
  facadeTextures,
  leadedGlassTexture,
  clockTexture,
  roseWindowTexture,
  tintedMaterial,
} from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function mats() {
  const brick = brickTexture();
  const stone = stoneTexture();
  const leaded = leadedGlassTexture();
  return {
    brick: new THREE.MeshStandardMaterial({ map: brick, roughness: 0.9 }),
    stone: new THREE.MeshStandardMaterial({ map: stone, roughness: 0.92 }),
    sandstone: new THREE.MeshStandardMaterial({ map: stone, color: '#f2e6d0', roughness: 0.85 }),
    copper: new THREE.MeshStandardMaterial({ map: metalRoofTexture(), color: '#4d6660', roughness: 0.5, metalness: 0.45 }),
    darkCopper: new THREE.MeshStandardMaterial({ map: metalRoofTexture(), color: '#323d3d', roughness: 0.45, metalness: 0.5 }),
    greenCopper: new THREE.MeshStandardMaterial({ map: metalRoofTexture(), color: '#7fbfa6', roughness: 0.5, metalness: 0.25 }),
    blackRoof: new THREE.MeshStandardMaterial({ map: metalRoofTexture(), color: '#3a3a3e', roughness: 0.55, metalness: 0.25 }),
    gold: new THREE.MeshStandardMaterial({ color: '#e0b04a', metalness: 0.9, roughness: 0.25, emissive: '#4a3000', emissiveIntensity: 0.25 }),
    glass: new THREE.MeshStandardMaterial({ map: leaded, roughness: 0.25, metalness: 0.3 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1d1c20', roughness: 0.6 }),
    clock: new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.4, metalness: 0.2 }),
    rose: new THREE.MeshStandardMaterial({ map: roseWindowTexture(), roughness: 0.4 }),
  };
}

let M = null;
const getMats = () => (M ||= mats());

/** Pointed gothic arch outline, base at y = 0. */
function lancetShape(w, h) {
  const s = new THREE.Shape();
  const spring = h - w * 0.75;
  s.moveTo(-w / 2, 0);
  s.lineTo(-w / 2, spring);
  s.quadraticCurveTo(-w / 2, spring + w * 0.55, 0, h);
  s.quadraticCurveTo(w / 2, spring + w * 0.55, w / 2, spring);
  s.lineTo(w / 2, 0);
  s.closePath();
  return s;
}

/** Collects pieces in local space, merging them by material at the end. */
class Kit {
  constructor() {
    this.byMat = new Map();
  }
  add(mat, geo, { x = 0, y = 0, z = 0, ry = 0, rx = 0 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    if (!this.byMat.has(mat)) this.byMat.set(mat, []);
    this.byMat.get(mat).push(g);
    return g;
  }
  /** A gothic window on a wall: frame + leaded glass, facing direction ry. */
  lancet(w, h, at, ry) {
    const m = getMats();
    const frame = new THREE.ShapeGeometry(lancetShape(w + 0.6, h + 0.45), 6);
    const glass = new THREE.ShapeGeometry(lancetShape(w, h), 6);
    const off = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    this.add(m.sandstone, frame, { x: at.x + off.x * 0.03, y: at.y - 0.25, z: at.z + off.z * 0.03, ry });
    this.add(m.glass, glass, { x: at.x + off.x * 0.06, y: at.y, z: at.z + off.z * 0.06, ry });
  }
  build() {
    const g = new THREE.Group();
    for (const [mat, list] of this.byMat) {
      const mesh = new THREE.Mesh(mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x))), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }
}

/** Box with UVs in metres for a tiling texture of `tile` metres. */
const tb = (w, h, d, tile = 4, y0 = 0) => boxUV(w, h, d, tile, tile, y0);

/** Octagonal spire with a gentle concave sweep. */
function spireGeo(r, h, segs = 8) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector2(Math.max(0.02, r * (1 - t) * (1 - 0.18 * Math.sin(t * Math.PI))), t * h));
  }
  const geo = new THREE.LatheGeometry(pts, segs);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 2, uv.getY(i) * h * 0.5);
  return geo;
}

function finial(kit, x, y, z, s = 1) {
  const m = getMats();
  kit.add(m.gold, new THREE.SphereGeometry(0.75 * s, 16, 12), { x, y: y + 0.6 * s, z });
  kit.add(m.gold, new THREE.CylinderGeometry(0.08 * s, 0.08 * s, 3.2 * s, 6), { x, y: y + 2.6 * s, z });
  kit.add(m.gold, new THREE.BoxGeometry(1.4 * s, 0.16 * s, 0.16 * s), { x, y: y + 3.3 * s, z });
}

// ---------------------------------------------------------------- Domkyrkan

export function cathedral() {
  const m = getMats();
  const k = new Kit();
  const TW = 8.5; // tower width
  const TH = 40; // tower height (brick)
  const TX = 8.2; // tower centre x
  const NAVE_W = 15;
  const NAVE_H = 25;
  const NAVE_Z0 = -8;
  const NAVE_L = 50;
  const AISLE_W = 6;
  const AISLE_H = 12;

  // --- west towers
  for (const sx of [-1, 1]) {
    const x = sx * TX;
    k.add(m.brick, tb(TW, TH, TW), { x, z: -TW / 2 });
    // stepped corner buttresses
    for (const bx of [-1, 1])
      for (const bz of [-1, 1]) {
        const cx = x + (bx * TW) / 2;
        const cz = -TW / 2 + (bz * TW) / 2;
        k.add(m.brick, tb(1.6, TH * 0.55, 1.6), { x: cx, z: cz });
        k.add(m.brick, tb(1.2, TH * 0.82, 1.2), { x: cx, z: cz });
        k.add(m.sandstone, new THREE.ConeGeometry(0.9, 2.2, 4), { x: cx, y: TH * 0.82 + 1.1, z: cz, ry: Math.PI / 4 });
      }
    // windows on the three outward faces, clock faces and belfry openings
    const faces = [
      { ry: 0, at: (u, y) => V(x + u, y, 0.02) },
      { ry: sx * (Math.PI / 2), at: (u, y) => V(x + (sx * TW) / 2 + sx * 0.02, y, -TW / 2 + u) },
    ];
    for (const f of faces) {
      k.lancet(1.6, 6.5, f.at(0, 10), f.ry);
      k.lancet(1.4, 5, f.at(0, 19), f.ry);
      for (const u of [-1.6, 1.6]) k.lancet(1.1, 6, f.at(u, TH - 9), f.ry);
      const c = f.at(0, TH - 15);
      const off = new THREE.Vector3(Math.sin(f.ry), 0, Math.cos(f.ry));
      k.add(m.clock, new THREE.CircleGeometry(2.1, 32), { x: c.x + off.x * 0.08, y: c.y, z: c.z + off.z * 0.08, ry: f.ry });
    }
    // parapet and spire
    k.add(m.sandstone, tb(TW + 0.8, 1.0, TW + 0.8, 2), { x, y: TH, z: -TW / 2 });
    for (const bx of [-1, 1])
      for (const bz of [-1, 1]) k.add(m.darkCopper, new THREE.ConeGeometry(0.55, 4, 8), { x: x + bx * (TW / 2), y: TH + 3, z: -TW / 2 + bz * (TW / 2) });
    k.add(m.darkCopper, new THREE.CylinderGeometry(3.9, 4.3, 3, 8), { x, y: TH + 2.5, z: -TW / 2, ry: Math.PI / 8 });
    k.add(m.darkCopper, spireGeo(3.9, 30), { x, y: TH + 4, z: -TW / 2, ry: Math.PI / 8 });
    // small lucarnes around the spire foot
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const lx = x + Math.sin(a) * 3.1;
      const lz = -TW / 2 + Math.cos(a) * 3.1;
      k.add(m.darkCopper, tb(1.2, 1.8, 1.2, 2), { x: lx, y: TH + 4.5, z: lz, ry: a });
      k.add(m.darkCopper, new THREE.ConeGeometry(0.95, 1.6, 4), { x: lx, y: TH + 7.1, z: lz, ry: a + Math.PI / 4 });
    }
    finial(k, x, TH + 33.8, -TW / 2, 1.1);
  }

  // --- west front between the towers: portal, rose window and stepped gable
  const FW = TX * 2 - TW;
  k.add(m.brick, tb(FW + 0.2, NAVE_H, 3), { z: -1.5 });
  const gable = facesGeometry([[V(-FW / 2 - 0.1, NAVE_H, 0), V(FW / 2 + 0.1, NAVE_H, 0), V(0, NAVE_H + 8, 0)]], 4, 4);
  k.add(m.brick, gable, { z: 0.01 });
  k.add(m.sandstone, new THREE.ShapeGeometry(lancetShape(5.6, 10.5), 8), { y: 0, z: 0.04 });
  k.add(m.dark, new THREE.ShapeGeometry(lancetShape(4.2, 9.2), 8), { y: 0, z: 0.08 });
  k.add(m.sandstone, new THREE.CircleGeometry(3.4, 40), { y: 16.5, z: 0.04 });
  k.add(m.rose, new THREE.CircleGeometry(3.0, 40), { y: 16.5, z: 0.08 });
  k.lancet(0.9, 3.4, V(0, NAVE_H + 1.4, 0.03), 0);

  // --- nave with side aisles
  const nz = NAVE_Z0 - NAVE_L / 2;
  k.add(m.brick, tb(NAVE_W, NAVE_H, NAVE_L), { z: nz });
  const nr = gableFaces(NAVE_L, NAVE_W, 11, NAVE_H, 0.4);
  k.add(m.copper, facesGeometry(nr.roof, 2, 2), { z: nz, ry: Math.PI / 2 });
  for (const sx of [-1, 1]) {
    const ax = sx * (NAVE_W / 2 + AISLE_W / 2);
    k.add(m.brick, tb(AISLE_W, AISLE_H, NAVE_L - 4), { x: ax, z: nz + 2 });
    // lean-to aisle roof
    const x0 = sx * (NAVE_W / 2);
    const x1 = sx * (NAVE_W / 2 + AISLE_W + 0.4);
    const z0 = NAVE_Z0 + 0.2;
    const z1 = NAVE_Z0 - NAVE_L + 3.8;
    k.add(m.copper, facesGeometry([[V(x0, AISLE_H + 4.2, z0), V(x1, AISLE_H - 0.1, z0), V(x1, AISLE_H - 0.1, z1), V(x0, AISLE_H + 4.2, z1)]], 2, 2));
    // buttresses with flying arches up to the nave wall, lancets between
    for (let i = 0; i < 7; i++) {
      const z = NAVE_Z0 - 4 - i * 6.6;
      const bx = sx * (NAVE_W / 2 + AISLE_W + 0.6);
      k.add(m.brick, tb(1.4, AISLE_H + 3, 1.6), { x: bx, z });
      k.add(m.sandstone, new THREE.ConeGeometry(0.7, 2.4, 4), { x: bx, y: AISLE_H + 4.2, z, ry: Math.PI / 4 });
      const fly = new THREE.BoxGeometry(AISLE_W + 0.4, 0.7, 0.8);
      fly.rotateZ(sx * -0.55);
      k.add(m.brick, fly, { x: sx * (NAVE_W / 2 + AISLE_W / 2 + 0.2), y: AISLE_H + 4.8, z });
      if (i < 6) {
        const wz = z - 3.3;
        k.lancet(1.5, 6.2, V(sx * (NAVE_W / 2 + AISLE_W + 0.02), 3.2, wz), (sx * Math.PI) / 2);
        k.lancet(1.6, 6.8, V(sx * (NAVE_W / 2 + 0.02), AISLE_H + 5, wz), (sx * Math.PI) / 2);
      }
    }
  }

  // --- transept with big gable windows
  const TZ = NAVE_Z0 - NAVE_L + 9;
  k.add(m.brick, tb(44, NAVE_H - 1, 13), { z: TZ });
  const tr = gableFaces(44, 13, 10, NAVE_H - 1, 0.4);
  k.add(m.copper, facesGeometry(tr.roof, 2, 2), { z: TZ });
  k.add(m.brick, facesGeometry(tr.gables, 4, 4), { z: TZ });
  for (const sx of [-1, 1]) {
    k.lancet(4.2, 13, V(sx * 22.02, 5, TZ), (sx * Math.PI) / 2);
    for (const bz of [-1, 1]) k.add(m.brick, tb(1.4, NAVE_H + 3, 1.4), { x: sx * 22.2, z: TZ + bz * 6.5 });
  }

  // --- choir: polygonal apse with a conical roof
  const CZ = NAVE_Z0 - NAVE_L;
  const apse = new THREE.CylinderGeometry(NAVE_W / 2 + 0.6, NAVE_W / 2 + 0.6, NAVE_H, 7, 1, false, Math.PI / 2, Math.PI);
  const auv = apse.attributes.uv;
  for (let i = 0; i < auv.count; i++) auv.setXY(i, auv.getX(i) * 6, auv.getY(i) * 6);
  k.add(m.brick, apse, { y: NAVE_H / 2, z: CZ });
  k.add(m.copper, new THREE.ConeGeometry(NAVE_W / 2 + 1, 9, 7, 1, false, Math.PI / 2, Math.PI), { y: NAVE_H + 4.5, z: CZ });
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + ((i + 0.5) / 5) * Math.PI;
    const r = NAVE_W / 2 + 0.65;
    k.lancet(1.4, 9, V(Math.sin(a) * r, 8, CZ + Math.cos(a) * r), a);
  }

  // --- slender flèche over the crossing
  k.add(m.darkCopper, new THREE.CylinderGeometry(1.4, 1.6, 4, 8), { y: NAVE_H + 12, z: TZ });
  k.add(m.darkCopper, spireGeo(1.6, 16), { y: NAVE_H + 14, z: TZ });
  finial(k, 0, NAVE_H + 29.6, TZ, 0.6);

  return k.build();
}

// ---------------------------------------------------------------- the castle

function tinted(geo, mat, color) {
  const im = new THREE.InstancedMesh(geo, mat, 1);
  im.setMatrixAt(0, new THREE.Matrix4());
  im.setColorAt(0, new THREE.Color(color));
  im.castShadow = im.receiveShadow = true;
  return im;
}

function facadeMat() {
  const f = facadeTextures();
  return tintedMaterial(f.map, f.mask);
}

/** A round tower: cylinder walls (with windows) under a bell-shaped hood. */
function roundTower(r, h, color) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(r, r * 1.04, h, 40, 1, true);
  const uv = geo.attributes.uv;
  const circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(circ / 2.6), uv.getY(i) * Math.round(h / 3.2));
  geo.translate(0, h / 2, 0);
  g.add(tinted(geo, facadeMat(), color));
  const m = getMats();
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const rr = (r + 0.5) * (1 - t) ** 0.55 * (1 + 0.12 * Math.sin(t * Math.PI));
    prof.push(new THREE.Vector2(Math.max(0.9, rr), t * r * 1.0));
  }
  const hood = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), m.blackRoof);
  hood.position.y = h;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 2.6, 12), m.blackRoof);
  lantern.position.y = h + r + 1.2;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4, 12), m.blackRoof);
  cap.position.y = h + r + 4.5;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), m.gold);
  ball.position.y = h + r + 6.8;
  for (const o of [hood, lantern, cap, ball]) {
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  }
  return g;
}

export function castle() {
  const PINK = '#d9826c';
  const g = new THREE.Group();
  const L = 56;
  const D = 15;
  const H = 13;
  const body = boxUV(L, H, D, 2.6, 3.2, 0, [0.05, 0.5]);
  g.add(tinted(body, facadeMat(), PINK));
  const m = getMats();
  const roof = new THREE.Mesh(facesGeometry(hipFaces(L, D, 8, H, 0.5), 2, 2), m.blackRoof);
  roof.castShadow = roof.receiveShadow = true;
  g.add(roof);
  // dormer windows in the roof
  const kit = new Kit();
  for (let i = 0; i < 12; i++) {
    const x = -L / 2 + 6 + i * ((L - 12) / 11);
    for (const sz of [-1, 1]) {
      kit.add(m.blackRoof, tb(1.6, 1.8, 1.6, 2), { x, y: H + 1.4, z: sz * (D / 2 - 1.2) });
      kit.add(m.dark, new THREE.PlaneGeometry(0.9, 1.1), { x, y: H + 2.3, z: sz * (D / 2 - 0.39), ry: sz > 0 ? 0 : Math.PI });
    }
  }
  g.add(kit.build());
  for (const sx of [-1, 1]) {
    const t = roundTower(8.5, 17, PINK);
    t.position.set(sx * (L / 2 + 2), 0, 1.5);
    g.add(t);
  }
  // stone plinth (the castle sits on a bastion)
  const base = new THREE.Mesh(tb(L + 26, 3, D + 14, 2), m.stone);
  base.position.y = -2.8;
  base.receiveShadow = true;
  g.add(base);
  return g;
}

/** Gunillaklockan, the pink bell tower near the castle. */
export function bellTower() {
  const g = new THREE.Group();
  const m = getMats();
  g.add(tinted(boxUV(4.2, 9, 4.2, 2.6, 3.2, 0, [0.05, 0.5]), facadeMat(), '#d98a74'));
  const roof = new THREE.Mesh(facesGeometry(hipFaces(4.2, 4.2, 2.6, 9, 0.3), 2, 2), m.blackRoof);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 2.2, 8), m.blackRoof);
  lantern.position.y = 12.6;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 8), m.blackRoof);
  cap.position.y = 15.3;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), m.gold);
  ball.position.y = 17;
  for (const o of [roof, lantern, cap, ball]) {
    o.castShadow = true;
    g.add(o);
  }
  return g;
}

// ---------------------------------------------------------------- Gustavianum

export function gustavianum() {
  const g = new THREE.Group();
  const m = getMats();
  const W = 22;
  const D = 17;
  const H = 15;
  g.add(tinted(boxUV(W, H, D, 2.6, 3.2, 0, [0.05, 0.5]), facadeMat(), '#d6733f'));
  const kit = new Kit();
  kit.add(m.sandstone, tb(W + 0.8, 0.6, D + 0.8, 2), { y: H - 0.2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add(m.sandstone, tb(1.0, H, 1.0, 2), { x: (sx * W) / 2, z: (sz * D) / 2 });
  kit.add(m.blackRoof, facesGeometry(hipFaces(W, D, 6, H + 0.4, 0.5), 2, 2));
  // cupola: octagonal drum, onion dome, lantern and gilded spire
  kit.add(m.greenCopper, new THREE.CylinderGeometry(3.4, 3.6, 3.6, 8), { y: H + 7.2, ry: Math.PI / 8 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    kit.add(m.dark, new THREE.PlaneGeometry(1.1, 2), { x: Math.sin(a) * 3.32, y: H + 7.2, z: Math.cos(a) * 3.32, ry: a });
  }
  const prof = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const r = 3.8 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.08)) * (1 - t * 0.35) + 0.25 * (1 - t);
    prof.push(new THREE.Vector2(Math.max(0.35, r), t * 6.4));
  }
  kit.add(m.greenCopper, new THREE.LatheGeometry(prof, 32), { y: H + 9 });
  kit.add(m.greenCopper, new THREE.CylinderGeometry(0.75, 0.85, 2, 8), { y: H + 16.3 });
  kit.add(m.greenCopper, new THREE.ConeGeometry(0.85, 2.6, 8), { y: H + 18.6 });
  finial(kit, 0, H + 19.6, 0, 0.55);
  g.add(kit.build());
  return g;
}

// ---------------------------------------------------------------- University Hall

export function universityHall() {
  const g = new THREE.Group();
  const m = getMats();
  const WHITE = '#efe9dc';
  const L = 40;
  const D = 18;
  const H = 15;
  g.add(tinted(boxUV(L, H, D, 2.6, 3.2, 0, [0.05, 0.5]), facadeMat(), WHITE));
  const centre = tinted(boxUV(18, H + 5, D + 3, 2.6, 3.2, 0, [0.05, 0.5]), facadeMat(), WHITE);
  g.add(centre);
  const kit = new Kit();
  kit.add(m.copper, facesGeometry(hipFaces(L, D, 5, H, 0.5), 2, 2));
  kit.add(m.copper, facesGeometry(hipFaces(18, D + 3, 4.5, H + 5, 0.5), 2, 2));
  // portico: columns, entablature and pediment
  for (let i = 0; i < 6; i++) kit.add(m.sandstone, new THREE.CylinderGeometry(0.55, 0.62, 10, 16), { x: -6.25 + i * 2.5, y: 5, z: D / 2 + 3.6 });
  kit.add(m.sandstone, tb(17, 1.4, 3.2, 2), { y: 10, z: D / 2 + 3.2 });
  kit.add(m.sandstone, facesGeometry([[V(-8.5, 11.4, 0), V(8.5, 11.4, 0), V(0, 14.4, 0)]], 2, 2), { z: D / 2 + 4.8 });
  kit.add(m.sandstone, tb(19, 0.8, 5, 2), { y: 0, z: D / 2 + 3 });
  // statues on the roofline
  for (let i = 0; i < 4; i++) {
    kit.add(m.sandstone, new THREE.CylinderGeometry(0.35, 0.45, 2.2, 8), { x: -6 + i * 4, y: H + 6.1, z: D / 2 + 1.2 });
    kit.add(m.sandstone, new THREE.SphereGeometry(0.33, 10, 8), { x: -6 + i * 4, y: H + 7.5, z: D / 2 + 1.2 });
  }
  g.add(kit.build());
  return g;
}

// ---------------------------------------------------------------- Gamla Uppsala church

export function oldChurch() {
  const m = getMats();
  const k = new Kit();
  k.add(m.stone, tb(9, 8, 22, 2), { z: -11 });
  const r = gableFaces(22, 9, 6, 8, 0.4);
  k.add(m.blackRoof, facesGeometry(r.roof, 2, 2), { z: -11, ry: Math.PI / 2 });
  k.add(m.stone, facesGeometry(r.gables, 2, 2), { z: -11, ry: Math.PI / 2 });
  k.add(m.stone, tb(9.5, 15, 9.5, 2), { z: 2 });
  k.add(m.blackRoof, facesGeometry(hipFaces(9.5, 9.5, 5, 15, 0.4), 2, 2), { z: 2 });
  k.add(m.blackRoof, new THREE.CylinderGeometry(0.7, 0.9, 2.4, 8), { y: 21, z: 2 });
  k.add(m.blackRoof, new THREE.ConeGeometry(0.9, 3.6, 8), { y: 24, z: 2 });
  finial(k, 0, 25.6, 2, 0.4);
  for (let i = 0; i < 3; i++)
    for (const sx of [-1, 1]) k.lancet(1.0, 3.2, V(sx * 4.52, 2.6, -5 - i * 6), (sx * Math.PI) / 2);
  k.lancet(1.2, 4, V(0, 6, 6.77), 0);
  return k.build();
}
