// Model kits: one GLB per world (built by tools/models/build-kits.mjs) holding
// every CC0 prop that world uses, one top-level node per model. Props are
// placed with a Scatter, which draws each model with instancing, split into
// spatial chunks so off-screen chunks are culled.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { sceneryTime } from '../scenery/textures.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const kits = new Map();

export function loadKit(name) {
  if (!kits.has(name)) {
    kits.set(
      name,
      loader.loadAsync(`${import.meta.env.BASE_URL}models/kits/${name}.glb`).then((gltf) => new Kit(gltf.scene)),
    );
  }
  return kits.get(name);
}

/** Leaves and grass sway in the wind (vertex shader patch; amplitude grows with height). */
export function addWind(material, strength = 1) {
  if (material.userData.wind) return material;
  material.userData.wind = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sceneryTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 o = vec3(0.0);
          #ifdef USE_INSTANCING
            o = instanceMatrix[3].xyz;
          #endif
          float ph = o.x * 0.21 + o.z * 0.13;
          float h = max(transformed.y, 0.0);
          float k = ${(0.012 * strength).toFixed(4)} * h;
          transformed.x += (sin(uTime * 1.4 + ph) + 0.4 * sin(uTime * 3.1 + ph * 2.3 + transformed.y)) * k;
          transformed.z += (cos(uTime * 1.1 + ph) + 0.4 * sin(uTime * 2.7 + ph * 1.7 + transformed.x)) * k * 0.8;
        }`,
      );
  };
  material.customProgramCacheKey = () => 'wind' + strength;
  return material;
}

/** Replace quantised / interleaved attributes with plain Float32 ones. */
function toFloat(geo) {
  for (const [name, a] of Object.entries(geo.attributes)) {
    if (!a.isInterleavedBufferAttribute && a.array instanceof Float32Array && !a.normalized) continue;
    const k = a.itemSize;
    const out = new Float32Array(a.count * k);
    const get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) out[i * k + c] = get[c].call(a, i);
    geo.setAttribute(name, new THREE.BufferAttribute(out, k));
  }
  return geo;
}

/** One draw call per material: merge a model's parts that share one (in place). */
function mergeByMaterial(parts) {
  const byMat = new Map();
  for (const p of parts) (byMat.get(p.material) || byMat.set(p.material, []).get(p.material)).push(p.geometry);
  parts.length = 0;
  for (const [material, geos] of byMat) {
    const sig = (g) => Object.keys(g.attributes).sort().map((k) => k + g.attributes[k].itemSize).join() + (g.index ? 'i' : '');
    const merged = geos.length > 1 && geos.every((g) => sig(g) === sig(geos[0])) ? mergeGeometries(geos) : null;
    if (merged) parts.push({ geometry: merged, material });
    else for (const geometry of geos) parts.push({ geometry, material });
  }
}

/**
 * Shared stand-ins for trees far away: a faceted crown on a stub of trunk in
 * a unit box (base at y = 0), white crown and dark trunk in vertex colours so
 * one instanced mesh can draw every species, tinted per instance.
 */
let BLOBS = null;
function blobShapes() {
  if (BLOBS) return BLOBS;
  const paint = (g, c) => {
    g = g.index ? g.toNonIndexed() : g;
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set(c, i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const trunk = () => paint(new THREE.CylinderGeometry(0.03, 0.045, 0.45, 5, 1, true).translate(0, 0.22, 0), [0.32, 0.24, 0.17]);
  const round = mergeGeometries([paint(new THREE.IcosahedronGeometry(1, 1).scale(0.44, 0.34, 0.44).translate(0, 0.64, 0), [1, 1, 1]), trunk()]);
  const cone = mergeGeometries([paint(new THREE.ConeGeometry(0.42, 0.82, 7, 1).translate(0, 0.56, 0), [1, 1, 1]), trunk()]);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  BLOBS = { round, cone, material };
  return BLOBS;
}

function retintTexture(tex, hex) {
  const img = tex.image;
  const cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = img.height;
  const g = cv.getContext('2d');
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, cv.width, cv.height);
  const d = data.data;
  const lum = (i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  let sum = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    sum += lum(i);
    n++;
  }
  const mean = n ? sum / n : 128;
  const out = new THREE.Color(hex).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
  for (let i = 0; i < d.length; i += 4) {
    const k = lum(i) / mean;
    d[i] = Math.min(255, out.r * 255 * k);
    d[i + 1] = Math.min(255, out.g * 255 * k);
    d[i + 2] = Math.min(255, out.b * 255 * k);
  }
  g.putImageData(data, 0, 0);
  const t2 = tex.clone();
  t2.source = new THREE.TextureSource(cv);
  t2.needsUpdate = true;
  return t2;
}

export class Kit {
  constructor(root) {
    this.protos = new Map();
    root.updateMatrixWorld(true);
    for (const node of root.children) {
      const inv = node.matrixWorld.clone().invert();
      const parts = [];
      node.traverse((o) => {
        if (!o.isMesh) return;
        // the kit's vertices are quantised (normalised integers): go to floats
        // before baking the node transforms in, or they'd be clamped to ±1
        const geo = toFloat(o.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        parts.push({ geometry: geo, material: this.tune(o.material) });
      });
      mergeByMaterial(parts);
      const box = new THREE.Box3();
      for (const p of parts) {
        p.geometry.computeBoundingBox();
        box.union(p.geometry.boundingBox);
      }
      this.protos.set(node.name, { name: node.name, parts, box, size: box.getSize(new THREE.Vector3()) });
    }
  }

  tune(m) {
    if (m.userData.tuned) return m;
    m.userData.tuned = true;
    if (m.alphaTest > 0 || /leaf|leaves|grass|flower|fern|plant/i.test(m.name)) {
      m.side = THREE.DoubleSide;
      m.alphaTest = Math.max(m.alphaTest, 0.35);
      m.transparent = false;
      addWind(m, /grass|flower|fern|plant/i.test(m.name) ? 0.6 : 1);
    }
    if (m.map && !/leaf|leaves|bark|rock|grass|flower/i.test(m.name)) {
      // Kenney colour-atlas models: a little gloss looks good on boats and cars.
      m.roughness = 0.62;
      m.metalness = 0.05;
    }
    return m;
  }

  has(name) {
    return this.protos.has(name);
  }

  /**
   * Recolour textured materials by name, keeping their light and shade: each
   * texel becomes the target colour times its brightness relative to the
   * texture's average (e.g. autumn-red leaves into umbrella-pine green).
   */
  retint(colors) {
    for (const p of this.protos.values())
      for (const part of p.parts) {
        const m = part.material;
        const hex = colors[m.name];
        if (!hex || !m.map?.image || m.userData.retinted) continue;
        m.userData.retinted = true;
        m.map = retintTexture(m.map, hex);
        m.needsUpdate = true;
      }
  }

  /** Repaint flat-coloured materials by name, e.g. { leafsGreen: '#4f9a3c' }. */
  recolor(colors) {
    for (const p of this.protos.values())
      for (const part of p.parts) {
        const c = colors[part.material.name];
        if (c) part.material.color.set(c);
      }
  }

  get(name) {
    const p = this.protos.get(name);
    if (!p) throw new Error(`kit has no model "${name}"`);
    return p;
  }

  /** Size of a model in its own units (THREE.Vector3). */
  size(name) {
    return this.get(name).size;
  }

  /** A plain (non-instanced) copy, for props that move: boats, trains, cars. */
  clone(name, { scale = 1, shadows = true } = {}) {
    const g = new THREE.Group();
    for (const p of this.get(name).parts) {
      const m = new THREE.Mesh(p.geometry, p.material);
      m.castShadow = shadows;
      m.receiveShadow = true;
      g.add(m);
    }
    g.scale.setScalar(scale);
    return g;
  }

  /** Average colour of a material's texture (opaque texels), times its colour. */
  static averageColor(material) {
    const c = material.color ? material.color.clone() : new THREE.Color(1, 1, 1);
    const img = material.map?.image;
    if (!img || typeof document === 'undefined') return c;
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 16;
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data;
      let r = 0;
      let gg = 0;
      let b = 0;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        r += d[i];
        gg += d[i + 1];
        b += d[i + 2];
        n++;
      }
      if (n) c.multiply(new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace));
    } catch {
      /* unreadable image: keep the plain colour */
    }
    return c;
  }

  /**
   * The far stand-in for a tree: which shared shape, the tree's size, and its
   * average leaf colour (cached per model).
   */
  blobInfo(name) {
    const p = this.get(name);
    if (!p.blob) {
      const leaves = p.parts.find((x) => /lea(f|ves)/i.test(x.material.name)) || p.parts.find((x) => x.material.alphaTest > 0) || p.parts[p.parts.length - 1];
      const shape = /pine|spruce|fir|snow/i.test(name) ? 'cone' : 'round';
      const key = '@blob:' + shape;
      if (!this.protos.has(key)) {
        const sh = blobShapes();
        const box = new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
        this.protos.set(key, { name: key, parts: [{ geometry: sh[shape], material: sh.material }], box, size: new THREE.Vector3(1, 1, 1) });
      }
      p.blob = { key, size: p.size, color: Kit.averageColor(leaves.material).multiplyScalar(0.85) };
    }
    return p.blob;
  }
}

/**
 * Collects placements, then builds instanced meshes per model and per chunk.
 * `farFrom`/`farDist`: instances further than farDist from that point use the
 * model's "@far" version when the kit has one.
 */
export class Scatter {
  constructor(kit, { chunk = 80, farFrom = new THREE.Vector3(0, 0, -5), farDist = 120, blobDist = Infinity, blobs = false } = {}) {
    this.kit = kit;
    this.chunk = chunk;
    this.farFrom = farFrom;
    this.farDist = farDist;
    this.blobDist = blobDist;
    this.blobs = blobs;
    this.items = [];
  }

  add(name, x, y, z, { rot = 0, scale = 1, sx = scale, sy = scale, sz = scale, tilt = 0, color = null, shadows = true } = {}) {
    this.items.push({ name, x, y, z, rot, sx, sy, sz, tilt, color, shadows });
  }

  get count() {
    return this.items.length;
  }

  /**
   * Draw everything: models near farFrom in full, then their "@far" versions,
   * then (with blobs) the generated "@blob" stand-ins beyond blobDist. Far
   * tiers use bigger chunks (fewer draw calls) and cast no shadows.
   * `material(m, name)` may swap a part's material (e.g. bobbing boats).
   */
  build(parent, { material = (m) => m } = {}) {
    const groups = new Map();
    for (const it of this.items) {
      let name = it.name;
      const d = Math.hypot(it.x - this.farFrom.x, it.z - this.farFrom.z);
      let tier = 0;
      let item = it;
      if (this.blobs && d > this.blobDist && this.kit.has(name + '@far')) {
        const bl = this.kit.blobInfo(name);
        name = bl.key;
        const col = new THREE.Color(it.color || '#ffffff').multiply(bl.color);
        item = { ...it, sx: it.sx * bl.size.x, sy: it.sy * bl.size.y, sz: it.sz * bl.size.z, tilt: 0, color: col };
        tier = 2;
      } else if (d > this.farDist) {
        tier = 1;
        if (this.kit.has(name + '@far')) name += '@far';
      }
      const chunk = this.chunk * [1, 2, 4][tier];
      const shadows = it.shadows && tier === 0;
      const key = `${name}|${Math.floor(it.x / chunk)}|${Math.floor(it.z / chunk)}|${shadows ? 1 : 0}`;
      if (!groups.has(key)) groups.set(key, { name, list: [], shadows });
      groups.get(key).list.push(item);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    const meshes = [];
    for (const { name, list, shadows } of groups.values()) {
      for (const part of this.kit.get(name).parts) {
        const im = new THREE.InstancedMesh(part.geometry, material(part.material, name), list.length);
        const tinted = list.some((it) => it.color);
        list.forEach((it, i) => {
          e.set(it.tilt ? Math.sin(it.rot * 7.1) * it.tilt : 0, it.rot, it.tilt ? Math.cos(it.rot * 5.3) * it.tilt : 0);
          m.compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromEuler(e), new THREE.Vector3(it.sx, it.sy, it.sz));
          im.setMatrixAt(i, m);
          if (tinted) im.setColorAt(i, col.set(it.color || 0xffffff));
        });
        im.castShadow = shadows;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = name;
        parent.add(im);
        meshes.push(im);
      }
    }
    return meshes;
  }
}
