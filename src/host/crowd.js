// Things everyone does, not just the driver whose turn it is: phone reactions (C1),
// pit-wall bets (C2), Anna's quiz (B1) and the minigame vote (D1).
// Mixed into HostGame (see game.js), so `this` is the game.
import { REACTIONS, REACT_COOLDOWN, PREDICT_PRIZE, BET_SECONDS, BET_STAKES, BET_SEED, QUIZ_SECONDS, QUIZ_PRIZE, VOTE_SECONDS } from '../shared/constants.js';
import { palette } from '../shared/palette.js';
import { Poll } from './poll.js';
import { nextQuestion } from './quiz.js';
import { line, teaseFor } from './annaLines.js';
import { botPredict, botQuiz, botReaction } from './bots.js';
import { sfx } from './sfx.js';
import { whose, listed } from '../shared/svenska.js';

export const crowd = {
  // --- C1 Phone reactions ------------------------------------------------------------------

  /** A phone sent a reaction: it pops up over the car whose turn it is (or at the bottom, when there is no car to see). */
  react(p, id) {
    const r = REACTIONS.find((x) => x.id === id);
    const now = performance.now();
    if (!r || now - (p.reactAt || 0) < REACT_COOLDOWN * 1000 - 400) return;
    p.reactAt = now;
    if (p.stats) p.stats.reactions++;
    const choosing = this.phase === 'choose';
    const onBoard = !choosing && this.engine.scene === this.board.scene;
    const car = onBoard ? (this.turnPlayer || p).mesh : null;
    const pt = car ? this.screenPoint(car.position, 2.6) : null;
    this.hud.reaction(r.emoji, p.name, p.color, pt);
    sfx.pop();
    // Anna answers some of them, when she isn't busy.
    p.burst = (p.burst || []).filter((t) => now - t < 10000).concat(now);
    if (now - (this._saidAt || 0) < 3500 || now - (this._annaReactAt || 0) < 9000) return;
    let key = null;
    if (p.burst.length >= 3) key = 'reactSpam';
    else if (id === 'boo' && Math.random() < 0.3) key = 'reactBoo';
    else if (id === 'laugh' && Math.random() < 0.15) key = 'reactLaugh';
    else if (id === 'cheer' && Math.random() < 0.12) key = 'reactCheer';
    if (key) {
      this._annaReactAt = now;
      if (choosing) return this.chooser.say(line(key, { name: p.name }), true);
      this.say(key, { name: p.name }, { pose: key === 'reactSpam' ? 'shrug' : 'present' });
    }
  },

  /** Bots in the demo react to what happens now and then, so the human isn't the only fan. */
  botsReact(kind, subject = null, chance = 0.3) {
    for (const b of this.players)
      if (b.bot && b !== subject && Math.random() < chance)
        this.engine.wait(0.4 + Math.random() * 1.6).then(() => this.react(b, botReaction(kind)));
  },

  /** The crowd in the stands cheers or boos: a burst of reactions and a roar. */
  crowdReacts(good, at) {
    const pt = at && this.screenPoint(at, 2.4);
    this.hud.crowdBurst(good ? ['🎉', '👏', '🙌'] : ['👎', '😱', '🙈'], pt);
    if (good) sfx.crowdCheer();
    else sfx.crowdBoo();
  },

  // --- C2 Pit-wall bets ----------------------------------------------------------------------

  /**
   * Everyone except `subject` bets on what happens next: a pick and a stake, which leaves
   * their coins at once. `betWindow()` holds the turn while they bet; `resolvePrediction()`
   * splits the pot among the right calls (see BET_SEED in constants.js for the rules).
   * Options are { value, label, sub? }.
   */
  openPrediction(subject, question, options) {
    this.closePrediction();
    const others = this.players.filter((o) => o !== subject && o.connected);
    if (!others.length) return null;
    const pr = { subject, question, options, locked: false, truth: null, t0: this.engine.time, rollover: this.betRollover || 0, payouts: null };
    this.betRollover = 0;
    pr.poll = new Poll(this, {
      players: others,
      valid: (v, p) =>
        !!v &&
        options.some((o) => o.value === v.pick) &&
        (BET_STAKES.includes(v.stake) ? v.stake <= p.coins : v.stake === 0 && p.coins <= 0),
      bot: (p) => botPredict(options, p),
      onAnswer: (p, v) => {
        if (v.stake) this.addCoins(p, -v.stake, false);
        sfx.tick();
        this.showBets();
        this.sendSpectators();
      },
    });
    this.prediction = pr;
    this.showBets();
    this.sendSpectators();
    return pr;
  },

  /** Hold the turn while the pit wall bets: until everyone is in, or BET_SECONDS pass. */
  async betWindow(pr) {
    if (!pr) return;
    await Promise.race([pr.poll.done, this.engine.wait(BET_SECONDS)]);
    this.lockPrediction();
  },

  /** Every bet so far: [{ p, pick, stake }]. */
  betsOf(pr) {
    return [...pr.poll.answers]
      .map(([id, a]) => ({ p: this.players.find((x) => x.id === id), pick: a.value.pick, stake: a.value.stake }))
      .filter((b) => b.p);
  },

  /** The pot: every stake, plus Anna's seed once someone has staked, plus any rollover. */
  betPot(pr) {
    const staked = this.betsOf(pr).reduce((s, b) => s + b.stake, 0);
    return staked + (staked ? BET_SEED : 0) + pr.rollover;
  },

  /** Seconds (real time) left to bet. */
  betLeft(pr) {
    if (pr.locked) return 0;
    return Math.max(0, BET_SECONDS - (this.engine.time - pr.t0)) / (this.engine.timeScale || 1);
  },

  lockPrediction() {
    const pr = this.prediction;
    if (!pr || pr.locked) return;
    pr.locked = true;
    pr.poll.close();
    this.showBets();
    this.sendSpectators();
  },

  /**
   * The answer is in: the right calls split the pot in proportion to their stakes (the odd
   * coins go to the biggest stakes). Nobody staked right? The pot rolls over to the next bet.
   */
  resolvePrediction(truth) {
    const pr = this.prediction;
    if (!pr || pr.truth != null) return;
    this.lockPrediction();
    pr.truth = truth;
    const bets = this.betsOf(pr);
    const right = bets.filter((b) => b.pick === truth);
    const staked = right.filter((b) => b.stake > 0);
    const pot = this.betPot(pr);
    const winStake = staked.reduce((s, b) => s + b.stake, 0);
    pr.payouts = new Map(); // player id → coins won
    if (winStake) {
      let left = pot;
      for (const b of staked) {
        const w = Math.floor((pot * b.stake) / winStake);
        pr.payouts.set(b.p.id, w);
        left -= w;
      }
      for (const b of [...staked].sort((x, y) => y.stake - x.stake)) {
        if (left <= 0) break;
        pr.payouts.set(b.p.id, pr.payouts.get(b.p.id) + 1);
        left--;
      }
    } else if (pot) {
      this.betRollover = pot;
      pr.rolledOver = pot;
    }
    for (const b of right) if (!b.stake) pr.payouts.set(b.p.id, PREDICT_PRIZE);
    for (const b of bets) {
      const won = pr.payouts.get(b.p.id) || 0;
      if (won) this.addCoins(b.p, won, false);
      if (b.p.stats) {
        if (b.pick === truth) b.p.stats.predictions++;
        b.p.stats.betNet = (b.p.stats.betNet || 0) + won - b.stake;
      }
    }
    this.showBets();
    if (bets.length) {
      const best = right.map((b) => ({ ...b, net: (pr.payouts.get(b.p.id) || 0) - b.stake })).sort((a, b) => b.net - a.net)[0];
      const quiet = performance.now() - (this._saidAt || 0) > 2500;
      if (best && best.net >= 8 && quiet) this.say('betBig', { name: best.p.name, n: pr.payouts.get(best.p.id) }, { pose: 'cheer' });
      else if (pr.rolledOver >= 6 && quiet) this.say('betRollover', { pot: pr.rolledOver }, { pose: 'shrug' });
      else if (right.length && Math.random() < 0.35 && quiet) this.say('predictRight', { name: listed(right.map((b) => b.p.name)) }, { pose: 'point' });
      if (best && best.net > 0) sfx.coin();
    }
    this.sendSpectators();
  },

  /** End the bet. One that was never settled gives every stake (and the rollover) back. */
  closePrediction() {
    const pr = this.prediction;
    if (!pr) return;
    pr.poll.close();
    if (pr.truth == null) {
      for (const b of this.betsOf(pr)) if (b.stake) this.addCoins(b.p, b.stake, false);
      this.betRollover = (this.betRollover || 0) + pr.rollover;
      this.hud.bets(null);
    }
    this.prediction = null;
  },

  /** The pit-wall board on the big screen. */
  showBets() {
    const pr = this.prediction;
    if (!pr) return this.hud.bets(null);
    const bets = this.betsOf(pr);
    this.hud.bets({
      q: pr.question,
      options: pr.options.map((o) => ({
        ...o,
        bets: bets
          .filter((b) => b.pick === o.value)
          .map((b) => ({ name: b.p.name, color: b.p.color, stake: b.stake, won: pr.payouts ? pr.payouts.get(b.p.id) || 0 : null })),
      })),
      waiting: pr.poll.players.filter((p) => p.connected && !pr.poll.answers.has(p.id)).map((p) => ({ name: p.name, color: p.color })),
      pot: this.betPot(pr),
      rollover: pr.rollover,
      seconds: BET_SECONDS / (this.engine.timeScale || 1),
      left: this.betLeft(pr),
      locked: pr.locked,
      truth: pr.truth,
      rolledOver: pr.rolledOver || 0,
    });
  },

  /** What a waiting phone shows during someone else's turn. */
  spectatorView(p) {
    const t = this.turnPlayer;
    const pr = this.prediction;
    const mine = pr?.poll.answers.get(p.id)?.value ?? null;
    let predict = null;
    if (pr && pr.subject !== p && pr.poll.players.includes(p)) {
      const bets = this.betsOf(pr);
      predict = {
        id: pr.poll.id,
        q: pr.question,
        options: pr.options.map((o) => ({ ...o, pot: bets.filter((b) => b.pick === o.value).reduce((s, b) => s + b.stake, 0) })),
        pick: mine?.pick ?? null,
        stake: mine?.stake ?? null,
        stakes: BET_STAKES,
        coins: p.coins,
        pot: this.betPot(pr),
        rollover: pr.rollover,
        seconds: BET_SECONDS / (this.engine.timeScale || 1),
        left: Math.round(this.betLeft(pr) * 10) / 10,
        locked: pr.locked,
        truth: pr.truth,
        result: pr.truth == null ? null : mine == null ? 'none' : mine.pick === pr.truth ? 'right' : 'wrong',
        won: pr.payouts?.get(p.id) || 0,
        rolledOver: pr.rolledOver || 0,
        prize: PREDICT_PRIZE,
      };
    }
    return { screen: 'wait', title: `${whose(t.name)} tur`, text: 'Titta på storskärmen!', color: t.color, react: true, predict };
  },

  sendSpectator(p) {
    if (this.turnPlayer && p !== this.turnPlayer && this.phase === 'turn') this.sendView(p, this.spectatorView(p));
  },

  sendSpectators() {
    for (const p of this.players) this.sendSpectator(p);
  },

  // --- B1 Anna's quiz ----------------------------------------------------------------------

  /** Everyone answers; the fastest right answer wins QUIZ_PRIZE coins. */
  async quiz(lander) {
    const { hud, engine } = this;
    const q = nextQuestion();
    const players = this.players.filter((p) => p.connected);
    hud.banner('Annas frågesport!', `${lander.name} hamnade på en frågeruta · alla svarar`);
    sfx.reveal();
    this.say('quiz', { name: lander.name }, { pose: 'present' });
    await engine.wait(1.8);
    hud.hideBanner();
    hud.hush();
    const poll = new Poll(this, {
      players,
      seconds: QUIZ_SECONDS,
      valid: (v) => Number.isInteger(v) && v >= 0 && v < q.options.length,
      bot: (p) => botQuiz(p, q, QUIZ_SECONDS),
      onAnswer: () => hud.quizAnswered(poll.answers),
    });
    hud.quiz({ q, players, seconds: QUIZ_SECONDS / engine.timeScale });
    this.sendAll(() => ({ screen: 'quiz', id: poll.id, text: q.text, options: q.options, seconds: QUIZ_SECONDS / engine.timeScale, cat: q.cat }));
    const answers = await poll.done;
    const right = [...answers]
      .filter(([, a]) => a.value === q.answer)
      .sort((a, b) => a[1].t - b[1].t)
      .map(([id, a]) => ({ p: this.players.find((x) => x.id === id), t: a.t }))
      .filter((r) => r.p);
    const winner = right[0]?.p || null;
    sfx[winner ? 'ding' : 'buzz']();
    hud.quizReveal(q, answers, winner, winner ? line('quizWin', { name: winner.name }) : line('quizNobody', { answer: q.options[q.answer] }));
    if (winner) {
      this.addCoins(winner, QUIZ_PRIZE, false);
      if (winner.stats) winner.stats.quizWins++;
    }
    for (const p of players) {
      const a = answers.get(p.id);
      const ok = a?.value === q.answer;
      this.sendView(p, {
        screen: 'wait',
        title: !a ? 'För långsam!' : ok ? (p === winner ? 'Snabbast!' : 'Rätt!') : 'Inte riktigt',
        text: `Rätt svar var ${q.options[q.answer]}.${winner ? ` ${p === winner ? 'Du' : winner.name} vinner ${QUIZ_PRIZE} mynt.` : ''}`,
        color: ok ? palette.flag.green : palette.brand[400],
      });
    }
    await this.waitOrSkip(3.6);
    hud.hidePanel();
  },

  // --- D1 Minigame vote --------------------------------------------------------------------

  /** Two minigames, Anna teases each, everyone votes; last place breaks a tie. */
  async voteMinigame(a, b) {
    const { hud, engine } = this;
    const options = [a, b];
    const players = this.players.filter((p) => p.connected);
    const counts = () => options.map((_, i) => players.filter((p) => poll.answers.get(p.id)?.value === i));
    const poll = new Poll(this, {
      players,
      seconds: VOTE_SECONDS,
      valid: (v) => v === 0 || v === 1,
      bot: () => ({ value: Math.random() < 0.5 ? 0 : 1, delay: 1 + Math.random() * 3.5 }),
      onAnswer: () => hud.updateVote(counts()),
    });
    const teases = options.map((d) => teaseFor(d.id));
    hud.vote({ options: options.map((d, i) => ({ name: d.name, tease: teases[i] })), seconds: VOTE_SECONDS / engine.timeScale });
    this.sendAll(() => ({ screen: 'vote', id: poll.id, seconds: VOTE_SECONDS / engine.timeScale, options: options.map((d, i) => ({ value: i, name: d.name, tease: teases[i] })) }));
    await poll.done;
    const [n0, n1] = counts().map((x) => x.length);
    let pick = n0 === n1 ? -1 : n0 > n1 ? 0 : 1;
    let tieBreak = null;
    if (pick < 0) {
      // A tie: the driver in last place decides (or a coin toss if they didn't vote).
      tieBreak = this.standings().at(-1);
      const v = poll.answers.get(tieBreak.id)?.value;
      pick = v === 0 || v === 1 ? v : Math.random() < 0.5 ? 0 : 1;
      if (v !== 0 && v !== 1) tieBreak = null;
    }
    hud.voteResult(pick, line(tieBreak ? 'voteTie' : 'voteWin', { name: options[pick].name, who: tieBreak?.name }));
    sfx.reveal();
    await engine.wait(2);
    return { def: options[pick], other: options[1 - pick] };
  },
};

