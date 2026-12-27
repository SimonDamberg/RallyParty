import * as THREE from 'three';
import { rankBy, makeConfetti, makeParticles, makeShake } from './common.js';
import { createCar, makeLabel } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { BRASS, CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { rng } from '../world/nye/util.js';

// lab:tuning:start
const TUNING = {
  engine: 3.8,
  soloK: 0.8,
  teamExtra: 0.42,
  winchMul: 2.4,
  winchTime: 1.6,
  winchCharge: 4.5,
  gain: 0.16,
  win: 4,
  roundTime: 12,
};
// lab:tuning:end
const RANGES = {
  engine: [1.5, 5.5],
  soloK: [0.4, 1.5],
  teamExtra: [0.2, 0.7],
  winchMul: [1.5, 3.5],
  winchTime: [1, 2.5],
  winchCharge: [3, 7],
  gain: [0.08, 0.25],
  win: [3, 6],
  roundTime: [8, 16],
};

const SOLO_PTS = 3;
const TEAM_PTS = 1;

const CREW_COLOR = '#e9e2da';
const HAUL = 1.9; // m: how far past the line the winners drag the others

/** Bumper-to-bumper length of a car mesh along x (labels and sprites ignored). */
function carLength(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  obj.traverse((o) => {
    if (o.isMesh && o.geometry && !o.isSprite) {
      o.geometry.computeBoundingBox?.();
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      box.union(b);
    }
  });
  const size = box.getSize(new THREE.Vector3());
  return Number.isFinite(size.x) && size.x > 0.5 ? Math.min(6, size.x) : 4;
}

/** A pile of logs along local x, their ends showing: n in the bottom row. */
function logPile(K, x, z, ry, { n = 4, len = 4, r = 0.42, snow = true } = {}) {
  const { p, C } = K;
  p.at(x, 0, z, ry, () => {
    const R = rng(Math.round(x * 3 + z * 7) + 90);
    for (let row = 0; row < n; row++) for (let k = 0; k < n - row; k++) {
      const y = r + row * r * 1.74;
      const zz = (k - (n - row - 1) / 2) * r * 2.02;
      const l = len / 2 + (R() - 0.5) * 0.3;
      p.at((R() - 0.5) * 0.2, y, zz, { rz: Math.PI / 2 }, () => K.turned([[0, -l], [r * 0.97, -l], [r, l], [0, l]], C.bark, { seg: 13, kind: CRAFT.mache, crease: 0.4 }));
      for (const s of [-1, 1]) for (const [q, c] of [[0.93, '#d9b07a'], [0.6, '#c4945c'], [0.52, '#d9b07a'], [0.2, '#b9874f']]) p.ink(c, { kind: KIND.wood }).at(s * (l + 0.012 + (1 - q) * 0.012), y, zz, { ry: (s * Math.PI) / 2 }, (o) => o.disc(r * q, 16, { up: false }));
      if (snow && (row === n - 1 || k === 0 || k === n - row - 1)) K.snowOn(l * 1.9, r * (row === n - 1 ? 1.1 : 0.7), 0.14, { y: y + r * 0.82, z: zz });
    }
    K.slab(len, n * r * 2, 0.95);
  });
}

/** A stack of sawn planks. */
function planks(K, x, z, ry, { w = 4, d = 1.8, n = 7 } = {}) {
  const { p, C } = K;
  const R = rng(Math.round(x * 5 + z * 3) + 40);
  p.at(x, 0, z, ry, () => {
    for (const s of [-0.36, 0.36]) K.block(0.24, 0.24, d, C.woodDark, { x: s * w, kind: KIND.wood });
    for (let k = 0; k < n; k++) K.block(w * (0.95 + R() * 0.08), 0.17, d, ['#d2a76f', '#c9975c', '#dcb67f'][k % 3], { x: (R() - 0.5) * 0.24, y: 0.24 + k * 0.19, bevel: 0.02, kind: KIND.wood, gloss: 0.15 });
    K.snowOn(w * 0.96, d * 0.94, 0.16, { y: 0.24 + n * 0.19 });
    K.slab(w, d, 0.95);
  });
}

/** The timber yard in the snow: a gravel trap on the left, the road on the right, and the sawmill at work behind. */
function buildYard(S, win) {
  const { pen: p, kit: K, C } = S;
  const R = rng(12);
  S.table(-1.7, 120);
  S.base([-46, 46, -40, 8.4], {});
  // the gravel, a shallow tray of it, raked by wheels; the road
  p.ink('#b99a72', { kind: CRAFT.mache }).quad([-42, 0.012, 6.4], [0, 0.012, 6.4], [0, 0.012, -6.4], [-42, 0.012, -6.4]);
  for (const z of [-2.1, -0.5, 0.6, 2.2]) p.ink('#a08260', { kind: CRAFT.mache }).quad([-40, 0.018, z + 0.2], [-1, 0.018, z + 0.2], [-1, 0.018, z - 0.2], [-40, 0.018, z - 0.2]);
  for (let k = 0; k < 90; k++) {
    const s = 0.07 + R() * 0.13;
    K.orb(-41 + R() * 40.4, s * 0.3, -6.1 + R() * 12.2, s, ['#cdb692', '#9c7f5e', '#d9c7a8', '#8d7a66'][k % 4], { sy: 0.62, seg: 6, kind: CRAFT.mache });
  }
  K.road(0, 42, -6.4, 6.4, { along: 'x', lines: 0.7 });
  for (const z of [-6.75, 6.75]) K.blocks([-42, z], [42, z], { w: 0.5, h: 0.2, len: 1.6 });
  K.stripe([0, -6.3], [0, 6.3], 0.16, 0.03, CARD);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) p.at(s * (win * (0.32 + k * 0.2)), 0.032, 4.9, 0, () => p.ink(CARD).quad([-0.3 * s, 0, 0.45 * s], [0.25 * s, 0, 0], [0.45 * s, 0, 0], [-0.1 * s, 0, 0.45 * s]).quad([0.25 * s, 0, 0], [-0.3 * s, 0, -0.45 * s], [-0.1 * s, 0, -0.45 * s], [0.45 * s, 0, 0]));
  // the wall behind it
  K.hoarding([-24, -7.9], [-6.5, -7.9], ['HEAVE!', 'TIMBER', 'RALLYPARTY']);
  K.hoarding([6.5, -7.9], [24, -7.9], ['PULL!', 'WINCH', 'TIMBER']);
  for (let k = 0; k < 7; k++) K.tyres(-5.4 + k * 1.8, -7.9, { n: 2 + (k % 2), colors: k % 2 ? [C.brand, CARD] : ['#312c2e'], seed: k });

  // people, in the middle where everyone can see them
  K.grandstand(-9.6, -11.4, 0, 13);
  K.grandstand(9.6, -11.4, 0, 13);
  for (const x of [-1.6, 1.6]) K.flag(x, -9.6, { color: x < 0 ? C.gold : C.brand, h: 5, w: 1.9 });
  K.crowd(0, -10.6, { n: 9, spread: 1.7, fz: 1, wave: 0.5 });
  // timber at both ends
  logPile(K, -22.4, -11.6, Math.PI / 2 - 0.12, { n: 5, len: 5 });
  logPile(K, -28.4, -12, Math.PI / 2 + 0.1, { n: 4, len: 5 });
  logPile(K, -36, -10.4, 0.12, { n: 4, len: 7 });
  planks(K, 20.6, -10.6, 0.1, { n: 8 });
  planks(K, 20.4, -13.6, -0.06, { n: 11, w: 4.4 });
  logPile(K, 38.4, -11, Math.PI / 2 - 0.2, { n: 4, len: 5 });
  // the sawmill: posts, a roof with snow, a bench with a blade in it
  p.at(29.4, 0, -13.4, -0.1, () => {
    K.block(9.4, 0.3, 6, C.stone, { kind: KIND.stone, bevel: 0.05 });
    for (const x of [-4.2, 0, 4.2]) for (const z of [-2.5, 2.5]) K.block(0.36, 4.2, 0.36, C.woodDark, { x, z, y: 0.3, kind: KIND.wood, bevel: 0.03 });
    K.wall(8.8, 4.2, 0.3, C.timberRed, { y: 0.3, z: -2.5, kind: KIND.wood });
    for (const z of [-2.5, 2.5]) K.block(9, 0.34, 0.4, C.woodDark, { y: 4.4, z, kind: KIND.wood, bevel: 0.03 });
    p.at(0, 4.7, 0, 0, () => K.roof(9.4, 3.1, 1.9, { color: C.roofs[0], wall: C.timberRed, seed: 8 }));
    K.block(6.6, 0.9, 1.3, C.wood, { y: 0.3, z: 0.9, kind: KIND.wood, bevel: 0.04 });
    p.at(-0.6, 1.62, 0.55, { rz: Math.PI / 2 }, () => K.turned([[0, -2.6], [0.4, -2.6], [0.4, 2.6], [0, 2.6]], C.bark, { seg: 13, kind: CRAFT.mache, crease: 0.4 }));
    for (const s of [-1, 1]) p.ink(C.woodLight, { kind: KIND.wood }).at(-0.6 + s * 2.61, 1.62, 0.55, { ry: (s * Math.PI) / 2 }, (q) => q.disc(0.36, 14, { up: false }));
    p.at(0, 0, 2.72, 0, () => K.banner('SAWMILL', { w: 4.4, h: 0.86, y: 3.4, bg: '#2e4a63', legs: false }));
    K.shine(0, 3, 3.4, { r: 9, power: 1 });
    K.slab(9.4, 6, 0.95);
    K.person({ x: 2.8, y: 0.3, z: 2, ry: 0.3, s: 1.1, hue: 3, hat: '#e0a030' });
  });
  for (const [x, z] of [[-17.4, -9.4], [16.9, -9.4], [-32.6, -9.2], [35, -9.4]]) K.lamp(x, z, 3.8, 1);

  // the village, the woods and the hills
  K.street([-19, -21], [-1, -21], { seed: 14, detail: 1 });
  K.street([4, -21.4], [21, -21.4], { seed: 17, detail: 1 });
  K.forest([-45, 45, -31, -25.5], 40, { s: [1.1, 1.9], lod: 1, seed: 3 });
  K.forest([-45, -23, -24.5, -15.5], 20, { s: [0.9, 1.6], seed: 6, lod: 1 });
  K.forest([24, 45, -24.5, -18], 15, { s: [0.9, 1.6], seed: 8, lod: 1 });
  for (const [x, z, rx, rz, h] of [[-31, -37, 16, 8, 9], [-6, -39, 17, 8, 11], [20, -38, 15, 8, 8], [40, -36, 12, 8, 12]]) K.layers(x, z, { rx, rz, h, n: Math.round(h * 1.2), seed: h });
  // the front edge is close to the lens: only small things there
  for (const [x, z, s] of [[-27, 7.7, 0.34], [-13.4, 7.6, 0.28], [12.6, 7.7, 0.3], [25, 7.6, 0.36], [33, 7.7, 0.28]]) K.brush(x, z, s);
  S.sky({ r: 92, h: 50, y: -7, arc: 3.4 });
  S.hang([[-27, 15, -28, 1.3], [-12, 17.4, -30, 1.1, 'white'], [3, 16.4, -28, 1.3], [17, 17.6, -30, 1.1, 'white'], [31, 16.4, -28, 1.6, 'moon']], { top: 40 });
}

/** The blade in the sawmill, which never stops. */
function sawBlade(S) {
  const blade = S.solid((p, K) => {
    const teeth = [];
    for (let k = 0; k < 28; k++) for (const [d, r] of [[0, 1.5], [0.55, 1.28]]) {
      const a = ((k + d) / 28) * Math.PI * 2;
      teeth.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    K.upright(teeth, 0, 0.07, '#c9ced2', { kind: KIND.metal, gloss: 0.8, edge: '#8d9296' });
    p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).at(0, 0, 0.045, 0, (q) => q.disc(0.3, 16, { up: false }));
  }, { at: [30.1, 1.95, -12.2] });
  S.updaters.push((dt) => (blade.rotation.z -= dt * 9));
}

/**
 * Tow Truck Tug: one player drives the tow truck, everyone else is hitched to the car stuck
 * in the gravel. Alternate LEFT and RIGHT to heave; the truck has a WINCH that charges up for a
 * big pull. Drag the rope flag over your line to win the round. Everyone gets a turn in the
 * truck (up to three rounds); the truck scores big when it wins.
 */
class TowTug {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    this.duel = n === 2;
    // Solo drivers: whoever is behind on the board gets the truck first
    const order = [...ctx.players].sort((a, b) => (a.trophies ?? 0) - (b.trophies ?? 0) || (a.coins ?? 0) - (b.coins ?? 0) || Math.random() - 0.5);
    this.rounds = this.duel ? [order[0], order[1], order[0]] : order.slice(0, Math.min(n, 3));
    this.players = ctx.players.map((p) => ({ p, points: 0, taps: 0, rate: 0, pend: 0, charge: 0, winchT: 0, winches: 0, roundsWon: 0 }));
    this.round = -1;
    this.x = 0;
    this.v = 0;
    this.phase = 'intro';
    this.stats = { soloWins: 0, teamWins: 0, draws: 0, flips: 0, winches: 0, margins: [] };
    const { scene, camera, stage } = makeSet({
      sim: ctx.sim,
      box: [-46, 46, -40, 9],
      sun: { size: 25, elev: 44, target: [0, 1, -5] },
      pool: [0, -4, 50, 36],
      lens: { near: [0.35, 1.2], far: [0.34, 0.9] },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    this.rig = new THREE.Group();
    scene.add(this.rig);
    if (!ctx.sim) this.buildWorld();
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 260 });
    this.shake = makeShake();
    this.span = { min: -12, max: 9 };
    this.frameCamera(0);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  buildWorld() {
    const { scene, stage } = this;
    const { C } = stage;
    buildYard(stage, this.T.win);
    stage.finish();
    sawBlade(stage);
    // the two lines you have to drag the rope flag over
    // (recoloured each round: the truck side wears the driver's colour)
    this.sides = {};
    for (const [x, col, label] of [
      [-this.T.win, CREW_COLOR, 'CREW'],
      [this.T.win, palette.flag.red, 'TRUCK'],
    ]) {
      const line = stage.solid((p) => p.ink('#ffffff').box(0.5, 0.05, 12.7), { at: [x, 0, 0], material: stage.tint(col) });
      const sign = stage.sign(label, { w: 2.6, h: 0.8, bg: col, fg: '#fff', frame: C.woodDark });
      sign.position.set(x, 0.72, 6.75);
      sign.rotation.x = -0.12;
      scene.add(sign);
      this.sides[label] = { line, sign };
    }
    this.truck = buildTruck(stage);

    // the rope between the truck's hook and the stuck car: a tube of two twisted colours, bent anew every frame
    const [n, m] = [40, 8];
    const geo = new THREE.BufferGeometry();
    const at = new Float32Array((n + 1) * (m + 1) * 3);
    const color = new Float32Array(at.length);
    const [pale, dark] = [new THREE.Color('#f0d9a0'), new THREE.Color('#b8843c')];
    const faces = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      (((i * 0.9 + j) % 4) + 4) % 4 < 2.6 ? pale.toArray(color, (i * (m + 1) + j) * 3) : dark.toArray(color, (i * (m + 1) + j) * 3);
      if (i < n && j < m) {
        const a = i * (m + 1) + j;
        faces.push(a, a + 1, a + m + 2, a, a + m + 2, a + m + 1);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(at.length), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setIndex(faces);
    this.rope = new THREE.Mesh(geo, stage.surface({ vertexColors: true, side: THREE.DoubleSide }, { aux: false }));
    this.rope.castShadow = true;
    this.rope.frustumCulled = false;
    this.rope.userData.size = [n, m];
    scene.add(this.rope);
    // and the flag tied to the middle of it
    this.flag = new THREE.Group();
    this.flag.add(stage.solid((p, K) => p.at(0.05, 0.62, 0, 0, () => K.paperFlag(1.15, 0.78, C.gold, { tail: true })), { parent: null }));
    this.flag.add(stage.solid((p, K) => {
      K.rod([0, -0.42, 0], [0, 0.72, 0], 0.045, C.woodLight, { seg: 8, kind: KIND.wood });
      K.orb(0, 0.76, 0, 0.09, C.brand, { seg: 10, gloss: 0.5 });
      K.orb(0, -0.3, 0, 0.17, C.brand, { seg: 12, gloss: 0.3, sy: 0.8 });
    }, { parent: null }));
    scene.add(this.flag);
  }

  /** The rope from a to b (in the plane of the tug), sagging or as tight as a string. */
  bendRope(a, b, sag, shiver, t) {
    const [n, m] = this.rope.userData.size;
    const { position, normal } = this.rope.geometry.attributes;
    const line = (u) => [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * sag + Math.sin(u * Math.PI * 3) * Math.sin(t * 60) * shiver];
    for (let i = 0; i <= n; i++) {
      const [x, y] = line(i / n);
      const [x1, y1] = line(Math.min(1, (i + 0.5) / n));
      const [x0, y0] = line(Math.max(0, (i - 0.5) / n));
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const [ux, uy] = [-(y1 - y0) / l, (x1 - x0) / l]; // straight up from the rope
      for (let j = 0; j <= m; j++) {
        const q = (j / m) * Math.PI * 2;
        const [c, s] = [Math.cos(q), Math.sin(q)];
        const k = i * (m + 1) + j;
        normal.setXYZ(k, ux * c, uy * c, s);
        position.setXYZ(k, x + ux * c * 0.085, y + uy * c * 0.085, s * 0.085);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }

  /** Build the vehicles for this round: the truck on the right, the crew chain on the left. */
  setupRound() {
    for (const o of [...this.rig.children]) this.rig.remove(o);
    const solo = this.rounds[this.round];
    this.solo = this.players.find((x) => x.p === solo);
    this.team = this.players.filter((x) => x !== this.solo);
    this.x = 0;
    this.v = 0;
    for (const pl of this.players) {
      pl.charge = this.duel || pl === this.solo ? 0.3 : 0;
      pl.winchT = 0;
      pl.rate = 0;
    }
    if (this.ctx.sim) return;
    const { truck } = this;
    truck.userData.paint.color.set(solo.color);
    truck.position.set(6.2, 0, 0);
    this.rig.add(truck);
    const tag = makeLabel(solo.name, solo.car?.primary || solo.color, 1.3);
    tag.position.set(6.2, 3.5, 0);
    this.rig.add(tag);
    // Hitched nose-to-tail behind the stuck car; a big crew pulls in a staggered double file
    const stagger = this.team.length >= 3;
    let rear = -2.7;
    this.chain = this.team.map((pl, i) => {
      const car = createCar(pl.p, { label: true, labelScale: 1.15 });
      car.rotation.y = -Math.PI / 2; // facing away, pulling left
      const len = carLength(car);
      const x = rear - 0.5 - len / 2;
      car.position.set(x, 0, stagger ? (i % 2 ? -1.15 : 1.15) : 0);
      rear = stagger ? x - len * 0.12 : x - len / 2;
      this.rig.add(car);
      return car;
    });
    this.span = { min: Math.min(-4, ...this.chain.map((c) => c.position.x - carLength(c) / 2)), max: 9 };
    this.paintSides();
    // the stuck car (a sorry-looking grey one) sits at the front of the chain
    const stuck = createCar({ id: 'stuck', name: '', color: '#8e8a86', car: { primary: '#8e8a86', accent: '#5a5652', type: 'estate', number: 0, tyre: 'hard', helmet: '#8e8a86', livery: 'plain' } }, { label: false });
    stuck.position.set(-0.6, 0, 0);
    stuck.rotation.y = Math.PI / 2;
    stuck.rotation.z = 0.06;
    this.rig.add(stuck);
    this.stuck = stuck;
  }

  /** Fit the whole rig (truck to the last crew car) across the screen, drifting a little with the rope. */
  frameCamera(x, o = { x: 0, y: 0, z: 0 }) {
    const { min, max } = this.span;
    const cx = (min + max) / 2 + x * 0.3;
    const half = (max - min) / 2 + 2.5;
    const back = (aspect) => Math.max(14, half / (Math.tan((this.camera.fov * Math.PI) / 360) * aspect));
    const d = back(this.camera.aspect || 16 / 9);
    const low = Math.max(0, d - back(16 / 9)) * 0.3; // (a narrow screen: more sky, less table)
    this.camera.position.set(cx + o.x, 3.2 + d * 0.16 + o.y, d + o.z);
    this.camera.lookAt(cx, 1.7 + low, -0.6);
    this.stage.focus.set(cx, 0.8, 0);
  }

  /** Crew side in ivory (or the duelling player's colour), truck side in the driver's colour. */
  paintSides() {
    if (!this.sides) return;
    const truckCol = this.solo.p.color;
    const crewCol = this.duel ? this.team[0].p.color : CREW_COLOR;
    this.sideColors = { crew: crewCol, truck: truckCol };
    const ink = (hex) => {
      const { r, g, b } = new THREE.Color(hex); // (linear: this is how light it looks)
      return 0.21 * r + 0.72 * g + 0.07 * b > 0.36 ? palette.carbon[900] : '#fff';
    };
    for (const [key, col, text] of [
      ['CREW', crewCol, this.duel ? this.team[0].p.name.toUpperCase() : 'CREW'],
      ['TRUCK', truckCol, 'TRUCK'],
    ]) {
      this.sides[key].line.material.color.set(col);
      this.sides[key].sign.userData.draw(text, { bg: col, fg: ink(col) });
    }
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl) {
    const solo = pl === this.solo;
    const hasWinch = this.duel || solo;
    let text = '';
    if (this.phase === 'intro') text = solo ? 'You’re in the tow truck! Pull them out!' : `${this.solo ? esc(this.solo.p.name) : ''} has the truck. Team up and pull!`;
    else if (this.phase === 'pull') text = hasWinch ? (pl.charge >= 1 ? 'WINCH READY!' : 'Heave! Left, right, left…') : 'Heave! Left, right, left…';
    else if (this.phase === 'result') text = pl.lastText || '';
    return {
      screen: 'mg',
      controls: 'tug',
      name: 'Tow Truck Tug',
      role: solo ? 'solo' : 'team',
      winch: hasWinch,
      charge: Math.round(Math.min(1, pl.charge) * 10) / 10,
      winching: pl.winchT > 0,
      text,
      rev: `${this.round}-${solo ? 's' : 't'}`,
    };
  }

  view(p) {
    return this.phoneView(this.players.find((x) => x.p === p));
  }

  syncAll() {
    for (const pl of this.players) this.ctx.setView(pl.p, this.phoneView(pl));
  }

  input(p, msg) {
    const pl = this.players.find((x) => x.p === p);
    if (!pl || this.phase !== 'pull') return;
    if (msg.t === 'tap') {
      const n = Math.max(0, Math.min(12, Number(msg.n) || 0));
      pl.pend += n;
      pl.taps += n;
    } else if (msg.t === 'winch') {
      if ((this.duel || pl === this.solo) && pl.charge >= 1 && pl.winchT <= 0) {
        pl.charge = 0;
        pl.winchT = this.T.winchTime;
        pl.winches++;
        this.stats.winches++;
        this.ctx.sfx.rev?.();
        this.ctx.sfx.winch();
        this.shake.kick(0.35);
        this.ctx.float(new THREE.Vector3(this.duel && pl !== this.solo ? -4 : 6.2, 3, 0), 'WINCH!', palette.gold[300]);
        this.ctx.setView(p, this.phoneView(pl));
      }
    }
  }

  // ------------------------------------------------------------------ flow

  async play() {
    const { engine, sfx, hud } = this.ctx;
    this.running = true;
    for (this.round = 0; this.round < this.rounds.length; this.round++) {
      this.setupRound();
      this.phase = 'intro';
      this.syncAll();
      this.hud();
      hud.countdown(this.duel ? `ROUND ${this.round + 1}` : `${this.solo.p.name.toUpperCase()} vs ALL`);
      sfx.whoosh();
      await engine.wait(1.6);
      hud.countdown('HEAVE!');
      sfx.gun?.();
      this.phase = 'pull';
      this.pullAt = engine.time;
      this.syncAll();
      this.hum = sfx.engine?.();
      this.beat = 0;
      this.roar = false;
      let lastSync = 0;
      let lastLeader = 0;
      const off = engine.onUpdate((dt) => this.stepPull(dt));
      while (Math.abs(this.x) < this.T.win && engine.time - this.pullAt < this.T.roundTime) {
        await engine.wait(0.05);
        if (engine.time - this.pullAt > 0.7) hud.countdown('');
        const lead = Math.sign(this.x);
        if (lead && lead !== lastLeader) {
          if (lastLeader) {
            this.stats.flips++;
            sfx.gasp();
          }
          lastLeader = lead;
        }
        if (engine.time - lastSync > 0.25) {
          lastSync = engine.time;
          this.syncAll();
        }
        this.hud();
      }
      off();
      this.hum?.stop();
      // Who won the round?
      this.phase = 'result';
      const soloWon = this.x >= this.T.win || (Math.abs(this.x) < this.T.win && this.x > 0.25);
      const teamWon = this.x <= -this.T.win || (Math.abs(this.x) < this.T.win && this.x < -0.25);
      this.stats.margins.push(this.x);
      if (soloWon) {
        this.stats.soloWins++;
        this.solo.points += SOLO_PTS;
        this.solo.roundsWon++;
        hud.countdown(this.duel ? `${this.solo.p.name.toUpperCase()} WINS!` : 'TRUCK WINS!');
        sfx.fanfare();
        this.confetti.burst({ x: 6.2, y: 3, z: 0 }, [this.solo.p.color, palette.gold[400], palette.ivory], 60);
      } else if (teamWon) {
        this.stats.teamWins++;
        for (const pl of this.team) {
          pl.points += this.duel ? SOLO_PTS : TEAM_PTS;
          pl.roundsWon++;
        }
        hud.countdown(this.duel ? `${this.team[0].p.name.toUpperCase()} WINS!` : 'CREW WINS!');
        sfx.fanfare();
        this.confetti.burst({ x: -4, y: 3, z: 0 }, this.team.map((pl) => pl.p.color).concat(palette.gold[400]), 60);
      } else {
        this.stats.draws++;
        hud.countdown('DEAD HEAT!');
        sfx.lose();
      }
      for (const pl of this.players) {
        const mine = pl === this.solo ? soloWon : teamWon;
        if (soloWon || teamWon) this.ctx.feel(pl.p, mine ? `+${this.duel || pl === this.solo ? SOLO_PTS : TEAM_PTS}` : 'Dragged off!', mine ? 'great' : 'bad');
        pl.lastText = soloWon || teamWon ? (mine ? 'You won the round!' : 'Pulled over the line!') : 'Dead heat!';
      }
      // and off they go, over the line and further
      this.haul = soloWon ? this.T.win + HAUL : teamWon ? -this.T.win - HAUL : null;
      if (this.haul != null) {
        this.shake.kick(0.5);
        sfx.whoosh();
      }
      this.syncAll();
      this.hud();
      await engine.wait(1.7);
      this.haul = null;
      hud.countdown('');
    }
    this.running = false;
    this.phase = 'end';
    return rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        // ties go to whoever is behind on the board, like the truck picks
        value: pl.points * 1000 - (pl.p.trophies ?? 0) * 100 - Math.min(99, pl.p.coins ?? 0),
        label: `${pl.points} pts · ${pl.roundsWon} round${pl.roundsWon === 1 ? '' : 's'} won${this.players.some((o) => o !== pl && o.points === pl.points) ? ' · tie → underdog' : ''}`,
      })),
      true,
    );
  }

  stepPull(dt) {
    const T = this.T;
    // heave rate per player, smoothed over about half a second
    const decay = Math.exp(-dt / 0.5);
    for (const pl of this.players) {
      pl.rate = pl.rate * decay + pl.pend / 0.5;
      pl.pend = 0;
      if (this.duel || pl === this.solo) {
        if (pl.winchT > 0) pl.winchT = Math.max(0, pl.winchT - dt);
        else if (pl.charge < 1) {
          pl.charge = Math.min(1, pl.charge + dt / T.winchCharge);
          if (pl.charge >= 1) this.ctx.feel(pl.p, 'Winch ready!', 'good');
        }
      }
    }
    // The truck's engine does part of the work, so the driver's taps matter a bit less
    const force = (pl, solo) => (solo && !this.duel ? T.engine * Math.min(1, pl.rate / 2) + pl.rate * T.soloK : pl.rate) * (pl.winchT > 0 ? T.winchMul : 1);
    const fSolo = force(this.solo, true);
    const m = this.team.length;
    const fTeam = this.duel ? force(this.team[0], false) : (this.team.reduce((a, pl) => a + pl.rate, 0) / m) * (1 + T.teamExtra * (m - 1));
    const target = (fSolo - fTeam) * T.gain;
    this.v += (target - this.v) * Math.min(1, dt * 3);
    this.x += this.v * dt;
    this.effort = { solo: fSolo, team: fTeam };
    // the sound of it: an engine that labours, and everybody heaving in time, faster the harder they pull
    const { sfx } = this.ctx;
    const pull = Math.min(1, (fSolo + fTeam) / 26);
    this.hum?.rev(this.solo.winchT > 0 ? 1 : pull * 0.7);
    if ((this.beat += dt * (1.1 + pull * 1.7)) > 1) {
      this.beat -= 1;
      sfx.tok(7 - pull * 3);
    }
    // the crowd sees it coming
    if (!this.roar && Math.abs(this.x) > T.win * 0.72) {
      this.roar = true;
      sfx.crowdCheer();
    }
  }

  hud() {
    const W = this.T.win;
    const pct = ((Math.max(-W, Math.min(W, this.x)) + W) / (2 * W)) * 100;
    const left = this.phase === 'pull' ? Math.max(0, this.T.roundTime - (this.ctx.engine.time - this.pullAt)) : null;
    const soloName = this.solo ? esc(this.solo.p.name) : '';
    const teamName = this.duel ? esc(this.team?.[0]?.p.name || '') : 'CREW';
    this.ctx.hud.mg(`
      <div class="mg-big"><small>ROUND ${this.round + 1} OF ${this.rounds.length}${left != null ? ` · ${Math.ceil(left)}s` : ''}</small>${teamName} <span class="tug-vs">vs</span> ${soloName}</div>
      <div class="tug-meter" style="--crew:${this.sideColors?.crew || CREW_COLOR};--truck:${this.sideColors?.truck || this.solo?.p.color || palette.flag.red}"><i style="left:${pct.toFixed(1)}%"></i></div>
      <div class="mg-scores">${[...this.players]
        .sort((a, b) => b.points - a.points)
        .map((pl) => `<div class="mg-score" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}${pl === this.solo ? ' 🚚' : ''}</span><b>${pl.points}</b></div>`)
        .join('')}</div>`);
  }

  animate(dt, t) {
    if (this.haul != null) this.x += (this.haul - this.x) * (1 - Math.exp(-dt * 5));
    const x = this.x;
    this.rig.position.x = x;
    this.frameCamera(x, this.shake.offset(dt));
    if (this.chain) {
      const strain = this.phase === 'pull' ? 1 : 0;
      this.chain.forEach((c, i) => {
        c.userData.tick?.(dt, t);
        if (c.userData.state) c.userData.state.moving = strain * Math.min(1, (this.team[i]?.rate || 0) / 6);
        c.rotation.z = Math.sin(t * 18 + i) * 0.02 * strain;
        if (strain && Math.random() < dt * (this.team[i]?.rate || 0) * 2) this.fx.emit({ pos: { x: c.position.x + x - 1, y: 0.2, z: 0 }, vel: { x: -2, y: 1.5, z: 0 }, spread: 1, color: '#d9c4a2', size: 0.5, grow: 1.5, life: 0.6 });
      });
    }
    if (this.truck) {
      const wt = this.solo?.winchT > 0;
      const { drum, wheels, beacon } = this.truck.userData;
      drum.rotation.z += dt * (wt ? 14 : 3) * (this.phase === 'pull' ? 1 : 0);
      for (const w of wheels) w.rotation.z = -x / 0.55 - (this.phase === 'pull' ? Math.sin(t * 9) * 0.05 : 0);
      if (wt !== beacon.on || wt) beacon.userData.set((beacon.on = wt) ? Math.floor(t * 9) % 2 === 0 : false);
      if (wt && Math.random() < dt * 26) this.fx.emit({ pos: { x: this.truck.position.x + x - 0.3, y: 1.7, z: 0.4 }, vel: { x: -1, y: 3, z: 0.6 }, spread: 1.4, color: palette.gold[400], size: 0.34, grow: 0.7, life: 0.6, gravity: 8, additive: true });
      if (this.phase === 'pull' && Math.random() < dt * (wt ? 40 : 8)) this.fx.emit({ pos: { x: this.truck.position.x + x - 1.2, y: 3.2, z: -0.6 }, vel: { x: -0.5, y: 2, z: 0 }, spread: 0.4, color: wt ? '#2c2a2e' : '#8a8790', size: 0.5, grow: 2.5, life: 1 });
      this.truck.rotation.z = Math.sin(t * 25) * 0.008 * (this.phase === 'pull' ? 1 : 0);
    }
    if (this.rope && this.truck && this.stuck) {
      const a = new THREE.Vector3(this.truck.position.x + x - 2.2, 1.6, 0);
      const b = new THREE.Vector3(this.stuck.position.x + x + 1.4, 0.5, 0);
      const pull = this.phase === 'pull';
      this.sag = (this.sag ?? 0.6) + ((pull ? 0.04 : 0.55) - (this.sag ?? 0.6)) * Math.min(1, dt * 9);
      this.bendRope(a, b, this.sag, pull ? 0.02 + Math.min(0.05, Math.abs(this.v) * 0.03) : 0, t);
      const mx = (a.x + b.x) / 2;
      this.flag.position.set(mx, (a.y + b.y) / 2 - this.sag + 0.3, 0);
      this.flag.children[0].rotation.y = Math.sin(t * 8) * 0.3;
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return { scores: Object.fromEntries(this.players.map((pl) => [pl.p.id, pl.points + (pl === this.solo ? Math.max(0, this.x) : Math.max(0, -this.x)) * 0.05])), out: [] };
  }

  labExtra() {
    return { ...this.stats, duel: this.duel };
  }

  dispose() {
    this.offAnim?.();
    this.hum?.stop();
  }
}

/** The tow truck, a big wooden toy: cab, bed, a boom with a winch. userData.paint is the driver's colour. */
function buildTruck(stage) {
  const { C } = stage;
  const truck = new THREE.Group();
  const paint = stage.tint('#ffffff');
  const wood = { kind: KIND.wood, gloss: 0.35 };
  stage.solid((p, K) => {
    const o = { gloss: 0.65 };
    K.block(2, 1.72, 2.1, '#ffffff', { x: 1.15, y: 0.82, bevel: 0.16, ...o });
    K.block(1.25, 0.86, 1.86, '#ffffff', { x: 2.35, y: 0.82, bevel: 0.2, ...o }); // the nose
    for (const s of [-1, 1]) {
      p.at(1.7, 0.56, s * 1.06, { rx: s > 0 ? 0 : Math.PI }, () => K.upright(Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI) * 0.82, Math.sin((i / 12) * Math.PI) * 0.82 * s]).sort((a, b) => (s > 0 ? 0 : b[0] - a[0]) || 0), 0, 0.12, '#ffffff', o));
      K.block(3.1, 0.34, 0.12, '#ffffff', { x: -1.5, y: 1.12, z: s * 1.08, bevel: 0.03, ...o });
    }
    K.turned([[0.4, -0.46], [0.46, -0.44], [0.46, -0.38], [0.2, -0.36]], '#ffffff', { ...o, seg: 6 });
  }, { parent: truck, material: paint });
  stage.solid((p, K) => {
    K.block(5.5, 0.36, 1.7, C.wood, { x: -0.1, y: 0.55, bevel: 0.05, ...wood });
    K.block(3.3, 0.16, 2.2, '#c99c64', { x: -1.5, y: 0.98, bevel: 0.03, ...wood });
    for (let k = 1; k < 8; k++) p.ink('#8a5e3a').box(0.03, 0.012, 2.1, { x: -3.1 + k * 0.41, y: 1.137 });
    // windows with cream frames, lamps, a bumper
    const glass = { gloss: 0.9 };
    p.ink('#33485c', glass).box(0.06, 0.66, 1.66, { x: 2.13, y: 1.72, bevel: 0.02 });
    p.ink('#5f7f98', glass).box(0.065, 0.2, 1.66, { x: 2.13, y: 2.1 });
    for (const s of [-1, 1]) {
      p.ink('#33485c', glass).box(1.05, 0.62, 0.06, { x: 1.25, y: 1.74, z: s * 1.04 });
      p.ink(CARD, { gloss: 0.4 }).box(1.2, 0.07, 0.1, { x: 1.25, y: 1.68, z: s * 1.04 });
      p.at(2.98, 1.26, s * 0.62, { rz: -Math.PI / 2 }, () => {
        K.turned([[0.23, -0.04], [0.25, 0.06], [0.2, 0.09]], BRASS, { seg: 16, kind: KIND.metal, gloss: 0.75 });
        K.turned([[0.2, 0.04], [0.15, 0.11], [0, 0.14]], '#fff0c4', { seg: 16, glow: 0.7 });
      });
      K.orb(-3.12, 1.16, s * 0.9, 0.1, '#ff5a44', { glow: 0.5, seg: 9 });
    }
    for (let k = 0; k < 5; k++) p.ink(CARD, { gloss: 0.4 }).box(0.05, 0.07, 0.8, { x: 2.985, y: 0.96 + k * 0.13 });
    K.block(0.24, 0.26, 2.2, CARD, { x: 3.05, y: 0.52, bevel: 0.05, gloss: 0.5 });
    K.snowOn(1.6, 1.8, 0.1, { x: 1.05, y: 2.54 });
    // the boom, its stays, and the cradle for the winch
    for (const s of [-1, 1]) {
      K.rod([-0.55, 1.1, s * 0.52], [-3.0, 2.55, s * 0.12], 0.1, '#e6a92e', { seg: 9, gloss: 0.5 });
      K.rod([-1.9, 1.1, s * 0.52], [-2.1, 2.05, s * 0.24], 0.07, '#e6a92e', { seg: 8, gloss: 0.5 });
      K.block(0.5, 0.75, 0.14, C.woodDark, { x: -0.3, y: 1.1, z: s * 0.56, bevel: 0.03, ...wood });
    }
    p.at(-3.02, 2.56, 0, { rx: Math.PI / 2 }, () => K.turned([[0, -0.2], [0.2, -0.2], [0.13, 0], [0.2, 0.2], [0, 0.2]], BRASS, { seg: 16, kind: KIND.metal, gloss: 0.75, crease: 0.5 }));
    p.ink('#e2c07c').tube([[-0.45, 1.8, 0], [-1.6, 2.4, 0], [-2.96, 2.78, 0]], 0.05, 6);
    p.ink('#e2c07c').tube([[-3.2, 2.6, 0], [-3.22, 2.1, 0], [-2.7, 1.7, 0], [-2.2, 1.6, 0]], 0.05, 6);
    K.orb(-2.2, 1.6, 0, 0.17, BRASS, { kind: KIND.metal, gloss: 0.8, seg: 12 });
    // the exhaust
    K.rod([0.02, 0.9, -0.86], [0.02, 3.1, -0.86], 0.1, '#b9bcc0', { seg: 10, kind: KIND.metal, gloss: 0.8 });
    K.orb(0.02, 3.1, -0.86, 0.14, '#4a4442', { sy: 0.5, seg: 10 });
  }, { parent: truck });
  const drum = stage.solid((p, K) => p.at(0, 0, 0, { rx: Math.PI / 2 }, () => {
    for (const s of [-1, 1]) K.turned([[0, s * 0.42 - 0.05], [0.46, s * 0.42 - 0.05], [0.46, s * 0.42 + 0.05], [0, s * 0.42 + 0.05]], C.brand, { seg: 20, gloss: 0.6 });
    for (let k = 0; k < 7; k++) K.turned([[0.24, -0.36 + k * 0.1], [0.31, -0.33 + k * 0.1], [0.31, -0.29 + k * 0.1], [0.24, -0.26 + k * 0.1]], k % 2 ? '#e2c07c' : '#c99f55', { seg: 14 });
    for (const a of [0, Math.PI / 2]) for (const s of [-1, 1]) p.at(0, s * 0.48, 0, a, () => p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).box(0.72, 0.03, 0.09, { y: -0.015 }));
  }), { parent: truck, at: [-0.3, 1.62, 0] });
  const wheel = stage.stamp((p, K) => p.at(0, 0, 0, { rx: Math.PI / 2 }, () => {
    K.turned([[0.3, -0.2], [0.52, -0.2], [0.56, -0.12], [0.56, 0.12], [0.52, 0.2], [0.3, 0.2]], '#332d2f', { seg: 26, gloss: 0.25, crease: 0.9 });
    for (const s of [-1, 1]) p.at(0, 0, 0, { rx: s > 0 ? 0 : Math.PI }, () => {
      K.turned([[0.36, 0.17], [0.34, 0.21], [0.12, 0.23], [0.12, 0.27], [0, 0.28]], C.woodLight, { seg: 22, ...wood, crease: 0.7 });
      for (let k = 0; k < 5; k++) p.at(Math.cos(k * 1.257) * 0.22, 0.225, Math.sin(k * 1.257) * 0.22, 0, () => p.ink(C.brand).disc(0.045, 8, { y: 0.006 }));
    });
  }));
  const wheels = [[1.7, 1.02], [1.7, -1.02], [-1.75, 1.02], [-1.75, -1.02]].map(([x, z]) => {
    const w = new THREE.Mesh(wheel, stage.material);
    w.position.set(x, 0.56, z);
    w.castShadow = w.receiveShadow = true;
    truck.add(w);
    return w;
  });
  const beacon = stage.lamp((p, K) => {
    for (const z of [-0.5, 0, 0.5]) K.turned([[0.13, 0], [0.13, 0.16], [0.08, 0.25], [0, 0.27]].map(([r, y]) => [r, y]), '#ffffff', { seg: 12, gloss: 0.7 }) && z;
  }, '#ffb12e', { off: '#a8681e', parent: truck, at: [1.05, 2.6, 0], bright: 1.4 });
  Object.assign(truck.userData, { drum, wheels, beacon, paint });
  return truck;
}

/** Bot: heaves at a skill-dependent rate, tires a little, and fires the winch when it's ready. */
function bot(game, p, skill, rng) {
  let acc = 0;
  let winchAt = null;
  const base = 4.6 + skill * 3.4;
  return {
    step(dt, t, view, send) {
      if (game.phase !== 'pull') {
        acc = 0;
        winchAt = null;
        return;
      }
      const into = t - game.pullAt;
      const tired = Math.max(0.7, 1 - into * 0.02 * (1 - skill));
      const rate = base * tired * (0.85 + rng() * 0.3);
      acc += rate * dt;
      if (acc >= 1) {
        const n = Math.floor(acc);
        acc -= n;
        send({ t: 'tap', n });
      }
      const pl = game.players.find((x) => x.p === p);
      const winchy = game.duel || pl === game.solo;
      if (winchy && pl.charge >= 1) {
        if (winchAt == null) winchAt = t + 0.2 + (1 - skill) * 1.2 + rng() * 0.4;
        if (t >= winchAt) {
          winchAt = null;
          send({ t: 'winch' });
        }
      }
    },
  };
}

export default {
  id: 'tow-tug',
  name: 'Tow Truck Tug',
  ownStart: false,
  howTo:
    'One driver in the tow truck, everyone else hitched to the car stuck in the gravel. Tap LEFT and RIGHT in turn to heave. The truck has a WINCH that charges up for a huge pull, so use it well! Drag the rope flag over your line to win the round. The truck wins big; the crew shares smaller points. Tied on points? Whoever is behind on the board takes it.',
  controlsText: 'Alternate LEFT and RIGHT to heave · WINCH when it’s charged',
  create: (ctx) => new TowTug(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra && !r.extra.duel);
    const sw = ok.reduce((a, r) => a + r.extra.soloWins, 0);
    const tw = ok.reduce((a, r) => a + r.extra.teamWins, 0);
    const all = ok.reduce((a, r) => a + r.extra.soloWins + r.extra.teamWins + r.extra.draws, 0);
    return [
      // 1-vs-rest should be a real contest
      { name: 'truck win rate', value: sw + tw ? sw / (sw + tw) : null, lo: 0.35, hi: 0.55, softLo: 0.15, softHi: 0.75, weight: 2 },
      { name: 'dead heats', value: all ? ok.reduce((a, r) => a + r.extra.draws, 0) / all : null, lo: 0, hi: 0.1, softHi: 0.3, weight: 0.5 },
      { name: 'swings/round', value: records.filter((r) => r.extra).length ? records.filter((r) => r.extra).reduce((a, r) => a + r.extra.flips / Math.max(1, r.extra.margins.length), 0) / records.filter((r) => r.extra).length : null, lo: 0.3, hi: 2, softLo: 0, softHi: 4, weight: 0.5 },
    ];
  },
  labGoals: { duration: [25, 55] },
};
