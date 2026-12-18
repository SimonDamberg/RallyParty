#!/usr/bin/env node
// World lab runner: measures a world from the game's cameras and hill-climbs
// its look (and optionally its layout) to maximise the lab score.
//
//   npm run dev                                   # in another terminal
//   node tools/worldlab/hillclimb.mjs riviera --iters 40 --write
//   node tools/worldlab/hillclimb.mjs riviera --review        # measure + contact sheet only
//   node tools/worldlab/hillclimb.mjs --compare uppsala,riviera,alpine
//
// Options: --iters N, --layout (also tune layout numbers; rebuilds the world
// each try), --seed N, --url http://127.0.0.1:5173/, --out tools/worldlab/out,
// --write (save the best look into the world's source file).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sharp = require('sharp');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const worldId = args[0] && !args[0].startsWith('--') ? args[0] : null;
const ITERS = Number(opt('iters', 30));
const URL_BASE = opt('url', 'http://127.0.0.1:5173/');
const OUT = path.resolve(ROOT, opt('out', 'tools/worldlab/out'));
const LAYOUT = !!opt('layout', false);
let seed = Number(opt('seed', 7));
const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());

async function openLab(browser, id) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  await page.goto(`${URL_BASE}?host&net=local&code=L${Math.floor(rand() * 900 + 100)}&lab&world=${id}`);
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 180000 });
  await page.evaluate(() => window.__rally.hud.hidePanel());
  return page;
}

async function measure(page, images = false) {
  return page.evaluate((images) => window.__lab.measure({ images }), images);
}

const round = (x) => Math.round(x * 1000) / 1000;

async function contactSheet(res, file, title) {
  const W = 480;
  const H = 270;
  const cols = 4;
  const rows = Math.ceil(res.views.length / cols);
  const tiles = [];
  for (const [i, v] of res.views.entries()) {
    const img = await sharp(Buffer.from(v.png.split(',')[1], 'base64')).resize(W, H).toBuffer();
    const label = Buffer.from(
      `<svg width="${W}" height="${H}"><rect x="0" y="${H - 26}" width="${W}" height="26" fill="rgba(0,0,0,.6)"/><text x="8" y="${H - 8}" font-family="sans-serif" font-size="15" fill="#fff">${v.name}  read ${fmt(v.scores.readability)} · image ${fmt(v.scores.image)} · art ${fmt(v.scores.art)} · ${v.calls} calls</text></svg>`,
    );
    tiles.push({ input: await sharp(img).composite([{ input: label }]).toBuffer(), left: (i % cols) * W, top: 40 + Math.floor(i / cols) * H });
  }
  const head = Buffer.from(`<svg width="${W * cols}" height="40"><rect width="100%" height="40" fill="#1c1418"/><text x="12" y="27" font-family="sans-serif" font-size="20" font-weight="700" fill="#f4f1ec">${title}</text></svg>`);
  await sharp({ create: { width: W * cols, height: 40 + rows * H, channels: 3, background: '#1c1418' } })
    .composite([{ input: head, left: 0, top: 0 }, ...tiles])
    .png()
    .toFile(file);
}
const fmt = (x) => (x == null ? '–' : x.toFixed(2));

function summary(res) {
  const g = res.goals;
  return `score ${res.score.toFixed(2)}  (readability ${fmt(g.readability)} · image ${fmt(g.image)} · art ${fmt(g.art)} · performance ${fmt(g.performance)}${res.penalty ? ` · penalty −${res.penalty}` : ''})`;
}

function report(id, best, history, startScore) {
  const lines = [`# World lab: ${id}`, '', `Final ${summary(best)}`, `Start score ${startScore.toFixed(2)}, ${history.filter((h) => h.accepted).length} improvements in ${history.length} tries.`, ''];
  lines.push('| view | read | image | art | perf | calls | tris | meanL | colour | sky | prop detail | ground noise | space ΔE | car ΔE | spaces visible | depth |', '|' + ' --- |'.repeat(16));
  for (const v of best.views)
    lines.push(
      `| ${v.name} | ${fmt(v.scores.readability)} | ${fmt(v.scores.image)} | ${fmt(v.scores.art)} | ${fmt(v.scores.performance)} | ${v.calls} | ${(v.triangles / 1e6).toFixed(2)}M | ${v.meanL} | ${v.colourfulness} | ${v.sky} | ${v.propDetail} | ${v.groundNoise ?? '–'} | ${v.spaceContrast ?? '–'} | ${v.carContrast ?? '–'} | ${v.spaceVisible ?? '–'} | ${v.depthRatio ?? '–'} |`,
    );
  lines.push('', `Static checks: ${best.static.intrusions} scenery intrusions${best.static.examples.length ? ' (' + best.static.examples.join('; ') + ')' : ''}.`, '', '## Accepted steps', '');
  for (const h of history.filter((x) => x.accepted)) lines.push(`- try ${h.i}: ${h.change} → ${h.score.toFixed(2)}`);
  return lines.join('\n') + '\n';
}

/** Replace the numbers inside the world's `// lab:look:start` … `// lab:look:end` block. */
function writeLook(id, look, keys) {
  const file = path.join(ROOT, 'src/host/world/worlds', id + '.js');
  let src = fs.readFileSync(file, 'utf8');
  const a = src.indexOf('// lab:look:start');
  const b = src.indexOf('// lab:look:end');
  if (a < 0 || b < 0) return console.log(`  (no lab:look markers in ${file}; not written)`);
  let block = src.slice(a, b);
  for (const k of keys) {
    const re = new RegExp(`(\\n\\s*${k}:\\s*)(-?[0-9.]+)`);
    if (re.test(block)) block = block.replace(re, `$1${round(look[k])}`);
    else block = block.replace(/\n(\s*)$/, `\n$1${k}: ${round(look[k])}, // added by the world lab\n$1`);
  }
  fs.writeFileSync(file, src.slice(0, a) + block + src.slice(b));
  console.log(`  wrote best look to ${path.relative(ROOT, file)}`);
}

async function climb(browser, id) {
  const dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  let page = await openLab(browser, id);
  const desc = await page.evaluate(() => window.__lab.describe());
  const space = [
    ...Object.entries(desc.lookRanges).filter(([k]) => typeof desc.look[k] === 'number').map(([k, r]) => ({ kind: 'look', k, r })),
    ...(LAYOUT ? Object.entries(desc.layoutRanges).map(([k, r]) => ({ kind: 'layout', k, r })) : []),
  ];
  let cur = { look: { ...desc.look }, layout: { ...desc.layout } };
  let best = await measure(page);
  const startScore = best.score;
  console.log(`${id}: start ${summary(best)}`);
  const history = [];
  let sigma = 0.15;
  const t0 = Date.now();
  for (let i = 1; i <= ITERS; i++) {
    const next = { look: { ...cur.look }, layout: { ...cur.layout } };
    const n = 1 + Math.floor(rand() * 3);
    const changed = [];
    for (let j = 0; j < n; j++) {
      const p = space[Math.floor(rand() * space.length)];
      const [lo, hi] = p.r;
      const v = Math.min(hi, Math.max(lo, next[p.kind][p.k] + gauss() * sigma * (hi - lo)));
      changed.push(`${p.k} ${round(next[p.kind][p.k])}→${round(v)}`);
      next[p.kind][p.k] = v;
    }
    const layoutChanged = Object.keys(next.layout).some((k) => next.layout[k] !== cur.layout[k]);
    if (layoutChanged) await page.evaluate(([id, o]) => window.__lab.setWorld(id, o), [id, next]);
    else await page.evaluate((look) => window.__lab.applyLook(look), next.look);
    const res = await measure(page);
    const accepted = res.score > best.score + 0.01;
    history.push({ i, change: changed.join(', '), score: res.score, goals: res.goals, accepted });
    console.log(`  try ${String(i).padStart(2)} ${accepted ? '✓' : ' '} ${res.score.toFixed(2)} (best ${Math.max(best.score, res.score).toFixed(2)}) σ=${sigma.toFixed(3)}  ${changed.join(', ')}`);
    if (accepted) {
      best = res;
      cur = next;
      sigma = Math.min(0.4, sigma * 1.35);
    } else {
      sigma = Math.max(0.02, sigma * 0.92);
      // back to the best state
      if (layoutChanged) await page.evaluate(([id, o]) => window.__lab.setWorld(id, o), [id, cur]);
      else await page.evaluate((look) => window.__lab.applyLook(look), cur.look);
    }
  }
  if (LAYOUT) await page.evaluate(([id, o]) => window.__lab.setWorld(id, o), [id, cur]);
  else await page.evaluate((look) => window.__lab.applyLook(look), cur.look);
  const final = await measure(page, true);
  await contactSheet(final, path.join(dir, 'views.png'), `${id} · ${summary(final)}`);
  for (const v of final.views) delete v.png;
  fs.writeFileSync(path.join(dir, 'history.json'), JSON.stringify({ start: startScore, best: cur, final, history }, null, 1));
  fs.writeFileSync(path.join(dir, 'report.md'), report(id, final, history, startScore));
  console.log(`${id}: ${startScore.toFixed(2)} → ${final.score.toFixed(2)} in ${((Date.now() - t0) / 60000).toFixed(1)} min. Report: ${path.relative(ROOT, dir)}/report.md`);
  if (opt('write', false)) {
    writeLook(id, cur.look, Object.keys(desc.lookRanges).filter((k) => cur.look[k] !== desc.look[k]));
    if (LAYOUT) console.log('  best layout:', JSON.stringify(cur.layout));
  }
  await page.close();
  return final;
}

async function review(browser, id) {
  const dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  const page = await openLab(browser, id);
  const res = await measure(page, true);
  await contactSheet(res, path.join(dir, 'views.png'), `${id} · ${summary(res)}`);
  for (const v of res.views) {
    fs.writeFileSync(path.join(dir, v.name + '.png'), Buffer.from(v.png.split(',')[1], 'base64'));
    delete v.png;
  }
  fs.writeFileSync(path.join(dir, 'report.md'), report(id, res, [], res.score));
  console.log(`${id}: ${summary(res)}\n  ${path.relative(ROOT, dir)}/views.png`);
  await page.close();
  return res;
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  if (opt('compare', false)) {
    const ids = String(opt('compare')).split(',');
    const rows = [];
    for (const id of ids) rows.push([id, await review(browser, id)]);
    console.log('\n| world | score | readability | image | art | performance |\n| --- | --- | --- | --- | --- | --- |');
    for (const [id, r] of rows) console.log(`| ${id} | ${r.score.toFixed(1)} | ${fmt(r.goals.readability)} | ${fmt(r.goals.image)} | ${fmt(r.goals.art)} | ${fmt(r.goals.performance)} |`);
  } else if (!worldId) {
    console.log('usage: node tools/worldlab/hillclimb.mjs <world> [--iters N] [--layout] [--write] | <world> --review | --compare a,b,c');
  } else if (opt('review', false)) {
    await review(browser, worldId);
  } else {
    await climb(browser, worldId);
  }
} finally {
  await browser.close();
}
