// The luggage of Pack the Boot: pieces of a puzzle with a picture on each, drawn once and used on
// both sides, on the phones as they are and on the big screen glued to a block of wood. A piece is
// so many squares, never turned round: 'x' in its map. Pictures are drawn in squares (0, 0 is the
// top left corner of the piece), after the piece itself has been filled with `paper`.

const TAU = Math.PI * 2;
const LINE = '#33241f';

// ---------------------------------------------------------------- a few strokes of the pen
const oval = (g, x, y, rx, ry, fill, turn = 0) => {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, TAU);
  g.fill();
};
const box = (g, x, y, w, h, r, fill) => {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
const shape = (g, pts, fill) => {
  g.fillStyle = fill;
  g.beginPath();
  pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y));
  g.closePath();
  g.fill();
};
/** A soft line through the points. */
const line = (g, pts, width, color, cap = 'round') => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = cap;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...pts[0]);
  if (pts.length === 2) g.lineTo(...pts[1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    if (i === pts.length - 2) g.quadraticCurveTo(...a, ...b);
    else g.quadraticCurveTo(...a, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  g.stroke();
};
const eye = (g, x, y, r, dx = 0.25, dy = 0) => {
  oval(g, x, y, r, r, '#fffaf0');
  oval(g, x + dx * r, y + dy * r, r * 0.55, r * 0.55, LINE);
};
const words = (g, text, x, y, size, color, turn = 0) => {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(size / 40, size / 40);
  g.font = 'italic 800 40px Saira, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 0, 2);
  g.restore();
};
const shades = (g, x, y, s) => {
  line(g, [[x - 0.32 * s, y - 0.03 * s], [x + 0.32 * s, y - 0.03 * s]], 0.045 * s, LINE);
  for (const k of [-1, 1]) {
    box(g, x + k * 0.16 * s - 0.13 * s, y - 0.06 * s, 0.26 * s, 0.17 * s, [0.03 * s, 0.03 * s, 0.09 * s, 0.09 * s], LINE);
    line(g, [[x + k * 0.16 * s - 0.05 * s, y - 0.01 * s], [x + k * 0.16 * s - 0.01 * s, y + 0.05 * s]], 0.022 * s, '#8fa7b8');
  }
};

// ---------------------------------------------------------------- what people take on holiday

const LIST = {
  duck: {
    name: 'the duck', map: ['x'], paper: '#6fb4cb',
    draw(g) {
      line(g, [[0.1, 0.84], [0.3, 0.78], [0.5, 0.85], [0.7, 0.78], [0.9, 0.84]], 0.035, '#cfe8ee');
      shape(g, [[0.14, 0.5], [0.34, 0.58], [0.3, 0.74]], '#e5a81f');
      oval(g, 0.48, 0.65, 0.31, 0.18, '#f5c535');
      oval(g, 0.65, 0.36, 0.2, 0.19, '#f5c535');
      oval(g, 0.44, 0.62, 0.15, 0.09, '#e5a81f', -0.2);
      shape(g, [[0.81, 0.33], [0.97, 0.4], [0.8, 0.46]], '#dd6b2c');
      eye(g, 0.7, 0.32, 0.058);
    },
  },
  cheese: {
    name: 'the cheese', map: ['x'], paper: '#b5473a',
    draw(g) {
      shape(g, [[0.12, 0.52], [0.58, 0.2], [0.9, 0.46]], '#fbe08a');
      shape(g, [[0.12, 0.52], [0.9, 0.46], [0.9, 0.76], [0.12, 0.82]], '#f0bd3c');
      for (const [x, y, r] of [[0.3, 0.66, 0.075], [0.53, 0.58, 0.05], [0.7, 0.68, 0.085], [0.48, 0.75, 0.035]]) oval(g, x, y, r, r * 0.9, '#cf9422');
      for (const [x, y, r] of [[0.52, 0.36, 0.05], [0.68, 0.42, 0.03]]) oval(g, x, y, r * 1.2, r * 0.7, '#e6b843');
    },
  },
  goldfish: {
    name: 'the goldfish', map: ['x'], paper: '#e7a55c',
    draw(g) {
      oval(g, 0.5, 0.88, 0.26, 0.05, 'rgba(60,25,10,.3)');
      oval(g, 0.5, 0.54, 0.37, 0.34, '#d6eef2');
      g.save();
      g.beginPath();
      g.ellipse(0.5, 0.54, 0.35, 0.32, 0, 0, TAU);
      g.clip();
      g.fillStyle = '#6fb4cb';
      g.fillRect(0, 0.4, 1, 0.6);
      for (const x of [0.3, 0.44, 0.6, 0.72]) oval(g, x, 0.85, 0.09, 0.05, '#c98a4e');
      line(g, [[0.24, 0.82], [0.28, 0.66], [0.22, 0.54]], 0.035, '#4f8a4f');
      shape(g, [[0.6, 0.6], [0.78, 0.46], [0.76, 0.74]], '#dd5a26');
      oval(g, 0.48, 0.6, 0.17, 0.115, '#ef7a2e');
      eye(g, 0.4, 0.57, 0.045, -0.3);
      oval(g, 0.27, 0.48, 0.022, 0.022, '#e9f7f9');
      g.restore();
      oval(g, 0.5, 0.24, 0.22, 0.05, '#f3fbfc');
      line(g, [[0.22, 0.42], [0.2, 0.56], [0.24, 0.68]], 0.04, 'rgba(255,255,255,.75)');
    },
  },
  gnome: {
    name: 'the gnome', map: ['x', 'x'], paper: '#93b57e',
    draw(g) {
      box(g, 0.24, 1.72, 0.24, 0.15, 0.07, '#4a2f22');
      box(g, 0.53, 1.72, 0.24, 0.15, 0.07, '#4a2f22');
      box(g, 0.2, 1.1, 0.6, 0.66, 0.2, '#3a6ea5');
      box(g, 0.19, 1.45, 0.62, 0.11, 0.02, '#4a2f22');
      box(g, 0.43, 1.43, 0.15, 0.15, 0.02, '#e2b54a');
      oval(g, 0.5, 0.94, 0.28, 0.24, '#f0c6a0');
      shape(g, [[0.2, 0.98], [0.28, 0.98], [0.5, 1.1], [0.72, 0.98], [0.8, 0.98], [0.74, 1.24], [0.5, 1.44], [0.26, 1.24]], '#fbf6ea');
      line(g, [[0.36, 1.08], [0.46, 1.03], [0.5, 1.07], [0.54, 1.03], [0.64, 1.08]], 0.07, '#e9e0cd');
      oval(g, 0.5, 0.97, 0.075, 0.065, '#e09a78');
      oval(g, 0.39, 0.89, 0.032, 0.04, LINE);
      oval(g, 0.61, 0.89, 0.032, 0.04, LINE);
      shape(g, [[0.17, 0.82], [0.5, 0.08], [0.83, 0.82], [0.5, 0.9]], '#c8322e');
      shape(g, [[0.5, 0.08], [0.83, 0.82], [0.5, 0.9]], '#aa2424');
    },
  },
  pineapple: {
    name: 'the pineapple', map: ['x', 'x'], paper: '#e79a80',
    draw(g) {
      for (const [a, l] of [[-0.9, 0.42], [0.9, 0.42], [-0.5, 0.56], [0.5, 0.56], [0, 0.66]]) shape(g, [[0.5 - 0.1, 0.72], [0.5 + Math.sin(a) * l * 0.55 - 0.05, 0.72 - l * 0.55], [0.5 + Math.sin(a) * l, 0.74 - Math.cos(a) * l], [0.5 + 0.1, 0.74]], a ? '#4f8a4f' : '#69a45c');
      oval(g, 0.5, 1.26, 0.35, 0.58, '#eab23a');
      g.save();
      g.beginPath();
      g.ellipse(0.5, 1.26, 0.35, 0.58, 0, 0, TAU);
      g.clip();
      for (let k = -8; k < 14; k++) {
        line(g, [[k * 0.17 - 0.6, 0.6], [k * 0.17 + 0.5, 1.95]], 0.03, '#c9882a');
        line(g, [[k * 0.17 + 0.5, 0.6], [k * 0.17 - 0.6, 1.95]], 0.03, '#c9882a');
      }
      g.restore();
      shades(g, 0.5, 1.1, 0.96);
      line(g, [[0.38, 1.4], [0.5, 1.48], [0.62, 1.4]], 0.045, LINE);
    },
  },
  herring: {
    name: 'the herring', map: ['xx'], paper: '#e9c766',
    draw(g) {
      shape(g, [[1.52, 0.5], [1.86, 0.2], [1.78, 0.5], [1.86, 0.8]], '#5f7f92');
      shape(g, [[0.72, 0.3], [1.05, 0.14], [1.16, 0.34]], '#5f7f92');
      oval(g, 0.86, 0.5, 0.74, 0.27, '#7f9fb0');
      g.save();
      g.beginPath();
      g.ellipse(0.86, 0.5, 0.74, 0.27, 0, 0, TAU);
      g.clip();
      g.fillStyle = '#dfe9ec';
      g.fillRect(0, 0.53, 2, 0.4);
      for (let k = 0; k < 4; k++) line(g, [[0.72 + k * 0.2, 0.34], [0.8 + k * 0.2, 0.46], [0.72 + k * 0.2, 0.58]], 0.03, '#5f7f92');
      g.restore();
      line(g, [[0.5, 0.3], [0.58, 0.5], [0.5, 0.7]], 0.035, '#5f7f92');
      for (const [a, b] of [[-1, -1], [-1, 1]]) line(g, [[0.32 + a * 0.05, 0.42 + b * 0.05], [0.32 - a * 0.05, 0.42 - b * 0.05]], 0.03, LINE);
      line(g, [[0.15, 0.56], [0.23, 0.58], [0.3, 0.63]], 0.028, LINE);
    },
  },
  welly: {
    name: 'one wellington', map: ['x.', 'xx'], paper: '#c9d8c4',
    draw(g) {
      g.fillStyle = '#3f7a56';
      g.beginPath();
      g.moveTo(0.16, 0.14);
      g.lineTo(0.84, 0.14);
      g.lineTo(0.84, 1.02);
      g.quadraticCurveTo(1.0, 1.16, 1.44, 1.2);
      g.quadraticCurveTo(1.88, 1.28, 1.86, 1.7);
      g.lineTo(0.16, 1.7);
      g.closePath();
      g.fill();
      box(g, 0.12, 0.12, 0.76, 0.16, 0.05, '#e8b83c');
      box(g, 0.1, 1.68, 1.8, 0.18, 0.06, '#e8b83c');
      box(g, 0.1, 1.68, 0.5, 0.21, 0.05, '#cf9a26');
      line(g, [[0.3, 0.4], [0.29, 1.3]], 0.07, '#69a07c');
      line(g, [[1.3, 1.36], [1.62, 1.42]], 0.06, '#69a07c');
      // whose is it?
      box(g, 0.38, 0.52, 0.38, 0.26, 0.03, '#f6efe0');
      words(g, 'L', 0.57, 0.655, 0.2, '#b5262c');
    },
  },
  lamp: {
    name: 'the floor lamp', map: ['x', 'x', 'x'], paper: '#5f4f78',
    draw(g) {
      shape(g, [[0.2, 0.86], [0.8, 0.86], [1.0, 2.98], [0, 2.98]], 'rgba(255,214,120,.24)');
      line(g, [[0.5, 0.8], [0.5, 2.7]], 0.075, '#d9a441');
      oval(g, 0.5, 2.78, 0.3, 0.09, '#b9822b');
      oval(g, 0.5, 2.74, 0.27, 0.07, '#e2b54a');
      shape(g, [[0.3, 0.2], [0.7, 0.2], [0.9, 0.84], [0.1, 0.84]], '#e4715f');
      for (const [a, b] of [[0.4, 0.33], [0.6, 0.67]]) line(g, [[a, 0.22], [b, 0.82]], 0.03, '#c4513f');
      for (let k = 0; k < 7; k++) line(g, [[0.14 + k * 0.12, 0.84], [0.14 + k * 0.12, 0.96]], 0.05, '#f0c15a');
      line(g, [[0.66, 0.92], [0.67, 1.26]], 0.025, '#f0c15a');
      oval(g, 0.67, 1.3, 0.04, 0.05, '#f0c15a');
    },
  },
  umbrella: {
    name: 'the umbrella', map: ['xxx'], paper: '#cfd9d2',
    draw(g) {
      line(g, [[0.12, 0.5], [2.5, 0.5]], 0.07, '#8a5a34');
      line(g, [[2.42, 0.5], [2.86, 0.5], [2.84, 0.82], [2.56, 0.8]], 0.1, '#8a5a34');
      shape(g, [[0.26, 0.5], [0.55, 0.36], [1.9, 0.22], [2.2, 0.28], [2.05, 0.4], [2.26, 0.5], [2.05, 0.6], [2.2, 0.72], [1.9, 0.78], [0.55, 0.64]], '#c8322e');
      shape(g, [[0.26, 0.5], [2.05, 0.4], [2.26, 0.5], [2.05, 0.6]], '#e5574a');
      for (const y of [0.31, 0.69]) line(g, [[0.6, 0.5 + (y - 0.5) * 0.5], [1.9, y]], 0.022, '#93211f');
      box(g, 1.02, 0.28, 0.12, 0.44, 0.04, '#f0c15a');
      oval(g, 0.15, 0.5, 0.06, 0.05, '#d9dcd8');
    },
  },
  skis: {
    name: 'the skis', map: ['x', 'x', 'x', 'x'], paper: '#b8d3df',
    draw(g) {
      for (const [x, c, d] of [[0.31, '#d8472f', '#a92f1e'], [0.69, '#d8472f', '#a92f1e']]) {
        shape(g, [[x, 0.08], [x + 0.13, 0.34], [x + 0.12, 3.84], [x - 0.12, 3.84], [x - 0.13, 0.34]], c);
        line(g, [[x, 0.4], [x, 1.6]], 0.03, '#f7e6c4');
        line(g, [[x, 2.5], [x, 3.7]], 0.03, '#f7e6c4');
        box(g, x - 0.13, 1.72, 0.26, 0.56, 0.05, d);
        box(g, x - 0.16, 1.82, 0.32, 0.1, 0.03, '#2f2a2c');
        box(g, x - 0.16, 2.08, 0.32, 0.1, 0.03, '#2f2a2c');
      }
      line(g, [[0.5, 0.5], [0.5, 3.6]], 0.035, '#5d6c74');
      box(g, 0.44, 0.4, 0.12, 0.34, 0.05, '#2f2a2c');
      oval(g, 0.5, 3.4, 0.12, 0.04, '#5d6c74');
    },
  },
  dachshund: {
    name: 'the dachshund', map: ['xxxx'], paper: '#e6b469',
    draw(g) {
      line(g, [[3.5, 0.5], [3.76, 0.42], [3.88, 0.14]], 0.085, '#8f5529');
      for (const x of [0.98, 1.2, 3.18, 3.4]) box(g, x, 0.62, 0.15, 0.26, 0.06, x === 1.2 || x === 3.4 ? '#6f3f1d' : '#8f5529');
      box(g, 0.86, 0.3, 2.78, 0.44, 0.22, '#a5652f');
      box(g, 0.98, 0.56, 2.5, 0.17, 0.085, '#c98a4e');
      oval(g, 0.72, 0.4, 0.3, 0.25, '#a5652f');
      box(g, 0.1, 0.4, 0.6, 0.23, 0.11, '#a5652f');
      box(g, 0.14, 0.53, 0.5, 0.1, 0.05, '#c98a4e');
      oval(g, 0.13, 0.43, 0.085, 0.07, LINE);
      oval(g, 0.94, 0.46, 0.14, 0.26, '#7b4520', 0.25);
      line(g, [[0.5, 0.33], [0.565, 0.28], [0.63, 0.33]], 0.038, LINE);
      line(g, [[0.24, 0.58], [0.36, 0.64], [0.48, 0.58]], 0.03, LINE);
      box(g, 1.08, 0.28, 0.12, 0.47, 0.05, '#c8322e');
      oval(g, 1.14, 0.77, 0.06, 0.06, '#f0c15a');
      words(g, 'LONG', 2.3, 0.45, 0.2, 'rgba(255,240,214,.5)');
    },
  },
  sink: {
    name: 'the kitchen sink', map: ['xx', 'xx'], paper: '#7fa9a6',
    draw(g) {
      line(g, [[1.0, 0.78], [1.0, 0.22], [1.44, 0.18], [1.46, 0.5]], 0.13, '#b7c0c4');
      line(g, [[0.98, 0.74], [0.98, 0.28]], 0.035, '#eef2f3');
      box(g, 0.66, 0.62, 0.18, 0.14, 0.04, '#c8322e');
      box(g, 1.2, 0.62, 0.18, 0.14, 0.04, '#3a6ea5');
      box(g, 0.1, 0.74, 1.8, 0.2, 0.06, '#e8edee');
      shape(g, [[0.2, 0.92], [1.8, 0.92], [1.66, 1.68], [0.34, 1.68]], '#c4cdd1');
      shape(g, [[0.32, 0.98], [1.68, 0.98], [1.58, 1.5], [0.42, 1.5]], '#8d9aa1');
      oval(g, 1.0, 1.5, 0.3, 0.07, '#6b777e');
      oval(g, 1.46, 0.68, 0.045, 0.065, '#bfe3f0');
      oval(g, 1.46, 1.14, 0.045, 0.065, '#bfe3f0');
      line(g, [[1.0, 1.68], [1.0, 1.84], [1.28, 1.88]], 0.11, '#9aa6ac');
      for (const [x, y, r] of [[0.62, 1.3, 0.12], [0.8, 1.38, 0.09], [0.5, 1.42, 0.07]]) oval(g, x, y, r, r, '#f3f8f9');
    },
  },
  telly: {
    name: 'the telly', map: ['xx', 'xx'], paper: '#d58a5c',
    draw(g) {
      line(g, [[1.0, 0.46], [0.62, 0.1]], 0.045, '#4a4245');
      line(g, [[1.0, 0.46], [1.36, 0.12]], 0.045, '#4a4245');
      for (const [x, y] of [[0.62, 0.1], [1.36, 0.12]]) oval(g, x, y, 0.05, 0.05, '#e8b83c');
      for (const x of [0.42, 1.46]) line(g, [[x, 1.66], [x + (x < 1 ? -0.1 : 0.1), 1.9]], 0.09, '#5d3a24');
      box(g, 0.14, 0.42, 1.72, 1.28, 0.16, '#7b4a2e');
      box(g, 0.24, 0.52, 1.18, 1.06, 0.16, '#2c3b40');
      box(g, 0.28, 0.56, 1.1, 0.98, 0.14, '#a9cfd0');
      // it is always the same programme
      oval(g, 0.83, 1.18, 0.17, 0.24, '#8a5a34');
      oval(g, 0.83, 1.34, 0.14, 0.12, '#6d4425');
      for (const k of [-1, 1]) {
        line(g, [[0.83 + k * 0.1, 0.96], [0.83 + k * 0.28, 0.9], [0.83 + k * 0.32, 0.7]], 0.07, '#d9b27a');
        line(g, [[0.83 + k * 0.22, 0.9], [0.83 + k * 0.2, 0.74]], 0.06, '#d9b27a');
        oval(g, 0.83 + k * 0.07, 1.08, 0.026, 0.03, LINE);
        oval(g, 0.83 + k * 0.05, 1.34, 0.022, 0.03, LINE);
      }
      for (const y of [0.72, 0.98]) oval(g, 1.63, y, 0.1, 0.1, '#e8b83c');
      for (let k = 0; k < 4; k++) line(g, [[1.53, 1.24 + k * 0.09], [1.73, 1.24 + k * 0.09]], 0.03, '#4a2c1a');
    },
  },
  flamingo: {
    name: 'the flamingo', map: ['x.', 'x.', 'xx'], paper: '#7cc7c4',
    draw(g) {
      line(g, [[0.08, 2.88], [0.5, 2.82], [1.0, 2.9], [1.5, 2.82], [1.92, 2.88]], 0.04, '#d6f0ee');
      oval(g, 1.02, 2.5, 0.82, 0.34, '#ef7f98');
      oval(g, 1.06, 2.42, 0.46, 0.13, '#5fa9a8');
      shape(g, [[1.62, 2.34], [1.94, 2.12], [1.9, 2.5]], '#ef7f98');
      line(g, [[0.42, 2.44], [0.16, 1.9], [0.72, 1.3], [0.62, 0.62], [0.5, 0.5]], 0.27, '#ef7f98');
      line(g, [[0.36, 2.3], [0.2, 1.9], [0.62, 1.35]], 0.05, '#f8b3c1');
      oval(g, 0.52, 0.46, 0.25, 0.22, '#ef7f98');
      shape(g, [[0.3, 0.42], [0.08, 0.6], [0.14, 0.8], [0.36, 0.62]], '#fbeedd');
      shape(g, [[0.12, 0.62], [0.08, 0.66], [0.13, 0.86], [0.24, 0.72]], LINE);
      shades(g, 0.52, 0.42, 0.62);
      oval(g, 1.3, 2.62, 0.05, 0.05, '#fbeedd');
    },
  },
  stick: {
    name: 'the hockey stick', map: ['.x', '.x', 'xx'], paper: '#dbe6ea',
    draw(g) {
      line(g, [[0.2, 2.3], [0.9, 2.92]], 0.02, '#a9c1cc');
      line(g, [[1.1, 1.0], [1.9, 1.5]], 0.02, '#a9c1cc');
      line(g, [[1.62, 0.16], [1.38, 2.5]], 0.19, '#d9a45a', 'butt');
      line(g, [[1.64, 0.12], [1.58, 0.74]], 0.21, '#2f2a2c', 'butt');
      shape(g, [[1.28, 2.36], [1.52, 2.42], [1.46, 2.72], [1.2, 2.84], [0.3, 2.84], [0.16, 2.6], [0.24, 2.56], [1.1, 2.58]], '#d9a45a');
      shape(g, [[0.94, 2.575], [0.94, 2.84], [0.3, 2.84], [0.16, 2.6], [0.24, 2.56]], '#2f2a2c');
      for (const x of [0.4, 0.56, 0.72]) line(g, [[x, 2.58], [x - 0.04, 2.83]], 0.025, '#6a6063');
      oval(g, 0.5, 2.3, 0.2, 0.08, '#1f1a1c');
      oval(g, 0.5, 2.25, 0.2, 0.08, '#443b3e');
      words(g, 'PENALTY', 1.5, 1.42, 0.15, '#7d4d20', -1.468);
    },
  },
  moose: {
    name: 'the moose', map: ['xxx', '.x.'], paper: '#4f7a5c',
    draw(g) {
      for (const k of [-1, 1]) {
        const at = (x, y) => [1.5 + k * x, y];
        shape(g, [at(0.2, 0.72), at(0.52, 0.76), at(0.9, 0.86), at(1.26, 0.72), at(1.4, 0.24), at(1.2, 0.5), at(1.12, 0.14), at(0.96, 0.46), at(0.8, 0.12), at(0.72, 0.5), at(0.54, 0.24), at(0.54, 0.6), at(0.22, 0.58)], '#e0b77c');
        shape(g, [at(0.28, 0.78), at(0.56, 0.92), at(0.3, 0.98)], '#7a4a28');
      }
      box(g, 1.2, 0.56, 0.6, 0.86, 0.26, '#8a5a34');
      oval(g, 1.5, 1.52, 0.34, 0.32, '#6d4425');
      for (const k of [-1, 1]) {
        oval(g, 1.5 + k * 0.14, 1.52, 0.055, 0.075, '#3a2214');
        eye(g, 1.5 + k * 0.14, 0.94, 0.07, -k * 0.3, 0.3);
      }
      line(g, [[1.34, 1.7], [1.5, 1.76], [1.66, 1.7]], 0.035, '#3a2214');
    },
  },
  snake: {
    name: 'the draught snake', map: ['.xx', 'xx.'], paper: '#e6a79b',
    draw(g) {
      const body = [[0.2, 1.5], [0.6, 1.24], [0.94, 1.72], [1.3, 1.46], [1.5, 1.0], [1.36, 0.5], [1.86, 0.26], [2.4, 0.5]];
      line(g, body, 0.34, '#4f8a4f');
      line(g, body, 0.2, '#6fae62');
      g.save();
      g.setLineDash([0.001, 0.3]);
      line(g, body, 0.12, '#f0c948');
      g.restore();
      oval(g, 2.5, 0.52, 0.3, 0.21, '#6fae62');
      line(g, [[2.78, 0.56], [2.92, 0.58]], 0.04, '#c8322e');
      eye(g, 2.56, 0.42, 0.07);
      line(g, [[2.56, 0.6], [2.66, 0.64], [2.74, 0.6]], 0.03, LINE);
      oval(g, 0.17, 1.5, 0.08, 0.06, '#c8322e');
    },
  },
  hoover: {
    name: 'the hoover', map: ['xx.', '.xx'], paper: '#d9c48f',
    draw(g) {
      line(g, [[1.5, 0.5], [1.94, 0.36], [1.9, 0.9], [1.4, 1.2], [1.7, 1.6], [2.3, 1.42], [2.54, 1.62]], 0.13, '#4a4a52');
      g.save();
      g.setLineDash([0.03, 0.07]);
      line(g, [[1.5, 0.5], [1.94, 0.36], [1.9, 0.9], [1.4, 1.2], [1.7, 1.6], [2.3, 1.42], [2.54, 1.62]], 0.13, '#6d6d78', 'butt');
      g.restore();
      shape(g, [[2.46, 1.54], [2.66, 1.54], [2.92, 1.8], [2.92, 1.88], [2.22, 1.88], [2.22, 1.8]], '#2f6f86');
      line(g, [[0.5, 0.3], [0.62, 0.12], [1.06, 0.12], [1.18, 0.3]], 0.07, '#2f6f86');
      box(g, 0.12, 0.28, 1.44, 0.5, 0.24, '#d8472f');
      box(g, 0.12, 0.54, 1.44, 0.24, [0, 0, 0.2, 0.2], '#a92f1e');
      eye(g, 0.36, 0.44, 0.075, -0.3);
      eye(g, 0.58, 0.44, 0.075, -0.3);
      line(g, [[0.36, 0.62], [0.47, 0.67], [0.58, 0.62]], 0.035, '#fbeedd');
      for (const x of [0.42, 1.24]) {
        oval(g, x, 0.8, 0.13, 0.13, LINE);
        oval(g, x, 0.8, 0.05, 0.05, '#d9c48f');
      }
    },
  },
  armchair: {
    name: 'the armchair', map: ['x.', 'xx', 'xx'], paper: '#aebf9a',
    draw(g) {
      for (const x of [0.3, 1.66]) box(g, x - 0.07, 2.6, 0.16, 0.28, 0.04, '#5d3a24');
      box(g, 0.14, 0.16, 0.74, 2.4, 0.3, '#3a6ea5');
      g.save();
      g.beginPath();
      g.roundRect(0.14, 0.16, 0.74, 2.4, 0.3);
      g.clip();
      for (const x of [0.26, 0.48, 0.7]) line(g, [[x, 0.1], [x, 2.7]], 0.07, '#e9e0c8', 'butt');
      g.restore();
      box(g, 0.5, 1.56, 1.36, 0.42, 0.16, '#e9e0c8');
      box(g, 0.5, 1.7, 1.36, 0.28, [0, 0, 0.14, 0.14], '#cfc4a6');
      box(g, 0.3, 1.9, 1.56, 0.72, 0.12, '#2f5a8b');
      box(g, 0.7, 1.16, 1.12, 0.3, 0.15, '#3a6ea5');
      oval(g, 1.7, 1.31, 0.13, 0.13, '#e9e0c8');
      oval(g, 1.7, 1.31, 0.07, 0.07, '#2f5a8b');
      box(g, 1.56, 1.42, 0.24, 0.6, 0.06, '#2f5a8b');
      // the cushion has seen things
      box(g, 0.84, 1.3, 0.46, 0.36, 0.1, '#e4715f');
      oval(g, 1.07, 1.48, 0.05, 0.05, '#f7e6c4');
    },
  },
  bath: {
    name: 'the bathtub', map: ['x.x', 'xxx'], paper: '#d79fae',
    draw(g) {
      for (const x of [0.62, 2.38]) {
        oval(g, x, 1.84, 0.13, 0.08, '#d9a441');
        line(g, [[x, 1.62], [x, 1.8]], 0.1, '#d9a441');
      }
      line(g, [[2.52, 0.86], [2.52, 0.3], [2.2, 0.24], [2.16, 0.5]], 0.1, '#d9a441');
      box(g, 2.4, 0.5, 0.24, 0.1, 0.03, '#b9822b');
      g.fillStyle = '#fbf8f0';
      g.beginPath();
      g.moveTo(0.16, 1.02);
      g.lineTo(2.84, 1.02);
      g.quadraticCurveTo(2.82, 1.72, 2.2, 1.72);
      g.lineTo(0.8, 1.72);
      g.quadraticCurveTo(0.18, 1.72, 0.16, 1.02);
      g.fill();
      line(g, [[0.44, 1.34], [0.52, 1.5], [0.72, 1.58]], 0.06, '#d9d3c6');
      for (const [x, y, r] of [[0.36, 0.84, 0.15], [0.62, 0.78, 0.19], [0.5, 0.56, 0.13], [0.26, 0.6, 0.08], [0.82, 0.92, 0.1], [2.24, 0.92, 0.1], [2.72, 0.9, 0.09]]) {
        oval(g, x, y, r, r, '#eaf6f8');
        oval(g, x - r * 0.3, y - r * 0.3, r * 0.3, r * 0.25, '#ffffff');
      }
      box(g, 0.08, 0.94, 2.84, 0.17, 0.085, '#ffffff');
      words(g, 'DUCK GOES HERE', 1.5, 1.42, 0.17, '#b98a94');
    },
  },
  parasol: {
    name: 'the parasol', map: ['xxx', '.x.', '.x.'], paper: '#f0d083',
    draw(g) {
      line(g, [[1.5, 0.4], [1.5, 2.8]], 0.085, '#8a5a34');
      line(g, [[1.18, 2.84], [1.5, 2.74], [1.84, 2.84]], 0.16, '#d9b25c');
      const R = 1.36;
      const hue = ['#d8472f', '#fbf3e0', '#d8472f', '#fbf3e0', '#d8472f'];
      const edge = Array.from({ length: 6 }, (_, k) => [1.5 - R + (k / 5) * R * 2, 0.86]);
      hue.forEach((c, k) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(1.5, 0.12);
        g.quadraticCurveTo(1.5 + (edge[k][0] - 1.5) * 0.86, 0.2, ...edge[k]);
        g.quadraticCurveTo((edge[k][0] + edge[k + 1][0]) / 2, 0.98, ...edge[k + 1]);
        g.quadraticCurveTo(1.5 + (edge[k + 1][0] - 1.5) * 0.86, 0.2, 1.5, 0.12);
        g.fill();
      });
      oval(g, 1.5, 0.1, 0.06, 0.05, '#e8b83c');
      // somebody small has claimed it
      oval(g, 1.76, 2.62, 0.13, 0.1, '#d8472f');
      for (const k of [-1, 1]) {
        line(g, [[1.76 + k * 0.1, 2.58], [1.76 + k * 0.2, 2.48]], 0.035, '#d8472f');
        oval(g, 1.76 + k * 0.05, 2.53, 0.022, 0.03, LINE);
      }
    },
  },
  suitcase: {
    name: 'the suitcase', map: ['xxx', 'xxx'], paper: '#c89a5b',
    draw(g) {
      line(g, [[1.16, 0.3], [1.2, 0.12], [1.8, 0.12], [1.84, 0.3]], 0.1, '#4a2c1c');
      box(g, 0.14, 0.26, 2.72, 1.58, 0.2, '#8a4f2c');
      box(g, 0.14, 1.0, 2.72, 0.06, 0, '#5d3220');
      for (const x of [0.52, 2.24]) {
        box(g, x, 0.24, 0.24, 1.62, 0.03, '#5d3220');
        box(g, x - 0.05, 0.9, 0.34, 0.26, 0.04, '#e2b54a');
        box(g, x + 0.05, 0.98, 0.14, 0.1, 0.02, '#8a5a1c');
      }
      box(g, 1.0, 0.4, 0.6, 0.4, 0.05, '#2f6f86');
      words(g, 'FIKA', 1.3, 0.6, 0.25, '#fbf3e0', -0.08);
      oval(g, 1.84, 1.4, 0.27, 0.27, '#e8b83c');
      words(g, '71°N', 1.84, 1.4, 0.19, '#7a2a1c', 0.14);
      box(g, 0.96, 1.24, 0.5, 0.36, 0.04, '#f3ead6');
      words(g, 'ÖL', 1.21, 1.43, 0.24, '#3f7a56', 0.1);
      // a sock that did not make it
      line(g, [[0.9, 1.8], [0.88, 1.9]], 0.16, '#e4715f');
    },
  },
  fridge: {
    name: 'the fridge', map: ['xx', 'xx', 'xx'], paper: '#c98f86',
    draw(g) {
      for (const x of [0.4, 1.6]) box(g, x - 0.1, 2.76, 0.2, 0.14, 0.04, '#4a4245');
      box(g, 0.18, 0.14, 1.64, 2.66, 0.24, '#8cc6b4');
      box(g, 0.18, 0.92, 1.64, 0.06, 0, '#5f9786');
      box(g, 1.46, 0.42, 0.11, 0.38, 0.05, '#eef2ee');
      box(g, 1.46, 1.1, 0.11, 0.66, 0.05, '#eef2ee');
      line(g, [[0.32, 0.4], [0.32, 0.76]], 0.06, '#b9e2d4');
      line(g, [[0.32, 1.14], [0.32, 2.4]], 0.06, '#b9e2d4');
      box(g, 0.52, 1.16, 0.6, 0.62, 0.02, '#fbf6ea');
      // a drawing of the family car
      box(g, 0.62, 1.42, 0.4, 0.14, 0.05, '#c8322e');
      box(g, 0.7, 1.32, 0.22, 0.12, 0.04, '#c8322e');
      for (const x of [0.71, 0.93]) oval(g, x, 1.57, 0.05, 0.05, LINE);
      oval(g, 0.82, 1.17, 0.05, 0.05, '#e8b83c');
      box(g, 0.56, 1.98, 0.56, 0.26, 0.02, '#f0d083');
      words(g, 'MILK!', 0.84, 2.115, 0.19, '#7a2a1c', -0.05);
      oval(g, 0.66, 0.6, 0.1, 0.1, '#e4715f');
    },
  },
  cactus: {
    name: 'the cactus', map: ['.x', 'xx', '.x'], paper: '#efc79a',
    draw(g) {
      shape(g, [[1.14, 2.3], [1.86, 2.3], [1.74, 2.88], [1.26, 2.88]], '#c25e38');
      box(g, 1.08, 2.18, 0.84, 0.18, 0.04, '#d8744a');
      line(g, [[1.4, 1.62], [0.46, 1.66], [0.42, 1.2]], 0.3, '#4f8a4f');
      box(g, 1.18, 0.34, 0.64, 1.88, 0.31, '#4f8a4f');
      for (const x of [1.36, 1.5, 1.64]) line(g, [[x, 0.56], [x, 2.1]], 0.025, '#3c6f3f');
      for (const [x, y] of [[1.22, 0.8], [1.78, 0.72], [1.22, 1.34], [1.78, 1.5], [1.8, 1.96], [0.28, 1.3], [0.6, 1.28], [0.7, 1.8]]) for (const k of [-0.5, 0.5]) line(g, [[x, y], [x + (x > 1.5 || (x > 0.5 && x < 1) ? 0.1 : -0.1), y + k * 0.14]], 0.02, '#fbf3e0');
      for (let k = 0; k < 5; k++) oval(g, 1.5 + Math.cos((k / 5) * TAU) * 0.11, 0.3 + Math.sin((k / 5) * TAU) * 0.11, 0.085, 0.085, '#e4715f');
      oval(g, 1.5, 0.3, 0.07, 0.07, '#f0c948');
      for (const k of [-1, 1]) oval(g, 1.5 + k * 0.12, 1.02, 0.04, 0.05, LINE);
      line(g, [[1.4, 1.16], [1.5, 1.24], [1.6, 1.16]], 0.035, LINE);
    },
  },
};

/** Every piece: { id, name, w, h, cells: [[x, y], …], paper, draw(g) }. */
export const LUGGAGE = Object.fromEntries(
  Object.entries(LIST).map(([id, o]) => [id, { id, ...o, w: o.map[0].length, h: o.map.length, cells: o.map.flatMap((row, y) => [...row].flatMap((c, x) => (c === 'x' ? [[x, y]] : []))) }]),
);

/** The rim of a piece as corners, clockwise as you look at it (y down), drawn in by `inset`. */
function corners(cells, inset) {
  const has = new Set(cells.map(([x, y]) => `${x},${y}`));
  const next = new Map();
  for (const [x, y] of cells) {
    if (!has.has(`${x},${y - 1}`)) next.set(`${x},${y}>r`, [x + 1, y]);
    if (!has.has(`${x + 1},${y}`)) next.set(`${x + 1},${y}>d`, [x + 1, y + 1]);
    if (!has.has(`${x},${y + 1}`)) next.set(`${x + 1},${y + 1}>l`, [x, y + 1]);
    if (!has.has(`${x - 1},${y}`)) next.set(`${x},${y + 1}>u`, [x, y]);
  }
  const DIR = { r: [1, 0], d: [0, 1], l: [-1, 0], u: [0, -1] };
  const start = [...next.keys()][0];
  let key = start;
  const out = [];
  do {
    const dir = key.at(-1);
    const [x, y] = next.get(key);
    // a corner to the left comes first: two squares that only touch at a corner are not joined
    const turn = ['u', 'r', 'd', 'l'][(['r', 'd', 'l', 'u'].indexOf(dir)) % 4];
    const right = { r: 'd', d: 'l', l: 'u', u: 'r' }[dir];
    const to = [turn, dir, right].find((q) => next.has(`${x},${y}>${q}`));
    if (to !== dir) {
      // move the corner in: away from the outside of both edges
      const [a, b] = [DIR[dir], DIR[to]];
      out.push([x - (a[1] + b[1]) * inset, y + (a[0] + b[0]) * inset]);
    }
    key = `${x},${y}>${to}`;
  } while (key !== start);
  return out;
}
/** The same with its corners rounded: a closed line of points. */
export function pieceLine(id, { inset = 0.035, r = 0.17, n = 5 } = {}) {
  const pts = corners(LUGGAGE[id].cells, inset);
  return pts.flatMap((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const toward = (q) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [p[0] + ((q[0] - p[0]) / d) * r, p[1] + ((q[1] - p[1]) / d) * r];
    };
    const [s, e] = [toward(a), toward(b)];
    return Array.from({ length: n + 1 }, (_, k) => {
      const t = k / n;
      return [0, 1].map((c) => s[c] * (1 - t) ** 2 + 2 * p[c] * t * (1 - t) + e[c] * t * t);
    });
  });
}
const lines = {};
export function piecePath(g, id) {
  const pts = (lines[id] ||= pieceLine(id));
  g.beginPath();
  pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y));
  g.closePath();
}
/** The whole piece, its top left corner at the pen's origin, one square = `s`. */
export function paintPiece(g, id, s, { rim = true } = {}) {
  const o = LUGGAGE[id];
  g.save();
  g.scale(s, s);
  piecePath(g, id);
  g.fillStyle = o.paper;
  g.fill();
  g.save();
  g.clip();
  o.draw(g);
  if (rim) {
    // the light catches the upper edge, and the lower one is in the shade
    g.lineWidth = 0.09;
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.translate(0, 0.035);
    piecePath(g, id);
    g.stroke();
    g.strokeStyle = 'rgba(40,15,5,.28)';
    g.translate(0, -0.07);
    piecePath(g, id);
    g.stroke();
  }
  g.restore();
  g.lineWidth = 0.05;
  g.lineJoin = 'round';
  g.strokeStyle = LINE;
  piecePath(g, id);
  g.stroke();
  g.restore();
}

/** Where a piece lies: its squares when its top left corner is at (x, y). */
export const squares = (id, x, y) => LUGGAGE[id].cells.map(([a, b]) => [x + a, y + b]);
/** Does this fit in a boot of w × h, with nothing on top of anything else? put: [[id, x, y], …] */
export function fits(put, w, h) {
  const taken = new Set();
  for (const [id, x, y] of put) {
    if (!LUGGAGE[id] || !Number.isInteger(x) || !Number.isInteger(y)) return false;
    for (const [a, b] of squares(id, x, y)) {
      if (a < 0 || b < 0 || a >= w || b >= h || taken.has(b * w + a)) return false;
      taken.add(b * w + a);
    }
  }
  return true;
}
