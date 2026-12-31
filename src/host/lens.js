// A lens for scenes that want one (scene.userData.post.dof): what lies nearer or further than
// the thing in focus goes soft, as in a close-up photograph of something small. The scene says
// how far away the focus is in scene.userData.focus (metres from the camera), and can ask for a
// gentler lens for a while in scene.userData.soft (1: as set, less: less soft).
//
//   dof: { near: [dead, gain], far: [dead, gain], size }
//
// As with a real lens, a thing at distance z is blurred by |z - focus| / z; `dead` is how much of
// that still counts as sharp, and `gain` how fast it goes soft from there. size is the widest
// blur, as a share of the picture's height.
//
// The soft picture is made at half size, which nobody can tell in a blur and costs a quarter,
// and laid over the sharp one wherever the lens would show it.
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const vertexShader = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const LENS = /* glsl */ `
  #include <packing>
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform vec2 uPixel;
  uniform vec2 uClip;
  uniform vec4 uRange;
  uniform float uFocus, uMax;
  varying vec2 vUv;
  float dist(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uClip.x, uClip.y); }
  /** How far a thing at distance z is smeared out, in pixels. */
  float softness(float z) {
    float k = (z - uFocus) / z;
    return clamp(k < 0.0 ? (-k - uRange.x) * uRange.y : (k - uRange.z) * uRange.w, 0.0, 1.0) * uMax;
  }`;

/** The soft picture; alpha says how much of what's round a pixel is smeared over it. */
const BLUR = /* glsl */ `
  ${LENS}
  void main() {
    float z0 = dist(vUv);
    float s0 = softness(z0);
    vec3 sum = min(texture2D(tDiffuse, vUv).rgb, vec3(6.0));
    float n = 1.0;
    float over = 0.0;
    // a spiral of samples; each counts if its own blur would reach this pixel
    float step_ = uMax / 7.0;
    float r = step_ * 0.6;
    float a = 0.0;
    for (int i = 0; i < 56; i++) {
      if (r > uMax) break;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * uPixel * r;
      float z = dist(uv);
      float s = softness(z);
      if (z > z0) s = min(s, s0 * 2.0);
      float m = smoothstep(r - 0.6 * step_, r + 0.4 * step_, s);
      sum += mix(sum / n, min(texture2D(tDiffuse, uv).rgb, vec3(6.0)), m);
      over += m;
      n += 1.0;
      a += 2.39996323;
      r += step_ * step_ / (r * 2.0);
    }
    gl_FragColor = vec4(sum / n, over / n);
  }`;

const LAY = /* glsl */ `
  ${LENS}
  uniform sampler2D tSoft;
  void main() {
    vec4 soft = texture2D(tSoft, vUv);
    float s = softness(dist(vUv));
    float k = max(smoothstep(0.5, 2.2, s), smoothstep(0.04, 0.4, soft.a));
    gl_FragColor = vec4(mix(texture2D(tDiffuse, vUv).rgb, soft.rgb, k), 1.0);
  }`;

export class LensPass extends Pass {
  constructor() {
    super();
    this.enabled = false;
    this.scene = null;
    this.camera = null;
    this.size = 0.011;
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tSoft: { value: null },
      uPixel: { value: new THREE.Vector2() },
      uClip: { value: new THREE.Vector2() },
      uRange: { value: new THREE.Vector4(0.4, 1, 0.2, 1.3) },
      uFocus: { value: 20 },
      uMax: { value: 8 },
    };
    const quad = (fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: false }));
    this.blur = quad(BLUR);
    this.lay = quad(LAY);
    this.half = null;
  }
  set({ near = [0.4, 1], far = [0.2, 1.3], size = 0.011 } = {}) {
    this.uniforms.uRange.value.set(near[0], near[1], far[0], far[1]);
    this.size = size;
  }
  render(renderer, writeBuffer, readBuffer) {
    const { width, height } = readBuffer;
    this.half ||= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.half.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    const u = this.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.uPixel.value.set(1 / width, 1 / height);
    u.uClip.value.set(this.camera.near, this.camera.far);
    u.uFocus.value = this.scene.userData.focus || 20;
    u.uMax.value = Math.max(1.5, this.size * (this.scene.userData.soft ?? 1) * height);
    u.tSoft.value = null;
    renderer.setRenderTarget(this.half);
    this.blur.render(renderer);
    u.tSoft.value = this.half.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.lay.render(renderer);
  }
  dispose() {
    this.half?.dispose();
    for (const q of [this.blur, this.lay]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
