import * as THREE from 'three';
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

export const SPACE_STYLE = {
  start: { color: '#f4f1ec', icon: '', name: 'Start' },
  boost: { color: palette.flag.green, icon: '+', name: 'Boost' },
  penalty: { color: palette.flag.red, icon: '−', name: 'Penalty' },
  radio: { color: palette.flag.blue, icon: '?', name: 'Team radio' },
  hazard: { color: palette.flag.yellow, icon: '!', name: 'Hazard' },
};
const TYPE_CODES = { S: 'start', B: 'boost', R: 'penalty', L: 'radio', U: 'hazard' };

// Board layout -------------------------------------------------------------
// Main loop: 30 spaces around the circuit (driven toward -X along the bottom
// straight). The pit lane cuts across the infield from space 8 to space 23.
const MAIN_TYPES = 'SBBRBLBRBB' + 'UBLBBRBBLB' + 'UBRBBLBRBB';
const PIT_TYPES = 'RLURLR';
const FORK_NODE = 8;
const MERGE_NODE = 23;
const TROPHY_CANDIDATES = [4, 13, 17, 21, 26, 33];
const RX = 27;
const RZ = 16;
const TRACK_W = 4.8;
const PIT_W = 3.6;
export const BOARD_CAR_SCALE = 0.8;

function superellipse(theta, n = 2.7) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return new THREE.Vector3(
    RX * Math.sign(c) * Math.pow(Math.abs(c), 2 / n),
    0,
    RZ * Math.sign(s) * Math.pow(Math.abs(s), 2 / n),
  );
}

/** Evenly spaced points (by arc length) around the loop. */
function loopPoints(count) {
  const samples = [];
  const N = 2000;
  for (let i = 0; i <= N; i++) samples.push(superellipse(Math.PI / 2 + (i / N) * Math.PI * 2));
  const cum = [0];
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + samples[i].distanceTo(samples[i - 1]));
  const total = cum[N];
  const pts = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (cum[j + 1] < target) j++;
    const f = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    pts.push(samples[j].clone().lerp(samples[j + 1], f));
  }
  return pts;
}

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
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 600);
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

    addSky(this.scene, { fog: [90, 300] });
    const { sun } = addSunLights(this.scene, { size: 46 });
    sun.position.set(30, 46, -10);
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
    const pts = loopPoints(MAIN_TYPES.length);
    pts.forEach((p, i) => {
      this.nodes.push({ id: i, pos: p, type: TYPE_CODES[MAIN_TYPES[i]], next: [(i + 1) % pts.length] });
    });
    const a = this.nodes[FORK_NODE].pos;
    const b = this.nodes[MERGE_NODE].pos;
    const firstPit = this.nodes.length;
    for (let k = 0; k < PIT_TYPES.length; k++) {
      const f = (k + 1) / (PIT_TYPES.length + 1);
      const id = this.nodes.length;
      this.nodes.push({
        id,
        pos: a.clone().lerp(b, f),
        type: TYPE_CODES[PIT_TYPES[k]],
        next: [k === PIT_TYPES.length - 1 ? MERGE_NODE : id + 1],
        pit: true,
      });
    }
    const fork = this.nodes[FORK_NODE];
    fork.next = [FORK_NODE + 1, firstPit];
    fork.choices = ['Racing line', 'Pit lane shortcut'];
    this.startNode = 0;
    // Direction of travel at each node (used to line cars up nicely)
    for (const n of this.nodes) {
      const next = this.nodes[n.next[0]].pos;
      const prev = n.pit
        ? n.id === firstPit
          ? a
          : this.nodes[n.id - 1].pos
        : this.nodes[(n.id - 1 + MAIN_TYPES.length) % MAIN_TYPES.length].pos;
      n.dir = next.clone().sub(prev).setY(0).normalize();
      n.surfaceY = 0.06;
    }
    // Smooth racing line through the main spaces
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    this.trackPts = this.curve.getSpacedPoints(480).slice(0, -1);
  }

  get trophyCandidates() {
    return TROPHY_CANDIDATES;
  }

  _buildGround() {
    const grass = new THREE.Mesh(
      new THREE.CircleGeometry(300, 64),
      new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);
    // grass UVs: circle UVs are 0..1 -> make stripes ~5m wide
    grass.material.map = grassTexture().clone();
    grass.material.map.repeat.set(50, 50);
    grass.material.map.needsUpdate = true;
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
    for (const r of runs) {
      if (r.length < 6) continue;
      for (const sign of [-1, 1]) {
        const k = new THREE.Mesh(ribbon(r, sign * hw, sign * (hw + 0.7), 0.04, 1.6, false), kerb);
        k.receiveShadow = true;
        s.add(k);
      }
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
    const ringGeo = new THREE.TorusGeometry(1.3, 0.07, 8, 48);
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
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(n.pos).setY(0.05);
      ring.receiveShadow = true;
      this.scene.add(pad, ring);
      n.mesh = pad;
    }
  }

  _buildPitLane() {
    const s = this.scene;
    const a = this.nodes[FORK_NODE].pos;
    const b = this.nodes[MERGE_NODE].pos;
    const pts = [];
    for (let i = 0; i <= 40; i++) pts.push(a.clone().lerp(b, i / 40));
    const lane = new THREE.Mesh(
      ribbon(pts, -PIT_W / 2, PIT_W / 2, 0.018, PIT_W, false),
      new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.85, color: '#d9d6d2' }),
    );
    lane.receiveShadow = true;
    s.add(lane);
    const yellow = new THREE.MeshStandardMaterial({ color: palette.flag.yellow, roughness: 0.6 });
    for (const sign of [-1, 1]) s.add(new THREE.Mesh(ribbon(pts, sign * (PIT_W / 2 - 0.2), sign * (PIT_W / 2 - 0.08), 0.022, 4, false), yellow));

    const mid = a.clone().lerp(b, 0.5);
    const dir = b.clone().sub(a).normalize();
    const angle = -Math.atan2(dir.z, dir.x);
    const group = new THREE.Group();
    group.position.copy(mid);
    group.rotation.y = angle;
    s.add(group);
    const len = a.distanceTo(b) - 14;

    // Pit wall on the +z side with gantry-style fence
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
    // Which side of the track is "outside" (away from the center)?
    const outsideSign = (i) => {
      const { side } = sideAt(i);
      return side.dot(pts[i].clone().setY(0)) > 0 ? 1 : -1;
    };

    // Tyre barriers on the outside of corners (instanced stacks)
    const tyreGeo = new THREE.TorusGeometry(0.32, 0.16, 8, 16);
    const tyreMats = [
      new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: palette.brand[500], roughness: 0.8 }),
    ];
    const tyreSpots = [];
    for (const run of this.cornerRuns) {
      for (let k = 0; k < run.length; k += 2) {
        const i = pts.indexOf(run[k]);
        const sgn = outsideSign(i);
        const { side } = sideAt(i);
        const base = pts[i].clone().addScaledVector(side, sgn * (hw + 3.2));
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
    const ads = ['RALLYPARTY', 'FULL THROTTLE', 'PIT STOP', 'GRAND PRIX', 'LIGHTS OUT', 'FASTEST LAP'];
    const adSchemes = [
      { bg: palette.brand[600], fg: palette.ivory },
      { bg: palette.carbon[900], fg: palette.gold[400] },
      { bg: palette.ivory, fg: palette.brand[600], accent: palette.brand[600] },
    ];
    const corner = new Set(this.cornerRuns.flat());
    let adIndex = 0;
    for (let i = 0; i < n; i += 14) {
      if (corner.has(pts[i])) continue;
      const sgn = outsideSign(i);
      const { side } = sideAt(i);
      const scheme = adSchemes[adIndex % adSchemes.length];
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.9, 0.12),
        [
          null,
          null,
          null,
          null,
          new THREE.MeshStandardMaterial({ map: bannerTexture(ads[adIndex % ads.length], scheme), roughness: 0.5 }),
          new THREE.MeshStandardMaterial({ color: palette.carbon[800] }),
        ].map((m) => m || new THREE.MeshStandardMaterial({ color: palette.carbon[800] })),
      );
      board.position.copy(pts[i]).addScaledVector(side, sgn * (hw + 2.4)).setY(0.6);
      board.rotation.y = Math.atan2(-side.x * sgn, -side.z * sgn);
      board.castShadow = true;
      s.add(board);
      adIndex++;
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

    // Grandstands outside the two long straights
    this._grandstand(new THREE.Vector3(-2, 0, RZ + 9.5), 0, 34);
    this._grandstand(new THREE.Vector3(2, 0, -RZ - 9.5), Math.PI, 30);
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
    for (let i = 0; i < tiers; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(len, 0.55 * (i + 1), 1.1), concrete);
      step.position.set(0, 0.275 * (i + 1), i * 1.1);
      step.castShadow = step.receiveShadow = true;
      g.add(step);
    }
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
    for (let x = -len / 2; x <= len / 2; x += len / 5) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.55 * tiers + 2.6, 8), postMat);
      post.position.set(x, (0.55 * tiers + 2.6) / 2, tiers * 1.1 - 0.2);
      g.add(post);
    }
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
    const rnd = mulberry32(7);
    const nearTrack = (x, z, r) => {
      for (let i = 0; i < this.trackPts.length; i += 4) {
        const p = this.trackPts[i];
        if (Math.hypot(p.x - x, p.z - z) < r) return true;
      }
      return false;
    };
    // Trees (instanced, two leaf shades)
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 1.4, 6);
    const leafGeo = new THREE.IcosahedronGeometry(1.2, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6e4a2c' });
    const leafMats = ['#2f7d3d', '#3f9a4a', '#4e8f2f'].map((c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.85 }));
    const spots = [];
    for (let tries = 0; tries < 4000 && spots.length < 190; tries++) {
      const a = rnd() * Math.PI * 2;
      const r = 1 + rnd() * 1.4;
      const x = Math.cos(a) * (RX + 14) * r;
      const z = Math.sin(a) * (RZ + 16) * r;
      if (nearTrack(x, z, 9)) continue;
      if (Math.abs(z) > RZ + 4 && Math.abs(z) < RZ + 18 && Math.abs(x) < 22) continue; // grandstands
      spots.push({ x, z, s: 0.8 + rnd() * 1.1, c: Math.floor(rnd() * 3), r: rnd() * 6 });
    }
    // a few infield trees
    for (const [x, z] of [[-16, -8], [-13, -9], [16, -7], [7, -9], [-20, 1], [20, 1]]) spots.push({ x, z, s: 0.9, c: 1, r: x });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const leaves = leafMats.map((mat, c) => new THREE.InstancedMesh(leafGeo, mat, spots.filter((t) => t.c === c).length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const counters = [0, 0, 0];
    spots.forEach((t, i) => {
      const sc = new THREE.Vector3(t.s, t.s, t.s);
      trunks.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, 0.7 * t.s, t.z), q, sc));
      q.setFromEuler(new THREE.Euler(0, t.r, 0));
      leaves[t.c].setMatrixAt(counters[t.c]++, m.compose(new THREE.Vector3(t.x, 2.1 * t.s, t.z), q, new THREE.Vector3(t.s, t.s * 1.15, t.s)));
      q.identity();
    });
    trunks.castShadow = true;
    s.add(trunks);
    for (const l of leaves) {
      l.castShadow = true;
      s.add(l);
    }

    // Distant hills
    const hillMat = new THREE.MeshStandardMaterial({ color: '#6f9a55', flatShading: true, roughness: 1 });
    const farMat = new THREE.MeshStandardMaterial({ color: '#8aa1a6', flatShading: true, roughness: 1 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd() * 0.3;
      const far = i % 2 === 0;
      const d = far ? 170 + rnd() * 30 : 105 + rnd() * 20;
      const r = far ? 40 + rnd() * 20 : 22 + rnd() * 10;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(r, far ? 34 + rnd() * 20 : 12 + rnd() * 8, 7), far ? farMat : hillMat);
      hill.position.set(Math.cos(a) * d, 0, Math.sin(a) * d * 0.8);
      hill.rotation.y = rnd() * 3;
      s.add(hill);
    }

    // Hospitality tents in the infield
    const canvas = new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.8 });
    const canvasRed = new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.7 });
    for (const [x, z] of [[-17, 5], [-12.5, 6.5], [12.5, 6.5], [17, 5]]) {
      const tent = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 3), canvas);
      base.position.y = 0.8;
      const top = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.6, 4), canvasRed);
      top.position.y = 2.4;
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
    screen.position.set(0, 0, -10);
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
      blimp.position.set(Math.cos(a) * 55, 30 + Math.sin(t * 0.3), Math.sin(a) * 40 - 10);
      blimp.rotation.y = -a;
    });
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
    this.camTarget.set(0, 0, 1);
    this.camOffset.set(0, 54, 30);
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

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
