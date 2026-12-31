// The safety net: whatever goes wrong in one turn or one minigame, the evening goes on. A minigame that
// breaks, gets stuck, or that nobody wants to play any more is taken off the stage without prizes; a turn
// that breaks is simply over; and if the picture itself is lost (a laptop that slept, a graphics driver
// that gave up), the page reloads and the race picks up where it was. Mixed into HostGame (see game.js).
import { disposeScene } from './engine.js';
import { runStage } from './world/model/stage.js';
import { sandboxEngine } from './practice.js';

/** No minigame takes this long (seconds of game time): one that does has got stuck. */
const LONGEST = 330;
/** This many failures within WINDOW ms, and whatever keeps failing won't come right by itself. */
const HOPELESS = 40;
const WINDOW = 3000;
/** The page reloads itself to get a lost picture back, but not over and over. */
const RELOAD_KEY = 'rallyparty-reloaded';
const RELOAD_EVERY_MS = 60000;

export const rescue = {
  /**
   * Put a minigame on its own clock (see sandboxEngine): `ctx` for the minigame's class, and end(), after
   * which nothing it started goes on, and nothing it still wants to say reaches a phone or the screen.
   */
  sandbox(ctx, { practice = false } = {}) {
    const sb = sandboxEngine(this.engine);
    let live = true;
    const only = (fn) => (...args) => (live ? fn(...args) : undefined);
    const box = {
      sb,
      mg: null,
      ctx: {
        ...ctx,
        engine: sb,
        ...(practice ? { practice: true } : {}),
        setView: only((p, view) => this.sendView(p, view && practice ? { ...view, practice: true } : view)),
        float: only(ctx.float),
        feel: only(ctx.feel),
      },
      /** Build the minigame and set its stage going. `more(mg)` can add to the set first. */
      build: (def, more) => {
        const mg = (box.mg = def.create(box.ctx));
        more?.(mg);
        runStage(mg.scene, sb);
        return mg;
      },
      /** Stop everything it started; `dispose`: and free what the graphics card holds of it. */
      end: (dispose = false) => {
        if (live) {
          live = false;
          sb.kill();
          try {
            box.mg?.dispose?.();
          } catch (e) {
            console.warn('A minigame did not tidy up', e);
          }
        }
        if (dispose && this._boxes.delete(box) && box.mg) disposeScene(box.mg.scene, { materials: false });
      },
    };
    (this._boxes ||= new Set()).add(box);
    return box;
  },

  /**
   * Play the minigame to its end, and return its results. Throws if it breaks, never ends, or is taken
   * off (abandon): playMinigame() catches that.
   */
  playOut(box) {
    if (this._off) throw new Error(this._off);
    return Promise.race([
      box.mg.play(),
      new Promise((_, reject) => (this._stopIt = (why) => reject(new Error(why)))),
      box.sb.wait(LONGEST).then(() => {
        throw new Error('it never ended');
      }),
    ]).finally(() => (this._stopIt = null));
  },

  /** Can the big screen skip what is on now? */
  get canSkipMinigame() {
    return ['mgIntro', 'practice', 'minigame'].includes(this.phase);
  },

  /** Take the minigame off: nobody gets a prize, and the race goes on. ('other': they would rather play another one, see arcade.js.) */
  abandon(why = 'skipped') {
    if (!this.canSkipMinigame || this._off) return;
    this._off = why;
    this._stopIt?.(why);
    this.skipWait?.(); // (the ready-up, or a practice lap)
  },

  /** Something failed in a frame (see Engine.trouble). If it keeps on, the minigame it happens in has to go. */
  noteTrouble() {
    const now = performance.now();
    if (!this._bad || now - this._bad.since > WINDOW) this._bad = { since: now, n: 0 };
    if (++this._bad.n >= HOPELESS) {
      this._bad = null;
      this.abandon('it broke down');
    }
  },

  /** The minigame is off (skipped, broken or stuck): clear the stage and carry on with the race. */
  async minigameOff(e) {
    const other = e?.message === 'other';
    const skipped = other || e?.message === 'skipped';
    if (skipped) console.info('Minigame skipped');
    else console.error('A minigame was taken off:', e);
    const { hud } = this;
    const party = !!this.mode.rush;
    const none = party ? 'inga poäng' : 'inga priser';
    this.minigame = null;
    this.skipWait = this._checkReady = this._off = null;
    this.phase = 'mgResults';
    for (const box of this._boxes || []) box.end();
    this.sendAll(() => ({
      screen: 'wait',
      title: other ? 'Ett annat!' : skipped ? 'Överhoppat!' : 'Motorstopp!',
      text: other ? 'Titta på storskärmen.' : party ? 'Inga poäng den här gången. Snart väljer ni ett nytt!' : 'Inga priser den här gången. Loppet går vidare!',
    }));
    const clear = () => {
      for (const tidy of [
        () => hud.countdown(''),
        () => hud.practiceTag(false),
        () => hud.hidePanel(),
        () => hud.hideBanner(),
        () => hud.hideWinner(),
        () => hud.mg(''),
        () => hud.hush(),
        () => this.backOnBoard(),
        () => [...(this._boxes || [])].forEach((box) => box.end(true)),
      ])
        attempt(tidy);
      this._boxes?.clear();
    };
    try {
      await this.behindCurtain(party ? {} : this.nextSign(), clear);
    } catch (err) {
      console.error(err);
      this.curtain.drop();
      clear();
    }
    if (!other) hud.toast(skipped ? `Minispelet hoppades över: ${none}` : `Minispelet fick motorstopp, så det blir ${none}. ${party ? 'Välj ett nytt!' : 'Loppet går vidare!'}`, 3500);
  },

  /** p's turn broke in the middle: wherever their car is, that is where it stays. */
  turnOff(p, e) {
    console.error(`${p.name}'s turn broke off`, e);
    const { board, dice, fx, hud } = this;
    for (const tidy of [
      () => p.pending?.cancel(),
      () => this._hum?.stop(),
      () => this._offDice?.(),
      () => fx.mark(null),
      () => fx.fork(null),
      () => dice.stop(),
      () => hud.hidePanel(),
      () => hud.hideBanner(),
      () => [...this.polls.values()].forEach((poll) => poll.close()),
      () => this.closePrediction(),
      () => board.trophyNode != null && board.placeTrophy(board.trophyNode), // (it may have been in the air)
      () => this.arrangeOnNode(p.node, true),
    ])
      attempt(tidy);
    this._hum = null;
    dice.mesh.visible = false;
    board.cheering = false;
    this.camFollow = null;
    this.prediction = null;
    this.turnPlayer = null;
  },

  /**
   * The picture is lost for good when the browser takes the graphics card away (three.js gets the canvas
   * back, but not what was baked into it): the page starts afresh, and picks the race up again.
   */
  guardPicture() {
    this.engine.renderer.domElement.addEventListener('webglcontextlost', () => {
      let last = 0;
      try {
        last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0;
      } catch {}
      const again = Date.now() - last < RELOAD_EVERY_MS;
      this.hud.showPanel(
        `<h2>Bilden försvann</h2><p>${again ? 'Ladda om sidan för att få tillbaka den: loppet är sparat.' : 'Den kommer strax tillbaka. Loppet är sparat…'}</p>
        <button class="btn gold big" onclick="location.reload()">Ladda om</button>`,
      );
      if (again) return;
      try {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      } catch {}
      setTimeout(() => location.reload(), 1500);
    });
  },
};

function attempt(fn) {
  try {
    fn();
  } catch (e) {
    console.warn('While tidying up', e);
  }
}
