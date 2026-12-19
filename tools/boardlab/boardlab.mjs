#!/usr/bin/env node
// Board lab: plays thousands of headless RallyParty board games with bots to measure how
// the rules feel (economy, comebacks, skill vs luck, tension, pacing), and hill-climbs rule
// variants against a fun score. Rule ideas can be switched on one at a time (--ablate) to
// see what each would do before building it.
//
//   node tools/boardlab/boardlab.mjs                  report on the current rules
//   node tools/boardlab/boardlab.mjs --ablate         each rule idea on its own vs the current rules
//   node tools/boardlab/boardlab.mjs --climb 120      hill-climb rule parameters + ideas
//   node tools/boardlab/boardlab.mjs --try '{"trophies":2}'   a rule set vs the current rules
//   options: --players 4 --rounds 10 --games 3000 --seed 7
//
// The layout (space types, fork, trophy spots) is read from the game's own source.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCircuit } from '../../src/host/world/circuit.js';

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
const CODES = { S: 'start', B: 'boost', R: 'penalty', L: 'radio', U: 'hazard' };

const circuit = buildCircuit();
const N_MAIN = circuit.spaces.length;
const nodes = [];
for (let i = 0; i < N_MAIN; i++) nodes.push({ id: i, type: CODES[MAIN_TYPES[i]], next: [(i + 1) % N_MAIN] });
const firstPit = nodes.length;
for (let k = 0; k < circuit.pitSpaces.length; k++)
  nodes.push({ id: firstPit + k, type: CODES[PIT_TYPES[k % PIT_TYPES.length]], pit: true, next: [k === circuit.pitSpaces.length - 1 ? circuit.merge : firstPit + k + 1] });
nodes[circuit.fork].next = [circuit.fork + 1, firstPit];
const TROPHY_CANDIDATES = TROPHY_SPOTS.map((k) => Math.round((k / 54) * N_MAIN)).concat([firstPit + 2]);

const CURRENT = {
  trophyCost: Number(grab(/TROPHY_COST = (\d+)/, constSrc, 'TROPHY_COST')),
  startCoins: 10,
  prizes: eval(grab(/MINIGAME_PRIZES = (\[[^\]]+\])/, constSrc, 'MINIGAME_PRIZES')),
  dice: 10,
  diceCount: 1, // dice rolled per turn (2 x d6 rolls 2-12, average 7)
  boost: 3,
  penalty: 3,
  // rule ideas (all off = the game as it is)
  awards: 0, // bonus trophies handed out at the end (Anna's awards)
  finalLap: 0, // coins Anna gives the last-placed driver when the final 3 rounds start
  overtake: 0, // coins taken from each car you drive past
  duel: 0, // coins at stake when you land on another driver's space (a 1-v-1 duel)
  rookiePrice: 0, // trophy discount for drivers who have none yet
  priceStep: 0, // trophy price rises by this for each trophy you already hold
  trailerDice: 0, // extra pips for the last-placed driver's roll
  draft: 0, // extra pips when you start your turn 1-3 spaces behind another car (slipstream)
  orderByMinigame: false, // last minigame's placing sets the next round's turn order
  modifiers: false, // the race director's rule of the round
  shop: false, // pit-lane shop: Turbo (two dice) for 5 coins
  trophies: 1, // trophies on the board at once
  multiBuy: 1, // trophies you may buy in one pass
  relocate: 'random', // where a bought trophy goes: 'random', 'ahead' (where the pack can reach it), 'trailing' (just ahead of last place)
  pitDealer: 0, // price of a trophy sold at the pit wall whenever you take the pit lane (0 = none)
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

function playGame(R, nPlayers, rounds) {
  const players = Array.from({ length: nPlayers }, (_, i) => ({
    i,
    skill: gauss(),
    coins: R.startCoins,
    trophies: 0,
    node: 0,
    turbo: 0,
    stats: { mgCoins: 0, mgWins: 0, spaceCoins: 0, eventCoins: 0, hazards: 0, lost: 0, poorPasses: 0, buys: 0, overtakes: 0, duelsWon: 0, distance: 0 },
  }));
  const S = { time: T.raceStart, turns: 0, eventful: 0, trophyMoves: 0, ledger: { mg: 0, space: 0, event: 0, final: 0, duel: 0, overtake: 0 } };
  const standings = () => [...players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
  const place = (p) => standings().indexOf(p);
  const active = new Array(nPlayers).fill(0);
  const trophyNodes = shuffle(TROPHY_CANDIDATES.filter((n) => n !== 4)).slice(0, R.trophies);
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
    } else if (R.relocate === 'trailing') {
      const last = standings()[nPlayers - 1];
      const near = free.filter((c) => {
        const d = distanceTo(last.node, c, false);
        return d >= 4 && d <= 16;
      });
      if (near.length) pool = near;
    }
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
    if (real < 0) p.stats.lost -= real;
    return real;
  };
  const price = (p) => Math.max(5, R.trophyCost - (p.trophies === 0 ? R.rookiePrice : 0) + p.trophies * R.priceStep - (S.sale ? 5 : 0));

  for (let round = 1; round <= rounds; round++) {
    S.time += T.roundBanner;
    const finalLapStart = round === rounds - 2;
    if (finalLapStart && R.finalLap) {
      const last = standings()[nPlayers - 1];
      add(last, R.finalLap, 'final');
      S.time += 4;
    }
    // Race director's rule of the round
    S.mod = R.modifiers ? pick(['double', 'sale', 'calm', 'none']) : 'none';
    S.sale = S.mod === 'sale';
    if (R.modifiers) S.time += 3;
    const mult = S.mod === 'double' ? 2 : 1;

    for (const p of order) {
      S.turns++;
      const t0 = S.time;
      S.time += T.turnIntro + T.rollDecision + T.rollShow;
      let roll = 0;
      for (let d = 0; d < R.diceCount; d++) roll += 1 + Math.floor(rand() * R.dice);
      if (p.turbo) {
        roll += 1 + Math.floor(rand() * R.dice);
        p.turbo = 0;
      }
      if (R.trailerDice && place(p) === nPlayers - 1 && round > 1) roll += R.trailerDice;
      if (R.draft && players.some((o) => o !== p && o.node !== p.node && Math.min(distanceTo(p.node, o.node, false), distanceTo(p.node, o.node, true)) <= 3)) {
        roll += R.draft;
        S.drafts = (S.drafts || 0) + 1;
      }
      let eventful = false;
      const passed = new Set();
      for (let step = 0; step < roll; step++) {
        const node = nodes[p.node];
        let next = node.next[0];
        if (node.next.length > 1) {
          S.time += T.choice;
          // Head for the trophy if you can afford it; otherwise the shortcut about 40% of the time
          const dist = (viaPit) => Math.min(...trophyNodes.map((t) => distanceTo(p.node, t, viaPit)));
          if (R.pitDealer && p.coins >= R.pitDealer) next = node.next[1];
          else if (p.coins >= price(p)) next = dist(true) < dist(false) ? node.next[1] : node.next[0];
          else next = rand() < 0.4 ? node.next[1] : node.next[0];
          if (R.shop && next === node.next[1] && p.coins >= 5 && !p.turbo && p.coins < price(p)) {
            // in the pit lane shop, buy a Turbo if it can't afford the trophy anyway
            add(p, -5, 'event');
            p.turbo = 1;
          }
        }
        p.node = next;
        p.stats.distance++;
        S.time += T.step;
        if (R.pitDealer && next === firstPit && p.coins >= R.pitDealer) {
          add(p, -R.pitDealer);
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
            for (let b = 0; b < R.multiBuy && p.coins >= price(p); b++) {
              add(p, -price(p));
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
      const node = nodes[p.node];
      const rivals = players.filter((o) => o !== p);
      const sharing = rivals.filter((o) => o.node === p.node);
      const onTrophy = trophyNodes.includes(p.node);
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
        switch (node.type) {
          case 'start':
          case 'boost':
            p.stats.spaceCoins += add(p, R.boost * mult, 'space');
            S.time += T.boost;
            break;
          case 'penalty':
            p.stats.spaceCoins += add(p, -(S.mod === 'calm' ? 0 : R.penalty * mult), 'space');
            p.stats.hazards++;
            S.time += T.penalty;
            eventful = true;
            break;
          case 'radio': {
            eventful = true;
            S.time += T.radio;
            const evs = ['sponsor', 'fanzone'];
            if (rivals.length) evs.push('undercut');
            const ev = pick(evs);
            if (ev === 'sponsor') p.stats.eventCoins += add(p, 8, 'event');
            if (ev === 'fanzone') for (const o of players) add(o, o === p ? 6 : 3, 'event');
            if (ev === 'undercut') for (const o of rivals) add(p, -add(o, -3, 'event'), 'event');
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
      if (eventful) S.eventful++;
      S.time += T.turnOutro;
      active[p.i] += S.time - t0;
    }

    // Minigame: skill matters about as much as the fun lab measured (rank correlation ~0.55)
    S.time += T.mgBanner + T.mgReady + T.mgCountdown + T.mgPlay + T.mgResults;
    for (const p of players) active[p.i] += T.mgPlay + T.mgReady * 0.5;
    const perf = players.map((p) => ({ p, v: p.skill * 0.6 + gauss() * 0.8 })).sort((a, b) => b.v - a.v);
    perf.forEach(({ p }, k) => {
      const c = add(p, R.prizes[k] ?? 0, 'mg');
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
      if (winners.length === 1) winners[0].trophies++;
    }
    S.time += 12;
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
  const base = evaluate(CURRENT, cfg);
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
  };
  console.log(`\n${cfg.players} players, ${cfg.rounds} rounds, ${cfg.games} games each\n`);
  console.log(HEAD);
  console.log(line('current rules', base));
  for (const [name, d] of Object.entries(ideas)) console.log(line(name, evaluate({ ...CURRENT, ...d }, cfg)));
  console.log('\nCoin sources per game (current):', Object.entries(base.ledger).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  console.log('Fun terms (current):', Object.entries(base.terms).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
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
} else {
  console.log(`\nCurrent rules: ${cfg.players} players, ${cfg.rounds} rounds, ${cfg.games} games\n`);
  console.log(HEAD);
  for (const players of [2, 3, 4, 6]) console.log(line(`${players} players`, evaluate(CURRENT, { ...cfg, players })));
  const m = evaluate(CURRENT, cfg);
  console.log('\nCoin sources per game:', Object.entries(m.ledger).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  console.log(`Turns with something happening: ${pct(m.eventful)}; coins left at the end: ${m.endCoins.toFixed(0)} each`);
  console.log('Fun terms:', Object.entries(m.terms).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
  console.log('Layout:', MAIN_TYPES.split('').reduce((a, c) => ((a[CODES[c]] = (a[CODES[c]] || 0) + 1), a), {}), 'trophy spots', TROPHY_CANDIDATES.join(','));
}
