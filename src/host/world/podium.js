import * as THREE from 'three';
import { palette } from '../../shared/palette.js';
import { disposeScene } from '../engine.js';
import { createCar } from './car.js';
import { unclay } from './clay/kit.js';
import { makeConfetti } from './model/effects.js';
import { Pops } from './model/pops.js';
import { BRASS, CARD, KIND, makeSet, runStage } from './model/stage.js';
import { numeral } from './nye/kit.js';

const SLOT_X = [0, -3.2, 3.2, -6.4, 6.4, 9.6];
const HEIGHTS = [1.8, 1.25, 0.8, 0.35, 0.35, 0.35];
const PAPER = [palette.brand[600], palette.brand[400], palette.gold[400], palette.gold[300], palette.ivory, '#2f6f86'];
const METALS = ['#e9b03a', '#c3cbd1', '#c97b42'];
const SQUARE = -0.5; // the square the stage stands on

/**
 * The prize-giving: the finishers on painted blocks on a wooden stage in the town square, all of
 * it on the model maker's table. Pass `anna` (the race director) to have her present the
 * champion beside the steps.
 */
export function createPodium(engine, rows, { anna = null } = {}) {
  const { scene, camera, stage } = makeSet({
    box: [-34, 34, -30, 14],
    sun: { size: 17, elev: 46, azim: 224, target: [0, 1, -1] },
    pool: [0, 1, 21, 15],
    lens: { near: [0.4, 1.1], far: [0.4, 0.95] },
    floor: () => SQUARE,
  });
  const slots = rows.map((_, i) => SLOT_X[i] ?? i * 3.2);
  const [left, right] = [Math.min(...slots), Math.max(...slots)];
  // Anna stands beside the steps on whichever side has more room
  const annaX = right <= -left ? right + 2.6 : left - 2.6;
  const deck = [Math.min(left, annaX) - 2, Math.max(right, annaX) + 2];
  buildSquare(stage, deck);
  const cars = rows.map((r, i) => {
    const h = HEIGHTS[Math.min(r.place, HEIGHTS.length - 1)];
    buildBlock(stage, slots[i], h, r.place);
    const mesh = createCar(r.player, { label: true, labelScale: 1.1 });
    mesh.position.set(slots[i], h, 0);
    mesh.rotation.y = 0.55 * (slots[i] === 0 ? 1 : -Math.sign(slots[i]));
    scene.add(mesh);
    if (r.place === 0) mesh.userData.cheer(1e6);
    else if (r.place > 2) mesh.userData.sad(3);
    return mesh;
  });
  stage.finish();
  stage.focus.set(0, 1.9, 0.4);
  scene.userData.cheering = true;
  stage.hang([[-9.4, 9.2, -9, 0.9], [-5.6, 10.6, -11, 0.7, 'white'], [5.4, 10.4, -10, 0.8], [11.4, 8.2, -12, 0.85, 'moon'], [13.6, 10.8, -12, 0.8]], { top: 30 });

  // Anna, turned to the cameras. Her materials are the board's again afterwards.
  const own = [];
  if (anna) {
    anna.traverse((o) => o.isMesh && own.push([o, o.material]));
    unclay(anna);
    anna.position.set(annaX, 0, -0.3);
    anna.rotation.set(0, Math.atan2(-annaX * 0.6, 12), 0);
    anna.scale.setScalar(0.85);
    anna.visible = true;
    anna.userData.look(new THREE.Vector3(0, HEIGHTS[0] + 1, 0));
    anna.userData.pose('present', 5);
    scene.add(anna);
  }

  // ticker-tape from above, and two cannons that take turns
  const COUNT = 420;
  const tape = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.14, 0.28), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.04 }), COUNT);
  tape.frustumCulled = false;
  const color = new THREE.Color();
  const bits = Array.from({ length: COUNT }, (_, i) => {
    tape.setColorAt(i, color.set(PAPER[i % PAPER.length]));
    return {
      p: new THREE.Vector3((Math.random() - 0.5) * 24, Math.random() * 14, (Math.random() - 0.5) * 10),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
      s: 0.5 + Math.random(),
      w: (Math.random() - 0.5) * 6,
    };
  });
  scene.add(tape);
  const confetti = makeConfetti(scene, 300);
  let shot = 0.35;
  let shots = 0;
  // fireworks on sticks behind the houses
  const fireworks = new Pops(scene, {
    sites: [],
    size: [2.3, 3.3],
    spot: () => ({ x: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 15), y0: 1, y: 9.5 + Math.random() * 3.6, z: -23 - Math.random() * 3 }),
  });
  fireworks.setMode('party');

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const dist = 11.5 + Math.max(0, rows.length - 3) * 1.6;
  camera.position.set(0, 4.6, dist);
  camera.lookAt(0, 2.4, 0);
  // closeUp(): the camera frames the top three and the picture slides aside for a panel.
  let close = 0;
  let closeTo = 0;
  let shiftTo = 0;
  let closeDist = dist;

  const offStage = runStage(scene, engine);
  const off = engine.onUpdate((dt, t) => {
    for (const c of cars) c.userData.tick(dt, t);
    anna?.userData.tick(dt, t);
    bits.forEach((c, i) => {
      c.p.y -= dt * 1.6 * c.s;
      c.p.x += Math.sin(t * 2 + i) * dt * 0.6;
      c.r.x += dt * c.w;
      c.r.y += dt * c.w * 0.7;
      if (c.p.y < SQUARE) c.p.y = 14;
      tape.setMatrixAt(i, m.compose(c.p, q.setFromEuler(c.r), one));
    });
    tape.instanceMatrix.needsUpdate = true;
    shot -= dt;
    if (shot <= 0) {
      const side = shots++ % 2 ? 1 : -1;
      confetti.burst(new THREE.Vector3(side * 4.9, 0.7, 2.9), PAPER, shots < 3 ? 80 : 46, 9);
      shot = shots < 3 ? 0.5 : 3.4 + Math.random() * 2;
    }
    confetti.update(dt);
    fireworks.update(dt);
    close += (closeTo - close) * Math.min(1, dt * 1.8);
    const k = close * close * (3 - 2 * close);
    camera.position.set(Math.sin(t * 0.3) * THREE.MathUtils.lerp(1.8, 0.5, k), 4.6, THREE.MathUtils.lerp(dist, closeDist, k));
    camera.lookAt(0, 2.4, 0);
    if (closeTo) engine.setShift(shiftTo * k);
    // (from the fourth on they end up at the edge, where a name would be cut off: the card has them all)
    cars.slice(3).forEach((c) => (c.userData.label.material.opacity = 1 - k));
  });

  return {
    scene,
    camera,
    /**
     * Frame the top three in the part of the screen a panel leaves free: `shift` is how far
     * off centre (a share of the screen width), `aspect` the free part's width over its height.
     */
    closeUp(shift = 0, aspect = camera.aspect) {
      closeTo = 1;
      shiftTo = shift;
      // The top three and their cars are about 12.5 m wide; the camera sees 0.83 m of height
      // per metre away (a 45° field of view). In a narrow free part it backs off to fit them.
      closeDist = Math.max(9.4, 12.5 / (0.83 * aspect));
    },
    dispose() {
      off();
      offStage();
      engine.setShift(0);
      for (const [o, material] of own) o.material = material;
      if (anna?.parent === scene) scene.remove(anna);
      if (anna) delete anna.userData.onStage;
      disposeScene(scene, { materials: false });
    },
  };
}

/** A block to stand on: painted wood with a gold number, in a wreath for the first three. */
function buildBlock(S, x, h, place) {
  const { kit: K, pen: p, C } = S;
  const W = 2.9;
  const color = [C.brand, '#2e4a66', '#3d6a52'][place] ?? '#6b4a35';
  const metal = METALS[place] ?? BRASS;
  p.at(x, 0, 0, 0, () => {
    K.block(W, h - 0.1, W, color, { bevel: 0.07, kind: KIND.wood, gloss: 0.35 });
    K.block(W + 0.14, 0.12, W + 0.14, metal, { y: h - 0.12, bevel: 0.04, kind: KIND.metal, gloss: 0.7 });
    K.block(W - 0.16, 0.02, W - 0.16, CARD, { y: h - 0.01, bevel: 0 });
    K.block(W + 0.1, 0.1, W + 0.1, metal, { bevel: 0.03, kind: KIND.metal, gloss: 0.7 });
    K.slab(W + 0.5, W + 0.5, 0.95);
    const s = Math.min(0.24, (h - 0.24) * 0.2);
    const mid = place ? h / 2 - 0.02 : h * 0.6; // (clear of the cups in front of the winner)
    p.at(0, mid - 2.3 * s, W / 2 + 0.01, { rx: Math.PI / 2, s }, () => {
      p.ink(place < 3 ? metal : CARD, { kind: KIND.metal, gloss: 0.8 });
      for (const { pts, closed } of [...String(place + 1)].flatMap((c) => numeral(c))) {
        p.sweep(pts, [[-0.42, 0], [-0.42, 0.32], [0.42, 0.32], [0.42, 0]], { closed, shade: [0.75, 1, 1, 0.75] });
        if (!closed) for (const e of [pts[0], pts.at(-1)]) p.at(e.x, 0, e.z, 0, () => p.lathe([[0.42, 0], [0.42, 0.32], [0, 0.32]], 14));
      }
    });
    if (place > 2 || h < 0.7) return;
    // two sprigs of laurel round the number
    const R = Math.min(0.64, h * 0.41);
    for (const side of [-1, 1]) for (let k = 0; k < 9; k++) {
      const a = -1.35 + k * 0.29;
      const [lx, ly] = [side * Math.cos(a) * R, mid + Math.sin(a) * R];
      for (const tip of [-1, 1]) p.at(lx, ly, W / 2 + 0.05, { rz: Math.atan2(Math.cos(a), -side * Math.sin(a)) + tip * 0.55, sx: 2.1, sy: 1, sz: 0.5 }, () => p.ink(k % 2 ? '#d8a53a' : metal, { kind: KIND.metal, gloss: 0.7 }).ball(0.075, 7));
    }
  });
}

/** The stage, the arch behind it and the town square at night. */
function buildSquare(S, [x0, x1]) {
  const { kit: K, pen: p, C } = S;
  const [w, cx] = [x1 - x0, (x0 + x1) / 2];
  const [z0, z1] = [-4.4, 3.9];
  p.ink(C.snow, { kind: KIND.snow }).quad([-40, SQUARE, 16], [40, SQUARE, 16], [40, SQUARE, -34], [-40, SQUARE, -34]);
  p.ink('#9a8a7c', { kind: KIND.stone }).at(0, SQUARE + 0.01, 0, 0, (g) => g.disc(17, 60, { sz: 0.62 }));
  // the stage: planks on a painted skirt, bulbs along the edge, a red carpet down the steps
  K.block(w, 0.46, z1 - z0, C.brand, { x: cx, y: SQUARE, z: (z0 + z1) / 2, bevel: 0.03, gloss: 0.3 });
  const planks = Math.round(w / 0.86);
  for (let k = 0; k < planks; k++) K.block(w / planks - 0.03, 0.1, z1 - z0 + 0.3, ['#c89058', '#bd8450', '#d29c64'][(k * 7) % 3], { x: x0 + ((k + 0.5) * w) / planks, y: -0.1, z: (z0 + z1) / 2 + 0.05, bevel: 0.02, kind: KIND.wood, gloss: 0.35 });
  p.at(cx, 0, z1 + 0.21, 0, () => K.scallops(w, 0, -0.06, [CARD, C.gold]));
  for (let x = x0 + 0.3; x < x1; x += 0.62) if (Math.abs(x) > 1.9) {
    K.bulb(x, 0.09, z1 + 0.04, 0.085);
  }
  for (let x = x0 + 1; x < x1; x += 3) K.shine(x, 0.4, z1 + 0.4, { r: 4.5, power: 0.45 });
  for (let k = 0; k < 2; k++) K.block(3.6, 0.25 - k * 0.12, 0.6, C.woodLight, { y: SQUARE, z: z1 + 0.5 + k * 0.56, bevel: 0.03, kind: KIND.wood });
  const carpet = [[1.5, 0.012], [z1 + 0.22, 0.012], [z1 + 0.24, -0.23], [z1 + 0.82, -0.23], [z1 + 0.84, -0.36], [z1 + 1.38, -0.36], [z1 + 1.4, SQUARE + 0.02], [z1 + 6, SQUARE + 0.02]];
  for (const [half, lift, color] of [[1.36, 0, C.gold], [1.24, 0.006, '#a3142c']]) p.ink(color, { kind: KIND.snow }).sheet([-half, half], carpet.map((_, i) => i).reverse(), (x, i) => [x, carpet[i][1] + lift, carpet[i][0] + lift]);
  // the table with the cups
  p.at(0, 0, 3.2, 0, () => {
    K.block(3.2, 0.28, 0.84, '#5c0f1c', { bevel: 0.04, kind: KIND.snow });
    K.block(3.32, 0.06, 0.96, C.gold, { y: 0.26, bevel: 0.02, gloss: 0.4 });
    K.scallops(3.3, 0.49, 0.28, [C.gold, CARD]);
    K.slab(3.5, 1.2, 0.95);
    for (const [x, color, s] of [[0, METALS[0], 0.52], [-1.02, METALS[1], 0.42], [1.02, METALS[2], 0.38]]) p.at(x, 0.32, 0, { s }, () => cup(K, p, color));
  });
  // the arch, and curtains of paper garlands on either side of it
  K.gateway('MÄSTARE', { z: -3.5, w: 13.4, y: 4.95, h: 1.3 });
  for (const s of [-1, 1]) {
    K.bunting([s * 6.7, 6.1, -3.5], [s * 14, 4.4, -5.4], { sag: 0.9, size: 0.6 });
    p.at(s * 14, SQUARE, -5.4, 0, () => K.pole(0, 0, 5.1, { r: 0.13, bead: C.gold }));
    p.at(s * 9.6, SQUARE, -5.6, s > 0 ? Math.PI - 0.55 : 0.55, () => K.deskLamp(0, 0, 0, 0, { s: 0.72, color: s > 0 ? '#2f6f86' : C.brand }));
    // cannons for the confetti
    p.at(s * 4.9, 0, 2.7, { ry: s * 0.4 }, () => p.at(0, 0.42, 0, { rx: 0.5 }, () => {
      K.turned([[0, -0.3], [0.2, -0.3], [0.24, 0], [0.2, 0.42], [0.26, 0.46], [0.26, 0.54], [0.17, 0.54], [0.15, 0]], BRASS, { seg: 18, kind: KIND.metal, gloss: 0.8, crease: 0.6 });
    }));
    p.at(s * 4.9, 0, 2.7, { ry: s * 0.4 }, () => {
      K.block(0.62, 0.3, 0.5, C.wood, { bevel: 0.03, kind: KIND.wood });
      for (const q of [-1, 1]) p.at(q * 0.34, 0.2, 0, { rz: Math.PI / 2 }, () => K.turned([[0, -0.05], [0.22, -0.05], [0.22, 0.05], [0, 0.05]], C.brand, { seg: 16, gloss: 0.5 }));
    });
  }
  // the crowd, on three sides
  const crowd = (x, z, n, spread, fx, fz) => K.crowd(x, z, { n, spread, fx, fz, y: SQUARE, wave: 0.5, s: 1.08 });
  for (const s of [-1, 1]) {
    const edge = s < 0 ? x0 : x1;
    crowd(edge + s * 1.9, 2.4, 10, 1.6, -s, 0.1);
    crowd(edge + s * 2.6, -1.6, 11, 1.9, -s, 0.2);
    crowd(edge + s * 5.4, 0.6, 10, 1.9, -s, 0.1);
    for (const x of [2.6, 5.6, 8.6]) crowd(s * x, 7.3, 6, 1.25, -s * 0.2, -1);
  }
  // the square behind
  p.at(-8.4, SQUARE, -10, 0, () => K.bigTree({ x: 0, y: 0, z: 0, r: 2.1, h: 7.4 }));
  K.shine(-8.4, 3, -8.6, { r: 11, power: 1.1 });
  p.at(0, SQUARE, 0, 0, () => {
    K.booth(-14.6, -9.4, 0.5, 0);
    K.booth(14.8, -9.2, -0.5, 2);
    K.tent(9.4, -9.8, -0.2, { w: 4.2, d: 3.2 });
    for (const x of [-18, -4, 4.4, 12, 18.6]) K.lamp(x, -7.4, 3.7, 1);
    K.chapel(16, -19, { ry: -0.35, s: 0.92 });
    K.street([-33, -16.5], [-3, -17.5], { seed: 71, shops: 0.5, detail: 1 });
    K.street([-1, -17.5], [9, -17.5], { seed: 75, shops: 0.5, detail: 1 });
    K.forest([-32, 32, -14, -11], 16, { s: [0.8, 1.3], seed: 3, lod: 1, free: (x) => Math.abs(x + 8.4) > 3.6 && Math.abs(x - 14) > 9 });
    K.forest([-33, 33, -29, -23], 26, { s: [1.2, 2.2], seed: 8, lod: 1 });
    for (const [x, h] of [[-26, 9], [-10, 11], [7, 9], [28, 11]]) K.layers(x, -28, { rx: 12, rz: 5, h, n: Math.round(h * 1.2), seed: h + 2 });
  });
  S.sky({ r: 74, h: 58, y: -6, arc: 3.5 });
}

/** A cup, 1.8 tall. */
function cup(K, p, color) {
  const metal = { gloss: 0.9, kind: KIND.metal };
  K.turned([[0, 0], [0.55, 0], [0.55, 0.22], [0.42, 0.3], [0, 0.3]], '#3a2420', { seg: 24, gloss: 0.5 });
  K.turned([[0.34, 0.3], [0.3, 0.38], [0.12, 0.5], [0.1, 0.72], [0.2, 0.8], [0.12, 0.88], [0.42, 1.0], [0.62, 1.35], [0.7, 1.78], [0.74, 1.8], [0.66, 1.78], [0.55, 1.36], [0, 1.1]], color, { ...metal, seg: 28 });
  p.ink(color, metal);
  for (const s of [-1, 1]) p.tube(Array.from({ length: 9 }, (_, k) => {
    const a = -0.9 + (k / 8) * 2.7;
    return [s * (0.58 + Math.cos(a) * 0.3), 1.42 + Math.sin(a) * 0.26, 0];
  }), 0.05, 6);
}
