// Fun lab: plays a minigame many times, headless and as fast as the CPU allows, with
// bots of different skill on the phones, and measures what makes a party minigame fun
// (see funscore.js). Driven by tools/funlab/funlab.mjs through the page `?funlab`.
//
// A minigame takes part when its definition has a `bot(game, player, skill, rng)` factory
// returning { step(dt, time, view, send) }. Optional hooks on the minigame instance:
//   labState() → { scores: { id: number }, out: [id] }   sampled 4x a second
//   labExtra() → anything (teams, per-player stats) handed to the definition's labChecks()
import { MINIGAMES } from '../minigames/index.js';
import { CAR_COLORS, VEHICLES, defaultCar } from '../../shared/constants.js';
import { funMetrics, funScore } from './funscore.js';

/** Same timing API as the real Engine, stepped by hand. */
export class SimEngine {
  constructor() {
    this.updaters = new Set();
    this.time = 0;
    this.timeScale = 1;
  }
  onUpdate(fn) {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }
  step(dt) {
    this.time += dt;
    for (const fn of [...this.updaters]) fn(dt, this.time);
  }
  tween(duration, update, easing = (k) => k) {
    return new Promise((resolve) => {
      let t = 0;
      update(0);
      const off = this.onUpdate((dt) => {
        t += dt;
        const k = Math.min(1, t / duration);
        update(easing(k));
        if (k >= 1) {
          off();
          resolve();
        }
      });
    });
  }
  wait(seconds) {
    return new Promise((resolve) => {
      let t = 0;
      const off = this.onUpdate((dt) => {
        t += dt;
        if (t >= seconds) {
          off();
          resolve();
        }
      });
    });
  }
}

export function mulberry32(a) {
  a = a >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['Ada', 'Bob', 'Cleo', 'Dex', 'Eve', 'Finn'];
const noop = new Proxy({}, { get: () => () => {} });

function fakePlayers(n, rng, vehicles) {
  return Array.from({ length: n }, (_, i) => {
    const car = { ...defaultCar(CAR_COLORS[i].hex, i), type: vehicles?.[i] || 'f1' };
    return {
      id: 'p' + i,
      name: NAMES[i],
      car,
      color: car.primary,
      coins: Math.floor(rng() * 40),
      trophies: Math.floor(rng() * 3),
      connected: true,
      ready: true,
    };
  });
}

/** One headless game. Returns { results, duration, skills, vehicles, samples, extra, error }. */
export async function simulate(def, { n = 4, seed = 1, skills, vehicles, tuning = {}, dt = 1 / 30, maxTime = 240 } = {}) {
  const realRandom = Math.random;
  const rng = mulberry32(seed * 9973 + 17);
  Math.random = rng;
  const record = { n, seed, skills, vehicles, samples: [], results: null, duration: 0 };
  try {
    const engine = new SimEngine();
    const players = fakePlayers(n, rng, vehicles);
    const views = new Map();
    const ctx = { engine, hud: noop, sfx: noop, players, setView: (p, v) => views.set(p.id, v), float: () => {}, sim: true, tuning };
    const mg = def.create(ctx);
    for (const p of players) views.set(p.id, mg.view(p));
    const botRng = mulberry32(seed * 31 + 7);
    const bots = players.map((p, i) => def.bot(mg, p, skills[i], botRng));
    const sends = players.map((p) => (msg) => mg.input(p, msg));
    let nextSample = 0;
    let t0 = 0;
    const tick = () => {
      for (let i = 0; i < n; i++) bots[i].step(dt, engine.time, views.get(players[i].id), sends[i]);
      engine.step(dt);
      if (record.started && engine.time - t0 >= nextSample && mg.labState) {
        nextSample += 0.25;
        const s = mg.labState();
        record.samples.push({ t: engine.time - t0, scores: s.scores, out: s.out || [] });
      }
    };
    const flush = async () => {
      for (let k = 0; k < 40; k++) await null;
    };
    const run = async (seconds) => {
      const end = engine.time + seconds;
      while (engine.time < end - 1e-9) {
        tick();
        await flush();
      }
    };
    if (!def.ownStart) {
      for (let k = 1; k <= 3; k++) {
        mg.onCountdown?.(k);
        await run(0.8);
      }
      mg.onCountdown?.(4);
    }
    t0 = engine.time;
    record.started = true;
    let done = false;
    mg.play().then(
      (r) => {
        record.results = r;
        done = true;
      },
      (e) => {
        record.error = String(e?.stack || e);
        done = true;
      },
    );
    while (!done && engine.time - t0 < maxTime) {
      tick();
      await flush();
    }
    record.duration = engine.time - t0;
    record.extra = mg.labExtra?.() ?? null;
    if (!done) record.error = `did not finish in ${maxTime}s`;
    mg.dispose?.();
  } catch (e) {
    record.error = String(e?.stack || e);
  } finally {
    Math.random = realRandom;
  }
  delete record.started;
  return record;
}

/** Skills spread evenly from weak to strong, shuffled into seats, with a little jitter. */
function spreadSkills(n, rng) {
  const s = Array.from({ length: n }, (_, i) => 0.15 + (0.8 * i) / Math.max(1, n - 1) + (rng() - 0.5) * 0.06);
  for (let i = s.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [s[i], s[j]] = [s[j], s[i]];
  }
  return s.map((x) => Math.min(1, Math.max(0, x)));
}

/**
 * Evaluate a minigame: `sims` games spread over the player counts in `sizes`.
 * Returns { id, metrics, score, parts, records? }.
 */
export async function evaluate(id, { sims = 40, sizes = [2, 3, 4, 4, 5, 6], tuning = {}, seed = 1, keepRecords = false, equalSkill = false } = {}) {
  const def = MINIGAMES.find((m) => m.id === id);
  if (!def) throw new Error('no minigame ' + id);
  if (!def.bot) throw new Error(id + ' has no bot');
  const rng = mulberry32(seed * 1009);
  const types = VEHICLES.map((v) => v.id);
  const records = [];
  for (let k = 0; k < sims; k++) {
    const n = sizes[k % sizes.length];
    const skills = equalSkill ? Array(n).fill(0.6) : spreadSkills(n, rng);
    const vehicles = Array.from({ length: n }, () => types[Math.floor(rng() * types.length)]);
    records.push(await simulate(def, { n, seed: seed * 1000 + k, skills, vehicles, tuning: { ...def.tuning, ...tuning } }));
  }
  const metrics = funMetrics(records, def);
  const { score, parts } = funScore(metrics, def);
  return { id, name: def.name, metrics, score, parts, errors: records.filter((r) => r.error).map((r) => r.error).slice(0, 3), records: keepRecords ? records : undefined };
}

export function list() {
  return MINIGAMES.map((m) => ({ id: m.id, name: m.name, bot: !!m.bot, tuning: m.tuning || null, ranges: m.tuningRanges || null }));
}
