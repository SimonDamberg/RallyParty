// The colours of the New Year's Eve town, and the year it is counting down to.

/** The year the clock counts down to. */
export const NEW_YEAR = (() => {
  const d = new Date();
  return d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear();
})();

/** Every colour the town needs. A look changes what it likes. */
export const PALETTE = {
  year: NEW_YEAR,
  brand: '#830017',
  gold: '#eeb54c',
  // the ground and the snow on everything
  snow: '#eef2f9',
  snowWorn: '#cdd5e2',
  ice: '#cfe6f5',
  // buildings
  walls: ['#d8a24c', '#a6442f', '#e8d6b0', '#c9836a', '#8da48f', '#d9bb8c', '#8097ad', '#bb5a40'],
  roofs: ['#4b4453', '#6c3b35', '#3a4650', '#584149'],
  trim: '#f1e7d4',
  plinth: '#746e78',
  stone: '#8f8995',
  stoneLight: '#d2c9bb',
  brick: '#a9573f',
  brickDark: '#8c4433',
  copper: '#5d9b8a',
  spire: '#46605f',
  castle: '#de9c82',
  timberRed: '#9c3024',
  doors: ['#7a1f24', '#2f4a5c', '#3f5a46', '#5a3a2a'],
  shops: ['#7a1f2a', '#2f4f5f', '#3d5b47', '#5a3546', '#8a5a2a'],
  awnings: [['#9c1f2c', '#f3e8d4'], ['#2f5a6b', '#f3e8d4'], ['#3f6a4c', '#f3e8d4'], ['#c98a2f', '#f6ecd8']],
  canopy: ['#8c1524', '#f3e8d4'],
  garage: '#c98468',
  teams: ['#a5122a', '#e2782c', '#2f63c8', '#2f9a62', '#7a4bc0', '#22a39a'],
  wood: '#8d6547',
  woodLight: '#bd9062',
  woodDark: '#5b4131',
  iron: '#262730',
  boats: ['#7a2f2a', '#2f5a6b', '#c9a45a', '#3f6a4c'],
  // plants
  fir: '#2f6b53',
  firDark: '#1f4b40',
  hedge: '#2d5c47',
  bark: '#54403a',
  // lights
  lampGlow: '#ffdc94',
  bulb: '#ffe2a4',
  flame: '#ffb050',
  treeBulbs: ['#ffe6a8', '#ffe6a8', '#ffd27a'],
  baubles: ['#b3122e', '#e8b24a', '#f3e8d4'],
  // people
  coats: ['#8f2430', '#2f4f7a', '#c98a35', '#3f6a55', '#6a4468', '#c4593a', '#5a6a80', '#e2c48a'],
  scarves: ['#f3e8d4', '#d9a441', '#a5122a', '#3f7f8f'],
  trousers: '#34323e',
  skin: ['#f1cba9', '#e2ab84', '#b97c54', '#8a5a3c', '#ffe1c6'],
  wares: ['#c0392b', '#e0a63a', '#4c7f6a', '#d98a5a', '#7a5a9a', '#f0e0c0', '#3f7f9a'],
  // the drawn pictures
  room: ['#ffe9b0', '#f7b45c', '#c8702f'],
  curtain: 'rgba(255,240,208,.72)',
  curtain2: 'rgba(214,96,60,.62)',
  lampshade: '#fff4d4',
  deep: '#4a2a22',
  star: ['#fff3c8', '#ffc65a'],
  roomTree: '#2e5a3c',
  glass: ['#31456f', '#1a2543', 'rgba(150,170,215,.18)'],
  shelf: '#7a4a2c',
  bread: ['#d18a45', '#b8692e', '#e6ab66', '#9a5526'],
  goods: ['#b32a35', '#2f6f86', '#e0a63a', '#4f8a5f', '#8a5a9a', '#f1e4c8', '#c9623a'],
  flowers: ['#d8455a', '#f4e6d8', '#e89ab0', '#c0392b'],
  cakes: ['#e9a9a0', '#f1dcae', '#8a5236', '#c9d7a4'],
  clockFace: '#fff3d6',
  ink: '#2b2430',
  doorWood: '#6a3f28',
  glassArt: ['#ffd27a', '#ff9a4c', '#f3603f', '#ffe6b0', '#5f9fc0', '#ffb861'],
  louvre: '#3d3038',
  signInk: '#fff3dc',
  signBoard: '#3a2028',
  signGold: '#f4cf83',
  litWindows: ['win0', 'win1', 'win2', 'win3', 'win0', 'win4', 'win2', 'win5'],
  // the spaces: [plate, symbol]
  pads: {
    start: ['#fff6e6', '#2a2229'],
    boost: ['#2f9a5b', '#fff6e6'],
    penalty: ['#d63a34', '#fff6e6'],
    radio: ['#3a78d0', '#fff6e6'],
    hazard: ['#f2b52c', '#33241a'],
    drs: ['#1fa396', '#fff6e6'],
    quiz: ['#8558c8', '#fff6e6'],
  },
  padRing: '#e9b75a',
  padBase: '#4a4550',
  kerb: ['#96142a', '#f6ead6'],
};
