import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LensPass } from './lens.js';

const params = new URLSearchParams(location.search);

/** Post-processing defaults; a scene can override any of them in scene.userData.post. */
const DEFAULT_POST = {
  exposure: 0.92,
  bloom: 0.22,
  bloomRadius: 0.45,
  bloomThreshold: 0.97,
  saturation: 1,
  contrast: 1,
  vignette: 0,
  warmth: 0,
  grain: 0, // fine noise, like film
  paper: 0, // the tooth and flecks of printed paper
  dof: null, // a lens with shallow focus (see lens.js)
  toneMapping: 'aces', // 'aces' (filmic), 'agx' (softer), 'neutral' (keeps bright cartoon colours as they are) or 'none'
};
const TONE = { aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping, none: THREE.NoToneMapping };

/** Final colour grade, applied to the display-ready image. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 1 },
    contrast: { value: 1 },
    vignette: { value: 0 },
    warmth: { value: 0 },
    grain: { value: 0 },
    paper: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float saturation, contrast, vignette, warmth, grain, paper; varying vec2 vUv;
    float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation);
      col = (col - 0.5) * contrast + 0.5;
      col *= vec3(1.0 + warmth * 0.07, 1.0 + warmth * 0.01, 1.0 - warmth * 0.07);
      vec2 d = vUv - 0.5;
      col *= 1.0 - vignette * smoothstep(0.15, 0.75, dot(d, d) * 2.0);
      if (grain > 0.0) col += (h12(gl_FragCoord.xy) - 0.5) * grain * (0.6 + 0.4 * (1.0 - l));
      if (paper > 0.0) {
        // ink takes a little unevenly to the tooth of the paper
        vec2 q = gl_FragCoord.xy;
        float tooth = vn(q * 0.55) * 0.5 + vn(q * vec2(0.21, 0.27) + 9.0) * 0.3 + h12(q) * 0.2;
        col *= 1.0 + (tooth - 0.5) * 0.32 * paper;
        col += smoothstep(0.86, 0.97, vn(q * 0.33 + 40.0)) * 0.1 * paper;
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};
/** ?fx=low turns off post-processing and lowers shadow quality for weaker machines. */
export const LOW_FX = params.get('fx') === 'low';
/**
 * The 3D view is drawn at no more than about 1440p (a 4K TV or a big Retina screen gets a
 * slightly softer picture, scaled up; the 2D overlay stays sharp), and more simply, a step at
 * a time, while frames come too slowly (see adapt()). ?fixedres turns that off.
 */
const MAX_PIXELS = 2560 * 1440;
const ADAPTIVE = params.has('adapt') || (!params.has('fixedres') && !navigator.webdriver);
/** The steps past fewer pixels: 1 no lens blur, 2 coarser edges and lazier shadows, 3 fewer pixels again. */
const LIGHTEST = 3;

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
    this.maxRatio = Math.min(window.devicePixelRatio || 1, LOW_FX ? 1.5 : 2);
    this.quality = 1; // lowered while the frame rate is poor (see adapt()),
    this.light = 0; // …and what is left out once that isn't enough (see setLight())
    this.shift = 0; // the picture's sideways shift, as a share of the screen width (see setShift())
    this._frameMs = this._screenMs = 16.7;
    this._slowMs = this._fastMs = this._hitches = 0;
    this._upAfterMs = 6000;
    this._probe = null;
    this._probedAt = -Infinity;
    this.renderer.setPixelRatio(this.maxRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    container.appendChild(this.renderer.domElement);

    // Image-based lighting so paint, chrome and gold get real reflections.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this._rooms = new Map(); // baked surroundings that scenes share (see applyPost)

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);

    if (!LOW_FX) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.45, 0.97);
      this.grade = new ShaderPass(GradeShader);
      this.lens = new LensPass();
      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.lens);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      this.composer.addPass(this.grade);
    }
    this._pmrem = pmrem;

    this.updaters = new Set();
    // Something in a frame went wrong (see trouble()): the game may want to know.
    this._fails = new WeakMap();
    this.onTrouble = null;
    this.time = 0;
    this.timeScale = Number(params.get('speed')) || 1;
    this._last = performance.now();
    // While paused, game time stands still: no updater runs, so every wait, tween and
    // minigame freezes where it is, and the frozen picture keeps being drawn.
    this.paused = false;
    this._pausedMs = 0;
    this._pausedAt = 0;

    this._resize = () => this.resize();
    window.addEventListener('resize', this._resize);
    this.resize();
    this.renderer.setAnimationLoop(() => this._frame());
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const ratio = this.pixelRatio(w, h);
    if (ratio !== this.renderer.getPixelRatio()) {
      this.renderer.setPixelRatio(ratio);
      this.composer?.setPixelRatio(ratio);
    }
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.updateCamera();
    this._redraw = true;
  }

  /** Device pixels per CSS pixel for the 3D view: within the pixel budget, times the adaptive quality. */
  pixelRatio(w, h) {
    const budget = Math.min(this.maxRatio, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
    const floor = Math.min(budget, Math.min(1, this.maxRatio) * (this.light >= LIGHTEST ? 0.6 : 0.8));
    return Math.round(Math.max(floor, budget * this.quality) * 100) / 100;
  }

  /** The camera's aspect, and its sideways shift (a view offset, so the perspective doesn't change). */
  updateCamera() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const cam = this.camera;
    const s = Math.round(Math.abs(this.shift) * w);
    if (s && cam.isPerspectiveCamera) {
      cam.aspect = (w + 2 * s) / h;
      cam.setViewOffset(w + 2 * s, h, this.shift < 0 ? 2 * s : 0, 0, w, h);
    } else {
      cam.aspect = w / h;
      if (cam.view) cam.clearViewOffset();
    }
    // On a narrow screen (the demo on a phone) a set that needs its width gets a smaller picture, not a
    // cropped one. It sits a little low in the room that leaves, under the strips at the top.
    if (cam.userData.wide) {
      cam.zoom = Math.min(1, cam.aspect / cam.userData.wide);
      const down = Math.round((1 - cam.zoom) * 0.3 * h);
      if (down) cam.setViewOffset(w, h, 0, -down, w, h);
    }
    cam.updateProjectionMatrix();
  }

  /**
   * Shift the picture sideways by `k` of the screen width (negative: to the left), e.g. to
   * keep the podium in view beside a panel. Cheap enough to animate.
   */
  setShift(k) {
    if (Math.abs(k - this.shift) < 0.0005) return;
    this.shift = k;
    this.updateCamera();
  }

  /** Watch the frame time: draw less while it is slow, more again once it is smooth. */
  adapt(ms) {
    if (document.hidden) return;
    // a hitch (shaders compiling, a busy tab) says nothing; one after another do
    this._hitches = ms > 250 ? this._hitches + 1 : 0;
    if (this._hitches && this._hitches < 6) return;
    if (this._probe) return this.probed(ms);
    this._frameMs += (Math.min(ms, 400) - this._frameMs) * 0.05;
    if (this._frameMs > Math.max(24, this._screenMs * 1.4)) {
      // Under about 40 frames a second for a few seconds: a step down.
      if ((this._slowMs += ms) > 2500) {
        this._slowMs = 0;
        if (performance.now() - this._probedAt > 60000) this._probe = [];
        else this.stepDown();
      }
    } else this._slowMs = 0;
    if (this._frameMs < Math.max(17.5, this._screenMs * 1.06) && (this.quality < 1 || this.light)) {
      // As smooth as this screen can show it for a while: a step back up.
      if ((this._fastMs += ms) > this._upAfterMs * 2) {
        this._fastMs = 0;
        if (this.light) this.setLight(this.light - 1);
        else this.quality = Math.min(1, this.quality / 0.85);
        this.resize();
      }
    } else this._fastMs = 0;
  }

  /**
   * Is it the computer that is slow, or the screen? Many a TV shows only 30 pictures a second, and so
   * does a laptop that saves its battery: drawing less wouldn't make those any smoother. So, before
   * anything is left out, nothing is drawn for a few frames, to see how fast they come then.
   */
  probed(ms) {
    if (this._probe.push(ms) < 14) return;
    const calm = this._probe.slice(5).sort((a, b) => a - b);
    this._screenMs = Math.min(50, calm[calm.length >> 1]);
    this._frameMs = this._screenMs;
    this._probe = null;
    this._probedAt = performance.now();
  }

  /** Draw less: fewer pixels first, then (at as few as we like to show) without one nicety after the other. */
  stepDown() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const before = this.pixelRatio(w, h);
    const was = this.quality;
    this.quality = Math.max(0.3, was * 0.85);
    if (this.pixelRatio(w, h) >= before) {
      this.quality = was;
      if (this.light >= LIGHTEST) return;
      this.setLight(this.light + 1);
    }
    this._frameMs = this._screenMs;
    this._upAfterMs = Math.min(300000, this._upAfterMs * 2); // don't see-saw
    this.resize();
  }

  /** Leave out what a slow computer can do without (see LIGHTEST). */
  setLight(n) {
    this.light = n;
    const samples = n >= 2 ? 2 : 4;
    for (const rt of this.composer ? [this.composer.renderTarget1, this.composer.renderTarget2] : []) {
      if (rt.samples === samples) continue;
      rt.samples = samples;
      rt.dispose();
    }
    this.renderer.shadowMap.autoUpdate = n < 2;
    this.renderer.shadowMap.needsUpdate = true;
    this._postVersion = -1;
  }

  setView(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.shift = 0;
    this._slowMs = this._fastMs = 0;
    this._postVersion = -1;
    this.renderer.shadowMap.needsUpdate = true;
    this.applyPost();
    if (!scene.environment && !scene.userData.envScene) {
      scene.environment = this.envMap;
      if (scene.userData.envIntensity == null) scene.environmentIntensity = 0.55;
      else scene.environmentIntensity = scene.userData.envIntensity;
    }
    if (this.renderPass) {
      this.renderPass.scene = this.lens.scene = scene;
      this.renderPass.camera = this.lens.camera = camera;
    }
    this.resize();
  }

  /**
   * Apply the current scene's post-processing settings (scene.userData.post)
   * and bake its image-based lighting from scene.userData.envScene when that changes.
   */
  applyPost() {
    const scene = this.scene;
    const post = { ...DEFAULT_POST, ...scene.userData.post };
    const version = scene.userData.post?.version ?? 0;
    if (version === this._postVersion) return;
    this._postVersion = version;
    this.renderer.toneMappingExposure = post.exposure;
    this.renderer.toneMapping = TONE[post.toneMapping] ?? THREE.ACESFilmicToneMapping;
    if (this.bloom) {
      this.bloom.enabled = post.bloom > 0;
      this.bloom.strength = post.bloom;
      this.bloom.radius = post.bloomRadius;
      this.bloom.threshold = post.bloomThreshold;
    }
    if (this.grade) {
      const u = this.grade.uniforms;
      u.saturation.value = post.saturation;
      u.contrast.value = post.contrast;
      u.vignette.value = post.vignette;
      u.warmth.value = post.warmth;
      u.grain.value = post.grain;
      u.paper.value = post.paper;
    }
    if (this.lens) {
      const lens = !!post.dof && !this.light;
      this.lens.enabled = lens;
      if (lens) this.lens.set(post.dof);
      this.needDepth(lens);
    }
    const env = scene.userData.envScene;
    if (env && scene.userData._envBaked !== scene.userData.envVersion) {
      scene.userData._envBaked = scene.userData.envVersion;
      if (typeof env === 'function') {
        // a room that many scenes share: baked once, and kept
        if (!this._rooms.has(env)) this._rooms.set(env, this._pmrem.fromScene(env(), 0).texture);
        scene.environment = this._rooms.get(env);
      } else {
        scene.environment?.dispose?.();
        scene.environment = this._pmrem.fromScene(env, 0).texture;
        scene.userData.envTexture = scene.environment;
      }
    }
    if (post.envIntensity != null) scene.environmentIntensity = post.envIntensity;
  }

  /** Let the passes after the scene read its depth (only when something needs it: it isn't free). */
  needDepth(on) {
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (!!rt.depthTexture === on) continue;
      rt.dispose();
      rt.depthTexture?.dispose();
      rt.depthTexture = on ? new THREE.DepthTexture(rt.width, rt.height) : null;
    }
  }

  /**
   * Compile the shaders of everything in the scene now, also of what is still out of sight, so that
   * nothing stutters the moment it first shows. (Behind the curtain: this can take a while.)
   */
  warm() {
    const { renderer, composer } = this;
    // for the picture's own buffer: a shader for the screen itself is another one
    if (composer) renderer.setRenderTarget(composer.renderTarget1);
    renderer.compile(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }

  /**
   * Wait until a new scene runs smoothly: its first frames are slow ones (shaders, textures, shadows).
   * At least `least` seconds, and never much more than `most`.
   */
  settle(least = 0, most = 2.5) {
    return new Promise((resolve) => {
      const t0 = this.liveMs();
      const usual = Math.max(50, this._frameMs * 2);
      let last = t0;
      let good = 0;
      const off = this.onUpdate(() => {
        const now = this.liveMs();
        good = now - last < usual ? good + 1 : 0;
        last = now;
        const s = ((now - t0) / 1000) * this.timeScale;
        if (s < least || (good < 3 && s < most)) return;
        off();
        resolve();
      });
    });
  }

  /** Freeze (or unfreeze) game time. */
  pause(on) {
    if (!!on === this.paused) return;
    const now = performance.now();
    this.paused = !!on;
    if (on) this._pausedAt = now;
    else this._pausedMs += now - this._pausedAt;
  }

  /**
   * Real milliseconds since the page loaded, leaving out pauses: the clock for timeouts that
   * people wait out (a phone that doesn't answer), which must not run on while paused.
   */
  liveMs() {
    const now = performance.now();
    return now - this._pausedMs - (this.paused ? now - this._pausedAt : 0);
  }

  /** Register fn(dt, time). Returns an unsubscribe function. */
  onUpdate(fn) {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  _frame() {
    const now = performance.now();
    const ms = now - this._last;
    this._last = now;
    if (this.paused) {
      // A paused race is a still picture: draw it again now and then (and after a resize),
      // not sixty times a second, so a long break doesn't keep the laptop's fans going.
      if (now - (this._drawnAt || 0) < 500 && !this._redraw) return;
    } else {
      const dt = Math.min(0.05, ms / 1000) * this.timeScale;
      if (ADAPTIVE) this.adapt(ms);
      this.time += dt;
      for (const fn of [...this.updaters]) {
        try {
          fn(dt, this.time);
        } catch (e) {
          this.trouble(fn, e);
        }
      }
    }
    if (this._probe && !this.paused) return;
    this._drawnAt = now;
    this._redraw = false;
    if (this.light >= 2 && (this._lazy = !this._lazy)) this.renderer.shadowMap.needsUpdate = true;
    try {
      if ((this.scene.userData.post?.version ?? 0) !== this._postVersion) this.applyPost();
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
    } catch (e) {
      this.trouble(this.renderer, e);
    }
  }

  /**
   * One thing in a frame failed (an updater, or the drawing): everything else goes on, so a slip in an
   * effect never freezes the picture. The console hears about it a few times, and onTrouble(error, count)
   * every time: something that fails frame after frame may be what the race is waiting for.
   */
  trouble(what, e) {
    const n = (this._fails.get(what) || 0) + 1;
    this._fails.set(what, n);
    if (n <= 3) console.error('Trouble in a frame', e);
    this.onTrouble?.(e, n);
  }

  /**
   * Animate over `duration` seconds of game time; resolves when finished. What it draws may fail (and
   * is left out from then on): whoever waits for it still gets on in time.
   */
  tween(duration, draw, easing = ease.inOut) {
    return new Promise((resolve) => {
      let t = 0;
      let broken = false;
      const update = (k) => {
        if (broken) return;
        try {
          draw(k);
        } catch (e) {
          broken = true;
          this.trouble(draw, e);
        }
      };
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

/**
 * Free the GPU memory of a scene we no longer show: its geometry, textures, shadow maps, instance
 * buffers and baked environment. Anything shared with another scene is simply uploaded again when
 * that scene next draws it. Pass `materials: false` to keep the materials (and so their
 * shader programs, which the board shares with the minigames) alive.
 */
export function disposeScene(scene, { materials = true } = {}) {
  const seen = new Set();
  const free = (x) => {
    if (x && !seen.has(x)) {
      seen.add(x);
      x.dispose?.();
    }
  };
  scene.traverse((o) => {
    free(o.geometry);
    if (o.isInstancedMesh || o.isLight) free(o); // (a lamp's shadow map is the biggest thing it has)
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) free(v);
      for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture) free(u.value);
      if (materials) free(m);
    }
  });
  if (scene.background?.isTexture) free(scene.background);
  free(scene.userData.envTexture);
  free(scene.userData.stage);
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
