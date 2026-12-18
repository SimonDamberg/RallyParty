// The world around the circuit: a stylised Uppsala.
//
//   north  – Fyrisån with bridges and Valborg rafts, then the old town:
//            Domkyrkan (the cathedral), Gustavianum, University Hall and
//            blocks of plastered town houses
//   west   – Uppsala Castle on its ridge, villa streets
//   east   – the royal mounds and church of Gamla Uppsala, rapeseed fields,
//            Falu-red farms
//   around – birch and spruce woods, Swedish flags, a flat Uppland treeline
//
// Everything repeated is instanced so the whole town costs a few dozen draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- colours
const PLASTER = ['#D9A441', '#E8CC7A', '#E2B38A', '#D98C6A', '#E7A8A0', '#EDE6D6', '#C9D3B5', '#E6D3A8', '#B9573E'];
const WOOD = ['#8E2A1C', '#8E2A1C', '#93321F', '#E2C46E', '#EDE6D6'];
const ROOF = ['#3E3B40', '#4A4549', '#9C3B26', '#7E2F22', '#3A4A44'];
const BRICK = '#A3462F';
const SLATE = '#38403F';
const COPPER = '#5F9E88';
const GOLD = '#D9A23A';
const SWE_BLUE = '#006AA7';
const SWE_YELLOW = '#FECC02';

// ---------------------------------------------------------------- textures
const texCache = new Map();
function canvasTex(key, w, h, draw, { repeat = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

function rngFrom(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One window bay of a plastered facade (white, tinted per building by instance colour). */
function facadeTexture() {
  return canvasTex('facade', 128, 128, (g, w, h) => {
    g.fillStyle = '#f4f1ea';
    g.fillRect(0, 0, w, h);
    const r = rngFrom(3);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(0,0,0,${0.015 + r() * 0.03})`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    // floor band
    g.fillStyle = 'rgba(0,0,0,.06)';
    g.fillRect(0, h - 8, w, 8);
    // window: white frame, dark glass with a sky reflection, mullions
    const x0 = 36, y0 = 26, ww = 56, wh = 72;
    g.fillStyle = '#ffffff';
    g.fillRect(x0 - 5, y0 - 5, ww + 10, wh + 10);
    const grd = g.createLinearGradient(0, y0, 0, y0 + wh);
    grd.addColorStop(0, '#5d7890');
    grd.addColorStop(0.45, '#2c3d4f');
    grd.addColorStop(1, '#1d2a37');
    g.fillStyle = grd;
    g.fillRect(x0, y0, ww, wh);
    g.fillStyle = '#ffffff';
    g.fillRect(x0 + ww / 2 - 2, y0, 4, wh);
    g.fillRect(x0, y0 + wh * 0.38, ww, 4);
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.fillRect(x0 - 7, y0 + wh + 5, ww + 14, 5); // sill shadow
  });
}

/** Falu-red style board cladding with white window (also tinted per instance). */
function woodTexture() {
  return canvasTex('wood', 128, 128, (g, w, h) => {
    g.fillStyle = '#f2efea';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.10)';
    for (let x = 0; x < w; x += 10) g.fillRect(x, 0, 2, h);
    const x0 = 40, y0 = 34, ww = 48, wh = 52;
    g.fillStyle = '#ffffff';
    g.fillRect(x0 - 6, y0 - 6, ww + 12, wh + 12);
    g.fillStyle = '#2a3542';
    g.fillRect(x0, y0, ww, wh);
    g.fillStyle = '#ffffff';
    g.fillRect(x0 + ww / 2 - 2, y0, 4, wh);
    g.fillRect(x0, y0 + wh / 2 - 2, ww, 4);
  });
}

function brickTexture() {
  return canvasTex('brick', 256, 256, (g, w, h) => {
    g.fillStyle = '#b9a99a';
    g.fillRect(0, 0, w, h);
    const r = rngFrom(11);
    const bh = 16;
    for (let row = 0; row < h / bh; row++) {
      const off = row % 2 ? 16 : 0;
      for (let x = -32; x < w; x += 32) {
        const v = 0.85 + r() * 0.25;
        g.fillStyle = `rgb(${Math.round(176 * v)},${Math.round(78 * v)},${Math.round(56 * v)})`;
        g.fillRect(x + off + 1, row * bh + 1, 30, bh - 2);
      }
    }
  });
}

function fieldTexture(kind) {
  return canvasTex('field:' + kind, 256, 256, (g, w, h) => {
    const [a, b, speck] =
      kind === 'rapeseed' ? ['#E3B70E', '#CFA208', 'rgba(110,140,30,.35)'] : kind === 'wheat' ? ['#BFA352', '#AD9244', 'rgba(90,80,30,.25)'] : ['#7FA548', '#6F9840', 'rgba(40,70,20,.3)'];
    for (let y = 0; y < h; y += 16) {
      g.fillStyle = (y / 16) % 2 ? a : b;
      g.fillRect(0, y, w, 16);
    }
    const r = rngFrom(kind.length * 7);
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = speck;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
  });
}

function cobbleTexture() {
  return canvasTex('cobble', 128, 128, (g, w, h) => {
    g.fillStyle = '#d6d0c6';
    g.fillRect(0, 0, w, h);
    const r = rngFrom(21);
    for (let y = 0; y < h; y += 16) {
      for (let x = (y / 16) % 2 ? -8 : 0; x < w; x += 16) {
        const v = 200 + Math.floor(r() * 40);
        g.fillStyle = `rgb(${v},${v - 6},${v - 14})`;
        g.fillRect(x + 1, y + 1, 14, 14);
      }
    }
  });
}

function roadTexture() {
  return canvasTex('road', 64, 128, (g, w, h) => {
    g.fillStyle = '#55555a';
    g.fillRect(0, 0, w, h);
    const r = rngFrom(9);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(255,255,255,${r() * 0.06})`;
      g.fillRect(r() * w, r() * h, 1.5, 1.5);
    }
    g.fillStyle = '#c9c4b8';
    g.fillRect(0, 0, 3, h);
    g.fillRect(w - 3, 0, 3, h);
    g.fillStyle = '#efe9da';
    g.fillRect(w / 2 - 1.5, 10, 3, 50);
  });
}

function parkingTexture() {
  return canvasTex('parking', 96, 128, (g, w, h) => {
    g.fillStyle = '#4d4d52';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8e3d6';
    for (let y = 0; y < h; y += 20) {
      g.fillRect(0, y, 30, 2);
      g.fillRect(w - 30, y, 30, 2);
    }
  });
}

function swedishFlagTexture() {
  return canvasTex('flag-se', 160, 100, (g, w, h) => {
    g.fillStyle = SWE_BLUE;
    g.fillRect(0, 0, w, h);
    g.fillStyle = SWE_YELLOW;
    g.fillRect(50, 0, 20, h);
    g.fillRect(0, 40, w, 20);
  }, { repeat: false });
}

function waterTexture() {
  return canvasTex('water', 256, 256, (g, w, h) => {
    g.fillStyle = '#3f6e80';
    g.fillRect(0, 0, w, h);
    const r = rngFrom(5);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.12})`;
      g.lineWidth = 1.5;
      const x = r() * w;
      const y = r() * h;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 8, y - 3, x + 16 + r() * 10, y);
      g.stroke();
    }
  });
}

// ---------------------------------------------------------------- geometry helpers

/**
 * Box whose side UVs are scaled so a texture repeats once per `bay` metres wide
 * and once per `floor` metres high (one window per bay and floor).
 */
function facadeBox(w, h, d, bay = 2.2, floor = 2.6) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z ; 4 verts each
  const faces = [
    [d, h],
    [d, h],
    [0, 0],
    [0, 0],
    [w, h],
    [w, h],
  ];
  faces.forEach(([fw, fh], f) => {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      if (!fw) {
        uv.setXY(k, 0.02, 0.02); // roofs cover the top; keep it plain
      } else {
        uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(fw / bay)), uv.getY(k) * Math.max(1, Math.round(fh / floor)));
      }
    }
  });
  geo.translate(0, h / 2, 0);
  return geo;
}

/** Gable roof: a triangular prism along x, sitting at height y. */
function gableRoof(w, d, rise, y, overhang = 0.35) {
  const hw = w / 2 + overhang;
  const hd = d / 2 + overhang;
  const p = [
    [-hw, y, -hd], [hw, y, -hd], [hw, y + rise, 0], [-hw, y + rise, 0], // back slope
    [-hw, y, hd], [hw, y, hd], [hw, y + rise, 0], [-hw, y + rise, 0], // front slope
  ];
  const tris = [
    [0, 3, 2], [0, 2, 1], // back slope (normal -z/up)
    [4, 5, 6], [4, 6, 7], // front slope
  ];
  const pos = [];
  for (const t of tris) for (const i of t) pos.push(...p[i]);
  // gable ends
  pos.push(-hw, y, hd, -hw, y + rise, 0, -hw, y, -hd);
  pos.push(hw, y, -hd, hw, y + rise, 0, hw, y, hd);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  return geo;
}

/** Hip-ish "pyramid" roof for square buildings. */
function pyramidRoof(w, d, rise, y) {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  geo.rotateY(Math.PI / 4);
  geo.scale(w + 0.6, rise, d + 0.6);
  geo.translate(0, y + rise / 2, 0);
  return geo.toNonIndexed();
}

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

function shadowy(o, cast = true) {
  o.traverse((m) => {
    if (m.isMesh) {
      m.castShadow = cast;
      m.receiveShadow = true;
    }
  });
  return o;
}

// ---------------------------------------------------------------- the world

export class Uppsala {
  /**
   * @param {THREE.Scene} scene
   * @param {{ isTrackArea(x:number, z:number, margin:number): boolean, occluder(obj): void, updaters: Function[] }} opts
   */
  constructor(scene, { isTrackArea, occluder, updaters }) {
    this.scene = scene;
    this.rnd = rngFrom(1966);
    this.isTrackArea = isTrackArea;
    this.occluder = occluder;
    this.updaters = updaters;
    this.reserved = []; // { x, z, r } circles nothing else may use
    this.rects = []; // [x0, x1, z0, z1] rectangles nothing else may use
    this.houses = []; // queued building instances, flushed by prototype
    this.trees = { birch: [], spruce: [], oak: [] };

    this.reserve(0, 28.7, 24); // south grandstand
    this.reserve(2, -28.7, 24); // north grandstand

    this.river();
    this.roads();
    this.carPark(-47, 0);
    this.oldTown();
    this.castle();
    this.gamlaUppsala();
    this.countryside();
    this.flags();
    this.horizon();
    this.flushHouses();
    this.flushTrees();
  }

  reserve(x, z, r) {
    this.reserved.push({ x, z, r });
  }

  free(x, z, r) {
    if (this.isTrackArea(x, z, r)) return false;
    for (const [x0, x1, z0, z1] of this.rects) if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return false;
    for (const c of this.reserved) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    return true;
  }

  // ------------------------------------------------------------ Fyrisån
  riverZ(x) {
    return -41 + Math.sin(x * 0.035) * 3.5 + Math.sin(x * 0.011 + 1) * 4;
  }

  river() {
    const W = 7;
    const pts = [];
    for (let x = -260; x <= 260; x += 4) pts.push(new THREE.Vector3(x, 0, this.riverZ(x)));
    const strip = (half0, half1, y, mat, vScale = 1) => {
      const pos = [];
      const uv = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[Math.min(i + 1, pts.length - 1)];
        const o = pts[Math.max(i - 1, 0)];
        const dir = q.clone().sub(o).normalize();
        const n = new THREE.Vector3(-dir.z, 0, dir.x);
        const a = p.clone().addScaledVector(n, half0);
        const b = p.clone().addScaledVector(n, half1);
        pos.push(a.x, y, a.z, b.x, y, b.z);
        uv.push(p.x / 12, 0, p.x / 12, vScale);
      }
      const idx = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const k = i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      if (geo.attributes.normal.getY(0) < 0) {
        idx.reverse();
        geo.setIndex(idx);
        geo.computeVertexNormals();
      }
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    const wTex = waterTexture().clone();
    wTex.needsUpdate = true;
    const water = new THREE.MeshStandardMaterial({ map: wTex, roughness: 0.12, metalness: 0.15, color: '#cfe3ea' });
    strip(-W / 2, W / 2, 0.04, water, 0.6);
    // stone quays and a gravel walk on each bank
    const quay = std('#a9a39a', { roughness: 0.9 });
    const walk = std('#c8bba3', { roughness: 1 });
    strip(-W / 2 - 0.9, -W / 2, 0.07, quay);
    strip(W / 2, W / 2 + 0.9, 0.07, quay);
    strip(-W / 2 - 3.2, -W / 2 - 0.9, 0.05, walk);
    strip(W / 2 + 0.9, W / 2 + 3.2, 0.05, walk);
    this.updaters.push((dt, t) => {
      wTex.offset.x = t * 0.05;
    });

    // Arched stone bridges where the town streets cross
    for (const x of [-38, -4, 40]) this.bridge(x);

    // Valborg rafts drifting downstream (the famous forsränning)
    const raftCols = ['#E5333F', '#FFC21A', '#3B82F6', '#22B573', '#FF7A1A', '#7B3FE4'];
    for (let i = 0; i < 6; i++) {
      const raft = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 1.4), std(raftCols[i]));
      deck.position.y = 0.05;
      raft.add(deck);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 5), std('#eeeeee'));
      mast.position.set(-0.6, 0.9, 0);
      raft.add(mast);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.MeshStandardMaterial({ map: swedishFlagTexture(), side: THREE.DoubleSide }));
      sail.position.set(-0.2, 1.4, 0);
      raft.add(sail);
      for (let k = 0; k < 3; k++) {
        const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.35, 3, 6), std(['#ffffff', '#1E5BFF', '#FFD000', '#E5333F'][(i + k) % 4]));
        rider.position.set(0.2 + k * 0.35, 0.5, (k % 2) * 0.4 - 0.2);
        raft.add(rider);
      }
      shadowy(raft);
      this.scene.add(raft);
      const phase = i / 6;
      this.updaters.push((dt, t) => {
        const x = -150 + (((t * 3.2) / 300 + phase) % 1) * 300;
        raft.position.set(x, 0.12 + Math.sin(t * 2 + i) * 0.05, this.riverZ(x) + Math.sin(i * 3) * 1.6);
        raft.rotation.y = Math.sin(t * 0.7 + i) * 0.3;
      });
    }
  }

  bridge(x) {
    const z = this.riverZ(x);
    const g = new THREE.Group();
    const stone = std('#8f877d', { roughness: 0.95 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 13), stone);
    deck.position.y = 1.3;
    g.add(deck);
    // arch: half torus under the deck
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.6, 6, 16, Math.PI), stone);
    arch.rotation.y = Math.PI / 2;
    arch.scale.set(1, 0.42, 1);
    arch.position.y = -0.2;
    for (const dx of [-1.8, 1.8]) {
      const a = arch.clone();
      a.position.x = dx;
      g.add(a);
    }
    const rail = std('#2b2b30', { metalness: 0.5, roughness: 0.4 });
    for (const dx of [-2.4, 2.4]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 13), rail);
      r.position.set(dx, 1.9, 0);
      g.add(r);
    }
    g.position.set(x, 0, z);
    const dz = this.riverZ(x + 1) - this.riverZ(x - 1);
    g.rotation.y = Math.atan2(dz, 2) * -1;
    shadowy(g);
    this.scene.add(g);
    this.reserve(x, z, 4);
  }

  // ------------------------------------------------------------ roads & car park
  road(x0, z0, x1, z1, w = 5, y = 0.04) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const tex = roadTexture().clone();
    tex.repeat.set(1, len / 8);
    tex.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(x1 - x0, z1 - z0);
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.scene.add(m);
    const h = w / 2 + 0.5;
    this.rects.push([Math.min(x0, x1) - h, Math.max(x0, x1) + h, Math.min(z0, z1) - h, Math.max(z0, z1) + h]);
  }

  roads() {
    // a ring road south of the circuit and two avenues north to the bridges
    this.road(-160, 39, 160, 39, 5.5, 0.045);
    this.road(-38, 39, -38, this.riverZ(-38) + 7);
    this.road(40, 39, 40, this.riverZ(40) + 7);
    // street lamps along the avenues
    const lamps = [];
    for (const x of [-38, 40]) for (let z = 34; z > -28; z -= 8) lamps.push([x + 3.2, z], [x - 3.2, z - 4]);
    for (let x = -150; x < 150; x += 10) lamps.push([x, 42.2]);
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 4, 5).translate(0, 2, 0), std('#2b2b30', { metalness: 0.5, roughness: 0.4 }), lamps.length);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 8, 6), std('#fff3cf', { emissive: '#ffe7a8', emissiveIntensity: 0.15 }), lamps.length);
    const m = new THREE.Matrix4();
    lamps.forEach(([x, z], i) => {
      pole.setMatrixAt(i, m.makeTranslation(x, 0, z));
      head.setMatrixAt(i, m.makeTranslation(x, 4.1, z));
    });
    pole.castShadow = true;
    this.scene.add(pole, head);
  }

  carPark(cx, cz) {
    const W = 12;
    const D = 30;
    const tex = parkingTexture().clone();
    tex.repeat.set(1, D / 16);
    tex.needsUpdate = true;
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    lot.rotation.x = -Math.PI / 2;
    lot.position.set(cx, 0.04, cz);
    lot.receiveShadow = true;
    this.scene.add(lot);
    this.rects.push([cx - W / 2 - 1, cx + W / 2 + 1, cz - D / 2 - 1, cz + D / 2 + 1]);
    // parked road cars in two rows, nose to the centre aisle
    const r = this.rnd;
    const spots = [];
    for (const side of [-1, 1])
      for (let z = cz - D / 2 + 1.25; z < cz + D / 2; z += 2.5) if (r() < 0.8) spots.push({ x: cx + side * 3.7, z, rot: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
    const body = new THREE.BoxGeometry(1.7, 0.75, 4).translate(0, 0.6, 0);
    const cabin = new THREE.BoxGeometry(1.5, 0.6, 2.1).translate(0, 1.25, -0.2);
    const bodies = new THREE.InstancedMesh(body, std('#ffffff', { roughness: 0.4, metalness: 0.3 }), spots.length);
    const cabins = new THREE.InstancedMesh(cabin, std('#243341', { roughness: 0.2, metalness: 0.4 }), spots.length);
    const cols = ['#C7CCD1', '#1F2A36', '#8E1B1B', '#F2F2F0', '#2F5D8A', '#3A3A3D', '#6B7F5B', '#B8A27A', '#111111'];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    spots.forEach((p, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot + (r() - 0.5) * 0.08);
      m.compose(new THREE.Vector3(p.x, 0, p.z), q, new THREE.Vector3(1, 1, 1));
      bodies.setMatrixAt(i, m);
      cabins.setMatrixAt(i, m);
      bodies.setColorAt(i, col.set(cols[Math.floor(r() * cols.length)]));
    });
    for (const im of [bodies, cabins]) {
      im.castShadow = im.receiveShadow = true;
      this.scene.add(im);
    }
  }

  // ------------------------------------------------------------ old town (north)
  oldTown() {
    // paved town ground north of the river
    const cob = cobbleTexture().clone();
    cob.repeat.set(40, 18);
    cob.needsUpdate = true;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 90), new THREE.MeshStandardMaterial({ map: cob, color: '#a39c92', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0.03, -95);
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.cathedral(-22, -74);
    this.gustavianum(8, -64);
    this.universityHall(-58, -66);
    this.reserve(-22, -80, 24);
    this.reserve(8, -64, 9);
    this.reserve(-58, -66, 13);

    // Blocks of town houses along streets parallel to the river
    const r = this.rnd;
    for (let row = 0; row < 6; row++) {
      const z = -52 - row * 11;
      for (let x = -110; x < 110; ) {
        const w = 6 + Math.floor(r() * 3) * 2;
        const kind = row < 2 && r() < 0.25 ? 'tall' : r() < 0.5 ? 'mid' : 'low';
        if (this.free(x + w / 2, z, 3.5)) this.house(x + w / 2, z + (r() - 0.5) * 0.6, kind, w, r() < 0.5 ? 0 : Math.PI);
        x += w + (r() < 0.2 ? 4 : 0.2);
      }
    }
    // riverside row on the south bank (between the river and the north grandstand)
    for (let x = -120; x < 120; x += 8.5) {
      const z = this.riverZ(x) + 9.5;
      if (this.free(x, z, 3.6)) this.house(x, z, r() < 0.5 ? 'mid' : 'low', 7, Math.PI);
    }
    // lindens / birches along the quays
    for (let x = -150; x < 150; x += 6 + r() * 3) {
      for (const side of [-1, 1]) {
        const z = this.riverZ(x) + side * 6.2;
        if (this.free(x, z, 1)) this.trees[r() < 0.6 ? 'oak' : 'birch'].push({ x, z, s: 0.9 + r() * 0.3 });
      }
    }
  }

  cathedral(x, z) {
    // Domkyrkan: red-brick gothic, two tall west towers with dark spires and gilded tips.
    const g = new THREE.Group();
    const brickTex = brickTexture().clone();
    brickTex.repeat.set(6, 3);
    brickTex.needsUpdate = true;
    const brick = new THREE.MeshStandardMaterial({ map: brickTex, color: '#ffffff', roughness: 0.9 });
    const slate = std(SLATE, { roughness: 0.6, metalness: 0.2 });
    const gold = std(GOLD, { metalness: 0.8, roughness: 0.3, emissive: '#5a3c00', emissiveIntensity: 0.3 });
    const dark = std('#1f2228', { roughness: 0.4 });

    const add = (geo, mat, px, py, pz, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.rotation.y = ry;
      g.add(m);
      return m;
    };
    // nave (runs along -z, west front with towers faces +z i.e. towards the circuit)
    add(new THREE.BoxGeometry(11, 15, 34), brick, 0, 7.5, -17);
    add(gableRoof(34, 11, 8, 15, 0.4).rotateY(Math.PI / 2), slate, 0, 0, -17);
    // transept
    add(new THREE.BoxGeometry(26, 14, 9), brick, 0, 7, -24);
    add(gableRoof(26, 9, 7, 14, 0.4), slate, 0, 0, -24);
    // apse
    add(new THREE.CylinderGeometry(5.5, 5.5, 14, 10, 1, false, Math.PI / 2, Math.PI), brick, 0, 7, -34);
    add(new THREE.ConeGeometry(5.9, 6, 10, 1, false, Math.PI / 2, Math.PI), slate, 0, 17, -34);
    // crossing flèche
    add(new THREE.CylinderGeometry(1, 1.2, 5, 8), slate, 0, 23, -24);
    add(new THREE.ConeGeometry(1.2, 10, 8), slate, 0, 30.5, -24);
    // west towers
    for (const sx of [-4.3, 4.3]) {
      add(new THREE.BoxGeometry(6, 34, 6), brick, sx, 17, 0);
      add(new THREE.BoxGeometry(6.6, 1.2, 6.6), slate, sx, 34.4, 0);
      // spire: tall octagonal cone with a lantern band
      add(new THREE.CylinderGeometry(2.3, 2.9, 4, 8), slate, sx, 37, 0);
      add(new THREE.ConeGeometry(2.4, 26, 8), slate, sx, 52, 0);
      add(new THREE.SphereGeometry(0.6, 10, 8), gold, sx, 65.3, 0);
      add(new THREE.BoxGeometry(0.18, 2.2, 0.18), gold, sx, 66.8, 0);
      add(new THREE.BoxGeometry(1.1, 0.18, 0.18), gold, sx, 67.2, 0);
      // gilded clock face and tall lancet windows
      add(new THREE.CircleGeometry(1.4, 20), gold, sx, 28, 3.02);
      add(new THREE.CircleGeometry(1.1, 20), std('#f4f1ea'), sx, 28, 3.04);
      for (const y of [12, 20]) add(new THREE.PlaneGeometry(1.2, 5), dark, sx, y, 3.02);
      // corner pinnacles
      for (const dx of [-2.8, 2.8])
        for (const dz of [-2.8, 2.8]) add(new THREE.ConeGeometry(0.4, 3, 6), slate, sx + dx, 36.5, dz);
    }
    // facade between the towers: rose window and portal
    add(new THREE.BoxGeometry(3, 20, 5.6), brick, 0, 10, 0.2);
    add(new THREE.CircleGeometry(1.4, 24), dark, 0, 14, 3.05);
    add(new THREE.RingGeometry(1.4, 1.75, 24), gold, 0, 14, 3.06);
    add(new THREE.PlaneGeometry(2.2, 4.5), dark, 0, 2.25, 3.05);
    // long lancet windows along the nave
    for (let i = 0; i < 6; i++) {
      for (const sx of [-5.53, 5.53]) {
        const w = add(new THREE.PlaneGeometry(1.4, 7), dark, sx, 8, -6 - i * 4.8, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
        w.position.x += sx > 0 ? 0.01 : -0.01;
      }
    }
    g.position.set(x, 0, z);
    g.scale.setScalar(1.0);
    shadowy(g);
    this.scene.add(g);
  }

  gustavianum(x, z) {
    // Rust-orange university building crowned by a green copper cupola.
    const g = new THREE.Group();
    const wallTex = facadeTexture();
    const body = new THREE.Mesh(facadeBox(14, 9, 12, 2.3, 3), new THREE.MeshStandardMaterial({ map: wallTex, color: '#D47A45', roughness: 0.9 }));
    g.add(body);
    g.add(new THREE.Mesh(pyramidRoof(14, 12, 4, 9), std('#3E3B40', { roughness: 0.6 })));
    const copper = std(COPPER, { roughness: 0.5, metalness: 0.3 });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 2.5, 12), copper);
    drum.position.y = 13.8;
    g.add(drum);
    // onion-shaped cupola from a lathe profile
    const prof = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      prof.push(new THREE.Vector2(Math.max(0.05, 2.7 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t * 0.5)), t * 5.5));
    }
    const onion = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), copper);
    onion.position.y = 15;
    g.add(onion);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.6, 8), copper);
    lantern.position.y = 21.2;
    g.add(lantern);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), std(GOLD, { metalness: 0.8, roughness: 0.3 }));
    ball.position.y = 22.6;
    g.add(ball);
    g.position.set(x, 0, z);
    g.rotation.y = 0.1;
    shadowy(g);
    this.scene.add(g);
  }

  universityHall(x, z) {
    // Pale neo-renaissance palace with a raised central pavilion.
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: facadeTexture(), color: '#EFE8D8', roughness: 0.85 });
    const wing = new THREE.Mesh(facadeBox(30, 10, 12, 2.6, 3.3), mat);
    g.add(wing);
    g.add(new THREE.Mesh(gableRoof(30, 12, 3, 10, 0.3), std('#4A5550', { roughness: 0.6 })));
    const centre = new THREE.Mesh(facadeBox(10, 14, 13, 2.5, 3.5), mat);
    g.add(centre);
    g.add(new THREE.Mesh(pyramidRoof(10, 13, 3.5, 14), std('#4A5550', { roughness: 0.6 })));
    for (let i = 0; i < 4; i++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 7, 10), std('#f7f3ea'));
      col.position.set(-3 + i * 2, 3.5, 6.8);
      g.add(col);
    }
    g.position.set(x, 0, z);
    g.rotation.y = 0.15;
    shadowy(g);
    this.scene.add(g);
  }

  // ------------------------------------------------------------ castle (west)
  castle() {
    const ridge = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#6c9a4c', { roughness: 1, flatShading: true }));
    ridge.scale.set(42, 9, 20);
    ridge.position.set(-105, -0.5, -6);
    ridge.receiveShadow = true;
    this.scene.add(ridge);
    this.reserve(-105, -6, 30);

    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: facadeTexture(), color: '#E19A86', roughness: 0.85 });
    const body = new THREE.Mesh(facadeBox(40, 11, 10, 2.4, 3.2), mat);
    g.add(body);
    const roof = std('#4b4448', { roughness: 0.6 });
    g.add(new THREE.Mesh(gableRoof(40, 10, 4, 11, 0.3), roof));
    for (const sx of [-21, 21]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 16, 18), mat);
      tower.position.set(sx, 8, 1);
      g.add(tower);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(5.4, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), roof);
      dome.scale.y = 0.7;
      dome.position.set(sx, 16, 1);
      g.add(dome);
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 2.6, 8), roof);
      lantern.position.set(sx, 20.6, 1);
      g.add(lantern);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.4, 8), roof);
      tip.position.set(sx, 23, 1);
      g.add(tip);
    }
    g.position.set(-100, 7.2, -6);
    g.rotation.y = Math.PI / 2 + 0.25; // long side faces the circuit
    shadowy(g);
    this.scene.add(g);

    // villa streets between the circuit and the castle
    const r = this.rnd;
    for (let i = 0; i < 70; i++) {
      const x = -40 - r() * 45;
      const z = -34 + r() * 74;
      if (!this.free(x, z, 4.5)) continue;
      this.house(x, z, r() < 0.55 ? 'villa' : 'cottage', 0, Math.floor(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.3);
      this.reserve(x, z, 3.4);
      for (let k = 0; k < 2; k++) {
        const tx = x + (r() - 0.5) * 9;
        const tz = z + (r() - 0.5) * 9;
        if (this.free(tx, tz, 0.8)) this.trees[r() < 0.6 ? 'birch' : 'oak'].push({ x: tx, z: tz, s: 0.8 + r() * 0.4 });
      }
    }
  }

  // ------------------------------------------------------------ Gamla Uppsala (east)
  gamlaUppsala() {
    const grassMat = std('#5f9a45', { roughness: 1, flatShading: true });
    const mounds = [
      [70, -16, 7.5],
      [84, -6, 8.5],
      [74, 6, 7],
    ];
    for (const [x, z, r] of mounds) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), grassMat);
      m.scale.set(r, r * 0.42, r);
      m.position.set(x, 0, z);
      m.receiveShadow = m.castShadow = true;
      this.scene.add(m);
      this.reserve(x, z, r + 1);
    }
    // the medieval stone church with its squat tower
    const g = new THREE.Group();
    const stone = std('#d9d2c4', { roughness: 0.95 });
    const roof = std('#2f2f33', { roughness: 0.7 });
    const nave = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 12), stone);
    nave.position.y = 2.5;
    g.add(nave);
    g.add(new THREE.Mesh(gableRoof(12, 5, 3.4, 5, 0.3).rotateY(Math.PI / 2), roof));
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 10, 5), stone);
    tower.position.set(0, 5, 8);
    g.add(tower);
    const cap = new THREE.Mesh(pyramidRoof(5, 5, 3.5, 10), roof);
    cap.position.z = 8;
    g.add(cap);
    g.position.set(92, 0, -26);
    g.rotation.y = -0.4;
    shadowy(g);
    this.scene.add(g);
    this.reserve(92, -24, 9);
  }

  // ------------------------------------------------------------ fields, farms, woods
  countryside() {
    const r = this.rnd;
    // patchwork of fields east and south, rapeseed yellow being the star
    const fields = [
      [50, 4, 12, 26, 'rapeseed', 0.04],
      [52, -24, 16, 14, 'wheat', -0.1],
      [80, 28, 26, 14, 'rapeseed', 0.05],
      [100, 20, 26, 30, 'grass', 0],
      [-20, 58, 44, 20, 'wheat', 0.02],
      [34, 58, 40, 22, 'rapeseed', -0.04],
      [-70, 56, 30, 24, 'rapeseed', 0.12],
      [120, -10, 24, 40, 'wheat', 0],
    ];
    for (const [x, z, w, d, kind, rot] of fields) {
      const tex = fieldTexture(kind).clone();
      tex.repeat.set(w / 8, d / 8);
      tex.needsUpdate = true;
      const f = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      );
      f.rotation.x = -Math.PI / 2;
      f.rotation.z = rot;
      f.position.set(x, 0.03, z);
      f.receiveShadow = true;
      this.scene.add(f);
      this.rects.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]);
    }
    // farmsteads: red barn + farmhouse
    for (const [x, z, rot] of [[56, -42, 0.3], [62, 22, -0.2], [-40, 44, 0.5], [12, 44, 0], [104, -36, 0.8]]) {
      if (!this.free(x, z, 4)) continue;
      this.house(x, z, 'barn', 0, rot);
      this.house(x + 9 * Math.cos(rot), z - 9 * Math.sin(rot), 'villa', 0, rot + Math.PI / 2);
      this.reserve(x, z, 9);
    }
    // scattered stugor (red cottages) south and east
    for (let i = 0; i < 40; i++) {
      const a = r() * Math.PI * 2;
      const d = 48 + r() * 50;
      const x = Math.cos(a) * d * 1.2;
      const z = Math.sin(a) * d;
      if (z < -30 || !this.free(x, z, 4)) continue;
      this.house(x, z, 'cottage', 0, r() * Math.PI);
      this.reserve(x, z, 3);
    }
    // woods: birch groves near the circuit, spruce further out
    for (let tries = 0; tries < 9000; tries++) {
      const x = (r() - 0.5) * 300;
      const z = (r() - 0.5) * 240;
      const d = Math.hypot(x / 1.2, z);
      if (d < 30 || d > 125) continue;
      if (z < -34 && Math.abs(x) < 115) continue; // the town
      if (!this.free(x, z, 1.2)) continue;
      // clumpy: prefer spots near noise peaks
      const clump = Math.sin(x * 0.09) * Math.cos(z * 0.11) + Math.sin((x + z) * 0.05);
      if (clump < 0.2 && r() < 0.8) continue;
      const kind = d < 60 ? (r() < 0.65 ? 'birch' : 'spruce') : r() < 0.7 ? 'spruce' : 'birch';
      this.trees[kind].push({ x, z, s: 0.8 + r() * 0.6 });
      if (this.trees.birch.length + this.trees.spruce.length > 900) break;
    }
    // a few birches between the circuit and its fences
    for (const [x, z] of [[-16, -8], [-13, -9], [16, -7], [7, -9], [-20, 1], [20, 1]]) this.trees.birch.push({ x, z, s: 0.9 });
  }

  flags() {
    // Swedish flags on tall white poles around the circuit
    const spots = [[-33, -22], [33, -22], [-33, 22], [33, 22], [-8, 35.5], [8, 35.5], [-20, -36], [22, -35]];
    const pole = new THREE.CylinderGeometry(0.08, 0.1, 9, 6);
    const poleMat = std('#f4f4f4', { roughness: 0.4 });
    const flagMat = new THREE.MeshStandardMaterial({ map: swedishFlagTexture(), side: THREE.DoubleSide, roughness: 0.8 });
    for (const [x, z] of spots) {
      const p = new THREE.Mesh(pole, poleMat);
      p.position.set(x, 4.5, z);
      p.castShadow = true;
      this.scene.add(p);
      const geo = new THREE.PlaneGeometry(2.4, 1.5, 10, 2);
      geo.translate(1.2, 0, 0);
      const flag = new THREE.Mesh(geo, flagMat);
      flag.position.set(x + 0.08, 8.2, z);
      flag.castShadow = true;
      this.scene.add(flag);
      const base = geo.attributes.position.array.slice();
      const ph = x * 0.3 + z;
      this.updaters.push((dt, t) => {
        const a = geo.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const bx = base[i * 3];
          a.setZ(i, Math.sin(bx * 2.2 - t * 5 + ph) * 0.14 * bx);
        }
        a.needsUpdate = true;
      });
    }
  }

  horizon() {
    // Flat Uppland: a dark treeline ring instead of mountains, and a few low far ridges.
    const r = this.rnd;
    for (let i = 0; i < 700; i++) {
      const a = r() * Math.PI * 2;
      const d = 135 + r() * 45;
      this.trees.spruce.push({ x: Math.cos(a) * d * 1.15, z: Math.sin(a) * d, s: 2 + r() * 1.6, far: true });
    }
    const ridgeMat = std('#7d9a86', { roughness: 1, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + r();
      const ridge = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), ridgeMat);
      ridge.scale.set(50 + r() * 30, 7 + r() * 5, 22);
      ridge.position.set(Math.cos(a) * 215, -1, Math.sin(a) * 190);
      ridge.rotation.y = -a + Math.PI / 2;
      this.scene.add(ridge);
    }
  }

  // ------------------------------------------------------------ instanced houses
  /**
   * Queue a building. kind: tall | mid | low (plastered town houses),
   * villa | cottage | barn (wooden, mostly Falu red).
   */
  house(x, z, kind, w = 0, rotY = 0) {
    this.houses.push({ x, z, kind, w, rotY, v: this.rnd() });
  }

  flushHouses() {
    const P = {
      tall: { w: 8, h: 13, d: 9, rise: 3.2, tex: 'facade' },
      mid: { w: 8, h: 9.5, d: 8, rise: 3, tex: 'facade' },
      low: { w: 8, h: 6.5, d: 7, rise: 2.8, tex: 'facade' },
      villa: { w: 7, h: 4.6, d: 6, rise: 2.6, tex: 'wood' },
      cottage: { w: 5, h: 2.8, d: 4, rise: 2, tex: 'wood' },
      barn: { w: 12, h: 5, d: 8, rise: 3.6, tex: 'wood' },
    };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const [kind, p] of Object.entries(P)) {
      const list = this.houses.filter((h) => h.kind === kind);
      if (!list.length) continue;
      const map = p.tex === 'facade' ? facadeTexture() : woodTexture();
      const bodyGeo = facadeBox(p.w, p.h, p.d, p.tex === 'facade' ? 2.2 : 2.8, p.tex === 'facade' ? 2.6 : 2.5);
      const roofGeo = gableRoof(p.w, p.d, p.rise, p.h);
      const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ map, roughness: 0.9 }), list.length);
      const roofs = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ roughness: 0.65 }), list.length);
      list.forEach((h, i) => {
        const sx = h.w ? h.w / p.w : 1;
        q.setFromAxisAngle(up, h.rotY);
        m.compose(new THREE.Vector3(h.x, 0, h.z), q, new THREE.Vector3(sx, 0.9 + h.v * 0.25, 1));
        bodies.setMatrixAt(i, m);
        roofs.setMatrixAt(i, m);
        const palette = p.tex === 'facade' ? PLASTER : kind === 'barn' ? ['#8E2A1C'] : WOOD;
        bodies.setColorAt(i, col.set(palette[Math.floor(h.v * 997) % palette.length]));
        const roofPal = p.tex === 'facade' ? ROOF : ['#2f2f33', '#3a3638', '#7E2F22'];
        roofs.setColorAt(i, col.set(roofPal[Math.floor(h.v * 541) % roofPal.length]));
      });
      for (const im of [bodies, roofs]) {
        im.castShadow = im.receiveShadow = true;
        this.scene.add(im);
      }
    }
  }

  flushTrees() {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    const place = (geo, mat, list, yOf, scaleOf, tint) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => {
        q.setFromEuler(e.set(0, t.x * 7.3 + t.z, 0));
        const s = scaleOf(t);
        m.compose(new THREE.Vector3(t.x, yOf(t), t.z), q, s);
        im.setMatrixAt(i, m);
        if (tint) im.setColorAt(i, col.set(tint(t)));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      this.scene.add(im);
    };
    const one = (t) => new THREE.Vector3(t.s, t.s, t.s);

    // Birch: slim white trunk, airy light-green crown
    const birch = this.trees.birch;
    const birchTrunk = new THREE.CylinderGeometry(0.1, 0.16, 4, 6).translate(0, 2, 0);
    place(birchTrunk, std('#ece8e0', { roughness: 0.7 }), birch, () => 0, one);
    const birchCrown = new THREE.IcosahedronGeometry(1.3, 1).scale(1, 1.55, 1);
    place(birchCrown, std('#ffffff', { flatShading: true, roughness: 0.9 }), birch, (t) => 4.4 * t.s, one, (t) =>
      ['#8DBA4E', '#7FAE45', '#9CC45A'][Math.floor(Math.abs(t.x * 13 + t.z * 7)) % 3],
    );

    // Spruce: stacked dark cones (merged), short trunk
    const spruceGeo = mergeGeometries([
      new THREE.ConeGeometry(1.6, 2.6, 7).translate(0, 2.0, 0),
      new THREE.ConeGeometry(1.25, 2.3, 7).translate(0, 3.3, 0),
      new THREE.ConeGeometry(0.85, 2.0, 7).translate(0, 4.5, 0),
    ]);
    const spruce = this.trees.spruce;
    place(new THREE.CylinderGeometry(0.15, 0.22, 1.2, 5).translate(0, 0.6, 0), std('#5a3f2a'), spruce.filter((t) => !t.far), () => 0, one);
    place(spruceGeo, std('#ffffff', { flatShading: true, roughness: 0.9 }), spruce, () => 0, one, (t) =>
      t.far ? ['#2E4F3A', '#34573f', '#2a4a37'][Math.floor(Math.abs(t.x + t.z)) % 3] : ['#2F5E3A', '#356B40', '#2A5535'][Math.floor(Math.abs(t.x * 3 + t.z)) % 3],
    );

    // Oak / linden: round full crowns along the quays
    const oak = this.trees.oak;
    place(new THREE.CylinderGeometry(0.18, 0.26, 2.4, 6).translate(0, 1.2, 0), std('#5e4431'), oak, () => 0, one);
    place(new THREE.IcosahedronGeometry(1.8, 1), std('#ffffff', { flatShading: true, roughness: 0.9 }), oak, (t) => 3.6 * t.s, one, (t) =>
      ['#4E8B3A', '#5B9A42', '#467F35'][Math.floor(Math.abs(t.x * 5 + t.z)) % 3],
    );
  }
}
