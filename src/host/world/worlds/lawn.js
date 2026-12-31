// The painted lawn round the circuit: soft colour patches, faint wide mowing stripes and fine grain
// (no tiling texture, so nothing shimmers or repeats).
import * as THREE from 'three';

const NOISE_GLSL = `
float floraHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float floraNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(floraHash(i), floraHash(i + vec2(1.0, 0.0)), f.x), mix(floraHash(i + vec2(0.0, 1.0)), floraHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

/**
 * The mown lawn around the circuit, painted in the shader from world position.
 * @param {{light:string, dark:string, dry:string, stripe?:number, stripeWidth?:number}} style
 */
export function lawnMaterial({ light = '#73ad48', dark = '#5a963b', dry = '#b0b25e', stripe = 0.04, stripeWidth = 7 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const uniforms = {
    uLight: { value: new THREE.Color(light) },
    uDark: { value: new THREE.Color(dark) },
    uDry: { value: new THREE.Color(dry) },
    uStripe: { value: stripe },
    uStripeW: { value: stripeWidth },
  };
  m.userData.lawn = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLawnPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLawnPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLawnPos;
        uniform vec3 uLight, uDark, uDry;
        uniform float uStripe, uStripeW;
        ${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 p = vLawnPos.xz;
          float big = floraNoise(p * 0.045) * 0.65 + floraNoise(p * 0.12 + 7.0) * 0.35;
          vec3 c = mix(uDark, uLight, smoothstep(0.28, 0.72, big));
          c = mix(c, uDry, smoothstep(0.6, 0.85, floraNoise(p * 0.022 + 31.0)) * 0.4);
          float s = smoothstep(-0.3, 0.3, sin(p.y * 3.14159265 / uStripeW));
          c *= 1.0 + uStripe * (s * 2.0 - 1.0);
          c *= 0.965 + 0.07 * floraNoise(p * 1.6 + 3.0);
          diffuseColor.rgb *= c;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'flora-lawn';
  return m;
}
