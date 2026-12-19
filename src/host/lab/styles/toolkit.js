import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Small helpers shared by the style kits: seeded randomness, noise, toon ramps,
// rim light, ink outlines and canvas textures.

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 3D value noise in [0, 1]. */
export function noise3(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return L(
    L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v),
    L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

/** Push vertices along their normals with noise: hand-made, squishy shapes. */
export function lumpy(geo, amp = 0.06, freq = 2.2, seed = 0) {
  geo = geo.index ? geo : mergeVertices(geo);
  const pos = geo.attributes.position;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const k = noise3(p.x * freq + seed, p.y * freq, p.z * freq) - 0.5 + (noise3(p.x * freq * 2.7, p.y * freq * 2.7 + seed, p.z * freq * 2.7) - 0.5) * 0.4;
    p.addScaledVector(n, k * amp * 2);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Toon light ramp for MeshToonMaterial. `levels` are the brightness bands from
 * shadow to lit; `soft` blends each step over that fraction of the ramp.
 */
export function toonRamp(levels, soft = 0) {
  const N = 256;
  const data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const f = t * levels.length;
    let k = Math.min(levels.length - 1, Math.floor(f));
    let v = levels[k];
    if (soft > 0 && k < levels.length - 1) {
      const edge = (k + 1) / levels.length;
      const d = (t - (edge - soft)) / soft;
      if (d > 0) v = levels[k] + (levels[k + 1] - levels[k]) * THREE.MathUtils.smoothstep(d, 0, 1) * 0.5;
    }
    if (soft > 0 && k > 0) {
      const edge = k / levels.length;
      const d = (t - edge) / soft;
      if (d < 1) v = levels[k - 1] + (levels[k] - levels[k - 1]) * (0.5 + THREE.MathUtils.smoothstep(d, 0, 1) * 0.5);
    }
    const b = Math.round(Math.min(1, v) * 255);
    data.set([b, b, b, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, N, 1);
  tex.minFilter = tex.magFilter = soft > 0 ? THREE.LinearFilter : THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Fresnel rim light added to any lit material: a bright edge that pops shapes off the background. */
export function addRim(mat, color, strength = 0.3, power = 3) {
  const c = new THREE.Color(color);
  const key = `rim${c.getHexString()}${strength}${power}`;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.rimColor = { value: c };
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform vec3 rimColor;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `{ float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
           outgoingLight += rimColor * pow(rimF, ${power.toFixed(2)}) * ${strength.toFixed(3)}; }
         #include <opaque_fragment>`,
      );
  };
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => prevKey() + key;
  return mat;
}

// Ink outlines ---------------------------------------------------------------
// Inverted hulls: each mesh gets a back-face twin pushed out along smoothed
// normals in view space, so lines keep about the same width on screen.

const hullGeos = new WeakMap();
function hullGeometry(geo) {
  let h = hullGeos.get(geo);
  if (!h) {
    h = new THREE.BufferGeometry();
    h.setAttribute('position', geo.attributes.position);
    if (geo.index) h.setIndex(geo.index);
    h = mergeVertices(h, 1e-3);
    h.computeVertexNormals();
    hullGeos.set(geo, h);
  }
  return h;
}

const outlineMats = new Map();
export function outlineMaterial(color, px, maxWorld) {
  const key = `${color}|${px}|${maxWorld}`;
  let m = outlineMats.get(key);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, width: { value: px }, maxWorld: { value: maxWorld } },
    vertexShader: /* glsl */ `
      uniform float width;
      uniform float maxWorld;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 nn = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          nn = mat3(instanceMatrix) * nn;
        #endif
        vec4 mv = modelViewMatrix * p;
        vec3 n = normalize(normalMatrix * nn);
        float w = min(width * -mv.z, maxWorld);
        mv.xyz += n * w;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      void main() {
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
  });
  outlineMats.set(key, m);
  return m;
}

/** Give every visible lit mesh under `root` an ink outline. */
export function addOutlines(root, { color = '#1a1016', px = 0.0021, scale = 1 } = {}) {
  const meshes = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.noOutline || o.userData.isOutline) return;
    if (o.material?.isShaderMaterial || o.material?.isMeshBasicMaterial || o.material?.side === THREE.BackSide) return;
    if (o.material?.transparent && o.material.opacity < 0.9) return;
    meshes.push(o);
  });
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const ws = new THREE.Vector3();
  for (const o of meshes) {
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    o.getWorldScale(ws);
    const r = o.geometry.boundingSphere.radius * Math.max(ws.x, ws.y, ws.z);
    // Thin parts get thin lines: a line never grows past a fraction of the part.
    box.setFromBufferAttribute(o.geometry.attributes.position);
    box.getSize(size).multiply(ws);
    const thin = Math.min(size.x || r, size.y || r, size.z || r);
    const maxWorld = Math.max(0.012, Math.min(r * 0.06, thin * 0.35 + 0.01, 0.16)) * scale;
    const hull = o.isInstancedMesh ? new THREE.InstancedMesh(hullGeometry(o.geometry), null, o.count) : new THREE.Mesh(hullGeometry(o.geometry));
    if (o.isInstancedMesh) hull.instanceMatrix = o.instanceMatrix;
    hull.material = outlineMaterial(color, px * scale, +maxWorld.toFixed(3));
    hull.userData.isOutline = true;
    hull.castShadow = false;
    hull.receiveShadow = false;
    o.add(hull);
  }
}

// Canvas textures --------------------------------------------------------------

export function canvasTexture(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** Vertical sky gradient for scene.background; stops are [t, color]. */
export function skyTexture(stops, extra) {
  return canvasTexture(extra ? 512 : 16, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    for (const [t, c] of stops) grd.addColorStop(t, c);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    extra?.(g, w, h);
  });
}

/** Greyscale noise, good for bump maps (clay thumbprints, felt, wood grain). Mirrored, so it tiles without seams. */
export function noiseTexture(size, { scale = 8, octaves = 3, contrast = 1, seed = 3, stretch = 1, repeat = [1, 1] } = {}) {
  const t = canvasTexture(
    size,
    size,
    (g, w, h) => {
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let v = 0;
          let a = 1;
          let f = scale / w;
          let tot = 0;
          for (let o = 0; o < octaves; o++) {
            v += a * noise3(x * f, (y * f) / stretch, seed + o * 7.3);
            tot += a;
            a *= 0.5;
            f *= 2;
          }
          const n = Math.max(0, Math.min(255, 128 + (v / tot - 0.5) * contrast * 255));
          const i = (y * w + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
          img.data[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    },
    { repeat, srgb: false },
  );
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  return t;
}

/** Stripes along a texture's u axis (kerbs, inflatable tubes, awnings). */
export function stripeTexture(colors, count, { soft = 0, vertical = false } = {}) {
  return canvasTexture(
    256,
    32,
    (g, w, h) => {
      const step = w / colors.length;
      colors.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(i * step, 0, step + 1, h);
      });
      if (soft) {
        g.globalAlpha = soft;
        g.fillStyle = '#fff';
        g.fillRect(0, h * 0.2, w, h * 0.12);
      }
    },
    { repeat: vertical ? [1, count] : [count, 1] },
  );
}

export const shadeHex = (hex, k) => {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + k)));
  return '#' + c.getHexString();
};
