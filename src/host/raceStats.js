// Race stats: what each driver did, for Anna's awards (A3) and the race report.
// Mixed into HostGame (see game.js), so `this` is the game.
import { AWARDS } from '../shared/constants.js';
import { WORLDS } from './world/worlds/index.js';
import { nth, count, listed } from '../shared/svenska.js';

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
    if (this.mode.rush) return this.table().forEach((r) => r.player.stats?.places.push(r.place));
    this.standings().forEach((p, i) => p.stats?.places.push(i));
  },

  /** Minigame placings: coins (or points), wins and win streaks. */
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

  /** What there is to tell about a minigame party: who was always second, and who carried the red lantern. */
  partyHighlights() {
    const rows = this.table();
    const last = rows.length - 1;
    const most = (k) => [...rows].sort((a, b) => b.places[k] - a.places[k])[0];
    const silver = last > 1 && most(1);
    const lantern = last > 1 && most(last);
    return [
      silver && silver.places[1] > 1 && { title: 'Evig tvåa', who: silver.player, text: `${silver.player.name} kom tvåa ${count(silver.places[1], 'gång', 'gånger')}` },
      lantern && lantern.places[last] > 1 && { title: 'Röda lyktan', who: lantern.player, text: `${lantern.player.name} kom sist ${count(lantern.places[last], 'gång', 'gånger')}, med ett leende` },
    ].filter(Boolean);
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
        ? { title: 'Största upphämtningen', who: comeback.p, text: `${comeback.p.name} tog sig från ${nth(comeback.from + 1)} till ${nth(final.get(comeback.p.id) + 1)} plats` }
        : { title: 'Från start till mål', who: rows[0].player, text: `${listed(rows.filter((r) => r.place === 0).map((r) => r.player.name))} släppte aldrig ledningen` },
    );
    // Best minigame streak
    const st = (p, k) => p.stats?.[k] || 0;
    const ace = [...this.players].sort((a, b) => st(b, 'bestStreak') - st(a, 'bestStreak') || st(b, 'mgWins') - st(a, 'mgWins') || st(b, 'mgCoins') - st(a, 'mgCoins'))[0];
    if (st(ace, 'bestStreak') > 1) highlights.push({ title: 'Längsta segersviten', who: ace, text: `${ace.name} vann ${ace.stats.bestStreak} minispel i rad` });
    else if (st(ace, 'mgWins')) highlights.push({ title: 'Flest vunna minispel', who: ace, text: `${ace.name} vann ${ace.stats.mgWins} minispel` });
    // Unluckiest moment: the biggest single coin loss
    const unlucky = this.players.filter((p) => p.stats?.worstLoss).sort((a, b) => b.stats.worstLoss.coins - a.stats.worstLoss.coins)[0];
    if (unlucky) {
      const w = unlucky.stats.worstLoss;
      highlights.push({ title: 'Värsta oturen', who: unlucky, text: `${unlucky.name} förlorade ${w.coins} mynt på ${w.what}${w.round ? ` i runda ${w.round}` : ''}` });
    }
    if (this.mode.rush) highlights.push(...this.partyHighlights());
    // High roller: the best (or worst) gambler on the pit wall; else the best guesser
    const roller = [...this.players].sort((a, b) => Math.abs(st(b, 'betNet')) - Math.abs(st(a, 'betNet')))[0];
    const oracle = [...this.players].sort((a, b) => st(b, 'predictions') - st(a, 'predictions'))[0];
    if (highlights.length < 3 && Math.abs(st(roller, 'betNet')) >= 10) {
      const n = roller.stats.betNet;
      highlights.push({ title: n > 0 ? 'Storspelaren' : 'Pottens bästa vän', who: roller, text: `${roller.name} ${n > 0 ? 'vann' : 'förlorade'} ${Math.abs(n)} mynt på vadslagningen` });
    } else if (highlights.length < 3 && st(oracle, 'predictions'))
      highlights.push({ title: 'Oraklet', who: oracle, text: `${oracle.name} tippade rätt ${count(oracle.stats.predictions, 'gång', 'gånger')}` });
    const world = WORLDS.find((w) => w.id === this.settings.world);
    return {
      date: new Date().toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }),
      title: this.mode.name,
      world: world?.name || '',
      rounds: this.settings.rounds,
      rush: !!this.mode.rush,
      games: this.mode.rush ? this.games : 0,
      rows: rows.map((r) => ({ name: r.player.name, car: r.player.car, color: r.player.color, place: r.place, trophies: r.player.trophies, coins: r.player.coins, points: r.points, places: r.places })),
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
