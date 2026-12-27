// RallyParty design palette, built around the brand burgundy #830017.
//
//  brand   – burgundy ramp. 600 is the brand color; 500 is the lively "hover/glow" step.
//  carbon  – warm near-blacks with a hint of burgundy. All UI surfaces live here.
//  ivory   – warm off-white text on carbon (contrast vs carbon-900 ≈ 17:1, vs brand-600 ≈ 9.4:1).
//  gold    – championship accent: trophies, coins, the main call-to-action.
//  flags   – semantic colors borrowed from race flags (green = good, red = bad,
//            blue = information / team radio, yellow = hazard).
//  space   – the two board spaces that aren't flags: DRS zones (teal) and Anna's quiz (violet).
//
// The same values are exposed to CSS as custom properties (see styles.css).

export const palette = {
  brand: {
    50: '#FCEEF0',
    100: '#F7D5DA',
    200: '#EDA6B1',
    300: '#DE6F82',
    400: '#C93A54',
    500: '#A8102E',
    600: '#830017', // brand
    700: '#6A0013',
    800: '#4F000E',
    900: '#33000A',
  },
  carbon: {
    950: '#0D090A',
    900: '#150F11',
    800: '#1E1619',
    700: '#2A2024',
    600: '#3A2D32',
    500: '#54454B',
    400: '#7D6E74',
    300: '#A99CA1',
    200: '#D3CACD',
  },
  ivory: '#F6F1EC',
  gold: {
    300: '#F6D88E',
    400: '#EEC064',
    500: '#D9A23A',
    600: '#B07F1E',
  },
  flag: {
    green: '#22B573',
    red: '#E5333F',
    blue: '#3B82F6',
    yellow: '#FFC21A',
  },
  space: {
    drs: '#12B5A6',
    quiz: '#8B5CF6',
  },
};

export const BRAND = palette.brand[600];

/** The two roads at a fork, the racing line and the pit lane: their arrows and signs on the board, and their buttons on the phone. */
export const WAYS = [palette.gold[300], palette.space.drs];

/** Letters on this colour (#rrggbb): dark ones where it looks light, white ones where it looks dark. */
export function inkOn(color, light = '#fffaf0', dark = '#2b2126') {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.21 * r + 0.72 * g + 0.07 * b > 0.36 ? dark : light;
}

/** This colour (#rrggbb) to write with on our dark cards: the same hue, lighter, if it would sink into them. */
export function onDark(color) {
  const from = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const max = Math.max(...from);
  const min = Math.min(...from);
  const looks = ([r, g, b]) => 0.21 * r ** 2.2 + 0.72 * g ** 2.2 + 0.07 * b ** 2.2;
  // (hue and saturation stay, only the lightness goes up)
  let l = (max + min) / 2;
  const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  const at = () => from.map((v) => l + (max === min ? 0 : (v - (max + min) / 2) / (max - min)) * sat * (1 - Math.abs(2 * l - 1)));
  let c = from;
  while (l < 0.97 && looks(c) < 0.36) {
    l += 0.02;
    c = at();
  }
  return `#${c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
}
