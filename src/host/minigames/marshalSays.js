import * as THREE from 'three';
import { rankBy, makeConfetti, makeParticles } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { FLAGS } from '../../shared/constants.js';
import { flagTexture } from '../world/textures.js';
import { BRASS, CARD, KIND, makeSet } from '../world/model/stage.js';
import { num } from '../../shared/svenska.js';

// lab:tuning:start
const TUNING = {
  window0: 2.2,
  decay: 0.93,
  windowMin: 0.85,
  trickP: 0.28,
  slowFrom: 9,
};
// lab:tuning:end
const RANGES = { window0: [1.6, 3], decay: [0.88, 0.98], windowMin: [0.6, 1.2], trickP: [0.15, 0.4], slowFrom: [5, 14] };

const IDS = FLAGS.map((f) => f.id);
const NAME = Object.fromEntries(FLAGS.map((f) => [f.id, f.name.toUpperCase()]));
const SLOT = 3.3;
const MAX_CALLS = 26;
const DECOY = 0.45; // s between two flags from somebody who is out

const RAILS = -13.6; // the railway behind the marshal's tower

/** A level crossing in the hills: the marshal's signal tower, the board on its posts, and a railway behind. */
function buildCrossing(S, n) {
  const { pen: p, kit: K, C } = S;
  const W = (Math.max(5, n) * SLOT + 6) / 2;
  S.table(-1.7, 120);
  S.base([-46, 46, -47, 8.5], { plate: 'FLAGGVAKTEN SÄGER' });
  K.road(-W, W, -11.4, 8.5, { lines: 0.6 });
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * SLOT;
    K.stripe([x - 1.2, -2.15], [x + 1.2, -2.15], 0.16, 0.026, CARD);
    for (const s of [-1, 1]) K.stripe([x + s * 1.12, -1.2], [x + s * 1.12, -2.15], 0.14, 0.026, CARD);
  }
  for (const s of [-1, 1]) K.blocks([s * (W + 0.42), -10.8], [s * (W + 0.42), 8.3], { w: 0.62, h: 0.2, len: 1.5 });
  // the railway, and planks where the road goes over it
  K.rails(-46, 46, RAILS);
  for (let k = 0; k < 5; k++) K.block(9, 0.27, 0.42, C.wood, { z: RAILS - 1.12 + k * 0.56, bevel: 0.04, kind: KIND.wood });
  K.road(-4.5, 4.5, -47, RAILS - 1.8, { lines: 0.5 });

  // both sides: a barrier, the crossing's sign, people waiting
  for (const s of [-1, 1]) {
    p.at(s * (W + 1.5), 0, -10.2, 0, () => {
      K.block(0.9, 1.5, 0.9, CARD, { bevel: 0.06, gloss: 0.3 });
      p.ink(C.brand, { gloss: 0.4 }).box(0.94, 0.3, 0.94, { y: 0.9 });
      K.dot(0.8, 0.85);
      p.at(0, 1.5, 0, { rz: s * 0.2 }, () => {
        for (let k = 0; k < 8; k++) K.block(0.24, 0.92, 0.24, k % 2 ? CARD : C.brand, { y: k * 0.92, bevel: 0.03, gloss: 0.35 });
        K.orb(0, 7.5, 0, 0.24, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 12 });
      });
    });
    p.at(s * (W + 3.4), 0, -9.4, 0, () => {
      K.pole(0, 0, 3.5, { r: 0.09 });
      for (const a of [-1, 1]) p.at(0, 3, 0.12, { rz: a * 0.62 }, () => {
        K.block(2.3, 0.34, 0.08, CARD, { y: -0.17, bevel: 0.02 });
        for (const q of [-1, 1]) p.ink(C.brand).box(0.42, 0.36, 0.085, { x: q * 0.92, y: -0.18 });
      });
    });
    K.crowd(s * (W + 4.2), -5.2, { n: 9, spread: 2, fx: -s, fz: -0.4, wave: 0.35 });
    K.crowd(s * (W + 4), 1, { n: 7, spread: 1.6, fx: -s, fz: -0.6, wave: 0.35 });
    K.flag(s * (W + 1.7), 3.6, { color: s < 0 ? C.gold : C.brand, h: 4.2, w: 1.8 });
    K.lamp(s * (W + 2), -2.4, 3.6, 0.9);
    K.brush(s * (W + 7.4), -1.6, 1.3);
    K.brush(s * (W + 8.6), -4.6, 0.95);
    K.brush(s * (W + 7.6), 4, 0.8);
  }

  // the marshal's tower: planks, a lit window, a stair up the side, and a picket rail round the top
  p.at(0, 0, -8.5, 0, () => {
    K.block(4.9, 0.3, 3.4, C.stone, { bevel: 0.05, kind: KIND.stone });
    K.wall(4.4, 2.2, 2.9, C.timberRed, { y: 0.28, kind: KIND.wood, foot: 0.7 });
    for (const a of [-1, 1]) for (const b of [-1, 1]) K.block(0.2, 2.2, 0.2, CARD, { x: a * 2.15, z: b * 1.4, y: 0.28, bevel: 0.02 });
    K.window(-1.15, 1.45, 1.46, 0.9, 1.1, 'win0', { glow: 1 });
    K.window(1.15, 1.45, 1.46, 0.9, 1.1, 'win2', { glow: 1 });
    K.door(0, 1.44, C.doors[1], 2);
    K.block(5, 0.2, 3.5, C.wood, { y: 2.42, bevel: 0.04, kind: KIND.wood });
    const pick = (x, z) => {
      K.block(0.12, 0.62, 0.12, CARD, { x, z, y: 2.62, bevel: 0.02 });
      K.orb(x, 3.28, z, 0.085, C.brand, { seg: 8, gloss: 0.4 });
    };
    for (let k = 0; k <= 10; k++) if (k < 3 || k > 7) pick(-2.4 + k * 0.48, 1.65);
    for (let k = 0; k <= 10; k++) pick(-2.4 + k * 0.48, -1.65);
    for (let k = 1; k < 7; k++) for (const s of [-1, 1]) pick(s * 2.4, -1.65 + k * 0.47);
    for (const s of [-1, 1]) {
      p.ink(CARD).box(1.1, 0.09, 0.09, { x: s * 1.9, y: 2.98, z: 1.65 }).box(0.09, 0.09, 3.3, { x: s * 2.4, y: 2.98 });
      p.at(s * 2.4, 2.62, 1.65, 0, () => K.lampPost(0, 0, 0, 1.3));
    }
    K.slab(5, 3.5, 1);
    K.shine(0, 2, 2.6, { r: 8, power: 0.7 });
    // a signal with two arms
    p.at(8.6, 0, 0.2, 0, () => {
      K.pole(0, 0, 5.6, { r: 0.12, color: CARD, bead: C.gold });
      for (const [y, c, a] of [[5, C.brand, 0.5], [3.9, '#e6b04e', 0]]) p.at(0, y, 0.16, { rz: a }, () => {
        K.block(1.7, 0.36, 0.07, c, { x: 0.8, y: -0.18, bevel: 0.02, gloss: 0.4 });
        p.ink(CARD).box(0.18, 0.37, 0.08, { x: 1.3, y: -0.185 });
      });
    });
  });
  // what the board hangs from
  for (const s of [-1, 1]) p.at(s * 7.5, 0, -11, 0, () => {
    K.turned([[0.62, 0], [0.62, 0.16], [0.42, 0.28], [0.26, 0.5], [0.22, 6.9], [0.32, 7]], C.woodDark, { seg: 16, kind: KIND.wood, crease: 0.5 });
    K.orb(0, 7.3, 0, 0.34, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 14 });
    K.dot(0.8, 0.85);
  });
  K.block(15, 0.26, 0.26, C.woodDark, { y: 6.36, z: -11, bevel: 0.05, kind: KIND.wood });
  for (const x of [-6.5, -3, 3, 6.5]) K.rod([x, 5.9, -10.9], [x, 6.4, -10.95], 0.05, BRASS, { seg: 6, kind: KIND.metal, gloss: 0.7 });

  // beyond the railway: a halt, a village, and hills of stacked card
  p.at(-17, 0, -17.4, 0, () => {
    K.block(15, 0.5, 2.6, C.stone, { bevel: 0.05, kind: KIND.stone });
    K.crowd(-3.6, 0.2, { n: 7, spread: 1.1, y: 0.5, fz: 1 });
    K.crowd(4.4, 0.2, { n: 6, spread: 1, y: 0.5, fz: 1 });
    K.cottage(0, -3.4, 0, { w: 8, d: 4, floors: 1, hue: 1, seed: 31, roof: 'gable' });
    K.banner('STATION', { x: 0, z: -0.9, y: 2.2, w: 3.4, h: 0.62, bg: '#2e4a63', legs: true });
  });
  K.street([7.4, -19.4], [31, -19.4], { seed: 4, detail: 1, shops: 0.4 });
  K.street([-42, -21], [-26, -21], { seed: 6, detail: 1 });
  for (const [x, z] of [[-6.4, -18.2], [6.2, -17.2], [33, -17.8]]) K.lamp(x, z, 3.6, 0.8);
  K.layers(-19, -37, { rx: 17, rz: 9, h: 11, n: 13, seed: 3 });
  K.layers(13, -38, { rx: 15, rz: 8, h: 8.5, n: 10, seed: 7 });
  K.layers(37, -36, { rx: 13, rz: 9, h: 12, n: 13, seed: 11 });
  K.forest([-44, 44, -29.5, -24.6], 34, { s: [0.9, 1.6], lod: 1, seed: 9, free: (x) => Math.abs(x) > 6 });
  K.forest([34, 45, -24, -17], 8, { s: [0.9, 1.5], seed: 12, lod: 1 });
  S.sky({ r: 100, h: 54, y: -6, arc: 3.4 });
  S.hang([[-26, 17, -24, 1.4], [-15, 20, -28, 1.1, 'white'], [16, 18.4, -26, 1.3], [27, 20, -28, 1.5, 'moon'], [-34, 21, -30, 1.2, 'white'], [35, 16.6, -26, 1.2]], { top: 40 });
}

/**
 * Simon Says with race flags. The marshal waves a flag: if the board says MARSHAL SAYS,
 * raise the same flag on your phone before the beep. If it doesn't, keep your hands still.
 * Later calls: two flags at once, "anything but…", shuffled buttons, and the slowest flag
 * is out. Whoever is out waves wrong flags to fool the rest. Last driver still racing wins.
 */
class MarshalSays {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const { scene, camera, stage } = makeSet({
      wide: 0.3 + n * 0.2, // (the row of drivers)
      sim: ctx.sim,
      box: [-46, 46, -47, 9],
      sun: { size: 25, elev: 44, target: [0, 1, -6] },
      pool: [0, -8, 50, 40],
      lens: { near: [0.5, 1.1], far: [0.42, 0.85] },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) buildCrossing(stage, n);
    stage.finish();
    const { C } = stage;

    this.marshal = buildMarshal(stage);
    this.marshal.root.position.set(0, 2.62, -8.3);
    scene.add(this.marshal.root);

    // The MARSHAL SAYS board in two halves, one on either side of him, with bulbs round them.
    // They light up only when the marshal says.
    this.boards = ['FLAGGVAKTEN', 'SÄGER'].map((word, i) => {
      const board = stage.sign(word, { w: 4.5, h: 1.5, glow: 0.55, frame: C.woodDark, like: 'FLAGGVAKTEN' });
      board.position.set(i ? 4.75 : -4.75, 5.05, -10.8);
      scene.add(board);
      const bulbs = stage.lamp((p, K) => {
        for (let k = 0; k < 9; k++) for (const s of [-1, 1]) K.orb((k - 4) * 0.54, s * 0.87, 0, 0.12, '#ffffff', { gloss: 0.5, seg: 9 });
        for (let k = 0; k < 3; k++) for (const s of [-1, 1]) K.orb(s * 2.37, (k - 1) * 0.46, 0, 0.12, '#ffffff', { gloss: 0.5, seg: 9 });
      }, '#ffd980', { off: '#6d5a48', parent: board, at: [0, 0, 0.1], bright: 1.3 });
      return { word, board, bulbs };
    });
    this.setBoard(false);

    // Cars on the grid, each with a little flag that pops up when its driver raises one
    this.stickGeo = stage.stamp((p, K) => {
      K.rod([0, 0, 0], [0, 3.95, 0], 0.05, C.woodLight, { seg: 7, kind: KIND.wood });
      K.orb(0, 4.02, 0, 0.1, BRASS, { kind: KIND.metal, gloss: 0.7, seg: 9 });
    });
    this.flagGeo = new THREE.PlaneGeometry(1.35, 0.9, 8, 1).translate(-0.72, 3.45, 0);
    for (let i = 0, a = this.flagGeo.attributes.position; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 4) * 0.07);
    this.flagGeo.computeVertexNormals();
    this.drivers = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.15 });
      mesh.position.set(this.slotX(i), 0, 0);
      mesh.rotation.y = Math.PI; // facing the marshal
      scene.add(mesh);
      // (the paper flag its driver holds up, on a stick beside the car)
      const flag = new THREE.Group();
      flag.add(new THREE.Mesh(this.stickGeo, stage.material));
      flag.paper = new THREE.Mesh(this.flagGeo, flagPaper(stage));
      flag.paper.castShadow = true;
      flag.add(flag.paper);
      flag.position.set(this.slotX(i) + 1.2, 0, 0.5);
      flag.visible = false;
      scene.add(flag);
      return { p, mesh, flag, alive: true, taps: [], rt: 0, rtN: 0, outCall: null, pop: 0 };
    });
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 80 });
    if (!ctx.sim) this.train = this.buildTrain();
    stage.focus.set(0, 2, -3.5);
    camera.position.set(0, 5.4, 10.5 + n * 0.9);
    camera.lookAt(0, 3.1, -6.5);
    this.call = null;
    this.open = false;
    this.calls = 0;
    this.causes = { trick: 0, wrong: 0, late: 0, slow: 0, not: 0 };
    this.duelCalls = 0;
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  /** The wooden train that goes by behind the tower. */
  buildTrain() {
    const { stage, scene } = this;
    const train = new THREE.Group();
    [['engine', stage.C.brand], ['gifts', '#c79a3b'], ['people', '#2f6f86'], ['logs', stage.C.brand], ['people', '#4f8a5e'], ['tank', '#c65a42']].forEach(([kind, color], i) => {
      stage.solid((p, K) => K.wagon(kind, { color, hue: i }), { parent: train, at: [-i * 5.05, 0, 0] });
    });
    train.position.set(-14, 0.28, RAILS);
    scene.add(train);
    return train;
  }

  slotX(i) {
    return (i - (this.ctx.players.length - 1) / 2) * SLOT;
  }

  setBoard(on) {
    for (const { word, board, bulbs } of this.boards) {
      board.userData.draw(word, on ? { bg: '#96142a', fg: '#ffdf95' } : { bg: '#2f2826', fg: '#51463f' });
      bulbs.userData.set(on);
    }
  }

  phoneView(d, extra = {}) {
    const c = this.call;
    return {
      screen: 'mg',
      controls: 'flags',
      name: 'Flaggvakten säger',
      call: c ? c.k : 0,
      open: this.open,
      order: c?.order || IDS,
      state: d.alive ? 'in' : 'decoy',
      text: d.alive ? '' : 'Ute! Vifta med fel flaggor och lura de andra',
      ...extra,
    };
  }

  view(p) {
    const d = this.drivers.find((x) => x.p === p);
    return this.phoneView(d, { text: 'Titta på flaggvakten!' });
  }

  input(p, msg) {
    if (msg.t !== 'flag' || !this.open) return;
    const d = this.drivers.find((x) => x.p === p);
    if (!d || !IDS.includes(msg.flag)) return;
    if (!d.alive) {
      if (this.ctx.engine.time < (d.decoyAt || 0)) return;
      d.decoyAt = this.ctx.engine.time + DECOY;
      d.decoy = msg.flag;
      this.showFlag(d, msg.flag);
      d.pop = 1;
      return void this.ctx.sfx.pop();
    }
    if (msg.call !== this.call.k || d.taps.length >= 3) return;
    d.taps.push({ flag: msg.flag, t: this.ctx.engine.time - this.openedAt });
    this.showFlag(d, msg.flag);
    d.pop = 1;
    this.ctx.sfx.click();
  }

  /** The flag beside a driver's car. */
  showFlag(d, id) {
    const m = d.flag.paper.material;
    m.map = m.emissiveMap = flagTexture(id);
    d.flag.visible = true;
  }

  makeCall(k) {
    const T = this.T;
    const r = Math.random();
    let kind = 'says';
    if (k >= 3 && r < T.trickP && this.call?.kind !== 'trick') kind = 'trick';
    else if (k >= 7 && r < T.trickP + 0.2) kind = 'double';
    else if (k >= 10 && r < T.trickP + 0.32) kind = 'not';
    const a = IDS[Math.floor(Math.random() * IDS.length)];
    let b = IDS[Math.floor(Math.random() * IDS.length)];
    while (b === a) b = IDS[Math.floor(Math.random() * IDS.length)];
    const flags = kind === 'double' ? [a, b] : [a];
    const order = k >= 6 ? [...IDS].sort(() => Math.random() - 0.5) : IDS;
    const window = Math.max(T.windowMin, T.window0 * T.decay ** (k - 1)) * (kind === 'double' ? 1.45 : 1);
    return { k, kind, flags, order, window };
  }

  caption(c) {
    const f = (id) => `<b class="fl-${id}">${NAME[id]}</b>`;
    if (c.kind === 'trick') return `<span class="mg-call-main">${f(c.flags[0])}!</span>`;
    if (c.kind === 'double') return `<small>Flaggvakten säger</small><span class="mg-call-main">${f(c.flags[0])} + ${f(c.flags[1])}</span>`;
    if (c.kind === 'not') return `<small>Flaggvakten säger</small><span class="mg-call-main">allt utom ${f(c.flags[0])}</span>`;
    return `<small>Flaggvakten säger</small><span class="mg-call-main">${f(c.flags[0])}</span>`;
  }

  /** Did this driver follow the call? Returns { ok, rt, cause }. */
  judge(c, taps) {
    const ids = taps.map((t) => t.flag);
    const last = taps.length ? taps[taps.length - 1].t : null;
    if (c.kind === 'trick') return ids.length ? { ok: false, cause: 'trick' } : { ok: true, rt: null };
    if (!ids.length) return { ok: false, cause: 'late' };
    if (c.kind === 'says') return ids.every((f) => f === c.flags[0]) ? { ok: true, rt: taps[0].t } : { ok: false, cause: 'wrong' };
    if (c.kind === 'not') return ids.every((f) => f !== c.flags[0]) ? { ok: true, rt: taps[0].t } : { ok: false, cause: 'not' };
    const set = new Set(ids);
    const ok = set.size === 2 && c.flags.every((f) => set.has(f));
    return ok ? { ok: true, rt: last } : { ok: false, cause: ids.length < 2 ? 'late' : 'wrong' };
  }

  hud(extra = '') {
    const c = this.call;
    const bar = this.open ? Math.max(0, 1 - (this.ctx.engine.time - this.openedAt) / c.window) : 0;
    this.ctx.hud.mg(`
      ${c ? `<div class="mg-call ${c.kind === 'trick' ? 'trick' : ''}">${this.caption(c)}</div>` : '<div class="mg-call"><span class="mg-call-main">Titta på flaggvakten…</span></div>'}
      <div class="mg-bar"><i style="width:${(bar * 100).toFixed(0)}%"></i></div>
      <div class="mg-scores">${this.drivers
        .map(
          (d) =>
            `<div class="mg-score ${d.alive ? '' : 'out'}" style="--c:${d.p.color}"><span>${esc(d.p.name)}</span><b>${d.alive ? (d.verdict || 'KVAR') : 'UTE'}</b></div>`,
        )
        .join('')}</div>${extra}`);
  }

  async play() {
    const { engine, sfx, hud } = this.ctx;
    const alive = () => this.drivers.filter((d) => d.alive);
    this.hud();
    await engine.wait(0.6);
    for (let k = 1; k <= MAX_CALLS && alive().length > (this.drivers.length > 1 ? 1 : 0); k++) {
      const c = (this.call = this.makeCall(k));
      this.calls = k;
      for (const d of this.drivers) {
        d.taps = [];
        d.verdict = '';
        d.decoy = null;
        d.flag.visible = !d.alive;
      }
      // The marshal raises the flag(s); the board lights only for MARSHAL SAYS calls.
      this.marshal.raise(c.flags, c.kind === 'not');
      this.setBoard(c.kind !== 'trick');
      sfx.whistle();
      this.open = true;
      this.openedAt = engine.time;
      for (const d of this.drivers) this.ctx.setView(d.p, this.phoneView(d, { buzz: c.k }));
      while (engine.time - this.openedAt < c.window) {
        this.hud();
        await engine.wait(0.05);
      }
      this.open = false;
      sfx.buzz();
      // Judge everyone still in
      const verdicts = alive().map((d) => ({ d, ...this.judge(c, d.taps) }));
      if (verdicts.length === 2) this.duelCalls++;
      let out = verdicts.filter((v) => !v.ok);
      let note = '';
      if (out.length && out.length === verdicts.length) {
        out = [];
        note = 'Alla gjorde fel, så ingen åker ut!';
      } else if (!out.length && k >= this.T.slowFrom && c.kind !== 'trick' && verdicts.length > 1) {
        const slowest = verdicts.filter((v) => v.rt != null).sort((a, b) => b.rt - a.rt)[0];
        if (slowest) {
          slowest.ok = false;
          slowest.cause = 'slow';
          out = [slowest];
          note = `Långsammast: ${esc(slowest.d.p.name)}`;
        }
      }
      for (const v of verdicts) {
        if (v.rt != null && v.ok) {
          v.d.rt += v.rt;
          v.d.rtN++;
        }
        v.d.verdict = v.ok ? '✓' : '';
        if (v.ok) this.ctx.feel(v.d.p, v.rt != null ? `${num(v.rt, 2)} s` : c.kind === 'trick' ? 'Puh!' : 'Tur!', 'good');
        else if (!out.includes(v)) this.ctx.feel(v.d.p, 'Hoppsan!', 'bad');
      }
      // (the black flag is up again)
      for (const d of this.drivers) if (!d.alive && d.decoy) this.showFlag(d, 'black');
      for (const v of out) {
        const d = v.d;
        d.alive = false;
        d.outCall = k;
        d.outRt = v.rt ?? c.window;
        this.causes[v.cause]++;
        this.showFlag(d, 'black');
        d.pop = 1;
        d.mesh.userData.sad(3);
        this.ctx.feel(d.p, 'Svart flagg!', 'out');
        this.ctx.float(d.mesh.position, v.cause === 'trick' ? 'Det sa ingen!' : v.cause === 'slow' ? 'För långsam!' : v.cause === 'late' ? 'Missade!' : 'Fel flagga!', palette.flag.red);
      }
      if (out.length) {
        sfx.lose();
        hud.countdown(out.length === 1 ? `${out[0].d.p.name} är ute!` : `${out.length} förare ute!`);
      } else if (c.kind === 'trick') {
        sfx.ding();
        hud.countdown('SNYGGT!');
      }
      for (const d of this.drivers) this.ctx.setView(d.p, this.phoneView(d, d.alive ? { text: note.startsWith('Alla') ? 'Alla gjorde fel. Vilken tur!' : c.kind === 'trick' ? 'Puh! Flaggvakten sa ju inget' : 'Rätt flagga!' } : {}));
      this.marshal.lower();
      this.setBoard(false);
      this.hud(note ? `<div class="mg-note">${note}</div>` : '');
      await engine.wait(1.1);
      hud.countdown('');
      await engine.wait(0.35);
    }
    this.open = false;
    // Survivors rank above everyone, by average reaction; the rest by when they went out.
    const avg = (d) => (d.rtN ? d.rt / d.rtN : 9);
    const results = rankBy(
      this.drivers.map((d) => ({
        id: d.p.id,
        value: d.alive ? 1000 - avg(d) : d.outCall * 10 - Math.min(9, d.outRt ?? 9),
        label: d.alive ? `Klarade sig · snitt ${num(avg(d), 2)} s` : `Ute i omgång ${d.outCall}`,
      })),
      true,
    );
    for (const r of results) {
      const d = this.drivers.find((x) => x.p.id === r.id);
      if (r.place === 0) {
        d.mesh.userData.cheer(6);
        this.confetti.burst(d.mesh.position.clone().setY(2), [d.p.color, palette.gold[400], palette.ivory]);
      }
    }
    this.hud();
    return results;
  }

  animate(dt, t) {
    this.marshal.update(dt, t);
    for (const d of this.drivers) {
      d.mesh.userData.tick(dt, t);
      if (d.pop > 0) d.pop = Math.max(0, d.pop - dt * 4);
      // up it goes, a little too far, and back
      const k = 1 - d.pop;
      d.flag.scale.setScalar(1 + (d.pop ? Math.sin(k * Math.PI) * 0.22 - (1 - k) ** 3 * 0.9 : 0));
      d.flag.rotation.y = Math.sin(t * 6 + d.mesh.position.x) * 0.2;
    }
    if (this.train) {
      const { position } = this.train;
      position.x += dt * 4.2;
      if (position.x > 74) position.x = -46;
      position.y = 0.28 + Math.abs(Math.sin(t * 9)) * 0.02;
      if (Math.random() < dt * 5) this.fx.emit({ pos: { x: position.x + 1.3, y: 3.9, z: RAILS }, vel: { x: 1.2, y: 1.7, z: 0 }, spread: 0.3, color: '#f4efe8', size: 0.95, grow: 2.1, life: 1.9, drag: 0.6 });
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return {
      scores: Object.fromEntries(this.drivers.map((d) => [d.p.id, d.alive ? this.calls + 1 : d.outCall])),
      out: this.drivers.filter((d) => !d.alive).map((d) => d.p.id),
    };
  }

  labExtra() {
    return { causes: this.causes, calls: this.calls, duel: this.duelCalls };
  }

  dispose() {
    this.offAnim?.();
  }
}

/** The paper of a flag. It shines a little by itself, so that yellow stays yellow in the lamplight. */
const flagPaper = (stage) => stage.surface({ color: '#a9abb4', map: flagTexture('green'), side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: flagTexture('green'), emissiveIntensity: 0.42 }, { aux: false });

/** The flag marshal: a big peg doll in orange overalls, a paper flag in each hand. */
function buildMarshal(stage) {
  const { C } = stage;
  const root = new THREE.Group();
  stage.solid((p, K) => {
    const o = { seg: 26, gloss: 0.45, crease: 9 };
    K.turned([[0.5, 0], [0.52, 0.05], [0.48, 0.12], [0, 0.12]], C.woodLight, { seg: 26, kind: KIND.wood });
    K.turned([[0.4, 0.12], [0.46, 0.3], [0.45, 0.75], [0.38, 1.2], [0.26, 1.52], [0.18, 1.6]], '#e8702a', o);
    // the yellow stripes and belt of his overalls
    for (const [y, r, c] of [[0.5, 0.468, '#f7e08a'], [0.98, 0.425, '#f7e08a']]) K.turned([[r - 0.02, y - 0.05], [r, y - 0.04], [r - 0.006, y + 0.05], [r - 0.03, y + 0.06]], c, o);
    K.turned([[0.21, 1.5], [0.27, 1.56], [0.2, 1.66]], C.brand, o); // a scarf
    K.orb(0, 1.92, 0, 0.33, C.skin[0], { seg: 22, gloss: 0.3 });
    // a cap with a peak
    K.turned([[0.345, 2.0], [0.35, 2.1], [0.3, 2.24], [0.14, 2.33], [0, 2.34]], CARD, { seg: 24, gloss: 0.4, crease: 9 });
    K.turned([[0.35, 1.99], [0.36, 2.04], [0.352, 2.09]], C.brand, o);
    p.at(0, 2.0, 0.27, { rx: 0.18 }, () => K.block(0.42, 0.04, 0.24, C.brand, { bevel: 0.015, gloss: 0.5 }));
    // the face
    for (const s of [-1, 1]) {
      K.orb(s * 0.11, 1.95, 0.305, 0.042, '#2a2228', { seg: 9, gloss: 0.7 });
      p.ink('#e08a78').at(s * 0.2, 1.86, 0.262, { ry: s * 0.62 }, (q) => q.disc(0.052, 12, { up: false, z: 0.004 }));
    }
    K.orb(0, 1.89, 0.335, 0.045, '#e39a78', { seg: 9 });
    p.ink('#2a2228').tube([[-0.1, 1.81, 0.313], [-0.05, 1.785, 0.322], [0, 1.776, 0.325], [0.05, 1.785, 0.322], [0.1, 1.81, 0.313]], 0.014, 5);
    // whistle
    K.orb(0.1, 1.36, 0.36, 0.05, BRASS, { kind: KIND.metal, gloss: 0.8, seg: 10 });
  }, { parent: root });
  const arms = [];
  const armGeo = stage.stamp((p, K) => {
    K.rod([0, 0, 0], [0, -0.62, 0], 0.095, '#e8702a', { seg: 12, gloss: 0.45 });
    K.orb(0, 0, 0, 0.13, '#e8702a', { seg: 12, gloss: 0.45 });
    K.orb(0, -0.66, 0, 0.125, CARD, { seg: 12, gloss: 0.4 });
  });
  const stick = stage.stamp((p, K) => {
    K.rod([0, 0.18, 0], [0, -1.5, 0], 0.035, C.woodLight, { seg: 7, kind: KIND.wood });
    K.orb(0, -1.54, 0, 0.07, BRASS, { kind: KIND.metal, gloss: 0.8, seg: 9 });
  });
  const crossGeo = stage.stamp((p) => {
    for (const [w, c, z] of [[0.26, CARD, 0], [0.15, '#1d181b', 0.03]]) for (const a of [-1, 1]) p.at(0, 0, z, { rz: (a * Math.PI) / 4 }, () => p.ink(c).box(w === 0.26 ? 1.16 : 1.04, w, 0.03, { y: -w / 2 }));
  });
  for (const side of [1, -1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.33, 1.4, 0);
    root.add(shoulder);
    const arm = new THREE.Mesh(armGeo, stage.material);
    arm.castShadow = true;
    shoulder.add(arm);
    const hand = new THREE.Group();
    hand.position.y = -0.66;
    shoulder.add(hand);
    hand.add(new THREE.Mesh(stick, stage.material));
    const geo = new THREE.PlaneGeometry(1.3, 0.9, 10, 4);
    const flag = new THREE.Mesh(geo, flagPaper(stage));
    flag.position.set(side * 0.67, -1.02, 0);
    flag.castShadow = true;
    hand.add(flag);
    const cross = new THREE.Mesh(crossGeo, stage.material);
    cross.position.set(side * 0.67, -1.02, 0.14);
    cross.visible = false;
    hand.add(cross);
    hand.visible = false;
    arms.push({ shoulder, hand, flag, geo, base: geo.attributes.position.array.slice(), side, up: 0, target: 0, cross });
  }
  let wave = 0;
  return {
    root,
    raise(flags, crossed) {
      arms.forEach((a, i) => {
        const id = flags[i];
        a.target = id ? 1 : 0;
        a.hand.visible = !!id;
        a.cross.visible = !!id && crossed;
        if (id) {
          a.flag.material.map = a.flag.material.emissiveMap = flagTexture(id);
        }
      });
      wave = 1;
    },
    lower() {
      for (const a of arms) a.target = 0;
    },
    update(dt, t) {
      wave = Math.max(0, wave - dt * 0.6);
      for (const a of arms) {
        a.up += (a.target - a.up) * Math.min(1, dt * 12);
        // arm swings from the side up overhead; the flag waves while it's up
        a.shoulder.rotation.z = a.side * (0.15 + a.up * 2.55) + Math.sin(t * 9 + a.side) * 0.22 * a.up;
        a.shoulder.rotation.x = -0.2 * a.up;
        if (a.up < 0.05 && a.target === 0) a.hand.visible = false;
        const pos = a.geo.attributes.position.array;
        for (let i = 0; i < pos.length; i += 3) {
          const x = a.side * a.base[i] + 0.65; // 0 at the pole
          pos[i + 2] = Math.sin(x * 4 - t * 12) * 0.09 * x;
        }
        a.geo.attributes.position.needsUpdate = true;
      }
      root.rotation.y = Math.sin(t * 1.3) * 0.06;
    },
  };
}

/** A bot on the phone: human-ish reaction times and the classic mistakes. */
function bot(game, p, skill, rng) {
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  let seen = 0;
  let plan = [];
  let fool = 0;
  return {
    step(dt, t, view, send) {
      const c = game.call;
      const d = game.drivers.find((x) => x.p === p);
      if (!d.alive) {
        // out: a wrong flag or two in every call
        if (!c || !game.open || t < fool) return;
        if (c.k !== seen) {
          seen = c.k;
          fool = t + 0.1 + rng() * 0.5;
          return;
        }
        fool = t + 0.5 + rng() * 0.9;
        const wrong = IDS.filter((f) => !c.flags.includes(f));
        return void send({ t: 'flag', flag: wrong[Math.floor(rng() * wrong.length)], call: seen });
      }
      if (c && game.open && c.k !== seen) {
        seen = c.k;
        const shuffled = c.k >= 6;
        const rt = () => Math.max(0.22, 0.42 + (1 - skill) * 0.34 + (shuffled ? 0.12 : 0) + gauss() * 0.09);
        const fooled = game.drivers.filter((x) => !x.alive).length * 0.012 * (1.4 - skill);
        const err = 0.02 + (1 - skill) * 0.07 + (shuffled ? 0.03 : 0) + fooled;
        const other = (not) => IDS.filter((f) => !not.includes(f))[Math.floor(rng() * (IDS.length - not.length))];
        const at = t + rt();
        plan = [];
        if (c.kind === 'trick') {
          if (rng() < 0.06 + (1 - skill) * 0.3) plan.push({ at, flag: c.flags[0] });
        } else if (c.kind === 'says') {
          plan.push({ at, flag: rng() < err ? other([c.flags[0]]) : c.flags[0] });
        } else if (c.kind === 'not') {
          plan.push({ at, flag: rng() < 0.08 + (1 - skill) * 0.25 ? c.flags[0] : other([c.flags[0]]) });
        } else {
          plan.push({ at, flag: c.flags[0] });
          plan.push({ at: at + 0.16 + rng() * 0.2 + (1 - skill) * 0.15, flag: rng() < err * 1.5 ? other(c.flags) : c.flags[1] });
        }
      }
      for (const a of plan) {
        if (!a.done && t >= a.at && game.open) {
          a.done = true;
          send({ t: 'flag', flag: a.flag, call: seen });
        }
      }
    },
  };
}

export default {
  id: 'marshal-says',
  name: 'Flaggvakten säger',
  ownStart: false,
  howTo:
    'Visa samma flagga som flaggvakten före pipet, men bara när tavlan säger FLAGGVAKTEN SÄGER. Gör den inte det, rör ingenting! Efter hand blir det lurigare: två flaggor på en gång, ”allt utom…”, knappar som byter plats, och långsammast åker ut. Är du ute? Vifta med fel flaggor och lura de andra! Sista förare kvar vinner.',
  controlsText: 'Tryck på rätt flagga på mobilen',
  create: (ctx) => new MarshalSays(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const c = { trick: 0, not: 0, all: 0 };
    for (const r of records) for (const [k, v] of Object.entries(r.extra?.causes || {})) {
      c.all += v;
      if (k === 'trick' || k === 'not') c[k] += v;
    }
    // "Gotcha" moments: a good share of drivers should fall for a trick call.
    const big = records.filter((r) => r.n >= 3);
    return [
      { name: 'gotchas', value: c.all ? (c.trick + c.not) / c.all : 0, lo: 0.15, hi: 0.55, softLo: 0.03, softHi: 0.8, weight: 1 },
      // a showdown: the last two drivers trade at least two calls head to head
      { name: 'final duel', value: big.length ? big.filter((r) => r.extra.duel >= 2).length / big.length : null, lo: 0.4, hi: 1, softLo: 0.1, weight: 1 },
    ];
  },
  labGoals: { tension: false },
};
