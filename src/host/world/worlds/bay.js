// Bay (clay): an island in a turquoise sea. A sandy beach all round with
// striped huts, umbrellas and sandcastles, palms, a red and white lighthouse
// on the point, a wooden pier out past the pier loop, a row of pastel
// harbour houses at the back, and sailing boats bobbing offshore.
import { ClayWorld } from '../clay/world.js';
import { beachHut, boat, bush, flowers, hill, house, lighthouse, pier, rock, sandcastle, tree, tuft, umbrella } from '../clay/props.js';

export default class BayWorld extends ClayWorld {
  static id = 'bay';
  static layoutId = 'bay';
  static ground = 'sea';
  static seed = 23;
  static palette = {
    grass: '#7cc650',
    leaves: ['#4fae4a', '#6cc24e', '#3f9a4a', '#9bcb48'],
    walls: ['#f6e7d3', '#f7c9b0', '#cfe6ee', '#f6dc8e', '#d8efd0'],
    roofs: ['#e0503f', '#3f8fd0', '#f0a23c', '#2fb3a8', '#e57aa5'],
    awning: ['#2fb3a8', '#f4ede1'],
    standTrim: '#2fb3a8',
  };

  ads = ['RALLYPARTY', 'BUKTENS GP', 'GRAND PRIX', 'SALTA BAD', 'GASEN I BOTTEN', 'MJUKGLASS', 'DEPÅSTOPP', 'SNABBASTE VARV'];

  populate(ctx) {
    const { R, T, island: I } = ctx;
    const B = this.beach;
    const sea = this.seaLevel;
    // --- the lighthouse on the north-west point
    const lh = ctx.near(I.cx - I.a + 9, I.cz - I.b + 9, 3.2, { search: 14 });
    if (lh) lighthouse(ctx, lh[0], lh[1]);

    // --- harbour houses along the back
    let placed = 0;
    for (let x = I.cx - I.a * 0.55; x < I.cx + I.a * 0.7 && placed < 9; x += 6.5) {
      const p = ctx.near(x, I.cz - I.b + 8, 2.8, { search: 4 });
      if (!p) continue;
      house(ctx, p[0], p[1], 0, { w: 3.6, d: 3, h: 2.4 + R() * 1.4, chimney: R() < 0.4 });
      placed++;
    }
    // and a few more dotted around
    ctx.scatter(30, 2.6, (x, z) => house(ctx, x, z, (R() - 0.5) * 1.2, { w: 3.2, d: 2.8, h: 2.2 + R() }), { test: (x, z) => !ctx.infield(x, z) && R() < 0.35 });

    // --- the beach: huts in a row along the front, umbrellas, castles, rocks
    const ringPts = (n, k) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        const th = (i / n) * Math.PI * 2;
        const c = Math.cos(th);
        const s = Math.sin(th);
        out.push([B.cx + (B.a - k) * Math.sign(c) * Math.abs(c) ** (2 / B.n), B.cz + (B.b - k) * Math.sign(s) * Math.abs(s) ** (2 / B.n)]);
      }
      return out;
    };
    const huts = ringPts(90, 3.6);
    huts.forEach(([x, z], i) => {
      if (z < I.cz + I.b * 0.45 || i % 3 || !ctx.onBeach(x, z, 1.2)) return;
      ctx.claim(x, z, 1.4);
      beachHut(ctx, x, z, Math.atan2(x - I.cx, z - I.cz), {});
    });
    for (const [x, z] of ringPts(140, 3.3)) {
      if (R() < 0.55 || !ctx.onBeach(x, z, 1.2)) continue;
      ctx.claim(x, z, 1.3);
      const r = R();
      if (r < 0.55) umbrella(ctx, x, z);
      else if (r < 0.7) sandcastle(ctx, x, z, { s: 0.8 });
      else rock(ctx, x, z, { s: 0.7 + R() * 0.8 });
    }

    // --- the pier, out from the west beach
    const pz = -8;
    const px0 = B.cx - B.a * 0.98;
    pier(ctx, px0 + 2, pz, px0 - 24, pz, { y: -0.35, w: 2.6, post: sea - 2 });
    boat(ctx, px0 - 18, pz + 3.2, { ry: 0.1, sail: false, y: sea + 0.05 });

    // --- boats out at sea
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + R() * 0.4;
      const d = 1.18 + R() * 0.3;
      const x = B.cx + Math.cos(a) * B.a * d;
      const z = B.cz + Math.sin(a) * B.b * d;
      if (z > B.cz + B.b * 0.9) continue; // keep the front of the overview clear
      boat(ctx, x, z, { ry: R() * 6.28, sail: R() < 0.7, s: 1.2 + R() * 0.5, y: sea + 0.05 });
    }
    // little sandy islets with a palm or two
    for (const [x, z, r] of [
      [B.cx - B.a - 26, B.cz - 30, 6],
      [B.cx + B.a + 24, B.cz - 46, 5],
      [B.cx + 20, B.cz - B.b - 34, 7],
      [B.cx - 50, B.cz - B.b - 26, 4],
    ]) {
      hill(ctx, x, z, { r, h: 1.6, color: T.sand, y: sea });
      for (let k = 0; k < (r > 5 ? 2 : 1); k++) tree(ctx, x + (R() - 0.5) * r * 0.5, z + (R() - 0.5) * r * 0.5, { kind: 'palm', s: 0.9 + R() * 0.3 });
    }

    // --- palms, bushes and flowers on the island
    ctx.scatter(240, 1.5, (x, z) => tree(ctx, x, z, { kind: R() < 0.7 ? 'palm' : 'round', s: 0.9 + R() * 0.4 }), {
      test: (x, z) => (ctx.infield(x, z) ? R() < 0.3 : true),
      track: 2.6,
    });
    ctx.scatter(200, 0.8, (x, z) => bush(ctx, x, z, { s: 0.7 + R() * 0.5 }));
    ctx.scatter(80, 0.7, (x, z) => rock(ctx, x, z, { s: 0.5 + R() * 0.7 }));
    ctx.scatter(300, 0.7, (x, z) => flowers(ctx, x, z, { n: 4 + Math.floor(R() * 3), colors: ['#fbf8f2', '#e57aa5', '#f0a23c', '#e0503f'] }), { track: 1.2, claim: false });
    ctx.scatter(400, 0.3, (x, z) => tuft(ctx, x, z, { s: 0.8 + R() * 0.6 }), { track: 1, claim: false });
  }
}
