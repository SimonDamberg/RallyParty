import * as THREE from 'three';
import { puffGeometry } from './model/effects.js';
import { TOYS } from './model/toys.js';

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
  sprite.userData.tag = true;
  sprite.userData.share = [w / 512, 100 / 128]; // how much of the picture the tag itself fills
  return sprite;
}

/**
 * A player's vehicle (see model/toys.js), standing on the ground with its nose towards +z.
 * `player.car` = { type, primary, accent, livery, number, tyre, helmet }.
 * Drive it each frame with `root.userData.tick(dt, time)`; set `userData.state.moving` (0..1)
 * to spin the wheels.
 */
export function createCar(player, { label = false, labelScale = 1 } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // bounces / tilts on the suspension
  root.add(body);
  const kit = (TOYS[player.car.type] || TOYS.f1)(player.car, body);
  root.userData.driver = player.id; // whose car it is (showtime.js finds the winner's)
  return animateVehicle(root, body, kit, player, { label, labelScale });
}

/** Shared animation for every vehicle type: wheel spin, steering, bounce, cheer and sulk. */
function animateVehicle(root, body, kit, player, { label, labelScale }) {
  const { wheels, front, twoWheeler = false, update, steerScale = 1 } = kit;
  const top = new THREE.Box3().setFromObject(body).max.y;
  if (label) {
    const tag = makeLabel(player.name, player.car.primary, labelScale);
    tag.position.y = top + 0.55 + labelScale * 0.3;
    Object.assign(tag.userData, { home: tag.position.y, lift: 0 }); // (see world/tags.js)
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
  root.userData.top = top; // how tall it is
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

/** Puffs of wadding for tyre smoke and engine smoke, left behind in the world the car drives in. */
let puffMaterial = null;
function createSmoke(car) {
  const MAX = 36;
  const puffs = [];
  let mesh = null;
  let acc = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const color = new THREE.Color();
  return {
    emit(dt, rate, hex, size, fromEngine = false) {
      const world = car.parent;
      if (!world) return;
      acc += dt * rate;
      while (acc > 1) {
        acc -= 1;
        if (puffs.length >= MAX) return;
        if (!mesh) {
          puffMaterial ||= new THREE.MeshStandardMaterial({ roughness: 1 });
          mesh = new THREE.InstancedMesh(puffGeometry(), puffMaterial, MAX);
          mesh.setColorAt(0, color);
          mesh.frustumCulled = false;
          mesh.userData.puffs = true;
        }
        if (mesh.parent !== world) world.add(mesh);
        const p = fromEngine ? new THREE.Vector3(0, 0.9, -0.9) : new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.2, -0.95);
        car.localToWorld(p);
        world.worldToLocal(p);
        const life = 0.8 + Math.random() * 0.5;
        puffs.push({ p, v: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6), life, max: life, size: size * car.scale.x * (0.7 + Math.random() * 0.5), c: hex, r: Math.random() * 6 });
      }
    },
    update(dt) {
      if (!mesh) return;
      let k = 0;
      for (let i = puffs.length - 1; i >= 0; i--) {
        const f = puffs[i];
        f.life -= dt;
        if (f.life <= 0) {
          puffs.splice(i, 1);
          continue;
        }
        const t = 1 - f.life / f.max;
        f.p.addScaledVector(f.v, dt);
        // it swells up, then shrinks away
        s.setScalar(f.size * (0.35 + Math.sqrt(t) * 0.75) * (t > 0.5 ? 1 - ((t - 0.5) / 0.5) ** 2 : 1));
        mesh.setMatrixAt(k, m.compose(f.p, q.setFromAxisAngle(UP, f.r + t), s));
        mesh.setColorAt(k++, color.set(f.c));
      }
      mesh.count = k;
      mesh.visible = k > 0;
      if (!k) return;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
    dispose: () => mesh?.removeFromParent(),
  };
}
const UP = new THREE.Vector3(0, 1, 0);

/** Turn `obj` (smoothly) to face direction (dx, dz). */
export function faceTowards(obj, dx, dz, k = 1) {
  if (Math.abs(dx) + Math.abs(dz) < 1e-4) return;
  const target = Math.atan2(dx, dz);
  let d = target - obj.rotation.y;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  obj.rotation.y += d * Math.min(1, k);
}
