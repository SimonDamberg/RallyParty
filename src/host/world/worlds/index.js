// The worlds a race can be held in. Each is loaded on demand (code + models),
// so only the chosen one is downloaded.

const picture = (file) => new URL(`./pictures/${file}.jpg`, import.meta.url).href; // (from above: which way the track goes)

export const WORLDS = [
  {
    id: 'nye',
    name: 'Nyår i Uppsala',
    blurb: 'Fyrverkerier, skridskobana och nedräkning till tolvslaget',
    colors: ['#17336b', '#f7efe0', '#a5122a'],
    picture: picture('nye'),
    load: () => import('../nye/model.js'),
  },
  {
    id: 'meadow',
    name: 'Ängen',
    blurb: 'En bondgård i lera som svävar bland molnen',
    colors: ['#74c24c', '#c9473d', '#f4e7d3'],
    picture: picture('meadow'),
    load: () => import('./meadow.js'),
  },
  {
    id: 'bay',
    name: 'Bukten',
    blurb: 'En ö i lera med stränder, fyr och båtar',
    colors: ['#4fb3e3', '#efd29c', '#e0503f'],
    picture: picture('bay'),
    load: () => import('./bay.js'),
  },
  {
    id: 'frost',
    name: 'Frost',
    blurb: 'En snötäckt dal i lera med berg och en frusen sjö',
    colors: ['#f3f6fa', '#4b86c7', '#2f7a55'],
    picture: picture('frost'),
    load: () => import('./frost.js'),
  },
];

/** The one the big screen opens on. */
export const DEFAULT_WORLD = 'nye';

export function worldInfo(id) {
  return WORLDS.find((w) => w.id === id) || WORLDS.find((w) => w.id === DEFAULT_WORLD);
}

/**
 * The New Year's Eve map comes in several looks: the same town and circuit, drawn another way
 * (see ../nye/). The first is the one it is raced in, open another with ?world=nye&look=film;
 * ?looks flips between them live.
 */
export const NYE_LOOKS = [
  { id: 'model', name: 'Modellstad', blurb: 'Handbyggd på ett bord, sedd genom en närbildslins', swatch: ['#17336b', '#f7efe0', '#a5122a'], load: () => import('../nye/model.js') },
  { id: 'film', name: 'Blå timmen', blurb: 'En ruta ur en animerad film', swatch: ['#2a4a98', '#f0948a', '#ffd79a'], load: () => import('../nye/film.js') },
  { id: 'poster', name: 'Affisch', blurb: 'En reseaffisch tryckt i tio färger', swatch: ['#16224a', '#fae0a6', '#c8342f'], load: () => import('../nye/poster.js') },
  { id: 'ginger', name: 'Pepparkaka', blurb: 'Hela stan bakad och glaserad', swatch: ['#643284', '#f49ab0', '#8a4a24'], load: () => import('../nye/ginger.js') },
  { id: 'clay', name: 'Lera', blurb: 'Som den byggdes först, i modellera', swatch: ['#3b3566', '#8f86c4', '#f4ead2'], load: () => import('./nye.js') },
];
const lookParam = () => new URLSearchParams(globalThis.location?.search || '').get('look');

const cache = new Map();

/** Load a world's module and models; resolves to a fresh World instance ready to build. */
export async function loadWorld(id, options) {
  const info = worldInfo(id);
  const wanted = options?.style ?? lookParam();
  const look = info.id === 'nye' && (NYE_LOOKS.find((l) => l.id === wanted) || NYE_LOOKS[0]);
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
