import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tyreHex } from '../../shared/constants.js';
import { glowTexture } from './textures.js';
import { VEHICLE_BUILDERS } from './vehicles.js';

// Shared geometry (cars are built from these, scaled per part).
const G = {
  box: new RoundedBoxGeometry(1, 1, 1, 3, 0.18),
  sharpBox: new THREE.BoxGeometry(1, 1, 1),
  capsule: new THREE.CapsuleGeometry(0.5, 1, 6, 16),
  cone: new THREE.ConeGeometry(0.5, 1, 16),
  tyre: new THREE.CylinderGeometry(1, 1, 1, 28),
  ring: new THREE.TorusGeometry(0.78, 0.07, 8, 32),
  hub: new THREE.CylinderGeometry(0.42, 0.42, 1.02, 14),
  sphere: new THREE.SphereGeometry(1, 20, 14),
  halo: new THREE.TorusGeometry(0.26, 0.035, 8, 24, Math.PI * 1.15),
};
const M = {
  carbon: new THREE.MeshStandardMaterial({ color: '#17171b', roughness: 0.55, metalness: 0.3 }),
  rubber: new THREE.MeshStandardMaterial({ color: '#121214', roughness: 0.9 }),
  hub: new THREE.MeshStandardMaterial({ color: '#8a8d94', roughness: 0.25, metalness: 0.9 }),
  visor: new THREE.MeshPhysicalMaterial({ color: '#0d0d14', roughness: 0.05, metalness: 0.6, clearcoat: 1 }),
  halo: new THREE.MeshStandardMaterial({ color: '#2b2b31', roughness: 0.35, metalness: 0.7 }),
};

const paint = (hex) => {
  // Very light paints (ivory, silver) on big panels would bloom: keep them just under white.
  const color = new THREE.Color(hex);
  const lum = color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
  if (lum > 0.55) color.multiplyScalar(0.55 / lum + (1 - 0.55 / lum) * 0.35);
  return new THREE.MeshPhysicalMaterial({
    color,
    // Glossy but not mirror-like: strong clearcoat at grazing angles washes dark paints out to white.
    roughness: 0.42,
    metalness: 0.08,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
  });
};

function part(geo, mat, sx, sy, sz, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function numberTexture(n, bg, fg) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = fg;
  g.font = 'italic 800 74px Saira, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Billboard name tag drawn on a canvas. */
export function makeLabel(text, colorHex, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.font = 'italic 800 64px Saira, system-ui, sans-serif';
  const w = Math.min(500, ctx.measureText(text).width + 70);
  const x0 = (512 - w) / 2;
  ctx.fillStyle = 'rgba(21,15,17,0.88)';
  ctx.beginPath();
  ctx.roundRect(x0, 14, w, 100, 22);
  ctx.fill();
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.roundRect(x0, 14, 22, 100, [22, 0, 0, 22]);
  ctx.fill();
  ctx.fillStyle = '#F6F1EC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256 + 11, 68, w - 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set(2 * scale, 0.5 * scale, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/**
 * A chunky, cartoon formula car. Origin at the ground, nose pointing +Z.
 * `player.car` = { primary, accent, livery, number, tyre, helmet }.
 * Drive it each frame with `root.userData.tick(dt, time)`; set
 * `userData.state.moving` (0..1) to spin the wheels.
 */
export function createCar(player, { label = false, labelScale = 1 } = {}) {
  const car = player.car;
  const root = new THREE.Group();
  const body = new THREE.Group(); // bounces / tilts on the suspension
  root.add(body);
  const build = VEHICLE_BUILDERS[car.type];
  const kit = build ? build(car, body, { paint }) : buildFormula(car, body);
  return animateVehicle(root, body, kit, player, { label, labelScale });
}

/** The chunky cartoon formula car. Adds its parts to `body`; returns wheels for animation. */
function buildFormula(car, body) {
  const P = paint(car.primary);
  const A = paint(car.accent);
  const accentIf = (cond) => (cond ? A : P);
  const L = car.livery;

  // Floor & plank
  body.add(part(G.sharpBox, M.carbon, 1.02, 0.06, 2.3, 0, 0.17, -0.05));
  // Monocoque (tub) running from cockpit to nose
  const tub = part(G.capsule, P, 0.5, 1.5, 0.42, 0, 0.36, 0.35);
  tub.rotation.x = Math.PI / 2;
  body.add(tub);
  // Nose cone
  const nose = part(G.cone, accentIf(L === 'arrow' || L === 'split'), 0.3, 0.75, 0.2, 0, 0.27, 1.32);
  nose.rotation.x = Math.PI / 2;
  body.add(nose);
  // Sidepods
  for (const s of [-1, 1]) body.add(part(G.box, accentIf(L === 'split'), 0.36, 0.3, 0.95, s * 0.38, 0.36, -0.2));
  // Engine cover sloping back + shark fin
  const cover = part(G.box, P, 0.46, 0.4, 1.1, 0, 0.47, -0.5);
  cover.rotation.x = -0.12;
  body.add(cover);
  const fin = part(G.sharpBox, accentIf(L === 'arrow'), 0.04, 0.3, 0.8, 0, 0.72, -0.72);
  fin.rotation.x = -0.18;
  body.add(fin);
  // Airbox over the driver's head
  body.add(part(G.box, P, 0.26, 0.26, 0.3, 0, 0.72, -0.12));
  // Livery details
  if (L === 'stripe') {
    body.add(part(G.sharpBox, A, 0.12, 0.02, 1.55, 0, 0.58, 0.48));
    body.add(part(G.sharpBox, A, 0.1, 0.02, 1.0, 0, 0.69, -0.5));
  }
  if (L === 'arrow') {
    for (const s of [-1, 1]) {
      const chevron = part(G.sharpBox, A, 0.05, 0.03, 0.75, s * 0.13, 0.55, 0.75);
      chevron.rotation.y = s * 0.28;
      body.add(chevron);
    }
  }

  // Driver: helmet + visor, halo
  const helmet = part(G.sphere, paint(car.helmet), 0.17, 0.17, 0.19, 0, 0.66, 0.15);
  body.add(helmet);
  const visor = part(G.sphere, M.visor, 0.12, 0.06, 0.08, 0, 0.67, 0.29);
  body.add(visor);
  const halo = new THREE.Mesh(G.halo, M.halo);
  halo.rotation.set(-Math.PI / 2 + 0.25, 0, Math.PI / 2 - 0.29);
  halo.position.set(0, 0.67, 0.12);
  halo.scale.set(1, 1.25, 1);
  body.add(halo);

  // Wings
  body.add(part(G.sharpBox, A, 1.3, 0.05, 0.3, 0, 0.13, 1.5)); // front wing
  body.add(part(G.sharpBox, A, 1.1, 0.04, 0.18, 0, 0.21, 1.42)); // flap
  for (const s of [-1, 1]) body.add(part(G.sharpBox, A, 0.04, 0.2, 0.42, s * 0.65, 0.17, 1.47));
  body.add(part(G.sharpBox, A, 1.0, 0.06, 0.3, 0, 0.98, -1.12)); // rear wing main plane
  body.add(part(G.sharpBox, A, 0.96, 0.05, 0.16, 0, 0.86, -1.18));
  for (const s of [-1, 1]) body.add(part(G.sharpBox, A, 0.04, 0.5, 0.48, s * 0.5, 0.82, -1.12));
  body.add(part(G.sharpBox, M.carbon, 0.06, 0.4, 0.1, 0, 0.66, -1.05)); // pylon

  // Numbers on the nose top and both sides of the engine cover
  const numTex = numberTexture(car.number, '#F6F1EC', '#150F11');
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true });
  const decal = (w, x, y, z, rx, ry) => {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(w, w), numMat);
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, 0);
    body.add(d);
  };
  decal(0.26, 0, 0.45, 0.95, -Math.PI / 2 + 0.2, 0);
  decal(0.3, 0.235, 0.5, -0.55, 0, Math.PI / 2);
  decal(0.3, -0.235, 0.5, -0.55, 0, -Math.PI / 2);

  // Wheels (fat tyres, colored compound band, shiny hub)
  const tyreBand = new THREE.MeshStandardMaterial({ color: tyreHex(car.tyre), roughness: 0.6 });
  const wheels = [];
  const front = [];
  for (const [x, z, r, w, isFront] of [
    [-0.66, 1.0, 0.27, 0.26, true],
    [0.66, 1.0, 0.27, 0.26, true],
    [-0.68, -0.85, 0.32, 0.36, false],
    [0.68, -0.85, 0.32, 0.36, false],
  ]) {
    const steer = new THREE.Group();
    steer.position.set(x, r, z);
    const spin = new THREE.Group();
    steer.add(spin);
    const t = part(G.tyre, M.rubber, r, w, r, 0, 0, 0);
    t.rotation.z = Math.PI / 2;
    const hub = part(G.hub, M.hub, r, w, r, 0, 0, 0);
    hub.rotation.z = Math.PI / 2;
    spin.add(t, hub);
    for (const s of [-1, 1]) {
      const band = new THREE.Mesh(G.ring, tyreBand);
      band.scale.setScalar(r);
      band.rotation.y = Math.PI / 2;
      band.position.x = s * (w / 2 + 0.005);
      spin.add(band);
    }
    body.add(steer);
    wheels.push({ spin, r });
    if (isFront) front.push(steer);
  }
  return { wheels, front };
}

/** Shared animation for every vehicle type: wheel spin, steering, bounce, cheer and sulk. */
function animateVehicle(root, body, kit, player, { label, labelScale }) {
  const { wheels, front, twoWheeler = false, update, steerScale = 1 } = kit;
  const top = new THREE.Box3().setFromObject(body).max.y;
  if (label) {
    const tag = makeLabel(player.name, player.car.primary, labelScale);
    tag.position.y = top + 0.55 + labelScale * 0.3;
    root.add(tag);
    root.userData.label = tag;
  }

  // ------------------------------------------------------------- animation
  const state = { moving: 0, cheer: 0, sad: 0, steer: 0, spinT: 0, phase: Math.random() * 10 };
  const smoke = createSmoke(root);
  let lastYaw = 0;
  root.userData.state = state;
  root.userData.wheels = wheels; // [{ spin, r }] for minigames that need the wheel layout
  root.userData.body = body;
  root.userData.twoWheeler = twoWheeler;
  root.userData.tick = (dt, t) => {
    // wheel spin from movement speed
    const roll = state.moving * 16 * dt;
    for (const w of wheels) w.spin.rotation.x += roll / w.r * 0.35;
    // steer front wheels from yaw rate
    let yawRate = (root.rotation.y - lastYaw) / Math.max(dt, 1e-3);
    lastYaw = root.rotation.y;
    if (!isFinite(yawRate) || Math.abs(yawRate) > 20) yawRate = 0;
    state.steer += (THREE.MathUtils.clamp(yawRate * 0.15, -0.45, 0.45) - state.steer) * Math.min(1, dt * 8);
    for (const f of front) f.rotation.y = state.steer * steerScale;
    if (twoWheeler) {
      // riders lean into the corner instead of the body rolling out of it
      body.position.y = 0;
      body.rotation.x = 0;
      body.rotation.z = state.steer * 0.5;
    } else {
      // engine idle shake + bounce
      body.position.y = Math.sin(t * 40 + state.phase) * 0.006 * (1 - state.moving);
      body.rotation.x = -state.moving * 0.03;
      body.rotation.z = -state.steer * 0.08;
    }
    update?.(dt, state);
    if (state.cheer > 0) {
      state.cheer -= dt;
      // celebratory donut with tyre smoke
      body.rotation.y += dt * 9;
      body.position.y += Math.abs(Math.sin(t * 8)) * 0.12;
      smoke.emit(dt, 18, '#ece8e4', 0.6);
      if (state.cheer <= 0) body.rotation.y = 0;
    } else {
      body.rotation.y *= Math.exp(-dt * 6);
    }
    if (state.sad > 0) {
      state.sad -= dt;
      body.rotation.x = 0.05;
      smoke.emit(dt, 10, '#2c2a2e', 0.5, true);
    }
    if (state.moving > 0.5) smoke.emit(dt, 2, '#cfcac6', 0.25);
    smoke.update(dt);
  };
  root.userData.cheer = (s = 1.5) => {
    state.cheer = s;
    state.sad = 0;
  };
  root.userData.sad = (s = 1.5) => {
    state.sad = s;
    state.cheer = 0;
  };
  return root;
}

/** Puffs of tyre smoke / engine smoke, emitted in world space around the car. */
function createSmoke(car) {
  const puffs = [];
  let acc = 0;
  const tex = glowTexture();
  const tmp = new THREE.Vector3();
  return {
    emit(dt, rate, color, size, fromEngine = false) {
      const world = car.parent;
      if (!world) return;
      acc += dt * rate;
      while (acc > 1) {
        acc -= 1;
        let sp = puffs.find((p) => p.life <= 0);
        if (!sp) {
          if (puffs.length > 40) return;
          const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
          sp = { s, life: 0, v: new THREE.Vector3() };
          puffs.push(sp);
        }
        if (sp.s.parent !== world) world.add(sp.s);
        sp.s.material.color.set(color);
        const local = fromEngine ? tmp.set(0, 0.9, -0.9) : tmp.set((Math.random() - 0.5) * 1.4, 0.25, -0.85);
        car.localToWorld(local);
        sp.s.position.copy(local);
        sp.v.set((Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6);
        sp.life = sp.max = 0.9 + Math.random() * 0.5;
        sp.size = size * car.scale.x;
      }
    },
    update(dt) {
      for (const p of puffs) {
        if (p.life <= 0) continue;
        p.life -= dt;
        const k = 1 - p.life / p.max;
        p.s.position.addScaledVector(p.v, dt);
        p.s.scale.setScalar(p.size * (0.6 + k * 2.2));
        p.s.material.opacity = 0.55 * (1 - k);
        p.s.visible = p.life > 0;
      }
    },
  };
}

/** Turn `obj` (smoothly) to face direction (dx, dz). */
export function faceTowards(obj, dx, dz, k = 1) {
  if (Math.abs(dx) + Math.abs(dz) < 1e-4) return;
  const target = Math.atan2(dx, dz);
  let d = target - obj.rotation.y;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  obj.rotation.y += d * Math.min(1, k);
}
