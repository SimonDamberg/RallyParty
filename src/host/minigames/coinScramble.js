import * as THREE from 'three';
import { makeScene, createBodies, bodyInput, stepBodies, circleSpawns, rankBy, scoreHud, addSkidpad, addBoards } from './common.js';
import { palette } from '../../shared/palette.js';
import { icons } from '../../shared/carSvg.js';
import { bannerTexture } from '../world/textures.js';
import { Arena } from './arena.js';

const DURATION = 30;
const RADIUS = 13;

const coinGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.12, 24);
const coinMat = new THREE.MeshStandardMaterial({ color: palette.gold[400], metalness: 0.35, roughness: 0.3, emissive: palette.gold[500], emissiveIntensity: 0.35 });
const bigMat = new THREE.MeshStandardMaterial({ color: palette.brand[400], metalness: 0.6, roughness: 0.3, emissive: palette.brand[600], emissiveIntensity: 0.45 });

/**
 * The grass the camera sees around the skidpad (the corners of the picture, mostly): a white
 * fence with fans along it, a corner grandstand, team tents, tyre stacks, trees and flowers.
 */
function dress(scene) {
  const A = new Arena(scene, { seed: 21 });
  for (const x of [-RADIUS - 2.5, RADIUS + 2.5]) A.keep(x, -RADIUS + 1, 1);
  for (let x = -20; x <= 20; x += 2.5) A.keep(x, -RADIUS - 4.5, 1);
  const F = RADIUS + 3.2;
  const ring = [];
  for (let i = 0; i <= 56; i++) ring.push([Math.cos((i / 56) * Math.PI * 2) * F, Math.sin((i / 56) * Math.PI * 2) * F]);
  A.fence(ring).keep(0, 0, F + 0.5);
  for (const [x, z] of [[-18.8, -7.6], [-19.8, 0.4], [-18.4, 7.2], [19, -7.2], [19.6, 1], [17.8, 7.8]]) A.people(x, z, { n: 7, spread: 1.5, fx: -x, fz: -z, flags: 0.35 });
  // the top corners: a grandstand and team tents
  A.stand(-22, -14.5, 0.8, 0.6, 12);
  A.tent(19.5, -15, -0.7, 0.7, { w: 4.4, d: 3.6 }).tent(24.5, -9.5, -0.95, 0.35, { w: 3.6, d: 3.2, color: '#4b86c7' });
  A.flag(16.8, -12.8, { color: '#f0c34a' }).flag(-16.6, -12.6).flag(22.6, -3.8, { color: '#4b86c7' });
  A.tyres(-15.4, 10.8, { n: 3, cluster: 2, band: '#e4503f' }).tyres(15.8, 10.4, { n: 2, cluster: 2 });
  A.scatter({ x0: -36, x1: 36, z0: -24, z1: 16, density: 1.6, flowers: 26, free: (x, z, r) => Math.hypot(x, z) > F + 1 + r });
  A.done();
}

class CoinScramble {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera } = makeScene({ shadowSize: 16 });
    this.scene = scene;
    this.camera = camera;
    camera.position.set(0, 21, 17.5);
    camera.lookAt(0, 0, 1.6);

    // Arena: an asphalt skidpad ringed by kerbs and tyre walls
    addSkidpad(scene, RADIUS);
    addBoards(scene, { z: -RADIUS - 4.5, from: -20, to: 20 });
    // Overhead rig the coins drop from
    const rig = new THREE.MeshStandardMaterial({ color: palette.carbon[700], roughness: 0.5, metalness: 0.6 });
    for (const x of [-RADIUS - 2.5, RADIUS + 2.5]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), rig);
      post.position.set(x, 4.5, -RADIUS + 1);
      post.castShadow = true;
      scene.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * RADIUS + 5.5, 0.8, 0.6), rig);
    beam.position.set(0, 9, -RADIUS + 1);
    scene.add(beam);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 1.25),
      new THREE.MeshBasicMaterial({ map: bannerTexture('COIN SCRAMBLE', { bg: palette.brand[600], accent: palette.gold[400] }) }),
    );
    sign.position.set(0, 9, -RADIUS + 1.31);
    scene.add(sign);

    if (!ctx.sim) dress(scene);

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
    const mesh = new THREE.Mesh(coinGeo, big ? bigMat : coinMat);
    if (big) mesh.scale.setScalar(1.6);
    mesh.castShadow = true;
    const r = Math.sqrt(Math.random()) * (RADIUS - 1);
    const a = Math.random() * Math.PI * 2;
    mesh.position.set(Math.cos(a) * r, 16, Math.sin(a) * r);
    mesh.rotation.x = Math.PI / 2;
    this.scene.add(mesh);
    this.coins.push({ mesh, value: big ? 3 : 1, vy: 0, life: 9, landed: false });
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
            }
          } else {
            c.life -= dt;
            if (c.life < 1) m.scale.setScalar(Math.max(0.01, c.life) * (c.value > 1 ? 1.6 : 1));
          }
          m.rotation.z += dt * 4;
          if (m.position.y < 2) {
            for (const b of this.bodies) {
              if (Math.hypot(b.pos.x - m.position.x, b.pos.z - m.position.z) < 1.3) {
                b.score += c.value;
                c.life = -1;
                sfx.coin();
                break;
              }
            }
          }
        }
        this.coins = this.coins.filter((c) => {
          if (c.life > 0) return true;
          this.scene.remove(c.mesh);
          return false;
        });
        hud.mg(scoreHud(players, Object.fromEntries(this.bodies.map((b) => [b.p.id, b.score])), left, ' ' + icons.coin));
        if (left <= 0) {
          this.off();
          for (const b of this.bodies) b.mesh.userData.state.moving = 0;
          const results = rankBy(this.bodies.map((b) => ({ id: b.p.id, value: b.score, label: `${b.score} coins` })));
          for (const r of results) {
            const b = this.bodies.find((x) => x.p.id === r.id);
            r.place === 0 ? b.mesh.userData.cheer(5) : b.mesh.userData.sad(5);
          }
          this.off = engine.onUpdate((dt2, t2) => this.bodies.forEach((b) => b.mesh.userData.tick(dt2, t2)));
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
