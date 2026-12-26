// The craft behind "Model Town": how a handmade model on a table looks. Printed card with its
// white cut edges showing, felt snow, bottle-brush trees, peg dolls, turned beech, painted
// wood, brass, and the warm lamp that lights it all.
//
// The New Year's Eve map (nye/model.js), the minigames (stage.js, props.js), the vehicles
// (toys.js) and the podium are all made of what is in here.
import * as THREE from 'three';
import { Kit, TAU, V3, star } from '../nye/kit.js';
import { KIND, stamp } from '../nye/pen.js';
import { mix, noise, rng } from '../nye/util.js';

/** The raw colour of card where it has been cut, and of brass wire. */
export const CARD = '#fffaf0';
export const BRASS = '#d8a743';

/** Everything the sets are made of: the town's kinds of surface, and what only the workshop has. */
export const CRAFT = { ...KIND, kraft: 7, mache: 8, ply: 12, board: 13, paper: 14, cloth: 15 };

/** The lamp over the table lights the middle of the board; what lies outside its pool falls into the evening. */
export const LAMPLIGHT = /* glsl */ `
  { float pool = smoothstep(1.32, 0.42, length((vWP.xz - uPool.xy) / uPool.zw));
    reflectedLight.directDiffuse *= mix(0.2, 1.0, pool);
    reflectedLight.directSpecular *= mix(0.2, 1.0, pool);
    reflectedLight.indirectDiffuse *= mix(vec3(0.42, 0.5, 0.72), vec3(1.0), pool); }`;

export const MODEL_PALETTE = {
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

/** Light, lens and print: the same photograph everywhere. */
export const MODEL_LOOK = {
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
  lamp: 0.62,
  glow: 0.95,
  wrap: 0.3,
};

// ==================================================================== materials
/** What only the sets use (see CRAFT): board, card, papier-mâché, plywood edges, cloth. */
const MORE = {
  albedo: /* glsl */ `
    else if (kind == 13.0) {
      // painted board: the strokes of a flat brush, along z (or along x when the gloss is over a half)
      vec2 b = vAux.z > 0.5 ? q.yx : q;
      diffuseColor.rgb *= 0.86 + 0.2 * texture2D(uDetail, vec2(b.x * 0.16, b.y * 0.02)).a + 0.08 * fib.r;
    } else if (kind == 7.0) {
      // corrugated card
      float f = 0.5 + 0.5 * sin(q.x * 24.0);
      diffuseColor.rgb *= (0.92 + 0.12 * fib.r) * mix(0.94, 0.8 + 0.24 * f, 1.0 - smoothstep(0.5, 1.6, fwidth(q.x) * 24.0));
    } else if (kind == 8.0) {
      // papier mache: torn strips, painted over
      diffuseColor.rgb *= 0.78 + 0.3 * texture2D(uDetail, q * 0.23).g + 0.12 * fib.r;
    } else if (kind == 12.0) {
      // the sawn edge of plywood: pale and dark veneers in turn
      float y = vWP.y * 7.0;
      float dark = smoothstep(0.34, 0.42, abs(fract(y) - 0.5)) * (1.0 - smoothstep(0.4, 1.2, fwidth(y)));
      diffuseColor.rgb *= (0.88 + 0.14 * texture2D(uDetail, vec2(q.x * 0.3, y * 0.21)).r) * (1.0 - 0.34 * dark);
    } else if (kind == 15.0) {
      vec2 wv = q * 30.0;
      diffuseColor.rgb *= 0.9 + 0.1 * fib.r + 0.13 * sin(wv.x) * sin(wv.y) * (1.0 - smoothstep(0.5, 1.8, fwidth(wv.x) + fwidth(wv.y)));
    }`,
  rough: /* glsl */ `if (kind == 13.0) roughnessFactor = 0.54; if (kind == 7.0 || kind == 14.0 || kind == 15.0) roughnessFactor = 0.9;`,
  normal: /* glsl */ `if (kind == 8.0) normal = bumpNormal(normal, -vViewPosition, texture2D(uDetail, vec2(vWP.x + vWP.y, vWP.z - vWP.y) * 0.23).g * 0.22);`,
  // paper flags sway: the gloss says how much (nothing at the pole). Both sides of the paper go the same way.
  vertex: /* glsl */ `if (abs(vAux.w * 15.0 - 14.0) < 0.3) {
      float side = sign(normal.x + normal.z * 0.37 + normal.y * 0.11 + 1e-4);
      transformed += normal * side * sin(uTime * 4.0 - vAux.z * 4.0 + (position.x + position.z) * 0.9) * vAux.z * 0.17;
    }`,
};

/**
 * What each KIND of surface looks like, as hooks for townShader. The patterns are laid out by the
 * place in the world; `local` lays them out on the object itself, so that they come along when it moves.
 * more: with the kinds that only the sets use.
 */
export function craftHooks({ local = false, more = false } = {}) {
  const albedo = /* glsl */ `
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
    }${more ? MORE.albedo : ''}`;
  const rough = /* glsl */ `if (kind == 9.0 || kind == 3.0) roughnessFactor = 0.62; if (kind == 1.0) roughnessFactor = 1.0;${more ? MORE.rough : ''}`;
  // (the grain of felt fades out where it is too fine to draw, and where the lamp only skims it: there it would turn to noise)
  const normal = /* glsl */ `if (kind == 1.0) {
      float grain = 0.015 * smoothstep(0.4, 0.9, wn.y) * (1.0 - smoothstep(0.012, 0.042, max(length(dFdx(vWP.xz)), length(dFdy(vWP.xz)))));
      #if NUM_DIR_LIGHTS > 0
        grain *= smoothstep(0.25, 0.65, dot(normal, directionalLights[0].direction));
      #endif
      normal = bumpNormal(normal, -vViewPosition, texture2D(uDetail, vWP.xz * 0.8).r * grain);
    }${more ? MORE.normal : ''}`;
  if (!local) return { key: LAMPLIGHT, albedo, rough, normal };
  const own = (s) => s.replaceAll('vWP', 'vOP').replaceAll('wn.', 'on.');
  return {
    key: LAMPLIGHT,
    vertexDecl: 'varying vec3 vOP; varying vec3 vON;',
    vertex: `vOP = position; vON = normal;${more ? MORE.vertex : ''}`,
    decl: 'varying vec3 vOP; varying vec3 vON;',
    albedo: `vec3 on = normalize(vON);\n${own(albedo)}`,
    rough,
    normal: own(normal),
  };
}

/** Glossy beads that keep their colour in the dark. */
export const beads = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, fog: false });
  m.onBeforeCompile = (s) => (s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.7;'));
  m.customProgramCacheKey = () => 'model|beads';
  return m;
};

// ==================================================================== the room the table stands in
/** What shiny things reflect: a room with a big warm lamp to the left and a cooler window to the right. */
export function roomScene() {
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

/** The room behind the model: warm and dark, with fairy lights far out of focus. */
export function roomDome(radius = 900) {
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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), mat);
  dome.renderOrder = -2;
  dome.frustumCulled = false;
  dome.userData.lab = 'sky';
  return dome;
}

/**
 * The painted sheet at the back: an evening sky with brush marks and rows of hills, as a texture to
 * wrap round the inside of a cylinder. `sky` is a list of [height from the top, colour], `hills` of
 * [height, how high they roll, how long the waves are, colour].
 */
export function paintedSky({ w = 2048, h = 320, seed = 12, sky = EVENING, hills = HILLS } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const R = rng(seed);
  const wash = g.createLinearGradient(0, 0, 0, h);
  for (const [t, k] of sky) wash.addColorStop(t, k);
  g.fillStyle = wash;
  g.fillRect(0, 0, w, h);
  // brush marks
  for (let k = 0; k < 900; k++) {
    const y = R() * h;
    g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,10,40,.05)';
    g.lineWidth = 3 + R() * 9;
    const x = R() * w;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 60, y + (R() - 0.5) * 14, x + 90 + R() * 120, y + (R() - 0.5) * 10);
    g.stroke();
  }
  for (const [y0, amp, k, col] of hills) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * y0 + (noise(x * k, y0 * 50) - 0.5) * amp * 2 - (y0 > 0.85 ? (Math.floor(x / 8) % 2) * 7 : 0));
    g.lineTo(w, h);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = -1;
  return tex;
}
export const EVENING = [[0, '#1d2f55'], [0.5, '#2f4d7d'], [0.78, '#5f7fa6'], [1, '#d9b69a']];
export const HILLS = [[0.72, 26, 0.006, '#7f97b2'], [0.8, 20, 0.009, '#5f7f8f'], [0.88, 16, 0.013, '#3f6470']];

/** The sheet itself, lit from behind a little: radius, height, how far round it goes (radians). */
export function backdrop(tex, { r, h, arc, seg = 110 }) {
  const sheet = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, h, seg, 1, true, Math.PI - arc / 2, arc),
    new THREE.MeshStandardMaterial({ map: tex, side: THREE.BackSide, roughness: 0.95, color: '#8a93a8', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.3 }),
  );
  sheet.userData.lab = 'sky';
  return sheet;
}

/** A crescent moon cut from card. */
export function paperMoon(p, R = 4.4) {
  const out = [];
  for (let k = 0; k <= 22; k++) {
    const a = -1.9 + (k / 22) * 3.8;
    out.push([Math.cos(a + Math.PI) * R, Math.sin(a + Math.PI) * R]);
  }
  const inn = out.map(([x, y], k) => [x * 0.74 + R * 0.432 * Math.sin((k / 22) * Math.PI) ** 0.6, y * 0.985]);
  for (const f of [1, -1]) {
    p.ink('#fbe9bd', { kind: KIND.print, glow: 0.1 });
    for (let k = 0; k < 22; k++) {
      const q = [[...out[k], f * 0.12], [...out[k + 1], f * 0.12], [...inn[k + 1], f * 0.12], [...inn[k], f * 0.12]];
      if (f > 0) p.quad(q[0], q[1], q[2], q[3]);
      else p.quad(q[3], q[2], q[1], q[0]);
    }
  }
}

/** A ball of n brass wires, radius 1: every other one shorter, a painted bead on the end of each. */
export function wireBall(n, long, short, bead = 0.075) {
  return stamp([0.5, 0.5], (p) => {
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
}

/** Brushed brass with an engraved line round it: the ground of a name plate. */
export function brassPlate(g, w, h, { line = 3, inset = 8 } = {}) {
  const l = g.createLinearGradient(0, 0, w, h);
  for (const [a, c] of [[0, '#f0cc78'], [0.45, '#fbe7ac'], [0.55, '#e0b456'], [1, '#f3d284']]) l.addColorStop(a, c);
  g.fillStyle = l;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7a5618';
  g.lineWidth = line;
  g.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
}

// ==================================================================== the kit
/** The town's builders, working in card, felt, wire and wood. */
export class ModelKit extends Kit {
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
    if (this.noSnow) return;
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
      p.ink(color, { kind: this.noSnow ? KIND.print : KIND.dusted });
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
    if (this.noSnow) return;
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
    const coat = o.coat ?? C.coats[o.hue % C.coats.length];
    const hat = o.hat ?? C.coats[(o.hue * 5 + 3) % C.coats.length];
    const skin = C.skin[(o.hue * 3) % C.skin.length];
    const w = (o.hue % 41) / 41;
    const ink = (c) => p.ink(c, { kind: o.still ? 0 : KIND.person, gloss: o.still ? 0.2 : w });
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
        ink(o.scarf ?? C.scarves[o.hue % C.scarves.length]);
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
