// The minigame party: minigames on a loop, for as long as anybody wants. Everybody chooses together from the
// grid on the big screen (chooser.js), plays, and is back at the grid, where every placing has given points.
// Mixed into HostGame (see game.js), so `this` is the game.
import { MINIGAMES } from './minigames/index.js';
import { pictureOf } from './minigames/pictures.js';
import { ARCADE_POINTS } from '../shared/constants.js';
import { line, teaseFor } from './annaLines.js';
import { chooser } from './chooser.js';
import { shuffle } from './engine.js';
import { sfx } from './sfx.js';
import { music } from './music.js';
import { esc } from './hud.js';
import { tab } from '../shared/store.js';
import { count, listed, nth } from '../shared/svenska.js';

/** The order on the grid: no two neighbours look alike. (A minigame that isn't in the list comes last.) */
const ORDER = `
  coin-scramble slot-cars turntable-tumble incognito grid-collapse sketchy-signs
  hill-climb overpacked lights-out boiling-over drag-race paint-the-town
  pit-stop twang marshal-says annas-watching racing-line pack-the-boot
  pace-notes livery-code tow-tug photo-finish`.trim().split(/\s+/);
const at = (def) => (ORDER.includes(def.id) ? ORDER.indexOf(def.id) : ORDER.length);
const ON_THE_GRID = [...MINIGAMES].sort((a, b) => at(a) - at(b));

/** What has been played is remembered for this long (hours): an evening. */
const EVENING = 12;
const LOG_KEY = 'rallyparty-tonight';

/** A driver whose phone has been away for this long (seconds) sits the next one out, until they are back. */
const SITS_OUT = 45;

/** A driver's points, how often they came 1st, 2nd, 3rd…, and the minigames they were in. */
export const freshTally = () => ({ points: 0, places: [0, 0, 0, 0, 0, 0], games: 0 });

/** Who is ahead: most points, then most wins, then most second places… (0: there is nothing between them.) */
export function ahead(a, b) {
  if (a.points !== b.points) return b.points - a.points;
  const k = a.places.findIndex((n, i) => n !== b.places[i]);
  return k < 0 ? 0 : b.places[k] - a.places[k];
}

export const arcade = {
  /** Is this the minigame party, past the lobby? */
  get inArcade() {
    return !!this.mode.rush && !['lobby', 'resume'].includes(this.phase);
  },

  /**
   * Choose one, play it, choose again, until the big screen says that will do: then the podium. With ?rounds=N
   * nobody chooses: that many minigames in a row (those of ?mg=, or any) and the podium.
   */
  async runArcade(resume = null) {
    const { rounds } = this.settings;
    if (!resume) {
      this.games = 0;
      for (const p of this.drivers()) p.tally = freshTally();
    }
    this._news = null;
    this.placeAnna('race');
    this.board.world.onRound?.(0, 0);
    this.board.overview();
    if (rounds) {
      for (let n = this.games; n < rounds; n++) {
        await this.letIn();
        this.saveArcade();
        await this.playMinigame(this.forcedMinigame() || this.nextMinigame());
      }
      return this.finale();
    }
    this.newArcade = !resume;
    if (this.curtain.shut) this.openChooser(); // (straight from the podium)
    else await this.behindCurtain({ title: 'Minispelsfest!', sub: resume ? 'Vi fortsätter där vi var' : 'Ni väljer, ett i taget' }, () => this.openChooser());
    for (;;) {
      this.chooser.news();
      const def = await this.choice;
      if (!def) break;
      this.choice = null;
      this.sitOut();
      await this.playMinigame(def);
      if (!this.choice) this.openChooser(); // (it is on already, behind the curtain, unless something went wrong there)
    }
    if (this.games && this.table().length) return this.finale();
    this.phase = 'gameover';
    return this.backToLobby();
  },

  /** The grid is on the big screen. `this.choice` is what somebody picks from it: a minigame, or null for "that will do". */
  openChooser() {
    const { hud } = this;
    this.phase = 'choose';
    this.turnPlayer = null;
    this.choosing = false;
    this.choice = new Promise((resolve) => (this._choose = resolve));
    this.letIn();
    this.saveArcade();
    this.board.overview();
    music.mood('lobby');
    hud.setRound(0);
    const { tonight } = this;
    this.chooser?.close();
    this.chooser = chooser(hud, {
      tiles: ON_THE_GRID.map((def) => ({ id: def.id, name: def.name, picture: pictureOf(def.id), ...this.playedTonight(def) })),
      before: this._news, // (what the grid said when it was last seen: the news arrives in front of everybody)
      rows: this.table(),
      games: this.games,
      demo: !!this.demo,
      line: this.arcadeLine(),
      tease: teaseFor,
      onPick: (id) => this.pick(MINIGAMES.find((m) => m.id === id)),
      onAny: () => this.pickAny(),
      onEnd: () => this.endArcade(),
      onTakeOff: (id) => this.takeOff(id),
    });
    this._news = { rows: this.table(), tiles: new Map(tonight.map((x) => [x.id, this.playedTonight(x)])) };
    this.newArcade = false;
    this.sendChooser();
  },

  /** What Anna says over the grid. */
  arcadeLine() {
    if (this.newArcade) return line(this.demo ? 'arcadeStartDemo' : 'arcadeStart');
    const table = this.table();
    const top = table.filter((r) => r.place === 0).map((r) => r.player.name);
    const left = MINIGAMES.length - new Set(this.tonight.map((x) => x.id)).size;
    if (!left && !this._saidAll) {
      this._saidAll = true; // (once)
      return line('arcadeAll', { n: MINIGAMES.length });
    }
    if (this.games && table.length > 1 && Math.random() < 0.6) {
      if (top.length === table.length) return line('arcadeEven');
      return line(top.length > 1 ? 'arcadeTied' : 'arcadeLead', { name: listed(top), points: table[0].points });
    }
    return line('arcadeNext');
  },

  /** Somebody at the big screen has picked `def` (or in the demo, on the controller). */
  async pick(def) {
    if (this.phase !== 'choose' || this.choosing || !def) return;
    if (!this.players.some((p) => p.connected)) return this.hud.toast('Ingen mobil är uppkopplad än', 2500);
    this.choosing = true;
    sfx.reveal();
    this.chooser.picked(def.id, line('arcadePicked', { name: def.name }));
    this.sendAll(() => ({ screen: 'wait', title: def.name, text: 'Gör dig redo…' }));
    await this.engine.wait(1.1);
    this._choose(def);
  },

  /** Anna picks one: a light hops over the grid and stops at it. */
  async pickAny() {
    if (this.phase !== 'choose' || this.choosing) return;
    if (!this.players.some((p) => p.connected)) return this.hud.toast('Ingen mobil är uppkopplad än', 2500);
    this.choosing = true;
    const def = this.anyMinigame();
    this.sendAll(() => ({ screen: 'wait', title: 'Anna slumpar…', text: 'Håll tummarna!' }));
    this.chooser.say(line('arcadeAny'), true);
    // quick hops first, then slower and slower
    const route = shuffle(ON_THE_GRID.filter((d) => d !== def)).slice(0, 13);
    for (const [i, d] of [...route, def].entries()) {
      this.chooser.light(d.id);
      sfx.tick();
      await this.engine.wait(0.05 + 0.0015 * i * i);
    }
    this.choosing = false;
    return this.pick(def);
  },

  /** Any minigame, but not one that has been on this evening while there are others; then not one of the latest. */
  anyMinigame() {
    const last = new Map(this.tonight.map((x, i) => [x.id, i]));
    const fresh = MINIGAMES.filter((d) => !last.has(d.id));
    const longAgo = [...MINIGAMES].sort((a, b) => last.get(a.id) - last.get(b.id)).slice(0, Math.ceil(MINIGAMES.length / 2));
    return shuffle(fresh.length ? fresh : longAgo)[0];
  },

  /** That will do: the podium (or the lobby, if nothing has been played yet). */
  endArcade() {
    if (this.phase !== 'choose' || this.choosing) return;
    this.choosing = true;
    sfx.click();
    this._choose(null);
  },

  // --- the standings -----------------------------------------------------------------------------

  /**
   * Where everybody stands, the best first: { player, place, points, places, away }. Those who are level share a
   * place. Drivers who sit out are still in it.
   */
  table() {
    const all = this.drivers().filter((p) => this.players.includes(p) || p.tally?.games);
    const rows = all.map((player) => ({ player, ...(player.tally ||= freshTally()), away: !player.connected })).sort(ahead);
    rows.forEach((r, i) => (r.place = i && !ahead(rows[i - 1], r) ? rows[i - 1].place : i));
    return rows;
  },

  /** A minigame is over: points for the placings, instead of coins. Returns nothing: they are in `prize` of each row. */
  givePoints(rows) {
    this.games++;
    for (const r of rows) {
      const t = (r.player.tally ||= freshTally());
      r.prize = ARCADE_POINTS[r.place] ?? 1;
      t.points += r.prize;
      t.places[r.place] = (t.places[r.place] || 0) + 1;
      t.games++;
    }
  },

  saveArcade() {
    this.round = this.games + 1; // (the one that's next)
    this.checkpoint(this.round, 0);
  },

  /** Whoever has been away for a while sits out, and is in again when they are back (see late.js). The others play without a car that stands still. */
  sitOut() {
    const now = this.engine.liveMs();
    const gone = this.players.filter((p) => !p.connected && now - (p.disconnectedAt || 0) > SITS_OUT * 1000);
    if (gone.length === this.players.length) return;
    this.players = this.players.filter((p) => !gone.includes(p));
    for (const p of gone) {
      this.board.scene.remove(p.mesh);
      this.late.push(p);
    }
    if (gone.length) this.hud.toast(`${listed(gone.map((p) => esc(p.name)))} står över så länge`, 3000);
  },

  /** Something changed while the grid is on: a phone came or went. */
  updateChooser() {
    if (this.phase !== 'choose') return;
    const rows = this.table();
    if (this._news) this._news.rows = rows;
    this.chooser.standings(rows);
    if (!this.choosing) this.sendChooser();
  },

  /** On the phones, meanwhile: how it is going for you. In the demo, the list to choose from. */
  sendChooser() {
    const rows = this.table();
    const list = this.demo && ON_THE_GRID.map((def) => ({ id: def.id, name: def.name, picture: pictureOf(def.id), times: this.playedTonight(def).times }));
    this.sendAll((p) => {
      const i = rows.findIndex((r) => r.player === p);
      const r = rows[i];
      return {
        screen: 'arcade',
        games: this.games,
        place: r.place,
        of: rows.length,
        points: r.points,
        places: r.places.slice(0, 3),
        gap: this.games ? gapText(r, rows) : '',
        list: this.isVip(p) ? list : undefined,
      };
    });
  },

  // --- what has been played this evening, in whichever mode --------------------------------------

  /** [{ id, at, by: [{ name, color }] }], the latest last. It survives a reload of the page, and is gone with the tab. */
  get tonight() {
    if (!this._tonight) {
      let saved = null;
      try {
        saved = JSON.parse(tab.get(this.logKey));
      } catch {}
      this._tonight = sanitizeLog(saved);
    }
    return this._tonight;
  },

  get logKey() {
    return LOG_KEY + (this.demo ? '-demo' : '');
  },

  set tonight(log) {
    this._tonight = sanitizeLog(log);
    tab.set(this.logKey, JSON.stringify(this._tonight));
  },

  noteTonight(def, rows) {
    const by = rows.filter((r) => r.place === 0).map((r) => ({ name: r.player.name, color: r.player.color }));
    this.tonight = [...this.tonight, { id: def.id, at: Date.now(), by: by.length === rows.length && by.length > 1 ? [] : by }];
  },

  /** How often this one has been played this evening, and who won it last. */
  playedTonight({ id }) {
    const played = this.tonight.filter((x) => x.id === id);
    return { times: played.length, by: played.at(-1)?.by || [] };
  },

  // --- in and out of it --------------------------------------------------------------------------

  /** From the podium straight to the minigames, with the drivers who are here: a new count from zero. */
  async toMinigames() {
    if (this.phase !== 'gameover' || this._leaving) return;
    this._leaving = true;
    try {
      await this.behindCurtain({ title: 'Minispelsfest!', sub: 'Ni väljer, ett i taget' }, () => {
        const { mode } = this.settings;
        this.clearStage(true); // (a phone that has gone to sleep at the podium is only away: its driver is in still)
        if (mode !== 'rush') this.menuMode = mode; // (the lobby's menu goes back to it afterwards)
        Object.assign(this.settings, { mode: 'rush', rounds: 0 });
        this.startGame(null, true);
      });
    } finally {
      this._leaving = false;
    }
  },

  /** What the curtain says on the way back to the grid: who is ahead. */
  arcadeSign() {
    const table = this.table();
    if (!this.games || table.length < 2 || !table[0].points) return {};
    const top = table.filter((r) => r.place === 0);
    if (top.length === table.length) return { title: 'Dött lopp!', sub: `Alla har ${table[0].points} poäng` };
    const title = top.length > 2 ? `${top.length} i ledningen` : `${listed(top.map((r) => r.player.name))} leder`;
    return { title, sub: `${table[0].points} poäng` };
  },

  /** For the podium and the phones: "37 poäng · 3 segrar". */
  tallyText({ points, places }) {
    const best = places.findIndex((n) => n);
    const how = best < 0 ? '' : best ? ` · bäst: ${nth(best + 1)} plats` : ` · ${count(places[0], 'seger', 'segrar')}`;
    return `${points} poäng${how}`;
  },
};

/** How far it is to whoever leads, or to the next one for whoever does. */
function gapText(me, rows) {
  if (rows.length < 2) return '';
  const top = rows.filter((r) => r.place === 0 && r !== me).map((r) => r.player.name);
  if (me.place) {
    const behind = rows[0].points - me.points;
    return behind ? `${behind} poäng efter ${listed(top)}` : `Lika många poäng som ${listed(top)}, men sämre placeringar`;
  }
  if (top.length) return `Delad ledning med ${listed(top)}`;
  const lead = me.points - rows[1].points;
  return lead ? `Du leder med ${lead} poäng` : `Lika många poäng som ${rows[1].player.name}, men bättre placeringar`;
}

function sanitizeLog(log) {
  if (!Array.isArray(log)) return [];
  const since = Date.now() - EVENING * 3600 * 1000;
  return log
    .filter((x) => MINIGAMES.some((m) => m.id === x?.id) && x.at > since)
    .slice(-200)
    .map(({ id, at, by }) => ({ id, at, by: (Array.isArray(by) ? by : []).filter((w) => typeof w?.name === 'string').map(({ name, color }) => ({ name, color })) }));
}

/** A tally from a saved party, whole again. */
export function sanitizeTally(t) {
  const n = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
  return { points: n(t?.points), places: freshTally().places.map((_, i) => n(t?.places?.[i])), games: n(t?.games) };
}
