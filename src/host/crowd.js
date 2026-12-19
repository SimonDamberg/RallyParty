// Things everyone does, not just the driver whose turn it is: phone reactions (C1),
// pit-wall predictions (C2), Anna's quiz (B1) and the minigame vote (D1).
// Mixed into HostGame (see game.js), so `this` is the game.
import { REACTIONS, REACT_COOLDOWN, PREDICT_PRIZE, QUIZ_SECONDS, QUIZ_PRIZE, VOTE_SECONDS } from '../shared/constants.js';
import { palette } from '../shared/palette.js';
import { Poll } from './poll.js';
import { nextQuestion } from './quiz.js';
import { teaseFor } from './annaLines.js';
import { botPredict, botQuiz, botReaction } from './bots.js';
import { sfx } from './sfx.js';

export const crowd = {
  // --- C1 Phone reactions ------------------------------------------------------------------

  /** A phone sent a reaction: it pops up over the car whose turn it is. */
  react(p, id) {
    const r = REACTIONS.find((x) => x.id === id);
    const now = performance.now();
    if (!r || now - (p.reactAt || 0) < REACT_COOLDOWN * 1000 - 400) return;
    p.reactAt = now;
    if (p.stats) p.stats.reactions++;
    const onBoard = this.engine.scene === this.board.scene;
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

  // --- C2 Pit-wall predictions -------------------------------------------------------------

  /**
   * Everyone except `subject` guesses what happens next. Guesses lock when `lock()` is
   * called (nobody waits for them); `resolve(truth)` pays the right ones.
   */
  openPrediction(subject, question, options) {
    this.closePrediction();
    const others = this.players.filter((o) => o !== subject && o.connected);
    if (!others.length) return null;
    const pr = { subject, question, options, locked: false, truth: null };
    pr.poll = new Poll(this, {
      players: others,
      valid: (v) => options.some((o) => o.value === v),
      bot: () => botPredict(options),
      onAnswer: (p) => this.sendSpectator(p),
    });
    this.prediction = pr;
    this.sendSpectators();
    return pr;
  },

  /** Whether a person (not a bot) is guessing: then a bot driver waits a moment for them. */
  humanGuessing(pr) {
    return !!pr && pr.poll.players.some((o) => !o.bot && o.connected);
  },

  lockPrediction() {
    const pr = this.prediction;
    if (!pr || pr.locked) return;
    pr.locked = true;
    pr.poll.close();
    this.sendSpectators();
  },

  /** Pay the right guesses and let Anna name who called it. */
  resolvePrediction(truth) {
    const pr = this.prediction;
    if (!pr) return;
    this.lockPrediction();
    pr.truth = truth;
    const right = [...pr.poll.answers].filter(([, a]) => a.value === truth).map(([id]) => this.players.find((p) => p.id === id)).filter(Boolean);
    for (const p of right) {
      this.addCoins(p, PREDICT_PRIZE, false);
      if (p.stats) p.stats.predictions++;
    }
    const label = pr.options.find((o) => o.value === truth)?.label || '';
    if (pr.poll.answers.size) this.hud.pitWall(right, label);
    if (right.length && Math.random() < 0.35 && performance.now() - (this._saidAt || 0) > 2500)
      this.say('predictRight', { name: right.map((p) => p.name).join(' & ') }, { pose: 'point' });
    this.sendSpectators();
  },

  closePrediction() {
    if (!this.prediction) return;
    this.prediction.poll.close();
    this.prediction = null;
  },

  /** What a waiting phone shows during someone else's turn. */
  spectatorView(p) {
    const t = this.turnPlayer;
    const pr = this.prediction;
    const mine = pr?.poll.answers.get(p.id)?.value ?? null;
    return {
      screen: 'wait',
      title: `${t.name}'s turn`,
      text: 'Watch the big screen!',
      color: t.color,
      react: true,
      predict:
        pr && pr.subject !== p && pr.poll.players.includes(p)
          ? {
              id: pr.poll.id,
              q: pr.question,
              options: pr.options,
              pick: mine,
              locked: pr.locked,
              result: pr.truth == null ? null : mine == null ? 'none' : mine === pr.truth ? 'right' : 'wrong',
              prize: PREDICT_PRIZE,
            }
          : null,
    };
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
    hud.banner("Anna's quiz!", `${lander.name} found a quiz space · everyone answers`);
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
    hud.quizReveal(q, answers, winner);
    if (winner) {
      this.addCoins(winner, QUIZ_PRIZE, false);
      if (winner.stats) winner.stats.quizWins++;
      this.say('quizWin', { name: winner.name, prize: QUIZ_PRIZE }, { pose: 'cheer' });
    } else this.say('quizNobody', { answer: q.options[q.answer] }, { pose: 'shrug' });
    for (const p of players) {
      const a = answers.get(p.id);
      const ok = a?.value === q.answer;
      this.sendView(p, {
        screen: 'wait',
        title: !a ? 'Too slow!' : ok ? (p === winner ? 'Fastest!' : 'Right!') : 'Not quite',
        text: `The answer was ${q.options[q.answer]}.${winner ? ` ${p === winner ? 'You win' : `${winner.name} wins`} ${QUIZ_PRIZE} coins.` : ''}`,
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
    hud.voteResult(pick, tieBreak && `${tieBreak.name} breaks the tie`);
    sfx.reveal();
    this.say(tieBreak ? 'voteTie' : 'voteWin', { name: options[pick].name, who: tieBreak?.name }, { pose: 'cheer' });
    await engine.wait(2);
    return { def: options[pick], other: options[1 - pick] };
  },
};

