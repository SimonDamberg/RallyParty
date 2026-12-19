import * as THREE from 'three';
import { Engine, shuffle } from './engine.js';
import { Board, DiceBlock } from './world/board.js';
import { createCar, faceTowards } from './world/car.js';
import { BOARD_CAR_SCALE } from './world/board.js';
import { createPodium } from './world/podium.js';
import { createAnna } from './world/anna.js';
import { TRACK_W } from './world/circuit.js';
import { line } from './annaLines.js';
import { BOT_NAMES, BOT_LEVELS, botCar, botSkill, botChoice } from './bots.js';
import { WORLDS, loadWorld } from './world/worlds/index.js';
import { Hud, esc, ordinal } from './hud.js';
import { sfx, initAudio, toggleMute } from './sfx.js';
import { MINIGAMES } from './minigames/index.js';
import { hostRoom, randomRoomCode, netMode } from '../net/transport.js';
import { palette } from '../shared/palette.js';
import { icons } from '../shared/carSvg.js';
import {
  CAR_COLORS,
  MAX_PLAYERS,
  TROPHY_COST,
  MINIGAME_PRIZES,
  ROUND_OPTIONS,
  defaultCar,
  sanitizeCar,
} from '../shared/constants.js';

const params = new URLSearchParams(location.search);
const START_COINS = 10;
// Single-device demo (?demo, inside the demo page's frame): one human on the controller
// next to the screen, against bot drivers the host plays itself.
const DEMO = params.has('demo');
const IN_FRAME = window.parent !== window;
const ANNA_SCALE = 0.9;
// Where Anna stands for each shot, from the start line: [along the straight, outwards],
// and where that shot's camera roughly sits, so she can face it.
const ANNA_SPOTS = {
  lobby: { at: [-7, -5.2], cam: [7.5, 3.8] }, // on the infield grass, behind the grid
  lights: { at: [5.5, 5], cam: [-7.8, 2.5] }, // just past the gantry, outside the track
};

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
    this.board = new Board(world);
    this.dice = new DiceBlock();
    this.board.scene.add(this.dice.mesh);
    // Boten Anna, the race director, stands by the start line.
    this.anna = createAnna();
    this.anna.scale.setScalar(ANNA_SCALE);
    this.board.scene.add(this.anna);
    this.placeAnna('lobby');
    this.engine.setView(this.board.scene, this.board.camera);

    this.players = [];
    this.phase = 'lobby';
    this.demo = DEMO ? loadDemoSettings() : null;
    this.settings = { rounds: Number(params.get('rounds')) || this.demo?.rounds || 10, world: world.info.id };
    this.round = 0;
    this.camFollow = null;
    this.minigame = null;
    this.mgQueue = [];
    this.skipWait = null;

    this.board.orbit = 0.25;
    this.board.gridView();
    this.board.snapCamera();
    this.engine.onUpdate((dt, t) => {
      if (this.engine.scene !== this.board.scene) return;
      if (this.camFollow) this.board.camTarget.copy(this.camFollow.position);
      this.board.update(dt, t);
      this.dice.update(dt, t);
      this.anna.userData.tick(dt, t);
      for (const p of this.players) p.mesh?.userData.tick(dt, t);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.skipWait) {
        e.preventDefault();
        this.skipWait();
      }
      if (e.key === 'm' || e.key === 'M') this.hud.toast(toggleMute() ? 'Sound off' : 'Sound on', 1200);
    });
    window.addEventListener('pointerdown', initAudio, { once: true });
  }

  // =========================================================================
  // Networking

  async open() {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = params.get('code') || randomRoomCode();
      try {
        this.server = await hostRoom(code);
        this.code = code;
        break;
      } catch (e) {
        if (e.message !== 'taken') {
          this.hud.showPanel(
            `<h2>Could not open a room</h2><p>${esc(e.message)}</p><p>Check your internet connection and reload.</p>`,
          );
          return;
        }
      }
    }
    const base = location.origin + location.pathname;
    const extra = netMode() === 'local' ? '&net=local' : '';
    this.joinUrl = `${base}?room=${this.code}${extra}`;
    if (!this.demo) this.hud.setRoomCode(this.code, base);
    this.server.onConnection((ch) => {
      ch.on('data', (msg) => this.onMessage(ch, msg));
      ch.on('close', () => this.onDisconnect(ch));
    });
    window.__rally = this; // handy for debugging from the console
    this.showLobby();
    // The demo page waits for the room before it connects the controller.
    if (IN_FRAME) window.parent.postMessage({ rally: 'host-ready', code: this.code }, location.origin);
  }

  onMessage(ch, msg) {
    if (msg.t === 'join') return this.handleJoin(ch, msg);
    const p = this.players.find((x) => x.ch === ch);
    if (!p) return;
    switch (msg.t) {
      case 'car':
        if (this.phase === 'lobby') this.updateCar(p, msg.car);
        break;
      case 'rounds':
        if (this.phase === 'lobby' && this.isVip(p) && ROUND_OPTIONS.includes(msg.value)) {
          this.settings.rounds = msg.value;
          if (this.demo) saveDemoSettings(Object.assign(this.demo, { rounds: msg.value }));
          this.refreshLobby();
        }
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
        p.name = name;
        if (clash) {
          // The player took a bot's name: the bot picks another one.
          clash.name = BOT_NAMES.find((n) => !this.players.some((x) => x.name.toLowerCase() === n.toLowerCase())) || `Bot ${this.players.indexOf(clash)}`;
          this.makeMesh(clash);
        }
        this.makeMesh(p);
        this.arrangeOnNode(p.node, true);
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
        else if (this.phase === 'gameover' && this.isVip(p)) this.backToLobby();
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
        if (this.phase === 'minigame' && this.minigame) this.minigame.input(p, msg);
    }
  }

  handleJoin(ch, msg) {
    const name = String(msg.name || '').trim().slice(0, 12) || `Player ${this.players.length + 1}`;
    let p = msg.pid && this.players.find((x) => x.id === msg.pid);
    // A different person on the same device (shared storage) must not take over a live player.
    if (p && p.connected && p.name !== name) p = null;
    if (p) {
      // Reconnecting phone (refresh, wake from sleep...)
      const old = p.ch;
      p.ch = ch;
      p.connected = true;
      if (old && old !== ch) old.close();
      ch.send({ t: 'welcome', pid: p.id, code: this.code });
      this.sendView(p, p.view);
      this.refreshPlayers();
      this.hud.toast(`${esc(p.name)} is back!`);
      return;
    }
    if (this.phase !== 'lobby') {
      ch.send({ t: 'reject', reason: 'The game has already started. Wait for the next one!' });
      return setTimeout(() => ch.close(), 500);
    }
    if (this.players.length >= MAX_PLAYERS) {
      ch.send({ t: 'reject', reason: `The room is full (${MAX_PLAYERS} players max).` });
      return setTimeout(() => ch.close(), 500);
    }
    const used = new Set(this.players.map((x) => x.car.primary));
    const free = CAR_COLORS.filter((c) => !used.has(c.hex));
    const car = defaultCar(free[0].hex, this.players.length);
    p = {
      id: 'p' + Math.random().toString(36).slice(2, 10),
      name,
      car,
      color: car.primary,
      coins: START_COINS,
      trophies: 0,
      node: this.board.startNode,
      ch,
      connected: true,
      view: null,
      pending: null,
    };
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
      if (entrance && k === missing - 1) setTimeout(() => this.phase === 'lobby' && this.say('demoBots', { count: want }, { pinned: true, pose: 'present' }), 500);
    };
    for (let k = 0; k < missing; k++) entrance ? setTimeout(() => add(k), 450 + k * 380) : add(k);
    reskill();
    this.arrangeOnNode(this.board.startNode, true);
    this.refreshLobby();
  }

  addBot() {
    const taken = this.players.map((x) => x.car.primary);
    const name = BOT_NAMES.find((n) => !this.players.some((x) => x.name.toLowerCase() === n.toLowerCase())) || `Bot ${this.players.length}`;
    const car = botCar(taken, this.players.length);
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
    if (!p) return;
    p.connected = false;
    p.disconnectedAt = Date.now();
    if (this.phase === 'minigame') this.minigame?.input(p, { t: 'joy', x: 0, y: 0 });
    if (this.phase === 'lobby') this.refreshLobby();
    else {
      this.refreshPlayers();
      this.hud.toast(`${esc(p.name)} disconnected — they can rejoin with code ${this.code}`, 4000);
    }
  }

  isVip(p) {
    return this.players.find((x) => x.connected && !x.bot) === p;
  }

  me(p) {
    return { name: p.name, color: p.color, car: p.car, coins: p.coins, trophies: p.trophies };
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
    this.hud.renderPlayers(this.players, activeId, { hidden: this.phase === 'lobby' });
    for (const p of this.players) this.sendView(p, p.view);
  }

  /**
   * Ask player p for an action from their phone. Resolves with the action
   * message, or with `auto` if they time out or stay disconnected.
   */
  ask(p, view, { kinds, timeout = 45, auto = {}, bot = null }) {
    return new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(() => {
        const waited = (Date.now() - started) / 1000;
        const offlineFor = p.connected ? 0 : (Date.now() - Math.max(p.disconnectedAt || 0, started)) / 1000;
        if (waited > timeout || offlineFor > 6) {
          cancel();
          resolve({ ...auto, auto: true });
        }
      }, 250);
      const cancel = () => {
        clearInterval(timer);
        p.pending = null;
      };
      p.pending = { kinds, resolve, cancel };
      this.sendView(p, view);
      // A bot thinks for a moment (in game time), then answers like a phone would.
      if (p.bot)
        this.engine.wait(0.7 + Math.random() * 0.9).then(() => {
          if (p.pending?.resolve !== resolve) return;
          cancel();
          resolve({ t: 'act', kind: kinds[0], ...(bot ? bot() : auto) });
        });
    });
  }

  // =========================================================================
  // Boten Anna

  /** Stand Anna by the start straight, facing the camera of the given shot. */
  placeAnna(spot = 'lobby') {
    const { board, anna } = this;
    const n = board.nodes[0];
    const out = board._startOutward();
    const { at, cam } = ANNA_SPOTS[spot] || ANNA_SPOTS.lobby;
    const spotAt = (a, o) => n.pos.clone().addScaledVector(n.dir, a).addScaledVector(out, o).setY(0);
    anna.position.copy(spotAt(...at));
    const face = spotAt(...cam).sub(anna.position);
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
      cam.position.copy(board.camTarget).add(board.camOffset);
      cam.lookAt(board.camTarget);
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
    if (pinned && this.annaScreenPoint(true)) {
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
    setTimeout(() => this.phase === 'lobby' && !this.players.length && this.say(idle, {}, { pinned: true, pose: 'wave' }), 900);
    this._chat = setInterval(() => {
      if (this.phase !== 'lobby') return clearInterval(this._chat);
      if (performance.now() - (this._saidAt || 0) < 9000) return;
      const count = this.players.filter((p) => p.connected).length;
      this.say(count && Math.random() < 0.4 && !this.demo ? 'ready' : idle, { count }, { pinned: true, pose: Math.random() < 0.5 ? 'wave' : 'present' });
    }, 2500);
    this.hud.setRound(0);
    this.hud.renderPlayers(this.players, null, { hidden: true });
    // The demo has no room to join: the controller next to the screen sets up the race.
    if (this.demo) {
      this.hud.hidePanel();
      return this.refreshLobby();
    }
    this.hud.lobby({
      code: this.code,
      joinUrl: this.joinUrl,
      players: this.players,
      rounds: this.settings.rounds,
      netMode: netMode(),
      onStart: () => {
        initAudio();
        this.startGame();
      },
      onRounds: (r) => {
        this.settings.rounds = r;
        this.refreshLobby();
      },
      worlds: WORLDS,
      world: this.settings.world,
      onWorld: (id) => this.setWorld(id),
    });
    this.refreshLobby();
  }

  refreshLobby() {
    this.hud.updateLobby(this.players, this.settings.rounds, this.settings.world, this.loadingWorld);
    const bots = this.players.filter((p) => p.bot).length;
    if (this.demo) this.hud.setDemoChip(`You vs ${bots} bot${bots === 1 ? '' : 's'}`, BOT_LEVELS[this.demo.level].name);
    for (const p of this.players) {
      this.sendView(p, {
        screen: 'lobby',
        vip: this.isVip(p),
        rounds: this.settings.rounds,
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
      this.board = new Board(world);
      this.board.scene.add(this.dice.mesh, this.anna);
      this.placeAnna('lobby');
      this.hud.hush();
      for (const p of this.players) {
        p.node = this.board.startNode;
        if (p.mesh) this.board.scene.add(p.mesh);
      }
      this.arrangeOnNode(this.board.startNode, true);
      this.engine.setView(this.board.scene, this.board.camera);
      this.board.orbit = 0.25;
      this.board.gridView();
      this.board.snapCamera();
      disposeScene(old.scene);
      try {
        localStorage.setItem('rallyparty-world', id);
      } catch {}
    } catch (e) {
      console.error('Could not load world', id, e);
      this.hud.toast(`Couldn't load that world`, 2500);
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
    this.board.scene.add(p.mesh);
  }

  backToLobby() {
    if (this.podium) {
      this.podium.dispose();
      this.podium = null;
    }
    for (const p of this.players) {
      p.coins = START_COINS;
      p.trophies = 0;
      p.node = this.board.startNode;
    }
    // Drop players that left during the last game.
    this.players = this.players.filter((p) => {
      if (!p.connected) this.board.scene.remove(p.mesh);
      return p.connected;
    });
    this.arrangeOnNode(this.board.startNode, true);
    this.board.scene.add(this.anna);
    this.anna.scale.setScalar(ANNA_SCALE);
    this.placeAnna('lobby');
    this.engine.setView(this.board.scene, this.board.camera);
    this.board.orbit = 0.25;
    this.board.gridView();
    this.board.setStartLights(0);
    this.camFollow = null;
    this.hud.hideBanner();
    this.showLobby();
  }

  // =========================================================================
  // Main game flow

  async startGame() {
    if (this.phase !== 'lobby') return;
    const active = this.players.filter((p) => p.connected);
    if (!active.length) return;
    for (const p of this.players) if (!p.connected) this.board.scene.remove(p.mesh);
    this.players = active;
    this.phase = 'intro';
    if (this.demo) this.hud.el.chip.hidden = true;
    clearInterval(this._chat);
    this.hud.hush();
    this.hud.hidePanel();
    this.board.orbit = 0;
    try {
      await this.runGame();
    } catch (e) {
      console.error(e);
      this.hud.showPanel(`<h2>Oops, something broke</h2><pre>${esc(e.stack || e)}</pre>`);
    }
  }

  async runGame() {
    const { engine, board, hud } = this;
    this.round = 0;
    for (const p of this.players) {
      p.coins = START_COINS;
      p.trophies = 0;
      p.node = board.startNode;
    }
    this.arrangeOnNode(board.startNode, true);
    this.refreshPlayers(null);
    this.sendAll(() => ({ screen: 'wait', title: 'Lights out!', text: 'Eyes on the big screen.' }));

    // Minigame rush (?rush): skip the board and play minigames back to back.
    if (params.has('rush')) {
      for (this.round = 1; this.round <= this.settings.rounds; this.round++) {
        hud.setRound(this.round, this.settings.rounds);
        await this.playMinigame();
      }
      return this.finale();
    }

    // Formation: five red lights, then lights out and away we go
    board.lightsView();
    board.orbit = 0;
    this.placeAnna('lights');
    hud.banner('Grand Prix', `${this.players.length} driver${this.players.length > 1 ? 's' : ''} · ${this.settings.rounds} rounds`);
    await engine.wait(0.5);
    const welcome = this.say('start', { rounds: this.settings.rounds }, { pinned: true, pose: 'present' });
    await engine.wait(Math.max(1.1, welcome - 0.6));
    hud.hideBanner();
    this.say('lights', {}, { pinned: true, pose: 'point', ms: 4200 });
    for (let i = 1; i <= 5; i++) {
      board.setStartLights(i);
      sfx.countdown();
      await engine.wait(0.6);
    }
    await engine.wait(0.5 + Math.random() * 0.8);
    board.setStartLights(0);
    sfx.go();
    board.cheering = true;
    hud.banner('Lights out!', 'And away we go');
    this.say('lightsOut', {}, { pinned: true, pose: 'cheer', ms: 1700 });
    for (const p of this.players) p.mesh.userData.cheer(1.2);
    await engine.wait(1.6);
    board.cheering = false;
    hud.hush();
    board.overview();

    // Turn order
    this.order = shuffle(this.players);
    hud.banner('Starting order', this.order.map((p, i) => `P${i + 1} ${p.name}`).join('   '));
    this.say('order', { first: this.order[0].name }, { pose: 'present' });
    await engine.wait(2.5);

    // Reveal the trophy
    const firstTrophy = shuffle(board.trophyCandidates.filter((n) => n !== 4))[0];
    board.placeTrophy(firstTrophy);
    board.follow(board.nodes[firstTrophy].pos, true);
    hud.banner('Chase the trophy!', `Drive past it with ${TROPHY_COST} coins to buy it`);
    this.say('trophy', { cost: TROPHY_COST }, { pose: 'point' });
    sfx.trophy();
    await engine.wait(2.8);
    hud.hideBanner();

    for (this.round = 1; this.round <= this.settings.rounds; this.round++) {
      hud.setRound(this.round, this.settings.rounds);
      board.overview();
      const last = this.round === this.settings.rounds;
      hud.banner(last ? 'Final lap!' : `Round ${this.round}`, last ? 'Make it count!' : `of ${this.settings.rounds}`);
      if (last) this.say('finalLap', {}, { pose: 'cheer' });
      else if (this.round === 1 || Math.random() < 0.5) this.say('round', { round: this.round, total: this.settings.rounds }, { pose: 'wave' });
      sfx.go();
      await engine.wait(1.8);
      hud.hideBanner();
      for (const p of this.order) await this.takeTurn(p);
      this._activeId = null;
      await this.playMinigame();
    }
    await this.finale();
  }

  // --- a single player's turn ------------------------------------------------
  async takeTurn(p) {
    const { engine, board, hud, dice } = this;
    this.phase = 'turn';
    this.refreshPlayers(p.id);
    for (const o of this.players)
      if (o !== p) this.sendView(o, { screen: 'wait', title: `${p.name}'s turn`, text: 'Watch the big screen!', color: p.color });

    this.camFollow = p.mesh;
    board.follow(p.mesh.position);
    hud.banner(
      `${p.name}'s turn`,
      p.bot ? 'Bot driver' : !p.connected ? '(offline · rolling automatically)' : this.demo ? 'Tap ROLL on your controller' : 'Roll the dice from your phone',
    );
    if (Math.random() < 0.45) this.say('roll', { name: p.name }, { pose: 'point' });

    dice.start(10);
    const head = () => dice.mesh.position.copy(p.mesh.position).add(new THREE.Vector3(0, 2.9, 0));
    const offDice = engine.onUpdate(head);
    head();
    await this.ask(p, { screen: 'roll' }, { kinds: ['roll'], timeout: 40 });
    const n = dice.stop();
    sfx.dice();
    p.mesh.userData.cheer(0.6);
    await engine.tween(0.25, (k) => dice.mesh.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.5));
    hud.banner(`${p.name} rolled ${n}!`);
    if (n >= 8) this.say('rolledHigh', { n, name: p.name }, { pose: 'cheer' });
    else if (n <= 2) this.say('rolledLow', { n, name: p.name }, { pose: 'shrug' });
    this.sendView(p, { screen: 'wait', title: `You rolled ${n}!`, text: 'Driving…', color: p.color });
    await engine.wait(0.8);
    hud.hideBanner();

    await this.movePlayer(p, n);
    offDice();
    dice.mesh.visible = false;
    await this.landOn(p);
    this.arrangeOnNode(p.node);
    await engine.wait(0.6);
    this.camFollow = null;
  }

  async movePlayer(p, steps) {
    const { board, dice } = this;
    let remaining = steps;
    dice.mesh.scale.setScalar(0.7);
    while (remaining > 0) {
      const node = board.nodes[p.node];
      let nextId = node.next[0];
      if (node.next.length > 1) {
        this.hud.banner('Which way?', `${p.name} is choosing…`);
        this.say('choice', { name: p.name }, { pose: 'think' });
        const res = await this.ask(
          p,
          {
            screen: 'choice',
            title: 'Which way?',
            options: node.choices.map((label, i) => ({ label, value: i })),
          },
          {
            kinds: ['choice'],
            timeout: 30,
            auto: { value: Math.floor(Math.random() * node.next.length) },
            bot: () => ({ value: botChoice(this.board, node, p) }),
          },
        );
        nextId = node.next[res.value] ?? node.next[0];
        this.hud.hideBanner();
        this.sendView(p, { screen: 'wait', title: `${remaining} to go`, text: 'Driving…', color: p.color });
      }
      await this.drive(p, nextId, remaining === steps, remaining === 1);
      remaining--;
      dice.draw(remaining);
      if (remaining === 0) dice.mesh.visible = false;
      if (nextId === board.trophyNode) await this.trophyOffer(p, remaining);
    }
  }

  /** Drive one space along the track: accelerate on the first, brake on the last. */
  drive(p, nodeId, first, last) {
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
    sfx.hop();
    const ease = first && last ? (t) => t * t * (3 - 2 * t) : first ? (t) => t * t : last ? (t) => 1 - (1 - t) * (1 - t) : (t) => t;
    const st = p.mesh.userData.state;
    let prevK = 0;
    return this.engine
      .tween(first || last ? 0.48 : 0.34, (k) => {
        pointAt(k, p.mesh.position);
        pointAt(Math.min(1, k + 0.08), ahead);
        if (ahead.distanceToSquared(p.mesh.position) > 1e-4) faceTowards(p.mesh, ahead.x - p.mesh.position.x, ahead.z - p.mesh.position.z, 0.25);
        else faceTowards(p.mesh, to.x - from.x, to.z - from.z, 0.25);
        st.moving = Math.min(1, Math.max(0.3, (k - prevK) * 30));
        prevK = k;
      }, ease)
      .then(() => {
        if (last) st.moving = 0;
      });
  }

  /** Park every car standing on a node in a tidy grid formation. */
  arrangeOnNode(nodeId, instant = false) {
    const here = this.players.filter((p) => p.node === nodeId);
    here.forEach((p, i) => {
      const { pos, yaw } = this.board.slot(nodeId, i, here.length);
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

  async trophyOffer(p, remaining) {
    const { engine, hud, board, dice } = this;
    this.camFollow = null;
    board.follow(p.mesh.position, true);
    const diceWasVisible = dice.mesh.visible;
    dice.mesh.visible = false;
    await engine.tween(0.4, (k) => (board.trophy.position.y = k * 1.7));
    try {
      await this._trophyOffer(p, remaining);
    } finally {
      if (board.trophy.position.y > 0) await engine.tween(0.3, (k) => (board.trophy.position.y = (1 - k) * 1.7));
      dice.mesh.visible = diceWasVisible && remaining > 0;
    }
  }

  async _trophyOffer(p, remaining) {
    const { engine, hud, board } = this;
    if (p.coins < TROPHY_COST) {
      hud.banner('Not enough coins!', `${p.name} needs ${TROPHY_COST} coins for the trophy`);
      this.say('trophyPoor', { name: p.name, cost: TROPHY_COST }, { pose: 'shrug' });
      p.mesh.userData.sad(1.5);
      sfx.lose();
      await engine.wait(1.8);
      hud.hideBanner();
      this.camFollow = p.mesh;
      return;
    }
    hud.banner('The trophy!', `Will ${p.name} buy it for ${TROPHY_COST} coins?`);
    const res = await this.ask(
      p,
      {
        screen: 'confirm',
        title: 'Buy the trophy?',
        text: `It costs ${TROPHY_COST} coins. You have ${p.coins}.`,
        yes: 'Buy it!',
        no: 'No thanks',
      },
      { kinds: ['confirm'], timeout: 30, auto: { value: true } },
    );
    if (res.value) {
      this.addCoins(p, -TROPHY_COST, false);
      p.trophies++;
      sfx.trophy();
      p.mesh.userData.cheer(2.5);
      board.cheering = true;
      hud.banner(`${p.name} takes the trophy!`, `That's ${p.trophies} so far`);
      this.say('trophyBuy', { name: p.name }, { pose: 'cheer' });
      this.refreshPlayers();
      this.floatAt(p.mesh.position, '+1 trophy', '#F6D88E');
      await engine.wait(2.2);
      board.cheering = false;
      await this.moveTrophy();
      board.follow(p.mesh.position, true);
      await engine.wait(0.6);
    } else {
      hud.banner(`${p.name} passes on the trophy`, '');
      this.say('trophyPass', { name: p.name }, { pose: 'shrug' });
      await engine.wait(1.2);
    }
    hud.hideBanner();
    if (remaining > 0) this.sendView(p, { screen: 'wait', title: `${remaining} to go`, text: 'Driving…', color: p.color });
    this.camFollow = p.mesh;
  }

  async moveTrophy() {
    const { board, engine, hud } = this;
    const choices = board.trophyCandidates.filter((n) => n !== board.trophyNode);
    const next = choices[Math.floor(Math.random() * choices.length)];
    const from = board.trophy.position.clone();
    const to = board.nodes[next].pos.clone();
    hud.banner('The trophy is moving!', '');
    this.say('trophyMove', {}, { pose: 'point' });
    this.camFollow = board.trophy;
    board.camOffset.set(0, 20, 22);
    await engine.tween(2.2, (k) => {
      board.trophy.position.lerpVectors(from, to, k);
      board.trophy.position.y = Math.sin(k * Math.PI) * 8;
    });
    board.placeTrophy(next);
    sfx.thud();
    await engine.wait(1);
    this.camFollow = null;
  }

  // --- spaces & events -------------------------------------------------------
  async landOn(p) {
    const { board, hud, engine } = this;
    const node = board.nodes[p.node];
    if (p.node === board.trophyNode) return;
    switch (node.type) {
      case 'start':
      case 'boost':
        hud.banner('Boost!', `${p.name} +3 coins`);
        if (Math.random() < 0.5) this.say('boost', { name: p.name }, { pose: 'cheer' });
        this.addCoins(p, 3);
        sfx.coin();
        p.mesh.userData.cheer(0.8);
        await engine.wait(1.2);
        break;
      case 'penalty':
        hud.banner('Penalty!', `${p.name} −3 coins`);
        if (Math.random() < 0.6) this.say('penalty', { name: p.name }, { pose: 'shrug' });
        this.addCoins(p, -3);
        sfx.lose();
        p.mesh.userData.sad(1.2);
        await engine.wait(1.2);
        break;
      case 'radio':
        await this.radioEvent(p);
        break;
      case 'hazard':
        await this.hazardEvent(p);
        break;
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
        hud.banner('New sponsor!', `${p.name} signs a deal worth 8 coins`);
        this.addCoins(p, 8);
      },
      () => {
        hud.banner('Fan zone party!', `Everyone gets 3 coins · ${p.name} gets 6`);
        board.cheering = true;
        for (const o of this.players) this.addCoins(o, o === p ? 6 : 3);
      },
    ];
    if (others.length)
      events.push(() => {
        hud.banner('The undercut!', `${p.name} takes 3 coins from every rival`);
        for (const o of others) this.addCoins(p, -this.addCoins(o, -3));
      });
    events[Math.floor(Math.random() * events.length)]();
    this.sendView(p, { screen: 'wait', title: 'Team radio', text: hud.el.bannerSub.textContent, color: p.color });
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
        hud.banner('Puncture!', `${p.name} pays 6 coins for new tyres`);
        p.mesh.userData.sad(2.2);
        this.addCoins(p, -6);
        await engine.wait(2.2);
      },
      async () => {
        hud.banner('Spin out!', `${p.name} gets towed somewhere random`);
        const choices = board.nodes.filter((n) => n.id !== board.trophyNode && n.id !== p.node);
        const dest = choices[Math.floor(Math.random() * choices.length)];
        const from = p.mesh.position.clone();
        const to = dest.pos.clone().setY(dest.surfaceY);
        this.camFollow = p.mesh;
        board.camOffset.set(0, 22, 14);
        p.mesh.userData.sad(1);
        await engine.tween(0.8, (k) => (p.mesh.rotation.y += k * 0.5));
        await engine.tween(1.8, (k) => {
          p.mesh.position.lerpVectors(from, to, k);
          p.mesh.position.y += Math.sin(k * Math.PI) * 6;
        });
        p.node = dest.id;
        sfx.thud();
        await engine.wait(0.8);
      },
    ];
    if (others.length) {
      events.push(async () => {
        const o = others[Math.floor(Math.random() * others.length)];
        hud.banner('Team orders!', `${p.name} swaps coins with ${o.name}`);
        const a = p.coins;
        this.addCoins(p, o.coins - a);
        this.addCoins(o, a - o.coins);
        await engine.wait(2.4);
      });
      events.push(async () => {
        hud.banner('Pit stop fee!', `${p.name} pays 2 coins to every rival`);
        p.mesh.userData.sad(1.5);
        for (const o of others) this.addCoins(o, -this.addCoins(p, -2));
        await engine.wait(2.4);
      });
    }
    const ev = events[Math.floor(Math.random() * events.length)];
    this.sendView(p, { screen: 'wait', title: 'Hazard!', text: 'Look at the big screen…', color: p.color });
    await ev();
  }

  /** Change coins (never below 0). Returns the actual change. */
  addCoins(p, delta, float = true) {
    const before = p.coins;
    p.coins = Math.max(0, p.coins + delta);
    const d = p.coins - before;
    if (float && d !== 0 && this.engine.scene === this.board.scene)
      this.floatAt(p.mesh.position, (d > 0 ? '+' : '') + d + ' ' + icons.coin, d > 0 ? palette.gold[300] : palette.brand[300]);
    this.refreshPlayers();
    return d;
  }

  floatAt(pos, text, color) {
    const v = pos.clone().add(new THREE.Vector3(0, 1.8, 0)).project(this.engine.camera);
    const r = this.engine.renderer.domElement.getBoundingClientRect();
    this.hud.floatText(text, (v.x * 0.5 + 0.5) * r.width, (-v.y * 0.5 + 0.5) * r.height, color);
  }

  // =========================================================================
  // Minigames

  nextMinigame() {
    // ?mg=id (or a comma list, played in turn) forces the minigame
    const ids = (params.get('mg') || '').split(',').filter((id) => MINIGAMES.some((m) => m.id === id));
    if (ids.length) {
      this.mgForced = (this.mgForced ?? -1) + 1;
      return MINIGAMES.find((m) => m.id === ids[this.mgForced % ids.length]);
    }
    if (!this.mgQueue.length) this.mgQueue = shuffle(MINIGAMES);
    return this.mgQueue.pop();
  }

  async playMinigame() {
    const { engine, hud } = this;
    const def = this.nextMinigame();
    this.camFollow = null;
    this.board.overview();
    hud.banner('Minigame time!', '');
    this.say('minigame', {}, { pose: 'cheer' });
    sfx.fanfare();
    await engine.wait(1.8);
    hud.hideBanner();
    hud.hush();

    const ctx = {
      engine,
      hud,
      sfx,
      players: this.players,
      setView: (p, view) => this.sendView(p, view),
      // floating text over a 3D point in the minigame scene
      float: (pos, html, color) => this.floatAt(pos, html, color),
    };
    const mg = def.create(ctx);
    engine.setView(mg.scene, mg.camera);
    hud.renderPlayers(this.players, null, { hidden: true });

    // Intro & ready-up
    this.phase = 'mgIntro';
    for (const p of this.players) p.ready = !p.connected;
    hud.minigameIntro(def, this.players, this.demo ? 'Tap <b>Ready</b> on your controller' : undefined);
    // Bots read the rules for a moment too.
    for (const p of this.players.filter((x) => x.bot))
      engine.wait(0.8 + Math.random() * 2).then(() => {
        if (this.phase !== 'mgIntro' || p.ready) return;
        p.ready = true;
        hud.updateReady(this.players);
        this._checkReady?.();
      });
    const pad = mg.view(this.players[0])?.controls; // lets the demo page size the controller early
    this.sendAll((p) => ({ screen: 'mgIntro', name: def.name, howTo: def.howTo, controls: def.controlsText, pad, ready: p.ready }));
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this._checkReady = this.skipWait = null;
        resolve();
      };
      const timer = setTimeout(done, 30000);
      this._checkReady = () => this.players.every((p) => p.ready || !p.connected) && done();
      this.skipWait = done;
      this._checkReady();
    });
    hud.hidePanel();

    // Countdown & play
    this.sendAll((p) => mg.view(p));
    const offBots = this.runBots(def, mg);
    // Standard 3-2-1-GO, unless the minigame runs its own start (e.g. Lights Out).
    if (!def.ownStart) {
      for (const [i, n] of ['3', '2', '1'].entries()) {
        hud.countdown(n);
        sfx.countdown();
        mg.onCountdown?.(i + 1);
        await engine.wait(0.8);
      }
      hud.countdown('GO!');
      sfx.go();
      mg.onCountdown?.(4);
      setTimeout(() => hud.countdown(''), 700);
    }
    this.phase = 'minigame';
    this.minigame = mg;
    const results = await mg.play().finally(offBots);
    this.minigame = null;
    this.phase = 'mgResults';

    // Prizes
    hud.countdown('FINISH!');
    sfx.fanfare();
    await engine.wait(1.6);
    hud.countdown('');
    const rows = results
      .map((r) => ({ ...r, player: this.players.find((p) => p.id === r.id) }))
      .filter((r) => r.player)
      .sort((a, b) => a.place - b.place);
    for (const r of rows) {
      r.prize = MINIGAME_PRIZES[r.place] ?? 0;
      this.addCoins(r.player, r.prize, false);
      this.sendView(r.player, {
        screen: 'results',
        title: r.place === 0 ? 'Victory!' : `P${r.place + 1}`,
        text: r.label || '',
        prize: r.prize,
        anna: r.place === 0 ? 'Grattis! That was a great drive.' : r.place === rows.length - 1 && rows.length > 2 ? 'Shake it off. Next one is yours!' : '',
      });
    }
    const top = rows.filter((r) => r.place === 0).map((r) => r.player.name);
    hud.minigameResults(def.name, rows, line(top.length > 1 ? 'mgTie' : 'mgWin', { name: top.join(' & ') }));
    await this.waitOrSkip(6);
    hud.hidePanel();
    hud.mg('');
    mg.dispose?.();
    engine.setView(this.board.scene, this.board.camera);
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
    this.phase = 'finale';
    this._activeId = null;
    hud.setRound(0);
    board.overview();
    this.sendAll(() => ({ screen: 'wait', title: 'Game over!', text: 'And the winner is…' }));
    hud.banner('Game over!', 'And the winner is…');
    this.say('gameOver', {}, { pose: 'think' });
    await engine.wait(3);
    hud.hush();

    const ranked = [...this.players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
    const rows = [];
    ranked.forEach((p, i) => {
      const prev = rows[i - 1];
      const tie = prev && prev.player.trophies === p.trophies && prev.player.coins === p.coins;
      rows.push({ player: p, place: tie ? prev.place : i });
    });
    const winners = rows.filter((r) => r.place === 0).map((r) => r.player);

    // Victory stage
    this.podium = createPodium(engine, rows, { anna: this.anna });
    engine.setView(this.podium.scene, this.podium.camera);
    hud.renderPlayers(this.players, null, { hidden: true });
    hud.banner(winners.map((p) => p.name).join(' & ') + (winners.length > 1 ? ' win!' : ' wins!'), 'Champion of the RallyParty Grand Prix');
    sfx.fanfare();
    await engine.wait(0.6);
    const crown = this.say(winners.length > 1 ? 'champions' : 'champion', { name: winners.map((p) => p.name).join(' & ') }, { pinned: true, pose: 'present', ms: 4200 });
    for (const r of rows)
      this.sendView(r.player, {
        screen: 'gameover',
        place: r.place,
        title: r.place === 0 ? 'Champion!' : `${ordinal(r.place + 1)} place`,
        text: `${r.player.trophies} trophies · ${r.player.coins} coins`,
        vip: this.isVip(r.player),
      });
    await engine.wait(Math.max(2.4, crown - 0.4));
    hud.hideBanner();
    hud.hush();
    this.phase = 'gameover';
    hud.finalResults(rows, {
      onAgain: () => this.backToLobby(),
      quote: line('thanks'),
    });
  }
}

function loadDemoSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('rallyparty-demo') || '{}');
  } catch {}
  const bots = Math.round(Number(params.get('bots')) || saved.bots || 3);
  return {
    // A demo is a taster: 5 rounds (about 10 minutes) unless the player picked another length.
    rounds: ROUND_OPTIONS.includes(saved.rounds) ? saved.rounds : 5,
    bots: Math.min(MAX_PLAYERS - 1, Math.max(1, bots)),
    level: BOT_LEVELS[params.get('level')] ? params.get('level') : BOT_LEVELS[saved.level] ? saved.level : 'normal',
  };
}

function saveDemoSettings({ bots, level, rounds }) {
  try {
    localStorage.setItem('rallyparty-demo', JSON.stringify({ bots, level, rounds }));
  } catch {}
}

/** Free the GPU memory of a scene we no longer show. Cached textures are re-uploaded if used again. */
function disposeScene(scene) {
  const seen = new Set();
  const free = (x) => {
    if (x && !seen.has(x)) {
      seen.add(x);
      x.dispose?.();
    }
  };
  scene.traverse((o) => {
    free(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) free(v);
      for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture) free(u.value);
      free(m);
    }
  });
  free(scene.userData.envTexture);
}
