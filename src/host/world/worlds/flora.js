// Stylised low-poly ground cover, shared by the worlds so they read as one art
// style with the low-poly cars, boats and palms:
//   - a painted lawn: soft colour patches, faint wide mowing stripes, fine grain
//     (no tiling texture, so nothing shimmers or repeats)
//   - grass tufts: a few tapered blades, dark at the root and sunlit at the tip,
//     swaying in the wind
//   - flowers: small faceted five-point blossoms on stems, in clumps, drifts and
//     tidy beds with mulch and a stone edge
//   - bushes: faceted clusters of low-poly spheres
// Everything is instanced (one draw call per part), lit with "up" normals so the
// blades and petals shade like the ground they stand on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sceneryTime } from '../scenery/textures.js';
import { rng } from '../scenery/canvas.js';

const TAU = Math.PI * 2;
const UP = [0, 1, 0];

// ------------------------------------------------------------------ lawn
const NOISE_GLSL = `
float floraHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float floraNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(floraHash(i), floraHash(i + vec2(1.0, 0.0)), f.x), mix(floraHash(i + vec2(0.0, 1.0)), floraHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

/**
 * The mown lawn around the circuit, painted in the shader from world position.
 * @param {{light:string, dark:string, dry:string, stripe?:number, stripeWidth?:number}} style
 */
export function lawnMaterial({ light = '#73ad48', dark = '#5a963b', dry = '#b0b25e', stripe = 0.04, stripeWidth = 7 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const uniforms = {
    uLight: { value: new THREE.Color(light) },
    uDark: { value: new THREE.Color(dark) },
    uDry: { value: new THREE.Color(dry) },
    uStripe: { value: stripe },
    uStripeW: { value: stripeWidth },
  };
  m.userData.lawn = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLawnPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLawnPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLawnPos;
        uniform vec3 uLight, uDark, uDry;
        uniform float uStripe, uStripeW;
        ${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 p = vLawnPos.xz;
          float big = floraNoise(p * 0.045) * 0.65 + floraNoise(p * 0.12 + 7.0) * 0.35;
          vec3 c = mix(uDark, uLight, smoothstep(0.28, 0.72, big));
          c = mix(c, uDry, smoothstep(0.6, 0.85, floraNoise(p * 0.022 + 31.0)) * 0.4);
          float s = smoothstep(-0.3, 0.3, sin(p.y * 3.14159265 / uStripeW));
          c *= 1.0 + uStripe * (s * 2.0 - 1.0);
          c *= 0.965 + 0.07 * floraNoise(p * 1.6 + 3.0);
          diffuseColor.rgb *= c;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'flora-lawn';
  return m;
}

// ------------------------------------------------------------------ wind
/** Sway instanced plants in world space: tips move most, a steady breeze plus gusts. */
function sway(material, amp, key) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = sceneryTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <project_vertex>',
      `vec4 mvPosition = vec4(transformed, 1.0);
      vec3 swayO = vec3(0.0);
      float swayS = 1.0;
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
        swayO = instanceMatrix[3].xyz;
        swayS = length(instanceMatrix[1].xyz);
      #endif
      {
        float k = max(transformed.y, 0.0) * max(transformed.y, 0.0) * swayS * ${amp.toFixed(3)};
        vec2 w = vec2(sin(uTime * 1.3 + swayO.x * 0.11 + swayO.z * 0.07), 0.6 * cos(uTime * 1.05 + swayO.x * 0.07 - swayO.z * 0.1));
        w += 0.35 * vec2(sin(uTime * 3.3 + swayO.x * 0.9 + transformed.y * 2.0), sin(uTime * 2.9 + swayO.z * 0.8));
        mvPosition.xz += (w + vec2(0.55, 0.25)) * k;
      }
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// ------------------------------------------------------------------ geometry
/** Build a non-indexed geometry from triangles: verts [[x,y,z],…], colours [[r,g,b],…] per vertex. */
function triGeo(pos, col, normals = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos.flat(), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col.flat(), 3));
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals.flat(), 3));
  else g.computeVertexNormals();
  return g;
}
const lin = (hex) => new THREE.Color(hex).toArray();
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A tuft of tapered blades, 1 unit tall, coloured root → tip. */
function tuftGeometry(seed, base, tip, blades = 9) {
  const r = rng(seed);
  const pos = [];
  const col = [];
  const cb = lin(base);
  const ct = lin(tip);
  const cm = lerp3(cb, ct, 0.55);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * TAU + r() * 0.6;
    const d = 0.03 + r() * 0.24;
    const lean = 0.08 + r() * 0.26;
    const h = 0.45 + r() * 0.4;
    const w = 0.085 + r() * 0.05;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const sx = -sa + (r() - 0.5) * 0.6;
    const sz = ca + (r() - 0.5) * 0.6;
    const bx = ca * d;
    const bz = sa * d;
    const tx = bx + ca * lean * h;
    const tz = bz + sa * lean * h;
    const mx = bx + (tx - bx) * 0.42 + ca * 0.04;
    const mz = bz + (tz - bz) * 0.42 + sa * 0.04;
    const v = [
      [bx - sx * w, 0, bz - sz * w],
      [bx + sx * w, 0, bz + sz * w],
      [mx - sx * w * 0.6, h * 0.5, mz - sz * w * 0.6],
      [mx + sx * w * 0.6, h * 0.5, mz + sz * w * 0.6],
      [tx, h, tz],
    ];
    const c = [cb, cb, cm, cm, ct];
    for (const [p, q, s] of [[0, 1, 2], [1, 3, 2], [2, 3, 4]]) {
      pos.push(v[p], v[q], v[s]);
      col.push(c[p], c[q], c[s]);
    }
  }
  return triGeo(pos, col, pos.map(() => UP));
}

/** A clump of flowers, ~0.8 unit tall: heads (white, tinted per instance) and greens (stems, leaves, centres). */
function clumpGeometry(seed, { stem = '#4b8a34', leaf = '#5f9e3f', centre = '#f4c234' } = {}) {
  const r = rng(seed);
  const hp = [];
  const hc = [];
  const gp = [];
  const gc = [];
  const cs = lin(stem);
  const cl = lin(leaf);
  const cc = lin(centre);
  const n = 7 + ((r() * 4) | 0);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const d = i === 0 ? 0 : 0.1 + r() * 0.32;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const h = 0.32 + r() * 0.36;
    const rad = 0.14 + r() * 0.07;
    const tilt = (r() - 0.5) * 0.7;
    const ta = r() * TAU;
    // stem: a thin triangle, leaning a little
    const lx = x + Math.cos(ta) * tilt * 0.12;
    const lz = z + Math.sin(ta) * tilt * 0.12;
    gp.push([x - 0.018, 0, z], [x + 0.018, 0, z], [lx, h, lz]);
    gc.push(cs, cs, cs);
    // two leaves at the foot
    for (let k = 0; k < 2; k++) {
      const la = a + k * Math.PI + r() * 0.8;
      const ll = 0.14 + r() * 0.1;
      gp.push([x, 0, z], [x + Math.cos(la + 0.4) * 0.05, 0.06, z + Math.sin(la + 0.4) * 0.05], [x + Math.cos(la) * ll, 0.16 + r() * 0.08, z + Math.sin(la) * ll]);
      gc.push(cs, cl, cl);
    }
    // head: a five-point star, slightly cupped and tilted
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(ta), 0, Math.sin(ta)), tilt);
    const at = (px, py, pz) => new THREE.Vector3(px, py, pz).applyQuaternion(q).add(new THREE.Vector3(lx, h, lz)).toArray();
    const rim = [];
    const spin = r() * TAU;
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 ? rad * 0.42 : rad;
      const aa = spin + (k / 10) * TAU;
      rim.push(at(Math.cos(aa) * rr, k % 2 ? 0.0 : rad * 0.28, Math.sin(aa) * rr));
    }
    const mid = at(0, -0.01, 0);
    const pale = [0.82, 0.82, 0.82];
    const white = [1, 1, 1];
    for (let k = 0; k < 10; k++) {
      hp.push(mid, rim[k], rim[(k + 1) % 10]);
      hc.push(pale, k % 2 ? pale : white, (k + 1) % 2 ? pale : white);
    }
    // centre: a small raised pentagon
    const cr = rad * 0.3;
    const top = at(0, 0.03, 0);
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * TAU;
      const a1 = ((k + 1) / 5) * TAU;
      gp.push(top, at(Math.cos(a0) * cr, 0.02, Math.sin(a0) * cr), at(Math.cos(a1) * cr, 0.02, Math.sin(a1) * cr));
      gc.push(cc, cc, cc);
    }
  }
  return {
    heads: triGeo(hp, hc, hp.map(() => UP)),
    greens: triGeo(gp, gc, gp.map(() => UP)),
  };
}

/** A faceted bush: a few low-poly spheres, darker underneath. ~1.1 unit tall. */
function bushGeometry(seed) {
  const r = rng(seed);
  const parts = [];
  const n = 3 + ((r() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const rad = i === 0 ? 0.55 : 0.32 + r() * 0.22;
    const a = r() * TAU;
    const d = i === 0 ? 0 : 0.3 + r() * 0.25;
    const g = new THREE.IcosahedronGeometry(rad, 1);
    g.translate(Math.cos(a) * d, rad * 0.85 + (i === 0 ? 0.05 : r() * 0.2), Math.sin(a) * d);
    parts.push(g);
  }
  const merged = mergeGeometries(parts.map((g) => (g.deleteAttribute('uv'), g.index ? g.toNonIndexed() : g)));
  merged.computeVertexNormals();
  const p = merged.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const v = (0.62 + 0.42 * Math.min(1, y / 1.1)) * (0.93 + r() * 0.14);
    for (let k = 0; k < 3; k++) col.set([v, v, v], (i + k) * 3);
  }
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return merged;
}

// ------------------------------------------------------------------ the builder
/**
 * Collects ground cover, then builds it as a handful of instanced meshes.
 *   const flora = new Flora({ grass: { base, tip, dry } });
 *   flora.tuft(x, y, z, scale); flora.flowers(x, y, z, '#f2a1c0'); flora.bed(cx, cz, {...});
 *   flora.build(scene);
 */
export class Flora {
  constructor({ grass = {}, greens = {}, seed = 7 } = {}) {
    this.grass = { base: '#3d7a2c', tip: '#a6cf5e', dry: '#d8c77e', ...grass };
    this.greens = greens;
    this.r = rng(seed);
    this.tufts = [];
    this.clumps = [];
    this.bushes = [];
    this.bedParts = [];
  }

  /** A grass tuft; `dry` 0..1 bleaches it towards straw. */
  tuft(x, y, z, scale = 1, dry = 0) {
    this.tufts.push({ x, y, z, s: scale * (0.8 + this.r() * 0.45), rot: this.r() * TAU, dry });
  }

  /** A clump of flowers of one colour. */
  flowers(x, y, z, color, scale = 1) {
    this.clumps.push({ x, y, z, s: scale * (0.85 + this.r() * 0.3), rot: this.r() * TAU, color });
  }

  /** A faceted bush. */
  bush(x, y, z, scale = 1, color = '#4e8a39') {
    this.bushes.push({ x, y, z, s: scale * (0.85 + this.r() * 0.3), rot: this.r() * TAU, color });
  }

  /** A natural patch: tufts thinning out towards the edge, with a few flower clumps. */
  patch(x, y, z, radius, { tufts = 8, flowers = 0, colors = [], scale = 1, dry = 0, height = null, keep = null } = {}) {
    const r = this.r;
    const at = (px, pz) => (height ? height(px, pz) : y);
    for (let i = 0; i < tufts; i++) {
      const a = r() * TAU;
      const d = Math.sqrt(r()) * radius;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (keep && !keep(px, pz)) continue;
      this.tuft(px, at(px, pz), pz, scale * (1.15 - (0.45 * d) / radius), dry * r());
    }
    for (let i = 0; i < flowers; i++) {
      const a = r() * TAU;
      const d = Math.sqrt(r()) * radius * 0.8;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (keep && !keep(px, pz)) continue;
      this.flowers(px, at(px, pz), pz, colors[(r() * colors.length) | 0], scale);
    }
  }

  /**
   * A planted bed: mulch with a stone edge, filled with rings of flowers
   * (outer ring first). rot turns the ellipse.
   */
  bed(cx, cz, { rx, rz = rx, rot = 0, rings, edge = '#e2d6c0', soil = '#5e4130', scale = 1.5, centre = null, hole = null, mulch = true, rows = 2 }) {
    const seg = 32;
    const ce = Math.cos(rot);
    const se = Math.sin(rot);
    const P = (u, v, y) => [cx + u * ce - v * se, y, cz + u * se + v * ce];
    const pos = [];
    const col = [];
    const cs = lin(soil);
    const cE = lin(edge);
    const cE2 = lerp3(cE, [0, 0, 0], 0.18);
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * TAU;
      const a1 = ((k + 1) / seg) * TAU;
      const e = (a, f) => [Math.cos(a) * rx * f, Math.sin(a) * rz * f];
      const [u0, v0] = e(a0, 1);
      const [u1, v1] = e(a1, 1);
      const [o0, w0] = e(a0, 1 + 0.32 / Math.min(rx, rz));
      const [o1, w1] = e(a1, 1 + 0.32 / Math.min(rx, rz));
      // mulch (a ring when there's a hole, e.g. round a fountain)
      if (mulch && hole) {
        const [i0, j0] = e(a0, hole);
        const [i1, j1] = e(a1, hole);
        pos.push(P(i0, j0, 0.06), P(u1, v1, 0.06), P(u0, v0, 0.06), P(i0, j0, 0.06), P(i1, j1, 0.06), P(u1, v1, 0.06));
        col.push(cs, cs, cs, cs, cs, cs);
      } else if (mulch) {
        pos.push(P(0, 0, 0.07), P(u1, v1, 0.06), P(u0, v0, 0.06));
        col.push(cs, cs, cs);
      }
      // edge: inner wall, top, outer wall
      pos.push(P(u0, v0, 0.06), P(u1, v1, 0.06), P(u1, v1, 0.2), P(u0, v0, 0.06), P(u1, v1, 0.2), P(u0, v0, 0.2));
      col.push(cE2, cE2, cE2, cE2, cE2, cE2);
      pos.push(P(u0, v0, 0.2), P(u1, v1, 0.2), P(o1, w1, 0.2), P(u0, v0, 0.2), P(o1, w1, 0.2), P(o0, w0, 0.2));
      col.push(cE, cE, cE, cE, cE, cE);
      pos.push(P(o0, w0, 0.2), P(o1, w1, 0.2), P(o1, w1, 0), P(o0, w0, 0.2), P(o1, w1, 0), P(o0, w0, 0));
      col.push(cE2, cE2, cE2, cE2, cE2, cE2);
    }
    this.bedParts.push(triGeo(pos, col));
    // flowers in rings
    const bands = rings.flatMap((c) => Array(rows).fill(c));
    const n = bands.length;
    const spacing = 0.62 * scale;
    const inner = hole != null ? hole : centre ? 0.4 : 0.1;
    for (let i = 0; i < n; i++) {
      const f = 1 - ((i + 0.5) / n) * (1 - inner);
      const a = rx * f - 0.25;
      const b = rz * f - 0.25;
      if (a < 0.3 || b < 0.3) break;
      const per = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
      const count = Math.max(3, Math.round(per / spacing));
      for (let k = 0; k < count; k++) {
        const t = (k / count) * TAU + i * 0.37;
        const [x, , z] = P(Math.cos(t) * a, Math.sin(t) * b, 0);
        this.flowers(x, 0.06, z, bands[i], scale);
      }
    }
    if (centre) this.bush(cx, 0.06, cz, Math.min(rx, rz) * 0.55, centre);
  }

  build(parent) {
    const out = new THREE.Group();
    out.name = 'flora';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const c = new THREE.Color();
    const Y = new THREE.Vector3(0, 1, 0);
    const place = (mesh, list, colorOf) => {
      list.forEach((it, i) => {
        q.setFromAxisAngle(Y, it.rot);
        m.compose(v.set(it.x, it.y, it.z), q, sc.setScalar(it.s));
        mesh.setMatrixAt(i, m);
        if (colorOf) mesh.setColorAt(i, colorOf(it, c));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    const split = (list, k) => Array.from({ length: k }, (_, j) => list.filter((_, i) => i % k === j));

    // grass tufts: two variants
    const dry = new THREE.Color(this.grass.dry);
    const tuftMat = sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), 0.16, 'flora-tuft');
    split(this.tufts, 2).forEach((list, j) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(tuftGeometry(11 + j * 7, this.grass.base, this.grass.tip, 8 + j * 2), tuftMat, list.length);
      place(mesh, list, (it, col) => col.setRGB(1, 1, 1).lerp(dry, it.dry).multiplyScalar(0.9 + ((it.rot * 7.3) % 1) * 0.2));
      mesh.receiveShadow = true;
      out.add(mesh);
    });

    // flowers: three clump variants, heads tinted per clump
    const headMat = sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), 0.1, 'flora-flower');
    const greenMat = sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 0.1, 'flora-flower');
    split(this.clumps, 3).forEach((list, j) => {
      if (!list.length) return;
      const g = clumpGeometry(101 + j * 13, this.greens);
      const heads = new THREE.InstancedMesh(g.heads, headMat, list.length);
      place(heads, list, (it, col) => col.set(it.color).multiplyScalar(0.94 + ((it.rot * 5.1) % 1) * 0.12));
      const greens = new THREE.InstancedMesh(g.greens, greenMat, list.length);
      place(greens, list, null);
      heads.receiveShadow = greens.receiveShadow = true;
      out.add(heads, greens);
    });

    // bushes: two variants
    const bushMat = sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }), 0.025, 'flora-bush');
    split(this.bushes, 2).forEach((list, j) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(bushGeometry(301 + j * 17), bushMat, list.length);
      place(mesh, list, (it, col) => col.set(it.color));
      mesh.castShadow = mesh.receiveShadow = true;
      out.add(mesh);
    });

    if (this.bedParts.length) {
      const beds = new THREE.Mesh(mergeGeometries(this.bedParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: THREE.DoubleSide }));
      beds.receiveShadow = true;
      out.add(beds);
    }
    parent.add(out);
    this.count = { tufts: this.tufts.length, clumps: this.clumps.length, bushes: this.bushes.length, beds: this.bedParts.length };
    return out;
  }
}

/**
 * A grass verge along both sides of the circuit, just outside the kerbs: tufts
 * in loose drifts with the odd clump of flowers, so the close follow-cams see
 * living ground beside the track. Skips the pit lane, the area off the lawn and
 * anything `taken` (grandstands, beds, trees).
 */
export function verge(b, flora, { colors = [], taken = null, density = 0.55, flowerEvery = 6, seed = 5 } = {}) {
  const r = rng(seed);
  const pts = b.trackPts;
  const n = pts.length;
  const lb = b.lawnBounds;
  const grid = b.nodes[0].pos;
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const tx = q.x - p.x;
    const tz = q.z - p.z;
    const tl = Math.hypot(tx, tz) || 1;
    for (const sgn of [-1, 1]) {
      if (r() > density) continue;
      const d = 5.6 + r() * r() * 4;
      const x = p.x + (-tz / tl) * sgn * d + (r() - 0.5) * 1.2;
      const z = p.z + (tx / tl) * sgn * d + (r() - 0.5) * 1.2;
      if (x < lb.x0 + 1.5 || x > lb.x1 - 1.5 || z < lb.z0 + 1.5 || z > lb.z1 - 1.5) continue;
      const clear = b._clearance(x, z);
      const big = clear > 6.6;
      const rad = big ? 1.4 : 0.8;
      if (clear < 5 + rad || b._nearPit({ x, z }, 3.5)) continue; // the lab keeps 4.4 m + a margin clear
      if (Math.hypot(x - grid.x, z - grid.z) < 14 && clear < 7) continue; // keep the grid shot clear
      if (taken && !taken.free(x, z, 0.8)) continue;
      flora.patch(x, 0, z, rad, { tufts: big ? 4 : 2, scale: big ? 1.05 : 0.85, dry: 0.12, keep: (px, pz) => b._clearance(px, pz) > 5.6 });
      if (colors.length && big && ++k % flowerEvery === 0) flora.flowers(x, 0, z, colors[(r() * colors.length) | 0], 1.05);
    }
  }
}
