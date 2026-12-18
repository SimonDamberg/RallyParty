import * as THREE from 'three';
import { HATS } from '../../shared/constants.js';

const geo = {
  body: new THREE.CapsuleGeometry(0.42, 0.45, 8, 16),
  eyeWhite: new THREE.SphereGeometry(0.13, 16, 12),
  pupil: new THREE.SphereGeometry(0.065, 12, 8),
  foot: new THREE.SphereGeometry(0.17, 12, 8),
  hand: new THREE.SphereGeometry(0.12, 12, 8),
  cheek: new THREE.CircleGeometry(0.07, 12),
};
const mat = {
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3a2f35, roughness: 0.8 }),
  cheek: new THREE.MeshBasicMaterial({ color: 0xff8fa8, transparent: true, opacity: 0.7 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 0.25, roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.3 }),
};

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return c;
}

function makeHat(kind, colorHex) {
  const g = new THREE.Group();
  const accent = new THREE.MeshStandardMaterial({ color: shade(colorHex, -0.22), roughness: 0.6 });
  const light = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  switch (kind) {
    case 'cone': {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.55, 16), accent);
      cone.position.y = 0.27;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), light);
      pom.position.y = 0.57;
      g.add(cone, pom);
      g.rotation.z = 0.15;
      break;
    }
    case 'top': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 20), mat.black);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.38, 20), mat.black);
      crown.position.y = 0.2;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.07, 20), accent);
      band.position.y = 0.06;
      g.add(brim, crown, band);
      break;
    }
    case 'beanie': {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        accent,
      );
      cap.position.y = -0.12;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.06, 8, 24), light);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.1;
      g.add(cap, rim);
      break;
    }
    case 'antenna': {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 6), mat.dark);
      stick.position.y = 0.2;
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 12, 8),
        new THREE.MeshStandardMaterial({ color: 0xfff27a, emissive: 0xffc400, emissiveIntensity: 0.6 }),
      );
      ball.position.y = 0.45;
      g.add(stick, ball);
      break;
    }
    case 'bow': {
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), accent);
      const l = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.26, 10), accent);
      l.rotation.z = Math.PI / 2;
      l.position.x = 0.15;
      const r = l.clone();
      r.rotation.z = -Math.PI / 2;
      r.position.x = -0.15;
      g.add(knot, l, r);
      g.position.x = 0.18;
      g.rotation.z = -0.3;
      break;
    }
    case 'crown': {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.16, 5, 1, true), mat.gold);
      band.position.y = 0.06;
      g.add(band);
      for (let i = 0; i < 5; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), mat.gold);
        const a = (i / 5) * Math.PI * 2;
        spike.position.set(Math.cos(a) * 0.24, 0.2, Math.sin(a) * 0.24);
        g.add(spike);
      }
      break;
    }
  }
  return g;
}

/** Billboard name tag drawn on a canvas. */
export function makeLabel(text, colorHex, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 34px system-ui, sans-serif';
  const w = Math.min(248, ctx.measureText(text).width + 28);
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.roundRect((256 - w) / 2, 6, w, 52, 26);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33, 230);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set(2 * scale, 0.5 * scale, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/**
 * A round little bean character. The returned group's origin is at the feet;
 * it faces +Z. `group.userData.anim` exposes simple animation helpers that are
 * driven by calling `group.userData.tick(dt, time)` every frame.
 */
export function createCharacter(player, { label = false, labelScale = 0.9 } = {}) {
  const colorHex = player.color;
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group(); // squash & stretch around the feet
  root.add(bodyPivot);

  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45 });
  const body = new THREE.Mesh(geo.body, bodyMat);
  body.position.y = 0.72;
  body.castShadow = true;
  bodyPivot.add(body);

  const belly = new THREE.Mesh(
    new THREE.SphereGeometry(0.33, 16, 12),
    new THREE.MeshStandardMaterial({ color: shade(colorHex, 0.25), roughness: 0.5 }),
  );
  belly.scale.set(1, 1.1, 0.55);
  belly.position.set(0, 0.55, 0.25);
  bodyPivot.add(belly);

  const face = new THREE.Group();
  face.position.set(0, 0.98, 0.33);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(geo.eyeWhite, mat.white);
    eye.scale.set(0.85, 1.15, 0.6);
    eye.position.set(side * 0.14, 0, 0.02);
    const pupil = new THREE.Mesh(geo.pupil, mat.black);
    pupil.position.set(side * 0.13, -0.01, 0.1);
    pupil.scale.set(1, 1.3, 0.6);
    const cheek = new THREE.Mesh(geo.cheek, mat.cheek);
    cheek.position.set(side * 0.26, -0.15, 0.04);
    cheek.rotation.y = side * 0.5;
    face.add(eye, pupil, cheek);
  }
  bodyPivot.add(face);

  const hands = [];
  for (const side of [-1, 1]) {
    const hand = new THREE.Mesh(geo.hand, bodyMat);
    hand.position.set(side * 0.5, 0.6, 0.05);
    hand.castShadow = true;
    bodyPivot.add(hand);
    hands.push(hand);
  }
  const feet = [];
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(geo.foot, mat.dark);
    foot.scale.set(1, 0.6, 1.3);
    foot.position.set(side * 0.2, 0.08, 0.05);
    foot.castShadow = true;
    root.add(foot);
    feet.push(foot);
  }

  const hat = makeHat(HATS[player.hat % HATS.length], colorHex);
  hat.position.y = 1.36;
  bodyPivot.add(hat);

  if (label) {
    const tag = makeLabel(player.name, colorHex, labelScale);
    tag.position.y = 1.9 + labelScale * 0.45;
    root.add(tag);
    root.userData.label = tag;
  }

  // --- animation state ---
  const state = { moving: 0, cheer: 0, sad: 0, phase: Math.random() * 10 };
  root.userData.state = state;
  root.userData.tick = (dt, t) => {
    const p = t * 2 + state.phase;
    let sy = 1 + Math.sin(p * 2) * 0.03; // idle breathing
    let handY = 0.6;
    if (state.moving > 0) {
      const w = t * 14;
      feet[0].position.z = 0.05 + Math.sin(w) * 0.15 * state.moving;
      feet[1].position.z = 0.05 - Math.sin(w) * 0.15 * state.moving;
      bodyPivot.position.y = Math.abs(Math.sin(w)) * 0.08 * state.moving;
      hands[0].position.z = 0.05 - Math.sin(w) * 0.15;
      hands[1].position.z = 0.05 + Math.sin(w) * 0.15;
    } else {
      feet[0].position.z = feet[1].position.z = 0.05;
      hands[0].position.z = hands[1].position.z = 0.05;
      bodyPivot.position.y = 0;
    }
    if (state.cheer > 0) {
      state.cheer -= dt;
      handY = 1.15 + Math.sin(t * 16) * 0.1;
      bodyPivot.position.y = Math.abs(Math.sin(t * 9)) * 0.35;
    }
    if (state.sad > 0) {
      state.sad -= dt;
      sy *= 0.88;
      handY = 0.45;
    }
    hands[0].position.y = hands[1].position.y = handY;
    bodyPivot.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
  };
  root.userData.cheer = (s = 1.5) => {
    state.cheer = s;
    state.sad = 0;
  };
  root.userData.sad = (s = 1.5) => {
    state.sad = s;
    state.cheer = 0;
  };
  root.userData.bodyMaterial = bodyMat;
  return root;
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
