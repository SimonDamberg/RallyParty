// Getting around the board's space graph: distances, routes and stepping backwards.

/** Spaces from `from` to `to` along the board (following every branch), or Infinity. */
export function distance(board, from, to, limit = 90) {
  return route(board, from, to, limit)?.length ?? Infinity;
}

/** The shortest list of spaces driven from `from` to `to` (not including `from`), or null. */
export function route(board, from, to, limit = 90) {
  if (from === to) return [];
  const prev = new Map([[from, null]]);
  let frontier = [from];
  for (let d = 0; d < limit && frontier.length; d++) {
    const next = [];
    for (const id of frontier)
      for (const n of board.nodes[id].next) {
        if (prev.has(n)) continue;
        prev.set(n, id);
        if (n === to) {
          const out = [n];
          for (let k = id; k !== from; k = prev.get(k)) out.unshift(k);
          return out;
        }
        next.push(n);
      }
    frontier = next;
  }
  return null;
}

/** The space before `id` (on the racing line where the pit lane merges back). */
export function previous(board, id) {
  const firstPit = board.nodes.findIndex((n) => n.pit);
  const mainCount = firstPit < 0 ? board.nodes.length : firstPit;
  if (id === firstPit) return board.forkNode;
  if (id > firstPit && firstPit >= 0) return id - 1;
  return (id - 1 + mainCount) % mainCount;
}

/** The spaces `k` steps back from `id`, nearest first. */
export function stepsBack(board, id, k) {
  const out = [];
  for (let i = 0; i < k; i++) out.push((id = previous(board, id)));
  return out;
}

/** True for the first space of the pit lane (where the shop is). */
export function isPitEntry(board, id) {
  return board.nodes[id]?.pit && board.nodes[id - 1] && !board.nodes[id - 1].pit;
}
