// A painted sky dome: horizon-to-zenith gradient, sun disc and glow,
// procedural drifting clouds, and (for night worlds) stars and a moon.
// Everything is computed in the fragment shader, so it costs one draw call.
import * as THREE from 'three';

export function sunDirection(elevDeg, azimDeg) {
  const el = THREE.MathUtils.degToRad(elevDeg);
  const az = THREE.MathUtils.degToRad(azimDeg);
  // azimuth: 0 = +x (east), 90 = -z (north, behind the circuit from the overview camera)
  return new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)).normalize();
}

export function makeSky({ radius = 900, time = { value: 0 } } = {}) {
  const uniforms = {
    top: { value: new THREE.Color('#3f7fd1') },
    horizon: { value: new THREE.Color('#ffd7b0') },
    bottom: { value: new THREE.Color('#e9c9a5') },
    sunDir: { value: new THREE.Vector3(0.5, 0.35, -0.8).normalize() },
    sunColor: { value: new THREE.Color('#fff1dc') },
    sunSize: { value: 1 },
    haze: { value: 0.18 },
    clouds: { value: 0.4 },
    cloudScale: { value: 1 },
    cloudColor: { value: new THREE.Color('#ffffff') },
    cloudShade: { value: new THREE.Color('#9aa6bd') },
    stars: { value: 0 },
    moonDir: { value: new THREE.Vector3(-0.4, 0.5, -0.75).normalize() },
    moon: { value: 0 },
    uTime: time,
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always at the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, bottom, sunDir, sunColor, cloudColor, cloudShade, moonDir;
      uniform float sunSize, haze, clouds, cloudScale, stars, moon, uTime;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 0.6, h), 0.75)) : mix(horizon, bottom, smoothstep(0.0, -0.15, h));
        float s = max(dot(d, sunDir), 0.0);
        // warm haze around the sun, stronger near the horizon
        col += sunColor * (pow(s, 8.0) * haze * (1.0 - smoothstep(0.0, 0.7, h)) + pow(s, 64.0) * 0.25);
        if (h > 0.0) {
          // clouds on a virtual plane above the world
          vec2 uv = d.xz / (h + 0.12) * 0.55 * cloudScale + vec2(uTime * 0.004, uTime * 0.0015);
          float n = fbm(uv * 1.6);
          float cover = smoothstep(1.0 - clouds, 1.0 - clouds + 0.28, n);
          float lit = clamp(0.55 + 0.6 * (fbm(uv * 1.6 + sunDir.xz * 0.06) - n) * 6.0, 0.0, 1.0);
          vec3 cc = mix(cloudShade, cloudColor, lit) + sunColor * pow(s, 6.0) * 0.35;
          float fade = smoothstep(0.0, 0.12, h);
          col = mix(col, cc, cover * fade * 0.92);
          // stars and moon
          if (stars > 0.0) {
            vec2 g = d.xz / (h + 0.35) * 160.0;
            float st = step(0.9965, hash(floor(g))) * (0.6 + 0.4 * sin(uTime * 2.0 + hash(floor(g) + 3.1) * 40.0));
            col += vec3(st) * stars * (1.0 - cover) * smoothstep(0.05, 0.3, h);
          }
          if (moon > 0.0) {
            float m = dot(d, moonDir);
            col += vec3(0.95, 0.97, 1.0) * (smoothstep(0.99935, 0.9996, m) * 1.6 + pow(max(m, 0.0), 180.0) * 0.25) * moon;
          }
        }
        // sun disc on top of everything
        col += sunColor * smoothstep(1.0 - 0.00045 * sunSize, 1.0 - 0.00025 * sunSize, s) * 6.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  mat.toneMapped = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  dome.userData.uniforms = uniforms;
  return dome;
}

/**
 * Scene used to bake the image-based lighting: the same sky plus a ground
 * hemisphere, so car paint and chrome reflect this world rather than a studio.
 */
export function envScene(sky, groundColor) {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(sky.geometry, sky.material);
  s.add(dome);
  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(sky.geometry.parameters.radius * 0.9, 32, 12, 0, Math.PI * 2, Math.PI / 2 + 0.02, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: groundColor, side: THREE.BackSide }),
  );
  s.add(ground);
  return s;
}
