import * as THREE from 'three';
import { makeScene, rankBy, makeConfetti, makeParticles, textSign } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { defaultCar } from '../../shared/constants.js';
import { Arena } from './arena.js';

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
  { id: 'crest', label: 'CREST', icon: '▲', color: palette.gold[500] },
  { id: 'left', label: 'LEFT', icon: '◀', color: palette.flag.blue },
  { id: 'right', label: 'RIGHT', icon: '▶', color: palette.flag.green },
  { id: 'hairpin', label: 'HAIRPIN', icon: '▼', color: palette.flag.red },
];

/**
 * Pace Notes: the co-driver reads the stage ("left… crest… hairpin…") while the car acts it
 * out. Repeat the notes on your phone's pad. Every stage is new and a note longer; a wrong note costs a
 * life. Last co-driver with lives left wins; ties go to the quickest fingers.
 */

/** The stage scrolls past in TILES tiles of TILE metres each. */
const TILE = 45;
const TILES = 3;

/**
 * One stretch of the forest stage (local z from -TILE to 0): fans with flags on the banks, hay
 * bales and rocks on the verges, a hut or a service tent, and the pines and birches thick
 * behind them. Each tile is different; the stage loops through them.
 */
function dressTile(scene, tile, i) {
  const A = new Arena(scene, { seed: 40 + i * 7, root: tile });
  const R = A.R;
  const side = i % 2 ? 1 : -1;
  A.people(side * 6.8, -10 - R() * 6, { n: 8, spread: 1.6, fx: -side, fz: 0.3, flags: 0.5 });
  A.people(-side * 7, -30 - R() * 6, { n: 7, spread: 1.5, fx: side, fz: 0.3, flags: 0.5 });
  A.haybale(side * 5.3, -20).haybale(side * 5.6, -21.6).haybale(-side * 5.4, -40);
  for (let k = 0; k < 6; k++) A.rock((R() < 0.5 ? -1 : 1) * (4.9 + R() * 1.2), -R() * TILE, { s: 0.35 + R() * 0.35 });
  if (i === 0) A.house(-side * 14, -22, side, 0.3, { chimney: false });
  if (i === 1) A.tent(-side * 12.5, -18, side, 0.4, { w: 4.4, d: 3.8 });
  if (i === 2) A.flag(side * 6.2, -6, { color: '#f0c34a' }).flag(side * 6.2, -44, { h: 4 });
  A.scatter({ x0: -27, x1: 27, z0: -TILE, z1: 0, density: 2.6, mix: [0.78, 0.17, 0.05], kinds: ['pine', 'pine', 'pine', 'birch', 'round'], flowers: 8, free: (x, z, r) => Math.abs(x) > 6.6 + r });
  A.done();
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
    const { scene, camera, lights } = makeScene({ shadowSize: 16 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(-8, 20, -10);
    this.road = { scroll: 0, speed: 8 };
    if (!ctx.sim) this.buildWorld();
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 160 });
    const hero = { id: 'stage', name: '', color: palette.brand[600], car: { ...defaultCar(palette.brand[600], 0), type: 'estate', number: 7 } };
    this.car = createCar(hero, { label: false });
    this.car.position.set(0, 0, 0);
    scene.add(this.car);
    this.carFx = { lean: 0, jump: 0, yaw: 0, brake: 0 };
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
    const { scene } = this;
    // A gravel stage through the pines, built from tiles that loop under the car
    const gravel = document.createElement('canvas');
    gravel.width = gravel.height = 256;
    const g = gravel.getContext('2d');
    g.fillStyle = '#a18b6f';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) {
      const v = 120 + Math.random() * 80;
      g.fillStyle = `rgb(${v},${v * 0.88},${v * 0.72})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    g.fillStyle = 'rgba(80,64,48,0.35)';
    g.fillRect(70, 0, 22, 256);
    g.fillRect(164, 0, 22, 256);
    const tex = new THREE.CanvasTexture(gravel);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 12);
    this.roadTex = tex;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(7, 140), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    road.rotation.x = -Math.PI / 2;
    road.position.z = -60;
    road.receiveShadow = true;
    scene.add(road);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#4d7a3a', roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(0, -0.02, -60);
    grass.receiveShadow = true;
    scene.add(grass);
    // The forest stage scrolls past in clay tiles that wrap round under the car.
    this.props = [];
    const trunk = new THREE.MeshStandardMaterial({ color: '#5b3f2a' });
    this.tiles = [];
    for (let i = 0; i < TILES; i++) {
      const tile = new THREE.Group();
      dressTile(scene, tile, i);
      tile.position.z = 10 - TILE * i;
      scene.add(tile);
      this.tiles.push(tile);
    }
    // the far end of the valley
    const far = new Arena(scene, { seed: 3 });
    for (let i = 0; i < 6; i++) far.mountain(-90 + i * 36 + far.R() * 10, -165 - far.R() * 30, { r: 28 + far.R() * 14, h: 34 + far.R() * 24, snow: 0.3 });
    for (let i = 0; i < 6; i++) far.hill(-60 + i * 24, -128 - far.R() * 8, { r: 16 + far.R() * 8, h: 7 + far.R() * 5, color: '#5f9e45' });
    far.done();
    // Pace-note boards that pop up beside the road
    this.signs = NOTES.map((n) => {
      const s = textSign(n.icon, { w: 1.6, h: 1.6, bg: n.color, fg: '#ffffff', px: 256, font: '800 200px Saira, sans-serif' });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), trunk);
      post.position.y = -1.5;
      s.add(post);
      s.visible = false;
      scene.add(s);
      return s;
    });
    this.liveSigns = [];
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl, extra = {}) {
    let phase = pl.state === 'out' ? 'out' : this.phase === 'input' ? (pl.state === 'ok' ? 'input' : 'wait') : 'watch';
    let text = '';
    if (pl.state === 'out') text = `Out of lives · ${pl.best} notes`;
    else if (this.phase === 'watch') text = 'Listen to your co-driver…';
    else if (this.phase === 'input') text = pl.state === 'done' ? 'Spot on! ✓' : pl.state === 'miss' ? 'Wrong note! ♥ lost' : `Your turn! ${this.len} notes`;
    else if (this.phase === 'intro') text = 'Get ready…';
    return { screen: 'mg', controls: 'notes', name: 'Pace Notes', phase, round: this.round, len: this.len, got: pl.got, lives: pl.lives, maxLives: this.T.lives, text, flash: this.flash, flashK: this.flashK, rev: `r${this.round}`, ...extra };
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
      }
    } else {
      pl.state = 'miss';
      pl.lives--;
      this.ctx.sfx.buzz();
      this.ctx.float?.(this.car.position, `${esc(p.name)}: wrong note!`, palette.flag.red);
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
      // Everyone repeats it at once
      this.phase = 'input';
      this.inputAt = engine.time;
      sfx.whistle();
      hud.countdown('GO!');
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
        hud.countdown('Reprieve!');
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
        label: pl.state !== 'out' ? `Survived · ${pl.best} notes` : `${pl.best} notes · out on stage ${pl.outRound}`,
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
      s.visible = true;
      s.position.set(n === 1 ? -4.2 : n === 2 ? 4.2 : i % 2 ? 4.2 : -4.2, 2.3, -26);
      this.scene.add(s);
      this.liveSigns.push(s);
    }
  }

  hud(shown = null) {
    const watch = this.phase === 'watch';
    const call = watch && shown ? NOTES[this.seq[shown - 1]] : null;
    this.ctx.hud.mg(`
      <div class="mg-big"><small>STAGE ${this.round} · ${this.len} NOTES</small>${call ? `<span style="color:${call.color}">${call.icon} ${call.label}</span>` : watch ? 'LISTEN…' : this.phase === 'input' ? 'REPEAT IT!' : '&nbsp;'}</div>
      <div class="mg-scores">${this.players
        .map((pl) => {
          const dots = this.phase === 'input' || this.phase === 'result' ? `<span class="pn-dots">${Array.from({ length: this.len }, (_, i) => `<i class="${i < pl.got ? 'on' : ''}"></i>`).join('')}</span>` : '';
          const st = pl.state === 'out' ? 'OUT' : pl.state === 'done' ? '✓' : pl.state === 'miss' ? '✕' : '';
          return `<div class="mg-score ${pl.state === 'out' ? 'out' : ''}" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b class="pn-lives">${'♥'.repeat(Math.max(0, pl.lives))}</b>${dots}<b>${st}</b></div>`;
        })
        .join('')}</div>`);
  }

  animate(dt, t) {
    const fx = this.carFx;
    const sp = this.phase === 'watch' ? 9 : 5;
    this.road.speed += (sp - this.road.speed) * Math.min(1, dt * 2);
    const v = this.road.speed * (1 - fx.brake * 0.6);
    this.road.scroll += v * dt;
    if (this.roadTex) this.roadTex.offset.y = this.road.scroll / (140 / 12);
    if (this.props) {
      for (const tile of this.tiles) {
        tile.position.z += v * dt;
        if (tile.position.z - TILE > 10) tile.position.z -= TILE * TILES;
      }
      for (const s of this.liveSigns) s.position.z += v * dt;
      for (const s of this.liveSigns.filter((x) => x.position.z > 9)) this.scene.remove(s);
      this.liveSigns = this.liveSigns.filter((x) => x.position.z <= 9);
    }
    fx.jump = Math.max(0, fx.jump - dt * 2.2);
    fx.yaw *= Math.exp(-dt * 3.5);
    fx.brake = Math.max(0, fx.brake - dt * 1.8);
    const c = this.car;
    c.position.y = Math.sin(fx.jump * Math.PI) * 0.9;
    c.rotation.x = -Math.sin(fx.jump * Math.PI * 2) * 0.12 * fx.jump + fx.brake * 0.06;
    c.position.x = -fx.yaw * 1.2 * Math.sin(Math.min(1, Math.abs(fx.yaw)) * Math.PI / 2);
    c.rotation.y = Math.PI + fx.yaw * 0.5 + (fx.brake > 0.3 ? Math.sin(t * 20) * 0.04 : 0);
    if (c.userData.state) c.userData.state.moving = Math.min(1, v / 9);
    c.userData.tick?.(dt, t);
    if ((Math.abs(fx.yaw) > 0.3 || fx.brake > 0.3) && Math.random() < dt * 30) this.fx.emit({ pos: { x: c.position.x, y: 0.2, z: 1.2 }, vel: { x: 0, y: 1, z: 3 }, spread: 0.8, color: '#c9b08a', size: 0.6, grow: 2.4, life: 0.8 });
    this.confetti.update(dt);
    this.fx.update(dt);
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
  name: 'Pace Notes',
  ownStart: false,
  howTo:
    'Your co-driver reads the stage: CREST, LEFT, RIGHT, HAIRPIN. Watch the car, listen to the notes, then tap them back in order on your phone. Every stage is new and longer. A wrong note (or running out of time) costs a life. Last co-driver standing wins!',
  controlsText: 'Repeat the notes on the four pads',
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
