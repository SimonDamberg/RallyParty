import QRCode from 'qrcode';
import { ROUND_OPTIONS, TROPHY_COST } from '../shared/constants.js';

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function avatar(p, size = 36) {
  return `<span class="avatar" style="--c:${p.color};width:${size}px;height:${size}px"><i></i><i></i></span>`;
}

/** All the 2D overlay UI drawn on top of the host's 3D view. */
export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="hud-top">
        <div class="logo">Rally<span>Party</span></div>
        <div class="round" hidden></div>
        <div class="room-chip" hidden></div>
      </div>
      <div class="mg-hud"></div>
      <div class="players-bar"></div>
      <div class="banner" hidden><div class="banner-title"></div><div class="banner-sub"></div></div>
      <div class="panel" hidden></div>
      <div class="countdown" hidden></div>
      <div class="floaters"></div>
      <div class="toast" hidden></div>
    `;
    this.el = {
      round: root.querySelector('.round'),
      chip: root.querySelector('.room-chip'),
      mg: root.querySelector('.mg-hud'),
      players: root.querySelector('.players-bar'),
      banner: root.querySelector('.banner'),
      bannerTitle: root.querySelector('.banner-title'),
      bannerSub: root.querySelector('.banner-sub'),
      panel: root.querySelector('.panel'),
      countdown: root.querySelector('.countdown'),
      floaters: root.querySelector('.floaters'),
      toast: root.querySelector('.toast'),
    };
  }

  setRound(round, total) {
    this.el.round.hidden = !round;
    this.el.round.innerHTML = round ? `Round <b>${round}</b> / ${total}` : '';
  }

  setRoomCode(code, joinUrl) {
    this.el.chip.hidden = !code;
    this.el.chip.innerHTML = `Join: <b>${esc(joinUrl.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</b> code <b>${esc(code)}</b>`;
  }

  renderPlayers(players, activeId = null, { hidden = false } = {}) {
    this.el.players.hidden = hidden;
    this.el.players.innerHTML = players
      .map(
        (p) => `
      <div class="pcard ${p.id === activeId ? 'active' : ''} ${p.connected ? '' : 'offline'}" style="--c:${p.color}">
        ${avatar(p, 40)}
        <div class="pinfo">
          <div class="pname">${esc(p.name)}${p.connected ? '' : ' <small>(offline)</small>'}</div>
          <div class="pstats"><span class="trophies">🏆 ${p.trophies}</span><span class="coins">🪙 ${p.coins}</span></div>
        </div>
      </div>`,
      )
      .join('');
  }

  banner(title, sub = '') {
    this.el.bannerTitle.textContent = title;
    this.el.bannerSub.textContent = sub;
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
    this.el.panel.innerHTML = html;
    this.el.panel.hidden = false;
    return this.el.panel;
  }

  hidePanel() {
    this.el.panel.hidden = true;
    this.el.panel.innerHTML = '';
  }

  mg(html) {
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
  floatText(text, x, y, color = '#fff') {
    const d = document.createElement('div');
    d.className = 'floater';
    d.textContent = text;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    d.style.color = color;
    this.el.floaters.appendChild(d);
    setTimeout(() => d.remove(), 1600);
  }

  // --- Panels ---------------------------------------------------------------

  async lobby({ code, joinUrl, players, rounds, onStart, onRounds, netMode }) {
    const panel = this.showPanel(
      `
      <div class="lobby">
        <div class="lobby-left">
          <h1 class="title">Rally<span>Party</span></h1>
          <p class="lead">Grab your phone and join!</p>
          <ol class="steps">
            <li>Open <b class="url">${esc(joinUrl.replace(/\?.*$/, ''))}</b></li>
            <li>Enter room code</li>
          </ol>
          <div class="code">${esc(code)}</div>
          ${netMode === 'local' ? '<p class="hint">Local test mode: open the join link in another tab of this browser.</p>' : ''}
        </div>
        <div class="lobby-right">
          <canvas class="qr"></canvas>
          <div class="qr-caption">…or scan to join</div>
        </div>
      </div>
      <div class="lobby-players"></div>
      <div class="lobby-actions">
        <label>Rounds
          <select class="rounds">${[...new Set([...ROUND_OPTIONS, rounds])].sort((a, b) => a - b).map((r) => `<option ${r === rounds ? 'selected' : ''}>${r}</option>`).join('')}</select>
        </label>
        <button class="btn big start" disabled>Start game</button>
      </div>
      <p class="hint">Land on 🏆 and pay ${TROPHY_COST} coins for a trophy. Most trophies after the last round wins!</p>`,
      'lobby-panel',
    );
    QRCode.toCanvas(panel.querySelector('.qr'), joinUrl, { width: 220, margin: 1 }).catch(() => {});
    panel.querySelector('.start').onclick = onStart;
    panel.querySelector('.rounds').onchange = (e) => onRounds(Number(e.target.value));
    this.updateLobby(players, rounds);
  }

  updateLobby(players, rounds) {
    const panel = this.el.panel;
    const list = panel.querySelector('.lobby-players');
    if (!list) return;
    list.innerHTML = players.length
      ? players
          .map(
            (p, i) =>
              `<div class="lp ${p.connected ? '' : 'offline'}" style="--c:${p.color}">${avatar(p, 44)}<span>${esc(p.name)}${i === 0 ? ' <small>👑 VIP</small>' : ''}</span></div>`,
          )
          .join('')
      : '<div class="empty">Waiting for players…</div>';
    panel.querySelector('.start').disabled = players.filter((p) => p.connected).length < 1;
    const sel = panel.querySelector('.rounds');
    if (sel && rounds) sel.value = String(rounds);
  }

  minigameIntro(def, players) {
    this.showPanel(
      `
      <div class="mg-intro">
        <div class="mg-kicker">Minigame!</div>
        <h1>${esc(def.name)}</h1>
        <p class="mg-how">${esc(def.howTo)}</p>
        <div class="mg-controls">📱 ${esc(def.controlsText)}</div>
        <div class="ready-list"></div>
        <p class="hint">Press <b>Ready</b> on your phone · host can press <kbd>Space</kbd> to start now</p>
      </div>`,
      'mg-intro-panel',
    );
    this.updateReady(players);
  }

  updateReady(players) {
    const el = this.el.panel.querySelector('.ready-list');
    if (!el) return;
    el.innerHTML = players
      .map(
        (p) =>
          `<div class="rd ${p.ready ? 'ok' : ''}" style="--c:${p.color}">${avatar(p, 34)}<span>${esc(p.name)}</span><b>${p.ready ? 'READY' : '…'}</b></div>`,
      )
      .join('');
  }

  minigameResults(name, rows) {
    this.showPanel(
      `
      <div class="results">
        <div class="mg-kicker">${esc(name)} · Results</div>
        ${rows
          .map(
            (r) => `
          <div class="res-row place-${r.place}" style="--c:${r.player.color}">
            <span class="place">${ordinal(r.place + 1)}</span>
            ${avatar(r.player, 38)}
            <span class="rname">${esc(r.player.name)}</span>
            <span class="rlabel">${esc(r.label || '')}</span>
            <span class="prize">${r.prize ? '+' + r.prize + ' 🪙' : ''}</span>
          </div>`,
          )
          .join('')}
      </div>`,
      'results-panel',
    );
  }

  finalResults(rows, { onAgain }) {
    const panel = this.showPanel(
      `
      <div class="results final">
        <div class="mg-kicker">Final standings</div>
        ${rows
          .map(
            (r) => `
          <div class="res-row place-${r.place}" style="--c:${r.player.color}">
            <span class="place">${ordinal(r.place + 1)}</span>
            ${avatar(r.player, 38)}
            <span class="rname">${esc(r.player.name)}</span>
            <span class="rlabel">🏆 ${r.player.trophies} &nbsp; 🪙 ${r.player.coins}</span>
          </div>`,
          )
          .join('')}
        <button class="btn big again">Play again</button>
      </div>`,
      'results-panel final-panel',
    );
    panel.querySelector('.again').onclick = onAgain;
  }
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
