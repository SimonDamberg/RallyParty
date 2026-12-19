import * as THREE from 'three';
import { addSky, addSunLights, clamp } from '../engine.js';
import { createCar, faceTowards } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { asphaltTexture, bannerTexture, glowTexture } from '../world/textures.js';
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

// ---------------------------------------------------------------------------
// Juice: particles, confetti, camera shake.

/**
 * A pool of camera-facing sprites for sparks, dust, splashes and smoke.
 * emit({ pos, vel, spread, color, size, grow, life, gravity, drag, count, additive })
 */
export function makeParticles(scene, { max = 240 } = {}) {
  const tex = glowTexture();
  const pool = [];
  const live = [];
  const get = (additive) => {
    let s = pool.find((x) => x.userData.additive === additive);
    if (s) pool.splice(pool.indexOf(s), 1);
    else if (live.length + pool.length < max) {
      s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }),
      );
      s.userData.additive = additive;
      s.userData.v = new THREE.Vector3();
      scene.add(s);
    } else {
      s = live.shift();
      s.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
      s.userData.additive = additive;
    }
    return s;
  };
  return {
    emit({ pos, vel = { x: 0, y: 0, z: 0 }, spread = 1, color = '#ffffff', size = 0.5, grow = 1, life = 0.8, gravity = 0, drag = 1.5, count = 1, additive = false, opacity = 1 }) {
      for (let i = 0; i < count; i++) {
        const s = get(additive);
        s.visible = true;
        s.position.set(pos.x + (Math.random() - 0.5) * 0.2, pos.y + (Math.random() - 0.5) * 0.2, pos.z + (Math.random() - 0.5) * 0.2);
        s.userData.v.set(
          vel.x + (Math.random() - 0.5) * 2 * spread,
          vel.y + (Math.random() - 0.5) * 2 * spread,
          vel.z + (Math.random() - 0.5) * 2 * spread,
        );
        s.material.color.set(color);
        s.material.opacity = opacity;
        Object.assign(s.userData, { life, age: 0, size: size * (0.7 + Math.random() * 0.6), grow, gravity, drag, opacity });
        s.scale.setScalar(s.userData.size);
        live.push(s);
      }
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i];
        const u = s.userData;
        u.age += dt;
        if (u.age >= u.life) {
          s.visible = false;
          live.splice(i, 1);
          pool.push(s);
          continue;
        }
        u.v.y -= u.gravity * dt;
        u.v.multiplyScalar(Math.exp(-u.drag * dt));
        s.position.addScaledVector(u.v, dt);
        const k = u.age / u.life;
        s.scale.setScalar(u.size * (1 + (u.grow - 1) * k));
        s.material.opacity = u.opacity * (1 - k) * Math.min(1, u.age * 12);
      }
    },
  };
}

/** Fluttering confetti (one instanced mesh). burst(pos, colors, count). */
export function makeConfetti(scene, max = 260) {
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.16, 0.26),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
    max,
  );
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const bits = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  return {
    burst(pos, colors = [palette.gold[400], palette.ivory, palette.brand[500]], count = 80, power = 7) {
      for (let i = 0; i < count; i++) {
        if (bits.length >= max) bits.shift();
        const a = Math.random() * Math.PI * 2;
        const up = 0.6 + Math.random() * 0.8;
        bits.push({
          p: new THREE.Vector3(pos.x, pos.y, pos.z),
          v: new THREE.Vector3(Math.cos(a) * power * 0.5 * Math.random(), power * up, Math.sin(a) * power * 0.5 * Math.random()),
          r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
          c: colors[i % colors.length],
          life: 3 + Math.random() * 1.5,
        });
      }
    },
    update(dt) {
      let k = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.life -= dt;
        if (b.life <= 0) {
          bits.splice(i, 1);
          continue;
        }
        b.v.y -= 9 * dt;
        b.v.multiplyScalar(Math.exp(-2.2 * dt));
        if (b.v.y < -1.6) b.v.y = -1.6; // flutter down
        b.p.addScaledVector(b.v, dt);
        b.p.x += Math.sin(b.life * 5 + i) * dt * 0.6;
        b.r.addScaledVector(b.w, dt);
        q.setFromEuler(e.set(b.r.x, b.r.y, b.r.z));
        s.setScalar(Math.min(1, b.life * 2));
        mesh.setMatrixAt(k, m.compose(b.p, q, s));
        mesh.setColorAt(k, col.set(b.c));
        k++;
      }
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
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

/** A big flat sign: a canvas texture on a plane (for words and symbols in 3D). */
export function textSign(text, { w = 4, h = 1.2, bg = palette.carbon[900], fg = palette.ivory, font = 'italic 800 84px Saira, sans-serif', px = 512 } = {}) {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = Math.round((px * h) / w);
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (t, colors = {}) => {
    g.fillStyle = colors.bg || bg;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = colors.fg || fg;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, c.width / 2, c.height / 2 + 4);
    tex.needsUpdate = true;
  };
  draw(text);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  mesh.userData.draw = draw;
  return mesh;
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
