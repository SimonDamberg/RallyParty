// Look B, "Model Town": New Year's Eve as a handmade model on a table, photographed close up.
// Printed card houses with their white cut edges showing, felt snow, bottle-brush trees, peg
// dolls, turned wooden spaces with painted symbols, die-cast cars. It stands on a framed
// board in front of a painted backdrop, with paper stars on threads, in the warm light of a
// lamp, and the lens keeps only the race itself sharp.
import * as THREE from 'three';
import { LOW_FX } from '../../engine.js';
import { TRACK_W } from '../circuit.js';
import { sceneryTime } from '../scenery/textures.js';
import { townShader } from './fields.js';
import { Kit, TAU, V3, star } from './kit.js';
import { KIND, stamp } from './pen.js';
import { lettering } from './pictures.js';
import { AREA } from './plan.js';
import { Launcher } from './show.js';
import { NEW_YEAR, TownWorld, range } from './town.js';
import { clamp, mix, noise, rng, smooth } from './util.js';

/** The baseboard the model stands on. */
const BASE = { x: 118, z0: -132, z1: 45 };
const CARD = '#fffaf0';
/** The lamp over the table lights the middle of the board; the hill behind and the edges fall into the evening. */
const LAMPLIGHT = /* glsl */ `
  { float pool = smoothstep(1.32, 0.42, length((vWP.xz - vec2(-6.0, -8.0)) / vec2(108.0, 82.0)));
    reflectedLight.directDiffuse *= mix(0.2, 1.0, pool);
    reflectedLight.directSpecular *= mix(0.2, 1.0, pool);
    reflectedLight.indirectDiffuse *= mix(vec3(0.42, 0.5, 0.72), vec3(1.0), pool); }`;
const BRASS = '#d8a743';
/** Glossy beads that keep their colour in the dark. */
const beads = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, fog: false });
  m.onBeforeCompile = (s) => (s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.7;'));
  return m;
};

class ModelKit extends Kit {
  constructor(o) {
    super(o);
    this.snowT = 0.1;
    this.icicles = false;
    this.sill = false;
  }
  /** Printed card, with the white of the card showing along the corners. */
  wall(w, h, d, color, o = {}) {
    const kind = o.kind || KIND.print;
    super.wall(w, h, d, color, { foot: 0.72, head: 0.86, footH: 0.5, headH: 0.4, ...o, kind });
    if (kind === KIND.wood || h < 1.6 || Math.min(w, d) < 0.8) return;
    const e = Math.min(0.09, w * 0.02);
    this.p.ink(CARD);
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.p.box(e, h, e, { x: (o.x ?? 0) + a * (w / 2 - e * 0.3), y: o.y ?? 0, z: (o.z ?? 0) + b * (d / 2 - e * 0.3), skip: 'du' });
  }
  /** Felt, cut to size. */
  snowOn(w, d, t, o = {}) {
    this.p.ink(this.C.snow, { kind: KIND.snow }).box(w * 0.97, Math.min(0.12, t * 0.6), d * 0.97, { x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, skip: 'd', foot: 0.8, footH: 9 });
  }
  roof(w, run, rise, { over = 0.3, joinL = false, joinR = false, color = this.C.roofs[0], wall = null, seed = 1, lod = 2 } = {}) {
    const p = this.p;
    const slope = rise / run;
    const x0 = -w / 2 - (joinL ? 0 : 0.2);
    const x1 = w / 2 + (joinR ? 0 : 0.2);
    const ze = run + over;
    const ye = -over * slope;
    const t = 0.11;
    if (wall) {
      p.ink(wall, { kind: KIND.print });
      if (!joinR) p.tri3([w / 2, 0, run], [w / 2, 0, -run], [w / 2, rise, 0], [0.86, 0.86, 0.86]);
      if (!joinL) p.tri3([-w / 2, 0, -run], [-w / 2, 0, run], [-w / 2, rise, 0], [0.86, 0.86, 0.86]);
    }
    for (const s of [1, -1]) {
      const a = [s > 0 ? x0 : x1, ye, s * ze];
      const b = [s > 0 ? x1 : x0, ye, s * ze];
      p.ink(color, { kind: KIND.dusted });
      p.quad([a[0], ye + t, s * ze], [b[0], ye + t, s * ze], [b[0], rise + t, 0], [a[0], rise + t, 0]);
      p.ink(CARD);
      p.quad(a, b, [b[0], ye + t, s * ze], [a[0], ye + t, s * ze]);
      p.quad([a[0], 0 - 0.001, s * run], [b[0], 0 - 0.001, s * run], b, a, null, [0.4, 0.4, 0.7, 0.7]);
      for (const [x, join, d] of [[x1, joinR, 1], [x0, joinL, -1]])
        if (!join) {
          const q = [[x, ye, s * ze], [x, rise, 0], [x, rise + t, 0], [x, ye + t, s * ze]];
          if (s * d > 0) p.quad(...q);
          else p.quad(q[3], q[2], q[1], q[0]);
        }
    }
    this.snowRoof(x0, x1, ze, ye + t, rise + t, { seed, lod });
  }
  /** Felt over the ridge, cut by hand in waves. */
  snowRoof(x0, x1, ze, ye, yr, { seed = 1, lod = 2 }) {
    const p = this.p;
    const L = Math.hypot(ze, yr - ye);
    const dz = ze / L;
    const dy = (ye - yr) / L;
    const T = 0.075;
    const w = x1 - x0;
    const n = Math.max(3, Math.round(w / (lod > 1 ? 0.3 : 0.7)));
    p.ink(this.C.snow, { kind: KIND.snow });
    for (const s of [1, -1]) {
      const [a, b] = s > 0 ? [x0, x1] : [x1, x0];
      const edge = (u) => {
        const x = mix(a, b, u) * 1.0 + seed * 3.7;
        return L * Math.min(0.97, 0.76 + 0.1 * Math.sin(x * 1.9) + 0.09 * (noise(x * 0.8, seed + s) - 0.4));
      };
      const P = (u, d, h) => [mix(a, b, u), yr + d * dy + h * dz, s * (d * dz - h * dy)];
      p.sheet(n, [0, 1], (u, v) => P(u, edge(u) * (1 - v), T));
      p.sheet(n, [0, 1], (u, v) => P(u, edge(u), T * v), { shade: (u, v) => (v ? 1 : 0.6) });
    }
  }
  /** Windows are printed on the card; the yellow paper behind them lets the bulb shine through. */
  window(x, y, z, w, h, pic, { glow = 0.95, frame = this.C.trim, lod = 2 } = {}) {
    if (pic === 'lancet' || pic === 'louvre' || pic === 'rose') return this.arch(x, y, z, w, h, pic, { glow, frame, round: pic === 'rose' });
    const p = this.p;
    if (lod > 1) p.ink(this.C.ink2).picture(x, y, z + 0.012, w + 0.25, h + 0.25, null);
    p.ink(frame).picture(x, y, z + 0.018, w + 0.19, h + 0.19, null);
    p.ink('#ffffff', { glow }).picture(x, y, z + 0.026, w, h, this.atlas.get(pic));
  }

  // --- bottle-brush trees ---------------------------------------------------------------
  /** One ring of bristles: a spiky disc, dark at the wire, frosted at the tips. */
  bristles(p, r, y, h, n, R, under = true, tip = this.C.frost) {
    const { C } = this;
    const seg = n * 2;
    const turn = R() * TAU;
    const L = Array.from({ length: seg }, (_, j) => (j % 2 ? 0.66 + R() * 0.1 : 0.9 + R() * 0.16));
    const at = (u, v, dy) => {
      const a = u * TAU + turn;
      const k = r * mix(L[Math.round(u * seg) % seg], 0.06, v);
      return [Math.cos(a) * k, y + h * v + dy, -Math.sin(a) * k];
    };
    p.ink(C.fir, { kind: KIND.needle });
    p.sheet(seg, [0, 0.34, 1], (u, v) => at(u, v, 0), { closed: true, tint: (u, v) => (v === 0 ? tip : v < 0.5 ? C.fir : C.firDark), shade: (u, v) => 1 - v * 0.45 });
    if (!under) return;
    p.ink(C.firDark, { kind: KIND.needle });
    p.sheet(seg, [0, 1], (u, v) => at(u, 1 - v, -0.05), { closed: true, shade: (u, v) => (v ? 0.62 : 0.35) });
  }
  foot(p, r, h = 0.16) {
    p.ink(this.C.woodLight, { kind: KIND.wood, gloss: 0.2 });
    p.lathe([[r, 0], [r * 1.04, h * 0.3], [r * 0.98, h * 0.8], [r * 0.86, h], [0, h]], 16);
  }
  fir(k, lod = 2) {
    return stamp(this.p.white, (p) => {
      const R = rng(k * 77 + 5);
      const near = lod > 1;
      if (near) this.foot(p, 0.55);
      p.ink(this.C.wire, { kind: KIND.metal, gloss: 0.6 }).cyl(0.05, 0.05, 0.9, 5, { cap: false });
      const n = near ? 12 : 5;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const r = mix(1.34, 0.2, Math.pow(t, 0.95));
        this.bristles(p, r, 0.46 + 3.2 * t, near ? 0.42 : 0.95, near ? Math.round(mix(17, 9, t)) : 8, R, near);
      }
    });
  }
  boughs(p, { r, y, h, R }) {
    for (let k = 0; k < 3; k++) this.bristles(p, r * (1 - k * 0.1), y + k * h * 0.16, h * 0.34, Math.round(10 + r * 7), R, k === 0, this.C.treeTip);
  }

  // --- peg dolls --------------------------------------------------------------------------
  person(o) {
    const { p, C } = this;
    const lod = o.lod ?? 2;
    const coat = C.coats[o.hue % C.coats.length];
    const hat = C.coats[(o.hue * 5 + 3) % C.coats.length];
    const skin = C.skin[(o.hue * 3) % C.skin.length];
    const w = (o.hue % 41) / 41;
    const ink = (c) => p.ink(c, { kind: KIND.person, gloss: w });
    const S = lod > 1 ? 14 : 7;
    let tip = null;
    p.at(o.x, o.y, o.z, { ry: o.ry, s: o.s }, () => {
      if (lod > 1) {
        ink(C.woodLight);
        p.lathe([[0.29, 0], [0.3, 0.03], [0.28, 0.07], [0, 0.07]], 16);
      }
      ink(coat);
      p.lathe([[0.215, 0.07], [0.24, 0.2], [0.225, 0.5], [0.15, 0.8], [0.11, 0.86]], S, { crease: 9, shade: (y) => (y < 0.1 ? 0.7 : 1) });
      if (lod > 1) {
        ink(C.scarves[o.hue % C.scarves.length]);
        p.at(0, 0.79, 0, 0, (q) => q.lathe([[0.14, 0], [0.175, 0.04], [0.13, 0.1]], 12, { crease: 9 }));
      }
      ink(skin);
      p.at(0, 1.04, 0, 0, (q) => q.ball(0.2, lod > 1 ? 12 : 7));
      ink(hat);
      p.at(0, 1.08, 0, 0, (q) => q.lathe([[0.212, 0], [0.215, 0.05], [0.17, 0.13], [0.08, 0.19], [0, 0.2]], S, { crease: 9 }));
      if (lod > 1) {
        ink(CARD);
        p.at(0, 1.31, 0, 0, (q) => q.ball(0.06, 6));
        ink('#2a2228');
        for (const s of [-1, 1]) p.at(s * 0.07, 1.03, 0.186, { ry: s * 0.34 }, (q) => q.disc(0.022, 8, { up: false }));
      }
      if (o.wave) {
        // a paper star on a pin
        p.ink(C.wire, { kind: KIND.metal, gloss: 0.7 }).tube([[0.25, 0.5, 0.05], [0.3, 1.5, 0.08]], 0.018, 4);
        p.ink(C.gold, { kind: KIND.metal, gloss: 0.8, glow: 0.15 });
        p.at(0.3, 1.58, 0.08, 0, () => star(p, 0.17, 0.075, 0.03));
        tip = V3(0.3, 1.58, 0.08).applyMatrix4(p.m);
      }
    });
    return tip;
  }

  // --- the circuit's furniture ----------------------------------------------------------------
  /** Spaces are turned from beech, with the symbol painted on top. */
  space(n) {
    const { p, C } = this;
    p.at(n.pos.x, 0, n.pos.z, n.type === 'drs' ? Math.atan2(-n.dir.z, n.dir.x) : 0, () => {
      this.turned([[1.4, 0], [1.5, 0.06], [1.52, 0.17], [1.46, 0.27], [1.34, 0.31], [1.2, 0.315]], C.padRing, { seg: 44, kind: KIND.wood, gloss: 0.35, crease: 9, shade: (y) => (y < 0.05 ? 0.5 : 1) });
      p.ink('#ffffff', { glow: 0.04, gloss: 0.42 }).disc(1.26, 44, { y: 0.32, uv: this.atlas.get(`pad:${n.type}`) });
    });
    return 0.32;
  }
  /** Kerbs: painted blocks glued down one by one. */
  kerb(run, side, hw, skip) {
    const { p, C } = this;
    const step = 3;
    const n = Math.floor((run.length - 1) / step);
    for (let k = 0; k < n; k++) {
      const pts = run.slice(k * step, k * step + step + 1);
      if (pts.some(skip)) continue;
      // a small gap between the blocks
      const d = pts.at(-1).clone().sub(pts[0]).setLength(0.05);
      pts[0] = pts[0].clone().add(d);
      pts[pts.length - 1] = pts.at(-1).clone().sub(d);
      const a = hw + 0.02;
      const prof = [[a, 0], [a, 0.13], [a + 0.05, 0.17], [a + 0.6, 0.17], [a + 0.65, 0.13], [a + 0.65, 0]];
      p.ink(C.kerb[k % 2], { gloss: 0.3, kind: KIND.wood });
      p.sweep(pts, side > 0 ? prof : prof.map(([o, y]) => [-o, y]).reverse(), { shade: [0.6, 1, 1, 1, 1, 0.6] });
    }
  }
  /** Snow along the track: a low roll of wadding, further out than the beading. */
  bank() {}
  /** Lamps: a bent wire on a foot, a tin shade and a bulb. */
  lampPost(x, y, z, h = 3.5) {
    const { p, C } = this;
    p.at(x, y, z, 0, () => {
      this.turned([[0.26, 0], [0.26, 0.08], [0.12, 0.13]], C.brand, { seg: 14, gloss: 0.5 });
      p.ink(C.wire, { kind: KIND.metal, gloss: 0.7 }).cyl(0.06, 0.055, h + 0.24, 6, { y: 0.08, cap: false });
      this.turned([[0.34, h + 0.1], [0.1, h + 0.34], [0.06, h + 0.42], [0, h + 0.44]], C.brand, { seg: 14, gloss: 0.5 });
      p.ink(C.trim, { glow: 0.35 });
      p.at(0, h + 0.12, 0, { rx: Math.PI }, (q) => q.disc(0.31, 14));
      this.bulb(0, h + 0.02, 0, 0.13, C.lampGlow);
    });
  }
}

export default class ModelWorld extends TownWorld {
  static lookId = 'model';
  static Kit = ModelKit;
  static palette = {
    snow: '#f5f4f0',
    snowWorn: '#e6dfd2',
    walls: ['#e6b04e', '#c65a42', '#f1e2c3', '#e09b80', '#9db795', '#eccf9d', '#86a6bd', '#d67d55'],
    roofs: ['#a9543d', '#5f6672', '#bd6a48', '#7a5a50'],
    trim: '#fdf6e7',
    ink2: '#4a3a34',
    plinth: '#a59c90',
    stone: '#b3aa9c',
    stoneLight: '#e5dbc8',
    brick: '#bf6446',
    brickDark: '#a55238',
    copper: '#6fae9b',
    spire: '#4f7a72',
    castle: '#eba68a',
    timberRed: '#b23a2a',
    garage: '#d9a184',
    garageKind: KIND.print,
    wood: '#b98c5d',
    woodLight: '#e0b984',
    woodDark: '#80593a',
    frameWood: '#7d4a2c',
    iron: '#4a4442',
    wire: '#c9a25a',
    fir: '#3f7f57',
    firDark: '#23503a',
    frost: '#dfe9d8',
    treeTip: '#8dbd90',
    thread: '#a5222f',
    hedge: '#4a8a5c',
    bark: '#6d5442',
    lampGlow: '#ffe09a',
    room: ['#ffe7a6', '#ffdc8c', '#f3b95c'],
    glass: ['#7f97ad', '#5b7189', 'rgba(255,255,255,.35)'],
    skin: ['#f3d3b0', '#eec59d', '#c98f64', '#96643f', '#f7dcc0'],
    track: '#57555b',
    pitLane: '#67646a',
    water: '#3f86a8',
    rink: '#dcebf0',
    padRing: '#d8a86a',
    kerb: ['#96142a', '#fdf3df'],
    litShare: 0.74,
  };
  static look = {
    ...TownWorld.look,
    camOverview: 21,
    sunElev: 38,
    sunAzim: 214,
    sunIntensity: 3.5,
    sunColor: '#fff1de',
    shadow: 0.96,
    hemiSky: '#c9d6f0',
    hemiGround: '#a58c78',
    hemiIntensity: 0.8,
    envIntensity: 0.42,
    envGround: '#8a6a4c',
    exposure: 0.98,
    bloom: 0.06,
    bloomRadius: 0.5,
    bloomThreshold: 1.0,
    toneMapping: 'neutral',
    saturation: 1.04,
    contrast: 1.05,
    vignette: 0.3,
    grain: 0.018,
    fogColor: '#3a2a24',
    fogNear: 900,
    fogFar: 2000,
    lamp: 0.62,
    glow: 0.95,
    wrap: 0.3,
    flood: 0.75,
    startLights: 0.95,
    dof: { near: [0.95, 1.4], far: [0.2, 1.25], size: 0.0115 },
  };
  framing = { target: [0, -10], dist: 124, lift: 9.5 };

  lightOptions() {
    return { reach: 0.8, colors: { lamp: '#ffcf8a', window: '#ffca80', shop: '#ffd08c' }, power: { lamp: 0.8, window: 0.7, shop: 0.8 }, shade: 0.9 };
  }
  editPlan(plan) {
    const on = (o) => o.z < BASE.z1 - 1.5 && o.z > BASE.z0 + 6 && Math.abs(o.x) < BASE.x - 1.5;
    for (const k of ['houses', 'firs', 'trees', 'people', 'lamps', 'benches', 'sleds', 'boats', 'bridges', 'candles']) plan[k] = plan[k].filter(on);
    // the land lies flat at the front edge, where the frame holds it
    const Y = plan.Y;
    plan.Y = (x, z) => Y(x, z) * (1 - smooth(33, 42, z));
    for (const k of ['firs', 'trees', 'people', 'lamps', 'benches', 'snowmen', 'fires']) for (const o of plan[k]) if (o.z > 32) o.y = plan.Y(o.x, o.z);
    plan.houses = plan.houses.filter((h) => Math.abs(h.x) + h.w / 2 < BASE.x - 0.5 || Math.abs(Math.cos(h.ry)) < 0.5);
  }

  // ------------------------------------------------------------------ the room behind
  buildSky(board) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        void main() {
          vec3 d = normalize(vDir);
          float az = atan(d.x, -d.z);
          float el = asin(clamp(d.y, -1.0, 1.0));
          // a warm dark room, lighter towards the lamp on the left
          vec3 col = mix(vec3(0.075, 0.045, 0.034), vec3(0.2, 0.115, 0.07), smoothstep(-0.2, 1.0, dot(d, normalize(vec3(-0.8, 0.35, -0.3)))));
          col *= 0.8 + 0.4 * smoothstep(-0.3, 0.9, el);
          // fairy lights far out of focus: big soft discs
          for (int k = 0; k < 2; k++) {
            float n = k == 0 ? 9.0 : 14.0;
            vec2 uv = vec2(az, el) * n + float(k) * 3.7;
            vec2 c = floor(uv);
            float r = h12(c + float(k) * 17.0);
            if (r < 0.34) {
              vec2 o = 0.5 + 0.2 * (vec2(h12(c + 3.1), h12(c + 9.7)) - 0.5);
              float q = length(fract(uv) - o);
              float s = 0.2 + 0.18 * h12(c + 5.0);
              float disc = smoothstep(s, s - 0.05, q) * (0.55 + 0.45 * smoothstep(s * 0.5, s, q));
              vec3 warm = mix(vec3(1.0, 0.62, 0.24), vec3(1.0, 0.82, 0.5), h12(c + 1.3));
              if (r < 0.05) warm = vec3(0.85, 0.16, 0.12);
              col += warm * disc * (0.1 + 0.26 * h12(c + 7.0)) * smoothstep(-0.05, 0.16, el);
            }
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat);
    this.sky.renderOrder = -2;
    this.sky.frustumCulled = false;
    this.sky.userData.lab = 'sky';
    board.scene.add(this.sky);
  }
  envScene() {
    // a room with a big warm lamp to the left, a cooler window to the right
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.BoxGeometry(60, 36, 60), new THREE.MeshBasicMaterial({ color: '#5a4334', side: THREE.BackSide })));
    const panel = (x, y, z, w, h, color, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    panel(-20, 13, 16, 14, 10, '#ffdcae', 9);
    panel(24, 8, -6, 10, 14, '#bcd0ee', 3);
    panel(0, 17, 0, 24, 24, '#fff0dc', 1.1);
    for (let k = 0; k < 9; k++) panel(Math.cos(k * 0.7) * 27, 3 + (k % 3) * 3, Math.sin(k * 0.7) * 27, 1, 1, '#ffc27a', 9);
    return s;
  }

  // ------------------------------------------------------------------ surfaces
  surface(kind, hooks, ...more) {
    return super.surface(kind, { ...hooks, key: LAMPLIGHT }, ...more);
  }
  carMaterial(m) {
    return townShader(m.clone(), this.uni, { key: LAMPLIGHT }, { aux: false, key: 'model|car' });
  }
  hooks() {
    return {
      key: LAMPLIGHT,
      albedo: /* glsl */ `
        vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-4);
        vec2 q = abs(wn.y) > 0.7 ? vWP.xz : vec2(dot(vWP.xz, t), vWP.y);
        vec4 fib = texture2D(uDetail, q * 0.9);
        if (kind == 9.0 || kind == 0.0) {
          // printed card: the ink sits a little unevenly on the grain of the paper
          diffuseColor.rgb *= 0.95 + 0.09 * fib.r;
        } else if (kind == 3.0) {
          vec2 b = q * vec2(1.7, 3.7);
          b.x += 0.5 * mod(floor(b.y), 2.0);
          vec2 f = abs(fract(b) - 0.5);
          float w = max(fwidth(b.x), fwidth(b.y));
          float joint = max(smoothstep(0.43, 0.47, f.x), smoothstep(0.38, 0.44, f.y)) * (1.0 - smoothstep(0.3, 0.8, w));
          diffuseColor.rgb *= 0.9 + 0.2 * hash12(floor(b)) * (1.0 - smoothstep(0.4, 1.2, w)) + 0.05;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.74, 0.62), joint * 0.55);
        } else if (kind == 4.0) {
          // rows of printed tiles
          vec2 b = vec2(dot(vWP.xz, t) * 3.2, vWP.y * 5.0);
          b.x += 0.5 * mod(floor(b.y), 2.0);
          float w = max(fwidth(b.x), fwidth(b.y));
          float arc = fract(b.y) - 0.32 * abs(fract(b.x) - 0.5) * 2.0;
          diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(0.16, 0.0, abs(arc - 0.1)) * (1.0 - smoothstep(0.35, 0.9, w));
          diffuseColor.rgb *= 0.95 + 0.09 * fib.r;
        } else if (kind == 2.0) {
          float g = texture2D(uDetail, vec2(q.x * 0.05, q.y * 0.62)).a;
          float ring = abs(fract(g * 5.0 + q.y * 0.3) - 0.5) * 2.0;
          diffuseColor.rgb *= 0.86 + 0.2 * g + 0.08 * ring;
        } else if (kind == 1.0) {
          diffuseColor.rgb *= 0.93 + 0.12 * texture2D(uDetail, vWP.xz * 0.55 + vWP.y * 0.4).r;
        } else if (kind == 11.0) {
          vec2 b = q * vec2(0.8, 1.5);
          b.x += 0.5 * mod(floor(b.y), 2.0);
          vec2 f = abs(fract(b) - 0.5);
          diffuseColor.rgb *= (0.92 + 0.14 * hash12(floor(b))) * (1.0 - 0.28 * max(smoothstep(0.45, 0.48, f.x), smoothstep(0.42, 0.46, f.y)) * (1.0 - smoothstep(0.1, 0.4, fwidth(b.y))));
        }`,
      rough: /* glsl */ `if (kind == 9.0 || kind == 3.0) roughnessFactor = 0.62; if (kind == 1.0) roughnessFactor = 1.0;`,
      normal: /* glsl */ `if (kind == 1.0) normal = bumpNormal(normal, -vViewPosition, texture2D(uDetail, vWP.xz * 0.8 + vWP.y * 0.6).r * 0.03 * (1.0 - smoothstep(0.03, 0.12, fwidth(vWP.x) + fwidth(vWP.z))));`,
    };
  }
  groundHooks() {
    return {
      decl: /* glsl */ `uniform sampler2D uSurf; float gPave, gPath, gBump;`,
      albedo: /* glsl */ `
        vec4 S = texture2D(uSurf, fieldUv(vWP.xz));
        vec4 d1 = texture2D(uDetail, vWP.xz * 0.05);
        vec4 d2 = texture2D(uDetail, vWP.xz * 0.62);
        float fw = fwidth(vWP.x) + fwidth(vWP.z);
        // the streets and squares are a printed sheet, cut out and laid into the felt
        float e = max(S.r, S.b);
        gPave = smoothstep(0.47, 0.5, e) * smoothstep(0.86, 0.95, wn.y);
        float edge = smoothstep(0.4, 0.47, e) - gPave;
        // felt, with ribbons of linen sewn on for the paths
        vec3 felt = vec3(0.905, 0.9, 0.88) * (0.9 + 0.1 * d1.g + 0.1 * d2.r);
        gPath = smoothstep(0.42, 0.46, S.g) * (1.0 - gPave);
        vec2 wv = vWP.xz * 9.0;
        float weave = mix(0.5, 0.5 + 0.5 * sin(wv.x) * sin(wv.y), 1.0 - smoothstep(0.03, 0.12, fw));
        felt = mix(felt, vec3(0.73, 0.62, 0.48) * (0.84 + 0.2 * weave + 0.1 * d2.r), gPath * 0.92);
        float cob = mix(texture2D(uDetail, vWP.xz * 0.24).b, 0.8, smoothstep(0.08, 0.34, fw));
        vec3 street = mix(vec3(0.17, 0.14, 0.13), vec3(0.4, 0.335, 0.3) * (0.66 + 0.46 * cob), smoothstep(0.2, 0.44, cob));
        diffuseColor.rgb = mix(felt, street, gPave);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.975, 0.93), edge * 0.8);
        gBump = (d2.r * 0.018 + d2.g * 0.03) * (1.0 - gPave) * (1.0 - smoothstep(0.05, 0.2, fw));`,
      rough: `roughnessFactor = mix(1.0, 0.7, gPave);`,
      normal: `normal = bumpNormal(normal, -vViewPosition, gBump);`,
    };
  }
  trackHooks({ pit = false } = {}) {
    return {
      albedo: /* glsl */ `
        float x = vUv.x * 2.0 - 1.0;
        vec4 d1 = texture2D(uDetail, vWP.xz * 0.5);
        // painted board: brush strokes along the road
        float brush = texture2D(uDetail, vec2(vUv.x * 1.1, vUv.y * 0.02)).a;
        diffuseColor.rgb *= 0.86 + 0.2 * brush + 0.08 * d1.r;
        float aa = fwidth(x) * 1.2;
        ${pit
          ? 'float line = lineOpen * (1.0 - smoothstep(0.05, 0.05 + aa, abs(abs(x) - 0.84))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.62, 0.15), line);'
          : 'float line = lineOpen * (1.0 - smoothstep(0.022, 0.022 + aa, abs(abs(x) - 0.8))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.93, 0.86), line * 0.94);'}
        // the cut edge of the board
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.88, 0.79), smoothstep(${pit ? '0.965, 0.975' : '0.955, 0.965'}, abs(x)));`,
      rough: `roughnessFactor = 0.5 + 0.16 * brush;`,
    };
  }
  waterHooks() {
    return {
      // poured resin with ripples painted on
      albedo: /* glsl */ `
        vec2 q = vWP.xz * vec2(0.055, 0.2);
        float n = texture2D(uDetail, q + vec2(0.0, 0.01 * sin(uTime * 0.4))).g;
        float r = smoothstep(0.03, 0.0, abs(n - 0.52)) * smoothstep(0.35, 0.6, texture2D(uDetail, vWP.xz * 0.013).g);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.4 * n), vec3(0.93, 0.95, 0.94), r * 0.8);
        float off = abs(vUv.x * 2.0 - 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.8, 0.86), smoothstep(0.72, 1.0, off + (n - 0.5) * 0.3) * 0.7);`,
      rough: `roughnessFactor = 0.09;`,
      normal: `normal = bumpNormal(normal, -vViewPosition, texture2D(uDetail, vWP.xz * vec2(0.06, 0.12)).g * 0.16);`,
    };
  }
  iceHooks() {
    return {
      // a sheet of frosted acrylic, scratched by skates
      albedo: /* glsl */ `
        vec2 q = vWP.xz;
        float m = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          vec2 c = q - vec2(-35.5 + sin(fi * 2.4) * 9.0, 3.2 + cos(fi * 3.1) * 6.0);
          float r = length(c) * (0.75 + fi * 0.13);
          m = max(m, smoothstep(0.95, 1.0, abs(fract(r) * 2.0 - 1.0)) * smoothstep(0.5, 0.65, texture2D(uDetail, vec2(atan(c.y, c.x) * 0.24, floor(r) * 0.17)).g));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), m * 0.7 * (1.0 - smoothstep(0.03, 0.2, fwidth(q.x))));`,
      rough: `roughnessFactor = 0.12;`,
    };
  }

  // ------------------------------------------------------------------ the board it stands on
  terrainGrid() {
    const half = this.plan.river.w / 2 + 0.6;
    const toSouth = BASE.z1 + 63.5 - half;
    const toNorth = -63.5 - half - BASE.z0;
    return { cols: range(-BASE.x, BASE.x, 1.7), north: [0, 0.9, ...range(2, toNorth, 1.8)], south: [0, 0.9, ...range(2, toSouth, 1.7)], river: [-BASE.x, BASE.x] };
  }
  buildTrack(board) {
    super.buildTrack(board);
    // a strip of beading either side of the road
    const { pen, C } = this;
    pen.chunk('kerbs');
    const hw = TRACK_W / 2 + 0.35;
    const pit = this.plan.pitPts;
    const near = (p) => pit.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 9);
    let run = [];
    const lay = () => {
      if (run.length > 2)
        for (const s of [1, -1]) {
          const prof = [[hw, 0], [hw, 0.1], [hw + 0.17, 0.1], [hw + 0.17, 0]];
          pen.ink(C.woodLight, { kind: KIND.wood }).sweep(run, s > 0 ? prof : prof.map(([o, y]) => [-o, y]).reverse(), { shade: [0.6, 1, 1, 0.5] });
        }
      run = [];
    };
    const pts = board.trackPts;
    const from = pts.findIndex(near);
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[(from + i) % pts.length];
      if (near(p)) lay();
      else run.push(p);
    }
    lay();
  }
  /** The linen ribbons are sewn on with red thread. */
  stitches() {
    const { pen, C, plan } = this;
    pen.ink(C.thread);
    const sew = (run, off) =>
      plan.along(run, 0.95, off, (p, d) => {
        const e = Math.max(...['r', 'b'].map((k) => this.surfAt(p.x, p.z)[k]));
        if (e > 0.35 || plan.dTrack(p.x, p.z) < 3.6) return;
        this.region(p.x, p.z);
        pen.at(p.x, plan.Y(p.x, p.z) + 0.02, p.z, Math.atan2(d.x, d.z), (q) => q.box(0.1, 0.05, 0.52, { bevel: 0.024, skip: 'd' }));
      });
    for (const w of plan.ways) {
      if (w.kind !== 'path') continue;
      const run = w.closed ? [...w.pts, w.pts[0]] : w.pts;
      for (const s of [-1, 1]) sew(run, s * (w.w / 2 - 0.18));
    }
  }
  /** What the ground plan says is at (x, z): r streets, g paths, b squares (0..1). */
  surfAt(x, z) {
    const { data, width, height } = this.uni.uSurf.value.image;
    const i = Math.max(0, Math.min(width - 1, Math.floor(((x - AREA.x0) / (AREA.x1 - AREA.x0)) * width)));
    const j = Math.max(0, Math.min(height - 1, Math.floor(((z - AREA.z0) / (AREA.z1 - AREA.z0)) * height)));
    const k = (j * width + i) * 4;
    return { r: data[k] / 255, g: data[k + 1] / 255, b: data[k + 2] / 255 };
  }
  extras(board) {
    this.stitches();
    const { pen, C, plan } = this;
    pen.chunk('base');
    // the cut edge of the landscape, and the frame round it
    const low = -4.2;
    const skirt = (pts, shade = 0.9) => {
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        pen.quad([a[0], low, a[2]], [b[0], low, b[2]], b, a, null, [0.6, 0.6, shade, shade]);
      }
    };
    pen.ink('#efe6d3', { kind: KIND.print });
    skirt(range(-BASE.x, BASE.x, 2).map((x) => [x, plan.Y(x, BASE.z1), BASE.z1]));
    const side = (x) => range(BASE.z0, BASE.z1, 2).map((z) => [x, Math.abs(z - plan.river.z(x)) < plan.river.w / 2 ? plan.river.water : plan.Y(x, z), z]);
    skirt(side(BASE.x).reverse());
    skirt(side(-BASE.x));
    const t = 2.3;
    const top = 1.0;
    const wood = { kind: KIND.wood, gloss: 0.22, bevel: 0.16 };
    const bar = (w, d, x, z) => this.kit.block(w, top - low, d, C.frameWood, { x, y: low, z, ...wood });
    bar(BASE.x * 2 + t * 2, t, 0, BASE.z1 + t / 2 + 0.02);
    bar(t, BASE.z1 - BASE.z0, BASE.x + t / 2 + 0.02, (BASE.z0 + BASE.z1) / 2);
    bar(t, BASE.z1 - BASE.z0, -BASE.x - t / 2 - 0.02, (BASE.z0 + BASE.z1) / 2);
    // the brass plate
    const plate = pen.white && this.atlas.get('plate');
    pen.at(0, top + 0.02, BASE.z1 + t / 2 + 0.02, { rx: -Math.PI / 2 }, () => {
      pen.ink(C.gold, { kind: KIND.metal, gloss: 0.7 }).box(15.6, 1.62, 0.05, { y: -0.81, z: 0.02, bevel: 0.02 });
      pen.ink('#ffffff', { gloss: 0.6 }).picture(0, 0, 0.05, 15.2, 15.2 / plate.aspect, plate);
      for (const x of [-7.55, 7.55]) pen.at(x, 0, 0.05, { rx: Math.PI / 2 }, (q) => q.ink('#8a6428', { kind: KIND.metal, gloss: 0.8 }).ball(0.1, 8));
    });
    // the table
    const table = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a2f20', roughness: 0.5 }));
    table.position.y = low - 0.02;
    table.receiveShadow = true;
    board.scene.add(table);
  }
  pictures() {
    return {
      plate: (g, w, h) => {
        const l = g.createLinearGradient(0, 0, w, h);
        for (const [a, c] of [[0, '#f0cc78'], [0.45, '#fbe7ac'], [0.55, '#e0b456'], [1, '#f3d284']]) l.addColorStop(a, c);
        g.fillStyle = l;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#7a5618';
        g.lineWidth = 3;
        g.strokeRect(8, 8, w - 16, h - 16);
        lettering(g, `UPPSALA  ·  NYÅRSAFTON  ${NEW_YEAR - 1}`, w / 2, h / 2, w * 0.86, h * 0.5, '#4a3210', { track: 5 });
      },
    };
  }

  // ------------------------------------------------------------------ backdrop and paper stars
  buildHorizon(board) {
    // a painted sheet bent round the back of the board
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 320;
    const g = c.getContext('2d');
    const R = rng(12);
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    for (const [t, k] of [[0, '#1d2f55'], [0.5, '#2f4d7d'], [0.78, '#5f7fa6'], [1, '#d9b69a']]) sky.addColorStop(t, k);
    g.fillStyle = sky;
    g.fillRect(0, 0, c.width, c.height);
    // brush marks
    for (let k = 0; k < 900; k++) {
      const y = R() * c.height;
      g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,10,40,.05)';
      g.lineWidth = 3 + R() * 9;
      const x = R() * c.width;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 60, y + (R() - 0.5) * 14, x + 90 + R() * 120, y + (R() - 0.5) * 10);
      g.stroke();
    }
    for (const [y0, amp, k, col] of [[0.72, 26, 0.006, '#7f97b2'], [0.8, 20, 0.009, '#5f7f8f'], [0.88, 16, 0.013, '#3f6470']]) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, c.height);
      for (let x = 0; x <= c.width; x += 8) g.lineTo(x, c.height * y0 + (noise(x * k, y0 * 50) - 0.5) * amp * 2 - (y0 > 0.85 ? (Math.floor(x / 8) % 2) * 7 : 0));
      g.lineTo(c.width, c.height);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.x = -1;
    const r = 164;
    const arc = 4.5;
    const sheet = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 76, 110, 1, true, Math.PI - arc / 2, arc), new THREE.MeshStandardMaterial({ map: tex, side: THREE.BackSide, roughness: 0.95, color: '#8a93a8', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.3 }));
    sheet.position.set(0, 34, 18);
    sheet.scale.z = 1.0;
    sheet.userData.lab = 'sky';
    board.scene.add(sheet);
    // paper stars and a moon on threads
    const parts = [];
    const hang = (x, y, z, s, draw) => {
      const m = new THREE.Mesh(stamp(this.atlas.white, (p) => this.kit.on(p, () => draw(p))), this.material);
      m.position.set(x, y, z);
      m.scale.setScalar(s);
      m.userData.lab = 'sky';
      board.scene.add(m);
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 60, 4), new THREE.MeshStandardMaterial({ color: '#d9cdb8' }));
      line.position.set(x, y + 30 + s * 0.8, z);
      board.scene.add(line);
      parts.push({ m, k: parts.length * 1.7 });
    };
    const gold = (p) => {
      p.ink(this.C.gold, { gloss: 0.8, kind: KIND.metal, glow: 0.12 });
      star(p, 1.5, 0.66, 0.34);
    };
    const white = (p) => {
      p.ink(CARD, { kind: KIND.print });
      star(p, 1.3, 0.5, 0.2);
    };
    for (const [x, y, z, s] of [[-86, 40, -104, 1.6], [-58, 34, -112, 1.1], [-40, 41, -96, 1.3], [30, 37, -110, 1.5], [54, 42, -98, 1.2], [82, 35, -108, 1.7], [104, 33, -60, 1.4], [98, 24, -20, 1.2], [-104, 30, -40, 1.5], [-98, 23, 6, 1.2], [102, 28, 24, 1.3]]) hang(x, y, z, s, x * y % 3 > 1 ? white : gold);
    hang(-23, 42, -116, 1.1, (p) => {
      // a crescent cut from card
      const out = [];
      for (let k = 0; k <= 22; k++) {
        const a = -1.9 + (k / 22) * 3.8;
        out.push([Math.cos(a + Math.PI) * 4.4, Math.sin(a + Math.PI) * 4.4]);
      }
      const inn = out.map(([x, y], k) => [x * 0.74 + 1.9 * Math.sin((k / 22) * Math.PI) ** 0.6, y * 0.985]);
      for (const f of [1, -1]) {
        p.ink('#fbe9bd', { kind: KIND.print, glow: 0.1 });
        for (let k = 0; k < 22; k++) {
          const q = [[...out[k], f * 0.12], [...out[k + 1], f * 0.12], [...inn[k + 1], f * 0.12], [...inn[k], f * 0.12]];
          if (f > 0) p.quad(q[0], q[1], q[2], q[3]);
          else p.quad(q[3], q[2], q[1], q[0]);
        }
      }
    });
    board.updaters.push(() => {
      for (const { m, k } of parts) {
        m.rotation.y = Math.sin(sceneryTime.value * 0.5 + k) * 0.7;
        m.rotation.z = Math.sin(sceneryTime.value * 0.8 + k * 2) * 0.05;
      }
    });
  }

  fireworks(board, sparklers) {
    // (in front of the painted sky, among the paper stars)
    const sites = [[-70, -88], [-44, -100], [-12, -106], [16, -104], [44, -98], [72, -86], [106, -52], [108, -26], [108, 0], [-106, -52], [-108, -26], [-108, 0]].map(([x, z]) => ({ x, z, h: [18, 48] }));
    return new Pops(board.scene, { sites, camera: board.camera, sparklers: sparklers.slice(0, 30) });
  }
}

/**
 * Fireworks as a model maker would build them: a ball of brass wires with painted beads on
 * their ends, pushed up from behind the houses on a stick, springing open at the top.
 */
class Pops extends Launcher {
  constructor(scene, { sites, camera, sparklers }) {
    super({ sites, camera });
    this.pool = [];
    this.turn = Math.floor(Math.random() * 60);
    this.group = new THREE.Group();
    this.group.userData.lab = 'sky';
    scene.add(this.group);
    this.material = beads();
    const paint = [['#d9263a', '#f6efe0'], ['#f2b62e', '#d9263a'], ['#2f7fd6', '#f6efe0'], ['#2fa36a', '#f2b62e'], ['#f6efe0', '#f2b62e'], ['#f07a2e', '#2f7fd6']];
    this.balls = paint.map(([a, b]) => wireBall(46, a, b));
    this.stick = new THREE.CylinderGeometry(0.1, 0.1, 1, 6).translate(0, -0.5, 0);
    this.brass = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.4, metalness: 0.5 });
    // the sparklers in the crowd are small ones of the same
    const small = wireBall(16, '#f2b62e', '#fff6dc', 0.09);
    this.sparks = sparklers.map((s) => {
      const m = new THREE.Mesh(small, this.material);
      m.position.copy(s);
      m.scale.setScalar(0.42);
      scene.add(m);
      return m;
    });
  }
  launch(at) {
    let b = this.pool.find((q) => !q.on);
    if (!b) {
      if (this.pool.length >= (LOW_FX ? 8 : 16)) return;
      b = { ball: new THREE.Mesh(this.balls[0], this.material), stick: new THREE.Mesh(this.stick, this.brass) };
      this.group.add(b.ball, b.stick);
      this.pool.push(b);
    }
    b.ball.geometry = this.balls[this.turn++ % this.balls.length];
    b.ball.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    Object.assign(b, { on: true, t: 0, at, size: 7.5 + Math.random() * 3.5, hold: 1.3 + Math.random() * 0.8, spin: Math.random() < 0.5 ? -0.5 : 0.5 });
    b.ball.visible = b.stick.visible = true;
  }
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.tick(dt);
    const RISE = 0.75;
    const OPEN = 0.5;
    const FOLD = 0.35;
    for (const b of this.pool) {
      if (!b.on) continue;
      b.t += dt;
      const { x, y, z, y0 } = b.at;
      const shut = b.t - RISE - OPEN - b.hold; // how long ago it began to fold
      const up = shut > FOLD ? 1 - clamp((shut - FOLD) / 0.8) ** 2 : 1 - (1 - clamp(b.t / RISE)) ** 3;
      // (springs open a little too far, then settles)
      const q = clamp((b.t - RISE) / OPEN) - 1;
      const open = shut > 0 ? 1 - clamp(shut / FOLD) : 1 + 2.7 * q ** 3 + 1.7 * q ** 2;
      const h = Math.max(0.01, (y - y0) * up);
      b.ball.position.set(x, y0 + h, z);
      b.ball.scale.setScalar(b.size * (0.08 + 0.92 * open));
      b.ball.rotation.y += dt * b.spin;
      b.stick.position.set(x, y0 + h, z);
      b.stick.scale.y = h;
      if (shut > FOLD + 0.8) b.on = b.ball.visible = b.stick.visible = false;
    }
    // (they are turned by hand: a few steps a second)
    const step = Math.floor(sceneryTime.value * 7);
    this.sparks.forEach((m, i) => m.rotation.set(step * 1.3 + i, step * 2.1 + i * 2, 0));
  }
}

/** A ball of n wires, radius 1: every other one shorter, a painted bead on the end of each. */
function wireBall(n, long, short, bead = 0.075) {
  const g = stamp([0.5, 0.5], (p) => {
    for (let k = 0; k < n; k++) {
      const inc = Math.acos(1 - (2 * (k + 0.5)) / n);
      const az = k * 2.39996;
      const r = k % 2 ? 0.66 : 1;
      const d = [Math.sin(inc) * Math.cos(az) * r, Math.cos(inc) * r, Math.sin(inc) * Math.sin(az) * r];
      p.ink(BRASS).tube([[0, 0, 0], d], 0.011, 3);
      p.ink(k % 2 ? short : long).at(d[0], d[1], d[2], 0, (q) => q.ball(bead * (k % 2 ? 0.8 : 1), 7));
    }
    p.ink(BRASS).ball(0.07, 7);
  });
  return g;
}
