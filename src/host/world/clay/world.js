// ClayWorld: the base of the clay maps. Everything is modelling clay: matte,
// slightly lumpy shapes with thumbprint texture, warm soft light and no
// bloom or glow. A clay world brings its own versions of the board's game
// pieces (parts.js), a ground (an island floating in the sky, an island in
// the sea, or an open valley), grandstands fitted to its circuit layout,
// and scenery that each map fills in with populate(ctx) (props.js).
import * as THREE from 'three';
import { World } from '../worlds/base.js';
import { LAYOUTS, TRACK_W, insidePolygon } from '../circuit.js';
import { ribbon } from '../board.js';
import { Batch, Taken, clay, clayify } from './kit.js';
import { clayGrandstand, clayPitLane, claySpaces, clayTrack, clayTrackside, clayTrophy } from './parts.js';
import { canvasTexture, noise3, noiseTexture, rng, shadeHex } from './toolkit.js';
import { cloud } from './props.js';

/** The clay palette. Maps override parts of it (static palette). */
export const CLAY = {
  grass: '#74c24c',
  grass2: '#86cf5a',
  grassDark: '#5fae3e',
  lip: '#62b23e',
  soil: '#c98153',
  soil2: '#b06c42',
  under: '#9b5e3c',
  rock: '#a8a097',
  sand: '#efd29c',
  track: '#77706d',
  line: '#f3ece0',
  kerb: ['#e4503f', '#f4ede1'],
  pitLane: '#8a837f',
  pitLine: '#f0c34a',
  pitWall: '#eee6da',
  pitBuilding: '#f4e7d3',
  brand: '#b8323f',
  brandRed: '#d6533f',
  gold: '#e7b23e',
  post: '#f4ede1',
  boardBack: '#eee6da',
  tyre: '#3b3538',
  tyreAlt: '#f4ede1',
  water: '#4fb3e3',
  ice: '#cfeaf6',
  foam: '#eaf6fb',
  trunk: '#8f5f3e',
  wood: '#c49a6c',
  leaves: ['#5fae3e', '#7cc24e', '#3f9a4a', '#a7c94a'],
  walls: ['#f4e7d3', '#f2c9a4', '#d9e6ee', '#f4dc8e'],
  roofs: ['#d6533f', '#4b86c7', '#e08b3c', '#8a63b8'],
  flowers: ['#fbf8f2', '#e57aa5', '#f0c34a', '#8a63b8', '#e4503f'],
  cloud: '#fbf8f2',
  stand: '#eee6da',
  standTrim: '#d6533f',
  awning: ['#d6533f', '#f4ede1'],
  crowd: ['#d6533f', '#4b86c7', '#f0c34a', '#6cb84a', '#8a63b8', '#e08b3c', '#f4ede1', '#e57aa5'],
  mountain: '#9a9aa8',
  snow: '#fbf8f2',
  banner: '★ RALLYPARTY GRAND PRIX ★',
  pads: { start: '#f4ede1', boost: '#4fb56c', penalty: '#e0503f', radio: '#4f86d8', hazard: '#f0bf3a', drs: '#3bb2a5', quiz: '#8b68d0' },
  padRim: '#f4ede1',
  // farm, seaside and winter bits
  barn: '#c9473d',
  barnRoof: '#7a6a66',
  silo: '#d9d4cc',
  hay: '#ecc95a',
  millWall: '#f4e7d3',
  millRoof: '#c9473d',
  sail: '#f6efe4',
};

/** Warm afternoon light, no bloom, neutral tone mapping (keeps clay colours as they are). */
export const CLAY_LOOK = {
  sunElev: 46,
  sunAzim: -148, // front-left of the overview camera
  sunIntensity: 2.5,
  sunColor: '#ffe2bf',
  hemiSky: '#dcecff',
  hemiGround: '#b98a66',
  hemiIntensity: 1.15,
  envIntensity: 0.3,
  exposure: 1.02,
  bloom: 0,
  fogNear: 260,
  fogFar: 1300,
  skyTop: '#5fb2e6',
  skyHorizon: '#fde7cb',
  skyBottom: '#c4e3f1',
  fogColor: '#e4eef1',
  haze: 0.04,
  clouds: 0,
  saturation: 1,
  contrast: 1,
  vignette: 0,
  warmth: 0,
  camOverview: 32,
  camLobby: 1.2,
};

const ISLAND_N = 3.1;
const UNDER = [
  [0, 1],
  [0.12, 0.94],
  [0.3, 0.8],
  [0.52, 0.56],
  [0.74, 0.3],
  [0.9, 0.11],
  [1, 0.02],
];

export class ClayWorld extends World {
  static id = 'clay';
  static look = CLAY_LOOK;
  /** Which circuit (circuit.js LAYOUTS). */
  static layoutId = 'classic';
  /** Palette overrides. */
  static palette = {};
  /** 'float': an island in the sky; 'sea': an island in the sea; 'valley': open ground to the horizon. */
  static ground = 'float';

  constructor(opts) {
    super(opts);
    const P = this.constructor.palette;
    this.T = { ...CLAY, ...P, pads: { ...CLAY.pads, ...P.pads } };
  }

  get circuitLayout() {
    return LAYOUTS[this.constructor.layoutId];
  }

  get spaceRim() {
    return this.T.padRim;
  }

  /** Restyle a car, Anna or the dice for this world (game.js; undone with unclay). */
  styleObject(obj, opts) {
    return clayify(obj, opts);
  }

  // ---------------------------------------------------------------- light
  setupEnvironment(board) {
    super.setupEnvironment(board);
    const sun = board.sun;
    sun.shadow.radius = 5;
    sun.shadow.intensity = 0.72;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
  }

  applyLook(look = this.look) {
    super.applyLook(look);
    const post = this.board.scene.userData.post;
    post.toneMapping = 'neutral';
    post.bloom = 0;
  }

  // ---------------------------------------------------------------- the game pieces
  buildTrack(board) {
    clayTrack(board, this.T);
  }
  buildSpaces(board) {
    claySpaces(board, this.T);
  }
  buildPitLane(board) {
    clayPitLane(board, this.T);
  }
  buildTrackside(board) {
    clayTrackside(board, this.T, this.ads);
  }
  buildTrophy(board) {
    clayTrophy(board, this.T);
  }

  // ---------------------------------------------------------------- ground
  /** Grass (or snow, sand…) with soft lighter and darker blobs, tiling every 16 m. */
  groundTexture(base = this.T.grass, light = 'rgba(150,215,100,.5)', dark = 'rgba(70,140,50,.22)') {
    return canvasTexture(
      512,
      512,
      (g, w, h) => {
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        blobs(g, w, h, 18, light, 20, 55, 6, 0.5);
        blobs(g, w, h, 12, dark, 20, 45, 13, 0.6);
      },
      { repeat: [1 / 16, 1 / 16] },
    );
  }

  /** The island's side: a grass lip over two layers of soil. */
  sideTexture(lip = this.T.lip, soil = this.T.soil, soil2 = this.T.soil2) {
    const t = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = soil;
      g.fillRect(0, 0, w, h);
      g.fillStyle = soil2;
      g.fillRect(0, h * 0.58, w, h * 0.42);
      g.fillStyle = lip;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(w, 0);
      const bumps = 5;
      const step = w / bumps;
      for (let i = bumps; i >= 0; i--) {
        const d = h * 0.14 * (1 + Math.sin(i * 2.3) * 0.4);
        g.quadraticCurveTo(i * step + step / 2, d * 1.6, i * step, d * 0.7);
      }
      g.closePath();
      g.fill();
    });
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /** Everything the island must hold: track, pit complex and grandstands. */
  _footprint(board) {
    const pts = [];
    for (let i = 0; i < board.trackPts.length; i += 6) pts.push([board.trackPts[i].x, board.trackPts[i].z]);
    const pit = board.circuit.pit;
    for (const s of [pit.from, (pit.from + pit.to) / 2, pit.to])
      for (const o of [pit.offset, pit.offset + 10]) {
        const p = pit.dir.clone().multiplyScalar(s).addScaledVector(pit.out, o);
        pts.push([p.x, p.z]);
      }
    for (const g of this.stands) {
      const along = new THREE.Vector3(Math.cos(g.rot), 0, -Math.sin(g.rot));
      const back = new THREE.Vector3(Math.sin(g.rot), 0, Math.cos(g.rot));
      for (const a of [-g.len / 2, 0, g.len / 2])
        for (const b of [0, 8]) {
          const p = g.pos.clone().addScaledVector(along, a).addScaledVector(back, b);
          pts.push([p.x, p.z]);
        }
    }
    return pts;
  }

  /** Fit a superellipse island around the footprint, with room for scenery. */
  _fitIsland(pts, margin) {
    const xs = pts.map((p) => p[0]);
    const zs = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    let a = (Math.max(...xs) - Math.min(...xs)) / 2 + margin;
    let b = (Math.max(...zs) - Math.min(...zs)) / 2 + margin;
    const v = (x, z) => Math.abs((x - cx) / a) ** ISLAND_N + Math.abs((z - cz) / b) ** ISLAND_N;
    for (let k = 0; k < 40 && pts.some(([x, z]) => v(x, z) > 0.72); k++) {
      a *= 1.025;
      b *= 1.025;
    }
    return { cx, cz, a, b, n: ISLAND_N, contains: (x, z, m = 0) => Math.abs((x - cx) / (a - m)) ** ISLAND_N + Math.abs((z - cz) / (b - m)) ** ISLAND_N < 1 };
  }

  buildGround(board) {
    this.stands = this.grandstandSpots(board);
    const kind = this.constructor.ground;
    const T = this.T;
    if (kind === 'valley') {
      this.island = { cx: 0, cz: -6, a: 120, b: 95, n: 2, contains: (x, z, m = 0) => ((x - 0) / (120 - m)) ** 2 + ((z + 6) / (95 - m)) ** 2 < 1 };
      const geo = new THREE.CircleGeometry(1000, 96).rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), -pos.getZ(i));
      const ground = new THREE.Mesh(geo, clay(T.grass, { role: 'ground', map: this.groundTexture(...this.groundColors()) }));
      ground.receiveShadow = true;
      ground.userData.lab = 'ground';
      board.scene.add(ground);
    } else {
      const I = (this.island = this._fitIsland(this._footprint(board), kind === 'sea' ? 9 : 13));
      const top = clay(T.grass, { role: 'ground', map: this.groundTexture(...this.groundColors()) });
      if (kind === 'float') {
        this._islandMesh(board, I, { depth: 2.6, bevel: 1.5, top, side: clay('#ffffff', { map: this.sideTexture(), bumpScale: 1.6 }) });
        this._underside(board, I, 2.6 + 3, Math.max(I.a, I.b) * 0.5);
      } else {
        // an island with a sandy beach, in the sea
        this._islandMesh(board, I, { depth: 1.2, bevel: 0.9, top, side: clay(T.sand, { role: 'ground' }) });
        const beach = (this.beach = { ...I, a: I.a + 7, b: I.b + 7 });
        beach.contains = (x, z, m = 0) => Math.abs((x - beach.cx) / (beach.a - m)) ** ISLAND_N + Math.abs((z - beach.cz) / (beach.b - m)) ** ISLAND_N < 1;
        this._islandMesh(board, beach, { depth: 2, bevel: 1.4, top: clay(T.sand, { role: 'ground', map: this.groundTexture(T.sand, 'rgba(255,240,200,.55)', 'rgba(190,150,90,.18)') }), side: clay(shadeHex(T.sand, -0.06), { role: 'ground' }), y: -0.75 });
        this._sea(board, beach);
      }
    }
    const I = this.island;
    board.lawnBounds = { x0: I.cx - I.a, x1: I.cx + I.a, z0: I.cz - I.b, z1: I.cz + I.b };
  }

  /** Colours of the ground texture: base, light blobs, dark blobs. */
  groundColors() {
    return [this.T.grass, 'rgba(150,215,100,.5)', 'rgba(70,140,50,.22)'];
  }

  _outline(I, seg = 160, wob = 1) {
    const out = [];
    for (let i = 0; i < seg; i++) out.push(islandXY(I, (i / seg) * Math.PI * 2, wob));
    return out;
  }

  /** The island's top slab: a flat top at y (default 0) and rounded soil sides. */
  _islandMesh(board, I, { depth, bevel, top, side, y = 0 }) {
    const shape = new THREE.Shape();
    this._outline(I).forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    const H = depth + 2 * bevel;
    geo.translate(0, -(depth + bevel) + y, 0);
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const perim = 2 * Math.PI * Math.sqrt((I.a * I.a + I.b * I.b) / 2);
    const sideIdx = [];
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(nor.getY(i)) > 0.995 && (pos.getY(i) > y - 0.01 || pos.getY(i) < y - H + 0.01)) continue;
      const ang = Math.atan2(-(pos.getX(i) - I.cx) / I.a, (pos.getZ(i) - I.cz) / I.b) + Math.PI;
      uv.setXY(i, ((ang / (Math.PI * 2)) * perim) / 9, 1 + (pos.getY(i) - y) / H);
      sideIdx.push(i);
    }
    // smooth the rim: average the normals of side vertices that share a position
    const sum = new Map();
    const key = (i) => `${pos.getX(i).toFixed(2)},${pos.getY(i).toFixed(2)},${pos.getZ(i).toFixed(2)}`;
    for (const i of sideIdx) {
      const k = key(i);
      const v = sum.get(k) || [0, 0, 0];
      v[0] += nor.getX(i);
      v[1] += nor.getY(i);
      v[2] += nor.getZ(i);
      sum.set(k, v);
    }
    for (const i of sideIdx) {
      const [nx, ny, nz] = sum.get(key(i));
      const l = Math.hypot(nx, ny, nz) || 1;
      nor.setXYZ(i, nx / l, ny / l, nz / l);
    }
    const m = new THREE.Mesh(geo, [top, side]);
    m.receiveShadow = true;
    m.castShadow = true;
    m.userData.lab = 'ground';
    board.scene.add(m);
    return m;
  }

  /** The floating island's underside: rocky rings shrinking to a point, with a few dangling rocks. */
  _underside(board, I, startDepth, depth) {
    const SEG = 96;
    const P = [];
    const U = [];
    const idx = [];
    UNDER.forEach(([d, s], li) => {
      for (let j = 0; j <= SEG; j++) {
        const th = (j / SEG) * Math.PI * 2;
        const [px, pz] = islandXY(I, th, 1);
        const jag = li ? 1 + (noise3(Math.cos(th) * 4 + li, Math.sin(th) * 4, li * 1.7) - 0.5) * 0.3 : 1;
        P.push(I.cx + (px - I.cx) * s * jag, -startDepth - d * depth - (li ? (noise3(th * 3, li, 2) - 0.5) * 3 : 0), I.cz + (pz - I.cz) * s * jag);
        U.push((j / SEG) * 12, 1 - d);
      }
    });
    for (let li = 0; li < UNDER.length - 1; li++)
      for (let j = 0; j < SEG; j++) {
        const A = li * (SEG + 1) + j;
        const B = A + SEG + 1;
        idx.push(A, B, A + 1, A + 1, B, B + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const tex = canvasTexture(256, 256, (c, w, h) => {
      const grd = c.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, this.T.soil2);
      grd.addColorStop(0.35, this.T.under);
      grd.addColorStop(1, shadeHex(this.T.rock, -0.12));
      c.fillStyle = grd;
      c.fillRect(0, 0, w, h);
    });
    const m = new THREE.Mesh(g, clay('#ffffff', { map: tex, side: THREE.DoubleSide, bumpScale: 2.6 }));
    m.userData.lab = 'ground';
    board.scene.add(m);
    // a few rocks hanging from the bottom
    const R = rng(77);
    const batch = new Batch();
    for (let i = 0; i < 9; i++) {
      const th = R() * Math.PI * 2;
      const s = 0.25 + R() * 0.35;
      const [px, pz] = islandXY(I, th, 1);
      const x = I.cx + (px - I.cx) * s;
      const z = I.cz + (pz - I.cz) * s;
      const d = startDepth + depth * (1 - s) * 0.9;
      const r = 3 + R() * 4;
      batch.add(new THREE.ConeGeometry(r, r * 2.4, 8, 2).rotateX(Math.PI), clay(this.T.under), new THREE.Matrix4().makeTranslation(x, -d - r * 0.9, z));
    }
    batch.build(board.scene, { lab: 'ground', castShadow: false });
  }

  /** Sea all the way to the horizon, with a foam ring along the beach. */
  _sea(board, beach) {
    const T = this.T;
    const water = clay(T.water, { role: 'water' }).clone();
    water.bumpMap = noiseTexture(256, { scale: 7, octaves: 3, contrast: 1.2, seed: 21, repeat: [120, 120] });
    water.bumpScale = 1.1;
    const sea = new THREE.Mesh(new THREE.CircleGeometry(1200, 72).rotateX(-Math.PI / 2), water);
    sea.position.y = -1.15;
    sea.receiveShadow = true;
    sea.userData.lab = 'ground';
    board.scene.add(sea);
    const foamPts = this._outline({ ...beach, a: beach.a + 1.6, b: beach.b + 1.6 }, 200).map(([x, z]) => new THREE.Vector3(x, 0, z));
    const foam = new THREE.Mesh(ribbon(foamPts, -1.1, 1.1, -1.08, 4, true), clay(T.foam, { role: 'ground', transparent: true, opacity: 0.85 }));
    foam.userData.lab = 'ground';
    board.scene.add(foam);
    board.updaters.push((dt, t) => {
      water.bumpMap.offset.set(t * 0.004, t * 0.003);
      foam.scale.setScalar(1 + Math.sin(t * 0.8) * 0.004);
    });
    this.seaLevel = -1.15;
  }

  // ---------------------------------------------------------------- grandstands
  /**
   * The main grandstand faces the start, on the outside of the track; up to two more stand on the
   * outside of other straights, as far from it and each other as they can.
   */
  grandstandSpots(board) {
    const stands = [];
    const start = board.nodes[0];
    const out0 = board._startOutward();
    const fit = (centre, out, len, minLen) => {
      for (let L = len; L >= minLen; L -= 2) {
        const s = { pos: centre.clone().setY(0), rot: Math.atan2(out.x, out.z), len: L };
        if (this._standFits(board, s)) return s;
      }
      return null;
    };
    const main = fit(start.pos.clone().addScaledVector(start.dir, -5).addScaledVector(out0, 9.6), out0, 34, 18);
    if (main) stands.push(main);
    // candidates along the lap, outside the track
    const pts = board.trackPts;
    const cands = [];
    for (let i = 0; i < pts.length; i += 15) {
      const t = pts[(i + 3) % pts.length].clone().sub(pts[(i - 3 + pts.length) % pts.length]).setY(0).normalize();
      let out = new THREE.Vector3(-t.z, 0, t.x);
      if (insidePolygon(pts, pts[i].x + out.x * 5, pts[i].z + out.z * 5)) out.negate();
      const s = fit(pts[i].clone().addScaledVector(out, 9.4), out, 24, 16);
      if (s) cands.push(s);
    }
    for (let k = 0; k < 2; k++) {
      let best = null;
      let bestD = 38;
      for (const c of cands) {
        // keep them off the front edge, where they would block the overview
        if (c.pos.z > 20) continue;
        const d = Math.min(...stands.map((s) => s.pos.distanceTo(c.pos)));
        if (d > bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best) stands.push(best);
    }
    return stands;
  }

  _standFits(board, s) {
    const along = new THREE.Vector3(Math.cos(s.rot), 0, -Math.sin(s.rot));
    const back = new THREE.Vector3(Math.sin(s.rot), 0, Math.cos(s.rot));
    const start = board.nodes[0];
    const gantry = start.pos.clone().addScaledVector(start.dir, 3.4);
    for (let a = -s.len / 2 - 0.6; a <= s.len / 2 + 0.6; a += 1.5)
      for (const b of [-1.2, 1.5, 3.5, 6.5]) {
        const p = s.pos.clone().addScaledVector(along, a).addScaledVector(back, b);
        if (board._clearance(p.x, p.z) < TRACK_W / 2 + 3.1) return false;
        if (this._inPitBox(board, p.x, p.z, 2)) return false;
        if (Math.hypot(p.x - gantry.x, p.z - gantry.z) < TRACK_W / 2 + 2.6) return false;
      }
    return true;
  }

  _inPitBox(board, x, z, m = 0) {
    const pit = board.circuit.pit;
    const along = x * pit.dir.x + z * pit.dir.z;
    const out = x * pit.out.x + z * pit.out.z;
    return out > pit.offset - 3 - m && out < pit.offset + 10 + m && along > pit.from - 4 - m && along < pit.to + 4 + m;
  }

  grandstandStyle() {
    return this.T;
  }

  buildGrandstands(board) {
    board.grandstands = this.stands;
    for (const g of this.stands) clayGrandstand(board, g.pos, g.rot, g.len, this.T);
  }

  // ---------------------------------------------------------------- scenery
  buildScenery(board) {
    const T = this.T;
    const R = rng(this.constructor.seed || 7);
    const batch = new Batch();
    const taken = new Taken(8);
    const I = this.island;
    // keep clear: the grandstands, Anna's two spots and the gantry
    for (const g of this.stands) {
      const along = new THREE.Vector3(Math.cos(g.rot), 0, -Math.sin(g.rot));
      const back = new THREE.Vector3(Math.sin(g.rot), 0, Math.cos(g.rot));
      for (let a = -g.len / 2; a <= g.len / 2 + 0.1; a += 4) {
        const p = g.pos.clone().addScaledVector(along, a).addScaledVector(back, 3);
        taken.add(p.x, p.z, 5.5);
      }
    }
    const start = board.nodes[0];
    const out = board._startOutward();
    const spot = (a, o) => start.pos.clone().addScaledVector(start.dir, a).addScaledVector(out, o);
    for (const p of [spot(-7, -5.2), spot(5.5, 5), spot(-2, -3.2)]) taken.add(p.x, p.z, 3.2);
    // the lobby camera (in front of the grid, outside) and the start-lights camera (behind it):
    // keep their view of the cars clear
    for (let k = 0; k <= 1.31; k += 0.25) {
      const lobby = spot(-2 + 9.5 * k, -3.2 + 7 * k);
      taken.add(lobby.x, lobby.z, 3 + k * 3);
      const lights = spot(2.2 - 10 * k, 2.5 * k);
      taken.add(lights.x, lights.z, 3 + k * 2);
    }
    // and the near half of the lobby shot (it looks back across the grid into the infield)
    const cam = spot(7.5, 3.8);
    const look = spot(-2, -3.2).sub(cam).normalize();
    const right = new THREE.Vector3(-look.z, 0, look.x);
    for (let d = 3; d <= 15; d += 3)
      for (let w = -d * 0.6; w <= d * 0.9; w += 3) {
        const p = cam.clone().addScaledVector(look, d).addScaledVector(right, w);
        taken.add(p.x, p.z, 2.4);
      }
    const matFor = (m, role) => (typeof m === 'string' ? clay(m, role ? { role } : undefined) : m);
    const ctx = {
      board,
      world: this,
      scene: board.scene,
      updaters: board.updaters,
      batch,
      taken,
      island: I,
      T,
      R,
      add: (geo, mat, m, o) => batch.add(geo, matFor(mat, o?.ground ? 'ground' : null), m),
      infield: (x, z) => insidePolygon(board.trackPts, x, z),
      /** Distance from (x, z) to the nearest track or pit-lane centre line (capped at 40). */
      clearance: (x, z) => board._clearance(x, z),
      /** True when a prop of radius r fits at (x, z). */
      free: (x, z, r = 1, { track = 2.2, edge = 1.5 } = {}) =>
        I.contains(x, z, r + edge) && board._clearance(x, z) > TRACK_W / 2 + track + r && !this._inPitBox(board, x, z, r) && !taken.hits(x, z, r),
      claim: (x, z, r) => taken.add(x, z, r),
      /** The nearest free spot to (x, z) for a prop of radius r (searching outwards), claimed; or null. */
      near: (x, z, r, { track, edge, search = 14, test = null } = {}) => {
        for (let d = 0; d <= search; d += 1.5)
          for (let k = 0; k < (d ? 10 : 1); k++) {
            const a = (k / 10) * Math.PI * 2 + d;
            const px = x + Math.cos(a) * d;
            const pz = z + Math.sin(a) * d;
            if ((!test || test(px, pz)) && ctx.free(px, pz, r, { track, edge })) {
              taken.add(px, pz, r);
              return [px, pz];
            }
          }
        return null;
      },
      /** On the beach ring of a sea island (not on the grass, not in the water). */
      onBeach: (x, z, m = 0) => !!this.beach && this.beach.contains(x, z, m + 1.2) && !I.contains(x, z, -1.5) && !taken.hits(x, z, m) && board._clearance(x, z) > TRACK_W / 2 + 2 + m,
      /** Try up to `n` random spots (in the island's box, or `area` {x0, x1, z0, z1}); fn(x, z) when free. */
      scatter: (n, r, fn, { area = null, track, edge, test = null, claim = true } = {}) => {
        const A = area || { x0: I.cx - I.a, x1: I.cx + I.a, z0: I.cz - I.b, z1: I.cz + I.b };
        let placed = 0;
        for (let k = 0; k < n; k++) {
          const x = A.x0 + R() * (A.x1 - A.x0);
          const z = A.z0 + R() * (A.z1 - A.z0);
          if (test && !test(x, z)) continue;
          if (!ctx.free(x, z, r, { track, edge })) continue;
          if (claim) taken.add(x, z, r);
          fn(x, z);
          placed++;
        }
        return placed;
      },
    };
    this.populate(ctx);
    this.skyClouds(ctx);
    batch.build(board.scene, { lab: 'scenery' });
  }

  /** The map's own scenery (override). */
  populate(_ctx) {}

  /** Clouds: a few drifting above, and for floating islands a sea of clouds below. */
  skyClouds(ctx) {
    const { R } = ctx;
    const kind = this.constructor.ground;
    const drifting = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + R() * 0.4;
      const d = 150 + R() * 120;
      drifting.push(cloud(ctx, Math.cos(a) * d, 38 + R() * 40, Math.sin(a) * d * 0.8 - 60, { s: 5 + R() * 5 }));
    }
    if (kind === 'float') {
      for (let i = 0; i < 26; i++) {
        const x = (R() - 0.5) * 520;
        const z = -380 + R() * 380;
        if (Math.abs(x) < 110 && z > -110) continue;
        drifting.push(cloud(ctx, x, -42 - R() * 30, z, { s: 9 + R() * 8, flat: 0.55 }));
      }
    }
    const eye = this.board.camera.position;
    for (const c of drifting) {
      c.geometry.computeBoundingSphere();
      c.userData.size = c.scale.clone();
      c.userData.r = c.geometry.boundingSphere.radius * c.scale.x;
    }
    ctx.updaters.push((dt) => {
      for (const c of drifting) {
        c.position.x += dt * 0.8;
        if (c.position.x > 300) c.position.x -= 600;
        // one that comes near the camera shrinks out of its way
        const k = Math.min(1, Math.max(0, (c.position.distanceTo(eye) - c.userData.r - 4) / 26));
        c.scale.copy(c.userData.size).multiplyScalar(Math.max(0.001, k * k * (3 - 2 * k)));
        c.visible = k > 0;
      }
    });
  }
}

/** A point on the island's outline (superellipse with a gentle wobble). */
function islandXY(I, theta, wob = 1) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const w = wob ? 1 + 0.018 * Math.sin(3 * theta + 1) + 0.014 * Math.sin(5 * theta + 2) + 0.008 * Math.sin(11 * theta) : 1;
  return [I.cx + I.a * Math.sign(c) * Math.abs(c) ** (2 / I.n) * w, I.cz + I.b * Math.sign(s) * Math.abs(s) ** (2 / I.n) * w];
}

/** Soft (or hard-edged) blobs on a tiling canvas, for clay ground textures. */
export function blobs(g, w, h, n, color, rMin, rMax, seed, soft = 0) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = R() * w;
    const y = R() * h;
    const r = rMin + R() * (rMax - rMin);
    const sx = 0.7 + R() * 0.6;
    const rot = R() * 3;
    for (const ox of [-w, 0, w])
      for (const oy of [-h, 0, h]) {
        if (soft) {
          const grd = g.createRadialGradient(x + ox, y + oy, r * (1 - soft), x + ox, y + oy, r);
          grd.addColorStop(0, color);
          grd.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
          g.fillStyle = grd;
        } else g.fillStyle = color;
        g.beginPath();
        g.ellipse(x + ox, y + oy, r * sx, r / sx, rot, 0, Math.PI * 2);
        g.fill();
      }
  }
}
