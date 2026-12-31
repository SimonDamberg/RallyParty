// Frost (clay): a snowy valley ringed by big clay mountains. Snowy pines,
// log cabins with smoking chimneys, snowmen and igloos, a frozen lake with
// penguins in the infield, and a forest that runs on into the distance.
import * as THREE from 'three';
import { ClayWorld, CLAY_LOOK } from '../clay/world.js';
import { M, bush, cabin, igloo, mountain, penguin, pond, rock, sled, snowman, tree } from '../clay/props.js';

export default class FrostWorld extends ClayWorld {
  static id = 'frost';
  static layoutId = 'frost';
  static ground = 'valley';
  static seed = 37;
  static look = {
    ...CLAY_LOOK,
    sunElev: 38,
    sunIntensity: 2.4,
    sunColor: '#fff0e0',
    hemiSky: '#e3f0ff',
    hemiGround: '#a9b4c6',
    hemiIntensity: 1.05,
    exposure: 0.98,
    skyTop: '#5aa6e0',
    skyHorizon: '#eaf3fb',
    skyBottom: '#dbe9f4',
    fogColor: '#e3edf6',
    fogNear: 220,
    fogFar: 900,
    camLobby: 1.8,
  };
  static palette = {
    grass: '#f3f6fa',
    lip: '#e8eef5',
    track: '#6f6c72',
    pitLane: '#86838a',
    leaves: ['#2f7a55', '#3b8a5c', '#2a6c4f', '#46966a'],
    trunk: '#7d5639',
    rock: '#9aa3ae',
    mountain: '#8f97a8',
    walls: ['#a8683f', '#9a5c38', '#b77a4c', '#8b5233'],
    roofs: ['#d6533f', '#4b86c7', '#3f8a5c', '#8a63b8'],
    stand: '#eef2f6',
    awning: ['#4b86c7', '#f4ede1'],
    standTrim: '#4b86c7',
    cloud: '#ffffff',
  };

  ads = ['RALLYPARTY', 'FROST GP', 'GRAND PRIX', 'VARM CHOKLAD', 'GASEN I BOTTEN', 'DUBBDÄCK', 'DEPÅSTOPP', 'SNABBASTE VARV'];

  groundColors() {
    return [this.T.grass, 'rgba(255,255,255,.75)', 'rgba(160,185,215,.22)'];
  }

  populate(ctx) {
    const { R, T, island: I } = ctx;
    // --- mountains all round the valley (big at the back, smaller at the sides)
    const ring = [
      [-260, -300, 120, 150],
      [-90, -330, 100, 175],
      [90, -310, 115, 160],
      [260, -280, 110, 140],
      [-200, -190, 60, 85],
      [10, -210, 70, 90],
      [200, -170, 65, 80],
      [-330, -60, 90, 110],
      [340, -40, 95, 115],
      [-300, 140, 80, 90],
      [320, 160, 85, 95],
      [-120, -150, 34, 44],
      [130, -140, 30, 40],
      // nearer, so they show from the overview camera
      [-100, -112, 40, 50],
      [-22, -124, 46, 62],
      [64, -114, 40, 52],
      [150, -92, 38, 46],
      [-165, -78, 38, 46],
      [-190, -30, 40, 52],
      [200, 20, 38, 48],
    ];
    for (const [x, z, r, h] of ring) mountain(ctx, x, z, { r, h, snow: h > 60 ? 0.42 : 0.5 });

    // --- the frozen lake in the infield, with penguins
    const lk = ctx.near(0, -14, 10, { search: 10, track: 2.5 });
    if (lk) {
      pond(ctx, lk[0], lk[1], { rx: 15, rz: 7.5, ice: true, shore: '#e3ebf3' });
      for (let i = 0; i < 9; i++) {
        const a = R() * Math.PI * 2;
        const d = 0.3 + R() * 0.6;
        penguin(ctx, lk[0] + Math.cos(a) * 15 * d, lk[1] + Math.sin(a) * 7.5 * d, { ry: R() * 6.28, s: 0.9 + R() * 0.3 });
      }
      ctx.claim(lk[0] - 9, lk[1], 8);
      ctx.claim(lk[0] + 9, lk[1], 8);
    }

    // --- cabins with smoking chimneys
    for (const [hx, hz] of [
      [-30, -54],
      [-12, -58],
      [34, -52],
      [I.cx + 70, -10],
      [I.cx - 72, 6],
      [-36, 46],
      [44, 44],
      [70, 32],
    ]) {
      const p = ctx.near(hx, hz, 3.2, { search: 10 });
      if (p) cabin(ctx, p[0], p[1], Math.atan2(-p[0], -p[1]) + (R() - 0.5) * 0.5, { s: 1 + R() * 0.2 });
    }
    // --- snowmen, igloos and sleds
    for (let i = 0; i < 2; i++) {
      const p = ctx.near((R() - 0.5) * 120, -50 - R() * 14, 3, { search: 14 });
      if (p) igloo(ctx, p[0], p[1], Math.atan2(-p[0], -p[1]), { s: 0.9 });
    }
    ctx.scatter(60, 1.2, (x, z) => snowman(ctx, x, z, { ry: Math.atan2(-x, 60 - z) + (R() - 0.5) * 0.6, scarf: R() < 0.5 ? T.brandRed : '#4b86c7' }), { test: () => R() < 0.3 });
    ctx.scatter(30, 1.2, (x, z) => sled(ctx, x, z, R() * 6.28), { test: () => R() < 0.3 });

    // --- snowy pine forests, thick outside, thin in the infield
    ctx.scatter(700, 1.5, (x, z) => tree(ctx, x, z, { kind: 'pine', snow: true, s: 0.85 + R() * 0.6 }), {
      test: (x, z) => (ctx.infield(x, z) ? R() < 0.2 : true),
      track: 2.6,
    });
    ctx.scatter(220, 0.9, (x, z) => bush(ctx, x, z, { s: 0.8 + R() * 0.6, color: R() < 0.6 ? T.snow : '#dfe8f1' }));
    ctx.scatter(120, 0.8, (x, z) => {
      rock(ctx, x, z, { s: 0.6 + R() * 0.7 });
      ctx.add(capGeo(), T.snow, M(x, 0.55 + 0.1, z, { s: 0.6 + R() * 0.3, sy: 0.25 }));
    });

    // --- forests and hills in the distance, beyond the valley floor
    for (let i = 0; i < 520; i++) {
      const a = R() * Math.PI * 2;
      const d = 1.1 + R() * 1.6;
      const x = Math.cos(a) * I.a * d;
      const z = I.cz + Math.sin(a) * I.b * d;
      if (z > 60 && Math.abs(x) < 120) continue;
      tree(ctx, x, z, { kind: 'pine', snow: true, s: 1.2 + R() * 1.4 });
    }
  }
}

let cap = null;
/** A little cap of snow (on top of rocks). */
function capGeo() {
  return (cap ||= new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2));
}
