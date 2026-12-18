import * as THREE from 'three';
import { Engine, shuffle } from './engine.js';
import { Board, DiceBlock } from './world/board.js';
import { createCharacter, faceTowards } from './world/character.js';
import { createPodium } from './world/podium.js';
import { Hud, esc, ordinal } from './hud.js';
import { sfx, initAudio, toggleMute } from './sfx.js';
import { MINIGAMES } from './minigames/index.js';
import { hostRoom, randomRoomCode, netMode } from '../net/transport.js';
import { PLAYER_COLORS, MAX_PLAYERS, TROPHY_COST, MINIGAME_PRIZES, ROUND_OPTIONS } from '../shared/constants.js';

const params = new URLSearchParams(location.search);
const START_COINS = 10;

/**
 * The host is authoritative: it owns all game state, renders the 3D world,
 * and tells each phone which screen ("view") to show.
 */
export class HostGame {
  constructor(root) {
    root.innerHTML = '<div class="stage"></div><div class="hud"></div>';
    this.engine = new Engine(root.querySelector('.stage'));
    this.hud = new Hud(root.querySelector('.hud'));
    this.board = new Board();
    this.dice = new DiceBlock();
    this.board.scene.add(this.dice.mesh);
    this.engine.setView(this.board.scene, this.board.camera);

    this.players = [];
    this.phase = 'lobby';
    this.settings = { rounds: Number(params.get('rounds')) || 10 };
    this.round = 0;
    this.camFollow = null;
    this.minigame = null;
    this.mgQueue = [];
    this.skipWait = null;

    this.board.orbit = 0.15;
    this.board.overview();
    this.board.snapCamera();
    this.engine.onUpdate((dt, t) => {
      if (this.engine.scene !== this.board.scene) return;
      if (this.camFollow) this.board.camTarget.copy(this.camFollow.position);
      this.board.update(dt, t);
      this.dice.update(dt, t);
      for (const p of this.players) p.mesh?.userData.tick(dt, t);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.skipWait) {
        e.preventDefault();
        this.skipWait();
      }
      if (e.key === 'm' || e.key === 'M') this.hud.toast(toggleMute() ? '🔇 Muted' : '🔊 Sound on', 1200);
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
    this.hud.setRoomCode(this.code, base);
    this.server.onConnection((ch) => {
      ch.on('data', (msg) => this.onMessage(ch, msg));
      ch.on('close', () => this.onDisconnect(ch));
    });
    window.__rally = this; // handy for debugging from the console
    this.showLobby();
  }

  onMessage(ch, msg) {
    if (msg.t === 'join') return this.handleJoin(ch, msg);
    const p = this.players.find((x) => x.ch === ch);
    if (!p) return;
    switch (msg.t) {
      case 'color':
        if (this.phase === 'lobby') this.cycleColor(p);
        break;
      case 'rounds':
        if (this.phase === 'lobby' && this.isVip(p) && ROUND_OPTIONS.includes(msg.value)) {
          this.settings.rounds = msg.value;
          this.refreshLobby();
        }
        break;
      case 'start':
        if (this.phase === 'lobby' && this.isVip(p)) this.startGame();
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
    const used = new Set(this.players.map((x) => x.color));
    const color = PLAYER_COLORS.find((c) => !used.has(c.hex)).hex;
    p = {
      id: 'p' + Math.random().toString(36).slice(2, 10),
      name,
      color,
      hat: this.players.length,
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
    this.refreshLobby();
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
    return this.players.find((x) => x.connected) === p;
  }

  me(p) {
    return { name: p.name, color: p.color, hat: p.hat, coins: p.coins, trophies: p.trophies };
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
  ask(p, view, { kinds, timeout = 45, auto = {} }) {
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
    });
  }

  // =========================================================================
  // Lobby

  showLobby() {
    this.phase = 'lobby';
    this.hud.setRound(0);
    this.hud.renderPlayers(this.players, null, { hidden: true });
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
    });
    this.refreshLobby();
  }

  refreshLobby() {
    this.hud.updateLobby(this.players, this.settings.rounds);
    for (const p of this.players) {
      this.sendView(p, {
        screen: 'lobby',
        vip: this.isVip(p),
        rounds: this.settings.rounds,
        count: this.players.filter((x) => x.connected).length,
      });
    }
  }

  cycleColor(p) {
    const used = new Set(this.players.filter((x) => x !== p).map((x) => x.color));
    let i = PLAYER_COLORS.findIndex((c) => c.hex === p.color);
    for (let k = 0; k < PLAYER_COLORS.length; k++) {
      i = (i + 1) % PLAYER_COLORS.length;
      if (!used.has(PLAYER_COLORS[i].hex)) break;
    }
    p.color = PLAYER_COLORS[i].hex;
    p.hat = (p.hat + 1) % 6;
    this.makeMesh(p);
    this.arrangeOnNode(p.node, true);
    p.mesh.userData.cheer(0.8);
    this.refreshLobby();
  }

  makeMesh(p) {
    if (p.mesh) this.board.scene.remove(p.mesh);
    p.mesh = createCharacter(p, { label: true });
    p.mesh.userData.label.position.y = 2.1;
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
    this.engine.setView(this.board.scene, this.board.camera);
    this.board.orbit = 0.15;
    this.board.overview();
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
    this.sendAll(() => ({ screen: 'wait', title: "Let's rally!", text: 'Look at the big screen.' }));

    board.overview();
    hud.banner("Let's Rally!", `${this.players.length} player${this.players.length > 1 ? 's' : ''} · ${this.settings.rounds} rounds`);
    sfx.fanfare();
    await engine.wait(2.5);

    // Turn order
    this.order = shuffle(this.players);
    hud.banner('Turn order', this.order.map((p, i) => `${i + 1}. ${p.name}`).join('   '));
    await engine.wait(2.5);

    // Reveal the trophy
    const firstTrophy = shuffle(board.trophyCandidates.filter((n) => n !== 4))[0];
    board.placeTrophy(firstTrophy);
    board.follow(board.nodes[firstTrophy].pos, true);
    hud.banner('Find the trophy!', `Pass by it with ${TROPHY_COST} coins to buy it`);
    sfx.trophy();
    await engine.wait(2.8);
    hud.hideBanner();

    for (this.round = 1; this.round <= this.settings.rounds; this.round++) {
      hud.setRound(this.round, this.settings.rounds);
      board.overview();
      const last = this.round === this.settings.rounds;
      hud.banner(last ? 'Final round!' : `Round ${this.round}`, last ? 'Make it count!' : '');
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
    board.camOffset.set(0, 15, 11);
    hud.banner(`${p.name}'s turn`, p.connected ? 'Hit the dice block from your phone!' : '(offline — rolling automatically)');

    dice.start(10);
    const head = () => dice.mesh.position.copy(p.mesh.position).add(new THREE.Vector3(0, 3.2, 0));
    const offDice = engine.onUpdate(head);
    head();
    await this.ask(p, { screen: 'roll' }, { kinds: ['roll'], timeout: 40 });
    const n = dice.stop();
    sfx.dice();
    p.mesh.userData.cheer(0.6);
    await engine.tween(0.25, (k) => dice.mesh.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.5));
    hud.banner(`${p.name} rolled ${n}!`);
    this.sendView(p, { screen: 'wait', title: `You rolled ${n}!`, text: 'Moving…', color: p.color });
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
        const res = await this.ask(
          p,
          {
            screen: 'choice',
            title: 'Which way?',
            options: node.choices.map((label, i) => ({ label, value: i })),
          },
          { kinds: ['choice'], timeout: 30, auto: { value: Math.floor(Math.random() * node.next.length) } },
        );
        nextId = node.next[res.value] ?? node.next[0];
        this.hud.hideBanner();
        this.sendView(p, { screen: 'wait', title: `${remaining} to go`, text: 'Moving…', color: p.color });
      }
      await this.hop(p, nextId);
      remaining--;
      dice.draw(remaining);
      if (remaining === 0) dice.mesh.visible = false;
      if (nextId === board.trophyNode) await this.trophyOffer(p, remaining);
    }
  }

  hop(p, nodeId) {
    const from = p.mesh.position.clone();
    const to = this.board.nodes[nodeId].pos.clone();
    to.y = this.board.nodes[nodeId].surfaceY;
    p.node = nodeId;
    faceTowards(p.mesh, to.x - from.x, to.z - from.z);
    sfx.hop();
    return this.engine.tween(0.34, (k) => {
      p.mesh.position.lerpVectors(from, to, k);
      p.mesh.position.y = from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * 1.1;
    }, (t) => t);
  }

  /** Spread out all characters standing on a node so they don't overlap. */
  arrangeOnNode(nodeId, instant = false) {
    const node = this.board.nodes[nodeId];
    const here = this.players.filter((p) => p.node === nodeId);
    here.forEach((p, i) => {
      const target = node.pos.clone().add(this.board.slotOffset(i, here.length));
      target.y = node.surfaceY;
      if (instant) {
        p.mesh.position.copy(target);
        p.mesh.rotation.y = 0;
      } else {
        const from = p.mesh.position.clone();
        this.engine.tween(0.25, (k) => p.mesh.position.lerpVectors(from, target, k));
        this.engine.tween(0.25, (k) => faceTowards(p.mesh, 0, 1, k));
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
        title: 'Buy the trophy? 🏆',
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
      hud.banner(`${p.name} got a trophy!`, `That's ${p.trophies} 🏆`);
      this.refreshPlayers();
      this.floatAt(p.mesh.position, '+1 🏆', '#ffd23f');
      await engine.wait(2.2);
      await this.moveTrophy();
      board.follow(p.mesh.position, true);
      await engine.wait(0.6);
    } else {
      hud.banner(`${p.name} passes on the trophy`, '');
      await engine.wait(1.2);
    }
    hud.hideBanner();
    if (remaining > 0) this.sendView(p, { screen: 'wait', title: `${remaining} to go`, text: 'Moving…', color: p.color });
    this.camFollow = p.mesh;
  }

  async moveTrophy() {
    const { board, engine, hud } = this;
    const choices = board.trophyCandidates.filter((n) => n !== board.trophyNode);
    const next = choices[Math.floor(Math.random() * choices.length)];
    const from = board.trophy.position.clone();
    const to = board.nodes[next].pos.clone();
    hud.banner('The trophy is moving!', '');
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
      case 'blue':
        this.addCoins(p, 3);
        sfx.coin();
        p.mesh.userData.cheer(1);
        await engine.wait(1.1);
        break;
      case 'red':
        this.addCoins(p, -3);
        sfx.lose();
        p.mesh.userData.sad(1.2);
        await engine.wait(1.1);
        break;
      case 'lucky':
        await this.luckyEvent(p);
        break;
      case 'unlucky':
        await this.unluckyEvent(p);
        break;
    }
    hud.hideBanner();
  }

  async luckyEvent(p) {
    const { hud, engine } = this;
    sfx.lucky();
    p.mesh.userData.cheer(2);
    const others = this.players.filter((o) => o !== p);
    const events = [
      () => {
        hud.banner('Treasure chest!', `${p.name} finds 8 coins`);
        this.addCoins(p, 8);
      },
      () => {
        hud.banner('Coin shower!', `Everyone gets 3 coins — ${p.name} gets 6`);
        for (const o of this.players) this.addCoins(o, o === p ? 6 : 3);
      },
    ];
    if (others.length)
      events.push(() => {
        hud.banner('Tax time!', `${p.name} collects 3 coins from everyone`);
        for (const o of others) this.addCoins(p, -this.addCoins(o, -3));
      });
    events[Math.floor(Math.random() * events.length)]();
    this.sendView(p, { screen: 'wait', title: '🍀 Lucky!', text: hud.el.bannerSub.textContent, color: p.color });
    await engine.wait(2.4);
  }

  async unluckyEvent(p) {
    const { hud, engine, board } = this;
    sfx.unlucky();
    const others = this.players.filter((o) => o !== p);
    const events = [
      async () => {
        hud.banner('Pickpocket!', `${p.name} loses 6 coins`);
        p.mesh.userData.sad(2);
        this.addCoins(p, -6);
        await engine.wait(2.2);
      },
      async () => {
        hud.banner('Whirlwind!', `${p.name} is blown somewhere random`);
        const choices = board.nodes.filter((n) => n.id !== board.trophyNode && n.id !== p.node);
        const dest = choices[Math.floor(Math.random() * choices.length)];
        const from = p.mesh.position.clone();
        const to = dest.pos.clone();
        to.y = dest.surfaceY;
        this.camFollow = p.mesh;
        board.camOffset.set(0, 18, 20);
        await engine.tween(2, (k) => {
          p.mesh.position.lerpVectors(from, to, k);
          p.mesh.position.y += Math.sin(k * Math.PI) * 10;
          p.mesh.rotation.y = k * Math.PI * 8;
        });
        p.node = dest.id;
        p.mesh.rotation.y = 0;
        sfx.thud();
        await engine.wait(0.8);
      },
    ];
    if (others.length) {
      events.push(async () => {
        const o = others[Math.floor(Math.random() * others.length)];
        hud.banner('Chaos swap!', `${p.name} swaps coins with ${o.name}`);
        const a = p.coins;
        this.addCoins(p, o.coins - a);
        this.addCoins(o, a - o.coins);
        await engine.wait(2.4);
      });
      events.push(async () => {
        hud.banner('Feeling generous!', `${p.name} gives 2 coins to everyone`);
        for (const o of others) this.addCoins(o, -this.addCoins(p, -2));
        await engine.wait(2.4);
      });
    }
    const ev = events[Math.floor(Math.random() * events.length)];
    this.sendView(p, { screen: 'wait', title: '⚡ Unlucky!', text: 'Look at the big screen…', color: p.color });
    await ev();
  }

  /** Change coins (never below 0). Returns the actual change. */
  addCoins(p, delta, float = true) {
    const before = p.coins;
    p.coins = Math.max(0, p.coins + delta);
    const d = p.coins - before;
    if (float && d !== 0 && this.engine.scene === this.board.scene)
      this.floatAt(p.mesh.position, (d > 0 ? '+' : '') + d + ' 🪙', d > 0 ? '#ffe066' : '#ff6b7a');
    this.refreshPlayers();
    return d;
  }

  floatAt(pos, text, color) {
    const v = pos.clone().add(new THREE.Vector3(0, 2.4, 0)).project(this.engine.camera);
    const r = this.engine.renderer.domElement.getBoundingClientRect();
    this.hud.floatText(text, (v.x * 0.5 + 0.5) * r.width, (-v.y * 0.5 + 0.5) * r.height, color);
  }

  // =========================================================================
  // Minigames

  nextMinigame() {
    const forced = MINIGAMES.find((m) => m.id === params.get('mg'));
    if (forced) return forced;
    if (!this.mgQueue.length) this.mgQueue = shuffle(MINIGAMES);
    return this.mgQueue.pop();
  }

  async playMinigame() {
    const { engine, hud } = this;
    const def = this.nextMinigame();
    this.camFollow = null;
    this.board.overview();
    hud.banner('Minigame time!', '');
    sfx.fanfare();
    await engine.wait(1.8);
    hud.hideBanner();

    const ctx = {
      engine,
      hud,
      sfx,
      players: this.players,
      setView: (p, view) => this.sendView(p, view),
    };
    const mg = def.create(ctx);
    engine.setView(mg.scene, mg.camera);
    hud.renderPlayers(this.players, null, { hidden: true });

    // Intro & ready-up
    this.phase = 'mgIntro';
    for (const p of this.players) p.ready = !p.connected;
    hud.minigameIntro(def, this.players);
    this.sendAll((p) => ({ screen: 'mgIntro', name: def.name, howTo: def.howTo, controls: def.controlsText, ready: p.ready }));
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
    for (const n of ['3', '2', '1']) {
      hud.countdown(n);
      sfx.countdown();
      await engine.wait(0.8);
    }
    hud.countdown('GO!');
    sfx.go();
    setTimeout(() => hud.countdown(''), 700);
    this.phase = 'minigame';
    this.minigame = mg;
    const results = await mg.play();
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
        title: r.place === 0 ? 'You won! 🎉' : `${ordinal(r.place + 1)} place`,
        text: r.label || '',
        prize: r.prize,
      });
    }
    hud.minigameResults(def.name, rows);
    await this.waitOrSkip(6);
    hud.hidePanel();
    hud.mg('');
    mg.dispose?.();
    engine.setView(this.board.scene, this.board.camera);
    this.refreshPlayers(null);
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
    await engine.wait(3);

    const ranked = [...this.players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
    const rows = [];
    ranked.forEach((p, i) => {
      const prev = rows[i - 1];
      const tie = prev && prev.player.trophies === p.trophies && prev.player.coins === p.coins;
      rows.push({ player: p, place: tie ? prev.place : i });
    });
    const winners = rows.filter((r) => r.place === 0).map((r) => r.player);

    // Victory stage
    this.podium = createPodium(engine, rows);
    engine.setView(this.podium.scene, this.podium.camera);
    hud.renderPlayers(this.players, null, { hidden: true });
    hud.banner(winners.map((p) => p.name).join(' & ') + (winners.length > 1 ? ' win!' : ' wins!'), '🏆🏆🏆');
    sfx.fanfare();
    for (const r of rows)
      this.sendView(r.player, {
        screen: 'gameover',
        place: r.place,
        title: r.place === 0 ? 'You win! 🏆' : `${ordinal(r.place + 1)} place`,
        text: `${r.player.trophies} trophies · ${r.player.coins} coins`,
        vip: this.isVip(r.player),
      });
    await engine.wait(3);
    hud.hideBanner();
    this.phase = 'gameover';
    hud.finalResults(rows, {
      onAgain: () => this.backToLobby(),
    });
  }
}
