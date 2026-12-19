import QRCode from 'qrcode';
import { ROUND_OPTIONS, TROPHY_COST } from '../shared/constants.js';
import { carSvg, icons } from '../shared/carSvg.js';
import { palette } from '../shared/palette.js';
import { annaSvg } from '../shared/annaSvg.js';

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Small side-view car used as a player's avatar. */
export function avatar(p, width = 64) {
  return `<span class="avatar-car">${carSvg(p.car, { width })}</span>`;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const wordmark = `<span class="wordmark"><i></i>RALLY<b>PARTY</b></span>`;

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
      this.el.annaFig.innerHTML = annaSvg({ pose, width: 150 });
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
          el.style.top = Math.max(pt.y, el.offsetHeight + 30) + 'px';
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

  setRound(round, total) {
    this.el.round.hidden = !round;
    this.el.round.innerHTML = round ? `<span>ROUND</span><b>${round}</b><small>/${total}</small>` : '';
  }

  setRoomCode(code, joinUrl) {
    this.el.chip.hidden = !code;
    this.el.chip.innerHTML = `<span>${esc(joinUrl.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</span><b>${esc(code)}</b>`;
  }

  /** The demo has no room code: the chip says who you race instead. */
  setDemoChip(text, sub) {
    this.el.chip.hidden = false;
    this.el.chip.classList.add('demo-chip');
    this.el.chip.innerHTML = `<span>Demo · ${esc(sub)}</span><b>${esc(text)}</b>`;
  }

  /** Timing-tower standings on the left edge, sorted by trophies then coins. */
  renderPlayers(players, activeId = null, { hidden = false } = {}) {
    this.el.tower.hidden = hidden || !players.length;
    const sorted = [...players].sort((a, b) => b.trophies - a.trophies || b.coins - a.coins);
    this.el.tower.innerHTML = `
      <div class="tower-head">${icons.flag}<span>STANDINGS</span></div>
      ${sorted
        .map(
          (p, i) => `
        <div class="trow ${p.id === activeId ? 'active' : ''} ${p.connected ? '' : 'offline'}" style="--c:${p.color}">
          <span class="tpos">${i + 1}</span>
          <span class="tbar"></span>
          <span class="tname">${esc(p.name)}${p.connected ? '' : ' <small>offline</small>'}</span>
          <span class="tstat trophy">${icons.trophy}${p.trophies}</span>
          <span class="tstat coin">${icons.coin}${p.coins}</span>
        </div>`,
        )
        .join('')}`;
  }

  banner(title, sub = '') {
    this.el.bannerTitle.textContent = title;
    this.el.bannerSub.textContent = sub;
    this.el.bannerSub.hidden = !sub;
    this.el.banner.hidden = false;
    this.el.banner.classList.remove('pop');
    void this.el.banner.offsetWidth;
    this.el.banner.classList.add('pop');
  }

  hideBanner() {
    this.el.banner.hidden = true;
  }

  toast(html, ms = 2500) {
    this.el.toast.innerHTML = html;
    this.el.toast.hidden = false;
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => (this.el.toast.hidden = true), ms);
  }

  showPanel(html, cls = '') {
    this.el.panel.className = 'panel ' + cls;
    this.root.classList.toggle('lobby-on', cls.includes('lobby-panel'));
    this.el.panel.innerHTML = html;
    this.el.panel.hidden = false;
    return this.el.panel;
  }

  hidePanel() {
    this.root.classList.remove('lobby-on');
    this.el.panel.hidden = true;
    this.el.panel.innerHTML = '';
  }

  mg(html) {
    // Minigames redraw their strip every frame; only touch the DOM when it changed.
    if (html === this._mgHtml) return;
    this._mgHtml = html;
    this.el.mg.innerHTML = html;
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
  }

  // --- Panels ---------------------------------------------------------------

  async lobby({ code, joinUrl, players, rounds, onStart, onRounds, netMode, worlds = [], world, onWorld }) {
    const panel = this.showPanel(
      `
      <div class="lobby">
        <h1 class="lobby-title">${wordmark}<small>GRAND PRIX</small></h1>
        <div class="join-box">
          <canvas class="qr"></canvas>
          <div class="join-text">
            <div class="kicker">Join on your phone</div>
            <div class="url">${esc(joinUrl.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</div>
            <div class="code-label">Room code</div>
            <div class="code">${esc(code)}</div>
          </div>
        </div>
        ${netMode === 'local' ? '<p class="hint">Local test mode: open the join link in another tab of this browser.</p>' : ''}
        ${
          worlds.length > 1
            ? `<div class="section-label">World</div>
        <div class="world-picker">${worlds
          .map(
            (w) => `<button class="world-chip" data-world="${w.id}" title="${esc(w.blurb)}">
              <i style="background:linear-gradient(135deg,${w.colors.map((c, i) => `${c} ${(i * 100) / w.colors.length}% ${((i + 1) * 100) / w.colors.length}%`).join(',')})"></i>${esc(w.name)}</button>`,
          )
          .join('')}</div>`
            : ''
        }
        <div class="section-label">Drivers <span class="count"></span></div>
        <div class="lobby-players"></div>
        <div class="lobby-actions">
          <label class="rounds-label">Rounds
            <select class="rounds">${[...new Set([...ROUND_OPTIONS, rounds])]
              .sort((a, b) => a - b)
              .map((r) => `<option ${r === rounds ? 'selected' : ''}>${r}</option>`)
              .join('')}</select>
          </label>
          <button class="btn gold big start" disabled>Start race</button>
        </div>
        <p class="hint">Drive past the ${icons.trophy} trophy with ${TROPHY_COST} coins to buy it. Most trophies after the final round is champion.</p>
      </div>`,
      'lobby-panel',
    );
    QRCode.toCanvas(panel.querySelector('.qr'), joinUrl, {
      width: 168,
      margin: 1,
      color: { dark: palette.carbon[900], light: palette.ivory },
    }).catch(() => {});
    panel.querySelector('.start').onclick = onStart;
    panel.querySelector('.rounds').onchange = (e) => onRounds(Number(e.target.value));
    panel.querySelectorAll('.world-chip').forEach((b) => (b.onclick = () => onWorld?.(b.dataset.world)));
    this.updateLobby(players, rounds, world);
  }

  updateLobby(players, rounds, world, loading) {
    const panel = this.el.panel;
    const list = panel.querySelector('.lobby-players');
    if (!list) return;
    list.innerHTML = players.length
      ? players
          .map(
            (p, i) =>
              `<div class="lp ${p.connected ? '' : 'offline'}" style="--c:${p.color}">
                 ${avatar(p, 70)}
                 <span class="lp-name">${esc(p.name)}</span>
                 ${i === 0 ? '<span class="vip">VIP</span>' : ''}
               </div>`,
          )
          .join('')
      : '<div class="empty">Waiting for drivers…</div>';
    panel.querySelector('.count').textContent = players.length ? `${players.length}/6` : '';
    panel.querySelector('.start').disabled = players.filter((p) => p.connected).length < 1;
    const sel = panel.querySelector('.rounds');
    if (sel && rounds) sel.value = String(rounds);
    panel.querySelectorAll('.world-chip').forEach((b) => {
      b.classList.toggle('on', b.dataset.world === world);
      b.classList.toggle('loading', b.dataset.world === loading);
      b.disabled = !!loading;
    });
    if (loading) panel.querySelector('.start').disabled = true;
  }

  minigameIntro(def, players, hint = 'Tap <b>Ready</b> on your phone · host can press <kbd>Space</kbd> to start now') {
    this.showPanel(
      `
      <div class="mg-intro">
        <div class="kicker">Minigame</div>
        <h1>${esc(def.name)}</h1>
        <div class="anna-says">
          <div class="anna-says-fig">${annaSvg({ pose: 'present', width: 130, talking: true })}</div>
          <p class="mg-how anna-says-text">${esc(def.howTo)}</p>
        </div>
        <div class="mg-controls">${esc(def.controlsText)}</div>
        <div class="ready-list"></div>
        <p class="hint">${hint}</p>
      </div>`,
      'mg-intro-panel',
    );
    this._talkFor(def.howTo);
    this.updateReady(players);
  }

  updateReady(players) {
    const el = this.el.panel.querySelector('.ready-list');
    if (!el) return;
    el.innerHTML = players
      .map(
        (p) =>
          `<div class="rd ${p.ready ? 'ok' : ''}" style="--c:${p.color}">${avatar(p, 54)}<span>${esc(p.name)}</span><b>${p.ready ? 'READY' : '…'}</b></div>`,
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

  minigameResults(name, rows, quote = '') {
    this.showPanel(
      `
      <div class="results">
        <div class="kicker">${esc(name)} · Classification</div>
        ${
          quote
            ? `<div class="anna-says compact">
          <div class="anna-says-fig">${annaSvg({ pose: 'cheer', width: 92, talking: true })}</div>
          <p class="anna-says-text">${esc(quote)}</p>
        </div>`
            : ''
        }
        ${rows
          .map(
            (r) => `
          <div class="res-row place-${r.place}" style="--c:${r.player.color}">
            <span class="place">${r.place + 1}</span>
            ${avatar(r.player, 64)}
            <span class="rname">${esc(r.player.name)}</span>
            <span class="rlabel">${esc(r.label || '')}</span>
            <span class="prize">${r.prize ? '+' + r.prize + icons.coin : ''}</span>
          </div>`,
          )
          .join('')}
      </div>`,
      'results-panel',
    );
    this._talkFor(quote);
  }

  finalResults(rows, { onAgain, quote = '' }) {
    const panel = this.showPanel(
      `
      <div class="results final">
        <div class="kicker">Final classification</div>
        ${
          quote
            ? `<div class="anna-says compact">
          <div class="anna-says-fig">${annaSvg({ pose: 'cheer', width: 92, talking: true })}</div>
          <p class="anna-says-text">${esc(quote)}</p>
        </div>`
            : ''
        }
        ${rows
          .map(
            (r) => `
          <div class="res-row place-${r.place}" style="--c:${r.player.color}">
            <span class="place">${r.place + 1}</span>
            ${avatar(r.player, 64)}
            <span class="rname">${esc(r.player.name)}</span>
            <span class="rlabel"><span class="trophy">${icons.trophy}${r.player.trophies}</span><span class="coin">${icons.coin}${r.player.coins}</span></span>
          </div>`,
          )
          .join('')}
        <button class="btn gold big again">Race again</button>
      </div>`,
      'results-panel final-panel',
    );
    panel.querySelector('.again').onclick = onAgain;
    this._talkFor(quote);
  }
}
