import { joinRoom, normalizeRoomCode, netMode } from '../net/transport.js';
import { createJoystick, throttle } from './joystick.js';
import { pads } from './pads.js';
import { inkOn, onDark } from '../shared/palette.js';
import { CAR_COLORS, ACCENT_COLORS, LIVERIES, TYRES, VEHICLES, REACTIONS, REACT_COOLDOWN, vehicleOf } from '../shared/constants.js';
import { carSvg, icons } from '../shared/carSvg.js';
import { annaSvg } from '../shared/annaSvg.js';
import { raceReportFile, saveRaceReport } from '../shared/raceReport.js';
import { device, tab } from '../shared/store.js';
import { stamp, medals, die } from '../shared/stamps.js';
import { count, nth } from '../shared/svenska.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const avatar = (me, width = 64) => (me?.car ? `<span class="avatar-car">${carSvg(me.car, { width })}</span>` : '');

/** How long a phone that was in a race keeps trying to reach the big screen before it asks. */
const LOST_AFTER_MS = 45000;

/** The car this phone built last time (its driver brings it to the next race). */
function loadCar() {
  try {
    return JSON.parse(device.get('rallyparty-car') || 'null');
  } catch {
    return null;
  }
}

/** The minigames this phone has played (the big screen skips their practice laps). */
function loadPlayed() {
  try {
    const list = JSON.parse(device.get('rallyparty-played') || '[]');
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string').slice(0, 64) : [];
  } catch {
    return [];
  }
}

function savePlayed(id) {
  const list = loadPlayed();
  if (!list.includes(id)) device.set('rallyparty-played', JSON.stringify([...list, id]));
}

/** Why the phone could not join room `code`, and what to do about it. */
function whyNot(error, code) {
  switch (error) {
    case 'no-room':
      return `Hittar inte rum ${code}. Kolla koden på storskärmen.`;
    case 'no-route':
      return `Rum ${code} finns, men mobilen når inte fram. Anslut mobilen till samma wifi som storskärmen och försök igen.`;
    case 'browser-incompatible':
      return 'Webbläsaren klarar inte loppet. Öppna länken i Safari eller Chrome.';
    default:
      return 'Det gick inte att ansluta. Kolla att mobilen har internet och försök igen.';
  }
}

/** Boten Anna, the race director, saying `text` from the phone screen. */
const annaSays = (text, { pose = null, width = 64 } = {}) =>
  `<div class="anna-tip${pose ? ' full' : ''}">
    <span class="anna-tip-fig">${pose ? annaSvg({ pose, width, talking: true }) : annaSvg({ head: true, width, talking: true })}</span>
    <p>${esc(text)}</p>
  </div>`;

const GARAGE_TABS = [
  { id: 'type', name: 'Fordon' },
  { id: 'paint', name: 'Lack' },
  { id: 'accent', name: 'Detaljer' },
  { id: 'livery', name: 'Mönster' },
  { id: 'number', name: 'Nummer' },
  { id: 'tyre', name: 'Däck' },
  { id: 'helmet', name: 'Hjälm' },
];

const vibrate = (p) => navigator.vibrate?.(p);

/** How the phone buzzes for what happens to its driver (see feel()). */
const FEEL = { tick: 12, good: 35, great: [35, 45, 70], bad: [70, 45, 70], out: [160, 70, 160], win: [45, 50, 45, 50, 45, 50, 220] };

/** Minigame pads that need more height than a joystick or a big button. */
const TALL_PADS = ['flags', 'pit', 'notes', 'draw', 'livery', 'estimate', 'lever', 'sling', 'sketch', 'pack'];

/** Which part of the demo page a screen needs: the garage (or the list of minigames), a minigame pad, or a slim strip. */
function demoSize(view) {
  if (view.screen === 'lobby' || view.screen === 'arcade') return 'garage';
  if (view.screen === 'mg' || view.screen === 'mgIntro') return TALL_PADS.includes(view.controls || view.pad) ? 'tall' : 'play';
  if (view.screen === 'quiz' || view.screen === 'shop' || view.screen === 'vote') return 'tall';
  if (view.screen === 'wait' && view.predict) return 'play';
  return view.screen === 'gameover' || (view.screen === 'roll' && view.item) ? 'play' : 'strip';
}

/** The reactions (C1), all in a row. */
const REACT_BAR = `<div class="react-bar">${REACTIONS.map((r) => `<button class="react-btn" data-r="${r.id}" aria-label="${esc(r.name)}"><span>${r.emoji}</span></button>`).join('')}<i class="react-cool"></i></div>`;

/** A Grand Prix team radio card (B2), as the phone shows it. */
const itemCard = (it, extra = '') =>
  `<div class="item-card ${extra}"><span class="item-ico">${icons[it.id] || ''}</span><span><b>${esc(it.name)}</b><small>${esc(it.text)}</small></span></div>`;

/** The phone: a thin client that shows whatever screen the host tells it to. */
export class Controller {
  constructor(root, initialCode = '', { demo = false } = {}) {
    this.root = root;
    this.demo = demo;
    this.code = normalizeRoomCode(initialCode);
    this.ch = null;
    this.me = null;
    this.view = null;
    this.viewKey = '';
    this.name = device.get('rallyparty-name') || '';
    this.key = Math.random().toString(36).slice(2, 12); // this page: whoever joins again before they had an answer is no second driver
    this.draft = null; // car being edited in the garage
    this.savedCar = loadCar(); // the car this phone built last time: it comes along to the next race
    this.pendingUntil = 0;
    this.garageTab = 'type';
    root.innerHTML = `
      <div class="pad">
        <header class="pad-head" hidden></header>
        <main class="pad-main"></main>
        <div class="pad-status" hidden></div>
      </div>`;
    this.head = root.querySelector('.pad-head');
    this.main = root.querySelector('.pad-main');
    this.status = root.querySelector('.pad-status');
    if (demo) {
      // The demo page's controller: join the room next to it straight away.
      this.name ||= 'Rookie';
      this.joined = true;
      this.unlockAudio();
      this.requestWakeLock();
      this.connect();
    } else if (this.code && this.name && tab.get(this.pidKey())) {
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
        this.ch?.check();
        if (this.aside) this.driveHere();
        else if (this.joined) this.connect();
      }
    });
    if (!demo) this.holdBack();
  }

  /**
   * A thumb that slides in from the edge of the screen means "back" to a phone, and the race would be gone.
   * So the first one only says so; another one right after it does leave.
   */
  holdBack() {
    const arm = () => {
      if (this.joined && !history.state?.racing) history.pushState({ racing: true }, '');
    };
    // (browsers only count a page's history entries once it has been touched)
    for (const e of ['pointerup', 'touchend', 'click']) addEventListener(e, arm, true);
    addEventListener('popstate', () => {
      if (!this.joined || history.state?.racing) return;
      this.setStatus('Backa en gång till för att lämna loppet');
      clearTimeout(this.backTimer);
      this.backTimer = setTimeout(() => {
        if (this.ch) this.setStatus('');
      }, 2500);
    });
  }

  /**
   * Demo: sound plays in the screen's frame, which the player never touches, so this frame
   * starts the audio on the first tap and hands it to the page (see host/sfx.js).
   */
  unlockAudio() {
    const unlock = () => {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        const ctx = (window.parent.__rallyAudio ||= new AC());
        // Muted from the demo page's sound button: keep it quiet (a context made during a tap starts running).
        if (window.parent.__rallyMuted) return void (ctx.state === 'running' && ctx.suspend());
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
      } catch {}
    };
    // Keep listening: a phone pauses the audio when it locks or switches apps, and the next
    // tap (or coming back to the page) has to start it again.
    for (const e of ['pointerdown', 'touchend', 'click']) addEventListener(e, unlock, true);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const ctx = window.parent.__rallyAudio;
        if (ctx && ctx.state !== 'running' && !window.parent.__rallyMuted) ctx.resume().catch(() => {});
      } catch {}
    });
  }

  pidKey() {
    return 'rallyparty-pid-' + this.code;
  }

  // Player id for reconnects. Kept per tab (sessionStorage) so several tabs on one
  // device count as separate players; localStorage is a fallback for when a phone
  // browser throws away the tab and reopens it.
  loadPid() {
    return this.pids?.[this.code] || tab.get(this.pidKey()) || (netMode() === 'local' ? null : device.get(this.pidKey()));
  }

  savePid(pid) {
    (this.pids ||= {})[this.code] = pid;
    tab.set(this.pidKey(), pid);
    if (netMode() !== 'local') device.set(this.pidKey(), pid);
  }

  /** Something else than the race's own screens is on the phone: the next one from the big screen starts afresh. */
  forgetView() {
    this.view = null;
    this.viewKey = '';
  }

  showJoinForm(error = '') {
    this.forgetView();
    this.head.hidden = true;
    this.main.innerHTML = `
      <form class="join-form">
        <span class="wordmark"><i></i>RALLY<b>PARTY</b></span>
        ${error ? `<div class="error">${esc(error)}</div>` : annaSays('Hej! Jag är Boten Anna, er tävlingsledare. Skriv in rumskoden från storskärmen.', { pose: 'wave', width: 84 })}
        <label>Rumskod
          <input name="code" class="code-input" maxlength="4" autocomplete="off" autocapitalize="characters"
            placeholder="ABCD" value="${esc(this.code)}" required>
        </label>
        <label>Ditt namn
          <input name="name" maxlength="12" autocomplete="nickname" placeholder="Namn" value="${esc(this.name)}" required>
        </label>
        <button class="btn gold big" type="submit">Gå med i loppet</button>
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
      device.set('rallyparty-name', this.name);
      const url = new URL(location.href);
      url.searchParams.set('room', this.code);
      history.replaceState(history.state, '', url);
      this.joined = true;
      this.requestWakeLock();
      this.connect();
    });
  }

  async connect() {
    if (this.connecting || (this.ch && !this.ch.closed)) return;
    this.connecting = true;
    this.setStatus(this.me ? 'Ansluter igen…' : 'Ansluter…');
    if (!this.me) {
      this.forgetView();
      this.main.innerHTML = `<div class="screen center"><div class="spinner"></div><p>Ansluter till rum ${esc(this.code)}…</p></div>`;
    }
    let attempts = 0;
    const since = Date.now();
    while (this.joined) {
      try {
        const ch = await joinRoom(this.code);
        this.ch = ch;
        ch.on('data', (m) => this.ch === ch && this.onMessage(m));
        ch.on('close', () => {
          if (this.ch !== ch) return;
          this.ch = null;
          if (this.joined) setTimeout(() => this.connect(), 500);
        });
        ch.send({ t: 'join', name: this.name, pid: this.loadPid(), key: this.key, car: this.draft || this.savedCar, played: loadPlayed() });
        this.setStatus('');
        break;
      } catch (e) {
        attempts++;
        const lost = !this.me ? attempts >= 2 : Date.now() - since > LOST_AFTER_MS;
        if (lost) {
          // Don't spin forever: the big screen may have closed, or moved to a new room.
          const wasIn = !!this.me;
          this.joined = false;
          this.me = null;
          this.setStatus('');
          this.showJoinForm(wasIn ? `Tappade kontakten med storskärmen. Är rum ${this.code} fortfarande öppet? Gå med igen, eller skriv in den nya koden.` : whyNot(e.message, this.code));
          break;
        }
        this.setStatus('Ansluter igen…');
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
      this.setPaused(false); // the big screen says so again if the race is still paused
      this.viewKey = ''; // (and what this phone last tapped may never have got there: its buttons work again)
    } else if (m.t === 'pause') {
      this.setPaused(m.on);
    } else if (m.t === 'played') {
      savePlayed(m.id);
    } else if (m.t === 'feel') {
      this.feel(m.word, m.tone);
    } else if (m.t === 'moved') {
      this.standAside();
    } else if (m.t === 'reject') {
      this.joined = false;
      this.ch?.close();
      this.showJoinForm(m.reason);
    } else if (m.t === 'view') {
      this.me = m.me;
      // Adopt the host's car unless we have local edits in flight.
      if (m.me?.car && (!this.draft || Date.now() > this.pendingUntil)) this.draft = { ...m.me.car };
      this.renderHead();
      this.render(m.view);
    }
  }

  /**
   * This driver turned up somewhere else: the code was scanned twice, say, and there are two tabs now. They
   * would take the car from each other for ever, so this one waits until somebody looks at it again.
   */
  standAside() {
    this.joined = false;
    this.aside = true;
    this.ch?.close();
    this.setPaused(false);
    this.forgetView();
    this.head.hidden = true;
    this.main.innerHTML = `
      <div class="screen center">
        ${annaSays('Din bil är redan ute på banan i en annan flik. Den kan inte vara på två ställen. Jag har kollat.', { pose: 'shrug', width: 84 })}
        <button class="btn gold big drive-here">Kör den härifrån</button>
      </div>`;
    this.main.querySelector('.drive-here').onclick = () => this.driveHere();
  }

  driveHere() {
    if (!this.aside) return;
    this.aside = false;
    this.joined = true;
    this.connect();
  }

  /** The big screen paused the race: everything waits under a card until it carries on. */
  setPaused(on) {
    on = !!on;
    if (on === !!this.paused) return;
    this.paused = on;
    document.body.classList.toggle('game-paused', on);
    const now = performance.now();
    if (on) {
      this.pausedAt = now;
      const el = document.createElement('div');
      el.className = 'pause-veil';
      el.innerHTML = `
        <div class="pause-card">
          <div class="pause-fig">${annaSvg({ pose: 'wave', width: 92 })}</div>
          <div class="pause-text">
            <div class="kicker">Röd flagg</div>
            <h2>Spelet är pausat</h2>
            <p>${this.demo ? 'Tryck på playknappen för att fortsätta.' : 'Vänta lite: det startas igen från storskärmen.'}</p>
          </div>
        </div>`;
      this.root.querySelector('.pad').append(el);
      vibrate(30);
    } else {
      this.root.querySelector('.pause-veil')?.remove();
      // A running stopwatch (Photo Finish) doesn't count the pause either.
      const sw = this.pad?.sw;
      if (sw && !sw.stopped && this.pausedAt) sw.t0 += now - this.pausedAt;
    }
  }

  /**
   * Something happened to this driver on the big screen: the phone buzzes, its edge lights up and a
   * word pops up over the pad (which stays as it is: a thumb may be on it). iPhones can't buzz.
   */
  feel(word = '', tone = 'good') {
    tone = FEEL[tone] ? tone : 'good';
    vibrate(FEEL[tone]);
    if (tone === 'tick') return; // (a little one, felt but not seen)
    this.root.querySelector('.pad-flash')?.remove();
    const el = document.createElement('div');
    el.className = `pad-flash ${tone}`;
    if (word) el.innerHTML = `<b>${esc(String(word).slice(0, 24))}</b>`;
    this.root.querySelector('.pad').append(el);
    setTimeout(() => el.remove(), tone === 'win' ? 2300 : 1000);
  }

  renderHead() {
    const me = this.me;
    this.head.hidden = false;
    this.head.style.setProperty('--c', me.color);
    this.head.innerHTML = `${avatar(me, 64)}<span class="me-name">${esc(me.name)}</span>
      <span class="me-stats">${me.points != null ? `<b class="me-points">${me.points}<small>p</small></b></span>` : `${me.item ? `<b class="me-item" title="${esc(me.item.name)}">${icons[me.item.id] || ''}</b>` : ''}<b>${icons.trophy} ${me.trophies}</b><b>${icons.coin} ${me.coins}</b></span>`}`;
  }

  render(view) {
    const key = JSON.stringify(view);
    if (key === this.viewKey) return;
    this.viewKey = key;
    const prev = this.view;
    this.view = view;
    if (this.demo) window.parent.postMessage({ rally: 'pad', size: demoSize(view), screen: view.screen }, location.origin);
    const fn = this['screen_' + view.screen];
    if (!fn) {
      this.main.innerHTML = `<div class="screen center"><p>…</p></div>`;
      return;
    }
    this.head.classList.toggle('practice', view.screen === 'mg' && !!view.practice);
    // Keep the live controls (e.g. a joystick being held) if only small details changed.
    if (prev && prev.screen === 'mg' && view.screen === 'mg' && prev.controls === view.controls && prev.rev === view.rev && !!prev.practice === !!view.practice) {
      if (view.buzz && view.buzz !== prev.buzz && view.controls !== 'pit') vibrate(view.bad ? [60, 40, 60] : 40);
      try {
        if (view.controls === 'lights') return this.updateLights(view);
        if (view.controls === 'mash') return this.updateMash(view);
        if (view.controls === 'joystick' || view.controls === 'joystick-jump') return this.updateJoystick(view);
        pads[view.controls]?.update?.(this, view, prev);
      } catch (e) {
        console.error('Failed to update', view.controls, e);
      }
      return;
    }
    if (prev && prev.screen === 'lobby' && view.screen === 'lobby' && this.main.querySelector('.garage')) return this.updateGarage(view);
    try {
      fn.call(this, view);
    } catch (e) {
      // Never get stuck on a stale screen: forget the key so the next copy of this view retries.
      console.error('Failed to render', view.screen, e);
      this.viewKey = '';
      this.main.innerHTML = `<div class="screen center"><h2>${esc(view.title || 'Titta på storskärmen')}</h2></div>`;
    }
  }

  // ---------------------------------------------------------------- screens

  // ---------------------------------------------------------------- garage

  screen_lobby(v) {
    if (!this.draft && this.me?.car) this.draft = { ...this.me.car };
    this.main.innerHTML = `
      <div class="garage">
        <div class="kicker">Garage</div>
        <div class="garage-stage"></div>
        <nav class="garage-tabs" role="tablist"></nav>
        <div class="garage-body"></div>
        <div class="garage-foot"></div>
      </div>`;
    this.updateGarage(v);
  }

  /** The tabs depend on the vehicle: a bicycle has no tyres or livery to pick. */
  renderGarageTabs() {
    const nav = this.main.querySelector('.garage-tabs');
    if (!nav || !this.draft) return;
    const veh = vehicleOf(this.draft);
    const race = this.view?.demo && this.view.vip ? [{ id: 'race', name: 'Lopp' }] : [];
    const tabs = [...race, ...GARAGE_TABS].filter((t) => t.id === 'type' || t.id === 'race' || veh.tabs.includes(t.id)).map((t) => ({
      ...t,
      name: t.id === 'accent' ? veh.accent : t.id === 'paint' && (veh.id === 'bike' || veh.id === 'scooter') ? 'Ram' : t.name,
    }));
    if (!tabs.some((t) => t.id === this.garageTab)) this.garageTab = 'paint';
    const key = tabs.map((t) => t.id + t.name).join() + this.garageTab;
    if (nav.dataset.key === key) return;
    nav.dataset.key = key;
    nav.style.setProperty('--tabs', tabs.length);
    nav.innerHTML = tabs.map((t) => `<button role="tab" data-tab="${t.id}" class="${t.id === this.garageTab ? 'on' : ''}">${esc(t.name)}</button>`).join('');
    nav.querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        this.garageTab = b.dataset.tab;
        this.renderGarageTabs();
        this.renderGarageBody();
      };
    });
  }

  updateGarage(v) {
    this.view = v;
    this.renderGaragePreview();
    this.renderGarageTabs();
    this.renderGarageBody();
    const foot = this.main.querySelector('.garage-foot');
    const n = v.count;
    if (v.demo && v.vip) {
      // Demo: the race settings live in the Race tab, so the footer is just the start button.
      const { bots, level, levels } = v.demo;
      foot.innerHTML = `<div class="vip-row demo-start">
          <button class="race-chip" type="button">${count(bots, 'bot', 'botar')} · ${esc(levels.find((l) => l.id === level)?.name || '')}</button>
          <button class="btn gold start-btn" ${v.loading ? 'disabled' : ''}>${(v.modes || []).find((m) => m.id === v.mode)?.rush ? 'Starta festen' : 'Starta loppet'}</button>
        </div>`;
      foot.querySelector('.race-chip').onclick = () => {
        this.garageTab = 'race';
        this.renderGarageTabs();
        this.renderGarageBody();
      };
      foot.querySelector('.start-btn').onclick = () => {
        this.sendCar();
        this.send({ t: 'start' });
      };
      return;
    }
    if (v.late) {
      // The race is on already: they join it when the next round (or minigame) starts, or the next race.
      foot.innerHTML = `<p class="late-note"><b>Du är med!</b> Bygg din bil så länge. Du ${{ race: 'kör från nästa lopp', minigame: 'är med i nästa minispel' }[v.late] || 'kör från nästa runda'}.</p>`;
      return;
    }
    // The big screen picks the world and the race and starts it: the phones just get ready.
    foot.innerHTML = `<p class="muted small">Du är på plats · ${n} förare<br>Loppet startas från storskärmen</p>`;
  }

  renderGaragePreview() {
    const stage = this.main.querySelector('.garage-stage');
    if (stage && this.draft) stage.innerHTML = carSvg(this.draft, { width: Math.min(340, window.innerWidth - 40) });
  }

  renderGarageBody() {
    const body = this.main.querySelector('.garage-body');
    if (!body || !this.draft) return;
    const car = this.draft;
    const taken = (this.view?.taken || []).map((h) => h.toUpperCase());
    const swatches = (list, key, disabled = () => false) =>
      `<div class="swatches">${list
        .map(
          (c) =>
            `<button class="swatch ${car[key] === c.hex ? 'on' : ''}" style="--sw:${c.hex}" data-v="${c.hex}" title="${esc(c.name)}" aria-label="${esc(c.name)}" ${
              disabled(c) ? 'disabled' : ''
            }></button>`,
        )
        .join('')}</div>`;
    const tab = this.garageTab;
    const veh = vehicleOf(car);
    this.main.querySelector('.garage')?.classList.toggle('race-on', tab === 'race');
    if (tab === 'race') return this.renderRaceTab(body);
    if (tab === 'type') {
      body.innerHTML = `<div class="option-list vehicles">${VEHICLES.map(
        (t) => `<button class="option ${veh.id === t.id ? 'on' : ''}" data-type="${t.id}">${carSvg({ ...car, type: t.id, livery: t.liveries.includes(car.livery) ? car.livery : t.liveries[0] }, { width: 120, number: false })}${esc(t.name)}</button>`,
      ).join('')}</div>`;
      body.querySelectorAll('[data-type]').forEach((b) => {
        b.onclick = () => {
          const t = vehicleOf({ type: b.dataset.type });
          this.editCar({ type: t.id, livery: t.liveries.includes(car.livery) ? car.livery : t.liveries[0] });
        };
      });
      return;
    }
    if (tab === 'paint') {
      body.innerHTML = swatches(CAR_COLORS, 'primary', (c) => taken.includes(c.hex.toUpperCase())) +
        `<p class="hint">Alla kör i sin egen färg. Överkryssade färger är upptagna.</p>`;
    } else if (tab === 'accent') {
      body.innerHTML = swatches(ACCENT_COLORS, 'accent');
    } else if (tab === 'helmet') {
      body.innerHTML = swatches(ACCENT_COLORS, 'helmet');
    } else if (tab === 'livery') {
      body.innerHTML = `<div class="option-list">${LIVERIES.filter((l) => veh.liveries.includes(l.id)).map(
        (l) => `<button class="option ${car.livery === l.id ? 'on' : ''}" data-v="${l.id}">${carSvg({ ...car, livery: l.id }, { width: 120, number: false })}${esc(l.name)}</button>`,
      ).join('')}</div>`;
    } else if (tab === 'tyre') {
      body.innerHTML = `<div class="option-list">${TYRES.map(
        (t) => `<button class="option ${car.tyre === t.id ? 'on' : ''}" data-v="${t.id}"><span class="tyre-dot" style="--tc:${t.hex}"></span>${esc(t.name)}</button>`,
      ).join('')}</div>`;
    } else if (tab === 'number') {
      body.innerHTML = `
        <div class="number-picker">
          <button class="btn ghost" data-d="-1" aria-label="Lägre nummer">−</button>
          <output>${car.number}</output>
          <button class="btn ghost" data-d="1" aria-label="Högre nummer">+</button>
        </div>
        <div class="number-picker">
          <button class="btn ghost small" data-d="-10">−10</button>
          <button class="btn ghost small" data-d="10">+10</button>
        </div>`;
    }
    const key = { paint: 'primary', accent: 'accent', helmet: 'helmet', livery: 'livery', tyre: 'tyre' }[tab];
    body.querySelectorAll('[data-v]').forEach((b) => {
      b.onclick = () => this.editCar({ [key]: b.dataset.v });
    });
    body.querySelectorAll('[data-d]').forEach((b) => {
      b.onclick = () => this.editCar({ number: (car.number + Number(b.dataset.d) + 100) % 100 });
    });
  }

  /** Demo: bots, their level, the world and the game mode. */
  renderRaceTab(body) {
    // Don't rebuild the form under someone typing their name.
    if (body.contains(document.activeElement) && document.activeElement.matches('input')) return;
    const v = this.view;
    const { bots, maxBots, level, levels } = v.demo;
    const select = (cls, options, value) =>
      `<select class="${cls}">${options.map((o) => `<option value="${esc(o.id)}" ${String(o.id) === String(value) ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
    const worlds = v.worlds || [];
    body.innerHTML = `
      <div class="race-settings">
        <label class="wide">Ditt namn <input class="name-input" maxlength="12" autocomplete="nickname" enterkeyhint="done" value="${esc(this.me?.name || this.name)}"></label>
        <label>Botar ${select('bots', Array.from({ length: maxBots }, (_, i) => ({ id: i + 1, name: String(i + 1) })), bots)}</label>
        <label>Nivå ${select('level', levels, level)}</label>
        ${worlds.length > 1 ? `<label>Bana ${select('world', worlds, v.world)}</label>` : ''}
        <label class="${worlds.length > 1 ? '' : 'wide'}">Lopp <select class="mode">${modeOptions(v)}</select></label>
      </div>
      <p class="hint">${v.loading ? 'Laddar banan…' : modeHint(v)}</p>`;
    const name = body.querySelector('.name-input');
    const rename = () => {
      const value = name.value.trim().slice(0, 12);
      if (!value || value === this.me?.name) return;
      this.name = value;
      device.set('rallyparty-name', value);
      this.send({ t: 'name', value });
    };
    name.onchange = rename;
    name.onkeydown = (e) => e.key === 'Enter' && name.blur();
    body.querySelector('.bots').onchange = (e) => this.send({ t: 'bots', value: Number(e.target.value) });
    body.querySelector('.level').onchange = (e) => this.send({ t: 'level', value: e.target.value });
    body.querySelector('.mode').onchange = (e) => this.send({ t: 'mode', value: e.target.value });
    const world = body.querySelector('.world');
    if (world) world.onchange = () => this.send({ t: 'world', value: world.value });
  }

  editCar(change) {
    this.draft = { ...this.draft, ...change };
    device.set('rallyparty-car', JSON.stringify(this.draft));
    vibrate(10);
    this.renderGaragePreview();
    this.renderGarageTabs();
    this.renderGarageBody();
    this.pendingUntil = Date.now() + 1500;
    clearTimeout(this.carTimer);
    this.carTimer = setTimeout(() => this.sendCar(), 150);
  }

  /** Show the host what was just changed on the car (at the latest when the race starts). */
  sendCar() {
    if (!this.carTimer) return;
    clearTimeout(this.carTimer);
    this.carTimer = 0;
    this.send({ t: 'car', car: this.draft });
  }

  screen_wait(v) {
    if (v.react || v.predict) return this.spectate(v);
    this.main.innerHTML = `
      <div class="screen center wait-screen" style="--accent:${v.color ? onDark(v.color) : 'var(--ivory)'}">
        ${avatar(this.me, 200)}
        <h2>${esc(v.title || 'Vänta lite')}</h2>
        ${annaSays(this.demo ? (v.text || '').replace(/storskärmen/i, 'loppet') || 'Titta på loppet!' : v.text || 'Titta på storskärmen!')}
        ${v.timer ? `<div class="timer"><i style="animation-duration:${v.timer}s"></i></div>` : ''}
      </div>`;
  }

  /**
   * Someone else's turn: bet on the pit wall (C2) and react (C1). Reactions go to the
   * big screen, one every few seconds.
   */
  spectate(v) {
    const pr = v.predict;
    // Other drivers' bets only move the numbers: patch them, so a tap in progress isn't lost.
    const card = this.main.querySelector('.predict');
    if (pr && card && card.dataset.key === this.predictKey(pr)) return this.paintPredict(pr);
    let html = '';
    if (pr) {
      const free = pr.coins <= 0 && pr.pick == null;
      const sel = this.stakeFor(pr);
      const closed = pr.locked || pr.pick != null;
      html = `
        <div class="predict ${pr.locked ? 'locked' : ''}" data-key="${esc(this.predictKey(pr))}">
          <div class="predict-q"><span class="kicker">Vadslagning</span>${esc(pr.q)}</div>
          ${
            pr.pick != null || pr.locked
              ? ''
              : free
                ? `<div class="stakes free">Inga mynt att satsa? Gissa gratis och vinn ${pr.prize} ${icons.coin}</div>`
                : `<div class="stakes"><span>Satsa</span>${pr.stakes
                    .map((n) => `<button class="stake ${n === sel ? 'on' : ''}" data-s="${n}" ${n > pr.coins ? 'disabled' : ''}>${n}</button>`)
                    .join('')}</div>`
          }
          <div class="predict-opts">${pr.options
            .map(
              (o) =>
                `<button class="popt ${pr.pick === o.value ? 'on' : ''} ${pr.truth == null ? '' : o.value === pr.truth ? 'right' : 'wrong'}" data-v="${esc(o.value)}" ${closed ? 'disabled' : ''}>${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}<em>${o.pot} ${icons.coin}</em></button>`,
            )
            .join('')}</div>
          ${!pr.locked && pr.left > 0 ? `<div class="timer"><i style="animation-duration:${pr.seconds}s;animation-delay:-${Math.max(0, pr.seconds - pr.left).toFixed(2)}s"></i></div>` : ''}
          <div class="predict-status"></div>
        </div>`;
    }
    this.main.innerHTML = `
      <div class="screen spectate" style="--accent:${v.color ? onDark(v.color) : 'var(--ivory)'}">
        <h2>${esc(v.title || 'Vänta lite')}</h2>
        ${html || annaSays(this.demo ? 'Titta på loppet!' : v.text || 'Titta på storskärmen!')}
        ${v.react ? REACT_BAR : ''}
      </div>`;
    if (pr) {
      this.paintPredict(pr);
      if (pr.result === 'right' && pr.won) vibrate([30, 40, 30, 40, 80]);
    }
    this.main.querySelectorAll('.stake').forEach((b) => {
      b.onclick = () => {
        if (b.disabled) return;
        vibrate(10);
        this.betStake = Number(b.dataset.s);
        this.main.querySelectorAll('.stake').forEach((x) => x.classList.toggle('on', x === b));
      };
    });
    this.main.querySelectorAll('.popt').forEach((b) => {
      b.onclick = () => {
        if (b.disabled) return;
        vibrate(15);
        this.main.querySelectorAll('.popt, .stake').forEach((x) => {
          x.classList.toggle('on', x === b || (x.classList.contains('stake') && x.classList.contains('on')));
          x.disabled = true;
        });
        const now = this.view?.predict || pr;
        const stake = now.coins <= 0 ? 0 : this.stakeFor(now);
        this.send({ t: 'poll', id: pr.id, value: { pick: b.dataset.v, stake } });
      };
    });
    this.bindReactions();
  }

  /** What changes the bet card's layout (anything else is patched in place). */
  predictKey(pr) {
    return [pr.id, pr.locked, pr.result, pr.pick, pr.coins > 0].join('|');
  }

  /** The stake to bet: the last one picked, or the biggest you can afford below it. */
  stakeFor(pr) {
    const want = this.betStake ?? pr.stakes[1] ?? pr.stakes[0];
    return pr.stakes.filter((n) => n <= Math.max(pr.coins, pr.stakes[0]) && n <= want).pop() ?? pr.stakes[0];
  }

  /** The live numbers on the bet card: the pot on each answer, and the status line. */
  paintPredict(pr) {
    const card = this.main.querySelector('.predict');
    if (!card) return;
    pr.options.forEach((o, i) => {
      const em = card.querySelectorAll('.popt em')[i];
      if (em) em.innerHTML = `${o.pot} ${icons.coin}`;
    });
    const label = pr.options.find((o) => o.value === pr.pick)?.label || '';
    const bet = pr.stake ? `${pr.stake} ${icons.coin} på ”${esc(label)}”` : `”${esc(label)}”`;
    const pot = `Pott ${pr.pot} ${icons.coin}`;
    card.querySelector('.predict-status').innerHTML =
      pr.result === 'right'
        ? `<b class="pr-ok">Du hade rätt! +${pr.won} ${icons.coin}</b>`
        : pr.result === 'wrong'
          ? `<b class="pr-no">${pr.stake ? `Du förlorade ${pr.stake} ${icons.coin}` : 'Inte den här gången'}</b>${pr.rolledOver ? `<small> · ${pr.rolledOver} ligger kvar i potten</small>` : ''}`
          : pr.result === 'none'
            ? `<b class="pr-no">Ingen insats</b>${pr.rolledOver ? `<small> · ${pr.rolledOver} ligger kvar i potten</small>` : ''}`
            : pr.locked
              ? pr.pick != null
                ? `<b>Låst: ${bet}</b><small> · ${pot}</small>`
                : `<b class="pr-no">Inga fler insatser</b><small> · ${pot}</small>`
              : pr.pick != null
                ? `<b>${pr.stake ? 'Insats' : 'Gissning'}: ${bet}</b><small> · ${pot}</small>`
                : `<small>${pot}${pr.rollover ? ` (${pr.rollover} från förra gången)` : ''} · delas av dem som har rätt</small>`;
  }

  /** The minigame party, while they choose the next one: how it is going for you. */
  screen_arcade(v) {
    if (v.list) return this.chooseMinigame(v);
    this.main.innerHTML = `
      <div class="screen spectate arcade" style="--accent:${onDark(this.me.color)}">
        <div class="kicker">Minispelsfest${v.games ? ` · ${count(v.games, 'spelat', 'spelade')}` : ''}</div>
        ${
          v.games
            ? `<div class="ar-standing">
          <div><b>${nth(v.place + 1)}</b><span>plats av ${v.of}</span></div>
          <div><b>${v.points}</b><span>poäng</span></div>
          <span class="medals">${medals(v.places)}</span>
        </div>
        ${v.gap ? `<p class="ar-gap">${esc(v.gap)}</p>` : ''}`
            : `<div class="big-avatar">${avatar(this.me, 200)}</div>`
        }
        ${annaSays(`Ni väljer ${v.games ? 'nästa minispel' : 'minispel'} på storskärmen. Ropa vad du vill spela!`)}
        ${REACT_BAR}
      </div>`;
    this.bindReactions();
  }

  /** The demo's big screen is a small one, so there the minigames are chosen here. */
  chooseMinigame(v) {
    this.main.innerHTML = `
      <div class="screen ar-choose">
        <div class="ar-top"><b>Välj ${v.games ? 'nästa' : 'ett'} minispel</b><button class="btn ghost small ar-end">Avsluta</button></div>
        <div class="ar-list">
          <button class="ar-opt any" data-id="any">${die}<b>Slumpa</b><small>Anna väljer åt dig</small></button>
          ${v.list.map((m) => `<button class="ar-opt ${m.times ? 'played' : ''}" data-id="${esc(m.id)}"><img src="${esc(m.picture)}" alt="" draggable="false"><b>${esc(m.name)}</b>${stamp(m.times)}</button>`).join('')}
        </div>
      </div>`;
    const list = this.main.querySelector('.ar-list');
    list.scrollTop = this.listAt || 0;
    list.onscroll = () => (this.listAt = list.scrollTop);
    list.onclick = (e) => {
      const b = e.target.closest('.ar-opt');
      if (!b || this.main.querySelector('.ar-opt.on')) return;
      vibrate(20);
      b.classList.add('on');
      setTimeout(() => b.classList.remove('on'), 1500); // (nothing came of it? then they can try again)
      this.send({ t: 'pick', id: b.dataset.id });
    };
    // (one slip of the thumb must not end it all)
    const end = this.main.querySelector('.ar-end');
    let sure = !v.games;
    end.onclick = () => {
      if (sure) return this.send({ t: 'pick', id: 'end' });
      sure = true;
      const label = end.textContent;
      end.textContent = 'Säker?';
      setTimeout(() => {
        sure = false;
        end.textContent = label;
      }, 3000);
    };
  }

  bindReactions() {
    const bar = this.main.querySelector('.react-bar');
    if (!bar) return;
    const cooling = () => performance.now() < (this.reactUntil || 0);
    const paint = () => {
      bar.classList.toggle('cooling', cooling());
      bar.style.setProperty('--cool', `${REACT_COOLDOWN}s`);
    };
    paint();
    if (cooling()) setTimeout(() => bar.isConnected && bar.classList.remove('cooling'), this.reactUntil - performance.now());
    bar.querySelectorAll('.react-btn').forEach((b) => {
      b.onclick = () => {
        if (cooling()) return;
        vibrate(20);
        this.reactUntil = performance.now() + REACT_COOLDOWN * 1000;
        this.send({ t: 'emote', r: b.dataset.r });
        b.classList.remove('pop');
        void b.offsetWidth;
        b.classList.add('pop');
        bar.classList.remove('cooling');
        void bar.offsetWidth;
        paint();
        setTimeout(() => bar.isConnected && bar.classList.remove('cooling'), REACT_COOLDOWN * 1000);
      };
    });
  }

  /** Anna's quiz (B1): four answers, the fastest right one wins. */
  screen_quiz(v) {
    vibrate([40, 30, 40]);
    this.main.innerHTML = `
      <div class="screen quiz-screen">
        <div class="kicker">Annas frågesport · ${esc(v.cat)}</div>
        <h2>${esc(v.text)}</h2>
        <div class="quiz-answers">${v.options
          .map((o, i) => `<button class="qa" data-i="${i}"><b>${'ABCD'[i]}</b><span>${esc(o)}</span></button>`)
          .join('')}</div>
        <div class="timer"><i style="animation-duration:${v.seconds}s"></i></div>
      </div>`;
    this.main.querySelectorAll('.qa').forEach((b) => {
      b.onclick = () => {
        vibrate(20);
        this.main.querySelectorAll('.qa').forEach((x) => {
          x.disabled = true;
          x.classList.toggle('on', x === b);
        });
        this.send({ t: 'poll', id: v.id, value: Number(b.dataset.i) });
      };
    });
  }

  /** The minigame vote (D1): pick one of two. */
  screen_vote(v) {
    vibrate(30);
    this.main.innerHTML = `
      <div class="screen vote-screen">
        <div class="kicker">Rösta på nästa minispel</div>
        <div class="vote-opts">${v.options
          .map((o) => `<button class="vopt" data-v="${o.value}"><b>${esc(o.name)}</b><small>${esc(o.tease)}</small></button>`)
          .join('')}</div>
        <div class="timer"><i style="animation-duration:${v.seconds}s"></i></div>
      </div>`;
    this.main.querySelectorAll('.vopt').forEach((b) => {
      b.onclick = () => {
        vibrate(20);
        this.main.querySelectorAll('.vopt').forEach((x) => {
          x.classList.toggle('on', x === b);
          x.disabled = true;
        });
        this.send({ t: 'poll', id: v.id, value: Number(b.dataset.v) });
      };
    });
  }

  /** The pit-lane shop (B2): buy one team radio card, or drive on. */
  screen_shop(v) {
    vibrate(30);
    this.main.innerHTML = `
      <div class="screen shop-screen">
        <div class="kicker">Depåbutiken · du har ${v.coins} ${icons.coin}</div>
        <h2>Teamradiokort</h2>
        <div class="shop-items">${v.items
          .map(
            (it) => `<button class="shop-item" data-id="${it.id}" ${it.afford ? '' : 'disabled'}>
              ${itemCard(it)}<span class="price">${it.price} ${icons.coin}</span></button>`,
          )
          .join('')}</div>
        <p class="muted small">Du kan ha ett kort i taget. Spela det innan du slår.</p>
        <button class="btn ghost big skip">Tittar bara</button>
      </div>`;
    const buy = (value) => {
      this.main.querySelectorAll('button').forEach((x) => (x.disabled = true));
      this.send({ t: 'act', kind: 'shop', value });
    };
    this.main.querySelectorAll('.shop-item').forEach((b) => (b.onclick = () => buy(b.dataset.id)));
    this.main.querySelector('.skip').onclick = () => buy(null);
  }

  screen_roll(v) {
    vibrate([60, 40, 60]);
    this.main.innerHTML = `
      <div class="screen center ${v.item ? 'roll-with-item' : ''}">
        <div class="kicker">Banan är din</div>
        <h2>Din tur!</h2>
        <button class="roll-btn"><span class="die">${'<i></i>'.repeat(9)}</span>SLÅ</button>
        ${v.item ? `<button class="use-item">${itemCard(v.item)}<span class="use">Spela kortet</span></button>` : '<p class="muted">Tryck för att slå tärningen</p>'}
      </div>`;
    const use = this.main.querySelector('.use-item');
    if (use)
      use.onclick = () => {
        use.disabled = true;
        this.main.querySelector('.roll-btn').disabled = true;
        vibrate(30);
        this.send({ t: 'act', kind: 'item' });
      };
    const btn = this.main.querySelector('.roll-btn');
    btn.onpointerdown = (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true;
      if (use) use.disabled = true;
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
        ${v.text ? `<p class="muted">${esc(v.text)}</p>` : ''}
        <div class="choices">${v.options.map((o) => `<button class="btn big choice" style="--c:${o.color};--ink:${inkOn(o.color)}" data-v="${o.value}">${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('')}</div>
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
          <button class="btn gold big yes">${esc(v.yes || 'Ja')}</button>
          <button class="btn big ghost no">${esc(v.no || 'Nej')}</button>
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
        <div class="mg-intro-text">
          <div class="kicker">Minispel</div>
          <h2>${esc(v.name)}</h2>
          ${v.practice ? '<p class="practice-note">Ett nytt! Först ett övningsvarv, där inget räknas.</p>' : ''}
          ${this.demo ? '' : annaSays(v.howTo, { pose: 'present', width: 78 })}
          <p class="controls-hint">${esc(v.controls)}</p>
        </div>
        <button class="btn gold big ready-btn" ${v.ready ? 'disabled' : ''}>${v.ready ? 'Redo' : 'Jag är redo!'}</button>
      </div>`;
    const btn = this.main.querySelector('.ready-btn');
    btn.onclick = () => {
      btn.disabled = true;
      btn.textContent = 'Redo';
      this.send({ t: 'ready' });
    };
  }

  screen_mg(v) {
    if (v.controls === 'joystick' || v.controls === 'joystick-jump') return this.mgJoystick(v);
    if (v.controls === 'mash') return this.mgMash(v);
    if (v.controls === 'lights') return this.mgLights(v);
    if (pads[v.controls]) return pads[v.controls].render(this, v);
  }

  mgJoystick(v) {
    const jump = v.controls === 'joystick-jump';
    this.main.innerHTML = `
      <div class="screen mg-pad ${jump ? 'with-jump' : ''}">
        <div class="mg-title">${esc(v.name)}</div>
        <div class="pad-text">${esc(v.text || '')}</div>
        <div class="stick-area"></div>
        ${jump ? `<button class="jump-btn ${v.btn ? 'labelled' : ''}"><i class="jump-cool"></i>${v.btn ? `<span>${esc(v.btn)}</span>` : 'A<small>hopp</small>'}</button>` : ''}
      </div>`;
    const send = throttle((x, y) => this.send({ t: 'joy', x: +x.toFixed(2), y: +y.toFixed(2) }), 50);
    createJoystick(this.main.querySelector('.stick-area'), send);
    const jb = this.main.querySelector('.jump-btn');
    if (jb) {
      jb.onpointerdown = (e) => {
        e.preventDefault();
        const cool = this.view?.cool || 0;
        if (cool && performance.now() < (this.coolUntil || 0)) return;
        jb.classList.add('down');
        vibrate(15);
        this.send({ t: 'btn', b: 'a', down: true });
        if (cool) {
          // Show the cooldown sweeping round the button; the host enforces it too.
          this.coolUntil = performance.now() + cool * 1000;
          jb.style.setProperty('--cool', `${cool}s`);
          jb.classList.remove('cooling');
          void jb.offsetWidth;
          jb.classList.add('cooling');
        }
      };
      const up = () => jb.classList.remove('down');
      jb.onpointerup = up;
      jb.onpointercancel = up;
    }
  }

  updateJoystick(v) {
    const t = this.main.querySelector('.pad-text');
    if (t && t.textContent !== (v.text || '')) t.textContent = v.text || '';
  }

  /** Drag Race: a rev counter over one big button. The needle runs here, the same way as on the host. */
  mgMash(v) {
    const { gold } = v.gauge;
    const arc = (k0, k1) => {
      const at = (k) => [100 - Math.cos(k * Math.PI) * 82, 96 - Math.sin(k * Math.PI) * 82].map((x) => x.toFixed(1)).join(' ');
      return `M${at(k0)}A82 82 0 0 1 ${at(k1)}`;
    };
    this.main.innerHTML = `
      <div class="screen mg-pad mash-pad">
        <div class="mg-title">${esc(v.name)}</div>
        <div class="rev">
          <svg viewBox="0 0 200 108" aria-hidden="true">
            <path class="rev-cool" d="${arc(0, gold[0] - 0.008)}"/><path class="rev-gold" d="${arc(gold[0] + 0.008, gold[1] - 0.008)}"/><path class="rev-hot" d="${arc(gold[1] + 0.008, 1)}"/>
            <g class="rev-needle"><path d="M100 96L22 96" /></g><circle cx="100" cy="96" r="9"/>
          </svg>
        </div>
        <div class="pad-text"></div>
        <button class="mash-btn"><span>TRYCK!</span><i></i></button>
      </div>`;
    const pad = this.main.querySelector('.mash-pad');
    const btn = pad.querySelector('.mash-btn');
    const needle = pad.querySelector('.rev-needle');
    const st = (this.mash = { heat: 0, until: 0, stalls: v.stalls || 0 });
    let pending = 0;
    let last = performance.now();
    clearInterval(this.mashTimer);
    this.mashTimer = setInterval(() => {
      if (!document.body.contains(btn)) return clearInterval(this.mashTimer);
      if (pending) this.send({ t: 'tap', n: pending });
      pending = 0;
    }, 60);
    const draw = (now) => {
      if (!document.body.contains(btn)) return;
      requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const g = this.view?.gauge || v.gauge;
      const cooling = now < st.until;
      st.heat = cooling ? Math.max(0.2, st.heat - dt * 0.6) : st.heat * Math.exp(-g.cool * dt);
      const shake = st.heat > g.gold[1] ? (Math.random() - 0.5) * 5 : 0;
      needle.setAttribute('transform', `rotate(${(Math.min(1, st.heat) * 180 + shake).toFixed(1)} 100 96)`);
      pad.dataset.zone = cooling ? 'stalled' : st.heat > g.gold[1] ? 'hot' : st.heat > g.gold[0] ? 'gold' : 'cool';
    };
    requestAnimationFrame(draw);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.view?.done || performance.now() < st.until) return;
      pending++;
      st.heat = Math.min(1.06, st.heat + v.gauge.add);
      btn.classList.remove('bump');
      void btn.offsetWidth;
      btn.classList.add('bump');
    });
    this.updateMash(v);
  }

  updateMash(v) {
    const pad = this.main.querySelector('.mash-pad');
    if (!pad) return;
    pad.querySelector('.pad-text').textContent = v.text || '';
    pad.classList.toggle('done', !!v.done);
    pad.querySelector('.mash-btn span').textContent = v.done ? 'I mål!' : 'TRYCK!';
    // the host says when it blows
    if ((v.stalls || 0) > this.mash.stalls) {
      this.mash.stalls = v.stalls;
      this.mash.until = performance.now() + v.gauge.stall * 1000;
      const btn = pad.querySelector('.mash-btn');
      btn.style.setProperty('--cool', `${v.gauge.stall}s`);
      btn.classList.remove('cooling');
      void btn.offsetWidth;
      btn.classList.add('cooling');
    }
  }

  /** Lights Out: mirrors the five start lights; tap when they all go out. */
  mgLights(v) {
    this.main.innerHTML = `
      <div class="screen qd">
        <div class="qd-lights">${'<i></i>'.repeat(5)}</div>
        <div class="qd-text"></div>
        <p class="qd-sub muted"></p>
      </div>`;
    const el = this.main.querySelector('.qd');
    el.onpointerdown = (e) => {
      e.preventDefault();
      const st = this.lightsState;
      if (!st || st.sent) return;
      if (st.phase === 'wait') {
        st.sent = true;
        this.send({ t: 'react', early: true });
        this.showLightsResult('Tjuvstart!');
      } else if (st.phase === 'go') {
        st.sent = true;
        const ms = Math.round(performance.now() - st.goTime);
        this.send({ t: 'react', ms });
        this.showLightsResult(`${ms} ms`);
      }
    };
    this.lightsState = null;
    this.updateLights(v);
  }

  updateLights(v) {
    const el = this.main.querySelector('.qd');
    if (!el) return;
    const prev = this.lightsState;
    const samePhase = prev && prev.phase === v.phase;
    // A new 'wait' after a result means a new start: reset.
    this.lightsState = samePhase ? { ...prev, phase: v.phase } : { phase: v.phase, sent: false, goTime: performance.now() };
    const cls = { idle: 'qd-idle', wait: 'qd-wait', go: 'qd-go', result: 'qd-result' }[v.phase] || 'qd-idle';
    el.className = 'screen qd ' + cls;
    el.querySelectorAll('.qd-lights i').forEach((l, i) => l.classList.toggle('on', v.phase === 'wait' && i < (v.lights || 0)));
    el.querySelector('.qd-text').textContent = v.text || '';
    el.querySelector('.qd-sub').textContent = v.phase === 'wait' ? 'Tryck inte förrän de släcks!' : v.phase === 'go' ? 'TRYCK NU!' : '';
    if (v.phase === 'go' && !samePhase) vibrate(80);
  }

  showLightsResult(text) {
    const el = this.main.querySelector('.qd');
    el.className = 'screen qd qd-result';
    el.querySelectorAll('.qd-lights i').forEach((l) => l.classList.remove('on'));
    el.querySelector('.qd-text').textContent = text;
    el.querySelector('.qd-sub').textContent = '';
  }

  screen_results(v) {
    if (v.prize) vibrate([50, 30, 50]);
    this.main.innerHTML = `
      <div class="screen center">
        <h2>${esc(v.title)}</h2>
        <p class="muted">${esc(v.text)}</p>
        ${v.prize ? `<div class="prize">+${v.prize} ${v.unit ? `<small>${esc(v.unit)}</small>` : icons.coin}</div>` : ''}
        ${v.anna ? annaSays(v.anna, v.won ? { pose: 'cheer', width: 74 } : {}) : ''}
      </div>`;
  }

  screen_gameover(v) {
    // (the demo: the first of the two is what they would most likely want now)
    const back = `<button class="btn big again ${v.party ? 'ghost' : 'gold'}">Till garaget</button>`;
    const play = `<button class="btn big games ${v.party ? 'gold' : ''}">${v.party ? 'Fler minispel' : 'Spela minispel'}</button>`;
    this.main.innerHTML = `
      <div class="screen center">
        ${v.place === 0 ? `<div class="kicker">${icons.trophy} ${esc(v.crown || 'Världsmästare')}</div>` : ''}
        <div class="big-avatar ${v.place === 0 ? 'winner' : ''}">${avatar(this.me, 220)}</div>
        <h2>${esc(v.title)}</h2>
        <p class="muted">${esc(v.text)}</p>
        ${annaSays(v.place === 0 ? 'Grattis, mästare! Jag visste att du skulle klara det.' : 'Bra kört! Vi ses på startplattan nästa gång.', v.place === 0 ? { pose: 'cheer', width: 74 } : {})}
        ${v.report && !this.demo ? '<button class="btn ghost big save-report">Spara rapporten</button>' : ''}
        ${
          v.vip
            ? `<div class="over-actions">${v.party ? play + back : back + play}</div>`
            : `<p class="muted">${v.party ? 'Fler minispel' : 'Kör igen, eller spela minispel'}? Välj på storskärmen.</p>`
        }
      </div>`;
    const again = this.main.querySelector('.again');
    if (again) again.onclick = () => this.send({ t: 'start' });
    const games = this.main.querySelector('.games');
    if (games) games.onclick = () => this.send({ t: 'start', arcade: true });
    const save = this.main.querySelector('.save-report');
    if (save) {
      // It is drawn ahead: some phones open their share sheet only right after a tap.
      const key = JSON.stringify(v.report);
      if (this.report?.key !== key) this.report = { key, file: null };
      const { report } = this;
      const draw = () => (report.file ||= raceReportFile(v.report).catch(() => (report.file = null)));
      setTimeout(draw, 2500);
      save.onclick = async () => {
        save.disabled = true;
        save.textContent = 'Ritar…';
        const how = await draw().then(saveRaceReport).catch(() => 'failed');
        save.textContent = { failed: 'Gick inte att spara', shared: 'Delad!', downloaded: 'Sparad!' }[how] || 'Spara rapporten';
        setTimeout(() => {
          if (!save.isConnected) return;
          save.disabled = false;
          save.textContent = 'Spara rapporten';
        }, 2500);
      };
    }
  }
}

/** The game modes (F1) as select options, with a star on Anna's pick (modeHint says why). */
function modeOptions(v) {
  return (v.modes || [])
    .map((m) => `<option value="${esc(m.id)}" ${m.id === v.mode ? 'selected' : ''}>${esc(m.name)}${m.pick ? ' ★' : ''}</option>`)
    .join('');
}

function modeHint(v) {
  const m = (v.modes || []).find((x) => x.id === v.mode);
  const pick = (v.modes || []).find((x) => x.pick);
  if (!m) return 'Flest pokaler efter sista rundan vinner.';
  const star = !pick ? '' : pick.id === m.id ? ' ★ Annas val.' : ` ★ Annas val: ${pick.name}.`;
  if (m.rush) return `${m.blurb[0].toUpperCase()}${m.blurb.slice(1)}. Flest poäng vinner.${star}`;
  return `${m.blurb}, ungefär ${m.minutes} minuter. Flest pokaler vinner.${star}`;
}
