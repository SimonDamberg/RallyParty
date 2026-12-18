// Houses for the new worlds, drawn with instancing like scenery/buildings.js:
// Mediterranean town houses (pastel stucco, green shutters, terracotta hip
// roofs), flat-roofed villas, a bell tower, and alpine chalets (stone ground
// floor, timber upper floor with a balcony, wide low roof).
//
// Every house stands on a stone plinth that reaches 8 m below its floor, so it
// can sit on a slope without floating.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxUV, facesGeometry, hipFaces, gableFaces, painted } from '../scenery/buildings.js';
import { tileRoofTexture, tintedMaterial } from '../scenery/textures.js';
import { canvasTex, rng, tileFbm, paintPixels, grain } from '../scenery/canvas.js';

const clamp255 = (v) => Math.max(0, Math.min(255, v | 0));
const STONE = '#b9ab95';
const WHITE = '#f3eee4';
const PLINTH = 8;

function stucco(g, w, h, seed, base = 238) {
  const n = tileFbm(seed, 4, 5);
  const r = rng(seed);
  paintPixels(g, w, h, (u, v) => {
    const k = base + (n(u, v) - 0.5) * 30 + (r() - 0.5) * 8;
    return [clamp255(k), clamp255(k - 2), clamp255(k - 6)];
  });
}

/** Paired colour map and tint mask (white = take the house's paint colour). */
function pair(key, w, h, drawMap, drawMask) {
  const map = canvasTex(key, w, h, drawMap);
  const mask = canvasTex(
    key + ':mask',
    w,
    h,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#000';
      drawMask(g, w, h);
    },
    { color: false },
  );
  return { map, mask };
}

function louvres(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(0,0,0,.22)';
  for (let yy = y + 6; yy < y + h - 4; yy += 7) g.fillRect(x + 3, yy, w - 6, 2);
  g.fillStyle = 'rgba(255,255,255,.12)';
  for (let yy = y + 8; yy < y + h - 4; yy += 7) g.fillRect(x + 3, yy, w - 6, 1);
  g.strokeStyle = 'rgba(0,0,0,.35)';
  g.lineWidth = 2;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

function darkGlass(g, x, y, w, h) {
  const grd = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  grd.addColorStop(0, '#6c7f8d');
  grd.addColorStop(0.4, '#2c3844');
  grd.addColorStop(1, '#141b22');
  g.fillStyle = grd;
  g.fillRect(x, y, w, h);
}

/** Two upper-floor bays (5.6 m × 3 m): one with open shutters, one closed. */
export function medFacade() {
  const W = 512;
  const H = 256;
  const shutter = '#3f7563';
  const wins = [
    [92, 66, 168, 196, true],
    [348, 66, 424, 196, false],
  ];
  return pair(
    'med-facade',
    W,
    H,
    (g) => {
      stucco(g, W, H, 21);
      for (const [x0, y0, x1, y1, open] of wins) {
        // weathering under the sill
        const grd = g.createLinearGradient(0, y1, 0, H);
        grd.addColorStop(0, 'rgba(90,70,50,.14)');
        grd.addColorStop(1, 'rgba(90,70,50,0)');
        g.fillStyle = grd;
        g.fillRect(x0 - 4, y1, x1 - x0 + 8, H - y1);
        // stone surround and sill
        g.fillStyle = '#efe7d8';
        g.fillRect(x0 - 9, y0 - 9, x1 - x0 + 18, y1 - y0 + 12);
        g.fillStyle = '#e3d9c6';
        g.fillRect(x0 - 14, y1 + 2, x1 - x0 + 28, 8);
        g.fillStyle = 'rgba(0,0,0,.25)';
        g.fillRect(x0 - 14, y1 + 10, x1 - x0 + 28, 5);
        darkGlass(g, x0, y0, x1 - x0, y1 - y0);
        g.fillStyle = '#f2efe8';
        g.fillRect((x0 + x1) / 2 - 2, y0, 4, y1 - y0);
        g.fillRect(x0, y0 + (y1 - y0) * 0.45, x1 - x0, 4);
        g.fillStyle = 'rgba(0,0,0,.2)';
        g.fillRect(x0, y0, x1 - x0, 6);
        const sw = (x1 - x0) / 2;
        if (open) {
          louvres(g, x0 - sw - 10, y0 - 2, sw, y1 - y0 + 4, shutter);
          louvres(g, x1 + 10, y0 - 2, sw, y1 - y0 + 4, shutter);
        } else {
          louvres(g, x0, y0, sw, y1 - y0, shutter);
          louvres(g, x0 + sw, y0, sw, y1 - y0, shutter);
        }
        // flower box on the open window
        if (open) {
          g.fillStyle = '#8a5a3a';
          g.fillRect(x0 - 4, y1 - 4, x1 - x0 + 8, 12);
          const r = rng(x0);
          for (let i = 0; i < 26; i++) {
            g.fillStyle = r() < 0.55 ? (r() < 0.5 ? '#d8344f' : '#f06a8c') : '#4f8a3a';
            g.beginPath();
            g.arc(x0 + r() * (x1 - x0), y1 - 6 - r() * 10, 3 + r() * 3, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
      // floor band
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.fillRect(0, H - 10, W, 6);
      grain(g, W, H, 23, 2500, 0.04);
    },
    (g) => {
      for (const [x0, y0, x1, y1, open] of wins) {
        g.fillRect(x0 - 14, y0 - 9, x1 - x0 + 28, y1 - y0 + 24);
        const sw = (x1 - x0) / 2;
        if (open) {
          g.fillRect(x0 - sw - 10, y0 - 2, sw, y1 - y0 + 4);
          g.fillRect(x1 + 10, y0 - 2, sw, y1 - y0 + 4);
        }
      }
      g.fillRect(0, H - 10, W, 6);
    },
  );
}

/** Ground floor (5.6 m × 3.2 m): an arched wooden door and an arched shop window. */
export function medGround() {
  const W = 512;
  const H = 256;
  const arch = (g, x0, x1, y0, y1) => {
    const r = (x1 - x0) / 2;
    g.beginPath();
    g.moveTo(x0, y1);
    g.lineTo(x0, y0 + r);
    g.arc(x0 + r, y0 + r, r, Math.PI, 0);
    g.lineTo(x1, y1);
    g.closePath();
  };
  const door = [70, 186, 70, 250];
  const shop = [300, 450, 60, 250];
  return pair(
    'med-ground',
    W,
    H,
    (g) => {
      stucco(g, W, H, 27, 228);
      // stone base course
      g.fillStyle = '#cbbfa9';
      g.fillRect(0, H - 22, W, 22);
      for (const [x0, x1, y0, y1] of [door, shop]) {
        g.fillStyle = '#e6dccb';
        arch(g, x0 - 10, x1 + 10, y0 - 10, y1);
        g.fill();
      }
      // door: planks
      arch(g, ...door);
      g.fillStyle = '#5a3a24';
      g.fill();
      g.save();
      arch(g, ...door);
      g.clip();
      g.fillStyle = 'rgba(0,0,0,.25)';
      for (let x = door[0] + 14; x < door[1]; x += 16) g.fillRect(x, door[2], 3, door[3] - door[2]);
      g.restore();
      // shop window under a striped awning
      arch(g, ...shop);
      g.save();
      g.clip();
      darkGlass(g, shop[0], shop[2], shop[1] - shop[0], shop[3] - shop[2]);
      g.fillStyle = 'rgba(255,214,150,.35)';
      g.fillRect(shop[0], shop[2] + 70, shop[1] - shop[0], 120);
      g.restore();
      g.fillStyle = '#f2efe8';
      g.fillRect(shop[0], shop[2] + 64, shop[1] - shop[0], 5);
      g.fillRect((shop[0] + shop[1]) / 2 - 2, shop[2] + 64, 4, shop[3] - shop[2] - 64);
      grain(g, W, H, 29, 2500, 0.045);
    },
    (g) => {
      g.fillRect(0, H - 22, W, 22);
      for (const [x0, x1, y0, y1] of [door, shop]) {
        arch(g, x0 - 10, x1 + 10, y0 - 10, y1);
        g.fill();
      }
    },
  );
}

/** Chalet timber (2.4 m × 2.8 m): dark larch boards and a window with a carved frame. */
export function chaletWood() {
  const W = 256;
  const H = 256;
  const win = [80, 70, 176, 190];
  return pair(
    'chalet-wood',
    W,
    H,
    (g) => {
      const n = tileFbm(41, 2, 4);
      const r = rng(43);
      paintPixels(g, W, H, (u, v, x) => {
        const board = Math.floor(x / 32);
        const k = 215 + (n(u * 0.3 + board * 0.17, v * 3) - 0.5) * 50 + (r() - 0.5) * 10 - (x % 32 < 2 ? 80 : 0);
        return [clamp255(k), clamp255(k * 0.97), clamp255(k * 0.92)];
      });
      g.fillStyle = '#efe7d6';
      g.fillRect(win[0] - 12, win[1] - 12, win[2] - win[0] + 24, win[3] - win[1] + 24);
      darkGlass(g, ...[win[0], win[1], win[2] - win[0], win[3] - win[1]]);
      g.fillStyle = '#efe7d6';
      g.fillRect((win[0] + win[2]) / 2 - 3, win[1], 6, win[3] - win[1]);
      g.fillRect(win[0], (win[1] + win[3]) / 2 - 3, win[2] - win[0], 6);
      // red geraniums
      const rr = rng(47);
      g.fillStyle = '#6b4a30';
      g.fillRect(win[0] - 16, win[3] + 8, win[2] - win[0] + 32, 14);
      for (let i = 0; i < 30; i++) {
        g.fillStyle = rr() < 0.6 ? '#d42d3c' : '#3f7a2e';
        g.beginPath();
        g.arc(win[0] - 12 + rr() * (win[2] - win[0] + 24), win[3] + 6 - rr() * 10, 3 + rr() * 3, 0, Math.PI * 2);
        g.fill();
      }
    },
    (g) => {
      g.fillRect(win[0] - 16, win[1] - 12, win[2] - win[0] + 32, win[3] - win[1] + 40);
    },
  );
}

/** Rough whitewashed stone for chalet ground floors and the bell tower (4 m tiles). */
export function rubbleTexture() {
  return canvasTex('rubble', 256, 256, (g, W, H) => {
    g.fillStyle = '#d8d2c6';
    g.fillRect(0, 0, W, H);
    const r = rng(61);
    for (let i = 0; i < 160; i++) {
      const x = r() * W;
      const y = r() * H;
      const s = 10 + r() * 22;
      const v = 190 + r() * 50;
      g.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
      g.beginPath();
      g.ellipse(x, y, s, s * 0.6, r() * 0.4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.12)';
      g.stroke();
    }
    grain(g, W, H, 63, 2500, 0.05);
  });
}

// ---------------------------------------------------------------- prototypes
const GH = 3.2;
const FH = 3.0;

function plinth(w, d) {
  return painted(boxUV(w + 0.3, PLINTH, d + 0.3, 1, 1, -PLINTH + 0.05), STONE);
}

function medHouse({ w, d, floors, roof = 'hip', terrace = false }) {
  const H = GH + floors * FH;
  const ground = boxUV(w, GH, d, 5.6, GH, 0, [0.02, 0.5]);
  const body = boxUV(w, floors * FH, d, 5.6, FH, GH, [0.02, 0.5]);
  const trim = [plinth(w, d), painted(boxUV(w + 0.5, 0.35, d + 0.5, 1, 1, H - 0.1), WHITE)];
  let roofGeo = null;
  let top = H;
  if (roof === 'flat') {
    // parapet with a roof terrace
    trim.push(painted(boxUV(w + 0.2, 0.9, 0.25, 1, 1, H).translate(0, 0, d / 2), WHITE));
    trim.push(painted(boxUV(w + 0.2, 0.9, 0.25, 1, 1, H).translate(0, 0, -d / 2), WHITE));
    trim.push(painted(boxUV(0.25, 0.9, d, 1, 1, H).translate(w / 2, 0, 0), WHITE));
    trim.push(painted(boxUV(0.25, 0.9, d, 1, 1, H).translate(-w / 2, 0, 0), WHITE));
    top = H + 0.9;
  } else {
    const rise = Math.min(w, d) * 0.22;
    const faces = w >= d ? hipFaces(w, d, rise, H + 0.25, 0.6) : hipFaces(d, w, rise, H + 0.25, 0.6).map((f) => f.map((p) => new THREE.Vector3(p.z, p.y, p.x)));
    roofGeo = facesGeometry(faces, 2, 2);
    top = H + rise;
  }
  if (terrace) {
    // a pergola-shaded terrace on the front
    trim.push(painted(boxUV(w * 0.9, 0.25, 3, 1, 1, GH - 0.1).translate(0, 0, d / 2 + 1.5), WHITE));
    trim.push(painted(boxUV(w * 0.9, 0.9, 0.12, 1, 1, GH).translate(0, 0, d / 2 + 2.95), WHITE));
  }
  return {
    footprint: [w, d],
    height: top,
    parts: { ground, body, trim: mergeGeometries(trim.map((g) => (g.index ? g.toNonIndexed() : g))), ...(roofGeo ? { roof: roofGeo } : {}) },
    mats: { ground: 'medGround', body: 'medFacade', trim: 'trim', roof: 'tile' },
  };
}

function bellTower() {
  const w = 4.4;
  const h = 19;
  const body = boxUV(w, h, w, 4, 4, 0);
  const trim = [plinth(w, w), painted(boxUV(w + 0.6, 0.5, w + 0.6, 1, 1, h - 4.2), WHITE), painted(boxUV(w + 0.6, 0.5, w + 0.6, 1, 1, h), WHITE)];
  // belfry openings: dark slots on each face
  for (const [x, z, sx, sz] of [[0, w / 2 + 0.01, 1.4, 0.05], [0, -w / 2 - 0.01, 1.4, 0.05], [w / 2 + 0.01, 0, 0.05, 1.4], [-w / 2 - 0.01, 0, 0.05, 1.4]])
    trim.push(painted(boxUV(sx, 2.6, sz, 1, 1, h - 3.3).translate(x, 0, z), '#2a2420'));
  const roof = facesGeometry(hipFaces(w, w, 3.6, h + 0.5, 0.35), 2, 2);
  return {
    footprint: [w, w],
    height: h + 4,
    parts: { body, trim: mergeGeometries(trim.map((g) => (g.index ? g.toNonIndexed() : g))), roof },
    mats: { body: 'rubble', trim: 'trim', roof: 'tile' },
  };
}

function chalet({ w, d, upper = 1, snowy = false }) {
  const SH = 3.0;
  const WH = upper * 2.8;
  const H = SH + WH;
  const rise = d * 0.28;
  const gf = gableFaces(w, d, rise, H, 1.4);
  const stone = boxUV(w, SH, d, 4, 4, 0);
  const wood = mergeGeometries([boxUV(w, WH, d, 2.4, 2.8, SH, [0.3, 0.1]), facesGeometry(gf.gables, 2.4, 2.8)].map((g) => (g.index ? g.toNonIndexed() : g)));
  const trim = [plinth(w, d)];
  // balcony on the long side, with a timber railing
  trim.push(painted(boxUV(w + 0.6, 0.22, 1.5, 1, 1, SH + 0.05).translate(0, 0, d / 2 + 0.75), '#6e4a2c'));
  trim.push(painted(boxUV(w + 0.6, 1.0, 0.14, 1, 1, SH + 0.27).translate(0, 0, d / 2 + 1.45), '#7d5432'));
  // snow sitting on the roof planes, just above the tiles
  const snow = gf.roof.map((f) => f.map((p) => p.clone().add(new THREE.Vector3(0, 0.22, 0))));
  return {
    footprint: [w, d],
    height: H + rise,
    parts: {
      stone,
      wood,
      trim: mergeGeometries(trim.map((g) => (g.index ? g.toNonIndexed() : g))),
      roof: facesGeometry(gf.roof, 2, 2),
      ...(snowy ? { snow: facesGeometry(snow, 4, 4) } : {}),
    },
    mats: { stone: 'rubble', wood: 'chaletWood', trim: 'trim', roof: 'shingle', snow: 'snow' },
  };
}

export const HOUSES = {
  med2: () => medHouse({ w: 7, d: 8, floors: 1 }),
  med3: () => medHouse({ w: 6.4, d: 9, floors: 2 }),
  med4: () => medHouse({ w: 6, d: 9.5, floors: 3 }),
  med5: () => medHouse({ w: 8.4, d: 10, floors: 4 }),
  medWide: () => medHouse({ w: 11.2, d: 9, floors: 2 }),
  villa: () => medHouse({ w: 11, d: 8.5, floors: 1, terrace: true }),
  villaFlat: () => medHouse({ w: 9, d: 8, floors: 1, roof: 'flat', terrace: true }),
  flat3: () => medHouse({ w: 8, d: 8, floors: 2, roof: 'flat' }),
  tower: bellTower,
  chalet: () => chalet({ w: 9.6, d: 8 }),
  chaletBig: () => chalet({ w: 13, d: 10, upper: 2 }),
  hut: () => chalet({ w: 6, d: 5, upper: 0.8 }),
};

let MATS = null;
function materials() {
  if (MATS) return MATS;
  const f = medFacade();
  const gr = medGround();
  const cw = chaletWood();
  const tile = tileRoofTexture();
  MATS = {
    medFacade: tintedMaterial(f.map, f.mask, { roughness: 0.9 }),
    medGround: tintedMaterial(gr.map, gr.mask, { roughness: 0.9 }),
    chaletWood: tintedMaterial(cw.map, cw.mask, { roughness: 0.9 }),
    rubble: new THREE.MeshStandardMaterial({ map: rubbleTexture(), roughness: 0.95 }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    tile: new THREE.MeshStandardMaterial({ map: tile, roughness: 0.72 }),
    shingle: new THREE.MeshStandardMaterial({ map: tile, roughness: 0.85 }),
    snow: new THREE.MeshStandardMaterial({ color: '#f4f8ff', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  return MATS;
}

/** Collects house placements (kind, position, facing, paint and roof colours) and builds them. */
export class Houses {
  constructor() {
    this.items = [];
    this.protos = {};
  }

  proto(kind) {
    return (this.protos[kind] ||= HOUSES[kind]());
  }

  radius(kind) {
    const [w, d] = this.proto(kind).footprint;
    return Math.hypot(w, d) / 2;
  }

  add(kind, x, y, z, rotY, paint = '#ffffff', roof = '#ffffff') {
    this.items.push({ kind, x, y, z, rotY, paint, roof });
  }

  get count() {
    return this.items.length;
  }

  build(parent) {
    const mats = materials();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const col = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const byKind = {};
    for (const it of this.items) (byKind[it.kind] ||= []).push(it);
    const meshes = [];
    for (const [kind, list] of Object.entries(byKind)) {
      const p = this.proto(kind);
      for (const [part, geo] of Object.entries(p.parts)) {
        const im = new THREE.InstancedMesh(geo, mats[p.mats[part]], list.length);
        list.forEach((it, i) => {
          q.setFromAxisAngle(up, it.rotY);
          m.compose(new THREE.Vector3(it.x, it.y, it.z), q, one);
          im.setMatrixAt(i, m);
          if (part === 'roof') im.setColorAt(i, col.set(it.roof));
          else if (p.mats[part] === 'medFacade' || p.mats[part] === 'medGround' || p.mats[part] === 'chaletWood') im.setColorAt(i, col.set(it.paint));
        });
        im.castShadow = part !== 'snow';
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = `house:${kind}:${part}`;
        parent.add(im);
        meshes.push(im);
      }
    }
    return meshes;
  }
}
