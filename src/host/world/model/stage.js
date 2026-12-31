// A set on the model maker's table: the ground, the lamp, the lens and the painted sky that the
// minigames and the podium are played on, in the same craft as the New Year's Eve map.
//
// A game calls makeSet(), draws the things that stand still with stage.kit (props.js, household.js) and
// stage.pen, calls stage.finish(), and makes the things that move with stage.solid(). The game
// then runs runStage() on its scene, which keeps the lens, the lamp and the crowd going.
import * as THREE from 'three';
import { LOW_FX, addSunLights } from '../../engine.js';
import { Atlas } from '../nye/atlas.js';
import { blur, detailTexture, townShader } from '../nye/fields.js';
import { blob, focusDepth, inFocus } from '../nye/focus.js';
import { PALETTE } from '../nye/palette.js';
import { KIND, Pen } from '../nye/pen.js';
import { drawPictures, lettering } from '../nye/pictures.js';
import { clamp, rng, smooth } from '../nye/util.js';
import { sunDirection } from '../worlds/sky.js';
import { BRASS, CARD, CRAFT, LAMPLIGHT, MODEL_LOOK, MODEL_PALETTE, backdrop, brassPlate, craftHooks, paintedSky, paperMoon, roomDome, roomScene } from './craft.js';
import { FairKit } from './fair.js';
import { toyAtlas } from './toys.js';

export { face } from './props.js';

let shop = null;
/** What every set shares, made the first time one is built: colours, the sheet of printed pictures, the grain of paper and wood. */
export function workshop() {
  if (shop) return shop;
  const C = { ...PALETTE, ...MODEL_PALETTE, pads: PALETTE.pads };
  const atlas = new Atlas(2048);
  // (the minigames have no use for the board's symbols and the cathedral's windows)
  drawPictures(atlas, C, {}, (key) => !/^pad:|^(portal|lancet|louvre|rose|case|depa)$/.test(key));
  atlas.mark();
  return (shop = { C, atlas, detail: detailTexture(), skies: new Map() });
}
/** The sets that have not been put away yet. */
const standing = new Set();

/**
 * A scene with a set in it, seen by its own camera.
 *   box   [x0, x1, z0, z1]: the ground that gets its own shade and lamp light
 *   sun   { elev, azim, size, target, intensity }: the lamp over the table, and how far its shadows reach
 *   pool  [x, z, rx, rz]: the part of the set it lights
 *   lens  { near, far, size }: see engine.js (dof)
 *   floor (x, z) => height, where the ground is not flat
 *   loop  the ground repeats along z, for a set that rolls past (see roll())
 *   wide  how wide the picture has to be (width over height) to show everything that matters:
 *         a narrower screen still shows all of it, only smaller
 */
export function makeSet({ fov = 45, sim = false, wide = 0, ...options } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.3, 700);
  camera.userData.wide = wide;
  const stage = sim ? bareStage(scene, camera) : new Stage(scene, camera, options);
  return { scene, camera, lights: stage.lights, stage };
}

/** For a game that is only simulated (see funlab.js): everything can be asked for, nothing is made. */
function bareStage(scene, camera) {
  const nothing = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing });
  const material = new THREE.MeshStandardMaterial();
  const thing = ({ parent = scene, at = null } = {}) => {
    const g = new THREE.Mesh(new THREE.BufferGeometry(), material);
    g.userData.draw = () => {};
    g.userData.face = g;
    if (at) g.position.set(...at);
    parent?.add(g);
    return g;
  };
  const C = { ...PALETTE, ...MODEL_PALETTE };
  return Object.assign(Object.create(nothing), {
    scene, camera, C, material, kit: nothing, pen: nothing, updaters: [], focus: new THREE.Vector3(), lights: addSunLights(scene, { size: 10 }),
    solid: (_, o) => thing(o),
    lamp: (_, c, o) => Object.assign(thing(o), { userData: { set() {} } }),
    many: () => ({ mesh: thing(), set() {}, done() {} }),
    stamp: () => new THREE.BufferGeometry(), sign: () => thing({ parent: null }), card: () => thing({ parent: null }), painting: () => thing(),
    tint: () => material.clone(), surface: () => material.clone(), step() {}, finish() { return this; }, dispose() {}, prepare: () => ({}), put() {}, follow() {}, roll() {}, snow: () => [0, 0, 0], hang() {}, sky: () => thing(),
  });
}

export class Stage {
  constructor(scene, camera, { box = [-26, 26, -22, 22], sun = {}, pool = null, lens = {}, look = {}, room = true, floor = null, loop = false } = {}) {
    const { C, atlas, detail } = workshop();
    // Every set prints signs of its own on the sheet, and there is no room for those of every
    // game: once no other set is standing, the old ones make way.
    if (!standing.size) atlas.rewind();
    standing.add(this);
    this.scene = scene;
    this.camera = camera;
    this.box = box;
    this.C = C;
    this.atlas = atlas;
    this.floor = floor;
    this.loop = loop;
    this.dots = []; // what stands on the ground, and shades it
    this.lamps = []; // what lights it
    this.updaters = [];
    this.focus = new THREE.Vector3(); // what the lens is focused on
    this.focusDepth = { value: 0.5 };
    this.freed = [];
    const L = { ...MODEL_LOOK, ...look };
    this.look = L;
    const plain = (...v) => {
      const t = new THREE.DataTexture(new Float32Array(v), 1, 1, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      this.freed.push(t);
      return t;
    };
    const [x0, x1, z0, z1] = box;
    this.uni = {
      uFieldA: { value: plain(0, 0, 0, 1) },
      uFieldB: { value: plain(0, 0, 0, 0) },
      uFieldBox: { value: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) },
      uDetail: { value: detail },
      uTime: { value: 0 },
      uCheer: { value: 0 },
      uLamp: { value: L.lamp },
      uGlow: { value: L.glow },
      uWrap: { value: L.wrap },
      uFlood: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
      uFloodColor: { value: new THREE.Color('#ffc285') },
      uPool: { value: new THREE.Vector4(...(pool || [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) * 0.62, (z1 - z0) * 0.68])) },
      uSee: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGap: { value: 1.6 },
    };
    this.material = this.surface({ map: atlas.texture() });
    this.toys = this.surface({ map: toyAtlas().texture() }, { solid: true }); // the vehicles have stickers of their own
    this.pen = new Pen();
    this.pen.white = atlas.white;
    this.kit = new FairKit({ pen: this.pen, atlas, plan: { Y: () => 0, river: { water: 0, w: 4, z: () => 0 } }, colors: C, stage: this });

    // light, lens and print
    this.lights = addSunLights(scene, { size: 22 });
    this.light(sun);
    const { sun: lamp, hemi } = this.lights;
    lamp.color.set(L.sunColor);
    lamp.shadow.intensity = L.shadow;
    lamp.shadow.radius = 3;
    hemi.color.set(L.hemiSky);
    hemi.groundColor.set(L.hemiGround);
    hemi.intensity = L.hemiIntensity;
    scene.background = new THREE.Color('#2a1a13');
    const print = ['exposure', 'bloom', 'bloomRadius', 'bloomThreshold', 'saturation', 'contrast', 'vignette', 'envIntensity', 'toneMapping', 'grain'];
    scene.userData.post = {
      ...Object.fromEntries(print.map((k) => [k, L[k]])),
      dof: { near: [0.55, 1.2], far: [0.42, 0.85], size: 0.0095, ...lens },
      version: 1,
    };
    scene.userData.envScene = roomScene;
    scene.userData.envVersion = 'model';
    scene.userData.stage = this;
    if (room) scene.add(roomDome(500));
  }

  /** Where the lamp over the table stands. */
  light({ elev = 46, azim = 214, intensity = MODEL_LOOK.sunIntensity, size = 22, target = [0, 0, 0] } = {}) {
    const { sun } = this.lights;
    sun.intensity = intensity;
    sun.target.position.set(...target);
    sun.position.copy(sunDirection(elev, azim)).multiplyScalar(70).add(sun.target.position);
    Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 160 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  /** For a set longer than the lamp reaches: the lamp, its shadows and its pool of light go along to (x, y, z). */
  follow(x, y, z) {
    const { sun } = this.lights;
    if (!this.lead) {
      // it moves in whole grains of its shadow, or the edges of the shadows crawl
      const from = sun.position.clone().sub(sun.target.position);
      const right = new THREE.Vector3(0, 1, 0).cross(from).normalize();
      const { left, right: r } = sun.shadow.camera;
      this.lead = { from, axes: [right, from.clone().normalize().cross(right)], grain: (r - left) / sun.shadow.mapSize.width };
    }
    const { from, axes, grain } = this.lead;
    const at = sun.target.position.set(x, y, z);
    for (const a of axes) at.addScaledVector(a, Math.round(at.dot(a) / grain) * grain - at.dot(a));
    sun.position.copy(at).add(from);
    this.uni.uPool.value.x = x;
    this.uni.uPool.value.y = z;
  }
  /** How far a ground that loops has rolled towards +z: its light and shade go with it. */
  roll(d) {
    this.uni.uFieldBox.value.y = this.box[2] + d;
  }

  // ==================================================================== materials
  /**
   * The craft's material. aux: false for ordinary geometry (a flat sheet with a painting on it); solid: it
   * never makes way for the camera (see seeThrough).
   */
  surface(params = {}, { aux = true, solid = false } = {}) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: aux, roughness: 0.9, ...params });
    m.userData.craft = true;
    return townShader(m, this.uni, craftHooks({ local: true, more: true }), { aux, key: 'model|set', solid });
  }
  /** Keep the camera's view of something at `at` clear, `r` metres round it: what stands in the way dissolves (0: nothing does). */
  seeThrough(at, r, gap = 1.6) {
    this.uni.uSee.value.set(at.x, at.y, at.z, r);
    this.uni.uGap.value = gap;
  }
  /** The same with a colour of its own on top, for things that change colour while you play. */
  tint(color = '#ffffff', params = {}) {
    const m = this.material.clone();
    m.color.set(color);
    return Object.assign(m, params);
  }
  /** A lamp of coloured glass that can be switched: lamp.set(on). Drawn by draw(pen, kit) in white. */
  lamp(draw, color, { off = '#4a3530', parent = this.scene, at = null, bright = 0.9 } = {}) {
    const material = this.tint(off);
    const mesh = this.solid(draw, { parent, at, material, shadow: false });
    mesh.userData.set = (on) => {
      material.color.set(on ? color : off);
      material.emissive.set(on ? color : '#000000');
      material.emissiveIntensity = on ? bright : 0;
    };
    mesh.userData.set(false);
    return mesh;
  }

  // ==================================================================== pictures
  /** A picture for the shared sheet, drawn the first time it is asked for. */
  picture(key, w, h, draw) {
    const had = this.atlas.map.get(key);
    if (had) return had;
    const r = this.atlas.add(key, w, h, (g) => draw(g, w, h));
    if (this.atlas.tex) this.atlas.tex.needsUpdate = true;
    return r;
  }
  /** Words printed on a strip of card. */
  word(text, { bg = this.C.brand, fg = CARD, line = true, serif = false, h = 72 } = {}) {
    const font = serif ? {} : { font: 'Saira, sans-serif', weight: 800, style: 'italic' };
    const w = Math.min(640, Math.round(h * (0.9 + text.length * (serif ? 0.66 : 0.58))));
    return this.picture(`word:${text}|${bg}|${fg}|${serif}|${h}`, w, h, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      if (line) {
        g.strokeStyle = fg;
        g.globalAlpha = 0.55;
        g.lineWidth = h * 0.035;
        g.strokeRect(h * 0.09, h * 0.09, w - h * 0.18, h - h * 0.18);
        g.globalAlpha = 1;
      }
      lettering(g, text, w / 2, h / 2, w - h * 0.62, h * 0.64, fg, { ...font, track: serif ? 3 : 1 });
    });
  }
  /** A flat sheet lying on the set (or standing: turn it), with a painting of its own. */
  painting(w, d, draw, { px = 1024, y = 0, x = 0, z = 0, params = {} } = {}) {
    const c = document.createElement('canvas');
    c.width = Math.round(w >= d ? px : (px * w) / d);
    c.height = Math.round(w >= d ? (px * d) / w : px);
    draw(c.getContext('2d'), c.width, c.height);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), this.surface({ map, ...params }, { aux: false }));
    m.position.set(x, y, z);
    m.receiveShadow = true;
    m.userData.draw = (fn) => {
      fn(c.getContext('2d'), c.width, c.height);
      map.needsUpdate = true;
    };
    this.scene.add(m);
    return m;
  }
  /** A sheet of card standing up, facing +z, with a drawing of its own (not on the set yet): userData.draw(fn). */
  card(w, h, draw, { px = 512, params = {} } = {}) {
    const c = document.createElement('canvas');
    c.width = Math.round(w >= h ? px : (px * w) / h);
    c.height = Math.round(w >= h ? (px * h) / w : px);
    draw(c.getContext('2d'), c.width, c.height);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.surface({ map, ...params }, { aux: false }));
    m.receiveShadow = true;
    m.userData.draw = (fn) => {
      fn(c.getContext('2d'), c.width, c.height);
      map.needsUpdate = true;
    };
    return m;
  }
  /**
   * A wooden board with a word painted on it that can change while you play: userData.draw(text, { bg, fg }).
   * Faces +z, centred. Boards that belong together get letters of one size: `like` is the longest word on them.
   */
  sign(text, { w = 4, h = 1.2, bg = this.C.brand, fg = CARD, px = 512, glow = 0.3, frame = this.C.woodLight, back = true, like = '' } = {}) {
    const c = document.createElement('canvas');
    c.width = px;
    c.height = Math.round((px * h) / w);
    const g = c.getContext('2d');
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const draw = (t, o = {}) => {
      const ink = o.fg || fg;
      g.fillStyle = o.bg || bg;
      g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = ink;
      g.globalAlpha = 0.5;
      g.lineWidth = c.height * 0.03;
      const i = c.height * 0.09;
      g.strokeRect(i, i, c.width - i * 2, c.height - i * 2);
      g.globalAlpha = 1;
      const room = c.width - c.height * 0.5;
      let tall = c.height * 0.62;
      if (like) {
        g.font = 'italic 800 100px Saira, sans-serif';
        tall = Math.min(tall, (97 * room) / g.measureText(like).width);
      }
      lettering(g, t, c.width / 2, c.height / 2, room, tall, ink, { font: 'Saira, sans-serif', weight: 800, style: 'italic', track: 1 });
      map.needsUpdate = true;
    };
    draw(text);
    const group = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.surface({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: glow }, { aux: false }));
    face.position.z = 0.09;
    group.add(face);
    if (back) group.add(this.solid((p, k) => k.block(w + 0.24, h + 0.24, 0.16, frame, { y: -h / 2 - 0.12, bevel: 0.05, kind: KIND.wood }), { parent: null }));
    group.userData.draw = draw;
    group.userData.face = face;
    return group;
  }

  // ==================================================================== things that move
  /** A bulb bright enough to dazzle a little. */
  glow(at, r, color = '#ffe2a8') {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5) }));
    m.position.copy(at);
    this.scene.add(m);
    return m;
  }
  /** Something drawn once as its own mesh, round its own origin. draw(pen, kit). */
  solid(draw, { parent = this.scene, material = this.material, shadow = true, at = null } = {}) {
    const m = new THREE.Mesh(this.stamp(draw), material);
    m.castShadow = shadow;
    m.receiveShadow = true;
    if (at) m.position.set(...at);
    parent?.add(m);
    return m;
  }
  stamp(draw, white = this.atlas.white) {
    const p = new Pen();
    p.white = white; // (a white spot in the picture the geometry is for)
    this.kit.on(p, () => draw(p, this.kit));
    return p.geometry('main') || new THREE.BufferGeometry();
  }
  /**
   * Many of the same thing, drawn in one go: set(i, object, color) puts number i where the object
   * is (an Object3D with a parent of its own does not count), done() after the last one.
   */
  many(draw, count, { parent = this.scene, shadow = true, material = this.material } = {}) {
    const mesh = new THREE.InstancedMesh(typeof draw === 'function' ? this.stamp(draw) : draw, material, count);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    parent.add(mesh);
    const c = new THREE.Color();
    return {
      mesh,
      set(i, o, color) {
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        if (color) mesh.setColorAt(i, c.set(color));
      },
      done(n = count) {
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      },
    };
  }
  /** Cars, name tags and Anna, as they come onto the set. */
  adopt(obj) {
    if (obj.userData.onStage === this) return;
    obj.userData.onStage = this;
    const made = new Map();
    obj.traverse((o) => {
      if (o.isSprite) {
        if (o.userData.tag) o.material = inFocus(o.material, this.focusDepth);
        return;
      }
      if (!o.isMesh || Array.isArray(o.material) || o.material.isMeshBasicMaterial || o.material.isShaderMaterial) return;
      const m = o.material;
      if (!made.has(m)) made.set(m, m.userData.toy ? this.toys : townShader(m.clone(), this.uni, { key: LAMPLIGHT }, { aux: false, key: 'model|car', solid: true }));
      o.material = made.get(m);
    });
    // the soft shade under a car (userData.ground: how high the ground is, for one that jumps; false: none)
    if (obj.userData.body && obj.userData.wheels && obj.userData.ground !== false) {
      const shade = blob();
      obj.add(shade);
      if (obj.userData.ground != null) this.updaters.push(() => {
        const up = Math.max(0, obj.position.y - obj.userData.ground);
        shade.position.y = 0.03 - up;
        shade.scale.setScalar(1 / (1 + up * 0.5));
      });
    }
  }

  // ==================================================================== the table and what stands on it
  /** The planks of the table, y below the set. */
  table(y = -1.6, reach = 110) {
    const { pen } = this;
    pen.chunk('table');
    const w = 9;
    let k = 0;
    for (let z = -reach; z < reach; z += w, k++) {
      const t = ((k * 7919) % 13) / 13;
      pen.ink(t < 0.33 ? '#5d3c29' : t < 0.66 ? '#553523' : '#64422d', { kind: KIND.wood, gloss: 0.34 });
      pen.quad([-reach, y, z + w - 0.09], [reach, y, z + w - 0.09], [reach, y, z + 0.09], [-reach, y, z + 0.09]);
    }
    pen.ink('#24140d').quad([-reach, y - 0.05, reach], [reach, y - 0.05, reach], [reach, y - 0.05, -reach], [-reach, y - 0.05, -reach]);
    pen.chunk('main');
    this.tableY = y;
  }
  /** A baseboard [x0, x1, z0, z1] covered in felt, in a wooden frame with a brass plate on it. */
  base([x0, x1, z0, z1], { low = -1.6, felt = this.C.snow, frame = 1.1, top = 0.34, plate = '', color = this.C.frameWood, kind = KIND.snow, plateZ = null } = {}) {
    const { pen, kit } = this;
    pen.ink(felt, { kind }).quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]);
    if (frame) {
      const bar = (w, d, x, z) => kit.block(w, top - low, d, color, { x, y: low, z, bevel: 0.12, kind: KIND.wood, gloss: 0.3 });
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      bar(x1 - x0 + frame * 2, frame, cx, z1 + frame / 2);
      bar(x1 - x0 + frame * 2, frame, cx, z0 - frame / 2);
      bar(frame, z1 - z0, x1 + frame / 2, cz);
      bar(frame, z1 - z0, x0 - frame / 2, cz);
    }
    if (plate) this.plate(plate, (x0 + x1) / 2, top + 0.01, plateZ ?? z1 + frame / 2, { h: frame * 0.72 });
    return this;
  }
  /** An engraved brass plate, lying down (or standing, with up). */
  plate(text, x, y, z, { h = 0.8, up = false } = {}) {
    const { pen, kit } = this;
    const px = 88;
    const w = Math.min(900, Math.round(px * (1.3 + text.length * 0.72)));
    const uv = this.picture(`plate:${text}`, w, px, (g) => {
      brassPlate(g, w, px, { inset: 7, line: 2.5 });
      lettering(g, text, w / 2, px / 2, w - px * 0.7, px * 0.56, '#4a3210', { track: 4 });
    });
    const W = h * uv.aspect;
    pen.at(x, y, z, up ? 0 : { rx: -Math.PI / 2 }, () => {
      pen.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).box(W + 0.12, h + 0.12, 0.06, { y: -h / 2 - 0.06, z: 0.02, bevel: 0.02 });
      pen.ink('#ffffff', { gloss: 0.55 }).picture(0, 0, 0.055, W, h, uv);
      for (const s of [-1, 1]) kit.orb(s * (W / 2 - 0.12), 0, 0.06, h * 0.07, '#8a6428', { kind: KIND.metal, gloss: 0.8, seg: 7 });
    });
  }
  /** The painted sheet at the back: r how far away, h how tall, arc how far round. */
  sky({ r = 60, h = 34, arc = 3.6, y = 0, x = 0, z = 0, ry = 0, hills, sky, seed = 12 } = {}) {
    const { skies } = workshop();
    const key = JSON.stringify([hills, sky, seed]);
    if (!skies.has(key)) skies.set(key, paintedSky({ hills, sky, seed }));
    const s = backdrop(skies.get(key), { r, h, arc, seg: 72 });
    s.position.set(x, y + h / 2, z);
    s.rotation.y = ry;
    this.scene.add(s);
    return s;
  }
  /** Paper stars (and a moon) on threads: [x, y, z, size, 'gold' | 'white' | 'moon']. They turn a little. */
  hang(list, { top = 30 } = {}) {
    const { C } = this;
    const made = {};
    const shape = (kind) =>
      (made[kind] ||= this.stamp((p, k) => {
        if (kind === 'moon') paperMoon(p, 1.6);
        else if (kind === 'white') k.star(CARD, { R: 0.86, r: 0.34, d: 0.14, kind: KIND.print });
        else k.star(C.gold, { R: 1, r: 0.44, d: 0.22, kind: KIND.metal, gloss: 0.8, glow: 0.12 });
        p.ink('#d9cdb8').cyl(0.014, 0.014, top, 4, { y: 0.8, cap: false });
      }));
    list.forEach(([x, y, z, s = 1, kind = 'gold'], i) => {
      const m = new THREE.Mesh(shape(kind), this.material);
      m.position.set(x, y, z);
      m.scale.setScalar(s);
      this.scene.add(m);
      this.updaters.push((dt, t) => {
        m.rotation.y = Math.sin(t * 0.5 + i * 1.7) * 0.7;
        m.rotation.z = Math.sin(t * 0.8 + i * 3.4) * 0.03;
      });
    });
  }

  /** Bits of paper snow falling in the box, round something that moves (a Vector3) or not. drift: [x, y, z] a second. */
  snow([x0, x1, y0, y1, z0, z1], n = 130, { drift = [0.5, -1.5, 0.15], size = 0.075, round = null } = {}) {
    const flakes = this.many((p) => p.ink('#ffffff').cyl(size, size, 0.014, 7), n, { shadow: false });
    const low = [x0, y0, z0];
    const span = [x1 - x0, y1 - y0, z1 - z0];
    const R = rng(n);
    const each = Array.from({ length: n }, () => ({ at: span.map((v) => v * R()), turn: R() * 6, pace: 0.75 + R() * 0.5, s: 0.7 + R() * 0.8 }));
    const o = new THREE.Object3D();
    const move = [drift[0], drift[1], drift[2]];
    const gone = [0, 0, 0];
    this.updaters.push((dt, t) => {
      for (let k = 0; k < 3; k++) gone[k] += move[k] * dt;
      const c = round ? [round.x, round.y, round.z] : [0, 0, 0];
      each.forEach((f, i) => {
        const v = low.map((lo, k) => {
          const u = f.at[k] + gone[k] * (k === 1 ? f.pace : 1) - lo - c[k];
          return lo + c[k] + u - Math.floor(u / span[k]) * span[k];
        });
        o.position.set(v[0] + Math.sin(t * f.pace + f.turn) * 0.4, v[1], v[2]);
        o.rotation.set(t * f.pace * 1.6 + f.turn, t * f.pace, f.turn);
        o.scale.setScalar(f.s);
        flakes.set(i, o);
      });
      flakes.done();
    });
    return move;
  }

  // ==================================================================== several sets, one at a time
  /**
   * A set of its own, built now and put up later with put(): draw(group) draws it like any other.
   * options: { box, pool, sun, lens, floor, focus } as for makeSet().
   */
  prepare(options, draw) {
    const { scene, updaters } = this;
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    Object.assign(this, { scene: group, updaters: [], dots: [], lamps: [] });
    draw(group);
    for (const m of this.pen.build(() => this.material)) {
      if (m.name === 'table') m.castShadow = false;
      group.add(m);
    }
    this.pen.chunks.clear();
    this.pen.chunk('main');
    const { A, B } = bakeSet(options.box, { dots: this.dots, lamps: this.lamps, floor: options.floor });
    this.freed.push(A, B);
    const set = { ...options, group, A, B, updaters: this.updaters };
    Object.assign(this, { scene, updaters });
    return set;
  }
  put(set) {
    if (this.up) this.up.group.visible = false;
    this.up = set;
    set.group.visible = true;
    const { uni } = this;
    const [x0, x1, z0, z1] = set.box;
    uni.uFieldA.value = set.A;
    uni.uFieldB.value = set.B;
    uni.uFieldBox.value.set(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
    uni.uPool.value.set(...(set.pool || [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) * 0.62, (z1 - z0) * 0.68]));
    this.lead = null;
    this.light(set.sun);
    this.focus.set(...(set.focus || [0, 0, 0]));
    const { post } = this.scene.userData;
    Object.assign(post, { dof: { near: [0.55, 1.2], far: [0.42, 0.85], size: 0.0095, ...set.lens }, version: post.version + 1 });
  }

  // ==================================================================== ready
  /** Everything drawn so far becomes part of the scene; the light and shade on the ground are worked out. */
  finish() {
    for (const m of this.pen.build(() => this.material)) {
      if (m.name === 'table') m.castShadow = false;
      this.scene.add(m);
    }
    this.pen.chunks.clear();
    this.pen.chunk('main');
    for (const t of this.freed.splice(0)) t.dispose();
    const { A, B } = bakeSet(this.box, this);
    this.uni.uFieldA.value = A;
    this.uni.uFieldB.value = B;
    this.freed.push(A, B);
    return this;
  }
  step(dt, t) {
    this.uni.uTime.value = t;
    const cheer = this.uni.uCheer;
    cheer.value += ((this.scene.userData.cheering ? 1 : 0) - cheer.value) * Math.min(1, dt * 6);
    for (const fn of this.updaters) fn(dt, t);
    if (this.up) for (const fn of this.up.updaters) fn(dt, t);
    // newcomers are dressed for the set
    if ((this._scan = (this._scan || 0) - dt) <= 0) {
      this._scan = 0.2;
      this.dress();
    }
    this.focusOn(this.camera, this.focus);
  }
  /** The lens of `cam` is sharp at the point f. */
  focusOn(cam, f) {
    cam.updateMatrixWorld();
    const e = cam.matrixWorldInverse.elements;
    const z = Math.max(1, -(e[2] * f.x + e[6] * f.y + e[10] * f.z + e[14]));
    this.scene.userData.focus = z;
    this.focusDepth.value = focusDepth(z, cam);
  }
  /** Every car and loose name tag on the set. */
  dress() {
    const look = (o) => {
      if ((o.userData.wheels && o.userData.tick) || o.userData.anna) this.adopt(o);
      else if (o.isSprite && o.userData.tag) this.adopt(o);
      else for (const c of o.children) look(c);
    };
    look(this.scene);
  }
  dispose() {
    standing.delete(this);
    for (const t of this.freed.splice(0)) t.dispose();
  }
}

/** Keep a set going for as long as it is shown. Returns a function that stops it. */
export function runStage(scene, engine) {
  const stage = scene.userData.stage;
  stage.step(0, engine.time ?? 0);
  return engine.onUpdate((dt, t) => stage.step(dt, t));
}

/**
 * Light and shade on the ground of a set, in the two textures the town's shader reads (see nye/fields.js).
 * dots: { x, z, r, o } round things or { x, z, w, d, ry, o } square ones, o how dark; lamps: { x, z, h, r, color, power }.
 */
function bakeSet([x0, x1, Z0, z1], { dots, lamps, floor, loop }) {
  const k = Math.min(3, 1400 / Math.max(x1 - x0, z1 - Z0), 300 / Math.sqrt((x1 - x0) * (z1 - Z0)));
  const W = Math.max(8, Math.round((x1 - x0) * k));
  const rows = Math.max(8, Math.round((z1 - Z0) * k));
  // a ground that loops is worked out with a bit of itself at both ends
  const pad = loop ? Math.ceil(9 * k) : 0;
  const H = rows + pad * 2;
  const z0 = Z0 - pad / k;
  if (loop) [dots, lamps] = [dots, lamps].map((list) => [-1, 0, 1].flatMap((d) => list.map((o) => ({ ...o, z: o.z + d * (z1 - Z0) }))));
  const occ = new Float32Array(W * H);
  const each = (x, z, r, fn) => {
    for (let j = Math.max(0, Math.floor((z - r - z0) * k)); j <= Math.min(H - 1, Math.ceil((z + r - z0) * k)); j++)
      for (let i = Math.max(0, Math.floor((x - r - x0) * k)); i <= Math.min(W - 1, Math.ceil((x + r - x0) * k)); i++) fn(j * W + i, x0 + (i + 0.5) / k - x, z0 + (j + 0.5) / k - z);
  };
  for (const { x, z, r, w, d, ry = 0, o = 0.8 } of dots) {
    if (r) each(x, z, r, (q, dx, dz) => (occ[q] = Math.max(occ[q], o * clamp(1.3 - (dx * dx + dz * dz) / (r * r)))));
    else {
      const [c, s] = [Math.cos(ry), Math.sin(ry)];
      each(x, z, Math.hypot(w, d) / 2 + 0.4, (q, dx, dz) => {
        if (Math.abs(dx * c - dz * s) <= w / 2 + 0.2 / k && Math.abs(dx * s + dz * c) <= d / 2 + 0.2 / k) occ[q] = Math.max(occ[q], o);
      });
    }
  }
  const near = blur(occ, W, H, 0.4 * k, 2);
  const wide = blur(occ, W, H, 1.6 * k, 2);
  const light = new Float32Array(W * H * 3);
  const dir = new Float32Array(W * H * 2);
  for (const { x, z, h = 2.8, r = 8, color = '#ffcf8a', power = 1 } of lamps) {
    const c = new THREE.Color(color);
    each(x, z, r, (q, dx, dz) => {
      const d2 = dx * dx + dz * dz;
      const d = Math.sqrt(d2);
      const e = Math.pow((h * h) / (h * h + d2), 1.35) * smooth(r, r * 0.45, d) * power * 2.7;
      light[q * 3] += c.r * e;
      light[q * 3 + 1] += c.g * e;
      light[q * 3 + 2] += c.b * e;
      dir[q * 2] -= (dx * e) / (d + 0.6);
      dir[q * 2 + 1] -= (dz * e) / (d + 0.6);
    });
  }
  const half = THREE.DataUtils.toHalfFloat;
  const A = new Uint16Array(W * rows * 4);
  const B = new Uint16Array(W * rows * 4);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < W; i++) {
      const to = j * W + i;
      const q = to + pad * W;
      const edge = smooth(0, 5, Math.min(i, W - 1 - i, ...(loop ? [] : [j, rows - 1 - j]))); // nothing at the rim: the textures are clamped
      for (let c = 0; c < 3; c++) A[to * 4 + c] = half(light[q * 3 + c] * edge);
      A[to * 4 + 3] = half(1 - 0.9 * clamp(0.62 * near[q] + 0.55 * wide[q], 0, 0.86) * edge);
      const l = Math.hypot(dir[q * 2], dir[q * 2 + 1]);
      const w = (light[q * 3] + light[q * 3 + 1]) * 0.5 + 1e-4;
      const n = l > 0 ? Math.min(1, l / w) / l : 0;
      B[to * 4] = half(dir[q * 2] * n);
      B[to * 4 + 1] = half(dir[q * 2 + 1] * n);
      if (floor) B[to * 4 + 2] = half(floor(x0 + (i + 0.5) / k, Z0 + (j + 0.5) / k));
    }
  const tex = (data) => {
    const t = new THREE.DataTexture(data, W, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    if (loop) t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };
  return { A: tex(A), B: tex(B) };
}

export { BRASS, CARD, CRAFT, KIND, LOW_FX };
