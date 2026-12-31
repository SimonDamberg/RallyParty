import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from '../../shared/palette.js';
import {
  asphaltTexture,
  kerbTexture,
  checkerTexture,
  bannerTexture,
  padTexture,
  glowTexture,
} from './textures.js';
import { CameraRig, CarShot } from './boardCamera.js';
import { buildCircuit, insidePolygon, nearestU, TRACK_W, PIT_W, MAIN_SPACES } from './circuit.js';
import { sceneryTime } from './sceneryTime.js';

export const SPACE_STYLE = {
  start: { color: '#f4f1ec', icon: '', name: 'Start' },
  boost: { color: palette.flag.green, icon: '+', name: 'Bonus' },
  penalty: { color: palette.flag.red, icon: '−', name: 'Straff' },
  radio: { color: palette.flag.blue, icon: '?', name: 'Teamradio' },
  hazard: { color: palette.flag.yellow, icon: '!', name: 'Olycka' },
  drs: { color: palette.space.drs, icon: '', name: 'DRS-zon' },
  quiz: { color: palette.space.quiz, icon: '', name: 'Annas frågesport' },
};
const TYPE_CODES = { S: 'start', B: 'boost', R: 'penalty', L: 'radio', U: 'hazard', D: 'drs', Q: 'quiz' };

// Board layout -------------------------------------------------------------
// The circuit itself lives in circuit.js. Space 0 is on the main straight;
// the pit lane shortcut skips the infield U (see circuit.js for the shape).
// prettier-ignore
const MAIN_TYPES = ('SDBRBLBRQB' + 'UBLBDRBQLB' + 'UBRBDLBRBQ' + 'BLBUQRBDLB' + 'RBQLBUBRQB' + 'DLBR').slice(0, MAIN_SPACES);
const PIT_TYPES = 'RLURLR';
export const BOARD_CAR_SCALE = 0.8;
const UP = new THREE.Vector3(0, 1, 0);
const SWAY = 0.25; // how far the lobby's camera sways to either side (radians)

/**
 * Flat strip following a path. `pts` are sample points, `a`/`b` lateral
 * offsets (negative = left of travel), v texture coordinate in meters / vScale.
 */
export function ribbon(pts, a, b, y, vScale, closed) {
  const pos = [];
  const uv = [];
  const idx = [];
  let dist = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const t = next.clone().sub(prev).normalize();
    const side = new THREE.Vector3(-t.z, 0, t.x); // right of travel
    if (i > 0) dist += pts[i].distanceTo(pts[i - 1]);
    const p = pts[i];
    pos.push(p.x + side.x * a, y, p.z + side.z * a, p.x + side.x * b, y, p.z + side.z * b);
    uv.push(0, dist / vScale, 1, dist / vScale);
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const i0 = i * 2;
    const i1 = ((i + 1) % n) * 2;
    idx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1);
  }
  if (closed) {
    // duplicate the seam so v doesn't wrap backwards
    const p = pts[0];
    const t = pts[1].clone().sub(pts[n - 1]).normalize();
    const side = new THREE.Vector3(-t.z, 0, t.x);
    dist += pts[0].distanceTo(pts[n - 1]);
    pos.push(p.x + side.x * a, y, p.z + side.z * a, p.x + side.x * b, y, p.z + side.z * b);
    uv.push(0, dist / vScale, 1, dist / vScale);
    const last = idx.length - 6;
    idx[last + 1] = n * 2;
    idx[last + 4] = n * 2;
    idx[last + 5] = n * 2 + 1;
  }
  // Make sure triangles face up (winding depends on travel direction and a/b order)
  const v = (k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  const nrm = v(idx[1]).sub(v(idx[0])).cross(v(idx[2]).sub(v(idx[0])));
  if (nrm.y < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class Board {
  /** @param {import('./worlds/base.js').World} world the scenery around the circuit (already preloaded) */
  constructor(world) {
    this.world = world;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 1600);
    this.nodes = [];
    this.updaters = [];
    this.trophyNode = null;
    this.trophyUp = 0; // 0 on its space … 1 hovering over a car that is there
    this.cars = () => []; // (the game tells which cars are on the board)
    // the camera: what to look at, and from where (a car being filmed has its own shot, see follow())
    this.camTarget = new THREE.Vector3(0, 0, 0);
    this.camOffset = new THREE.Vector3(0, 48, 44);
    this.rig = new CameraRig();
    this.rig.snap(this.camTarget, this.camOffset);
    this.shot = new CarShot(world.look?.film);
    this.filming = false; // following a car (with `shot`) rather than looking at a place
    this.clear = { at: new THREE.Vector3(), up: 1.9, r: 0, goal: 0 }; // the view kept clear of lamp posts and trees
    this.push = 0; // how far the camera creeps in while it holds a shot, 0..1
    this._held = 0;
    this.orbit = 0; // >0 slowly sways the camera (lobby / overview)
    this.sway = SWAY; // how far it goes to either side, in radians
    this.soft = 1; // how soft what's out of focus is, for worlds with a lens (see lens.js)
    this.wide = 0; // the shape (width / height) this shot needs: a narrower window gets a smaller picture
    this._look = new THREE.Vector3();
    this._pos = new THREE.Vector3();
    this.occluders = []; // tall props that fade out when they block the view
    this._orbitAngle = 0;

    // Each step's new objects get a role tag (userData.lab) for the world lab's masks.
    const step = (role, fn) => {
      const before = new Set(this.scene.children);
      fn();
      for (const o of this.scene.children) if (!before.has(o) && !o.userData.lab) o.userData.lab = role;
    };
    // the shared clock for every world's animated shaders (water, wind, bobbing boats, clouds)
    this.updaters.push((dt, t) => (sceneryTime.value = t));
    step('sky', () => world.setupEnvironment(this)); // sky, fog, sun → this.sun, this.hemi, this._sunOffset
    this._buildGraph();
    step('scenery', () => world.buildGround(this)); // → this.lawnBounds
    // A world can bring its own version of any game piece (the clay worlds do).
    const piece = (name, own) => (world[name] ? world[name](this) : own.call(this));
    step('track', () => piece('buildTrack', this._buildTrack));
    step('space', () => piece('buildSpaces', this._buildSpaces));
    step('track', () => piece('buildPitLane', this._buildPitLane));
    step('trackside', () => piece('buildTrackside', this._buildTrackside));
    step('trackside', () => world.buildGrandstands(this)); // → this.grandstands
    step('scenery', () => world.buildScenery(this));
    step('trophy', () => piece('buildTrophy', this._buildTrophy));
  }

  // --- graph -------------------------------------------------------------
  _buildGraph() {
    const c = (this.circuit = buildCircuit(this.world.circuitLayout));
    c.spaces.forEach((p, i) => {
      this.nodes.push({ id: i, pos: p.clone(), type: TYPE_CODES[MAIN_TYPES[i]], next: [(i + 1) % c.spaces.length], u: c.spaceU[i] });
    });
    const FORK = c.fork;
    const MERGE = c.merge;
    const firstPit = this.nodes.length;
    c.pitSpaces.forEach((p, k) => {
      const id = this.nodes.length;
      this.nodes.push({
        id,
        pos: p.clone(),
        type: TYPE_CODES[PIT_TYPES[k % PIT_TYPES.length]],
        next: [k === c.pitSpaces.length - 1 ? MERGE : id + 1],
        pit: true,
        pu: (k + 1) / (c.pitSpaces.length + 1),
      });
    });
    const fork = this.nodes[FORK];
    fork.next = [FORK + 1, firstPit];
    fork.choices = ['Stora banan', 'Genväg genom depån'];
    this.startNode = 0;
    this.forkNode = FORK;
    this.mergeNode = MERGE;
    for (const n of this.nodes) {
      n.dir = (n.pit ? c.pitCurve.getTangentAt(n.pu) : c.curve.getTangentAt(n.u)).setY(0).normalize();
      n.surfaceY = 0.06;
    }
    // Paths between connected spaces, so cars follow the curves instead of cutting corners.
    this.edges = new Map();
    const sample = (curve, u0, u1, steps = 12) => {
      if (u1 < u0) u1 += 1;
      const out = [];
      for (let i = 0; i <= steps; i++) out.push(curve.getPointAt((u0 + ((u1 - u0) * i) / steps) % 1));
      return out;
    };
    for (const n of this.nodes) {
      for (const to of n.next) {
        const m = this.nodes[to];
        let path;
        if (!n.pit && !m.pit) path = sample(c.curve, n.u, m.u);
        else path = sample(c.pitCurve, n.pit ? n.pu : 0, m.pit ? m.pu : 1);
        this.edges.set(`${n.id}>${to}`, path);
      }
    }
    // Spread trophy spots around the lap (and one in the pit lane)
    const N = c.spaces.length;
    this._trophyCandidates = [6, 13, 19, 27, 31, 40, 46].map((k) => Math.round((k / 54) * N)).concat([firstPit + 2]);
    this.trackPts = c.trackPts;
    this.curve = c.curve;
    // Where scenery must not go: inside the circuit, near the track, the pit complex.
    this._clearance = makeClearance([c.trackPts, c.pitCurve.getSpacedPoints(80)]);
  }

  /** Points along the track from space `from` to space `to` (or null if not connected). */
  pathBetween(from, to) {
    return this.edges.get(`${from}>${to}`) || null;
  }

  /** True when (x, z) is inside the circuit or within `margin` of any track surface. */
  isTrackArea(x, z, margin = 0) {
    if (insidePolygon(this.trackPts, x, z)) return true;
    // the pit complex: the lane and the garages behind it
    const pit = this.circuit.pit;
    const along = x * pit.dir.x + z * pit.dir.z;
    const out = x * pit.out.x + z * pit.out.z;
    if (out > pit.offset - 2 && out < pit.offset + 16 && along > pit.from - 6 && along < pit.to + 6) return true;
    return this._clearance(x, z) < margin;
  }

  get trophyCandidates() {
    return this._trophyCandidates;
  }

  _buildTrack() {
    const s = this.scene;
    const pts = this.trackPts;
    const hw = TRACK_W / 2;
    const asphalt = new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.82 });
    const track = new THREE.Mesh(ribbon(pts, -hw, hw, 0.02, TRACK_W, true), asphalt);
    track.receiveShadow = true;
    s.add(track);
    // run-off apron (slightly lighter tarmac strip) outside the track
    const apronMat = new THREE.MeshStandardMaterial({ color: '#6d6a66', roughness: 1 });
    for (const sign of [-1, 1]) {
      const apron = new THREE.Mesh(ribbon(pts, sign * hw, sign * (hw + 1.4), 0.012, 4, true), apronMat);
      apron.receiveShadow = true;
      s.add(apron);
    }
    // white edge lines
    const white = new THREE.MeshStandardMaterial({ color: '#cfc9c2', roughness: 0.95 });
    for (const sign of [-1, 1]) {
      const line = new THREE.Mesh(ribbon(pts, sign * (hw - 0.32), sign * (hw - 0.18), 0.025, 4, true), white);
      line.receiveShadow = true;
      s.add(line);
    }
    // kerbs on corners: find runs of high curvature
    const n = pts.length;
    const curv = pts.map((p, i) => {
      const a = pts[(i - 3 + n) % n];
      const b = pts[(i + 3) % n];
      const t1 = p.clone().sub(a).normalize();
      const t2 = b.clone().sub(p).normalize();
      return t1.angleTo(t2);
    });
    const kerb = new THREE.MeshStandardMaterial({ map: kerbTexture(), roughness: 0.55 });
    const runs = [];
    let run = null;
    for (let i = 0; i < n; i++) {
      if (curv[i] > 0.05) {
        if (!run) run = [];
        run.push(pts[i]);
      } else if (run) {
        runs.push(run);
        run = null;
      }
    }
    if (run) runs.push(run);
    const kerbGeos = [];
    for (const r of runs) {
      if (r.length < 6) continue;
      for (const sign of [-1, 1]) kerbGeos.push(ribbon(r, sign * hw, sign * (hw + 0.7), 0.04, 1.6, false).toNonIndexed());
    }
    if (kerbGeos.length) {
      const k = new THREE.Mesh(mergeGeometries(kerbGeos), kerb);
      k.receiveShadow = true;
      s.add(k);
    }
    this.cornerRuns = runs;

    // Chequered start/finish line across the track, just ahead of the start space
    const start = this.nodes[0];
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(TRACK_W, 0.9),
      new THREE.MeshStandardMaterial({ map: checkerTexture(8), roughness: 0.6 }),
    );
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = Math.atan2(start.dir.x, start.dir.z) + Math.PI / 2;
    line.position.copy(start.pos).addScaledVector(start.dir, 1.8).setY(0.03);
    line.receiveShadow = true;
    s.add(line);
  }

  _buildSpaces() {
    // A light rim separates the spaces from dark asphalt (the world lab measured the old dark rim at half the target contrast).
    const rim = this.world.spaceRim || palette.ivory;
    const ringMat = new THREE.MeshStandardMaterial({ color: rim, emissive: rim, emissiveIntensity: 0.12, metalness: 0.2, roughness: 0.45 });
    const padGeo = new THREE.CircleGeometry(1.28, 40);
    const ringGeo = new THREE.TorusGeometry(1.32, 0.09, 8, 48).rotateX(-Math.PI / 2);
    const rings = new THREE.InstancedMesh(ringGeo, ringMat, this.nodes.length);
    rings.receiveShadow = true;
    this.scene.add(rings);
    for (const n of this.nodes) {
      const st = SPACE_STYLE[n.type];
      const tex = padTexture(n.type, st);
      const pad = new THREE.Mesh(
        padGeo,
        new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          emissive: '#ffffff',
          emissiveMap: tex,
          emissiveIntensity: 0.05,
          roughness: 0.45,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = Math.atan2(n.dir.x, n.dir.z) + Math.PI;
      pad.position.copy(n.pos).setY(0.045);
      pad.receiveShadow = true;
      rings.setMatrixAt(n.id, new THREE.Matrix4().makeTranslation(n.pos.x, 0.05, n.pos.z));
      this.scene.add(pad);
      n.mesh = pad;
    }
  }

  _buildPitLane() {
    const s = this.scene;
    const c = this.circuit;
    const pts = c.pitCurve.getSpacedPoints(80);
    const lane = new THREE.Mesh(
      ribbon(pts, -PIT_W / 2, PIT_W / 2, 0.018, PIT_W, false),
      new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.85, color: '#d9d6d2' }),
    );
    lane.receiveShadow = true;
    s.add(lane);
    const yellow = new THREE.MeshStandardMaterial({ color: palette.flag.yellow, roughness: 0.6 });
    for (const sign of [-1, 1]) s.add(new THREE.Mesh(ribbon(pts, sign * (PIT_W / 2 - 0.2), sign * (PIT_W / 2 - 0.08), 0.022, 4, false), yellow));

    // The pit building sits along the straight middle part of the lane, on its
    // outer side. The group's local x runs along the lane and local -z points away from the track.
    const group = new THREE.Group();
    group.position.copy(c.pit.mid);
    group.rotation.y = c.pit.yaw;
    group.userData.lab = 'trackside';
    s.add(group);
    const len = c.pit.length - 26;

    // Pit wall on the +z side (towards the track) with banner
    const wallMat = new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.6 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 0.8, 0.35), wallMat);
    wall.position.set(0, 0.4, PIT_W / 2 + 0.5);
    const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.42), new THREE.MeshStandardMaterial({ color: palette.brand[600] }));
    top.position.set(0, 0.84, PIT_W / 2 + 0.5);
    wall.castShadow = wall.receiveShadow = top.castShadow = true;
    group.add(wall, top);
    const fenceBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(len * 0.8, 0.5),
      new THREE.MeshStandardMaterial({ map: bannerTexture('RALLYPARTY GRAND PRIX'), roughness: 0.6 }),
    );
    fenceBanner.position.set(0, 0.4, PIT_W / 2 + 0.3);
    fenceBanner.rotation.y = Math.PI;
    group.add(fenceBanner);

    // Garages on the -z side (fade out if they block the camera)
    const garage = new THREE.Group();
    group.add(garage);
    this._occluder(garage);
    const depth = 5;
    const building = new THREE.Mesh(
      new THREE.BoxGeometry(len, 3.4, depth),
      new THREE.MeshStandardMaterial({ color: '#e9e4de', roughness: 0.7 }),
    );
    building.position.set(0, 1.7, -PIT_W / 2 - 0.8 - depth / 2);
    building.castShadow = building.receiveShadow = true;
    garage.add(building);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(len + 0.6, 0.4, depth + 1.6),
      new THREE.MeshStandardMaterial({ color: palette.brand[700], roughness: 0.5, metalness: 0.2 }),
    );
    roof.position.set(0, 3.6, -PIT_W / 2 - 0.8 - depth / 2 + 0.6);
    roof.castShadow = true;
    garage.add(roof);
    // glass hospitality level on top
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(len - 2, 1.4, depth - 1.2),
      new THREE.MeshPhysicalMaterial({ color: '#7fa6c4', roughness: 0.08, metalness: 0.6, transmission: 0, clearcoat: 1 }),
    );
    glass.position.set(0, 4.5, -PIT_W / 2 - 0.8 - depth / 2);
    garage.add(glass);
    const glassRoof = roof.clone();
    glassRoof.position.y = 5.35;
    glassRoof.scale.set(0.95, 0.6, 0.85);
    garage.add(glassRoof);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(len * 0.6, 0.9),
      new THREE.MeshStandardMaterial({ map: bannerTexture('DEPÅ', { bg: palette.carbon[900] }), roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0.15, emissiveMap: bannerTexture('DEPÅ', { bg: palette.carbon[900] }) }),
    );
    sign.position.set(0, 3.6, -PIT_W / 2 - 0.8 + 1.42);
    garage.add(sign);
    const doors = 6;
    const doorW = len / doors;
    const teamColors = ['#830017', '#FF7A1A', '#1E5BFF', '#00A86B', '#7B3FE4', '#00C2B2'];
    for (let i = 0; i < doors; i++) {
      const x = -len / 2 + doorW * (i + 0.5);
      const door = new THREE.Mesh(
        new THREE.PlaneGeometry(doorW - 0.6, 2.3),
        new THREE.MeshStandardMaterial({ color: '#141216', roughness: 0.9 }),
      );
      door.position.set(x, 1.15, -PIT_W / 2 - 0.79);
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(doorW - 0.6, 0.45),
        new THREE.MeshStandardMaterial({ color: teamColors[i], emissive: teamColors[i], emissiveIntensity: 0.4 }),
      );
      board.position.set(x, 2.75, -PIT_W / 2 - 0.79);
      const light = new THREE.Mesh(
        new THREE.PlaneGeometry(doorW - 1.2, 0.08),
        new THREE.MeshBasicMaterial({ color: '#fff6e0' }),
      );
      light.position.set(x, 2.3, -PIT_W / 2 - 0.78);
      garage.add(door, board, light);
    }
  }

  _buildTrackside() {
    const s = this.scene;
    const hw = TRACK_W / 2;
    const pts = this.trackPts;
    const n = pts.length;
    const sideAt = (i) => {
      const t = pts[(i + 1) % n].clone().sub(pts[(i - 1 + n) % n]).normalize();
      return { t, side: new THREE.Vector3(-t.z, 0, t.x) };
    };
    // Which side is "outside"? The side whose offset point lies outside the circuit
    // polygon; corners use the turn direction instead.
    const outsideSign = (i) => {
      const { side } = sideAt(i);
      const p = pts[i].clone().addScaledVector(side, hw + 3);
      return insidePolygon(pts, p.x, p.z) ? -1 : 1;
    };
    const turnSign = (i) => {
      const a = pts[(i - 6 + n) % n];
      const b = pts[(i + 6) % n];
      const t1 = pts[i].clone().sub(a);
      const t2 = b.clone().sub(pts[i]);
      return Math.sign(t1.x * t2.z - t1.z * t2.x) || 1; // >0: turning right (towards +side)
    };
    const curvAt = (i) => {
      const a = pts[(i - 3 + n) % n];
      const b = pts[(i + 3) % n];
      return pts[i].clone().sub(a).normalize().angleTo(b.clone().sub(pts[i]).normalize());
    };
    const clearOfTrack = (p, need) => {
      for (let j = 0; j < n; j += 3) if (pts[j].distanceTo(p) < need) return false;
      return !this._nearPit(p, 3);
    };

    // Tyre barriers on the outside of corners (instanced stacks)
    const tyreGeo = new THREE.TorusGeometry(0.32, 0.16, 10, 20);
    const tyreMats = [
      new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: palette.carbon[200], roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: palette.brand[500], roughness: 0.8 }),
    ];
    const tyreSpots = [];
    const index = new Map(pts.map((p, i) => [p, i]));
    for (const run of this.cornerRuns) {
      for (let k = 0; k < run.length; k += 2) {
        const i = index.get(run[k]);
        if (curvAt(i) < 0.075) continue; // only the tighter corners get tyre walls
        const sgn = -turnSign(i);
        const { side } = sideAt(i);
        const base = pts[i].clone().addScaledVector(side, sgn * (hw + 3.4));
        if (!clearOfTrack(base, hw + 3.2)) continue;
        for (let h = 0; h < 3; h++) tyreSpots.push({ p: base.clone().setY(0.16 + h * 0.3), c: (k / 2 + h) % 3 });
      }
    }
    for (let c = 0; c < 3; c++) {
      const list = tyreSpots.filter((t) => t.c === c);
      const inst = new THREE.InstancedMesh(tyreGeo, tyreMats[c], list.length);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
      list.forEach((t, i) => inst.setMatrixAt(i, m.compose(t.p, q, new THREE.Vector3(1, 1, 1))));
      inst.castShadow = true;
      s.add(inst);
    }

    // Advertising boards along straights (outside)
    const ads = this.world.ads;
    const adSchemes = [
      { bg: palette.brand[600], fg: palette.ivory },
      { bg: palette.carbon[900], fg: palette.gold[400] },
      { bg: palette.ivory, fg: palette.brand[600], accent: palette.brand[600] },
    ];
    const corner = new Set(this.cornerRuns.flat());
    const backMat = new THREE.MeshStandardMaterial({ color: palette.carbon[800] });
    const adMats = ads.map((t, i) => new THREE.MeshStandardMaterial({ map: bannerTexture(t, adSchemes[i % adSchemes.length]), roughness: 0.5 }));
    const boards = [];
    let adIndex = 0;
    for (let i = 0; i < n; i += 13) {
      if (corner.has(pts[i])) continue;
      const { side } = sideAt(i);
      let sgn = outsideSign(i);
      let at = pts[i].clone().addScaledVector(side, sgn * (hw + 2.4));
      if (!clearOfTrack(at, hw + 2.2)) {
        sgn = -sgn;
        at = pts[i].clone().addScaledVector(side, sgn * (hw + 2.4));
        if (!clearOfTrack(at, hw + 2.2)) continue;
      }
      if (at.distanceTo(this.nodes[0].pos) < 7) continue; // keep the grid clear
      boards.push({ at: at.setY(0.6), rot: Math.atan2(-side.x * sgn, -side.z * sgn), ad: adIndex % ads.length });
      adIndex++;
    }
    // one instanced mesh for the board backs and one per ad face
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const one = new THREE.Vector3(1, 1, 1);
      const backs = new THREE.InstancedMesh(new THREE.BoxGeometry(4.2, 0.9, 0.12), backMat, boards.length);
      boards.forEach((b, i) => backs.setMatrixAt(i, m.compose(b.at, q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot), one)));
      backs.castShadow = true;
      s.add(backs);
      const face = new THREE.PlaneGeometry(4.1, 0.82).translate(0, 0, 0.065);
      adMats.forEach((mat, a) => {
        const list = boards.filter((b) => b.ad === a);
        if (!list.length) return;
        const im = new THREE.InstancedMesh(face, mat, list.length);
        list.forEach((b, i) => im.setMatrixAt(i, m.compose(b.at, q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot), one)));
        s.add(im);
      });
    }

    // Start gantry with five start lights over the start straight
    const start = this.nodes[0];
    const gx = start.pos.clone().addScaledVector(start.dir, 3.4);
    const gantry = new THREE.Group();
    gantry.position.copy(gx);
    gantry.rotation.y = Math.atan2(start.dir.x, start.dir.z);
    const steel = new THREE.MeshStandardMaterial({ color: palette.carbon[700], metalness: 0.7, roughness: 0.35 });
    for (const x of [-hw - 1.1, hw + 1.1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.2, 0.35), steel);
      post.position.set(x, 2.6, 0);
      post.castShadow = true;
      gantry.add(post);
      this._occluder(post, { tag: 'gantry' });
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(TRACK_W + 2.6, 0.9, 0.5), steel);
    beam.position.set(0, 4.9, 0);
    beam.castShadow = true;
    gantry.add(beam);
    const beamFace = new THREE.Mesh(
      new THREE.PlaneGeometry(TRACK_W + 2.4, 0.5),
      new THREE.MeshStandardMaterial({ map: bannerTexture('RALLYPARTY', { bg: palette.brand[600] }) }),
    );
    beamFace.position.set(0, 5.55, 0.26);
    const beamTop = beamFace.clone();
    beamTop.rotation.y = Math.PI;
    beamTop.position.z = -0.26;
    gantry.add(beamFace, beamTop);
    this.startLights = [];
    for (let i = 0; i < 5; i++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.3), new THREE.MeshStandardMaterial({ color: '#0c0c0e' }));
      pod.position.set((i - 2) * 0.75, 4.9, -0.36);
      const lamp = new THREE.Mesh(
        new THREE.CircleGeometry(0.18, 20),
        new THREE.MeshStandardMaterial({ color: '#2a0a0c', emissive: '#ff1a2a', emissiveIntensity: 0 }),
      );
      lamp.position.set((i - 2) * 0.75, 4.9, -0.52);
      lamp.rotation.y = Math.PI;
      gantry.add(pod, lamp);
      this.startLights.push(lamp);
    }
    s.add(gantry);
    this._occluder(gantry, { tag: 'gantry', auto: false }); // hidden in the lobby shot
  }

  _nearPit(p, margin) {
    const c = this.circuit;
    if (!this._pitPts) this._pitPts = c.pitCurve.getSpacedPoints(60);
    for (const q of this._pitPts) if (Math.hypot(q.x - p.x, q.z - p.z) < PIT_W / 2 + margin) return true;
    return false;
  }

  /** Light up `count` of the gantry start lights (0 = all off). */
  setStartLights(count) {
    this.startLights?.forEach((l, i) => (l.material.emissiveIntensity = i < count ? (this.startLightLevel ?? 4) : 0));
  }

  _buildTrophy() {
    const g = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: '#ffcf4a', metalness: 1, roughness: 0.18 });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 0.8, 32, 1, true), gold);
    cup.position.y = 1.1;
    const cupBottom = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 8), gold);
    cupBottom.position.y = 0.72;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 12), gold);
    stem.position.y = 0.45;
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.42, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: palette.brand[700], roughness: 0.3, metalness: 0.4 }),
    );
    base.position.y = 0.2;
    g.add(cup, cupBottom, stem, base);
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16, Math.PI), gold);
      h.position.set(side * 0.55, 1.15, 0);
      h.rotation.z = (side * -Math.PI) / 2;
      g.add(h);
    }
    g.traverse((o) => (o.castShadow = true));
    // light beam + sparkles
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.4, 14, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffd77a', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    beam.position.y = 7;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffcf4a', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(4, 4, 1);
    glow.position.y = 2.4;
    const holder = new THREE.Group();
    g.position.y = 1.6;
    holder.add(g, beam, glow);
    this.scene.add(holder);
    this.trophy = holder;
    holder.visible = false;
    this.updaters.push((dt, t) => {
      g.rotation.y += dt * 1.5;
      g.position.y = 1.6 + this.trophyUp * 1.7 + Math.sin(t * 2.5) * 0.15;
      glow.material.opacity = 0.55 + Math.sin(t * 4) * 0.2;
      beam.material.opacity = 0.1 + Math.sin(t * 2) * 0.03;
    });
  }

  /** The trophy makes way: it hops up over a car that stands on its space or drives past. */
  _liftTrophy(dt) {
    if (!this.trophy?.visible) return;
    const at = this.trophy.position;
    const over = this.cars().some((m) => Math.hypot(m.position.x - at.x, m.position.z - at.z) < 2.7);
    const h = Math.min(dt, 1 / 30);
    this._up = ((this._up || 0) + ((over ? 1 : 0) - this.trophyUp) * 130 * h) * Math.exp(-13 * h);
    this.trophyUp = Math.max(0, this.trophyUp + this._up * h);
  }

  placeTrophy(nodeId) {
    this.trophyNode = nodeId;
    this.trophy.visible = true;
    this.trophy.position.copy(this.nodes[nodeId].pos);
  }

  // --- camera --------------------------------------------------------------
  /** Another shot, of a place: everything the last one had set is over. The camera glides there. */
  _place(secs = null) {
    this.focus = this.fadeTags = null;
    this.filming = false;
    this.push = this._held = 0;
    this.sway = SWAY;
    this.soft = 1;
    this.wide = 0;
    this.clear.goal = 0;
    this.rig.cue(secs);
  }

  overview(secs = null) {
    this._place(secs);
    // Whole circuit in frame, tilted enough to show the world beyond it. The
    // pitch is part of the world's look (the world lab tunes it).
    const pitch = THREE.MathUtils.degToRad(this.world.look?.camOverview ?? 32);
    const view = this.world.framing || this.circuit.view;
    // (a tall picture, the demo on a phone, needs a step back to show more than the middle)
    const back = Math.min(1.35, Math.max(1, 1.15 / (innerWidth / innerHeight)));
    const dist = (view?.dist ?? 113) * back;
    // lift: aim higher from the same place, for more sky and less foreground
    const lift = (view?.lift ?? 0) + (back - 1) * 40;
    this.camTarget.set(view?.target?.[0] ?? 0, lift, view?.target?.[1] ?? -8);
    this.camOffset.set(0, Math.sin(pitch) * dist - lift, Math.cos(pitch) * dist);
    this.push = 0.06;
  }

  /** Unit vector pointing from the start line away from the infield. */
  _startOutward() {
    const n = this.nodes[0];
    const side = new THREE.Vector3(-n.dir.z, 0, n.dir.x);
    return side.multiplyScalar(Math.sign(side.dot(n.pos.clone().setY(0))) || 1);
  }

  /**
   * Lobby: across the grid from its front corner, with every car in the picture and Anna behind them.
   * The join card is on the left, so the cars stand to the right of it. In the demo (`centred`) there is
   * no card, and the first car on the grid, yours, is in the middle. A world can have its lobby somewhere
   * else on the circuit, with something worth seeing behind the cars (world.lobby).
   */
  gridView(centred = false) {
    this._place();
    if (this.world.lobby) return this._lobbyView(this.world.lobby, centred);
    const n = this.nodes[0];
    const out = this._startOutward();
    const ahead = n.dir.clone().multiplyScalar(-9.5).addScaledVector(out, -7).setY(0).normalize();
    const right = new THREE.Vector3(-ahead.z, 0, ahead.x);
    // camLobby (world look) tilts the camera up to show more of the world behind the grid
    const far = centred ? 12.2 : 13.6;
    const down = centred ? 8.4 : 8.5 - (this.world.look?.camLobby ?? 0) * 1.15;
    const high = 4.8;
    this.camTarget.copy(n.pos).addScaledVector(n.dir, -1.3).addScaledVector(out, centred ? -0.5 : 0);
    if (!centred) this.camTarget.addScaledVector(right, -3.3);
    this.camTarget.y += high - far * Math.tan(THREE.MathUtils.degToRad(down));
    this.camOffset.copy(ahead).multiplyScalar(-far).setY(n.pos.y + high - this.camTarget.y);
    // The cars sit off-centre (right of the lobby panel): keep them clear of occluders too.
    this.focus = [n.pos.clone().setY(0.6), n.pos.clone().addScaledVector(n.dir, -2.5).setY(0.6)];
    this.fadeTags = new Set(['gantry', 'around']); // ('around': a grandstand that the camera is inside of)
  }

  /** The lobby of a world that has a place of its own for it: { at, view, demoView, sway, soft }, see nye/town.js. */
  _lobbyView({ view, demoView = view, sway = SWAY, soft = 1 }, centred) {
    const { from, look } = centred ? demoView : view;
    this.camTarget.set(...look);
    this.camOffset.set(...from).sub(this.camTarget);
    this.sway = sway;
    this.soft = soft;
    if (!centred) this.wide = 16 / 9;
    this.focus = [0, 5].map((i) => this.lobbySlot(i, 6).pos.setY(0.6));
  }

  /** Where the `index`-th of `count` cars waits in the lobby: as on the grid, wherever this world has its lobby. */
  lobbySlot(index, count) {
    return this.world.lobby ? this.formation(0, index, count) : this.slot(this.startNode, index, count);
  }

  /**
   * On the way from the lobby to the grid, k = 0..1, when those are two places: where the `index`-th of
   * `count` cars is, all of them in formation round the circuit. Returns { pos, yaw }.
   */
  formation(k, index, count) {
    const { curve, length } = this.circuit;
    const start = this.nodes[this.startNode];
    const u0 = (this._lobbyU ??= nearestU(curve, this.world.lobby.at));
    const home = this.slot(this.startNode, index, count);
    const off = home.pos.clone().sub(start.pos).setY(0);
    const side = new THREE.Vector3(-start.dir.z, 0, start.dir.x);
    // (in the lobby they stand further apart, for all to be seen, and close up on the way)
    const apart = 1 + 0.35 * (1 - k);
    const u = u0 + ((start.u - u0 + 1) % 1) * k + (off.dot(start.dir) * apart) / length;
    const at = ((u % 1) + 1) % 1;
    const dir = curve.getTangentAt(at).setY(0).normalize();
    const pos = curve.getPointAt(at).setY(home.pos.y);
    pos.add(new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(off.dot(side) * Math.min(apart, 1.2)));
    // (the grid is dead straight, the road there not quite: they line up as they arrive)
    const near = THREE.MathUtils.smoothstep(k, 0.86, 1);
    const turn = Math.atan2(dir.x, dir.z);
    const rest = Math.atan2(Math.sin(home.yaw - turn), Math.cos(home.yaw - turn));
    return { pos: pos.lerp(home.pos, near), yaw: turn + rest * near };
  }

  /** Race start: from behind the grid, over the cars, looking up the straight at the start lights. */
  lightsView(secs = null) {
    this._place(secs);
    const n = this.nodes[0];
    const out = this._startOutward();
    const lift = (this.world.look?.camLobby ?? 0) * 0.35;
    this.camTarget.copy(n.pos).addScaledVector(n.dir, 1.4).add(new THREE.Vector3(0, 1.5 + lift, 0));
    this.camOffset.copy(n.dir).multiplyScalar(-14).addScaledVector(out, 3.6).add(new THREE.Vector3(0, 4.6 - lift, 0));
    this.push = 0.12;
  }

  /** Film a place: look at `look` from `from`, there in `secs`. */
  lookAt(look, from, secs = null) {
    this._place(secs);
    this.camTarget.copy(look);
    this.camOffset.copy(from).sub(look);
  }

  /** The trophy on its space, tall as it is. */
  trophyView(nodeId) {
    this.follow(this.nodes[nodeId].pos, 'close', nodeId);
    this.shot.lift += 1.9;
    this.shot.z += 3.4;
    this.shot.y += 1;
    this.push = 0.1;
    this.clear.up = 2.9;
    this.clear.goal = 3.1;
  }

  /**
   * Film a car at `pos`: a portrait while its driver rolls ('roll'), further back while it drives
   * ('drive'), near when something happens to it ('close'), from afar when it flies ('fly').
   * `node`: the space it is on, to look along the road ahead of it. The game keeps camTarget on
   * the car while it moves.
   */
  follow(pos, kind = 'drive', node = null) {
    this._place();
    this.filming = true;
    this.camTarget.copy(pos);
    this.clear.up = 1.9;
    this.clear.goal = 2.3;
    this.shot.set(kind, node == null ? null : this.nodes[node], this.nodes);
    // looking down on the start line, the gantry would be in front of the cars
    if (node === this.startNode && this.world.look?.film !== 'low') this.fadeTags = new Set(['gantry']);
  }

  /** The car being filmed is on its way to space `id`: look along the road after it. */
  roadAhead(id) {
    this.shot.from(this.nodes[id], this.nodes);
  }

  /** The shot asked for: where to look, and from where. */
  wanted(look, pos) {
    if (this.filming) this.shot.frame(this.camTarget, look, pos, this.world.camAvoid);
    else {
      look.copy(this.camTarget);
      pos.copy(this.camOffset);
      if (this.orbit) pos.applyAxisAngle(UP, Math.sin(this._orbitAngle) * this.sway);
      pos.add(look);
    }
    if (this.push) pos.lerp(look, this.push * (1 - Math.exp(-this._held / 5)));
  }

  snapCamera() {
    this.wanted(this._look, this._pos);
    this.rig.snap(this._look, this._pos);
  }

  /** A window that is narrower than the shot needs shows all of its width, only smaller. */
  _keepWide() {
    const { camera } = this;
    const want = this.wide ? Math.min(1, camera.aspect / this.wide) : 1;
    const g = this.rig.glide;
    if (g) g.zoom ??= camera.zoom;
    const zoom = g ? THREE.MathUtils.lerp(g.zoom, want, g.done) : want;
    if (zoom === camera.zoom) return;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }

  /** What stands between the camera and the car it films makes way, once the camera is nearly there. */
  _keepClear(dt) {
    if (!this.world.seeThrough) return;
    const c = this.clear;
    const goal = this.rig.glide && this.rig.glide.t < this.rig.glide.secs * 0.55 ? 0 : c.goal;
    c.r += Math.sign(goal - c.r) * Math.min(Math.abs(goal - c.r), dt * 7);
    if (this.filming) c.at.copy(this.camTarget).setY(this.camTarget.y + c.up);
    this.world.seeThrough(c.at, c.r);
  }

  /** What the camera looks at right now (the lens focuses there). */
  get _camLook() {
    return this.rig.look;
  }

  /** Register a prop that should fade when it sits between the camera and the action. */
  _occluder(obj, { tag = null, auto = true } = {}) {
    this.occluders.push({ obj, tag, auto, box: null, mats: null, fade: 1 });
  }

  _updateOccluders(dt) {
    const look = this._camLook;
    const ray = this._ray || (this._ray = new THREE.Ray());
    const hit = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const k = 1 - Math.exp(-dt * 8);
    // Points around the action that should stay visible: the target itself, a bit
    // either side of it, and the ground between it and the camera.
    const cam = this.camera.position;
    const toCam = new THREE.Vector3(cam.x - look.x, 0, cam.z - look.z).normalize();
    const right = new THREE.Vector3(-toCam.z, 0, toCam.x);
    const samples = [
      new THREE.Vector3(look.x, look.y + 0.3, look.z),
      new THREE.Vector3(look.x, look.y + 1.6, look.z),
      new THREE.Vector3(look.x, look.y + 0.5, look.z).addScaledVector(right, 3.5),
      new THREE.Vector3(look.x, look.y + 0.5, look.z).addScaledVector(right, -3.5),
      new THREE.Vector3(look.x, 0.3, look.z).addScaledVector(toCam, 5),
      new THREE.Vector3(look.x, 0.3, look.z).addScaledVector(toCam, 9),
      ...(this.focus || []),
    ];
    for (const o of this.occluders) {
      if (!o.box) {
        // Box in the prop's own frame (tight even when rotated), and its own
        // materials so each prop fades independently.
        o.obj.updateWorldMatrix(true, true);
        o.inv = o.obj.matrixWorld.clone().invert();
        o.box = new THREE.Box3();
        o.mats = [];
        const tmp = new THREE.Box3();
        const m = new THREE.Matrix4();
        o.obj.traverse((c) => {
          if (!c.isMesh || c.userData.occluder) return; // already owned by another entry
          c.userData.occluder = true;
          if (!c.isInstancedMesh) {
            c.geometry.computeBoundingBox();
            o.box.union(tmp.copy(c.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(o.inv, c.matrixWorld)));
          }
          c.material = Array.isArray(c.material) ? c.material.map((x) => x.clone()) : c.material.clone();
          o.mats.push(...(Array.isArray(c.material) ? c.material : [c.material]));
        });
        o.box.max.y += 0.6;
      }
      // Does the line from the camera to the action (or just above it) pass through the prop?
      let blocked = false;
      if (o.auto) for (const sp of samples) {
        const target = hit.copy(sp).applyMatrix4(o.inv);
        ray.origin.copy(this.camera.position).applyMatrix4(o.inv);
        ray.direction.copy(target).sub(ray.origin);
        const len = ray.direction.length();
        ray.direction.divideScalar(len);
        const p = ray.intersectBox(o.box, tmpV);
        if (p && p.distanceTo(ray.origin) < len - 0.5 && !o.box.containsPoint(target)) blocked = true;
      }
      const around = this.fadeTags?.has('around') && o.auto && o.box.containsPoint(hit.copy(cam).applyMatrix4(o.inv));
      const goal = around || this.fadeTags?.has(o.tag) ? 0 : blocked ? 0.18 : 1;
      if (Math.abs(o.fade - goal) < 0.002) continue;
      o.fade += (goal - o.fade) * k;
      if (Math.abs(o.fade - goal) < 0.01) o.fade = goal;
      const solid = o.fade >= 0.999;
      o.obj.visible = o.fade > 0.01;
      for (const m of o.mats) {
        m.transparent = !solid;
        m.opacity = o.fade;
        m.depthWrite = solid;
        m.needsUpdate = m.userData.wasSolid !== solid;
        m.userData.wasSolid = solid;
      }
    }
  }

  _updateShadows() {
    // Keep the sun's shadow frustum centred on what the camera looks at, sized
    // to the view, so close-ups get crisp shadows and the overview still has them.
    const look = this._camLook;
    const dist = this.camera.position.distanceTo(look);
    const size = THREE.MathUtils.clamp(dist * 0.62, 24, 82);
    const snap = (size * 2) / this.sun.shadow.mapSize.x;
    const tx = Math.round(look.x / snap) * snap;
    const tz = Math.round(look.z / snap) * snap;
    this.sun.target.position.set(tx, 0, tz);
    this.sun.position.set(tx + this._sunOffset.x, this._sunOffset.y, tz + this._sunOffset.z);
    if (Math.abs(size - this._shadowSize) > 2) {
      this._shadowSize = size;
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -size;
      c.right = c.top = size;
      c.updateProjectionMatrix();
    }
  }

  update(dt, t) {
    this._liftTrophy(dt);
    for (const u of this.updaters) u(dt, t);
    if (this.orbit) this._orbitAngle += dt * this.orbit;
    if (!this.rig.glide && !this.rig.cut) this._held += dt;
    if (this.filming) this.shot.step(dt);
    this.wanted(this._look, this._pos);
    this.rig.step(dt, this._look, this._pos);
    this.camera.position.copy(this.rig.pos);
    this.camera.lookAt(this.rig.look);
    this._keepWide();
    this._keepClear(dt);
    this._updateOccluders(dt);
    this._updateShadows();
  }

  /**
   * Where the `index`-th of `count` cars parks on a node: a staggered grid
   * formation, facing the direction of travel. Returns { pos, yaw }.
   */
  slot(nodeId, index, count) {
    const n = this.nodes[nodeId];
    const yaw = Math.atan2(n.dir.x, n.dir.z);
    const side = new THREE.Vector3(-n.dir.z, 0, n.dir.x);
    const pos = n.pos.clone().setY(n.surfaceY);
    if (count > 1) {
      const row = Math.floor(index / 2);
      // (on the grid the first car stands on the outside, in front of the camera)
      const near = nodeId === this.startNode && side.dot(this._startOutward()) > 0 ? 1 : -1;
      const lat = index % 2 ? -0.95 * near : 0.95 * near;
      const tight = nodeId === this.startNode ? 2.2 : 1.1;
      const lon = (count > 2 ? 0.6 : 0) - row * tight - (index % 2) * 0.5;
      pos.addScaledVector(side, lat).addScaledVector(n.dir, lon);
    }
    return { pos, yaw };
  }
}

/** The number block that hovers over a car while its driver rolls. */
export class DiceBlock {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 256;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.MeshStandardMaterial({
      map: this.texture,
      emissive: '#ffffff',
      emissiveMap: this.texture,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.2,
    });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), face);
    this.mesh.castShadow = true;
    this.mesh.visible = false;
    this.value = 1;
    this.rolling = false;
    this._acc = 0;
    this.draw(1);
  }
  draw(n) {
    const g = this.canvas.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 256, 256);
    grd.addColorStop(0, palette.brand[500]);
    grd.addColorStop(1, palette.brand[800]);
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = palette.gold[400];
    g.lineWidth = 18;
    g.strokeRect(9, 9, 238, 238);
    g.fillStyle = palette.gold[300];
    g.font = 'italic 800 150px Saira, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 128, 140);
    this.texture.needsUpdate = true;
  }
  start(max = 10) {
    this.max = max;
    this.rolling = true;
    this.mesh.visible = true;
    this.mesh.scale.setScalar(1);
  }
  stop() {
    this.rolling = false;
    this.value = 1 + Math.floor(Math.random() * this.max);
    this.draw(this.value);
    this.mesh.rotation.set(0, 0, 0);
    return this.value;
  }
  update(dt, t) {
    if (!this.mesh.visible) return;
    if (this.rolling) {
      this._acc += dt;
      if (this._acc > 0.06) {
        this._acc = 0;
        this.draw(1 + Math.floor(Math.random() * this.max));
      }
      this.mesh.rotation.y += dt * 3;
      this.mesh.rotation.x = Math.sin(t * 5) * 0.2;
    }
  }
}

/**
 * Distance-to-track lookup: a 1 m grid storing the distance to the nearest
 * point of any of `paths` (capped at 40 m), built once by stamping discs.
 */
function makeClearance(paths) {
  const R = 40;
  const MIN = -260;
  const SIZE = 520;
  const grid = new Float32Array(SIZE * SIZE).fill(R);
  for (const pts of paths) {
    for (let i = 0; i < pts.length; i += 2) {
      const p = pts[i];
      const cx = Math.round(p.x - MIN);
      const cz = Math.round(p.z - MIN);
      for (let dz = -R; dz <= R; dz++) {
        const z = cz + dz;
        if (z < 0 || z >= SIZE) continue;
        for (let dx = -R; dx <= R; dx++) {
          const x = cx + dx;
          if (x < 0 || x >= SIZE) continue;
          const d = Math.hypot(x + MIN - p.x, z + MIN - p.z);
          const k = z * SIZE + x;
          if (d < grid[k]) grid[k] = d;
        }
      }
    }
  }
  return (x, z) => {
    const gx = Math.round(x - MIN);
    const gz = Math.round(z - MIN);
    if (gx < 0 || gz < 0 || gx >= SIZE || gz >= SIZE) return R;
    return grid[gz * SIZE + gx];
  };
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
