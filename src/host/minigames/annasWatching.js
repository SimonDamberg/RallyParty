import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, makeShake, rankBy } from './common.js';
import { createCar } from '../world/car.js';
import { createAnna } from '../world/anna.js';
import { esc } from '../hud.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';

/**
 * Anna's Watching: a quiet night street, and Boten Anna with her hands over her eyes, counting
 * "ett, två, tre". Everybody creeps up behind her back. Engines make noise, and noise makes her
 * count faster; it is one count for all, so the loudest driver ruins it for everyone. Whoever is
 * still rolling when she looks is winched back.
 */

const LONG = 38; // from the start to Anna
const WIDE = 2.5; // a lane
const WRAPS = [10, 24]; // where the sheets of bubble wrap lie
const WRAP = { rows: 7, cols: 5, step: 0.5 };
const TIME_LIMIT = 80;

// lab:tuning:start
const TUNING = {
  top: 5, // a driver flat out
  pull: 6,
  brake: 11,
  base: 0.08, // how fast she gets there with nobody moving
  noise: 1.05, // …and with everybody flat out
  wrap: 0.05, // a row of bubble wrap
  warn: 0.72, // from "tre!" until she sees
  back: 7,
  backMore: 0.22,
  fake: 0.36,
};
// lab:tuning:end

const NEARLY = ['TVÅ OCH EN HALV…', 'TVÅ OCH TRE KVART…', 'TVÅ… OCH LITE TILL…'];

/** The street: houses wall to wall, asleep; a winch for every lane at the far end. */
function buildStreet(S, { W, lanes }) {
  const { kit: K, pen: p, C } = S;
  S.table(-1.7, 120);
  S.base([-30, 30, -LONG - 14, 8], { plate: 'ANNA SER DIG' });
  K.road(-W, W, -LONG - 12, 8, { color: '#5b5a66', lines: 0 });
  // trodden snow between the lanes, and dashes
  for (let i = 1; i < lanes; i++) for (let z = -LONG + 1; z < -1; z += 2.6) K.stripe([-W + 0.6 + i * WIDE, z], [-W + 0.6 + i * WIDE, z + 1.2], 0.09, 0.024, '#c9c4bd');
  for (const s of [-1, 1]) K.blocks([s * (W + 0.25), -LONG - 12], [s * (W + 0.25), 8], { w: 0.5, h: 0.2, len: 2, colors: [C.stoneLight, C.stone] });
  // the start, and the line she stands at
  K.chequers(-W, W, -0.35, 0.65, { size: 0.5 });
  K.stripe([-W, -LONG + 1.7], [W, -LONG + 1.7], 0.16, 0.026, CARD);

  // both sides: the houses, pavements with lamps, sleeping snowmen
  K.street([-W - 5.4, 7.2], [-W - 5.4, -LONG - 12], { seed: 11, floors: [2, 3], shops: 0.35 });
  K.street([W + 5.4, -LONG - 12], [W + 5.4, 7.2], { seed: 5, floors: [2, 3], shops: 0.35 });
  for (const s of [-1, 1]) {
    p.ink(C.snowWorn, { kind: KIND.snow }).quad([s * (W + 2.95) - 2.45, 0.03, 8], [s * (W + 2.95) + 2.45, 0.03, 8], [s * (W + 2.95) + 2.45, 0.03, -LONG - 12], [s * (W + 2.95) - 2.45, 0.03, -LONG - 12]);
    for (const z of [-3.5, -15, -27]) K.lamp(s * (W + 1.5), z + (s > 0 ? -5 : 0), 3.8, 0.95);
    for (const [z, k] of [[-9, 0.9], [-20, 1.1], [-32, 0.8]]) K.drift(s * (W + 4), z + s * 2, { rx: 1.1, rz: 1.8, h: 0.6, seed: z + s + 60 * k });
    for (const z of [-12.5, -24]) K.brush(s * (W + 4.3), z - s * 1.5, 0.85);
  }
  K.lights([-W - 5, 5.6, -8.5], [W + 5, 5.6, -8.5], { sag: 1.1 });
  K.lights([-W - 5, 5.6, -19], [W + 5, 5.6, -19], { sag: 1.1 });
  K.lights([-W - 5, 5.6, -29.5], [W + 5, 5.6, -29.5], { sag: 1.1 });
  K.snowman({ x: -W - 2.6, y: 0, z: -8.6, ry: 0.6, s: 1.25 });
  K.bikes({ x: W + 4.4, y: 0, z: -14.6, ry: -Math.PI / 2, n: 3, k: 2 });
  // "shh!"
  p.at(-W - 2.9, 0, 0.8, 0.34, () => {
    K.block(3.1, 2.3, 0.16, C.brand, { y: 0.9, bevel: 0.05 });
    const uv = S.word('SCHH!', { bg: C.brand, h: 110 });
    p.ink('#ffffff').picture(0, 2.05, 0.09, 2.8, 2.8 / uv.aspect, uv);
    for (const s of [-1, 1]) K.pole(s * 1.2, 0, 3.4, { r: 0.09 });
  });
  // the far end of the street
  K.chapel(1.6, -LONG - 10.6, { s: 1.15 });
  K.forest([-24, 24, -LONG - 13, -LONG - 10], 12, { seed: 4, free: (x) => Math.abs(x) > W + 8 });
  // what she stands on
  K.shine(W + 0.6, 4.4, 5.4, { r: 8, power: 1.5 });
  p.at(W + 2.3, 0, 1.6, 0, () => {
    K.turned([[0, 0], [1.85, 0], [1.85, 0.42], [1.72, 0.55], [0, 0.55]], C.brand, { seg: 34, gloss: 0.5 });
    K.turned([[1.86, 0.1], [1.9, 0.14], [1.9, 0.28], [1.86, 0.32]], C.gold, { seg: 34, kind: KIND.metal, gloss: 0.8 });
    K.slab(3.8, 3.8, 0.95);
  });
}

class AnnasWatching {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const lanes = Math.max(4, n);
    const W = (this.W = (lanes * WIDE) / 2 + 0.6);
    const { scene, camera, stage } = makeSet({
      fov: 37,
      wide: (W + 4.4) * 0.139, // (Anna stands beside the finish)
      sim: ctx.sim,
      box: [-30, 30, -LONG - 14, 8],
      sun: { size: 32, elev: 52, azim: 200, target: [0, 0, -14], intensity: 1.5 },
      pool: [0, -10, 26, 34],
      lens: { near: [0.7, 1], far: [0.4, 0.75], size: 0.007 },
      look: { hemiIntensity: 0.72 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    this.turned = 0; // Anna: 0 with her back to the street, 1 watching it
    if (!ctx.sim) {
      buildStreet(stage, { W, lanes });
      stage.snow([-24, 24, 0, 15, -34, 12], 120, { drift: [0.25, -0.9, 0.1] });
      stage.sky({ r: 74, h: 40, z: -8, hills: [[4, 2, 1, '#22304a'], [2, 3, 2, '#2f4560']] });
      stage.hang([[-9, 12, -40, 1.1], [7, 13.5, -42, 1.5, 'moon'], [15, 11.5, -38, 0.8], [-17, 13, -39, 0.8, 'white']]);
      this.wrapSheets(lanes);
    }
    stage.finish();

    this.racers = ctx.players.map((p, i) => {
      const lane = Math.floor((lanes - n) / 2) + i;
      const x = (lane - (lanes - 1) / 2) * WIDE;
      const mesh = createCar(p, { label: true, labelScale: 1.35 });
      mesh.scale.setScalar(0.92);
      scene.add(mesh);
      const r = { p, lane, x, mesh, dist: 0, v: 0, want: 0, share: 0, loud: 0, state: 'go', caught: 0, rows: [0, 0], left: null, seen: '', ring: 0 };
      if (!ctx.sim) this.buildWinch(r);
      return r;
    });

    this.time = 0;
    this.phase = 'count';
    this.t = 0;
    this.turns = 0;
    this.newCount();
    if (!ctx.sim) {
      this.anna = createAnna();
      this.anna.scale.setScalar(1.42);
      this.anna.position.set(W + 2.3, 0.55, 1.6);
      scene.add(this.anna);
      this.anna.userData.pose('hide');
      this.beam = this.buildBeam();
      this.puffs = makeParticles(scene, { max: 200 });
      this.confetti = makeConfetti(scene, 240);
      this.pops = makePops(scene);
      this.shake = makeShake();
      this.rings = Array.from({ length: 24 }, () => {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
        m.visible = false;
        scene.add(m);
        return { m, life: 0 };
      });
    }
    this.home = new THREE.Vector3(0, 13.4, 21.4);
    this.look = new THREE.Vector3(0, 0, -18.4);
    stage.focus.set(0, 0, -9);
    this.place(0);
    this.updateCamera(0);
  }

  // ------------------------------------------------------------------ things that move

  /** Bubble wrap across the street: every bubble can pop. */
  wrapSheets(lanes) {
    const { stage: S } = this;
    const cols = Math.round((lanes * WIDE) / WRAP.step);
    const material = S.surface({ color: '#dcecf2', roughness: 0.25, transparent: true, opacity: 0.86 });
    const count = cols * WRAP.rows * WRAPS.length;
    this.bubbles = S.many((p) => p.ink('#ffffff', { gloss: 0.9 }).lathe([[0, 0.17], [0.1, 0.155], [0.18, 0.09], [0.205, 0]], 10), count, { material, shadow: false });
    this.bubble = { cols, o: new THREE.Object3D(), x0: -(cols * WRAP.step) / 2 };
    for (const [w, d] of WRAPS.entries()) {
      S.solid((p, K) => {
        K.block(cols * WRAP.step + 0.3, 0.035, WRAP.rows * WRAP.step + 0.3, '#b7ced8', { bevel: 0, gloss: 0.8 });
        for (const s of [-1, 1]) K.block(0.5, 0.045, 1.4, '#d9b27a', { x: (s * cols * WRAP.step) / 2, bevel: 0, kind: CRAFT.kraft }); // taped down
      }, { at: [0, 0.03, -LONG + d + (WRAP.rows * WRAP.step) / 2], shadow: false });
      for (let r = 0; r < WRAP.rows; r++) for (let c = 0; c < cols; c++) this.setBubble(w, r, c, false);
    }
    this.bubbles.done();
  }
  setBubble(w, r, c, flat) {
    const { cols, o, x0 } = this.bubble;
    o.position.set(x0 + (c + 0.5) * WRAP.step + (r % 2 ? 0.1 : -0.1), 0.06, -LONG + WRAPS[w] + (r + 0.5) * WRAP.step);
    o.rotation.set(0, (r * 7 + c * 3) % 6, 0);
    o.scale.set(1, flat ? 0.16 : 1, 1);
    this.bubbles.set((w * WRAP.rows + r) * cols + c, o, flat ? '#9fb4bd' : '#ffffff');
  }

  /** The winch at the back of a lane and the rope on the car's tail. */
  buildWinch(r) {
    const { stage: S } = this;
    const z = -LONG - 3.6;
    S.solid((p, K) => {
      for (const s of [-1, 1]) {
        K.block(0.16, 1.15, 0.9, S.C.wood, { x: s * 0.72, bevel: 0.05, kind: KIND.wood });
        K.block(0.2, 0.18, 1.5, S.C.woodDark, { x: s * 0.72, bevel: 0.04, kind: KIND.wood });
      }
      K.slab(1.7, 1.5, 0.9);
    }, { at: [r.x, 0.02, z] });
    r.drum = S.solid((p, K) => {
      p.at(0, 0, 0, { rz: Math.PI / 2 }, () => {
        K.turned([[0, -0.62], [0.46, -0.62], [0.46, -0.52], [0.26, -0.5], [0.26, 0.5], [0.46, 0.52], [0.46, 0.62], [0, 0.62]], r.p.color, { seg: 20, gloss: 0.5 });
        K.turned([[0.27, -0.46], [0.34, -0.4], [0.34, 0.4], [0.27, 0.46]], '#d9b98a', { seg: 18, kind: CRAFT.cloth });
      });
      K.rod([0.8, 0, 0], [0.8, 0.42, 0], 0.05, S.C.iron);
      K.rod([0.76, 0.42, 0], [1.08, 0.42, 0], 0.07, S.C.woodLight, { kind: KIND.wood });
    }, { at: [r.x, 0.82, z] });
    r.rope = S.solid((p) => p.at(0, 0, 0.5, { rx: Math.PI / 2 }, () => p.ink('#d9b98a').cyl(1, 1, 1, 6, { y: -0.5, cap: false })), { at: [r.x, 0.8, z + 0.3] });
  }

  /** The beam from her eyes over the street. */
  buildBeam() {
    const { W } = this;
    const from = new THREE.Vector3(W + 2.3, 4.4, 1);
    const n = 72;
    const pos = [];
    const col = [];
    const push = (v, k) => {
      pos.push(v.x, v.y, v.z);
      col.push(1, 0.8, 0.46, k);
    };
    // a patch of light on the road, brightest close to her
    const edge = (u, far) => {
      const a = Math.PI + 0.02 + u * 0.72;
      const d = far ? 44 : 4;
      return new THREE.Vector3(from.x + Math.sin(a) * d, 0.09, from.z + Math.cos(a) * d);
    };
    for (let i = 0; i < n; i++) {
      const [u0, u1] = [i / n, (i + 1) / n];
      const soft = (u) => Math.sin(Math.min(1, Math.min(u, 1 - u) * 3.4) * (Math.PI / 2)) ** 2;
      const [a, b, c, d] = [edge(u0, false), edge(u1, false), edge(u1, true), edge(u0, true)];
      for (const [v, k] of [[a, soft(u0) * 0.62], [b, soft(u1) * 0.62], [c, soft(u1) * 0.1], [a, soft(u0) * 0.62], [c, soft(u1) * 0.1], [d, soft(u0) * 0.1]]) push(v, k);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0 }));
    m.frustumCulled = false;
    m.renderOrder = 4;
    this.scene.add(m);
    return m;
  }

  place(dt) {
    for (const r of this.racers) {
      const z = -LONG + r.dist - 1.5; // (dist is where its nose is)
      r.mesh.position.set(r.x, 0.03, z);
      if (r.rope) {
        const from = r.rope.position.z;
        r.rope.scale.set(0.045, 0.045, Math.max(0.1, z - 1.5 - from));
        r.rope.rotation.x = Math.atan2(0.42, Math.max(0.5, z - 1.5 - from));
        r.drum.rotation.x = r.dist * 2.6;
      }
      r.mesh.userData.state.moving = dt ? Math.min(1, Math.abs(r.v) / 5) : 0;
    }
  }
  updateCamera(dt) {
    const s = this.shake?.offset(dt);
    this.camera.position.copy(this.home);
    if (s) this.camera.position.addScaledVector(s, 0.7);
    this.camera.lookAt(this.look);
  }

  // ------------------------------------------------------------------ the count

  newCount() {
    this.fill = 0;
    this.still = 0;
    this.turnAt = 0.58 + Math.random() * 0.42;
    this.fakeAt = Math.random() < this.tune.fake && this.turns > 0 ? this.turnAt * (0.7 + Math.random() * 0.15) : 9;
    this.word = 0;
    this.say = '…';
    for (const r of this.racers || []) r.share = 0;
  }
  speak(text, n = null) {
    const { sfx } = this.ctx;
    this.say = text;
    if (n != null) sfx.count(n);
    this.anna?.userData.talk(0.5);
  }

  step(dt) {
    const { tune, racers, ctx } = this;
    this.time += dt;
    this.t += dt;
    const n = racers.length;
    const watching = this.phase === 'look';
    // the drivers
    for (const r of racers) {
      if (r.state === 'drag') {
        r.k = Math.min(1, r.k + dt / r.pull);
        const e = r.k * r.k * (3 - 2 * r.k);
        const d = r.from + (r.to - r.from) * e;
        r.v = (d - r.dist) / Math.max(dt, 1e-3);
        r.dist = d;
        if (this.puffs && Math.random() < dt * 26) this.puffs.emit({ pos: { x: r.x + (Math.random() < 0.5 ? 0.6 : -0.6), y: 0.15, z: r.mesh.position.z + 1.2 }, vel: { x: 0, y: 1, z: 1.5 }, spread: 0.7, color: '#e9e2d8', size: 0.6, grow: 1.8, life: 0.7 });
        if (r.k >= 1) {
          r.state = 'go';
          r.v = 0;
          r.want = 0;
        }
        r.loud = 0;
        continue;
      }
      const want = r.want * tune.top;
      r.v = want > r.v ? Math.min(want, r.v + tune.pull * dt) : Math.max(want, r.v - tune.brake * dt);
      r.loud = Math.pow(r.v / tune.top, 1.8);
      const was = r.dist;
      r.dist += r.v * dt;
      // over the bubble wrap
      WRAPS.forEach((at, w) => {
        while (r.rows[w] < WRAP.rows && r.dist > at + (r.rows[w] + 0.5) * WRAP.step && was < LONG) {
          const row = r.rows[w]++;
          if (this.phase === 'count') {
            const x = (tune.wrap * (0.25 + 0.95 * (r.v / tune.top))) / Math.pow(n, 0.6);
            r.share += x;
            this.fill += x;
          }
          ctx.sfx.bubble();
          if (this.bubbles) {
            const c0 = Math.round((r.x - this.bubble.x0) / WRAP.step - WRAP.cols / 2);
            for (let c = c0; c < c0 + WRAP.cols; c++) this.setBubble(w, row, c, true);
            this.bubbles.done();
          }
        }
      });
      if (watching && r.v > 0.25) this.catch(r);
      else if (this.phase === 'turn' && r.stopped == null && r.v <= 0.25) r.stopped = this.t;
    }

    // Anna
    if (this.phase === 'count') {
      const mean = racers.reduce((a, r) => a + r.loud, 0) / n;
      const max = Math.max(...racers.map((r) => r.loud));
      const sum = Math.max(1e-6, mean * n);
      this.still += tune.base * dt;
      this.fill += tune.base * dt;
      for (const r of racers) {
        const x = tune.noise * dt * (0.5 * mean + 0.5 * max) * (r.loud / sum);
        r.share += x;
        this.fill += x;
      }
      if (this.word === 0 && this.fill > this.turnAt * 0.28) {
        this.word = 1;
        this.speak('ETT…', 0);
      } else if (this.word === 1 && this.fill > this.turnAt * 0.62) {
        this.word = 2;
        this.speak('TVÅ…', 1);
      }
      if (this.fill > this.fakeAt) {
        this.fakeAt = 9;
        this.go('fake');
        this.speak(NEARLY[Math.floor(Math.random() * NEARLY.length)], 1);
      } else if (this.fill >= this.turnAt) {
        this.go('turn');
        this.turns++;
        this.speak('TRE!', 2);
      }
    } else if (this.phase === 'fake' && this.t > 0.85) this.go('count');
    else if (this.phase === 'turn' && this.t > tune.warn) {
      this.go('look');
      this.lookFor = 0.95 + Math.random() * 1.05;
      this.say = 'JAG SER ER!';
    } else if (this.phase === 'look' && this.t > this.lookFor) {
      this.go('back');
      this.say = 'HMM…';
    } else if (this.phase === 'back' && this.t > 0.42) {
      this.newCount();
      this.go('count');
    }
    const first = racers.reduce((a, r) => (r.dist > a.dist ? r : a));
    if (first.dist >= LONG) this.winner = first;
    for (const r of racers) this.sendView(r);
  }
  go(phase) {
    const { sfx } = this.ctx;
    this.phase = phase;
    this.t = 0;
    const u = this.anna?.userData;
    if (phase === 'turn') {
      sfx.gasp();
      u?.pose('idle');
      for (const r of this.racers) r.stopped = r.v > 0.25 ? null : 0;
    } else if (phase === 'look') {
      sfx.whoosh();
      u?.pose('point');
      // that was close
      for (const r of this.racers)
        if (r.state === 'go' && r.stopped > this.tune.warn - 0.18) {
          this.pops?.pop('PUH!', { x: r.x, y: 2.9, z: r.mesh.position.z }, r.p.color, 0.9);
          this.ctx.feel(r.p, 'Puh!', 'good');
        }
    } else if (phase === 'back') u?.pose('hide');
    else if (phase === 'fake') u?.pose('idle');
    else if (phase === 'count') u?.pose('hide');
  }

  catch(r) {
    const { tune, ctx } = this;
    r.caught++;
    r.state = 'drag';
    r.k = 0;
    r.from = r.dist;
    r.to = Math.max(0, r.dist - tune.back - r.dist * tune.backMore);
    r.pull = 0.55 + (r.from - r.to) * 0.075;
    r.v = 0;
    ctx.sfx.whistle();
    ctx.sfx.winch();
    this.shake?.kick(0.18);
    this.pops?.pop(['DU DÄR!', 'STOPP!', 'JAG SÅG DIG!', 'ERTAPPAD!'][Math.floor(Math.random() * 4)], { x: r.x, y: 3, z: r.mesh.position.z }, r.p.color, 1.35);
    r.mesh.userData.sad?.(1);
    ctx.feel(r.p, 'Ertappad!', 'bad');
  }

  // ------------------------------------------------------------------ screens

  view(p) {
    const r = this.racers.find((x) => x.p === p);
    const watch = this.phase === 'look' ? 2 : this.phase === 'turn' || this.phase === 'fake' ? 1 : 0;
    const base = { screen: 'mg', controls: 'lever', name: 'Anna ser dig', watch, buzz: r.caught, bad: true };
    if (r.state === 'drag') return { ...base, text: 'Ertappad! Tillbaka med dig…' };
    return { ...base, text: watch === 2 ? 'Rör dig inte!' : `${Math.max(1, Math.ceil(LONG - r.dist))} m kvar` };
  }
  sendView(r) {
    const v = this.view(r.p);
    const key = `${v.watch}|${v.text}|${v.buzz}`;
    if (key === r.seen) return;
    r.seen = key;
    this.ctx.setView(r.p, v);
  }
  input(p, msg) {
    const r = this.racers.find((x) => x.p === p);
    if (!r) return;
    if (msg.t === 'lever') r.want = Math.min(1, Math.max(0, Number(msg.v) || 0));
    else if (msg.t === 'joy') r.want = 0; // (the game lets go for a phone that dropped out)
  }

  board() {
    const { racers } = this;
    const looking = this.phase === 'look';
    const loud = racers.reduce((a, r) => (r.share > a.share ? r : a));
    const heard = this.fill - this.still;
    const blame = loud.share > 0.08 && loud.share > heard * (1.25 / racers.length) ? `Mest oväsen: <b class="who" style="--c:${loud.p.color}">${esc(loud.p.name)}</b>` : looking ? 'Ingen rör sig' : 'Schh…';
    const bar = racers.map((r) => `<i style="width:${(Math.min(1, r.share) * 100).toFixed(1)}%;background:${r.p.color}"></i>`).join('');
    return `<div class="mg-call anna-count ${looking ? 'looking' : ''}"><div class="mg-call-main">${this.say}</div><small>${blame}</small></div>
      <div class="mg-noise"><i style="width:${(Math.min(1, this.still) * 100).toFixed(1)}%"></i>${bar}</div>`;
  }

  effects(dt, t) {
    this.place(dt);
    for (const r of this.racers) {
      r.mesh.userData.tick(dt, t);
      // the noise it makes, in rings
      if (this.rings && (r.ring -= dt * (0.6 + r.loud * 5)) < 0) {
        r.ring = 1;
        const free = r.loud > 0.12 && this.rings.find((x) => x.life <= 0);
        if (free) {
          free.life = 1;
          free.size = 1 + r.loud * 3.6;
          free.m.material.color.set(r.p.color);
          free.m.position.set(r.x, 0.12, r.mesh.position.z);
          free.m.visible = true;
        }
      }
    }
    for (const x of this.rings || []) {
      if (x.life <= 0) continue;
      x.life -= dt * 1.7;
      x.m.scale.setScalar(1 + (1 - x.life) * x.size);
      x.m.material.opacity = Math.max(0, x.life) * 0.75;
      x.m.visible = x.life > 0;
    }
    const A = this.anna;
    if (A) {
      const { phase } = this;
      const aim = phase === 'look' ? 1 : phase === 'turn' ? (this.t > 0.34 ? 1 : 0.1) : phase === 'fake' ? 0.34 * Math.sin(Math.min(1, this.t / 0.8) * Math.PI) : 0;
      this.turned += (aim - this.turned) * Math.min(1, dt * (phase === 'turn' ? 15 : 11));
      const sweep = phase === 'look' ? Math.sin(this.t * 3) * 0.16 : 0;
      A.rotation.y = -0.3 - this.turned * 2.42 + sweep;
      this.beam.material.opacity += ((phase === 'look' ? 1 : 0) - this.beam.material.opacity) * Math.min(1, dt * 14);
      this.beam.visible = this.beam.material.opacity > 0.01;
      if (this.leap != null) {
        this.leap += dt;
        const k = this.leap;
        A.position.y = 0.55 + (k < 0.75 ? Math.sin((k / 0.75) * Math.PI) * 2.9 : k < 1.1 ? Math.sin(((k - 0.75) / 0.35) * Math.PI) * 0.5 : 0);
        A.rotation.y = -0.3 + (k < 0.75 ? Math.sin(k * 40) * 0.16 : -Math.min(1, (k - 0.75) * 3) * 0.9);
        A.rotation.z = k < 0.75 ? Math.sin(k * 33) * 0.1 : 0;
      }
      A.userData.tick(dt, t);
    }
    this.puffs?.update(dt);
    this.confetti?.update(dt);
    this.pops?.update(dt);
    this.updateCamera(dt);
  }

  play() {
    const { engine, hud, sfx, feel } = this.ctx;
    this.running = true;
    this.hum = sfx.engine?.();
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.step(dt);
        this.effects(dt, t);
        this.hum?.rev(Math.max(...this.racers.map((r) => r.loud)));
        hud.mg(this.board());
        if (!this.winner && this.time < TIME_LIMIT) return;
        this.running = false;
        this.off();
        this.hum?.stop();
        const w = this.winner;
        if (w) {
          // boo!
          sfx.horn();
          sfx.gasp();
          sfx.crowdCheer();
          this.shake?.kick(0.5);
          this.leap = 0;
          this.anna?.userData.pose('fright', 1.2);
          this.pops?.pop('TUUUT!', { x: w.x, y: 3.4, z: 0 }, w.p.color, 2.2);
          this.confetti?.burst({ x: w.x, y: 2.5, z: 0.5 }, [w.p.color, '#eec064', '#fffaf0'], 120, 8);
          w.mesh.userData.cheer?.(8);
          feel(w.p, 'BU!', 'great');
          hud.mg(`<div class="mg-call anna-count"><div class="mg-call-main">BU!</div><small>${esc(w.p.name)} överraskade henne</small></div>`);
        }
        const results = rankBy(this.racers.map((r) => ({ id: r.p.id, value: r.dist, label: r === w ? 'Överraskade Anna!' : `${Math.max(1, Math.round(LONG - r.dist))} m ifrån` })), true);
        for (const r of this.racers) r.v = 0;
        this.off = engine.onUpdate((d, tt) => {
          for (const r of this.racers) r.loud = 0;
          this.effects(d, tt);
        });
        resolve(results);
      });
    });
  }

  labState() {
    return { scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.dist])), out: [] };
  }
  labExtra() {
    return { caught: this.racers.map((r) => r.caught), turns: this.turns, won: !!this.winner };
  }
  dispose() {
    this.off?.();
    this.hum?.stop();
  }
}

/** Creeps at its own pace, eases off when the count gets long, and brakes a reaction time after "tre!". */
function bot(game, p, skill, rng) {
  const r = game.racers.find((x) => x.p === p);
  const cruise = 0.58 + skill * 0.08 + (rng() - 0.5) * (0.6 - skill * 0.26);
  const react = () => 0.26 + (1 - skill) * 0.2 + rng() * 0.18;
  let last = -1;
  let wait = 0;
  let saw = 0;
  let mood = 0;
  let next = 0;
  return {
    step(dt, t, view, send) {
      if (!game.running) return;
      const w = view.watch || 0;
      if (w !== saw) {
        saw = w;
        wait = w ? react() : 0.1 + rng() * 0.35;
        next = 0;
      }
      if ((wait -= dt) > 0) return;
      let v = 0;
      if (!w) {
        if ((next -= dt) < 0) {
          next = 0.5 + rng() * 0.6;
          mood = (rng() - 0.5) * 0.28;
        }
        v = cruise + mood;
        const near = LONG - r.dist;
        if (near < 7) v += 0.3; // now or never
        else if (game.word === 2) v = Math.min(v, 0.92 - skill * 0.32); // it cannot be long now
        v = Math.min(1, Math.max(0.15, v));
      }
      if (Math.abs(v - last) < 0.04) return;
      last = v;
      send({ t: 'lever', v });
    },
  };
}

export default {
  id: 'annas-watching',
  ownEnd: true, // (says itself how it ended)
  name: 'Anna ser dig',
  howTo: 'Smyg fram bakom Boten Anna medan hon räknar. Full gas låter mycket, och oväsen får henne att räkna fortare. Rullar du fortfarande när hon vänder sig om? Tillbaka med dig!',
  controlsText: 'Skjut upp spaken: försiktigt är tyst. Släpp för att stanna',
  create: (ctx) => new AnnasWatching(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { noise: [0.4, 1.1, 0.02], base: [0.05, 0.18, 0.01], warn: [0.6, 0.9, 0.02], back: [3, 9, 0.5], backMore: [0, 0.4, 0.02], fake: [0, 0.5, 0.05], wrap: [0.01, 0.12, 0.01] },
  labGoals: { duration: [28, 60] },
  labChecks: (records) => {
    const caught = records.flatMap((r) => r.extra?.caught || []);
    const turns = records.map((r) => r.extra?.turns).filter((x) => x != null);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return [
      { name: 'times caught', value: avg(caught), lo: 0.8, hi: 2.6, softLo: 0.2, softHi: 5, weight: 1 },
      { name: 'times she turns', value: avg(turns), lo: 6, hi: 13, softLo: 3, softHi: 20, weight: 0.5 },
    ];
  },
};
