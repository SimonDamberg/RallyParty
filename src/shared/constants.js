import { palette } from './palette.js';

export const MAX_PLAYERS = 6;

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

export function tyreHex(id) {
  return (TYRES.find((t) => t.id === id) || TYRES[0]).hex;
}

export const TROPHY_COST = 20;

export const ROUND_OPTIONS = [3, 5, 8, 10, 15];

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
