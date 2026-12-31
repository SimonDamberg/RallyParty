// Late arrivals: a phone that joins while the race is on doesn't have to wait for the next one. Its driver
// builds their car in the garage meanwhile, and drives onto the grid when the next round starts.
// Mixed into HostGame (see game.js), so `this` is the game.
import { MAX_PLAYERS, START_COINS, sanitizeCar, sameName } from '../shared/constants.js';
import { freshStats } from './raceStats.js';
import { sfx } from './sfx.js';
import { listed } from '../shared/svenska.js';

export const lateRules = {
  /** Someone new, while the race is on: they wait in the garage (or hear why they can't). */
  joinLate(ch, msg, asked) {
    // (one whose phone was away when the race started, or dropped out while it was waiting)
    let p = this.late.find((x) => (x.id === msg.pid && (!x.connected || x.asked === asked)) || (msg.key && x.key === msg.key));
    if (p) {
      this.letGo(p.ch, ch);
      p.ch = ch;
      p.key = msg.key;
      p.connected = true;
    } else {
      // (the same driver in another browser: the first page is gone)
      const gone = this.late.find((x) => !x.connected && sameName(x.asked, asked));
      if (gone) this.late = this.late.filter((x) => x !== gone);
      // after the podium, the drivers who have left make room
      const racing = this.phase === 'gameover' ? this.players.filter((x) => x.connected) : this.players;
      const full = () => racing.length + this.late.length >= MAX_PLAYERS;
      if (full()) this.late = this.late.filter((x) => x.connected);
      if (this.demo || full()) {
        const free = this.players.find((x) => !x.bot && !x.connected);
        const swap = free ? ` Vill du ta över efter ${free.asked || free.name}? Gå med under det namnet.` : '';
        ch.send({ t: 'reject', reason: this.demo ? 'Loppet är upptaget.' : `Loppet är fullt: ${MAX_PLAYERS} förare.${swap}` });
        return setTimeout(() => ch.close(), 500);
      }
      p = this.newDriver(ch, { ...msg, car: msg.car || gone?.car }, asked);
      this.late.push(p);
      sfx.join();
      this.hud.toast(`${esc(p.name)} är med ${this.lateFor === 'round' ? 'från nästa runda' : 'i nästa lopp'}!`, 3500);
    }
    ch.send({ t: 'welcome', pid: p.id, code: this.code });
    this.sendLate();
    ch.send({ t: 'pause', on: this.paused });
  },

  /** What a newcomer is waiting for: the next 'round', or the next 'race' when this one is nearly over. */
  get lateFor() {
    return ['finale', 'gameover'].includes(this.phase) || this.round >= this.settings.rounds ? 'race' : 'round';
  },

  /** The garage, on the phones of those who wait. */
  sendLate() {
    for (const p of this.late.filter((x) => x.connected))
      this.sendView(p, {
        screen: 'lobby',
        late: this.lateFor,
        count: this.players.length,
        taken: this.drivers().filter((x) => x !== p).map((x) => x.car.primary),
      });
  },

  /** Everybody who has a car: in the race, or waiting for it. */
  drivers() {
    return [...this.players, ...this.late];
  },

  /** One who waits built something else. */
  updateLateCar(p, car) {
    p.car = sanitizeCar(car, p.car, this.drivers().filter((x) => x !== p).map((x) => x.car.primary));
    p.color = p.car.primary;
    this.sendLate();
  },

  /** A new round: whoever came since the last one drives onto the grid, with as much as the poorest has. */
  async letIn() {
    const come = this.late.filter((p) => p.connected).slice(0, MAX_PLAYERS - this.players.length);
    if (!come.length) return;
    this.late = this.late.filter((p) => !come.includes(p));
    const { board, hud, engine } = this;
    const coins = Math.max(START_COINS, Math.min(...this.players.map((p) => p.coins)));
    for (const p of come) {
      Object.assign(p, { coins, trophies: 0, node: board.startNode, stats: freshStats() });
      this.players.push(p);
      this.order?.push(p);
      this.makeMesh(p);
    }
    this.arrangeOnNode(board.startNode, true);
    this.refreshPlayers(null);
    this.sendAll((p) => ({ screen: 'wait', title: come.includes(p) ? 'Du är med i loppet!' : come.length > 1 ? 'Nya rivaler!' : 'En ny rival!', text: come.includes(p) ? `Du börjar med ${coins} mynt. Titta på storskärmen!` : `${names(come)} är med i loppet.`, color: p.color }));
    this.sendLate();
    this.film(come[0], 'close');
    hud.banner(come.length > 1 ? 'Nya förare!' : 'En ny förare!', `${names(come)} är med i loppet`);
    sfx.rev();
    for (const p of come) p.mesh.userData.cheer(1.6);
    await engine.wait(2);
    hud.hideBanner();
    this.camFollow = null;
    board.overview();
  },
};

const names = (list) => listed(list.map((p) => p.name));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
