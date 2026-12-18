import './styles.css';
import { netMode } from './net/transport.js';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app');
const keepNet = netMode() === 'local' ? '&net=local' : '';

async function startHost() {
  document.body.className = 'host-mode';
  const { HostGame } = await import('./host/game.js');
  const game = new HostGame(app);
  await game.open();
}

async function startController(code = '') {
  document.body.className = 'pad-mode';
  const { Controller } = await import('./controller/controller.js');
  new Controller(app, code);
}

function landing() {
  document.body.className = 'landing-mode';
  const touch = matchMedia('(pointer: coarse)').matches;
  app.innerHTML = `
    <div class="landing">
      <h1 class="title huge">Rally<span>Party</span></h1>
      <p class="tagline">A 3D party board game. One big screen, everyone plays on their phone.</p>
      <div class="landing-buttons ${touch ? 'touch' : ''}">
        <a class="btn big host-btn" href="?host${keepNet}">
          <span class="ico">🖥️</span> Host a game <small>on a laptop or TV</small>
        </a>
        <a class="btn big join-btn" href="?join${keepNet}">
          <span class="ico">📱</span> Join a game <small>on your phone</small>
        </a>
      </div>
      <p class="muted small">2–6 players · roll dice, grab coins, win minigames, collect trophies 🏆</p>
    </div>`;
}

if (params.has('room')) startController(params.get('room'));
else if (params.has('join')) startController('');
else if (params.has('host')) startHost();
else landing();
