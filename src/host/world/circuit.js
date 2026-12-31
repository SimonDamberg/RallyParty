// The circuit layouts: a closed racing line through hand-placed control
// points, the board spaces spread evenly along it, and a pit-lane shortcut.
//
// The classic layout (the original worlds) drives west along the main straight (south side, nearest the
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

/**
 * Circuit layouts. A layout is a closed racing line through `control` points
 * (x right, z towards the overview camera), where space 0 goes (`startAt`:
 * the nearest point, or `start` for the classic rule: on the main straight
 * south of z, nearest to x), and the pit lane shortcut: from the space
 * nearest `fork` to the one nearest `merge`. The pit lane is a straight
 * `pitGap` metres out from those two spaces, on the side away from the
 * loop it skips, so the track between fork and merge must bend away from
 * the chord on one side. Layouts may run either way round. Keep them about
 * 330-380 m long (6-7 m between spaces) with the skipped loop worth 12-15
 * spaces, so the game plays about the same on every map, and inside the
 * overview camera's view (tools/boardlab checks the rules with --layout).
 */
// prettier-ignore
export const LAYOUTS = {
  classic: { control: CONTROL, start: [6, 20], fork: [-24, -30], merge: [22, -30], pitGap: 7, pitDir: [1, 0] },
  // Meadow: an "H". The pit lane runs north up the west side past a loop
  // into the infield, and a horseshoe hairpin bites in from the east.
  meadow: {
    control: [
      [32.3, 25.5], [13.3, 25.5], [-5.7, 25.5], [-22.8, 24.5], [-36.1, 22.6], [-43.7, 16], [-43.7, 7.4], [-36.1, 1.7],
      [-24.7, -0.2], [-16.1, -1.2], [-11.4, -6.8], [-15.2, -13.5], [-24.7, -14.4], [-34.2, -16.3], [-40.8, -21.1], [-43.7, -28.7],
      [-38, -34.4], [-22.8, -36.3], [-5.7, -34.4], [11.4, -34.4], [28.5, -36.3], [41.8, -32.5], [47.5, -24.9], [42.8, -17.3],
      [32.3, -15.4], [22.8, -13.5], [17.1, -7.8], [21.8, -2.1], [32.3, -1.2], [42.8, 1.7], [49.4, 8.4], [49.4, 17.8],
      [42.8, 23.5],
    ],
    startAt: [6, 27], fork: [-44, 16], merge: [-44, -30], pitGap: 7,
  },
  // Bay: anticlockwise. The beach straight in front, a peak at the back, a
  // pier loop out to the west, and a diagonal pit lane across a round bite
  // on the east side.
  bay: {
    control: [
      [-36, 27], [-16, 28], [4, 28], [24, 27], [40, 25], [49, 18], [46, 9], [34, 13],
      [21, 12], [10, 5], [5, -6], [8, -16], [13, -22], [11, -31], [2, -37], [-7, -34],
      [-14, -25], [-22, -17], [-34, -16], [-48, -17], [-56, -12], [-56, -4], [-48, -1], [-36, -1],
      [-29, 3], [-32, 11], [-40, 18], [-44, 24],
    ],
    startAt: [-6, 28], fork: [46, 9], merge: [13, -22], pitGap: 7,
  },
  // Frost: the start is on the back straight, and the pit lane runs along
  // the front, past a zigzag of switchback hairpins.
  frost: {
    control: [
      [-40, -36], [-18, -37], [4, -37], [26, -36], [42, -33], [53, -24], [58, -11], [56, 3],
      [49, 14], [39, 22], [30, 19], [28, 11], [22, 6], [16, 11], [15, 19], [9, 24],
      [3, 19], [2, 11], [-4, 6], [-10, 11], [-11, 19], [-18, 26], [-32, 28], [-46, 26],
      [-55, 17], [-59, 3], [-57, -12], [-51, -26],
    ],
    startAt: [-6, -37], fork: [37, 23], merge: [-17, 26], pitGap: 7,
  },
  // Uppsala NYE: a dog-bone, a loop on each side of the old town joined by a
  // pinched waist. The start is at the front of the waist, and the pit lane
  // runs straight across the back, past the other pinch.
  nye: {
    control: [
      [12, 12], [0, 10], [-12, 13], [-24, 23], [-38, 26], [-50, 20], [-58, 8], [-60, -6],
      [-57, -20], [-48, -31], [-35, -37], [-22, -35], [-12, -25], [0, -19], [12, -25], [22, -35],
      [35, -37], [48, -31], [57, -20], [60, -6], [58, 8], [50, 20], [38, 26], [24, 23],
    ],
    startAt: [2, 10], fork: [-35, -37], merge: [35, -37], pitGap: 7,
  },
};

export const TRACK_W = 5.2;
export const MAIN_SPACES = 54;
export const PIT_SPACES = 6;
export const PIT_W = 3.8;

export function buildCircuit(layout = LAYOUTS.classic) {
  const pts = layout.control.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const length = curve.getLength();
  // Space 0 sits on the main straight; spaces run in the direction of travel.
  const u0 = layout.startAt ? nearestU(curve, layout.startAt) : findStartU(curve, layout.start);
  const spaceU = [];
  for (let i = 0; i < MAIN_SPACES; i++) spaceU.push((u0 + i / MAIN_SPACES) % 1);
  const spaces = spaceU.map((u) => curve.getPointAt(u));
  const trackPts = curve.getSpacedPoints(900).slice(0, -1);

  // Pit lane: a straight from the fork space to the merge space, `pitGap`
  // metres out on the side away from the loop it skips (the outside).
  const nearest = (x, z) => spaces.reduce((best, p, i) => (p.distanceToSquared(new THREE.Vector3(x, 0, z)) < spaces[best].distanceToSquared(new THREE.Vector3(x, 0, z)) ? i : best), 0);
  const fork = nearest(...layout.fork);
  const merge = nearest(...layout.merge);
  const a = spaces[fork];
  const b = spaces[merge];
  const dir = layout.pitDir ? new THREE.Vector3(layout.pitDir[0], 0, layout.pitDir[1]).normalize() : b.clone().sub(a).setY(0).normalize();
  let out = new THREE.Vector3(dir.z, 0, -dir.x); // left of the fork → merge direction
  let side = 0;
  for (let k = 1; k < 16; k++) {
    const u = (spaceU[fork] + ((((spaceU[merge] - spaceU[fork] + 1) % 1) * k) / 16)) % 1;
    side += curve.getPointAt(u).sub(a).dot(out);
  }
  if (side > 0) out.negate(); // the skipped loop is on the left: the lane goes right
  const ad = a.dot(dir);
  const bd = b.dot(dir);
  const offset = Math.max(a.dot(out), b.dot(out)) + layout.pitGap;
  const at = (s, o) => dir.clone().multiplyScalar(s).addScaledVector(out, o);
  const pitCurve = new THREE.CatmullRomCurve3([a.clone(), at(ad + 5, offset - 0.6), at(ad + 11, offset), at(bd - 11, offset), at(bd - 5, offset - 0.6), b.clone()], false, 'centripetal');
  const pitSpaces = [];
  for (let k = 1; k <= PIT_SPACES; k++) pitSpaces.push(pitCurve.getPointAt(k / (PIT_SPACES + 1)));
  // Frame for the pit buildings: local x along the lane, local -z = out (away from the track).
  const pit = { dir, out, offset, from: ad, to: bd, mid: at((ad + bd) / 2, offset), yaw: Math.atan2(-out.x, -out.z), length: bd - ad };
  const pitZ = pit.mid.z; // (for the classic layout: the lane's z)
  return { curve, length, spaceU, spaces, trackPts, fork, merge, pitCurve, pitSpaces, pitZ, pit, view: layout.view || null };
}

/** Arc-length position nearest to (x, z). */
export function nearestU(curve, [x, z]) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < 2000; i++) {
    const p = curve.getPointAt(i / 2000);
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i / 2000;
    }
  }
  return best;
}

/** Arc-length position of the start space: on the main straight (z > zMin) nearest to x. */
function findStartU(curve, [x0, zMin] = [6, 20]) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < 2000; i++) {
    const u = i / 2000;
    const p = curve.getPointAt(u);
    if (p.z < zMin) continue;
    const d = Math.abs(p.x - x0);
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
