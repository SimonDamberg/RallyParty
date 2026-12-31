# RallyParty

**The Grand Prix party board game.** A laptop (or TV) hosts the race and shows the circuit;
everyone else drives from their **phone**. No app install, no accounts.

**The game speaks Swedish.** This page is in English; words in quotes or bold with quotes are what the
screens say. Where the game puts a sentence together by itself (whose turn, how many, a list of names),
`src/shared/svenska.js` gets the endings right: `whose()`, `count()`, `nth()`, `num()` and `listed()`.

- A 3D race-circuit board built with [three.js](https://threejs.org/): a 54-space circuit with
  hairpins, esses and infield loops, plus a **pit-lane shortcut** you can choose at the fork.
  Grandstands, start lights, tyre smoke and real-time shadows
- **Seven worlds to race in**, picked in the lobby. Three are **clay maps**: everything, from the
  track and the spaces to the cars, Anna and the dice, looks hand-made from modelling clay, and
  each has its own circuit shape:
  - **Meadow**, ”Ängen” (the default): a farm island floating in the sky, with a red barn, a silo, a
    windmill, haybales, a duck pond, a sheep paddock, orchards, hot-air balloons and little
    islands drifting by. An H-shaped circuit with the pit lane down the west side
  - **Bay**, ”Bukten”: an island in the sea, with a lighthouse, a harbour row, beach huts, parasols and
    sandcastles, a pier, bobbing boats and palm islets. The only anticlockwise circuit, with a
    pier loop and a diagonal pit lane
  - **Frost**, ”Frost”: a snowy valley ringed by mountains, with a frozen lake full of penguins, log
    cabins with smoking chimneys, igloos, snowmen, sleds and pine woods. The start is on the back
    straight, there's a zigzag of switchbacks, and the pit lane runs along the front
- **Uppsala NYE**, ”Nyår i Uppsala”, is a **model town**: New Year's Eve in Uppsala, handmade on a table and seen
  through a close-up lens. The houses are printed card with their white cut edges showing, the snow
  is felt, the trees are bottle brushes, the townsfolk are peg dolls, and paper stars hang on
  threads in front of a painted sky. The cathedral, the castle on its hill, Gunillaklockan, Fyrisån
  with its bridges and the Gamla Uppsala mounds are all there, with a Christmas market and a
  skating rink on the square. A clock tower in the middle counts down to midnight as the rounds go
  by and strikes twelve on the final round, when fireworks of brass wire and painted beads pop up
  all over the sky (Anna wears a party hat). A dog-bone circuit: two loops joined by a pinched waist
- The **22 minigames and the podium** are played on sets from the same workshop, whichever map you
  race on: a harbour of folded paper waves for Turntable Tumble, a hill of stacked card for Hill
  Climb, a slot track on a desk, a breakfast tray in bed, a school desk with a target taped to it
  (see [Minigames](#minigames))
- The other three are the original worlds, which share the classic circuit and keep the glossier
  look with bloom:
  - **Riviera**, ”Rivieran”: a harbour front with a marina of bobbing yachts, pastel houses climbing both
    hills, a striped lighthouse on its islet, speedboats with wakes, a liner on the horizon,
    palms, parasols and a sparkling sea
  - **Alpine**, ”Alperna”: a glacier lake under snowy peaks, chalets and a church tower, a mountain railway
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
  livery, number and helmet choices. They are wooden toys: sawn and rounded bodies, wheels turned
  on a lathe, paper number stickers, luggage on the roof and peg dolls at the wheel
- **Boten Anna**, the race director, hosts the whole show: a boxy robot with big indigo eyes, a
  keyboard-grille mouth and a red bow tie. She waves from the infield in the lobby, starts the race
  from beside the gantry, comments on rolls, trophies and hazards, explains every minigame,
  congratulates the winners and presents the champion on the podium (see [Boten Anna](#boten-anna))
- Phone-to-host multiplayer over WebRTC with [PeerJS](https://peerjs.com/); no game server needed
- A **single-device demo** against bot drivers, for trying it out alone or showing it on one phone
  (see [Demo](#demo))
- **Something for everyone, every turn**: phone reactions that pop up over the car, pit-wall
  bets with real coins, Anna's quiz, a vote on the next minigame, team radio cards to buy and play,
  Slipstream, DRS zones, a final-lap twist and Anna's awards, with rules tested in a headless
  [board lab](#board-lab) (see [Party rules](#party-rules))
- Synthesised music: an original main-menu theme in the lobby, moods for the board, the minigames
  and the podium, and an engine hum while the cars drive
- 2–6 drivers, four game modes (”Snabblopp”, ”Grand Prix”, ”Långlopp”, ”Minispelsfest”), 22 minigames,
  each tuned for fun in a headless [fun lab](#fun-lab) of skill-varied bots

## How to play

1. On the laptop, open the site and click **”Starta ett lopp”**. A room code and QR code appear.
2. Everyone scans the QR code (or opens the site, taps **”Gå med i ett lopp”** and enters the code)
   and picks a name. They land in the **garage**, where they build their ride:
   | Garage tab | Options |
   | --- | --- |
   | ”Fordon” | Formula car, camper van, classic estate, bicycle or e-scooter |
   | ”Lack” / ”Ram” | 10 body colours. Each driver's paint is unique; taken colours are crossed out |
   | ”Detaljer” (”Tak”, ”Lister”, ”Kläder”) | Wings and livery details, the van's upper body, the estate's trim, the rider's kit |
   | ”Mönster” | Formula car: solid, stripe, two-tone, arrow. Van: two-tone, solid, stripe, surf (with a board on the roof). Estate: solid, stripe |
   | ”Nummer” | 0–99, shown on the nose, doors or number plate |
   | ”Däck” | Formula car only: soft, medium, hard, inter or wet (coloured sidewalls) |
   | ”Hjälm” | Formula car, bicycle and e-scooter |
   The tabs change with the vehicle. Changes show up live on the big screen.
3. The big screen runs the race: pick the world and the game mode on the laptop and click
   **”Starta loppet”** (or press <kbd>Enter</kbd>). Phones only build cars and play; nobody has to be
   the host. Five red lights come on… and it's lights out!
   | Mode | Rounds | About (4 drivers) |
   | --- | --- | --- |
   | ”Snabblopp” (quick race) | 8 | 22 min |
   | ”Grand Prix” | 15 | 40 min |
   | ”Långlopp” (endurance) | 20 | 54 min |
   | ”Minispelsfest” (minigame rush) | 8 minigames, no board | 10 min |
   The estimates change with the number of drivers, and Anna recommends a mode: a Grand Prix for
   up to four drivers, a quick race for five or six.
4. Each round, every driver taps **”SLÅ”** on their phone to hit the dice block (1–10) and
   drives around the circuit:
   | Space | Effect |
   | --- | --- |
   | Green `+` (”Bonus!”) | +3 coins (+6 in the final-lap twist) |
   | Red `−` (”Straff!”) | −3 coins |
   | Blue `?` (team radio) | Good news: a new sponsor, a fan-zone party, the undercut, a free team radio card… |
   | Yellow `!` (”Olycka!”) | Bad luck: a puncture, a spin-out, team orders, a pit-stop fee… |
   | Teal chevrons (DRS zone) | DRS opens: zoom 3 spaces further and land again |
   | Violet Anna (”Annas frågesport”) | A 10-second question for everyone; the fastest right answer wins 5 coins |
   | Trophy | Pass or land here with **20 coins** to buy the trophy. Anna then tows it to just ahead of the driver in last place. |
   At the fork, pick the racing line or the risky pit-lane shortcut, where the pit-lane shop is:
   the two buttons have the colours of the arrows on the big screen, and say how far the trophy is.
5. After everyone has moved, everyone votes on the next minigame. Prizes by finishing place:
   10 / 6 / 3 / 1 coins. A minigame that at least half of the drivers (not counting bots) have
   never played starts with a **practice lap**: up to 16 seconds of the real thing where nothing
   counts (<kbd>Space</kbd> ends it early), then ”Nu på riktigt!”. Phones remember which
   minigames they have played.
6. After the final lap, Anna presents her two awards (a trophy each), then most trophies wins
   the championship (coins break ties). Save the race report as a picture for the group chat.

Host keyboard: <kbd>Enter</kbd> starts the race from the lobby (and goes back to it after the
podium), <kbd>Space</kbd> skips waits (e.g. starts a minigame before everyone is ready),
<kbd>P</kbd> pauses the race, <kbd>M</kbd> mutes all sound, <kbd>N</kbd> turns the music on or
off, <kbd>F</kbd> goes full screen. The pause, speaker, note and full-screen buttons in the top
corner do the same. While paused, Anna holds up a ”Loppet är pausat” card on the big screen and on
every phone, the game clock and every timer stop, and the music dips; the race also pauses by
itself when the big screen's tab is hidden. During a minigame the card also has a **”Hoppa över
minispelet”** button: no prizes, and on with the race. Browsers hold sound back until you click the page: if
they do (or pause it later, e.g. after the laptop sleeps or the audio output changes), a
**”Klicka för ljud”** button shows until a click brings it back, and the host keeps waking the
audio up while the tab is visible. A race is about as loud as a TV programme (-20 LUFS or so), with a
limiter for when a lot happens at once. Muting it lasts until the tab is closed.

Made for a laptop on the TV: the host keeps the screen awake while the tab is open (where the
browser supports it) and hides the mouse pointer after a few seconds without movement. When the frame rate
drops, it draws less, a step at a time: fewer pixels first, then no lens blur, then coarser edges
and shadows; and more again once it has been smooth for a while (`&fixedres` turns that off). A TV
that only shows 30 pictures a second isn't mistaken for a slow computer: before the first step, the
host leaves a few frames empty to see how fast they come then. In a window larger than 1536×864 the
text and the cards grow with it (`host/scale.js`), so they are as readable from the sofa as they are at
a desk. If the host page reloads, it opens the same room code again, so the phones find it and rejoin.

**Race resume:** the big screen saves the race in its browser before every turn and every
minigame (`host/resume.js`). If it reloads or crashes mid-race, it comes back to a **”Ska vi köra
vidare?”** card with the round, the world and who is back: the phones rejoin by themselves (or
join the same room code with the same name). It carries on 4 seconds after everyone is back,
or at once with **”Fortsätt loppet”** (<kbd>Enter</kbd>); **”Nytt lopp”** drops it. Coins, trophies,
cards, places, the trophy, the twist and the minigame queue all come back, and the race picks
up at the turn, minigame or round it was on. A save is kept for 6 hours and cleared at the
podium. One that is damaged, or was saved by an older version, is forgotten.

**Nobody holds up the race:** when a driver takes more than 10 seconds over their turn, their phone
buzzes and the big screen says that <kbd>Space</kbd> (”Mellanslag”) plays on for them. When a phone is locked or gone, the
race waits 12 seconds for it, then plays that turn by itself; 8 seconds the next time, and 3 from then
on, until the phone is back.

**Breaks** (`host/company.js`): when every phone is away for five seconds, or nobody has touched one for
two and a half minutes, the race doesn't drive itself to the podium: it pauses, and says who it is waiting
for. Once everyone who had just left is back, it carries on by itself.

**Late arrivals** (`host/late.js`): a phone that joins while the race is on builds its car in the
garage and drives onto the grid at the start of the next round, with as many coins as the poorest
driver has (10 at least). In the last round and at the podium it waits for the next race. A phone
that was away when the race started gets in the same way. When all six seats are taken, a
newcomer can take over for a driver who has left, by joining with that driver's name.

**One car, one page:** when the same driver turns up twice (the code was scanned again, say), the
newest page drives, and the other one says so and waits until somebody looks at it again. In the lobby, a
name that is used twice gets a number, and loses it once the first page is gone. A typo is put
right by joining again with the right name. The × on a driver's card (it shows under the mouse) takes
somebody off the grid.

**When something breaks** (`host/rescue.js`), the evening goes on. Every minigame runs on a clock of
its own: one that fails, or hasn't ended after five and a half minutes, is taken off without prizes.
A turn that fails is over, and the next driver is up. If the graphics card gives up, the page reloads
by itself and the race picks up where it was.

### Party rules

| Rule | What happens |
| --- | --- |
| **Slipstream** | Last place (from round 2), or starting a turn 1–3 spaces behind another car, adds +2 to the roll. The two don't stack. |
| **Anna's trophy tow** | After each purchase Anna tows the trophy to 4–16 spaces ahead of the driver in last place and says so. |
| **Team radio cards** | Turbo (an extra die, 6 coins), Tow rope (pull the car ahead back 3 spaces, 8 coins), Trophy magnet (the trophy jumps 4 spaces towards you, 10 coins). Bought at the pit-lane shop on the way into the pit lane, or won on a radio space. Hold one at a time and play it from your phone before you roll. |
| **Pit-wall bets** | Before a driver rolls (or decides on the trophy), everyone else gets 7 seconds to bet on their phone: high (6–10) or low? Will they buy the trophy? Pick a stake (1, 3, 5 or 10 coins, up to what you have) and an answer; the stake leaves your coins straight away. The driver rolls once everyone has bet or the time is up. Everyone who called it right splits the pot (all stakes plus 2 coins from Anna) by the size of their stake; if nobody did, the pot rolls over to the next bet. With no coins you get a free call worth 1 coin. The big screen shows who bet what, the pot and the payouts. |
| **Phone reactions** | Cheer, laugh, gasp or boo from your phone during other turns, one every 3 seconds. They pop up over the driver's car; Anna answers some, and the crowd cheers or boos every trophy decision. |
| **Minigame vote** | Two minigames, a teaser from Anna for each, 8 seconds to vote. A tie goes to the driver in last place. |
| **Final-lap twist** | The last three rounds: Anna spins a bonus wheel for whoever is last (+10 coins, a trophy tow or a Turbo), boost spaces pay double and the last minigame pays double. |
| **Anna's awards** | At the start Anna names four awards (”Minispelsesset”, ”Olycksfågeln”, ”Maratonföraren” and ”Hål i fickan”: the most coins from minigames, the most hazards, the longest way, the most coins lost). Two of them count, a trophy each, revealed at the end. Ties share. |
| **Race report** | On the final classification and every phone: the biggest comeback, the best minigame streak, the unluckiest moment and the awards, saved as a 1080×1350 picture (the share sheet on phones, a download elsewhere). |

## Demo

**”Provkör”** on the landing page (or open `/?demo`) plays a whole Grand Prix on one device:
you against 1–5 bot drivers, with the big screen and your controller on the same screen. On a
phone held upright the screen sits on top and the controller below, and the controller grows
when it needs room (the garage, minigames) and shrinks to a strip while you watch. On a laptop,
a tablet or a phone on its side, the controller is a column on the right.

- The garage gets a **”Lopp”** tab: your name, number of bots, their level (”Lätt”, ”Lagom”, ”Svår”),
  the world and the game mode (a quick race by default). The device remembers them. Press
  **”Starta loppet”** and the bots roll, pick their way at the fork, buy trophies, shop for and play
  team radio cards, answer Anna's quiz, vote on minigames, bet on the pit wall, react to what
  happens and play every minigame.
- Bots are ordinary players with `bot: true` and a skill from 0 to 1, spread over the level's
  range. The host answers their board decisions itself (`ask()` in `host/game.js`, with
  `host/bots.js`), and in minigames it steps each minigame's own `bot()`: the same bots the
  [fun lab](#fun-lab) uses, with human-like reaction times and mistakes.
- The demo page (`src/demo/demo.js`) is a frame around two frames: the host page
  (`?host&net=local&demo`) and the controller page (`?room=…&net=local&demo`). They talk over
  the same-browser local transport, so each half is the real page and lays out as it would on a
  TV and on a phone. On narrow screens the host frame is drawn at least 640 px wide and scaled
  down to fit, its cards and strips take less room, and the minigames keep all their drivers in the
  picture (`wide`, see [Adding a minigame](#adding-a-minigame)). Sound plays from the host frame, which the player never taps, so the controller
  frame starts the audio on the first tap and hands it over. The corner buttons turn the music
  and all sound on or off.
- `?demo` takes the host's URL options too (`&world=`, `&mode=`, `&rounds=`, `&speed=`, `&mg=`,
  `&rush`, `&look=`, `&fx=low`), plus `&bots=N` and `&level=easy|normal|hard`.

### Minigames

Every minigame is played on a set on the model maker's table, in the same craft as the New Year's
Eve map: printed card, felt snow, bottle-brush trees, peg dolls, turned and painted wood, brass, a
painted sky with paper stars on threads, one warm lamp and a close-up lens. `makeSet()` in
`world/model/stage.js` gives a game its scene. What stands still is drawn with `stage.kit`
(`world/model/props.js`: grandstands, streets, tents, tyres, hoardings, trees, hills, the tools on
the table) and ends up in a few draw calls; `finish()` then works out the light and shade on the
ground. What moves is made with `stage.solid()` and `stage.many()`. Cars, name tags and Anna are
dressed for the set as they come onto it, and the crowds cheer the finish. Dust, splashes, sparks
and confetti are wadding and paper (`world/model/effects.js`). When a minigame ends the host frees
the set's GPU memory.

Every minigame opens and closes behind the same curtain, pulled by a car, so nobody sees a set being
built. The last five seconds tick, and it ends with the winner's moment (`src/host/showtime.js`): the
camera glides in on the winner's own car as a paper crown drops onto its roof, and the prizes come in
beside it. On the phones, whatever happens to you on the big screen also buzzes and flashes a word
(”+3!”, ”Ertappad!”, ”In mot mitten!”), so you know which one you are without looking for your car. Phones
are best held upright; on its side a phone puts the drawing or the board on the left and its buttons
on the right.

![All 22 minigames and the podium](docs/minigames.jpg)

| Minigame | Phone controls | Goal |
| --- | --- | --- |
| **”Myntregn”** (Coin Scramble) | Joystick | Grab falling coins for 30 s; burgundy ones are worth 3. Ram the others to shake coins out of them, most of all whoever wears the crown. It ends in a gold rush |
| **”Rasrisk”** (Grid Collapse) | Joystick + hop | Grid slots drop into a molten pit; be the last car standing. Whoever falls in spits rocks from the volcano at the ones who are left |
| **”Dragrace”** (Drag Race) | Tap the throttle | Every tap warms the engine up. Keep the needle in the gold for full power; too hot and it blows. First over the line, with a parachute |
| **”Tjuvstart”** (Lights Out) | Tap screen | Five red lights, then lights out: tap the instant they go out. Four starts, most points for the quickest, none for a jump start, and the last one counts double. From the second start on something tries to fool you, such as a goat |
| **”Vändskivan”** (Turntable Tumble) | Joystick + ”RUSA” | Shove each other off a spinning car-ferry turntable that drops its outer rings. Fall in and you become a gull dropping tyres on the survivors. Last car on the deck wins |
| **”Flaggvakten säger”** (Marshal Says) | Five flag buttons | Raise the flag the marshal waves, but only when the board says ”FLAGGVAKTEN SÄGER”. Gets sneaky: two flags, ”allt utom…”, shuffled buttons, slowest flag out. Whoever is out waves wrong flags to fool the rest. Last driver standing |
| **”Färgkoden”** (Livery Code) | Paint picker | Crack the mystery livery (five stripes, seven paints) with word-game marks per stripe. Everyone guesses at once; the first to crack it starts a 15 s last call |
| **”Depåstopp”** (Pit Stop Panic) | Crew buttons + lollipop | Three pit stops: wheel gun (hold), tyre off, tyre on for each wheel, jack down, go on green. Fumbles and unsafe releases cost time; points per stop, the last counts double. Pairs share a car with 4 or 6 players |
| **”Uppförsbacke”** (Hill Climb) | ”GAS” / ”BROMS” pedals | A side-view physics climb with jumps and mud pits; the pedals tilt you in the air. Every vehicle handles differently, and balloons bring back whoever is far behind. Fastest to the summit; 10 s last call after the first |
| **”Kartläsaren”** (Pace Notes) | Four note pads | The co-driver reads a stage (crest, left, right, hairpin) while the car acts it out; tap it back. Stages get longer, and every wrong note costs a life |
| **”Målfoto”** (Photo Finish) | Slider / blind stopwatch | Quick-fire estimates: speed-trap speed, coins in a pile, corner angle, a blind stopwatch, laps of the gold car. Closest scores most, bullseyes score a bonus |
| **”Dragkampen”** (Tow Truck Tug) | Alternate ”VÄNSTER”/”HÖGER” + ”VINSCH” | One player in the tow truck against everyone hitched to a stuck car. Heave by alternating taps; the truck's winch charges for a big pull. Whoever is behind on the board gets the truck first |
| **”Idealspåret”** (Racing Line) | Draw with a finger | Draw your line through a corner, and your car drives exactly that, with speed from a cornering-grip model. Cutting the corner means gravel, and a line that misses the finish gets lost. The ideal line is shown afterwards |
| **”Bilbanan”** (Slot Car Sprint) | Hold a trigger | Somebody has built a slot track on their desk. Hold to go, let go before the bends: too fast and you fly off, and a clothes peg has to put you back. Then the cat wants to play. First to finish four laps |
| **”Anna ser dig”** (Anna's Watching) | Lever | Creep up behind Boten Anna while she counts. Driving fast is loud, noise makes her count faster, and anyone still rolling when she turns round goes back a bit. First to reach her |
| **”Överlastad”** (Overpacked) | Tap to let go | Drop the swinging luggage onto your roof rack: suitcases, armchairs, a piano, a moose. After 32 s everyone drives over a speed bump, and only what stays on counts |
| **”Inkognito”** (Incognito) | Joystick + ”RAMMA” | Every van wears the same hat, glasses and moustache, and you are in one of them. Find yourself without giving it away, then ram the other drivers (2 points). Ram an innocent van and your own disguise comes off. Cake is 1 point, if you dare |
| **”Skumma skyltar”** (Sketchy Signs) | Paint, then guess | Paint a road sign for a secret word in 25 s. Then the signs go up on the billboard, and everyone guesses what the others meant. Points for guessing right, for guessing fastest, and for being understood |
| **”Slangbellan”** (Twang!) | Pull back, aim, let go | Rubber bands launch everyone along a school desk at the same moment. Stop as close to the middle as you can, or knock somebody else out of it. Three targets, and the last one counts double |
| **”Måla stan”** (Paint the Town) | Joystick | Tow a paint roller through a perfectly white town, over everybody else's colour too. Paint all around a house and it is yours; the moose statue counts double. Halfway through, Anna sends for the street sweeper |
| **”Det kokar över”** (Boiling Over) | Joystick | Somebody has stuck a whistling kettle to a roof, with jam. Bump into another car and it's theirs. Whoever wears it when it blows ends up head first in the porridge and comes back as a wasp. Last dry driver wins |
| **”Packa bagaget”** (Pack the Boot) | Drag, then swipe | Grandma throws your luggage out of the window. Fit everything into the boot like a puzzle, then swipe down to slam the lid. (”En sak till!”) The first to shut three boots is on holiday |

Turntable Tumble to Racing Line came from [`docs/minigame-ideas.md`](docs/minigame-ideas.md), a
ranked list of original ideas based on research into the most-loved Mario Party and LEGO Party!
minigames and Wordle-style daily games. The nine after them, from Slot Car Sprint on, had one more
rule to follow: they had to be funny to describe before they were allowed to be built.

## Boten Anna

Boten Anna is the game's race director and host, in the role a mascot like a board game's
top-hatted banker plays: she runs the show and talks to the players.

- **3D model** (`src/host/world/anna.js`): built in code from primitives with ink outlines
  (inverted hulls), so she keeps the flat, hand-drawn look of her original art. She has poses
  (`wave`, `cheer`, `point`, `present`, `think`, `shrug`), blinks, turns her head to look at
  things, and her keyboard mouth lights up like a level meter while she talks.
- **2D art** (`src/shared/annaSvg.js`): the same character as an SVG, full body in every pose or
  head only, with CSS animations for blinking, waving and the talking mouth. Used on the host's
  panels and on the phones.
- **Lines** (`src/host/annaLines.js`): what she says, in pools per moment (joins, the start,
  rolls, trophies, spaces, minigames, the finale), in Swedish. Edit or add lines there; `{name}`-style
  slots are filled in.
- **On the host** `HostGame.say(key, vars, {pose, pinned})` shows a line. When the 3D Anna is in
  shot (lobby, race start, podium) the speech bubble is pinned over her head and she animates;
  otherwise the 2D Anna pops up in the bottom-right corner. She also presents the rules on every
  minigame intro and the winner on the results.
- **On the phones** she greets players on the join form and talks on the waiting, rules, results
  and game-over screens.
- **Viewer:** open `?anna` for a turntable of the 3D model with pose buttons and a gallery of the
  2D poses (`&pose=cheer`, `&still`, `&cam=face`).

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
| `?demo` | The single-device demo against bots (see [Demo](#demo)); `&bots=1-5`, `&level=easy\|normal\|hard` |
| `&net=local` | Use a **local** transport (BroadcastChannel) instead of PeerJS: host and "phones" are tabs of the same browser. Great for testing without devices. |
| `&net=lan` | Talk by way of the computer that serves the page (see [Plan B](#plan-b-without-the-internet)); `npm run party` sets it by itself |
| `&mode=gp` | Game mode: `quick`, `gp`, `endurance` or `rush` (host) |
| `&rounds=N` | Number of rounds, overriding the mode's (host) |
| `&mg=coin-scramble` | Always play this minigame, or a comma list played in turn. Ids: `coin-scramble`, `grid-collapse`, `drag-race`, `lights-out`, `turntable-tumble`, `marshal-says`, `livery-code`, `pit-stop`, `hill-climb`, `pace-notes`, `photo-finish`, `tow-tug`, `racing-line`, `slot-cars`, `annas-watching`, `overpacked`, `incognito`, `sketchy-signs`, `twang`, `paint-the-town`, `boiling-over`, `pack-the-boot` |
| `&rush` | Minigame rush: skip the board and play `rounds` minigames back to back (pairs well with `&mg=`) |
| `&speed=3` | Run the host's game clock faster |
| `&code=TEST` | Fixed room code (host) |
| `&world=bay` | Start in this world (`meadow`, `bay`, `frost`, `nye`, `riviera`, `alpine`, `uppsala`); otherwise the last one picked (Meadow the first time) |
| `&look=poster` | Another look for the New Year's Eve map (with `&world=nye`, also with `?demo`): `film`, `poster`, `ginger` or `clay`. Without it the map is Model Town (`model`) |
| `?looks` | Flip between those looks live, from the game's cameras: keys 1–5 pick a look, left and right the camera, F sets off fireworks, H hides the buttons. `?looks=poster` opens on one |
| `&lab` | Load the world lab (`window.__lab`), used by `tools/worldlab` |
| `?funlab` | Load the minigame fun lab (`window.__funlab`), used by `tools/funlab` |
| `?anna` | Boten Anna viewer: the 3D model on a turntable with pose buttons, and her 2D poses |
| `&fx=low` | Low graphics: no bloom/post-processing, smaller shadow maps, fewer trees and a coarser terrain (for weak laptops) |
| `&fixedres` | Keep the picture's quality fixed (the host otherwise draws less while the frame rate is low) |
| `&adapt` | Let it adapt in an automated browser too, where it is off |

Example: open `http://localhost:5173/?host&net=local&code=TEST` in one tab and
`http://localhost:5173/?room=TEST&net=local` in a few others.

## Architecture

```
src/
  main.js                 routing: landing / host / controller / demo
  demo/demo.js            the single-device demo page: host and controller frames side by side
  styles.css              all UI styles + CSS palette tokens
  net/transport.js        PeerJS, local and Wi-Fi-only transports, heartbeats, room codes
  shared/
    palette.js            brand colour tokens
    constants.js          car paints, liveries, tyres, prizes, limits, car validation
    carSvg.js             2D side-view car (avatars, garage preview) + UI icons
    svenska.js            Swedish endings: whose, how many, which place, numbers and lists of names
    store.js              what the browser remembers, also where it isn't allowed to
    polyfills.js          the few things that older phones don't know
    annaSvg.js            Boten Anna as SVG: every pose, or head only
    doodle.js             the paints and brush strokes of Sketchy Signs, for the phone and the billboard
    luggage.js            the pieces of Pack the Boot, for the phone and the big screen
    raceReport.js         the race report as a 1080×1350 picture, shared or downloaded
  host/
    game.js               the authoritative game state machine (lobby → turns → minigames → finale)
    engine.js             renderer, post-processing, sky, frame loop, game-time tweens/waits
    hud.js                2D overlay UI (lobby, timing tower, banners, results, Anna's speech bubble)
    scale.js              makes the overlay's text and cards larger in a TV-sized window
    turnRules.js          board rules: Slipstream, the trophy tow, DRS, team radio cards, the pit-lane
                          shop, the final-lap twist (mixed into the game)
    crowd.js              everyone's moments: reactions, pit-wall bets, Anna's quiz, the
                          minigame vote (mixed into the game)
    raceStats.js          what each driver did, for Anna's awards and the race report (mixed in)
    resume.js             race resume: saves the race before every turn and minigame, the
                          card that asks whether to go on, restores it after a reload (mixed in)
    practice.js           practice laps for minigames most drivers haven't played (mixed in)
    late.js               drivers who join while the race is on (mixed in)
    company.js            is anybody there? The race waits when every phone is away (mixed in)
    rescue.js             the safety net: every minigame on a clock of its own, and what happens when
                          a minigame, a turn or the picture breaks (mixed in)
    showtime.js, curtain.js  scene changes behind the curtain, and the winner's moment
    midnight.js           New Year strikes on the last lap of the New Year's Eve map
    lens.js               the shallow focus of a close-up lens
    poll.js               a question everyone answers at once, phones and bots
    quiz.js               Anna's quiz questions
    route.js              distances and routes on the space graph
    annaLines.js          what Boten Anna says, per moment, and her minigame teasers
    annaViewer.js         the ?anna viewer page
    sfx.js                tiny synthesized sound effects and the engine hum, how loud it all is, and what
                          happens when the same sound comes many times at once
    music.js              synthesised music: a step sequencer with four moods (the lobby one is
                          the main-menu theme, with a lead melody)
    bots.js               demo bot drivers: names, cars, skill levels, and every decision they make
    world/circuit.js      the circuit layouts (classic, meadow, bay, frost, nye): control points, spline,
                          space positions, start line, pit-lane shortcut on any side and at any angle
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
      meadow.js           clay map: farm island in the sky (layout `meadow`)
      bay.js              clay map: island in the sea (layout `bay`)
      frost.js            clay map: snowy valley in the mountains (layout `frost`)
      nye.js              the New Year's Eve map in clay (`&look=clay`): night look, the countdown
                          clock and fireworks driven by the rounds (`onRound`), Anna's hat
    world/clay/           the clay look, shared by the clay maps:
      toolkit.js          lumpy geometry, rounded boxes, bump and stripe textures
      kit.js              the clay material (sheen, thumbprint bump), batching per material,
                          clayify()/unclay() to restyle cars, Anna and the dice and back again
      parts.js            clay track and kerbs, spaces, pit lane, start gantry, grandstands, trophy
      props.js            clay trees, houses, farm, seaside and winter props, clouds, mountains
      uppsala.js          clay Uppsala for its New Year's Eve: cathedral, castle, bell tower, mounds, river
                          with quays and bridges, town houses with lit windows, Christmas tree,
                          market stalls, skating rink, lamps and light pools, countdown clock
      fireworks.js        clay fireworks: rockets, peonies, rings, willows and sparklers as beads in
                          one instanced mesh, with a coloured flash; calm, party and finale modes
      world.js            `ClayWorld`: palette, light, island/sea/valley ground, grandstand spots,
                          and the scenery pass that keeps the track, cameras and Anna clear
    world/nye/            the New Year's Eve map: one town and circuit, drawn four ways. The game
                          uses Model Town; `&look=` and `?looks` show the others
      plan.js             the town plan: streets, squares, rink, market, river, cathedral and its
                          stairs, castle hill, lamps, people, trees and the shape of the snow
      pen.js, kit.js      drawing tools, and everything built with them: town houses with shop fronts,
                          landmarks, stalls, people, trees, the track, spaces and start gantry
      pictures.js, atlas.js  the drawings on them (shop windows, signs, clock faces), packed in one texture
      fields.js           baked maps of the ground's height and lamp light, and the one shader every
                          look paints its materials through (hooks for colour, light, fog and grain)
      palette.js, focus.js  the town's colours and year; soft shade and sharp name tags under a lens
      town.js             `TownWorld`, the map itself: builds the plan, follows the race (`onRound`) and
                          dresses cars and Anna; a look overrides its palette, light and materials
      show.js             the fireworks: when and where they go up, and the ones made of sparks
      film.js             Blue Hour: a frame from an animated film
      model.js            Model Town, the look the game uses: handmade on a table, seen through a
                          close-up lens (`host/lens.js`)
      poster.js           Screen Print: a travel poster printed in ten inks
      ginger.js           Gingerbread: the whole town baked and iced
    world/model/          the workshop behind Model Town, the minigames, the podium and the vehicles:
      craft.js            the materials: card with cut edges, felt snow, bottle brushes, peg dolls,
                          beech, painted wood, brass, the table lamp and the painted sky
      stage.js            `makeSet()`: a scene with a table, a lamp, a lens and a sky to play on
      props.js            what stands on the sets: roads, tyres, grandstands, tents, streets, trees,
                          hills of stacked card, trains, boats, and the tools on the table
      household.js, fair.js  more for the same `stage.kit`: things from round the house (books, mugs,
                          controllers), and a Swedish summer (birches, a maypole, hay, lemonade)
      luggage.js          what the drivers pile on their roofs in Overpacked
      effects.js, pops.js wadding smoke and splashes, paper sparks and confetti; fireworks on wires
      toys.js             the five vehicles as wooden toys, with their drivers and stickers
    world/uppsala.js      lays out the town, river, roads, countryside and woods for Uppsala
    world/car.js          puts a player's vehicle on the track: wheels, steering, rider, smoke, name tag
    world/textures.js     procedural canvas textures (asphalt, kerbs, pads, banners, facades…)
    world/podium.js       the prize-giving in the model town's square
    world/anna.js         Boten Anna, the race director, in 3D
    minigames/            one file per minigame + registry (index.js) + shared helpers (common.js)
    minigames/hillPhysics.js  the side-view car physics and terrain generator for Hill Climb
    minigames/boxes2d.js  boxes and balls that fall, stack and topple, for Overpacked
    minigames/bootPuzzles.js  makes boots and luggage that are known to fit, for Pack the Boot
    minigames/doodles.js  the words of Sketchy Signs, and how the bots draw them
    lab/                  world lab (lab.js, score.js) and minigame fun lab (funlab.js, funscore.js)
  controller/
    controller.js         the phone UI (garage, roll, quiz, vote, shop, pit wall…): renders the host's "view"
    pads.js               minigame phone pads: flags, pedals, livery, pit, notes, estimate, tug, draw
    toyPads.js            more pads: the trigger, the lever, the rubber band and the sketch pad
    packPad.js            the open boot of Pack the Boot
    padKit.js             what the pads are built from: presses, sharp canvases, sending while you move
    joystick.js           touch joystick
tools/
  party.mjs               plan B: serves the game from this computer, without the internet
  worldlab/hillclimb.mjs  world lab runner: review, compare, hill-climb a world's look
  funlab/funlab.mjs       fun lab runner: simulate minigames with bots, score them, tune them
  boardlab/boardlab.mjs   board lab: simulate whole board games with bots, test rule ideas
  models/build-kits.mjs   builds public/models/kits/<world>.glb from the CC0 model packs
```

- **The host is authoritative.** Phones are thin clients: they send inputs
  (`{t:'act', kind:'roll'}`, `{t:'car', car}`, `{t:'joy', x, y}`, `{t:'tap'}`, …) and render the
  screen the host tells them to (`{t:'view', view:{screen:'roll'}, me:{coins,car,…}}`).
- **Cars:** a car is `{ type, primary, accent, livery, number, tyre, helmet }`. `VEHICLES` in
  `shared/constants.js` lists the vehicle types with the tabs and liveries each one offers. The
  host validates every change (`sanitizeCar`) and keeps paint colours unique.
- **3D models:** the vehicles are drawn in code (`world/model/toys.js`), and their pictures on the
  phones and in the standings (`shared/carSvg.js`) from the same measurements. `public/models/kits/`
  has one GLB of CC0 models each for Riviera and Alpine, which the host loads before building the
  board; see `public/models/CREDITS.md`.
- **Reconnects:** each phone gets a player id (kept in session/local storage). If a phone
  sleeps or reloads it rejoins as the same player; the host re-sends its current screen.
  Drivers who stay offline get their turns played automatically, and votes, bets, the quiz and
  the minigame ready-up stop waiting for them. In the lobby, a phone that stays offline for 30
  seconds leaves the grid, or at once when somebody else needs the seat or the name. A phone hangs
  up when its page closes, so the host knows right away; from one that falls asleep it hears
  nothing for ten seconds. A reloaded host reopens the same room code (kept for the tab, with a
  key of its own, so that nobody else can take the room meanwhile), and a phone keeps trying to
  reach it for 45 seconds before it asks for a new code.
- **Names and cars:** two drivers can't share a name: the second "Ada" joins as "Ada 2". A phone
  remembers the car it built (localStorage) and brings it to the next race; if its paint is
  taken there, it gets a free colour.
- **Peer ids:** the host registers as `rallyparty-v1-<CODE>` on the PeerServer; phones connect
  to that id.

## Worlds

The host or the first player to join (from the phone garage) picks the world in the lobby.
A new host starts in Meadow, then remembers the last choice. Switching rebuilds the board and the
scenery. The clay maps and Uppsala NYE each have their own circuit shape, but every circuit has 54
spaces, a fork into a 6-space pit lane and the same rules, so the game plays the same. The board
lab scores all five layouts alike: about 91 for 2 drivers, 99 for 3 and 4, and 93 to 98 for 6,
where two samples of the same layout differ about as much as the layouts do.

### Clay maps

Built in code with no model files. The clay look is matte, slightly lumpy shapes with a
thumbprint bump texture and a soft sheen at the edges, with no bloom and neutral tone mapping so
the colours stay as painted. Static scenery is merged per material to keep draw calls low.
Cars, Anna and the dice are restyled in clay while a clay map is picked, and put back when you
switch to one of the other worlds.

| Map | Setting | Circuit (`LAYOUTS` in `circuit.js`) |
| --- | --- | --- |
| Meadow | farm island floating in the sky | H shape, clockwise, 374 m; pit lane down the west side skips the west loop |
| Bay | island in the sea | anticlockwise, 330 m; pier loop on the west, diagonal pit lane across the east |
| Frost | snowy valley ringed by mountains | start on the back straight, clockwise, 354 m; a zigzag of switchbacks, pit lane along the front |

**Meadow**

![Meadow: overview and lobby](docs/worlds/meadow.jpg)

**Bay**

![Bay: overview and lobby](docs/worlds/bay.jpg)

**Frost**

![Frost: overview and lobby](docs/worlds/frost.jpg)

### Uppsala NYE

New Year's Eve in Uppsala as a **model town**: made by hand on a table, lit by one warm lamp and
photographed through a close-up lens. Built in code with no model files, like the clay maps. The
circuit (layout `nye`) is a dog-bone, clockwise, 339 m: two loops joined by a pinched waist, with
the start on the front of the waist and the pit lane straight across the back.

The game drives the night: the clock tower shows a quarter to eleven in the lobby and eleven when
the race starts, then moves on each round until it strikes midnight on the final round. Fireworks
go up often in the lobby and now and then during the race, in quick volleys at the start lights,
trophy buys and fan-zone parties, and fill the sky from midnight on.

![Uppsala NYE: the midnight finale and the lobby](docs/worlds/nye.jpg)

The same town and circuit can be seen in four other looks, live at `?looks` or in a race with
`&look=`: Blue Hour (an animated film at dusk), Screen Print (a travel poster in ten inks),
Gingerbread (baked and iced) and Clay.

### Riviera, Alpine and Uppsala

These three share the classic circuit.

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

## Fun lab

A computer can't feel fun, but it can measure the ingredients. `src/host/lab/funlab.js` plays a
minigame headless hundreds of times (no rendering, a simulated clock) with bots of different
skill on the real game code, and `funscore.js` scores the results out of 100:

| Ingredient | What it checks | Good band |
| --- | --- | --- |
| pace | median length | 25–60 s (per-game goals allowed) |
| skill | better bots place higher (rank correlation) | 0.35–0.8 |
| upsets | the weakest bot beats the strongest | 12–45 % of games |
| favourite | the strongest doesn't always win | 20–70 % |
| clear winner | no ties for first | < 4 % |
| tension | the lead changes, and the half-time leader doesn't always win | 1–8 changes, 12–60 % comebacks |
| active | eliminated or waiting players aren't left watching | < 25 % of player time |
| checks | game-specific balance, e.g. truck win rate, vehicle fairness, gotcha rate | per game |

Teams count as one side (their average skill), so 2-vs-2 games are judged fairly. Each
minigame brings a `bot(game, player, skill, rng)` that plays through the same `input()`
messages a phone sends, with human-like reaction times, memory spans and mistakes. Its tuning
numbers sit between `// lab:tuning:start` and `// lab:tuning:end`, and the runner can
hill-climb them:

```bash
npm run dev                                              # in another terminal
node tools/funlab/funlab.mjs                             # every minigame with a bot
node tools/funlab/funlab.mjs tow-tug --sims 80           # one minigame, more games
node tools/funlab/funlab.mjs pit-stop --tune --iters 20 --write
```

Reports go to `tools/funlab/out/`. The numbers caught real design problems while building the
minigames: a pit-stop race where the fastest crew always won (fixed with points per stop
and a double-points final stop), a tug-of-war tiebreak that quietly favoured the fastest tapper,
a memory game that ran 90 s (fixed with fresh, faster-growing stages), and a luggage-stacking game
that looked like a lottery (fixed with bags that straighten up in the air, a wider swing, and bots
that have learned how to pack).

The lab also reads the phones. Bots play without looking at a screen, so they would never notice a
button that stays grey for ever. A few times a second the lab compares what each phone was last sent
with what the game would send now, and prints `PHONES OUT OF DATE: wait 2.5s` when they differ.

## Board lab

`tools/boardlab/boardlab.mjs` does for the board game what the fun lab does for minigames. It
plays thousands of headless board games with bots in a few seconds, with no browser. The board
(space types, the fork, the pit lane and the trophy spots) is read from `board.js`, and the
trophy price and minigame prizes from `constants.js`. It measures how often the best player
wins, how often the driver last at halfway comes back, how late the title is decided, how many
drivers finish without a trophy, how many titles come down to coins, and how long a game takes.
These combine into a fun score out of 100.

Rule ideas (Anna's awards, a trophy that moves towards last place, last-place dice, two
trophies, two dice, items and more) are switches in the simulator, so they can be tested before
anyone builds them. `BASE` is the game before the party rules and `CURRENT` is the game as
built:

```bash
node tools/boardlab/boardlab.mjs                          # before vs as built, 2/3/4/6 drivers
node tools/boardlab/boardlab.mjs --package                # as built, minus one rule at a time
node tools/boardlab/boardlab.mjs --ablate                 # each rule idea on its own
node tools/boardlab/boardlab.mjs --try '{"trophies":2}'   # a rule set against the current rules
node tools/boardlab/boardlab.mjs --climb 200              # hill-climb rule sets
node tools/boardlab/boardlab.mjs --layout bay             # the same on another circuit layout
# options (defaults): --players 4 --rounds 10 --games 3000 --seed 7 --layout classic
```

As built, with 4 drivers and 10 rounds, the fun score goes from 76 to 99: drivers who finish
without a trophy drop from 45% to 5%, the driver last at halfway wins 17% instead of 8%, and the
title is settled later. A Grand Prix takes about 24 minutes in the model.

The bots, the pacing times and the fun-score weights are a model, so treat the numbers as a
guide and confirm with real players. The findings and the ranked list of improvement ideas are
in [`docs/improvement-ideas.md`](docs/improvement-ideas.md).

## Adding a minigame

Create `src/host/minigames/myGame.js`:

```js
import { rankBy } from './common.js';
import { createCar } from '../world/car.js';
import { makeSet } from '../world/model/stage.js';

class MyGame {
  constructor(ctx) {            // ctx: { engine, hud, sfx, players, setView, feel, float, sim }
    const board = [-24, 24, -18, 12];                       // x0, x1, z0, z1
    const { scene, camera, stage } = makeSet({ sim: ctx.sim, box: board, sun: { size: 18 } });
    Object.assign(this, { ctx, scene, camera, stage });
    const { kit } = stage;                                  // everything that stands still: see props.js
    stage.table();
    stage.base(board, { plate: 'MY GAME' });
    kit.road(-8, 8, -18, 12);
    kit.grandstand(-12, -2, Math.PI / 2, 14);
    kit.street([10, -17], [24, -17]);
    kit.brush(13, 2, 1.4);
    stage.sky();
    stage.finish();                                         // builds it, with light and shade on the ground
    this.cars = ctx.players.map((p, i) => {
      const car = createCar(p, { label: true });            // dressed for the set as soon as it is on it
      car.position.x = (i - (ctx.players.length - 1) / 2) * 3.4;
      scene.add(car);
      return car;
    });
    camera.position.set(0, 13, 22);
    camera.lookAt(0, 0, -1);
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

Then add it to `MINIGAMES` in `src/host/minigames/index.js`. For what moves, `stage.solid((pen, kit)
=> …)` draws a thing as its own mesh, `stage.many(draw, count)` draws many of the same, and
`stage.lamp()` is a lamp that can be switched. With `sim: ctx.sim` the fun lab gets a stand-in set
that takes every drawing call and draws nothing. `wide` (say 1.6) is how wide the picture has to be,
as width over height, to show every driver: a narrower screen, such as the demo on a phone held
upright, then shows the same width smaller instead of cutting off the sides. Useful helpers in
`common.js`:
`createBodies`/`stepBodies` (joystick-driven cars with bumping; it returns who hit whom, and how
hard), `makeParticles`, `makePops`, `makeConfetti`, `makeShake`, `makeCrown`, `pairTeams`, `chipsHud`,
`phoneLine` (a line of text on the phone, sent only when it changes) and `inkOn` (letters that can be
read on a driver's colour); `ctx.float(pos, html)` pops floating text over a 3D point. Whenever
something happens to a driver, call `ctx.feel(player, 'Got X!', 'good')`: their phone buzzes and
flashes the word (`good`, `great`, `bad`, `out`, `win`, or `tick` for a small buzz without a word).

Optional hooks: `onCountdown(k)` runs during the 3-2-1-GO, and `ownStart: true` skips it.
`ownEnd: true` skips the ”KLART!” at the end (`endWord` says something else there). The winner's moment finds the winner's car by itself;
`victory(winners)` can return the cars to film instead, or `{ cars, box, turn, tilt, come }`, where
`come(k)` brings them where they should be as k goes from 0 to 1 (a car with `userData.enter` drives in
from that many metres away). Phone control layouts: `joystick`, `joystick-jump` (with `btn` and `cool` for a labelled button with a
cooldown), `mash`, `lights`, and in `controller/pads.js` `flags`, `pedals`, `livery`, `pit`,
`notes`, `estimate`, `tug` and `draw`, in `controller/toyPads.js` `trigger`, `lever`, `sling` and
`sketch`, and in `controller/packPad.js` `pack`. A view with the same `controls` and `rev` updates in
place; change `rev` to re-render the pad. Let `view(player)` say what the phone should show right now,
and call `ctx.setView(player, this.view(player))` whenever that changes: a phone that reconnects gets
the last view it was sent. Add a `bot` (and optionally `labState`, `labExtra`, `labChecks`, `labGoals`,
`tuning`, `tuningRanges`) to tune it in the fun lab.

## Deploying

It's a static Vite site: `npm run build` produces `dist/`. On Vercel the defaults work
(framework preset **Vite**, build command `npm run build`, output `dist`).

Networking notes:
- By default PeerJS uses its free public signalling server (`0.peerjs.com`). It's fine for
  casual play but has no uptime guarantee. For reliability, run your own
  [PeerServer](https://github.com/peers/peerjs-server) and set the `VITE_PEER_*` variables
  (see `.env.example`).
- While that server doesn't answer, the big screen says **Opening a room…** and keeps trying. During
  a race it isn't needed: everyone who is in stays in, and the host signs up again by itself so that
  others can still join. The host also checks now and then that phones can find it.
- WebRTC usually connects directly. Where it can't (mobile data, a guest network that keeps its
  phones apart), PeerJS's free relay carries the messages. Set the `VITE_TURN_*` variables to use
  a relay of your own instead.

### Plan B: without the internet

If the pairing server is down, or the party has no internet at all, the laptop can serve the game
itself (Node 20.19 or newer):

```bash
npm install
npm run party
```

It builds the game and prints the address for the big screen. The phones scan the code there as
usual, on the same Wi-Fi as the laptop, and their messages go by way of the laptop
(`tools/party.mjs`, `?net=lan`) instead of WebRTC. One difference: a page without https may not keep
a phone's screen on, so set a longer auto-lock.

## Roadmap ideas

The ranked list, with evidence from the board lab, is in
[`docs/improvement-ideas.md`](docs/improvement-ideas.md). Older notes:

- More minigames: the extras in [`docs/minigame-ideas.md`](docs/minigame-ideas.md)
- More circuits, more worlds (a neon night city, a desert canyon), a night version of each world
- Anna's voice (E1) and the other ideas not built yet in the ranked list
