import * as THREE from 'three';
import { chipsHud, makeConfetti, makeParticles, makePops, makeShake, rankBy } from './common.js';
import { BOOTS, makeBoot } from './bootPuzzles.js';
import { createAnna } from '../world/anna.js';
import { makeLabel } from '../world/car.js';
import { esc } from '../hud.js';
import { BRASS, CARD, CRAFT, KIND, makeSet } from '../world/model/stage.js';
import { rng } from '../world/nye/util.js';
import { LUGGAGE, fits, paintPiece, pieceLine, squares } from '../../shared/luggage.js';
import { count } from '../../shared/svenska.js';

/**
 * Pack the Boot: a row of garages on the first morning of the holidays. Grandma throws your things
 * out of the window, you cram them into the boot on your phone, and slam the lid. Then the house
 * swallows the car and hands you a bigger one. Three boots, and whoever shuts the last one first is
 * off. (There is always one more thing.)
 */

const TAU = Math.PI * 2;
const CELL = 0.46; // one square of luggage
const DEEP = 0.74; // how deep a boot is…
const SILL = 0.98; // …and how high its floor
const LONG = 3.3; // a car
const TAIL = 1.15; // where the tail of a parked car is
const AWAY = 6; // how far it drives into the house
const FRONT = -3.1; // the fronts of the houses
const GATE = [3.55, 3.8]; // the garage doors
const ROAD = 7.1; // the middle of the lane they leave by
const FLAT = 4.25; // where the flats begin
const WIN = { w: 1.9, h: 1.7, y: 4.95 };
const EAVES = 7.05;
const RISE = 1.75;
const BALCONY = 4.55;

// lab:tuning:start
const TUNING = {
  cap: 105, // nobody packs for longer than this
  last: 14, // what the others get once the first one is off
  patience: 14, // seconds without getting anywhere, and the phone shows where something goes…
  behind: 4, // …so much sooner for every boot you are behind
  again: 4.5, // and until the next hint
};
// "One more thing!": what she still finds for each boot, and how many of them the first one who tries to
// shut it gets, the second, and so on. (Grandma has her favourites: the ones who are ahead.)
const MORE = [
  { things: [], n: [0] },
  { things: ['goldfish'], n: [1, 1, 0] },
  { things: ['cheese', 'goldfish', 'duck'], n: [3, 2, 1, 1, 0] },
];
// lab:tuning:end

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const ease = (u) => u * u * (3 - 2 * u);
const plain = { gloss: 0.35 };
const paint = { gloss: 0.72 };
const chrome = { kind: KIND.metal, gloss: 0.75 };

// ==================================================================== the street

/** The paving in front of the garages, and what the children have drawn on it. at: x of the free spots. */
function paintPaving(g, W, H, wide, at) {
  const u = W / wide;
  g.fillStyle = '#b9ab94';
  g.fillRect(0, 0, W, H);
  const R = rng(5);
  const [sw, sh] = [1.15 * u, 0.62 * u];
  for (let j = 0; j * sh < H; j++)
    for (let i = -1; i * sw < W; i++) {
      const v = 0.93 + R() * 0.12;
      g.fillStyle = `rgb(${(208 * v) | 0},${(194 * v) | 0},${(170 * v) | 0})`;
      g.beginPath();
      g.roundRect((i + (j % 2) / 2) * sw + 0.03 * u, j * sh + 0.03 * u, sw - 0.06 * u, sh - 0.06 * u, 0.06 * u);
      g.fill();
    }
  // chalk
  g.lineCap = g.lineJoin = 'round';
  const line = (color, draw, w = 0.07) => {
    g.strokeStyle = color;
    g.lineWidth = w * u;
    g.beginPath();
    draw();
    g.stroke();
  };
  const chalk = [
    () => {
      // hopscotch
      const s = 0.62 * u;
      [[0], [0], [-0.5, 0.5], [0], [-0.5, 0.5], [0]].forEach((row, j) => row.forEach((x) => line('#fbf4e4', () => g.rect((x - 0.5) * s, -(j + 1) * s, s, s), 0.055)));
      g.fillStyle = '#fbf4e4';
      g.font = `700 ${s * 0.6}px Saira, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      [[0, 0], [0, 1], [-0.5, 2], [0.5, 2], [0, 3], [-0.5, 4], [0.5, 4], [0, 5]].forEach(([x, j], k) => g.fillText(k + 1, x * s, -(j + 0.47) * s));
    },
    () => {
      // the sun, laughing
      line('#ffd36a', () => g.arc(0, -1.7 * u, 0.52 * u, 0, TAU));
      for (let k = 0; k < 11; k++) line('#ffd36a', () => {
        const a = (k / 11) * TAU;
        g.moveTo(Math.cos(a) * 0.68 * u, -1.7 * u + Math.sin(a) * 0.68 * u);
        g.lineTo(Math.cos(a) * 0.98 * u, -1.7 * u + Math.sin(a) * 0.98 * u);
      });
      line('#ffd36a', () => g.arc(0, -1.68 * u, 0.26 * u, 0.3, Math.PI - 0.3), 0.055);
      for (const s of [-1, 1]) line('#ffd36a', () => g.arc(s * 0.17 * u, -1.86 * u, 0.02 * u, 0, TAU), 0.055);
    },
    () => {
      // a house with a cat
      line('#f5a8b8', () => {
        g.rect(-0.8 * u, -1.7 * u, 1.2 * u, 1 * u);
        g.moveTo(-0.95 * u, -1.7 * u);
        g.lineTo(-0.2 * u, -2.4 * u);
        g.lineTo(0.55 * u, -1.7 * u);
        g.rect(-0.4 * u, -1.25 * u, 0.36 * u, 0.55 * u);
      });
      line('#a9d4ee', () => {
        g.arc(1.05 * u, -1.15 * u, 0.25 * u, 0, TAU);
        g.moveTo(0.86 * u, -1.33 * u);
        g.lineTo(0.84 * u, -1.56 * u);
        g.lineTo(1.0 * u, -1.4 * u);
        g.moveTo(1.24 * u, -1.33 * u);
        g.lineTo(1.26 * u, -1.56 * u);
        g.lineTo(1.1 * u, -1.4 * u);
      }, 0.06);
    },
    () => {
      // a rocket
      line('#a9d4ee', () => {
        g.moveTo(-0.3 * u, -0.8 * u);
        g.quadraticCurveTo(-0.42 * u, -2 * u, 0, -2.6 * u);
        g.quadraticCurveTo(0.42 * u, -2 * u, 0.3 * u, -0.8 * u);
        g.closePath();
        g.moveTo(-0.32 * u, -1.2 * u);
        g.lineTo(-0.7 * u, -0.7 * u);
        g.lineTo(-0.3 * u, -0.8 * u);
        g.moveTo(0.32 * u, -1.2 * u);
        g.lineTo(0.7 * u, -0.7 * u);
        g.lineTo(0.3 * u, -0.8 * u);
      });
      line('#ff9d7a', () => {
        g.moveTo(-0.18 * u, -0.7 * u);
        g.lineTo(-0.1 * u, -0.3 * u);
        g.lineTo(0, -0.6 * u);
        g.lineTo(0.1 * u, -0.3 * u);
        g.lineTo(0.18 * u, -0.7 * u);
      });
      line('#fbf4e4', () => g.arc(0, -1.75 * u, 0.15 * u, 0, TAU), 0.06);
    },
  ];
  g.globalAlpha = 0.85;
  at.forEach((x, i) => {
    g.save();
    g.translate((x + wide / 2) * u, H - 0.35 * u);
    g.rotate((R() - 0.5) * 0.2);
    chalk[i % chalk.length]();
    g.restore();
  });
  g.globalAlpha = 1;
}

function flowers(K, w, y, z, seed) {
  const R = rng(seed);
  const n = Math.round(w / 0.17);
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.5) / n - 0.5) * w;
    K.orb(x, y + R() * 0.05, z + (R() - 0.5) * 0.18, 0.13, ['#5f9150', '#6f9f4f', '#83b05a'][k % 3], { seg: 7, kind: CRAFT.mache });
    if (R() < 0.8) K.orb(x + (R() - 0.5) * 0.08, y + 0.12 + R() * 0.12, z + 0.05 + R() * 0.12, 0.085 + R() * 0.03, ['#d8472f', '#f6f0e2', '#e6b04e', '#d8607a'][Math.floor(R() * 4)], { seg: 7, kind: CRAFT.paper });
  }
}

/** One house: a garage below, a flat with a window above. open: the garage is a player's. */
function house(S, x, w, i, { color, open, end }) {
  const { kit: K, pen: p, C } = S;
  const wall = ['#f1e2c3', '#a9c0cc', '#eec49a', '#b9c9a4', '#e6b3a4', '#efd596', '#bcd2c6'][i % 7];
  const [gw, gh] = GATE;
  const deep = AWAY + 1.2;
  const pier = (w - gw) / 2;
  const R = rng(i * 7 + 3);
  p.at(x, 0, FRONT, 0, () => {
    // the ground floor: brick, with a doorway for a car
    const brick = { kind: KIND.brick, bevel: 0 };
    const bricks = ['#d3a183', '#c99478'][i % 2];
    for (const s of [-1, 1]) K.block(pier, gh, deep, bricks, { x: (s * (gw + pier)) / 2, z: -deep / 2, ...brick });
    K.block(w, FLAT - gh, deep, bricks, { y: gh, z: -deep / 2, ...brick });
    K.block(gw + 0.34, 0.26, 0.2, C.stoneLight, { y: gh - 0.04, z: 0.06, kind: KIND.stone, bevel: 0.04 });
    for (const s of [-1, 1]) K.block(0.17, gh - 0.02, 0.16, C.stoneLight, { x: s * (gw / 2 + 0.085), z: 0.04, kind: KIND.stone, bevel: 0.03 });
    if (open) {
      const back = -deep + 0.1;
      p.ink('#4a352b', { glow: 0.1 }).quad([-gw / 2, 0, back], [gw / 2, 0, back], [gw / 2, gh, back], [-gw / 2, gh, back]);
      p.ink('#7a6a5c').quad([-gw / 2, 0.012, 0.1], [gw / 2, 0.012, 0.1], [gw / 2, 0.012, -deep], [-gw / 2, 0.012, -deep], null, [1, 1, 0.45, 0.45]);
      // a shelf of paint, a spare wheel and one bare bulb
      for (const y of [1.75, 2.75]) {
        K.block(gw - 0.5, 0.09, 0.4, C.wood, { y, z: back + 0.25, bevel: 0, kind: KIND.wood, glow: 0.1 });
        for (let k = 0; k < 6; k++) p.at((k - 2.5) * 0.48 + R() * 0.1, y + 0.09, back + 0.27, 0, () => p.ink(['#c8402f', '#e6b04e', '#2f6f86', '#efe6d6', '#4f7a5c'][Math.floor(R() * 5)], { glow: 0.16 }).cyl(0.15, 0.15, 0.22 + R() * 0.3, 10));
      }
      p.at((i % 2 ? -1 : 1) * 1.05, 0.95, back + 0.2, { rx: Math.PI / 2 }, () => K.turned([[0.26, -0.12], [0.5, -0.12], [0.55, 0], [0.5, 0.12], [0.26, 0.12]], '#3a3436', { seg: 20 }));
      K.rod([0, gh, -2.4], [0, gh - 0.45, -2.4], 0.02, '#2a2426');
      K.orb(0, gh - 0.55, -2.4, 0.13, '#ffe3a0', { seg: 12, glow: 1 });
      K.slab(gw, deep, 0.7, 0, -deep / 2 - 0.4);
    } else {
      // nobody at home: two painted doors
      for (const s of [-1, 1]) {
        p.at((s * gw) / 4, 0, -0.12, 0, () => {
          for (let k = 0; k < 5; k++) K.block(gw / 10 - 0.02, gh - 0.12, 0.1, color, { x: (k - 2) * (gw / 10), y: 0.05, bevel: 0.02, kind: KIND.wood });
          for (const y of [0.4, gh - 0.75]) K.block(gw / 2 - 0.1, 0.2, 0.06, CARD, { y, z: 0.07, bevel: 0.02, kind: KIND.wood });
          p.at(0, gh / 2 - 0.08, 0.075, { rz: s * 0.98 }, () => K.block(gh * 0.71, 0.17, 0.05, CARD, { y: -0.085, bevel: 0.02, kind: KIND.wood }));
        });
        K.orb(s * 0.16, 1.7, 0, 0.07, BRASS, { seg: 8, ...chrome });
      }
    }
    K.lantern(-(gw + pier) / 2 - 0.02, 2.7, 0.16, 0.9);

    // the flat
    const flat = { kind: KIND.print, foot: 0.86, head: 0.8, footH: 0.4, headH: 0.4 };
    const sw = (w - WIN.w) / 2;
    const h = EAVES - FLAT;
    for (const s of [-1, 1]) K.wall(sw, h, 1.3, wall, { x: (s * (WIN.w + sw)) / 2, y: FLAT, z: -0.65, ...flat });
    K.wall(WIN.w, WIN.y - FLAT, 1.3, wall, { y: FLAT, z: -0.65, ...flat, head: 1 });
    K.wall(WIN.w, EAVES - WIN.y - WIN.h, 1.3, wall, { y: WIN.y + WIN.h, z: -0.65, ...flat, foot: 1 });
    K.wall(w, h, deep - 1.4, wall, { y: FLAT, z: -1.4 - (deep - 1.4) / 2 - 1, ...flat });
    K.block(w + 0.02, 0.16, 0.16, C.trim, { y: FLAT - 0.05, z: 0.05, bevel: 0.03 });
    K.block(w + 0.02, 0.18, 0.18, C.trim, { y: EAVES - 0.17, z: 0.06, bevel: 0.03 });
    // the room behind the window: wallpaper, a picture, a lamp
    const papers = ['#b9534a', '#5f8a86', '#c98d3e', '#7a6f9a', '#5f8f5f', '#a8607a'];
    const [x0, x1, y0, y1, zb] = [-WIN.w / 2 - 0.4, WIN.w / 2 + 0.4, WIN.y - 0.3, WIN.y + WIN.h + 0.2, -2.35];
    p.ink(papers[i % 6], { kind: KIND.print, glow: 0.26 }).quad([x0, y0, zb], [x1, y0, zb], [x1, y1, zb], [x0, y1, zb]);
    for (let k = 0; k < 7; k++) p.ink('#fff3d8', { glow: 0.2 }).box(0.05, y1 - y0, 0.01, { x: x0 + 0.2 + k * 0.38, y: y0, z: zb + 0.01 });
    for (const s of [-1, 1]) p.ink(papers[i % 6], { glow: 0.12 }).quad(...(s < 0 ? [[x0, y0, 0], [x0, y0, zb], [x0, y1, zb], [x0, y1, 0]] : [[x1, y0, zb], [x1, y0, 0], [x1, y1, 0], [x1, y1, zb]]));
    p.at(-0.55, WIN.y + 0.95, zb + 0.05, 0, () => {
      K.block(0.62, 0.62, 0.06, BRASS, { y: -0.31, bevel: 0.03, ...chrome });
      p.ink(['#86a6bd', '#eccf9d', '#9db795'][i % 3], { glow: 0.2 }).picture(0, 0, 0.04, 0.46, 0.46, null);
      K.orb(0, -0.04, 0.05, 0.12, '#7a4a28', { seg: 10 });
    });
    p.at(0.72, WIN.y + WIN.h + 0.1, zb + 0.7, 0, () => {
      K.rod([0, 0.2, 0], [0, -0.42, 0], 0.02, '#4a4245');
      K.turned([[0.26, -0.62], [0.12, -0.38], [0.02, -0.36]], '#ffdf9c', { seg: 14, glow: 0.8 });
    });
    if (!open) {
      // drawn curtains
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) K.block(WIN.w / 8 - 0.01, WIN.h, 0.12, k % 2 ? '#f3ead6' : '#e4d6bb', { x: s * (WIN.w / 16 + (k * WIN.w) / 8), y: WIN.y, z: -0.6 + (k % 2) * 0.05, bevel: 0.05, kind: CRAFT.cloth });
    }
    // round the window: a frame, shutters, a box of flowers
    const f = 0.12;
    for (const s of [-1, 1]) K.block(f, WIN.h + f * 2, 0.2, C.trim, { x: s * (WIN.w / 2 + f / 2), y: WIN.y - f, z: 0.04, bevel: 0.03 });
    for (const y of [WIN.y - f, WIN.y + WIN.h]) K.block(WIN.w + f * 2, f, 0.24, C.trim, { y, z: 0.05, bevel: 0.03 });
    const lw = Math.min(0.62, sw - 0.3);
    for (const s of [-1, 1])
      p.at(s * (WIN.w / 2 + f + lw / 2 + 0.03), WIN.y, 0.07, s * -0.1, () => {
        K.block(lw, WIN.h, 0.08, color, { bevel: 0.025, ...plain });
        for (let k = 0; k < 8; k++) K.block(lw - 0.16, 0.055, 0.03, color, { y: 0.12 + k * 0.19, z: 0.05, bevel: 0.01, ...plain });
      });
    K.block(WIN.w + 0.24, 0.3, 0.42, C.wood, { y: WIN.y - 0.46, z: 0.26, bevel: 0.04, kind: KIND.wood });
    flowers(K, WIN.w + 0.1, WIN.y - 0.14, 0.26, i * 5 + 1);

    // the roof, tile by tile
    const roof = C.roofs[i % C.roofs.length];
    const run = 2.6;
    p.at(0, EAVES, -run + 0.05, 0, () => {
      K.roof(w, run, RISE, { over: 0.34, joinL: end !== -1, joinR: end !== 1, color: roof, wall, seed: i });
      const slope = Math.atan2(RISE, run);
      const L = Math.hypot(RISE, run) + 0.36;
      for (let j = 0; j < 7; j++) {
        const d = L - (j + 0.5) * (L / 7);
        p.at(0, RISE + 0.13 - Math.sin(slope) * d, Math.cos(slope) * d, { rx: slope + 0.07 }, () => {
          const n = Math.round(w / 0.42);
          for (let k = 0; k < n; k++) K.block(w / n - 0.03, 0.05, L / 7 + 0.05, roof, { x: ((k + 0.5) / n - 0.5) * w + (j % 2 ? 0 : 0.0), y: -0.01 + R() * 0.02, bevel: 0.018, kind: KIND.print });
        });
      }
    });
    if (i % 2) K.chimney(w * 0.28, EAVES + RISE - 0.7, -run - 0.1);
    else {
      // an aerial
      K.rod([w * 0.2, EAVES + RISE - 0.1, -run], [w * 0.2, EAVES + RISE + 1.5, -run], 0.03, '#8d8a88');
      for (const [y, l] of [[1.45, 0.75], [1.2, 0.6], [0.95, 0.45]]) K.rod([w * 0.2 - l / 2, EAVES + RISE + y, -run], [w * 0.2 + l / 2, EAVES + RISE + y, -run], 0.022, '#8d8a88');
    }
  });
}

/** The neighbours' cat, on the ridge. */
function cat(K, x, y, z) {
  const { p } = K;
  p.at(x, y, z, { ry: 0.2 }, () => {
    const fur = () => p.ink('#3a3034', { kind: CRAFT.mache });
    fur();
    p.at(0, 0.22, 0, { sy: 1.25 }, (q) => q.ball(0.2, 10));
    p.at(0, 0.56, 0.05, 0, (q) => q.ball(0.16, 10));
    for (const s of [-1, 1]) {
      fur();
      p.at(s * 0.09, 0.68, 0.05, { rz: s * -0.2 }, (q) => q.cone(0.06, 0.13, 6));
      K.orb(s * 0.06, 0.58, 0.19, 0.03, '#f0d060', { seg: 6, glow: 0.4 });
    }
    fur();
    p.tube([[0.1, 0.06, -0.08], [0.38, 0.05, 0.02], [0.5, -0.1, 0.12], [0.46, -0.3, 0.2]], 0.045, 6, { caps: true });
  });
}

function buildStreet(S, { lanes, gap, colors, wide }) {
  const { kit: K, pen: p, C } = S;
  K.summer();
  const n = lanes.length;
  // enough houses for the picture, the players' in the middle
  const more = Math.ceil((wide * 0.62 - (n * gap) / 2) / gap);
  const total = n + more * 2;
  const X = (total * gap) / 2;
  const [z0, z1] = [FRONT - AWAY - 3, 9.4];
  S.table(-1.5, 130);
  S.base([-X - 5, X + 5, z0, z1], { low: -1.5, felt: '#9cb06a', frame: 0.8, top: 0.24, plate: 'FÖRSTA SEMESTERDAGEN' });
  for (let k = 0; k < total; k++) {
    const j = k - more;
    const own = j >= 0 && j < n;
    house(S, (k - (total - 1) / 2) * gap, gap, k + 1, { color: own ? colors[j] : ['#4f7a5c', '#2f6f86', '#96504a', '#8a6a3c'][k % 4], open: own, end: k === 0 ? -1 : k === total - 1 ? 1 : 0 });
  }
  // (on a roof without a chimney)
  for (let k = 1; k < total; k += 2) {
    const x = (k - (total - 1) / 2) * gap - gap * 0.12;
    if (x < 0) continue;
    cat(K, x, EAVES + RISE + 0.13, FRONT - 2.6);
    break;
  }
  // the pavement, the kerb and the road
  const free = Array.from({ length: n + 1 }, (_, k) => (k - n / 2) * gap); // between the driveways
  S.painting(X * 2 + 1, 7.9, (g, w, h) => paintPaving(g, w, h, X * 2 + 1, free), { px: 2048, y: 0.014, z: FRONT + 3.95 });
  K.blocks([-X - 4.9, 4.98], [X + 4.9, 4.98], { w: 0.36, h: 0.16, len: 1.5, colors: [C.stoneLight, C.stone] });
  K.road(-X - 5, X + 5, 5.2, z1, { along: 'x', trim: false, lines: 0 });
  for (let x = -X - 4; x < X + 4; x += 2.6) K.stripe([x, 7.4], [x + 1.4, 7.4], 0.14, 0.024, CARD);
  // at the closed garages: a bench, a bicycle, pots
  for (const s of [-1, 1])
    for (let k = 0; k < more; k++) {
      const x = s * ((n * gap) / 2 + (k + 0.5) * gap);
      if ((k + (s > 0)) % 2) {
        K.bench({ x: x - 0.2, y: 0.02, z: FRONT + 1.0, ry: 0 });
        K.slab(1.7, 0.7, 0.7, x - 0.2, FRONT + 1.0);
      } else for (const [dx, r] of [[-1.05, 0.5], [1.05, 0.56]]) {
        p.at(x + dx, 0.02, FRONT + 0.75, 0, () => K.turned([[0, 0], [0.32, 0], [0.42, 0.62], [0.46, 0.64], [0.44, 0.72], [0.38, 0.7], [0, 0.66]], '#c25e38', { seg: 18 }));
        K.bush(x + dx, FRONT + 0.75, r, { flowers: 6, y: 0.6 });
      }
    }
  // a balcony for Anna, between two of the flats
  p.at(n % 2 ? gap / 2 : 0, 0, FRONT, 0, () => {
    K.block(1.4, EAVES - FLAT - 0.16, 0.1, '#f3ead6', { y: FLAT, z: 0.03, bevel: 0.02, kind: KIND.print });
    K.block(1.02, 2.0, 0.1, C.trim, { y: BALCONY + 0.1, z: 0.07, bevel: 0.03 });
    for (const s of [-1, 1]) {
      K.block(0.42, 1.84, 0.08, '#4f7a5c', { x: s * 0.22, y: BALCONY + 0.12, z: 0.1, bevel: 0.03, ...plain });
      K.block(0.27, 1.15, 0.05, '#7fb0c0', { x: s * 0.22, y: BALCONY + 0.7, z: 0.13, bevel: 0.02, gloss: 0.9 });
      K.rod([s * 0.62, BALCONY - 0.03, 0.95], [s * 0.62, BALCONY - 0.62, 0.06], 0.05, C.iron);
    }
    K.block(1.66, 0.14, 1.12, C.stoneLight, { y: BALCONY, z: 0.56, bevel: 0.03, kind: KIND.stone });
    const [y0, y1, z] = [BALCONY + 0.14, BALCONY + 0.62, 1.05];
    for (let k = 0; k < 9; k++) K.rod([(k / 4 - 1) * 0.76, y0, z], [(k / 4 - 1) * 0.76, y1, z], 0.02, C.iron);
    for (const s of [-1, 1]) for (const q of [0.3, 0.68]) K.rod([s * 0.76, y0, q], [s * 0.76, y1, q], 0.02, C.iron);
    p.ink(C.iron).tube([[-0.76, y1, 0.06], [-0.76, y1, z], [0.76, y1, z], [0.76, y1, 0.06]], 0.032, 6);
    // an awning
    p.at(0, EAVES - 0.14, 0.06, { rx: 0.3 }, () => {
      for (let k = 0; k < 7; k++) {
        const c = k % 2 ? CARD : '#96142a';
        K.block(0.235, 0.035, 0.58, c, { x: (k - 3) * 0.235, y: -0.02, z: 0.29, bevel: 0.01, kind: CRAFT.cloth });
        p.at((k - 3) * 0.235, -0.02, 0.57, { rx: -0.3 }, () => K.block(0.235, 0.13, 0.03, c, { y: -0.12, bevel: 0.012, kind: CRAFT.cloth }));
      }
    });
  });
  for (const s of [-1, 1]) {
    K.birch(s * (X + 2.6), FRONT - 1.4, 2.1);
    K.birch(s * (X + 3.9), FRONT + 2.4, 1.5);
    K.bush(s * (X + 1.5), FRONT + 1.4, 0.9, { flowers: 7 });
  }
}

// ==================================================================== the cars, from behind

/** What is painted on a car: the first is small and round, the second the family's, the third a van. */
const KINDS = [{ round: 0.42, side: 0.34 }, { round: 0.22, side: 0.32 }, { round: 0.2, side: 0.3 }];
const sizeOf = (k) => {
  const { w, h } = BOOTS[k];
  const [ow, oh] = [w * CELL + 0.1, h * CELL + 0.08];
  const W = ow + KINDS[k].side * 2;
  return { cols: w, rows: h, ow, oh, W, top: SILL + oh, roof: SILL + oh + 0.3 };
};

/** A car with its boot open: its tail at z = 0, looking at us. */
function drawCar(S, K, p, k, color, name) {
  const { cols, rows, ow, oh, W, top, roof } = sizeOf(k);
  const { round, side } = KINDS[k];
  const upper = k === 2 ? CARD : color;
  const half = k === 2 ? SILL + oh * 0.42 : top;
  // everything in front of the boot (we see its roof, and its flank if it stands at the end)
  K.block(W, half - 0.46, LONG - DEEP, color, { y: 0.46, z: -DEEP - (LONG - DEEP) / 2, bevel: round, ...paint });
  K.block(W - 0.06, roof - half + 0.3, LONG - DEEP - (k === 2 ? 0 : 0.5), upper, { y: half - 0.3, z: -DEEP - (LONG - DEEP) / 2 + (k === 2 ? 0 : 0.25), bevel: round, ...paint });
  if (k < 2) for (const s of [-1, 1]) K.block(0.05, oh * 0.44, LONG - DEEP - 0.9, '#5d8794', { x: s * (W / 2 - 0.02), y: SILL + oh * 0.44, z: -DEEP - (LONG - DEEP) / 2 + 0.2, bevel: 0.02, gloss: 0.9 });
  // the tail: sill, pillars, roof
  const z = -DEEP / 2;
  K.block(W, SILL - 0.42, DEEP + 0.1, color, { y: 0.44, z, bevel: 0.1, ...paint });
  for (const s of [-1, 1]) {
    K.block(side, half - SILL + 0.1, DEEP + 0.06, color, { x: s * (ow + side) / 2, y: SILL - 0.06, z, bevel: 0.11, ...paint });
    if (k === 2) K.block(side - 0.02, top - half + 0.12, DEEP + 0.05, CARD, { x: s * (ow + side) / 2, y: half - 0.02, z, bevel: 0.1, ...paint });
  }
  K.block(W, roof - top + 0.02, DEEP + 0.14, upper, { y: top - 0.01, z: z + 0.01, bevel: k === 0 ? 0.15 : 0.12, ...paint });
  if (k === 2) for (const s of [-1, 1]) K.block(side + 0.03, 0.09, DEEP + 0.12, BRASS, { x: s * (ow + side) / 2, y: half - 0.05, z, bevel: 0.02, ...chrome });
  // the boot: carpet, a square of it for every square of luggage
  p.ink('#3d474e').box(ow + 0.02, oh + 0.04, 0.04, { y: SILL - 0.01, z: -DEEP + 0.03 });
  for (const s of [-1, 1]) p.ink('#5b676e').box(0.03, oh, DEEP - 0.06, { x: s * (ow / 2 - 0.012), y: SILL, z: z - 0.03 });
  p.ink('#6f7c83').box(ow, 0.03, DEEP - 0.06, { y: SILL, z: z - 0.03 });
  p.ink('#3d474e').box(ow, 0.03, DEEP - 0.06, { y: top - 0.03, z: z - 0.03 });
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) p.ink((x + y) % 2 ? '#7f8f97' : '#8b9ba3', { kind: CRAFT.cloth, glow: 0.05 }).picture((x + 0.5 - cols / 2) * CELL, SILL + 0.04 + (y + 0.5) * CELL, -DEEP + 0.06, CELL - 0.05, CELL - 0.05, null);
  // lamps
  for (const s of [-1, 1]) {
    const x = s * (ow + side) / 2;
    if (k === 1) {
      K.block(side * 0.62, 0.74, 0.1, '#c8281f', { x, y: SILL + 0.1, z: 0.05, bevel: 0.05, gloss: 0.9, glow: 0.12 });
      K.block(side * 0.62, 0.24, 0.1, '#f0a23a', { x, y: SILL + 0.86, z: 0.05, bevel: 0.05, gloss: 0.9, glow: 0.1 });
    } else {
      for (const [y, c, r] of [[SILL + 0.2, '#c8281f', 0.125], [SILL + 0.5, '#f0a23a', 0.1]]) p.at(x, y, 0.03, { rx: Math.PI / 2 }, () => {
        K.turned([[r + 0.035, 0], [r + 0.03, 0.05], [r, 0.06]], '#efe6d6', { seg: 18, ...chrome });
        K.turned([[r, 0.03], [r * 0.9, 0.09], [r * 0.5, 0.12], [0, 0.13]], c, { seg: 18, gloss: 0.9, glow: 0.12 });
      });
    }
  }
  // the bumper, the number plate, the exhaust
  K.block(W + 0.14, 0.2, 0.34, '#efe6d6', { y: 0.42, z: 0.12, bevel: 0.09, gloss: 0.6 });
  for (const s of [-1, 1]) K.block(0.16, 0.32, 0.12, '#cfc4ae', { x: s * W * 0.32, y: 0.37, z: 0.28, bevel: 0.05, gloss: 0.6 });
  const uv = S.word(name.toUpperCase(), { bg: '#fbf6ea', fg: '#33241f', line: true, h: 52 });
  const ph = 0.23;
  const pw = Math.min(W * 0.7, ph * uv.aspect);
  K.block(pw + 0.06, ph + 0.05, 0.05, '#33241f', { y: 0.625, z: 0.06, bevel: 0.02 });
  p.ink('#ffffff', { gloss: 0.3 }).picture(0, 0.65 + ph / 2, 0.09, pw, pw / uv.aspect, uv);
  K.rod([W * 0.3, 0.33, -0.3], [W * 0.3, 0.33, 0.3], 0.06, '#8d8a88', { seg: 10, ...chrome });
  // wheels
  for (const s of [-1, 1])
    for (const wz of [-0.62, -LONG + 0.7])
      p.at(s * (W / 2 - 0.2), 0.36, wz, { rz: Math.PI / 2 }, () => {
        K.turned([[0.2, -0.15], [0.34, -0.15], [0.37, -0.1], [0.37, 0.1], [0.34, 0.15], [0.2, 0.15]], '#312c2e', { seg: 20 });
        K.turned([[0, -0.16], [0.2, -0.15], [0.2, 0.15], [0, 0.16]], '#efe6d6', { seg: 14, gloss: 0.5 });
      });
  // what makes each of them itself
  if (k === 0) K.block(W * 0.5, 0.05, 1.5, '#2f4c58', { y: roof - 0.02, z: -1.7, bevel: 0.02, gloss: 0.9 });
  if (k === 1)
    for (const s of [-1, 1]) {
      K.rod([s * (W / 2 - 0.24), roof + 0.12, -0.2], [s * (W / 2 - 0.24), roof + 0.12, -2.6], 0.035, '#efe6d6', { seg: 8, ...chrome });
      for (const wz of [-0.3, -1.4, -2.5]) K.rod([s * (W / 2 - 0.24), roof - 0.02, wz], [s * (W / 2 - 0.24), roof + 0.12, wz], 0.03, '#efe6d6', { seg: 6, ...chrome });
    }
  if (k === 2) {
    // on the roof: a tent, a suitcase, and a hatch for Grandma
    p.at(0, roof + 0.18, -2.75, { rz: Math.PI / 2 }, () => {
      K.turned([[0, -1.2], [0.19, -1.2], [0.2, 1.2], [0, 1.2]], '#4f7a5c', { seg: 16, kind: CRAFT.cloth });
      for (const s of [-0.7, 0.7]) K.turned([[0.21, s - 0.06], [0.21, s + 0.06]], '#efe6d6', { seg: 16 });
    });
    K.block(1.1, 0.3, 0.55, '#96504a', { x: 0.75, y: roof - 0.01, z: -2.15, bevel: 0.06, kind: CRAFT.board });
    for (const x of [0.45, 1.05]) K.block(0.09, 0.32, 0.57, '#e6b04e', { x, y: roof - 0.01, z: -2.15, bevel: 0.03 });
    K.block(1.5, 0.12, 1.15, '#efe6d6', { x: 0, y: roof - 0.03, z: -1.0, bevel: 0.05, ...chrome });
    // its sides: two windows with everybody in them, a door, and the front
    const [kids, driver] = [S.atlas.get('boot:kids'), S.atlas.get('boot:driver')];
    for (const s of [-1, 1])
      p.at((s * W) / 2, 0, 0, { ry: (s * Math.PI) / 2 }, () => {
        const at = (z0) => s * -z0; // along the car, as seen from this side
        for (const [z0, w, uv] of [[-1.05, 1.3, kids], [-2.45, 0.95, driver]]) {
          K.block(w + 0.14, 1.02, 0.06, '#efe6d6', { x: at(z0), y: half + 0.14, z: 0.01, bevel: 0.025, ...chrome });
          p.ink('#ffffff', { gloss: 0.8, glow: 0.12 }).picture(at(z0), half + 0.65, 0.045, w, 0.88, uv);
        }
        p.ink('#3a2a2a');
        for (const z0 of [-1.92, -3.0]) p.box(0.022, half + 1.06 - 0.62, 0.02, { x: at(z0), y: 0.62, z: 0.005 });
        K.block(0.26, 0.06, 0.06, '#efe6d6', { x: at(-2.1), y: half - 0.32, z: 0.03, bevel: 0.02, ...chrome });
        K.block(LONG - 0.5, 0.09, 0.05, BRASS, { x: at(-LONG / 2), y: half - 0.05, bevel: 0.02, ...chrome });
      });
    p.at(0, 0, -LONG, Math.PI, () => {
      K.block(W * 0.8, 0.95, 0.06, '#7fb0c0', { y: half + 0.2, bevel: 0.03, gloss: 0.95 });
      K.block(W + 0.1, 0.2, 0.3, '#efe6d6', { y: 0.42, z: 0.05, bevel: 0.08, gloss: 0.6 });
      for (const s of [-1, 1]) p.at(s * W * 0.33, 1.15, 0, { rx: Math.PI / 2 }, () => K.turned([[0.3, 0], [0.3, 0.07], [0.24, 0.1], [0, 0.15]], '#fff3cf', { seg: 18, gloss: 0.9, glow: 0.35 }));
    });
  }
}

// Who is in the van: two children making faces at everyone who is still packing…
function paintKids(g, W, H) {
  glass(g, W, H);
  [['#f2c7a0', '#7a4a28', 0.27], ['#e9b48c', '#e0a540', 0.72]].forEach(([skin, hair, x], i) => {
    const [cx, cy, r] = [W * x, H * 0.62, H * 0.3];
    g.fillStyle = hair;
    g.beginPath();
    g.arc(cx, cy - r * 0.18, r * 1.1, 0, TAU);
    g.fill();
    if (i) for (const s of [-1, 1]) dot(g, cx + s * r * 1.2, cy + r * 0.2, r * 0.42);
    g.fillStyle = skin;
    dot(g, cx, cy + r * 0.05, r * 0.92);
    for (const s of [-1, 1]) dot(g, cx + s * r * 1.32, cy - r * 0.75, r * 0.3); // hands on the glass
    g.fillStyle = '#fff';
    for (const s of [-1, 1]) dot(g, cx + s * r * 0.36, cy - r * 0.12, r * 0.25);
    g.fillStyle = '#241a1a';
    for (const s of [-1, 1]) dot(g, cx + s * r * 0.36 + (i ? -1 : 1) * r * 0.06, cy - r * 0.08, r * 0.12);
    g.fillStyle = '#7a2a2a';
    g.beginPath();
    g.ellipse(cx, cy + r * 0.42, r * 0.36, r * 0.2, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#f07f8a';
    g.beginPath();
    g.roundRect(cx - r * 0.18, cy + r * 0.4, r * 0.36, r * 0.52, r * 0.18);
    g.fill();
  });
}
/** …and somebody in sunglasses at the wheel. */
function paintDriver(g, W, H) {
  glass(g, W, H);
  const [cx, cy, r] = [W * 0.5, H * 0.58, H * 0.3];
  g.fillStyle = '#e6b04e';
  g.beginPath();
  g.ellipse(cx, cy - r * 0.62, r * 1.5, r * 0.34, 0, 0, TAU); // a straw hat
  g.roundRect(cx - r * 0.8, cy - r * 1.45, r * 1.6, r * 0.9, r * 0.35);
  g.fill();
  g.fillStyle = '#f2c7a0';
  dot(g, cx, cy + r * 0.12, r * 0.88);
  g.fillStyle = '#c8402f';
  g.fillRect(cx - r * 0.8, cy - r * 0.86, r * 1.6, r * 0.22);
  g.fillStyle = '#e6b04e';
  g.beginPath();
  g.ellipse(cx, cy - r * 0.55, r * 1.5, r * 0.2, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#241a1a';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.roundRect(cx + s * r * 0.42 - r * 0.34, cy - r * 0.2, r * 0.68, r * 0.44, r * 0.14);
    g.fill();
  }
  g.fillRect(cx - r * 0.7, cy - r * 0.16, r * 1.4, r * 0.1);
  g.strokeStyle = '#7a2a2a';
  g.lineWidth = r * 0.12;
  g.beginPath();
  g.arc(cx, cy + r * 0.3, r * 0.42, 0.25, Math.PI - 0.25);
  g.stroke();
}
function glass(g, W, H) {
  const sky = g.createLinearGradient(0, 0, W, H);
  sky.addColorStop(0, '#9cc9d6');
  sky.addColorStop(1, '#5d8c9c');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
}
function dot(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

/** Its lid, hanging from the hinge at (0, 0): shut as drawn. */
function drawLid(K, p, k, color) {
  const { ow, oh } = sizeOf(k);
  const [w, h] = [ow + 0.34, oh + 0.16];
  const upper = k === 2 ? CARD : color;
  if (k === 2) {
    K.block(w, h * 0.56, 0.1, CARD, { y: -h * 0.56, z: 0.05, bevel: 0.045, ...paint });
    K.block(w, h * 0.45, 0.1, color, { y: -h, z: 0.05, bevel: 0.045, ...paint });
  } else K.block(w, h, 0.1, color, { y: -h, z: 0.05, bevel: 0.045, ...paint });
  // the window, seen from both sides
  const [gw, gh, gy] = [w * 0.8, h * 0.42, -h * 0.53];
  K.block(gw + 0.12, gh + 0.12, 0.13, '#2b2426', { y: gy - 0.06, z: 0.05, bevel: 0.04 });
  K.block(gw, gh, 0.15, '#7fb0c0', { y: gy, z: 0.05, bevel: 0.03, gloss: 0.95 });
  for (const [x, s] of [[-0.2, 0.09], [-0.02, 0.04]]) p.at(x, gy + gh / 2, 0.13, { rz: -0.5 }, () => p.ink('#dff1f5', { gloss: 0.9 }).picture(0, 0, 0, s, gh * 0.8, null));
  K.rod([0, gy + 0.03, 0.15], [-gw * 0.32, gy + gh * 0.62, 0.15], 0.018, '#2b2426');
  // inside: a soft lining and a strap to pull it down by
  K.block(w - 0.24, h * 0.36, 0.05, '#8a7d80', { y: -h + 0.12, z: -0.015, bevel: 0.02, kind: CRAFT.cloth });
  K.block(0.5, 0.09, 0.05, '#e8b83c', { y: -h + 0.3, z: -0.05, bevel: 0.02, kind: CRAFT.cloth });
  // outside: a handle and a star
  K.block(0.62, 0.11, 0.08, '#efe6d6', { y: -h * 0.72, z: 0.12, bevel: 0.03, ...chrome });
  p.at(0, -h * 0.64 + 0.06, 0.11, 0, () => K.star(upper === CARD ? color : CARD, { R: 0.1, r: 0.045, d: 0.03 }));
}

/** Every picture this game needs, the tall ones first: so there is room for all of them on the sheet. */
function pictures(S) {
  S.picture('boot:kids', 276, 176, paintKids);
  S.picture('boot:driver', 168, 176, paintDriver);
  const px = 60;
  for (const o of Object.values(LUGGAGE).sort((a, b) => b.h - a.h || b.w - a.w)) {
    const [W, H] = [o.w * px, o.h * px];
    S.picture(`boot:${o.id}`, W, H, (g) => {
      g.fillStyle = '#33241f';
      g.fillRect(0, 0, W, H);
      paintPiece(g, o.id, px);
    });
  }
}
/** A thing: a block of wood with its picture glued to the front, round its own middle. */
function drawThing(S, K, id) {
  const o = LUGGAGE[id];
  const uv = S.atlas.get(`boot:${id}`);
  const line = pieceLine(id, { inset: 0.045, r: 0.16, n: 4 }).map(([x, y]) => [(x - o.w / 2) * CELL, (o.h / 2 - y) * CELL]);
  K.upright(line, 0, 0.5, '#ffffff', {
    edge: '#c99a63', edgeKind: KIND.wood, kind: KIND.print, gloss: 0.12, glow: 0.12,
    uv: (x, z) => [mix(uv.u0, uv.u1, x / CELL / o.w + 0.5), mix(uv.v1, uv.v0, z / CELL / o.h + 0.5)],
  });
}

// ==================================================================== Grandma

function drawGrandma(p, K) {
  const skin = '#f0c4a0';
  p.at(0, 0, 0, { sz: 0.74 }, () => {
    K.turned([[0.5, -0.9], [0.53, -0.1], [0.5, 0.25], [0.36, 0.52], [0.14, 0.64]], '#7a6fa8', { seg: 22, crease: 9, kind: CRAFT.cloth });
    K.turned([[0.4, 0.49], [0.3, 0.6], [0.16, 0.66]], '#fbf6ea', { seg: 22, crease: 9, kind: CRAFT.paper });
  });
  const R = rng(4);
  for (let k = 0; k < 16; k++) {
    const a = (R() - 0.5) * 2.2;
    const y = -0.3 + R() * 0.62;
    const r = 0.515 - Math.max(0, y - 0.1) * 0.5;
    K.orb(Math.sin(a) * r, y, Math.cos(a) * r * 0.74, 0.045, ['#f3d8e0', '#f0c15a', '#fbf6ea'][k % 3], { seg: 6 });
  }
  for (let k = 0; k < 9; k++) {
    const a = (k / 8 - 0.5) * 2.2;
    K.orb(Math.sin(a) * 0.24, 0.6 - Math.cos(a) * 0.03, 0.05 + Math.cos(a) * 0.2, 0.042, '#fffaf0', { seg: 7, gloss: 0.8 });
  }
  // the head: a bun, curls, glasses, and rouge
  p.at(0, 1.02, 0.03, 0, () => {
    p.ink(skin, { kind: 0 });
    p.at(0, 0, 0, { sy: 1.02 }, (q) => q.ball(0.4, 18));
    p.at(0, 0.09, -0.08, { sy: 0.98 }, (q) => q.ink('#dcd7d4', { kind: CRAFT.mache }).ball(0.43, 16));
    p.at(0, 0.52, -0.08, 0, (q) => q.ink('#dcd7d4', { kind: CRAFT.mache }).ball(0.21, 12));
    K.rod([-0.34, 0.6, -0.02], [0.34, 0.48, -0.1], 0.022, '#c8402f', { seg: 6 });
    for (let k = 0; k < 9; k++) {
      const a = (k / 8 - 0.5) * 2.5;
      K.orb(Math.sin(a) * 0.36, 0.27 + Math.cos(a) * 0.05, Math.cos(a) * 0.29, 0.095, k % 2 ? '#dcd7d4' : '#e9e5e2', { seg: 8, kind: CRAFT.mache });
    }
    for (const s of [-1, 1]) {
      p.at(s * 0.25, -0.12, 0.29, { sz: 0.4 }, (q) => q.ink('#e58f80').ball(0.09, 8));
      p.at(s * 0.155, 0.02, 0.385, { ry: s * 0.12 }, () => {
        p.ink('#f7fbfb', { gloss: 0.8, glow: 0.15 }).disc(0.125, 16, { up: false });
        p.at(-s * 0.02, 0.005, 0.012, 0, (q) => q.ink('#2a2228').disc(0.045, 10, { up: false }));
        p.ink('#8a3a4a', { gloss: 0.6 }).tube(Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * TAU) * 0.13, Math.sin((i / 16) * TAU) * 0.13, 0.012]), 0.022, 5, { closed: true });
      });
      K.orb(s * 0.4, -0.13, 0.05, 0.045, '#e8b83c', { seg: 7, ...chrome });
    }
    p.ink('#8a3a4a', { gloss: 0.6 }).tube([[-0.04, 0.03, 0.41], [0, 0.05, 0.42], [0.04, 0.03, 0.41]], 0.02, 5);
    K.orb(0, -0.07, 0.4, 0.06, '#e8a988', { seg: 8 });
    p.ink('#a8303a').tube([[-0.12, -0.19, 0.345], [-0.05, -0.235, 0.365], [0.05, -0.235, 0.365], [0.12, -0.19, 0.345]], 0.02, 5);
  });
}
/** Both her arms, held out in front of her, round her shoulders. */
function drawArms(p, K) {
  for (const s of [-1, 1]) {
    p.ink('#7a6fa8', { kind: CRAFT.cloth }).tube([[s * 0.36, 0, 0], [s * 0.52, -0.06, 0.22], [s * 0.42, -0.04, 0.5]], (v) => 0.13 - v * 0.03, 9);
    K.orb(s * 0.41, -0.04, 0.56, 0.1, '#f0c4a0', { seg: 9 });
  }
}

/** The door that rolls down behind a packed car, hanging from (0, 0). */
function drawDoor(K, color) {
  const [w, h] = GATE;
  const n = 11;
  for (let k = 0; k < n; k++) K.block(w - 0.06, h / n - 0.02, 0.12, k === 3 || k === 7 ? color : '#efe6d6', { y: -h + (k * h) / n, bevel: 0.04, gloss: 0.4 });
}

// ==================================================================== the game

const M = new THREE.Matrix4();
const O = new THREE.Object3D();
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

class PackTheBoot {
  constructor(ctx) {
    this.ctx = ctx;
    this.tune = { ...TUNING, ...ctx.tuning };
    // the same three boots for everybody
    const used = [];
    this.boots = BOOTS.map((_, k) => {
      const b = makeBoot(k, Math.random, used);
      b.ids = b.put.map((q) => q[0]).sort(() => Math.random() - 0.5);
      b.late = MORE[k].things; // (one square each, so there is always room)
      b.tried = 0; // how many have tried to shut it
      b.cells = b.ids.reduce((s, id) => s + LUGGAGE[id].cells.length, 0);
      used.push(...b.ids);
      return b;
    });
    const n = ctx.players.length;
    this.gap = n > 4 ? 4.05 : 4.7;
    this.wide = Math.max(n * this.gap + 1, n < 4 ? 19.8 : 22);
    this.time = 0;
    this.phase = 'wait';
    this.racers = ctx.players.map((p, i) => ({ p, i, x: (i - (n - 1) / 2) * this.gap, k: 0, items: [...this.boots[0].ids], put: new Map(), late: 0, more: null, done: 0, gain: 0, best: 0, hint: null, jolt: 0, hints: 0, moves: 0, seen: '' }));

    const { scene, camera, stage } = makeSet({
      fov: 28,
      sim: ctx.sim,
      box: [-30, 30, FRONT - AWAY - 3, 9.4],
      sun: { size: 21, elev: 43, azim: 243, target: [0, 2, 0], intensity: 3.3 },
      pool: [0, 1, 40, 34],
      lens: { near: [0.6, 1], far: [0.45, 0.95], size: 0.007 },
      look: { hemiIntensity: 1.3 },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    if (!ctx.sim) this.dress();
    stage.finish();
    stage.focus.set(0, 2, 0.5);
    this.updateCamera(0);
  }

  // ------------------------------------------------------------------ what there is to see

  dress() {
    const { stage: S, scene, racers, gap } = this;
    const n = racers.length;
    pictures(S);
    buildStreet(S, { lanes: racers.map((r) => r.x), gap, colors: racers.map((r) => r.p.color), wide: this.wide });
    const sky = S.sky({ r: 70, h: 44, arc: 3.2, z: 14, y: -8, sky: [[0, '#4f9cc4'], [0.5, '#8cc4d6'], [0.8, '#d8dcc0'], [1, '#f6d9a6']], hills: [[0.74, 20, 0.005, '#8fb7a4'], [0.82, 16, 0.008, '#7ba36c'], [0.9, 10, 0.014, '#5f8f55']] });
    sky.material.color.set('#c9d2d6');
    sky.material.emissiveIntensity = 0.62;

    this.things = {};
    for (const b of this.boots) for (const id of [...b.ids, ...b.late]) this.things[id] ||= S.many(S.stamp((p, K) => drawThing(S, K, id)), n);
    this.grannies = S.many(drawGrandma, n);
    this.arms = S.many(drawArms, n);
    for (const r of racers) {
      r.car = new THREE.Group();
      r.car.rotation.order = 'YXZ';
      scene.add(r.car);
      r.shells = [0, 1, 2].map((k) => {
        const g = new THREE.Group();
        g.visible = k === 0;
        r.car.add(g);
        S.solid((p, K) => drawCar(S, K, p, k, r.p.color, r.p.name), { parent: g });
        const { roof } = sizeOf(k);
        g.userData.lid = S.solid((p, K) => drawLid(K, p, k, r.p.color), { parent: g, shadow: false, at: [0, roof - 0.16, 0.04] });
        return g;
      });
      r.door = S.solid((p, K) => drawDoor(K, r.p.color), { at: [r.x, GATE[1], FRONT - 0.3] });
      r.tag = makeLabel(r.p.name, r.p.car?.primary || r.p.color, n > 4 ? 1.5 : 1.7);
      r.tag.position.set(r.x, FLAT + 0.12, FRONT + 0.5);
      scene.add(r.tag);
      Object.assign(r, { show: 0, act: 'park', actT: 0, z: 0, yaw: 0, cx: r.x, shutK: 0, lid: 0, lidTo: 0, lidV: 0, sag: 0, sagV: 0, tip: 0, tipV: 0, throwT: 0, gran: 0, list: [] });
      this.lay(r, 0);
    }
    this.anna = createAnna();
    this.anna.position.set(n % 2 ? gap / 2 : 0, BALCONY + 0.14, FRONT + 0.52);
    this.anna.scale.setScalar(0.6);
    scene.add(this.anna);
    this.puffs = makeParticles(scene, { max: 260 });
    this.confetti = makeConfetti(scene, 300);
    this.pops = makePops(scene);
    this.shake = makeShake();
    this.hide();
  }

  /** The things for boot k are up in the window, waiting to be thrown. */
  lay(r, k) {
    const b = this.boots[k];
    const all = [...b.ids, ...b.late];
    r.spots = this.heap(all, r.i);
    r.list = b.ids.map((id, i) => this.thing(r, id, 0.12 + i * 0.13));
  }
  thing(r, id, wait) {
    return { id, wait, key: 'window', pos: new THREE.Vector3(r.x, WIN.y + 0.7, FRONT - 0.5), q: new THREE.Quaternion(), s: 0, hop: null };
  }
  /** A heap on the paving: places for everything, the low things in front. */
  heap(ids, seed) {
    const R = rng(seed * 13 + ids.length);
    const room = this.gap - 0.5;
    const flat = ids.map((id) => {
      const o = LUGGAGE[id];
      const over = o.h > o.w; // tall things lie down
      return { id, w: (over ? o.h : o.w) * CELL, h: (over ? o.w : o.h) * CELL, over };
    }).sort((a, b) => b.h - a.h || b.w - a.w);
    const rows = [[], [], []];
    const full = [0, 0, 0];
    for (const f of flat) {
      const j = full.findIndex((w) => w + f.w * 0.86 <= room);
      const to = j < 0 ? full.indexOf(Math.min(...full)) : j;
      rows[to].push(f);
      full[to] += f.w * 0.94;
    }
    const out = {};
    rows.forEach((row, j) => {
      let x = -full[j] / 2;
      for (const f of row) {
        const q = new THREE.Quaternion().setFromEuler(E.set(-0.16, (R() - 0.5) * 0.5, (f.over ? (R() < 0.5 ? -1 : 1) * (Math.PI / 2) : 0) + (R() - 0.5) * 0.16, 'YXZ'));
        out[f.id] = { x: x + f.w * 0.47 + (R() - 0.5) * 0.1, y: f.h / 2 + 0.03, z: TAIL + 1.25 + j * 0.78 + (R() - 0.5) * 0.12, q };
        x += f.w * 0.94;
      }
    });
    return out;
  }

  // ------------------------------------------------------------------ the rules

  get leader() {
    return Math.max(...this.racers.map((r) => r.k));
  }
  share(r) {
    const size = (ids) => ids.reduce((s, id) => s + LUGGAGE[id].cells.length, 0);
    return r.k > 2 ? 0 : size([...r.put.keys()]) / (size(r.items) + 0.5); // (it isn't shut yet)
  }

  /** A phone has moved something: put is all that is in the boot now. */
  packed(r, put) {
    const before = r.put;
    r.put = new Map(put.map(([id, x, y]) => [id, [x, y]]));
    r.moves++;
    if (r.put.size > before.size) this.ctx.sfx.tok(LUGGAGE[put.find(([id]) => !before.has(id))?.[0]]?.cells.length);
    if (r.put.size > r.best) {
      r.best = r.put.size;
      r.gain = this.time;
    }
    if (r.hint) {
      const at = r.put.get(r.hint[0]);
      if (at && at[0] === r.hint[1] && at[1] === r.hint[2]) this.told(r);
    }
    if (r.put.size === r.items.length) r.hint = null;
    this.sendView(r);
  }
  told(r) {
    r.hint = null;
    r.gain = this.time - this.patience(r) + this.tune.again;
  }
  patience(r) {
    return Math.max(6, this.tune.patience - this.tune.behind * (this.leader - r.k));
  }
  /** Somebody is stuck: the largest thing that is not where it could be. */
  help(r) {
    const b = this.boots[r.k];
    const wrong = b.put.filter(([id, x, y]) => {
      const at = r.put.get(id);
      return !at || at[0] !== x || at[1] !== y;
    });
    if (!wrong.length) return;
    const rank = ([id]) => (r.put.has(id) ? 0 : 10) + LUGGAGE[id].cells.length;
    r.hint = wrong.sort((a, c) => rank(c) - rank(a))[0];
    r.hints++;
    this.sendView(r);
  }

  shut(r) {
    const { ctx } = this;
    const b = this.boots[r.k];
    if (r.put.size < r.items.length) return this.sendView(r, true);
    r.more ??= MORE[r.k].n[Math.min(b.tried++, MORE[r.k].n.length - 1)];
    if (r.late < r.more) {
      // there is always one more thing
      const id = b.late[r.late++];
      r.items.push(id);
      r.gain = this.time;
      ctx.sfx.boing();
      r.bounced = 0.17;
      this.pops?.pop(['EN SAK TILL!', 'OCH DEN HÄR!', 'OCH TA ANKAN!'][r.late - 1], { x: r.x, y: WIN.y + 0.95, z: FRONT + 1.6 }, '#fffaf0', 1.2);
      if (r.list) r.list.push({ ...this.thing(r, id, 0.3), via: true });
      return this.sendView(r);
    }
    ctx.sfx.slam();
    r.packed = r.put;
    r.k++;
    r.put = new Map();
    r.late = 0;
    r.more = null;
    r.best = 0;
    r.gain = this.time + 1;
    r.hint = null;
    for (const o of this.racers) if (o !== r && !o.done) o.jolt++;
    if (r.k === 3) {
      r.done = this.time;
      r.items = [];
      const place = this.racers.filter((o) => o.done).length;
      if (place === 1) {
        this.lastCall = this.time + this.tune.last;
        this.say(`${esc(r.p.name)} är iväg!`);
      } else this.say(`${esc(r.p.name)} är också iväg!`);
      ctx.sfx.horn();
    } else r.items = [...this.boots[r.k].ids];
    for (const o of this.racers) this.sendView(o);
    ctx.feel(r.p, r.done ? 'Du är iväg!' : `Bagage ${r.k} klart!`, 'great');
  }
  say(text) {
    this.news = text;
    this.newsAt = this.time;
  }

  step(dt) {
    this.time += dt;
    if (this.phase === 'end') return void (this.t += dt);
    for (const r of this.racers) if (!r.done && !r.hint && r.put.size < r.items.length && this.time - r.gain > this.patience(r)) this.help(r);
    const left = this.racers.filter((r) => !r.done);
    if (left.length <= 1 && left.length < this.racers.length && !this.enough) this.enough = this.time + 2.2;
    const over = Math.min(this.tune.cap, this.lastCall ?? Infinity, this.enough ?? Infinity);
    this.left = Math.min(this.tune.cap, this.lastCall ?? Infinity) - this.time;
    if (this.time >= over) this.finish();
  }
  finish() {
    this.phase = 'end';
    this.t = 0;
    const { sfx } = this.ctx;
    const first = this.racers.filter((r) => r.done).sort((a, b) => a.done - b.done)[0];
    this.winner = first || [...this.racers].sort((a, b) => b.k + this.share(b) - a.k - this.share(a))[0];
    sfx.crowdCheer();
    for (const r of this.racers) {
      this.sendView(r);
      if (!r.done) this.ctx.feel(r.p, 'BOING!', 'bad');
      if (!r.done && r.car) this.burst(r);
    }
    if (this.racers.some((r) => !r.done)) sfx.boing();
    for (const x of [-0.28, 0, 0.28]) this.confetti?.burst({ x: this.wide * x, y: 4.6, z: ROAD - 3 }, [this.winner.p.color, '#eec064', '#fffaf0'], 80, 9);
    this.anna?.userData.pose('cheer', 6);
  }

  // ------------------------------------------------------------------ phones

  view(p) {
    const r = this.racers.find((x) => x.p === p);
    const k = Math.min(2, r.k);
    const b = this.boots[k];
    const open = this.phase !== 'wait';
    let text = `Bagage ${k + 1} av 3`;
    if (!open) text = 'Mormor packar fortfarande…';
    else if (r.done) text = r === this.racers.filter((o) => o.done).sort((a, c) => a.done - c.done)[0] ? 'Först iväg! Skicka ett vykort' : 'Du är iväg!';
    else if (this.phase === 'end') text = 'De åkte utan dig';
    else if (r.late) text = `${['En sak till', 'Och så', 'Just det'][r.late - 1]}: ${LUGGAGE[r.items.at(-1)].name}!`;
    else if (r.hint) text = `Psst… titta var ${LUGGAGE[r.hint[0]].name} får plats`;
    else if (this.lastCall) text = `Skynda dig! Bagage ${k + 1} av 3`;
    return {
      screen: 'mg', controls: 'pack', name: 'Packa bagaget', text, rev: k, k, w: b.w, h: b.h,
      items: r.done ? [] : open ? r.items : [], put: [...r.put].map(([id, at]) => [id, ...at]), hint: r.hint, shut: !!r.done, jolt: r.jolt, over: this.phase === 'end' && !r.done,
    };
  }
  sendView(r, force = false) {
    const v = this.view(r.p);
    const key = JSON.stringify([v.text, v.k, v.items, v.put, v.hint, v.shut, v.jolt, v.over]);
    if (key === r.seen && !force) return;
    r.seen = key;
    this.ctx.setView(r.p, v);
  }
  input(p, msg) {
    const r = this.racers.find((x) => x.p === p);
    if (!r || r.done || this.phase !== 'pack' || msg.k !== r.k) return;
    if (msg.t === 'shut') return this.shut(r);
    if (msg.t !== 'pack' || !Array.isArray(msg.put) || msg.put.length > r.items.length) return;
    const put = msg.put.filter((q) => Array.isArray(q) && r.items.includes(q[0])).map(([id, x, y]) => [id, x, y]);
    const b = this.boots[r.k];
    if (new Set(put.map((q) => q[0])).size === put.length && fits(put, b.w, b.h)) this.packed(r, put);
  }

  // ------------------------------------------------------------------ pictures

  updateCamera(dt) {
    const { camera } = this;
    const s = this.shake?.offset(dt);
    const t = Math.tan((camera.fov * Math.PI) / 360);
    // the whole row across, and from the road to over the roofs
    const leaving = this.racers.some((r) => r.act === 'reverse' || r.act === 'road');
    this.back = mix(this.back ?? 0, this.phase === 'end' ? 1 : leaving ? 0.7 : 0, 1 - Math.exp(-dt * 2.6)); // room for the van on the road
    const d = Math.max(this.wide / 2 / t / (camera.aspect || 16 / 9), 6.1 / t) * (1 + this.back * 0.07);
    const D = d + 1;
    const road = 7.8 - D * Math.tan(Math.atan(7.8 / (D - ROAD - 2)) - Math.atan(t)); // so that its wheels are in the picture
    camera.position.set(0, 7.8, D);
    if (s) camera.position.addScaledVector(s, 0.6);
    camera.lookAt(0, mix(4.75, Math.min(4.75, road), this.back), 0);
  }

  /** Where a thing should be: in the boot (which moves), or in the heap. Returns a key for the place. */
  goal(r, o) {
    const at = r.k > r.show || r.done ? r.packed?.get(o.id) : r.put.get(o.id);
    return at ? `boot|${at[0]}|${at[1]}` : 'heap';
  }
  /** The pose that belongs to such a key, into O. */
  pose(r, o) {
    if (o.key === 'heap' || o.key === 'window') {
      const s = r.spots[o.id];
      O.position.set(r.x + s.x, s.y, s.z);
      O.quaternion.copy(s.q);
      return;
    }
    const [, x, y] = o.key.split('|').map(Number);
    const { w, h } = LUGGAGE[o.id];
    const { cols, rows } = sizeOf(r.show);
    O.position.set((x + w / 2 - cols / 2) * CELL, SILL + 0.04 + (rows - y - h / 2) * CELL, -0.31).applyMatrix4(r.car.matrixWorld);
    r.car.getWorldQuaternion(O.quaternion);
  }

  moveThings(r, dt) {
    const over = this.phase === 'end' && !r.done;
    for (const o of r.list) {
      if (o.fly) {
        // everything comes out again
        const f = o.fly;
        f.v.y -= 17 * dt;
        o.pos.addScaledVector(f.v, dt);
        f.a += f.w * dt;
        o.q.copy(f.q0).premultiply(Q.setFromAxisAngle(f.axis, f.a));
        if (o.pos.y < 0.3 && f.v.y < 0) {
          o.pos.y = 0.3;
          f.v.y *= -0.38;
          f.v.x *= 0.6;
          f.v.z *= 0.6;
          f.w *= 0.45;
        }
        o.s = 1;
      } else {
        if (o.wait > 0) {
          o.wait -= dt;
          if (o.wait > 0) continue;
          r.throwT = 0.42;
        }
        const key = o.via ? 'via' : over ? o.key : this.goal(r, o);
        if (key !== o.key) {
          const thrown = o.key === 'window' || o.key === 'via';
          o.hop = { t: 0, dur: o.key === 'window' ? 0.62 : o.key === 'via' ? 0.42 : 0.3, up: o.key === 'window' ? 1.5 : o.key === 'via' ? 0.9 : 0.55, from: o.pos.clone(), q: o.q.clone(), spin: thrown ? (o.id.length % 2 ? 1 : -1) * TAU : 0, out: key !== 'heap' && !thrown ? 0.7 : 0 };
          o.key = key;
        }
        if (o.key === 'window') continue;
        if (o.key === 'via') {
          O.position.set(r.x + 0.3, sizeOf(r.show).roof + 0.35, TAIL - 1.2);
          O.quaternion.identity();
        } else this.pose(r, o);
        const h = o.hop;
        if (h) {
          h.t = Math.min(1, h.t + dt / h.dur);
          const u = h.t;
          o.pos.lerpVectors(h.from, O.position, u);
          o.pos.y += h.up * 4 * u * (1 - u);
          o.pos.z += h.out * 4 * u * (1 - u);
          o.q.slerpQuaternions(h.q, O.quaternion, u);
          if (h.spin) o.q.premultiply(Q.setFromAxisAngle(V.set(0, 0, 1), h.spin * (1 - u)));
          o.s = Math.min(1, o.s + dt * 6);
          if (u >= 1) {
            o.hop = null;
            this.landed(r, o);
          }
        } else {
          o.pos.copy(O.position);
          o.q.copy(O.quaternion);
          o.s = 1;
        }
      }
      this.things[o.id].mesh.setMatrixAt(r.i, M.compose(o.pos, o.q, V.copy(ONE).multiplyScalar(o.s)));
    }
  }
  landed(r, o) {
    const size = LUGGAGE[o.id].cells.length;
    if (o.key === 'via') {
      // off the roof of the car it goes
      o.via = false;
      r.sagV -= 1.2;
      this.ctx.sfx.bubble();
      return;
    }
    if (o.key === 'heap') {
      if (this.time - (this.knock || 0) > 0.06) {
        this.knock = this.time;
        this.ctx.sfx.tok(size + 1);
      }
      for (let k = 0; k < 3; k++) this.puffs.emit({ pos: { x: o.pos.x, y: 0.12, z: o.pos.z + 0.2 }, vel: { x: 0, y: 0.7, z: 0.5 }, spread: 1.3, color: '#e9dcc4', size: 0.3, grow: 1.5, life: 0.45 });
      return;
    }
    r.sagV -= 0.35 + size * 0.09;
    r.tipV += 0.1;
  }
  burst(r) {
    r.lidTo = 0;
    r.lidV = -9;
    r.sagV += 3;
    r.car.updateMatrixWorld();
    for (const o of r.list) {
      if (!o.key.startsWith('boot')) continue;
      const a = Math.random() * TAU;
      o.fly = { v: new THREE.Vector3(Math.sin(a) * 3.2, 7 + Math.random() * 5.5, 1.2 + Math.random() * 2.2), q0: o.q.clone(), axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, 1).normalize(), a: 0, w: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 7) };
    }
    this.pops.pop(pick(['BOING!', 'ÅH NEJ!', 'POFF!']), { x: r.x, y: 4.6, z: TAIL + 1.5 }, '#ffe08a', 1.3);
    for (let k = 0; k < 8; k++) this.puffs.emit({ pos: { x: r.x, y: 2, z: TAIL + 0.3 }, vel: { x: 0, y: 2, z: 2 }, spread: 3, color: '#f4ecdc', size: 0.7, grow: 2, life: 0.7 });
  }

  /** What the car, its lid and the door are doing. */
  moveCar(r, dt, t) {
    r.actT += dt;
    const behind = r.k > r.show && (this.phase !== 'end' || r.done); // it is shut on the phone, but not here yet
    const { sfx } = this.ctx;
    let load = r.done || r.k > r.show ? 1 : this.share(r);
    let door = 0;
    if (r.act === 'park' && behind && r.list.every((o) => !(o.wait > 0))) {
      r.act = 'slam';
      r.actT = 0;
      r.lidTo = 1;
      r.lidV = 7;
      r.banged = false;
    } else if (r.act === 'slam' && r.actT > 0.62) {
      r.act = r.show === 2 ? 'wait' : 'leave';
      r.actT = 0;
      if (r.show === 2) this.pops.pop('VÄNTA PÅ MIG!', { x: r.x, y: WIN.y + 0.95, z: FRONT + 1.6 }, '#fffaf0', 1.3);
    } else if (r.act === 'leave') {
      const u = Math.min(1, r.actT / 0.55);
      r.z = -AWAY * u * u;
      if (Math.random() < dt * 40) this.smoke(r.x + 0.8, TAIL + r.z + 0.4, 0, 2.2);
      if (u >= 1) {
        r.act = 'door';
        r.actT = 0;
        sfx.clunk();
      }
    } else if (r.act === 'door') {
      load = 0;
      door = Math.sin(clamp(r.actT / 0.36) * Math.PI) ** 0.6;
      if (r.actT > 0.17 && !r.swapped) {
        // the house swallows one car and hands out the next
        r.swapped = true;
        r.show++;
        r.shells.forEach((g, k) => (g.visible = k === r.show));
        r.lid = 1;
        r.lidTo = 1;
        for (const o of r.list) this.things[o.id].mesh.setMatrixAt(r.i, NOWHERE);
        this.lay(r, r.show);
        for (const o of r.list) o.wait += 0.5;
      }
      if (r.actT > 0.36) {
        r.act = 'back';
        r.actT = 0;
        r.swapped = false;
        for (let k = 0; k < 2; k++) sfx.beep(k * 0.24);
      }
    } else if (r.act === 'back') {
      load = 0;
      const u = Math.min(1, r.actT / 0.7);
      r.z = -AWAY * (1 - u) ** 2;
      if (u > 0.55) r.lidTo = 0;
      if (u >= 1) {
        r.act = 'park';
        r.actT = 0;
        r.tipV -= 0.5;
      }
    } else if (r.act === 'wait') {
      // Grandma comes along: out of the window and in through the roof
      r.ride = clamp(r.actT / 0.6);
      if (r.ride >= 1) {
        r.act = 'reverse';
        r.actT = 0;
        r.sagV -= 3;
        this.smoke(r.x, TAIL - 1, 3.6, 0, 6);
        sfx.thud();
        for (let k = 0; k < 3; k++) sfx.beep(k * 0.24);
      }
    } else if (r.act === 'reverse') {
      // out backwards, round, and there is the road
      const u = Math.min(1, r.actT / 0.95);
      r.z = ease(u) * (ROAD + LONG / 2 - TAIL);
      r.yaw = -ease(clamp((u - 0.35) / 0.65)) * (Math.PI / 2);
      if (u >= 1) {
        r.act = 'road';
        r.actT = 0;
        r.speed = 0;
        sfx.horn();
      }
    } else if (r.act === 'road' || r.act === 'lap') {
      const stop = this.phase === 'end' && r === this.winner ? Math.max(r.x, r.act === 'lap' ? -Infinity : r.cx) : Infinity;
      const room = stop - r.cx;
      r.speed = room > 6 ? Math.min(26, r.speed + 26 * dt) : Math.max(0, Math.min(r.speed + 26 * dt, room * 4.2));
      r.cx += r.speed * dt;
      r.sagV += Math.sin(r.actT * 21) * dt * (6 + r.speed * 1.4);
      if (Math.random() < dt * (8 + r.speed * 2)) this.smoke(r.cx - LONG / 2 - 0.2, ROAD + 0.7, 0, 0.3, 1, -2);
      if (r.speed < 0.5 && Math.floor(r.actT * 2.4) !== Math.floor((r.actT - dt) * 2.4)) r.sagV += 1.7;
      if (r.cx > this.wide * 0.75 + 4) {
        r.act = 'gone';
        r.actT = 0;
      }
    } else if (r.act === 'gone' && this.phase === 'end' && r === this.winner) {
      // …and once more past everybody, with the horn
      r.act = 'lap';
      r.actT = 0;
      r.cx = -this.wide * 0.6 - 3;
      r.speed = 16;
      sfx.horn();
    }
    const out = r.act === 'road' || r.act === 'gone' || r.act === 'lap';
    r.shutK = mix(r.shutK, out ? 1 : 0, Math.min(1, dt * 5));
    r.door.scale.y = Math.max(0.03, door, r.shutK);

    // somebody tried to shut it, and it was not done yet
    if (r.bounced > 0) {
      r.bounced -= dt;
      r.lidTo = r.bounced > 0 ? 0.92 : 0;
      if (r.bounced <= 0) r.lidV = -8;
    }
    // the lid, and how it sits: the more there is in it, the lower. (In small steps: springs hate a slow computer.)
    const stiff = r.lidTo > 0.9;
    const steps = Math.ceil(dt / 0.012);
    for (let k = 0, h = dt / steps; k < steps; k++) {
      r.lidV += ((r.lidTo - r.lid) * (stiff ? 520 : 150) - r.lidV * (stiff ? 20 : 10)) * h;
      r.lid += r.lidV * h;
      if (r.lid >= 1) {
        if (r.act === 'slam' && !r.banged) this.bang(r);
        r.lid = 1;
        r.lidV = Math.min(0, r.lidV * -0.12);
      }
      r.sagV += ((-0.15 * load - r.sag) * 170 - r.sagV * 9) * h;
      r.sag += r.sagV * h;
      r.tipV += ((0.045 * load - r.tip) * 120 - r.tipV * 8) * h;
      r.tip += r.tipV * h;
    }
    r.shells[r.show].userData.lid.rotation.x = mix(-1.98, 0, r.lid);
    // (its own middle is where its tail is)
    const L = LONG / 2;
    r.car.position.set((out ? r.cx : r.x) + Math.sin(r.yaw) * L, r.sag, out ? ROAD : TAIL + r.z - L + Math.cos(r.yaw) * L);
    r.car.rotation.set(-r.tip, r.yaw, 0);
    r.car.updateMatrixWorld();
    void t;
  }
  smoke(x, z, y = 0, back = 1, n = 1, side = 0.2) {
    for (let k = 0; k < n; k++) this.puffs.emit({ pos: { x, y: y + 0.4, z }, vel: { x: side, y: 0.65, z: back }, spread: 0.7, color: '#e4ddd0', size: 0.4, grow: 2.2, life: 0.65 });
  }
  bang(r) {
    r.banged = true;
    this.shake.kick(0.32);
    r.sagV -= 2.6;
    r.tipV += 0.9;
    for (const o of this.racers) if (o !== r) o.sagV -= 0.7 / (1 + Math.abs(o.i - r.i));
    const { W } = sizeOf(r.show);
    for (let k = 0; k < 14; k++) this.puffs.emit({ pos: { x: r.x + (k / 13 - 0.5) * W, y: 0.95, z: TAIL + 0.2 }, vel: { x: (k / 13 - 0.5) * 3, y: 0.7, z: 1.6 }, spread: 1.1, color: '#f0e6d4', size: 0.42, grow: 2, life: 0.55 });
    this.pops.pop(pick(['SMÄLL!', 'DUNK!', 'PANG!']), { x: r.x, y: 1.9, z: TAIL + 1.6 }, '#fffaf0', 1.35);
  }

  moveGrandma(r, dt, t) {
    r.throwT = Math.max(0, r.throwT - dt);
    const ride = r.ride || 0;
    const end = this.phase === 'end';
    const busy = r.list.some((o) => o.wait > 0 && o.wait < 0.5) || r.throwT > 0;
    r.gran += ((busy || r.done || this.phase !== 'wait' ? 1 : 0.55) - r.gran) * Math.min(1, dt * 9);
    const bob = Math.sin(t * 2.1 + r.i * 1.9) * 0.03;
    O.position.set(r.x + Math.sin(t * 0.7 + r.i * 2.4) * 0.12, WIN.y - 0.25 + (r.gran - 1) * 1.1 + bob + r.throwT * 0.3, FRONT - 0.62 + r.throwT * 0.5);
    O.rotation.set(0.1 + (r.throwT > 0 ? Math.sin((r.throwT / 0.42) * Math.PI) * 0.35 : 0), Math.sin(t * 0.9 + r.i) * 0.18, Math.sin(t * 1.7 + r.i) * 0.05);
    let s = 0.98;
    let up;
    if (ride > 0) {
      // over the flowers, through the roof, and off
      V.set(0, sizeOf(2).roof + 0.12, -1.0).applyMatrix4(r.car.matrixWorld);
      const hop = Math.sin(ride * Math.PI) * 1.5;
      O.position.lerp(V, ride);
      O.position.y += hop + (ride >= 1 ? Math.abs(Math.sin(t * 7)) * 0.12 : 0);
      O.rotation.set(0, Math.sin(t * 1.4) * 0.2, (1 - ride) * ride * 3 + Math.sin(t * 5) * 0.06);
      s = mix(0.98, 1.12, ride);
      up = -1.6 + Math.sin(t * 11 + r.i) * 0.5;
    } else if (r.throwT > 0) up = -1.9 + (1 - r.throwT / 0.42) * 2.2;
    else up = end ? -1.5 + Math.sin(t * 3 + r.i) * 0.06 : 0.2; // folded on the sill, or hands on her cheeks
    if (end && !ride) O.rotation.y += Math.sin(t * 6 + r.i) * 0.16;
    O.scale.setScalar(s);
    this.grannies.set(r.i, O);
    r.arm = mix(r.arm ?? 0.2, up, Math.min(1, dt * 22));
    O.position.y += 0.44 * s;
    O.position.z += 0.1;
    O.rotation.x += r.arm;
    if (ride >= 1) O.rotation.z += Math.sin(t * 9 + r.i) * 0.4;
    this.arms.set(r.i, O);
    O.rotation.set(0, 0, 0);
    O.scale.setScalar(1);
  }

  effects(dt, t) {
    for (const r of this.racers) {
      this.moveCar(r, dt, t);
      this.moveThings(r, dt);
      this.moveGrandma(r, dt, t);
    }
    for (const id in this.things) this.things[id].done();
    this.grannies.done();
    this.arms.done();
    this.anna.userData.tick(dt, t);
    this.puffs.update(dt);
    this.confetti.update(dt);
    this.pops.update(dt);
    this.updateCamera(dt);
  }
  hide() {
    for (const id in this.things) for (const r of this.racers) this.things[id].mesh.setMatrixAt(r.i, NOWHERE);
  }

  board() {
    const chips = chipsHud(this.ctx.players, (p) => {
      const r = this.racers.find((x) => x.p === p);
      return r.done ? 'iväg!' : '●'.repeat(r.k) + `<s>${'●'.repeat(3 - r.k)}</s>`;
    }, (p) => {
      const r = this.racers.find((x) => x.p === p);
      return !r.done && r.k === 2 && r.put.size >= r.items.length - 1 && this.phase === 'pack' ? 'hot' : '';
    });
    if (this.phase === 'end') return `${chips}<div class="mg-big">${esc(this.winner.p.name)} ${this.winner.done ? 'har semester!' : 'packade mest!'}</div>`;
    const clock = this.phase === 'pack' && (this.lastCall || this.left < 10) ? `<div class="mg-timer last-call">${Math.max(0, Math.ceil(this.left))}</div>` : '';
    const news = this.news && this.time - this.newsAt < 2 ? `<div class="mg-news">${this.news}</div>` : '';
    return `${clock}${chips}${news}`;
  }

  play() {
    const { engine, hud } = this.ctx;
    this.phase = 'pack';
    for (const r of this.racers) this.sendView(r);
    return new Promise((resolve) => {
      this.off = engine.onUpdate((dt, t) => {
        this.step(dt);
        if (!this.ctx.sim) this.effects(dt, t);
        hud.mg(this.board());
        if (this.phase !== 'end' || this.t < 2.8) return;
        this.off();
        const results = rankBy(
          this.racers.map((r) => {
            const togo = this.boots.slice(r.k).reduce((s, b) => s + b.ids.length, 0) + r.late - r.put.size;
            return { id: r.p.id, value: r.done ? 1000 - r.done : r.k + this.share(r), label: r.done ? `iväg efter ${Math.round(r.done)} s` : `${count(togo, 'sak', 'saker')} kvar` };
          }),
          true,
        );
        this.off = this.ctx.sim ? null : engine.onUpdate((d, tt) => {
          this.t += d;
          this.effects(d, tt);
        });
        resolve(results);
      });
    });
  }

  /** The van on the road, with Grandma dancing on its roof; or whoever packed the most, still at the garage. */
  victory(winners) {
    const best = this.racers.filter((r) => winners.includes(r.p));
    const box = new THREE.Box3();
    for (const r of best) {
      const { W, roof } = sizeOf(r.show);
      const away = r.act === 'road' || r.act === 'gone' || r.act === 'lap';
      const [x, z, w, d] = away ? [r === this.winner ? r.x : r.cx, ROAD, LONG, W] : [r.x, TAIL - 0.5, W, 1];
      box.expandByPoint(V.set(x - w / 2, 0, z - d / 2)).expandByPoint(V.set(x + w / 2, roof + (r.ride > 0 ? 1.5 : 0), z + d / 2));
    }
    return { cars: best.map((r) => r.car), box, spin: 0.35, gap: 3 };
  }

  labState() {
    return { scores: Object.fromEntries(this.racers.map((r) => [r.p.id, r.done ? 10 - r.done / 100 : r.k + this.share(r)])), out: [] };
  }
  labExtra() {
    const n = this.racers.length;
    return { off: this.racers.filter((r) => r.done).length / n, first: Math.min(...this.racers.map((r) => r.done || 999)), hints: this.racers.reduce((s, r) => s + r.hints, 0) / n };
  }
  dispose() {
    this.off?.();
  }
}

/** Knows how it fits (more or less), but has good and bad moments, puts things wrong and gets stuck. */
function bot(game, p, skill, rand) {
  const r = game.racers.find((x) => x.p === p);
  let k = -1;
  let todo = [];
  let wait = 0;
  let put = new Map();
  let eye = 1; // how well it sees this puzzle
  let stuck = 0;
  const slip = 0.34 - skill * 0.2;
  const think = () => (2.75 - skill) * eye * (0.55 + rand() * 0.9);
  const hit = (id, x, y) => {
    const mine = squares(id, x, y);
    return [...put].filter(([o, at]) => o !== id && squares(o, ...at).some(([a, b]) => mine.some(([c, d]) => c === a && d === b))).map(([o]) => o);
  };
  const free = (id, b) => {
    const list = [];
    for (let y = 0; y + LUGGAGE[id].h <= b.h; y++) for (let x = 0; x + LUGGAGE[id].w <= b.w; x++) if (!hit(id, x, y).length) list.push([x, y]);
    return list[Math.floor(rand() * list.length)];
  };
  return {
    step(dt, t, view, send) {
      if (game.phase !== 'pack' || r.done) return;
      if (r.k !== k) {
        k = r.k;
        put = new Map();
        eye = Math.exp((rand() + rand() + rand() - 1.5) * 0.95);
        stuck = k && rand() < 0.6 - skill * 0.25 ? 2 + Math.floor(rand() * 3) : 0;
        todo = [...game.boots[k].put].sort((a, b) => LUGGAGE[b[0]].cells.length - LUGGAGE[a[0]].cells.length + (rand() - 0.5) * 4);
        wait = (k ? 1 : 0.5) + think() * 0.7;
      }
      if ((wait -= dt) > 0) return;
      const b = game.boots[k];
      const tell = () => send({ t: 'pack', k, put: [...put].map(([o, q]) => [o, ...q]) });
      const missing = r.items.filter((id) => !put.has(id));
      if (!missing.length) {
        send({ t: 'shut', k });
        wait = 0.6 + (0.8 - skill * 0.35) * (0.6 + rand() * 0.8);
        return;
      }
      if (stuck && put.size === r.items.length - 1 && !r.late) {
        // this cannot be right… some of it has to come out again
        for (const id of [...put.keys()].sort(() => rand() - 0.5).slice(0, stuck)) put.delete(id);
        stuck = 0;
        tell();
        wait = think() * 1.3;
        return;
      }
      // the next thing that is not in yet, where it belongs, or thereabouts
      const next = todo.find(([id]) => missing.includes(id));
      const id = next?.[0] || missing[0];
      let at = next ? [next[1], next[2]] : free(id, b);
      if (next && rand() < slip) at = free(id, b) || at;
      if (!at) at = [0, 0];
      for (const o of hit(id, ...at)) put.delete(o);
      put.set(id, at);
      tell();
      wait = put.size === r.items.length ? 0.35 + rand() * 0.5 : next ? think() : 1;
    },
  };
}

export default {
  id: 'pack-the-boot',
  ownEnd: true, // (says itself how it ended)
  name: 'Packa bagaget',
  howTo: 'Mormor har packat åt dig, och hon kastar ut allt genom fönstret. Tryck in alltihop i bagaget på mobilen och svep sedan nedåt för att smälla igen luckan. Den som först har stängt luckan tre gånger får åka på semester.',
  controlsText: 'Dra in sakerna i bagaget, svep igen luckan',
  practice: 22,
  create: (ctx) => new PackTheBoot(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: { last: [10, 20, 1], patience: [9, 20, 1], behind: [0, 6, 1], again: [3, 7, 0.5] },
  labGoals: { duration: [35, 85] },
  labChecks: (records) => {
    const all = (k) => records.map((q) => q.extra?.[k]).filter(Number.isFinite);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return [
      { name: 'who got away', value: mean(all('off')), lo: 0.4, hi: 0.95, softLo: 0.2, softHi: 1, weight: 1 },
      { name: 'first one off after', value: mean(all('first')), lo: 36, hi: 65, softLo: 22, softHi: 90, weight: 1 },
      { name: 'hints each', value: mean(all('hints')), lo: 0, hi: 1.5, softLo: 0, softHi: 4, weight: 0.5 },
    ];
  },
};
