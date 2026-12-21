import * as THREE from 'three';
import { makeScene, rankBy, makeConfetti, makeParticles, makeShake, chipsHud } from './common.js';
import { createCar } from '../world/car.js';
import { palette } from '../../shared/palette.js';
import { kerbTexture } from '../world/textures.js';
import { Arena } from './arena.js';

// lab:tuning:start
const TUNING = {
  accel: 16,
  grip: 2.3,
  boost: 10.5,
  boostCd: 1.5,
  restitution: 0.75,
  ramMul: 2.2,
  spin0: 0.2,
  spinGrow: 0.011,
  firstDrop: 9,
  dropEvery: 6.5,
  tyreKick: 7.5,
};
// lab:tuning:end
const RANGES = {
  accel: [11, 22],
  grip: [1.5, 3.5],
  boost: [7, 14],
  boostCd: [0.9, 2.4],
  restitution: [0.4, 1],
  ramMul: [1.2, 3.2],
  spin0: [0.1, 0.35],
  spinGrow: [0.004, 0.02],
  firstDrop: [5, 14],
  dropEvery: [4, 10],
  tyreKick: [4, 11],
};

const RING_W = 1.5;
const CORE = 3.2;
const CAR_R = 0.95;
const WARN = 2.2;
const TIME_LIMIT = 70;
const GRAVITY = 26;
const BOOST_T = 0.32;
const DROP_CD = 2.6;
const TYRE_FALL = 0.8;

/**
 * Bumper cars on the harbour's car-ferry turntable. Push the others into the sea with the
 * joystick and a BOOST ram. The turntable spins faster and drops its outer rings one by one.
 * Fall in and you become a gull that drops tyres on whoever is left. Last car on wins.
 */
class TurntableTumble {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const { scene, camera, lights } = makeScene({ shadowSize: 18 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(-14, 30, 12);
    this.R0 = 8.2 + n * 0.45;
    // Rings from the outside in; each drops into the sea in turn.
    this.rings = [];
    for (let r = this.R0; r > CORE + 0.4; r -= RING_W) this.rings.push({ outer: r, inner: Math.max(CORE, r - RING_W), state: 'up', t: 0 });
    this.radius = this.R0;
    this.angle = 0;
    this.spin = this.T.spin0;
    this.time = 0;
    this.nextDrop = this.T.firstDrop;
    this.dropIdx = 0;
    this.suddenDeath = false;
    this.turntable = new THREE.Group();
    scene.add(this.turntable);
    if (!ctx.sim) this.buildWorld();

    this.cars = ctx.players.map((p, i) => {
      const a = (i / n) * Math.PI * 2 + Math.PI / 2;
      const r = Math.min(this.R0 - 2.2, 3.2 + n * 0.55);
      const mesh = createCar(p, { label: true, labelScale: 1.4 });
      scene.add(mesh);
      const car = {
        p,
        mesh,
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        vx: 0,
        vz: 0,
        y: 0,
        vy: 0,
        heading: Math.atan2(-Math.cos(a), -Math.sin(a)),
        input: { x: 0, y: 0 },
        boostQ: false,
        cd: 0,
        boostT: 0,
        alive: true,
        falling: false,
        outAt: null,
        lastHit: null,
        knockouts: 0,
        boosts: 0,
        ghost: null,
      };
      return car;
    });
    for (const c of this.cars) this.placeMesh(c, 0);
    this.tyres = [];
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 220 });
    this.shake = makeShake();
    this.stats = { hits: 0, rams: 0, tyreHits: 0, ringFalls: 0, pushFalls: 0, edgeFalls: 0, drops: 0 };
    this.cam = { d: 1 };
    this.placeCamera(1);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  // ------------------------------------------------------------------ scene

  buildWorld() {
    const { scene } = this;
    // Sea: a gently heaving low-poly plane
    const seaGeo = new THREE.PlaneGeometry(220, 220, 60, 60);
    seaGeo.rotateX(-Math.PI / 2);
    this.seaBase = seaGeo.attributes.position.array.slice();
    this.sea = new THREE.Mesh(seaGeo, new THREE.MeshStandardMaterial({ color: '#2f7f9a', roughness: 0.35, metalness: 0.1, flatShading: true }));
    this.sea.position.y = -2.4;
    this.sea.receiveShadow = true;
    scene.add(this.sea);
    // Pier, cranes and container stacks around the harbour
    const concrete = new THREE.MeshStandardMaterial({ color: '#b9b2a8', roughness: 0.9 });
    const pier = new THREE.Mesh(new THREE.BoxGeometry(90, 2, 14), concrete);
    pier.position.set(0, -1.6, -30);
    pier.receiveShadow = true;
    scene.add(pier);
    const cols = ['#c0392b', '#2471a3', '#d68910', '#1e8449', '#7d3c98', '#ecf0f1', '#830017'];
    const box = new THREE.BoxGeometry(6, 2.5, 2.4);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.7 }));
      const stack = Math.floor(i / 3);
      m.position.set(-36 + stack * 7.5 + (i % 2) * 0.4, -0.6 + (i % 3) * 2.5, -31 + ((i * 7) % 3) * 0.3);
      m.castShadow = true;
      scene.add(m);
    }
    const yellow = new THREE.MeshStandardMaterial({ color: '#f1c40f', roughness: 0.6 });
    for (const x of [-22, 18]) {
      const crane = new THREE.Group();
      for (const dx of [-2, 2])
        for (const dz of [-2, 2]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 14, 0.5), yellow);
          leg.position.set(dx, 7, dz);
          crane.add(leg);
        }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 22), yellow);
      beam.position.set(0, 14.5, 6);
      crane.add(beam);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2, 2.6), new THREE.MeshStandardMaterial({ color: '#ecf0f1' }));
      cab.position.set(0, 12.5, 0);
      crane.add(cab);
      crane.position.set(x, -0.6, -33);
      crane.traverse((o) => (o.castShadow = true));
      scene.add(crane);
    }
    // Lighthouse on a rock
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(5, 0), new THREE.MeshStandardMaterial({ color: '#6d6a66', flatShading: true }));
    rock.position.set(34, -3, -12);
    scene.add(rock);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.8, 10, 12), new THREE.MeshStandardMaterial({ color: '#f4f1ec' }));
    tower.position.set(34, 5, -12);
    scene.add(tower);
    for (const y of [2.5, 6.5]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.62, 1.4, 12), new THREE.MeshStandardMaterial({ color: palette.brand[600] }));
      band.position.set(34, y, -12);
      scene.add(band);
    }
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.4, 12), new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffd36b', emissiveIntensity: 0.8 }));
    lamp.position.set(34, 10.7, -12);
    scene.add(lamp);
    // Buoys bobbing around the turntable
    this.buoys = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.3, 8), new THREE.MeshStandardMaterial({ color: i % 2 ? '#e5333f' : '#22b573' }));
      b.position.set(Math.cos(a) * (this.R0 + 7), -2, Math.sin(a) * (this.R0 + 7));
      b.userData.phase = i;
      scene.add(b);
      this.buoys.push(b);
    }

    this.dress();

    // The turntable: a texture painted once across the whole deck, cut into rings
    const deck = deckTexture(this.R0, this.rings.length);
    const deckMat = new THREE.MeshStandardMaterial({ map: deck, roughness: 0.55, metalness: 0.35 });
    const kerb = kerbTexture().clone();
    kerb.wrapS = kerb.wrapT = THREE.RepeatWrapping;
    kerb.needsUpdate = true;
    const wallMat = (r) => {
      const t = kerb.clone();
      t.repeat.set(1, Math.round(r * 3));
      t.rotation = Math.PI / 2;
      t.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
    };
    const steel = new THREE.MeshStandardMaterial({ color: '#4a4f57', roughness: 0.5, metalness: 0.6 });
    const planar = (geo) => {
      const p = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * this.R0) + 0.5, p.getY(i) / (2 * this.R0) + 0.5);
      return geo;
    };
    const makeBand = (outer, inner) => {
      const g = new THREE.Group();
      const top = new THREE.Mesh(planar(inner > 0 ? new THREE.RingGeometry(inner, outer, 96, 1) : new THREE.CircleGeometry(outer, 96)), deckMat);
      top.rotation.x = -Math.PI / 2;
      top.receiveShadow = true;
      g.add(top);
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(outer, outer, 0.7, 96, 1, true), wallMat(outer));
      wall.position.y = -0.35;
      g.add(wall);
      const under = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.01, inner), outer, 64, 1), steel);
      under.rotation.x = Math.PI / 2;
      under.position.y = -0.7;
      g.add(under);
      const warn = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.01, inner), outer, 96, 1), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0, depthWrite: false }));
      warn.rotation.x = -Math.PI / 2;
      warn.position.y = 0.02;
      g.add(warn);
      g.userData.warn = warn;
      return g;
    };
    for (const ring of this.rings) {
      ring.mesh = makeBand(ring.outer, ring.inner);
      this.turntable.add(ring.mesh);
    }
    this.core = makeBand(CORE, 0);
    this.turntable.add(this.core);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3, 4, 16), steel);
    pillar.position.y = -2.7;
    scene.add(pillar);
    // Gull sprite pool for ghosts
    this.gullGeo = buildGullGeometry();
  }

  // ------------------------------------------------------------------ input and views

  view(p) {
    const c = this.cars.find((x) => x.p === p);
    if (c && !c.alive && c.ghost) return { screen: 'mg', controls: 'joystick-jump', name: 'Turntable Tumble', btn: 'DROP', cool: DROP_CD, rev: 'ghost', text: 'You’re a gull now! Drop tyres on them' };
    return { screen: 'mg', controls: 'joystick-jump', name: 'Turntable Tumble', btn: 'BOOST', cool: this.T.boostCd, rev: 'car', text: c && !c.alive ? 'Splash!' : 'Shove them off the turntable!' };
  }

  input(p, msg) {
    const c = this.cars.find((x) => x.p === p);
    if (!c) return;
    if (msg.t === 'joy') {
      c.input.x = Math.max(-1, Math.min(1, Number(msg.x) || 0));
      c.input.y = Math.max(-1, Math.min(1, Number(msg.y) || 0));
    } else if (msg.t === 'btn' && msg.down) {
      c.boostQ = true;
    }
  }

  // ------------------------------------------------------------------ simulation

  onCountdown() {
    this.placeCamera(1);
  }

  play() {
    const { engine } = this.ctx;
    this.running = true;
    return new Promise((resolve) => {
      this.offPlay = engine.onUpdate((dt) => {
        // fixed substeps keep the shoving consistent at any frame rate
        const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
        for (let s = 0; s < steps; s++) this.step(dt / steps);
        this.hud();
        const alive = this.cars.filter((c) => c.alive);
        const over = alive.length <= (this.cars.length > 1 ? 1 : 0) || this.time >= TIME_LIMIT;
        if (over) {
          this.running = false;
          this.offPlay();
          resolve(this.finish());
        }
      });
    });
  }

  step(dt) {
    const T = this.T;
    const { sfx } = this.ctx;
    this.time += dt;
    // Spin up; after the last ring the core itself starts to shrink
    this.spin = T.spin0 + T.spinGrow * this.time + (this.suddenDeath ? 0.5 : 0);
    this.angle += this.spin * dt;
    this.turntable.rotation.y = this.angle;
    if (this.time >= this.nextDrop - WARN && this.dropIdx < this.rings.length) {
      const ring = this.rings[this.dropIdx];
      if (ring.state === 'up') {
        ring.state = 'warn';
        sfx.whistle();
      }
      if (this.time >= this.nextDrop) {
        ring.state = 'falling';
        ring.t = 0;
        this.radius = ring.inner;
        this.dropIdx++;
        this.nextDrop += T.dropEvery;
        sfx.crash();
        this.shake.kick(0.5);
      }
    }
    if (this.dropIdx >= this.rings.length && this.time > this.nextDrop) {
      if (!this.suddenDeath) {
        this.suddenDeath = true;
        this.ctx.hud.countdown?.('SUDDEN DEATH!');
        setTimeout(() => this.ctx.hud.countdown?.(''), 1200);
      }
      this.radius = Math.max(1.2, this.radius - dt * 0.18);
      if (this.core) this.core.scale.setScalar(this.radius / CORE);
    }

    const w = this.spin;
    for (const c of this.cars) {
      if (!c.alive) {
        if (c.ghost) this.stepGhost(c, dt);
        continue;
      }
      if (c.falling) {
        c.vy -= GRAVITY * dt;
        c.y += c.vy * dt;
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        if (c.y < -2.6) this.eliminate(c);
        continue;
      }
      c.cd = Math.max(0, c.cd - dt);
      c.boostT = Math.max(0, c.boostT - dt);
      const ix = c.input.x;
      const iz = -c.input.y;
      const mag = Math.hypot(ix, iz);
      c.vx += ix * T.accel * dt;
      c.vz += iz * T.accel * dt;
      // The deck drags you round with it; spin also flings you outwards.
      const sx = w * c.z;
      const sz = -w * c.x;
      const k = Math.min(1, (c.boostT > 0 ? T.grip * 0.25 : T.grip) * dt);
      c.vx += (sx - c.vx) * k;
      c.vz += (sz - c.vz) * k;
      const r = Math.hypot(c.x, c.z) || 1e-6;
      const fling = w * w * r * 0.4;
      c.vx += (c.x / r) * fling * dt;
      c.vz += (c.z / r) * fling * dt;
      if (c.boostQ) {
        c.boostQ = false;
        if (c.cd <= 0) {
          const dx = mag > 0.2 ? ix / mag : Math.sin(c.heading);
          const dz = mag > 0.2 ? iz / mag : Math.cos(c.heading);
          c.vx += dx * T.boost;
          c.vz += dz * T.boost;
          c.heading = Math.atan2(dx, dz);
          c.cd = T.boostCd;
          c.boostT = BOOST_T;
          c.boosts++;
          sfx.boost();
          if (this.fx) this.fx.emit({ pos: { x: c.x - dx, y: 0.4, z: c.z - dz }, vel: { x: -dx * 4, y: 0.5, z: -dz * 4 }, spread: 0.8, color: '#fff3c4', size: 0.6, grow: 2, life: 0.4, count: 8, additive: true });
        }
      }
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      // face where you're going, relative to the deck
      const rvx = c.vx - sx;
      const rvz = c.vz - sz;
      if (Math.hypot(rvx, rvz) > 0.8) {
        const target = Math.atan2(rvx, rvz);
        let d = target - c.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        c.heading += d * Math.min(1, dt * 10);
      }
      c.heading += w * dt; // ride round with the deck
      c.moving = Math.min(1, Math.hypot(rvx, rvz) / 7);
      // Over the edge?
      if (Math.hypot(c.x, c.z) > this.radius + 0.15) {
        c.falling = true;
        c.vy = 1.5;
        const recent = c.lastHit && this.time - c.lastHit.t < 1.6 ? c.lastHit.by : null;
        if (recent) {
          recent.knockouts++;
          this.stats.pushFalls++;
          this.ctx.float(new THREE.Vector3(c.x, 0.5, c.z), `${esc2(recent.p.name)} shoved ${esc2(c.p.name)}!`, recent.p.color);
        } else {
          const ringJustWent = this.rings.some((rg) => rg.state === 'falling' && rg.t < 0.6 && Math.hypot(c.x, c.z) > rg.inner - 0.2);
          if (ringJustWent) this.stats.ringFalls++;
          else this.stats.edgeFalls++;
        }
        c.mesh.userData.sad?.(2);
      }
    }
    this.collide();
    this.stepTyres(dt);
    for (const ring of this.rings) if (ring.state === 'falling') ring.t += dt;
  }

  collide() {
    const T = this.T;
    const live = this.cars.filter((c) => c.alive && !c.falling);
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0 || d >= CAR_R * 2) continue;
        const nx = dx / d;
        const nz = dz / d;
        const push = (CAR_R * 2 - d) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (rel <= 0) continue;
        // A boosting car is "heavier": it keeps going and sends the other flying.
        const ma = a.boostT > 0 ? T.ramMul : 1;
        const mb = b.boostT > 0 ? T.ramMul : 1;
        const jImp = ((1 + T.restitution) * rel) / (1 / ma + 1 / mb) + 1.2;
        a.vx -= (jImp / ma) * nx;
        a.vz -= (jImp / ma) * nz;
        b.vx += (jImp / mb) * nx;
        b.vz += (jImp / mb) * nz;
        // Whoever ends up in the sea gets credited to the other car.
        a.lastHit = { by: b, t: this.time };
        b.lastHit = { by: a, t: this.time };
        this.stats.hits++;
        if (rel > 6 || ma > 1 || mb > 1) {
          if (ma > 1 || mb > 1) this.stats.rams++;
          this.ctx.sfx.clunk();
          this.shake.kick(Math.min(0.45, rel * 0.04));
          if (this.fx) this.fx.emit({ pos: { x: a.x + nx * CAR_R, y: 0.6, z: a.z + nz * CAR_R }, vel: { x: 0, y: 2, z: 0 }, spread: 3, color: palette.gold[300], size: 0.35, grow: 0.5, life: 0.35, count: 10, additive: true });
        }
      }
    }
  }

  stepGhost(c, dt) {
    const g = c.ghost;
    g.cd = Math.max(0, g.cd - dt);
    g.x += c.input.x * 9 * dt;
    g.z += -c.input.y * 9 * dt;
    const r = Math.hypot(g.x, g.z);
    const lim = this.R0 + 1;
    if (r > lim) {
      g.x *= lim / r;
      g.z *= lim / r;
    }
    if (c.boostQ) {
      c.boostQ = false;
      if (g.cd <= 0 && this.running) {
        g.cd = DROP_CD;
        this.stats.drops++;
        this.tyres.push({ x: g.x, z: g.z, t: 0, by: c, mesh: this.makeTyre(c), landed: false });
        this.ctx.sfx.whoosh();
      }
    }
  }

  makeTyre(c) {
    if (this.ctx.sim) return null;
    const g = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.28, 10, 20), new THREE.MeshStandardMaterial({ color: '#1b1a1d', roughness: 0.8 }));
    tyre.rotation.x = Math.PI / 2;
    tyre.castShadow = true;
    g.add(tyre);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 24), new THREE.MeshStandardMaterial({ color: c.p.color }));
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 0.26;
    g.add(stripe);
    const marker = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.7, 32), new THREE.MeshBasicMaterial({ color: c.p.color, transparent: true, opacity: 0.8, depthWrite: false }));
    marker.rotation.x = -Math.PI / 2;
    this.scene.add(g, marker);
    g.userData.marker = marker;
    return g;
  }

  stepTyres(dt) {
    const T = this.T;
    for (const ty of this.tyres) {
      ty.t += dt;
      if (!ty.landed && ty.t >= TYRE_FALL) {
        ty.landed = true;
        const onDeck = Math.hypot(ty.x, ty.z) < this.radius;
        if (onDeck) {
          this.ctx.sfx.clunk();
          this.shake.kick(0.25);
          for (const c of this.cars) {
            if (!c.alive || c.falling) continue;
            const dx = c.x - ty.x;
            const dz = c.z - ty.z;
            const d = Math.hypot(dx, dz);
            if (d < 2) {
              const f = T.tyreKick * (1 - d / 2.6);
              c.vx += (dx / (d || 1)) * f;
              c.vz += (dz / (d || 1)) * f;
              c.lastHit = { by: ty.by, t: this.time };
              this.stats.tyreHits++;
            }
          }
          if (this.fx) this.fx.emit({ pos: { x: ty.x, y: 0.3, z: ty.z }, vel: { x: 0, y: 1.5, z: 0 }, spread: 3, color: '#cfc6bb', size: 0.8, grow: 2, life: 0.6, count: 10 });
        } else if (this.fx) {
          this.fx.emit({ pos: { x: ty.x, y: -2.3, z: ty.z }, vel: { x: 0, y: 5, z: 0 }, spread: 2, color: '#d8f1ff', size: 0.6, grow: 1.5, life: 0.8, gravity: 10, count: 14 });
        }
      }
      if (ty.mesh) {
        const fallK = Math.min(1, ty.t / TYRE_FALL);
        const y = ty.landed ? Math.max(-3, 0.3 + 2.2 * (ty.t - TYRE_FALL) - 9 * (ty.t - TYRE_FALL) ** 2) : 12 * (1 - fallK * fallK) + 0.3;
        ty.mesh.position.set(ty.x, y, ty.z);
        ty.mesh.rotation.z = ty.t * 6;
        const m = ty.mesh.userData.marker;
        m.position.set(ty.x, 0.05, ty.z);
        m.material.opacity = ty.landed ? 0 : 0.4 + 0.4 * Math.sin(ty.t * 20);
      }
    }
    for (const ty of this.tyres.filter((x) => x.t > TYRE_FALL + 0.7)) {
      if (ty.mesh) {
        this.scene.remove(ty.mesh, ty.mesh.userData.marker);
      }
    }
    this.tyres = this.tyres.filter((x) => x.t <= TYRE_FALL + 0.7);
  }

  eliminate(c) {
    const { sfx } = this.ctx;
    c.alive = false;
    c.falling = false;
    c.outAt = this.time;
    sfx.splash();
    if (this.fx) this.fx.emit({ pos: { x: c.x, y: -2.3, z: c.z }, vel: { x: 0, y: 7, z: 0 }, spread: 3, color: '#e3f6ff', size: 0.8, grow: 1.6, life: 1, gravity: 12, count: 26 });
    c.mesh.visible = false;
    // Become a gull with a tyre to drop, if there's still someone to drop it on
    const left = this.cars.filter((x) => x.alive).length;
    if (left > 1) {
      c.ghost = { x: c.x * 0.6, z: c.z * 0.6, cd: 1.2, mesh: null };
      if (!this.ctx.sim) {
        const gull = new THREE.Mesh(this.gullGeo, new THREE.MeshStandardMaterial({ color: '#f4f1ec', flatShading: true, side: THREE.DoubleSide }));
        gull.scale.setScalar(1.2);
        const tag = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: c.p.color }));
        tag.position.set(0, 0.25, 0.3);
        gull.add(tag);
        this.scene.add(gull);
        c.ghost.mesh = gull;
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20), new THREE.MeshBasicMaterial({ color: c.p.color, transparent: true, opacity: 0.45, depthWrite: false }));
        shadow.rotation.x = -Math.PI / 2;
        this.scene.add(shadow);
        c.ghost.shadow = shadow;
      }
    }
    this.ctx.setView(c.p, this.view(c.p));
    this.ctx.hud.countdown?.(left <= 1 ? '' : 'SPLASH!');
    setTimeout(() => this.ctx.hud.countdown?.(''), 700);
  }

  finish() {
    const r0 = (c) => Math.hypot(c.x, c.z);
    const results = rankBy(
      this.cars.map((c) => ({
        id: c.p.id,
        value: c.alive ? 1000 - r0(c) * 0.01 : c.outAt,
        label: c.alive ? (c.knockouts ? `Last on the deck · ${c.knockouts} shoved off` : 'Last on the deck') : `Splashed at ${c.outAt.toFixed(1)}s${c.knockouts ? ` · ${c.knockouts} shoved off` : ''}`,
      })),
      true,
    );
    for (const res of results) {
      const c = this.cars.find((x) => x.p.id === res.id);
      if (res.place === 0 && c.alive) {
        c.mesh.userData.cheer?.(6);
        this.confetti.burst({ x: c.x, y: 2, z: c.z }, [c.p.color, palette.gold[400], palette.ivory]);
        this.ctx.sfx.fanfare();
      }
    }
    for (const c of this.cars) if (c.ghost?.mesh) c.ghost.mesh.visible = c.ghost.shadow.visible = false;
    return results;
  }

  hud() {
    const drop = this.dropIdx < this.rings.length ? Math.max(0, this.nextDrop - this.time) : null;
    const note = this.suddenDeath ? 'SUDDEN DEATH: the deck is shrinking!' : drop != null && drop < WARN + 0.05 ? 'RING DROPPING!' : drop != null ? `Next ring drops in ${Math.ceil(drop)}` : '';
    this.ctx.hud.mg(`
      <div class="mg-timer">${Math.ceil(Math.max(0, TIME_LIMIT - this.time))}</div>
      ${chipsHud(this.ctx.players, (p) => {
        const c = this.cars.find((x) => x.p === p);
        return c.alive ? (c.knockouts ? `✦${c.knockouts}` : 'ON') : 'GULL';
      }, (p) => (this.cars.find((x) => x.p === p).alive ? '' : 'out'))}
      ${note ? `<div class="mg-note">${note}</div>` : ''}`);
  }

  // ------------------------------------------------------------------ presentation

  placeMesh(c, t) {
    const m = c.mesh;
    m.position.set(c.x, c.y, c.z);
    m.rotation.y = c.heading;
    if (c.falling) {
      m.rotation.x += 0.08;
      m.rotation.z += 0.05;
    }
    if (m.userData.state) m.userData.state.moving = c.alive && !c.falling ? c.moving || 0 : 0;
  }

  /**
   * The harbour: a grandstand and fans along the pier's edge, flags; islets with trees and
   * sailing boats out on the water, all clear of the buoys.
   */
  dress() {
    const A = new Arena(this.scene, { seed: 23 });
    const SEA = -2.4;
    const PIER = -0.6; // top of the pier
    A.stand(-6, -23.6, 0, 1, 16, { y: PIER });
    for (const [x, n] of [[-30, 8], [11, 7], [27, 9]]) A.people(x, -24.2, { n, spread: 2.2, fx: 0, fz: 1, flags: 0.45, y: PIER });
    for (const x of [-40, -19, 4, 20, 38]) A.flag(x, -23.6, { y: PIER, h: 4.2, color: x > 0 ? '#f0c34a' : null });
    // Islets sit above the swell (it heaves ±0.45) and keep still; buoys ring the deck at ~17 m.
    for (const [x, z, r, trees] of [[-25, -15, 3.4, 2], [-21.5, -4.5, 2.4, 1], [21, -16.5, 2.4, 1], [-33, 8, 4, 3], [27, 6, 3, 2]]) A.islet(x, SEA + 0.45, z, { r, trees, top: '#86cf5a', side: '#c98153', bob: 0 });
    for (const [x, z, sail] of [[8.5, -20.5, true], [-16.5, -20, true], [-19.5, 5.5, false], [21, 15, true], [-29, -25, false]]) A.boat(x, z, { y: SEA, sail });
    A.lifted(SEA, () => {
      for (const [x, z, s] of [[-30, -6, 1.5], [-31.4, -4.6, 0.9], [27.5, -3.5, 1.3], [-8, -21.5, 0.8], [16, 9.5, 0.9]]) A.rock(x, z, { s, color: '#8d8579', sink: 0.1 });
    });
    A.done();
  }

  placeCamera(k, dt = 0) {
    const r = this.radius;
    this.cam.d += (r - this.cam.d) * k;
    const o = this.shake.offset(dt);
    const d = this.cam.d;
    this.camera.position.set(o.x, 7 + d * 1.2 + o.y, 9 + d * 1.4 + o.z);
    this.camera.lookAt(0, -0.8, -1.6);
  }

  animate(dt, t) {
    for (const c of this.cars) {
      this.placeMesh(c, t);
      c.mesh.userData.tick?.(dt, t);
      if (c.ghost?.mesh) {
        const g = c.ghost;
        g.mesh.position.set(g.x, 7 + Math.sin(t * 3 + g.x) * 0.3, g.z);
        g.mesh.rotation.y = Math.atan2(c.input.x, -c.input.y || 0.001);
        g.mesh.rotation.z = Math.sin(t * 10) * 0.15;
        g.shadow.position.set(g.x, 0.04, g.z);
        g.shadow.material.opacity = g.cd > 0 ? 0.2 : 0.5;
      }
    }
    for (const ring of this.rings) {
      if (!ring.mesh) continue;
      const warn = ring.mesh.userData.warn;
      if (ring.state === 'warn') warn.material.opacity = 0.25 + 0.25 * Math.sin(t * 18);
      else warn.material.opacity = 0;
      if (ring.state === 'falling') {
        ring.mesh.position.y = -ring.t * ring.t * 9;
        ring.mesh.rotation.x = Math.sin(ring.t * 2) * 0.05 * ring.t;
        if (ring.mesh.position.y < -6) ring.mesh.visible = false;
      } else if (ring.state === 'warn') {
        ring.mesh.position.y = Math.sin(t * 40) * 0.03;
      }
    }
    if (this.sea) {
      const pos = this.sea.geometry.attributes.position;
      const base = this.seaBase;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const z = base[i * 3 + 2];
        pos.array[i * 3 + 1] = Math.sin(x * 0.18 + t * 1.3) * 0.25 + Math.cos(z * 0.22 + t * 0.9) * 0.2;
      }
      pos.needsUpdate = true;
      this.sea.geometry.computeVertexNormals();
      for (const b of this.buoys) {
        b.position.y = -1.7 + Math.sin(t * 1.6 + b.userData.phase) * 0.2;
        b.rotation.z = Math.sin(t * 1.2 + b.userData.phase) * 0.15;
      }
    }
    this.placeCamera(Math.min(1, dt * 1.5), dt);
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  // ------------------------------------------------------------------ fun lab

  labState() {
    return {
      scores: Object.fromEntries(this.cars.map((c) => [c.p.id, c.alive ? this.time + 1 : c.outAt])),
      out: [], // gulls keep playing
    };
  }

  labExtra() {
    return { ...this.stats, rings: this.dropIdx, sudden: this.suddenDeath };
  }

  dispose() {
    this.offAnim?.();
    this.offPlay?.();
  }
}

const esc2 = (s) => String(s).replace(/[&<>"']/g, '');

/** The deck, painted once: steel sectors, ring seams, rotation chevrons and a roundel. */
function deckTexture(R0, rings) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const k = S / (2 * R0);
  const cx = S / 2;
  g.fillStyle = '#5d636b';
  g.fillRect(0, 0, S, S);
  // alternating sectors so the spin reads at a glance
  for (let i = 0; i < 16; i++) {
    g.beginPath();
    g.moveTo(cx, cx);
    g.arc(cx, cx, S / 2, (i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2);
    g.closePath();
    g.fillStyle = i % 2 ? '#6b727b' : '#555b63';
    g.fill();
  }
  // diamond tread plate
  g.fillStyle = 'rgba(255,255,255,0.07)';
  for (let y = 0; y < S; y += 14)
    for (let x = (y / 14) % 2 ? 7 : 0; x < S; x += 14) {
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI / 4);
      g.fillRect(-3, -1, 6, 2);
      g.restore();
    }
  // seams between rings, with hazard paint just inside each seam
  for (let i = 0; i <= rings; i++) {
    const r = Math.max(CORE, R0 - i * RING_W) * k;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(cx, cx, r - 2, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = i === 0 ? palette.flag.yellow : 'rgba(255, 194, 26, 0.35)';
    g.lineWidth = 3;
    g.setLineDash(i === 0 ? [18, 12] : [6, 10]);
    g.beginPath();
    g.arc(cx, cx, r - 9, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
  // chevrons pointing the way the deck turns
  g.fillStyle = 'rgba(255, 194, 26, 0.75)';
  for (let ring = 0; ring < rings; ring += 2) {
    const r = (R0 - ring * RING_W - RING_W / 2) * k;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + ring;
      g.save();
      g.translate(cx + Math.cos(a) * r, cx + Math.sin(a) * r);
      g.rotate(a);
      g.beginPath();
      g.moveTo(-10, -12);
      g.lineTo(4, 0);
      g.lineTo(-10, 12);
      g.lineTo(-4, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
  }
  // roundel in the middle
  g.fillStyle = palette.brand[600];
  g.beginPath();
  g.arc(cx, cx, CORE * k * 0.85, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = palette.gold[400];
  g.lineWidth = 8;
  g.stroke();
  g.fillStyle = palette.ivory;
  g.font = `italic 800 ${Math.round(CORE * k * 0.38)}px Saira, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RALLY', cx, cx - CORE * k * 0.2);
  g.fillText('PARTY', cx, cx + CORE * k * 0.22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A folded-paper gull: body plus two wings. */
function buildGullGeometry() {
  const v = new Float32Array([
    // body
    0, 0, 0.7, -0.12, 0, -0.5, 0.12, 0, -0.5,
    0, 0, 0.7, 0, 0.15, -0.3, -0.12, 0, -0.5,
    0, 0, 0.7, 0.12, 0, -0.5, 0, 0.15, -0.3,
    // wings
    0, 0.05, 0.25, -1.2, 0.3, -0.05, 0, 0.05, -0.2,
    0, 0.05, 0.25, 0, 0.05, -0.2, 1.2, 0.3, -0.05,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Bot: hunt the nearest rival, ram when lined up, and keep away from the edge. */
function bot(game, p, skill, rng) {
  let think = 0;
  let aim = { x: 0, y: 0 };
  let wantBoost = false;
  const lag = 0.32 - skill * 0.2;
  return {
    step(dt, t, view, send) {
      const c = game.cars.find((x) => x.p === p);
      think -= dt;
      if (think > 0) return;
      think = lag * (0.7 + rng() * 0.6);
      if (!c.alive) {
        if (!c.ghost) return;
        // Gull: hover over the biggest crowd and drop a tyre on it
        const live = game.cars.filter((x) => x.alive && !x.falling);
        if (!live.length) return;
        const tgt = live.reduce((best, x) => (Math.hypot(x.x, x.z) > Math.hypot(best.x, best.z) ? x : best), live[0]);
        const dx = tgt.x + tgt.vx * TYRE_FALL - c.ghost.x;
        const dz = tgt.z + tgt.vz * TYRE_FALL - c.ghost.z;
        const d = Math.hypot(dx, dz);
        const s = Math.min(1, d / 2);
        send({ t: 'joy', x: (dx / (d || 1)) * s, y: (-dz / (d || 1)) * s });
        if (d < 1.2 + (1 - skill) * 1.5 && c.ghost.cd <= 0 && rng() < 0.6) send({ t: 'btn', b: 'a', down: true });
        return;
      }
      if (c.falling) return;
      const r = Math.hypot(c.x, c.z);
      const R = game.radius;
      const others = game.cars.filter((x) => x !== c && x.alive && !x.falling);
      let tx = 0;
      let tz = 0;
      // Danger: near the edge, or the ring under us is about to go
      const ring = game.rings[game.dropIdx];
      const doomed = ring && ring.state === 'warn' && r > ring.inner - 0.6;
      const edge = r > R - 1.8 - skill * 0.8 || doomed;
      if (others.length) {
        const tgt = others.reduce((best, x) => (Math.hypot(x.x - c.x, x.z - c.z) < Math.hypot(best.x - c.x, best.z - c.z) ? x : best), others[0]);
        // aim to hit them on the side that pushes them outward
        const tr = Math.hypot(tgt.x, tgt.z) || 1;
        const ax = tgt.x - (tgt.x / tr) * 0.9 * skill;
        const az = tgt.z - (tgt.z / tr) * 0.9 * skill;
        tx = ax - c.x;
        tz = az - c.z;
        const d = Math.hypot(tx, tz);
        tx /= d || 1;
        tz /= d || 1;
        const dist = Math.hypot(tgt.x - c.x, tgt.z - c.z);
        wantBoost = dist < 3.6 && dist > 1.4 && c.cd <= 0 && rng() < 0.25 + skill * 0.55 && tr > R * (0.75 - skill * 0.35) && !edge;
        // dodge an incoming ram
        if (tgt.boostT > 0 && dist < 3 && rng() < skill * 0.7) {
          [tx, tz] = [-tz, tx];
        }
      }
      if (edge) {
        tx = -c.x / (r || 1) + tx * 0.25;
        tz = -c.z / (r || 1) + tz * 0.25;
      }
      // counter the spin's fling a little
      tx += (-c.x / (r || 1)) * game.spin * 0.4;
      tz += (-c.z / (r || 1)) * game.spin * 0.4;
      // sloppy steering for weaker drivers
      const noise = (1 - skill) * 0.7;
      tx += (rng() - 0.5) * noise;
      tz += (rng() - 0.5) * noise;
      const m = Math.hypot(tx, tz) || 1;
      aim = { x: tx / m, y: -tz / m };
      send({ t: 'joy', x: +aim.x.toFixed(2), y: +aim.y.toFixed(2) });
      if (wantBoost) send({ t: 'btn', b: 'a', down: true });
    },
  };
}

export default {
  id: 'turntable-tumble',
  name: 'Turntable Tumble',
  ownStart: false,
  howTo:
    'Everyone’s on the harbour’s spinning car-ferry turntable. Shove the others into the sea: steer with the joystick and BOOST to ram. The deck spins faster and drops its outer rings one by one. Fall in and you become a gull that drops tyres on whoever is left. Last car on the deck wins!',
  controlsText: 'Joystick to drive · BOOST to ram',
  create: (ctx) => new TurntableTumble(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const sum = (k) => ok.reduce((a, r) => a + (r.extra[k] || 0), 0);
    const falls = sum('pushFalls') + sum('ringFalls') + sum('edgeFalls');
    return [
      // most splashes should come from a shove, not from drifting off alone
      { name: 'shoved off', value: falls ? sum('pushFalls') / falls : null, lo: 0.5, hi: 1, softLo: 0.2, weight: 1.5 },
      // gulls matter but don't decide everything
      { name: 'tyre hits/game', value: ok.length ? sum('tyreHits') / ok.length : null, lo: 0.5, hi: 6, softLo: 0, softHi: 12, weight: 0.5 },
      { name: 'sudden death', value: ok.length ? ok.filter((r) => r.extra.sudden).length / ok.length : null, lo: 0, hi: 0.3, softHi: 0.7, weight: 0.5 },
    ];
  },
  labGoals: { tension: false, duration: [20, 55] },
};
