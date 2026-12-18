import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addSunLights, addSky } from '../engine.js';
import { palette } from '../../shared/palette.js';
import {
  asphaltTexture,
  grassTexture,
  kerbTexture,
  checkerTexture,
  bannerTexture,
  padTexture,
  glowTexture,
} from './textures.js';
import { Uppsala } from './uppsala.js';
import { buildCircuit, insidePolygon, TRACK_W, PIT_W, MAIN_SPACES } from './circuit.js';
import { waterMaterial } from './scenery/water.js';
import { Forest } from './scenery/trees.js';

export const SPACE_STYLE = {
  start: { color: '#f4f1ec', icon: '', name: 'Start' },
  boost: { color: palette.flag.green, icon: '+', name: 'Boost' },
  penalty: { color: palette.flag.red, icon: '−', name: 'Penalty' },
  radio: { color: palette.flag.blue, icon: '?', name: 'Team radio' },
  hazard: { color: palette.flag.yellow, icon: '!', name: 'Hazard' },
};
const TYPE_CODES = { S: 'start', B: 'boost', R: 'penalty', L: 'radio', U: 'hazard' };

// Board layout -------------------------------------------------------------
// The circuit itself lives in circuit.js. Space 0 is on the main straight;
// the pit lane shortcut skips the infield U (see circuit.js for the shape).
// prettier-ignore
const MAIN_TYPES = ('SBBRBLBRBB' + 'UBLBBRBBLB' + 'UBRBBLBRBB' + 'BLBUBRBBLB' + 'RBBLBUBRBB' + 'BLBR').slice(0, MAIN_SPACES);
const PIT_TYPES = 'RLURLR';
export const BOARD_CAR_SCALE = 0.8;

/**
 * Flat strip following a path. `pts` are sample points, `a`/`b` lateral
 * offsets (negative = left of travel), v texture coordinate in meters / vScale.
 */
function ribbon(pts, a, b, y, vScale, closed) {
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
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 1600);
    this.nodes = [];
    this.updaters = [];
    this.trophyNode = null;
    this.camTarget = new THREE.Vector3(0, 0, 0);
    this.camOffset = new THREE.Vector3(0, 48, 44);
    this._camLook = new THREE.Vector3();
    this._camPos = this.camTarget.clone().add(this.camOffset);
    this.orbit = 0; // >0 slowly sways the camera (lobby / overview)
    this.occluders = []; // tall props that fade out when they block the view
    this._orbitAngle = 0;

    this.sky = addSky(this.scene, { fog: [170, 640], radius: 900 });
    const { sun, hemi } = addSunLights(this.scene, { size: 60 });
    this.sun = sun;
    this.hemi = hemi;
    this._sunOffset = new THREE.Vector3(48, 70, -20);
    sun.shadow.camera.far = 260;
    this._shadowSize = 60;
    this._buildGraph();
    this._buildGround();
    this._buildTrack();
    this._buildSpaces();
    this._buildPitLane();
    this._buildTrackside();
    this._buildScenery();
    this._buildTrophy();
  }

  // --- graph -------------------------------------------------------------
  _buildGraph() {
    const c = (this.circuit = buildCircuit());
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
    fork.choices = ['Racing line', 'Pit lane shortcut'];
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
    if (z < this.circuit.pitZ + 2 && z > this.circuit.pitZ - 16 && x > this.nodes[this.forkNode].pos.x - 6 && x < this.nodes[this.mergeNode].pos.x + 6) return true;
    return this._clearance(x, z) < margin;
  }

  get trophyCandidates() {
    return this._trophyCandidates;
  }

  _buildGround() {
    // Mown circuit lawn (the countryside terrain around it comes from uppsala.js)
    const shape = new THREE.Shape();
    const [x0, x1, z0, z1, r] = [-70, 68, -54, 50, 18];
    shape.moveTo(x0 + r, z0);
    shape.lineTo(x1 - r, z0);
    shape.quadraticCurveTo(x1, z0, x1, z0 + r);
    shape.lineTo(x1, z1 - r);
    shape.quadraticCurveTo(x1, z1, x1 - r, z1);
    shape.lineTo(x0 + r, z1);
    shape.quadraticCurveTo(x0, z1, x0, z1 - r);
    shape.lineTo(x0, z0 + r);
    shape.quadraticCurveTo(x0, z0, x0 + r, z0);
    const geo = new THREE.ShapeGeometry(shape, 12);
    geo.rotateX(Math.PI / 2);
    geo.scale(1, 1, 1);
    // Shape is in XY; after rotating, y→z flips sign, so mirror back.
    geo.scale(1, 1, -1);
    const uv = geo.attributes.uv;
    const pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getZ(i) / 6);
    const tex = grassTexture().clone();
    tex.repeat.set(1, 1);
    tex.needsUpdate = true;
    const lawn = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }),
    );
    lawn.position.y = 0.008;
    lawn.receiveShadow = true;
    this.scene.add(lawn);
    this.lawnBounds = { x0, x1, z0, z1 };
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
    const ringMat = new THREE.MeshStandardMaterial({ color: palette.carbon[700], metalness: 0.5, roughness: 0.4 });
    const padGeo = new THREE.CircleGeometry(1.28, 40);
    const ringGeo = new THREE.TorusGeometry(1.3, 0.07, 8, 48).rotateX(-Math.PI / 2);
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

    // The pit building sits along the straight middle part of the lane, north of it.
    const a = this.nodes[c.fork].pos;
    const b = this.nodes[c.merge].pos;
    const mid = new THREE.Vector3((a.x + b.x) / 2, 0, c.pitZ);
    const group = new THREE.Group();
    group.position.copy(mid);
    s.add(group);
    const len = b.x - a.x - 26;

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
      new THREE.MeshStandardMaterial({ map: bannerTexture('PIT LANE', { bg: palette.carbon[900] }), roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0.15, emissiveMap: bannerTexture('PIT LANE', { bg: palette.carbon[900] }) }),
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
    const ads = ['RALLYPARTY', 'UPPSALA GP', 'FULL THROTTLE', 'PIT STOP', 'GRAND PRIX', 'VALBORG', 'LIGHTS OUT', 'FASTEST LAP'];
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

    // Grandstands: the main straight, the east esses and the west kink
    this.grandstands = [
      { pos: new THREE.Vector3(-8, 0, 35), rot: 0, len: 44 },
      { pos: new THREE.Vector3(63, 0, -2), rot: Math.PI / 2, len: 26 },
      { pos: new THREE.Vector3(-63, 0, -4), rot: -Math.PI / 2, len: 22 },
    ];
    for (const g of this.grandstands) this._grandstand(g.pos, g.rot, g.len);
  }

  _nearPit(p, margin) {
    const c = this.circuit;
    if (!this._pitPts) this._pitPts = c.pitCurve.getSpacedPoints(60);
    for (const q of this._pitPts) if (Math.hypot(q.x - p.x, q.z - p.z) < PIT_W / 2 + margin) return true;
    return false;
  }

  /** Light up `count` of the gantry start lights (0 = all off). */
  setStartLights(count) {
    this.startLights?.forEach((l, i) => (l.material.emissiveIntensity = i < count ? 4 : 0));
  }

  _grandstand(pos, rotY, len) {
    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = rotY;
    const concrete = new THREE.MeshStandardMaterial({ color: '#cfc8c1', roughness: 0.9 });
    const tiers = 6;
    const stepGeos = [];
    for (let i = 0; i < tiers; i++) stepGeos.push(new THREE.BoxGeometry(len, 0.55 * (i + 1), 1.1).translate(0, 0.275 * (i + 1), i * 1.1).toNonIndexed());
    const steps = new THREE.Mesh(mergeGeometries(stepGeos), concrete);
    steps.castShadow = steps.receiveShadow = true;
    g.add(steps);
    // Crowd: little instanced spectators in palette & team colors
    const fan = new THREE.CapsuleGeometry(0.16, 0.25, 3, 6);
    const crowdColors = ['#830017', '#A8102E', '#F6F1EC', '#D9A23A', '#1E5BFF', '#FF7A1A', '#00A86B', '#2A2024', '#FFD000', '#7B3FE4'];
    const count = Math.floor(len / 0.55) * tiers;
    const crowd = new THREE.InstancedMesh(fan, new THREE.MeshStandardMaterial({ roughness: 0.8 }), count);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let k = 0;
    for (let i = 0; i < tiers; i++) {
      for (let x = -len / 2 + 0.4; x < len / 2 - 0.3 && k < count; x += 0.55) {
        if (Math.random() < 0.12) continue;
        m.makeTranslation(x + (Math.random() - 0.5) * 0.15, 0.55 * (i + 1) + 0.3, i * 1.1 + 0.1);
        crowd.setMatrixAt(k, m);
        crowd.setColorAt(k, c.set(crowdColors[Math.floor(Math.random() * crowdColors.length)]));
        k++;
      }
    }
    crowd.count = k;
    crowd.castShadow = true;
    g.add(crowd);
    // Roof canopy in brand burgundy on slim posts
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(len + 1, 0.25, tiers * 1.1 + 1.4),
      new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.45, metalness: 0.2 }),
    );
    roof.position.set(0, 0.55 * tiers + 2.6, (tiers * 1.1) / 2 - 0.1);
    roof.rotation.x = -0.08;
    roof.castShadow = true;
    g.add(roof);
    const postMat = new THREE.MeshStandardMaterial({ color: palette.carbon[600], metalness: 0.6, roughness: 0.4 });
    const postGeos = [];
    for (let x = -len / 2; x <= len / 2 + 0.01; x += len / 5) postGeos.push(new THREE.CylinderGeometry(0.1, 0.1, 0.55 * tiers + 2.6, 8).translate(x, (0.55 * tiers + 2.6) / 2, tiers * 1.1 - 0.2).toNonIndexed());
    g.add(new THREE.Mesh(mergeGeometries(postGeos), postMat));
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(len, 0.6),
      new THREE.MeshStandardMaterial({ map: bannerTexture('★ RALLYPARTY GRAND PRIX ★', { w: 2048 }), roughness: 0.6 }),
    );
    front.position.set(0, 0.55 * tiers + 2.25, -0.6);
    front.rotation.y = Math.PI;
    g.add(front);
    this.scene.add(g);
    this._occluder(g);
    // Fans bouncing
    const base = [];
    for (let i = 0; i < k; i++) {
      crowd.getMatrixAt(i, m);
      base.push(new THREE.Vector3().setFromMatrixPosition(m));
    }
    this.updaters.push((dt, t) => {
      if (!this.cheering) return;
      for (let i = 0; i < k; i += 1) {
        const b = base[i];
        m.makeTranslation(b.x, b.y + Math.max(0, Math.sin(t * 12 + i * 1.7)) * 0.18, b.z);
        crowd.setMatrixAt(i, m);
      }
      crowd.instanceMatrix.needsUpdate = true;
    });
  }

  _buildScenery() {
    const s = this.scene;
    // The surrounding world: Uppsala (see uppsala.js)
    this.world = new Uppsala(s, {
      updaters: this.updaters,
      occluder: (o) => this._occluder(o),
      isTrackArea: (x, z, r) => this.isTrackArea(x, z, 7 + r),
      reserve: [
        // grandstands (with their footprint behind the seats)
        ...this.grandstands.map((g) => {
          const along = new THREE.Vector3(Math.cos(g.rot), 0, -Math.sin(g.rot));
          const back = new THREE.Vector3(Math.sin(g.rot), 0, Math.cos(g.rot));
          const c = g.pos.clone().addScaledVector(back, 4);
          return { x: c.x, z: c.z, r: g.len / 2 + 3, along, back };
        }),
      ],
      lawn: this.lawnBounds,
      trackPts: this.trackPts,
    });

    // Hospitality tents in the infield
    const canvas = new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.8 });
    const canvasRed = new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.7 });
    for (const [x, z] of [[-37, -19], [-31, -21], [-25, -19], [20, -19], [26, -21]]) {
      const tent = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 4), canvas);
      base.position.y = 1;
      const top = new THREE.Mesh(new THREE.ConeGeometry(3.1, 2.2, 4), canvasRed);
      top.position.y = 3.1;
      top.rotation.y = Math.PI / 4;
      tent.add(base, top);
      tent.traverse((o) => (o.castShadow = o.receiveShadow = true));
      tent.position.set(x, 0, z);
      this._occluder(tent);
      s.add(tent);
    }
    // Giant screen
    const screen = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 0.4), new THREE.MeshStandardMaterial({ color: palette.carbon[800] }));
    frame.position.y = 5;
    const display = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 3.4),
      new THREE.MeshBasicMaterial({ map: bannerTexture('RALLYPARTY', { w: 512, h: 272, bg: palette.brand[700] }) }),
    );
    display.position.set(0, 5, 0.21);
    const displayBack = display.clone();
    displayBack.rotation.y = Math.PI;
    displayBack.position.z = -0.21;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3, 0.4), frame.material);
    leg.position.y = 1.5;
    screen.add(frame, display, displayBack, leg);
    screen.position.set(30, 0, -5);
    screen.scale.setScalar(1.4);
    screen.traverse((o) => (o.castShadow = true));
    s.add(screen);
    this._occluder(screen);

    // A blimp lazily circling the circuit
    const blimp = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.4, metalness: 0.1 }),
    );
    hull.scale.set(2.2, 2.2, 7);
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 2), new THREE.MeshStandardMaterial({ color: palette.carbon[800] }));
    gondola.position.y = -2.3;
    blimp.add(hull, gondola);
    for (const rx of [0, Math.PI / 2]) {
      const finMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3, 1.6), new THREE.MeshStandardMaterial({ color: palette.gold[500] }));
      finMesh.position.z = -6.2;
      finMesh.rotation.z = rx;
      blimp.add(finMesh);
    }
    for (const sgn of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.1), new THREE.MeshBasicMaterial({ map: bannerTexture('RALLYPARTY', { bg: palette.brand[600] }) }));
      side.position.x = sgn * 2.23;
      side.rotation.y = sgn * Math.PI / 2;
      blimp.add(side);
    }
    s.add(blimp);
    this.updaters.push((dt, t) => {
      const a = t * 0.04;
      blimp.position.set(Math.cos(a) * 85, 42 + Math.sin(t * 0.3), Math.sin(a) * 60 - 12);
      blimp.rotation.y = -a;
    });

    this._buildFanZone();
  }

  /** Infield fan zone: a Ferris wheel, market stalls, a pond and birch groves. */
  _buildFanZone() {
    const s = this.scene;
    // Ferris wheel: static frame + one merged rotor + instanced cabins
    const wheel = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#9aa3ab', metalness: 0.6, roughness: 0.4 });
    const R = 9;
    const hub = new THREE.Vector3(0, R + 1.8, 0);
    const legLen = Math.hypot(R * 0.55, hub.y);
    const frame = [];
    for (const sz of [-1.1, 1.1])
      for (const sx of [-1, 1])
        frame.push(
          new THREE.CylinderGeometry(0.18, 0.24, legLen, 8)
            .rotateZ(-sx * Math.atan2(R * 0.55, hub.y))
            .translate((sx * R * 0.55) / 2, hub.y / 2, sz * 1.6)
            .toNonIndexed(),
        );
    frame.push(new THREE.CylinderGeometry(0.45, 0.45, 3.4, 12).rotateX(Math.PI / 2).translate(hub.x, hub.y, 0).toNonIndexed());
    wheel.add(new THREE.Mesh(mergeGeometries(frame), steel));
    const N = 16;
    const rotorGeos = [];
    for (const sz of [-0.9, 0.9]) {
      rotorGeos.push(new THREE.TorusGeometry(R, 0.14, 8, 64).translate(0, 0, sz).toNonIndexed());
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        rotorGeos.push(new THREE.CylinderGeometry(0.05, 0.05, R, 4).rotateZ(a - Math.PI / 2).translate((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, sz).toNonIndexed());
      }
    }
    const rotor = new THREE.Mesh(mergeGeometries(rotorGeos), steel);
    rotor.position.copy(hub);
    wheel.add(rotor);
    const cabinGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.75, 0.6, 1.1, 10).translate(0, -0.9, 0).toNonIndexed(),
      new THREE.ConeGeometry(0.85, 0.45, 10).translate(0, -0.15, 0).toNonIndexed(),
    ]);
    const cabins = new THREE.InstancedMesh(cabinGeo, new THREE.MeshStandardMaterial({ roughness: 0.5 }), N);
    const cabinCols = [palette.brand[600], palette.gold[400], palette.flag.blue, palette.flag.green, palette.ivory, '#FF7A1A'];
    for (let i = 0; i < N; i++) cabins.setColorAt(i, new THREE.Color(cabinCols[i % cabinCols.length]));
    cabins.position.copy(hub);
    wheel.add(cabins);
    const booth = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 2.4), new THREE.MeshStandardMaterial({ color: palette.brand[700], roughness: 0.6 }));
    booth.position.set(0, 1.1, 3.4);
    wheel.add(booth);
    wheel.traverse((o) => (o.castShadow = o.isMesh));
    wheel.position.set(-36, 0, -2);
    wheel.rotation.y = Math.PI / 2;
    s.add(wheel);
    this._occluder(wheel);
    const cm = new THREE.Matrix4();
    this.updaters.push((dt) => {
      rotor.rotation.z += dt * 0.12;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + rotor.rotation.z;
        cabins.setMatrixAt(i, cm.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, 0));
      }
      cabins.instanceMatrix.needsUpdate = true;
    });

    // market stalls with striped awnings
    const stripes = document.createElement('canvas');
    stripes.width = 64;
    stripes.height = 8;
    const g = stripes.getContext('2d');
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? palette.ivory : palette.brand[600];
      g.fillRect(i * 8, 0, 8, 8);
    }
    const stripeTex = new THREE.CanvasTexture(stripes);
    stripeTex.colorSpace = THREE.SRGBColorSpace;
    const awning = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.7 });
    const wood = new THREE.MeshStandardMaterial({ color: '#b48a5c', roughness: 0.85 });
    for (const [x, z, ry] of [[-41, 12, 0.2], [-35, 14, 0], [-29, 13, -0.15], [-23, 10, -0.3]]) {
      const st = new THREE.Group();
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 1.4), wood);
      counter.position.y = 0.55;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.4, 0.15), wood);
      back.position.set(0, 1.2, -0.75);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 2), awning);
      roof.position.set(0, 2.5, 0.1);
      roof.rotation.x = 0.25;
      st.add(counter, back, roof);
      st.traverse((o) => (o.castShadow = o.receiveShadow = o.isMesh));
      st.position.set(x, 0, z);
      st.rotation.y = ry + Math.PI;
      s.add(st);
    }

    // a pond with a stone rim in the east infield
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), waterMaterial());
    pond.scale.set(8, 1, 5);
    pond.position.set(31, 0.04, 11);
    s.add(pond);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a9a297', roughness: 0.9 }));
    rim.scale.set(8, 3, 5);
    rim.position.set(31, 0.05, 11);
    rim.receiveShadow = true;
    s.add(rim);

    // birch groves in the infield corners
    const trees = new Forest();
    const spots = [[23, 6], [38, 4], [40, 15], [22, 16], [36, 18], [-44, 3], [-45, -10], [-25, 3], [-24, -8], [-20, 18], [-44, 19], [18, -10], [42, -10], [44, -2]];
    for (const [x, z] of spots) if (this._clearance(x, z) > 7) trees.add(Math.abs(x) > 41 || z > 17 ? 'lime' : 'birch', x, z, 0.75);
    trees.build(s);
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
      g.position.y = 1.6 + Math.sin(t * 2.5) * 0.15;
      glow.material.opacity = 0.55 + Math.sin(t * 4) * 0.2;
      beam.material.opacity = 0.1 + Math.sin(t * 2) * 0.03;
    });
  }

  placeTrophy(nodeId) {
    this.trophyNode = nodeId;
    this.trophy.visible = true;
    this.trophy.position.copy(this.nodes[nodeId].pos);
  }

  // --- camera --------------------------------------------------------------
  overview() {
    this.focus = this.fadeTags = null;
    // Whole circuit in frame, tilted enough to show the river and old town beyond it.
    this.camTarget.set(0, 0, -8);
    this.camOffset.set(0, 60, 96);
  }

  /** Unit vector pointing from the start line away from the infield. */
  _startOutward() {
    const n = this.nodes[0];
    const side = new THREE.Vector3(-n.dir.z, 0, n.dir.x);
    return side.multiplyScalar(Math.sign(side.dot(n.pos.clone().setY(0))) || 1);
  }

  /** Lobby: front three-quarter view of the grid, framed to the right of the lobby panel. */
  gridView() {
    const n = this.nodes[0];
    const out = this._startOutward();
    this.camTarget.copy(n.pos).addScaledVector(n.dir, -2).addScaledVector(out, -3.2).add(new THREE.Vector3(0, 0.6, 0));
    this.camOffset.copy(n.dir).multiplyScalar(9.5).addScaledVector(out, 7).add(new THREE.Vector3(0, 4.2, 0));
    // The cars sit off-centre (right of the lobby panel): keep them clear of occluders too.
    this.focus = [n.pos.clone().setY(0.6), n.pos.clone().addScaledVector(n.dir, -2.5).setY(0.6)];
    this.fadeTags = new Set(['gantry']);
  }

  /** Race start: from behind the grid, looking up the straight at the start lights. */
  lightsView() {
    this.focus = this.fadeTags = null;
    const n = this.nodes[0];
    const out = this._startOutward();
    this.camTarget.copy(n.pos).addScaledVector(n.dir, 2.2).add(new THREE.Vector3(0, 2.6, 0));
    this.camOffset.copy(n.dir).multiplyScalar(-10).addScaledVector(out, 2.5).add(new THREE.Vector3(0, 3.2, 0));
  }

  follow(pos, close = false) {
    this.focus = this.fadeTags = null;
    this.camTarget.copy(pos);
    // Steep angles keep buildings and grandstands out of the way.
    if (close) this.camOffset.set(0, 13, 7.5);
    else this.camOffset.set(0, 19, 12);
  }

  snapCamera() {
    this._camLook.copy(this.camTarget);
    this._camPos.copy(this.camTarget).add(this.camOffset);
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
      const goal = this.fadeTags?.has(o.tag) ? 0 : blocked ? 0.18 : 1;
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
    for (const u of this.updaters) u(dt, t);
    const k = 1 - Math.exp(-dt * 3);
    let desired = this.camTarget.clone().add(this.camOffset);
    if (this.orbit) {
      this._orbitAngle += dt * this.orbit;
      const off = this.camOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(this._orbitAngle) * 0.25);
      desired = this.camTarget.clone().add(off);
    }
    this._camPos.lerp(desired, k);
    this._camLook.lerp(this.camTarget, k);
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._camLook);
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
      const lat = index % 2 ? 0.95 : -0.95;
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
