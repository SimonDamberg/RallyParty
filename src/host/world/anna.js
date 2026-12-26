import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ANNA } from '../../shared/annaSvg.js';

/**
 * Boten Anna, the race director and game leader: a boxy grey robot with big
 * indigo eyes, a keyboard-grille mouth, a red bow tie and "BA" on her chest.
 * Built from primitives with ink outlines (inverted hulls) so she keeps the
 * flat, hand-drawn look of the original art.
 *
 * Feet at y = 0, facing +z, about 3.2 units tall (a car is about 4 long).
 * Drive her with root.userData.tick(dt, t). Then:
 *   pose('wave' | 'cheer' | 'point' | 'present' | 'think' | 'shrug' | 'hide' | 'fright' | 'idle', seconds?)
 *   talk(seconds)   the mouth lights up like a level meter and her head nods
 *   look(target)    turn her head towards a world point (null to look ahead)
 */

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const MAT = {
  // a touch darker than the 2D grey: lit from above, the faces would otherwise read as white
  grey: new THREE.MeshStandardMaterial({ color: '#76767c', roughness: 0.7, metalness: 0.12 }),
  joint: new THREE.MeshStandardMaterial({ color: '#5c5c62', roughness: 0.6, metalness: 0.2 }),
  hand: new THREE.MeshStandardMaterial({ color: ANNA.hand, roughness: 0.6, metalness: 0.15 }),
  tie: new THREE.MeshStandardMaterial({ color: ANNA.tie, roughness: 0.55 }),
  ink: new THREE.MeshBasicMaterial({ color: ANNA.ink }),
  hull: new THREE.MeshBasicMaterial({ color: ANNA.ink, side: THREE.BackSide }),
  ring: new THREE.MeshBasicMaterial({ color: ANNA.eyeRing }),
  eye: new THREE.MeshPhysicalMaterial({
    color: ANNA.eye,
    emissive: ANNA.eye,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.05,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
  }),
  shine: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }),
};

/** Ink outline: the same shape, back faces only, pushed out by `t` world units. */
function outline(mesh, t = 0.045) {
  const g = mesh.geometry;
  g.computeBoundingBox();
  const s = g.boundingBox.getSize(V(0, 0, 0));
  const hull = new THREE.Mesh(g, MAT.hull);
  hull.scale.set(1 + (2 * t) / Math.max(0.01, s.x), 1 + (2 * t) / Math.max(0.01, s.y), 1 + (2 * t) / Math.max(0.01, s.z));
  hull.raycast = () => {};
  mesh.add(hull);
  return mesh;
}

function solid(geo, mat, x = 0, y = 0, z = 0, ink = 0.045) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (ink) outline(m, ink);
  return m;
}

/** A flat ellipse on the face (eyes, rings), facing +z. */
function disc(rx, ry, mat, z) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat);
  m.scale.set(rx, ry, 1);
  m.position.z = z;
  return m;
}

/** The "BA" monogram on her chest, drawn the way it is on the original art. */
function chestTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.font = '900 170px Georgia, "Times New Roman", serif';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = 10;
  g.strokeStyle = ANNA.ink;
  g.strokeText('B', 30, 200);
  g.fillStyle = ANNA.b;
  g.fillText('B', 30, 200);
  g.strokeText('A', 118, 206);
  g.fillStyle = ANNA.a;
  g.fillText('A', 118, 206);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function bowTie() {
  const s = new THREE.Shape();
  const pts = [
    [-0.34, 0.15],
    [-0.07, 0.05],
    [0.07, 0.05],
    [0.34, 0.15],
    [0.34, -0.15],
    [0.07, -0.05],
    [-0.07, -0.05],
    [-0.34, -0.15],
  ];
  s.moveTo(...pts[0]);
  for (const p of pts.slice(1)) s.lineTo(...p);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
  geo.center();
  const tie = new THREE.Group();
  tie.add(solid(geo, MAT.tie, 0, 0, 0, 0.025));
  tie.add(solid(new RoundedBoxGeometry(0.15, 0.15, 0.13, 2, 0.04), MAT.tie, 0, 0, 0.03, 0.025));
  return tie;
}

/** One arm: shoulder ball, upper arm, elbow, forearm and a chunky black glove. */
function makeArm(side) {
  const shoulder = new THREE.Group();
  shoulder.rotation.order = 'ZXY';
  shoulder.add(solid(new THREE.SphereGeometry(0.17, 20, 14), MAT.grey));
  shoulder.add(solid(new THREE.CylinderGeometry(0.095, 0.095, 0.5, 16), MAT.grey, 0, -0.27, 0));
  const elbow = new THREE.Group();
  elbow.rotation.order = 'ZXY';
  elbow.position.y = -0.52;
  shoulder.add(elbow);
  elbow.add(solid(new THREE.SphereGeometry(0.12, 18, 12), MAT.joint));
  elbow.add(solid(new THREE.CylinderGeometry(0.09, 0.09, 0.44, 16), MAT.grey, 0, -0.24, 0));
  const hand = new THREE.Group();
  hand.position.y = -0.5;
  elbow.add(hand);
  hand.add(solid(new RoundedBoxGeometry(0.2, 0.26, 0.16, 2, 0.06), MAT.hand, 0, -0.08, 0.02, 0.028));
  const thumb = solid(new RoundedBoxGeometry(0.08, 0.15, 0.08, 2, 0.035), MAT.hand, -0.11 * side, -0.02, 0.07, 0.024);
  thumb.rotation.z = 0.5 * side;
  hand.add(thumb);
  return { shoulder, elbow, hand };
}

function makeLeg() {
  const hip = new THREE.Group();
  hip.add(solid(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 16), MAT.grey, 0, -0.2, 0));
  hip.add(solid(new THREE.SphereGeometry(0.13, 16, 12), MAT.joint, 0, -0.44, 0));
  hip.add(solid(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 16), MAT.grey, 0, -0.62, 0));
  hip.add(solid(new RoundedBoxGeometry(0.3, 0.16, 0.46, 2, 0.06), MAT.hand, 0, -0.84, 0.07, 0.028));
  return hip;
}

// Arm poses: [shoulder pitch (− = forward), shoulder roll (outwards), elbow pitch (− = bend forward), elbow roll].
// reach: her arms are telescopic, hands: how large the gloves are, shut: eyes closed, wide: eyes that much bigger.
const POSES = {
  idle: { R: [0.05, 0.16, -0.35, 0], L: [0.05, 0.16, -0.35, 0] },
  wave: { R: [0, 2.45, 0, 0.4], L: [0.05, 0.16, -0.35, 0], wave: true },
  cheer: { R: [0, 2.7, 0, 0], L: [0, 2.7, 0, 0], jump: true },
  point: { R: [-1.45, 0.3, -0.1, 0], L: [0.05, 0.16, -0.35, 0] },
  present: { R: [-0.35, 1.05, -0.9, 0], L: [0.05, 0.16, -0.35, 0] },
  think: { R: [-0.75, -0.15, -2.3, 0], L: [-0.35, -0.05, -1.55, 0] },
  shrug: { R: [0.1, 0.75, -1.5, 0], L: [0.1, 0.75, -1.5, 0] },
  hide: { R: [-2.22, -0.24, -0.38, -0.89], L: [-2.22, -0.24, -0.38, -0.89], reach: 1.3, hands: 1.75, shut: true }, // both hands over her eyes, counting
  fright: { R: [-0.3, 2.1, -0.5, 0.5], L: [-0.3, 2.1, -0.5, 0.5], hands: 1.2, wide: 1.45 }, // (eyes wide open)
};

export function createAnna() {
  const root = new THREE.Group();
  root.name = 'Boten Anna';
  const rig = new THREE.Group(); // bobs and jumps; root stays where the scene put her
  root.add(rig);

  // Legs and torso
  for (const x of [-0.25, 0.25]) {
    const leg = makeLeg();
    leg.position.set(x, 0.92, 0);
    rig.add(leg);
  }
  const torso = solid(new RoundedBoxGeometry(1.0, 0.94, 0.64, 3, 0.07), MAT.grey, 0, 1.38, 0);
  rig.add(torso);
  const chest = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshStandardMaterial({ map: chestTexture(), transparent: true, roughness: 0.6 }));
  chest.position.set(0, 1.34, 0.325);
  rig.add(chest);
  rig.add(solid(new THREE.CylinderGeometry(0.13, 0.15, 0.14, 16), MAT.joint, 0, 1.88, 0, 0.02));
  const tie = bowTie();
  tie.position.set(0, 1.83, 0.33);
  rig.add(tie);

  // Arms
  const arms = {};
  for (const [k, side] of [
    ['R', 1],
    ['L', -1],
  ]) {
    const a = makeArm(side);
    a.shoulder.position.set(0.62 * side, 1.66, 0);
    a.side = side;
    rig.add(a.shoulder);
    arms[k] = a;
  }

  // Head: the big box with the face
  const neck = new THREE.Group();
  neck.position.y = 1.9;
  rig.add(neck);
  const head = new THREE.Group();
  neck.add(head);
  head.add(solid(new RoundedBoxGeometry(1.36, 1.24, 1.0, 3, 0.06), MAT.grey, 0, 0.64, 0, 0.06));
  const face = new THREE.Group();
  face.position.set(0, 0.64, 0.5);
  head.add(face);

  const eyes = [];
  for (const x of [-0.29, 0.29]) {
    const eye = new THREE.Group();
    eye.position.set(x, 0.2, 0);
    eye.add(disc(0.275, 0.36, MAT.ink, 0.004));
    eye.add(disc(0.245, 0.33, MAT.ring, 0.008));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), MAT.eye);
    ball.scale.set(0.22, 0.305, 0.07);
    ball.position.z = 0.008;
    eye.add(ball);
    const shine = disc(0.045, 0.07, MAT.shine, 0.085);
    shine.position.set(-0.08, 0.14, 0.085);
    shine.rotation.z = 0.3;
    eye.add(shine);
    face.add(eye);
    eyes.push(eye);
  }

  // Mouth: a black grille with two rows of keys that light up when she speaks
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.34), MAT.ink);
  mouth.position.set(0, -0.3, 0.005);
  face.add(mouth);
  const COLS = 13;
  const keys = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.052, 0.1), new THREE.MeshBasicMaterial({ color: '#ffffff' }), COLS * 2);
  const lit = new THREE.Color(ANNA.teeth);
  const dim = new THREE.Color('#3a3a40');
  const m4 = new THREE.Matrix4();
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < COLS; c++) {
      m4.makeTranslation((c - (COLS - 1) / 2) * 0.068, r ? -0.36 : -0.24, 0.01);
      keys.setMatrixAt(r * COLS + c, m4);
      keys.setColorAt(r * COLS + c, lit);
    }
  face.add(keys);

  const st = {
    pose: 'idle',
    poseUntil: 0,
    talk: 0,
    blinkIn: 2 + Math.random() * 3,
    blink: 0,
    look: null,
    phase: Math.random() * 10,
    t: 0,
    level: new Array(COLS).fill(2),
  };
  const cur = { R: [...POSES.idle.R], L: [...POSES.idle.L] };
  let reach = 1;
  let hands = 1;
  const tmp = V(0, 0, 0);

  // worlds can dress her up (a party hat on New Year's Eve)
  root.userData.anna = true; // (the model sets dress her for their light: see model/stage.js)
  root.userData.head = head;
  root.userData.tick = (dt, t) => {
    st.t += dt;
    const time = t + st.phase;
    if (st.poseUntil && st.t > st.poseUntil) {
      st.pose = 'idle';
      st.poseUntil = 0;
    }
    const P = POSES[st.pose] || POSES.idle;
    const k = 1 - Math.exp(-dt * 9);
    reach += ((P.reach || 1) - reach) * k;
    hands += ((P.hands || 1) - hands) * k;
    for (const side of ['R', 'L']) {
      const a = arms[side];
      const c = cur[side];
      a.shoulder.scale.setScalar(reach);
      a.hand.scale.setScalar(hands);
      P[side].forEach((v, i) => (c[i] += (v - c[i]) * k));
      const swing = st.pose === 'idle' ? Math.sin(time * 1.6 + (side === 'R' ? 0 : Math.PI)) * 0.06 : 0;
      a.shoulder.rotation.set(c[0] + swing, 0, c[1] * a.side);
      const wave = P.wave && side === 'R' ? Math.sin(time * 9) * 0.42 : 0;
      a.elbow.rotation.set(c[2], 0, (c[3] + wave) * a.side);
    }
    // Body: a gentle idle bob, hops when cheering
    const hop = P.jump ? Math.abs(Math.sin(time * 6.5)) * 0.32 : 0;
    rig.position.y = Math.sin(time * 2.2) * 0.025 + hop;
    rig.rotation.z = P.jump ? Math.sin(time * 6.5) * 0.05 : 0;

    // Head: look at a target, tilt, nod while talking
    let yaw = Math.sin(time * 0.7) * 0.12;
    if (st.look) {
      root.worldToLocal(tmp.copy(st.look));
      yaw = THREE.MathUtils.clamp(Math.atan2(tmp.x, tmp.z), -0.9, 0.9);
    }
    head.rotation.y += (yaw - head.rotation.y) * (1 - Math.exp(-dt * 5));
    head.rotation.z = Math.sin(time * 0.9) * 0.05 + (st.pose === 'think' ? 0.18 : 0);
    head.rotation.x = st.talk > 0 ? Math.sin(time * 11) * 0.035 : 0;

    // Blink: the eyes squash shut for a moment
    st.blinkIn -= dt;
    if (st.blinkIn <= 0) {
      st.blink = 0.14;
      st.blinkIn = 2.4 + Math.random() * 3.5;
    }
    st.blink = Math.max(0, st.blink - dt);
    const open = st.blink > 0 || P.shut ? 0.12 : 1;
    for (const e of eyes) {
      e.scale.x += ((P.wide || 1) - e.scale.x) * Math.min(1, dt * 20);
      e.scale.y += (open * (P.wide || 1) - e.scale.y) * Math.min(1, dt * 30);
    }

    // Mouth: a level meter while talking, all keys lit at rest
    if (st.talk > 0) {
      st.talk -= dt;
      if (Math.random() < dt * 22)
        for (let c = 0; c < COLS; c++) {
          const mid = 1 - Math.abs(c - (COLS - 1) / 2) / COLS;
          st.level[c] = Math.min(2, Math.floor(Math.random() * 2.2 + mid * 1.4));
        }
    } else st.level.fill(2);
    for (let c = 0; c < COLS; c++) {
      keys.setColorAt(c, st.level[c] >= 2 ? lit : dim);
      keys.setColorAt(COLS + c, st.level[c] >= 1 ? lit : dim);
    }
    keys.instanceColor.needsUpdate = true;
  };

  root.userData.pose = (name, seconds = 0) => {
    st.pose = POSES[name] ? name : 'idle';
    st.poseUntil = seconds ? st.t + seconds : 0;
  };
  root.userData.talk = (seconds = 2) => (st.talk = Math.max(st.talk, seconds));
  root.userData.look = (target) => (st.look = target ? target.clone() : null);
  root.userData.cheer = (seconds = 2) => root.userData.pose('cheer', seconds);
  root.traverse((o) => {
    if (o.isMesh && o.material !== MAT.hull) o.receiveShadow = false;
  });
  return root;
}
