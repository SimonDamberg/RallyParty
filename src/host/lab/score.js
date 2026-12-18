// Scores for the world lab. Each metric maps to 0..1 through a target band,
// metrics are grouped into four goals, and the views are averaged with weights.
//
//   readability  game design: can players see the spaces and pick out the cars?
//   image        UX: is the frame well exposed, with punch but nothing clipped?
//   art          does the world look rich, colourful and deep, with a good horizon,
//                with detail in its objects rather than in a noisy ground?
//   performance  draw calls and triangles stay in budget for an ordinary laptop
//
// The bands are deliberately wide: they say what "good" looks like, and the
// hill climber finds the best place inside them. Taste beyond that is the
// visual review's job (see tools/worldlab/README.md).

/** 0 below a, ramps to 1 at b, 1 until c, ramps back to 0 at d. */
export const band = (v, a, b, c, d) => (v == null ? null : v <= a || v >= d ? 0 : v < b ? (v - a) / (b - a) : v <= c ? 1 : (d - v) / (d - c));
export const atLeast = (v, zero, one) => (v == null ? null : Math.max(0, Math.min(1, (v - zero) / (one - zero))));
export const atMost = (v, one, zero) => (v == null ? null : Math.max(0, Math.min(1, (zero - v) / (zero - one))));

export const GOAL_WEIGHTS = { readability: 3, image: 2, art: 3, performance: 1.5 };

/** Per view: { goal: [[score, weight], ...] }. */
function viewScores(v) {
  const wide = v.name === 'overview' || v.name === 'lobby' || v.name === 'lights';
  const s = {
    readability: [
      [atLeast(v.spaceVisible, 0.8, 0.98), 3],
      [atLeast(v.spaceContrast, 6, 22), 2],
      [atLeast(v.carContrast, 5, 18), 2],
    ],
    image: [
      [band(v.meanL, 0.15, 0.34, 0.62, 0.85), 2],
      [atMost(v.clip, 0.004, 0.05), 1],
      [atMost(v.crush, 0.01, 0.12), 1],
      [band(v.rmsContrast, 0.07, 0.15, 0.3, 0.42), 1],
    ],
    art: [
      [band(v.colourfulness, 12, 32, 72, 105), 1.5],
      // detail should come from things (trees, houses, plants), not from a noisy ground:
      // a busy grass texture read as "detail" to the old metric and looked awful
      [wide ? band(v.propDetail, 0.02, 0.08, 0.5, 0.75) : band(v.propDetail, 0, 0.012, 0.3, 0.6), 1.5],
      [wide ? atMost(v.groundNoise, 0.15, 0.4) : atMost(v.groundNoise, 0.08, 0.3), 1.5],
      [v.name === 'overview' ? atLeast(v.scenery, 0.12, 0.38) : null, 1],
      [v.name === 'overview' ? band(v.sky, 0, 0.04, 0.22, 0.4) : v.name === 'lobby' || v.name === 'lights' ? band(v.sky, 0, 0.06, 0.4, 0.6) : null, 1],
      [wide ? band(v.depthRatio, 0.08, 0.25, 0.8, 1.15) : null, 1],
    ],
    performance: [
      [atMost(v.calls, 450, 1400), 1],
      [atMost(v.triangles, 2.5e6, 8e6), 1],
    ],
  };
  const out = {};
  for (const [goal, list] of Object.entries(s)) {
    const used = list.filter(([x]) => x != null);
    const w = used.reduce((a, [, k]) => a + k, 0);
    out[goal] = w ? used.reduce((a, [x, k]) => a + x * k, 0) / w : null;
  }
  return out;
}

export function scoreViews(views, staticChecks = { intrusions: 0 }) {
  const goals = {};
  for (const g of Object.keys(GOAL_WEIGHTS)) {
    let sum = 0;
    let w = 0;
    for (const v of views) {
      const sc = (v.scores ||= viewScores(v));
      if (sc[g] == null) continue;
      sum += sc[g] * v.weight;
      w += v.weight;
    }
    goals[g] = w ? +(sum / w).toFixed(4) : null;
  }
  let total = 0;
  let tw = 0;
  for (const [g, k] of Object.entries(GOAL_WEIGHTS)) {
    if (goals[g] == null) continue;
    total += goals[g] * k;
    tw += k;
  }
  const penalty = Math.min(30, (staticChecks.intrusions || 0) * 2);
  const score = +((total / tw) * 100 - penalty).toFixed(2);
  return { score, goals, penalty };
}
