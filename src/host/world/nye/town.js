// New Year's Eve in Uppsala, built from the town plan (plan.js): everything the looks of
// this map share. This class turns the plan into the board's pieces (track, spaces, pit lane,
// gantry, stands, trophy) and the town round them, lights it with the baked lamps (fields.js),
// and runs the evening: the clock that counts down to midnight, the year that flips, the
// fireworks and the cheering crowd.
//
// A look extends it and brings a palette, light, its own hand for the basic shapes (a Kit),
// its own drawings (pictures) and a few lines of shader for how surfaces feel.
import * as THREE from 'three';
import { LOW_FX } from '../../engine.js';
import { ribbon } from '../board.js';
import { LAYOUTS, PIT_W, TRACK_W } from '../circuit.js';
import { sceneryTime } from '../scenery/textures.js';
import { World } from '../worlds/base.js';
import { sunDirection } from '../worlds/sky.js';
import { Atlas } from './atlas.js';
import { bakeFields, detailTexture, surfaceMap, townShader, townUniforms } from './fields.js';
import { Kit, TAU, V3, star } from './kit.js';
import { KIND, Pen, stamp } from './pen.js';
import { drawPictures } from './pictures.js';
import { AREA, makePlan } from './plan.js';
import { Show } from './show.js';
import { mix, noise, rng, smooth } from './util.js';

/** The year the clock counts down to. */
export const NEW_YEAR = (() => {
  const d = new Date();
  return d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear();
})();

/** Every colour the town needs. A look changes what it likes. */
export const PALETTE = {
  year: NEW_YEAR,
  brand: '#830017',
  gold: '#eeb54c',
  // the ground and the snow on everything
  snow: '#eef2f9',
  snowWorn: '#cdd5e2',
  ice: '#cfe6f5',
  // buildings
  walls: ['#d8a24c', '#a6442f', '#e8d6b0', '#c9836a', '#8da48f', '#d9bb8c', '#8097ad', '#bb5a40'],
  roofs: ['#4b4453', '#6c3b35', '#3a4650', '#584149'],
  trim: '#f1e7d4',
  plinth: '#746e78',
  stone: '#8f8995',
  stoneLight: '#d2c9bb',
  brick: '#a9573f',
  brickDark: '#8c4433',
  copper: '#5d9b8a',
  spire: '#46605f',
  castle: '#de9c82',
  timberRed: '#9c3024',
  doors: ['#7a1f24', '#2f4a5c', '#3f5a46', '#5a3a2a'],
  shops: ['#7a1f2a', '#2f4f5f', '#3d5b47', '#5a3546', '#8a5a2a'],
  awnings: [['#9c1f2c', '#f3e8d4'], ['#2f5a6b', '#f3e8d4'], ['#3f6a4c', '#f3e8d4'], ['#c98a2f', '#f6ecd8']],
  canopy: ['#8c1524', '#f3e8d4'],
  garage: '#c98468',
  teams: ['#a5122a', '#e2782c', '#2f63c8', '#2f9a62', '#7a4bc0', '#22a39a'],
  wood: '#8d6547',
  woodLight: '#bd9062',
  woodDark: '#5b4131',
  iron: '#262730',
  boats: ['#7a2f2a', '#2f5a6b', '#c9a45a', '#3f6a4c'],
  // plants
  fir: '#2f6b53',
  firDark: '#1f4b40',
  hedge: '#2d5c47',
  bark: '#54403a',
  // lights
  lampGlow: '#ffdc94',
  bulb: '#ffe2a4',
  flame: '#ffb050',
  treeBulbs: ['#ffe6a8', '#ffe6a8', '#ffd27a'],
  baubles: ['#b3122e', '#e8b24a', '#f3e8d4'],
  // people
  coats: ['#8f2430', '#2f4f7a', '#c98a35', '#3f6a55', '#6a4468', '#c4593a', '#5a6a80', '#e2c48a'],
  scarves: ['#f3e8d4', '#d9a441', '#a5122a', '#3f7f8f'],
  trousers: '#34323e',
  skin: ['#f1cba9', '#e2ab84', '#b97c54', '#8a5a3c', '#ffe1c6'],
  wares: ['#c0392b', '#e0a63a', '#4c7f6a', '#d98a5a', '#7a5a9a', '#f0e0c0', '#3f7f9a'],
  // the drawn pictures
  room: ['#ffe9b0', '#f7b45c', '#c8702f'],
  curtain: 'rgba(255,240,208,.72)',
  curtain2: 'rgba(214,96,60,.62)',
  lampshade: '#fff4d4',
  deep: '#4a2a22',
  star: ['#fff3c8', '#ffc65a'],
  roomTree: '#2e5a3c',
  glass: ['#31456f', '#1a2543', 'rgba(150,170,215,.18)'],
  shelf: '#7a4a2c',
  bread: ['#d18a45', '#b8692e', '#e6ab66', '#9a5526'],
  goods: ['#b32a35', '#2f6f86', '#e0a63a', '#4f8a5f', '#8a5a9a', '#f1e4c8', '#c9623a'],
  flowers: ['#d8455a', '#f4e6d8', '#e89ab0', '#c0392b'],
  cakes: ['#e9a9a0', '#f1dcae', '#8a5236', '#c9d7a4'],
  clockFace: '#fff3d6',
  ink: '#2b2430',
  doorWood: '#6a3f28',
  glassArt: ['#ffd27a', '#ff9a4c', '#f3603f', '#ffe6b0', '#5f9fc0', '#ffb861'],
  louvre: '#3d3038',
  signInk: '#fff3dc',
  signBoard: '#3a2028',
  signGold: '#f4cf83',
  litWindows: ['win0', 'win1', 'win2', 'win3', 'win0', 'win4', 'win2', 'win5'],
  // the spaces: [plate, symbol]
  pads: {
    start: ['#fff6e6', '#2a2229'],
    boost: ['#2f9a5b', '#fff6e6'],
    penalty: ['#d63a34', '#fff6e6'],
    radio: ['#3a78d0', '#fff6e6'],
    hazard: ['#f2b52c', '#33241a'],
    drs: ['#1fa396', '#fff6e6'],
    quiz: ['#8558c8', '#fff6e6'],
  },
  padRing: '#e9b75a',
  padBase: '#4a4550',
  kerb: ['#96142a', '#f6ead6'],
};

export class TownWorld extends World {
  static id = 'nye';
  static Kit = Kit;
  static palette = {};
  static look = {
    sunElev: 38,
    sunAzim: 152,
    sunIntensity: 1.2,
    sunColor: '#a9c0ff',
    hemiSky: '#5b7cd0',
    hemiGround: '#39406e',
    hemiIntensity: 1.5,
    envIntensity: 0.4,
    exposure: 1,
    bloom: 0.2,
    bloomRadius: 0.6,
    bloomThreshold: 0.9,
    toneMapping: 'agx',
    fogColor: '#4a5e98',
    fogNear: 120,
    fogFar: 560,
    camOverview: 23,
    camLobby: 2.6,
    lamp: 1,
    glow: 1.5,
    wrap: 0.35,
  };
  /** Framing of the overview (board.overview): what it looks at, from how far, and how much higher it aims. */
  framing = { target: [0, -12], dist: 113, lift: 9 };

  constructor(opts) {
    super(opts);
    const P = this.constructor.palette;
    this.C = { ...PALETTE, ...P, pads: { ...PALETTE.pads, ...P.pads } };
    this.phase = 'lobby';
    this.clockTarget = 75;
    this.focusDepth = { value: 0.5 }; // where the lens is focused, in the depth buffer's terms
  }

  get circuitLayout() {
    return LAYOUTS.nye;
  }

  // ================================================================ light
  setupEnvironment(board) {
    this.board = board;
    const s = board.scene;
    s.fog = new THREE.Fog('#ffffff', 100, 600);
    const hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1);
    const sun = new THREE.DirectionalLight('#ffffff', 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(LOW_FX ? 1024 : 2048, LOW_FX ? 1024 : 2048);
    const c = sun.shadow.camera;
    c.left = c.bottom = -60;
    c.right = c.top = 60;
    c.near = 1;
    c.far = 320;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 4;
    s.add(hemi, sun, sun.target);
    board.sun = sun;
    board.hemi = hemi;
    board._sunOffset = V3(0, 1, 0);
    board._shadowSize = 60;
    this.buildSky(board);
    this.applyLook();
  }

  applyLook(look = this.look) {
    this.look = look;
    const L = look;
    const b = this.board;
    const dir = sunDirection(L.sunElev, L.sunAzim);
    b._sunOffset.copy(dir).multiplyScalar(130);
    b.sun.color.set(L.sunColor);
    b.sun.intensity = L.sunIntensity;
    b.sun.shadow.intensity = L.shadow ?? 0.9;
    b.hemi.color.set(L.hemiSky);
    b.hemi.groundColor.set(L.hemiGround);
    b.hemi.intensity = L.hemiIntensity;
    const fog = b.scene.fog;
    fog.color.set(L.fogColor);
    fog.near = L.fogNear;
    fog.far = L.fogFar;
    b.scene.background = fog.color;
    if (this.uni) {
      this.uni.uLamp.value = L.lamp;
      this.uni.uGlow.value = L.glow;
      this.uni.uWrap.value = L.wrap;
      const { cathedral: k, castleHouse: c } = this.plan;
      this.uni.uFlood.value[0].set(k.x, k.z - 8, 24, L.flood ?? 1);
      this.uni.uFlood.value[1].set(c.x, c.z, 22, (L.flood ?? 1) * 0.8);
    }
    const version = (b.scene.userData.post?.version || 0) + 1;
    b.scene.userData.post = {
      ...Object.fromEntries(['exposure', 'bloom', 'bloomRadius', 'bloomThreshold', 'saturation', 'contrast', 'vignette', 'warmth', 'envIntensity', 'toneMapping', 'dof', 'grain', 'paper', 'lift', 'gain'].filter((k) => L[k] !== undefined).map((k) => [k, L[k]])),
      version,
    };
    b.scene.userData.envScene = this.envScene();
    b.scene.userData.envVersion = version;
    for (const fn of this._lookHooks || []) fn(L, dir);
  }

  /** The sky dome (this.sky). A look can draw its own backdrop. */
  buildSky(board) {
    this.sky = nightSky(this.skyColors());
    board.scene.add(this.sky);
  }
  skyColors() {
    return {};
  }
  /** What shiny things reflect: the evening sky, dark ground, and a few soft warm lights round about. */
  envScene() {
    const s = new THREE.Scene();
    const L = this.look;
    const sky = nightSky({ ...this.skyColors(), stars: 0 });
    s.add(sky);
    const ground = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 8, 0, TAU, Math.PI / 2 + 0.02, Math.PI / 2), new THREE.MeshBasicMaterial({ color: L.envGround || L.hemiGround, side: THREE.BackSide }));
    s.add(ground);
    const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(L.envLamp || '#ffc27a').multiplyScalar(L.envLampPower ?? 7), side: THREE.DoubleSide });
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + 0.35;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(5, 9), warm);
      p.position.set(Math.cos(a) * 46, 11 + (k % 3) * 5, Math.sin(a) * 46);
      p.lookAt(0, 0, 0);
      s.add(p);
    }
    return s;
  }

  // ================================================================ materials
  /** Colours of the baked town light (fields.js), and its strength. */
  lightOptions() {
    return {};
  }
  /** This look's own drawings, by picture name (pictures.js). */
  pictures() {
    return {};
  }
  /** Shader snippets for the town's surfaces; see townShader. */
  hooks() {
    return {};
  }
  groundHooks() {
    return {};
  }
  trackHooks() {
    return {};
  }
  waterHooks() {
    return {};
  }
  iceHooks() {
    return {};
  }
  /** Materials of the big surfaces. */
  surface(kind, hooks, params = {}, options = {}) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.92, ...params });
    m.defines = { ...m.defines, USE_UV: '' };
    m.userData.kind = kind;
    return townShader(m, { ...this.uni, ...options.uniforms }, hooks, { aux: false, key: `${this.constructor.lookId}|${kind}` });
  }

  /** Draw something as its own mesh round its own origin, so that it can move or fade by itself. */
  part(x, y, z, ry, draw, { parent = this.board.scene, local = false, shadow = true } = {}) {
    const pen = this.pen;
    const name = `part${(this._parts = (this._parts || 0) + 1)}`;
    pen.chunk(name);
    if (local) draw(pen);
    else pen.with(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z).invert(), () => draw(pen));
    const mesh = new THREE.Mesh(pen.geometry(name), this.material);
    pen.chunks.delete(name);
    pen.chunk('main');
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /** Work goes into the chunk of its part of town, so that what's out of view isn't drawn. */
  region(x, z) {
    this.pen.chunk(`r${Math.floor((x + 160) / 64)}_${Math.floor((z + 170) / 58)}`);
  }

  // ================================================================ ground
  buildGround(board) {
    const C = this.C;
    this.plan = makePlan(board.circuit);
    this.editPlan(this.plan);
    this.fields = bakeFields(this.plan, this.lightOptions());
    this.uni = townUniforms(this.fields, detailTexture(), this.look);
    this.atlas = new Atlas(2048);
    drawPictures(this.atlas, C, this.pictures());
    this.pen = new Pen();
    this.pen.white = this.atlas.white;
    this.kit = new this.constructor.Kit({ pen: this.pen, atlas: this.atlas, plan: this.plan, colors: C });
    this.material = this.townMaterial();
    this.uni.uSurf = { value: surfaceMap(this.plan) };
    board.lawnBounds = { x0: -110, x1: 110, z0: -58, z1: 60 };
    this.applyLook();
    this.buildTerrain(board);
    this.buildRiver(board);
  }
  /** A look may move or leave out things before they are built. */
  editPlan() {}
  townMaterial() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.atlas.texture(), roughness: 0.9 });
    return townShader(m, this.uni, this.hooks(), { key: this.constructor.lookId });
  }

  /** The ground's grid: x of its columns, and the distance of its rows from the river, north and south. */
  terrainGrid() {
    return {
      cols: [-430, -340, -270, -215, -180, -156, ...range(AREA.x0, AREA.x1, 1.7), 156, 180, 215, 270, 340, 430],
      north: [0, 0.9, ...range(2, 88, 1.8), 94, 102, 112, 126, 144, 170, 205, 250, 310, 380],
      south: [0, 0.9, ...range(2, 124, 1.7), 134, 150, 175],
      river: [-430, 430],
    };
  }
  buildTerrain(board) {
    const plan = this.plan;
    const half = plan.river.w / 2 + 0.6;
    const { cols, north, south } = this.terrainGrid();
    const zAt = (x, d, s) => {
      const k = smooth(0, 26, d);
      return plan.river.z(x) * (1 - k) + -63.5 * k + s * (half + d);
    };
    const mat = this.surface('ground', this.groundHooks(), { color: '#ffffff' });
    for (const [rows, s] of [[north, -1], [south, 1]]) {
      const g = gridGeometry(cols, rows, (x, d) => {
        const z = zAt(x, d, s);
        return [x, plan.Y(x, z) * smooth(0, 1.5, d), z];
      }, s > 0);
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.castShadow = s < 0;
      m.userData.lab = 'ground';
      board.scene.add(m);
    }
    this.ground = mat;
  }

  buildRiver(board) {
    const plan = this.plan;
    const path = range(...this.terrainGrid().river, 5).map((x) => V3(x, 0, plan.river.z(x)));
    const g = ribbon(path, -plan.river.w / 2 - 0.1, plan.river.w / 2 + 0.1, plan.river.water, 1, false);
    const m = new THREE.Mesh(g, (this.waterMaterial = this.surface('water', this.waterHooks(), { color: this.C.water || '#16305c', roughness: 0.16 })));
    m.receiveShadow = true;
    board.scene.add(m);
  }

  // ================================================================ the circuit
  buildTrack(board) {
    const { pen, C, kit } = this;
    const pts = board.trackPts;
    const hw = TRACK_W / 2;
    this.trackMaterial = this.surface('track', this.roadHooks(false), { color: C.track || '#3a3b47', roughness: 0.6 });
    const road = new THREE.Mesh(roadGeometry(pts, hw + 0.35, 0.02, true, board.circuit.pitCurve.getSpacedPoints(160)), this.trackMaterial);
    road.receiveShadow = true;
    board.scene.add(road);
    board.cornerRuns = corners(pts);
    // kerbs on the corners only: short blocks, striped, tapering off at both ends
    pen.chunk('kerbs');
    const pitPts = this.plan.pitPts;
    const nearPit = (p) => pitPts.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (PIT_W / 2 + 0.9) ** 2);
    for (const run of board.cornerRuns) {
      if (run.length < 14) continue;
      for (const side of [-1, 1]) kit.kerb(run, side, hw, nearPit);
    }
    // the chequered line just ahead of the start space
    const n = board.nodes[0];
    const c = n.pos.clone().addScaledVector(n.dir, 1.8);
    const across = V3(-n.dir.z, 0, n.dir.x).multiplyScalar(hw);
    const along = n.dir.clone().multiplyScalar(0.5);
    const at = (a, b) => [c.x + across.x * a + along.x * b, 0.034, c.z + across.z * a + along.z * b];
    pen.ink('#ffffff').quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), this.atlas.get('chequer'));
  }

  /**
   * The road's shader with a clean mouth where the pit lane joins: the lane stops at the track's
   * edge line, and the edge line (which a look multiplies by lineOpen) stops between the lane's own.
   */
  roadHooks(pit) {
    const h = this.trackHooks({ pit });
    return {
      ...h,
      vertexDecl: `attribute float aGap; varying float vGap; ${h.vertexDecl || ''}`,
      vertex: `vGap = aGap; ${h.vertex || ''}`,
      decl: `varying float vGap; float lineOpen; ${h.decl || ''}`,
      albedo: `${pit ? `if (vGap < ${(TRACK_W / 2 - 0.16).toFixed(2)}) discard; lineOpen = 1.0;` : `lineOpen = smoothstep(${(PIT_W / 2 - 0.42).toFixed(2)}, ${(PIT_W / 2 - 0.32).toFixed(2)}, vGap);`}
        ${h.albedo || ''}`,
    };
  }

  buildSpaces(board) {
    this.pen.chunk('spaces');
    for (const n of board.nodes) n.surfaceY = this.kit.space(n);
    this.flush(board, 'space', ['spaces']);
  }

  buildPitLane(board) {
    const c = board.circuit;
    const lane = new THREE.Mesh(roadGeometry(c.pitCurve.getSpacedPoints(160), PIT_W / 2, 0.026, false, [...board.trackPts, board.trackPts[0]]), this.surface('pitlane', this.roadHooks(true), { color: this.C.pitLane || this.C.track || '#4a4b58', roughness: 0.6 }));
    lane.receiveShadow = true;
    board.scene.add(lane);
    const pit = c.pit;
    const off = (d) => pit.mid.clone().addScaledVector(pit.out, d);
    const len = pit.length - 24;
    const g = off(PIT_W / 2 + 1.15);
    const garages = this.part(g.x, 0, g.z, pit.yaw, () => this.kit.garages({ x: g.x, z: g.z, ry: pit.yaw, len }));
    board._occluder(garages);
    const w = off(-PIT_W / 2 - 0.62);
    this.pen.chunk('kerbs');
    this.kit.pitWall({ x: w.x, z: w.z, ry: pit.yaw, len });
  }

  buildTrackside(board) {
    const hw = TRACK_W / 2;
    const start = board.nodes[0];
    const at = start.pos.clone().addScaledVector(start.dir, 3.4);
    const gantry = this.part(at.x, 0, at.z, Math.atan2(start.dir.x, start.dir.z), () => this.kit.gantry(hw), { local: true });
    board.startLights = [];
    board.startLightLevel = this.look.startLights ?? 1;
    for (let i = 0; i < 5; i++) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.19, 22), new THREE.MeshStandardMaterial({ color: '#2c0c10', emissive: '#ff0a06', emissiveIntensity: 0, roughness: 0.5 }));
      lamp.position.set((i - 2) * 0.72, 4.14, -0.44);
      lamp.rotation.y = Math.PI;
      gantry.add(lamp);
      board.startLights.push(lamp);
    }
    board._occluder(gantry, { tag: 'gantry', auto: false });
  }

  buildGrandstands(board) {
    board.grandstands = this.plan.stands.map((g) => ({ pos: V3(g.x, 0, g.z), rot: g.rot, len: g.len }));
    for (const g of this.plan.stands) board._occluder(this.part(g.x, 0, g.z, g.rot, () => this.kit.stand(g)));
  }

  // ================================================================ the town
  buildScenery(board) {
    const { plan, kit, pen } = this;
    const each = (list, fn) => {
      for (const o of list) {
        this.region(o.x, o.z);
        fn(o);
      }
    };
    each(plan.houses, (h) => kit.house(h));
    this.region(plan.cathedral.x, plan.cathedral.z);
    kit.cathedral(plan.cathedral);
    kit.stairs(plan.stairs);
    this.region(plan.castleHouse.x, plan.castleHouse.z);
    kit.castle(plan.castleHouse);
    kit.bellTower(plan.bell);
    pen.chunk('river');
    kit.quays();
    for (const b of plan.bridges) kit.bridge(b);
    for (const b of plan.boats) kit.boat(b);
    pen.chunk('banks');
    for (const b of plan.banks) kit.bank(b);
    each(plan.hedges.map((l) => ({ x: l[0].x, z: l[0].z, l })), (o) => kit.hedge(o.l));
    each(plan.lamps, (l) => kit.lampPost(l.x, l.y, l.z, l.h));
    each(plan.benches, (o) => kit.bench(o));
    each(plan.candles, (o) => kit.candle(o));
    each(plan.fires, (o) => kit.fire(o));
    each(plan.bikes, (o) => kit.bikes(o));
    each(plan.stalls, (o) => kit.stall(o));
    each(plan.snowmen, (o) => kit.snowman(o));
    each(plan.sleds, (o) => kit.sled(o));
    const sparklers = [];
    each(plan.people, (o) => {
      const tip = kit.person(o);
      if (tip) sparklers.push(tip);
    });
    this.region(plan.tree.x, plan.tree.z);
    kit.bigTree(plan.tree);
    each(plan.strings.map((s) => ({ ...s, x: s.a.x, z: s.a.z })), (s) => kit.string(s));
    this.region(plan.rink.x, plan.rink.z);
    kit.rinkBoards(plan.rink);
    this.buildRink(board);
    this.region(plan.clock.x, plan.clock.z);
    this.buildClock(board, kit.clockTower(plan.clock));
    this.region(plan.sign.x, plan.sign.z);
    this.buildYear(board);
    this.extras(board);
    this.flush(board, 'scenery');
    this.buildTrees(board);
    this.buildHorizon(board);
    if (this.look.flakes) this.snowfall(board, this.look.flakes);
    this.show = this.fireworks(board, sparklers);
    this.run(board);
    this.pen = this.kit.p = null; // done drawing: let the big buffers go
  }
  /** Anything a look adds to the town. */
  extras() {}

  /** Turn what has been drawn so far into meshes. */
  flush(board, lab, names = null) {
    const pen = this.pen;
    const all = pen.chunks;
    if (names) pen.chunks = new Map(names.map((n) => [n, all.get(n)]));
    for (const m of pen.build(() => this.material)) {
      m.userData.lab = lab;
      m.castShadow = !['spaces', 'kerbs'].includes(m.name);
      board.scene.add(m);
    }
    pen.chunks = all;
    if (names) for (const n of names) all.delete(n);
    pen.chunk('main');
  }

  buildRink(board) {
    const r = this.plan.rink;
    const g = new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2);
    g.scale(r.rx, 1, r.rz);
    const m = new THREE.Mesh(g, this.surface('ice', this.iceHooks(), { color: this.C.rink || '#bcd9ef', roughness: 0.14 }));
    m.position.set(r.x, 0.05, r.z);
    m.receiveShadow = true;
    board.scene.add(m);
    // the skaters go round and round
    const n = 9;
    const R = [];
    for (let k = 0; k < n; k++) {
      const o = { x: 0, y: 0, z: 0, ry: 0, s: 0.95, hue: k * 13 + 5, k: k % 3, wave: k % 4 === 0 };
      const mesh = new THREE.Mesh(stamp(this.atlas.white, (p) => this.kit.on(p, () => this.kit.person(o))), this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      board.scene.add(mesh);
      R.push({ mesh, a: (k / n) * TAU, v: 0.16 + (k % 4) * 0.035, d: 0.52 + (k % 3) * 0.17 });
    }
    board.updaters.push((dt, t) => {
      for (const [k, q] of R.entries()) {
        q.a -= q.v * dt;
        const c = Math.cos(q.a);
        const s = Math.sin(q.a);
        q.mesh.position.set(r.x + c * r.rx * q.d, 0.05, r.z + s * r.rz * q.d);
        q.mesh.rotation.set(0, Math.atan2(s * r.rx, -c * r.rz) + Math.sin(t * 2.4 + k) * 0.16, Math.sin(t * 2.4 + k) * 0.09, 'YXZ');
      }
    });
  }

  buildClock(board, faces) {
    const hand = (len, w, z) => {
      const m = new THREE.InstancedMesh(this.kit.clockHand(len, w), this.material, faces.length);
      m.frustumCulled = false;
      board.scene.add(m);
      return { m, z };
    };
    const hour = hand(0.5, 0.12, 0.0);
    const minute = hand(0.78, 0.08, 0.05);
    const turn = new THREE.Matrix4();
    const at = new THREE.Matrix4();
    // the pendulum behind the glass, front and back
    const pend = new THREE.InstancedMesh(this.kit.pendulum(), this.material, 2);
    pend.frustumCulled = false;
    board.scene.add(pend);
    const at0 = this.plan.clock;
    board.updaters.push((dt, t) => {
      for (const s of [0, 1]) {
        const a = Math.sin(t * 2.6) * 0.1;
        const m = new THREE.Matrix4().makeRotationY(s * Math.PI).setPosition(at0.x, 5.9, at0.z).multiply(new THREE.Matrix4().makeRotationZ(a).setPosition(0, 0, 1.0));
        pend.setMatrixAt(s, m);
      }
      pend.instanceMatrix.needsUpdate = true;
    });
    let shown = 75; // minutes before midnight
    let drawn = null;
    this.clock = {
      set(target, dt) {
        if (Math.abs(target - shown) > 0.01) shown += Math.sign(target - shown) * Math.min(Math.abs(target - shown), dt * 9);
        if (shown !== drawn) {
          drawn = shown;
          const mins = 24 * 60 - shown;
          for (const [{ m, z }, a] of [[hour, (((mins / 60) % 12) / 12) * TAU], [minute, ((mins % 60) / 60) * TAU]]) {
            turn.makeRotationZ(-a).setPosition(0, 0, z);
            faces.forEach((f, i) => m.setMatrixAt(i, at.multiplyMatrices(f, turn)));
            m.instanceMatrix.needsUpdate = true;
          }
        }
        return shown;
      },
    };
  }

  /** The year in lights at the front of the park. At midnight it becomes the new one. */
  buildYear(board) {
    const s = this.plan.sign;
    this.kit.yearStand(s);
    this.years = [NEW_YEAR - 1, NEW_YEAR].map((y, i) => {
      const m = this.part(s.x, 0, s.z, 0, () => this.kit.yearDigits(String(y)), { local: true });
      m.visible = i === 0;
      return m;
    });
    this.region(s.x, s.z);
    return board;
  }

  /** Trees are stamped: a few drawn once, planted many times. */
  buildTrees(board) {
    const { plan, kit } = this;
    const plant = (list, geo, cast = true) => {
      if (!list.length) return null;
      const m = new THREE.InstancedMesh(geo, this.material, list.length);
      const o = new THREE.Object3D();
      list.forEach((t, i) => {
        o.position.set(t.x, t.y, t.z);
        o.rotation.y = t.ry;
        o.scale.setScalar(t.s);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.castShadow = cast;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      m.userData.lab = 'scenery';
      board.scene.add(m);
      return m;
    };
    for (let k = 0; k < 4; k++) {
      plant(plan.firs.filter((t) => !t.far && t.k === k), kit.fir(k));
      const far = plan.firs.filter((t) => t.far && t.k === k);
      for (const s of [-1, 1]) plant(far.filter((t) => Math.sign(t.x || 1) === s), kit.fir(k + 4, 1), false);
      for (const fairy of [false, true]) plant(plan.trees.filter((t) => t.k === k && !!t.fairy === fairy), kit.tree(k, fairy));
    }
  }

  /** Slow snow in the air round whatever the camera looks at: { n, size, color, speed }. */
  snowfall(board, { n = 900, size = 0.09, color = '#ffffff', speed = 1, opacity = 0.9 } = {}) {
    if (LOW_FX) n = Math.round(n * 0.4);
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) pos[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const at = new THREE.Vector3();
    const uniforms = { uTime: sceneryTime, uAt: { value: at }, uSize: { value: size }, uColor: { value: new THREE.Color(color) }, uSpeed: { value: speed }, uOpacity: { value: opacity } };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime, uSize, uSpeed;
        uniform vec3 uAt;
        varying float vA;
        void main() {
          vec3 box = vec3(56.0, 26.0, 56.0);
          vec3 p = position * box;
          float k = fract(position.x * 71.7 + position.z * 33.1);
          p.y -= uTime * (0.9 + k * 0.8) * uSpeed;
          p.x += sin(uTime * (0.3 + k * 0.4) + k * 40.0) * 0.9 + uTime * 0.25;
          p.z += cos(uTime * (0.25 + k * 0.3) + k * 70.0) * 0.8;
          // wrap round the camera
          p = uAt + mod(p - uAt + box * 0.5, box) - box * 0.5;
          vec4 v = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * v;
          float s = uSize * (0.55 + 0.9 * fract(k * 7.3));
          float px = s * projectionMatrix[1][1] * 540.0 / max(0.5, -v.z);
          gl_PointSize = clamp(px, 1.2, 26.0);
          vA = smoothstep(0.6, 3.0, -v.z) * (1.0 - smoothstep(26.0, 44.0, length(p - uAt))) * clamp(px / 1.6, 0.25, 1.0) * smoothstep(0.0, 0.6, p.y);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(uColor, smoothstep(1.0, 0.55, d) * vA * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Points(g, mat);
    m.frustumCulled = false;
    m.renderOrder = 6;
    m.userData.lab = 'sky';
    m.onBeforeRender = (r, sc, cam) => {
      cam.getWorldDirection(at).multiplyScalar(17).add(cam.position);
    };
    board.scene.add(m);
    return m;
  }

  /** What lies beyond the town. */
  buildHorizon() {}

  // ================================================================ the evening
  fireworks(board, sparklers) {
    const show = new Show(board.scene, { sites: this.plan.fireworks, camera: board.camera, ...this.showStyle() });
    sparklers.slice(0, 40).forEach((s) => show.addSparkler(s.x, s.y, s.z));
    return show;
  }
  showStyle() {
    return {};
  }
  run(board) {
    let before = 75;
    let cheered = false;
    if (this.look.dof)
      board.updaters.push(() => {
        const { near, far, position } = board.camera;
        const z = Math.max(1, position.distanceTo(board._camLook));
        board.scene.userData.focus = z;
        this.focusDepth.value = ((z - near) * far) / ((far - near) * z);
      });
    board.updaters.push((dt) => {
      this.uni.uTime.value = sceneryTime.value;
      const cheering = !!board.cheering;
      this.uni.uCheer.value += ((cheering ? 1 : 0) - this.uni.uCheer.value) * Math.min(1, dt * 6);
      const shown = (this.clockShown = this.clock.set(this.clockTarget, dt));
      if (before > 0.01 && shown <= 0.01) this.show.cheer(12); // midnight!
      if (shown <= 0.01 !== this.years[1].visible) {
        this.years[1].visible = shown <= 0.01;
        this.years[0].visible = !this.years[1].visible;
      }
      before = shown;
      if (cheering && !cheered) this.show.cheer(4);
      cheered = cheering;
      this.show.setMode(this.phase === 'finale' && shown <= 0.01 ? 'finale' : this.phase === 'lobby' ? 'party' : 'calm');
      this.show.update(dt);
    });
  }
  /** The game moves on: the clock counts down to midnight, reached on the final round. */
  onRound(round, rounds) {
    if (round <= 0) this.clockTarget = 75;
    else if (round > rounds) this.clockTarget = -4;
    else this.clockTarget = rounds <= 1 ? 0 : 60 * (1 - (round - 1) / (rounds - 1));
    this.phase = round <= 0 ? 'lobby' : round >= rounds ? 'finale' : 'race';
  }

  // ================================================================ the trophy
  buildTrophy(board) {
    const white = this.atlas.white;
    const make = (draw) => {
      const m = new THREE.Mesh(stamp(white, (p) => this.kit.on(p, () => draw(p))), this.material);
      m.castShadow = true;
      return m;
    };
    const cup = make(() => this.kit.trophyCup());
    const top = make((p) => {
      p.ink(this.C.gold, { gloss: 1, kind: KIND.metal, glow: 0.35 });
      star(p, 1.0, 0.44, 0.26);
    });
    const ring = make((p) => {
      p.ink(this.C.gold, { gloss: 1, kind: KIND.metal, glow: 0.25 });
      p.tube(Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * TAU) * 1.78, 0, Math.sin((i / 40) * TAU) * 1.78]), 0.1, 8, { closed: true });
    });
    const holder = new THREE.Group();
    holder.add(cup, top, ring);
    ring.position.y = 0.16;
    holder.visible = false;
    board.scene.add(holder);
    board.trophy = holder;
    board.updaters.push((dt, t) => {
      cup.rotation.y += dt * 1.4;
      cup.position.y = 1.5 + Math.sin(t * 2.5) * 0.14;
      top.rotation.y = t * 1.2;
      top.position.y = 5 + Math.sin(t * 2.5 + 1) * 0.24;
      ring.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
    });
  }

  // ================================================================ cars, Anna and the dice
  /**
   * Bring a car, Anna or the dice into the town's light: the same paint, now lit by the lamps it
   * drives under, with a soft shadow on the ground below. Undone by unclay() (clay/kit.js), which
   * looks for userData.preClay and userData.clayExtra.
   */
  styleObject(obj, { anna = false } = {}) {
    const made = new Map();
    obj.traverse((o) => {
      if (!o.isMesh || o.isSprite || Array.isArray(o.material) || o.userData.preClay) return;
      const m = o.material;
      if (m.isMeshBasicMaterial || m.isShaderMaterial) {
        if (m.side === THREE.BackSide && !this.keepsInk) {
          o.userData.preClay = { visible: o.visible };
          o.visible = false;
        }
        return;
      }
      if (!made.has(m)) made.set(m, this.carMaterial(m, { anna }));
      o.userData.preClay = { material: m };
      o.material = made.get(m);
    });
    if (anna) this.partyHat(obj);
    else if (obj.userData.body) obj.add(blob());
    if (this.look.dof)
      obj.traverse((o) => {
        if (!o.isSprite || o.userData.preClay) return;
        o.userData.preClay = { material: o.material };
        o.material = this.inFocus(o.material);
      });
    return obj;
  }
  /** A name tag's material that writes the lens's own distance, so that the tag is always sharp. */
  inFocus(tag) {
    const m = tag.clone();
    Object.assign(m, { depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, alphaTest: 0.35 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uFocusDepth = this.focusDepth;
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uFocusDepth;\nvoid main() {').replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragDepth = uFocusDepth;');
    };
    return m;
  }
  carMaterial(m) {
    const c = m.clone();
    return townShader(c, this.uni, {}, { aux: false, key: 'car' });
  }
  partyHat(anna) {
    const head = anna.userData.head;
    if (!head) return;
    const C = this.C;
    const hat = new THREE.Mesh(
      stamp(this.atlas.white, (p) => {
        for (let k = 0; k < 6; k++) {
          const y0 = k * 0.15;
          p.ink(k % 2 ? C.gold : C.brand, { gloss: 0.4 });
          p.lathe([[0.34 * (1 - y0 / 0.9), y0], [0.34 * (1 - (y0 + 0.15) / 0.9) + 0.001, y0 + 0.15]], 20);
        }
        p.ink(C.snow);
        p.at(0, 0.94, 0, 0, (q) => q.ball(0.12, 12));
      }),
      this.material,
    );
    hat.castShadow = true;
    hat.position.set(0.18, 1.26, 0);
    hat.rotation.z = -0.22;
    hat.userData.clayExtra = true;
    head.add(hat);
  }
}

// ==================================================================== helpers
/**
 * A flat road along pts, `half` metres to either side: uv = (0..1 across, metres along). aGap is
 * the distance to the middle of the other road (a polyline), for the place where the two meet.
 */
function roadGeometry(pts, half, y, closed, other) {
  const across = 8;
  const n = pts.length;
  const rows = closed ? n + 1 : n;
  const pos = [];
  const uv = [];
  const gap = [];
  const idx = [];
  const toOther = (x, z) => {
    let best = 81;
    for (let i = 1; i < other.length; i++) {
      const [a, b] = [other[i - 1], other[i]];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2);
    }
    return Math.sqrt(best);
  };
  let dist = 0;
  for (let i = 0; i < rows; i++) {
    const p = pts[i % n];
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const sx = -(b.z - a.z) / l; // right of travel
    const sz = (b.x - a.x) / l;
    if (i > 0) dist += p.distanceTo(pts[i - 1]);
    for (let k = 0; k <= across; k++) {
      const o = (k / across) * 2 - 1;
      const x = p.x + sx * o * half;
      const z = p.z + sz * o * half;
      pos.push(x, y, z);
      uv.push(k / across, dist);
      gap.push(toOther(x, z));
      if (i && k) {
        const c = i * (across + 1) + k;
        const d = c - across - 1;
        idx.push(d - 1, d, c - 1, d, c, c - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aGap', new THREE.Float32BufferAttribute(gap, 1));
  g.setIndex(idx);
  return g;
}

export function range(a, b, step) {
  const n = Math.max(1, Math.round((b - a) / step));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
}

/** A grid of cols × rows points at(col, row) → [x, y, z], with smooth normals. */
export function gridGeometry(cols, rows, at, flip = false) {
  const nx = cols.length;
  const nz = rows.length;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pos.set(at(cols[i], rows[j]), (j * nx + i) * 3);
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = a + nx;
      idx.set(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d], k);
      k += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nx * nz * 2), 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

/** Stretches of the track that bend. */
export function corners(pts) {
  const n = pts.length;
  const bend = pts.map((p, i) => p.clone().sub(pts[(i - 3 + n) % n]).normalize().angleTo(pts[(i + 3) % n].clone().sub(p).normalize()));
  const start = bend.findIndex((b) => b <= 0.05);
  const runs = [];
  let run = null;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (bend[i] > 0.05) (run ||= []).push(pts[i]);
    else if (run) {
      runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);
  return runs;
}

let blobGeo = null;
let blobMat = null;
/** A soft shadow that lies under a car. */
export function blob() {
  if (!blobMat) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    r.addColorStop(0, 'rgba(0,0,0,.95)');
    r.addColorStop(0.5, 'rgba(0,0,0,.6)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    blobMat = new THREE.MeshBasicMaterial({ color: '#0a0c18', alphaMap: null, map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    blobGeo = new THREE.PlaneGeometry(2.9, 5).rotateX(-Math.PI / 2);
  }
  const m = new THREE.Mesh(blobGeo, blobMat);
  m.position.y = 0.03;
  m.renderOrder = 1;
  m.userData.clayExtra = true;
  return m;
}

/**
 * A night sky dome: colours from the horizon up, a glow over the town, stars of different
 * sizes, a moon. Every option has a default.
 */
export function nightSky({ stops = [[0, '#c98f8a'], [0.05, '#7f7aa8'], [0.16, '#3f5796'], [0.42, '#1c2f63'], [1, '#0b1532']], glow = '#ffb27a', glowPower = 0.35, stars = 1, moon = 1, moonAt = [-0.52, 0.34, -0.78] } = {}) {
  const uniforms = {
    uStop: { value: stops.map((s) => s[0]) },
    uCol: { value: stops.map((s) => new THREE.Color(s[1])) },
    uGlow: { value: new THREE.Color(glow).multiplyScalar(glowPower) },
    uStars: { value: stars },
    uMoon: { value: moon },
    uMoonAt: { value: V3(...moonAt).normalize() },
    uTime: sceneryTime,
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uStop[${stops.length}];
      uniform vec3 uCol[${stops.length}];
      uniform vec3 uGlow, uMoonAt;
      uniform float uStars, uMoon, uTime;
      varying vec3 vDir;
      float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float starField(vec3 d, float n, float keep) {
        vec2 uv = vec2(atan(d.x, -d.z) * 0.9, asin(clamp(d.y, -1.0, 1.0)) * 1.25) * n;
        vec2 c = floor(uv);
        float r = h12(c);
        if (r > keep) return 0.0;
        vec2 o = vec2(h12(c + 7.1), h12(c + 13.7)) * 0.7 + 0.15;
        float s = 0.05 + 0.11 * h12(c + 3.3);
        float tw = 0.75 + 0.25 * sin(uTime * (1.0 + r * 30.0) + r * 90.0);
        return smoothstep(s, s * 0.25, length(fract(uv) - o)) * tw * (0.35 + 0.65 * h12(c + 5.5));
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = uCol[0];
        for (int i = 1; i < ${stops.length}; i++) col = mix(col, uCol[i], smoothstep(uStop[i - 1], uStop[i], h));
        // the glow of the town on the haze, strongest straight ahead (north)
        col += uGlow * exp(-h * 13.0) * (0.45 + 0.55 * smoothstep(-0.2, 1.0, -d.z));
        float m = dot(d, uMoonAt);
        float disc = smoothstep(0.99955, 0.99968, m) * uMoon;
        float st = starField(d, 34.0, 0.16) * 0.9 + starField(d, 62.0, 0.12) * 0.6;
        col += vec3(0.86, 0.92, 1.0) * st * uStars * smoothstep(0.05, 0.28, h) * (1.0 - smoothstep(0.985, 0.999, m) * uMoon);
        col += vec3(0.62, 0.74, 1.0) * (pow(max(m, 0.0), 900.0) * 0.5 + pow(max(m, 0.0), 60.0) * 0.1) * uMoon;
        col = mix(col, vec3(1.0, 0.98, 0.92) * 1.6, disc);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  dome.userData.lab = 'sky';
  dome.userData.uniforms = uniforms;
  return dome;
}

/**
 * Where the trees of a far wood stand along a ridge: in clumps with clearings between them,
 * tall ones among short, and none where the ridge dips into the ground in front of it.
 * land(x), floor(x): heights of the ridge and of that ground. step: how close they stand (of
 * their own height); open: how much is clearing. Returns [x, foot, top, half its width] of each.
 */
export function woods({ land, floor = null, x0 = -640, x1 = 640, size = [3, 8], step = 0.3, open = 0.3, wide = 0.26, seed = 1 }) {
  const R = rng(seed * 977 + 13);
  const out = [];
  for (let x = x0; x < x1; ) {
    const s = mix(size[0], size[1], R() ** 1.8);
    const y = land(x);
    const grow = smooth(open, open + 0.18, noise(x * 0.012 + seed * 3.7, seed + 21)) * (floor ? smooth(0.6, 5, y - floor(x)) : 1);
    const h = s * (0.4 + 0.6 * grow) * (0.7 + 0.5 * noise(x * 0.045, seed + 5));
    const w = h * wide * (0.85 + 0.3 * R());
    if (grow > 0.12) out.push([x, Math.min(land(x - w), y, land(x + w)) - 0.4, y + h, w]);
    x += s * step * (0.55 + 0.9 * R());
  }
  return out;
}

/**
 * A far ridge: a flat shape standing at z, its colour running from `top` to `foot`, with a
 * wood along it (trees: options for `woods`).
 */
export function ridge({ z, y0 = -6, y1, dy = 8, width = 1500, top, foot = top, seed = 1, n = 420, floor = null, trees = null, land = (x) => y1 + dy * (noise(x * 0.006 + seed * 9, seed) - 0.5) * 2 + dy * 0.5 * (noise(x * 0.019 + seed * 5, seed + 4) - 0.5), toneMapped = true }) {
  const pos = [];
  const col = [];
  const idx = [];
  const a = new THREE.Color(top);
  const b = new THREE.Color(foot);
  for (let i = 0; i <= n; i++) {
    const x = (i / n - 0.5) * width;
    pos.push(x, y0, z, x, land(x), z);
    col.push(b.r, b.g, b.b, a.r, a.g, a.b);
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  // spruces: two tiers each
  for (const [x, f, t, w] of trees ? woods({ land, floor, seed, ...trees }) : [])
    for (const [y, h, half] of [[f, 0.66, 1], [mix(f, t, 0.36), 1, 0.7]]) {
      const k = pos.length / 3;
      pos.push(x - w * half, y, z, x + w * half, y, z, x, mix(f, t, h), z);
      for (let q = 0; q < 3; q++) col.push(a.r, a.g, a.b);
      idx.push(k, k + 1, k + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped }));
  m.userData.lab = 'sky';
  return m;
}
