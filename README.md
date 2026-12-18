# RallyParty 🎲🏆

A 3D party board game for the browser. A laptop (or TV) is the **host** and shows the
board; everyone else plays from their **phone**. No app install, no accounts.

- 3D island board built with [three.js](https://threejs.org/)
- Phone-to-host multiplayer over WebRTC with [PeerJS](https://peerjs.com/), no game server needed
- 2–6 players, 3–15 rounds, 4 minigames (more to come)

## How to play

1. On the laptop, open the site and click **Host a game**. A room code and QR code appear.
2. Everyone scans the QR code (or opens the site and taps **Join a game**) and enters the code
   and a name. Tap **Change look** to pick a different color/hat.
3. The first player to join is the 👑 VIP and can start the game from their phone (or click
   **Start game** on the laptop).
4. Each round, every player taps **ROLL!** on their phone to hit the dice block (1–10) and
   hops around the board:
   | Space | Effect |
   | --- | --- |
   | 🔵 `+` | +3 coins |
   | 🔴 `−` | −3 coins |
   | 🟢 `?` | Lucky event (treasure, coin shower, tax time…) |
   | 🟣 `!` | Unlucky event (pickpocket, whirlwind, chaos swap…) |
   | 🏆 | Pass or land here with **20 coins** to buy the trophy. It then moves somewhere else. |
   At the fork you choose the long way round or the risky shortcut over the bridge.
5. After everyone has moved, it's minigame time. Prizes: 10 / 6 / 3 / 1 coins by finishing place.
6. After the last round, most trophies wins (coins break ties).

Host keyboard: <kbd>Space</kbd> skips waits (e.g. starts a minigame before everyone is ready),
<kbd>M</kbd> mutes.

### Minigames

| Minigame | Phone controls | Goal |
| --- | --- | --- |
| **Coin Scramble** | Joystick | Grab the most falling coins in 30 s |
| **Tile Tumble** | Joystick + jump | Floor tiles fall into lava; be the last one standing |
| **Mash Dash** | Tap button | Tap as fast as you can to win the foot race |
| **Quick Draw** | Tap screen | Tap the moment your phone turns green; 3 rounds, fastest total wins |

## Development

```bash
npm install
npm run dev        # http://localhost:5173 (also exposed on your LAN for phones)
npm run build      # production build in dist/
```

Phones on the same Wi-Fi can join the dev server via your laptop's LAN IP (Vite prints it).

### URL options (handy for testing)

| Parameter | Meaning |
| --- | --- |
| `?host` | Open the host screen |
| `?room=ABCD` | Open the phone controller for room ABCD |
| `&net=local` | Use a **local** transport (BroadcastChannel) instead of PeerJS: host and "phones" are tabs of the same browser. Great for testing without devices. |
| `&rounds=N` | Number of rounds (host) |
| `&mg=coin-scramble` | Always play this minigame (`tile-tumble`, `mash-dash`, `quick-draw`) |
| `&speed=3` | Run the host's game clock faster |
| `&code=TEST` | Fixed room code (host) |

Example: open `http://localhost:5173/?host&net=local&code=TEST` in one tab and
`http://localhost:5173/?room=TEST&net=local` in a few others.

## Architecture

```
src/
  main.js                 routing: landing / host / controller
  net/transport.js        PeerJS + local transports, heartbeats, room codes
  shared/constants.js     colors, prizes, limits
  host/
    game.js               the authoritative game state machine (lobby → turns → minigames → finale)
    engine.js             renderer, frame loop, game-time tweens/waits
    hud.js                2D overlay UI (lobby, banners, results)
    sfx.js                tiny synthesized sound effects
    world/board.js        island board: space graph, terrain, decor, trophy, dice block
    world/character.js    the bean characters + hats + name tags
    world/podium.js       the victory stage
    minigames/            one file per minigame + registry (index.js) + shared helpers
  controller/
    controller.js         the phone UI: renders whatever "view" the host sends
    joystick.js           touch joystick
```

- **The host is authoritative.** Phones are thin clients: they send inputs
  (`{t:'act', kind:'roll'}`, `{t:'joy', x, y}`, `{t:'tap'}`, …) and render the screen the host
  tells them to (`{t:'view', view:{screen:'roll'}, me:{coins,…}}`).
- **Reconnects:** each phone gets a player id (kept in session/local storage). If a phone
  sleeps or reloads it rejoins as the same player; the host re-sends its current screen.
  Players who stay offline get their turns played automatically.
- **Peer ids:** the host registers as `rallyparty-v1-<CODE>` on the PeerServer; phones connect
  to that id.

## Adding a minigame

Create `src/host/minigames/myGame.js`:

```js
import { makeScene, rankBy } from './common.js';

class MyGame {
  constructor(ctx) {            // ctx: { engine, hud, sfx, players, setView }
    const { scene, camera } = makeScene();
    this.scene = scene; this.camera = camera; this.ctx = ctx;
  }
  view(player) { return { screen: 'mg', controls: 'mash', name: 'My Game' }; } // phone UI
  input(player, msg) { /* msg.t is 'joy' | 'btn' | 'tap' | 'react' */ }
  async play() {
    // run the game with ctx.engine.onUpdate / ctx.engine.wait …
    return rankBy(this.ctx.players.map((p) => ({ id: p.id, value: 0, label: '' })));
  }
  dispose() {}
}

export default {
  id: 'my-game', name: 'My Game',
  howTo: 'What to do, in one or two sentences.',
  controlsText: 'Tap the button',
  create: (ctx) => new MyGame(ctx),
};
```

Then add it to `MINIGAMES` in `src/host/minigames/index.js`. Phone control layouts available
today: `joystick`, `joystick-jump`, `mash`, `quickdraw` (see `controller.js` to add more).

## Deploying

It's a static Vite site: `npm run build` produces `dist/`. On Vercel the defaults work
(framework preset **Vite**, build command `npm run build`, output `dist`).

Networking notes:
- By default PeerJS uses its free public signalling server (`0.peerjs.com`). It's fine for
  casual play but has no uptime guarantee. For reliability, run your own
  [PeerServer](https://github.com/peers/peerjs-server) and set the `VITE_PEER_*` variables
  (see `.env.example`).
- WebRTC usually connects directly. Phones on mobile data or strict corporate/school networks
  may need a TURN relay; set the `VITE_TURN_*` variables.

## Roadmap ideas

- More minigames (2v2 / 1v3 team games, bumper boats, memory match…)
- Items/shop spaces, bonus stars at the end, more boards
- Character customization screen, emotes from the phone
- Music
