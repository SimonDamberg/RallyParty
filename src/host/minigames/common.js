import * as THREE from 'three';
import { addSky, addSunLights, clamp } from '../engine.js';
import { createCar, faceTowards } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { asphaltTexture, bannerTexture } from '../world/textures.js';
import { lawnMaterial } from '../world/worlds/flora.js';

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

/**
 * A minigame scene. `sky` may be a flat colour, or `true` for the race-day gradient dome.
 */
export function makeScene({ sky = true, fog = true, shadowSize = 20 } = {}) {
  const scene = new THREE.Scene();
  if (sky === true) {
    addSky(scene, { fog: fog ? [60, 260] : null });
  } else {
    scene.background = new THREE.Color(sky);
    if (fog) scene.fog = new THREE.Fog(sky, 40, 110);
  }
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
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
 */
export function stepBodies(bodies, dt, { speed = 7, radius = 0.9, bump = 6 } = {}) {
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

// ---------------------------------------------------------------------------
// Shared race-themed set dressing.

function texClone(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

/** Grass infield that stretches to the horizon. */
export function addGrass(scene, size = 260) {
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    lawnMaterial({ light: '#6db54b', dark: '#4f9a3e', dry: '#a7b55f' }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  grass.receiveShadow = true;
  scene.add(grass);
  return grass;
}

/** Instanced alternating kerb blocks around a circle or along a line. */
export function addKerbRing(scene, radius, { width = 0.7, segments = 64, y = 0.02 } = {}) {
  const seg = (Math.PI * 2 * radius) / segments;
  const geo = new THREE.BoxGeometry(width, 0.08, seg * 1.02);
  const mats = [
    new THREE.MeshStandardMaterial({ color: palette.brand[500], roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.6 }),
  ];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  for (let c = 0; c < 2; c++) {
    const inst = new THREE.InstancedMesh(geo, mats[c], segments / 2);
    let k = 0;
    for (let i = c; i < segments; i += 2) {
      const a = ((i + 0.5) / segments) * Math.PI * 2;
      q.setFromAxisAngle(up, -a);
      m.compose(new THREE.Vector3(Math.cos(a) * (radius + width / 2), y, Math.sin(a) * (radius + width / 2)), q, one);
      inst.setMatrixAt(k++, m);
    }
    inst.receiveShadow = true;
    scene.add(inst);
  }
}

/** Stacks of tyres in a ring (a crash barrier). */
export function addTyreWall(scene, radius, { rows = 2 } = {}) {
  const geo = new THREE.TorusGeometry(0.34, 0.17, 8, 18);
  const mats = [
    new THREE.MeshStandardMaterial({ color: '#1b1a1d', roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: palette.carbon[200], roughness: 0.8 }),
  ];
  const count = Math.floor((Math.PI * 2 * radius) / 0.7);
  const spots = [[], [], []];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    for (let h = 0; h < rows; h++) {
      const c = h === rows - 1 ? (Math.floor(i / 3) % 2 ? 1 : 2) : 0;
      spots[c].push(new THREE.Vector3(Math.cos(a) * radius, 0.17 + h * 0.3, Math.sin(a) * radius));
    }
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const one = new THREE.Vector3(1, 1, 1);
  spots.forEach((list, c) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(geo, mats[c], list.length);
    list.forEach((p, i) => inst.setMatrixAt(i, m.compose(p, q, one)));
    inst.castShadow = true;
    scene.add(inst);
  });
}

/** Asphalt disc with a kerb ring and tyre wall — a skidpad arena. */
export function addSkidpad(scene, radius) {
  addGrass(scene);
  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 72),
    new THREE.MeshStandardMaterial({ map: texClone(asphaltTexture(), radius / 4, radius / 4), roughness: 0.92 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.receiveShadow = true;
  scene.add(pad);
  // painted skidpad circles
  const lineMat = new THREE.MeshStandardMaterial({ color: '#bdb6ae', roughness: 0.95 });
  for (const r of [radius * 0.35, radius * 0.7]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.07, r + 0.07, 72), lineMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(ring);
  }
  addKerbRing(scene, radius);
  addTyreWall(scene, radius + 1.4);
}

/** A row of trackside advertising boards facing +Z. */
export function addBoards(scene, { z = -16, from = -20, to = 20, y = 0.7, words = ['RALLYPARTY', 'GRAND PRIX', 'FULL THROTTLE', 'PIT LANE'] } = {}) {
  let i = 0;
  for (let x = from; x < to; x += 8.2) {
    const tex = bannerTexture(words[i % words.length], {
      bg: i % 2 ? palette.carbon[900] : palette.brand[600],
      fg: palette.ivory,
      accent: palette.gold[400],
      w: 512,
      h: 64,
    });
    const b = new THREE.Mesh(new THREE.BoxGeometry(8, 1.1, 0.15), [
      M_BACK, M_BACK, M_BACK, M_BACK, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), M_BACK,
    ]);
    b.position.set(x + 4, y, z);
    b.castShadow = true;
    scene.add(b);
    i++;
  }
}
const M_BACK = new THREE.MeshStandardMaterial({ color: '#222024', roughness: 0.8 });
