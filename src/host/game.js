import * as THREE from 'three';
import { Engine, shuffle, disposeScene } from './engine.js';
import { Board, DiceBlock } from './world/board.js';
import { strikeMidnight } from './midnight.js';
import { Curtain } from './curtain.js';
import { showtime } from './showtime.js';
import { BoardEffects } from './world/boardEffects.js';
import { createCar, faceTowards } from './world/car.js';
import { BOARD_CAR_SCALE, SPACE_STYLE } from './world/board.js';
import { spreadTags } from './world/tags.js';
import { createPodium } from './world/podium.js';
import { createAnna } from './world/anna.js';
import { unclay } from './world/clay/kit.js';
import { line } from './annaLines.js';
import { BOT_NAMES, BOT_LEVELS, botCar, botSkill, botChoice, botUsesItem } from './bots.js';
import { turnRules } from './turnRules.js';
import { crowd } from './crowd.js';
import { raceStats } from './raceStats.js';
import { loadRace, clearRace, resumeRules } from './resume.js';
import { practiceRules, sanitizePlayed } from './practice.js';
import { rescue } from './rescue.js';
import { lateRules } from './late.js';
import { company } from './company.js';
import { arcade } from './arcade.js';
import { distance, isPitEntry } from './route.js';
import { music } from './music.js';
import { WORLDS, loadWorld } from './world/worlds/index.js';
import { Hud, esc } from './hud.js';
import { sfx, initAudio, toggleMute, keepAudioAlive, audioState, isMuted } from './sfx.js';
import { MINIGAMES } from './minigames/index.js';
import { loadPictures } from './minigames/pictures.js';
import { makeConfetti } from './minigames/common.js';
import { hostRoom, randomRoomCode, netMode, keepNet } from '../net/transport.js';
import { WAYS, palette } from '../shared/palette.js';
import { icons } from '../shared/carSvg.js';
import { device, tab } from '../shared/store.js';
import { whose, nth, count, listed } from '../shared/svenska.js';
import {
  CAR_COLORS,
  MAX_PLAYERS,
  START_COINS,
  TROPHY_COST,
  MINIGAME_PRIZES,
  MODES,
  DEFAULT_MODE,
  ITEMS,
  AWARDS,
  SLIPSTREAM,
  modeById,
  estimateMinutes,
  defaultCar,
  sanitizeCar,
  sameName,
} from '../shared/constants.js';

const params = new URLSearchParams(location.search);
// Single-device demo (?demo, inside the demo page's frame): one human on the controller
// next to the screen, against bot drivers the host plays itself.
const DEMO = params.has('demo');
/** Seconds a driver may take before the big screen can play on for them. */
const PATIENCE = 10;
const IN_FRAME = window.parent !== window;
const ANNA_SCALE = 0.9;
// A driver whose phone left the lobby keeps their place on the grid this long (ms).
const LOBBY_GRACE_MS = 30000;
// Where Anna stands for each shot, from the start line: [along the straight, outwards],
// and where that shot's camera roughly sits, so she can face it.
const ANNA_SPOTS = {
  lobby: { at: [-7, -5.2], cam: [7.5, 3.8] }, // on the infield grass, behind the grid
  lights: { at: [5.5, 5], cam: [-12.6, 3.6] }, // just past the gantry, outside the track
  race: { at: [-7, -5.2], cam: [-3, 14] }, // on the infield again: never between the camera and the cars
};

/** Was the game updated after this page was opened? Then the files it still has to load are gone. */
async function outdated() {
  const mine = document.querySelector('script[type=module][src]')?.getAttribute('src');
  try {
    const page = await (await fetch(location.pathname, { cache: 'no-store' })).text();
    return !!mine && page.includes('<script') && !page.includes(mine);
  } catch {
    return false; // (no internet: that is what's wrong, then)
  }
}

/**
 * The host is authoritative: it owns all game state, renders the 3D world,
 * and tells each phone which screen ("view") to show.
 */
export class HostGame {
  /** @param {import('./world/worlds/base.js').World} world the preloaded world to race in */
  constructor(root, world) {
    root.innerHTML = '<div class="stage"></div><div class="hud"></div>';
    this.engine = new Engine(root.querySelector('.stage'));
    this.hud = new Hud(root.querySelector('.hud'));
    this.hud.onWheelTick = () => sfx.click();
    this.hud.onLastSeconds = (s) => sfx.second(s);
    this.curtain = new Curtain(root.querySelector('.hud'));
    this.board = this.newBoard(world);
    this.fx = new BoardEffects(this.board.scene);
    this.dice = new DiceBlock();
    this.board.scene.add(this.dice.mesh);
    // Boten Anna, the race director, stands by the start line.
    this.anna = createAnna();
    this.anna.scale.setScalar(ANNA_SCALE);
    this.board.scene.add(this.anna);
    this.placeAnna('lobby');
    this.engine.setView(this.board.scene, this.board.camera);

    this.players = [];
    this.late = []; // drivers who came while the race was on (see late.js)
    this.styleBoardPieces();
    this.phase = 'lobby';
    this.demo = DEMO ? loadDemoSettings() : null;
    // A game mode (F1) sets the rounds: ?mode=quick|gp|long|endurance|rush picks one, ?rounds=N
    // overrides its rounds and ?rush is the minigame party (with ?rounds=N: so many of them in a row, see arcade.js).
    const asked = MODES.find((m) => m.id === params.get('mode'))?.id;
    const mode = params.has('rush') ? 'rush' : asked || this.demo?.mode || DEFAULT_MODE;
    this.roundsAsked = Number(params.get('rounds')) || 0; // (until another mode is picked in the menu)
    this.settings = { mode, rounds: this.roundsAsked || modeById(mode).rounds, world: world.info.id };
    this.polls = new Map(); // open questions everyone answers (quiz, vote, pit-wall bets)
    this.round = 0;
    this.camFollow = null;
    this.minigame = null;
    this.mgQueue = [];
    this.skipWait = null;

    this.board.orbit = 0.25;
    this.board.gridView(this.demo);
    this.board.snapCamera();
    // (each on its own: when one of them fails, the others go on)
    for (const step of [
      (dt, t) => {
        if (this.camFollow) this.board.camTarget.copy(this.camFollow.position);
        this.board.update(dt, t);
      },
      (dt) => spreadTags(this.players.flatMap((p) => p.mesh ?? []), this.board.camera, dt, this.camFollow),
      (dt, t) => this.fx.update(dt, t, this.board.camera),
      (dt, t) => this.dice.update(dt, t),
      (dt, t) => this.anna.userData.tick(dt, t),
      (dt, t) => this.players.forEach((p) => p.mesh?.userData.tick(dt, t)),
    ])
      this.engine.onUpdate((dt, t) => this.engine.scene === this.board.scene && step(dt, t));
    this.engine.onTrouble = () => this.noteTrouble();
    this.guardPicture();

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return; // (a key held down is one press)
      if (e.code === 'Space' && this.skipWait && !this.paused) {
        e.preventDefault();
        this.skipWait();
      }
      // Enter starts the race from the big screen (and goes back to the lobby after the podium)
      if (e.key === 'Enter' && !DEMO && !e.target.closest?.('select, input, button')) {
        if (this.phase === 'lobby' && !this.loadingWorld && this.players.some((p) => p.connected)) {
          initAudio();
          this.startGame();
        } else if (this.phase === 'resume') {
          initAudio();
          this.carryOn();
        } else if (this.phase === 'gameover') this.onward(!!this.mode.rush);
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select')) return;
      if (e.key === 'm' || e.key === 'M') this.toggleSound();
      if (e.key === 'n' || e.key === 'N') this.toggleMusic();
      if ((e.key === 'f' || e.key === 'F') && !DEMO) toggleFullscreen();
      if (e.key === 'p' || e.key === 'P') this.togglePause();
    });
    // A big screen that goes out of sight (another tab, the laptop's lid) stops drawing, so the
    // race stops with it, properly paused: nobody's turn runs out meanwhile.
    document.addEventListener('visibilitychange', () => document.hidden && this.canPause && this.togglePause(true));
    // Sound starts on the first click or key, and comes back whenever the browser pauses it.
    keepAudioAlive();
    music.start();
    if (!DEMO) {
      this.hud.audioTools({
        onSound: () => this.toggleSound(),
        onMusic: () => this.toggleMusic(),
        onFullscreen: document.documentElement.requestFullscreen ? toggleFullscreen : null,
        onPause: () => this.togglePause(),
      });
      // Nobody touches the big screen while everyone plays on their phones: keep it awake,
      // and keep the mouse pointer out of the picture.
      keepScreenAwake();
      hideIdleCursor();
      mouseLetsGo();
      const show = () => this.hud.setAudio({ sound: !isMuted(), music: music.enabled, locked: audioState() !== 'running' });
      show();
      setInterval(show, 700);
      setInterval(() => this.lookAround(), 1000);
    }
  }

  toggleSound() {
    initAudio();
    const off = toggleMute();
    this.hud.toast(off ? 'Ljudet av' : 'Ljudet på', 1200);
  }

  toggleMusic() {
    initAudio();
    this.hud.toast(music.toggle() ? 'Musiken på' : 'Musiken av', 1200);
  }

  // =========================================================================
  // Pause

  /** Where the game is (lobby, intro, turn, choose, mgVote, mgIntro, practice, minigame, mgResults, finale, gameover). */
  get phase() {
    return this._phase;
  }

  set phase(v) {
    this._phase = v;
    this.showPausable();
  }

  get paused() {
    return this.engine.paused;
  }

  /** A board for this world, which knows where the cars are (its trophy makes way for them). */
  newBoard(world) {
    const board = new Board(world);
    board.cars = () => (board === this.board ? this.players.map((p) => p.mesh).filter(Boolean) : []);
    return board;
  }

  /** A race can be paused, from the formation lights to the podium. */
  get canPause() {
    return !!this._phase && !['lobby', 'resume', 'choose', 'gameover'].includes(this._phase);
  }

  /**
   * Red flag: freeze the race (P, or the pause button), or carry on. Game time stops, so
   * every wait, tween, timer and minigame stays where it is; the phones show a paused card
   * and what they send meanwhile is held back until the race carries on.
   */
  togglePause(on = !this.paused, why = {}) {
    if (on === this.paused || (on && !this.canPause)) return;
    this.waits = null; // (see company.js)
    initAudio();
    this.engine.pause(on);
    document.body.classList.toggle('game-paused', on);
    music.duck(on);
    sfx.click();
    this.hud.pauseCard(on, {
      onResume: () => this.togglePause(false),
      onSkip: this.canSkipMinigame
        ? () => {
            this.togglePause(false);
            this.abandon();
          }
        : null,
      hint: DEMO ? '' : undefined,
      ...why,
    });
    for (const p of this.drivers()) if (p.connected && !p.bot) p.ch.send({ t: 'pause', on });
    this.showPausable();
    if (on) return;
    // Carry on with what the phones sent while the race stood still, then with anyone who left.
    const held = this._held || [];
    this._held = [];
    for (const [ch, msg] of held) this.onMessage(ch, msg);
    for (const poll of this.polls.values()) poll.check();
    this._checkReady?.();
  }

  /** The pause button on the big screen (and the demo page's) follows the game. */
  showPausable() {
    this.hud?.setPausable(this.canPause, this.paused);
    if (IN_FRAME) window.parent.postMessage({ rally: 'pause', can: this.canPause, on: !!this.engine?.paused }, location.origin);
  }

  // =========================================================================
  // Networking

  async open() {
    const asked = params.get('code');
    // An unfinished race saved in this browser (see resume.js): its world is already loaded.
    const race = loadRace({ code: asked, demo: DEMO });
    // A reloaded big screen opens the same room again, so the phones find their own way back.
    const saved = !asked && (race?.code || tab.get('rallyparty-room'));
    const key = tab.get('rallyparty-key') || Math.random().toString(36).slice(2);
    tab.set('rallyparty-key', key);
    for (let taken = 0, failed = 0; !this.server; ) {
      const code = asked || (saved && taken < 3 ? saved : randomRoomCode());
      try {
        this.server = await hostRoom(code, { key, patience: code === saved && !failed ? 4000 : undefined });
        this.code = code;
      } catch (e) {
        if (e.message === 'taken') taken++;
        else this.noRoomYet(++failed, e.message);
        // Just after a reload the old page can hold on to its room for a moment; and with the internet
        // (or the pairing server) away for a while, there is nothing for it but to try again.
        if (e.message !== 'taken' || code === saved || asked) await new Promise((r) => setTimeout(r, Math.min(1500 * (failed || 1), 6000)));
      }
    }
    this.hud.hidePanel();
    if (!asked) tab.set('rallyparty-room', this.code);
    // (served by this very computer, the phones need another address than "localhost": see tools/party.mjs)
    const base = document.querySelector('meta[name=party-address]')?.content || location.origin + location.pathname;
    this.joinUrl = `${base}?room=${this.code}${keepNet()}`;
    if (!this.demo) this.hud.setRoomCode(this.code, base);
    this.server.onConnection((ch) => {
      ch.on('data', (msg) => this.onMessage(ch, msg));
      ch.on('close', () => this.onDisconnect(ch));
    });
    window.__rally = this; // handy for debugging from the console
    if (race && race.world === this.board.world.info.id) {
      try {
        this.offerResume(race);
      } catch (e) {
        console.error('Could not put the saved race back', e);
        clearRace(); // (or every reload would end up here again)
        return location.reload();
      }
    } else this.showLobby();
    // The demo page waits for the room before it connects the controller.
    if (IN_FRAME) window.parent.postMessage({ rally: 'host-ready', code: this.code }, location.origin);
  }

  /** No answer from the pairing server, which hands the phones their way here: say so, and keep trying. */
  noRoomYet(tries, why) {
    this.hud.showPanel(
      `<h2>${why === 'browser-incompatible' ? 'Webbläsaren kan inte visa loppet' : 'Öppnar ett rum…'}</h2>
      <p>${why === 'browser-incompatible' ? 'Använd Chrome, Edge, Safari eller Firefox.' : 'Servern som kopplar ihop mobilerna svarar inte än. Har datorn internet?'}</p>
      <p class="hint">Provar igen av sig själv · försök ${tries + 1}</p>`,
      'room-panel',
    );
  }

  onMessage(ch, msg) {
    if (msg.t === 'join') return this.handleJoin(ch, msg);
    this.touchedAt = this.engine.liveMs() / 1000;
    const p = this.players.find((x) => x.ch === ch);
    if (!p) {
      const late = msg.t === 'car' && this.late.find((x) => x.ch === ch);
      return void (late && this.updateLateCar(late, msg.car));
    }
    // A paused race takes no moves: they wait until it carries on (reactions still fly).
    if (this.paused && msg.t !== 'emote') return void (this._held ||= []).push([ch, msg]);
    switch (msg.t) {
      case 'car':
        if (this.phase === 'lobby') this.updateCar(p, msg.car);
        break;
      case 'mode':
        if (this.phase === 'lobby' && this.isVip(p)) this.setMode(msg.value);
        break;
      case 'poll':
        this.polls.get(msg.id)?.answer(p, msg.value);
        break;
      case 'emote':
        if (this.phase !== 'lobby') this.react(p, msg.r);
        break;
      case 'world':
        if (this.phase === 'lobby' && this.isVip(p)) this.setWorld(msg.value);
        break;
      case 'bots':
        if (this.demo && this.phase === 'lobby' && this.isVip(p) && msg.value >= 1 && msg.value < MAX_PLAYERS) {
          this.demo.bots = Math.round(msg.value);
          saveDemoSettings(this.demo);
          this.syncBots();
        }
        break;
      case 'name': {
        // Demo: the player names themselves in the Race tab (bots keep their names).
        const name = String(msg.value || '').trim().slice(0, 12);
        if (!this.demo || this.phase !== 'lobby' || p.bot || !name) break;
        const clash = this.players.find((x) => x !== p && x.name.toLowerCase() === name.toLowerCase());
        if (clash && !clash.bot) break;
        p.name = p.asked = name;
        if (clash) {
          // The player took a bot's name: the bot picks another one.
          clash.name = BOT_NAMES.find((n) => !this.players.some((x) => x.name.toLowerCase() === n.toLowerCase())) || `Bot ${this.players.indexOf(clash)}`;
          this.makeMesh(clash);
        }
        this.rename(p);
        p.mesh.userData.cheer(0.6);
        this.refreshLobby();
        break;
      }
      case 'level':
        if (this.demo && this.phase === 'lobby' && this.isVip(p) && BOT_LEVELS[msg.value]) {
          this.demo.level = msg.value;
          saveDemoSettings(this.demo);
          this.syncBots();
        }
        break;
      case 'start':
        if (this.phase === 'lobby' && this.isVip(p) && !this.loadingWorld) this.startGame();
        else if (this.phase === 'gameover' && this.isVip(p)) this.onward(!!msg.arcade);
        break;
      case 'pick':
        // (in the demo the controller chooses too: the big screen is small there)
        if (this.phase !== 'choose' || !this.isVip(p)) break;
        if (msg.id === 'any') this.pickAny();
        else if (msg.id === 'end') this.endArcade();
        else this.pick(MINIGAMES.find((m) => m.id === msg.id));
        break;
      case 'ready':
        if (this.phase === 'mgIntro' && !p.ready) {
          p.ready = true;
          this.hud.updateReady(this.players);
          this.sendView(p, { ...p.view, ready: true });
          this._checkReady?.();
        }
        break;
      case 'act':
        if (p.pending && p.pending.kinds.includes(msg.kind)) {
          const { resolve } = p.pending;
          p.pending.cancel();
          resolve(msg);
        }
        break;
      default:
        if ((this.phase === 'minigame' || this.phase === 'practice') && this.minigame)
          try {
            this.minigame.input(p, msg);
          } catch (e) {
            console.error('A minigame did not understand', msg, e);
          }
    }
  }

  handleJoin(ch, msg) {
    if (this.drivers().some((x) => x.ch === ch)) return; // (this phone has its seat)
    const asked = String(msg.name || '').trim().slice(0, 12);
    let p = msg.pid && this.players.find((x) => x.id === msg.pid);
    // A different person on the same device (shared storage) must not take over a live player.
    if (p && p.connected && p.asked !== asked) p = null;
    // The line broke before this phone heard that it is in: still the same driver.
    if (!p && msg.key) p = this.players.find((x) => x.key === msg.key) || null;
    // A phone that lost its player id mid-race (a new tab, or the big screen came back in a new
    // room) gets its car back by name, if that driver is away.
    if (!p && this.phase !== 'lobby' && asked)
      p = this.players.find((x) => !x.bot && !x.connected && sameName(x.asked || x.name, asked)) || null;
    if (p) {
      // Reconnecting phone (refresh, wake from sleep...)
      const old = p.ch;
      clearTimeout(p.dropTimer);
      p.ch = ch;
      p.key = msg.key;
      p.connected = true;
      p.noShow = false;
      p.played = sanitizePlayed([...(p.played || []), ...(msg.played || [])]);
      this.letGo(old, ch);
      if (asked && asked !== p.asked) {
        p.asked = asked;
        if (this.phase === 'lobby') this.rename(p);
      }
      ch.send({ t: 'welcome', pid: p.id, code: this.code });
      this.sendView(p, p.view);
      ch.send({ t: 'pause', on: this.paused });
      if (this.phase === 'lobby') this.refreshLobby();
      else this.refreshPlayers();
      if (this.phase === 'resume') this.updateResume();
      this.hud.toast(`${esc(p.name)} är tillbaka!`);
      return;
    }
    if (this.phase !== 'lobby') return this.joinLate(ch, msg, asked);
    // Somebody who closed the page and opened it in another browser gets their place back at once. And in a
    // full room, whoever is here goes before whoever left.
    const away = this.players.filter((x) => !x.connected && !x.bot).sort((a, b) => a.disconnectedAt - b.disconnectedAt);
    const same = away.find((x) => sameName(x.asked, asked));
    const gone = same || (this.players.length >= MAX_PLAYERS && away[0]);
    if (gone) this.dropFromLobby(gone);
    if (this.players.length >= MAX_PLAYERS) {
      ch.send({ t: 'reject', reason: `Rummet är fullt (högst ${MAX_PLAYERS} förare).` });
      return setTimeout(() => ch.close(), 500);
    }
    p = this.newDriver(ch, { ...msg, car: msg.car || same?.car }, asked);
    const { name } = p;
    this.players.push(p);
    this.makeMesh(p);
    this.arrangeOnNode(p.node, true);
    ch.send({ t: 'welcome', pid: p.id, code: this.code });
    sfx.join();
    p.mesh.userData.cheer(1);
    this.anna.userData.look(p.mesh.position);
    setTimeout(() => this.anna.userData.look(null), 2500);
    if (this.demo) this.syncBots(true);
    else this.say('join', { name }, { pinned: true, pose: 'wave' });
    this.refreshLobby();
  }

  /** A driver turned up on another line: the page that had the car lets go of it, or the two would fight over it. */
  letGo(old, ch) {
    if (!old || old === ch) return;
    old.send({ t: 'moved' });
    setTimeout(() => old.close(), 500);
  }

  /** In the lobby, a driver gets the name they asked for, or the nearest to it that is free. */
  rename(p) {
    p.name = '';
    p.name = this.uniqueName(p.asked);
    this.makeMesh(p);
    this.arrangeOnNode(p.node, true);
  }

  /** "Ada 2" was the same Ada in another browser? Once the first one is gone, she can have her name back. */
  tidyNames() {
    for (const p of this.players) if (p.asked && p.name !== p.asked && this.uniqueName(p.asked) === p.asked) this.rename(p);
  }

  /** A driver for a phone that has just joined. */
  newDriver(ch, msg, asked) {
    // Two drivers called Ada? The second one races as "Ada 2".
    const others = this.drivers();
    const name = this.uniqueName(asked || `Förare ${others.length + 1}`);
    const used = others.map((x) => x.car.primary);
    const free = CAR_COLORS.filter((c) => !used.includes(c.hex));
    // The phone brings the car its driver built last time, if that paint is still free.
    const car = sanitizeCar(msg.car, defaultCar(free[0].hex, others.length), used);
    return {
      id: 'p' + Math.random().toString(36).slice(2, 10),
      key: msg.key,
      name,
      asked,
      car,
      color: car.primary,
      coins: START_COINS,
      trophies: 0,
      node: this.board.startNode,
      ch,
      connected: true,
      view: null,
      pending: null,
      played: sanitizePlayed(msg.played), // the minigames this phone has played before (practice.js)
    };
  }

  /** `name`, or "name 2", "name 3"… when another driver already has it. */
  uniqueName(base) {
    const taken = (n) => this.drivers().some((x) => x.name.toLowerCase() === n.toLowerCase());
    let name = base;
    for (let k = 2; taken(name) && k < 100; k++) name = `${base.slice(0, 12 - String(k).length - 1).trim()} ${k}`;
    return name;
  }

  // =========================================================================
  // Demo bots

  /** Add or remove bots to match the demo settings; `entrance` rolls them in one by one. */
  syncBots(entrance = false) {
    if (!this.demo || this.phase !== 'lobby') return;
    const want = Math.min(this.demo.bots, MAX_PLAYERS - this.players.filter((p) => !p.bot).length);
    let bots = this.players.filter((p) => p.bot);
    for (const b of bots.slice(want)) {
      this.board.scene.remove(b.mesh);
      this.players.splice(this.players.indexOf(b), 1);
    }
    const missing = want - Math.min(want, bots.length);
    const reskill = () => {
      bots = this.players.filter((p) => p.bot);
      bots.forEach((b, i) => (b.skill = botSkill(this.demo.level, i, bots.length)));
    };
    const add = (k) => {
      if (this.phase !== 'lobby' || this.players.filter((p) => p.bot).length >= want) return;
      this.addBot();
      reskill();
      this.arrangeOnNode(this.board.startNode, true);
      this.refreshLobby();
      if (entrance && k === missing - 1) setTimeout(() => this.phase === 'lobby' && this.say('demoBots', { bots: count(want, 'bot', 'botar') }, { pinned: true, pose: 'present' }), 500);
    };
    for (let k = 0; k < missing; k++) entrance ? setTimeout(() => add(k), 450 + k * 380) : add(k);
    reskill();
    this.arrangeOnNode(this.board.startNode, true);
    this.refreshLobby();
  }

  addBot() {
    const taken = this.players.map((x) => x.car.primary);
    const name = BOT_NAMES.find((n) => !this.players.some((x) => x.name.toLowerCase() === n.toLowerCase())) || `Bot ${this.players.length}`;
    const car = botCar(taken, this.players.length, this.players.map((x) => x.car.type));
    const p = {
      id: 'b' + Math.random().toString(36).slice(2, 10),
      name,
      car,
      color: car.primary,
      coins: START_COINS,
      trophies: 0,
      node: this.board.startNode,
      ch: { send() {}, close() {} },
      connected: true,
      view: null,
      pending: null,
      bot: true,
      skill: 0.5,
    };
    this.players.push(p);
    this.makeMesh(p);
    sfx.join();
    p.mesh.userData.cheer(0.8);
    return p;
  }

  onDisconnect(ch) {
    const p = this.players.find((x) => x.ch === ch);
    if (!p) {
      const late = this.late.find((x) => x.ch === ch);
      if (late) late.connected = false; // (their place is kept, should they come back)
      return;
    }
    p.connected = false;
    p.disconnectedAt = this.engine.liveMs();
    if (this.phase === 'minigame' || this.phase === 'practice') this.minigame?.input(p, { t: 'joy', x: 0, y: 0 });
    // Don't keep everyone waiting on a phone that's gone: a vote, the quiz, a bet, the ready-up
    // (while paused, that waits until the race carries on).
    if (!this.paused) {
      for (const poll of this.polls.values()) poll.check();
      this._checkReady?.();
    }
    if (this.phase === 'resume') this.updateResume();
    else if (this.phase === 'lobby') {
      this.refreshLobby();
      // A driver who closed the page leaves the grid after a while (and frees their paint).
      clearTimeout(p.dropTimer);
      p.dropTimer = setTimeout(() => this.dropFromLobby(p), LOBBY_GRACE_MS);
    } else {
      this.refreshPlayers();
      this.hud.toast(`${esc(p.name)} tappade kontakten, men kan gå med igen med koden ${this.code}`, 4000);
    }
  }

  /** The big screen takes somebody off the grid: a guest who went home, or a page that was left open somewhere. */
  takeOff(id) {
    const p = this.drivers().find((x) => x.id === id && !x.bot);
    if (!p || !['lobby', 'choose'].includes(this.phase)) return;
    const { ch } = p;
    ch.send({ t: 'reject', reason: 'Storskärmen plockade bort dig från startplattan. Du kan gå med igen.' });
    setTimeout(() => ch.close(), 500);
    p.connected = false;
    if (this.phase === 'lobby') return this.dropFromLobby(p);
    // (between two minigames)
    this.board.scene.remove(p.mesh);
    this.players = this.players.filter((x) => x !== p);
    this.late = this.late.filter((x) => x !== p);
    this.updateChooser();
  }

  dropFromLobby(p) {
    if (p.connected || this.phase !== 'lobby' || !this.players.includes(p)) return;
    this.board.scene.remove(p.mesh);
    this.players.splice(this.players.indexOf(p), 1);
    this.tidyNames();
    this.arrangeOnNode(this.board.startNode, true);
    this.refreshLobby();
  }

  /**
   * Only the demo has a VIP: there the controller next to the screen is the only way to set up
   * the race. In a real game the big screen starts it, so nobody's phone runs the show.
   */
  isVip(p) {
    return !!this.demo && this.players.find((x) => x.connected && !x.bot) === p;
  }

  me(p) {
    const points = this.inArcade ? (p.tally?.points ?? 0) : undefined; // (there it's points, and no coins)
    return { name: p.name, color: p.color, car: p.car, coins: p.coins, trophies: p.trophies, item: this.itemCard(p), points };
  }

  /** The game mode, with the rounds actually set (?rounds=N can override the mode's). */
  get mode() {
    return { ...modeById(this.settings.mode), rounds: this.settings.rounds };
  }

  setMode(id) {
    if (this.phase !== 'lobby' || !MODES.some((m) => m.id === id)) return;
    this.settings.mode = id;
    this.settings.rounds = modeById(id).rounds;
    this.roundsAsked = 0;
    if (this.mode.rush) loadPictures();
    if (this.demo) saveDemoSettings(Object.assign(this.demo, { mode: id }));
    this.refreshLobby();
  }

  /** The modes as the lobby shows them: with their length for this many drivers, and Anna's pick. */
  modeList() {
    const n = Math.max(1, this.players.filter((p) => p.connected).length);
    return MODES.map((own) => {
      const m = own.id === this.settings.mode ? this.mode : own;
      return { id: m.id, name: m.name, blurb: m.rush ? `välj fritt bland ${MINIGAMES.length} minispel, så länge ni vill` : count(m.rounds, 'runda', 'rundor'), rush: !!m.rush, minutes: estimateMinutes(m, n), pick: m.id === DEFAULT_MODE };
    });
  }

  /** Screen position (px) of a 3D point, `lift` metres above it. */
  screenPoint(pos, lift = 1.8) {
    const v = pos.clone().add(new THREE.Vector3(0, lift, 0)).project(this.engine.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null;
    const r = this.engine.renderer.domElement.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height };
  }

  /** Show `view` on player p's phone (and remember it for reconnects). */
  sendView(p, view) {
    p.view = view;
    if (p.connected && view) p.ch.send({ t: 'view', view, me: this.me(p) });
  }

  sendAll(viewFn) {
    for (const p of this.players) this.sendView(p, viewFn(p));
  }

  /** Re-send current views (e.g. after coin changes) so phones show fresh stats. */
  refreshPlayers(activeId = this._activeId) {
    this._activeId = activeId;
    this.hud.renderPlayers(this.players, activeId, { hidden: this.phase === 'lobby' || this.phase === 'resume' || !!this.mode.rush || this.engine.scene !== this.board.scene });
    for (const p of this.players) this.sendView(p, p.view);
    this.updateChooser();
  }

  /**
   * Ask player p for an action from their phone. Resolves with the action
   * message, or with `auto` if they time out or stay disconnected, or when the big screen has waited
   * long enough and plays on for them (Space). The banner's second line (`said`, while all is well)
   * says what we are waiting for.
   */
  ask(p, view, { kinds, timeout = 45, auto = {}, bot = null, think = 0.7, said = this.hud.el.bannerSub.textContent }) {
    return new Promise((resolve) => {
      // Real time, but not while paused (see Engine.liveMs).
      const clock = () => this.engine.liveMs();
      const started = clock();
      let hint = '';
      const tell = (text) => {
        if (text !== hint) this.hud.bannerSub((hint = text) || said);
      };
      const playOn = () => {
        cancel();
        resolve({ ...auto, auto: true });
      };
      const timer = setInterval(() => {
        const waited = (clock() - started) / 1000;
        const away = p.connected ? 0 : (clock() - Math.max(p.disconnectedAt || 0, started)) / 1000;
        if (away > this.graceFor(p)) p.noShow = true;
        if (waited > timeout || p.noShow) return playOn();
        const slow = p.connected && waited > PATIENCE && !this.demo && !p.bot;
        if (slow && !this.skipWait) {
          this.skipWait = playOn;
          this.feel(p, 'Din tur!', 'great');
        }
        tell(!p.connected ? this.awayHint(p) : slow ? `Mellanslag spelar vidare åt ${p.name}` : '');
      }, 250);
      const cancel = () => {
        clearInterval(timer);
        if (this.skipWait === playOn) this.skipWait = null;
        p.pending = null;
      };
      p.pending = { kinds, resolve, cancel };
      this.sendView(p, view);
      // A bot thinks for a moment (in game time), then answers like a phone would.
      if (p.bot)
        this.engine.wait(think + Math.random() * 0.9).then(() => {
          if (p.pending?.resolve !== resolve) return;
          cancel();
          resolve({ t: 'act', kind: kinds[0], ...(bot ? bot() : auto) });
        });
    });
  }

  /**
   * Seconds the race waits for a phone that is away: time enough to find it in a pocket and wake it up. A
   * driver who didn't turn up for their last turn gets less, and once they have missed something in
   * this turn, it plays on without them.
   */
  graceFor(p) {
    return p.noShow ? 1 : [12, 8, 3][Math.min(p.awayTurns || 0, 2)];
  }

  awayHint(p) {
    return p.noShow || p.awayTurns > 1 ? `${p.name} är borta: loppet går vidare` : `Ta fram mobilen, ${p.name}!`;
  }

  // =========================================================================
  // Boten Anna

  /** Stand Anna by the start straight, facing the camera of the given shot. */
  placeAnna(spot = 'lobby') {
    const { board, anna } = this;
    const own = spot === 'lobby' && board.world.lobby?.anna; // (a world with a lobby of its own)
    const n = board.nodes[0];
    const out = board._startOutward();
    const { at, cam } = ANNA_SPOTS[spot] || ANNA_SPOTS.lobby;
    const spotAt = (a, o) => n.pos.clone().addScaledVector(n.dir, a).addScaledVector(out, o).setY(0);
    const place = ([x, z]) => new THREE.Vector3(x, 0, z);
    anna.position.copy(own ? place(own.at) : spotAt(...at));
    const face = (own ? place(own.face) : spotAt(...cam)).sub(anna.position);
    anna.rotation.set(0, Math.atan2(face.x, face.z), 0);
    anna.userData.look(null);
    anna.visible = true;
  }

  /**
   * Screen point (px) just above the 3D Anna's head, or null when she is out of shot.
   * With `settled`, for where the board camera is heading rather than where it is now.
   */
  annaScreenPoint(settled = false) {
    const { engine, anna, board } = this;
    if (!anna.visible || anna.parent !== engine.scene) return null;
    let cam = engine.camera;
    if (settled && engine.scene === board.scene) {
      cam = this._annaCam ||= cam.clone();
      cam.copy(engine.camera);
      const look = new THREE.Vector3();
      board.wanted(look, cam.position);
      cam.lookAt(look);
      cam.updateMatrixWorld();
    }
    const head = anna.localToWorld(new THREE.Vector3(0, 3.55, 0));
    const v = head.project(cam);
    if (v.z > 1 || Math.abs(v.x) > 0.95 || v.y > 0.98 || v.y < -0.9) return null;
    const r = engine.renderer.domElement.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height };
  }

  /**
   * Anna says a line from annaLines.js. When the 3D Anna is in shot her bubble
   * is pinned over her head and her mouth moves; otherwise she pops up in the
   * corner of the screen. Returns the seconds the line stays up.
   */
  say(key, vars = {}, { pose = 'idle', ms, pinned = false } = {}) {
    const text = line(key, vars);
    this._saidAt = performance.now();
    const at = pinned && this.annaScreenPoint(true);
    if (at && this.phase === 'lobby' && this.hud.covers(at)) return 0; // (a narrow screen: the lobby's card is in front of her)
    if (at) {
      const secs = this.hud.say(text, { ms, at: () => this.annaScreenPoint() });
      this.anna.userData.talk(Math.min(secs, 0.8 + text.length * 0.045));
      if (pose !== 'idle') this.anna.userData.pose(pose, secs);
      return secs;
    }
    return this.hud.say(text, { pose, ms });
  }

  // =========================================================================
  // Lobby

  showLobby() {
    this.phase = 'lobby';
    // Anna welcomes the room, then chats every so often while it's quiet.
    clearInterval(this._chat);
    const idle = this.demo ? 'demoIdle' : 'lobbyIdle';
    // (in the last days of the year she knows where she would race)
    const today = new Date();
    const newYear = () => today.getMonth() === 11 && today.getDate() >= 29 && this.settings.world !== 'nye';
    setTimeout(() => this.phase === 'lobby' && !this.players.length && this.say(newYear() ? 'newYear' : idle, {}, { pinned: true, pose: 'wave' }), 900);
    this._chat = setInterval(() => {
      if (this.phase !== 'lobby') return clearInterval(this._chat);
      if (performance.now() - (this._saidAt || 0) < 9000) return;
      const count = this.players.filter((p) => p.connected).length;
      const pick = this.modeList().find((m) => m.pick);
      const r = Math.random();
      const key = count && r < 0.3 && !this.demo ? 'ready' : count > 1 && r < 0.55 ? 'modePick' : r > 0.8 && newYear() ? 'newYear' : idle;
      this.say(key, { count, mode: pick.name, min: pick.minutes }, { pinned: true, pose: Math.random() < 0.5 ? 'wave' : 'present' });
    }, 2500);
    this.hud.setRound(0);
    this.hud.renderPlayers(this.players, null, { hidden: true });
    music.mood('lobby');
    // The demo has no room to join: the controller next to the screen sets up the race.
    if (this.demo) {
      this.hud.hidePanel();
      return this.refreshLobby();
    }
    setTimeout(loadPictures, 4000); // (the minigames' pictures: there when the grid is, and after the lobby itself)
    this.hud.lobby({
      code: this.code,
      joinUrl: this.joinUrl,
      players: this.players,
      modes: this.modeList(),
      mode: this.settings.mode,
      netMode: netMode(),
      onStart: () => {
        initAudio();
        this.startGame();
      },
      onMode: (id) => this.setMode(id),
      worlds: WORLDS,
      world: this.settings.world,
      onWorld: (id) => this.setWorld(id),
      onTakeOff: (id) => this.takeOff(id),
    });
    this.refreshLobby();
  }

  refreshLobby() {
    const modes = this.modeList();
    this.hud.updateLobby(this.players, { modes, mode: this.settings.mode, rounds: this.settings.rounds }, this.settings.world, this.loadingWorld);
    const bots = this.players.filter((p) => p.bot).length;
    if (this.demo) this.hud.setDemoChip(`Du mot ${count(bots, 'bot', 'botar')}`, BOT_LEVELS[this.demo.level].name);
    for (const p of this.players) {
      this.sendView(p, {
        screen: 'lobby',
        vip: this.isVip(p),
        rounds: this.settings.rounds,
        mode: this.settings.mode,
        modes,
        world: this.settings.world,
        worlds: WORLDS.map((w) => ({ id: w.id, name: w.name })),
        loading: !!this.loadingWorld,
        count: this.players.filter((x) => x.connected).length,
        taken: this.players.filter((x) => x !== p).map((x) => x.car.primary),
        demo: this.demo && {
          bots,
          maxBots: MAX_PLAYERS - 1,
          level: this.demo.level,
          levels: Object.entries(BOT_LEVELS).map(([id, l]) => ({ id, name: l.name })),
        },
      });
    }
  }

  /** Swap the world around the circuit (lobby only). Players keep their cars. */
  async setWorld(id) {
    if (this.phase !== 'lobby' || this.loadingWorld || id === this.settings.world || !WORLDS.some((w) => w.id === id)) return;
    this.loadingWorld = id;
    this.settings.world = id;
    this.refreshLobby();
    try {
      const world = await loadWorld(id);
      if (this.phase !== 'lobby') return;
      const old = this.board;
      this.board = this.newBoard(world);
      this.fx = new BoardEffects(this.board.scene);
      this.board.scene.add(this.dice.mesh, this.anna);
      this.styleBoardPieces();
      this.placeAnna('lobby');
      this.hud.hush();
      for (const p of this.players) {
        p.node = this.board.startNode;
        if (p.mesh) this.board.scene.add(p.mesh);
      }
      this.arrangeOnNode(this.board.startNode, true);
      this.engine.setView(this.board.scene, this.board.camera);
      this.board.orbit = 0.25;
      this.board.gridView(this.demo);
      this.board.snapCamera();
      disposeScene(old.scene);
      tab.set('rallyparty-map', id);
    } catch (e) {
      console.error('Could not load world', id, e);
      if (await outdated()) {
        tab.set('rallyparty-map', id);
        return location.reload(); // (same room, and on the map that was picked)
      }
      this.hud.toast('Det gick inte att ladda banan', 2500);
    } finally {
      this.loadingWorld = null;
      this.settings.world = this.board.world.info.id;
      this.refreshLobby();
    }
  }

  /** A phone changed its car in the garage. */
  updateCar(p, car) {
    const taken = this.players.filter((x) => x !== p).map((x) => x.car.primary);
    const next = sanitizeCar(car, p.car, taken);
    if (JSON.stringify(next) === JSON.stringify(p.car)) return this.refreshLobby();
    const newPaint = next.primary !== p.car.primary;
    p.car = next;
    p.color = next.primary;
    this.makeMesh(p);
    this.arrangeOnNode(p.node, true);
    if (newPaint) p.mesh.userData.cheer(0.6);
    this.refreshLobby();
  }

  makeMesh(p) {
    if (p.mesh) this.board.scene.remove(p.mesh);
    p.mesh = createCar(p, { label: true, labelScale: 1.2 });
    p.mesh.scale.setScalar(BOARD_CAR_SCALE);
    this.board.world.styleObject?.(p.mesh);
    this.board.scene.add(p.mesh);
  }

  /** Dress the dice, Anna and the cars in the world's style (the clay worlds restyle them), undoing the last world's. */
  styleBoardPieces() {
    const style = this.board.world.styleObject?.bind(this.board.world);
    const pieces = [[this.dice.mesh], ...this.fx.pieces.map((o) => [o]), [this.anna, { anna: true }], ...this.players.filter((p) => p.mesh).map((p) => [p.mesh])];
    for (const [obj, opts] of pieces) {
      unclay(obj);
      style?.(obj, opts);
    }
  }

  /** From the podium: on to minigames, or back to the lobby. */
  onward(minigames) {
    return minigames ? this.toMinigames() : this.backToLobby();
  }

  /** From the podium back to the lobby, behind the curtain. */
  async backToLobby() {
    if (this._leaving) return;
    this._leaving = true;
    try {
      await this.behindCurtain({}, () => this.resetToLobby());
    } finally {
      this._leaving = false;
    }
  }

  resetToLobby() {
    this.clearStage();
    if (this.menuMode) this.settings.mode = this.menuMode; // (from the podium they went on to the minigames)
    this.menuMode = null;
    // (a race picked up again brings its own number of rounds along: the next one is as the menu says)
    this.settings.rounds = this.roundsAsked || modeById(this.settings.mode).rounds;
    this.placeAnna('lobby');
    this.board.world.onRound?.(0, this.settings.rounds);
    this.board.orbit = 0.25;
    this.board.gridView(this.demo);
    this.board.snapCamera();
    this.showLobby();
  }

  /**
   * The race is over: the podium goes, and whoever is here is at the start again, with nothing won yet.
   * Those who left during the race are gone now, or with `stay`, keep their place (if there is room).
   */
  clearStage(stay = false) {
    clearRace();
    if (this.podium) {
      this.podium.dispose();
      this.podium = null;
    }
    for (const p of this.players) {
      p.coins = START_COINS;
      p.trophies = 0;
      p.item = null;
      p.turbo = false;
      p.node = this.board.startNode;
    }
    // Those who have been waiting for the next one are in now.
    const here = this.players.filter((p) => p.connected);
    const come = this.late.filter((p) => p.connected).slice(0, MAX_PLAYERS - here.length);
    const away = stay ? this.players.filter((p) => !p.connected).slice(0, MAX_PLAYERS - here.length - come.length) : [];
    for (const p of this.players) if (!p.connected && !away.includes(p)) this.board.scene.remove(p.mesh);
    this.players = [...this.players.filter((p) => p.connected || away.includes(p)), ...come];
    for (const p of come) this.makeMesh(p);
    this.late = [];
    this.phase = 'lobby';
    this.tidyNames();
    this.arrangeOnNode(this.board.startNode, true);
    this.board.scene.add(this.anna);
    this.anna.scale.setScalar(ANNA_SCALE);
    this.engine.setView(this.board.scene, this.board.camera);
    this.board.setStartLights(0);
    this.camFollow = null;
    this.hud.hideBanner();
  }

  // =========================================================================
  // Main game flow

  /**
   * Start the race from the lobby, or pick up a saved one (`resume`, from resume.js). `straightOn`: with
   * exactly those who are in it, whether their phones are here just now or not.
   */
  async startGame(resume = null, straightOn = false) {
    if (this.phase !== (resume ? 'resume' : 'lobby')) return;
    if (!resume && !straightOn) {
      this.syncBots(); // (a quick start in the demo: the bots that were still on their way to the grid)
      if (!this.players.some((p) => p.connected)) return;
      // (somebody's first page, when they are here with a second one)
      for (const p of this.players.filter((x) => !x.connected)) if (this.players.some((x) => x.connected && sameName(x.asked, p.asked))) this.dropFromLobby(p);
      const active = this.players.filter((p) => p.connected);
      // A phone that is away just now (it reloads, or fell asleep) is let in at the next round: see late.js.
      this.late = this.players.filter((p) => !p.connected);
      for (const p of this.late) {
        clearTimeout(p.dropTimer);
        this.board.scene.remove(p.mesh);
      }
      this.players = active;
    }
    this.phase = 'intro';
    if (this.demo) this.hud.el.chip.hidden = true;
    clearInterval(this._chat);
    this.hud.hush();
    this.hud.hidePanel();
    this.board.orbit = 0;
    try {
      await this.runGame(resume);
    } catch (e) {
      console.error(e);
      this.hud.showPanel(
        `<h2>Hoppsan, något gick sönder</h2><p>Loppet är sparat: fortsätt, så tar det vid där det var.</p>
        <button class="btn gold big" onclick="location.reload()">Fortsätt</button><pre>${esc(e.stack || e)}</pre>`,
        'broke-panel',
      );
    }
  }

  /**
   * The race, start to finish. With `resume` (a race saved by checkpoint()), the drivers and
   * board are already back as they were, and it picks up at the saved turn.
   */
  async runGame(resume = null) {
    const { engine, board, hud } = this;
    const rounds = this.settings.rounds;
    this.awardResults = null;
    if (!resume) {
      this.round = 0;
      this.order = null;
      for (const p of this.players) {
        p.coins = START_COINS;
        p.trophies = 0;
        p.item = null;
        p.turbo = false;
        p.node = board.startNode;
      }
      this.resetStats();
    }
    this.refreshPlayers(null);
    // the world can follow the game (Uppsala NYE's clock counts down to midnight)
    board.world.onRound?.(resume ? Math.min(resume.round, rounds) : 0, rounds);
    this.sendAll(() => (resume ? { screen: 'wait', title: 'Då kör vi igen!', text: 'Titta på storskärmen.' } : { screen: 'wait', title: 'Dags för start!', text: 'Titta på storskärmen.' }));
    if (this.mode.rush) return this.runArcade(resume); // (no board: minigames, one after the other)
    music.mood('board');
    if (resume) return this.raceRounds(resume);

    // Up over the whole map, then down behind the grid
    const lap = this.formationLap(4.3);
    board.orbit = 0;
    board.overview(1.9);
    hud.banner(this.mode.name, `${this.players.length} förare · ${count(this.settings.rounds, 'runda', 'rundor')}`);
    sfx.fanfare();
    await engine.wait(1.4);
    this.placeAnna('lights');
    await engine.wait(1.3);
    board.lightsView(1.8);
    sfx.whoosh();
    await Promise.all([lap, engine.wait(1.3)]);
    hud.hideBanner();
    const welcome = this.say('start', { rounds: count(this.settings.rounds, 'runda', 'rundor') }, { pinned: true, pose: 'present' });
    await engine.wait(Math.max(1.4, welcome - 0.9));
    // Formation: five red lights, then lights out and away we go
    this.say('lights', {}, { pinned: true, pose: 'point', ms: 4200 });
    for (let i = 1; i <= 5; i++) {
      board.setStartLights(i);
      sfx.countdown();
      await engine.wait(0.6);
    }
    await engine.wait(0.5 + Math.random() * 0.8);
    board.setStartLights(0);
    sfx.go();
    sfx.crowdCheer();
    board.cheering = true;
    hud.banner('Lamporna släcks!', 'Och starten går');
    this.say('lightsOut', {}, { pinned: true, pose: 'cheer', ms: 1700 });
    for (const p of this.players) p.mesh.userData.cheer(1.2);
    await engine.wait(1.6);
    board.cheering = false;
    hud.hush();
    board.overview();

    // Turn order
    this.order = shuffle(this.players);
    hud.banner('Startordning', this.order.map((p, i) => `P${i + 1} ${p.name}`).join('   '));
    this.say('order', { first: this.order[0].name }, { pose: 'present' });
    await engine.wait(2.5);
    this.placeAnna('race');

    // Reveal the trophy
    const firstTrophy = shuffle(board.trophyCandidates.filter((n) => n !== 4))[0];
    board.placeTrophy(firstTrophy);
    board.trophyView(firstTrophy);
    hud.banner('Jaga pokalen!', `Kör förbi den med ${TROPHY_COST} mynt för att köpa den`);
    this.say('trophy', { cost: TROPHY_COST }, { pose: 'point' });
    sfx.whoosh();
    // it drops onto its space as the camera arrives
    board.trophy.position.y = 14;
    await engine.wait(0.55);
    await engine.tween(0.55, (k) => (board.trophy.position.y = 14 * (1 - k)), (t) => t * t);
    sfx.thud();
    sfx.trophy();
    this.fx.ring(board.nodes[firstTrophy].pos, palette.gold[300], 4.4);
    this.fx.stars(board.nodes[firstTrophy].pos, 16);
    await engine.wait(2.2);
    hud.hideBanner();

    // Anna names all four awards, so everyone can chase them (two count).
    hud.awardsIntro(AWARDS, line('awardsIntro'));
    await this.waitOrSkip(5.5);
    hud.hidePanel();
    await this.raceRounds();
  }

  /**
   * The rounds: everyone's turn, then a minigame. The race is saved (checkpoint) before every
   * turn and every minigame, and a saved race (`resume`) picks up at its turn.
   */
  async raceRounds(resume = null) {
    const { engine, board, hud } = this;
    const rounds = this.settings.rounds;
    if (resume) await this.welcomeBack(resume);
    for (this.round = resume?.round ?? 1; this.round <= rounds; this.round++) {
      // Picked up in the middle of this round. (Turn -1 was saved after the last minigame:
      // this round starts from the top, with its banner and the twist.)
      const back = resume && this.round === resume.round && resume.turn >= 0;
      hud.setRound(this.round, rounds, this.twistOn);
      board.world.onRound?.(this.round, rounds);
      board.overview();
      if (!back) {
        await this.letIn();
        const last = this.round === rounds;
        if (last && rounds > 1 && board.world.midnight) await strikeMidnight(this).catch((e) => console.error('Midnight broke off', e));
        // (after a minigame the curtain has said which round this is: see playMinigame)
        const signed = this.signed === this.round;
        if (!signed) hud.banner(last ? 'Sista rundan!' : `Runda ${this.round}`, last ? 'Nu gäller det!' : `av ${rounds}`);
        if (last) this.say('finalLap', {}, { pose: 'cheer' });
        else if (this.round === 1 || Math.random() < 0.5) this.say('round', { round: this.round, total: rounds }, { pose: 'wave' });
        sfx.go();
        await engine.wait(signed ? 0.9 : 1.8);
        hud.hideBanner();
        if (this.round === this.twistFrom) await this.finalLapTwist().catch((e) => console.error('The twist broke off', e));
      }
      for (let i = back ? resume.turn : 0; i < this.order.length; i++) {
        this.checkpoint(this.round, i);
        await this.turnOf(this.order[i]);
      }
      this._activeId = null;
      this.checkpoint(this.round, this.order.length);
      await this.playMinigame();
      this.noteStandings();
      if (this.round < rounds) this.checkpoint(this.round + 1, -1);
    }
    this.checkpoint(rounds + 1, 0);
    await this.finale();
  }

  /** A saved race picks up again: Anna says where we were. */
  async welcomeBack(resume) {
    const { engine, board, hud } = this;
    const rounds = this.settings.rounds;
    this.placeAnna('race');
    board.overview();
    const next = resume.round <= rounds ? this.order[Math.max(0, resume.turn)] : null;
    hud.setRound(Math.min(resume.round, rounds), rounds, this.twistOn);
    hud.banner('Då kör vi igen!', resume.round > rounds ? 'Bara prisutdelningen är kvar' : `Runda ${resume.round} av ${rounds}`);
    if (next) this.say('resumed', { name: next.name }, { pose: 'present' });
    else this.say('resumedMinigame', {}, { pose: 'present' });
    sfx.go();
    for (const p of this.players) p.mesh?.userData.cheer(0.8);
    await engine.wait(2.2);
    hud.hideBanner();
  }

  // --- a single player's turn ------------------------------------------------

  /** p's turn. Should it break, it is over, and the next driver is up. */
  async turnOf(p) {
    try {
      await this.takeTurn(p);
    } catch (e) {
      this.turnOff(p, e);
      await this.engine.wait(0.6);
    }
  }

  async takeTurn(p) {
    const { engine, board, hud, dice } = this;
    this.phase = 'turn';
    this.turnPlayer = p;
    p.awayTurns = p.connected || !p.noShow ? 0 : (p.awayTurns || 0) + 1; // (in a row)
    p.noShow = false;
    this.refreshPlayers(p.id);
    // Everyone else bets on the roll from the pit wall (C2) before the driver may roll.
    const guess = this.openPrediction(p, `Slår ${p.name} högt eller lågt?`, [
      { value: 'high', label: 'Högt', sub: '6–10' },
      { value: 'low', label: 'Lågt', sub: '1–5' },
    ]);
    if (!guess) this.sendSpectators();

    this.film(p, 'roll');
    const howTo = p.bot ? 'En bot kör' : this.demo ? 'Tryck på SLÅ på kontrollen' : 'Slå tärningen på mobilen';
    const rollHint = () => (p.connected ? howTo : this.awayHint(p));
    hud.banner(`${whose(p.name)} tur`, !guess ? rollHint() : p.connected ? 'Alla andra: satsa era mynt!' : `${this.awayHint(p)} · Satsa era mynt så länge`);
    if (Math.random() < 0.45) this.say('roll', { name: p.name }, { pose: 'point' });

    dice.start(10);
    // over the driver's name tag, however tall the vehicle is
    const tag = p.mesh.userData.label;
    const up = tag ? (tag.userData.home + tag.scale.y / 2) * p.mesh.scale.y + 0.12 : 2.2;
    const head = () => dice.mesh.position.copy(p.mesh.position).setY(p.mesh.position.y + up + 0.72 * dice.mesh.scale.x);
    const offDice = (this._offDice = engine.onUpdate(head));
    head();
    if (guess) {
      this.sendView(p, { screen: 'wait', title: 'Din tur!', text: 'De andra slår vad om vad du slår. Gör dig redo…', color: p.color, timer: this.betLeft(guess) });
      await this.betWindow(guess);
      hud.bannerSub(rollHint());
    }
    // A team radio card can be played before rolling (B2).
    let res = await this.ask(
      p,
      { screen: 'roll', item: this.itemCard(p) },
      {
        kinds: p.item ? ['roll', 'item'] : ['roll'],
        timeout: 40,
        said: howTo,
        bot: () => (p.item && botUsesItem(board, this.players, p) ? { kind: 'item' } : {}),
      },
    );
    if (res.kind === 'item') {
      dice.mesh.visible = false;
      await this.useItem(p);
      this.film(p, 'roll');
      dice.mesh.visible = true;
      hud.banner(`${whose(p.name)} tur`, rollHint());
      res = await this.ask(p, { screen: 'roll', item: null }, { kinds: ['roll'], timeout: 40, said: howTo });
    }
    const n = dice.stop();
    sfx.dice();
    p.mesh.userData.cheer(0.6);
    await engine.tween(0.25, (k) => dice.mesh.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.5));
    hud.banner(`${p.name} slog ${n}!`);
    if (n >= 8) {
      this.say('rolledHigh', { n, name: p.name }, { pose: 'cheer' });
      this.botsReact('good', p, 0.25);
    } else if (n <= 2) {
      this.say('rolledLow', { n, name: p.name }, { pose: 'shrug' });
      this.botsReact('bad', p, 0.3);
    }
    this.resolvePrediction(n >= 6 ? 'high' : 'low');
    this.sendView(p, { screen: 'wait', title: `Du slog ${n}!`, text: 'Kör…', color: p.color });
    await engine.wait(0.8);
    let total = n;
    if (p.turbo) {
      // Turbo: an extra die (from the card, or the final-lap wheel).
      p.turbo = false;
      hud.banner('Turbo!', 'Slår den extra tärningen…');
      sfx.rev();
      dice.start(10);
      await engine.wait(0.8);
      const n2 = dice.stop();
      sfx.dice();
      total += n2;
      dice.draw(total);
      hud.banner(`Turbo! +${n2}`, `${p.name} kör ${count(total, 'ruta', 'rutor')}`);
      await engine.wait(1);
    }
    const slip = this.slipstreamFor(p);
    if (slip) {
      await this.slipstream(p, slip);
      total += SLIPSTREAM;
      dice.draw(total);
    }
    hud.hideBanner();
    if (total !== n) this.sendView(p, { screen: 'wait', title: `${total} kvar!`, text: 'Kör…', color: p.color });

    await this.movePlayer(p, total);
    offDice();
    dice.mesh.visible = false;
    await this.landOn(p);
    this.arrangeOnNode(p.node);
    await engine.wait(0.45);
    this.camFollow = null;
    this.closePrediction();
    this.turnPlayer = null;
  }

  /** The board's camera on p's car: 'roll', 'drive' or 'close' (see Board.follow). */
  film(p, kind = 'drive') {
    this.camFollow = p.mesh;
    this.board.follow(p.mesh.position, kind, p.node);
  }

  /** Mark the space p's car will stop on, once there is only one way to get there. */
  markLanding(p, steps) {
    const { board } = this;
    let at = p.node;
    for (let i = 0; i < steps; i++) {
      const { next } = board.nodes[at];
      if (next.length > 1) return this.fx.mark(null);
      at = next[0];
    }
    this.fx.mark(board.nodes[at].pos, p.color);
  }

  async movePlayer(p, steps, { dice: showDice = true, fast = false } = {}) {
    const { board, dice } = this;
    let remaining = steps;
    if (showDice) dice.mesh.scale.setScalar(0.7);
    this.film(p, 'drive');
    this.markLanding(p, steps);
    this._hum = sfx.engine();
    try {
      while (remaining > 0) {
        const node = board.nodes[p.node];
        let nextId = node.next[0];
        if (node.next.length > 1) {
          this._hum.rev(0);
          this.film(p, 'fork');
          this.fx.fork(node.next.map((to, i) => ({ at: node.pos, to: board.nodes[to].pos, label: node.choices[i] })));
          this.hud.banner('Vilken väg?', `${p.name} väljer…`);
          this.say('choice', { name: p.name }, { pose: 'think' });
          const res = await this.ask(
            p,
            {
              screen: 'choice',
              title: 'Vilken väg?',
              text: p.item ? '' : 'I depån finns en butik som säljer teamradiokort.',
              options: node.choices.map((label, i) => ({ label, value: i, color: WAYS[i], sub: this.toTrophy(p, node.next[i], remaining) })),
            },
            {
              kinds: ['choice'],
              timeout: 30,
              auto: { value: Math.floor(Math.random() * node.next.length) },
              bot: () => ({ value: botChoice(this.board, node, p) }),
            },
          );
          nextId = node.next[res.value] ?? node.next[0];
          this.fx.fork(null);
          this.fx.mark(null);
          this.film(p, 'drive');
          this.hud.hideBanner();
          this.sendView(p, { screen: 'wait', title: `${remaining} kvar`, text: 'Kör…', color: p.color });
        }
        await this.drive(p, nextId, remaining === steps, remaining === 1, fast);
        if (p.stats) p.stats.distance++;
        remaining--;
        if (node.next.length > 1 && remaining) this.markLanding(p, remaining);
        if (showDice) {
          dice.draw(remaining);
          if (remaining === 0) dice.mesh.visible = false;
        }
        if (isPitEntry(board, nextId)) {
          this._hum.rev(0);
          await this.pitShop(p);
          if (remaining > 0) this.sendView(p, { screen: 'wait', title: `${remaining} kvar`, text: 'Kör…', color: p.color });
        }
        if (nextId === board.trophyNode) {
          this._hum.rev(0);
          await this.trophyOffer(p, remaining);
        }
      }
    } finally {
      this._hum.stop();
      this._hum = null;
      this.fx.mark(null);
      this.fx.fork(null);
    }
  }

  /** "Pokalen: 12 rutor", if p's next space were `next`, with so many left to drive this turn. */
  toTrophy(p, next, remaining) {
    const { board } = this;
    const far = board.trophyNode == null ? Infinity : 1 + distance(board, next, board.trophyNode);
    if (!Number.isFinite(far)) return '';
    if (far > remaining) return `Pokalen: ${far} rutor`;
    return p.coins < TROPHY_COST ? `Pokalen: nu direkt (${TROPHY_COST} mynt)` : 'Pokalen: nu direkt!';
  }

  /** Drive one space along the track: accelerate on the first, brake on the last (`fast`: a DRS zoom). */
  drive(p, nodeId, first, last, fast = false) {
    const node = this.board.nodes[nodeId];
    const from = p.mesh.position.clone();
    const to = node.pos.clone().setY(node.surfaceY);
    // Follow the track's curve between the two spaces (offset so the car starts
    // where it is parked and blends onto the racing line).
    const path = this.board.pathBetween(p.node, nodeId);
    const at = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    const pointAt = (k, out) => {
      if (!path) return out.lerpVectors(from, to, k);
      const f = Math.min(path.length - 1.0001, Math.max(0, k * (path.length - 1)));
      const i = Math.floor(f);
      out.lerpVectors(path[i], path[i + 1], f - i).setY(to.y);
      const off = (1 - k) * (1 - k);
      return out.add(at.copy(from).sub(path[0]).setY(0).multiplyScalar(off));
    };
    p.node = nodeId;
    // look along the road ahead of it, and move in as it arrives
    if (last && nodeId !== this.board.trophyNode) this.film(p, 'close');
    else this.board.roadAhead(nodeId);
    sfx.hop();
    const ease = first && last ? (t) => t * t * (3 - 2 * t) : first ? (t) => t * t : last ? (t) => 1 - (1 - t) * (1 - t) : (t) => t;
    const st = p.mesh.userData.state;
    let prevK = 0;
    return this.engine
      .tween((first || last ? 0.48 : 0.34) * (fast ? 0.6 : 1), (k) => {
        pointAt(k, p.mesh.position);
        pointAt(Math.min(1, k + 0.08), ahead);
        if (ahead.distanceToSquared(p.mesh.position) > 1e-4) faceTowards(p.mesh, ahead.x - p.mesh.position.x, ahead.z - p.mesh.position.z, 0.25);
        else faceTowards(p.mesh, to.x - from.x, to.z - from.z, 0.25);
        st.moving = Math.min(1, Math.max(0.3, (k - prevK) * 30));
        this._hum?.rev(st.moving);
        prevK = k;
      }, ease)
      .then(() => {
        if (last) st.moving = 0;
      });
  }

  /**
   * Who stands on a node, in the order they park there. On the start line, and in the lobby, the camper vans go to
   * the back: everybody is looking for their own car there, and nobody finds the ones behind a van. (In the demo
   * your car is in front, whatever it is.)
   */
  parked(nodeId) {
    const here = this.players.filter((p) => p.node === nodeId);
    const tall = (p) => (p.car.type === 'van' ? 1 : 0);
    return nodeId === this.board.startNode && !this.demo ? here.sort((a, b) => tall(a) - tall(b)) : here;
  }

  /** Park every car standing on a node in a tidy grid formation. */
  arrangeOnNode(nodeId, instant = false) {
    const here = this.parked(nodeId);
    // (before the race, and all through a race without the board, they wait where the lobby is)
    const lobby = nodeId === this.board.startNode && (this.phase === 'lobby' || this.mode.rush);
    here.forEach((p, i) => {
      const { pos, yaw } = lobby ? this.board.lobbySlot(i, here.length) : this.board.slot(nodeId, i, here.length);
      p.mesh.userData.state.moving = 0;
      if (instant) {
        p.mesh.position.copy(pos);
        p.mesh.rotation.y = yaw;
      } else {
        const from = p.mesh.position.clone();
        const fromYaw = p.mesh.rotation.y;
        let d = yaw - fromYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.engine.tween(0.35, (k) => {
          p.mesh.position.lerpVectors(from, pos, k);
          p.mesh.rotation.y = fromYaw + d * k;
        });
      }
    });
  }

  /** The formation lap: from the lobby to the start line, all together (where the lobby is on the grid, they are there). */
  async formationLap(secs) {
    const { board, engine } = this;
    const start = board.startNode;
    if (!board.world.lobby) return this.arrangeOnNode(start, true);
    sfx.rev();
    const here = this.parked(start);
    await engine.tween(secs, (k) =>
      here.forEach((p, i) => {
        const { pos, yaw } = board.formation(k, i, here.length);
        p.mesh.position.copy(pos);
        p.mesh.rotation.y = yaw;
        p.mesh.userData.state.moving = k < 0.97 ? 1 : 0;
      }),
    );
    this.arrangeOnNode(start, true);
  }

  async trophyOffer(p, remaining) {
    const { engine, board, dice } = this;
    this.film(p, 'close');
    // (from a step further back, and up a little: the trophy hops up over the car)
    board.shot.lift += 1.1;
    board.shot.z += 2.4;
    const diceWasVisible = dice.mesh.visible;
    dice.mesh.visible = false;
    await engine.wait(0.4);
    try {
      await this._trophyOffer(p, remaining);
    } finally {
      dice.mesh.visible = diceWasVisible && remaining > 0;
    }
  }

  async _trophyOffer(p, remaining) {
    const { engine, hud, board } = this;
    if (p.coins < TROPHY_COST) {
      hud.banner('För få mynt!', `${p.name} behöver ${TROPHY_COST} mynt till pokalen`);
      this.say('trophyPoor', { name: p.name, cost: TROPHY_COST }, { pose: 'shrug' });
      p.mesh.userData.sad(1.5);
      sfx.lose();
      this.botsReact('bad', p, 0.2);
      await engine.wait(1.8);
      hud.hideBanner();
      if (remaining > 0) this.film(p, 'drive');
      return;
    }
    hud.banner('Pokalen!', `Köper ${p.name} den för ${TROPHY_COST} mynt?`);
    const guess = this.openPrediction(p, `Köper ${p.name} pokalen?`, [
      { value: 'yes', label: 'Ja, köper' },
      { value: 'no', label: 'Nej, avstår' },
    ]);
    if (guess) {
      this.sendView(p, { screen: 'wait', title: 'Pokalen!', text: 'De andra slår vad om vad du gör. Du får välja strax…', color: p.color, timer: this.betLeft(guess) });
      await this.betWindow(guess);
    }
    const res = await this.ask(
      p,
      {
        screen: 'confirm',
        title: 'Köpa pokalen?',
        text: `Den kostar ${TROPHY_COST} mynt. Du har ${p.coins}.`,
        yes: 'Köp den!',
        no: 'Nej tack',
      },
      { kinds: ['confirm'], timeout: 30, auto: { value: true } },
    );
    this.resolvePrediction(res.value ? 'yes' : 'no');
    if (res.value) {
      this.addCoins(p, -TROPHY_COST, false);
      p.trophies++;
      sfx.trophy();
      p.mesh.userData.cheer(2.5);
      board.cheering = true;
      hud.banner(`${p.name} tar pokalen!`, `Pokal nummer ${p.trophies}`);
      this.say('trophyBuy', { name: p.name }, { pose: 'cheer' });
      this.refreshPlayers();
      this.floatAt(p.mesh.position, '+1 pokal', '#F6D88E');
      this.fx.ring(p.mesh.position, palette.gold[300], 5);
      this.fx.stars(p.mesh.position, 18);
      this.fx.confetti(p.mesh.position, [p.color, palette.gold[300], '#ffffff'], 90, 10);
      this.crowdReacts(true, p.mesh.position);
      this.botsReact('good', p, 0.35);
      await engine.wait(2.2);
      board.cheering = false;
      // Anna's trophy tow (A5): the next trophy waits just ahead of whoever is last.
      await this.towTrophy();
      this.film(p, remaining > 0 ? 'drive' : 'close');
      await engine.wait(0.9);
    } else {
      hud.banner(`${p.name} avstår från pokalen`, '');
      this.say('trophyPass', { name: p.name }, { pose: 'shrug' });
      this.crowdReacts(false, p.mesh.position);
      await engine.wait(1.2);
    }
    hud.hideBanner();
    if (remaining > 0) {
      this.sendView(p, { screen: 'wait', title: `${remaining} kvar`, text: 'Kör…', color: p.color });
      this.film(p, 'drive');
    }
  }

  // --- spaces & events -------------------------------------------------------
  async landOn(p, { drs = true } = {}) {
    const { board, hud, engine } = this;
    const node = board.nodes[p.node];
    if (p.node === board.trophyNode) return;
    this.fx.ring(node.pos, SPACE_STYLE[node.type]?.color || palette.gold[300]);
    switch (node.type) {
      case 'start':
      case 'boost': {
        // The final-lap twist (A6) doubles boosts.
        const coins = this.twistOn ? 6 : 3;
        hud.banner(this.twistOn ? 'Dubbel bonus!' : 'Bonus!', `${p.name} +${coins} mynt`);
        if (Math.random() < 0.5) this.say('boost', { name: p.name }, { pose: 'cheer' });
        this.addCoins(p, coins, true, null, node.pos);
        p.mesh.userData.cheer(0.8);
        await engine.wait(1.35);
        break;
      }
      case 'penalty':
        hud.banner('Straff!', `${p.name} −3 mynt`);
        if (Math.random() < 0.6) this.say('penalty', { name: p.name }, { pose: 'shrug' });
        this.addCoins(p, -3, true, 'en straffruta');
        if (p.stats) p.stats.hazards++;
        sfx.lose();
        p.mesh.userData.sad(1.2);
        this.botsReact('bad', p, 0.25);
        await engine.wait(1.2);
        break;
      case 'radio':
        await this.radioEvent(p);
        break;
      case 'hazard':
        if (p.stats) p.stats.hazards++;
        await this.hazardEvent(p);
        this.botsReact('bad', p, 0.3);
        break;
      case 'drs':
        if (drs) {
          hud.hideBanner();
          return this.drsZone(p);
        }
        break;
      case 'quiz':
        hud.hideBanner();
        return this.quiz(p);
    }
    hud.hideBanner();
  }

  /** Blue "?" spaces: good news over the team radio. */
  async radioEvent(p) {
    const { hud, engine, board } = this;
    sfx.lucky();
    p.mesh.userData.cheer(1.6);
    this.say('radio', { name: p.name }, { pose: 'present' });
    const others = this.players.filter((o) => o !== p);
    const events = [
      () => {
        hud.banner('Ny sponsor!', `${p.name} skriver på ett avtal värt 8 mynt`);
        this.addCoins(p, 8, true, null, p.mesh.position);
        this.fx.confetti(p.mesh.position, [p.color, palette.gold[300], '#ffffff'], 40, 8);
      },
      () => {
        hud.banner('Fest bland fansen!', `Alla får 3 mynt · ${p.name} får 6`);
        board.cheering = true;
        this.fx.confetti(p.mesh.position, this.players.map((o) => o.color), 90, 10);
        for (const o of this.players) this.addCoins(o, o === p ? 6 : 3, true, null, o.mesh.position);
      },
    ];
    if (others.length)
      events.push(() => {
        hud.banner('Fräck omkörning!', `${p.name} tar 3 mynt från varje rival`);
        for (const o of others) this.payOver(o, p, 3, `${whose(p.name)} omkörning`);
      });
    // A team radio card from the garage (B2), when the driver holds none.
    if (!p.item)
      events.push(() => {
        const it = ITEMS[Math.floor(Math.random() * ITEMS.length)];
        hud.banner('En present från garaget!', `${p.name} får en ${it.name.toLowerCase()}: ${it.text.toLowerCase()}`);
        this.giveItem(p, it.id);
      });
    events[Math.floor(Math.random() * events.length)]();
    this.sendView(p, { screen: 'wait', title: 'Teamradio', text: hud.el.bannerSub.textContent, color: p.color });
    await engine.wait(2.4);
    board.cheering = false;
  }

  /** Yellow/black "!" spaces: things go wrong. */
  async hazardEvent(p) {
    const { hud, engine, board } = this;
    sfx.unlucky();
    this.say('hazard', { name: p.name }, { pose: 'think' });
    const others = this.players.filter((o) => o !== p);
    const events = [
      async () => {
        hud.banner('Punktering!', `${p.name} betalar 6 mynt för nya däck`);
        p.mesh.userData.sad(2.2);
        this.addCoins(p, -6, true, 'en punktering');
        await engine.wait(2.2);
      },
      async () => {
        hud.banner('Snurr!', `Annas klo släpper av ${p.name} var som helst`);
        const choices = board.nodes.filter((n) => n.id !== board.trophyNode && n.id !== p.node);
        const dest = choices[Math.floor(Math.random() * choices.length)];
        const to = dest.pos.clone().setY(dest.surfaceY);
        // it spins on the spot, then Anna's claw comes down and puts it somewhere else
        p.mesh.userData.sad(1);
        const spun = p.mesh.rotation.y;
        await engine.tween(0.8, (k) => (p.mesh.rotation.y = spun + k * Math.PI * 4), (t) => 1 - (1 - t) ** 2);
        await this.fx.carry(engine, p.mesh, to, {
          reach: sfx.winch,
          grab: () => {
            sfx.clunk();
            this.camFollow = p.mesh;
            board.follow(p.mesh.position, 'fly');
          },
          fly: sfx.whoosh,
          drop: sfx.thud,
        });
        p.node = dest.id;
        this.fx.ring(to, palette.flag.yellow);
        this.film(p, 'close');
        await engine.wait(1);
      },
    ];
    if (others.length) {
      events.push(async () => {
        const o = others[Math.floor(Math.random() * others.length)];
        hud.banner('Stallorder!', `${p.name} byter mynt med ${o.name}`);
        const [a, b] = [p.coins, o.coins];
        this.addCoins(p, b - a, true, 'stallorder');
        this.addCoins(o, a - b, true, 'stallorder');
        this.fx.send(this.offstage(o, p), p.mesh, Math.min(b, 6));
        this.fx.send(p.mesh.position, this.offstage(p, o, true), Math.min(a, 6));
        sfx.whoosh();
        await engine.wait(2.4);
      });
      events.push(async () => {
        hud.banner('Depåavgift!', `${p.name} betalar 2 mynt till varje rival`);
        p.mesh.userData.sad(1.5);
        for (const o of others) this.payOver(p, o, 2, 'depåavgifter');
        await engine.wait(2.4);
      });
    }
    const ev = events[Math.floor(Math.random() * events.length)];
    this.sendView(p, { screen: 'wait', title: 'Olycka!', text: 'Titta på storskärmen…', color: p.color });
    await ev();
  }

  /**
   * Change coins (never below 0). Returns the actual change. `why` names a loss (not a
   * purchase) for the Unlucky star award and the race report. `from`: the space the coins hop
   * out of; a loss with a reason spills them out of the car.
   */
  addCoins(p, delta, float = true, why = null, from = null) {
    const before = p.coins;
    p.coins = Math.max(0, p.coins + delta);
    const d = p.coins - before;
    if (d < 0 && why) this.noteLoss(p, -d, why);
    if (float && d !== 0 && this.engine.scene === this.board.scene) {
      this.floatAt(p.mesh.position, (d > 0 ? '+' : '') + d + ' ' + icons.coin, d > 0 ? palette.gold[300] : palette.brand[300]);
      if (d > 0 && from) this.fx.gain(from, p.mesh, d, (i) => sfx.coin(i));
      else if (d < 0 && why && from !== false) this.fx.spill(p.mesh.position, -d);
    }
    this.refreshPlayers();
    return d;
  }

  /** `from` pays `to` n coins (or what they have): the coins fly over. */
  payOver(from, to, n, why) {
    const paid = -this.addCoins(from, -n, true, why, false);
    this.addCoins(to, paid);
    if (!paid || this.engine.scene !== this.board.scene) return;
    // whichever of the two is being filmed, the coins come from, or go off, the other's way
    const here = this.camFollow === to.mesh ? to : from;
    if (here === to) this.fx.send(this.offstage(from, to), to.mesh, paid, (i) => sfx.coin(i));
    else this.fx.send(from.mesh.position, this.offstage(from, to, true), paid, (i) => sfx.coin(i));
  }

  /** Car `a` as seen from car `b` (or b from a, `there`): its place, or, far off, a point in the air that way. */
  offstage(a, b, there = false) {
    const [near, far] = there ? [a, b] : [b, a];
    const way = far.mesh.position.clone().sub(near.mesh.position);
    if (way.length() < 15) return there ? far.mesh : far.mesh.position;
    const at = near.mesh.position.clone().addScaledVector(way.setY(0).normalize(), 15).setY(5);
    return there ? { position: at } : at;
  }

  floatAt(pos, text, color) {
    // over the number, while there is one over the car
    const dice = this.dice.mesh;
    const under = dice.visible && this.engine.scene === this.board.scene && Math.hypot(pos.x - dice.position.x, pos.z - dice.position.z) < 1;
    const pt = under ? this.screenPoint(dice.position, 1) : this.screenPoint(pos);
    if (pt) this.hud.floatText(text, pt.x, pt.y, color);
  }

  // =========================================================================
  // Minigames

  /** ?mg=id (or a comma list, played in turn) forces the minigame. */
  forcedMinigame() {
    const ids = (params.get('mg') || '').split(',').filter((id) => MINIGAMES.some((m) => m.id === id));
    if (!ids.length) return null;
    this.mgForced = (this.mgForced ?? -1) + 1;
    return MINIGAMES.find((m) => m.id === ids[this.mgForced % ids.length]);
  }

  nextMinigame(not = null) {
    if (!this.mgQueue.length) this.mgQueue = shuffle(MINIGAMES);
    let def = this.mgQueue.pop();
    if (def === not) {
      // Don't offer the same one twice in a vote.
      if (!this.mgQueue.length) this.mgQueue = shuffle(MINIGAMES.filter((m) => m !== not));
      const again = this.mgQueue.pop();
      this.mgQueue.unshift(def);
      def = again;
    }
    return def;
  }

  /** The room votes between two minigames (D1); the one that loses comes back next time. */
  async pickMinigame() {
    const forced = this.forcedMinigame();
    if (forced) return forced;
    const a = this.nextMinigame();
    const b = this.nextMinigame(a);
    const { def, other } = await this.voteMinigame(a, b);
    this.mgQueue.push(other);
    return def;
  }

  /** The last minigame of the final-lap twist pays double (A6). */
  get doublePrizes() {
    return !this.mode.rush && this.round === this.settings.rounds && this.twistOn;
  }

  /**
   * A minigame, from the vote to the board again. One that breaks, or is skipped, ends without prizes.
   * With `chosen` there is no vote: that is the one they play (see arcade.js).
   */
  async playMinigame(chosen = null) {
    this._off = null;
    try {
      await this.runMinigame(chosen || (await this.voteForOne()));
    } catch (e) {
      await this.minigameOff(e);
    }
  }

  async voteForOne() {
    const { engine, hud } = this;
    this.phase = 'mgVote';
    this.camFollow = null;
    this.board.overview();
    hud.banner('Dags för minispel!', this.doublePrizes ? 'Dubbla priser!' : 'Rösta på mobilen');
    this.say(this.doublePrizes ? 'minigame' : 'vote', {}, { pose: 'cheer' });
    sfx.fanfare();
    await engine.wait(1.8);
    hud.hideBanner();
    hud.hush();
    return this.pickMinigame();
  }

  async runMinigame(def) {
    const { engine, hud } = this;
    const party = !!this.mode.rush; // (points for the placings instead of coins, and from the grid to the grid)
    const stakes = party ? 'poäng' : 'mynt';
    this.phase = 'mgVote';
    music.mood('minigame');

    const ctx = {
      engine,
      hud,
      sfx,
      players: this.players,
      setView: (p, view) => this.sendView(p, view),
      // floating text over a 3D point in the minigame scene
      float: (pos, html, color) => this.floatAt(pos, html, color),
      // a buzz and a word on one driver's phone: something happened to them
      feel: (p, word, tone) => this.feel(p, word, tone),
    };
    /** Build it, on a clock of its own (see rescue.js), and put it on. */
    const stage = (practice = false) => {
      const box = this.sandbox(ctx, { practice });
      // (confetti for the winner: made now, so that its shader is ready)
      const mg = box.build(def, (m) => !practice && (m.party = makeConfetti(m.scene)));
      engine.setView(mg.scene, mg.camera);
      return box;
    };
    // A minigame most of the drivers have never played gets a practice lap first (practice.js),
    // on a throwaway copy: the real one is built once the practice is over.
    const novel = this.needsPractice(def);
    let practice = null;
    let box = await this.behindCurtain({ title: def.name, sub: novel ? 'Först ett övningsvarv' : this.doublePrizes ? 'Dubbla priser!' : '', after: 0.75 }, () => {
      hud.hidePanel();
      hud.renderPlayers(this.players, null, { hidden: true });
      if (party) hud.setRound(this.games + 1, this.settings.rounds, false, 'MINISPEL');
      if (novel)
        try {
          return (practice = stage(true));
        } catch (e) {
          console.warn(`${def.id}: no practice`, e);
        }
      return stage();
    });
    let { mg } = box;

    // Intro & ready-up
    this.phase = 'mgIntro';
    for (const p of this.players) p.ready = !p.connected;
    hud.minigameIntro(def, this.players, this.demo ? 'Tryck på <b>Redo</b> på kontrollen' : undefined, {
      practice: !!practice,
      onOther: party && !this.settings.rounds && !this.demo ? () => this.abandon('other') : null,
    });
    // Bots read the rules for a moment too.
    for (const p of this.players.filter((x) => x.bot))
      engine.wait(0.8 + Math.random() * 2).then(() => {
        if (this.phase !== 'mgIntro' || p.ready) return;
        p.ready = true;
        hud.updateReady(this.players);
        this._checkReady?.();
      });
    const pad = mg.view(this.players[0])?.controls; // lets the demo page size the controller early
    this.sendAll((p) => ({ screen: 'mgIntro', name: def.name, howTo: def.howTo, controls: def.controlsText, pad, ready: p.ready, practice: !!practice }));
    await new Promise((resolve) => {
      const done = () => {
        clearInterval(timer);
        this._checkReady = this.skipWait = null;
        resolve();
      };
      // Nobody waits more than half a minute for a phone (not counting a pause).
      const until = engine.liveMs() + 30000;
      const timer = setInterval(() => engine.liveMs() > until && done(), 250);
      this._checkReady = () => this.players.every((p) => p.ready || !p.connected) && done();
      this.skipWait = done;
      this._checkReady();
    });
    hud.hidePanel();

    if (this._off) throw new Error(this._off); // (skipped before it began)
    if (practice) {
      await this.practiceRun(def, practice);
      if (this._off) throw new Error(this._off);
      this.sendAll(() => ({ screen: 'wait', title: 'Nu på riktigt!', text: `Den här gången gäller det ${stakes}. Gör dig redo…` }));
      box = await this.behindCurtain({ title: 'Nu på riktigt!', sub: this.doublePrizes ? 'Dubbla priser!' : `Nu gäller det ${stakes}`, hold: 0.8 }, () => {
        const real = stage();
        practice.end(true);
        return real;
      });
      ({ mg } = box);
    }

    // Countdown & play
    this.sendAll((p) => mg.view(p));
    const offBots = this.runBots(def, mg);
    this.sayHello(mg.scene);
    // Standard 3-2-1-GO, unless the minigame runs its own start (e.g. Lights Out).
    if (!def.ownStart) {
      for (const [i, n] of ['3', '2', '1'].entries()) {
        hud.countdown(n);
        sfx.countdown();
        mg.onCountdown?.(i + 1);
        await engine.wait(0.8);
      }
      hud.countdown('KÖR!');
      sfx.go();
      mg.onCountdown?.(4);
      setTimeout(() => hud.countdown(''), 700);
    }
    this.phase = 'minigame';
    this.minigame = mg;
    const results = await this.playOut(box).finally(offBots);
    this.minigame = null;
    this.phase = 'mgResults';
    mg.scene.userData.cheering = true; // the arena's crowds cheer the finish
    this.notePlayed(def);

    // Finish! (Some minigames say themselves how they ended.) Then the winner's moment, and the prizes beside it.
    if (!def.ownEnd) hud.countdown(def.endWord || 'KLART!');
    sfx.whistle();
    await engine.wait(def.ownEnd ? 0.3 : 0.95);
    hud.countdown('');
    const rows = results
      .map((r) => ({ ...r, player: this.players.find((p) => p.id === r.id) }))
      .filter((r) => r.player)
      .sort((a, b) => a.place - b.place);
    const moment = await this.winnerMoment(mg, rows).catch((e) => {
      console.error('No winner’s moment', e);
      return { aside() {}, end() {} };
    });
    const mult = this.doublePrizes ? 2 : 1;
    if (party) this.givePoints(rows);
    for (const r of rows) {
      if (!party) {
        r.prize = (MINIGAME_PRIZES[r.place] ?? 0) * mult;
        this.addCoins(r.player, r.prize, false);
      }
      this.sendView(r.player, {
        screen: 'results',
        title: r.place === 0 ? 'Seger!' : `P${r.place + 1}`,
        text: r.label || '',
        won: r.place === 0,
        prize: r.prize,
        unit: party ? 'p' : '',
        anna: r.place === 0 ? 'Grattis! Vilken körning.' : r.place === rows.length - 1 && rows.length > 2 ? 'Skaka av dig det. Nästa är din!' : '',
      });
    }
    this.noteMinigame(rows);
    this.noteTonight(def, rows);
    if (party) {
      this.noteStandings();
      this.saveArcade();
    }
    const top = rows.filter((r) => r.place === 0).map((r) => r.player);
    hud.hideBanner();
    const card = hud.minigameResults(def.name + (mult > 1 ? ' · dubbla priser' : ''), rows, line(top.length > 1 ? 'mgTie' : 'mgWin', { name: listed(top.map((p) => p.name)) }), party ? 'p' : '');
    // On a wide screen the card stands to one side, and the winner stays in the picture beside it.
    const free = card.getBoundingClientRect().left;
    if (free > innerWidth * 0.3) moment.aside((free / 2 - innerWidth / 2) / innerWidth);
    rows.forEach((r, i) => r.prize && engine.wait(0.25 + i * 0.16).then(() => sfx.coin(i)));
    await this.waitOrSkip(5.5);

    // Back to the board. What comes next is on the curtain, so the round starts as it opens.
    await this.behindCurtain({ ...this.nextSign(), by: top.length === 1 ? top[0] : null }, () => {
      moment.end();
      hud.hidePanel();
      hud.hideWinner();
      hud.mg('');
      box.end();
      this.backOnBoard();
      // Free the arena's GPU memory, or fifteen rounds of dressed arenas pile up.
      box.end(true);
    });
  }

  /** What comes after the minigame, for the curtain: the round it names starts as it opens (`signed`). */
  nextSign() {
    this.signed = 0;
    if (this.mode.rush) return this.arcadeSign();
    const { rounds } = this.settings;
    const next = this.round + 1;
    const last = next === rounds;
    const quiet = next > rounds || (last && this.board.world.midnight);
    this.signed = quiet ? 0 : next;
    return quiet ? {} : { title: last ? 'Sista rundan!' : `Runda ${next}`, sub: last ? 'Nu gäller det!' : `av ${rounds}` };
  }

  /** The board in the picture again, after a minigame. */
  backOnBoard() {
    const { engine, board, hud, signed } = this;
    if (signed) hud.setRound(signed, this.settings.rounds, this.twistFrom && signed >= this.twistFrom);
    board.overview();
    board.snapCamera();
    engine.setView(board.scene, board.camera);
    // (at the minigame party it's the grid that is on again, not the board)
    if (this.mode.rush && !this.settings.rounds) return this.openChooser();
    music.mood('board');
    this.refreshPlayers(null);
  }

  /**
   * Step each bot driver's minigame bot (from the minigame definition, the same ones the
   * fun lab uses) every frame from the countdown on. Returns a function that stops them.
   */
  runBots(def, mg) {
    const runs = def.bot ? this.players.filter((p) => p.bot && p.connected).map((p) => ({ p, b: def.bot(mg, p, p.skill ?? 0.5, Math.random) })) : [];
    if (!runs.length) return () => {};
    return this.engine.onUpdate((dt) => {
      for (const r of runs) {
        if (r.broken) continue;
        try {
          r.b.step(dt, this.engine.time, r.p.view, (msg) => mg.input(r.p, msg));
        } catch (e) {
          // A bot bug must never stop the game: that bot just stops driving.
          r.broken = true;
          console.warn(`${def.id} bot stopped`, e);
        }
      }
    });
  }

  waitOrSkip(seconds) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.skipWait = null;
        resolve();
      };
      this.skipWait = finish;
      this.engine.wait(seconds).then(finish);
    });
  }

  // =========================================================================
  // Finale

  async finale() {
    const { engine, hud, board } = this;
    const party = !!this.mode.rush;
    this.phase = 'finale';
    this._activeId = null;
    hud.hidePanel();
    hud.setRound(0);
    board.world.onRound?.(this.settings.rounds + 1, this.settings.rounds);
    board.overview();
    // (the minigame party has no trophies: there it is all about the points)
    const how = party ? 'Flest poäng vinner.' : 'Flest pokaler vinner. Blir det lika avgör mynten.';
    this.sendAll(() => ({ screen: 'wait', title: 'Målflagg!', text: how }));
    hud.banner('Målflagg!', how);
    this.say(party ? 'arcadeOver' : 'gameOver', {}, { pose: 'think' });
    await engine.wait(3);
    hud.hush();
    hud.hideBanner();
    if (!party) await this.presentAwards();

    const rows = party ? this.table() : [];
    const ranked = [...this.players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
    if (!party)
      ranked.forEach((p, i) => {
        const prev = rows[i - 1];
        const tie = prev && prev.player.trophies === p.trophies && prev.player.coins === p.coins;
        rows.push({ player: p, place: tie ? prev.place : i });
      });
    const winners = rows.filter((r) => r.place === 0).map((r) => r.player);

    // Victory stage
    await this.behindCurtain({ title: 'Och vinnaren är…', hold: 1.3 }, () => {
      hud.hidePanel();
      music.mood('podium');
      this.podium = createPodium(engine, rows, { anna: this.anna });
      engine.setView(this.podium.scene, this.podium.camera);
      hud.renderPlayers(this.players, null, { hidden: true });
    });
    hud.banner(`${listed(winners.map((p) => p.name))} vinner!`, party ? 'Bäst på minispel i kväll' : 'Mästare i RallyParty Grand Prix');
    sfx.fanfare();
    await engine.wait(0.6);
    const crown = this.say(winners.length > 1 ? 'champions' : party ? 'arcadeChampion' : 'champion', { name: listed(winners.map((p) => p.name)) }, { pinned: true, pose: 'present', ms: 4200 });
    const report = this.raceReport(rows);
    for (const r of rows)
      this.sendView(r.player, {
        screen: 'gameover',
        place: r.place,
        title: r.place === 0 ? 'Mästare!' : `${nth(r.place + 1)} plats`,
        text: party ? this.tallyText(r) : `${count(r.player.trophies, 'pokal', 'pokaler')} · ${r.player.coins} mynt`,
        crown: party ? 'Kvällens mästare' : 'Världsmästare',
        party,
        vip: this.isVip(r.player),
        report,
      });
    await engine.wait(Math.max(2.4, crown - 0.4));
    hud.hideBanner();
    hud.hush();
    await engine.wait(0.25);
    this.phase = 'gameover';
    clearRace(); // the race is over: nothing to pick up after a reload
    const panel = hud.finalResults(rows, {
      onAgain: () => this.onward(false),
      onMinigames: () => this.onward(true),
      party,
      quote: line(party ? 'reportArcade' : 'report'),
      report,
    });
    // On a wide screen the results stand to one side, and the camera moves in on the top
    // three beside them, so the champion on the podium stays in the picture.
    const free = panel.getBoundingClientRect().left - 16;
    if (free > innerWidth * 0.3) this.podium?.closeUp((free / 2 - innerWidth / 2) / innerWidth, free / innerHeight);
  }

  /** Anna's awards (A3): two of the four named at the start, a trophy each. */
  async presentAwards() {
    const { hud } = this;
    this.awardResults = this.decideAwards();
    if (!this.awardResults.length) return;
    this.say('awardsTime', {}, { pose: 'present' });
    await this.waitOrSkip(2.4);
    for (const r of this.awardResults) {
      for (const w of r.winners) w.trophies++;
      const names = listed(r.winners.map((w) => w.name));
      hud.awardCard(r, line(r.winners.length > 1 ? 'awardTie' : names ? 'award' : 'awardNone', { award: r.award.name, name: names }));
      sfx.trophy();
      for (const w of r.winners) w.mesh?.userData.cheer(1.5);
      this.refreshPlayers(null);
      await this.waitOrSkip(4.2);
    }
    hud.hidePanel();
  }
}

// The rule modules add their methods and getters to the game (see turnRules.js, crowd.js, raceStats.js,
// resume.js, practice.js, showtime.js, rescue.js, late.js, company.js and arcade.js).
for (const part of [turnRules, crowd, raceStats, resumeRules, practiceRules, showtime, rescue, lateRules, company, arcade]) Object.defineProperties(HostGame.prototype, Object.getOwnPropertyDescriptors(part));

function loadDemoSettings() {
  let saved = {};
  try {
    saved = JSON.parse(device.get('rallyparty-demo')) || {};
  } catch {}
  const bots = Math.round(Number(params.get('bots')) || Number(saved.bots) || 3);
  return {
    // A demo is a taster: a Quick race (about 10 minutes) unless the player picked another mode.
    mode: MODES.some((m) => m.id === saved.mode) ? saved.mode : 'quick',
    bots: Math.min(MAX_PLAYERS - 1, Math.max(1, bots)),
    level: BOT_LEVELS[params.get('level')] ? params.get('level') : BOT_LEVELS[saved.level] ? saved.level : 'normal',
  };
}

function saveDemoSettings({ bots, level, mode }) {
  device.set('rallyparty-demo', JSON.stringify({ bots, level, mode }));
}

/** The big screen goes full screen (F, or the button by the sound tools) and back. */
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}

/** A laptop on the TV must not dim or sleep in the middle of a race. */
function keepScreenAwake() {
  if (!navigator.wakeLock) return;
  let lock = null;
  const request = async () => {
    if (lock || document.visibilityState !== 'visible') return;
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => (lock = null));
    } catch {}
  };
  request();
  document.addEventListener('visibilitychange', request);
  // Some browsers grant the lock only after the page was used.
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, request, true);
}

/**
 * What the mouse has clicked keeps the keyboard: Enter would press "Bay" once more instead of starting
 * the race, and Space the pause button instead of skipping a wait. So it lets go of it. (Not when the
 * keyboard did it: whoever moves around with Tab wants to stay where they are.)
 */
function mouseLetsGo() {
  let mouse = false;
  addEventListener('pointerdown', () => (mouse = true), true);
  addEventListener('keydown', () => (mouse = false), true);
  addEventListener('click', (e) => mouse && e.target.closest?.('button')?.blur());
  addEventListener('change', (e) => mouse && e.target.closest?.('select')?.blur());
}

/** The mouse pointer hides when it has been still for a while, so it doesn't sit on the TV. */
function hideIdleCursor() {
  let timer = 0;
  const wake = () => {
    document.body.classList.remove('idle-cursor');
    clearTimeout(timer);
    timer = setTimeout(() => document.body.classList.add('idle-cursor'), 3000);
  };
  addEventListener('pointermove', wake, { passive: true });
  addEventListener('pointerdown', wake, { passive: true });
  wake();
}
