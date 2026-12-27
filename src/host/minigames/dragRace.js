import * as THREE from 'three';
import { makeConfetti, makeParticles, rankBy } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';

const LENGTH = 60;
const LANE = 3.2;
const TIME_LIMIT = 25;
const TAP_BOOST = 1.8;
const DRAG = 2;
const MAX_V = 22;

/** A long board with the strip on it: grandstands and a street of card houses behind, fans along the front. */
function buildStrip(S, n) {
  const { kit: K, C } = S;
  const W = (n * LANE) / 2;
  const [X0, X1] = [-24, LENGTH + 34];
  S.table(-1.7, 150);
  S.base([X0, X1, -W - 40, W + 3.5], { plate: 'DRAG RACE' });
  S.sky({ r: 118, h: 54, x: LENGTH / 2, z: 6, y: -6, arc: 3.3 });

  // the strip
  K.road(-17, LENGTH + 26, -W - 1.2, W + 1.2, { along: 'x', lines: 1.2 });
  for (let i = 1; i < n; i++) for (let x = -14; x < LENGTH + 22; x += 4) K.stripe([x, -W + i * LANE], [x + 2, -W + i * LANE], 0.12, 0.024, CARD);
  K.stripe([0, -W], [0, W], 0.42, 0.026, CARD);
  K.chequers(LENGTH - 0.8, LENGTH + 0.8, -W, W, { size: 0.53 });
  for (const s of [-1, 1]) K.blocks([-16, s * (W + 1.62)], [LENGTH + 25, s * (W + 1.62)], { w: 0.62, h: 0.18, len: 1.5 });
  K.gateway('FINISH', { x: LENGTH, ry: -Math.PI / 2, w: n * LANE + 5, y: 4.6 });
  K.gateway('START', { x: -7.5, ry: -Math.PI / 2, w: n * LANE + 5, y: 4.6, bg: '#2e4a63' });

  // behind it: hoardings, stands, flags, then the town
  K.hoarding([-15, -W - 3], [LENGTH + 24, -W - 3], ['FULL THROTTLE', 'GRAND PRIX', 'RALLYPARTY', 'PIT LANE']);
  for (const x of [5, 25, 45]) K.grandstand(x, -W - 4.4, 0, 15.5);
  for (const x of [-5.4, 15, 35, 55]) K.flag(x, -W - 4.2, { color: x === 15 ? C.gold : x === 35 ? '#2f6f86' : C.brand, h: 5.4, w: 2 });
  K.tent(-10.5, -W - 6, 0, { w: 4.4, d: 3.6 });
  K.booth(LENGTH + 1, -W - 6, 0, 2);
  K.booth(LENGTH + 5.6, -W - 6, 0, 1);
  K.crowd(LENGTH + 11, -W - 5.4, { n: 12, spread: 2.2, fz: 1 });
  K.crowd(-16, -W - 5.4, { n: 9, spread: 2, fz: 1 });
  K.street([X0 + 2, -W - 17.5], [X1 - 2, -W - 17.5], { seed: 5, detail: 1, floors: [2, 3] });
  K.street([X0 + 8, -W - 27], [X1 - 9, -W - 27], { seed: 11, detail: 0, floors: [3, 4] });
  K.forest([X0 + 1, X1 - 1, -W - 15.8, -W - 13], 16, { s: [0.8, 1.35], seed: 4, free: (x) => x < -4 || x > 54 });
  for (let x = -20; x < LENGTH + 30; x += 15) K.lamp(x, -W - 12.4, 3.8, 0.8);

  // the near side
  K.fence([[-23, W + 2.4], [LENGTH + 33, W + 2.4]], { step: 1.6, h: 0.62 });
  for (const x of [-11, 9, 20, 31, 42, 53, 66]) K.crowd(x, W + 3, { n: 5, spread: 1, fz: -1, wave: 0.4 });

  S.hang([[-14, 17, -W - 34, 1.5], [-2, 21, -W - 38, 1.2, 'white'], [9, 18, -W - 34, 1.7], [22, 22, -W - 38, 1.4, 'moon'], [34, 17.5, -W - 34, 1.4, 'white'], [46, 20, -W - 36, 1.7], [58, 17, -W - 34, 1.3, 'white'], [70, 21, -W - 37, 1.6], [84, 18, -W - 34, 1.4]], { top: 40 });
}

class DragRace {
  constructor(ctx) {
    this.ctx = ctx;
    const n = ctx.players.length;
    const width = n * LANE;
    const { scene, camera, stage } = makeSet({
      wide: 0.75 + n * 0.105,
      sim: ctx.sim,
      box: [-24, LENGTH + 34, -width / 2 - 34, width / 2 + 4],
      sun: { size: 44, elev: 44, target: [LENGTH / 2, 0, -6] },
      pool: [LENGTH / 2, -4, 78, 42],
      lens: { near: [0.5, 1.2], far: [0.5, 0.75], size: 0.009 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) buildStrip(stage, n);
    stage.finish();
    const { C } = stage;

    // Start "tree": a turned post with three amber lamps and a green one
    const tree = stage.solid((p, K) => {
      K.turned([[0.5, 0], [0.5, 0.12], [0.24, 0.24], [0.2, 0.5]], C.woodDark, { seg: 18, kind: KIND.wood });
      K.turned([[0.13, 0.4], [0.13, 1.3]], C.brand, { seg: 12, gloss: 0.5 });
      K.block(0.46, 2.5, 0.46, '#2b2628', { y: 1.3, bevel: 0.06, gloss: 0.4 });
      K.turned([[0.36, 3.78], [0.3, 3.9], [0.1, 4.0]], C.brand, { seg: 14, gloss: 0.5 });
      K.orb(0, 4.12, 0, 0.17, C.gold, { kind: KIND.metal, gloss: 0.8, seg: 12 });
    }, { at: [1.5, 0, width / 2 + 2.3] });
    const lens = (p, K) => K.orb(0, 0, 0, 0.25, '#ffffff', { gloss: 0.7, seg: 16 });
    this.treeLamps = [2.3, 2.86, 3.42].map((y) => stage.lamp(lens, '#ffb52e', { parent: tree, at: [0, y, 0.2], off: '#5c4320' }));
    this.treeLamps.push(stage.lamp(lens, '#35d07f', { parent: tree, at: [0, 1.72, 0.2], off: '#1e4a34' }));

    // The finishing ribbon: two halves of paper, held at the posts
    const half = width / 2 + 1;
    this.ribbon = [-1, 1].map((s) => {
      const r = stage.solid((p, K) => p.at(0, 0, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2, () => K.paperFlag(half, 0.24, '#c4202f', { sway: 0.16, nx: 10 })), { at: [LENGTH, 1.05, s * half] });
      r.userData.side = s;
      return r;
    });
    this.broken = 0;

    // paper flames behind the exhausts
    const flame = stage.stamp((p, K) => {
      for (const [r, L, color] of [[0.2, 0.95, '#f0642a'], [0.13, 0.62, '#ffc23d'], [0.07, 0.36, '#fff3c9']])
        p.at(0, 0, 0, { rx: -Math.PI / 2 }, () => K.turned([[r * 0.55, 0], [r, L * 0.22], [r * 0.7, L * 0.55], [0, L]], color, { seg: 7, glow: 0.5, kind: CRAFT.cloth }));
    });
    this.racers = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.2 });
      mesh.position.set(-1.6, 0, this.laneZ(i));
      mesh.rotation.y = Math.PI / 2; // nose to +x
      scene.add(mesh);
      const jet = new THREE.Mesh(flame, stage.material);
      jet.position.set(0, 0.36, { van: -1.62, estate: -1.6, bike: -1.2, scooter: -0.72 }[p.car.type] ?? -1.28);
      jet.visible = false;
      mesh.add(jet);
      return { p, mesh, jet, heat: 0, x: -1.6, v: 0, taps: 0, finished: null };
    });
    if (!ctx.sim) {
      this.puffs = makeParticles(scene, { max: 160 });
      this.confetti = makeConfetti(scene, 240);
    }
    this.time = 0;
    this.camX = 0;
    this.setTree(0);
    this.updateCamera(1);
  }

  laneZ(i) {
    const n = this.ctx.players.length;
    return (i - (n - 1) / 2) * LANE;
  }

  setTree(k) {
    // k = number of amber lights lit (0..3), 4 = green
    this.treeLamps.forEach((l, i) => l.userData.set((i < 3 && i >= 3 - k && k < 4) || (i === 3 && k === 4)));
  }

  /** The flames, the smoke at the start, the ribbon and the paper in the air. */
  effects(dt) {
    for (const r of this.racers) {
      const f = r.heat * (0.8 + Math.random() * 0.4);
      r.jet.visible = f > 0.06;
      r.jet.scale.set(0.5 + f * 0.6, 0.5 + f * 0.6, Math.max(0.01, f * 1.5));
      if (this.puffs && r.heat > 0.5 && r.x < 9 && Math.random() < dt * 26)
        this.puffs.emit({ pos: { x: r.x - 1.2, y: 0.25, z: r.mesh.position.z + (Math.random() - 0.5) }, vel: { x: -2.4, y: 0.9, z: 0 }, spread: 0.7, color: '#efece6', size: 0.8, grow: 2, life: 0.9 });
    }
    if (this.broken) {
      this.broken = Math.min(1, this.broken + dt * 1.7);
      const k = 1 - (1 - this.broken) ** 3;
      for (const r of this.ribbon) r.rotation.set(0, r.userData.side * k * 1.35, -k * 0.5);
      for (const r of this.ribbon) r.position.y = 1.05 - k * 0.5;
    }
    this.puffs?.update(dt);
    this.confetti?.update(dt);
  }

  updateCamera(k) {
    const lead = Math.max(...this.racers.map((r) => r.x));
    const tail = Math.min(...this.racers.map((r) => r.x));
    const target = Math.min(LENGTH - 6, (lead + tail) / 2 + 3);
    this.camX += (target - this.camX) * k;
    const spread = Math.max(0, lead - tail);
    const back = 14 + this.ctx.players.length * 1.3 + spread * 0.3;
    this.camera.position.set(this.camX - 6, 7.5 + spread * 0.12, back);
    this.camera.lookAt(this.camX + 1, 0.5, 0);
    this.stage.focus.set((lead + tail) / 2, 0.6, 0);
  }

  view() {
    return { screen: 'mg', controls: 'mash', name: 'Drag Race', hint: 'TAP TO ACCELERATE!' };
  }

  input(p, msg) {
    if (msg.t !== 'tap' || !this.running) return;
    const r = this.racers.find((x) => x.p === p);
    if (!r || r.finished != null) return;
    const n = Math.min(5, Math.max(1, Number(msg.n) || 1));
    r.v = Math.min(MAX_V, r.v + TAP_BOOST * n);
    r.heat = Math.min(1.4, r.heat + 0.35 * n);
    r.taps += n;
  }

  onCountdown(k) {
    this.setTree(k);
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        for (const r of this.racers) {
          if (r.finished == null) {
            r.v *= Math.exp(-DRAG * dt);
            r.x += r.v * dt;
            if (r.x >= LENGTH) {
              r.finished = this.time;
              sfx.coin();
              r.mesh.userData.cheer(10);
              if (!this.broken) {
                this.broken = 0.01;
                for (const z of [-1, 1]) this.confetti?.burst({ x: LENGTH, y: 4.4, z: (z * this.racers.length * LANE) / 3 }, undefined, 70, 6);
              }
            }
          } else {
            r.v *= Math.exp(-3 * dt);
            r.x += r.v * dt;
          }
          r.heat *= Math.exp(-5 * dt);
          r.mesh.position.x = r.x;
          r.mesh.userData.state.moving = Math.min(1, r.v / 5);
          r.mesh.userData.tick(dt, t);
        }
        this.effects(dt);
        this.updateCamera(1 - Math.exp(-dt * 3));
        const left = TIME_LIMIT - this.time;
        hud.mg(`
          <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
          <div class="mg-scores">${this.racers
            .map(
              (r) =>
                `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${r.finished != null ? r.finished.toFixed(2) + 's' : Math.round(r.v * 14) + ' km/h'}</b></div>`,
            )
            .join('')}</div>`);
        if (left <= 0 || this.racers.every((r) => r.finished != null)) {
          this.running = false;
          this.off();
          const entries = this.racers.map((r) => ({
            id: r.p.id,
            // finishers rank by time; the rest by distance covered
            value: r.finished != null ? 1000 - r.finished : Math.max(0, r.x) / LENGTH,
            label: r.finished != null ? `${r.finished.toFixed(2)}s` : `${Math.round((Math.max(0, r.x) / LENGTH) * 100)}% of the strip`,
          }));
          const results = rankBy(entries, true);
          this.off = engine.onUpdate((dt2, t2) => {
            for (const r of this.racers) {
              r.heat *= Math.exp(-5 * dt2);
              r.mesh.userData.tick(dt2, t2);
            }
            this.effects(dt2);
          });
          resolve(results);
        }
      });
    });
  }

  dispose() {
    this.off?.();
  }
}

/** Waits for green like a human (a reaction time), then taps at a steady, skill-based rate. */
function bot(game, p, skill, rng) {
  let go = null;
  let acc = 0;
  const rate = 4.8 + skill * 3.6 + (rng() - 0.5) * 0.6; // taps per second
  return {
    step(dt, t, view, send) {
      if (!game.running) return;
      go ??= t + 0.18 + (1 - skill) * 0.3 + rng() * 0.1;
      if (t < go) return;
      acc += rate * (0.85 + rng() * 0.3) * dt;
      if (acc >= 1) {
        const n = Math.min(5, Math.floor(acc));
        acc -= n;
        send({ t: 'tap', n });
      }
    },
  };
}

export default {
  id: 'drag-race',
  name: 'Drag Race',
  howTo: 'A flat-out sprint down the drag strip. Wait for the green light, then tap your phone as fast as you can — every tap is a burst of throttle. First across the line wins!',
  controlsText: 'Tap the throttle like crazy',
  create: (ctx) => new DragRace(ctx),
  bot,
};
