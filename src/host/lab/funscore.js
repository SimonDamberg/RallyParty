// Fun score: turns a batch of simulated minigames (funlab.js) into numbers for the things
// that make a party minigame work, and a score out of 100.
//
// A computer can't feel fun, so these are its known ingredients, measured:
//   pace         a minigame is short (25–60 s): long enough to swing, short enough not to drag
//   skill        better players place higher (rank correlation 0.35–0.8)…
//   upsets       …but the weakest player still beats the strongest now and then
//   favourite    the strongest player doesn't win every time
//   clear winner no ties for first
//   tension      the lead changes hands, and the winner wasn't always leading at half time
//   active       eliminated or waiting players spend little of the game watching
//   checks       game-specific balance (e.g. 1-vs-3 fairness, vehicle fairness)

const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const quantile = (a, q) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

function ranks(values) {
  const idx = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(values.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2;
    i = j + 1;
  }
  return r;
}

function spearman(x, y) {
  const rx = ranks(x);
  const ry = ranks(y);
  const mx = mean(rx);
  const my = mean(ry);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < x.length; i++) {
    num += (rx[i] - mx) * (ry[i] - my);
    dx += (rx[i] - mx) ** 2;
    dy += (ry[i] - my) ** 2;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
}

/** Leader at a sample: the id with the unique highest score (null when tied or nobody scored). */
function leaderOf(scores) {
  let best = null;
  let bestV = -Infinity;
  let tie = false;
  for (const [id, v] of Object.entries(scores || {})) {
    if (v > bestV + 1e-9) {
      best = id;
      bestV = v;
      tie = false;
    } else if (Math.abs(v - bestV) <= 1e-9) tie = true;
  }
  return tie || bestV <= 0 ? null : best;
}

export function funMetrics(records, def = {}) {
  const ok = records.filter((r) => !r.error && r.results);
  const m = { sims: records.length, errors: records.length - ok.length };
  m.duration = median(ok.map((r) => r.duration));
  m.durationP90 = quantile(ok.map((r) => r.duration), 0.9);
  const place = (r, i) => r.results.find((x) => x.id === 'p' + i)?.place ?? r.n;
  // Sides: each player, or each team when the minigame plays in teams (skill = team average).
  const sides = (r) => {
    const by = new Map();
    r.skills.forEach((sk, i) => {
      const key = r.extra?.teamOf?.['p' + i] ?? 'p' + i;
      if (!by.has(key)) by.set(key, { skills: [], place: place(r, i) });
      by.get(key).skills.push(sk);
    });
    return [...by.values()].map((s) => ({ skill: mean(s.skills), place: s.place }));
  };
  const big = ok.filter((r) => sides(r).length >= 3 || (r.n >= 3 && !r.extra?.teamOf));
  const two = ok.filter((r) => sides(r).length >= 2);
  m.skillCorr = mean(big.map((r) => {
    const s = sides(r);
    return spearman(s.map((x) => x.skill), s.map((x) => -x.place));
  }));
  const lohi = (r) => {
    const s = sides(r);
    const lo = s.reduce((a, b) => (b.skill < a.skill ? b : a));
    const hi = s.reduce((a, b) => (b.skill > a.skill ? b : a));
    return { lo, hi };
  };
  m.upset = mean(two.filter((r) => r.n >= 3).map((r) => {
    const { lo, hi } = lohi(r);
    return lo.place < hi.place ? 1 : 0;
  }));
  m.bestWin = mean(two.filter((r) => r.n >= 3).map((r) => (lohi(r).hi.place === 0 ? 1 : 0)));
  m.weakestWin = mean(two.filter((r) => r.n >= 3).map((r) => (lohi(r).lo.place === 0 ? 1 : 0)));
  // ties for first between different sides (teammates share a place on purpose)
  m.tieFirst = mean(
    ok.map((r) => {
      const teamOf = (id) => r.extra?.teamOf?.[id] ?? id;
      const firsts = new Set(r.results.filter((x) => x.place === 0).map((x) => teamOf(x.id)));
      return firsts.size > 1 ? 1 : 0;
    }),
  );
  const withSamples = ok.filter((r) => r.samples.length > 3);
  if (withSamples.length) {
    const changes = [];
    const comebacks = [];
    const idle = [];
    for (const r of withSamples) {
      // teammates share a score: collapse them so a team can lead on its own
      const key = (id) => String(r.extra?.teamOf?.[id] ?? id);
      const side = (scores) => {
        const o = {};
        for (const [id, v] of Object.entries(scores || {})) o[key(id)] = Math.max(o[key(id)] ?? -Infinity, v);
        return o;
      };
      let last = null;
      let c = 0;
      for (const s of r.samples) {
        const l = leaderOf(side(s.scores));
        if (l && l !== last) {
          if (last) c++;
          last = l;
        }
      }
      changes.push(c);
      const w0 = r.results.find((x) => x.place === 0)?.id;
      const winner = w0 != null ? key(w0) : null;
      const half = r.samples[Math.floor(r.samples.length / 2)];
      const lh = leaderOf(side(half.scores));
      comebacks.push(winner && lh && lh !== winner ? 1 : 0);
      const outTime = r.samples.reduce((a, s) => a + s.out.length, 0) / r.samples.length;
      idle.push(outTime / r.n);
    }
    m.leadChanges = mean(changes);
    m.comeback = mean(comebacks);
    m.idle = mean(idle);
  }
  m.checks = def.labChecks ? def.labChecks(ok, m) : [];
  return m;
}

/** 1 inside [lo, hi], falling linearly to 0 at [softLo, softHi]. */
export function band(v, lo, hi, softLo = lo, softHi = hi) {
  if (v == null || Number.isNaN(v)) return null;
  if (v >= lo && v <= hi) return 1;
  if (v < lo) return softLo < lo ? Math.max(0, (v - softLo) / (lo - softLo)) : 0;
  return softHi > hi ? Math.max(0, (softHi - v) / (softHi - hi)) : 0;
}

export function funScore(m, def = {}) {
  const goal = def.labGoals || {};
  const dur = goal.duration || [25, 60, 15, 90];
  const parts = [
    { name: 'pace', w: 2, s: band(m.duration, ...dur) },
    { name: 'skill', w: 2, s: band(m.skillCorr, 0.35, 0.8, 0.1, 0.95) },
    { name: 'upsets', w: 1.5, s: band(m.upset, 0.12, 0.45, 0.02, 0.6) },
    { name: 'favourite', w: 1, s: band(m.bestWin, 0.2, 0.7, 0.08, 0.92) },
    { name: 'clear winner', w: 1, s: band(m.tieFirst, 0, 0.04, 0, 0.3) },
    { name: 'tension', w: 1.5, s: m.leadChanges == null || goal.tension === false ? null : 0.5 * band(m.leadChanges, 1, 8, 0.2, 14) + 0.5 * band(m.comeback, 0.12, 0.6, 0, 0.8) },
    { name: 'active', w: 1.5, s: m.idle == null ? null : band(m.idle, 0, 0.25, 0, 0.55) },
    ...m.checks.map((c) => ({ name: c.name, w: c.weight ?? 1, s: band(c.value, c.lo, c.hi, c.softLo ?? c.lo, c.softHi ?? c.hi), value: c.value })),
  ].filter((p) => p.s != null);
  const wsum = parts.reduce((a, p) => a + p.w, 0);
  const raw = parts.reduce((a, p) => a + p.w * p.s, 0) / (wsum || 1);
  const errorRate = m.sims ? m.errors / m.sims : 1;
  return { score: Math.round(1000 * raw * (1 - errorRate)) / 10, parts };
}
