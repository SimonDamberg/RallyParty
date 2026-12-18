// The circuit layout: a closed racing line through hand-placed control
// points, the board spaces spread evenly along it, and a pit-lane shortcut.
//
// Driving direction: west along the main straight (south side, nearest the
// overview camera), north up the west side, east along the top with a deep
// "U" loop into the infield, then south down the east side. The pit lane
// cuts straight across the top of the U, skipping it.
import * as THREE from 'three';

// prettier-ignore
const CONTROL = [
  // main straight (heading west)
  [34, 26], [14, 26], [-6, 26], [-26, 26],
  // turn 1: long right-hander onto the west side
  [-40, 24.5], [-49, 18],
  // west side with a left-right kink
  [-52, 7], [-47, -1], [-50, -10],
  // north-west hairpin and the top straight heading east
  [-55, -20], [-50, -29], [-39, -31], [-27, -30],
  // dive into the infield U (west arm heading south)
  [-18, -26], [-15, -16], [-14, -6],
  // the U's hairpin
  [-9, 2], [0, 3], [5, -4],
  // east arm back north, then out to the top again
  [6, -14], [9, -24], [18, -30], [31, -30],
  // north-east sweep and a fast esses down the east side
  [43, -29], [51, -22], [52, -12], [46, -4], [48, 6], [53, 14],
  // final corner onto the main straight
  [50, 23], [44, 26],
];

export const TRACK_W = 5.2;
export const MAIN_SPACES = 54;
export const PIT_SPACES = 6;
export const PIT_W = 3.8;

export function buildCircuit() {
  const pts = CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const length = curve.getLength();
  // Space 0 sits on the main straight; spaces run in the direction of travel.
  const u0 = findStartU(curve);
  const spaceU = [];
  for (let i = 0; i < MAIN_SPACES; i++) spaceU.push((u0 + i / MAIN_SPACES) % 1);
  const spaces = spaceU.map((u) => curve.getPointAt(u));
  const trackPts = curve.getSpacedPoints(900).slice(0, -1);

  // Pit lane: leaves at the top of the U's west arm, runs straight east a
  // little north of the top straight and rejoins at the top of the east arm.
  const nearest = (x, z) => spaces.reduce((best, p, i) => (p.distanceToSquared(new THREE.Vector3(x, 0, z)) < spaces[best].distanceToSquared(new THREE.Vector3(x, 0, z)) ? i : best), 0);
  const fork = nearest(-24, -30);
  const merge = nearest(22, -30);
  const a = spaces[fork];
  const b = spaces[merge];
  const pitZ = Math.min(a.z, b.z) - 7;
  const pitCurve = new THREE.CatmullRomCurve3(
    [a.clone(), new THREE.Vector3(a.x + 5, 0, pitZ + 0.6), new THREE.Vector3(a.x + 11, 0, pitZ), new THREE.Vector3(b.x - 11, 0, pitZ), new THREE.Vector3(b.x - 5, 0, pitZ + 0.6), b.clone()],
    false,
    'centripetal',
  );
  const pitSpaces = [];
  for (let k = 1; k <= PIT_SPACES; k++) pitSpaces.push(pitCurve.getPointAt(k / (PIT_SPACES + 1)));
  return { curve, length, spaceU, spaces, trackPts, fork, merge, pitCurve, pitSpaces, pitZ };
}

/** Arc-length position of the start space: on the main straight at x ≈ 6. */
function findStartU(curve) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < 2000; i++) {
    const u = i / 2000;
    const p = curve.getPointAt(u);
    if (p.z < 20) continue;
    const d = Math.abs(p.x - 6);
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

/** Point-in-polygon (even-odd) on the XZ plane. */
export function insidePolygon(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/** Shortest distance from (x, z) to the polyline `pts` (closed). */
export function distanceToPath(pts, x, z, closed = true) {
  let best = Infinity;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (d < best) best = d;
  }
  return best;
}
