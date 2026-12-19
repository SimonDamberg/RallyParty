import './styles.css';
import { netMode } from './net/transport.js';
import { carSvg } from './shared/carSvg.js';
import { defaultCar } from './shared/constants.js';
import { BRAND } from './shared/palette.js';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app');
const keepNet = netMode() === 'local' ? '&net=local' : '';

async function startHost() {
  document.body.className = params.has('demo') ? 'host-mode demo-host' : 'host-mode';
  const [{ HostGame }, { preloadVehicles }, { loadWorld }] = await Promise.all([
    import('./host/game.js'),
    import('./host/world/vehicles.js'),
    import('./host/world/worlds/index.js'),
  ]);
  let saved = null;
  try {
    saved = localStorage.getItem('rallyparty-world');
  } catch {}
  const [world] = await Promise.all([loadWorld(params.get('world') || saved), preloadVehicles()]);
  const game = new HostGame(app, world);
  await game.open();
  if (params.has('lab')) {
    // World lab (tools/worldlab): measure how the world looks from the game's cameras.
    const { WorldLab } = await import('./host/lab/lab.js');
    window.__lab = new WorldLab(game);
  }
}

async function startController(code = '') {
  const demo = params.has('demo');
  document.body.className = demo ? 'pad-mode demo-pad' : 'pad-mode';
  const { Controller } = await import('./controller/controller.js');
  new Controller(app, code, { demo });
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
      <p class="tagline">The Grand Prix party board game. One big screen, everyone drives from their phone.</p>
      <div class="landing-buttons ${touch ? 'touch' : ''}">
        <a class="btn ${touch ? 'ghost' : 'gold'} big host-btn" href="?host${keepNet}">
          Host a race <small>on a laptop or TV</small>
        </a>
        <a class="btn ${touch ? 'gold' : ''} big join-btn" href="?join${keepNet}">
          Join a race <small>on your phone</small>
        </a>
      </div>
      <a class="btn ghost demo-btn" href="?demo">Try the demo <small>race against bots on this device</small></a>
      <p class="muted small">2–6 drivers · build your car, roll the dice, win minigames, collect trophies</p>
    </div>`;
}

async function startFunLab() {
  // Fun lab (tools/funlab): headless minigame simulations with bots, no rendering.
  document.body.className = 'host-mode';
  app.innerHTML = '<p style="padding:24px">Fun lab ready.</p>';
  const [{ preloadVehicles }, lab] = await Promise.all([import('./host/world/vehicles.js'), import('./host/lab/funlab.js')]);
  await preloadVehicles();
  window.__funlab = lab;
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

if (params.has('styles')) startStyles();
else if (params.has('funlab')) startFunLab();
else if (params.has('anna')) startAnna();
else if (params.has('room')) startController(params.get('room'));
else if (params.has('join')) startController('');
else if (params.has('host')) startHost();
else if (params.has('demo')) startDemoPage();
else landing();
