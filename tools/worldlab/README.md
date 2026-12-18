# World lab

A validation loop for the worlds around the circuit. It renders a world from the cameras
the game actually uses, measures each frame, turns the measurements into a score, and
hill-climbs a world's look (light, fog, grade, camera framing) to raise that score.

```bash
npm run dev                                                  # in another terminal
node tools/worldlab/hillclimb.mjs alpine --review            # measure once + contact sheet
node tools/worldlab/hillclimb.mjs alpine --iters 40 --write  # climb, save the best look
node tools/worldlab/hillclimb.mjs --compare uppsala,riviera,alpine
```

Options: `--iters N`, `--seed N`, `--write` (put the best look between the
`// lab:look:start` and `// lab:look:end` markers in the world's file), `--layout` (also tune
the world's layout numbers; rebuilds the world each try), `--url` and `--out`
(default `tools/worldlab/out/<world>/`, which is git-ignored).

Tip: climb against a frozen build so editing files doesn't reload the page mid-climb:

```bash
npx vite build --outDir /tmp/dist-lab && npx vite preview --outDir /tmp/dist-lab --port 5174
node tools/worldlab/hillclimb.mjs riviera --iters 45 --write --url http://127.0.0.1:5174/
```

## The loop

1. **Render the game's views.** `src/host/lab/lab.js` (the host page with `?lab`) builds the
   real board and world and shoots 10 views: the overview (where most of a game is watched),
   the lobby grid, the start lights, five follow-cams spread round the lap, the pit lane and a
   close-up. Cars are placed on the spaces those views are about.
2. **Measure.** For each frame the lab also renders role-id passes (the whole scene, and the
   gameplay objects alone) and a distance pass, so it knows which pixels are board spaces,
   cars, track, ground (lawn, terrain, paving), scenery or sky, which are hidden, and how far
   away they are. It measures:
   - *Readability* (game design): the share of the board spaces in view that are actually
     visible (not hidden by scenery), and the contrast of spaces and cars against what's around
     them.
   - *Image* (UX): mean lightness, clipped highlights, crushed shadows, RMS contrast.
   - *Art*: colourfulness (Hasler–Süsstrunk), *prop detail* (edges on scenery objects per
     pixel of scenery and ground), *ground noise* (edge density inside the ground itself,
     where an edge at an object's outline counts for the object), how much of the overview is
     scenery, the share of sky in the wide shots, and depth layering (near/far spread).
     The two detail metrics are split on purpose. One "scenery edges" number used to reward
     a noisy lawn texture, which players found ugly. Now detail has to come from objects
     (tufts, flowers, bushes, houses), and the ground should be calm.
   - *Performance*: draw calls and triangles per view.
   - *Static checks*: scenery that intrudes on the track, spaces or pit lane costs 2 points each.
3. **Score.** `src/host/lab/score.js` maps every metric to 0–1 through a target band ("good" is
   a range, not a maximum), averages them per goal with weights, then across views (overview
   and lobby count double). The goals combine as readability 3, image 2, art 3,
   performance 1.5, which gives a score out of 100.
4. **Hill-climb.** A (1+1) evolution strategy: each try mutates 1–3 of the look parameters
   with a Gaussian step inside their `LOOK_RANGES` (`src/host/world/worlds/base.js`), keeps
   the change only if the score improves, and adapts the step size (wider after a success,
   narrower after a miss). The best look is written back to the world's file.
5. **Look at it.** The numbers keep a world inside "good"; taste is still a person's job. Every
   run writes `views.png` (a contact sheet) and one png per view. Review them, fix what the
   score can't see (floating rocks, wrong colours, an empty corner) in the world's code, and run
   the loop again.

## Adding a world

Subclass `World` (`src/host/world/worlds/base.js`), register it in `worlds/index.js`, give it a
`look` between the lab markers, and run `--review`. Riviera and Alpine show the pattern: a
height function and a colour function for the land (`land.js`), a water plane (`ocean.js`),
instanced houses (`houses.js`), and CC0 models from a kit (`kit.js`, built with
`tools/models/build-kits.mjs`), scattered with distance tiers so hundreds of trees stay cheap.
