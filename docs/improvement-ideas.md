# Improvement ideas

A ranked list of ways to make RallyParty better, for picking what to build next.

**Built:** C1, A2, B1, A5, F1, D1, A3, A6, B2, C2 and E2 (marked *built* below; the rules as built
are in the README under [Party rules](../README.md#party-rules)). In the board lab, as built,
with 4 drivers and 10 rounds:

| | Before | As built |
| --- | --- | --- |
| Fun score | 75.9 | 99.1 |
| Driver last at halfway wins | 8% | 17% |
| Drivers with no trophy | 45% | 5% |
| Titles decided on coins | 38% | 31% |
| Winner locked in from | 56% of the way | 77% |
| Minutes (model) | 19 | 24 |

With 2, 3 and 6 drivers the score goes 74 → 93, 77 → 100 and 72 → 95; a 5-round Quick race
goes 71 → 94 (drivers with no trophy 72% → 22%). Taking one rule out at a time (`--package`)
costs the most for the trophy tow (99 → 94), then the awards (97) and predictions (98). Slipstream fires on about 46% of turns. Not built
yet: G1 (networking), E1 (Anna's voice), A10 (two dice) and the rest of the list.

The ideas come from two hill-climbs:

1. **The board lab** (`tools/boardlab/boardlab.mjs`) plays thousands of headless board games
   with bots, on the real board layout, to measure how the rules feel. It tested every rule idea
   on its own, then hill-climbed combinations.
2. **An idea climb** scored 41 ideas on a rubric, improved each one with small mutations
   (shrink, sharpen, merge, reframe), kept the mutations that scored higher, then stress-tested
   the top 15 for risks.

The board lab is a model, not a play test. Its pacing times, its bot skill model and the weights
in its fun score are judgement calls, so read its numbers as "which way and roughly how much",
and confirm the winners with real people.

## Top picks

Effort: **S** is a small change to a few files, **M** is a new system across several files,
**L** is a large feature. The score (out of 100) is the idea climb's; how it is computed is under
[Method](#method).

| # | ID | Idea | What it is | Why | Effort | Score |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **C1** | **Phone reactions** *(built)* | Phone reactions (cheer, laugh, gasp, boo) that pop up over the driver's car on the big screen. Anna answers some ("Calm down, Bob!"), and the crowd cheers or boos each trophy decision. | With 4 drivers each one is active about half the game (43% with 6). The rest of the time their phone says "Watch the big screen!". | S | 85.7 |
| 2 | **G1** | **Deploy and harden networking** | Host it on Vercel with its own signalling server and a TURN relay, so phones on any network can join. | Everything else depends on phones joining reliably. The free PeerJS server has no uptime promise, and phones on mobile data or school and office Wi-Fi often need a TURN relay. The code already supports both (README, Deploying): this is accounts and set-up. Only if the game is not online yet. | S | 85.7 |
| 3 | **A2** | **Slipstream** *(built)* | Last place adds +2, and anyone starting 1-3 spaces behind a car gets "Slipstream! +2" too: a racing moment on top of the catch-up. | Board lab: the driver last at halfway wins 13% instead of 8%. With the tow and awards, 20%. | S | 82.9 |
| 4 | **E1** | **Anna's voice** | Anna reads her lines aloud with the browser's speech engine, pitched like a robot; a mute key. | Anna already has lines for every moment and a talking mouth; hearing her makes her the host, not a caption. Free and offline (Web Speech API). | S | 82.9 |
| 5 | **B1** | **Livelier spaces with Anna's quiz** *(built)* | Swap about a third of the boost spaces for: DRS zone (zoom 3 spaces further) and Anna's quiz (a 10-second question everyone answers on their phone; the fastest correct answer wins 5 coins). Idle phones get something to do. | 32 of the 54 spaces are plain +3 boosts and only 49% of turns have anything happen. The quiz also gives the waiting phones a job. | M | 80.1 |
| 6 | **A5** | **Anna's trophy tow** *(built)* | Anna tows the trophy to just ahead of the last-placed driver and says so ("Cleo, this one is for you!"): the best single rule in the board lab, made visible and funny. | The best single rule in the board lab (fun score 76 → 89): drivers who finish without a trophy drop from 46% to 24%. | S | 77.1 |
| 7 | **F1** | **Game modes in the lobby** *(built)* | Pick a mode in the lobby: Quick race (5 rounds), Grand Prix (10), Endurance (15) or Minigame rush, each with its estimated length ("~20 min"). Anna recommends one for the number of drivers. | The minigame rush already exists behind a URL flag. Short games need the comeback package: today 72% of drivers end a 5-round game with no trophy. | S | 77.1 |
| 8 | **A10** | **Two dice** | Two dice, doubles pay 5 coins and Anna shouts "Doubles!". More of the lap gets driven (+27%). | Drivers cover 27% more of the lap, so trophies get bought more (2.9 → 3.6 a game). Doubles add a moment. | S | 74.3 |
| 9 | **D1** | **Minigame vote** *(built)* | Vote between two, with Anna teasing each; the driver in last place breaks ties. | There are 13 minigames; letting the room choose means more of the ones they like. | S | 74.3 |
| 10 | **A3** | **Anna's awards and race report** *(built)* | Anna presents the two awards on the podium, then a race report (biggest comeback, best minigame streak, unluckiest moment) saved as a picture for the group chat. | Board lab: titles decided on coins drop from 39% to 21%. The report gives every game an ending to share. | M | 72.9 |
| 11 | **A6** | **Final-lap twist** *(built)* | Final three rounds: Anna spins a bonus wheel for last place (coins, a trophy tow or a Turbo), boost spaces pay double and the last minigame pays double. | A finale people remember, and a last chance for whoever is behind. | M | 72.9 |
| 12 | **B2** | **Items: Team radio cards** *(built)* | Three items sold at a pit-lane shop and won on radio spaces: Turbo (extra die), Tow rope (pull the car ahead back 3), Trophy magnet (trophy moves 4 spaces towards you). Hold one, play it from your phone before rolling. Gives the 67 unspent coins a use. | Drivers end with 67 unspent coins each. Items give coins a use and add choices; today the only ones are the fork and "buy the trophy?", which is nearly always yes. | M | 70.4 |
| 13 | **C2** | **Pit-wall predictions** *(built)* | While another driver rolls, everyone else taps a guess (high or low, will they buy the trophy?); right guesses earn 1 coin and Anna names who called it. | Other drivers' turns become something everyone plays, not just watches. | M | 70.4 |
| 14 | **E2** | **Music and engine sounds** *(built)* | Synthesised music with four moods (lobby, board, minigame, podium) and an engine hum when cars drive. | There is no music today, only sound effects, so the board phase is quiet. | M | 70.4 |

The rest of the 35 are in [All ideas](#all-ideas).

**Suggested set.** A2, A5 and A3 together are the *comeback package* below: three rules that
lift the board lab's fun score from 76 to 97. With C1, E1 and B1 the waiting time gets
something to do and Anna gets a voice. Add G1 if the game is not online yet.

## The comeback package

The board lab's biggest finding: a game is about one lap. Ten rounds at an average roll of 5.5
covers about 55 spaces, and the circuit has 54, so each driver passes the trophy about once.
Today, with 4 players and 10 rounds:

- **45%** of drivers finish without a single trophy.
- The driver in **last place at halfway wins 8%** of games (a fair share would be 25%).
- **38%** of titles are decided on coins, not trophies.
- On average the eventual winner takes the lead for good **57%** of the way through, so the
  last third often has little at stake.
- Drivers end with **67 unspent coins** each: the only thing to buy is the trophy, which almost
  everyone can always afford.
- **32 of the 54 spaces** are plain +3 boosts, so only 49% of turns have anything happen.

Three rules fix most of this together:

| ID | Rule | What it does on its own |
| --- | --- | --- |
| A5 | **Anna's trophy tow**: after a trophy is bought, it moves to just ahead of the last-placed driver | Fun score 76 → 89. Drivers without a trophy 46% → 24% |
| A2 | **Slipstream**: last place adds +2 to every roll (the extra +2 for starting just behind a car is for fun; on its own it changes nothing) | Fun score 76 → 83. Last at halfway wins 8% → 13% |
| A3 | **Anna's awards**: two bonus trophies at the end (for example most coins won in minigames, most spaces driven) | Fun score 76 → 87. Titles decided on coins 39% → 21%. The awards are small to build; the race report in A3 is the bigger part |

All three together (4000 games per row, seed 5):

| Drivers | Fun score now | With the package | Last at halfway wins | Winner clear from | Drivers with no trophy | "Not enough coins" per game |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 73.8 | **87.2** | 29% → 50% | 44% → 76% | 29% → 2% | 0.3 → 0.6 |
| 3 | 77.4 | **94.8** | 15% → 29% | 53% → 77% | 39% → 6% | 0.5 → 1.0 |
| 4 | 76.3 | **96.7** | 8% → 20% | 57% → 75% | 45% → 11% | 0.8 → 1.6 |
| 6 | 72.4 | **91.9** | 3% → 10% | 61% → 75% | 55% → 28% | 1.5 → 2.9 |

Each row re-runs the current rules with its own games, so the "now" numbers move by about ±1
between tables. For 4 drivers the package also holds at other lengths: 5 rounds 70.1 → 84.7,
15 rounds 77.5 → 99.4. The best player still wins about as often as before (36% → 38%), so
skill still matters.

**Alternative: two trophies (A1) in place of the tow.** Two trophies on the board, plus
Slipstream and awards, scores about the same (4 drivers: 97.1), and better in short games
(5 rounds: 88.8 against 84.7). It costs more to build, and it more than triples the "not enough
coins" stops (0.8 → 2.5 a game, 4.2 with 6 drivers).

**All four** (tow, two trophies, Slipstream, awards) scores 99.5 with 4 drivers and 99.8 with 3,
but 6 drivers hit "not enough coins" 6.1 times a game (score 87.1). Worth it only with a cheaper
trophy for big groups.

## Board lab evidence

### The current rules

4000 games per row, 10 rounds, seed 5.

| rules | fun score | best player wins | last at halfway wins | winner locked in from | lead changes | trophies bought | drivers with none | decided on coins | "not enough coins" | minutes | time active |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2 players | **73.8** | 57% | 29% | 44% | 1.3 | 2.1 | 29% | 22% | 0.3 | 16 | 63% |
| 3 players | **77.6** | 42% | 15% | 53% | 1.9 | 2.6 | 39% | 33% | 0.5 | 17 | 56% |
| 4 players | **75.8** | 37% | 8% | 57% | 2.1 | 3.0 | 45% | 38% | 0.8 | 19 | 51% |
| 6 players | **71.6** | 29% | 3% | 61% | 2.4 | 3.5 | 54% | 47% | 1.5 | 23 | 43% |

How to read the columns:

- **Best player wins**: the bot with the highest minigame skill wins. The fair share is
  1 in the number of drivers.
- **Last at halfway wins**: the driver who was last after half the rounds wins.
- **Winner locked in from**: how far into the game the eventual winner takes the lead for good.
  Higher means the end is still open.
- **Decided on coins**: the champion has the same number of trophies as second place and wins
  on coins.
- **"Not enough coins"**: times per game a driver reaches the trophy and can't afford it.
- **Time active**: the share of the game a driver is rolling, moving or playing, not watching.

### Each rule idea on its own

4 drivers, 10 rounds, 4000 games per row, seed 5. Scores move about ±1 between seeds, so
differences under 1.5 are noise.

| rules | fun score | best player wins | last at halfway wins | winner locked in from | lead changes | trophies bought | drivers with none | decided on coins | "not enough coins" | minutes | time active |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| current rules | **75.9** | 37% | 8% | 57% | 2.1 | 2.9 | 46% | 39% | 0.8 | 19 | 51% |
| Anna awards: 2 bonus trophies | **86.7** | 39% | 12% | 68% | 2.1 | 3.0 | 33% | 21% | 0.8 | 19 | 51% |
| Final-lap boost: +10 coins to last place | **77.6** | 37% | 9% | 57% | 2.1 | 3.0 | 45% | 37% | 0.8 | 19 | 51% |
| Overtakes: take 1 coin per car passed | **76.2** | 37% | 8% | 57% | 2.1 | 3.0 | 45% | 40% | 0.8 | 19 | 51% |
| Overtakes: take 2 coins per car passed | **76.9** | 36% | 9% | 57% | 2.1 | 2.9 | 46% | 39% | 0.8 | 19 | 51% |
| Duels on shared spaces (5 coins) | **74.2** | 37% | 8% | 56% | 2.0 | 2.9 | 47% | 39% | 0.8 | 20 | 52% |
| Rookie price: 15 for a first trophy | **77.4** | 35% | 9% | 56% | 2.1 | 3.1 | 44% | 37% | 0.5 | 19 | 51% |
| Trophy price +3 per trophy held | **77.2** | 38% | 9% | 58% | 2.2 | 2.9 | 45% | 41% | 0.8 | 19 | 51% |
| Slipstream: last place rolls +3 | **84.6** | 34% | 15% | 61% | 2.3 | 3.5 | 34% | 45% | 1.0 | 20 | 51% |
| Slipstream: last place rolls +2 | **82.6** | 34% | 13% | 60% | 2.2 | 3.2 | 39% | 45% | 1.0 | 19 | 51% |
| Draft: +2 when 1-3 spaces behind a car | **77.7** | 37% | 8% | 57% | 2.1 | 3.3 | 42% | 37% | 0.9 | 19 | 51% |
| Minigame placing sets turn order | **74.1** | 42% | 7% | 55% | 2.0 | 3.0 | 45% | 40% | 0.7 | 19 | 51% |
| Rule of the round (Anna decides) | **76.3** | 35% | 8% | 56% | 2.1 | 3.1 | 45% | 37% | 0.6 | 20 | 50% |
| Pit-lane shop: Turbo for 5 coins | **76.5** | 36% | 8% | 57% | 2.1 | 3.0 | 45% | 39% | 0.8 | 19 | 51% |
| Trophy costs 15 | **76** | 33% | 8% | 57% | 2.1 | 3.2 | 45% | 36% | 0.5 | 19 | 51% |
| Two trophies on the board | **84.7** | 41% | 7% | 58% | 2.2 | 5.3 | 24% | 33% | 2.0 | 20 | 51% |
| Buy up to 2 trophies per pass | **83.2** | 37% | 9% | 60% | 2.2 | 4.3 | 45% | 29% | 0.8 | 19 | 51% |
| Bought trophy lands where the pack can reach it | **86.3** | 35% | 10% | 62% | 2.3 | 4.6 | 36% | 26% | 1.3 | 19 | 51% |
| Bought trophy lands just ahead of last place | **89.1** | 37% | 11% | 63% | 2.4 | 4.7 | 24% | 37% | 1.3 | 19 | 51% |
| Pit wall sells a trophy for 30 | **81** | 46% | 6% | 58% | 2.2 | 4.7 | 16% | 44% | 1.2 | 19 | 51% |
| Two dice (2-12) | **78.6** | 36% | 8% | 57% | 2.1 | 3.6 | 40% | 33% | 1.1 | 20 | 50% |
| Two trophies + lands where the pack can reach | **87.4** | 41% | 7% | 59% | 2.3 | 6.9 | 17% | 29% | 3.0 | 20 | 50% |
| Dice 1-8 | **76** | 36% | 10% | 57% | 2.1 | 2.4 | 53% | 39% | 0.6 | 19 | 52% |
| Minigame prizes 10/7/4/2 | **76.5** | 34% | 9% | 57% | 2.1 | 3.1 | 45% | 38% | 0.6 | 19 | 51% |

What this says:

- Moving the trophy towards the pack is the strongest single rule. Just ahead of last place
  (89.1) beats "where the pack can reach it" (86.3).
- Last-place dice (Slipstream) is the strongest comeback rule. +3 (84.6) beats +2 (82.6), but
  +2 is enough when combined with the others.
- Awards fix the coin-decided titles.
- Overtakes, duels, a rookie price and a turbo shop do almost nothing for balance. Overtakes,
  duels and items are still in the idea list for the moments they create, not for balance.
- Turn order by minigame placing (74.1) and a pit-wall trophy dealer (best player wins 46%)
  make the game worse: skill takes over.

### Climbs

Four rule climbs (seeds 11, 21, 22 and 23, random one- or two-parameter changes, keep if the
fun score rises more than 1, re-checked with twice the games) all ended between 97 and 99.6.
What they kept:

- Last place +2 or +3 on the dice: all four climbs.
- More trophy moments (two trophies, or buying two per pass): all four.
- Anna's awards: three of four.
- A final-lap boost of about 5 coins for last place: two of four.

The packages above are the simplest versions of those results.

## All ideas

**F** is fun (weighted 3), **R** is reach (how many players notice it, weighted 2), **E** is
evidence, **T** is fit with the theme and Anna, each scored 1–5. **History** shows the score
before and after the mutations; the last number, in bold, is the final score (after the
stress-test penalty, for the top 15).

| # | ID | Idea | Area | What it is | F | R | E | T | Effort | History | Risk and mitigation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | C1 | Phone reactions | Between turns | Phone reactions (cheer, laugh, gasp, boo) that pop up over the driver's car on the big screen. Anna answers some ("Calm down, Bob!"), and the crowd cheers or boos each trophy decision. | 4 | 5 | 4 | 5 | S | 85.7 → 88.6 → **85.7** | Spam. Mitigation: One reaction every 3 seconds per phone. |
| 2 | G1 | Deploy and harden networking | Foundations | Host it on Vercel with its own signalling server and a TURN relay, so phones on any network can join. | 5 | 5 | 4 | 1 | S | **85.7** | Not a feature anyone sees, until it fails. |
| 3 | A2 | Slipstream | Board rules | Last place adds +2, and anyone starting 1-3 spaces behind a car gets "Slipstream! +2" too: a racing moment on top of the catch-up. | 4 | 4 | 4 | 5 | S | 77.1 → **82.9** | Leaders may feel punished. |
| 4 | E1 | Anna's voice | Anna and sound | Anna reads her lines aloud with the browser's speech engine, pitched like a robot; a mute key. | 4 | 5 | 3 | 5 | S | 85.7 → **82.9** | Voices differ by laptop; some have none. Mitigation: Speech bubbles stay; voice is a bonus with a toggle. |
| 5 | B1 | Livelier spaces with Anna's quiz | Board content | Swap about a third of the boost spaces for: DRS zone (zoom 3 spaces further) and Anna's quiz (a 10-second question everyone answers on their phone; the fastest correct answer wins 5 coins). Idle phones get something to do. | 5 | 5 | 4 | 5 | M | 72.9 → 82.6 → **80.1** | Needs ~60 good questions; each quiz adds ~12 s. Mitigation: Questions about racing, Uppsala and the game itself; about one quiz every other round. |
| 6 | A5 | Anna's trophy tow | Board rules | Anna tows the trophy to just ahead of the last-placed driver and says so ("Cleo, this one is for you!"): the best single rule in the board lab, made visible and funny. | 4 | 3 | 5 | 5 | S | 65.7 → 80.0 → **77.1** | Can feel rigged. Mitigation: It is announced openly as the race director's decision; leaders can still race for it. |
| 7 | F1 | Game modes in the lobby | Modes | Pick a mode in the lobby: Quick race (5 rounds), Grand Prix (10), Endurance (15) or Minigame rush, each with its estimated length ("~20 min"). Anna recommends one for the number of drivers. | 4 | 3 | 4 | 5 | S | 74.3 → **77.1** |  |
| 8 | A10 | Two dice | Board rules | Two dice, doubles pay 5 coins and Anna shouts "Doubles!". More of the lap gets driven (+27%). | 3 | 5 | 4 | 4 | S | 65.7 → 77.1 → **74.3** | Turns get about a second longer. |
| 9 | D1 | Minigame vote | Minigames | Vote between two, with Anna teasing each; the driver in last place breaks ties. | 4 | 4 | 3 | 4 | S | 74.3 → 77.1 → **74.3** | Adds ~8 s a round. Mitigation: An 8-second vote during the "Minigame time!" banner that already exists. |
| 10 | A3 | Anna's awards and race report | Board rules | Anna presents the two awards on the podium, then a race report (biggest comeback, best minigame streak, unluckiest moment) saved as a picture for the group chat. | 5 | 3 | 5 | 5 | M | 68.0 → 75.3 → **72.9** | Losing to a random award feels arbitrary. Mitigation: Anna names all four possible awards at the race start, so players can chase them. |
| 11 | A6 | Final-lap twist | Board rules | Final three rounds: Anna spins a bonus wheel for last place (coins, a trophy tow or a Turbo), boost spaces pay double and the last minigame pays double. | 5 | 3 | 4 | 5 | M | 65.6 → **72.9** | More rules to explain. |
| 12 | B2 | Items: Team radio cards | Board content | Three items sold at a pit-lane shop and won on radio spaces: Turbo (extra die), Tow rope (pull the car ahead back 3), Trophy magnet (trophy moves 4 spaces towards you). Hold one, play it from your phone before rolling. Gives the 67 unspent coins a use. | 5 | 4 | 4 | 4 | M | 62.0 → 75.3 → **70.4** | Complexity for casual players; balance. Mitigation: One item at a time, three items only, Anna explains each the first time it is bought. |
| 13 | C2 | Pit-wall predictions | Between turns | While another driver rolls, everyone else taps a guess (high or low, will they buy the trophy?); right guesses earn 1 coin and Anna names who called it. | 4 | 5 | 4 | 4 | M | 70.4 → 72.9 → **70.4** | Could slow turns. Mitigation: Guesses lock when the roll starts; nobody waits for them. |
| 14 | E2 | Music and engine sounds | Anna and sound | Synthesised music with four moods (lobby, board, minigame, podium) and an engine hum when cars drive. | 4 | 5 | 3 | 5 | M | 70.4 → 72.9 → **70.4** | Loops get annoying. Mitigation: Quiet by default, its own mute. |
| 15 | A7 | Overtakes | Board rules | "Overtake!": a whoosh, a tyre-smoke puff and +1 coin from the bank for each car you pass, no stealing. | 3 | 4 | 2 | 5 | S | 60.7 → **68.6** |  |
| 16 | A1 | Two trophies on the board | Board rules | Two trophies, one on each half of the circuit, and Anna announces where each lands. | 4 | 4 | 5 | 4 | M | 68.0 → 70.4 → **68.0** | Twice the "not enough coins" stops (0.8 → 2.0 a game). Mitigation: Skip the banner when you are broke: a short Anna quip instead. |
| 17 | F2 | Hall of fame | Modes | A hall of fame in the lobby (past champions, wins per name, saved on the laptop); Anna greets returning champions. | 3 | 3 | 3 | 5 | S | 63.1 → **65.7** |  |
| 18 | D3 | Practice during ready-up | Minigames | The phone pad is live during the rules screen so players can try the controls. | 4 | 4 | 4 | 3 | M | **65.6** |  |
| 19 | H1 | Everyone rolls at once | Modes | All phones roll at the start of the round, then the cars move in turn: less waiting. | 3 | 5 | 4 | 3 | M | **63.1** |  |
| 20 | A11 | Pole position | Board rules | The minigame winner gets "Pole": +3 on their next roll. | 3 | 4 | 2 | 3 | S | 60.0 → **62.9** |  |
| 21 | G4 | Host controls | Foundations | Pause, skip a minigame, remove a driver who left, or end the race early, from the laptop and from the phone of the first driver who joined. | 3 | 3 | 4 | 3 | S | 57.1 → **62.9** |  |
| 22 | B3 | Weather and safety car | Board content | Rain rounds (penalties double, slippery spaces) and a safety-car event that bunches the field. | 4 | 3 | 2 | 5 | M | **60.7** |  |
| 23 | D2 | Team minigames | Minigames | Team versions of existing games (Coin Scramble 2-v-2, Tow Tug 2-v-2, Drag Race relay); Anna pairs 1st with last. | 4 | 3 | 3 | 4 | M | 52.0 → **60.7** |  |
| 24 | E5 | Anna's quick start | Anna and sound | A 15-second, skippable rules recap by Anna at the race start: spaces, trophy, minigames. | 3 | 2 | 3 | 5 | S | 51.0 → **60.0** |  |
| 25 | D6 | Anna commentary in minigames | Minigames | Anna calls lead changes and the last five seconds. | 3 | 4 | 2 | 5 | M | **58.3** |  |
| 26 | E6 | Loading screen with Anna | Anna and sound | Anna keeps people company while a world loads (2.3 MB). | 2 | 3 | 3 | 5 | S | **57.1** |  |
| 27 | G2 | Automatic graphics quality | Foundations | Measure the frame rate in the lobby and switch to the low setting on weak laptops. | 3 | 3 | 3 | 2 | S | **57.1** |  |
| 28 | A8 | Duels | Board rules | A 10-second duel, and if the driver behind in the standings wins they take double. | 4 | 2 | 3 | 4 | M | 44.0 → 53.4 → **55.9** |  |
| 29 | B4 | More circuits | Board content | Race the circuit in reverse as a lobby option. | 2 | 3 | 2 | 4 | S | 33.0 → **51.4** |  |
| 30 | G3 | Automated play test | Foundations | Run the end-to-end phone test on every push (GitHub Actions). | 1 | 5 | 4 | 1 | S | **51.4** |  |
| 31 | F5 | Kid assist | Modes | A phone toggle that softens the two most skill-heavy games (Racing Line and Livery Code, skill correlation 0.74 and 0.70). | 3 | 2 | 4 | 3 | M | 46.1 → **48.6** |  |
| 32 | F3 | Fans | Modes | Extra people join as fans: no car, but reactions and predictions. | 3 | 2 | 2 | 4 | M | **46.1** |  |
| 33 | D4 | More minigames | Minigames | Build the extras from docs/minigame-ideas.md (not Connections). | 3 | 3 | 3 | 3 | L | **42.0** |  |
| 34 | G6 | Accessibility pass | Foundations | Colour-blind check of spaces and pads, larger text option, reduced motion everywhere. | 2 | 2 | 2 | 2 | S | **40.0** |  |
| 35 | F4 | Teams mode | Modes | Play the whole board game in pairs. | 3 | 2 | 2 | 3 | L | **36.0** |  |

Dropped along the way:

- **A4 Buy up to two trophies per pass**: Dominated by A1 (fewer drivers end with a trophy) and it rewards the coin-rich.
- **A9 Pit-wall trophy dealer**: Board lab: the best player wins 47% (skill takes over) and comebacks get rarer.
- **A12 Rookie price**: Board lab: within noise (+0.8).
- **B5 Rule of the round**: Merged into A6: the board lab shows no balance gain, so its fun is best saved for the finale.
- **C3 Pop quiz while waiting**: Merged into B1 (quiz spaces involve everyone at once).
- **D5 Double-points finale**: Merged into A6.

## Method

Each idea gets four scores from 1 to 5, a risk penalty and an effort multiplier:

```
score = 100 × (3·F + 2·R + E + T − risk) × effort / 35
effort: S 1.0, M 0.85, L 0.7, XL 0.55
```

35 is the best possible raw score (3·5 + 2·5 + 5 + 5), so an S idea scoring 5 on everything with
no risk gets 100. Evidence is high when the board lab, the fun lab or a measurement of the game
backs the idea, and low for a hunch.

Rounds:

- **R0, seed**: 41 ideas from an audit of the game (board lab, fun lab durations, the code) and
  from what the README roadmap already lists.
- **R1, mutate**: one mutation per idea. *Shrink* cuts it to the core, *sharpen* adds the detail
  that makes it work, *merge* folds in a related idea, *reframe* changes the angle. A mutation is
  kept if it scores more than 0.5 higher.
- **R2, second try**: ideas still below the median get one more mutation.
- **R3, stress test**: the top 15 get a residual-risk penalty (0–2) for what could still go wrong
  after the mitigation.

Mutation log:

| Round | Idea | Mutation | Score | Result |
| --- | --- | --- | --- | --- |
| 1 | A1 Two trophies on the board | sharpen | 68.0 → 70.4 | kept |
| 1 | A2 Slipstream | sharpen | 77.1 → 82.9 | kept |
| 1 | A3 Anna's awards and race report | merge E4 | 68.0 → 75.3 | kept |
| 1 | A5 Anna's trophy tow | sharpen | 65.7 → 80.0 | kept |
| 1 | A6 Final-lap twist | merge B5, D5 | 65.6 → 72.9 | kept |
| 1 | A7 Overtakes | shrink | 60.7 → 68.6 | kept |
| 1 | A8 Duels | shrink | 44.0 → 53.4 | kept |
| 1 | A10 Two dice | sharpen | 65.7 → 77.1 | kept |
| 1 | A11 Pole position | reframe | 60.0 → 62.9 | kept |
| 1 | B1 Livelier spaces with Anna's quiz | sharpen + merge C3 | 72.9 → 82.6 | kept |
| 1 | B2 Items: Team radio cards | shrink | 62.0 → 75.3 | kept |
| 1 | B3 Weather and safety car | sharpen | 60.7 → 50.0 | rejected |
| 1 | B4 More circuits | shrink | 33.0 → 51.4 | kept |
| 1 | C1 Phone reactions | sharpen | 85.7 → 88.6 | kept |
| 1 | C2 Pit-wall predictions | sharpen | 70.4 → 72.9 | kept |
| 1 | D1 Minigame vote | sharpen | 74.3 → 77.1 | kept |
| 1 | D2 Team minigames | shrink | 52.0 → 60.7 | kept |
| 1 | E1 Anna's voice | merge D6 | 85.7 → 80.1 | rejected |
| 1 | E2 Music and engine sounds | sharpen + merge E3 | 70.4 → 72.9 | kept |
| 1 | E5 Anna's quick start | shrink | 51.0 → 60.0 | kept |
| 1 | F1 Game modes in the lobby | sharpen | 74.3 → 77.1 | kept |
| 1 | F2 Hall of fame | shrink | 63.1 → 65.7 | kept |
| 1 | F5 Kid assist | sharpen | 46.1 → 48.6 | kept |
| 1 | G4 Host controls | sharpen | 57.1 → 62.9 | kept |
| 2 | A8 Duels | reframe | 53.4 → 55.9 | kept |

To re-run the board lab:

```bash
node tools/boardlab/boardlab.mjs                                   # current rules, 2-6 drivers
node tools/boardlab/boardlab.mjs --ablate                          # each rule idea on its own
node tools/boardlab/boardlab.mjs --try '{"relocate":"trailing","trailerDice":2,"awards":2}'
node tools/boardlab/boardlab.mjs --climb 200 --seed 11             # hill-climb rule sets
```
