# RallyParty

**The Grand Prix party board game.** A laptop (or TV) hosts the race and shows the circuit;
everyone else drives from their **phone**. No app install, no accounts.

- A 3D race-circuit board built with [three.js](https://threejs.org/): a 54-space circuit with a
  hairpin, esses and a deep infield loop, plus a **pit-lane shortcut** you can choose at the fork.
  Grandstands, a fan zone with a Ferris wheel, start lights, tyre smoke, bloom and real-time shadows
- **Three worlds to race in**, picked in the lobby:
  - **Riviera**: a harbour front with a marina of bobbing yachts, pastel houses climbing both
    hills, a striped lighthouse on its islet, speedboats with wakes, a liner on the horizon,
    palms, parasols and a sparkling sea
  - **Alpine**: a glacier lake under snowy peaks, chalets and a church tower, a mountain railway
    with a train running through tunnels, a cable car, jetties with rowing boats and a campsite
  - **Uppsala**: Fyrisån with quays and bridges, the Gothic cathedral, the castle on its ridge,
    an old town of textured facades, the Gamla Uppsala mounds, fields, farms and woods. All
    generated in code (procedural textures, instanced buildings and trees)
- Riviera and Alpine use CC0 3D models (Kenney, Quaternius) packed into one optimised file per
  world, and were tuned with the **world lab**: a validation loop that scores each world from
  the game's own cameras and hill-climbs its look (see [Worlds](#worlds))
- Lawns, grass tufts, wildflowers, flower beds and bushes are a stylised low-poly set built in
  code: faceted shapes, flat colours with soft root-to-tip shading, and a breeze that sways them,
  so they look deliberate up close instead of noisy
- Every player designs **their own vehicle** in the phone garage: a Formula car, a classic
  camper van, a classic estate, a bicycle or an e-scooter, each with its own paint, accent,
  livery, number and helmet choices
- Phone-to-host multiplayer over WebRTC with [PeerJS](https://peerjs.com/); no game server needed
- 2–6 drivers, 3–15 rounds, 4 minigames (more to come)

## How to play

1. On the laptop, open the site and click **Host a race**. A room code and QR code appear.
2. Everyone scans the QR code (or opens the site, taps **Join a race** and enters the code)
   and picks a name. They land in the **garage**, where they build their ride:
   | Garage tab | Options |
   | --- | --- |
   | Vehicle | Formula car, Camper van, Classic estate, Bicycle or E-scooter |
   | Paint / Frame | 10 body colours. Each driver's paint is unique; taken colours are crossed out |
   | Accent (Roof, Trim, Kit) | Wings and livery details, the van's upper body, the estate's trim, the rider's kit |
   | Livery | Formula car: Solid, Stripe, Two-tone, Arrow. Van: Two-tone, Solid, Stripe, Surf (with a board on the roof). Estate: Solid, Stripe |
   | Number | 0–99, shown on the nose, doors or number plate |
   | Tyres | Formula car only: Soft, Medium, Hard, Inter or Wet (coloured sidewalls) |
   | Helmet | Formula car, bicycle and e-scooter |
   The tabs change with the vehicle. Changes show up live on the big screen.
3. The first driver to join is the **VIP** and starts the race from their phone (or click
   **Start race** on the laptop). Five red lights come on… and it's lights out!
4. Each round, every driver taps **ROLL** on their phone to hit the dice block (1–10) and
   drives around the circuit:
   | Space | Effect |
   | --- | --- |
   | Green `+` (Boost) | +3 coins |
   | Red `−` (Penalty) | −3 coins |
   | Blue `?` (Team radio) | Good news: a new sponsor, a fan-zone party, the undercut… |
   | Yellow `!` (Hazard) | Bad luck: a puncture, a spin-out, team orders, a pit-stop fee… |
   | Trophy | Pass or land here with **20 coins** to buy the trophy. It then moves elsewhere. |
   At the fork, pick the racing line or the risky pit-lane shortcut.
5. After everyone has moved, it's minigame time. Prizes by finishing place: 10 / 6 / 3 / 1 coins.
6. After the final lap, most trophies wins the championship (coins break ties).

Host keyboard: <kbd>Space</kbd> skips waits (e.g. starts a minigame before everyone is ready),
<kbd>M</kbd> mutes.

### Minigames

| Minigame | Phone controls | Goal |
| --- | --- | --- |
| **Coin Scramble** | Joystick | Drive around the skidpad grabbing falling coins for 30 s |
| **Grid Collapse** | Joystick + hop | Grid slots drop into a molten pit; be the last car standing |
| **Drag Race** | Tap the throttle | Tap as fast as you can down the drag strip |
| **Lights Out** | Tap screen | Five red lights, then lights out: tap the instant they go out. Three starts; jump starts cost 1 s |

What to add next: [`docs/minigame-ideas.md`](docs/minigame-ideas.md) ranks ten original
minigame ideas, based on research into the most-loved Mario Party and LEGO Party! minigames
and Wordle-style daily games.

## Brand & palette

The look is built around burgundy **`#830017`**, with warm carbon neutrals and a gold accent for
calls to action and rewards. Tokens live in `src/shared/palette.js` (for three.js and canvases)
and as CSS custom properties at the top of `src/styles.css`. Type is
[Saira](https://fonts.google.com/specimen/Saira), set in heavy italic for headings.

| Role | Token | Hex |
| --- | --- | --- |
| Brand / primary buttons | `brand-600` | `#830017` |
| Hover, highlights | `brand-500` / `brand-400` | `#A8102E` / `#C93A54` |
| Wordmark accent, light tint | `brand-300` | `#DE6F82` |
| Deep brand (shadows, backdrops) | `brand-700` … `brand-900` | `#6A0013` … `#33000A` |
| Backgrounds | `carbon-900` / `carbon-800` | `#150F11` / `#1E1619` |
| Raised surfaces, borders | `carbon-700` … `carbon-500` | `#2A2024` … `#54454B` |
| Muted text | `carbon-300` | `#A99CA1` |
| Text | `ivory` | `#F6F1EC` |
| Call to action, coins, trophies | `gold-400` (`gold-300`/`500`/`600`) | `#EEC064` |
| Flag colours (status, board spaces) | `flag-green/red/blue/yellow` | `#22B573` `#E5333F` `#3B82F6` `#FFC21A` |

Contrast: ivory on carbon-900 is about 17:1, ivory on brand-600 about 9.4:1, and carbon-900
on gold-400 about 10:1, so every pairing clears WCAG AA.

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
| `&mg=coin-scramble` | Always play this minigame (`grid-collapse`, `drag-race`, `lights-out`) |
| `&speed=3` | Run the host's game clock faster |
| `&code=TEST` | Fixed room code (host) |
| `&world=riviera` | Start in this world (`riviera`, `alpine`, `uppsala`); otherwise the last one picked (Alpine the first time) |
| `&lab` | Load the world lab (`window.__lab`), used by `tools/worldlab` |
| `&fx=low` | Low graphics: no bloom/post-processing, smaller shadow maps, fewer trees and a coarser terrain (for weak laptops) |

Example: open `http://localhost:5173/?host&net=local&code=TEST` in one tab and
`http://localhost:5173/?room=TEST&net=local` in a few others.

## Architecture

```
src/
  main.js                 routing: landing / host / controller
  styles.css              all UI styles + CSS palette tokens
  net/transport.js        PeerJS + local transports, heartbeats, room codes
  shared/
    palette.js            brand colour tokens
    constants.js          car paints, liveries, tyres, prizes, limits, car validation
    carSvg.js             2D side-view car (avatars, garage preview) + UI icons
  host/
    game.js               the authoritative game state machine (lobby → turns → minigames → finale)
    engine.js             renderer, post-processing, sky, frame loop, game-time tweens/waits
    hud.js                2D overlay UI (lobby, timing tower, banners, results)
    sfx.js                tiny synthesized sound effects
    world/circuit.js      the circuit layout: control points, spline, space positions, pit-lane shortcut
    world/board.js        the board: space graph, track, pit lane, grandstands, fan zone, trophy, dice block
    world/worlds/         the worlds around the circuit, one file each, picked in the lobby:
      index.js            the list of worlds and their lazy loaders
      base.js             `World`: environment, ground, grandstands, scenery hooks, the tunable `look`
      riviera.js          harbour, marina, lighthouses, hill villages, boats at sea
      alpine.js           lake, peaks, chalets, mountain railway, cable car
      uppsala.js          Uppsala: sky, fan zone, and the procedural scenery in world/uppsala.js
      kit.js              loads a world's GLB kit; recolours, merges by material, LOD scatter
      land.js             terrain mesh from a height and a colour function, fine near the circuit
      ocean.js            sea/lake shader: ripples, sky reflection, glitter, shore foam by depth
      houses.js           instanced Mediterranean houses, villas, bell tower, chalets
      props.js            shared bits: occupancy grid, promenade, bobbing boats, wakes
      flora.js            stylised low-poly ground cover: lawn shader, swaying grass tufts and
                          flowers, faceted bushes, edged flower beds, track verges (instanced)
      sky.js              shader sky dome: gradient, sun, drifting clouds (one draw call)
    world/uppsala.js      lays out the town, river, roads, countryside and woods for Uppsala
    world/car.js          builds a player's vehicle (Formula car here, others in vehicles.js), smoke, name tags
    world/vehicles.js     camper van, classic estate, bicycle and e-scooter, riders with simple IK
    world/textures.js     procedural canvas textures (asphalt, kerbs, pads, banners, facades…)
    world/podium.js       the championship podium
    minigames/            one file per minigame + registry (index.js) + shared helpers/set dressing
    lab/                  world lab: renders the game's views, measures them (lab.js), scores (score.js)
  controller/
    controller.js         the phone UI (garage, roll, minigame pads…): renders the host's "view"
    joystick.js           touch joystick
tools/
  worldlab/hillclimb.mjs  world lab runner: review, compare, hill-climb a world's look
  models/build-kits.mjs   builds public/models/kits/<world>.glb from the CC0 model packs
```

- **The host is authoritative.** Phones are thin clients: they send inputs
  (`{t:'act', kind:'roll'}`, `{t:'car', car}`, `{t:'joy', x, y}`, `{t:'tap'}`, …) and render the
  screen the host tells them to (`{t:'view', view:{screen:'roll'}, me:{coins,car,…}}`).
- **Cars:** a car is `{ type, primary, accent, livery, number, tyre, helmet }`. `VEHICLES` in
  `shared/constants.js` lists the vehicle types with the tabs and liveries each one offers. The
  host validates every change (`sanitizeCar`) and keeps paint colours unique.
- **3D models:** `public/models/` holds the two CC0 vehicle models (classic estate, bicycle)
  and `kits/`, one GLB per world; see `public/models/CREDITS.md`. The host preloads the
  vehicles and the chosen world's kit before building the board. The camper van, e-scooter
  and Formula car are modelled in code.
- **Reconnects:** each phone gets a player id (kept in session/local storage). If a phone
  sleeps or reloads it rejoins as the same player; the host re-sends its current screen.
  Drivers who stay offline get their turns played automatically.
- **Peer ids:** the host registers as `rallyparty-v1-<CODE>` on the PeerServer; phones connect
  to that id.

## Worlds

The host or the first player to join (from the phone garage) picks the world in the lobby.
A new host starts in Alpine, then remembers the last choice. Switching rebuilds the scenery around the same circuit;
the board, spaces and rules don't change.

| World | Look | Models | Lab score |
| --- | --- | --- | --- |
| Riviera | harbour, marina, pastel hill villages, lighthouse, boats at sea | Kenney, Quaternius (CC0) | 95.8 |
| Alpine | lake, snowy peaks, chalets, mountain railway, cable car | Kenney, Quaternius (CC0) | 97.5 |
| Uppsala | river town, cathedral, castle, fields and woods | procedural | 92.5 |

Lab scores are out of 100 (see below); Riviera and Alpine were hill-climbed, Uppsala is as
hand-tuned before the lab existed.

**Riviera**

![Riviera: overview and lobby](docs/worlds/riviera.jpg)

**Alpine**

![Alpine: overview and lobby](docs/worlds/alpine.jpg)

**Uppsala**

![Uppsala: overview and lobby](docs/worlds/uppsala.jpg)

### World lab (validation loop + hill-climb)

`tools/worldlab/hillclimb.mjs` drives the host page with `?lab` in a headless browser. It
renders the views players actually see (overview, lobby, start lights, five follow-cams, pit
lane, close-up), measures them and scores the world out of 100 on four goals:

- **Readability** (game design): are the board spaces visible and not hidden by scenery, and do
  spaces and cars stand out from their surroundings?
- **Image** (UX): exposure, clipped highlights, crushed shadows, contrast
- **Art**: colourfulness, detail on the props (not the ground), a calm ground (texture noise on
  the lawn reads as dirty, so it is penalised), how much of the overview is world rather than
  empty ground, sky in the wide shots, depth layering
- **Performance**: draw calls and triangles per view

It then hill-climbs the world's `look` (sun, sky, fog, haze, exposure, bloom, grade, camera
framing) with a (1+1) evolution strategy and writes the best one back into the world's file.
Contact sheets go to `tools/worldlab/out/<world>/views.png` for the visual review, which
catches what numbers miss. Details: [`tools/worldlab/README.md`](tools/worldlab/README.md).

```bash
npm run dev                                                   # in another terminal
node tools/worldlab/hillclimb.mjs riviera --review            # score + contact sheet
node tools/worldlab/hillclimb.mjs riviera --iters 40 --write  # hill-climb the look
node tools/worldlab/hillclimb.mjs --compare uppsala,riviera,alpine
```

### Model kits

`tools/models/build-kits.mjs` merges the CC0 models a world uses into one GLB
(`public/models/kits/<world>.glb`): meshopt-compressed and quantised, WebP textures, with a
simplified `@far` copy of every tree. In the game, `kit.js` recolours the models to fit each
world, merges parts by material, and scatters them in three distance tiers (full model,
simplified, a shared blob) so thousands of trees stay cheap to draw. To rebuild,
check out the two asset repos named at the top of the script and run
`KENNEY=… QUATERNIUS=… node tools/models/build-kits.mjs riviera alpine`.

## Adding a minigame

Create `src/host/minigames/myGame.js`:

```js
import { makeScene, rankBy } from './common.js';

class MyGame {
  constructor(ctx) {            // ctx: { engine, hud, sfx, players, setView }
    const { scene, camera } = makeScene();   // race-day sky, sun and shadows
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

Then add it to `MINIGAMES` in `src/host/minigames/index.js`. Useful helpers in `common.js`:
`createBodies`/`stepBodies` (joystick-driven cars with bumping), `addSkidpad`, `addGrass`,
`addKerbRing`, `addTyreWall`, `addBoards`. Use `createCar(player)` from `world/car.js` for a
player's car. Optional hooks: `onCountdown(k)` runs during the 3-2-1-GO, and `ownStart: true`
skips it. Phone control layouts available today: `joystick`, `joystick-jump`, `mash`, `lights`
(see `controller.js` to add more).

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

- More minigames: see the ranked shortlist in [`docs/minigame-ideas.md`](docs/minigame-ideas.md)
- Items/shop spaces (DRS boost, extra dice), bonus awards at the end, more circuits
- More worlds (a neon night city, a desert canyon), a night version of each world
- Emotes and team radio messages from the phone
- Music and engine sounds
