// Things from round the house that stand on the model maker's table, as large as houses next to
// the toy cars: books, controllers, and what else the table-top minigames are played among.
import { CARD, CRAFT } from './craft.js';
import { KIND } from '../nye/pen.js';
import { lettering } from '../nye/pictures.js';
import { rng } from '../nye/util.js';
import { SetKit } from './props.js';

const COVERS = ['#96142a', '#2f5a6e', '#e0a83f', '#4f7a5c', '#7b4a2e', '#35456b', '#c9694a', '#8a9a7a', '#5d3a55', '#d8c49a'];
const TITLES = ['APEX', 'SEN INBROMSNING', 'GRUS', 'FIKA', 'ATT SVÄNGA VÄNSTER', 'KANTSTENAR JAG MÖTT', 'RONDELLER', 'STICKADE DÄCK', 'VARNING FÖR ÄLG', 'REGN, DEL 2'];

export class HomeKit extends SetKit {
  /** A title along the back of a book, read from the top down. */
  spine(title, bg, fg) {
    const w = Math.min(420, 50 + title.length * 22);
    return this.stage.picture(`spine:${title}|${bg}`, w, 40, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, 40);
      lettering(g, title, w / 2, 21, w - 26, 27, fg, { font: 'Saira, sans-serif', weight: 800, track: 1 });
    });
  }
  /**
   * A book lying down: w along x (its back is at -x), d along z, t thick. up: a book standing on its
   * lower edge, back towards +z, t wide and w high.
   */
  book(x, y, z, { ry = 0, w = 6.2, d = 8.6, t = 1.2, color = COVERS[0], title = '', fg = null } = {}) {
    const { p } = this;
    const c = 0.16;
    const ink = fg || (['#e0a83f', '#d8c49a', '#8a9a7a'].includes(color) ? '#4a2a22' : '#f4dca0');
    p.at(x, y, z, ry, () => {
      this.block(w, c, d, color, { bevel: 0.05, kind: CRAFT.cloth });
      this.block(w - 0.34, t - c * 2, d - 0.44, '#f3ead6', { x: 0.1, y: c, bevel: 0, kind: KIND.wood });
      this.block(w, c, d, color, { y: t - c, bevel: 0.05, kind: CRAFT.cloth });
      // the back, a little rounded
      p.at(-w / 2, 0, 0, { rx: 0 }, () => {
        p.ink(color, { kind: CRAFT.cloth }).sheet([0, 1], 6, (u, v) => [-Math.sin(v * Math.PI) * 0.22, v * t, (0.5 - u) * d], { flip: true });
      });
      if (title) {
        const uv = this.spine(title, color, ink);
        const h = Math.min(t * 0.62, (d * 0.86) / uv.aspect);
        p.at(-w / 2 - 0.232, t / 2, 0, { ry: -Math.PI / 2 }, () => p.ink('#ffffff').picture(0, 0, 0, h * uv.aspect, h, uv));
      }
      this.slab(w, d, 0.95);
    });
  }
  /** Books standing in a row, their backs to us, from x0 to x1 at z; some lean, and there are gaps for other things. */
  shelfOfBooks(x0, x1, z, { y = 0, seed = 1, h = [6.4, 9.2], d = 6.2, gaps = [], detail = true } = {}) {
    const { p } = this;
    const R = rng(seed);
    let x = x0;
    let k = Math.floor(R() * 9);
    while (x < x1) {
      const gap = gaps.find(([a, b]) => x + 1 > a && x < b);
      if (gap) {
        x = gap[1];
        continue;
      }
      const t = 1.05 + R() * 1.25;
      const H = h[0] + R() * (h[1] - h[0]);
      const color = COVERS[k % COVERS.length];
      const title = TITLES[k % COVERS.length]; // (a title belongs to its cover: they are few on the printed sheet)
      const ink = ['#e0a83f', '#d8c49a', '#8a9a7a'].includes(color) ? '#4a2a22' : '#f4dca0';
      p.at(x + t / 2, y, z, { rz: R() < 0.12 ? -0.09 : 0 }, () => {
        this.block(t - 0.08, H, d, color, { bevel: 0.14, kind: CRAFT.cloth });
        p.ink('#f3ead6').box(t - 0.36, 0.02, d - 0.4, { y: H - 0.01, z: -0.1 });
        for (const f of [0.1, 0.13, 0.87, 0.9]) p.ink(ink).box(t - 0.1, 0.07, 0.02, { y: H * f, z: d / 2 + 0.005 });
        if (detail) {
          const uv = this.spine(title, color, ink);
          const w = Math.min((t - 0.3) * 0.72, (H * 0.68) / uv.aspect);
          p.at(0, H * 0.5, d / 2 + 0.012, { rz: -Math.PI / 2 }, () => p.ink('#ffffff').picture(0, 0, 0, w * uv.aspect, w, uv));
        }
      });
      this.slab(t, d, 0.95, x + t / 2, z);
      x += t;
      k += 1 + Math.floor(R() * 2);
    }
  }
  /** A green cutting mat with its grid, lying from [x0, z0] to [x1, z1]. */
  cuttingMat([x0, x1, z0, z1], { y = 0, step = 2.4, color = '#2f7568', line = '#8fc7b4' } = {}) {
    const { p } = this;
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    this.block(x1 - x0, 0.16, z1 - z0, color, { x: cx, y: y - 0.1, z: cz, bevel: 0.05, kind: KIND.print });
    const h = y + 0.066;
    const m = step * 0.6;
    const nx = Math.floor((x1 - x0 - m * 2) / step);
    const nz = Math.floor((z1 - z0 - m * 2) / step);
    const [ax, az] = [cx - (nx * step) / 2, cz - (nz * step) / 2];
    p.ink(line);
    const strip = (a, b, w) => this.stripe(a, b, w, h, line, { shade: 1 });
    for (let i = 0; i <= nx; i++) strip([ax + i * step, az], [ax + i * step, az + nz * step], i % 5 ? 0.035 : 0.1);
    for (let j = 0; j <= nz; j++) strip([ax, az + j * step], [ax + nx * step, az + j * step], j % 5 ? 0.035 : 0.1);
    // a ruler's marks round the rim
    for (let i = 0; i <= nx * 2; i++) for (const s of [0, 1]) strip([ax + (i * step) / 2, az + s * nz * step], [ax + (i * step) / 2, az + s * nz * step + (s ? 1 : -1) * (i % 2 ? 0.35 : 0.7)], 0.05);
    this.slab(x1 - x0 + 0.3, z1 - z0 + 0.3, 0.16, cx, cz);
  }
  /** A sheet from the notepad, stuck down: a note in a few words. */
  note(x, y, z, ry, words, { w = 3.4, h = 3.2, color = '#f3d77a', ink = '#4a3a34' } = {}) {
    const uv = this.stage.picture(`note:${words.join('/')}|${color}`, 200, Math.round((200 * h) / w), (g, W, H) => {
      g.fillStyle = color;
      g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,.06)';
      g.fillRect(0, 0, W, H * 0.13);
      words.forEach((t, i) => lettering(g, t, W / 2, H * (0.2 + (0.72 * (i + 0.5)) / words.length), W * 0.84, Math.min(54, (H * 0.62) / words.length), ink, { font: 'Saira, sans-serif', weight: 700, style: 'italic' }));
    });
    this.p.at(x, y, z, { ry, rx: 0 }, () => {
      this.p.ink('#ffffff', { kind: KIND.print }).quad([-w / 2, 0.02, h / 2], [w / 2, 0.02, h / 2], [w / 2, 0.05, -h / 2], [-w / 2, 0.05, -h / 2], uv);
    });
  }
}

export { CARD };
