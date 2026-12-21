import * as THREE from 'three';
import { makeScene, createBodies, bodyInput, stepBodies, rankBy } from './common.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { checkerTexture, glowTexture } from '../world/textures.js';
import { canvasTexture } from '../world/clay/toolkit.js';
import { blobs } from '../world/clay/world.js';
import { Arena } from './arena.js';
import * as P from '../world/clay/props.js';

const N = 7;
const SIZE = 2.6;
const HALF = (N * SIZE) / 2;
const DURATION = 50;
const WARN_TIME = 1.1;
const GRAVITY = 24;

/**
 * The lava sea around the grid: crags of dark basalt (a marshal's flag on one) and smoke
 * rising from vents. Nothing under the grid, where the tiles fall.
 */
function dress(scene) {
  const A = new Arena(scene, { seed: 7 });
  const LAVA = -5;
  const R = A.R;
  const tones = ['#4a3b3b', '#57453f', '#3f3434'];
  // basalt crags: a big boulder with two or three smaller ones huddled round it
  const crags = [[-15.5, -6, 3.2], [15, -11.5, 2.6], [-17, 7.5, 2.4], [16.5, 4.5, 3], [-6.5, -16.5, 2.2], [8, -18.5, 3.4], [-24, -17, 4], [25, -3, 3.6], [-26, -1, 2.6], [21, -22, 2.8], [-28, -24, 3.4], [30, -18, 3], [-21, 13, 2.4], [22, 12, 2.2], [-12, -25, 2.6], [12, -28, 3.2], [-32, 6, 2.8], [33, 8, 2.6]];
  A.lifted(LAVA, () => {
    for (const [x, z, r] of crags) {
      A.rock(x, z, { s: r * 0.62, color: P.pick(R, tones), sink: 0.2 });
      for (let k = 0; k < (r > 3 ? 3 : 2); k++) {
        const a = R() * Math.PI * 2;
        A.rock(x + Math.cos(a) * r * 0.62, z + Math.sin(a) * r * 0.5, { s: r * (0.26 + R() * 0.14), color: P.pick(R, tones), sink: 0.2 });
      }
    }
  });
  // a marshal's flag planted on top of one crag (a boulder of size s stands ~s above the lava)
  A.flag(8, -18.5, { y: LAVA + 3.4 * 0.62 - 0.25, h: 3.2, color: '#f0c34a' });
  for (const [x, z] of [[-19, -12], [19, -7], [3, -22], [-22, 10]]) P.smoke(A.ctx, x, LAVA + 0.4, z);
  A.done();
}

class GridCollapse {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera, lights } = makeScene({ sky: palette.brand[900], fog: false, shadowSize: 14 });
    this.scene = scene;
    this.camera = camera;
    scene.userData.envIntensity = 0.4;
    lights.hemi.intensity = 0.45;
    lights.sun.intensity = 1.8;
    lights.sun.color.set('#ffd9c2');
    camera.position.set(0, 21, 18.5);
    camera.lookAt(0, -1, 0.8);
    scene.fog = new THREE.Fog(palette.brand[900], 34, 80);

    // Molten pit below
    // Clay lava: soft bright pools and dark crust, glowing a little.
    const lavaTex = canvasTexture(
      512,
      512,
      (g, w, h) => {
        g.fillStyle = '#ec6a2c';
        g.fillRect(0, 0, w, h);
        blobs(g, w, h, 16, 'rgba(160,40,24,.85)', 40, 90, 5, 0.35);
        blobs(g, w, h, 22, 'rgba(255,190,70,.75)', 14, 40, 9, 0.6);
      },
      { repeat: [3, 3] },
    );
    this.lavaTex = lavaTex;
    this.lavaMat = new THREE.MeshStandardMaterial({ color: '#7a2416', emissive: '#ffffff', emissiveMap: lavaTex, emissiveIntensity: 0.8, roughness: 0.9 });
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(140, 140, 1, 1), this.lavaMat);
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = -5;
    scene.add(lava);
    const glow = new THREE.PointLight('#ff5a1f', 90, 45);
    glow.position.set(0, -2.5, 0);
    scene.add(glow);
    this.bubbles = [];
    const bubbleMat = new THREE.MeshStandardMaterial({ color: '#ffb02e', emissive: '#ff7a00', emissiveIntensity: 1 });
    for (let i = 0; i < 22; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), bubbleMat);
      b.position.set((Math.random() - 0.5) * 40, -5, (Math.random() - 0.5) * 30);
      b.userData.phase = Math.random() * 5;
      scene.add(b);
      this.bubbles.push(b);
    }
    // Floating sparks
    const sparkMat = new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffb35c', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.sparks = Array.from({ length: 40 }, () => {
      const sp = new THREE.Sprite(sparkMat);
      sp.scale.setScalar(0.3);
      sp.position.set((Math.random() - 0.5) * 30, -5 + Math.random() * 10, (Math.random() - 0.5) * 24);
      sp.userData.v = 0.8 + Math.random() * 1.2;
      scene.add(sp);
      return sp;
    });

    // Gantry with chequered banner behind the grid
    const gantryMat = new THREE.MeshStandardMaterial({ color: palette.carbon[700], metalness: 0.6, roughness: 0.4 });
    for (const x of [-HALF - 1.2, HALF + 1.2]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.5, 14, 0.5), gantryMat);
      pole.position.set(x, 0, -HALF - 1.5);
      scene.add(pole);
    }
    const flag = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF + 2.9, 1.3, 0.3), [
      gantryMat, gantryMat, gantryMat, gantryMat,
      new THREE.MeshStandardMaterial({ map: checkerTexture(8), roughness: 0.6 }), gantryMat,
    ]);
    flag.position.set(0, 6.6, -HALF - 1.5);
    scene.add(flag);

    // Tiles: grid slots of asphalt with painted edges
    const tones = [palette.carbon[600], palette.carbon[500]];
    this.tiles = [];
    const geo = new THREE.BoxGeometry(SIZE - 0.14, 0.7, SIZE - 0.14);
    const sideMat = new THREE.MeshStandardMaterial({ color: palette.brand[700], roughness: 0.6 });
    const lineGeo = new THREE.PlaneGeometry(SIZE - 0.6, 0.12);
    const lineMat = new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.9 });
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const top = new THREE.MeshStandardMaterial({ color: tones[(i + j) % 2], roughness: 0.85 });
        const m = new THREE.Mesh(geo, [sideMat, sideMat, top, sideMat, sideMat, sideMat]);
        m.position.set(-HALF + SIZE / 2 + i * SIZE, -0.35, -HALF + SIZE / 2 + j * SIZE);
        m.castShadow = m.receiveShadow = true;
        // painted grid-box line
        const line = new THREE.Mesh(lineGeo, lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(0, 0.351, -SIZE / 2 + 0.4);
        m.add(line);
        scene.add(m);
        this.tiles.push({ i, j, mesh: m, top, state: 'solid', t: 0, vy: 0, base: top.color.clone() });
      }
    }

    if (!ctx.sim) dress(scene);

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
    return { screen: 'mg', controls: 'joystick-jump', name: 'Grid Collapse', hint: 'Stay on the grid!' };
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
        this.lavaMat.emissiveIntensity = 0.75 + Math.sin(t * 2.4) * 0.1;
        this.lavaTex.offset.set(t * 0.01, t * 0.006);
        for (const sp of this.sparks) {
          sp.position.y += sp.userData.v * dt;
          if (sp.position.y > 6) sp.position.y = -5;
        }
        for (const b of this.bubbles) {
          const ph = (t + b.userData.phase) % 3;
          b.position.y = -5 + ph * 0.3;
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
            tile.top.color.set(flash ? palette.flag.yellow : tile.base);
            tile.mesh.position.x = -HALF + SIZE / 2 + tile.i * SIZE + Math.sin(t * 60) * 0.05;
            if (tile.t <= 0) {
              tile.state = 'falling';
              tile.top.color.set(palette.flag.red);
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
        stepBodies(this.bodies, dt, { speed: 7.5 });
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
            const prevY = b.pos.y;
            b.vy -= GRAVITY * dt;
            b.pos.y += b.vy * dt;
            // Land if we crossed the tile surface this frame (robust to big frame steps).
            if (under && b.vy <= 0 && prevY >= -0.05 && b.pos.y <= 0) {
              b.pos.y = 0;
              b.vy = 0;
              b.grounded = true;
            }
          }
          if (b.pos.y < -5) {
            b.alive = false;
            b.mesh.visible = false;
            this.eliminated.push({ id: b.p.id, time: this.time });
            sfx.lose();
            hud.toast(`${esc(b.p.name)} is out — into the pit!`, 1500);
          }
        }

        const alive = this.bodies.filter((b) => b.alive);
        hud.mg(`
          <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
          <div class="mg-scores">${players
            .map((p) => {
              const b = this.bodies.find((x) => x.p === p);
              return `<div class="mg-score ${b.alive ? '' : 'out'}" style="--c:${p.color}"><span>${esc(p.name)}</span><b>${b.alive ? 'IN' : 'OUT'}</b></div>`;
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

/**
 * Stays on solid slots with solid neighbours, near the middle; steps off flashing slots
 * (after a human-ish beat) and hops gaps on the way to a safer slot.
 */
function bot(game, p, skill, rng) {
  let next = 0;
  let target = null;
  const center = (t) => ({ x: -HALF + SIZE / 2 + t.i * SIZE, z: -HALF + SIZE / 2 + t.j * SIZE });
  const tile = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? null : game.tiles[i * N + j]);
  const solid = (t) => t && t.state === 'solid';
  const safety = (t) => {
    let s = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (di || dj) s += solid(tile(t.i + di, t.j + dj)) ? 1 : 0;
    return s;
  };
  return {
    step(dt, t, view, send) {
      if (t < next) return;
      next = t + 0.1 + (1 - skill) * 0.3 + rng() * 0.06;
      const me = game.bodies.find((b) => b.p === p);
      if (!me || !me.alive) return;
      const here = game.tiles[Math.min(N - 1, Math.max(0, Math.floor((me.pos.x + HALF) / SIZE))) * N + Math.min(N - 1, Math.max(0, Math.floor((me.pos.z + HALF) / SIZE)))];
      const score = (c) => {
        const at = center(c);
        const d = Math.hypot(at.x - me.pos.x, at.z - me.pos.z);
        return safety(c) * 1.2 - d * 0.35 - Math.hypot(at.x, at.z) * 0.12 + (rng() - 0.5) * (1 - skill) * 2;
      };
      if (!solid(target) || rng() < 0.08 + (1 - skill) * 0.1) {
        const options = game.tiles.filter(solid);
        target = options.length ? options.reduce((a, b) => (score(b) > score(a) ? b : a)) : here;
      } else if (solid(here) && here !== target && score(here) > score(target) + 1) target = here;
      const at = center(target);
      const dx = at.x - me.pos.x;
      const dz = at.z - me.pos.z;
      const d = Math.hypot(dx, dz);
      const k = d < 0.35 ? 0 : Math.min(1, d / 1.2);
      send({ t: 'joy', x: d ? +((dx / d) * k).toFixed(2) : 0, y: d ? +((-dz / d) * k).toFixed(2) : 0 });
      // A hole between us and the target (or under our feet soon): hop it.
      if (me.grounded && d > 1) {
        const ahead = game.tileAt(me.pos.x + (dx / d) * 1.5, me.pos.z + (dz / d) * 1.5);
        if (!ahead && rng() < 0.55 + skill * 0.45) send({ t: 'btn', b: 'a', down: true });
      }
    },
  };
}

export default {
  id: 'grid-collapse',
  name: 'Grid Collapse',
  howTo: 'The starting grid is crumbling into a molten pit! Slots flash yellow, then drop away. Keep moving, hop the gaps and nudge rivals over the edge. Last car standing wins.',
  controlsText: 'Joystick to steer · A to hop',
  create: (ctx) => new GridCollapse(ctx),
  bot,
};
