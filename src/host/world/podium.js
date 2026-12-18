import * as THREE from 'three';
import { makeScene } from '../minigames/common.js';
import { createCharacter } from './character.js';

const SLOT_X = [0, -2.4, 2.4, -4.8, 4.8, 7.2];
const HEIGHTS = [2.0, 1.4, 0.9, 0.45, 0.45, 0.45];
const COLORS = ['#ff4d5e', '#3d8bff', '#35c96a', '#ffc93c', '#a066ff', '#ff8a3d', '#ff6fcf', '#2ed3c6'];

/** Victory stage: podium blocks, the characters on top, and falling confetti. */
export function createPodium(engine, rows) {
  const { scene, camera, lights } = makeScene({ sky: '#2b1d5c', fog: false, shadowSize: 12 });
  lights.hemi.intensity = 0.9;
  const spot = new THREE.SpotLight('#fff3c4', 400, 40, 0.45, 0.6);
  spot.position.set(0, 14, 6);
  spot.target.position.set(0, 1, 0);
  spot.castShadow = true;
  scene.add(spot, spot.target);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), new THREE.MeshStandardMaterial({ color: '#4a2d8f' }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const blockMats = [
    new THREE.MeshStandardMaterial({ color: '#ffd23f' }),
    new THREE.MeshStandardMaterial({ color: '#d9e1ea' }),
    new THREE.MeshStandardMaterial({ color: '#e09a5b' }),
    new THREE.MeshStandardMaterial({ color: '#8a7bb8' }),
  ];
  const chars = [];
  rows.forEach((r, i) => {
    const x = SLOT_X[i] ?? i * 2.4;
    const h = HEIGHTS[Math.min(r.place, HEIGHTS.length - 1)];
    const block = new THREE.Mesh(new THREE.BoxGeometry(2.1, h, 2.1), blockMats[Math.min(r.place, 3)]);
    block.position.set(x, h / 2, 0);
    block.castShadow = block.receiveShadow = true;
    scene.add(block);
    const label = makeNumber(r.place + 1);
    label.position.set(x, h / 2, 1.06);
    label.scale.setScalar(Math.min(1, h));
    scene.add(label);
    const mesh = createCharacter(r.player, { label: true, labelScale: 1.1 });
    mesh.position.set(x, h, 0);
    mesh.scale.setScalar(1.3);
    scene.add(mesh);
    r.place === 0 ? mesh.userData.cheer(1e6) : mesh.userData.sad(3);
    chars.push(mesh);
  });

  // Confetti
  const COUNT = 400;
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.15, 0.25),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    COUNT,
  );
  const parts = [];
  const color = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    parts.push({
      p: new THREE.Vector3((Math.random() - 0.5) * 18, Math.random() * 14, (Math.random() - 0.5) * 8),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
      s: 0.5 + Math.random(),
      w: (Math.random() - 0.5) * 6,
    });
    confetti.setColorAt(i, color.set(COLORS[i % COLORS.length]));
  }
  scene.add(confetti);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);

  const n = rows.length;
  camera.position.set(0, 4.5, 9 + n * 0.8);
  camera.lookAt(0, 2, 0);

  const off = engine.onUpdate((dt, t) => {
    for (const c of chars) c.userData.tick(dt, t);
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
    camera.position.x = Math.sin(t * 0.3) * 1.5;
    camera.lookAt(0, 2, 0);
  });

  return { scene, camera, dispose: off };
}

function makeNumber(n) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.font = '900 96px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return mesh;
}
