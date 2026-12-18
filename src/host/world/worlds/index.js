// The worlds a race can be held in. Each is loaded on demand (code + models),
// so only the chosen one is downloaded.

export const WORLDS = [
  {
    id: 'riviera',
    name: 'Riviera',
    blurb: 'Harbour front, yachts and a pastel hill village',
    colors: ['#2f6fd0', '#f2c46d', '#43c7c6'],
    load: () => import('./riviera.js'),
  },
  {
    id: 'alpine',
    name: 'Alpine',
    blurb: 'Lake, snowy peaks, chalets and a mountain railway',
    colors: ['#2a6be0', '#f6f9ff', '#3f8a3c'],
    load: () => import('./alpine.js'),
  },
  {
    id: 'uppsala',
    name: 'Uppsala',
    blurb: 'Cathedral town, river and birch woods',
    colors: ['#3f7fd1', '#d9a441', '#5f8f3a'],
    load: () => import('./uppsala.js'),
  },
];

export const DEFAULT_WORLD = 'alpine';

export function worldInfo(id) {
  return WORLDS.find((w) => w.id === id) || WORLDS.find((w) => w.id === DEFAULT_WORLD);
}

const cache = new Map();

/** Load a world's module and models; resolves to a fresh World instance ready to build. */
export async function loadWorld(id, options) {
  const info = worldInfo(id);
  let mod = cache.get(info.id);
  if (!mod) {
    mod = await info.load();
    cache.set(info.id, mod);
  }
  const world = new mod.default(options);
  world.info = info;
  await world.preload();
  return world;
}
