import * as THREE from 'three';
import { makeScene, rankBy, makeConfetti, makeParticles, makeShake, textSign, addGrass } from './common.js';
import { createCar, makeLabel } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { Arena } from './arena.js';

// lab:tuning:start
const TUNING = {
  engine: 3.8,
  soloK: 0.8,
  teamExtra: 0.42,
  winchMul: 2.4,
  winchTime: 1.6,
  winchCharge: 4.5,
  gain: 0.16,
  win: 4,
  roundTime: 12,
};
// lab:tuning:end
const RANGES = {
  engine: [1.5, 5.5],
  soloK: [0.4, 1.5],
  teamExtra: [0.2, 0.7],
  winchMul: [1.5, 3.5],
  winchTime: [1, 2.5],
  winchCharge: [3, 7],
  gain: [0.08, 0.25],
  win: [3, 6],
  roundTime: [8, 16],
};

const SOLO_PTS = 3;
const TEAM_PTS = 1;

const CREW_COLOR = '#e9e2da';

/** Bumper-to-bumper length of a car mesh along x (labels and sprites ignored). */
function carLength(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  obj.traverse((o) => {
    if (o.isMesh && o.geometry && !o.isSprite) {
      o.geometry.computeBoundingBox?.();
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      box.union(b);
    }
  });
  const size = box.getSize(new THREE.Vector3());
  return Number.isFinite(size.x) && size.x > 0.5 ? Math.min(6, size.x) : 4;
}

/**
 * Tow Truck Tug: one player drives the tow truck, everyone else is hitched to the car stuck
 * in the gravel. Alternate LEFT and RIGHT to heave; the truck has a WINCH that charges up for a
 * big pull. Drag the rope flag over your line to win the round. Everyone gets a turn in the
 * truck (up to three rounds); the truck scores big when it wins.
 */
class TowTug {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    this.duel = n === 2;
    // Solo drivers: whoever is behind on the board gets the truck first
    const order = [...ctx.players].sort((a, b) => (a.trophies ?? 0) - (b.trophies ?? 0) || (a.coins ?? 0) - (b.coins ?? 0) || Math.random() - 0.5);
    this.rounds = this.duel ? [order[0], order[1], order[0]] : order.slice(0, Math.min(n, 3));
    this.players = ctx.players.map((p) => ({ p, points: 0, taps: 0, rate: 0, pend: 0, charge: 0, winchT: 0, winches: 0, roundsWon: 0 }));
    this.round = -1;
    this.x = 0;
    this.v = 0;
    this.phase = 'intro';
    this.stats = { soloWins: 0, teamWins: 0, draws: 0, flips: 0, winches: 0, margins: [] };
    const { scene, camera, lights } = makeScene({ shadowSize: 26 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(-10, 26, 20);
    this.rig = new THREE.Group();
    scene.add(this.rig);
    if (!ctx.sim) this.buildWorld();
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 260 });
    this.shake = makeShake();
    this.span = { min: -12, max: 9 };
    this.frameCamera(0);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  buildWorld() {
    const { scene } = this;
    addGrass(scene);
    // gravel trap on the left, tarmac run-off on the right
    const gravel = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), new THREE.MeshStandardMaterial({ color: '#c8b28d', roughness: 1 }));
    gravel.rotation.x = -Math.PI / 2;
    gravel.position.set(-20, 0.01, 0);
    gravel.receiveShadow = true;
    scene.add(gravel);
    const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), new THREE.MeshStandardMaterial({ color: '#45454c', roughness: 0.9 }));
    tarmac.rotation.x = -Math.PI / 2;
    tarmac.position.set(20, 0.01, 0);
    tarmac.receiveShadow = true;
    scene.add(tarmac);
    // the two lines you have to drag the rope flag over
    // (recoloured each round: the truck side wears the driver's colour)
    this.sides = {};
    for (const [x, col, label] of [
      [-this.T.win, CREW_COLOR, 'CREW'],
      [this.T.win, palette.flag.red, 'TRUCK'],
    ]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 14), new THREE.MeshBasicMaterial({ color: col }));
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, 0.03, 0);
      scene.add(line);
      const sign = textSign(label, { w: 2.6, h: 0.8, bg: col, fg: '#fff', px: 512 });
      sign.position.set(x, 0.42, 6.4);
      scene.add(sign);
      this.sides[label] = { line, sign };
    }
    const mid = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 14), new THREE.MeshBasicMaterial({ color: '#f4f1ec' }));
    mid.rotation.x = -Math.PI / 2;
    mid.position.set(0, 0.03, 0);
    scene.add(mid);
    // tyre wall and marshal hut for flavour
    const tyreMat = new THREE.MeshStandardMaterial({ color: '#1c1b1f', roughness: 0.8 });
    for (let i = 0; i < 24; i++) {
      const ty = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.2, 8, 16), tyreMat);
      ty.rotation.x = Math.PI / 2;
      ty.position.set(-22 + i * 1.9, 0.2 + (i % 3 === 0 ? 0.4 : 0), -7.5);
      scene.add(ty);
    }
    const hut = new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 2.4), new THREE.MeshStandardMaterial({ color: '#b9b1a8', roughness: 0.9 }));
    hut.position.set(16, 1.3, -9);
    scene.add(hut);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 2.8), new THREE.MeshStandardMaterial({ color: palette.brand[600] }));
    roof.position.set(16, 2.7, -9);
    scene.add(roof);
    // the rope: a sagging line between the truck hook and the stuck car
    this.ropeGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 24 }, () => new THREE.Vector3()));
    this.rope = new THREE.Line(this.ropeGeo, new THREE.LineBasicMaterial({ color: '#f1c40f', linewidth: 2 }));
    scene.add(this.rope);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ color: palette.flag.yellow, side: THREE.DoubleSide }));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), new THREE.MeshBasicMaterial({ color: '#222' }));
    this.flag = new THREE.Group();
    flag.position.set(0.45, 0.4, 0);
    pole.position.y = 0;
    this.flag.add(flag, pole);
    scene.add(this.flag);
    this.dress();
  }

  /**
   * Behind the tyre wall: grandstands and team tents watching the tug, trees, hills and
   * balloons further back. In front only low bushes and flowers, so the rig stays in view.
   */
  dress() {
    const A = new Arena(this.scene, { seed: 33 });
    A.keep(16, -9, 2.8);
    for (let x = -22; x <= 22; x += 3) A.keep(x, -7.5, 1.2);
    A.stand(-13, -11.5, 0, 1, 16).stand(6, -12, 0, 1, 14);
    A.tent(-29.5, -11, 0.3, 1, { w: 4.4, d: 3.8 }).tent(25.5, -12, -0.25, 1, { w: 4.2, d: 3.6, color: '#4b86c7' });
    A.flag(-22.5, -10).flag(14, -12.6, { color: '#f0c34a' }).flag(31, -10.5, { color: '#4b86c7' });
    A.people(-36, -9.5, { n: 8, spread: 2, fx: 0.4, fz: 1, flags: 0.4 }).people(21, -10.4, { n: 6, spread: 1.6, fx: -0.2, fz: 1 });
    A.banner(-41, -7, 0.3, 1, { text: 'TOW TUG', w: 7, h: 1.2 }).banner(38, -7.5, -0.3, 1, { text: 'RALLYPARTY', w: 7, h: 1.2, bg: '#3a3236' });
    A.balloon(-28, 18, -52).balloon(23, 22, -66, { s: 0.9 });
    A.windmill(-50, -38, 1, 1).barn(46, -42, -1, 1);
    A.scatter({ x0: -85, x1: 85, z0: -95, z1: -20, density: 1, hills: 5, flowers: 14 });
    // the camera sees only a couple of metres of grass in front of the pads (z 7): keep it low
    for (let x = -46; x < 46; x += 1.4 + A.R() * 1.5) {
      const z = 7.6 + A.R() * 1.5;
      if (A.R() < 0.55) A.flowers(x, z, { n: 4, spread: 0.55 });
      else A.tuft(x, z, { s: 1 + A.R() * 0.6 });
    }
    A.scatter({ x0: -48, x1: 48, z0: 9.5, z1: 32, density: 0.5, mix: [0, 0.8, 0.2], flowers: 24 });
    A.clouds(6, { x0: -95, x1: 95, z0: -130, z1: -60, y: [17, 27] });
    A.done();
  }

  /** Build the vehicles for this round: the truck on the right, the crew chain on the left. */
  setupRound() {
    for (const o of [...this.rig.children]) this.rig.remove(o);
    const solo = this.rounds[this.round];
    this.solo = this.players.find((x) => x.p === solo);
    this.team = this.players.filter((x) => x !== this.solo);
    this.x = 0;
    this.v = 0;
    for (const pl of this.players) {
      pl.charge = this.duel || pl === this.solo ? 0.3 : 0;
      pl.winchT = 0;
      pl.rate = 0;
    }
    if (this.ctx.sim) return;
    const truck = buildTruck(solo.color);
    truck.position.set(6.2, 0, 0);
    this.rig.add(truck);
    this.truck = truck;
    const tag = makeLabel(solo.name, solo.car?.primary || solo.color, 1.3);
    tag.position.set(6.2, 3.5, 0);
    this.rig.add(tag);
    // Hitched nose-to-tail behind the stuck car; a big crew pulls in a staggered double file
    const stagger = this.team.length >= 3;
    let rear = -2.7;
    this.chain = this.team.map((pl, i) => {
      const car = createCar(pl.p, { label: true, labelScale: 1.15 });
      car.rotation.y = -Math.PI / 2; // facing away, pulling left
      const len = carLength(car);
      const x = rear - 0.5 - len / 2;
      car.position.set(x, 0, stagger ? (i % 2 ? -1.15 : 1.15) : 0);
      rear = stagger ? x - len * 0.12 : x - len / 2;
      this.rig.add(car);
      return car;
    });
    this.span = { min: Math.min(-4, ...this.chain.map((c) => c.position.x - carLength(c) / 2)), max: 9 };
    this.paintSides();
    // the stuck car (a sorry-looking grey one) sits at the front of the chain
    const stuck = createCar({ id: 'stuck', name: '', color: '#8e8a86', car: { primary: '#8e8a86', accent: '#5a5652', type: 'estate', number: 0, tyre: 'hard', helmet: '#8e8a86', livery: 'plain' } }, { label: false });
    stuck.position.set(-0.6, 0, 0);
    stuck.rotation.y = Math.PI / 2;
    stuck.rotation.z = 0.06;
    this.rig.add(stuck);
    this.stuck = stuck;
  }

  /** Fit the whole rig (truck to the last crew car) across the screen, drifting a little with the rope. */
  frameCamera(x, o = { x: 0, y: 0, z: 0 }) {
    const { min, max } = this.span;
    const cx = (min + max) / 2 + x * 0.3;
    const half = (max - min) / 2 + 2.5;
    const d = Math.max(14, half / (Math.tan((this.camera.fov * Math.PI) / 360) * (this.camera.aspect || 16 / 9)));
    this.camera.position.set(cx + o.x, 3.2 + d * 0.16 + o.y, d + o.z);
    this.camera.lookAt(cx, 0.6, -0.6);
  }

  /** Crew side in ivory (or the duelling player's colour), truck side in the driver's colour. */
  paintSides() {
    if (!this.sides) return;
    const truckCol = this.solo.p.color;
    const crewCol = this.duel ? this.team[0].p.color : CREW_COLOR;
    this.sideColors = { crew: crewCol, truck: truckCol };
    const ink = (hex) => (new THREE.Color(hex).getHSL({}).l > 0.62 ? palette.carbon[900] : '#fff');
    for (const [key, col, text] of [
      ['CREW', crewCol, this.duel ? this.team[0].p.name.toUpperCase() : 'CREW'],
      ['TRUCK', truckCol, 'TRUCK'],
    ]) {
      this.sides[key].line.material.color.set(col);
      this.sides[key].sign.userData.draw(text, { bg: col, fg: ink(col) });
    }
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl) {
    const solo = pl === this.solo;
    const hasWinch = this.duel || solo;
    let text = '';
    if (this.phase === 'intro') text = solo ? 'You’re in the tow truck! Pull them out!' : `${this.solo ? esc(this.solo.p.name) : ''} has the truck. Team up and pull!`;
    else if (this.phase === 'pull') text = hasWinch ? (pl.charge >= 1 ? 'WINCH READY!' : 'Heave! Left, right, left…') : 'Heave! Left, right, left…';
    else if (this.phase === 'result') text = pl.lastText || '';
    return {
      screen: 'mg',
      controls: 'tug',
      name: 'Tow Truck Tug',
      role: solo ? 'solo' : 'team',
      winch: hasWinch,
      charge: Math.round(Math.min(1, pl.charge) * 10) / 10,
      winching: pl.winchT > 0,
      text,
      rev: `${this.round}-${solo ? 's' : 't'}`,
    };
  }

  view(p) {
    return this.phoneView(this.players.find((x) => x.p === p));
  }

  syncAll() {
    for (const pl of this.players) this.ctx.setView(pl.p, this.phoneView(pl));
  }

  input(p, msg) {
    const pl = this.players.find((x) => x.p === p);
    if (!pl || this.phase !== 'pull') return;
    if (msg.t === 'tap') {
      const n = Math.max(0, Math.min(12, Number(msg.n) || 0));
      pl.pend += n;
      pl.taps += n;
    } else if (msg.t === 'winch') {
      if ((this.duel || pl === this.solo) && pl.charge >= 1 && pl.winchT <= 0) {
        pl.charge = 0;
        pl.winchT = this.T.winchTime;
        pl.winches++;
        this.stats.winches++;
        this.ctx.sfx.rev?.();
        this.shake.kick(0.35);
        this.ctx.float(new THREE.Vector3(this.duel && pl !== this.solo ? -4 : 6.2, 3, 0), 'WINCH!', palette.gold[300]);
        this.ctx.setView(p, this.phoneView(pl));
      }
    }
  }

  // ------------------------------------------------------------------ flow

  async play() {
    const { engine, sfx, hud } = this.ctx;
    this.running = true;
    for (this.round = 0; this.round < this.rounds.length; this.round++) {
      this.setupRound();
      this.phase = 'intro';
      this.syncAll();
      this.hud();
      hud.countdown(this.duel ? `ROUND ${this.round + 1}` : `${this.solo.p.name.toUpperCase()} vs ALL`);
      sfx.whoosh();
      await engine.wait(1.6);
      hud.countdown('HEAVE!');
      sfx.gun?.();
      this.phase = 'pull';
      this.pullAt = engine.time;
      this.syncAll();
      let lastSync = 0;
      let lastLeader = 0;
      const off = engine.onUpdate((dt) => this.stepPull(dt));
      while (Math.abs(this.x) < this.T.win && engine.time - this.pullAt < this.T.roundTime) {
        await engine.wait(0.05);
        if (engine.time - this.pullAt > 0.7) hud.countdown('');
        const lead = Math.sign(this.x);
        if (lead && lead !== lastLeader) {
          if (lastLeader) this.stats.flips++;
          lastLeader = lead;
        }
        if (engine.time - lastSync > 0.25) {
          lastSync = engine.time;
          this.syncAll();
        }
        this.hud();
      }
      off();
      // Who won the round?
      this.phase = 'result';
      const soloWon = this.x >= this.T.win || (Math.abs(this.x) < this.T.win && this.x > 0.25);
      const teamWon = this.x <= -this.T.win || (Math.abs(this.x) < this.T.win && this.x < -0.25);
      this.stats.margins.push(this.x);
      if (soloWon) {
        this.stats.soloWins++;
        this.solo.points += SOLO_PTS;
        this.solo.roundsWon++;
        hud.countdown(this.duel ? `${this.solo.p.name.toUpperCase()} WINS!` : 'TRUCK WINS!');
        sfx.fanfare();
        this.confetti.burst({ x: 6.2, y: 3, z: 0 }, [this.solo.p.color, palette.gold[400], palette.ivory], 60);
      } else if (teamWon) {
        this.stats.teamWins++;
        for (const pl of this.team) {
          pl.points += this.duel ? SOLO_PTS : TEAM_PTS;
          pl.roundsWon++;
        }
        hud.countdown(this.duel ? `${this.team[0].p.name.toUpperCase()} WINS!` : 'CREW WINS!');
        sfx.fanfare();
        this.confetti.burst({ x: -4, y: 3, z: 0 }, this.team.map((pl) => pl.p.color).concat(palette.gold[400]), 60);
      } else {
        this.stats.draws++;
        hud.countdown('DEAD HEAT!');
        sfx.lose();
      }
      for (const pl of this.players) {
        const mine = pl === this.solo ? soloWon : teamWon;
        pl.lastText = soloWon || teamWon ? (mine ? 'You won the round!' : 'Pulled over the line!') : 'Dead heat!';
      }
      this.syncAll();
      this.hud();
      await engine.wait(1.7);
      hud.countdown('');
    }
    this.running = false;
    this.phase = 'end';
    return rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        // ties go to whoever is behind on the board, like the truck picks
        value: pl.points * 1000 - (pl.p.trophies ?? 0) * 100 - Math.min(99, pl.p.coins ?? 0),
        label: `${pl.points} pts · ${pl.roundsWon} round${pl.roundsWon === 1 ? '' : 's'} won${this.players.some((o) => o !== pl && o.points === pl.points) ? ' · tie → underdog' : ''}`,
      })),
      true,
    );
  }

  stepPull(dt) {
    const T = this.T;
    // heave rate per player, smoothed over about half a second
    const decay = Math.exp(-dt / 0.5);
    for (const pl of this.players) {
      pl.rate = pl.rate * decay + pl.pend / 0.5;
      pl.pend = 0;
      if (this.duel || pl === this.solo) {
        if (pl.winchT > 0) pl.winchT = Math.max(0, pl.winchT - dt);
        else pl.charge = Math.min(1, pl.charge + dt / T.winchCharge);
      }
    }
    // The truck's engine does part of the work, so the driver's taps matter a bit less
    const force = (pl, solo) => (solo && !this.duel ? T.engine * Math.min(1, pl.rate / 2) + pl.rate * T.soloK : pl.rate) * (pl.winchT > 0 ? T.winchMul : 1);
    const fSolo = force(this.solo, true);
    const m = this.team.length;
    const fTeam = this.duel ? force(this.team[0], false) : (this.team.reduce((a, pl) => a + pl.rate, 0) / m) * (1 + T.teamExtra * (m - 1));
    const target = (fSolo - fTeam) * T.gain;
    this.v += (target - this.v) * Math.min(1, dt * 3);
    this.x += this.v * dt;
    this.effort = { solo: fSolo, team: fTeam };
  }

  hud() {
    const W = this.T.win;
    const pct = ((Math.max(-W, Math.min(W, this.x)) + W) / (2 * W)) * 100;
    const left = this.phase === 'pull' ? Math.max(0, this.T.roundTime - (this.ctx.engine.time - this.pullAt)) : null;
    const soloName = this.solo ? esc(this.solo.p.name) : '';
    const teamName = this.duel ? esc(this.team?.[0]?.p.name || '') : 'CREW';
    this.ctx.hud.mg(`
      <div class="mg-big"><small>ROUND ${this.round + 1} OF ${this.rounds.length}${left != null ? ` · ${Math.ceil(left)}s` : ''}</small>${teamName} <span class="tug-vs">vs</span> ${soloName}</div>
      <div class="tug-meter" style="--crew:${this.sideColors?.crew || CREW_COLOR};--truck:${this.sideColors?.truck || this.solo?.p.color || palette.flag.red}"><span class="tug-crew">${teamName}</span><i style="left:${pct.toFixed(1)}%"></i><span class="tug-truck">${soloName} 🚚</span></div>
      <div class="mg-scores">${[...this.players]
        .sort((a, b) => b.points - a.points)
        .map((pl) => `<div class="mg-score" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}${pl === this.solo ? ' 🚚' : ''}</span><b>${pl.points}</b></div>`)
        .join('')}</div>`);
  }

  animate(dt, t) {
    const x = this.x;
    this.rig.position.x = x;
    this.frameCamera(x, this.shake.offset(dt));
    if (this.chain) {
      const strain = this.phase === 'pull' ? 1 : 0;
      this.chain.forEach((c, i) => {
        c.userData.tick?.(dt, t);
        if (c.userData.state) c.userData.state.moving = strain * Math.min(1, (this.team[i]?.rate || 0) / 6);
        c.rotation.z = Math.sin(t * 18 + i) * 0.02 * strain;
        if (strain && Math.random() < dt * (this.team[i]?.rate || 0) * 2) this.fx.emit({ pos: { x: c.position.x + x - 1, y: 0.2, z: 0 }, vel: { x: -2, y: 1.5, z: 0 }, spread: 1, color: '#c8b28d', size: 0.5, grow: 1.5, life: 0.6 });
      });
    }
    if (this.truck) {
      const wt = this.solo?.winchT > 0;
      this.truck.userData.drum.rotation.z += dt * (wt ? 14 : 3) * (this.phase === 'pull' ? 1 : 0);
      if (this.phase === 'pull' && Math.random() < dt * (wt ? 40 : 8)) this.fx.emit({ pos: { x: this.truck.position.x + x - 1.2, y: 3.2, z: -0.6 }, vel: { x: -0.5, y: 2, z: 0 }, spread: 0.4, color: wt ? '#2c2a2e' : '#8a8790', size: 0.5, grow: 2.5, life: 1 });
      this.truck.rotation.z = Math.sin(t * 25) * 0.008 * (this.phase === 'pull' ? 1 : 0);
    }
    if (this.rope && this.truck && this.stuck) {
      const a = new THREE.Vector3(this.truck.position.x + x - 2.2, 1.6, 0);
      const b = new THREE.Vector3(this.stuck.position.x + x + 1.4, 0.5, 0);
      const pos = this.ropeGeo.attributes.position;
      const sag = this.phase === 'pull' ? 0.05 : 0.6;
      for (let i = 0; i < pos.count; i++) {
        const u = i / (pos.count - 1);
        pos.setXYZ(i, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * sag, 0);
      }
      pos.needsUpdate = true;
      const mx = (a.x + b.x) / 2;
      this.flag.position.set(mx, (a.y + b.y) / 2 + 0.3, 0);
      this.flag.children[0].rotation.y = Math.sin(t * 8) * 0.3;
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return { scores: Object.fromEntries(this.players.map((pl) => [pl.p.id, pl.points + (pl === this.solo ? Math.max(0, this.x) : Math.max(0, -this.x)) * 0.05])), out: [] };
  }

  labExtra() {
    return { ...this.stats, duel: this.duel };
  }

  dispose() {
    this.offAnim?.();
  }
}

/** A chunky tow truck: cab, flatbed, boom with a winch drum, in the driver's colour. */
function buildTruck(color) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2a2326', roughness: 0.7 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d7d9dd', metalness: 0.9, roughness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: '#9fd0ff', metalness: 0.2, roughness: 0.1 });
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2, 1.8, 2.1), paint);
  cab.position.set(1.4, 1.6, 0);
  cab.castShadow = true;
  g.add(cab);
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 1.8), glass);
  win.position.set(2.42, 1.95, 0);
  g.add(win);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.5, 2.2), dark);
  bed.position.set(-1.2, 0.95, 0);
  bed.castShadow = true;
  g.add(bed);
  const boom = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: palette.flag.yellow }));
  boom.position.set(-1.6, 2.0, 0);
  boom.rotation.z = -0.35;
  g.add(boom);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 12), chrome);
  drum.rotation.x = Math.PI / 2;
  drum.position.set(-0.3, 1.5, 0);
  g.add(drum);
  g.userData.drum = drum;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.25, 1.8), new THREE.MeshStandardMaterial({ color: '#ff9f1a', emissive: '#ff7a00', emissiveIntensity: 0.8 }));
  bar.position.set(1.4, 2.6, 0);
  g.add(bar);
  for (const [x, z] of [
    [1.5, 1.05],
    [1.5, -1.05],
    [-1.6, 1.05],
    [-1.6, -1.05],
  ]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.45, 16), dark);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.55, z);
    w.castShadow = true;
    g.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.47, 10), chrome);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(x, 0.55, z);
    g.add(hub);
  }
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 8), chrome);
  stack.position.set(0.3, 2.4, -0.8);
  g.add(stack);
  return g;
}

/** Bot: heaves at a skill-dependent rate, tires a little, and fires the winch when it's ready. */
function bot(game, p, skill, rng) {
  let acc = 0;
  let winchAt = null;
  const base = 4.6 + skill * 3.4;
  return {
    step(dt, t, view, send) {
      if (game.phase !== 'pull') {
        acc = 0;
        winchAt = null;
        return;
      }
      const into = t - game.pullAt;
      const tired = Math.max(0.7, 1 - into * 0.02 * (1 - skill));
      const rate = base * tired * (0.85 + rng() * 0.3);
      acc += rate * dt;
      if (acc >= 1) {
        const n = Math.floor(acc);
        acc -= n;
        send({ t: 'tap', n });
      }
      const pl = game.players.find((x) => x.p === p);
      const winchy = game.duel || pl === game.solo;
      if (winchy && pl.charge >= 1) {
        if (winchAt == null) winchAt = t + 0.2 + (1 - skill) * 1.2 + rng() * 0.4;
        if (t >= winchAt) {
          winchAt = null;
          send({ t: 'winch' });
        }
      }
    },
  };
}

export default {
  id: 'tow-tug',
  name: 'Tow Truck Tug',
  ownStart: false,
  howTo:
    'One driver in the tow truck, everyone else hitched to the car stuck in the gravel. Tap LEFT and RIGHT in turn to heave. The truck has a WINCH that charges up for a huge pull, so use it well! Drag the rope flag over your line to win the round. The truck wins big; the crew shares smaller points. Tied on points? Whoever is behind on the board takes it.',
  controlsText: 'Alternate LEFT and RIGHT to heave · WINCH when it’s charged',
  create: (ctx) => new TowTug(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra && !r.extra.duel);
    const sw = ok.reduce((a, r) => a + r.extra.soloWins, 0);
    const tw = ok.reduce((a, r) => a + r.extra.teamWins, 0);
    const all = ok.reduce((a, r) => a + r.extra.soloWins + r.extra.teamWins + r.extra.draws, 0);
    return [
      // 1-vs-rest should be a real contest
      { name: 'truck win rate', value: sw + tw ? sw / (sw + tw) : null, lo: 0.35, hi: 0.55, softLo: 0.15, softHi: 0.75, weight: 2 },
      { name: 'dead heats', value: all ? ok.reduce((a, r) => a + r.extra.draws, 0) / all : null, lo: 0, hi: 0.1, softHi: 0.3, weight: 0.5 },
      { name: 'swings/round', value: records.filter((r) => r.extra).length ? records.filter((r) => r.extra).reduce((a, r) => a + r.extra.flips / Math.max(1, r.extra.margins.length), 0) / records.filter((r) => r.extra).length : null, lo: 0.3, hi: 2, softLo: 0, softHi: 4, weight: 0.5 },
    ];
  },
  labGoals: { duration: [25, 55] },
};
