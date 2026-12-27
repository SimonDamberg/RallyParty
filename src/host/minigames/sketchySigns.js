import * as THREE from 'three';
import { inkOn, makeConfetti, makeParticles, makeShake, rankBy } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { INKS, PAPER, cleanStroke, paintStroke } from '../../shared/doodle.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { lettering } from '../world/nye/pictures.js';
import { CAN_DRAW, LOOKALIKES, doodle } from './doodles.js';

/**
 * Sketchy Signs: everybody paints a road sign on their phone, all at once and in a hurry. Then the
 * signs go up on the big billboard at the drive-in, one by one, and the others pick what it is
 * supposed to be from four things that look alike.
 */

const DRAW = 25;
const GUESS = 11;
const SHOW = 3.6; // looking at the answer
const BOARD = { z: -7, y: 1.7, paper: 11.4, panel: 7.4 };
const PX = -BOARD.panel / 2 - 0.2; // the middle of the sheet…
const QX = BOARD.paper / 2 + 0.2; // …and of the list beside it
const MID = BOARD.y + BOARD.paper / 2;
const FONT = { font: 'Saira, sans-serif', weight: 800, style: 'italic' };

// lab:tuning:start
const TUNING = {
  right: 2, // points for a right guess
  first: 1, // …and for being the first with it
  artist: 1, // for every right guess of your sign
};
// lab:tuning:end

const REMARKS = {
  none: ['A misunderstood genius.', 'Nobody saw that coming.', 'Very modern.', 'Bold. Wrong, but bold.', 'My eyes. I only have two.'],
  some: ['Half a masterpiece.', 'If you squint, yes.', 'Art divides people.', 'I would drive past it.'],
  all: ['Hang it in a museum!', 'Crystal clear!', 'Finally, a real artist.', 'I would buy that sign.'],
};

function buildDriveIn(S, { n, gap }) {
  const { kit: K, pen: p, C } = S;
  K.summer();
  S.table(-1.3, 90);
  S.base([-27, 27, -15, 11.5], { plate: 'SKETCHY SIGNS' });
  K.lawn([-27, 27, -15, 11.5], { step: 3, colors: ['#66804f', '#5f794a'] });
  // tarmac with a bay for every car
  p.ink('#5b5663', { kind: CRAFT.board }).quad([-17, 0.02, 9.6], [17, 0.02, 9.6], [17, 0.02, -4.6], [-17, 0.02, -4.6]);
  for (let i = 0; i <= n; i++) K.stripe([(i - n / 2) * gap, 1.4], [(i - n / 2) * gap, 7.4], 0.12, 0.032, '#e9dcc4');
  K.stripe([(-n / 2) * gap, 1.4], [(n / 2) * gap, 1.4], 0.12, 0.032, '#e9dcc4');

  // the billboard: posts, a frame, planks behind, and a gangway for whoever paints it
  const [w, h, z] = [BOARD.paper + BOARD.panel + 1.3, BOARD.paper + 0.9, BOARD.z];
  for (const x of [-w / 2 + 1.2, -w / 6, w / 6, w / 2 - 1.2]) {
    K.block(0.6, BOARD.y + h + 0.3, 0.6, C.woodDark, { x, z: z - 0.8, kind: KIND.wood, bevel: 0.06 });
    K.rod([x, BOARD.y + h * 0.7, z - 0.9], [x, 0, z - 4.2], 0.16, C.woodDark, { kind: KIND.wood });
    p.at(x, 0, z - 0.8, 0, () => K.dot(1, 0.9));
  }
  K.block(w, h, 0.4, C.wood, { y: BOARD.y - 0.45, z: z - 0.32, bevel: 0.06, kind: KIND.wood });
  for (const s of [-1, 1]) K.block(0.42, h + 0.3, 0.6, C.brand, { x: s * (w / 2 - 0.1), y: BOARD.y - 0.6, z: z - 0.16, bevel: 0.06, gloss: 0.4 });
  for (const y of [BOARD.y - 0.62, BOARD.y + BOARD.paper + 0.18]) K.block(w + 0.5, 0.42, 0.64, C.brand, { y, z: z - 0.14, bevel: 0.06, gloss: 0.4 });
  K.block(0.2, BOARD.paper, 0.3, C.brand, { x: (PX + BOARD.paper / 2 + QX - BOARD.panel / 2) / 2, y: BOARD.y, z: z - 0.06, bevel: 0.03 });
  K.block(w - 1, 0.14, 1.3, C.woodLight, { y: BOARD.y - 0.8, z: z + 1, kind: KIND.wood });
  for (let k = 0; k < 7; k++) K.rod([(k / 6 - 0.5) * (w - 1.6), BOARD.y - 0.8, z + 1.4], [(k / 6 - 0.5) * (w - 1.6), 0, z + 0.7], 0.08, C.wood, { kind: KIND.wood });
  INKS.slice(0, 6).forEach((c, k) => K.paintPot(-7.6 + k * 1.5 + (k % 2) * 0.3, BOARD.y - 0.66, z + 1.1, c, { s: 0.4, lid: 'off', ry: k * 2 }));
  // lamps leaning out over the top
  for (const x of [-7.4, -2.6, 2.6, 7.4]) {
    const y = BOARD.y + h;
    K.rod([x, y - 0.6, z], [x, y + 0.9, z + 1.3], 0.07, '#3a3230');
    p.at(x, y + 0.9, z + 1.4, { rx: 0.75 }, () => {
      K.turned([[0, 0.3], [0.2, 0.28], [0.62, -0.22], [0.58, -0.22], [0.16, 0.2]], C.gold, { seg: 18, kind: KIND.metal, gloss: 0.7 });
      p.at(0, -0.12, 0, 0, (q) => q.ink('#fff0c8', { glow: 1 }).ball(0.24, 9));
    });
  }
  K.shine(0, MID, z + 5, { r: 15, power: 0.7 });

  // sausages, and signs that did not make it
  K.booth(15.4, -3.2, -0.42, 0);
  p.at(15.4, 3.6, -3.2, { ry: -0.42, rz: 0.12 }, () => {
    p.ink('#b5532f', { gloss: 0.6 }).tube([[-1.7, 0.36, 0], [-0.9, 0.1, 0], [0, 0, 0], [0.9, 0.1, 0], [1.7, 0.36, 0]], 0.34, 12);
    p.ink('#e8bf86').tube([[-1.3, 0, 0.3], [0, -0.26, 0.36], [1.3, 0, 0.3]], 0.26, 9);
    p.ink('#e8bf86').tube([[-1.3, 0, -0.3], [0, -0.26, -0.36], [1.3, 0, -0.3]], 0.26, 9);
    p.ink('#f0b429', { gloss: 0.6 }).tube(Array.from({ length: 17 }, (_, i) => [-1.4 + i * 0.175, 0.37 + 0.03 * (i - 8) ** 2 * 0.1, Math.sin(i * 1.6) * 0.17]), 0.06, 6);
  });
  K.crowd(12.4, -0.4, { n: 4, spread: 1.2, fx: 0.6, fz: -1, seed: 4 });
  const old = [['FREE HOLES', '#2f6f86', -14.4, -2.4, 0.5, 0.1], ['LOST: 1 MOOSE', '#96142a', -17.8, -0.4, 0.75, -0.12], ['FRESH-ISH FISH', '#4f7a5c', -20.8, 2.6, 0.95, 0.06]];
  for (const [text, bg, x, zz, ry, rz] of old) p.at(x, 0, zz, { ry }, () => p.at(0, 0, 0, { rz }, () => {
    for (const s of [-1, 1]) K.block(0.16, 2.6, 0.16, C.woodDark, { x: s * 1.2, kind: KIND.wood });
    const uv = S.word(text, { bg, h: 64, line: false });
    K.block(3.3, 1.15, 0.12, bg, { y: 1.35, z: 0.1, bevel: 0.04 });
    p.ink('#ffffff').picture(0, 1.92, 0.17, 3, 3 / uv.aspect, uv);
    K.slab(3, 0.7, 0.8);
  }));
  // round about
  K.lights([-w / 2, BOARD.y + h, z], [-21, 5.2, 4], { sag: 1.6 });
  K.lights([w / 2, BOARD.y + h, z], [21, 5.2, 4], { sag: 1.6 });
  K.lamp(-21, 4, 5.2, 0.9);
  K.lamp(21, 4, 5.2, 0.9);
  for (const [x, zz, s] of [[-24, -8, 1.7], [-20.4, -11, 1.4], [-15.6, -12.4, 1.6], [15.2, -12, 1.5], [20, -10.4, 1.7], [24.2, -7, 1.45], [-24.6, 0, 1.2], [24.6, 0.4, 1.3]]) K.birch(x, zz, s);
  for (const [x, zz, r] of [[-13, -9, 1], [-18, -8, 1.2], [13.4, -9.4, 1.1], [18, -7.6, 1], [-24, 7, 1], [23.6, 7.6, 1.1], [-19, 9.6, 0.8], [19.4, 9.8, 0.8]]) K.bush(x, zz, r, { flowers: 5 });
}

/** A paper speech bubble over a car. */
function makeBubble(S) {
  const g = new THREE.Group();
  const paper = S.solid((p, K) => {
    K.block(3, 0.94, 0.12, CARD, { y: 0.2, bevel: 0.05 });
    K.upright([[-0.24, 0.24], [0, -0.1], [0.2, 0.24]], -0.05, 0.1, CARD);
  }, { parent: g });
  paper.castShadow = false;
  const face = S.card(2.86, 0.8, () => {}, { px: 384 });
  face.position.set(0, 0.67, 0.07);
  g.add(face);
  g.visible = false;
  return { g, say(text, color) { face.userData.draw((c, w, h) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    lettering(c, text, w / 2, h / 2, w * 0.9, h * 0.56, color === '#fdf3df' ? '#3a2a26' : '#fffaf0', FONT);
  }); } };
}

const shuffled = (a, rnd = Math.random) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

class SketchySigns {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    this.draw = ctx.practice ? 11 : DRAW;
    this.guess = ctx.practice ? 7 : GUESS;
    const n = ctx.players.length;
    const gap = n > 4 ? 3.3 : 3.9;
    const { scene, camera, stage } = makeSet({
      fov: 40.5,
      wide: 0.35 + n * 0.2, // (the row of drivers)
      sim: ctx.sim,
      box: [-27, 27, -15, 11.5],
      sun: { size: 25, elev: 44, azim: 200, target: [0, 2, -3], intensity: 2.1 },
      pool: [0, -1, 36, 34],
      lens: { near: [0.5, 0.9], far: [0.6, 1.2], size: 0.005 },
      look: { hemiIntensity: 0.95 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) {
      buildDriveIn(stage, { n, gap });
      const sky = stage.sky({ r: 72, h: 44, z: 4, y: -5, sky: [[0, '#2b3566'], [0.35, '#6a4a86'], [0.62, '#c8607a'], [0.82, '#f0a064'], [1, '#f6cf8e']], hills: [[0.8, 16, 0.006, '#6a4f7c'], [0.87, 12, 0.01, '#4d4468'], [0.93, 8, 0.014, '#393a55']] });
      sky.material.emissiveIntensity = 0.5;
      stage.hang([[-15, 15, -13, 1.1, 'moon'], [-20, 12.5, -12, 0.6], [16.5, 14.6, -13, 0.7, 'white'], [21, 12, -12, 0.6]]);
    }
    stage.finish();

    // the sheet and the list
    const lit = (m) => {
      const { material } = m;
      if (!material.map) return m;
      material.emissiveMap = material.map;
      material.emissive.set('#ffffff');
      material.emissiveIntensity = 0.3;
      return m;
    };
    this.paper = lit(stage.card(BOARD.paper, BOARD.paper, (g, w) => this.blank(g, w), { px: 1024 }));
    this.paper.position.set(PX, MID, BOARD.z);
    this.panel = lit(stage.card(BOARD.panel, BOARD.paper, () => {}, { px: 1024 }));
    this.panel.position.set(QX, MID, BOARD.z);
    scene.add(this.paper, this.panel);

    // everybody gets a word of their own, with three it could be taken for
    const sets = shuffled(LOOKALIKES);
    this.racers = ctx.players.map((p, i) => {
      const set = sets[i % sets.length];
      const can = p.bot || ctx.sim ? set.filter((w) => CAN_DRAW.has(w)) : set;
      const word = can[Math.floor(Math.random() * can.length)];
      const mesh = createCar(p, { label: true, labelScale: 1.25 });
      const x = (i - (n - 1) / 2) * gap;
      mesh.position.set(x, 0.02, 4.4);
      mesh.rotation.y = Math.PI;
      scene.add(mesh);
      const r = { p, x, mesh, word, options: shuffled(set), strokes: [], done: false, score: 0, slow: 0, pick: null, at: 0, rights: 0, hop: 0, seen: '', buzz: 0, note: '' };
      if (!ctx.sim) {
        r.bubble = makeBubble(stage);
        r.bubble.g.position.set(x, 2.72, 4.5);
        scene.add(r.bubble.g);
      }
      return r;
    });
    this.order = shuffled(this.racers);
    this.phase = 'draw';
    this.turn = -1;
    this.t = 0;
    this.time = 0;
    this.remark = '';
    if (!ctx.sim) {
      this.brush = this.makeBrush();
      this.puffs = makeParticles(scene, { max: 200 });
      this.confetti = makeConfetti(scene, 240);
      this.shake = makeShake();
      this.paintPanel();
    }
    this.updateCamera(0);
  }

  /** A paintbrush as long as a car, its tip at the origin. */
  makeBrush() {
    const g = new THREE.Group();
    this.stage.solid((p, K) => K.paintbrush(-4.75, -0.3, 0, 0, { color: '#6b4a33' }), { parent: g });
    const tip = new THREE.Mesh(this.stage.stamp((p) => p.at(-0.32, 0, 0, { rz: -Math.PI / 2 }, (q) => q.lathe([[0.25, -0.1], [0.22, 0.1], [0, 0.42]].reverse(), 12))), (this.tipPaint = this.stage.tint('#2b2628', { roughness: 0.4 })));
    g.add(tip);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0.52, -0.5, 0.86).normalize());
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  // ------------------------------------------------------------------ the paper

  blank(g, w) {
    g.fillStyle = '#e9d9b6';
    g.fillRect(0, 0, w, w);
    g.save();
    g.strokeStyle = 'rgba(150,20,42,0.85)';
    g.lineWidth = w * 0.012;
    g.strokeRect(w * 0.04, w * 0.04, w * 0.92, w * 0.92);
    lettering(g, 'COMING', w / 2, w * 0.27, w * 0.8, w * 0.17, '#96142a', FONT);
    lettering(g, 'SOON', w / 2, w * 0.45, w * 0.8, w * 0.17, '#96142a', FONT);
    lettering(g, 'PLEASE DO NOT', w / 2, w * 0.68, w * 0.8, w * 0.07, '#5a4338', FONT);
    lettering(g, 'LICK THE SIGNS', w / 2, w * 0.77, w * 0.8, w * 0.07, '#5a4338', FONT);
    g.restore();
  }

  /** While they paint on their phones, some of it lands on the poster. */
  splash(ink) {
    if (this.ctx.sim) return;
    this.paper.userData.draw((g, w) => {
      const x = w * (0.08 + Math.random() * 0.84);
      const y = w * (0.08 + Math.random() * 0.78);
      const r = w * (0.012 + Math.random() ** 2 * 0.034);
      g.save();
      g.beginPath();
      g.rect(w * 0.012, w * 0.012, w * 0.976, w * 0.976);
      g.clip();
      g.fillStyle = ink;
      const dot = (px, py, pr) => {
        g.beginPath();
        g.arc(px, py, pr, 0, 7);
        g.fill();
      };
      // a blob with some knobs on it, drops around it, and now and then one that runs
      dot(x, y, r);
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + Math.random() * 0.5;
        dot(x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, r * (0.24 + Math.random() * 0.26));
        if (k % 2) dot(x + Math.cos(a) * r * (1.6 + Math.random() * 1.8), y + Math.sin(a) * r * (1.6 + Math.random() * 1.8), r * (0.07 + Math.random() * 0.17));
      }
      if (r > w * 0.02) {
        const run = r * (1.6 + Math.random() * 3);
        g.fillRect(x - r * 0.14, y, r * 0.28, run);
        dot(x, y + run, r * 0.2);
      }
      g.restore();
    });
  }

  /** The list beside the sheet: who is painting, or what it could be. */
  paintPanel() {
    if (this.ctx.sim) return;
    const a = this.artist;
    this.panel.userData.draw((g, w, h) => {
      g.fillStyle = '#2f3b45';
      g.fillRect(0, 0, w, h);
      const line = (text, y, size, color, o = {}) => lettering(g, text, o.x ?? w / 2, y, o.w ?? w * 0.88, size, color, FONT);
      if (this.phase === 'draw') {
        line('PAINTING NOW', h * 0.08, h * 0.06, '#f2cf6a');
        const step = Math.min(0.14, 0.8 / this.racers.length);
        this.racers.forEach((r, i) => {
          const y = h * (0.21 + i * step);
          g.fillStyle = r.p.color;
          g.fillRect(w * 0.06, y - h * 0.045, w * 0.03, h * 0.09);
          line(r.p.name, y, h * 0.058, '#fdf3df', { x: w * 0.4, w: w * 0.56 });
          // a dab of every colour they used
          const used = [...new Set(r.strokes.map((s) => s.c))].slice(0, 5);
          if (r.done) line('DONE', y, h * 0.045, '#8fd08a', { x: w * 0.84, w: w * 0.24 });
          else used.forEach((c, k) => {
            g.fillStyle = INKS[c];
            g.beginPath();
            g.arc(w * (0.74 + k * 0.05), y, h * 0.02, 0, 7);
            g.fill();
          });
        });
        return;
      }
      if (!a) return;
      g.fillStyle = a.p.color;
      g.fillRect(0, 0, w, h * 0.17);
      line(`BY ${a.p.name.toUpperCase()}`, h * 0.09, h * 0.085, inkOn(a.p.color));
      line(this.phase === 'show' ? 'It was meant to be…' : 'What is it?', h * 0.225, h * 0.05, '#f2cf6a');
      a.options.forEach((word, i) => {
        const y = h * (0.335 + i * 0.137);
        const right = word === a.word;
        const show = this.phase === 'show';
        g.globalAlpha = show && !right ? 0.45 : 1;
        g.fillStyle = show && right ? '#2f9a58' : '#fdf3df';
        g.beginPath();
        g.roundRect(w * 0.06, y - h * 0.055, w * 0.88, h * 0.11, h * 0.02);
        g.fill();
        line(word.toUpperCase(), y + h * 0.003, h * 0.062, show && right ? '#fffaf0' : '#3a2a26', { w: w * 0.8 });
        g.globalAlpha = 1;
        if (!show) return;
        const who = this.racers.filter((r) => r.pick === i);
        who.forEach((r, k) => {
          g.fillStyle = r.p.color;
          g.strokeStyle = '#fffaf0';
          g.lineWidth = h * 0.005;
          g.beginPath();
          g.arc(w * (0.93 - k * 0.075), y + h * 0.05, h * 0.022, 0, 7);
          g.fill();
          g.stroke();
        });
      });
    });
  }

  // ------------------------------------------------------------------ the game

  get artist() {
    return this.order[this.turn];
  }

  step(dt) {
    this.time += dt;
    this.t += dt;
    if (this.phase === 'draw') {
      const busy = this.racers.some((r) => !r.done && r.p.connected !== false);
      if (this.t > this.draw + 0.6 || (!busy && this.t > 1)) this.next();
    } else if (this.phase === 'guess') {
      this.painting(dt);
      const left = this.racers.some((r) => r !== this.artist && r.pick == null && r.p.connected !== false);
      if (this.t > this.guess || (!left && this.t > this.paintFor * 0.75 + 0.5)) this.reveal();
    } else if (this.phase === 'show') {
      this.painting(dt);
      if (this.t > SHOW) this.next();
    }
  }

  next() {
    if (this.turn + 1 >= this.order.length) {
      this.phase = 'over';
      return;
    }
    this.turn++;
    this.phase = 'guess';
    this.t = 0;
    this.remark = '';
    const a = this.artist;
    this.total = a.strokes.reduce((q, s) => q + s.p.length / 2, 0);
    this.paintFor = Math.max(1.2, Math.min(3.8, this.total / 60));
    this.painted = 0;
    for (const r of this.racers) {
      r.pick = null;
      r.at = 0;
      if (r.bubble) r.bubble.g.visible = false;
    }
    this.paper.userData.draw((g, w) => {
      g.fillStyle = PAPER;
      g.fillRect(0, 0, w, w);
    });
    this.ctx.sfx.whoosh();
    this.paintPanel();
    for (const r of this.racers) this.sendView(r);
  }

  /** The sign appears the way it was painted, only faster. */
  painting() {
    const a = this.artist;
    if (this.ctx.sim || this.painted >= this.total) {
      if (this.brush) this.brush.visible = false;
      return;
    }
    const upto = Math.min(this.total, Math.ceil((this.t / this.paintFor) * this.total));
    let n = 0;
    let at = null;
    this.paper.userData.draw((g, w) => {
      for (const s of a.strokes) {
        const m = s.p.length / 2;
        const from = Math.max(0, this.painted - n);
        const to = Math.min(m, upto - n);
        if (to > from) {
          paintStroke(g, s, 0, 0, w, from, to);
          at = [s.p[(to - 1) * 2], s.p[(to - 1) * 2 + 1], s.c];
        }
        n += m;
        if (n >= upto) break;
      }
    });
    if (at) {
      this.brush.visible = true;
      this.brush.position.set(PX + (at[0] / 1000 - 0.5) * BOARD.paper, MID + (0.5 - at[1] / 1000) * BOARD.paper, BOARD.z + 0.12);
      this.tipPaint.color.set(INKS[at[2]]);
      if (Math.random() < 0.3) this.ctx.sfx.brush();
    }
    this.painted = upto;
  }

  reveal() {
    const { tune } = this;
    const { sfx } = this.ctx;
    const a = this.artist;
    this.phase = 'show';
    this.t = 0;
    const others = this.racers.filter((r) => r !== a);
    const right = others.filter((r) => r.pick != null && a.options[r.pick] === a.word).sort((x, y) => x.at - y.at);
    others.forEach((r) => {
      const ok = right.includes(r);
      r.gain = ok ? tune.right + (right[0] === r ? tune.first : 0) : 0;
      r.score += r.gain;
      r.slow += r.pick == null ? this.guess : r.at;
      r.buzz++;
      r.bad = !ok;
      this.ctx.feel(r.p, ok ? `+${r.gain}` : r.pick == null ? 'Too slow!' : 'Nope!', ok ? (right[0] === r ? 'great' : 'good') : 'bad');
      r.note = ok ? `Right! +${r.gain}${right[0] === r && others.length > 1 ? ' · first!' : ''}` : r.pick == null ? `Too slow! It was: ${a.word}` : `No! It was: ${a.word}`;
      if (ok) r.mesh.userData.cheer?.(1.6);
      else r.mesh.userData.sad?.(1.6);
      if (r.bubble) {
        r.bubble.say(r.pick == null ? '…' : `${a.options[r.pick]}${ok ? '!' : '?'}`.toUpperCase(), ok ? '#2f9a58' : r.pick == null ? '#8d8580' : '#c8402f');
        r.bubble.g.visible = true;
        r.bubble.t = 0;
      }
    });
    a.gain = right.length * tune.artist;
    a.score += a.gain;
    a.rights += right.length;
    a.buzz++;
    a.bad = !right.length;
    this.ctx.feel(a.p, right.length ? `+${a.gain}` : 'Nobody!', right.length ? 'great' : 'bad');
    a.note = right.length ? `${right.length} got it! +${a.gain}` : 'Nobody got it. Art is hard.';
    const list = REMARKS[!right.length ? 'none' : right.length === others.length ? 'all' : 'some'];
    this.remark = list[Math.floor(Math.random() * list.length)];
    if (right.length) {
      sfx.ding();
      sfx.crowdCheer();
      a.mesh.userData.cheer?.(1.6);
      this.confetti?.burst({ x: PX, y: MID + 2, z: BOARD.z + 1 }, [a.p.color, '#eec064', '#fffaf0'], 60, 6);
    } else {
      sfx.crowdBoo();
      a.mesh.userData.sad?.(2);
    }
    this.paintPanel();
    for (const r of this.racers) this.sendView(r);
  }

  // ------------------------------------------------------------------ phones

  view(p) {
    const r = this.racers.find((x) => x.p === p);
    const base = { screen: 'mg', controls: 'sketch', name: 'Sketchy Signs', buzz: r.buzz, bad: !!r.bad, k: this.turn };
    if (this.phase === 'draw') return { ...base, phase: 'draw', rev: 'draw', word: r.word, not: r.options.filter((w) => w !== r.word), secs: this.draw, text: '' };
    const a = this.artist;
    const show = this.phase !== 'guess';
    if (r === a) return { ...base, phase: 'wait', rev: `w${this.turn}`, word: r.word, text: show ? r.note : 'They are guessing yours!' };
    return { ...base, phase: 'guess', rev: `g${this.turn}`, options: a.options, secs: this.guess, answer: show ? a.options.indexOf(a.word) : null, text: show ? r.note : `What did ${a.p.name} paint?` };
  }
  sendView(r) {
    const v = this.view(r.p);
    const key = `${v.rev}|${v.text}|${v.answer}`;
    if (key === r.seen) return;
    r.seen = key;
    this.ctx.setView(r.p, v);
  }

  input(p, msg) {
    const r = this.racers.find((x) => x.p === p);
    if (!r || !this.running) return;
    if (this.phase === 'draw' && !r.done) {
      if (msg.t === 'stroke') {
        const s = cleanStroke(msg);
        if (!s || r.strokes.length >= 90) return;
        const dabs = r.strokes.some((o) => o.c === s.c);
        r.strokes.push(s);
        r.hop = 1;
        for (let k = 0; k < 4; k++) this.puffs?.emit({ pos: { x: r.x, y: 1.6, z: 4.2 }, vel: { x: (Math.random() - 0.5) * 3, y: 4 + Math.random() * 2, z: -1 }, spread: 1, color: INKS[s.c], size: 0.24, grow: 0.7, life: 0.7, gravity: 11 });
        if (!dabs) this.paintPanel();
        this.ctx.sfx.brush();
        this.splash(INKS[s.c]);
      } else if (msg.t === 'undo') r.strokes.pop();
      else if (msg.t === 'done' && r.strokes.length) {
        r.done = true;
        this.ctx.sfx.ding();
        this.paintPanel();
      }
    } else if (this.phase === 'guess' && msg.t === 'guess' && msg.k === this.turn && r !== this.artist && r.pick == null) {
      const i = Math.floor(Number(msg.i));
      if (!(i >= 0 && i < this.artist.options.length)) return;
      r.pick = i;
      r.at = this.t;
      r.hop = 1;
      this.ctx.sfx.click();
      if (r.bubble) {
        r.bubble.say(['GOT IT!', 'EASY!', 'I KNOW!', 'OH!'][Math.floor(Math.random() * 4)], '#fdf3df');
        r.bubble.g.visible = true;
        r.bubble.t = 0;
      }
    }
  }

  // ------------------------------------------------------------------ what you see

  updateCamera(dt) {
    const s = this.shake?.offset(dt);
    this.camera.position.set(0, 5, 22);
    if (s) this.camera.position.add(s);
    this.camera.lookAt(0, 6.33, -7);
  }

  effects(dt, t) {
    for (const r of this.racers) {
      r.hop = Math.max(0, r.hop - dt * 3.4);
      r.mesh.position.y = 0.02 + Math.abs(Math.sin(r.hop * Math.PI)) * 0.4;
      r.mesh.userData.tick(dt, t);
      const b = r.bubble;
      if (r.mesh.userData.label) r.mesh.userData.label.visible = !(b?.g.visible && this.phase === 'show');
      if (b?.g.visible) {
        b.t += dt;
        const k = Math.min(1, b.t / 0.22);
        b.g.scale.setScalar(k * (1 + Math.sin(k * Math.PI) * 0.22));
        b.g.rotation.z = Math.sin(t * 2.4 + r.x) * 0.035;
      }
    }
    this.puffs.update(dt);
    this.confetti.update(dt);
    this.updateCamera(dt);
  }

  board() {
    const chips = `<div class="mg-scores">${this.racers.map((r) => `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${r.score}</b></div>`).join('')}</div>`;
    if (this.phase === 'draw') {
      const left = Math.max(0, Math.ceil(this.draw - this.t));
      return `<div class="mg-row"><div class="mg-timer small${left <= 5 ? ' last-call' : ''}">${left}</div><div class="mg-big">Paint your sign!</div></div>`;
    }
    return chips + (this.phase === 'show' ? `<div class="mg-news">${this.remark}</div>` : '');
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    let tick = 0;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.step(dt);
        if (!this.ctx.sim) this.effects(dt, t);
        hud.mg(this.board());
        // (while they paint, the clock on the strip ticks by itself: see Hud.mg)
        const left = Math.ceil(this.guess - this.t);
        if (left !== tick && left <= 5 && left > 0 && this.phase === 'guess') sfx.tick();
        tick = left;
        if (this.phase !== 'over') return;
        this.running = false;
        this.off();
        const results = rankBy(this.racers.map((r) => ({ id: r.p.id, value: r.score - Math.min(0.9, r.slow / 100), label: `${r.score} point${r.score === 1 ? '' : 's'}` })), true);
        const w = this.racers.find((r) => r.p.id === results.find((x) => x.place === 0).id);
        w.mesh.userData.cheer?.(8);
        this.confetti?.burst({ x: w.x, y: 3, z: 4 }, [w.p.color, '#eec064', '#fffaf0'], 120, 7);
        sfx.crowdCheer();
        this.off = this.ctx.sim ? null : engine.onUpdate((d, tt) => this.effects(d, tt));
        resolve(results);
      });
    });
  }

  labState() {
    return { scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.score])), out: [] };
  }
  labExtra() {
    return { rights: this.racers.map((r) => r.rights / Math.max(1, this.racers.length - 1)) };
  }
  dispose() {
    this.off?.();
  }
}

/** Paints from its book of doodles; guesses right more often the sharper it is, and the more there is to see. */
function bot(game, p, skill, rng) {
  const r = game.racers.find((x) => x.p === p);
  let strokes = null;
  let wait = 0;
  let turn = -1;
  let when = 0;
  let pick = 0;
  return {
    step(dt, t, view, send) {
      if (!game.running) return;
      if (game.phase === 'draw') {
        if (!strokes) {
          strokes = doodle(r.word, rng, 1 - skill * 0.8);
          wait = 1 + rng() * 2;
          // (takes most of the time there is)
          r.pace = ((game.draw - 6) * (0.6 + rng() * 0.35)) / Math.max(1, strokes.length);
        }
        if (r.done || (wait -= dt) > 0) return;
        const s = strokes.shift();
        if (!s) return void send({ t: 'done' });
        wait = r.pace * (0.6 + rng() * 0.8);
        return void send({ t: 'stroke', c: s.c, w: s.w, p: s.p });
      }
      if (game.phase !== 'guess' || game.artist === r || r.pick != null) return;
      const a = game.artist;
      if (turn !== game.turn) {
        turn = game.turn;
        const right = a.options.indexOf(a.word);
        const clear = Math.min(1, a.strokes.length / 4) * 0.62;
        const knows = rng() < 0.22 + clear * (0.45 + skill * 0.75);
        pick = knows ? right : Math.floor(rng() * a.options.length);
        when = game.paintFor * (0.35 + rng() * 0.5) + (1 - skill) * 2.6 * rng() + 0.7 + (knows ? 0 : rng() * 2);
      }
      if ((when -= dt) <= 0) send({ t: 'guess', k: game.turn, i: pick });
    },
  };
}

export default {
  id: 'sketchy-signs',
  name: 'Sketchy Signs',
  howTo: `You have ${DRAW} seconds to paint a secret word on your phone. Then the signs go up on the billboard one by one, and everyone else guesses. A right guess gives 2 points, the fastest one more, and the artist gets 1 for everyone who got it.`,
  controlsText: 'Paint with your finger, then guess',
  practice: 22,
  create: (ctx) => new SketchySigns(ctx),
  bot,
  tuning: TUNING,
  labGoals: { duration: [35, 100] },
  labChecks: (records) => {
    const all = records.flatMap((q) => q.extra?.rights || []);
    return [{ name: 'signs understood', value: all.length ? all.reduce((x, y) => x + y, 0) / all.length : null, lo: 0.4, hi: 0.85, softLo: 0.2, softHi: 0.98, weight: 1 }];
  },
};
