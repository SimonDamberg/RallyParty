import QRCode from 'qrcode';
import { TROPHY_COST, QUIZ_PRIZE } from '../shared/constants.js';
import { carSvg, icons } from '../shared/carSvg.js';
import { inkOn, palette } from '../shared/palette.js';
import { annaSvg } from '../shared/annaSvg.js';
import { raceReportFile, saveRaceReport } from '../shared/raceReport.js';
import { listed } from '../shared/svenska.js';
import { mapMenu, markMap, wireMapMenu } from './mapMenu.js';
import { grown } from './scale.js';
import { medals } from '../shared/stamps.js';

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Small side-view car used as a player's avatar. */
export function avatar(p, width = 64) {
  return `<span class="avatar-car">${carSvg(p.car, { width: grown(width) })}</span>`;
}

const wordmark = `<span class="wordmark"><i></i>RALLY<b>PARTY</b></span>`;
const SPEAKER = `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path class="wave" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/><path class="cross" d="M16 9l6 6M22 9l-6 6"/></svg>`;
const NOTE_ICON = `<svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path class="cross" d="M3 3l18 18"/></svg>`;
const PAUSE_ICON = `<svg viewBox="0 0 24 24"><path class="bars" d="M8 5v14M16 5v14"/><path class="play" d="M7 4.5v15l12-7.5z"/></svg>`;
const FULLSCREEN_ICON = `<svg viewBox="0 0 24 24"><path class="enter" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><path class="leave" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>`;

/** Anna in a card, with something to say (see _talkFor). */
const annaSays = (quote, pose = 'cheer') =>
  quote
    ? `<div class="anna-says compact">
          <div class="anna-says-fig">${annaSvg({ pose, width: grown(92), talking: true })}</div>
          <p class="anna-says-text">${esc(quote)}</p>
        </div>`
    : '';

/** The scores on a minigame's strip, by name. */
function scoresOn(strip) {
  const scores = new Map();
  for (const el of strip.querySelectorAll('.mg-score')) {
    const name = el.querySelector('span')?.textContent;
    const b = el.querySelector('b');
    if (name && b) scores.set(name, { el, text: b.textContent });
  }
  return scores;
}

const SAVE = 'Spara';
const HOP = 420; // ms: a number in the standings hops when it changes
const BUMP = 360; // ms: a score on a minigame's strip that changes jumps…
const CALM = 700; // …unless it has been changing all along, as a speed or a distance does

/** All the 2D overlay UI drawn on top of the host's 3D view. */
export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="hud-top">
        ${wordmark}
        <div class="round" hidden></div>
        <div class="room-chip" hidden></div>
      </div>
      <div class="mg-hud"></div>
      <div class="tower" hidden></div>
      <div class="banner" hidden><div class="banner-title"></div><div class="banner-sub"></div></div>
      <div class="panel" hidden></div>
      <div class="anna-host" hidden><div class="anna-bubble"><b class="anna-tag">ANNA</b><p></p></div><div class="anna-fig"></div></div>
      <div class="countdown" hidden></div>
      <div class="floaters"></div>
      <div class="toast" hidden></div>
    `;
    this.el = {
      round: root.querySelector('.round'),
      chip: root.querySelector('.room-chip'),
      mg: root.querySelector('.mg-hud'),
      tower: root.querySelector('.tower'),
      banner: root.querySelector('.banner'),
      bannerTitle: root.querySelector('.banner-title'),
      bannerSub: root.querySelector('.banner-sub'),
      panel: root.querySelector('.panel'),
      countdown: root.querySelector('.countdown'),
      floaters: root.querySelector('.floaters'),
      toast: root.querySelector('.toast'),
      anna: root.querySelector('.anna-host'),
      annaText: root.querySelector('.anna-host p'),
      annaFig: root.querySelector('.anna-fig'),
    };
    // (the demo's big screen changes its size with what the controller needs)
    addEventListener('resize', () => this._makeWay());
  }

  // --- sound ----------------------------------------------------------------------

  /** Sound, music and full-screen switches in the top bar (the big screen; the demo page has its own). */
  audioTools({ onSound, onMusic, onFullscreen = null, onPause = null }) {
    const box = document.createElement('div');
    box.className = 'host-tools';
    box.innerHTML = `
      <button class="host-unlock" hidden title="Webbläsaren håller sidan tyst tills någon klickar på den">${SPEAKER}<span>Klicka för ljud</span></button>
      <button class="host-tool pause" hidden title="Pausa loppet (P)" aria-label="Pausa">${PAUSE_ICON}</button>
      <button class="host-tool music" title="Musik på/av (N)" aria-label="Musik">${NOTE_ICON}</button>
      <button class="host-tool sound" title="Ljud på/av (M)" aria-label="Ljud">${SPEAKER}</button>
      ${onFullscreen ? `<button class="host-tool fullscreen" title="Helskärm (F)" aria-label="Helskärm">${FULLSCREEN_ICON}</button>` : ''}`;
    box.querySelector('.music').onclick = onMusic;
    box.querySelector('.sound').onclick = onSound;
    box.querySelector('.pause').onclick = onPause;
    const fs = box.querySelector('.fullscreen');
    if (fs) {
      fs.onclick = onFullscreen;
      document.addEventListener('fullscreenchange', () => fs.classList.toggle('on', !!document.fullscreenElement));
    }
    this.root.querySelector('.hud-top').append(box);
    this.el.tools = box;
  }

  /** Show whether sound and music are on, and a hint while the browser holds the sound back. */
  setAudio({ sound, music, locked }) {
    const box = this.el.tools;
    if (!box) return;
    box.querySelector('.sound').classList.toggle('off', !sound);
    box.querySelector('.music').classList.toggle('off', !music);
    box.querySelector('.host-unlock').hidden = !(locked && sound);
  }

  /** "Practice" in the corner while a practice lap runs, with the seconds left (practice.js). */
  practiceTag(on, { left = 0, skip = false } = {}) {
    let el = this.el.practice;
    if (!on) {
      el?.remove();
      this.el.practice = null;
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'practice-tag';
      this.root.append(el);
      this.el.practice = el;
    }
    const html = `<b>ÖVNING</b><span>Inget räknas · ${Math.max(0, Math.ceil(left))} s</span>${skip ? '<small><kbd>Mellanslag</kbd> hoppar över</small>' : ''}`;
    if (html !== el._html) el.innerHTML = el._html = html;
  }

  /** The pause button shows while a race is on (it turns into a play button while paused). */
  setPausable(can, paused) {
    const btn = this.el.tools?.querySelector('.pause');
    if (!btn) return;
    btn.hidden = !can;
    btn.classList.toggle('on', !!paused);
    btn.title = paused ? 'Fortsätt (P)' : 'Pausa loppet (P)';
    btn.setAttribute('aria-label', paused ? 'Fortsätt' : 'Pausa');
  }

  /** The race is on hold: a card over the frozen picture, with a button to carry on (and one to skip a minigame). */
  pauseCard(on, { onResume, onSkip = null, hint = 'eller tryck på P', title = 'Spelet är pausat', text = 'Alla bilar, klockor och minispel står stilla, och mobilerna väntar.' } = {}) {
    this.el.pause?.remove();
    this.el.pause = null;
    if (!on) return;
    const el = document.createElement('div');
    el.className = 'pause-veil';
    el.innerHTML = `
      <div class="pause-card">
        <div class="pause-fig">${annaSvg({ pose: 'wave', width: grown(110) })}</div>
        <div class="pause-text">
          <div class="kicker">Röd flagg från Boten Anna</div>
          <h2>${esc(title)}</h2>
          <p class="pause-why">${esc(text)}</p>
          <button class="btn gold big pause-go">Fortsätt</button>
          ${hint ? `<small>${esc(hint)}</small>` : ''}
          ${onSkip ? '<button class="btn ghost pause-skip">Hoppa över minispelet</button>' : ''}
        </div>
      </div>`;
    el.querySelector('.pause-go').onclick = onResume;
    if (onSkip) el.querySelector('.pause-skip').onclick = onSkip;
    this.root.append(el);
    this.el.pause = el;
  }

  pauseText(text) {
    const p = this.el.pause?.querySelector('.pause-why');
    if (p) p.textContent = text;
  }

  // --- Boten Anna, the race director ------------------------------------------

  /**
   * Anna says something in a speech bubble, typed out while her mouth moves.
   * By default she stands in the bottom-right corner. With `at` (a function
   * returning a screen point {x, y} in px, or null when off screen) only the
   * bubble shows, pinned above that point: use it to make the 3D Anna talk.
   * Returns how long the line stays up, in seconds.
   */
  say(text, { pose = 'idle', ms, at = null } = {}) {
    const el = this.el.anna;
    const dur = ms ?? Math.max(3200, 1600 + text.length * 55);
    clearTimeout(this._annaHide);
    clearInterval(this._annaType);
    cancelAnimationFrame(this._annaRaf);
    el.hidden = false;
    el.classList.remove('out', 'pop');
    el.classList.toggle('anchored', !!at);
    if (!at && this._annaPose !== pose) {
      this.el.annaFig.innerHTML = annaSvg({ pose, width: grown(150) });
      this._annaPose = pose;
    }
    void el.offsetWidth;
    el.classList.add('pop');

    // Typewriter: the untyped rest is laid out but invisible, so the bubble keeps its size.
    const svg = this.el.annaFig.querySelector('svg');
    const p = this.el.annaText;
    const typed = document.createElement('span');
    const rest = document.createElement('span');
    rest.className = 'rest';
    rest.textContent = text;
    p.replaceChildren(typed, rest);
    svg?.classList.add('talking');
    const t0 = performance.now();
    const typeMs = Math.min(dur * 0.6, text.length * 28);
    this._annaType = setInterval(() => {
      const i = Math.min(text.length, Math.ceil((text.length * (performance.now() - t0)) / typeMs));
      typed.textContent = text.slice(0, i);
      rest.textContent = text.slice(i);
      if (i >= text.length) {
        clearInterval(this._annaType);
        svg?.classList.remove('talking');
      }
    }, 30);

    if (at) {
      const follow = () => {
        const pt = at();
        el.style.visibility = pt ? '' : 'hidden';
        if (pt) {
          // keep the whole bubble on screen; the tail still points at her
          const half = el.offsetWidth / 2 + 12;
          el.style.left = Math.min(Math.max(pt.x, half), innerWidth - half) + 'px';
          el.style.top = Math.max(pt.y, el.offsetHeight + grown(30)) + 'px';
        }
        this._annaRaf = requestAnimationFrame(follow);
      };
      follow();
    } else {
      el.style.left = el.style.top = el.style.visibility = '';
    }
    this._annaHide = setTimeout(() => this.hush(), dur);
    return dur / 1000;
  }

  /** Anna stops talking: her bubble (and corner figure) slides away. */
  hush() {
    const el = this.el.anna;
    clearTimeout(this._annaHide);
    clearInterval(this._annaType);
    if (el.hidden) return;
    el.classList.add('out');
    this._annaHide = setTimeout(() => {
      cancelAnimationFrame(this._annaRaf);
      el.hidden = true;
      el.classList.remove('out');
    }, 260);
  }

  /** The round counter; `twist` adds the final-lap ×2 chip (A6). With no `total` it just counts on. */
  setRound(round, total, twist = false, word = 'RUNDA') {
    this.el.round.hidden = !round;
    this.el.round.classList.toggle('twist', !!twist);
    this.el.round.innerHTML = round
      ? `<span>${word}</span><b>${round}</b>${total ? `<small>/${total}</small>` : ''}${twist ? '<em title="Slutspurt: bonusrutorna och det sista minispelet ger dubbelt">×2</em>' : ''}`
      : '';
  }

  setRoomCode(code, joinUrl) {
    this.el.chip.hidden = !code;
    this.el.chip.innerHTML = `<span>${esc(joinUrl.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</span><b>${esc(code)}</b>`;
  }

  /** The demo has no room code: the chip says who you race instead. */
  setDemoChip(text, sub) {
    this.el.chip.hidden = false;
    this.el.chip.classList.add('demo-chip');
    this.el.chip.innerHTML = `<span>Provkörning · ${esc(sub)}</span><b>${esc(text)}</b>`;
  }

  /** Timing-tower standings on the left edge, sorted by trophies then coins. */
  renderPlayers(players, activeId = null, { hidden = false } = {}) {
    const { tower } = this.el;
    const now = performance.now();
    const old = (this._rows ||= new Map()); // id → { y: where its row is now, trophies, coins, t: when they changed last }
    if (tower.hidden) old.clear();
    else for (const r of tower.querySelectorAll('.trow')) if (old.has(r.dataset.id)) old.get(r.dataset.id).y = r.getBoundingClientRect().top;
    tower.hidden = hidden || !players.length;
    const sorted = [...players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
    tower.innerHTML = `
      <div class="tower-head">${icons.flag}<span>STÄLLNING</span></div>
      ${sorted
        .map(
          (p, i) => `
        <div class="trow ${p.id === activeId ? 'active' : ''} ${p.connected ? '' : 'offline'}" data-id="${p.id}" style="--c:${p.color}">
          <span class="tpos">${i + 1}</span>
          <span class="tbar"></span>
          <span class="tname">${esc(p.name)}${p.connected ? '' : ' <small>borta</small>'}</span>
          ${p.item ? `<span class="titem" title="Har ett teamradiokort">${icons[p.item] || ''}</span>` : ''}
          <span class="tstat trophy">${icons.trophy}${p.trophies}</span>
          <span class="tstat coin">${icons.coin}${p.coins}</span>
        </div>`,
        )
        .join('')}`;
    this._makeWay();
    if (tower.hidden) return;
    // Who gains a place slides up past the others, and a number that changes hops.
    const rows = [...tower.querySelectorAll('.trow')];
    const ys = rows.map((r) => r.getBoundingClientRect().top);
    rows.forEach((r, i) => {
      const p = sorted[i];
      const was = old.get(p.id);
      const next = { y: ys[i], trophies: p.trophies, coins: p.coins, t: was?.t || {} };
      old.set(p.id, next);
      if (!was) return;
      const dy = was.y - ys[i];
      if (Math.abs(dy) > 1) {
        r.style.zIndex = dy > 0 ? 2 : 1;
        r.animate({ translate: [`0 ${dy}px`, '0 0'] }, { duration: 560, easing: 'cubic-bezier(.35,1.25,.5,1)' });
      }
      for (const k of ['trophies', 'coins']) {
        if (was[k] !== p[k]) next.t[k] = { at: now, up: p[k] > was[k] };
        const age = now - (next.t[k]?.at ?? -1e9);
        if (age > HOP) continue;
        const tone = next.t[k].up ? '#ffe39a' : '#ff9a8c';
        const hop = r.querySelector(k === 'coins' ? '.coin' : '.trophy').animate({ scale: [1, 1.32, 1], color: [tone, tone, 'var(--ivory)'] }, { duration: HOP, easing: 'ease-out' });
        hop.currentTime = age; // (the list is written anew with every coin: the hop goes on where it was)
      }
    });
  }

  banner(title, sub = '') {
    this.el.bannerTitle.textContent = title;
    this.el.bannerSub.textContent = sub;
    this.el.bannerSub.hidden = !sub;
    this.el.banner.hidden = false;
    clearTimeout(this._bannerT);
    this.el.banner.classList.toggle('long', title.length > 19);
    this.el.banner.classList.remove('pop', 'out');
    void this.el.banner.offsetWidth;
    this.el.banner.classList.add('pop');
    this._makeWay();
  }

  /** Change the banner's second line without popping it again. */
  bannerSub(sub = '') {
    this.el.bannerSub.textContent = sub;
    this.el.bannerSub.hidden = !sub;
    this._makeWay();
  }

  /** The winner's name in big letters, in their colour, with how they did it. */
  winner(title, sub = '', color = palette.gold[400]) {
    let el = this.el.winner;
    if (!el) {
      el = this.el.winner = document.createElement('div');
      this.el.panel.before(el);
    }
    el.className = `winner${title.length > 16 ? ' long' : ''}`;
    el.style.setProperty('--c', color);
    el.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`;
    this.root.classList.add('celebrating');
  }

  hideWinner() {
    this.el.winner?.remove();
    this.el.winner = null;
    this.root.classList.remove('celebrating');
  }

  hideBanner() {
    const b = this.el.banner;
    if (b.hidden || b.classList.contains('out')) return;
    b.classList.add('out');
    this._makeWay();
    this._bannerT = setTimeout(() => {
      b.hidden = true;
      b.classList.remove('out');
    }, 180);
  }

  toast(html, ms = 2500) {
    this.el.toast.innerHTML = html;
    this.el.toast.hidden = false;
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => (this.el.toast.hidden = true), ms);
  }

  showPanel(html, cls = '') {
    if (html.includes('anna-says')) this.hush(); // one Anna at a time
    this.root.querySelector('.pitwall.settled')?.classList.remove('show', 'settled'); // paid out, and in the way
    const { panel } = this.el;
    panel.className = 'panel ' + cls;
    this.root.classList.toggle('lobby-on', cls.includes('lobby-panel'));
    panel.innerHTML = html;
    panel.hidden = false;
    // every new card pops up, also when it takes the place of another
    panel.style.animation = 'none';
    void panel.offsetWidth;
    panel.style.animation = '';
    this._makeWay();
    return panel;
  }

  /** Would a speech bubble over this point lie on the card? */
  covers({ x, y }) {
    const { panel } = this.el;
    if (panel.hidden) return false;
    const b = panel.getBoundingClientRect();
    return x + grown(95) > b.left && x - grown(95) < b.right && y > b.top && y - grown(110) < b.bottom;
  }

  /**
   * Nothing is ever drawn half over the standings. A card that would cover part of them makes them wait
   * until it has gone. The banner hangs in the middle, beside the standings when it is too wide for that,
   * or under them where there is no room beside (the demo on a phone).
   */
  _makeWay() {
    const { panel, tower, banner } = this.el;
    const leaving = banner.classList.contains('out');
    if (!leaving) banner.style.left = banner.style.top = '';
    let under = false;
    if (!tower.hidden) {
      const a = tower.getBoundingClientRect();
      if (!panel.hidden) {
        const b = panel.getBoundingClientRect();
        // (it may still be popping up, around its middle)
        under = (b.left + b.right - panel.offsetWidth) / 2 < a.right + 6 && (b.top + b.bottom - panel.offsetHeight) / 2 - 26 < a.bottom;
      }
      if (!banner.hidden && !leaving) {
        const w = banner.offsetWidth;
        const beside = a.right + grown(24); // (the row of whoever's turn it is stands out a little)
        const below = a.bottom + grown(12);
        if ((innerWidth - w) / 2 < beside) {
          if (beside + w + grown(14) < innerWidth) banner.style.left = `${beside + w / 2}px`;
          else if (below + banner.offsetHeight < innerHeight * 0.6) banner.style.top = `${below}px`;
          else under = true;
        }
      }
    }
    tower.classList.toggle('under', under);
  }

  hidePanel() {
    this.root.classList.remove('lobby-on');
    const { panel } = this.el;
    if (panel.hidden) return;
    // What was on it leaves with a copy; the panel itself is free for the next card at once.
    const gone = panel.cloneNode(true);
    gone.inert = true;
    gone.classList.add('out');
    panel.after(gone);
    setTimeout(() => gone.remove(), 200);
    panel.hidden = true;
    panel.innerHTML = '';
    this._makeWay();
  }

  /** The strip at the top of a minigame: its clock and everyone's score. */
  mg(html) {
    // Minigames redraw their strip every frame; only touch the DOM when it changed.
    if (html === this._mgHtml) return;
    this._mgHtml = html;
    const { mg } = this.el;
    const before = scoresOn(mg);
    mg.innerHTML = html;
    // A score that changed gives a little jump (the strip is new every time: it carries on where it was),
    const t = performance.now();
    const news = (this._mgNews ||= new Map());
    for (const [name, { el, text }] of scoresOn(mg)) {
      if (!before.has(name)) news.delete(name);
      const n = news.get(name) || { changed: -1e6, bumped: -1e6 };
      if (before.has(name) && before.get(name).text !== text) {
        if (t - n.changed > CALM) n.bumped = t;
        n.changed = t;
        news.set(name, n);
      }
      if (t - n.bumped < BUMP) {
        el.classList.add('bump');
        el.style.animationDelay = `${Math.round(n.bumped - t)}ms`;
      }
    }
    // and the clock ticks down the last five seconds, whichever game it is.
    const clock = mg.querySelector('.mg-timer');
    const left = clock && /^\s*(?:SISTA CHANSEN\s*)?(\d+)\s*$/i.exec(clock.textContent);
    const s = left ? Number(left[1]) : null;
    if (s != null && s <= 5) {
      clock.classList.add('last-call');
      if (s !== this._mgLeft && s > 0 && this._mgLeft != null) {
        clock.classList.add('beat');
        this.onLastSeconds?.(s);
      }
    }
    this._mgLeft = s;
  }

  countdown(text) {
    const c = this.el.countdown;
    c.hidden = !text;
    c.textContent = text || '';
    c.classList.toggle('long', (text || '').length > 5);
    c.classList.remove('pop');
    void c.offsetWidth;
    c.classList.add('pop');
  }

  /** Floating "+3" style text at a screen position (in px). */
  floatText(html, x, y, color = palette.ivory) {
    const d = document.createElement('div');
    d.className = 'floater';
    d.innerHTML = html;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    d.style.color = color;
    this.el.floaters.appendChild(d);
    setTimeout(() => d.remove(), 1600);
    // Several at one spot within a moment (six wrong notes in Pace Notes): the newest is where it happened, and the
    // earlier ones move up a line each. (After 0.6 s a note is on its way and out of the next one's.)
    const now = performance.now();
    const [w, h] = [d.offsetWidth, d.offsetHeight];
    this.notes = (this.notes || []).filter((n) => now - n.at < 600);
    let line = y - h;
    for (const n of [...this.notes].reverse()) {
      if (Math.abs(n.x - x) > (n.w + w) / 2 || n.y <= line || n.y >= y + h) continue;
      n.y = Math.max(h, line);
      n.d.style.top = n.y + 'px';
      line = n.y - h;
    }
    this.notes.push({ d, x, y, w, at: now });
  }

  // --- Panels ---------------------------------------------------------------

  async lobby({ code, joinUrl, players, modes = [], mode, onStart, onMode, netMode, worlds = [], world, onWorld, onTakeOff }) {
    const panel = this.showPanel(
      `
      <div class="lobby">
        <div class="lobby-head">
          <h1 class="lobby-title">${wordmark}<small>GRAND PRIX</small></h1>
          ${worlds.length > 1 ? mapMenu(worlds) : ''}
        </div>
        <div class="join-box">
          <canvas class="qr"></canvas>
          <div class="join-text">
            <div class="kicker">Gå med på mobilen</div>
            <div class="url">${esc(joinUrl.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</div>
            <div class="code-label">Rumskod</div>
            <div class="code">${esc(code)}</div>
          </div>
        </div>
        ${netMode === 'local' ? '<p class="hint">Lokalt testläge: öppna länken i en annan flik i samma webbläsare.</p>' : ''}
        <div class="section-label">Förare <span class="count"></span></div>
        <div class="lobby-players"></div>
        <div class="lobby-actions">
          <label class="rounds-label mode-label">Lopp
            <select class="mode">${modeOptions(modes, mode)}</select>
          </label>
          <button class="btn gold big start" disabled>Starta loppet</button>
        </div>
        <p class="hint mode-note"></p>
        <p class="hint how-to-win"></p>
      </div>`,
      'lobby-panel',
    );
    // Drawn larger than it's shown: sharp on any screen, and from across the room.
    const qr = panel.querySelector('.qr');
    QRCode.toCanvas(qr, joinUrl, { width: 504, margin: 1, color: { dark: palette.carbon[900], light: palette.ivory } })
      .then(() => (qr.style.width = qr.style.height = `${grown(168)}px`))
      .catch(() => {});
    panel.querySelector('.start').onclick = onStart;
    panel.querySelector('.mode').onchange = (e) => onMode?.(e.target.value);
    this.worlds = worlds;
    wireMapMenu(panel, (id) => onWorld?.(id));
    panel.querySelector('.lobby-players').onclick = (e) => e.target.matches('.lp-off') && onTakeOff?.(e.target.dataset.id);
    this.updateLobby(players, { modes, mode }, world);
  }

  updateLobby(players, { modes = [], mode } = {}, world, loading) {
    const panel = this.el.panel;
    const list = panel.querySelector('.lobby-players');
    if (!list) return;
    list.innerHTML = players.length
      ? players
          .map(
            (p) =>
              `<div class="lp ${p.connected ? '' : 'offline'}" style="--c:${p.color}">
                 ${avatar(p, 70)}
                 <span class="lp-name">${esc(p.name)}</span>
                 <button class="lp-off" data-id="${esc(p.id)}" title="Plocka bort ${esc(p.name)}" aria-label="Plocka bort ${esc(p.name)}">×</button>
               </div>`,
          )
          .join('')
      : '<div class="empty">Väntar på förare…</div>';
    panel.querySelector('.count').textContent = players.length ? `${players.length}/6` : '';
    panel.querySelector('.start').disabled = players.filter((p) => p.connected).length < 1;
    // The estimates change with the number of drivers, and so does Anna's pick.
    const sel = panel.querySelector('.mode');
    if (sel && modes.length) {
      const html = modeOptions(modes, mode);
      if (html !== this._modeHtml) sel.innerHTML = this._modeHtml = html;
      sel.value = mode;
      panel.querySelector('.mode-note').textContent = modeNote(modes, mode, players.filter((p) => p.connected).length);
      const { rush } = modes.find((m) => m.id === mode) || {};
      panel.querySelector('.start').textContent = rush ? 'Starta festen' : 'Starta loppet';
      panel.querySelector('.how-to-win').innerHTML = rush
        ? 'Ni väljer minispelen här på storskärmen, ett i taget. Varje placering ger poäng.'
        : `Kör förbi pokalen ${icons.trophy} med ${TROPHY_COST} mynt för att köpa den. Flest pokaler efter sista rundan vinner.`;
    }
    markMap(panel, this.worlds, world, loading);
    if (loading) panel.querySelector('.start').disabled = true;
  }

  minigameIntro(def, players, hint = 'Tryck på <b>Redo</b> på mobilen · <kbd>Mellanslag</kbd> här startar direkt', { practice = false, onOther = null } = {}) {
    const panel = this.showPanel(
      `
      <div class="mg-intro">
        <div class="kicker">Minispel${practice ? ' · <b class="practice-first">övningsvarv först</b>' : ''}</div>
        <h1>${esc(def.name)}</h1>
        <div class="anna-says">
          <div class="anna-says-fig">${annaSvg({ pose: 'present', width: grown(130), talking: true })}</div>
          <p class="mg-how anna-says-text">${esc(def.howTo)}</p>
        </div>
        <div class="mg-controls">${esc(def.controlsText)}</div>
        <div class="ready-list"></div>
        <p class="hint">${hint}</p>
        ${onOther ? '<button class="mg-other">Välj ett annat</button>' : ''}
      </div>`,
      'mg-intro-panel',
    );
    if (onOther) panel.querySelector('.mg-other').onclick = onOther;
    this._talkFor(def.howTo);
    this.updateReady(players);
  }

  updateReady(players) {
    const el = this.el.panel.querySelector('.ready-list');
    if (!el) return;
    el.innerHTML = players
      .map(
        (p) =>
          `<div class="rd ${p.ready ? 'ok' : ''}" style="--c:${p.color}">${avatar(p, 54)}<span>${esc(p.name)}</span><b>${p.ready ? 'REDO' : '…'}</b></div>`,
      )
      .join('');
  }

  /** Stop the panel's Anna talking once her line would have been read out. */
  _talkFor(text) {
    clearTimeout(this._panelTalk);
    this._panelTalk = setTimeout(
      () => this.el.panel.querySelector('.anna-says svg')?.classList.remove('talking'),
      Math.min(6000, 600 + text.length * 40),
    );
  }

  /** Who came where, and the coins (or so many of `unit`). On a wide screen it stands to the right, beside the winner. Returns the card. */
  minigameResults(name, rows, quote = '', unit = '') {
    const card = this.showPanel(
      `
      <div class="results">
        <div class="kicker">${esc(name)} · Resultat</div>
        ${annaSays(quote)}
        ${rows
          .map(
            (r, i) => `
          <div class="res-row place-${r.place}" style="--c:${r.player.color};--ink:${inkOn(r.player.color)};--i:${i}">
            <span class="place">${r.place + 1}</span>
            ${avatar(r.player, 64)}
            <span class="rname">${esc(r.player.name)}</span>
            <span class="rlabel">${esc(r.label || '')}</span>
            <span class="prize">${r.prize ? '+' + r.prize + (unit ? `<small>${unit}</small>` : icons.coin) : ''}</span>
          </div>`,
          )
          .join('')}
      </div>`,
      'results-panel prize-panel',
    );
    this._talkFor(quote);
    // The winner's name moves over their car in the part of the screen the card leaves free, or makes way.
    const { winner } = this.el;
    if (winner) {
      const beside = card.getBoundingClientRect().left;
      winner.classList.toggle('aside', beside > innerWidth * 0.3);
      winner.classList.toggle('gone', beside <= innerWidth * 0.3);
      winner.style.setProperty('--free', `${Math.round(beside)}px`);
    }
    return card;
  }

  /** The final standings. `party`: of the minigame party, in points and medals; from there they can play some more. */
  finalResults(rows, { onAgain, onMinigames, party = false, quote = '', report = null }) {
    const panel = this.showPanel(
      `
      <div class="results final">
        <div class="kicker">Slutresultat</div>
        <div class="final-say">
          ${annaSays(quote)}
          ${report ? `<button class="btn ghost save-report">${SAVE}</button>` : ''}
        </div>
        ${rows
          .map(
            (r) => `
          <div class="res-row place-${r.place}" style="--c:${r.player.color};--ink:${inkOn(r.player.color)}">
            <span class="place">${r.place + 1}</span>
            ${avatar(r.player, 64)}
            <span class="rname">${esc(r.player.name)}</span>
            ${
              party
                ? `<span class="rlabel"><span class="medals">${medals(r.places)}</span></span><span class="points">${r.points}<small>p</small></span>`
                : `<span class="rlabel"><span class="trophy">${icons.trophy}${r.player.trophies}</span><span class="coin">${icons.coin}${r.player.coins}</span></span>`
            }
          </div>`,
          )
          .join('')}
        ${report ? reportHighlights(report) : ''}
        <div class="final-actions">
          ${party ? '<button class="btn ghost big again">Till lobbyn</button><button class="btn gold big minigames">Fler minispel</button>' : '<button class="btn big minigames">Spela minispel</button><button class="btn gold big again">Kör igen</button>'}
        </div>
      </div>`,
      'results-panel final-panel',
    );
    panel.querySelector('.again').onclick = onAgain;
    panel.querySelector('.minigames').onclick = onMinigames;
    const save = panel.querySelector('.save-report');
    if (save)
      save.onclick = async () => {
        save.disabled = true;
        save.textContent = 'Ritar…';
        const how = await raceReportFile(report).then(saveRaceReport).catch(() => 'failed');
        save.textContent = { failed: 'Gick inte', shared: 'Delad!', downloaded: 'Sparad!' }[how] || SAVE;
        setTimeout(() => {
          save.disabled = false;
          save.textContent = SAVE;
        }, 2500);
      };
    this._talkFor(quote);
    return panel;
  }

  // --- Everyone's moments: reactions (C1), the pit wall (C2), the crowd ----------------------

  /** A phone reaction pops up next to the car whose turn it is, left and right in turn (or along the bottom edge). */
  reaction(emoji, name, color, pt) {
    const d = document.createElement('div');
    d.className = 'reaction';
    d.style.setProperty('--c', color);
    this._reactSide = -(this._reactSide || 1);
    const x = pt ? pt.x + this._reactSide * innerWidth * (0.075 + Math.random() * 0.06) : innerWidth * (0.25 + Math.random() * 0.5);
    // below the banner, and clear of the top bar
    const y = pt ? Math.max(pt.y, innerHeight * 0.45) : innerHeight - grown(140);
    d.style.left = Math.min(innerWidth - grown(60), Math.max(grown(60), x)) + 'px';
    d.style.top = Math.max(grown(90), y) + 'px';
    d.innerHTML = `<b>${emoji}</b><span>${esc(name)}</span>`;
    this.el.floaters.appendChild(d);
    setTimeout(() => d.remove(), 2400);
  }

  /** The crowd cheers or boos: a spray of emoji. */
  crowdBurst(emojis, pt) {
    const x0 = pt?.x ?? innerWidth / 2;
    const y0 = pt?.y ?? innerHeight * 0.6;
    for (let i = 0; i < 12; i++) {
      const d = document.createElement('div');
      d.className = 'crowd-emoji';
      d.textContent = emojis[i % emojis.length];
      d.style.left = x0 + 'px';
      d.style.top = y0 + 'px';
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const r = grown(120 + Math.random() * 160);
      d.style.setProperty('--dx', Math.cos(a) * r + 'px');
      d.style.setProperty('--dy', Math.sin(a) * r + 'px');
      d.style.animationDelay = Math.random() * 0.25 + 's';
      this.el.floaters.appendChild(d);
      setTimeout(() => d.remove(), 1900);
    }
  }

  /**
   * The pit-wall bets (C2): who staked what on which answer, the pot and the time left; then
   * who won what. `null` hides it.
   */
  bets(b) {
    let el = this.root.querySelector('.pitwall');
    if (!b) {
      if (el && !el.classList.contains('settled')) el.classList.remove('show');
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'pitwall';
      this.root.appendChild(el);
    }
    const settled = b.truth != null;
    const chip = (x) => {
      const res = x.won == null ? '' : x.won ? `<em class="up">+${x.won}</em>` : x.stake ? `<em class="down">−${x.stake}</em>` : '';
      return `<span style="--c:${x.color}">${esc(x.name)}${x.stake ? ` <b>${x.stake}</b>` : ''}${res}</span>`;
    };
    const note = settled
      ? b.rolledOver
        ? `Ingen hade rätt · <b>${b.rolledOver}</b> ${icons.coin} ligger kvar i potten`
        : b.options.some((o) => o.value === b.truth && o.bets.length)
          ? `<b>${b.pot}</b> ${icons.coin} delas av dem som hade rätt`
          : 'Ingen hade rätt'
      : `Pott <b>${b.pot}</b> ${icons.coin}${b.rollover ? ` · varav ${b.rollover} från förra gången` : ''}${b.locked ? ' · inga fler insatser' : b.waiting.length ? ` · väntar på ${esc(listed(b.waiting.map((w) => w.name)))}` : ''}`;
    el.innerHTML = `
      <div class="pw-head"><span>VADSLAGNING</span>${settled ? `<b>${esc(b.options.find((o) => o.value === b.truth)?.label || '')}!</b>` : b.locked ? '<b>Stängt</b>' : `<b class="pw-left">${Math.ceil(b.left)}</b>`}</div>
      <div class="pw-q">${esc(b.q)}</div>
      <div class="pw-opts">${b.options
        .map(
          (o) => `<div class="pw-opt ${settled ? (o.value === b.truth ? 'win' : 'lose') : ''}">
            <div class="pw-opt-h">${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}<i>${o.bets.reduce((s, x) => s + x.stake, 0)} ${icons.coin}</i></div>
            <div class="pw-who">${o.bets.map(chip).join('') || '<span class="none">inga insatser</span>'}</div>
          </div>`,
        )
        .join('')}</div>
      ${!b.locked && b.left > 0 ? `<div class="timer"><i style="animation-duration:${b.seconds}s;animation-delay:-${Math.max(0, b.seconds - b.left).toFixed(2)}s"></i></div>` : ''}
      <div class="pw-note">${note}</div>`;
    el.classList.toggle('settled', settled);
    el.classList.add('show');
    clearInterval(this._pwTick);
    clearTimeout(this._pwT);
    if (!b.locked && b.left > 0) {
      let until = performance.now() + b.left * 1000;
      let last = performance.now();
      this._pwTick = setInterval(() => {
        const now = performance.now();
        if (document.body.classList.contains('game-paused')) until += now - last; // the clock stops while paused
        last = now;
        const n = el.querySelector('.pw-left');
        if (n) n.textContent = Math.max(0, Math.ceil((until - now) / 1000));
        else clearInterval(this._pwTick);
      }, 200);
    }
    if (settled) this._pwT = setTimeout(() => el.classList.remove('show', 'settled'), 2900);
  }

  // --- Anna's quiz (B1) -------------------------------------------------------------------------

  quiz({ q, players, seconds }) {
    this._quiz = { q, players };
    this.showPanel(
      `
      <div class="quiz">
        <div class="quiz-head">
          <div class="anna-says-fig">${annaSvg({ pose: 'present', width: grown(84), talking: true })}</div>
          <div>
            <div class="kicker">Annas frågesport · ${esc(q.cat)} · snabbast rätt vinner ${QUIZ_PRIZE} ${icons.coin}</div>
            <h1>${esc(q.text)}</h1>
          </div>
        </div>
        <div class="quiz-options">${q.options
          .map((o, i) => `<div class="qopt" data-i="${i}"><b>${'ABCD'[i]}</b><span>${esc(o)}</span><i class="qwho"></i></div>`)
          .join('')}</div>
        <div class="timer"><i style="animation-duration:${seconds}s"></i></div>
        <div class="quiz-players">${players
          .map((p) => `<span class="qp" data-id="${p.id}" style="--c:${p.color}">${esc(p.name)}</span>`)
          .join('')}</div>
      </div>`,
      'quiz-panel',
    );
    this._talkFor(q.text);
  }

  quizAnswered(answers) {
    for (const el of this.el.panel.querySelectorAll('.qp')) el.classList.toggle('in', answers.has(el.dataset.id));
  }

  quizReveal(q, answers, winner, quote) {
    const panel = this.el.panel;
    const players = this._quiz?.players || [];
    panel.querySelector('.timer')?.classList.add('done');
    panel.querySelectorAll('.qopt').forEach((el) => {
      const i = Number(el.dataset.i);
      el.classList.add(i === q.answer ? 'right' : 'wrong');
      const who = players.filter((p) => answers.get(p.id)?.value === i);
      el.querySelector('.qwho').innerHTML = who.map((p) => `<span style="--c:${p.color}">${esc(p.name)}</span>`).join('');
    });
    const foot = panel.querySelector('.quiz-players');
    if (foot)
      foot.innerHTML = winner
        ? `<span class="quiz-win" style="--c:${winner.color}">${esc(quote)} +${QUIZ_PRIZE} ${icons.coin}</span>`
        : `<span class="quiz-win none">${esc(quote)}</span>`;
  }

  // --- Minigame vote (D1) -----------------------------------------------------------------------

  vote({ options, seconds }) {
    this.showPanel(
      `
      <div class="vote">
        <div class="kicker">Nästa minispel · rösta på mobilen</div>
        <div class="vote-cards">${options
          .map(
            (o, i) => `
          <div class="vcard" data-i="${i}">
            <div class="vletter">${'AB'[i]}</div>
            <h2>${esc(o.name)}</h2>
            <div class="anna-says compact">
              <div class="anna-says-fig">${annaSvg({ pose: i ? 'point' : 'present', width: grown(60), head: true })}</div>
              <p class="anna-says-text">${esc(o.tease)}</p>
            </div>
            <div class="vwho"></div>
          </div>`,
          )
          .join('<div class="vs">eller</div>')}</div>
        <div class="timer"><i style="animation-duration:${seconds}s"></i></div>
        <p class="hint">Blir det lika avgör den som ligger sist.</p>
      </div>`,
      'vote-panel',
    );
  }

  updateVote(counts) {
    this.el.panel.querySelectorAll('.vcard').forEach((el, i) => {
      el.querySelector('.vwho').innerHTML = (counts[i] || []).map((p) => `<span style="--c:${p.color}">${esc(p.name)}</span>`).join('');
    });
  }

  voteResult(pick, quote) {
    const panel = this.el.panel;
    panel.querySelector('.timer')?.classList.add('done');
    panel.querySelectorAll('.vcard').forEach((el, i) => el.classList.add(i === pick ? 'won' : 'lost'));
    const hint = panel.querySelector('.hint');
    if (hint) Object.assign(hint, { className: 'vote-said', textContent: quote });
  }

  // --- Final-lap twist wheel (A6) ---------------------------------------------------------------

  /** Spin the bonus wheel and land on segment `result`. Resolves once the result has shown. */
  async wheel({ name, color, segments, result, engine, quote }) {
    const n = segments.length;
    const fills = [palette.gold[400], palette.brand[500], palette.space.drs, palette.flag.blue, palette.space.quiz];
    const R = 150;
    // Where the wheel stops: the result under the pin at the top, a little off-centre.
    const target = 360 * 5 - ((result + 0.5) / n) * 360 + (Math.random() - 0.5) * (300 / n);
    const arc = (k) => {
      const a0 = (k / n) * 2 * Math.PI - Math.PI / 2;
      const a1 = ((k + 1) / n) * 2 * Math.PI - Math.PI / 2;
      const p = (a) => `${(R * Math.cos(a)).toFixed(1)} ${(R * Math.sin(a)).toFixed(1)}`;
      const mid = (a0 + a1) / 2;
      const deg = (mid * 180) / Math.PI;
      // Labels run across the segment; the ones that end up in the lower half are flipped
      // so they read the right way up once the wheel stops.
      const below = Math.sin(((deg + target) * Math.PI) / 180) > 0.05;
      return `<path d="M0 0 L${p(a0)} A${R} ${R} 0 0 1 ${p(a1)} Z" fill="${fills[k % fills.length]}" stroke="#150F11" stroke-width="4"/>
        <text transform="rotate(${deg.toFixed(1)}) translate(${R * 0.58} 0) rotate(${below ? -90 : 90})" text-anchor="middle" dominant-baseline="middle" class="wl">${esc(segments[k])}</text>`;
    };
    const panel = this.showPanel(
      `
      <div class="wheel-box">
        <div class="wheel-wrap">
          <svg class="wheel" viewBox="-160 -160 320 320">${segments.map((_, k) => arc(k)).join('')}<circle r="22" fill="#150F11"/><circle r="12" fill="${palette.gold[400]}"/></svg>
          <div class="wheel-pin"></div>
        </div>
        <div class="wheel-side">
          <div class="kicker">Annas bonushjul</div>
          <h1 style="--c:${color}">${esc(name)} snurrar!</h1>
          ${annaSays(quote, 'point')}
          <div class="wheel-result"></div>
        </div>
      </div>`,
      'wheel-panel',
    );
    this._talkFor(quote);
    const wheel = panel.querySelector('.wheel');
    const spin = 3.4;
    let ticks = 0;
    await engine.wait(0.3);
    wheel.style.transition = `transform ${spin / engine.timeScale}s cubic-bezier(.12,.7,.18,1)`;
    wheel.style.transform = `rotate(${target}deg)`;
    const tick = setInterval(() => ticks++ < 30 && this.onWheelTick?.(), 110);
    await engine.wait(spin);
    clearInterval(tick);
    const res = panel.querySelector('.wheel-result');
    res.textContent = segments[result];
    res.classList.add('show');
    await engine.wait(1.4);
    this.hidePanel();
  }

  // --- Anna's awards (A3) -----------------------------------------------------------------------

  awardsIntro(awards, quote) {
    this.showPanel(
      `
      <div class="awards-intro">
        <h1>Annas utmärkelser</h1>
        ${annaSays(quote, 'present')}
        <div class="award-grid">${awards
          .map((a) => `<div class="award"><span class="award-ico">${icons.trophy}</span><b>${esc(a.name)}</b><small>${esc(a.text)}</small></div>`)
          .join('')}</div>
      </div>`,
      'awards-panel',
    );
    this._talkFor(quote);
  }

  awardCard({ award, winners, value }, quote) {
    this.showPanel(
      `
      <div class="award-card">
        <div class="kicker">Annas utmärkelse</div>
        ${annaSays(quote)}
        <h1>${icons.trophy}${esc(award.name)}</h1>
        <p class="award-text">För ${esc(award.text)}</p>
        ${
          winners.length
            ? `<div class="award-winners">${winners
                .map((p) => `<div class="aw" style="--c:${p.color}">${avatar(p, 96)}<b>${esc(p.name)}</b></div>`)
                .join('')}</div>
               <div class="award-value">${value} ${esc(value === 1 ? award.one || award.unit : award.unit)} · +1 ${icons.trophy}${winners.length > 1 ? ' var' : ''}</div>`
            : '<div class="award-value">Ingen kvalade in den här gången</div>'
        }
      </div>`,
      'awards-panel',
    );
    this._talkFor(quote);
  }
}

function modeOptions(modes, mode) {
  return modes
    .map((m) => `<option value="${m.id}" ${m.id === mode ? 'selected' : ''}>${esc(m.name)}${m.pick ? ' ★' : ''}</option>`)
    .join('');
}

/** "Grand Prix: 12 rundor, ungefär 32 minuter. ★ Annas val för 4 förare." */
function modeNote(modes, mode, drivers) {
  const m = modes.find((x) => x.id === mode);
  const pick = modes.find((x) => x.pick);
  if (!m) return '';
  const who = drivers ? ` för ${drivers} förare` : '';
  return `${m.name}: ${m.blurb}${m.minutes ? `, ungefär ${m.minutes} minuter` : ''}. ★ ${pick?.id === m.id ? `Annas val${who}` : `Anna rekommenderar ${pick?.name}${who}`}.`;
}

function reportHighlights(report) {
  if (!report.highlights.length && !report.awards.length) return '';
  return `<div class="report-bits">
    ${report.highlights
      .map((h) => `<div class="rb" style="--c:${h.color}"><small>${esc(h.title)}</small><span>${esc(h.text)}</span></div>`)
      .join('')}
    ${report.awards
      .map((a) => `<div class="rb award-bit"><small>Annas utmärkelse · ${esc(a.name)}</small><span>${a.winners.length ? esc(listed(a.winners)) : 'Ingen'}</span></div>`)
      .join('')}
  </div>`;
}

