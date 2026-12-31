// Riviera: the circuit sits on the harbour front of a sunny Mediterranean
// bay. Beyond the pit lane: the marina with its pontoons and bobbing boats, a
// stone breakwater, a lighthouse on a rocky islet and an ocean liner offshore.
// A pastel village of shuttered houses climbs the hill on the west shore,
// villas and umbrella pines dot the east headland, and snowy peaks rise far
// inland. All the boats, cars, trees, rocks and flowers are CC0 models (see
// public/models/CREDITS.md); the houses, lighthouse and terrain are generated.
import * as THREE from 'three';
import { World } from './base.js';
import { loadKit, Scatter } from './kit.js';
import { Land, fbm, ridged, smoothstep, outsideCircuit, C, mix } from './land.js';
import { makeWater, waterLook } from './ocean.js';
import { Houses } from './houses.js';
import { Flora, verge } from './flora.js';
import { Taken, insideTrack, mergeAll, bobbing, wakeTexture, promenade } from './props.js';
import { rng, canvasTex } from '../scenery/canvas.js';
import { pavingTexture, stoneTexture } from '../scenery/textures.js';

const WL = -1.6; // sea level (the circuit is at 0)
const QZ = -64; // the harbour quay north of the pit lane
const HX = 104; // half-width of the harbour at the quay
const EAST_TIP = -300; // the east headland ends here; open sea beyond
const ISLET = { x: 20, z: -206, r: 20 };
const APRON = { x0: -84, x1: 82, z0: QZ, z1: 62 };
const QUAY_W = 10; // paved quay along the harbour
const PALMS = ['tree-palmdetailedtall', 'tree-palmtall', 'tree-palmbend'];
// flower colours: bougainvillea, lavender, white, coral, sun yellow
const BLOOMS = ['#d8418f', '#9b7fd8', '#f7f2ea', '#f27a5c', '#f5c542'];
const UMBRELLA = ['TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3'];
const PAINT = ['#f2c46d', '#ec9a62', '#d9674e', '#f6e4c2', '#f1a7a1', '#e8d18a', '#f7b475', '#c9583f', '#fbeedb', '#a9cbd0', '#e9b38f', '#f3d7a7'];
const ROOF = ['#c8653d', '#b9573a', '#d47a4b', '#a94c35', '#c96f4a'];

const westShore = (z) => -HX - 30 * smoothstep(QZ, -300, z) - 50 * smoothstep(-300, -620, z);
const eastShore = (z) => HX + 18 * smoothstep(QZ, -260, z);
/** 0 in the harbour (quays), 1 on the natural coast further out. */
const wildness = (z) => smoothstep(-175, -260, z);

export default class RivieraWorld extends World {
  static id = 'riviera';
  // Layout numbers the world lab may tune (hillclimb --layout): heights in metres.
  static layout = { eastHill: 31 };
  static layoutRanges = { eastHill: [26, 70] };

  // lab:look:start
  static look = {
    sunElev: 31,
    sunAzim: -60,
    sunIntensity: 4.026,
    sunColor: '#ffe6c4',
    hemiSky: '#cfe3ff',
    hemiGround: '#6b6a3c',
    hemiIntensity: 1.069,
    envIntensity: 0.891,
    exposure: 0.897,
    bloom: 0.266,
    bloomThreshold: 0.95,
    fogNear: 225.515,
    fogFar: 1400,
    skyTop: '#2f6fd0',
    skyHorizon: '#f6dcc0',
    skyBottom: '#e8c9a6',
    fogColor: '#e9d9c8',
    haze: 0.515,
    clouds: 0.22,
    cloudShade: '#a8a9c0',
    saturation: 1.036,
    contrast: 1.011,
    vignette: 0.454,
    warmth: 0.259,
    camOverview: 32,
    camLobby: 2.365,
  };
  // lab:look:end

  ads = ['RALLYPARTY', 'RIVIERANS GP', 'GRAND PRIX', 'HAMNHÅRNÅLEN', 'GASEN I BOTTEN', 'SNABBASTE VARV', 'DEPÅSTOPP', 'DOLCE VITA'];
  spaceRim = '#fff6e8';

  async preload() {
    this.kit = await loadKit('riviera');
    // Kenney's minty palm leaves and pink bark, in Riviera colours
    this.kit.recolor({ leafsGreen: '#4d9a3a', leafsDark: '#3c7a30', woodBark: '#a58466', woodBarkDark: '#7d6450' });
    // the twisted trees stand in for umbrella pines: deep green, not autumn red
    this.kit.retint({ Leaves_TwistedTree: '#46702e' });
  }

  // ---------------------------------------------------------------- the land
  /** > 0 in the sea (roughly metres from the shore), < 0 on land. */
  coast(x, z) {
    const dW = x - westShore(z);
    let s = Math.min(QZ - z, dW, eastShore(z) - x);
    s = Math.max(s, Math.min(EAST_TIP - z, dW));
    s = Math.max(s, -650 - z);
    s = Math.min(s, Math.hypot(x - ISLET.x, z - ISLET.z) - ISLET.r);
    const wild = wildness(z);
    if (wild > 0) s += wild * (fbm(x * 0.016 + 11, z * 0.016 - 4, 3) - 0.5) * 56;
    return s;
  }

  height(x, z) {
    const s = this.coast(x, z);
    const wild = wildness(z);
    if (s > 0) {
      // quay walls drop straight into deep water; natural shores shelve gently
      const depth = (3.8 + s * 0.04) * (1 - wild) + (0.25 + s * 0.13) * wild;
      return WL - Math.min(16, depth);
    }
    const L = -s;
    if (wild < 0.001 && L < 7.5) return -6; // hidden under the paved quay
    const dC = outsideCircuit(x, z, APRON, 14);
    if (dC <= 0) return -0.04;
    const r = Math.hypot(x, z);
    const west = 100 * smoothstep(-95, -340, x);
    const east = this.layout.eastHill * smoothstep(92, 270, x);
    const head = 46 * smoothstep(-80, -250, z) * smoothstep(96, 150, x);
    const south = 42 * smoothstep(80, 340, z);
    const n1 = fbm(x * 0.006 + 2, z * 0.006 + 9, 4);
    let h = Math.max(west, east, head, south) * (0.45 + n1);
    h += ridged(x * 0.008, z * 0.008, 4) * 20 * smoothstep(30, 160, dC);
    const isl = Math.hypot(x - ISLET.x, z - ISLET.z);
    h += 16 * Math.max(0, 1 - isl / (ISLET.r * 1.1));
    // the high mountains far inland, with snow on top
    h += 330 * smoothstep(460, 980, r) * (0.3 + 0.95 * ridged(x * 0.0032 + 5, z * 0.0032, 5));
    h *= smoothstep(0, 45, dC);
    // the coast: cliffs on the headlands, low rocks and coves elsewhere
    const k = 0.22 + 1.5 * smoothstep(0.35, 0.7, fbm(x * 0.01 - 3, z * 0.01 + 1, 2));
    const limit = (L * 1.4) * (1 - wild) + (WL + 0.4 + L * k) * wild;
    return Math.min(h, limit);
  }

  /** 0..1: where the village houses stand. */
  town(x, z) {
    const v1 = 1 - Math.hypot((x + 162) / 95, (z + 120) / 125);
    const v2 = 0.85 * (1 - Math.hypot((x + 135) / 58, (z - 25) / 72));
    const v3 = 0.6 * (1 - Math.hypot((x - 160) / 62, (z + 70) / 90));
    const v4 = 0.5 * (1 - Math.hypot((x + 20) / 120, (z - 170) / 50));
    const t = Math.max(v1, v2, v3, v4) * 1.7 + (fbm(x * 0.03, z * 0.03, 2) - 0.5) * 0.7;
    return Math.max(0, Math.min(1, t));
  }

  /** 0..1: woods of umbrella pines and scrub. */
  forest(x, z) {
    return smoothstep(0.4, 0.62, fbm(x * 0.011 + 3, z * 0.011 - 5, 3)) * (1 - this.town(x, z));
  }

  colorAt(x, z, h, slope, n) {
    const r = Math.hypot(x, z);
    if (outsideCircuit(x, z, APRON, 14) <= 0 && h > -1) {
      const ring = outsideCircuit(x, z, { x0: -70, x1: 68, z0: -54, z1: 50 }, 18);
      return ring < 6 ? mix(C('#dccbaa'), C('#cdb998'), n) : mix(C('#6c9a3c'), C('#5e8a35'), n);
    }
    if (h < WL + 0.15) return mix(C('#e2d0a1'), C('#7f9c93'), smoothstep(WL, WL - 9, h));
    let c = mix(C('#8eaa4c'), C('#62803a'), n);
    c = mix(c, C('#4c6630'), this.forest(x, z) * 0.75);
    c = mix(c, C('#b9ac6c'), smoothstep(0.62, 0.8, fbm(x * 0.02 + 9, z * 0.02, 2)) * 0.55);
    // old olive terraces on the south hills
    c = mix(c, C('#a49a5e'), smoothstep(10, 30, h) * smoothstep(60, 140, z) * (0.5 + 0.5 * Math.sin(h * 1.3)) * 0.35);
    c = mix(c, C('#cdb58c'), this.town(x, z) * 0.5);
    c = mix(c, C('#ecdcae'), smoothstep(WL + 1.8, WL + 0.6, h) * (1 - smoothstep(0.18, 0.4, slope)));
    c = mix(c, mix(C('#d2c5ae'), C('#9b8d79'), n), smoothstep(0.3, 0.55, slope));
    c = mix(c, C('#56684e'), smoothstep(420, 800, r) * 0.55);
    const snow = smoothstep(215, 275, h + (n - 0.5) * 60) * (1 - smoothstep(0.55, 0.8, slope) * 0.6);
    return mix(c, C('#f3f6fb'), snow);
  }

  lawnStyle() {
    return { light: '#6db54b', dark: '#4f9a3e', dry: '#a7b55f', stripe: 0.04, stripeWidth: 7 };
  }

  grandstandStyle() {
    return {
      ...super.grandstandStyle(),
      concrete: '#ece4d6',
      banner: '★ RALLYPARTY RIVIERANS GRAND PRIX ★',
      crowd: ['#830017', '#A8102E', '#F6F1EC', '#F2C46D', '#2F7FD0', '#FF7A1A', '#00A86B', '#F1A7A1', '#FFD000', '#3FC1C9'],
    };
  }

  // ---------------------------------------------------------------- build
  buildScenery(b) {
    const s = b.scene;
    const kit = this.kit;
    const H = (x, z) => this.height(x, z);
    this.rand = rng(1907);
    this.taken = new Taken();
    for (const g of this.grandstandReserve(b)) this.taken.add(g.x, g.z, g.r);

    this.land = new Land(H, (x, z, h, sl, n) => this.colorAt(x, z, h, sl, n), { extent: 1450, segments: 320, power: 1.9 });
    s.add(Object.assign(this.land.mesh(), { userData: { lab: 'ground' } }));
    this.water = makeWater(H, { level: WL, rect: [-720, -760, 1440], res: 400, maxDepth: 12, shallow: '#43c7c6', deep: '#0b4777' });
    s.add(this.water);
    this.onLook(waterLook(this.water));
    this.applyLook();

    this.flora = new Flora({ grass: { base: '#3a7a2e', tip: '#a3d061', dry: '#d6c985' }, seed: 1907 });
    promenade(this, b, {
      planter: (x, z, i) => {
        this.flora.bush(x, 0, z, 1.5, i % 3 ? '#4c8a38' : '#5a9440');
        this.flora.patch(x, 0, z, 1.8, { tufts: 4, flowers: 3, colors: [BLOOMS[i % BLOOMS.length]], scale: 1.1 });
      },
    });
    this.buildQuays(b);
    this.buildMarina(b);
    this.buildLighthouses(b);
    this.buildVillage(b);
    this.buildNature(b);
    this.buildInfield(b);
    this.buildBoatsAtSea(b);
    verge(b, this.flora, { colors: BLOOMS, taken: this.taken, seed: 19 });
    this.flora.build(s);
  }

  /** Is (x, z) free for a prop of radius r: on the land, off the circuit, clear of the stands? */
  freeOnLand(b, x, z, r, { track = 9, inApron = true } = {}) {
    if (this.coast(x, z) > -r * 0.6) return false;
    const dC = outsideCircuit(x, z, APRON, 14);
    if (dC <= 0 && !inApron) return false;
    if (Math.abs(x) < 110 && z > QZ - 2 && z < 80 && b._clearance(x, z) < track + r) return false;
    if (Math.abs(x) < 104 && z > QZ - 1 && z < QZ + QUAY_W + 1) return false; // the quay itself
    return this.taken.free(x, z, r);
  }

  // ---------------------------------------------------------------- quays
  buildQuays(b) {
    const s = b.scene;
    const north = [];
    const west = [];
    const east = [];
    for (let z = -172; z <= QZ; z += 3) west.push([westShore(z), z]);
    for (let x = -HX; x <= HX; x += 4) north.push([x, QZ]);
    for (let z = QZ; z >= -172; z -= 3) east.push([eastShore(z), z]);
    const top = new THREE.MeshStandardMaterial({ map: pavingTexture(), color: '#f1e6d2', roughness: 0.88 });
    const wall = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#e6dccb', roughness: 0.92 });
    for (const [pts, nx, nz] of [[west, -1, 0], [north, 0, 1], [east, 1, 0]]) {
      const { top: t, wall: w } = quayStrip(pts, nx, nz, QUAY_W);
      const mt = new THREE.Mesh(t, top);
      const mw = new THREE.Mesh(w, wall);
      mt.receiveShadow = mw.receiveShadow = true;
      s.add(mt, mw);
    }
    // bollards along the edge
    const bollard = new THREE.CylinderGeometry(0.18, 0.24, 0.7, 8).translate(0, 0.35, 0);
    const pts = [...west, ...north, ...east].filter((_, i) => i % 3 === 0);
    const im = new THREE.InstancedMesh(bollard, new THREE.MeshStandardMaterial({ color: '#2c3036', roughness: 0.5, metalness: 0.4 }), pts.length);
    const m = new THREE.Matrix4();
    pts.forEach(([x, z], i) => {
      const inX = x < -HX + 1 ? -0.8 : x > HX - 1 ? 0.8 : 0;
      const inZ = Math.abs(z - QZ) < 0.1 ? 0.8 : 0;
      im.setMatrixAt(i, m.makeTranslation(x + inX, 0.03, z + inZ));
    });
    im.castShadow = true;
    s.add(im);

    // palms and café parasols along the harbour promenade
    const sc = new Scatter(this.kit, { chunk: 70 });
    for (let x = -92; x <= 92; x += 15) {
      const z = QZ + 6.5;
      if (b._clearance(x, z) < 4) continue;
      sc.add(PALMS[(x / 15 + 7) % 2 | 0], x, 0.03, z, { rot: x * 0.7, scale: 7.5 + (x % 4) });
    }
    for (const [x0, x1] of [[-90, -58], [58, 90]]) {
      for (let x = x0; x <= x1; x += 5.5) {
        sc.add(this.rand() < 0.5 ? 'detail-parasol-a' : 'detail-parasol-b', x, 0.03, QZ + 3.2, { rot: this.rand() * 6, scale: 6.5 });
      }
    }
    // the waterfront road on the west quay: parked cars and parasols
    const cars = ['sedan', 'taxi', 'van', 'suv', 'hatchback-sports', 'sedan-sports', 'suv-luxury'];
    for (let z = QZ - 8; z > -168; z -= 6.4) {
      if (this.rand() < 0.3) continue;
      sc.add(cars[(this.rand() * cars.length) | 0], westShore(z) - 3.6, 0.03, z, { rot: this.rand() < 0.5 ? 0 : Math.PI, scale: 1.75 });
    }
    for (let z = QZ - 10; z > -168; z -= 7) {
      if (this.rand() < 0.45) continue;
      sc.add('detail-parasol-a', westShore(z) - 8, 0.03, z, { rot: this.rand() * 6, scale: 6.2 });
    }
    sc.build(s);
  }

  // ---------------------------------------------------------------- marina
  buildMarina(b) {
    const s = b.scene;
    const kit = this.kit;
    const deck = new THREE.MeshStandardMaterial({ color: '#a98763', roughness: 0.8 });
    const post = new THREE.MeshStandardMaterial({ color: '#6c5a48', roughness: 0.85 });
    const geos = [];
    const posts = [];
    const boats = new Scatter(kit, { chunk: 90 });
    const small = ['boat-speed-a', 'boat-speed-c', 'boat-speed-e', 'boat-speed-h', 'boat-sail-a', 'boat-sail-b', 'boat-fishing-small', 'boat-sail-a', 'boat-speed-a'];
    const len = 46;
    for (const px of [-82, -58, -34, 34, 58, 82]) {
      geos.push(new THREE.BoxGeometry(2.6, 0.35, len).translate(px, WL + 0.5, QZ - len / 2));
      for (let z = QZ - 4; z > QZ - len; z -= 5.6) {
        posts.push(new THREE.CylinderGeometry(0.16, 0.16, 2.4, 6).translate(px + 1.4, WL + 0.2, z));
        posts.push(new THREE.CylinderGeometry(0.16, 0.16, 2.4, 6).translate(px - 1.4, WL + 0.2, z));
        for (const side of [-1, 1]) {
          if (this.rand() < 0.18) continue;
          const name = small[(this.rand() * small.length) | 0];
          const sc = 2.2 + this.rand() * 0.5;
          const half = (kit.size(name).z * sc) / 2;
          boats.add(name, px + side * (1.3 + 0.6 + half), WL - 0.15, z - 2.8, { rot: side * Math.PI / 2 + Math.PI, scale: sc, shadows: true });
        }
      }
    }
    // big motor yachts moored along the outer quay of the east harbour
    for (let z = QZ - 12; z > -160; z -= 16) {
      boats.add('boat-speed-h', eastShore(z) - 5.5, WL - 0.2, z, { rot: Math.PI, scale: 4.2 });
    }
    // rowing boats pulled up by the west quay
    for (let z = QZ - 20; z > -150; z -= 23) boats.add('boat-row-small', westShore(z) + 4, WL - 0.1, z, { rot: 1.2 + this.rand(), scale: 2.2 });
    const pier = new THREE.Mesh(mergeAll(geos), deck);
    pier.receiveShadow = pier.castShadow = true;
    const postMesh = new THREE.Mesh(mergeAll(posts), post);
    s.add(pier, postMesh);
    const bob = new Map();
    boats.build(s, { material: (m) => bob.get(m) || bob.set(m, bobbing(m)).get(m) });

    // the breakwater, from the east quay out across the harbour mouth
    const moleZ = -150;
    const x0 = eastShore(moleZ) + 6;
    const x1 = 34;
    const mole = new THREE.Mesh(new THREE.BoxGeometry(x0 - x1, 2.4, 7).translate((x0 + x1) / 2, WL + 1.0, moleZ), new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#e2d6c2', roughness: 0.9 }));
    mole.receiveShadow = mole.castShadow = true;
    s.add(mole);
    const rocks = new Scatter(kit, { chunk: 120 });
    for (let x = x1 - 2; x < x0; x += 3.2) {
      const r = this.rand;
      rocks.add(['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'][(r() * 3) | 0], x, WL - 0.6, moleZ - 4.8 - r() * 1.6, { rot: r() * 6, scale: 0.9 + r() * 0.6, shadows: false });
    }
    rocks.build(s);
    this.moleEnd = new THREE.Vector3(x1 + 2, WL + 2.2, moleZ);
  }

  // ---------------------------------------------------------------- lighthouses
  buildLighthouses(b) {
    const s = b.scene;
    const big = lighthouse({ h: 17, r: 2.1, band: '#c8323a', glass: '#ffe7a8' });
    const ix = ISLET.x - 4;
    const iz = ISLET.z - 2;
    big.position.set(ix, this.height(ix, iz) - 0.3, iz);
    s.add(big);
    const small = lighthouse({ h: 6.5, r: 0.9, band: '#2f9a5a', glass: '#c9ffd8' });
    small.position.copy(this.moleEnd);
    s.add(small);
    this.lanterns = [big.userData.lantern, small.userData.lantern];
    b.updaters.push((dt, t) => {
      for (const [i, l] of this.lanterns.entries()) l.material.emissiveIntensity = 1.6 + 1.2 * Math.max(0, Math.sin(t * (i ? 2.1 : 0.9)));
    });
    // a keeper's cottage next to the big light
    this.houses ||= new Houses();
    this.houses.add('med2', ix + 9, this.height(ix + 9, iz + 2), iz + 2, 0.4, '#fbeedb', '#c8653d');
    this.taken.add(ix, iz, 14);
  }

  // ---------------------------------------------------------------- village
  buildVillage(b) {
    const s = b.scene;
    const houses = (this.houses ||= new Houses());
    const r = this.rand;
    const pick = (a) => a[(r() * a.length) | 0];
    // tall harbour houses in an unbroken row along the west quay
    for (let z = QZ - 3; z > -166; ) {
      const kind = pick(['med4', 'med5', 'med4', 'med3']);
      const w = houses.proto(kind).footprint[0];
      const d = houses.proto(kind).footprint[1];
      const zc = z - w / 2;
      const x = westShore(zc) - QUAY_W - d / 2 + 0.3;
      houses.add(kind, x, 0, zc, Math.PI / 2, pick(PAINT), pick(ROOF));
      this.taken.add(x, zc, Math.max(w, d) * 0.6);
      z -= w + 0.15;
    }
    // the village climbing the hills, with a bell tower above the harbour
    const tx = -150;
    const tz = -112;
    houses.add('tower', tx, this.height(tx, tz), tz, 0.3, '#ffffff', '#c8653d');
    this.taken.add(tx, tz, 6);
    const spots = [];
    for (let z = -330; z < 230; z += 7) {
      for (let x = -330; x < 330; x += 7) {
        const jx = x + (r() - 0.5) * 6;
        const jz = z + (r() - 0.5) * 6;
        const t = this.town(jx, jz);
        if (t < 0.05 || r() > t * 0.75) continue;
        spots.push([jx, jz, t]);
      }
    }
    for (const [x, z, t] of spots) {
      const kind = t > 0.6 ? pick(['med3', 'med4', 'med2', 'medWide', 'med3', 'flat3']) : pick(['villa', 'villaFlat', 'med2', 'med3']);
      const rad = houses.radius(kind);
      if (!this.freeOnLand(b, x, z, rad + 0.6, { inApron: false, track: 20 })) continue;
      const h = this.height(x, z);
      if (h < 0.5 || h > 120) continue;
      if (this.land.slope(x, z, 4) > 0.32) continue;
      // face downhill, towards the sea
      const gx = this.height(x + 3, z) - this.height(x - 3, z);
      const gz = this.height(x, z + 3) - this.height(x, z - 3);
      const rot = Math.round(Math.atan2(-gx, -gz) / (Math.PI / 8)) * (Math.PI / 8) + (r() - 0.5) * 0.1;
      const [w, d] = houses.proto(kind).footprint;
      let lo = Infinity;
      let hi = -Infinity;
      for (const [cx, cz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
        const y = this.height(x + cx * Math.cos(rot) + cz * Math.sin(rot), z - cx * Math.sin(rot) + cz * Math.cos(rot));
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      houses.add(kind, x, lo * 0.4 + hi * 0.6, z, rot, pick(PAINT), pick(ROOF));
      this.taken.add(x, z, rad);
    }
    houses.build(s);
  }

  // ---------------------------------------------------------------- trees, rocks, flowers
  buildNature(b) {
    const s = b.scene;
    const r = this.rand;
    const sc = new Scatter(this.kit, { chunk: 70, farFrom: new THREE.Vector3(0, 0, -40), farDist: 150, blobDist: 300, blobs: true });
    const land = this.land;
    let trees = 0;
    for (let z = -700; z < 560; z += 1) {
      const zStep = 7 + Math.abs(z + 40) * 0.035;
      for (let x = -720; x < 720; ) {
        const step = 7 + Math.hypot(x, z + 40) * 0.035;
        const jx = x + (r() - 0.5) * step;
        const jz = z + (r() - 0.5) * zStep;
        x += step;
        const h = this.height(jx, jz);
        if (h < WL + 0.8 || h > 230) continue;
        const f = this.forest(jx, jz);
        const t = this.town(jx, jz);
        const dC = outsideCircuit(jx, jz, APRON, 14);
        const frame = dC > 2 && dC < 70 ? 0.4 * (1 - dC / 70) + 0.15 : 0;
        const dens = Math.max(f * 0.85, t * 0.22, frame, 0.06);
        if (r() > dens) continue;
        const sl = land.slope(jx, jz, 3);
        if (sl > 0.5) continue;
        let name;
        let scale;
        if (h > 150) {
          name = r() < 0.6 ? 'Pine_4' : 'Pine_2';
          scale = 1.3 + r() * 0.5;
        } else if (r() < 0.55) {
          name = UMBRELLA[(r() * 3) | 0];
          scale = 0.45 + r() * 0.3;
        } else if (r() < 0.6) {
          name = 'CommonTree_5';
          scale = 1.1 + r() * 0.5;
        } else {
          name = r() < 0.5 ? 'Pine_4' : 'CommonTree_3';
          scale = 1.0 + r() * 0.4;
        }
        const rad = Math.max(this.kit.size(name).x, this.kit.size(name).z) * scale * 0.3;
        if (!this.freeOnLand(b, jx, jz, rad, { inApron: false, track: 16 })) continue;
        sc.add(name, jx, h - 0.15, jz, { rot: r() * 6.28, scale });
        this.taken.add(jx, jz, rad * 0.7);
        trees++;
      }
      z += zStep - 1;
    }
    // palms on the lower slopes around the harbour and the circuit
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2;
      const d = 95 + r() * 130;
      const x = Math.cos(a) * d * 1.15;
      const z = Math.sin(a) * d - 10;
      const h = this.height(x, z);
      if (h < WL + 1 || h > 40) continue;
      if (!this.freeOnLand(b, x, z, 2, { inApron: true, track: 10 })) continue;
      sc.add(PALMS[(r() * PALMS.length) | 0], x, h, z, { rot: r() * 6, scale: 6.5 + r() * 3 });
      this.taken.add(x, z, 2);
    }
    // rocks on the natural shores and the islet
    for (let i = 0; i < 1400; i++) {
      const x = -640 + r() * 1280;
      const z = -680 + r() * 520;
      const c = this.coast(x, z);
      if (c > 2 || c < -5 || wildness(z) < 0.3) continue;
      const big = r() < 0.35;
      const name = big ? (r() < 0.5 ? 'Rock_Big_1' : 'Rock_Big_2') : ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'][(r() * 3) | 0];
      sc.add(name, x, Math.max(this.height(x, z), WL - 1.2) - 0.4, z, { rot: r() * 6, scale: big ? 1 + r() * 1.4 : 0.9 + r() * 1.1, shadows: false });
    }
    // shrubs, grass and wild flowers on the slopes near the circuit
    const H = (px, pz) => this.height(px, pz) - 0.05;
    for (let i = 0; i < 900; i++) {
      const x = -260 + r() * 520;
      const z = -230 + r() * 400;
      const h = this.height(x, z);
      if (h < WL + 0.8 || h > 60) continue;
      if (!this.freeOnLand(b, x, z, 1.5, { inApron: false, track: 12 })) continue;
      const near = Math.hypot(x, z + 20) < 190;
      if (!near || r() < 0.35) sc.add(r() < 0.5 ? 'Bush_Large' : 'Bush_Common', x, h - 0.1, z, { rot: r() * 6, scale: 1 + r() * 0.8, shadows: false });
      else this.flora.patch(x, h, z, 2.4, { tufts: 7, flowers: r() < 0.5 ? 3 : 0, colors: BLOOMS, scale: 1.3, dry: 0.6, height: H });
    }
    this.treeCount = trees;
    sc.build(s);
  }

  // ---------------------------------------------------------------- infield
  buildInfield(b) {
    const s = b.scene;
    const r = this.rand;
    const fl = this.flora;
    const sc = new Scatter(this.kit, { chunk: 60 });
    const lb = b.lawnBounds;
    // the roomiest spot in the infield gets a fountain in a ring of flowers
    let best = null;
    for (let z = lb.z0 + 8; z < lb.z1 - 8; z += 2)
      for (let x = lb.x0 + 8; x < lb.x1 - 8; x += 2) {
        if (!insideTrack(b, x, z)) continue;
        const c = b._clearance(x, z);
        if (!best || c > best.c) best = { x, z, c };
      }
    if (best) {
      const f = fountain();
      f.position.set(best.x, 0, best.z);
      s.add(f);
      const R = Math.min(9.5, best.c - 6);
      fl.bed(best.x, best.z, { rx: R, hole: 6.1 / R, rings: ['#f7f2ea', '#d8418f'], rows: 1 });
      this.taken.add(best.x, best.z, R + 1);
    }
    // a couple of formal beds in the other open spots
    const spots = [];
    for (let z = lb.z0 + 8; z < lb.z1 - 8; z += 3)
      for (let x = lb.x0 + 8; x < lb.x1 - 8; x += 3) {
        if (!insideTrack(b, x, z)) continue;
        const c = b._clearance(x, z);
        if (c > 13 && this.taken.free(x, z, 8)) spots.push({ x, z, c });
      }
    spots.sort((p, q) => q.c - p.c);
    const beds = [
      ['#f5c542', '#f27a5c', '#9b7fd8'],
      ['#9b7fd8', '#f7f2ea', '#d8418f'],
    ];
    for (const sp of spots) {
      if (!beds.length) break;
      if (!this.taken.free(sp.x, sp.z, 8)) continue;
      const rx = Math.min(6, sp.c - 7);
      fl.bed(sp.x, sp.z, { rx, rz: rx * 0.62, rot: r() * Math.PI, rings: beds.shift(), centre: '#3f7d33' });
      this.taken.add(sp.x, sp.z, rx + 1.5);
    }
    // palms with grass at their feet, shrubs with flowers, wild patches
    for (let i = 0; i < 700; i++) {
      const x = lb.x0 + 4 + r() * (lb.x1 - lb.x0 - 8);
      const z = lb.z0 + 4 + r() * (lb.z1 - lb.z0 - 8);
      if (!insideTrack(b, x, z)) continue;
      const clear = b._clearance(x, z);
      if (clear < 8.5 || !this.taken.free(x, z, 2.5)) continue;
      const nearGrid = Math.hypot(x - b.nodes[0].pos.x, z - b.nodes[0].pos.z) < 30;
      const k = r();
      if (k < 0.3 && clear > 10.5 && !nearGrid) {
        sc.add(PALMS[(r() * 3) | 0], x, 0, z, { rot: r() * 6, scale: 6 + r() * 3 });
        fl.patch(x, 0, z, 2.2, { tufts: 9, scale: 1.2 });
        this.taken.add(x, z, 4.5);
      } else if (k < 0.5) {
        const n = 1 + ((r() * 3) | 0);
        for (let j = 0; j < n; j++) fl.bush(x + (r() - 0.5) * 2.4, 0, z + (r() - 0.5) * 2.4, 1.3 + r() * 0.9, r() < 0.5 ? '#4c8a38' : '#5d9642');
        fl.patch(x, 0, z, 2.6, { tufts: 6, flowers: 4, colors: [BLOOMS[(r() * BLOOMS.length) | 0]], scale: 1.15 });
        this.taken.add(x, z, 3.2);
      } else if (k < 0.6) {
        fl.patch(x, 0, z, 1.5, { tufts: 10, flowers: r() < 0.6 ? 3 : 0, colors: [BLOOMS[(r() * BLOOMS.length) | 0]], scale: 1.05, dry: 0.1 });
        this.taken.add(x, z, 2.4);
      }
    }
    sc.build(s);
  }

  // ---------------------------------------------------------------- boats under way
  buildBoatsAtSea(b) {
    const s = b.scene;
    const kit = this.kit;
    const wake = wakeTexture();
    const movers = [];
    const add = (name, scale, path, speed, withWake) => {
      const g = kit.clone(name, { scale, shadows: false });
      if (withWake) {
        const w = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ map: wake, transparent: true, depthWrite: false, opacity: 0.85, fog: true }),
        );
        const len = kit.size(name).z;
        w.scale.set(len * 1.6, 1, len * 5);
        w.position.set(0, 0.12, -len * 2.9);
        w.renderOrder = 2;
        g.add(w);
      }
      s.add(g);
      movers.push({ g, path, speed, phase: this.rand() * 100 });
    };
    const loop = (cx, cz, rx, rz) => (u) => new THREE.Vector3(cx + Math.cos(u) * rx, WL - 0.1, cz + Math.sin(u) * rz);
    add('boat-speed-e', 2.4, loop(10, -340, 150, 60), 0.05, true);
    add('boat-speed-a', 2.4, loop(-60, -200, 35, 18), -0.09, true);
    add('boat-speed-c', 2.3, loop(150, -420, 120, 80), 0.06, true);
    add('boat-sail-a', 2.6, loop(-30, -330, 80, 50), 0.018, false);
    add('boat-sail-b', 2.6, loop(70, -360, 110, 60), -0.014, false);
    add('boat-sail-a', 2.6, loop(-40, -520, 90, 50), 0.012, false);
    add('boat-fishing-small', 2.4, loop(250, -420, 70, 50), 0.02, false);
    add('boat-tug-b', 2.4, loop(70, -205, 22, 12), 0.03, false);
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const move = (dt, t) => {
      for (const m of movers) {
        const u = m.phase + t * m.speed;
        p.copy(m.path(u));
        q.copy(m.path(u + 0.01 * Math.sign(m.speed)));
        m.g.position.copy(p);
        m.g.position.y += Math.sin(t * 1.7 + m.phase) * 0.06;
        m.g.rotation.set(Math.sin(t * 1.3 + m.phase) * 0.03, Math.atan2(q.x - p.x, q.z - p.z), Math.sin(t * 1.1 + m.phase) * 0.04);
      }
    };
    move(0, 0);
    b.updaters.push(move);

    // ships at anchor in the open sea
    const liner = kit.clone('ship-ocean-liner', { scale: 5.5, shadows: false });
    liner.position.set(300, WL - 0.3, -560);
    liner.rotation.y = 1.35;
    const cargo = kit.clone('ship-large', { scale: 4, shadows: false });
    cargo.position.set(-120, WL - 0.3, -640);
    cargo.rotation.y = -1.2;
    s.add(liner, cargo);
    const anchored = new Scatter(kit, { chunk: 200 });
    for (const [x, z, n, rot] of [[-40, -300, 'boat-speed-h', 0.6], [-70, -280, 'boat-sail-b', 1.4], [90, -260, 'boat-speed-h', 2.2], [150, -340, 'boat-sail-a', 0.2], [-110, -400, 'boat-sail-b', 2.5], [40, -420, 'boat-speed-h', 1]]) {
      anchored.add(n, x, WL - 0.15, z, { rot, scale: n === 'boat-speed-h' ? 4 : 2.6, shadows: false });
    }
    const bob = new Map();
    anchored.build(s, { material: (m) => bob.get(m) || bob.set(m, bobbing(m)).get(m) });
  }
}

// ==================================================================== helpers

/** Paved top and stone face of a quay along a shoreline (inland is (nx, nz)). */
function quayStrip(pts, nx, nz, width) {
  const top = [];
  const tuv = [];
  const wall = [];
  const wuv = [];
  const Y = 0.03;
  const B = WL - 4.5;
  let run = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const seg = Math.hypot(bx - ax, bz - az);
    const ix = nx * width;
    const iz = nz * width;
    const quad = (arr, uv, p, q2) => {
      arr.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
      uv.push(...q2[0], ...q2[1], ...q2[2], ...q2[0], ...q2[2], ...q2[3]);
    };
    const tp = [[ax, Y, az], [bx, Y, bz], [bx + ix, Y, bz + iz], [ax + ix, Y, az + iz]];
    quad(top, tuv, tp, tp.map(([x, , z]) => [x / 4, z / 4]));
    const wp = [[ax, B, az], [bx, B, bz], [bx, Y, bz], [ax, Y, az]];
    quad(wall, wuv, wp, [[run / 4, B / 4], [(run + seg) / 4, B / 4], [(run + seg) / 4, Y / 4], [run / 4, Y / 4]]);
    run += seg;
  }
  const make = (pos, uv) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    // both faces may come out either way round depending on the shore's direction
    const n = g.attributes.normal;
    const up = n.getY(0) < 0;
    if (up) for (let i = 0; i < pos.length / 9; i++) swapWinding(g, i);
    g.computeVertexNormals();
    return g;
  };
  const t = make(top, tuv);
  const w = make(wall, wuv);
  // the wall must face the water (away from inland)
  const wn = w.attributes.normal;
  if (wn.getX(0) * nx + wn.getZ(0) * nz > 0) {
    for (let i = 0; i < wall.length / 9; i++) swapWinding(w, i);
    w.computeVertexNormals();
  }
  return { top: t, wall: w };
}

function swapWinding(g, tri) {
  for (const name of ['position', 'uv']) {
    const a = g.attributes[name];
    const k = a.itemSize;
    const i1 = (tri * 3 + 1) * k;
    const i2 = (tri * 3 + 2) * k;
    for (let c = 0; c < k; c++) {
      const t = a.array[i1 + c];
      a.array[i1 + c] = a.array[i2 + c];
      a.array[i2 + c] = t;
    }
  }
}

/** A striped lighthouse with a glowing lantern room. */
function lighthouse({ h, r, band, glass }) {
  const g = new THREE.Group();
  const stripes = canvasTex('lighthouse:' + band, 32, 256, (c, w, hh) => {
    c.fillStyle = '#f6f2ea';
    c.fillRect(0, 0, w, hh);
    c.fillStyle = band;
    for (let y = 0; y < hh; y += 64) c.fillRect(0, y + 8, w, 28);
  });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, h, 24, 1), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 }));
  tower.position.y = h / 2;
  const dark = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.5, metalness: 0.5 });
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.3, 24), dark);
  gallery.position.y = h + 0.15;
  const rail = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, 0.05, 4, 24).rotateX(Math.PI / 2), dark);
  rail.position.y = h + 1.05;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, r * 1.1, 12), new THREE.MeshStandardMaterial({ color: glass, emissive: glass, emissiveIntensity: 2, roughness: 0.2 }));
  lantern.position.y = h + 0.3 + r * 0.55;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.7, r * 0.8, 16), new THREE.MeshStandardMaterial({ color: band, roughness: 0.5 }));
  cap.position.y = h + 0.3 + r * 1.1 + r * 0.4;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.7, 2, 20), new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.9 }));
  base.position.y = 0.2;
  for (const o of [tower, gallery, lantern, cap, base]) o.castShadow = o.receiveShadow = true;
  g.add(base, tower, gallery, rail, lantern, cap);
  g.userData.lantern = lantern;
  return g;
}

/** A round stone fountain with a jet of water. */
function fountain() {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#f3ead9', roughness: 0.85 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.4, 8, 40).rotateX(Math.PI / 2), stone);
  rim.position.y = 0.45;
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.3, 0.45, 40), stone);
  basin.position.y = 0.22;
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(4, 40).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#3fb4c8', roughness: 0.08, metalness: 0.1, emissive: '#0d3a4a', emissiveIntensity: 0.3 }),
  );
  water.position.y = 0.6;
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 1.6, 16), stone);
  column.position.y = 1.2;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 0.6, 0.5, 24), stone);
  bowl.position.y = 2.1;
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 12, 1, true), new THREE.MeshStandardMaterial({ color: '#e8fbff', transparent: true, opacity: 0.6, emissive: '#cfefff', emissiveIntensity: 0.4 }));
  jet.position.y = 3.4;
  jet.rotation.x = Math.PI;
  for (const o of [rim, basin, column, bowl]) o.castShadow = o.receiveShadow = true;
  g.add(basin, rim, water, column, bowl, jet);
  return g;
}

export { WL, QZ };
