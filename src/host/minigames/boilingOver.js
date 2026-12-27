import * as THREE from 'three';
import { chipsHud, makeConfetti, makeParticles, makePops, makeShake, rankBy } from './common.js';
import { createCar, makeLabel } from '../world/car.js';
import { createAnna } from '../world/anna.js';
import { esc } from '../hud.js';
import { BRASS, CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { wobble } from '../world/model/props.js';
import { noise, smooth } from '../world/nye/util.js';

/**
 * Boiling Over: breakfast in bed, seen from the pillow. A kettle has been stuck to somebody's roof with
 * jam, and it is coming to the boil: bump into another car and the kettle is theirs. Whoever wears it
 * when it goes off lands head first in the porridge, and comes back as a wasp.
 */

const [X, Z] = [11.5, 6.9]; // half the tray
const R = 0.9; // a car
const TAU = Math.PI * 2;
const LAST = 2; // the last seconds of a kettle: everything rattles
/** What is for breakfast: round things have a radius, the toast has sides. */
const FOOD = [
  { kind: 'cup', x: -7.0, z: -2.6, r: 1.72 },
  { kind: 'toast', x: -6.3, z: 3.5, w: 3.1, d: 2.3, ry: 0.22 },
  { kind: 'egg', x: 0.5, z: 0.1, r: 0.95 },
  { kind: 'jam', x: 6.6, z: -2.8, r: 1.3 },
  { kind: 'vase', x: 7.3, z: 3.2, r: 0.85 },
];
const BUTTER = { x: 2.7, z: 4.5, r: 1.2, slick: 'butter' };
const SPILT = { x: 2.6, z: -4.6, r: 1.15, slick: 'jam' };
const BOWL = [0, -11]; // of porridge, behind the tray
const LEGS = 6.1; // how far to either side your legs are
const TEA = [11.4, -9.6]; // where Anna brews
const CAT = [15.9, -0.6];

// lab:tuning:start
const TUNING = {
  speed: 8,
  turn: 9.5,
  chase: 1.17, // how much faster whoever has the kettle is
  panic: 1.12, // …and again in the last seconds
  fuse: 11, // seconds until the first one goes off, more or less
  shorter: 0.86, // every next one
  back: 1.1, // seconds before it can be given back
  stun: 0.4, // for whoever is given it
  grace: 1.1, // it never goes off sooner than this after changing roofs
  wasp: 9.4,
  daze: 0.55,
  again: 3.8, // seconds between stings
};
// lab:tuning:end

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => a - TAU * Math.round(a / TAU);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** How high the duvet lies: there are two legs under it, and a tray on it. */
function duvet(x, z) {
  const hump = (d, w) => Math.exp(-(d * d) / (w * w));
  let y = -0.55 + (hump(x - LEGS, 2.2) + hump(x + LEGS, 2.2)) * 1.9 * smooth(-6.2, -10.4, z);
  y += (noise(x * 0.16 + 4, z * 0.2 + 9) - 0.5) * 1.5 + Math.sin(x * 0.62 + Math.sin(z * 0.33) * 1.7) * 0.16;
  // (creases run out from the corners of the tray)
  y += Math.sin(Math.atan2(z * 1.4, x) * 17) * 0.13 * smooth(12, 17, Math.hypot(x, z * 1.3));
  const out = Math.max(Math.abs(x) - X - 0.6, Math.abs(z) - Z - 0.6);
  return -0.95 + (y + 0.95) * smooth(-0.2, 2.6, out);
}

// ==================================================================== the set

function paintTray(g, w, h) {
  const u = w / (X * 2);
  g.fillStyle = '#b4cabd';
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(u, u);
  // brush marks along the boards
  g.globalAlpha = 0.05;
  for (let k = 0; k < 260; k++) {
    g.fillStyle = k % 2 ? '#ffffff' : '#3d6a5c';
    g.fillRect(-X + ((k * 37) % 230) / 10, -Z + ((k * 53) % 138) / 10, 2.6 + (k % 7), 0.05);
  }
  g.globalAlpha = 1;
  const leaf = (x, y, a, len, fat, color) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.45, -fat, len, 0);
    g.quadraticCurveTo(len * 0.45, fat, 0, 0);
    g.fill();
    g.restore();
  };
  const dab = (x, y, r, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  const [red, blue, ochre, white] = ['#b5402f', '#3f6d86', '#d99f3e', '#f3ead6'];
  // a painted garland all the way round, as on an old chest
  g.lineWidth = 0.07;
  g.strokeStyle = red;
  g.strokeRect(-X + 0.32, -Z + 0.32, X * 2 - 0.64, Z * 2 - 0.64);
  const side = (x0, y0, a, len) => {
    g.save();
    g.translate(x0, y0);
    g.rotate(a);
    const n = Math.round(len / 1.05);
    for (let k = 0; k < n; k++) {
      const x = ((k + 0.5) / n) * len;
      const s = k % 2 ? 1 : -1;
      leaf(x, 0.72, -0.6 * s, 0.5, 0.17, blue);
      leaf(x, 0.72, Math.PI + 0.6 * s, 0.5, 0.17, blue);
      if (k % 3 === 1) {
        for (let q = 0; q < 5; q++) dab(x + Math.cos((q / 5) * TAU) * 0.15, 0.72 + Math.sin((q / 5) * TAU) * 0.15, 0.12, red);
        dab(x, 0.72, 0.09, ochre);
      } else dab(x + 0.5 / n, 0.72, 0.07, white);
    }
    g.restore();
  };
  side(-X + 1.4, -Z, 0, X * 2 - 2.8);
  side(X - 1.4, Z, Math.PI, X * 2 - 2.8);
  side(X, -Z + 1.4, Math.PI / 2, Z * 2 - 2.8);
  side(-X, Z - 1.4, -Math.PI / 2, Z * 2 - 2.8);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const [cx, cy] = [a * (X - 0.92), b * (Z - 0.92)];
    for (let q = 0; q < 8; q++) leaf(cx, cy, (q / 8) * TAU + 0.2, 0.62, 0.17, q % 2 ? ochre : red);
    dab(cx, cy, 0.17, white);
    dab(cx, cy, 0.09, blue);
  }
  // a gingham napkin
  g.save();
  g.translate(-5.6, 0.9);
  g.rotate(-0.16);
  const [nw, nh] = [8.6, 9.2];
  g.shadowColor = 'rgba(30,50,45,.35)';
  g.shadowBlur = 0.3 * u;
  g.shadowOffsetY = 0.1 * u;
  g.fillStyle = '#f4ecdc';
  g.fillRect(-nw / 2, -nh / 2, nw, nh);
  g.shadowColor = 'transparent';
  g.fillStyle = 'rgba(181,38,44,.46)';
  for (let k = 0; k * 0.86 < nw - 0.5; k++) g.fillRect(-nw / 2 + 0.22 + k * 0.86, -nh / 2, 0.43, nh);
  for (let k = 0; k * 0.86 < nh - 0.5; k++) g.fillRect(-nw / 2, -nh / 2 + 0.22 + k * 0.86, nw, 0.43);
  g.strokeStyle = 'rgba(120,20,26,.4)';
  g.setLineDash([0.14, 0.1]);
  g.lineWidth = 0.035;
  g.strokeRect(-nw / 2 + 0.13, -nh / 2 + 0.13, nw - 0.26, nh - 0.26);
  g.restore();
  // where the cup stood first, crumbs, and a ring of milk
  g.strokeStyle = 'rgba(110,60,25,.34)';
  g.lineWidth = 0.09;
  g.beginPath();
  g.arc(3.9, -0.9, 0.98, 0.3, 5.7);
  g.stroke();
  for (let k = 0; k < 70; k++) {
    const a = k * 2.4;
    const r = 1.5 + ((k * 7) % 23) / 13;
    g.fillStyle = k % 3 ? '#b98243' : '#8d5d2c';
    g.beginPath();
    g.ellipse(-6.3 + Math.cos(a) * r * 1.3, 3.5 + Math.sin(a) * r, 0.05 + (k % 4) * 0.02, 0.05, a, 0, TAU);
    g.fill();
  }
  g.restore();
}
/** Striped ticking, one repeat of it. */
function paintTicking(g, w, h) {
  g.fillStyle = '#e4e1d6';
  g.fillRect(0, 0, w, h);
  for (const x of [0.25, 0.75]) {
    g.fillStyle = '#9ab1c0';
    g.fillRect((x - 0.075) * w, 0, 0.15 * w, h);
    g.fillStyle = '#c0ccd2';
    for (const d of [-0.125, 0.105]) g.fillRect((x + d) * w, 0, 0.02 * w, h);
  }
  g.fillStyle = 'rgba(80,90,100,.05)';
  for (let k = 0; k < h; k += 4) g.fillRect(0, k, w, 1.4);
}
function paintWallpaper(g, w, h) {
  g.fillStyle = '#dcc9a2';
  g.fillRect(0, 0, w, h);
  const s = h / 9;
  for (let i = -1; i * s < w + s; i++)
    for (let j = -1; j < 11; j++) {
      const [x, y] = [(i + (j % 2 ? 0.5 : 0)) * s, j * s];
      g.fillStyle = '#7f9a83';
      for (const q of [-1, 1]) {
        g.beginPath();
        g.ellipse(x + q * s * 0.12, y + s * 0.1, s * 0.13, s * 0.05, q * 0.6, 0, TAU);
        g.fill();
      }
      g.fillStyle = j % 3 ? '#c0685a' : '#d99f3e';
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        g.arc(x + Math.cos(k * 1.257) * s * 0.075, y - s * 0.08 + Math.sin(k * 1.257) * s * 0.075, s * 0.055, 0, TAU);
        g.fill();
      }
    }
  // the sun has just reached the wall
  g.save();
  g.globalCompositeOperation = 'soft-light';
  g.transform(1, 0, -0.35, 1, 0, 0);
  g.fillStyle = 'rgba(255,240,200,.95)';
  for (const [a, b] of [[0.3, 0], [0.39, 0], [0.3, 0.5], [0.39, 0.5]]) g.fillRect(a * w, (0.06 + b) * h, 0.08 * w, 0.44 * h);
  g.restore();
}

const SOCK = ['#c23a2e', '#f1e6cf', '#c23a2e', '#f1e6cf', '#c23a2e', '#f1e6cf', '#c23a2e'];
const [FOOT, HEEL] = [5.5, -1.9];
/** A foot in a striped sock, toes up, seen from the shin. */
function sock(p) {
  const wide = (v) => 1.02 - 0.1 * Math.sin(Math.min(1, v / 0.5) * Math.PI) + 0.5 * smooth(0.42, 0.84, v);
  const deep = (v) => 1.35 - 0.75 * smooth(0, 0.85, v);
  const end = (v) => (v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2)) : v < 0.08 ? Math.sqrt(Math.max(0, 1 - ((0.08 - v) / 0.09) ** 2)) : 1);
  const band = (v0, v1, color) => {
    p.ink(color, { kind: CRAFT.cloth });
    const n = Math.max(3, Math.round((v1 - v0) * 40));
    p.sheet(26, Array.from({ length: n + 1 }, (_, i) => v0 + ((v1 - v0) * i) / n), (u, v) => {
      const a = u * TAU;
      const rib = 1 + 0.012 * Math.sin((v - v0) * 300);
      return [Math.cos(a) * wide(v) * end(v) * rib, v * FOOT, -Math.sin(a) * deep(v) * end(v) - 0.5 * v * v];
    }, { closed: true });
  };
  band(0, 0.15, '#d99f3e');
  SOCK.forEach((c, k) => band(0.15 + (k / 7) * 0.65, 0.15 + ((k + 1) / 7) * 0.65, c));
  band(0.8, 1, '#d99f3e');
}
/** …with a hole in it. */
function bigToe(p, K) {
  p.at(0, 0, 0, { rx: 0.16 }, () => {
    p.at(0, 0, 0, { sx: 1, sy: 1.25, sz: 0.95 }, () => K.orb(0, 0, 0, 0.6, '#eab894', { seg: 18, gloss: 0.25 }));
    p.at(0, 0.34, 0.47, { rx: -0.42, sx: 1, sy: 1.05, sz: 0.35 }, () => K.orb(0, 0, 0, 0.33, '#f7ddc8', { seg: 12, gloss: 0.7 }));
    p.ink('#a8752a', { kind: CRAFT.cloth }).tube(Array.from({ length: 18 }, (_, i) => [Math.cos((i / 18) * TAU) * 0.66, -0.34 + 0.06 * Math.sin(i * 2.2), Math.sin((i / 18) * TAU) * 0.6]), 0.1, 6, { closed: true });
  });
}
const tabby = (p, K, open) => {
  const [fur, dark, pale] = ['#d98d45', '#b4662a', '#f3e2c6'];
  if (open == null) {
    // curled up, nose in tail
    p.ink(fur, { kind: CRAFT.cloth }).sheet(72, 18, (u, v) => {
      const [a, b] = [u * TAU, (v - 0.5) * Math.PI];
      return [Math.cos(a) * Math.cos(b) * 3.0, 1.35 + Math.sin(b) * 1.42, -Math.sin(a) * Math.cos(b) * 2.3];
    }, { closed: true, tint: (u, v) => (v > 0.42 && Math.sin(u * TAU * 7 + v * 2) > 0.45 ? dark : null) });
    p.ink(fur, { kind: CRAFT.cloth }).tube(Array.from({ length: 22 }, (_, i) => {
      const a = -0.5 + (i / 21) * 2.6;
      return [Math.cos(a) * 3.05, 0.5, Math.sin(a) * 2.45];
    }), (v) => 0.5 - 0.12 * v, 12, { caps: true });
    p.at(Math.cos(2.1) * 3.05, 0.5, Math.sin(2.1) * 2.45, 0, () => K.orb(0, 0, 0, 0.42, pale, { seg: 12, kind: CRAFT.cloth }));
    p.at(0.55, 1.25, 2.05, { ry: 0.1 }, () => {
      p.at(0, 0, 0, { sx: 1.12, sy: 0.92, sz: 0.95 }, () => K.orb(0, 0, 0, 1.2, fur, { seg: 24, kind: CRAFT.cloth }));
      for (const s of [-1, 1]) {
        p.at(s * 0.78, 0.7, -0.1, { rz: -s * 0.35 }, () => {
          p.ink(fur, { kind: CRAFT.cloth }).cone(0.46, 0.86, 4);
          p.at(0, 0.06, 0.14, 0, (q) => q.ink('#e8b3a0').cone(0.28, 0.6, 4));
        });
        p.at(s * 0.32, -0.3, 0.92, 0, () => K.orb(0, 0, 0, 0.36, pale, { seg: 12, kind: CRAFT.cloth }));
        for (const q of [-0.1, 0.12]) K.rod([s * 0.5, -0.28, 1.05], [s * 1.55, -0.3 + q * 2, 1.0], 0.022, CARD, { seg: 4 });
        for (const q of [0, 1]) K.rod([s * (0.14 + q * 0.3), 0.94 - q * 0.12, 0.62], [s * (0.2 + q * 0.34), 0.5 - q * 0.05, 1.02], 0.07, dark, { seg: 5 });
      }
      K.orb(0, -0.1, 1.2, 0.13, '#c9685a', { seg: 8, gloss: 0.5 });
    });
    return;
  }
  p.at(0.55, 1.25, 2.05, { ry: 0.1 }, () => {
    for (const s of [-1, 1]) {
      if (open) {
        K.orb(s * 0.44, 0.2, 0.86, 0.34, '#d9e08a', { seg: 16, gloss: 0.8 });
        p.at(s * 0.44, 0.2, 1.14, { sx: 0.45, sz: 0.4 }, () => K.orb(0, 0, 0, 0.27, '#1f1a18', { seg: 10, gloss: 0.8 }));
      } else p.ink('#3a2a20').tube([[-0.24, 0.1], [-0.12, 0.0], [0.12, 0.0], [0.24, 0.1]].map(([a, b]) => [s * 0.45 + a, 0.12 + b, 1.1 - Math.abs(a) * 0.25]), 0.05, 5);
    }
  });
};

const kettleBody = (p, K) => {
  K.turned([[0, 0], [0.68, 0], [0.8, 0.08], [0.84, 0.32], [0.78, 0.62], [0.54, 0.9], [0.4, 0.96]], '#ffffff', { seg: 28, gloss: 0.75, crease: 0.9 });
  p.ink('#ffffff', { gloss: 0.75 }).tube([[0.66, 0.24, 0], [0.98, 0.4, 0], [1.12, 0.72, 0], [1.34, 0.98, 0]], (v) => 0.2 - 0.09 * v, 10);
};
const kettleLid = (p, K) => K.turned([[0.42, 0], [0.4, 0.1], [0.12, 0.2], [0.08, 0.28], [0.15, 0.34], [0.14, 0.46], [0, 0.5]], '#ffffff', { seg: 22, gloss: 0.75, crease: 0.9 });
const kettleTrim = (p, K) => {
  K.turned([[0.81, 0.07], [0.86, 0.12], [0.83, 0.19]], '#2f5a8b', { seg: 28, gloss: 0.7, crease: 9 });
  K.turned([[0.4, 0.94], [0.45, 0.97], [0.41, 1.02]], '#2f5a8b', { seg: 24, gloss: 0.7, crease: 9 });
  p.ink('#2c2a2c', { gloss: 0.5 }).tube([[-0.64, 0.74, 0], [-0.74, 1.3, 0], [-0.42, 1.72, 0], [0.12, 1.78, 0], [0.5, 1.46, 0], [0.5, 0.86, 0]], 0.055, 7);
  p.at(-0.15, 1.77, 0, { rz: Math.PI / 2 - 0.08 }, () => K.turned([[0.06, -0.3], [0.12, -0.26], [0.13, 0], [0.12, 0.26], [0.06, 0.3]], K.C.woodDark, { seg: 10, kind: KIND.wood, crease: 9 }));
  p.at(1.34, 0.98, 0, { rz: -0.86 }, () => K.turned([[0.13, -0.04], [0.15, 0.12], [0.05, 0.2], [0, 0.2]], BRASS, { seg: 12, kind: KIND.metal, gloss: 0.8 }));
};
/** What it is stuck on with. */
const jamBlob = (p, K) => {
  K.cut(wobble(0.98, 0.86, { amp: 0.2, seed: 3, waves: 2.6 }), -0.07, 0.11, '#a3182b', { edge: '#7d1020', gloss: 0.9 });
  for (const [a, r, l] of [[0.5, 0.94, 0.46], [2.3, 0.9, 0.3], [3.9, 0.92, 0.55], [5.3, 0.88, 0.34]]) p.at(Math.cos(a) * r, -0.02, Math.sin(a) * r, 0, () => {
    p.ink('#a3182b', { gloss: 0.9 }).tube([[0, 0.02, 0], [Math.cos(a) * 0.05, -l, Math.sin(a) * 0.05]], (v) => 0.12 - 0.04 * v, 8);
    K.orb(Math.cos(a) * 0.05, -l, Math.sin(a) * 0.05, 0.13, '#a3182b', { seg: 9, gloss: 0.9 });
  });
};
/** A wasp in somebody's colours, its nose towards +z. */
function waspBody(p, K, color) {
  const dark = '#2b2422';
  const at = (k) => [[0, -1.28], [0.2, -1.1], [0.42, -0.82], [0.53, -0.5], [0.5, -0.18], [0.36, 0.1], [0.24, 0.26]][k];
  p.at(0, 0, 0, { rx: Math.PI / 2 - 0.12 }, () => {
    for (let k = 0; k < 6; k++) {
      const [a, b] = [at(k), at(k + 1)];
      K.turned([a, [(a[0] + b[0]) / 2 + 0.035, (a[1] + b[1]) / 2], b], k % 2 ? color : dark, { seg: 18, gloss: 0.55, crease: 9 });
    }
    p.at(0, -1.24, 0, { rx: Math.PI }, () => p.ink('#3b302c', { gloss: 0.7 }).cone(0.07, 0.42, 8));
  });
  K.orb(0, 0.06, 0.52, 0.44, dark, { seg: 16, kind: CRAFT.cloth });
  p.at(0, 0.08, 1.02, 0, () => {
    K.orb(0, 0, 0, 0.4, color, { seg: 16, gloss: 0.5 });
    for (const s of [-1, 1]) {
      K.orb(s * 0.2, 0.17, 0.26, 0.19, '#ffffff', { seg: 12, gloss: 0.8 });
      K.orb(s * 0.17, 0.18, 0.43, 0.075, '#1f1a18', { seg: 8, gloss: 0.8 });
      p.ink(dark).tube([[s * 0.12, 0.34, 0.05], [s * 0.24, 0.7, 0.2], [s * 0.4, 0.78, 0.44]], 0.035, 5);
      K.orb(s * 0.4, 0.78, 0.44, 0.07, dark, { seg: 7 });
      // it is not pleased
      K.rod([s * 0.06, 0.32, 0.42], [s * 0.34, 0.46, 0.32], 0.04, dark, { seg: 5 });
      for (let k = 0; k < 3; k++) p.ink(dark).tube([[s * 0.24, -0.24, -0.3 - k * 0.24], [s * 0.5, -0.5, -0.3 - k * 0.3], [s * 0.46, -0.84, -0.36 - k * 0.32]], 0.035, 4);
    }
  });
}
const waspWing = (p, K) => K.cut(Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * TAU;
  return [0.72 + Math.cos(a) * 0.72, -0.16 + Math.sin(a) * (0.3 + 0.1 * Math.cos(a)) - 0.22 * Math.cos(a)];
}), 0, 0.03, '#f6f3ea', { kind: CRAFT.paper, bottom: true, gloss: 0.4 });

const table = {
  cup(p, K) {
    K.turned([[0, 0.02], [1.5, 0.02], [2.05, 0.2], [2.12, 0.27], [2.02, 0.29], [1.3, 0.14], [0, 0.14]], '#f3ede0', { seg: 36, gloss: 0.7, crease: 9 });
    K.turned([[0.74, 0.12], [0.8, 0.26], [1.3, 0.62], [1.6, 1.3], [1.7, 1.78]], '#f3ede0', { seg: 36, gloss: 0.72, crease: 9, shade: (y) => (y < 0.2 ? 0.7 : 1) });
    K.turned([[1.7, 1.78], [1.73, 1.86], [1.66, 1.88], [1.6, 1.76]], '#c23a2e', { seg: 36, gloss: 0.7, crease: 9 });
    p.ink('#f3ede0', { shade: 0.8 }).lathe([[1.6, 1.78], [1.5, 1.4]].reverse(), 36);
    p.ink('#5a3018', { gloss: 0.85 }).disc(1.56, 36, { y: 1.55 });
    p.ink('#b98a5e', { gloss: 0.7 }).tube(Array.from({ length: 26 }, (_, i) => [Math.cos(i * 0.32) * (0.95 - i * 0.03), 1.555, Math.sin(i * 0.32) * (0.95 - i * 0.03)]), 0.05, 5);
    p.at(0, 0, 0, 2.5, () => p.ink('#f3ede0', { gloss: 0.72 }).tube([[1.5, 1.5, 0], [2.0, 1.6, 0], [2.24, 1.25, 0], [2.0, 0.85, 0], [1.42, 0.72, 0]], 0.13, 9));
    for (let k = 0; k < 7; k++) p.at(0, 0, 0, (k / 7) * TAU, () => p.at(0, 1.06, 1.53, { rx: -0.38 }, () => {
      for (const s of [-1, 1]) p.at(s * 0.13, 0, 0.0, { rz: s * 0.7, sx: 0.4, sz: 0.12 }, () => K.orb(0, 0, 0, 0.24, '#3f6d86', { seg: 9 }));
      p.at(0, 0.2, 0, { sz: 0.25 }, () => K.orb(0, 0, 0, 0.13, '#c23a2e', { seg: 8 }));
    }));
  },
  toast(p, K) {
    const slice = (y, ry, dx, dz) => p.at(dx, y, dz, ry, () => {
      const line = [[-1.36, 1.05], [-1.4, -0.35], [-1.52, -0.62], [-1.3, -1.02], [-0.6, -1.14], [0, -1.16], [0.6, -1.14], [1.3, -1.02], [1.52, -0.62], [1.4, -0.35], [1.36, 1.05]];
      K.cut(line, 0, 0.34, '#9c5a28', { edge: '#8a4c20', kind: CRAFT.mache });
      K.cut(line.map(([a, b]) => [a * 0.9, b * 0.88]), 0.33, 0.025, '#d9a463', { kind: CRAFT.mache });
    });
    slice(0, 0.06, 0, 0);
    slice(0.36, -0.1, 0.06, -0.04);
    slice(0.72, 0.05, -0.04, 0.02);
    // butter on its way over the edge, and a slice of cucumber or three
    K.cut(wobble(0.92, 0.66, { amp: 0.16, seed: 5 }), 1.08, 0.05, '#f2cf62', { edge: '#e2b84a', gloss: 0.7 });
    K.block(0.8, 0.26, 0.6, '#f7dc83', { x: 0.05, y: 1.12, bevel: 0.08, gloss: 0.6 });
    for (const [a, b] of [[-0.95, 0.55], [0.95, 0.5], [0.85, -0.55]]) p.at(a, 1.09, b, { rx: 0.1, ry: a }, () => {
      K.turned([[0, 0], [0.34, 0], [0.34, 0.07], [0, 0.07]], '#5f8f4e', { seg: 16 });
      p.ink('#d5e3b0').disc(0.29, 16, { y: 0.075 });
    });
  },
  egg(p, K) {
    // in its cup, with a hat on
    K.turned([[0, 0.02], [0.78, 0.02], [0.84, 0.1], [0.36, 0.22], [0.3, 0.5], [0.66, 0.78], [0.8, 1.16], [0.76, 1.2], [0.68, 1.14]], '#3f6d86', { seg: 26, gloss: 0.7, crease: 0.8 });
    K.turned([[0.84, 0.98], [0.84, 1.06]].map(([a, b]) => [a - 0.05, b]), '#f3ead6', { seg: 26, gloss: 0.6 });
    p.at(0, 1.5, 0, { sy: 1.24 }, () => K.orb(0, 0, 0, 0.72, '#e9c9a2', { seg: 24, gloss: 0.35 }));
    for (const s of [-1, 1]) {
      K.orb(s * 0.24, 1.5, 0.68, 0.06, '#3a2a20', { seg: 8, gloss: 0.7 });
      p.at(s * 0.4, 1.32, 0.6, { sz: 0.4 }, () => K.orb(0, 0, 0, 0.11, '#e39a80', { seg: 8 }));
    }
    p.ink('#3a2a20').tube([[-0.12, 1.33, 0.72], [0, 1.28, 0.735], [0.12, 1.33, 0.72]], 0.025, 5);
    const wool = { kind: CRAFT.cloth, seg: 26 };
    K.turned([[0.74, 1.74], [0.82, 1.8], [0.82, 1.98], [0.74, 2.04]], '#f3ead6', { ...wool, crease: 9 });
    K.turned([[0.76, 2.02], [0.7, 2.22]], '#c23a2e', wool);
    K.turned([[0.7, 2.22], [0.56, 2.44]], '#f3ead6', wool);
    K.turned([[0.56, 2.44], [0.32, 2.66], [0, 2.76]], '#c23a2e', { ...wool, crease: 9 });
    K.orb(0, 2.86, 0, 0.22, '#d99f3e', { seg: 12, kind: CRAFT.cloth });
  },
  jam(p, K, S) {
    K.turned([[0, 0.02], [1.12, 0.02], [1.24, 0.14], [1.24, 1.5], [1.08, 1.72]], '#8f1a2c', { seg: 30, gloss: 0.85, crease: 0.9 });
    const uv = S.picture('jam:label', 300, 150, (g, w, h) => {
      g.fillStyle = '#f6edd8';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#b5262c';
      g.lineWidth = 5;
      g.strokeRect(9, 9, w - 18, h - 18);
      g.fillStyle = '#b5262c';
      g.font = 'italic 800 70px Saira, sans-serif';
      g.textAlign = 'center';
      g.fillText('JAM', w / 2, 84);
      g.font = '700 25px Saira, sans-serif';
      g.fillStyle = '#4a3a34';
      g.fillText('ALSO GLUE', w / 2, 124);
    });
    p.at(0, 0, 0, -0.32, () => p.ink('#ffffff').sheet(14, [0, 1], (u, v) => {
      const a = (u - 0.5) * 1.75;
      return [Math.sin(a) * 1.262, 0.34 + v * 1.02, Math.cos(a) * 1.262];
    }, { uv }));
    // a cloth over the lid, tied down
    const frill = (r, y) => Array.from({ length: 60 }, (_, i) => [Math.cos((i / 60) * TAU) * (r + (i % 4 < 2 ? 0.1 : 0)), y, -Math.sin((i / 60) * TAU) * (r + (i % 4 < 2 ? 0.1 : 0))]);
    const [a, b] = [frill(1.36, 1.44), frill(1.16, 1.86)];
    p.ink('#d9665c', { kind: CRAFT.cloth }).sheet(60, [0, 1], (u, v) => (v < 0.5 ? a : b)[Math.round(u * 60) % 60], { closed: true, tint: (u) => (Math.round(u * 60) % 4 < 2 ? '#c23a2e' : '#f1e2cf') });
    K.turned([[1.24, 1.84], [1.2, 2.02], [1.04, 2.1], [0, 2.14]], '#d8564c', { seg: 30, kind: CRAFT.cloth, crease: 9 });
    for (const q of [-0.7, -0.23, 0.23, 0.7]) for (const t of [0, 1]) p.at(0, 2.115, 0, t * Math.PI / 2, () => K.block(0.2, 0.03, Math.sqrt(1.1 - q * q) * 1.86, '#f1e2cf', { x: q, bevel: 0.01, kind: CRAFT.cloth }));
    K.turned([[1.18, 1.78], [1.25, 1.83], [1.18, 1.88]], '#d99f3e', { seg: 30, gloss: 0.5, crease: 9 });
  },
  vase(p, K) {
    K.turned([[0, 0.02], [0.58, 0.02], [0.8, 0.34], [0.76, 0.7], [0.4, 1.06], [0.36, 1.26], [0.46, 1.38], [0.38, 1.36]], '#d99f3e', { seg: 26, gloss: 0.7, crease: 9 });
    K.turned([[0.805, 0.42], [0.81, 0.5], [0.79, 0.58]], '#f3ead6', { seg: 26, gloss: 0.6, crease: 9 });
    for (const [a, l, c, s] of [[0.3, 2.3, '#c23a2e', 1], [2.4, 1.9, '#f3ead6', 0.86], [4.5, 2.0, '#7f9fc0', 0.8]]) {
      const [x, z] = [Math.cos(a) * 0.62, Math.sin(a) * 0.62];
      p.ink('#5f8f4e').tube([[0, 1.2, 0], [x * 0.35, 1.2 + l * 0.55, z * 0.35], [x, 1.1 + l, z]], 0.05, 6);
      p.at(x, 1.1 + l, z, { rx: 0.5, ry: a, s }, () => {
        for (let q = 0; q < 7; q++) p.at(0, 0, 0, (q / 7) * TAU, () => p.at(0.34, 0.02, 0, { rz: 0.22, sx: 1.25, sy: 0.24, sz: 0.72 }, () => K.orb(0, 0, 0, 0.27, c, { seg: 9 })));
        K.orb(0, 0.07, 0, 0.2, '#e6b04e', { seg: 10, sy: 0.6 });
      });
    }
  },
};

/** The bed, the tray on it, and what else is on the bed. */
function buildBed(S) {
  const { kit: K, pen: p, C } = S;
  K.summer();
  // the duvet, with its two legs
  const [W, near, far] = [62, 17, -13.6];
  const g = new THREE.PlaneGeometry(W, near - far, 128, 72).rotateX(-Math.PI / 2).translate(0, 0, (near + far) / 2);
  const at = g.attributes.position;
  for (let i = 0; i < at.count; i++) at.setY(i, duvet(at.getX(i), at.getZ(i)));
  g.computeVertexNormals();
  const quilt = S.painting(4, 4, paintTicking, { px: 256, params: { roughness: 1 } });
  quilt.geometry.dispose();
  quilt.geometry = g;
  quilt.castShadow = true;
  const { map } = quilt.material;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(W / 4, (near - far) / 4);
  // the sheet beyond it, the end of the bed and the wall
  K.block(W, 2, 9, '#ece6d8', { y: -3.2, z: -17.4, kind: CRAFT.cloth });
  p.at(0, 0, -20, 0, () => {
    const top = Array.from({ length: 25 }, (_, i) => {
      const u = 1 - i / 12;
      return [u * 21, 3.7 + 2.5 * Math.cos((u * Math.PI) / 2) ** 0.8 + (Math.abs(u) > 0.999 ? -0.4 : 0)];
    });
    K.upright([[-21, -9], [21, -9], ...top], 0, 0.9, '#6f8f98', { edge: '#8aa6ad', kind: KIND.wood, edgeKind: KIND.wood, gloss: 0.3 });
    K.upright([[-18.6, -9], [18.6, -9], ...top.map(([x, y]) => [x * 0.886, y - 1.05])], 0.5, 0.14, '#7d9ca4', { edge: '#5c7a83', kind: KIND.wood, gloss: 0.3 });
    // painted by somebody's grandmother
    const petal = (x, y, a, l, w, c) => p.at(x, y, 0.62, { rz: a }, () => K.upright(Array.from({ length: 14 }, (_, i) => [l * 0.5 + Math.cos((i / 14) * TAU) * l * 0.5, Math.sin((i / 14) * TAU) * w * (0.6 + 0.4 * Math.cos((i / 14) * TAU))]), 0, 0.07, c));
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
      const x = s * (1.9 + k * 2.6);
      const y = 3.9 - k * k * 0.06;
      petal(x, y, s > 0 ? 0.5 : Math.PI - 0.5, 1.7, 0.36, k % 2 ? '#d99f3e' : '#e9dcc0');
      petal(x, y, s > 0 ? -0.55 : Math.PI + 0.55, 1.5, 0.32, '#4f7566');
      p.at(x, y, 0.66, 0, () => K.orb(0, 0, 0, 0.26, '#c23a2e', { seg: 10 }));
    }
    for (let k = 0; k < 8; k++) petal(0, 4.0, (k / 8) * TAU, 1.35, 0.42, k % 2 ? '#c23a2e' : '#e9dcc0');
    p.at(0, 4.0, 0.72, 0, () => K.orb(0, 0, 0, 0.42, '#d99f3e', { seg: 14 }));
    for (const s of [-1, 1]) p.at(s * 21.6, -9, 0, 0, () => {
      K.block(1.5, 14.4, 1.5, '#5c7a83', { bevel: 0.2, kind: KIND.wood, gloss: 0.3 });
      K.turned([[0.5, 14.3], [0.4, 14.7], [1.05, 15.3], [1.1, 15.9], [0.7, 16.6], [0, 16.8]], BRASS, { seg: 24, kind: KIND.metal, gloss: 0.8, crease: 9 });
    });
  });
  const wall = S.card(96, 24, paintWallpaper, { px: 2048 });
  wall.position.set(0, 6, -31);
  S.scene.add(wall);

  // the tray
  S.painting(X * 2, Z * 2, paintTray, { px: 1700, y: 0.012, params: { roughness: 0.55 } });
  const rim = (w, d, x, z) => K.block(w, 1.34, d, C.woodLight, { x, y: -0.62, z, bevel: 0.14, kind: KIND.wood, gloss: 0.4 });
  K.block(X * 2, 0.5, Z * 2, C.woodLight, { y: -0.5, kind: KIND.wood });
  rim(X * 2 + 1.2, 0.6, 0, Z + 0.3);
  rim(X * 2 + 1.2, 0.6, 0, -Z - 0.3);
  for (const s of [-1, 1]) {
    rim(0.6, Z * 2, s * (X + 0.3), 0);
    p.at(s * (X + 0.32), 0.6, 0, 0, () => {
      p.ink(BRASS, { kind: KIND.metal, gloss: 0.8 }).tube([[0, 0, 2.1], [s * 0.16, 0.75, 1.9], [s * 0.26, 1.05, 1.3], [s * 0.26, 1.05, -1.3], [s * 0.16, 0.75, -1.9], [0, 0, -2.1]], 0.15, 9);
      for (const z of [-2.1, 2.1]) p.at(0, 0.08, z, 0, () => K.turned([[0.34, 0], [0.36, 0.08], [0.2, 0.16]], BRASS, { seg: 14, kind: KIND.metal, gloss: 0.8 }));
    });
  }
  S.plate('BREAKFAST IN BED', 0, 0.73, Z + 0.3, { h: 0.42 });
  // two things not to drive through
  K.cut(wobble(BUTTER.r, BUTTER.r * 0.86, { amp: 0.18, seed: 8, waves: 2 }).map(([a, b]) => [a + BUTTER.x, b + BUTTER.z]), 0.015, 0.05, '#f0cb58', { edge: '#dcb040', gloss: 0.85 });
  K.cut(wobble(BUTTER.r * 0.6, BUTTER.r * 0.4, { amp: 0.2, seed: 2 }).map(([a, b]) => [a + BUTTER.x - 0.2, b + BUTTER.z - 0.1]), 0.06, 0.05, '#f7dc83', { edge: '#e6c050', gloss: 0.85 });
  K.cut(wobble(SPILT.r, SPILT.r * 0.8, { amp: 0.24, seed: 4, waves: 2.4 }).map(([a, b]) => [a + SPILT.x, b + SPILT.z]), 0.015, 0.06, '#8f1527', { edge: '#6d0e1c', gloss: 0.9 });
  for (const [a, b, r] of [[0.3, 0.1, 0.2], [-0.4, 0.25, 0.16], [0, -0.4, 0.18], [-0.5, -0.2, 0.13]]) K.orb(SPILT.x + a, 0.08, SPILT.z + b, r, '#a81e30', { seg: 9, gloss: 0.9, sy: 0.6 });
  // a spoon left in it
  p.at(SPILT.x + 0.5, 0.14, SPILT.z - 0.4, { ry: 0.5 }, () => {
    p.ink('#cfd2d3', { kind: KIND.metal, gloss: 0.85 }).tube([[0.5, 0.1, 0], [1.6, 0.34, 0], [3.4, 0.5, 0]], (v) => 0.09 + 0.05 * v, 8);
    p.at(0, 0.06, 0, { sx: 1.35, sy: 0.24 }, () => K.orb(0, 0, 0, 0.46, '#cfd2d3', { kind: KIND.metal, gloss: 0.85, seg: 14 }));
  });
  for (const f of FOOD) p.at(f.x, 0, f.z, f.ry || 0, () => (f.r ? K.dot(f.r * 1.05) : K.slab(f.w, f.d)));

  // the porridge, on a bread board between your knees
  p.at(BOWL[0], duvet(...BOWL) - 0.15, BOWL[1], 0, () => {
    K.turned([[0, 0], [3.3, 0], [3.4, 0.1], [3.4, 0.34], [3.3, 0.42], [0, 0.42]], C.wood, { seg: 40, kind: KIND.wood, gloss: 0.35 });
    K.block(1.3, 0.38, 2.2, C.wood, { x: 0, z: 4.0, bevel: 0.12, kind: KIND.wood });
    K.turned([[0, 0.42], [1.5, 0.42], [1.6, 0.56], [2.6, 1.3], [3.1, 2.1], [3.24, 2.6]], '#f3ede0', { seg: 44, gloss: 0.7, crease: 0.9 });
    K.turned([[3.24, 2.6], [3.26, 2.72], [3.14, 2.74], [3.04, 2.6]], '#3f6d86', { seg: 44, gloss: 0.7, crease: 9 });
    p.ink('#f3ede0', { shade: 0.85 }).lathe([[2.95, 2.2], [3.06, 2.64]], 44);
    p.ink('#e2cfa4', { gloss: 0.45 }).sheet(48, 10, (u, v) => {
      const a = u * TAU;
      const r = v * 3.0;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      return [x, 2.24 + 0.2 * (1 - v * v) + (noise(x * 1.6 + 9, z * 1.6 + 5) - 0.5) * 0.34, z];
    }, { closed: true });
    K.cut(wobble(0.9, 0.8, { amp: 0.2, seed: 6, waves: 2.2 }), 2.42, 0.12, '#a81e30', { edge: '#7d1020', gloss: 0.9 });
    for (let k = 0; k < 9; k++) K.orb(Math.cos(k * 2.4) * k * 0.09, 2.56, Math.sin(k * 2.4) * k * 0.09, 0.14, '#b5262c', { seg: 8, gloss: 0.9 });
  });

  // where Anna brews: a spirit stove on a tin lid
  const [ax, az] = TEA;
  p.at(ax - 1.9, duvet(ax - 1.9, az + 0.9) + 0.1, az + 0.9, 0, () => {
    K.turned([[0, 0], [1.0, 0], [1.05, 0.08], [0.98, 0.14], [0, 0.14]], '#c4c8c9', { seg: 26, kind: KIND.metal, gloss: 0.7 });
    K.turned([[0.5, 0.14], [0.56, 0.5], [0.4, 0.6], [0.2, 0.62]], BRASS, { seg: 20, kind: KIND.metal, gloss: 0.8 });
    for (let k = 0; k < 6; k++) p.at(Math.cos(k * 1.05) * 0.24, 0.6, Math.sin(k * 1.05) * 0.24, 0, () => K.turned([[0.07, 0], [0.09, 0.1], [0, 0.34]], '#6fb0e0', { seg: 6, glow: 0.8 }));
  });
  // yesterday's paper, and glasses
  p.at(-17.2, duvet(-17.2, 1.5) + 0.35, 1.5, { ry: 0.5, rz: 0.04 }, () => {
    const uv = S.picture('news:bed', 520, 400, (q, w, h) => {
      q.fillStyle = '#e9e1cc';
      q.fillRect(0, 0, w, h);
      q.fillStyle = '#3b3431';
      q.textAlign = 'center';
      q.font = '800 58px Georgia, serif';
      q.fillText('THE DAILY GRAVEL', w / 2, 66, w - 40);
      q.fillRect(20, 84, w - 40, 3);
      q.font = '800 44px Georgia, serif';
      q.fillText('KETTLE STILL AT LARGE', w / 2, 140, w - 50);
      q.fillStyle = '#8b8378';
      for (let c = 0; c < 3; c++) for (let k = 0; k < 15; k++) q.fillRect(24 + c * 164, 168 + k * 15, k % 5 === 4 ? 90 : 146, 6);
      q.fillStyle = '#b9ae9a';
      q.fillRect(188, 164, 146, 120);
    });
    for (let k = 0; k < 3; k++) K.block(8.4, 0.09, 6.4, '#e4dbc4', { x: k * 0.08, y: k * 0.1, z: -k * 0.06, bevel: 0.03, kind: CRAFT.paper });
    p.ink('#ffffff', { kind: CRAFT.paper }).quad([-4.1, 0.31, 3.05], [4.2, 0.31, 3.05], [4.2, 0.31, -3.2], [-4.1, 0.31, -3.2], uv);
    p.at(0.8, 0.45, 1.4, 0.5, () => {
      for (const s of [-1, 1]) p.ink('#4a2c1c', { gloss: 0.7 }).tube(Array.from({ length: 18 }, (_, i) => [s * 1.05 + Math.cos((i / 18) * TAU) * 0.84, 0.5 + Math.sin((i / 18) * TAU) * 0.7, 0]), 0.1, 7, { closed: true });
      p.tube([[-0.24, 0.6, 0], [0, 0.74, 0], [0.24, 0.6, 0]], 0.08, 6);
      for (const s of [-1, 1]) p.tube([[s * 1.88, 0.6, 0], [s * 1.9, 0.5, -1.6], [s * 1.86, -0.05, -2.5]], 0.08, 6);
    });
  });
}

/** Where a car ends up in the porridge: number k. */
function spoonful(k) {
  const a = 1.15 + k * 2.4;
  return { x: BOWL[0] + Math.cos(a) * 1.55, y: duvet(...BOWL) + 2.55, z: BOWL[1] + Math.sin(a) * 1.35, a: Math.PI / 2 - a, tilt: 1.12 + (k % 3) * 0.16 };
}

class BoilingOver {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    const n = ctx.players.length;
    const { scene, camera, stage } = makeSet({
      fov: 40,
      wide: 1.5,
      sim: ctx.sim,
      box: [-24, 24, -22, 14],
      sun: { size: 22, elev: 41, azim: 236, target: [0, 0, -3], intensity: 3.3 },
      pool: [0, -2, 32, 26],
      lens: { near: [0.7, 1.2], far: [0.5, 1.05], size: 0.006 },
      look: { hemiIntensity: 1.1 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    this.lives = n === 2 ? 3 : n === 3 ? 2 : 1;
    this.cars = ctx.players.map((p, i) => {
      const a = (i / n) * TAU + Math.PI / n;
      const c = { p, i, x: 0.5 + Math.sin(a) * 4.2, z: 0.1 + Math.cos(a) * 3.9, y: 0, a, dir: a, vx: 0, vz: 0, kx: 0, kz: 0, joy: [0, 0], lives: this.lives, stun: 0, daze: 0, calm: 0, starts: 0, air: null, out: 0, wasp: null, seen: '', buzz: 0, bad: false, beat: 0 };
      if (!ctx.sim) {
        c.mesh = createCar(p, { label: true, labelScale: 1.6 });
        c.mesh.userData.ground = 0;
        c.tag = c.mesh.userData.label.position.y;
        scene.add(c.mesh);
      }
      return c;
    });
    this.slicks = [BUTTER, SPILT];
    this.time = 0;
    this.phase = 'wait';
    this.t = 0;
    this.kettles = 0;
    this.holder = null;
    this.from = null;
    this.passedAt = -9;
    this.passes = 0;
    this.late = 0;
    this.stings = 0;
    this.news = '';
    if (!ctx.sim) this.dress();
    this.updateCamera(0);
  }

  dress() {
    const { stage, scene, cars } = this;
    buildBed(stage);
    this.food = FOOD.map((f) => {
      const mesh = stage.solid((p, K) => table[f.kind](p, K, stage), { at: [f.x, 0, f.z] });
      mesh.rotation.y = f.ry || 0;
      return mesh;
    });
    stage.finish();
    // your own two feet
    this.feet = [-1, 1].map((s) => {
      const g = new THREE.Group();
      g.position.set(s * LEGS, HEEL, -14.7);
      stage.solid(sock, { parent: g });
      scene.add(g);
      return g;
    });
    this.toe = stage.solid(bigToe, { parent: this.feet[0], at: [0.78, FOOT * 0.93, 0.02] });
    this.cat = stage.solid((p, K) => tabby(p, K), { at: [CAT[0], duvet(...CAT) + 0.05, CAT[1]] });
    this.cat.rotation.y = -0.75;
    this.eyes = [false, true].map((open) => stage.solid((p, K) => tabby(p, K, open), { parent: this.cat, shadow: false }));
    this.eyes[1].visible = false;
    // the kettle, and all those still to come
    const kettle = (this.kettle = new THREE.Group());
    const skin = (this.skin = stage.tint('#f3ede0'));
    stage.solid(kettleBody, { parent: kettle, material: skin });
    this.lid = stage.solid(kettleLid, { parent: kettle, material: skin, at: [0, 0.96, 0] });
    stage.solid(kettleTrim, { parent: kettle });
    this.jam = stage.solid(jamBlob, { parent: kettle });
    kettle.visible = false;
    kettle.scale.setScalar(1.12);
    scene.add(kettle);
    this.most = cars.reduce((a, c) => a + c.lives, -1);
    this.spare = stage.many((p, K) => {
      const white = (fn) => p.at(0, 0, 0, 0, () => fn(p, K));
      white(kettleBody);
      p.at(0, 0.96, 0, 0, () => kettleLid(p, K));
      white(kettleTrim);
    }, this.most);
    const o = new THREE.Object3D();
    for (let k = 0; k < this.most; k++) {
      const [x, z] = k ? [TEA[0] + 1.7 + ((k - 1) % 2) * 2.2, TEA[1] + 0.9 - Math.floor((k - 1) / 2) * 1.9] : [TEA[0] - 1.9, TEA[1] + 0.9];
      o.position.set(x, duvet(x, z) + (k ? 0.12 : 0.98), z);
      o.rotation.y = k * 1.9 + 2.6;
      this.spare.set(this.most - 1 - k, o, '#f3ede0');
    }
    this.spare.done();
    const anna = (this.anna = createAnna());
    anna.scale.setScalar(1.3);
    anna.position.set(TEA[0], duvet(...TEA) + 0.05, TEA[1]);
    anna.rotation.y = -0.45;
    scene.add(anna);
    // tea, where it has been spilt
    const tea = stage.tint('#ffffff', { transparent: true, opacity: 0.74, depthWrite: false });
    this.pools = Array.from({ length: Math.min(6, this.most) }, (_, k) => {
      const m = stage.solid((p, K) => {
        K.cut(wobble(1.95, 1.7, { amp: 0.2, seed: k + 3, waves: 2.2, n: 40 }), 0, 0.045, '#d08a34', { edge: '#8f4f16', gloss: 0.95 });
        for (const [a, r] of [[0.7 + k, 0.3], [2.9 + k, 0.22], [4.6, 0.26]]) p.at(Math.cos(a) * 2.35, 0, Math.sin(a) * 2.1, 0, () => K.cut(wobble(r, r, { n: 14, seed: a }), 0, 0.045, '#d08a34', { edge: '#8f4f16', gloss: 0.95 }));
      }, { shadow: false, material: tea });
      stage.solid((p, K) => p.at(0.5 - k * 0.25, 0.05, k % 2 ? 0.45 : -0.4, { rx: 0.06, rz: 0.05, ry: k }, () => {
        K.turned([[0, 0], [0.5, 0], [0.5, 0.07], [0, 0.07]], '#efc33f', { seg: 26 });
        p.ink('#fbf3cf').disc(0.45, 26, { y: 0.074 });
        for (let q = 0; q < 8; q++) p.at(0, 0, 0, (q / 8) * TAU, () => K.cut([[0.08, 0], [0.4, -0.13], [0.42, 0], [0.4, 0.13]], 0.072, 0.008, '#f4d767'));
      }), { parent: m });
      m.visible = false;
      return m;
    });
    for (const c of cars) {
      const g = (c.fly = new THREE.Group());
      stage.solid((p, K) => waspBody(p, K, c.p.color), { parent: g });
      c.wings = [1, -1].map((s) => {
        const w = stage.solid(waspWing, { parent: g, at: [s * 0.16, 0.42, 0.36], shadow: false });
        w.scale.x = s;
        return w;
      });
      const tag = makeLabel(c.p.name, c.p.color, 1.15);
      tag.position.y = 1.55;
      g.add(tag);
      g.scale.setScalar(0.001);
      g.visible = false;
      scene.add(g);
    }
    this.puffs = makeParticles(scene, { max: 420 });
    this.confetti = makeConfetti(scene, 300);
    this.pops = makePops(scene);
    this.shake = makeShake();
    this.jump = 0;
    stage.focus?.set(0, 0, 1);
    this.place(0, 0);
  }

  // ------------------------------------------------------------------ driving

  slickAt(x, z) {
    for (const s of this.slicks) if (Math.hypot(x - s.x, z - s.z) < s.r) return s.slick;
    return '';
  }
  drive(c, dt) {
    const { tune } = this;
    for (const k of ['stun', 'daze', 'calm']) if (c[k] > 0) c[k] -= dt;
    const slick = this.slickAt(c.x, c.z);
    const hot = this.phase === 'boil' && this.holder === c;
    let speed = tune.speed * (hot ? tune.chase * (this.left < LAST ? tune.panic : 1) : 1);
    if (slick === 'jam') speed *= 0.5;
    if (c.stun > 0) speed *= 0.3;
    const [x, y] = c.joy;
    let mag = Math.min(1, Math.hypot(x, y) * 1.12);
    if (c.daze > 0) {
      c.a += dt * 15;
      mag = 0;
    } else if (mag > 0.2) {
      c.dir = Math.atan2(x, -y);
      const off = wrap(c.dir - c.a);
      c.a += clamp(off, -tune.turn * dt, tune.turn * dt);
    }
    const want = mag > 0.2 ? mag * speed * (0.45 + 0.55 * Math.max(0, Math.cos(wrap(c.dir - c.a)))) : 0;
    const grip = 1 - Math.exp(-dt * (slick === 'butter' || slick === 'tea' ? 1.1 : c.daze > 0 ? 3 : 9));
    c.vx += (Math.sin(c.a) * want - c.vx) * grip;
    c.vz += (Math.cos(c.a) * want - c.vz) * grip;
    c.kx *= Math.exp(-dt * 4.5);
    c.kz *= Math.exp(-dt * 4.5);
    c.x += (c.vx + c.kx) * dt;
    c.z += (c.vz + c.kz) * dt;
    this.walls(c);
  }
  walls(c) {
    for (const f of FOOD) {
      const [dx, dz] = [c.x - f.x, c.z - f.z];
      if (f.r) {
        const d = Math.hypot(dx, dz) || 1e-6;
        if (d >= f.r + R) continue;
        c.x = f.x + (dx / d) * (f.r + R);
        c.z = f.z + (dz / d) * (f.r + R);
        continue;
      }
      const [cs, sn] = [Math.cos(f.ry), Math.sin(f.ry)];
      const [lx, lz] = [dx * cs - dz * sn, dx * sn + dz * cs];
      const [ex, ez] = [clamp(lx, -f.w / 2, f.w / 2), clamp(lz, -f.d / 2, f.d / 2)];
      const [ox, oz] = [lx - ex, lz - ez];
      const d = Math.hypot(ox, oz);
      if (d >= R) continue;
      let [px, pz] = [ex + (ox / (d || 1)) * R, ez + (oz / (d || 1)) * R];
      if (d < 1e-6) [px, pz] = f.w / 2 - Math.abs(lx) < f.d / 2 - Math.abs(lz) ? [Math.sign(lx || 1) * (f.w / 2 + R), lz] : [lx, Math.sign(lz || 1) * (f.d / 2 + R)];
      c.x = f.x + px * cs + pz * sn;
      c.z = f.z - px * sn + pz * cs;
    }
    c.x = clamp(c.x, -X + R, X - R);
    c.z = clamp(c.z, -Z + R, Z - R);
  }
  get about() {
    return this.cars.filter((c) => !c.out && !c.air);
  }
  bump() {
    const cars = this.about;
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) {
        const [a, b] = [cars[i], cars[j]];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz);
        if (d >= 2 * R + 0.04 || d < 1e-6) continue;
        const [nx, nz] = [dx / d, dz / d];
        const push = Math.max(0, R - d / 2);
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const rel = (a.vx + a.kx - b.vx - b.kx) * nx + (a.vz + a.kz - b.vz - b.kz) * nz;
        if (rel > 1) {
          a.kx -= nx * rel * 0.5;
          a.kz -= nz * rel * 0.5;
          b.kx += nx * rel * 0.6;
          b.kz += nz * rel * 0.6;
          if (rel > 5) this.ctx.sfx.thud();
        }
        if (this.holder === a) this.pass(a, b);
        else if (this.holder === b) this.pass(b, a);
      }
  }

  // ------------------------------------------------------------------ the kettle

  /** A kettle changes roofs. */
  pass(a, b) {
    const { tune, ctx } = this;
    const since = this.time - this.passedAt;
    if (this.phase !== 'boil' || since < 0.3 || (b === this.from && since < tune.back)) return;
    this.holder = b;
    this.from = a;
    this.passedAt = this.time;
    this.passes++;
    const close = this.left < 1.4;
    if (this.left < LAST) this.late++;
    this.left = Math.max(this.left, tune.grace);
    b.stun = tune.stun;
    this.hop = { x: a.x, z: a.z, y: a.mesh ? a.mesh.userData.top : 1.5, t: 0 };
    ctx.sfx.boing();
    for (const [c, bad] of [[a, false], [b, true]]) {
      c.buzz++;
      c.bad = bad;
    }
    b.beat = 0.8;
    this.say(close ? `Just in time! ${esc(b.p.name)} has it now!` : `${esc(b.p.name)} has the kettle!`);
    this.pops?.pop(close ? 'JUST IN TIME!' : pick(['AFTER YOU!', 'I INSIST!', 'TEA?', 'NO, YOU HAVE IT!', 'ALL YOURS!']), { x: (a.x + b.x) / 2, y: 3.6, z: (a.z + b.z) / 2 }, close ? '#ffb0a0' : '#ffe08a', close ? 1.5 : 1.15);
    for (const c of this.cars) this.sendView(c);
    ctx.feel(a.p, close ? 'Just in time!' : 'Phew!', close ? 'great' : 'good');
    ctx.feel(b.p, 'Your kettle!', 'bad');
  }
  say(text) {
    this.news = text;
    this.newsAt = this.time;
  }
  /** Which roof is next? */
  offer() {
    const here = this.cars.filter((c) => !c.out);
    this.phase = 'pick';
    this.t = 0;
    this.holder = null;
    const least = Math.min(...here.map((c) => c.starts));
    this.next = pick(here.filter((c) => c.starts === least));
    this.next.starts++;
    // it wanders from one to the next, ever slower
    const n = Math.max(5, here.length * 2);
    const start = here.indexOf(this.next);
    this.hops = [];
    let t = 0.55;
    for (let k = 0; k < n; k++) {
      this.hops.push({ t, c: here[(((start - (n - 1 - k)) % here.length) + here.length) % here.length] });
      t += 0.07 + 0.17 * (k / (n - 1)) ** 2;
    }
    this.picked = t + 0.12;
    this.kettles++;
    if (this.spare) this.spare.done(this.most - this.kettles);
    const at = this.anna?.position;
    this.pops?.pop(this.kettles > 1 ? pick(['MORE TEA?', 'ANOTHER CUP?', 'ONE LUMP OR TWO?']) : 'TEA, ANYONE?', { x: at.x - 3.4, y: 3.2, z: at.z + 0.6 }, '#fffaf0', 1.5);
    this.anna?.userData.pose('present', 1.6);
    this.say('');
    for (const c of this.cars) this.sendView(c);
  }
  boil() {
    const { tune } = this;
    this.phase = 'boil';
    this.t = 0;
    this.holder = this.next;
    this.from = null;
    this.passedAt = this.time;
    this.fuse = tune.fuse * tune.shorter ** (this.kettles - 1) * (0.76 + Math.random() * 0.48);
    this.left = this.fuse;
    this.holder.buzz++;
    this.holder.bad = true;
    this.holder.beat = 0.9;
    this.ctx.sfx.clunk();
    this.whistle = this.ctx.sfx.kettle?.();
    this.say(`${esc(this.holder.p.name)} has the kettle!`);
    for (const c of this.cars) this.sendView(c);
    this.ctx.feel(this.holder.p, 'Your kettle!', 'bad');
  }
  get heat() {
    return this.phase === 'boil' ? clamp(1 - this.left / this.fuse, 0, 1) : 0;
  }
  bang() {
    const { ctx } = this;
    const c = this.holder;
    this.phase = 'bang';
    this.t = 0;
    this.holder = null;
    this.whistle?.stop();
    this.whistle = null;
    c.lives--;
    c.buzz += 2;
    c.bad = true;
    ctx.sfx.crash();
    ctx.sfx.steam();
    ctx.sfx.splash();
    this.jump = 1;
    this.awake = 3;
    this.shake?.kick(1.1);
    // the tea stays where it fell
    if (this.slicks.length < 8) {
      const pool = this.pools?.find((m) => !m.visible);
      this.slicks.push({ x: c.x, z: c.z, r: 1.75, slick: 'tea', mesh: pool, t: 0 });
      if (pool) {
        pool.visible = true;
        pool.position.set(c.x, 0.05 + this.slicks.length * 0.007, c.z);
        pool.rotation.y = c.i * 1.3;
        pool.scale.setScalar(0.01);
      }
    }
    for (const q of this.about) {
      if (q === c) continue;
      const [dx, dz] = [q.x - c.x, q.z - c.z];
      const d = Math.hypot(dx, dz) || 1;
      if (d > 5.5) continue;
      const k = 12 * (1 - d / 6);
      q.kx += (dx / d) * k;
      q.kz += (dz / d) * k;
    }
    const at = { x: c.x, y: 1.6, z: c.z };
    for (let k = 0; k < 64; k++) {
      const a = k * 2.4;
      this.puffs?.emit({ pos: at, vel: { x: Math.cos(a) * (2 + (k % 7)), y: 2 + (k % 5) * 1.8, z: Math.sin(a) * (2 + (k % 7)) }, spread: 1.6, color: k % 6 ? '#fffdf6' : '#e9f1f4', size: 1.25, grow: 2.4, life: 0.8 + (k % 4) * 0.24, drag: 2.6 });
      if (k < 46) this.puffs?.emit({ pos: at, vel: { x: Math.cos(a) * (3 + (k % 5)), y: 6 + (k % 6) * 1.5, z: Math.sin(a) * (3 + (k % 5)) }, spread: 1, color: k % 9 ? '#c98638' : '#a3182b', size: 0.36, grow: 0.6, life: 1, gravity: 20, drag: 0.4 });
    }
    this.pops?.pop('BOOM!', { x: c.x, y: 4.4, z: c.z }, '#fffaf0', 2.3);
    const from = [c.x, 0, c.z];
    if (c.lives > 0) {
      // up, and down again somewhere else
      let to = [0, 0];
      for (let k = 0; k < 30; k++) {
        to = [(Math.random() * 2 - 1) * (X - 2), (Math.random() * 2 - 1) * (Z - 2)];
        if (FOOD.every((f) => Math.hypot(f.x - to[0], f.z - to[1]) > (f.r || 2) + 1.4) && this.about.every((q) => q === c || Math.hypot(q.x - to[0], q.z - to[1]) > 3)) break;
      }
      c.air = { t: 0, dur: 1.35, from, to: [to[0], 0, to[1]], high: 7.5, spin: 2 };
      this.say(c.lives > 1 ? `${esc(c.p.name)} is all wet!` : `${esc(c.p.name)} is soaked! One more and it’s the porridge`);
    } else {
      const k = this.cars.filter((q) => q.out).length;
      const s = spoonful(k);
      c.out = this.time;
      c.air = { t: 0, dur: 1.3, from, to: [s.x, s.y, s.z], high: 9, spin: 1, slot: s };
      this.say(pick(['{n} is having porridge!', 'Bon appétit, {n}!', '{n} has gone to breakfast!']).replace('{n}', esc(c.p.name)));
    }
    for (const q of this.cars) this.sendView(q);
    ctx.feel(c.p, 'BOOM!', c.out ? 'out' : 'bad');
  }
  /** Whoever is flying. */
  sail(c, dt) {
    const f = c.air;
    f.t += dt / f.dur;
    const u = Math.min(1, f.t);
    c.x = f.from[0] + (f.to[0] - f.from[0]) * u;
    c.z = f.from[2] + (f.to[2] - f.from[2]) * u;
    c.y = f.from[1] + (f.to[1] - f.from[1]) * u + 4 * f.high * u * (1 - u);
    if (u < 1) return;
    c.air = null;
    c.vx = c.vz = c.kx = c.kz = 0;
    const { sfx } = this.ctx;
    if (!f.slot) {
      c.y = 0;
      sfx.thud();
      this.shake?.kick(0.35);
      this.walls(c);
      return this.sendView(c);
    }
    sfx.plop();
    this.stuck = this.stuck || [];
    this.stuck.push({ c, ...f.slot, t: 0 });
    for (let k = 0; k < 26; k++) this.puffs?.emit({ pos: { x: c.x, y: c.y + 0.2, z: c.z }, vel: { x: Math.cos(k * 2.4) * 2.6, y: 4 + (k % 4), z: Math.sin(k * 2.4) * 2.6 }, spread: 1, color: k % 7 ? '#e9d8b0' : '#a81e30', size: 0.42, grow: 0.7, life: 0.9, gravity: 15 });
    this.pops?.pop('BLOP!', { x: c.x, y: c.y + 2.4, z: c.z }, '#fffaf0', 1.7);
    c.wasp = { x: c.x, z: c.z, vx: 0, vz: 5, cool: 1.6, t: 0, a: 0 };
    sfx.bzz();
    this.sendView(c);
  }

  // ------------------------------------------------------------------ wasps

  buzzAbout(c, dt) {
    const { tune, ctx } = this;
    const w = c.wasp;
    w.t += dt;
    w.cool -= dt;
    const [x, y] = c.joy;
    const k = 1 - Math.exp(-dt * 3.6);
    if (w.t > 0.8) {
      w.vx += (x * tune.wasp - w.vx) * k;
      w.vz += (-y * tune.wasp - w.vz) * k;
    }
    w.x = clamp(w.x + w.vx * dt, -X - 1.5, X + 1.5);
    w.z = clamp(w.z + w.vz * dt, -Z - 4, Z + 1);
    const v = Math.hypot(w.vx, w.vz);
    if (v > 0.6) w.a += wrap(Math.atan2(w.vx, w.vz) - w.a) * Math.min(1, dt * 9);
    if (w.cool > 0 || (this.phase !== 'boil' && this.phase !== 'pick')) return;
    const q = this.about.find((o) => o.calm <= 0 && Math.hypot(o.x - w.x, o.z - w.z) < 1.35);
    if (!q) return;
    w.cool = tune.again;
    w.dive = 0.4;
    q.daze = tune.daze;
    q.calm = tune.daze + 1.3;
    const l = Math.max(1, v);
    q.kx += (w.vx / l) * 4.5;
    q.kz += (w.vz / l) * 4.5;
    q.buzz++;
    q.bad = true;
    this.stings++;
    ctx.sfx.bzz();
    this.pops?.pop('BZZT!', { x: q.x, y: 3.4, z: q.z }, '#ffe08a', 1.15);
    this.sendView(q);
    ctx.feel(q.p, 'Bzzt!', 'bad');
    ctx.feel(c.p, `Got ${q.p.name}!`, 'good');
  }

  // ------------------------------------------------------------------ one moment after the next

  step(dt) {
    this.time += dt;
    this.t += dt;
    for (const c of this.cars) this.sendView(c); // (only goes out when it says something new)
    for (const c of this.cars) {
      if (c.air) this.sail(c, dt);
      else if (!c.out) this.drive(c, dt);
      else if (c.wasp) this.buzzAbout(c, dt);
    }
    if (this.phase === 'end') return;
    this.bump();
    if (this.phase === 'wait' && this.t > 0.5) this.offer();
    else if (this.phase === 'pick') {
      const at = this.hops.filter((h) => h.t <= this.t).length;
      if (at !== this.at) {
        this.at = at;
        if (at) this.ctx.sfx.note(at % 2);
      }
      if (this.t > this.picked) this.boil();
    } else if (this.phase === 'boil') {
      const h = this.holder;
      this.left -= dt;
      this.whistle?.heat(this.heat);
      // the phone in your hand can feel it coming
      if ((h.beat -= dt) <= 0) {
        h.beat = this.left < LAST ? 0.3 : 0.95 - this.heat * 0.4;
        h.buzz++;
        h.bad = false;
        this.sendView(h);
      }
      if (this.left < LAST && Math.floor((this.left + dt) * 9) !== Math.floor(this.left * 9)) this.ctx.sfx.rattle();
      if (this.left <= 0) this.bang();
    } else if (this.phase === 'bang' && this.t > 1.75) {
      const here = this.cars.filter((c) => !c.out);
      if (here.length > 1) this.offer();
      else this.finish(here[0]);
    }
  }
  finish(w) {
    this.phase = 'end';
    this.t = 0;
    this.winner = w;
    this.ctx.sfx.crowdCheer();
    if (w) {
      w.joy = [0, 0];
      w.mesh?.userData.cheer?.(8);
      this.confetti?.burst({ x: w.x, y: 2.5, z: w.z }, [w.p.color, '#eec064', '#fffaf0'], 150, 8);
    }
    this.anna?.userData.pose('cheer', 6);
    for (const c of this.cars) this.sendView(c);
  }

  // ------------------------------------------------------------------ phones

  view(p) {
    const c = this.cars.find((x) => x.p === p);
    const h = this.phase === 'boil' ? this.holder : null;
    let text = 'Tea is on its way. Keep moving!';
    if (this.phase === 'end') text = this.winner === c ? (c.lives === this.lives ? 'Dry as a bone. Well driven!' : 'The driest of them all. Well driven!') : 'That was breakfast.';
    else if (c.air) text = 'Wheeeeeee!';
    else if (c.out) text = c.wasp ? 'You’re a wasp now. Bother somebody!' : '';
    else if (h === c) text = this.left < LAST ? 'It’s going to blow! BUMP SOMEBODY!' : 'The kettle is on YOUR roof! Bump somebody!';
    else if (h) text = `${h.p.name} has the kettle. Keep away!`;
    else if (this.phase === 'pick') text = 'Whose roof is next?';
    return { screen: 'mg', controls: 'joystick', name: 'Boiling Over', text, buzz: c.buzz, bad: c.bad };
  }
  sendView(c) {
    const v = this.view(c.p);
    const key = `${v.text}|${v.buzz}`;
    if (key === c.seen) return;
    c.seen = key;
    this.ctx.setView(c.p, v);
  }
  input(p, msg) {
    const c = this.cars.find((x) => x.p === p);
    if (c && msg.t === 'joy') c.joy = [clamp(Number(msg.x) || 0, -1, 1), clamp(Number(msg.y) || 0, -1, 1)];
  }

  // ------------------------------------------------------------------ what you see

  updateCamera(dt) {
    const s = this.shake?.offset(dt);
    this.camera.position.set(0, 19.6, 19.2);
    if (s) this.camera.position.addScaledVector(s, 0.7);
    this.camera.lookAt(0, 0, -4.4);
  }
  /** Where the kettle sits on a car. */
  roof(c) {
    return [c.x, c.y + (c.mesh.userData.top ?? 1.5), c.z];
  }
  place(dt, t) {
    const { kettle, phase } = this;
    for (const c of this.cars) {
      const m = c.mesh;
      const k = this.stuck?.find((s) => s.c === c);
      if (k) {
        k.t += dt;
        const wob = Math.exp(-k.t * 2.2) * Math.sin(k.t * 13) * 0.16;
        m.position.set(k.x, k.y - 0.25 * smooth(0, 1.2, k.t), k.z);
        m.rotation.set(k.tilt + wob, k.a, wob, 'YXZ');
        m.userData.state.moving = Math.max(0, 1 - k.t * 0.5);
        continue;
      }
      m.position.set(c.x, c.y, c.z);
      if (c.air) {
        const u = c.air.t;
        const s = c.air.slot;
        m.rotation.set((s ? s.tilt : 0) * u + c.air.spin * TAU * u, s ? c.a + wrap(s.a - c.a) * u : c.a, 0, 'YXZ');
        m.userData.state.moving = 1;
      } else {
        const hot = this.holder === c ? this.heat : 0;
        m.rotation.set(0, c.a, Math.sin(t * 40) * 0.03 * hot, 'YXZ');
        m.userData.state.moving = clamp(Math.hypot(c.vx, c.vz) / 8, 0, 1);
      }
      m.userData.label.position.y = c.tag + (this.holder === c && phase === 'boil' ? 2.2 : 0);
      m.userData.label.visible = !c.out;
    }
    // the kettle: in Anna's hands, over one head after another, or on a roof
    kettle.visible = phase === 'pick' || phase === 'boil';
    if (phase === 'pick') {
      const n = this.hops.filter((h) => h.t <= this.t).length;
      const a = n ? this.roof(this.hops[n - 1].c) : [TEA[0] - 1.9, 1, TEA[1] + 0.9];
      const b = this.roof((this.hops[n] || this.hops[n - 1]).c);
      const [t0, t1] = [n ? this.hops[n - 1].t : 0, this.hops[n]?.t ?? this.picked];
      const u = clamp((this.t - t0) / (t1 - t0), 0, 1);
      const last = !this.hops[n];
      const e = u * u * (3 - 2 * u);
      const up = last ? 1.5 * (1 - u * u) : 1.5 + Math.sin(u * Math.PI) * (n ? 0.8 : 5);
      kettle.position.set(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e + (n ? up : up * u), a[2] + (b[2] - a[2]) * e);
      kettle.rotation.set(0, t * 3, Math.sin(t * 14) * 0.08);
      this.jam.visible = true;
    } else if (phase === 'boil') {
      const at = this.roof(this.holder);
      const heat = this.heat;
      const h = this.hop;
      let u = 1;
      if (h) {
        h.t += dt / 0.2;
        u = Math.min(1, h.t);
        if (u >= 1) this.hop = null;
      }
      const from = h || { x: at[0], y: at[1], z: at[2] };
      const shiver = heat ** 2 * 0.06;
      kettle.position.set(from.x + (at[0] - from.x) * u + Math.sin(t * 61) * shiver, from.y + (at[1] - from.y) * u + Math.sin(u * Math.PI) * 1.7, from.z + (at[2] - from.z) * u + Math.cos(t * 53) * shiver);
      kettle.rotation.set(Math.sin(t * 47) * shiver * 1.6, this.holder.a + 0.6, Math.sin(t * 39) * shiver * 1.6);
      const swell = 1.12 * (1 + heat ** 3 * 0.2 + Math.sin(t * (10 + heat * 30)) * 0.03 * heat);
      kettle.scale.set(swell, swell * (1 + Math.sin(t * 25) * 0.04 * heat), swell);
      this.lid.position.y = 0.96 + Math.max(0, Math.sin(t * (16 + heat * 26))) * 0.34 * heat;
      this.lid.rotation.z = Math.sin(t * 31) * 0.22 * heat;
      // white, then pink, then the colour of trouble
      this.skin.color.set('#f3ede0').lerp(HOT, smooth(0.25, 1, heat));
      this.skin.emissive.set('#ff3a10');
      this.skin.emissiveIntensity = 0.55 * smooth(0.5, 1, heat) * (this.left < LAST ? 0.8 + 0.5 * Math.sin(t * 24) : 1);
      const [dx, dz] = [Math.cos(kettle.rotation.y), -Math.sin(kettle.rotation.y)];
      const rate = 5 + heat * 44;
      if (Math.random() < dt * rate) this.puffs.emit({ pos: { x: kettle.position.x + dx * 1.7, y: kettle.position.y + 1.3, z: kettle.position.z + dz * 1.7 }, vel: { x: dx * (1.5 + heat * 4), y: 1.8 + heat * 4, z: dz * (1.5 + heat * 4) }, spread: 0.7, color: '#fffdf6', size: 0.38 + heat * 0.5, grow: 2.1, life: 0.55 + heat * 0.35 });
      if (this.left < LAST && Math.random() < dt * 30) this.puffs.emit({ pos: { x: kettle.position.x, y: kettle.position.y + 1.3, z: kettle.position.z }, vel: { x: 0, y: 3.5, z: 0 }, spread: 2.2, color: '#fffdf6', size: 0.7, grow: 2, life: 0.7 });
    } else {
      this.skin.color.set('#f3ede0');
      this.skin.emissiveIntensity = 0;
    }
    if (this.shoo != null) this.shoo += dt;
    for (const c of this.cars) {
      const w = c.wasp;
      c.fly.visible = !!w && !(this.shoo > 1.5);
      if (!w) continue;
      const up = smooth(0, 0.9, w.t);
      if (w.dive > 0) w.dive -= dt;
      const dip = w.dive > 0 ? Math.sin((w.dive / 0.4) * Math.PI) : 0;
      c.fly.position.set(w.x + Math.sin(t * 5 + c.i) * 0.18, 1.6 + 1.7 * up + Math.sin(t * 7 + c.i * 2) * 0.16 - dip * 1.2, w.z);
      if (this.shoo) c.fly.position.y += this.shoo ** 2 * 14;
      c.fly.rotation.set(0.12 + dip * 0.6, w.a, Math.sin(t * 6 + c.i) * 0.12, 'YXZ');
      c.fly.scale.setScalar(1.05 * up + 0.001);
      c.wings.forEach((q, i) => (q.rotation.z = (i ? -1 : 1) * (0.35 + Math.sin(t * 71 + c.i) * 0.75)));
    }
  }

  effects(dt, t) {
    this.place(dt, t);
    for (const c of this.cars) {
      const m = c.mesh;
      m.userData.tick(dt, t);
      if (c.out || c.air) continue;
      const v = Math.hypot(c.vx, c.vz);
      const s = this.slickAt(c.x, c.z);
      if (v > 4 && s && Math.random() < dt * 26) this.puffs.emit({ pos: { x: c.x, y: 0.15, z: c.z }, vel: { x: -c.vx * 0.2, y: 2.6, z: -c.vz * 0.2 }, spread: 1.6, color: { butter: '#f2cf62', tea: '#d08a34', jam: '#a3182b' }[s], size: 0.26, grow: 0.5, life: 0.5, gravity: 12 });
      if (c.daze > 0 && Math.random() < dt * 20) this.puffs.emit({ pos: { x: c.x, y: 2.2, z: c.z }, vel: { x: 0, y: 1.4, z: 0 }, spread: 1.8, color: '#ffd75a', size: 0.4, life: 0.5, additive: true });
    }
    for (const s of this.slicks) if (s.mesh && s.t < 1) {
      s.t = Math.min(1, s.t + dt * 3.4);
      s.mesh.scale.setScalar(1 - (1 - s.t) ** 3);
    }
    // breakfast is having a morning of its own
    this.jump = Math.max(0, this.jump - dt * 1.5);
    const near = this.phase === 'boil' && this.left < LAST ? 1 - this.left / LAST : 0;
    this.food.forEach((m, i) => {
      const hop = this.jump > 0 ? Math.abs(Math.sin((1 - this.jump) * Math.PI * 2.4 + i * 0.2)) * this.jump * 1.3 : 0;
      m.position.y = hop + Math.abs(Math.sin(t * 34 + i * 2.1)) * 0.1 * near;
      m.rotation.z = Math.sin(t * 41 + i) * 0.045 * near + Math.sin(this.jump * 9 + i) * 0.14 * this.jump;
    });
    this.feet.forEach((f, i) => {
      const s = i ? 1 : -1;
      const beat = Math.max(0, Math.sin(t * 4.4 + i * Math.PI)) ** 2;
      const calm = 1 - near;
      f.rotation.x = -0.05 - beat * 0.13 * calm + near * 0.16 - this.jump * 0.3;
      f.rotation.z = -s * (0.05 + Math.sin(t * 1.3 + i) * 0.03 + this.jump * 0.34) + Math.sin(t * 37 + i) * 0.03 * near;
      f.position.y = HEEL + Math.sin(this.jump * Math.PI) * 1.5;
    });
    this.toe.rotation.z = Math.sin(t * 2.6) * 0.16 + Math.sin(t * 30) * 0.1 * near;
    this.awake = Math.max(0, (this.awake || 0) - dt);
    this.eyes[0].visible = this.awake <= 0;
    this.eyes[1].visible = this.awake > 0;
    const breath = Math.sin(t * 1.5) * 0.022;
    this.cat.scale.set(1 - breath * 0.5 + this.jump * 0.06, 1 + breath + this.jump * 0.16, 1 - breath * 0.5);
    this.cat.position.y = duvet(...CAT) + 0.05 + Math.sin(this.jump * Math.PI) * 1.1;
    if (Math.random() < dt * 1.6) this.puffs.emit({ pos: { x: FOOD[0].x + (Math.random() - 0.5), y: 1.9, z: FOOD[0].z }, vel: { x: 0.2, y: 0.9, z: 0 }, spread: 0.2, color: '#ffffff', size: 0.4, grow: 1.8, life: 1.5, opacity: 0.4 });
    const h = this.phase === 'boil' ? this.holder : null;
    this.anna.userData.look?.(h ? LOOK.set(h.x, 1, h.z) : null);
    this.anna.userData.tick(dt, t);
    this.puffs.update(dt);
    this.confetti.update(dt);
    this.pops.update(dt);
    this.updateCamera(dt);
  }

  board() {
    const { lives } = this;
    const hot = this.phase === 'boil' ? this.holder : null;
    const chips = chipsHud(this.ctx.players, (p) => {
      const c = this.cars.find((q) => q.p === p);
      if (c.out) return 'wasp';
      return lives > 1 ? '●'.repeat(c.lives) + `<s>${'●'.repeat(lives - c.lives)}</s>` : c === hot ? 'tea!' : 'dry';
    }, (p) => {
      const c = this.cars.find((q) => q.p === p);
      return c.out ? 'out' : c === hot ? 'hot' : '';
    });
    if (this.phase === 'end') return `${chips}${this.winner ? `<div class="mg-big">${esc(this.winner.p.name)} ${this.winner.lives === lives ? 'stayed dry' : 'is the driest'}!</div>` : ''}`;
    const news = this.news && this.time - this.newsAt < 1.7 ? `<div class="mg-news">${this.news}</div>` : '';
    return `${chips}${news}`;
  }

  play() {
    const { engine, hud } = this.ctx;
    this.running = true;
    this.t = 0;
    for (const c of this.cars) this.sendView(c);
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.step(dt);
        if (!this.ctx.sim) this.effects(dt, t);
        hud.mg(this.board());
        if (this.phase !== 'end' || this.t < 2.4) return;
        this.running = false;
        this.off();
        const results = rankBy(this.cars.map((c) => ({ id: c.p.id, value: c.out || 1e6, label: c.out ? `porridge after ${Math.round(c.out)} s` : c.lives === this.lives ? 'dry as a bone' : 'only a little damp' })), true);
        this.off = this.ctx.sim ? null : engine.onUpdate((d, tt) => this.effects(d, tt));
        resolve(results);
      });
    });
  }

  /** The wasps have had their fun: off they go. */
  victory(winners) {
    this.shoo = 0;
    return this.cars.filter((c) => winners.includes(c.p) && !c.out).map((c) => c.mesh);
  }

  labState() {
    return { scores: Object.fromEntries(this.cars.map((c) => [c.p.id, c.out ? c.out : this.time + 1 + c.lives * 20])), out: [] };
  }
  labExtra() {
    return { passes: this.passes / this.kettles, late: this.late / this.kettles, stings: this.stings, kettles: this.kettles };
  }
  dispose() {
    this.whistle?.stop();
    this.off?.();
  }
}
const HOT = new THREE.Color('#ff4a1c');
const LOOK = new THREE.Vector3();

/** Runs from the kettle, or after somebody with it; looks further ahead the better it is. */
function bot(game, p, skill, rng) {
  const c = game.cars.find((x) => x.p === p);
  let wait = rng() * 0.2;
  let prey = null;
  let preyT = 0;
  const side = rng() < 0.5 ? -1 : 1;
  const blocked = (x, z) => {
    if (Math.abs(x) > X - R * 0.8 || Math.abs(z) > Z - R * 0.8) return 1;
    return FOOD.some((f) => Math.hypot(x - f.x, z - f.z) < (f.r || 1.7) + R * 0.85) ? 1 : 0;
  };
  /** The best of sixteen ways to go. */
  const choose = (from, value) => {
    let best = -1e9;
    let to = 0;
    for (let k = 0; k < 16; k++) {
      const a = ((k + rng() * 0.5) / 16) * TAU;
      const [sx, cz] = [Math.sin(a), Math.cos(a)];
      let g = (rng() - 0.5) * (1 - skill) * 4;
      for (let d = 0.8; d <= 3.4; d += 0.65) if (blocked(from.x + sx * d, from.z + cz * d)) {
        g -= (4 - d) * 2.4;
        break;
      }
      for (const s of game.slicks) if (Math.hypot(from.x + sx * 1.6 - s.x, from.z + cz * 1.6 - s.z) < s.r) g -= 1.6 * skill;
      g += value(from.x + sx * 2.2, from.z + cz * 2.2, sx, cz);
      if (g > best) [best, to] = [g, a];
    }
    return to;
  };
  return {
    step(dt, t, view, send) {
      if (!game.running || game.phase === 'end') return;
      if ((wait -= dt) > 0) return;
      wait = 0.09 + (1 - skill) * 0.22 + rng() * 0.07;
      const go = (a, k = 1) => send({ t: 'joy', x: Math.sin(a) * k, y: -Math.cos(a) * k });
      const others = game.about.filter((o) => o !== c);
      preyT -= wait;
      if (c.out) {
        if (!c.wasp) return;
        if (!prey || prey.out || preyT <= 0) {
          prey = others.length ? others[Math.floor(rng() * others.length)] : null;
          preyT = 2.5 + rng() * 2;
        }
        if (!prey) return go(rng() * TAU, 0.5);
        const w = c.wasp;
        return go(Math.atan2(prey.x + prey.vx * 0.3 - w.x, prey.z + prey.vz * 0.3 - w.z) + (rng() - 0.5) * 0.7, w.cool > 1 ? 0.5 : 0.95);
      }
      if (c.air) return;
      const h = game.phase === 'boil' ? game.holder : null;
      if (h === c) {
        // whoever is nearest, allowing for how fast they are getting away
        const can = others.filter((o) => o !== game.from || game.time - game.passedAt > game.tune.back - 0.25);
        if (!can.length) return go(choose(c, (x, z) => -Math.hypot(x, z) * 0.1));
        if (!prey || !can.includes(prey) || preyT <= 0) {
          const cost = (o) => Math.hypot(o.x - c.x, o.z - c.z) + (o.vx * (o.x - c.x) + o.vz * (o.z - c.z)) * 0.06 * skill - (Math.abs(o.x) > X - 2.4 || Math.abs(o.z) > Z - 2.2 ? 1.5 * skill : 0) + rng() * (1 - skill) * 5;
          prey = can.map((o) => [cost(o), o]).sort((a, b) => a[0] - b[0])[0][1];
          preyT = 0.5 + (1 - skill) * 1.2;
        }
        const d = Math.hypot(prey.x - c.x, prey.z - c.z);
        const lead = Math.min(0.75, d / 9) * skill;
        const [tx, tz] = [prey.x + (prey.vx + prey.kx) * lead, prey.z + (prey.vz + prey.kz) * lead];
        if (d < 2.6) return go(Math.atan2(tx - c.x, tz - c.z));
        return go(choose(c, (x, z) => -Math.hypot(tx - x, tz - z) * 3));
      }
      // nobody wants to stand in a corner, or near whoever has it
      const back = h === null || (game.from === c && game.time - game.passedAt < game.tune.back - 0.4);
      const care = back ? 0.35 : 1;
      go(choose(c, (x, z, sx, cz) => {
        let g = -((Math.abs(x) / X) ** 4 + (Math.abs(z) / Z) ** 4) * 2.2 * (0.4 + skill * 0.6);
        if (h) {
          const [hx, hz] = [h.x + h.vx * 0.3 * skill, h.z + h.vz * 0.3 * skill];
          const d = Math.hypot(x - hx, z - hz);
          g += Math.min(d, 7) * 1.5 * care;
          // round and round the egg
          const [ex, ez] = [c.x - hx, c.z - hz];
          const l = Math.hypot(ex, ez) || 1;
          if (l < 5) g += ((sx * ez - cz * ex) / l) * side * 0.9 * skill;
        }
        for (const o of others) if (o !== h) g -= Math.max(0, 2.6 - Math.hypot(x - o.x, z - o.z)) * 0.8;
        for (const o of game.cars) if (o.wasp && o.wasp.cool < 0.8) g -= Math.max(0, 3 - Math.hypot(x - o.wasp.x, z - o.wasp.z)) * 1.1 * skill;
        return g;
      }), h ? 1 : 0.7);
    },
  };
}

export default {
  id: 'boiling-over',
  ownEnd: true, // (says itself how it ended)
  name: 'Boiling Over',
  howTo: 'Somebody has stuck a whistling kettle to a roof, with jam. If it’s on yours, bump into another car and it’s theirs. Whoever is wearing it when it blows ends up head first in the porridge, and comes back as a wasp. The last dry driver wins.',
  controlsText: 'Steer',
  practice: 18,
  create: (ctx) => new BoilingOver(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { speed: [7, 9, 0.25], chase: [1.04, 1.25, 0.03], panic: [1, 1.25, 0.04], fuse: [8, 14, 0.5], shorter: [0.78, 0.95, 0.02], back: [0.7, 1.6, 0.1], stun: [0.2, 0.7, 0.05], daze: [0.3, 0.9, 0.05], again: [2.5, 6, 0.3] },
  labGoals: { duration: [30, 80] },
  labChecks: (records) => {
    const all = (k) => records.map((q) => q.extra?.[k]).filter(Number.isFinite);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return [
      { name: 'passes a kettle', value: mean(all('passes')), lo: 2.5, hi: 7, softLo: 1, softHi: 12, weight: 1 },
      { name: 'in the last two seconds', value: mean(all('late')), lo: 0.35, hi: 1.6, softLo: 0.1, softHi: 3, weight: 1 },
      { name: 'stings', value: mean(all('stings')), lo: 2, hi: 24, softLo: 0, softHi: 45, weight: 0.5 },
    ];
  },
};
