// Uppsala NYE (clay): New Year's Eve in Uppsala. A night map: the cathedral
// and its twin spires and the castle on its hill across Fyrisån, old-town
// houses with lit windows, a Christmas tree and market on the square, a
// skating rink, street lamps, townsfolk with sparklers and fireworks over the
// rooftops. The clock in the middle counts down to midnight as the rounds go
// by and strikes twelve on the final lap, when the sky fills with fireworks.
// Boten Anna wears a party hat.
import * as THREE from 'three';
import { ClayWorld, CLAY_LOOK } from '../clay/world.js';
import { clay, clayify } from '../clay/kit.js';
import { Fireworks } from '../clay/fireworks.js';
import { bush, cloud, rock, sled, snowman, tree } from '../clay/props.js';
import {
  bareBirch,
  bellTower,
  bridge,
  castle,
  cathedral,
  christmasTree,
  countdownClock,
  lamp,
  lightPools,
  marketStall,
  mounds,
  partyHatMaterial,
  partySign,
  person,
  river,
  skatingRink,
  townHouse,
} from '../clay/uppsala.js';
import { TRACK_W } from '../circuit.js';

/** The year the clock counts down to. */
const NEW_YEAR = (() => {
  const d = new Date();
  return d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear();
})();

export default class NyeWorld extends ClayWorld {
  static id = 'nye';
  static layoutId = 'nye';
  static ground = 'valley';
  static seed = 2027;
  static look = {
    ...CLAY_LOOK,
    // moonlight from the front left, a deep blue sky with stars, the town's warm lights
    sunElev: 44,
    sunAzim: -140,
    sunIntensity: 1.35,
    sunColor: '#b4c3ff',
    hemiSky: '#6677c4',
    hemiGround: '#3a3557',
    hemiIntensity: 1.35,
    envIntensity: 0.22,
    exposure: 1.12,
    skyTop: '#0b1236',
    skyHorizon: '#3c3a80',
    skyBottom: '#1b1c44',
    fogColor: '#20265a',
    fogNear: 230,
    fogFar: 900,
    haze: 0.04,
    stars: 1,
    moon: 1,
    camOverview: 27,
    camLobby: 2.6,
  };
  static palette = {
    grass: '#e2e8f4',
    lip: '#d9e1ee',
    track: '#5f5b66',
    pitLane: '#77737c',
    leaves: ['#2f7a55', '#3b8a5c', '#2a6c4f', '#46966a'],
    trunk: '#7d5639',
    rock: '#9aa3ae',
    walls: ['#e2b85f', '#a8432f', '#efe2c4', '#f0d58a', '#e7a99a', '#d9e6ee', '#c9704f'],
    roofs: ['#4d4b57', '#7a4a3f', '#3f5a55', '#5b4a52'],
    stand: '#eef2f6',
    awning: ['#24408e', '#f4d16a'],
    standTrim: '#24408e',
    banner: `★ GOTT NYTT ÅR ${NEW_YEAR} ★`,
    cloud: '#5d6596',
    padGlow: 0.32,
  };

  ads = ['GOTT NYTT ÅR', 'RALLYPARTY', 'FYRISÅN GP', 'TOLVSLAGET', 'SKÅL!', 'FYRVERKERI', 'NYÅRSLÖFTE', `${NEW_YEAR}`];

  groundColors() {
    return [this.T.grass, 'rgba(255,255,255,.65)', 'rgba(120,140,205,.22)'];
  }

  /**
   * The start is on the front of the waist, nearest the overview camera, so a stand facing it
   * would hide the grid: keep the stands off the front edge, one beyond each loop (the circuit
   * is symmetric, so the west one is mirrored to the east).
   */
  grandstandSpots(board) {
    const stands = super.grandstandSpots(board).filter((s) => s.pos.z < 16);
    for (const s of stands.slice()) {
      const m = { pos: new THREE.Vector3(-s.pos.x, 0, s.pos.z), rot: -s.rot, len: s.len };
      if (!stands.some((o) => o.pos.distanceTo(m.pos) < 30) && this._standFits(board, m)) stands.push(m);
    }
    return stands;
  }

  /** Clay, and a party hat for Anna (taken off again by unclay). */
  styleObject(obj, opts) {
    clayify(obj, opts);
    const head = opts?.anna && obj.userData.head;
    if (head) {
      const hat = new THREE.Group();
      hat.userData.clayExtra = true;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 20), partyHatMaterial());
      cone.position.y = 0.45;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 9), clay('#fbf8f2'));
      pom.position.y = 0.95;
      hat.add(cone, pom);
      hat.position.set(0.18, 1.26, 0);
      hat.rotation.z = -0.22;
      hat.traverse((o) => (o.castShadow = true));
      head.add(hat);
    }
    return obj;
  }

  /** The game moves on: the clock counts down to midnight, reached on the final round. */
  onRound(round, rounds) {
    if (round <= 0) this.clockTarget = 75;
    else if (round > rounds) this.clockTarget = -4;
    else this.clockTarget = rounds <= 1 ? 0 : 60 * (1 - (round - 1) / (rounds - 1));
    this.phase = round <= 0 ? 'lobby' : round >= rounds ? 'finale' : 'race';
  }

  populate(ctx) {
    const { R, T, board } = ctx;
    const pools = [];
    const sparklers = [];
    const face = (x, z, tx = 0, tz = -6) => Math.atan2(tx - x, tz - z);
    const domeY = (cx, cz, rx, rz, h, x, z) => h * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2 - ((z - cz) / rz) ** 2));

    // --- Fyrisån behind the pit lane, with three bridges to the cathedral side
    const rv = river(ctx, [
      [-420, -60],
      [-220, -70],
      [-120, -63],
      [-50, -67],
      [10, -64],
      [70, -68],
      [140, -61],
      [240, -70],
      [420, -62],
    ], { w: 12, water: '#3470b0' });
    for (const p of rv.points) if (Math.abs(p.x) < 200) ctx.claim(p.x, p.z, rv.w / 2 + 1.8);
    const riverZ = (x) => {
      let best = rv.points[0];
      for (const p of rv.points) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
      return best.z;
    };
    for (const bx of [-44, 22, 78]) {
      const bz = riverZ(bx);
      bridge(ctx, bx, bz, Math.PI / 2 + 0.05);
      ctx.claim(bx, bz - 8, 3);
      ctx.claim(bx, bz + 8, 3);
    }
    // lamps along both quays
    for (let x = -150; x <= 150; x += 13) {
      const z = riverZ(x);
      for (const sd of [-1, 1]) {
        const lz = z + sd * (rv.w / 2 + 2.3);
        if (ctx.free(x, lz, 0.4, { track: 1, edge: -40 })) lamp(ctx, x, lz, pools);
      }
    }

    // --- across the river: the cathedral, the castle on its hill, Gunillaklockan
    cathedral(ctx, -6, -100, 0, { s: 0.76 });
    ctx.claim(-6, -112, 16);
    ctx.claim(-6, -96, 12);
    const cx = -84;
    const cz = -100;
    castle(ctx, cx, cz, 0.12, { s: 0.8 });
    ctx.claim(cx, cz, 26);
    const bx = cx + 26;
    const bz = cz + 9;
    bellTower(ctx, bx, bz, 0.4, { s: 0.8, y: domeY(cx, cz, 24, 16.8, 5.2, bx, bz) - 0.2 });
    // a plaza in front of the cathedral, with lamps and people
    for (const [lx, lz] of [
      [-20, -80],
      [8, -80],
      [-20, -90],
      [8, -90],
    ])
      lamp(ctx, lx, lz, pools);
    partySign(ctx, -6, -82, 0, `GOTT NYTT ÅR ${NEW_YEAR}`, { w: 15, h: 2.4, y: 4.2 });
    ctx.claim(-6, -82, 6);
    // Gamla Uppsala's mounds, far off
    mounds(ctx, 112, -150, -0.25, { s: 1 });

    // --- the old town: rows of houses on the far bank, and along both sides
    const houseRow = (x0, x1, z0, ry, step = 6.2, jitter = 1.2) => {
      for (let x = x0; x <= x1; x += step + R() * 1.5) {
        const z = z0 + (R() - 0.5) * jitter;
        const p = ctx.near(x, z, 3.2, { search: 3, edge: -60 });
        if (p) townHouse(ctx, p[0], p[1], ry + (R() - 0.5) * 0.08);
      }
    };
    houseRow(-70, -26, -82, 0);
    houseRow(14, 104, -80, 0);
    houseRow(-140, -104, -80, 0);
    houseRow(-36, 110, -91, 0, 7, 2);
    houseRow(-150, -110, -92, 0, 7, 2);
    // west and east of the circuit, facing in
    for (let z = -46; z <= 30; z += 7 + R() * 2) {
      for (const [x, ry] of [
        [-84 - R() * 3, Math.PI / 2],
        [84 + R() * 3, -Math.PI / 2],
      ]) {
        const p = ctx.near(x, z, 3.2, { search: 4 });
        if (p) townHouse(ctx, p[0], p[1], ry);
      }
    }
    // a second row further out, and a few along the front edge
    for (let z = -40; z <= 40; z += 8 + R() * 2)
      for (const [x, ry] of [
        [-98, Math.PI / 2],
        [98, -Math.PI / 2],
      ]) {
        const p = ctx.near(x, z, 3.2, { search: 4, edge: -40 });
        if (p) townHouse(ctx, p[0], p[1], ry);
      }
    for (let x = -80; x <= 80; x += 9 + R() * 3) {
      const p = ctx.near(x, 58 + R() * 4, 3.2, { search: 4, edge: -40 });
      if (p) townHouse(ctx, p[0], p[1], Math.PI, { floors: 2 });
    }
    // the town going on into the distance: houses with lit windows
    for (let i = 0; i < 150; i++) {
      const a = Math.PI + R() * Math.PI; // the far half
      const d = 125 + R() * 140;
      const x = Math.cos(a) * d * 1.25;
      const z = -20 + Math.sin(a) * d;
      if (ctx.clearance(x, z) < 30) continue;
      townHouse(ctx, x, z, face(x, z) + (R() - 0.5) * 0.4, { s: 1 + R() * 0.3 });
    }

    // --- the square in the east loop: the Christmas tree and the market
    const sq = ctx.near(36, -5, 4, { search: 6, track: 3 }) || [36, -5];
    christmasTree(ctx, sq[0], sq[1], { s: 1 });
    ctx.claim(sq[0], sq[1], 5);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + 0.3;
      const p = ctx.near(sq[0] + Math.cos(a) * 10.5, sq[1] + Math.sin(a) * 9, 2, { search: 3, track: 2.6 });
      if (p) marketStall(ctx, p[0], p[1], face(p[0], p[1], sq[0], sq[1]));
    }
    for (let k = 0; k < 12; k++) {
      const a = R() * Math.PI * 2;
      const d = 5.5 + R() * 3;
      const p = ctx.near(sq[0] + Math.cos(a) * d, sq[1] + Math.sin(a) * d, 0.6, { search: 2, track: 2.6 });
      if (!p) continue;
      const hand = person(ctx, p[0], p[1], face(p[0], p[1], sq[0], sq[1]) + (R() - 0.5), { wave: R() < 0.55 });
      if (hand) sparklers.push(hand);
    }
    for (const [lx, lz] of [
      [-7, -7],
      [7, -7],
      [-7, 7],
      [7, 7],
    ])
      if (ctx.free(sq[0] + lx * 1.9, sq[1] + lz * 1.7, 0.4, { track: 1.6 })) lamp(ctx, sq[0] + lx * 1.9, sq[1] + lz * 1.7, pools);

    // --- the skating rink in the west loop
    const rk = ctx.near(-36, -4, 9, { search: 6, track: 3 }) || [-36, -4];
    const rink = skatingRink(ctx, rk[0], rk[1], { rx: 10, rz: 6.5, n: 8 });
    ctx.claim(rk[0] - 5, rk[1], 7);
    ctx.claim(rk[0] + 5, rk[1], 7);
    for (const [lx, lz] of rink.lamps) if (ctx.free(lx, lz, 0.4, { track: 1.6 })) lamp(ctx, lx, lz, pools);
    for (let k = 0; k < 8; k++) {
      const a = R() * Math.PI * 2;
      const p = ctx.near(rk[0] + Math.cos(a) * 13, rk[1] + Math.sin(a) * 9, 0.6, { search: 3, track: 2.6 });
      if (!p) continue;
      const hand = person(ctx, p[0], p[1], face(p[0], p[1], rk[0], rk[1]), { wave: R() < 0.5 });
      if (hand) sparklers.push(hand);
    }

    // --- the countdown clock in the waist, between the two loops
    const ck = ctx.near(0, -5, 1.8, { search: 6, track: 2.4 }) || [0, -5];
    const clock = countdownClock(ctx, ck[0], ck[1], 0, { s: 0.9 });
    ctx.claim(ck[0], ck[1], 3.5);

    // --- street lamps round the circuit (outside), with pools of light on the snow and track
    const P = board.trackPts;
    for (let i = 0; i < P.length; i += 26) {
      const t = P[(i + 2) % P.length].clone().sub(P[(i - 2 + P.length) % P.length]).normalize();
      for (const sd of [-1, 1]) {
        const x = P[i].x - t.z * sd * (TRACK_W / 2 + 2);
        const z = P[i].z + t.x * sd * (TRACK_W / 2 + 2);
        if (ctx.free(x, z, 0.35, { track: 1.1 }) && (sd === 1 || i % 52 === 0)) {
          lamp(ctx, x, z, pools);
          ctx.claim(x, z, 1);
        }
      }
    }

    // --- townsfolk with sparklers by the grandstands and along the quay
    for (const g of this.stands) {
      const along = new THREE.Vector3(Math.cos(g.rot), 0, -Math.sin(g.rot));
      const back = new THREE.Vector3(Math.sin(g.rot), 0, Math.cos(g.rot));
      for (let k = 0; k < 6; k++) {
        const p0 = g.pos.clone().addScaledVector(along, (R() - 0.5) * (g.len + 10)).addScaledVector(back, 9 + R() * 4);
        const p = ctx.near(p0.x, p0.z, 0.6, { search: 3 });
        if (!p) continue;
        const hand = person(ctx, p[0], p[1], g.rot + Math.PI + (R() - 0.5), { wave: R() < 0.6 });
        if (hand) sparklers.push(hand);
      }
    }
    ctx.scatter(260, 0.7, (x, z) => {
      const hand = person(ctx, x, z, R() * 6.28, { wave: R() < 0.35 });
      if (hand) sparklers.push(hand);
    }, { test: (x, z) => R() < 0.25 && Math.abs(z - riverZ(x)) < 14 });

    // --- winter: snowmen, sleds, snowy pines, bare birches, bushes and rocks
    ctx.scatter(50, 1.2, (x, z) => snowman(ctx, x, z, { ry: face(x, z, 0, 60), scarf: R() < 0.5 ? T.brandRed : '#24408e' }), { test: () => R() < 0.35 });
    ctx.scatter(20, 1.2, (x, z) => sled(ctx, x, z, R() * 6.28), { test: () => R() < 0.3 });
    ctx.scatter(420, 1.4, (x, z) => (R() < 0.6 ? tree(ctx, x, z, { kind: 'pine', snow: true, s: 0.8 + R() * 0.6 }) : bareBirch(ctx, x, z, { s: 0.9 + R() * 0.4 })), {
      test: (x, z) => (ctx.infield(x, z) ? R() < 0.25 : R() < 0.7),
      track: 2.6,
    });
    ctx.scatter(160, 0.9, (x, z) => bush(ctx, x, z, { s: 0.7 + R() * 0.6, color: R() < 0.6 ? T.snow : '#dfe8f1' }));
    ctx.scatter(60, 0.8, (x, z) => rock(ctx, x, z, { s: 0.5 + R() * 0.6 }));
    // woods beyond the town
    for (let i = 0; i < 360; i++) {
      const a = R() * Math.PI * 2;
      const d = 1.25 + R() * 1.6;
      const x = Math.cos(a) * 120 * d;
      const z = -6 + Math.sin(a) * 95 * d;
      if (z > 60 && Math.abs(x) < 130) continue;
      tree(ctx, x, z, { kind: 'pine', snow: true, s: 1.2 + R() * 1.3 });
    }

    // --- the lights and the fireworks
    lightPools(ctx.scene, pools, { color: '#ffd28a', opacity: 0.24 });
    // fireworks from the quays of Fyrisån (where the town's own show goes up), the castle hill and
    // beyond the cathedral; big chunky bursts, so they read from the overview
    const quay = (x, h) => ({ x, z: riverZ(x) - rv.w / 2 - 3, h });
    const fw = new Fireworks(ctx.scene, {
      spread: 1.6,
      bead: 2.2,
      density: 1.4,
      sites: [
        quay(-100, [20, 28]),
        quay(-62, [18, 26]),
        quay(48, [18, 26]),
        quay(104, [20, 28]),
        { x: -84, z: -100, y: 5, h: [18, 26] },
        { x: -6, z: -140, h: [22, 30] },
        { x: 62, z: -118, h: [20, 28] },
        { x: 128, z: -90, h: [18, 26] },
        { x: -146, z: -84, h: [18, 26] },
      ],
    });
    for (const s of sparklers) fw.addSparkler(s.x, s.y, s.z);
    this.fireworks = fw;
    this.clockTarget ??= 75;
    this.phase ??= 'lobby';
    let shownPrev = 75;
    let cheered = false;
    ctx.updaters.push((dt) => {
      const shown = (this.clockShown = clock.set(this.clockTarget, dt));
      if (shownPrev > 0.01 && shown <= 0.01) fw.cheer(10); // midnight!
      shownPrev = shown;
      const cheering = !!this.board?.cheering;
      if (cheering && !cheered) fw.cheer(4);
      cheered = cheering;
      fw.setMode(this.phase === 'finale' && shown <= 0.01 ? 'finale' : this.phase === 'lobby' ? 'party' : 'calm');
      fw.update(dt);
    });
  }

  /** A few dark clouds drifting in front of the stars. */
  skyClouds(ctx) {
    const { R } = ctx;
    const drifting = [];
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (1.1 + (i / 6) * 0.8) + R() * 0.3;
      const d = 190 + R() * 100;
      drifting.push(cloud(ctx, Math.cos(a) * d, 55 + R() * 35, Math.sin(a) * d * 0.8 - 60, { s: 6 + R() * 5 }));
    }
    ctx.updaters.push((dt) => {
      for (const c of drifting) {
        c.position.x += dt * 0.6;
        if (c.position.x > 300) c.position.x -= 600;
      }
    });
  }
}

