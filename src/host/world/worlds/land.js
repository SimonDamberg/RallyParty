// Sculpted terrain for the new worlds: a height function (supplied by the
// world), turned into one mesh whose grid is fine near the circuit and coarse
// at the horizon, coloured per vertex (grass, rock, snow, sand…) and broken up
// by a tiling detail texture.
import * as THREE from 'three';
import { fbm } from '../scenery/terrain.js';
import { canvasTex, tileFbm, paintPixels } from '../scenery/canvas.js';

export { fbm };

export const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ridged noise for mountain crests (0..1). */
export function ridged(x, z, oct = 5) {
  let v = 0;
  let a = 0.5;
  let f = 1;
  let w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(fbm(x * f, z * f, 1) * 2 - 1);
    n *= n * w;
    w = Math.min(1, n * 2);
    v += n * a;
    a *= 0.5;
    f *= 2.1;
  }
  return v;
}

/**
 * Distance outside the circuit's ground rectangle (0 inside). Worlds keep the
 * terrain flat there and blend it up or down beyond.
 */
export function outsideCircuit(x, z, rect = { x0: -70, x1: 68, z0: -54, z1: 50 }, round = 18) {
  const dx = Math.max(rect.x0 + round - x, 0, x - (rect.x1 - round));
  const dz = Math.max(rect.z0 + round - z, 0, z - (rect.z1 - round));
  return Math.max(0, Math.hypot(dx, dz) - round);
}

/** Greyscale tiling detail (≈1.0 average) that breaks up flat vertex colours. */
export function detailTexture() {
  return canvasTex('land-detail', 256, 256, (g, w, h) => {
    const n = tileFbm(71, 8, 5);
    const n2 = tileFbm(13, 32, 3);
    paintPixels(g, w, h, (u, v) => {
      const d = 0.8 + n(u, v) * 0.28 + n2(u, v) * 0.12;
      const c = Math.round(Math.min(1, d) * 255);
      return [c, c, c];
    });
  }, { color: false });
}

export class Land {
  /**
   * @param {(x:number, z:number) => number} height
   * @param {(x, z, h, slope, n) => THREE.Color} colorAt colour for a vertex (slope 0 = flat, 1 = vertical)
   */
  constructor(height, colorAt, { extent = 1500, segments = 300, power = 1.8 } = {}) {
    this.height = height;
    this.colorAt = colorAt;
    this.extent = extent;
    this.segments = segments;
    this.power = power;
  }

  slope(x, z, e = 1.5) {
    const dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e);
    const dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    return 1 - 1 / Math.sqrt(1 + dx * dx + dz * dz);
  }

  mesh() {
    const S = this.segments;
    const map = (u) => Math.sign(u) * Math.pow(Math.abs(u), this.power) * this.extent;
    const pos = new Float32Array((S + 1) * (S + 1) * 3);
    const col = new Float32Array((S + 1) * (S + 1) * 3);
    const uv = new Float32Array((S + 1) * (S + 1) * 2);
    let k = 0;
    for (let j = 0; j <= S; j++) {
      const z = map((j / S) * 2 - 1);
      for (let i = 0; i <= S; i++) {
        const x = map((i / S) * 2 - 1);
        const h = this.height(x, z);
        pos[k * 3] = x;
        pos[k * 3 + 1] = h;
        pos[k * 3 + 2] = z;
        const c = this.colorAt(x, z, h, this.slope(x, z, Math.max(1.5, Math.abs(x) * 0.004 + Math.abs(z) * 0.004)), fbm(x * 0.03 + 7, z * 0.03 - 3, 3));
        col[k * 3] = c.r;
        col[k * 3 + 1] = c.g;
        col[k * 3 + 2] = c.b;
        uv[k * 2] = x / 9;
        uv[k * 2 + 1] = z / 9;
        k++;
      }
    }
    const idx = [];
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const a = j * (S + 1) + i;
        const b = a + 1;
        const c = a + S + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: 0.96 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'land';
    return mesh;
  }
}

/** Linear-space colour from a hex string (THREE.Color handles the sRGB conversion). */
export const C = (hex) => new THREE.Color(hex);
export const mix = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
