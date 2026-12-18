import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/*
 * Vehicles other than the formula car. Two come from free CC0 3D models (see
 * public/models/CREDITS.md); the camper van and the e-scooter are modelled here in code.
 * Every builder adds its parts to `body` (origin on the ground, nose towards +Z) and
 * returns what the shared animation in car.js needs:
 *   { wheels: [{ spin, r }], front: [groups steered around Y], twoWheeler, update?(dt, s) }
 */

const models = {};
let loading = null;

/** Load the GLB models once, before any car is built. Safe to call repeatedly. */
export function preloadVehicles() {
  if (!loading) {
    const base = import.meta.env.BASE_URL || '/';
    const loader = new GLTFLoader();
    const load = (name) =>
      loader
        .loadAsync(`${base}models/${name}.glb`)
        .then((g) => (models[name] = g.scene))
        .catch((e) => console.warn('Could not load model', name, e));
    loading = Promise.all([load('estate'), load('bicycle')]);
  }
  return loading;
}

// ------------------------------------------------------------------ shared bits

const G = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  sphere: new THREE.SphereGeometry(1, 18, 12),
  box: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
  sharp: new THREE.BoxGeometry(1, 1, 1),
  tyre: new THREE.CylinderGeometry(1, 1, 1, 24),
  disc: new THREE.CircleGeometry(1, 24),
};
const M = {
  black: new THREE.MeshStandardMaterial({ color: '#1a1a1d', roughness: 0.7 }),
  rubber: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.9 }),
  chrome: new THREE.MeshStandardMaterial({ color: '#d4d8de', roughness: 0.22, metalness: 0.9 }),
  ivory: new THREE.MeshStandardMaterial({ color: '#f3eee4', roughness: 0.45 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#16202a', roughness: 0.08, metalness: 0.3, clearcoat: 1 }),
  lamp: new THREE.MeshStandardMaterial({ color: '#fff6d8', emissive: '#fff1c4', emissiveIntensity: 0.6, roughness: 0.3 }),
  tail: new THREE.MeshStandardMaterial({ color: '#c8101e', emissive: '#7a0710', emissiveIntensity: 0.5, roughness: 0.4 }),
  skin: new THREE.MeshStandardMaterial({ color: '#e0b394', roughness: 0.7 }),
  deck: new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.95 }),
  visor: new THREE.MeshPhysicalMaterial({ color: '#0d0d14', roughness: 0.05, metalness: 0.6, clearcoat: 1 }),
};

function mesh(geo, mat, sx, sy, sz, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent?.add(m);
  return m;
}

const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
/** Stretch a unit cylinder `m` (radius already in scale.x/z) from point a to point b. */
function bone(m, a, b) {
  _d.subVectors(b, a);
  const len = _d.length();
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(_up, _d.multiplyScalar(1 / Math.max(len, 1e-5)));
  m.scale.y = len;
}

const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
/** Two-bone IK: the joint between `a` and `c` (lengths l1, l2), bending towards `hint`. */
function solveJoint(a, c, l1, l2, hint, out) {
  _dir.subVectors(c, a);
  const d = Math.min(_dir.length(), l1 + l2 - 1e-3);
  _dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  _perp.copy(hint).addScaledVector(_dir, -hint.dot(_dir)).normalize();
  return out.copy(a).addScaledVector(_dir, along).addScaledVector(_perp, h);
}

/** Round racing-number decal material (cached per number). */
const numberMats = new Map();
export function numberMaterial(n) {
  const key = String(n);
  if (!numberMats.has(key)) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#F6F1EC';
    g.beginPath();
    g.arc(64, 64, 60, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#150F11';
    g.font = 'italic 800 74px Saira, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(key, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    numberMats.set(key, new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  }
  return numberMats.get(key);
}

function decal(parent, mat, size, x, y, z, rx, ry) {
  const d = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  d.position.set(x, y, z);
  d.rotation.set(rx, ry, 0, 'YXZ');
  parent.add(d);
  return d;
}

// ------------------------------------------------------------------ rider

/**
 * A chunky cartoon rider for the two-wheelers: suit in `kit`, helmet in `helmet`.
 * Call `rider.pose({hips, shoulders, feet:[L,R], hands:[L,R]})` with body-space points.
 */
function makeRider(kit, helmet, paint) {
  const g = new THREE.Group();
  const suit = paint(kit);
  const dark = M.black;
  const bones = {
    torso: mesh(G.cyl, suit, 0.17, 1, 0.14, 0, 0, 0, g),
    hips: mesh(G.sphere, dark, 0.17, 0.13, 0.15, 0, 0, 0, g),
    chest: mesh(G.sphere, suit, 0.2, 0.16, 0.16, 0, 0, 0, g),
    head: mesh(G.sphere, paint(helmet), 0.18, 0.18, 0.2, 0, 0, 0, g),
    visor: mesh(G.sphere, M.visor, 0.13, 0.07, 0.1, 0, 0, 0, g),
  };
  const limbs = {};
  for (const s of ['L', 'R']) {
    limbs['thigh' + s] = mesh(G.cyl, dark, 0.085, 1, 0.085, 0, 0, 0, g);
    limbs['shin' + s] = mesh(G.cyl, dark, 0.07, 1, 0.07, 0, 0, 0, g);
    limbs['knee' + s] = mesh(G.sphere, dark, 0.08, 0.08, 0.08, 0, 0, 0, g);
    limbs['shoe' + s] = mesh(G.box, M.black, 0.11, 0.09, 0.22, 0, 0, 0, g);
    limbs['upper' + s] = mesh(G.cyl, suit, 0.065, 1, 0.065, 0, 0, 0, g);
    limbs['fore' + s] = mesh(G.cyl, suit, 0.055, 1, 0.055, 0, 0, 0, g);
    limbs['elbow' + s] = mesh(G.sphere, suit, 0.065, 0.065, 0.065, 0, 0, 0, g);
    limbs['glove' + s] = mesh(G.sphere, M.black, 0.065, 0.065, 0.065, 0, 0, 0, g);
  }
  const v = () => new THREE.Vector3();
  const tmp = { hip: v(), sh: v(), knee: v(), elbow: v(), neck: v(), fwd: new THREE.Vector3(0, 0, 1), hint: v() };
  g.pose = ({ hips, shoulders, feet, hands }) => {
    bone(bones.torso, hips, shoulders);
    bones.hips.position.copy(hips);
    bones.chest.position.lerpVectors(hips, shoulders, 0.8);
    bones.chest.quaternion.copy(bones.torso.quaternion);
    tmp.neck.subVectors(shoulders, hips).normalize();
    bones.head.position.copy(shoulders).addScaledVector(tmp.neck, 0.2);
    bones.visor.position.copy(bones.head.position).add(new THREE.Vector3(0, -0.01, 0.13));
    ['L', 'R'].forEach((s, i) => {
      const side = i === 0 ? 1 : -1;
      tmp.hip.copy(hips).add(new THREE.Vector3(side * 0.1, 0, 0));
      tmp.hint.set(0, 0.35, 1);
      solveJoint(tmp.hip, feet[i], 0.46, 0.46, tmp.hint, tmp.knee);
      bone(limbs['thigh' + s], tmp.hip, tmp.knee);
      bone(limbs['shin' + s], tmp.knee, feet[i]);
      limbs['knee' + s].position.copy(tmp.knee);
      limbs['shoe' + s].position.copy(feet[i]).add(new THREE.Vector3(0, -0.02, 0.05));
      tmp.sh.copy(shoulders).add(new THREE.Vector3(side * 0.2, -0.04, 0));
      tmp.hint.set(side * 0.6, -1, -0.2);
      solveJoint(tmp.sh, hands[i], 0.3, 0.3, tmp.hint, tmp.elbow);
      bone(limbs['upper' + s], tmp.sh, tmp.elbow);
      bone(limbs['fore' + s], tmp.elbow, hands[i]);
      limbs['elbow' + s].position.copy(tmp.elbow);
      limbs['glove' + s].position.copy(hands[i]);
    });
  };
  return g;
}

// ------------------------------------------------------------------ camper van

function roundedProfile(z0, z1, y0, y1, r) {
  // r = [bottomBack, bottomFront, topFront, topBack]
  const s = new THREE.Shape();
  s.moveTo(z0 + r[0], y0);
  s.lineTo(z1 - r[1], y0);
  s.quadraticCurveTo(z1, y0, z1, y0 + r[1]);
  s.lineTo(z1, y1 - r[2]);
  s.quadraticCurveTo(z1, y1, z1 - r[2], y1);
  s.lineTo(z0 + r[3], y1);
  s.quadraticCurveTo(z0, y1, z0, y1 - r[3]);
  s.lineTo(z0, y0 + r[0]);
  s.quadraticCurveTo(z0, y0, z0 + r[0], y0);
  return s;
}

/** Extrude a side profile (shape x = length along Z, y = height) across the van's width. */
function sideExtrude(shape, width, bevel = 0.08) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.6,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.rotateY(-Math.PI / 2); // shape x -> +Z, extrusion -> -X
  geo.translate((width - bevel * 2) / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

const vanGeo = {};
function buildVan(car, body, { paint }) {
  const L = 3.0;
  const W = 1.5;
  const belt = 0.98;
  const top = 1.8;
  const z0 = -L / 2;
  const z1 = L / 2;
  if (!vanGeo.lower) {
    vanGeo.lower = sideExtrude(roundedProfile(z0, z1, 0.3, belt, [0.14, 0.2, 0, 0]), W);
    vanGeo.upper = sideExtrude(roundedProfile(z0, z1, belt, top, [0, 0, 0.42, 0.34]), W);
    // The classic "V" on the nose
    const v = new THREE.Shape();
    v.moveTo(-0.62, belt + 0.02);
    v.lineTo(0.62, belt + 0.02);
    v.lineTo(0.12, 0.58);
    v.lineTo(-0.12, 0.58);
    v.closePath();
    vanGeo.vee = new THREE.ShapeGeometry(v);
  }
  const P = paint(car.primary);
  const A = paint(car.accent);
  const lv = car.livery;
  const upperMat = lv === 'solid' ? P : A;
  const lower = new THREE.Mesh(vanGeo.lower, P);
  const upper = new THREE.Mesh(vanGeo.upper, upperMat);
  for (const m of [lower, upper]) {
    m.castShadow = m.receiveShadow = true;
    body.add(m);
  }
  const front = z1 + 0.05; // front face incl. bevel
  const sideX = W / 2 + 0.002;
  if (lv === 'split' || lv === 'surf') {
    const vee = new THREE.Mesh(vanGeo.vee, A);
    vee.position.z = front + 0.004;
    body.add(vee);
  }
  if (lv === 'stripe') {
    for (const s of [-1, 1]) mesh(G.sharp, A, 0.01, 0.12, L - 0.3, s * sideX, 0.74, 0, body);
    mesh(G.sharp, A, W - 0.2, 0.12, 0.01, 0, 0.74, front + 0.003, body);
  }
  // Trim line at the belt
  for (const s of [-1, 1]) mesh(G.sharp, M.ivory, 0.012, 0.035, L - 0.1, s * (sideX + 0.004), belt, 0, body);

  // Windows: split windscreen, side row, rear
  for (const s of [-1, 1]) {
    const ws = mesh(G.box, M.glass, 0.6, 0.4, 0.02, s * 0.34, 1.36, front - 0.02, body);
    ws.rotation.x = -0.08;
  }
  for (const s of [-1, 1]) {
    const zs = [0.9, 0.32, -0.26, -0.84];
    zs.forEach((z, i) => mesh(G.box, M.glass, 0.02, 0.38, i === 0 ? 0.42 : 0.5, s * (sideX + 0.006), 1.36, z, body));
  }
  mesh(G.box, M.glass, 0.9, 0.3, 0.02, 0, 1.4, z0 - 0.05, body);
  // Lights, bumpers, badge
  for (const s of [-1, 1]) {
    const hl = mesh(G.cyl, M.chrome, 0.15, 0.05, 0.15, s * 0.52, 0.8, front, body);
    hl.rotation.x = Math.PI / 2;
    const lens = mesh(G.cyl, M.lamp, 0.12, 0.06, 0.12, s * 0.52, 0.8, front + 0.01, body);
    lens.rotation.x = Math.PI / 2;
    mesh(G.box, M.tail, 0.1, 0.18, 0.04, s * 0.58, 0.82, z0 - 0.05, body);
    mesh(G.box, M.ivory, 0.08, 0.05, 0.05, s * 0.68, 1.02, front - 0.02, body); // indicators / mirrors
  }
  mesh(G.box, M.ivory, W + 0.04, 0.12, 0.14, 0, 0.36, front + 0.04, body);
  mesh(G.box, M.ivory, W + 0.04, 0.12, 0.14, 0, 0.36, z0 - 0.08, body);
  const badge = decal(body, numberMaterial(car.number), 0.34, 0, 0.7, front + 0.012, 0, 0);
  badge.renderOrder = 2;
  for (const s of [-1, 1]) decal(body, numberMaterial(car.number), 0.42, s * (sideX + 0.008), 0.64, -0.3, 0, s * Math.PI / 2);
  // Roof: rack, plus a surfboard for the surf style
  for (const s of [-1, 1]) mesh(G.sharp, M.chrome, 0.03, 0.03, 1.6, s * 0.55, top + 0.08, -0.15, body);
  for (const z of [-0.8, 0.5]) mesh(G.sharp, M.chrome, 1.14, 0.03, 0.03, 0, top + 0.06, z, body);
  if (lv === 'surf') {
    const board = mesh(G.sphere, M.ivory, 0.26, 0.035, 1.15, 0, top + 0.13, -0.15, body);
    board.castShadow = true;
    mesh(G.sharp, A, 0.05, 0.072, 2.0, 0, top + 0.13, -0.15, body);
  }
  // Wheel arches and wheels (white-wall hubcaps)
  const wheels = [];
  const steer = [];
  const r = 0.33;
  for (const [z, isFront] of [
    [0.98, true],
    [-1.0, false],
  ]) {
    for (const s of [-1, 1]) {
      const arch = new THREE.Mesh(G.disc, M.black);
      arch.scale.setScalar(r + 0.06);
      arch.position.set(s * (sideX + 0.003), r, z);
      arch.rotation.y = s * Math.PI / 2;
      body.add(arch);
      const st = new THREE.Group();
      st.position.set(s * (W / 2 - 0.08), r, z);
      const spin = new THREE.Group();
      st.add(spin);
      const t = mesh(G.tyre, M.rubber, r, 0.24, r, 0, 0, 0, spin);
      t.rotation.z = Math.PI / 2;
      const ww = mesh(G.cyl, M.ivory, r * 0.72, 0.245, r * 0.72, 0, 0, 0, spin);
      ww.rotation.z = Math.PI / 2;
      const cap = mesh(G.sphere, M.chrome, 0.04, r * 0.42, r * 0.42, s * 0.12, 0, 0, spin);
      cap.castShadow = false;
      body.add(st);
      wheels.push({ spin, r });
      if (isFront) steer.push(st);
    }
  }
  return { wheels, front: steer };
}

// ------------------------------------------------------------------ classic estate (CC0 model)

const ESTATE_SCALE = 0.7;
const estateTex = new Map();
/** The model's body texture with its beige paint swapped for `hex` (shading kept). */
function estateTexture(src, hex) {
  if (estateTex.has(hex)) return estateTex.get(hex);
  const img = src.image;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  const col = new THREE.Color(hex);
  const tr = Math.round(col.r * 255);
  const tg = Math.round(col.g * 255);
  const tb = Math.round(col.b * 255);
  // tint in sRGB space: Color() gives linear values, convert back
  const lin2s = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  const sr = lin2s(col.r) * 255;
  const sg = lin2s(col.g) * 255;
  const sb = lin2s(col.b) * 255;
  void tr, tg, tb;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const gg = d[i + 1];
    const b = d[i + 2];
    const mx = Math.max(r, gg, b);
    const mn = Math.min(r, gg, b);
    if (mx < 20) continue;
    const sat = (mx - mn) / mx;
    let hue = 0;
    if (mx === r) hue = ((gg - b) / Math.max(1, mx - mn)) * 60;
    if (hue < 0) hue += 360;
    if (mx === r && hue > 22 && hue < 48 && sat > 0.28 && sat < 0.62) {
      const k = mx / 184;
      d[i] = Math.min(255, sr * k);
      d[i + 1] = Math.min(255, sg * k);
      d[i + 2] = Math.min(255, sb * k);
    }
  }
  g.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = src.flipY;
  t.magFilter = src.magFilter;
  t.minFilter = src.minFilter;
  t.anisotropy = 4;
  estateTex.set(hex, t);
  return t;
}

function buildEstate(car, body, { paint }) {
  const tpl = models.estate;
  if (!tpl) return buildVan(car, body, { paint });
  const m = tpl.clone(true);
  m.scale.setScalar(ESTATE_SCALE);
  m.getObjectByName('Shadow')?.removeFromParent();
  const trim = paint(car.accent);
  const mats = new Map();
  const swap = (mat) => {
    if (mats.has(mat)) return mats.get(mat);
    let out = mat;
    if (mat.name === 'Body') {
      out = new THREE.MeshPhysicalMaterial({
        map: estateTexture(mat.map, car.primary),
        roughness: 0.42,
        metalness: 0.08,
        clearcoat: 0.5,
        clearcoatRoughness: 0.25,
      });
    } else if (mat.name === 'Housing') out = trim;
    else if (mat.name === 'Chrome') out = M.chrome;
    else if (mat.name === 'Glass') out = M.glass;
    mats.set(mat, out);
    return out;
  };
  m.traverse((o) => {
    if (!o.isMesh) return;
    o.material = swap(o.material);
    o.castShadow = true;
    o.receiveShadow = o.material !== M.glass;
  });
  body.add(m);
  // Racing number roundels on the front doors and bonnet, stripes for the stripe style
  const num = numberMaterial(car.number);
  for (const s of [-1, 1]) decal(m, num, 0.42, s * 0.812, 0.6, 0.05, 0, s * Math.PI / 2);
  decal(m, num, 0.42, 0, 0.872, 1.35, -Math.PI / 2 + 0.06, 0);
  if (car.livery === 'stripe') {
    const A = paint(car.accent);
    for (const s of [-1, 1]) {
      mesh(G.sharp, A, 0.12, 0.012, 1.16, s * 0.17, 0.866, 1.33, m).rotation.x = 0.06;
      mesh(G.sharp, A, 0.12, 0.012, 2.3, s * 0.17, 1.437, -0.62, m);
    }
  }
  const wheels = [];
  const steer = [];
  for (const name of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) {
    const w = m.getObjectByName(name);
    if (!w) continue;
    const st = new THREE.Group();
    st.position.copy(w.position);
    m.add(st);
    w.position.set(0, 0, 0);
    st.add(w);
    wheels.push({ spin: w, r: 0.288 * ESTATE_SCALE });
    if (name.startsWith('Wheel_F')) steer.push(st);
  }
  return { wheels, front: steer };
}

// ------------------------------------------------------------------ bicycle (CC0 model) + rider

function buildBike(car, body, { paint }) {
  const tpl = models.bicycle;
  const bike = new THREE.Group();
  body.add(bike);
  const P = paint(car.primary);
  let handle;
  let frontWheel;
  let backWheel;
  let handlePivot = new THREE.Vector3(0, 0.8, 0.48);
  if (tpl) {
    const m = tpl.clone(true);
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (o.material.name === 'Paint') o.material = P;
      else if (o.material.name === 'Tyre') o.material = M.rubber;
      else o.material = M.black;
    });
    bike.add(m);
    handle = m.getObjectByName('Handle');
    frontWheel = m.getObjectByName('FrontWheel');
    backWheel = m.getObjectByName('BackWheel');
    if (handle) handlePivot = handle.position.clone();
  }
  const wheels = [];
  const steer = [];
  const r = 0.35;
  if (frontWheel) {
    const st = new THREE.Group();
    st.position.copy(frontWheel.position);
    frontWheel.parent.add(st);
    frontWheel.position.set(0, 0, 0);
    st.add(frontWheel);
    wheels.push({ spin: frontWheel, r });
    steer.push(st);
  }
  if (backWheel) wheels.push({ spin: backWheel, r });
  if (handle) steer.push(handle);
  // Number board on the bars
  const plate = decal(bike, numberMaterial(car.number), 0.26, 0, 0.98, 0.66, -0.15, 0);
  if (handle) handle.attach(plate);
  // Rider
  const rider = makeRider(car.accent, car.helmet, paint);
  bike.add(rider);
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const hips = v(0, 1.08, -0.44);
  const shoulders = v(0, 1.5, 0.02);
  const bb = v(0, 0.36, -0.14);
  const gripsL = v(0.24, 1.12, 0.5);
  const gripsR = v(-0.24, 1.12, 0.5);
  const feet = [v(), v()];
  const hands = [v(), v()];
  let crank = 0;
  const rot = new THREE.Matrix4();
  const update = (dt, s) => {
    crank += s.moving * dt * 9;
    for (let i = 0; i < 2; i++) {
      const a = crank + i * Math.PI;
      feet[i].set(i === 0 ? 0.13 : -0.13, bb.y + Math.cos(a) * 0.16, bb.z + Math.sin(a) * 0.16);
    }
    rot.makeTranslation(handlePivot.x, handlePivot.y, handlePivot.z)
      .multiply(new THREE.Matrix4().makeRotationY(s.steer))
      .multiply(new THREE.Matrix4().makeTranslation(-handlePivot.x, -handlePivot.y, -handlePivot.z));
    hands[0].copy(gripsL).applyMatrix4(rot);
    hands[1].copy(gripsR).applyMatrix4(rot);
    rider.pose({ hips, shoulders, feet, hands });
  };
  update(0, { moving: 0, steer: 0 });
  return { wheels, front: steer, twoWheeler: true, update, steerScale: 1.4 };
}

// ------------------------------------------------------------------ e-scooter + rider

function buildScooter(car, body, { paint }) {
  const sc = new THREE.Group();
  sc.scale.setScalar(1.15);
  body.add(sc);
  const P = paint(car.primary);
  // deck, stem, bars
  mesh(G.box, P, 0.2, 0.07, 0.86, 0, 0.17, -0.02, sc);
  mesh(G.box, M.deck, 0.17, 0.012, 0.7, 0, 0.21, -0.04, sc);
  const steerG = new THREE.Group();
  steerG.position.set(0, 0, 0.44);
  sc.add(steerG);
  const stem = mesh(G.cyl, P, 0.035, 1.02, 0.035, 0, 0.66, -0.04, steerG);
  stem.rotation.x = -0.12;
  mesh(G.cyl, M.black, 0.03, 0.18, 0.03, 0, 0.16, 0.02, steerG).rotation.x = -0.4;
  const bar = mesh(G.cyl, M.black, 0.022, 0.52, 0.022, 0, 1.16, -0.1, steerG);
  bar.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) mesh(G.cyl, M.black, 0.03, 0.12, 0.03, s * 0.25, 1.16, -0.1, steerG).rotation.z = Math.PI / 2;
  mesh(G.box, M.lamp, 0.08, 0.05, 0.04, 0, 0.98, 0.02, steerG);
  const plate = decal(steerG, numberMaterial(car.number), 0.2, 0, 0.72, 0.03, -0.12, 0);
  plate.renderOrder = 2;
  // rear fender + tail light
  mesh(G.box, P, 0.12, 0.03, 0.24, 0, 0.27, -0.5, sc);
  mesh(G.box, M.tail, 0.07, 0.03, 0.02, 0, 0.27, -0.62, sc);
  // wheels
  const wheels = [];
  const r = 0.12;
  const wheel = (parent, z) => {
    const spin = new THREE.Group();
    spin.position.set(0, r, z);
    const t = mesh(G.tyre, M.rubber, r, 0.08, r, 0, 0, 0, spin);
    t.rotation.z = Math.PI / 2;
    const hub = mesh(G.cyl, M.chrome, r * 0.55, 0.085, r * 0.55, 0, 0, 0, spin);
    hub.rotation.z = Math.PI / 2;
    parent.add(spin);
    wheels.push({ spin, r: r * 1.15 });
  };
  wheel(steerG, 0.04);
  wheel(sc, -0.44);
  // rider, standing with one foot ahead of the other
  const rider = makeRider(car.accent, car.helmet, paint);
  sc.add(rider);
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const feet = [v(0.06, 0.27, 0.16), v(-0.07, 0.27, -0.22)];
  const hands = [v(), v()];
  const grips = [v(0.25, 1.16, 0.34), v(-0.25, 1.16, 0.34)];
  const pivot = v(0, 0, 0.44);
  const rot = new THREE.Matrix4();
  let t = Math.random() * 5;
  const update = (dt, s) => {
    t += dt;
    const bob = Math.sin(t * 2.2) * 0.012;
    rot.makeTranslation(pivot.x, 0, pivot.z)
      .multiply(new THREE.Matrix4().makeRotationY(s.steer))
      .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, 0, -pivot.z));
    hands[0].copy(grips[0]).applyMatrix4(rot);
    hands[1].copy(grips[1]).applyMatrix4(rot);
    rider.pose({ hips: v(0, 0.98 + bob, -0.06), shoulders: v(0, 1.45 + bob, 0.08 + s.moving * 0.05), feet, hands });
  };
  update(0, { moving: 0, steer: 0 });
  return { wheels, front: [steerG], twoWheeler: true, update, steerScale: 1.2 };
}

export const VEHICLE_BUILDERS = { van: buildVan, estate: buildEstate, bike: buildBike, scooter: buildScooter };
