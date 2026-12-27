// Bot drivers for the single-device demo (?demo). A bot is an ordinary player with
// `bot: true` and a skill from 0 to 1: the host answers its board decisions itself, and
// in minigames it steps the minigame's own `bot()` (the same bots the fun lab uses).
import { CAR_COLORS, ACCENT_COLORS, TYRES, VEHICLES, TROPHY_COST, ITEMS, REACTIONS, BET_STAKES, defaultCar, sanitizeCar } from '../shared/constants.js';
import { distance } from './route.js';

export const BOT_NAMES = ['Sixten', 'Majken', 'Folke', 'Greta', 'Ture', 'Saga', 'Viggo', 'Elsa'];

/** Demo difficulty: the skill range the bots are spread over. */
export const BOT_LEVELS = {
  easy: { name: 'Easy', lo: 0.12, hi: 0.4 },
  normal: { name: 'Normal', lo: 0.35, hi: 0.65 },
  hard: { name: 'Hard', lo: 0.65, hi: 0.95 },
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** A random car in a paint nobody else uses and, while there are any left, of a kind nobody else drives. */
export function botCar(taken, index, driven = []) {
  const free = CAR_COLORS.filter((c) => !taken.map((h) => h.toUpperCase()).includes(c.hex.toUpperCase()));
  const base = defaultCar(pick(free).hex, index);
  const veh = pick(VEHICLES.filter((v) => !driven.includes(v.id))) || pick(VEHICLES);
  const accents = ACCENT_COLORS.filter((c) => c.hex !== base.primary);
  return sanitizeCar(
    {
      ...base,
      type: veh.id,
      accent: pick(accents).hex,
      helmet: pick(accents).hex,
      livery: pick(veh.liveries),
      tyre: pick(TYRES).id,
      number: 1 + Math.floor(Math.random() * 98),
    },
    base,
    taken,
  );
}

/** Skill for the i-th of n bots: spread evenly over the level's range, with a little jitter. */
export function botSkill(level, i, n) {
  const { lo, hi } = BOT_LEVELS[level] || BOT_LEVELS.normal;
  const k = n > 1 ? i / (n - 1) : 0.5;
  return Math.min(1, Math.max(0, lo + (hi - lo) * k + (Math.random() - 0.5) * 0.06));
}

/**
 * Which way a bot takes at a fork: towards the trophy when it can afford it,
 * otherwise the pit-lane shortcut now and then (like the board lab's bots).
 */
export function botChoice(board, node, p) {
  const options = node.next.map((id, i) => ({ i, d: board.trophyNode == null ? Infinity : distance(board, id, board.trophyNode) }));
  if (p.coins >= TROPHY_COST && options.some((o) => Number.isFinite(o.d))) return options.sort((a, b) => a.d - b.d)[0].i;
  return Math.random() < 0.4 ? options[options.length - 1].i : options[0].i;
}

/** Spaces to the trophy from p's space (Infinity when there is none). */
function toTrophy(board, p) {
  return board.trophyNode == null ? Infinity : distance(board, p.node, board.trophyNode);
}

/** Rivals ahead of p within `range` spaces, nearest first: [{ o, d }]. */
export function carsAhead(board, players, p, range = 8) {
  return players
    .filter((o) => o !== p && o.node !== p.node)
    .map((o) => ({ o, d: distance(board, p.node, o.node, range) }))
    .filter((x) => x.d <= range)
    .sort((a, b) => a.d - b.d);
}

/** Whether a bot plays its team radio card before rolling (as in the board lab). */
export function botUsesItem(board, players, p) {
  const far = toTrophy(board, p);
  if (p.item === 'turbo') return (p.coins >= TROPHY_COST && far <= 20) || Math.random() < 0.4;
  if (p.item === 'tow') return carsAhead(board, players, p).length > 0;
  if (p.item === 'magnet') return p.coins >= TROPHY_COST && far > 3;
  return false;
}

/** What a bot buys at the pit-lane shop: an item id, or null. Keeps enough for the trophy. */
export function botShop(board, players, p) {
  if (Math.random() > 0.6) return null;
  const price = (id) => ITEMS.find((i) => i.id === id).price;
  const spare = p.coins - TROPHY_COST;
  const ahead = carsAhead(board, players, p).length > 0;
  const want = spare >= price('magnet') ? 'magnet' : ahead && (spare >= price('tow') || p.coins < TROPHY_COST) ? 'tow' : 'turbo';
  return p.coins >= price(want) && (spare >= price(want) || p.coins < TROPHY_COST) ? want : null;
}

/** A bot's quiz answer: right more often with skill, and quicker. */
export function botQuiz(p, q, seconds) {
  if (Math.random() < 0.1) return null; // didn't make it in time
  const right = Math.random() < 0.45 + 0.4 * (p.skill ?? 0.5);
  const wrong = q.options.map((_, i) => i).filter((i) => i !== q.answer);
  const delay = Math.min(seconds - 0.3, 1.8 + (1 - (p.skill ?? 0.5)) * 4 + Math.random() * 3);
  return { value: right ? q.answer : pick(wrong), delay };
}

/**
 * A bot's pit-wall bet: a coin toss, or a fair guess for "will they buy it?". It stakes
 * small, and keeps most of its coins for the trophy.
 */
export function botPredict(options, p) {
  const yes = options.find((o) => o.value === 'yes');
  const value = yes && Math.random() < 0.8 ? 'yes' : pick(options).value;
  const afford = BET_STAKES.filter((s) => s <= Math.max(1, p.coins * 0.4));
  const stake = p.coins > 0 ? (Math.random() < 0.65 ? afford[0] : pick(afford)) : 0;
  return { value: { pick: value, stake }, delay: 0.5 + Math.random() * 1.8 };
}

/** Now and then a bot reacts to what happens on the board. */
export function botReaction(kind) {
  const by = { good: ['cheer', 'gasp'], bad: ['laugh', 'boo', 'gasp'], any: REACTIONS.map((r) => r.id) };
  return pick(by[kind] || by.any);
}
