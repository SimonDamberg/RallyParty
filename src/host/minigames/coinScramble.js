import * as THREE from 'three';
import { createBodies, bodyInput, stepBodies, circleSpawns, makeParticles, makePops, rankBy, scoreHud } from './common.js';
import { icons } from '../../shared/carSvg.js';
import { CARD, KIND, CRAFT, face, makeSet } from '../world/model/stage.js';

const DURATION = 30;
const RADIUS = 13;

/** The town square on a round wooden board, out on the model maker's table. */
function buildSquare(S) {
  const { pen: p, kit: K, C } = S;
  const EDGE = 18.2;
  S.table(-1.7);
  // the board it is built on
  K.turned([[EDGE - 0.4, -1.7], [EDGE + 0.5, -1.55], [EDGE + 0.62, -1.1], [EDGE + 0.42, -0.75], [EDGE + 0.62, -0.4], [EDGE + 0.6, 0.12], [EDGE + 0.42, 0.26], [EDGE, 0.26], [EDGE, 0]], C.frameWood, { seg: 96, kind: KIND.wood, gloss: 0.32, crease: 0.9 });
  p.ink(C.snow, { kind: KIND.snow }).sheet(96, [0, 0.4, 1], (u, v) => {
    const r = RADIUS - 0.4 + (EDGE - RADIUS + 0.4) * v;
    return [Math.cos(u * Math.PI * 2) * r, 0, -Math.sin(u * Math.PI * 2) * r];
  }, { closed: true, flip: true });
  // the square: a painted board with a compass laid into it
  p.ink(C.track, { kind: CRAFT.board, gloss: 0.2 }).disc(RADIUS + 0.1, 96, { y: 0.03 });
  for (const [R, r, color, turn] of [[8.2, 2.1, '#66636b', Math.PI / 4], [11.2, 2.5, '#6f6b72', 0]])
    for (let k = 0; k < 4; k++)
      for (const s of [-1, 1]) {
        const a = turn + (k * Math.PI) / 2;
        const b = a + (s * Math.PI) / 4;
        const [tip, side] = [[Math.cos(a) * R, Math.sin(a) * R], [Math.cos(b) * r, Math.sin(b) * r]];
        const y = turn ? 0.036 : 0.042;
        const pts = s > 0 ? [[0, y, 0], [side[0], y, side[1]], [tip[0], y, tip[1]]] : [[0, y, 0], [tip[0], y, tip[1]], [side[0], y, side[1]]];
        p.ink(s > 0 ? color : '#4c4950', { kind: CRAFT.board, gloss: 0.2 }).tri3(...pts);
      }
  K.hoop(4.42, 4.56, 0.05, CARD);
  K.hoop(8.62, 8.76, 0.05, CARD);
  K.hoop(12.3, 12.52, 0.05, CARD);
  K.hoop(0, 0.9, 0.048, C.brand, { seg: 40 });
  K.hoop(0.9, 1.04, 0.05, C.gold, { seg: 40 });
  p.at(0, 0.052, 0, { rx: -Math.PI / 2 }, () => K.star(C.gold, { R: 0.62, d: 0.05, kind: KIND.metal, gloss: 0.6 }));
  K.blockRing(RADIUS + 0.42, { w: 0.78, h: 0.24, n: 56 });

  // round about: the market, the big tree and everyone who came to watch
  const ring = (deg, r) => [Math.cos((deg * Math.PI) / 180) * r, -Math.sin((deg * Math.PI) / 180) * r];
  const facing = (x, z) => face(-x, -z);
  [[152, 0], [137, 1], [43, 2], [28, 3]].forEach(([deg, k]) => {
    const [x, z] = ring(deg, 16.9);
    K.booth(x, z, facing(x, z), k);
  });
  const [tx, tz] = ring(120, 16.6);
  p.at(tx, 0, tz, 0, () => K.bigTree({ x: 0, y: 0, z: 0, r: 1.9, h: 6.4 }));
  const [gx, gz] = ring(61, 16.8);
  K.twigs(gx, gz, 1.05);
  [[168, 8, 1.5], [186, 6, 1.2], [201, 8, 1.4], [12, 8, 1.5], [-6, 6, 1.2], [-21, 8, 1.4], [106, 7, 1.3], [74, 7, 1.3], [90, 9, 1.5], [225, 5, 1], [-45, 5, 1]].forEach(([deg, n, spread]) => {
    const [x, z] = ring(deg, 16.3);
    K.crowd(x, z, { n, spread, fx: -x, fz: -z, wave: 0.35 });
  });
  [[194, 0.62], [177, 0.7], [3, 0.7], [-14, 0.62], [213, 0.95], [-33, 0.95], [219, 0.66], [-39, 0.66]].forEach(([deg, s]) => {
    const [x, z] = ring(deg, 17.7);
    K.brush(x, z, s);
  });
  // lamps all round, with strings of lights between those at the back
  const posts = [160, 128, 90, 52, 20, 208, -28].map((deg) => ring(deg, 14.75));
  for (const [x, z] of posts) K.lamp(x, z, 3.1, 0.75);
  for (let i = 0; i < 4; i++) K.lights([posts[i][0], 3.35, posts[i][1]], [posts[i + 1][0], 3.35, posts[i + 1][1]], { sag: 0.9 });

  // the table: what it was all made with
  const T = -1.7;
  K.mug(-25.4, T, -11.4, { ry: 2.4 });
  K.biscuits(-24, T, 0.6);
  K.paintPot(25, T, -10.4, '#c23a2e');
  K.paintPot(29.6, T, -12.6, '#2f6f86', { lid: 'on' });
  K.paintbrush(24.4, T, -3, 1.25, { color: '#c23a2e' });
  K.spool(22.6, T, 5.8, C.brand);
  K.spool(24.8, T, 4.2, '#e6b04e', { lying: true, ry: 0.6 });
  K.scissors(-20.4, T, 11.6, 1.2);
  K.pencil(-23.6, T, 7, 1.9, { color: '#2f6f86' });
  K.button(21.2, T, 9.6, '#3f7f9a');
  K.button(19.5, T, 11.6, C.brand, 0.8);
  K.pencil(-15.4, T, -21.4, 0.1);
  K.ruler(15.6, T, -21.6, -0.08);
}

/** A coin: a turned disc with a star pressed into both sides, standing on its edge. */
function drawCoin(K, p, { rim, body, mark }) {
  K.turned([[0, -0.05], [0.4, -0.05], [0.42, -0.08], [0.5, -0.08], [0.52, -0.05], [0.52, 0.05], [0.5, 0.08], [0.42, 0.08], [0.4, 0.05], [0, 0.05]], rim, { seg: 26, kind: KIND.metal, gloss: 0.72, glow: 0.1 });
  for (const s of [0, Math.PI]) p.at(0, 0, 0, { rx: s }, () => {
    p.ink(body, { kind: KIND.metal, gloss: 0.62, glow: 0.1 }).disc(0.405, 24, { y: 0.053 });
    p.at(0, 0.055, 0, { rx: -Math.PI / 2 }, () => K.star(mark, { R: 0.3, d: 0.05, kind: KIND.metal, gloss: 0.7, glow: 0.12 }));
  });
}

class CoinScramble {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera, stage } = makeSet({
      wide: 1.25,
      sim: ctx.sim,
      box: [-19.5, 19.5, -19.5, 19.5],
      sun: { size: 21, elev: 50 },
      pool: [0, 1, 27, 24],
      lens: { near: [0.4, 1.1], far: [0.32, 1.1] },
    });
    this.scene = scene;
    this.camera = camera;
    camera.position.set(0, 24, 19.6);
    camera.lookAt(0, 0, 0.6);
    this.stage = stage;

    buildSquare(stage);
    stage.finish();
    const { C } = stage;
    this.coinGeo = stage.stamp((p, K) => drawCoin(K, p, { rim: '#e8b040', body: '#d99a2b', mark: '#ffd97a' }));
    this.bigGeo = stage.stamp((p, K) => p.at(0, 0, 0, { s: 1.6 }, () => drawCoin(K, p, { rim: '#f0be52', body: C.brand, mark: '#ffd97a' })));
    // where each falling coin is going to land
    this.markGeo = new THREE.RingGeometry(0.5, 0.6, 32).rotateX(-Math.PI / 2);
    this.markMat = [C.gold, '#ff6a78'].map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
    if (!ctx.sim) {
      this.sparks = makeParticles(scene, { max: 120 });
      this.pops = makePops(scene);
    }

    this.bodies = createBodies(ctx, scene, circleSpawns(ctx.players.length, 4));
    this.coins = [];
    this.time = 0;
    this.spawnT = 0;
  }

  view() {
    return { screen: 'mg', controls: 'joystick', name: 'Coin Scramble', hint: 'Grab the coins!' };
  }

  input(p, msg) {
    bodyInput(this.bodies.find((b) => b.p === p), msg);
  }

  spawnCoin() {
    const big = Math.random() < 0.12;
    const mesh = new THREE.Mesh(big ? this.bigGeo : this.coinGeo, this.stage.material);
    mesh.castShadow = true;
    const r = Math.sqrt(Math.random()) * (RADIUS - 1);
    const a = Math.random() * Math.PI * 2;
    mesh.position.set(Math.cos(a) * r, 16, Math.sin(a) * r);
    mesh.rotation.x = Math.PI / 2;
    this.scene.add(mesh);
    const mark = new THREE.Mesh(this.markGeo, this.markMat[big ? 1 : 0]);
    mark.position.set(mesh.position.x, 0.07, mesh.position.z);
    this.scene.add(mark);
    this.coins.push({ mesh, mark, size: big ? 1.6 : 1, value: big ? 3 : 1, vy: 0, life: 9, landed: false });
  }

  play() {
    const { engine, hud, sfx, players } = this.ctx;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        const left = DURATION - this.time;
        // spawn faster as time runs out
        this.spawnT -= dt;
        if (left > 0 && this.spawnT <= 0) {
          this.spawnCoin();
          if (players.length > 3) this.spawnCoin();
          this.spawnT = 0.45 - (this.time / DURATION) * 0.2;
        }
        stepBodies(this.bodies, dt, { speed: 9 });
        for (const b of this.bodies) {
          const d = Math.hypot(b.pos.x, b.pos.z);
          if (d > RADIUS - 0.9) {
            b.pos.x *= (RADIUS - 0.9) / d;
            b.pos.z *= (RADIUS - 0.9) / d;
          }
          b.mesh.userData.tick(dt, t);
        }
        for (const c of this.coins) {
          const m = c.mesh;
          if (!c.landed) {
            c.vy -= 25 * dt;
            m.position.y += c.vy * dt;
            if (m.position.y <= 0.6) {
              m.position.y = 0.6;
              c.landed = true;
              c.hop = 1;
              c.mark.visible = false;
            }
            // the ring closes in as the coin comes down
            c.mark.scale.setScalar(c.size * (1 + m.position.y * 0.055));
          } else {
            c.life -= dt;
            // a little bounce as it lands
            c.hop = Math.max(0, c.hop - dt * 2.4);
            m.position.y = 0.6 + (c.size - 1) * 0.3 + Math.abs(Math.sin(c.hop * Math.PI * 2)) * c.hop * 0.8;
            if (c.life < 1) m.scale.setScalar(Math.max(0.01, c.life));
          }
          m.rotation.z += dt * 4;
          if (m.position.y < 2) {
            for (const b of this.bodies) {
              if (Math.hypot(b.pos.x - m.position.x, b.pos.z - m.position.z) < 1.3) {
                b.score += c.value;
                c.life = -1;
                sfx.coin();
                this.sparks?.emit({ pos: m.position, vel: { x: 0, y: 3.4, z: 0 }, spread: 2.4, color: c.value > 1 ? '#ff8a93' : '#ffd35c', size: 0.42, life: 0.6, gravity: 9, drag: 1, count: c.value > 1 ? 12 : 6, additive: true });
                this.pops?.pop(`+${c.value}`, { x: b.pos.x, y: 3, z: b.pos.z }, c.value > 1 ? '#ff8a93' : '#ffd35c', c.value > 1 ? 1.35 : 1);
                break;
              }
            }
          }
        }
        this.coins = this.coins.filter((c) => {
          if (c.life > 0) return true;
          this.scene.remove(c.mesh, c.mark);
          return false;
        });
        this.sparks?.update(dt);
        this.pops?.update(dt);
        hud.mg(scoreHud(players, Object.fromEntries(this.bodies.map((b) => [b.p.id, b.score])), left, ' ' + icons.coin));
        if (left <= 0) {
          this.off();
          for (const b of this.bodies) b.mesh.userData.state.moving = 0;
          const results = rankBy(this.bodies.map((b) => ({ id: b.p.id, value: b.score, label: `${b.score} coins` })));
          for (const r of results) {
            const b = this.bodies.find((x) => x.p.id === r.id);
            r.place === 0 ? b.mesh.userData.cheer(5) : b.mesh.userData.sad(5);
          }
          this.off = engine.onUpdate((dt2, t2) => {
            this.bodies.forEach((b) => b.mesh.userData.tick(dt2, t2));
            this.sparks?.update(dt2);
            this.pops?.update(dt2);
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

/** Heads for the best coin nearby (value over distance), re-thinking a few times a second. */
function bot(game, p, skill, rng) {
  let next = 0;
  let aimErr = 0;
  return {
    step(dt, t, view, send) {
      if (t < next) return;
      next = t + 0.12 + (1 - skill) * 0.25 + rng() * 0.08;
      const me = game.bodies.find((b) => b.p === p);
      if (!me) return;
      let best = null;
      let bestScore = -Infinity;
      for (const c of game.coins) {
        const m = c.mesh.position;
        if (!c.landed && m.y > 9) continue; // still high up: not worth chasing yet
        const d = Math.hypot(m.x - me.pos.x, m.z - me.pos.z);
        if (c.landed && c.life < (d / 9) * 0.9) continue; // will vanish before we get there
        const score = c.value / (1.5 + d) + (rng() - 0.5) * (1 - skill) * 0.25;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      const tx = best ? best.x : 0;
      const tz = best ? best.z : 0;
      const dx = tx - me.pos.x;
      const dz = tz - me.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.4) return send({ t: 'joy', x: 0, y: 0 });
      aimErr = aimErr * 0.5 + (rng() - 0.5) * (1 - skill) * 0.7;
      const a = Math.atan2(dz, dx) + aimErr;
      const k = Math.min(1, d / 2) * (0.78 + skill * 0.22);
      send({ t: 'joy', x: +(Math.cos(a) * k).toFixed(2), y: +(-Math.sin(a) * k).toFixed(2) });
    },
  };
}

export default {
  id: 'coin-scramble',
  name: 'Coin Scramble',
  howTo: 'Coins are raining onto the skidpad! Drive around and grab as many as you can in 30 seconds. Burgundy coins are worth 3. Ram your rivals to shove them off the line.',
  controlsText: 'Joystick to steer',
  create: (ctx) => new CoinScramble(ctx),
  bot,
};
