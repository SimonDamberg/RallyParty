#!/usr/bin/env node
// Board lab: plays thousands of headless RallyParty board games with bots to measure how
// the rules feel (economy, comebacks, skill vs luck, tension, pacing), and hill-climbs rule
// variants against a fun score. Rule ideas can be switched on one at a time (--ablate) to
// see what each would do before building it.
//
//   node tools/boardlab/boardlab.mjs                  the game before the improvements vs as built
//   node tools/boardlab/boardlab.mjs --package        what each built rule adds (as built, minus one rule)
//   node tools/boardlab/boardlab.mjs --ablate         each rule idea on its own vs the game before the improvements
//   node tools/boardlab/boardlab.mjs --climb 120      hill-climb rule parameters + ideas
//   node tools/boardlab/boardlab.mjs --try '{"trophies":2}'   a rule set vs the current rules
//   options: --players 4 --rounds 10 --games 3000 --seed 7 --layout meadow (a circuit from circuit.js LAYOUTS)
//
// The layout (space types, fork, trophy spots) is read from the game's own source.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCircuit, LAYOUTS } from '../../src/host/world/circuit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? Number(args[i + 1]) : true;
};

// --- the board, from the game's source ------------------------------------------------------
const boardSrc = fs.readFileSync(path.join(ROOT, 'src/host/world/board.js'), 'utf8');
const constSrc = fs.readFileSync(path.join(ROOT, 'src/shared/constants.js'), 'utf8');
const grab = (re, src, what) => {
  const m = src.match(re);
  if (!m) throw new Error(`boardlab: could not read ${what} from the game source`);
  return m[1];
};
// eslint-disable-next-line no-eval
const MAIN_TYPES = eval(grab(/const MAIN_TYPES = (\([^;]*\))\.slice/, boardSrc, 'MAIN_TYPES'));
const PIT_TYPES = eval(grab(/const PIT_TYPES = ('[A-Z]+')/, boardSrc, 'PIT_TYPES'));
const TROPHY_SPOTS = eval(grab(/\[([\d, ]+)\]\.map\(\(k\) => Math\.round\(\(k \/ 54\) \* N\)\)/, boardSrc, 'trophy spots').replace(/^/, '[') + ']');
const CODES = { S: 'start', B: 'boost', R: 'penalty', L: 'radio', U: 'hazard', D: 'drs', Q: 'quiz' };

const layoutId = args.includes('--layout') ? args[args.indexOf('--layout') + 1] : 'classic';
if (!LAYOUTS[layoutId]) throw new Error(`boardlab: no layout "${layoutId}" (have ${Object.keys(LAYOUTS).join(', ')})`);
const circuit = buildCircuit(LAYOUTS[layoutId]);
const N_MAIN = circuit.spaces.length;
const nodes = [];
for (let i = 0; i < N_MAIN; i++) nodes.push({ id: i, type: CODES[MAIN_TYPES[i]], next: [(i + 1) % N_MAIN] });
const firstPit = nodes.length;
for (let k = 0; k < circuit.pitSpaces.length; k++)
  nodes.push({ id: firstPit + k, type: CODES[PIT_TYPES[k % PIT_TYPES.length]], pit: true, next: [k === circuit.pitSpaces.length - 1 ? circuit.merge : firstPit + k + 1] });
nodes[circuit.fork].next = [circuit.fork + 1, firstPit];
const TROPHY_CANDIDATES = TROPHY_SPOTS.map((k) => Math.round((k / 54) * N_MAIN)).concat([firstPit + 2]);

// The game before the improvements (DRS and quiz spaces count as boosts here).
const BASE = {
  trophyCost: Number(grab(/TROPHY_COST = (\d+)/, constSrc, 'TROPHY_COST')),
  startCoins: 10,
  prizes: eval(grab(/MINIGAME_PRIZES = (\[[^\]]+\])/, constSrc, 'MINIGAME_PRIZES')),
  dice: 10,
  diceCount: 1, // dice rolled per turn (2 x d6 rolls 2-12, average 7)
  boost: 3,
  penalty: 3,
  // rule ideas (all off = the game as it was before the improvements)
  awards: 0, // bonus trophies handed out at the end (Anna's awards)
  awardTies: 'none', // who gets a tied award: 'none' or 'all' of the tied drivers
  finalLap: 0, // coins Anna gives the last-placed driver when the final 3 rounds start
  overtake: 0, // coins taken from each car you drive past
  duel: 0, // coins at stake when you land on another driver's space (a 1-v-1 duel)
  rookiePrice: 0, // trophy discount for drivers who have none yet
  priceStep: 0, // trophy price rises by this for each trophy you already hold
  trailerDice: 0, // extra pips for the last-placed driver's roll
  draft: 0, // extra pips when you start your turn 1-3 spaces behind another car (slipstream)
  slipstream: 0, // extra pips for last place OR starting 1-3 spaces behind a car (not both)
  orderByMinigame: false, // last minigame's placing sets the next round's turn order
  modifiers: false, // the race director's rule of the round
  shop: false, // pit-lane shop: Turbo (two dice) for 5 coins
  trophies: 1, // trophies on the board at once
  multiBuy: 1, // trophies you may buy in one pass
  relocate: 'random', // where a bought trophy goes: 'random', 'ahead' (where the pack can reach it), 'trailing' (just ahead of last place)
  pitDealer: 0, // price of a trophy sold at the pit wall whenever you take the pit lane (0 = none)
  drs: 0, // spaces a DRS space zooms you on (0 = DRS spaces are boosts)
  quizPrize: 0, // coins for the fastest right answer on a quiz space (0 = quiz spaces are boosts)
  items: null, // item prices {turbo, tow, magnet}: the pit-lane shop and items on team radio (null = none)
  predict: 0, // coins for a right pit-wall prediction (high/low roll, trophy buy)
  finalTwist: false, // final three rounds: bonus wheel for last place, double boosts, double last minigame
  vote: false, // minigame vote (pacing only)
};

// The game as it is now: the improvements in docs/improvement-ideas.md that were built.
const CURRENT = {
  ...BASE,
  relocate: 'trailing', // A5 Anna's trophy tow
  slipstream: 2, // A2 Slipstream
  awards: 2, // A3 Anna's awards
  awardTies: 'all',
  drs: 3, // B1 DRS zones
  quizPrize: 5, // B1 Anna's quiz
  items: { turbo: 6, tow: 8, magnet: 10 }, // B2 Team radio cards
  predict: 1, // C2 Pit-wall predictions
  finalTwist: true, // A6 Final-lap twist
  vote: true, // D1 Minigame vote
};

// --- a tiny seeded RNG so runs are repeatable ------------------------------------------------
let seed = opt('seed', 7) >>> 0 || 7;
const rand = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const pick = (a) => a[Math.floor(rand() * a.length)];
const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// --- pacing (seconds of host time, from the waits in game.js; human decisions estimated) -----
const T = {
  raceStart: 16,
  roundBanner: 2.2,
  turnIntro: 1.6, // camera move + banner
  rollDecision: 2.5,
  rollShow: 1.05,
  step: 0.34,
  stepEnds: 0.28,
  choice: 3,
  boost: 1.2,
  penalty: 1.2,
  radio: 2.4,
  hazard: 2.6,
  trophyPoor: 2.5,
  trophyBuy: 9.5,
  trophyPass: 4.5,
  turnOutro: 0.95,
  duel: 14,
  mgBanner: 1.8,
  mgReady: 12,
  mgCountdown: 3.2,
  mgPlay: 42, // average measured by the fun lab
  mgResults: 7.6,
  finale: 14,
  drs: 2,
  quiz: 16,
  shop: 4.5,
  item: 4,
  wheel: 9,
  vote: 8,
  awardsIntro: 6,
  awards: 12,
};

// --- one game --------------------------------------------------------------------------------
function distanceTo(from, to, viaPit) {
  // steps from `from` to `to`, taking the pit lane at the fork if viaPit
  let n = from;
  for (let s = 1; s < 80; s++) {
    const node = nodes[n];
    n = node.next.length > 1 ? node.next[viaPit ? 1 : 0] : node.next[0];
    if (n === to) return s;
  }
  return 99;
}

// Steps back along the track (the racing line at the pit merge).
function stepBack(n, k) {
  for (let s = 0; s < k; s++) {
    if (n === 0) n = N_MAIN - 1;
    else if (n === firstPit) n = circuit.fork;
    else if (n > firstPit) n--;
    else n--;
  }
  return n;
}

// The route from one space to another (fewest steps, either way at the fork).
function route(from, to) {
  const a = distanceTo(from, to, false);
  const b = distanceTo(from, to, true);
  const viaPit = b < a;
  const out = [];
  let n = from;
  for (let s = 0; s < Math.min(a, b) && s < 80; s++) {
    const node = nodes[n];
    n = node.next.length > 1 ? node.next[viaPit ? 1 : 0] : node.next[0];
    out.push(n);
  }
  return out;
}

function playGame(R, nPlayers, rounds) {
  const players = Array.from({ length: nPlayers }, (_, i) => ({
    i,
    skill: gauss(),
    coins: R.startCoins,
    trophies: 0,
    node: 0,
    turbo: 0,
    item: null,
    stats: { mgCoins: 0, mgWins: 0, spaceCoins: 0, eventCoins: 0, hazards: 0, lost: 0, poorPasses: 0, buys: 0, overtakes: 0, duelsWon: 0, distance: 0 },
  }));
  const S = { time: T.raceStart, turns: 0, eventful: 0, trophyMoves: 0, quizzes: 0, itemsUsed: 0, ledger: { mg: 0, space: 0, event: 0, final: 0, duel: 0, overtake: 0, quiz: 0, predict: 0, shop: 0, spend: 0 } };
  if (R.awards) S.time += T.awardsIntro;
  const standings = () => [...players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
  const place = (p) => standings().indexOf(p);
  const active = new Array(nPlayers).fill(0);
  const trophyNodes = shuffle(TROPHY_CANDIDATES.filter((n) => n !== 4)).slice(0, R.trophies);
  const nearestTrophy = (from) => Math.min(...trophyNodes.map((t) => Math.min(distanceTo(from, t, false), distanceTo(from, t, true))));
  const towToLast = (k) => {
    const free = TROPHY_CANDIDATES.filter((n) => !trophyNodes.includes(n));
    const last = standings()[nPlayers - 1];
    const near = free.filter((c) => {
      const d = distanceTo(last.node, c, false);
      return d >= 4 && d <= 16;
    });
    trophyNodes[k] = pick(near.length ? near : free);
  };
  const relocate = (k) => {
    const free = TROPHY_CANDIDATES.filter((n) => !trophyNodes.includes(n));
    let pool = free;
    if (R.relocate === 'ahead') {
      const reach = free.map((c) => players.filter((p) => {
        const d = Math.min(distanceTo(p.node, c, false), distanceTo(p.node, c, true));
        return d >= 3 && d <= 22;
      }).length);
      const top = Math.max(...reach);
      pool = free.filter((_, i) => reach[i] === top);
    } else if (R.relocate === 'trailing') return towToLast(k);
    trophyNodes[k] = pick(pool);
  };
  let order = shuffle(players);
  const leaders = [];
  const lastAtHalf = { id: -1 };
  const add = (p, d, kind) => {
    const before = p.coins;
    p.coins = Math.max(0, p.coins + d);
    const real = p.coins - before;
    if (kind) S.ledger[kind] += real;
    // Spending (trophies, the shop) isn't losing: only losses count for the Unlucky star.
    if (real < 0 && kind !== 'spend' && kind !== 'shop') p.stats.lost -= real;
    return real;
  };
  const price = (p) => Math.max(5, R.trophyCost - (p.trophies === 0 ? R.rookiePrice : 0) + p.trophies * R.priceStep - (S.sale ? 5 : 0));
  const twistFrom = Math.max(2, rounds - 2);
  const itemIds = R.items ? Object.keys(R.items) : [];
  // Everyone else guesses; a right guess earns R.predict. `pYes` is how often a guess says yes.
  const predict = (p, truth, pYes = 0.5) => {
    if (!R.predict) return;
    for (const o of players) if (o !== p && (rand() < pYes) === truth) add(o, R.predict, 'predict');
  };

  for (let round = 1; round <= rounds; round++) {
    S.time += T.roundBanner;
    const finalLapStart = round === rounds - 2;
    if (finalLapStart && R.finalLap) {
      const last = standings()[nPlayers - 1];
      add(last, R.finalLap, 'final');
      S.time += 4;
    }
    const twist = R.finalTwist && round >= twistFrom;
    if (R.finalTwist && round === twistFrom) {
      // Anna's bonus wheel for last place: coins, a trophy tow or a Turbo
      const last = standings()[nPlayers - 1];
      const spin = pick(['coins', 'tow', 'turbo']);
      if (spin === 'coins') add(last, 10, 'final');
      if (spin === 'tow') towToLast(0);
      if (spin === 'turbo') last.turbo = 1;
      S.time += T.wheel;
    }
    // Race director's rule of the round
    S.mod = R.modifiers ? pick(['double', 'sale', 'calm', 'none']) : 'none';
    S.sale = S.mod === 'sale';
    if (R.modifiers) S.time += 3;
    const mult = (S.mod === 'double' ? 2 : 1) * (twist ? 2 : 1);

    for (const p of order) {
      S.turns++;
      const t0 = S.time;
      S.time += T.turnIntro + T.rollDecision + T.rollShow;
      let eventful = false;
      // Play a held item before rolling
      if (p.item) {
        const rivalsAhead = players.filter((o) => o !== p).map((o) => ({ o, d: Math.min(distanceTo(p.node, o.node, false), distanceTo(p.node, o.node, true)) })).filter((x) => x.d >= 1 && x.d <= 8).sort((a, b) => a.d - b.d);
        let use = false;
        if (p.item === 'turbo') use = (p.coins >= price(p) && nearestTrophy(p.node) <= 20) || rand() < 0.4;
        if (p.item === 'tow') use = rivalsAhead.length > 0;
        if (p.item === 'magnet') use = p.coins >= price(p) && nearestTrophy(p.node) > 3;
        if (use) {
          S.itemsUsed++;
          S.time += T.item;
          eventful = true;
          if (p.item === 'turbo') p.turbo = 1;
          if (p.item === 'tow') {
            const o = rivalsAhead[0].o;
            o.node = stepBack(o.node, 3);
          }
          if (p.item === 'magnet') {
            const k = trophyNodes.map((t) => Math.min(distanceTo(p.node, t, false), distanceTo(p.node, t, true))).reduce((bi, d, i, a) => (d < a[bi] ? i : bi), 0);
            const path = route(p.node, trophyNodes[k]);
            trophyNodes[k] = path[Math.max(0, path.length - 1 - 4)];
          }
          p.item = null;
        }
      }
      let roll = 0;
      for (let d = 0; d < R.diceCount; d++) roll += 1 + Math.floor(rand() * R.dice);
      predict(p, roll > R.dice / 2);
      if (p.turbo) {
        roll += 1 + Math.floor(rand() * R.dice);
        p.turbo = 0;
      }
      const behind = () => players.some((o) => o !== p && o.node !== p.node && Math.min(distanceTo(p.node, o.node, false), distanceTo(p.node, o.node, true)) <= 3);
      if (R.trailerDice && place(p) === nPlayers - 1 && round > 1) roll += R.trailerDice;
      if (R.draft && behind()) {
        roll += R.draft;
        S.drafts = (S.drafts || 0) + 1;
      }
      if (R.slipstream && ((place(p) === nPlayers - 1 && round > 1) || behind())) {
        roll += R.slipstream;
        S.slips = (S.slips || 0) + 1;
      }
      const passed = new Set();
      const drive = (steps) => {
        for (let step = 0; step < steps; step++) {
          const node = nodes[p.node];
          let next = node.next[0];
          if (node.next.length > 1) {
            S.time += T.choice;
            // Head for the trophy if you can afford it; otherwise the shortcut about 40% of the time
            const dist = (viaPit) => Math.min(...trophyNodes.map((t) => distanceTo(p.node, t, viaPit)));
            if (R.pitDealer && p.coins >= R.pitDealer) next = node.next[1];
            else if (p.coins >= price(p)) next = dist(true) < dist(false) ? node.next[1] : node.next[0];
            else next = rand() < (R.items && !p.item ? 0.55 : 0.4) ? node.next[1] : node.next[0];
            if (R.shop && next === node.next[1] && p.coins >= 5 && !p.turbo && p.coins < price(p)) {
              // in the pit lane shop, buy a Turbo if it can't afford the trophy anyway
              add(p, -5, 'event');
              p.turbo = 1;
            }
          }
          p.node = next;
          p.stats.distance++;
          S.time += T.step;
          if (R.items && next === firstPit && !p.item) {
            // The pit-lane shop: buy when it leaves enough for the trophy, or the trophy is out of reach anyway
            S.time += T.shop;
            const spare = p.coins - price(p);
            const ahead = players.some((o) => o !== p && distanceTo(p.node, o.node, false) <= 8);
            const want = spare >= R.items.magnet ? 'magnet' : ahead && (spare >= R.items.tow || p.coins < price(p)) ? 'tow' : 'turbo';
            if (rand() < 0.6 && p.coins >= R.items[want] && (spare >= R.items[want] || p.coins < price(p))) {
              add(p, -R.items[want], 'shop');
              p.item = want;
            }
          }
          if (R.pitDealer && next === firstPit && p.coins >= R.pitDealer) {
            add(p, -R.pitDealer, 'spend');
            p.trophies++;
            p.stats.buys++;
            S.time += T.trophyBuy - 3;
            eventful = true;
          }
          for (const o of players) if (o !== p && o.node === next) passed.add(o);
          const tk = trophyNodes.indexOf(next);
          if (tk >= 0) {
            eventful = true;
            if (p.coins >= price(p)) {
              predict(p, true, 0.85);
              for (let b = 0; b < R.multiBuy && p.coins >= price(p); b++) {
                add(p, -price(p), 'spend');
                p.trophies++;
                p.stats.buys++;
                S.time += b ? 3 : T.trophyBuy;
              }
              relocate(tk);
              S.trophyMoves++;
            } else {
              p.stats.poorPasses++;
              S.time += T.trophyPoor;
            }
          }
        }
      };
      drive(roll);
      S.time += T.stepEnds;
      // Overtakes: take coins from each car you drove past (not the ones you stop next to)
      if (R.overtake)
        for (const o of passed)
          if (o.node !== p.node) {
            const got = -add(o, -R.overtake, 'overtake');
            add(p, got, 'overtake');
            p.stats.overtakes++;
          }
      // Landing
      const land = (canDrs) => {
        const node = nodes[p.node];
        const rivals = players.filter((o) => o !== p);
        const sharing = rivals.filter((o) => o.node === p.node);
        const onTrophy = trophyNodes.includes(p.node);
        let type = node.type;
        if ((type === 'drs' && !R.drs) || (type === 'quiz' && !R.quizPrize)) type = 'boost';
        if (R.duel && sharing.length && !onTrophy) {
          const o = pick(sharing);
          const pWins = p.skill * 0.6 + gauss() * 0.8 > o.skill * 0.6 + gauss() * 0.8;
          const [w, l] = pWins ? [p, o] : [o, p];
          const got = -add(l, -R.duel, 'duel');
          add(w, got, 'duel');
          w.stats.duelsWon++;
          S.time += T.duel;
          active[p.i] += T.duel;
          active[o.i] += T.duel;
          eventful = true;
        } else if (!onTrophy) {
          switch (type) {
            case 'start':
            case 'boost':
              p.stats.spaceCoins += add(p, R.boost * mult, 'space');
              S.time += T.boost;
              break;
            case 'penalty':
              // The final-lap twist doubles boosts only (as the game does), not penalties.
              p.stats.spaceCoins += add(p, -(S.mod === 'calm' ? 0 : R.penalty * (S.mod === 'double' ? 2 : 1)), 'space');
              p.stats.hazards++;
              S.time += T.penalty;
              eventful = true;
              break;
            case 'drs':
              eventful = true;
              S.time += T.drs;
              if (canDrs) {
                drive(R.drs);
                land(false);
              }
              break;
            case 'quiz': {
              // Everyone answers; the fastest right answer wins. Skill helps a little.
              eventful = true;
              S.quizzes++;
              S.time += T.quiz;
              for (const o of players) active[o.i] += T.quiz - 4;
              const right = players.filter((o) => rand() < 0.55 + 0.08 * o.skill);
              if (right.length) {
                const w = right.map((o) => ({ o, v: o.skill * 0.3 + gauss() })).sort((a, b) => b.v - a.v)[0].o;
                add(w, R.quizPrize, 'quiz');
              }
              break;
            }
            case 'radio': {
              eventful = true;
              S.time += T.radio;
              const evs = ['sponsor', 'fanzone'];
              if (rivals.length) evs.push('undercut');
              if (R.items && !p.item) evs.push('item');
              const ev = pick(evs);
              if (ev === 'sponsor') p.stats.eventCoins += add(p, 8, 'event');
              if (ev === 'fanzone') for (const o of players) add(o, o === p ? 6 : 3, 'event');
              if (ev === 'undercut') for (const o of rivals) add(p, -add(o, -3, 'event'), 'event');
              if (ev === 'item') p.item = pick(itemIds);
              break;
            }
            case 'hazard': {
              eventful = true;
              p.stats.hazards++;
              S.time += T.hazard;
              const evs = ['puncture', 'spin'];
              if (rivals.length) evs.push('orders', 'fee');
              const ev = pick(evs);
              if (ev === 'puncture') add(p, -6, 'event');
              if (ev === 'spin') {
                const choices = nodes.filter((n) => !trophyNodes.includes(n.id) && n.id !== p.node);
                p.node = pick(choices).id;
                S.time += 1.5;
              }
              if (ev === 'orders') {
                const o = pick(rivals);
                const a = p.coins;
                add(p, o.coins - a, 'event');
                add(o, a - o.coins, 'event');
              }
              if (ev === 'fee') for (const o of rivals) add(o, -add(p, -2, 'event'), 'event');
              break;
            }
          }
        }
      };
      land(true);
      if (eventful) S.eventful++;
      S.time += T.turnOutro;
      active[p.i] += S.time - t0;
      // Others who are guessing are doing something too
      if (R.predict) for (const o of players) if (o !== p) active[o.i] += 1.5;
    }

    // Minigame: skill matters about as much as the fun lab measured (rank correlation ~0.55)
    S.time += T.mgBanner + T.mgReady + T.mgCountdown + T.mgPlay + T.mgResults + (R.vote ? T.vote : 0);
    for (const p of players) active[p.i] += T.mgPlay + T.mgReady * 0.5 + (R.vote ? T.vote * 0.5 : 0);
    const perf = players.map((p) => ({ p, v: p.skill * 0.6 + gauss() * 0.8 })).sort((a, b) => b.v - a.v);
    const prizeMult = R.finalTwist && round === rounds ? 2 : 1;
    perf.forEach(({ p }, k) => {
      const c = add(p, (R.prizes[k] ?? 0) * prizeMult, 'mg');
      p.stats.mgCoins += c;
      if (k === 0) p.stats.mgWins++;
    });
    if (R.orderByMinigame) order = perf.map((x) => x.p);

    const st = standings();
    leaders.push(st[0].i);
    if (round === Math.ceil(rounds / 2)) lastAtHalf.id = st[nPlayers - 1].i;
  }

  // Anna's awards: two bonus trophies, categories revealed at the end
  if (R.awards) {
    const cats = [
      (p) => p.stats.mgCoins, // Minigame ace
      (p) => p.stats.hazards, // Hazard magnet
      (p) => p.stats.distance, // Most laps driven
      (p) => p.stats.lost, // Most coins lost (the unlucky one)
    ];
    for (const cat of shuffle(cats).slice(0, R.awards)) {
      const best = Math.max(...players.map(cat));
      const winners = players.filter((p) => cat(p) === best);
      if (winners.length === 1 || R.awardTies === 'all') for (const w of winners) w.trophies++;
    }
    S.time += T.awards;
  }
  S.time += T.finale;

  const st = standings();
  const winner = st[0];
  const best = [...players].sort((a, b) => b.skill - a.skill)[0];
  // The round from which the eventual winner led for good (1-based)
  let lockedFrom = rounds;
  for (let r = rounds - 1; r >= 0; r--) {
    if (leaders[r] !== winner.i) break;
    lockedFrom = r + 1;
  }
  let leadChanges = 0;
  for (let r = 1; r < leaders.length; r++) if (leaders[r] !== leaders[r - 1]) leadChanges++;
  return {
    winner,
    bestWins: winner === best,
    lastAtHalfWins: winner.i === lastAtHalf.id,
    tieBreak: st[1] && st[1].trophies === winner.trophies,
    zeroTrophyWinner: winner.trophies === 0,
    totalTrophies: players.reduce((s, p) => s + p.trophies, 0),
    buys: players.reduce((s, p) => s + p.stats.buys, 0),
    poorPasses: players.reduce((s, p) => s + p.stats.poorPasses, 0),
    noTrophyPlayers: players.filter((p) => p.trophies === 0).length / nPlayers,
    lockedFrom: lockedFrom / rounds,
    leadChanges,
    minutes: S.time / 60,
    activeShare: active.reduce((a, b) => a + b, 0) / nPlayers / S.time,
    eventful: S.eventful / S.turns,
    slipRate: (S.slips || 0) / S.turns,
    ledger: S.ledger,
    endCoins: players.reduce((s, p) => s + p.coins, 0) / nPlayers,
  };
}

// --- many games → metrics and a fun score -----------------------------------------------------
function evaluate(R, { players = 4, rounds = 10, games = 3000 } = {}) {
  const runs = [];
  for (let g = 0; g < games; g++) runs.push(playGame(R, players, rounds));
  const mean = (f) => runs.reduce((s, r) => s + f(r), 0) / runs.length;
  const ledger = {};
  for (const k of Object.keys(runs[0].ledger)) ledger[k] = mean((r) => r.ledger[k]);
  const m = {
    bestWins: mean((r) => +r.bestWins),
    comeback: mean((r) => +r.lastAtHalfWins),
    tieBreak: mean((r) => +r.tieBreak),
    zeroTrophy: mean((r) => +r.zeroTrophyWinner),
    trophies: mean((r) => r.totalTrophies),
    buys: mean((r) => r.buys),
    poorPasses: mean((r) => r.poorPasses),
    noTrophyPlayers: mean((r) => r.noTrophyPlayers),
    lockedFrom: mean((r) => r.lockedFrom),
    leadChanges: mean((r) => r.leadChanges),
    minutes: mean((r) => r.minutes),
    activeShare: mean((r) => r.activeShare),
    eventful: mean((r) => r.eventful),
    slipRate: mean((r) => r.slipRate),
    endCoins: mean((r) => r.endCoins),
    ledger,
  };
  m.score = funScore(m, players, rounds);
  return m;
}

// Each term is 0..1; the targets come from what makes party board games feel good:
// the better player wins more often than chance but far from always, the last-placed
// driver still has a real shot, the title is settled late, everyone gets a trophy moment,
// and the turns don't drag.
const band = (x, lo, hi, soft) => (x >= lo && x <= hi ? 1 : Math.max(0, 1 - (x < lo ? lo - x : x - hi) / soft));
function funScore(m, players, rounds) {
  const chance = 1 / players;
  const terms = {
    skill: band(m.bestWins, chance * 1.4, chance * 1.9, chance), // ~35–47% in a 4-player game
    comeback: band(m.comeback, chance * 0.5, chance * 0.9, chance * 0.5), // last at halfway still wins 12–22%
    lateDecision: band(m.lockedFrom, 0.65, 1, 0.4), // the eventual winner takes the lead for good late
    leadChanges: band(m.leadChanges / rounds, 0.25, 0.6, 0.3),
    trophyMoments: band(m.buys / rounds, 0.6, 1.2, 0.6), // a purchase most rounds
    everyoneScores: 1 - Math.min(1, m.noTrophyPlayers / 0.6), // few drivers end with nothing
    notCoinFlip: band(m.tieBreak, 0, 0.3, 0.4), // titles mostly decided on trophies, not coins
    frustration: band(m.poorPasses / rounds, 0, 0.8, 1.2), // "not enough coins" at the trophy
    length: band(m.minutes, 15, 30, 12),
  };
  const w = { skill: 2, comeback: 2, lateDecision: 1.5, leadChanges: 1, trophyMoments: 1.5, everyoneScores: 1, notCoinFlip: 1, frustration: 1, length: 1 };
  let s = 0;
  let tw = 0;
  for (const k in terms) {
    s += terms[k] * w[k];
    tw += w[k];
  }
  m.terms = terms;
  return Math.round((1000 * s) / tw) / 10;
}

// --- output ----------------------------------------------------------------------------------
const pct = (x) => (100 * x).toFixed(0) + '%';
function line(name, m) {
  return `| ${name} | **${m.score}** | ${pct(m.bestWins)} | ${pct(m.comeback)} | ${pct(m.lockedFrom)} | ${m.leadChanges.toFixed(1)} | ${m.buys.toFixed(1)} | ${pct(m.noTrophyPlayers)} | ${pct(m.tieBreak)} | ${m.poorPasses.toFixed(1)} | ${m.minutes.toFixed(0)} | ${pct(m.activeShare)} |`;
}
const HEAD =
  '| rules | fun score | best player wins | last at halfway wins | winner locked in from | lead changes | trophies bought | drivers with none | decided on coins | "not enough coins" | minutes | time active |\n' +
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';

const cfg = { players: opt('players', 4), rounds: opt('rounds', 10), games: opt('games', 3000) };

if (args.includes('--try')) {
  // --try '{"trophies":2,"trailerDice":2}': a rule set against the current rules, for 2-6 players
  const d = JSON.parse(args[args.indexOf('--try') + 1]);
  console.log(`\n${JSON.stringify(d)}, ${cfg.rounds} rounds, ${cfg.games} games\n`);
  console.log(HEAD);
  for (const players of [2, 3, 4, 6]) {
    console.log(line(`current, ${players}p`, evaluate(CURRENT, { ...cfg, players })));
    console.log(line(`**with these rules, ${players}p**`, evaluate({ ...CURRENT, ...d }, { ...cfg, players })));
  }
} else if (args.includes('--ablate')) {
  const base = evaluate(BASE, cfg);
  const ideas = {
    'Anna awards: 2 bonus trophies': { awards: 2 },
    'Final-lap boost: +10 coins to last place': { finalLap: 10 },
    'Overtakes: take 1 coin per car passed': { overtake: 1 },
    'Overtakes: take 2 coins per car passed': { overtake: 2 },
    'Duels on shared spaces (5 coins)': { duel: 5 },
    'Rookie price: 15 for a first trophy': { rookiePrice: 5 },
    'Trophy price +3 per trophy held': { priceStep: 3 },
    'Slipstream: last place rolls +3': { trailerDice: 3 },
    'Slipstream: last place rolls +2': { trailerDice: 2 },
    'Draft: +2 when 1-3 spaces behind a car': { draft: 2 },
    'Minigame placing sets turn order': { orderByMinigame: true },
    'Rule of the round (Anna decides)': { modifiers: true },
    'Pit-lane shop: Turbo for 5 coins': { shop: true },
    'Trophy costs 15': { trophyCost: 15 },
    'Two trophies on the board': { trophies: 2 },
    'Buy up to 2 trophies per pass': { multiBuy: 2 },
    'Bought trophy lands where the pack can reach it': { relocate: 'ahead' },
    'Bought trophy lands just ahead of last place': { relocate: 'trailing' },
    'Pit wall sells a trophy for 30': { pitDealer: 30 },
    'Two dice (2-12)': { dice: 6, diceCount: 2 },
    'Two trophies + lands where the pack can reach': { trophies: 2, relocate: 'ahead' },
    'Dice 1-8': { dice: 8 },
    'Minigame prizes 10/7/4/2': { prizes: [10, 7, 4, 2, 1, 0] },
    'DRS zones (+3 spaces)': { drs: 3 },
    "Anna's quiz (5 coins)": { quizPrize: 5 },
    'Items: shop and team radio': { items: CURRENT.items },
    'Pit-wall predictions (1 coin)': { predict: 1 },
    'Final-lap twist': { finalTwist: true },
    'Slipstream +2 (last place or 1-3 behind a car)': { slipstream: 2 },
  };
  console.log(`\n${cfg.players} players, ${cfg.rounds} rounds, ${cfg.games} games each\n`);
  console.log(HEAD);
  console.log(line('current rules', base));
  for (const [name, d] of Object.entries(ideas)) console.log(line(name, evaluate({ ...BASE, ...d }, cfg)));
  console.log('\nCoin sources per game (before):', Object.entries(base.ledger).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  console.log('Fun terms (before):', Object.entries(base.terms).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
} else if (args.includes('--climb')) {
  const steps = typeof opt('climb', 100) === 'number' ? opt('climb', 100) : 100;
  const space = {
    trophyCost: [12, 15, 18, 20, 22, 25],
    startCoins: [5, 10, 15],
    dice: [6, 8, 10],
    awards: [0, 1, 2, 3],
    finalLap: [0, 5, 10, 15],
    overtake: [0, 1, 2],
    duel: [0, 3, 5],
    rookiePrice: [0, 3, 5],
    priceStep: [0, 2, 3, 5],
    trailerDice: [0, 2, 3],
    draft: [0, 2],
    orderByMinigame: [false, true],
    modifiers: [false, true],
    shop: [false, true],
    trophies: [1, 2],
    multiBuy: [1, 2],
    relocate: ['random', 'ahead', 'trailing'],
    pitDealer: [0, 25, 30, 40],
    diceCount: [1, 2],
  };
  let best = { ...CURRENT };
  let bestM = evaluate(best, cfg);
  console.log(`start: ${bestM.score}`);
  const log = [];
  for (let s = 0; s < steps; s++) {
    const cand = { ...best };
    const keys = Object.keys(space);
    const n = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < n; k++) {
      const key = pick(keys);
      cand[key] = pick(space[key]);
    }
    if (Object.keys(space).every((k) => cand[k] === best[k])) continue;
    const m = evaluate(cand, cfg);
    if (m.score > bestM.score + 1) {
      const changed = Object.keys(space).filter((k) => cand[k] !== best[k]).map((k) => `${k}=${cand[k]}`);
      best = cand;
      bestM = m;
      log.push(`step ${s}: ${m.score} (${changed.join(', ')})`);
      console.log(log[log.length - 1]);
    }
  }
  // re-check the winner with fresh games, against the current rules
  const final = evaluate(best, { ...cfg, games: cfg.games * 2 });
  const base = evaluate(CURRENT, { ...cfg, games: cfg.games * 2 });
  console.log('\n' + HEAD);
  console.log(line('current rules', base));
  console.log(line('climbed rules', final));
  console.log('\nclimbed:', JSON.stringify(Object.fromEntries(Object.keys(space).map((k) => [k, best[k]]))));
  console.log('terms:', Object.entries(final.terms).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
} else if (args.includes('--package')) {
  // What each built rule adds: the game as it is, then without one rule at a time
  const drop = {
    'without the trophy tow (A5)': { relocate: 'random' },
    'without Slipstream (A2)': { slipstream: 0 },
    "without Anna's awards (A3)": { awards: 0 },
    'without DRS zones (B1)': { drs: 0 },
    "without Anna's quiz (B1)": { quizPrize: 0 },
    'without items (B2)': { items: null },
    'without predictions (C2)': { predict: 0 },
    'without the final-lap twist (A6)': { finalTwist: false },
  };
  console.log(`\n${cfg.players} players, ${cfg.rounds} rounds, ${cfg.games} games each\n`);
  console.log(HEAD);
  console.log(line('before the improvements', evaluate(BASE, cfg)));
  console.log(line('**as built**', evaluate(CURRENT, cfg)));
  for (const [name, d] of Object.entries(drop)) console.log(line(name, evaluate({ ...CURRENT, ...d }, cfg)));
} else {
  console.log(`\nBefore the improvements and as built: ${cfg.rounds} rounds, ${cfg.games} games\n`);
  console.log(HEAD);
  for (const players of [2, 3, 4, 6]) {
    console.log(line(`before, ${players} players`, evaluate(BASE, { ...cfg, players })));
    console.log(line(`**as built, ${players} players**`, evaluate(CURRENT, { ...cfg, players })));
  }
  const m = evaluate(CURRENT, cfg);
  console.log('\nCoin sources per game (as built):', Object.entries(m.ledger).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  console.log(`Turns with something happening: ${pct(m.eventful)}; coins left at the end: ${m.endCoins.toFixed(0)} each`);
  if (m.slipRate) console.log(`Turns with a Slipstream: ${pct(m.slipRate)}`);
  console.log('Fun terms:', Object.entries(m.terms).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
  console.log('Layout:', MAIN_TYPES.split('').reduce((a, c) => ((a[CODES[c]] = (a[CODES[c]] || 0) + 1), a), {}), 'trophy spots', TROPHY_CANDIDATES.join(','));
}
