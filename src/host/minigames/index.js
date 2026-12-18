// Minigame registry. To add a new minigame, create a module that default-exports
//   { id, name, howTo, controlsText, create(ctx) }
// where create() returns an object with:
//   scene, camera         – what the host renders while the minigame is on
//   view(player)          – the phone screen to show ({ screen: 'mg', controls: ... })
//   input(player, msg)    – phone input ({ t: 'joy' | 'btn' | 'tap' | 'react', ... })
//   play()                – Promise resolving to [{ id, place, label }] (place 0 = winner)
//   dispose()             – stop per-frame updaters
// ...then add it to the list below. See README.md for details.
import coinScramble from './coinScramble.js';
import tileTumble from './tileTumble.js';
import mashDash from './mashDash.js';
import quickDraw from './quickDraw.js';

export const MINIGAMES = [coinScramble, tileTumble, mashDash, quickDraw];
