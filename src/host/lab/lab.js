// World lab: renders the board from the cameras the game actually uses and
// measures how well each frame works as a game screen and as a picture.
// Loaded only with ?lab. Driven from Node by tools/worldlab/hillclimb.mjs,
// or by hand from the console: await __lab.measure().
//
// For every view it renders three images:
//   1. the final frame (with post-processing), as players see it;
//   2. an ID mask: every pixel tagged sky / scenery / trackside / track / space / car;
//   3. a distance mask, and the board spaces alone (to measure occlusion).
// Metrics come from those; score.js turns them into a single 0-100 score.
import * as THREE from 'three';
import { createCar } from '../world/car.js';
import { BOARD_CAR_SCALE } from '../world/board.js';
import { defaultCar, CAR_COLORS } from '../../shared/constants.js';
import { scoreViews } from './score.js';

// 'ground' = lawn, terrain and paving (tagged by the worlds); 'scenery' = everything else around the circuit
const ROLES = ['scenery', 'sky', 'trackside', 'track', 'space', 'car', 'trophy', 'ground'];
const ROLE_ID = Object.fromEntries(ROLES.map((r, i) => [r, i + 1]));

/** The views the game uses, with the share of the screen the HUD covers in each. */
function views(board) {
  const N = board.nodes.length;
  const main = board.nodes.filter((n) => !n.pit);
  const pick = (f) => main[Math.floor(f * main.length) % main.length].id;
  const follow = (id, close = false) => () => board.follow(board.nodes[id].pos, close ? 'close' : 'drive', id);
  return [
    { name: 'overview', setup: () => board.overview(), cars: [], hud: [0, 0, 1, 0.1], weight: 2 },
    { name: 'lobby', setup: () => board.gridView(), cars: [board.startNode], hud: [0, 0, 0.4, 1], weight: 2 },
    { name: 'lights', setup: () => board.lightsView(), cars: [board.startNode], hud: [0, 0, 1, 0.1], weight: 1 },
    ...[0.14, 0.33, 0.52, 0.71, 0.88].map((f, i) => ({ name: `follow${i + 1}`, setup: follow(pick(f)), cars: [pick(f)], hud: [0.8, 0, 1, 1], weight: 1 })),
    { name: 'pit', setup: follow(N - 3), cars: [N - 3], hud: [0.8, 0, 1, 1], weight: 1 },
    { name: 'close', setup: follow(pick(0.42), true), cars: [pick(0.42)], hud: [0.8, 0, 1, 1], weight: 1 },
  ];
}

export class WorldLab {
  constructor(game) {
    this.game = game;
    this.engine = game.engine;
    this.renderer = game.engine.renderer;
    this.renderer.setAnimationLoop(null); // we render on demand, deterministically
    this.renderer.info.autoReset = false;
    this.cars = [];
    this.makeCars();
    this.ready = true;
  }

  get board() {
    return this.game.board;
  }

  /** Five demo vehicles, one of each type, parked on whatever node a view looks at. */
  makeCars() {
    for (const c of this.cars) c.removeFromParent();
    const types = ['f1', 'van', 'estate', 'bike', 'scooter'];
    this.cars = types.map((type, i) => {
      const car = { ...defaultCar(CAR_COLORS[(i * 3) % CAR_COLORS.length].hex, i), type };
      const mesh = createCar({ car, name: ['Ada', 'Bob', 'Cleo', 'Dex', 'Eve'][i], color: car.primary }, { label: true, labelScale: 1.2 });
      mesh.scale.setScalar(BOARD_CAR_SCALE);
      mesh.traverse((o) => (o.userData.lab = 'car'));
      return mesh;
    });
  }

  parkCars(nodeIds) {
    for (const c of this.cars) c.removeFromParent();
    if (!nodeIds.length) return;
    const node = nodeIds[0];
    this.cars.forEach((m, i) => {
      const { pos, yaw } = this.board.slot(node, i, this.cars.length);
      m.position.copy(pos);
      m.rotation.y = yaw;
      this.board.scene.add(m);
      m.userData.tick?.(0.016, 1);
    });
  }

  /** Rebuild the board with a new world (layout changes) or just re-apply a look. */
  async setWorld(id, options) {
    const { loadWorld } = await import('../world/worlds/index.js');
    const world = await loadWorld(id, options);
    const { Board } = await import('../world/board.js');
    const old = this.game.board;
    for (const c of this.cars) c.removeFromParent();
    this.game.board = new Board(world);
    this.engine.setView(this.game.board.scene, this.game.board.camera);
    old.scene.traverse((o) => o.geometry?.dispose());
    return this.staticChecks();
  }

  /** What the hill climber may change, and the current values. */
  async describe() {
    const { LOOK_RANGES } = await import('../world/worlds/base.js');
    const w = this.board.world;
    const C = w.constructor;
    return { world: w.info.id, look: w.look, lookRanges: { ...LOOK_RANGES, ...(C.lookRanges || {}) }, layout: w.layout, layoutRanges: C.layoutRanges || {} };
  }

  applyLook(look) {
    const w = this.board.world;
    w.applyLook({ ...w.look, ...look });
    this.engine.applyPost();
  }

  /** Placement rules that don't need a picture: scenery must stay off the circuit. */
  staticChecks() {
    const b = this.board;
    let intrusions = 0;
    const box = new THREE.Box3();
    const c = new THREE.Vector3();
    const list = [];
    b.scene.updateMatrixWorld(true);
    const shown = (o) => {
      for (let x = o; x; x = x.parent) if (!x.visible) return false;
      return true;
    };
    b.scene.traverse((o) => {
      if (!o.isMesh || roleOf(o) !== 'scenery' || o.isInstancedMesh || !shown(o)) return;
      box.setFromObject(o);
      if (box.max.y < 0.3) return; // flat things (ground, paths) may run under the track edge
      if (box.max.x - box.min.x > 60 || box.max.z - box.min.z > 60) return; // terrain, water, ground layers
      box.getCenter(c);
      const r = Math.min(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
      if (b._clearance(c.x, c.z) < r + 3.6 && !insideLawnInfield(b, c)) {
        intrusions++;
        if (list.length < 8) list.push(`${o.name || o.geometry.type} @ ${c.x.toFixed(0)},${c.z.toFixed(0)} (${(box.max.x - box.min.x).toFixed(1)}×${(box.max.z - box.min.z).toFixed(1)}×${(box.max.y - box.min.y).toFixed(1)} m)`);
      }
    });
    // instanced scenery: check every instance centre
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    b.scene.traverse((o) => {
      if (!o.isInstancedMesh || roleOf(o) !== 'scenery' || !shown(o)) return;
      o.geometry.computeBoundingSphere();
      const rad = o.geometry.boundingSphere.radius;
      if (rad < 0.4) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
        const s = new THREE.Vector3().setFromMatrixScale(m).x;
        if (b._clearance(p.x, p.z) < TRACK_CLEAR + Math.min(rad * s * 0.4, 3)) {
          intrusions++;
          if (list.length < 8) list.push(`${o.name || 'instance'} @ ${p.x.toFixed(0)},${p.z.toFixed(0)}`);
        }
      }
    });
    return { intrusions, examples: list };
  }

  /** Render every view and return metrics, score and (optionally) PNG data URLs. */
  async measure({ width = 960, height = 540, images = false, only = null } = {}) {
    const b = this.board;
    const r = this.renderer;
    this.engine.container.style.width = width + 'px';
    this.engine.container.style.height = height + 'px';
    r.setPixelRatio(1);
    this.engine.resize();
    b.orbit = 0;
    const results = [];
    for (const v of views(b)) {
      if (only && !only.includes(v.name)) continue;
      b.focus = b.fadeTags = null;
      v.setup();
      this.parkCars(v.cars);
      b.snapCamera();
      for (let i = 0; i < 6; i++) b.update(0.5, 10); // settle the camera, occluder fades and shadows
      r.info.reset();
      this.engine.composer ? this.engine.composer.render() : r.render(b.scene, b.camera);
      const calls = r.info.render.calls;
      const triangles = r.info.render.triangles;
      const frame = readScreen(r, width, height);
      const png = images ? r.domElement.toDataURL('image/png') : null;
      const ids = this.idPass(width, height, false);
      const alone = this.idPass(width, height, true);
      const dist = this.distancePass(width, height);
      results.push({ name: v.name, weight: v.weight, hud: v.hud, calls, triangles, ...analyse(frame, ids, alone, dist, width, height, v.hud), png });
    }
    const static_ = this.staticChecks();
    const scored = scoreViews(results, static_);
    return { ...scored, static: static_, views: results };
  }

  /** Render with flat ID colours instead of materials. `spacesOnly` hides everything but the spaces. */
  idPass(w, h, spacesOnly) {
    const b = this.board;
    const r = this.renderer;
    const rt = (this._rt ||= new THREE.WebGLRenderTarget(w, h));
    rt.setSize(w, h);
    const swapped = [];
    b.scene.traverse((o) => {
      if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
      const role = roleOf(o);
      const faded = (Array.isArray(o.material) ? o.material : [o.material]).some((m) => m.transparent && m.opacity < 0.5 && m.userData.wasSolid === false);
      const hide = o.isSprite || o.isPoints || o.isLine || faded || (spacesOnly && role !== 'space') || !o.visible;
      swapped.push([o, o.material, o.visible]);
      if (hide) o.visible = false;
      else o.material = Array.isArray(o.material) ? o.material.map((m) => labMaterial('id', ROLE_ID[role], m)) : labMaterial('id', ROLE_ID[role], o.material);
    });
    const bg = b.scene.background;
    const fog = b.scene.fog;
    b.scene.background = null;
    b.scene.fog = null;
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(b.scene, b.camera);
    const out = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, out);
    r.setRenderTarget(null);
    for (const [o, m, vis] of swapped) {
      o.material = m;
      o.visible = vis;
    }
    b.scene.background = bg;
    b.scene.fog = fog;
    const ids = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) ids[i] = out[i * 4];
    return flipY(ids, w, h);
  }

  /** Distance from the camera in metres (0 = sky), 4 m resolution. */
  distancePass(w, h) {
    const b = this.board;
    const r = this.renderer;
    const rt = (this._rt2 ||= new THREE.WebGLRenderTarget(w, h));
    rt.setSize(w, h);
    const swapped = [];
    b.scene.traverse((o) => {
      if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
      swapped.push([o, o.material, o.visible]);
      if (o.isSprite || o.isPoints || o.isLine || roleOf(o) === 'sky') o.visible = false;
      else o.material = Array.isArray(o.material) ? o.material.map((m) => labMaterial('dist', 0, m)) : labMaterial('dist', 0, o.material);
    });
    const bg = b.scene.background;
    b.scene.background = null;
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(b.scene, b.camera);
    const out = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, out);
    r.setRenderTarget(null);
    for (const [o, m, vis] of swapped) {
      o.material = m;
      o.visible = vis;
    }
    b.scene.background = bg;
    const d = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) d[i] = (out[i * 4] / 255) * 1020;
    return flipY(d, w, h);
  }
}

const labMats = new Map();
/** Flat material for the mask passes, keeping alpha-cut foliage and double-sided cards. */
function labMaterial(kind, id, src) {
  const map = src.alphaTest > 0 && src.map ? src.map : null;
  const key = `${kind}:${id}:${map?.uuid || ''}:${src.side}`;
  let m = labMats.get(key);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    uniforms: { id: { value: id }, map: { value: map }, alphaTest: { value: map ? src.alphaTest : 0 } },
    side: src.side,
    vertexShader: `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #endif
        vDist = distance(wp.xyz, cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float id; uniform sampler2D map; uniform float alphaTest;
      varying vec2 vUv; varying float vDist;
      void main() {
        if (alphaTest > 0.0 && texture2D(map, vUv).a < alphaTest) discard;
        gl_FragColor = ${kind === 'id' ? 'vec4(id / 255.0, 0.0, 0.0, 1.0)' : 'vec4(min(vDist / 1020.0, 1.0), 0.0, 0.0, 1.0)'};
      }`,
  });
  labMats.set(key, m);
  return m;
}

const TRACK_CLEAR = 4.4; // half the track width plus a margin for the cars and kerbs

function insideLawnInfield(b, c) {
  // Infield dressing (fan zone, tents) is allowed inside the circuit as long as it's clear of the track.
  return false;
}

function roleOf(o) {
  for (let x = o; x; x = x.parent) if (x.userData.lab) return x.userData.lab;
  return 'scenery';
}

function readScreen(r, w, h) {
  const gl = r.getContext();
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return flipY(px, w, h, 4);
}

function flipY(arr, w, h, c = 1) {
  const out = new arr.constructor(arr.length);
  const row = w * c;
  for (let y = 0; y < h; y++) out.set(arr.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return out;
}

// sRGB byte → linear → OKLab
const LIN = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
});
function oklab(r, g, b) {
  r = LIN[r];
  g = LIN[g];
  b = LIN[b];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Turn the three renders of one view into numbers. */
function analyse(px, ids, alone, dist, w, h, hud) {
  const inHud = (x, y) => x >= hud[0] * w && x < hud[2] * w && y >= hud[1] * h && y < hud[3] * h;
  const n = w * h;
  const L = new Float32Array(n);
  const count = new Array(ROLES.length + 1).fill(0);
  let used = 0;
  let sumL = 0;
  let sumL2 = 0;
  let clip = 0;
  let crush = 0;
  let rg = 0;
  let yb = 0;
  let rg2 = 0;
  let yb2 = 0;
  const mask = new Uint8Array(n); // 1 = counts (outside HUD)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const r = px[i * 4];
      const g = px[i * 4 + 1];
      const b = px[i * 4 + 2];
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      L[i] = l;
      if (inHud(x, y)) continue;
      mask[i] = 1;
      used++;
      count[ids[i]]++;
      sumL += l;
      sumL2 += l * l;
      if (l > 0.98) clip++;
      if (l < 0.03) crush++;
      const a = r - g;
      const bb = 0.5 * (r + g) - b;
      rg += a;
      yb += bb;
      rg2 += a * a;
      yb2 += bb * bb;
    }
  }
  const meanL = sumL / used;
  const rmsContrast = Math.sqrt(Math.max(0, sumL2 / used - meanL * meanL));
  const sRg = Math.sqrt(Math.max(0, rg2 / used - (rg / used) ** 2));
  const sYb = Math.sqrt(Math.max(0, yb2 / used - (yb / used) ** 2));
  const colourfulness = Math.sqrt(sRg * sRg + sYb * sYb) + 0.3 * Math.sqrt((rg / used) ** 2 + (yb / used) ** 2);
  const frac = (role) => count[ROLE_ID[role]] / used;

  // Edge density per role (Sobel on luma): how much detail the surroundings have.
  const edges = new Array(ROLES.length + 1).fill(0);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const gx = L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - 1] - L[i + w - 1];
      const gy = L[i + w - 1] + 2 * L[i + w] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - w] - L[i - w + 1];
      if (gx * gx + gy * gy <= 0.012) continue;
      // an edge where an object meets the ground is the object's outline, not ground texture
      let role = ids[i];
      if (role === ROLE_ID.ground) {
        for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) {
          if (ids[j] !== ROLE_ID.ground) {
            role = ids[j] === ROLE_ID.scenery ? ROLE_ID.scenery : 0;
            break;
          }
        }
      }
      if (role) edges[role]++;
    }
  }
  const edgeDensity = (role) => edges[ROLE_ID[role]] / Math.max(1, count[ROLE_ID[role]]);
  const around = count[ROLE_ID.scenery] + count[ROLE_ID.ground];

  // Silhouette contrast: OKLab ΔE (× 100) between pixels just inside and just
  // outside a role's outline, averaged over the outline. Pixels 2 px either side
  // of the edge skip the anti-aliased blend.
  const lab = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = oklab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    lab[i * 3] = c[0];
    lab[i * 3 + 1] = c[1];
    lab[i * 3 + 2] = c[2];
  }
  const gameplay = new Set([ROLE_ID.space, ROLE_ID.car]);
  const edgeContrast = (role) => {
    const id = ROLE_ID[role];
    let sum = 0;
    let pairs = 0;
    const K = 2;
    for (let y = K + 1; y < h - K - 1; y++) {
      for (let x = K + 1; x < w - K - 1; x++) {
        const i = y * w + x;
        if (ids[i] !== id || !mask[i]) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = i + dx + dy * w; // first pixel outside?
          if (ids[j] === id) continue;
          const o = i + dx * (K + 1) + dy * (K + 1) * w;
          const inn = i - dx * (K - 1) - dy * (K - 1) * w;
          if (ids[o] === id || gameplay.has(ids[o]) || ids[inn] !== id) continue;
          sum += Math.hypot(lab[inn * 3] - lab[o * 3], lab[inn * 3 + 1] - lab[o * 3 + 1], lab[inn * 3 + 2] - lab[o * 3 + 2]);
          pairs++;
        }
      }
    }
    return pairs > 40 ? (sum / pairs) * 100 : null;
  };

  // Spaces: how many of their pixels survive the scenery in front of them.
  let spaceAlone = 0;
  let spaceSeen = 0;
  for (let i = 0; i < n; i++) {
    if (!mask[i] || alone[i] !== ROLE_ID.space) continue;
    spaceAlone++;
    if (ids[i] === ROLE_ID.space || ids[i] === ROLE_ID.car) spaceSeen++;
  }

  // Aerial perspective: detail far away should be softer than up close.
  const zoneContrast = (lo, hi) => {
    let s = 0;
    let s2 = 0;
    let c = 0;
    for (let i = 0; i < n; i++) {
      if (!mask[i] || !dist[i] || dist[i] < lo || dist[i] >= hi) continue;
      s += L[i];
      s2 += L[i] * L[i];
      c++;
    }
    if (c < 500) return null;
    return Math.sqrt(Math.max(0, s2 / c - (s / c) ** 2));
  };
  const near = zoneContrast(0, 90);
  const far = zoneContrast(220, 2000);

  return {
    meanL: +meanL.toFixed(3),
    rmsContrast: +rmsContrast.toFixed(3),
    clip: +(clip / used).toFixed(4),
    crush: +(crush / used).toFixed(4),
    colourfulness: +colourfulness.toFixed(1),
    sky: +frac('sky').toFixed(3),
    scenery: +(frac('scenery') + frac('ground')).toFixed(3),
    trackside: +frac('trackside').toFixed(3),
    spaces: +frac('space').toFixed(4),
    cars: +frac('car').toFixed(4),
    // detail in the surroundings: all of it, the part that comes from objects
    // (trees, houses, plants…), and how busy the ground itself is (noisy grass)
    sceneryEdges: +((edges[ROLE_ID.scenery] + edges[ROLE_ID.ground]) / Math.max(1, around)).toFixed(3),
    propDetail: +(edges[ROLE_ID.scenery] / Math.max(1, around)).toFixed(3),
    groundNoise: count[ROLE_ID.ground] > 2000 ? +edgeDensity('ground').toFixed(3) : null,
    spaceContrast: edgeContrast('space') == null ? null : +edgeContrast('space').toFixed(1),
    carContrast: edgeContrast('car') == null ? null : +edgeContrast('car').toFixed(1),
    spaceVisible: spaceAlone > 50 ? +(spaceSeen / spaceAlone).toFixed(3) : null,
    depthRatio: near && far ? +(far / near).toFixed(3) : null,
  };
}
