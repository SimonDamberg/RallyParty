import * as THREE from 'three';
import { inkOn, rankBy, makeConfetti, makeParticles } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { defaultCar } from '../../shared/constants.js';
import { BRASS, CARD, KIND, makeSet } from '../world/model/stage.js';
import { rng } from '../world/nye/util.js';
import { count, num } from '../../shared/svenska.js';

// lab:tuning:start
const TUNING = {
  rounds: 4,
  answer: 9,
  bullseye: 0.015,
  bonus: 2,
};
// lab:tuning:end
const RANGES = { rounds: [3, 5], answer: [6, 13], bullseye: [0.01, 0.05], bonus: [0, 4] };

const POINTS = [5, 3, 2, 1, 0, 0];
const GAP = 30; // metres between the speed-trap gantries

/** The question kinds. Each builds its own little set on the TV and knows the true answer. */
const KINDS = {
  speed: {
    prompt: 'Hur fort körde bilen? (km/h)',
    mode: 'slider',
    min: 50,
    max: 350,
    step: 5,
    unit: 'km/h',
    watch: 6.2,
    pick: () => 80 + Math.round(Math.random() * 44) * 5,
  },
  coins: {
    prompt: 'Hur många mynt ligger i högen?',
    mode: 'slider',
    min: 0,
    max: 200,
    step: 1,
    unit: 'mynt',
    watch: 5.2,
    pick: () => 25 + Math.floor(Math.random() * 126),
  },
  corner: {
    prompt: 'Hur många grader svänger kurvan?',
    mode: 'slider',
    min: 0,
    max: 180,
    step: 1,
    unit: 'grader',
    watch: 4,
    pick: () => 25 + Math.floor(Math.random() * 136),
  },
  stopwatch: {
    prompt: '',
    mode: 'stopwatch',
    min: 0,
    max: 15,
    step: 0.01,
    unit: 's',
    watch: 2.2,
    pick: () => Math.round((4 + Math.random() * 5) * 10) / 10,
  },
  laps: {
    prompt: 'Hur många varv körde GULDBILEN?',
    mode: 'slider',
    min: 0,
    max: 20,
    step: 1,
    unit: 'varv',
    watch: 0, // set by the lap count
    pick: () => 5 + Math.floor(Math.random() * 7),
  },
};

/**
 * Photo Finish: quick-fire estimation. A car blasts through a speed trap, coins pour into a
 * pile, a corner appears, a blind stopwatch, a car laps a mini oval. Everyone answers at once
 * on their phone; closest scores most, a bullseye scores a bonus. The reveal is the fun.
 */
class PhotoFinish {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const kinds = Object.keys(KINDS).sort(() => Math.random() - 0.5).slice(0, this.T.rounds);
    this.qs = kinds.map((kind, i) => ({ k: i + 1, kind, ...KINDS[kind], truth: KINDS[kind].pick() }));
    if (this.qs.some((q) => q.kind === 'stopwatch')) {
      const q = this.qs.find((x) => x.kind === 'stopwatch');
      q.prompt = `Stoppa klockan på exakt ${num(q.truth, 1)} sekunder`;
    }
    this.q = null;
    this.phase = 'intro';
    this.players = ctx.players.map((p) => ({ p, points: 0, err: 0, answer: null, locked: false, started: false, bulls: 0 }));
    const { scene, camera, stage } = makeSet({ sim: ctx.sim });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    stage.finish();
    this.updaters = [];
    // every question has a little set of its own, all of them built before the first one
    if (!ctx.sim) for (const q of this.qs) SETS[q.kind](this, q);
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 120 });
    if (!ctx.sim) this.show(this.qs[0]);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  // ------------------------------------------------------------------ sets

  heroCar(color = palette.brand[600], type = 'f1', number = 1) {
    return createCar({ id: 'pf', name: '', color, car: { ...defaultCar(color, 0), type, number } }, { label: false });
  }

  /** Put up the set of a question and point the camera at it. */
  show(q) {
    this.stage.put(q.set);
    const [at, to] = q.set.view;
    this.camera.position.set(...at);
    this.camera.lookAt(...to);
  }

  /** The winners drive onto the last set in cars of their own. */
  victory(winners) {
    const { set } = this.q;
    for (const o of set.toys || []) o.visible = false;
    this.updaters = [];
    const [x, z, dir] = set.spot;
    return winners.map((p, i) => {
      const car = createCar(p, { label: false });
      const side = (i - (winners.length - 1) / 2) * 2.6;
      car.position.set(x + Math.cos(dir) * side, 0.05, z - Math.sin(dir) * side);
      car.rotation.y = dir;
      car.userData.enter = 14;
      set.group.add(car);
      return car;
    });
  }

  buildSet(q) {
    this.updaters = [];
    if (q.kind === 'speed') {
      q.pass = 70 / (q.truth / 3.6) + 0.4;
      q.watch = q.pass * 2 + 0.6;
    } else if (q.kind === 'laps') {
      q.period = 0.9 + Math.random() * 0.5;
      q.watch = q.truth * q.period + 1.2;
    }
    if (this.ctx.sim) return;
    this.show(q);
    q.start(this);
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl) {
    const q = this.q;
    if (!q) return { screen: 'mg', controls: 'estimate', name: 'Målfoto', k: 0, mode: 'slider', phase: 'watch', min: 0, max: 1, step: 1, unit: '', prompt: 'Gör dig redo…', text: '', rev: 'q0' };
    let text = '';
    if (this.phase === 'watch') text = q.mode === 'stopwatch' ? 'Gör dig redo…' : 'Titta noga…';
    else if (this.phase === 'answer') text = pl.locked ? 'Svaret är låst!' : q.mode === 'stopwatch' ? 'Tryck START, och STOPP i rätt ögonblick' : 'Dra och lås svaret';
    else if (this.phase === 'reveal') text = pl.roundText || '';
    return { screen: 'mg', controls: 'estimate', name: 'Målfoto', k: q.k, mode: q.mode, phase: pl.locked && this.phase === 'answer' ? 'locked' : this.phase, min: q.min, max: q.max, step: q.step, unit: q.unit, prompt: q.prompt, blindAfter: 1.5, text, rev: `q${q.k}` };
  }

  view(p) {
    return this.phoneView(this.players.find((x) => x.p === p));
  }

  syncAll() {
    for (const pl of this.players) this.ctx.setView(pl.p, this.phoneView(pl));
  }

  input(p, msg) {
    if (msg.t !== 'est' || !this.q || msg.k !== this.q.k) return;
    const pl = this.players.find((x) => x.p === p);
    if (!pl || pl.locked) return;
    const q = this.q;
    if (msg.started && q.mode === 'stopwatch' && this.phase === 'answer') {
      pl.started = true;
      return;
    }
    const v = Number(msg.value);
    if (!Number.isFinite(v)) return;
    if (q.mode === 'stopwatch' && this.phase !== 'answer') return;
    if (this.phase !== 'answer' && this.phase !== 'watch') return;
    pl.answer = Math.min(q.max, Math.max(q.min, v));
    if (msg.lock && this.phase === 'answer') {
      pl.locked = true;
      this.ctx.sfx.click();
      this.ctx.setView(p, this.phoneView(pl));
    }
  }

  // ------------------------------------------------------------------ flow

  async play() {
    const { engine, sfx } = this.ctx;
    this.running = true;
    for (const q of this.qs) {
      this.q = q;
      for (const pl of this.players) {
        pl.answer = q.mode === 'stopwatch' ? null : Math.round((q.min + q.max) / 2 / q.step) * q.step;
        pl.locked = false;
        pl.started = false;
        pl.roundText = '';
      }
      this.buildSet(q);
      this.phase = 'watch';
      this.syncAll();
      this.hud();
      sfx.whoosh();
      await engine.wait(q.watch);
      this.phase = 'answer';
      this.answerAt = engine.time;
      sfx.whistle();
      this.syncAll();
      const limit = q.mode === 'stopwatch' ? q.truth + 6 : this.T.answer;
      while (engine.time - this.answerAt < limit && !this.players.every((pl) => pl.locked)) {
        this.hud();
        await engine.wait(0.1);
      }
      // Reveal: pins on the scale, then the true answer drops in
      this.phase = 'reveal';
      const errs = this.players.map((pl) => ({ pl, e: pl.answer == null ? Infinity : Math.abs(pl.answer - q.truth) }));
      const ranked = rankBy(errs.map((x) => ({ id: x.pl.p.id, value: x.e })), false);
      const range = q.max - q.min;
      for (const x of errs) {
        const place = ranked.find((r) => r.id === x.pl.p.id).place;
        let pts = Number.isFinite(x.e) ? POINTS[place] ?? 0 : 0;
        const bulls = Number.isFinite(x.e) && x.e <= (q.mode === 'stopwatch' ? 0.1 : Math.max(q.step / 2, range * this.T.bullseye));
        if (bulls) {
          pts += this.T.bonus;
          x.pl.bulls++;
        }
        x.pl.points += pts;
        x.pl.err += Number.isFinite(x.e) ? Math.min(1, x.e / range) : 1;
        x.pl.lastPts = pts;
        x.pl.lastBulls = bulls;
        x.pl.roundText = x.pl.answer == null ? `Inget svar · det var ${fmt(q, q.truth)}` : `${bulls ? 'MITT I PRICK! ' : ''}Du: ${fmt(q, x.pl.answer)} · Rätt: ${fmt(q, q.truth)} · +${pts}`;
      }
      this.syncAll();
      this.revealK = 0;
      sfx.reveal();
      this.hud();
      await engine.wait(0.9);
      this.revealK = 1;
      sfx.ding();
      if (errs.some((x) => x.pl.lastBulls)) sfx.fanfare();
      for (const { pl } of errs) this.ctx.feel(pl.p, pl.lastBulls ? 'Mitt i prick!' : pl.lastPts ? `+${pl.lastPts}` : 'Åt skogen!', pl.lastBulls ? 'great' : pl.lastPts ? 'good' : 'bad');
      this.hud();
      await engine.wait(2.6);
      this.revealK = null;
    }
    this.running = false;
    this.phase = 'end';
    // Level on points: whoever was closer all in all wins, and the card says so.
    const level = (pl) => this.players.some((o) => o !== pl && o.points === pl.points);
    const results = rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        value: pl.points * 1000 - pl.err * 100,
        label: `${pl.points} p${level(pl) ? ` · ${num((pl.err / this.qs.length) * 100, 1)} % fel` : pl.bulls ? ` · ${count(pl.bulls, 'fullträff', 'fullträffar')}` : ''}`,
      })),
      true,
    );
    return results;
  }

  hud() {
    const q = this.q;
    if (!q) return;
    const left = this.phase === 'answer' ? Math.max(0, (q.mode === 'stopwatch' ? q.truth + 6 : this.T.answer) - (this.ctx.engine.time - this.answerAt)) : null;
    let mid = '';
    if (this.phase === 'reveal') {
      const frac = (v) => (v - q.min) / (q.max - q.min);
      const pos = (v) => `${(frac(v) * 100).toFixed(2)}%`;
      // Close guesses are the norm: stack their labels in lanes so names never sit on top of each other
      const answered = this.players.filter((pl) => pl.answer != null).sort((a, b) => a.answer - b.answer);
      const laneEnd = [];
      const lanes = new Map();
      for (const pl of answered) {
        const x = frac(pl.answer);
        let k = laneEnd.findIndex((end) => x - end > 0.09);
        if (k < 0) k = laneEnd.length;
        laneEnd[k] = x;
        lanes.set(pl, k);
      }
      const pins = answered
        .map((pl) => `<i class="pf-pin ${pl.lastBulls ? 'bulls' : ''}" style="--c:${pl.p.color};--ink:${inkOn(pl.p.color)};--lane:${lanes.get(pl)};left:${pos(pl.answer)}"><b>${esc(pl.p.name)}</b><small>${fmt(q, pl.answer)}</small></i>`)
        .join('');
      // (the ends of the scale, unless somebody's answer is written there)
      const end = (k) => !answered.some((pl) => Math.abs(frac(pl.answer) - k) < 0.08);
      mid = `<div class="pf-scale" style="--lanes:${Math.max(0, laneEnd.length - 1)}">${end(0) ? `<span class="pf-min">${fmt(q, q.min)}</span>` : ''}${end(1) ? `<span class="pf-max">${fmt(q, q.max)}</span>` : ''}${pins}${this.revealK ? `<i class="pf-truth" style="left:${pos(q.truth)}"><b>${fmt(q, q.truth)}</b></i>` : ''}</div>`;
    } else if (this.phase === 'answer') {
      mid = `<div class="mg-row">${this.players.map((pl) => `<span class="mg-score ${pl.locked ? '' : 'out'}" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${pl.locked ? '🔒' : q.mode === 'stopwatch' && pl.started ? '⏱' : '…'}</b></span>`).join('')}</div>`;
    }
    this.ctx.hud.mg(`
      <div class="mg-big"><small>FRÅGA ${q.k} AV ${this.qs.length}${left != null ? ` · ${Math.ceil(left)} s` : ''}</small>${esc(q.prompt)}</div>
      ${mid}
      <div class="mg-scores">${[...this.players]
        .sort((a, b) => b.points - a.points)
        .map((pl) => `<div class="mg-score" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${pl.points}${this.phase === 'reveal' && this.revealK && pl.lastPts ? ` <em>+${pl.lastPts}</em>` : ''}</b></div>`)
        .join('')}</div>`);
  }

  animate(dt, t) {
    for (const u of this.updaters) u(dt, t);
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return { scores: Object.fromEntries(this.players.map((pl) => [pl.p.id, pl.points])), out: [] };
  }

  labExtra() {
    return { bulls: this.players.reduce((a, pl) => a + pl.bulls, 0), n: this.players.length, rounds: this.qs.length };
  }

  dispose() {
    this.offAnim?.();
  }
}

const fmt = (q, v) => (q.mode === 'stopwatch' ? `${num(v, 2)} s` : q.unit === 'grader' ? `${Math.round(v)}°` : `${Math.round(v)}${q.unit === 'km/h' ? ' km/h' : ''}`);

// -------------------------------------------------------------------- the sets
// Each draws its own little scene and leaves q.start(game), which sets it going.
const SETS = {
  /** A road through the village, with a trap at either end of a wooden ruler thirty metres long. */
  speed(game, q) {
    const { stage: S } = game;
    const { kit: K, pen: p, C } = S;
    const Z = 16.4; // the front edge of the board
    q.set = S.prepare({ box: [-44, 44, -36, 30], sun: { size: 27, elev: 46, target: [0, 0, 3] }, pool: [0, 0, 46, 38], lens: { near: [0.43, 1.4], far: [0.3, 1] }, focus: [0, 0.5, 0], view: [[0, 7.6, 40], [0, 3.6, 0]] }, () => {
      S.table(-1.7, 110);
      S.base([-42, 42, -36, Z], {});
      S.plate('MÅLFOTO', 0, -0.66, Z + 1.16, { h: 1, up: true });
      K.road(-42, 42, -4, 4, { along: 'x', lines: 0.4 });
      for (const z of [-4.36, 4.36]) K.blocks([-42, z], [42, z], { w: 0.6, h: 0.17, len: 1.5 });
      for (const [x, text] of [[-GAP / 2, 'FARTKAMERA'], [GAP / 2, 'MÅL']]) {
        K.stripe([x, -4], [x, 4], 0.4, 0.03, CARD);
        p.at(x, 0, 0, 0, () => {
          for (const z of [-5.1, 5.1]) p.at(0, 0, z, 0, () => {
            K.turned([[0.5, 0], [0.5, 0.18], [0.28, 0.32]], C.woodDark, { seg: 16, kind: KIND.wood });
            for (let k = 0; k < 9; k++) K.turned([[0.19, 0.25 + k * 0.66], [0.19, 0.25 + (k + 1) * 0.66]], k % 2 ? CARD : C.brand, { seg: 14, gloss: 0.5 });
            K.orb(0, 6.45, 0, 0.3, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 14 });
            K.dot(0.6, 0.85);
          });
          K.block(0.34, 0.42, 10.2, C.brand, { y: 5.7, bevel: 0.05, gloss: 0.4 });
          for (let k = 0; k < 16; k++) K.bulb(0, 6.2, -4.6 + k * 0.62, 0.085);
          p.at(0, 0, 5.45, 0, () => K.banner(text, { w: 7, h: 1.35, y: 5.3, legs: false }));
          for (let k = 0; k < 15; k++) K.bulb((k - 7) * 0.46, 6.78, 5.5, 0.09);
          // the camera that looks down at the line
          K.block(0.9, 0.62, 0.72, '#3a3436', { y: 4.98, bevel: 0.06, gloss: 0.4 });
          p.at(0, 5.1, 0.42, { rx: 1.9 }, () => K.turned([[0.24, 0], [0.27, 0.22], [0, 0.18]], BRASS, { seg: 16, kind: KIND.metal, gloss: 0.8 }));
          K.shine(0, 5.4, 0, { r: 9, power: 0.7 });
        });
      }
      K.ruler(0, 0, 7.5, 0, { len: GAP, w: 1.9 });
      K.slab(30, 1.9, 0.9, 0, 7.5);
      K.banner('30 m', { x: 0, z: 9.9, w: 3.2, h: 1, y: 0.1, bg: '#f0b92e', fg: '#4a1a10', legs: false });
      // the far side of the road
      K.hoarding([-41, -6.4], [41, -6.4], ['SÄG OMELETT', 'RALLYPARTY', 'LE!', 'FORTARE!']);
      K.grandstand(-9, -10.6, 0, 14);
      K.grandstand(9, -10.6, 0, 14);
      for (const [x, n] of [[-24, 9], [24, 9], [-34, 8], [34, 8]]) K.crowd(x, -8.6, { n, spread: 2, fz: 1, wave: 0.4 });
      for (const x of [-19, 0, 19]) K.flag(x, -8, { color: x ? C.brand : C.gold, h: 5, w: 1.9 });
      for (const x of [-29, -17.6, 17.6, 29]) K.lamp(x, -7.6, 3.6, 1);
      K.tent(-30, -13.4, 0.2, { w: 4.6, d: 3.4 });
      K.booth(29.6, -13, -0.2, 1);
      K.street([-41, -19.4], [-4, -19.4], { seed: 41, detail: 1 });
      K.street([3, -19.8], [41, -19.8], { seed: 44, detail: 1 });
      K.forest([-41, 41, -29, -23.5], 40, { s: [1, 1.8], lod: 1, seed: 14 });
      for (const [x, h] of [[-32, 9], [-9, 11], [16, 8.5], [37, 11]]) K.layers(x, -33, { rx: 15, rz: 7, h, n: Math.round(h * 1.2), seed: h });
      // the near side: nothing that rises into the camera's view of the road
      K.fence([[-41, 11.6], [-4, 11.6]]);
      K.fence([[4, 11.6], [41, 11.6]]);
      for (const x of [-18, 18]) K.crowd(x, 13.4, { n: 7, spread: 1.6, fz: -1, wave: 0, s: 0.92 });
      K.brush(-9.4, 13.8, 0.42);
      K.brush(10.6, 13.6, 0.36);
      K.pencil(-12.6, -1.7, 21, 0.06, { len: 13, r: 0.5 });
      K.tape(12, -1.7, 21.6, C.brand, { s: 1.3 });
      K.spool(16.4, -1.7, 22.4, '#2f6f86', { s: 0.9, lying: true, ry: 0.5 });
      S.sky({ r: 88, h: 64, y: -6, arc: 3.4 });
      S.hang([[-24, 15, -26, 1.4], [-10, 17.5, -28, 1.1, 'white'], [12, 16.4, -26, 1.3], [27, 17, -28, 1.7, 'moon']], { top: 40 });
    });
    const car = game.heroCar(palette.brand[600], 'f1', 44);
    car.rotation.y = Math.PI / 2;
    q.set.group.add(car);
    Object.assign(q.set, { toys: [car], spot: [0, 0, Math.PI / 2] });
    q.start = () => {
      const v = q.truth / 3.6;
      let t0 = 0;
      // two identical passes from off-screen left to off-screen right
      game.updaters.push((dt) => {
        t0 += dt;
        const pass = Math.floor(t0 / q.pass);
        const tt = (t0 % q.pass) - 0.2;
        car.visible = pass < 2;
        const was = car.position.x;
        car.position.x = -35 + tt * v;
        if (car.visible && was < -14 && car.position.x >= -14 && game.phase === 'watch') game.ctx.sfx.whoosh();
        if (car.userData.state) car.userData.state.moving = 1;
        car.userData.tick?.(dt, t0);
        if (car.visible && Math.abs(car.position.x) < 32 && Math.random() < dt * 40) game.fx.emit({ pos: { x: car.position.x - 1.2, y: 0.2, z: 0 }, vel: { x: -2, y: 0.8, z: 0 }, spread: 0.6, color: '#f4efe8', size: 0.55, grow: 2.2, life: 0.7 });
        // a flash at the line
        for (const x of [-GAP / 2, GAP / 2]) if (car.visible && (car.position.x - x) * (car.position.x - v * dt - x) < 0) {
          game.ctx.sfx.click();
          game.fx.emit({ pos: { x, y: 4.8, z: 0.8 }, vel: { x: 0, y: 0.4, z: 0 }, spread: 3, color: '#fff3c8', size: 0.5, grow: 1, life: 0.5, count: 9, additive: true });
        }
      });
    };
  },

  /** A dish on the work bench that the coins pour into, watched by peg dolls and a china pig. */
  coins(game, q) {
    const { stage: S } = game;
    const { kit: K, pen: p, C } = S;
    q.set = S.prepare({ box: [-19, 19, -17, 11], sun: { size: 13, elev: 50, target: [0, 0, -2] }, pool: [0, -1, 19, 15], lens: { near: [0.3, 1.2], far: [0.5, 1] }, focus: [0, 0.8, 0], view: [[0, 8.3, 10.6], [0, 0.9, -0.5]] }, () => {
      S.table(0, 60);
      K.turned([[0, 0.02], [4.2, 0.02], [4.7, 0.1], [5.2, 0.42], [5.3, 0.6], [5.16, 0.66], [4.98, 0.56], [4.5, 0.26], [4.36, 0.24]], C.woodLight, { seg: 64, kind: KIND.wood, gloss: 0.5, crease: 0.7 });
      p.ink(C.brand, { kind: KIND.snow }).disc(4.42, 56, { y: 0.25 });
      p.ink('#e8c070', { gloss: 0.4 }).sheet(56, [0, 1], (u, v) => [Math.cos(u * 6.2832) * (v ? 4.02 : 4.12), 0.258, -Math.sin(u * 6.2832) * (v ? 4.02 : 4.12)]);
      K.dot(5.6, 0.9);
      // the pig
      p.at(-6.9, 0, -4.6, 0.7, () => {
        const pink = '#e79a94';
        const o = { gloss: 0.85, seg: 26 };
        p.at(0, 1.75, 0, { rz: -Math.PI / 2 }, () => K.turned([[0, -2.1], [0.75, -1.95], [1.35, -1.2], [1.55, -0.1], [1.4, 0.95], [1.05, 1.6], [0.62, 1.9]], pink, { ...o, crease: 9 }));
        p.at(1.86, 1.75, 0, { rz: -Math.PI / 2 }, () => K.turned([[0.62, 0], [0.62, 0.34], [0.5, 0.42], [0, 0.42]], '#f0b0a8', o));
        for (const s of [-1, 1]) {
          K.orb(2.28, 1.78, s * 0.2, 0.1, '#7d3b3b', { seg: 8 });
          K.orb(1.42, 2.36, s * 0.66, 0.13, '#2a2228', { seg: 10, gloss: 0.9 });
          p.at(0.95, 2.85, s * 0.72, { rx: s * 0.4, rz: -0.35 }, () => K.turned([[0.42, 0], [0.26, 0.4], [0, 0.72]], pink, { ...o, seg: 12 }));
          for (const x of [-0.9, 0.85]) p.at(x, 0, s * 0.72, 0, () => K.turned([[0.34, 0], [0.4, 0.3], [0.44, 0.8]], pink, { ...o, seg: 14 }));
          // painted flowers
          p.at(-0.15, 1.95, s * 1.51, s > 0 ? 0 : Math.PI, () => {
            for (let k = 0; k < 6; k++) p.ink(CARD, { gloss: 0.7 }).at(Math.cos(k * 1.047) * 0.24, Math.sin(k * 1.047) * 0.24, 0.02, 0, (g) => g.disc(0.14, 10, { up: false }));
            p.ink('#e6b04e', { gloss: 0.7 }).at(0, 0, 0.035, 0, (g) => g.disc(0.13, 10, { up: false }));
          });
        }
        p.ink('#5a2a2a').box(0.95, 0.03, 0.16, { x: -0.1, y: 3.285 });
        p.ink(pink, { gloss: 0.85 }).tube(Array.from({ length: 16 }, (_, k) => [-2.1 - k * 0.035, 1.9 + Math.sin(k * 0.8) * 0.16, Math.cos(k * 0.8) * 0.16]), 0.07, 7);
        K.dot(2, 0.95);
      });
      // people, workshop things
      K.crowd(-3, -7, { n: 7, spread: 1.4, fx: 0.4, fz: 1, wave: 0.3 });
      K.crowd(3.6, -7.2, { n: 8, spread: 1.5, fx: -0.4, fz: 1, wave: 0.3 });
      K.jar(7.6, 0, -6.4, { s: 0.92 });
      K.mug(11, 0, -3.6, { ry: 0.6, s: 1 });
      K.spool(-10.6, 0, -1.2, '#2f6f86', { s: 0.9 });
      K.pencil(8.6, 0, 1.2, 1.35, { len: 7 });
      K.button(-7.7, 0, 1.1, '#2f6f86', 0.9);
      K.button(-8.6, 0, 2.3, '#e6b04e', 0.7);
      K.button(7.1, 0, 4, C.brand, 0.8);
      K.paintPot(0.4, 0, -11, '#2f6f86', { s: 1, lid: 'on' });
      K.paintPot(4, 0, -11.6, C.gold, { s: 1 });
      K.glue(-6.6, 0, -10.4, { ry: 0.3 });
    });
    q.set.spot = [0, 7.4, Math.PI / 2];
    const n = q.truth;
    // coins of brass with a star on both sides
    const coins = S.many((g, k) => {
      const o = { kind: KIND.metal, gloss: 0.8, seg: 20 };
      k.turned([[0, 0.03], [0.27, 0.03], [0.29, 0.045], [0.33, 0.045], [0.34, 0.03], [0.34, -0.03], [0.33, -0.045], [0.29, -0.045], [0.27, -0.03], [0, -0.03]].reverse(), '#e9b445', { ...o, crease: 0.9 });
      for (const s of [1, -1]) g.at(0, s * 0.028, 0, { rx: (-s * Math.PI) / 2 }, () => k.star('#ffe39a', { R: 0.235, r: 0.1, d: 0.035, gloss: 0.3 }));
    }, n, { parent: q.set.group });
    // where they come to rest: each on top of those before it, rolling down where the heap is steep
    const G = 90;
    const top = new Float32Array(G * G).fill(0.25);
    const cell = (v) => Math.min(G - 1, Math.max(0, Math.round(v * 10 + G / 2)));
    const height = (x, z) => top[cell(z) * G + cell(x)];
    const slope = (x, z, d) => [(height(x + d, z) - height(x - d, z)) / (2 * d), (height(x, z + d) - height(x, z - d)) / (2 * d)];
    const UP = new THREE.Vector3(0, 1, 0);
    const spots = Array.from({ length: n }, (_, i) => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.min(3.6, Math.sqrt(-2 * Math.log(Math.random() + 1e-6)) * (0.95 + n * 0.0035));
      let [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      for (let k = 0; k < 30; k++) {
        const [gx, gz] = slope(x, z, 0.3);
        const g = Math.hypot(gx, gz);
        if (g < 0.6 || Math.hypot(x, z) > 3.7) break;
        x -= (gx / g) * 0.12;
        z -= (gz / g) * 0.12;
      }
      const [gx, gz] = slope(x, z, 0.26).map((g) => Math.min(0.7, Math.max(-0.7, g)));
      let y = height(x, z);
      for (let k = 0; k < 8; k++) {
        const [dx, dz] = [Math.cos(k * 0.785) * 0.24, Math.sin(k * 0.785) * 0.24];
        y = Math.max(y, height(x + dx, z + dz) - gx * dx - gz * dz);
      }
      for (let dx = -0.3; dx < 0.31; dx += 0.1) for (let dz = -0.3; dz < 0.31; dz += 0.1) {
        if (Math.hypot(dx, dz) > 0.34) continue;
        const c = cell(z + dz) * G + cell(x + dx);
        top[c] = Math.max(top[c], y + gx * dx + gz * dz + 0.075);
      }
      const q2 = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(-gx, 1, -gz).normalize());
      return { x, z, y: y + 0.045, turn: q2.multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * 6.3)), t: (i / n) * 3.2 + Math.random() * 0.12 };
    });
    const o = new THREE.Object3D();
    const roll = new THREE.Quaternion();
    const tumble = new THREE.Euler();
    const place = (t0) => {
      spots.forEach((s, i) => {
        const k = Math.min(1, Math.max(0, (t0 - s.t) / 0.5));
        // a small hop as it lands
        const hop = t0 > s.t + 0.5 ? Math.max(0, Math.sin((t0 - s.t - 0.5) * 16)) * Math.exp(-(t0 - s.t - 0.5) * 11) * 0.3 : 0;
        o.position.set(s.x, k <= 0 ? -30 : s.y + (1 - k * k) * 9 + hop, s.z);
        o.quaternion.copy(s.turn).multiply(roll.setFromEuler(tumble.set((1 - k) * 6, 0, (1 - k) * 3)));
        coins.set(i, o);
      });
      coins.done();
    };
    place(0);
    q.start = () => {
      let t0 = 0;
      let clink = 0;
      game.updaters.push((dt) => {
        if (t0 > 5.5) return;
        // (a clink for the coins that land, not for every one of them)
        const landed = spots.filter((s) => s.t + 0.5 > t0 && s.t + 0.5 <= t0 + dt).length;
        t0 += dt;
        if (landed && t0 - clink > 0.07) {
          clink = t0;
          game.ctx.sfx.tok(-6 + Math.random() * 3);
        }
        place(t0);
        if (t0 < 3.6 && Math.random() < dt * 14) game.fx.emit({ pos: { x: (Math.random() - 0.5) * 4, y: 1.4, z: (Math.random() - 0.5) * 3 }, vel: { x: 0, y: 2.4, z: 0 }, spread: 1.6, color: '#ffe08a', size: 0.2, grow: 0.8, life: 0.6, gravity: 5, additive: true });
      });
    };
  },

  /** The village from straight above, and the corner that runs through it. */
  corner(game, q) {
    const { stage: S } = game;
    const { kit: K, pen: p, C } = S;
    const deg = q.truth;
    const { points, x0 } = cornerPath(deg);
    const path = points.map(([x, z]) => [x + x0, z]);
    q.set = S.prepare({ box: [-32, 32, -20, 20], sun: { size: 28, elev: 48, target: [0, 0, 0], intensity: 2.9 }, pool: [0, 0, 33, 24], lens: { near: [0.6, 1], far: [0.6, 1] }, focus: [0, 0, 0], view: [[0, 34, 0.001], [0, 0, 0]] }, () => {
      p.ink(C.snow, { kind: KIND.snow }).quad([-34, 0, 21], [34, 0, 21], [34, 0, -21], [-34, 0, -21]);
      // the road: kerbs of painted blocks, tarmac, edges and a broken line in cream
      const strip = (w0, w1, y, color, o, from = 0, to = path.length - 1) => {
        const side = (i, w) => {
          const a = path[Math.max(0, i - 1)];
          const b = path[Math.min(path.length - 1, i + 1)];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          return [path[i][0] - ((b[1] - a[1]) / l) * w, y, path[i][1] + ((b[0] - a[0]) / l) * w];
        };
        p.ink(color, o).sheet(Array.from({ length: to - from + 1 }, (_, k) => from + k), [0, 1], (i, v) => side(i, v ? w0 : w1));
      };
      for (let i = 0; i + 2 < path.length; i += 2) strip(-3.3, 3.3, 0.02, i % 4 ? CARD : C.brand, { gloss: 0.3 }, i, i + 2);
      strip(-3.42, 3.42, 0.012, '#b3a595');
      strip(-2.72, 2.72, 0.045, C.track);
      for (const s of [-1, 1]) strip(s * 2.36 - 0.07, s * 2.36 + 0.07, 0.055, CARD);
      for (let i = 1; i + 2 < path.length; i += 4) strip(-0.09, 0.09, 0.055, CARD, {}, i, i + 2);
      const near = (x, z, r) => path.some(([a, b]) => Math.hypot(a - x, b - z) < 3.6 + r);
      const R = rng(Math.round(deg));
      const taken = [];
      const free = (x, z, r) => !near(x, z, r) && taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c);
      // houses along the road, lamps between them
      let homes = 0;
      for (let k = 0; k < 400 && homes < 13; k++) {
        const [x, z] = [(R() - 0.5) * 48, (R() - 0.5) * 25];
        if (!free(x, z, 3.3)) continue;
        const to = path.reduce((a, b) => (Math.hypot(a[0] - x, a[1] - z) < Math.hypot(b[0] - x, b[1] - z) ? a : b));
        taken.push([x, z, 3.1]);
        K.cottage(x, z, Math.atan2(to[0] - x, to[1] - z), { w: 4.4 + R(), d: 3.8, floors: 1 + (homes % 2), hue: homes, seed: 80 + homes, detail: 1, roof: homes % 3 ? 'gable' : 'front' });
        homes++;
      }
      for (let k = 0, n = 0; k < 300 && n < 9; k++) {
        const i = Math.floor(R() * path.length);
        const a = R() * 6.3;
        const [x, z] = [path[i][0] + Math.cos(a) * 4.7, path[i][1] + Math.sin(a) * 4.7];
        if (!free(x, z, 0.5) || Math.abs(x) > 24 || Math.abs(z) > 13) continue;
        taken.push([x, z, 3]);
        K.lamp(x, z, 3, 0.45);
        n++;
      }
      for (let k = 0, n = 0; k < 200 && n < 4; k++) {
        const [x, z] = [(R() - 0.5) * 40, (R() - 0.5) * 20];
        if (!free(x, z, 1.6)) continue;
        taken.push([x, z, 1.8]);
        K.crowd(x, z, { n: 7, spread: 1.2, wave: 0.4 });
        n++;
      }
      K.forest([-31, 31, -18, 18], 90, { s: [0.7, 1.35], seed: deg, free: (x, z) => free(x, z, 1) });
    });
    q.set.spot = [x0, 7, Math.PI];
    q.start = () => {};
  },

  /** A brass watch on a stand, on the bench in front of the pegboard. */
  stopwatch(game, q) {
    const { stage: S } = game;
    const { kit: K, pen: p, C } = S;
    q.set = S.prepare({ box: [-20, 20, -14, 9], sun: { size: 14, elev: 40, target: [0, 4, 0] }, pool: [0, -2, 21, 17], lens: { near: [0.3, 1.2], far: [0.2, 1.5] }, focus: [0, 4.4, 0], view: [[0, 5.7, 15.8], [0, 5.3, 0]] }, (group) => {
      S.table(0, 60);
      const wall = S.card(64, 22, (g, w, h) => {
        g.fillStyle = '#31506b';
        g.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += w / 40) {
          g.fillStyle = 'rgba(255,255,255,.035)';
          g.fillRect(x, 0, w / 80, h);
        }
        g.fillStyle = 'rgba(240,205,130,.5)';
        for (let i = 0; i < 40; i++) for (let j = 0; j < 14; j++) {
          g.beginPath();
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * 6.2832 - 1.571;
            const r = (k % 2 ? 0.4 : 1) * w * 0.0032;
            g.lineTo((i + (j % 2) * 0.5) * (w / 40) + Math.cos(a) * r, (j + 0.5) * (h / 14) + Math.sin(a) * r);
          }
          g.fill();
        }
      }, { px: 2048 });
      wall.position.set(0, 10.6, -11);
      group.add(wall);
      K.block(64, 0.9, 0.5, C.woodDark, { z: -10.8, kind: KIND.wood, bevel: 0.05 });
      // the stand
      p.at(0, 0, 0, { s: 0.88 }, () => {
        const metal = { kind: KIND.metal, gloss: 0.75 };
        K.turned([[2.7, 0], [2.8, 0.14], [2.6, 0.4], [1.3, 0.62], [0.9, 0.84]], C.woodDark, { seg: 40, kind: KIND.wood, gloss: 0.4, crease: 0.6 });
        p.ink(BRASS, metal).tube([[0, 0.6, -0.55], [0, 1.6, -0.7], [0, 6, -0.75], [0, 9.6, -0.6], [0, 10.05, -0.2], [0, 9.9, 0.1]], 0.12, 9);
        for (const s of [-1, 1]) K.rod([0, 0.75, 0.1], [s * 1.15, 1.35, 0.35], 0.12, BRASS, { ...metal, seg: 9 });
      });
      K.dot(2.6, 0.9);
      K.jar(-7.4, 0, -4.4, { s: 1.12 });
      K.deskLamp(-11.4, 0, -5, 0.1, { s: 0.92, color: '#2f6f86' });
      K.spool(7.4, 0, -3.2, C.brand, { s: 1.15 });
      K.spool(9.8, 0, -5, C.gold, { s: 1.15 });
      K.tape(-5.9, 0, -1.4, C.gold, { s: 0.9 });
      p.at(12.2, 0, -7, -0.4, () => p.at(0, 0, 0, { s: 0.62 }, () => K.cottage(0, 0, 0, { w: 5.4, d: 4.4, floors: 2, hue: 3, seed: 93 })));
      K.brush(9.2, -8, 0.9);
      K.crowd(-4.9, 1.6, { n: 5, spread: 0.9, fx: 0.7, fz: -0.2, wave: 0.4 });
      K.crowd(5.2, 1.4, { n: 6, spread: 1, fx: -0.7, fz: -0.2, wave: 0.4 });
      K.pencil(5.6, 0, 4, 0.35, { len: 6 });
      K.button(-6.6, 0, 4, '#2f6f86');
    });
    const watch = new THREE.Group();
    watch.position.set(0, 4.4, 0);
    watch.scale.setScalar(0.88);
    q.set.group.add(watch);
    S.solid((p2, k) => p2.at(0, 0, 0, { rx: Math.PI / 2 }, () => {
      const o = { seg: 72, kind: KIND.metal, gloss: 0.8, crease: 0.55 };
      k.turned([[0, -0.5], [3.4, -0.5], [4.05, -0.34], [4.3, 0], [4.24, 0.3], [4.02, 0.42], [3.86, 0.36], [3.8, 0.16], [0, 0.16]], '#d9a441', o);
      for (const s of [0, -0.52, 0.52]) p2.at(Math.sin(s) * 4.3, 0, -Math.cos(s) * 4.3, { rx: -Math.PI / 2, ry: 0 }, () => p2.at(0, 0, 0, { rz: -s }, () => {
        k.turned([[0.2, -0.1], [0.2, s ? 0.4 : 0.55]], '#d9a441', { ...o, seg: 14 });
        k.turned([[0.36, s ? 0.4 : 0.55], [0.4, s ? 0.46 : 0.62], [0.4, s ? 0.66 : 0.98], [0.34, s ? 0.72 : 1.06], [0, s ? 0.74 : 1.1]], s ? C.brand : '#d9a441', { seg: 20, gloss: 0.7, kind: s ? 0 : KIND.metal, crease: 0.6 });
      }));
    }), { parent: watch });
    S.solid((p2) => p2.ink('#c08f35', { kind: KIND.metal, gloss: 0.8 }).tube(Array.from({ length: 25 }, (_, k) => [Math.sin((k / 24) * 6.2832) * 0.62, 5.42 - Math.cos((k / 24) * 6.2832) * 0.62, 0]), 0.1, 8, { closed: true }), { parent: watch });
    const dial = S.card(7.7, 7.7, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#d9a441';
      g.fillRect(0, 0, w, w);
      const disc = (r, color) => {
        g.fillStyle = color;
        g.beginPath();
        g.arc(c, c, r * w, 0, 7);
        g.fill();
      };
      disc(0.5, '#f3e8cf');
      disc(0.33, '#efe1c2');
      g.strokeStyle = g.fillStyle = '#3a2420';
      for (let i = 0; i < 75; i++) {
        const a = (i / 75) * 6.2832;
        const long = i % 5 === 0;
        g.lineWidth = w * (long ? 0.009 : 0.004);
        g.beginPath();
        g.moveTo(c + Math.sin(a) * w * 0.476, c - Math.cos(a) * w * 0.476);
        g.lineTo(c + Math.sin(a) * w * (long ? 0.43 : 0.455), c - Math.cos(a) * w * (long ? 0.43 : 0.455));
        g.stroke();
      }
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let i = 1; i <= 15; i++) {
        const a = (i / 15) * 6.2832;
        g.fillStyle = i % 5 ? '#3a2420' : '#96142a';
        g.font = `800 ${Math.round(w * (i % 5 ? 0.058 : 0.078))}px Saira, sans-serif`;
        g.fillText(String(i), c + Math.sin(a) * w * 0.375, c - Math.cos(a) * w * 0.375);
      }
      // the time to hit, in a window of its own
      const [bw, bh] = [w * 0.34, w * 0.13];
      g.fillStyle = '#96142a';
      g.beginPath();
      g.roundRect(c - bw / 2, c + w * 0.09, bw, bh, bh * 0.2);
      g.fill();
      g.strokeStyle = '#d9a441';
      g.lineWidth = w * 0.008;
      g.stroke();
      g.fillStyle = '#ffe3a0';
      g.font = `800 ${Math.round(bh * 0.82)}px Saira, sans-serif`;
      g.fillText(`${num(q.truth, 1)} s`, c, c + w * 0.09 + bh * 0.54);
    }, { px: 1024, params: { roughness: 0.4 } });
    dial.geometry.dispose();
    dial.geometry = new THREE.CircleGeometry(3.84, 72);
    dial.position.z = 0.2;
    watch.add(dial);
    const hand = S.solid((p2, k) => {
      k.upright([[-0.1, -0.9], [0.1, -0.9], [0.05, 3], [0, 3.35], [-0.05, 3]], 0, 0.06, '#c3182f', { gloss: 0.5, edge: '#8c1020' });
      p2.at(0, 0, 0, { rx: Math.PI / 2 }, () => k.turned([[0.3, -0.03], [0.3, 0.1], [0.12, 0.17], [0, 0.18]], '#d9a441', { seg: 20, kind: KIND.metal, gloss: 0.8 }));
    }, { parent: watch });
    hand.position.z = 0.36;
    q.set.spot = [0, 5, Math.PI / 2];
    q.start = () => {
      let t0 = 0;
      // the hand turns until you have to do it yourselves, and is gone while you do: no peeking
      game.updaters.push((dt, t) => {
        t0 += dt;
        hand.rotation.z = -((Math.floor(t0 * 5) / 5 % 15) / 15) * Math.PI * 2;
        hand.visible = game.phase !== 'answer';
        watch.rotation.z = Math.sin(t * 1.4) * 0.012;
      });
    };
  },

  /** A toy oval of wood round a village green, on the table. */
  laps(game, q) {
    const { stage: S } = game;
    const { kit: K, pen: p, C } = S;
    const track = ovalTrack();
    q.set = S.prepare({ box: [-26, 26, -17, 15], sun: { size: 21, elev: 50, target: [0, 0, 0] }, pool: [0, 0, 26, 20], lens: { near: [0.5, 1], far: [0.42, 1] }, focus: [0, 0, 1], view: [[0, 26, 15], [0, 0, 1]] }, () => {
      S.table(-1.7, 90);
      S.base([-17.4, 17.4, -11.4, 11.4], {});
      const lane = (r0, r1, y, color, o) => p.ink(color, o).sheet(120, [0, 1], (u, v) => {
        const { x, z } = track.at(u, (v ? r0 : r1) - 5);
        return [x, y, z];
      });
      lane(3, 7, 0.05, '#cf9f63', { kind: KIND.wood, gloss: 0.35 });
      for (const r of [3.72, 4.48, 4.62, 5.38, 5.52, 6.28]) lane(r - 0.09, r + 0.09, 0.056, '#7d5230', { kind: KIND.wood });
      // the edges, in red and cream blocks
      for (const r of [2.86, 7.14]) {
        const n = Math.round((20 + 2 * Math.PI * r) / 1.1 / 2) * 2;
        for (let k = 0; k < n; k++) {
          const { x, z, dir } = track.at((k + 0.5) / n, r - 5);
          p.at(x, 0, z, dir - Math.PI / 2, () => K.block(((20 + 2 * Math.PI * r) / n) * 0.96, 0.2, 0.3, k % 2 ? CARD : C.brand, { bevel: 0.03, gloss: 0.4 }));
        }
      }
      p.at(-5, 0.045, 5, 0, () => K.chequers(-0.5, 0.5, -2, 2, { size: 0.4 }));
      p.at(-5, 0, 0, 0, () => {
        for (const z of [2.3, 7.7]) K.pole(0, z, 3.2, { r: 0.1, color: C.brand, bead: C.gold });
        K.bunting([0, 3.1, 2.3], [0, 3.1, 7.7], { sag: 0.3, size: 0.5 });
      });
      // the green in the middle
      K.bigTree({ x: 0, y: 0, z: -0.3, r: 1.15, h: 3.4 });
      K.shine(0, 2, 0.6, { r: 7, power: 1 });
      p.at(-4.4, 0, 0, { s: 0.62 }, () => K.cottage(0, 0, 0.2, { w: 4.6, d: 3.6, floors: 1, hue: 2, seed: 51 }));
      p.at(4.5, 0, -0.1, { s: 0.62 }, () => K.cottage(0, 0, -0.2, { w: 4.6, d: 3.6, floors: 1, hue: 5, seed: 52, roof: 'front' }));
      K.crowd(-1.9, 1, { n: 5, spread: 0.7, fz: 1, wave: 0.3 });
      K.crowd(2, 1, { n: 5, spread: 0.7, fz: 1, wave: 0.3 });
      // round about
      K.crowd(-7, -9.4, { n: 9, spread: 1.6, fz: 1, wave: 0.4 });
      K.crowd(0, -9.6, { n: 9, spread: 1.7, fz: 1, wave: 0.4 });
      K.crowd(7, -9.4, { n: 9, spread: 1.6, fz: 1, wave: 0.4 });
      K.crowd(-3, 9.6, { n: 8, spread: 1.6, fz: -1, wave: 0.3 });
      K.crowd(5, 9.6, { n: 8, spread: 1.6, fz: -1, wave: 0.3 });
      for (const [x, z] of [[-14.6, -8.6], [14.6, -8.6], [-14.6, 8.4], [14.6, 8.4]]) K.lamp(x, z, 3, 1.1);
      for (const [x, z, k] of [[-15.6, -5.4, 1.2], [-15.2, 5, 1], [15.8, -5, 1.1], [15.2, 5.2, 1.2], [-11.9, -9.6, 1], [11.9, -9.8, 1.1], [11.6, 9.4, 0.9], [-10, 9.8, 0.8]]) K.brush(x, z, k);
      K.flag(-3.6, -8.4, { h: 3.6 });
      K.flag(3.6, -8.4, { h: 3.6, color: C.gold });
      const T = -1.7;
      K.pencil(-3, T, 14.2, 0.05, { len: 10 });
      K.scissors(-23, T, 4, 1.4);
      K.spool(22.4, T, -7, C.brand, { s: 1.4 });
      K.tape(23, T, 1, C.gold, { s: 1.4 });
      K.paintPot(-22.6, T, -8.4, '#2f6f86', { s: 1.3 });
      K.paintbrush(22, T, 7, 1.4);
      K.mug(-9, T, -15.6, { s: 1.3 });
      K.ruler(6, T, -14.6, 0.05, { len: 15 });
    });
    const gold = game.heroCar(palette.gold[400], 'f1', 1);
    const decoys = [game.heroCar('#1e5bff', 'f1', 2), game.heroCar('#00a86b', 'f1', 3)];
    q.set.group.add(gold, ...decoys);
    Object.assign(q.set, { toys: [gold, ...decoys], spot: [0, 5, Math.PI / 2] });
    q.start = () => {
      const periods = [q.period, q.period * (0.74 + Math.random() * 0.1), q.period * (1.2 + Math.random() * 0.15)];
      const offsets = [0, Math.random(), Math.random()];
      let t0 = 0;
      game.updaters.push((dt) => {
        t0 += dt;
        [gold, ...decoys].forEach((car, i) => {
          const run = i === 0 ? Math.min(t0, q.truth * q.period) : t0;
          const u = ((run / periods[i] + offsets[i]) % 1 + 1) % 1;
          // every car over the line sounds the same: counting by ear is no help
          if (u < (car.userData.u ?? 0) && game.phase === 'watch') game.ctx.sfx.tok(2);
          car.userData.u = u;
          const lane = i === 0 ? 0 : i === 1 ? -0.9 : 0.9;
          const { x, z, dir } = track.at(u, lane);
          car.position.set(x, 0.05, z);
          car.rotation.y = dir;
          if (car.userData.state) car.userData.state.moving = i === 0 && t0 > q.truth * q.period ? 0 : 1;
          car.userData.tick?.(dt, t0);
        });
      });
    };
  },
};

/** A road that runs in from the bottom of the screen and turns right by `deg` degrees: its middle line, and how far to shift it to sit in the picture. */
function cornerPath(deg) {
  const turn = THREE.MathUtils.degToRad(deg);
  const R = 3.5;
  const points = [];
  // straight in, along -z, ending at the origin
  for (let z = 20; z >= 0; z -= 1) points.push([0, z]);
  // the arc, then the straight out
  for (let i = 1; i <= 24; i++) {
    const a = (i / 24) * turn;
    points.push([R - Math.cos(a) * R, -Math.sin(a) * R]);
  }
  const [x, z] = points.at(-1);
  for (let d = 1; d <= 34; d++) points.push([x + Math.sin(turn) * d, z - Math.cos(turn) * d]);
  return { points, x0: -R * 0.5 };
}

/** A small stadium-shaped oval; at(u, lane) gives the position and heading at fraction u. */
function ovalTrack() {
  const L = 10;
  const R = 5;
  const per = 2 * L + 2 * Math.PI * R;
  const at = (u, lane = 0) => {
    let d = u * per;
    const r = R + lane;
    if (d < L) return { x: -L / 2 + d, z: r, dir: Math.PI / 2 };
    d -= L;
    if (d < Math.PI * R) {
      const a = d / R;
      return { x: L / 2 + Math.sin(a) * r, z: Math.cos(a) * r, dir: Math.PI / 2 + a };
    }
    d -= Math.PI * R;
    if (d < L) return { x: L / 2 - d, z: -r, dir: -Math.PI / 2 };
    d -= L;
    const a = d / R;
    return { x: -L / 2 - Math.sin(a) * r, z: -Math.cos(a) * r, dir: -Math.PI / 2 + a };
  };
  return { at };
}

/** Bot: a decent guesser whose error shrinks with skill. */
function bot(game, p, skill, rng) {
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  let seen = 0;
  let plan = null;
  return {
    step(dt, t, view, send) {
      const q = game.q;
      if (!q || game.phase !== 'answer') return;
      if (seen !== q.k) {
        seen = q.k;
        const range = q.max - q.min;
        let value;
        if (q.mode === 'stopwatch') value = q.truth + gauss() * (0.22 + (1 - skill) * 0.5);
        else {
          const rel = gauss() * (0.13 + (1 - skill) * 0.24);
          value = q.truth * Math.exp(rel) + gauss() * range * 0.01;
        }
        value = Math.min(q.max, Math.max(q.min, Math.round(value / q.step) * q.step));
        plan = { value, at: t + 1 + rng() * 4, started: false };
      }
      if (!plan || plan.done) return;
      if (q.mode === 'stopwatch') {
        if (!plan.started && t >= plan.at - 2) {
          plan.started = true;
          plan.t0 = t;
          send({ t: 'est', k: q.k, started: true });
        }
        if (plan.started && t - plan.t0 >= plan.value) {
          plan.done = true;
          send({ t: 'est', k: q.k, value: Math.round((t - plan.t0) * 1000) / 1000, lock: true });
        }
      } else if (t >= plan.at) {
        plan.done = true;
        send({ t: 'est', k: q.k, value: plan.value, lock: true });
      }
    },
  };
}

export default {
  id: 'photo-finish',
  name: 'Målfoto',
  ownStart: false,
  howTo:
    'Snabba gissningar! Hur fort körde bilen? Hur många mynt ligger i högen? Hur skarp är kurvan? Kan du stoppa ett tidtagarur i blindo? Svara på mobilen: närmast får 5 poäng, sedan 3, 2 och 1, och mitt i prick ger bonus. Flest poäng efter fyra frågor vinner.',
  controlsText: 'Dra till din gissning och lås svaret',
  create: (ctx) => new PhotoFinish(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const b = ok.reduce((a, r) => a + r.extra.bulls / r.extra.n, 0) / Math.max(1, ok.length);
    return [{ name: 'bullseyes/player', value: ok.length ? b : null, lo: 0.15, hi: 0.8, softLo: 0.03, softHi: 1.5, weight: 0.5 }];
  },
  labGoals: { duration: [35, 75] },
};
