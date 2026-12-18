// Sea and lake water: one large plane whose colour follows the depth of the
// terrain below (baked into a small texture), with rippling normals, a sky
// reflection, sun glitter, soft shallows that show the sand, and foam lines
// along the shore.
import * as THREE from 'three';
import { waterNormalTexture, sceneryTime } from '../scenery/textures.js';

/**
 * @param {(x, z) => number} height terrain height
 * @param {{ level, rect: [x0, z0, size], res, radius, shallow, deep, foam }} o
 */
export function makeWater(height, { level = 0, rect = [-700, -700, 1400], res = 384, radius = 2400, shallow = '#3fc1c9', deep = '#0d3a66', foam = '#f4fbff', maxDepth = 14 } = {}) {
  // depth below the surface, 0..maxDepth m → 0..255
  const [x0, z0, size] = rect;
  const data = new Uint8Array(res * res * 4);
  for (let j = 0; j < res; j++)
    for (let i = 0; i < res; i++) {
      const x = x0 + ((i + 0.5) / res) * size;
      const z = z0 + ((j + 0.5) / res) * size;
      const d = Math.max(0, Math.min(1, (level - height(x, z)) / maxDepth));
      data[(j * res + i) * 4] = Math.round(d * 255);
      data[(j * res + i) * 4 + 3] = 255;
    }
  const depthTex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
  depthTex.needsUpdate = true;

  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  Object.assign(uniforms, {
    uTime: sceneryTime,
    normalMap: { value: waterNormalTexture() },
    depthTex: { value: depthTex },
    rect: { value: new THREE.Vector3(x0, z0, size) },
    maxDepth: { value: maxDepth },
    skyTop: { value: new THREE.Color('#3f7fd1') },
    skyHorizon: { value: new THREE.Color('#ffd7b0') },
    sunDir: { value: new THREE.Vector3(0.5, 0.4, -0.7).normalize() },
    sunColor: { value: new THREE.Color('#fff1dc') },
    shallow: { value: new THREE.Color(shallow) },
    deep: { value: new THREE.Color(deep) },
    foam: { value: new THREE.Color(foam) },
    glitter: { value: 1 },
  });
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, maxDepth, glitter;
      uniform sampler2D normalMap, depthTex;
      uniform vec3 rect, skyTop, skyHorizon, sunDir, sunColor, shallow, deep, foam;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      void main() {
        vec2 duv = (vWorld.xz - rect.xy) / rect.z;
        float inside = step(0.0, duv.x) * step(duv.x, 1.0) * step(0.0, duv.y) * step(duv.y, 1.0);
        float depth = mix(maxDepth, texture2D(depthTex, duv).r * maxDepth, inside);
        vec2 uv = vWorld.xz * 0.045;
        vec3 n1 = texture2D(normalMap, uv + vec2(uTime * 0.018, uTime * 0.008)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(normalMap, uv * 2.3 + vec2(-uTime * 0.012, uTime * 0.019)).xyz * 2.0 - 1.0;
        vec3 n3 = texture2D(normalMap, uv * 0.31 + vec2(uTime * 0.004, -uTime * 0.003)).xyz * 2.0 - 1.0;
        vec3 n = normalize(vec3(n1.x + n2.x * 0.6 + n3.x * 0.8, 3.4, n1.y + n2.y * 0.6 + n3.y * 0.8));
        vec3 v = normalize(cameraPosition - vWorld);
        vec3 r = reflect(-v, n);
        float h = max(r.y, 0.0);
        vec3 sky = mix(skyHorizon, skyTop, pow(smoothstep(0.0, 0.5, h), 0.8));
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        float dk = smoothstep(0.0, maxDepth * 0.7, depth);
        vec3 body = mix(shallow, deep, dk);
        vec3 col = mix(body, sky, clamp(fres * 0.85, 0.0, 1.0));
        float s = max(dot(r, sunDir), 0.0);
        col += sunColor * (pow(s, 380.0) * 5.0 + pow(s, 40.0) * 0.18) * glitter;
        // foam: soft bands that lap at the shore
        float shore = 1.0 - smoothstep(0.0, 0.9, depth);
        float waves = 0.5 + 0.5 * sin(depth * 9.0 - uTime * 1.6 + n1.x * 3.0);
        float f = clamp(shore * (0.55 + 0.45 * waves) - 0.15, 0.0, 1.0);
        col = mix(col, foam, f * 0.85);
        float alpha = mix(0.55, 1.0, smoothstep(0.0, 2.2, depth));
        alpha = max(alpha, f);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 96).rotateX(-Math.PI / 2), mat);
  mesh.position.y = level;
  mesh.renderOrder = 1;
  mesh.name = 'water';
  mesh.receiveShadow = false;
  mesh.userData.uniforms = uniforms;
  return mesh;
}

/** Keep water reflections in step with the sky (World.onLook hook). */
export function waterLook(water) {
  return (L, sunDir) => {
    const u = water.userData.uniforms;
    u.skyTop.value.set(L.skyTop);
    u.skyHorizon.value.set(L.skyHorizon);
    u.sunDir.value.copy(sunDir);
    u.sunColor.value.set(L.sunColor);
  };
}
