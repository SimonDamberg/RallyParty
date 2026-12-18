import * as THREE from 'three';
import { addSunLights, clamp } from '../engine.js';
import { createCharacter, faceTowards } from '../world/character.js';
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

export function makeScene({ sky = '#8fd6ff', fog = true, shadowSize = 20 } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  if (fog) scene.fog = new THREE.Fog(sky, 40, 110);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  const lights = addSunLights(scene, { size: shadowSize });
  return { scene, camera, lights };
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
// Bodies: joystick-driven characters for arena minigames.

export function createBodies(ctx, scene, spawns) {
  return ctx.players.map((p, i) => {
    const mesh = createCharacter(p, { label: true, labelScale: 1.4 });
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
 * Horizontal movement + soft collisions between characters.
 * Joystick up (y > 0) moves "into" the screen (-Z) since cameras look from +Z.
 */
export function stepBodies(bodies, dt, { speed = 7, radius = 0.55, bump = 6 } = {}) {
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
}

export function circleSpawns(n, r) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + Math.PI / 2;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
}
