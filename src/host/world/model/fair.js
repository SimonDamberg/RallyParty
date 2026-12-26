// A Swedish summer on the model maker's table: birches, a maypole, hay, long tables, lemonade.
import { BRASS, CARD, CRAFT } from './craft.js';
import { KIND } from '../nye/pen.js';
import { rng } from '../nye/util.js';
import { HomeKit } from './household.js';

const TAU = Math.PI * 2;
const LEAF = ['#6f9f4f', '#83b05a', '#5f9150', '#94bb63'];
const PETALS = ['#f6f0e2', '#e6b04e', '#d8607a', '#7f9fd0', '#c8402f'];

export class FairKit extends HomeKit {
  /** A tuft of felt leaves: some balls run together. */
  leaves(x, y, z, r, { seed = 1, n = 7, colors = LEAF } = {}) {
    const R = rng(seed * 31 + 7);
    const { p } = this;
    for (let k = 0; k < n; k++) {
      const a = (k / (n - 1)) * TAU;
      const d = k === n - 1 ? 0 : r * 0.6;
      const s = r * (k === n - 1 ? 0.86 : 0.5 + R() * 0.22);
      p.at(x + Math.cos(a) * d, y + (R() - 0.35) * r * 0.55, z + Math.sin(a) * d, { ry: R() * 6, sy: 0.86 }, (q) => q.ink(colors[Math.floor(R() * colors.length)], { kind: CRAFT.mache }).ball(s, 11));
    }
  }
  /** A birch: a white trunk with its dark marks, and light green leaves. */
  birch(x, z, s = 1, { y = 0, seed = Math.abs(Math.round(x * 7 + z * 13)) } = {}) {
    const { p } = this;
    const R = rng(seed + 3);
    p.at(x, y, z, { s, ry: R() * 6 }, () => {
      const lean = (R() - 0.5) * 0.24;
      p.at(0, 0, 0, { rz: lean }, () => {
        p.ink('#f1ebdf', { kind: KIND.print }).cyl(0.15, 0.085, 3.2, 9, { cap: false });
        for (let k = 0; k < 11; k++) {
          const yy = 0.15 + k * 0.23 + R() * 0.1;
          const a = R() * TAU;
          p.at(0, yy, 0, a, () => p.ink('#3a3230').box(0.12, 0.035, 0.02, { z: 0.15 - yy * 0.02 }));
        }
        this.leaves(0, 3.3, 0, 1.15, { seed: seed + 1, n: 8 });
        this.leaves(0.28, 2.45, 0.2, 0.62, { seed: seed + 2, n: 5 });
        this.leaves(-0.3, 4.15, -0.1, 0.66, { seed: seed + 3, n: 5 });
      });
      this.dot(1.05, 0.9);
    });
  }
  /** A round bush, with flowers in it if you like. */
  bush(x, z, r = 0.8, { flowers = 0, y = 0, seed = Math.abs(Math.round(x * 5 + z * 3)) } = {}) {
    const R = rng(seed + 11);
    this.p.at(x, y, z, 0, () => {
      this.leaves(0, r * 0.42, 0, r, { seed: seed + 5 });
      for (let k = 0; k < flowers; k++) {
        const a = R() * TAU;
        const h = 0.35 + R() * 0.65;
        this.flower(Math.cos(a) * r * 0.98 * Math.sqrt(1 - h * h * 0.7), r * (0.42 + h * 0.62), Math.sin(a) * r * 0.98 * Math.sqrt(1 - h * h * 0.7), 0.13 + R() * 0.05, PETALS[Math.floor(R() * PETALS.length)]);
      }
      this.dot(r * 1.02, 0.95);
    });
  }
  /** One paper flower lying open to the sky. */
  flower(x, y, z, r = 0.2, color = CARD) {
    const { p } = this;
    p.at(x, y, z, (x * 9 + z * 5) % 6, () => {
      for (let k = 0; k < 5; k++) p.at(0, 0, 0, (k / 5) * TAU, () => p.at(r * 0.62, 0, 0, { sx: 1.1, sy: 0.3, sz: 0.72 }, (q) => q.ink(color, { kind: CRAFT.paper }).ball(r * 0.52, 7)));
      this.orb(0, r * 0.12, 0, r * 0.32, color === '#e6b04e' ? '#8a4a24' : '#e6b04e', { seg: 7 });
    });
  }
  /** A garland of leaves and flowers along points ([x, y, z]). */
  garland(points, r = 0.2, { step = 0.24, seed = 1 } = {}) {
    const { p } = this;
    const R = rng(seed * 17 + 5);
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const at = a.map((v, j) => v + (b[j] - v) * t);
        p.at(at[0], at[1], at[2], { ry: R() * 6, rx: R() * 6 }, (q) => q.ink(LEAF[Math.floor(R() * 4)], { kind: CRAFT.mache }).ball(r * (0.8 + R() * 0.45), 7));
        if (R() < 0.3) this.flower(at[0] + (R() - 0.5) * r, at[1] + r * 0.6, at[2] + r * 0.9, r * 0.75, PETALS[Math.floor(R() * PETALS.length)]);
      }
    }
  }
  /** The maypole: a tall cross in leaves, a ring hanging at either end, a wreath round its foot. */
  maypole(x, z, { h = 9, ry = 0 } = {}) {
    const { p, C } = this;
    p.at(x, 0, z, ry, () => {
      this.turned([[0, 0], [1.3, 0], [1.3, 0.26], [1.16, 0.4], [0, 0.4]], C.stoneLight, { seg: 30, kind: KIND.stone });
      const ring = (r, y, cx = 0, cz = 0, up = false) => Array.from({ length: 13 }, (_, i) => [cx + Math.cos((i / 12) * TAU) * r, up ? y + Math.sin((i / 12) * TAU) * r : y, cz + (up ? 0 : Math.sin((i / 12) * TAU) * r)]);
      this.garland(ring(1.08, 0.44), 0.22, { seed: 3 });
      p.ink(C.woodLight, { kind: KIND.wood }).cyl(0.14, 0.1, h, 10);
      this.garland([[0, 0.5, 0], [0, h - 0.2, 0]], 0.26, { seed: 5, step: 0.2 });
      const arm = h * 0.74;
      this.garland([[-2.2, arm, 0], [2.2, arm, 0]], 0.24, { seed: 6, step: 0.2 });
      for (const s of [-1, 1]) {
        this.rod([s * 2.1, arm, 0], [s * 2.1, arm - 0.5, 0], 0.025, CARD);
        this.garland(ring(0.72, arm - 1.2, s * 2.1, 0, true), 0.17, { seed: 8 + s, step: 0.17 });
      }
      // ribbons from the top, and a pennant
      for (const [s, c] of [[-1, '#2f6f9a'], [1, C.gold]]) {
        p.ink(c, { kind: CRAFT.cloth }).sheet(12, [0, 1], (u, v) => [s * (0.1 + 2 * u) + (v - 0.5) * 0.02, h - 0.3 - u * (h - arm - 0.3) - Math.sin(u * Math.PI) * 0.35, (v - 0.5) * 0.26]);
        p.ink(c, { kind: CRAFT.cloth }).sheet(12, [0, 1], (u, v) => [s * (0.1 + 2 * u) + (v - 0.5) * 0.02, h - 0.3 - u * (h - arm - 0.3) - Math.sin(u * Math.PI) * 0.35, (v - 0.5) * 0.26], { flip: true });
      }
      p.at(0, h, 0, 0, () => p.at(0.05, 0.05, 0, 0, () => this.paperFlag(1.5, 0.8, C.gold, { tail: true })));
      this.dot(1.5, 1);
    });
  }
  /** A round bale of hay lying on its side. */
  bale(x, z, { r = 1.1, w = 1.5, ry = 0, y = 0 } = {}) {
    const { p } = this;
    p.at(x, y + r, z, { ry }, () => p.at(0, 0, 0, { rz: Math.PI / 2 }, () => {
      this.turned([[0, -w / 2], [r * 0.93, -w / 2], [r, -w / 2 + 0.12], [r, w / 2 - 0.12], [r * 0.93, w / 2], [0, w / 2]], '#dcb765', { seg: 26, kind: CRAFT.mache });
      for (const s of [-1, 1]) for (let k = 1; k < 5; k++) this.turned([[r * 0.2 * k, s * (w / 2 + 0.012)], [r * 0.2 * k + 0.05, s * (w / 2 + 0.012)]].sort((a, b) => s * (b[0] - a[0])), '#b98f45', { seg: 22 });
      for (const o of [-0.25, 0.25]) this.turned([[r + 0.012, o * w - 0.03], [r + 0.012, o * w + 0.03]], '#f3ead6', { seg: 26 });
    }));
    this.slab(w, r * 1.5, 1, x, z);
  }
  /** A long table with a cloth, two benches, and lunch on it. len along x. */
  longTable(x, z, ry, { len = 4.4, cloth = CARD, seed = 1, guests = 0 } = {}) {
    const { p, C } = this;
    const R = rng(seed * 7 + 2);
    p.at(x, 0, z, ry, () => {
      this.block(len, 0.1, 1.1, C.woodLight, { y: 0.86, kind: KIND.wood });
      this.block(len + 0.06, 0.05, 0.7, cloth, { y: 0.95, bevel: 0.01, kind: CRAFT.cloth });
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) this.rod([s * (len / 2 - 0.4), 0.9, 0], [s * (len / 2 - 0.4), 0, t * 0.46], 0.055, C.wood, { kind: KIND.wood });
        this.block(len, 0.09, 0.36, C.woodLight, { y: 0.45, z: s * 1, kind: KIND.wood });
        for (const t of [-1, 1]) this.block(0.12, 0.46, 0.3, C.wood, { x: t * (len / 2 - 0.4), z: s * 1, kind: KIND.wood });
        for (let k = 0; k < guests; k++) this.person({ x: ((k + 0.5) / guests - 0.5) * (len - 0.6), y: 0.5, z: s * 0.98, ry: s > 0 ? Math.PI : 0, s: 0.95, hue: Math.floor(R() * 90), k, still: true });
      }
      for (let k = 0; k < len * 1.4; k++) {
        const [px, pz] = [((k + 0.5) / (len * 1.4) - 0.5) * (len - 0.4), (k % 2 ? 1 : -1) * 0.22];
        this.turned([[0, 1], [0.16, 1], [0.19, 1.03], [0.15, 1.025], [0, 1.02]], CARD, { seg: 12, gloss: 0.6, shade: null });
        p.at(px, 1, pz, 0, () => {
          p.ink(CARD, { gloss: 0.6 }).cyl(0.17, 0.19, 0.035, 12);
          this.orb(0, 0.06, 0, 0.07, ['#c8402f', '#e6b04e', '#7fa65a'][k % 3], { seg: 7 });
        });
      }
      p.at(0.1, 1, 0, 0, () => {
        p.ink('#e8b04a', { gloss: 0.8 }).cyl(0.12, 0.14, 0.32, 10);
        p.at(0.75, 0, 0, 0, () => this.turned([[0, 0], [0.4, 0], [0.4, 0.14], [0.36, 0.17], [0, 0.17]], '#f7efe0', { seg: 18 }));
        for (let k = 0; k < 7; k++) this.orb(0.75 + Math.cos(k * 0.9) * 0.27, 0.2, Math.sin(k * 0.9) * 0.27, 0.06, '#c8293c', { seg: 7, gloss: 0.6 });
        this.orb(0.75, 0.2, 0, 0.07, '#c8293c', { seg: 7, gloss: 0.6 });
      });
      this.slab(len, 2.4, 0.6);
    });
  }
  /** A bandstand of planks with a striped roof, and three fiddlers. */
  bandstand(x, z, ry = 0) {
    const { p, C } = this;
    p.at(x, 0, z, ry, () => {
      this.block(5.4, 0.6, 3.4, C.wood, { bevel: 0.05, kind: KIND.wood });
      for (let k = 0; k < 9; k++) this.block(0.56, 0.06, 3.5, C.woodLight, { x: -2.4 + k * 0.6, y: 0.6, kind: KIND.wood });
      p.at(0, 0.62, -0.2, 0, () => this.tent(0, 0, 0, { w: 5, d: 2.8, h: 2.7, colors: ['#2f6f9a', CARD] }));
      [[-1.5, 0.4, '#96142a'], [0, 0.7, '#2f6f86'], [1.5, 0.4, '#4f7a5c']].forEach(([a, b, coat], i) => {
        p.at(a, 0.66, b, 0, () => {
          this.person({ x: 0, y: 0, z: 0, ry: -a * 0.2, s: 1.15, hue: i * 11 + 3, k: i, coat, hat: '#2a2527' });
          p.at(0.24, 1.02, 0.3, { rz: 0.5, ry: 0.4, sz: 0.5 }, (q) => q.ink('#a85a2a', { gloss: 0.6 }).ball(0.17, 8));
          this.rod([0.3, 1.06, 0.36], [0.62, 1.28, 0.42], 0.025, '#5d3322');
          this.rod([-0.05, 1.22, 0.5], [0.6, 0.98, 0.46], 0.014, BRASS);
        });
      });
      this.bunting([-2.6, 3, 1.4], [2.6, 3, 1.4], { n: 10, sag: 0.4, size: 0.36 });
      this.slab(5.4, 3.4, 1);
    });
  }
  /** Lawn from [x0, x1, z0, z1]: green felt, mown in stripes. */
  lawn([x0, x1, z0, z1], { y = 0.01, step = 2.4, colors = ['#86ad5c', '#7da255'] } = {}) {
    const { p } = this;
    const n = Math.max(1, Math.round((x1 - x0) / step));
    for (let k = 0; k < n; k++) {
      const [a, b] = [x0 + ((x1 - x0) * k) / n, x0 + ((x1 - x0) * (k + 1)) / n];
      p.ink(colors[k % 2], { kind: KIND.snow }).quad([a, y, z1], [b, y, z1], [b, y, z0], [a, y, z0]);
    }
  }
}
