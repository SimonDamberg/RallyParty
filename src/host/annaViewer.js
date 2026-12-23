import * as THREE from 'three';
import { Engine, addSunLights } from './engine.js';
import { createAnna } from './world/anna.js';
import { annaSvg } from '../shared/annaSvg.js';
import { palette } from '../shared/palette.js';

const POSES = ['wave', 'idle', 'cheer', 'point', 'present', 'think', 'shrug'];

/** ?anna: a turntable for the 3D race director, plus her 2D poses. */
export function startAnnaViewer(app, params) {
  app.innerHTML = `
    <div class="anna-viewer">
      <div class="av-stage"></div>
      <div class="av-side">
        <h1>Boten Anna <small>race director</small></h1>
        <div class="av-buttons">${POSES.map((p) => `<button class="btn ghost" data-pose="${p}">${p}</button>`).join('')}
          <button class="btn gold" data-talk>talk</button></div>
        <div class="av-gallery">${POSES.map((p) => `<figure>${annaSvg({ pose: p, width: 120 })}<figcaption>${p}</figcaption></figure>`).join('')}
          <figure>${annaSvg({ head: true, width: 90, talking: true })}<figcaption>head</figcaption></figure></div>
      </div>
    </div>`;
  const engine = new Engine(app.querySelector('.av-stage'));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(palette.carbon[900]);
  scene.userData.post = { toneMapping: 'neutral', bloom: 0, exposure: 1, version: 1 };
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
  const lights = addSunLights(scene, { size: 6 });
  lights.sun.position.set(4, 10, 8);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3.2, 64), new THREE.MeshStandardMaterial({ color: palette.carbon[700], roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const anna = createAnna();
  scene.add(anna);
  const spin = !params.has('still');
  const yaw = Number(params.get('yaw') || 0);
  anna.rotation.y = yaw;
  if (params.get('cam') === 'face') {
    camera.position.set(0, 2.7, 3.6);
    camera.lookAt(0, 2.35, 0);
  } else {
    camera.position.set(0, 2.1, 7.4);
    camera.lookAt(0, 1.65, 0);
  }
  engine.setView(scene, camera);
  engine.onUpdate((dt, t) => {
    anna.userData.tick(dt, t);
    if (spin) anna.rotation.y = yaw + Math.sin(t * 0.5) * 0.6;
  });
  anna.userData.pose(params.get('pose') || 'wave');
  app.querySelectorAll('[data-pose]').forEach((b) => (b.onclick = () => anna.userData.pose(b.dataset.pose)));
  app.querySelector('[data-talk]').onclick = () => anna.userData.talk(2.5);
  window.__anna = anna;
}
