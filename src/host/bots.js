// Bot drivers for the single-device demo (?demo). A bot is an ordinary player with
// `bot: true` and a skill from 0 to 1: the host answers its board decisions itself, and
// in minigames it steps the minigame's own `bot()` (the same bots the fun lab uses).
import { CAR_COLORS, ACCENT_COLORS, TYRES, VEHICLES, TROPHY_COST, defaultCar, sanitizeCar } from '../shared/constants.js';

export const BOT_NAMES = ['Sixten', 'Majken', 'Folke', 'Greta', 'Ture', 'Saga', 'Viggo', 'Elsa'];

/** Demo difficulty: the skill range the bots are spread over. */
export const BOT_LEVELS = {
  easy: { name: 'Easy', lo: 0.12, hi: 0.4 },
  normal: { name: 'Normal', lo: 0.35, hi: 0.65 },
  hard: { name: 'Hard', lo: 0.65, hi: 0.95 },
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** A random car in a paint nobody else uses. */
export function botCar(taken, index) {
  const free = CAR_COLORS.filter((c) => !taken.map((h) => h.toUpperCase()).includes(c.hex.toUpperCase()));
  const base = defaultCar(pick(free).hex, index);
  const veh = Math.random() < 0.45 ? VEHICLES[0] : pick(VEHICLES);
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

/** Spaces from `from` to `to` along the board (following every branch), or Infinity. */
function distance(board, from, to, limit = 90) {
  let frontier = [from];
  const seen = new Set(frontier);
  for (let d = 0; d <= limit && frontier.length; d++) {
    if (frontier.includes(to)) return d;
    const next = [];
    for (const id of frontier)
      for (const n of board.nodes[id].next)
        if (!seen.has(n)) {
          seen.add(n);
          next.push(n);
        }
    frontier = next;
  }
  return Infinity;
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
