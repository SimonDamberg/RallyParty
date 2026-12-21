// A question everyone answers at once: Anna's quiz, the minigame vote, pit-wall bets.
// Phones answer with { t: 'poll', id, value }; bots answer through `bot(p)`, which returns
// { value, delay } (delay in seconds of game time) or null to stay out of it.

let nextId = 1;

export class Poll {
  /**
   * @param {object} game the HostGame (for its clock and the open polls)
   * @param {object} o
   * @param {object[]} o.players who may answer
   * @param {number} [o.seconds] closes by itself after this long (0 = only by close())
   * @param {(value: any, p: object) => boolean} [o.valid] which answers count
   * @param {(p: object) => ({ value: any, delay: number } | null)} [o.bot] a bot's answer
   * @param {(p: object, value: any) => void} [o.onAnswer] called for each answer
   */
  constructor(game, { players, seconds = 0, valid = () => true, bot = null, onAnswer = null }) {
    this.id = nextId++;
    this.game = game;
    this.players = players;
    this.valid = valid;
    this.onAnswer = onAnswer;
    this.answers = new Map(); // player id → { value, t } (t: seconds after the poll opened)
    this.t0 = game.engine.time;
    this.closed = false;
    this.done = new Promise((resolve) => (this._resolve = resolve));
    game.polls.set(this.id, this);
    if (seconds) game.engine.wait(seconds).then(() => this.close());
    if (bot)
      for (const p of players)
        if (p.bot) {
          const a = bot(p);
          if (a) game.engine.wait(a.delay).then(() => this.answer(p, a.value));
        }
  }

  /** Seconds since the poll opened. */
  get elapsed() {
    return this.game.engine.time - this.t0;
  }

  /** A player's answer (the first one counts). Returns true if it was taken. */
  answer(p, value) {
    if (this.closed || this.answers.has(p.id) || !this.players.includes(p) || !this.valid(value, p)) return false;
    this.answers.set(p.id, { value, t: this.elapsed });
    this.onAnswer?.(p, value);
    this.check();
    return true;
  }

  /** Close as soon as everyone who still can has answered (also after a phone drops out). */
  check() {
    if (!this.closed && this.players.every((x) => this.answers.has(x.id) || !x.connected)) this.close();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.game.polls.delete(this.id);
    this._resolve(this.answers);
  }
}
