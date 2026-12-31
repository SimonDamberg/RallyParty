import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, phoneLine, rankBy } from './common.js';
import { clamp } from '../engine.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { nth, num } from '../../shared/svenska.js';

const LENGTH = 60;
const LANE = 3.2;
const AT = new THREE.Vector3();
const TIME_LIMIT = 28;
const DRAG = 2;
const MAX_V = 22;
const TUNING = {
  tap: 1.12, // m/s a tap is worth…
  hot: 1.75, // …times this with the needle in the gold
  add: 0.115, // how much a tap warms the engine up (1: it blows)
  cool: 0.9, // how fast it cools down
  gold: [0.6, 0.92],
  stall: 1.6, // s a blown engine needs
  launch: 5, // m/s for a needle in the gold when the light goes green
  grace: 7, // s for the others once somebody has finished
  tow: 0.2, // whoever is behind is pulled along: taps are worth up to this much more…
  towAt: 7, // …from this many metres behind the leader
};

/** A long board with the strip on it: grandstands and a street of card houses behind, fans along the front. */
function buildStrip(S, n) {
  const { kit: K, C } = S;
  const W = (n * LANE) / 2;
  const [X0, X1] = [-24, LENGTH + 34];
  S.table(-1.7, 150);
  S.base([X0, X1, -W - 40, W + 3.5], { plate: 'DRAGRACE' });
  S.sky({ r: 118, h: 54, x: LENGTH / 2, z: 6, y: -6, arc: 3.3 });

  // the strip
  K.road(-17, LENGTH + 26, -W - 1.2, W + 1.2, { along: 'x', lines: 1.2 });
  for (let i = 1; i < n; i++) for (let x = -14; x < LENGTH + 22; x += 4) K.stripe([x, -W + i * LANE], [x + 2, -W + i * LANE], 0.12, 0.024, CARD);
  K.stripe([0, -W], [0, W], 0.42, 0.026, CARD);
  K.chequers(LENGTH - 0.8, LENGTH + 0.8, -W, W, { size: 0.53 });
  for (const s of [-1, 1]) K.blocks([-16, s * (W + 1.62)], [LENGTH + 25, s * (W + 1.62)], { w: 0.62, h: 0.18, len: 1.5 });
  K.gateway('MÅL', { x: LENGTH, ry: -Math.PI / 2, w: n * LANE + 5, y: 4.6 });
  K.gateway('START', { x: -7.5, ry: -Math.PI / 2, w: n * LANE + 5, y: 4.6, bg: '#2e4a63' });

  // behind it: hoardings, stands, flags, then the town
  K.hoarding([-15, -W - 3], [LENGTH + 24, -W - 3], ['FULL GAS', 'GRAND PRIX', 'RALLYPARTY', 'DEPÅN']);
  for (const x of [5, 25, 45]) K.grandstand(x, -W - 4.4, 0, 15.5);
  for (const x of [-5.4, 15, 35, 55]) K.flag(x, -W - 4.2, { color: x === 15 ? C.gold : x === 35 ? '#2f6f86' : C.brand, h: 5.4, w: 2 });
  K.tent(-10.5, -W - 6, 0, { w: 4.4, d: 3.6 });
  K.booth(LENGTH + 1, -W - 6, 0, 2);
  K.booth(LENGTH + 5.6, -W - 6, 0, 1);
  K.crowd(LENGTH + 11, -W - 5.4, { n: 12, spread: 2.2, fz: 1 });
  K.crowd(LENGTH + 17, -W - 5.4, { n: 9, spread: 2, fz: 1 });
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
    this.T = { ...TUNING, ...ctx.tuning };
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
      mesh.rotation.order = 'YXZ'; // (so that it can lift its nose)
      // a brake parachute of its own, packed away
      const chute = new THREE.Mesh(stage.stamp((q, K) => drawChute(q, K, p.color)), stage.material);
      chute.castShadow = true;
      chute.visible = false;
      scene.add(chute);
      return { p, mesh, jet, chute, heat: 0, x: -1.6, v: 0, taps: 0, stall: 0, stalls: 0, lift: 0, open: 0, finished: null };
    });
    this.line = phoneLine(ctx, (p) => this.view(p));
    if (!ctx.sim) {
      this.puffs = makeParticles(scene, { max: 220 });
      this.confetti = makeConfetti(scene, 240);
      this.pops = makePops(scene);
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

  /** Is the needle in the gold (1) or past it (2)? */
  zone(r) {
    return r.heat < this.T.gold[0] ? 0 : r.heat < this.T.gold[1] ? 1 : 2;
  }

  /** The engines: they cool down by themselves, and too hot is too hot. */
  stepEngines(dt) {
    const { sfx, feel } = this.ctx;
    for (const r of this.racers) {
      if (r.stall > 0) {
        r.stall -= dt;
        r.heat = Math.max(0.2, r.heat - dt * 0.6);
        if (r.stall <= 0 && r.finished == null) sfx.rev();
        continue;
      }
      r.heat *= Math.exp(-this.T.cool * dt);
      if (r.heat < 1 || r.finished != null) continue;
      r.stall = this.T.stall;
      r.stalls++;
      r.v *= 0.45;
      sfx.steam();
      sfx.crash();
      feel(r.p, 'För varmt!', 'bad');
      this.ctx.setView(r.p, this.view(r.p));
      r.mesh.userData.sad(this.T.stall);
      const at = { x: r.x + 0.8, y: 1, z: r.mesh.position.z };
      this.pops?.pop('POFF!', { ...at, y: 3.2 }, '#ff8a5c', 1.4);
      this.puffs?.emit({ pos: at, vel: { x: -0.4, y: 3, z: 0 }, spread: 2, color: '#f4f1ea', size: 1.3, grow: 2.4, life: 1.5, count: 14 });
      this.puffs?.emit({ pos: at, vel: { x: 0, y: 5, z: 0 }, spread: 3, color: '#4a4448', size: 0.5, gravity: 9, life: 1, count: 7 });
    }
  }

  /** The flames, the smoke at the start, the ribbon, the parachutes and the paper in the air. */
  effects(dt, t = 0) {
    for (const r of this.racers) {
      const zone = this.zone(r);
      const f = r.finished != null || r.stall > 0 ? 0 : (r.heat * 0.6 + (zone ? 0.55 : 0)) * (0.8 + Math.random() * 0.4);
      const z = r.mesh.position.z;
      r.jet.visible = f > 0.06;
      r.jet.scale.set(0.5 + f * 0.6, 0.5 + f * 0.6, Math.max(0.01, f * 1.5));
      // the nose comes up when it pulls away, and a little whenever it is in the gold
      const up = r.finished != null || r.stall > 0 ? 0 : this.time < 1.3 && this.running ? Math.min(0.42, r.v * 0.06) : zone === 1 ? 0.07 : 0;
      r.lift += (up - r.lift) * Math.min(1, dt * 7);
      r.mesh.rotation.x = -r.lift;
      r.mesh.position.y = Math.sin(r.lift) * 1.15;
      if (r.open) {
        // the parachute: it bangs open, holds the car back, and sinks down behind it
        r.open += dt;
        const pull = clamp(r.v / 5, 0, 1);
        const out = Math.min(1, r.open / 0.28);
        const s = out * (1 + Math.sin(Math.min(1, r.open / 0.5) * Math.PI) * 0.25);
        r.chute.visible = true;
        r.chute.position.set(r.x - 1.3 - out * 2.1, 0.75 + pull * 0.75, z);
        r.chute.rotation.set(Math.sin(t * 5 + r.x) * 0.1 * pull, 0, (1 - pull) * 0.5 + Math.sin(t * 7) * 0.06 * pull);
        r.chute.scale.set(s, s * (0.35 + 0.65 * pull), s);
      }
      if (!this.puffs) continue;
      if (r.heat > 0.4 && r.x < 9 && Math.random() < dt * 26) this.puffs.emit({ pos: { x: r.x - 1.2, y: 0.25, z: z + (Math.random() - 0.5) }, vel: { x: -2.4, y: 0.9, z: 0 }, spread: 0.7, color: '#efece6', size: 0.8, grow: 2, life: 0.9 });
      if (zone === 1 && f && Math.random() < dt * 12) this.puffs.emit({ pos: { x: r.x - 1.6, y: 0.4, z }, vel: { x: -3, y: 1, z: 0 }, spread: 0.8, color: '#ffc23d', size: 0.24, life: 0.5, gravity: 4, additive: true });
      if (zone === 2 && f && Math.random() < dt * 24) this.puffs.emit({ pos: { x: r.x + 0.5, y: 1, z }, vel: { x: -2, y: 2, z: 0 }, spread: 0.5, color: '#4a4448', size: 0.6, grow: 1.8, life: 0.7 });
      if (r.stall > 0 && Math.random() < dt * 9) this.puffs.emit({ pos: { x: r.x + 0.7, y: 1.1, z }, vel: { x: -0.4, y: 1.8, z: 0 }, spread: 0.5, color: '#f4f1ea', size: 0.8, grow: 2.2, life: 1.2 });
    }
    this.pops?.update(dt);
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
    const spread = clamp(lead - tail, 0, 30);
    this.spread = (this.spread ?? 0) + (spread - (this.spread ?? 0)) * k;
    // (a look ahead, as long as they are close together)
    const target = Math.min(LENGTH - 2 + clamp((lead - LENGTH) * 0.5, 0, 4.5), lead * 0.55 + tail * 0.45 + 2.4 * (1 - clamp(this.spread / 12, 0, 1)));
    this.camX += (target - this.camX) * k;
    const back = 9.4 + this.ctx.players.length * 1.05 + this.spread * 0.42;
    this.camera.position.set(this.camX - 5, 5 + this.ctx.players.length * 0.22 + this.spread * 0.16, back);
    this.camera.lookAt(this.camX + 1, 0.7, 0);
    // (a narrow screen shows it all a bit smaller, so that nobody drops out of the picture)
    this.camera.updateMatrixWorld();
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    let need = 0.8;
    for (const r of this.racers)
      for (const dx of [-1.9, 1.5]) {
        AT.set(r.x + dx, 0.6, r.mesh.position.z).applyMatrix4(this.camera.matrixWorldInverse);
        need = Math.max(need, Math.abs(AT.x / AT.z) / half);
      }
    const see = this.camera.userData;
    const wide = see.wide + (Math.min(2, need) - see.wide) * k;
    if (Math.abs(wide - see.wide) > 0.002) {
      see.wide = wide;
      if (this.running) this.ctx.engine.updateCamera?.();
    }
    this.stage.focus.set((lead + tail) / 2, 0.6, 0);
  }

  view(p) {
    const { add, cool, gold, stall } = this.T;
    const r = this.racers.find((x) => x.p === p);
    return { screen: 'mg', controls: 'mash', name: 'Dragrace', gauge: { add, cool, gold, stall }, stalls: r?.stalls || 0, done: r?.finished != null, text: 'Håll visaren i guldfältet' };
  }

  input(p, msg) {
    if (msg.t !== 'tap' || !(this.running || this.revving)) return;
    const r = this.racers.find((x) => x.p === p);
    if (!r || r.finished != null || r.stall > 0) return;
    const n = Math.min(5, Math.max(1, Number(msg.n) || 1));
    const { tap, hot, tow, towAt } = this.T;
    const behind = Math.max(...this.racers.filter((o) => o.finished == null).map((o) => o.x)) - r.x;
    if (this.running) r.v = Math.min(MAX_V, r.v + tap * n * (this.zone(r) ? hot : 1) * (1 + tow * Math.min(1, behind / towAt)));
    r.heat += this.T.add * n;
    r.taps += n;
  }

  onCountdown(k) {
    this.setTree(k);
    if (this.revving || k > 3) return;
    // while the lights count down they can rev already: a needle in the gold is worth a lot at the green light
    this.revving = true;
    this.off = this.ctx.engine.onUpdate((dt, t) => {
      this.stepEngines(dt);
      for (const r of this.racers) r.mesh.userData.tick(dt, t);
      this.effects(dt, t);
    });
  }

  play() {
    const { engine, hud, sfx, feel } = this.ctx;
    this.off?.();
    this.revving = false;
    this.running = true;
    this.hum = sfx.engine?.();
    for (const r of this.racers) {
      if (r.stall > 0) continue;
      r.v = this.zone(r) === 1 ? this.T.launch : r.heat * 3;
      if (this.zone(r) === 1) {
        this.pops?.pop('Perfekt start!', { x: r.x, y: 3.2, z: r.mesh.position.z }, '#ffd35c', 0.9);
        feel(r.p, 'Perfekt start!', 'great');
      }
    }
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        this.stepEngines(dt);
        for (const r of this.racers) {
          if (r.finished == null) {
            r.v *= Math.exp(-DRAG * dt);
            r.x += r.v * dt;
            if (r.x >= LENGTH) {
              r.finished = this.time;
              r.stall = 0;
              r.v = Math.max(r.v, 8.5);
              r.open = 0.001;
              sfx.pop();
              sfx.whoosh();
              const place = this.racers.filter((o) => o.finished != null && o !== r).length;
              r.place = place;
              feel(r.p, `${nth(place + 1)}!`, place ? 'good' : 'great');
              if (!this.broken) {
                sfx.crowdCheer();
                this.broken = 0.01;
                for (const z of [-1, 1]) this.confetti?.burst({ x: LENGTH, y: 4.4, z: (z * this.racers.length * LANE) / 3 }, undefined, 70, 6);
              }
            }
          } else this.brake(r, dt);
          r.mesh.position.x = r.x;
          r.mesh.userData.state.moving = Math.min(1, r.v / 5);
          r.mesh.userData.tick(dt, t);
        }
        this.effects(dt, t);
        this.updateCamera(1 - Math.exp(-dt * 3));
        const racing = this.racers.filter((r) => r.finished == null);
        this.hum?.rev(clamp(Math.max(0, ...racing.map((r) => r.v)) / 9, 0, 1));
        const order = [...this.racers].sort((a, b) => (a.finished ?? 1e3) - (b.finished ?? 1e3) || b.x - a.x);
        order.forEach((r, i) => {
          const pos = `P${(r.place ?? i) + 1}`;
          this.line(r.p, r.finished != null ? `${pos} · ${num(r.finished, 2)} s` : r.stall > 0 ? 'För varmt! Låt motorn svalna…' : this.zone(r) === 1 ? `${pos} · full kraft!` : this.zone(r) ? `${pos} · försiktigt!` : `${pos} · tryck fortare!`);
        });
        const first = Math.min(...this.racers.map((r) => r.finished ?? Infinity));
        const left = Math.min(TIME_LIMIT, first + this.T.grace) - this.time;
        hud.mg(`
          <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
          <div class="mg-scores">${this.racers
            .map(
              (r) =>
                `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${r.finished != null ? num(r.finished, 2) + ' s' : r.stall > 0 ? 'För varmt!' : Math.round(r.v * 18) + ' km/h'}</b></div>`,
            )
            .join('')}</div>`);
        if (left <= 0 || this.racers.every((r) => r.finished != null)) {
          this.running = false;
          this.off();
          this.hum?.stop();
          const entries = this.racers.map((r) => ({
            id: r.p.id,
            // finishers rank by time; the rest by distance covered
            value: r.finished != null ? 1000 - r.finished : Math.max(0, r.x) / LENGTH,
            label: r.finished != null ? `${num(r.finished, 2)} s` : `${Math.round((Math.max(0, r.x) / LENGTH) * 100)} % av banan`,
          }));
          const results = rankBy(entries, true);
          this.off = engine.onUpdate((dt2, t2) => {
            for (const r of this.racers) {
              r.heat *= Math.exp(-5 * dt2);
              if (r.finished == null) r.x += (r.v *= Math.exp(-2.5 * dt2)) * dt2;
              else this.brake(r, dt2);
              r.mesh.position.x = r.x;
              r.mesh.userData.state.moving = Math.min(1, r.v / 5);
              r.mesh.userData.tick(dt2, t2);
            }
            this.effects(dt2, t2);
          });
          resolve(results);
        }
      });
    });
  }

  /** Past the line: the parachute brings it to a stop. */
  brake(r, dt) {
    r.v *= Math.exp(-0.95 * dt);
    if (r.v < 0.25) r.v = 0;
    r.x += r.v * dt;
  }

  dispose() {
    this.off?.();
    this.hum?.stop();
  }
}

/** A parachute behind a car that drives to +x: eight panels in turns of its colour and white, and the cords. */
function drawChute(p, K, color) {
  const R = 1.15;
  const at = (u, v) => {
    const a = u * Math.PI * 2;
    const r = R * Math.cos(v * Math.PI * 0.5) * (1 + 0.04 * Math.cos(a * 8));
    return [-Math.sin(v * Math.PI * 0.5) * R * 0.85, Math.sin(a) * r, Math.cos(a) * r];
  };
  const tint = (u) => (Math.floor(u * 8 + 1e-4) % 2 ? CARD : color);
  p.ink('#ffffff', { kind: CRAFT.cloth });
  for (const flip of [false, true]) p.sheet(32, 7, (u, v) => at(u, v).map((x) => x * (flip ? 0.985 : 1)), { closed: true, flip, tint });
  for (let i = 0; i < 8; i++) K.rod(at(i / 8, 0), [2.1, -0.35, 0], 0.018, '#efe6d6', { seg: 4 });
}

/** Finds the rhythm that keeps the needle in the gold: the better ones see it sooner, the others overdo it or hold back. */
function bot(game, p, skill, rng) {
  let acc = 0;
  let seen = 0;
  let aim = 0.68 + rng() * 0.1;
  let think = 0;
  const form = (rng() - 0.5) * 0.15; // some days it's just not there
  const top = 7.4 + skill * 1.8 + (rng() - 0.5) * 1.6; // taps per second, flat out
  return {
    step(dt, t, view, send) {
      const r = game.racers.find((x) => x.p === p);
      if (!r || r.stall > 0 || r.finished != null) return;
      // (what they think the needle says: a little late, and not quite right)
      seen += (r.heat - seen) * Math.min(1, dt * (3.5 + skill * 8));
      if ((think -= dt) <= 0) {
        think = 0.7 + rng() * 0.8;
        aim = 0.71 + skill * 0.07 + form + (rng() - 0.5) * (0.2 + (1 - skill) * 0.36);
      }
      acc += (seen < aim ? top : 1.5) * (0.8 + rng() * 0.4) * dt;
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
  name: 'Dragrace',
  endWord: 'I MÅL!',
  howTo: 'Full gas rakt fram! Varje tryck värmer motorn. Med visaren i guldfältet har du full kraft, men blir motorn för varm lägger den av. Varva upp innan det blir grönt, så får du en perfekt start.',
  controlsText: 'Tryck i en takt som håller visaren i guldfältet',
  create: (ctx) => new DragRace(ctx),
  bot,
};
