import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, rankBy } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { CARD, KIND, face, makeSet } from '../world/model/stage.js';

const STARTS = 4; // the last one counts double
const POINTS = [5, 3, 2, 1, 0, 0];
const WINDOW = 2.2; // s: after that you have stalled
const RUN = [-7.6, -6.2, -5, -4, -3.2, -2.5]; // how far the first, the second… shoot off the grid
const WORDS = ['LAMPORNA ÄR… PÅ!', 'RÖTT ÄN!', 'BANAN!', 'INTE ÄN!', 'NEJ!'];
const SLOT = 3.4;
const GANTRY = 6; // how far in front of the grid the lights hang

const halfWidth = (n) => (Math.max(4, n) * SLOT + 4) / 2;

/**
 * The start straight seen from beyond the lights: the grid between two grandstands, and behind it
 * a small town on a hill of stacked card, the road coming out of a tunnel under it.
 */
function buildGrid(S, n) {
  const { pen: p, kit: K, C } = S;
  const W = halfWidth(n);
  const front = Math.max(7.4, 4.8 + n * 0.9); // the edge of the board stays at the foot of the picture
  // (drawn coming towards us along +z, and then turned round: the cars start towards -z)
  p.at(0, 0, 0, Math.PI, () => {
    S.table(-1.7, 150);
    S.base([-54, 54, -66, front], { plate: 'TJUVSTART' });
    // the road: wide at the grid, narrow through the town
    K.road(-W, W, -15, front, { lines: 0.6 });
    K.road(-4.6, 4.6, -33, -15, { lines: 0.5 });
    for (const s of [-1, 1]) {
      K.blocks([s * (W + 0.42), -14.6], [s * (W + 0.42), front - 0.1], { w: 0.62, h: 0.2, len: 1.5 });
      K.blocks([s * 5, -32], [s * 5, -16], { w: 0.5, h: 0.16, len: 1.5 });
    }
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * SLOT;
      K.stripe([x - 1.2, 2.1], [x + 1.2, 2.1], 0.16, 0.026, CARD);
      for (const s of [-1, 1]) K.stripe([x + s * 1.12, 1.1], [x + s * 1.12, 2.1], 0.14, 0.026, CARD);
    }
    for (let z = -13; z < -4; z += 3) for (let x = -W + 2; x < W - 1; x += 3.4) K.stripe([x - 0.9, z], [x + 0.9, z], 0.12, 0.026, CARD);
    K.gateway('', { z: -15.4, w: W * 2 + 2.4, y: 5 });

    // both sides: grandstands, flags, the people who could not get a seat
    for (const s of [-1, 1]) {
      K.grandstand(s * (W + 3.2), -5.5, -s * (Math.PI / 2), 15);
      K.flag(s * (W + 1.7), 3.4, { color: s < 0 ? C.brand : C.gold, h: 4.6, w: 1.8, ry: s < 0 ? 0.3 : 0.1 });
      K.crowd(s * (W + 3.4), 5.4, { n: 7, spread: 1.6, fx: -s, fz: -0.4, wave: 0.4 });
      K.lamp(s * (W + 1.6), -14.2, 3.8, 0.9);
      K.tyres(s * (W + 1.5), 6.8, { n: 3, colors: ['#312c2e', C.brand] });
      K.brush(s * (W + 6.6), 6.2, 1.15);
      K.brush(s * (W + 8.6), 4.4, 0.85);
    }
    // the town, step by step up the hill
    K.street([-50, -24], [-7.2, -24], { seed: 3, detail: 1, shops: 0.5 });
    K.street([7.2, -24], [50, -24], { seed: 8, detail: 1, shops: 0.5 });
    for (const [x, k] of [[-10.5, 1], [10.5, 3]]) K.booth(x, -20.4, face(-Math.sign(x), 1), k);
    for (const s of [-1, 1]) {
      K.crowd(s * 7, -19.4, { n: 7, spread: 1.7, fz: 1 });
      K.twigs(s * 15.5, -20.6, 1.05);
    }
    K.portal(0, -31.6, { w: 9, h: 4.2 });
    K.terrace(-54, 54, -34, -66, 0, 3.4, { seed: 2 });
    p.at(0, 3.4, 0, 0, () => {
      K.street([-49, -38], [49, -38], { seed: 14, detail: 0, floors: [2, 3] });
      K.terrace(-54, 54, -45.2, -66, 0.01, 3.2, { seed: 5, n: 3 });
      K.street([-46, -49], [-8, -49], { seed: 21, detail: 0, floors: [2, 3] });
      K.street([9, -49], [46, -49], { seed: 27, detail: 0, floors: [2, 3] });
      p.at(0, 3.2, 0, 0, () => K.chapel(1.6, -51, { s: 1.15 }));
    });
    for (const x of [-52, -50.6, 50.4, 52.2]) K.brush(x, -36.2, 1.1, { y: 3.4, lod: 1 });
    K.forest([-53, 53, -64, -57], 26, { y: () => 6.6, s: [1, 1.7], lod: 1, seed: 6 });

    // the gantry: a lattice of matchsticks with a string of bulbs on top, and the five lamps hanging from it
    const X = W + 1.05;
    const wood = { kind: KIND.wood, gloss: 0.15 };
    p.at(0, 0, GANTRY, 0, () => {
      for (const s of [-1, 1]) p.at(s * X, 0, 0, 0, () => {
        K.block(1.25, 0.34, 1.25, C.woodDark, { bevel: 0.06, ...wood });
        for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) K.block(0.15, 7.0, 0.15, C.woodLight, { x: a, z: b, y: 0.3, ...wood });
        for (let k = 0; k < 6; k++) for (const b of [-0.3, 0.3]) K.rod([k % 2 ? -0.3 : 0.3, 0.45 + k * 0.98, b], [k % 2 ? 0.3 : -0.3, 1.43 + k * 0.98, b], 0.045, k % 2 ? C.brand : CARD, { seg: 5 });
        K.orb(0, 7.52, 0, 0.3, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 14 });
        K.dot(1, 0.85);
      });
      for (const y of [6.36, 7.18]) for (const b of [-0.3, 0.3]) K.block(X * 2 - 0.4, 0.15, 0.15, C.woodLight, { y, z: b, ...wood });
      const m = Math.round((X * 2) / 0.95) & ~1;
      for (let k = 0; k < m; k++) {
        const [a, b] = [(k / m - 0.5) * X * 2, ((k + 1) / m - 0.5) * X * 2];
        for (const z of [-0.3, 0.3]) K.rod([a, k % 2 ? 6.44 : 7.24, z], [b, k % 2 ? 7.24 : 6.44, z], 0.045, k % 2 ? C.brand : CARD, { seg: 5 });
        K.bulb((a + b) / 2, 7.42, 0, 0.075);
      }
      for (let c = 0; c < 5; c++) p.at((c - 2) * 1.25, 0, 0, 0, () => {
        for (const s of [-0.28, 0.28]) K.rod([s, 6.1, 0], [s, 6.42, 0], 0.035, C.iron, { seg: 5 });
        K.block(0.98, 1.98, 0.5, '#2b2628', { y: 4.2, bevel: 0.07, gloss: 0.4 });
        for (const f of [0, Math.PI]) p.at(0, 0, 0, f, () => {
          for (const y of [4.75, 5.63]) {
            p.ink(C.gold, { kind: KIND.metal, gloss: 0.7 }).at(0, y, 0.25, { rx: Math.PI / 2 }, (q) => q.lathe([[0.3, 0], [0.38, 0], [0.38, 0.06], [0.31, 0.06]], 22));
            // a little peak over each lamp
            p.ink('#2b2628', { gloss: 0.4 }).at(0, y, 0.24, { rx: Math.PI / 2 }, (q) => q.lathe([[0.39, 0], [0.42, 0.34], [0.38, 0.34], [0.35, 0]], 14, { from: Math.PI, to: Math.PI * 2 }));
          }
        });
      });
    });
  });
  S.sky({ r: 116, h: 60, ry: Math.PI, y: -5, arc: 3.4 });
  S.hang([[-31, 17, -30, 1.5], [-20, 20, -26, 1.2, 'white'], [-11, 17.4, -34, 1.1], [12, 18.6, -34, 1.2, 'white'], [22, 20, -28, 1.5, 'moon'], [33, 16.6, -30, 1.5]].map(([x, y, z, ...o]) => [-x, y, -z, ...o]), { top: 40 });
}

/**
 * Reaction test, Grand Prix style: five red lights come on one by one,
 * then go out together after a random hold. Tap the instant they go out.
 */
/** A straw goat with red ribbons, the kind that stands beside a Swedish Christmas tree. It trots along +z. */
function buildGoat(S) {
  const goat = new THREE.Group();
  const [straw, ribbon] = ['#e2b75e', '#b3202c'];
  const bundle = (p, pts, r) => p.ink(straw, { kind: KIND.wood }).tube(pts, r, 12, { caps: true });
  S.solid((p, K) => {
    bundle(p, [[0, 1.62, -1.05], [0, 1.58, -0.5], [0, 1.58, 0.5], [0, 1.66, 0.95]], (u) => 0.4 + 0.1 * Math.max(0, 0.25 - u) * 4);
    bundle(p, [[0, 1.6, 0.8], [0, 2.1, 1.08], [0, 2.62, 1.2]], (u) => 0.34 - u * 0.1);
    bundle(p, [[0, 2.62, 1.08], [0, 2.56, 1.45], [0, 2.38, 1.92]], (u) => 0.25 - u * 0.11);
    bundle(p, [[0, 1.75, -1.02], [0, 2.15, -1.28], [0, 2.3, -1.2]], (u) => 0.12 - u * 0.05);
    for (const s of [-1, 1]) {
      // the horns sweep back over the neck
      bundle(p, Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * 3.3;
        return [s * (0.13 + i * 0.03), 2.5 + Math.sin(a + 0.35) * 0.82, 0.62 + Math.cos(a + 0.35) * 0.62];
      }), (u) => 0.095 - u * 0.055);
      K.orb(s * 0.2, 2.62, 1.42, 0.055, '#2b2126', { seg: 10, gloss: 0.8 });
      bundle(p, [[s * 0.18, 2.72, 1.12], [s * 0.42, 2.7, 1.02]], (u) => 0.09 - u * 0.05);
    }
    bundle(p, [[0, 2.3, 1.74], [0, 2, 1.7]], (u) => 0.1 - u * 0.07);
    // and the ribbons that hold it together
    const band = (y, z, r, tilt) => p.at(0, y, z, { rx: tilt }, () => K.turned([[r, -0.07], [r + 0.03, 0], [r, 0.07]], ribbon, { seg: 20, gloss: 0.35 }));
    band(1.6, -0.62, 0.43, Math.PI / 2);
    band(1.58, 0.1, 0.42, Math.PI / 2);
    band(1.96, 1.0, 0.32, 0.5);
    band(2.5, 1.62, 0.21, 1.2);
    for (const s of [-1, 1]) p.ink(ribbon, { gloss: 0.35 }).tube([[0, 1.72, 1.3], [s * 0.3, 1.84, 1.36], [s * 0.34, 1.62, 1.38], [0, 1.72, 1.32]], 0.05, 6);
  }, { parent: goat });
  goat.userData.legs = [[-0.24, 0.62], [0.24, 0.62], [-0.24, -0.72], [0.24, -0.72]].map(([x, z]) => S.solid((p, K) => {
    bundle(p, [[0, 0.1, 0], [0, -0.7, 0.02], [0, -1.28, 0]], (u) => 0.17 - u * 0.03);
    p.at(0, -1.02, 0, 0, () => K.turned([[0.155, -0.06], [0.18, 0], [0.155, 0.06]], ribbon, { seg: 14, gloss: 0.35 }));
  }, { parent: goat, at: [x, 1.38, z] }));
  return goat;
}

class LightsOut {
  constructor(ctx) {
    this.ctx = ctx;
    const n = ctx.players.length;
    const { scene, camera, stage } = makeSet({
      wide: 0.42 + n * 0.2, // (the row of drivers, and the one who shoots off towards us)
      sim: ctx.sim,
      box: [-54, 54, -8.4, 66],
      // the lamp stands behind us, to the left
      sun: { size: 27, elev: 42, azim: 36, target: [0, 0, 6] },
      pool: [0, 10, 58, 50],
      lens: { near: [0.6, 1.2], far: [0.5, 0.8], size: 0.009 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) buildGrid(stage, n);
    stage.finish();

    // the lamps: glass on both sides, for the drivers and for us
    const glass = (p, K) => {
      for (const f of [-1, 1]) for (const y of [-0.44, 0.44]) K.orb(0, y, f * 0.27, 0.3, '#ffffff', { gloss: 0.7, seg: 18, sz: 0.35 });
    };
    this.lamps = Array.from({ length: 5 }, (_, c) => stage.lamp(glass, '#ff2a34', { off: '#5a1c1f', at: [(2 - c) * 1.25, 5.19, -GANTRY] })); // the first one on our left
    // and the red light they throw on the grid
    this.redLight = new THREE.PointLight('#ff3038', 0, 22, 1.5);
    this.redLight.position.set(0, 4.8, -GANTRY + 1.2);
    scene.add(this.redLight);

    this.drivers = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.1 });
      mesh.position.set(this.slotX(i), 0, 0);
      mesh.rotation.y = Math.PI; // facing the lights (-Z)
      scene.add(mesh);
      return { p, mesh, points: 0, ms: null, early: false, goal: 0, text: '', gain: null, times: [], seen: '' };
    });
    if (!ctx.sim) {
      this.puffs = makeParticles(scene, { max: 200 });
      this.pops = makePops(scene);
      this.confetti = makeConfetti(scene, 160);
      this.goat = buildGoat(stage);
      this.goat.visible = false;
      this.goat.rotation.y = -Math.PI / 2;
      scene.add(this.goat);
    }
    // Camera looks back at the cars from beyond the gantry, lights in frame.
    this.home = new THREE.Vector3(0, 5.2, -15 - n * 0.9);
    camera.position.copy(this.home);
    camera.lookAt(0, 2.6, 0);
    stage.focus.set(0, 0.8, -1);
    this.phase = 'idle';
    this.round = 0;
    this.lit = 0;
    this.tricked = 0; // how many times somebody has tried to fool them
  }

  slotX(i) {
    const n = this.ctx.players.length;
    return (i - (n - 1) / 2) * SLOT;
  }

  setLights(k) {
    this.lit = k;
    this.lamps.forEach((l, i) => l.userData.set(i < k));
    this.hum?.rev(k ? 0.15 + k * 0.13 : 0.1);
    this.sync();
  }

  /** A word over a driver's car. */
  pop(d, text, color, size = 0.95) {
    this.pops?.pop(text, { x: d.mesh.position.x, y: 2.5, z: d.mesh.position.z }, color, size);
  }

  // ------------------------------------------------------------------ phones

  view(p) {
    const d = this.drivers.find((x) => x.p === p);
    const base = { screen: 'mg', controls: 'lights', name: 'Tjuvstart', lights: 0 };
    if (this.phase === 'idle') return { ...base, phase: 'idle', text: 'Gör dig redo…' };
    if (d.ms != null || this.phase === 'done') return { ...base, phase: 'result', text: d.text };
    if (this.phase === 'go') return { ...base, phase: 'go', text: 'KÖR!' };
    return { ...base, phase: 'wait', lights: this.lit, text: 'Vänta…' };
  }

  /** Every phone gets what is new to it. */
  sync() {
    for (const d of this.drivers) {
      const v = this.view(d.p);
      const key = JSON.stringify(v);
      if (key === d.seen) continue;
      d.seen = key;
      this.ctx.setView(d.p, v);
    }
  }

  input(p, msg) {
    if (msg.t !== 'react') return;
    const { sfx, feel } = this.ctx;
    const d = this.drivers.find((x) => x.p === p);
    if (!d || d.ms != null || (this.phase !== 'wait' && this.phase !== 'go')) return;
    if (this.phase === 'wait' || msg.early) {
      // off too early: a lurch, and that is that for this start
      d.ms = 1e4;
      d.early = true;
      this.early = (this.early || 0) + 1;
      d.goal = -1.5;
      d.text = this.fooled ? 'Lurad!' : 'Tjuvstart!';
      d.mesh.userData.sad(2.4);
      sfx.lose();
      sfx.gasp();
      this.pop(d, this.fooled ? 'LURAD!' : 'FÖR TIDIGT!', '#ff6a5e', 1.1);
      feel(p, d.text, 'bad');
    } else {
      d.ms = Math.max(50, Math.min(WINDOW * 1000, Number(msg.ms) || 9e9));
      d.goal = RUN[this.drivers.filter((x) => x !== d && x.ms != null && !x.early).length] ?? -2;
      d.text = `${Math.round(d.ms)} ms`;
      d.times.push(d.ms);
      sfx.boost();
      this.pop(d, d.text, d.p.color);
    }
    this.sync();
  }

  // ------------------------------------------------------------------ the starts

  /** What is going to distract them: nothing at the first start, and something new at each of the others. */
  plan() {
    const mix = (list) => list.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const [a, b, c] = mix(['flicker', 'word', 'party']);
    return [[], ...mix([[a], ['goat']]), mix([b, c])];
  }

  async trick(kind) {
    const { engine, hud, sfx } = this.ctx;
    this.fooled = true;
    this.tricked++;
    if (kind === 'flicker') {
      // one of them goes out. One is not all.
      this.setLights(4);
      sfx.click();
      await engine.wait(0.32);
      this.setLights(5);
      await engine.wait(0.5);
    } else if (kind === 'word') {
      hud.countdown(WORDS[Math.floor(Math.random() * WORDS.length)]);
      sfx.horn();
      await engine.wait(0.9);
    } else if (kind === 'party') {
      sfx.pop();
      sfx.crowdCheer();
      const x = halfWidth(this.drivers.length) + 2;
      for (const s of [-1, 1]) this.confetti?.burst({ x: s * x, y: 3, z: -3 }, ['#eec064', '#fffaf0', '#c8402f', '#2f6f86'], 60, 7);
      hud.countdown('POFF!');
      await engine.wait(0.8);
    } else {
      // GO… and do not run over the goat
      hud.countdown('KÖR');
      await engine.wait(0.3);
      hud.countdown('KÖR INTE PÅ BOCKEN!');
      sfx.bleat();
      this.trot = 0;
      await engine.wait(0.95);
      hud.countdown('');
      await engine.wait(1.3);
      this.fooled = false;
      return;
    }
    hud.countdown('');
    await engine.wait(0.2);
    this.fooled = false;
  }

  renderHud(extra = '') {
    // (all on one line: under it hang the lamps)
    this.ctx.hud.mg(`
      <div class="mg-timer small">${this.round === STARTS ? 'Sista starten ×2' : `Start ${this.round}/${STARTS}`}</div>
      <div class="mg-scores">${this.drivers
        .map((d) => {
          const now = d.early ? 'TJUV!' : d.ms != null ? `${Math.round(d.ms)} ms` : '';
          return `<div class="mg-score" style="--c:${d.p.color}"><span>${esc(d.p.name)}</span><b>${d.points}${now ? ` · ${now}` : ''}</b></div>`;
        })
        .join('')}</div>${extra}`);
  }

  async play() {
    const { engine, hud, sfx, feel } = this.ctx;
    this.running = true;
    this.hum = sfx.engine?.();
    const plan = this.plan();
    for (this.round = 1; this.round <= STARTS; this.round++) {
      const times = this.round === STARTS ? 2 : 1;
      if (this.drivers.some((d) => d.goal)) for (const at of [0, 0.32]) sfx.beep(at); // (everybody backs up)
      for (const d of this.drivers) Object.assign(d, { ms: null, early: false, goal: 0, gain: null, text: '' });
      this.phase = 'wait';
      this.setLights(0);
      this.renderHud();
      if (times > 1) {
        hud.countdown('DUBBLA POÄNG!');
        sfx.fanfare();
      }
      await engine.wait(times > 1 ? 1.4 : 1.15);
      hud.countdown('');
      for (let k = 1; k <= 5; k++) {
        this.setLights(k);
        sfx.countdown();
        this.renderHud();
        await engine.wait(0.68);
      }
      for (const kind of plan[this.round - 1]) {
        await engine.wait(0.25 + Math.random() * 1.1);
        await this.trick(kind);
      }
      await engine.wait(0.35 + Math.random() * 2.2);

      this.phase = 'go';
      this.setLights(0);
      this.hum?.rev(1);
      sfx.go();
      hud.countdown('KÖR!');
      let waited = 0;
      while (waited < WINDOW && this.drivers.some((d) => d.ms == null)) {
        await engine.wait(0.1);
        waited += 0.1;
        this.renderHud();
      }
      hud.countdown('');
      this.hum?.rev(0.1);
      await engine.wait(0.45); // (a breath, to read the times)
      // the quickest scores most; too early or fast asleep scores nothing
      const off = this.drivers.filter((d) => d.ms != null && !d.early).sort((a, b) => a.ms - b.ms);
      off.forEach((d, i) => {
        d.gain = POINTS[i] * times;
        d.points += d.gain;
        d.text = `P${i + 1} · ${Math.round(d.ms)} ms`;
        feel(d.p, `P${i + 1} · +${d.gain}`, i ? 'good' : 'great');
        if (d.gain) this.pop(d, `+${d.gain}`, i ? '#fffaf0' : '#ffd36a', i ? 1.1 : 1.5);
      });
      for (const d of this.drivers) if (d.ms == null) {
        d.text = 'Motorstopp!';
        d.mesh.userData.sad(2);
        this.pop(d, 'ZZZ…', '#c9d4dc', 1.1);
        feel(d.p, 'Motorstopp!', 'bad');
      }
      this.phase = 'done';
      this.sync();
      const [best] = off;
      if (best) {
        best.mesh.userData.cheer(2);
        sfx.coin();
        const { x, z } = best.mesh.position;
        this.puffs?.emit({ pos: { x, y: 1.6, z }, vel: { x: 0, y: 3.4, z: 0 }, spread: 2.6, color: '#ffc94d', size: 0.62, life: 1.1, gravity: 5, count: 16, additive: true });
      } else if (this.drivers.every((d) => d.early)) sfx.crowdBoo();
      this.renderHud(best ? `<div class="mg-note">Bästa starten: <b class="who" style="--c:${best.p.color}">${esc(best.p.name)}</b>, ${Math.round(best.ms)} ms</div>` : '<div class="mg-note">Ingen kom iväg!</div>');
      await engine.wait(1.5);
    }
    this.running = false;
    this.hum?.stop();
    this.round = STARTS;
    for (const d of this.drivers) Object.assign(d, { ms: null, early: false });
    this.renderHud();
    // (level on points: whoever had the quickest start of all)
    const results = rankBy(
      this.drivers.map((d) => {
        const best = Math.min(9999, ...d.times);
        return { id: d.p.id, value: d.points * 1e4 - best, label: `${d.points} p${best < 9999 ? ` · snabbast ${Math.round(best)} ms` : ''}` };
      }),
      true,
    );
    for (const r of results) if (r.place === 0) this.drivers.find((x) => x.p.id === r.id).mesh.userData.cheer(6);
    return results;
  }

  // ------------------------------------------------------------------ what you see

  tick(dt, t) {
    const waiting = this.phase === 'wait';
    for (const d of this.drivers) {
      const { mesh } = d;
      const from = mesh.position.z;
      mesh.position.z += (d.goal - from) * (1 - Math.exp(-dt * (d.goal ? 4.6 : 5.5)));
      const v = Math.abs(mesh.position.z - from) / Math.max(dt, 1e-3);
      // on the grid they shiver, the more lamps are lit the more
      const shiver = waiting && d.ms == null ? this.lit * 0.007 : 0;
      mesh.position.x = this.slotX(this.drivers.indexOf(d)) + Math.sin(t * 47 + d.p.color.length) * shiver;
      mesh.rotation.x = d.goal ? -Math.min(0.12, v * 0.008) : 0; // (nose up)
      mesh.userData.state.moving = Math.min(1, v / 6);
      if (this.puffs && d.goal && v > 3 && Math.random() < dt * 40) this.puffs.emit({ pos: { x: mesh.position.x + (Math.random() - 0.5) * 1.2, y: 0.25, z: mesh.position.z + 1.4 }, vel: { x: 0, y: 0.8, z: 2.6 }, spread: 0.6, color: '#efece6', size: 0.75, grow: 1.9, life: 0.8 });
      else if (this.puffs && shiver && Math.random() < dt * this.lit) this.puffs.emit({ pos: { x: mesh.position.x, y: 0.4, z: 2 }, vel: { x: 0, y: 1, z: 1.2 }, spread: 0.3, color: '#efece6', size: 0.35, grow: 1.8, life: 0.7 });
      mesh.userData.tick(dt, t);
    }
    // the goat crosses the road in front of them
    if (this.goat && this.trot != null) {
      this.trot += dt / 2.15;
      const W = halfWidth(this.drivers.length) + 5;
      this.goat.visible = this.trot < 1;
      this.goat.position.set(W - this.trot * W * 2, Math.abs(Math.sin(t * 11)) * 0.22, -3.7);
      this.goat.rotation.z = Math.sin(t * 11) * 0.05;
      this.goat.userData.legs.forEach((leg, i) => (leg.rotation.x = Math.sin(t * 11 + (i % 3 ? Math.PI : 0)) * 0.55));
      if (this.trot >= 1) this.trot = null;
    }
    const glow = this.lit * 7;
    this.redLight.intensity += (glow - this.redLight.intensity) * Math.min(1, dt * (glow ? 14 : 26));
    this.puffs?.update(dt);
    this.pops?.update(dt);
    this.confetti?.update(dt);
  }

  labState() {
    return { scores: Object.fromEntries(this.drivers.map((d) => [d.p.id, d.points])), out: [] };
  }
  labExtra() {
    return { early: this.early, n: this.drivers.length };
  }

  dispose() {
    this.offTick?.();
    this.hum?.stop();
  }
}

/** Bot: a reaction time of its own, a bit different every time, and it falls for a trick now and then. */
function bot(game, p, skill, rng) {
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  let phase = null;
  let goAt = 0;
  let sent = false;
  let reaction = 0.3;
  let jumpAt = null;
  let edge = 0;
  let seen = 0;
  return {
    step(dt, t, view, send) {
      if (!view || view.controls !== 'lights') return;
      if (view.phase !== phase) {
        phase = view.phase;
        if (phase === 'wait') {
          sent = false;
          // (people differ less from each other than from start to start, and who is on edge is quick, but easy to fool)
          edge = rng();
          reaction = 0.2 + (1 - skill) * 0.075 + (1 - edge) * 0.035 + Math.abs(gauss()) * 0.065;
          jumpAt = rng() < (1 - skill) * 0.05 + edge * 0.03 ? t + 3 + rng() * 2.5 : null;
        } else if (phase === 'go') goAt = t;
      }
      if (game.tricked !== seen) {
        seen = game.tricked;
        if (phase === 'wait' && rng() < 0.03 + (1 - skill) * 0.12 + edge * 0.15) jumpAt = t + 0.2 + rng() * 0.3;
      }
      if (sent) return;
      if (phase === 'wait' && jumpAt != null && t >= jumpAt) {
        sent = true;
        send({ t: 'react', early: true });
      } else if (phase === 'go' && t - goAt >= reaction) {
        sent = true;
        send({ t: 'react', ms: Math.round(reaction * 1000) });
      }
    },
  };
}

export default {
  id: 'lights-out',
  name: 'Tjuvstart',
  ownStart: true,
  howTo: 'Fyra starter. Fem röda lampor tänds en i taget. När ALLA släcks trycker du så fort du kan: snabbast får flest poäng. Trycker du medan de lyser får du ingenting. Och låt ingen lura dig! Sista starten räknas dubbelt.',
  controlsText: 'Tryck så fort lamporna släcks',
  create: (ctx) => {
    const g = new LightsOut(ctx);
    g.offTick = ctx.engine.onUpdate((dt, t) => g.tick(dt, t));
    return g;
  },
  bot,
  labGoals: { duration: [28, 50] },
  labChecks: (records) => {
    const early = records.reduce((a, r) => a + (r.extra?.early || 0) / (r.extra?.n || 1), 0) / Math.max(1, records.length);
    return [{ name: 'too early / driver', value: records.length ? early : null, lo: 0.2, hi: 1.2, softLo: 0, softHi: 2.5, weight: 0.5 }];
  },
};
