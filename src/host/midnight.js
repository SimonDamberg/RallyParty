// The moment the New Year's Eve map waits for all race: when the last round starts, the clock over
// the start straight is about to strike twelve. Everyone counts down, the bells ring, the fireworks
// go off and the year in lights turns over. Any world with a `midnight` spot gets one:
//   { look, from, anna: [x, z], year } (what to look at, from where, where Anna stands, the new year)
import * as THREE from 'three';
import { sfx } from './sfx.js';

const CONFETTI = ['#f2b62e', '#d9263a', '#f6efe0', '#2f7fd6', '#2fa36a'];

export async function strikeMidnight(game) {
  const { engine, board, hud, anna } = game;
  const { world } = board;
  const { look, from, anna: spot, year } = world.midnight;
  game.sendAll(() => ({ screen: 'wait', title: 'Almost midnight!', text: 'Count down with the crowd!' }));

  // the hands run up to a moment before twelve, and wait there
  world.clockTarget = 0.4;
  world.clockRate = Math.max(9, Math.abs((world.clockShown ?? 5) - 0.4) / 1.6);
  board.lookAt(look, from, 1.5);
  board.push = 0.16;
  anna.position.set(spot[0], 0, spot[1]);
  anna.rotation.set(0, Math.atan2(from.x - spot[0], from.z - spot[1]), 0);
  hud.banner('Almost midnight!', 'Count down with the crowd!');
  game.say('midnight', {}, { pinned: true, pose: 'point', ms: 2600 });
  sfx.whoosh();
  await engine.wait(2.1);
  hud.hideBanner();
  for (let n = 5; n > 0; n--) {
    hud.countdown(String(n));
    sfx.bell(0.55);
    board.cheering = n % 2 === 1; // the crowd hops along
    anna.userData.pose(n % 2 ? 'cheer' : 'idle', 0.6);
    await engine.wait(0.82);
  }

  world.clockTarget = 0;
  hud.countdown('');
  hud.banner(`Happy ${year}!`, 'Gott nytt år, everybody!');
  game.sendAll((p) => ({ screen: 'wait', title: `Happy ${year}!`, text: 'Last lap coming up. Make it count!', color: p.color, buzz: 'midnight' }));
  sfx.bell(1);
  sfx.fanfare();
  sfx.crowdCheer();
  board.cheering = true;
  anna.userData.pose('cheer', 3);
  for (const x of [-3, 0, 3]) game.fx.confetti(new THREE.Vector3(look.x + x, 6.5, look.z + 3), CONFETTI);
  for (const p of game.players) {
    p.mesh.userData.cheer(1.6);
    if (p.bot) game.react(p, 'cheer');
  }
  await engine.wait(1.3);
  board.overview(2.4); // …and out over the town, with the sky full
  await engine.wait(2.9);
  board.cheering = false;
  hud.hideBanner();
  game.placeAnna('race');
}
