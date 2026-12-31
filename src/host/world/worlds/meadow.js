// Meadow (clay): a farm island floating in the sky. A red barn, silo and
// windmill at the back, ploughed fields, sheep in a paddock, a duck pond in
// the infield, orchards and cottages, hot-air balloons and little floating
// islets around it, and a sea of clouds below.
import { ClayWorld } from '../clay/world.js';
import { balloon, barn, bunting, bush, field, fence, flowers, haybale, hill, house, islet, pond, rock, sheep, silo, tree, tuft, windmill } from '../clay/props.js';

export default class MeadowWorld extends ClayWorld {
  static id = 'meadow';
  static layoutId = 'meadow';
  static ground = 'float';
  static seed = 11;

  ads = ['RALLYPARTY', 'ÄNGENS GP', 'GRAND PRIX', 'FÄRSK MJÖLK', 'GASEN I BOTTEN', 'HÖ HÖ HÖ', 'DEPÅSTOPP', 'SNABBASTE VARV'];

  populate(ctx) {
    const { R, island: I } = ctx;
    const back = I.cz - I.b; // the far edge
    // --- gentle hills in the corners
    for (const [hx, hz, r, h] of [
      [I.cx - I.a + 15, back + 16, 9, 3.2],
      [I.cx + I.a - 15, back + 15, 10, 3.6],
      [I.cx + I.a - 11, I.cz + 6, 7, 2.2],
      [I.cx - I.a + 13, I.cz + I.b - 20, 7, 2.2],
    ]) {
      const p = ctx.near(hx, hz, r * 0.85, { search: 9 });
      if (p) hill(ctx, p[0], p[1], { r, h, color: '#6fbd48' });
    }
    // --- the farm, behind the top straight
    const farm = ctx.near(-6, back + 13, 6.5, { search: 16 });
    if (farm) {
      barn(ctx, farm[0], farm[1], 0.08);
      for (let i = 0; i < 5; i++) {
        const p = ctx.near(farm[0] + 6 + R() * 4, farm[1] + 4 + R() * 3, 0.9, { search: 6 });
        if (p) haybale(ctx, p[0], p[1], { ry: R() * 3 });
      }
    }
    const s = ctx.near(7, back + 12, 2, { search: 10 });
    if (s) silo(ctx, s[0], s[1], { h: 7.5 });
    const mill = ctx.near(-28, back + 13, 3.2, { search: 14 });
    if (mill) windmill(ctx, mill[0], mill[1], 0.25);
    for (const [fx, fz, rot] of [
      [24, back + 12, 0.05],
      [42, back + 15, -0.15],
      [-46, back + 15, 0.2],
    ]) {
      const p = ctx.near(fx, fz, 6.2, { search: 10 });
      if (p) field(ctx, p[0], p[1], rot, { w: 11, d: 7.5 });
    }

    // --- a duck pond in the middle of the infield
    const pd = ctx.near(1, 9, 7.5, { search: 10, track: 3 });
    if (pd) pond(ctx, pd[0], pd[1], { rx: 6.5, rz: 4.2, ry: 0.15, lilies: 5 });

    // --- a sheep paddock between the horseshoe and the top straight
    const pad = ctx.near(10, -25, 7, { search: 12, track: 2.5 });
    if (pad) {
      const [px, pz] = pad;
      fence(ctx, [
        [px - 7, pz - 3.5],
        [px + 7, pz - 3.5],
        [px + 7, pz + 3.5],
        [px - 7, pz + 3.5],
        [px - 7, pz - 3.5],
      ]);
      for (let i = 0; i < 6; i++) sheep(ctx, px - 5.5 + R() * 11, pz - 2.2 + R() * 4.4, { ry: R() * 6.28, s: 0.9 + R() * 0.2 });
    }
    // more sheep wandering about outside the track
    ctx.scatter(40, 1, (x, z) => sheep(ctx, x, z, { ry: R() * 6.28 }), { test: (x, z) => !ctx.infield(x, z) && R() < 0.5 });

    // --- cottages on the east and west sides
    for (const [hx, hz] of [
      [I.cx + I.a - 12, -6],
      [I.cx + I.a - 10, 12],
      [I.cx + I.a - 14, -30],
      [I.cx - I.a + 10, 26],
      [I.cx - I.a + 9, -42],
      [26, back + 26],
    ]) {
      const p = ctx.near(hx, hz, 3, { search: 10 });
      if (p) house(ctx, p[0], p[1], Math.atan2(-p[0] + I.cx, -p[1] + I.cz) + (R() - 0.5) * 0.6, { w: 3 + R(), d: 2.6, h: 2 + R() * 0.6 });
    }

    // --- orchards and woods
    for (const [ox, oz] of [
      [I.cx + I.a - 8, -18],
      [I.cx - I.a + 8, -20],
    ]) {
      for (let i = 0; i < 9; i++) {
        const p = ctx.near(ox + (i % 3) * 3.6 - 3.6, oz + Math.floor(i / 3) * 3.6 - 3.6, 1.4, { search: 3 });
        if (p) tree(ctx, p[0], p[1], { kind: 'apple', s: 0.85 + R() * 0.2 });
      }
    }
    ctx.scatter(260, 1.5, (x, z) => tree(ctx, x, z, { kind: R() < 0.2 ? 'poplar' : R() < 0.15 ? 'birch' : 'round', s: 0.85 + R() * 0.45 }), {
      test: (x, z) => (ctx.infield(x, z) ? R() < 0.25 : true),
      track: 2.6,
    });
    ctx.scatter(260, 0.8, (x, z) => bush(ctx, x, z, { s: 0.8 + R() * 0.5 }));
    ctx.scatter(120, 0.7, (x, z) => rock(ctx, x, z, { s: 0.5 + R() * 0.6 }), { test: () => R() < 0.6 });
    ctx.scatter(420, 0.7, (x, z) => flowers(ctx, x, z, { n: 4 + Math.floor(R() * 4) }), { track: 1.2, claim: false });
    ctx.scatter(500, 0.3, (x, z) => tuft(ctx, x, z, { s: 0.8 + R() * 0.6 }), { track: 1, claim: false });

    // --- bunting by the start
    const st = ctx.board.nodes[0];
    const out = ctx.board._startOutward();
    const a = st.pos.clone().addScaledVector(st.dir, -12).addScaledVector(out, -6.2);
    const b = st.pos.clone().addScaledVector(st.dir, -26).addScaledVector(out, -6.2);
    if (ctx.free(a.x, a.z, 0.5, { track: 0.6 }) && ctx.free(b.x, b.z, 0.5, { track: 0.6 })) bunting(ctx, a.x, a.z, b.x, b.z);

    // --- the sky: balloons and floating islets
    balloon(ctx, I.cx - I.a - 18, 26, -30, { s: 2.2 });
    balloon(ctx, I.cx + I.a + 22, 32, -55, { s: 2.6 });
    balloon(ctx, 30, 40, back - 70, { s: 3 });
    islet(ctx, I.cx - I.a - 40, -6, -70, { r: 7, trees: 2 });
    islet(ctx, I.cx + I.a + 36, -12, -20, { r: 5, trees: 1, kind: 'poplar' });
    islet(ctx, -10, -18, back - 60, { r: 9, trees: 3 });
    islet(ctx, I.cx + I.a + 30, 4, back - 40, { r: 4, trees: 1 });
  }
}
