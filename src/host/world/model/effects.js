// What flies about on a set: puffs of wadding for dust, smoke and splashes, paper stars for
// sparks, snippets of paper for confetti. All of it is one mesh a kind, whatever the number.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from '../../../shared/palette.js';

let shapes = null;
function getShapes() {
  if (shapes) return shapes;
  // a lump of wadding: a ball with a few soft bumps
  const wool = mergeVertices(new THREE.IcosahedronGeometry(0.5, 2).deleteAttribute('uv').deleteAttribute('normal'));
  const p = wool.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(0.86 + 0.16 * Math.sin(v.x * 9 + 1) * Math.sin(v.y * 9 + 2) + 0.12 * Math.sin(v.z * 11 + v.x * 5));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  wool.computeVertexNormals();
  // a paper star
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.24 : 0.52;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const star = new THREE.ShapeGeometry(s);
  // a snippet of paper, curled a little
  const bit = new THREE.PlaneGeometry(0.17, 0.27, 1, 3);
  for (let i = 0; i < bit.attributes.position.count; i++) bit.attributes.position.setZ(i, 0.05 * (bit.attributes.position.getY(i) / 0.135) ** 2);
  bit.computeVertexNormals();
  return (shapes = { wool, star, bit });
}

/** A lump of wadding, about 1 across. */
export const puffGeometry = () => getShapes().wool.clone();

/** One mesh of many, filled anew every frame: add(position, quaternion, size, color) each, then done(). */
export function flock(scene, geometry, material, max) {
  const mesh = new THREE.InstancedMesh(geometry.clone(), material, max);
  mesh.setColorAt(0, new THREE.Color('#fff'));
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  mesh.userData.clay = true; // the clay maps leave it alone
  scene.add(mesh);
  const m = new THREE.Matrix4();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  let k = 0;
  return {
    mesh,
    add(pos, quaternion, size, color, shade = 1) {
      if (k >= max) return;
      mesh.setMatrixAt(k, m.compose(pos, quaternion, s.setScalar(size)));
      mesh.setColorAt(k++, c.set(color).multiplyScalar(shade));
    },
    done() {
      mesh.count = k;
      mesh.visible = k > 0;
      k = 0;
      if (!mesh.visible) return;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };
}

/**
 * Puffs of wadding (dust, smoke, splashes) and, with `additive`, bright paper stars (sparks).
 * emit({ pos, vel, spread, color, size, grow, life, gravity, drag, count, additive, opacity })
 */
export function makeParticles(scene, { max = 220 } = {}) {
  const { wool, star } = getShapes();
  const puffs = flock(scene, wool, new THREE.MeshStandardMaterial({ roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.05 }), max);
  puffs.mesh.receiveShadow = true;
  const stars = flock(scene, star, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), max);
  const live = [];
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const rnd = (k) => (Math.random() - 0.5) * k;
  return {
    emit({ pos, vel = { x: 0, y: 0, z: 0 }, spread = 1, color = '#ffffff', size = 0.5, grow = 1, life = 0.8, gravity = 0, drag = 1.5, count = 1, additive = false, opacity = 1 }) {
      for (let i = 0; i < count; i++) {
        if (live.length >= max) live.shift();
        live.push({
          p: new THREE.Vector3(pos.x + rnd(0.2), pos.y + rnd(0.2), pos.z + rnd(0.2)),
          v: new THREE.Vector3(vel.x + rnd(2) * spread, vel.y + rnd(2) * spread, vel.z + rnd(2) * spread),
          r: [Math.random() * 6, Math.random() * 6, Math.random() * 6],
          w: rnd(additive ? 14 : 2.4),
          // thin smoke is a smaller lump
          size: size * (0.7 + Math.random() * 0.6) * (additive ? 0.9 : 0.42 + 0.36 * opacity),
          c: color, grow, life, age: 0, gravity, drag, additive,
          shade: additive ? 1 : 0.86 + Math.random() * 0.28, // (so that a cloud of them doesn't melt into one lump)
        });
      }
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i];
        s.age += dt;
        if (s.age >= s.life) {
          live.splice(i, 1);
          continue;
        }
        s.v.y -= s.gravity * dt;
        s.v.multiplyScalar(Math.exp(-s.drag * dt));
        s.p.addScaledVector(s.v, dt);
        s.r[0] += s.w * dt;
        s.r[2] += s.w * dt * 0.7;
        const k = s.age / s.life;
        // it swells up, and shrinks away at the end
        const size = s.size * (1 + (s.grow - 1) * Math.sqrt(k)) * Math.min(1, s.age * 14) * (k > 0.55 ? Math.max(0, 1 - ((k - 0.55) / 0.45) ** 2) : 1);
        (s.additive ? stars : puffs).add(s.p, q.setFromEuler(e.set(...s.r)), size, s.c, s.shade);
      }
      puffs.done();
      stars.done();
    },
  };
}

/** Fluttering confetti. burst(pos, colors, count, power). */
export function makeConfetti(scene, max = 260) {
  const paper = flock(scene, getShapes().bit, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.04 }), max);
  const bits = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  return {
    burst(pos, colors = [palette.gold[400], palette.ivory, palette.brand[500]], count = 80, power = 7) {
      for (let i = 0; i < count; i++) {
        if (bits.length >= max) bits.shift();
        const a = Math.random() * Math.PI * 2;
        const up = 0.6 + Math.random() * 0.8;
        bits.push({
          p: new THREE.Vector3(pos.x, pos.y, pos.z),
          v: new THREE.Vector3(Math.cos(a) * power * 0.5 * Math.random(), power * up, Math.sin(a) * power * 0.5 * Math.random()),
          r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
          c: colors[i % colors.length],
          life: 3 + Math.random() * 1.5,
        });
      }
    },
    update(dt) {
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.life -= dt;
        if (b.life <= 0) {
          bits.splice(i, 1);
          continue;
        }
        b.v.y -= 9 * dt;
        b.v.multiplyScalar(Math.exp(-2.2 * dt));
        if (b.v.y < -1.6) b.v.y = -1.6; // flutter down
        b.p.addScaledVector(b.v, dt);
        b.p.x += Math.sin(b.life * 5 + i) * dt * 0.6;
        b.r.addScaledVector(b.w, dt);
        paper.add(b.p, q.setFromEuler(e.set(b.r.x, b.r.y, b.r.z)), Math.min(1, b.life * 2), b.c);
      }
      paper.done();
    },
  };
}

/** Little words that rise and vanish: pop('+3', position, color). */
export function makePops(scene) {
  const made = new Map();
  const live = [];
  const FONT = 'italic 800 84px Saira, system-ui, sans-serif';
  const texture = (text, color) => {
    const key = text + color;
    if (!made.has(key)) {
      const c = document.createElement('canvas');
      const g = c.getContext('2d');
      g.font = FONT;
      const wide = (t) => g.measureText(t).width;
      // more than a word or two: break it where the halves are most alike
      const words = text.split(' ');
      let lines = [text];
      if (words.length > 1 && wide(text) > 460) {
        // (but never leave one small word, like "I", on a line of its own)
        const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).filter((c) => c.every((t) => t.length > 2));
        lines = cuts.sort((x, y) => Math.max(...x.map(wide)) - Math.max(...y.map(wide)))[0] || lines;
      }
      const w = Math.max(170, Math.max(...lines.map(wide)) / 1.12);
      c.width = Math.ceil(w + 26);
      c.height = 28 + lines.length * 84;
      g.font = FONT;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 18;
      // (the colour of a dark car cannot be read on a dark edge: those get it the other way round)
      const ink = new THREE.Color(color);
      const dark = ink.r * 0.21 + ink.g * 0.72 + ink.b * 0.07 < 0.2;
      g.strokeStyle = dark ? color : '#2a1a16';
      lines.forEach((t, i) => g.strokeText(t, c.width / 2 - 4, 60 + i * 84, w));
      g.fillStyle = dark ? '#fffaf0' : color;
      lines.forEach((t, i) => g.fillText(t, c.width / 2 - 4, 60 + i * 84, w));
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      // long ones are a little smaller, so that they do not cover half the picture
      const k = (192 / c.width) ** 0.35;
      t.userData.size = [(c.width / 101) * k, (c.height / 102) * k];
      // (how much of that is letters)
      t.userData.ink = [Math.min(1, (Math.min(w, Math.max(...lines.map(wide))) + 22) / c.width), Math.min(1, (lines.length * 84 - 4) / c.height)];
      made.set(key, t);
      scene.userData.stage?.freed.push(t); // (put away with the set)
    }
    return made.get(key);
  };
  const word = (text, color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(text, color), depthTest: false, transparent: true }));
    s.userData.tag = true;
    scene.userData.stage?.adopt?.(s); // (sharp from the first frame, whatever the lens is focused on)
    return s;
  };
  // (one that nobody sees: its shader is made with all the others, before the game starts)
  const first = word('!', '#ffffff');
  first.visible = false;
  scene.add(first);
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const v = new THREE.Vector3();
  // Two words at the same spot are one that says something else ("−3" and "−3" is "−33"): they make room for
  // each other in the picture, sideways if that is the shortest way, or else the upper one goes up.
  const makeRoom = (camera) => {
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    ahead.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const p of live) {
      v.subVectors(p.s.position, eye);
      p.far = Math.max(0.1, v.dot(ahead));
      const [w, h] = p.s.material.map.userData.ink;
      p.on = { x: v.dot(right) / p.far, y: v.dot(up) / p.far, w: (p.s.scale.x * w) / 2 / p.far, h: (p.s.scale.y * h) / 2 / p.far };
    }
    const move = (p, x, y) => {
      p.on.x += x;
      p.on.y += y;
      p.off.addScaledVector(right, x * p.far).addScaledVector(up, y * p.far);
    };
    live.forEach((a, i) => {
      for (const b of live.slice(i + 1)) {
        const x = a.on.w + b.on.w - Math.abs(a.on.x - b.on.x);
        const y = a.on.h + b.on.h - Math.abs(a.on.y - b.on.y);
        if (x <= 0 || y <= 0) continue;
        if (x < y) {
          const by = (a.on.x < b.on.x ? -x : x) / 2;
          move(a, by, 0);
          move(b, -by, 0);
        } else move(a.on.y < b.on.y ? b : a, 0, y);
      }
    });
    for (const p of live) p.s.position.copy(p.at).add(p.off);
  };
  return {
    pop(text, pos, color = '#ffd35c', size = 1) {
      const s = word(text, color);
      s.renderOrder = 12;
      s.position.set(pos.x, pos.y, pos.z);
      scene.add(s);
      live.push({ s, t: 0, y: pos.y, at: s.position.clone(), off: new THREE.Vector3(), size, dur: 0.95 + Math.max(0, text.length - 8) * 0.05 });
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.t += dt / p.dur;
        if (p.t >= 1) {
          scene.remove(p.s);
          live.splice(i, 1);
          continue;
        }
        const k = p.t < 0.18 ? p.t / 0.18 : p.t > 0.75 ? (1 - p.t) / 0.25 : 1;
        p.at.y = p.y + 1.7 * (1 - (1 - p.t) ** 3);
        p.s.position.copy(p.at).add(p.off);
        const [w, h] = p.s.material.map.userData.size;
        p.s.scale.set(w * k * p.size, h * k * p.size, 1);
      }
      const camera = scene.userData.stage?.camera;
      if (camera && live.length > 1) makeRoom(camera);
    },
  };
}
