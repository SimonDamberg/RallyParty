// Minigame registry. To add a new minigame, create a module that default-exports
//   { id, name, howTo, controlsText, create(ctx), ownStart? }
// where create() returns an object with:
//   scene, camera         – what the host renders while the minigame is on
//   view(player)          – the phone screen to show ({ screen: 'mg', controls: ... })
//   input(player, msg)    – phone input ({ t: 'joy' | 'btn' | 'tap' | 'react', ... })
//   play()                – Promise resolving to [{ id, place, label }] (place 0 = winner)
//   dispose()             – stop per-frame updaters
//   onCountdown(k)        – optional: called at 3, 2, 1 (k = 1..3) and GO (k = 4)
// Set ownStart: true to skip the standard 3-2-1-GO (the minigame runs its own start).
// ...then add it to the list below. See README.md for details.
import coinScramble from './coinScramble.js';
import gridCollapse from './gridCollapse.js';
import dragRace from './dragRace.js';
import lightsOut from './lightsOut.js';

export const MINIGAMES = [coinScramble, gridCollapse, dragRace, lightsOut];
