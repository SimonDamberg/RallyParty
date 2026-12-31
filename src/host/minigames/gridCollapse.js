import * as THREE from 'three';
import { createBodies, bodyInput, makeParticles, makePops, makeShake, phoneLine, stepBodies, rankBy } from './common.js';
import { clamp } from '../engine.js';
import { esc } from '../hud.js';
import { makeLabel } from '../world/car.js';
import { noise } from '../world/nye/util.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { num } from '../../shared/svenska.js';

const N = 7;
const SIZE = 2.6;
const HALF = (N * SIZE) / 2;
const DURATION = 50;
const WARN_TIME = 1.1;
const GRAVITY = 24;
const LAVA = -5;
const TUNING = {
  spitCd: 2.3, // s between two rocks from the same driver
  spitFly: 1.05, // s a rock is in the air
  spitWarn: 0.55, // s until a slot that was hit drops
  blast: 2.1, // m
  kick: 9, // m/s, right next to it
};
const MOUTHS = [new THREE.Vector3(-14.2, 0.6, -11.4), new THREE.Vector3(14.8, -0.8, -12)]; // of the volcanoes
const TONES = ['#625f68', '#7a7680']; // the painted tops, in turns
const HEAT = ['#ffd23a', '#f0502a'].map((c) => new THREE.Color(c)); // a slot about to go: yellow, then red

/** A wooden crate with a lava pit in it: papier-mâché crags, two volcanoes, and people watching from the rim. */
function buildPit(S) {
  const { pen: p, kit: K, C } = S;
  const [X, Z0, Z1, FLOOR] = [18.6, -15.4, 12.6, LAVA - 1.1];
  S.table(FLOOR - 0.6);
  const wood = { kind: KIND.wood, gloss: 0.25, bevel: 0.1 };
  const wall = (w, d, x, z) => {
    K.block(w, 6.1, d, C.frameWood, { x, z, y: FLOOR - 0.6, ...wood });
    K.block(w + 0.3, 0.42, d + 0.3, C.wood, { x, z, y: 0.02, ...wood });
  };
  wall(X * 2 + 3, 1.5, 0, Z0 - 0.75);
  wall(X * 2 + 3, 1.5, 0, Z1 + 0.75);
  for (const s of [-1, 1]) wall(1.5, Z1 - Z0, s * (X + 0.75), (Z0 + Z1) / 2);
  // lined with planks
  for (let k = 0; k < 5; k++) {
    const y = FLOOR + 0.1 + k * 1.18;
    const o = (i) => ({ ...wood, y, bevel: 0.05, foot: 0.85, kind: KIND.wood, gloss: 0.1, z: i });
    const c = [C.wood, C.woodLight, '#cfa06c'];
    K.block(X * 2, 1.12, 0.14, c[k % 3], o(Z0 + 0.07));
    for (const s of [-1, 1]) K.block(0.14, 1.12, Z1 - Z0, c[(k + 1 + (s > 0 ? 1 : 0)) % 3], { ...o((Z0 + Z1) / 2), x: s * (X - 0.07) });
  }
  // the bottom: red paper under everything
  p.ink('#a8281a', { glow: 0.3 }).quad([-X, FLOOR, Z1], [X, FLOOR, Z1], [X, FLOOR, Z0], [-X, FLOOR, Z0]);

  const tones = ['#6d5752', '#7d655c', '#5c4a49'];
  K.volcano(-14.2, -11.4, { y: FLOOR, r: 4.6, h: 6.4, seed: 1 });
  K.volcano(14.8, -12, { y: FLOOR, r: 3.4, h: 5, seed: 4 });
  [[-15.8, -4.4, 2.1], [-13.2, 1.6, 1.5], [-16.4, 5.4, 2.4], [-12.9, 9.4, 1.7], [15.6, -5.6, 2.2], [13.4, 0.4, 1.6], [16.6, 4.2, 2.5], [13.2, 9, 1.8], [-6.5, -13.4, 1.7], [1.4, -13.8, 1.3], [7.4, -13, 1.9], [-17, 11, 1.6], [17, 10.8, 1.5]].forEach(([x, z, r], i) => {
    K.rock(x, z, { y: FLOOR + 0.7, s: r, color: tones[i % 3], seed: i, snow: false, flat: 1.05 });
    K.rock(x + r * 0.9, z + r * 0.5, { y: FLOOR + 0.6, s: r * 0.45, color: tones[(i + 1) % 3], seed: i + 20, snow: false, flat: 0.9 });
  });
  // a marshal's flag on a crag, spectators and lamps on the rim
  K.flag(7.4, -13, { y: FLOOR + 2.5, h: 3, color: C.gold });
  K.flag(-15.8, -4.4, { y: FLOOR + 2.7, h: 2.6, color: C.brand });
  for (const [x, n] of [[-9.5, 9], [-3, 8], [4, 9], [10.5, 8]]) K.crowd(x, Z0 - 0.75, { n, spread: 0.7, y: 0.44, fz: 1, wave: 0.4, s: 1.1, seed: 1 });
  for (let k = 0; k < 13; k++) for (const s of [-1, 1]) if ((k * 7 + (s > 0 ? 3 : 0)) % 4) K.person({ x: s * (X + 0.75 + ((k * 13) % 5) * 0.09), y: 0.44, z: Z0 + 2.5 + k * 1.75, ry: (-s * Math.PI) / 2 + Math.sin(k * 9) * 0.3, s: 1.1, hue: k * 11 + (s > 0 ? 5 : 0), wave: k % 3 === 0 });
  const posts = [[-X - 0.75, Z0 - 0.75], [X + 0.75, Z0 - 0.75], [-X - 0.75, 1], [X + 0.75, 1]];
  for (const [x, z] of posts) p.at(x, 0.44, z, 0, () => {
    K.lampPost(0, 0, 0, 2.8);
    K.shine(0, 3, 0, { r: 9, power: 0.8 });
  });
  K.bunting([posts[0][0], 3.1, posts[0][1]], [0, 3.6, Z0 - 0.75], { sag: 0.6, size: 0.75 });
  K.bunting([0, 3.6, Z0 - 0.75], [posts[1][0], 3.1, posts[1][1]], { sag: 0.6, size: 0.75 });
  K.pole(0, Z0 - 0.75, 3.6, { y: 0.44, bead: C.gold });

  // the table on both sides
  const T = FLOOR - 0.6;
  K.paintPot(-25.4, T, -9, '#e2622a', { s: 1.5 });
  K.paintPot(-29.6, T, -13.6, '#f2b632', { s: 1.5, lid: 'on' });
  K.paintbrush(-26.6, T, -1, 1.35, { color: '#e2622a', len: 12 });
  K.spool(26, T, -10.6, C.brand, { s: 1.6 });
  K.scissors(27.4, T, -2.4, 1.9);
  K.tape(30.6, T, -14, '#f2b632', { s: 2 });
  K.glue(24.6, T, 5, { ry: -0.6, s: 1.1 });
  K.pencil(-24.4, T, 7.4, 1.4, { len: 11, r: 0.42 });
}

/** One row of the lava: a long strip of paper cut into flames. */
const flames = (k) => {
  const L = 2.3 + k * 0.4;
  const pts = [[-21, -1.4], [21, -1.4]];
  for (let i = 150; i >= 0; i--) {
    const x = (i / 150 - 0.5) * 42;
    const u = Math.abs(Math.sin((x / L + k * 0.37) * Math.PI));
    pts.push([x, 0.05 + (1 - u ** 0.75) * (0.7 + 0.8 * noise(x * 0.21 + k * 9, k * 3.1))]);
  }
  return pts;
};

class GridCollapse {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const { scene, camera, stage } = makeSet({
      sim: ctx.sim,
      box: [-20.4, 20.4, -17.2, 14.4],
      sun: { size: 23, elev: 50, intensity: 3.1 },
      pool: [0, -1, 27, 23],
      lens: { near: [0.35, 1.1], far: [0.3, 1.1] },
      look: { hemiIntensity: 0.62 },
      floor: (x, z) => (Math.abs(x) < 18.6 && z > -15.4 && z < 12.6 ? LAVA - 1.1 : 0.4),
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    camera.position.set(0, 21, 18.5);
    camera.lookAt(0, -1, 0.8);
    if (!ctx.sim) buildPit(stage);
    stage.finish();
    const { C } = stage;

    // The lava: rows of paper flames that slide to and fro, as in a toy theatre
    this.rows = [];
    if (!ctx.sim) {
      const colors = [['#c8321f', '#ff9d4a'], ['#f0702a', '#ffd27a'], ['#e04a22', '#ffb35c'], ['#ffac34', '#fff0c0']];
      const strips = colors.map(([color, edge], k) => stage.stamp((p, K) => K.upright(flames(k), 0, 0.07, color, { edge, glow: 0.42, kind: CRAFT.cloth })));
      for (let i = 0; i < 21; i++) {
        const m = new THREE.Mesh(strips[(i * 3) % 4], stage.material);
        m.position.set(0, LAVA - 0.35, -14.4 + i * 1.34);
        m.rotation.x = -0.5;
        m.receiveShadow = true;
        scene.add(m);
        this.rows.push(m);
      }
      const glow = new THREE.PointLight('#ff6a2a', 110, 40);
      glow.position.set(0, -2.8, 0);
      scene.add(glow);
      this.puffs = makeParticles(scene, { max: 200 });
      this.pops = makePops(scene);
      stage.updaters.push((dt, t) => this.ambient(dt, t));
    }

    // Tiles: starting slots painted on blocks of wood. The painted tops change colour, so they are drawn apart.
    const W = SIZE - 0.14;
    this.blocks = stage.many((p, K) => {
      K.block(W, 0.7, W, C.woodLight, { y: -0.35, kind: KIND.wood, bevel: 0.07, foot: 0.75 });
      p.ink(C.brand, { gloss: 0.35, kind: KIND.wood }).box(W + 0.03, 0.24, W + 0.03, { y: -0.02, skip: 'du' });
      K.stripe([-0.84, -0.86], [0.84, -0.86], 0.13, 0.37, CARD);
      for (const s of [-1, 1]) K.stripe([s * 0.78, -0.86], [s * 0.78, -0.28], 0.12, 0.37, CARD);
    }, N * N);
    const i = W / 2 - 0.13;
    this.tops = stage.many((p) => p.ink('#ffffff', { kind: CRAFT.board, gloss: 0.2 }).quad([-i, 0.358, i], [i, 0.358, i], [i, 0.358, -i], [-i, 0.358, -i]), N * N, { shadow: false });
    this.tiles = [];
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const at = new THREE.Object3D();
        at.position.set(-HALF + SIZE / 2 + i * SIZE, -0.35, -HALF + SIZE / 2 + j * SIZE);
        const base = new THREE.Color(TONES[(i + j) % 2]);
        this.tiles.push({ i, j, at, color: base.clone(), base, state: 'solid', t: 0, vy: 0 });
      }
    }
    this.showTiles();

    const spawns = [];
    const ring = [
      [2, 2], [4, 4], [2, 4], [4, 2], [3, 1], [3, 5], [1, 3], [5, 3],
    ];
    for (const [i, j] of ring) spawns.push({ x: -HALF + SIZE / 2 + i * SIZE, z: -HALF + SIZE / 2 + j * SIZE });
    this.bodies = createBodies(ctx, scene, spawns);
    this.time = 0;
    this.dropT = 1.5;
    this.eliminated = []; // { id, time }
    this.rocks = [];
    this.shake = makeShake();
    this.home = camera.position.clone();
    this.line = phoneLine(ctx, (p) => this.view(p));
    this.stats = { hits: 0, rocks: 0 };
    if (!ctx.sim) {
      this.rockGeo = stage.stamp((p, K) => {
        K.rock(0, 0, { y: -0.45, s: 0.85, color: '#5a4744', seed: 3, snow: false, flat: 0.95 });
        for (const [x, y, z, r] of [[0.42, 0.2, 0.5, 0.24], [-0.5, 0.05, 0.42, 0.2], [0.1, 0.5, 0.2, 0.22], [0.3, 0.1, -0.6, 0.24], [-0.4, 0.35, -0.3, 0.2]]) K.orb(x, y, z, r, '#ff8a2e', { glow: 0.8 });
      });
      this.aimGeo = stage.stamp((p, K) => {
        K.hoop(0.98, 1.24, 0, '#ffffff', { glow: 0.45, seg: 40 });
        K.hoop(0, 0.2, 0, '#ffffff', { glow: 0.45, seg: 16 });
        for (let i = 0; i < 4; i++) p.at(0, 0, 0, i * (Math.PI / 2), () => K.stripe([0.66, 0], [1.6, 0], 0.16, 0.004, '#ffffff', { glow: 0.45 }));
      });
      // (ready before the start, out of sight: no shader has to be made when the first one falls)
      const spare = new THREE.Mesh(this.aimGeo, stage.tint('#ffffff'));
      spare.visible = false;
      scene.add(spare);
    }
  }

  // ------------------------------------------------------------------ those who are out play the volcano
  /** Whoever falls in works the volcano from then on: aim with the joystick, and spit rocks at the grid. */
  haunt(b) {
    b.ghost = { x: clamp(b.pos.x, -HALF, HALF) * 0.6, z: clamp(b.pos.z, -HALF, HALF) * 0.6, cd: 1.3 };
    if (!this.ctx.sim) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.aimGeo, this.stage.tint(b.p.color));
      const tag = makeLabel(b.p.name, b.p.color, 0.95);
      tag.position.set(0, 0.2, 2);
      g.add(ring, tag);
      g.userData.ring = ring;
      this.scene.add(g);
      b.ghost.mesh = g;
    }
    this.ctx.setView(b.p, this.view(b.p));
  }

  stepGhost(b, dt, t) {
    const g = b.ghost;
    g.cd = Math.max(0, g.cd - dt);
    g.x = clamp(g.x + b.input.x * 11 * dt, -HALF, HALF);
    g.z = clamp(g.z - b.input.y * 11 * dt, -HALF, HALF);
    if (b.jumpQueued && g.cd <= 0) {
      g.cd = this.T.spitCd;
      this.spit(b, g.x, g.z);
    }
    b.jumpQueued = false;
    if (!g.mesh) return;
    g.mesh.position.set(g.x, 0.12, g.z);
    // full size when it can spit again
    g.mesh.userData.ring.scale.setScalar((1 - 0.5 * (g.cd / this.T.spitCd)) * (1 + Math.sin(t * 6) * 0.04));
    g.mesh.userData.ring.rotation.y = t * 0.8;
  }

  spit(b, x, z) {
    const from = MOUTHS[x > 0 ? 1 : 0];
    const rock = { by: b, x, z, t: 0, from, mesh: null };
    this.stats.rocks++;
    this.ctx.sfx.spit();
    if (!this.ctx.sim) {
      rock.mesh = new THREE.Mesh(this.rockGeo, this.stage.material);
      rock.mesh.castShadow = true;
      rock.mark = new THREE.Mesh(this.aimGeo, b.ghost.mesh.userData.ring.material);
      rock.mark.position.set(x, 0.1, z);
      this.scene.add(rock.mesh, rock.mark);
      this.puffs.emit({ pos: from, vel: { x: 0, y: 5, z: 0 }, spread: 2, color: '#ff8f35', size: 0.9, grow: 1.6, life: 0.7, gravity: 7, count: 10 });
      this.puffs.emit({ pos: from, vel: { x: 0, y: 3, z: 0 }, spread: 1, color: '#f1e6dc', size: 1.2, grow: 2.2, life: 1.2, count: 5 });
    }
    this.rocks.push(rock);
  }

  stepRocks(dt) {
    const { T } = this;
    for (const r of this.rocks) {
      r.t += dt;
      const k = Math.min(1, r.t / T.spitFly);
      if (r.mesh) {
        r.mesh.position.set(THREE.MathUtils.lerp(r.from.x, r.x, k), THREE.MathUtils.lerp(r.from.y, 0.4, k) + Math.sin(k * Math.PI) * 8, THREE.MathUtils.lerp(r.from.z, r.z, k));
        r.mesh.rotation.set(r.t * 5, r.t * 3, 0);
        r.mark.scale.setScalar(1.9 - 0.9 * k);
        if (Math.random() < dt * 40) this.puffs.emit({ pos: r.mesh.position, spread: 0.4, color: Math.random() < 0.5 ? '#ff9d4a' : '#d9cbbd', size: 0.5, grow: 1.5, life: 0.5 });
      }
      if (k === 1) this.land(r);
    }
    this.rocks = this.rocks.filter((r) => !r.landed);
  }

  land(r) {
    const { sfx, feel } = this.ctx;
    const { T } = this;
    r.landed = true;
    if (r.mesh) this.scene.remove(r.mesh, r.mark);
    const tile = this.tileAt(r.x, r.z);
    if (!tile) return this.splash(r.x, r.z, false);
    tile.t = tile.state === 'warn' ? Math.min(tile.t, T.spitWarn * 0.6) : T.spitWarn;
    tile.state = 'warn';
    sfx.thud();
    sfx.crack(1);
    this.shake.kick(0.28);
    this.puffs?.emit({ pos: { x: r.x, y: 0.4, z: r.z }, vel: { x: 0, y: 3.2, z: 0 }, spread: 4, color: '#8a6f66', size: 0.55, life: 0.7, gravity: 9, drag: 1, count: 12 });
    this.puffs?.emit({ pos: { x: r.x, y: 0.5, z: r.z }, vel: { x: 0, y: 2.4, z: 0 }, spread: 3, color: '#ffb347', size: 0.45, life: 0.6, gravity: 7, count: 8, additive: true });
    for (const b of this.bodies) {
      if (!b.alive || b.pos.y < -0.5) continue;
      const [dx, dz] = [b.pos.x - r.x, b.pos.z - r.z];
      const d = Math.hypot(dx, dz);
      if (d > T.blast) continue;
      const f = T.kick * (1 - (d / T.blast) * 0.55);
      b.vel.x += (dx / (d || 1)) * f;
      b.vel.z += (dz / (d || 1)) * f;
      b.vy = Math.max(b.vy, 5);
      b.grounded = false;
      this.stats.hits++;
      sfx.boing();
      feel(b.p, 'Aj!', 'bad');
      feel(r.by.p, 'Fullträff!', 'great');
      this.pops?.pop('DUNS!', { x: b.pos.x, y: 3.2, z: b.pos.z }, r.by.p.color, 1.2);
    }
  }

  showTiles() {
    this.tiles.forEach((t, k) => {
      this.blocks.set(k, t.at);
      this.tops.set(k, t.at, t.color);
    });
    this.blocks.done();
    this.tops.done();
  }

  /** The lava's flames, the sparks over it, smoke from the volcanoes. */
  ambient(dt, t) {
    this.rows.forEach((m, i) => {
      m.position.x = Math.sin(t * (0.55 + (i % 3) * 0.12) + i * 1.9) * 0.9;
      m.position.y = LAVA - 0.35 + Math.sin(t * 1.3 + i * 1.1) * 0.13;
    });
    const at = (x, y, z) => ({ x, y, z });
    if (Math.random() < dt * 8) this.puffs.emit({ pos: at((Math.random() - 0.5) * 32, LAVA + 0.6, (Math.random() - 0.5) * 24 - 1), vel: at(0, 2.2, 0), spread: 0.5, color: ['#ffb347', '#ff7a3a', '#ffd97a'][Math.floor(Math.random() * 3)], size: 0.3, life: 3, drag: 0.1, additive: true });
    if (Math.random() < dt * 2.6) this.puffs.emit({ pos: at(-14.2, 0.5, -11.4), vel: at(0.3, 1.5, 0), spread: 0.3, color: '#f1e6dc', size: 1.1, grow: 2.2, life: 2.6, drag: 0.35 });
    if (Math.random() < dt * 2) this.puffs.emit({ pos: at(14.8, -0.9, -12), vel: at(-0.2, 1.4, 0), spread: 0.3, color: '#f1e6dc', size: 0.9, grow: 2, life: 2.4, drag: 0.35 });
    this.puffs.update(dt);
    this.pops.update(dt);
  }

  /** Something falls into the lava. */
  splash(x, z, big) {
    this.puffs?.emit({ pos: { x, y: LAVA + 0.4, z }, vel: { x: 0, y: big ? 7.5 : 4.4, z: 0 }, spread: big ? 2.8 : 1.8, color: '#ff8f35', size: big ? 1.2 : 0.8, grow: 1.4, life: big ? 1.2 : 0.8, gravity: 11, drag: 0.6, count: big ? 13 : 4 });
    if (big) this.puffs?.emit({ pos: { x, y: LAVA + 0.8, z }, vel: { x: 0, y: 8, z: 0 }, spread: 3.4, color: '#ffd35c', size: 0.6, life: 1.3, gravity: 10, drag: 0.5, count: 12, additive: true });
  }

  view(p) {
    const base = { screen: 'mg', controls: 'joystick-jump', name: 'Rasrisk' };
    if (this.bodies.find((b) => b.p === p)?.ghost) return { ...base, btn: 'SPOTTA', cool: this.T.spitCd, rev: 'ghost', text: 'Nu är du vulkanen! Sikta och spotta sten på de andra' };
    return { ...base, text: 'Håll dig kvar på plattan!' };
  }

  input(p, msg) {
    bodyInput(this.bodies.find((b) => b.p === p), msg);
  }

  tileAt(x, z) {
    const i = Math.floor((x + HALF) / SIZE);
    const j = Math.floor((z + HALF) / SIZE);
    if (i < 0 || j < 0 || i >= N || j >= N) return null;
    const t = this.tiles[i * N + j];
    return t.state === 'solid' || t.state === 'warn' ? t : null;
  }

  dropSomeTiles() {
    const solid = this.tiles.filter((t) => t.state === 'solid');
    if (solid.length <= 2) return;
    const count = 1 + Math.floor(this.time / 12);
    for (let k = 0; k < count; k++) {
      let pick;
      // Sometimes target a tile under a player to keep everyone moving
      const alive = this.bodies.filter((b) => b.alive);
      if (Math.random() < 0.35 && alive.length) {
        const b = alive[Math.floor(Math.random() * alive.length)];
        pick = this.tileAt(b.pos.x, b.pos.z);
        if (pick && pick.state !== 'solid') pick = null;
      }
      pick ||= solid[Math.floor(Math.random() * solid.length)];
      if (pick.state === 'solid') {
        pick.state = 'warn';
        pick.t = WARN_TIME;
        this.ctx.sfx.crack(0.35);
      }
    }
  }

  play() {
    const { engine, hud, sfx, players, feel } = this.ctx;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        const left = DURATION - this.time;

        // Tiles
        this.dropT -= dt;
        if (this.dropT <= 0) {
          this.dropSomeTiles();
          this.dropT = Math.max(0.45, 1.4 - this.time * 0.03);
        }
        for (const tile of this.tiles) {
          const at = tile.at;
          if (tile.state === 'warn') {
            tile.t -= dt;
            // it glows, yellow and then red, and rattles more and more
            const hot = 1 - Math.max(0, tile.t) / WARN_TIME;
            const pulse = 0.78 + 0.22 * Math.sin(tile.t * 19 + 1.5);
            tile.color.copy(HEAT[0]).lerp(HEAT[1], hot ** 1.6);
            tile.color.lerp(tile.base, (1 - pulse) * (1 - hot * 0.7));
            at.position.x = -HALF + SIZE / 2 + tile.i * SIZE + Math.sin(t * 60 + tile.j) * (0.02 + hot * 0.05);
            at.position.y = -0.35 - hot * 0.07;
            at.rotation.z = Math.sin(t * 47 + tile.i) * hot * 0.025;
            if (tile.t <= 0) {
              tile.state = 'falling';
              sfx.tok(6);
              tile.color.copy(HEAT[1]);
              tile.spin = (Math.random() - 0.5) * 2.4;
              this.puffs?.emit({ pos: { x: at.position.x, y: -0.3, z: at.position.z }, vel: { x: 0, y: 1, z: 0 }, spread: 1.8, color: '#e9dcc8', size: 0.6, grow: 1.7, life: 0.7, count: 4 });
            }
          } else if (tile.state === 'falling') {
            tile.vy -= GRAVITY * dt;
            const before = at.position.y;
            at.position.y += tile.vy * dt;
            at.rotation.x += dt * 1.5;
            at.rotation.z += dt * tile.spin;
            if (before > LAVA && at.position.y <= LAVA) {
              this.splash(at.position.x, at.position.z);
              sfx.sizzle(0.3);
            }
            if (at.position.y < -12) {
              tile.state = 'gone';
              at.scale.setScalar(0);
            }
          }
        }
        this.showTiles();

        // Players
        for (const { a, b, hard } of stepBodies(this.bodies, dt, { speed: 7.5 })) {
          sfx.bump(Math.min(1, hard / 12));
          feel(b.p, '', 'tick');
          feel(a.p, '', 'tick');
        }
        this.stepRocks(dt);
        this.camera.position.copy(this.home).add(this.shake.offset(dt));
        for (const b of this.bodies) {
          b.mesh.userData.tick(dt, t);
          if (b.ghost) this.stepGhost(b, dt, t);
          if (!b.alive) continue;
          const under = this.tileAt(b.pos.x, b.pos.z);
          if (b.grounded && b.jumpQueued) {
            b.vy = 8.5;
            b.grounded = false;
            sfx.hop();
          }
          b.jumpQueued = false;
          if (!b.grounded || !under) {
            b.grounded = false;
            const prevY = b.pos.y;
            b.vy -= GRAVITY * dt;
            b.pos.y += b.vy * dt;
            // Land if we crossed the tile surface this frame (robust to big frame steps).
            if (under && b.vy <= 0 && prevY >= -0.05 && b.pos.y <= 0) {
              b.pos.y = 0;
              b.vy = 0;
              b.grounded = true;
            }
          }
          if (b.pos.y < -5) {
            b.alive = false;
            b.mesh.visible = false;
            this.splash(b.pos.x, b.pos.z, true);
            this.pops?.pop('UTE!', { x: b.pos.x, y: -1, z: b.pos.z }, b.p.color, 1.5);
            this.eliminated.push({ id: b.p.id, time: this.time });
            sfx.lose();
            sfx.sizzle(1);
            this.shake.kick(0.3);
            feel(b.p, 'Ute!', 'out');
            const left = this.bodies.filter((o) => o.alive).length;
            if (left > 1) {
              this.haunt(b);
              this.shout(left === 2 ? 'Två kvar!' : `${b.p.name} är ute!`);
            }
          }
        }

        const alive = this.bodies.filter((b) => b.alive);
        for (const b of alive) this.line(b.p, `Håll dig kvar på plattan! ${alive.length} kvar`);
        hud.mg(`
          <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
          <div class="mg-scores">${players
            .map((p) => {
              const b = this.bodies.find((x) => x.p === p);
              return `<div class="mg-score ${b.alive ? '' : 'out'}" style="--c:${p.color}"><span>${esc(p.name)}</span><b>${b.alive ? 'KVAR' : 'UTE'}</b></div>`;
            })
            .join('')}</div>`);

        const over = left <= 0 || alive.length === 0 || (players.length > 1 && alive.length <= 1);
        if (over) {
          this.off();
          this.over = true;
          this.camera.position.copy(this.home);
          hud.countdown('');
          for (const b of this.bodies) if (b.ghost?.mesh) b.ghost.mesh.visible = false;
          for (const r of this.rocks) if (r.mesh) this.scene.remove(r.mesh, r.mark);
          const entries = this.bodies.map((b) => {
            const e = this.eliminated.find((x) => x.id === b.p.id);
            return {
              id: b.p.id,
              value: e ? Math.round(e.time * 10) / 10 : 1e6,
              label: e ? `Klarade sig i ${num(e.time, 1)} s` : 'Överlevde!',
            };
          });
          const results = rankBy(entries, true);
          for (const b of alive) {
            b.mesh.userData.cheer(6);
            b.mesh.userData.state.moving = 0;
          }
          this.off = engine.onUpdate((dt2, t2) => this.bodies.forEach((b) => b.mesh.userData.tick(dt2, t2)));
          resolve(results);
        }
      });
    });
  }

  /** A few words in the middle of the screen, for a moment. */
  shout(words) {
    const { hud, engine } = this.ctx;
    hud.countdown(words);
    const n = (this.shouts = (this.shouts || 0) + 1);
    engine.wait(1).then(() => n === this.shouts && !this.over && hud.countdown(''));
  }

  dispose() {
    this.off?.();
  }
}

/**
 * Stays on solid slots with solid neighbours, near the middle; steps off flashing slots
 * (after a human-ish beat) and hops gaps on the way to a safer slot. Out of the race it aims the
 * volcano at where somebody is going to be.
 */
function bot(game, p, skill, rng) {
  let next = 0;
  let target = null;
  const center = (t) => ({ x: -HALF + SIZE / 2 + t.i * SIZE, z: -HALF + SIZE / 2 + t.j * SIZE });
  const tile = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? null : game.tiles[i * N + j]);
  const solid = (t) => t && t.state === 'solid';
  const safety = (t) => {
    let s = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (di || dj) s += solid(tile(t.i + di, t.j + dj)) ? 1 : 0;
    return s;
  };
  return {
    step(dt, t, view, send) {
      if (t < next) return;
      next = t + 0.1 + (1 - skill) * 0.3 + rng() * 0.06;
      const me = game.bodies.find((b) => b.p === p);
      if (me?.ghost) {
        const g = me.ghost;
        const prey = game.bodies.filter((b) => b.alive).sort((a, b) => Math.hypot(a.pos.x - g.x, a.pos.z - g.z) - Math.hypot(b.pos.x - g.x, b.pos.z - g.z))[0];
        if (!prey) return;
        const lead = game.T.spitFly * (0.3 + skill * 0.6);
        const [dx, dz] = [prey.pos.x + prey.vel.x * lead - g.x + (rng() - 0.5) * (1 - skill) * 3, prey.pos.z + prey.vel.z * lead - g.z + (rng() - 0.5) * (1 - skill) * 3];
        const d = Math.hypot(dx, dz);
        const k = Math.min(1, d / 1.6);
        send({ t: 'joy', x: d ? +((dx / d) * k).toFixed(2) : 0, y: d ? +((-dz / d) * k).toFixed(2) : 0 });
        if (d < 1.4 && g.cd <= 0 && rng() < 0.5) send({ t: 'btn', b: 'a', down: true });
        return;
      }
      if (!me || !me.alive) return;
      const here = game.tiles[Math.min(N - 1, Math.max(0, Math.floor((me.pos.x + HALF) / SIZE))) * N + Math.min(N - 1, Math.max(0, Math.floor((me.pos.z + HALF) / SIZE)))];
      const score = (c) => {
        const at = center(c);
        const d = Math.hypot(at.x - me.pos.x, at.z - me.pos.z);
        return safety(c) * 1.2 - d * 0.35 - Math.hypot(at.x, at.z) * 0.12 + (rng() - 0.5) * (1 - skill) * 2;
      };
      if (!solid(target) || rng() < 0.08 + (1 - skill) * 0.1) {
        const options = game.tiles.filter(solid);
        target = options.length ? options.reduce((a, b) => (score(b) > score(a) ? b : a)) : here;
      } else if (solid(here) && here !== target && score(here) > score(target) + 1) target = here;
      const at = center(target);
      const dx = at.x - me.pos.x;
      const dz = at.z - me.pos.z;
      const d = Math.hypot(dx, dz);
      const k = d < 0.35 ? 0 : Math.min(1, d / 1.2);
      send({ t: 'joy', x: d ? +((dx / d) * k).toFixed(2) : 0, y: d ? +((-dz / d) * k).toFixed(2) : 0 });
      // A hole between us and the target (or under our feet soon): hop it.
      if (me.grounded && d > 1) {
        const ahead = game.tileAt(me.pos.x + (dx / d) * 1.5, me.pos.z + (dz / d) * 1.5);
        if (!ahead && rng() < 0.55 + skill * 0.45) send({ t: 'btn', b: 'a', down: true });
      }
    },
  };
}

export default {
  id: 'grid-collapse',
  name: 'Rasrisk',
  howTo: 'Startplattan rasar ner i lavan! Rutorna blinkar gult innan de faller. Håll dig i rörelse, hoppa över hålen och knuffa ner de andra. Ramlar du i får du spotta sten från vulkanen! Sista bilen kvar vinner.',
  controlsText: 'Styr med spaken · A hoppar',
  create: (ctx) => new GridCollapse(ctx),
  bot,
};
