// The race report (A3) as a picture for the group chat: final classification, Anna's
// highlights and awards on one 1080×1350 card. Drawn on a canvas; shared with the
// phone's share sheet where it can take files, else downloaded.
import { carSvg, icons } from './carSvg.js';
import { annaSvg } from './annaSvg.js';
import { palette } from './palette.js';
import { count, listed } from './svenska.js';

const W = 1080;
const H = 1350;
const FONT = 'Saira, system-ui, sans-serif';

function svgImage(svg) {
  const src = svg.includes('xmlns=') ? svg : svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  });
}

/** Fit text to a width by shrinking it, down to a floor. */
function fitText(g, text, x, y, maxW, size, weight = 700, minSize = 18) {
  let s = size;
  g.font = `${weight} ${s}px ${FONT}`;
  while (g.measureText(text).width > maxW && s > minSize) {
    s -= 2;
    g.font = `${weight} ${s}px ${FONT}`;
  }
  g.fillText(text, x, y, maxW);
}

/** Wrap text into at most `lines` lines. */
function wrap(g, text, maxW, lines = 2) {
  const words = text.split(' ');
  const out = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (g.measureText(next).width > maxW && cur) {
      out.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '…');
  }
  return out;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

const MEDALS = ['#e9b93c', '#c6ccd2', '#c8874f'];

/** At the right end of a row: how many times first, second and third, and the points. */
function drawPoints(g, r, x, top, rowH) {
  g.textAlign = 'right';
  g.fillStyle = palette.gold[400];
  g.font = `italic 800 ${rowH * 0.42}px ${FONT}`;
  g.fillText(`${r.points} p`, x, top + rowH * 0.66);
  g.textAlign = 'center';
  g.font = `800 ${rowH * 0.24}px ${FONT}`;
  const size = rowH * 0.2;
  let at = x - rowH * 1.75;
  for (const i of [2, 1, 0]) {
    if (!r.places?.[i]) continue;
    g.beginPath();
    g.arc(at, top + rowH / 2, size, 0, Math.PI * 2);
    g.fillStyle = MEDALS[i];
    g.fill();
    g.fillStyle = '#1b1210';
    g.fillText(String(r.places[i]), at, top + rowH / 2 + rowH * 0.085);
    at -= size * 2 + 8;
  }
  g.textAlign = 'left';
}

/** Draw the report; resolves to a canvas. */
export async function drawRaceReport(report) {
  const fonts = Promise.all(['800 40px Saira', 'italic 800 40px Saira', '600 30px Saira'].map((f) => document.fonts?.load(f).catch(() => {}) ?? null));
  await Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]); // (a font that is slow to come can be done without)
  const rows = report.rows.slice(0, 6);
  const [cars, anna, trophy, coin] = await Promise.all([
    Promise.all(rows.map((r) => svgImage(carSvg(r.car, { width: 220 })))),
    svgImage(annaSvg({ pose: 'cheer', width: 260 })),
    svgImage(icons.trophy.replace('currentColor', palette.gold[400])),
    svgImage(icons.coin.replace('currentColor', palette.gold[400])),
  ]);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  // Background: carbon with a burgundy sweep and a chequered strip.
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, palette.brand[700]);
  bg.addColorStop(0.42, palette.carbon[900]);
  bg.addColorStop(1, palette.carbon[950]);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 36; i++)
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? 'rgba(246,241,236,.08)' : 'rgba(0,0,0,.18)';
      g.fillRect(i * 30, H - 60 + j * 30, 30, 30);
    }

  // Header
  g.textBaseline = 'alphabetic';
  g.fillStyle = palette.brand[500];
  g.fillRect(64, 72, 14, 64);
  g.fillStyle = palette.ivory;
  g.font = `italic 800 64px ${FONT}`;
  g.fillText('RALLY', 96, 132);
  const rw = g.measureText('RALLY').width;
  g.fillStyle = palette.gold[400];
  g.fillText('PARTY', 96 + rw, 132);
  g.fillStyle = palette.carbon[200];
  g.font = `600 30px ${FONT}`;
  const sub = [report.title, report.world, report.rush ? `${report.games} minispel` : count(report.rounds, 'runda', 'rundor')].filter(Boolean).join(' · ');
  fitText(g, sub, 64, 186, 720, 30, 600);
  g.fillStyle = palette.carbon[300];
  g.font = `500 24px ${FONT}`;
  g.fillText(report.date, 64, 224);
  if (anna) g.drawImage(anna, W - 300, 30, 240, (240 * anna.height) / anna.width);

  // Classification
  let y = 290;
  g.fillStyle = palette.gold[400];
  g.font = `800 26px ${FONT}`;
  g.fillText(report.rush ? 'SLUTRESULTAT' : 'LOPPRAPPORT · SLUTRESULTAT', 64, y);
  y += 24;
  // Shorter rows for big groups, so the highlights and the awards still fit below.
  const rowH = rows.length > 5 ? 82 : rows.length > 4 ? 92 : 108;
  const carW = Math.min(220, ((rowH - 4) * 220) / 90);
  rows.forEach((r, i) => {
    const top = y + i * (rowH + 10);
    roundRect(g, 64, top, W - 128, rowH, 18);
    g.fillStyle = r.place === 0 ? 'rgba(238,192,100,.16)' : 'rgba(246,241,236,.06)';
    g.fill();
    g.fillStyle = r.color;
    g.fillRect(64, top + 14, 8, rowH - 28);
    g.fillStyle = r.place === 0 ? palette.gold[400] : palette.ivory;
    g.font = `italic 800 ${rowH * 0.5}px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(String(r.place + 1), 124, top + rowH * 0.68);
    g.textAlign = 'left';
    if (cars[i]) g.drawImage(cars[i], 168 + (220 - carW) / 2, top + (rowH - (carW * 90) / 220) / 2 + 2, carW, (carW * 90) / 220);
    g.fillStyle = palette.ivory;
    fitText(g, r.name, 408, top + rowH * 0.62, 340, rowH * 0.36, 800);
    // trophies and coins (at the minigame party: medals and points), right-aligned
    g.font = `800 ${rowH * 0.34}px ${FONT}`;
    const tx = W - 104;
    if (report.rush) return drawPoints(g, r, tx, top, rowH);
    const coinsText = String(r.coins);
    const cw = g.measureText(coinsText).width;
    g.textAlign = 'right';
    g.fillStyle = palette.ivory;
    g.fillText(coinsText, tx, top + rowH * 0.64);
    if (coin) g.drawImage(coin, tx - cw - 44, top + rowH / 2 - 19, 38, 38);
    const trophyText = String(r.trophies);
    const tx2 = tx - cw - 70;
    const tw = g.measureText(trophyText).width;
    g.fillText(trophyText, tx2, top + rowH * 0.64);
    if (trophy) g.drawImage(trophy, tx2 - tw - 46, top + rowH / 2 - 21, 42, 42);
    g.textAlign = 'left';
  });
  y += rows.length * (rowH + 10) + 40;

  // Highlights, then Anna's awards on one card
  const bits = [...report.highlights];
  if (report.awards.length)
    bits.push({
      title: 'Annas utmärkelser',
      text: report.awards.map((a) => `${a.name}: ${a.winners.length ? listed(a.winners) : 'ingen'}`).join(' · '),
      color: palette.gold[400],
    });
  const room = H - 112 - y;
  const gap = 10;
  const h = Math.max(72, Math.min(116, Math.floor(room / Math.max(1, bits.length)) - gap));
  const fit = Math.max(1, Math.min(bits.length, Math.floor((room + gap) / (h + gap))));
  const roomy = h >= 100;
  bits.slice(0, fit).forEach((b, i) => {
    const top = y + i * (h + gap);
    roundRect(g, 64, top, W - 128, h, 18);
    g.fillStyle = 'rgba(246,241,236,.06)';
    g.fill();
    g.fillStyle = b.color;
    g.fillRect(64, top + 12, 8, h - 24);
    g.fillStyle = palette.gold[300];
    g.font = `800 ${roomy ? 22 : 19}px ${FONT}`;
    g.fillText(b.title.toUpperCase(), 96, top + (roomy ? 36 : 28));
    g.fillStyle = palette.ivory;
    g.font = `600 ${roomy ? 30 : 26}px ${FONT}`;
    const lines = wrap(g, b.text, W - 200, roomy ? 2 : 1);
    const first = roomy && lines.length === 1 ? top + 80 : top + (roomy ? 70 : 58);
    lines.forEach((l, k) => g.fillText(l, 96, first + k * 32));
  });

  // Footer
  g.fillStyle = palette.carbon[300];
  g.font = `600 22px ${FONT}`;
  g.textAlign = 'right';
  g.fillText(`Tävlingsledare: Boten Anna · ${location.host}`, W - 64, H - 78);
  g.textAlign = 'left';
  return c;
}

/** The report as a picture file. */
export async function raceReportFile(report) {
  const canvas = await drawRaceReport(report);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('no image');
  return new File([blob], `rallyparty-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' });
}

/**
 * Save the report (see raceReportFile): the share sheet where the browser can share files (phones),
 * else a download. Resolves to 'shared', 'downloaded' or 'cancelled'.
 */
export async function saveRaceReport(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'RallyParty: lopprapporten' });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
