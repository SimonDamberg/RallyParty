import * as THREE from 'three';
import { makeScene, rankBy, makeParticles, makeConfetti, makeShake, textSign } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { checkerTexture } from '../world/textures.js';
import { Flora } from '../world/worlds/flora.js';
import { sceneryTime } from '../world/scenery/textures.js';
import { HillCar, makeTerrain, VEHICLE_PHYS, wrap } from './hillPhysics.js';
import { Arena } from './arena.js';
import * as P from '../world/clay/props.js';

// lab:tuning:start
const TUNING = {
  length: 300,
  steep: 1,
  kick: 1,
  power: 72,
  airTorque: 7.5,
};
// lab:tuning:end
const RANGES = { length: [240, 340], steep: [0.7, 1.3], kick: [0.7, 1.4], power: [55, 90], airTorque: [5, 11] };

const LANE = 2.6;
const TIME_LIMIT = 50;
const FINISH_GRACE = 10;
const CRASH_TIME = 1.3;

/**
 * Side-on hill climb, everyone in their own lane on the same hill. Hold GAS to climb; in the
 * air GAS tips the nose up and BRAKE tips it down. Land on your roof and you restart a bit
 * further back; fall short of a jump and you're in the mud. First to the summit wins.
 */
class HillClimb {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const { scene, camera, lights } = makeScene({ shadowSize: 34 });
    this.scene = scene;
    this.camera = camera;
    camera.fov = 40;
    camera.far = 900;
    camera.updateProjectionMatrix();
    this.lights = lights;
    lights.sun.position.set(-20, 40, 30);
    const n = ctx.players.length;
    this.terrain = makeTerrain(Math.random, { length: this.T.length, steep: this.T.steep, kick: this.T.kick });
    this.zBack = -(n - 1) * LANE - 3.2;
    this.zFront = 1.6;
    if (!ctx.sim) this.buildWorld();
    this.racers = ctx.players.map((p, i) => {
      const type = VEHICLE_PHYS[p.car.type] ? p.car.type : 'f1';
      const car = new HillCar(type, this.terrain, 4, { power: this.T.power, airTorque: this.T.airTorque });
      const pivot = new THREE.Group();
      const mesh = createCar(p, { label: true, labelScale: 1.3 });
      mesh.rotation.y = Math.PI / 2; // nose along +x
      const inner = new THREE.Group();
      inner.position.set(-car.spec.com[0], -car.spec.com[1], 0);
      inner.add(mesh);
      pivot.add(inner);
      pivot.position.z = -i * LANE;
      scene.add(pivot);
      // keep the name tag upright above the car
      const label = mesh.userData.label;
      if (label) {
        mesh.remove(label);
        scene.add(label);
      }
      return { p, type, car, pivot, mesh, label, z: -i * LANE, gas: 0, brake: 0, crashT: 0, finish: null, crashes: 0, pits: 0, stuckT: 0, air: 0, spinAcc: 0, lastA: car.a, fade: 0 };
    });
    this.fx = makeParticles(scene, { max: 260 });
    this.confetti = makeConfetti(scene);
    this.shake = makeShake();
    this.time = 0;
    this.deadline = TIME_LIMIT;
    this.cam = { x: 8, y: 4, d: 18 };
    this.placeCamera(1);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
    this.sync();
  }

  buildWorld() {
    const { scene, terrain } = this;
    const ter = terrain;
    const step = 0.5;
    const xs = [];
    for (let x = -30; x <= ter.length + 50; x += step) xs.push(x);
    const hOf = (x) => (x < 0 ? ter.height(0) : x > ter.length + 40 ? ter.height(ter.length + 40) : ter.height(x));
    const minH = Math.min(...xs.map(hOf));
    const base = minH - 14;
    // Top: grass with a dirt rut down every lane (vertex colours, flat shaded: low poly)
    const lanes = this.ctx.players.length;
    const zs = [this.zFront];
    for (let i = 0; i < lanes; i++) {
      const zc = -i * LANE;
      zs.push(zc + 0.85, zc + 0.55, zc - 0.55, zc - 0.85);
    }
    // the hillside carries on behind the lanes, for the fans and the trees to stand on
    zs.push(this.zBack, this.zBack - 1.2, this.zBack - 6, this.zBack - 16);
    zs.sort((a, b) => b - a);
    const pos = [];
    const col = [];
    const c = new THREE.Color();
    const grassA = new THREE.Color('#6fae47');
    const grassB = new THREE.Color('#5d9c3e');
    const rut = new THREE.Color('#8a6a45');
    const rutD = new THREE.Color('#77583a');
    const inRut = (z) => {
      for (let i = 0; i < lanes; i++) if (Math.abs(z - -i * LANE) < 0.56) return true;
      return false;
    };
    const mud = new THREE.Color('#4e3826');
    const isPit = (x) => ter.pits.some((p) => x > p.x0 - 0.3 && x < p.x1 + 0.3);
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i];
      const x1 = xs[i + 1];
      for (let j = 0; j < zs.length - 1; j++) {
        const za = zs[j];
        const zb = zs[j + 1];
        const zm = (za + zb) / 2;
        const quad = [
          [x0, hOf(x0), za],
          [x1, hOf(x1), za],
          [x1, hOf(x1), zb],
          [x0, hOf(x0), za],
          [x1, hOf(x1), zb],
          [x0, hOf(x0), zb],
        ];
        const pit = isPit((x0 + x1) / 2);
        const k = (i * 7 + j * 3) % 5;
        if (pit) c.copy(mud).multiplyScalar(0.9 + (k % 2) * 0.12);
        else if (inRut(zm)) c.copy(k % 2 ? rut : rutD);
        else c.copy(k % 3 ? grassA : grassB);
        for (const v of quad) {
          pos.push(...v);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    // Front cut: layered earth, like a slice of cake
    const strata = ['#7a5a3a', '#6a4c31', '#8c6a46', '#5b4330', '#735438'].map((h) => new THREE.Color(h));
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i];
      const x1 = xs[i + 1];
      const h0 = hOf(x0);
      const h1 = hOf(x1);
      let top0 = h0;
      let top1 = h1;
      for (let s = 0; s < 5; s++) {
        const d = s === 0 ? 0.5 : 2.6;
        const b0 = s === 4 ? base : top0 - d;
        const b1 = s === 4 ? base : top1 - d;
        c.copy(strata[s]);
        for (const v of [
          [x0, top0, this.zFront],
          [x0, b0, this.zFront],
          [x1, b1, this.zFront],
          [x0, top0, this.zFront],
          [x1, b1, this.zFront],
          [x1, top1, this.zFront],
        ]) {
          pos.push(...v);
          col.push(c.r, c.g, c.b);
        }
        top0 = b0;
        top1 = b1;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const hill = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
    hill.receiveShadow = true;
    scene.add(hill);
    // Distant land below the slab so the horizon isn't empty
    const far = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1400), new THREE.MeshStandardMaterial({ color: '#7fae5a', roughness: 1 }));
    far.rotation.x = -Math.PI / 2;
    far.position.set(ter.length / 2, base - 1, -500);
    scene.add(far);
    this.dress(hOf, base);
    // Tufts along the edges
    const flora = new Flora({ grass: { base: '#3d7a2c', tip: '#a6cf5e' }, seed: 31 });
    for (let x = -10; x < ter.length + 30; x += 1.2) {
      const zf = this.zFront - 0.25 - Math.random() * 0.4;
      if (Math.random() < 0.6 && !isPit(x)) flora.tuft(x, hOf(x), zf, 0.9);
      if (Math.random() < 0.08 && !isPit(x)) flora.flowers(x, hOf(x), zf - 0.2, ['#f7f5ef', '#f3cf3a', '#e0453a'][Math.floor(Math.random() * 3)], 0.9);
      if (Math.random() < 0.5) flora.tuft(x, hOf(x), this.zBack - 0.6 - Math.random() * 1.5, 1.1);
    }
    flora.build(scene);
    // Start gate and summit arch
    const metal = new THREE.MeshStandardMaterial({ color: palette.carbon[700], metalness: 0.5, roughness: 0.4 });
    const arch = (x, text, check) => {
      const y = hOf(x);
      for (const z of [this.zFront + 0.2, this.zBack - 0.4]) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 0.3), metal);
        pole.position.set(x, y + 2.5, z);
        pole.castShadow = true;
        scene.add(pole);
      }
      const w = this.zFront - this.zBack + 0.6;
      const sign = textSign(text, { w: 6, h: 1.1, bg: check ? palette.brand[600] : palette.carbon[900], fg: palette.ivory });
      sign.position.set(x, y + 5.2, this.zFront + 0.4);
      scene.add(sign);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, w), check ? new THREE.MeshStandardMaterial({ map: checkerTexture(8) }) : metal);
      beam.position.set(x, y + 4.8, (this.zFront + this.zBack) / 2);
      scene.add(beam);
    };
    arch(7.5, 'START', false); // just ahead of the grid, so the front pole doesn't cover the cars
    arch(ter.length, 'SUMMIT', true);
    // Distance boards along the front edge
    for (let d = 50; d < ter.length; d += 50) {
      const b = textSign(`${d} m`, { w: 1.6, h: 0.7, bg: palette.ivory, fg: palette.carbon[900], font: 'italic 800 96px Saira, sans-serif', px: 256 });
      b.position.set(d, hOf(d) + 1.2, this.zFront + 0.3);
      scene.add(b);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 0.1), metal);
      post.position.set(d, hOf(d) + 0.5, this.zFront + 0.25);
      scene.add(post);
    }
    // Mud in every pit, with a warning board
    for (const p of ter.pits) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(p.x1 - p.x0 + 1, this.zFront - this.zBack), new THREE.MeshStandardMaterial({ color: '#3b2a1c', roughness: 0.25, metalness: 0.1 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((p.x0 + p.x1) / 2, p.floor + 0.35, (this.zFront + this.zBack) / 2);
      scene.add(m);
      const warn = textSign('JUMP!', { w: 1.6, h: 0.7, bg: palette.flag.yellow, fg: palette.carbon[900], font: 'italic 800 96px Saira, sans-serif', px: 256 });
      warn.position.set(p.x0 - 14, hOf(p.x0 - 14) + 1.3, this.zFront + 0.3);
      scene.add(warn);
    }
  }

  /**
   * The hillside behind the lanes, all the way up: fans in groups with flags, the clay maps'
   * trees, a cabin or two, hay bales and rocks; balloons over the valley, rolling hills and far mountains
   * beyond it.
   */
  dress(hOf, base) {
    const ter = this.terrain;
    const A = new Arena(this.scene, { seed: 31 });
    const back = this.zBack - 1.6;
    const R = A.R;
    const isPit = (x) => ter.pits.some((p) => x > p.x0 - 1.5 && x < p.x1 + 1.5);
    // fans every 24 m or so, just behind the last lane; flags among them
    for (let x = 4, k = 0; x < ter.length + 20; x += 20 + R() * 10, k++) {
      if (isPit(x)) continue;
      A.people(x, back - 1.2, { n: 7 + (k % 3), spread: 1.6, fx: 0, fz: 1, flags: 0.4, y: hOf(x) });
    }
    // trees, cabins, hay bales and rocks further up the bank
    for (let x = -24; x < ter.length + 44; x += 3.5 + R() * 5) {
      const z = back - 4 - R() * 9;
      const y = hOf(x);
      const roll = R();
      A.lifted(y, () => {
        if (roll < 0.62) A.tree(x, z, { kind: P.pick(R, ['pine', 'pine', 'round', 'birch', 'poplar']) });
        else if (roll < 0.8) A.bush(x, z);
        else if (roll < 0.9) A.rock(x, z);
        else A.haybale(x, z);
      });
    }
    for (const x of [ter.length * 0.3, ter.length * 0.72]) A.lifted(hOf(x), () => A.house(x, back - 7.5, 0, 1, { chimney: false }));
    A.lifted(hOf(ter.length + 6), () => A.tent(ter.length + 6, back - 3.5, 0, 1, { w: 4.4, d: 3.8 }));
    // the valley beyond: balloons, clouds and mountains
    for (let i = 0; i < 4; i++) A.balloon(20 + i * (ter.length / 3.2), hOf(i * 80) + 16 + R() * 8, back - 40 - R() * 30, { s: 1.4 });
    for (let i = 0; i < 10; i++) A.hill(-50 + i * ((ter.length + 100) / 9) + R() * 14, back - 55 - R() * 30, { r: 22 + R() * 14, h: 9 + R() * 8, y: base - 1 });
    for (let i = 0; i < 9; i++) A.mountain(-70 + i * ((ter.length + 160) / 8) + R() * 20, back - 175 - R() * 50, { r: 48 + R() * 22, h: 38 + R() * 24, y: base - 1, color: '#97a2c2' });
    A.clouds(10, { x0: -40, x1: ter.length + 60, z0: back - 90, z1: back - 50, y: [hOf(ter.length / 2) + 18, hOf(ter.length) + 30] });
    A.done();
  }

  view() {
    return { screen: 'mg', controls: 'pedals', name: 'Hill Climb' };
  }

  input(p, msg) {
    if (msg.t !== 'pedal') return;
    const r = this.racers.find((x) => x.p === p);
    if (!r) return;
    r.gas = msg.gas ? 1 : 0;
    r.brake = msg.brake ? 1 : 0;
  }

  /** Put the meshes where the physics says. */
  sync() {
    for (const r of this.racers) {
      r.pivot.position.set(r.car.x, r.car.y, r.z);
      r.pivot.rotation.z = r.car.a;
      if (r.label) r.label.position.set(r.car.x, r.car.y + 2.2, r.z);
    }
  }

  placeCamera(k, dt = 0) {
    const live = this.racers.map((r) => r.car.x);
    const lead = Math.max(...live);
    const tail = Math.max(Math.min(...live), lead - 30);
    const fx = (lead + tail) / 2 + 2.5;
    const spread = lead - tail;
    this.cam.x += (fx - this.cam.x) * k;
    const ter = this.terrain;
    const fy = (ter.height(Math.max(0, this.cam.x - 6)) + ter.height(this.cam.x) + ter.height(this.cam.x + 6)) / 3 + 1.2;
    this.cam.y += (fy - this.cam.y) * k;
    const d = 15 + this.ctx.players.length * 1.6 + spread * 0.42;
    this.cam.d += (d - this.cam.d) * k;
    const o = this.shake.offset(dt);
    const zMid = (this.zFront + this.zBack) / 2;
    this.camera.position.set(this.cam.x - 2 + o.x, this.cam.y + 3.5 + this.cam.d * 0.12 + o.y, zMid + this.cam.d + o.z);
    this.camera.lookAt(this.cam.x, this.cam.y + 0.6, zMid);
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    return new Promise((resolve) => {
      this.offPlay = engine.onUpdate((dt) => {
        this.time += dt;
        for (const r of this.racers) this.stepRacer(r, dt);
        const left = this.deadline - this.time;
        hud.mg(this.hudHtml(left));
        if (left <= 0 || this.racers.every((r) => r.finish != null)) {
          this.running = false;
          this.offPlay();
          for (const r of this.racers) {
            r.car.gas = r.car.brake = 0;
          }
          const results = rankBy(
            this.racers.map((r) => ({
              id: r.p.id,
              value: r.finish != null ? 10000 - r.finish : Math.round(Math.min(r.car.maxX, this.terrain.length) * 10) / 10,
              label: r.finish != null ? `Summit in ${r.finish.toFixed(2)}s` : `${Math.round(Math.max(0, r.car.maxX))} m up the hill`,
            })),
            true,
          );
          for (const res of results) {
            const r = this.racers.find((x) => x.p.id === res.id);
            if (res.place === 0) r.mesh.userData.cheer(5);
          }
          resolve(results);
        }
      });
    });
  }

  stepRacer(r, dt) {
    const { sfx, float } = this.ctx;
    const car = r.car;
    if (r.finish != null) {
      // roll onto the summit plateau and stop
      car.gas = 0;
      car.brake = 1;
      car.step(dt);
      return;
    }
    if (r.crashT > 0) {
      r.crashT -= dt;
      car.gas = car.brake = 0;
      car.step(dt);
      if (r.crashT <= 0) {
        car.crashed = false;
        car.place(car.respawnX());
        r.fade = 1;
        r.stuckT = 0;
      }
      return;
    }
    car.gas = r.gas;
    car.brake = r.brake;
    const wasAir = !car.wheels.some((w) => w.contact);
    car.step(dt);
    const air = !car.wheels.some((w) => w.contact);
    // style: big air and flips
    if (air) {
      r.air += dt;
      r.spinAcc += wrap(car.a - r.lastA);
    } else {
      if (wasAir && r.air > 0.9 && !car.crashed) float(new THREE.Vector3(car.x, car.y, r.z), `BIG AIR ${r.air.toFixed(1)}s`, palette.gold[300]);
      if (Math.abs(r.spinAcc) > Math.PI * 1.7 && !car.crashed) {
        float(new THREE.Vector3(car.x, car.y + 0.6, r.z), r.spinAcc > 0 ? 'BACKFLIP!' : 'FRONTFLIP!', palette.gold[400]);
        sfx.lucky();
      }
      if (wasAir && r.air > 0.5) {
        this.fx.emit({ pos: { x: car.x, y: car.y - 0.4, z: r.z }, vel: { x: car.vx * 0.2, y: 1.5, z: 0 }, spread: 1.4, color: '#b89b74', size: 0.9, grow: 2, life: 0.7, count: 6 });
        this.shake.kick(Math.min(0.5, r.air * 0.25));
      }
      r.air = 0;
      r.spinAcc = 0;
    }
    r.lastA = car.a;
    // dust from the driven wheels
    if (car.gas && !air && Math.random() < dt * 25) {
      this.fx.emit({ pos: { x: car.x - 1, y: car.y - 0.3, z: r.z }, vel: { x: -2, y: 1.2, z: 0 }, spread: 0.6, color: '#c9b08a', size: 0.5, grow: 2.2, life: 0.6 });
    }
    if (car.crashed) {
      r.crashes++;
      r.crashT = CRASH_TIME;
      sfx.crash();
      this.shake.kick(0.6);
      float(new THREE.Vector3(car.x, car.y, r.z), 'CRASH!', palette.flag.red);
      this.fx.emit({ pos: { x: car.x, y: car.y, z: r.z }, vel: { x: 0, y: 2, z: 0 }, spread: 1.6, color: '#3a3438', size: 1.1, grow: 2.5, life: 1.2, count: 14 });
      r.mesh.userData.sad(1.2);
      return;
    }
    const pit = car.inPit;
    if (pit) {
      r.pits++;
      sfx.splash();
      float(new THREE.Vector3(car.x, car.y, r.z), 'SPLASH!', '#c9a27a');
      this.fx.emit({ pos: { x: car.x, y: car.y, z: r.z }, vel: { x: 0, y: 5, z: 0 }, spread: 2.5, color: '#5a4128', size: 0.7, grow: 1.4, life: 1, gravity: 9, count: 22 });
      car.place(car.respawnX());
      r.fade = 1;
      return;
    }
    // stuck against something with the gas down: put it back a little
    if (car.speed < 0.6 && car.gas) r.stuckT += dt;
    else r.stuckT = 0;
    if (r.stuckT > 2.2) {
      r.stuckT = 0;
      car.place(car.respawnX());
      r.fade = 1;
    }
    if (car.x >= this.terrain.length) {
      r.finish = this.time;
      if (this.deadline > this.time + FINISH_GRACE) {
        // first to the top: everyone else gets a short last call
        this.deadline = this.time + FINISH_GRACE;
        if (this.racers.length > 1) this.ctx.hud.toast?.(`<b>${FINISH_GRACE} seconds</b> to reach the summit!`, 2200);
        sfx.whistle?.();
      }
      sfx.fanfare();
      float(new THREE.Vector3(car.x, car.y, r.z), `SUMMIT! ${this.time.toFixed(2)}s`, palette.gold[300]);
      this.confetti.burst({ x: car.x, y: car.y + 2, z: r.z }, [r.p.color, palette.gold[400], palette.ivory], 70);
    }
  }

  hudHtml(left) {
    const L = this.terrain.length;
    const order = [...this.racers].sort((a, b) => (a.finish ?? 1e9) - (b.finish ?? 1e9) || b.car.x - a.car.x);
    return `
      <div class="mg-timer">${Math.ceil(Math.max(0, left))}</div>
      <div class="mg-progress">${this.racers
        .map((r) => `<i style="--c:${r.p.color};left:${(Math.min(1, Math.max(0, r.car.x) / L) * 100).toFixed(1)}%" title="${esc(r.p.name)}"></i>`)
        .join('')}<b>SUMMIT</b></div>
      <div class="mg-scores">${order
        .map(
          (r) =>
            `<div class="mg-score" style="--c:${r.p.color}"><span>${esc(r.p.name)}</span><b>${
              r.finish != null ? r.finish.toFixed(2) + 's' : r.crashT > 0 ? 'CRASH' : Math.round(Math.max(0, r.car.x)) + ' m'
            }</b></div>`,
        )
        .join('')}</div>`;
  }

  animate(dt, t) {
    if (!this.running) for (const r of this.racers) if (r.finish == null && !this.ended) r.car.step(dt); // settle before GO
    sceneryTime.value = t;
    this.sync();
    for (const r of this.racers) {
      r.mesh.userData.state.moving = Math.min(1, r.car.speed / 6);
      r.mesh.userData.tick(dt, t);
      if (r.fade > 0) {
        r.fade = Math.max(0, r.fade - dt * 1.5);
        r.mesh.visible = Math.floor(r.fade * 10) % 2 === 0;
      } else r.mesh.visible = true;
    }
    this.fx.update(dt);
    this.confetti.update(dt);
    this.placeCamera(1 - Math.exp(-dt * 3), dt);
  }

  labState() {
    return {
      scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.finish != null ? 1000 - r.finish : Math.max(0, r.car.x)])),
      out: [],
    };
  }

  labExtra() {
    return {
      perType: this.racers.map((r) => ({ id: r.p.id, type: r.type, finish: r.finish, crashes: r.crashes, pits: r.pits })),
    };
  }

  dispose() {
    this.ended = true;
    this.offPlay?.();
    this.offAnim?.();
  }
}

/** A human-ish driver: sees the screen a beat late, decides a few times a second, a bit greedy on the gas. */
function bot(game, p, skill, rng) {
  const hist = [];
  let next = 0;
  let gas = 0;
  let brake = 0;
  return {
    step(dt, t, view, send) {
      const r = game.racers.find((x) => x.p === p);
      const car = r.car;
      hist.unshift({ t, x: car.x, vx: car.vx, a: car.a, rel: car.relPitch, ground: car.wheels.some((w) => w.contact) });
      if (hist.length > 40) hist.pop();
      if (t < next || !game.running) return;
      next = t + 0.12 + (1 - skill) * 0.22 + rng() * 0.06;
      const lag = 0.12 + (1 - skill) * 0.22;
      const s = hist.find((h) => t - h.t >= lag) || hist[hist.length - 1];
      let g = 1;
      let b = 0;
      if (s.ground) {
        const lim = 0.45 + skill * 0.25 + (rng() - 0.5) * 0.3 * (1 - skill);
        if (s.rel > lim) {
          g = 0;
          b = s.rel > lim + 0.25 ? 1 : 0;
        }
      } else {
        const land = Math.atan(car.terrain.slopeAt(s.x + s.vx * 0.5));
        const err = wrap(s.a - land);
        const tol = 0.08 + (1 - skill) * 0.25;
        g = err < -tol ? 1 : 0;
        b = err > tol ? 1 : 0;
      }
      if (rng() < (1 - skill) * 0.25) {
        g = 1;
        b = 0;
      }
      if (g !== gas || b !== brake) {
        gas = g;
        brake = b;
        send({ t: 'pedal', gas, brake });
      }
    },
  };
}

export default {
  id: 'hill-climb',
  name: 'Hill Climb',
  howTo:
    'Race up a bumpy hillside in your own lane. Hold GAS to climb, but too much on a steep bit and you’ll flip! In the air, GAS tips your nose up and BRAKE tips it down: land on your wheels. Clear the mud pits. First to the summit wins.',
  controlsText: 'Hold GAS (right) · BRAKE (left) · tilt in the air',
  create: (ctx) => new HillClimb(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    // Vehicle fairness: the average finishing place per vehicle type should be close.
    const by = {};
    const crashes = [];
    for (const r of records) {
      const extra = r.extra?.perType || [];
      for (const e of extra) {
        const place = r.results.find((x) => x.id === e.id).place / Math.max(1, r.n - 1);
        (by[e.type] ||= []).push(place);
        crashes.push(e.crashes + e.pits);
      }
    }
    const means = Object.values(by).filter((a) => a.length >= 5).map((a) => a.reduce((x, y) => x + y, 0) / a.length);
    const spread = means.length ? Math.max(...means) - Math.min(...means) : 0;
    const mc = crashes.length ? crashes.reduce((a, b) => a + b, 0) / crashes.length : 0;
    return [
      { name: 'vehicle spread', value: spread, lo: 0, hi: 0.18, softHi: 0.45, weight: 1.5 },
      // a crash or two per run is part of the fun; constant crashing isn't
      { name: 'crashes/run', value: mc, lo: 0.6, hi: 2.5, softLo: 0.1, softHi: 5, weight: 1 },
    ];
  },
};
