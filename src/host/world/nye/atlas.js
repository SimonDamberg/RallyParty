// One big texture for everything drawn flat in the town: windows, shop fronts, signs, clock
// faces, the icons on the spaces. Pictures are drawn onto a canvas and packed in rows; each
// is known by its rectangle in texture space. The first texel is white, so plain coloured
// surfaces can share the same material (and draw call).
import * as THREE from 'three';

export class Atlas {
  constructor(size = 2048, height = size) {
    this.w = size;
    this.h = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = size;
    this.canvas.height = height;
    this.g = this.canvas.getContext('2d');
    this.g.fillStyle = '#fff';
    this.g.fillRect(0, 0, size, 24);
    this.x = 0;
    this.y = 28;
    this.row = 0;
    this.map = new Map();
    this.white = [8 / size, 1 - 10 / height];
  }
  /** Draw a picture of w × h pixels (once per key) and return its rectangle { u0, v0, u1, v1 }. */
  add(key, w, h, draw) {
    const had = this.map.get(key);
    if (had) return had;
    const pad = 6;
    if (this.x + w + pad * 2 > this.w) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + h + pad * 2 > this.h) {
      // no room left: a blank sign is better than no game
      console.warn(`atlas full at ${key}`);
      const [u, v] = this.white;
      return { u0: u, v0: v, u1: u, v1: v, aspect: w / h };
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const x = this.x + pad;
    const y = this.y + pad;
    // a border of the picture's own edge, so mipmaps don't bleed its neighbours in
    this.g.drawImage(c, 0, 0, w, h, x - pad, y - pad, w + pad * 2, h + pad * 2);
    this.g.clearRect(x, y, w, h);
    this.g.drawImage(c, x, y);
    this.x += w + pad * 2;
    this.row = Math.max(this.row, h + pad * 2);
    const r = { u0: x / this.w, v0: 1 - (y + h) / this.h, u1: (x + w) / this.w, v1: 1 - y / this.h, aspect: w / h };
    this.map.set(key, r);
    return r;
  }
  /** What is on the sheet now is there to stay; rewind() wipes off whatever is added after this. */
  mark() {
    this.kept = { x: this.x, y: this.y, row: this.row, keys: new Set(this.map.keys()) };
  }
  rewind() {
    const { kept } = this;
    if (!kept || this.map.size === kept.keys.size) return;
    for (const key of [...this.map.keys()]) if (!kept.keys.has(key)) this.map.delete(key);
    this.g.clearRect(kept.x, kept.y, this.w, kept.row);
    this.g.clearRect(0, kept.y + kept.row, this.w, this.h);
    this.x = kept.x;
    this.y = kept.y;
    this.row = kept.row;
  }
  get(key) {
    const r = this.map.get(key);
    if (!r) throw new Error(`no picture ${key}`);
    return r;
  }
  texture() {
    if (this.tex) return this.tex;
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return (this.tex = t);
  }
}
