// Board rules from docs/improvement-ideas.md: Slipstream (A2), Anna's trophy tow (A5),
// DRS zones (B1), team radio cards and the pit-lane shop (B2), and the final-lap twist (A6).
// Mixed into HostGame (see game.js), so `this` is the game.
import * as THREE from 'three';
import { SLIPSTREAM, SLIPSTREAM_RANGE, DRS_SPACES, ITEMS, TWIST_ROUNDS, itemById } from '../shared/constants.js';
import { icons } from '../shared/carSvg.js';
import { palette } from '../shared/palette.js';
import { faceTowards } from './world/car.js';
import { sfx } from './sfx.js';
import { distance, route, stepsBack } from './route.js';
import { carsAhead, botShop } from './bots.js';
import { line } from './annaLines.js';

const TWIST_WHEEL = [
  { id: 'coins', label: '+10 mynt' },
  { id: 'tow', label: 'Pokalbogsering' },
  { id: 'turbo', label: 'Turbo' },
];

export const turnRules = {
  // --- A2 Slipstream -----------------------------------------------------------------------

  /** +2 for last place (from round 2), or for starting 1-3 spaces behind another car. */
  slipstreamFor(p) {
    if (this.players.length < 2) return null;
    const st = this.standings();
    const last = st[st.length - 1];
    const tiedAll = st.every((o) => o.trophies === last.trophies && o.coins === last.coins);
    if (this.round > 1 && last === p && !tiedAll) return { why: 'last' };
    const ahead = carsAhead(this.board, this.players, p, SLIPSTREAM_RANGE);
    return ahead.length ? { why: 'behind', other: ahead[0].o } : null;
  },

  async slipstream(p, slip) {
    const { hud, engine } = this;
    hud.banner(`Slipstream! +${SLIPSTREAM}`, slip.why === 'last' ? `${p.name} ligger sist` : `${p.name} ligger i rygg på ${slip.other.name}`);
    sfx.whoosh();
    if (p.stats) p.stats.slipstreams++;
    this.floatAt(p.mesh.position, `+${SLIPSTREAM} slipstream`, palette.space.drs);
    // Slipstream comes up on about half of all turns, so Anna only remarks on some of them.
    if (Math.random() < 0.3) this.say(slip.why === 'last' ? 'slipLast' : 'slipBehind', { name: p.name, other: slip.other?.name }, { pose: 'point' });
    await engine.wait(1.1);
  },

  // --- A5 Anna's trophy tow ----------------------------------------------------------------

  /** After a purchase (or the twist wheel), Anna tows the trophy to just ahead of last place. */
  async towTrophy(to = null) {
    const { board, engine, hud } = this;
    const last = to || this.standings().at(-1);
    const free = board.trophyCandidates.filter((n) => n !== board.trophyNode && n !== last.node);
    const near = free.filter((c) => {
      const d = distance(board, last.node, c, 20);
      return d >= 4 && d <= 16;
    });
    const pool = near.length ? near : free;
    const next = pool[Math.floor(Math.random() * pool.length)];
    hud.banner('Anna bogserar pokalen', `Den hamnar strax framför ${last.name}`);
    this.say('trophyTow', { name: last.name }, { pose: 'point' });
    await this.flyTrophy(next);
    // Show who it's for: the trophy and the last car in one shot.
    board.follow(board.nodes[next].pos.clone().lerp(last.mesh.position, 0.5), 'drive');
    last.mesh.userData.cheer(1.2);
    await engine.wait(1.4);
    hud.hideBanner();
  },

  /** The trophy flies in an arc to space `nodeId`. */
  async flyTrophy(nodeId, { height = 8, secs = 2.2 } = {}) {
    const { board, engine } = this;
    const from = board.trophy.position.clone();
    const to = board.nodes[nodeId].pos.clone();
    this.camFollow = board.trophy;
    board.follow(from, 'fly');
    sfx.whoosh();
    await engine.tween(secs, (k) => {
      board.trophy.position.lerpVectors(from, to, k);
      board.trophy.position.y = Math.sin(k * Math.PI) * height;
    });
    board.placeTrophy(nodeId);
    sfx.thud();
    this.fx.ring(to, palette.gold[300], 4.4);
    this.fx.dust(to);
    await engine.wait(0.6);
    this.camFollow = null;
  },

  // --- B1 DRS zones ------------------------------------------------------------------------

  async drsZone(p) {
    const { hud, engine } = this;
    hud.banner('DRS öppet!', `${p.name} susar ${DRS_SPACES} rutor till`);
    sfx.boost();
    p.mesh.userData.cheer(0.8);
    if (Math.random() < 0.6) this.say('drs', { name: p.name }, { pose: 'cheer' });
    await engine.wait(0.7);
    hud.hideBanner();
    this.fx.stars(p.mesh.position, 10, [palette.space.drs, '#ffffff']);
    await this.movePlayer(p, DRS_SPACES, { dice: false, fast: true });
    await this.landOn(p, { drs: false });
  },

  // --- B2 Team radio cards -----------------------------------------------------------------

  /** The card a driver holds, as phones show it. */
  itemCard(p) {
    const it = itemById(p.item);
    return it && { id: it.id, name: it.name, text: it.text };
  },

  giveItem(p, id) {
    p.item = id;
    this.refreshPlayers();
  },

  /** Play p's card before rolling. Returns false (card kept) when it can't do anything yet. */
  async useItem(p) {
    const { hud, engine, board } = this;
    const it = itemById(p.item);
    if (!it) return false;
    if (it.id === 'tow') {
      const target = carsAhead(board, this.players, p, 60)[0]?.o;
      if (!target) return this.itemFizzle(p, 'Ingen framför att bogsera!');
      this.spendItem(p, it);
      hud.banner(`${p.name} kastar en bogserlina!`, `${target.name} dras 3 rutor bakåt`);
      sfx.clunk();
      this.say('itemTow', { name: p.name, other: target.name }, { pose: 'shrug' });
      this.film(target, 'drive');
      await engine.wait(0.8);
      await this.reverse(target, 3);
      target.mesh.userData.sad(1.4);
      this.floatAt(target.mesh.position, '−3 rutor', palette.brand[300]);
      await engine.wait(1);
    } else if (it.id === 'magnet') {
      const path = board.trophyNode == null ? null : route(board, p.node, board.trophyNode);
      if (!path?.length) return this.itemFizzle(p, 'Pokalen står ju precis här!');
      this.spendItem(p, it);
      const dest = path[Math.max(0, path.length - 1 - 4)];
      hud.banner(`${p.name} slår på pokalmagneten!`, 'Pokalen hoppar närmare');
      this.say('itemMagnet', { name: p.name }, { pose: 'point' });
      await this.flyTrophy(dest, { height: 4, secs: 1.4 });
    } else {
      this.spendItem(p, it);
      p.turbo = true;
      hud.banner(`${p.name} drar på turbon!`, 'En extra tärning den här turen');
      sfx.rev();
      p.mesh.userData.cheer(1);
      this.say('itemTurbo', { name: p.name }, { pose: 'cheer' });
      await engine.wait(1.3);
    }
    hud.hideBanner();
    return true;
  },

  spendItem(p, it) {
    p.item = null;
    if (p.stats) p.stats.itemsUsed++;
    this.floatAt(p.mesh.position, `${icons[it.id]} ${it.name}`, palette.gold[300]);
    this.refreshPlayers();
  },

  async itemFizzle(p, text) {
    this.hud.banner(text, `${p.name} behåller kortet`);
    await this.engine.wait(1.4);
    this.hud.hideBanner();
    return false;
  },

  /** Drive a car backwards `k` spaces (a tow rope), facing forwards like a car being dragged. */
  async reverse(p, k) {
    const { board, engine } = this;
    let at = p.node;
    const off = new THREE.Vector3();
    for (const prev of stepsBack(board, p.node, k)) {
      const to = board.nodes[prev].pos.clone().setY(board.nodes[prev].surfaceY);
      const path = board.pathBetween(prev, at);
      const pts = path ? [...path].reverse() : [board.nodes[at].pos.clone(), to];
      // Blend from where the car is parked onto the racing line, as drive() does.
      const from = p.mesh.position.clone();
      off.copy(from).sub(pts[0]).setY(0);
      sfx.hop();
      await engine.tween(0.32, (t) => {
        const f = Math.min(pts.length - 1.0001, t * (pts.length - 1));
        const i = Math.floor(f);
        p.mesh.position.lerpVectors(pts[i], pts[i + 1], f - i).setY(to.y).addScaledVector(off, (1 - t) * (1 - t));
      });
      at = prev;
    }
    const n = board.nodes[at];
    faceTowards(p.mesh, n.dir.x, n.dir.z, 1);
    p.node = at;
    this.arrangeOnNode(at);
  },

  /** The pit-lane shop: a driver without a card may buy one on the way in. */
  async pitShop(p) {
    const { hud, engine } = this;
    if (p.item || p.coins < Math.min(...ITEMS.map((i) => i.price))) return;
    const dice = this.dice.mesh.visible;
    this.dice.mesh.visible = false;
    hud.banner('Depåbutiken', `${p.name} bläddrar bland teamradiokorten`);
    if (Math.random() < 0.5) this.say('shop', { name: p.name }, { pose: 'present' });
    const res = await this.ask(
      p,
      { screen: 'shop', coins: p.coins, items: ITEMS.map((i) => ({ id: i.id, name: i.name, text: i.text, price: i.price, afford: p.coins >= i.price })) },
      { kinds: ['shop'], timeout: 25, auto: { value: null }, bot: () => ({ value: botShop(this.board, this.players, p) }) },
    );
    const it = itemById(res.value);
    if (it && p.coins >= it.price) {
      this.addCoins(p, -it.price);
      this.giveItem(p, it.id);
      sfx.coin();
      hud.banner(`${p.name} köper en ${it.name.toLowerCase()}`, it.text);
    } else hud.banner('Tittade bara', `${p.name} kör vidare`);
    await engine.wait(1.2);
    hud.hideBanner();
    this.dice.mesh.visible = dice;
  },

  // --- A6 Final-lap twist ------------------------------------------------------------------

  /** The first round of the twist: the last three, or from round 2 in a short race. */
  get twistFrom() {
    return Math.max(2, this.settings.rounds - TWIST_ROUNDS + 1);
  },

  get twistOn() {
    return !this.mode?.rush && this.round >= this.twistFrom;
  },

  /** Anna announces the twist and spins the bonus wheel for whoever is last. */
  async finalLapTwist() {
    const { hud, engine } = this;
    hud.setRound(this.round, this.settings.rounds, true);
    hud.banner('Slutspurt!', 'Bonusrutorna och det sista minispelet ger dubbelt');
    sfx.fanfare();
    this.say('twist', {}, { pose: 'present' });
    await engine.wait(3);
    hud.hideBanner();
    const last = this.standings().at(-1);
    const k = Math.floor(Math.random() * TWIST_WHEEL.length);
    await hud.wheel({ name: last.name, color: last.color, segments: TWIST_WHEEL.map((s) => s.label), result: k, engine, quote: line('wheel', { name: last.name }) });
    const prize = TWIST_WHEEL[k].id;
    if (prize === 'coins') {
      this.film(last, 'close');
      await engine.wait(0.8);
      this.addCoins(last, 10, true, null, last.mesh.position);
      last.mesh.userData.cheer(1.5);
      hud.banner(`${last.name} vinner 10 mynt!`, 'Från bonushjulet');
      await engine.wait(1.8);
    } else if (prize === 'tow') {
      await this.towTrophy(last);
    } else {
      last.turbo = true;
      this.film(last, 'close');
      sfx.rev();
      last.mesh.userData.cheer(1.5);
      hud.banner(`${last.name} får en turbo!`, 'En extra tärning i nästa slag');
      await engine.wait(1.8);
    }
    hud.hideBanner();
  },
};

export { TWIST_WHEEL };
