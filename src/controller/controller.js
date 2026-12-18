import { joinRoom, normalizeRoomCode, netMode } from '../net/transport.js';
import { createJoystick, throttle } from './joystick.js';
import { ROUND_OPTIONS } from '../shared/constants.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const avatar = (me, size = 48) =>
  `<span class="avatar" style="--c:${me?.color || '#999'};width:${size}px;height:${size}px"><i></i><i></i></span>`;

const vibrate = (p) => navigator.vibrate?.(p);

/** The phone: a thin client that shows whatever screen the host tells it to. */
export class Controller {
  constructor(root, initialCode = '') {
    this.root = root;
    this.code = normalizeRoomCode(initialCode);
    this.ch = null;
    this.me = null;
    this.view = null;
    this.viewKey = '';
    this.name = localStorage.getItem('rallyparty-name') || '';
    root.innerHTML = `
      <div class="pad">
        <header class="pad-head" hidden></header>
        <main class="pad-main"></main>
        <div class="pad-status" hidden></div>
      </div>`;
    this.head = root.querySelector('.pad-head');
    this.main = root.querySelector('.pad-main');
    this.status = root.querySelector('.pad-status');
    if (this.code && this.name && sessionStorage.getItem(this.pidKey())) {
      // We were already in this room (page reload / phone woke up): rejoin straight away.
      this.joined = true;
      this.requestWakeLock();
      this.connect();
    } else {
      this.showJoinForm();
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.requestWakeLock();
        if (this.joined && (!this.ch || this.ch.closed)) this.connect();
      }
    });
  }

  pidKey() {
    return 'rallyparty-pid-' + this.code;
  }

  // Player id for reconnects. Kept per tab (sessionStorage) so several tabs on one
  // device count as separate players; localStorage is a fallback for when a phone
  // browser throws away the tab and reopens it.
  loadPid() {
    return sessionStorage.getItem(this.pidKey()) || (netMode() === 'local' ? null : localStorage.getItem(this.pidKey()));
  }

  savePid(pid) {
    sessionStorage.setItem(this.pidKey(), pid);
    if (netMode() !== 'local') localStorage.setItem(this.pidKey(), pid);
  }

  showJoinForm(error = '') {
    this.head.hidden = true;
    this.main.innerHTML = `
      <form class="join-form">
        <h1 class="title">Rally<span>Party</span></h1>
        ${error ? `<div class="error">${esc(error)}</div>` : ''}
        <label>Room code
          <input name="code" class="code-input" maxlength="4" autocomplete="off" autocapitalize="characters"
            placeholder="ABCD" value="${esc(this.code)}" required>
        </label>
        <label>Your name
          <input name="name" maxlength="12" autocomplete="nickname" placeholder="Name" value="${esc(this.name)}" required>
        </label>
        <button class="btn big" type="submit">Join game</button>
      </form>`;
    const form = this.main.querySelector('form');
    const codeInput = form.code;
    codeInput.addEventListener('input', () => (codeInput.value = normalizeRoomCode(codeInput.value)));
    (this.code ? form.name : codeInput).focus();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.code = normalizeRoomCode(form.code.value);
      this.name = form.name.value.trim().slice(0, 12);
      if (this.code.length !== 4 || !this.name) return;
      localStorage.setItem('rallyparty-name', this.name);
      const url = new URL(location.href);
      url.searchParams.set('room', this.code);
      history.replaceState(null, '', url);
      this.joined = true;
      this.requestWakeLock();
      this.connect();
    });
  }

  async connect() {
    if (this.connecting) return;
    this.connecting = true;
    this.setStatus(this.me ? 'Reconnecting…' : 'Connecting…');
    if (!this.me) this.main.innerHTML = '<div class="screen center"><div class="spinner"></div><p>Connecting to room ' + esc(this.code) + '…</p></div>';
    let attempts = 0;
    while (this.joined) {
      try {
        const ch = await joinRoom(this.code);
        this.ch = ch;
        ch.on('data', (m) => this.onMessage(m));
        ch.on('close', () => {
          if (this.ch !== ch) return;
          this.ch = null;
          if (this.joined) setTimeout(() => this.connect(), 500);
        });
        ch.send({ t: 'join', name: this.name, pid: this.loadPid() });
        this.setStatus('');
        break;
      } catch (e) {
        attempts++;
        if (!this.me && attempts >= 2) {
          this.joined = false;
          this.showJoinForm(
            e.message === 'no-room' || e.message === 'timeout'
              ? `Couldn't find room ${this.code}. Check the code on the big screen.`
              : `Connection problem (${e.message}). Try again.`,
          );
          break;
        }
        this.setStatus('Reconnecting…');
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
    this.connecting = false;
  }

  setStatus(text) {
    this.status.hidden = !text;
    this.status.textContent = text;
  }

  send(msg) {
    this.ch?.send(msg);
  }

  async requestWakeLock() {
    try {
      if (navigator.wakeLock && document.visibilityState === 'visible') this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {}
  }

  onMessage(m) {
    if (m.t === 'welcome') {
      this.savePid(m.pid);
    } else if (m.t === 'reject') {
      this.joined = false;
      this.ch?.close();
      this.showJoinForm(m.reason);
    } else if (m.t === 'view') {
      this.me = m.me;
      this.renderHead();
      this.render(m.view);
    }
  }

  renderHead() {
    const me = this.me;
    this.head.hidden = false;
    this.head.style.setProperty('--c', me.color);
    this.head.innerHTML = `${avatar(me, 40)}<span class="me-name">${esc(me.name)}</span>
      <span class="me-stats"><b>🏆 ${me.trophies}</b><b>🪙 ${me.coins}</b></span>`;
  }

  render(view) {
    const key = JSON.stringify(view);
    if (key === this.viewKey) return;
    this.viewKey = key;
    const prev = this.view;
    this.view = view;
    const fn = this['screen_' + view.screen];
    if (!fn) {
      this.main.innerHTML = `<div class="screen center"><p>…</p></div>`;
      return;
    }
    // Keep the live controls (e.g. a joystick being held) if only small details changed.
    if (prev && prev.screen === 'mg' && view.screen === 'mg' && prev.controls === view.controls && view.controls !== 'quickdraw') return;
    fn.call(this, view);
  }

  // ---------------------------------------------------------------- screens

  screen_lobby(v) {
    this.main.innerHTML = `
      <div class="screen center lobby-screen">
        <div class="big-avatar">${avatar(this.me, 120)}</div>
        <h2>You're in, ${esc(this.me.name)}!</h2>
        <button class="btn ghost color-btn">🎨 Change look</button>
        ${
          v.vip
            ? `<div class="vip-box">
                <p>👑 You're the VIP. Start when everyone's in!</p>
                <label>Rounds <select class="rounds">${ROUND_OPTIONS.map((r) => `<option ${r === v.rounds ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
                <button class="btn big start-btn">Start game (${v.count} player${v.count === 1 ? '' : 's'})</button>
              </div>`
            : `<p class="muted">Waiting for the VIP to start the game…</p>`
        }
      </div>`;
    this.main.querySelector('.color-btn').onclick = () => this.send({ t: 'color' });
    const start = this.main.querySelector('.start-btn');
    if (start) start.onclick = () => this.send({ t: 'start' });
    const rounds = this.main.querySelector('.rounds');
    if (rounds) rounds.onchange = () => this.send({ t: 'rounds', value: Number(rounds.value) });
  }

  screen_wait(v) {
    this.main.innerHTML = `
      <div class="screen center wait-screen" style="--accent:${v.color || 'var(--brand)'}">
        <h2>${esc(v.title || 'Hang tight')}</h2>
        <p class="muted">${esc(v.text || 'Watch the big screen!')}</p>
        <div class="tv">📺</div>
      </div>`;
  }

  screen_roll() {
    vibrate([60, 40, 60]);
    this.main.innerHTML = `
      <div class="screen center">
        <h2>Your turn!</h2>
        <button class="roll-btn"><span>🎲</span>ROLL!</button>
        <p class="muted">Tap to hit the dice block</p>
      </div>`;
    const btn = this.main.querySelector('.roll-btn');
    btn.onpointerdown = (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true;
      btn.classList.add('hit');
      vibrate(40);
      this.send({ t: 'act', kind: 'roll' });
    };
  }

  screen_choice(v) {
    vibrate(40);
    this.main.innerHTML = `
      <div class="screen center">
        <h2>${esc(v.title)}</h2>
        <div class="choices">${v.options.map((o) => `<button class="btn big choice" data-v="${o.value}">${esc(o.label)}</button>`).join('')}</div>
      </div>`;
    this.main.querySelectorAll('.choice').forEach((b) => {
      b.onclick = () => {
        this.main.querySelectorAll('.choice').forEach((x) => (x.disabled = true));
        this.send({ t: 'act', kind: 'choice', value: Number(b.dataset.v) });
      };
    });
  }

  screen_confirm(v) {
    vibrate(40);
    this.main.innerHTML = `
      <div class="screen center">
        <h2>${esc(v.title)}</h2>
        <p>${esc(v.text)}</p>
        <div class="choices">
          <button class="btn big yes">${esc(v.yes || 'Yes')}</button>
          <button class="btn big ghost no">${esc(v.no || 'No')}</button>
        </div>
      </div>`;
    const answer = (value) => () => {
      this.main.querySelectorAll('button').forEach((x) => (x.disabled = true));
      this.send({ t: 'act', kind: 'confirm', value });
    };
    this.main.querySelector('.yes').onclick = answer(true);
    this.main.querySelector('.no').onclick = answer(false);
  }

  screen_mgIntro(v) {
    this.main.innerHTML = `
      <div class="screen center mg-intro-screen">
        <div class="kicker">Minigame!</div>
        <h2>${esc(v.name)}</h2>
        <p>${esc(v.howTo)}</p>
        <p class="controls-hint">📱 ${esc(v.controls)}</p>
        <button class="btn big ready-btn" ${v.ready ? 'disabled' : ''}>${v.ready ? 'Ready ✓' : "I'm ready!"}</button>
      </div>`;
    const btn = this.main.querySelector('.ready-btn');
    btn.onclick = () => {
      btn.disabled = true;
      btn.textContent = 'Ready ✓';
      this.send({ t: 'ready' });
    };
  }

  screen_mg(v) {
    if (v.controls === 'joystick' || v.controls === 'joystick-jump') return this.mgJoystick(v);
    if (v.controls === 'mash') return this.mgMash(v);
    if (v.controls === 'quickdraw') return this.mgQuickDraw(v);
  }

  mgJoystick(v) {
    const jump = v.controls === 'joystick-jump';
    this.main.innerHTML = `
      <div class="screen mg-pad ${jump ? 'with-jump' : ''}">
        <div class="mg-title">${esc(v.name)}</div>
        <div class="stick-area"></div>
        ${jump ? '<button class="jump-btn">A<small>jump</small></button>' : ''}
      </div>`;
    const send = throttle((x, y) => this.send({ t: 'joy', x: +x.toFixed(2), y: +y.toFixed(2) }), 50);
    createJoystick(this.main.querySelector('.stick-area'), send);
    const jb = this.main.querySelector('.jump-btn');
    if (jb) {
      jb.onpointerdown = (e) => {
        e.preventDefault();
        jb.classList.add('down');
        vibrate(15);
        this.send({ t: 'btn', b: 'a', down: true });
      };
      const up = () => jb.classList.remove('down');
      jb.onpointerup = up;
      jb.onpointercancel = up;
    }
  }

  mgMash(v) {
    this.main.innerHTML = `
      <div class="screen mg-pad">
        <div class="mg-title">${esc(v.name)}</div>
        <button class="mash-btn">TAP!<small class="mash-count">0</small></button>
      </div>`;
    const btn = this.main.querySelector('.mash-btn');
    const countEl = this.main.querySelector('.mash-count');
    let pending = 0;
    let count = 0;
    const flush = () => {
      if (pending) this.send({ t: 'tap', n: pending });
      pending = 0;
    };
    clearInterval(this.mashTimer);
    this.mashTimer = setInterval(() => {
      if (!document.body.contains(btn)) return clearInterval(this.mashTimer);
      flush();
    }, 60);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pending++;
      count++;
      countEl.textContent = count;
      btn.classList.remove('bump');
      void btn.offsetWidth;
      btn.classList.add('bump');
    });
  }

  mgQuickDraw(v) {
    const phase = v.phase;
    const cls = { idle: 'qd-idle', wait: 'qd-wait', go: 'qd-go', result: 'qd-result' }[phase] || 'qd-idle';
    this.main.innerHTML = `
      <div class="screen qd ${cls}">
        <div class="qd-text">${esc(v.text)}</div>
        <div class="qd-sub">${phase === 'wait' ? "Don't tap yet!" : phase === 'go' ? '' : ''}</div>
      </div>`;
    const el = this.main.querySelector('.qd');
    const goTime = performance.now();
    if (phase === 'go') vibrate(80);
    let sent = false;
    el.onpointerdown = (e) => {
      e.preventDefault();
      if (sent) return;
      if (phase === 'wait') {
        sent = true;
        this.send({ t: 'react', early: true });
        el.className = 'screen qd qd-result';
        el.querySelector('.qd-text').textContent = 'Too early!';
      } else if (phase === 'go') {
        sent = true;
        const ms = performance.now() - goTime;
        this.send({ t: 'react', ms: Math.round(ms) });
        el.className = 'screen qd qd-result';
        el.querySelector('.qd-text').textContent = `${Math.round(ms)} ms`;
      }
    };
  }

  screen_results(v) {
    if (v.prize) vibrate([50, 30, 50]);
    this.main.innerHTML = `
      <div class="screen center">
        <h2>${esc(v.title)}</h2>
        <p class="muted">${esc(v.text)}</p>
        ${v.prize ? `<div class="prize">+${v.prize} 🪙</div>` : ''}
      </div>`;
  }

  screen_gameover(v) {
    this.main.innerHTML = `
      <div class="screen center">
        <div class="big-avatar ${v.place === 0 ? 'winner' : ''}">${avatar(this.me, 110)}</div>
        <h2>${esc(v.title)}</h2>
        <p class="muted">${esc(v.text)}</p>
        ${v.vip ? '<button class="btn big again">Back to lobby</button>' : '<p class="muted">Waiting for the VIP…</p>'}
      </div>`;
    const again = this.main.querySelector('.again');
    if (again) again.onclick = () => this.send({ t: 'start' });
  }
}
