# Minigame ideas

A ranked shortlist of minigames to add next, from research into what players love in
Mario Party, LEGO Party! and Wordle-style daily games ("dles"). Every idea is an **original
Grand Prix take on a proven mechanic**: the mechanics are borrowed, the names, art and
rules are our own. They're designed for our setup: phones as controllers (joystick, buttons,
taps, reaction, and new: slider, touch-drawing, tilt), one shared screen, 2–6 players, 30–60 s.

We already had: **Coin Scramble** (collect), **Grid Collapse** (last one standing on dropping
tiles), **Drag Race** (tap mashing) and **Lights Out** (reaction).

> **Status:** ideas 1–9 are now in the game, each balanced in the [fun lab](../README.md#fun-lab).
> Changes made while building them are noted under each idea. After them came
> [the funny nine](#the-funny-nine), which are in the game too: 22 minigames in all. Paddock
> Connections (10) was turned down. The extras below are still open.

## What the research says

**Mario Party.** The minigames fans keep naming are simple, physical and readable at a glance:
- **Bumper Balls** (riders on balls bump each other off an island): #1 in TheGamer's N64 and
  Superstars rankings.
- **Hexagon Heat** (get to the panel whose colour is shown; last one left wins): #2 in
  TheGamer's N64 ranking.
- **Crazy Cutter**, **Shy Guy Says** (raise the flag the leader raises; last one left wins),
  **Face Lift** (match a face; closest wins).
- **Platform Peril** (hop along platforms that fall), **Tug o' War** (1-vs-3), **Paths of Peril**.
- **Booksquirm** and **Mushroom Mix-Up** (find the safe spot fast without getting blocked).
- **Eatsa Pizza** and **Hotel Goomba** (Digital Trends' best puzzle game).
- **Bumper Brawl** (Super Mario Party).

In **Super Mario Party Jamboree** editors picked:
- Camera-Ready, Tiny Triathlon, Sandwiched.
- Rosalina's Radical Race, Lumber Tumble.
- All the Marbles, Income Stream (1-vs-3), Prime Cut (2-vs-2).

Its reader polls had small samples. A MarioWiki poll of 924 votes put the 4-player
free-for-all as the favourite category, with 52.7%.

**LEGO Party! (2025)** has 60 minigames:
- **Dirtbike Dash** is the one reviewers single out most: a Trials-like ride over steep hills
  without crashing.
- Others named are Bungee Boogie (a floating stage moving at random), Museum Mayhem,
  Rumble Rally and Bricknado (the developers' favourites), a unicycle balance race, and
  jumping a spinning tentacle until one player is left.

Its structure ideas are worth stealing:
- Players **vote for the next minigame** by standing on one of three tiles, or a random one.
- **Minigame placing sets the turn order** for the round.
- Modes: **Minigame Rush** (a themed run), free play and **Score Chaser** (high scores).

Criticism was that some games are hard on younger or less experienced players, so short,
simple controls matter.

**Dles.** A catalogue of 544 daily web games counts its categories:

| Category | Games |
| --- | --- |
| Words | 188 |
| Video games | 67 |
| Maths and logic | 50 |
| Movies and TV | 39 |
| Geography | 32 |
| Music | 27 |
| Trivia | 27 |
| Sports | 23 |
| Estimation | 12 |
| Vehicles | 4 |

The titles editors cite most are Heardle, Worldle, Globle, Nerdle, Framed and Waffle, besides
Wordle and Connections. Four patterns carry over to a party:
- **Hidden answer plus feedback per guess:** Wordle, Globle's "how close", Hexcodle.
- **Progressive reveal, where guessing early scores more:** Framed, Heardle, Bandle.
- **Estimation, closest wins:** Costcodle, Angle, TimeGuessr. Everyone answers at once, so
  nobody waits.
- **Grids and groups:** Connections, the "Immaculate Grid" games.

Car dles exist too (Cardle, CarGuesser).

## Top 10 for RallyParty

| # | Minigame | Inspired by | Format | Phone | Effort |
| --- | --- | --- | --- | --- | --- |
| 1 | **Turntable Tumble** | Bumper Balls, Bumper Brawl | free-for-all | joystick + boost | S |
| 2 | **Marshal Says** | Shy Guy Says | free-for-all, elimination | 5 flag buttons | S |
| 3 | **Livery Code** | Wordle, Mastermind | free-for-all, simultaneous | colour picker | S–M |
| 4 | **Pit Stop Panic** | LEGO Party rhythm/cooking games, Jamboree 2-vs-2 | 2-vs-2 (or free-for-all) | button prompts | M |
| 5 | **Hill Climb** | LEGO Party's Dirtbike Dash | free-for-all, side by side | tilt + throttle | L |
| 6 | **Pace Notes** | memory challenges; rally co-drivers | free-for-all | arrow pad | S |
| 7 | **Photo Finish** | Costcodle, Angle, TimeGuessr | free-for-all, simultaneous | slider | S |
| 8 | **Tow Truck Tug** | Tug o' War (1-vs-3) | 1-vs-3 | tap / spin | S–M |
| 9 | **Racing Line** | Crazy Cutter | free-for-all, simultaneous | touch-draw | M |
| 10 | **Paddock Connections** | Connections | free-for-all, simultaneous | 16-tile grid | M (content) |

Ranked by how proven the mechanic is, how well it fits phones and the racing theme, and how
cheap it is to build on what we have. "S" reuses existing code almost entirely.

### 1. Turntable Tumble
All cars start on a big round turntable (the harbour's car ferry, a mountain helipad). Push
each other off with the joystick; a short-cooldown **boost** button rams. The platform
slowly turns and shrinks. Last car on wins; the order of falling sets the places.
*Why:* the most-loved Mario Party game is exactly this, and it's instantly readable on a TV.
*Build:* `createBodies`/`stepBodies` already do car physics and collisions (Coin Scramble,
Grid Collapse); add knock-back, a ring edge and falling.
*Built as:* a harbour car-ferry turntable that spins up and drops its rings; knocked-out players become gulls that drop tyres on the survivors, so nobody waits around.

### 2. Marshal Says
A track marshal on a gantry waves a flag: green, yellow, blue, red or chequered. Hold up the
same flag on your phone before the beep. Then come twists: "**no** flag when it's red and
yellow", decoys, two flags at once, faster and faster. A wrong flag or a late one puts you
out; last one standing wins.
*Why:* a perfect party "gotcha" with dead-simple controls, and it teaches the flags.
*Build:* five buttons on the phone (the controller already renders button pads); a marshal
model and flag animation on the host.
*Built as:* calls get trickier over time: decoys from call 3, two flags from call 7, "anything but…" from call 10, shuffled buttons from call 6, and the slowest correct flag is out from call 9.

### 3. Livery Code
A mystery livery of five colour stripes. Everyone guesses at the same time on their phone and
gets Wordle feedback per stripe: right colour in the right place, right colour in the wrong
place, or not in it. Fewest guesses wins, with time as the tiebreak. The TV shows each
player's feedback rows filling in, without their colours, so the room can follow the race.
*Why:* the most famous daily-puzzle loop, made simultaneous so there's no waiting, and
themed on our own paint swatches.
*Build:* phone-only UI plus a host board of result rows; reuse `PAINTS`.
*Built as:* five stripes from seven paints (four from six was cracked in about three guesses), ranked by solve time rather than guess count (guess count alone was mostly luck), with a 15 s last call after the first solve.

### 4. Pit Stop Panic
The car rolls into the box and four wheels need changing. Each player gets a prompt sequence
(wheel gun ↻, pull, fit, wheel gun ↺, thumbs up) and must tap it in order and in time. In
2-vs-2 one player runs the wheel gun and the other the jack and tyres, and the team with the
fastest stop wins.
*Why:* team games are a staple of Mario Party, and this is *the* racing ritual (it's already
on our roadmap).
*Build:* new prompt-pad phone screen; a pit box scene from the pit-lane pieces. It's the first
team format: placing by team.
*Built as:* gun, off, on per wheel, then the jack and the lollipop; points for each stop's release order with a double-points final stop (a single long race always went to the fastest crew); buttons reshuffle every wheel from the second stop.

### 5. Hill Climb
A side view of a lumpy hillside, one lane per player. Throttle with your thumb and **tilt the
phone** to keep the nose down; flip over and you respawn a few metres back. The highest point
reached in 45 s wins. Bicycles and scooters wobble more, vans are slow but stable.
*Why:* LEGO Party's best-reviewed minigame is this, and phone tilt makes it physical.
*Build:* a small 2D rigid-body sim (car body plus two wheels); `DeviceOrientation` needs a
permission tap on iOS. The biggest build here, but very replayable as a "Score Chaser".
*Built as:* GAS/BRAKE pedals instead of tilt (no iOS permission prompt, and the pedals tilt you in the air), mud pits and kickers, per-vehicle handling balanced in the lab, and a 10 s last call after the first car reaches the summit.

### 6. Pace Notes
The co-driver reads a stage: "left 4, right 2, hairpin left, jump…", shown and spoken. Repeat
the notes on an arrow pad in order. Each round adds a note; a mistake puts you out.
*Why:* a memory game with a perfect rally fit; zero dexterity, so it's fair to every age.
*Build:* phone arrow pad; host shows a car driving the stage while notes pop up.
*Built as:* a fresh stage every round (repeating one growing sequence ran 90 s), stages 3, 4, 5, 6, 8 and 10 notes long, one life, and a reprieve if everyone misses the same stage. A wrong note puts the car in a spin and the signpost on its back.

### 7. Photo Finish
Quick-fire estimation rounds, everyone answering on a slider at once:
- How fast was that car?
- How long was this lap?
- How tight is this corner, in degrees?
- How many coins are in the pile?

Closest gets the most points; the TV reveals everyone's pins on the scale.
*Why:* dle estimation games are pure party fuel, need no skill or controls, and the reveal is
the fun.
*Build:* a phone slider and a host reveal animation; questions come from our own game, so
there's no content to license.
*Built as:* four of five rounds: speed trap, coin pile, corner angle, blind stopwatch and counting the gold car's laps. 5/3/2/1 points plus a bullseye bonus.

### 8. Tow Truck Tug
One player drives the tow truck, the other three are hitched to the other end of the rope over
the gravel trap. The fastest-alternating taps (or circular swipes) pull. The truck has a
"winch" burst to offset the 3-on-1.
*Why:* adds the classic 1-vs-3 format; huge comeback potential.
*Build:* reuse Drag Race's tap input; balance is the work.
*Built as:* alternate LEFT/RIGHT taps to heave, the truck's engine does part of the pull, and the truck goes first to whoever is behind on the board; ties also go to the player behind.

### 9. Racing Line
The TV shows a corner from above. Everyone traces their racing line with a finger on their
phone, then the lines replay as ghost cars: smoothness and apex accuracy score, and cutting
the corner is penalised.
*Why:* a touch-native drawing game, and watching the ghosts race is great TV.
*Build:* touch capture on the phone; score against our own spline of the corner.
*Built as:* three of five corners; a speed-profile model (cornering grip, braking, gravel) times each line, everybody's car drives its line at the same time with the camera on their tail (a messy line gets lost in the trees), and an optimised ideal line is shown afterwards.

### 10. Paddock Connections
Sixteen tiles: flags, tyre compounds, car parts, world landmarks, vehicle types. Find the four
groups of four. The first to finish without mistakes wins; three mistakes and you're out.
*Why:* the most popular daily word game after Wordle, made racing-themed and simultaneous.
*Build:* phone grid UI; the real work is writing puzzles.

## The funny nine

The second batch had one question to answer before anything was built: does it sound funny when you
describe it to somebody? All nine are in the game.

| Minigame | The joke | What you do | What the fun lab and the tests changed |
| --- | --- | --- | --- |
| **Slot Car Sprint** | You race toy cars round somebody's coffee mug, and the fastest one leaves the track first | Hold the trigger, let go before the bends, four laps | Whoever is behind gets a little more current, so one crash doesn't decide it |
| **Anna's Watching** | A whole street of racing cars tiptoeing. Over bubble wrap | Push the lever gently: noise makes Anna count faster, and she catches everyone who is still rolling | One count for everybody, so the loudest driver ruins it for all. Sometimes she nearly turns, and counts on: "två… och lite till…" |
| **Overpacked** | A piano, a mattress and a moose on the roof of a bicycle. Then a speed bump | Tap to drop swinging luggage onto your roof rack for 32 s; what stays on counts | Bags straighten up in the air and the rope swings wider, so packing well pays off |
| **Incognito** | Two dozen camper vans in the same hat and false moustache, and you don't know which one you are | Find yourself without giving it away, ram the other drivers, leave innocent vans alone | A cake for the bold, worth 1 point. Innocent vans like cake too, so it isn't a sure sign |
| **Sketchy Signs** | Your drawings, on a billboard | Paint a secret word in 25 s, then guess everybody else's | The four answers look alike when drawn in a hurry (snowman, penguin, ghost, bowling pin) |
| **Twang!** | Being fired along a school desk by a rubber band | Pull back, aim, let go; everyone flies at the same moment | Three targets, the last one counts double, and knocking somebody out of the middle is allowed |
| **Paint the Town** | A perfectly white town, and you with a paint roller | Paint over everything, and around houses to own them | A moose statue that counts double, balloons, and a street sweeper halfway through |
| **Boiling Over** | A whistling kettle stuck to your roof with jam | Bump somebody: now it is theirs. Don't be wearing it when it blows | Whoever is out comes back as a wasp that stings the dry drivers dizzy, so nobody just watches |
| **Pack the Boot** | Grandma. "One more thing!" | Fit the luggage into the boot like a puzzle and slam the lid, three times | The computer counts in how many ways a boot can be packed, and throws away brain-teasers and walkovers |

## Also worth trying
- **Colour Call:** a Grid Collapse variant in the spirit of Hexagon Heat: the board flashes a
  livery colour, only those tiles stay up.
- **Kerb Hop:** a Platform Peril / Paths of Peril-style dash across kerb blocks that drop
  behind you.
- **Engine Note:** a Heardle-style game. Which vehicle is that? The clip gets longer each try;
  we synthesise the sounds already.
- **Bungee Podium:** after Bungee Boogie: a floating podium drifts around the arena, and you
  score while you're on it.

## Structure ideas
- **Vote for the next minigame** on the phones (three choices plus random), as LEGO Party
  does.
- **Minigame placing sets the next round's turn order.**
- **Daily Grand Prix:** one shared Livery Code or Photo Finish puzzle per day, playable solo
  from the landing page, with a spoiler-free emoji result to share, the way dles do it.
- **Minigame Rush / Score Chaser:** a quick mode of 5 minigames in a row, and per-minigame
  high scores.
- Keep most games free-for-all (the favourite format in polls), add a few 2-vs-2 and 1-vs-3
  for variety, and keep controls to one or two inputs with a 30–60 s length.

## Sources
- TheGamer: [best N64 Mario Party minigames](https://www.thegamer.com/ranked-n64-best-mario-party-mini-games/), [best in Superstars](https://www.thegamer.com/mario-party-superstars-best-mini-games-ranked/), [14 best of all time](https://www.thegamer.com/mario-party-best-mini-games-ranked/)
- [Digital Trends: the best Mario Party minigames](https://www.digitaltrends.com/gaming/best-mario-party-mini-games/)
- [Twinfinite: top 10 Mario Party minigames](https://twinfinite.net/2017/11/top-10-best-mario-party-mini-games-of-all-time/)
- [WatchMojo: top 10 Super Mario Party minigames](https://watchmojo.com/articles/top-10-best-super-mario-party-minigames)
- [Sweety High: best of Mario Party: The Top 100](https://sweetyhigh.com/read/best-mario-party-top-100-minigames-111617)
- [TheTopTens: best Mario Party minigames](https://www.thetoptens.com/super-mario/mario-party-minigames/)
- [Wikibooks: Mario Party minigames](https://en.wikibooks.org/wiki/Mario_Party/Minigames), [MarioWiki: Mario Party: The Top 100 minigames](https://www.mariowiki.com/List_of_Mario_Party:_The_Top_100_minigames)
- [Nintendo Life: Jamboree favourite-minigames poll](https://www.nintendolife.com/news/2024/10/poll-which-are-your-favourite-minigames-in-super-mario-party-jamboree), [MarioWiki polls](https://www.mariowiki.com/MarioWiki:Polls), [Critical Hits: best Jamboree minigames](https://criticalhits.com.br/dicas/super-mario-party-jamboree-os-melhores-minigames-do-jogo/)
- [Xbox Wire: SMG Studio's favourite LEGO Party minigames](https://news.xbox.com/en-us/2025/09/30/smg-studios-favorite-minigames-from-lego-party/), [FutureFive review](https://futurefive.co.nz/story/game-review-lego-party-xbox-series-x), [GameSpew review](https://www.gamespew.com/2025/10/lego-party-review/), [Smashpad review](https://smashpad.com/lego-party-review/), [Gideon's Gaming review](https://gideonsgaming.com/lego-party-review-breaking-a-genre-stranglehold/), [Steam guide](https://steamcommunity.com/sharedfiles/filedetails/?id=3578990935), [Bleacher Report](https://bleacherreport.com/articles/25254338-lego-party-review-gameplay-impressions-videos-top-modes-and-features)
- [The Dles: catalogue of 500+ daily games](https://github.com/qubit10/dles) (fork of [aukspot/dles](https://github.com/aukspot/dles)), [PC Gamer: games like Wordle](https://www.pcgamer.com/best-games-like-wordle), [TechRadar: Wordle alternatives](https://www.techradar.com/news/games-like-wordle-the-best-spinoffs-and-alternatives)

Most review pages couldn't be opened from the build machine. Facts about them come from
web-search summaries; the dles numbers come from the catalogue's README.
