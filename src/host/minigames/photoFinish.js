import * as THREE from 'three';
import { makeScene, rankBy, makeConfetti, makeParticles, textSign, addGrass } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { defaultCar } from '../../shared/constants.js';
import { asphaltTexture } from '../world/textures.js';
import { Arena } from './arena.js';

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
    prompt: 'How fast was the car? (km/h)',
    mode: 'slider',
    min: 50,
    max: 350,
    step: 5,
    unit: 'km/h',
    watch: 6.2,
    pick: () => 80 + Math.round(Math.random() * 44) * 5,
  },
  coins: {
    prompt: 'How many coins are in the pile?',
    mode: 'slider',
    min: 0,
    max: 200,
    step: 1,
    unit: 'coins',
    watch: 5.2,
    pick: () => 25 + Math.floor(Math.random() * 126),
  },
  corner: {
    prompt: 'How many degrees does this corner turn?',
    mode: 'slider',
    min: 0,
    max: 180,
    step: 1,
    unit: 'degrees',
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
    prompt: 'How many laps did the GOLD car do?',
    mode: 'slider',
    min: 0,
    max: 20,
    step: 1,
    unit: 'laps',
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
      q.prompt = `Stop the clock at exactly ${q.truth.toFixed(1)} seconds`;
    }
    this.q = null;
    this.phase = 'intro';
    this.players = ctx.players.map((p) => ({ p, points: 0, err: 0, answer: null, locked: false, started: false, bulls: 0 }));
    const { scene, camera, lights } = makeScene({ shadowSize: 30 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(-12, 30, 16);
    if (!ctx.sim) {
      addGrass(scene);
      dressPaddock(scene);
    }
    this.stage = new THREE.Group();
    scene.add(this.stage);
    this.updaters = [];
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 120 });
    camera.position.set(0, 10, 24);
    camera.lookAt(0, 0, 0);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  // ------------------------------------------------------------------ sets

  clearStage() {
    for (const o of [...this.stage.children]) this.stage.remove(o);
    this.updaters = [];
    this.setArena?.drop();
  }

  heroCar(color = palette.brand[600], type = 'f1', number = 1) {
    return createCar({ id: 'pf', name: '', color, car: { ...defaultCar(color, 0), type, number } }, { label: false });
  }

  buildSet(q) {
    this.clearStage();
    if (q.kind === 'speed') {
      q.pass = 70 / (q.truth / 3.6) + 0.4;
      q.watch = q.pass * 2 + 0.6;
    }
    if (this.ctx.sim) {
      if (q.kind === 'laps') q.watch = q.truth * (q.period = 0.9 + Math.random() * 0.5) + 1.2;
      return;
    }
    const S = this.stage;
    const cam = this.camera;
    if (q.kind === 'speed') {
      const road = asphalt(120, 8);
      S.add(road);
      for (const x of [-GAP / 2, GAP / 2]) {
        const g = gantry(x === -GAP / 2 ? 'SPEED TRAP' : 'PHOTO FINISH');
        g.position.x = x;
        S.add(g);
      }
      const tape = textSign(`${GAP} m`, { w: 4, h: 0.8, bg: palette.flag.yellow, fg: palette.carbon[900], px: 512 });
      tape.rotation.x = -Math.PI / 2;
      tape.position.set(0, 0.03, 5.2);
      S.add(tape);
      for (const x of [-GAP / 2, GAP / 2]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 8), new THREE.MeshBasicMaterial({ color: '#f4f1ec' }));
        line.rotation.x = -Math.PI / 2;
        line.position.set(x, 0.02, 0);
        S.add(line);
      }
      const car = this.heroCar(palette.brand[600], 'f1', 44);
      car.rotation.y = Math.PI / 2;
      S.add(car);
      const v = q.truth / 3.6;
      let t0 = 0;
      // two identical passes from off-screen left to off-screen right
      this.updaters.push((dt) => {
        t0 += dt;
        const pass = Math.floor(t0 / q.pass);
        const tt = (t0 % q.pass) - 0.2;
        car.visible = pass < 2;
        car.position.x = -35 + tt * v;
        car.position.z = 0;
        if (car.userData.state) car.userData.state.moving = 1;
        car.userData.tick?.(dt, t0);
      });
      cam.position.set(0, 7, 40);
      cam.lookAt(0, 0.5, 0);
    } else if (q.kind === 'coins') {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.8, 0.3, 32), new THREE.MeshStandardMaterial({ color: palette.carbon[700], roughness: 0.6 }));
      pad.position.y = 0.15;
      S.add(pad);
      const geo = new THREE.CylinderGeometry(0.34, 0.34, 0.08, 16);
      const mat = new THREE.MeshStandardMaterial({ color: palette.gold[400], metalness: 0.85, roughness: 0.25, emissive: '#3a2600' });
      const n = q.truth;
      const coins = new THREE.InstancedMesh(geo, mat, n);
      coins.castShadow = true;
      S.add(coins);
      // heap positions: random spots inside a cone, settled from the bottom up
      const spots = [];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const h = Math.random() ** 1.7;
        const r = Math.sqrt(Math.random()) * 3.2 * (1 - h * 0.85);
        spots.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.34 + h * 1.6, rx: (Math.random() - 0.5) * 1.2, rz: (Math.random() - 0.5) * 1.2, t: (i / n) * 3.2 + Math.random() * 0.2 });
      }
      spots.sort((a, b) => a.y - b.y);
      spots.forEach((s, i) => (s.t = (i / n) * 3.2 + Math.random() * 0.15));
      const m = new THREE.Matrix4();
      const qn = new THREE.Quaternion();
      const e = new THREE.Euler();
      let t0 = 0;
      this.updaters.push((dt) => {
        t0 += dt;
        spots.forEach((s, i) => {
          const k = Math.min(1, Math.max(0, (t0 - s.t) / 0.5));
          const y = k <= 0 ? -10 : s.y + (1 - k * k) * 9;
          e.set(s.rx + (1 - k) * 6, t0 * (1 - k) * 4, s.rz);
          qn.setFromEuler(e);
          m.compose(new THREE.Vector3(s.x, y, s.z), qn, new THREE.Vector3(1, 1, 1));
          coins.setMatrixAt(i, m);
        });
        coins.instanceMatrix.needsUpdate = true;
      });
      cam.position.set(0, 7.5, 9.5);
      cam.lookAt(0, 0.6, 0);
    } else if (q.kind === 'corner') {
      const deg = q.truth;
      const ribbon = cornerRibbon(deg);
      S.add(ribbon);
      this.cornerPath = ribbon.userData.path.map((p) => ({ x: p.x + ribbon.position.x, z: p.y }));
      cam.position.set(0, 34, 0.001);
      cam.lookAt(0, 0, 0);
    } else if (q.kind === 'stopwatch') {
      const face = new THREE.Group();
      // A dark racing dial: a white face blooms into a haze on the big screen
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 0.6, 48), new THREE.MeshStandardMaterial({ color: palette.carbon[800], roughness: 0.35, metalness: 0.2 }));
      disc.rotation.x = Math.PI / 2;
      face.add(disc);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(4, 0.35, 12, 48), new THREE.MeshStandardMaterial({ color: palette.brand[600], metalness: 0.4, roughness: 0.3 }));
      face.add(rim);
      for (let i = 0; i < 60; i++) {
        const tick = new THREE.Mesh(new THREE.BoxGeometry(i % 5 ? 0.06 : 0.1, i % 5 ? 0.25 : 0.6, 0.05), new THREE.MeshBasicMaterial({ color: i % 5 ? '#9c938d' : '#e9e2da' }));
        const a = (i / 60) * Math.PI * 2;
        tick.position.set(Math.sin(a) * 3.5, Math.cos(a) * 3.5, 0.32);
        tick.rotation.z = -a;
        face.add(tick);
      }
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.2, 0.05), new THREE.MeshBasicMaterial({ color: palette.flag.red }));
      hand.geometry.translate(0, 1.4, 0);
      hand.position.z = 0.36;
      face.add(hand);
      const label = textSign(`${q.truth.toFixed(1)} s`, { w: 3.2, h: 1, bg: palette.carbon[900], fg: palette.gold[300], px: 512 });
      label.position.set(0, -1.6, 0.34);
      face.add(label);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.8, 16), rim.material);
      top.position.y = 4.6;
      face.add(top);
      face.position.set(0, 5, 0);
      S.add(face);
      let t0 = 0;
      // the hand spins once, then blurs: no peeking at the timing
      this.updaters.push((dt) => {
        t0 += dt;
        hand.rotation.z = -((t0 % 15) / 15) * Math.PI * 2 * (this.phase === 'answer' ? 0 : 1);
        hand.visible = this.phase !== 'answer';
      });
      cam.position.set(0, 5.5, 15);
      cam.lookAt(0, 5, 0);
    } else if (q.kind === 'laps') {
      q.period = 0.9 + Math.random() * 0.5;
      q.watch = q.truth * q.period + 1.2;
      const track = ovalTrack();
      S.add(track.mesh);
      const gold = this.heroCar(palette.gold[400], 'f1', 1);
      const decoys = [this.heroCar('#1e5bff', 'f1', 2), this.heroCar('#00a86b', 'f1', 3)];
      S.add(gold, ...decoys);
      const periods = [q.period, q.period * (0.74 + Math.random() * 0.1), q.period * (1.2 + Math.random() * 0.15)];
      const offsets = [0, Math.random(), Math.random()];
      let t0 = 0;
      this.updaters.push((dt) => {
        t0 += dt;
        [gold, ...decoys].forEach((car, i) => {
          const run = i === 0 ? Math.min(t0, q.truth * q.period) : t0;
          const u = ((run / periods[i] + offsets[i]) % 1 + 1) % 1;
          const lane = i === 0 ? 0 : i === 1 ? -0.9 : 0.9;
          const { x, z, dir } = track.at(u, lane);
          car.position.set(x, 0, z);
          car.rotation.y = dir;
          if (car.userData.state) car.userData.state.moving = i === 0 && t0 > q.truth * q.period ? 0 : 1;
          car.userData.tick?.(dt, t0);
        });
      });
      cam.position.set(0, 26, 15);
      cam.lookAt(0, 0, 1);
    }
    this.setArena = dressSet(this.scene, S, q.kind, this.cornerPath);
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl) {
    const q = this.q;
    if (!q) return { screen: 'mg', controls: 'estimate', name: 'Photo Finish', k: 0, mode: 'slider', phase: 'watch', min: 0, max: 1, step: 1, unit: '', prompt: 'Get ready…', text: '', rev: 'q0' };
    let text = '';
    if (this.phase === 'watch') text = q.mode === 'stopwatch' ? 'Get ready…' : 'Watch closely…';
    else if (this.phase === 'answer') text = pl.locked ? 'Locked in!' : q.mode === 'stopwatch' ? 'Tap START, then STOP on time' : 'Slide and lock it in';
    else if (this.phase === 'reveal') text = pl.roundText || '';
    return { screen: 'mg', controls: 'estimate', name: 'Photo Finish', k: q.k, mode: q.mode, phase: pl.locked && this.phase === 'answer' ? 'locked' : this.phase, min: q.min, max: q.max, step: q.step, unit: q.unit, prompt: q.prompt, blindAfter: 1.5, text, rev: `q${q.k}` };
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
    const { engine, sfx, hud } = this.ctx;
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
        x.pl.roundText = x.pl.answer == null ? `No answer · it was ${fmt(q, q.truth)}` : `${bulls ? 'BULLSEYE! ' : ''}You: ${fmt(q, x.pl.answer)} · Answer: ${fmt(q, q.truth)} · +${pts}`;
      }
      this.syncAll();
      this.revealK = 0;
      sfx.reveal();
      this.hud();
      await engine.wait(0.9);
      this.revealK = 1;
      sfx.ding();
      if (errs.some((x) => x.pl.lastBulls)) sfx.fanfare();
      this.hud();
      await engine.wait(2.6);
      this.revealK = null;
    }
    this.running = false;
    this.phase = 'end';
    const results = rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        value: pl.points * 1000 - pl.err * 100,
        label: `${pl.points} pts${pl.bulls ? ` · ${pl.bulls} bullseye${pl.bulls > 1 ? 's' : ''}` : ''}`,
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
        .map((pl) => `<i class="pf-pin ${pl.lastBulls ? 'bulls' : ''}" style="--c:${pl.p.color};--lane:${lanes.get(pl)};left:${pos(pl.answer)}"><b>${esc(pl.p.name)}</b><small>${fmt(q, pl.answer)}</small></i>`)
        .join('');
      mid = `<div class="pf-scale" style="--lanes:${Math.max(0, laneEnd.length - 1)}"><span class="pf-min">${fmt(q, q.min)}</span><span class="pf-max">${fmt(q, q.max)}</span>${pins}${this.revealK ? `<i class="pf-truth" style="left:${pos(q.truth)}"><b>${fmt(q, q.truth)}</b></i>` : ''}</div>`;
    } else if (this.phase === 'answer') {
      mid = `<div class="mg-row">${this.players.map((pl) => `<span class="mg-score ${pl.locked ? '' : 'out'}" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${pl.locked ? '🔒' : q.mode === 'stopwatch' && pl.started ? '⏱' : '…'}</b></span>`).join('')}</div>`;
    }
    this.ctx.hud.mg(`
      <div class="mg-big"><small>ROUND ${q.k} OF ${this.qs.length}${left != null ? ` · ${Math.ceil(left)}s` : ''}</small>${esc(q.prompt)}</div>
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

const fmt = (q, v) => (q.mode === 'stopwatch' ? `${v.toFixed(2)}s` : q.unit === 'degrees' ? `${Math.round(v)}°` : `${Math.round(v)}${q.unit === 'km/h' ? ' km/h' : ''}`);

function asphalt(w, h) {
  const tex = asphaltTexture().clone();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(w / 6, h / 6);
  tex.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

function gantry(text) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: palette.carbon[600], metalness: 0.6, roughness: 0.4 });
  for (const z of [-4.6, 4.6]) {
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6, 0.35), metal);
    pole.position.set(0, 3, z);
    pole.castShadow = true;
    g.add(pole);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 9.6), metal);
  beam.position.set(0, 6, 0);
  g.add(beam);
  // the sign hangs on the near side, facing the grandstand camera
  const sign = textSign(text, { w: 6.2, h: 1.1, bg: palette.brand[600], fg: palette.ivory, px: 1024, font: 'italic 800 120px Saira, sans-serif' });
  sign.position.set(0, 6.9, 4.8);
  g.add(sign);
  const cam = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 0.6), new THREE.MeshStandardMaterial({ color: '#f4f1ec' }));
  cam.position.set(0, 5.6, 0);
  g.add(cam);
  return g;
}

/** A road that runs in from the bottom of the screen and turns by `deg` degrees. */
function cornerRibbon(deg) {
  const group = new THREE.Group();
  const turn = THREE.MathUtils.degToRad(deg);
  const R = 3.5;
  const pts = [];
  // straight in, along -z, ending at the origin
  for (let z = 14; z >= 0; z -= 1) pts.push(new THREE.Vector2(0, z));
  // the arc (turning right), then the straight out
  const cx = R;
  for (let i = 1; i <= 24; i++) {
    const a = (i / 24) * turn;
    pts.push(new THREE.Vector2(cx - Math.cos(a) * R, -Math.sin(a) * R));
  }
  const end = pts[pts.length - 1];
  const dir = new THREE.Vector2(Math.sin(turn), -Math.cos(turn));
  for (let d = 1; d <= 14; d++) pts.push(end.clone().addScaledVector(dir, d));
  const ribbon = (width, color, y) => {
    const pos = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const t = b.clone().sub(a).normalize();
      const n = new THREE.Vector2(-t.y, t.x).multiplyScalar(width / 2);
      const prevN = i > 0 ? (() => {
        const t0 = a.clone().sub(pts[i - 1]).normalize();
        return new THREE.Vector2(-t0.y, t0.x).multiplyScalar(width / 2);
      })() : n;
      const a1 = a.clone().add(prevN);
      const a2 = a.clone().sub(prevN);
      const b1 = b.clone().add(n);
      const b2 = b.clone().sub(n);
      pos.push(a1.x, y, a1.y, a2.x, y, a2.y, b1.x, y, b1.y, a2.x, y, a2.y, b2.x, y, b2.y, b1.x, y, b1.y);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }));
  };
  group.add(ribbon(6.4, '#e5333f', 0.02));
  group.add(ribbon(5.4, '#3a3a40', 0.04));
  group.add(ribbon(0.25, '#f4f1ec', 0.06));
  // shift so the corner sits in the middle of the view
  group.position.set(-R * 0.5, 0, 0);
  group.userData.path = pts;
  return group;
}

/**
 * The paddock every set shares: grandstands and team tents across the road from the cameras,
 * trees, hills and balloons behind them, and only low flowers and bushes in front of the speed
 * trap, so the road stays in view.
 */
function dressPaddock(scene) {
  const A = new Arena(scene, { seed: 5 });
  A.stand(-11, -14, 0, 1, 16).stand(11, -14, 0, 1, 16);
  A.tent(-26, -13, 0, 1, { w: 4.4, d: 3.8 }).tent(-31.5, -12, 0.3, 1, { w: 4, d: 3.6, color: '#4b86c7' });
  A.tent(26, -13, 0, 1, { w: 4.4, d: 3.8, color: '#f0c34a' }).tent(31.5, -12, -0.3, 1, { w: 4, d: 3.6 });
  A.flag(-20, -11.5).flag(20, -11.5, { color: '#4b86c7' }).flag(0, -12.5, { color: '#f0c34a', h: 6 });
  A.people(-37, -8, { n: 9, spread: 2.2, fx: 0.4, fz: 1 }).people(37, -8, { n: 9, spread: 2.2, fx: -0.4, fz: 1 });
  A.balloon(-34, 17, -58).balloon(31, 22, -72);
  A.windmill(-52, -40, 1, 1).barn(48, -44, -1, 1);
  A.scatter({ x0: -85, x1: 85, z0: -95, z1: -19, density: 0.9, hills: 5, flowers: 12 });
  A.scatter({ x0: -45, x1: 45, z0: 15, z1: 36, density: 0.5, mix: [0, 0.75, 0.25], flowers: 26 });
  A.clouds(7, { x0: -95, x1: 95, z0: -130, z1: -55, y: [17, 28] });
  A.done();
}

/** Extra dressing for one set (built into the set's stage, so it goes with the set). */
function dressSet(scene, stage, kind, path) {
  const A = new Arena(scene, { seed: 50 + kind.length, root: stage });
  if (kind === 'corner') {
    // From straight above: trees, bushes and flowers, well clear of the corner.
    const near = (x, z, r) => path.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (5.8 + r) ** 2);
    A.scatter({ x0: -31, x1: 31, z0: -17, z1: 17, density: 2.2, hills: 0, flowers: 28, free: (x, z, r) => !near(x, z, r) });
  } else if (kind === 'laps') {
    // Fans along the straights, tents at the ends, all clear of the oval (radius 3 to 7 around
    // a 10 m spine).
    const off = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - 5), z);
    A.people(-4.5, -10.2, { n: 10, spread: 2.4, fx: 0, fz: 1 }).people(5, -10.4, { n: 9, spread: 2.2, fx: 0, fz: 1, flags: 0.5 });
    A.people(-2, 10.4, { n: 8, spread: 2.2, fx: 0, fz: -1 });
    A.tent(-16.5, -5.5, 1, 0.5, { w: 3.8, d: 3.4 }).tent(17, -5, -1, 0.5, { w: 3.8, d: 3.4, color: '#4b86c7' });
    A.tyres(-15, 3.8, { n: 3, cluster: 3, band: '#e4503f' }).tyres(15.4, 3.4, { n: 2, cluster: 2 });
    A.flag(-10, -10.4).flag(10.5, 10, { color: '#f0c34a' });
    A.scatter({ x0: -38, x1: 38, z0: -15, z1: 17, density: 1.1, flowers: 18, free: (x, z, r) => off(x, z) > 9.5 + r });
  } else if (kind === 'speed') {
    // The near side of the road, seen from the grandstand camera at (0, 7, 40). Nothing may
    // rise into its view of the road: at depth z, anything taller than 7 (z - 4) / 36 hides
    // the road's near edge (z 4). So: kerbs, a low fence at 9.6, fans behind it from 13 on,
    // a photographer at the finish gantry, and plants and hay bales nearer the camera.
    A.kerb(-60, 4.35, 60, 4.35).kerb(-60, -4.35, 60, -4.35);
    A.fence([[-60, 9.6], [60, 9.6]]);
    A.people(-15, 13.4, { n: 8, spread: 2, fx: 0, fz: -1, flags: 0.25 }).people(-3.5, 13.2, { n: 6, spread: 1.8, fx: 0, fz: -1, flags: 0.2 });
    A.people(17.8, 13.6, { n: 8, spread: 1.9, fx: 0, fz: -1, flags: 0.25 });
    A.tripod(GAP / 2 - 1.5, 11.8, 0, -1);
    A.haybale(-8.6, 24.5).haybale(9.2, 23.6).haybale(10.6, 25.2);
    // flowers and grass along the fence, and along the bottom of the frame (z ~25 to 29)
    for (const [z0, dz, x0, x1] of [[10.4, 1.8, -30, 30], [25.2, 3.2, -10, 10]])
      for (let x = x0; x < x1; x += 1.3 + A.R() * 1.6) {
        const z = z0 + A.R() * dz;
        if (A.R() < 0.5) A.flowers(x, z, { n: 4, spread: 0.5 });
        else A.tuft(x, z, { s: 1 + A.R() * 0.5 });
      }
    A.scatter({ x0: -36, x1: 36, z0: 15, z1: 28, density: 1.3, mix: [0, 0.75, 0.25], flowers: 34 });
  } else if (kind === 'stopwatch') {
    // The camera at (0, 5.5, 15) looks level at the stopwatch (radius 4, centre 5 m up):
    // bushes, tyres and flowers either side of it, and a strip of flowers along the bottom.
    A.scatter({ x0: -12, x1: 12, z0: -11, z1: 3, density: 2, mix: [0, 0.75, 0.25], flowers: 20, free: (x, z, r) => Math.abs(x) > 4.9 + r });
    A.tyres(-7.6, -4.5, { n: 3, cluster: 2, band: '#e4503f' }).tyres(8, -6, { n: 2, cluster: 3 });
    for (let x = -10; x < 10; x += 1.1 + A.R() * 1.2) {
      const z = 2.8 + A.R() * 2.2;
      if (A.R() < 0.55) A.flowers(x, z, { n: 4, spread: 0.5 });
      else A.tuft(x, z, { s: 1 + A.R() * 0.5 });
    }
  } else if (kind === 'coins') {
    // The pile has an audience.
    A.people(-7.6, -5.2, { n: 8, spread: 1.8, fx: 1, fz: 0.6, flags: 0.4 }).people(7.8, -5.6, { n: 8, spread: 1.8, fx: -1, fz: 0.6 });
    A.tyres(-7.2, 1.2, { n: 3, cluster: 2, band: '#e4503f' }).tyres(7.4, 0.8, { n: 2, cluster: 2 });
    A.tent(0, -10, 0, 1, { w: 5, d: 3.6 }).flag(-4.4, -8.4).flag(4.6, -8.6, { color: '#f0c34a' });
  }
  return A.done();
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
  const shape = new THREE.Shape();
  const ring = (rr, path) => {
    path.moveTo(-L / 2, rr);
    path.lineTo(L / 2, rr);
    path.absarc(L / 2, 0, rr, Math.PI / 2, -Math.PI / 2, true);
    path.lineTo(-L / 2, -rr);
    path.absarc(-L / 2, 0, rr, -Math.PI / 2, Math.PI / 2, true);
  };
  ring(R + 2, shape);
  const hole = new THREE.Path();
  ring(R - 2, hole);
  shape.holes.push(hole);
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), new THREE.MeshStandardMaterial({ color: '#3a3a40', roughness: 0.9 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  const g = new THREE.Group();
  g.add(mesh);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 4), new THREE.MeshBasicMaterial({ color: '#f4f1ec' }));
  line.rotation.x = -Math.PI / 2;
  line.position.set(-L / 2, 0.04, R);
  g.add(line);
  return { mesh: g, at };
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
  name: 'Photo Finish',
  ownStart: false,
  howTo:
    'Quick-fire guessing! How fast was that car? How many coins in the pile? How sharp is that corner? Stop a blind stopwatch on time. Answer on your phone: closest scores 5, then 3, 2, 1, and a bullseye earns a bonus. Most points after four rounds wins.',
  controlsText: 'Slide to your guess and lock it in',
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
