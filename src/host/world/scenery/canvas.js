// Small helpers for procedural canvas textures.
import * as THREE from 'three';

const cache = new Map();

/**
 * Draw a texture once and cache it by key.
 * opts.repeat: wrap in both directions; opts.color: sRGB colour data (false for data maps like normals/masks).
 */
export function canvasTex(key, w, h, draw, { repeat = true, color = true } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

export function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise in [0, 1] with `period` lattice cells per tile. */
export function tileNoise(seed, period) {
  const r = rng(seed);
  const v = new Float32Array(period * period).map(() => r());
  const at = (x, y) => v[(((y % period) + period) % period) * period + (((x % period) + period) % period)];
  const sm = (t) => t * t * (3 - 2 * t);
  return (u, w) => {
    const x = u * period;
    const y = w * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = sm(x - x0);
    const fy = sm(y - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/** Tileable fractal noise in roughly [0, 1]. */
export function tileFbm(seed, base = 4, octaves = 4) {
  const layers = [];
  for (let o = 0; o < octaves; o++) layers.push(tileNoise(seed + o * 101, base << o));
  return (u, v) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (const n of layers) {
      sum += n(u, v) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

/** Fill a canvas pixel by pixel: fn(u, v) → [r, g, b, a?] with 0..255 channels. */
export function paintPixels(g, w, h, fn) {
  const img = g.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = fn(x / w, y / h, x, y);
      const k = (y * w + x) * 4;
      d[k] = c[0];
      d[k + 1] = c[1];
      d[k + 2] = c[2];
      d[k + 3] = c.length > 3 ? c[3] : 255;
    }
  }
  g.putImageData(img, 0, 0);
}

/** Speckle a canvas with tiny semi-transparent dots for surface grain. */
export function grain(g, w, h, seed, count, alpha = 0.05, dark = true) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = alpha * (0.4 + r());
    g.fillStyle = dark ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    const s = 1 + r() * 2;
    g.fillRect(r() * w, r() * h, s, s);
  }
}
