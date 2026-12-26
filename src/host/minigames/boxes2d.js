// A small world of boxes and balls that fall, stack, slide and topple, in the flat (x, y). Every
// contact pushes just hard enough to stop two things from going through each other, and what it
// pushed last time is where it starts from this time: that is what keeps a tall stack standing.

const SLOP = 0.012; // how deep two things may sit in each other
const PUSH = 0.2;

const mix = (a, b) => Math.sqrt(a * b);

export class Boxes2D {
  constructor({ gravity = 14, rounds = 10, calm = 1.6 } = {}) {
    this.g = [0, -gravity];
    this.calm = calm; // how soon a wobble dies down
    this.rounds = rounds;
    this.bodies = [];
    this.pairs = new Map();
    this.id = 0;
  }
  /** { x, y, a, w, h } or { x, y, r }; heavy: mass for its size, 0 for something nothing can move. */
  add({ x = 0, y = 0, a = 0, w = 1, h = 1, r = 0, heavy = 1, friction = 0.6, vx = 0, vy = 0, va = 0 }) {
    const m = heavy * (r ? Math.PI * r * r : w * h);
    const i = r ? (m * r * r) / 2 : (m * (w * w + h * h)) / 12;
    const b = { id: ++this.id, x, y, a, w, h, r, m, im: m ? 1 / m : 0, ii: m ? 1 / i : 0, friction, vx, vy, va, c: Math.cos(a), s: Math.sin(a), reach: r || Math.hypot(w, h) / 2 };
    this.bodies.push(b);
    return b;
  }
  remove(b) {
    this.bodies = this.bodies.filter((x) => x !== b);
    for (const [k, p] of this.pairs) if (p.a === b || p.b === b) this.pairs.delete(k);
  }
  touching(b) {
    const out = [];
    for (const p of this.pairs.values()) if (p.a === b) out.push(p.b);
      else if (p.b === b) out.push(p.a);
    return out;
  }

  step(dt) {
    const { bodies, pairs } = this;
    for (const b of bodies) {
      b.c = Math.cos(b.a);
      b.s = Math.sin(b.a);
    }
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++) {
        const [a, b] = [bodies[i], bodies[j]];
        if (!a.im && !b.im) continue;
        const key = a.id * 4096 + b.id;
        const near = Math.hypot(a.x - b.x, a.y - b.y) < a.reach + b.reach;
        const hits = near ? touch(a, b) : null;
        if (!hits) {
          pairs.delete(key);
          continue;
        }
        const old = pairs.get(key);
        for (const c of hits) {
          const o = old?.hits.find((q) => q.f === c.f);
          c.pn = o ? o.pn : 0;
          c.pt = o ? o.pt : 0;
        }
        pairs.set(key, { a, b, hits, mu: mix(a.friction, b.friction) });
      }
    for (const b of bodies) {
      if (!b.im) continue;
      b.vx += this.g[0] * dt;
      b.vy += this.g[1] * dt;
      b.va *= 1 - this.calm * dt;
    }
    for (const { a, b, hits } of pairs.values())
      for (const c of hits) {
        const [ax, ay, bx, by] = [c.x - a.x, c.y - a.y, c.x - b.x, c.y - b.y];
        const an = ax * c.nx + ay * c.ny;
        const bn = bx * c.nx + by * c.ny;
        const at = ax * c.ny - ay * c.nx;
        const bt = bx * c.ny - by * c.nx;
        const a2 = ax * ax + ay * ay;
        const b2 = bx * bx + by * by;
        c.mn = 1 / (a.im + b.im + a.ii * (a2 - an * an) + b.ii * (b2 - bn * bn));
        c.mt = 1 / (a.im + b.im + a.ii * (a2 - at * at) + b.ii * (b2 - bt * bt));
        c.bias = (-PUSH / dt) * Math.min(0, c.gap + SLOP);
        Object.assign(c, { ax, ay, bx, by });
        shove(a, b, c, c.pn * c.nx + c.pt * c.ny, c.pn * c.ny - c.pt * c.nx);
      }
    for (let k = 0; k < this.rounds; k++)
      for (const { a, b, hits, mu } of pairs.values())
        for (const c of hits) {
          let dx = b.vx - b.va * c.by - a.vx + a.va * c.ay;
          let dy = b.vy + b.va * c.bx - a.vy - a.va * c.ax;
          let p = c.mn * (-(dx * c.nx + dy * c.ny) + c.bias);
          const n0 = c.pn;
          c.pn = Math.max(0, n0 + p);
          p = c.pn - n0;
          shove(a, b, c, p * c.nx, p * c.ny);
          dx = b.vx - b.va * c.by - a.vx + a.va * c.ay;
          dy = b.vy + b.va * c.bx - a.vy - a.va * c.ax;
          p = -c.mt * (dx * c.ny - dy * c.nx);
          const t0 = c.pt;
          c.pt = Math.max(-mu * c.pn, Math.min(mu * c.pn, t0 + p));
          p = c.pt - t0;
          shove(a, b, c, p * c.ny, -p * c.nx);
        }
    for (const b of bodies) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a += b.va * dt;
    }
  }
}

function shove(a, b, c, px, py) {
  a.vx -= a.im * px;
  a.vy -= a.im * py;
  a.va -= a.ii * (c.ax * py - c.ay * px);
  b.vx += b.im * px;
  b.vy += b.im * py;
  b.va += b.ii * (c.bx * py - c.by * px);
}

/** Where a and b touch: [{ x, y, nx, ny (from a to b), gap (below 0), f (which corner: to know it again) }]. */
function touch(a, b) {
  if (a.r && b.r) {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const d = Math.hypot(dx, dy) || 1e-6;
    const gap = d - a.r - b.r;
    return gap > 0 ? null : [{ x: a.x + (dx / d) * a.r, y: a.y + (dy / d) * a.r, nx: dx / d, ny: dy / d, gap, f: 0 }];
  }
  if (b.r) return ballOnBox(b, a, 1);
  if (a.r) return ballOnBox(a, b, -1);
  return boxOnBox(a, b);
}

function ballOnBox(o, b, sign) {
  const [dx, dy] = [o.x - b.x, o.y - b.y];
  const lx = dx * b.c + dy * b.s;
  const ly = -dx * b.s + dy * b.c;
  const [hw, hh] = [b.w / 2, b.h / 2];
  let qx = Math.max(-hw, Math.min(hw, lx));
  let qy = Math.max(-hh, Math.min(hh, ly));
  let nx = lx - qx;
  let ny = ly - qy;
  let d = Math.hypot(nx, ny);
  let gap = d - o.r;
  if (gap > 0) return null;
  if (d < 1e-6) {
    // its middle is inside: out through the nearest side
    const [ex, ey] = [hw - Math.abs(lx), hh - Math.abs(ly)];
    if (ex < ey) {
      nx = Math.sign(lx) || 1;
      ny = 0;
      qx = nx * hw;
      gap = -ex - o.r;
    } else {
      nx = 0;
      ny = Math.sign(ly) || 1;
      qy = ny * hh;
      gap = -ey - o.r;
    }
    d = 1;
  }
  nx /= d;
  ny /= d;
  return [{ x: b.x + qx * b.c - qy * b.s, y: b.y + qx * b.s + qy * b.c, nx: sign * (nx * b.c - ny * b.s), ny: sign * (nx * b.s + ny * b.c), gap, f: 0 }];
}

function boxOnBox(a, b) {
  const [aw, ah, bw, bh] = [a.w / 2, a.h / 2, b.w / 2, b.h / 2];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const [dax, day] = [dx * a.c + dy * a.s, -dx * a.s + dy * a.c];
  const [dbx, dby] = [dx * b.c + dy * b.s, -dx * b.s + dy * b.c];
  const cc = Math.abs(a.c * b.c + a.s * b.s);
  const cs = Math.abs(a.c * b.s - a.s * b.c);
  // how far apart they are along each of their four sides
  const sides = [Math.abs(dax) - aw - cc * bw - cs * bh, Math.abs(day) - ah - cs * bw - cc * bh, Math.abs(dbx) - bw - cc * aw - cs * ah, Math.abs(dby) - bh - cs * aw - cc * ah];
  if (sides.some((s) => s > 0)) return null;
  let axis = 0;
  let best = sides[0];
  const half = [aw, ah, bw, bh];
  for (let i = 1; i < 4; i++) if (sides[i] > 0.95 * best + 0.01 * half[i]) {
    axis = i;
    best = sides[i];
  }
  const onA = axis < 2;
  const [ref, inc] = onA ? [a, b] : [b, a];
  const along = axis % 2 === 0; // the side whose normal is the box's own x
  const d = [dax, day, dbx, dby][axis];
  const sg = d > 0 ? 1 : -1;
  // from a to b
  const nx = sg * (along ? ref.c : -ref.s);
  const ny = sg * (along ? ref.s : ref.c);
  // out of the reference side
  const fx = onA ? nx : -nx;
  const fy = onA ? ny : -ny;
  const [rh, rs] = along ? [ref.w / 2, ref.h / 2] : [ref.h / 2, ref.w / 2];
  const front = ref.x * fx + ref.y * fy + rh;
  const [tx, ty] = along ? [-ref.s, ref.c] : [ref.c, ref.s];
  const side = ref.x * tx + ref.y * ty;
  // the other box's side that faces it
  const [ix, iy] = [-(fx * inc.c + fy * inc.s), -(-fx * inc.s + fy * inc.c)];
  const [iw, ih] = [inc.w / 2, inc.h / 2];
  let p;
  if (Math.abs(ix) > Math.abs(iy)) p = ix > 0 ? [[iw, -ih, 1], [iw, ih, 2]] : [[-iw, ih, 3], [-iw, -ih, 4]];
  else p = iy > 0 ? [[iw, ih, 5], [-iw, ih, 6]] : [[-iw, -ih, 7], [iw, -ih, 8]];
  p = p.map(([x, y, f]) => ({ x: inc.x + x * inc.c - y * inc.s, y: inc.y + x * inc.s + y * inc.c, f }));
  for (const [s, off, tag] of [[-1, -side + rs, 10], [1, side + rs, 20]]) {
    const e = p.map((q) => s * (q.x * tx + q.y * ty) - off);
    const out = [];
    if (e[0] <= 0) out.push(p[0]);
    if (e[1] <= 0) out.push(p[1]);
    if (e[0] * e[1] < 0) {
      const t = e[0] / (e[0] - e[1]);
      out.push({ x: p[0].x + (p[1].x - p[0].x) * t, y: p[0].y + (p[1].y - p[0].y) * t, f: tag + (e[0] > 0 ? p[0].f : p[1].f) });
    }
    if (out.length < 2) return null;
    p = out;
  }
  const hits = [];
  for (const q of p) {
    const gap = q.x * fx + q.y * fy - front;
    if (gap <= 0) hits.push({ x: q.x - gap * fx, y: q.y - gap * fy, nx, ny, gap, f: q.f + (onA ? 0 : 100) + axis * 200 });
  }
  return hits.length ? hits : null;
}
