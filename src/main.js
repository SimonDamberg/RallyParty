import './shared/polyfills.js';
import './styles.css';
import { keepNet } from './net/transport.js';
import { annaSvg } from './shared/annaSvg.js';
import { carSvg } from './shared/carSvg.js';
import { defaultCar } from './shared/constants.js';
import { BRAND } from './shared/palette.js';
import { tab } from './shared/store.js';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app');

/** The game paints words on signs and cars: wait for the typeface, but not for long. */
function lettersReady() {
  const fonts = ['800 40px Saira', 'italic 800 40px Saira', '700 20px Saira'].map((f) => document.fonts.load(f));
  return Promise.race([Promise.allSettled(fonts), new Promise((done) => setTimeout(done, 2500))]);
}

/** The game itself couldn't load, or start: say what may help, instead of leaving a page that waits forever. */
function couldNotStart(e, what) {
  console.error(e);
  const no3d = /webgl/i.test(e?.message || '');
  app.innerHTML = `
    <div class="demo-loading">
      <div class="demo-loading-card">
        ${annaSvg({ pose: 'wave', width: 120 })}
        <h2>${no3d ? 'Webbläsaren kan inte visa 3D' : `Kunde inte ladda ${what}`}</h2>
        <p>${no3d ? 'Slå på ”grafikacceleration” i webbläsarens inställningar (under System) och starta om den, eller prova en annan webbläsare.' : 'Är enheten uppkopplad mot internet?'}</p>
        <button class="btn gold big" onclick="location.reload()">Försök igen</button>
      </div>
    </div>`;
}

async function startHost() {
  document.body.className = params.has('demo') ? 'host-mode demo-host' : 'host-mode';
  // The 3D world takes a few seconds to load on a slow connection: show who's coming.
  app.innerHTML = `
    <div class="demo-loading">
      <div class="demo-loading-card">
        ${annaSvg({ pose: 'wave', width: 120, talking: true })}
        <span class="wordmark"><i></i>RALLY<b>PARTY</b></span>
        <p>Boten Anna gör i ordning banan…</p>
        <div class="demo-dots"><i></i><i></i><i></i></div>
      </div>
    </div>`;
  // On a TV everything grows with the window. (The race doesn't wait long for it, nor stop if it fails.)
  const grow = import('./host/scale.js').then((m) => m.growWithWindow()).catch(() => {});
  const [{ HostGame }, { loadWorld }, { loadRace }] = await Promise.all([
    import('./host/game.js'),
    import('./host/world/worlds/index.js'),
    import('./host/resume.js'),
  ]);
  // An unfinished race picks up on the map it was raced on, a reloaded lobby on the one that was picked.
  const race = loadRace({ code: params.get('code'), demo: params.has('demo') });
  const [world] = await Promise.all([loadWorld(race?.world || params.get('world') || tab.get('rallyparty-map')), lettersReady(), Promise.race([grow, new Promise((done) => setTimeout(done, 2000))])]);
  const game = new HostGame(app, world);
  await game.open();
  if (params.has('lab')) {
    // World lab (tools/worldlab): measure how the world looks from the game's cameras.
    const { WorldLab } = await import('./host/lab/lab.js');
    window.__lab = new WorldLab(game);
  }
}

/**
 * Snap a zoomed-in phone back to 1:1. The controller takes every touch for the game, so a
 * phone that got zoomed in (a double tap on the join page, an iPhone zooming to a text
 * field) could never be pinched back out. Re-setting the viewport tag makes iOS reset it.
 */
function keepUnzoomed() {
  const vv = window.visualViewport;
  const tag = document.querySelector('meta[name=viewport]');
  if (!vv || !tag) return;
  const base = 'width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover';
  let flip = false;
  const reset = () => {
    if (vv.scale <= 1.01 || document.activeElement?.matches?.('input, select, textarea')) return;
    flip = !flip;
    tag.setAttribute('content', `${base}, maximum-scale=${flip ? '1.0' : '1'}`);
  };
  vv.addEventListener('resize', reset);
  document.addEventListener('focusout', () => setTimeout(reset, 50));
  reset();
  // The second tap of a quick double tap is what zooms: cancel it and replay it as a click,
  // so fast taps on buttons still count (the game's own pads listen to pointerdown).
  let last = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const quick = e.timeStamp - last < 350;
      last = e.timeStamp;
      if (!quick || !e.cancelable || e.touches.length || e.target.closest?.('input, select, textarea, label')) return;
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    },
    { passive: false },
  );
}

async function startController(code = '') {
  const demo = params.has('demo');
  document.body.className = demo ? 'pad-mode demo-pad' : 'pad-mode';
  keepUnzoomed();
  let pad = null;
  for (let tries = 1; !pad; tries++) {
    try {
      pad = await import('./controller/controller.js');
    } catch (e) {
      // (a phone just out of a pocket may need a moment to find the Wi-Fi)
      if (tries >= 3) return couldNotStart(e, 'kontrollen');
      await new Promise((r) => setTimeout(r, 1200 * tries));
    }
  }
  new pad.Controller(app, code, { demo });
}

async function startDemoPage() {
  const { startDemo } = await import('./demo/demo.js');
  startDemo(app, params);
}

function landing() {
  document.body.className = 'landing-mode';
  const touch = matchMedia('(pointer: coarse)').matches;
  const hero = { ...defaultCar(BRAND, 0), livery: 'arrow', number: 1, tyre: 'soft' };
  app.innerHTML = `
    <div class="landing">
      <span class="wordmark"><i></i>RALLY<b>PARTY</b></span>
      <div class="landing-hero">${carSvg(hero, { width: Math.min(420, innerWidth - 48) })}</div>
      <p class="tagline">Partyspelet i racerfart. En stor skärm, och alla kör med sin egen mobil.</p>
      <div class="landing-buttons ${touch ? 'touch' : ''}">
        <a class="btn ${touch ? 'ghost' : 'gold'} big host-btn" href="?host${keepNet()}">
          Starta ett lopp <small>på datorn eller tv:n</small>
        </a>
        <a class="btn ${touch ? 'gold' : ''} big join-btn" href="?join${keepNet()}">
          Gå med i ett lopp <small>med mobilen</small>
        </a>
      </div>
      <a class="btn ghost demo-btn" href="?demo">Provkör <small>mot botar, på en enda skärm</small></a>
      <p class="muted small">2–6 förare · bygg din bil, slå tärningen, vinn minispel och samla pokaler</p>
    </div>`;
}

async function startFunLab() {
  // Fun lab (tools/funlab): headless minigame simulations with bots, no rendering.
  document.body.className = 'host-mode';
  app.innerHTML = '<p style="padding:24px">Fun lab ready.</p>';
  window.__funlab = await import('./host/lab/funlab.js');
}

async function startAnna() {
  // ?anna: the race director's 3D turntable and 2D poses
  document.body.className = 'host-mode';
  const { startAnnaViewer } = await import('./host/annaViewer.js');
  startAnnaViewer(app, params);
}

async function startStyles() {
  // ?styles: art-direction proposals on one small world (src/host/lab/styles)
  const { startStyleLab } = await import('./host/lab/styles/stylelab.js');
  startStyleLab(app, params);
}

async function startLooks() {
  // ?looks: the proposed looks for the New Year's Eve map, live (src/host/world/nye)
  const { startLooks } = await import('./host/lab/looks.js');
  startLooks(app, params);
}

if (params.has('looks')) startLooks();
else if (params.has('styles')) startStyles();
else if (params.has('funlab')) startFunLab();
else if (params.has('anna')) startAnna();
else if (params.has('room')) startController(params.get('room'));
else if (params.has('join')) startController('');
else if (params.has('host')) startHost().catch((e) => couldNotStart(e, 'loppet'));
else if (params.has('demo')) startDemoPage();
else landing();
