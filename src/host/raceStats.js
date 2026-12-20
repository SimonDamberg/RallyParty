// Race stats: what each driver did, for Anna's awards (A3) and the race report.
// Mixed into HostGame (see game.js), so `this` is the game.
import { AWARDS } from '../shared/constants.js';
import { WORLDS } from './world/worlds/index.js';
import { ordinal } from './hud.js';

export function freshStats() {
  return {
    mgCoins: 0, // coins won in minigames
    mgWins: 0,
    streak: 0, // minigame wins in a row, now
    bestStreak: 0,
    hazards: 0, // penalty and hazard spaces landed on
    distance: 0, // spaces driven
    lost: 0, // coins lost (not spent)
    worstLoss: null, // { coins, what, round }
    places: [], // standing after each round (0 = leader)
    quizWins: 0,
    predictions: 0, // right pit-wall calls
    betNet: 0, // coins won (or lost) betting on the pit wall
    itemsUsed: 0,
    reactions: 0,
    slipstreams: 0,
  };
}

/** How each award is measured. */
const AWARD_VALUE = {
  ace: (s) => s.mgCoins,
  magnet: (s) => s.hazards,
  marathon: (s) => s.distance,
  unlucky: (s) => s.lost,
};

export const raceStats = {
  resetStats() {
    for (const p of this.players) p.stats = freshStats();
    this.betRollover = 0;
    // Two of the four awards count this race; Anna names all four at the start.
    this.awardsInPlay = shuffleCopy(AWARDS).slice(0, 2);
  },

  /** Note a coin loss (not a purchase): the Unlucky star and the report's unluckiest moment. */
  noteLoss(p, coins, what) {
    if (!p.stats || coins <= 0) return;
    p.stats.lost += coins;
    if (what && (!p.stats.worstLoss || coins > p.stats.worstLoss.coins)) p.stats.worstLoss = { coins, what, round: this.round };
  },

  /** After each round: where everyone stands. */
  noteStandings() {
    this.standings().forEach((p, i) => p.stats?.places.push(i));
  },

  /** Minigame placings: coins, wins and win streaks. */
  noteMinigame(rows) {
    for (const r of rows) {
      const s = r.player.stats;
      if (!s) continue;
      s.mgCoins += r.prize;
      if (r.place === 0) {
        s.mgWins++;
        s.streak++;
        s.bestStreak = Math.max(s.bestStreak, s.streak);
      } else s.streak = 0;
    }
  },

  standings() {
    return [...this.players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
  },

  /** The two awards that count: who wins each (ties share it). */
  decideAwards() {
    return (this.awardsInPlay || []).map((award) => {
      const value = (p) => AWARD_VALUE[award.id](p.stats || freshStats());
      const best = Math.max(...this.players.map(value));
      const winners = best > 0 ? this.players.filter((p) => value(p) === best) : [];
      return { award, winners, value: best };
    });
  },

  /** The race report: final classification and three highlights, for the podium and the phones. */
  raceReport(rows) {
    const final = new Map(rows.map((r) => [r.player.id, r.place]));
    const highlights = [];
    // Biggest comeback: the furthest anyone climbed from their worst standing to the flag.
    let comeback = null;
    for (const p of this.players) {
      const worst = Math.max(...(p.stats?.places || [0]));
      const climb = worst - final.get(p.id);
      if (climb > 0 && (!comeback || climb > comeback.climb)) comeback = { p, climb, from: worst };
    }
    highlights.push(
      comeback
        ? { title: 'Biggest comeback', who: comeback.p, text: `${comeback.p.name} climbed from ${ordinal(comeback.from + 1)} to ${ordinal(final.get(comeback.p.id) + 1)}` }
        : { title: 'Lights to flag', who: rows[0].player, text: `${rows[0].player.name} never let go of the lead` },
    );
    // Best minigame streak
    const st = (p, k) => p.stats?.[k] || 0;
    const ace = [...this.players].sort((a, b) => st(b, 'bestStreak') - st(a, 'bestStreak') || st(b, 'mgWins') - st(a, 'mgWins') || st(b, 'mgCoins') - st(a, 'mgCoins'))[0];
    if (st(ace, 'bestStreak') > 1) highlights.push({ title: 'Best minigame streak', who: ace, text: `${ace.name} won ${ace.stats.bestStreak} minigames in a row` });
    else if (st(ace, 'mgWins')) highlights.push({ title: 'Most minigame wins', who: ace, text: `${ace.name} won ${ace.stats.mgWins} minigame${ace.stats.mgWins === 1 ? '' : 's'}` });
    // Unluckiest moment: the biggest single coin loss
    const unlucky = this.players.filter((p) => p.stats?.worstLoss).sort((a, b) => b.stats.worstLoss.coins - a.stats.worstLoss.coins)[0];
    if (unlucky) {
      const w = unlucky.stats.worstLoss;
      highlights.push({ title: 'Unluckiest moment', who: unlucky, text: `${unlucky.name} lost ${w.coins} coins to ${w.what}${w.round ? ` in round ${w.round}` : ''}` });
    }
    // High roller: the best (or worst) gambler on the pit wall; else the best guesser
    const roller = [...this.players].sort((a, b) => Math.abs(st(b, 'betNet')) - Math.abs(st(a, 'betNet')))[0];
    const oracle = [...this.players].sort((a, b) => st(b, 'predictions') - st(a, 'predictions'))[0];
    if (highlights.length < 3 && Math.abs(st(roller, 'betNet')) >= 10) {
      const n = roller.stats.betNet;
      highlights.push({ title: n > 0 ? 'High roller' : 'Feeding the pot', who: roller, text: `${roller.name} ${n > 0 ? 'won' : 'lost'} ${Math.abs(n)} coins betting on the pit wall` });
    } else if (highlights.length < 3 && st(oracle, 'predictions'))
      highlights.push({ title: 'Pit-wall oracle', who: oracle, text: `${oracle.name} called ${oracle.stats.predictions} thing${oracle.stats.predictions === 1 ? '' : 's'} right on the pit wall` });
    const world = WORLDS.find((w) => w.id === this.settings.world);
    return {
      date: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }),
      title: this.mode.name,
      world: world?.name || '',
      rounds: this.settings.rounds,
      rush: !!this.mode.rush,
      rows: rows.map((r) => ({ name: r.player.name, car: r.player.car, color: r.player.color, place: r.place, trophies: r.player.trophies, coins: r.player.coins })),
      highlights: highlights.slice(0, 3).map((h) => ({ title: h.title, text: h.text, color: h.who.color })),
      awards: (this.awardResults || []).map((a) => ({ name: a.award.name, winners: a.winners.map((p) => p.name) })),
    };
  },
};

function shuffleCopy(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
