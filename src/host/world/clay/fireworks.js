// Clay fireworks: little glowing beads that rise on a sparkling trail, burst
// into peonies, rings and golden willows, and drift down. One instanced mesh
// holds every bead, and one coloured light flashes the town with each burst.
// Sparklers (held by the crowd) use the same beads.
import * as THREE from 'three';
import { LOW_FX } from '../../engine.js';

const COLORS = ['#ff4f6d', '#ffd23f', '#4fd2ff', '#6dff8f', '#c48bff', '#fff6e0', '#ff9a3c', '#ff7ad9'];
const GOLD = '#ffcf6a';
const GRAVITY = 5.5;

export class Fireworks {
  /**
   * sites: launch points [{ x, z, y = 0, h: [min, max] }] (burst heights above the site).
   * spread, bead and density scale the bursts, their beads and how many beads a burst has (big and chunky reads from far away).
   * The beads ignore fog, so bursts far away stay bright.
   */
  constructor(scene, { sites, max = LOW_FX ? 900 : 2200, flash = 1, spread = 1, bead = 1, density = 1 } = {}) {
    this.sites = sites;
    this.density = density;
    this.spread = spread;
    this.bead = bead;
    this.max = max;
    this.flashScale = flash;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.twinkle = new Uint8Array(max);
    this.cursor = 0;
    this.rockets = [];
    this.sparklers = [];
    this.wait = 1.2;
    this.mode = 'calm';
    this.volley = 0;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.userData.lab = 'sky';
    const m = this.mesh.instanceMatrix.array;
    for (let i = 0; i < max; i++) m[i * 16 + 15] = 1; // all beads start hidden (scale 0)
    scene.add(this.mesh);
    // the flash: a light with no falloff, so a burst tints the whole town for a moment
    this.light = new THREE.PointLight('#ffffff', 0, 0, 0);
    this.light.position.set(0, 60, -120);
    scene.add(this.light);
    this.flash = 0;
    this._c = new THREE.Color();
  }

  /** 'calm' (now and then), 'party' (often) or 'finale' (the sky full). */
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.wait = Math.min(this.wait, 0.4);
  }

  /** A quick volley of n rockets (a trophy bought, the lights going out…). */
  cheer(n = 4) {
    this.volley = Math.max(this.volley, n);
    this.wait = Math.min(this.wait, 0.15);
  }

  /** A sparkler: a point that spits short-lived sparks (held by someone in the crowd). */
  addSparkler(x, y, z) {
    if (this.sparklers.length >= (LOW_FX ? 16 : 40)) return;
    this.sparklers.push({ x, y, z, acc: Math.random() });
  }

  _spawn(x, y, z, vx, vy, vz, life, size, color, drag = 0.8, grav = 1, twinkle = 0) {
    // the next free bead (so a burst isn't cut short by the sparklers), or the oldest
    let i = this.cursor;
    for (let k = 0; k < 96 && this.life[i] > 0; k++) i = (i + 1) % this.max;
    if (this.life[i] > 0) i = this.cursor;
    this.cursor = (i + 1) % this.max;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life;
    this.size[i] = size;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.twinkle[i] = twinkle;
    this._c.set(color);
    this.mesh.instanceColor.setXYZ(i, this._c.r, this._c.g, this._c.b);
    return i;
  }

  /** Send up one rocket from a site (random when not given). */
  launch(site = this.sites[Math.floor(Math.random() * this.sites.length)]) {
    const h = site.h[0] + Math.random() * (site.h[1] - site.h[0]);
    const x = site.x + (Math.random() - 0.5) * 6;
    const z = site.z + (Math.random() - 0.5) * 6;
    const y = site.y ?? 0;
    const speed = Math.sqrt(2 * GRAVITY * 0.55 * h) * 1.05;
    const kinds = ['peony', 'peony', 'ring', 'willow', 'double', 'crackle'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const c1 = COLORS[Math.floor(Math.random() * COLORS.length)];
    let c2 = COLORS[Math.floor(Math.random() * COLORS.length)];
    if (c2 === c1) c2 = '#fff6e0';
    this.rockets.push({ x, y, z, vx: (Math.random() - 0.5) * 2, vy: speed, vz: (Math.random() - 0.5) * 2, top: y + h, kind, c1, c2, trail: 0 });
  }

  _burst(r) {
    const big = (this.mode === 'finale' ? 1.15 : 1) * this.spread;
    const B = this.bead;
    const dirs = (n, fn) => {
      for (let k = 0; k < n; k++) fn(k, n);
    };
    const sphere = (n, speed, color, life, size, drag, grav, twinkle = 0) =>
      dirs(n, (k) => {
        // even-ish directions on a sphere (golden spiral), with a little jitter
        const t = (k + 0.5) / n;
        const inc = Math.acos(1 - 2 * t);
        const az = k * 2.39996 + Math.random() * 0.3;
        const s = speed * (0.85 + Math.random() * 0.3) * big;
        this._spawn(r.x, r.y, r.z, Math.sin(inc) * Math.cos(az) * s, Math.cos(inc) * s, Math.sin(inc) * Math.sin(az) * s, life * (0.85 + Math.random() * 0.3), size * B, color, drag, grav, twinkle);
      });
    const n = (LOW_FX ? 0.6 : 1) * this.density;
    switch (r.kind) {
      case 'ring': {
        const tilt = Math.random() * 1.2;
        const spin = Math.random() * Math.PI;
        const N = Math.round(46 * n);
        dirs(N, (k) => {
          const a = (k / N) * Math.PI * 2;
          const v = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt).applyAxisAngle(new THREE.Vector3(0, 1, 0), spin).multiplyScalar(13 * big);
          this._spawn(r.x, r.y, r.z, v.x, v.y, v.z, 1.9, 0.42 * B, r.c1, 1.1, 0.7);
        });
        sphere(Math.round(14 * n), 4, r.c2, 1.4, 0.32, 1.4, 0.8);
        break;
      }
      case 'willow':
        sphere(Math.round(70 * n), 10, GOLD, 3.2, 0.3, 1.9, 1.3, 1);
        break;
      case 'double':
        sphere(Math.round(54 * n), 13, r.c1, 1.8, 0.42, 1.2, 0.8);
        sphere(Math.round(30 * n), 6.5, r.c2, 1.6, 0.36, 1.2, 0.8);
        break;
      case 'crackle':
        sphere(Math.round(40 * n), 11, r.c1, 1.2, 0.4, 1.3, 0.8);
        sphere(Math.round(50 * n), 8, '#fff6e0', 2.2, 0.22, 1.6, 1, 1);
        break;
      default:
        sphere(Math.round(76 * n), 12.5, Math.random() < 0.7 ? r.c1 : r.c2, 1.9, 0.44, 1.15, 0.8);
    }
    this.light.color.set(r.kind === 'willow' ? GOLD : r.c1);
    this.light.position.set(r.x, r.y, r.z);
    this.flash = (r.kind === 'crackle' ? 1.2 : 1) * this.flashScale;
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    // launch timing
    this.wait -= dt;
    if (this.wait <= 0) {
      this.launch();
      if (this.volley > 0) {
        this.volley--;
        this.wait = 0.18 + Math.random() * 0.25;
      } else if (this.mode === 'finale') {
        if (Math.random() < 0.5) this.launch();
        this.wait = 0.2 + Math.random() * 0.35;
      } else if (this.mode === 'party') this.wait = 0.9 + Math.random() * 1.1;
      else this.wait = 2.4 + Math.random() * 2.6;
    }
    // rockets climb, leave a trail and burst at the top
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      r.vy -= GRAVITY * 0.55 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.trail += dt;
      while (r.trail > 0.02) {
        r.trail -= 0.02;
        this._spawn(r.x, r.y, r.z, (Math.random() - 0.5) * 1.2, -1 - Math.random(), (Math.random() - 0.5) * 1.2, 0.45, 0.2 * Math.sqrt(this.bead), GOLD, 2, 0.4);
      }
      if (r.vy <= 1.5 || r.y >= r.top) {
        this._burst(r);
        this.rockets.splice(k, 1);
      }
    }
    // sparklers
    for (const s of this.sparklers) {
      s.acc += dt * 26;
      while (s.acc > 1) {
        s.acc -= 1;
        const a = Math.random() * Math.PI * 2;
        const v = 1.2 + Math.random() * 1.6;
        this._spawn(s.x, s.y, s.z, Math.cos(a) * v, Math.random() * 1.6, Math.sin(a) * v, 0.22 + Math.random() * 0.18, 0.07, Math.random() < 0.5 ? '#fff6e0' : GOLD, 3, 0.6);
      }
    }
    // move every bead and write its matrix (scale shrinks as it fades)
    const m = this.mesh.instanceMatrix.array;
    const P = this.pos;
    const V = this.vel;
    for (let i = 0; i < this.max; i++) {
      const o = i * 16;
      if (this.life[i] <= 0) {
        if (m[o]) m[o] = m[o + 5] = m[o + 10] = 0;
        continue;
      }
      this.life[i] -= dt;
      const d = Math.exp(-this.drag[i] * dt);
      V[i * 3] *= d;
      V[i * 3 + 1] = V[i * 3 + 1] * d - GRAVITY * this.grav[i] * dt;
      V[i * 3 + 2] *= d;
      P[i * 3] += V[i * 3] * dt;
      P[i * 3 + 1] += V[i * 3 + 1] * dt;
      P[i * 3 + 2] += V[i * 3 + 2] * dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      let s = this.size[i] * Math.min(1, f * 2.5) * (0.6 + 0.4 * f);
      if (this.twinkle[i] && Math.random() < 0.3) s *= 0.3;
      m[o] = m[o + 5] = m[o + 10] = s;
      m[o + 12] = P[i * 3];
      m[o + 13] = P[i * 3 + 1];
      m[o + 14] = P[i * 3 + 2];
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    this.flash *= Math.exp(-dt * 5);
    this.light.intensity = this.flash * 0.5;
  }
}
