import * as THREE from 'three';
import { makeScene, rankBy, makeConfetti, makeParticles, addGrass, textSign } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { Arena } from './arena.js';

// lab:tuning:start
const TUNING = {
  corners: 3,
  drawTime: 16,
  aLat: 15,
  accel: 9,
  brake: 17,
  vGravel: 9,
};
// lab:tuning:end
const RANGES = { corners: [2, 4], drawTime: [10, 22], aLat: [9, 22], accel: [5, 14], brake: [10, 24], vGravel: [5, 14] };

const BOX = 64; // metres covered by the phone's square
const WIDTH = 9;
const DS = 0.5;
const V_TOP = 48;
const V_START = 20;
const POINTS = [5, 3, 2, 1, 0, 0];

/** Corner templates: control points in metres, the car enters at the bottom going "up" (-z). */
const CORNERS = {
  hairpin: { name: 'The Hairpin', pts: [[-12, 30], [-12, 6], [-11, -8], [-6, -16], [0, -18], [6, -16], [11, -8], [12, 6], [12, 30]] },
  chicane: { name: 'The Chicane', pts: [[2, 31], [2, 14], [-4, 6], [-12, 0], [-10, -6], [0, -10], [6, -16], [4, -24], [0, -31]] },
  sweeper: { name: 'The Sweeper', pts: [[-22, 30], [-22, 12], [-20, 0], [-12, -12], [0, -19], [12, -21], [31, -21]] },
  esses: { name: 'The Esses', pts: [[-14, 31], [-14, 18], [-6, 10], [6, 8], [12, 0], [6, -8], [-6, -10], [-12, -18], [-12, -31]] },
  kink: { name: 'Double Apex', pts: [[-18, 31], [-18, 14], [-16, 2], [-8, -6], [4, -8], [14, -10], [18, -18], [18, -31]] },
};

/** Sample a smooth centre line every DS metres. */
function centreLine(def) {
  const curve = new THREE.CatmullRomCurve3(def.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const len = curve.getLength();
  const n = Math.ceil(len / DS);
  return curve.getSpacedPoints(n).map((p) => ({ x: p.x, z: p.z }));
}

function normals(pts) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    return { x: -dz / l, z: dx / l };
  });
}

/** Re-sample any polyline every DS metres. */
function resample(pts) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    let d = DS - carry;
    while (d <= seg) {
      const u = d / seg;
      out.push({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u });
      d += DS;
    }
    carry = seg - (d - DS);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.z - out[out.length - 1].z) > 0.1) out.push(last);
  return out;
}

/**
 * Drive a line: speed limited by cornering grip, acceleration and braking, and gravel when
 * you leave the track. Returns { time, cum (time at each sample), pts, off (fraction off track) }.
 */
export function driveLine(raw, corner, T) {
  if (!raw || raw.length < 2) return null;
  let pts = resample(raw);
  // a light smooth to forgive finger wobble
  const sm = pts.map((p, i) => {
    let x = 0;
    let z = 0;
    let k = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(pts.length - 1, i + 3); j++) {
      x += pts[j].x;
      z += pts[j].z;
      k++;
    }
    return { x: x / k, z: z / k };
  });
  sm[0] = pts[0];
  sm[sm.length - 1] = pts[pts.length - 1];
  pts = sm;
  const c = corner.centre;
  const n = pts.length;
  const vmax = new Float64Array(n);
  let offN = 0;
  let hint = 0;
  for (let i = 0; i < n; i++) {
    // distance to the centre line (search near the last match)
    let best = 1e9;
    let bi = hint;
    for (let j = Math.max(0, hint - 40); j < Math.min(c.length, hint + 80); j++) {
      const d = (c[j].x - pts[i].x) ** 2 + (c[j].z - pts[i].z) ** 2;
      if (d < best) {
        best = d;
        bi = j;
      }
    }
    if (best > 400) {
      for (let j = 0; j < c.length; j++) {
        const d = (c[j].x - pts[i].x) ** 2 + (c[j].z - pts[i].z) ** 2;
        if (d < best) {
          best = d;
          bi = j;
        }
      }
    }
    hint = bi;
    const off = Math.sqrt(best) > WIDTH / 2 + 0.6;
    if (off) offN++;
    const a = pts[Math.max(0, i - 3)];
    const b = pts[i];
    const d2 = pts[Math.min(n - 1, i + 3)];
    // curvature from the circle through three points
    const ab = Math.hypot(b.x - a.x, b.z - a.z);
    const bc = Math.hypot(d2.x - b.x, d2.z - b.z);
    const ca = Math.hypot(a.x - d2.x, a.z - d2.z);
    const cross = Math.abs((b.x - a.x) * (d2.z - a.z) - (b.z - a.z) * (d2.x - a.x));
    const k = ab * bc * ca > 1e-6 ? (2 * cross) / (ab * bc * ca) : 0;
    let v = Math.min(V_TOP, Math.sqrt(T.aLat / Math.max(k, 1e-4)));
    if (off) v = Math.min(v, T.vGravel);
    vmax[i] = v;
  }
  const v = new Float64Array(n);
  v[0] = Math.min(vmax[0], V_START);
  for (let i = 1; i < n; i++) v[i] = Math.min(vmax[i], Math.sqrt(v[i - 1] ** 2 + 2 * T.accel * DS));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * T.brake * DS));
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const ds = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    cum[i] = cum[i - 1] + ds / Math.max(1, (v[i] + v[i - 1]) / 2);
  }
  return { time: cum[n - 1], cum, pts, v, off: offN / n };
}

/** Build everything about a corner: centre line, edges in phone space, and the ideal line. */
function buildCorner(id, T) {
  const def = CORNERS[id];
  const centre = centreLine(def);
  const nrm = normals(centre);
  const edge = (s) => centre.map((p, i) => ({ x: p.x + nrm[i].x * s * WIDTH / 2, z: p.z + nrm[i].z * s * WIDTH / 2 }));
  const left = edge(1);
  const right = edge(-1);
  const toPhone = (p) => [Math.round((p.x / BOX + 0.5) * 1000) / 1000, Math.round((p.z / BOX + 0.5) * 1000) / 1000];
  const corner = { id, name: def.name, centre, nrm, left, right };
  const thin = (arr) => arr.filter((_, i) => i % 4 === 0 || i === arr.length - 1).map(toPhone);
  corner.track = {
    outer: thin(left),
    inner: thin(right),
    start: [toPhone(left[0]), toPhone(right[0])],
    finish: [toPhone(left[left.length - 1]), toPhone(right[right.length - 1])],
  };
  corner.ideal = optimise(corner, T);
  return corner;
}

/** Offsets at a few control points, smoothly interpolated, give a line. */
function lineFromOffsets(corner, offs) {
  const c = corner.centre;
  const K = offs.length;
  const lim = WIDTH / 2 - 0.9;
  return c.map((p, i) => {
    const u = (i / (c.length - 1)) * (K - 1);
    const k = Math.floor(u);
    const f = u - k;
    const p0 = offs[Math.max(0, k - 1)];
    const p1 = offs[k];
    const p2 = offs[Math.min(K - 1, k + 1)];
    const p3 = offs[Math.min(K - 1, k + 2)];
    // Catmull-Rom on the offsets
    const o = 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
    const oc = Math.max(-lim * 1.6, Math.min(lim * 1.6, o));
    return { x: p.x + corner.nrm[i].x * oc, z: p.z + corner.nrm[i].z * oc };
  });
}

/** A quick (1+1) evolution strategy for the fastest line: the "ideal line" bots aim for. */
function optimise(corner, T) {
  const K = 11;
  const lim = WIDTH / 2 - 0.9;
  let best = new Array(K).fill(0);
  let bestT = driveLine(lineFromOffsets(corner, best), corner, T).time;
  let sigma = 2;
  let s = 12345;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  for (let it = 0; it < 260; it++) {
    const cand = best.map((o, i) => (i === 0 || i === K - 1 ? 0 : Math.max(-lim, Math.min(lim, o + gauss() * sigma))));
    const t = driveLine(lineFromOffsets(corner, cand), corner, T).time;
    if (t < bestT) {
      best = cand;
      bestT = t;
      sigma *= 1.15;
    } else sigma *= 0.97;
    sigma = Math.max(0.15, Math.min(3, sigma));
  }
  return { offs: best, time: bestT };
}

/**
 * Racing Line: a corner appears; everyone draws their line through it on their phone. Then
 * the lines race as ghost cars: corner speed comes from how smooth and wide your line is,
 * cutting across the grass sends you through the gravel. Fastest ghost wins each corner.
 */
class RacingLine {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const ids = Object.keys(CORNERS).sort(() => Math.random() - 0.5).slice(0, this.T.corners);
    this.corners = ids.map((id) => buildCorner(id, this.T));
    this.k = -1;
    this.phase = 'intro';
    this.players = ctx.players.map((p) => ({ p, points: 0, total: 0, line: null, res: null, wins: 0, dnf: 0 }));
    const { scene, camera, lights } = makeScene({ shadowSize: 40 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(-20, 40, 10);
    if (!ctx.sim) {
      addGrass(scene);
      dressCircuit(scene);
    }
    this.set = new THREE.Group();
    scene.add(this.set);
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 200 });
    this.ghosts = [];
    // The whole 64 m square fits between the side panels, start gate clear of the HUD
    camera.position.set(0, 79, 33.2);
    camera.lookAt(0, 0, 0.5);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  get corner() {
    return this.corners[this.k];
  }

  buildSet(corner) {
    for (const o of [...this.set.children]) this.set.remove(o);
    this.ghosts = [];
    this.setArena?.drop();
    if (this.ctx.sim) return;
    this.setArena = dressCorner(this.scene, this.set, corner);
    const strip = (a, b, color, y) => {
      const pos = [];
      for (let i = 0; i < a.length - 1; i++) {
        pos.push(a[i].x, y, a[i].z, b[i].x, y, b[i].z, a[i + 1].x, y, a[i + 1].z);
        pos.push(b[i].x, y, b[i].z, b[i + 1].x, y, b[i + 1].z, a[i + 1].x, y, a[i + 1].z);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }));
      m.receiveShadow = true;
      return m;
    };
    const off = (s) => corner.centre.map((p, i) => ({ x: p.x + corner.nrm[i].x * s, z: p.z + corner.nrm[i].z * s }));
    // gravel either side, kerbs, then tarmac
    this.set.add(strip(off(WIDTH / 2 + 5), off(-WIDTH / 2 - 5), '#c9b48f', 0.02));
    this.set.add(strip(off(WIDTH / 2 + 0.7), off(-WIDTH / 2 - 0.7), '#e5333f', 0.03));
    this.set.add(strip(off(WIDTH / 2), off(-WIDTH / 2), '#3c3c42', 0.04));
    // white kerb stripes
    for (const side of [1, -1]) {
      const e = off(side * (WIDTH / 2 + 0.35));
      for (let i = 0; i < e.length - 3; i += 6) {
        const seg = strip(off(side * (WIDTH / 2 + 0.7)).slice(i, i + 3), off(side * WIDTH / 2).slice(i, i + 3), '#f4f1ec', 0.035);
        this.set.add(seg);
      }
    }
    const gate = (i, color, text) => {
      const a = corner.left[i];
      const b = corner.right[i];
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(a.x - b.x, a.z - b.z), 0.05, 0.6), new THREE.MeshBasicMaterial({ color }));
      m.position.set((a.x + b.x) / 2, 0.06, (a.z + b.z) / 2);
      m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      this.set.add(m);
      const s = textSign(text, { w: 6, h: 1.5, bg: color, fg: color === '#f4f1ec' ? '#151112' : '#fff', px: 512 });
      s.rotation.x = -Math.PI / 2;
      const c = corner.centre;
      const j = i === 0 ? 1 : c.length - 2;
      const dx = c[i].x - c[j].x;
      const dz = c[i].z - c[j].z;
      const l = Math.hypot(dx, dz) || 1;
      s.position.set(c[i].x + (dx / l) * 3, 0.08, c[i].z + (dz / l) * 3);
      this.set.add(s);
    };
    gate(0, palette.flag.green, 'START');
    gate(corner.centre.length - 1, '#f4f1ec', 'FINISH');
    // tyre stacks on the outside of the apex
    const tyreMat = new THREE.MeshStandardMaterial({ color: '#1c1b1f', roughness: 0.8 });
    for (let i = 10; i < corner.centre.length - 10; i += 14) {
      for (const side of [1, -1]) {
        const p = off(side * (WIDTH / 2 + 6))[i];
        const ty = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.9, 12), tyreMat);
        ty.position.set(p.x, 0.45, p.z);
        this.set.add(ty);
      }
    }
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl) {
    const c = this.corner;
    if (!c) return { screen: 'mg', controls: 'draw', name: 'Racing Line', k: 0, phase: 'watch', track: CORNER_EMPTY, text: 'Get ready…', rev: 'wait' };
    let text = '';
    if (this.phase === 'draw') text = pl.line ? 'Line sent! Waiting for the others…' : `${c.name}: draw from START to FINISH`;
    else if (this.phase === 'watch') text = 'Watch the ghosts race!';
    else if (this.phase === 'result') text = pl.res ? (pl.res.dnf ? 'Didn’t finish!' : `${pl.res.time.toFixed(2)}s · P${pl.res.place + 1}`) : '';
    return { screen: 'mg', controls: 'draw', name: 'Racing Line', k: c ? this.k + 1 : 0, phase: this.phase === 'draw' ? (pl.line ? 'sent' : 'draw') : 'watch', track: c.track, text, rev: `k${this.k}` };
  }

  view(p) {
    return this.phoneView(this.players.find((x) => x.p === p));
  }

  syncAll() {
    for (const pl of this.players) this.ctx.setView(pl.p, this.phoneView(pl));
  }

  input(p, msg) {
    if (msg.t !== 'line' || this.phase !== 'draw' || msg.k !== this.k + 1) return;
    const pl = this.players.find((x) => x.p === p);
    if (!pl || pl.line || !Array.isArray(msg.pts)) return;
    const pts = msg.pts
      .slice(0, 400)
      .map((q) => (Array.isArray(q) ? { x: (Number(q[0]) - 0.5) * BOX, z: (Number(q[1]) - 0.5) * BOX } : null))
      .filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z));
    if (pts.length < 2) return;
    pl.line = pts;
    this.ctx.sfx.click();
    this.ctx.setView(p, this.phoneView(pl));
  }

  /** Score a submitted line: it must leave from the start and reach the finish. */
  judge(pl) {
    const c = this.corner;
    if (!pl.line) return { dnf: true, why: 'No line' };
    const s0 = c.centre[0];
    const f0 = c.centre[c.centre.length - 1];
    const pts = [...pl.line];
    const near = (p, q, r) => Math.hypot(p.x - q.x, p.z - q.z) < r;
    if (!near(pts[pts.length - 1], f0, 12)) return { dnf: true, why: 'Missed the finish' };
    if (!near(pts[0], s0, 12)) pts.unshift(s0);
    pts.push(f0);
    const r = driveLine(pts, c, this.T);
    return r ? { ...r, dnf: false } : { dnf: true, why: 'No line' };
  }

  // ------------------------------------------------------------------ flow

  async play() {
    const { engine, sfx, hud } = this.ctx;
    this.running = true;
    for (this.k = 0; this.k < this.corners.length; this.k++) {
      const c = this.corner;
      for (const pl of this.players) {
        pl.line = null;
        pl.res = null;
      }
      this.buildSet(c);
      this.phase = 'draw';
      this.drawAt = engine.time;
      this.syncAll();
      hud.countdown(c.name.toUpperCase());
      sfx.whoosh();
      while (engine.time - this.drawAt < this.T.drawTime && !this.players.every((pl) => pl.line)) {
        this.hud();
        await engine.wait(0.1);
        if (engine.time - this.drawAt > 1.2) hud.countdown('');
      }
      hud.countdown('');
      // Race the ghosts
      this.phase = 'watch';
      for (const pl of this.players) pl.res = this.judge(pl);
      const finishers = this.players.filter((pl) => !pl.res.dnf);
      const ranked = rankBy(this.players.map((pl) => ({ id: pl.p.id, value: pl.res.dnf ? 1e6 : pl.res.time })), false);
      for (const pl of this.players) {
        pl.res.place = ranked.find((r) => r.id === pl.p.id).place;
        const score = pl.res.dnf ? 0 : POINTS[pl.res.place] ?? 0;
        pl.points += score;
        pl.res.score = score;
        pl.total += pl.res.dnf ? 30 : pl.res.time;
        if (pl.res.dnf) pl.dnf++;
        if (!pl.res.dnf && pl.res.place === 0) pl.wins++;
      }
      this.syncAll();
      this.spawnGhosts();
      sfx.gun?.();
      this.raceT = 0;
      const longest = Math.min(14, Math.max(3, ...finishers.map((pl) => pl.res.time)) + 0.8);
      while (this.raceT < longest) {
        this.hud();
        await engine.wait(0.1);
      }
      this.phase = 'result';
      this.showIdeal();
      this.syncAll();
      this.hud();
      sfx.fanfare();
      await engine.wait(2.8);
    }
    this.running = false;
    this.phase = 'end';
    return rankBy(
      this.players.map((pl) => ({
        id: pl.p.id,
        value: pl.points * 1000 - pl.total,
        label: `${pl.points} pts${pl.wins ? ` · ${pl.wins} fastest` : ''}${pl.dnf ? ` · ${pl.dnf} DNF` : ''}`,
      })),
      true,
    );
  }

  spawnGhosts() {
    if (this.ctx.sim) return;
    this.ghosts = this.players.map((pl) => {
      const car = createCar(pl.p, { label: true, labelScale: 2.2 });
      car.scale.setScalar(1.6);
      this.set.add(car);
      let line = null;
      if (pl.res && pl.res.pts && pl.res.pts.length) {
        const pos = pl.res.pts.map((p) => new THREE.Vector3(p.x, 0.12, p.z));
        line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pos), new THREE.LineBasicMaterial({ color: pl.p.color, transparent: true, opacity: 0.85 }));
        this.set.add(line);
      } else if (pl.line) {
        const pos = pl.line.map((p) => new THREE.Vector3(p.x, 0.12, p.z));
        line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pos), new THREE.LineDashedMaterial({ color: pl.p.color, dashSize: 1, gapSize: 1 }));
        line.computeLineDistances();
        this.set.add(line);
      }
      car.visible = !pl.res.dnf;
      return { pl, car, done: false };
    });
  }

  showIdeal() {
    if (this.ctx.sim) return;
    const c = this.corner;
    const pts = lineFromOffsets(c, c.ideal.offs).map((p) => new THREE.Vector3(p.x, 0.14, p.z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: palette.gold[300], dashSize: 0.8, gapSize: 0.6 }));
    line.computeLineDistances();
    this.set.add(line);
  }

  hud() {
    const c = this.corner;
    if (!c) return;
    let mid = '';
    if (this.phase === 'draw') {
      const left = Math.max(0, this.T.drawTime - (this.ctx.engine.time - this.drawAt));
      mid = `<div class="mg-timer">${Math.ceil(left)}</div><div class="mg-row">${this.players.map((pl) => `<span class="mg-score ${pl.line ? '' : 'out'}" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${pl.line ? '✓' : '✎'}</b></span>`).join('')}</div>`;
    } else {
      const order = [...this.players].sort((a, b) => (a.res?.dnf ? 1e6 : a.res?.time ?? 1e6) - (b.res?.dnf ? 1e6 : b.res?.time ?? 1e6));
      mid = `<div class="mg-row">${order
        .map((pl) => {
          const r = pl.res;
          const fin = r && !r.dnf && this.raceT >= r.time;
          const v = !r ? '' : r.dnf ? r.why : fin || this.phase === 'result' ? `${r.time.toFixed(2)}s${r.off > 0.05 ? ' · gravel!' : ''}` : '…';
          return `<span class="mg-score" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${v}${this.phase === 'result' && r?.score ? ` <em>+${r.score}</em>` : ''}</b></span>`;
        })
        .join('')}</div>${this.phase === 'result' ? `<div class="mg-note">Gold dashes: the ideal line (${c.ideal.time.toFixed(2)}s)</div>` : ''}`;
    }
    // Side panels: the track square owns the middle of the screen
    this.ctx.hud.mg(`
      <div class="rl-side rl-left">
        <div class="mg-big"><small>CORNER ${this.k + 1} OF ${this.corners.length}</small>${esc(c.name)}</div>
        ${mid}
      </div>
      <div class="rl-side rl-right">
        <div class="rl-head">Standings</div>
        <div class="mg-scores">${[...this.players]
          .sort((a, b) => b.points - a.points)
          .map((pl) => `<div class="mg-score" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${pl.points}</b></div>`)
          .join('')}</div>
      </div>`);
  }

  animate(dt, t) {
    if (this.phase === 'watch' || this.phase === 'result') this.raceT = (this.raceT ?? 0) + dt;
    for (const g of this.ghosts) {
      const r = g.pl.res;
      if (!r || r.dnf) continue;
      const tt = Math.min(this.raceT, r.time);
      // find the sample at this time
      let lo = 0;
      let hi = r.cum.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (r.cum[m] <= tt) lo = m;
        else hi = m;
      }
      const f = r.cum[hi] > r.cum[lo] ? (tt - r.cum[lo]) / (r.cum[hi] - r.cum[lo]) : 0;
      const a = r.pts[lo];
      const b = r.pts[hi];
      g.car.position.set(a.x + (b.x - a.x) * f, 0, a.z + (b.z - a.z) * f);
      g.car.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      const moving = tt < r.time;
      if (g.car.userData.state) g.car.userData.state.moving = moving ? Math.min(1, (r.v?.[lo] ?? 20) / 25) : 0;
      g.car.userData.tick?.(dt, t);
      if (moving && r.v && r.v[lo] < this.T.vGravel + 0.5 && Math.random() < dt * 20) this.fx.emit({ pos: { x: g.car.position.x, y: 0.3, z: g.car.position.z }, vel: { x: 0, y: 1.5, z: 0 }, spread: 1.4, color: '#c9b48f', size: 0.9, grow: 2, life: 0.7 });
      if (!moving && !g.done) {
        g.done = true;
        if (r.place === 0) this.confetti.burst(g.car.position.clone().setY(2), [g.pl.p.color, palette.gold[400], palette.ivory], 50);
      }
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return { scores: Object.fromEntries(this.players.map((pl) => [pl.p.id, pl.points])), out: [] };
  }

  labExtra() {
    return { dnf: this.players.reduce((a, pl) => a + pl.dnf, 0), n: this.players.length, corners: this.corners.length };
  }

  dispose() {
    this.offAnim?.();
  }
}

/**
 * The circuit around the 64 m square, seen from the helicopter: the pit building, a grandstand
 * and team tents along the top, farmland, a pond and woods down the sides.
 */
function dressCircuit(scene) {
  const A = new Arena(scene, { seed: 17 });
  const H = BOX / 2 + 3;
  A.keep(0, 0, 0);
  const outside = (x, z, r) => Math.abs(x) > H + r || Math.abs(z) > H + r;
  A.pitBuilding(-17, -H - 1.5, 0, 1, { len: 30, h: 4.6 });
  A.stand(14, -H - 1.5, 0, 1, 18);
  A.tent(31, -H - 3, -0.3, 1, { w: 4.4, d: 4 }).tent(37, -H - 6, -0.6, 1, { w: 4, d: 3.6, color: '#4b86c7' });
  A.flag(1.5, -H - 1).flag(-34, -H - 1.5, { color: '#f0c34a' }).flag(25, -H - 1, { color: '#4b86c7' });
  // farmland and woods down the sides
  A.field(-52, -16, 0.1, { w: 14, d: 22 }).field(-50, 12, -0.08, { w: 12, d: 18, crop: '#e6c35c' });
  A.barn(-46, 32, 1, -1).silo(-40, 30).haybale(-44, -2).haybale(-41.5, -5);
  for (const [x, z] of [[-57, 3], [-55, 6], [-59, 8]]) A.sheep(x, z);
  A.pond(50, 8, { rx: 7, rz: 5 }).windmill(47, -18, -1, 1);
  A.scatter({ x0: -95, x1: 95, z0: -80, z1: 60, density: 1.1, flowers: 30, free: outside });
  A.done();
}

/** Trees, bushes and flowers in the square, well clear of this corner's gravel. */
function dressCorner(scene, set, corner) {
  const A = new Arena(scene, { seed: corner.centre.length + 3, root: set });
  const pts = corner.centre.filter((_, i) => i % 3 === 0);
  const clear = WIDTH / 2 + 8.5;
  const far = (x, z, r) => pts.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > (clear + r) ** 2);
  A.scatter({ x0: -BOX / 2 + 1.5, x1: BOX / 2 - 1.5, z0: -BOX / 2 + 1.5, z1: BOX / 2 - 1.5, density: 0.9, mix: [0.45, 0.4, 0.15], flowers: 24, free: far });
  return A.done();
}

const CORNER_EMPTY = { outer: [[0.4, 1], [0.4, 0]], inner: [[0.6, 1], [0.6, 0]], start: [[0.4, 1], [0.6, 1]], finish: [[0.4, 0], [0.6, 0]] };

/** Bot: aims for the ideal line, with skill-dependent wobble and the odd corner cut. */
function bot(game, p, skill, rng) {
  let seen = -1;
  let plan = null;
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  return {
    step(dt, t, view, send) {
      if (game.phase !== 'draw') return;
      const c = game.corner;
      if (seen !== game.k) {
        seen = game.k;
        // drawing with a finger is hit and miss: quality varies a lot from corner to corner
        const e = Math.max(0, Math.min(1, 0.2 + skill * 0.6 + gauss() * 0.22));
        const q = 0.35 + 0.65 * e;
        const offs = c.ideal.offs.map((o, i) => (i === 0 || i === c.ideal.offs.length - 1 ? 0 : o * q + gauss() * (1 - e) * 1.6));
        // a careless cut across the inside now and then
        if (rng() < 0.05 + (1 - e) * 0.2) {
          const i = 2 + Math.floor(rng() * (offs.length - 4));
          offs[i] += Math.sign(offs[i] || 1) * (WIDTH * 0.55);
        }
        const line = lineFromOffsets(c, offs);
        // finger wobble
        const amp = 0.15 + (1 - e) * 0.7;
        const ph = rng() * 6;
        const pts = line
          .filter((_, i) => i % 3 === 0)
          .map((pt, i) => {
            const w = Math.sin(i * 0.5 + ph) * amp + gauss() * amp * 0.3;
            return [Math.round((pt.x / BOX + 0.5 + w / BOX) * 1000) / 1000, Math.round((pt.z / BOX + 0.5) * 1000) / 1000];
          });
        plan = { pts, at: t + 3 + (1 - e) * 5 + rng() * 3 };
      }
      if (plan && t >= plan.at) {
        send({ t: 'line', k: game.k + 1, pts: plan.pts });
        plan = null;
      }
    },
  };
}

export default {
  id: 'racing-line',
  name: 'Racing Line',
  ownStart: false,
  howTo:
    'A corner appears on your phone. Draw your racing line with your finger from START to FINISH. Then all the lines race as ghost cars! Wide, smooth lines carry more speed; wobbles slow you down and cutting across the grass sends you through the gravel. Fastest ghost scores most. Three corners.',
  controlsText: 'Draw your line through the corner',
  create: (ctx) => new RacingLine(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const d = ok.reduce((a, r) => a + r.extra.dnf / (r.extra.n * r.extra.corners), 0) / Math.max(1, ok.length);
    return [{ name: 'DNF rate', value: ok.length ? d : null, lo: 0, hi: 0.1, softHi: 0.3, weight: 0.5 }];
  },
  labGoals: { duration: [35, 80] },
};
