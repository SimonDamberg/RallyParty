// Base class for the worlds around the circuit. The board (board.js) owns the
// game pieces: the track, spaces, pit lane, start gantry and trophy. A world
// owns everything else: sky, light, ground, grandstands and scenery.
//
// Every world has a `look`: numbers for the light, sky, fog and colour grade.
// The world lab (tools/worldlab) tunes these by hill-climbing on rendered
// screenshots, and writes the best values back into the world's file.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOW_FX } from '../../engine.js';
import { palette } from '../../../shared/palette.js';
import { bannerTexture } from '../textures.js';
import { lawnMaterial } from './flora.js';
import { makeSky, sunDirection, envScene } from './sky.js';
import { sceneryTime } from '../scenery/textures.js';

export const BASE_LOOK = {
  sunElev: 40, // degrees above the horizon
  sunAzim: 30, // degrees: 0 = east, 90 = north (behind the circuit from the overview camera)
  sunIntensity: 2.6,
  sunColor: '#fff1dc',
  hemiSky: '#cfe6ff',
  hemiGround: '#4b5a33',
  hemiIntensity: 0.9,
  envIntensity: 0.55,
  exposure: 0.92,
  bloom: 0.22,
  bloomRadius: 0.45,
  bloomThreshold: 0.97,
  fogNear: 170,
  fogFar: 640,
  skyTop: '#3f7fd1',
  skyHorizon: '#ffd7b0',
  skyBottom: '#e9c9a5',
  fogColor: null, // null: same as the horizon
  haze: 0.18,
  clouds: 0.35,
  cloudScale: 1,
  cloudColor: '#ffffff',
  cloudShade: '#9aa6bd',
  stars: 0,
  moon: 0,
  saturation: 1,
  contrast: 1,
  vignette: 0,
  warmth: 0,
  // framing of the establishing shots (board.overview / gridView / lightsView)
  camOverview: 32, // overview pitch in degrees
  camLobby: 0, // metres to raise the lobby and start-lights camera's aim (tilts it up)
};

/** Numeric look keys the world lab may change, with their ranges. */
export const LOOK_RANGES = {
  sunElev: [12, 70],
  sunAzim: [-60, 160],
  sunIntensity: [0.8, 4.5],
  hemiIntensity: [0.2, 1.8],
  envIntensity: [0.1, 1.2],
  exposure: [0.6, 1.4],
  bloom: [0, 0.6],
  bloomThreshold: [0.7, 1.2],
  fogNear: [60, 400],
  fogFar: [300, 1400],
  haze: [0, 0.6],
  clouds: [0, 0.8],
  saturation: [0.8, 1.35],
  contrast: [0.85, 1.25],
  vignette: [0, 0.6],
  warmth: [-1, 1],
  camOverview: [24, 36],
  camLobby: [0, 3.4],
};

export class World {
  static id = 'base';
  static look = BASE_LOOK;
  /** Layout numbers a world exposes to the lab (density, sizes…): { key: [min, max] }. */
  static layoutRanges = {};
  static layout = {};

  /** Advertising board texts around the circuit. */
  ads = ['RALLYPARTY', 'FULL GAS', 'DEPÅSTOPP', 'GRAND PRIX', 'GASEN I BOTTEN', 'SNABBASTE VARV'];

  constructor({ look = {}, layout = {} } = {}) {
    const C = this.constructor;
    this.look = { ...BASE_LOOK, ...C.look, ...look };
    this.layout = { ...C.layout, ...layout };
  }

  /** Load models and textures. Called once before the board is built. */
  async preload() {}

  // ---------------------------------------------------------------- light
  setupEnvironment(board) {
    const s = board.scene;
    this.sky = makeSky({ radius: 900, time: sceneryTime });
    this.sky.userData.lab = 'sky';
    s.add(this.sky);
    s.fog = new THREE.Fog('#ffffff', 100, 600);
    const hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1);
    const sun = new THREE.DirectionalLight('#ffffff', 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(LOW_FX ? 1024 : 2048, LOW_FX ? 1024 : 2048);
    const c = sun.shadow.camera;
    c.left = c.bottom = -60;
    c.right = c.top = 60;
    c.near = 1;
    c.far = 300;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    s.add(hemi, sun, sun.target);
    board.sun = sun;
    board.hemi = hemi;
    board._sunOffset = new THREE.Vector3();
    board._shadowSize = 60;
    this.board = board;
    this.applyLook();
  }

  /** Push `this.look` into the lights, sky, fog and post-processing. Cheap: the lab calls it per try. */
  applyLook(look = this.look) {
    this.look = look;
    const L = look;
    const b = this.board;
    const dir = sunDirection(L.sunElev, L.sunAzim);
    b._sunOffset.copy(dir).multiplyScalar(120);
    b.sun.color.set(L.sunColor);
    b.sun.intensity = L.sunIntensity;
    b.hemi.color.set(L.hemiSky);
    b.hemi.groundColor.set(L.hemiGround);
    b.hemi.intensity = L.hemiIntensity;
    const u = this.sky.userData.uniforms;
    u.top.value.set(L.skyTop);
    u.horizon.value.set(L.skyHorizon);
    u.bottom.value.set(L.skyBottom);
    u.sunDir.value.copy(dir);
    u.sunColor.value.set(L.sunColor);
    u.haze.value = L.haze;
    u.clouds.value = L.clouds;
    u.cloudScale.value = L.cloudScale;
    u.cloudColor.value.set(L.cloudColor);
    u.cloudShade.value.set(L.cloudShade);
    u.stars.value = L.stars;
    u.moon.value = L.moon;
    const fog = b.scene.fog;
    fog.color.set(L.fogColor || L.skyHorizon);
    fog.near = L.fogNear;
    fog.far = L.fogFar;
    b.scene.background = fog.color;
    b.scene.userData.post = {
      exposure: L.exposure,
      bloom: L.bloom,
      bloomRadius: L.bloomRadius,
      bloomThreshold: L.bloomThreshold,
      saturation: L.saturation,
      contrast: L.contrast,
      vignette: L.vignette,
      warmth: L.warmth,
      envIntensity: L.envIntensity,
      version: (b.scene.userData.post?.version || 0) + 1,
    };
    // Reflections come from this world's sky (baked by the engine on first use).
    b.scene.userData.envScene = envScene(this.sky, L.hemiGround);
    b.scene.userData.envVersion = b.scene.userData.post.version;
    for (const fn of this._lookHooks || []) fn(L, dir);
  }

  /** Register fn(look, sunDir) to run whenever the look changes (water colours, lamps…). */
  onLook(fn) {
    (this._lookHooks ||= []).push(fn);
  }

  // ---------------------------------------------------------------- ground
  /** Colours of the mown lawn (and of the grass tufts that grow on it). */
  lawnStyle() {
    return { light: '#73ad48', dark: '#5a963b', dry: '#b0b25e', stripe: 0.04, stripeWidth: 7 };
  }

  /** The mown area around the circuit: a painted lawn (see flora.js). Worlds can swap the material. */
  groundMaterial() {
    return lawnMaterial(this.lawnStyle());
  }

  buildGround(board) {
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
    geo.scale(1, 1, -1); // the shape is in XY; after rotating, mirror z back
    const uv = geo.attributes.uv;
    const pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getZ(i) / 6);
    const lawn = new THREE.Mesh(geo, this.groundMaterial());
    lawn.position.y = 0.008;
    lawn.receiveShadow = true;
    lawn.userData.lab = 'ground';
    board.scene.add(lawn);
    board.lawnBounds = { x0, x1, z0, z1 };
    this.lawn = lawn;
  }

  // ---------------------------------------------------------------- stands
  /** Where the grandstands go: the main straight, the east esses and the west kink. */
  grandstandSpots() {
    return [
      { pos: new THREE.Vector3(-8, 0, 35), rot: 0, len: 44 },
      { pos: new THREE.Vector3(63, 0, -2), rot: Math.PI / 2, len: 26 },
      { pos: new THREE.Vector3(-63, 0, -4), rot: -Math.PI / 2, len: 22 },
    ];
  }

  grandstandStyle() {
    return {
      concrete: '#cfc8c1',
      roof: palette.brand[600],
      posts: palette.carbon[600],
      banner: '★ RALLYPARTY GRAND PRIX ★',
      crowd: ['#830017', '#A8102E', '#F6F1EC', '#D9A23A', '#1E5BFF', '#FF7A1A', '#00A86B', '#2A2024', '#FFD000', '#7B3FE4'],
    };
  }

  buildGrandstands(board) {
    board.grandstands = this.grandstandSpots();
    for (const g of board.grandstands) grandstand(board, g.pos, g.rot, g.len, this.grandstandStyle());
  }

  /** Footprints of the grandstands (with room behind the seats), for scenery placement. */
  grandstandReserve(board) {
    return board.grandstands.map((g) => {
      const along = new THREE.Vector3(Math.cos(g.rot), 0, -Math.sin(g.rot));
      const back = new THREE.Vector3(Math.sin(g.rot), 0, Math.cos(g.rot));
      const c = g.pos.clone().addScaledVector(back, 4);
      return { x: c.x, z: c.z, r: g.len / 2 + 3, along, back };
    });
  }

  // ---------------------------------------------------------------- scenery
  buildScenery(_board) {}
}

/** A covered grandstand with an instanced, cheering crowd. */
export function grandstand(board, pos, rotY, len, style) {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.y = rotY;
  const concrete = new THREE.MeshStandardMaterial({ color: style.concrete, roughness: 0.9 });
  const tiers = 6;
  const stepGeos = [];
  for (let i = 0; i < tiers; i++) stepGeos.push(new THREE.BoxGeometry(len, 0.55 * (i + 1), 1.1).translate(0, 0.275 * (i + 1), i * 1.1).toNonIndexed());
  const steps = new THREE.Mesh(mergeGeometries(stepGeos), concrete);
  steps.castShadow = steps.receiveShadow = true;
  g.add(steps);
  const fan = new THREE.CapsuleGeometry(0.16, 0.25, 3, 6);
  const count = Math.floor(len / 0.55) * tiers;
  const crowd = new THREE.InstancedMesh(fan, new THREE.MeshStandardMaterial({ roughness: 0.8 }), count);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  let k = 0;
  let seed = Math.round(pos.x * 7 + pos.z * 13) + 99;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < tiers; i++) {
    for (let x = -len / 2 + 0.4; x < len / 2 - 0.3 && k < count; x += 0.55) {
      if (rand() < 0.12) continue;
      m.makeTranslation(x + (rand() - 0.5) * 0.15, 0.55 * (i + 1) + 0.3, i * 1.1 + 0.1);
      crowd.setMatrixAt(k, m);
      crowd.setColorAt(k, c.set(style.crowd[Math.floor(rand() * style.crowd.length)]));
      k++;
    }
  }
  crowd.count = k;
  crowd.castShadow = true;
  g.add(crowd);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(len + 1, 0.25, tiers * 1.1 + 1.4),
    new THREE.MeshStandardMaterial({ color: style.roof, roughness: 0.45, metalness: 0.2 }),
  );
  roof.position.set(0, 0.55 * tiers + 2.6, (tiers * 1.1) / 2 - 0.1);
  roof.rotation.x = -0.08;
  roof.castShadow = true;
  g.add(roof);
  const postMat = new THREE.MeshStandardMaterial({ color: style.posts, metalness: 0.6, roughness: 0.4 });
  const postGeos = [];
  for (let x = -len / 2; x <= len / 2 + 0.01; x += len / 5) postGeos.push(new THREE.CylinderGeometry(0.1, 0.1, 0.55 * tiers + 2.6, 8).translate(x, (0.55 * tiers + 2.6) / 2, tiers * 1.1 - 0.2).toNonIndexed());
  g.add(new THREE.Mesh(mergeGeometries(postGeos), postMat));
  const front = new THREE.Mesh(
    new THREE.PlaneGeometry(len, 0.6),
    new THREE.MeshStandardMaterial({ map: bannerTexture(style.banner, { w: 2048 }), roughness: 0.6 }),
  );
  front.position.set(0, 0.55 * tiers + 2.25, -0.6);
  front.rotation.y = Math.PI;
  g.add(front);
  board.scene.add(g);
  board._occluder(g);
  const base = [];
  for (let i = 0; i < k; i++) {
    crowd.getMatrixAt(i, m);
    base.push(new THREE.Vector3().setFromMatrixPosition(m));
  }
  board.updaters.push((dt, t) => {
    if (!board.cheering) return;
    for (let i = 0; i < k; i += 1) {
      const b = base[i];
      m.makeTranslation(b.x, b.y + Math.max(0, Math.sin(t * 12 + i * 1.7)) * 0.18, b.z);
      crowd.setMatrixAt(i, m);
    }
    crowd.instanceMatrix.needsUpdate = true;
  });
  return g;
}
