import * as THREE from 'three';
import { makeConfetti, makeParticles, makePops, makeShake, rankBy } from './common.js';
import { createCar } from '../world/car.js';
import { createAnna } from '../world/anna.js';
import { esc } from '../hud.js';
import { CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { craftHooks } from '../world/model/craft.js';
import { townShader } from '../world/nye/fields.js';
import { lettering } from '../world/nye/pictures.js';

/**
 * Paint the Town: an architect's model of a perfectly white town, and everybody has a paint roller
 * behind their car. Ground counts, whatever colour it had before; a house takes the colour of whoever
 * has most of the ground around it. Halfway through, somebody sends for the street sweeper.
 */

const [X, Z] = [17, 9.5]; // half the town
const CELL = 0.5;
const [NX, NZ] = [(X * 2) / CELL, (Z * 2) / CELL];
const R = 0.88; // a car
const EDGING = 0.4; // card outside the wall
const TIME = 46;
const SECRET = 8; // nobody is told who is ahead for the last seconds
const SWEEP = 21; // when the sweeper turns up
const TAU = Math.PI * 2;

/** The houses: [x, z, width, depth, turned, what it is]. */
const HOUSES = [
  [-13.2, -5.5, 3.1, 2.6, 0.07, 'gable'],
  [-7.8, -5.8, 3.4, 2.4, -0.05, 'row'],
  [-2.6, -5.9, 2.2, 3.2, 0.02, 'church'],
  [2.6, -5.6, 2.8, 2.6, -0.08, 'gable'],
  [7.9, -5.8, 3.3, 2.5, 0.05, 'flat'],
  [13.3, -5.4, 2.9, 2.7, -0.06, 'shop'],
  [-13.3, 5.1, 2.9, 2.7, -0.07, 'shop'],
  [-8.1, 5.4, 3.2, 2.5, 0.06, 'flat'],
  [-2.8, 5.6, 3.4, 2.4, -0.03, 'row'],
  [2.7, 5.4, 2.8, 2.6, 0.09, 'gable'],
  [8.0, 5.6, 3.4, 2.4, -0.05, 'row'],
  [13.4, 5.2, 2.9, 2.6, 0.08, 'gable'],
];
const MOOSE = [0, -0.4, 1.2]; // the statue in the square: x, z, radius
const ROUND = 1.35; // how far from its walls the ground belongs to a house
const WORTH = 34; // a house is worth so many squares of ground
const ROUTE = [[-24, -1.3], [-16, -1.3], [-9, -1.2], [-4, 1.9], [0, 2.35], [4, 1.9], [9, -0.9], [16, -1.1], [24, -1.1]];

// lab:tuning:start
const TUNING = {
  speed: 8,
  turn: 8.5,
  width: 1.46, // of a roller
  wide: 2.75, // …of a big one
  wideTime: 6,
  splat: 2.7, // how far a paint balloon reaches
  spoiled: 3.6, // seconds of painting in somebody else's colour
  every: 3.6, // seconds between things to pick up
  sweep: 6.4, // how fast the sweeper goes
};
// lab:tuning:end

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => a - TAU * Math.round(a / TAU);

/** Two wheels, and not much of a roof. */
const slim = (p) => ['bike', 'scooter'].includes(p.car?.type);
/** What comes out of the tin: silver on white card would hardly show. */
function paintOf(color) {
  const hsl = new THREE.Color(color).getHSL({});
  return hsl.l > 0.78 && hsl.s < 0.4 ? '#93a9c4' : color;
}
const bright = (color) => {
  const c = new THREE.Color(color).convertLinearToSRGB();
  return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.58;
};

// ==================================================================== wet paint

const NOISE = /* glsl */ `
  float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }`;

/**
 * The paint on the ground: a picture the size of the town, painted on by the graphics card one dab at
 * a time. Colours are kept as square roots, so that eight bits are enough for the dark ones.
 */
class PaintLayer {
  constructor(px) {
    this.rt = new THREE.WebGLRenderTarget(Math.round(X * 2 * px), Math.round(Z * 2 * px), { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.max = 160;
    const geo = new THREE.InstancedBufferGeometry();
    const flat = new THREE.PlaneGeometry(2, 2);
    geo.index = flat.index;
    geo.setAttribute('position', flat.attributes.position);
    this.at = [['aFrom', 4], ['aTo', 4], ['aLook', 4], ['aInk', 3]].map(([name, size]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    });
    const material = new THREE.ShaderMaterial({
      uniforms: { uArea: { value: new THREE.Vector4(-X, -Z, 1 / (X * 2), 1 / (Z * 2)) } },
      vertexShader: /* glsl */ `
        attribute vec4 aFrom; // the roller a moment ago: x, z, heading, half its width
        attribute vec4 aTo; // …and now
        attribute vec4 aLook; // what it is, a number of its own, how far along the stroke then and now
        attribute vec3 aInk;
        uniform vec4 uArea;
        varying vec2 vQ, vAt;
        flat varying vec4 vLook, vFrom, vTo;
        flat varying vec3 vInk;
        void main() {
          vQ = position.xy; vLook = aLook; vInk = aInk; vFrom = aFrom; vTo = aTo;
          vec4 at = position.y > 0.0 ? aTo : aFrom;
          vec2 f = vec2(sin(at.z), cos(at.z));
          // (a splat is square; a stroke runs on a little at both ends)
          float reach = aLook.x > 0.5 && aLook.x < 1.5 ? at.w : 0.05;
          vec2 w = at.xy + vec2(f.y, -f.x) * position.x * at.w + f * position.y * reach;
          vAt = w;
          gl_Position = vec4((w - uArea.xy) * uArea.zw * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ, vAt;
        flat varying vec4 vLook, vFrom, vTo;
        flat varying vec3 vInk;
        ${NOISE}
        void main() {
          float mask, tone;
          float s = vLook.y;
          if (vLook.x < 0.5 || vLook.x > 1.5) {
            // a stroke: ragged along the sides, streaky all the way
            // (where on the roller this is, worked out from its place: the streaks have to meet from one step to the next)
            vec2 ahead = vec2(sin(vTo.z), cos(vTo.z));
            float way = dot(vTo.xy - vFrom.xy, ahead);
            float k = way > 0.004 ? clamp(dot(vAt - vFrom.xy, ahead) / way, -0.4, 1.4) : vQ.y * 0.5 + 0.5;
            float turned = mix(vFrom.z, vTo.z, k);
            float along = mix(vLook.z, vLook.w, k);
            float u = dot(vAt - mix(vFrom.xy, vTo.xy, k), vec2(cos(turned), -sin(turned)));
            float side = sign(u) * 7.0 + s * 31.0;
            float edge = mix(vFrom.w, vTo.w, k) - abs(u);
            float rag = 0.02 + 0.1 * n1(along * 1.2 + side) + 0.06 * n1(along * 5.3 + side * 1.7);
            mask = smoothstep(rag - 0.018, rag + 0.018, edge);
            float dry = n1(u * 15.0 + s * 50.0 + floor(along * 0.35 + s) * 5.1);
            mask *= 1.0 - smoothstep(0.7, 0.78, dry) * smoothstep(0.3, 0.1, edge);
            tone = 0.87 + 0.17 * n1(u * 9.0 + s * 90.0) + 0.08 * n1(u * 33.0 + s * 40.0);
            if (vLook.x > 1.5) tone = 0.97 + 0.04 * n1(u * 6.0 + along * 3.0);
          } else {
            float r = length(vQ), a = atan(vQ.y, vQ.x), t = s * 6.283;
            float R = 0.54 + 0.05 * sin(a * 3.0 + t) + 0.04 * sin(a * 5.0 + t * 2.0) + 0.17 * pow(max(0.0, sin(a * 6.0 + t * 3.0)), 5.0) + 0.12 * pow(max(0.0, sin(a * 11.0 + t * 5.0)), 7.0);
            mask = 1.0 - smoothstep(R - 0.012, R + 0.012, r);
            for (int i = 0; i < 11; i++) {
              float k = float(i) + s * 91.0;
              float b = h1(k) * 6.283;
              float q = 0.016 + 0.05 * h1(k * 7.7);
              mask = max(mask, 1.0 - smoothstep(q - 0.01, q + 0.01, length(vQ - vec2(cos(b), sin(b)) * (0.7 + 0.26 * h1(k * 3.1)))));
            }
            tone = 1.02 - 0.16 * smoothstep(R - 0.22, R, r) * step(r, R);
          }
          vec3 ink = sqrt(clamp(vInk * tone, 0.0, 1.0));
          gl_FragColor = vec4(ink * mask, mask);
        }`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.camera = new THREE.Camera();
    this.queue = [];
    this.fresh = true;
  }
  add(o) {
    this.queue.push(o);
  }
  /** Everything since the last time, onto the picture. */
  flush(renderer) {
    if (!renderer || (!this.fresh && !this.queue.length)) return;
    const was = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.rt);
    if (this.fresh) {
      const c = renderer.getClearColor(new THREE.Color());
      const a = renderer.getClearAlpha();
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.setClearColor(c, a);
      this.fresh = false;
    }
    while (this.queue.length) {
      const part = this.queue.splice(0, this.max);
      part.forEach(({ from, to = from, kind = 0, seed = 0, along = [0, 0], ink }, i) => {
        this.at[0].setXYZW(i, ...from);
        this.at[1].setXYZW(i, ...to);
        this.at[2].setXYZW(i, kind, seed, ...along);
        this.at[3].setXYZ(i, ink.r, ink.g, ink.b);
      });
      for (const q of this.at) q.needsUpdate = true;
      this.mesh.geometry.instanceCount = part.length;
      renderer.render(this.scene, this.camera);
    }
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }
  dispose() {
    this.rt.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Card with the paint on it: wet, so it shines, and thick enough to see where one colour ends. */
function wetGround(S, map, layer) {
  const h = craftHooks({ local: true, more: true });
  const uniforms = { ...S.uni, uPaint: { value: layer.rt.texture }, uPaintBox: { value: new THREE.Vector4(-X, -Z, 1 / (X * 2), 1 / (Z * 2)) }, uPaintPx: { value: new THREE.Vector2(1.5 / layer.rt.width, 1.5 / layer.rt.height) } };
  return townShader(new THREE.MeshStandardMaterial({ map, roughness: 0.9 }), uniforms, {
    ...h,
    decl: `${h.decl}
      uniform sampler2D uPaint; uniform vec4 uPaintBox; uniform vec2 uPaintPx;
      float thick(vec2 uv) { vec4 q = texture2D(uPaint, uv); return q.a * 0.5 + dot(q.rgb, vec3(0.3)); }`,
    albedo: `${h.albedo}
      vec2 puv = (vWP.xz - uPaintBox.xy) * uPaintBox.zw;
      vec4 wet = texture2D(uPaint, puv);
      vec3 ink = wet.rgb / max(wet.a, 0.004);
      diffuseColor.rgb = mix(diffuseColor.rgb, ink * ink, wet.a);`,
    rough: `${h.rough} roughnessFactor = mix(roughnessFactor, 0.42, wet.a);`,
    normal: `${h.normal}
      { float t0 = thick(puv);
        vec3 lean = vec3(t0 - thick(puv + vec2(uPaintPx.x, 0.0)), 0.0, t0 - thick(puv + vec2(0.0, uPaintPx.y)));
        normal = normalize(normal + (viewMatrix * vec4(lean, 0.0)).xyz * 0.9); }`,
  }, { aux: false, key: 'model|wet' });
}

/** A house of white card that can have a bucket of paint poured over it. */
function coated(S) {
  const h = craftHooks({ local: true, more: true });
  const own = { uFrom: { value: new THREE.Vector4(1, 1, 1, 0) }, uTo: { value: new THREE.Vector4(1, 1, 1, 0) }, uLevel: { value: 9 } };
  const m = townShader(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: S.material.map }), { ...S.uni, ...own }, {
    ...h,
    decl: `${h.decl} uniform vec4 uFrom, uTo; uniform float uLevel;`,
    albedo: `${h.albedo}
      float run = 0.16 * sin(vWP.x * 4.1 + vWP.z * 2.3) + 0.1 * sin(vWP.x * 9.7 - vWP.z * 8.1) - 0.5 * pow(0.5 + 0.5 * sin(vWP.x * 6.3 - vWP.z * 5.7), 7.0);
      vec4 coat = mix(uFrom, uTo, smoothstep(-0.03, 0.03, vWP.y - uLevel - run));
      diffuseColor.rgb *= coat.rgb;`,
    rough: `${h.rough} roughnessFactor = mix(roughnessFactor, 0.4, coat.a);`,
  }, { aux: true, key: 'model|coat' });
  m.userData.craft = true;
  return { material: m, ...own };
}

// ==================================================================== the town

const [BLANK, WALL, ROOF, PANE, EDGE] = ['#ede8dc', '#f7f3e9', '#dcd5c7', '#aaa293', '#fffdf6'];

/** White card houses, round their own middle. */
function house(p, K, kind, w, d, seed) {
  const win = (x, y, z, ry, ww = 0.34, hh = 0.44) => p.at(x, y, z, ry, () => {
    K.block(ww + 0.12, hh + 0.12, 0.05, EDGE, { y: -hh / 2 - 0.06, bevel: 0.01 });
    p.ink(PANE, { gloss: 0.4 }).picture(0, 0, 0.034, ww, hh, null);
  });
  const door = (x, z, ry) => p.at(x, 0, z, ry, () => {
    K.block(0.5, 0.86, 0.07, EDGE, { bevel: 0.01 });
    K.block(0.36, 0.74, 0.1, PANE, { bevel: 0.01 });
    K.block(0.62, 0.1, 0.3, EDGE, { z: 0.12, bevel: 0.02 });
  });
  const chimney = (x, y, z) => {
    K.block(0.3, 0.7, 0.3, WALL, { x, y, z, bevel: 0.02 });
    K.block(0.38, 0.08, 0.38, ROOF, { x, y: y + 0.7, z, bevel: 0.02 });
  };
  /** A body with its gables at both ends of z, and a roof. */
  const gable = (W, D, h, rise, { x = 0, z = 0, ry = 0, over = 0.15 } = {}) => p.at(x, 0, z, ry, () => {
    K.upright([[-W / 2, 0], [W / 2, 0], [W / 2, h], [0, h + rise], [-W / 2, h]], 0, D, WALL, { edge: WALL });
    const a = Math.atan2(rise, W / 2);
    const half = W / 2 + over;
    for (const s of [-1, 1]) p.at((s * half) / 2, h + rise - (Math.tan(a) * half) / 2 + 0.03, 0, { rz: -s * a }, () => K.block(half / Math.cos(a) + 0.05, 0.1, D + over * 2, ROOF, { bevel: 0.02 }));
  });
  if (kind === 'gable') {
    const turned = seed % 2;
    const [W, D] = turned ? [w, d] : [d, w];
    gable(W, D, 1.35, 0.95, { ry: turned ? 0 : Math.PI / 2 });
    chimney(turned ? 0.5 : -w * 0.28, 1.6, turned ? -0.5 : -0.35);
    for (const s of [-1, 1]) {
      win(s * w * 0.29, 0.85, d / 2 + 0.01, 0);
      win((s * w) / 2, 0.85, 0.1, (s * Math.PI) / 2);
    }
    if (turned) win(0, 1.72, d / 2 + 0.01, 0, 0.3, 0.3);
    door(0, d / 2 + 0.02, 0);
  } else if (kind === 'row') {
    for (const [i, h, rise] of [[-1, 1.5, 0.62], [0, 1.95, 0.7], [1, 1.35, 0.6]]) {
      const x = (i * w) / 3;
      const k = (i + seed + 3) % 3;
      gable(w / 3 - 0.03, d - k * 0.14, h, rise, { x, over: 0.07 });
      win(x, h - 0.25, d / 2 - k * 0.07 + 0.01, 0, 0.36, 0.42);
      door(x, d / 2 - k * 0.07 + 0.02, 0);
      if (k) chimney(x + 0.2, h + 0.1, -0.5);
    }
  } else if (kind === 'flat') {
    K.block(w, 2.05, d, WALL, { bevel: 0.03 });
    K.block(w + 0.16, 0.14, d + 0.16, EDGE, { y: 2.05, bevel: 0.03 });
    K.block(w - 0.24, 0.05, d - 0.24, ROOF, { y: 2.17, bevel: 0.01 });
    K.block(0.9, 0.42, 0.8, WALL, { x: -w * 0.24, y: 2.2, z: -0.3, bevel: 0.03 });
    K.turned([[0, 2.5], [0.36, 2.5], [0.36, 2.98], [0, 3.14]], ROOF, { seg: 14 });
    for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]) K.block(0.06, 0.4, 0.06, PANE, { x: a, y: 2.15, z: b, bevel: 0.01 });
    for (const y of [0.72, 1.5]) for (const i of [-1, 0, 1]) {
      if (y < 1 && !i) continue;
      win(i * w * 0.31, y, d / 2 + 0.01, 0, 0.42, 0.42);
    }
    for (const s of [-1, 1]) for (const y of [0.72, 1.5]) win((s * w) / 2, y, 0, (s * Math.PI) / 2, 0.42, 0.42);
    door(0, d / 2 + 0.02, 0);
  } else if (kind === 'shop') {
    gable(d, w, 1.4, 0.8, { ry: Math.PI / 2 });
    chimney(w * 0.3, 1.5, -0.4);
    p.ink(PANE, { gloss: 0.5 }).picture(-w * 0.17, 0.52, d / 2 + 0.02, w * 0.46, 0.66, null);
    K.block(w * 0.5, 0.08, 0.16, EDGE, { x: -w * 0.17, y: 0.1, z: d / 2, bevel: 0.02 });
    door(w * 0.29, d / 2 + 0.02, 0);
    for (let k = 0; k < 7; k++) p.at((k - 3) * (w / 7.2), 1.18, d / 2 + 0.3, { rx: 0.5 }, () => K.block(w / 7.2, 0.05, 0.72, k % 2 ? ROOF : EDGE, { bevel: 0.01 }));
  } else if (kind === 'church') {
    gable(w, d - 0.9, 1.5, 1.05, { z: -0.45 });
    p.at(0, 0, d / 2 - 0.62, 0, () => {
      K.block(1.24, 2.5, 1.24, WALL, { bevel: 0.03 });
      K.block(1.4, 0.12, 1.4, EDGE, { y: 2.5, bevel: 0.03 });
      p.ink(ROOF).at(0, 2.6, 0, Math.PI / 4, (q) => q.cone(0.92, 1.9, 4));
      K.rod([0, 4.4, 0], [0, 4.9, 0], 0.04, EDGE);
      K.rod([-0.16, 4.72, 0], [0.16, 4.72, 0], 0.04, EDGE);
      win(0, 1.9, 0.63, 0, 0.34, 0.6);
      door(0, 0.64, 0);
    });
    for (const s of [-1, 1]) for (const z of [-0.95, -0.1]) win((s * w) / 2, 0.86, z, (s * Math.PI) / 2, 0.28, 0.66);
  }
  // a tree of crumpled paper at one corner
  if (kind !== 'church') p.at((seed % 2 ? 1 : -1) * (w / 2 + 0.3), 0, d / 2 - 0.1, seed, () => {
    K.rod([0, 0, 0], [0, 0.7, 0], 0.06, PANE);
    p.at(0, 1.02, 0, { sy: 1.15 }, (q) => q.ink(EDGE, { kind: CRAFT.paper }).ball(0.44, 7));
  });
}

/** The pride of the town. */
function statue(p, K) {
  K.turned([[0, 0], [1.2, 0], [1.2, 0.22], [1.02, 0.26], [0.84, 0.9], [0.98, 0.96], [0.98, 1.08], [0, 1.08]], WALL, { seg: 28 });
  p.at(0, 1.08, -0.1, -0.5, () => {
    for (const [x, z] of [[-0.24, 0.52], [0.24, 0.52], [-0.24, -0.5], [0.24, -0.5]]) K.rod([x, 0, z], [x * 0.9, 0.95, z * 0.9], 0.1, EDGE, { seg: 8 });
    p.at(0, 1.15, 0, { sx: 0.62, sy: 0.7, sz: 1.15 }, (q) => q.ink(EDGE).ball(0.72, 14));
    p.at(0, 1.5, 0.5, { sx: 0.6, sy: 0.7, sz: 0.8 }, (q) => q.ink(EDGE).ball(0.6, 12));
    p.at(0, 1.62, 1.05, { sx: 0.62, sy: 0.7, sz: 1.35, rx: 0.3 }, (q) => q.ink(WALL).ball(0.36, 12));
    p.at(0, 1.42, 1.44, { sx: 0.8, sy: 0.7, sz: 0.8 }, (q) => q.ink(EDGE).ball(0.3, 10));
    const horn = [[0, 0], [0.34, 0.06], [0.92, 0.02], [1.32, 0.4], [1.1, 0.46], [1.16, 0.86], [0.88, 0.66], [0.8, 1.02], [0.58, 0.68], [0.36, 0.86], [0.3, 0.42], [0, 0.18]];
    for (const s of [-1, 1]) p.at(s * 0.14, 1.86, 0.74, { rx: -0.5, rz: s * 0.12, ry: s * -0.2 }, () => K.upright(horn.map(([x, y]) => [x * s, y]), 0, 0.1, ROOF, { edge: EDGE }));
  });
}

/** What the architect drew on the card before the glue came out. */
function paintPlan(g, w, h) {
  const u = w / (X * 2);
  g.fillStyle = BLANK;
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(u, u);
  const pencil = (a = 0.4, lw = 0.035) => {
    g.strokeStyle = `rgba(96,88,84,${a})`;
    g.lineWidth = lw;
  };
  const line = (...pts) => {
    g.beginPath();
    pts.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](x, z));
    g.stroke();
  };
  // squared paper, very faint
  pencil(0.1, 0.02);
  for (let x = -X; x <= X; x += 1) line([x, -Z], [x, Z]);
  for (let z = -Z; z <= Z; z += 1) line([-X, z], [X, z]);
  // a plot round every house, its lines run on a little at the corners
  for (const [x, z, a, b, ry] of HOUSES) {
    g.save();
    g.translate(x, z);
    g.rotate(-ry);
    pencil(0.42);
    const [p, q] = [a / 2 + 0.75, b / 2 + 0.7];
    for (const s of [-1, 1]) {
      line([-p - 0.3, s * q], [p + 0.3, s * q]);
      line([s * p, -q - 0.3], [s * p, q + 0.3]);
    }
    pencil(0.2, 0.025);
    for (let k = -p + 0.2; k < p; k += 0.32) line([k, q - 0.34], [k + 0.2, q - 0.06]);
    g.restore();
  }
  // the streets, dashed down the middle
  pencil(0.36, 0.05);
  g.setLineDash([0.7, 0.55]);
  line([-X, -0.2], [-3.4, -0.2]);
  line([3.4, -0.2], [X, -0.2]);
  g.setLineDash([]);
  for (const r of [2.6, 2.75]) {
    g.beginPath();
    g.arc(MOOSE[0], MOOSE[1], r, 0, 7);
    g.stroke();
  }
  // measurements and notes
  g.fillStyle = 'rgba(96,88,84,0.55)';
  const note = (text, x, z, size, ry = 0) => {
    g.save();
    g.translate(x, z);
    g.rotate(ry);
    g.scale(1 / u, 1 / u);
    lettering(g, text, 0, 0, 12 * u, size * u, 'rgba(96,88,84,0.62)', { font: 'Saira, sans-serif', weight: 600, style: 'italic' });
    g.restore();
  };
  note('MAIN STREET (KEEP CLEAN)', -10.4, 0.6, 0.62);
  note('MOOSE', 0, 1.5, 0.5);
  note('NO PAINT HERE', 10.6, 0.7, 0.62);
  note('nor here', 5.4, 8.6, 0.55);
  note('white', -10.9, 8.4, 0.55, -0.05);
  note('also white', -5.3, -8.7, 0.55, 0.04);
  note('white', 10.8, -8.6, 0.55, -0.04);
  g.restore();
}

/** Yesterday's news, to keep the table clean. */
function paintNews(g, w, h, head, sub) {
  g.fillStyle = '#d9d3c4';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#3a3634';
  lettering(g, 'THE DAILY GRAVEL', w / 2, h * 0.07, w * 0.9, h * 0.085, '#3a3634', { font: 'Georgia, serif', weight: 700, style: 'normal' });
  g.fillRect(w * 0.05, h * 0.125, w * 0.9, 3);
  lettering(g, head, w / 2, h * 0.21, w * 0.9, h * 0.11, '#2c2826', { font: 'Georgia, serif', weight: 700, style: 'normal' });
  lettering(g, sub, w / 2, h * 0.3, w * 0.86, h * 0.045, '#4a4542', { font: 'Georgia, serif', weight: 400, style: 'italic' });
  g.fillStyle = 'rgba(58,54,52,0.5)';
  for (let c = 0; c < 4; c++) for (let y = 0; y < 34; y++) {
    if (c === 1 && y < 15) continue;
    if (c === 2 && y < 15) continue;
    g.fillRect(w * (0.05 + c * 0.23), h * (0.37 + y * 0.0178), w * (y % 9 === 8 ? 0.11 : 0.2), h * 0.0085);
  }
  g.fillStyle = '#8d877a';
  g.fillRect(w * 0.28, h * 0.37, w * 0.43, h * 0.25);
  g.fillStyle = '#6d675c';
  for (const [x, a, b] of [[0.34, 0.1, 0.12], [0.45, 0.09, 0.17], [0.56, 0.11, 0.1]]) g.fillRect(w * x, h * (0.6 - b), w * a, h * b);
}

function buildTown(S, players) {
  const { kit: K, C } = S;
  K.summer();
  S.table(-1.35, 120);
  const [bx, bz] = [X + EDGING, Z + EDGING];
  S.base([-bx, bx, -bz, bz], { felt: BLANK, kind: KIND.print, frame: 0.85, plate: 'A PERFECTLY WHITE TOWN' });
  // a low wall all the way round
  for (const s of [-1, 1]) {
    K.block(X * 2 + 0.7, 0.42, 0.3, EDGE, { z: s * (Z + 0.2), bevel: 0.06 });
    K.block(0.3, 0.42, Z * 2 + 0.1, EDGE, { x: s * (X + 0.2), bevel: 0.06 });
  }
  // newspaper on the table
  const news = (x, z, ry, head, sub) => {
    const m = S.painting(17, 23, (g, w, h) => paintNews(g, w, h, head, sub), { px: 1024 });
    m.position.set(x, -1.3 + Math.abs(ry) * 0.05, z);
    m.rotation.y = ry;
  };
  news(-20.5, -2.5, 0.16, 'TOWN STILL WHITE', 'Mayor delighted. “Not one spot,” says mayor');
  news(20.5, -3.5, -0.12, 'MOOSE GETS STATUE', 'Moose “not bothered either way”');
  // the paint, in everybody's own colour
  const T = -1.3;
  players.forEach((q, i) => {
    const n = players.length;
    const x = (i - (n - 1) / 2) * 5.2;
    K.paintPot(x, T, -14.6 - (i % 2) * 0.7, paintOf(q.color), { s: 1.15, ry: i * 1.3 });
  });
  K.paintbrush(-20.6, T, 2.2, 1.35, { color: paintOf(players[0].color), len: 10 });
  K.paintbrush(20.4, T, 4.6, -1.2, { color: paintOf(players[players.length - 1].color), len: 10 });
  K.pencil(-19.9, T, -8.4, 1.9, { len: 9 });
  K.ruler(20.2, T, -6.6, 1.72, { len: 14 });
  K.scissors(-20.8, T, 9.2, 0.5, { color: C.brand });
  K.glue?.(20.9, T, 11, 0.4);
}

/** The street sweeper, which Anna has borrowed from the council. */
function sweeperBody(p, K) {
  const [orange, dark] = ['#e8792b', '#3a3634'];
  K.block(2.1, 0.5, 3.4, dark, { y: 0.34, bevel: 0.08 });
  K.block(2.2, 1.0, 1.7, orange, { y: 0.7, z: -0.85, bevel: 0.16, gloss: 0.5 });
  K.block(2.24, 0.16, 1.74, CARD, { y: 1.0, z: -0.85, bevel: 0.04 });
  K.block(2.2, 0.62, 1.5, orange, { y: 0.7, z: 0.85, bevel: 0.14, gloss: 0.5 });
  K.turned([[0, 1.7], [0.5, 1.7], [0.44, 2.2], [0, 2.3]], CARD, { seg: 16 });
  for (const s of [-1, 1]) {
    p.at(s * 0.74, 0.98, 1.62, { rx: Math.PI / 2 }, () => K.turned([[0, 0], [0.2, 0], [0.2, 0.06], [0, 0.1]], '#ffe9a8', { seg: 14, gloss: 0.7, glow: 0.4 }));
    for (const z of [1.0, -1.0]) p.at(s * 1.04, 0.42, z, { rz: Math.PI / 2 }, () => {
      K.turned([[0, -0.16], [0.42, -0.16], [0.42, 0.16], [0, 0.16]], '#2d2826', { seg: 18 });
      for (const q of [-1, 1]) K.turned([[0, q * 0.165], [0.2, q * 0.165]].sort((a, b) => q * (b[0] - a[0])), CARD, { seg: 14 });
    });
    K.rod([s * 0.8, 0.8, 1.5], [s * 1.3, 0.5, 2.2], 0.08, dark);
  }
  K.rod([0, 1.3, 1.1], [0, 1.75, 0.85], 0.05, dark);
  p.at(0, 1.78, 0.82, { rx: 1.1 }, () => K.turned([[0.26, 0], [0.32, 0.04], [0.26, 0.08], [0.24, 0.04]], dark, { seg: 18 }));
}
function broom(p, K) {
  K.turned([[0, 0.32], [0.6, 0.32], [0.62, 0.42], [0, 0.5]], '#e8792b', { seg: 20 });
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * TAU;
    K.rod([Math.cos(a) * 0.52, 0.34, Math.sin(a) * 0.52], [Math.cos(a) * 0.98, 0.03, Math.sin(a) * 0.98], 0.05, k % 2 ? '#7fb7d8' : '#5b97bd', { seg: 4 });
  }
}

class PaintTheTown {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const { scene, camera, stage } = makeSet({
      fov: 30.4,
      wide: 1.7,
      sim: ctx.sim,
      box: [-X - EDGING, X + EDGING, -Z - EDGING, Z + EDGING],
      sun: { size: 24, elev: 50, azim: 222, target: [0, 0, 0], intensity: 3.1 },
      pool: [0, 0, 34, 28],
      lens: { near: [0.7, 1.2], far: [0.5, 1], size: 0.005 },
      look: { hemiIntensity: 1.1 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;

    // the ground in squares: who painted each, what is built on, and which house it belongs to
    this.owner = new Int8Array(NX * NZ).fill(-1);
    this.built = new Uint8Array(NX * NZ);
    this.plot = new Int8Array(NX * NZ).fill(-1);
    this.count = ctx.players.map(() => 0);
    this.houses = HOUSES.map(([x, z, w, d, ry]) => ({ x, z, w, d, c: Math.cos(ry), s: Math.sin(ry), ry, size: 0, by: ctx.players.map(() => 0), owner: -1, worth: WORTH, pour: 9, hop: 0 }));
    this.houses.push({ x: MOOSE[0], z: MOOSE[1], r: MOOSE[2], size: 0, by: ctx.players.map(() => 0), owner: -1, worth: WORTH * 2, pour: 9, hop: 0 });
    this.ground = 0;
    for (let i = 0; i < NX * NZ; i++) {
      const [x, z] = [-X + ((i % NX) + 0.5) * CELL, -Z + (Math.floor(i / NX) + 0.5) * CELL];
      let near = ROUND;
      this.houses.forEach((h, k) => {
        const q = this.gap(h, x, z);
        if (q < near) [near, this.plot[i]] = [q, k];
      });
      this.built[i] = near < 0.06 ? 1 : 0;
      if (this.built[i]) this.plot[i] = -1;
      else {
        this.ground++;
        if (this.plot[i] >= 0) this.houses[this.plot[i]].size++;
      }
    }
    this.total = this.ground + this.houses.reduce((a, h) => a + h.worth, 0);

    this.cars = ctx.players.map((p, i) => {
      const a = (i / n) * TAU + Math.PI / n;
      const ink = paintOf(p.color);
      const c = { p, i, ink, hue: new THREE.Color(ink), x: Math.sin(a) * 5.4, z: -0.2 + Math.cos(a) * 2.6, a, v: 0, joy: [0, 0], dir: a, kx: 0, kz: 0, wide: 0, by: i, spoiled: 0, clean: 0, w: this.tune.width, along: 0, seed: Math.random(), back: null, shares: 0, shown: 0, flips: 0, hits: 0, seen: '', buzz: 0, bad: false };
      if (!ctx.sim) {
        c.mesh = createCar(p, { label: true, labelScale: 1.9 });
        c.mesh.scale.setScalar(0.92);
        scene.add(c.mesh);
      }
      return c;
    });
    this.things = [];
    this.time = 0;
    this.next = 3;
    this.phase = 'play';
    this.flips = 0;
    this.sweeper = null;
    this.news = '';
    if (!ctx.sim) this.dress();
    // everybody starts on a spot of their own
    for (const c of this.cars) this.splat(c.x, c.z, 1.3, c.i, true);
    this.layer?.flush(ctx.engine.renderer);
    if (!ctx.sim) this.place();
    this.updateCamera(0);
  }

  dress() {
    const { stage, scene, ctx } = this;
    buildTown(stage, ctx.players);
    this.layer = new PaintLayer(stage.lowFx ? 26 : 44);
    this.card = stage.painting(X * 2, Z * 2, paintPlan, { px: 2048, y: 0.012 });
    const { map } = this.card.material;
    this.card.material.dispose();
    this.card.material = wetGround(stage, map, this.layer);
    this.houses.forEach((h, k) => {
      const coat = coated(stage);
      h.mesh = stage.solid((p, K) => (k < HOUSES.length ? house(p, K, HOUSES[k][5], h.w, h.d, k) : statue(p, K)), { material: coat.material, at: [h.x, 0, h.z] });
      h.mesh.rotation.y = h.ry || 0;
      h.coat = coat;
      stage.kit.p.at(h.x, 0, h.z, h.ry || 0, () => (h.r ? stage.kit.dot(1.3) : stage.kit.slab(h.w, h.d)));
    });
    stage.finish();
    // a roller behind every car
    for (const c of this.cars) {
      c.rig = new THREE.Group();
      scene.add(c.rig);
      stage.solid((p, K) => {
        K.rod([0, 0.5, 0.75], [0, 0.5, 0.42], 0.05, '#cfd2d3', { kind: KIND.metal, gloss: 0.6 });
        K.rod([-0.72, 0.5, 0.42], [0.72, 0.5, 0.42], 0.05, '#cfd2d3', { kind: KIND.metal, gloss: 0.6 });
        for (const s of [-1, 1]) K.rod([s * 0.72, 0.5, 0.42], [s * 0.72, 0.27, 0], 0.05, '#cfd2d3', { kind: KIND.metal, gloss: 0.6 });
      }, { parent: c.rig });
      c.sleeve = stage.solid((p, K) => p.at(0, 0, 0, { rz: Math.PI / 2 }, () => {
        K.turned([[0.12, -0.66], [0.26, -0.66], [0.28, -0.6], [0.28, 0.6], [0.26, 0.66], [0.12, 0.66]], '#ffffff', { seg: 18, kind: CRAFT.cloth, gloss: 0.3 });
        for (let k = 0; k < 6; k++) p.at(Math.cos(k * 1.05) * 0.27, 0, Math.sin(k * 1.05) * 0.27, -k * 1.05, () => K.block(0.04, 1.2, 0.06, '#dcdcdc', { y: -0.6, bevel: 0.01, kind: CRAFT.cloth }));
      }), { parent: c.rig, material: stage.tint(c.ink, { roughness: 0.5 }) });
      c.sleeve.position.y = 0.27;
      // …and somebody else's paint all over the roof, when it comes to that
      c.mess = stage.solid((p, K) => {
        for (const [x, z, r, s] of [[0, 0, 0.62, 1], [0.35, 0.75, 0.3, 2], [-0.4, -0.7, 0.34, 3]]) p.at(x, 0, z, s, () => K.cut(Array.from({ length: 26 }, (_, i) => {
          const a = (i / 26) * TAU;
          const q = r * (0.8 + 0.28 * Math.max(0, Math.sin(a * 5 + s)) ** 2 + 0.08 * Math.sin(a * 3 + s * 2));
          return [Math.cos(a) * q, Math.sin(a) * q];
        }), 0, 0.1, '#ffffff', { edge: '#e4e4e4', gloss: 0.8 }));
      }, { material: stage.tint('#ffffff'), shadow: false });
      c.mess.visible = false;
    }
    this.pots = Array.from({ length: 3 }, () => stage.solid((p, K) => {
      // a balloon full of paint: it takes the colour of whoever runs it over
      const bands = ['#e6503c', '#fffaf0', '#f2b632', '#fffaf0', '#3f7fc0', '#fffaf0', '#4c9f6a', '#fffaf0'];
      const round = Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12 - 0.5) * Math.PI) * 0.82, 0.88 + Math.sin((i / 12 - 0.5) * Math.PI) * 0.88]);
      bands.forEach((c, k) => p.ink(c, { gloss: 0.85 }).lathe(round, 4, { from: (k / 8) * TAU, to: ((k + 1) / 8) * TAU, crease: 9 }));
      K.turned([[0, 1.72], [0.12, 1.74], [0.24, 1.94], [0, 1.9]], '#c8293c', { seg: 10 });
    }));
    this.bigs = Array.from({ length: 2 }, () => stage.solid((p, K) => {
      // a big roller
      p.at(0, 0.9, 0, { rx: 0.5 }, () => {
        p.at(0, 0, 0, { rz: Math.PI / 2 }, () => K.turned([[0.14, -1.1], [0.42, -1.1], [0.45, -1.0], [0.45, 1.0], [0.42, 1.1], [0.14, 1.1]], '#f2b632', { seg: 20, kind: CRAFT.cloth }));
        K.rod([1.1, 0, 0], [1.3, 0, 0], 0.07, '#cfd2d3', { kind: KIND.metal });
        K.rod([1.3, 0, 0], [1.3, 0, 0.7], 0.07, '#cfd2d3', { kind: KIND.metal });
        K.rod([1.3, 0, 0.7], [0, 0, 0.7], 0.07, '#cfd2d3', { kind: KIND.metal });
        K.rod([0, 0, 0.7], [0, 0, 1.1], 0.07, '#cfd2d3', { kind: KIND.metal });
        K.rod([0, 0, 1.0], [0, 0, 1.9], 0.15, '#c8293c', { gloss: 0.6, seg: 10 });
      });
    }));
    for (const m of [...this.pots, ...this.bigs]) m.visible = false;
    // the sweeper waits outside
    const g = (this.truck = new THREE.Group());
    stage.solid(sweeperBody, { parent: g });
    this.brooms = [-1, 1].map((s) => stage.solid(broom, { parent: g, at: [s * 1.25, 0, 2.3] }));
    this.beacon = stage.lamp((p, K) => K.turned([[0, 0], [0.2, 0], [0.19, 0.24], [0.1, 0.34], [0, 0.36]], '#ffffff', { seg: 14 }), '#ffb52e', { off: '#a35a1c', parent: g, at: [0.7, 1.72, -1.2], bright: 1.2 });
    const anna = (this.anna = createAnna());
    anna.scale.setScalar(0.82);
    anna.position.set(0, 0.32, 0.1);
    g.add(anna);
    g.visible = false;
    scene.add(g);
    this.puffs = makeParticles(scene, { max: 360 });
    this.confetti = makeConfetti(scene, 300);
    this.pops = makePops(scene);
    this.shake = makeShake();
    stage.focus?.set(0, 0, 1);
  }

  /** How far a point is from a house's walls (less than nothing: inside). */
  gap(h, x, z) {
    const [dx, dz] = [x - h.x, z - h.z];
    if (h.r) return Math.hypot(dx, dz) - h.r;
    const lx = Math.abs(dx * h.c - dz * h.s) - h.w / 2;
    const lz = Math.abs(dx * h.s + dz * h.c) - h.d / 2;
    return lx > 0 || lz > 0 ? Math.hypot(Math.max(0, lx), Math.max(0, lz)) : Math.max(lx, lz);
  }
  cell(x, z) {
    const [i, j] = [Math.floor((x + X) / CELL), Math.floor((z + Z) / CELL)];
    return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
  }

  // ------------------------------------------------------------------ paint

  claim(k, who) {
    const was = this.owner[k];
    if (was === who || this.built[k]) return;
    const h = this.houses[this.plot[k]];
    if (was >= 0) {
      this.count[was]--;
      if (h) h.by[was]--;
    }
    this.owner[k] = who;
    if (who >= 0) {
      this.count[who]++;
      if (h) h.by[who]++;
    }
  }
  /** Every square whose middle is within r of a place. */
  round(x, z, r, who) {
    this.squares(x - r, z - r, x + r, z + r, (k, a, b) => Math.hypot(a - x, b - z) <= r && this.claim(k, who));
  }
  /** Every square whose middle a roller goes over between two places: [x, z, heading, half its width]. */
  cover(from, to, who) {
    const [a, b, c, d] = [[from, -1], [from, 1], [to, 1], [to, -1]].map(([[x, z, h, w], s]) => [x + Math.cos(h) * w * s, z - Math.sin(h) * w * s]);
    const xs = [a[0], b[0], c[0], d[0]];
    const zs = [a[1], b[1], c[1], d[1]];
    const side = (p, q, x, z) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
    const inside = (p, q, o, x, z) => {
      const [i, j, k] = [side(p, q, x, z), side(q, o, x, z), side(o, p, x, z)];
      return (i >= -1e-3 && j >= -1e-3 && k >= -1e-3) || (i <= 1e-3 && j <= 1e-3 && k <= 1e-3);
    };
    this.squares(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (k, x, z) => (inside(a, b, c, x, z) || inside(a, c, d, x, z)) && this.claim(k, who));
  }
  squares(x0, z0, x1, z1, fn) {
    const [i0, i1] = [Math.max(0, Math.floor((x0 + X) / CELL)), Math.min(NX - 1, Math.floor((x1 + X) / CELL))];
    const [j0, j1] = [Math.max(0, Math.floor((z0 + Z) / CELL)), Math.min(NZ - 1, Math.floor((z1 + Z) / CELL))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * NX + i, -X + (i + 0.5) * CELL, -Z + (j + 0.5) * CELL);
  }
  splat(x, z, r, who, quiet = false) {
    this.round(x, z, r, who);
    this.layer?.add({ from: [x, z, Math.random() * TAU, r / 0.62], kind: 1, seed: Math.random(), ink: this.cars[who].hue });
    if (quiet) return;
    for (let k = 0; k < 26; k++) this.puffs?.emit({ pos: { x, y: 0.5, z }, vel: { x: Math.sin(k * 2.4) * r * 1.6, y: 5 + (k % 4), z: Math.cos(k * 2.4) * r * 1.6 }, spread: 2, color: this.cars[who].ink, size: 0.34, grow: 0.5, life: 0.75, gravity: 16 });
  }

  /** The roller's part of a step. */
  roll(c, dt) {
    c.w += ((c.wide > 0 ? this.tune.wide : this.tune.width) - c.w) * Math.min(1, dt * 9);
    const at = [c.x - Math.sin(c.a) * 1.55, c.z - Math.cos(c.a) * 1.55, c.a, c.w / 2];
    const from = c.back || at;
    const d = Math.hypot(at[0] - from[0], at[1] - from[1]);
    c.back = at;
    if (d < 0.002 || c.clean > 0) return;
    const was = c.along;
    c.along += d;
    this.cover(from, at, c.by);
    const wet = ([x, z, a, w]) => [x, z, a, w + 0.07];
    this.layer?.add({ from: wet(from), to: wet(at), seed: c.seed, along: [was, c.along], ink: this.cars[c.by].hue });
  }

  /** Whose is it now? */
  deeds() {
    for (const h of this.houses) {
      let top = -1;
      h.by.forEach((q, i) => {
        if (q > (h.by[top] ?? 0)) top = i;
      });
      if (top < 0 || top === h.owner || h.by[top] < h.size * 0.42 || h.by[top] < (h.by[h.owner] ?? 0) * 1.12 + 1) continue;
      const c = this.cars[top];
      if (this.cars[h.owner]) this.ctx.feel(this.cars[h.owner].p, '', 'tick');
      this.ctx.feel(c.p, 'Your house!', 'good');
      h.owner = top;
      h.hop = 1;
      c.flips++;
      this.flips++;
      if (!this.ctx.sim) this.pour(h, c);
      this.ctx.sfx.pop();
    }
  }
  pour(h, c) {
    const { uFrom, uTo, uLevel } = h.coat;
    uFrom.value.copy(uTo.value);
    uTo.value.set(c.hue.r, c.hue.g, c.hue.b, 1);
    h.pour = h.r ? 4.2 : 4;
    uLevel.value = h.pour;
    for (let k = 0; k < 10; k++) this.puffs.emit({ pos: { x: h.x + Math.sin(k * 2.4), y: 2.4, z: h.z + Math.cos(k * 2.4) }, vel: { x: Math.sin(k * 2.4) * 3, y: 3, z: Math.cos(k * 2.4) * 3 }, spread: 1.4, color: c.ink, size: 0.32, grow: 0.5, life: 0.6, gravity: 14 });
    if (h.r) {
      this.pops.pop('MOOSE!', { x: h.x, y: 4.6, z: h.z }, '#ffe08a', 1.5);
      this.news = `${esc(c.p.name)} has the moose! It counts double`;
      this.newsAt = this.time;
    }
  }
  share(i) {
    return (this.count[i] + this.houses.reduce((a, h) => a + (h.owner === i ? h.worth : 0), 0)) / this.total;
  }

  // ------------------------------------------------------------------ driving

  step(dt) {
    this.time += dt;
    for (const c of this.cars) this.drive(c, dt);
    this.bump();
    for (const c of this.cars) this.roll(c, dt);
    this.finds(dt);
    this.sweep(dt);
    this.deeds();
    for (const c of this.cars) c.shares = this.share(c.i);
  }

  drive(c, dt) {
    const { tune } = this;
    if (c.wide > 0 && (c.wide -= dt) <= 0) this.sendView(c);
    if (c.clean > 0 && (c.clean -= dt) <= 0) this.sendView(c);
    if (c.spoiled > 0 && (c.spoiled -= dt) <= 0) {
      c.by = c.i;
      this.sendView(c);
    }
    const [x, y] = c.joy;
    const mag = Math.min(1, Math.hypot(x, y) * 1.12);
    if (mag > 0.2) c.dir = Math.atan2(x, -y);
    const off = wrap(c.dir - c.a);
    if (mag > 0.2) c.a += clamp(off, -tune.turn * dt, tune.turn * dt);
    const want = mag > 0.2 ? mag * tune.speed * (0.4 + 0.6 * Math.max(0, Math.cos(off))) : 0;
    c.v += clamp(want - c.v, -24 * dt, 19 * dt);
    c.kx *= Math.exp(-dt * 4.5);
    c.kz *= Math.exp(-dt * 4.5);
    c.x += (Math.sin(c.a) * c.v + c.kx) * dt;
    c.z += (Math.cos(c.a) * c.v + c.kz) * dt;
    this.walls(c);
  }
  /** Out of the houses, and off the wall. */
  walls(c) {
    c.x = clamp(c.x, -X + R, X - R);
    c.z = clamp(c.z, -Z + R, Z - R);
    for (const h of this.houses) {
      const [dx, dz] = [c.x - h.x, c.z - h.z];
      if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      if (h.r) {
        const d = Math.hypot(dx, dz) || 1e-6;
        if (d >= h.r + R) continue;
        c.x = h.x + (dx / d) * (h.r + R);
        c.z = h.z + (dz / d) * (h.r + R);
        continue;
      }
      const [lx, lz] = [dx * h.c - dz * h.s, dx * h.s + dz * h.c];
      const [ex, ez] = [clamp(lx, -h.w / 2, h.w / 2), clamp(lz, -h.d / 2, h.d / 2)];
      let [ox, oz] = [lx - ex, lz - ez];
      const d = Math.hypot(ox, oz);
      if (d >= R) continue;
      let [px, pz] = [0, 0];
      if (d > 1e-6) [px, pz] = [ex + (ox / d) * R, ez + (oz / d) * R];
      else if (h.w / 2 - Math.abs(lx) < h.d / 2 - Math.abs(lz)) [px, pz] = [Math.sign(lx || 1) * (h.w / 2 + R), lz];
      else [px, pz] = [lx, Math.sign(lz || 1) * (h.d / 2 + R)];
      c.x = h.x + px * h.c + pz * h.s;
      c.z = h.z - px * h.s + pz * h.c;
      [ox, oz] = [0, 0];
    }
  }
  bump() {
    const { cars } = this;
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) {
        const [a, b] = [cars[i], cars[j]];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz);
        if (d >= 2 * R || d < 1e-6) continue;
        const [nx, nz] = [dx / d, dz / d];
        const push = R - d / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const va = Math.sin(a.a) * a.v * nx + Math.cos(a.a) * a.v * nz + a.kx * nx + a.kz * nz;
        const vb = Math.sin(b.a) * b.v * nx + Math.cos(b.a) * b.v * nz + b.kx * nx + b.kz * nz;
        const rel = va - vb;
        if (rel < 1.5) continue;
        a.kx -= nx * rel * 0.55;
        a.kz -= nz * rel * 0.55;
        b.kx += nx * rel * 0.75;
        b.kz += nz * rel * 0.75;
        if (rel < 5) continue;
        // a hard knock spills some paint: the faster one's
        const [q, o] = Math.abs(va) > Math.abs(vb) ? [a, b] : [b, a];
        this.splat((a.x + b.x) / 2, (a.z + b.z) / 2, 1.15, q.by);
        q.hits++;
        o.buzz++;
        o.bad = true;
        this.ctx.sfx.thud();
        this.shake?.kick(0.2);
        this.sendView(o);
      }
  }

  // ------------------------------------------------------------------ balloons, rollers and the sweeper

  finds(dt) {
    const { tune } = this;
    if ((this.next -= dt) <= 0 && this.time < TIME - 4 && this.things.length < 3) {
      this.next = tune.every * (0.75 + Math.random() * 0.5);
      let at = null;
      for (let k = 0; k < 40 && !at; k++) {
        const [x, z] = [(Math.random() * 2 - 1) * (X - 1.4), (Math.random() * 2 - 1) * (Z - 1.4)];
        if (this.houses.some((h) => this.gap(h, x, z) < 1.1)) continue;
        if (this.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 4.4 - k * 0.08) || this.things.some((o) => Math.hypot(o.x - x, o.z - z) < 5)) continue;
        at = [x, z];
      }
      const kind = Math.random() < 0.62 ? 'balloon' : 'big';
      const mesh = (kind === 'balloon' ? this.pots : this.bigs)?.find((m) => !m.visible);
      if (at && (mesh || this.ctx.sim)) {
        this.things.push({ x: at[0], z: at[1], kind, t: 0, mesh });
        if (mesh) mesh.visible = true;
        this.ctx.sfx.ding();
      }
    }
    for (const o of this.things) {
      o.t += dt;
      const c = this.cars.find((q) => Math.hypot(q.x - o.x, q.z - o.z) < R + 0.75);
      if (!c || o.t < 0.25) continue;
      this.things = this.things.filter((q) => q !== o);
      if (o.mesh) o.mesh.visible = false;
      c.buzz++;
      c.bad = false;
      if (o.kind === 'big') {
        c.wide = tune.wideTime;
        this.ctx.sfx.boost();
        this.pops?.pop('BIG ROLLER!', { x: o.x, y: 3, z: o.z }, '#ffe08a', 1.3);
      } else this.burst(o, c);
      this.sendView(c);
      this.ctx.feel(c.p, o.kind === 'big' ? 'Big roller!' : 'SPLAT!', 'great');
    }
  }
  /** Paint everywhere, and over everybody near it. */
  burst(o, c) {
    const { tune, ctx } = this;
    this.splat(o.x, o.z, tune.splat, c.i);
    ctx.sfx.splat();
    this.shake?.kick(0.5);
    this.pops?.pop(['SPLAT!', 'SPLOSH!', 'SPLODGE!'][Math.floor(Math.random() * 3)], { x: o.x, y: 3, z: o.z }, '#fffaf0', 1.7);
    for (const q of this.cars) {
      if (q === c || Math.hypot(q.x - o.x, q.z - o.z) > tune.splat + 1.4) continue;
      q.by = c.i;
      q.spoiled = tune.spoiled;
      q.buzz++;
      q.bad = true;
      this.news = `${esc(q.p.name)} is painting for ${esc(c.p.name)}!`;
      this.newsAt = this.time;
      this.pops?.pop('YUCK!', { x: q.x, y: 3.2, z: q.z }, '#ffb0a0', 1.1);
      this.sendView(q);
      ctx.feel(q.p, 'Yuck!', 'bad');
    }
  }

  sweep(dt) {
    const { sfx } = this.ctx;
    if (!this.sweeper) {
      if (this.time < SWEEP) return;
      const side = Math.random() < 0.5 ? 1 : -1;
      const pts = ROUTE.map(([x, z]) => new THREE.Vector3(x * side, 0, z));
      this.sweeper = { path: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), d: 0, x: pts[0].x, z: pts[0].z, a: 0, along: 0 };
      this.sweeper.len = this.sweeper.path.getLength();
      this.news = 'Oh no. Anna has found the street sweeper.';
      this.newsAt = this.time;
      if (this.truck) this.truck.visible = true;
      for (const k of [0, 0.36, 0.72]) sfx.beep(k);
      this.anna?.userData.pose('point');
      return;
    }
    const s = this.sweeper;
    if (s.done) return;
    s.d += dt * this.tune.sweep;
    const u = s.d / s.len;
    if (u >= 1) {
      s.done = true;
      if (this.truck) this.truck.visible = false;
      return;
    }
    const at = s.path.getPointAt(u);
    const to = s.path.getTangentAt(u);
    const was = s.along;
    s.along = s.d;
    [s.x, s.z, s.a] = [at.x, at.z, Math.atan2(to.x, to.z)];
    if (Math.floor(s.along / 5) !== Math.floor(was / 5)) sfx.brush();
    const [bx, bz] = [s.x + to.x * 1.6, s.z + to.z * 1.6];
    const now = [bx, bz, s.a, 2.1];
    const from = s.back || now;
    s.back = now;
    this.cover(from, now, -1);
    this.layer?.add({ from, to: now, kind: 2, seed: 0.4, along: [was, s.along], ink: SOAP });
    // whoever is in the way is given a wash as well
    for (const c of this.cars) {
      const [dx, dz] = [c.x - bx + to.x * 1.2, c.z - bz + to.z * 1.2];
      const q = Math.hypot(dx, dz) || 1e-6;
      if (q > 2.1 + R * 0.7) continue;
      const side = Math.sign(dx * to.z - dz * to.x) || 1;
      c.kx = (dx / q) * 6 + to.z * side * 5 + to.x * 3;
      c.kz = (dz / q) * 6 - to.x * side * 5 + to.z * 3;
      if (c.clean > 0) continue;
      c.clean = 1.7;
      c.spoiled = 0;
      c.by = c.i;
      c.buzz++;
      c.bad = true;
      sfx.splash();
      this.pops?.pop('SQUEAKY CLEAN!', { x: c.x, y: 3, z: c.z }, '#cfe8f4', 1.15);
      for (let k = 0; k < 12; k++) this.puffs?.emit({ pos: { x: c.x, y: 0.8, z: c.z }, vel: { x: Math.sin(k * 2.4) * 2, y: 2.4, z: Math.cos(k * 2.4) * 2 }, spread: 1.4, color: k % 2 ? '#ffffff' : '#cfe8f4', size: 0.5, grow: 1.4, life: 0.9 });
      this.sendView(c);
      this.ctx.feel(c.p, 'Squeaky clean!', 'bad');
    }
  }

  // ------------------------------------------------------------------ phones

  view(p) {
    const c = this.cars.find((x) => x.p === p);
    let text = 'Paint the town! Over everybody else, too';
    if (this.phase !== 'play') text = 'Rollers down!';
    else if (c.clean > 0) text = 'Squeaky clean… your roller needs a moment';
    else if (c.by !== c.i) text = `Yuck! You’re painting for ${this.cars[c.by].p.name}!`;
    else if (c.wide > 0) text = 'Big roller! Go go go!';
    return { screen: 'mg', controls: 'joystick', name: 'Paint the Town', text, buzz: c.buzz, bad: c.bad };
  }
  sendView(c) {
    const v = this.view(c.p);
    const key = `${v.text}|${v.buzz}`;
    if (key === c.seen) return;
    c.seen = key;
    this.ctx.setView(c.p, v);
  }
  input(p, msg) {
    const c = this.cars.find((x) => x.p === p);
    if (c && msg.t === 'joy') c.joy = [clamp(Number(msg.x) || 0, -1, 1), clamp(Number(msg.y) || 0, -1, 1)];
  }

  // ------------------------------------------------------------------ what you see

  updateCamera(dt) {
    const s = this.shake?.offset(dt);
    this.camera.position.set(0, 38, 17.6);
    if (s) this.camera.position.addScaledVector(s, 0.7);
    this.camera.lookAt(0, 0, -0.75);
  }
  place() {
    for (const c of this.cars) {
      const m = c.mesh;
      m.position.set(c.x, 0, c.z);
      m.rotation.y = c.a;
      m.userData.state.moving = clamp(c.v / 8, 0, 1);
      c.rig.position.set(c.x - Math.sin(c.a) * 1.55, 0, c.z - Math.cos(c.a) * 1.55);
      c.rig.rotation.y = c.a;
      c.rig.scale.set(c.w / this.tune.width, 1, 1);
      c.sleeve.rotation.x = c.along / 0.28;
      c.sleeve.material.color.set(c.clean > 0 ? '#f4efe3' : this.cars[c.by].ink);
      c.mess.visible = c.spoiled > 0;
      if (c.mess.visible) {
        const k = Math.min(1, (this.tune.spoiled - c.spoiled) / 0.16) * Math.min(1, c.spoiled / 0.25);
        c.mess.material.color.set(this.cars[c.by].ink);
        c.mess.position.set(c.x, slim(c.p) ? 1.95 : 1.5, c.z);
        c.mess.rotation.y = c.a;
        c.mess.scale.setScalar(Math.max(0.01, k) * (slim(c.p) ? 0.55 : 1));
      }
    }
  }

  effects(dt, t) {
    this.layer.flush(this.ctx.engine.renderer);
    this.place();
    for (const c of this.cars) {
      c.mesh.userData.tick(dt, t);
      if (c.v > 5 && c.clean <= 0 && this.phase === 'play' && Math.random() < dt * 7) this.puffs.emit({ pos: { x: c.back[0], y: 0.3, z: c.back[1] }, vel: { x: 0, y: 2.6, z: 0 }, spread: 2.6, color: this.cars[c.by].ink, size: 0.17, grow: 0.4, life: 0.4, gravity: 12 });
      if (c.wide > 0 && Math.random() < dt * 9) this.puffs.emit({ pos: { x: c.back[0] + (Math.random() - 0.5) * 2, y: 0.4, z: c.back[1] }, vel: { x: 0, y: 3.4, z: 0 }, spread: 2, color: this.cars[c.by].ink, size: 0.24, grow: 0.4, life: 0.5, gravity: 12 });
    }
    for (const h of this.houses) {
      if (h.pour > -1.2) {
        h.pour -= dt * 9.5;
        h.coat.uLevel.value = h.pour;
      }
      h.hop = Math.max(0, h.hop - dt * 1.9);
      const k = Math.sin(h.hop * Math.PI * 2.5) * h.hop;
      h.mesh.position.y = Math.max(0, k) * 0.7;
      h.mesh.scale.set(1 - k * 0.1, 1 + k * 0.2, 1 - k * 0.1);
    }
    for (const o of this.things) {
      const k = Math.min(1, o.t / 0.3);
      const b = o.kind === 'balloon' ? Math.sin(t * 5 + o.x) * 0.06 : 0;
      o.mesh.position.set(o.x, Math.abs(Math.sin(t * 2.6 + o.x)) * 0.35, o.z);
      o.mesh.scale.set(k * (1 + b), k * (1 - b) * (1 + Math.sin(k * Math.PI) * 0.3), k * (1 + b));
      o.mesh.rotation.y = t * 0.9;
    }
    const s = this.sweeper;
    if (s && !s.done) {
      this.truck.position.set(s.x, Math.abs(Math.sin(t * 14)) * 0.04, s.z);
      this.truck.rotation.y = s.a;
      this.brooms.forEach((b, i) => (b.rotation.y = (i ? 1 : -1) * t * 11));
      this.beacon.userData.set(Math.sin(t * 12) > 0);
      this.anna.userData.tick(dt, t);
      if (Math.random() < dt * 26) this.puffs.emit({ pos: { x: s.x + Math.sin(s.a) * 2.4 + (Math.random() - 0.5) * 4, y: 0.25, z: s.z + Math.cos(s.a) * 2.4 + (Math.random() - 0.5) * 3 }, vel: { x: 0, y: 1.2, z: 0 }, spread: 1.2, color: Math.random() < 0.6 ? '#ffffff' : '#cfe8f4', size: 0.5, grow: 1.5, life: 0.9 });
    }
    this.puffs.update(dt);
    this.confetti.update(dt);
    this.pops.update(dt);
    this.updateCamera(dt);
  }

  bar(values, names = false) {
    return `<div class="mg-share">${this.cars.map((c, i) => {
      const v = values[i] * 100;
      return `<i class="${bright(c.ink) ? 'dark' : ''}" style="width:${v.toFixed(1)}%;--c:${c.ink}">${names && v > 12 ? `<small>${esc(c.p.name)}</small>` : ''}${v >= 5 ? `${Math.round(v)}` : ''}</i>`;
    }).join('')}</div>`;
  }
  board() {
    if (this.phase === 'play') {
      const left = Math.max(0, TIME - this.time);
      // (four times a second is plenty)
      const beat = Math.floor(this.time * 4);
      if (beat !== this.beat) {
        this.beat = beat;
        this.strip = left < SECRET ? '<div class="mg-share secret"><b>Who has the most?</b></div>' : this.bar(this.cars.map((c) => c.shares));
      }
      const news = this.news && this.time - this.newsAt < 2.6 ? `<div class="mg-news">${this.news}</div>` : '';
      return `<div class="mg-row"><div class="mg-timer small${left < SECRET ? ' last-call' : ''}">${Math.ceil(left)}</div>${this.strip}</div>${news}`;
    }
    const w = this.winner && this.t > this.told ? `<div class="mg-big">${esc(this.winner.p.name)} painted the town!</div>` : '';
    return `<div class="mg-row">${this.bar(this.cars.map((c) => c.shown), true)}</div>${w}`;
  }

  /** The count: the smallest first. */
  reckon(dt) {
    this.t += dt;
    const order = [...this.cars].sort((a, b) => a.shares - b.shares);
    const each = order.length > 4 ? 0.5 : 0.65;
    order.forEach((c, k) => {
      const u = clamp((this.t - 1 - k * each) / (each * 0.85), 0, 1);
      if (u > 0 && !c.shown) {
        this.ctx.sfx.note(k);
        for (const h of this.houses) if (h.owner === c.i) h.hop = 1;
      }
      c.shown = c.shares * (1 - (1 - u) ** 2);
    });
    this.told = 1 + order.length * each;
    this.winner = order[order.length - 1];
    if (this.t > this.told && !this.cheered) {
      this.cheered = true;
      const w = this.winner;
      this.ctx.sfx.crowdCheer();
      w.mesh?.userData.cheer?.(8);
      this.confetti?.burst({ x: w.x, y: 2.5, z: w.z }, [w.ink, '#eec064', '#fffaf0'], 140, 8);
    }
    return this.t > this.told + 1.5;
  }

  play() {
    const { engine, hud, sfx } = this.ctx;
    this.running = true;
    for (const c of this.cars) this.sendView(c);
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        let over = false;
        if (this.phase === 'play') {
          this.step(dt);
          if (this.time >= TIME) {
            this.phase = 'count';
            this.t = 0;
            sfx.whistle();
            for (const c of this.cars) {
              c.v = 0;
              c.joy = [0, 0];
              c.shares = this.share(c.i);
              this.sendView(c);
            }
          }
        } else over = this.reckon(dt);
        if (!this.ctx.sim) this.effects(dt, t);
        hud.mg(this.board());
        if (!over) return;
        this.running = false;
        this.off();
        const results = rankBy(this.cars.map((c) => ({ id: c.p.id, value: c.shares, label: `${(c.shares * 100).toFixed(1)}% of the town` })), true);
        this.off = this.ctx.sim ? null : engine.onUpdate((d, tt) => this.effects(d, tt));
        resolve(results);
      });
    });
  }

  labState() {
    return { scores: Object.fromEntries(this.cars.map((c) => [c.p.id, Math.round(c.shares * 1000)])), out: [] };
  }
  labExtra() {
    return { painted: this.count.reduce((a, b) => a + b, 0) / this.ground, flips: this.flips, spread: Math.max(...this.cars.map((c) => c.shares)) - Math.min(...this.cars.map((c) => c.shares)) };
  }
  dispose() {
    this.off?.();
    this.layer?.dispose();
  }
}
const SOAP = new THREE.Color(BLANK);

/** Heads for whatever is not its own colour; how far ahead it looks is a matter of skill. */
function bot(game, p, skill, rng) {
  const c = game.cars.find((x) => x.p === p);
  let wait = 0;
  let dir = rng() * TAU;
  let far = null;
  let farT = 0;
  const gain = (k) => (k < 0 || game.built[k] ? 0 : game.owner[k] === c.i ? 0 : (game.owner[k] < 0 ? 1 : 1.15) + (game.plot[k] >= 0 ? 0.35 : 0));
  /** The neighbourhood with the most to paint, not too far away. */
  const scout = () => {
    let best = null;
    for (let q = 0; q < 5 + skill * 14; q++) {
      const [x, z] = [(rng() * 2 - 1) * (X - 1.5), (rng() * 2 - 1) * (Z - 1.5)];
      let g = 0;
      for (let k = 0; k < 12; k++) g += gain(game.cell(x + Math.sin(k * 2.4) * k * 0.2, z + Math.cos(k * 2.4) * k * 0.2));
      g -= Math.hypot(x - c.x, z - c.z) * 0.45;
      if (!best || g > best.g) best = { x, z, g };
    }
    return best;
  };
  return {
    step(dt, t, view, send) {
      if (!game.running || game.phase !== 'play') return;
      if ((farT -= dt) <= 0 || Math.hypot(far.x - c.x, far.z - c.z) < 1.6) {
        far = scout();
        farT = 2 + rng() * 1.5;
      }
      if ((wait -= dt) > 0) return;
      wait = 0.1 + (1 - skill) * 0.32 + rng() * 0.08;
      let best = -1e9;
      let to = dir;
      const reach = 1.8 + skill * 4.4;
      for (let k = 0; k < 18; k++) {
        const a = ((k + rng() * 0.6) / 18) * TAU;
        const [sx, cz] = [Math.sin(a), Math.cos(a)];
        let g = 0;
        for (let d = 0.6; d < reach; d += 0.45) {
          const [x, z] = [c.x + sx * d, c.z + cz * d];
          if (Math.abs(x) > X - R || Math.abs(z) > Z - R || game.houses.some((h) => Math.abs(h.x - x) < 3.4 && Math.abs(h.z - z) < 3.4 && game.gap(h, x, z) < R * 0.9)) {
            g -= Math.max(0, 2.6 - d) * 3;
            break;
          }
          g += gain(game.cell(x, z)) * (1 - (d / reach) * 0.55);
        }
        g += Math.cos(a - c.a) * 1.1 + Math.cos(a - Math.atan2(far.x - c.x, far.z - c.z)) * 1.5;
        for (const o of game.things) {
          const q = Math.hypot(o.x - c.x, o.z - c.z);
          if (q < 4 + skill * 7) g += Math.max(0, Math.cos(a - Math.atan2(o.x - c.x, o.z - c.z))) ** 4 * (2.5 + skill * 4) * (1 - q / 13);
        }
        const s = game.sweeper;
        if (s && !s.done && Math.hypot(s.x - c.x, s.z - c.z) < 6) g -= Math.cos(a - Math.atan2(s.x + Math.sin(s.a) * 3 - c.x, s.z + Math.cos(s.a) * 3 - c.z)) * 4 * skill;
        g += (rng() - 0.5) * (1 - skill) * 7;
        if (g > best) [best, to] = [g, a];
      }
      dir = to;
      const k = 0.72 + skill * 0.28;
      send({ t: 'joy', x: Math.sin(dir) * k, y: -Math.cos(dir) * k });
    },
  };
}

export default {
  id: 'paint-the-town',
  ownEnd: true, // (says itself how it ended)
  name: 'Paint the Town',
  howTo: 'Your car tows a paint roller through a perfectly white town. Paint as much of it as you can, over everybody else’s colour too. Paint all around a house and the house is yours. Paint balloons go off in your colour, and anyone standing close paints for you for a while.',
  controlsText: 'Steer',
  practice: 16,
  create: (ctx) => new PaintTheTown(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { speed: [6.5, 9.5, 0.25], width: [1.1, 1.7, 0.05], wide: [2.2, 3.4, 0.1], splat: [2, 3.4, 0.1], spoiled: [2, 5, 0.25], every: [2.5, 6, 0.25] },
  labGoals: { duration: [40, 60] },
  labChecks: (records) => {
    const all = (k) => records.map((q) => q.extra?.[k]).filter(Number.isFinite);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return [
      { name: 'painted', value: mean(all('painted')), lo: 0.8, hi: 1, softLo: 0.5, softHi: 1.1, weight: 1 },
      { name: 'houses changing hands', value: mean(all('flips')), lo: 18, hi: 60, softLo: 8, softHi: 110, weight: 1 },
      { name: 'first to last', value: mean(all('spread')), lo: 0.05, hi: 0.2, softLo: 0.01, softHi: 0.4, weight: 1 },
    ];
  },
};
