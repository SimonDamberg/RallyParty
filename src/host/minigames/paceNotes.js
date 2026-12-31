import { rankBy, makeConfetti, makeParticles } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { onDark, palette } from '../../shared/palette.js';
import { defaultCar } from '../../shared/constants.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { rng } from '../world/nye/util.js';

// lab:tuning:start
const TUNING = {
  start: 3,
  lives: 1,
  gap0: 0.6,
  gapMin: 0.36,
  perNote: 0.75,
  maxLen: 11,
};
// lab:tuning:end
const RANGES = { start: [3, 5], lives: [1, 3], gap0: [0.45, 0.8], gapMin: [0.25, 0.45], perNote: [0.5, 1.1], maxLen: [9, 16] };

export const NOTES = [
  { id: 'crest', label: 'KRÖN', icon: '▲', color: palette.gold[500] },
  { id: 'left', label: 'VÄNSTER', icon: '◀', color: palette.flag.blue },
  { id: 'right', label: 'HÖGER', icon: '▶', color: palette.flag.green },
  { id: 'hairpin', label: 'HÅRNÅL', icon: '▼', color: palette.flag.red },
];

/**
 * Pace Notes: the co-driver reads the stage ("left… crest… hairpin…") while the car acts it
 * out. Repeat the notes on your phone's pad. Every stage is new and a note longer; a wrong note costs a
 * life. Last co-driver with lives left wins; ties go to the quickest fingers.
 */

/** The stage scrolls past in TILES tiles of TILE metres each, the first of them from NEAR. */
const TILE = 45;
const TILES = 3;
const LOOP = TILE * TILES;
const NEAR = 10;
const TUNNEL = -101; // where the road comes out of the mountain

/** The snow beside the road: a bank, then the floor of the woods, rising. It fits together where the last tile meets the first. */
function woods(x, z) {
  const a = (z / LOOP) * Math.PI * 2;
  const d = Math.abs(x) - 3.5;
  if (d < 0) return 0;
  const wave = 0.5 + 0.28 * Math.sin(a * 5 + (x > 0 ? 1 : 4)) + 0.22 * Math.sin(a * 11 + x * 0.3);
  const bank = 0.52 * Math.min(1, d / 0.7) * (0.75 + wave * 0.5);
  return bank + Math.max(0, d - 2.5) * 0.085 + Math.max(0, d - 4) ** 1.3 * 0.05 * (0.4 + wave);
}

/**
 * The forest stage, in tiles that go round and round under the car: a road of brown card with
 * snow poles along it, people behind the banks, and bottle-brush woods thick on both sides. It all
 * comes out of a tunnel in a mountain of card.
 */
function buildWoods(S) {
  const { pen: p, kit: K, C } = S;
  const xs = [3.5, 3.7, 3.95, 4.25, 4.9, 6.2, 8.4, 12, 18, 26, 36];
  for (let i = 0; i < TILES; i++) {
    const R = rng(50 + i * 7);
    const [z1, z0] = [NEAR - TILE * i, NEAR - TILE * (i + 1)];
    const at = (u) => z1 - u;
    p.chunk(`tile${i}`);
    // the road: brown card, two ruts worn into it, slush between them
    const strip = (x0, x1, y, color, o) => p.ink(color, o).quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
    strip(-3.8, 3.8, 0, '#9a7450', { kind: KIND.print });
    for (const s of [-1, 1]) {
      strip(s * 0.95 - 0.42, s * 0.95 + 0.42, 0.006, '#6f4f36', { kind: KIND.print });
      strip(s * 3.25 - 0.35, s * 3.25 + 0.35, 0.006, '#cdbca5', { kind: KIND.print });
    }
    const smear = [];
    for (let k = 0; k < 60; k++) smear.push([(R() - 0.5) * 6.4, 1 + R() * (TILE - 2), 0.06 + R() * 0.16, 0.3 + R() * 0.8]);
    for (const [x, u, w, l] of smear) p.ink('#ab8f70', { kind: KIND.print }).at(x, 0.011, at(u), 0, (q) => q.disc(1, 12, { sx: w, sz: l }));
    // the snow, both sides
    const rows = Array.from({ length: 31 }, (_, k) => z1 - (k / 30) * TILE);
    for (const s of [-1, 1]) p.ink(C.snow, { kind: KIND.snow }).sheet(s > 0 ? xs : xs.map((x) => -x).reverse(), rows, (x, z) => [x, woods(x, z), z]);
    // snow poles
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) p.at(s * 4.05, woods(s * 4.05, at(3.75 + k * 7.5)), at(3.75 + k * 7.5), 0, () => {
      K.rod([0, -0.1, 0], [0, 1.75, 0], 0.055, '#e8662a', { seg: 7, gloss: 0.3 });
      K.rod([0, 1.18, 0], [0, 1.42, 0], 0.062, CARD, { seg: 7, gloss: 0.3 });
      K.dot(0.16, 0.6);
    });
    const on = (x, u, fn, ry = 0) => p.at(x, woods(x, at(u)), at(u), ry, fn);
    const keep = []; // [x, u, r]
    const side = i % 2 ? 1 : -1;
    // people behind a rope, with flags
    for (const [s, u] of [[side, 12 + R() * 4], [-side, 31 + R() * 4]]) {
      on(s * 6.6, u, () => K.crowd(0, 0, { n: 9, spread: 1.7, fx: -s, fz: 0.5, wave: 0.45, seed: i }));
      on(s * 5.4, u + 3, () => K.flag(0, 0, { color: [C.brand, C.gold, '#2f6f86'][i], h: 3.4, w: 1.5, ry: s > 0 ? Math.PI : 0 }));
      keep.push([s * 6.6, u, 2.8]);
    }
    // stones and logs on the verges
    for (let k = 0; k < 5; k++) on((R() < 0.5 ? -1 : 1) * (5 + R() * 1.2), 2 + R() * (TILE - 4), () => K.rock(0, 0, { s: 0.3 + R() * 0.3, seed: k + i * 9 }));
    const logs = (x, u, ry) => on(x, u, () => {
      for (const [y, z] of [[0.26, -0.55], [0.26, 0], [0.26, 0.55], [0.72, -0.28], [0.72, 0.28], [1.16, 0]]) {
        p.at(0, y, z, { rz: Math.PI / 2 }, () => K.turned([[0, -1.4], [0.26, -1.4], [0.27, 1.4], [0, 1.4]], C.bark, { seg: 11, kind: CRAFT.mache, crease: 0.4 }));
        for (const s of [-1, 1]) p.ink(C.woodLight, { kind: KIND.wood }).at(s * 1.41, y, z, { ry: (s * Math.PI) / 2 }, (q) => q.disc(0.23, 12, { up: false }));
      }
      K.snowOn(2.6, 0.5, 0.14, { y: 1.38 });
      K.dot(1.3, 0.8);
      keep.push([x, u, 2]);
    }, ry);
    logs(-side * 6, 20, 0.5 * side);
    if (i === 0) {
      on(side * 11.5, 27, () => K.cottage(0, 0, side > 0 ? -1.1 : 1.1, { w: 5.4, d: 4.4, floors: 1, hue: 1, seed: 61 }));
      on(side * 7.6, 24, () => K.lamp(0, 0, 3.2, 1.1));
      keep.push([side * 11.5, 27, 4.6], [side * 7.6, 24, 1]);
      p.at(0, 0, at(38), 0, () => K.gateway('SPECIALSTRÄCKA', { w: 11, y: 5.2, h: 1.2 }));
      keep.push([5.5, 38, 1], [-5.5, 38, 1]);
    } else if (i === 1) {
      on(-side * 9.4, 13, () => K.tent(0, 0, side > 0 ? 1 : -1, { w: 4.4, d: 3.6 }));
      on(-side * 6.4, 15, () => K.lamp(0, 0, 3, 0.9));
      keep.push([-side * 9.4, 13, 3.6], [-side * 6.4, 15, 1]);
      on(side * 5.8, 38, () => K.snowman({ x: 0, y: 0, z: 0, ry: 0.4, s: 1.1 }));
    } else {
      on(-side * 11, 9, () => K.cottage(0, 0, side > 0 ? 1.2 : -1.2, { w: 4.6, d: 4, floors: 2, hue: 5, seed: 67, roof: 'front' }));
      keep.push([-side * 11, 9, 4.4]);
      p.at(0, 0, at(30), 0, () => {
        K.pole(-5.6, 0, 5.8, { r: 0.11, bead: C.gold });
        K.pole(5.6, 0, 5.8, { r: 0.11, bead: C.gold });
        K.bunting([-5.6, 5.7, 0], [5.6, 5.7, 0], { sag: 0.9, size: 0.62 });
      });
      on(side * 6.4, 26, () => K.lamp(0, 0, 3.2, 1));
      keep.push([side * 6.4, 26, 1], [5.6, 30, 0.8], [-5.6, 30, 0.8]);
    }
    const free = (x, z) => Math.abs(x) > 6.2 && z < z1 - 0.9 && z > z0 + 0.9 && keep.every(([a, u, r]) => Math.hypot(a - x, at(u) - z) > r + 0.5);
    for (const s of [-1, 1]) {
      const span = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
      K.forest([...span(6.2, 12), z0, z1], 13, { free, s: [0.7, 1.25], seed: 5 + i * 2 + s, y: woods });
      K.forest([...span(12, 30), z0, z1], 19, { free, s: [1.2, 2], seed: 25 + i * 2 + s, y: woods, lod: 1 });
    }
    for (let k = 0; k < 2; k++) on(side * (k ? -1 : 1) * 7.4, 5 + k * 32, () => K.twigs(0, 0, 1.15, { k: (i + k) % 3 }));
  }

  // the mountain at the far end, which stands still
  p.chunk('far');
  p.at(0, 0, TUNNEL, 0, () => {
    K.portal(0, 0, { w: 10, h: 5.6, deep: 3 });
    for (const s of [-1, 1]) {
      K.layers(s * 30, -5, { rx: 24, rz: 13, h: 19, n: 15, seed: 4 + s });
      K.layers(s * 62, -2, { rx: 26, rz: 16, h: 13, n: 11, seed: 9 + s });
    }
    K.layers(0, -18, { rx: 26, rz: 12, h: 27, n: 19, seed: 2 });
  });
  p.chunk('main');
  S.sky({ r: 190, h: 100, arc: 2.6, y: -12, z: 20, seed: 9 });
  S.hang([[-27, 17, -72, 2], [-13, 21, -84, 1.6, 'white'], [15, 18.6, -76, 1.8], [30, 20, -84, 2.8, 'moon'], [-42, 21, -84, 1.7, 'white'], [44, 15, -78, 1.7]], { top: 40 });
}

class PaceNotes {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    this.seq = this.makeStage(this.T.start);
    this.round = 0;
    this.len = 0;
    this.phase = 'intro';
    this.flashK = 0;
    this.flash = null;
    this.players = ctx.players.map((p) => ({ p, lives: this.T.lives, got: 0, state: 'ok', outRound: null, best: 0, time: 0, notes: 0, roundTime: null }));
    const { scene, camera, stage } = makeSet({
      sim: ctx.sim,
      box: [-36, 36, NEAR - LOOP, NEAR],
      loop: true,
      floor: woods,
      sun: { size: 21, elev: 42, target: [0, 0, -8] },
      pool: [0, -22, 46, 74],
      lens: { near: [0.4, 1.1], far: [0.9, 0.5] },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    this.road = { scroll: 0, speed: 8 };
    if (!ctx.sim) this.buildWorld();
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 160 });
    const hero = { id: 'stage', name: '', color: palette.brand[600], car: { ...defaultCar(palette.brand[600], 0), type: 'estate', number: 7 } };
    this.car = createCar(hero, { label: false });
    this.car.userData.ground = 0; // (it jumps)
    this.car.position.set(0, 0, 0);
    scene.add(this.car);
    this.carFx = { lean: 0, jump: 0, yaw: 0, brake: 0, spin: 0 };
    camera.position.set(0, 3.4, 7.5);
    camera.lookAt(0, 1.2, -6);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  /** A fresh stage of n notes; never three of the same in a row (it reads as one long note). */
  makeStage(n) {
    const seq = [];
    for (let i = 0; i < n; i++) {
      let k = Math.floor(Math.random() * 4);
      if (i >= 2 && seq[i - 1] === k && seq[i - 2] === k) k = (k + 1 + Math.floor(Math.random() * 3)) % 4;
      seq.push(k);
    }
    return seq;
  }

  buildWorld() {
    const { scene, stage } = this;
    const { C } = stage;
    buildWoods(stage);
    stage.finish();
    this.tiles = Array.from({ length: TILES }, (_, i) => scene.getObjectByName(`tile${i}`));
    this.flakes = stage.snow([-15, 15, 0, 13, -34, 8], 170, { drift: [0.5, -1.5, 8] });
    stage.focus.set(0, 0.8, -1.4);
    // The co-driver's notes on boards that spring up beside the road
    const bent = (r, n = 12) => Array.from({ length: n + 1 }, (_, i) => [Math.cos((i / n) * Math.PI) * r, 0.16 + Math.sin((i / n) * Math.PI) * r]);
    const arrows = {
      crest: [[0, 0.6], [-0.68, -0.42], [-0.24, -0.42], [0, -0.06], [0.24, -0.42], [0.68, -0.42]],
      left: [[-0.72, 0], [-0.06, -0.6], [-0.06, -0.25], [0.68, -0.25], [0.68, 0.25], [-0.06, 0.25], [-0.06, 0.6]],
      right: [[0.72, 0], [0.06, 0.6], [0.06, 0.25], [-0.68, 0.25], [-0.68, -0.25], [0.06, -0.25], [0.06, -0.6]],
      hairpin: [[0.58, -0.62], [0.58, 0.16], ...bent(0.58).slice(1, -1), [-0.58, 0.16], [-0.58, -0.08], [-0.82, -0.08], [-0.42, -0.62], [-0.02, -0.08], [-0.26, -0.08], [-0.26, 0.16], ...bent(0.26).slice(1, -1).reverse(), [0.26, 0.16], [0.26, -0.62]],
    };
    this.signs = NOTES.map((n) => stage.solid((p, K) => {
      for (const s of [-1, 1]) K.rod([s * 0.62, -0.1, -0.05], [s * 0.62, 1.5, -0.05], 0.075, C.woodLight, { seg: 8, kind: KIND.wood });
      p.at(0, 2.2, 0, 0, () => {
        K.block(2.2, 2.2, 0.16, C.woodDark, { y: -1.1, bevel: 0.06, kind: KIND.wood });
        K.block(2, 2, 0.1, n.color, { y: -1, z: 0.07, bevel: 0.03, gloss: 0.35 });
        // (cut() wants its outline turning the same way for all of them)
        const line = arrows[n.id];
        const area = line.reduce((a, [x, y], i) => a + x * line[(i + 1) % line.length][1] - y * line[(i + 1) % line.length][0], 0);
        K.upright(area > 0 ? line : [...line].reverse(), 0.16, 0.1, '#ffffff', { edge: '#e7ddcf', glow: 0.25 });
      });
    }, { parent: null }));
    this.liveSigns = [];
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl, extra = {}) {
    let phase = pl.state === 'out' ? 'out' : this.phase === 'input' ? (pl.state === 'ok' ? 'input' : 'wait') : 'watch';
    let text = '';
    if (pl.state === 'out') text = `Slut på liv · ${pl.best} noter`;
    else if (this.phase === 'watch') text = 'Lyssna på kartläsaren…';
    else if (this.phase === 'input') text = pl.state === 'done' ? 'Klockrent! ✓' : pl.state === 'miss' ? 'Fel not! Ett ♥ borta' : `Din tur! ${this.len} noter`;
    else if (this.phase === 'intro') text = 'Gör dig redo…';
    return { screen: 'mg', controls: 'notes', name: 'Kartläsaren', phase, round: this.round, len: this.len, got: pl.got, lives: pl.lives, maxLives: this.T.lives, text, flash: this.flash, flashK: this.flashK, rev: `r${this.round}`, ...extra };
  }

  view(p) {
    return this.phoneView(this.players.find((x) => x.p === p));
  }

  syncAll() {
    for (const pl of this.players) this.ctx.setView(pl.p, this.phoneView(pl));
  }

  input(p, msg) {
    if (msg.t !== 'note' || this.phase !== 'input' || msg.round !== this.round) return;
    const pl = this.players.find((x) => x.p === p);
    if (!pl || pl.state !== 'ok') return;
    const n = Number(msg.n);
    if (!(n >= 0 && n < 4)) return;
    const want = this.seq[pl.got];
    if (n === want) {
      pl.got++;
      pl.notes++;
      if (pl.got >= this.len) {
        pl.state = 'done';
        pl.roundTime = this.ctx.engine.time - this.inputAt;
        pl.time += pl.roundTime;
        pl.best = this.len;
        this.ctx.sfx.ding();
        this.ctx.feel(p, 'Klockrent!', 'great');
      } else this.ctx.sfx.tok(4 - Math.min(5, pl.got * 0.6)); // (higher and higher, whichever note it was)
    } else {
      pl.state = 'miss';
      pl.lives--;
      this.ctx.sfx.buzz();
      this.ctx.sfx.whoosh();
      this.ctx.feel(p, pl.lives > 0 ? 'Fel not!' : 'Ute!', pl.lives > 0 ? 'bad' : 'out');
      if (!this.carFx.spin) this.carFx.spin = 1; // round it goes
      this.ctx.float?.(this.car.position, `${esc(p.name)}: fel not!`, palette.flag.red);
      if (pl.lives <= 0) {
        pl.state = 'out';
        pl.outRound = this.round;
        pl.outGot = pl.got;
      }
    }
    this.ctx.setView(p, this.phoneView(pl));
  }

  // ------------------------------------------------------------------ flow

  async play() {
    const { engine, sfx, hud } = this.ctx;
    const T = this.T;
    this.running = true;
    const alive = () => this.players.filter((pl) => pl.state !== 'out');
    for (this.len = T.start; this.len <= T.maxLen; this.len += this.len >= 6 ? 2 : 1) {
      this.round++;
      this.seq = this.makeStage(this.len);
      for (const pl of alive()) {
        pl.state = 'ok';
        pl.got = 0;
        pl.roundTime = null;
      }
      // The co-driver reads the stage
      this.phase = 'watch';
      this.flash = null;
      this.syncAll();
      this.hud();
      await engine.wait(0.45);
      const gap = Math.max(T.gapMin, T.gap0 - (this.len - T.start) * 0.04);
      for (let i = 0; i < this.len; i++) {
        const n = this.seq[i];
        this.callNote(n, i);
        this.flash = n;
        this.flashK++;
        this.syncAll();
        this.hud(i + 1);
        await engine.wait(gap);
      }
      this.flash = null;
      // Everyone repeats it at once, from memory: the boards fall over
      this.phase = 'input';
      for (const s of this.liveSigns || []) s.userData.fall ??= 0;
      this.inputAt = engine.time;
      sfx.whistle();
      hud.countdown('KÖR!');
      this.syncAll();
      const limit = 1.5 + this.len * T.perNote;
      while (engine.time - this.inputAt < limit && alive().some((pl) => pl.state === 'ok')) {
        this.hud();
        await engine.wait(0.05);
        if (engine.time - this.inputAt > 0.6) hud.countdown('');
      }
      hud.countdown('');
      // Too slow counts as a wrong note
      for (const pl of alive())
        if (pl.state === 'ok') {
          pl.lives--;
          pl.state = 'miss';
          this.ctx.feel(pl.p, pl.lives > 0 ? 'För långsam!' : 'Ute!', pl.lives > 0 ? 'bad' : 'out');
          if (pl.lives <= 0) {
            pl.state = 'out';
            pl.outRound = this.round;
            pl.outGot = pl.got;
          }
        }
      // If the whole field went out together, they all get a reprieve on that stage
      const outNow = this.players.filter((pl) => pl.outRound === this.round);
      if (outNow.length && outNow.length === alive().length + outNow.length && this.players.length > 1) {
        for (const pl of outNow) {
          pl.state = 'miss';
          pl.lives = 1;
          pl.outRound = null;
        }
        hud.countdown('Ny chans!');
      }
      this.phase = 'result';
      this.syncAll();
      this.hud();
      const done = this.players.filter((pl) => pl.state === 'done');
      if (done.length) sfx.lucky();
      else sfx.lose();
      await engine.wait(0.95);
      hud.countdown('');
      if (alive().length <= (this.players.length > 1 ? 1 : 0)) break;
    }
    this.running = false;
    this.phase = 'end';
    // Rank: survivors first, then how far you got; total time breaks ties.
    const results = rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        value: (pl.state !== 'out' ? 1e6 : 0) + pl.best * 1000 + (pl.state === 'out' ? pl.outGot * 50 : 0) + (pl.lives * 100) - Math.min(99, pl.time),
        label: pl.state !== 'out' ? `Klarade sig · ${pl.best} noter` : `${pl.best} noter · ute på sträcka ${pl.outRound}`,
      })),
      true,
    );
    const win = results.find((r) => r.place === 0);
    if (win) this.confetti.burst(this.car.position.clone().setY(2), [palette.gold[400], palette.ivory, this.players.find((x) => x.p.id === win.id).p.color]);
    this.syncAll();
    return results;
  }

  callNote(n, i) {
    const { sfx } = this.ctx;
    sfx.note?.(n);
    const fx = this.carFx;
    if (n === 0) fx.jump = 1;
    else if (n === 1) fx.yaw = 1;
    else if (n === 2) fx.yaw = -1;
    else fx.brake = 1;
    if (this.signs) {
      const s = this.signs[n].clone();
      s.position.set(n === 1 ? -4.6 : n === 2 ? 4.6 : i % 2 ? 4.6 : -4.6, 0.3, -24);
      s.scale.setScalar(0.01);
      s.userData.age = 0;
      this.scene.add(s);
      this.liveSigns.push(s);
    }
  }

  hud(shown = null) {
    const watch = this.phase === 'watch';
    const call = watch && shown ? NOTES[this.seq[shown - 1]] : null;
    this.ctx.hud.mg(`
      <div class="mg-big"><small>STRÄCKA ${this.round} · ${this.len} NOTER</small>${call ? `<span style="color:${onDark(call.color)}">${call.icon} ${call.label}</span>` : watch ? 'LYSSNA…' : this.phase === 'input' ? 'UPPREPA!' : '&nbsp;'}</div>
      <div class="mg-scores">${this.players
        .map((pl) => {
          const dots = this.phase === 'input' || this.phase === 'result' ? `<span class="pn-dots ${this.len > 8 ? 'many' : ''}">${Array.from({ length: this.len }, (_, i) => `<i class="${i < pl.got ? 'on' : ''}"></i>`).join('')}</span>` : '';
          const st = pl.state === 'out' ? 'UTE' : pl.state === 'done' ? '✓' : pl.state === 'miss' ? '✕' : '';
          return `<div class="mg-score ${pl.state === 'out' ? 'out' : ''}" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b class="pn-lives">${'♥'.repeat(Math.max(0, pl.lives))}</b>${dots}<b>${st}</b></div>`;
        })
        .join('')}</div>`);
  }

  animate(dt, t) {
    const fx = this.carFx;
    const sp = this.away != null ? 0 : this.phase === 'watch' ? 9 : 5;
    this.road.speed += (sp - this.road.speed) * Math.min(1, dt * 2);
    const v = this.road.speed * (1 - fx.brake * 0.6);
    this.road.scroll += v * dt;
    if (this.tiles) {
      const gone = this.road.scroll % LOOP;
      this.stage.roll(gone);
      // (a tile that has gone by starts again at the far end)
      this.tiles.forEach((tile, i) => (tile.position.z = gone > TILE * (i + 1) ? gone - LOOP : gone));
      this.flakes[2] = v * 0.8;
      for (const s of this.liveSigns) {
        s.position.z += v * dt;
        const k = Math.min(1, (s.userData.age += dt) / 0.42);
        s.scale.setScalar(1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2);
        s.rotation.y = (1 - k) * 2.2;
        if (s.userData.fall != null) {
          const f = Math.min(1, (s.userData.fall += dt * 2.6));
          s.rotation.x = -Math.PI * 0.49 * (f < 0.8 ? (f / 0.8) ** 2 : 1 - Math.sin(((f - 0.8) / 0.2) * Math.PI) * 0.06);
        }
      }
      for (const s of this.liveSigns.filter((x) => x.position.z > 9)) this.scene.remove(s);
      this.liveSigns = this.liveSigns.filter((x) => x.position.z <= 9);
    }
    fx.jump = Math.max(0, fx.jump - dt * 2.2);
    fx.yaw *= Math.exp(-dt * 3.5);
    fx.brake = Math.max(0, fx.brake - dt * 1.8);
    fx.spin = Math.max(0, fx.spin - dt * 1.15);
    const c = this.car;
    c.position.y = Math.sin(fx.jump * Math.PI) * 0.9;
    c.rotation.x = -Math.sin(fx.jump * Math.PI * 2) * 0.12 * fx.jump + fx.brake * 0.06;
    c.position.x = -fx.yaw * 1.2 * Math.sin(Math.min(1, Math.abs(fx.yaw)) * Math.PI / 2);
    const round = 1 - fx.spin * fx.spin * (3 - 2 * fx.spin);
    c.rotation.y = Math.PI + fx.yaw * 0.5 + (fx.brake > 0.3 ? Math.sin(t * 20) * 0.04 : 0) + (fx.spin ? round * Math.PI * 2 : 0);
    if (fx.spin) c.position.x += Math.sin(round * Math.PI * 2) * 1.1;
    if (this.away != null) c.position.z = -((this.away += dt) ** 2) * 15;
    if (c.userData.state) c.userData.state.moving = this.away != null ? 1 : Math.min(1, v / 9);
    c.userData.tick?.(dt, t);
    if ((Math.abs(fx.yaw) > 0.3 || fx.brake > 0.3 || fx.spin > 0.1) && Math.random() < dt * 30) this.fx.emit({ pos: { x: c.position.x, y: 0.2, z: 1.2 }, vel: { x: 0, y: 1, z: 3 }, spread: 0.8, color: '#f3ede2', size: 0.6, grow: 2.4, life: 0.8 });
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  /** The stage car drives on, and the winners come up the road in their own. */
  victory(winners) {
    this.away = 0;
    return winners.map((p, i) => {
      const car = createCar(p, { label: false });
      car.position.set((i - (winners.length - 1) / 2) * 3, 0, -1 - (i % 2) * 1.6);
      car.rotation.y = Math.PI;
      car.userData.enter = 13;
      this.scene.add(car);
      return car;
    });
  }

  labState() {
    return {
      scores: Object.fromEntries(this.players.map((pl) => [pl.p.id, pl.notes + pl.lives * 0.1])),
      out: this.players.filter((pl) => pl.state === 'out').map((pl) => pl.p.id),
    };
  }

  labExtra() {
    return { reached: this.len, rounds: this.round, best: Math.max(...this.players.map((pl) => pl.best)) };
  }

  dispose() {
    this.offAnim?.();
  }
}

/** Bot co-driver: a memory span that depends on skill, and quick-ish fingers. */
function bot(game, p, skill, rng) {
  const span = 4.6 + skill * 3.6 + (rng() - 0.5) * 1.2;
  let plan = null;
  let seenRound = -1;
  return {
    step(dt, t, view, send) {
      const pl = game.players.find((x) => x.p === p);
      if (game.phase !== 'input' || pl.state !== 'ok') return;
      if (seenRound !== game.round) {
        seenRound = game.round;
        // decide now which note (if any) this bot will fumble
        const len = game.len;
        let slip = -1;
        for (let i = 0; i < len; i++) {
          const over = Math.max(0, i + 1 - span);
          if (rng() < 0.012 + over * 0.16) {
            slip = i;
            break;
          }
        }
        plan = { i: 0, slip, next: t + 0.45 + (1 - skill) * 0.4 + rng() * 0.2 };
      }
      if (t < plan.next) return;
      const want = game.seq[plan.i];
      const n = plan.i === plan.slip ? (want + 1 + Math.floor(rng() * 3)) % 4 : want;
      send({ t: 'note', n, round: game.round });
      plan.i++;
      plan.next = t + 0.22 + (1 - skill) * 0.22 + rng() * 0.12;
    },
  };
}

export default {
  id: 'pace-notes',
  name: 'Kartläsaren',
  ownStart: false,
  howTo:
    'Kartläsaren läser upp sträckan: KRÖN, VÄNSTER, HÖGER, HÅRNÅL. Titta på bilen, lyssna på noterna och tryck dem sedan i samma ordning på mobilen. Varje sträcka är ny och längre. Fel not eller slut på tid kostar ett liv. Sista förare kvar vinner!',
  controlsText: 'Upprepa noterna på de fyra knapparna',
  create: (ctx) => new PaceNotes(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const best = ok.map((r) => r.extra.best);
    return [{ name: 'longest stage', value: best.length ? best.reduce((a, x) => a + x, 0) / best.length : null, lo: 6, hi: 9, softLo: 5, softHi: 11, weight: 0.5 }];
  },
  labGoals: { tension: false, duration: [30, 70] },
};
