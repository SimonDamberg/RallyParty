#!/usr/bin/env node
// Fun lab runner: plays each minigame many times with bots of different skill (headless,
// in a browser page with no rendering), scores the fun ingredients, and can hill-climb a
// minigame's tuning numbers.
//
//   npm run dev                                         # in another terminal
//   node tools/funlab/funlab.mjs                        # every minigame with a bot
//   node tools/funlab/funlab.mjs hill-climb --sims 80   # one minigame, more games
//   node tools/funlab/funlab.mjs tow-tug --tune --iters 20 --write
//
// Options: --sims N (games per evaluation, default 48), --sizes 2,3,4,6 (player counts),
// --seed N, --url http://127.0.0.1:5173/, --tune (hill-climb `tuning` inside
// `tuningRanges`), --iters N, --write (save the best tuning between the minigame's
// `// lab:tuning:start` and `// lab:tuning:end` markers), --json (print raw metrics).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const only = args[0] && !args[0].startsWith('--') ? args[0].split(',') : null;
const SIMS = Number(opt('sims', 48));
const SIZES = opt('sizes', '2,3,4,4,5,6').split(',').map(Number);
const URL_BASE = opt('url', 'http://127.0.0.1:5173/');
const OUT = path.resolve(ROOT, 'tools/funlab/out');
let seed = Number(opt('seed', 11));
const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());
const f2 = (x) => (x == null ? '–' : typeof x === 'number' ? x.toFixed(2) : String(x));

function line(r) {
  const m = r.metrics;
  return `${r.name.padEnd(18)} ${String(r.score.toFixed(1)).padStart(5)}  dur ${f2(m.duration)}s (p90 ${f2(m.durationP90)})  skill ρ ${f2(m.skillCorr)}  upset ${f2(m.upset)}  fav ${f2(m.bestWin)}  ties ${f2(m.tieFirst)}  leads ${f2(m.leadChanges)}  comeback ${f2(m.comeback)}  idle ${f2(m.idle)}${
    m.checks.length ? '  | ' + m.checks.map((c) => `${c.name} ${f2(c.value)}`).join('  ') : ''
  }${m.errors ? `  ERRORS ${m.errors}` : ''}${late(r) ? `  PHONES OUT OF DATE: ${late(r)}` : ''}`;
}
/** What the phones showed for too long after it stopped being true. */
const late = (r) => Object.entries(r.stale || {}).map(([k, t]) => `${k} ${t.toFixed(1)}s`).join(', ');

function report(r, history) {
  const m = r.metrics;
  const rows = [
    `# Fun lab: ${r.name}`,
    '',
    `Score **${r.score.toFixed(1)}** / 100 over ${m.sims} simulated games (player counts ${SIZES.join(', ')}).`,
    '',
    '| ingredient | value | score |',
    '| --- | --- | --- |',
    ...r.parts.map((p) => `| ${p.name} | ${f2(p.value ?? metricFor(p.name, m))} | ${f2(p.s)} |`),
    '',
    `Weakest bot wins ${f2(m.weakestWin)} of games with 3+ players.`,
  ];
  if (late(r)) rows.push('', `**Phones out of date** (what, and for how long): ${late(r)}.`);
  if (r.errors.length) rows.push('', '## Errors', '', ...r.errors.map((e) => '```\n' + e + '\n```'));
  if (history?.length) rows.push('', '## Tuning', '', ...history.map((h) => `- ${h.accepted ? '✓' : '·'} ${h.score.toFixed(1)} ${h.changed}`));
  return rows.join('\n') + '\n';
}
function metricFor(name, m) {
  return { pace: m.duration, skill: m.skillCorr, upsets: m.upset, favourite: m.bestWin, 'clear winner': m.tieFirst, tension: m.leadChanges, active: m.idle }[name];
}

/** Replace the object inside the minigame's `// lab:tuning:start` … `// lab:tuning:end` block. */
function writeTuning(id, tuning) {
  const dir = path.join(ROOT, 'src/host/minigames');
  const file = fs.readdirSync(dir).map((f) => path.join(dir, f)).find((f) => fs.readFileSync(f, 'utf8').includes(`id: '${id}'`));
  if (!file) return console.log(`  (no source file found for ${id})`);
  let src = fs.readFileSync(file, 'utf8');
  const a = src.indexOf('// lab:tuning:start');
  const b = src.indexOf('// lab:tuning:end');
  if (a < 0 || b < 0) return console.log(`  (no lab:tuning markers in ${file})`);
  const body = Object.entries(tuning)
    .map(([k, v]) => `  ${k}: ${Math.round(v * 1000) / 1000},`)
    .join('\n');
  src = src.slice(0, a) + `// lab:tuning:start\nconst TUNING = {\n${body}\n};\n` + src.slice(b);
  fs.writeFileSync(file, src);
  console.log(`  wrote tuning to ${path.relative(ROOT, file)}`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('  [console]', m.text().slice(0, 300)));
  await page.goto(`${URL_BASE}?funlab`);
  await page.waitForFunction(() => window.__funlab, null, { timeout: 120000 });
  const games = (await page.evaluate(() => window.__funlab.list())).filter((g) => g.bot && (!only || only.includes(g.id)));
  if (!games.length) console.log('No minigames with bots match.');
  const evaluate = (id, tuning, s = seed) =>
    page.evaluate(({ id, tuning, sims, sizes, s }) => window.__funlab.evaluate(id, { tuning, sims, sizes, seed: s }), { id, tuning, sims: SIMS, sizes: SIZES, s });
  const all = [];
  for (const g of games) {
    const t0 = Date.now();
    let best = await evaluate(g.id, {});
    console.log(line(best) + `  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    if (opt('json', false)) console.log(JSON.stringify(best.metrics, null, 1));
    const history = [];
    if (opt('tune', false) && g.ranges) {
      // (1+1) evolution strategy on the tuning numbers, same seeds each try (common random numbers)
      let cur = { ...g.tuning };
      let sigma = 0.18;
      const keys = Object.keys(g.ranges);
      const iters = Number(opt('iters', 16));
      for (let i = 1; i <= iters; i++) {
        const next = { ...cur };
        const k = 1 + Math.floor(rand() * Math.min(3, keys.length));
        const changed = [];
        for (let j = 0; j < k; j++) {
          const key = keys[Math.floor(rand() * keys.length)];
          const [lo, hi] = g.ranges[key];
          next[key] = Math.min(hi, Math.max(lo, next[key] + gauss() * sigma * (hi - lo)));
          changed.push(`${key} ${f2(cur[key])}→${f2(next[key])}`);
        }
        const res = await evaluate(g.id, next);
        const accepted = res.score > best.score;
        history.push({ score: res.score, accepted, changed: changed.join(', ') });
        console.log(`  try ${String(i).padStart(2)} ${accepted ? '✓' : ' '} ${res.score.toFixed(1)} (best ${Math.max(best.score, res.score).toFixed(1)})  ${changed.join(', ')}`);
        if (accepted) {
          best = res;
          cur = next;
          sigma = Math.min(0.4, sigma * 1.3);
        } else sigma = Math.max(0.03, sigma * 0.9);
      }
      // confirm on fresh seeds so a lucky batch doesn't win
      const check = await evaluate(g.id, cur, seed + 101);
      console.log(`  tuned ${g.id}: ${line(check)}`);
      if (opt('write', false)) writeTuning(g.id, cur);
      best = check;
    }
    fs.writeFileSync(path.join(OUT, `${g.id}.md`), report(best, history));
    all.push(best);
  }
  if (all.length > 1) {
    const rows = ['# Fun lab summary', '', '| minigame | score | duration | skill ρ | upsets | ties | lead changes | idle |', '| --- | --- | --- | --- | --- | --- | --- | --- |'];
    for (const r of all) {
      const m = r.metrics;
      rows.push(`| ${r.name} | ${r.score.toFixed(1)} | ${f2(m.duration)}s | ${f2(m.skillCorr)} | ${f2(m.upset)} | ${f2(m.tieFirst)} | ${f2(m.leadChanges)} | ${f2(m.idle)} |`);
    }
    fs.writeFileSync(path.join(OUT, 'summary.md'), rows.join('\n') + '\n');
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
