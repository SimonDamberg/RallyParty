import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const params = new URLSearchParams(location.search);
/** ?fx=low turns off post-processing and lowers shadow quality for weaker machines. */
export const LOW_FX = params.get('fx') === 'low';

export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  back: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};

/**
 * Owns the WebGL renderer and the frame loop. Game code registers per-frame
 * updaters and awaits tweens / waits measured in *game* time, so the whole
 * game can be sped up with ?speed=N (handy for testing).
 */
export class Engine {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: LOW_FX, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW_FX ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    container.appendChild(this.renderer.domElement);

    // Image-based lighting so paint, chrome and gold get real reflections.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);

    if (!LOW_FX) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.45, 0.97);
      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }

    this.updaters = new Set();
    this.time = 0;
    this.timeScale = Number(params.get('speed')) || 1;
    this._last = performance.now();

    this._resize = () => this.resize();
    window.addEventListener('resize', this._resize);
    this.resize();
    this.renderer.setAnimationLoop(() => this._frame());
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setView(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    if (!scene.environment) {
      scene.environment = this.envMap;
      if (scene.userData.envIntensity == null) scene.environmentIntensity = 0.55;
      else scene.environmentIntensity = scene.userData.envIntensity;
    }
    if (this.renderPass) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
    }
    this.resize();
  }

  /** Register fn(dt, time). Returns an unsubscribe function. */
  onUpdate(fn) {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  _frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this._last) / 1000) * this.timeScale;
    this._last = now;
    this.time += dt;
    for (const fn of [...this.updaters]) fn(dt, this.time);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Animate over `duration` seconds of game time; resolves when finished. */
  tween(duration, update, easing = ease.inOut) {
    return new Promise((resolve) => {
      let t = 0;
      update(0);
      const off = this.onUpdate((dt) => {
        t += dt;
        const k = Math.min(1, t / duration);
        update(easing(k));
        if (k >= 1) {
          off();
          resolve();
        }
      });
    });
  }

  /** Wait `seconds` of game time. */
  wait(seconds) {
    return new Promise((resolve) => {
      let t = 0;
      const off = this.onUpdate((dt) => {
        t += dt;
        if (t >= seconds) {
          off();
          resolve();
        }
      });
    });
  }
}

/** Standard sunny lighting rig used by the board and most minigames. */
export function addSunLights(scene, { size = 40, target = new THREE.Vector3(), warm = '#fff1dc' } = {}) {
  const hemi = new THREE.HemisphereLight('#cfe6ff', '#4b5a33', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(warm, 2.6);
  sun.position.set(target.x + 24, 42, target.z + 18);
  sun.target.position.copy(target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(LOW_FX ? 1024 : 2048, LOW_FX ? 1024 : 2048);
  const c = sun.shadow.camera;
  c.left = -size;
  c.right = size;
  c.top = size;
  c.bottom = -size;
  c.near = 1;
  c.far = 140;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  return { hemi, sun };
}

/**
 * Gradient sky dome with a soft sun glow. Sets matching fog.
 * Colors default to a warm late-afternoon race day.
 */
export function addSky(
  scene,
  { top = '#3f7fd1', horizon = '#ffd7b0', bottom = '#e9c9a5', sunDir = new THREE.Vector3(0.5, 0.35, -0.8), fog = [80, 260], radius = 300 } = {},
) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(top) },
      horizon: { value: new THREE.Color(horizon) },
      bottom: { value: new THREE.Color(bottom) },
      sunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; varying vec3 vDir;
      void main(){
        float h = vDir.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 0.55, h), 0.8)) : mix(horizon, bottom, smoothstep(0.0, -0.2, h));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.85, 0.6) * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  dome.renderOrder = -1;
  scene.add(dome);
  scene.background = new THREE.Color(horizon);
  if (fog) scene.fog = new THREE.Fog(horizon, fog[0], fog[1]);
  return dome;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
