// The select screen of the minigame party (see arcade.js): every minigame in a grid, with a stamp on those that
// have been played this evening and the name of who won them last. Beside it the standings, and Anna.
import { annaSvg } from '../shared/annaSvg.js';
import { icons } from '../shared/carSvg.js';
import { esc, avatar } from './hud.js';
import { sfx } from './sfx.js';
import { grown } from './scale.js';
import { stamp, medals, die } from '../shared/stamps.js';
import { listed } from '../shared/svenska.js';

const champ = (by) => (by.length ? `<span class="mgt-champ" style="--c:${by[0].color}" title="Vann senast">${icons.trophy}<span>${esc(listed(by.map((w) => w.name)))}</span></span>` : '');

const row = (r, i, all) => `
  <div class="ch-row ${r.away ? 'offline' : ''} ${r.place === 0 && r.games ? 'first' : ''}" data-id="${esc(r.player.id)}" data-points="${r.points}" data-medals="${r.places.slice(0, 3)}" style="--c:${r.player.color}">
    <span class="ch-pos">${all.some((x) => x.games) ? r.place + 1 : '–'}</span>
    ${avatar(r.player, grown(58))}
    <span class="ch-who"><b>${esc(r.player.name)}</b><span class="medals">${r.away ? '<small>borta</small>' : ''}${medals(r.places)}</span></span>
    <span class="ch-pts"><b>${r.points}</b><small>p</small></span>
    ${r.player.bot ? '' : `<button class="lp-off ch-off" data-off="${esc(r.player.id)}" title="Plocka bort ${esc(r.player.name)}" aria-label="Plocka bort ${esc(r.player.name)}">×</button>`}
  </div>`;

/**
 * Put it on the big screen. tiles: [{ id, name, picture, times, by }]; rows: the standings (arcade.js's table()).
 * before: { rows, tiles }, what it said the last time: it says so again until news() is called.
 */
export function chooser(hud, { tiles, rows, before = null, games = 0, demo = false, line = '', tease, onPick, onAny, onEnd, onTakeOff }) {
  const old = (id) => (before ? before.tiles.get(id) || { times: 0, by: [] } : null);
  const played = tiles.filter((t) => t.times).length;
  const panel = hud.showPanel(
    `
    <div class="chooser">
      <div class="ch-main">
        <div class="ch-head">
          <h1>Välj ${games ? 'nästa' : 'ett'} minispel</h1>
          <p>${played ? `<b>${played}</b> av ${tiles.length} ${played > 1 ? 'spelade' : 'spelat'} i kväll` : `${tiles.length} minispel, inget spelat än`}</p>
        </div>
        <div class="ch-grid">
          ${tiles
            .map((t) => {
              const { times, by } = old(t.id) || t;
              return `
          <button class="mgt ${times ? 'played' : ''}" data-id="${t.id}">
            <span class="mgt-pic"><img src="${t.picture}" alt="" draggable="false">${champ(by)}</span>
            <span class="mgt-name">${esc(t.name)}</span>
            ${stamp(times)}
          </button>`;
            })
            .join('')}
          <button class="mgt any">${die}<span><b>Slumpa</b><small>Anna väljer åt er</small></span>${demo ? '' : '<kbd>S</kbd>'}</button>
        </div>
      </div>
      <div class="ch-spot" hidden></div>
      <aside class="ch-side">
        <div class="ch-table">
          <div class="ch-table-head">${icons.flag}<span>Ställning</span><small>${games ? `${games} minispel` : ''}</small></div>
          <div class="ch-rows"></div>
        </div>
        <div class="anna-says compact ch-anna">
          <div class="anna-says-fig">${annaSvg({ head: true, width: grown(84), talking: true })}</div>
          <p class="anna-says-text"></p>
        </div>
        <button class="btn ghost ch-end">${games ? 'Till prispallen' : 'Till lobbyn'}</button>
      </aside>
    </div>`,
    'chooser-panel',
  );
  const $ = (s) => panel.querySelector(s);
  const grid = $('.ch-grid');
  const list = $('.ch-rows');
  const cards = [...grid.querySelectorAll('.mgt')];
  const here = () => grid.isConnected;
  const later = (ms, fn) => setTimeout(() => here() && fn(), ms);

  // --- Anna ----------------------------------------------------------------------------------------
  const words = $('.ch-anna .anna-says-text');
  const mouth = $('.ch-anna svg');
  let talk = 0;
  let held = 0;
  /** hold: this is worth hearing out, whatever the mouse is over. */
  const say = (text, hold = false) => {
    if (!hold && performance.now() < held) return;
    held = hold ? performance.now() + 2600 : 0;
    if (words.textContent === text) return;
    words.textContent = text;
    mouth.classList.add('talking');
    clearTimeout(talk);
    talk = later(Math.min(4000, 500 + text.length * 35), () => mouth.classList.remove('talking'));
  };
  words.textContent = line;
  talk = later(1500 + line.length * 35, () => mouth.classList.remove('talking'));

  // --- the tile under the mouse, or that the keyboard has got to -------------------------------------
  let on = null;
  let quiet = 0;
  const mark = (card) => {
    if (card === on) return;
    on?.classList.remove('on');
    on = card;
    on?.classList.add('on');
  };
  const point = (card) => {
    if (busy || card === on) return;
    mark(card);
    clearTimeout(quiet);
    if (card) quiet = later(110, () => say(card.dataset.id ? tease(card.dataset.id) : 'Låt mig välja! Jag är helt opartisk. Nästan.'));
    else quiet = later(700, () => say(line));
  };
  let busy = false;
  const born = performance.now();
  // (only a mouse that moves: the grid may well open under one that lies still)
  grid.onpointermove = (e) => e.pointerType !== 'touch' && point(e.target.closest('.mgt'));
  grid.onpointerleave = () => point(null);
  grid.onfocusin = (e) => e.target.matches(':focus-visible') && point(e.target.closest('.mgt'));
  grid.onclick = (e) => {
    const card = e.target.closest('.mgt');
    if (!card || busy || performance.now() - born < 700) return; // (the second half of a double click on what was here before)
    if (card.dataset.id) onPick(card.dataset.id);
    else onAny();
  };

  /** The card in that direction from this one: on the same line the next one, else the nearest over or under it. */
  const neighbour = (card, dx, dy) => {
    if (dx) return cards[(cards.indexOf(card) + dx + cards.length) % cards.length];
    const mid = (c) => c.offsetLeft + c.offsetWidth / 2;
    const lines = [...new Set(cards.map((c) => c.offsetTop))].sort((a, b) => a - b);
    const line = lines[(lines.indexOf(card.offsetTop) + dy + lines.length) % lines.length];
    return cards.filter((c) => c.offsetTop === line).sort((a, b) => Math.abs(mid(a) - mid(card)) - Math.abs(mid(b) - mid(card)))[0];
  };
  const ARROWS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
  const onKey = (e) => {
    if (!here()) return removeEventListener('keydown', onKey);
    if (busy || e.ctrlKey || e.metaKey || e.altKey) return;
    const way = ARROWS[e.key];
    if (way) {
      e.preventDefault();
      (on ? neighbour(on, ...way) : cards[0]).focus({ focusVisible: true });
      point(document.activeElement.closest('.mgt'));
      sfx.click();
    } else if (!e.repeat && (e.key === 's' || e.key === 'S')) onAny();
  };
  addEventListener('keydown', onKey);

  // --- that will do: asked twice, or one slip of the mouse ends the evening ---------------------------
  const end = $('.ch-end');
  const label = end.textContent;
  let sure = 0;
  end.onclick = () => {
    if (busy) return;
    if (!games || performance.now() < sure) return onEnd();
    sure = performance.now() + 3500;
    end.textContent = 'Säker? Klicka igen';
    end.classList.add('sure');
    later(3500, () => {
      end.textContent = label;
      end.classList.remove('sure');
    });
  };

  /** In a small window (the demo on a phone) there is no grid: the one the light is on takes the standings' place. */
  const spot = (card) => {
    if (grid.offsetWidth) return;
    const el = $('.ch-spot');
    el.hidden = false;
    $('.chooser').classList.add('spot');
    // (a copy that is drawn at once, or the name would be ahead of its picture)
    const picture = Object.assign(card.querySelector('img').cloneNode(), { decoding: 'sync' });
    el.replaceChildren(picture, card.querySelector('.mgt-name').textContent);
  };

  // --- the standings ----------------------------------------------------------------------------------
  /** Whoever gained a place slides up past the others, once the new points have been counted. */
  const standings = (next) => {
    const was = new Map([...list.querySelectorAll('.ch-row')].map((el) => [el.dataset.id, { ...el.dataset, x: el.offsetLeft, y: el.offsetTop, pos: el.querySelector('.ch-pos').textContent }]));
    list.innerHTML = next.length ? next.map(row).join('') : '<div class="empty">Väntar på förare…</div>';
    list.classList.toggle('full', next.length > 4);
    const counting = next.some((r) => was.has(r.player.id) && Number(was.get(r.player.id).points) < r.points);
    const wait = counting ? 900 : 0;
    for (const el of list.querySelectorAll('.ch-row')) {
      const w = was.get(el.dataset.id);
      if (!w) {
        if (was.size) el.animate({ scale: [0.7, 1], opacity: [0, 1] }, { duration: 350, easing: 'cubic-bezier(.3,1.6,.6,1)' });
        continue;
      }
      const [dx, dy] = [w.x - el.offsetLeft, w.y - el.offsetTop];
      const pos = el.querySelector('.ch-pos');
      const place = pos.textContent;
      if (wait && w.pos !== place) {
        pos.textContent = w.pos;
        later(wait, () => (pos.textContent = place));
      }
      if (Math.abs(dx) + Math.abs(dy) > 1) {
        el.style.zIndex = w.pos > place ? 2 : 1;
        el.animate({ translate: [`${dx}px ${dy}px`, '0 0'] }, { duration: 620, delay: wait, fill: 'backwards', easing: 'cubic-bezier(.35,1.25,.5,1)' });
      }
      const gain = Number(el.dataset.points) - Number(w.points);
      if (gain > 0) {
        const pts = el.querySelector('.ch-pts');
        const num = pts.querySelector('b');
        pts.insertAdjacentHTML('beforeend', `<em>+${gain}</em>`);
        const t0 = performance.now() + 250;
        const step = () => {
          const k = Math.min(1, Math.max(0, (performance.now() - t0) / 450));
          num.textContent = Math.round(Number(w.points) + gain * k);
          if (k < 1 && here()) requestAnimationFrame(step);
        };
        step();
      }
      if (w.medals !== el.dataset.medals) {
        const [a, b] = [w.medals, el.dataset.medals].map((s) => s.split(',').map(Number));
        const k = b.findIndex((n, i) => n > (a[i] || 0));
        el.querySelector(`.medal.m${k + 1}`)?.classList.add('new');
      }
    }
  };
  standings(before?.rows || rows);
  list.onclick = (e) => e.target.dataset.off && onTakeOff(e.target.dataset.off);

  return {
    standings,
    say,
    /** What has happened since it was last on: a stamp on what was just played, and the points. */
    news() {
      if (!before) return;
      const fresh = tiles.filter((t) => t.times > (before.tiles.get(t.id)?.times || 0));
      later(180, () => {
        for (const t of fresh) {
          const card = cards.find((c) => c.dataset.id === t.id);
          card.classList.add('played', 'just');
          card.querySelector('.mgt-stamp')?.remove();
          card.querySelector('.mgt-champ')?.remove();
          card.insertAdjacentHTML('beforeend', stamp(t.times));
          card.querySelector('.mgt-pic').insertAdjacentHTML('beforeend', champ(t.by));
        }
      });
      if (fresh.length) later(330, () => sfx.clunk());
      later(fresh.length ? 750 : 100, () => standings(rows));
      before = null;
    },
    /** The light is on this one now (Anna is choosing). */
    light(id) {
      busy = true;
      const card = cards.find((c) => c.dataset.id === id);
      mark(card);
      spot(card);
    },
    /** This one it is: its card comes forward, and the curtain is on its way. */
    picked(id, text) {
      busy = true;
      say(text, true);
      clearTimeout(quiet);
      const card = cards.find((c) => c.dataset.id === id);
      mark(card);
      spot(card);
      grid.classList.add('chosen');
      const [c, g] = [card, grid].map((el) => el.getBoundingClientRect());
      const s = Math.min(2.4, (g.height * 0.6) / c.height, (g.width * 0.6) / c.width);
      if (!(s > 1)) return; // (there is no grid here: see spot())
      const [dx, dy] = [g.left + g.width / 2 - c.left - c.width / 2, g.top + g.height / 2 - c.top - c.height / 2];
      card.animate({ translate: ['0 -4px', `${dx}px ${dy}px`], scale: [1.045, s] }, { duration: 460, easing: 'cubic-bezier(.3,1.2,.4,1)', fill: 'forwards' });
    },
    close() {
      removeEventListener('keydown', onKey);
    },
  };
}
