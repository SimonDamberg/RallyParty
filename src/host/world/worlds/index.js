// The worlds a race can be held in. Each is loaded on demand (code + models),
// so only the chosen one is downloaded.

export const WORLDS = [
  // the clay maps, each with its own circuit
  {
    id: 'meadow',
    name: 'Meadow',
    blurb: 'Clay farm island floating in the sky',
    colors: ['#74c24c', '#c9473d', '#f4e7d3'],
    load: () => import('./meadow.js'),
  },
  {
    id: 'bay',
    name: 'Bay',
    blurb: 'Clay island with beaches, a lighthouse and boats',
    colors: ['#4fb3e3', '#efd29c', '#e0503f'],
    load: () => import('./bay.js'),
  },
  {
    id: 'frost',
    name: 'Frost',
    blurb: 'Clay snow valley with mountains and a frozen lake',
    colors: ['#f3f6fa', '#4b86c7', '#2f7a55'],
    load: () => import('./frost.js'),
  },
  {
    id: 'nye',
    name: 'Uppsala NYE',
    blurb: "New Year's Eve in clay Uppsala: fireworks and a countdown to midnight",
    colors: ['#1b2148', '#ffcf73', '#ff4f6d'],
    load: () => import('./nye.js'),
  },
  // the original worlds (classic circuit)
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

export const DEFAULT_WORLD = 'meadow';

export function worldInfo(id) {
  return WORLDS.find((w) => w.id === id) || WORLDS.find((w) => w.id === DEFAULT_WORLD);
}

/**
 * Other looks for the New Year's Eve map, up for a vote: the same town and circuit, drawn four
 * ways (see ../nye/). Open one with ?world=nye&look=film; ?looks flips between them live.
 */
export const NYE_LOOKS = [
  { id: 'film', name: 'Blue Hour', blurb: 'A frame from an animated film', swatch: ['#2a4a98', '#f0948a', '#ffd79a'], load: () => import('../nye/film.js') },
  { id: 'model', name: 'Model Town', blurb: 'Handmade on a table, seen through a close-up lens', swatch: ['#17336b', '#f7efe0', '#a5122a'], load: () => import('../nye/model.js') },
  { id: 'poster', name: 'Screen Print', blurb: 'A travel poster printed in ten inks', swatch: ['#16224a', '#fae0a6', '#c8342f'], load: () => import('../nye/poster.js') },
  { id: 'ginger', name: 'Gingerbread', blurb: 'The whole town baked and iced', swatch: ['#643284', '#f49ab0', '#8a4a24'], load: () => import('../nye/ginger.js') },
];
const lookParam = () => new URLSearchParams(globalThis.location?.search || '').get('look');

const cache = new Map();

/** Load a world's module and models; resolves to a fresh World instance ready to build. */
export async function loadWorld(id, options) {
  const info = worldInfo(id);
  const look = info.id === 'nye' && NYE_LOOKS.find((l) => l.id === (options?.style ?? lookParam()));
  const key = look ? `${info.id}/${look.id}` : info.id;
  let mod = cache.get(key);
  if (!mod) {
    mod = await (look || info).load();
    cache.set(key, mod);
  }
  const world = new mod.default(options);
  world.info = info;
  await world.preload();
  return world;
}
