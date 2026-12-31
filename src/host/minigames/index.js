// Minigame registry. To add a new minigame, create a module that default-exports
//   { id, name, howTo, controlsText, create(ctx), bot?, ownStart?, ownEnd? }
// where create() returns an object with:
//   scene, camera         – what the host renders while the minigame is on
//   view(player)          – the phone screen to show ({ screen: 'mg', controls: ... })
//   input(player, msg)    – phone input ({ t: 'joy' | 'btn' | 'tap' | 'react', ... })
//   play()                – Promise resolving to [{ id, place, label }] (place 0 = winner)
//   dispose()             – stop per-frame updaters
//   onCountdown(k)        – optional: called at 3, 2, 1 (k = 1..3) and GO (k = 4)
//   victory(winners)      – optional: what to film when they have won (see showtime.js)
// Set ownStart: true to skip the standard 3-2-1-GO (the minigame runs its own start), and ownEnd: true
// to skip the KLART! at the end; endWord: says something else there. Call ctx.feel(player, 'Word!', tone) for whatever happens to a driver.
// ...then add it to the list below. See README.md for details.
import coinScramble from './coinScramble.js';
import gridCollapse from './gridCollapse.js';
import dragRace from './dragRace.js';
import lightsOut from './lightsOut.js';
import marshalSays from './marshalSays.js';
import hillClimb from './hillClimb.js';
import turntableTumble from './turntableTumble.js';
import liveryCode from './liveryCode.js';
import pitStop from './pitStop.js';
import paceNotes from './paceNotes.js';
import packTheBoot from './packTheBoot.js';
import paintTown from './paintTown.js';
import photoFinish from './photoFinish.js';
import towTug from './towTug.js';
import racingLine from './racingLine.js';
import slotCars from './slotCars.js';
import annasWatching from './annasWatching.js';
import boilingOver from './boilingOver.js';
import overpacked from './overpacked.js';
import incognito from './incognito.js';
import sketchySigns from './sketchySigns.js';
import twang from './twang.js';

export const MINIGAMES = [coinScramble, gridCollapse, dragRace, lightsOut, marshalSays, hillClimb, turntableTumble, liveryCode, pitStop, paceNotes, photoFinish, towTug, racingLine, slotCars, annasWatching, overpacked, incognito, sketchySigns, twang, paintTown, boilingOver, packTheBoot];
