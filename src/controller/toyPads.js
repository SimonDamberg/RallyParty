// Phone pads you hold, push, pull and draw on: the trigger (Slot Car Sprint, Overpacked), the
// lever (Anna's Watching), the rubber band (Twang!) and the sketch pad (Sketchy Signs).
import { INKS, PAPER, paintStroke } from '../shared/doodle.js';
import { inkOn } from '../shared/palette.js';
import { capture, esc, frame, press, setText, sharpCanvas, stream, vibrate } from './padKit.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mine = (c) => c.me?.color || '#c93a54';

// ------------------------------------------------------------------ one big button: hold it, or tap it
// { label, sub, wait: nothing to press just now, heat: 0..1 how close to trouble }

const trigger = {
  render(c, v) {
    c.main.innerHTML = frame(v, '<button class="trigger"><i class="trigger-heat"></i><b></b><small></small></button>', 'trigger-pad');
    const btn = c.main.querySelector('.trigger');
    btn.style.setProperty('--c', mine(c));
    btn.style.setProperty('--ink', inkOn(mine(c)));
    const held = new Set();
    let down = false;
    const set = (on) => {
      if (on === down) return;
      down = on;
      btn.classList.toggle('down', on);
      if (on) vibrate(14);
      c.send({ t: 'btn', down: on });
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (c.view?.wait) return;
      capture(btn, e.pointerId);
      held.add(e.pointerId);
      set(true);
    });
    const up = (e) => held.delete(e.pointerId) && !held.size && set(false);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(t, up);
    trigger.update(c, v);
  },
  update(c, v) {
    const btn = c.main.querySelector('.trigger');
    if (!btn) return;
    btn.querySelector('b').textContent = v.label || 'KÖR';
    btn.querySelector('small').textContent = v.sub || '';
    btn.classList.toggle('waiting', !!v.wait);
    btn.classList.toggle('hot', (v.heat || 0) > 0.6);
    btn.style.setProperty('--heat', String(clamp(v.heat || 0)));
    setText(c, v);
  },
};

// ------------------------------------------------------------------ a lever: the higher, the faster. It springs back.
// { watch: 0 her back is turned, 1 she is about to look, 2 she is looking }

const lever = {
  render(c, v) {
    c.main.innerHTML = frame(
      v,
      `<div class="lever">
        <div class="lever-slot"><i class="lever-fill"></i><span class="lever-end top">Full gas <small>högljutt</small></span><span class="lever-end mid">Smyg</span><span class="lever-end low">Stopp</span><div class="lever-grip"></div></div>
      </div>`,
      'lever-pad',
    );
    const slot = c.main.querySelector('.lever-slot');
    slot.style.setProperty('--c', mine(c));
    const send = stream((x) => c.send({ t: 'lever', v: x }), 45);
    let id = null;
    let tick = 0;
    const put = (x, now) => {
      slot.style.setProperty('--v', x.toFixed(3));
      const step = Math.round(x * 5);
      if (step !== tick) vibrate(6);
      tick = step;
      const val = Math.round(x * 100) / 100;
      if (now) send.flush(val);
      else send(val);
    };
    const at = (e) => {
      const r = slot.getBoundingClientRect();
      const m = Math.min(44, r.height * 0.16); // half a grip at both ends
      return clamp(1 - (e.clientY - r.top - m) / (r.height - m * 2));
    };
    slot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id != null) return;
      id = e.pointerId;
      capture(slot, id);
      slot.classList.add('held');
      put(at(e));
    });
    slot.addEventListener('pointermove', (e) => e.pointerId === id && put(at(e)));
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      slot.classList.remove('held');
      put(0, true);
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) slot.addEventListener(t, end);
    lever.update(c, v);
  },
  update(c, v) {
    const root = c.main.querySelector('.lever-pad');
    if (!root) return;
    root.classList.toggle('looking', v.watch === 2);
    root.classList.toggle('uneasy', v.watch === 1);
    setText(c, v);
  },
};

// ------------------------------------------------------------------ a rubber band: pull the car back, aim, let go
// { phase: 'aim' | 'watch', k: the round, secs: time to aim }

const PULL_ANGLE = 0.42; // as far as it can be aimed to the side
const sling = {
  render(c, v) {
    c.main.innerHTML = frame(
      v,
      `<div class="sling-wrap"><canvas class="sling-canvas"></canvas><b class="sling-power"></b></div>${v.secs ? `<div class="timer pad-timer"><i style="animation-duration:${v.secs}s"></i></div>` : ''}`,
      'sling-pad',
    );
    const wrap = c.main.querySelector('.sling-wrap');
    const cv = c.main.querySelector('.sling-canvas');
    const power = c.main.querySelector('.sling-power');
    const st = (c.pad = { kind: 'sling', k: v.k, p: 0, a: 0, locked: false });
    const col = mine(c);
    const send = stream(() => c.send({ t: 'aim', p: +st.p.toFixed(3), a: +st.a.toFixed(3), lock: st.locked }), 60);
    const reach = () => pad.size.h * 0.6;
    const pad = sharpCanvas(wrap, cv, (g, w, h) => {
      const R = h * 0.6;
      const [cx, cy] = [w / 2, h * 0.27];
      const x = cx - Math.sin(st.a) * st.p * R;
      const y = cy + Math.cos(st.a) * st.p * R;
      // the plank
      g.fillStyle = '#c79a63';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(110,70,35,0.22)';
      g.lineWidth = 1.5;
      for (let i = 1; i < 9; i++) {
        g.beginPath();
        g.moveTo((w * i) / 9 + Math.sin(i * 5) * 6, 0);
        g.bezierCurveTo((w * i) / 9 + Math.sin(i * 3) * 14, h * 0.3, (w * i) / 9 - Math.sin(i * 7) * 14, h * 0.7, (w * i) / 9 + Math.sin(i) * 8, h);
        g.stroke();
      }
      // rings for how far it is pulled
      for (const k of [0.25, 0.5, 0.75, 1]) {
        g.strokeStyle = `rgba(255,250,240,${k === 1 ? 0.55 : 0.3})`;
        g.lineWidth = k === 1 ? 3 : 1.5;
        g.setLineDash([6, 8]);
        g.beginPath();
        g.arc(cx, cy, R * k, Math.PI / 2 - PULL_ANGLE, Math.PI / 2 + PULL_ANGLE);
        g.stroke();
      }
      g.setLineDash([]);
      // where it will go
      if (st.p > 0.05) {
        const L = h * 0.24 * (0.35 + st.p * 0.65);
        const [ax, ay] = [cx + Math.sin(st.a) * L, cy - Math.cos(st.a) * L];
        g.strokeStyle = g.fillStyle = 'rgba(70,35,20,0.75)';
        g.lineWidth = 5;
        g.setLineDash([3, 10]);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(ax, ay);
        g.stroke();
        g.setLineDash([]);
        g.save();
        g.translate(ax, ay);
        g.rotate(st.a);
        g.beginPath();
        g.moveTo(0, -13);
        g.lineTo(10, 5);
        g.lineTo(-10, 5);
        g.fill();
        g.restore();
      }
      // the band, two brass nails and the car
      const half = Math.min(56, w * 0.17);
      const nails = [[cx - half, cy - 6], [cx + half, cy - 6]];
      const u = Math.min(1.25, h / 330);
      g.strokeStyle = '#a4553d';
      g.lineWidth = Math.max(3, 8 - st.p * 4.5);
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(...nails[0]);
      g.lineTo(x - 13 * u, y + 24 * u);
      g.lineTo(x + 13 * u, y + 24 * u);
      g.lineTo(...nails[1]);
      g.stroke();
      for (const [nx, ny] of nails) {
        g.fillStyle = '#7d5a20';
        g.beginPath();
        g.arc(nx, ny + 2, 9, 0, 7);
        g.fill();
        g.fillStyle = '#e8c06a';
        g.beginPath();
        g.arc(nx, ny, 8, 0, 7);
        g.fill();
      }
      g.save();
      g.translate(x, y);
      g.rotate(st.a);
      g.scale(u, u);
      const box = (bx, by, bw, bh, r, fill) => {
        g.fillStyle = fill;
        g.beginPath();
        g.roundRect(bx, by, bw, bh, r);
        g.fill();
      };
      for (const wx of [-19, 13]) for (const wy of [-19, 10]) box(wx, wy, 6, 13, 2, '#2b2426');
      box(-15, -26, 30, 52, 9, col);
      box(-11, -9, 22, 11, 4, 'rgba(255,255,255,0.75)');
      box(-10, 12, 20, 6, 3, 'rgba(0,0,0,0.28)');
      g.restore();
      if (!st.p) {
        g.fillStyle = 'rgba(70,35,20,0.8)';
        g.font = '800 17px Saira, sans-serif';
        g.textAlign = 'center';
        g.fillText('DRA BAKÅT', cx, cy + h * 0.33);
        g.font = '800 26px Saira, sans-serif';
        g.fillText('↓', cx, cy + h * 0.33 + 28);
      }
    });
    const show = () => {
      power.textContent = st.p ? `${Math.round(st.p * 100)} %` : '';
      wrap.classList.toggle('locked', st.locked);
      pad.paint();
    };
    let grab = null;
    const live = () => c.view?.phase === 'aim';
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (grab || !live()) return;
      capture(cv, e.pointerId);
      // carry on from where the car is, so a shot can be nudged
      grab = { id: e.pointerId, x: e.clientX + Math.sin(st.a) * st.p * reach(), y: e.clientY - Math.cos(st.a) * st.p * reach() };
      st.locked = false;
      vibrate(12);
      show();
    });
    cv.addEventListener('pointermove', (e) => {
      if (grab?.id !== e.pointerId || !live()) return;
      const dx = e.clientX - grab.x;
      const dy = Math.max(0, e.clientY - grab.y);
      const before = Math.round(st.p * 10);
      st.p = clamp(Math.hypot(dx, dy) / reach());
      if (st.p > 0.02) st.a = clamp(Math.atan2(-dx, dy), -PULL_ANGLE, PULL_ANGLE);
      if (Math.round(st.p * 10) !== before) vibrate(5);
      send();
      show();
    });
    const drop = (e) => {
      if (grab?.id !== e.pointerId) return;
      grab = null;
      if (!live()) return;
      if (st.p < 0.05) st.p = st.a = 0;
      st.locked = st.p > 0;
      send.flush();
      if (st.locked) vibrate([20, 30, 20]);
      show();
    };
    for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, drop);
    st.reset = () => {
      Object.assign(st, { p: 0, a: 0, locked: false });
      grab = null;
      show();
    };
    st.show = show;
    show();
    sling.update(c, v);
  },
  update(c, v) {
    const root = c.main.querySelector('.sling-pad');
    if (!root || c.pad?.kind !== 'sling' || c.pad.k !== v.k) return sling.render(c, v);
    if (v.phase !== root.dataset.phase) {
      if (v.phase !== 'aim' && root.dataset.phase) c.pad.reset(); // twang!
      root.dataset.phase = v.phase;
      root.querySelector('.pad-timer')?.classList.toggle('done', v.phase !== 'aim');
    }
    setText(c, v);
  },
};

// ------------------------------------------------------------------ a sketch pad: draw the word, then guess the others'
// { phase: 'draw' | 'guess' | 'wait', word, not: [look-alikes], options, k, picked, secs }

const sketch = {
  render(c, v) {
    if (v.phase === 'draw') return sketchDraw(c, v);
    const bar = v.secs ? `<div class="timer pad-timer"><i style="animation-duration:${v.secs}s"></i></div>` : '';
    if (v.phase === 'guess') {
      c.main.innerHTML = frame(v, `<div class="guess-grid n${v.options.length}">${v.options.map((o, i) => `<button class="guess-btn" data-i="${i}">${esc(o)}</button>`).join('')}</div>${bar}`, 'sketch-pad');
      let sent = false;
      c.main.querySelectorAll('.guess-btn').forEach((b) =>
        press(b, () => {
          if (sent) return;
          sent = true;
          b.classList.add('picked');
          c.main.querySelector('.guess-grid').classList.add('sent');
          vibrate(20);
          c.send({ t: 'guess', k: v.k, i: Number(b.dataset.i) });
        }),
      );
    } else c.main.innerHTML = frame(v, `<div class="sketch-wait">${v.word ? `<small>Din skylt</small><b>${esc(v.word)}</b>` : ''}</div>`, 'sketch-pad');
    sketch.update(c, v);
  },
  update(c, v) {
    const grid = c.main.querySelector('.guess-grid');
    if (grid && v.answer != null)
      grid.querySelectorAll('.guess-btn').forEach((b, i) => {
        b.classList.toggle('right', i === v.answer);
        b.classList.toggle('wrong', i !== v.answer);
      });
    setText(c, v);
  },
};

function sketchDraw(c, v) {
  c.main.innerHTML = frame(
    v,
    `<div class="sk-word"><small>Rita</small><b>${esc(v.word)}</b>${v.not?.length ? `<span>inte ${v.not.map(esc).join(', ')}</span>` : ''}</div>
     <div class="sk-row"><div class="sk-wrap"><canvas class="sk-canvas"></canvas></div>
     <div class="sk-tools">${INKS.map((k, i) => `<button class="sk-ink ${i ? '' : 'on'} ${k === PAPER ? 'rub' : ''}" data-i="${i}" style="--k:${k}" aria-label="Färg ${i + 1}"></button>`).join('')}
       <button class="sk-tool sk-fat" aria-label="Tjock pensel"><i></i></button><button class="sk-tool sk-undo" aria-label="Ångra">↶</button></div></div>
     <div class="sk-foot"><div class="timer pad-timer"><i style="animation-duration:${v.secs || 25}s"></i></div><button class="btn gold sk-done">Klar</button></div>`,
    'sketch-pad drawing',
  );
  const st = (c.pad = { kind: 'sketch', strokes: [], ink: 0, fat: 0, done: false });
  const cv = c.main.querySelector('.sk-canvas');
  const pad = sharpCanvas(
    c.main.querySelector('.sk-wrap'),
    cv,
    (g, w) => {
      g.fillStyle = PAPER;
      g.fillRect(0, 0, w, w);
      for (const s of st.strokes) paintStroke(g, s, 0, 0, w);
      if (now) paintStroke(g, now, 0, 0, w);
      if (!st.strokes.length && !now) {
        g.fillStyle = 'rgba(43,38,40,0.28)';
        g.font = `italic 800 ${Math.round(w * 0.06)}px Saira, sans-serif`;
        g.textAlign = 'center';
        g.fillText('rita här', w / 2, w / 2);
      }
    },
    { square: true },
  );
  let now = null;
  let id = null;
  const at = (e) => {
    const r = cv.getBoundingClientRect();
    return [Math.round(clamp((e.clientX - r.left) / r.width) * 1000), Math.round(clamp((e.clientY - r.top) / r.height) * 1000)];
  };
  const add = ([x, y]) => {
    const p = now.p;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 9) return;
    if (p.length >= 318) {
      // a very long line carries on as a new one
      finish();
      now = { c: st.ink, w: st.fat, p: p.slice(-2) };
    }
    now.p.push(x, y);
  };
  const finish = () => {
    if (!now) return;
    st.strokes.push(now);
    c.send({ t: 'stroke', c: now.c, w: now.w, p: now.p });
    now = null;
  };
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (id != null || st.done || c.view?.phase !== 'draw' || st.strokes.length >= 70) return;
    id = e.pointerId;
    capture(cv, id);
    now = { c: st.ink, w: st.fat, p: at(e) };
    pad.paint();
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id || !now) return;
    const all = e.getCoalescedEvents?.(); // (the points in between; some browsers know none)
    for (const q of all?.length ? all : [e]) add(at(q));
    pad.paint();
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    finish();
    pad.paint();
  };
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, end);
  const inks = c.main.querySelectorAll('.sk-ink');
  inks.forEach((b) =>
    press(b, () => {
      st.ink = Number(b.dataset.i);
      inks.forEach((x) => x.classList.toggle('on', x === b));
      vibrate(8);
    }),
  );
  const fat = c.main.querySelector('.sk-fat');
  press(fat, () => {
    st.fat = st.fat ? 0 : 1;
    fat.classList.toggle('on', !!st.fat);
    vibrate(8);
  });
  press(c.main.querySelector('.sk-undo'), () => {
    if (!st.strokes.length || st.done) return;
    st.strokes.pop();
    c.send({ t: 'undo' });
    vibrate(8);
    pad.paint();
  });
  const done = c.main.querySelector('.sk-done');
  press(done, () => {
    if (st.done || !st.strokes.length) return;
    st.done = true;
    done.disabled = true;
    done.textContent = 'Torkar…';
    vibrate(20);
    c.send({ t: 'done' });
  });
  setText(c, v);
}

export const toyPads = { trigger, lever, sling, sketch };
