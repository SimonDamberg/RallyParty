import * as THREE from 'three';
import { addRim, canvasTexture, noiseTexture, rng, shadeHex, toonRamp } from '../../world/clay/toolkit.js';

// Five original cartoon looks for the same little world. Each kit says how the
// world is lit, which colours it uses, how materials are made and which prop
// shapes it prefers. None of them uses bloom or glow.

const col = (c) => (c instanceof THREE.Color ? c.clone() : new THREE.Color(c));
const copyFlags = (m, o) => {
  if (o.transparent) m.transparent = true;
  if (o.opacity != null) m.opacity = o.opacity;
  if (o.alphaTest) m.alphaTest = o.alphaTest;
  if (o.side != null) m.side = o.side;
  if (o.polygonOffset) {
    m.polygonOffset = true;
    m.polygonOffsetFactor = o.polygonOffsetFactor ?? -2;
  }
  if (o.depthWrite === false) m.depthWrite = false;
  return m;
};

/** Keep player colours recognisable but lift very dark ones so they read in a bright world. */
function lift(c, minL = 0.2, sat = 1) {
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * sat), Math.max(hsl.l, minL));
  return c;
}

// --- Ground textures -------------------------------------------------------------

function blobs(g, w, h, n, color, rMin, rMax, seed, soft = 0) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = R() * w;
    const y = R() * h;
    const r = rMin + R() * (rMax - rMin);
    const sx = 0.7 + R() * 0.6;
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        if (soft) {
          const grd = g.createRadialGradient(x + ox, y + oy, r * (1 - soft), x + ox, y + oy, r);
          grd.addColorStop(0, color);
          grd.addColorStop(1, color.startsWith('rgba') ? color.replace(/[\d.]+\)$/, '0)') : 'rgba(0,0,0,0)');
          g.fillStyle = grd;
        } else g.fillStyle = color;
        g.beginPath();
        g.ellipse(x + ox, y + oy, r * sx, r / sx, R() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

function tufts(g, w, h, n, color, size, seed, lw = 3) {
  const R = rng(seed);
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = R() * w;
    const y = R() * h;
    const s = size * (0.7 + R() * 0.6);
    g.beginPath();
    g.moveTo(x - s * 0.6, y - s);
    g.lineTo(x, y);
    g.lineTo(x + s * 0.15, y - s * 1.25);
    g.moveTo(x, y);
    g.lineTo(x + s * 0.7, y - s * 0.9);
    g.stroke();
  }
}

function hatch(g, w, h, n, color, size, seed) {
  const R = rng(seed);
  g.strokeStyle = color;
  g.lineWidth = 3;
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = R() * w;
    const y = R() * h;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.moveTo(x + k * size * 0.45, y);
      g.lineTo(x + k * size * 0.45 + size * 0.35, y - size);
      g.stroke();
    }
  }
}

/** Island side: grass lip on top, then soil. v = 1 at the grass edge. */
function sideTexture(draw) {
  const t = canvasTexture(256, 256, draw);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function scallopLip(g, w, h, color, depth, bumps, wobble = 0) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  const step = w / bumps;
  for (let i = bumps; i >= 0; i--) {
    const x = i * step;
    const d = depth * (1 + (wobble ? Math.sin(i * 2.3) * wobble : 0));
    g.quadraticCurveTo(x + step / 2, d * 1.6, x, d * 0.7);
  }
  g.closePath();
  g.fill();
}

function grainTexture(base = 232, contrast = 26, seed = 5, rings = 26) {
  return canvasTexture(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = `rgb(${base},${base},${base})`;
      g.fillRect(0, 0, w, h);
      const R = rng(seed);
      for (let i = 0; i < rings * 3; i++) {
        const y0 = R() * h;
        const a = 4 + R() * 14;
        const f = 0.004 + R() * 0.01;
        const ph = R() * 6;
        const d = base - contrast * (0.4 + R() * 0.6);
        g.strokeStyle = `rgba(${d},${d * 0.94},${d * 0.86},${0.25 + R() * 0.35})`;
        g.lineWidth = 1 + R() * 2.5;
        g.beginPath();
        for (let x = 0; x <= w; x += 8) {
          const y = y0 + Math.sin(x * f + ph) * a + Math.sin(x * f * 3.1 + ph) * a * 0.25;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
    },
    { repeat: [1, 1] },
  );
}

// --- Material factories ------------------------------------------------------------

function gummyMat(env) {
  return (color, role, o = {}) => {
    const c = col(color);
    if (role === 'light') return new THREE.MeshBasicMaterial({ color: c });
    if (role === 'ground' || role === 'track' || role === 'side')
      return copyFlags(new THREE.MeshStandardMaterial({ color: c, map: o.map || null, roughness: role === 'track' ? 0.55 : 0.75 }), o);
    if (role === 'paint') lift(c, 0.24, 1.08);
    const m = new THREE.MeshPhysicalMaterial({
      color: role === 'glass' ? new THREE.Color('#25305a') : c,
      map: o.map || null,
      roughness: role === 'glass' ? 0.05 : role === 'rubber' ? 0.55 : 0.32,
      metalness: role === 'gold' ? 0.45 : 0,
      clearcoat: role === 'rubber' ? 0.2 : 0.9,
      clearcoatRoughness: 0.14,
      envMapIntensity: env,
    });
    if (role !== 'decal' && role !== 'water') addRim(m, '#ffffff', 0.2, 2.6);
    return copyFlags(m, o);
  };
}

function toonMat(ramp, { rim = 0.25, rimColor = '#fff8e6', minL = 0.22 } = {}) {
  return (color, role, o = {}) => {
    const c = col(color);
    if (role === 'light') return new THREE.MeshBasicMaterial({ color: c });
    if (role === 'paint') lift(c, minL, 1.05);
    if (role === 'glass') c.set('#2a3a5c');
    if (role === 'metal') c.lerp(new THREE.Color('#b9c3d6'), 0.4);
    const m = new THREE.MeshToonMaterial({ color: c, map: o.map || null, gradientMap: ramp });
    if (rim && !['ground', 'track', 'side', 'decal', 'water'].includes(role)) addRim(m, rimColor, rim, 3);
    return copyFlags(m, o);
  };
}

function clayMat(bump) {
  return (color, role, o = {}) => {
    const c = col(color);
    if (role === 'light') return new THREE.MeshBasicMaterial({ color: c });
    if (role === 'paint') lift(c, 0.22, 0.92);
    if (role === 'glass') c.set('#2d3550');
    if (role === 'metal') c.lerp(new THREE.Color('#a9a39b'), 0.5);
    const hsl = {};
    c.getHSL(hsl);
    const m = new THREE.MeshPhysicalMaterial({
      color: c,
      map: o.map || null,
      roughness: role === 'glass' ? 0.35 : role === 'water' ? 0.45 : 0.88,
      sheen: 0.7,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color().setHSL(hsl.h, hsl.s * 0.6, Math.min(0.85, hsl.l + 0.3)),
      bumpMap: o.noBump ? null : bump,
      bumpScale: role === 'ground' ? 1.2 : 2.2,
      envMapIntensity: 0.6,
    });
    return copyFlags(m, o);
  };
}

function woodMat({ grain, grainPaint, felt }) {
  return (color, role, o = {}) => {
    const c = col(color);
    if (role === 'light') return new THREE.MeshBasicMaterial({ color: c });
    if (role === 'paint') lift(c, 0.22, 1.0);
    if (role === 'ground')
      return copyFlags(
        new THREE.MeshPhysicalMaterial({ color: c, map: o.map || felt, roughness: 1, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(shadeHex('#' + c.getHexString(), 0.25)) }),
        o,
      );
    if (role === 'wood' || role === 'side') return copyFlags(new THREE.MeshStandardMaterial({ color: c, map: o.map || grain, roughness: 0.62 }), o);
    if (role === 'glass') c.set('#2b3a52');
    if (role === 'metal') c.lerp(new THREE.Color('#c8ccd2'), 0.4);
    const m = new THREE.MeshPhysicalMaterial({
      color: c,
      map: o.map || (role === 'rubber' || role === 'decal' ? null : grainPaint),
      roughness: role === 'rubber' ? 0.8 : 0.5,
      clearcoat: role === 'rubber' ? 0 : 0.45,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.7,
    });
    return copyFlags(m, o);
  };
}

// --- The five kits -------------------------------------------------------------------------

function gummy() {
  const c = {
    grass: '#80d65a',
    grass2: '#a6ee6c',
    lip: '#5cc93a',
    soil: '#ffad6b',
    soil2: '#ff8f57',
    under: '#e9845a',
    rock: '#c4b2ff',
    track: '#8389c4',
    line: '#ffffff',
    kerb: ['#ff4f7b', '#ffffff'],
    water: '#3cc6ff',
    foam: '#ffffff',
    sand: '#ffe2a3',
    trunk: '#fff3e6',
    leaves: ['#79df48', '#37d39c', '#ff8bcf', '#ffd447', '#56c8ff'],
    walls: ['#fff3e4', '#ffd3e8', '#d5efff', '#fff1b3'],
    roofs: ['#ff5d8f', '#4fb6ff', '#ff9f43', '#9b7bff'],
    cloud: '#ffffff',
    stand: '#ffffff',
    standTrim: '#ff5d8f',
    awning: ['#ff5d8f', '#ffffff'],
    crowd: ['#ff5d8f', '#4fb6ff', '#ffd447', '#79df48', '#9b7bff', '#ff9f43', '#ffffff', '#37d39c'],
    flowers: ['#ffffff', '#ff7ab8', '#ffd447', '#9b7bff'],
    gold: '#ffc23a',
    pedestal: '#ff4f7b',
    post: '#ffffff',
    snow: '#ffffff',
    mountain: '#b6a3ff',
    dice: ['#ff4f7b', '#ffffff'],
  };
  return {
    id: 'gummy',
    name: 'Gummy Pop',
    blurb: 'Glossy candy colours, squishy inflatable kerbs and gumdrop trees. Bright and bouncy, like a bath toy.',
    sky: [
      [0, '#39b2ff'],
      [0.55, '#9be0ff'],
      [1, '#ffe3f1'],
    ],
    exposure: 1.0,
    env: 0.5,
    hemi: ['#e8f6ff', '#ffd3e6', 1.55],
    sun: ['#fff6ea', 2.3],
    sunDir: [-0.45, 1, 0.55],
    shadowRadius: 5,
    shadowIntensity: 0.7,
    island: { depth: 3, bevel: 1.4, bottom: true },
    c,
    pads: { boost: '#35d07a', penalty: '#ff5470', radio: '#4f9dff', hazard: '#ffc82e', drs: '#1fd0c0', quiz: '#9b6bff' },
    kerb: 'tube',
    pad: 'cushion',
    tree: 'gumdrop',
    arch: 'inflatable',
    round: 0.3,
    lumpy: 0,
    mat: gummyMat(0.5),
    groundMap: () =>
      canvasTexture(
        512,
        512,
        (g, w, h) => {
          g.fillStyle = c.grass;
          g.fillRect(0, 0, w, h);
          blobs(g, w, h, 16, 'rgba(190,255,140,.55)', 30, 70, 4, 0.6);
          blobs(g, w, h, 40, 'rgba(255,255,255,.18)', 6, 12, 9);
        },
        { repeat: [1 / 16, 1 / 16] },
      ),
    sideMap: () =>
      sideTexture((g, w, h) => {
        g.fillStyle = c.soil;
        g.fillRect(0, 0, w, h);
        g.fillStyle = c.soil2;
        g.fillRect(0, h * 0.52, w, h * 0.12);
        g.fillStyle = '#ffd09a';
        g.fillRect(0, h * 0.78, w, h * 0.08);
        scallopLip(g, w, h, c.lip, h * 0.2, 6);
      }),
    trackMap: null,
  };
}

function sunny() {
  const c = {
    grass: '#5ccc3a',
    grass2: '#7fdc4e',
    lip: '#4fbf33',
    soil: '#b9733e',
    soil2: '#9a5a2e',
    under: '#8d5530',
    rock: '#a9a3b8',
    track: '#4d5874',
    line: '#ffffff',
    kerb: ['#ff3d3d', '#ffffff'],
    water: '#2fa8ff',
    foam: '#ffffff',
    sand: '#ffe0a0',
    trunk: '#8a5a34',
    leaves: ['#3fb83a', '#5ccc3a', '#2d9e48', '#8fd63f'],
    walls: ['#fff4dc', '#ffd7b0', '#dff0ff', '#ffe98a'],
    roofs: ['#e6423a', '#2f7fe0', '#f08a24', '#8a4fd6'],
    cloud: '#ffffff',
    stand: '#eef2f7',
    standTrim: '#e6423a',
    awning: ['#e6423a', '#ffffff'],
    crowd: ['#e6423a', '#2f7fe0', '#ffd23a', '#38c25a', '#8a4fd6', '#f08a24', '#ffffff', '#ff6fb0'],
    flowers: ['#ffffff', '#ff5b8a', '#ffd23a', '#7a6cff'],
    gold: '#ffc22e',
    pedestal: '#e6423a',
    post: '#f4f4f4',
    snow: '#ffffff',
    mountain: '#7b8fae',
    dice: ['#e6423a', '#ffffff'],
  };
  const ramp = toonRamp([0.5, 0.78, 1.0], 0.035);
  return {
    id: 'sunny',
    name: 'Sunny Toon',
    blurb: 'Soft cel shading with three light bands and a warm rim light. Clean shapes, a saturated summer palette, no outlines.',
    sky: [
      [0, '#2c97ff'],
      [0.6, '#8ad6ff'],
      [1, '#dcf5ff'],
    ],
    exposure: 1.0,
    env: 0,
    hemi: ['#d6ecff', '#8cc46e', 1.05],
    sun: ['#fff1d6', 2.35],
    sunDir: [-0.5, 1, 0.5],
    shadowRadius: 2,
    shadowIntensity: 0.55,
    island: { depth: 3.2, bevel: 1.1, bottom: true },
    c,
    pads: { boost: '#22b573', penalty: '#e5333f', radio: '#3b82f6', hazard: '#ffc21a', drs: '#12b5a6', quiz: '#8b5cf6' },
    kerb: 'flat',
    pad: 'disc',
    tree: 'puff',
    arch: 'gantry',
    round: 0.18,
    lumpy: 0,
    mat: toonMat(ramp, { rim: 0.28 }),
    groundMap: () =>
      canvasTexture(
        512,
        512,
        (g, w, h) => {
          g.fillStyle = c.grass;
          g.fillRect(0, 0, w, h);
          blobs(g, w, h, 12, c.grass2, 24, 60, 3);
          tufts(g, w, h, 70, 'rgba(40,120,30,.55)', 9, 8);
          tufts(g, w, h, 40, 'rgba(200,255,150,.6)', 7, 15);
        },
        { repeat: [1 / 14, 1 / 14] },
      ),
    sideMap: () =>
      sideTexture((g, w, h) => {
        g.fillStyle = c.soil;
        g.fillRect(0, 0, w, h);
        g.fillStyle = c.soil2;
        g.fillRect(0, h * 0.62, w, h * 0.38);
        const R = rng(2);
        for (let i = 0; i < 14; i++) {
          g.fillStyle = i % 2 ? '#c98a55' : '#8d532b';
          g.beginPath();
          g.roundRect(R() * w, h * 0.3 + R() * h * 0.6, 10 + R() * 18, 6 + R() * 8, 5);
          g.fill();
        }
        scallopLip(g, w, h, c.lip, h * 0.16, 10, 0.3);
      }),
    trackMap: null,
  };
}

function ink() {
  const c = {
    grass: '#58cf47',
    grass2: '#74db57',
    lip: '#3fb52f',
    soil: '#d4884a',
    soil2: '#b96f37',
    under: '#a35f30',
    rock: '#b3aec4',
    track: '#454859',
    line: '#ffffff',
    kerb: ['#ff3b3b', '#ffffff'],
    water: '#3ab8ff',
    foam: '#ffffff',
    sand: '#ffe39b',
    trunk: '#9a6338',
    leaves: ['#3ec04a', '#62d24b', '#2aa653', '#a5db3f'],
    walls: ['#fff6df', '#ffd2a8', '#e3f2ff', '#fff08a'],
    roofs: ['#ff4a3d', '#2f86ff', '#ff9a1f', '#9a52ff'],
    cloud: '#ffffff',
    stand: '#f3f3f3',
    standTrim: '#ff4a3d',
    awning: ['#ff4a3d', '#ffffff'],
    crowd: ['#ff4a3d', '#2f86ff', '#ffd83a', '#3ec04a', '#9a52ff', '#ff9a1f', '#ffffff', '#ff6fb0'],
    flowers: ['#ffffff', '#ff4f86', '#ffd83a', '#7d6bff'],
    gold: '#ffcc2e',
    pedestal: '#ff4a3d',
    post: '#ffffff',
    snow: '#ffffff',
    mountain: '#8fa0bd',
    dice: ['#ff4a3d', '#ffffff'],
  };
  const ramp = toonRamp([0.58, 1.0], 0);
  return {
    id: 'ink',
    name: 'Ink Comic',
    blurb: 'Hard two-tone cel shading with bold ink outlines on everything, like a Saturday-morning cartoon.',
    sky: [
      [0, '#4fc0ff'],
      [0.7, '#a8e8ff'],
      [1, '#e6f9ff'],
    ],
    skyExtra: (g, w, h) => {
      // Halftone dots fading towards the horizon.
      // The sky is stretched over a 16:9 screen, so the dots are drawn squashed.
      g.fillStyle = 'rgba(255,255,255,.4)';
      const step = 14;
      for (let y = h * 0.5, row = 0; y < h; y += step, row++) {
        const r = ((y - h * 0.5) / (h * 0.5)) * 4.2;
        for (let x = row % 2 ? step / 2 : 0; x < w; x += step / 1.78) {
          g.beginPath();
          g.ellipse(x, y, r / 1.78, r, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    },
    exposure: 1.0,
    env: 0,
    hemi: ['#dff1ff', '#9ccc80', 0.95],
    sun: ['#fff6e2', 2.4],
    sunDir: [-0.55, 1, 0.45],
    shadowRadius: 1,
    shadowIntensity: 0.5,
    island: { depth: 3.2, bevel: 1.0, bottom: true },
    c,
    pads: { boost: '#22c06e', penalty: '#ff3b47', radio: '#3b82f6', hazard: '#ffc21a', drs: '#12c2b2', quiz: '#8b5cf6' },
    kerb: 'flat',
    pad: 'disc',
    tree: 'puff',
    arch: 'gantry',
    round: 0.15,
    lumpy: 0,
    outline: { color: '#1c1218', px: 0.0024 },
    mat: toonMat(ramp, { rim: 0 }),
    groundMap: () =>
      canvasTexture(
        512,
        512,
        (g, w, h) => {
          g.fillStyle = c.grass;
          g.fillRect(0, 0, w, h);
          blobs(g, w, h, 10, c.grass2, 26, 64, 5);
          hatch(g, w, h, 46, 'rgba(28,18,24,.55)', 10, 6);
        },
        { repeat: [1 / 14, 1 / 14] },
      ),
    sideMap: () =>
      sideTexture((g, w, h) => {
        g.fillStyle = c.soil;
        g.fillRect(0, 0, w, h);
        g.fillStyle = c.soil2;
        g.fillRect(0, h * 0.6, w, h * 0.4);
        g.strokeStyle = '#1c1218';
        g.lineWidth = 3;
        const R = rng(4);
        for (let i = 0; i < 10; i++) {
          g.fillStyle = '#e8a66b';
          g.beginPath();
          g.roundRect(R() * w, h * 0.32 + R() * h * 0.55, 12 + R() * 18, 7 + R() * 8, 5);
          g.fill();
          g.stroke();
        }
        scallopLip(g, w, h, c.lip, h * 0.16, 9, 0.35);
        g.strokeStyle = '#1c1218';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(0, 2);
        g.lineTo(w, 2);
        g.stroke();
      }),
    trackMap: null,
  };
}

function clay() {
  const c = {
    grass: '#74c24c',
    grass2: '#86cf5a',
    lip: '#62b23e',
    soil: '#c98153',
    soil2: '#b06c42',
    under: '#9b5e3c',
    rock: '#a8a097',
    track: '#77706d',
    line: '#f3ece0',
    kerb: ['#e4503f', '#f4ede1'],
    water: '#4fb3e3',
    foam: '#eaf6fb',
    sand: '#efd29c',
    trunk: '#8f5f3e',
    leaves: ['#5fae3e', '#7cc24e', '#3f9a4a', '#a7c94a'],
    walls: ['#f4e7d3', '#f2c9a4', '#d9e6ee', '#f4dc8e'],
    roofs: ['#d6533f', '#4b86c7', '#e08b3c', '#8a63b8'],
    cloud: '#fbf8f2',
    stand: '#eee6da',
    standTrim: '#d6533f',
    awning: ['#d6533f', '#f4ede1'],
    crowd: ['#d6533f', '#4b86c7', '#f0c34a', '#6cb84a', '#8a63b8', '#e08b3c', '#f4ede1', '#e57aa5'],
    flowers: ['#fbf8f2', '#e5668e', '#f0c34a', '#8a7ad8'],
    gold: '#e7b23e',
    pedestal: '#d6533f',
    post: '#f4ede1',
    snow: '#fbf8f2',
    mountain: '#9a9aa8',
    dice: ['#d6533f', '#f4ede1'],
  };
  const bump = noiseTexture(256, { scale: 10, octaves: 4, contrast: 1.4, seed: 11, repeat: [2, 2] });
  return {
    id: 'clay',
    name: 'Clay Town',
    blurb: 'Hand-squished modelling clay: matte, slightly lumpy shapes with thumbprint texture and warm, soft afternoon light.',
    sky: [
      [0, '#78c3ea'],
      [0.6, '#bfe3f0'],
      [1, '#ffe6c6'],
    ],
    exposure: 1.02,
    env: 0.3,
    hemi: ['#dcecff', '#b98a66', 1.15],
    sun: ['#ffe2bf', 2.5],
    sunDir: [-0.7, 0.85, 0.45],
    shadowRadius: 9,
    shadowIntensity: 0.75,
    island: { depth: 3, bevel: 1.6, bottom: true },
    c,
    pads: { boost: '#4fb56c', penalty: '#e0503f', radio: '#4f86d8', hazard: '#f0bf3a', drs: '#3bb2a5', quiz: '#8b68d0' },
    kerb: 'sausage',
    pad: 'clay',
    tree: 'blob',
    arch: 'gantry',
    round: 0.3,
    lumpy: 1,
    mat: clayMat(bump),
    groundMap: () =>
      canvasTexture(
        512,
        512,
        (g, w, h) => {
          g.fillStyle = c.grass;
          g.fillRect(0, 0, w, h);
          blobs(g, w, h, 18, 'rgba(150,215,100,.5)', 20, 55, 6, 0.5);
          blobs(g, w, h, 12, 'rgba(70,140,50,.25)', 20, 45, 13, 0.6);
        },
        { repeat: [1 / 16, 1 / 16] },
      ),
    sideMap: () =>
      sideTexture((g, w, h) => {
        g.fillStyle = c.soil;
        g.fillRect(0, 0, w, h);
        g.fillStyle = c.soil2;
        g.fillRect(0, h * 0.58, w, h * 0.42);
        scallopLip(g, w, h, c.lip, h * 0.14, 5, 0.4);
      }),
    trackMap: null,
  };
}

function wood() {
  const c = {
    grass: '#4fa45a',
    grass2: '#5cb466',
    lip: '#4fa45a',
    soil: '#dcab72',
    soil2: '#c8925a',
    under: '#c08a55',
    rock: '#9aa0a8',
    track: '#7d8693',
    line: '#f6efe2',
    kerb: ['#d8432f', '#f6eee0'],
    water: '#3d93d6',
    foam: '#f6efe2',
    sand: '#e9cf98',
    trunk: '#dcab72',
    leaves: ['#3f9a4e', '#69b84a', '#2f7f50', '#9cc63e'],
    walls: ['#f6eee0', '#f2c38f', '#cfe2ec', '#f4d97a'],
    roofs: ['#d8432f', '#2f6fb8', '#e8892c', '#7a4fb0'],
    cloud: '#fbf7ef',
    stand: '#f2e6d2',
    standTrim: '#d8432f',
    awning: ['#d8432f', '#f6eee0'],
    crowd: ['#d8432f', '#2f6fb8', '#f2c230', '#4fa45a', '#7a4fb0', '#e8892c', '#f6eee0', '#dcab72'],
    flowers: ['#fbf7ef', '#e2557c', '#f2c230', '#6f62d6'],
    gold: '#e8b33a',
    pedestal: '#d8432f',
    post: '#dcab72',
    snow: '#fbf7ef',
    mountain: '#8b97a8',
    dice: ['#d8432f', '#f6eee0'],
  };
  const grain = grainTexture(226, 40, 5);
  const grainPaint = grainTexture(246, 18, 9, 18);
  const felt = noiseTexture(256, { scale: 60, octaves: 2, contrast: 0.35, seed: 4, repeat: [6, 6] });
  felt.colorSpace = THREE.SRGBColorSpace;
  return {
    id: 'wood',
    name: 'Wooden Toy Box',
    blurb: 'A painted wooden playset on a felt board: lacquered toy blocks, peg trees and wooden rails along the track.',
    sky: [
      [0, '#93cdea'],
      [0.65, '#dcefee'],
      [1, '#fff0da'],
    ],
    exposure: 1.0,
    env: 0.35,
    hemi: ['#fff3e0', '#c9a27c', 1.25],
    sun: ['#fff0da', 2.35],
    sunDir: [-0.5, 1, 0.6],
    shadowRadius: 5,
    shadowIntensity: 0.75,
    island: { depth: 2.2, bevel: 0.5, bottom: false },
    c,
    pads: { boost: '#3fae6a', penalty: '#d8432f', radio: '#3a78c8', hazard: '#f2c230', drs: '#22a89a', quiz: '#7a5cc8' },
    kerb: 'rail',
    pad: 'token',
    tree: 'peg',
    arch: 'gantry',
    round: 0.12,
    lumpy: 0,
    mat: woodMat({ grain, grainPaint, felt }),
    groundMap: () => null,
    sideMap: () => {
      const t = grainTexture(222, 46, 21);
      t.repeat.set(1, 1);
      return t;
    },
    trackMap: () =>
      canvasTexture(
        512,
        128,
        (g, w, h) => {
          g.drawImage(grainPaint.image, 0, 0, w, h);
          g.fillStyle = 'rgba(40,30,20,.35)';
          for (let x = 0; x < w; x += w / 4) g.fillRect(x, 0, 3, h);
        },
        { repeat: [1, 1] },
      ),
  };
}

export const STYLES = [gummy(), sunny(), ink(), clay(), wood()];
export const styleById = (id) => STYLES.find((s) => s.id === id) || STYLES[0];
