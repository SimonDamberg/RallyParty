import * as THREE from 'three';
import { clamp } from '../engine.js';
import { createCar, faceTowards } from '../world/car.js';
import { esc } from '../hud.js';

/**
 * Turn scores into finishing places (ties share a place).
 * entries: [{ id, value, label }] ; returns [{ id, place, label }]
 */
export function rankBy(entries, higherIsBetter = true) {
  const sorted = [...entries].sort((a, b) => (higherIsBetter ? b.value - a.value : a.value - b.value));
  let place = 0;
  return sorted.map((e, i) => {
    if (i > 0 && Math.abs(e.value - sorted[i - 1].value) > 1e-6) place = i;
    return { id: e.id, place, label: e.label };
  });
}

/** HUD strip: big timer + a chip per player with their score. */
export function scoreHud(players, scores, timeLeft, unit = '') {
  return `
    <div class="mg-timer">${timeLeft == null ? '' : Math.ceil(Math.max(0, timeLeft))}</div>
    <div class="mg-scores">${players
      .map(
        (p) =>
          `<div class="mg-score" style="--c:${p.color}"><span>${esc(p.name)}</span><b>${scores[p.id] ?? 0}${unit}</b></div>`,
      )
      .join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Bodies: joystick-driven cars for arena minigames.

export function createBodies(ctx, scene, spawns) {
  return ctx.players.map((p, i) => {
    const mesh = createCar(p, { label: true, labelScale: 1.4 });
    const s = spawns[i % spawns.length];
    mesh.position.set(s.x, 0, s.z);
    faceTowards(mesh, -s.x, -s.z);
    scene.add(mesh);
    return {
      p,
      mesh,
      pos: mesh.position,
      vel: new THREE.Vector3(),
      input: { x: 0, y: 0 },
      jumpQueued: false,
      vy: 0,
      grounded: true,
      alive: true,
      score: 0,
    };
  });
}

/** Apply a phone message (joystick / button) to a body. */
export function bodyInput(body, msg) {
  if (!body) return;
  if (msg.t === 'joy') {
    body.input.x = clamp(Number(msg.x) || 0, -1, 1);
    body.input.y = clamp(Number(msg.y) || 0, -1, 1);
  } else if (msg.t === 'btn' && msg.down) {
    body.jumpQueued = true;
  }
}

/**
 * Horizontal movement + soft collisions between cars.
 * Joystick up (y > 0) moves "into" the screen (-Z) since cameras look from +Z.
 * Returns the knocks worth hearing: [{ a, b, hard, even }], a the car that drove into b (even: both
 * did), hard in m/s. A pair that keeps touching counts once.
 */
export function stepBodies(bodies, dt, { speed = 7, radius = 0.9, bump = 6 } = {}) {
  const hits = [];
  for (const b of bodies) {
    if (!b.alive) continue;
    const tx = b.input.x * speed;
    const tz = -b.input.y * speed;
    const k = Math.min(1, dt * (b.grounded ? 10 : 3));
    b.vel.x += (tx - b.vel.x) * k;
    b.vel.z += (tz - b.vel.z) * k;
    b.pos.x += b.vel.x * dt;
    b.pos.z += b.vel.z * dt;
    const sp = Math.hypot(b.vel.x, b.vel.z);
    if (sp > 0.3) faceTowards(b.mesh, b.vel.x, b.vel.z, dt * 12);
    b.mesh.userData.state.moving = b.grounded ? clamp(sp / speed, 0, 1) : 0;
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      if (!a.alive || !b.alive || Math.abs(a.pos.y - b.pos.y) > 1) continue;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const min = radius * 2;
      if (d > 0 && d < min) {
        const nx = dx / d;
        const nz = dz / d;
        const push = (min - d) / 2;
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        b.pos.x += nx * push;
        b.pos.z += nz * push;
        // knockback: the faster one shoves the other
        const rel = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
        a.near ||= new Map();
        if (rel > 3 && !(a.near.get(b) > 0)) {
          const [ka, kb] = [a.vel.x * nx + a.vel.z * nz, -(b.vel.x * nx + b.vel.z * nz)];
          hits.push({ a: ka >= kb ? a : b, b: ka >= kb ? b : a, hard: rel, even: Math.min(ka, kb) > 0.6 * Math.max(ka, kb) });
        }
        a.near.set(b, 0.45);
        if (rel > 0) {
          const impulse = rel * 0.5 + bump * 0.2;
          a.vel.x -= nx * impulse;
          a.vel.z -= nz * impulse;
          b.vel.x += nx * impulse;
          b.vel.z += nz * impulse;
        }
      }
    }
  }
  for (const b of bodies) if (b.near) for (const [o, t] of b.near) b.near.set(o, t - dt);
  return hits;
}

/**
 * The leader's paper crown, over a car's name tag. give(car) hands it on (null: nobody has it), and
 * it flies there. True when it has a new owner.
 */
export function makeCrown(stage, { s = 1, sim = false } = {}) {
  let on = null;
  let k = 1;
  const mesh = sim ? null : new THREE.Mesh(stage.stamp((p, K) => K.crown({ R: 0.62, h: 0.62 })), stage.material);
  const from = new THREE.Vector3();
  const seat = new THREE.Vector3();
  const find = (car) => {
    const tag = car.userData.label;
    car.getWorldPosition(seat);
    seat.y += ((tag?.position.y ?? 2.4) + (tag?.scale.y ?? 0.6) * 0.62) * car.scale.y;
    return seat;
  };
  if (mesh) {
    mesh.castShadow = true;
    mesh.visible = false;
    stage.scene.add(mesh);
  }
  return {
    mesh,
    get on() {
      return on;
    },
    give(car) {
      if (car === on) return false;
      if (mesh && car) from.copy(on ? mesh.position : find(car).clone().add(new THREE.Vector3(0, 9, 0)));
      on = car;
      k = 0;
      return !!car;
    },
    update(dt, t) {
      if (!mesh) return;
      mesh.visible = !!on;
      if (!on) return;
      k = Math.min(1, k + dt / 0.55);
      const e = k * k * (3 - 2 * k);
      mesh.position.lerpVectors(from, find(on), e);
      mesh.position.y += Math.sin(k * Math.PI) * 2.2 + Math.sin(t * 3.2) * 0.07;
      mesh.rotation.y = t * 1.1 + (1 - e) * 9;
      mesh.scale.setScalar(s * (1 + Math.sin(k * Math.PI) * 0.7));
    },
  };
}

/** The line of text on a driver's phone while a game runs: sent only when it says something new. */
export function phoneLine(ctx, view) {
  const last = new Map();
  return (p, text) => {
    if (last.get(p) === text) return;
    last.set(p, text);
    ctx.setView(p, { ...view(p), text });
  };
}

export function circleSpawns(n, r) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + Math.PI / 2;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
}

// ---------------------------------------------------------------------------
// Juice: particles and confetti (made of wadding and paper), camera shake.
export { makeConfetti, makeParticles, makePops } from '../world/model/effects.js';

/** Letters on this colour: dark ones where it looks light, white ones where it looks dark. */
export function inkOn(color, light = '#fffaf0', dark = '#2b2126') {
  const { r, g, b } = new THREE.Color(color); // (linear: this is how light it looks)
  return 0.21 * r + 0.72 * g + 0.07 * b > 0.36 ? dark : light;
}

/** Camera shake: kick(amount) on impacts; offset(dt) gives this frame's offset to add. */
export function makeShake() {
  let amp = 0;
  const o = new THREE.Vector3();
  return {
    kick(a) {
      amp = Math.min(1.2, Math.max(amp, a));
    },
    offset(dt) {
      amp *= Math.exp(-dt * 7);
      if (amp < 0.002) return o.set(0, 0, 0);
      return o.set((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp * 0.5);
    },
  };
}

// ---------------------------------------------------------------------------
// Rules helpers.

/** Two-player teams when the count splits evenly into pairs (4 or 6 drivers); otherwise null. */
export function pairTeams(players) {
  const n = players.length;
  if (n !== 4 && n !== 6) return null;
  const order = [...players].sort(() => Math.random() - 0.5);
  const teams = [];
  for (let i = 0; i < n; i += 2) teams.push([order[i], order[i + 1]]);
  return teams;
}

/** Spread placements for "points" games: [{ id, value, label }] → ranked with ties on equal points. */
export function rankPoints(players, points, tiebreak = () => 0, label = (p) => `${points[p.id]} pts`) {
  return rankBy(
    players.map((p) => ({ id: p.id, value: (points[p.id] || 0) * 1000 + tiebreak(p), label: label(p) })),
    true,
  );
}

/** Seconds as "3.42s". */
export const secs = (t) => `${t.toFixed(2)}s`;

/** Driver chips for the HUD with a custom value per player. */
export function chipsHud(players, value, cls = () => '') {
  return `<div class="mg-scores">${players
    .map((p) => `<div class="mg-score ${cls(p)}" style="--c:${p.color}"><span>${esc(p.name)}</span><b>${value(p)}</b></div>`)
    .join('')}</div>`;
}
