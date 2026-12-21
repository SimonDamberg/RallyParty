import * as THREE from 'three';
import { makeScene, rankBy, makeConfetti, makeParticles, textSign, pairTeams, addBoards, addGrass } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { asphaltTexture } from '../world/textures.js';
import { Arena } from './arena.js';

// lab:tuning:start
const TUNING = {
  stops: 3,
  gunHold: 0.36,
  stuckHold: 1.0,
  stuckP: 0.25,
  fumble: 0.9,
  lollyMin: 0.6,
  lollyMax: 3.2,
  unsafeHold: 3.5,
  grace: 5,
};
// lab:tuning:end
const RANGES = {
  stops: [2, 4],
  gunHold: [0.2, 0.6],
  stuckHold: [0.6, 1.6],
  stuckP: [0, 0.3],
  fumble: [0.3, 1],
  lollyMin: [0.5, 1.5],
  lollyMax: [1.6, 3.5],
  unsafeHold: [1.5, 4.5],
  grace: [3, 9],
};

const TIME_LIMIT = 90;
const ARRIVE = 1.3;
const LEAVE = 1.4;
const HEAT_POINTS = [5, 3, 2, 1, 0, 0];
// A heat where nobody gets out (everyone stuck or away) still ends
const HEAT_MAX = 24;
const BOX = 6.2;
const WHEELS = [
  { id: 'FL', name: 'Front left' },
  { id: 'FR', name: 'Front right' },
  { id: 'RL', name: 'Rear left' },
  { id: 'RR', name: 'Rear right' },
];
const ACT = { gun: 'WHEEL GUN', off: 'TYRE OFF', on: 'TYRE ON', jack: 'JACK DOWN' };
const ROLES = [
  ['gun', 'jack'],
  ['off', 'on', 'go'],
];

/**
 * Pit Stop Panic. Your car pulls into the box: for each wheel, hold the WHEEL GUN, pull the
 * TYRE OFF and put the TYRE ON; then drop the JACK and wait for the
 * lollipop to turn green. Wrong button = fumble. Go early = unsafe release. Three stops: the first cars
 * out score points, and the last stop counts double. With 4 or 6 players you work in pairs on one car: one on the gun and
 * jack, the other on tyres and the lollipop.
 */
class PitStop {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const teams = pairTeams(ctx.players);
    this.teamMode = !!teams;
    const groups = teams || ctx.players.map((p) => [p]);
    const { scene, camera, lights } = makeScene({ shadowSize: 24 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(-10, 26, 18);
    this.time = 0;
    this.stats = { fumbles: 0, unsafe: 0, stuck: 0, reaction: [], stopTimes: [], heatLeaders: [] };
    this.heat = 0;
    this.heatOrder = [];
    this.heatEnd = null;
    this.heatT0 = 0;
    const n = groups.length;
    this.crews = groups.map((members, i) => {
      const lead = members[0];
      const name = members.map((m) => m.name).join(' & ');
      const mesh = createCar({ ...lead, name, car: { ...lead.car, type: 'f1' } }, { label: true, labelScale: 1.3 });
      const x0 = (i - (n - 1) / 2) * BOX;
      mesh.position.set(x0, 0, 0);
      mesh.rotation.y = Math.PI / 2; // nose along the pit lane (+x)
      scene.add(mesh);
      const crew = {
        i,
        members,
        name,
        color: lead.color,
        mesh,
        x0,
        stop: 0,
        step: 0,
        seq: [],
        phase: 'lap',
        lapT: ARRIVE,
        lapDir: 'in',
        points: 0,
        lock: 0,
        hold: 0,
        holder: null,
        needRelease: new Set(),
        stuck: false,
        tStop: 0,
        stopTimes: [],
        finish: null,
        done: 0,
        order: ['gun', 'off', 'on', 'jack'],
        buzz: 0,
        bad: false,
        lift: 0,
        unsafe: 0,
        sign: null,
      };
      return crew;
    });
    if (!ctx.sim) this.buildWorld();
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 240 });
    for (const c of this.crews) this.placeLap(c, 0);
    const span = n * BOX;
    // 3/4 view: step cues clear of the HUD, boxes filling the frame; pulls back for big grids
    const extra = Math.max(0, span - 3 * BOX);
    camera.position.set(0, 11.6 + extra * 0.4, 13 + extra * 0.6);
    camera.lookAt(0, 0.8, -3);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  buildWorld() {
    const { scene } = this;
    const n = this.crews.length;
    const width = Math.max(4, n) * BOX + 40;
    const tex = asphaltTexture().clone();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(width / 6, 4);
    tex.needsUpdate = true;
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(width, 22), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    lane.rotation.x = -Math.PI / 2;
    lane.position.z = 2;
    lane.receiveShadow = true;
    scene.add(lane);
    // Garages along the back, one per crew in its colour
    const wall = new THREE.MeshStandardMaterial({ color: '#d9d4cd', roughness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: '#2b2427', roughness: 0.9 });
    const garages = new THREE.Mesh(new THREE.BoxGeometry(width, 6, 1), wall);
    garages.position.set(0, 3, -5.5);
    garages.receiveShadow = true;
    scene.add(garages);
    for (const c of this.crews) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(BOX - 1.2, 3.6, 0.2), dark);
      door.position.set(c.x0, 1.8, -4.95);
      scene.add(door);
      const banner = textSign(c.name.toUpperCase(), { w: BOX - 1, h: 0.8, bg: c.color, fg: '#fff', px: 768, font: 'italic 800 84px Saira, sans-serif' });
      banner.position.set(c.x0, 4.4, -4.9);
      scene.add(banner);
      // box markings: a painted rectangle and the crew's tyre rack
      const paint = new THREE.MeshBasicMaterial({ color: c.color, transparent: true, opacity: 0.85 });
      for (const [w, h, x, z] of [
        [BOX - 1, 0.12, 0, -2.2],
        [BOX - 1, 0.12, 0, 2.2],
        [0.12, 4.4, -(BOX - 1) / 2, 0],
        [0.12, 4.4, (BOX - 1) / 2, 0],
      ]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paint);
        m.rotation.x = -Math.PI / 2;
        m.position.set(c.x0 + x, 0.012, z);
        scene.add(m);
      }
      const rack = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const ty = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.14, 8, 16), new THREE.MeshStandardMaterial({ color: '#1b1a1d', roughness: 0.8 }));
        ty.position.set((k % 2) * 0.75 - 0.37, 0.35 + Math.floor(k / 2) * 0.62, 0);
        rack.add(ty);
      }
      rack.position.set(c.x0 - BOX / 2 + 1.1, 0, -4);
      scene.add(rack);
      // lollipop: a crew member out front holding a round sign
      const lolly = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2, 6), dark);
      pole.position.y = 1;
      lolly.add(pole);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.45, 24), new THREE.MeshStandardMaterial({ color: palette.flag.red, side: THREE.DoubleSide, emissive: palette.flag.red, emissiveIntensity: 0.3 }));
      disc.position.y = 2.1;
      lolly.add(disc);
      lolly.position.set(c.x0 + 2.4, 0, 0.6);
      scene.add(lolly);
      c.sign = disc;
      // floating cue above the box
      c.cue = textSign('', { w: 3.6, h: 0.9, bg: 'rgba(20,15,17,0.85)', fg: palette.gold[300], px: 512, font: 'italic 800 76px Saira, sans-serif' });
      c.cue.material.transparent = true;
      c.cue.position.set(c.x0, 3.1, 0);
      scene.add(c.cue);
      c.cueText = '';
      // simple crew figures at each wheel
      c.crewMen = [];
      const suit = new THREE.MeshStandardMaterial({ color: c.color, roughness: 0.7 });
      for (const [dx, dz] of [
        [1.0, 1.25],
        [1.0, -1.25],
        [-0.85, 1.3],
        [-0.85, -1.3],
      ]) {
        const man = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 8), suit);
        body.position.y = 0.6;
        man.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: '#f4f1ec', roughness: 0.4 }));
        head.position.y = 1.18;
        man.add(head);
        man.position.set(c.x0 + dx, 0, dz);
        man.userData.base = man.position.clone();
        scene.add(man);
        c.crewMen.push(man);
      }
    }
    addBoards(scene, { z: 12.5, from: -width / 2 + 6, to: width / 2 - 6, words: ['PIT LANE', 'SPEED LIMIT 60', 'RALLYPARTY', 'GRAND PRIX'] });
    const wallLow = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, 0.5), new THREE.MeshStandardMaterial({ color: '#efe9e2' }));
    wallLow.position.set(0, 0.45, 9.8);
    scene.add(wallLow);
    addGrass(scene);
    this.dress(width);
  }

  /**
   * Above and behind the garages: the hospitality floor with its windows and a roof terrace of
   * fans, flags and a banner; trees, hills and balloons beyond. Tool chests and tyres at the
   * ends of the lane.
   */
  dress(width) {
    const A = new Arena(this.scene, { seed: 13 });
    const len = width - 6;
    const h = 9.4;
    A.pitBuilding(0, -6.2, 0, 1, { len, h, color: '#f4e7d3' });
    for (let x = -len / 2 + 3; x <= len / 2 - 3; x += 4.6) A.poster(x, 7.7, -6.12, 0, 1, { w: 3.4, h: 1.7, color: '#bfe3f0', frame: '#f4ede1' });
    A.banner(-9, -8.6, 0, 1, { text: 'PIT LANE', w: 9, h: 1.3, y: h + 0.3, lift: 0.5 });
    A.banner(11, -8.6, 0, 1, { text: 'RALLYPARTY', w: 9, h: 1.3, y: h + 0.3, lift: 0.5, bg: '#3a3236' });
    for (const x of [-len / 2 + 1, -2, 18, len / 2 - 1]) A.flag(x, -7, { y: h + 0.3, h: 3.4, color: x > 0 ? '#f0c34a' : null });
    A.balloon(-26, 22, -40).balloon(24, 25, -52, { s: 0.9 });
    A.scatter({ x0: -70, x1: 70, z0: -70, z1: -15, density: 1, hills: 4, flowers: 10 });
    // The garage wall: a red trim along the top, team colours between the doors, sponsor
    // boards beyond the last box.
    A.poster(0, 5.72, -4.96, 0, 1, { w: width - 0.4, h: 0.45, color: '#b8323f', frame: '#b8323f' });
    const end = (this.crews.length * BOX) / 2;
    for (let i = 0; i <= this.crews.length; i++) {
      const x = -end + i * BOX;
      A.poster(x, 2.4, -4.96, 0, 1, { w: 0.7, h: 3.6, color: ['#f0c34a', '#4b86c7', '#e4503f', '#6cb84a'][i % 4], frame: '#f4ede1' });
    }
    for (const sx of [-1, 1]) {
      A.poster(sx * (end + 5.5), 4.2, -4.96, 0, 1, { w: 6, h: 1.3, text: sx < 0 ? 'GRAND PRIX' : 'RALLYPARTY', color: sx < 0 ? '#3a3236' : '#b8323f' });
      A.poster(sx * (end + 5.5), 2.2, -4.96, 0, 1, { w: 4, h: 1.6, color: '#bfe3f0', frame: '#f4ede1' });
      // the ends of the lane, against the wall
      A.toolChest(sx * (end + 2.6), -4.1, 0, 1, { color: sx < 0 ? '#d6533f' : '#4b86c7' });
      A.tyres(sx * (end + 4.8), -3.9, { n: 4, cluster: 2, band: sx < 0 ? '#e4503f' : '#f4ede1' });
      A.people(sx * (end + 8), -3.4, { n: 5, spread: 1.3, fx: -sx, fz: 0.4, flags: 0.4 });
      A.cone(sx * (end + 2.4), 2.6).cone(sx * (end + 3.6), 3.4);
    }
    A.clouds(5, { x0: -80, x1: 80, z0: -110, z1: -50, y: [18, 26] });
    A.done();
  }

  // ------------------------------------------------------------------ crew logic

  crewOf(p) {
    return this.crews.find((c) => c.members.includes(p));
  }

  actsOf(crew, p) {
    if (!this.teamMode) return ['gun', 'off', 'on', 'jack', 'go'];
    return ROLES[crew.members.indexOf(p)];
  }

  buildStop(crew) {
    crew.seq = [];
    for (const w of WHEELS) for (const act of ['gun', 'off', 'on']) crew.seq.push({ act, wheel: w.id });
    crew.seq.push({ act: 'jack' });
    crew.step = 0;
    crew.hold = 0;
    crew.holder = null;
    crew.stuck = Math.random() < this.T.stuckP;
    crew.stuckWheel = Math.floor(Math.random() * 4);
    // Later stops shuffle the buttons so nobody plays on autopilot
    crew.order = crew.stop === 0 ? ['gun', 'off', 'on', 'jack'] : [...crew.order].sort(() => Math.random() - 0.5);
    crew.phase = 'work';
    crew.tStop = this.time;
    crew.lift = 1;
  }

  cur(crew) {
    return crew.seq[crew.step];
  }

  holdNeed(crew) {
    const s = this.cur(crew);
    const wheelIdx = WHEELS.findIndex((w) => w.id === s?.wheel);
    // the stuck nut only fights back on the way off
    return crew.stuck && wheelIdx === crew.stuckWheel && crew.seq.indexOf(s) % 3 === 0 ? this.T.stuckHold : this.T.gunHold;
  }

  advance(crew) {
    const s = this.cur(crew);
    const { sfx } = this.ctx;
    crew.done++;
    crew.buzz++;
    crew.bad = false;
    const wi = WHEELS.findIndex((w) => w.id === s.wheel);
    if (s.act === 'gun') sfx.rev?.();
    else sfx.click();
    if (!this.ctx.sim && wi >= 0) {
      const wheel = crew.mesh.userData.wheels?.[wi];
      if (s.act === 'off' && wheel) wheel.spin.visible = false;
      if (s.act === 'on' && wheel) wheel.spin.visible = true;
      const wp = this.wheelPos(crew, wi);
      if (s.act === 'gun') this.fx.emit({ pos: wp, vel: { x: 0, y: 1, z: 0 }, spread: 2, color: palette.gold[300], size: 0.25, grow: 0.3, life: 0.3, count: 8, additive: true });
      const man = crew.crewMen?.[wi];
      if (man) man.userData.bob = 1;
    }
    crew.step++;
    crew.hold = 0;
    crew.holder = null;
    // from the second stop the crew buttons move around for every wheel
    if (crew.stop > 0 && crew.step % 3 === 0 && crew.step < crew.seq.length) {
      crew.order = [...crew.order].sort(() => Math.random() - 0.5);
      crew.layout = (crew.layout || 0) + 1;
    }
    if (crew.step >= crew.seq.length) {
      crew.phase = 'lolly';
      crew.lift = 0;
      crew.lollyT = this.T.lollyMin + Math.random() * (this.T.lollyMax - this.T.lollyMin);
      sfx.clunk();
    }
    this.sync(crew);
  }

  fumble(crew, p) {
    crew.lock = this.T.fumble;
    crew.bad = true;
    crew.buzz++;
    this.stats.fumbles++;
    this.ctx.sfx.buzz();
    this.ctx.float(crew.mesh.position, 'FUMBLE!', palette.flag.red);
    this.sync(crew);
  }

  release(crew, early) {
    const { sfx, float } = this.ctx;
    if (early) {
      crew.unsafe++;
      this.stats.unsafe++;
      crew.phase = 'held';
      crew.heldT = this.T.unsafeHold;
      crew.bad = true;
      crew.buzz++;
      sfx.buzz();
      float(crew.mesh.position, `UNSAFE RELEASE! ${this.T.unsafeHold}s hold`, palette.flag.red);
      this.sync(crew);
      return;
    }
    this.stats.reaction.push(this.time - crew.goAt);
    this.leave(crew);
  }

  leave(crew) {
    const { sfx, float } = this.ctx;
    const st = this.time - crew.tStop;
    crew.stopTimes.push(st);
    this.stats.stopTimes.push(st);
    crew.buzz++;
    crew.bad = false;
    crew.phase = 'out';
    crew.lapDir = 'out';
    crew.lapT = LEAVE;
    this.heatOrder.push(crew);
    const place = this.heatOrder.length - 1;
    sfx.boost();
    float(crew.mesh.position, place === 0 ? `FASTEST STOP! ${st.toFixed(2)}s` : `${st.toFixed(2)}s`, place === 0 ? palette.gold[300] : palette.ivory);
    if (place === 0) {
      // the rest get a short grace period to finish their stop
      this.heatEnd = Math.min(this.heatEnd ?? 1e9, this.time + this.T.grace);
      this.confetti.burst(crew.mesh.position.clone().setY(2), [crew.color, palette.gold[400], palette.ivory], 40);
    }
    this.sync(crew);
  }

  endHeat() {
    const { sfx, float } = this.ctx;
    const double = this.heat === this.T.stops - 1 && this.T.stops > 1;
    const lines = [];
    this.heatOrder.forEach((crew, k) => {
      const pts = (HEAT_POINTS[k] ?? 0) * (double ? 2 : 1);
      crew.points += pts;
      lines.push(crew);
      if (pts) setTimeout(() => float(crew.mesh.position, `+${pts}`, palette.gold[400]), 0);
    });
    for (const crew of this.crews) {
      if (!this.heatOrder.includes(crew)) {
        // didn't make it out in time: pulled into the garage
        crew.phase = 'out';
        crew.lapDir = 'out';
        crew.lapT = LEAVE;
        crew.stopTimes.push(null);
        float(crew.mesh.position, 'Too slow!', palette.flag.red);
      }
      crew.hold = 0;
      crew.holder = null;
    }
    const lead = [...this.crews].sort((a, b) => b.points - a.points)[0];
    this.stats.heatLeaders.push(lead.i);
    sfx.whistle();
    this.heat++;
    this.heatOrder = [];
    this.heatEnd = null;
    if (this.heat < this.T.stops) {
      this.betweenT = LEAVE + 0.4;
      if (this.heat === this.T.stops - 1 && this.T.stops > 1) this.ctx.hud.toast?.('<b>Final stop:</b> double points!', 2400);
    } else {
      for (const crew of this.crews) crew.phase = 'done';
      this.over = true;
    }
    for (const crew of this.crews) this.sync(crew);
  }

  step(dt) {
    this.time += dt;
    if (this.betweenT != null) {
      this.betweenT -= dt;
      if (this.betweenT <= 0) {
        this.betweenT = null;
        this.heatT0 = this.time;
        for (const crew of this.crews) {
          crew.phase = 'lap';
          crew.lapDir = 'in';
          crew.lapT = ARRIVE;
          crew.stop = this.heat;
          this.sync(crew);
        }
      }
    }
    if (!this.over && this.heatEnd == null && this.betweenT == null && this.time - this.heatT0 >= HEAT_MAX) this.heatEnd = this.time;
    if (this.heatEnd != null && this.time >= this.heatEnd) this.endHeat();
    else if (this.crews.every((c) => c.phase === 'out') && this.heatOrder.length) this.endHeat();
    for (const crew of this.crews) {
      crew.lock = Math.max(0, crew.lock - dt);
      if (crew.phase === 'lap') {
        crew.lapT -= dt;
        if (crew.lapT <= 0) {
          this.buildStop(crew);
          this.sync(crew);
        }
      } else if (crew.phase === 'out') {
        crew.lapT = Math.max(0, crew.lapT - dt);
      } else if (crew.phase === 'work') {
        const s = this.cur(crew);
        if (s.act === 'gun' && crew.holder && crew.lock <= 0) {
          crew.hold += dt;
          const need = this.holdNeed(crew);
          if (need > this.T.gunHold && crew.hold > 0.2 && !crew.stuckShown) {
            crew.stuckShown = true;
            this.stats.stuck++;
            this.ctx.float(crew.mesh.position, 'STUCK NUT!', palette.flag.yellow);
            this.sync(crew);
          }
          if (crew.hold >= need) {
            crew.needRelease.add(crew.holder);
            crew.stuckShown = false;
            this.advance(crew);
          } else if (Math.floor(crew.hold * 8) !== crew.holdQ) {
            crew.holdQ = Math.floor(crew.hold * 8);
            this.sync(crew);
          }
        }
      } else if (crew.phase === 'lolly') {
        crew.lollyT -= dt;
        if (crew.lollyT <= 0) {
          crew.phase = 'go';
          crew.goAt = this.time;
          crew.buzz++;
          this.ctx.sfx.ding();
          this.sync(crew);
        }
      } else if (crew.phase === 'held') {
        crew.heldT -= dt;
        if (crew.heldT <= 0) this.leave(crew);
      }
    }
  }

  // ------------------------------------------------------------------ phones

  phoneView(crew, p) {
    const acts = this.actsOf(crew, p);
    const s = crew.phase === 'work' ? this.cur(crew) : null;
    const mine = crew.phase === 'work' ? acts.includes(s.act) : crew.phase === 'lolly' || crew.phase === 'go' ? acts.includes('go') : false;
    const wheel = s?.wheel ? WHEELS.find((w) => w.id === s.wheel).name : '';
    let text = '';
    const heatName = this.heat === this.T.stops - 1 && this.T.stops > 1 ? 'Final stop: double points!' : `Stop ${this.heat + 1} of ${this.T.stops}`;
    if (crew.phase === 'lap') text = `${heatName} Here comes the car…`;
    else if (crew.phase === 'out') {
      const k = this.heatOrder.indexOf(crew);
      text = k === 0 ? 'Fastest stop!' : k > 0 ? `Out in P${k + 1}` : 'Too slow this time';
    }
    else if (crew.phase === 'work') {
      const what = s.act === 'gun' ? 'WHEEL GUN, hold' : ACT[s.act];
      text = crew.lock > 0 ? 'FUMBLE! Wait…' : mine ? `${wheel ? wheel + ': ' : ''}${what}` : `Partner: ${ACT[s.act]}`;
      if (crew.stuckShown && mine) text = 'STUCK NUT! Keep holding!';
    } else if (crew.phase === 'lolly') text = mine ? 'Wait for green…' : 'Partner has the lollipop';
    else if (crew.phase === 'go') text = mine ? 'GO GO GO!' : 'Partner: release!';
    else if (crew.phase === 'held') text = `Unsafe release! Held ${Math.ceil(crew.heldT)}s`;
    else if (crew.phase === 'done') text = `${crew.points} points`;
    const btns = this.teamMode ? crew.order.filter((a) => acts.includes(a)) : crew.order;
    return {
      screen: 'mg',
      controls: 'pit',
      name: 'Pit Stop Panic',
      btns,
      hint: crew.stop === 0 && s && mine ? s.act : null,
      phase: ['held', 'done', 'out'].includes(crew.phase) ? 'wait' : crew.phase,
      mine,
      hold: s?.act === 'gun' ? Math.round(Math.min(1, crew.hold / this.holdNeed(crew)) * 8) / 8 : 0,
      text,
      rev: `${this.heat}.${crew.layout || 0}`,
      buzz: crew.buzz,
      bad: crew.bad,
    };
  }

  sync(crew) {
    for (const p of crew.members) this.ctx.setView(p, this.phoneView(crew, p));
  }

  view(p) {
    return this.phoneView(this.crewOf(p), p);
  }

  input(p, msg) {
    if (msg.t !== 'pit' || !this.running) return;
    const crew = this.crewOf(p);
    if (!crew) return;
    const acts = this.actsOf(crew, p);
    const act = msg.act;
    if (act === 'go') {
      if (!acts.includes('go')) return;
      if (crew.phase === 'lolly') this.release(crew, true);
      else if (crew.phase === 'go') this.release(crew, false);
      return;
    }
    if (!ACT[act]) return;
    if (act === 'gun' && !msg.down) {
      crew.needRelease.delete(p);
      if (crew.holder === p) {
        crew.holder = null;
        crew.hold = 0;
        crew.holdQ = -1;
        if (crew.phase === 'work') this.sync(crew);
      }
      return;
    }
    if (!msg.down || crew.phase !== 'work') return;
    if (crew.lock > 0) return;
    const s = this.cur(crew);
    if (!acts.includes(act) || act !== s.act) {
      // pressing your partner's button, or the wrong one: fumble
      if (acts.includes(act)) this.fumble(crew, p);
      return;
    }
    if (act === 'gun') {
      if (crew.needRelease.has(p)) return;
      crew.holder = p;
      crew.hold = 0;
      return;
    }
    this.advance(crew);
  }

  // ------------------------------------------------------------------ flow

  play() {
    const { engine } = this.ctx;
    this.running = true;
    for (const c of this.crews) this.sync(c);
    return new Promise((resolve) => {
      this.offPlay = engine.onUpdate((dt) => {
        this.step(dt);
        this.hud();
        if (this.over || this.time >= TIME_LIMIT) {
          this.running = false;
          this.offPlay();
          resolve(this.finish());
        }
      });
    });
  }

  finish() {
    const entries = [];
    const best = (c) => Math.min(99, ...c.stopTimes.filter((x) => x != null));
    for (const c of this.crews) {
      const value = c.points * 1000 - best(c);
      const label = `${c.points} pts${c.stopTimes.some((x) => x != null) ? ` · best stop ${best(c).toFixed(2)}s` : ''}`;
      for (const p of c.members) entries.push({ id: p.id, value, label: this.teamMode ? `${label} (${c.name})` : label });
    }
    const results = rankBy(entries, true);
    for (const c of this.crews) if (results.find((r) => r.id === c.members[0].id).place === 0) c.mesh.userData.cheer?.(5);
    for (const c of this.crews) for (const p of c.members) this.ctx.setView(p, { ...this.phoneView(c, p), phase: 'wait', text: `${c.points} points` });
    return results;
  }

  hud() {
    const order = [...this.crews].sort((a, b) => b.points - a.points);
    const per = 13;
    const double = this.heat === this.T.stops - 1 && this.T.stops > 1;
    const grace = this.heatEnd != null ? Math.max(0, this.heatEnd - this.time) : null;
    this.ctx.hud.mg(`
      <div class="mg-big"><small>${double ? 'FINAL STOP · DOUBLE POINTS' : 'PIT STOP'}</small>${Math.min(this.heat + 1, this.T.stops)} / ${this.T.stops}</div>
      ${grace != null ? `<div class="mg-note">Fastest stop done! ${Math.ceil(grace)}s for the rest</div>` : ''}
      <div class="mg-scores">${order
        .map((c) => {
          const k = this.heatOrder.indexOf(c);
          const v = c.phase === 'work' ? `${Math.round((c.step / per) * 100)}%` : c.phase === 'out' ? (k >= 0 ? `P${k + 1}` : '–') : c.phase === 'held' ? 'HELD' : c.phase === 'go' ? 'GO!' : c.phase === 'lolly' ? 'WAIT' : '';
          return `<div class="mg-score" style="--c:${c.color}"><span>${esc(c.name)}</span><b>${c.points} pts${v ? ` · ${v}` : ''}</b></div>`;
        })
        .join('')}</div>`);
  }

  // ------------------------------------------------------------------ presentation

  wheelPos(crew, wi) {
    const off = [
      [1.0, -0.66],
      [1.0, 0.66],
      [-0.85, -0.68],
      [-0.85, 0.68],
    ][wi];
    // car faces +x: local z → world x, local x → world -z
    return { x: crew.mesh.position.x + off[0], y: 0.35, z: off[1] * -1 };
  }

  placeLap(crew) {
    const m = crew.mesh;
    let x = crew.x0;
    let z = 0;
    let speed = 0;
    if (crew.phase === 'lap') {
      // rolling in from the left along the fast lane, then turning into the box
      const u = Math.max(0, crew.lapT / ARRIVE);
      x = crew.x0 - u * u * 60;
      z = Math.min(1, u * 4) * 3.4;
      speed = 1;
    } else if (crew.phase === 'out' || crew.phase === 'done') {
      const u = 1 - crew.lapT / LEAVE;
      x = crew.x0 + u * u * 60;
      z = Math.min(1, u * 4) * 3.4;
      speed = crew.lapT > 0 ? 1 : 0;
    }
    m.position.x = x;
    m.position.z = z;
    m.position.y = crew.lift * 0.14;
    if (m.userData.state) m.userData.state.moving = speed;
    m.visible = Math.abs(x - crew.x0) < 45;
    if ((crew.phase === 'lap' || crew.phase === 'out') && m.userData.wheels) for (const w of m.userData.wheels) w.spin.visible = true;
  }

  animate(dt, t) {
    for (const crew of this.crews) {
      this.placeLap(crew);
      crew.mesh.userData.tick?.(dt, t);
      if (crew.sign) {
        const green = crew.phase === 'go';
        crew.sign.material.color.set(green ? palette.flag.green : palette.flag.red);
        crew.sign.material.emissive.set(green ? palette.flag.green : palette.flag.red);
        crew.sign.rotation.y = crew.phase === 'lolly' || green ? 0 : Math.PI / 2;
      }
      if (crew.cue) {
        const s = crew.phase === 'work' ? this.cur(crew) : null;
        const text =
          crew.phase === 'work' ? (crew.lock > 0 ? 'FUMBLE!' : s.act === 'gun' ? (crew.stuckShown ? 'STUCK NUT!' : 'WHEEL GUN') : ACT[s.act]) : crew.phase === 'lolly' ? 'WAIT…' : crew.phase === 'go' ? 'GO!' : crew.phase === 'held' ? 'HELD' : '';
        if (text !== crew.cueText) {
          crew.cueText = text;
          crew.cue.userData.draw(text, { bg: 'rgba(20,15,17,0.85)', fg: text === 'GO!' ? '#3be08f' : text === 'FUMBLE!' || text === 'HELD' ? '#ff6b74' : palette.gold[300] });
          crew.cue.visible = !!text;
        }
        crew.cue.position.y = 3.1 + Math.sin(t * 3 + crew.i) * 0.08;
      }
      if (crew.crewMen) {
        crew.crewMen.forEach((man, k) => {
          man.userData.bob = Math.max(0, (man.userData.bob || 0) - dt * 5);
          man.position.y = man.userData.bob * 0.25;
          const s = crew.phase === 'work' ? this.cur(crew) : null;
          const active = s && WHEELS[k].id === s.wheel;
          man.rotation.z = active ? Math.sin(t * 30) * 0.05 : 0;
        });
      }
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return {
      scores: Object.fromEntries(this.crews.flatMap((c) => c.members.map((p) => [p.id, c.points * 100 + (c.phase === 'out' ? 50 - this.heatOrder.indexOf(c) : c.step)]))),
      out: [],
    };
  }

  labExtra() {
    const teamOf = {};
    for (const c of this.crews) for (const p of c.members) teamOf[p.id] = c.i;
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return { heatLeaders: this.stats.heatLeaders, teamOf: this.teamMode ? teamOf : null, fumbles: this.stats.fumbles, unsafe: this.stats.unsafe, stuck: this.stats.stuck, reaction: mean(this.stats.reaction), stop: mean(this.stats.stopTimes), crews: this.crews.length };
  }

  dispose() {
    this.offAnim?.();
    this.offPlay?.();
  }
}

/** Bot crew member: quick, sometimes clumsy, and a bit jumpy on the lollipop. */
function bot(game, p, skill, rng) {
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  let busyUntil = 0;
  let seenKey = '';
  let holding = false;
  let lollyPlan = null;
  return {
    step(dt, t, view, send) {
      const crew = game.crewOf(p);
      if (!game.running || !crew) return;
      const acts = game.actsOf(crew, p);
      if (holding && (crew.phase !== 'work' || game.cur(crew)?.act !== 'gun' || crew.holder !== p)) {
        holding = false;
        send({ t: 'pit', act: 'gun', down: false });
      }
      if (crew.phase === 'lolly' || crew.phase === 'go') {
        if (!acts.includes('go')) return;
        const key = `l${crew.stop}`;
        if (seenKey !== key) {
          seenKey = key;
          // jumpy players sometimes go on a guess
          lollyPlan = rng() < 0.07 + (1 - skill) * 0.1 ? { at: t + 0.4 + rng() * 1.2 } : null;
        }
        if (crew.phase === 'lolly' && lollyPlan && t >= lollyPlan.at) {
          lollyPlan = null;
          send({ t: 'pit', act: 'go', down: true });
        }
        if (crew.phase === 'go') {
          const rt = 0.2 + (1 - skill) * 0.18 + Math.abs(gauss()) * 0.05;
          if (t - (crew.goAt ?? t) >= rt) send({ t: 'pit', act: 'go', down: true });
        }
        return;
      }
      if (crew.phase !== 'work' || crew.lock > 0) return;
      const s = game.cur(crew);
      const key = `${crew.stop}-${crew.step}`;
      if (!acts.includes(s.act)) return;
      if (s.act === 'gun' && holding) {
        // weaker players let go a touch early now and then
        if (crew.hold > game.T.gunHold * 0.6 && rng() < (1 - skill) * 0.02) {
          holding = false;
          send({ t: 'pit', act: 'gun', down: false });
        }
        return;
      }
      if (key !== seenKey) {
        seenKey = key;
        const shuffled = crew.stop > 0;
        busyUntil = t + Math.max(0.12, 0.24 + (1 - skill) * 0.32 + (shuffled ? 0.06 : 0) + gauss() * 0.06);
      }
      if (t < busyUntil) return;
      busyUntil = t + 0.25;
      if (rng() < 0.03 + (1 - skill) * 0.05 + (crew.stop > 0 && !game.teamMode ? 0.05 + skill * 0.03 : 0)) {
        const wrong = acts.filter((a) => a !== s.act && a !== 'go');
        if (wrong.length) {
          send({ t: 'pit', act: wrong[Math.floor(rng() * wrong.length)], down: true });
          seenKey = '';
          return;
        }
      }
      if (s.act === 'gun') {
        holding = true;
        send({ t: 'pit', act: 'gun', down: true });
      } else send({ t: 'pit', act: s.act, down: true });
    },
  };
}

export default {
  id: 'pit-stop',
  name: 'Pit Stop Panic',
  ownStart: false,
  howTo:
    'Your car is in the box! For each wheel: hold the WHEEL GUN, then TYRE OFF, TYRE ON. Then drop the JACK and release on the green lollipop, but go early and you’re held. Wrong button = fumble. Three stops: the first cars out score points, and the final stop counts double. With 4 or 6 players you share a car in pairs: one on the gun and jack, one on tyres and the lollipop.',
  controlsText: 'Tap (and hold) the crew buttons on your phone',
  create: (ctx) => new PitStop(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const per = (k) => (ok.length ? ok.reduce((a, r) => a + r.extra[k] / r.extra.crews, 0) / ok.length : null);
    const stops = ok.map((r) => r.extra.stop).filter((x) => x != null);
    return [
      { name: 'stop time', value: stops.length ? stops.reduce((a, x) => a + x, 0) / stops.length : null, lo: 7, hi: 13, softLo: 4, softHi: 18, weight: 0.5 },
      { name: 'fumbles/crew', value: per('fumbles'), lo: 0.3, hi: 2.5, softLo: 0, softHi: 5, weight: 0.5 },
      { name: 'unsafe/crew', value: per('unsafe'), lo: 0.05, hi: 0.5, softLo: 0, softHi: 1, weight: 0.5 },
    ];
  },
  labGoals: { duration: [25, 60] },
};
