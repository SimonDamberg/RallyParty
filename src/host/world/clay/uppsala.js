// Clay Uppsala on New Year's Eve: the cathedral and its twin spires, the
// castle on its hill with Gunillaklockan, Fyrisån between stone quays with
// arched bridges, the mounds of Gamla Uppsala, old-town houses with lit
// windows, advent stars and candlesticks, a Christmas tree on the square,
// market stalls, a skating rink, street lamps, townsfolk with sparklers and
// the countdown clock. All original, stylised pieces in the clay look.
//
// Props take the scenery context from ClayWorld.buildScenery (see props.js).
import * as THREE from 'three';
import { ribbon } from '../board.js';
import { bannerTexture } from '../textures.js';
import { clay, squish } from './kit.js';
import { canvasTexture, shadeHex } from './toolkit.js';
import { G, M, V, merged, pick, prism, roundBox, stripes } from './props.js';

// --- glowing materials ---------------------------------------------------------------------
const glows = new Map();
/** A glowing material (lit windows, lanterns, fairy lights). Cached, so it batches like clay. */
export function glow(color, intensity = 1.3, map = null) {
  const key = `${color}|${intensity}|${map?.uuid || ''}`;
  if (!glows.has(key)) glows.set(key, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, emissiveMap: map, map, roughness: 0.7 }));
  return glows.get(key);
}
const WARM = '#ffcf73';
const LIT = () => glow(WARM, 1.25);
const DARKPANE = '#2c3354';

// --- people ---------------------------------------------------------------------------------
const SKIN = ['#f2c9a4', '#e0ad86', '#c98d66', '#8f5f43'];
/**
 * A peg person in a winter coat and bobble hat (static). Returns the world
 * position of their right hand, held up (for a sparkler) when `wave` is set.
 */
export function person(ctx, x, z, ry, { coat = null, hat = null, s = 1, wave = false } = {}) {
  const { T, R } = ctx;
  const c = coat || pick(R, T.crowd);
  const h = hat || pick(R, T.crowd);
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(G('pegBody', () => squish(new THREE.CapsuleGeometry(0.24, 0.5, 4, 12), 0.01, 2)), c, M(0, 0.5, 0));
  put(G('pegHead', () => new THREE.SphereGeometry(0.2, 14, 10)), pick(R, SKIN), M(0, 1.1, 0));
  put(G('pegHat', () => new THREE.SphereGeometry(0.21, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), h, M(0, 1.14, 0, { sy: 1.15 }));
  put(G('pegPom', () => new THREE.SphereGeometry(0.08, 8, 6)), '#fbf8f2', M(0, 1.4, 0));
  put(G('pegScarf', () => new THREE.TorusGeometry(0.17, 0.06, 6, 14).rotateX(Math.PI / 2)), shadeHex(h, 0.08), M(0, 0.9, 0));
  const arm = G('pegArm', () => new THREE.CapsuleGeometry(0.07, 0.4, 3, 6));
  put(arm, c, M(-0.3, 0.62, 0, { rz: 0.35 }));
  if (wave) {
    put(arm, c, M(0.3, 0.92, 0.08, { rz: -2.5, rx: -0.3 }));
    put(G('sparkStick', () => new THREE.CylinderGeometry(0.015, 0.015, 0.5, 4)), '#6a6a72', M(0.5, 1.32, 0.15, { rz: -0.4 }));
    return new THREE.Vector3(0.6, 1.56, 0.18).applyMatrix4(m);
  }
  put(arm, c, M(0.3, 0.62, 0, { rz: -0.35 }));
  return null;
}

// --- buildings ------------------------------------------------------------------------------
/**
 * An old-town house: two or three storeys of plaster under a steep snowy roof, with lit
 * windows, some with an advent star or candlestick, and a wreath on the door. Front is local +z.
 */
export function townHouse(ctx, x, z, ry, { w = null, d = 3.6, floors = null, wall = null, roof = null, s = 1 } = {}) {
  const { T, R } = ctx;
  const W = w ?? 3.6 + Math.floor(R() * 3) * 0.8;
  const F = floors ?? 2 + Math.floor(R() * 2);
  const H = F * 1.9 + 0.3;
  const wc = wall || pick(R, T.walls);
  const rc = roof || pick(R, T.roofs);
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(squish(roundBox(W, H, d, 0.16), 0.02, x + z, 1.2), wc, M(0, H / 2, 0));
  put(G('plinth', () => roundBox(1, 0.5, 1, 0.08)), shadeHex(wc, -0.22), M(0, 0.25, 0, { sx: W + 0.12, sz: d + 0.12 }));
  const rh = d * 0.72;
  put(squish(prism(W + 0.4, d + 0.6, rh, 0.1), 0.02, x - z, 1.2), rc, M(0, H - 0.05, 0));
  put(squish(prism(W + 0.5, d + 0.7, rh * 0.6, 0.12), 0.03, x, 1.4), T.snow, M(0, H + rh * 0.45, 0));
  // a cornice under the roof
  put(G('cornice', () => roundBox(1, 0.22, 1, 0.08)), '#f4ede1', M(0, H - 0.1, 0, { sx: W + 0.18, sz: d + 0.18 }));
  // plain boxes: thousands of these, and at night a lit pane is a flat glow anyway
  const frame = G('hframe', () => new THREE.BoxGeometry(0.82, 1.08, 0.1));
  const pane = G('hpane', () => new THREE.BoxGeometry(0.62, 0.86, 0.1));
  const cols = Math.max(2, Math.floor(W / 1.25));
  for (let f = 0; f < F; f++)
    for (let c = 0; c < cols; c++) {
      const wx = (c - (cols - 1) / 2) * (W / cols);
      const wy = 1.05 + f * 1.9;
      if (f === 0 && c === cols - 1) continue; // the door goes here
      for (const side of [1, -1]) {
        const lit = R() < 0.72;
        put(frame, '#f6efe4', M(wx, wy, side * (d / 2 + 0.03)));
        put(pane, lit ? LIT() : DARKPANE, M(wx, wy, side * (d / 2 + 0.06)));
        if (side === 1 && lit && R() < 0.22) {
          // an advent star hanging in the window
          put(G('advStar', () => new THREE.OctahedronGeometry(0.2, 0)), glow(R() < 0.5 ? '#fff1c9' : '#ff6b5a', 1.6), M(wx, wy + 0.1, d / 2 + 0.16, { sy: 1.3, ry: 0.6 }));
        } else if (side === 1 && lit && R() < 0.18) {
          // an electric candlestick: seven little flames in a triangle
          put(G('candleBase', () => new THREE.BoxGeometry(0.56, 0.1, 0.08)), '#3a2c26', M(wx, wy - 0.33, d / 2 + 0.14));
          for (let k = 0; k < 7; k++) {
            const kx = (k - 3) * 0.075;
            put(G('candleFlame', () => new THREE.OctahedronGeometry(0.04, 0)), glow('#fff3c4', 2.2), M(wx + kx, wy - 0.22 + (3 - Math.abs(k - 3)) * 0.04, d / 2 + 0.15));
          }
        }
      }
    }
  // the door with a wreath
  const dx = ((cols - 1) / 2) * (W / cols);
  put(G('hdoor', () => roundBox(0.9, 1.55, 0.14, 0.08)), '#5b3a26', M(dx, 0.78, d / 2 + 0.04));
  put(G('wreath', () => new THREE.TorusGeometry(0.2, 0.07, 6, 14)), '#2f7a55', M(dx, 1.12, d / 2 + 0.14));
  put(G('bow', () => new THREE.SphereGeometry(0.06, 6, 5)), '#d6533f', M(dx, 0.93, d / 2 + 0.18));
  put(G('doorLamp', () => new THREE.SphereGeometry(0.1, 8, 6)), LIT(), M(dx + 0.65, 1.7, d / 2 + 0.16));
  // a chimney with snow on top
  put(G('hchim', () => squish(roundBox(0.55, 1.5, 0.55, 0.1), 0.02, 2)), shadeHex(wc, -0.25), M(-W * 0.28, H + rh * 0.5, -d * 0.12));
  put(G('hchimSnow', () => squish(roundBox(0.68, 0.2, 0.68, 0.08), 0.02, 4)), T.snow, M(-W * 0.28, H + rh * 0.5 + 0.78, -d * 0.12));
  return { w: W, d, h: H + rh };
}

/**
 * The cathedral: a red-brick nave and transept with an apse, a copper roof, and the west front
 * with two tall towers and spires, clock faces and a glowing rose window. The west front faces
 * local +z. About 40 m to the tips at s = 1.
 */
export function cathedral(ctx, x, z, ry, { s = 1 } = {}) {
  const { T } = ctx;
  const brick = '#b4553d';
  const brickDark = '#9b4532';
  const copper = '#5f8f7f';
  const spire = '#4b6a64';
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  // nave, transept and apse
  put(squish(roundBox(10, 13, 30, 0.3), 0.01, 1, 0.6), brick, M(0, 6.5, -17));
  put(squish(prism(31, 11, 7, 0.15), 0.01, 2, 0.6), copper, M(0, 12.9, -17, { ry: Math.PI / 2 }));
  put(squish(prism(31.4, 11.6, 4.2, 0.18), 0.02, 3, 0.8), T.snow, M(0, 15.2, -17, { ry: Math.PI / 2 }));
  put(squish(roundBox(24, 12, 8, 0.3), 0.01, 4, 0.6), brick, M(0, 6, -22));
  put(squish(prism(24.5, 9, 6, 0.15), 0.01, 5, 0.6), copper, M(0, 11.9, -22));
  put(squish(prism(24.9, 9.6, 3.6, 0.18), 0.02, 6, 0.8), T.snow, M(0, 13.9, -22));
  put(G('apse', () => squish(new THREE.CylinderGeometry(5, 5, 12, 20, 1, false, Math.PI / 2, Math.PI), 0.01, 7, 0.6)), brick, M(0, 6, -32));
  put(G('apseRoof', () => squish(new THREE.ConeGeometry(5.4, 6, 20, 2, false, Math.PI / 2, Math.PI), 0.01, 8)), copper, M(0, 15, -32));
  // a slim crossing spire
  put(G('flecheBase', () => new THREE.CylinderGeometry(1.1, 1.3, 3, 8)), copper, M(0, 18.5, -22));
  put(G('fleche', () => new THREE.ConeGeometry(1.1, 8, 8)), spire, M(0, 24, -22));
  // buttresses and tall lancet windows down both sides of the nave
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const zz = -4.5 - k * 4.6;
      if (zz < -18.5 && zz > -25.5) continue; // the transept
      put(G('lancet', () => roundBox(1.1, 5.2, 0.2, 0.3)), glow('#ffc36b', 1.1), M(sd * 5.02, 7, zz, { ry: Math.PI / 2 }));
      put(G('buttress', () => squish(roundBox(1.2, 10, 1.1, 0.2), 0.02, 9)), brickDark, M(sd * 5.4, 5, zz - 2.3));
    }
    // the transept ends: a big lancet each
    put(G('transLancet', () => roundBox(2.2, 6.5, 0.2, 0.6)), glow('#ffc36b', 1.1), M(sd * 12.02, 6.5, -22, { ry: Math.PI / 2 }));
  }
  // the west front: two towers and the wall between them
  put(squish(roundBox(5.4, 20, 2, 0.2), 0.01, 10, 0.6), brick, M(0, 10, -0.6));
  for (const sd of [-1, 1]) {
    const tx = sd * 4.9;
    put(squish(roundBox(5, 27, 5, 0.25), 0.01, 11 + sd, 0.6), brick, M(tx, 13.5, -1.5));
    put(G('towerBand', () => roundBox(5.3, 0.45, 5.3, 0.12)), '#e9dcc5', M(tx, 18.2, -1.5));
    put(G('towerBand', () => roundBox(5.3, 0.45, 5.3, 0.12)), '#e9dcc5', M(tx, 26.8, -1.5));
    // belfry openings and a lit clock face
    for (const [fx, fz, fr] of [
      [0, 2.55, 0],
      [sd * 2.55, 0, sd * Math.PI / 2],
    ]) {
      put(G('belfry', () => roundBox(0.8, 2.6, 0.15, 0.3)), '#2e2a36', M(tx + fx - Math.cos(fr) * 0.8, 24.2, -1.5 + fz, { ry: fr }));
      put(G('belfry', () => roundBox(0.8, 2.6, 0.15, 0.3)), '#2e2a36', M(tx + fx + Math.cos(fr) * 0.8, 24.2, -1.5 + fz - Math.sin(fr) * 1.6, { ry: fr }));
      put(G('clockFace', () => new THREE.CircleGeometry(1.35, 28)), glow('#fff4d6', 0.9, clockFaceTexture()), M(tx + fx * 1.01, 21.2, -1.5 + fz * 1.01, { ry: fr }));
      put(G('clockRim', () => new THREE.TorusGeometry(1.4, 0.12, 6, 28)), T.gold, M(tx + fx * 1.01, 21.2, -1.5 + fz * 1.01, { ry: fr }));
    }
    // the spire with a gold ball and cross
    put(G('spireBase', () => squish(new THREE.CylinderGeometry(2.4, 2.7, 1.6, 8), 0.01, 3)), copper, M(tx, 27.8, -1.5, { ry: Math.PI / 8 }));
    put(G('spire', () => new THREE.ConeGeometry(2.4, 15, 8, 3)), spire, M(tx, 36, -1.5, { ry: Math.PI / 8 }));
    put(G('spireBall', () => new THREE.SphereGeometry(0.4, 10, 8)), T.gold, M(tx, 43.6, -1.5));
    put(G('crossV', () => roundBox(0.18, 1.6, 0.18, 0.05)), T.gold, M(tx, 44.7, -1.5));
    put(G('crossH', () => roundBox(0.9, 0.18, 0.18, 0.05)), T.gold, M(tx, 44.9, -1.5));
  }
  // the rose window and the portal
  put(G('roseRim', () => new THREE.TorusGeometry(2.25, 0.28, 8, 32)), '#e9dcc5', M(0, 13, 0.48));
  put(G('rose', () => new THREE.CircleGeometry(2.2, 32)), glow('#ffffff', 1.25, roseTexture()), M(0, 13, 0.45));
  put(G('portal', () => roundBox(3, 5, 0.3, 1.2)), '#e9dcc5', M(0, 2.5, 0.42));
  put(G('portalDoor', () => roundBox(2.2, 4.2, 0.3, 1)), '#4b2f22', M(0, 2.1, 0.5));
  put(G('portalLamp', () => new THREE.SphereGeometry(0.25, 10, 8)), LIT(), M(-1.9, 3.6, 0.8));
  put(G('portalLamp', () => new THREE.SphereGeometry(0.25, 10, 8)), LIT(), M(1.9, 3.6, 0.8));
}

let roseTex = null;
function roseTexture() {
  return (roseTex ||= canvasTexture(256, 256, (g, w, h) => {
    const c = w / 2;
    const cols = ['#ff5a5a', '#ffd04a', '#4fa8ff', '#7bd66e', '#c27bff', '#ff9a3c'];
    g.fillStyle = '#3b2a3a';
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 12; k++) {
      g.fillStyle = cols[k % cols.length];
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, c * 0.92, (k / 12) * Math.PI * 2 + 0.03, ((k + 1) / 12) * Math.PI * 2 - 0.03);
      g.fill();
    }
    g.fillStyle = '#3b2a3a';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.beginPath();
      g.arc(c + Math.cos(a) * c * 0.55, c + Math.sin(a) * c * 0.55, c * 0.12, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#ffe9a8';
    g.beginPath();
    g.arc(c, c, c * 0.26, 0, Math.PI * 2);
    g.fill();
  }));
}

let faceTex = null;
/** A clock face: cream with twelve chunky ticks. */
function clockFaceTexture() {
  return (faceTex ||= canvasTexture(256, 256, (g, w, h) => {
    const c = w / 2;
    g.fillStyle = '#fff4d6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2b2530';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.save();
      g.translate(c, c);
      g.rotate(a);
      g.fillRect(-(k % 3 ? 5 : 9), -c * 0.9, k % 3 ? 10 : 18, k % 3 ? 24 : 40);
      g.restore();
    }
    g.beginPath();
    g.arc(c, c, 10, 0, Math.PI * 2);
    g.fill();
  }));
}

/**
 * The castle on its hill: a long salmon-pink range with white trim and two round towers with
 * domed caps, lit windows, all on a snowy hill. Front faces local +z.
 */
export function castle(ctx, x, z, ry, { s = 1 } = {}) {
  const { T, R } = ctx;
  const pink = '#d98272';
  const roof = '#4d4b57';
  const dome = '#4e6b63';
  // the hill
  const hillH = 6.5;
  ctx.add(V('dome', 4, R(), () => new THREE.SphereGeometry(1, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.04, 2.2), T.snow, M(x, -0.05, z, { ry, sx: 30 * s, sy: hillH * s, sz: 21 * s }), { ground: true });
  const m = M(x, hillH * s - 0.9 * s, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  const L = 30;
  put(squish(roundBox(L + 1, 4, 9, 0.2), 0.01, 1), '#9f978c', M(0, -1.2, 0)); // stone plinth into the hill
  put(squish(roundBox(L, 8, 8, 0.25), 0.01, 2, 0.6), pink, M(0, 4, 0));
  put(G('cTrim', () => roundBox(1, 0.4, 1, 0.1)), '#f4ede1', M(0, 7.9, 0, { sx: L + 0.3, sz: 8.3 }));
  put(G('cTrim', () => roundBox(1, 0.4, 1, 0.1)), '#f4ede1', M(0, 0.3, 0, { sx: L + 0.3, sz: 8.3 }));
  put(squish(prism(L + 0.3, 8.6, 4.2, 0.12), 0.01, 3, 0.6), roof, M(0, 8.05, 0));
  put(squish(prism(L + 0.6, 9, 2.6, 0.14), 0.02, 4, 0.8), T.snow, M(0, 9.6, 0));
  // a central gable over the gate
  put(squish(roundBox(6, 9.5, 1.2, 0.2), 0.01, 5), pink, M(0, 4.75, 4.4));
  put(squish(prism(6.6, 2, 3, 0.1), 0.01, 6), '#f4ede1', M(0, 9.5, 4.4, { ry: Math.PI / 2, sx: 0.6 }));
  put(G('cGate', () => roundBox(2.2, 3.2, 0.3, 1)), '#4b2f22', M(0, 1.6, 5.05));
  // two rows of windows
  for (let row = 0; row < 2; row++)
    for (let k = 0; k < 11; k++) {
      const wx = -L / 2 + 2 + k * ((L - 4) / 10);
      if (Math.abs(wx) < 3.4) continue;
      put(G('cWin', () => new THREE.BoxGeometry(0.9, 1.4, 0.12)), R() < 0.75 ? LIT() : DARKPANE, M(wx, 2.4 + row * 3, 4.05));
      put(G('cWinFrame', () => new THREE.BoxGeometry(1.15, 1.65, 0.08)), '#f4ede1', M(wx, 2.4 + row * 3, 4.0));
    }
  // the round towers with their domed caps and lanterns
  for (const sd of [-1, 1]) {
    const tx = sd * (L / 2 + 1.5);
    put(G('cTower', () => squish(new THREE.CylinderGeometry(4, 4.3, 11, 24), 0.015, 7, 0.6)), pink, M(tx, 5.5, 0.5));
    put(G('cTowerTrim', () => new THREE.CylinderGeometry(4.15, 4.15, 0.45, 24)), '#f4ede1', M(tx, 10.9, 0.5));
    put(G('cDome', () => squish(new THREE.SphereGeometry(4.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0.02, 8)), dome, M(tx, 11, 0.5, { sy: 0.85 }));
    put(G('cDomeSnow', () => squish(new THREE.SphereGeometry(4.25, 24, 8, 0, Math.PI * 2, 0, Math.PI / 4.2), 0.03, 9)), T.snow, M(tx, 11.05, 0.5, { sy: 0.85 }));
    put(G('cLantern', () => new THREE.CylinderGeometry(0.8, 0.9, 1.6, 10)), dome, M(tx, 15.2, 0.5));
    put(G('cLanternLight', () => new THREE.CylinderGeometry(0.82, 0.82, 0.7, 10, 1, true)), LIT(), M(tx, 15.2, 0.5));
    put(G('cSpike', () => new THREE.ConeGeometry(0.7, 2.6, 10)), dome, M(tx, 17.3, 0.5));
    put(G('cBall', () => new THREE.SphereGeometry(0.28, 8, 6)), T.gold, M(tx, 18.7, 0.5));
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 2 + (k - 2.5) * 0.42;
      for (let row = 0; row < 2; row++)
        put(G('cTWin', () => new THREE.BoxGeometry(0.8, 1.3, 0.12)), R() < 0.7 ? LIT() : DARKPANE, M(tx + Math.cos(a) * 4.1, 3 + row * 3.6, 0.5 + Math.sin(a) * 4.1, { ry: Math.PI / 2 - a }));
    }
  }
  return { top: hillH * s };
}

/** Gunillaklockan: a little red wooden bell tower. */
export function bellTower(ctx, x, z, ry, { s = 1, y = 0 } = {}) {
  const { T } = ctx;
  const m = M(x, y, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(G('btLeg', () => roundBox(0.3, 5, 0.3, 0.06)), '#a8432f', M(sx * 1.1, 2.5, sz * 1.1, { rx: sz * 0.06, rz: -sx * 0.06 }));
  put(G('btBox', () => squish(roundBox(2.4, 1.8, 2.4, 0.1), 0.02, 2)), '#a8432f', M(0, 5.6, 0));
  put(G('btBell', () => new THREE.CylinderGeometry(0.3, 0.6, 0.9, 12)), T.gold, M(0, 4.4, 0));
  put(G('btRoof', () => new THREE.ConeGeometry(1.9, 2.4, 4).rotateY(Math.PI / 4)), '#3d3a44', M(0, 7.7, 0));
  put(G('btSnow', () => new THREE.ConeGeometry(1.5, 1.4, 4).rotateY(Math.PI / 4)), T.snow, M(0, 8.25, 0));
}

/** Gamla Uppsala: three big burial mounds in a row, and the little old church. */
export function mounds(ctx, x, z, ry, { s = 1 } = {}) {
  const { T, R } = ctx;
  const m = M(x, 0, z, { ry, s });
  for (const [mx, r, h] of [
    [-24, 11, 6],
    [0, 12, 6.6],
    [24, 11, 6.2],
  ]) {
    const p = new THREE.Vector3(mx, 0, 0).applyMatrix4(m);
    ctx.add(V('dome', 4, R(), () => new THREE.SphereGeometry(1, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.04, 2.2), T.snow, M(p.x, -0.05, p.z, { sx: r * s, sy: h * s, sz: r * s }), { ground: true });
  }
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(squish(roundBox(9, 5, 5, 0.2), 0.02, 3), '#f1ece2', M(4, 2.5, -20));
  put(squish(prism(9.4, 5.6, 3, 0.1), 0.02, 4), '#4d4b57', M(4, 5, -20));
  put(squish(prism(9.6, 5.9, 1.8, 0.12), 0.03, 5), T.snow, M(4, 5.9, -20));
  put(squish(roundBox(3.6, 9, 3.6, 0.2), 0.02, 6), '#f1ece2', M(-2.5, 4.5, -20));
  put(G('gChurchRoof', () => new THREE.ConeGeometry(2.8, 3.4, 4).rotateY(Math.PI / 4)), '#4d4b57', M(-2.5, 10.7, -20));
  put(G('gChurchWin', () => roundBox(0.8, 1.6, 0.12, 0.3)), LIT(), M(4, 2.8, -17.45));
  put(G('gChurchWin', () => roundBox(0.8, 1.6, 0.12, 0.3)), LIT(), M(7, 2.8, -17.45));
}

// --- the river ------------------------------------------------------------------------------
/**
 * Fyrisån: dark water between stone quays (with snow along the top), following `pts`
 * ([x, z] in order). Returns a sampler { at(x) -> z } for the river's centre.
 */
export function river(ctx, pts, { w = 10, water = '#24466f' } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const P = curve.getSpacedPoints(Math.round(curve.getLength() / 2));
  const mat = clay(water, { role: 'water' }).clone();
  mat.emissive = new THREE.Color('#0d1c3a');
  const sea = new THREE.Mesh(ribbon(P, -w / 2 - 0.2, w / 2 + 0.2, -0.25, 6, false), mat);
  sea.receiveShadow = true;
  sea.userData.lab = 'ground';
  ctx.scene.add(sea);
  // the quays: a stone wall each side (inner face, top, outer face) and a snowy top
  for (const sd of [-1, 1]) {
    const a = sd * (w / 2);
    const b = sd * (w / 2 + 1.1);
    ctx.add(wallGeo(P, a, b, -0.4, 0.55), '#a8a39b', null);
    ctx.add(ribbon(P, Math.min(a, b) + 0.1, Math.max(a, b) - 0.1, 0.6, 4, false), ctx.T.snow, null);
  }
  // pale reflections of the town's lights on the water
  const R = ctx.R;
  for (let i = 4; i < P.length - 4; i += 3) {
    if (R() < 0.55) continue;
    const t = P[i + 1].clone().sub(P[i - 1]).normalize();
    const n = new THREE.Vector3(-t.z, 0, t.x);
    const off = (R() - 0.5) * w * 0.7;
    ctx.add(G('reflect', () => new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2)), glow(R() < 0.8 ? '#e9b45c' : '#ffe9b0', 0.55), M(P[i].x + n.x * off, -0.2, P[i].z + n.z * off, { ry: Math.atan2(-t.z, t.x), sx: 1.4 + R() * 1.6, sz: 0.12 + R() * 0.08 }));
  }
  return { curve, points: P, w };
}

/** A wall along a path: inner face at offset a, outer face at b, from y0 to y1. */
function wallGeo(P, a, b, y0, y1) {
  const pos = [];
  const idx = [];
  const n = P.length;
  const ring = [];
  for (let i = 0; i < n; i++) {
    const p = P[i];
    const t = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    const nx = -t.z;
    const nz = t.x;
    ring.push([
      [p.x + nx * a, y0, p.z + nz * a],
      [p.x + nx * a, y1, p.z + nz * a],
      [p.x + nx * b, y1, p.z + nz * b],
      [p.x + nx * b, y0, p.z + nz * b],
    ]);
  }
  // separate quads so each face keeps its own normal; (A, B, C) faces outwards when the wall
  // lies on the left of the path (b > a), so flip the winding on the right
  const flip = b < a;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < 3; k++) {
      const base = pos.length / 3;
      pos.push(...ring[i][k], ...ring[i][k + 1], ...ring[i + 1][k + 1], ...ring[i + 1][k]);
      if (flip) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

/** An arched stone bridge across the river at (x, z), running along `ry` (local x crosses). */
export function bridge(ctx, x, z, ry, { span = 14, width = 4.4 } = {}) {
  const { T } = ctx;
  const m = M(x, 0, z, { ry });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  const H = 2.2;
  const r = span * 0.32;
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, -0.5);
  shape.lineTo(-r, -0.5);
  shape.absarc(0, -0.5, r, Math.PI, 0, true);
  shape.lineTo(span / 2, -0.5);
  shape.lineTo(span / 2, H * 0.55);
  shape.quadraticCurveTo(0, H * 1.25, -span / 2, H * 0.55);
  shape.closePath();
  const arch = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 18 });
  arch.translate(0, 0, -width / 2);
  put(squish(arch, 0.02, x, 1), '#b9b2a6', M(0, 0, 0));
  // parapets and their snow, following the hump of the deck
  for (const sd of [-1, 1])
    for (let k = 0; k < 6; k++) {
      const t0 = k / 6 - 0.5 + 1 / 12;
      const px = t0 * span;
      const py = H * 0.55 + (H * 0.7 - H * 0.55) * (1 - (2 * t0) ** 2) * 1.6;
      const slope = -2 * t0 * (H * 0.24) * 1.6 * (2 / span);
      put(G('parapet', () => roundBox(1, 0.6, 0.35, 0.1)), '#cfc8bb', M(px, py + 0.4, sd * (width / 2 - 0.1), { rz: Math.atan(slope * 2), sx: span / 6 + 0.06 }));
      put(G('parapetSnow', () => roundBox(1, 0.14, 0.45, 0.06)), T.snow, M(px, py + 0.75, sd * (width / 2 - 0.1), { rz: Math.atan(slope * 2), sx: span / 6 + 0.06 }));
    }
  return { ends: [new THREE.Vector3(-span / 2 - 1, 0, 0).applyMatrix4(m), new THREE.Vector3(span / 2 + 1, 0, 0).applyMatrix4(m)] };
}

// --- the square -----------------------------------------------------------------------------
/** The big Christmas tree: snowy tiers, strings of coloured lights and a gold star. */
export function christmasTree(ctx, x, z, { s = 1 } = {}) {
  const { T, R } = ctx;
  const tiers = 5;
  let top = 0;
  for (let i = 0; i < tiers; i++) {
    const r = (3.6 - i * 0.62) * s;
    const h = (3.2 - i * 0.3) * s;
    const y = (1 + i * 1.95) * s;
    ctx.add(V('pine', 4, R(), () => new THREE.ConeGeometry(1, 1, 14, 3), 0.05, 2.2), '#2f6e4a', M(x, y + h / 2, z, { ry: i, sx: r, sy: h, sz: r }));
    ctx.add(V('pinecap', 3, R(), () => new THREE.ConeGeometry(1, 1, 14, 2, true), 0.04, 2.4), T.snow, M(x, y + h * 0.72 + 0.03, z, { ry: i * 2, sx: r * 0.55, sy: h * 0.5, sz: r * 0.55 }));
    top = y + h;
  }
  ctx.add(G('trunkS', () => new THREE.CylinderGeometry(0.2, 0.28, 1, 8)), T.trunk, M(x, 0.6 * s, z, { sx: 2.2 * s, sy: 1.2 * s, sz: 2.2 * s }));
  // lights spiralling up the tree
  const bulbs = ['#ff5a5a', '#ffd04a', '#5ab8ff', '#7bff8a', '#fff3c4', '#ff8ad8'];
  const N = 110;
  for (let k = 0; k < N; k++) {
    const t = k / N;
    const y = (1.3 + t * (top / s - 2)) * s;
    const r = (3.6 * (1 - t * 0.92) + 0.2) * s * 0.95;
    const a = t * Math.PI * 2 * 5.5;
    ctx.add(G('bulb', () => new THREE.SphereGeometry(0.14, 8, 6)), glow(bulbs[k % bulbs.length], 1.8), M(x + Math.cos(a) * r, y, z + Math.sin(a) * r, { s }));
  }
  // the star on top (faces +z, and a second one turned so it reads from the side too)
  const star = G('treeStar', () => {
    const sh = new THREE.Shape();
    for (let k = 0; k < 10; k++) {
      const a = Math.PI / 2 + (k / 10) * Math.PI * 2;
      const rr = k % 2 ? 0.45 : 1.1;
      if (k) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    g.translate(0, 0, -0.125);
    return g;
  });
  ctx.add(star, glow('#ffd65a', 1.5), M(x, top + 0.9 * s, z, { s }));
  ctx.add(star, glow('#ffd65a', 1.5), M(x, top + 0.9 * s, z, { s, ry: Math.PI / 2 }));
  return top;
}

/** A Christmas-market stall: a little wooden hut with a striped awning and a lit counter. */
export function marketStall(ctx, x, z, ry, { color = null } = {}) {
  const { T, R } = ctx;
  const c = color || pick(R, ['#c9473d', '#2f6e4a', '#2b4a8f']);
  const m = M(x, 0, z, { ry });
  const put = (geo, col, lm) => ctx.add(geo, col, m.clone().multiply(lm));
  put(G('stallBox', () => squish(roundBox(3, 2.3, 2.2, 0.12), 0.02, 2)), '#a5764d', M(0, 1.15, -0.2));
  put(G('stallCounter', () => roundBox(3.1, 0.25, 0.7, 0.08)), '#8a5f3c', M(0, 1.05, 1.05));
  put(G('stallGlow', () => roundBox(2.7, 0.9, 0.1, 0.05)), LIT(), M(0, 1.75, 0.92));
  put(G('stallRoof', () => squish(prism(3.6, 3.2, 1.3, 0.08), 0.02, 3)), c, M(0, 2.3, 0));
  put(G('stallSnow', () => squish(prism(3.7, 3.3, 0.75, 0.1), 0.03, 4)), T.snow, M(0, 2.85, 0));
  // fairy lights along the eave
  for (let k = 0; k < 9; k++) put(G('fairy', () => new THREE.SphereGeometry(0.07, 6, 5)), glow(k % 2 ? '#ffe9a8' : '#ff8a6a', 2), M(-1.6 + k * 0.4, 2.35, 1.62));
  // a few wares on the counter
  for (let k = 0; k < 4; k++) put(G('ware', () => new THREE.SphereGeometry(0.16, 8, 6)), pick(R, ['#d6533f', '#f0c34a', '#e7e0d4', '#8a63b8']), M(-1 + k * 0.65, 1.3, 1.1));
}

/** A skating rink with skaters gliding round (the skaters are their own meshes). */
export function skatingRink(ctx, x, z, { rx = 10, rz = 6, n = 8 } = {}) {
  const { T, R } = ctx;
  const ice = clay('#cfe6f7', { role: 'water' });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), ice);
  disc.scale.set(rx, 1, rz);
  disc.position.set(x, 0.08, z);
  disc.receiveShadow = true;
  disc.userData.lab = 'ground';
  ctx.scene.add(disc);
  // the boards around it
  const pts = [];
  for (let k = 0; k <= 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    pts.push(new THREE.Vector3(x + Math.cos(a) * (rx + 0.3), 0.32, z + Math.sin(a) * (rz + 0.3)));
  }
  ctx.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 128, 0.32, 8, true), '#f4ede1', null);
  const lamps = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2;
    lamps.push([x + Math.cos(a) * (rx + 1.4), z + Math.sin(a) * (rz + 1.4)]);
  }
  // skaters: merged peg people, gliding on ellipses
  const skaters = [];
  for (let i = 0; i < n; i++) {
    const coat = pick(R, T.crowd);
    const hat = pick(R, T.crowd);
    const mesh = merged(
      [
        [new THREE.CapsuleGeometry(0.24, 0.5, 4, 12), M(0, 0.62, 0)],
        [new THREE.CapsuleGeometry(0.07, 0.45, 3, 6), M(0, 0.85, 0, { rz: Math.PI / 2 })],
        [roundBox(0.12, 0.1, 0.5, 0.03), M(-0.1, 0.06, 0)],
        [roundBox(0.12, 0.1, 0.5, 0.03), M(0.1, 0.06, 0)],
      ],
      clay(coat),
    );
    const head = new THREE.Mesh(G('skHead', () => new THREE.SphereGeometry(0.205, 12, 9)), clay(pick(R, SKIN)));
    head.position.y = 1.22;
    const cap = new THREE.Mesh(G('skHat', () => new THREE.SphereGeometry(0.215, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), clay(hat));
    cap.position.y = 1.26;
    cap.scale.y = 1.15;
    mesh.add(head, cap);
    ctx.scene.add(mesh);
    skaters.push({ mesh, a: R() * Math.PI * 2, k: 0.45 + R() * 0.4, v: (0.18 + R() * 0.12) * (R() < 0.8 ? 1 : -1) });
  }
  ctx.updaters.push((dt, t) => {
    for (const s of skaters) {
      s.a += s.v * dt;
      const px = x + Math.cos(s.a) * rx * s.k;
      const pz = z + Math.sin(s.a) * rz * s.k;
      s.mesh.position.set(px, 0.1, pz);
      // face along the direction of travel, leaning into the curve, with a little stride
      const tx = -Math.sin(s.a) * rx * Math.sign(s.v);
      const tz = Math.cos(s.a) * rz * Math.sign(s.v);
      s.mesh.rotation.set(0, Math.atan2(tx, tz), -0.18 * Math.sign(s.v) + Math.sin(t * 3 + s.a * 4) * 0.06, 'YXZ');
    }
  });
  return { lamps };
}

// --- lights ----------------------------------------------------------------------------------
/** A street lamp; its pool of light goes into `pools` (drawn later by lightPools). */
export function lamp(ctx, x, z, pools, { h = 3.6 } = {}) {
  const { T } = ctx;
  ctx.add(G('lampPost', () => new THREE.CylinderGeometry(0.08, 0.12, 1, 8)), '#2c2a33', M(x, h / 2, z, { sy: h }));
  ctx.add(G('lampFoot', () => new THREE.CylinderGeometry(0.2, 0.26, 0.4, 8)), '#2c2a33', M(x, 0.2, z));
  ctx.add(G('lampHead', () => roundBox(0.42, 0.55, 0.42, 0.1)), glow('#ffd889', 1.7), M(x, h + 0.25, z));
  ctx.add(G('lampCap', () => new THREE.ConeGeometry(0.42, 0.4, 4).rotateY(Math.PI / 4)), '#2c2a33', M(x, h + 0.72, z));
  ctx.add(G('lampSnow', () => new THREE.ConeGeometry(0.3, 0.2, 4).rotateY(Math.PI / 4)), T.snow, M(x, h + 0.88, z));
  pools?.push([x, z, 4.6]);
}

let poolTex = null;
/** Warm pools of light under the lamps: one mesh, added on top of the snow. */
export function lightPools(scene, pools, { color = '#ffb85c', opacity = 0.34 } = {}) {
  if (!pools.length) return null;
  poolTex ||= canvasTexture(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
  const parts = pools.map(([x, z, r]) => {
    const g = new THREE.PlaneGeometry(2 * r, 2 * r).rotateX(-Math.PI / 2);
    g.translate(x, 0.07, z);
    return g;
  });
  const geo = mergeAll(parts);
  const mat = new THREE.MeshBasicMaterial({ color, map: poolTex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.userData.lab = 'ground';
  scene.add(mesh);
  return mesh;
}

function mergeAll(list) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (const g of list) {
    const base = pos.length / 3;
    pos.push(...g.attributes.position.array);
    uv.push(...g.attributes.uv.array);
    for (const i of g.index.array) idx.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** A bare winter birch: white trunk with dark marks and a few thin branches, dusted with snow. */
export function bareBirch(ctx, x, z, { s = 1 } = {}) {
  const { T, R } = ctx;
  const h = (3.2 + R() * 1.4) * s;
  ctx.add(G('birchTrunk', () => new THREE.CylinderGeometry(0.1, 0.2, 1, 7)), '#ece6dc', M(x, h / 2, z, { sy: h, sx: s, sz: s, rz: (R() - 0.5) * 0.08 }));
  for (let k = 0; k < 3; k++) ctx.add(G('birchmark', () => new THREE.BoxGeometry(0.24, 0.06, 0.2)), '#3b3535', M(x + 0.1 * s, (0.6 + k * 0.7) * s, z, { ry: R() * 6, s }));
  const n = 5 + Math.floor(R() * 3);
  for (let k = 0; k < n; k++) {
    const a = R() * Math.PI * 2;
    const y = h * (0.45 + R() * 0.45);
    const len = (1 + R() * 0.9) * s;
    const tilt = 0.6 + R() * 0.5;
    ctx.add(G('twig', () => new THREE.CylinderGeometry(0.03, 0.06, 1, 5).translate(0, 0.5, 0)), '#6b5446', M(x, y, z, { ry: a, rz: tilt, sy: len }));
    ctx.add(G('twigSnow', () => new THREE.SphereGeometry(0.1, 6, 4)), T.snow, M(x + Math.cos(-a) * Math.sin(tilt) * len * 0.7, y + Math.cos(tilt) * len * 0.7 + 0.06, z + Math.sin(-a) * Math.sin(tilt) * len * 0.7, { sx: 1.6, sy: 0.6, sz: 1.6 }));
  }
}

// --- the countdown clock and the party sign -----------------------------------------------------
/**
 * A square clock tower with four lit faces. Returns { set(minutesToMidnight, dt) }, which
 * moves the hands towards that time (fast, like a time-lapse).
 */
export function countdownClock(ctx, x, z, ry, { s = 1 } = {}) {
  const { T } = ctx;
  const m = M(x, 0, z, { ry, s });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  put(G('ctBase', () => squish(roundBox(3, 1.2, 3, 0.15), 0.02, 1)), '#9f978c', M(0, 0.6, 0));
  put(G('ctShaft', () => squish(roundBox(2.2, 7.2, 2.2, 0.2), 0.015, 2)), '#efe2c4', M(0, 4.8, 0));
  put(G('ctHead', () => squish(roundBox(2.8, 2.8, 2.8, 0.25), 0.015, 3)), '#efe2c4', M(0, 9.6, 0));
  put(G('ctBand', () => roundBox(3, 0.3, 3, 0.1)), T.gold, M(0, 8.2, 0));
  put(G('ctBand', () => roundBox(3, 0.3, 3, 0.1)), T.gold, M(0, 11, 0));
  put(G('ctRoof', () => new THREE.ConeGeometry(2.3, 3, 4).rotateY(Math.PI / 4)), '#5f8f7f', M(0, 12.6, 0));
  put(G('ctRoofSnow', () => new THREE.ConeGeometry(1.6, 1.4, 4).rotateY(Math.PI / 4)), T.snow, M(0, 13.5, 0));
  put(G('ctBall', () => new THREE.SphereGeometry(0.32, 10, 8)), T.gold, M(0, 14.4, 0));
  for (let k = 0; k < 3; k++) put(G('ctWin', () => roundBox(0.5, 1.1, 0.12, 0.2)), LIT(), M(0, 2.6 + k * 2, 1.12));
  const hands = [];
  const handMat = clay('#2b2530');
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const fx = Math.sin(a) * 1.42;
    const fz = Math.cos(a) * 1.42;
    put(G('ctFace', () => new THREE.CircleGeometry(1.1, 28)), glow('#fff4d6', 1, clockFaceTexture()), M(fx, 9.6, fz, { ry: a }));
    put(G('ctRim', () => new THREE.TorusGeometry(1.15, 0.1, 6, 28)), T.gold, M(fx, 9.6, fz, { ry: a }));
    const g = new THREE.Group();
    g.position.set(fx * 1.03, 9.6, fz * 1.03);
    g.rotation.y = a;
    g.applyMatrix4(m);
    const hour = new THREE.Mesh(G('ctHour', () => roundBox(0.16, 0.62, 0.06, 0.03).translate(0, 0.25, 0)), handMat);
    const minute = new THREE.Mesh(G('ctMin', () => roundBox(0.1, 0.92, 0.06, 0.03).translate(0, 0.4, 0)), handMat);
    minute.position.z = 0.04;
    g.add(hour, minute);
    ctx.scene.add(g);
    hands.push({ hour, minute });
  }
  let shown = 75; // minutes before midnight
  return {
    set(target, dt) {
      if (Math.abs(target - shown) > 0.01) shown += Math.sign(target - shown) * Math.min(Math.abs(target - shown), dt * 9);
      const mins = 24 * 60 - shown;
      const h = (mins / 60) % 12;
      const mm = mins % 60;
      for (const { hour, minute } of hands) {
        hour.rotation.z = -(h / 12) * Math.PI * 2;
        minute.rotation.z = -(mm / 60) * Math.PI * 2;
      }
      return shown;
    },
  };
}

/** A lit sign on two posts (text on both sides), front facing local +z. */
export function partySign(ctx, x, z, ry, text, { w = 9, h = 1.8, y = 2.4, T = ctx.T } = {}) {
  const m = M(x, 0, z, { ry });
  const put = (geo, color, lm) => ctx.add(geo, color, m.clone().multiply(lm));
  for (const sd of [-1, 1]) put(G('signPost', () => new THREE.CylinderGeometry(0.12, 0.15, 1, 8)), '#2c2a33', M(sd * (w / 2 - 0.4), (y + h / 2) / 2, 0, { sy: y + h / 2 }));
  put(squish(roundBox(w + 0.3, h + 0.3, 0.35, 0.12), 0.01, 3), '#2b3f8f', M(0, y, 0));
  const tex = bannerTexture(text, { bg: '#24408e', fg: '#ffe7a3', accent: T.gold });
  for (const sd of [1, -1]) put(new THREE.PlaneGeometry(w, h), glow('#ffffff', 0.9, tex), M(0, y, sd * 0.19, { ry: sd > 0 ? 0 : Math.PI }));
  for (let k = 0; k < 14; k++) put(G('fairy', () => new THREE.SphereGeometry(0.07, 6, 5)), glow(k % 2 ? '#ffe9a8' : '#ff8a6a', 2), M(-w / 2 + (k / 13) * w, y + h / 2 + 0.3, 0));
}

/** Little stripes for a party hat. */
export function partyHatMaterial() {
  return clay('#ffffff', { map: stripes(['#f0c34a', '#2b4a8f'], 3) });
}
