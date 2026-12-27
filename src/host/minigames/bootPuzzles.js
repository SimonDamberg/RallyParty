// The puzzles of Pack the Boot: a boot of so many squares and luggage that is known to fit.
import { LUGGAGE, squares } from '../../shared/luggage.js';

/** What goes into a boot. (The things of one square are for later: Grandma remembers them when the lid is as good as shut.) */
const BIG = Object.keys(LUGGAGE).filter((id) => LUGGAGE[id].cells.length > 1);

/** Everywhere a piece fits in an empty boot of w × h, as bits: [[x, y, mask], …]. */
function places(id, w, h) {
  const o = LUGGAGE[id];
  const out = [];
  for (let y = 0; y + o.h <= h; y++) for (let x = 0; x + o.w <= w; x++) out.push([x, y, squares(id, x, y).reduce((m, [a, b]) => m | (1 << (b * w + a)), 0)]);
  return out;
}

/** Fills the boot with n pieces, `free` squares left over: [[id, x, y], …], or null if this try led nowhere. */
function fill(w, h, n, free, rng) {
  const full = (1 << (w * h)) - 1;
  const at = Object.fromEntries(BIG.map((id) => [id, places(id, w, h)]));
  let budget = 3000;
  const go = (taken, put, gaps) => {
    if (taken === full) return put.length === n ? put : null;
    if (put.length === n || budget-- < 0) {
      // the last piece is in: what is left must be the squares to spare
      let left = 0;
      for (let m = full & ~taken; m; m &= m - 1) left++;
      return put.length === n && left === gaps ? put : null;
    }
    const cell = ~taken & (taken + 1); // the first free square
    const order = BIG.filter((id) => !put.some((q) => q[0] === id));
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (gaps && rng() < 0.25) {
      const found = go(taken | cell, put, gaps - 1);
      if (found) return found;
    }
    for (const id of order)
      for (const [x, y, m] of at[id])
        if (m & cell && !(m & taken)) {
          const found = go(taken | m, [...put, [id, x, y]], gaps);
          if (found) return found;
        }
    return null;
  };
  return go(0, [], free);
}

/** In how many ways these pieces fit (it stops counting at `most`). */
export function ways(ids, w, h, most = 200) {
  const at = ids.map((id) => places(id, w, h)).sort((a, b) => a.length - b.length);
  let n = 0;
  let budget = 60000;
  const go = (i, taken) => {
    if (i === at.length) return void n++;
    for (const [, , m] of at[i]) {
      if (n >= most || budget-- < 0) return;
      if (!(m & taken)) go(i + 1, taken | m);
    }
  };
  go(0, 0);
  return n;
}

/**
 * The three boots of a game: w × h squares, n things in it and some squares to spare. How hard one is
 * depends most of all on the number of ways in which it can be done, so that is measured (a clumsy
 * packer needs some 4, 6 and 8 moves for these, and one in five of them twice as many).
 */
export const BOOTS = [
  { w: 4, h: 3, n: 4, free: 2, ways: [8, 60] },
  { w: 5, h: 4, n: 6, free: 3, ways: [100, 600] },
  { w: 6, h: 5, n: 8, free: 6, ways: [800, 6000] },
];
/** One of them: { w, h, put: [[id, x, y], …] (how it fits) }. avoid: things that have been packed already. */
export function makeBoot(k, rng, avoid = [], B = BOOTS[k]) {
  let best = null;
  for (let t = 0; t < 400; t++) {
    const put = fill(B.w, B.h, B.n, B.free, rng);
    if (!put) continue;
    // not the same things again, and neither a brain-teaser nor a walkover
    const again = put.filter(([id]) => avoid.includes(id)).length;
    const m = ways(put.map((q) => q[0]), B.w, B.h, B.ways[1] + 1);
    const off = (m < B.ways[0] ? 2 : m > B.ways[1] ? 1 : 0) * 2 + again;
    if (!best || off < best.off) best = { w: B.w, h: B.h, put, off, ways: m };
    if (!off) break;
  }
  return best;
}
