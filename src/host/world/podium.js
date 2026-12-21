import * as THREE from 'three';
import { makeScene } from '../minigames/common.js';
import { createCar } from './car.js';
import { palette } from '../../shared/palette.js';
import { bannerTexture, glowTexture } from './textures.js';

const SLOT_X = [0, -3.2, 3.2, -6.4, 6.4, 9.6];
const HEIGHTS = [1.8, 1.25, 0.8, 0.35, 0.35, 0.35];
const CONFETTI = [palette.brand[600], palette.brand[400], palette.gold[400], palette.gold[300], palette.ivory, '#ffffff'];

/**
 * Championship podium: stepped blocks, the cars on top, spotlights and ticker-tape.
 * Pass `anna` (the race director) to have her present the champion beside the steps.
 */
export function createPodium(engine, rows, { anna = null } = {}) {
  const { scene, camera, lights } = makeScene({ sky: palette.carbon[950], fog: false, shadowSize: 14 });
  scene.userData.envIntensity = 0.45;
  lights.hemi.intensity = 0.35;
  lights.sun.intensity = 0.9;

  for (const [x, c] of [
    [-6, '#ffe7c4'],
    [0, '#fff3dc'],
    [6, '#ffe7c4'],
  ]) {
    const spot = new THREE.SpotLight(c, x === 0 ? 520 : 260, 40, 0.42, 0.55);
    spot.position.set(x, 15, 7);
    spot.target.position.set(x * 0.4, 1, 0);
    spot.castShadow = x === 0;
    scene.add(spot, spot.target);
  }

  // Glossy stage floor and a burgundy backdrop.
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(18, 64),
    new THREE.MeshPhysicalMaterial({ color: palette.carbon[800], roughness: 0.35, clearcoat: 0.6 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(10.6, 11, 80),
    new THREE.MeshBasicMaterial({ color: palette.gold[500] }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  scene.add(ring);

  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 12),
    new THREE.MeshStandardMaterial({ color: palette.brand[700], roughness: 0.8 }),
  );
  back.position.set(0, 6, -6);
  scene.add(back);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 1.75),
    new THREE.MeshBasicMaterial({
      map: bannerTexture('CHAMPIONSHIP PODIUM', { bg: palette.carbon[900], fg: palette.ivory, accent: palette.gold[400] }),
    }),
  );
  sign.position.set(0, 7.6, -5.95);
  scene.add(sign);
  // Vertical light strips on the backdrop
  const stripMat = new THREE.MeshBasicMaterial({ color: palette.brand[300] });
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 9), stripMat);
    s.position.set(i * 4.2, 4.5, -5.97);
    scene.add(s);
  }

  const stepMat = (c, metal = 0.2) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, metalness: metal, clearcoat: 0.8 });
  const blockMats = [stepMat(palette.gold[400], 0.6), stepMat('#c9ced6', 0.6), stepMat('#c27a3e', 0.5), stepMat(palette.carbon[600])];

  const cars = [];
  rows.forEach((r, i) => {
    const x = SLOT_X[i] ?? i * 3.2;
    const h = HEIGHTS[Math.min(r.place, HEIGHTS.length - 1)];
    const block = new THREE.Mesh(new THREE.BoxGeometry(2.9, h, 2.9), blockMats[Math.min(r.place, 3)]);
    block.position.set(x, h / 2, 0);
    block.castShadow = block.receiveShadow = true;
    scene.add(block);
    const label = makeNumber(r.place + 1);
    label.position.set(x, h / 2, 1.46);
    label.scale.setScalar(Math.min(1, h * 1.1));
    scene.add(label);
    const mesh = createCar(r.player, { label: true, labelScale: 1.1 });
    mesh.position.set(x, h, 0);
    mesh.rotation.y = 0.55 * (x === 0 ? 1 : -Math.sign(x));
    scene.add(mesh);
    r.place === 0 ? mesh.userData.cheer(1e6) : r.place > 2 ? mesh.userData.sad(3) : null;
    cars.push(mesh);
  });

  // Winner glow
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color: palette.gold[300], transparent: true, opacity: 0.5, depthWrite: false }),
  );
  glow.scale.set(7, 7, 1);
  glow.position.set(0, HEIGHTS[0] + 1, -0.8);
  scene.add(glow);

  // Ticker-tape
  const COUNT = 500;
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.14, 0.28),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    COUNT,
  );
  const parts = [];
  const color = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    parts.push({
      p: new THREE.Vector3((Math.random() - 0.5) * 22, Math.random() * 14, (Math.random() - 0.5) * 9),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
      s: 0.5 + Math.random(),
      w: (Math.random() - 0.5) * 6,
    });
    confetti.setColorAt(i, color.set(CONFETTI[i % CONFETTI.length]));
  }
  scene.add(confetti);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);

  const n = rows.length;
  const dist = 11.5 + Math.max(0, n - 3) * 1.6;

  // Anna stands beside the steps on whichever side has more room, turned to the cameras.
  if (anna) {
    const used = rows.map((_, i) => SLOT_X[i] ?? i * 3.2);
    const right = Math.max(...used);
    const left = Math.min(...used);
    const x = right <= -left ? right + 2.6 : left - 2.6;
    anna.position.set(x, 0, -0.3);
    anna.rotation.set(0, Math.atan2(-x * 0.6, dist), 0);
    anna.scale.setScalar(0.85);
    anna.visible = true;
    anna.userData.look(new THREE.Vector3(0, HEIGHTS[0] + 1, 0));
    anna.userData.pose('present', 5);
    scene.add(anna);
  }
  camera.position.set(0, 4.6, dist);
  camera.lookAt(0, 2.4, 0);
  // closeUp(): the camera frames the top three and the picture slides aside for a panel.
  let close = 0;
  let closeTo = 0;
  let shiftTo = 0;
  let closeDist = dist;

  const off = engine.onUpdate((dt, t) => {
    for (const c of cars) c.userData.tick(dt, t);
    anna?.userData.tick(dt, t);
    parts.forEach((c, i) => {
      c.p.y -= dt * 1.6 * c.s;
      c.p.x += Math.sin(t * 2 + i) * dt * 0.6;
      c.r.x += dt * c.w;
      c.r.y += dt * c.w * 0.7;
      if (c.p.y < 0) c.p.y = 14;
      m.compose(c.p, q.setFromEuler(c.r), one);
      confetti.setMatrixAt(i, m);
    });
    confetti.instanceMatrix.needsUpdate = true;
    glow.material.opacity = 0.4 + Math.sin(t * 3) * 0.1;
    close += (closeTo - close) * Math.min(1, dt * 1.8);
    const k = close * close * (3 - 2 * close);
    camera.position.set(Math.sin(t * 0.3) * THREE.MathUtils.lerp(1.8, 0.5, k), 4.6, THREE.MathUtils.lerp(dist, closeDist, k));
    camera.lookAt(0, 2.4, 0);
    if (closeTo) engine.setShift(shiftTo * k);
  });

  return {
    scene,
    camera,
    /**
     * Frame the top three in the part of the screen a panel leaves free: `shift` is how far
     * off centre (a share of the screen width), `aspect` the free part's width over its height.
     */
    closeUp(shift = 0, aspect = camera.aspect) {
      closeTo = 1;
      shiftTo = shift;
      // The top three and their cars are about 12.5 m wide; the camera sees 0.83 m of height
      // per metre away (a 45° field of view). In a narrow free part it backs off to fit them.
      closeDist = Math.max(9.4, 12.5 / (0.83 * aspect));
    },
    dispose() {
      off();
      engine.setShift(0);
    },
  };
}

function makeNumber(n) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = n === 1 ? palette.carbon[900] : '#ffffff';
  g.font = "italic 800 92px Saira, system-ui, sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
}
