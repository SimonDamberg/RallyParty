// The single-device demo (?demo): the big screen and your controller side by side on one
// phone or laptop, against bot drivers. Each half is the real page in its own frame (so
// both lay out exactly as they would on a TV and on a phone) and they talk over the
// same-browser "local" transport. The host frame is drawn at a virtual size and scaled
// down to fit, so its HUD keeps a big-screen layout even on a small phone.
import { randomRoomCode } from '../net/transport.js';
import { annaSvg } from '../shared/annaSvg.js';

/** The host frame is never laid out narrower than this; smaller screens scale it down. */
const HOST_MIN_WIDTH = 640;
const PASS = ['world', 'look', 'rounds', 'mode', 'speed', 'mg', 'rush', 'fx', 'bots', 'level'];

export function startDemo(app, params) {
  document.body.className = 'demo-mode';
  document.title = 'RallyParty – provkörning';
  document.documentElement.style.overscrollBehavior = 'none';
  // The room lives as long as this tab: a reload (or a phone that threw the tab away) opens the
  // same room again, so the race picks up where it was (host/resume.js).
  let code = null;
  try {
    code = sessionStorage.getItem('rallyparty-demo-room');
  } catch {}
  if (!/^[A-Z]{4}$/.test(code || '')) {
    code = randomRoomCode();
    try {
      sessionStorage.setItem('rallyparty-demo-room', code);
    } catch {}
  }
  const pass = PASS.filter((k) => params.has(k))
    .map((k) => `&${k}=${encodeURIComponent(params.get(k))}`)
    .join('');
  const canFullscreen = !!document.documentElement.requestFullscreen;
  app.innerHTML = `
    <div class="demo" data-size="garage">
      <div class="demo-screen">
        <iframe class="demo-host" title="Storskärmen" allow="autoplay; fullscreen; screen-wake-lock" src="?host&net=local&demo&code=${code}${pass}"></iframe>
        <div class="demo-tools">
          <button class="demo-tool pause" hidden aria-label="Pausa" title="Pausa loppet"><svg viewBox="0 0 24 24"><path class="bars" d="M8 5v14M16 5v14"/><path class="play" d="M7 4.5v15l12-7.5z"/></svg></button>
          <button class="demo-tool music" aria-label="Stäng av musiken" title="Musik av/på"><svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path class="cross" d="M3 3l18 18"/></svg></button>
          <button class="demo-tool sound" aria-label="Stäng av ljudet" title="Ljud av/på"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path class="wave" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/><path class="cross" d="M16 9l6 6M22 9l-6 6"/></svg></button>
          ${canFullscreen ? '<button class="demo-tool fs" aria-label="Helskärm" title="Helskärm"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>' : ''}
          <a class="demo-tool" href="./" aria-label="Avsluta provkörningen" title="Avsluta provkörningen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></a>
        </div>
      </div>
      <div class="demo-pad">
        <iframe class="demo-phone" title="Din kontroll" allow="autoplay; screen-wake-lock"></iframe>
      </div>
      <div class="demo-loading">
        <div class="demo-loading-card">
          ${annaSvg({ pose: 'wave', width: 120, talking: true })}
          <span class="wordmark"><i></i>RALLY<b>PARTY</b></span>
          <p>Boten Anna gör i ordning startplattan…</p>
          <div class="demo-dots"><i></i><i></i><i></i></div>
          <p class="muted small">Provkörning mot botar på den här enheten</p>
        </div>
      </div>
    </div>`;
  const root = app.querySelector('.demo');
  const screen = root.querySelector('.demo-screen');
  const host = root.querySelector('.demo-host');
  const pad = root.querySelector('.demo-phone');
  const loading = root.querySelector('.demo-loading');

  // Draw the host frame at a virtual size no narrower than HOST_MIN_WIDTH, scaled to fit.
  const fit = () => {
    const w = screen.clientWidth;
    const h = screen.clientHeight;
    if (!w || !h) return;
    const s = Math.min(1, w / HOST_MIN_WIDTH);
    host.style.width = `${Math.round(w / s)}px`;
    host.style.height = `${Math.round(h / s)}px`;
    host.style.transform = s < 1 ? `scale(${s})` : '';
  };
  new ResizeObserver(fit).observe(screen);
  fit();

  let padLoaded = false;
  const hideLoading = () => {
    loading.classList.add('gone');
    setTimeout(() => loading.remove(), 400);
  };
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data?.rally) return;
    const m = e.data;
    if (m.rally === 'host-ready' && !padLoaded) {
      padLoaded = true;
      pad.src = `?room=${code}&net=local&demo`;
      setTimeout(hideLoading, 6000); // in case the controller never reports in
    } else if (m.rally === 'pad') {
      if (root.dataset.size !== m.size) root.dataset.size = m.size;
      if (loading.isConnected) hideLoading();
    } else if (m.rally === 'pause') {
      pauseBtn.hidden = !m.can;
      pauseBtn.classList.toggle('on', !!m.on);
      pauseBtn.setAttribute('aria-label', m.on ? 'Fortsätt' : 'Pausa');
    }
  });

  // Red flag: the screen's game freezes (and the controller waits) until the button is tapped again.
  const pauseBtn = root.querySelector('.demo-tool.pause');
  pauseBtn.addEventListener('click', () => {
    try {
      host.contentWindow?.__rally?.togglePause();
    } catch {}
  });

  // Sound plays through one AudioContext the controller frame starts (see controller.js):
  // muting suspends it. The choice is remembered.
  const soundBtn = root.querySelector('.demo-tool.sound');
  const setMuted = (muted) => {
    window.__rallyMuted = muted;
    soundBtn.classList.toggle('off', muted);
    soundBtn.setAttribute('aria-label', muted ? 'Sätt på ljudet' : 'Stäng av ljudet');
    const ctx = window.__rallyAudio;
    if (ctx) muted ? ctx.suspend() : ctx.resume();
    try {
      localStorage.setItem('rallyparty-muted', muted ? '1' : '');
    } catch {}
  };
  let startMuted = false;
  try {
    startMuted = !!localStorage.getItem('rallyparty-muted');
  } catch {}
  setMuted(startMuted);
  soundBtn.addEventListener('click', () => setMuted(!window.__rallyMuted));

  // Music has its own switch (the effects keep playing). The host frame's music module
  // reads the flag when it starts and is told about changes directly.
  const musicBtn = root.querySelector('.demo-tool.music');
  const setMusic = (on) => {
    window.__rallyMusicOff = !on;
    musicBtn.classList.toggle('off', !on);
    musicBtn.setAttribute('aria-label', on ? 'Stäng av musiken' : 'Sätt på musiken');
    try {
      host.contentWindow?.__rallyMusic?.set(on);
      localStorage.setItem('rallyparty-music', on ? 'on' : 'off');
    } catch {}
  };
  let musicOn = true;
  try {
    musicOn = localStorage.getItem('rallyparty-music') !== 'off';
  } catch {}
  setMusic(musicOn);
  musicBtn.addEventListener('click', () => setMusic(!!window.__rallyMusicOff));

  root.querySelector('.demo-tool.fs')?.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  // Keep the phone awake while racing, where the browser allows it.
  const wake = () => navigator.wakeLock?.request('screen').catch(() => {});
  wake();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake());
}
