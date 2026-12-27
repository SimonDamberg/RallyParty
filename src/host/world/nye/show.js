// The fireworks over town. `Launcher` decides when and where the next one goes up; how it looks
// is up to each look. `Show` draws the ones made of sparks: rockets climb on a trail of gold,
// burst into peonies, willows and palms, and every spark is a streak along the way it flies,
// bright at its head and dying out behind it, the way a camera sees fireworks. One instanced
// mesh holds them all; one light with no falloff lets each burst tint the whole town.
import * as THREE from 'three';
import { LOW_FX } from '../../engine.js';
import { sfx } from '../../sfx.js';

const GRAVITY = 5.5;
const pickOf = (list) => list[Math.floor(Math.random() * list.length)];

/** A thin spindle from y = -1 (its fading tail) to y = 0 (its bright head). */
function streak() {
  const g = new THREE.ConeGeometry(0.5, 0.86, 5, 1, true).rotateX(Math.PI).translate(0, -0.57, 0);
  const tip = new THREE.ConeGeometry(0.5, 0.14, 5, 1, true).translate(0, -0.07, 0);
  const pos = [...g.toNonIndexed().attributes.position.array, ...tip.toNonIndexed().attributes.position.array];
  const col = [];
  for (let i = 0; i < pos.length; i += 3) {
    const t = Math.max(0, 1 + pos[i + 1]);
    const k = t * t;
    col.push(k, k, k);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const _v = new THREE.Vector3();

export class Launcher {
  /** sites: launch points [{ x, z, y = 0, h: [min, max] }], h the height of the bursts above them. */
  constructor({ sites, camera = null }) {
    this.sites = sites;
    this.camera = camera;
    this.wait = 0.4;
    this.volley = 0;
    this.mode = 'calm';
    this._heard = 0;
  }
  /** One goes off: quietly, far away, and not every one of a volley. */
  bang() {
    const now = performance.now();
    if (now - this._heard < (this.mode === 'finale' ? 900 : 260)) return;
    this._heard = now;
    sfx.firework(this.volley > 0 ? 0.75 : this.mode === 'calm' ? 0.45 : 0.3);
  }
  /** 'calm' (now and then), 'party' (often) or 'finale' (the sky full). */
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.wait = Math.min(this.wait, 0.3);
  }
  /** A quick volley of n. */
  cheer(n = 4) {
    this.volley = Math.max(this.volley, n);
    this.wait = Math.min(this.wait, 0.1);
  }
  /** Launch when it is time to. */
  tick(dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.launch(this.place());
    if (this.volley > 0) {
      this.volley--;
      this.wait = 0.16 + Math.random() * 0.2;
    } else if (this.mode === 'finale') {
      if (Math.random() < 0.5) this.launch(this.place());
      this.wait = 0.18 + Math.random() * 0.3;
    } else this.wait = this.mode === 'party' ? 0.55 + Math.random() * 0.8 : 1.8 + Math.random() * 2.2;
  }
  /**
   * Where the next one opens, { x, y, z } above y0: over one of the sites, at a height where the
   * camera sees it against the sky, clear of the roofs and of the edges of the picture.
   */
  place() {
    let at;
    for (let k = 0; k < 40; k++) {
      const s = pickOf(this.sites);
      const y0 = s.y ?? 0;
      at = { x: s.x + (Math.random() - 0.5) * 12, y0, y: y0 + s.h[0] + Math.random() * (s.h[1] - s.h[0]), z: s.z + (Math.random() - 0.5) * 6 };
      if (!this.camera) return at;
      const eye = this.camera.position;
      const rise = (at.y - eye.y) / Math.hypot(at.x - eye.x, at.z - eye.z);
      _v.set(at.x, at.y, at.z).project(this.camera);
      if (_v.z < 1 && Math.abs(_v.x) < 0.88 && _v.y < 0.8 && rise > Math.max(-0.01, (20 - eye.y) / 110)) return at;
      at.y = y0 + s.h[1]; // (no sky in the picture: high above it, then)
    }
    return at;
  }
}

export class Show extends Launcher {
  /**
   * spread / size / density: how wide the bursts are, how thick their sparks, how many.
   * stretch: seconds of flight each streak shows. power: brightness. geometry, material: other
   * sparks (of a solid material they shrink instead of fading); rod: they keep their length.
   */
  constructor(scene, { sites, camera, max = LOW_FX ? 1100 : 3000, spread = 1, size = 1, density = 1, stretch = 0.3, power = 2.2, flash = 0.5, gold = '#ffcf7a', colors = ['#ff5a5f', '#ffc64a', '#58c7ff', '#7cf2a6', '#c79bff', '#fff0cf', '#ff9a4a', '#ff86c8'], kinds = ['peony', 'peony', 'double', 'willow', 'palm', 'crackle'], geometry = null, material = null, rod = false } = {}) {
    super({ sites, camera });
    Object.assign(this, { max, spread, size, density, stretch, power, flashPower: flash, gold, colors, kinds, rod });
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.span = new Float32Array(max);
    this.wide = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.twinkle = new Uint8Array(max);
    this.cursor = 0;
    this.rockets = [];
    this.sparklers = [];
    const mat = material || new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.mesh = new THREE.InstancedMesh(geometry || streak(), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.lab = 'sky';
    this.mesh.renderOrder = 5;
    this.lit = !!material; // sparks of a solid material don't fade in colour, they shrink
    for (let i = 0; i < max; i++) this.mesh.instanceMatrix.array[i * 16 + 15] = 1;
    scene.add(this.mesh);
    this.light = new THREE.PointLight('#ffffff', 0, 0, 0);
    this.light.position.set(0, 60, -120);
    scene.add(this.light);
    this.flash = 0;
    this._c = new THREE.Color();
  }

  /** Someone in the crowd holding a sparkler. */
  addSparkler(x, y, z) {
    if (this.sparklers.length < (LOW_FX ? 14 : 36)) this.sparklers.push({ x, y, z, acc: Math.random() });
  }

  spark(x, y, z, vx, vy, vz, life, wide, color, drag = 0.9, grav = 1, twinkle = 0, power = this.power) {
    let i = this.cursor;
    for (let k = 0; k < 96 && this.life[i] > 0; k++) i = (i + 1) % this.max;
    if (this.life[i] > 0) i = this.cursor;
    this.cursor = (i + 1) % this.max;
    const o = i * 3;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.vel[o] = vx;
    this.vel[o + 1] = vy;
    this.vel[o + 2] = vz;
    this.life[i] = this.span[i] = life;
    this.wide[i] = wide * this.size;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.twinkle[i] = twinkle;
    this._c.set(color);
    this.col[o] = this._c.r * power;
    this.col[o + 1] = this._c.g * power;
    this.col[o + 2] = this._c.b * power;
  }

  launch(at) {
    const c1 = pickOf(this.colors);
    let c2 = pickOf(this.colors);
    if (c2 === c1) c2 = this.gold;
    this.rockets.push({
      x: at.x,
      y: at.y0,
      z: at.z,
      vx: (Math.random() - 0.5) * 2.4,
      vy: Math.sqrt(2 * GRAVITY * 0.55 * (at.y - at.y0)) * 1.05,
      vz: (Math.random() - 0.5) * 2,
      top: at.y,
      kind: pickOf(this.kinds),
      c1,
      c2,
      trail: 0,
    });
  }

  burst(r) {
    this.bang();
    const big = (this.mode === 'finale' ? 1.12 : 1) * this.spread;
    const dens = this.density * (LOW_FX ? 0.6 : 1);
    const sphere = (n, speed, color, life, wide, drag, grav, twinkle = 0, even = 0.12) => {
      n = Math.round(n * dens);
      const turn = Math.random() * 6;
      for (let k = 0; k < n; k++) {
        const inc = Math.acos(1 - (2 * (k + 0.5)) / n);
        const az = k * 2.39996 + turn;
        const s = speed * (1 - even + Math.random() * even * 2) * big;
        this.spark(r.x, r.y, r.z, Math.sin(inc) * Math.cos(az) * s, Math.cos(inc) * s, Math.sin(inc) * Math.sin(az) * s, life * (0.85 + Math.random() * 0.3), wide, color, drag, grav, twinkle);
      }
    };
    switch (r.kind) {
      case 'willow':
        sphere(64, 11, this.gold, 3.6, 0.22, 1.7, 1.25, 1, 0.2);
        break;
      case 'palm':
        sphere(16, 13, r.c1, 2.3, 0.5, 1.3, 1.1, 0, 0.1);
        sphere(40, 4.5, this.gold, 1.6, 0.2, 1.4, 1, 1);
        break;
      case 'double':
        sphere(64, 14, r.c1, 1.9, 0.28, 1.25, 0.75);
        sphere(36, 7, r.c2, 1.7, 0.26, 1.25, 0.75);
        break;
      case 'crackle':
        sphere(46, 12, r.c1, 1.3, 0.26, 1.3, 0.8);
        sphere(70, 8.5, '#fff2d8', 2.3, 0.16, 1.6, 1, 1, 0.4);
        break;
      default:
        sphere(92, 13.5, r.c1, 2, 0.28, 1.2, 0.75);
    }
    this.light.color.set(r.kind === 'willow' ? this.gold : r.c1);
    this.light.position.set(r.x, r.y, r.z);
    this.flash = 1;
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.tick(dt);
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      r.vy -= GRAVITY * 0.55 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.trail += dt;
      while (r.trail > 0.016) {
        r.trail -= 0.016;
        this.spark(r.x, r.y, r.z, (Math.random() - 0.5) * 1.1, r.vy * 0.25 - 1.5 * Math.random(), (Math.random() - 0.5) * 1.1, 0.5, 0.16, this.gold, 2, 0.5, 0, this.power * 0.8);
      }
      if (r.vy <= 1.5 || r.y >= r.top) {
        this.burst(r);
        this.rockets.splice(k, 1);
      }
    }
    for (const s of this.sparklers) {
      s.acc += dt * 30;
      while (s.acc > 1) {
        s.acc -= 1;
        const a = Math.random() * Math.PI * 2;
        const v = 1.6 + Math.random() * 2;
        this.spark(s.x, s.y, s.z, Math.cos(a) * v, Math.random() * 2.4 - 0.5, Math.sin(a) * v, 0.16 + Math.random() * 0.16, 0.05 / this.size, Math.random() < 0.5 ? '#fff4dc' : this.gold, 3, 0.6);
      }
    }
    this.draw(dt);
    this.flash *= Math.exp(-dt * 4.5);
    this.light.intensity = this.flash * this.flashPower;
  }

  /** Move every spark and write how it is drawn: the live ones first, and only those are drawn. */
  draw(dt) {
    const { instanceMatrix, instanceColor } = this.mesh;
    const m = instanceMatrix.array;
    const C = instanceColor.array;
    const { pos: P, vel: V, col } = this;
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      const o = n * 16;
      const c = n++ * 3;
      const a = i * 3;
      this.life[i] -= dt;
      const d = Math.exp(-this.drag[i] * dt);
      V[a] *= d;
      V[a + 1] = V[a + 1] * d - GRAVITY * this.grav[i] * dt;
      V[a + 2] *= d;
      P[a] += V[a] * dt;
      P[a + 1] += V[a + 1] * dt;
      P[a + 2] += V[a + 2] * dt;
      const f = Math.max(0, this.life[i] / this.span[i]);
      let k = Math.min(1, f * 1.9);
      if (this.twinkle[i] && f < 0.6 && Math.random() < 0.4) k *= 0.15;
      const w = this.wide[i] * (this.lit ? Math.min(1, f * 3) : 0.55 + 0.45 * f);
      const v = Math.hypot(V[a], V[a + 1], V[a + 2]) || 1e-4;
      // a basis along the flight
      const yx = V[a] / v;
      const yy = V[a + 1] / v;
      const yz = V[a + 2] / v;
      let xx = yy;
      let xy = -yx;
      const l = Math.hypot(xx, xy);
      xx = l < 1e-3 ? 1 : xx / l;
      xy = l < 1e-3 ? 0 : xy / l;
      const zx = -yz * xy;
      const zy = yz * xx;
      const zz = yx * xy - yy * xx;
      const len = this.rod ? w : w * 1.5 + v * this.stretch * Math.min(1, (this.span[i] - this.life[i]) / this.stretch);
      m[o] = xx * w;
      m[o + 1] = xy * w;
      m[o + 2] = 0;
      m[o + 4] = yx * len;
      m[o + 5] = yy * len;
      m[o + 6] = yz * len;
      m[o + 8] = zx * w;
      m[o + 9] = zy * w;
      m[o + 10] = zz * w;
      m[o + 12] = P[a];
      m[o + 13] = P[a + 1];
      m[o + 14] = P[a + 2];
      if (this.lit) k = 1;
      C[c] = col[a] * k;
      C[c + 1] = col[a + 1] * k;
      C[c + 2] = col[a + 2] * k;
    }
    this.mesh.count = n;
    for (const [attribute, size] of [[instanceMatrix, 16], [instanceColor, 3]]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, n * size);
      attribute.needsUpdate = n > 0;
    }
  }
}
