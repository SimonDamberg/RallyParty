// The clay look for minigames, so they match the clay maps: matte, thumbprinted
// materials, warm soft light, neutral tone mapping and no bloom.
//
// game.js runs clayMinigame() on every minigame scene. Scenery materials are
// changed in place (minigames recolour them while they play, e.g. a lamp that
// lights up, so the material objects must stay the same); cars are restyled
// with the board's clayify(). The scene is scanned again a few times a second
// to catch anything a minigame adds while it runs.
import * as THREE from 'three';
import { clay, clayBump, clayify } from '../world/clay/kit.js';
import { CLAY, CLAY_LOOK, ClayWorld } from '../world/clay/world.js';
import { asphaltTexture } from '../world/textures.js';

/** The clay light rig and post-processing for a minigame scene (common.js makeScene). */
export const MG_LOOK = {
  skyTop: CLAY_LOOK.skyTop,
  skyHorizon: CLAY_LOOK.skyHorizon,
  skyBottom: CLAY_LOOK.skyBottom,
  sun: CLAY_LOOK.sunColor,
  sunIntensity: CLAY_LOOK.sunIntensity,
  hemiSky: CLAY_LOOK.hemiSky,
  hemiGround: CLAY_LOOK.hemiGround,
  hemiIntensity: CLAY_LOOK.hemiIntensity,
};

export const MG_POST = { toneMapping: 'neutral', bloom: 0, exposure: CLAY_LOOK.exposure, envIntensity: CLAY_LOOK.envIntensity };
const POST = MG_POST;

const METAL = new THREE.Color('#a9a39b');
const FLAT = new Set(['PlaneGeometry', 'CircleGeometry', 'RingGeometry']);

/** Big shapes (walls, floors) get the softer bump of the clay maps' ground. */
function big(geo) {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const s = geo.boundingBox.getSize(new THREE.Vector3());
  return Math.max(s.x, s.y, s.z) > 8;
}

/** Lift very dark colours a little: clay is never pitch black. */
function lift(c, minL) {
  const hsl = {};
  c.getHSL(hsl);
  if (hsl.l < minL) c.setHSL(hsl.h, hsl.s * 0.9, minL);
}

/** Restyle one scenery material in place. Returns false for materials that stay as they are. */
export function clayMaterial(m, geo = null) {
  if (!m || m.userData.clayed || m.userData.noClay) return false;
  if (!m.isMeshStandardMaterial) return false; // unlit signs, glows, shaders and sprites stay
  m.userData.clayed = true;
  if (m.bumpMap === clayBump()) return true; // already a clay() material
  // Photographic surfaces become plain clay: asphalt turns into the clay maps' track grey
  // and the striped lawn into their grass.
  if (m.map && m.map.source === asphaltTexture().source) {
    m.map = null;
    m.color.set(CLAY.track);
  }
  if (m.userData.lawn) {
    m.onBeforeCompile = () => {};
    m.customProgramCacheKey = () => 'clay-lawn';
    m.color.set(CLAY.grass);
    const t = grassTexture().clone();
    const { width = 16, height = 16 } = geo?.parameters || {};
    t.repeat.set(width / 16, height / 16);
    m.map = t;
  }
  const glass = m.transparent && m.opacity < 0.85;
  if (m.metalness >= 0.6) m.color.lerp(METAL, 0.5);
  if (!m.map && !glass && !(m.emissiveIntensity > 0.2 && m.emissive?.getHex())) lift(m.color, 0.16);
  m.metalness = 0;
  m.roughness = glass ? 0.3 : m.map ? 0.8 : 0.9;
  m.normalMap = null;
  m.roughnessMap = null;
  m.metalnessMap = null;
  m.bumpMap = clayBump();
  m.bumpScale = glass ? 0.3 : m.map ? 0.6 : geo && (FLAT.has(geo.type) || big(geo)) ? 1.1 : 2.2;
  m.envMapIntensity = 0.6;
  if (m.isMeshPhysicalMaterial) {
    m.clearcoat = 0;
    m.sheen = glass ? 0 : 0.7;
    m.sheenRoughness = 0.55;
    const hsl = {};
    m.color.getHSL(hsl);
    m.sheenColor = new THREE.Color().setHSL(hsl.h, hsl.s * 0.6, Math.min(0.85, hsl.l + 0.3));
  }
  m.needsUpdate = true;
  return true;
}

let grass = null;
/** The clay maps' grass: soft lighter and darker blobs, one tile per 16 m. */
function grassTexture() {
  return (grass ||= ClayWorld.prototype.groundTexture.call({ T: CLAY }));
}

/** Clay grass for a size × size plane, as on the clay maps. */
export function clayGround(size) {
  const t = grassTexture().clone();
  t.repeat.set(size / 16, size / 16);
  t.needsUpdate = true;
  return clay(CLAY.grass, { role: 'ground', map: t });
}

/**
 * Untextured shapes get UVs in metres (projected along each vertex's main normal axis), so
 * the thumbprint bump has the same size everywhere instead of stretching along long beams.
 */
function projectUV(geo, scale = null) {
  if (!geo || geo.userData.clayUV || !geo.attributes.position || !geo.attributes.normal) return;
  geo.userData.clayUV = true;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  const K = 0.22;
  const [sx, sy, sz] = scale ? [scale.x, scale.y, scale.z] : [1, 1, 1];
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i) / sx);
    const ay = Math.abs(nor.getY(i) / sy);
    const az = Math.abs(nor.getZ(i) / sz);
    const x = pos.getX(i) * sx;
    const y = pos.getY(i) * sy;
    const z = pos.getZ(i) * sz;
    const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
    uv[i * 2] = u * K;
    uv[i * 2 + 1] = v * K;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

const isCar = (o) => o.userData.wheels && o.userData.tick;

/** One pass over the scene: cars get clayify(), everything else clayMaterial(). */
function pass(obj) {
  if (isCar(obj)) {
    if (!obj.userData.clayCar) {
      clayify(obj);
      obj.userData.clayCar = true;
    }
    return;
  }
  if ((obj.isMesh || obj.isInstancedMesh) && obj.material && obj.userData.clayMat !== obj.material) {
    obj.userData.clayMat = obj.material; // looked at again if a minigame swaps the material
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of list) clayMaterial(m, obj.geometry);
    if (list.every((m) => m.isMeshStandardMaterial && m.userData.clayed && !m.map && !m.emissiveMap && !m.alphaMap && !m.aoMap)) {
      // A scaled mesh gets its own copy of the shape, so its UVs can include the scale.
      if (!obj.isInstancedMesh && Math.abs(obj.scale.x * obj.scale.y * obj.scale.z - 1) > 0.01 && !obj.geometry.userData.clayUV) {
        obj.geometry = obj.geometry.clone();
        projectUV(obj.geometry, obj.scale);
      } else projectUV(obj.geometry);
    }
  }
  for (const c of obj.children) pass(c);
}

/**
 * Give a minigame scene the clay look now, and keep it (re-scanning for new meshes) until
 * the returned function is called.
 */
export function clayMinigame(scene, engine) {
  const apply = () => {
    const post = scene.userData.post || {};
    if (post.toneMapping !== 'neutral' || post.bloom !== 0 || post.envIntensity == null) scene.userData.post = { ...post, ...POST, version: (post.version || 0) + 1 };
    pass(scene);
  };
  apply();
  let t = 0;
  return engine.onUpdate((dt, time) => {
    // The arena's moving dressing (arena.js): windmill sails, balloons, flags, cheering crowds.
    for (const fn of scene.userData.updaters || []) fn(dt, time);
    t += dt;
    if (t < 0.2) return;
    t = 0;
    apply();
  });
}
