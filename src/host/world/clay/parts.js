// The board's game pieces in clay: track and kerb sausages, board spaces, pit
// lane and garages, sponsor boards, start gantry, grandstands and the trophy.
// Each function sets the same board fields as its counterpart in board.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ribbon } from '../board.js';
import { TRACK_W, PIT_W, insidePolygon } from '../circuit.js';
import { bannerTexture } from '../textures.js';
import { Batch, clay, squish } from './kit.js';
import { canvasTexture, rng, shadeHex } from './toolkit.js';

const box = (w, h, d, r = 0.12) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
const at = (x, y, z, ry = 0, rx = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(s, s, s));

function checker(cells = 8, rows = 2) {
  return canvasTexture(256, Math.round((256 / cells) * rows), (g, w) => {
    const cs = w / cells;
    for (let x = 0; x < cells; x++)
      for (let y = 0; y < rows; y++) {
        g.fillStyle = (x + y) % 2 ? '#2a2326' : '#f4ede1';
        g.fillRect(x * cs, y * cs, cs, cs);
      }
  });
}

let stripeTex = null;
/** Red and cream stripes along u, one pair per texture repeat. */
function kerbStripes(colors) {
  if (stripeTex?.userData.key === colors.join()) return stripeTex;
  stripeTex = canvasTexture(64, 8, (g, w, h) => {
    g.fillStyle = colors[0];
    g.fillRect(0, 0, w / 2, h);
    g.fillStyle = colors[1];
    g.fillRect(w / 2, 0, w / 2, h);
  });
  stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping;
  stripeTex.userData.key = colors.join();
  return stripeTex;
}

// --- track ---------------------------------------------------------------------------
export function clayTrack(board, T) {
  const s = board.scene;
  const pts = board.trackPts;
  const n = pts.length;
  const hw = TRACK_W / 2;
  const surface = new THREE.Mesh(ribbon(pts, -hw, hw, 0.02, TRACK_W, true), clay(T.track, { role: 'ground', bumpScale: 0.8 }));
  surface.receiveShadow = true;
  s.add(surface);
  for (const sign of [-1, 1]) {
    const line = new THREE.Mesh(ribbon(pts, sign * (hw - 0.36), sign * (hw - 0.2), 0.026, 4, true), clay(T.line, { role: 'ground' }));
    line.receiveShadow = true;
    s.add(line);
  }

  // Kerbs: striped clay sausages along both edges, with gaps where the pit lane joins.
  const pitPts = board.circuit.pitCurve.getSpacedPoints(160);
  const nearPit = (p) => pitPts.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (PIT_W / 2 + 1) ** 2);
  const kerbMat = clay('#ffffff', { map: kerbStripes(T.kerb), bumpScale: 1.6 });
  const batch = new Batch();
  const R = 0.3;
  for (const sign of [-1, 1]) {
    const runs = [];
    let run = [];
    let last = null;
    for (let i = 0; i < n; i += 2) {
      const t = pts[(i + 1) % n].clone().sub(pts[(i - 1 + n) % n]).normalize();
      const side = new THREE.Vector3(-t.z, 0, t.x);
      const p = pts[i].clone().addScaledVector(side, sign * (hw + R * 0.75));
      if (nearPit(p)) {
        if (run.length) runs.push(run);
        run = [];
        last = null;
        continue;
      }
      // on the inside of a hairpin tighter than the kerb's offset, the offset line
      // doubles back on itself: skip the points that would run backwards
      if (last && p.clone().sub(last).dot(t) < 0.12) continue;
      run.push(p);
      last = p;
    }
    if (run.length) runs.push(run);
    // round off what's left of any fold with a few smoothing passes
    for (const r of runs)
      for (let pass = 0; pass < 4; pass++) {
        const prev = r.map((p) => p.clone());
        for (let i = 1; i < r.length - 1; i++) r[i].copy(prev[i - 1]).add(prev[i + 1]).addScaledVector(prev[i], 2).multiplyScalar(0.25);
      }
    // join the last run onto the first when the loop wasn't broken there
    const closed = runs.length === 1;
    if (runs.length > 1 && runs[0][0].distanceTo(runs[runs.length - 1].at(-1)) < 1) runs[0] = runs.pop().concat(runs[0]);
    for (const r of runs) {
      if (r.length < 4) continue;
      const curve = new THREE.CatmullRomCurve3(r, closed, 'centripetal');
      const len = curve.getLength();
      const geo = squish(new THREE.TubeGeometry(curve, Math.max(8, r.length * 2), R, 8, closed), 0.035, sign * 7, 1.4);
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) * len) / 2.2);
      batch.add(geo, kerbMat, at(0, R * 0.6, 0));
      if (!closed)
        for (const end of [r[0], r.at(-1)]) batch.add(new THREE.SphereGeometry(R, 10, 8), clay(T.kerb[1]), at(end.x, R * 0.6, end.z));
    }
  }
  batch.build(s, { lab: 'track' });

  // Corner runs (kept for anything that looks for them, like the default trackside)
  const curv = pts.map((p, i) => {
    const a = pts[(i - 3 + n) % n];
    const b = pts[(i + 3) % n];
    return p.clone().sub(a).normalize().angleTo(b.clone().sub(p).normalize());
  });
  board.cornerRuns = [];
  let cr = null;
  for (let i = 0; i < n; i++) {
    if (curv[i] > 0.05) (cr ||= []).push(pts[i]);
    else if (cr) {
      board.cornerRuns.push(cr);
      cr = null;
    }
  }
  if (cr) board.cornerRuns.push(cr);

  // Chequered start/finish line just ahead of the start space
  const start = board.nodes[0];
  const line = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W, 0.9), clay('#ffffff', { role: 'decal', map: checker(8, 2) }));
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = Math.atan2(start.dir.x, start.dir.z) + Math.PI / 2;
  line.position.copy(start.pos).addScaledVector(start.dir, 1.8).setY(0.03);
  line.receiveShadow = true;
  s.add(line);
}

// --- spaces --------------------------------------------------------------------------
const PAD_ICON = { boost: '+', penalty: '−', radio: '?', hazard: '!' };

function padTexture(kind, color) {
  return canvasTexture(256, 256, (g, w) => {
    const c = w / 2;
    g.save();
    g.beginPath();
    g.arc(c, c, 127, 0, Math.PI * 2);
    g.clip();
    if (kind === 'start') {
      const cs = 256 / 6;
      for (let x = 0; x < 6; x++)
        for (let y = 0; y < 6; y++) {
          g.fillStyle = (x + y) % 2 ? '#2a2326' : '#f4ede1';
          g.fillRect(x * cs, y * cs, cs, cs);
        }
    } else {
      g.fillStyle = color;
      g.fillRect(0, 0, w, w);
      g.fillStyle = 'rgba(255,255,255,.14)';
      g.beginPath();
      g.ellipse(c - 22, c - 36, 82, 52, -0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    if (kind === 'start') return;
    const shadow = 'rgba(40,20,20,.28)';
    const fg = kind === 'hazard' ? '#3a2a1c' : '#fbf6ee';
    g.lineJoin = g.lineCap = 'round';
    const icon = (dx, dy, fill, eyes) => {
      g.fillStyle = g.strokeStyle = fill;
      if (kind === 'drs') {
        g.lineWidth = 26;
        for (const x of [-34, 30]) {
          g.beginPath();
          g.moveTo(c + x - 22 + dx, c - 50 + dy);
          g.lineTo(c + x + 24 + dx, c + dy);
          g.lineTo(c + x - 22 + dx, c + 50 + dy);
          g.stroke();
        }
      } else if (kind === 'quiz') {
        // Boten Anna's head
        g.beginPath();
        g.roundRect(c - 62 + dx, c - 38 + dy, 124, 96, 28);
        g.fill();
        g.fillRect(c - 5 + dx, c - 72 + dy, 10, 36);
        g.beginPath();
        g.arc(c + dx, c - 76 + dy, 14, 0, Math.PI * 2);
        g.fill();
        if (eyes) {
          g.fillStyle = color;
          for (const x of [-28, 28]) {
            g.beginPath();
            g.arc(c + x, c + 4, 16, 0, Math.PI * 2);
            g.fill();
          }
          g.fillRect(c - 24, c + 34, 48, 9);
        }
      } else {
        g.font = '900 158px system-ui, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(PAD_ICON[kind] || '', c + dx, c + 10 + dy);
      }
    };
    icon(0, 8, shadow, false);
    icon(0, 0, fg, true);
  });
}

export function claySpaces(board, T) {
  const batch = new Batch();
  const tex = new Map();
  // the printed top of a space; on a night map (T.padGlow) it glows a little so it reads in the dark
  const decals = new Map();
  const decal = (type) => {
    if (!decals.has(type)) {
      let m = clay('#ffffff', { role: 'decal', map: tex.get(type) });
      if (T.padGlow) {
        m = m.clone();
        m.emissive = new THREE.Color('#ffffff');
        m.emissiveMap = tex.get(type);
        m.emissiveIntensity = T.padGlow;
      }
      decals.set(type, m);
    }
    return decals.get(type);
  };
  const o = new THREE.Object3D();
  for (const n of board.nodes) {
    const color = T.pads[n.type] || '#f4ede1';
    if (!tex.has(n.type)) tex.set(n.type, padTexture(n.type, color));
    const seed = n.id * 3.7;
    // (the decal sits well above the lumpy base, which would otherwise poke through it)
    batch.add(squish(new THREE.CylinderGeometry(1.3, 1.38, 0.2, 30, 1), 0.02, seed, 2), clay(shadeHex(color, -0.12)), at(n.pos.x, 0.1, n.pos.z));
    batch.add(squish(new THREE.TorusGeometry(1.2, 0.1, 8, 34), 0.02, seed + 1, 2.4), clay(T.padRim), at(n.pos.x, 0.25, n.pos.z, 0, -Math.PI / 2));
    o.position.set(n.pos.x, 0.27, n.pos.z);
    // icons read upright from the board cameras; the DRS chevrons (drawn pointing +x) point
    // along the track: local +x lands on (cos z, 0, -sin z) once the decal is laid flat
    o.rotation.set(-Math.PI / 2, 0, n.type === 'drs' ? Math.atan2(-n.dir.z, n.dir.x) : 0);
    o.updateMatrix();
    batch.add(new THREE.CircleGeometry(1.16, 36), decal(n.type), o.matrix);
    n.surfaceY = 0.3;
  }
  batch.build(board.scene, { lab: 'space', castShadow: false });
}

// --- pit lane ---------------------------------------------------------------------------
export function clayPitLane(board, T) {
  const s = board.scene;
  const c = board.circuit;
  const pts = c.pitCurve.getSpacedPoints(80);
  const lane = new THREE.Mesh(ribbon(pts, -PIT_W / 2, PIT_W / 2, 0.018, PIT_W, false), clay(T.pitLane, { role: 'ground', bumpScale: 0.8 }));
  lane.receiveShadow = true;
  s.add(lane);
  for (const sign of [-1, 1]) s.add(new THREE.Mesh(ribbon(pts, sign * (PIT_W / 2 - 0.22), sign * (PIT_W / 2 - 0.08), 0.022, 4, false), clay(T.pitLine, { role: 'ground' })));

  // local x along the lane, local -z away from the track (see circuit.js)
  const group = new THREE.Group();
  group.position.copy(c.pit.mid);
  group.rotation.y = c.pit.yaw;
  group.userData.lab = 'trackside';
  s.add(group);
  const len = Math.max(12, c.pit.length - 24);
  const mesh = (geo, mat, x, y, z, parent = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  // pit wall towards the track, with a banner
  mesh(squish(box(len, 0.8, 0.4, 0.15), 0.03, 1), clay(T.pitWall), 0, 0.4, PIT_W / 2 + 0.5);
  mesh(squish(box(len + 0.1, 0.16, 0.48, 0.07), 0.02, 2), clay(T.brand), 0, 0.86, PIT_W / 2 + 0.5);
  const banner = mesh(new THREE.PlaneGeometry(len * 0.8, 0.5), clay('#ffffff', { role: 'decal', map: bannerTexture('RALLYPARTY GRAND PRIX', { bg: T.brand, fg: '#fbf6ee', accent: T.gold }) }), 0, 0.42, PIT_W / 2 + 0.28);
  banner.rotation.y = Math.PI;
  // the garages (fade out when they hide the action)
  const garage = new THREE.Group();
  group.add(garage);
  board._occluder(garage);
  const depth = 5;
  const back = -PIT_W / 2 - 0.8 - depth / 2;
  mesh(squish(box(len, 3.4, depth, 0.3), 0.05, 3), clay(T.pitBuilding), 0, 1.7, back, garage);
  mesh(squish(box(len + 0.8, 0.55, depth + 1.6, 0.25), 0.06, 4), clay(T.brand), 0, 3.65, back + 0.6, garage);
  mesh(squish(box(len - 2.5, 1.2, depth - 1.6, 0.3), 0.05, 5), clay('#bfe3f0', { role: 'glass' }), 0, 4.5, back, garage);
  mesh(squish(box(len - 1.5, 0.4, depth - 0.6, 0.18), 0.04, 6), clay(T.pitWall), 0, 5.25, back, garage);
  for (const sx of [-1, 1]) mesh(squish(box(0.5, 0.42, depth - 0.4, 0.12), 0.03, 7 + sx), clay(T.brand), sx * (len / 2 - 0.9), 5.27, back, garage);
  // the logo painted on the roof, turned to read from the overview camera
  let psi = Math.atan2(-c.pit.dir.z, c.pit.dir.x);
  if (Math.cos(psi) < -0.01) psi += Math.PI;
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(len * 0.8, 22), Math.min(2.6, depth - 1.6)), clay('#ffffff', { role: 'decal', map: bannerTexture('RALLYPARTY', { bg: T.pitWall, fg: T.brand, accent: T.gold }) }));
  logo.rotation.order = 'YXZ';
  logo.rotation.set(-Math.PI / 2, psi - c.pit.yaw, 0);
  logo.position.set(0, 5.48, back);
  garage.add(logo);
  const sign = mesh(new THREE.PlaneGeometry(Math.min(10, len * 0.6), 0.9), clay('#ffffff', { role: 'decal', map: bannerTexture('PIT LANE', { bg: '#2a2326', fg: '#fbf6ee', accent: T.gold }) }), 0, 3.65, back + depth / 2 + 1.42, garage);
  sign.castShadow = false;
  const doors = 6;
  const doorW = len / doors;
  const teams = ['#a33a3f', '#e8873a', '#4b78d1', '#4fae6a', '#8a63b8', '#3fb0a6'];
  for (let i = 0; i < doors; i++) {
    const x = -len / 2 + doorW * (i + 0.5);
    mesh(box(doorW - 0.6, 2.3, 0.14, 0.06), clay('#3a3236'), x, 1.15, back + depth / 2 + 0.02, garage);
    mesh(box(doorW - 0.6, 0.45, 0.16, 0.06), clay(teams[i % teams.length]), x, 2.75, back + depth / 2 + 0.03, garage);
  }
}

// --- trackside: sponsor boards and the start gantry ------------------------------------
export function clayTrackside(board, T, ads) {
  const s = board.scene;
  const hw = TRACK_W / 2;
  const pts = board.trackPts;
  const n = pts.length;
  const sideAt = (i) => {
    const t = pts[(i + 1) % n].clone().sub(pts[(i - 1 + n) % n]).normalize();
    return { t, side: new THREE.Vector3(-t.z, 0, t.x) };
  };
  const clearOfTrack = (p, need) => {
    for (let j = 0; j < n; j += 3) if (pts[j].distanceTo(p) < need) return false;
    return !board._nearPit(p, 3);
  };
  const batch = new Batch();

  // A few sponsor boards along the straights, on the outside
  const corner = new Set(board.cornerRuns.flat());
  const schemes = [
    { bg: T.brand, fg: '#fbf6ee', accent: T.gold },
    { bg: '#fbf6ee', fg: T.brand, accent: T.brand },
    { bg: '#2f6fb8', fg: '#fbf6ee', accent: T.gold },
  ];
  const adMats = ads.map((t, i) => clay('#ffffff', { role: 'decal', map: bannerTexture(t, schemes[i % schemes.length]) }));
  let ad = 0;
  for (let i = 0; i < n; i += 30) {
    if (corner.has(pts[i])) continue;
    const { side } = sideAt(i);
    let sgn = insidePolygon(pts, pts[i].x + side.x * (hw + 3), pts[i].z + side.z * (hw + 3)) ? -1 : 1;
    const p = pts[i].clone().addScaledVector(side, sgn * (hw + 2.3));
    if (!clearOfTrack(p, hw + 2.1) || p.distanceTo(board.nodes[0].pos) < 8) continue;
    const rot = Math.atan2(-side.x * sgn, -side.z * sgn);
    batch.add(squish(box(4.3, 1.05, 0.24, 0.1), 0.03, i, 1.5), clay(T.boardBack), at(p.x, 0.75, p.z, rot));
    for (const leg of [-1.6, 1.6]) {
      const lx = p.x + Math.cos(rot) * leg;
      const lz = p.z - Math.sin(rot) * leg;
      batch.add(new THREE.CylinderGeometry(0.09, 0.11, 0.5, 8), clay(T.boardBack), at(lx, 0.2, lz));
    }
    const face = new THREE.PlaneGeometry(4.0, 0.82);
    const m = at(p.x, 0.75, p.z, rot).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.13));
    batch.add(face, adMats[ad % adMats.length], m);
    ad++;
  }
  batch.build(s, { lab: 'trackside' });

  // Start gantry with five start lights
  const start = board.nodes[0];
  const g = new THREE.Group();
  g.position.copy(start.pos.clone().addScaledVector(start.dir, 3.4));
  g.rotation.y = Math.atan2(start.dir.x, start.dir.z);
  const post = clay(T.post);
  for (const x of [-hw - 1.1, hw + 1.1]) {
    const p = new THREE.Mesh(squish(box(0.5, 5.3, 0.5, 0.15), 0.04, x), post);
    p.position.set(x, 2.65, 0);
    p.castShadow = true;
    g.add(p);
    board._occluder(p, { tag: 'gantry' });
    const foot = new THREE.Mesh(squish(box(1.0, 0.3, 1.0, 0.12), 0.03, x + 1), clay(T.brand));
    foot.position.set(x, 0.15, 0);
    g.add(foot);
  }
  const beam = new THREE.Mesh(squish(box(TRACK_W + 3, 1.0, 0.6, 0.2), 0.04, 9), clay(T.brand));
  beam.position.set(0, 4.95, 0);
  beam.castShadow = true;
  g.add(beam);
  const face = clay('#ffffff', { role: 'decal', map: bannerTexture('RALLYPARTY', { bg: T.brand, fg: '#fbf6ee', accent: T.gold }) });
  for (const z of [0.31, -0.31]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W + 2.4, 0.55), face);
    f.position.set(0, 5.1, z);
    f.rotation.y = z < 0 ? Math.PI : 0;
    g.add(f);
  }
  board.startLights = [];
  board.startLightLevel = 1.3; // lit lamps stay red under neutral tone mapping
  for (let i = 0; i < 5; i++) {
    const pod = new THREE.Mesh(squish(box(0.6, 0.8, 0.34, 0.12), 0.02, i), clay('#2f2a2d'));
    pod.position.set((i - 2) * 0.78, 4.95, -0.45);
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshStandardMaterial({ color: '#3a1418', emissive: '#ff2414', emissiveIntensity: 0, roughness: 0.6 }));
    lamp.position.set((i - 2) * 0.78, 4.95, -0.63);
    lamp.rotation.y = Math.PI;
    g.add(pod, lamp);
    board.startLights.push(lamp);
  }
  s.add(g);
  board._occluder(g, { tag: 'gantry', auto: false });
}

// --- grandstand ---------------------------------------------------------------------------
const SKIN = ['#f3cfb1', '#e2ab84', '#b97c54', '#8a5a3c', '#ffe1c6'];

/** A covered clay grandstand with a crowd of peg people; the local -z side faces the track. */
export function clayGrandstand(board, pos, rotY, len, T) {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.y = rotY;
  const tiers = 5;
  const stepH = 0.62;
  const stepD = 1.2;
  for (let i = 0; i < tiers; i++) {
    const h = stepH * (i + 1);
    const m = new THREE.Mesh(squish(box(len, h, stepD, 0.14), 0.04, i + pos.x, 0.8), clay(i % 2 ? T.stand : shadeHex(T.stand, -0.05)));
    m.position.set(0, h / 2, i * stepD);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(squish(box(0.5, stepH * tiers + 0.6, tiers * stepD + 0.4, 0.15), 0.04, sx + pos.z), clay(T.standTrim));
    w.position.set(sx * (len / 2 + 0.25), (stepH * tiers + 0.6) / 2, (tiers * stepD) / 2 - stepD / 2);
    w.castShadow = true;
    g.add(w);
  }
  // crowd
  const per = Math.floor(len / 0.62);
  const bodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.21, 0.46, 8), clay('#ffffff'), per * tiers);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 10, 8), clay('#ffffff'), per * tiers);
  const R = rng(Math.round(pos.x * 7 + pos.z * 13) + 99);
  const people = [];
  const col = new THREE.Color();
  for (let i = 0; i < tiers; i++) {
    for (let k = 0; k < per; k++) {
      if (R() < 0.12) continue;
      const q = { x: -len / 2 + 0.4 + (k + 0.5) * ((len - 0.8) / per) + (R() - 0.5) * 0.15, y: stepH * (i + 1), z: i * stepD + 0.05, ph: R() * 6 };
      bodies.setColorAt(people.length, col.set(T.crowd[Math.floor(R() * T.crowd.length)]));
      heads.setColorAt(people.length, col.set(SKIN[Math.floor(R() * SKIN.length)]));
      people.push(q);
    }
  }
  const o = new THREE.Object3D();
  const place = (t) => {
    people.forEach((q, i) => {
      const hop = t == null ? 0 : Math.max(0, Math.sin(t * 12 + q.ph)) * 0.16;
      o.position.set(q.x, q.y + 0.23 + hop, q.z);
      o.updateMatrix();
      bodies.setMatrixAt(i, o.matrix);
      o.position.y = q.y + 0.62 + hop;
      o.updateMatrix();
      heads.setMatrixAt(i, o.matrix);
    });
    bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
  };
  place(null);
  bodies.count = heads.count = people.length;
  bodies.castShadow = heads.castShadow = true;
  g.add(bodies, heads);
  // roof: striped awning on posts with a scalloped front edge
  const roofY = stepH * tiers + 2.5;
  const awn = canvasTexture(256, 16, (c2, w, h) => {
    for (let k = 0; k < 8; k++) {
      c2.fillStyle = T.awning[k % 2];
      c2.fillRect((k * w) / 8, 0, w / 8 + 1, h);
    }
  });
  awn.wrapS = THREE.RepeatWrapping;
  awn.repeat.set(len / 6, 1);
  const roof = new THREE.Mesh(squish(box(len + 1.2, 0.3, tiers * stepD + 1.6, 0.12), 0.04, 7), clay('#ffffff', { map: awn }));
  roof.position.set(0, roofY, (tiers * stepD) / 2 - 0.5);
  roof.rotation.x = -0.08;
  roof.castShadow = true;
  g.add(roof);
  const scal = new THREE.CylinderGeometry(0.5, 0.5, 0.14, 14, 1, false, 0, Math.PI);
  const nScal = Math.round(len / 1.05);
  for (let k = 0; k < nScal; k++) {
    const m = new THREE.Mesh(scal, clay(T.awning[k % 2]));
    m.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZYX');
    m.position.set(-len / 2 - 0.4 + (k + 0.5) * ((len + 0.8) / nScal), roofY - 0.05, -1.2);
    g.add(m);
  }
  for (let x = -len / 2; x <= len / 2 + 0.01; x += len / 4) {
    for (const z of [-0.9, tiers * stepD - 0.3]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, roofY, 8), clay(T.post));
      p.position.set(x, roofY / 2, z);
      p.castShadow = true;
      g.add(p);
    }
  }
  const front = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.9, 0.55), clay('#ffffff', { role: 'decal', map: bannerTexture(T.banner, { w: 2048, bg: T.brand, fg: '#fbf6ee', accent: T.gold }) }));
  front.position.set(0, stepH * 0.5, -stepD / 2 - 0.02);
  front.rotation.y = Math.PI;
  g.add(front);
  board.scene.add(g);
  board._occluder(g);
  board.updaters.push((dt, t) => {
    if (board.cheering) place(t);
    else if (g.userData.wasCheering) place(null);
    g.userData.wasCheering = !!board.cheering;
  });
  return g;
}

// --- trophy ---------------------------------------------------------------------------------
export function clayTrophy(board, T) {
  const gold = clay(T.gold, { role: 'gold' });
  const g = new THREE.Group();
  const prof = [
    [0, 0],
    [0.5, 0],
    [0.52, 0.12],
    [0.2, 0.2],
    [0.13, 0.45],
    [0.18, 0.55],
    [0.5, 0.7],
    [0.62, 1.12],
    [0.56, 1.15],
    [0.46, 0.8],
    [0, 0.74],
  ].map(([x, y]) => new THREE.Vector2(x * 1.15, y * 1.15));
  const cup = new THREE.Mesh(squish(new THREE.LatheGeometry(prof, 28), 0.02, 3, 3), gold);
  g.add(cup);
  for (const sd of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 8, 18, Math.PI * 1.2), gold);
    h.position.set(sd * 0.62, 0.95, 0);
    h.rotation.z = sd > 0 ? -Math.PI / 2 - 0.3 : Math.PI / 2 + 0.3 + Math.PI * 0.2;
    g.add(h);
  }
  const base = new THREE.Mesh(squish(new THREE.CylinderGeometry(0.42, 0.5, 0.26, 20), 0.02, 4), clay(T.brand));
  base.position.y = -0.12;
  g.add(base);
  g.traverse((o) => (o.castShadow = true));
  // a big clay star bobbing above: easy to spot from the overview without any glow
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.42 : 1.0;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.24, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 3 });
  starGeo.center();
  const starMesh = new THREE.Mesh(squish(starGeo, 0.03, 5, 2), gold);
  starMesh.castShadow = true;
  // a gold ring on the ground around the trophy space
  const ring = new THREE.Mesh(squish(new THREE.TorusGeometry(1.75, 0.12, 8, 40), 0.03, 6, 2), gold);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.18;
  const holder = new THREE.Group();
  g.position.y = 1.6;
  starMesh.position.y = 4.6;
  holder.add(g, starMesh, ring);
  board.scene.add(holder);
  board.trophy = holder;
  holder.visible = false;
  board.updaters.push((dt, t) => {
    g.rotation.y += dt * 1.5;
    g.position.y = 1.6 + board.trophyUp * 1.7 + Math.sin(t * 2.5) * 0.15;
    starMesh.rotation.y = t * 1.2;
    starMesh.position.y = 4.6 + board.trophyUp * 1.6 + Math.sin(t * 2.5 + 1) * 0.25;
    ring.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
  });
}
