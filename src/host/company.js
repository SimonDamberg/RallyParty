// Is anybody there? A party has breaks: dinner, a toast, the fireworks at midnight. The race plays on for a
// phone that is away, so with all of them in pockets it would drive itself to the podium. It pauses
// instead, and waits. Mixed into HostGame (see game.js), so `this` is the game.
import { listed } from '../shared/svenska.js';

/** Every phone has been gone for this long (seconds). A reload only takes one two or three. */
const ALL_AWAY = 5;
/** The phones are on, but nobody has touched one for this long (seconds). */
const UNTOUCHED = 150;
/** Whoever left within this long (seconds) is waited for. Not those who went home hours ago. */
const JUST_LEFT = 300;
/** Once everyone is back, the race carries on by itself after this long (seconds), as in resume.js. */
const AUTO_GO = 4;
/** When nobody needs a phone: before the race, while they choose a minigame on the big screen, and at the podium. */
const AT_EASE = ['lobby', 'resume', 'intro', 'choose', 'finale', 'gameover'];

export const company = {
  /** Once a second, on the big screen of a real race. */
  lookAround() {
    if (this.paused) return void (this.waits && this.seeWhoIsBack());
    const now = this.engine.liveMs() / 1000;
    if (AT_EASE.includes(this.phase)) this.touchedAt = now;
    // (someone who is waiting for the next round is company as well)
    if (AT_EASE.includes(this.phase) || this.drivers().some((p) => p.connected && !p.bot)) this.aloneAt = null;
    else this.aloneAt ??= now;
    if (this.aloneAt != null && now - this.aloneAt > ALL_AWAY) {
      const who = this.players.filter((p) => !p.bot && now - (p.disconnectedAt || 0) / 1000 < JUST_LEFT);
      this.waitFor({ title: 'Var är alla?', text: `Ingen mobil är uppkopplad, så loppet väntar på ${names(who)}.`, who });
    } else if (now - this.touchedAt > UNTOUCHED) {
      this.waitFor({ title: 'Är det någon där?', text: 'Ingen har rört sin mobil på ett tag, så loppet väntar.', who: [] });
    }
  },

  waitFor(why) {
    this.togglePause(true, why);
    this.waits = { who: why.who, left: AUTO_GO };
    // (if the big screen carries on without them, that is that)
    this.aloneAt = Infinity;
    this.touchedAt = this.engine.liveMs() / 1000;
  },

  /** The race is waiting for its drivers: who is still missing? Once everyone is back, it carries on. */
  seeWhoIsBack() {
    const { who } = this.waits;
    if (!who.length) return;
    const missing = who.filter((p) => !p.connected && this.players.includes(p));
    if (missing.length) {
      this.waits.left = AUTO_GO;
      if (missing.length < who.length) this.hud.pauseText(`Väntar fortfarande på ${names(missing)}.`);
    } else if (document.hidden) this.waits.left = AUTO_GO; // (somebody is choosing the music in front of it)
    else if (this.waits.left <= 0) this.togglePause(false);
    else this.hud.pauseText(`Alla är tillbaka. Fortsätter om ${this.waits.left--}…`);
  },
};

const names = (list) => listed(list.map((p) => p.name));
