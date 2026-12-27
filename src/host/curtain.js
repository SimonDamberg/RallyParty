// The curtain: between two scenes a little car pulls a felt curtain across the big screen, and off
// again. Building a set, compiling its shaders and drawing its first frames all happen behind it,
// so a change of scene is a bit of theatre instead of a jump and a hitch.
import { annaSvg } from '../shared/annaSvg.js';
import { carSvg } from '../shared/carSvg.js';
import { esc } from './hud.js';

/** Seconds for the cloth to come, and to go. */
const PULL = 0.68;
const AWAY = 0.72;
/** How far the cloth starts and ends beside the screen, in screen widths: its own width, its slant and the car. */
const OUT = 136;

const PACE_CAR = { type: 'estate', primary: '#d9a441', accent: '#f7f0e1', number: 1, tyre: 'hard', helmet: '#8e8a86', livery: 'plain' };

export class Curtain {
  constructor(root) {
    const el = (this.el = document.createElement('div'));
    el.className = 'curtain';
    el.hidden = true;
    el.innerHTML = `
      <div class="curtain-pull">
        <div class="curtain-cloth"><i class="curtain-hem"></i><i class="curtain-hem front"></i></div>
        <div class="curtain-rope"></div>
        <div class="curtain-car"></div>
      </div>
      <div class="curtain-patch"></div>`;
    this.pull = el.querySelector('.curtain-pull');
    this.car = el.querySelector('.curtain-car');
    this.patch = el.querySelector('.curtain-patch');
    root.append(el);
    this.shut = false;
  }

  /**
   * Pull it shut. title, sub: what is sewn on it (nothing: only the game's name). by: the driver whose
   * car pulls it (null: Anna in the pace car). speed: how much faster than life the game runs.
   */
  async close({ title = '', sub = '', by = null, speed = 1 } = {}) {
    this.speed = speed;
    this.car.innerHTML = by
      ? carSvg(by.car, { width: 220 })
      : `<span class="curtain-anna">${annaSvg({ head: true, width: 90 })}</span>${carSvg(PACE_CAR, { width: 220, number: false })}`;
    this.patch.innerHTML = `
      <span class="wordmark"><i></i>RALLY<b>PARTY</b></span>
      ${title ? `<strong class="${title.length > 14 ? 'long' : ''}">${esc(title)}</strong>` : ''}
      ${sub ? `<small>${esc(sub)}</small>` : ''}`;
    this.patch.classList.toggle('plain', !title);
    this.el.hidden = false;
    await this._move(this._ride(-OUT, 0, PULL, 'cubic-bezier(0.45, 0.05, 0.4, 1)'));
    this.shut = true;
  }

  /** Pull it away again. Resolves once it is gone. */
  async open() {
    if (this.el.hidden) return;
    this.shut = false;
    await this._move(this._ride(0, OUT, AWAY, 'cubic-bezier(0.5, 0, 0.6, 1)'));
    if (!this.shut) this.el.hidden = true;
  }

  /** Out of sight at once (something went wrong behind it). */
  drop() {
    this.shut = false;
    this.el.hidden = true;
  }

  /** The cloth and its patch travel together; the patch is drawn upright and unslanted. */
  _ride(from, to, secs, easing) {
    const o = { duration: (secs * 1000) / this.speed, easing, fill: 'both' };
    const frames = [{ transform: `translate3d(${from}vw, 0, 0)` }, { transform: `translate3d(${to}vw, 0, 0)` }];
    return [this.pull, this.patch].map((el) => el.animate(frames, o));
  }

  async _move(anims) {
    const ms = anims[0].effect.getTiming().duration;
    // a page in the background doesn't animate: never wait much longer than it should have taken
    await Promise.race([Promise.all(anims.map((a) => a.finished)).catch(() => {}), new Promise((r) => setTimeout(r, ms + 500))]);
  }
}
