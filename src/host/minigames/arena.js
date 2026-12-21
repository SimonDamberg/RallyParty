// Dressing for the minigame arenas: the clay maps' grandstands and crowds, marquee tents,
// tyre stacks, flags, spectators, a pit building, and their houses, windmills, balloons,
// trees and hills, placed around each minigame's play area so every arena is as lived-in as
// the board. Static pieces are merged per material (a few draw calls); moving ones (windmill
// sails, balloons, boats, waving flags, the crowds when they cheer) run on the scene's
// updaters, which clayMinigame() steps every frame.
import * as THREE from 'three';
import { Batch, clay, squish } from '../world/clay/kit.js';
import { CLAY } from '../world/clay/world.js';
import { clayGrandstand } from '../world/clay/parts.js';
import * as P from '../world/clay/props.js';
import { bannerTexture } from '../world/textures.js';

const { M, G, roundBox } = P;
const SKIN = ['#f3cfb1', '#e2ab84', '#b97c54', '#8a5a3c', '#ffe1c6'];

/** A small seeded random, so an arena looks the same every time. */
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The y rotation that turns a grandstand (or a person) to face the direction (fx, fz). */
export const facing = (fx, fz) => Math.atan2(-fx, -fz);

export class Arena {
  /**
   * @param {THREE.Scene} scene the minigame's scene
   * @param {object} o
   * @param {number} [o.seed] for the random bits (the same arena every time)
   * @param {object} [o.T] the clay palette
   * @param {THREE.Object3D} [o.root] where the meshes go (the scene by default)
   */
  constructor(scene, { seed = 11, T = CLAY, root = null } = {}) {
    this.scene = scene;
    // Meshes go into `root` (a group that scrolls, or is rebuilt per round); the moving bits
    // still run on the scene's updaters.
    this.root = root || scene;
    this.T = T;
    this.R = seeded(seed);
    this.batch = new Batch();
    // This arena's moving bits, run from the scene's updaters (clayMinigame steps those) until
    // drop() takes them out again.
    this.updaters = [];
    this.tick = (dt, t) => {
      for (const fn of this.updaters) fn(dt, t);
    };
    (scene.userData.updaters ||= []).push(this.tick);
    this.ctx = {
      scene: this.root,
      T,
      R: this.R,
      updaters: this.updaters,
      add: (geo, color, m) => this.batch.add(geo, typeof color === 'string' ? clay(color) : color, m),
    };
    this.taken = []; // [x, z, r]: kept clear of scattered props
    // The grandstands come from the board; they cheer while the scene says so (the finish).
    this.board = {
      scene,
      updaters: this.updaters,
      _occluder() {},
      get cheering() {
        return !!scene.userData.cheering;
      },
    };
  }

  /** Stop this arena's moving bits (its meshes go when their root is cleared). */
  drop() {
    const list = this.scene.userData.updaters || [];
    const i = list.indexOf(this.tick);
    if (i >= 0) list.splice(i, 1);
  }

  /** Keep a circle clear of scattered props. */
  keep(x, z, r) {
    this.taken.push([x, z, r]);
    return this;
  }

  isFree(x, z, r) {
    return this.taken.every(([tx, tz, tr]) => (tx - x) ** 2 + (tz - z) ** 2 > (tr + r) ** 2);
  }

  /** A grandstand of length `len` with its crowd, facing the direction (fx, fz). */
  stand(x, z, fx, fz, len = 14, { y = 0 } = {}) {
    const ry = facing(fx, fz);
    const g = clayGrandstand(this.board, new THREE.Vector3(x, y, z), ry, len, this.T);
    // Its tiers, roof and posts merge with the rest of the dressing (a few draw calls instead
    // of dozens); only the crowd stays its own mesh, so it can jump.
    g.updateMatrixWorld(true);
    const plain = g.children.filter((o) => o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material));
    for (const o of plain) {
      this.batch.add(o.geometry, o.material, o.matrixWorld);
      g.remove(o);
    }
    this.root.add(g);
    // keep its footprint clear (it reaches about 6.5 m back from its front)
    const back = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    const along = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    for (let a = -len / 2; a <= len / 2 + 0.1; a += 3) this.keep(x + along.x * a + back.x * 3, z + along.z * a + back.z * 3, 4.2);
    return this;
  }

  /** A marquee tent with a striped roof; its open front faces (fx, fz). */
  tent(x, z, fx = 0, fz = 1, { w = 4, d = 4, color = null } = {}) {
    const { T, R } = this;
    const ry = facing(fx, fz) + Math.PI;
    const m = M(x, 0, z, { ry });
    const put = (geo, col, lm) => this.ctx.add(geo, col, m.clone().multiply(lm));
    const roof = color || P.pick(R, T.awning || ['#d6533f', '#f4ede1']);
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
      put(G('tentPost', () => new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6)), '#f4ede1', M((px * w) / 2, 1.2, (pz * d) / 2));
    put(G('tentRoof', () => squish(new THREE.ConeGeometry(Math.SQRT1_2 * 1.08, 0.75, 4, 1).rotateY(Math.PI / 4), 0.02, 3)), roof, M(0, 2.75, 0, { sx: w, sz: d, sy: 1.6 }));
    put(G('tentValance', () => roundBox(1, 0.35, 1, 0.05)), '#f4ede1', M(0, 2.25, 0, { sx: w + 0.1, sz: d + 0.1 }));
    // back and side walls, a table inside
    put(G('tentWall', () => roundBox(1, 1, 0.08, 0.03)), '#f4ede1', M(0, 1.1, -d / 2, { sx: w, sy: 2.1 }));
    put(G('tentTable', () => roundBox(1, 0.12, 0.7, 0.04)), '#a0703f', M(0, 0.85, -d / 4, { sx: w * 0.7 }));
    put(G('tentLeg', () => new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5)), '#8a5a3c', M(-w * 0.3, 0.4, -d / 4));
    put(G('tentLeg', () => new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5)), '#8a5a3c', M(w * 0.3, 0.4, -d / 4));
    this.keep(x, z, Math.max(w, d) * 0.75);
    return this;
  }

  /** A stack of old tyres (the barrier kind): `n` high, in a little cluster. */
  tyres(x, z, { n = 3, cluster = 1, band = null } = {}) {
    const { R } = this;
    for (let k = 0; k < cluster; k++) {
      const a = (k / cluster) * Math.PI * 2 + R();
      const r = cluster > 1 ? 0.62 : 0;
      const h = Math.max(1, n - (k % 2));
      for (let i = 0; i < h; i++) {
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        this.ctx.add(G('tyre', () => squish(new THREE.TorusGeometry(0.42, 0.2, 8, 18).rotateX(Math.PI / 2), 0.02, 4)), '#3b3438', M(px, 0.2 + i * 0.36, pz, { ry: R() * 3 }));
        if (band && i === h - 1) this.ctx.add(G('tyreBand', () => new THREE.TorusGeometry(0.42, 0.06, 6, 18).rotateX(Math.PI / 2)), band, M(px, 0.4 + i * 0.36, pz));
      }
    }
    this.keep(x, z, 1.1);
    return this;
  }

  /** A flagpole with a flag waving in the wind. */
  flag(x, z, { color = null, h = 5, s = 1, y = 0 } = {}) {
    const { R, T } = this;
    this.ctx.add(G('flagPole', () => new THREE.CylinderGeometry(0.06, 0.08, 1, 6)), '#f4ede1', M(x, y + h / 2, z, { sy: h }));
    this.ctx.add(G('flagKnob', () => new THREE.SphereGeometry(0.12, 8, 6)), T.gold || '#e8b730', M(x, y + h + 0.05, z));
    const geo = new THREE.PlaneGeometry(1.5 * s, 0.95 * s, 8, 1);
    geo.translate(0.75 * s, 0, 0);
    const cloth = new THREE.Mesh(geo, clay(color || P.pick(R, T.crowd), { side: THREE.DoubleSide }));
    cloth.position.set(x, y + h - 0.55 * s, z);
    cloth.rotation.y = R() * Math.PI * 2;
    this.root.add(cloth);
    const pos = geo.attributes.position;
    const base = Float32Array.from(pos.array);
    const ph = R() * 6;
    this.updaters.push((dt, t) => {
      for (let i = 0; i < pos.count; i++) {
        const u = base[i * 3] / (1.5 * s);
        pos.array[i * 3 + 2] = Math.sin(t * 5 + ph + u * 4) * 0.16 * u * s;
      }
      pos.needsUpdate = true;
    });
    this.keep(x, z, 0.6);
    return this;
  }

  /**
   * Spectators standing in a loose group around (x, z), facing (fx, fz), some waving flags.
   * They jump while the scene cheers.
   */
  people(x, z, { n = 8, spread = 3, fx = 0, fz = 1, flags = 0.3, y = 0 } = {}) {
    const { R, T } = this;
    const body = new THREE.InstancedMesh(G('fanBody', () => squish(new THREE.CapsuleGeometry(0.24, 0.5, 4, 10), 0.03, 2)), clay('#ffffff'), n);
    const head = new THREE.InstancedMesh(G('fanHead', () => new THREE.SphereGeometry(0.22, 12, 10)), clay('#ffffff'), n);
    const col = new THREE.Color();
    const fans = [];
    const ry = facing(fx, fz) + Math.PI;
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2;
      const r = Math.sqrt(R()) * spread;
      fans.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r * 0.6, ph: R() * 6, s: 0.85 + R() * 0.3 });
      body.setColorAt(i, col.set(P.pick(R, T.crowd)));
      head.setColorAt(i, col.set(SKIN[Math.floor(R() * SKIN.length)]));
    }
    const o = new THREE.Object3D();
    const place = (t) => {
      fans.forEach((f, i) => {
        const hop = t == null ? 0 : Math.max(0, Math.sin(t * 11 + f.ph)) * 0.35;
        o.position.set(f.x, y + 0.5 * f.s + hop, f.z);
        o.rotation.set(0, ry, 0);
        o.scale.setScalar(f.s);
        o.updateMatrix();
        body.setMatrixAt(i, o.matrix);
        o.position.y = y + 1.12 * f.s + hop;
        o.updateMatrix();
        head.setMatrixAt(i, o.matrix);
      });
      body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
    };
    place(null);
    this.root.add(body, head);
    for (const f of fans) if (R() < flags) this.flag(f.x + 0.3, f.z, { h: 1.9, s: 0.55, y });
    let was = false;
    this.updaters.push((dt, t) => {
      const on = !!this.scene.userData.cheering;
      if (on) place(t);
      else if (was) place(null);
      was = on;
    });
    this.keep(x, z, spread + 0.6);
    return this;
  }

  /**
   * A pit building: a long low block of garages with a roof terrace of fans, facing (fx, fz).
   */
  pitBuilding(x, z, fx, fz, { len = 24, h = 4.2, color = null } = {}) {
    const { T, R } = this;
    const ry = facing(fx, fz);
    const m = M(x, 0, z, { ry });
    const put = (geo, col, lm) => this.ctx.add(geo, col, m.clone().multiply(lm));
    const d = 7;
    put(G('pitBlock', () => squish(roundBox(1, 1, 1, 0.06), 0.015, 3)), color || '#f1ebe1', M(0, h / 2, d / 2, { sx: len, sy: h, sz: d }));
    put(G('pitRoof', () => roundBox(1, 1, 1, 0.08)), T.brand || '#830017', M(0, h + 0.15, d / 2, { sx: len + 0.6, sy: 0.3, sz: d + 0.6 }));
    const doors = Math.max(2, Math.round(len / 4));
    for (let i = 0; i < doors; i++) {
      const dx = -len / 2 + (i + 0.5) * (len / doors);
      put(G('pitDoor', () => roundBox(1, 1, 0.12, 0.05)), i % 2 ? '#3a3236' : '#4a4246', M(dx, 1.35, -0.02, { sx: (len / doors) * 0.72, sy: 2.7 }));
      put(G('pitSign', () => roundBox(1, 1, 0.1, 0.04)), P.pick(R, T.crowd), M(dx, 3.25, -0.04, { sx: (len / doors) * 0.6, sy: 0.55 }));
    }
    // terrace railing and fans on the roof
    put(G('pitRail', () => roundBox(1, 0.08, 0.08, 0.03)), '#f4ede1', M(0, h + 1.2, 0.35, { sx: len }));
    for (let i = 0; i <= Math.round(len / 2.5); i++) put(G('pitRailPost', () => new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5)), '#f4ede1', M(-len / 2 + i * 2.5, h + 0.75, 0.35));
    const fan = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    const back = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    // fans on the roof terrace
    const taken = this.taken.length;
    for (let i = 0; i < Math.round(len / 7); i++) {
      const a = -len / 2 + 3 + i * 7 + R() * 2;
      this.people(x + fan.x * a + back.x * 1.4, z + fan.z * a + back.z * 1.4, { n: 5, spread: 1.4, fx, fz, flags: 0.4, y: h + 0.3 });
    }
    this.taken.length = taken;
    for (let a = -len / 2; a <= len / 2; a += 4) this.keep(x + fan.x * a + back.x * 3.5, z + fan.z * a + back.z * 3.5, 4.5);
    return this;
  }

  /**
   * Run `fn(this)` with every static prop it places lifted by `y` (trees on a slope, fans'
   * flowers on a pier). Props with their own meshes (balloons, boats, flags) take a y instead.
   */
  lifted(y, fn) {
    const add = this.ctx.add;
    const up = new THREE.Matrix4().makeTranslation(0, y, 0);
    this.ctx.add = (geo, col, m) => add(geo, col, up.clone().multiply(m));
    try {
      fn(this);
    } finally {
      this.ctx.add = add;
    }
    return this;
  }

  /** A banner on two posts (a hoarding), its printed side facing (fx, fz). */
  banner(x, z, fx, fz, { text = 'RALLYPARTY', w = 6, h = 1.1, y = 0, lift = 1.2, bg = null, fg = '#fbf6ee' } = {}) {
    const { T } = this;
    const ry = facing(fx, fz) + Math.PI;
    const m = M(x, y, z, { ry });
    const put = (geo, col, lm) => this.ctx.add(geo, col, m.clone().multiply(lm));
    for (const sx of [-1, 1]) put(G('bannerPost', () => new THREE.CylinderGeometry(0.07, 0.08, 1, 6)), '#f4ede1', M((sx * w) / 2, (lift + h) / 2, 0, { sy: lift + h }));
    put(G('bannerBack', () => roundBox(1, 1, 0.1, 0.04)), '#eee6da', M(0, lift + h / 2, -0.03, { sx: w + 0.15, sy: h + 0.15 }));
    const tex = bannerTexture(text, { w: 1024, h: Math.round((1024 * h) / w), bg: bg || T.brand || '#830017', fg, accent: T.gold || '#e7b23e' });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), clay('#ffffff', { role: 'decal', map: tex }));
    face.applyMatrix4(m.clone().multiply(M(0, lift + h / 2, 0.03)));
    this.root.add(face);
    this.keep(x, z, w / 2 + 0.4);
    return this;
  }

  /** A traffic cone. */
  cone(x, z, { s = 1, y = 0 } = {}) {
    this.ctx.add(G('coneBody', () => squish(new THREE.ConeGeometry(0.26, 0.7, 12), 0.02, 2)), '#ee7a2f', M(x, y + 0.38 * s, z, { s }));
    this.ctx.add(G('coneBand', () => new THREE.CylinderGeometry(0.15, 0.19, 0.12, 12)), '#fbf6ee', M(x, y + 0.42 * s, z, { s }));
    this.ctx.add(G('coneFoot', () => roundBox(0.6, 0.08, 0.6, 0.03)), '#ee7a2f', M(x, y + 0.04 * s, z, { s }));
    return this;
  }

  /** A rolling tool chest in a team colour, its drawers facing (fx, fz). */
  toolChest(x, z, fx = 0, fz = 1, { color = null, h = 1.2 } = {}) {
    const ry = facing(fx, fz) + Math.PI;
    const m = M(x, 0, z, { ry });
    const put = (geo, col, lm) => this.ctx.add(geo, col, m.clone().multiply(lm));
    const c = color || P.pick(this.R, ['#d6533f', '#4b86c7', '#3a3236']);
    put(G('chestBody', () => squish(roundBox(1.3, 1, 0.65, 0.06), 0.015, 2)), c, M(0, 0.2 + h / 2, 0, { sy: h }));
    for (let i = 0; i < 4; i++) put(G('chestDrawer', () => roundBox(1.12, 0.05, 0.05, 0.02)), '#d9d4cd', M(0, 0.32 + ((i + 0.6) * h) / 4.4, 0.34));
    for (const sx of [-0.5, 0.5]) put(G('chestWheel', () => new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10).rotateX(Math.PI / 2)), '#3b3438', M(sx, 0.09, 0.22));
    this.keep(x, z, 0.9);
    return this;
  }

  /** A workbench with a vice and some tins on it. */
  workbench(x, z, fx = 0, fz = 1, { w = 2.6 } = {}) {
    const ry = facing(fx, fz) + Math.PI;
    const m = M(x, 0, z, { ry });
    const put = (geo, col, lm) => this.ctx.add(geo, col, m.clone().multiply(lm));
    put(G('benchTop', () => roundBox(1, 0.12, 0.9, 0.04)), '#a0703f', M(0, 0.95, 0, { sx: w }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(G('benchLeg', () => roundBox(0.1, 0.9, 0.1, 0.03)), '#6b5f58', M((sx * (w - 0.3)) / 2, 0.45, sz * 0.33));
    put(G('benchShelf', () => roundBox(1, 0.06, 0.7, 0.02)), '#8a6a4a', M(0, 0.25, 0, { sx: w - 0.3 }));
    put(G('vice', () => roundBox(0.3, 0.25, 0.2, 0.04)), '#4b86c7', M(-w / 2 + 0.35, 1.13, 0.25));
    for (let i = 0; i < 3; i++) put(G('tin', () => new THREE.CylinderGeometry(0.13, 0.13, 0.24, 10)), P.pick(this.R, this.T.crowd), M(0.2 + i * 0.32, 1.13, -0.1));
    this.keep(x, z, w / 2 + 0.3);
    return this;
  }

  /**
   * A flat panel on a wall (a poster, a team board, a tool board), facing (fx, fz), with an
   * optional printed text.
   */
  poster(x, y, z, fx, fz, { w = 2, h = 2.8, color = null, text = null, fg = '#fbf6ee', frame = '#3a3236' } = {}) {
    const ry = facing(fx, fz) + Math.PI;
    const m = M(x, y, z, { ry });
    this.ctx.add(G('posterFrame', () => roundBox(1, 1, 0.08, 0.03)), frame, m.clone().multiply(M(0, 0, 0, { sx: w + 0.16, sy: h + 0.16 })));
    if (text) {
      const tex = bannerTexture(text, { w: 512, h: Math.max(64, Math.round((512 * h) / w)), bg: color || this.T.brand || '#830017', fg, accent: this.T.gold || '#e7b23e' });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), clay('#ffffff', { role: 'decal', map: tex }));
      face.applyMatrix4(m.clone().multiply(M(0, 0, 0.05)));
      this.root.add(face);
    } else this.ctx.add(G('posterFace', () => roundBox(1, 1, 0.06, 0.02)), color || P.pick(this.R, this.T.crowd), m.clone().multiply(M(0, 0, 0.03, { sx: w, sy: h })));
    return this;
  }

  // --- the clay maps' props ------------------------------------------------------------
  tree(x, z, o = {}) {
    P.tree(this.ctx, x, z, { s: 0.9 + this.R() * 0.5, kind: P.pick(this.R, ['round', 'round', 'pine', 'poplar', 'apple', 'birch']), ...o });
    return this.keep(x, z, 1.5 * (o.s || 1));
  }
  bush(x, z, o = {}) {
    P.bush(this.ctx, x, z, { s: 0.8 + this.R() * 0.6, ...o });
    return this.keep(x, z, 1);
  }
  rock(x, z, o = {}) {
    P.rock(this.ctx, x, z, { s: 0.5 + this.R() * 0.6, ...o });
    return this.keep(x, z, 0.9);
  }
  flowers(x, z, o = {}) {
    P.flowers(this.ctx, x, z, o);
    return this;
  }
  tuft(x, z, o = {}) {
    P.tuft(this.ctx, x, z, o);
    return this;
  }

  /** A line of red and white kerb blocks from (ax, az) to (bx, bz). */
  kerb(ax, az, bx, bz, { w = 0.7, len = 1.2, colors = ['#e4503f', '#f4ede1'] } = {}) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(d / len));
    const ry = Math.atan2(-(bz - az), bx - ax);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      this.ctx.add(G('kerbBlock', () => roundBox(1, 0.1, 1, 0.03)), colors[i % 2], M(ax + (bx - ax) * t, 0.03, az + (bz - az) * t, { ry, sx: (d / n) * 0.97, sz: w }));
    }
    return this;
  }

  /** A photographer's camera on a tripod, the lens towards (fx, fz), its owner standing behind. */
  tripod(x, z, fx, fz) {
    const m = M(x, 0, z, { ry: facing(fx, fz) + Math.PI });
    const put = (geo, col, lm) => this.ctx.add(geo, col, m.clone().multiply(lm));
    const top = new THREE.Vector3(0, 1.24, 0);
    const up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      const foot = new THREE.Vector3(Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42);
      const along = top.clone().sub(foot);
      const lm = new THREE.Matrix4().compose(foot.clone().add(top).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, along.clone().normalize()), new THREE.Vector3(1, along.length(), 1));
      put(G('tripodLeg', () => new THREE.CylinderGeometry(0.03, 0.04, 1, 6)), '#3a3236', lm);
    }
    put(G('camBody', () => roundBox(0.46, 0.34, 0.3, 0.06)), '#2e2a2c', M(0, 1.42, 0));
    put(G('camHood', () => roundBox(0.2, 0.08, 0.16, 0.03)), '#2e2a2c', M(0, 1.62, -0.02));
    put(G('camLens', () => new THREE.CylinderGeometry(0.12, 0.14, 0.46, 14).rotateX(Math.PI / 2)), '#4a4548', M(0, 1.43, 0.36));
    put(G('camGlass', () => new THREE.CircleGeometry(0.1, 14)), '#8cc4e4', M(0, 1.43, 0.595));
    this.people(x - fx * 0.75, z - fz * 0.75, { n: 1, spread: 0, fx, fz, flags: 0 });
    return this.keep(x, z, 1);
  }
  house(x, z, fx, fz, o = {}) {
    const { T, R } = this;
    P.house(this.ctx, x, z, facing(fx, fz) + Math.PI, { wall: P.pick(R, T.walls), roof: P.pick(R, T.roofs), ...o });
    return this.keep(x, z, 3.2 * (o.s || 1));
  }
  barn(x, z, fx, fz, o = {}) {
    P.barn(this.ctx, x, z, facing(fx, fz) + Math.PI, o);
    return this.keep(x, z, 5 * (o.s || 1));
  }
  silo(x, z, o = {}) {
    P.silo(this.ctx, x, z, o);
    return this.keep(x, z, 1.8);
  }
  windmill(x, z, fx, fz, o = {}) {
    P.windmill(this.ctx, x, z, facing(fx, fz) + Math.PI, o);
    return this.keep(x, z, 2.6 * (o.s || 1));
  }
  haybale(x, z, o = {}) {
    P.haybale(this.ctx, x, z, { ry: this.R() * 3, ...o });
    return this.keep(x, z, 1);
  }
  sheep(x, z, o = {}) {
    P.sheep(this.ctx, x, z, { ry: this.R() * 6, ...o });
    return this;
  }
  field(x, z, ry, o = {}) {
    P.field(this.ctx, x, z, ry, o);
    return this.keep(x, z, Math.max(o.w || 10, o.d || 7) * 0.6);
  }
  balloon(x, y, z, o = {}) {
    // Over an arena its shadow would only be a dark blot drifting across the play.
    P.balloon(this.ctx, x, y, z, o).traverse((m) => (m.castShadow = false));
    return this;
  }
  cloud(x, y, z, o = {}) {
    P.cloud(this.ctx, x, y, z, { s: 1.3 + this.R() * 0.9, ...o });
    return this;
  }
  hill(x, z, o = {}) {
    P.hill(this.ctx, x, z, { r: 8 + this.R() * 7, h: 3 + this.R() * 3, ...o });
    return this.keep(x, z, (o.r || 10) * 0.8);
  }
  mountain(x, z, o = {}) {
    P.mountain(this.ctx, x, z, o);
    return this;
  }
  pond(x, z, o = {}) {
    P.pond(this.ctx, x, z, o);
    return this.keep(x, z, Math.max(o.rx || 5, o.rz || 4) + 1);
  }
  fence(pts, o = {}) {
    P.fence(this.ctx, pts, o);
    return this;
  }
  bunting(x0, z0, x1, z1, o = {}) {
    P.bunting(this.ctx, x0, z0, x1, z1, o);
    return this;
  }
  boat(x, z, o = {}) {
    P.boat(this.ctx, x, z, { ry: this.R() * 6, ...o });
    return this;
  }
  islet(x, y, z, o = {}) {
    P.islet(this.ctx, x, y, z, o);
    return this;
  }
  lighthouse(x, z, o = {}) {
    P.lighthouse(this.ctx, x, z, o);
    return this;
  }
  cabin(x, z, fx, fz, o = {}) {
    P.cabin(this.ctx, x, z, facing(fx, fz) + Math.PI, o);
    return this.keep(x, z, 3);
  }
  umbrella(x, z, o = {}) {
    P.umbrella(this.ctx, x, z, o);
    return this;
  }

  /**
   * Scatter trees, bushes and rocks over the box x0..x1 × z0..z1 wherever `free(x, z, r)`
   * lets a prop of radius r stand (and nothing placed so far is in the way). `density` is
   * props per 100 m²; `hills` round hills go in first; `mix` sets the shares of trees,
   * bushes and rocks.
   */
  scatter({ x0, x1, z0, z1, free = () => true, density = 0.8, hills = 0, mix = [0.5, 0.35, 0.15], kinds = null, flowers = 0 }) {
    const { R } = this;
    const spot = (r) => {
      for (let k = 0; k < 24; k++) {
        const x = x0 + R() * (x1 - x0);
        const z = z0 + R() * (z1 - z0);
        if (free(x, z, r) && this.isFree(x, z, r)) return [x, z];
      }
      return null;
    };
    for (let i = 0; i < hills; i++) {
      const p = spot(10);
      if (p) this.hill(p[0], p[1]);
    }
    const n = Math.round(((x1 - x0) * (z1 - z0) * density) / 100);
    for (let i = 0; i < n; i++) {
      const roll = R();
      const kind = roll < mix[0] ? 'tree' : roll < mix[0] + mix[1] ? 'bush' : 'rock';
      const p = spot({ tree: 1.6, bush: 1, rock: 0.8 }[kind]);
      if (!p) continue;
      if (kind === 'tree') this.tree(p[0], p[1], kinds ? { kind: P.pick(R, kinds) } : {});
      else if (kind === 'bush') this.bush(p[0], p[1]);
      else this.rock(p[0], p[1]);
    }
    for (let i = 0; i < flowers; i++) {
      const p = spot(0.6);
      if (p) this.flowers(p[0], p[1], { n: 4 + Math.floor(R() * 4) });
    }
    return this;
  }

  /** Clouds over the box, at heights in `y`. */
  clouds(n, { x0, x1, z0, z1, y = [12, 19] }) {
    const { R } = this;
    for (let i = 0; i < n; i++) this.cloud(x0 + R() * (x1 - x0), y[0] + R() * (y[1] - y[0]), z0 + R() * (z1 - z0));
    return this;
  }

  /**
   * Build the merged scenery. The arenas' shadow maps only cover the play area, so the
   * dressing doesn't cast into them by default.
   */
  done({ castShadow = false } = {}) {
    this.batch.build(this.root, { castShadow, receiveShadow: false, lab: 'mg-scenery' });
    return this;
  }
}
