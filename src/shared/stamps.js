// The small marks of the minigame party (host/arcade.js), on the big screen and on the phones.
import { count } from './svenska.js';

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.8l4.4 4.4L19 7.4"/></svg>';

/** On a minigame that has been played this evening: a tick, and how often from the second time on. */
export const stamp = (times) => (times ? `<span class="mgt-stamp" title="Spelat ${count(times, 'gång', 'gånger')} i kväll">${CHECK}${times > 1 ? `<b>${times}</b>` : ''}</span>` : '');

const MEDALS = ['Segrar', 'Andraplatser', 'Tredjeplatser'];

/** Gold, silver and bronze, with how many of each (those with none are left out). */
export const medals = (places) => places.slice(0, 3).map((n, i) => (n ? `<i class="medal m${i + 1}" title="${MEDALS[i]}">${n}</i>` : '')).join('');

/** A die, for "any of them". */
export const die = `<svg class="die-ico" viewBox="0 0 48 48" aria-hidden="true"><rect x="4" y="4" width="40" height="40" rx="10"/>${[[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.2"/>`).join('')}</svg>`;
