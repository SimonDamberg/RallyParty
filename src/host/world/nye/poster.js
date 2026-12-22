// Look C, "Screen Print": the town as a travel poster printed in a handful of inks. Every
// surface is flat: its own ink in the light, a deeper one in the shade, and where they meet
// the edge breaks up into the grain of the print. No gradients, no gloss, no blur. Distance is
// shown the way posters show it, in flat bands of lighter blue. Fireworks are drawn as
// starbursts.
import * as THREE from 'three';
import { sceneryTime } from '../scenery/textures.js';
import { Kit, TAU, V3 } from './kit.js';
import { townShader } from './fields.js';
import { KIND, stamp } from './pen.js';
import { circle, rect, shape, starShape } from './pictures.js';
import { TownWorld } from './town.js';
import { mix, noise, rng } from './util.js';

/** The inks. Everything in the picture is one of these, or one of them printed over another. */
const INK = {
  paper: '#f7ead0',
  navy: '#16224a',
  blue: '#2f5590',
  ice: '#9fc3d6',
  snow: '#f3eee0',
  red: '#c8342f',
  burgundy: '#830017',
  mustard: '#f2ad35',
  coral: '#ec7a4d',
  teal: '#1f5a63',
};

class PosterKit extends Kit {
  constructor(o) {
    super(o);
    this.snowT = 0.16;
    this.icicles = false;
    this.sill = false;
  }
  wall(w, h, d, color, o = {}) {
    super.wall(w, h, d, color, { ...o, foot: 1, head: 1 });
  }
  /** Snow is a crisp slab. */
  snowOn(w, d, t, o = {}) {
    this.p.ink(this.C.snow, { kind: KIND.snow }).box(w, t * 0.85, d, { x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, skip: 'd' });
  }
  roof(w, run, rise, o = {}) {
    super.roof(w, run, rise, o);
  }
  /** A flat sheet of snow with a few rounded drips along the eave. */
  snowRoof(x0, x1, ze, ye, yr, { seed = 1, lod = 2 }) {
    const p = this.p;
    const L = Math.hypot(ze, yr - ye);
    const dz = ze / L;
    const dy = (ye - yr) / L;
    const T = this.snowT;
    const w = x1 - x0;
    const n = lod > 1 ? Math.max(6, Math.round(w / 0.22)) : 1;
    p.ink(this.C.snow, { kind: KIND.snow });
    for (const s of [1, -1]) {
      const [a, b] = s > 0 ? [x0, x1] : [x1, x0];
      const edge = (u) => {
        if (lod < 2) return L * 0.86;
        const x = u * w * 0.62 + seed * 2.3;
        const i = Math.floor(x);
        const f = x - i;
        const long = 0.1 + 0.3 * noise(i * 3.1 + 0.5, seed);
        return Math.min(L * 1.0, L * 0.72 + L * long * Math.sqrt(Math.max(0, 1 - (f * 2 - 1) ** 2)));
      };
      const P = (u, d, h) => [mix(a, b, u), yr + d * dy + h * dz, s * (d * dz - h * dy)];
      p.sheet(n, [0, 1], (u, v) => P(u, edge(u) * (1 - v), T));
      p.sheet(n, [0, 1], (u, v) => P(u, edge(u), T * v));
      // its cut ends
      for (const [u, f] of [[0, 1], [1, -1]]) {
        const q = [P(u, edge(u), 0), P(u, edge(u), T), P(u, 0, T), P(u, 0, 0)];
        if (f > 0) p.quad(q[0], q[1], q[2], q[3]);
        else p.quad(q[3], q[2], q[1], q[0]);
      }
    }
  }
  /** Windows are flat shapes of colour. */
  window(x, y, z, w, h, pic, { glow = 1, frame = this.C.trim, lod = 2 } = {}) {
    if (pic === 'lancet' || pic === 'louvre' || pic === 'rose') return this.arch(x, y, z, w, h, pic, { glow: 1, frame, round: pic === 'rose' });
    const p = this.p;
    if (lod > 1) p.ink(frame).picture(x, y, z + 0.012, w + 0.16, h + 0.16, null);
    p.ink('#ffffff', { glow: glow > 0.3 ? 1 : 0.0 }).picture(x, y, z + 0.025, w, h, this.atlas.get(pic));
  }
  lantern(x, y, z, s = 1) {
    this.p.at(x, y, z, { s }, () => this.p.ink(this.C.lampGlow, { glow: 1 }).box(0.16, 0.24, 0.16, {}));
  }
  bulb(x, y, z, r = 0.07, color = this.C.bulb) {
    this.p.ink(color, { glow: 1 });
    this.p.at(x, y, z, 0, (p) => p.ball(r * 1.15, 6));
  }

  // --- trees: plain tapering shapes, snow lying down one side -------------------------------
  fir(k, lod = 2) {
    const { C } = this;
    return stamp(this.p.white, (p) => {
      const R = rng(k * 77 + 5);
      const near = lod > 1;
      const tiers = near ? 4 : 2;
      const seg = near ? 14 : 7;
      p.ink(C.bark).cyl(0.16, 0.14, 0.6, 7, { cap: false });
      const H = 4.4;
      for (let i = 0; i < tiers; i++) {
        const t = i / tiers;
        const y0 = 0.42 + (H - 1.1) * t * 0.92;
        const r = mix(1.42, 0.62, t) * (0.96 + R() * 0.08);
        const h = (H / tiers) * 1.5;
        p.ink(i % 2 ? C.fir : C.firDark, { kind: KIND.needle });
        p.lathe([[0.05, y0 + 0.12], [r, y0], [0.0, y0 + h]], seg, { crease: 0.2 });
        if (!near) continue;
        // snow on the side away from the wind
        p.ink(C.snow, { kind: KIND.snow });
        const turn = 2.2 + R() * 0.4;
        p.sheet(7, [0, 0.55, 1], (u, v) => {
          const a = turn + u * 2.3;
          const q = mix(0.93 - 0.3 * Math.abs(u * 2 - 1) ** 2, 0.06, v);
          const rr = r * q + 0.035;
          return [Math.cos(a) * rr, y0 + h * (1 - q) + 0.02, -Math.sin(a) * rr];
        });
      }
    });
  }
  boughs(p, { r, y, h, n }) {
    const { C } = this;
    // a ring of scallops
    const seg = n * 3;
    const at = (u) => 0.84 + 0.16 * Math.abs(Math.sin(u * n * Math.PI));
    const pt = (u, rr, yy) => [Math.cos(u * TAU) * rr, yy, -Math.sin(u * TAU) * rr];
    p.ink(C.fir, { kind: KIND.needle });
    p.sheet(seg, [0, 1], (u, v) => pt(u, r * mix(at(u), 0.12, v), y + h * 0.75 * v), { closed: true });
    p.ink(C.firDark, { kind: KIND.needle });
    p.sheet(seg, [0, 1], (u, v) => pt(u, r * mix(0.12, at(u), v), y + 0.15 * (1 - v)), { closed: true });
  }

  // --- people: a coat, a head, a hat ------------------------------------------------------------
  person(o) {
    const { p, C } = this;
    const lod = o.lod ?? 2;
    const coat = C.coats[o.hue % C.coats.length];
    const hat = C.coats[(o.hue * 5 + 3) % C.coats.length];
    const skin = C.skin[(o.hue * 3) % C.skin.length];
    const w = (o.hue % 41) / 41;
    const ink = (c) => p.ink(c, { kind: KIND.person, gloss: w });
    const S = lod > 1 ? 10 : 6;
    let tip = null;
    p.at(o.x, o.y, o.z, { ry: o.ry, s: o.s }, () => {
      if (lod > 1) {
        ink(C.trousers);
        for (const s of [-1, 1]) p.at(s * 0.1, 0, 0, 0, (q) => q.cyl(0.07, 0.07, 0.34, 6, { cap: false }));
      }
      ink(coat);
      p.lathe(o.k === 1 ? [[0, 0.22], [0.32, 0.22], [0.1, 0.98], [0, 0.98]] : [[0, 0.28], [0.25, 0.28], [0.2, 0.9], [0.1, 0.98], [0, 0.98]], S);
      const arm = (s, up) => {
        const c = up ? [s * 0.36, 1.32, 0.1] : [s * 0.3, 0.46, 0.1];
        ink(coat);
        p.tube([[s * 0.16, 0.84, 0], c], 0.06, lod > 1 ? 5 : 3);
        return c;
      };
      if (lod > 1) arm(-1, o.wave && o.k === 2);
      const h = lod > 1 || o.wave ? arm(1, o.wave) : null;
      if (o.wave) tip = V3(...h).applyMatrix4(p.m);
      ink(skin);
      p.at(0, 1.13, 0, 0, (q) => q.ball(0.155, lod > 1 ? 10 : 6));
      ink(hat);
      p.at(0, 1.15, 0, 0, (q) => q.lathe([[0.17, 0], [0.17, 0.08], [0, 0.26]], S));
      if (lod > 1) {
        ink(C.scarves[o.hue % C.scarves.length]);
        p.at(0, 0.93, 0, 0, (q) => q.lathe([[0.15, 0], [0.15, 0.09]], 10));
      }
    });
    return tip;
  }

  // --- the circuit's furniture -------------------------------------------------------------------
  /** Spaces are flat discs with a ring of paper round them. */
  space(n) {
    const { p, C } = this;
    p.at(n.pos.x, 0, n.pos.z, n.type === 'drs' ? Math.atan2(-n.dir.z, n.dir.x) : 0, () => {
      p.ink(C.padBase).lathe([[1.5, 0], [1.5, 0.16]], 40);
      p.ink(C.padRing, { glow: 0.7 }).disc(1.5, 40, { y: 0.16 });
      p.ink('#ffffff', { glow: 0.8 }).disc(1.28, 40, { y: 0.17, uv: this.atlas.get(`pad:${n.type}`) });
    });
    return 0.17;
  }
  kerb(run, side, hw, skip) {
    const { p, C } = this;
    const step = 4;
    const n = Math.floor((run.length - 1) / step);
    for (let k = 0; k < n; k++) {
      const pts = run.slice(k * step, k * step + step + 1);
      if (pts.some(skip)) continue;
      const a = hw - 0.02;
      const prof = [[a, 0.0], [a, 0.1], [a + 0.7, 0.1], [a + 0.7, 0]];
      p.ink(C.kerb[k % 2], { glow: 0.25 });
      p.sweep(pts, side > 0 ? prof : prof.map(([o, y]) => [-o, y]).reverse());
    }
  }
  /** The ploughed snow: one clean step. */
  bank(run) {
    const { p, C } = this;
    p.ink(C.snow, { kind: KIND.snow });
    const prof = [[-0.62, -0.05], [-0.4, 0.4], [0.55, 0.4], [0.85, -0.05]];
    p.sweep(run.pts, prof, { taper: 1.2, along: (i, d) => ({ h: 0.85 + 0.35 * noise(d * 0.16 + run.side * 9, 4), w: 0.9 + 0.25 * noise(d * 0.21, 12) }) });
  }
  lampPost(x, y, z, h = 3.5) {
    const { p, C } = this;
    p.at(x, y, z, 0, () => {
      p.ink(C.iron).cyl(0.075, 0.055, h, 6, { cap: false });
      p.ink(C.iron).cyl(0.2, 0.2, 0.12, 8);
      p.ink(C.lampGlow, { glow: 1 });
      p.at(0, h + 0.2, 0, 0, (q) => q.ball(0.27, 10));
      p.ink(C.iron);
      p.at(0, h + 0.42, 0, 0, (q) => q.lathe([[0.2, 0], [0.05, 0.12]], 8));
    });
  }
}

// ------------------------------------------------------------------------------- the shader
/** Speckle for the grain: smooth noise with its values spread evenly, so any threshold covers its share. */
function speckTexture(n = 256) {
  const R = rng(41);
  let a = Float32Array.from({ length: n * n }, () => R());
  const K = [0, 0.19, 0.62, 0.19, 0];
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let k = -2; k <= 2; k++) b[j * n + i] += K[k + 2] * a[((j + dy * k + n) % n) * n + ((i + dx * k + n) % n)];
    a = b;
  }
  const order = Uint32Array.from({ length: n * n }, (_, i) => i).sort((i, j) => a[i] - a[j]);
  const data = new Uint8Array(n * n * 4);
  order.forEach((i, r) => data.fill((r / (n * n)) * 255, i * 4, i * 4 + 4));
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Inks and light shared by every surface: flat tones, and grain where they meet. */
const PRINT = /* glsl */ `
  uniform sampler2D uSpeck;
  uniform vec3 uMoonInk, uShadeInk, uDeepInk, uLampInk, uSnowInk, uSnow[5], uHaze0, uHaze1;
  uniform vec2 uHazeAt;
  uniform vec3 uKey, uTone;
  uniform float uGrain;
  float gGrain;
  // The speckle lies on the surface (it doesn't swim when the camera moves), at whichever of
  // two neighbouring sizes suits the distance.
  float speck(vec3 wp, vec3 n) {
    #ifdef PRINT_MOVING
      return textureLod(uSpeck, gl_FragCoord.xy / (256.0 * uGrain), 0.0).r - 0.5;
    #else
      vec3 a = abs(n);
      vec2 q = a.y > 0.6 ? wp.xz : (a.x > a.z ? wp.zy : wp.xy);
      float l = log2(max(1e-5, sqrt(length(dFdx(q)) * length(dFdy(q)))) * uGrain * 256.0);
      float s = exp2(floor(l));
      float f = smoothstep(0.3, 0.7, fract(l));
      float g = mix(textureLod(uSpeck, q / s, 0.0).r, textureLod(uSpeck, q / (s * 2.0) + 0.37, 0.0).r, f) - 0.5;
      return clamp(g / sqrt(f * f + (1.0 - f) * (1.0 - f)), -0.5, 0.5);
    #endif
  }
  // a flat step from 0 to 1 at t, whose edge breaks up into grain over a width w
  float step2(float t, float v, float w) { return smoothstep(t - 0.16 * w, t + 0.16 * w, v + gGrain * w); }
  // stone and ice have inks of their own: by night, by moonlight, under a lamp and right under it
  vec3 ownInk(vec3 night, vec3 moon, vec3 lamp, vec3 core, float key, float lampK) {
    vec3 c = mix(night, moon, step2(uTone.x, key, 0.16));
    c = mix(c, lamp, step2(uTone.z, lampK, 0.26));
    return mix(c, core, step2(uTone.z * 3.4, lampK, 0.8));
  }
`;
const FINAL = /* glsl */ `
  {
    vec3 ink = diffuseColor.rgb;
    gGrain = speck(vWP, bnP);
    // snow has its own five inks; everything else is overprinted with blue by night and yellow by lamplight
    bool snowy = kind == 1.0;
    vec3 rel = ink / uSnowInk;
    vec3 cMoon = snowy ? uSnow[0] * rel : ink * uMoonInk;
    vec3 cShade = snowy ? uSnow[1] * rel : ink * uShadeInk;
    vec3 cDeep = snowy ? uSnow[2] * rel : ink * uDeepInk;
    vec3 cLamp = snowy ? uSnow[3] * rel : ink * uLampInk;
    vec3 cCore = snowy ? uSnow[4] * rel : ink * mix(uLampInk, vec3(1.0, 0.97, 0.88), 0.6);
    // how much light falls here: the moon (and its shadows), the open sky, the nearest lamp
    float key = clamp(dot(bnP, uKey), 0.0, 1.0) * keyShade;
    float lampK = max(lampP.r, max(lampP.g, lampP.b));
    vec3 c = mix(cShade, cMoon, step2(uTone.x, key + openP * 0.06, 0.16));
    c = mix(c, cDeep, step2(uTone.y, 1.0 - openP, 0.3));
    c = mix(c, cLamp, step2(uTone.z, lampK, 0.26));
    c = mix(c, cCore, step2(uTone.z * 4.2, lampK, 0.8));
    PRINT_EXTRA
    // things that shine by themselves are printed as they are
    c = mix(c, ink, clamp(vAux.y * 1.6, 0.0, 1.0));
    // distance: flat bands of haze
    float far = clamp((length(vWP.xz - cameraPosition.xz) - uHazeAt.x) / (uHazeAt.y - uHazeAt.x), 0.0, 1.0);
    float band = floor(far * 5.0 + gGrain * 0.8 + 0.3) / 5.0;
    c = mix(c, mix(uHaze0, uHaze1, band), clamp(band, 0.0, 1.0) * 0.8 * (1.0 - vAux.y * 0.55));
    outgoingLight = c;
  }
`;

export default class PosterWorld extends TownWorld {
  static lookId = 'poster';
  static Kit = PosterKit;
  static palette = {
    brand: INK.burgundy,
    gold: INK.mustard,
    snow: INK.snow,
    snowWorn: '#dcdcd4',
    ice: INK.ice,
    walls: [INK.mustard, INK.red, INK.paper, INK.coral, INK.blue, '#f0d9a8', INK.burgundy, INK.teal],
    roofs: [INK.navy, INK.burgundy, INK.navy, INK.teal],
    trim: INK.paper,
    plinth: INK.navy,
    stone: '#6f86a6',
    stoneLight: '#d9d3c2',
    brick: INK.red,
    brickDark: INK.burgundy,
    copper: INK.teal,
    spire: INK.navy,
    castle: INK.coral,
    timberRed: INK.red,
    doors: [INK.burgundy, INK.navy, INK.teal, INK.red],
    shops: [INK.burgundy, INK.navy, INK.teal, INK.red, INK.navy],
    awnings: [[INK.red, INK.paper], [INK.navy, INK.paper], [INK.teal, INK.paper], [INK.mustard, INK.paper]],
    canopy: [INK.red, INK.paper],
    garage: INK.coral,
    garageKind: 0,
    teams: [INK.red, INK.mustard, INK.blue, INK.teal, INK.burgundy, INK.ice],
    wood: '#a8532f',
    woodLight: INK.coral,
    woodDark: INK.burgundy,
    iron: INK.navy,
    boats: [INK.red, INK.teal, INK.mustard, INK.burgundy],
    fir: '#1d4f5c',
    firDark: '#173a4c',
    hedge: INK.teal,
    bark: INK.navy,
    lampGlow: '#ffe08a',
    bulb: '#ffd76a',
    flame: INK.coral,
    treeBulbs: ['#ffd76a', INK.paper, INK.coral],
    baubles: [INK.red, INK.mustard, INK.paper],
    coats: [INK.red, INK.blue, INK.mustard, INK.teal, INK.burgundy, INK.coral, INK.navy, INK.paper],
    scarves: [INK.paper, INK.mustard, INK.red, INK.ice],
    trousers: INK.navy,
    skin: ['#f3c39a', '#e8a878', '#b8734a', '#8a5236', '#f8d6b0'],
    wares: [INK.red, INK.mustard, INK.teal, INK.coral, INK.blue, INK.paper],
    room: ['#ffcf5c', '#ffcf5c', '#ffcf5c'],
    litWindows: ['win0', 'win1', 'win2', 'win3', 'win0'],
    litShare: 0.62,
    deep: INK.burgundy,
    curtain: 'rgba(0,0,0,0)',
    curtain2: 'rgba(0,0,0,0)',
    lampshade: INK.paper,
    glass: [INK.navy, INK.navy, 'rgba(0,0,0,0)'],
    shelf: INK.burgundy,
    bread: [INK.coral, '#c9672f', INK.paper, '#a8532f'],
    goods: [INK.red, INK.blue, INK.burgundy, INK.teal, INK.navy, INK.paper, INK.coral],
    flowers: [INK.red, INK.paper, INK.coral, INK.burgundy],
    cakes: [INK.coral, INK.paper, INK.burgundy, INK.ice],
    clockFace: INK.paper,
    ink: INK.navy,
    doorWood: INK.burgundy,
    glassArt: [INK.mustard, INK.coral, INK.paper, INK.mustard, INK.ice, INK.coral],
    louvre: INK.burgundy,
    signInk: INK.paper,
    signBoard: INK.navy,
    signGold: INK.mustard,
    pads: {
      start: [INK.paper, INK.navy],
      boost: ['#2a8a63', INK.paper],
      penalty: [INK.red, INK.paper],
      radio: ['#2f6fb5', INK.paper],
      hazard: [INK.mustard, INK.navy],
      drs: ['#1f8f95', INK.paper],
      quiz: ['#7b4aa0', INK.paper],
    },
    padRing: INK.paper,
    padBase: INK.navy,
    kerb: [INK.red, INK.paper],
    track: INK.navy,
    pitLane: '#24345f',
    water: INK.navy,
    rink: '#b4dbe8',
  };
  static look = {
    ...TownWorld.look,
    camOverview: 20,
    sunElev: 27,
    sunAzim: 122,
    sunIntensity: 3,
    sunColor: '#ffffff',
    hemiSky: '#ffffff',
    hemiGround: '#ffffff',
    hemiIntensity: 1.4,
    envIntensity: 0,
    exposure: 1,
    bloom: 0,
    toneMapping: 'none',
    saturation: 1,
    contrast: 1,
    vignette: 0,
    paper: 0.5,
    fogColor: INK.blue,
    fogNear: 2000,
    fogFar: 3000,
    lamp: 1,
    glow: 1,
    wrap: 0.6,
    flood: 0,
    startLights: 1.6,
  };
  keepsInk = false;

  constructor(o) {
    super(o);
    const c = (h) => ({ value: new THREE.Color(h) });
    const snow = ['#a9cbe0', '#6f98c2', '#4b74a6', '#fae0a6', '#fff2d2'];
    this.print = {
      uSnowInk: c(this.C.snow),
      uSnow: { value: snow.map((h) => new THREE.Color(h)) }, // in moonlight, in shade, deep in shade, under a lamp, right under it
      uMoonInk: { value: new THREE.Color(0.7, 0.8, 0.95) },
      uShadeInk: { value: new THREE.Color(0.24, 0.33, 0.6) },
      uDeepInk: { value: new THREE.Color(0.13, 0.19, 0.42) },
      uLampInk: { value: new THREE.Color(1.0, 0.76, 0.42) },
      uHaze0: c('#355a92'),
      uHaze1: c('#5a80b0'),
      uHazeAt: { value: new THREE.Vector2(150, 430) },
      uKey: { value: V3(0, 1, 0) },
      uTone: { value: V3(0.3, 0.44, 0.4) },
      uSpeck: { value: speckTexture() },
      uGrain: { value: 1 },
    };
  }
  applyLook(look) {
    super.applyLook(look);
    this.print.uKey.value.copy(this.board._sunOffset).normalize();
  }
  lightOptions() {
    return { reach: 0.74, colors: { lamp: '#ffffff', window: '#ffffff', shop: '#ffffff', fire: '#ffffff', tree: '#ffffff', rink: '#ffffff' }, power: { window: 0.55, tree: 0.7 }, shade: 0.9 };
  }
  /**
   * Every surface is printed: the light three works out is only used for its shadows.
   * extra: more GLSL before the glow and the haze (c is the colour so far); moving: for cars.
   */
  printed(hooks = {}, { extra = '', moving = false } = {}) {
    return {
      ...hooks,
      pars: '#include <shadowmask_pars_fragment>',
      decl: `${moving ? '#define PRINT_MOVING' : ''}\n${PRINT}\nfloat keyShade, openP; vec3 bnP, lampP;\n${hooks.decl || ''}`,
      light: /* glsl */ `
        bnP = bn;
        openP = open;
        lampP = lampLight(A, B, bn, up);
        keyShade = getShadowMask();
        ${hooks.light || ''}`,
      final: FINAL.replace('PRINT_EXTRA', extra),
    };
  }
  hooks() {
    return this.printed({
      albedo: /* glsl */ `
        vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-4);
        if (kind == 3.0) {
          // a few bricks picked out here and there
          vec2 b = vec2(dot(vWP.xz, t) * 1.2, vWP.y * 2.6);
          b.x += 0.5 * mod(floor(b.y), 2.0);
          float r = hash12(floor(b));
          vec2 f = abs(fract(b) - 0.5);
          float w = max(fwidth(b.x), fwidth(b.y));
          diffuseColor.rgb *= 1.0 - 0.24 * step(0.84, r) * step(f.x, 0.44) * step(f.y, 0.4) * (1.0 - smoothstep(0.25, 0.6, w));
        } else if (kind == 2.0) {
          float s = dot(abs(wn.y) > 0.7 ? vWP.xz : vec2(dot(vWP.xz, t), 0.0), vec2(1.0, 0.0)) * 2.4;
          diffuseColor.rgb *= 1.0 - 0.18 * step(0.45, abs(fract(s) - 0.5)) * (1.0 - smoothstep(0.15, 0.5, fwidth(s)));
        }`,
    });
  }
  groundHooks() {
    return this.printed(
      {
        decl: /* glsl */ `uniform sampler2D uSurf;`,
        albedo: /* glsl */ `
          vec4 S = texture2D(uSurf, fieldUv(vWP.xz));
          float n1 = texture2D(uDetail, vWP.xz * 0.035).g - 0.5;
          float fw = fwidth(vWP.x) + fwidth(vWP.z);
          float aa = 0.02 + 0.6 * fwidth(max(S.r, S.b));
          float pave = smoothstep(0.5 - aa, 0.5 + aa, max(S.r, S.b)) * smoothstep(0.88, 0.94, wn.y);
          float path = smoothstep(0.5, 0.54, S.g + n1 * 0.5);
          // paving: a pattern of short strokes in a second ink
          float cob = texture2D(uDetail, vWP.xz * 0.16).b;
          float stroke = smoothstep(0.36, 0.28, cob) * (1.0 - smoothstep(0.12, 0.5, fw));
          vec3 stone = mix(vec3(0.53, 0.3, 0.29), vec3(0.27, 0.12, 0.17), stroke);
          kind = pave > 0.5 ? 11.0 : 1.0;
          diffuseColor.rgb = pave > 0.5 ? stone : diffuseColor.rgb * mix(vec3(1.0), vec3(0.84, 0.86, 0.9), path);`,
      },
      { extra: 'if (kind == 11.0) c = ownInk(ink * vec3(0.3, 0.5, 0.95), ink * vec3(0.52, 0.86, 1.4), ink, ink * vec3(1.3, 1.45, 1.4), key + openP * 0.06, lampK);' },
    );
  }
  trackHooks({ pit = false } = {}) {
    return this.printed(
      {
        decl: `float tLine;`,
        albedo: /* glsl */ `
          float x = vUv.x * 2.0 - 1.0;
          float aa = fwidth(x);
          // long dry-brush strokes along the road; near a lamp they catch its light
          float s = texture2D(uDetail, vec2(vUv.x * 0.9, vUv.y * 0.012)).a * 0.6 + texture2D(uDetail, vec2(vUv.x * 2.1, vUv.y * 0.05)).r * 0.4;
          float stroke = smoothstep(0.585, 0.615, s);
          float lampA = max(A.r, max(A.g, A.b)) * uLamp;
          vec3 wet = mix(vec3(0.05, 0.095, 0.24), vec3(0.5, 0.24, 0.1), smoothstep(0.3, 1.1, lampA));
          diffuseColor.rgb = mix(diffuseColor.rgb, wet, stroke);
          tLine = ${pit ? '1.0 - smoothstep(0.045, 0.045 + aa, abs(abs(x) - 0.84))' : '1.0 - smoothstep(0.028, 0.028 + aa, abs(abs(x) - 0.86))'};
          tLine *= lineOpen;
          diffuseColor.rgb = mix(diffuseColor.rgb, ${pit ? 'vec3(0.89, 0.42, 0.036)' : 'vec3(0.93, 0.82, 0.62)'}, tLine);`,
      },
      { extra: 'c = mix(ink * mix(vec3(0.62, 0.7, 0.86), vec3(1.0), step2(uTone.x * 0.6, key, 0.16)), ink, max(step2(uTone.z, lampK, 0.26), tLine * 0.6));' },
    );
  }
  waterHooks() {
    return this.printed({
      albedo: /* glsl */ `
        // ripples cut as long lens shapes
        vec2 q = vWP.xz * vec2(0.16, 0.9);
        q.x += 0.5 * mod(floor(q.y), 2.0) + hash12(vec2(floor(q.y), 1.0)) * 3.0 + uTime * 0.05 * (mod(floor(q.y), 2.0) * 2.0 - 1.0);
        float r = hash12(floor(q));
        vec2 f = fract(q) - 0.5;
        float lens = step(abs(f.y), 0.2 * (1.0 - pow(abs(f.x) / (0.2 + 0.28 * r), 2.0)));
        float warm = step(0.5, B.a * 0.0 + hash12(floor(q) + 4.0));
        float near = lampMirror(vWP, vec3(0.0, 1.0, 0.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.24, 0.44), lens * step(0.3, r));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.55, 0.12), lens * step(0.25, near) * step(0.35, r));`,
    });
  }
  iceHooks() {
    return this.printed(
      {
      albedo: /* glsl */ `
        vec2 q = vWP.xz;
        float m = 0.0;
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          vec2 c = q - vec2(-35.5 + sin(fi * 2.4) * 9.0, 3.2 + cos(fi * 3.1) * 6.0);
          float r = length(c) * (0.55 + fi * 0.1);
          m = max(m, step(0.93, abs(fract(r) * 2.0 - 1.0)) * step(0.52, texture2D(uDetail, vec2(atan(c.y, c.x) * 0.24, floor(r) * 0.17)).g));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.97, 0.94), m);`,
      },
      { extra: 'c = ownInk(ink * vec3(0.3, 0.42, 0.66), ink * vec3(0.62, 0.78, 0.95), ink, min(ink * 1.35, vec3(0.95)), key + openP * 0.06, lampK);' },
    );
  }
  surface(kind, hooks, params, options = {}) {
    return super.surface(kind, hooks, params, { ...options, uniforms: { ...options.uniforms, ...this.print } });
  }
  townMaterial() {
    Object.assign(this.uni, this.print);
    return super.townMaterial();
  }
  /** Cars are printed too: their own paint stays strong, with one hard highlight along their upper edges. */
  carMaterial(m) {
    const o = Object.fromEntries(['color', 'map', 'transparent', 'opacity', 'side', 'emissive', 'emissiveMap', 'emissiveIntensity', 'vertexColors', 'alphaTest', 'polygonOffset', 'polygonOffsetFactor'].map((k) => [k, m[k]]));
    const c = new THREE.MeshStandardMaterial({ ...o, roughness: 0.9 });
    c.name = m.name;
    const shiny = m.clearcoat > 0.3;
    const hooks = this.printed(
      {},
      {
        moving: true,
        // (their light always comes from the camera's upper left, so they read the same everywhere)
        extra: /* glsl */ `
          vec3 vd = normalize(cameraPosition - vWP);
          float hero = dot(bnP, normalize(vec3(0.0, 0.95, 0.0) + vd * 0.7 + normalize(cross(vd, vec3(0.0, 1.0, 0.0))) * 0.75));
          float tone = step2(0.42, hero, 0.05);
          c = mix(ink * vec3(0.36, 0.42, 0.68), ink * mix(vec3(0.9, 0.95, 1.0), vec3(1.0, 0.96, 0.86), step2(uTone.z, lampK, 0.1)), tone);
          ${shiny ? 'c = mix(c, mix(ink, vec3(0.97, 0.9, 0.78), 0.62), smoothstep(0.95, 0.96, dot(bnP, normalize(vec3(0.0, 1.0, 0.0) + vd))));' : ''}`,
      },
    );
    hooks.final = hooks.final.replace('outgoingLight = c;', 'outgoingLight = c + totalEmissiveRadiance;');
    return townShader(c, this.uni, hooks, { aux: false, key: `posterCar${shiny ? 1 : 0}` });
  }

  // ------------------------------------------------------------------------------ the sky
  buildSky(board) {
    const uniforms = { uTime: sceneryTime, c0: { value: new THREE.Color('#ec8f5c') }, c1: { value: new THREE.Color('#8a83a6') }, c2: { value: new THREE.Color('#44699f') }, c3: { value: new THREE.Color('#274a86') }, c4: { value: new THREE.Color(INK.navy) }, cream: { value: new THREE.Color(INK.paper) }, uGrain: this.print.uGrain, uSpeck: this.print.uSpeck };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 c0, c1, c2, c3, c4, cream;
        uniform float uGrain;
        uniform sampler2D uSpeck;
        varying vec3 vDir;
        float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float edge(float t, float v, float w, float g) { return smoothstep(t - 0.13 * w - 0.03, t + 0.13 * w + 0.03, v + g * w); }
        void main() {
          vec3 d = normalize(vDir);
          float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
          float az = degrees(atan(d.x, -d.z));
          // (the speckle is pinned to the dome, one speck about a pixel wide)
          vec2 sq = vec2(az, el) / (0.0583 * 256.0);
          float g = textureLod(uSpeck, sq, 0.0).r - 0.5;
          // flat bands, their edges sprayed
          vec3 col = c0;
          col = mix(col, c1, edge(1.4, el + sin(az * 0.05) * 0.3, 1.4, g));
          col = mix(col, c2, edge(4.4, el + sin(az * 0.04 + 1.0) * 0.6, 3.4, g));
          col = mix(col, c3, edge(10.5, el + sin(az * 0.031 + 2.0) * 1.4, 6.0, g));
          col = mix(col, c4, edge(21.0, el, 9.0, g));
          // a big flat moon over the cathedral, in a paler ring
          float r = length(vec2(az + 2.2, el - 2.9));
          col = mix(col, mix(col, cream, 0.26), 1.0 - edge(4.9, r, 0.9, g));
          col = mix(col, cream, 1.0 - smoothstep(3.15, 3.2, r));
          // stars: four-pointed, few
          vec2 uv = vec2(az, el) / 5.2;
          vec2 k = floor(uv);
          float h = h12(k);
          if (h < 0.34 && r > 6.0 && el > 3.4) {
            vec2 o = (vec2(h12(k + 3.0), h12(k + 8.0)) - 0.5) * 0.6;
            vec2 q = abs(fract(uv) - 0.5 - o);
            float s = 0.018 + 0.05 * h12(k + 5.0);
            col = mix(col, cream, step(sqrt(q.x) + sqrt(q.y), sqrt(s) * 1.25));
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat);
    this.sky.renderOrder = -2;
    this.sky.frustumCulled = false;
    this.sky.userData.lab = 'sky';
    const size = new THREE.Vector2();
    this.sky.onBeforeRender = (r) => (this.print.uGrain.value = r.getDrawingBufferSize(size).y / 720);
    board.scene.add(this.sky);
  }
  buildHorizon(board) {
    // three flat rows of hills, open in the middle where the moon stands
    const layer = (z, y1, dy, color, seed, tree) => {
      const n = 420;
      const s = new THREE.Shape();
      s.moveTo(-800, -10);
      for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * 1600;
        const land = (y1 + dy * (noise(x * 0.006 + seed * 9, seed) - 0.5) * 2) * (1 - 0.62 * Math.exp(-((x / 110) ** 2)));
        s.lineTo(x, land + (i % 2 ? tree * (0.5 + noise(i * 0.7, seed) * 0.6) : 0));
      }
      s.lineTo(800, -10);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false }));
      m.position.z = z;
      m.userData.lab = 'sky';
      board.scene.add(m);
    };
    layer(-520, 42, 18, '#5b7fae', 3, 0);
    layer(-400, 28, 13, '#3a5f98', 2, 6);
    layer(-300, 16, 9, '#24437c', 1, 6);
  }
  pictures() {
    const pane = (g, w, h, C, across = [0.36]) => {
      rect(g, 0, 0, w, h, C.room[0]);
      return () => {
        rect(g, w * 0.46, 0, w * 0.08, h, C.trim);
        for (const y of across) rect(g, 0, h * y, w, w * 0.08, C.trim);
      };
    };
    return {
      win0: (g, w, h, C) => pane(g, w, h, C)(),
      win1: (g, w, h, C) => {
        const bars = pane(g, w, h, C, [0.2]);
        starShape(g, w * 0.5, h * 0.55, w * 0.36, w * 0.16, 7, C.brand);
        bars();
      },
      win2: (g, w, h, C) => {
        const bars = pane(g, w, h, C, [0.3]);
        shape(g, C.brand, [w * 0.12, h * 0.94], [w * 0.5, h * 0.6], [w * 0.88, h * 0.94]);
        bars();
        for (let i = 0; i < 5; i++) rect(g, w * (0.18 + i * 0.145), h * (0.78 - (2 - Math.abs(i - 2)) * 0.12), w * 0.06, h * 0.14, C.trim);
      },
      win3: (g, w, h, C) => {
        const bars = pane(g, w, h, C);
        rect(g, 0, 0, w * 0.22, h, INK.coral);
        rect(g, w * 0.78, 0, w * 0.22, h, INK.coral);
        bars();
      },
      dark: (g, w, h, C) => {
        rect(g, 0, 0, w, h, C.glass[0]);
        shape(g, '#2a3f70', [0, 0], [w * 0.7, 0], [0, h * 0.6]);
        rect(g, w * 0.46, 0, w * 0.08, h, C.trim);
        rect(g, 0, h * 0.36, w, w * 0.08, C.trim);
      },
      clock: (g, w, h, C) => {
        circle(g, w / 2, h / 2, w / 2, C.clockFace);
        for (let i = 0; i < 12; i++) {
          g.save();
          g.translate(w / 2, h / 2);
          g.rotate((i / 12) * TAU);
          rect(g, -w * 0.022, -h * 0.45, w * 0.044, h * (i % 3 ? 0.08 : 0.14), C.ink);
          g.restore();
        }
        circle(g, w / 2, h / 2, w * 0.05, C.ink);
      },
      case: (g, w, h, C) => rect(g, 0, 0, w, h, C.room[0]),
    };
  }

  // ------------------------------------------------------------------------------ fireworks
  /** Drawn, not simulated: starbursts of tapering strokes with a dot at each end. */
  fireworks(board, sparklers) {
    return new Bursts(board.scene, { sites: this.plan.fireworks, sparklers: sparklers.slice(0, 30) });
  }
}

/** Graphic fireworks: each burst is one instanced fan of strokes, scaled and turned as it opens. */
class Bursts {
  constructor(scene, { sites, sparklers }) {
    this.sites = sites;
    this.colors = [INK.mustard, INK.paper, '#e8473c', INK.ice, INK.coral].map((c) => new THREE.Color(c));
    this.turn = Math.floor(Math.random() * 60);
    this.pool = [];
    this.mode = 'calm';
    this.wait = 0.4;
    this.volley = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    // a stroke: a tapering blade from the middle outwards, and a dot past its end
    const make = (n, dots) => {
      const pos = [];
      const idx = [];
      const id = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const long = k % 2 ? 0.72 : 1;
        const put = (r, w) => {
          pos.push(c * r - s * w, s * r + c * w, 0);
          id.push(r);
          return pos.length / 3 - 1;
        };
        const w = 0.026;
        const q = [put(0.22, -w * 0.3), put(0.22, w * 0.3), put(long * 0.84, w), put(long * 0.84, -w)];
        idx.push(q[0], q[3], q[2], q[0], q[2], q[1]);
        if (!dots) continue;
        const m = pos.length / 3;
        const [dx, dy] = [c * long * 0.97, s * long * 0.97];
        pos.push(dx, dy, 0);
        id.push(long);
        for (let j = 0; j < 10; j++) {
          const b = (j / 10) * TAU;
          pos.push(dx + Math.cos(b) * 0.046, dy + Math.sin(b) * 0.046, 0);
          id.push(long);
          idx.push(m, m + 1 + j, m + 1 + ((j + 1) % 10));
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('reach', new THREE.Float32BufferAttribute(id, 1));
      g.setIndex(idx);
      return g;
    };
    this.shapes = [make(24, true), make(32, false), make(16, true)];
    this.trailGeo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
    this.sparks = sparklers.map((s, i) => {
      const m = new THREE.Mesh(this.shapes[2], new THREE.MeshBasicMaterial({ color: this.colors[i % 2], side: THREE.DoubleSide, toneMapped: false, fog: false }));
      m.position.copy(s);
      m.scale.setScalar(0.42);
      m.onBeforeRender = (r, sc, cam) => m.quaternion.copy(cam.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), Math.floor(sceneryTime.value * 8 + i) * 1.3));
      scene.add(m);
      return m;
    });
  }
  addSparkler() {}
  setMode(m) {
    if (m !== this.mode) {
      this.mode = m;
      this.wait = Math.min(this.wait, 0.3);
    }
  }
  cheer(n = 4) {
    this.volley = Math.max(this.volley, n);
    this.wait = Math.min(this.wait, 0.1);
  }
  launch() {
    // the next colour, shape and place each time, so that neighbours differ
    const turn = this.turn++;
    const site = this.sites[(turn * 3) % this.sites.length];
    let b = this.pool.find((q) => q.done);
    if (!b) {
      if (this.pool.length > 22) return;
      const uniforms = { uK: { value: 0 }, uColor: { value: new THREE.Color() } };
      const mat = () =>
        new THREE.ShaderMaterial({
          uniforms,
          side: THREE.DoubleSide,
          depthWrite: false,
          transparent: true,
          vertexShader: `attribute float reach; varying float vR; void main(){ vR = reach; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform float uK; uniform vec3 uColor; varying float vR;
            void main(){ if (vR < uK * 1.5 - 0.5) discard; gl_FragColor = vec4(uColor, 1.0);
            #include <colorspace_fragment>
            }`,
        });
      b = { uniforms, a: new THREE.Mesh(this.shapes[0], mat()), trail: new THREE.Mesh(this.trailGeo, new THREE.MeshBasicMaterial({ color: INK.paper, toneMapped: false, fog: false })), done: true };
      const face = (r, s, cam) => b.a.quaternion.copy(cam.quaternion).multiply(b.spin);
      b.a.onBeforeRender = face;
      b.spin = new THREE.Quaternion();
      b.a.frustumCulled = b.trail.frustumCulled = false;
      this.group.add(b.a, b.trail);
      this.pool.push(b);
    }
    b.done = false;
    b.t = 0;
    b.y0 = site.y ?? 0;
    b.h = site.h[0] + Math.random() * (site.h[1] - site.h[0]) + 4;
    b.x = site.x + (Math.random() - 0.5) * 16;
    b.z = site.z;
    b.size = 11 + Math.random() * 8;
    b.rise = 0.7 + b.h * 0.012;
    b.a.geometry = this.shapes[turn % 3 === 1 ? 1 : 0];
    b.spin.setFromAxisAngle(V3(0, 0, 1), Math.random() * 3);
    b.uniforms.uColor.value.copy(this.colors[turn % this.colors.length]);
    b.a.visible = false;
    b.trail.visible = true;
  }
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.wait -= dt;
    if (this.wait <= 0) {
      this.launch();
      if (this.volley > 0) {
        this.volley--;
        this.wait = 0.18;
      } else this.wait = this.mode === 'finale' ? 0.2 + Math.random() * 0.25 : this.mode === 'party' ? 0.6 + Math.random() * 0.7 : 1.8 + Math.random() * 2;
    }
    for (const b of this.pool) {
      if (b.done) continue;
      b.t += dt;
      if (b.t < b.rise) {
        const k = 1 - (1 - b.t / b.rise) ** 2;
        b.trail.position.set(b.x, b.y0 + b.h * k, b.z);
        b.trail.scale.set(0.22, Math.max(0.1, b.h * 0.34 * (1 - k * 0.7)), 1);
        continue;
      }
      b.trail.visible = false;
      const t = (b.t - b.rise) / 1.5;
      if (t >= 1) {
        b.done = true;
        b.a.visible = false;
        continue;
      }
      b.a.visible = true;
      b.a.position.set(b.x, b.y0 + b.h, b.z);
      const open = 1 - (1 - Math.min(1, t * 2.4)) ** 3;
      b.a.scale.setScalar(b.size * (0.12 + 0.88 * open));
      b.uniforms.uK.value = Math.max(0, (t - 0.42) / 0.58) * 1.05;
    }
  }
}
