import * as THREE from 'three';
import { rankBy, makeConfetti, makeParticles, pairTeams } from './common.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { BRASS, CARD, KIND, makeSet } from '../world/model/stage.js';
import { lettering } from '../world/nye/pictures.js';

// lab:tuning:start
const TUNING = {
  stops: 3,
  gunHold: 0.36,
  stuckHold: 1.0,
  stuckP: 0.25,
  fumble: 0.9,
  lollyMin: 0.6,
  lollyMax: 3.2,
  unsafeHold: 3.5,
  grace: 5,
};
// lab:tuning:end
const RANGES = {
  stops: [2, 4],
  gunHold: [0.2, 0.6],
  stuckHold: [0.6, 1.6],
  stuckP: [0, 0.3],
  fumble: [0.3, 1],
  lollyMin: [0.5, 1.5],
  lollyMax: [1.6, 3.5],
  unsafeHold: [1.5, 4.5],
  grace: [3, 9],
};

const TIME_LIMIT = 90;
const ARRIVE = 1.3;
const LEAVE = 1.4;
const HEAT_POINTS = [5, 3, 2, 1, 0, 0];
// A heat where nobody gets out (everyone stuck or away) still ends
const HEAT_MAX = 24;
const BOX = 6.2;
const WHEELS = [
  { id: 'FL', name: 'Front left' },
  { id: 'FR', name: 'Front right' },
  { id: 'RL', name: 'Rear left' },
  { id: 'RR', name: 'Rear right' },
];
const ACT = { gun: 'WHEEL GUN', off: 'TYRE OFF', on: 'TYRE ON', jack: 'JACK DOWN' };
const ROLES = [
  ['gun', 'jack'],
  ['off', 'on', 'go'],
];
// Where the crew stand round the car, which faces +x: one at each wheel, in the order of WHEELS
const POSTS = [[1.0, 1.5], [1.0, -1.5], [-0.85, 1.55], [-0.85, -1.55]];
const FRONT = -5; // the front of the garages
/** White or ink, whichever can be read on this colour. */
const inkOn = (color) => {
  const { r, g, b } = new THREE.Color(color);
  return 0.21 * r + 0.72 * g + 0.07 * b > 0.42 ? '#3a1a14' : '#ffffff';
};

/** The pit lane: a row of garages built of card and wood, with the town behind them. */
function buildPits(S, crews, { half, wallZ }) {
  const { kit: K, pen: p, C } = S;
  const H = 5; // the height of the terrace
  const D = 4.8; // how deep the garages are
  p.ink(C.snow, { kind: KIND.snow }).quad([-half - 8, -0.01, 30], [half + 8, -0.01, 30], [half + 8, -0.01, -44], [-half - 8, -0.01, -44]);
  K.road(-half - 6, half + 6, FRONT + 0.1, wallZ + 6, { along: 'x', lines: 0, trim: false });
  for (let x = -half; x < half; x += 2.2) K.stripe([x, 2.62], [x + 1.2, 2.62], 0.13, 0.03, CARD);
  K.stripe([-half, FRONT + 0.5], [half, FRONT + 0.5], 0.14, 0.03, CARD);

  const chest = (x, z, ry, color) => p.at(x, 0, z, ry, () => {
    K.block(1.5, 1.02, 0.72, color, { y: 0.14, bevel: 0.04, gloss: 0.5 });
    for (let k = 0; k < 3; k++) {
      K.block(1.32, 0.24, 0.06, CARD, { y: 0.24 + k * 0.3, z: 0.37, bevel: 0.02, gloss: 0.4 });
      for (const s of [-1, 1]) K.orb(s * 0.36, 0.36 + k * 0.3, 0.43, 0.045, BRASS, { kind: KIND.metal, gloss: 0.8, seg: 8 });
    }
    K.block(1.58, 0.07, 0.8, C.woodLight, { y: 1.16, bevel: 0.02, kind: KIND.wood });
    for (const s of [-1, 1]) K.orb(s * 0.6, 0.08, 0.2, 0.08, '#2a2527', { seg: 8 });
    K.slab(1.7, 0.9, 0.9);
  });
  const bay = (x, k, crew) => p.at(x, 0, 0, 0, () => {
    const tint = new THREE.Color(crew?.color || ['#b3402f', '#2f6f86', '#d99a2b', '#3f7d5b'][k & 3]);
    const pale = tint.clone().lerp(new THREE.Color('#fff4dc'), 0.62).toArray();
    const ink = tint.toArray();
    const B = FRONT - D;
    // walls between the garages, the lintel, and the terrace on top
    for (const s of [-1, 1]) {
      K.block(0.34, H, D, '#efe2c8', { x: s * (BOX / 2 - 0.17), z: FRONT - D / 2, bevel: 0, gloss: 0.1 });
      K.block(0.62, 3.5, 0.5, '#f6ecd8', { x: s * (BOX / 2 - 0.31), z: FRONT + 0.02, bevel: 0.03, gloss: 0.2 });
      for (let j = 0; j < 4; j++) K.block(0.66, 0.2, 0.54, j % 2 ? CARD : C.brand, { x: s * (BOX / 2 - 0.31), y: j * 0.2, z: FRONT + 0.02, bevel: 0, gloss: 0.4 });
    }
    K.block(BOX, H, 0.24, pale, { z: B, bevel: 0 });
    K.block(BOX, 1.62, 0.5, '#f6ecd8', { y: 3.4, z: FRONT + 0.02, bevel: 0.03, gloss: 0.2 });
    p.ink(ink, { gloss: 0.4 }).box(BOX, 0.16, 0.56, { y: 3.36, z: FRONT + 0.02 });
    K.block(BOX, 0.2, D + 0.5, C.woodLight, { y: H, z: FRONT - D / 2 + 0.1, bevel: 0.03, kind: KIND.wood });
    K.snowOn(BOX, D - 1.5, 0.14, { y: H + 0.2, z: FRONT - D / 2 - 0.6 });
    // a railing with bulbs, and people behind it
    K.rod([-BOX / 2, H + 0.72, FRONT + 0.2], [BOX / 2, H + 0.72, FRONT + 0.2], 0.05, C.woodDark, { seg: 7, kind: KIND.wood });
    for (let j = 0; j < 6; j++) {
      K.rod([(j - 2.5) * 1.03, H + 0.1, FRONT + 0.2], [(j - 2.5) * 1.03, H + 0.72, FRONT + 0.2], 0.04, C.woodDark, { seg: 6, kind: KIND.wood });
      K.bulb((j - 2.5) * 1.03, H + 0.82, FRONT + 0.2, 0.085);
    }
    K.crowd(0, FRONT - 1.4, { n: 7, spread: 2, fz: 1, y: H + 0.24, wave: 0.45, lod: 1, seed: k });
    if (!crew) {
      // closed for the winter: a shutter with a painted star
      for (let j = 0; j < 9; j++) K.block(BOX - 1.24, 0.35, 0.1, j % 2 ? ink : tint.clone().multiplyScalar(0.86).toArray(), { y: 0.05 + j * 0.37, z: FRONT - 0.1, bevel: 0.03, gloss: 0.35 });
      p.at(0, 1.75, FRONT - 0.02, 0, () => K.star(CARD, { R: 0.86, d: 0.1, gloss: 0.3 }));
      K.banner(['GRAND PRIX', 'RALLYPARTY', 'PIT LANE', 'FULL SEND'][k & 3], { z: FRONT + 0.34, w: BOX - 1.6, h: 0.9, y: 3.82, bg: ink, legs: false });
      return;
    }
    // open: a shutter rolled up under the lintel, a swept floor, a bench and tools
    K.rod([-BOX / 2 + 0.6, 3.24, FRONT - 0.12], [BOX / 2 - 0.6, 3.24, FRONT - 0.12], 0.2, '#c9c2b6', { seg: 14, gloss: 0.4 });
    p.ink('#b9ad9b', { kind: KIND.plain }).quad([-BOX / 2 + 0.3, 0.03, FRONT + 0.2], [BOX / 2 - 0.3, 0.03, FRONT + 0.2], [BOX / 2 - 0.3, 0.03, B], [-BOX / 2 + 0.3, 0.03, B]);
    K.chequers(-BOX / 2 + 0.34, BOX / 2 - 0.34, FRONT - 0.7, FRONT + 0.1, { size: 0.4, y: 0.04 });
    p.ink(ink).quad([-1.5, 0.04, FRONT - 1.2], [1.5, 0.04, FRONT - 1.2], [1.5, 0.04, B + 1.2], [-1.5, 0.04, B + 1.2]);
    K.shine(0, 3, FRONT - 2.4, { r: 6.5, power: 1.5 });
    for (const s of [-1, 1]) K.bulb(s * 1.3, 3.1, FRONT - 1.4, 0.13);
    chest(-1.75, B + 0.7, 0, ink);
    chest(1.9, B + 0.7, 0, C.brand);
    K.tyres(0.1, B + 0.8, { n: 3 });
    K.tyres(-BOX / 2 + 1.12, FRONT + 0.72, { n: 4 });
    K.person({ x: 0.9, y: 0.04, z: FRONT - 1.9, ry: 0.3, s: 1.1, hue: k * 7 + 3, coat: crew.color, wave: true });
    K.person({ x: -0.5, y: 0.04, z: FRONT - 2.5, ry: -0.2, s: 1.1, hue: k * 11 + 5, coat: crew.color });
    // air hoses to the wheel guns
    for (const s of [-1, 1]) p.ink(s > 0 ? '#d99a2b' : '#b3402f').tube([[s * 2.1, 0.05, FRONT + 0.2], [s * 2.35, 0.06, -3.4], [s * 1.7, 0.06, -2.7], [s * 1.55, 0.06, -2.1]], 0.05, 6);
    // the box, marked out in the crew's colour
    const [w, d] = [BOX / 2 - 0.42, 2.24];
    p.ink('#403a3c', { gloss: 0.1 }).quad([-w, 0.026, d], [w, 0.026, d], [w, 0.026, -d], [-w, 0.026, -d]);
    for (const s of [-1, 1]) {
      K.stripe([-w, s * d], [w, s * d], 0.2, 0.034, ink);
      K.stripe([s * w, -d], [s * w, d], 0.2, 0.034, ink);
    }
    K.stripe([1.72, -1], [1.72, 1], 0.2, 0.036, CARD); // stop here
  });
  crews.forEach((c, i) => bay(c.x0, i, c));
  const end = (crews.length * BOX) / 2;
  const more = Math.ceil((half - end) / BOX);
  for (let k = 0; k < more; k++) for (const s of [-1, 1]) bay(s * (end + (k + 0.5) * BOX), k * 2 + (s > 0), null);
  for (const s of [-1, 1]) {
    chest(s * (end + 1.5), FRONT + 1, s * -0.1, s < 0 ? C.brand : '#2f6f86');
    K.tyres(s * (end + 3.3), FRONT + 1.1, { n: 5, colors: ['#312c2e', C.brand] });
    K.tyres(s * (end + 4.6), FRONT + 1.2, { n: 3 });
    K.crowd(s * (end + 8), FRONT + 1.4, { n: 7, spread: 1.4, fx: -s, fz: 0.5, wave: 0.4 });
    K.cone(s * (end + 1.6), 1.8);
    K.cone(s * (end + 2.4), 0.6);
    K.cone(s * (end + 2.9), -0.8);
  }
  // signs and flags on the roof
  for (const [x, text, bg] of [[-end - 1.4, 'PIT LANE', C.brand], [end + 1.4, 'GRAND PRIX', '#2e3f5c']]) K.banner(text, { x, z: FRONT - D + 0.4, w: 7.4, h: 1.4, y: H + 1.3, bg });
  // (flags beside the signs, not in front of them)
  for (let k = 0; k <= crews.length; k++) {
    const x = k === 0 ? -end - 6.6 : k === crews.length ? end + 5.5 : -end + k * BOX;
    K.flag(x, FRONT - 0.3, { y: H + 0.2, h: 2.9, w: 1.3, color: k % 2 ? C.gold : C.brand });
  }
  // the pit wall, and those who sit at it with their screens
  K.pitWall({ x: 0, z: wallZ, ry: 0, len: half * 2 });
  for (let k = 0; k < crews.length; k++) p.at(crews[k].x0 + BOX / 2 - 0.6, 0, wallZ + 0.95, 0, () => {
    if (k === crews.length - 1) return;
    K.block(2.3, 0.1, 0.5, C.woodLight, { y: 0.86, z: -0.62, kind: KIND.wood, bevel: 0.02 });
    for (const s of [-1, 1]) {
      K.block(0.72, 0.46, 0.07, '#2b2730', { x: s * 0.52, y: 1.0, z: -0.66, bevel: 0.02 });
      p.at(s * 0.52, 0.46, 0.05, 0, () => K.person({ x: 0, y: 0, z: 0, ry: Math.PI, s: 1.05, hue: k * 9 + s + 3, coat: crews[k].color }));
      K.turned([[0.3, 0], [0.12, 0.06], [0.1, 0.4], [0.28, 0.46]], C.woodDark, { seg: 12, kind: KIND.wood });
    }
  });
  // the town
  K.street([-half - 4, -17], [half + 4, -17], { seed: 61, detail: 1 });
  K.forest([-half - 4, half + 4, -15.4, -11.4], Math.round(half * 0.8), { s: [0.9, 1.5], lod: 1, seed: 4 });
  K.forest([-half - 4, half + 4, -40, -24], Math.round(half * 1.4), { s: [1.2, 2.2], lod: 1, seed: 9 });
}

/** A peg doll of the pit crew, 1.6 tall, with a wheel gun in its hands. */
const buildMechanic = (stage, color, hue) => stage.solid((p, K) => {
  K.person({ x: 0, y: 0, z: 0, ry: 0, s: 1.16, hue, coat: color, hat: '#f4f1ec', scarf: '#2a2527', still: true });
  K.rod([0.1, 0.62, 0.22], [0.1, 0.62, 0.6], 0.075, '#3a3436', { seg: 10, gloss: 0.6 });
  K.rod([0.1, 0.62, 0.6], [0.1, 0.62, 0.76], 0.045, BRASS, { seg: 8, kind: KIND.metal, gloss: 0.8 });
  K.rod([0.1, 0.62, 0.32], [0.1, 0.36, 0.3], 0.05, '#3a3436', { seg: 8 });
});

/**
 * Pit Stop Panic. Your car pulls into the box: for each wheel, hold the WHEEL GUN, pull the
 * TYRE OFF and put the TYRE ON; then drop the JACK and wait for the
 * lollipop to turn green. Wrong button = fumble. Go early = unsafe release. Three stops: the first cars
 * out score points, and the last stop counts double. With 4 or 6 players you work in pairs on one car: one on the gun and
 * jack, the other on tyres and the lollipop.
 */
class PitStop {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const teams = pairTeams(ctx.players);
    this.teamMode = !!teams;
    const groups = teams || ctx.players.map((p) => [p]);
    const n = groups.length;
    const half = (Math.max(4, n) * BOX) / 2 + 20;
    const { scene, camera, stage } = makeSet({
      sim: ctx.sim,
      box: [-half - 4, half + 4, -32, 12],
      sun: { size: Math.max(17, (n * BOX) / 2 + 7), elev: 50, target: [0, 0, -2] },
      pool: [0, -2, half + 2, 24],
      lens: { near: [0.34, 1.1], far: [0.42, 1] },
    });
    this.scene = scene;
    this.camera = camera;
    this.stage = stage;
    this.time = 0;
    this.stats = { fumbles: 0, unsafe: 0, stuck: 0, reaction: [], stopTimes: [], heatLeaders: [] };
    this.heat = 0;
    this.heatOrder = [];
    this.heatEnd = null;
    this.heatT0 = 0;
    this.crews = groups.map((members, i) => {
      const lead = members[0];
      const name = members.map((m) => m.name).join(' & ');
      const mesh = createCar({ ...lead, name, car: { ...lead.car, type: 'f1' } }, { label: true, labelScale: 1.3 });
      const x0 = (i - (n - 1) / 2) * BOX;
      mesh.position.set(x0, 0, 0);
      mesh.rotation.y = Math.PI / 2; // nose along the pit lane (+x)
      scene.add(mesh);
      const crew = {
        i,
        members,
        name,
        color: lead.color,
        mesh,
        x0,
        stop: 0,
        step: 0,
        seq: [],
        phase: 'lap',
        lapT: ARRIVE,
        lapDir: 'in',
        points: 0,
        lock: 0,
        hold: 0,
        holder: null,
        needRelease: new Set(),
        stuck: false,
        tStop: 0,
        stopTimes: [],
        finish: null,
        done: 0,
        order: ['gun', 'off', 'on', 'jack'],
        buzz: 0,
        bad: false,
        lift: 0,
        unsafe: 0,
        sign: null,
      };
      return crew;
    });
    // 3/4 view: step cues clear of the HUD, boxes filling the frame; pulls back for big grids
    const extra = Math.max(0, n * BOX - 3 * BOX);
    camera.position.set(0, 11.6 + extra * 0.4, 13 + extra * 0.6);
    camera.lookAt(0, 1.4, -3);
    if (!ctx.sim) {
      buildPits(stage, this.crews, { half, wallZ: 4.9 + extra * 0.22 });
      for (const c of this.crews) this.buildCrew(c);
    }
    stage.finish();
    stage.focus.set(0, 0.8, -1);
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 240 });
    for (const c of this.crews) this.placeLap(c, 0);
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  /** What moves in a box: the crew, their loose wheels, the jack, the lollipop and the sign with the next job. */
  buildCrew(c) {
    const { stage, scene } = this;
    const { C } = stage;
    const door = stage.sign(c.name.toUpperCase(), { w: BOX - 1.5, h: 0.92, px: 768, bg: c.color, fg: inkOn(c.color), glow: 0.35 });
    door.position.set(c.x0, 4.28, FRONT + 0.36);
    scene.add(door);

    c.crewMen = POSTS.map(([dx, dz], k) => {
      const man = buildMechanic(stage, c.color, c.i * 5 + k * 3 + 1);
      man.position.set(c.x0 + dx, 0, dz);
      man.rotation.y = dz > 0 ? Math.PI : 0;
      Object.assign(man.userData, { x: c.x0 + dx, z: dz, near: dz > 0, turn: man.rotation.y, bob: 0 });
      return man;
    });
    this.wheelGeo ||= stage.stamp((p, K) => {
      p.at(0, 0, 0, { rx: Math.PI / 2 }, () => K.tyre(0, -0.17, 0, { s: 0.46 }));
      p.at(0, 0, 0, { rx: Math.PI / 2 }, () => K.turned([[0, -0.1], [0.2, -0.1], [0.2, 0.1], [0, 0.1]], BRASS, { seg: 14, kind: KIND.metal, gloss: 0.7 }));
    });
    c.loose = WHEELS.map((_, k) => {
      const m = new THREE.Mesh(this.wheelGeo, stage.material);
      m.castShadow = true;
      m.visible = false;
      scene.add(m);
      return { m, k: 0, on: false, side: POSTS[k][1] > 0 ? 1 : -1 };
    });

    // the jack at the nose, and the one who works it
    c.jack = stage.solid((p, K) => {
      K.block(0.72, 0.14, 0.34, C.brand, { y: 0.06, bevel: 0.03, gloss: 0.5 });
      K.block(0.2, 0.16, 0.3, '#3a3436', { x: -0.24, y: 0.2, bevel: 0.02 });
      K.rod([0.3, 0.16, 0], [0.98, 0.86, 0], 0.035, BRASS, { seg: 7, kind: KIND.metal, gloss: 0.7 });
      for (const s of [-1, 1]) for (const x of [-0.24, 0.26]) K.orb(x, 0.07, s * 0.19, 0.075, '#2a2527', { seg: 8 });
      K.person({ x: 1.12, y: 0, z: 0, ry: -Math.PI / 2, s: 1.12, hue: c.i * 5 + 2, coat: c.color, hat: '#f4f1ec', scarf: '#2a2527', still: true });
    }, { at: [c.x0 + 2.05, 0, 0] });

    // the lollipop: red on one side, green on the other
    const disc = new THREE.Group();
    stage.solid((p, K) => {
      for (const [r, color, text] of [[0, '#c3182f', 'STOP'], [Math.PI, '#1f9a4f', 'GO!']]) p.at(0, 0, 0, r, () => {
        p.at(0, 0, 0, { rx: Math.PI / 2 }, () => {
          K.turned([[0.62, 0], [0.62, 0.05], [0.55, 0.07]], C.woodLight, { seg: 30, kind: KIND.wood });
          K.turned([[0.55, 0.05], [0.5, 0.055], [0, 0.055]], CARD, { seg: 30 });
          K.turned([[0.49, 0.062], [0, 0.062]], color, { seg: 30, gloss: 0.4 });
        });
        const uv = stage.picture(`lolly:${text}`, 180, 84, (g, w, h) => {
          g.fillStyle = color;
          g.fillRect(0, 0, w, h);
          lettering(g, text, w / 2, h / 2, w * 0.96, h * 0.86, CARD, { font: 'Saira, sans-serif', weight: 800 });
        });
        p.ink('#ffffff', { glow: 0.3 }).picture(0, 0, 0.07, 0.86, 0.4, uv);
      });
    }, { parent: disc });
    disc.bulbs = stage.lamp((p, K) => {
      for (let k = 0; k < 12; k++) K.orb(Math.cos(k * 0.5236) * 0.68, Math.sin(k * 0.5236) * 0.68, 0, 0.065, '#ffffff', { seg: 8 });
    }, '#7dffb0', { off: '#6d5a48', parent: disc, bright: 1.2 });
    disc.position.set(0, 2.72, 0.16);
    disc.rotation.x = -0.35;
    const lolly = stage.solid((p, K) => {
      K.person({ x: 0, y: 0, z: -0.1, ry: 0, s: 1.16, hue: c.i * 5 + 4, coat: c.color, hat: '#f4f1ec', scarf: '#2a2527', still: true });
      K.rod([0, 0.5, 0.16], [0, 2.16, 0.16], 0.045, C.woodLight, { seg: 8, kind: KIND.wood });
    }, { at: [c.x0 + 2.45, 0, -1.25] });
    lolly.add(disc);
    c.disc = disc;
    c.lolly = lolly;

    // the next job, on a sign that hangs over the box by two threads
    c.cue = stage.sign('', { w: 3.5, h: 0.86, bg: '#2a1c1a', fg: palette.gold[300], px: 512, glow: 0.7, frame: C.woodDark });
    stage.solid((p, K) => {
      for (const s of [-1, 1]) K.rod([s * 1.5, 0.5, 0], [s * 1.5, 12, 0], 0.012, '#f0e2c4', { seg: 3 });
    }, { parent: c.cue, shadow: false });
    c.cue.position.set(c.x0, 3.1, 0.3);
    c.cue.rotation.x = -0.3;
    c.cue.visible = false;
    c.cuePop = 0;
    scene.add(c.cue);
    c.cueText = '';
  }

  // ------------------------------------------------------------------ crew logic

  crewOf(p) {
    return this.crews.find((c) => c.members.includes(p));
  }

  actsOf(crew, p) {
    if (!this.teamMode) return ['gun', 'off', 'on', 'jack', 'go'];
    return ROLES[crew.members.indexOf(p)];
  }

  buildStop(crew) {
    crew.seq = [];
    for (const w of WHEELS) for (const act of ['gun', 'off', 'on']) crew.seq.push({ act, wheel: w.id });
    crew.seq.push({ act: 'jack' });
    crew.step = 0;
    crew.hold = 0;
    crew.holder = null;
    crew.stuck = Math.random() < this.T.stuckP;
    crew.stuckWheel = Math.floor(Math.random() * 4);
    // Later stops shuffle the buttons so nobody plays on autopilot
    crew.order = crew.stop === 0 ? ['gun', 'off', 'on', 'jack'] : [...crew.order].sort(() => Math.random() - 0.5);
    crew.phase = 'work';
    crew.tStop = this.time;
    crew.lift = 1;
  }

  cur(crew) {
    return crew.seq[crew.step];
  }

  holdNeed(crew) {
    const s = this.cur(crew);
    const wheelIdx = WHEELS.findIndex((w) => w.id === s?.wheel);
    // the stuck nut only fights back on the way off
    return crew.stuck && wheelIdx === crew.stuckWheel && crew.seq.indexOf(s) % 3 === 0 ? this.T.stuckHold : this.T.gunHold;
  }

  advance(crew) {
    const s = this.cur(crew);
    const { sfx } = this.ctx;
    crew.done++;
    crew.buzz++;
    crew.bad = false;
    const wi = WHEELS.findIndex((w) => w.id === s.wheel);
    if (s.act === 'gun') sfx.rev?.();
    else sfx.click();
    if (!this.ctx.sim && wi >= 0) {
      const wheel = crew.mesh.userData.wheels?.[wi];
      const loose = crew.loose[wi];
      if (s.act === 'off' && wheel) {
        wheel.spin.visible = false;
        Object.assign(loose, { k: 0, on: true });
        loose.m.visible = true;
      }
      if (s.act === 'on') loose.on = false; // (rolls back to the car, and is a wheel again: see animate)
      const wp = this.wheelPos(crew, wi);
      if (s.act === 'gun') this.fx.emit({ pos: wp, vel: { x: 0, y: 1, z: 0 }, spread: 2, color: palette.gold[300], size: 0.25, grow: 0.3, life: 0.3, count: 8, additive: true });
      const man = crew.crewMen?.[wi];
      if (man) man.userData.bob = 1;
    }
    crew.step++;
    crew.hold = 0;
    crew.holder = null;
    // from the second stop the crew buttons move around for every wheel
    if (crew.stop > 0 && crew.step % 3 === 0 && crew.step < crew.seq.length) {
      crew.order = [...crew.order].sort(() => Math.random() - 0.5);
      crew.layout = (crew.layout || 0) + 1;
    }
    if (crew.step >= crew.seq.length) {
      crew.phase = 'lolly';
      crew.lift = 0;
      crew.lollyT = this.T.lollyMin + Math.random() * (this.T.lollyMax - this.T.lollyMin);
      sfx.clunk();
    }
    this.sync(crew);
  }

  /** A word on the phones of the whole crew. */
  tell(crew, word, tone) {
    for (const p of crew.members) this.ctx.feel(p, word, tone);
  }

  fumble(crew, p) {
    crew.lock = this.T.fumble;
    crew.bad = true;
    crew.buzz++;
    this.stats.fumbles++;
    this.ctx.sfx.buzz();
    this.ctx.float(crew.mesh.position, 'FUMBLE!', palette.flag.red);
    this.ctx.feel(p, 'Fumble!', 'bad');
    this.sync(crew);
  }

  release(crew, early) {
    const { sfx, float } = this.ctx;
    if (early) {
      crew.unsafe++;
      this.stats.unsafe++;
      crew.phase = 'held';
      crew.heldT = this.T.unsafeHold;
      crew.bad = true;
      crew.buzz++;
      sfx.buzz();
      float(crew.mesh.position, `UNSAFE RELEASE! ${this.T.unsafeHold}s hold`, palette.flag.red);
      this.tell(crew, 'Too early!', 'bad');
      this.sync(crew);
      return;
    }
    this.stats.reaction.push(this.time - crew.goAt);
    this.leave(crew);
  }

  leave(crew) {
    const { sfx, float } = this.ctx;
    const st = this.time - crew.tStop;
    crew.stopTimes.push(st);
    this.stats.stopTimes.push(st);
    crew.buzz++;
    crew.bad = false;
    crew.phase = 'out';
    crew.lapDir = 'out';
    crew.lapT = LEAVE;
    this.heatOrder.push(crew);
    const place = this.heatOrder.length - 1;
    this.fx.emit({ pos: { x: crew.x0 - 1.2, y: 0.25, z: 0 }, vel: { x: -3.4, y: 1.2, z: 0 }, spread: 1.1, color: '#f0eae0', size: 0.6, grow: 2.4, life: 0.8, count: 10 });
    sfx.boost();
    float(crew.mesh.position, place === 0 ? `FASTEST STOP! ${st.toFixed(2)}s` : `${st.toFixed(2)}s`, place === 0 ? palette.gold[300] : palette.ivory);
    this.tell(crew, place === 0 ? 'Fastest stop!' : `P${place + 1}`, place === 0 ? 'great' : 'good');
    if (place === 0) {
      // the rest get a short grace period to finish their stop
      this.heatEnd = Math.min(this.heatEnd ?? 1e9, this.time + this.T.grace);
      this.confetti.burst(crew.mesh.position.clone().setY(2), [crew.color, palette.gold[400], palette.ivory], 40);
    }
    this.sync(crew);
  }

  endHeat() {
    const { sfx, float } = this.ctx;
    const double = this.heat === this.T.stops - 1 && this.T.stops > 1;
    const lines = [];
    this.heatOrder.forEach((crew, k) => {
      const pts = (HEAT_POINTS[k] ?? 0) * (double ? 2 : 1);
      crew.points += pts;
      lines.push(crew);
      if (pts) setTimeout(() => float(crew.mesh.position, `+${pts}`, palette.gold[400]), 0);
    });
    for (const crew of this.crews) {
      if (!this.heatOrder.includes(crew)) {
        // didn't make it out in time: pulled into the garage
        crew.phase = 'out';
        crew.lapDir = 'out';
        crew.lapT = LEAVE;
        crew.stopTimes.push(null);
        float(crew.mesh.position, 'Too slow!', palette.flag.red);
        this.tell(crew, 'Too slow!', 'bad');
      }
      crew.hold = 0;
      crew.holder = null;
    }
    const lead = [...this.crews].sort((a, b) => b.points - a.points)[0];
    this.stats.heatLeaders.push(lead.i);
    sfx.whistle();
    this.heat++;
    this.heatOrder = [];
    this.heatEnd = null;
    if (this.heat < this.T.stops) {
      this.betweenT = LEAVE + 0.4;
      if (this.heat === this.T.stops - 1 && this.T.stops > 1) this.ctx.hud.toast?.('<b>Final stop:</b> double points!', 2400);
    } else {
      for (const crew of this.crews) crew.phase = 'done';
      this.over = true;
    }
    for (const crew of this.crews) this.sync(crew);
  }

  step(dt) {
    this.time += dt;
    if (this.betweenT != null) {
      this.betweenT -= dt;
      if (this.betweenT <= 0) {
        this.betweenT = null;
        this.heatT0 = this.time;
        for (const crew of this.crews) {
          crew.phase = 'lap';
          crew.lapDir = 'in';
          crew.lapT = ARRIVE;
          crew.stop = this.heat;
          this.sync(crew);
        }
      }
    }
    if (!this.over && this.heatEnd == null && this.betweenT == null && this.time - this.heatT0 >= HEAT_MAX) this.heatEnd = this.time;
    if (this.heatEnd != null && this.time >= this.heatEnd) this.endHeat();
    else if (this.crews.every((c) => c.phase === 'out') && this.heatOrder.length) this.endHeat();
    for (const crew of this.crews) {
      if (crew.lock > 0) {
        crew.lock = Math.max(0, crew.lock - dt);
        if (!crew.lock) this.sync(crew); // (or the phones keep saying "Wait…")
      }
      if (crew.phase === 'lap') {
        crew.lapT -= dt;
        if (crew.lapT <= 0) {
          this.buildStop(crew);
          this.sync(crew);
        }
      } else if (crew.phase === 'out') {
        crew.lapT = Math.max(0, crew.lapT - dt);
      } else if (crew.phase === 'work') {
        const s = this.cur(crew);
        if (s.act === 'gun' && crew.holder && crew.lock <= 0) {
          crew.hold += dt;
          const need = this.holdNeed(crew);
          if (need > this.T.gunHold && crew.hold > 0.2 && !crew.stuckShown) {
            crew.stuckShown = true;
            this.stats.stuck++;
            this.ctx.float(crew.mesh.position, 'STUCK NUT!', palette.flag.yellow);
            this.sync(crew);
          }
          if (crew.hold >= need) {
            crew.needRelease.add(crew.holder);
            crew.stuckShown = false;
            this.advance(crew);
          } else if (Math.floor(crew.hold * 8) !== crew.holdQ) {
            crew.holdQ = Math.floor(crew.hold * 8);
            this.sync(crew);
          }
        }
      } else if (crew.phase === 'lolly') {
        crew.lollyT -= dt;
        if (crew.lollyT <= 0) {
          crew.phase = 'go';
          crew.goAt = this.time;
          crew.buzz++;
          this.ctx.sfx.ding();
          this.sync(crew);
        }
      } else if (crew.phase === 'held') {
        const secs = Math.ceil(crew.heldT);
        crew.heldT -= dt;
        if (crew.heldT <= 0) this.leave(crew);
        else if (Math.ceil(crew.heldT) !== secs) this.sync(crew);
      }
    }
  }

  // ------------------------------------------------------------------ phones

  phoneView(crew, p) {
    const acts = this.actsOf(crew, p);
    const s = crew.phase === 'work' ? this.cur(crew) : null;
    const mine = crew.phase === 'work' ? acts.includes(s.act) : crew.phase === 'lolly' || crew.phase === 'go' ? acts.includes('go') : false;
    const wheel = s?.wheel ? WHEELS.find((w) => w.id === s.wheel).name : '';
    let text = '';
    const heatName = this.heat === this.T.stops - 1 && this.T.stops > 1 ? 'Final stop: double points!' : `Stop ${this.heat + 1} of ${this.T.stops}`;
    if (crew.phase === 'lap') text = `${heatName} Here comes the car…`;
    else if (crew.phase === 'out') {
      const k = this.heatOrder.indexOf(crew);
      text = k === 0 ? 'Fastest stop!' : k > 0 ? `Out in P${k + 1}` : 'Too slow this time';
    }
    else if (crew.phase === 'work') {
      const what = s.act === 'gun' ? 'WHEEL GUN, hold' : ACT[s.act];
      text = crew.lock > 0 ? 'FUMBLE! Wait…' : mine ? `${wheel ? wheel + ': ' : ''}${what}` : `Partner: ${ACT[s.act]}`;
      if (crew.stuckShown && mine) text = 'STUCK NUT! Keep holding!';
    } else if (crew.phase === 'lolly') text = mine ? 'Wait for green…' : 'Partner has the lollipop';
    else if (crew.phase === 'go') text = mine ? 'GO GO GO!' : 'Partner: release!';
    else if (crew.phase === 'held') text = `Unsafe release! Held ${Math.ceil(crew.heldT)}s`;
    else if (crew.phase === 'done') text = `${crew.points} points`;
    const btns = this.teamMode ? crew.order.filter((a) => acts.includes(a)) : crew.order;
    return {
      screen: 'mg',
      controls: 'pit',
      name: 'Pit Stop Panic',
      btns,
      hint: crew.stop === 0 && s && mine ? s.act : null,
      phase: ['held', 'done', 'out'].includes(crew.phase) ? 'wait' : crew.phase,
      mine,
      hold: s?.act === 'gun' ? Math.round(Math.min(1, crew.hold / this.holdNeed(crew)) * 8) / 8 : 0,
      text,
      rev: `${this.heat}.${crew.layout || 0}`,
      buzz: crew.buzz,
      bad: crew.bad,
    };
  }

  sync(crew) {
    for (const p of crew.members) this.ctx.setView(p, this.phoneView(crew, p));
  }

  view(p) {
    return this.phoneView(this.crewOf(p), p);
  }

  input(p, msg) {
    if (msg.t !== 'pit' || !this.running) return;
    const crew = this.crewOf(p);
    if (!crew) return;
    const acts = this.actsOf(crew, p);
    const act = msg.act;
    if (act === 'go') {
      if (!acts.includes('go')) return;
      if (crew.phase === 'lolly') this.release(crew, true);
      else if (crew.phase === 'go') this.release(crew, false);
      return;
    }
    if (!ACT[act]) return;
    if (act === 'gun' && !msg.down) {
      crew.needRelease.delete(p);
      if (crew.holder === p) {
        crew.holder = null;
        crew.hold = 0;
        crew.holdQ = -1;
        if (crew.phase === 'work') this.sync(crew);
      }
      return;
    }
    if (!msg.down || crew.phase !== 'work') return;
    if (crew.lock > 0) return;
    const s = this.cur(crew);
    if (!acts.includes(act) || act !== s.act) {
      // pressing your partner's button, or the wrong one: fumble
      if (acts.includes(act)) this.fumble(crew, p);
      return;
    }
    if (act === 'gun') {
      if (crew.needRelease.has(p)) return;
      crew.holder = p;
      crew.hold = 0;
      return;
    }
    this.advance(crew);
  }

  // ------------------------------------------------------------------ flow

  play() {
    const { engine } = this.ctx;
    this.running = true;
    for (const c of this.crews) this.sync(c);
    return new Promise((resolve) => {
      this.offPlay = engine.onUpdate((dt) => {
        this.step(dt);
        this.hud();
        if (this.over || this.time >= TIME_LIMIT) {
          this.running = false;
          this.offPlay();
          resolve(this.finish());
        }
      });
    });
  }

  finish() {
    const entries = [];
    const best = (c) => Math.min(99, ...c.stopTimes.filter((x) => x != null));
    for (const c of this.crews) {
      const value = c.points * 1000 - best(c);
      const label = `${c.points} pts${c.stopTimes.some((x) => x != null) ? ` · best stop ${best(c).toFixed(2)}s` : ''}`;
      for (const p of c.members) entries.push({ id: p.id, value, label: this.teamMode ? `${label} (${c.name})` : label });
    }
    const results = rankBy(entries, true);
    for (const c of this.crews) if (results.find((r) => r.id === c.members[0].id).place === 0) c.mesh.userData.cheer?.(5);
    for (const c of this.crews) for (const p of c.members) this.ctx.setView(p, { ...this.phoneView(c, p), phase: 'wait', text: `${c.points} points` });
    return results;
  }

  hud() {
    const order = [...this.crews].sort((a, b) => b.points - a.points);
    const per = 13;
    const double = this.heat === this.T.stops - 1 && this.T.stops > 1;
    const grace = this.heatEnd != null ? Math.max(0, this.heatEnd - this.time) : null;
    this.ctx.hud.mg(`
      <div class="mg-big"><small>${double ? 'FINAL STOP · DOUBLE POINTS' : 'PIT STOP'}</small>${Math.min(this.heat + 1, this.T.stops)} / ${this.T.stops}</div>
      ${grace != null ? `<div class="mg-note">Fastest stop done! ${Math.ceil(grace)}s for the rest</div>` : ''}
      <div class="mg-scores">${order
        .map((c) => {
          const k = this.heatOrder.indexOf(c);
          const v = c.phase === 'work' ? `${Math.round((c.step / per) * 100)}%` : c.phase === 'out' ? (k >= 0 ? `P${k + 1}` : '–') : c.phase === 'held' ? 'HELD' : c.phase === 'go' ? 'GO!' : c.phase === 'lolly' ? 'WAIT' : '';
          return `<div class="mg-score" style="--c:${c.color}"><span>${esc(c.name)}</span><b>${c.points} pts${v ? ` · ${v}` : ''}</b></div>`;
        })
        .join('')}</div>`);
  }

  // ------------------------------------------------------------------ presentation

  wheelPos(crew, wi) {
    const off = [
      [1.0, -0.66],
      [1.0, 0.66],
      [-0.85, -0.68],
      [-0.85, 0.68],
    ][wi];
    // car faces +x: local z → world x, local x → world -z
    return { x: crew.mesh.position.x + off[0], y: 0.35, z: off[1] * -1 };
  }

  /** The car of the best crew comes round once more, into its box; the crew stand back and jump for joy. */
  victory(winners) {
    const best = this.crews.filter((c) => winners.includes(c.members[0]));
    const box = new THREE.Box3();
    for (const c of best) {
      Object.assign(c, { phase: 'lap', won: true, lift: 0 });
      box.expandByPoint(new THREE.Vector3(c.x0 - 2.1, 0, -1)).expandByPoint(new THREE.Vector3(c.x0 + 2.1, 1.5, 1));
    }
    return { cars: best.map((c) => c.mesh), box, tilt: 0.36, come: (k) => best.forEach((c) => (c.lapT = (1 - k) * ARRIVE * 0.8)) };
  }

  placeLap(crew) {
    const m = crew.mesh;
    let x = crew.x0;
    let z = 0;
    let speed = 0;
    if (crew.phase === 'lap') {
      // rolling in from the left along the fast lane, then turning into the box
      const u = Math.max(0, crew.lapT / ARRIVE);
      x = crew.x0 - u * u * 60;
      z = Math.min(1, u * 4) * 3.4;
      speed = 1;
    } else if (crew.phase === 'out' || crew.phase === 'done') {
      const u = 1 - crew.lapT / LEAVE;
      x = crew.x0 + u * u * 60;
      z = Math.min(1, u * 4) * 3.4;
      speed = crew.lapT > 0 ? 1 : 0;
    }
    m.position.x = x;
    m.position.z = z;
    crew.raise = (crew.raise ?? 0) + (crew.lift - (crew.raise ?? 0)) * 0.3;
    m.position.y = crew.raise * 0.14;
    if (m.userData.state && !crew.won) m.userData.state.moving = speed;
    m.visible = Math.abs(x - crew.x0) < 45;
    if ((crew.phase === 'lap' || crew.phase === 'out') && m.userData.wheels) {
      for (const w of m.userData.wheels) w.spin.visible = true;
      for (const l of crew.loose || []) l.m.visible = l.on = false;
    }
  }

  animate(dt, t) {
    for (const crew of this.crews) {
      this.placeLap(crew);
      crew.mesh.userData.tick?.(dt, t);
      if (crew.cue) this.animateCrew(crew, dt, t);
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  animateCrew(crew, dt, t) {
    const s = crew.phase === 'work' ? this.cur(crew) : null;
    const here = ['work', 'lolly', 'go', 'held'].includes(crew.phase);
    const green = crew.phase === 'go';
    const ease = (k) => 1 - Math.exp(-dt * k);
    // the lollipop swings down in front of the car, and flips to green
    const { disc, lolly } = crew;
    disc.rotation.y += ((green || crew.phase === 'out' ? Math.PI : 0) - disc.rotation.y) * ease(18);
    lolly.rotation.z += ((here ? 0 : -0.22) - lolly.rotation.z) * ease(9);
    lolly.position.y = green ? Math.abs(Math.sin(t * 13)) * 0.16 : 0;
    if (crew.lit !== green) disc.bulbs.userData.set((crew.lit = green));
    // the next job
    const text =
      crew.phase === 'work' ? (crew.lock > 0 ? 'FUMBLE!' : s.act === 'gun' ? (crew.stuckShown ? 'STUCK NUT!' : 'WHEEL GUN') : ACT[s.act]) : crew.phase === 'lolly' ? 'WAIT…' : green ? 'GO!' : crew.phase === 'held' ? 'HELD' : '';
    if (text !== crew.cueText) {
      crew.cueText = text;
      const bad = text === 'FUMBLE!' || text === 'HELD';
      crew.cue.userData.draw(text, { bg: green ? '#1f7a45' : bad ? '#a3142c' : '#2a1c1a', fg: green || bad ? '#ffffff' : palette.gold[300] });
      crew.cue.visible = !!text;
      crew.cuePop = 1;
    }
    crew.cuePop = Math.max(0, crew.cuePop - dt * 5);
    crew.cue.scale.setScalar(1 + crew.cuePop * 0.14);
    crew.cue.position.y = 3.1 + Math.sin(t * 2 + crew.i) * 0.06;
    crew.cue.rotation.z = Math.sin(t * 1.3 + crew.i * 2) * 0.02 + (crew.lock > 0 ? Math.sin(t * 40) * 0.03 : 0);
    // the jack comes when the car does, and gets out of its way
    const jx = crew.lift ? 2.05 : here ? 2.5 : 3.1;
    crew.jack.position.x += (crew.x0 + jx - crew.jack.position.x) * ease(10);
    crew.jack.position.z += ((here ? 0 : -1.5) - crew.jack.position.z) * ease(8);
    // the crew hop to their wheels, and out of the way when the car comes and goes
    const won = crew.won || (crew.phase === 'out' && this.heatOrder[0] === crew);
    crew.crewMen.forEach((man, k) => {
      const u = man.userData;
      const back = crew.won ? [Math.sign(u.x - crew.x0) * (u.near ? 3.3 : 1.7), u.near ? -0.5 : -2.5] : u.near ? [crew.phase === 'lap' ? 1.7 + (k ? 0 : 0.9) : -1.4 - (k ? 0.9 : 0), 2.25] : [u.x - crew.x0, -2.05];
      const [tx, tz] = here ? [u.x, u.z] : [crew.x0 + back[0], back[1]];
      const [dx, dz] = [tx - man.position.x, tz - man.position.z];
      man.position.x += dx * ease(9);
      man.position.z += dz * ease(9);
      const far = Math.min(1, Math.hypot(dx, dz) * 2);
      const active = s && WHEELS[k].id === s.wheel;
      u.bob = Math.max(0, u.bob - dt * 5);
      man.position.y = u.bob * 0.25 + Math.abs(Math.sin(t * 15 + k)) * 0.2 * far + (won ? Math.abs(Math.sin(t * 9 + k * 1.3)) * 0.4 : 0);
      man.rotation.z = active ? Math.sin(t * 30) * 0.05 : 0;
      man.rotation.x = active ? (u.near ? 1 : 1) * 0.16 : 0;
    });
    // wheels that are off the car: out beside it, and back on
    crew.loose.forEach((l, k) => {
      if (!l.m.visible) return;
      l.k = Math.min(1, Math.max(0, l.k + (l.on ? 1 : -1) * dt * 6));
      const at = this.wheelPos(crew, k);
      l.m.position.set(at.x + l.k * 0.62, at.y + Math.sin(l.k * Math.PI) * 0.3, at.z + l.side * l.k * 0.72);
      l.m.rotation.set(0, l.k * 0.5 * l.side, -l.k * 5);
      if (l.k <= 0 && !l.on) {
        l.m.visible = false;
        const wheel = crew.mesh.userData.wheels?.[k];
        if (wheel) wheel.spin.visible = true;
      }
    });
  }

  labState() {
    return {
      scores: Object.fromEntries(this.crews.flatMap((c) => c.members.map((p) => [p.id, c.points * 100 + (c.phase === 'out' ? 50 - this.heatOrder.indexOf(c) : c.step)]))),
      out: [],
    };
  }

  labExtra() {
    const teamOf = {};
    for (const c of this.crews) for (const p of c.members) teamOf[p.id] = c.i;
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return { heatLeaders: this.stats.heatLeaders, teamOf: this.teamMode ? teamOf : null, fumbles: this.stats.fumbles, unsafe: this.stats.unsafe, stuck: this.stats.stuck, reaction: mean(this.stats.reaction), stop: mean(this.stats.stopTimes), crews: this.crews.length };
  }

  dispose() {
    this.offAnim?.();
    this.offPlay?.();
  }
}

/** Bot crew member: quick, sometimes clumsy, and a bit jumpy on the lollipop. */
function bot(game, p, skill, rng) {
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  let busyUntil = 0;
  let seenKey = '';
  let holding = false;
  let lollyPlan = null;
  return {
    step(dt, t, view, send) {
      const crew = game.crewOf(p);
      if (!game.running || !crew) return;
      const acts = game.actsOf(crew, p);
      if (holding && (crew.phase !== 'work' || game.cur(crew)?.act !== 'gun' || crew.holder !== p)) {
        holding = false;
        send({ t: 'pit', act: 'gun', down: false });
      }
      if (crew.phase === 'lolly' || crew.phase === 'go') {
        if (!acts.includes('go')) return;
        const key = `l${crew.stop}`;
        if (seenKey !== key) {
          seenKey = key;
          // jumpy players sometimes go on a guess
          lollyPlan = rng() < 0.07 + (1 - skill) * 0.1 ? { at: t + 0.4 + rng() * 1.2 } : null;
        }
        if (crew.phase === 'lolly' && lollyPlan && t >= lollyPlan.at) {
          lollyPlan = null;
          send({ t: 'pit', act: 'go', down: true });
        }
        if (crew.phase === 'go') {
          const rt = 0.2 + (1 - skill) * 0.18 + Math.abs(gauss()) * 0.05;
          if (t - (crew.goAt ?? t) >= rt) send({ t: 'pit', act: 'go', down: true });
        }
        return;
      }
      if (crew.phase !== 'work' || crew.lock > 0) return;
      const s = game.cur(crew);
      const key = `${crew.stop}-${crew.step}`;
      if (!acts.includes(s.act)) return;
      if (s.act === 'gun' && holding) {
        // weaker players let go a touch early now and then
        if (crew.hold > game.T.gunHold * 0.6 && rng() < (1 - skill) * 0.02) {
          holding = false;
          send({ t: 'pit', act: 'gun', down: false });
        }
        return;
      }
      if (key !== seenKey) {
        seenKey = key;
        const shuffled = crew.stop > 0;
        busyUntil = t + Math.max(0.12, 0.24 + (1 - skill) * 0.32 + (shuffled ? 0.06 : 0) + gauss() * 0.06);
      }
      if (t < busyUntil) return;
      busyUntil = t + 0.25;
      if (rng() < 0.03 + (1 - skill) * 0.05 + (crew.stop > 0 && !game.teamMode ? 0.05 + skill * 0.03 : 0)) {
        const wrong = acts.filter((a) => a !== s.act && a !== 'go');
        if (wrong.length) {
          send({ t: 'pit', act: wrong[Math.floor(rng() * wrong.length)], down: true });
          seenKey = '';
          return;
        }
      }
      if (s.act === 'gun') {
        holding = true;
        send({ t: 'pit', act: 'gun', down: true });
      } else send({ t: 'pit', act: s.act, down: true });
    },
  };
}

export default {
  id: 'pit-stop',
  name: 'Pit Stop Panic',
  ownStart: false,
  howTo:
    'Your car is in the box! For each wheel: hold the WHEEL GUN, then TYRE OFF, TYRE ON. Then drop the JACK and release on the green lollipop, but go early and you’re held. Wrong button = fumble. Three stops: the first cars out score points, and the final stop counts double. With 4 or 6 players you share a car in pairs: one on the gun and jack, one on tyres and the lollipop.',
  controlsText: 'Tap (and hold) the crew buttons on your phone',
  create: (ctx) => new PitStop(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const ok = records.filter((r) => r.extra);
    const per = (k) => (ok.length ? ok.reduce((a, r) => a + r.extra[k] / r.extra.crews, 0) / ok.length : null);
    const stops = ok.map((r) => r.extra.stop).filter((x) => x != null);
    return [
      { name: 'stop time', value: stops.length ? stops.reduce((a, x) => a + x, 0) / stops.length : null, lo: 7, hi: 13, softLo: 4, softHi: 18, weight: 0.5 },
      { name: 'fumbles/crew', value: per('fumbles'), lo: 0.3, hi: 2.5, softLo: 0, softHi: 5, weight: 0.5 },
      { name: 'unsafe/crew', value: per('unsafe'), lo: 0.05, hi: 0.5, softLo: 0, softHi: 1, weight: 0.5 },
    ];
  },
  labGoals: { duration: [25, 60] },
};
