import * as THREE from 'three';
import { LOW_FX } from '../../engine.js';
import { Launcher } from '../nye/show.js';
import { clamp } from '../nye/util.js';
import { sceneryTime } from '../scenery/textures.js';
import { BRASS, beads, wireBall } from './craft.js';

/**
 * Fireworks as a model maker would build them: a ball of brass wires with painted beads on
 * their ends, pushed up from behind the houses on a stick, springing open at the top.
 */
export class Pops extends Launcher {
  /** size: how large they open; spot(): where the next one goes, in place of the launcher's own choice. */
  constructor(scene, { sites, camera, sparklers = [], size = [7.5, 11], spot = null }) {
    super({ sites, camera });
    this.size = size;
    if (spot) this.place = spot;
    this.pool = [];
    this.turn = Math.floor(Math.random() * 60);
    this.group = new THREE.Group();
    this.group.userData.lab = 'sky';
    scene.add(this.group);
    this.material = beads();
    const paint = [['#d9263a', '#f6efe0'], ['#f2b62e', '#d9263a'], ['#2f7fd6', '#f6efe0'], ['#2fa36a', '#f2b62e'], ['#f6efe0', '#f2b62e'], ['#f07a2e', '#2f7fd6']];
    this.balls = paint.map(([a, b]) => wireBall(46, a, b));
    this.stick = new THREE.CylinderGeometry(0.1, 0.1, 1, 6).translate(0, -0.5, 0);
    this.brass = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.4, metalness: 0.5 });
    // the sparklers in the crowd are small ones of the same
    const small = wireBall(16, '#f2b62e', '#fff6dc', 0.09);
    this.sparks = sparklers.map((s) => {
      const m = new THREE.Mesh(small, this.material);
      m.position.copy(s);
      m.scale.setScalar(0.42);
      scene.add(m);
      return m;
    });
  }
  launch(at) {
    let b = this.pool.find((q) => !q.on);
    if (!b) {
      if (this.pool.length >= (LOW_FX ? 8 : 16)) return;
      b = { ball: new THREE.Mesh(this.balls[0], this.material), stick: new THREE.Mesh(this.stick, this.brass) };
      this.group.add(b.ball, b.stick);
      this.pool.push(b);
    }
    b.ball.geometry = this.balls[this.turn++ % this.balls.length];
    b.ball.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    Object.assign(b, { on: true, heard: false, t: 0, at, size: this.size[0] + Math.random() * (this.size[1] - this.size[0]), hold: 1.3 + Math.random() * 0.8, spin: Math.random() < 0.5 ? -0.5 : 0.5 });
    b.ball.visible = b.stick.visible = true;
  }
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.tick(dt);
    const RISE = 0.75;
    const OPEN = 0.5;
    const FOLD = 0.35;
    for (const b of this.pool) {
      if (!b.on) continue;
      b.t += dt;
      if (!b.heard && b.t > RISE + 0.12) {
        b.heard = true;
        this.bang();
      }
      const { x, y, z, y0 } = b.at;
      const shut = b.t - RISE - OPEN - b.hold; // how long ago it began to fold
      const up = shut > FOLD ? 1 - clamp((shut - FOLD) / 0.8) ** 2 : 1 - (1 - clamp(b.t / RISE)) ** 3;
      // (springs open a little too far, then settles)
      const q = clamp((b.t - RISE) / OPEN) - 1;
      const open = shut > 0 ? 1 - clamp(shut / FOLD) : 1 + 2.7 * q ** 3 + 1.7 * q ** 2;
      const h = Math.max(0.01, (y - y0) * up);
      b.ball.position.set(x, y0 + h, z);
      b.ball.scale.setScalar(b.size * (0.08 + 0.92 * open));
      b.ball.rotation.y += dt * b.spin;
      b.stick.position.set(x, y0 + h, z);
      b.stick.scale.y = h;
      if (shut > FOLD + 0.8) b.on = b.ball.visible = b.stick.visible = false;
    }
    // (they are turned by hand: a few steps a second)
    const step = Math.floor(sceneryTime.value * 7);
    this.sparks.forEach((m, i) => m.rotation.set(step * 1.3 + i, step * 2.1 + i * 2, 0));
  }
}
