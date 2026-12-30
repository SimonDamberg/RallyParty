import { palette } from './palette.js';

export const MAX_PLAYERS = 6;
/** What every driver starts a race with. */
export const START_COINS = 10;

/** Car paint options. Each driver's main paint color must be unique in a room. */
export const CAR_COLORS = [
  { name: 'Burgundy', hex: '#830017' },
  { name: 'Papaya', hex: '#FF7A1A' },
  { name: 'Racing Blue', hex: '#1E5BFF' },
  { name: 'Emerald', hex: '#00A86B' },
  { name: 'Sunburst', hex: '#FFD000' },
  { name: 'Teal', hex: '#00C2B2' },
  { name: 'Violet', hex: '#7B3FE4' },
  { name: 'Hot Pink', hex: '#FF4FA3' },
  { name: 'Silver', hex: '#D9DDE3' },
  { name: 'Carbon', hex: '#1F1F24' },
];

/** Accent (wings, livery details) and helmet colors: paints plus gold and ivory. */
export const ACCENT_COLORS = [
  ...CAR_COLORS,
  { name: 'Gold', hex: palette.gold[500] },
  { name: 'Ivory', hex: palette.ivory },
];

export const LIVERIES = [
  { id: 'solid', name: 'Solid' },
  { id: 'stripe', name: 'Stripe' },
  { id: 'split', name: 'Two-tone' },
  { id: 'arrow', name: 'Arrow' },
  { id: 'surf', name: 'Surf' },
];

/**
 * Vehicle types a driver can pick in the garage. `tabs` are the garage tabs shown for the
 * type, `liveries` the styles it supports (first = default) and `accent` what the accent
 * colour paints on it.
 */
export const VEHICLES = [
  { id: 'f1', name: 'Formula car', accent: 'Accent', liveries: ['solid', 'stripe', 'split', 'arrow'], tabs: ['paint', 'accent', 'livery', 'number', 'tyre', 'helmet'] },
  { id: 'van', name: 'Camper van', accent: 'Roof', liveries: ['split', 'solid', 'stripe', 'surf'], tabs: ['paint', 'accent', 'livery', 'number'] },
  { id: 'estate', name: 'Classic estate', accent: 'Trim', liveries: ['solid', 'stripe'], tabs: ['paint', 'accent', 'livery', 'number'] },
  { id: 'bike', name: 'Bicycle', accent: 'Kit', liveries: ['solid'], tabs: ['paint', 'accent', 'number', 'helmet'] },
  { id: 'scooter', name: 'E-scooter', accent: 'Kit', liveries: ['solid'], tabs: ['paint', 'accent', 'number', 'helmet'] },
];

export function vehicleOf(car) {
  return VEHICLES.find((v) => v.id === car?.type) || VEHICLES[0];
}

export const TYRES = [
  { id: 'soft', name: 'Soft', hex: palette.flag.red },
  { id: 'medium', name: 'Medium', hex: palette.flag.yellow },
  { id: 'hard', name: 'Hard', hex: '#F2F2F2' },
  { id: 'inter', name: 'Inter', hex: palette.flag.green },
  { id: 'wet', name: 'Wet', hex: palette.flag.blue },
];

const hexes = (list) => list.map((c) => c.hex);

/** A sensible default car for the n-th player (primary picked by the host). */
export function defaultCar(primary, index = 0) {
  const accents = [palette.gold[500], palette.ivory, '#1F1F24'];
  return {
    type: 'f1',
    primary,
    accent: primary === '#1F1F24' ? palette.gold[500] : accents[index % accents.length],
    livery: LIVERIES[index % LIVERIES.length].id,
    number: [7, 11, 16, 23, 44, 81][index % 6],
    tyre: TYRES[index % TYRES.length].id,
    helmet: palette.ivory,
  };
}

/** Validate a car sent by a phone; anything invalid falls back to `prev`. */
export function sanitizeCar(car, prev, takenPrimaries = []) {
  const out = { ...prev };
  if (!car || typeof car !== 'object') return out;
  const p = String(car.primary || '').toUpperCase();
  if (hexes(CAR_COLORS).map((h) => h.toUpperCase()).includes(p) && !takenPrimaries.map((h) => h.toUpperCase()).includes(p))
    out.primary = CAR_COLORS.find((c) => c.hex.toUpperCase() === p).hex;
  const a = ACCENT_COLORS.find((c) => c.hex.toUpperCase() === String(car.accent || '').toUpperCase());
  if (a) out.accent = a.hex;
  const h = ACCENT_COLORS.find((c) => c.hex.toUpperCase() === String(car.helmet || '').toUpperCase());
  if (h) out.helmet = h.hex;
  if (VEHICLES.some((v) => v.id === car.type)) out.type = car.type;
  const veh = vehicleOf(out);
  if (veh.liveries.includes(car.livery)) out.livery = car.livery;
  if (!veh.liveries.includes(out.livery)) out.livery = veh.liveries[0];
  if (TYRES.some((t) => t.id === car.tyre)) out.tyre = car.tyre;
  const n = Math.round(Number(car.number));
  if (Number.isFinite(n) && n >= 0 && n <= 99) out.number = n;
  return out;
}

/** Do two drivers go by the same name? */
export const sameName = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export function tyreHex(id) {
  return (TYRES.find((t) => t.id === id) || TYRES[0]).hex;
}

export const TROPHY_COST = 20;

/** Coins awarded by finishing place in a minigame (index 0 = 1st place). */
export const MINIGAME_PRIZES = [10, 6, 3, 1, 0, 0];

/** Race flags used by Marshal Says (phone buttons and the marshal's flags). */
export const FLAGS = [
  { id: 'green', name: 'Green', hex: palette.flag.green },
  { id: 'yellow', name: 'Yellow', hex: palette.flag.yellow },
  { id: 'red', name: 'Red', hex: palette.flag.red },
  { id: 'blue', name: 'Blue', hex: palette.flag.blue },
  { id: 'chequered', name: 'Chequered', hex: '#f4f1ec' },
];

// --- Game modes (picked in the lobby) ------------------------------------------------------

/** `rounds` is the number of board rounds, or of minigames in a rush. */
export const MODES = [
  { id: 'quick', name: 'Quick race', rounds: 8, blurb: '8 rounds' },
  { id: 'gp', name: 'Grand Prix', rounds: 15, blurb: '15 rounds' },
  { id: 'endurance', name: 'Endurance', rounds: 20, blurb: '20 rounds' },
  { id: 'rush', name: 'Minigame rush', rounds: 8, rush: true, blurb: '8 minigames, no board' },
];

export function modeById(id) {
  return MODES.find((m) => m.id === id) || MODES[1];
}

/**
 * Roughly how long a game takes, in minutes. Fitted to the board lab's pacing model
 * (tools/boardlab): about 1.5 minutes a round plus a quarter of a minute per driver, and
 * a few seconds more per driver for the pit-wall bets.
 */
export function estimateMinutes(mode, drivers = 4) {
  const n = Math.max(1, drivers);
  if (mode.rush) return Math.round(mode.rounds * 1.25);
  return Math.round(0.5 + mode.rounds * (1.45 + 0.3 * n));
}

/** Anna's pick for the number of drivers: big groups get a shorter race. */
export function recommendedMode(drivers) {
  return drivers >= 5 ? 'quick' : 'gp';
}

// --- Board rules ----------------------------------------------------------------------------

/** Extra pips for last place, or for starting 1-3 spaces behind another car (not both). */
export const SLIPSTREAM = 2;
export const SLIPSTREAM_RANGE = 3;
/** Spaces a DRS zone zooms you on. */
export const DRS_SPACES = 3;
/** Anna's quiz: seconds to answer, and the fastest right answer's prize. */
export const QUIZ_SECONDS = 10;
export const QUIZ_PRIZE = 5;
/**
 * Pit-wall bets (C2): the others get BET_SECONDS to stake coins on what the driver does next.
 * Everyone who called it right splits the pot (all stakes plus Anna's BET_SEED) in proportion
 * to their stake; if nobody did, the pot rolls over to the next bet. A driver with no coins
 * makes a free call and gets PREDICT_PRIZE if right.
 */
export const BET_SECONDS = 7;
export const BET_STAKES = [1, 3, 5, 10];
export const BET_SEED = 2;
export const PREDICT_PRIZE = 1;
/** Seconds to vote for the next minigame. */
export const VOTE_SECONDS = 8;
/** The final-lap twist covers the last rounds from this many before the end. */
export const TWIST_ROUNDS = 3;
/** One phone reaction every this many seconds. */
export const REACT_COOLDOWN = 3;

/** Team radio cards: hold one at a time, play it from the phone before rolling. */
export const ITEMS = [
  { id: 'turbo', name: 'Turbo', price: 6, text: 'Roll an extra die this turn.' },
  { id: 'tow', name: 'Tow rope', price: 8, text: 'Pull the car ahead of you back 3 spaces.' },
  { id: 'magnet', name: 'Trophy magnet', price: 10, text: 'The trophy moves 4 spaces towards you.' },
];

export function itemById(id) {
  return ITEMS.find((i) => i.id === id) || null;
}

/** Phone reactions, shown over the cars on the big screen. */
export const REACTIONS = [
  { id: 'cheer', emoji: '🎉', name: 'Cheer' },
  { id: 'laugh', emoji: '😂', name: 'Laugh' },
  { id: 'gasp', emoji: '😮', name: 'Gasp' },
  { id: 'boo', emoji: '👎', name: 'Boo' },
];

/** Anna's awards: two of these four are worth a bonus trophy at the end. */
export const AWARDS = [
  { id: 'ace', name: 'Minigame ace', text: 'most coins won in minigames', unit: 'coins in minigames', one: 'coin in minigames' },
  { id: 'magnet', name: 'Hazard magnet', text: 'most penalty and hazard spaces', unit: 'penalties and hazards', one: 'penalty or hazard' },
  { id: 'marathon', name: 'Marathon driver', text: 'most spaces driven', unit: 'spaces driven', one: 'space driven' },
  { id: 'unlucky', name: 'Unlucky star', text: 'most coins lost', unit: 'coins lost', one: 'coin lost' },
];
