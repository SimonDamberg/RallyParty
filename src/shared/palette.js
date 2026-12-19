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
