// Everything in the town that is drawn rather than modelled: what you see through the
// windows, the shop displays and their signs, clock faces, doors, banners and the icons on
// the spaces. A look can pass its own version of any of them (`own`), drawn in its own hand.
//
// Each picture is a function (g, w, h, C) that fills a canvas of w × h pixels; C is the
// look's palette.

const TAU = Math.PI * 2;
export const SHOPS = ['BAGERI', 'BÖCKER', 'KAFFE', 'BLOMMOR', 'LEKSAKER', 'URMAKARE', 'GARN', 'CYKLAR', 'KONDITORI', 'TE & CHOKLAD'];
const SERIF = "Georgia, 'Liberation Serif', 'Times New Roman', serif";
const SANS = "Saira, 'Liberation Sans', system-ui, sans-serif";

export const rect = (g, x, y, w, h, c) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};
export const circle = (g, x, y, r, c) => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};
export const shape = (g, c, ...pts) => {
  g.fillStyle = c;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
};
export const starShape = (g, x, y, R, r, n, c, a0 = -Math.PI / 2) => {
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = a0 + (i / (n * 2)) * TAU;
    const q = i % 2 ? r : R;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
};
/** Letters set to fill a box, spaced out by `track` pixels. */
export const lettering = (g, text, x, y, w, h, color, { font = SERIF, weight = 700, track = 0, style = '' } = {}) => {
  let size = h;
  const set = () => {
    g.font = `${style} ${weight} ${size}px ${font}`;
    if ('letterSpacing' in g) g.letterSpacing = `${track * (size / h)}px`;
    return g.measureText(text).width;
  };
  while (set() > w && size > 6) size -= 1;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x + (track * (size / h)) / 2, y + size * 0.04);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  return size;
};

// ----------------------------------------------------------------------------- windows
/** The warm light of a room: brightest where the lamp is, deeper towards the floor. */
const room = (g, w, h, C, lx = 0.5, ly = 0.3) => {
  const [a, b, c] = C.room;
  const r = g.createRadialGradient(w * lx, h * ly, 0, w * lx, h * ly, h * 0.95);
  r.addColorStop(0, a);
  r.addColorStop(0.45, b);
  r.addColorStop(1, c);
  g.fillStyle = r;
  g.fillRect(0, 0, w, h);
};
const curtains = (g, w, h, c, open = 0.26) => {
  g.fillStyle = c;
  for (const s of [0, 1]) {
    g.beginPath();
    const X = (t) => (s ? w - t * w : t * w);
    g.moveTo(X(0), 0);
    g.lineTo(X(open + 0.16), 0);
    g.bezierCurveTo(X(open + 0.12), h * 0.32, X(open - 0.02), h * 0.44, X(open * 0.55), h * 0.6);
    g.bezierCurveTo(X(open * 0.7), h * 0.75, X(open * 0.72), h * 0.9, X(open * 0.76), h);
    g.lineTo(X(0), h);
    g.closePath();
    g.fill();
  }
};
/** Glazing bars. */
const bars = (g, w, h, c, { across = [0.36], t = 0.07 } = {}) => {
  const b = Math.max(2, w * t);
  rect(g, w / 2 - b / 2, 0, b, h, c);
  for (const y of across) rect(g, 0, h * y - b / 2, w, b, c);
};
const plant = (g, x, y, s, C) => {
  shape(g, C.deep, [x - s * 0.5, y], [x + s * 0.5, y], [x + s * 0.38, y + s * 0.8], [x - s * 0.38, y + s * 0.8]);
  g.strokeStyle = C.deep;
  g.lineWidth = s * 0.16;
  g.lineCap = 'round';
  for (const a of [-1.1, -0.55, 0, 0.55, 1.1]) {
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.sin(a) * s * 0.6, y - s * 0.9, x + Math.sin(a) * s * 1.35, y - Math.cos(a) * s * 1.3);
    g.stroke();
  }
};
/** The seven-armed electric candlestick that stands in every other Swedish window at Christmas. */
const candlestick = (g, w, h, C) => {
  const y0 = h * 0.93;
  g.strokeStyle = C.deep;
  g.lineWidth = w * 0.05;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(w * 0.12, y0);
  g.lineTo(w * 0.5, h * 0.56);
  g.lineTo(w * 0.88, y0);
  g.stroke();
  rect(g, w * 0.08, y0 - h * 0.01, w * 0.84, h * 0.05, C.deep);
  for (let i = 0; i < 7; i++) {
    const x = w * (0.17 + i * 0.11);
    const y = y0 - (3 - Math.abs(i - 3)) * h * 0.105 - h * 0.02;
    rect(g, x - w * 0.02, y - h * 0.09, w * 0.04, h * 0.1, '#fff6df');
    const r = g.createRadialGradient(x, y - h * 0.115, 0, x, y - h * 0.115, w * 0.1);
    r.addColorStop(0, '#ffffff');
    r.addColorStop(0.35, 'rgba(255,238,180,.95)');
    r.addColorStop(1, 'rgba(255,210,120,0)');
    g.fillStyle = r;
    g.fillRect(x - w * 0.1, y - h * 0.2, w * 0.2, h * 0.17);
  }
};

const WINDOWS = {
  // drawn curtains and a table lamp
  win0(g, w, h, C) {
    room(g, w, h, C, 0.5, 0.45);
    curtains(g, w, h, C.curtain, 0.24);
    shape(g, C.lampshade, [w * 0.4, h * 0.56], [w * 0.6, h * 0.56], [w * 0.68, h * 0.74], [w * 0.32, h * 0.74]);
    rect(g, w * 0.485, h * 0.74, w * 0.03, h * 0.2, C.deep);
    bars(g, w, h, C.trim);
  },
  // an advent star
  win1(g, w, h, C) {
    room(g, w, h, C, 0.5, 0.48);
    curtains(g, w, h, C.curtain, 0.14);
    rect(g, w * 0.49, 0, w * 0.02, h * 0.4, C.deep);
    starShape(g, w * 0.5, h * 0.52, w * 0.34, w * 0.15, 7, C.star[0]);
    starShape(g, w * 0.5, h * 0.52, w * 0.21, w * 0.09, 7, C.star[1]);
    bars(g, w, h, C.trim, { across: [0.24] });
  },
  // the electric candlestick
  win2(g, w, h, C) {
    room(g, w, h, C, 0.5, 0.2);
    curtains(g, w, h, C.curtain, 0.12);
    candlestick(g, w, h, C);
    bars(g, w, h, C.trim, { across: [0.3], t: 0.06 });
  },
  // plants on the sill
  win3(g, w, h, C) {
    room(g, w, h, C, 0.45, 0.2);
    curtains(g, w, h, C.curtain2, 0.2);
    plant(g, w * 0.3, h * 0.84, w * 0.18, C);
    plant(g, w * 0.7, h * 0.86, w * 0.15, C);
    bars(g, w, h, C.trim);
  },
  // a blind pulled half down, a picture on the wall
  win4(g, w, h, C) {
    room(g, w, h, C, 0.6, 0.6);
    rect(g, w * 0.58, h * 0.52, w * 0.24, h * 0.2, C.deep);
    rect(g, w * 0.61, h * 0.545, w * 0.18, h * 0.15, C.curtain2);
    rect(g, 0, 0, w, h * 0.3, C.curtain);
    rect(g, 0, h * 0.28, w, h * 0.025, C.lampshade);
    bars(g, w, h, C.trim, { across: [0.5] });
  },
  // a lit Christmas tree inside
  win5(g, w, h, C) {
    room(g, w, h, C, 0.5, 0.35);
    curtains(g, w, h, C.curtain2, 0.13);
    for (let k = 0; k < 3; k++) shape(g, C.roomTree, [w * 0.5, h * (0.3 + k * 0.17)], [w * (0.68 + k * 0.06), h * (0.58 + k * 0.17)], [w * (0.32 - k * 0.06), h * (0.58 + k * 0.17)]);
    for (const [x, y] of [[0.5, 0.45], [0.42, 0.58], [0.58, 0.62], [0.5, 0.72], [0.36, 0.76], [0.64, 0.8], [0.48, 0.86]]) circle(g, w * x, h * y, w * 0.035, '#fff3c4');
    starShape(g, w * 0.5, h * 0.29, w * 0.08, w * 0.035, 5, '#fff3c4');
    bars(g, w, h, C.trim, { across: [0.24] });
  },
  // nobody home: the glass mirrors the evening sky
  dark(g, w, h, C) {
    const r = g.createLinearGradient(0, 0, w * 0.4, h);
    r.addColorStop(0, C.glass[0]);
    r.addColorStop(1, C.glass[1]);
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
    curtains(g, w, h, C.glass[2], 0.18);
    bars(g, w, h, C.trim);
  },
};

// ----------------------------------------------------------------------------- shops
/** Shelves along the back of a shop. Returns their heights. */
const shelves = (g, w, h, C, ys, inset = 0) => {
  for (const y of ys) rect(g, w * inset, h * y, w * (1 - inset * 2), h * 0.035, C.shelf);
  return ys.map((y) => h * y);
};
const SHOP = {
  BAGERI(g, w, h, C) {
    const ys = shelves(g, w, h, C, [0.42, 0.68, 0.94]);
    ys.forEach((y, r) => {
      for (let i = 0; i < 9; i++) {
        const x = w * (0.07 + i * 0.108);
        const k = (i + r) % 3;
        g.fillStyle = C.bread[(i * 2 + r) % C.bread.length];
        g.beginPath();
        if (k === 0) g.ellipse(x, y - h * 0.05, w * 0.045, h * 0.07, 0, Math.PI, 0);
        else if (k === 1) g.ellipse(x, y - h * 0.055, w * 0.028, h * 0.06, 0, 0, TAU);
        else g.roundRect(x - w * 0.02, y - h * 0.17, w * 0.04, h * 0.17, w * 0.018);
        g.fill();
        if (k === 0) for (let j = -1; j <= 1; j++) rect(g, x + j * w * 0.018, y - h * 0.09, w * 0.005, h * 0.05, C.shelf);
      }
    });
  },
  'BÖCKER'(g, w, h, C) {
    const ys = shelves(g, w, h, C, [0.38, 0.66, 0.94]);
    ys.forEach((y, r) => {
      let x = w * 0.03;
      let i = r * 5;
      while (x < w * 0.95) {
        const bw = w * (0.012 + ((i * 7) % 5) * 0.004);
        const bh = h * (0.15 + ((i * 11) % 6) * 0.014);
        if (i % 9 !== 4) rect(g, x, y - bh, bw, bh, C.goods[(i * 3) % C.goods.length]);
        x += bw + w * (i % 9 === 4 ? 0.025 : 0.003);
        i++;
      }
    });
  },
  KAFFE(g, w, h, C) {
    for (const x of [0.2, 0.5, 0.8]) {
      rect(g, w * x - 1.5, 0, 3, h * 0.16, C.deep);
      shape(g, C.goods[0], [w * (x - 0.02), h * 0.15], [w * (x + 0.02), h * 0.15], [w * (x + 0.055), h * 0.29], [w * (x - 0.055), h * 0.29]);
      circle(g, w * x, h * 0.31, h * 0.035, '#fff6da');
    }
    for (const [x, s] of [[0.15, 1], [0.42, 1], [0.7, 1], [0.92, 1]]) {
      rect(g, w * (x - 0.075), h * 0.7, w * 0.15 * s, h * 0.035, C.shelf);
      rect(g, w * x - 3, h * 0.72, 6, h * 0.28, C.deep);
      for (const d of [-0.035, 0.03]) {
        g.fillStyle = C.trim;
        g.beginPath();
        g.roundRect(w * (x + d) - h * 0.04, h * 0.61, h * 0.08, h * 0.09, [0, 0, h * 0.03, h * 0.03]);
        g.fill();
      }
    }
  },
  BLOMMOR(g, w, h, C) {
    rect(g, 0, h * 0.9, w, h * 0.1, C.shelf);
    for (let i = 0; i < 9; i++) {
      const x = w * (0.07 + i * 0.108);
      const t = h * (i % 2 ? 0.6 : 0.68);
      shape(g, i % 2 ? C.goods[4] : C.trim, [x - w * 0.034, t], [x + w * 0.034, t], [x + w * 0.026, h * 0.92], [x - w * 0.026, h * 0.92]);
      for (let k = 0; k < 9; k++) {
        const a = -Math.PI * (0.12 + (k / 8) * 0.76);
        const d = h * (0.14 + (k % 3) * 0.05);
        circle(g, x + Math.cos(a) * d * 0.62, t + Math.sin(a) * d, h * 0.045, k % 3 === 1 ? C.fir : C.flowers[(i + (k % 2)) % C.flowers.length]);
      }
    }
  },
  LEKSAKER(g, w, h, C) {
    shelves(g, w, h, C, [0.5, 0.94]);
    const y = h * 0.94;
    // building blocks, a bear, a drum, a rocking horse shape, balls
    for (const [x, yy, c] of [[0.06, 0, 0], [0.115, 0, 3], [0.088, 1, 2]]) rect(g, w * x, y - h * 0.11 * (yy + 1), h * 0.1, h * 0.1, C.goods[c]);
    circle(g, w * 0.27, y - h * 0.1, h * 0.1, C.bread[1]);
    circle(g, w * 0.27, y - h * 0.25, h * 0.075, C.bread[1]);
    for (const s of [-1, 1]) circle(g, w * 0.27 + s * h * 0.06, y - h * 0.31, h * 0.03, C.bread[1]);
    rect(g, w * 0.4, y - h * 0.16, w * 0.1, h * 0.16, C.goods[0]);
    rect(g, w * 0.4, y - h * 0.16, w * 0.1, h * 0.03, C.trim);
    rect(g, w * 0.4, y - h * 0.03, w * 0.1, h * 0.03, C.trim);
    circle(g, w * 0.6, y - h * 0.08, h * 0.08, C.goods[2]);
    for (let k = 0; k < 3; k++) shape(g, C.fir, [w * 0.74, y - h * (0.36 - k * 0.07)], [w * (0.77 + k * 0.012), y - h * (0.22 - k * 0.08)], [w * (0.71 - k * 0.012), y - h * (0.22 - k * 0.08)]);
    // a train on the shelf
    const t = h * 0.5;
    for (let k = 0; k < 4; k++) {
      const x = w * (0.2 + k * 0.12);
      rect(g, x, t - h * 0.12, w * 0.1, h * 0.09, C.goods[k]);
      if (k === 0) rect(g, x + w * 0.06, t - h * 0.2, w * 0.035, h * 0.1, C.goods[1]);
      for (const d of [0.02, 0.08]) circle(g, x + w * d, t - h * 0.025, h * 0.028, C.deep);
    }
    circle(g, w * 0.88, t - h * 0.09, h * 0.09, C.goods[3]);
    rect(g, w * 0.86, y - h * 0.22, w * 0.07, h * 0.22, C.goods[5]);
  },
  URMAKARE(g, w, h, C) {
    for (let i = 0; i < 6; i++) {
      const x = w * (0.1 + i * 0.16);
      const y = h * (i % 2 ? 0.3 : 0.38);
      circle(g, x, y, h * 0.13, C.goods[i % 4]);
      circle(g, x, y, h * 0.1, '#fff4d8');
      g.strokeStyle = C.deep;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x, y - h * 0.075);
      g.lineTo(x, y);
      g.lineTo(x + h * 0.05 * (i % 3 ? 1 : -1), y + h * 0.02);
      g.stroke();
    }
    for (const x of [0.2, 0.52, 0.84]) {
      rect(g, w * (x - 0.03), h * 0.58, w * 0.06, h * 0.42, C.shelf);
      circle(g, w * x, h * 0.68, h * 0.055, '#fff4d8');
      circle(g, w * x, h * 0.88, h * 0.025, C.gold);
    }
  },
  GARN(g, w, h, C) {
    const ys = shelves(g, w, h, C, [0.38, 0.66, 0.94]);
    ys.forEach((y, r) => {
      for (let i = 0; i < 10; i++) {
        const x = w * (0.055 + i * 0.099);
        const c = C.goods[(i + r * 4) % C.goods.length];
        circle(g, x, y - h * 0.08, h * 0.08, c);
        g.strokeStyle = 'rgba(255,255,255,.35)';
        g.lineWidth = 2;
        for (const a of [0.4, 1.0]) {
          g.beginPath();
          g.ellipse(x, y - h * 0.08, h * 0.07, h * 0.03, a, 0, Math.PI);
          g.stroke();
        }
      }
    });
  },
  CYKLAR(g, w, h, C) {
    g.lineWidth = h * 0.024;
    for (const [x, c, s] of [[0.27, C.goods[0], 1], [0.73, C.goods[1], 1]]) {
      const r = h * 0.2;
      const y = h * 0.74;
      const X = (v) => w * x + v * r * s;
      g.strokeStyle = C.deep;
      for (const v of [-1.35, 1.35]) {
        g.beginPath();
        g.arc(X(v), y, r, 0, TAU);
        g.stroke();
      }
      g.strokeStyle = c;
      g.beginPath();
      g.moveTo(X(-1.35), y);
      g.lineTo(X(-0.45), y - r * 1.4);
      g.lineTo(X(0.95), y - r * 1.4);
      g.lineTo(X(0), y);
      g.closePath();
      g.moveTo(X(-0.55), y - r * 1.75);
      g.lineTo(X(0), y);
      g.moveTo(X(1.35), y);
      g.lineTo(X(0.85), y - r * 1.95);
      g.lineTo(X(0.55), y - r * 1.95);
      g.stroke();
    }
    rect(g, 0, h * 0.95, w, h * 0.05, C.shelf);
  },
  KONDITORI(g, w, h, C) {
    const ys = shelves(g, w, h, C, [0.48, 0.94]);
    ys.forEach((y, r) => {
      for (let i = 0; i < 6; i++) {
        const x = w * (0.1 + i * 0.16);
        const c = C.cakes[(i + r) % C.cakes.length];
        rect(g, x - 2, y - h * 0.06, 4, h * 0.06, C.trim);
        rect(g, x - w * 0.05, y - h * 0.075, w * 0.1, h * 0.02, C.trim);
        const n = 1 + ((i + r) % 3);
        for (let k = 0; k < n; k++) {
          const cw = w * (0.08 - k * 0.022);
          rect(g, x - cw / 2, y - h * (0.165 + k * 0.08), cw, h * 0.09, k % 2 ? C.trim : c);
          rect(g, x - cw / 2, y - h * (0.165 + k * 0.08), cw, h * 0.018, '#fff8ea');
        }
        circle(g, x, y - h * (0.175 + (n - 1) * 0.08) - h * 0.012, h * 0.025, C.goods[0]);
      }
    });
  },
  'TE & CHOKLAD'(g, w, h, C) {
    const ys = shelves(g, w, h, C, [0.38, 0.66, 0.94]);
    ys.forEach((y, r) => {
      for (let i = 0; i < 9; i++) {
        const x = w * (0.035 + i * 0.106);
        const c = C.goods[(i * 2 + r) % C.goods.length];
        rect(g, x, y - h * 0.17, w * 0.075, h * 0.17, c);
        rect(g, x, y - h * 0.12, w * 0.075, h * 0.06, '#fff1d2');
        rect(g, x + w * 0.01, y - h * 0.19, w * 0.055, h * 0.03, C.gold);
      }
    });
  },
};
const shopWindow = (name) => (g, w, h, C) => {
  room(g, w, h, C, 0.5, 0.12);
  SHOP[name](g, w, h, C);
  // garland along the top with small lights
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const y = h * (0.04 + 0.07 * Math.abs(Math.sin(t * Math.PI * 4)));
    circle(g, w * t, y, h * 0.035, C.fir);
    if (i % 4 === 2) circle(g, w * t, y + h * 0.02, h * 0.018, '#fff6d6');
  }
  const n = Math.max(2, Math.round(w / h / 0.62));
  for (let i = 1; i < n; i++) rect(g, (i / n) * w - 4, 0, 8, h, C.trim);
};

// ----------------------------------------------------------------------------- the rest
const REST = {
  shopdoor(g, w, h, C) {
    rect(g, 0, 0, w, h, C.deep);
    g.save();
    g.beginPath();
    g.rect(w * 0.13, h * 0.07, w * 0.74, h * 0.62);
    g.clip();
    room(g, w, h, C, 0.5, 0.2);
    curtains(g, w, h * 0.72, C.curtain, 0.2);
    g.restore();
    rect(g, w * 0.13, h * 0.76, w * 0.74, h * 0.17, 'rgba(255,255,255,.08)');
    circle(g, w * 0.84, h * 0.73, w * 0.035, C.gold);
    rect(g, w * 0.32, h * 0.36, w * 0.36, h * 0.1, C.trim);
    lettering(g, 'ÖPPET', w * 0.5, h * 0.412, w * 0.3, h * 0.06, C.brand, { font: SANS, weight: 800 });
  },
  clock(g, w, h, C) {
    const c = w / 2;
    circle(g, c, c, c, C.clockFace);
    g.strokeStyle = C.brand;
    g.lineWidth = w * 0.02;
    g.beginPath();
    g.arc(c, c, c * 0.92, 0, TAU);
    g.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      g.save();
      g.translate(c, c);
      g.rotate(a);
      rect(g, -(i % 5 ? 1.2 : w * 0.016), -c * 0.86, i % 5 ? 2.4 : w * 0.032, i % 5 ? c * 0.05 : c * 0.17, C.ink);
      g.restore();
    }
    circle(g, c, c, w * 0.035, C.brand);
  },
  portal(g, w, h, C) {
    const stone = [C.stoneLight, C.stone, C.stoneLight, C.stone];
    const arch = (k, col) => {
      g.fillStyle = col;
      const x0 = w * k;
      const x1 = w - w * k;
      const yS = h * 0.42;
      const top = h * (0.02 + k * 0.62);
      g.beginPath();
      g.moveTo(x0, h);
      g.lineTo(x0, yS);
      g.quadraticCurveTo(x0, top + h * 0.12, w / 2, top);
      g.quadraticCurveTo(x1, top + h * 0.12, x1, yS);
      g.lineTo(x1, h);
      g.closePath();
      g.fill();
    };
    rect(g, 0, 0, w, h, C.stoneLight);
    stone.forEach((s, i) => arch(0.03 + i * 0.05, s));
    arch(0.22, C.room[1]);
    // the doors stand ajar: warm light between them
    rect(g, w * 0.24, h * 0.44, w * 0.21, h * 0.56, C.doorWood);
    rect(g, w * 0.55, h * 0.44, w * 0.21, h * 0.56, C.doorWood);
    rect(g, w * 0.455, h * 0.44, w * 0.09, h * 0.56, C.room[0]);
    for (const x of [0.27, 0.36, 0.58, 0.67]) for (let k = 0; k < 3; k++) rect(g, w * x, h * (0.48 + k * 0.17), w * 0.065, h * 0.13, 'rgba(0,0,0,.18)');
  },
  lancet(g, w, h, C) {
    room(g, w, h, C, 0.5, 0.4);
    // stained glass: a loose mosaic of warm panes
    const cols = C.glassArt;
    const nx = 4;
    const ny = Math.round((nx * h) / w / 1.5);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = (i * 7 + j * 5 + ((i * j) % 3)) % cols.length;
        g.globalAlpha = 0.75;
        rect(g, (i / nx) * w + 1.5, (j / ny) * h + 1.5, w / nx - 3, h / ny - 3, cols[k]);
        g.globalAlpha = 1;
      }
    rect(g, w * 0.465, 0, w * 0.07, h, C.stone);
    for (const y of [0.4, 0.66]) rect(g, 0, h * y, w, h * 0.018, C.stone);
  },
  rose(g, w, h, C) {
    const c = w / 2;
    circle(g, c, c, c, C.stone);
    const cols = C.glassArt;
    for (const [n, r0, r1, off] of [[12, 0.6, 0.93, 0], [12, 0.33, 0.55, 0.5], [6, 0.08, 0.28, 0]])
      for (let i = 0; i < n; i++) {
        const a0 = ((i + 0.08 + off) / n) * TAU;
        const a1 = ((i + 0.92 + off) / n) * TAU;
        g.fillStyle = cols[(i * 2 + n) % cols.length];
        g.beginPath();
        g.arc(c, c, c * r1, a0, a1);
        g.arc(c, c, c * r0, a1, a0, true);
        g.closePath();
        g.fill();
      }
  },
  louvre(g, w, h, C) {
    rect(g, 0, 0, w, h, C.deep);
    for (let k = 0; k < 9; k++) {
      rect(g, 0, h * (0.06 + k * 0.105), w, h * 0.05, C.louvre);
      rect(g, 0, h * (0.11 + k * 0.105), w, h * 0.022, C.room[2]);
    }
    rect(g, w * 0.46, 0, w * 0.08, h, C.stone);
  },
  garage(g, w, h, C) {
    const l = g.createLinearGradient(0, 0, 0, h);
    l.addColorStop(0, C.room[0]);
    l.addColorStop(0.5, C.room[1]);
    l.addColorStop(1, C.room[2]);
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
    rect(g, 0, 0, w, h * 0.06, '#fff8e0');
    // tool wall, tyre rack and bench
    rect(g, w * 0.06, h * 0.22, w * 0.3, h * 0.3, C.shelf);
    g.strokeStyle = C.trim;
    g.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(w * (0.09 + i * 0.045), h * 0.28);
      g.lineTo(w * (0.09 + i * 0.045), h * (0.36 + (i % 3) * 0.04));
      g.stroke();
    }
    rect(g, w * 0.05, h * 0.66, w * 0.33, h * 0.05, C.deep);
    for (const x of [0.07, 0.34]) rect(g, w * x, h * 0.7, w * 0.02, h * 0.3, C.deep);
    rect(g, w * 0.1, h * 0.55, w * 0.1, h * 0.11, C.goods[0]);
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 3; i++) {
        circle(g, w * (0.7 + i * 0.1), h * (0.34 + k * 0.25), h * 0.11, C.deep);
        circle(g, w * (0.7 + i * 0.1), h * (0.34 + k * 0.25), h * 0.05, C.goods[(k + i) % 3]);
      }
  },
  depa(g, w, h, C) {
    rect(g, 0, 0, w, h, C.brand);
    lettering(g, 'DEPÅ', w / 2, h / 2, w * 0.7, h * 0.74, C.signInk, { font: SANS, weight: 800, track: h * 0.2 });
  },
  start(g, w, h, C) {
    rect(g, 0, 0, w, h, C.brand);
    lettering(g, 'RALLYPARTY', w / 2, h / 2, w * 0.92, h * 0.86, C.signInk, { font: SANS, weight: 800, style: 'italic', track: h * 0.06 });
  },
  banner(g, w, h, C) {
    rect(g, 0, 0, w, h, C.brand);
    lettering(g, `GOTT NYTT ÅR ${C.year}`, w / 2, h / 2, w * 0.84, h * 0.66, C.signInk, { font: SANS, weight: 800, track: h * 0.12 });
    for (const x of [0.04, 0.96]) starShape(g, w * x, h * 0.5, h * 0.3, h * 0.13, 5, C.gold);
  },
};
const signBoard = (name) => (g, w, h, C) => {
  rect(g, 0, 0, w, h, C.signBoard);
  g.strokeStyle = C.gold;
  g.lineWidth = h * 0.05;
  g.strokeRect(h * 0.1, h * 0.1, w - h * 0.2, h * 0.8);
  lettering(g, name, w / 2, h / 2, w * 0.86, h * 0.62, C.signGold, { track: h * 0.16 });
};
const doorPic = (color) => (g, w, h, C) => {
  rect(g, 0, 0, w, h, color);
  // fanlight over the door
  g.save();
  g.beginPath();
  g.rect(w * 0.08, h * 0.03, w * 0.84, h * 0.16);
  g.clip();
  room(g, w, h * 0.3, C, 0.5, 0.4);
  g.restore();
  rect(g, w * 0.48, h * 0.03, w * 0.04, h * 0.16, color);
  rect(g, 0, h * 0.19, w, h * 0.025, 'rgba(255,255,255,.3)');
  for (const x of [0.12, 0.54])
    for (const [y, hh] of [[0.27, 0.28], [0.61, 0.31]]) {
      rect(g, w * x, h * y, w * 0.34, h * hh, 'rgba(0,0,0,.22)');
      rect(g, w * (x + 0.03), h * (y + 0.018), w * 0.28, h * (hh - 0.036), color);
      rect(g, w * (x + 0.03), h * (y + 0.018), w * 0.28, h * (hh - 0.036), 'rgba(255,255,255,.09)');
    }
  circle(g, w * 0.5, h * 0.585, w * 0.04, C.gold);
};
const numberPlate = (n) => (g, w, h, C) => {
  rect(g, 0, 0, w, h, C.brand);
  circle(g, w / 2, h / 2, w * 0.44, C.signInk);
  lettering(g, String(n), w / 2, h / 2, w * 0.6, h * 0.62, C.brand, { font: SANS, weight: 800 });
};

// ----------------------------------------------------------------------------- the spaces
/** The symbol of a space, in one colour (a second for details), centred on a 256 px square. */
export function padIcon(g, type, w, C, fg, bg) {
  const c = w / 2;
  const u = w / 256;
  g.save();
  g.fillStyle = g.strokeStyle = fg;
  g.lineJoin = g.lineCap = 'round';
  if (type === 'boost') {
    g.beginPath();
    g.roundRect(c - 17 * u, c - 68 * u, 34 * u, 136 * u, 12 * u);
    g.roundRect(c - 68 * u, c - 17 * u, 136 * u, 34 * u, 12 * u);
    g.fill();
  } else if (type === 'penalty') {
    g.beginPath();
    g.roundRect(c - 68 * u, c - 18 * u, 136 * u, 36 * u, 12 * u);
    g.fill();
  } else if (type === 'hazard') {
    g.beginPath();
    g.roundRect(c - 17 * u, c - 76 * u, 34 * u, 96 * u, 14 * u);
    g.fill();
    circle(g, c, c + 56 * u, 20 * u, fg);
  } else if (type === 'radio') {
    lettering(g, '?', c, c + 8 * u, w, 178 * u, fg, { font: SANS, weight: 800 });
  } else if (type === 'drs') {
    g.lineWidth = 30 * u;
    for (const x of [-36, 32]) {
      g.beginPath();
      g.moveTo(c + (x - 22) * u, c - 52 * u);
      g.lineTo(c + (x + 26) * u, c);
      g.lineTo(c + (x - 22) * u, c + 52 * u);
      g.stroke();
    }
  } else if (type === 'quiz') {
    // Boten Anna's head
    g.beginPath();
    g.roundRect(c - 64 * u, c - 36 * u, 128 * u, 98 * u, 28 * u);
    g.fill();
    g.fillRect(c - 6 * u, c - 72 * u, 12 * u, 40 * u);
    circle(g, c, c - 76 * u, 15 * u, fg);
    for (const x of [-28, 28]) circle(g, c + x * u, c + 6 * u, 17 * u, bg);
    rect(g, c - 25 * u, c + 38 * u, 50 * u, 9 * u, bg);
  }
  g.restore();
}
export const chequer = (g, w, h, n, a, b) => {
  const s = w / n;
  for (let y = 0; y * s < h; y++) for (let x = 0; x < n; x++) rect(g, x * s, y * s, s + 0.5, s + 0.5, (x + y) % 2 ? a : b);
};
const padPic = (type) => (g, w, h, C) => {
  const [bg, fg] = C.pads[type];
  if (type === 'start') return chequer(g, w, h, 6, fg, bg);
  rect(g, 0, 0, w, h, bg);
  padIcon(g, type, w, C, fg, bg);
};

export const PADS = ['start', 'boost', 'penalty', 'radio', 'hazard', 'drs', 'quiz'];

/** Draw every picture the town uses into the atlas. own: a look's own versions, by key. */
export function drawPictures(atlas, C, own = {}, want = () => true) {
  const list = [];
  const put = (key, w, h, fn) => want(key) && list.push({ key, w, h, fn: own[key] || own[key.split(':')[0]]?.(key.split(':')[1]) || fn });
  for (const [k, fn] of Object.entries(WINDOWS)) put(k, 120, 184, fn);
  for (const s of SHOPS) {
    put(`shop:${s}`, 480, 236, shopWindow(s));
    put(`sign:${s}`, 510, 60, signBoard(s));
  }
  put('shopdoor', 132, 256, REST.shopdoor);
  put('clock', 256, 256, REST.clock);
  put('portal', 256, 400, REST.portal);
  put('lancet', 108, 260, REST.lancet);
  put('louvre', 72, 256, REST.louvre);
  put('rose', 256, 256, REST.rose);
  put('garage', 384, 176, REST.garage);
  put('depa', 384, 64, REST.depa);
  put('start', 640, 80, REST.start);
  put('banner', 900, 72, REST.banner);
  for (const c of C.doors) put(`door:${c}`, 112, 220, doorPic(c));
  for (let k = 1; k <= 6; k++) put(`num${k}`, 72, 72, numberPlate(k));
  for (const t of PADS) put(`pad:${t}`, 256, 256, padPic(t));
  put('case', 96, 288, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h);
    l.addColorStop(0, C.room[1]);
    l.addColorStop(0.55, C.room[0]);
    l.addColorStop(1, C.room[2]);
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,40,20,.18)';
    for (let k = 0; k < 4; k++) g.fillRect((k + 0.5) * (w / 4) - 1, 0, 2, h);
  });
  put('chequer', 512, 96, (g, w, h) => chequer(g, w, h, 16, C.pads.start[0], C.pads.start[1]));
  if (own.plate) put('plate', 1000, 96, own.plate);
  if (own.cane) put('cane', 64, 64, own.cane);
  // tallest first, so the rows pack tightly
  list.sort((a, b) => b.h - a.h || b.w - a.w);
  for (const { key, w, h, fn } of list) atlas.add(key, w, h, (g) => fn(g, w, h, C));
  return atlas;
}
