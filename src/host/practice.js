// Practice laps: before a minigame most of the drivers have never played, everyone gets a
// short go at it where nothing counts. The practice runs on a throwaway copy of the
// minigame with its own sandboxed clock, so whatever it started stops when the practice
// ends; the real one is built fresh afterwards. Mixed into HostGame (see game.js).
import { MINIGAMES } from './minigames/index.js';
import { runStage } from './world/model/stage.js';
import { sfx } from './sfx.js';

/** Seconds of practice, in game time (a minigame can ask for another length with `practice`). */
const PRACTICE_SECONDS = 16;

/**
 * An engine for a throwaway minigame: its updaters, waits and tweens run on the real clock
 * (so a pause and ?speed work as usual), and all of them stop for good with kill().
 */
export function sandboxEngine(engine) {
  const offs = new Set();
  let dead = false;
  const sb = Object.create(engine);
  sb.onUpdate = (fn) => {
    if (dead) return () => {};
    const off = engine.onUpdate(fn);
    offs.add(off);
    return () => {
      offs.delete(off);
      off();
    };
  };
  // wait() and tween() come from the Engine prototype and register through sb.onUpdate.
  sb.kill = () => {
    dead = true;
    for (const off of offs) off();
    offs.clear();
  };
  return sb;
}

/** The minigames a phone remembers having played (it sends them when it joins). */
export function sanitizePlayed(list) {
  return Array.isArray(list) ? [...new Set(list.filter((id) => MINIGAMES.some((m) => m.id === id)))].slice(0, 64) : [];
}

export const practiceRules = {
  /** Most of the drivers on phones have never played this one: they get a practice lap first. */
  needsPractice(def) {
    const humans = this.players.filter((p) => !p.bot && p.connected);
    const fresh = humans.filter((p) => !(p.played || []).includes(def.id));
    return humans.length > 0 && fresh.length * 2 >= humans.length;
  },

  /** Everyone has now played `def`: phones remember it for their next races. */
  notePlayed(def) {
    for (const p of this.players) {
      if (p.bot) continue;
      p.played = sanitizePlayed([...(p.played || []), def.id]);
      if (p.connected) p.ch.send({ t: 'played', id: def.id });
    }
  },

  /** A throwaway copy of `def` for a practice lap, on its own clock. end() stops and frees all of it. */
  practiceCopy(def, ctx) {
    const sb = sandboxEngine(this.engine);
    let live = true;
    const mg = def.create({
      ...ctx,
      engine: sb,
      practice: true,
      setView: (p, view) => live && this.sendView(p, view && { ...view, practice: true }),
      float: (...args) => live && ctx.float(...args),
      feel: (...args) => live && ctx.feel(...args),
    });
    const offStage = runStage(mg.scene, sb);
    return {
      mg,
      sb,
      end() {
        if (!live) return;
        live = false;
        sb.kill();
        try {
          mg.dispose?.();
        } catch {}
        offStage();
      },
    };
  },

  /**
   * The practice lap: the minigame's own start, then up to PRACTICE_SECONDS of play where
   * nothing counts. It ends early if the minigame does, or on Space. Cleans up after itself.
   */
  async practiceRun(def, practice) {
    const { engine, hud } = this;
    const { mg, sb } = practice;
    const seconds = def.practice ?? PRACTICE_SECONDS;
    const skip = !this.demo;
    this.phase = 'practice';
    hud.banner('Practice lap!', 'Nothing counts: try the controls');
    this.say('practice', { name: def.name }, { pose: 'present' });
    this.sendAll((p) => {
      const v = mg.view(p);
      return v && { ...v, practice: true };
    });
    const offBots = this.runBots(def, mg);
    this.sayHello(mg.scene);
    let offClock = () => {};
    try {
      await sb.wait(1.5);
      hud.hideBanner();
      hud.practiceTag(true, { left: seconds, skip });
      if (!def.ownStart) {
        for (const [i, n] of ['3', '2', '1'].entries()) {
          hud.countdown(n);
          sfx.countdown();
          mg.onCountdown?.(i + 1);
          await sb.wait(0.7);
        }
        hud.countdown('GO!');
        sfx.go();
        mg.onCountdown?.(4);
        sb.wait(0.7).then(() => hud.countdown(''));
      }
      this.minigame = mg;
      let left = seconds;
      offClock = engine.onUpdate((dt) => {
        left -= dt;
        hud.practiceTag(true, { left, skip });
      });
      const played = mg.play().catch((e) => console.warn(`${def.id} practice stopped`, e));
      await Promise.race([played, this.waitOrSkip(seconds)]);
      sfx.whistle();
    } finally {
      offClock();
      offBots();
      this.minigame = null;
      this.skipWait = null;
      practice.end();
      hud.practiceTag(false);
      hud.hideBanner();
      hud.countdown('');
      hud.mg('');
    }
  },
};
