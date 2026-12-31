// Things that do not belong on a roof, handmade: what the drivers stack in Overpacked. Every piece
// is drawn round its middle, to the size its box has in the physics (boxes2d.js): w wide, h high,
// d deep, or a ball with radius r. heavy: next to a suitcase, grip: how well it stays put.
import { BRASS, CARD, CRAFT } from './craft.js';
import { KIND } from '../nye/pen.js';
import { lettering } from '../nye/pictures.js';

const leather = { kind: CRAFT.cloth, gloss: 0.35 };
const metal = { kind: KIND.metal, gloss: 0.8 };

/** A round sticker or a small square one on the front of something. */
function sticker(K, x, y, z, s, color, text) {
  const uv = K.stage.picture(`sticker:${text}|${color}`, 72, 72, (g) => {
    g.fillStyle = CARD;
    g.fillRect(0, 0, 72, 72);
    g.fillStyle = color;
    g.fillRect(5, 5, 62, 62);
    lettering(g, text, 36, 38, 54, 30, CARD, { font: 'Saira, sans-serif', weight: 800 });
  });
  K.p.at(x, y, z, { rz: ((x * 7 + y * 3) % 1) * 0.5 }, () => K.p.ink('#ffffff').picture(0, 0, 0, s, s, uv));
}
/** A suitcase: rounded corners, two straps, locks and a handle on top (or, lying, in front). */
function bag(K, w, h, d, color, strap, { lying = false } = {}) {
  const { p } = K;
  K.block(w, h, d, color, { y: -h / 2, bevel: 0.14, ...leather });
  for (const s of [-1, 1]) {
    K.block(0.17, h + 0.05, d + 0.05, strap, { x: s * w * 0.29, y: -h / 2 - 0.025, bevel: 0.04, ...leather });
    p.ink(BRASS, metal).box(0.24, 0.14, 0.05, { x: s * w * 0.29, y: lying ? 0.02 : h * 0.18, z: d / 2 + 0.035 });
  }
  if (lying) {
    p.ink('#2a2527').box(w - 0.1, 0.035, d + 0.02, { y: 0.02 });
    p.ink(strap, leather).tube([[-0.26, -0.06, d / 2], [-0.24, -0.06, d / 2 + 0.16], [0.24, -0.06, d / 2 + 0.16], [0.26, -0.06, d / 2]], 0.05, 6);
  } else p.ink(strap, leather).tube([[-0.26, h / 2, 0], [-0.24, h / 2 + 0.17, 0], [0.24, h / 2 + 0.17, 0], [0.26, h / 2, 0]], 0.055, 6);
}

export const LUGGAGE = {
  suitcase: {
    name: 'Resväska', the: 'resväskan', w: 1.8, h: 0.66, d: 1.3, heavy: 1, grip: 0.62,
    draw(K) {
      bag(K, 1.8, 0.66, 1.3, '#9a5a34', '#5d3322', { lying: true });
      sticker(K, -0.02, 0.17, 0.665, 0.26, '#2f6f86', '71°');
    },
  },
  handbag: {
    name: 'Weekendväska', the: 'väskan', w: 1.3, h: 0.98, d: 0.85, heavy: 0.9, grip: 0.62,
    draw(K) {
      bag(K, 1.3, 0.98, 0.85, '#2f6f86', '#7b4a2e');
      sticker(K, -0.02, 0.05, 0.44, 0.36, '#c8402f', 'SKÅL');
      sticker(K, 0.18, -0.24, 0.44, 0.26, '#e0a83f', 'FIKA');
    },
  },
  trunk: {
    name: 'Gammal koffert', the: 'kofferten', w: 1.95, h: 1, d: 1.15, heavy: 1.2, grip: 0.62,
    draw(K, p) {
      K.block(1.95, 1, 1.15, '#4f7a5c', { y: -0.5, bevel: 0.05, kind: KIND.wood });
      for (const x of [-0.9, -0.3, 0.3, 0.9]) p.ink('#c08f55', { kind: KIND.wood }).box(0.12, 1.04, 1.19, { x, y: -0.52 });
      for (const y of [-0.47, 0.42]) p.ink('#c08f55', { kind: KIND.wood }).box(1.99, 0.1, 1.2, { y: y - 0.05 });
      for (const sx of [-1, 1]) for (const y of [-0.5, 0.34]) K.block(0.22, 0.2, 1.24, BRASS, { x: sx * 0.9, y, bevel: 0.04, ...metal });
      K.block(0.3, 0.26, 0.06, BRASS, { y: 0.04, z: 0.6, bevel: 0.03, ...metal });
      p.ink('#2a2527').box(0.05, 0.11, 0.02, { y: 0.1, z: 0.64 });
    },
  },
  coolbox: {
    name: 'Kylbox', the: 'kylboxen', w: 1.3, h: 0.92, d: 0.95, heavy: 1, grip: 0.55,
    draw(K, p) {
      K.block(1.24, 0.64, 0.9, '#3d86a6', { y: -0.46, bevel: 0.1, gloss: 0.6 });
      K.block(1.3, 0.28, 0.95, CARD, { y: 0.18, bevel: 0.09, gloss: 0.6 });
      p.ink('#c8402f', { gloss: 0.5 }).tube([[-0.68, 0.22, 0], [-0.7, 0.62, 0], [0.7, 0.62, 0], [0.68, 0.22, 0]].map(([x, y, z]) => [x * 0.97, Math.min(y, 0.52), z]), 0.045, 6);
      sticker(K, 0, -0.14, 0.455, 0.42, '#c8402f', 'SILL');
    },
  },
  mattress: {
    name: 'Madrass', the: 'madrassen', w: 3, h: 0.44, d: 1.55, heavy: 0.45, grip: 0.95,
    draw(K, p) {
      const n = 10;
      for (let i = 0; i < n; i++) K.block(3 / n - 0.004, 0.44, 1.55, i % 2 ? '#7f9fb8' : '#f3ead6', { x: ((i + 0.5) / n - 0.5) * 3, y: -0.22, bevel: 0.035, kind: CRAFT.cloth });
      p.ink('#f3ead6', { kind: CRAFT.cloth });
      for (const y of [-0.21, 0.19]) for (const z of [-0.77, 0.77]) p.tube([[-1.5, y, z], [1.5, y, z]], 0.035, 5);
      for (let i = 0; i < 5; i++) for (const z of [-0.4, 0.4]) K.orb(-1.2 + i * 0.6, 0.215, z, 0.05, '#c8402f', { seg: 8 });
    },
  },
  skis: {
    name: 'Skidor', the: 'skidorna', w: 3.3, h: 0.26, d: 0.6, heavy: 0.6, grip: 0.3,
    draw(K, p) {
      const pair = [['#c8402f', 0.16], ['#e6b04e', -0.16]];
      for (const [c, z] of pair) {
        const line = Array.from({ length: 13 }, (_, i) => {
          const t = i / 12;
          const x = -1.65 + t * 3.3;
          return [x, -0.06 + 0.05 * Math.sin(t * Math.PI) + (t > 0.86 ? ((t - 0.86) / 0.14) ** 2 * 0.24 : 0), z];
        });
        for (let i = 1; i < line.length; i++) K.rod(line[i - 1], line[i], 0.062, c, { gloss: 0.7, seg: 6 });
        K.block(0.4, 0.13, 0.17, '#2a2527', { x: 0.05, y: -0.01, z, bevel: 0.03 });
      }
      for (const s of [-1, 1]) {
        K.rod([-1.5, -0.08, s * 0.02], [1.25, 0.1, s * 0.06], 0.025, '#b9bec1', { ...metal, seg: 6 });
        p.at(1.05, 0.08, s * 0.06, { rz: Math.PI / 2 }, () => p.ink('#2a2527').cyl(0.13, 0.13, 0.02, 10));
      }
      for (const x of [-0.85, 0.75]) K.block(0.12, 0.26, 0.6, '#2f6f86', { x, y: -0.13, bevel: 0.03, ...leather });
    },
  },
  ball: {
    name: 'Badboll', the: 'badbollen', r: 0.58, heavy: 0.22, grip: 0.7,
    draw(K, p) {
      const colors = ['#c8402f', CARD, '#e6b04e', CARD, '#2f6f86', CARD];
      colors.forEach((c, i) => {
        const [a0, a1] = [(i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2];
        // (its poles towards us and away, so that you see it roll)
        p.ink(c, { gloss: 0.7 }).sheet(Array.from({ length: 6 }, (_, k) => a0 + ((a1 - a0) * k) / 5), Array.from({ length: 13 }, (_, k) => (k / 12) * Math.PI), (a, b) => [Math.cos(a) * Math.sin(b) * 0.58, Math.sin(a) * Math.sin(b) * 0.58, Math.cos(b) * 0.58], { flip: false });
      });
      p.at(0, 0, 0.56, { rx: Math.PI / 2 }, () => p.ink(CARD, { gloss: 0.6 }).cyl(0.1, 0.1, 0.05, 14));
    },
  },
  moose: {
    name: 'Älghuvud', the: 'älgen', w: 1.15, h: 1.35, d: 1.1, heavy: 0.9, grip: 0.6,
    draw(K, p) {
      const fur = { kind: CRAFT.cloth };
      K.block(1.15, 1.3, 0.16, '#7b4a2e', { y: -0.67, z: -0.46, bevel: 0.06, kind: KIND.wood, gloss: 0.4 });
      p.at(0, -0.1, -0.12, { rx: 0.2 }, () => {
        p.ink('#7a4a2e', fur);
        p.at(0, 0.05, 0, { sx: 0.8, sy: 1.05, sz: 1.1 }, (q) => q.ball(0.46, 14));
        p.at(0, -0.28, 0.5, { sx: 0.86, sy: 0.84, sz: 1.05 }, (q) => q.ink('#5f3823', fur).ball(0.42, 14));
        for (const s of [-1, 1]) {
          K.orb(s * 0.14, -0.26, 0.92, 0.055, '#2a1812', { seg: 8 });
          K.orb(s * 0.27, 0.2, 0.36, 0.1, CARD, { seg: 10 });
          K.orb(s * 0.28, 0.2, 0.44, 0.055, '#1d1518', { seg: 8, gloss: 0.8 });
          p.at(s * 0.46, 0.28, -0.05, { rz: -s * 1.15, sz: 0.45 }, (q) => q.ink('#7a4a2e', fur).cone(0.16, 0.42, 8));
        }
      });
      // the antlers: wide as shovels
      for (const s of [-1, 1]) {
        K.rod([s * 0.2, 0.32, -0.2], [s * 0.52, 0.5, -0.2], 0.07, '#d9b98a', { kind: KIND.wood });
        p.at(s * 0.5, 0.42, -0.16, { rz: -s * 0.5 }, () => {
          p.at(0, 0.18, 0, { sx: 0.95, sy: 1.15, sz: 0.24 }, (q) => q.ink('#e0c296', { kind: KIND.wood }).ball(0.3, 12));
          for (let k = -2; k <= 2; k++) p.at(k * 0.12, 0.42 - Math.abs(k) * 0.05, 0, { rz: -k * 0.28 }, (q) => q.ink('#e0c296', { kind: KIND.wood }).cone(0.055, 0.28, 6));
        });
      }
    },
  },
  chair: {
    name: 'Fåtölj', the: 'fåtöljen', w: 1.45, h: 1.4, d: 1.25, heavy: 0.75, grip: 0.75,
    draw(K) {
      const c = { kind: CRAFT.cloth, bevel: 0.13 };
      K.block(1.4, 0.4, 1.2, '#96142a', { y: -0.54, ...c });
      K.block(1.4, 1.1, 0.34, '#96142a', { y: -0.4, z: -0.44, ...c });
      K.block(0.92, 0.22, 0.86, '#b23142', { y: -0.16, z: 0.12, ...c });
      for (const s of [-1, 1]) {
        K.block(0.27, 0.72, 1.16, '#96142a', { x: s * 0.58, y: -0.54, ...c });
        for (const z of [-0.45, 0.45]) K.block(0.12, 0.18, 0.12, '#5d3322', { x: s * 0.56, y: -0.7, z, bevel: 0.03, kind: KIND.wood });
        K.orb(s * 0.24, 0.36, -0.255, 0.045, BRASS, { seg: 8, ...metal });
      }
      K.block(0.5, 0.46, 0.2, '#e6b04e', { y: 0.06, z: -0.14, bevel: 0.09, kind: CRAFT.cloth });
    },
  },
  cactus: {
    name: 'Kaktus', the: 'kaktusen', w: 0.76, h: 1.55, d: 0.76, heavy: 0.8, grip: 0.65,
    draw(K, p) {
      K.turned([[0, -0.775], [0.27, -0.775], [0.36, -0.28], [0.38, -0.28], [0.38, -0.16], [0.31, -0.16], [0.3, -0.22], [0, -0.22]], '#c06a43', { seg: 18, gloss: 0.2 });
      const green = { kind: CRAFT.cloth };
      const stem = (x, y, r, h, z = 0) => {
        p.at(x, y, z, 0, () => {
          K.turned([[0, 0], [r, 0], [r, h], [r * 0.7, h + r * 0.62], [0, h + r * 0.8]], '#3f7d56', { seg: 12, ...green });
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            for (let j = 0; j < h / 0.14; j++) p.at(Math.cos(a) * r, 0.08 + j * 0.14, Math.sin(a) * r, 0, (q) => q.ink(CARD).box(0.03, 0.03, 0.03));
          }
        });
      };
      stem(0, -0.24, 0.17, 0.78);
      for (const [s, y, h] of [[-1, 0.0, 0.3], [1, 0.16, 0.2]]) {
        K.rod([0, y, 0], [s * 0.29, y, 0], 0.085, '#3f7d56', green);
        stem(s * 0.29, y - 0.02, 0.088, h);
      }
      K.orb(0, 0.7, 0, 0.09, '#e0567a', { seg: 8 });
    },
  },
  fridge: {
    name: 'Kylskåp', the: 'kylskåpet', w: 1, h: 1.85, d: 0.95, heavy: 1.35, grip: 0.55,
    draw(K, p) {
      K.block(1, 1.85, 0.88, '#f3ead6', { y: -0.925, z: -0.03, bevel: 0.13, gloss: 0.7 });
      p.ink('#8d8580').box(0.98, 0.03, 0.06, { y: 0.32, z: 0.405 });
      for (const [y, h] of [[0.42, 0.28], [-0.36, 0.5]]) K.rod([0.33, y, 0.48], [0.33, y + h, 0.48], 0.035, '#b9bec1', { ...metal, seg: 8 });
      sticker(K, -0.2, 0.62, 0.42, 0.28, '#4f8a5c', 'MJÖLK');
      sticker(K, -0.12, -0.05, 0.42, 0.34, '#e0a83f', 'KOM IHÅG');
      for (const [x, y, c] of [[-0.3, 0.12, '#c8402f'], [0.1, 0.14, '#2f6f86'], [0.12, 0.7, '#c8402f']]) K.orb(x, y, 0.42, 0.045, c, { seg: 8, gloss: 0.6 });
    },
  },
  gnome: {
    name: 'Trädgårdstomte', the: 'tomten', w: 0.7, h: 1.25, d: 0.66, heavy: 1.1, grip: 0.6,
    draw(K, p) {
      const paint = { gloss: 0.45 };
      K.turned([[0, -0.625], [0.32, -0.625], [0.33, -0.3], [0.24, -0.02], [0, 0]], '#2f6f86', { seg: 16, ...paint });
      K.block(0.62, 0.1, 0.08, '#5d3322', { y: -0.34, z: 0.28, bevel: 0.02 });
      p.at(0, 0.06, 0.02, 0, (q) => q.ink('#efc7a2', paint).ball(0.21, 12));
      K.orb(0, 0.06, 0.23, 0.065, '#e2997a', { seg: 8, ...paint });
      for (const s of [-1, 1]) K.orb(s * 0.09, 0.13, 0.19, 0.03, '#2a2527', { seg: 6 });
      p.at(0, -0.08, 0.12, { rx: Math.PI, sz: 0.7 }, (q) => q.ink(CARD, { kind: CRAFT.cloth }).cone(0.23, 0.42, 12));
      p.at(0, 0.14, 0, { rz: 0.06 }, (q) => q.ink('#c8402f', paint).cone(0.25, 0.5, 14));
      for (const s of [-1, 1]) K.block(0.24, 0.1, 0.3, '#5d3322', { x: s * 0.16, y: -0.625, z: 0.18, bevel: 0.04 });
    },
  },
  tv: {
    name: 'Tjock-tv', the: 'tv:n', w: 1.4, h: 1.1, d: 0.95, heavy: 1, grip: 0.6,
    draw(K, p) {
      K.block(1.4, 0.98, 0.82, '#8a5a34', { y: -0.55, z: -0.05, bevel: 0.1, kind: KIND.wood, gloss: 0.5 });
      K.block(0.98, 0.74, 0.08, '#e8dcc2', { x: -0.13, y: -0.44, z: 0.36, bevel: 0.08, gloss: 0.4 });
      const uv = K.stage.picture('luggage:tv', 120, 88, (g, w, h) => {
        ['#e8e3d4', '#e6c34e', '#4fa6b0', '#5aa05a', '#b05a9a', '#c8402f', '#3a55a0'].forEach((c, i) => {
          g.fillStyle = c;
          g.fillRect((i * w) / 7, 0, w / 7 + 1, h);
        });
      });
      p.ink('#ffffff', { glow: 0.6, gloss: 0.8 }).picture(-0.13, -0.07, 0.445, 0.84, 0.6, uv);
      for (const y of [0.1, -0.16]) p.at(0.53, y, 0.36, { rx: Math.PI / 2 }, () => K.turned([[0, 0], [0.09, 0], [0.075, 0.09], [0, 0.09]], BRASS, { seg: 12, ...metal }));
      for (const s of [-1, 1]) K.rod([0, 0.42, -0.1], [s * 0.36, 0.55, -0.1], 0.02, '#b9bec1', { ...metal, seg: 5 });
    },
  },
  tub: {
    name: 'Badkar', the: 'badkaret', w: 2.2, h: 0.92, d: 1.15, heavy: 0.8, grip: 0.55,
    draw(K, p) {
      const u = Array.from({ length: 25 }, (_, i) => i / 24);
      const wall = (a, k) => {
        const c = Math.cos(a * Math.PI * 2);
        const s = Math.sin(a * Math.PI * 2);
        return [Math.sign(c) * Math.abs(c) ** 0.55 * k, Math.sign(s) * Math.abs(s) ** 0.55 * k];
      };
      const enamel = { gloss: 0.85 };
      p.ink('#f6f0e2', enamel).sheet(u, 6, (a, v) => {
        const k = 0.72 + 0.28 * Math.sqrt(v);
        const [x, z] = wall(a, k);
        return [x * 1.06, -0.34 + v * 0.74, z * 0.54];
      }, { closed: true, flip: true });
      p.ink('#dfe9ea', enamel).sheet(u, 4, (a, v) => {
        const [x, z] = wall(a, 0.94 - v * 0.2);
        return [x * 1.06, 0.4 - v * 0.24, z * 0.54];
      }, { closed: true, flip: true });
      for (let i = 0; i < 24; i++) {
        const [a, b] = [wall(i / 24, 0.985), wall((i + 1) / 24, 0.985)];
        K.rod([a[0] * 1.06, 0.4, a[1] * 0.54], [b[0] * 1.06, 0.4, b[1] * 0.54], 0.05, '#f6f0e2', { ...enamel, seg: 6 });
      }
      p.at(0, 0.27, 0, { sx: 0.95, sz: 0.48 }, (q) => q.ink('#a9d3dc', { gloss: 0.8 }).disc(1, 26));
      for (const [x, z, r] of [[-0.5, 0.1, 0.16], [-0.3, -0.1, 0.13], [-0.62, -0.12, 0.12], [0.55, 0.05, 0.1]]) K.orb(x, 0.28, z, r, '#ffffff', { seg: 10, gloss: 0.6 });
      for (const sx of [-1, 1]) for (const z of [-0.3, 0.3]) K.orb(sx * 0.62, -0.38, z, 0.085, BRASS, { seg: 8, ...metal });
      // the duck
      p.at(0.2, 0.36, 0.1, { ry: 0.5 }, () => {
        p.at(0, 0, 0, { sx: 1.25, sy: 0.85 }, (q) => q.ink('#f0bd3a', { gloss: 0.6 }).ball(0.16, 10));
        K.orb(0.13, 0.17, 0, 0.105, '#f0bd3a', { seg: 10, gloss: 0.6 });
        p.at(0.23, 0.16, 0, { rz: -Math.PI / 2 }, (q) => q.ink('#d9722a').cone(0.045, 0.1, 6));
      });
    },
  },
  flamingo: {
    name: 'Flamingo', the: 'flamingon', w: 1.5, h: 0.56, d: 1.4, heavy: 0.3, grip: 0.75,
    draw(K, p) {
      const pink = { gloss: 0.65 };
      const ring = Array.from({ length: 25 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return [Math.cos(a) * 0.52, 0, Math.sin(a) * 0.46];
      });
      p.ink('#ee7f98', pink).tube(ring, 0.25, 10);
      p.at(0, 0, 0, 0, () => {
        const neck = [[0.62, 0.1, 0.36], [0.72, 0.42, 0.42], [0.62, 0.72, 0.45], [0.46, 0.84, 0.47], [0.33, 0.76, 0.48]];
        p.ink('#ee7f98', pink).tube(neck, 0.095, 8);
        K.orb(0.34, 0.76, 0.48, 0.13, '#ee7f98', { seg: 10, ...pink });
        p.at(0.24, 0.72, 0.48, { rz: 2.3 }, (q) => q.ink('#2a2527').cone(0.07, 0.2, 8));
        K.orb(0.36, 0.8, 0.6, 0.028, '#1d1518', { seg: 6 });
      });
      for (const s of [-1, 1]) p.at(-0.1, 0.1, s * 0.62, { rx: s * 0.3, sz: 0.3, sx: 1.4 }, (q) => q.ink('#f4a3b4', pink).ball(0.22, 10));
    },
  },
  piano: {
    name: 'Mormors piano', the: 'pianot', w: 2, h: 1.42, d: 1, heavy: 1.7, grip: 0.7,
    draw(K, p) {
      const wood = { kind: KIND.wood, gloss: 0.55, bevel: 0.04 };
      K.block(1.94, 1.36, 0.5, '#4a2d22', { y: -0.71, z: -0.24, ...wood });
      K.block(2, 0.09, 0.62, '#5d3a2a', { y: 0.62, z: -0.2, ...wood });
      K.block(1.94, 0.26, 0.98, '#4a2d22', { y: -0.24, z: 0, ...wood });
      p.ink(CARD, { gloss: 0.6 }).box(1.72, 0.03, 0.32, { y: 0.02, z: 0.3 });
      for (let k = 0; k < 14; k++) if (![2, 6, 9, 13].includes(k)) p.ink('#1d1518').box(0.06, 0.04, 0.19, { x: -0.8 + k * 0.123, y: 0.05, z: 0.24 });
      for (let k = 1; k < 14; k++) p.ink('#8d8580').box(0.012, 0.032, 0.32, { x: -0.86 + k * 0.123, y: 0.02, z: 0.301 });
      for (const s of [-1, 1]) {
        K.block(0.14, 0.48, 0.14, '#4a2d22', { x: s * 0.86, y: -0.71, z: 0.36, ...wood });
        p.at(s * 0.62, 0.36, 0.05, { rx: Math.PI / 2 }, () => p.ink(BRASS, metal).cyl(0.07, 0.07, 0.05, 10));
        K.rod([s * 0.62, 0.36, 0.1], [s * 0.62, 0.52, 0.1], 0.045, CARD, { seg: 8 });
      }
      K.block(0.62, 0.42, 0.03, CARD, { y: 0.12, z: 0.03, bevel: 0 });
      for (let k = 0; k < 4; k++) p.ink('#4a3a34').box(0.5, 0.014, 0.01, { y: 0.2 + k * 0.07, z: 0.05 });
    },
  },
};
