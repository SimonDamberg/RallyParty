import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { preloadVehicles } from '../../world/vehicles.js';
import { STYLES, styleById } from './kits.js';
import { buildDiorama } from './diorama.js';
import { skyTexture } from '../../world/clay/toolkit.js';

const VIEWS = ['world', 'board', 'close'];

/**
 * ?styles: five art-direction proposals rendered on the same little world.
 *   ?styles=gummy&view=board   pick a style and camera
 *   &clean                     hide the UI (for screenshots)
 */
export async function startStyleLab(app, params) {
  document.body.className = 'host-mode';
  const css = document.createElement('style');
  css.textContent = `
    .style-lab{position:fixed;inset:0;background:#000}
    .style-lab canvas{display:block;width:100%;height:100%}
    .sl-ui{position:absolute;left:16px;right:16px;bottom:16px;display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;pointer-events:none}
    .sl-ui>*{pointer-events:auto}
    .sl-title{flex:1 1 100%;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.45);font:600 15px system-ui,sans-serif;max-width:720px}
    .sl-title b{display:block;font-size:26px}
    .sl-ui .btn{padding:8px 12px;font-size:14px}
    .sl-ui .btn.on{background:#830017;color:#fff;border-color:#830017}`;
  document.head.appendChild(css);
  app.innerHTML = `
    <div class="style-lab">
      <canvas></canvas>
      <div class="sl-ui">
        <div class="sl-title"><b></b><span></span></div>
        ${STYLES.map((s, i) => `<button class="btn ghost" data-style="${s.id}">${i + 1}. ${s.name}</button>`).join('')}
        <span style="width:16px"></span>
        ${VIEWS.map((v) => `<button class="btn ghost" data-view="${v}">${v}</button>`).join('')}
      </div>
    </div>`;
  const ui = app.querySelector('.sl-ui');
  if (params.has('clean')) ui.style.display = 'none';
  const canvas = app.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 800);
  await preloadVehicles();

  const scenes = new Map();
  function sceneFor(K) {
    if (scenes.has(K.id)) return scenes.get(K.id);
    const scene = new THREE.Scene();
    scene.background = skyTexture(K.sky, K.skyExtra);
    if (K.env) {
      scene.environment = env;
      scene.environmentIntensity = K.env;
    }
    scene.add(new THREE.HemisphereLight(...K.hemi));
    const sun = new THREE.DirectionalLight(K.sun[0], K.sun[1]);
    sun.position.set(...K.sunDir).normalize().multiplyScalar(80);
    sun.castShadow = true;
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -48;
    sc.right = sc.top = 48;
    sc.near = 1;
    sc.far = 200;
    sun.shadow.mapSize.set(3072, 3072);
    sun.shadow.radius = K.shadowRadius;
    sun.shadow.intensity = K.shadowIntensity;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    const dio = buildDiorama(K);
    scene.add(dio.root);
    const entry = { scene, dio, K };
    scenes.set(K.id, entry);
    return entry;
  }

  let cur = null;
  let view = VIEWS.includes(params.get('view')) ? params.get('view') : 'world';
  function setCamera() {
    const v = cur.dio.views[view];
    camera.fov = v.fov;
    camera.position.set(...v.pos);
    camera.lookAt(...v.look);
    camera.updateProjectionMatrix();
  }
  function show(id, v = view) {
    view = v;
    cur = sceneFor(styleById(id));
    renderer.toneMappingExposure = cur.K.exposure;
    setCamera();
    ui.querySelector('.sl-title b').textContent = `${STYLES.indexOf(cur.K) + 1}. ${cur.K.name}`;
    ui.querySelector('.sl-title span').textContent = cur.K.blurb;
    ui.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('on', b.dataset.style === cur.K.id));
    ui.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  }
  ui.querySelectorAll('[data-style]').forEach((b) => (b.onclick = () => show(b.dataset.style)));
  ui.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => show(cur.K.id, b.dataset.view)));
  addEventListener('keydown', (e) => {
    const i = Number(e.key) - 1;
    if (STYLES[i]) show(STYLES[i].id);
    if (e.key === 'v') show(cur.K.id, VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]);
  });

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  show(params.get('styles') || STYLES[0].id);
  resize();

  const clock = new THREE.Clock();
  let t = 0;
  let frames = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;
    cur.dio.update(dt, t);
    renderer.render(cur.scene, camera);
    frames++;
  });
  const waitFrames = (n) =>
    new Promise((res) => {
      const target = frames + n;
      const tick = () => (frames >= target ? res(true) : requestAnimationFrame(tick));
      tick();
    });
  window.__styles = {
    ids: STYLES.map((s) => s.id),
    get current() {
      return cur;
    },
    async show(id, v) {
      show(id, v);
      await waitFrames(3);
      return true;
    },
  };
}
