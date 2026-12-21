import * as THREE from 'three';
import { makeScene, rankBy, makeConfetti, makeParticles, textSign } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { Arena } from './arena.js';

// lab:tuning:start
const TUNING = {
  timeLimit: 80,
  lastCall: 15,
  maxRows: 8,
};
// lab:tuning:end
const RANGES = { timeLimit: [55, 100], lastCall: [8, 25], maxRows: [6, 10] };

export const LIVERY_PAINTS = [
  { id: 'R', letter: 'R', name: 'Red', hex: '#c8102e' },
  { id: 'O', letter: 'O', name: 'Orange', hex: '#ff7a1a' },
  { id: 'Y', letter: 'Y', name: 'Yellow', hex: '#ffd000' },
  { id: 'G', letter: 'G', name: 'Green', hex: '#00a86b' },
  { id: 'B', letter: 'B', name: 'Blue', hex: '#1e5bff' },
  { id: 'P', letter: 'P', name: 'Purple', hex: '#8b3fe4' },
  { id: 'W', letter: 'W', name: 'White', hex: '#f4f1ec' },
];
const IDS = LIVERY_PAINTS.map((p) => p.id);
const HEX = Object.fromEntries(LIVERY_PAINTS.map((p) => [p.id, p.hex]));
const SLOTS = 5;
const STRIPE_GAP = 2.1;
const SLOT = 3.3;

/** Word-game marks for one guess against the secret: hit, near or miss per stripe. */
export function mark(guess, secret) {
  const m = Array(guess.length).fill('miss');
  const left = {};
  guess.forEach((g, i) => {
    if (g === secret[i]) m[i] = 'hit';
    else left[secret[i]] = (left[secret[i]] || 0) + 1;
  });
  guess.forEach((g, i) => {
    if (m[i] !== 'hit' && left[g] > 0) {
      m[i] = 'near';
      left[g]--;
    }
  });
  return m;
}

const pegs = (m) => `<span class="pegs">${m.map((x) => `<i class="${x}"></i>`).join('')}</span>`;

/**
 * Crack the mystery livery: five stripes from seven paints, no paint used twice. Everyone
 * guesses at once on their phone and gets word-game marks per stripe. First to crack it wins. The first to crack it starts a short last call for everyone else.
 */
class LiveryCode {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const pool = [...IDS];
    this.secret = Array.from({ length: SLOTS }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    this.time = 0;
    this.deadline = this.T.timeLimit;
    this.firstSolve = null;
    this.lastCallSolves = 0;
    this.players = ctx.players.map((p) => ({ p, rows: [], solved: null, done: false, best: 0, bestAt: 0 }));
    const { scene, camera, lights } = makeScene({ sky: '#211a1d', fog: false, shadowSize: 18 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(6, 22, 14);
    lights.sun.intensity = 1.5;
    lights.hemi.intensity = 0.55;
    // An enclosed booth: keep the image lighting low or the pale walls bloom out.
    scene.userData.envIntensity = 0.3;
    scene.userData.post = { bloomThreshold: 1.05, vignette: 0.22, version: 1 };
    if (!ctx.sim) this.buildWorld();
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 160 });
    const n = ctx.players.length;
    this.cars = this.players.map((pl, i) => {
      const mesh = createCar(pl.p, { label: true, labelScale: 1.15 });
      mesh.position.set((i - (n - 1) / 2) * SLOT, 0, -1);
      mesh.rotation.y = Math.PI;
      scene.add(mesh);
      return mesh;
    });
    // Framed so the mystery panel sits clear below the timer and the cars above the boards
    camera.position.set(0, 7.4, 18.8);
    camera.lookAt(0, 3.5, -4);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  buildWorld() {
    const { scene } = this;
    // Paint shop: glossy epoxy floor, a white booth with light strips, the mystery panel
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 50), new THREE.MeshStandardMaterial({ color: '#4c4a50', roughness: 0.28, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const lines = new THREE.MeshBasicMaterial({ color: palette.flag.yellow });
    for (const x of [-12, 12]) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 30), lines);
      l.rotation.x = -Math.PI / 2;
      l.position.set(x, 0.01, -2);
      scene.add(l);
    }
    const wallMat = new THREE.MeshStandardMaterial({ color: '#8a827d', roughness: 0.85 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(60, 16, 0.5), wallMat);
    back.position.set(0, 8, -10);
    back.receiveShadow = true;
    scene.add(back);
    for (const x of [-18, 18]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.5, 16, 24), wallMat);
      side.position.set(x, 8, 2);
      scene.add(side);
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(60, 0.7, 0.1), new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.5 }));
    band.position.set(0, 1.1, -9.7);
    scene.add(band);
    const strip = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6e6', emissiveIntensity: 1.2 });
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.25, 12, 0.1), strip);
      s.position.set(-15 + i * 6, 8, -9.7);
      if (Math.abs(s.position.x) > 5) scene.add(s);
    }
    // paint tins on shelves along the wall
    const tin = new THREE.CylinderGeometry(0.35, 0.35, 0.6, 14);
    for (let i = 0; i < 14; i++) {
      const p = LIVERY_PAINTS[i % LIVERY_PAINTS.length];
      const m = new THREE.Mesh(tin, new THREE.MeshStandardMaterial({ color: p.hex, roughness: 0.4, metalness: 0.3 }));
      const left = i < 7;
      m.position.set((left ? -15.5 : 11) + (i % 7) * 0.75, 2.3 + ((i * 3) % 2) * 0.8, -9.3);
      m.castShadow = true;
      scene.add(m);
    }
    const shelf = new THREE.MeshStandardMaterial({ color: '#6b5f58' });
    for (const x of [-13.2, 13.3])
      for (const y of [1.95, 2.75]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.1, 0.8), shelf);
        s.position.set(x, y, -9.3);
        scene.add(s);
      }
    // The mystery livery: a giant nose-cone board with four stripes behind shutters
    const panel = new THREE.Group();
    panel.position.set(0, 5.6, -8.6);
    scene.add(panel);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(11.4, 5.6, 0.5), new THREE.MeshStandardMaterial({ color: palette.carbon[800], roughness: 0.4, metalness: 0.5 }));
    frame.castShadow = true;
    panel.add(frame);
    const title = textSign('MYSTERY LIVERY', { w: 7, h: 0.9, bg: palette.brand[600], fg: palette.ivory, px: 1024, font: 'italic 800 110px Saira, sans-serif' });
    title.position.set(0, 3.4, 0.05);
    panel.add(title);
    this.stripes = [];
    this.shutters = [];
    for (let i = 0; i < SLOTS; i++) {
      const x = (i - (SLOTS - 1) / 2) * STRIPE_GAP;
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(STRIPE_GAP - 0.25, 4.6), new THREE.MeshStandardMaterial({ color: '#555', roughness: 0.35, metalness: 0.2 }));
      stripe.position.set(x, 0, 0.27);
      panel.add(stripe);
      this.stripes.push(stripe);
      const sh = textSign('?', { w: STRIPE_GAP - 0.1, h: 4.7, bg: '#3a3236', fg: palette.gold[400], px: 256, font: '800 200px Saira, sans-serif' });
      sh.position.set(x, 0, 0.32);
      panel.add(sh);
      sh.userData.open = 0;
      this.shutters.push(sh);
    }
    this.panel = panel;
    this.dress();
  }

  /**
   * The paint shop's walls and corners (the camera sees the back wall and the floor in front of
   * it): team posters and colour swatches between the light strips, windows in the side walls,
   * tool chests, workbenches, tyre stacks and a crew watching the mystery livery.
   */
  dress() {
    const A = new Arena(this.scene, { seed: 19 });
    const WALL = -9.7;
    for (const sx of [-1, 1]) {
      A.poster(sx * 12, 7, WALL, 0, 1, { w: 4.6, h: 1.5, text: sx < 0 ? 'PAINT SHOP' : 'RALLYPARTY', color: sx < 0 ? '#3a3236' : '#b8323f' });
      for (let i = 0; i < 6; i++) A.poster(sx * 12 + (i - 2.5) * 0.74, 5.1, WALL, 0, 1, { w: 0.56, h: 1.2, color: ['#e4503f', '#f0c34a', '#4b86c7', '#6cb84a', '#8a63b8', '#f4ede1'][(i + (sx < 0 ? 0 : 3)) % 6], frame: '#f4ede1' });
      A.poster(sx * 12, 10.4, WALL, 0, 1, { w: 4.4, h: 2.4, color: '#bfe3f0', frame: '#f4ede1' });
      A.poster(sx * 17.7, 6.8, -7, -sx, 0, { w: 3.2, h: 2.4, color: '#bfe3f0', frame: '#f4ede1' });
      A.toolChest(sx * 8.3, -8.9, 0, 1, { color: sx < 0 ? '#d6533f' : '#4b86c7' });
      A.workbench(sx * 13.2, -7.9, 0, 1, { w: 3 });
      A.tyres(sx * 16.6, -8.2, { n: 4, cluster: 2, band: sx < 0 ? '#e4503f' : '#f4ede1' });
      A.tyres(sx * 16.4, -5.4, { n: 3 });
      A.people(sx * 9.6, -5.6, { n: 3, spread: 1, fx: -sx * 0.6, fz: -1, flags: 0 });
      A.cone(sx * 6.6, -6.2).cone(sx * 7.2, -5.2);
    }
    A.done();
  }

  // ------------------------------------------------------------------ phone

  phoneView(pl) {
    const solved = pl.solved != null;
    const text = solved
      ? `Cracked it in ${pl.rows.length}! 🎉`
      : pl.done
        ? 'Out of tries. Watch the reveal!'
        : this.firstSolve != null
          ? `LAST CALL! ${Math.max(0, Math.ceil(this.deadline - this.time))}s left`
          : 'Five stripes, seven paints, no repeats';
    return {
      screen: 'mg',
      controls: 'livery',
      name: 'Livery Code',
      slots: SLOTS,
      paints: LIVERY_PAINTS,
      rows: pl.rows,
      max: this.T.maxRows,
      done: pl.done,
      solved,
      text,
      rev: `${pl.rows.length}${pl.done ? 'd' : ''}`,
    };
  }

  view(p) {
    return this.phoneView(this.players.find((x) => x.p === p));
  }

  input(p, msg) {
    if (msg.t !== 'guess' || !this.running) return;
    const pl = this.players.find((x) => x.p === p);
    if (!pl || pl.done || !Array.isArray(msg.g) || msg.g.length !== SLOTS || !msg.g.every((g) => IDS.includes(g))) return;
    const m = mark(msg.g, this.secret);
    pl.rows.push({ g: [...msg.g], m });
    const score = m.reduce((a, x) => a + (x === 'hit' ? 2 : x === 'near' ? 1 : 0), 0);
    if (score > pl.best) {
      pl.best = score;
      pl.bestAt = this.time;
    }
    const car = this.cars[this.players.indexOf(pl)];
    const { sfx, float } = this.ctx;
    if (m.every((x) => x === 'hit')) {
      pl.solved = this.time;
      pl.done = true;
      sfx.fanfare();
      float(car.position, `CRACKED IT in ${pl.rows.length}!`, palette.gold[300]);
      car.userData.cheer?.(3);
      this.confetti.burst(car.position.clone().setY(2.2), this.secret.map((id) => HEX[id]), 60);
      if (this.firstSolve == null) {
        this.firstSolve = this.time;
        this.deadline = Math.min(this.deadline, this.time + this.T.lastCall);
        this.ctx.hud.toast?.(`<b>${esc(p.name)}</b> cracked it! <b>${this.T.lastCall}s</b> last call for everyone else`, 2600);
        sfx.whistle();
        for (const o of this.players) if (o !== pl) this.ctx.setView(o.p, this.phoneView(o));
      } else this.lastCallSolves++;
    } else {
      if (pl.rows.length >= this.T.maxRows) pl.done = true;
      sfx.click();
      float(car.position, pegs(m), '#fff');
    }
    this.ctx.setView(p, this.phoneView(pl));
  }

  // ------------------------------------------------------------------ flow

  async play() {
    const { engine, sfx, hud } = this.ctx;
    this.running = true;
    let lastSec = -1;
    while (this.time < this.deadline && !this.players.every((pl) => pl.done)) {
      await engine.wait(0.1);
      this.time += 0.1;
      const sec = Math.ceil(this.deadline - this.time);
      if (sec !== lastSec) {
        lastSec = sec;
        if (this.firstSolve != null) for (const pl of this.players) if (!pl.done) this.ctx.setView(pl.p, this.phoneView(pl));
        if (sec <= 5 && sec > 0) sfx.click();
      }
      this.hud();
    }
    this.running = false;
    for (const pl of this.players) {
      pl.done = true;
      this.ctx.setView(pl.p, { ...this.phoneView(pl), text: pl.solved != null ? `Cracked it in ${pl.rows.length}!` : 'Time! Here’s the livery…', rev: 'end' });
    }
    // Reveal the stripes one by one
    hud.countdown('');
    for (let i = 0; i < SLOTS; i++) {
      if (this.shutters) {
        this.shutters[i].userData.target = 1;
        this.stripes[i].material.color.set(HEX[this.secret[i]]);
        this.fx.emit({ pos: { x: (i - (SLOTS - 1) / 2) * STRIPE_GAP, y: 5.6, z: -8 }, vel: { x: 0, y: 0, z: 3 }, spread: 2.5, color: HEX[this.secret[i]], size: 0.7, grow: 2, life: 0.9, count: 18 });
      }
      sfx.reveal();
      this.hud(i + 1);
      await engine.wait(0.45);
    }
    await engine.wait(0.6);
    const results = rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        value: pl.solved != null ? 10000 - pl.solved : pl.best * 100 - Math.min(99, pl.bestAt),
        label: pl.solved != null ? `Cracked in ${pl.solved.toFixed(1)}s · ${pl.rows.length} ${pl.rows.length === 1 ? 'guess' : 'guesses'}` : pl.rows.length ? `Best: ${'●'.repeat(Math.floor(pl.best / 2))}${pl.best % 2 ? '◐' : ''} after ${pl.rows.length}` : 'No guess',
      })),
      true,
    );
    for (const r of results) if (r.place === 0) this.cars[this.players.findIndex((x) => x.p.id === r.id)].userData.cheer?.(5);
    return results;
  }

  hud(revealed = 0) {
    const left = Math.max(0, this.deadline - this.time);
    const secret = revealed
      ? `<div class="lv-secret">${this.secret.map((id, i) => `<i style="--c:${i < revealed ? HEX[id] : '#3a3236'}">${i < revealed ? id : '?'}</i>`).join('')}</div>`
      : '';
    this.ctx.hud.mg(`
      <div class="mg-timer ${this.firstSolve != null && this.running ? 'last-call' : ''}">${revealed ? 'REVEAL' : Math.ceil(left)}</div>
      ${this.firstSolve != null && this.running ? '<div class="mg-note">LAST CALL!</div>' : ''}
      ${secret}
      <div class="lv-boards">${this.players
        .map(
          (pl) => `<div class="lv-card ${pl.solved != null ? 'solved' : pl.done ? 'out' : ''}" style="--c:${pl.p.color}">
            <div class="lv-name">${esc(pl.p.name)}${pl.solved != null ? ` <b>✓ ${pl.rows.length}</b>` : ''}</div>
            ${pl.rows.map((r) => `<div class="lv-mini">${pegs(r.m)}</div>`).join('')}
            ${pl.done ? '' : `<div class="lv-mini typing"><span class="pegs">${'<i></i>'.repeat(SLOTS)}</span></div>`}
          </div>`,
        )
        .join('')}</div>`);
  }

  animate(dt, t) {
    for (const c of this.cars) c.userData.tick?.(dt, t);
    if (this.shutters) {
      for (const s of this.shutters) {
        s.userData.open += ((s.userData.target || 0) - s.userData.open) * Math.min(1, dt * 6);
        s.position.y = s.userData.open * 5.2;
        s.visible = s.userData.open < 0.98;
      }
      this.panel.rotation.y = Math.sin(t * 0.5) * 0.03;
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return {
      scores: Object.fromEntries(this.players.map((pl) => [pl.p.id, pl.solved != null ? 100 - pl.solved : pl.best])),
      out: [],
    };
  }

  labExtra() {
    return {
      solved: this.players.filter((pl) => pl.solved != null).length,
      n: this.players.length,
      guesses: this.players.filter((pl) => pl.solved != null).map((pl) => pl.rows.length),
      firstSolve: this.firstSolve,
      lastCallSolves: this.lastCallSolves,
    };
  }

  dispose() {
    this.offAnim?.();
  }
}

/** Bot: a code-breaker that picks guesses consistent with what it has learned, sometimes sloppily. */
function bot(game, p, skill, rng) {
  const all = [];
  const rec = (pre, left) => {
    if (pre.length === SLOTS) return all.push(pre);
    for (const c of left) rec([...pre, c], left.filter((x) => x !== c));
  };
  rec([], IDS);
  let next = 1.5 + rng() * 2;
  return {
    step(dt, t, view, send) {
      const pl = game.players.find((x) => x.p === p);
      if (!game.running || pl.done) return;
      if (t < next) return;
      // thinking time per guess, slower for weaker players and later guesses
      next = t + 5 + (1 - skill) * 7 + rng() * 4 + pl.rows.length * 0.5;
      // Weak players forget some of the clues
      const rows = pl.rows.filter(() => rng() < 0.45 + skill * 0.55);
      const ok = all.filter((code) => rows.every((r) => mark(r.g, code).join() === r.m.join()));
      const pick = ok.length ? ok[Math.floor(rng() * ok.length)] : all[Math.floor(rng() * all.length)];
      send({ t: 'guess', g: pick });
    },
  };
}

export default {
  id: 'livery-code',
  name: 'Livery Code',
  ownStart: false,
  howTo:
    'Crack the mystery livery: five stripes, seven paints, no paint used twice. Build a guess on your phone and send it. ✓ means right paint, right stripe; ↔ means the paint is in it but on another stripe; ✕ means it isn’t in it. First to crack it wins, and starts a short last call for everyone else!',
  controlsText: 'Tap paints to build a livery, then send',
  create: (ctx) => new LiveryCode(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const solvers = ok.reduce((a, r) => a + r.extra.solved, 0);
    const people = ok.reduce((a, r) => a + r.extra.n, 0);
    const g = ok.flatMap((r) => r.extra.guesses);
    return [
      { name: 'solve rate', value: people ? solvers / people : null, lo: 0.45, hi: 0.9, softLo: 0.2, softHi: 1, weight: 1 },
      { name: 'guesses', value: g.length ? g.reduce((a, x) => a + x, 0) / g.length : null, lo: 3.5, hi: 6, softLo: 2.5, softHi: 7.5, weight: 0.5 },
      // drama: someone still sneaks in during the last call
      { name: 'last-call solves', value: ok.length ? ok.filter((r) => r.extra.lastCallSolves > 0).length / ok.length : null, lo: 0.25, hi: 0.8, softLo: 0.05, softHi: 1, weight: 1 },
    ];
  },
  labGoals: { duration: [30, 80] },
};
