// Clay scenery for the minigame arenas: the clay maps' trees, bushes, rocks and hills on the
// grass and their clouds in the sky, so an arena on open grass isn't a bare field. Static
// props are merged per material (a few draw calls); clouds are their own meshes.
import { Batch, clay } from '../world/clay/kit.js';
import { CLAY } from '../world/clay/world.js';
import { bush, cloud, hill, rock, tree } from '../world/clay/props.js';

/** A small seeded random, so an arena looks the same every time. */
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Scatter scenery over the box x0..x1 × z0..z1 wherever `free(x, z, r)` lets a prop of radius
 * r stand (keep it off the play area and out of the camera's view of it). `density` is props
 * per 100 m²; `clouds` float over the same box at a height in `cloudY`.
 */
export function addScenery(scene, { x0, x1, z0, z1, free = () => true, density = 0.8, hills = 0, clouds = 5, cloudY = [12, 19], seed = 11 } = {}) {
  const R = seeded(seed);
  const batch = new Batch();
  const ctx = { scene, T: CLAY, R, updaters: [], add: (geo, color, m) => batch.add(geo, typeof color === 'string' ? clay(color) : color, m) };
  const taken = [];
  const spot = (r) => {
    for (let k = 0; k < 24; k++) {
      const x = x0 + R() * (x1 - x0);
      const z = z0 + R() * (z1 - z0);
      if (free(x, z, r) && taken.every(([tx, tz, tr]) => (tx - x) ** 2 + (tz - z) ** 2 > (tr + r) ** 2)) {
        taken.push([x, z, r]);
        return [x, z];
      }
    }
    return null;
  };
  for (let i = 0; i < hills; i++) {
    const p = spot(10);
    if (p) hill(ctx, p[0], p[1], { r: 8 + R() * 7, h: 3 + R() * 3 });
  }
  const kinds = ['round', 'round', 'pine', 'poplar', 'apple', 'birch'];
  const n = Math.round(((x1 - x0) * (z1 - z0) * density) / 100);
  for (let i = 0; i < n; i++) {
    const roll = R();
    const kind = roll < 0.5 ? 'tree' : roll < 0.85 ? 'bush' : 'rock';
    const p = spot({ tree: 1.6, bush: 1, rock: 0.8 }[kind]);
    if (!p) continue;
    if (kind === 'tree') tree(ctx, p[0], p[1], { s: 0.85 + R() * 0.65, kind: kinds[Math.floor(R() * kinds.length)] });
    else if (kind === 'bush') bush(ctx, p[0], p[1], { s: 0.8 + R() * 0.7 });
    else rock(ctx, p[0], p[1], { s: 0.45 + R() * 0.6 });
  }
  // The arenas' shadow maps only cover the play area: the scenery needn't cast into them.
  batch.build(scene, { castShadow: false, receiveShadow: false, lab: 'mg-scenery' });
  for (let i = 0; i < clouds; i++) cloud(ctx, x0 + R() * (x1 - x0), cloudY[0] + R() * (cloudY[1] - cloudY[0]), z0 + R() * (z1 - z0), { s: 1.3 + R() * 0.9 });
}
