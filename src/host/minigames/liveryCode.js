import * as THREE from 'three';
import { rankBy, makeConfetti, makeParticles } from './common.js';
import { createCar } from '../world/car.js';
import { clamp } from '../engine.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { BRASS, CARD, KIND, makeSet } from '../world/model/stage.js';
import { num } from '../../shared/svenska.js';

// lab:tuning:start
const TUNING = {
  timeLimit: 80,
  lastCall: 15,
  maxRows: 8,
};
// lab:tuning:end
const RANGES = { timeLimit: [55, 100], lastCall: [8, 25], maxRows: [6, 10] };

export const LIVERY_PAINTS = [
  { id: 'R', letter: 'R', name: 'Röd', hex: '#c8102e' },
  { id: 'O', letter: 'O', name: 'Orange', hex: '#ff7a1a' },
  { id: 'Y', letter: 'S', name: 'Solgul', hex: '#ffd000' },
  { id: 'G', letter: 'G', name: 'Grön', hex: '#00a86b' },
  { id: 'B', letter: 'B', name: 'Blå', hex: '#1e5bff' },
  { id: 'P', letter: 'L', name: 'Lila', hex: '#8b3fe4' },
  { id: 'W', letter: 'V', name: 'Vit', hex: '#f4f1ec' },
];
const IDS = LIVERY_PAINTS.map((p) => p.id);
const HEX = Object.fromEntries(LIVERY_PAINTS.map((p) => [p.id, p.hex]));
const LETTER = Object.fromEntries(LIVERY_PAINTS.map((p) => [p.id, p.letter]));
const SLOTS = 5;
const STRIPE_GAP = 2.1;
const SLOT = 3.3;
const [START, FLAG] = [-2, -6.3]; // the cars drive from here to the panel as their guesses get closer
const SHOWN = 4; // rows on a driver's card on the big screen (the last ones)

/** A letter in a white roundel, like the numbers on the cars. */
const roundel = (letter) => (g, w, h) => {
  g.fillStyle = CARD;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = '#2b2426';
  g.lineWidth = w * 0.035;
  g.beginPath();
  g.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2);
  g.stroke();
  g.font = `italic 800 ${Math.round(h * 0.64)}px Saira, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, w * 0.485, h * 0.54);
};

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

/**
 * The model maker's own bench: a green cutting mat to stand on, a pegboard full of tools behind,
 * and on the shelves the seven paints, the threads and tapes, and some houses not yet on any map.
 */
function buildWorkshop(S, n) {
  const { pen: p, kit: K, C } = S;
  S.table(-0.3, 80);
  // the cutting mat
  K.block(46, 0.28, 25, '#1f5f4c', { y: -0.29, z: 0.5, bevel: 0.08 });
  S.painting(45.4, 24.4, (g, w, h) => {
    g.fillStyle = '#2c7561';
    g.fillRect(0, 0, w, h);
    const u = w / 45.4;
    const line = (a, b, c, d, k, al) => {
      g.strokeStyle = `rgba(236,240,205,${al})`;
      g.lineWidth = k;
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c, d);
      g.stroke();
    };
    const m = u * 1.1;
    for (let i = 0; i <= 43; i++) line(m + i * u, m, m + i * u, h - m, i % 5 ? 1 : 2.4, i % 5 ? 0.2 : 0.42);
    for (let i = 0; i <= 22; i++) line(m, m + i * u, w - m, m + i * u, i % 5 ? 1 : 2.4, i % 5 ? 0.2 : 0.42);
    for (const a of [0.12, 0.62]) {
      line(w * a, h - m, w * a + (h - 2 * m), m, 1.6, 0.34);
      line(w * (a + 0.24), h - m, w * (a + 0.24) - (h - 2 * m) * 0.58, m, 1.6, 0.34);
    }
    g.fillStyle = 'rgba(236,240,205,.6)';
    g.font = `700 ${Math.round(u * 0.6)}px Saira, sans-serif`;
    g.textAlign = 'center';
    for (let i = 5; i < 43; i += 5) g.fillText(String(i), m + i * u, h - m * 0.28);
  }, { px: 2048, y: 0.002, z: 0.5 });

  // the wall: a pegboard with tools on it
  const WALL = -12.6;
  const wall = S.card(74, 24, (g, w, h) => {
    g.fillStyle = '#c99e6d';
    g.fillRect(0, 0, w, h);
    const u = w / 74;
    for (let y = 0.5; y < 24; y++) for (let x = 0.5; x < 74; x++) {
      g.fillStyle = 'rgba(255,236,205,.45)';
      g.beginPath();
      g.arc(x * u, (y + 0.05) * u, u * 0.17, 0, 7);
      g.fill();
      g.fillStyle = '#5d3f2b';
      g.beginPath();
      g.arc(x * u, y * u, u * 0.145, 0, 7);
      g.fill();
    }
  }, { px: 2048 });
  wall.position.set(0, 11.6, WALL);
  S.scene.add(wall);
  K.block(74, 0.9, 0.5, C.woodDark, { y: -0.3, z: WALL + 0.2, kind: KIND.wood, bevel: 0.05 });

  // shelves: paints on both sides below, thread and tape, and houses above
  const d = 2.4;
  for (const s of [-1, 1]) {
    K.wallShelf(s * 13.6, 3.6, WALL, 11.4, d);
    K.wallShelf(s * 13.6, 8.6, WALL, 11.4, d);
  }
  LIVERY_PAINTS.forEach((c, i) => K.paintPot(-18.1 + i * 1.52, 3.6, WALL + 1.3, c.hex, { s: 0.66, lid: 'on' }));
  [['#c8102e', 0], ['#1e5bff', 0], ['#ffd000', 0], ['#00a86b', 0]].forEach(([c], i) => K.spool(9.2 + i * 1.75, 3.6, WALL + 1.3, c, { s: 0.92 }));
  K.tape(16.2, 3.6, WALL + 1.3, '#ff7a1a', { s: 0.82 });
  K.tape(16.2, 4.22, WALL + 1.3, '#f4f1ec', { s: 0.78 });
  K.tape(18.2, 3.6, WALL + 1.3, '#8b3fe4', { s: 0.82 });
  p.at(0, 8.6, WALL + 1.25, { s: 1 }, () => {
    for (const [x, hue, k] of [[-17.4, 3, 1], [-14.6, 0, 2], [-11.6, 6, 3]]) p.at(x, 0, 0, { s: 0.42 }, () => K.cottage(0, 0, 0, { w: 5.2, d: 4, floors: 2 + (k % 2), hue, seed: k * 7, detail: 1, roof: k === 2 ? 'front' : 'gable' }));
    for (const [x, s] of [[-9.6, 0.5], [-8.8, 0.36]]) K.brush(x, 0.2, s);
    K.matchbox(11.1, 0, 0.1, 0.08, { out: 0 });
    K.jar(15.3, 0, 0.05, { s: 0.62 });
    K.glue(17.8, 0, 0, { s: 0.62, ry: -0.2 });
  });
  // hanging between them and the panel
  const hang = (x, y, rz, fn) => p.at(x, y, WALL + 0.12, { rx: Math.PI / 2 }, () => p.at(0, 0, 0, { ry: rz }, fn));
  hang(-22.6, 9.2, -Math.PI / 2, () => K.scissors(0, 0, 0, 0, { open: 0.13 }));
  hang(22.6, 9.6, -Math.PI / 2, () => K.ruler(0, 0, 0, 0, { len: 11 }));
  hang(24.6, 9.8, -Math.PI / 2, () => K.paintbrush(0, 0, 0, 0, { color: '#2f6f86' }));
  hang(-25.4, 10, Math.PI / 2, () => K.pencil(0, 0, 0, 0, { color: '#2f6f86' }));
  // the plan everything was built from
  const plan = S.card(8.4, 3.1, (g, w, h) => {
    g.fillStyle = '#2b5380';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(230,240,255,.16)';
    g.lineWidth = 1;
    for (let x = 0; x < w; x += h / 12) for (const [a, b, c, e] of [[x, 0, x, h], [0, x, w, x]]) {
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c, e);
      g.stroke();
    }
    g.strokeStyle = '#e6f0ff';
    g.lineWidth = h * 0.018;
    g.lineJoin = 'round';
    g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88);
    const X = (v) => w * 0.5 + v * h * 0.3;
    const Y = (v) => h * 0.72 - v * h * 0.3;
    g.beginPath();
    [[-3, 0.2], [-2.7, 0.75], [-1.6, 0.85], [-0.9, 1.5], [0.8, 1.5], [1.4, 0.9], [2.9, 0.65], [3.05, 0.2]].forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(y)));
    g.closePath();
    g.stroke();
    for (const x of [-1.9, 1.95]) for (const r of [0.46, 0.2]) {
      g.beginPath();
      g.arc(X(x), Y(0.18), r * h * 0.3, 0, 7);
      g.stroke();
    }
    g.fillStyle = '#e6f0ff';
    g.font = `700 ${Math.round(h * 0.09)}px Saira, sans-serif`;
    g.fillText('RALLYPARTY  1:43', h * 0.14, h * 0.2);
  }, { px: 768 });
  plan.position.set(13.6, 13.4, WALL + 0.06);
  S.scene.add(plan);
  p.at(-13.6, 13.4, WALL + 0.05, 0, () => {
    K.block(8.4, 2.6, 0.12, CARD, { y: -1.3 });
    LIVERY_PAINTS.forEach((c, i) => p.ink(c.hex, { gloss: 0.3 }).box(0.92, 1.7, 0.05, { x: (i - 3) * 1.12, y: -0.85, z: 0.07, bevel: 0.01 }));
  });

  // on the mat: work in progress, and the crew
  K.deskLamp(-19.5, 0, -6.6, -0.5, { s: 1.02 });
  K.paintPot(17.4, 0, -6.2, '#c8102e', { s: 1.1 });
  K.paintbrush(14.2, 0, -2.2, 0.5, { color: '#c8102e' });
  K.pencil(-15.4, 0, 0.2, 1.15);
  K.tape(18.8, 0, 1.6, '#1e5bff', { s: 1.2 });
  K.clothesPeg(-18.8, 0, 3.4, 0.7);
  for (const [x, z, a] of [[-12.2, -8.2, 0.3], [-11.4, -6.9, 1.2], [12, -8.8, 0.8]]) K.block(1.5, 0.7, 0.9, C.woodLight, { x, z, ry: a, kind: KIND.wood, bevel: 0.04 });
  for (const s of [-1, 1]) K.crowd(s * Math.max(9, (n * SLOT) / 2 + 1.6), -6.6, { n: 4, spread: 1.3, fx: -s * 0.7, fz: -0.5, wave: 0 });
  // how close is everyone? A lane of tape for each, up to a chequered line in front of the panel
  const W = (n * SLOT) / 2;
  K.chequers(-W, W, FLAG - 1.7, FLAG - 0.9, { size: 0.4 });
  for (let i = 0; i <= n; i++) K.stripe([-W + i * SLOT, START + 2], [-W + i * SLOT, FLAG - 0.9], 0.09, 0.012, CARD);
}

const pegs = (m) => `<span class="pegs">${m.map((x) => `<i class="${x}"></i>`).join('')}</span>`;

/**
 * Crack the mystery livery: five stripes from seven paints, no paint used twice. Everyone
 * guesses at once on their phone and gets word-game marks per stripe. The better a guess, the
 * closer that car drives to the panel, and a blind rattles when somebody has its stripe right.
 * First to crack it wins, and starts a short last call for everyone else.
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
    this.players = ctx.players.map((p) => ({ p, rows: [], solved: null, done: false, best: 0, bestAt: 0, typing: 0, hits: new Set() }));
    const { scene, camera, stage } = makeSet({
      sim: ctx.sim,
      box: [-27, 27, -13, 15],
      sun: { size: 23, elev: 44, target: [0, 2, -3] },
      pool: [0, -3, 32, 24],
      lens: { near: [0.45, 1.1], far: [0.3, 1] },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) {
      buildWorkshop(stage, ctx.players.length);
      stage.finish();
      this.buildPanel();
    }
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 160 });
    const n = ctx.players.length;
    this.cars = this.players.map((pl, i) => {
      const mesh = createCar(pl.p, { label: true, labelScale: 1.15 });
      mesh.position.set((i - (n - 1) / 2) * SLOT, 0, START);
      mesh.rotation.y = Math.PI;
      scene.add(mesh);
      return mesh;
    });
    // Framed so the mystery panel sits clear below the timer and the cars above the boards
    camera.position.set(0, 10.6, 18.8);
    camera.lookAt(0, 3.4, -4.6);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  /** The mystery livery: a framed board with five painted stripes, each behind a roller blind. */
  buildPanel() {
    const { stage: S, scene } = this;
    const { C } = S;
    const panel = new THREE.Group();
    panel.position.set(0, 5.6, -8.6);
    scene.add(panel);
    S.solid((p, K) => {
      const wood = { kind: KIND.wood, gloss: 0.35, bevel: 0.08 };
      p.ink('#2b2426').box(10.8, 5, 0.12, { y: -2.5, z: -0.12 });
      for (const s of [-1, 1]) {
        K.block(0.5, 5.9, 0.7, C.frameWood, { x: s * 5.55, y: -2.95, z: -0.05, ...wood });
        K.block(11.6, 0.5, 0.7, C.frameWood, { y: s > 0 ? 2.45 : -2.95, z: -0.05, ...wood });
        p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).box(0.07, 4.9, 0.1, { x: s * 5.3, y: -2.45, z: 0.25 }).box(10.6, 0.07, 0.1, { y: s > 0 ? 2.38 : -2.45, z: 0.25 });
      }
      for (let k = 0; k < 18; k++) for (const s of [-1, 1]) K.bulb((k - 8.5) * 0.64, s * 2.7, 0.36, 0.1);
      for (let k = 0; k < 7; k++) for (const s of [-1, 1]) K.bulb(s * 5.55, (k - 3) * 0.72, 0.36, 0.1);
      // it hangs on a stand of two turned posts
      for (const s of [-1, 1]) p.at(s * 6.15, -5.6, -0.1, 0, () => {
        K.turned([[0.85, 0], [0.85, 0.2], [0.5, 0.36], [0.24, 0.6], [0.2, 1.6], [0.3, 1.8], [0.2, 2.0], [0.18, 8.9], [0.3, 9.0]], C.woodDark, { seg: 18, kind: KIND.wood, gloss: 0.3, crease: 0.5 });
        K.orb(0, 9.3, 0, 0.36, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 16 });
      });
    }, { parent: panel });
    const title = S.sign('HEMLIG LACKERING', { w: 7.4, h: 0.92, px: 1024, glow: 0.35, frame: C.frameWood });
    title.position.set(0, 3.52, 0.2);
    panel.add(title);

    this.stripes = [];
    this.blinds = [];
    const W = STRIPE_GAP - 0.16;
    const H = 4.72;
    const stripe = S.stamp((p, K) => K.block(STRIPE_GAP - 0.24, H, 0.1, '#ffffff', { y: -H / 2, bevel: 0.03, gloss: 0.6 }));
    const slat = S.stamp((p, K) => {
      K.block(W + 0.06, 0.2, 0.16, C.woodLight, { y: -0.1, bevel: 0.04, kind: KIND.wood, gloss: 0.3 });
      K.rod([0, -0.1, 0.06], [0, -0.42, 0.06], 0.025, CARD, { seg: 5 });
      K.orb(0, -0.5, 0.06, 0.1, C.gold, { kind: KIND.metal, gloss: 0.7, seg: 10 });
    });
    const roll = S.stamp((p, K) => p.at(0, 0, 0, { rz: Math.PI / 2 }, () => K.turned([[0, -W / 2], [0.14, -W / 2], [0.14, W / 2], [0, W / 2]], C.brand, { seg: 14, gloss: 0.2 })));
    const cloth = S.card(W, H, (g, w, h) => {
      g.fillStyle = C.brand;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,240,220,.09)';
      for (let x = 0; x < w; x += w / 5) g.fillRect(x, 0, w / 10, h);
      g.strokeStyle = '#f4cf83';
      g.lineWidth = w * 0.02;
      g.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
      g.fillStyle = '#ffd98a';
      g.font = `800 ${Math.round(h * 0.42)}px Saira, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('?', w / 2, h * 0.53);
    }, { px: 640 });
    for (let i = 0; i < SLOTS; i++) {
      const x = (i - (SLOTS - 1) / 2) * STRIPE_GAP;
      const paint = new THREE.Mesh(stripe, S.tint('#555555'));
      paint.position.set(x, 0, 0);
      paint.receiveShadow = true;
      const sheet = new THREE.Mesh(cloth.geometry.clone(), cloth.material);
      sheet.position.set(x, 0, 0.24);
      const bar = new THREE.Mesh(slat, S.material);
      bar.position.set(x, -H / 2, 0.24);
      const roller = new THREE.Mesh(roll, S.material);
      roller.position.set(x, H / 2 - 0.02, 0.22);
      for (const m of [sheet, bar, roller]) m.castShadow = m.receiveShadow = true;
      panel.add(paint, sheet, bar, roller);
      // behind the blind, the letter the paint has on the phones
      const letter = S.card(1.3, 1.3, () => {}, { px: 192 });
      letter.geometry = new THREE.CircleGeometry(0.65, 40);
      letter.position.set(x, 0, 0.07);
      panel.add(letter);
      this.stripes.push({ paint, letter });
      this.blinds.push({ sheet, bar, roller, x, open: 0, target: 0, H, rattle: 0 });
    }
    this.panel = panel;
  }

  /** Roll a blind up: what is left of it hangs from the roller. */
  roll(b, dt, t) {
    if (b.rattle > 0) {
      b.rattle = Math.max(0, b.rattle - dt * 1.4);
      const k = Math.sin(t * 46) * b.rattle ** 2;
      b.sheet.rotation.z = k * 0.03;
      b.bar.rotation.z = k * 0.09;
      b.bar.position.x = b.x + k * 0.07;
    }
    if (b.open === b.target) return;
    b.open = b.target - b.open < 0.004 ? b.target : b.open + (b.target - b.open) * Math.min(1, dt * 6);
    const left = Math.max(0.02, 1 - b.open);
    const { position, uv } = b.sheet.geometry.attributes;
    for (const i of [2, 3]) {
      position.setY(i, b.H / 2 - b.H * left);
      uv.setY(i, 0);
    }
    for (const i of [0, 1]) uv.setY(i, left);
    position.needsUpdate = uv.needsUpdate = true;
    b.bar.position.y = b.H / 2 - b.H * left;
    b.roller.rotation.x = -b.open * 20;
    b.roller.scale.set(1, 1 + b.open * 0.7, 1 + b.open * 0.7);
  }

  // ------------------------------------------------------------------ phone

  phoneView(pl) {
    const solved = pl.solved != null;
    const text = solved
      ? `Knäckt på ${pl.rows.length} försök! 🎉`
      : pl.done
        ? 'Slut på försök. Snart kommer svaret!'
        : this.firstSolve != null
          ? `SISTA CHANSEN! ${Math.max(0, Math.ceil(this.deadline - this.time))} s kvar`
          : 'Fem ränder, sju färger, ingen färg två gånger';
    return {
      screen: 'mg',
      controls: 'livery',
      name: 'Färgkoden',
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
    if (!this.running) return;
    const pl = this.players.find((x) => x.p === p);
    if (!pl || pl.done) return;
    if (msg.t === 'draft') {
      // (how many paints they have picked, not which)
      const n = clamp(Math.round(Number(msg.n)) || 0, 0, SLOTS);
      if (n > pl.typing) this.ctx.sfx.tok(5 - n * 0.7);
      pl.typing = n;
      return;
    }
    if (msg.t !== 'guess' || !Array.isArray(msg.g) || msg.g.length !== SLOTS || !msg.g.every((g) => IDS.includes(g))) return;
    const m = mark(msg.g, this.secret);
    pl.rows.push({ g: [...msg.g], m });
    pl.typing = 0;
    const score = m.reduce((a, x) => a + (x === 'hit' ? 2 : x === 'near' ? 1 : 0), 0);
    if (score > pl.best) {
      pl.best = score;
      pl.bestAt = this.time;
    }
    const car = this.cars[this.players.indexOf(pl)];
    const { sfx, float, feel } = this.ctx;
    // the blind of a stripe that is right for the first time
    const fresh = m.map((x, i) => (x === 'hit' && !pl.hits.has(i) ? i : -1)).filter((i) => i >= 0);
    for (const i of fresh) {
      pl.hits.add(i);
      if (this.blinds) this.blinds[i].rattle = 1;
    }
    if (m.every((x) => x === 'hit')) {
      pl.solved = this.time;
      pl.done = true;
      sfx.fanfare();
      feel(p, 'Knäckt!', 'win');
      float(car.position, `KNÄCKT PÅ ${pl.rows.length}!`, palette.gold[300]);
      car.userData.cheer?.(3);
      this.confetti.burst(car.position.clone().setY(2.2), this.secret.map((id) => HEX[id]), 60);
      if (this.firstSolve == null) {
        this.firstSolve = this.time;
        this.deadline = Math.min(this.deadline, this.time + this.T.lastCall);
        this.ctx.hud.toast?.(`<b>${esc(p.name)}</b> knäckte koden! <b>${this.T.lastCall} sekunder</b> kvar för alla andra`, 2600);
        sfx.whistle();
        for (const o of this.players)
          if (o !== pl) {
            this.ctx.setView(o.p, this.phoneView(o));
            if (!o.done) feel(o.p, 'Sista chansen!', 'bad');
          }
      } else this.lastCallSolves++;
    } else {
      if (pl.rows.length >= this.T.maxRows) {
        pl.done = true;
        feel(p, 'Slut på försök!', 'out');
      }
      if (fresh.length) sfx.rattle();
      else sfx.clunk();
      if (score === pl.best && pl.bestAt === this.time) sfx.rev();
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
      this.ctx.setView(pl.p, { ...this.phoneView(pl), text: pl.solved != null ? `Knäckt på ${pl.rows.length} försök!` : 'Tiden är ute! Så här såg den ut…', rev: 'end' });
    }
    // Reveal the stripes one by one
    hud.countdown('');
    for (let i = 0; i < SLOTS; i++) {
      if (this.blinds) {
        this.blinds[i].target = 1;
        this.stripes[i].paint.material.color.set(HEX[this.secret[i]]);
        this.stripes[i].letter.userData.draw(roundel(LETTER[this.secret[i]]));
        this.fx.emit({ pos: { x: (i - (SLOTS - 1) / 2) * STRIPE_GAP, y: 5.6, z: -8 }, vel: { x: 0, y: 0, z: 3 }, spread: 2.5, color: HEX[this.secret[i]], size: 0.7, grow: 2, life: 0.9, count: 18 });
      }
      sfx.reveal();
      this.hud(true);
      await engine.wait(0.45);
    }
    await engine.wait(0.6);
    const results = rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        value: pl.solved != null ? 10000 - pl.solved : pl.best * 100 - Math.min(99, pl.bestAt),
        label: pl.solved != null ? `Knäckt på ${num(pl.solved, 1)} s · ${pl.rows.length} försök` : pl.rows.length ? `Bäst: ${'●'.repeat(Math.floor(pl.best / 2))}${pl.best % 2 ? '◐' : ''} på ${pl.rows.length} försök` : 'Ingen gissning',
      })),
      true,
    );
    for (const r of results) if (r.place === 0) this.cars[this.players.findIndex((x) => x.p.id === r.id)].userData.cheer?.(5);
    return results;
  }

  hud(revealed = false) {
    const left = Math.max(0, this.deadline - this.time);
    const last = this.firstSolve != null && this.running;
    const row = (inner, cls = '') => `<div class="lv-mini ${cls}">${inner}</div>`;
    const dots = (on) => `<span class="pegs">${Array.from({ length: SLOTS }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</span>`;
    // (one line only: right below it hangs the sign over the mystery livery)
    this.ctx.hud.mg(`
      <div class="mg-timer ${last ? 'last-call' : ''}">${revealed ? 'FACIT' : `${last ? 'SISTA CHANSEN ' : ''}${Math.ceil(left)}`}</div>
      <div class="lv-boards">${this.players
        .map(
          (pl) => `<div class="lv-card ${pl.solved != null ? 'solved' : pl.done ? 'out' : ''}" style="--c:${pl.p.color}">
            <div class="lv-name">${esc(pl.p.name)}${pl.solved != null ? ` <b>✓ ${pl.rows.length}</b>` : ''}</div>
            ${pl.rows.slice(pl.done ? -SHOWN : 1 - SHOWN).map((r) => row(pegs(r.m))).join('')}
            ${pl.done ? '' : row(dots(pl.typing), 'typing')}
            ${row(dots(0), 'none').repeat(Math.max(0, SHOWN - pl.rows.length - (pl.done ? 0 : 1)))}
          </div>`,
        )
        .join('')}</div>`);
  }

  animate(dt, t) {
    this.cars.forEach((c, i) => {
      // closer with every better guess
      const pl = this.players[i];
      const z = START + (FLAG - START) * (pl.solved != null ? 1 : (0.84 * pl.best) / (SLOTS * 2));
      const go = Math.min(c.position.z - z, dt * 2.6);
      if (go > 1e-4) c.position.z -= go;
      c.userData.state.moving = go > 1e-4 ? 0.8 : 0;
      c.userData.tick?.(dt, t);
    });
    if (this.blinds) for (const b of this.blinds) this.roll(b, dt, t);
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
  let draft = 0;
  return {
    step(dt, t, view, send) {
      const pl = game.players.find((x) => x.p === p);
      if (!game.running || pl.done) return;
      const n = clamp(SLOTS - Math.ceil((next - t) / 0.8), 0, SLOTS);
      if (n !== draft) send({ t: 'draft', n: (draft = n) });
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
  name: 'Färgkoden',
  ownStart: false,
  howTo:
    'Knäck den hemliga lackeringen: fem ränder, sju färger och ingen färg två gånger. Bygg en gissning på mobilen och skicka den. ✓ betyder rätt färg på rätt plats, ↔ att färgen finns med men på en annan plats, ✕ att den inte är med alls. Den som knäcker koden först vinner, och sedan får de andra en sista chans!',
  controlsText: 'Tryck på färgerna och skicka din gissning',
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
