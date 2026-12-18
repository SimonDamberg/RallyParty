// Shared helpers for the worlds' props: an occupancy grid so props don't
// overlap, the infield test, bobbing boats and boat wakes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sceneryTime } from '../scenery/textures.js';
import { rng, canvasTex } from '../scenery/canvas.js';
import { pavingTexture } from '../scenery/textures.js';
import { Scatter } from './kit.js';

/** A coarse spatial hash of occupied discs, so props don't overlap. */
export class Taken {
  constructor(cell = 12) {
    this.cell = cell;
    this.map = new Map();
  }

  key(i, j) {
    return i * 100003 + j;
  }

  add(x, z, r) {
    const i = Math.floor(x / this.cell);
    const j = Math.floor(z / this.cell);
    const k = this.key(i, j);
    if (!this.map.has(k)) this.map.set(k, []);
    this.map.get(k).push([x, z, r]);
  }

  free(x, z, r) {
    const i = Math.floor(x / this.cell);
    const j = Math.floor(z / this.cell);
    const span = Math.ceil((r + 14) / this.cell);
    for (let a = i - span; a <= i + span; a++)
      for (let c = j - span; c <= j + span; c++) {
        const list = this.map.get(this.key(a, c));
        if (!list) continue;
        for (const [px, pz, pr] of list) if ((px - x) ** 2 + (pz - z) ** 2 < (pr + r) ** 2) return false;
      }
    return true;
  }
}

export function insideTrack(b, x, z) {
  // inside the racing line's loop, i.e. the infield
  let inside = false;
  const pts = b.trackPts;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const c = pts[j];
    if (a.z > z !== c.z > z && x < ((c.x - a.x) * (z - a.z)) / (c.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export function mergeAll(geos) {
  return mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/** Boats ride the swell: a gentle heave, roll and pitch in the vertex shader. */
export function bobbing(material) {
  const m = material.clone();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = sceneryTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 bo = instanceMatrix[3].xyz;
      #else
        vec3 bo = modelMatrix[3].xyz;
      #endif
      float bph = bo.x * 0.37 + bo.z * 0.23;
      float roll = sin(uTime * 1.1 + bph) * 0.04;
      float pitch = sin(uTime * 0.83 + bph * 1.7) * 0.025;
      transformed.xy = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * transformed.xy;
      transformed.zy = mat2(cos(pitch), sin(pitch), -sin(pitch), cos(pitch)) * transformed.zy;
      transformed.y += sin(uTime * 1.3 + bph) * 0.05;`,
    );
  };
  m.customProgramCacheKey = () => 'bob';
  return m;
}

/** A foamy V of wake behind a boat (texture on a plane, bow at the top). */
export function wakeTexture() {
  return canvasTex('boat-wake', 128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const r = rng(77);
    for (let i = 0; i < 900; i++) {
      const t = r();
      const side = r() < 0.5 ? -1 : 1;
      const y = t * h;
      const spread = (1 - t) * w * 0.46;
      const x = w / 2 + side * spread * (0.75 + r() * 0.25) + (r() - 0.5) * 6;
      g.fillStyle = `rgba(255,255,255,${0.08 + 0.3 * t})`;
      g.beginPath();
      g.arc(x, y, 1.5 + r() * 3 * t, 0, Math.PI * 2);
      g.fill();
    }
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(1, 'rgba(255,255,255,0.55)');
    g.fillStyle = grd;
    g.fillRect(w / 2 - 6, 0, 12, h);
  }, { repeat: false });
}

/**
 * A paved walk round the lawn, with planters (kit bushes, or `planter(x, z, i)`)
 * and lamp posts on its outer edge. Uses world.kit and world.taken.
 */
export function promenade(world, b, { bushes = [], planter = null, paving = '#f4e9d6', lampColor = '#2d3a3a', glow = '#ffd9a0', width = 6 } = {}) {
  const s = b.scene;
  const lb = b.lawnBounds;
  const W = width;
  const rect = (x0, x1, z0, z1, r, hole = false) => {
    const p = hole ? new THREE.Path() : new THREE.Shape();
    // shape space is (x, -z) so that rotateX(-90°) lands it the right way up
    const pts = [];
    const corner = (cx, cz, a0) => {
      for (let k = 0; k <= 8; k++) {
        const a = a0 + (k / 8) * (Math.PI / 2);
        pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
      }
    };
    corner(x1 - r, z1 - r, 0);
    corner(x0 + r, z1 - r, Math.PI / 2);
    corner(x0 + r, z0 + r, Math.PI);
    corner(x1 - r, z0 + r, Math.PI * 1.5);
    if (hole) pts.reverse();
    p.moveTo(pts[0][0], -pts[0][1]);
    for (const [x, z] of pts.slice(1)) p.lineTo(x, -z);
    p.closePath();
    return p;
  };
  const outer = rect(lb.x0 - W, lb.x1 + W, lb.z0 - W, lb.z1 + W, 18 + W);
  outer.holes.push(rect(lb.x0, lb.x1, lb.z0, lb.z1, 18, true));
  const geo = new THREE.ShapeGeometry(outer, 8).rotateX(-Math.PI / 2);
  const uv = geo.attributes.uv;
  const pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 3, pos.getZ(i) / 3);
  const tex = pavingTexture();
  const walk = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, color: paving, roughness: 0.9 }));
  walk.position.y = 0.012;
  walk.receiveShadow = true;
  walk.userData.lab = 'ground';
  s.add(walk);
  // kerb, planters and lamps along the outer edge (not on the quay side)
  const sc = new Scatter(world.kit, { chunk: 80 });
  const lamps = [];
  const per = [];
  const { x0, x1, z0, z1 } = { x0: lb.x0 - W + 0.8, x1: lb.x1 + W - 0.8, z0: lb.z0 - W + 0.8, z1: lb.z1 + W - 0.8 };
  for (let t = 0; t < 1; t += 1 / 160) {
    // walk the outer rounded rectangle by angle (good enough for spacing)
    const a = t * Math.PI * 2;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    const k = 1 / Math.max(Math.abs(cx) / ((x1 - x0) / 2), Math.abs(cz) / ((z1 - z0) / 2));
    per.push([(x0 + x1) / 2 + cx * k, (z0 + z1) / 2 + cz * k]);
  }
  per.forEach(([x, z], i) => {
    if (z < lb.z0 + 4) return; // the quay side has its own palms
    if (!world.taken.free(x, z, 2.2) || b._clearance(x, z) < 5) return;
    if (i % 4 === 0) lamps.push([x, z]);
    else if (planter) planter(x, z, i);
    else sc.add(bushes[i % bushes.length], x, 0, z, { rot: i, scale: 0.9, shadows: false });
  });
  sc.build(s);
  const lampGeo = mergeAll([
    new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6).translate(0, 2.1, 0),
    new THREE.CylinderGeometry(0.22, 0.3, 0.3, 8).translate(0, 0.15, 0),
  ]);
  const globeGeo = new THREE.SphereGeometry(0.3, 10, 8).translate(0, 4.35, 0);
  const lamp = new THREE.InstancedMesh(lampGeo, new THREE.MeshStandardMaterial({ color: lampColor, metalness: 0.5, roughness: 0.4 }), lamps.length);
  const globe = new THREE.InstancedMesh(globeGeo, new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: glow, emissiveIntensity: 0.6, roughness: 0.3 }), lamps.length);
  const m = new THREE.Matrix4();
  lamps.forEach(([x, z], i) => {
    m.makeTranslation(x, 0, z);
    lamp.setMatrixAt(i, m);
    globe.setMatrixAt(i, m);
  });
  lamp.castShadow = true;
  s.add(lamp, globe);
}
