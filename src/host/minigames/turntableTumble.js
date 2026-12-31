import * as THREE from 'three';
import { rankBy, makeConfetti, makeParticles, makeShake, chipsHud, phoneLine } from './common.js';
import { createCar, makeLabel } from '../world/car.js';
import { palette } from '../../shared/palette.js';
import { BRASS, CARD, KIND, makeSet } from '../world/model/stage.js';
import { noise } from '../world/nye/util.js';
import { count, num } from '../../shared/svenska.js';

// lab:tuning:start
const TUNING = {
  accel: 16,
  grip: 2.3,
  boost: 10.5,
  boostCd: 1.5,
  restitution: 0.75,
  ramMul: 2.2,
  spin0: 0.2,
  spinGrow: 0.011,
  firstDrop: 9,
  dropEvery: 6.5,
  tyreKick: 7.5,
};
// lab:tuning:end
const RANGES = {
  accel: [11, 22],
  grip: [1.5, 3.5],
  boost: [7, 14],
  boostCd: [0.9, 2.4],
  restitution: [0.4, 1],
  ramMul: [1.2, 3.2],
  spin0: [0.1, 0.35],
  spinGrow: [0.004, 0.02],
  firstDrop: [5, 14],
  dropEvery: [4, 10],
  tyreKick: [4, 11],
};

const RING_W = 1.5;
const CORE = 3.2;
const CAR_R = 0.95;
const WARN = 2.2;
const TIME_LIMIT = 70;
const GRAVITY = 26;
const BOOST_T = 0.32;
const DROP_CD = 2.6;
const TYRE_FALL = 0.8;

const SEA = -2.4;
const QUAY = -0.6; // the top of the quay
const PARTS = 8; // a ring breaks into so many pieces when it drops

/** One row of the sea: a long strip of paper cut into waves that lean the way they roll. */
const waves = (k) => {
  const L = 2.5 + k * 0.35;
  const pts = [[-48, -1.3], [48, -1.3]];
  for (let i = 300; i >= 0; i--) {
    const x = (i / 300 - 0.5) * 96;
    const u = (((x / L + k * 0.31) % 1) + 1) % 1;
    const crest = u < 0.68 ? u / 0.68 : (1 - u) / 0.32;
    pts.push([x, 0.02 + crest ** 1.9 * (0.42 + 0.42 * noise(x * 0.19 + k * 9, k * 3.1))]);
  }
  return pts;
};

/** The harbour: a stone quay with people, crates and a crane, islands of card, a lighthouse of turned wood. */
function buildHarbour(S, R0) {
  const { pen: p, kit: K, C } = S;
  const F = -19.4; // the front of the quay
  p.ink('#1b4257').quad([-60, -3.4, 24], [60, -3.4, 24], [60, -3.4, F], [-60, -3.4, F]);
  K.slab(R0 * 2.1, R0 * 2.1, 0.7, 0, 0);
  K.block(120, 3, 40, C.stone, { y: QUAY - 3, z: F - 20, kind: KIND.stone, bevel: 0.1 });
  p.ink(C.snow, { kind: KIND.snow }).quad([-60, QUAY + 0.02, F - 1.9], [60, QUAY + 0.02, F - 1.9], [60, QUAY + 0.02, F - 40], [-60, QUAY + 0.02, F - 40]);
  for (let x = -57; x < 58; x += 3.06) K.block(3, 0.14, 2.1, C.wood, { x, y: QUAY - 0.02, z: F - 0.96, kind: KIND.wood, bevel: 0.03 });
  for (let x = -40; x <= 40; x += 5) {
    p.at(x, QUAY - 0.75, F + 0.24, { rx: Math.PI / 2 }, () => K.tyre(0, 0, 0, { s: 0.85 }));
    p.at(x + 2.5, QUAY + 0.12, F - 0.5, 0, () => K.turned([[0.3, 0], [0.2, 0.12], [0.18, 0.42], [0.34, 0.5], [0.3, 0.64], [0, 0.68]], '#3a3436', { seg: 14, gloss: 0.5 }));
  }
  const crate = (x, y, z, color, { w = 5.6, h = 2.1, d = 2.3, snow = false } = {}) => {
    K.block(w, h, d, color, { x, y, z, bevel: 0.05, gloss: 0.3 });
    const pale = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.16).toArray();
    for (let k = 1; k < 9; k++) p.ink(pale).box(0.13, h - 0.36, 0.05, { x: x - w / 2 + (k * w) / 9, y: y + 0.18, z: z + d / 2 + 0.02 });
    if (snow) K.snowOn(w, d, 0.18, { x, y: y + h, z });
  };
  p.at(0, QUAY, 0, 0, () => {
    K.grandstand(-9.6, F - 5, 0, 14);
    K.crowd(2.2, F - 3.2, { n: 10, spread: 1.9, fz: 1, wave: 0.5 });
    K.crowd(-20.4, F - 3.2, { n: 9, spread: 1.8, fz: 1, wave: 0.4 });
    K.crowd(15.8, F - 3.2, { n: 8, spread: 1.6, fz: 1, wave: 0.4 });
    for (const [x, c] of [[-17.6, C.gold], [-1.4, C.brand], [5.8, '#2f6f86'], [18.6, C.gold], [36, C.brand]]) K.flag(x, F - 2.6, { color: c, h: 4, w: 1.7 });
    for (const x of [-24, -15.2, 0.2, 12.8, 20]) K.lamp(x, F - 2.7, 3.4, 1);
    const inks = ['#b3402f', '#2f6f86', '#d99a2b', '#3f7d5b', '#7a4a7f', '#e9e0d0', C.brand];
    [[24.6, 0], [30.6, 0], [36.6, 0], [-28.4, 0], [-34.4, 0], [-40.4, 0]].forEach(([x], i) => {
      const n = 1 + ((i * 5) % 3);
      for (let k = 0; k < n; k++) crate(x + ((k * 7 + i) % 3) * 0.22, k * 2.12, F - 5 - (i % 2) * 0.5, inks[(i * 2 + k * 3) % 7], { snow: k === n - 1 });
    });
    p.at(0, 0, 0, 0, () => K.matchbox(6.6, 0, F - 5.6, 0.12, { out: 0 }));
    K.street([-46, F - 10], [-19, F - 10], { seed: 23, detail: 1, shops: 0.4 });
    K.street([-1, F - 9], [44, F - 9], { seed: 29, detail: 1, shops: 0.4 });
    K.brush(-22.4, F - 5.4, 1.1);
    K.brush(20.4, F - 5.6, 1.2);
    // a crane of matchsticks
    p.at(10.4, 0, F - 3.4, 0, () => {
      for (const a of [-1, 1]) for (const b of [-1, 1]) K.rod([a * 1.7, 0, b * 1.4], [a * 0.8, 9, b * 0.8], 0.16, '#e0a030', { seg: 8, kind: KIND.wood, gloss: 0.3 });
      for (const y of [2.6, 5.4]) for (const b of [-1, 1]) K.rod([-1.4, y, b * 1.2], [1.4, y + 1.4, b * 1.1], 0.09, '#e0a030', { seg: 6, kind: KIND.wood });
      K.block(2.2, 1.7, 2.2, C.brand, { y: 8.6, bevel: 0.08, gloss: 0.4 });
      K.block(0.5, 0.5, 15, '#e0a030', { y: 10.2, z: 3, bevel: 0.05, kind: KIND.wood });
    });
  });
  // islands of card, with trees; one has the lighthouse on it
  const island = (x, z, rx, rz, seed) => K.layers(x, z, { rx, rz, h: 2.1, n: 4, y: SEA - 0.7, seed, power: 0.4, colors: ['#b79c78', '#d8c7a4', C.snow, C.snow] });
  const top = SEA + 1.38;
  island(-25.6, -8.4, 5.6, 4.2, 3);
  K.brush(-27.6, -9.2, 1.3, { y: top });
  K.brush(-24.8, -10, 0.95, { y: top });
  p.at(-25, top, -7.6, 0.4, () => K.cottage(0, 0, 0, { w: 3.6, d: 3, floors: 1, hue: 1, seed: 71 }));
  p.at(-22.6, top, -7, 0, () => K.lamp(0, 0, 2.6, 0.8));
  island(26, -7.4, 5.2, 4.2, 6);
  p.at(26, top, -7.8, 0, () => {
    const o = { seg: 26, gloss: 0.45, crease: 0.5 };
    for (let k = 0; k < 6; k++) K.turned([[1.75 - k * 0.12, k * 1.3], [1.63 - k * 0.12, (k + 1) * 1.3]], k % 2 ? C.brand : CARD, o);
    K.turned([[1.03, 7.8], [1.5, 7.9], [1.5, 8.12], [0.9, 8.14]], C.woodDark, { ...o, kind: KIND.wood });
    p.ink('#ffe2a0', { glow: 1.2 }).at(0, 8.1, 0, 0, (q) => q.cyl(0.74, 0.74, 1.2, 18));
    for (let k = 0; k < 8; k++) K.rod([Math.cos(k * 0.785) * 0.8, 8.1, Math.sin(k * 0.785) * 0.8], [Math.cos(k * 0.785) * 0.8, 9.3, Math.sin(k * 0.785) * 0.8], 0.05, BRASS, { seg: 6, kind: KIND.metal });
    K.turned([[1.05, 9.3], [0.98, 9.42], [0.2, 10.2], [0, 10.24]], C.brand, o);
    K.orb(0, 10.36, 0, 0.18, BRASS, { kind: KIND.metal, gloss: 0.8 });
    K.shine(0, 8, 2, { r: 12, power: 1.1 });
    K.dot(2.2, 0.8);
  });
  K.brush(29, -6.6, 0.95, { y: top });
  K.rock(23, -5.4, { s: 0.7, y: top - 0.1 });
  island(-29, 7.6, 4.2, 3.4, 9);
  K.twigs(-28.6, 7.4, 0.95, { y: top });
  K.rock(-26.4, 8.8, { s: 0.7, y: top - 0.2 });
  island(28.6, 9, 4, 3, 12);
  K.brush(28, 8.6, 1, { y: top });
  for (const [x, z, s] of [[-17.8, -13.6, 0.8], [18.6, -12.6, 0.7], [20.4, 1.6, 0.7]]) K.rock(x, z, { s, y: SEA - 0.4 });
  // what the turntable turns on
  K.turned([[4.6, -3.4], [4.6, -2.7], [3.4, -2.5], [2.3, -2.1], [1.7, -1.5], [2.1, -1.0], [2.9, -0.7]], C.woodDark, { seg: 40, kind: KIND.wood, gloss: 0.3, crease: 0.7 });
  K.turned([[1.86, -1.62], [2.0, -1.5], [1.86, -1.38]], BRASS, { seg: 34, kind: KIND.metal, gloss: 0.75 });
}

/** A gull folded from paper, its wing tips dipped in the driver's colour. userData.wings flap. */
function foldGull(stage, color) {
  const paper = stage.surface({ vertexColors: true, side: THREE.DoubleSide, flatShading: true, roughness: 0.85 }, { aux: false });
  const shape = (tris) => {
    const at = [];
    const ink = [];
    for (const [hex, ...pts] of tris) for (const q of pts) {
      at.push(...q);
      ink.push(...new THREE.Color(hex).toArray());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(ink, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, paper);
    m.castShadow = true;
    return m;
  };
  const W = '#f8f4ea';
  const gull = new THREE.Group();
  const [nose, tail, keel, back] = [[0, 0.1, 0.95], [0, 0.16, -1.05], [0, -0.3, 0.1], [0, 0.26, 0.05]];
  gull.add(shape([1, -1].flatMap((s) => [
    [W, nose, [s * 0.24, 0.08, 0.05], keel], [W, tail, keel, [s * 0.24, 0.08, 0.05]],
    [W, nose, back, [s * 0.24, 0.08, 0.05]], [W, tail, [s * 0.24, 0.08, 0.05], back],
    [color, [0, 0.16, -0.75], [s * 0.42, 0.12, -1.35], [0, 0.18, -1.2]],
    ['#e8862a', [0, 0.1, 1.26], [s * 0.07, 0.12, 0.88], [0, 0.03, 0.86]],
  ])));
  gull.userData.wings = [1, -1].map((s) => {
    const wing = shape([
      [W, [0, 0, 0.42], [s * 0.95, 0.34, 0.12], [0, 0, -0.4]],
      ['#e7e0d2', [0, 0, -0.4], [s * 0.95, 0.34, 0.12], [s * 0.9, 0.3, -0.42]],
      [color, [s * 0.95, 0.34, 0.12], [s * 1.95, 0.08, -0.45], [s * 0.9, 0.3, -0.42]],
    ]);
    wing.position.set(s * 0.1, 0.12, 0.05);
    wing.userData.side = s;
    gull.add(wing);
    return wing;
  });
  return gull;
}

/**
 * Bumper cars on the harbour's car-ferry turntable. Push the others into the sea with the
 * joystick and a BOOST ram. The turntable spins faster and drops its outer rings one by one.
 * Fall in and you become a gull that drops tyres on whoever is left. Last car on wins.
 */
class TurntableTumble {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const { scene, camera, stage } = makeSet({
      sim: ctx.sim,
      box: [-42, 42, -48, 18],
      sun: { size: 25, elev: 50, target: [0, 0, -5] },
      pool: [0, -5, 40, 34],
      lens: { near: [0.4, 1.1], far: [0.34, 1] },
      floor: (x, z) => (z < -19.4 ? QUAY : SEA),
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    this.R0 = 8.2 + n * 0.45;
    // Rings from the outside in; each drops into the sea in turn.
    this.rings = [];
    for (let r = this.R0; r > CORE + 0.4; r -= RING_W) this.rings.push({ outer: r, inner: r - RING_W > CORE + 0.4 ? r - RING_W : CORE, state: 'up', t: 0 });
    this.radius = this.R0;
    this.angle = 0;
    this.spin = this.T.spin0;
    this.time = 0;
    this.nextDrop = this.T.firstDrop;
    this.dropIdx = 0;
    this.suddenDeath = false;
    this.turntable = new THREE.Group();
    scene.add(this.turntable);
    if (!ctx.sim) {
      this.buildWorld();
      // (the first gull is folded before the game, and kept out of sight: the shader of its paper is ready when one flies)
      const spare = foldGull(stage, '#ffffff');
      spare.visible = false;
      scene.add(spare);
    }

    this.cars = ctx.players.map((p, i) => {
      const a = (i / n) * Math.PI * 2 + Math.PI / 2;
      const r = Math.min(this.R0 - 2.2, 3.2 + n * 0.55);
      const mesh = createCar(p, { label: true, labelScale: 1.4 });
      scene.add(mesh);
      const car = {
        p,
        mesh,
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        vx: 0,
        vz: 0,
        y: 0,
        vy: 0,
        heading: Math.atan2(-Math.cos(a), -Math.sin(a)),
        input: { x: 0, y: 0 },
        boostQ: false,
        cd: 0,
        boostT: 0,
        alive: true,
        falling: false,
        outAt: null,
        lastHit: null,
        knockouts: 0,
        hits: 0,
        boosts: 0,
        ghost: null,
      };
      return car;
    });
    for (const c of this.cars) this.placeMesh(c);
    this.tyres = [];
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 220 });
    this.shake = makeShake();
    this.stats = { hits: 0, rams: 0, tyreHits: 0, ringFalls: 0, pushFalls: 0, edgeFalls: 0, drops: 0 };
    this.cam = { d: 1 };
    this.placeCamera(1);
    this.tell = phoneLine(ctx, (p) => this.view(p));
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  // ------------------------------------------------------------------ scene

  buildWorld() {
    const { scene, stage, R0 } = this;
    const { C } = stage;
    buildHarbour(stage, R0);
    stage.finish();

    // the sea: rows of paper waves that roll to and fro, as in a toy theatre
    const inks = [['#2f7892', '#cfe9ec'], ['#418fa6', '#e3f4f4'], ['#26657f', '#b9dde3'], ['#5aa6b8', '#f2fbfa']];
    const strips = inks.map(([color, edge], k) => stage.stamp((p, K) => K.upright(waves(k), 0, 0.11, color, { edge, gloss: 0.15 })));
    this.waves = Array.from({ length: 28 }, (_, i) => {
      const m = new THREE.Mesh(strips[(i * 3) % 4], stage.material);
      m.position.set(0, SEA, -18.6 + i * 1.36);
      m.rotation.x = -0.55;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    });
    // what floats on it: turned buoys round the turntable, and boats folded from paper
    const buoy = (color) => stage.stamp((p, K) => {
      const o = { seg: 20, gloss: 0.55, crease: 0.6 };
      K.turned([[0, -0.5], [0.5, -0.3], [0.62, 0], [0.56, 0.24]], color, o);
      K.turned([[0.56, 0.24], [0.42, 0.72]], CARD, o);
      K.turned([[0.42, 0.72], [0.22, 1.3], [0.12, 1.4]], color, o);
      K.turned([[0.12, 1.4], [0.05, 1.5], [0.05, 1.62]], BRASS, { seg: 10, kind: KIND.metal, gloss: 0.8 });
      K.bulb(0, 1.74, 0, 0.14);
    });
    const [port, starboard] = [buoy(C.brand), buoy('#2f7a52')];
    this.floats = [];
    const float = (geo, x, z, { ry = 0, s = 1, y = 0.1, roll = 0.12 } = {}) => {
      const m = new THREE.Mesh(geo, stage.material);
      m.position.set(x, SEA + y, z);
      m.rotation.y = ry;
      m.scale.setScalar(s);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      this.floats.push({ m, y: SEA + y, roll, k: this.floats.length * 1.7 });
    };
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      float(i % 2 ? port : starboard, Math.cos(a) * (R0 + 5.6), Math.sin(a) * (R0 + 5.6));
    }
    const boats = [[null, '#f4efe4'], [C.brand, '#f4efe4'], [null, '#e9c46a'], ['#2f6f86', '#f4efe4']].map(([band, color]) => stage.stamp((p, K) => K.paperBoat({ color, band })));
    for (const [k, x, z, ry, s] of [[1, -15.6, -15.4, 0.3, 1.1], [2, 15.4, -14.6, 2.7, 0.9], [3, -20.6, 1, 0.9, 1.2], [0, 21.6, 6.4, -0.6, 1.2], [0, -32, -14.6, 0.2, 1], [1, 32.6, -14.4, 3.3, 1.1]]) float(boats[k], x, z, { ry, s, y: 0, roll: 0.09 });
    // the crate on the crane's hook
    const hook = stage.solid((p, K) => {
      K.rod([0, 0, 0], [0, -4.6, 0], 0.05, '#d9cdb8', { seg: 5 });
      for (const s of [-1, 1]) K.rod([0, -4.6, 0], [s * 1.2, -5.6, 0], 0.04, '#d9cdb8', { seg: 5 });
      K.block(2.7, 1.5, 1.6, C.woodLight, { y: -7.1, bevel: 0.04, kind: KIND.wood });
      for (const y of [-6.9, -6.4, -5.9]) p.ink(C.wood, { kind: KIND.wood }).box(2.74, 0.1, 1.64, { y });
    }, { at: [10.4, QUAY + 10.2, -13.4] });
    stage.updaters.push((dt, t) => {
      hook.rotation.z = Math.sin(t * 0.9) * 0.07;
      hook.rotation.y = Math.sin(t * 0.35) * 0.5;
    });

    // The turntable: inlaid wood, one picture painted across the whole deck, cut into rings and the rings into pieces
    const deck = deckTexture(R0, this.rings.length);
    this.ringMaterial = () => stage.surface({ map: deck, emissive: '#ff3018', emissiveIntensity: 0 });
    const piece = (outer, inner, a0, a1, material) => {
      const mid = (a0 + a1) / 2;
      const whole = a1 - a0 > 6;
      const c = whole ? [0, 0, 0] : [(Math.cos(mid) * (outer + inner)) / 2, 0, (-Math.sin(mid) * (outer + inner)) / 2];
      const geo = stage.stamp((p) => {
        const n = Math.max(4, Math.round((a1 - a0) * 9));
        const at = (u, r, y) => {
          const a = a0 + (a1 - a0) * u;
          return [Math.cos(a) * r, y, -Math.sin(a) * r];
        };
        const dark = { kind: KIND.wood, gloss: 0.2 };
        p.ink('#ffffff', { gloss: 0.4 }).sheet(n, [0, 1], (u, v) => at(u, v ? inner : outer, 0));
        const m = Math.max(2, Math.round(((a1 - a0) * outer) / 0.95 / 2) * 2);
        for (let k = 0; k < m; k++) p.ink(k % 2 ? CARD : C.brand, { gloss: 0.4 }).sheet(3, [0, 1], (u, v) => at((k + u) / m, outer, v ? 0 : -0.46));
        p.ink(C.wood, dark).sheet(n, [0, 1], (u, v) => at(u, outer - 0.03, v ? -0.46 : -0.72));
        p.ink(C.woodDark, dark).sheet(n, [0, 1], (u, v) => at(u, v ? outer : inner, -0.72));
        if (!whole) {
          p.sheet(n, [0, 1], (u, v) => at(u, inner, v ? -0.72 : 0));
          p.quad(at(0, inner, -0.72), at(0, outer, -0.72), at(0, outer, 0), at(0, inner, 0));
          p.quad(at(1, outer, -0.72), at(1, inner, -0.72), at(1, inner, 0), at(1, outer, 0));
        }
      }, [0.004, 0.004]);
      // the top shows its part of the picture
      const { position, normal, uv } = geo.attributes;
      for (let i = 0; i < position.count; i++) if (normal.getY(i) > 0.9) uv.setXY(i, position.getX(i) / (2 * R0) + 0.5, -position.getZ(i) / (2 * R0) + 0.5);
      geo.translate(-c[0], 0, -c[2]);
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(...c);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.home = { x: c[0], z: c[2], a: mid };
      return mesh;
    };
    for (const ring of this.rings) {
      ring.material = this.ringMaterial();
      ring.mesh = new THREE.Group();
      for (let k = 0; k < PARTS; k++) ring.mesh.add(piece(ring.outer, ring.inner, (k / PARTS) * Math.PI * 2, ((k + 1) / PARTS) * Math.PI * 2, ring.material));
      this.turntable.add(ring.mesh);
    }
    this.core = new THREE.Group();
    this.core.add(piece(CORE, 0.01, 0, Math.PI * 2, this.ringMaterial()));
    this.core.add(stage.solid((p, K) => {
      for (let k = 0; k < 16; k++) p.at(Math.cos((k / 16) * Math.PI * 2) * (CORE - 0.22), 0, Math.sin((k / 16) * Math.PI * 2) * (CORE - 0.22), 0, () => K.turned([[0.09, 0], [0.09, 0.03], [0, 0.07]], BRASS, { seg: 9, kind: KIND.metal, gloss: 0.8 }));
    }, { parent: null }));
    this.turntable.add(this.core);
    stage.focus.set(0, 0, 0);
  }

  /** A ring that drops breaks up, and its pieces tumble into the sea one after another. */
  dropRing(ring) {
    ring.mesh.children.forEach((m, k) => {
      const t = Math.max(0, ring.t - ((k * 5) % PARTS) * 0.045);
      const { x, z, a } = m.userData.home;
      const y = -9 * t * t;
      m.position.set(x + Math.cos(a) * t * 1.6, y, z - Math.sin(a) * t * 1.6);
      m.rotation.set(-Math.sin(a) * -t * 1.5, 0, -Math.cos(a) * t * 1.5);
      if (y < SEA && !m.userData.wet) {
        m.userData.wet = true;
        const at = m.getWorldPosition(new THREE.Vector3());
        this.fx.emit({ pos: { x: at.x, y: SEA + 0.2, z: at.z }, vel: { x: 0, y: 6, z: 0 }, spread: 2.2, color: '#eaf8fb', size: 0.7, grow: 1.5, life: 0.8, gravity: 12, count: 9 });
      }
      if (y < SEA - 3) m.visible = false;
    });
  }

  // ------------------------------------------------------------------ input and views

  view(p) {
    const c = this.cars.find((x) => x.p === p);
    const base = { screen: 'mg', controls: 'joystick-jump', name: 'Vändskivan', text: this.line(c) };
    if (c && !c.alive && c.ghost) return { ...base, btn: 'SLÄPP', cool: DROP_CD, rev: 'ghost' };
    return { ...base, btn: 'RUSA', cool: this.T.boostCd, rev: 'car' };
  }
  /** The ring under this car is about to go. */
  doomed(c) {
    const ring = this.rings[this.dropIdx];
    return ring?.state === 'warn' && Math.hypot(c.x, c.z) > ring.inner - 0.4;
  }
  line(c) {
    if (c && !c.alive) return c.ghost ? (c.hits ? `Du är en mås! ${count(c.hits, 'träff', 'träffar')} i huvudet hittills` : 'Nu är du en mås! Släpp däck på dem') : 'Plask!';
    if (c && this.doomed(c)) return 'Din ring faller! In mot mitten!';
    if (this.suddenDeath) return 'Skivan krymper! Håll dig kvar!';
    return c?.knockouts ? `${c.knockouts} i plurret! Vem blir nästa?` : 'Knuffa ner dem från vändskivan!';
  }

  /** A word across the picture, for a moment. (After the finish the words are somebody else's.) */
  shout(text, secs) {
    const { hud, engine } = this.ctx;
    hud.countdown?.(text);
    this.word = text;
    engine.wait(secs).then(() => this.running && this.word === text && hud.countdown?.(''));
  }

  input(p, msg) {
    const c = this.cars.find((x) => x.p === p);
    if (!c) return;
    if (msg.t === 'joy') {
      c.input.x = Math.max(-1, Math.min(1, Number(msg.x) || 0));
      c.input.y = Math.max(-1, Math.min(1, Number(msg.y) || 0));
    } else if (msg.t === 'btn' && msg.down) {
      c.boostQ = true;
    }
  }

  // ------------------------------------------------------------------ simulation

  onCountdown() {
    this.placeCamera(1);
  }

  play() {
    const { engine } = this.ctx;
    this.running = true;
    return new Promise((resolve) => {
      this.offPlay = engine.onUpdate((dt) => {
        // fixed substeps keep the shoving consistent at any frame rate
        const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
        for (let s = 0; s < steps; s++) this.step(dt / steps);
        for (const c of this.cars) this.tell(c.p, this.line(c));
        this.hud();
        const alive = this.cars.filter((c) => c.alive);
        const over = alive.length <= (this.cars.length > 1 ? 1 : 0) || this.time >= TIME_LIMIT;
        if (over) {
          this.running = false;
          this.offPlay();
          resolve(this.finish());
        }
      });
    });
  }

  step(dt) {
    const T = this.T;
    const { sfx } = this.ctx;
    this.time += dt;
    // Spin up; after the last ring the core itself starts to shrink
    this.spin = T.spin0 + T.spinGrow * this.time + (this.suddenDeath ? 0.5 : 0);
    this.angle += this.spin * dt;
    this.turntable.rotation.y = this.angle;
    if (this.time >= this.nextDrop - WARN && this.dropIdx < this.rings.length) {
      const ring = this.rings[this.dropIdx];
      if (ring.state === 'up') {
        ring.state = 'warn';
        sfx.whistle();
        for (const c of this.cars) if (c.alive && !c.falling && this.doomed(c)) this.ctx.feel(c.p, 'In mot mitten!', 'bad');
      }
      if (this.time >= this.nextDrop) {
        ring.state = 'falling';
        ring.t = 0;
        this.radius = ring.inner;
        this.dropIdx++;
        this.nextDrop += T.dropEvery;
        sfx.crash();
        this.shake.kick(0.5);
      }
    }
    if (this.dropIdx >= this.rings.length && this.time > this.nextDrop) {
      if (!this.suddenDeath) {
        this.suddenDeath = true;
        this.shout('SISTA STRIDEN!', 1.2);
      }
      this.radius = Math.max(1.2, this.radius - dt * 0.18);
      if (this.core) this.core.scale.setScalar(this.radius / CORE);
    }

    const w = this.spin;
    for (const c of this.cars) {
      if (!c.alive) {
        if (c.ghost) this.stepGhost(c, dt);
        continue;
      }
      if (c.falling) {
        c.vy -= GRAVITY * dt;
        c.y += c.vy * dt;
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        if (c.y < -2.6) this.eliminate(c);
        continue;
      }
      c.cd = Math.max(0, c.cd - dt);
      c.boostT = Math.max(0, c.boostT - dt);
      const ix = c.input.x;
      const iz = -c.input.y;
      const mag = Math.hypot(ix, iz);
      c.vx += ix * T.accel * dt;
      c.vz += iz * T.accel * dt;
      // The deck drags you round with it; spin also flings you outwards.
      const sx = w * c.z;
      const sz = -w * c.x;
      const k = Math.min(1, (c.boostT > 0 ? T.grip * 0.25 : T.grip) * dt);
      c.vx += (sx - c.vx) * k;
      c.vz += (sz - c.vz) * k;
      const r = Math.hypot(c.x, c.z) || 1e-6;
      const fling = w * w * r * 0.4;
      c.vx += (c.x / r) * fling * dt;
      c.vz += (c.z / r) * fling * dt;
      if (c.boostQ) {
        c.boostQ = false;
        if (c.cd <= 0) {
          const dx = mag > 0.2 ? ix / mag : Math.sin(c.heading);
          const dz = mag > 0.2 ? iz / mag : Math.cos(c.heading);
          c.vx += dx * T.boost;
          c.vz += dz * T.boost;
          c.heading = Math.atan2(dx, dz);
          c.cd = T.boostCd;
          c.boostT = BOOST_T;
          c.boosts++;
          sfx.boost();
          if (this.fx) this.fx.emit({ pos: { x: c.x - dx, y: 0.4, z: c.z - dz }, vel: { x: -dx * 4, y: 0.5, z: -dz * 4 }, spread: 0.8, color: '#fff3c4', size: 0.6, grow: 2, life: 0.4, count: 8, additive: true });
        }
      }
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      // face where you're going, relative to the deck
      const rvx = c.vx - sx;
      const rvz = c.vz - sz;
      if (Math.hypot(rvx, rvz) > 0.8) {
        const target = Math.atan2(rvx, rvz);
        let d = target - c.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        c.heading += d * Math.min(1, dt * 10);
      }
      c.heading += w * dt; // ride round with the deck
      c.moving = Math.min(1, Math.hypot(rvx, rvz) / 7);
      // Over the edge?
      if (Math.hypot(c.x, c.z) > this.radius + 0.15) {
        c.falling = true;
        c.vy = 1.5;
        const recent = c.lastHit && this.time - c.lastHit.t < 1.6 ? c.lastHit.by : null;
        if (recent) {
          recent.knockouts++;
          this.stats.pushFalls++;
          this.ctx.feel(recent.p, `${c.p.name} åkte i!`, 'great');
          this.ctx.float(new THREE.Vector3(c.x, 0.5, c.z), `${esc2(recent.p.name)} knuffade i ${esc2(c.p.name)}!`, recent.p.color);
        } else {
          const ringJustWent = this.rings.some((rg) => rg.state === 'falling' && rg.t < 0.6 && Math.hypot(c.x, c.z) > rg.inner - 0.2);
          if (ringJustWent) this.stats.ringFalls++;
          else this.stats.edgeFalls++;
        }
        c.mesh.userData.sad?.(2);
      }
    }
    this.collide();
    this.stepTyres(dt);
    for (const ring of this.rings) if (ring.state === 'falling') ring.t += dt;
  }

  collide() {
    const T = this.T;
    const live = this.cars.filter((c) => c.alive && !c.falling);
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0 || d >= CAR_R * 2) continue;
        const nx = dx / d;
        const nz = dz / d;
        const push = (CAR_R * 2 - d) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (rel <= 0) continue;
        // A boosting car is "heavier": it keeps going and sends the other flying.
        const ma = a.boostT > 0 ? T.ramMul : 1;
        const mb = b.boostT > 0 ? T.ramMul : 1;
        const jImp = ((1 + T.restitution) * rel) / (1 / ma + 1 / mb) + 1.2;
        a.vx -= (jImp / ma) * nx;
        a.vz -= (jImp / ma) * nz;
        b.vx += (jImp / mb) * nx;
        b.vz += (jImp / mb) * nz;
        // Whoever ends up in the sea gets credited to the other car.
        a.lastHit = { by: b, t: this.time };
        b.lastHit = { by: a, t: this.time };
        this.stats.hits++;
        if (rel > 6 || ma > 1 || mb > 1) {
          if (ma > 1 || mb > 1) this.stats.rams++;
          this.ctx.sfx.clunk();
          this.shake.kick(Math.min(0.45, rel * 0.04));
          if (this.fx) this.fx.emit({ pos: { x: a.x + nx * CAR_R, y: 0.6, z: a.z + nz * CAR_R }, vel: { x: 0, y: 2, z: 0 }, spread: 3, color: palette.gold[300], size: 0.35, grow: 0.5, life: 0.35, count: 10, additive: true });
        }
      }
    }
  }

  stepGhost(c, dt) {
    const g = c.ghost;
    g.cd = Math.max(0, g.cd - dt);
    g.x += c.input.x * 9 * dt;
    g.z += -c.input.y * 9 * dt;
    const r = Math.hypot(g.x, g.z);
    const lim = this.R0 + 1;
    if (r > lim) {
      g.x *= lim / r;
      g.z *= lim / r;
    }
    if (c.boostQ) {
      c.boostQ = false;
      if (g.cd <= 0 && this.running) {
        g.cd = DROP_CD;
        this.stats.drops++;
        this.tyres.push({ x: g.x, y: g.y - 0.9, z: g.z, t: 0, by: c, mesh: this.makeTyre(c), landed: false });
        this.ctx.sfx.whoosh();
      }
    }
  }

  makeTyre(c) {
    if (this.ctx.sim) return null;
    const { stage } = this;
    const g = new THREE.Group();
    g.add(new THREE.Mesh((this.tyreGeo ||= stage.stamp((p, K) => K.tyre(0, 0, 0, { s: 1.25 }))), stage.material));
    const paint = stage.tint(c.p.color);
    g.add(new THREE.Mesh((this.bandGeo ||= stage.stamp((p, K) => K.turned([[0.6, 0.4], [0.66, 0.47], [0.74, 0.47], [0.8, 0.4]], '#ffffff', { seg: 26, gloss: 0.4 }))), paint));
    for (const m of g.children) m.castShadow = true;
    const marker = new THREE.Mesh((this.ringGeo ||= stage.stamp((p, K) => K.hoop(1.32, 1.72, 0, '#ffffff', { glow: 0.3 }))), paint);
    this.scene.add(g, marker);
    g.userData.marker = marker;
    return g;
  }

  stepTyres(dt) {
    const T = this.T;
    for (const ty of this.tyres) {
      ty.t += dt;
      if (!ty.landed && ty.t >= TYRE_FALL) {
        ty.landed = true;
        const onDeck = Math.hypot(ty.x, ty.z) < this.radius;
        if (onDeck) {
          this.ctx.sfx.clunk();
          this.shake.kick(0.25);
          for (const c of this.cars) {
            if (!c.alive || c.falling) continue;
            const dx = c.x - ty.x;
            const dz = c.z - ty.z;
            const d = Math.hypot(dx, dz);
            if (d < 2) {
              const f = T.tyreKick * (1 - d / 2.6);
              c.vx += (dx / (d || 1)) * f;
              c.vz += (dz / (d || 1)) * f;
              c.lastHit = { by: ty.by, t: this.time };
              this.stats.tyreHits++;
              ty.by.hits++;
              this.ctx.feel(ty.by.p, `Du träffade ${c.p.name}!`, 'good');
              this.ctx.feel(c.p, 'Duns!', 'bad');
            }
          }
          if (this.fx) this.fx.emit({ pos: { x: ty.x, y: 0.3, z: ty.z }, vel: { x: 0, y: 1.5, z: 0 }, spread: 3, color: '#cfc6bb', size: 0.8, grow: 2, life: 0.6, count: 10 });
        } else if (this.fx) {
          this.fx.emit({ pos: { x: ty.x, y: -2.3, z: ty.z }, vel: { x: 0, y: 5, z: 0 }, spread: 2, color: '#eaf8fb', size: 0.6, grow: 1.5, life: 0.8, gravity: 10, count: 14 });
        }
      }
      if (ty.mesh) {
        const fallK = Math.min(1, ty.t / TYRE_FALL);
        const y = ty.landed ? Math.max(-3, 0.3 + 2.2 * (ty.t - TYRE_FALL) - 9 * (ty.t - TYRE_FALL) ** 2) : ty.y * (1 - fallK * fallK) + 0.3;
        ty.mesh.position.set(ty.x, y, ty.z);
        ty.mesh.rotation.z = ty.t * 6;
        const m = ty.mesh.userData.marker;
        m.position.set(ty.x, 0.05, ty.z);
        m.scale.setScalar(1.5 - 0.5 * fallK + 0.06 * Math.sin(ty.t * 30));
        m.visible = !ty.landed;
      }
    }
    for (const ty of this.tyres.filter((x) => x.t > TYRE_FALL + 0.7)) {
      if (ty.mesh) {
        this.scene.remove(ty.mesh, ty.mesh.userData.marker);
      }
    }
    this.tyres = this.tyres.filter((x) => x.t <= TYRE_FALL + 0.7);
  }

  eliminate(c) {
    const { sfx } = this.ctx;
    c.alive = false;
    c.falling = false;
    c.outAt = this.time;
    sfx.splash();
    if (this.fx) this.fx.emit({ pos: { x: c.x, y: -2.3, z: c.z }, vel: { x: 0, y: 7, z: 0 }, spread: 3, color: '#e3f6ff', size: 0.8, grow: 1.6, life: 1, gravity: 12, count: 26 });
    c.mesh.visible = false;
    // Become a gull with a tyre to drop, if there's still someone to drop it on
    const left = this.cars.filter((x) => x.alive).length;
    if (left > 1) {
      c.ghost = { x: c.x * 0.6, z: c.z * 0.6, cd: 1.2, mesh: null };
      if (!this.ctx.sim) {
        const gull = foldGull(this.stage, c.p.color);
        gull.scale.setScalar(1.3);
        const load = new THREE.Mesh((this.tyreGeo ||= this.stage.stamp((p, K) => K.tyre(0, 0, 0, { s: 1.25 }))), this.stage.material);
        load.scale.setScalar(0.62);
        load.position.y = -0.72;
        load.castShadow = true;
        const tag = makeLabel(c.p.name, c.p.color, 1.25);
        tag.position.set(0, 1.1, 0);
        gull.add(load, tag);
        this.scene.add(gull);
        c.ghost.mesh = gull;
        c.ghost.load = load;
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20), new THREE.MeshBasicMaterial({ color: c.p.color, transparent: true, opacity: 0.45, depthWrite: false }));
        shadow.rotation.x = -Math.PI / 2;
        this.scene.add(shadow);
        c.ghost.shadow = shadow;
      }
    }
    this.ctx.setView(c.p, this.view(c.p));
    this.ctx.feel(c.p, 'PLASK!', 'out');
    if (left > 1) this.shout('PLASK!', 0.7);
  }

  finish() {
    this.over = true;
    for (const ring of this.rings) if (ring.state === 'warn') ring.state = 'up';
    const r0 = (c) => Math.hypot(c.x, c.z);
    const results = rankBy(
      this.cars.map((c) => ({
        id: c.p.id,
        value: c.alive ? 1000 - r0(c) * 0.01 : c.outAt,
        label: c.alive ? (c.knockouts ? `Sist kvar · knuffade i ${c.knockouts}` : 'Sist kvar på skivan') : `I plurret efter ${num(c.outAt, 1)} s${c.knockouts ? ` · knuffade i ${c.knockouts}` : ''}`,
      })),
      true,
    );
    for (const res of results) {
      const c = this.cars.find((x) => x.p.id === res.id);
      if (res.place === 0 && c.alive) {
        c.mesh.userData.cheer?.(6);
        this.confetti.burst({ x: c.x, y: 2, z: c.z }, [c.p.color, palette.gold[400], palette.ivory]);
        this.ctx.sfx.fanfare();
      }
    }
    for (const c of this.cars) if (c.ghost?.mesh) c.ghost.shadow.visible = c.ghost.load.visible = false;
    return results;
  }

  /**
   * The winner takes the middle of the deck, and the gulls fly round it. Whoever was on the way down as
   * well (or won by staying dry the longest) comes back up out of the sea.
   */
  victory(winners) {
    const best = this.cars.filter((c) => winners.includes(c.p));
    const ways = best.map((c, i) => {
      const wet = !c.alive || c.falling;
      const [x0, z0] = [c.x, c.z];
      if (wet) this.fx.emit({ pos: { x: x0, y: SEA + 0.1, z: z0 }, vel: { x: 0, y: 7, z: 0 }, spread: 3, color: '#e3f6ff', size: 0.8, grow: 1.6, life: 1, gravity: 12, count: 26 });
      Object.assign(c, { alive: true, falling: false, vx: 0, vz: 0 });
      c.mesh.visible = true;
      c.mesh.rotation.set(0, c.heading, 0);
      return { c, x0, z0, x: (i - (best.length - 1) / 2) * 2.4, y0: wet ? SEA : 0, high: wet ? 2.6 : 0.5 };
    });
    return {
      cars: best.map((c) => c.mesh),
      box: new THREE.Box3(new THREE.Vector3(-0.75 * best.length, 0, -1.2), new THREE.Vector3(0.75 * best.length, 1.9, 1.2)),
      tilt: 0.36,
      come: (k) => {
        for (const w of ways) {
          Object.assign(w.c, { x: w.x0 + (w.x - w.x0) * k, z: w.z0 * (1 - k), y: w.y0 * (1 - k) + Math.sin(k * Math.PI) * w.high });
          this.placeMesh(w.c);
        }
      },
    };
  }

  hud() {
    const drop = this.dropIdx < this.rings.length ? Math.max(0, this.nextDrop - this.time) : null;
    const note = this.suddenDeath ? 'SISTA STRIDEN: skivan krymper!' : drop != null && drop < WARN + 0.05 ? 'RINGEN FALLER!' : drop != null ? `Nästa ring faller om ${Math.ceil(drop)}` : '';
    this.ctx.hud.mg(`
      <div class="mg-timer">${Math.ceil(Math.max(0, TIME_LIMIT - this.time))}</div>
      ${chipsHud(this.ctx.players, (p) => {
        const c = this.cars.find((x) => x.p === p);
        return c.alive ? (c.knockouts ? `✦${c.knockouts}` : 'KVAR') : 'MÅS';
      }, (p) => (this.cars.find((x) => x.p === p).alive ? '' : 'out'))}
      ${note ? `<div class="mg-note">${note}</div>` : ''}`);
  }

  // ------------------------------------------------------------------ presentation

  placeMesh(c) {
    const m = c.mesh;
    m.position.set(c.x, c.y, c.z);
    m.rotation.y = c.heading;
    if (c.falling) {
      m.rotation.x += 0.08;
      m.rotation.z += 0.05;
    }
    if (m.userData.state) m.userData.state.moving = c.alive && !c.falling ? c.moving || 0 : 0;
  }

  placeCamera(k, dt = 0) {
    const r = this.radius;
    this.cam.d += (r - this.cam.d) * k;
    const o = this.shake.offset(dt);
    const d = this.cam.d;
    this.camera.position.set(o.x, 7 + d * 1.2 + o.y, 9 + d * 1.4 + o.z);
    this.camera.lookAt(0, -0.8, -1.6);
  }

  /** How high the gulls fly: lower over a small deck, where the camera is close. */
  get sky() {
    return this.over ? 2.7 : 3.4 + this.cam.d * 0.36;
  }

  animate(dt, t) {
    if (this.over) {
      // it all runs down: the deck, and what is still on its way into the sea
      this.spin *= Math.exp(-dt * 0.8);
      this.angle += this.spin * dt;
      this.turntable.rotation.y = this.angle;
      for (const ring of this.rings) if (ring.state === 'falling') ring.t += dt;
      const gulls = this.cars.filter((c) => c.ghost);
      gulls.forEach((c, i) => {
        const a = t * 0.9 + (i / gulls.length) * Math.PI * 2;
        const k = Math.min(1, dt * 1.6);
        c.ghost.x += (Math.cos(a) * 4.4 - c.ghost.x) * k;
        c.ghost.z += (Math.sin(a) * 4 - 2.2 - c.ghost.z) * k; // (not in front of the camera)
        c.input = { x: -Math.sin(a), y: -Math.cos(a) };
      });
    }
    for (const c of this.cars) {
      this.placeMesh(c);
      c.mesh.userData.tick?.(dt, t);
      if (c.ghost?.mesh) {
        const g = c.ghost;
        g.y = (g.y ?? 0) + (this.sky - (g.y ?? 0)) * Math.min(1, dt * 2.5); // (up out of the sea)
        g.mesh.position.set(g.x, g.y + Math.sin(t * 3 + g.x) * 0.3, g.z);
        g.mesh.rotation.y = Math.atan2(c.input.x, -c.input.y || 0.001);
        g.mesh.rotation.z = Math.sin(t * 2.2) * 0.12;
        for (const w of g.mesh.userData.wings) w.rotation.z = w.userData.side * (Math.sin(t * 9 + g.x) * 0.42 + 0.08);
        g.load.visible = g.cd <= 0 && !this.over;
        g.shadow.position.set(g.x, 0.04, g.z);
        g.shadow.material.opacity = g.cd > 0 ? 0.2 : 0.5;
      }
    }
    for (const ring of this.rings) {
      if (!ring.mesh) continue;
      ring.material.emissiveIntensity = ring.state === 'warn' ? 0.34 + 0.3 * Math.sin(t * 18) : 0;
      if (ring.state === 'falling') this.dropRing(ring);
      else if (ring.state === 'warn') ring.mesh.position.y = Math.sin(t * 40) * 0.03;
    }
    if (this.waves) {
      this.waves.forEach((m, i) => {
        m.position.x = Math.sin(t * 0.55 + i * 1.3) * 0.9;
        m.position.y = SEA + Math.sin(t * 1.15 + i * 0.85) * 0.13;
      });
      for (const { m, y, roll, k } of this.floats) {
        m.position.y = y + Math.sin(t * 1.5 + k) * 0.16;
        m.rotation.z = Math.sin(t * 1.2 + k) * roll;
        m.rotation.x = Math.sin(t * 0.9 + k * 2) * roll * 0.6;
      }
    }
    this.placeCamera(Math.min(1, dt * 1.5), dt);
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  // ------------------------------------------------------------------ fun lab

  labState() {
    return {
      scores: Object.fromEntries(this.cars.map((c) => [c.p.id, c.alive ? this.time + 1 : c.outAt])),
      out: [], // gulls keep playing
    };
  }

  labExtra() {
    return { ...this.stats, rings: this.dropIdx, sudden: this.suddenDeath };
  }

  dispose() {
    this.offAnim?.();
    this.offPlay?.();
  }
}

const esc2 = (s) => String(s).replace(/[&<>"']/g, '');

/** The deck, painted once: inlaid sectors of pale and dark wood, ring seams, chevrons and a roundel. */
function deckTexture(R0, rings) {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const k = S / (2 * R0);
  const cx = S / 2;
  g.fillStyle = '#ffffff'; // (the corners stay white, for the parts that have a colour of their own)
  g.fillRect(0, 0, S, S);
  const wedge = (a0, a1, r0, r1) => {
    g.beginPath();
    g.arc(cx, cx, r1, a0, a1);
    g.arc(cx, cx, r0, a1, a0, true);
    g.closePath();
  };
  const TAU = Math.PI * 2;
  // alternating woods, the other way round in every other ring, so the spin reads at a glance
  const woods = [['#d9ab70', '#b97f48'], ['#cf9c60', '#a56b3a']];
  for (let ring = 0; ring <= rings; ring++) {
    const r1 = Math.max(CORE, R0 - ring * RING_W) * k;
    const r0 = ring === rings ? 0 : Math.max(CORE, R0 - (ring + 1) * RING_W) * k;
    for (let i = 0; i < 16; i++) {
      const [a0, a1] = [(i / 16) * TAU, ((i + 1) / 16) * TAU];
      wedge(a0 - 0.002, a1 + 0.002, r0, r1);
      g.fillStyle = woods[ring % 2][(i + ring) % 2];
      g.fill();
      // the grain runs outwards
      g.save();
      g.clip();
      for (let q = 0; q < 26; q++) {
        const a = a0 + Math.random() * (a1 - a0);
        const w = a + (Math.random() - 0.5) * 0.05;
        g.strokeStyle = Math.random() < 0.5 ? 'rgba(90,45,15,.13)' : 'rgba(255,225,170,.13)';
        g.lineWidth = 2 + Math.random() * 5;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0);
        g.lineTo(cx + Math.cos(w) * r1, cx + Math.sin(w) * r1);
        g.stroke();
      }
      g.restore();
    }
  }
  // the seams between the rings, a line of cream paint inside each
  for (let i = 0; i <= rings; i++) {
    const r = Math.max(CORE, R0 - i * RING_W) * k;
    g.strokeStyle = '#4d2b17';
    g.lineWidth = 11;
    g.beginPath();
    g.arc(cx, cx, r - 4, 0, TAU);
    g.stroke();
    g.strokeStyle = i ? 'rgba(255,242,214,.55)' : '#fff2d6';
    g.lineWidth = i ? 5 : 11;
    g.beginPath();
    g.arc(cx, cx, r - (i ? 18 : 24), 0, TAU);
    g.stroke();
  }
  // chevrons pointing the way the deck turns
  for (let ring = 0; ring < rings; ring += 2) {
    const r = (R0 - ring * RING_W - RING_W / 2) * k;
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * TAU + ring;
      g.save();
      g.translate(cx + Math.cos(a) * r, cx + Math.sin(a) * r);
      g.rotate(a - Math.PI / 2);
      g.beginPath();
      for (const [x, y] of [[-26, -34], [14, 0], [-26, 34], [-2, 34], [38, 0], [-2, -34]]) g.lineTo(x, y);
      g.closePath();
      g.fillStyle = '#8c1420';
      g.fill();
      g.restore();
    }
  }
  // the roundel in the middle
  const R = CORE * k * 0.84;
  for (const [r, color] of [[R + 22, '#4d2b17'], [R + 14, '#f0c768'], [R, palette.brand[600]], [R - 16, '#f0c768'], [R - 21, palette.brand[600]]]) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(cx, cx, r, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#fff2d6';
  g.font = `italic 800 ${Math.round(R * 0.46)}px Saira, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RALLY', cx, cx - R * 0.23);
  g.fillText('PARTY', cx, cx + R * 0.27);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Bot: hunt the nearest rival, ram when lined up, and keep away from the edge. */
function bot(game, p, skill, rng) {
  let think = 0;
  let aim = { x: 0, y: 0 };
  let wantBoost = false;
  const lag = 0.32 - skill * 0.2;
  return {
    step(dt, t, view, send) {
      const c = game.cars.find((x) => x.p === p);
      think -= dt;
      if (think > 0) return;
      think = lag * (0.7 + rng() * 0.6);
      if (!c.alive) {
        if (!c.ghost) return;
        // Gull: hover over the biggest crowd and drop a tyre on it
        const live = game.cars.filter((x) => x.alive && !x.falling);
        if (!live.length) return;
        const tgt = live.reduce((best, x) => (Math.hypot(x.x, x.z) > Math.hypot(best.x, best.z) ? x : best), live[0]);
        const dx = tgt.x + tgt.vx * TYRE_FALL - c.ghost.x;
        const dz = tgt.z + tgt.vz * TYRE_FALL - c.ghost.z;
        const d = Math.hypot(dx, dz);
        const s = Math.min(1, d / 2);
        send({ t: 'joy', x: (dx / (d || 1)) * s, y: (-dz / (d || 1)) * s });
        if (d < 1.2 + (1 - skill) * 1.5 && c.ghost.cd <= 0 && rng() < 0.6) send({ t: 'btn', b: 'a', down: true });
        return;
      }
      if (c.falling) return;
      const r = Math.hypot(c.x, c.z);
      const R = game.radius;
      const others = game.cars.filter((x) => x !== c && x.alive && !x.falling);
      let tx = 0;
      let tz = 0;
      // Danger: near the edge, or the ring under us is about to go
      const ring = game.rings[game.dropIdx];
      const doomed = ring && ring.state === 'warn' && r > ring.inner - 0.6;
      const edge = r > R - 1.8 - skill * 0.8 || doomed;
      if (others.length) {
        const tgt = others.reduce((best, x) => (Math.hypot(x.x - c.x, x.z - c.z) < Math.hypot(best.x - c.x, best.z - c.z) ? x : best), others[0]);
        // aim to hit them on the side that pushes them outward
        const tr = Math.hypot(tgt.x, tgt.z) || 1;
        const ax = tgt.x - (tgt.x / tr) * 0.9 * skill;
        const az = tgt.z - (tgt.z / tr) * 0.9 * skill;
        tx = ax - c.x;
        tz = az - c.z;
        const d = Math.hypot(tx, tz);
        tx /= d || 1;
        tz /= d || 1;
        const dist = Math.hypot(tgt.x - c.x, tgt.z - c.z);
        wantBoost = dist < 3.6 && dist > 1.4 && c.cd <= 0 && rng() < 0.25 + skill * 0.55 && tr > R * (0.75 - skill * 0.35) && !edge;
        // dodge an incoming ram
        if (tgt.boostT > 0 && dist < 3 && rng() < skill * 0.7) {
          [tx, tz] = [-tz, tx];
        }
      }
      if (edge) {
        tx = -c.x / (r || 1) + tx * 0.25;
        tz = -c.z / (r || 1) + tz * 0.25;
      }
      // counter the spin's fling a little
      tx += (-c.x / (r || 1)) * game.spin * 0.4;
      tz += (-c.z / (r || 1)) * game.spin * 0.4;
      // sloppy steering for weaker drivers
      const noise = (1 - skill) * 0.7;
      tx += (rng() - 0.5) * noise;
      tz += (rng() - 0.5) * noise;
      const m = Math.hypot(tx, tz) || 1;
      aim = { x: tx / m, y: -tz / m };
      send({ t: 'joy', x: +aim.x.toFixed(2), y: +aim.y.toFixed(2) });
      if (wantBoost) send({ t: 'btn', b: 'a', down: true });
    },
  };
}

export default {
  id: 'turntable-tumble',
  name: 'Vändskivan',
  ownStart: false,
  howTo:
    'Alla står på hamnens snurrande vändskiva. Knuffa de andra i havet: styr med spaken och ramma med RUSA. Skivan snurrar allt fortare och tappar sina yttre ringar en efter en. Ramlar du i blir du en mås som släpper däck på dem som är kvar. Sista bilen på skivan vinner!',
  controlsText: 'Styr med spaken · RUSA för att ramma',
  create: (ctx) => new TurntableTumble(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const sum = (k) => ok.reduce((a, r) => a + (r.extra[k] || 0), 0);
    const falls = sum('pushFalls') + sum('ringFalls') + sum('edgeFalls');
    return [
      // most splashes should come from a shove, not from drifting off alone
      { name: 'shoved off', value: falls ? sum('pushFalls') / falls : null, lo: 0.5, hi: 1, softLo: 0.2, weight: 1.5 },
      // gulls matter but don't decide everything
      { name: 'tyre hits/game', value: ok.length ? sum('tyreHits') / ok.length : null, lo: 0.5, hi: 6, softLo: 0, softHi: 12, weight: 0.5 },
      { name: 'sudden death', value: ok.length ? ok.filter((r) => r.extra.sudden).length / ok.length : null, lo: 0, hi: 0.3, softHi: 0.7, weight: 0.5 },
    ];
  },
  labGoals: { tension: false, duration: [20, 55] },
};
