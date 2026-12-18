import * as THREE from 'three';
import { makeScene, createBodies, bodyInput, stepBodies, circleSpawns, rankBy, scoreHud } from './common.js';

const DURATION = 30;
const RADIUS = 11;

const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 20);
const coinMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.2, roughness: 0.35, emissive: '#b37a00', emissiveIntensity: 0.35 });
const bigMat = new THREE.MeshStandardMaterial({ color: '#ff9f1c', metalness: 0.2, roughness: 0.3, emissive: '#c25400', emissiveIntensity: 0.45 });

class CoinScramble {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, camera } = makeScene({ shadowSize: 16 });
    this.scene = scene;
    this.camera = camera;
    camera.position.set(0, 17, 13.5);
    camera.lookAt(0, 0, 1.2);

    // Arena: grassy disc with a stone rim and fence posts
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(RADIUS + 0.6, RADIUS + 1, 1, 48),
      new THREE.MeshStandardMaterial({ color: '#6fcf5a' }),
    );
    ground.position.y = -0.5;
    ground.receiveShadow = true;
    scene.add(ground);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(RADIUS + 0.6, 0.35, 8, 48),
      new THREE.MeshStandardMaterial({ color: '#c9b48a' }),
    );
    rim.rotation.x = Math.PI / 2;
    scene.add(rim);
    const sea = new THREE.Mesh(new THREE.CircleGeometry(120, 32), new THREE.MeshStandardMaterial({ color: '#2fa8e0' }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -1.5;
    scene.add(sea);
    const postMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 6), postMat);
      post.position.set(Math.cos(a) * (RADIUS + 0.6), 0.45, Math.sin(a) * (RADIUS + 0.6));
      post.castShadow = true;
      scene.add(post);
    }

    this.bodies = createBodies(ctx, scene, circleSpawns(ctx.players.length, 3));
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
    mesh.position.set(Math.cos(a) * r, 14, Math.sin(a) * r);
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
        stepBodies(this.bodies, dt);
        for (const b of this.bodies) {
          const d = Math.hypot(b.pos.x, b.pos.z);
          if (d > RADIUS - 0.3) {
            b.pos.x *= (RADIUS - 0.3) / d;
            b.pos.z *= (RADIUS - 0.3) / d;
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
              if (Math.hypot(b.pos.x - m.position.x, b.pos.z - m.position.z) < 1.0) {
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
        hud.mg(scoreHud(players, Object.fromEntries(this.bodies.map((b) => [b.p.id, b.score])), left, ' 🪙'));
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

export default {
  id: 'coin-scramble',
  name: 'Coin Scramble',
  howTo: 'Coins are raining from the sky! Run around and grab as many as you can in 30 seconds. Orange coins are worth 3. Bump into rivals to shove them away.',
  controlsText: 'Joystick to move',
  create: (ctx) => new CoinScramble(ctx),
};
