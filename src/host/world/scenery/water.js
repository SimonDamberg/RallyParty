// Fyrisån: a rippling water surface that reflects the sky (computed in the
// shader from the same gradient as the sky dome), stone quays through town
// and arched stone bridges.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { waterNormalTexture, stoneTexture, pavingTexture, sceneryTime } from './textures.js';
import { riverZ, RIVER_W, RIVER_LEVEL, RIVER_BED } from './terrain.js';

export function waterMaterial({ top = '#3f7fd1', horizon = '#ffd7b0', sunDir = new THREE.Vector3(0.5, 0.35, -0.8) } = {}) {
  const uniforms = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  Object.assign(uniforms, {
    uTime: sceneryTime,
    normalMap: { value: waterNormalTexture() },
    top: { value: new THREE.Color(top) },
    horizon: { value: new THREE.Color(horizon) },
    deep: { value: new THREE.Color('#1b3a40') },
    sunDir: { value: sunDir.clone().normalize() },
  });
  return new THREE.ShaderMaterial({
    uniforms,
    fog: true,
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
      uniform float uTime;
      uniform sampler2D normalMap;
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 deep;
      uniform vec3 sunDir;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      void main() {
        vec2 uv = vWorld.xz * 0.07;
        vec3 n1 = texture2D(normalMap, uv + vec2(uTime * 0.021, uTime * 0.009)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(normalMap, uv * 1.9 + vec2(-uTime * 0.015, uTime * 0.02)).xyz * 2.0 - 1.0;
        vec3 n = normalize(vec3(n1.x + n2.x, 3.2, n1.y + n2.y));
        vec3 v = normalize(cameraPosition - vWorld);
        vec3 r = reflect(-v, n);
        float h = max(r.y, 0.0);
        vec3 sky = mix(horizon, top, pow(smoothstep(0.0, 0.55, h), 0.8));
        float fres = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 col = mix(deep, sky * 0.92, clamp(fres, 0.0, 1.0));
        float s = pow(max(dot(r, sunDir), 0.0), 260.0);
        col += vec3(1.0, 0.88, 0.66) * s * 3.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** Strip following the river at lateral offsets a..b (metres from the centre line). */
function riverStrip(x0, x1, a, b, y0, y1 = y0, step = 2) {
  const pos = [];
  const uv = [];
  const idx = [];
  let n = 0;
  for (let x = x0; x <= x1 + 1e-6; x += step) {
    const dz = (riverZ(x + 0.5) - riverZ(x - 0.5)) / 1;
    const len = Math.hypot(1, dz);
    const nx = -dz / len;
    const nz = 1 / len;
    const z = riverZ(x);
    pos.push(x + nx * a, y0, z + nz * a, x + nx * b, y1, z + nz * b);
    uv.push(x / 2, a / 2, x / 2, (b + (y1 - y0)) / 2);
    if (n) idx.push((n - 1) * 2, n * 2, (n - 1) * 2 + 1, (n - 1) * 2 + 1, n * 2, n * 2 + 1);
    n++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function upFacing(geo) {
  const nrm = geo.attributes.normal;
  let flip = false;
  if (nrm.getY(0) < 0 || (Math.abs(nrm.getY(0)) < 0.5 && false)) flip = true;
  if (flip) {
    const idx = geo.index.array;
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Builds the river: water from x0 to x1, with quays and promenades between
 * qx0 and qx1 (the town stretch). Returns a group.
 */
export function buildRiver({ x0 = -900, x1 = 900, qx0 = -170, qx1 = 170, sky } = {}) {
  const g = new THREE.Group();
  const water = new THREE.Mesh(upFacing(riverStrip(x0, x1, -RIVER_W / 2 - 1.5, RIVER_W / 2 + 1.5, RIVER_LEVEL, RIVER_LEVEL, 3)), waterMaterial(sky));
  g.add(water);
  const stoneTex = stoneTexture();
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.9, side: THREE.DoubleSide });
  const paveTex = pavingTexture();
  const pave = new THREE.MeshStandardMaterial({ map: paveTex, roughness: 0.9 });
  const Q = RIVER_W / 2 - 0.6;
  for (const s of [-1, 1]) {
    // quay wall (vertical), its coping stones and the promenade behind
    const wall = riverStrip(qx0, qx1, s * Q, s * Q, RIVER_BED, 0.32, 2);
    const wm = new THREE.Mesh(wall, stone);
    wm.receiveShadow = true;
    g.add(wm);
    const cope = new THREE.Mesh(upFacing(riverStrip(qx0, qx1, s * (Q - 0.1), s * (Q + 0.7), 0.32, 0.32, 2)), stone);
    cope.receiveShadow = true;
    g.add(cope);
    const walk = new THREE.Mesh(upFacing(riverStrip(qx0, qx1, s * (Q + 0.7), s * (Q + 6.5), 0.08, 0.08, 2)), pave);
    walk.receiveShadow = true;
    g.add(walk);
  }
  return g;
}

/** An arched stone bridge across the river at x. Returns { mesh, deckY(z) }. */
export function bridge(x, width = 9) {
  const z = riverZ(x);
  const L = RIVER_W + 10;
  const shape = new THREE.Shape();
  shape.moveTo(-L / 2, RIVER_BED);
  shape.lineTo(L / 2, RIVER_BED);
  shape.lineTo(L / 2, 0.15);
  shape.quadraticCurveTo(0, 2.3, -L / 2, 0.15);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-RIVER_W / 2 + 0.2, RIVER_BED);
  hole.lineTo(-RIVER_W / 2 + 0.2, -0.9);
  hole.absellipse(0, -0.9, RIVER_W / 2 - 0.2, 1.7, Math.PI, 0, true);
  hole.lineTo(RIVER_W / 2 - 0.2, RIVER_BED);
  hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 24 });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#d8d0c4', roughness: 0.9 });
  const body = new THREE.Mesh(geo, stone);
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  // parapets following the hump, and iron lamps at the ends
  const deckY = (u) => {
    const t = (u + L / 2) / L;
    return 0.15 * (1 - t) ** 2 + 2 * (1 - t) * t * 2.3 + 0.15 * t * t;
  };
  const segs = 8;
  const parts = [];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < segs; i++) {
      const u0 = -L / 2 + (L * i) / segs;
      const u1 = u0 + L / segs;
      const y0 = deckY(u0);
      const y1 = deckY(u1);
      const len = Math.hypot(u1 - u0, y1 - y0);
      parts.push(
        new THREE.BoxGeometry(0.45, 0.85, len + 0.05)
          .rotateX(Math.atan2(y1 - y0, u1 - u0))
          .translate(sx * (width / 2 - 0.22), (y0 + y1) / 2 + 0.42, -(u0 + u1) / 2)
          .toNonIndexed(),
      );
    }
  }
  const parapets = new THREE.Mesh(mergeGeometries(parts), stone);
  parapets.castShadow = true;
  g.add(parapets);
  g.position.set(x, 0, z);
  const dz = riverZ(x + 1) - riverZ(x - 1);
  g.rotation.y = -Math.atan2(dz, 2);
  return { mesh: g, length: L };
}
