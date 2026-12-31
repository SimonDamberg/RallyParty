// The phone's side of Pack the Boot: an open car boot, a driveway full of luggage, and a lid.
// Drag a thing into the boot and it falls into place; whatever it lands on hops out again. When
// everything is in, a swipe down (or a tap) slams the lid.
//
// View: { k: which boot (its rev), w, h, items: [ids], put: [[id, x, y]…], hint: [id, x, y], shut, jolt }
// Sends { t: 'pack', k, put } whenever something was moved, and { t: 'shut', k } for the lid.
import { LUGGAGE, paintPiece, piecePath, squares } from '../shared/luggage.js';
import { capture, frame, setText, sharpCanvas, vibrate } from './padKit.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const LINE = '#33241f';
const OPEN = 0.36; // how far over the top the open lid stands (radians)

/** A colour, lighter (k > 0) or darker. */
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const to = k > 0 ? 255 : 0;
  return `rgb(${[16, 8, 0].map((s) => Math.round(mix((n >> s) & 255, to, Math.abs(k)))).join(',')})`;
}

class Packer {
  constructor(c, v, wrap, cv) {
    this.c = c;
    this.k = v.k;
    this.cols = v.w;
    this.rows = v.h;
    this.cv = cv;
    cv.packer = this; // (for the tests)
    this.color = /^#[0-9a-f]{6}$/i.test(c.me?.color) ? c.me.color : '#c93a54';
    this.items = [];
    this.put = new Map(); // id → [x, y], in squares
    this.now = new Map(); // id → { x, y, s }: where it is drawn, s = 1 in the boot
    this.wait = new Map(); // id → seconds until it comes falling down
    this.slots = new Map();
    this.pics = new Map();
    this.drag = null;
    this.pull = null; // a finger on the lid
    this.lid = v.shut ? 1 : 0;
    this.lidTo = this.lid;
    this.lidV = 0;
    this.jolt = 0;
    this.come = 1; // the car rolls into the picture
    this.time = 0;
    this.W = this.H = 0;
    for (const [id, x, y] of v.put || []) this.put.set(id, [x, y]);
    this.pad = sharpCanvas(wrap, cv, (g, w, h) => this.draw(g, w, h));
    cv.addEventListener('pointerdown', (e) => this.down(e));
    cv.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, (e) => this.up(e, t));
  }

  // ------------------------------------------------------------------ where everything goes

  layout(W, H) {
    const { cols, rows } = this;
    Object.assign(this, { W, H });
    const wide = W > H * 1.02; // the driveway beside the car, not in front of it
    const low = H < 330; // no room for all of the car: the boot is what matters
    const [cw, ch] = wide ? [W * (W < 420 ? 0.6 : 0.52), H] : [W, H * 0.6];
    const [top, under] = low ? [15, 28] : [38, 48];
    const fit = (side) => Math.min((cw - side * 2 - 14) / cols, (ch - top - under) / rows, 104);
    const side = Math.max(12, Math.min(24, fit(14) * 0.5)); // of the car, beside the boot
    const S = Math.max(14, Math.floor(fit(side)));
    const [bw, bh] = [cols * S, rows * S];
    const x = Math.round((cw - bw) / 2);
    const y = Math.round(wide ? Math.max(top, (H - bh - under) / 2) : top);
    Object.assign(this, { S, side });
    this.box = { x, y, w: bw, h: bh, foot: y + bh + 46 };
    this.yard = wide ? { x: cw + 4, y: 8, w: W - cw - 12, h: H - 16 } : { x: 10, y: this.box.foot + 12, w: W - 20, h: H - this.box.foot - 18 };
    this.pics.clear();
    this.sort();
    for (const id of this.items) if (!this.wait.get(id)) this.now.set(id, this.home(id));
  }
  /** Every thing gets a place of its own on the driveway, as large as they all fit. */
  sort() {
    const { yard, S } = this;
    const list = [...this.items].sort((a, b) => LUGGAGE[b].h - LUGGAGE[a].h || LUGGAGE[b].w - LUGGAGE[a].w);
    const rowsAt = (s) => {
      const rows = [];
      const gap = Math.max(7, s * 0.24);
      for (const id of list) {
        const w = LUGGAGE[id].w * s;
        let row = rows.at(-1);
        if (!row || row.w + gap + w > yard.w) rows.push((row = { ids: [], w: -gap, h: 0 }));
        row.ids.push(id);
        row.w += gap + w;
        row.h = Math.max(row.h, LUGGAGE[id].h * s);
      }
      return { rows, gap, h: rows.reduce((q, r) => q + r.h + gap, -gap), w: Math.max(0, ...rows.map((r) => r.w)) };
    };
    let s = S * 0.86;
    let set = rowsAt(s);
    while ((set.h > yard.h || set.w > yard.w) && s > 9) set = rowsAt((s *= 0.96));
    this.small = s / S;
    this.slots.clear();
    const air = Math.min(16, (yard.h - set.h) / (set.rows.length + 1));
    let y = yard.y + Math.max(0, (yard.h - set.h - air * (set.rows.length - 1)) / 2);
    for (const row of set.rows) {
      const more = Math.min(18, (yard.w - row.w) / (row.ids.length + 1));
      let x = yard.x + (yard.w - row.w - more * (row.ids.length - 1)) / 2;
      for (const id of row.ids) {
        this.slots.set(id, [x, y + (row.h - LUGGAGE[id].h * s) / 2]);
        x += LUGGAGE[id].w * s + set.gap + more;
      }
      y += row.h + set.gap + air;
    }
  }
  /** Where a thing lies when nobody is holding it. */
  home(id) {
    const at = this.put.get(id);
    if (at) return { x: this.box.x + at[0] * this.S, y: this.box.y + at[1] * this.S, s: 1 };
    const [x, y] = this.slots.get(id) || [0, 0];
    return { x, y, s: this.small };
  }
  get ready() {
    return this.items.length > 0 && this.items.every((id) => this.put.has(id)) && !this.c.view?.shut && !this.drag && !this.over;
  }

  // ------------------------------------------------------------------ what the big screen says

  set(v) {
    const fresh = (v.items || []).filter((id) => !this.items.includes(id));
    if (fresh.length) {
      const first = !this.items.length;
      this.items = [...v.items];
      if (this.W) this.sort();
      fresh.forEach((id, i) => {
        if (this.put.has(id)) return; // (a phone that was away: it is in the boot already)
        this.wait.set(id, 0.02 + i * (first ? 0.07 : 0.2));
        this.now.set(id, { x: this.slots.get(id)?.[0] ?? 0, y: -160, s: this.small || 0.6 });
      });
      for (const id of this.items) if (!this.now.has(id) && this.W) this.now.set(id, this.home(id));
      if (!first) vibrate([25, 40, 25]);
    }
    if (v.jolt !== this.seenJolt) {
      if (this.seenJolt != null) {
        this.jolt = 1;
        vibrate(18);
      }
      this.seenJolt = v.jolt;
    }
    // the lid: down when it is shut, and up again if something was still missing
    if (v.shut) this.lidTo = 1;
    else if (fresh.length || !this.slammed) {
      this.lidTo = 0;
      this.slammed = false;
    }
    this.hint = v.over ? null : v.hint || null;
    if (v.over && !this.over) {
      // the others have left, and the lid gives up
      this.over = true;
      this.drag = this.pull = null;
      this.put.clear();
      this.lidTo = 0;
      this.lidV = -9;
      this.jolt = 1;
      vibrate([90, 40, 60]);
    }
    this.wake();
  }

  // ------------------------------------------------------------------ fingers

  at(e) {
    const r = this.cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  /** The thing under a finger: in the boot, or on the driveway (near enough will do). */
  pick(x, y) {
    const { box, S } = this;
    const [cx, cy] = [Math.floor((x - box.x) / S), Math.floor((y - box.y) / S)];
    for (const [id, at] of this.put) if (squares(id, ...at).some(([a, b]) => a === cx && b === cy)) return id;
    let best = [18, null];
    for (const id of this.items) {
      if (this.put.has(id) || this.wait.get(id)) continue;
      const q = this.now.get(id);
      const s = S * q.s;
      for (const [a, b] of LUGGAGE[id].cells) {
        const d = Math.hypot(Math.max(0, q.x + a * s - x, x - q.x - (a + 1) * s), Math.max(0, q.y + b * s - y, y - q.y - (b + 1) * s));
        if (d < best[0]) best = [d, id];
      }
    }
    return best[1];
  }
  down(e) {
    e.preventDefault();
    if (this.drag || this.pull || this.c.view?.shut || this.slammed || this.over || !this.items.length) return;
    const [x, y] = this.at(e);
    if (this.ready) {
      capture(this.cv, e.pointerId);
      this.pull = { id: e.pointerId, y, by: 0 };
      vibrate(8);
      return this.wake();
    }
    const id = this.pick(x, y);
    if (!id) return;
    capture(this.cv, e.pointerId);
    const q = this.now.get(id);
    const s = this.S * q.s;
    // held where it was taken hold of, and (under a finger) a little higher, so that it can be seen
    this.drag = { id, pointer: e.pointerId, gx: (x - q.x) / s, gy: (y - q.y) / s, x, y, x0: x, y0: y, up: 0, high: e.pointerType === 'mouse' ? 0 : this.S * 0.95 + 8, from: this.put.get(id) || null, moved: false };
    vibrate(10);
    this.wake();
  }
  move(e) {
    const [x, y] = this.at(e);
    if (this.pull?.id === e.pointerId) {
      this.pull.by = Math.max(0, y - this.pull.y);
      return this.wake();
    }
    const d = this.drag;
    if (d?.pointer !== e.pointerId) return;
    d.x = x;
    d.y = y;
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) > 7) {
      d.moved = true;
      this.put.delete(d.id); // out of the boot, for now
    }
    this.wake();
  }
  up(e, type) {
    if (this.pull?.id === e.pointerId) {
      const { by } = this.pull;
      this.pull = null;
      if (type === 'pointerup' && (by < 10 || by > this.box.h * 0.16)) this.slam();
      return this.wake();
    }
    const d = this.drag;
    if (d?.pointer !== e.pointerId) return;
    const to = d.moved && type === 'pointerup' ? this.spot() : null;
    this.drag = null;
    if (to) {
      for (const id of to.out) this.put.delete(id);
      this.put.set(d.id, [to.x, to.y]);
      vibrate(22);
    } else if (d.from) {
      // a tap takes it out; so does dropping it beside the car
      this.put.delete(d.id);
      if (type !== 'pointerup') this.put.set(d.id, d.from);
      vibrate(10);
    } else return this.wake();
    this.send();
    this.wake();
  }
  slam() {
    this.slammed = true;
    this.lidTo = 1;
    this.lidV = 9;
    vibrate([60, 30, 25]);
    this.c.send({ t: 'shut', k: this.k });
    // no answer (a bad line, or it did not count): open it, and say again what is in there
    setTimeout(() => {
      if (!this.slammed || this.c.view?.shut || !document.body.contains(this.cv)) return;
      this.slammed = false;
      this.lidTo = 0;
      this.send();
      this.wake();
    }, 1600);
  }
  send() {
    this.c.send({ t: 'pack', k: this.k, put: [...this.put].map(([id, at]) => [id, ...at]) });
  }

  /** The squares the thing in your hand would land on: the nearest ones, rather free ones than taken ones. */
  spot() {
    const { box, S, cols, rows, drag: d } = this;
    const q = this.held();
    const o = LUGGAGE[d.id];
    const [fx, fy] = [(q.x - box.x) / S, (q.y - box.y) / S];
    if (fx < -1 || fy < -1.1 || fx + o.w > cols + 1 || fy + o.h > rows + 1.1) return null;
    let best = null;
    for (let y = Math.max(0, Math.floor(fy) - 1); y <= Math.min(rows - o.h, Math.ceil(fy) + 1); y++)
      for (let x = Math.max(0, Math.floor(fx) - 1); x <= Math.min(cols - o.w, Math.ceil(fx) + 1); x++) {
        const mine = squares(d.id, x, y);
        const out = [...this.put].filter(([id, at]) => squares(id, ...at).some(([a, b]) => mine.some(([p, r]) => p === a && r === b))).map(([id]) => id);
        const far = Math.hypot(x - fx, y - fy) + (out.length ? 0.55 : 0);
        if (!best || far < best.far) best = { x, y, out, far };
      }
    return best && best.far < 1.6 ? best : null;
  }
  held() {
    const d = this.drag;
    const s = this.now.get(d.id).s;
    return { x: d.x - d.gx * this.S * s, y: d.y - d.gy * this.S * s - d.up, s };
  }

  // ------------------------------------------------------------------ moving pictures, only while something moves

  wake() {
    if (this.raf) return;
    this.last = performance.now();
    const go = () => {
      this.raf = null;
      if (!document.body.contains(this.cv)) return;
      const t = performance.now();
      const busy = this.step(Math.min(0.05, (t - this.last) / 1000));
      this.last = t;
      this.pad.paint();
      if (busy) this.raf = requestAnimationFrame(go);
    };
    this.raf = requestAnimationFrame(go);
  }
  step(dt) {
    this.time += dt;
    let busy = this.ready || !!this.hint;
    const ease = 1 - Math.exp(-dt * 20);
    for (const id of this.items) {
      const w = this.wait.get(id);
      if (w) {
        busy = true;
        if (w > dt) {
          this.wait.set(id, w - dt);
          continue;
        }
        this.wait.delete(id);
      }
      const q = this.now.get(id);
      if (!q) continue;
      if (this.drag?.id === id) {
        q.s += (1 - q.s) * ease;
        this.drag.up += (this.drag.high * (this.drag.moved ? 1 : 0.4) - this.drag.up) * ease;
        Object.assign(q, this.held());
        busy = true;
        continue;
      }
      const to = this.home(id);
      for (const k of ['x', 'y', 's']) q[k] += (to[k] - q[k]) * ease;
      if (Math.abs(to.x - q.x) + Math.abs(to.y - q.y) > 0.4 || Math.abs(to.s - q.s) > 0.004) busy = true;
      else Object.assign(q, to);
    }
    // the lid falls like a lid and flies open like one
    const to = this.pull ? clamp((this.pull.by / this.box.h) * 0.92, 0, 0.8) : this.ready && !this.lidTo ? 0.07 + 0.05 * Math.sin(this.time * 6) : this.lidTo;
    if (this.pull) this.lid += (to - this.lid) * Math.min(1, dt * 40);
    else {
      this.lidV += ((to - this.lid) * 420 - this.lidV * 17) * dt;
      this.lid += this.lidV * dt;
      if (this.lid > 1) {
        this.lid = 1;
        this.lidV *= -0.2;
      }
    }
    if (Math.abs(to - this.lid) > 0.002 || Math.abs(this.lidV) > 0.02) busy = true;
    const c = this.candidate();
    if (c !== this.lastSpot) {
      if (c && this.lastSpot) vibrate(5);
      this.lastSpot = c;
    }
    this.come = Math.max(0, this.come - dt * 3.4);
    this.jolt = Math.max(0, this.jolt - dt * 3.2);
    return busy || this.come > 0 || this.jolt > 0;
  }
  candidate() {
    this.goal = this.drag?.moved ? this.spot() : null;
    return this.goal && `${this.goal.x},${this.goal.y}`;
  }

  // ------------------------------------------------------------------ the picture

  pic(id) {
    let p = this.pics.get(id);
    if (p) return p;
    const k = Math.min(3, window.devicePixelRatio || 1);
    const o = LUGGAGE[id];
    p = document.createElement('canvas');
    p.width = Math.ceil((o.w * this.S + 6) * k);
    p.height = Math.ceil((o.h * this.S + 6) * k);
    const g = p.getContext('2d');
    g.scale(k, k);
    g.translate(3, 3);
    paintPiece(g, id, this.S);
    this.pics.set(id, p);
    return p;
  }
  thing(g, id, { lift = 0, alpha = 1 } = {}) {
    const q = this.now.get(id);
    if (!q || this.wait.get(id)) return;
    const o = LUGGAGE[id];
    const { S } = this;
    g.save();
    g.translate(q.x, q.y);
    g.scale(q.s, q.s);
    g.save();
    g.translate(0, 3 + lift * 9);
    g.scale(S, S);
    piecePath(g, id);
    g.fillStyle = `rgba(40,20,10,${lift ? 0.26 : 0.3})`;
    g.fill();
    g.restore();
    g.globalAlpha = alpha;
    g.drawImage(this.pic(id), -3, -3, o.w * S + 6, o.h * S + 6);
    g.restore();
  }
  outline(g, id, x, y, fill, stroke, dash) {
    g.save();
    g.translate(this.box.x + x * this.S, this.box.y + y * this.S);
    g.scale(this.S, this.S);
    piecePath(g, id);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    g.lineWidth = 0.07;
    g.strokeStyle = stroke;
    if (dash) g.setLineDash([0.16, 0.12]);
    g.stroke();
    g.restore();
  }

  draw(g, W, H) {
    if (W !== this.W || H !== this.H) this.layout(W, H);
    const { box, S, cols, rows, color, yard } = this;
    const shake = this.jolt * Math.sin(this.jolt * 34) * 5;
    // the driveway: paving stones
    g.fillStyle = '#b9ac9b';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(70,50,35,.17)';
    g.lineWidth = 2;
    const stone = 46;
    g.beginPath();
    for (let j = 0; j * stone * 0.62 < H; j++) {
      const y = j * stone * 0.62 + 6;
      g.moveTo(0, y);
      g.lineTo(W, y);
      for (let x = (j % 2) * stone * 0.5 - 8; x < W; x += stone) {
        g.moveTo(x, y);
        g.lineTo(x, y + stone * 0.62);
      }
    }
    g.stroke();

    g.save();
    g.translate(this.come ** 2 * W * 0.9, shake);
    const round = (x, y, w, h, r, fill) => {
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    };
    // the car, from behind
    const { side } = this;
    const [x0, x1] = [box.x - side, box.x + box.w + side];
    round(x0 + 4, box.foot - 6, x1 - x0 - 8, 16, 8, 'rgba(40,20,10,.35)');
    for (const x of [x0 + 10, x1 - 44]) round(x, box.foot - 22, 34, 30, 7, '#2b2426');
    round(x0, box.y - 18, x1 - x0, box.h + 54, [26, 26, 14, 14], shade(color, -0.22));
    round(x0, box.y - 18, x1 - x0, box.h + 50, [26, 26, 14, 14], color);
    round(x0 + 6, box.y - 14, x1 - x0 - 12, 5, 3, shade(color, 0.35));
    const lw = side * 0.5;
    for (const x of [x0 + side * 0.21, x1 - side * 0.71]) {
      round(x, box.y + box.h * 0.46, lw, box.h * 0.4, lw * 0.42, '#7e1418');
      round(x + 1.5, box.y + box.h * 0.46 + 1.5, lw - 3, box.h * 0.26, lw * 0.33, '#e23b32');
      round(x + 1.5, box.y + box.h * 0.75, lw - 3, box.h * 0.1 - 1, lw * 0.25, '#f0a23a');
    }
    round(x0 - 4, box.foot - 22, x1 - x0 + 8, 13, 6, '#efe6d6');
    round(x0 - 4, box.foot - 14, x1 - x0 + 8, 5, [0, 0, 5, 5], '#c9bda8');
    const name = (this.c.me?.name || '').toUpperCase();
    const pw = Math.min(box.w * 0.86, 40 + name.length * 9.5);
    round(box.x + box.w / 2 - pw / 2, box.y + box.h + 6, pw, 19, 4, LINE);
    round(box.x + box.w / 2 - pw / 2 + 1.5, box.y + box.h + 7.5, pw - 3, 16, 3, '#fbf6ea');
    g.fillStyle = LINE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '800 13px Saira, system-ui, sans-serif';
    g.fillText(name, box.x + box.w / 2, box.y + box.h + 16.5, pw - 10);
    // the boot: carpet, one square of it for every square of luggage
    round(box.x - 6, box.y - 6, box.w + 12, box.h + 12, 9, '#2a2224');
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) round(box.x + x * S + 1.5, box.y + y * S + 1.5, S - 3, S - 3, S * 0.13, (x + y) % 2 ? '#574d50' : '#61565a');

    const going = this.goal?.out || [];
    for (const [id] of this.put) if (id !== this.drag?.id && this.now.get(id)?.s > 0.97) this.thing(g, id, { alpha: going.includes(id) ? 0.45 : 1 });
    if (this.hint && !this.ready) {
      const [id, x, y] = this.hint;
      const k = 0.5 + 0.5 * Math.sin(this.time * 5);
      this.outline(g, id, x, y, `rgba(255,214,110,${0.12 + 0.2 * k})`, `rgba(255,224,140,${0.65 + 0.35 * k})`, true);
    }
    if (this.goal) this.outline(g, this.drag.id, this.goal.x, this.goal.y, 'rgba(255,250,235,.42)', going.length ? '#ffb27a' : '#fffaf0', false);
    this.drawLid(g, x0, x1);
    g.restore();

    // on the driveway, on the way there or back, and in your hand
    for (const id of this.items) if (id !== this.drag?.id && !(this.put.has(id) && this.now.get(id)?.s > 0.97)) this.thing(g, id);
    if (this.hint && !this.ready && !this.put.has(this.hint[0]) && this.hint[0] !== this.drag?.id) {
      const q = this.now.get(this.hint[0]);
      if (q) {
        g.save();
        g.translate(q.x, q.y);
        g.scale(q.s * S, q.s * S);
        piecePath(g, this.hint[0]);
        g.lineWidth = 0.11;
        g.strokeStyle = `rgba(255,224,140,${0.6 + 0.4 * Math.sin(this.time * 5)})`;
        g.stroke();
        g.restore();
      }
    }
    if (this.drag) this.thing(g, this.drag.id, { lift: 1 });
    if (this.ready && !this.slammed) {
      // everything is in: the whole pad is the lid now
      const [cx, cy] = [yard.x + yard.w / 2, yard.y + yard.h / 2];
      const bob = (this.time * 1.7) % 1;
      const fs = Math.min(40, yard.w / 7.5);
      round(cx - fs * 3.5, cy - fs * 1.25, fs * 7, fs * 1.7, fs * 0.4, 'rgba(43,28,24,.9)');
      g.fillStyle = '#ffe9b8';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `italic 800 ${fs}px Saira, system-ui, sans-serif`;
      g.fillText('SMÄLL IGEN!', cx, cy - fs * 0.38, fs * 6.4);
      g.strokeStyle = '#4a2c20';
      g.lineWidth = fs * 0.17;
      g.lineCap = g.lineJoin = 'round';
      for (const n of [0, 1]) {
        const y = cy + fs * (0.85 + n * 0.5 + bob * 0.4);
        g.globalAlpha = clamp(1 - Math.abs(bob - 0.35 - n * 0.2) * 1.5, 0.15, 1);
        g.beginPath();
        g.moveTo(cx - fs * 0.62, y);
        g.lineTo(cx, y + fs * 0.42);
        g.lineTo(cx + fs * 0.62, y);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  /** The lid, on its hinge over the boot: from below while it is open, from outside as it comes down. */
  drawLid(g, x0, x1) {
    const { box, color } = this;
    const a = mix(OPEN, -Math.PI / 2, this.lid);
    const hinge = box.y - 8;
    const full = box.h + 13;
    const h = Math.sin(a) * full; // up (> 0) or down
    const w = x1 - x0 - 16;
    const x = x0 + 8;
    const flare = Math.cos(a) * 9; // nearer to us, so larger
    const face = (y0, y1, grow0, grow1, fill, inset = 0) => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(x - grow0 + inset, y0);
      g.lineTo(x + w + grow0 - inset, y0);
      g.lineTo(x + w + grow1 - inset, y1);
      g.lineTo(x - grow1 + inset, y1);
      g.closePath();
      g.fill();
    };
    const at = (v) => [hinge - h * v, flare * v];
    const strip = (v0, v1, fill, inset) => {
      const [[y0, g0], [y1, g1]] = [at(v0), at(v1)];
      face(y0, y1, g0, g1, fill, inset);
    };
    if (h > 0) {
      strip(0, 1, shade(color, -0.15));
      strip(0.05, 0.93, '#6b6064', 10);
      strip(0.12, 0.55, '#a9cfd6', 26);
      strip(0.93, 1.06, color);
      g.fillStyle = '#e8b83c';
      const [hy] = at(0.8);
      g.beginPath();
      g.roundRect(x + w / 2 - 18, hy - 3, 36, 6, 3);
      g.fill();
      return;
    }
    if (this.lid > 0.75) {
      g.fillStyle = 'rgba(30,15,10,.3)';
      g.fillRect(x - 2, hinge, w + 4, -h + 5);
    }
    strip(0, 1, color);
    strip(0, 0.05, shade(color, 0.3));
    strip(0.08, 0.52, LINE, 16);
    strip(0.1, 0.5, '#8fbccb', 19);
    strip(0.13, 0.22, '#c4e0e6', 24);
    strip(0.94, 1, shade(color, -0.25));
    // the wiper, a star and the handle
    const [wy0] = at(0.5);
    const [wy1] = at(0.24);
    g.strokeStyle = LINE;
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x + w / 2, wy0);
    g.lineTo(x + w * 0.24, wy1);
    g.stroke();
    const [hy] = at(0.72);
    g.fillStyle = '#efe6d6';
    g.beginPath();
    g.roundRect(x + w / 2 - 30, hy - 5, 60, 10 * clamp(-Math.sin(a), 0.3, 1), 5);
    g.fill();
    g.fillStyle = LINE;
    g.beginPath();
    g.roundRect(x + w / 2 - 22, hy, 44, 3, 1.5);
    g.fill();
  }
}

export const pack = {
  render(c, v) {
    c.main.innerHTML = frame(v, '<div class="pack-wrap"><canvas class="pack-canvas"></canvas></div>', 'pack-pad');
    const wrap = c.main.querySelector('.pack-wrap');
    c.pad = { kind: 'pack', packer: new Packer(c, v, wrap, wrap.firstElementChild) };
    pack.update(c, v);
  },
  update(c, v) {
    const p = c.pad?.kind === 'pack' && c.pad.packer;
    if (!p || p.k !== v.k || !c.main.querySelector('.pack-pad')) return pack.render(c, v);
    c.main.querySelector('.pack-pad').classList.toggle('over', !!v.over);
    p.set(v);
    setText(c, v);
  },
};
