// What the cars bring along onto a photographed set: a soft shadow under them, and name tags
// that stay sharp whatever the lens is focused on.
import * as THREE from 'three';

let geo = null;
let mat = null;
/** A soft shadow that lies under a car. */
export function blob() {
  if (!mat) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    r.addColorStop(0, 'rgba(0,0,0,.95)');
    r.addColorStop(0.5, 'rgba(0,0,0,.6)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    mat = new THREE.MeshBasicMaterial({ color: '#0a0c18', map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    geo = new THREE.PlaneGeometry(2.9, 5).rotateX(-Math.PI / 2);
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.03;
  m.renderOrder = 1;
  m.userData.clayExtra = true;
  return m;
}

/** A name tag's material that writes the lens's own distance (depth: a uniform), so that the tag is always sharp. */
export function inFocus(tag, depth) {
  const m = tag.clone();
  Object.assign(m, { depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, alphaTest: 0.35 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFocusDepth = depth;
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uFocusDepth;\nvoid main() {').replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragDepth = uFocusDepth;');
  };
  return m;
}

/** The lens's distance z in the terms of a camera's depth buffer. */
export const focusDepth = (z, { near, far }) => ((z - near) * far) / ((far - near) * z);
