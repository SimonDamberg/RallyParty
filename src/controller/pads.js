// Phone control pads for the minigames. Each pad renders into the controller's main element and
// may update in place when only small details of the view change (same `controls` and `rev`).
// The host owns all game state; pads only send what the player pressed.

import { capture, esc, frame, press, setText, vibrate } from './padKit.js';
import { inkOn } from '../shared/palette.js';
import { num } from '../shared/svenska.js';
import { pack } from './packPad.js';
import { toyPads } from './toyPads.js';

/** A number as it is, with a decimal comma. */
const dec = (x) => String(x).replace('.', ',');

// ------------------------------------------------------------------ Marshal Says: flags

const FLAG_NAMES = { green: 'Grön', yellow: 'Gul', red: 'Röd', blue: 'Blå', chequered: 'Rutig' };

const flags = {
  render(c, v) {
    c.main.innerHTML = frame(v, '<div class="flag-grid"></div>', 'flags-pad');
    c.pad = { call: -1, taps: new Set(), order: '' };
    flags.update(c, v);
  },
  update(c, v) {
    const st = c.pad;
    const root = c.main.querySelector('.flags-pad');
    if (!root) return;
    const grid = root.querySelector('.flag-grid');
    const key = v.order.join();
    if (key !== st.order) {
      st.order = key;
      grid.innerHTML = v.order
        .map((id) => `<button class="flag-btn" data-id="${id}"><span class="flag-swatch fl-${id}"></span><span>${FLAG_NAMES[id] || id}</span></button>`)
        .join('');
      grid.querySelectorAll('.flag-btn').forEach((b) =>
        press(b, () => {
          const cur = c.view;
          if (!cur?.open) return;
          if (cur.state === 'decoy') {
            // (out of it: any flag, as often as you like)
            grid.querySelectorAll('.picked').forEach((o) => o.classList.remove('picked'));
            b.classList.add('picked');
            vibrate(12);
            return void c.send({ t: 'flag', flag: b.dataset.id, call: cur.call });
          }
          if (st.taps.has(b.dataset.id) || st.taps.size >= 3) return;
          st.taps.add(b.dataset.id);
          b.classList.add('picked');
          vibrate(18);
          c.send({ t: 'flag', flag: b.dataset.id, call: cur.call });
        }),
      );
    }
    if (v.call !== st.call) {
      st.call = v.call;
      st.taps.clear();
      grid.querySelectorAll('.picked').forEach((b) => b.classList.remove('picked'));
    }
    root.classList.toggle('closed', !v.open);
    root.classList.toggle('decoy', v.state === 'decoy');
    setText(c, v);
  },
};

// ------------------------------------------------------------------ Hill Climb: pedals

const pedals = {
  render(c, v) {
    c.main.innerHTML = frame(
      v,
      `<div class="pedal-row">
        <button class="pedal brake" data-k="brake"><span class="pedal-grip"></span>BROMS<small>i luften: nosen ner</small></button>
        <button class="pedal gas" data-k="gas"><span class="pedal-grip"></span>GAS<small>i luften: nosen upp</small></button>
      </div>`,
      'pedals-pad',
    );
    const state = { gas: 0, brake: 0 };
    const held = { gas: new Set(), brake: new Set() };
    const sync = () => c.send({ t: 'pedal', gas: state.gas, brake: state.brake });
    c.main.querySelectorAll('.pedal').forEach((b) => {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        capture(b, e.pointerId);
        held[k].add(e.pointerId);
        b.classList.add('down');
        if (!state[k]) {
          state[k] = 1;
          vibrate(10);
          sync();
        }
      });
      const up = (e) => {
        held[k].delete(e.pointerId);
        if (held[k].size) return;
        b.classList.remove('down');
        if (state[k]) {
          state[k] = 0;
          sync();
        }
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
    });
  },
  update: setText,
};

// ------------------------------------------------------------------ Livery Code: colour stripes

const livery = {
  render(c, v) {
    const prevDraft = c.pad?.kind === 'livery' && c.pad.rows === v.rows.length ? c.pad.draft : null;
    c.pad = { kind: 'livery', rows: v.rows.length, draft: prevDraft || Array(v.slots).fill(null) };
    const paint = (id) => v.paints.find((p) => p.id === id);
    const chip = (id, mark = '') => {
      const p = paint(id);
      return p ? `<i class="lv-chip ${mark}" style="--c:${p.hex};--ink:${inkOn(p.hex)}"><b>${p.letter}</b></i>` : `<i class="lv-chip empty"></i>`;
    };
    // Paints ruled out everywhere get dimmed, like a used letter on a word-game keyboard.
    const status = {};
    for (const r of v.rows)
      r.g.forEach((id, i) => {
        const m = r.m[i];
        if (m === 'hit') status[id] = 'hit';
        else if (m === 'near' && status[id] !== 'hit') status[id] = 'near';
        else if (!status[id]) status[id] = 'miss';
      });
    // (from the bottom up, see .lv-board: what one is working on is always in sight, however many tries there are)
    const rows = v.rows.map((r) => `<div class="lv-row">${r.g.map((id, i) => chip(id, r.m[i])).join('')}</div>`).reverse().join('');
    const left = Math.max(0, v.max - v.rows.length);
    c.main.innerHTML = frame(
      v,
      `<div class="lv-board">${v.done ? '' : `<div class="lv-row draft"></div>`}${rows}</div>
       ${v.done ? '' : `<div class="lv-left muted">${left} försök kvar</div>
       <div class="lv-paints">${v.paints
         .map((p) => `<button class="lv-paint ${status[p.id] || ''}" data-id="${p.id}" style="--c:${p.hex};--ink:${inkOn(p.hex)}"><b>${p.letter}</b><small>${esc(p.name)}</small></button>`)
         .join('')}</div>
       <div class="lv-actions"><button class="btn ghost lv-back">⌫ Ångra</button><button class="btn gold lv-send" disabled>Skicka koden</button></div>`}`,
      'livery-pad' + (v.solved ? ' solved' : ''),
    );
    if (v.done) return;
    const draftEl = c.main.querySelector('.lv-row.draft');
    const sendBtn = c.main.querySelector('.lv-send');
    const drawDraft = () => {
      const d = c.pad.draft;
      draftEl.innerHTML = d.map((id, i) => `<button class="lv-slot" data-i="${i}">${chip(id)}</button>`).join('');
      draftEl.querySelectorAll('.lv-slot').forEach((b) =>
        press(b, () => {
          c.pad.draft[+b.dataset.i] = null;
          drawDraft();
        }),
      );
      sendBtn.disabled = d.some((x) => x == null);
      const n = d.filter(Boolean).length;
      if (n !== (c.pad.told || 0)) c.send({ t: 'draft', n: (c.pad.told = n) }); // the big screen shows how far you are
      // The secret never repeats a paint, so a paint already in the draft is pressed in.
      paintBtns.forEach((b) => b.classList.toggle('in-draft', d.includes(b.dataset.id)));
    };
    const paintBtns = c.main.querySelectorAll('.lv-paint');
    paintBtns.forEach((b) =>
      press(b, () => {
        const d = c.pad.draft;
        const i = d.indexOf(null);
        if (i < 0 || d.includes(b.dataset.id)) return;
        d[i] = b.dataset.id;
        vibrate(10);
        drawDraft();
      }),
    );
    press(c.main.querySelector('.lv-back'), () => {
      const d = c.pad.draft;
      for (let i = d.length - 1; i >= 0; i--)
        if (d[i] != null) {
          d[i] = null;
          break;
        }
      drawDraft();
    });
    press(sendBtn, () => {
      if (sendBtn.disabled) return;
      sendBtn.disabled = true;
      c.send({ t: 'guess', g: [...c.pad.draft] });
      c.pad.draft = Array(v.slots).fill(null);
      c.pad.rows = -1;
    });
    drawDraft();
  },
  update: setText,
};

// ------------------------------------------------------------------ Pit Stop Panic: crew buttons

const PIT_BTNS = {
  gun: { label: 'SKRUVA', sub: 'håll in', icon: '⟳' },
  off: { label: 'DÄCK AV', sub: 'tryck', icon: '⇤' },
  on: { label: 'DÄCK PÅ', sub: 'tryck', icon: '⇥' },
  jack: { label: 'DOMKRAFT', sub: 'tryck', icon: '⇩' },
};

const pit = {
  render(c, v) {
    const btns = v.btns.map((id) => {
      const b = PIT_BTNS[id];
      return `<button class="pit-btn pit-${id}" data-id="${id}"><span class="pit-icon">${b.icon}</span>${b.label}<small>${b.sub}</small><i class="pit-fill"></i></button>`;
    });
    c.main.innerHTML = frame(
      v,
      `<div class="pit-grid n${v.btns.length}">${btns.join('')}</div>
       <button class="lolly"><span class="lolly-head">STOPP</span><small>släpp på grönt</small></button>`,
      'pit-pad',
    );
    c.pad = { kind: 'pit', buzz: v.buzz };
    c.main.querySelectorAll('.pit-btn').forEach((b) => {
      const id = b.dataset.id;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        capture(b, e.pointerId);
        b.classList.add('down');
        vibrate(12);
        c.send({ t: 'pit', act: id, down: true });
      });
      const up = () => {
        if (!b.classList.contains('down')) return;
        b.classList.remove('down');
        c.send({ t: 'pit', act: id, down: false });
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    });
    press(c.main.querySelector('.lolly'), () => {
      if (c.view?.phase !== 'lolly' && c.view?.phase !== 'go') return;
      vibrate(25);
      c.send({ t: 'pit', act: 'go', down: true });
    });
    pit.update(c, v);
  },
  update(c, v) {
    const root = c.main.querySelector('.pit-pad');
    if (!root) return;
    root.dataset.phase = v.phase;
    root.classList.toggle('idle', !v.mine);
    root.querySelectorAll('.pit-btn').forEach((b) => b.classList.toggle('hint', v.hint === b.dataset.id));
    root.querySelectorAll('.pit-gun').forEach((b) => b.style.setProperty('--fill', String(v.hold || 0)));
    const lolly = root.querySelector('.lolly');
    lolly.querySelector('.lolly-head').textContent = v.phase === 'go' ? 'KÖR!' : 'STOPP';
    if (v.buzz && v.buzz !== c.pad.buzz) {
      c.pad.buzz = v.buzz;
      vibrate(v.bad ? [60, 40, 60] : 30);
      root.classList.remove('bad', 'good');
      void root.offsetWidth;
      root.classList.add(v.bad ? 'bad' : 'good');
    }
    setText(c, v);
  },
};

// ------------------------------------------------------------------ Pace Notes: four note pads

const NOTE_PADS = [
  { label: 'KRÖN', icon: '▲' },
  { label: 'VÄNSTER', icon: '◀' },
  { label: 'HÖGER', icon: '▶' },
  { label: 'HÅRNÅL', icon: '▼' },
];

const notes = {
  render(c, v) {
    c.main.innerHTML = frame(
      v,
      `<div class="note-dots"></div>
       <div class="note-pad">${NOTE_PADS.map((n, i) => `<button class="note-btn n${i}" data-n="${i}"><span>${n.icon}</span><small>${n.label}</small></button>`).join('')}</div>
       <div class="note-lives"></div>`,
      'notes-pad',
    );
    c.pad = { kind: 'notes', round: v.round, taps: 0 };
    c.main.querySelectorAll('.note-btn').forEach((b) =>
      press(b, () => {
        const cur = c.view;
        if (cur?.phase !== 'input' || c.pad.round !== cur.round || c.pad.taps >= cur.len) return;
        c.pad.taps++;
        b.classList.remove('flash');
        void b.offsetWidth;
        b.classList.add('flash');
        vibrate(12);
        c.send({ t: 'note', n: +b.dataset.n, round: cur.round });
        notes.dots(c, cur);
      }),
    );
    notes.update(c, v);
  },
  dots(c, v) {
    const el = c.main.querySelector('.note-dots');
    const got = Math.max(v.got || 0, v.phase === 'input' ? c.pad.taps : 0);
    el.innerHTML = Array.from({ length: v.len }, (_, i) => `<i class="${i < got ? 'on' : ''}"></i>`).join('');
  },
  update(c, v) {
    const root = c.main.querySelector('.notes-pad');
    if (!root) return;
    if (v.round !== c.pad.round) c.pad = { ...c.pad, round: v.round, taps: 0 };
    root.dataset.phase = v.phase;
    root.querySelector('.note-lives').innerHTML = `${'♥'.repeat(v.lives)}<span class="lost">${'♥'.repeat(Math.max(0, (v.maxLives || 2) - v.lives))}</span>`;
    if (v.flash != null && v.flashK !== c.pad.flashK) {
      // Echo the note being read out during the watch phase.
      c.pad.flashK = v.flashK;
      const b = root.querySelector(`.note-btn.n${v.flash}`);
      b?.classList.remove('flash');
      void b?.offsetWidth;
      b?.classList.add('flash');
    }
    notes.dots(c, v);
    setText(c, v);
  },
};

// ------------------------------------------------------------------ Photo Finish: slider or stopwatch

const estimate = {
  render(c, v) {
    c.pad = { kind: 'estimate', k: v.k, locked: v.phase === 'locked', value: v.value ?? Math.round((v.min + v.max) / 2 / v.step) * v.step, sw: null };
    let body;
    if (v.mode === 'stopwatch') {
      body = `<div class="sw-face"><span class="sw-time">0,00</span><small>sekunder</small></div>
        <button class="sw-btn">START</button>`;
    } else {
      body = `<div class="est-readout"><span class="est-val"></span><small>${esc(v.unit || '')}</small></div>
        <input class="est-range" type="range" min="${v.min}" max="${v.max}" step="${v.step}" value="${c.pad.value}">
        <div class="est-scale"><span>${dec(v.min)}</span><span>${dec(v.max)}</span></div>
        <div class="est-nudge"><button class="btn ghost" data-d="-1">−</button><button class="btn gold est-lock">Lås svaret</button><button class="btn ghost" data-d="1">+</button></div>`;
    }
    c.main.innerHTML = frame(v, `<div class="est-prompt">${esc(v.prompt || '')}</div>${body}`, 'est-pad');
    const root = c.main.querySelector('.est-pad');
    const fmt = (x) => (v.step < 1 ? num(x, String(v.step).split('.')[1]?.length || 1) : String(Math.round(x)));
    if (v.mode === 'stopwatch') {
      const btn = root.querySelector('.sw-btn');
      const face = root.querySelector('.sw-time');
      const tick = () => {
        const sw = c.pad.sw;
        if (!sw || sw.stopped || !document.body.contains(face)) return;
        const t = (performance.now() - sw.t0) / 1000;
        face.textContent = t < (v.blindAfter ?? 1.5) ? num(t, 2) : '?,??';
        requestAnimationFrame(tick);
      };
      press(btn, () => {
        const cur = c.view;
        if (cur?.phase !== 'answer' || cur.k !== c.pad.k || c.pad.locked) return;
        if (!c.pad.sw) {
          c.pad.sw = { t0: performance.now() };
          btn.textContent = 'STOPP';
          btn.classList.add('running');
          vibrate(20);
          c.send({ t: 'est', k: cur.k, started: true });
          requestAnimationFrame(tick);
        } else {
          const t = (performance.now() - c.pad.sw.t0) / 1000;
          c.pad.sw.stopped = true;
          c.pad.locked = true;
          face.textContent = num(t, 2);
          btn.textContent = 'STOPPAD';
          btn.classList.remove('running');
          btn.disabled = true;
          vibrate(40);
          c.send({ t: 'est', k: cur.k, value: Math.round(t * 1000) / 1000, lock: true });
        }
      });
    } else {
      const range = root.querySelector('.est-range');
      const out = root.querySelector('.est-val');
      const lockBtn = root.querySelector('.est-lock');
      let last = 0;
      const set = (x, final = false) => {
        x = Math.min(v.max, Math.max(v.min, Math.round(x / v.step) * v.step));
        c.pad.value = x;
        range.value = x;
        out.textContent = fmt(x);
        const now = performance.now();
        if (final || now - last > 120) {
          last = now;
          const cur = c.view;
          if (cur?.k === c.pad.k && (cur.phase === 'answer' || cur.phase === 'watch')) c.send({ t: 'est', k: c.pad.k, value: x, lock: final });
        }
      };
      range.addEventListener('input', () => !c.pad.locked && set(+range.value));
      root.querySelectorAll('.est-nudge [data-d]').forEach((b) => press(b, () => !c.pad.locked && set(c.pad.value + +b.dataset.d * v.step)));
      press(lockBtn, () => {
        if (c.pad.locked || c.view?.phase !== 'answer') return;
        c.pad.locked = true;
        vibrate(30);
        set(c.pad.value, true);
        estimate.update(c, c.view);
      });
      out.textContent = fmt(c.pad.value);
    }
    estimate.update(c, v);
  },
  update(c, v) {
    const root = c.main.querySelector('.est-pad');
    if (!root) return;
    if (v.phase === 'locked') c.pad.locked = true;
    root.dataset.phase = v.phase;
    root.classList.toggle('locked', !!c.pad.locked);
    const lockBtn = root.querySelector('.est-lock');
    if (lockBtn) {
      lockBtn.disabled = c.pad.locked || v.phase !== 'answer';
      lockBtn.textContent = c.pad.locked ? 'Låst ✓' : 'Lås svaret';
    }
    const range = root.querySelector('.est-range');
    if (range) range.disabled = !!c.pad.locked || v.phase === 'reveal';
    setText(c, v);
  },
};

// ------------------------------------------------------------------ Tow Truck Tug: alternate heave pads + winch

const tug = {
  render(c, v) {
    c.main.innerHTML = frame(
      v,
      `${v.winch ? '<button class="winch-btn"><i class="winch-fill"></i><span>VINSCH</span></button>' : ''}
       <div class="heave-row"><button class="heave" data-s="0">DRA<small>vänster</small></button><button class="heave" data-s="1">DRA<small>höger</small></button></div>
       <div class="tug-count muted">0 tag</div>`,
      `tug-pad role-${v.role}`,
    );
    const st = (c.pad = { kind: 'tug', last: -1, pending: 0, count: 0 });
    const countEl = c.main.querySelector('.tug-count');
    c.main.querySelectorAll('.heave').forEach((b) =>
      press(b, () => {
        const s = +b.dataset.s;
        b.classList.remove('bump');
        void b.offsetWidth;
        b.classList.add('bump');
        // Only alternating presses pull: left, right, left, right…
        if (s === st.last) {
          b.classList.add('wrong');
          setTimeout(() => b.classList.remove('wrong'), 120);
          return;
        }
        st.last = s;
        st.pending++;
        st.count++;
        countEl.textContent = `${st.count} tag`;
      }),
    );
    clearInterval(c.tugTimer);
    c.tugTimer = setInterval(() => {
      if (!document.body.contains(countEl)) return clearInterval(c.tugTimer);
      if (st.pending) c.send({ t: 'tap', n: st.pending });
      st.pending = 0;
    }, 60);
    const w = c.main.querySelector('.winch-btn');
    if (w)
      press(w, () => {
        if ((c.view?.charge ?? 0) < 1) return;
        vibrate([30, 20, 80]);
        c.send({ t: 'winch' });
      });
    tug.update(c, v);
  },
  update(c, v) {
    const w = c.main.querySelector('.winch-btn');
    if (w) {
      w.style.setProperty('--fill', String(v.charge ?? 0));
      w.classList.toggle('ready', (v.charge ?? 0) >= 1);
      w.classList.toggle('active', !!v.winching);
    }
    setText(c, v);
  },
};

// ------------------------------------------------------------------ Racing Line: draw through the corner

const draw = {
  render(c, v) {
    c.main.innerHTML = frame(
      v,
      `<div class="draw-wrap"><canvas class="draw-canvas"></canvas></div>
       <div class="draw-actions"><button class="btn ghost draw-redo">Rita om</button><button class="btn gold draw-send" disabled>Skicka spåret</button></div>`,
      'draw-pad',
    );
    const st = (c.pad = { kind: 'draw', k: v.k, pts: [], sent: v.phase !== 'draw', drawing: false });
    const wrap = c.main.querySelector('.draw-wrap');
    const cv = c.main.querySelector('.draw-canvas');
    const ctx = cv.getContext('2d');
    const sendBtn = c.main.querySelector('.draw-send');
    const redoBtn = c.main.querySelector('.draw-redo');
    const tr = v.track;
    let S = 300;
    let dpr = 1;
    const fit = () => {
      const r = wrap.getBoundingClientRect();
      S = Math.max(120, Math.min(r.width - 20, r.height)); // (its margins, see .draw-wrap)
      dpr = Math.min(3, window.devicePixelRatio || 1);
      cv.width = S * dpr;
      cv.height = S * dpr;
      cv.style.width = cv.style.height = S + 'px';
      paint();
    };
    const P = (p) => [p[0] * S, p[1] * S];
    const poly = (pts, close = false) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(...P(p)) : ctx.moveTo(...P(p))));
      if (close) ctx.closePath();
    };
    const near = (p, q, r) => Math.hypot(p[0] - q[0], p[1] - q[1]) < r;
    const mid = (g) => [(g[0][0] + g[1][0]) / 2, (g[0][1] + g[1][1]) / 2];
    function paint() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#3d6b35';
      ctx.fillRect(0, 0, S, S);
      // gravel traps on the outside, then the tarmac ribbon
      ctx.lineJoin = ctx.lineCap = 'round';
      poly([...tr.outer, ...[...tr.inner].reverse()], true);
      ctx.fillStyle = '#3a3a40';
      ctx.fill();
      for (const [edge, kerb] of [
        [tr.outer, '#e5333f'],
        [tr.inner, '#f6f1ec'],
      ]) {
        poly(edge);
        ctx.strokeStyle = kerb;
        ctx.lineWidth = 5;
        ctx.setLineDash([8, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const [g, col, label] of [
        [tr.start, '#22b573', 'START'],
        [tr.finish, '#f6f1ec', 'MÅL'],
      ]) {
        poly(g);
        ctx.strokeStyle = col;
        ctx.lineWidth = 4;
        ctx.stroke();
        const m = P(mid(g));
        ctx.fillStyle = col;
        ctx.font = '800 13px Saira, sans-serif';
        ctx.textAlign = 'center';
        // label beside the gate, flipped to the other side when it would fall off the canvas
        let ly = m[1] + (label === 'START' ? 18 : -10);
        if (ly > S - 4) ly = m[1] - 10;
        if (ly < 14) ly = m[1] + 18;
        ctx.fillText(label, Math.max(24, Math.min(S - 24, m[0])), ly);
      }
      if (st.pts.length > 1) {
        poly(st.pts);
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 9;
        ctx.stroke();
        ctx.strokeStyle = c.me?.color || '#eec064';
        ctx.lineWidth = 5;
        ctx.stroke();
      } else {
        const m = P(mid(tr.start));
        ctx.fillStyle = 'rgba(238,192,100,0.9)';
        ctx.beginPath();
        ctx.arc(m[0], m[1], 10 + Math.sin(performance.now() / 200) * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return [Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000, Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000];
    };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (st.sent || c.view?.phase !== 'draw') return;
      const p = pos(e);
      // Lines start at the start gate (or carry on from where you lifted your finger).
      const from = st.pts.length ? st.pts[st.pts.length - 1] : mid(tr.start);
      if (!near(p, from, 0.14)) {
        wrap.classList.remove('nudge');
        void wrap.offsetWidth;
        wrap.classList.add('nudge');
        return;
      }
      capture(cv, e.pointerId);
      st.drawing = true;
      if (!st.pts.length) st.pts.push(mid(tr.start));
      st.pts.push(p);
      paint();
    });
    /** The line, thinned out to keep the message small. The big screen gets a draft now and then: that one counts when time runs out. */
    const post = (draft) => {
      const out = [];
      for (const p of st.pts) if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 0.008) out.push(p);
      if (out.length > 4) c.send({ t: 'line', k: v.k, pts: out.slice(0, 200), ...(draft ? { draft } : {}) });
      st.posted = performance.now();
    };
    cv.addEventListener('pointermove', (e) => {
      if (!st.drawing) return;
      const p = pos(e);
      const q = st.pts[st.pts.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.012 && st.pts.length < 400) st.pts.push(p);
      paint();
      if (!st.sent && performance.now() - (st.posted || 0) > 400) post(true);
    });
    const end = () => {
      if (!st.drawing) return;
      st.drawing = false;
      const last = st.pts[st.pts.length - 1];
      sendBtn.disabled = !(st.pts.length > 4 && near(last, mid(tr.finish), 0.16));
      if (!sendBtn.disabled) vibrate(20);
      if (!st.sent) post(true);
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    press(redoBtn, () => {
      if (st.sent) return;
      st.pts = [];
      sendBtn.disabled = true;
      paint();
    });
    press(sendBtn, () => {
      if (sendBtn.disabled || st.sent) return;
      st.sent = true;
      sendBtn.disabled = redoBtn.disabled = true;
      sendBtn.textContent = 'Skickat ✓';
      post(false);
    });
    const pulse = () => {
      if (!document.body.contains(cv)) return;
      if (!st.pts.length) paint();
      requestAnimationFrame(pulse);
    };
    requestAnimationFrame(() => {
      fit();
      pulse();
    });
    draw.update(c, v);
  },
  update(c, v) {
    const root = c.main.querySelector('.draw-pad');
    // A new corner always needs a fresh canvas, whatever rev the host sent
    if (!root || c.pad?.kind !== 'draw' || c.pad.k !== v.k) return draw.render(c, v);
    root.dataset.phase = v.phase;
    if (v.phase !== 'draw' && c.pad) c.pad.sent = true;
    const send = root.querySelector('.draw-send');
    if (v.phase !== 'draw' && send && !send.textContent.includes('✓')) {
      send.disabled = true;
      root.querySelector('.draw-redo').disabled = true;
      send.textContent = v.phase === 'watch' ? 'Titta på din bil!' : 'Tiden är ute';
    }
    setText(c, v);
  },
};

export const pads = { flags, pedals, livery, pit, notes, estimate, tug, draw, pack, ...toyPads };
