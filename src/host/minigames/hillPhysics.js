// Side-view vehicle physics for Hill Climb: a rigid chassis on two raycast-suspension wheels
// over a heightfield. Pure maths (no three.js) so it runs anywhere and can be tested in node.
// x is forward along the hill, y is up, angles are counter-clockwise (positive = nose up).

/** Layout taken from the real car meshes (wheel x = mesh z), plus handling per vehicle. */
export const VEHICLE_PHYS = {
  // front/rear: [x, wheel radius]; com: centre of mass above the ground point; hull: points
  // that hit the ground (bumpers, sills); roof: points that end the run if they touch down.
  // power, lean and com are set so that all five need the same time, and flip as often, with
  // the same driver: which one you drive is a matter of taste.
  f1: { front: [1.0, 0.27], rear: [-0.85, 0.32], com: [0.05, 0.65], power: 1.02, grip: 0.95, inertia: 1.0, lean: 3.5, hull: [[-1.36, 0.14], [1.85, 0.12], [0.4, 0.12]], roof: [[-0.2, 1.0], [-1.1, 0.85], [1.2, 0.55]] },
  van: { front: [0.98, 0.33], rear: [-1.0, 0.33], com: [0, 0.673], power: 0.83, grip: 1.0, inertia: 1.35, lean: 7.2, hull: [[-1.65, 0.3], [1.66, 0.3], [0, 0.2]], roof: [[-1.5, 1.85], [1.4, 1.75], [0, 1.9]] },
  estate: { front: [0.84, 0.2], rear: [-0.84, 0.2], com: [0, 0.537], power: 1.0, grip: 1.0, inertia: 1.1, lean: 7, hull: [[-1.58, 0.22], [1.44, 0.22], [0, 0.12]], roof: [[-1.2, 1.02], [0.6, 1.02], [-0.3, 1.05]] },
  bike: { front: [0.62, 0.35], rear: [-0.83, 0.35], com: [-0.1, 0.524], power: 1.6, vMin: 5, grip: 1.08, inertia: 1.05, lean: 51, hull: [[-1.18, 0.35], [0.97, 0.4], [0, 0.3]], roof: [[-0.3, 1.8], [0.1, 1.6]] },
  scooter: { front: [0.55, 0.18], rear: [-0.51, 0.18], com: [0, 0.297], power: 1.24, vMin: 5.5, grip: 1.1, inertia: 1.1, lean: 73, hull: [[-0.72, 0.15], [0.69, 0.2], [0, 0.1]], roof: [[0, 2.05], [-0.1, 1.7]] },
};

const G = 9.81;
const STEP = 1 / 240;

/** Seeded terrain: rolling bumps, climbs, kickers and crests, then the summit plateau. */
export function makeTerrain(rng, { length = 320, start = 16, steep = 1, kick = 1, bumps = 1, gap = 1 } = {}) {
  const T = { steep, kick, bumps, gap };
  const dx = 0.25;
  const n = Math.ceil((length + 60) / dx);
  const slope = new Float32Array(n);
  let x = start;
  const sections = [];
  const pick = (a) => a[Math.floor(rng() * a.length)];
  while (x < length - 25) {
    let kind = pick(['roll', 'roll', 'climb', 'kicker', 'crest', 'climb', 'dip', 'gap']);
    if (kind === 'gap' && (x < 50 || sections.some((q) => q.kind === 'gap' && x - q.x1 < 40))) kind = 'roll';
    const len = kind === 'kicker' ? 10 : kind === 'crest' ? 14 : kind === 'dip' ? 16 : kind === 'gap' ? 20 + 2.6 * gap : 18 + rng() * 14;
    sections.push({ kind, x0: x, x1: x + len, amp: 0.5 + rng() * 0.5 });
    x += len;
  }
  sections.push({ kind: 'summit', x0: x, x1: length, amp: 1 });
  for (let i = 0; i < n; i++) {
    const xi = i * dx;
    let s = xi < start ? 0 : 0.06; // gentle overall climb
    for (const sec of sections) {
      if (xi < sec.x0 || xi >= sec.x1) continue;
      const u = (xi - sec.x0) / (sec.x1 - sec.x0);
      const bell = Math.sin(Math.PI * u);
      if (sec.kind === 'roll') s += Math.sin(u * Math.PI * 2 * 2) * 0.3 * sec.amp * T.bumps;
      else if (sec.kind === 'climb') s += bell * (0.28 + 0.22 * sec.amp) * T.steep;
      else if (sec.kind === 'kicker') s += u < 0.55 ? Math.sin((u / 0.55) * Math.PI) * 0.62 * T.kick : -Math.sin(((u - 0.55) / 0.45) * Math.PI) * 0.55 * T.kick;
      else if (sec.kind === 'crest') s += Math.cos(u * Math.PI) * 0.45 * sec.amp * T.bumps;
      else if (sec.kind === 'dip') s += -Math.sin(u * Math.PI * 2) * 0.3 * sec.amp * T.bumps;
      else if (sec.kind === 'summit') s += u < 0.55 ? Math.sin((u / 0.55) * Math.PI) * 0.5 * T.steep : 0;
      else if (sec.kind === 'gap') {
        // a launch ramp, a mud pit, and a landing slope down the far side
        const xr = xi - sec.x0;
        if (xr < 8) s += Math.sin((xr / 8) * Math.PI * 0.5) * 0.55 * T.kick;
        else if (xr < 9) s += -3;
        else if (xr < 9 + 2.6 * T.gap) s += 0;
        else if (xr < 10 + 2.6 * T.gap) s += 2;
        else if (xr < 18 + 2.6 * T.gap) s += -Math.sin(((xr - 10 - 2.6 * T.gap) / 8) * Math.PI) * 0.35;
      }
    }
    if (xi >= length) s = 0;
    slope[i] = s;
  }
  // integrate and smooth
  const h = new Float32Array(n);
  for (let i = 1; i < n; i++) h[i] = h[i - 1] + slope[i - 1] * dx;
  const sm = new Float32Array(n);
  const W = 6;
  for (let i = 0; i < n; i++) {
    let a = 0;
    let c = 0;
    for (let k = -W; k <= W; k++) {
      const j = Math.min(n - 1, Math.max(0, i + k));
      a += h[j];
      c++;
    }
    sm[i] = a / c;
  }
  const height = (xq) => {
    const f = Math.min(n - 1.001, Math.max(0, xq / dx));
    const i = Math.floor(f);
    const t = f - i;
    return sm[i] * (1 - t) + sm[i + 1] * t;
  };
  const slopeAt = (xq) => (height(xq + 0.2) - height(xq - 0.2)) / 0.4;
  // mud pits: the trough of each gap section; falling in means a restart before the ramp
  const pits = sections.filter((q) => q.kind === 'gap').map((q) => ({ x0: q.x0 + 8.3, x1: q.x0 + 10 + 2.6 * T.gap, rim: height(q.x0 + 7.8), ramp: Math.max(4, q.x0 - 18), floor: height(q.x0 + 11) }));
  return { height, slopeAt, length, start, dx, samples: sm, sections, pits };
}

/** A vehicle body on the terrain. Controls: gas, brake (0/1). */
export class HillCar {
  constructor(type, terrain, x0, tune = {}) {
    const spec = VEHICLE_PHYS[type] || VEHICLE_PHYS.f1;
    this.spec = spec;
    this.terrain = terrain;
    this.tune = { power: 72, vMin: 4, airTorque: 7.5, susp: 75, damp: 9, travel: 0.28, ...tune };
    const len = spec.front[0] - spec.rear[0];
    this.inertia = spec.inertia * (len * len / 10 + spec.com[1] * spec.com[1] * 0.4 + 0.25);
    this.gas = 0;
    this.brake = 0;
    this.wheels = [spec.rear, spec.front].map(([wx, r]) => ({
      // anchor above the wheel centre: rest length minus the static sag
      ax: wx - spec.com[0],
      ay: r + this.tune.travel - 0.07 - spec.com[1],
      r,
      s: this.tune.travel,
      c: 0,
      contact: false,
      spin: 0,
    }));
    this.place(x0);
    this.crashed = false;
    this.airTime = 0;
    this.maxX = this.x;
    this.flips = 0;
  }

  /** Drop the car upright onto the slope at x. */
  place(x) {
    const ter = this.terrain;
    this.a = Math.atan(ter.slopeAt(x));
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    const [cx, cy] = this.spec.com;
    const gy = ter.height(x);
    // ground point at x, centre of mass above it along the chassis normal
    this.x = x + cx * c - cy * s;
    this.y = gy + cx * s + cy * c + 0.02;
    this.vx = this.vy = this.w = 0;
    for (const wh of this.wheels) {
      wh.s = this.tune.travel - 0.07;
      wh.c = 0.07;
    }
  }

  /** World position of a local point (relative to the ground point of the mesh). */
  world(lx, ly) {
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    const px = lx - this.spec.com[0];
    const py = ly - this.spec.com[1];
    return [this.x + px * c - py * s, this.y + px * s + py * c];
  }

  /** Gap between a circle (centre cx, cy, radius r) and the ground, along the normal. */
  gap(cx, cy, r) {
    const ter = this.terrain;
    const sl = ter.slopeAt(cx);
    return (cy - ter.height(cx)) / Math.sqrt(1 + sl * sl) - r;
  }

  step(dt) {
    let t = dt;
    while (t > 1e-6) {
      const h = Math.min(STEP, t);
      this._step(h);
      t -= h;
    }
    if (this.x > this.maxX) this.maxX = this.x;
  }

  _step(dt) {
    const T = this.tune;
    const ter = this.terrain;
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    const down = [s, -c];
    let fx = 0;
    let fy = -G;
    let tq = 0;
    const apply = (px, py, Fx, Fy) => {
      fx += Fx;
      fy += Fy;
      tq += (px - this.x) * Fy - (py - this.y) * Fx;
    };
    let grounded = 0;
    for (const wh of this.wheels) {
      const axw = this.x + wh.ax * c - wh.ay * s;
      const ayw = this.y + wh.ax * s + wh.ay * c;
      const at = (d) => [axw + down[0] * d, ayw + down[1] * d];
      const sMax = T.travel;
      let [cx, cy] = at(sMax);
      let contactS = sMax;
      wh.contact = false;
      let bottom = 0;
      if (this.gap(cx, cy, wh.r) < 0) {
        wh.contact = true;
        const g0 = this.gap(...at(0), wh.r);
        if (g0 <= 0) {
          contactS = 0;
          bottom = -g0;
        } else {
          let lo = 0;
          let hi = sMax;
          for (let k = 0; k < 7; k++) {
            const mid = (lo + hi) / 2;
            if (this.gap(...at(mid), wh.r) > 0) lo = mid;
            else hi = mid;
          }
          contactS = (lo + hi) / 2;
        }
        [cx, cy] = at(contactS);
      }
      const comp = sMax - contactS;
      const cdot = (comp - wh.c) / dt;
      wh.c = comp;
      wh.s = contactS;
      if (!wh.contact) continue;
      grounded++;
      const Fs = Math.max(0, T.susp * comp + T.damp * cdot + bottom * 900);
      apply(axw, ayw, -down[0] * Fs, -down[1] * Fs);
      // tyre: drive / brake along the ground tangent at the contact patch
      const sl = ter.slopeAt(cx);
      const inv = 1 / Math.sqrt(1 + sl * sl);
      const tx = inv;
      const ty = sl * inv;
      const px = cx + sl * inv * wh.r;
      const py = cy - inv * wh.r;
      const vpx = this.vx - this.w * (py - this.y);
      const vpy = this.vy + this.w * (px - this.x);
      const vt = vpx * tx + vpy * ty;
      const N = Fs * Math.max(0.2, -(down[0] * -sl * inv + down[1] * inv));
      const grip = this.spec.grip * N;
      let F = 0;
      if (this.gas) F += Math.min(grip, (T.power * this.spec.power * 0.5) / Math.max(Math.abs(vt), this.spec.vMin || T.vMin));
      if (this.brake) F += vt > 0.6 ? -grip * 0.9 : -Math.min(grip, 2.2);
      F -= Math.sign(vt) * Math.min(Math.abs(vt) * 2, 0.03 * N); // rolling resistance
      // grip keeps the patch from sliding sideways down the slope when nothing is pressed
      if (!this.gas && !this.brake && Math.abs(vt) < 0.4) F -= vt * Math.min(4, grip * 2);
      apply(px, py, tx * F, ty * F);
      wh.spin += (vt / wh.r) * dt;
    }
    if (!grounded) {
      this.airTime += dt;
      tq += (this.gas - this.brake) * T.airTorque * this.inertia;
    } else {
      this.airTime = 0;
      // a little pedal pitch on the ground too, so riders can save a wheelie
      tq += (this.gas - this.brake) * T.airTorque * 0.18 * this.inertia;
      // riders throw their weight forward when the front lifts (cars barely need to)
      const rel = wrap(this.a - Math.atan(ter.slopeAt(this.x)));
      const lean = this.spec.lean || 0;
      if (lean && rel > 0.22) tq -= lean * (rel - 0.22) * this.inertia;
    }
    // body: bumpers bounce off the ground; the roof touching down is a crash
    for (const [lx, ly] of this.spec.hull) {
      const [px, py] = this.world(lx, ly);
      const pen = -this.gap(px, py, 0);
      if (pen > 0) {
        const sl = ter.slopeAt(px);
        const inv = 1 / Math.sqrt(1 + sl * sl);
        const nx = -sl * inv;
        const ny = inv;
        const vpx = this.vx - this.w * (py - this.y);
        const vpy = this.vy + this.w * (px - this.x);
        const vn = vpx * nx + vpy * ny;
        const Fn = Math.max(0, pen * 1400 - vn * 40);
        const vtan = vpx * ny - vpy * nx;
        apply(px, py, nx * Fn - ny * Math.sign(vtan) * Fn * 0.5, ny * Fn + nx * Math.sign(vtan) * Fn * 0.5);
      }
    }
    for (const [lx, ly] of this.spec.roof) {
      const [px, py] = this.world(lx, ly);
      if (this.gap(px, py, 0) < 0) this.crashed = true;
    }
    // air drag
    const sp = Math.hypot(this.vx, this.vy);
    fx -= this.vx * sp * 0.012;
    fy -= this.vy * sp * 0.012;
    this.vx += fx * dt;
    this.vy += fy * dt;
    this.w += (tq / this.inertia) * dt;
    this.w *= Math.exp(-dt * (grounded ? 1.2 : 0.35));
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.a += this.w * dt;
  }

  /** Where to restart after a crash, a pit or getting stuck: a little behind, with a run-up for jumps. */
  respawnX() {
    const x = this.x;
    for (const p of this.terrain.pits || []) if (x > p.x0 - 4 && x < p.x1 + 6) return p.ramp;
    let r = Math.max(4, Math.min(x, this.maxX) - 6);
    for (const p of this.terrain.pits || []) if (r > p.x0 - 12 && r < p.x1 + 6) r = p.ramp;
    return r;
  }

  /** In a mud pit (fell short of a jump)? */
  get inPit() {
    for (const p of this.terrain.pits || []) if (this.x > p.x0 - 0.5 && this.x < p.x1 + 0.5 && this.y < p.rim - 1.2) return p;
    return null;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  /** Pitch relative to the ground under the car (0 = level with the slope). */
  get relPitch() {
    return wrap(this.a - Math.atan(this.terrain.slopeAt(this.x)));
  }
}

export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
