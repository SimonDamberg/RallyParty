// What happens on the board when something happens to a driver: coins hop out of a space into the
// car or spill out of it, a ring runs out from the space, a marker stands where the car will
// land, arrows show the two roads at the fork, and Anna's claw picks up a car and puts it
// somewhere else.
import * as THREE from 'three';
import { WAYS, inkOn, palette } from '../../shared/palette.js';
import { flock, makeConfetti, makeParticles } from './model/effects.js';

const UP = new THREE.Vector3(0, 1, 0);
const GOLD = '#f2b93b';
const MAX_COINS = 64;
const clamp01 = (k) => Math.min(1, Math.max(0, k));
const settle = (k) => k * k * (3 - 2 * k);

/** A coin on its edge, about 0.7 across: a thick rim round a disc. */
function coinGeometry() {
  const rim = [[0, 0.045], [0.25, 0.045], [0.27, 0.075], [0.33, 0.075], [0.35, 0.05], [0.35, -0.05], [0.33, -0.075], [0.27, -0.075], [0.25, -0.045], [0, -0.045]];
  return new THREE.LatheGeometry(rim.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 22).rotateX(Math.PI / 2);
}

/** A fat arrow lying flat, pointing along +z, its tail at the origin. */
function arrowGeometry() {
  const s = new THREE.Shape();
  for (const [i, [x, y]] of [[-0.42, 0], [0.42, 0], [0.42, 1.25], [0.95, 1.25], [0, 2.4], [-0.95, 1.25], [-0.42, 1.25]].entries()) s[i ? 'lineTo' : 'moveTo'](x, y);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3 }).rotateX(Math.PI / 2);
}

/** What a road at the fork is called, on a plate in the colour of its arrow. */
function roadSign(text, color) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  g.font = 'italic 800 64px Saira, system-ui, sans-serif';
  const wide = Math.ceil(g.measureText(text).width);
  canvas.width = wide + 84;
  canvas.height = 116;
  const plate = (inset, r, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(inset, inset, canvas.width - inset * 2, canvas.height - inset * 2, r);
    g.fill();
  };
  plate(2, 26, 'rgba(21,15,17,0.9)');
  plate(9, 20, color);
  g.font = 'italic 800 64px Saira, system-ui, sans-serif';
  g.fillStyle = inkOn(color);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, canvas.width / 2 - 2, 62);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
  sign.scale.set(canvas.width / 122, canvas.height / 122, 1);
  sign.renderOrder = 10;
  sign.userData.tag = true;
  return sign;
}

export class BoardEffects {
  constructor(scene) {
    this.scene = scene;
    this.live = []; // coins in the air
    this.rings = [];
    this.puffs = makeParticles(scene, { max: 160 });
    this.paper = makeConfetti(scene, 220);
    this.coinMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.34, metalness: 0.45, emissive: GOLD, emissiveIntensity: 0.16 });
    this.coins = flock(scene, coinGeometry(), this.coinMat, MAX_COINS);
    this.coins.mesh.castShadow = true;
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._buildMarker();
    this._buildArrows();
    this._buildClaw();
  }

  /** The pieces a world may restyle, like the cars and the dice. */
  get pieces() {
    return [this.marker, this.arrows, this.claw];
  }

  // --- coins -------------------------------------------------------------------------------
  /**
   * n coins hop from `from` into `car` (an Object3D that may be moving). Each calls `onIn(i)` as
   * it drops in.
   */
  gain(from, car, n, onIn = null) {
    n = Math.min(12, n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random();
      this._coin({
        from: new THREE.Vector3(from.x + Math.cos(a) * 0.9, from.y + 0.2, from.z + Math.sin(a) * 0.9),
        car,
        t: -i * 0.075,
        secs: 0.62 + Math.random() * 0.1,
        rise: 2.6 + Math.random() * 1.1,
        spin: 9 + Math.random() * 6,
        turn: a,
        onIn: onIn && (() => onIn(i)),
      });
    }
  }

  /** n coins spill out of the car at `at`, bounce and are gone. */
  spill(at, n) {
    n = Math.min(12, n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1.6 + Math.random() * 2.6;
      this._coin({
        p: new THREE.Vector3(at.x, at.y + 1, at.z),
        v: new THREE.Vector3(Math.cos(a) * v, 5 + Math.random() * 2.6, Math.sin(a) * v),
        t: -i * 0.035,
        secs: 1.5 + Math.random() * 0.3,
        spin: 10 + Math.random() * 9,
        turn: a,
      });
    }
  }

  /** n coins fly from one car to another. Cars far apart send them off (or in) over the edge of the picture. */
  send(from, car, n, onIn = null) {
    n = Math.min(8, n);
    for (let i = 0; i < n; i++)
      this._coin({
        from: new THREE.Vector3(from.x + (Math.random() - 0.5) * 0.7, from.y + 0.9, from.z + (Math.random() - 0.5) * 0.7),
        car,
        t: -i * 0.09,
        secs: 0.85,
        rise: 3.4 + Math.random(),
        spin: 12,
        turn: Math.random() * 6,
        onIn: onIn && (() => onIn(i)),
      });
  }

  _coin(c) {
    if (this.live.length >= MAX_COINS) this.live.shift();
    this.live.push(c);
  }

  // --- spaces ------------------------------------------------------------------------------
  /** A ring runs out from a space. */
  ring(at, color = palette.gold[300], reach = 3.2) {
    let r = this.rings.find((x) => x.k >= 1);
    if (!r) {
      if (this.rings.length > 5) return;
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      mesh.renderOrder = 3;
      mesh.userData.clay = true;
      this.scene.add(mesh);
      this.rings.push((r = { mesh, k: 1 }));
    }
    r.mesh.material.color.set(color);
    r.mesh.position.set(at.x, (at.y || 0) + 0.34, at.z);
    r.reach = reach;
    r.k = 0;
    r.mesh.visible = true;
  }

  _buildMarker() {
    const g = (this.marker = new THREE.Group());
    this.markMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0.25 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.1, 10, 52).rotateX(Math.PI / 2), this.markMat);
    ring.position.y = 0.2;
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.95, 4).rotateX(Math.PI), this.markMat);
    pin.castShadow = true;
    g.add(ring, pin);
    g.userData = { ring, pin, k: 0, on: false };
    g.visible = false;
    this.scene.add(g);
  }
  /** Show where a car is going to land (null: take the marker away). */
  mark(at, color) {
    const u = this.marker.userData;
    u.on = !!at;
    if (!at) return;
    this.marker.position.set(at.x, 0.1, at.z);
    // (styled copies of the material belong to the world)
    for (const m of [u.ring.material, u.pin.material]) {
      m.color.set(color);
      m.emissive?.set(color);
    }
    u.k = 0;
    this.marker.visible = true;
  }

  // --- the fork ----------------------------------------------------------------------------
  _buildArrows() {
    const g = (this.arrows = new THREE.Group());
    const geo = arrowGeometry();
    for (const color of WAYS) {
      const a = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: 0.22 }));
      a.castShadow = true;
      g.add(a);
    }
    g.visible = false;
    this.scene.add(g);
    this.signs = [];
  }
  /** Arrows down both roads at a fork: [{ at, to, label }] (null: away with them). */
  fork(ways) {
    for (const s of this.signs) {
      this.scene.remove(s);
      s.material.map.dispose();
      s.material.dispose();
    }
    this.signs = [];
    this.arrows.visible = !!ways;
    if (!ways) return;
    ways.forEach(({ at, to, label }, i) => {
      const a = this.arrows.children[i];
      const d = to.clone().sub(at).setY(0).normalize();
      a.position.copy(at).addScaledVector(d, 2.6).setY(1.5);
      a.rotation.set(0, Math.atan2(d.x, d.z), 0);
      const s = roadSign(label, WAYS[i]);
      s.userData.tail = a.position.clone();
      s.position.copy(a.position).addScaledVector(d, 2.6); // (the tip of the arrow)
      this.scene.add(s);
      this.signs.push(s);
    });
  }

  /**
   * An arrow points at its own sign and at no other: each sign goes on from the tip of its arrow, the way
   * that points in the picture, and they keep out of each other's way.
   */
  _placeSigns(camera) {
    const f = 1 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const signs = this.signs.map((s) => {
      const from = s.userData.tail.clone().project(camera);
      const tip = s.position.clone().project(camera);
      let x = (tip.x - from.x) * camera.aspect;
      let y = tip.y - from.y;
      const l = Math.hypot(x, y) || 1;
      x = Math.max(-1, Math.min(1, (x / l) * 2.4));
      y = Math.max(-1, Math.min(1, (y / l) * 1.6));
      // (as shares of the picture's height)
      const k = f / Math.max(1, camera.position.distanceTo(s.position));
      const w = s.scale.x * k;
      const h = s.scale.y * k;
      return { s, x, y, w, h, at: { x: tip.x * camera.aspect + x * w * 0.53, y: tip.y + y * h * 0.62 }, up: 0 };
    });
    const [a, b] = signs;
    if (b) {
      const over = (a.h + b.h) * 0.54 - Math.abs(a.at.y - b.at.y);
      if (over > 0 && Math.abs(a.at.x - b.at.x) < (a.w + b.w) * 0.52) {
        const [high, low] = a.at.y >= b.at.y ? [a, b] : [b, a];
        high.up = over / 2;
        low.up = -over / 2;
      }
    }
    for (const { s, x, y, h, up } of signs) s.center.set(0.5 - x * 0.53, 0.5 - y * 0.62 - up / h);
  }

  // --- Anna's claw -------------------------------------------------------------------------
  _buildClaw() {
    const g = (this.claw = new THREE.Group());
    const steel = new THREE.MeshStandardMaterial({ color: '#b9bcc4', roughness: 0.4, metalness: 0.4 });
    const red = new THREE.MeshStandardMaterial({ color: palette.brand[500], roughness: 0.45 });
    const brass = new THREE.MeshStandardMaterial({ color: '#d8a743', roughness: 0.4, metalness: 0.4 });
    const add = (geo, mat, y = 0, parent = g) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.y = y;
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    add(new THREE.CylinderGeometry(0.06, 0.06, 60, 8), steel, 31.2);
    add(new THREE.LatheGeometry([[0, 0], [0.62, 0], [0.7, 0.1], [0.62, 0.42], [0.34, 0.72], [0.2, 1.05], [0, 1.05]].map(([x, y]) => new THREE.Vector2(x, y)), 26), red, 0.2);
    add(new THREE.TorusGeometry(0.66, 0.07, 8, 28).rotateX(Math.PI / 2), brass, 0.3);
    add(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 16), brass, 0.12);
    // three fingers, hinged under the dome
    const finger = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0.75, -0.25, 0], [1.12, -0.95, 0], [0.86, -1.6, 0], [0.5, -1.78, 0]].map((v) => new THREE.Vector3(...v))), 18, 0.095, 8);
    this.fingers = [0, 1, 2].map((i) => {
      const arm = new THREE.Group();
      arm.rotation.y = (i / 3) * Math.PI * 2 + 0.5;
      arm.position.y = 0.16;
      const f = add(finger, steel, 0, arm);
      add(new THREE.SphereGeometry(0.16, 12, 9), brass, 0, arm).position.set(0, 0, 0);
      g.add(arm);
      return f;
    });
    this.grip(0);
    g.visible = false;
    this.scene.add(g);
  }
  /** 0 open, 1 shut. */
  grip(k) {
    for (const f of this.fingers) f.rotation.z = 0.62 - k * 0.74;
  }

  /**
   * The claw comes down, takes `car` and sets it down at `to`. Returns a promise. `sounds`:
   * { reach, grab, fly, drop }.
   */
  async carry(engine, car, to, sounds = {}) {
    const { claw } = this;
    const from = car.position.clone();
    const HOLD = 2.35; // the claw's dome this far over the car's floor
    claw.visible = true;
    claw.rotation.y = 0;
    this.grip(0);
    sounds.reach?.();
    await engine.tween(0.75, (k) => claw.position.set(from.x, from.y + HOLD + (1 - k) * 17, from.z), (t) => 1 - (1 - t) ** 3);
    sounds.grab?.();
    await engine.tween(0.22, (k) => this.grip(k));
    // up, over and down again, the car swinging under it
    const way = from.distanceTo(to);
    const secs = 1.35 + Math.min(1.1, way * 0.012);
    const high = 6.5 + Math.min(5, way * 0.05);
    const dir = to.clone().sub(from).setY(0).normalize();
    const axis = new THREE.Vector3().crossVectors(UP, dir);
    const yaw = car.rotation.y;
    const swing = new THREE.Quaternion();
    sounds.fly?.();
    await engine.tween(
      secs,
      (k) => {
        const lift = settle(clamp01(k / 0.24)) * settle(clamp01((1 - k) / 0.2));
        const go = settle(clamp01((k - 0.1) / 0.78));
        car.position.lerpVectors(from, to, go).setY(from.y + (to.y - from.y) * go + lift * high + 0.9 * settle(clamp01((k - 0.6) / 0.4)));
        claw.position.copy(car.position).setY(car.position.y + HOLD);
        // it hangs back as it sets off, swings through as it stops
        const lean = Math.sin(k * Math.PI * 3) * 0.32 * lift;
        car.quaternion.setFromAxisAngle(UP, yaw + Math.sin(k * 7) * 0.5).premultiply(swing.setFromAxisAngle(axis, -lean));
      },
      (t) => t,
    );
    // let go: it drops the last bit
    const top = car.position.y;
    car.rotation.set(0, car.rotation.y, 0);
    engine.tween(0.16, (k) => this.grip(1 - k));
    await engine.tween(0.2, (k) => car.position.copy(to).setY(top + (to.y - top) * k), (t) => t * t);
    sounds.drop?.();
    this.dust(to, 12);
    engine
      .tween(0.8, (k) => claw.position.set(to.x, top + HOLD + k * 19, to.z), (t) => t * t)
      .then(() => (claw.visible = false));
  }

  // --- dust and paper ----------------------------------------------------------------------
  /** Puffs of wadding round something that lands. */
  dust(at, n = 8, color = '#f6f1ea') {
    this.puffs.emit({ pos: { x: at.x, y: (at.y || 0) + 0.3, z: at.z }, vel: { x: 0, y: 1.2, z: 0 }, spread: 3, color, size: 0.9, grow: 1.6, life: 0.7, drag: 3, count: n });
  }
  /** Paper stars. */
  stars(at, n = 10, colors = [palette.gold[300], '#ffffff']) {
    for (const color of colors) this.puffs.emit({ pos: { x: at.x, y: (at.y || 0) + 1, z: at.z }, vel: { x: 0, y: 5, z: 0 }, spread: 3.4, color, size: 0.55, life: 0.9, gravity: 9, drag: 0.6, count: Math.ceil(n / colors.length), additive: true });
  }
  confetti(at, colors, n = 70, power = 9) {
    this.paper.burst({ x: at.x, y: (at.y || 0) + 1.2, z: at.z }, colors, n, power);
  }

  // --- every frame -------------------------------------------------------------------------
  update(dt, t, camera) {
    const { _q: q, _e: e } = this;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const c = this.live[i];
      c.t += dt;
      if (c.t < 0) continue;
      const k = c.t / c.secs;
      if (k >= 1) {
        this.live.splice(i, 1);
        c.onIn?.();
        continue;
      }
      let size = 1;
      if (c.car) {
        // up out of the space, and down into the car wherever it is by then
        const to = c.car.position;
        c.p ||= new THREE.Vector3();
        const go = k * k * (3 - 2 * k);
        c.p.set(c.from.x + (to.x - c.from.x) * go, c.from.y + (to.y + 0.8 - c.from.y) * go + Math.sin(k * Math.PI) * c.rise, c.from.z + (to.z - c.from.z) * go);
        size = Math.min(1, k * 9) * (k > 0.86 ? 1 - ((k - 0.86) / 0.14) * 0.6 : 1);
      } else {
        c.v.y -= 19 * dt;
        c.p.addScaledVector(c.v, dt);
        if (c.p.y < 0.42 && c.v.y < 0) {
          c.p.y = 0.42;
          c.v.y *= -0.46;
          c.v.x *= 0.7;
          c.v.z *= 0.7;
        }
        size = Math.min(1, (1 - k) * 5);
      }
      this.coins.add(c.p, q.setFromEuler(e.set(0, c.turn + c.t * c.spin, 0)), size, GOLD);
    }
    this.coins.done();
    for (const r of this.rings) {
      if (r.k >= 1) continue;
      r.k = Math.min(1, r.k + dt / 0.6);
      const o = 1 - (1 - r.k) ** 2;
      r.mesh.scale.setScalar(1.5 + (r.reach - 1.5) * o);
      r.mesh.material.opacity = 0.95 * (1 - r.k);
      r.mesh.visible = r.k < 1;
    }
    if (this.marker.visible) {
      const u = this.marker.userData;
      u.k = Math.max(0, Math.min(1, u.k + (u.on ? dt : -dt) / 0.22));
      const pop = u.on ? 1 + Math.sin(u.k * Math.PI) * 0.25 : 1;
      u.ring.scale.setScalar(Math.max(0.001, u.k * pop * (1 + Math.sin(t * 6) * 0.045)));
      u.pin.scale.setScalar(Math.max(0.001, u.k * pop));
      u.pin.position.y = 1.9 + Math.abs(Math.sin(t * 4.2)) * 0.55;
      u.pin.rotation.y = t * 2.4;
      if (!u.on && u.k <= 0) this.marker.visible = false;
    }
    if (this.arrows.visible) {
      for (const [i, a] of this.arrows.children.entries()) a.position.y = 1.5 + Math.sin(t * 5 + i * 1.4) * 0.22;
      this._placeSigns(camera);
    }
    this.puffs.update(dt);
    this.paper.update(dt);
  }
}
