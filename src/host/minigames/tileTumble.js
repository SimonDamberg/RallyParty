import * as THREE from 'three';
import { makeScene, createBodies, bodyInput, stepBodies, rankBy } from './common.js';

const N = 7;
const SIZE = 2;
const HALF = (N * SIZE) / 2;
const DURATION = 50;
const WARN_TIME = 1.1;
const GRAVITY = 24;

class TileTumble {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera } = makeScene({ sky: '#2a1a3d', fog: false, shadowSize: 12 });
    this.scene = scene;
    this.camera = camera;
    camera.position.set(0, 17, 14.5);
    camera.lookAt(0, -1, 0.8);
    scene.fog = new THREE.Fog('#2a1a3d', 30, 70);

    // Lava
    this.lavaMat = new THREE.MeshStandardMaterial({ color: '#ff5a1f', emissive: '#ff3d00', emissiveIntensity: 0.9 });
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 1, 1), this.lavaMat);
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = -4;
    scene.add(lava);
    const glow = new THREE.PointLight('#ff6a00', 60, 40);
    glow.position.set(0, -2, 0);
    scene.add(glow);
    // Bubbles
    this.bubbles = [];
    const bubbleMat = new THREE.MeshStandardMaterial({ color: '#ffb02e', emissive: '#ff7a00', emissiveIntensity: 1 });
    for (let i = 0; i < 18; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), bubbleMat);
      b.position.set((Math.random() - 0.5) * 30, -4, (Math.random() - 0.5) * 24);
      b.userData.phase = Math.random() * 5;
      scene.add(b);
      this.bubbles.push(b);
    }

    // Tiles
    const colors = ['#6ed3ff', '#9ae6ff'];
    this.tiles = [];
    const geo = new THREE.BoxGeometry(SIZE - 0.12, 0.6, SIZE - 0.12);
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const mat = new THREE.MeshStandardMaterial({ color: colors[(i + j) % 2], roughness: 0.5 });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(-HALF + SIZE / 2 + i * SIZE, -0.3, -HALF + SIZE / 2 + j * SIZE);
        m.castShadow = m.receiveShadow = true;
        scene.add(m);
        this.tiles.push({ i, j, mesh: m, state: 'solid', t: 0, vy: 0, base: mat.color.clone() });
      }
    }

    const spawns = [];
    const ring = [
      [2, 2], [4, 4], [2, 4], [4, 2], [3, 1], [3, 5], [1, 3], [5, 3],
    ];
    for (const [i, j] of ring) spawns.push({ x: -HALF + SIZE / 2 + i * SIZE, z: -HALF + SIZE / 2 + j * SIZE });
    this.bodies = createBodies(ctx, scene, spawns);
    this.time = 0;
    this.dropT = 1.5;
    this.eliminated = []; // { id, time }
  }

  view() {
    return { screen: 'mg', controls: 'joystick-jump', name: 'Tile Tumble', hint: 'Stay on the tiles!' };
  }

  input(p, msg) {
    bodyInput(this.bodies.find((b) => b.p === p), msg);
  }

  tileAt(x, z) {
    const i = Math.floor((x + HALF) / SIZE);
    const j = Math.floor((z + HALF) / SIZE);
    if (i < 0 || j < 0 || i >= N || j >= N) return null;
    const t = this.tiles[i * N + j];
    return t.state === 'solid' || t.state === 'warn' ? t : null;
  }

  dropSomeTiles() {
    const solid = this.tiles.filter((t) => t.state === 'solid');
    if (solid.length <= 2) return;
    const count = 1 + Math.floor(this.time / 12);
    for (let k = 0; k < count; k++) {
      let pick;
      // Sometimes target a tile under a player to keep everyone moving
      const alive = this.bodies.filter((b) => b.alive);
      if (Math.random() < 0.35 && alive.length) {
        const b = alive[Math.floor(Math.random() * alive.length)];
        pick = this.tileAt(b.pos.x, b.pos.z);
        if (pick && pick.state !== 'solid') pick = null;
      }
      pick ||= solid[Math.floor(Math.random() * solid.length)];
      if (pick.state === 'solid') {
        pick.state = 'warn';
        pick.t = WARN_TIME;
      }
    }
  }

  play() {
    const { engine, hud, sfx, players } = this.ctx;
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.time += dt;
        const left = DURATION - this.time;
        this.lavaMat.emissiveIntensity = 0.8 + Math.sin(t * 3) * 0.15;
        for (const b of this.bubbles) {
          const ph = (t + b.userData.phase) % 3;
          b.position.y = -4 + ph * 0.3;
          b.scale.setScalar(ph < 2.6 ? ph / 2.6 : 0.01);
        }

        // Tiles
        this.dropT -= dt;
        if (this.dropT <= 0) {
          this.dropSomeTiles();
          this.dropT = Math.max(0.45, 1.4 - this.time * 0.03);
        }
        for (const tile of this.tiles) {
          if (tile.state === 'warn') {
            tile.t -= dt;
            const flash = Math.sin(tile.t * 30) > 0;
            tile.mesh.material.color.set(flash ? '#ff4d5e' : tile.base);
            tile.mesh.position.x = -HALF + SIZE / 2 + tile.i * SIZE + Math.sin(t * 60) * 0.05;
            if (tile.t <= 0) {
              tile.state = 'falling';
              tile.mesh.material.color.set('#ff4d5e');
            }
          } else if (tile.state === 'falling') {
            tile.vy -= GRAVITY * dt;
            tile.mesh.position.y += tile.vy * dt;
            tile.mesh.rotation.x += dt * 1.5;
            if (tile.mesh.position.y < -12) {
              tile.state = 'gone';
              tile.mesh.visible = false;
            }
          }
        }

        // Players
        stepBodies(this.bodies, dt, { speed: 6.5 });
        for (const b of this.bodies) {
          b.mesh.userData.tick(dt, t);
          if (!b.alive) continue;
          const under = this.tileAt(b.pos.x, b.pos.z);
          if (b.grounded && b.jumpQueued) {
            b.vy = 8.5;
            b.grounded = false;
            sfx.hop();
          }
          b.jumpQueued = false;
          if (!b.grounded || !under) {
            b.grounded = false;
            b.vy -= GRAVITY * dt;
            b.pos.y += b.vy * dt;
            if (under && b.pos.y <= 0 && b.pos.y > -0.6 && b.vy <= 0) {
              b.pos.y = 0;
              b.vy = 0;
              b.grounded = true;
            }
          }
          if (b.pos.y < -4) {
            b.alive = false;
            b.mesh.visible = false;
            this.eliminated.push({ id: b.p.id, time: this.time });
            sfx.lose();
            hud.toast(`${b.p.name} fell in the lava! 🔥`, 1500);
          }
        }

        const alive = this.bodies.filter((b) => b.alive);
        hud.mg(`
          <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
          <div class="mg-scores">${players
            .map((p) => {
              const b = this.bodies.find((x) => x.p === p);
              return `<div class="mg-score ${b.alive ? '' : 'out'}" style="--c:${p.color}"><span>${p.name}</span><b>${b.alive ? '✓' : '🔥'}</b></div>`;
            })
            .join('')}</div>`);

        const over = left <= 0 || alive.length === 0 || (players.length > 1 && alive.length <= 1);
        if (over) {
          this.off();
          const entries = this.bodies.map((b) => {
            const e = this.eliminated.find((x) => x.id === b.p.id);
            return {
              id: b.p.id,
              value: e ? Math.round(e.time * 10) / 10 : 1e6,
              label: e ? `Lasted ${e.time.toFixed(1)}s` : `Survived!`,
            };
          });
          const results = rankBy(entries, true);
          for (const b of alive) {
            b.mesh.userData.cheer(6);
            b.mesh.userData.state.moving = 0;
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

export default {
  id: 'tile-tumble',
  name: 'Tile Tumble',
  howTo: 'The floor is lava! Tiles flash red and then fall away. Keep moving, jump over gaps and push your rivals off. Last one standing wins.',
  controlsText: 'Joystick to move · A to jump',
  create: (ctx) => new TileTumble(ctx),
};
