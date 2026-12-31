// Race resume: the big screen saves the race in this browser before every turn and every
// minigame, so a reload (a crashed tab, someone pressing F5, a phone that threw the demo
// away) picks the race up where it was. Mixed into HostGame (see game.js), so `this` is the game.
import { MINIGAMES } from './minigames/index.js';
import { WORLDS } from './world/worlds/index.js';
import { AWARDS } from '../shared/constants.js';
import { annaSvg } from '../shared/annaSvg.js';
import { esc, avatar } from './hud.js';
import { music } from './music.js';
import { grown } from './scale.js';
import { sanitizeTally } from './arcade.js';
import { modeById } from '../shared/constants.js';
import { count } from '../shared/svenska.js';

const KEY = 'rallyparty-race';
const VERSION = 1;
/** An unfinished race older than this is forgotten. */
const MAX_AGE_MS = 6 * 3600 * 1000;
/** Once every driver is back, the race carries on by itself after this long (seconds). */
const AUTO_GO = 4;

/**
 * The unfinished race saved in this browser, or null. Only one of the same kind (demo or
 * big screen) counts, and with `code`, only one in that room.
 */
export function loadRace({ code = null, demo = false } = {}) {
  let snap = null;
  try {
    snap = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {}
  if (!snap) return null;
  if (!whole(snap) || !(Date.now() - snap.at < MAX_AGE_MS)) {
    clearRace();
    return null;
  }
  if (!!snap.demo !== !!demo || (code && snap.code !== code)) return null;
  return snap;
}

/** Does the saved race have everything it takes to put it back? (An older version of the game may have saved less.) */
function whole(snap) {
  const { players, order, mgQueue, awardsInPlay, settings, round, turn, world } = snap;
  return (
    snap.v === VERSION &&
    [players, order, mgQueue, awardsInPlay].every(Array.isArray) &&
    players.length > 0 &&
    players.every((p) => p?.id && typeof p.name === 'string' && p.car?.primary && Number.isFinite(p.coins) && Number.isFinite(p.trophies)) &&
    Number.isFinite(settings?.rounds) &&
    Number.isFinite(round) &&
    Number.isFinite(turn) &&
    WORLDS.some((w) => w.id === world)
  );
}

export function clearRace() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

const BOT_CHANNEL = { send() {}, close() {} };

export const resumeRules = {
  /**
   * Save the race as it stands before turn `turn` of round `round` (turn = the number of
   * drivers: the minigame is next; turn = -1: the round's banner is next; round = rounds + 1:
   * only the finale is left). At the minigame party, `round` is the number of the next minigame.
   */
  checkpoint(round, turn) {
    const snap = {
      v: VERSION,
      at: Date.now(),
      code: this.code,
      demo: !!this.demo,
      world: this.board.world.info.id,
      settings: { mode: this.settings.mode, rounds: this.settings.rounds, menu: this.menuMode || null },
      tonight: this.tonight,
      round,
      turn,
      order: (this.order || []).map((p) => p.id),
      trophyNode: this.board.trophyNode,
      mgQueue: this.mgQueue.map((d) => d.id),
      mgForced: this.mgForced ?? null,
      betRollover: this.betRollover || 0,
      awardsInPlay: (this.awardsInPlay || []).map((a) => a.id),
      // (at the minigame party, those who sit out just now have their points still)
      players: [...this.players, ...this.late.filter((p) => p.tally?.games && this.mode.rush)].map((p) => ({
        id: p.id,
        name: p.name,
        asked: p.asked ?? p.name,
        car: p.car,
        coins: p.coins,
        trophies: p.trophies,
        item: p.item || null,
        turbo: !!p.turbo,
        node: p.node,
        bot: !!p.bot,
        skill: p.skill ?? null,
        stats: p.stats || null,
        tally: p.tally || null,
        played: p.played || [],
      })),
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(snap));
    } catch {}
  },

  /** Put the saved race back on the board: its drivers (phones offline until they rejoin), the trophy, the queue… */
  restoreRace(snap) {
    for (const p of this.players) this.board.scene.remove(p.mesh);
    const party = !!modeById(snap.settings.mode).rush;
    this.settings.mode = snap.settings.mode;
    // (the party used to be eight minigames long: one saved then goes on as it is now)
    this.settings.rounds = party && !this.roundsAsked ? 0 : snap.settings.rounds;
    this.menuMode = snap.settings.menu || null;
    if (snap.tonight?.length > this.tonight.length) this.tonight = snap.tonight; // (the browser was closed: this tab is a new one)
    this.players = snap.players.map((s) => ({
      id: s.id,
      name: s.name,
      asked: s.asked,
      car: s.car,
      color: s.car.primary,
      coins: s.coins,
      trophies: s.trophies,
      item: s.item,
      turbo: s.turbo,
      node: this.board.nodes[s.node] ? s.node : this.board.startNode,
      stats: s.stats,
      tally: party ? sanitizeTally(s.tally) : undefined,
      played: s.played || [],
      ch: BOT_CHANNEL,
      connected: s.bot,
      bot: s.bot || undefined,
      skill: s.skill ?? 0.5,
      view: s.bot ? null : { screen: 'wait', title: 'Välkommen tillbaka!', text: party ? 'Minispelen fortsätter strax.' : 'Loppet fortsätter strax där ni slutade.' },
      pending: null,
    }));
    for (const p of this.players) this.makeMesh(p);
    for (const node of new Set(this.players.map((p) => p.node))) this.arrangeOnNode(node, true);
    const byId = new Map(this.players.map((p) => [p.id, p]));
    this.order = snap.order.map((id) => byId.get(id)).filter(Boolean);
    if (snap.trophyNode != null && this.board.nodes[snap.trophyNode]) this.board.placeTrophy(snap.trophyNode);
    this.mgQueue = snap.mgQueue.map((id) => MINIGAMES.find((m) => m.id === id)).filter(Boolean);
    if (snap.mgForced != null) this.mgForced = snap.mgForced;
    this.betRollover = snap.betRollover || 0;
    this.awardsInPlay = snap.awardsInPlay.map((id) => AWARDS.find((a) => a.id === id)).filter(Boolean);
    if (this.awardsInPlay.length < 2) this.awardsInPlay = AWARDS.slice(0, 2);
    this.round = party ? snap.round : Math.min(snap.round, snap.settings.rounds);
    this.games = party ? Math.max(0, snap.round - 1) : 0;
  },

  /**
   * The big screen came back to an unfinished race: put it back on the board and wait for the
   * phones (they find the same room by themselves). It carries on by itself once everyone is
   * back, or when the big screen says so; or it is dropped for a new race.
   */
  offerResume(snap) {
    this.phase = 'resume';
    this.restoreRace(snap);
    this.resumeSnap = snap;
    this.board.overview();
    this.board.orbit = 0.15;
    this.hud.setRound(0);
    this.hud.renderPlayers(this.players, null, { hidden: true });
    this.placeAnna('lobby');
    this.board.world.onRound?.(Math.min(snap.round, snap.settings.rounds), snap.settings.rounds);
    const world = WORLDS.find((w) => w.id === snap.world)?.name || '';
    const party = !!this.mode.rush;
    const where = party
      ? count(this.games || 'Inga', 'minispel spelat', 'minispel spelade')
      : snap.round > snap.settings.rounds
        ? 'Bara prisutdelningen var kvar'
        : `Runda ${snap.round} av ${snap.settings.rounds}`;
    const panel = this.hud.showPanel(
      `
      <div class="resume">
        <div class="anna-says-fig">${annaSvg({ pose: 'wave', width: grown(120), talking: true })}</div>
        <div class="resume-main">
          <div class="kicker">${party ? 'Oavslutad minispelsfest' : 'Oavslutat lopp'}</div>
          <h2>Ska vi köra vidare?</h2>
          <p class="resume-where">${esc(where)}${world ? ` · ${esc(world)}` : ''} · sparat ${esc(ago(snap.at))}</p>
          <div class="resume-drivers"></div>
          <p class="hint resume-join">Mobilerna hittar tillbaka av sig själva. Saknas någon? Gå med i rum <b>${esc(this.code)}</b> med samma namn.</p>
          <div class="resume-actions">
            <button class="btn gold big resume-go">${party ? 'Fortsätt spela' : 'Fortsätt loppet'}</button>
            <button class="btn ghost resume-new">${party ? 'Till lobbyn' : 'Nytt lopp'}</button>
          </div>
          <p class="hint resume-status"></p>
        </div>
      </div>`,
      'resume-panel',
    );
    panel.querySelector('.resume-go').onclick = () => this.carryOn();
    panel.querySelector('.resume-new').onclick = () => this.dropResume();
    this.say(party ? 'resumeOfferArcade' : 'resumeOffer', {}, { pose: 'wave' });
    music.mood('lobby');
    this.updateResume();
  },

  /** The drivers on the resume card, and whether they are back; carry on once they all are. */
  updateResume() {
    if (this.phase !== 'resume') return;
    const panel = this.hud.el.panel;
    const list = panel.querySelector('.resume-drivers');
    if (!list) return;
    const humans = this.players.filter((p) => !p.bot);
    list.innerHTML = this.players
      .map(
        (p) =>
          `<div class="rd ${p.connected ? 'ok' : ''}" style="--c:${p.color}">${avatar(p, 54)}<span>${esc(p.name)}</span><b>${p.bot ? 'BOT' : p.connected ? 'TILLBAKA' : '…'}</b></div>`,
      )
      .join('');
    const back = humans.filter((p) => p.connected).length;
    panel.querySelector('.resume-go').disabled = !back;
    const status = panel.querySelector('.resume-status');
    clearInterval(this._resumeTick);
    if (back && back === humans.length) {
      // Everyone is back: off we go in a moment (the big screen can still pick a new race).
      let left = AUTO_GO;
      const tick = () => {
        if (this.phase !== 'resume') return clearInterval(this._resumeTick);
        if (this.paused) return;
        if (left <= 0) return this.carryOn();
        status.textContent = `Alla är tillbaka. Fortsätter om ${left}…`;
        left--;
      };
      tick();
      this._resumeTick = setInterval(tick, 1000);
    } else status.textContent = back ? `Väntar på ${humans.length - back} till · eller fortsätt utan dem (de kan gå med igen när som helst)` : 'Väntar på mobilerna…';
    for (const p of this.players) if (p.connected && !p.bot) this.sendView(p, p.view);
  },

  /** Pick the saved race up again. Drivers still away are driven for, until they rejoin. */
  carryOn() {
    if (this.phase !== 'resume' || !this.players.some((p) => p.connected && !p.bot)) return;
    clearInterval(this._resumeTick);
    const snap = this.resumeSnap;
    this.resumeSnap = null;
    this.startGame(snap);
  },

  /** Forget the saved race and open the lobby: drivers who are back keep their cars. */
  dropResume() {
    if (this.phase !== 'resume') return;
    clearInterval(this._resumeTick);
    clearRace();
    this.resumeSnap = null;
    this.order = null;
    this.board.trophy.visible = false;
    this.board.trophyNode = null;
    this.players = this.players.filter((p) => {
      const keep = p.connected && (!p.bot || this.demo);
      if (!keep) this.board.scene.remove(p.mesh);
      return keep;
    });
    this.hud.hidePanel();
    this.backToLobby();
  },
};

/** "nyss", "för 5 minuter sedan", "för 2 timmar sedan". */
function ago(at) {
  const min = Math.round((Date.now() - at) / 60000);
  if (min < 1) return 'nyss';
  if (min < 60) return `för ${count(min, 'minut', 'minuter')} sedan`;
  const h = Math.round(min / 60);
  return `för ${count(h, 'timme', 'timmar')} sedan`;
}
