// The town plan of Uppsala on New Year's Eve: where every street, house, tree, lamp
// and person goes. It is laid out by hand around the circuit and framed for the
// cameras the game uses, and every look of the map builds on the same plan.
//
//   - each loop of the circuit wraps a public square: the skating rink in the west,
//     the Christmas market in the east, each with a row of houses as its backdrop
//   - the clock tower stands in the waist between them
//   - a promenade with lamps and trees follows the track all the way round
//   - behind the pit lane runs Fyrisån between its quays, and the old town climbs the
//     hill beyond it, up to the cathedral, with the castle on its own hill to the left
//
// Units are metres-ish: a car is about 3 long, a storey 1.75 high. +z is towards the
// overview camera, +x to the right.
import * as THREE from 'three';
import { insidePolygon } from '../circuit.js';
import { clamp, fbm, mix, noise, pick, rng, smooth } from './util.js';

/** Area covered by the baked ground maps and the detailed terrain. */
export const AREA = { x0: -136, x1: 136, z0: -150, z1: 62 };
export const STOREY = 1.75;

const V3 = (x, z, y = 0) => new THREE.Vector3(x, y, z);

export function makePlan(circuit, { seed = 2027 } = {}) {
  const R = rng(seed);
  const pts = circuit.trackPts;
  const pitPts = circuit.pitCurve.getSpacedPoints(80);
  const dTrack = distanceGrid([pts]);
  const dPit = distanceGrid([pitPts]);
  const dist = (x, z) => Math.min(dTrack(x, z), dPit(x, z));
  const inside = (x, z) => insidePolygon(pts, x, z);

  // --- the river ---------------------------------------------------------------------
  const RIVER_W = 10.5;
  const riverZ = (x) => -63.5 + 2.2 * Math.sin(x * 0.021 + 0.6) + 1.2 * Math.sin(x * 0.047);
  const river = { w: RIVER_W, z: riverZ, water: -0.75, bed: -1.6 };
  const fromRiver = (x, z) => Math.abs(z - riverZ(x)); // (the river runs almost due east)

  // --- the lie of the land -----------------------------------------------------------
  const CASTLE = { x: -96, z: -88, top: 10.5 };
  const dome = (x, z, cx, cz, rx, rz) => {
    const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
    return d >= 1 ? 0 : smooth(1, 0.42, d);
  };
  const hill = (x, z) => {
    let y = 0;
    // the ridge the old town climbs, highest in the middle, with the cathedral's terrace on it
    const up = smooth(-76, -132, z);
    y += up * (6 + 9 * Math.exp(-(((x + 4) / 62) ** 2)) + 3 * smooth(40, 130, x));
    y += smooth(-120, -230, z) * 10;
    const terrace = Math.max(0, 1 - Math.max(Math.abs(x + 4) / 21, Math.abs(z + 108) / 21));
    if (terrace > 0) y = mix(y, 8.2, smooth(0, 0.28, terrace));
    y = mix(y, CASTLE.top, dome(x, z, CASTLE.x, CASTLE.z, 37, 27));
    return y;
  };
  // dead level under the squares inside the loops (x, z, half width, half depth)
  const LEVEL = [[35.5, 0.8, 17.5, 11.6], [-35.5, 0.4, 17, 11.8], [1.3, -4, 7, 6], [0, 31, 10, 4.6]];
  const level = (x, z) => LEVEL.reduce((k, [cx, cz, rx, rz]) => Math.min(k, smooth(-0.6, 4, Math.max(Math.abs(x - cx) - rx, Math.abs(z - cz) - rz))), 1);
  /** Ground height. Flat around the circuit, squares and streets; soft drifts further out. */
  const Y = (x, z) => {
    let y = hill(x, z);
    const d = dist(x, z);
    const calm = smooth(6.5, 16, d) * (inside(x, z) ? 0.35 : 1);
    y += (fbm(x * 0.07 + 3, z * 0.07 + 8, 3) - 0.42) * 1.5 * calm * level(x, z) * smooth(RIVER_W / 2 + 2, RIVER_W / 2 + 9, fromRiver(x, z));
    // the sledging hill in the front left corner, and a small rise front right
    y += 3.1 * dome(x, z, -33, 43, 13, 10) + 1.6 * dome(x, z, 35, 45, 15, 10);
    return y;
  };

  const plan = { seed, circuit, pts, pitPts, dist, dTrack, dPit, inside, river, fromRiver, Y, hill, castle: CASTLE };

  // --- sight lines --------------------------------------------------------------------
  // How tall something at (x, z) may be before it hides the track from the follow camera
  // (which looks north and steeply down) or from the overview camera.
  const EYE = { y: 38, z: 94 }; // the overview camera (board.overview with this map's look)
  const maxHeight = (x, z, half = 1.5) => {
    let h = 60;
    for (let i = 0; i < pts.length; i += 5) {
      const p = pts[i];
      const dz = z - p.z;
      if (dz <= 0) continue;
      if (dz < 13 && Math.abs(p.x - x) < half + 7) h = Math.min(h, 1.5 * (dz - 2.6));
      const t = (EYE.z - z) / (EYE.z - (p.z + 1.6));
      if (Math.abs(p.x * t - x) < half) h = Math.min(h, EYE.y * (1 - t));
    }
    return h;
  };
  plan.maxHeight = maxHeight;

  // the two grandstands, on the outside of the far corners
  plan.stands = [-1, 1].map((s) => ({ x: s * 61.4, z: -32.6, rot: s * 2.26, len: 22 }));
  const inStand = (x, z, m = 0) =>
    plan.stands.some((g) => {
      const dx = x - g.x;
      const dz = z - g.z;
      const u = dx * Math.cos(g.rot) - dz * Math.sin(g.rot);
      const v = dx * Math.sin(g.rot) + dz * Math.cos(g.rot);
      return Math.abs(u) < g.len / 2 + 1 + m && v > -1 - m && v < 8 + m;
    });

  // --- houses ----------------------------------------------------------------------------
  const houses = [];
  plan.houses = houses;
  const SHOPS = ['BAGERI', 'BÖCKER', 'KAFFE', 'BLOMMOR', 'LEKSAKER', 'URMAKARE', 'GARN', 'CYKLAR', 'KONDITORI', 'TE & CHOKLAD'];
  let shopK = 0;
  let hueK = 0;
  /**
   * A terrace of houses from a to b ([x, z] of the front line), facing `face` (radians: the
   * direction of the fronts, 0 = towards the overview camera). gaps: [from, to] in metres
   * along the row that stay open (streets, yards).
   */
  const row = (a, b, face, { depth = 4.4, floors = [2, 3], gaps = [], shops = 0, detail = 2, widths = [4.2, 5.0, 5.8, 6.6], roofs = ['gable', 'gable', 'mansard', 'front', 'gable'], jitter = 0.35, name = '' } = {}) => {
    const A = V3(...a);
    const len = A.distanceTo(V3(...b));
    const dir = V3(...b).sub(A).normalize();
    const fwd = V3(Math.sin(face), Math.cos(face));
    // cut the row at the gaps, then fill each stretch exactly with house widths
    const stretches = [];
    let s0 = 0;
    for (const [g0, g1] of [...gaps, [len, len]]) {
      if (g0 - s0 > 3.4) stretches.push([s0, g0]);
      s0 = g1;
    }
    let prevFloors = 0;
    for (const [p, q] of stretches) {
      const list = [];
      let left = q - p;
      while (left > 0.01) {
        let w = pick(R, widths);
        if (left - w < 3.6) w = left > 8 ? left / 2 : left;
        list.push(Math.min(w, left));
        left -= Math.min(w, left);
      }
      let s = p;
      list.forEach((w, i) => {
        const c = A.clone().addScaledVector(dir, s + w / 2);
        const setback = i === 0 || i === list.length - 1 ? 0 : (R() - 0.5) * jitter;
        c.addScaledVector(fwd, -depth / 2 - Math.max(0, setback));
        s += w;
        let f = floors[0] + Math.floor(R() * (floors[1] - floors[0] + 1));
        if (f === prevFloors && R() < 0.5) f = f === floors[1] ? f - 1 : f + 1;
        f = clamp(f, floors[0], floors[1]);
        const roof = pick(R, w > 5.4 ? roofs.filter((r) => r !== 'front') : roofs);
        const rise = roof === 'front' ? w * 0.5 : depth * 0.46 + 0.2;
        const y = Math.min(...[-1, 1].flatMap((i2) => [-1, 1].map((j) => hill(c.x + dir.x * (w / 2) * i2 + fwd.x * (depth / 2) * j, c.z + dir.z * (w / 2) * i2 + fwd.z * (depth / 2) * j))));
        while (f > 1 && y + 0.45 + f * STOREY + rise > maxHeight(c.x, c.z, w * 0.42) + 0.5) f--;
        prevFloors = f;
        hueK += 1 + Math.floor(R() * 3);
        houses.push({
          x: c.x,
          z: c.z,
          y,
          ry: face,
          w: w - 0.04,
          d: depth,
          floors: f,
          roof,
          rise,
          h: 0.45 + f * STOREY,
          hue: hueK,
          joinL: i > 0,
          joinR: i < list.length - 1,
          shop: shops && detail === 2 && R() < shops ? SHOPS[shopK++ % SHOPS.length] : null,
          dormers: roof !== 'front' && detail > 0 && R() < 0.5 ? (w > 5.4 ? 2 : 1) : 0,
          chimney: R() < 0.7,
          detail,
          seed: Math.floor(R() * 1e6),
          row: name,
        });
      });
      prevFloors = 0;
    }
  };
  const S = 0; // facing the camera
  const E = Math.PI / 2;
  const W = -Math.PI / 2;
  const N = Math.PI;
  // backdrops of the two squares inside the loops
  const low = { floors: [2, 2], depth: 4, jitter: 0, roofs: ['gable', 'gable', 'mansard', 'front'] };
  row([-51.4, -3.4], [-43.4, -10.6], S + 0.73, { ...low, shops: 0.5, name: 'rink' });
  row([-41.4, -11.6], [-19.4, -11.6], S, { ...low, shops: 0.75, gaps: [[10.4, 12.4]], name: 'rink' });
  row([19.4, -11.6], [41.4, -11.6], S, { ...low, shops: 1, gaps: [[9.8, 11.8]], name: 'market' });
  row([43.4, -10.6], [51.4, -3.4], S - 0.73, { ...low, shops: 0.6, name: 'market' });
  // the streets west and east of the circuit
  for (const sd of [-1, 1]) {
    const f = sd < 0 ? E : W;
    row([sd * 69.6, sd < 0 ? 33 : -17], [sd * 69.6, sd < 0 ? -17 : 33], f, { floors: [2, 3], shops: 0.55, gaps: [[22, 25.4]], name: 'side1' });
    row([sd * 81.5, sd < 0 ? 33 : -51], [sd * 81.5, sd < 0 ? -51 : 33], f, { floors: [2, 4], gaps: [[24, 28], [54, 57.5]], detail: 1, name: 'side2' });
    row([sd * 94, sd < 0 ? 20 : -52], [sd * 94, sd < 0 ? -52 : 20], f, { floors: [2, 4], gaps: [[34, 38]], detail: 1, name: 'side3' });
    row([sd * 107, sd < 0 ? 10 : -52], [sd * 107, sd < 0 ? -52 : 10], f, { floors: [2, 4], gaps: [[30, 34]], detail: 0, name: 'side4' });
  }
  // the old town across the river: rows climbing the hill, with streets up from the bridges
  // and an open stairway in the middle, up to the cathedral
  const BRIDGES = [-36, 40, 92];
  const cut = (x0, list) => list.map(([a, b]) => [a - x0, b - x0]);
  const streets = [[-38.4, -33.6], [37.6, 42.4], [89.8, 94.2]];
  row([-66, -75.2], [116, -75.2], S, { floors: [3, 4], shops: 0.35, gaps: cut(-66, [streets[0], [-17.5, 9.5], streets[1], streets[2]]), detail: 2, name: 'quay' });
  row([-62, -86], [118, -86], S, { floors: [2, 4], gaps: cut(-62, [streets[0], [-18, 10], streets[1], streets[2]]), detail: 1, name: 'n2' });
  row([-60, -97], [122, -97], S, { floors: [2, 4], gaps: cut(-60, [streets[0], [-23, 15], streets[1], streets[2]]), detail: 1, name: 'n3' });
  row([-58, -108.5], [126, -108.5], S, { floors: [2, 3], gaps: cut(-58, [streets[0], [-24, 16], streets[1], streets[2]]), detail: 0, name: 'n4' });
  row([-70, -121], [128, -121], S, { floors: [2, 3], gaps: cut(-70, [[-38.4, 30], streets[1], streets[2]]), detail: 0, name: 'n5' });
  row([-130, -72], [-112, -72], S, { floors: [2, 3], detail: 1, name: 'nw' });

  // --- landmarks --------------------------------------------------------------------------
  plan.cathedral = { x: -4, z: -99, y: 8.2, s: 0.62 };
  plan.castleHouse = { x: CASTLE.x, z: CASTLE.z, y: CASTLE.top, ry: 0.32, s: 0.72 };
  plan.bell = { x: CASTLE.x + 24, z: CASTLE.z + 12, y: hill(CASTLE.x + 24, CASTLE.z + 12), ry: 0.4, s: 0.8 };
  // the way up to it: a broad flight from the quay (z0..za), a landing (..zb), a narrower flight (..z1)
  const ST = (plan.stairs = { x: -4, z0: -76, za: -81.2, zb: -84.3, z1: -90, z2: -94, w: 17.6, low: { w: 13, n: 8 }, high: { w: 8.4, n: 10 }, ym: 3.7, y1: 8.2 });
  /** Height of what one stands on: the hill, or the stairs. */
  plan.floor = (x, z) => {
    const d = Math.abs(x - ST.x);
    if (d > ST.w / 2 || z > ST.z0 || z < ST.z2) return hill(x, z);
    const step = (f, a, b, y0, y1) => y0 + (Math.min(f.n, Math.floor(((a - z) / (a - b)) * f.n) + 1) / f.n) * (y1 - y0);
    if (z > ST.za) return d < ST.low.w / 2 ? step(ST.low, ST.z0, ST.za, 0, ST.ym) : hill(x, z);
    if (z < ST.z1) return ST.y1;
    return z < ST.zb && d < ST.high.w / 2 ? step(ST.high, ST.zb, ST.z1, ST.ym, ST.y1) : ST.ym;
  };
  plan.bridges = BRIDGES.map((x) => ({ x, z: riverZ(x), w: 4.6, span: RIVER_W + 3 }));
  plan.clock = { x: 1.3, z: -4 };
  plan.rink = { x: -35.5, z: 3.2, rx: 12.6, rz: 7.4 };
  plan.tree = { x: 35.5, z: 3, h: 10.5, r: 3.3 };
  plan.sign = { x: 0, z: 30.5 };

  // --- market stalls: along the back and the east side, so their fronts face the cameras ---
  const T = plan.tree;
  plan.stalls = [
    { x: 23.6, z: -5.8, ry: S + 0.16 },
    { x: 28.4, z: -6.5, ry: S + 0.05 },
    { x: 33.2, z: -6.7, ry: S },
    { x: 38.4, z: -6.3, ry: S - 0.08 },
    { x: 48.4, z: 1.2, ry: W + 0.2 },
    { x: 49.6, z: 6.0, ry: W + 0.06 },
    { x: 49.0, z: 10.8, ry: W - 0.14 },
  ].map((s, i) => ({ ...s, k: i }));

  // --- streets, paths and squares (painted into the ground) ----------------------------------
  const outer = offsetLoop(pts, 7.6, inside);
  const inner = offsetLoop(pts, -7.4, inside);
  // (the promenade makes way for the pit lane and its garages along the back)
  const open = (p) => p.z > -41.5 && dPit(p.x, p.z) > 6.5;
  const outerRuns = splitRuns(outer, open);
  const line = (...p) => p.map(([x, z]) => V3(x, z));
  plan.outerRuns = outerRuns;
  plan.inner = inner;
  plan.ways = [
    // paved streets
    ...[-1, 1].map((s) => ({ pts: line([s * 67.2, 36], [s * 67.2, -15], [s * 70, -21], [s * 76, -28], [s * 76.6, -56]), w: 3.6, kind: 'street' })),
    ...[-1, 1].map((s) => ({ pts: line([s * 79, 36], [s * 79, -56]), w: 3.4, kind: 'street' })),
    ...[-1, 1].map((s) => ({ pts: line([s * 91.5, 24], [s * 91.5, -56]), w: 3.2, kind: 'street' })),
    { pts: samples(-130, 130, 4, (x) => riverZ(x) + RIVER_W / 2 + 3.2), w: 3.6, kind: 'street' },
    { pts: samples(-130, 130, 4, (x) => riverZ(x) - RIVER_W / 2 - 3.0), w: 4.4, kind: 'street' },
    ...BRIDGES.slice(0, 2).map((x) => ({ pts: line([x, -72], [x, -124]), w: 3.4, kind: 'street' })),
    { pts: line([-62, -83], [118, -83]), w: 2.8, kind: 'street' },
    { pts: line([-60, -94], [-24, -94]), w: 2.8, kind: 'street' },
    { pts: line([15, -94], [122, -94]), w: 2.8, kind: 'street' },
    // trodden paths
    ...outerRuns.map((r) => ({ pts: r, w: 2.3, kind: 'path' })),
    { pts: inner, w: 2.0, kind: 'path', closed: true },
    { pts: line([-20, 0], [-8, -2], [0, -4]), w: 2.6, kind: 'path' },
    { pts: line([20, 0], [9, -2], [1, -4]), w: 2.6, kind: 'path' },
    { pts: line([-35.5, 12], [-35.5, 20]), w: 2.6, kind: 'path' },
    { pts: line([T.x, T.z], [T.x, 20]), w: 3, kind: 'path' },
    { pts: line([0, 18], [0, 46]), w: 3, kind: 'path' },
    { pts: line([0, 34], [-18, 39], [-40, 33.6]), w: 1.9, kind: 'path' },
    { pts: line([0, 34], [16, 39.5], [40, 33.6]), w: 1.9, kind: 'path' },
  ];
  plan.squares = [
    { kind: 'square', x: T.x, z: 0.8, rx: 17.5, rz: 11.6, round: 6 }, // the market
    { kind: 'square', x: -35.5, z: 0.4, rx: 17, rz: 11.8, round: 7 }, // around the rink
    { kind: 'square', x: plan.clock.x, z: plan.clock.z, rx: 7, rz: 6, round: 6 },
    { kind: 'square', x: -4, z: -73.6, rx: 13, rz: 3.2, round: 1 }, // at the foot of the cathedral stairs
    { kind: 'square', x: -4, z: -96, rx: 15, rz: 5, round: 1 },
    { kind: 'square', x: 0, z: 31, rx: 10, rz: 4.6, round: 4 }, // round the year sign
  ];

  // --- snow banks ploughed up along the track, open where the pit lane and paths join -----------
  const gates = [V3(0, 17), V3(-35.5, 21), V3(35.5, 21)];
  plan.gates = gates;
  const bankRuns = [];
  for (const sd of [-1, 1]) {
    const loop = offsetLoop(pts, sd * 4.15, inside, 1);
    const ok = (p) => dPit(p.x, p.z) > 3.6 && !gates.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < 5.5 && sd < 0 && Math.abs(g.x) > 5) && !(Math.abs(p.x) < 9 && Math.abs(p.z - 10) < 7);
    for (const r of splitRuns(loop, ok)) bankRuns.push({ pts: r, side: sd });
  }
  plan.banks = bankRuns;

  // --- lamps ----------------------------------------------------------------------------------
  const lamps = [];
  const addLamp = (x, z, o = {}) => {
    if (dist(x, z) < 4.7 || lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 5)) return false;
    if (houses.some((h) => insideHouse(h, x, z, 0.5)) || inStand(x, z, 0.3)) return false;
    lamps.push({ x, z, y: Y(x, z), h: 3.5, ...o });
    return true;
  };
  plan.lamps = lamps;
  const along = (run, step, off, fn, start = step / 2) => {
    let acc = 0;
    let next = start;
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1];
      const b = run[i];
      const l = a.distanceTo(b);
      while (acc + l >= next) {
        const t = (next - acc) / l;
        const d = b.clone().sub(a).normalize();
        const side = V3(-d.z, d.x);
        const p = a.clone().lerp(b, t).addScaledVector(side, off);
        fn(p, d, side);
        next += step;
      }
      acc += l;
    }
  };
  plan.along = along;
  // which way is "towards the track" along a run
  const towards = (run) => {
    const i = Math.floor(run.length / 2);
    const d = run[Math.min(run.length - 1, i + 1)].clone().sub(run[i - 1]).normalize();
    const side = V3(-d.z, d.x);
    const p = run[i];
    return dTrack(p.x + side.x, p.z + side.z) < dTrack(p.x, p.z) ? 1 : -1;
  };
  // Cars are filmed from the south, turned a little into the direction of travel (boardCamera.js):
  // no lamp stands in that line, a few metres in front of a space.
  const sights = circuit.spaces.map((s, i) => {
    const a = circuit.curve.getTangentAt(circuit.spaceU[i]).x * -0.28;
    return { x: s.x, z: s.z, dx: Math.sin(a), dz: Math.cos(a) };
  });
  const inSight = (x, z) =>
    sights.some((s) => {
      const deep = (x - s.x) * s.dx + (z - s.z) * s.dz;
      return deep > 1.5 && deep < 9 && Math.abs((x - s.x) * s.dz - (z - s.z) * s.dx) < 1.75;
    });
  const aside = [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.2, -3.2];
  for (const r of outerRuns)
    along(r, 13, towards(r) * 1.75, (p, d) => {
      const o = aside.find((k) => !inSight(p.x + d.x * k, p.z + d.z * k)) ?? 0;
      addLamp(p.x + d.x * o, p.z + d.z * o, { by: 'track' });
    });
  for (const [x, z] of [[-52, 12], [-46, 16.5], [-25, 16.5], [-19, 9], [19.5, 9], [25, 16.5], [46, 16.5], [52.5, 12.5], [-53.4, 1], [-17.6, -6.4], [17.6, -6.4], [53.4, 1], [-6, -9.5], [8.6, -9.5], [-6.5, 2], [9, 2]]) addLamp(x + (aside.find((k) => !inSight(x + k, z)) ?? 0), z, { by: 'square' });
  for (let x = -124; x <= 124; x += 10.5) {
    addLamp(x, riverZ(x) - RIVER_W / 2 - 1.3, { by: 'quay' });
    if (Math.abs(x) > 30) addLamp(x + 5, riverZ(x + 5) + RIVER_W / 2 + 1.3, { by: 'quay' });
  }
  for (const sd of [-1, 1]) {
    for (let z = 30; z > -52; z -= 13) addLamp(sd * 79.6, z, { by: 'street' });
    // on the pedestals of the stairs
    for (const [x, z, y] of [[7.1, -75.7, 1.5], [8.3, -81.7, ST.ym + 1], [4.95, -90.4, ST.y1 + 1]]) addLamp(ST.x + sd * x, z, { by: 'stairs', y, h: 2.2, over: 1 });
  }
  for (let x = -56; x < 118; x += 15) if (Math.abs(x + 4) > 20) addLamp(x, -82.4, { by: 'street' });

  // --- trees -----------------------------------------------------------------------------------
  const firs = [];
  const trees = [];
  plan.firs = firs;
  plan.trees = trees;
  const spots = [...plan.stalls.map((s) => [s.x, s.z, 2.4]), [T.x, T.z, 4.4], [plan.clock.x, plan.clock.z, 3.4], [plan.sign.x, plan.sign.z, 8]];
  const freeOf = (x, z, r) =>
    dist(x, z) > 4.9 + r &&
    fromRiver(x, z) > RIVER_W / 2 + 1 + r &&
    !houses.some((h) => insideHouse(h, x, z, r)) &&
    !inStand(x, z, r) &&
    !lamps.some((l) => Math.hypot(l.x - x, l.z - z) < r + 0.8) &&
    !spots.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r) &&
    Math.hypot((x - plan.rink.x) / (plan.rink.rx + 1.4 + r), (z - plan.rink.z) / (plan.rink.rz + 1.4 + r)) > 1;
  plan.freeOf = freeOf;
  const addFir = (x, z, s, o = {}) => {
    if (!freeOf(x, z, s * 0.75)) return false;
    const h = 4.1 * s;
    if (h > maxHeight(x, z) + 0.8) return false;
    firs.push({ x, z, y: Y(x, z) - 0.05, s, ry: R() * 6.28, k: Math.floor(R() * 4), ...o });
    spots.push([x, z, s * 0.85]);
    return true;
  };
  // in the beds beside the upper flight of the stairs
  for (const sd of [-1, 1]) for (const [x, z, k] of [[6.9, -86.1, 1.05], [6.5, -88.4, 0.8]]) firs.push({ x: ST.x + sd * x, z, y: ST.ym + 0.55, s: k, ry: x * sd, k: sd > 0 ? 1 : 2 });
  const addTree = (x, z, s, o = {}) => {
    if (!freeOf(x, z, 0.5)) return false;
    if (5.4 * s > maxHeight(x, z) + 2.5) return false;
    trees.push({ x, z, y: Y(x, z), s, ry: R() * 6.28, k: Math.floor(R() * 4), ...o });
    spots.push([x, z, 1.4 * s]);
    return true;
  };
  // an avenue of trees on the outside of the promenade, between the lamps
  // (but not in the side streets)
  for (const r of outerRuns) along(r, 6.5, -towards(r) * 2.1, (p) => p.z < 27.5 && !(Math.abs(p.x) > 64.6 && p.z > -26) && addTree(p.x, p.z, 0.72 + R() * 0.12, { avenue: true }), 6.5);
  for (let x = -122; x <= 122; x += 7) addTree(x, riverZ(x) - RIVER_W / 2 - 4.9, 0.8 + R() * 0.15, { avenue: true });
  // trees in the squares
  for (const [x, z, s] of [[-51, 18, 0.7], [-28, 17.6, 0.62], [-43, 18.4, 0.62], [28.5, 17.8, 0.62], [42.6, 18.2, 0.62], [51.5, 17, 0.7], [-55, 4, 0.8], [55.5, -1, 0.8]]) addTree(x, z, s, { fairy: true });
  // groves of firs: a tall one in the middle of each, smaller ones around it
  const grove = (cx, cz, n, r, s) => {
    addFir(cx, cz, s);
    for (let i = 0; i < n * 3 && n > 0; i++) {
      const a = i * 2.4 + R();
      const d = r * Math.sqrt((i + 1) / (n * 3));
      if (addFir(cx + Math.cos(a) * d, cz + Math.sin(a) * d * 0.8, s * mix(0.9, 0.45, d / r) * (0.85 + R() * 0.3))) n--;
    }
  };
  grove(-56, 40, 14, 9, 1.55);
  grove(57, 40, 14, 9, 1.55);
  grove(-17, 24.5, 4, 3.4, 0.9);
  grove(18.5, 24.8, 4, 3.4, 0.9);
  grove(-14, 43, 5, 5, 1.2);
  grove(15, 43.5, 5, 5, 1.2);
  grove(-45, 42, 6, 5, 1.2);
  grove(31, 44, 4, 4, 0.95);
  grove(45, 41, 7, 5, 1.3);
  grove(-47, -22, 7, 5.5, 0.85);
  grove(-26, -23, 6, 5, 0.8);
  grove(26, -23, 6, 5, 0.8);
  grove(47, -22, 7, 5.5, 0.85);
  grove(-12, 2.6, 2, 2, 0.7);
  grove(-66, -47, 8, 7, 1.4);
  grove(66, -47, 8, 7, 1.4);
  grove(-48, -50, 5, 5, 1.2);
  grove(50, -50, 5, 5, 1.2);
  grove(-122, -58, 8, 8, 1.6);
  grove(CASTLE.x + 14, CASTLE.z + 17, 5, 6, 1.2);
  grove(CASTLE.x - 24, CASTLE.z + 14, 7, 8, 1.5);
  grove(-26, -101, 3, 3, 1.3);
  grove(18, -101, 3, 3, 1.3);
  // the forest round the edge of town
  for (let i = 0; i < 1500; i++) {
    const t = i / 1500;
    const a = Math.PI * (0.84 + t * 1.32);
    const d = 0.94 + R() ** 1.5 * 0.5;
    const x = Math.cos(a) * 144 * d;
    const z = -34 + Math.sin(a) * 106 * d;
    if (noise(x * 0.045 + 40, z * 0.045 + 7) < 0.4 + 0.35 * smooth(1.1, 0.94, d)) continue; // glades
    if (z > 50 || fromRiver(x, z) < 11 || houses.some((h) => insideHouse(h, x, z, 2)) || (Math.abs(x + 4) < 24 && z > -132)) continue;
    firs.push({ x, z, y: hill(x, z), s: 1.5 + R() * 1.1, ry: R() * 6.28, k: Math.floor(R() * 4), far: true });
  }

  // --- people ------------------------------------------------------------------------------------
  const people = [];
  plan.people = people;
  const crowd = (x, z, n, r, look, o = {}) => {
    for (let i = 0; i < n * 4 && n > 0; i++) {
      const a = R() * 6.28;
      const d = r * Math.sqrt(R());
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d * 0.75;
      if (dist(px, pz) < 5.4 || inStand(px, pz) || people.some((p) => Math.hypot(p.x - px, p.z - pz) < 0.75) || houses.some((h) => insideHouse(h, px, pz, 0.6))) continue;
      if (plan.stalls.some((s) => Math.hypot(s.x - px, s.z - pz) < 2.1) || Math.hypot((px - plan.rink.x) / (plan.rink.rx + 0.9), (pz - plan.rink.z) / (plan.rink.rz + 0.9)) < 1) continue;
      if (lamps.some((l) => Math.hypot(l.x - px, l.z - pz) < 0.6) || Math.hypot(px - T.x, pz - T.z) < 4.2 || Math.hypot(px - plan.clock.x, pz - plan.clock.z) < 2.4) continue;
      const ry = look ? Math.atan2(look[0] - px, look[1] - pz) + (R() - 0.5) * 0.9 : R() * 6.28;
      people.push({ x: px, z: pz, y: o.y ?? Y(px, pz), ry, s: R() < 0.2 ? 0.72 : 0.94 + R() * 0.12, hue: Math.floor(R() * 97), wave: R() < (o.wave ?? 0.3), k: Math.floor(R() * 3) });
      n--;
    }
  };
  for (const s of plan.stalls) crowd(s.x + Math.sin(s.ry) * 2.7, s.z + Math.cos(s.ry) * 2.7, 3, 1.7, [s.x, s.z], { wave: 0.05 });
  crowd(T.x - 1, T.z + 5.5, 9, 4.5, [T.x, T.z]);
  crowd(T.x - 6, T.z - 1, 5, 2.5, [T.x, T.z]);
  crowd(plan.clock.x, plan.clock.z + 3.6, 9, 4.2, [plan.clock.x, plan.clock.z]);
  for (const a of [0.5, 1.2, 1.9, 2.6, 3.6, 5.6]) crowd(plan.rink.x + Math.cos(a) * 15, plan.rink.z + Math.sin(a) * 9.6, 3, 1.4, [plan.rink.x, plan.rink.z]);
  crowd(-9, 32.5, 9, 4, [0, 10]);
  crowd(9, 32.5, 9, 4, [0, 10]);
  crowd(-22, 19.8, 3, 1.6, [-22, 28]);
  crowd(22, 19.8, 3, 1.6, [22, 28]);
  for (const r of outerRuns) along(r, 19, 0, (p) => p.z > -40 && crowd(p.x, p.z, 3, 1.5, [p.x * 0.6, p.z * 0.6]), 11);
  crowd(-4, -73, 14, 7, [-4, -40], { wave: 0.6 });
  for (let k = 0; k < 3; k++) crowd(-4 + (k - 1) * 5, -93.6, 4, 2.4, [-4, -40], { y: 8.2 });
  for (const x of [-10, -5, 1.6]) crowd(x, -82.7, 2, 1.2, [-4, -40], { y: ST.ym, wave: 0.6 });
  for (const b of plan.bridges) crowd(b.x, riverZ(b.x) - 9, 4, 2.4, [b.x, 0]);
  crowd(-33, 41, 5, 4, [-33, 30], { wave: 0.6 });

  // --- street furniture ------------------------------------------------------------------------------
  plan.benches = [];
  for (const r of outerRuns) along(r, 26, -towards(r) * 1.7, (p, d, side) => freeOf(p.x, p.z, 0.8) && plan.benches.push({ x: p.x, z: p.z, y: Y(p.x, p.z), ry: Math.atan2(side.x * towards(r), side.z * towards(r)) }), 9.75);
  for (const [x, z, ry] of [[-41, 13.6, N], [-30, 13.6, N], [29.6, 12.6, N], [41.4, 12.6, N], [-3.4, -8.6, 0.5], [6, -8.6, -0.5]]) plan.benches.push({ x, z, y: 0, ry });
  // fire baskets to warm your hands by, and outdoor candles along the way up to the cathedral and the squares
  plan.fires = [[-19.6, 21.6], [20.4, 21.4], [-51.5, 21.8], [51.6, 21.6], [-9.2, -13.2], [12.4, -13.4], [-13.6, 30.4], [13.6, 30.4], [-66, -16], [66, -16]]
    .filter(([x, z]) => dist(x, z) > 5)
    .map(([x, z]) => ({ x, z, y: Y(x, z) }));
  plan.candles = [];
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 4; k++) plan.candles.push({ x: ST.x + sd * 4.7, z: ST.z0 - 0.33 - k * 1.3, stairs: true }, { x: ST.x + sd * 2.9, z: ST.zb - 0.28 - k * 1.14, stairs: true });
    for (let k = 0; k < 7; k++) plan.candles.push({ x: sd * 1.9, z: 19.4 + k * 1.25 });
    for (let k = 0; k < 4; k++) plan.candles.push({ x: 35.5 + sd * 1.9, z: 14 + k * 1.5 });
    for (let k = 0; k < 4; k++) plan.candles.push({ x: -35.5 + sd * 1.7, z: 12.4 + k * 1.7 });
  }
  for (const c of plan.candles) c.y = c.stairs ? plan.floor(c.x, c.z) : Y(c.x, c.z);
  // low clipped hedges with snow on top, between the inner path and the squares
  plan.hedges = [
    [[-54, 9], [-50.5, 14.6], [-45.5, 17.4]],
    [[-40.6, 16.2], [-37.6, 16.2]],
    [[-33.4, 16.2], [-30.4, 16.2]],
    [[30.2, 16.4], [33, 16.4]],
    [[38, 16.4], [40.8, 16.4]],
    [[45.5, 17.4], [50.5, 14.6], [54, 9]],
    [[-8.6, 21.4], [-3.4, 21.2]],
    [[3.4, 21.2], [8.6, 21.4]],
  ].map((l) => l.map(([x, z]) => V3(x, z)));
  plan.bikes = [[-24.4, -8.9, 0], [45.6, -4.6, 0.7], [68.6, 5.4, W], [-68.6, 6.6, E], [68.6, 24, W], [-68.6, 23, E]].map(([x, z, ry], k) => ({ x, z, ry, k, n: 4 }));
  plan.snowmen = [
    { x: -13.4, z: 33.4, s: 1.15, ry: 0.5 },
    { x: -15.6, z: 34.6, s: 0.8, ry: 0.35 },
    { x: 24.6, z: 20.4, s: 0.85, ry: -0.3 },
    { x: 56.2, z: 27.2, s: 1, ry: -0.6 },
    { x: -56.4, z: 27.4, s: 1, ry: 0.6 },
  ].map((s) => ({ ...s, y: Y(s.x, s.z) }));
  plan.boats = [-54, -20, -7, 14, 24, 58, 72].map((x, i) => ({ x, z: riverZ(x) + (i % 2 ? 1 : -1) * (RIVER_W / 2 - 1.5), ry: Math.PI / 2 + 0.06 * (i % 3) - 0.05, k: i }));
  plan.sleds = [
    { x: -36, z: 37.6, ry: 0.3 },
    { x: -29.6, z: 36.4, ry: -0.35 },
  ].map((s) => ({ ...s, y: Y(s.x, s.z) }));

  // --- strings of lights: from the top of the tree out over the market, and across the rink --------------
  plan.strings = [];
  for (let k = 0; k < 9; k++) {
    const a = 0.35 + (k / 9) * Math.PI * 2;
    plan.strings.push({ a: V3(T.x, T.z, T.h - 1.2), b: V3(T.x + Math.cos(a) * 12.4, 1.6 + Math.sin(a) * 9.4, 3.5), sag: 1.1, pole: true });
  }
  const K = plan.rink;
  for (let k = -1; k <= 1; k++) plan.strings.push({ a: V3(K.x - K.rx * 0.92 + 1, K.z + k * 5.4 - 1, 4.2), b: V3(K.x + K.rx * 0.92 - 1, K.z + k * 5.4 - 1, 4.2), sag: 1.0, pole: 'both' });

  // --- the far horizon: Gamla Uppsala's three mounds and wooded ridges ---------------------------------------
  plan.mounds = { x: 118, z: -168, ry: -0.3 };
  // where fireworks go up, and how high they may open (the launcher picks what the camera sees)
  plan.fireworks = [
    { x: -62, z: -76, h: [20, 50] },
    { x: 62, z: -78, h: [20, 50] },
    { x: 104, z: -92, h: [18, 52] },
    { x: -34, z: -122, y: 8, h: [18, 46] },
    { x: 30, z: -122, y: 8, h: [18, 46] },
    { x: 78, z: -128, h: [20, 56] },
    { x: -84, z: -134, h: [20, 56] },
    { x: CASTLE.x, z: CASTLE.z - 6, y: CASTLE.top, h: [14, 32] },
    { x: -128, z: -70, h: [18, 50] },
    // beyond the east and west streets, for the cameras down on the grid
    ...[-1, 1].flatMap((s) => [{ x: s * 126, z: -58, h: [18, 40] }, { x: s * 136, z: -30, h: [18, 40] }, { x: s * 138, z: -4, h: [18, 40] }]),
  ];
  return plan;
}

/** Is (x, z) inside a house's footprint grown by `m`? */
export function insideHouse(h, x, z, m = 0) {
  const dx = x - h.x;
  const dz = z - h.z;
  if (Math.abs(dx) > 9 + m || Math.abs(dz) > 9 + m) return false;
  const c = Math.cos(h.ry);
  const s = Math.sin(h.ry);
  return Math.abs(dx * c - dz * s) < h.w / 2 + m && Math.abs(dx * s + dz * c) < h.d / 2 + m;
}

function samples(x0, x1, step, f) {
  const out = [];
  for (let x = x0; x <= x1; x += step) out.push(V3(x, f(x)));
  return out;
}

/** The closed loop moved sideways by `off` (positive: outwards), smoothed where it would fold. */
function offsetLoop(pts, off, inside, passes = 3) {
  const n = pts.length;
  const out = [];
  let last = null;
  for (let i = 0; i < n; i += 3) {
    const t = pts[(i + 2) % n].clone().sub(pts[(i - 2 + n) % n]).normalize();
    const side = V3(-t.z, t.x);
    const s = inside(pts[i].x + side.x * 3, pts[i].z + side.z * 3) ? -1 : 1;
    const p = pts[i].clone().addScaledVector(side, s * off);
    if (last && p.clone().sub(last).dot(t) < 0.1) continue;
    out.push(p);
    last = p;
  }
  for (let k = 0; k < passes; k++) {
    const prev = out.map((p) => p.clone());
    const m = out.length;
    for (let i = 0; i < m; i++) out[i].copy(prev[(i - 1 + m) % m]).add(prev[(i + 1) % m]).addScaledVector(prev[i], 2).multiplyScalar(0.25);
  }
  out.push(out[0].clone());
  return out;
}

/** The stretches of a closed loop where ok(p) holds, joined over the seam. */
function splitRuns(loop, ok) {
  const runs = [];
  let run = null;
  for (const p of loop) {
    if (ok(p)) (run ||= []).push(p);
    else if (run) {
      runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);
  if (runs.length > 1 && ok(loop[0]) && ok(loop.at(-1))) runs[0] = runs.pop().slice(0, -1).concat(runs[0]);
  return runs.filter((r) => r.length > 5);
}

/** Distance to the nearest of some polylines, from a 1 m grid with smooth interpolation (capped at 48). */
function distanceGrid(paths) {
  const MIN = -190;
  const N = 380;
  const cap = 48;
  const g = new Float32Array(N * N).fill(cap);
  for (const path of paths)
    for (let i = 0; i < path.length; i += 2) {
      const p = path[i];
      const cx = Math.round(p.x - MIN);
      const cz = Math.round(p.z - MIN);
      for (let j = Math.max(0, cz - cap); j <= Math.min(N - 1, cz + cap); j++)
        for (let k = Math.max(0, cx - cap); k <= Math.min(N - 1, cx + cap); k++) {
          const d = Math.hypot(k + MIN - p.x, j + MIN - p.z);
          if (d < g[j * N + k]) g[j * N + k] = d;
        }
    }
  return (x, z) => {
    const fx = x - MIN;
    const fz = z - MIN;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    if (ix < 0 || iz < 0 || ix >= N - 1 || iz >= N - 1) return cap;
    const u = fx - ix;
    const v = fz - iz;
    const k = iz * N + ix;
    return mix(mix(g[k], g[k + 1], u), mix(g[k + N], g[k + N + 1], u), v);
  };
}

export { noise };
