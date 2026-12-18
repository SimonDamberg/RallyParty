import * as THREE from 'three';
import { addSunLights } from '../engine.js';

export const SPACE_STYLE = {
  start: { color: '#ffffff', icon: 'GO', ink: '#ff4d5e' },
  blue: { color: '#3d8bff', icon: '+', ink: '#ffffff' },
  red: { color: '#ff4d5e', icon: '−', ink: '#ffffff' },
  lucky: { color: '#35c96a', icon: '?', ink: '#ffffff' },
  unlucky: { color: '#7a4dff', icon: '!', ink: '#ffffff' },
};
const TYPE_CODES = { S: 'start', B: 'blue', R: 'red', L: 'lucky', U: 'unlucky' };

// Board layout -------------------------------------------------------------
// Main loop: 30 spaces around the island. A shortcut over the pond bridge
// leaves the loop at space 8 and rejoins it at space 23.
const MAIN_TYPES = 'SBBRBLBRBB' + 'UBLBBRBBLB' + 'UBRBBLBRBB';
const SHORTCUT_TYPES = 'RLURLR';
const FORK_NODE = 8;
const MERGE_NODE = 23;
const TROPHY_CANDIDATES = [4, 13, 17, 21, 26, 33];
const RX = 20;
const RZ = 13;

function iconTexture(style) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = style.color;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 8;
  g.beginPath();
  g.arc(64, 64, 54, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = style.ink;
  g.font = `900 ${style.icon.length > 1 ? 44 : 78}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(style.icon, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function superellipse(theta, n = 3.2) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return new THREE.Vector3(
    RX * Math.sign(c) * Math.pow(Math.abs(c), 2 / n),
    0,
    RZ * Math.sign(s) * Math.pow(Math.abs(s), 2 / n),
  );
}

/** Evenly spaced points (by arc length) around the island loop. */
function loopPoints(count) {
  const samples = [];
  const N = 2000;
  for (let i = 0; i <= N; i++) samples.push(superellipse(Math.PI / 2 + (i / N) * Math.PI * 2));
  const cum = [0];
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + samples[i].distanceTo(samples[i - 1]));
  const total = cum[N];
  const pts = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (cum[j + 1] < target) j++;
    const f = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    pts.push(samples[j].clone().lerp(samples[j + 1], f));
  }
  return pts;
}

export class Board {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8fd6ff');
    this.scene.fog = new THREE.Fog('#8fd6ff', 70, 160);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.nodes = [];
    this.updaters = [];
    this.trophyNode = null;
    this.camTarget = new THREE.Vector3(0, 0, 0);
    this.camOffset = new THREE.Vector3(0, 34, 36);
    this._camLook = new THREE.Vector3();
    this._camPos = this.camTarget.clone().add(this.camOffset);
    this.orbit = 0; // >0 slowly orbits the camera (lobby / overview)
    this._orbitAngle = 0;

    addSunLights(this.scene, { size: 34 });
    this._buildGraph();
    this._buildTerrain();
    this._buildSpaces();
    this._buildDecor();
    this._buildTrophy();
  }

  // --- graph -------------------------------------------------------------
  _buildGraph() {
    if (MAIN_TYPES.length !== 30) throw new Error('board layout');
    const pts = loopPoints(MAIN_TYPES.length);
    pts.forEach((p, i) => {
      this.nodes.push({
        id: i,
        pos: p,
        type: TYPE_CODES[MAIN_TYPES[i]],
        next: [(i + 1) % pts.length],
      });
    });
    const a = this.nodes[FORK_NODE].pos;
    const b = this.nodes[MERGE_NODE].pos;
    const firstShort = this.nodes.length;
    for (let k = 0; k < SHORTCUT_TYPES.length; k++) {
      const f = (k + 1) / (SHORTCUT_TYPES.length + 1);
      const id = this.nodes.length;
      this.nodes.push({
        id,
        pos: a.clone().lerp(b, f),
        type: TYPE_CODES[SHORTCUT_TYPES[k]],
        next: [k === SHORTCUT_TYPES.length - 1 ? MERGE_NODE : id + 1],
        shortcut: true,
      });
    }
    const fork = this.nodes[FORK_NODE];
    fork.next = [FORK_NODE + 1, firstShort];
    fork.choices = ['Long way round', 'Shortcut over the bridge'];
    this.startNode = 0;
  }

  get trophyCandidates() {
    return TROPHY_CANDIDATES;
  }

  // --- terrain -------------------------------------------------------------
  _buildTerrain() {
    const s = this.scene;
    // Ocean
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(220, 64),
      new THREE.MeshStandardMaterial({ color: '#2fa8e0', roughness: 0.25, metalness: 0.1 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -1.2;
    water.receiveShadow = true;
    s.add(water);
    this.updaters.push((dt, t) => (water.position.y = -1.2 + Math.sin(t * 0.8) * 0.08));

    // Foam ring + sand + grass, all slightly squashed circles matching the loop.
    const ring = (r, h, y, color) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r * 1.04, h, 64),
        new THREE.MeshStandardMaterial({ color, roughness: 0.95 }),
      );
      m.scale.z = (RZ + 7) / (RX + 7);
      m.position.y = y;
      m.receiveShadow = true;
      s.add(m);
      return m;
    };
    ring(RX + 10.5, 0.2, -1.15, '#e9f7ff');
    ring(RX + 9.5, 1.2, -0.75, '#f3dc9b');
    ring(RX + 7, 0.6, -0.3, '#6fcf5a');

    // Path stones between connected spaces
    const stoneGeo = new THREE.CylinderGeometry(0.22, 0.25, 0.08, 8);
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#e8d6a8', roughness: 1 });
    for (const n of this.nodes) {
      for (const nid of n.next) {
        const m = this.nodes[nid];
        const d = n.pos.distanceTo(m.pos);
        const count = Math.max(1, Math.round(d / 1.1) - 2);
        for (let i = 1; i <= count; i++) {
          const stone = new THREE.Mesh(stoneGeo, stoneMat);
          stone.position.copy(n.pos).lerp(m.pos, i / (count + 1));
          stone.position.y = 0.02;
          stone.receiveShadow = true;
          s.add(stone);
        }
      }
    }

    // Central pond with a wooden bridge for the shortcut (aligned to the shortcut line)
    const fa = this.nodes[FORK_NODE].pos;
    const fb = this.nodes[MERGE_NODE].pos;
    const mid = fa.clone().lerp(fb, 0.5);
    const pondGroup = new THREE.Group();
    pondGroup.position.copy(mid);
    pondGroup.rotation.y = -Math.atan2(fb.z - fa.z, fb.x - fa.x);
    s.add(pondGroup);
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(6.5, 40),
      new THREE.MeshStandardMaterial({ color: '#3cb6ea', roughness: 0.2 }),
    );
    pond.scale.y = 0.75;
    pond.rotation.x = -Math.PI / 2;
    pond.position.y = 0.005;
    pondGroup.add(pond);
    const lily = new THREE.MeshStandardMaterial({ color: '#4caf50' });
    for (let i = 0; i < 6; i++) {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.5, 12), lily);
      pad.rotation.x = -Math.PI / 2;
      const a = (i / 6) * Math.PI * 2 + 0.4;
      pad.position.set(Math.cos(a) * 4.2, 0.02, Math.sin(a) * 3);
      if (Math.abs(pad.position.z) < 1.8) pad.position.z = 2.2 * Math.sign(pad.position.z || 1);
      pondGroup.add(pad);
    }
    const plankMat = new THREE.MeshStandardMaterial({ color: '#a8743f', roughness: 0.9 });
    for (let x = -7; x <= 7; x += 0.7) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 2.6), plankMat);
      plank.position.set(x, 0.06, 0);
      plank.castShadow = plank.receiveShadow = true;
      pondGroup.add(plank);
    }
    const railMat = new THREE.MeshStandardMaterial({ color: '#8a5a2b' });
    for (const z of [-1.3, 1.3]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.1, 0.1), railMat);
      rail.position.set(0, 0.7, z);
      pondGroup.add(rail);
      for (let x = -7; x <= 7; x += 2.33) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.7, 0.15), railMat);
        post.position.set(x, 0.35, z);
        post.castShadow = true;
        pondGroup.add(post);
      }
    }
  }

  _buildSpaces() {
    const textures = {};
    for (const [k, st] of Object.entries(SPACE_STYLE)) textures[k] = iconTexture(st);
    const sideGeo = new THREE.CylinderGeometry(1.05, 1.15, 0.28, 32);
    const topGeo = new THREE.CircleGeometry(1.05, 32);
    for (const n of this.nodes) {
      const st = SPACE_STYLE[n.type];
      const g = new THREE.Group();
      const side = new THREE.Mesh(
        sideGeo,
        new THREE.MeshStandardMaterial({ color: new THREE.Color(st.color).multiplyScalar(0.75) }),
      );
      side.position.y = 0.14;
      side.castShadow = side.receiveShadow = true;
      const top = new THREE.Mesh(topGeo, new THREE.MeshStandardMaterial({ map: textures[n.type], roughness: 0.5 }));
      top.rotation.x = -Math.PI / 2;
      top.position.y = 0.285;
      top.receiveShadow = true;
      g.add(side, top);
      g.position.copy(n.pos);
      n.surfaceY = 0.29;
      n.mesh = g;
      n.top = top;
      this.scene.add(g);
    }
    // Arrow sign at the fork
    const fork = this.nodes[FORK_NODE];
    const sign = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 2, 8),
      new THREE.MeshStandardMaterial({ color: '#8a5a2b' }),
    );
    post.position.y = 1;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.5, 0.1),
      new THREE.MeshStandardMaterial({ color: '#ffe08a' }),
    );
    board.position.y = 1.8;
    sign.add(post, board);
    sign.position.copy(fork.pos).add(new THREE.Vector3(-1.6, 0, 1.6));
    sign.rotation.y = 0.6;
    sign.traverse((o) => (o.castShadow = true));
    this.scene.add(sign);
  }

  _buildDecor() {
    const s = this.scene;
    const rnd = mulberry32(7);
    const fa = this.nodes[FORK_NODE].pos;
    const fb = this.nodes[MERGE_NODE].pos;
    const nearPath = (x, z, r) => {
      for (const n of this.nodes) if (Math.hypot(n.pos.x - x, n.pos.z - z) < r) return true;
      if (distToSegment(x, z, fa, fb) < 2.2) return true; // shortcut line
      if (Math.hypot(x, z / 0.75) < 7.5) return true; // pond
      return false;
    };
    // Hills
    const hillMat = new THREE.MeshStandardMaterial({ color: '#5cbf4e', roughness: 1, flatShading: true });
    for (const [x, z, r, h] of [
      [-9, -7, 4.2, 3],
      [10, 7, 3.6, 2.4],
      [-31, -4, 5, 4.5],
      [30, -8, 4.5, 4],
    ]) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
      hill.scale.y = h / r;
      hill.position.set(x, -0.05, z);
      hill.castShadow = hill.receiveShadow = true;
      s.add(hill);
    }
    // Trees
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 1.2, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#8a5a2b' });
    const leafGeo = new THREE.IcosahedronGeometry(0.95, 0);
    const leafMats = ['#2e9e4f', '#3fb25a', '#58c46b'].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true }),
    );
    const palmLeaf = new THREE.ConeGeometry(0.25, 2.2, 4);
    let placed = 0;
    for (let tries = 0; tries < 900 && placed < 70; tries++) {
      const x = (rnd() * 2 - 1) * (RX + 6);
      const z = (rnd() * 2 - 1) * (RZ + 6);
      const ell = (x / (RX + 6.5)) ** 2 + (z / (RZ + 5.5)) ** 2;
      if (ell > 1 || nearPath(x, z, 2.3)) continue;
      const tree = new THREE.Group();
      const sc = 0.7 + rnd() * 0.7;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.6;
      tree.add(trunk);
      if (ell > 0.75 && rnd() < 0.6) {
        // palm tree near the beach
        trunk.scale.set(0.8, 2.2, 0.8);
        trunk.position.y = 1.3;
        for (let i = 0; i < 5; i++) {
          const leaf = new THREE.Mesh(palmLeaf, leafMats[1]);
          leaf.position.y = 2.6;
          leaf.rotation.set(Math.PI / 2.6, (i / 5) * Math.PI * 2, 0, 'YXZ');
          leaf.translateY(1);
          tree.add(leaf);
        }
      } else {
        const leaves = new THREE.Mesh(leafGeo, leafMats[Math.floor(rnd() * 3)]);
        leaves.position.y = 1.7;
        leaves.rotation.y = rnd() * 3;
        tree.add(leaves);
      }
      tree.traverse((o) => (o.castShadow = true));
      tree.position.set(x, 0, z);
      tree.scale.setScalar(sc);
      s.add(tree);
      placed++;
    }
    // Rocks and flowers
    const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#9aa4ad', flatShading: true });
    const flowerGeo = new THREE.SphereGeometry(0.12, 6, 4);
    const flowerMats = ['#ff6fcf', '#fff27a', '#ffffff', '#ff8a3d'].map(
      (c) => new THREE.MeshStandardMaterial({ color: c }),
    );
    for (let i = 0; i < 160; i++) {
      const x = (rnd() * 2 - 1) * (RX + 6);
      const z = (rnd() * 2 - 1) * (RZ + 6);
      if ((x / (RX + 6.5)) ** 2 + (z / (RZ + 5.5)) ** 2 > 1 || nearPath(x, z, 1.4)) continue;
      if (i % 4 === 0) {
        const r = new THREE.Mesh(rockGeo, rockMat);
        r.position.set(x, 0.1, z);
        r.scale.setScalar(0.5 + rnd());
        r.rotation.set(rnd() * 3, rnd() * 3, 0);
        r.castShadow = true;
        s.add(r);
      } else {
        const f = new THREE.Mesh(flowerGeo, flowerMats[i % 4]);
        f.position.set(x, 0.1, z);
        s.add(f);
      }
    }
    // A few clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
    for (let i = 0; i < 7; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1.5 + rnd() * 1.5, 10, 8), cloudMat);
        puff.position.set(j * 2 - 3, rnd(), rnd() * 1.5);
        cloud.add(puff);
      }
      const a = (i / 7) * Math.PI * 2;
      cloud.position.set(Math.cos(a) * 55, 18 + rnd() * 8, Math.sin(a) * 45 - 10);
      s.add(cloud);
      const speed = 0.3 + rnd() * 0.4;
      this.updaters.push((dt) => {
        cloud.position.x += speed * dt;
        if (cloud.position.x > 80) cloud.position.x = -80;
      });
    }
  }

  _buildTrophy() {
    const g = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({
      color: '#ffcf33',
      metalness: 0.25,
      roughness: 0.3,
      emissive: '#b37a00',
      emissiveIntensity: 0.4,
    });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 0.8, 24, 1, true), gold);
    cup.position.y = 1.1;
    const cupBottom = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 8), gold);
    cupBottom.position.y = 0.72;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 8), gold);
    stem.position.y = 0.45;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.2, 16), gold);
    base.position.y = 0.2;
    g.add(cup, cupBottom, stem, base);
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16, Math.PI), gold);
      h.position.set(side * 0.55, 1.15, 0);
      h.rotation.z = side * -Math.PI / 2;
      g.add(h);
    }
    g.traverse((o) => (o.castShadow = true));
    const glow = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.5, 32),
      new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: 0.7, side: THREE.DoubleSide }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.32;
    const holder = new THREE.Group();
    g.position.y = 1.4;
    holder.add(g, glow);
    this.scene.add(holder);
    this.trophy = holder;
    holder.visible = false;
    this.updaters.push((dt, t) => {
      g.rotation.y += dt * 1.5;
      g.position.y = 1.4 + Math.sin(t * 2.5) * 0.15;
      glow.material.opacity = 0.45 + Math.sin(t * 4) * 0.25;
      glow.scale.setScalar(1 + Math.sin(t * 4) * 0.05);
    });
  }

  placeTrophy(nodeId) {
    this.trophyNode = nodeId;
    this.trophy.visible = true;
    this.trophy.position.copy(this.nodes[nodeId].pos);
  }

  // --- camera --------------------------------------------------------------
  overview() {
    this.camTarget.set(0, 0, 1);
    this.camOffset.set(0, 36, 34);
  }

  follow(pos, close = false) {
    this.camTarget.copy(pos);
    if (close) this.camOffset.set(0, 12, 10);
    else this.camOffset.set(0, 18, 16);
  }

  snapCamera() {
    this._camLook.copy(this.camTarget);
    this._camPos.copy(this.camTarget).add(this.camOffset);
  }

  update(dt, t) {
    for (const u of this.updaters) u(dt, t);
    const k = 1 - Math.exp(-dt * 3);
    let desired = this.camTarget.clone().add(this.camOffset);
    if (this.orbit) {
      this._orbitAngle += dt * this.orbit;
      const off = this.camOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(this._orbitAngle) * 0.6);
      desired = this.camTarget.clone().add(off);
    }
    this._camPos.lerp(desired, k);
    this._camLook.lerp(this.camTarget, k);
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._camLook);
  }

  /** Small offset so several characters can share a space. */
  slotOffset(index, count) {
    if (count <= 1) return new THREE.Vector3();
    const a = (index / count) * Math.PI * 2 + Math.PI / 4;
    return new THREE.Vector3(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55);
  }
}

/** The number block that hovers over a player's head while they roll. */
export class DiceBlock {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 128;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.4 });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), mat);
    this.mesh.castShadow = true;
    this.mesh.visible = false;
    this.value = 1;
    this.rolling = false;
    this._acc = 0;
    this.draw(1);
  }
  draw(n) {
    const g = this.canvas.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 128, 128);
    grd.addColorStop(0, '#fff6c2');
    grd.addColorStop(1, '#ffc93c');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#e08a00';
    g.lineWidth = 10;
    g.strokeRect(5, 5, 118, 118);
    g.fillStyle = '#5a3200';
    g.font = '900 76px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 64, 70);
    this.texture.needsUpdate = true;
  }
  start(max = 10) {
    this.max = max;
    this.rolling = true;
    this.mesh.visible = true;
    this.mesh.scale.setScalar(1);
  }
  stop() {
    this.rolling = false;
    this.value = 1 + Math.floor(Math.random() * this.max);
    this.draw(this.value);
    this.mesh.rotation.set(0, 0, 0);
    return this.value;
  }
  update(dt, t) {
    if (!this.mesh.visible) return;
    if (this.rolling) {
      this._acc += dt;
      if (this._acc > 0.06) {
        this._acc = 0;
        this.draw(1 + Math.floor(Math.random() * this.max));
      }
      this.mesh.rotation.y += dt * 3;
      this.mesh.rotation.x = Math.sin(t * 5) * 0.2;
    }
  }
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distToSegment(x, z, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
}
