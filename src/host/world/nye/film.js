// Look A, "Blue Hour": the town as a frame from an animated film. Soft rounded shapes with no
// texture noise, thick pillowy snow, a dusk-blue world with warm windows and lamps pooling
// light on the snow, a dark wet track that mirrors them, haze between the layers of town and
// hills. Two colours do the work, blue and amber, with burgundy kept for the race itself.
import * as THREE from 'three';
import { TownWorld, ridge } from './town.js';
import { sceneryTime } from '../scenery/textures.js';

/** The last daylight lies over the middle of the town; round the edges the evening has come further. */
const EVENING = /* glsl */ `
  { vec2 q = (vWP.xz - vec2(-2.0, -18.0)) / vec2(106.0, 64.0);
    float pool = smoothstep(1.3, 0.5, length(q) + (texture2D(uDetail, vWP.xz * 0.0045 + 0.2).g - 0.5) * 0.7);
    reflectedLight.directDiffuse *= mix(0.3, 1.0, pool);
    reflectedLight.directSpecular *= mix(0.3, 1.0, pool);
    reflectedLight.indirectDiffuse *= mix(vec3(0.5, 0.62, 0.86), vec3(1.0), pool); }`;
/** Haze: cool to the sides, and catching the afterglow straight ahead. */
const HAZE = /* glsl */ `
  #ifdef USE_FOG
  { vec3 to = vWP - cameraPosition;
    float ahead = pow(max(0.0, -normalize(to).z), 10.0);
    float f = smoothstep(fogNear, fogFar, length(to));
    f = max(f, 0.26 * smoothstep(105.0, 210.0, length(to)) * smoothstep(26.0, 2.0, vWP.y));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, vec3(0.56, 0.33, 0.42), ahead * 0.55), f); }
  #endif`;

/** Snow and paving, worked out per pixel from the ground plan. */
const GROUND_DECL = /* glsl */ `
  uniform sampler2D uSurf;
  float gPave, gPath, gBump;
`;

export default class FilmWorld extends TownWorld {
  static lookId = 'film';
  static look = {
    ...TownWorld.look,
    camOverview: 19.5,
    flood: 1.5,
    sunElev: 31,
    sunAzim: 148,
    sunIntensity: 1.25,
    sunColor: '#9ab6ff',
    hemiSky: '#4a6fd2',
    hemiGround: '#363c70',
    hemiIntensity: 1.15,
    envIntensity: 0.55,
    flakes: { n: 1100, size: 0.075, color: '#dfe9ff', opacity: 0.75 },
    exposure: 1.08,
    bloom: 0.11,
    bloomRadius: 0.7,
    bloomThreshold: 0.92,
    toneMapping: 'agx',
    saturation: 1.28,
    contrast: 1.18,
    vignette: 0.16,
    fogColor: '#5a70ad',
    fogNear: 130,
    fogFar: 520,
    lamp: 1.9,
    glow: 1.6,
    wrap: 0.4,
    startLights: 0.65, // (more, and this tone curve washes the red out)
  };

  static palette = { track: '#474552', pitLane: '#55525e', clockFace: '#ecd3a4' };

  skyColors() {
    return {
      stops: [[0, '#e0a08c'], [0.045, '#a68fb0'], [0.13, '#5a74b4'], [0.34, '#2a4688'], [1, '#101f4c']],
      glow: '#ff9d68',
      glowPower: 0.28,
      moonAt: [-0.62, 0.36, -0.7],
    };
  }

  lightOptions() {
    return { reach: 1.05, colors: { lamp: '#ffa336', window: '#ff9c32', shop: '#ffab4a', tree: '#ffb866' }, power: { lamp: 1, window: 1.15, shop: 1.1 } };
  }

  surface(kind, hooks, ...more) {
    return super.surface(kind, { ...hooks, key: EVENING, fog: HAZE }, ...more);
  }
  hooks() {
    return {
      key: EVENING,
      fog: HAZE,
      albedo: /* glsl */ `
        vec4 dt = texture2D(uDetail, vWP.xz * 0.11 + vWP.y * 0.07);
        if (kind == 3.0) diffuseColor.rgb *= 0.9 + 0.2 * texture2D(uDetail, vec2(dot(vWP.xz, vec2(0.7)), vWP.y) * 0.35).g;
        else if (kind == 0.0) diffuseColor.rgb *= 0.95 + 0.1 * dt.g;
        else if (kind == 4.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.89, 0.96), smoothstep(0.2, 0.62, wn.y));
        else if (kind == 2.0) {
          vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-4);
          float s = dot(vWP.xz, t) * 3.2;
          diffuseColor.rgb *= 0.9 + 0.16 * hash12(vec2(floor(s), 3.0));
          diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.42, 0.5, abs(fract(s) - 0.5)) * (1.0 - smoothstep(0.1, 0.6, fwidth(s)));
        }`,
      light: /* glsl */ `
        // where the lamps are strong they win over the blue of the sky, so their light stays amber
        reflectedLight.indirectDiffuse *= 1.0 / (1.0 + 0.55 * max(0.0, A.r - 0.12) * uLamp * (1.0 - smoothstep(2.4, 8.5, up)));
        // snow lets a little light through: soft blue in its shadows, warm next to a lamp
        if (kind == 1.0) {
          reflectedLight.indirectDiffuse += material.diffuseColor * (vec3(0.05, 0.09, 0.2) + A.rgb * 0.045 * uLamp) * (0.4 + 0.6 * open);
        }`,
    };
  }

  groundHooks() {
    return {
      decl: GROUND_DECL,
      albedo: /* glsl */ `
        vec4 S = texture2D(uSurf, fieldUv(vWP.xz));
        vec4 d1 = texture2D(uDetail, vWP.xz * 0.05);
        vec4 d2 = texture2D(uDetail, vWP.xz * 0.17);
        float ragged = (d1.g - 0.5) * 1.3 + (d2.g - 0.5) * 0.9;
        gPave = smoothstep(0.44, 0.58, max(S.r, S.b) + ragged * 0.7 - 0.06) * smoothstep(0.86, 0.95, wn.y);
        gPath = smoothstep(0.3, 0.75, S.g + ragged * 0.4);
        float cob = texture2D(uDetail, vWP.xz * 0.32).b;
        float far = smoothstep(0.06, 0.3, fwidth(vWP.x) + fwidth(vWP.z));
        cob = mix(cob, 0.78, far);
        // soft snow; packed and a little greyer where people walk; swept cobbles with snow left in the joints
        vec3 snow = vec3(0.86, 0.9, 0.965) * (0.95 + 0.07 * d1.g);
        vec3 packed_ = vec3(0.7, 0.75, 0.85);
        // cobbles, each a slightly different stone, with snow left in the joints and in drifts
        float tone_ = 0.7 + 0.6 * smoothstep(0.7, 1.0, cob);
        vec3 stone = mix(vec3(0.62, 0.68, 0.8), vec3(0.34, 0.31, 0.33) * tone_, smoothstep(0.14, 0.46, cob));
        stone = mix(stone, vec3(0.72, 0.78, 0.88), smoothstep(0.52, 0.72, d1.g + (d2.g - 0.5) * 0.5) * 0.7);
        vec3 g = mix(snow, packed_, gPath * 0.75);
        g = mix(g, stone, gPave * 0.94);
        diffuseColor.rgb = g;
        gBump = cob * gPave * 0.05 * (1.0 - far) + d2.g * (1.0 - gPave) * (0.05 + gPath * 0.06) * (1.0 - far * 0.7);`,
      rough: `roughnessFactor = mix(0.95, 0.46, gPave);`,
      normal: `normal = bumpNormal(normal, -vViewPosition, gBump);`,
      light: /* glsl */ `
        reflectedLight.indirectDiffuse *= 1.0 / (1.0 + 0.55 * max(0.0, A.r - 0.12) * uLamp);
        reflectedLight.indirectDiffuse += material.diffuseColor * vec3(0.05, 0.09, 0.2) * (1.0 - gPave) * open;
        reflectedLight.directSpecular += vec3(1.0, 0.66, 0.34) * lampMirror(vWP, normalize(vec3(bn.x * 0.4, 1.0, bn.z * 0.4))) * gPave * 0.1;`,
    };
  }

  trackHooks({ pit = false } = {}) {
    return {
      decl: `float tSnow;`,
      albedo: /* glsl */ `
        float x = vUv.x * 2.0 - 1.0;
        vec4 d1 = texture2D(uDetail, vWP.xz * 0.09);
        vec4 d2 = texture2D(uDetail, vWP.xz * 0.31);
        // drifted snow creeping in from the edges
        float edge = abs(x) * ${pit ? '1.0' : '1.0'} + (d1.g - 0.5) * 0.17 + (d2.g - 0.5) * 0.1;
        tSnow = smoothstep(${pit ? '0.9, 0.97' : '0.925, 0.975'}, edge);
        // everything on a road runs along it: worn asphalt in long soft streaks
        vec4 s1 = texture2D(uDetail, vec2(vUv.x * 0.37, vUv.y * 0.011));
        vec4 s2 = texture2D(uDetail, vec2(vUv.x * 1.3, vUv.y * 0.027 + 0.4));
        vec3 road = diffuseColor.rgb * (0.82 + 0.26 * s1.g + 0.16 * s2.g);
        // the wheel tracks are wetter and darker
        float ruts = exp(-pow((abs(x) - 0.33) / 0.11, 2.0));
        road *= 1.0 - 0.34 * ruts;
        // a dusting of snow between them
        road = mix(road, vec3(0.62, 0.68, 0.78), smoothstep(0.56, 0.86, s2.g * 0.62 + s1.g * 0.5 - ruts * 0.34 + abs(x) * 0.08) * 0.34);
        ${pit
          ? 'float line = lineOpen * smoothstep(0.045, 0.03, abs(abs(x) - 0.84)); road = mix(road, vec3(0.86, 0.6, 0.16), line * 0.9);'
          : 'float line = lineOpen * smoothstep(0.02, 0.012, abs(abs(x) - 0.82)); road = mix(road, vec3(0.8, 0.78, 0.74), line * (0.55 + 0.4 * d2.r));'}
        diffuseColor.rgb = mix(road, vec3(0.84, 0.88, 0.95), tSnow);`,
      rough: /* glsl */ `roughnessFactor = mix(mix(0.5, 0.3, d1.g), 0.95, tSnow);`,
      light: /* glsl */ `
        vec3 rn = normalize(vec3((d2.g - 0.5) * 0.12, 1.0, (d1.r - 0.5) * 0.12));
        float fres = 0.12 + 0.88 * pow(1.0 - clamp(dot(normalize(cameraPosition - vWP), rn), 0.0, 1.0), 4.0);
        reflectedLight.directSpecular += vec3(1.0, 0.62, 0.3) * lampMirror(vWP, rn) * (1.0 - tSnow) * fres * 1.5;`,
    };
  }

  waterHooks() {
    return {
      decl: `float wIce;`,
      albedo: /* glsl */ `
        vec2 w1 = texture2D(uDetail, vWP.xz * vec2(0.02, 0.06) + vec2(uTime * 0.006, 0.0)).rg - 0.5;
        vec2 w2 = texture2D(uDetail, vWP.xz * vec2(0.05, 0.13) - vec2(uTime * 0.01, uTime * 0.004)).rg - 0.5;
        // thin ice along the quays, open water in the middle
        float off = abs(vUv.x * 2.0 - 1.0);
        float n = texture2D(uDetail, vWP.xz * 0.045).g;
        wIce = smoothstep(0.0, 0.05, off * 0.95 + (n - 0.5) * 1.1 - 0.72);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.62, 0.8), wIce * 0.85);`,
      rough: `roughnessFactor = mix(0.14, 0.5, wIce);`,
      light: /* glsl */ `
        vec3 rn = normalize(vec3((w1.x + w2.y) * 0.16 * (1.0 - wIce), 1.0, (w1.y + w2.x) * 0.22 * (1.0 - wIce)));
        float fres = 0.1 + 0.9 * pow(1.0 - clamp(dot(normalize(cameraPosition - vWP), rn), 0.0, 1.0), 3.5);
        reflectedLight.directSpecular += vec3(1.0, 0.62, 0.3) * lampMirror(vWP, rn) * fres * mix(2.2, 0.7, wIce);`,
    };
  }

  iceHooks() {
    return {
      albedo: /* glsl */ `
        vec2 q = vWP.xz;
        float n = texture2D(uDetail, q * 0.06).g;
        // long curved marks left by skates
        float m = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          vec2 c = q - vec2(-35.5 + sin(fi * 2.4) * 9.0, 3.2 + cos(fi * 3.1) * 6.0);
          float r = length(c) * (0.75 + fi * 0.13);
          float k = smoothstep(0.93, 1.0, abs(fract(r) * 2.0 - 1.0));
          m = max(m, k * smoothstep(0.45, 0.65, texture2D(uDetail, vec2(atan(c.y, c.x) * 0.24, floor(r) * 0.17)).g));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.72, 0.84, 1.0), vec3(0.9, 0.95, 1.0), smoothstep(0.4, 0.75, n) * 0.45);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97), m * 0.5 * (1.0 - smoothstep(0.02, 0.2, fwidth(q.x))));`,
      light: /* glsl */ `reflectedLight.directSpecular += vec3(1.0, 0.7, 0.42) * lampMirror(vWP, vec3(0.0, 1.0, 0.0)) * 0.42;`,
    };
  }

  /** A painted dusk: the last light behind the cathedral, streaks of cloud lit from below, a thin moon. */
  buildSky(board) {
    const c = (h) => new THREE.Color(h);
    const uniforms = {
      uDetail: { value: null }, // (comes with the town's other textures, in buildHorizon)
      uTime: sceneryTime,
      uCol: { value: ['#ffb27c', '#f0948a', '#a583b4', '#5672ba', '#2a4a98', '#111f52'].map(c) },
      uStop: { value: [-0.6, 1.4, 4.2, 9, 24, 60] }, // degrees above the horizon
      uUnder: { value: c('#ffa183') },
      uOver: { value: c('#7f80bd') },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDetail;
        uniform float uTime, uStop[6];
        uniform vec3 uCol[6], uUnder, uOver;
        varying vec3 vDir;
        float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float deck(vec2 uv) { return texture2D(uDetail, uv).g * 0.64 + texture2D(uDetail, uv * vec2(2.3, 2.9) + 0.31).g * 0.36; }
        void main() {
          vec3 d = normalize(vDir);
          float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
          float az = degrees(atan(d.x, -d.z)); // 0 is straight ahead, over the cathedral
          float ahead = exp(-pow(az / 58.0, 2.0));
          // bands of colour, the warm ones sinking away to the sides
          float e = el + (1.0 - ahead) * 3.4 * smoothstep(-2.0, 3.0, el);
          vec3 col = uCol[0];
          for (int i = 1; i < 6; i++) col = mix(col, uCol[i], smoothstep(uStop[i - 1], uStop[i], e));
          // a deck of thin cloud seen from below: streaks near the horizon, patches overhead
          vec2 uv = d.xz / (max(d.y, 0.0) + 0.08) * vec2(0.021, 0.05) + vec2(uTime * 0.0005, 0.13);
          float n = deck(uv);
          float lit = clamp(0.4 + (n - deck(uv - vec2(0.0, 0.018))) * 5.0, 0.0, 1.0) * (0.4 + 0.6 * ahead) * exp(-max(el, 0.0) * 0.05);
          float cloud = smoothstep(0.47, 0.62, n) * smoothstep(0.4, 1.8, el) * (1.0 - smoothstep(16.0, 44.0, el));
          col = mix(col, mix(uOver, uUnder, lit), cloud * 0.8);
          // a few stars where it's dark, and a young moon near the afterglow
          vec2 g = vec2(az, el) / 1.7;
          float h = h12(floor(g));
          vec2 o = vec2(h12(floor(g) + 7.1), h12(floor(g) + 13.7)) * 0.7 + 0.15;
          float s = 0.03 + 0.05 * h12(floor(g) + 3.3);
          col += vec3(0.85, 0.92, 1.0) * step(h, 0.16) * smoothstep(s, s * 0.3, length(fract(g) - o)) * smoothstep(6.0, 18.0, el) * (1.0 - cloud) * (0.8 + 0.2 * sin(uTime * (1.0 + h * 30.0)));
          vec2 m = vec2(az + 13.5, el - 4.3);
          float disc = smoothstep(1.02, 0.98, length(m)) * smoothstep(0.94, 1.0, length(m - vec2(-0.42, 0.3)));
          col = mix(col, vec3(1.35, 1.22, 1.0), disc);
          col += vec3(0.5, 0.42, 0.4) * exp(-length(m) * 0.9) * 0.3;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.sky.userData.lab = 'sky';
    board.scene.add(this.sky);
  }
  buildHorizon(board) {
    this.sky.material.uniforms.uDetail.value = this.uni.uDetail.value;
    const s = board.scene;
    const floor = (x) => this.plan.floor(x, -300);
    s.add(ridge({ z: -300, y1: 11, dy: 6, top: '#34508f', foot: '#6d7cb0', seed: 1, floor, trees: { size: [2, 6.5], step: 0.24, open: 0.22 } }));
    s.add(ridge({ z: -390, y1: 21, dy: 11, top: '#5a6ba8', foot: '#9088b2', seed: 2, trees: { size: [1.6, 4.6], step: 0.26, open: 0.36 } }));
    s.add(ridge({ z: -520, y1: 34, dy: 19, top: '#8d83b2', foot: '#c08fa4', seed: 3 }));
  }

  showStyle() {
    return { spread: 1.35, size: 1.7, density: 1.15, stretch: 0.36, power: 2.6, flash: 0.45 };
  }
}
