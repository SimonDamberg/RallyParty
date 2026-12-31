// The worlds a race can be held in. Each is loaded on demand (code + models),
// so only the chosen one is downloaded.

export const WORLDS = [
  // the clay maps, each with its own circuit
  {
    id: 'meadow',
    name: 'Ängen',
    blurb: 'En bondgård i lera som svävar bland molnen',
    colors: ['#74c24c', '#c9473d', '#f4e7d3'],
    load: () => import('./meadow.js'),
  },
  {
    id: 'bay',
    name: 'Bukten',
    blurb: 'En ö i lera med stränder, fyr och båtar',
    colors: ['#4fb3e3', '#efd29c', '#e0503f'],
    load: () => import('./bay.js'),
  },
  {
    id: 'frost',
    name: 'Frost',
    blurb: 'En snötäckt dal i lera med berg och en frusen sjö',
    colors: ['#f3f6fa', '#4b86c7', '#2f7a55'],
    load: () => import('./frost.js'),
  },
  {
    id: 'nye',
    name: 'Nyår i Uppsala',
    blurb: 'Nyårsafton i ett handbyggt litet Uppsala: fyrverkerier och nedräkning till tolvslaget',
    colors: ['#17336b', '#f7efe0', '#a5122a'],
    load: () => import('../nye/model.js'),
  },
  // the original worlds (classic circuit)
  {
    id: 'riviera',
    name: 'Rivieran',
    blurb: 'Hamn med lyxbåtar och en pastellfärgad by på kullen',
    colors: ['#2f6fd0', '#f2c46d', '#43c7c6'],
    load: () => import('./riviera.js'),
  },
  {
    id: 'alpine',
    name: 'Alperna',
    blurb: 'Sjö, snöiga toppar, alphyddor och en bergsbana',
    colors: ['#2a6be0', '#f6f9ff', '#3f8a3c'],
    load: () => import('./alpine.js'),
  },
  {
    id: 'uppsala',
    name: 'Uppsala',
    blurb: 'Domkyrkan, ån och björkskogen',
    colors: ['#3f7fd1', '#d9a441', '#5f8f3a'],
    load: () => import('./uppsala.js'),
  },
];

export const DEFAULT_WORLD = 'meadow';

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
