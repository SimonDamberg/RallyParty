import * as THREE from 'three';
import { rankBy, makeConfetti, makeParticles, makeShake, phoneLine } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { CARD, KIND, makeSet } from '../world/model/stage.js';
import { rng } from '../world/nye/util.js';
import { num, count } from '../../shared/svenska.js';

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
const HOP = 0.62; // s: a toy car's jump from the table to the start line
const LINE_UP = 1.25; // s from "everybody is ready" to the start of the race

/** Corner templates: control points in metres, the car enters at the bottom going "up" (-z). */
const CORNERS = {
  hairpin: { name: 'Hårnålen', pts: [[-12, 30], [-12, 6], [-11, -8], [-6, -16], [0, -18], [6, -16], [11, -8], [12, 6], [12, 30]] },
  chicane: { name: 'Chikanen', pts: [[2, 31], [2, 14], [-4, 6], [-12, 0], [-10, -6], [0, -10], [6, -16], [4, -24], [0, -31]] },
  sweeper: { name: 'Långkurvan', pts: [[-22, 30], [-22, 12], [-20, 0], [-12, -12], [0, -19], [12, -21], [31, -21]] },
  esses: { name: 'S-kurvorna', pts: [[-14, 31], [-14, 18], [-6, 10], [6, 8], [12, 0], [6, -8], [-6, -10], [-12, -18], [-12, -31]] },
  kink: { name: 'Dubbelkurvan', pts: [[-18, 31], [-18, 14], [-16, 2], [-8, -6], [4, -8], [14, -10], [18, -18], [18, -31]] },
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
 * the cars drive those lines: corner speed comes from how smooth and wide your line is,
 * cutting across the grass sends you through the gravel. The fastest wins each corner.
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
    const { scene, camera, stage } = makeSet({ sim: ctx.sim });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    stage.finish();
    if (!ctx.sim) this.buildPlans();
    this.layer = new THREE.Group(); // the cars and the lines of the corner on show
    scene.add(this.layer);
    if (!ctx.sim) {
      // (all of it hidden until the first lines are in, but ready: nothing has to be made just before the start)
      for (const pl of this.players) {
        pl.car = createCar(pl.p, { label: true, labelScale: 2.2 });
        pl.car.scale.setScalar(1.6);
        pl.tag = pl.car.userData.label.scale.clone();
        this.layer.add(pl.car);
      }
      const bit = [{ x: 0, z: 0 }, { x: 4, z: 0 }];
      this.wool(bit, '#ffffff');
      this.stitches(bit, '#ffffff', 2);
      this.layer.visible = false;
    }
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 200 });
    this.shake = makeShake();
    this.ghosts = [];
    // The whole 64 m square fits between the side panels, both gates clear of the HUD
    this.shot = { x: 0, z: 1, far: 89.6, elev: 1.184 };
    this.film(0);
    if (!ctx.sim) stage.put(this.corners[0].set);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  get corner() {
    return this.corners[this.k];
  }

  /** Every corner on a board of its own, and a pencil for each driver beside it. */
  buildPlans() {
    const { stage } = this;
    const colors = this.players.map((pl) => pl.p.color);
    for (const corner of this.corners) {
      const near = (x, z) => corner.centre.reduce((d, c) => Math.min(d, Math.hypot(c.x - x, c.z - z)), 1e9);
      corner.set = stage.prepare({
        box: [-64, 64, -52, 40],
        sun: { size: 46, elev: 52, target: [0, 0, -4] },
        pool: [0, 0, 62, 48],
        lens: { near: [0.7, 1], far: [0.7, 1] },
      }, () => buildPlan(stage, corner, near, colors));
    }
    // the pencils scribble until their driver's line is in
    this.pencils = this.players.map((pl, i) => {
      const m = stage.solid((p, K) => K.pencil(0, 0, 0, 0, { color: pl.p.color, len: 17, r: 0.95 }), { at: [52, TABLE, Math.max(-11, this.players.length * 4.2 - 27.8) + i * 6.6] }); // (below the standings)
      m.rotation.y = Math.PI + 0.1 * Math.sin(i * 2.4);
      m.userData.home = m.position.clone();
      return m;
    });
    // a stitch of thread, for lines that are not driven
    this.stitch = stage.stamp((p) => {
      p.ink('#ffffff', { gloss: 0.3 }).tube([[0, 0, -0.62], [0, 0.1, -0.4], [0, 0.14, 0], [0, 0.1, 0.4], [0, 0, 0.62]], (u) => 0.23 * Math.sqrt(Math.max(0.12, 1 - (2 * u - 1) ** 4)), 7);
    });
  }

  buildSet(corner) {
    this.layer.clear();
    this.layer.visible = true;
    this.ghosts = [];
    this.ideal = null;
    this.stage.put(corner.set);
    // the toy cars wait outside the picture: each takes its pencil's place when the line is in
    if (!this.ctx.sim) for (const pl of this.players) {
      this.layer.add(pl.car);
      pl.car.visible = false;
      pl.ready = 0;
    }
  }

  /** The whole plan while they draw; down among the cars while they race, and up again to compare the lines. */
  film(dt) {
    const { shot } = this;
    const to = { x: 0, z: 1, far: 89.6, elev: 1.184 };
    if (this.phase === 'watch' && this.raceT > -0.5) {
      const at = [];
      for (const g of this.ghosts) if (!g.r.none && !(g.lost > 0.8)) at.push(g.done ? g.r.pts.at(-1) : g.car.position);
      if (at.length) {
        const [xs, zs] = ['x', 'z'].map((k) => at.map((q) => q[k]));
        const [w, d] = [Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)];
        to.x = (Math.max(...xs) + Math.min(...xs)) / 2;
        to.z = (Math.max(...zs) + Math.min(...zs)) / 2;
        to.far = Math.min(89.6, Math.max(50, 34 + w * 1.7, 34 + d * 1.5));
        to.elev = 0.92 + (to.far - 50) * 0.0066;
        to.z = Math.min(to.z, 36 - to.far * 0.44); // (not a picture of the table's edge)
      }
    }
    const k = 1 - Math.exp(-dt * (this.phase === 'watch' ? 3.4 : 2.6));
    for (const key in to) shot[key] += (to[key] - shot[key]) * k;
    const { x, z, far, elev } = shot;
    const o = this.shake.offset(dt);
    this.camera.position.set(x + o.x, Math.sin(elev) * far + o.y, z + Math.cos(elev) * far);
    this.camera.lookAt(x, 0, z);
    this.stage.focus.set(x, 0, z);
  }

  /** A length of wool along the points, which can be laid out bit by bit: lay(0..1). */
  wool(points, color) {
    const N = points.length;
    const S = 7;
    const pos = new Float32Array(N * S * 3);
    const nrm = new Float32Array(N * S * 3);
    const index = [];
    for (let i = 0; i < N; i++) {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(N - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [sx, sz] = [-(b.z - a.z) / l, (b.x - a.x) / l];
      for (let k = 0; k < S; k++) {
        const w = (k / S) * Math.PI * 2;
        const r = 0.3 * (1 + 0.16 * Math.cos(w * 2 + i * 1.15)); // two strands, twisted
        const [c, u] = [Math.cos(w), Math.sin(w)];
        pos.set([points[i].x + sx * c * r, 0.3 + u * r, points[i].z + sz * c * r], (i * S + k) * 3);
        nrm.set([sx * c, u, sz * c], (i * S + k) * 3);
        if (i) {
          const [p, q] = [(i - 1) * S + k, (i - 1) * S + ((k + 1) % S)];
          index.push(p, p + S, q, q, p + S, q + S);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, this.stage.surface({ color }, { aux: false }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.lay = (f) => geo.setDrawRange(0, Math.round(f * (N - 1)) * S * 6);
    this.layer.add(mesh);
    return mesh;
  }

  /** The points as stitches; show(n) shows the first n of them. */
  stitches(points, color, step) {
    const at = [];
    let next = step / 2;
    let run = 0;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      for (; l && next <= run + l; next += step) {
        const u = (next - run) / l;
        at.push([a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u, Math.atan2(b.x - a.x, b.z - a.z)]);
      }
      run += l;
    }
    const many = this.stage.many(this.stitch, Math.max(1, at.length), { parent: this.layer });
    const o = new THREE.Object3D();
    at.forEach(([x, z, ry], i) => {
      o.position.set(x, 0.14, z);
      o.rotation.y = ry;
      many.set(i, o, color);
    });
    many.done(0);
    return { count: at.length, show: (n) => many.done(Math.min(at.length, Math.max(0, Math.round(n)))) };
  }

  // ------------------------------------------------------------------ phones

  phoneView(pl) {
    const c = this.corner;
    if (!c) return { screen: 'mg', controls: 'draw', name: 'Idealspåret', k: 0, phase: 'watch', track: CORNER_EMPTY, text: 'Gör dig redo…', rev: 'wait' };
    let text = '';
    if (this.phase === 'draw') text = pl.line ? 'Spåret är skickat! Väntar på de andra…' : `${c.name}: rita från START till MÅL`;
    else if (this.phase === 'watch') text = this.placeText(pl);
    else if (this.phase === 'result') text = pl.res ? (pl.res.dnf ? 'Kom aldrig i mål!' : `${num(pl.res.time, 2)} s · P${pl.res.place + 1}`) : '';
    return { screen: 'mg', controls: 'draw', name: 'Idealspåret', k: c ? this.k + 1 : 0, phase: this.phase === 'draw' ? (pl.line ? 'sent' : 'draw') : 'watch', track: c.track, text, rev: `k${this.k}` };
  }

  /** How it goes for this driver's car, for their phone. */
  placeText(pl) {
    if (pl.res?.none) return 'Inget spår, inget lopp!';
    if (!(this.raceT > 0)) return 'Titta upp: bilen kör ditt spår!';
    if (pl.res?.dnf) return 'Vart är den på väg?!';
    return `P${this.order.indexOf(pl) + 1} · ${this.raceT >= pl.res.time ? 'i mål!' : 'titta upp!'}`;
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
    pl.sketch = pts; // (what is on the paper so far: it counts when time runs out)
    if (msg.draft) return;
    pl.line = pts;
    this.ctx.sfx.ding();
    this.ctx.feel(p, 'Skickat!', 'good');
    this.ctx.setView(p, this.phoneView(pl));
  }

  /** Score a submitted line: it must leave from the start and reach the finish. */
  judge(pl) {
    const c = this.corner;
    if (!pl.line) return { dnf: true, none: true, why: 'Inget spår' };
    const s0 = c.centre[0];
    const f0 = c.centre[c.centre.length - 1];
    const pts = [...pl.line];
    const near = (p, q, r) => Math.hypot(p.x - q.x, p.z - q.z) < r;
    const lost = !near(pts[pts.length - 1], f0, 12);
    if (lost || !near(pts[0], s0, 12)) pts.unshift(s0);
    if (!lost) pts.push(f0);
    const r = driveLine(pts, c, this.T);
    if (!r) return { dnf: true, none: true, why: 'Inget spår' };
    return { ...r, dnf: lost, why: lost ? 'Körde vilse!' : '' }; // (it drives that line all the same, for everybody to see)
  }

  // ------------------------------------------------------------------ flow

  async play() {
    const { engine, sfx, hud } = this.ctx;
    this.running = true;
    for (this.k = 0; this.k < this.corners.length; this.k++) {
      const c = this.corner;
      for (const pl of this.players) {
        pl.line = pl.sketch = null;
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
      // Race the ghosts: every car hops from the table to the start line, and off they go
      this.phase = 'watch';
      this.raceT = -LINE_UP;
      for (const pl of this.players) {
        pl.line ||= pl.sketch;
        pl.res = this.judge(pl);
      }
      const finishers = this.players.filter((pl) => !pl.res.dnf);
      const ranked = rankBy(this.players.map((pl) => ({ id: pl.p.id, value: pl.res.dnf ? 1e6 : pl.res.time })), false);
      for (const pl of this.players) {
        pl.res.place = ranked.find((r) => r.id === pl.p.id).place;
        pl.res.score = pl.res.dnf ? 0 : POINTS[pl.res.place] ?? 0;
        pl.total += pl.res.dnf ? 30 : pl.res.time;
        if (pl.res.dnf) pl.dnf++;
        if (!pl.res.dnf && pl.res.place === 0) pl.wins++;
      }
      this.order = [...this.players];
      this.syncAll();
      this.spawnGhosts();
      const longest = Math.min(14, Math.max(3, ...finishers.map((pl) => pl.res.time)) + 0.8);
      const text = phoneLine(this.ctx, (p) => this.view(p));
      let green = false;
      while (this.raceT < longest) {
        if (!green && this.raceT >= 0) {
          green = true;
          sfx.gun?.();
          this.hum = sfx.engine?.();
        }
        this.standings();
        for (const pl of this.players) text(pl.p, this.placeText(pl));
        this.hud();
        await engine.wait(0.1);
      }
      this.hum?.stop();
      this.phase = 'result';
      for (const pl of this.players) {
        pl.points += pl.res.score;
        const { dnf, place, score } = pl.res;
        this.ctx.feel(pl.p, dnf ? pl.res.why : `P${place + 1} · +${score}`, dnf ? 'bad' : place ? 'good' : 'great');
      }
      this.order = [...this.players].sort((a, b) => a.res.place - b.res.place);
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
        label: `${pl.points} p${pl.wins ? ` · snabbast ${count(pl.wins, 'gång', 'gånger')}` : ''}${pl.dnf ? ` · vilse ${count(pl.dnf, 'gång', 'gånger')}` : ''}`,
      })),
      true,
    );
  }

  /** How far along its line a car is by now, 0..1. */
  gone(r) {
    if (r.none) return 0;
    const { cum } = r;
    if (this.raceT >= r.time) return 1;
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cum[m] <= this.raceT) lo = m;
      else hi = m;
    }
    return (lo + Math.max(0, (this.raceT - cum[lo]) / (cum[hi] - cum[lo] || 1))) / (cum.length - 1);
  }

  /** Who leads right now. (Two that are level do not swap places all the time.) */
  standings() {
    const at = new Map(this.players.map((pl) => {
      const { res } = pl;
      return [pl, res.dnf ? this.gone(res) * 0.9 - (res.none ? 1 : 0) : this.raceT >= res.time ? 10 - res.place : this.gone(res)];
    }));
    for (let i = 1; i < this.order.length; i++) for (let j = i; j > 0 && at.get(this.order[j]) > at.get(this.order[j - 1]) + 0.004; j--)
      [this.order[j - 1], this.order[j]] = [this.order[j], this.order[j - 1]];
  }

  spawnGhosts() {
    if (this.ctx.sim) return;
    this.ghosts = this.players.map((pl, i) => {
      // each car unrolls its line in wool behind it
      const { car, res: r } = pl;
      const wool = r.none ? null : this.wool(r.pts, pl.p.color);
      if (r.none) pl.ready = 1;
      this.park(pl, i);
      return { pl, r, car, wool, i, from: car.position.clone(), turn: car.rotation.y, bay: this.bay(r.place), on: 0, done: false, lost: 0 };
    });
  }

  /** Over the line everybody rolls on to a place of their own: the first one in the middle, in front. */
  bay(place) {
    const { centre } = this.corner;
    const [b, a] = [centre.at(-1), centre.at(-2)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const [fx, fz] = [(b.x - a.x) / l, (b.z - a.z) / l];
    const [side, on] = BAYS[place % BAYS.length];
    return { x: b.x + fx * on - fz * side, z: b.z + fz * on + fx * side, dir: Math.atan2(fx, fz) - side * 0.05 };
  }

  /** (A car that never got to the last line comes over for the flowers.) */
  victory(winners) {
    const best = this.ghosts.filter((g) => winners.includes(g.pl.p));
    for (const g of best) {
      const { car, bay } = g;
      g.home = true;
      if (g.r.dnf) car.userData.enter = 14;
      car.position.set(bay.x, 0.05, bay.z);
      car.rotation.set(0, bay.dir, 0);
      car.userData.label.scale.copy(g.pl.tag);
    }
    return best.map((g) => g.car);
  }

  showIdeal() {
    if (this.ctx.sim) return;
    const c = this.corner;
    this.ideal = { ...this.stitches(lineFromOffsets(c, c.ideal.offs), '#ffc93c', 1.75), t: 0 };
  }

  hud() {
    const c = this.corner;
    if (!c) return;
    let mid = '';
    if (this.phase === 'draw') {
      const left = Math.max(0, this.T.drawTime - (this.ctx.engine.time - this.drawAt));
      mid = `<div class="mg-timer">${Math.ceil(left)}</div><div class="mg-row">${this.players.map((pl) => `<span class="mg-score ${pl.line ? '' : 'out'}" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${pl.line ? '✓' : '✎'}</b></span>`).join('')}</div>`;
    } else {
      const over = this.phase === 'result';
      mid = `<div class="mg-row">${this.order
        .map((pl) => {
          const r = pl.res;
          const fin = over || this.raceT >= r?.time;
          const v = !r ? '' : r.dnf && (fin || r.none) ? r.why : fin ? `${num(r.time, 2)} s${r.off > 0.05 ? ' · grus!' : ''}` : this.raceT > 0 ? `${Math.round(r.v[Math.round(this.gone(r) * (r.v.length - 1))] * 3.6) * 2} km/h` : '…';
          return `<span class="mg-score" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${v}${over && r?.score ? ` <em>+${r.score}</em>` : ''}</b></span>`;
        })
        .join('')}</div>${over ? `<div class="mg-note">Guldstygnen är idealspåret (${num(c.ideal.time, 2)} s)</div>` : ''}`;
    }
    // Side panels: the track square owns the middle of the screen
    this.ctx.hud.mg(`
      <div class="rl-side rl-left">
        <div class="mg-big"><small>KURVA ${this.k + 1} AV ${this.corners.length}</small>${esc(c.name)}</div>
        ${mid}
      </div>
      <div class="rl-side rl-right">
        <div class="rl-head">Ställning</div>
        <div class="mg-scores">${[...this.players]
          .sort((a, b) => b.points - a.points)
          .map((pl) => `<div class="mg-score" style="--c:${pl.p.color}"><span>${esc(pl.p.name)}</span><b>${pl.points}</b></div>`)
          .join('')}</div>
      </div>`);
  }

  animate(dt, t) {
    if (this.phase === 'watch' || this.phase === 'result') this.raceT = (this.raceT ?? 0) + dt;
    if (!this.ctx.sim) {
      this.waiting(dt, t);
      let pace = 0;
      for (const g of this.ghosts) if (!g.home) pace = Math.max(pace, this.drive(g, dt, t));
      this.hum?.rev(pace);
      this.film(dt);
    }
    if (this.ideal && this.ideal.t < 1) this.ideal.show((this.ideal.t += dt / 1.4) * this.ideal.count);
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  /** On the table: a pencil that scribbles, until its driver's line is in and their car takes its place. */
  waiting(dt, t) {
    const { sfx } = this.ctx;
    const draws = this.phase === 'draw';
    this.pencils?.forEach((m, i) => {
      const pl = this.players[i];
      const { home } = m.userData;
      const busy = draws && !pl.line;
      const k = (m.userData.k = (m.userData.k ?? 0) + ((busy ? 1 : 0) - (m.userData.k ?? 0)) * Math.min(1, dt * 7));
      const away = (m.userData.away = (m.userData.away ?? 0) + ((pl.line || this.phase !== 'draw' && this.k >= 0 ? 1 : 0) - (m.userData.away ?? 0)) * Math.min(1, dt * 5));
      m.position.set(home.x - k * 2.4 + k * Math.sin(t * 7 + i * 2) * 0.6 + away * 30, home.y + k * 0.7, home.z + k * Math.sin(t * 11 + i) * 0.5);
      m.rotation.y = Math.PI + 0.1 * Math.sin(i * 2.4) + k * Math.sin(t * 9 + i * 3) * 0.09;
      if (busy && Math.random() < dt * 1.7) sfx.brush();
      // the car
      if (this.phase !== 'draw') return;
      const { car } = pl;
      const was = pl.ready;
      pl.ready = pl.line ? Math.min(1, pl.ready + dt / 0.7) : 0;
      if (!was && pl.ready) sfx.whoosh();
      if (!pl.ready) return;
      this.park(pl, i);
      car.userData.state.moving = 1 - pl.ready;
      car.userData.tick(dt, t);
    });
  }

  /** A driver's car on the table, where the pencil was (or still on its way there). */
  park(pl, i) {
    const { car, ready } = pl;
    const { home } = this.pencils[i].userData;
    car.visible = true;
    car.userData.label.scale.copy(pl.tag);
    car.position.set(home.x - 4.5 + (1 - ready) ** 3 * 34, TABLE, home.z);
    car.rotation.set(0, -Math.PI / 2, 0);
  }

  /** One car along its line; how hard its engine works, 0..1. */
  drive(g, dt, t) {
    const { r, car, bay } = g;
    const { sfx, float, feel } = this.ctx;
    const { state, label, tick } = car.userData;
    label.scale.copy(g.pl.tag).multiplyScalar(0.3 + 0.7 * (this.shot.far / 89.6)); // (as large on the screen from nearer by)
    if (r.none) {
      // never drew anything: it stays on the table and sulks
      if (!g.done && this.raceT > 0.4) {
        g.done = true;
        car.userData.sad(5);
      }
      tick(dt, t);
      return 0;
    }
    const n = r.pts.length - 1;
    const u = this.gone(r) * n;
    const lo = Math.min(n - 1, Math.floor(u));
    const [a, b] = [r.pts[lo], r.pts[lo + 1]];
    const at = { x: a.x + (b.x - a.x) * (u - lo), z: a.z + (b.z - a.z) * (u - lo) };
    const dir = Math.atan2(b.x - a.x, b.z - a.z);
    const v = r.v[lo] ?? 20;
    let pace = 0;
    if (this.raceT < 0) {
      // a hop from the table to the start line, one after the other
      const k = Math.min(1, Math.max(0, (this.raceT + LINE_UP - 0.1 - g.i * 0.09) / HOP));
      if (k > 0 && !g.hop) {
        g.hop = true;
        sfx.hop();
      }
      if (k === 1 && !g.down) {
        g.down = true;
        sfx.tok(4);
        this.fx.emit({ pos: { x: at.x, y: 0.3, z: at.z }, vel: { x: 0, y: 1.2, z: 0 }, spread: 2.2, color: '#f3ede2', size: 0.8, grow: 2, life: 0.5, count: 4 });
      }
      const e = k * k * (3 - 2 * k);
      car.position.set(g.from.x + (at.x - g.from.x) * e, g.from.y + (0.05 - g.from.y) * e + Math.sin(k * Math.PI) * 9, g.from.z + (at.z - g.from.z) * e);
      const turn = Math.atan2(Math.sin(dir - g.turn), Math.cos(dir - g.turn));
      car.rotation.y = g.turn + turn * e;
      car.rotation.x = -Math.sin(k * Math.PI) * 0.35;
      state.moving = k === 1 ? 0.3 : 0;
    } else {
      const moving = this.raceT < r.time;
      const slow = moving && v < this.T.vGravel + 0.5;
      car.position.set(at.x, 0.05 + (slow ? Math.abs(Math.sin(t * 26)) * 0.16 : 0), at.z);
      car.rotation.x = 0;
      // the tail steps out where it turns hard
      const next = r.pts[Math.min(n, lo + 5)];
      const bend = Math.atan2(next.x - at.x, next.z - at.z) - dir;
      const slide = Math.max(-0.5, Math.min(0.5, Math.atan2(Math.sin(bend), Math.cos(bend)) * 1.1));
      g.slide = (g.slide ?? 0) + ((moving && !slow ? slide : 0) - (g.slide ?? 0)) * Math.min(1, dt * 9);
      car.rotation.y = dir + g.slide;
      state.moving = moving ? Math.min(1, v / 25) : 0;
      if (moving) pace = Math.min(1, 0.25 + v / 60);
      if (moving && Math.abs(g.slide) > 0.16 && Math.random() < dt * 26) this.fx.emit({ pos: { x: at.x - Math.sin(dir) * 2.4, y: 0.3, z: at.z - Math.cos(dir) * 2.4 }, vel: { x: 0, y: 1, z: 0 }, spread: 0.7, color: '#f3ede2', size: 0.7, grow: 2.2, life: 0.6 });
      if (slow) {
        if (Math.random() < dt * 34) this.fx.emit({ pos: { x: at.x, y: 0.3, z: at.z }, vel: { x: -Math.sin(dir) * 3, y: 2, z: -Math.cos(dir) * 3 }, spread: 1.6, color: '#dcbd8c', size: 0.9, grow: 2, life: 0.7 });
        if (Math.random() < dt * 14) sfx.rattle();
        if (!g.gravel && u > 6) {
          g.gravel = true;
          float(car.position, r.dnf ? 'VART DÅ?!' : 'GRUS!', palette.flag.yellow);
          feel(g.pl.p, r.dnf ? 'Vart då?!' : 'Grus!', 'bad');
        }
      }
      if (!moving && !g.done) {
        g.done = true;
        if (r.dnf) {
          float(car.position, 'VILSE!', palette.flag.red);
          sfx.horn();
          car.userData.sad(5);
        } else if (r.place === 0) {
          this.confetti.burst(car.position.clone().setY(2), [g.pl.p.color, palette.gold[400], palette.ivory], 50);
          sfx.lucky();
          this.shake.kick(0.5);
        } else sfx.tok(2 + r.place);
      }
      if (g.done && r.dnf) {
        // round and round it goes, looking for the way
        g.lost += dt;
        car.rotation.y = dir + Math.sin(Math.min(1, g.lost / 1.6) * Math.PI) * 1.1 * Math.sin(g.lost * 5);
      } else if (g.done) {
        // over the line everybody rolls on to a place of their own
        g.on = Math.min(1, g.on + dt / 0.9);
        const k = 1 - (1 - g.on) ** 3;
        car.position.x += (bay.x - at.x) * k;
        car.position.z += (bay.z - at.z) * k;
        car.rotation.y += Math.atan2(Math.sin(bay.dir - car.rotation.y), Math.cos(bay.dir - car.rotation.y)) * k;
        state.moving = 1 - g.on;
      }
    }
    g.wool.userData.lay(u / n);
    tick(dt, t);
    return pace;
  }

  labState() {
    return { scores: Object.fromEntries(this.players.map((pl) => [pl.p.id, pl.points])), out: [] };
  }

  labExtra() {
    return { dnf: this.players.reduce((a, pl) => a + pl.dnf, 0), n: this.players.length, corners: this.corners.length };
  }

  dispose() {
    this.offAnim?.();
    this.hum?.stop();
  }
}

const TABLE = -3.4; // the table the board lies on
// where they stop beyond the finish, by place: metres to the side, and on
const BAYS = [[0, 1.7], [-3.7, 0.4], [3.7, 0.4], [-7.2, -0.8], [7.2, -0.8], [0, -5.6]];

/** A corner of a circuit on the model maker's board: card, cork and painted kerbs in a snowy village. */
function buildPlan(S, corner, near, colors) {
  const { kit: K, pen: p, C } = S;
  const { centre, nrm, left, right } = corner;
  const N = centre.length;
  const E = WIDTH / 2;
  S.table(TABLE, 130);
  S.base([-37, 37, -56, 35.2], { low: TABLE, frame: 2.4, top: 0.9 });

  // Gravel of cork, tarmac of card. In a tight corner an edge that far out would fold over itself:
  // every strip stops where it comes nearer to another bit of the road.
  const along = Array.from({ length: N }, (_, i) => i);
  const beside = (i, o) => [centre[i].x + nrm[i].x * o, centre[i].z + nrm[i].z * o];
  const [room, roomR] = [1, -1].map((s) => along.map((i) => {
    const clear = (o) => near(...beside(i, s * o)) > o - 0.05;
    let [a, b] = [0, E + 5.2];
    if (clear(b)) return b;
    for (let k = 0; k < 8; k++) {
      const m = (a + b) / 2;
      if (clear(m)) a = m;
      else b = m;
    }
    return a;
  }));
  const reach = (i, o) => (o > 0 ? Math.min(o, room[i]) : -Math.min(-o, roomR[i]));
  const strip = (a, b, y, color, o, list = along) => p.ink(color, o).sheet(list, [0, 1], (i, v) => {
    const [x, z] = beside(i, reach(i, v ? b : a));
    return [x, y, z];
  });
  strip(E + 5.15, -E - 5.15, 0.015, '#a98455');
  strip(E + 5, -E - 5, 0.03, '#dcbd8c', { kind: KIND.cookie });
  strip(E, -E, 0.06, C.track, { kind: KIND.print });
  for (const s of [-1, 1]) strip(s * (E - 0.45) + 0.1, s * (E - 0.45) - 0.1, 0.075, CARD, {}, along.filter((i) => Math.abs(reach(i, s * E)) > E - 0.36));
  // the kerbs, in blocks: one every metre and a half along the edge, but none across a sharp corner
  for (const s of [-1, 1]) {
    const O = E + 0.42;
    const line = along.filter((i) => Math.abs(reach(i, s * O)) > O - 0.01).map((i) => beside(i, s * O));
    const far = [0];
    for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    let i = 1;
    const at = (d) => {
      while (i < line.length - 1 && far[i] < d) i++;
      while (i > 1 && far[i - 1] > d) i--;
      const t = (d - far[i - 1]) / (far[i] - far[i - 1] || 1);
      return [0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * t);
    };
    for (let d = 1, k = 0; d < far.at(-1) - 1; d += 1.5, k++) {
      const [a, b] = [at(d - 0.72), at(d + 0.72)];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1.34) continue;
      const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (near(x, z) < E + 0.3) continue;
      p.at(x, 0, z, Math.atan2(a[1] - b[1], b[0] - a[0]), () => K.block(1.44, 0.26, 0.84, k % 2 ? CARD : C.brand, { bevel: 0.05, gloss: 0.4 }));
    }
  }
  for (let i = 8; i < N - 8; i += 7) for (const s of [-1, 1]) {
    const [x, z] = [centre[i].x + nrm[i].x * s * (E + 6.1), centre[i].z + nrm[i].z * s * (E + 6.1)];
    if (near(x, z) > E + 5.9 && Math.abs(x) < 36) K.tyres(x, z, { n: 2, s: 1.15, colors: i % 2 ? ['#312c2e'] : ['#312c2e', C.brand] });
  }
  // the gates, and their names on boards that lie beyond them
  for (const [i, j, text, bg] of [[0, 1, 'START', '#1f7a45'], [N - 1, N - 2, 'MÅL', C.brand]]) {
    const [a, b, c] = [left[i], right[i], centre[i]];
    p.at(c.x, 0, c.z, -Math.atan2(b.z - a.z, b.x - a.x), () => {
      if (i) K.chequers(-E, E, -0.75, 0.75, { size: 0.75, y: 0.08 });
      else p.ink('#2f9a5a', { gloss: 0.3 }).quad([-E, 0.08, 0.6], [E, 0.08, 0.6], [E, 0.08, -0.6], [-E, 0.08, -0.6]);
      for (const s of [-1, 1]) K.pole(s * (E + 1.5), 0, i ? 2.4 : 4.4, { r: 0.22, color: i ? C.brand : '#2f9a5a', bead: C.gold });
      if (!i) K.bunting([-E - 1.5, 4.2, 0], [E + 1.5, 4.2, 0], { sag: 0.5, size: 0.8 }); // (at the far end it would hang over the sign)
    });
    const l = Math.hypot(c.x - centre[j].x, c.z - centre[j].z) || 1;
    const sign = S.sign(text, { w: 7.4, h: 1.9, bg, glow: 0.3 });
    sign.rotation.x = -Math.PI / 2;
    sign.position.set(c.x + ((c.x - centre[j].x) / l) * 2.6, 0.2, c.z + ((c.z - centre[j].z) / l) * 2.6);
    S.scene.add(sign);
  }

  // the village: houses, a crowd, trees, wherever the corner leaves room
  const R = rng(N * 3 + 5);
  const taken = [];
  const free = (x, z, r) => near(x, z) > E + 5.6 + r && taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c);
  const scatter = (n, r, [x0, x1, z0, z1], draw) => {
    for (let k = 0, i = 0; k < 500 && i < n; k++) {
      const [x, z] = [x0 + R() * (x1 - x0), z0 + R() * (z1 - z0)];
      if (!free(x, z, r)) continue;
      taken.push([x, z, r]);
      draw(x, z, i++);
    }
  };
  const all = [-33, 33, -31, 32];
  taken.push([0, -40, 0]);
  K.grandstand(13, -36.5, 0, 17);
  K.street([-36, -38], [2, -38], { seed: N, detail: 1 });
  K.street([24, -39], [36, -39], { seed: N + 4, detail: 1 });
  scatter(8, 4.6, all, (x, z, i) => {
    const to = centre.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b));
    p.at(x, 0, z, { s: 1.35, ry: Math.round(Math.atan2(to.x - x, to.z - z) / 0.785) * 0.785 }, () => K.cottage(0, 0, 0, { w: 4.6 + R(), d: 3.8, floors: 1 + (i % 2), hue: i + N, seed: N + i, detail: 1, roof: i % 3 ? 'gable' : 'front' }));
    K.dot(4.4, 0.5, x, z);
    K.shine(x, 2, z, { r: 9, power: 0.35 });
  });
  scatter(1, 6, all, (x, z) => {
    // a pond to skate on
    p.ink('#b9d9e2', { gloss: 0.7 }).at(x, 0.02, z, 0, (g) => g.disc(5, 40, { sz: 0.8 }));
    K.drift(x - 4.4, z + 2, { rx: 1.6, rz: 0.9, h: 0.5 });
    K.crowd(x, z, { n: 7, spread: 3.2, s: 1.3, lod: 1 });
  });
  scatter(5, 2.6, all, (x, z) => K.crowd(x, z, { n: 9, spread: 2.2, s: 1.35, wave: 0.4, lod: 1 }));
  scatter(2, 3, all, (x, z, i) => p.at(x, 0, z, { s: 1.4 }, () => K.tent(0, 0, R() * 6, { w: 4, d: 3, colors: [i ? '#2f6f86' : C.brand, CARD] })));
  scatter(5, 1.2, all, (x, z) => {
    p.at(x, 0, z, { s: 1.5 }, () => K.lamp(0, 0, 3.4, 0.6));
  });
  K.forest([-36, 36, -34, 34], 74, { s: [1.2, 2.5], seed: N, free: (x, z) => free(x, z, 1.6) });

  // the table round it: what the plan was made with, and the wool for the lines
  p.at(-50, TABLE, 14, 0, () => {
    K.ruler(6.4, 0, -6, Math.PI / 2, { len: 58, w: 3.6 });
    p.at(-1.6, 0, -2.6, { s: 3 }, () => K.scissors(0, 0, 0, 1.9));
    p.at(-9.6, 0, 7, { s: 2.4 }, () => K.glue(0, 0, 0, { ry: 0.4 }));
  });
  p.at(-52, TABLE, -22, { s: 2.8 }, () => K.paintPot(0, 0, 0, C.brand, { s: 1 }));
  p.at(54, TABLE, -25, { s: 3.2 }, () => K.mug(0, 0, 0, { ry: 0.5 }));
  p.at(45.5, TABLE, 34, { s: 2.6 }, () => K.tape(0, 0, 0, C.gold));
  colors.forEach((color, i) => p.at(-46.4 - (i % 3) * 5.4, TABLE, 22 + Math.floor(i / 3) * 7.2, { s: 2.7 }, () => K.spool(0, 0, 0, color, { lying: true, ry: 0.2 + i * 0.3 })));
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
  name: 'Idealspåret',
  ownStart: false,
  howTo:
    'En kurva dyker upp på mobilen. Rita ett spår genom den med fingret, från START till MÅL, så kör bilen precis så! Brett och mjukt är snabbt, darrigt är långsamt, och genar du hamnar du i gruset. Missar du målet kör du vilse. Snabbast får flest poäng. Tre kurvor.',
  controlsText: 'Rita ditt spår genom kurvan',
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
