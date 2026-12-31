// Alpine: the circuit lies on the meadows of a high valley, on the shore of a
// turquoise mountain lake. Pine forests climb to the snow line, snowy peaks
// ring the valley, chalets with geranium window boxes dot the meadows, a red
// and white regional train runs along the lake shore between two tunnels, and
// a cable car swings up to a ridge. Trees, rocks, flowers, boats, the train
// and the cars are CC0 models (see public/models/CREDITS.md); the chalets,
// terrain, railway and cable car are generated.
import * as THREE from 'three';
import { World } from './base.js';
import { loadKit, Scatter } from './kit.js';
import { Land, fbm, ridged, smoothstep, outsideCircuit, C, mix } from './land.js';
import { makeWater, waterLook } from './ocean.js';
import { Houses } from './houses.js';
import { Flora, verge } from './flora.js';
import { Taken, insideTrack, mergeAll, bobbing, promenade } from './props.js';
import { rng } from '../scenery/canvas.js';
import { stoneTexture } from '../scenery/textures.js';

const WL = -1.2; // lake level
const APRON = { x0: -84, x1: 82, z0: -60, z1: 62 };
const LAKE = { x: 30, z: -180, rx: 240, rz: 113 };
// the big peaks around the valley: x, z, height, radius
const PEAKS = [
  [-200, -520, 560, 230],
  [170, -560, 690, 260],
  [430, -330, 520, 220],
  [-440, -300, 500, 230],
  [-420, 90, 430, 210],
  [400, 140, 420, 200],
  [40, 520, 470, 240],
  [-300, 430, 380, 190],
  [320, 430, 400, 190],
];
// the railway along the east side of the valley and the lake shore (x, z)
const RAIL = [
  [205, 470],
  [175, 300],
  [150, 150],
  [146, 30],
  [160, -60],
  [205, -125],
  [262, -178],
  [300, -250],
  [322, -330],
];
const ROOFS = ['#5b4a42', '#6a5244', '#4f4540', '#7a5a46', '#58616a'];
const WOOD = ['#8a5a34', '#7a4c2c', '#94643a', '#6e4428', '#a06a3e'];
// alpine wild flowers: white, buttercup, gentian blue, pink, violet
const WILD = ['#f7f5ef', '#f3cf3a', '#4a6fe0', '#ea8cb6', '#9070da'];

export default class AlpineWorld extends World {
  static id = 'alpine';
  // lab:look:start
  static look = {
    sunElev: 38,
    sunAzim: -57.878,
    sunIntensity: 4.5,
    sunColor: '#fff4e6',
    hemiSky: '#cfe6ff',
    hemiGround: '#55683a',
    hemiIntensity: 0.905,
    envIntensity: 0.55,
    exposure: 0.917,
    bloom: 0.224,
    bloomThreshold: 0.873,
    fogNear: 300,
    fogFar: 1400,
    skyTop: '#2a6be0',
    skyHorizon: '#d4e6f6',
    skyBottom: '#c9dcea',
    fogColor: '#d3e2ee',
    haze: 0.124,
    clouds: 0.422,
    cloudShade: '#9aa7c2',
    saturation: 1.056,
    contrast: 1.057,
    vignette: 0.234,
    warmth: -0.05,
    camOverview: 28.527,
    camLobby: 2.568,
  };
  // lab:look:end

  ads = ['RALLYPARTY', 'ALPERNAS GP', 'GRAND PRIX', 'SJÖUTSIKT', 'GASEN I BOTTEN', 'SNABBASTE VARV', 'DEPÅSTOPP', 'TOPPFART'];
  spaceRim = '#fbfcff';

  async preload() {
    this.kit = await loadKit('alpine');
    this.kit.recolor({ woodBark: '#8a6a50', leafsGreen: '#3f8a3c' });
    // summer greens: the pack's birches are autumn orange, its tall firs blue
    this.kit.retint({ Leaves_Birch: '#86b043', Leaves_TallThick: '#2f5d33', Leaves_TwistedTree: '#4f8434' });
    this.rail = railPath();
  }

  // ---------------------------------------------------------------- the land
  /** > 0 in the lake (≈ metres from the shore), < 0 on land. */
  lake(x, z) {
    const e = 1 - Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
    const wild = smoothstep(-90, -170, z) + smoothstep(120, 200, Math.abs(x - 20));
    return e * 140 + Math.min(1, wild) * (fbm(x * 0.012 + 4, z * 0.012 - 7, 3) - 0.5) * 44;
  }

  baseHeight(x, z) {
    const s = this.lake(x, z);
    if (s > 0) return WL - Math.min(26, 0.6 + s * 0.16);
    const L = -s;
    const dC = outsideCircuit(x, z, APRON, 14);
    if (dC <= 0) return -0.04;
    const valley = Math.min(dC, L + 20);
    // meadows: gentle swells on the valley floor
    let h = (fbm(x * 0.012 + 3, z * 0.012 + 1, 3) - 0.35) * 9 * smoothstep(5, 60, dC);
    // the mountains
    let m = 0;
    for (const [px, pz, ph, pr] of PEAKS) {
      const d = Math.hypot(x - px, z - pz) / pr;
      m = Math.max(m, ph * Math.exp(-d * d * 1.2));
    }
    const rough = ridged(x * 0.004 + 3, z * 0.004 - 2, 5);
    m = m * (0.55 + 0.6 * rough) + 160 * smoothstep(80, 420, valley) * (0.4 + 0.8 * rough);
    const crest = ridged(x * 0.013 - 7, z * 0.013 + 4, 4);
    m += m * 0.32 * (crest - 0.45);
    h += m * smoothstep(25, 150, valley);
    // a pebbly shore round the lake
    h = Math.min(h, WL + 0.5 + L * (0.12 + 1.2 * smoothstep(-120, -250, z)));
    return Math.max(h * smoothstep(0, 30, dC), WL + 0.25);
  }

  height(x, z) {
    const h = this.baseHeight(x, z);
    if (!this.rail) return h;
    const { d, y } = this.rail.near(x, z);
    if (d > 16) return h;
    // the railway's bed: a shelf cut into the slope (or an embankment)
    return mix1(y - 0.2, h, smoothstep(4.5, 16, d));
  }

  colorAt(x, z, h, slope, n) {
    const dC = outsideCircuit(x, z, APRON, 14);
    if (dC <= 0 && h > -1) {
      const ring = outsideCircuit(x, z, { x0: -70, x1: 68, z0: -54, z1: 50 }, 18);
      return ring < 6 ? mix(C('#cfcfc8'), C('#bdbdb5'), n) : mix(C('#6faf3e'), C('#62a036'), n);
    }
    if (h < WL + 0.1) return mix(C('#c6c0ae'), C('#5d8c8c'), smoothstep(WL, WL - 8, h));
    let c = mix(C('#79b444'), C('#5e9a37'), n);
    // higher up the grass turns darker and greyer
    c = mix(c, mix(C('#4f7a36'), C('#5d6f45'), n), smoothstep(20, 140, h));
    c = mix(c, C('#a9b85a'), smoothstep(0.6, 0.78, fbm(x * 0.02 + 9, z * 0.02, 2)) * 0.5);
    c = mix(c, C('#244a26'), this.forest(x, z, h) * 0.85);
    c = mix(c, C('#cfc9b9'), smoothstep(WL + 1.2, WL + 0.4, h));
    const rock = mix(C('#9a958e'), C('#6e6b68'), n);
    c = mix(c, rock, smoothstep(0.26, 0.48, slope));
    c = mix(c, mix(C('#a8a49a'), C('#8a867f'), n), smoothstep(230, 300, h) * 0.7);
    const snowLine = 235 + (n - 0.5) * 90 + slope * 110;
    const snow = smoothstep(snowLine - 30, snowLine + 20, h) * (1 - smoothstep(0.62, 0.85, slope));
    return mix(c, C('#f6f9ff'), snow);
  }

  forest(x, z, h = this.height(x, z)) {
    const f = smoothstep(0.3, 0.5, fbm(x * 0.008 - 3, z * 0.008 + 5, 3));
    return f * smoothstep(8, 30, h) * (1 - smoothstep(190, 240, h)) * (1 - this.town(x, z));
  }

  town(x, z) {
    const v1 = 1 - Math.hypot((x + 140) / 62, (z - 55) / 85);
    const v2 = 0.9 * (1 - Math.hypot((x - 118) / 45, (z - 35) / 70));
    const v3 = 0.6 * (1 - Math.hypot((x + 30) / 120, (z - 150) / 45));
    const t = Math.max(v1, v2, v3) * 1.6 + (fbm(x * 0.03, z * 0.03, 2) - 0.5) * 0.6;
    return Math.max(0, Math.min(1, t));
  }

  lawnStyle() {
    return { light: '#69b24b', dark: '#4a9440', dry: '#9fb35c', stripe: 0.04, stripeWidth: 7 };
  }

  grandstandStyle() {
    return {
      ...super.grandstandStyle(),
      concrete: '#dcdad4',
      banner: '★ RALLYPARTY ALPERNAS GRAND PRIX ★',
      crowd: ['#830017', '#D7263D', '#F6F1EC', '#2A6BE0', '#FFD000', '#00A86B', '#FF7A1A', '#7B3FE4', '#2A2024', '#3CCFCF'],
    };
  }

  // ---------------------------------------------------------------- build
  buildScenery(b) {
    const s = b.scene;
    this.r = rng(4101);
    this.taken = new Taken();
    for (const g of this.grandstandReserve(b)) this.taken.add(g.x, g.z, g.r);
    this.rail.grade((x, z) => this.baseHeight(x, z));
    const H = (x, z) => this.height(x, z);
    this.land = new Land(H, (x, z, h, sl, n) => this.colorAt(x, z, h, sl, n), { extent: 1450, segments: 330, power: 1.85 });
    s.add(Object.assign(this.land.mesh(), { userData: { lab: 'ground' } }));
    this.water = makeWater(H, { level: WL, rect: [-300, -420, 680], res: 320, maxDepth: 16, shallow: '#45d0c8', deep: '#0c5a78', foam: '#f7fbff' });
    s.add(this.water);
    this.onLook(waterLook(this.water));
    this.applyLook();

    this.flora = new Flora({ grass: { base: '#336e2b', tip: '#9cd05f', dry: '#cfc98a' }, seed: 4101 });
    promenade(this, b, {
      paving: '#e9e6df',
      lampColor: '#2a2622',
      glow: '#ffe2b0',
      planter: (x, z, i) => {
        this.flora.bush(x, 0, z, 1.4, i % 3 ? '#3f7d36' : '#4b8a3b');
        this.flora.patch(x, 0, z, 1.7, { tufts: 4, flowers: 3, colors: [WILD[i % WILD.length]], scale: 1.1 });
      },
    });
    this.buildRailway(b);
    this.buildCableCar(b);
    this.buildVillages(b);
    this.buildLakeside(b);
    this.buildNature(b);
    this.buildInfield(b);
    verge(b, this.flora, { colors: WILD, taken: this.taken, seed: 23 });
    this.flora.build(s);
  }

  free(b, x, z, r, track = 12) {
    if (this.lake(x, z) > -r) return false;
    if (Math.abs(x) < 110 && z > -70 && z < 80 && b._clearance(x, z) < track + r) return false;
    if (this.rail.near(x, z).d < 7 + r) return false;
    return this.taken.free(x, z, r);
  }

  // ---------------------------------------------------------------- railway
  buildRailway(b) {
    const s = b.scene;
    const path = this.rail;
    // ballast, sleepers and two rails along the path
    const N = Math.ceil(path.length / 2);
    const sleepers = [];
    const tmp = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const p = path.at(u);
      const t = path.tangent(u);
      tmp.position.copy(p);
      tmp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t);
      tmp.updateMatrix();
      sleepers.push(tmp.matrix.clone());
    }
    const pts = [];
    for (let i = 0; i <= N; i++) pts.push(path.at(i / N));
    s.add(ribbonAlong(pts, 0, 2.4, 0.05, '#8d8780', 0.95));
    const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.16, 0.5).translate(0, 0.12, 0), new THREE.MeshStandardMaterial({ color: '#5a4a3e', roughness: 0.9 }), sleepers.length);
    sleepers.forEach((m, i) => sl.setMatrixAt(i, m));
    sl.receiveShadow = true;
    s.add(sl);
    for (const off of [-0.72, 0.72]) s.add(ribbonAlong(pts, off, 0.07, 0.3, '#9aa3ad', 0.35));
    // catenary masts every 30 m
    const masts = [];
    for (let i = 0; i < path.length / 30; i++) {
      const u = (i + 0.5) / (path.length / 30);
      const p = path.at(u);
      const t = path.tangent(u);
      const side = new THREE.Vector3().crossVectors(up, t).multiplyScalar(2.8);
      const base = p.clone().add(side);
      masts.push(new THREE.CylinderGeometry(0.12, 0.15, 6.4, 6).translate(base.x, base.y + 3.2, base.z));
      const arm = new THREE.BoxGeometry(0.12, 0.12, 3.2);
      arm.lookAt(side);
      arm.translate(p.x + side.x * 0.45, p.y + 6.1, p.z + side.z * 0.45);
      masts.push(arm);
    }
    const mastMesh = new THREE.Mesh(mergeAll(masts), new THREE.MeshStandardMaterial({ color: '#4a5058', metalness: 0.6, roughness: 0.4 }));
    mastMesh.castShadow = true;
    s.add(mastMesh);
    // tunnel portals at both ends
    for (const u of [0.004, 0.996]) {
      const p = path.at(u);
      const t = path.tangent(u);
      const portal = new THREE.Group();
      const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: '#cfc8bb', roughness: 0.9 });
      const wall = new THREE.Mesh(new THREE.BoxGeometry(11, 9, 3), stone);
      wall.position.y = 4.5;
      const hole = new THREE.Mesh(new THREE.BoxGeometry(5.6, 6.5, 3.2), new THREE.MeshBasicMaterial({ color: '#0b0c0e' }));
      hole.position.y = 3.25;
      portal.add(wall, hole);
      portal.position.copy(p);
      portal.rotation.y = Math.atan2(t.x, t.z);
      s.add(portal);
    }
    // a little station by the east village
    const st = path.closest(130, 40);
    const sp = path.at(st);
    const stt = path.tangent(st);
    const side = new THREE.Vector3().crossVectors(up, stt);
    const platform = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 34), new THREE.MeshStandardMaterial({ color: '#bdb8ae', roughness: 0.9 }));
    platform.position.copy(sp).addScaledVector(side, -3.6);
    platform.position.y += 0.45;
    platform.rotation.y = Math.atan2(stt.x, stt.z);
    platform.receiveShadow = platform.castShadow = true;
    s.add(platform);
    (this.houses ||= new Houses()).add('chaletBig', sp.x - side.x * 12, this.height(sp.x - side.x * 12, sp.z - side.z * 12), sp.z - side.z * 12, Math.atan2(-side.x, -side.z) + Math.PI, '#ffffff', '#7a2f2a');
    this.taken.add(sp.x - side.x * 12, sp.z - side.z * 12, 10);

    // the train: a motor car and two coaches, shuttling between the tunnels
    const kit = this.kit;
    const cars = ['train-electric-city-a', 'train-electric-city-b', 'train-electric-city-c'].map((n) => kit.clone(n, { scale: 2.3 }));
    for (const c of cars) s.add(c);
    const lens = cars.map((c, i) => kit.size(['train-electric-city-a', 'train-electric-city-b', 'train-electric-city-c'][i]).z * 2.3 + 0.4);
    const L = path.length;
    const run = (dt, t) => {
      // 70 s along the line, 12 s in the tunnel, then back the other way
      const period = 164;
      const k = t % period;
      let head;
      let dir;
      if (k < 70) [head, dir] = [smootherstep(k / 70), 1];
      else if (k < 82) [head, dir] = [1.05, 1];
      else if (k < 152) [head, dir] = [1 - smootherstep((k - 82) / 70), -1];
      else [head, dir] = [-0.05, -1];
      let d = head * (L + 30) - 15;
      cars.forEach((c, i) => {
        const dd = d - dir * (i === 0 ? 0 : lens.slice(0, i).reduce((a, x) => a + x, 0));
        const u = Math.max(0, Math.min(1, dd / L));
        const inside = dd < 2 || dd > L - 2;
        c.visible = !inside;
        const p = path.at(u);
        const tg = path.tangent(u);
        c.position.copy(p).add(new THREE.Vector3(0, 0.3, 0));
        c.rotation.y = Math.atan2(tg.x, tg.z) + (dir < 0 ? Math.PI : 0);
      });
    };
    run(0, 20);
    b.updaters.push(run);
  }

  // ---------------------------------------------------------------- cable car
  buildCableCar(b) {
    const s = b.scene;
    const a = new THREE.Vector3(-128, 0, 112);
    a.y = this.height(a.x, a.z);
    const top = new THREE.Vector3(-330, 0, 300);
    top.y = this.height(top.x, top.z);
    this.taken.add(a.x, a.z, 10);
    this.taken.add(top.x, top.z, 10);
    const stationMat = new THREE.MeshStandardMaterial({ color: '#e8e2d6', roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#7a2f2a', roughness: 0.6 });
    const dir = top.clone().sub(a).setY(0).normalize();
    const rot = Math.atan2(dir.x, dir.z);
    for (const p of [a, top]) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(9, 7, 12), stationMat);
      body.position.y = 2.5;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.6, 13), roofMat);
      roof.position.y = 6.3;
      body.castShadow = roof.castShadow = true;
      g.add(body, roof);
      g.position.copy(p);
      g.rotation.y = rot;
      s.add(g);
    }
    const y0 = a.y + 6;
    const y1 = top.y + 6;
    const sag = 0.06 * a.distanceTo(top);
    const along = (t, off) => {
      const p = a.clone().lerp(top, t);
      p.y = y0 + (y1 - y0) * t - sag * 4 * t * (1 - t);
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(off);
      return p.add(side);
    };
    // towers where the cable runs high above the ground
    const towers = [];
    for (let t = 0.2; t < 0.9; t += 0.25) {
      const p = along(t, 0);
      const g = this.height(p.x, p.z);
      const hgt = Math.max(8, p.y - g + 1.5);
      towers.push(new THREE.CylinderGeometry(0.35, 0.8, hgt, 6).translate(p.x, g + hgt / 2, p.z));
      const bar = new THREE.BoxGeometry(7, 0.4, 0.4);
      bar.rotateY(rot + Math.PI / 2);
      bar.translate(p.x, g + hgt, p.z);
      towers.push(bar);
    }
    const tw = new THREE.Mesh(mergeAll(towers), new THREE.MeshStandardMaterial({ color: '#59606a', metalness: 0.6, roughness: 0.4 }));
    tw.castShadow = true;
    s.add(tw);
    const cableMat = new THREE.MeshBasicMaterial({ color: '#2a2d33' });
    for (const off of [-2.6, 2.6]) {
      const pts = [];
      for (let i = 0; i <= 40; i++) pts.push(along(i / 40, off));
      s.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.09, 4), cableMat));
    }
    const cabins = [];
    for (const off of [-2.6, 2.6]) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 3.4), new THREE.MeshStandardMaterial({ color: '#d7263d', roughness: 0.45, metalness: 0.2 }));
      body.position.y = -3;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.9, 3.0), new THREE.MeshStandardMaterial({ color: '#28343f', roughness: 0.15, metalness: 0.6 }));
      glass.position.y = -2.6;
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2, 5), cableMat);
      hanger.position.y = -1;
      body.castShadow = true;
      g.add(body, glass, hanger);
      g.rotation.y = rot;
      s.add(g);
      cabins.push({ g, off });
    }
    const move = (dt, t) => {
      const k = (Math.sin((t / 70) * Math.PI * 2) + 1) / 2;
      cabins.forEach(({ g, off }, i) => {
        const tt = 0.04 + 0.92 * (i ? 1 - k : k);
        g.position.copy(along(tt, off));
        g.rotation.z = Math.sin(t * 0.9 + i) * 0.02;
      });
    };
    move(0, 10);
    b.updaters.push(move);
  }

  // ---------------------------------------------------------------- villages
  buildVillages(b) {
    const s = b.scene;
    const houses = (this.houses ||= new Houses());
    const r = this.r;
    const pick = (a) => a[(r() * a.length) | 0];
    // the village church
    const cx = -150;
    const cz = 38;
    houses.add('tower', cx, this.height(cx, cz), cz, 0.2, '#ffffff', '#3d5a4a');
    houses.add('medWide', cx + 9, this.height(cx + 9, cz + 1), cz + 1, 0.2 + Math.PI / 2, '#f6f1e6', '#5b4a42');
    this.taken.add(cx + 4, cz, 13);
    for (let z = -220; z < 330; z += 8) {
      for (let x = -330; x < 330; x += 8) {
        const jx = x + (r() - 0.5) * 7;
        const jz = z + (r() - 0.5) * 7;
        const t = this.town(jx, jz);
        const scattered = 0.035;
        if (r() > Math.max(t * 0.7, scattered)) continue;
        const h = this.height(jx, jz);
        if (h < 0.3 || h > 140) continue;
        const kind = t > 0.4 ? pick(['chalet', 'chalet', 'chaletBig', 'hut']) : pick(['chalet', 'hut', 'hut']);
        const rad = houses.radius(kind);
        if (!this.free(b, jx, jz, rad + 1.2, 18)) continue;
        if (this.land.slope(jx, jz, 4) > 0.3) continue;
        const gx = this.height(jx + 3, jz) - this.height(jx - 3, jz);
        const gz = this.height(jx, jz + 3) - this.height(jx, jz - 3);
        const rot = Math.round(Math.atan2(-gx, -gz) / (Math.PI / 4)) * (Math.PI / 4) + (r() - 0.5) * 0.15;
        const [w, d] = houses.proto(kind).footprint;
        let lo = Infinity;
        let hi = -Infinity;
        for (const [ax, az] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
          const y = this.height(jx + ax * Math.cos(rot) + az * Math.sin(rot), jz - ax * Math.sin(rot) + az * Math.cos(rot));
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
        houses.add(kind, jx, lo * 0.35 + hi * 0.65, jz, rot, pick(WOOD), pick(ROOFS));
        this.taken.add(jx, jz, rad + 1);
      }
    }
    houses.build(s);
  }

  // ---------------------------------------------------------------- lakeside
  buildLakeside(b) {
    const s = b.scene;
    const kit = this.kit;
    const r = this.r;
    const sc = new Scatter(kit, { chunk: 90 });
    // wooden jetties out into the lake, with boats tied up
    const deck = new THREE.MeshStandardMaterial({ color: '#9c7a58', roughness: 0.85 });
    const geos = [];
    const boats = new Scatter(kit, { chunk: 120 });
    for (const [jx, len] of [[-24, 30], [22, 38], [70, 26]]) {
      let z0 = -64;
      while (this.lake(jx, z0) < 0.5 && z0 > -90) z0 -= 1;
      geos.push(new THREE.BoxGeometry(2.4, 0.3, len).translate(jx, WL + 0.55, z0 - len / 2 + 2));
      for (let z = z0 - 4; z > z0 - len + 2; z -= 6) {
        for (const side of [-1, 1]) {
          if (r() < 0.35) continue;
          const name = r() < 0.6 ? 'boat-row-small' : r() < 0.6 ? 'boat-sail-a' : 'boat-fishing-small';
          const sz = name === 'boat-row-small' ? 1.8 : 2.1;
          boats.add(name, jx + side * (1.2 + (kit.size(name).z * sz) / 2 + 0.3), WL - 0.12, z, { rot: side * Math.PI / 2, scale: sz });
        }
      }
      this.taken.add(jx, z0 - len / 2, 3);
    }
    const pier = new THREE.Mesh(mergeAll(geos), deck);
    pier.castShadow = pier.receiveShadow = true;
    s.add(pier);
    // sailing boats out on the lake
    for (let i = 0; i < 16; i++) {
      const x = LAKE.x + (r() - 0.5) * LAKE.rx * 1.4;
      const z = LAKE.z + (r() - 0.5) * LAKE.rz * 1.3;
      if (this.lake(x, z) < 12) continue;
      boats.add(r() < 0.7 ? (r() < 0.5 ? 'boat-sail-a' : 'boat-sail-b') : 'boat-row-small', x, WL - 0.12, z, { rot: r() * 6.28, scale: 2.3 });
    }
    const bob = new Map();
    boats.build(s, { material: (m) => bob.get(m) || bob.set(m, bobbing(m)).get(m) });
    // benches and lanterns along the shore path, a campsite on the west shore
    for (let x = -60; x <= 100; x += 9) {
      let z = -60;
      while (this.lake(x, z - 1) < -3 && z > -90) z -= 1;
      if (z < -62 && this.free(b, x, z + 1, 1, 4)) {
        sc.add(x % 2 ? 'lantern' : 'bench', x, this.height(x, z + 1), z + 1, { rot: Math.PI, scale: x % 2 ? 2.2 : 2.4 });
      }
    }
    const camp = [-150, -95];
    for (let i = 0; i < 6; i++) {
      const x = camp[0] + (r() - 0.5) * 30;
      const z = camp[1] + (r() - 0.5) * 22;
      if (!this.free(b, x, z, 3)) continue;
      sc.add(r() < 0.5 ? 'tent-detailedopen' : 'tent-smallopen', x, this.height(x, z), z, { rot: r() * 6, scale: 5.5 });
      this.taken.add(x, z, 3);
    }
    sc.add('campfire-stones', camp[0], this.height(camp[0], camp[1]), camp[1], { scale: 5 });
    sc.add('log-stack', camp[0] + 4, this.height(camp[0] + 4, camp[1] + 2), camp[1] + 2, { scale: 4, rot: 1 });
    sc.add('canoe', camp[0] + 12, this.height(camp[0] + 12, camp[1] - 8), camp[1] - 8, { scale: 5, rot: 0.7 });
    // parked cars in the villages
    const cars = ['sedan', 'van', 'suv', 'hatchback-sports'];
    for (let i = 0; i < 40; i++) {
      const x = -200 + r() * 400;
      const z = -40 + r() * 220;
      if (this.town(x, z) < 0.3 || !this.free(b, x, z, 2.6, 16)) continue;
      sc.add(cars[(r() * cars.length) | 0], x, this.height(x, z), z, { rot: (r() * 4 | 0) * Math.PI / 2, scale: 1.75 });
      this.taken.add(x, z, 2.6);
    }
    sc.build(s);
  }

  // ---------------------------------------------------------------- forests, meadows, rocks
  buildNature(b) {
    const s = b.scene;
    const r = this.r;
    const sc = new Scatter(this.kit, { chunk: 70, farFrom: new THREE.Vector3(0, 0, -30), farDist: 150, blobDist: 290, blobs: true });
    const pines = ['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5'];
    for (let z = -760; z < 760; z += 1) {
      const zStep = 7 + Math.abs(z) * 0.03;
      for (let x = -800; x < 800; ) {
        const step = 7 + Math.hypot(x, z) * 0.03;
        const jx = x + (r() - 0.5) * step;
        const jz = z + (r() - 0.5) * zStep;
        x += step;
        const h = this.height(jx, jz);
        if (h < WL + 0.6 || h > 300) continue;
        const f = this.forest(jx, jz, h);
        const dC = outsideCircuit(jx, jz, APRON, 14);
        const grove = dC > 3 && dC < 60 ? 0.12 : 0.03;
        const snowy = h > 190 ? 0.3 * (1 - smoothstep(250, 300, h)) : 0;
        if (r() > Math.max(f * 0.95, grove, snowy)) continue;
        const sl = this.land.slope(jx, jz, 3);
        if (sl > 0.6) continue;
        let name;
        let scale;
        if (h > 200) {
          name = ['tree-snow-a', 'tree-snow-b', 'tree-snow-c'][(r() * 3) | 0];
          scale = 4.5 + r() * 2;
        } else if (h < 30 && r() < 0.35) {
          name = r() < 0.6 ? 'Birch_1' : 'Birch_3';
          scale = 0.7 + r() * 0.35;
        } else if (r() < 0.12) {
          name = r() < 0.5 ? 'GiantPine_1' : 'TallThick_1';
          scale = 0.8 + r() * 0.4;
        } else {
          name = pines[(r() * pines.length) | 0];
          scale = 1.1 + r() * 0.8;
        }
        const rad = Math.max(this.kit.size(name).x, this.kit.size(name).z) * scale * 0.28;
        if (!this.free(b, jx, jz, rad, 14)) continue;
        sc.add(name, jx, h - 0.2, jz, { rot: r() * 6.28, scale });
        this.taken.add(jx, jz, rad * 0.6);
      }
      z += zStep - 1;
    }
    // rocks and boulders on the steeper slopes and scree
    for (let i = 0; i < 1600; i++) {
      const x = -500 + r() * 1000;
      const z = -500 + r() * 1000;
      const h = this.height(x, z);
      const sl = this.land.slope(x, z, 3);
      if (h < 2 || sl < 0.18 || sl > 0.42 || h > 110) continue;
      if (!this.free(b, x, z, 3, 14)) continue;
      const big = r() < 0.4;
      const name = big ? (r() < 0.5 ? 'Rock_Big_1' : 'Rock_Big_2') : ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Rock_Medium_4'][(r() * 4) | 0];
      const scale = big ? 1.4 + r() * 2 : 1 + r();
      sc.add(name, x, h - 0.45 * scale * (1 + sl * 3), z, { rot: r() * 6, scale, shadows: false });
    }
    // wild flowers and grass on the meadows near the circuit: drifts of one or two colours
    const Hm = (px, pz) => this.height(px, pz) - 0.05;
    for (let i = 0; i < 1100; i++) {
      const x = -260 + r() * 520;
      const z = -120 + r() * 420;
      const h = this.height(x, z);
      if (h < WL + 0.6 || h > 70 || this.forest(x, z, h) > 0.3) continue;
      if (!this.free(b, x, z, 1, 8)) continue;
      if (Math.hypot(x, z) > 230) {
        if (r() < 0.4) sc.add('Bush_Common', x, h - 0.1, z, { rot: r() * 6, scale: 1 + r() * 0.6, shadows: false });
        continue;
      }
      const c = WILD[(r() * WILD.length) | 0];
      this.flora.patch(x, h, z, 2.6, { tufts: 6, flowers: r() < 0.55 ? 5 : 1, colors: [c, c, WILD[(r() * WILD.length) | 0]], scale: 1.3, dry: 0.4, height: Hm });
    }
    // split-rail fences along the meadow edges near the villages
    for (let i = 0; i < 60; i++) {
      const x = -220 + r() * 440;
      const z = -30 + r() * 220;
      if (this.town(x, z) < 0.15) continue;
      const rot = r() < 0.5 ? 0 : Math.PI / 2;
      for (let k = 0; k < 6; k++) {
        const fx = x + Math.sin(rot) * k * 3;
        const fz = z + Math.cos(rot) * k * 3;
        if (!this.free(b, fx, fz, 1.5, 12)) break;
        sc.add('fence-simple', fx, this.height(fx, fz), fz, { rot: rot + Math.PI / 2, scale: 3, shadows: false });
      }
    }
    sc.build(s);
  }

  // ---------------------------------------------------------------- infield
  buildInfield(b) {
    const s = b.scene;
    const r = this.r;
    const fl = this.flora;
    const sc = new Scatter(this.kit, { chunk: 60 });
    const lb = b.lawnBounds;
    for (let i = 0; i < 700; i++) {
      const x = lb.x0 + 4 + r() * (lb.x1 - lb.x0 - 8);
      const z = lb.z0 + 4 + r() * (lb.z1 - lb.z0 - 8);
      if (!insideTrack(b, x, z)) continue;
      const clear = b._clearance(x, z);
      if (clear < 8.5 || !this.taken.free(x, z, 2.5)) continue;
      const nearGrid = Math.hypot(x - b.nodes[0].pos.x, z - b.nodes[0].pos.z) < 30;
      const k = r();
      if (k < 0.22 && clear > 11 && !nearGrid) {
        const name = r() < 0.5 ? 'Birch_1' : 'Pine_5';
        sc.add(name, x, 0, z, { rot: r() * 6, scale: name === 'Pine_5' ? 1.1 + r() * 0.4 : 0.6 + r() * 0.2 });
        fl.patch(x, 0, z, 2.4, { tufts: 9, flowers: 2, colors: ['#f7f5ef'], scale: 1.2 });
        this.taken.add(x, z, 5);
      } else if (k < 0.42) {
        // a drift of wild flowers in one or two colours
        const c = WILD[(r() * WILD.length) | 0];
        fl.patch(x, 0, z, 2.8, { tufts: 7, flowers: 9, colors: [c, c, c, WILD[(r() * WILD.length) | 0]], scale: 1.25 });
        this.taken.add(x, z, 3.4);
      } else if (k < 0.55) {
        const n = 1 + ((r() * 2) | 0);
        for (let j = 0; j < n; j++) fl.bush(x + (r() - 0.5) * 2, 0, z + (r() - 0.5) * 2, 1.2 + r() * 0.8, r() < 0.5 ? '#3f7d36' : '#4d8c3c');
        fl.patch(x, 0, z, 2.2, { tufts: 6, flowers: 2, colors: [WILD[(r() * WILD.length) | 0]], scale: 1.1 });
        this.taken.add(x, z, 3);
      }
    }
    sc.build(s);
  }
}

// ==================================================================== helpers
/** A flat strip `half` wide either side of a line offset sideways by `off`, lifted by `lift`. */
function ribbonAlong(pts, off, half, lift, color, roughness) {
  const up = new THREE.Vector3(0, 1, 0);
  const pos = [];
  const edge = (i) => {
    const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).setY(0).normalize();
    const side = new THREE.Vector3().crossVectors(t, up);
    const c = pts[i].clone().addScaledVector(side, off);
    c.y += lift;
    return [c.clone().addScaledVector(side, -half), c.clone().addScaledVector(side, half)];
  };
  let prev = edge(0);
  for (let i = 1; i < pts.length; i++) {
    const cur = edge(i);
    // two triangles, wound to face up
    pos.push(...prev[0].toArray(), ...cur[0].toArray(), ...cur[1].toArray(), ...prev[0].toArray(), ...cur[1].toArray(), ...prev[1].toArray());
    prev = cur;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) {
    for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
  }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness, metalness: roughness < 0.5 ? 0.7 : 0 }));
  m.receiveShadow = true;
  return m;
}

const mix1 = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * The railway's centre line: a smooth curve through RAIL whose height follows
 * the (rail-free) terrain, smoothed so the grade stays gentle. near(x, z)
 * gives the distance to the line and the track height there.
 */
function railPath() {
  const curve = new THREE.CatmullRomCurve3(RAIL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const N = 400;
  const pts = curve.getSpacedPoints(N);
  return {
    curve,
    pts,
    length: curve.getLength(),
    /** Called once the world's height function exists, to set the grade. */
    grade(height) {
      const ys = pts.map((p) => height(p.x, p.z));
      // smooth heavily, and keep the line above the lake
      for (let pass = 0; pass < 30; pass++) for (let i = 1; i < ys.length - 1; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
      pts.forEach((p, i) => (p.y = Math.min(Math.max(ys[i], 1.2), 22) + 0.6));
      this.ready = true;
    },
    at(u) {
      const f = Math.max(0, Math.min(1, u)) * N;
      const i = Math.min(N - 1, Math.floor(f));
      return pts[i].clone().lerp(pts[i + 1], f - i);
    },
    tangent(u) {
      const a = this.at(Math.max(0, u - 0.002));
      const b = this.at(Math.min(1, u + 0.002));
      return b.sub(a).setY(0).normalize();
    },
    closest(x, z) {
      let best = 0;
      let bd = Infinity;
      pts.forEach((p, i) => {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) [bd, best] = [d, i];
      });
      return best / N;
    },
    near(x, z) {
      if (!this.ready) return { d: Infinity, y: 0 };
      // coarse search, then refine on the segment
      let bi = 0;
      let bd = Infinity;
      for (let i = 0; i < pts.length; i += 8) {
        const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
        if (d < bd) [bd, bi] = [d, i];
      }
      if (bd > 120 * 120) return { d: Math.sqrt(bd), y: 0 };
      let best = { d: Infinity, y: 0 };
      for (let i = Math.max(0, bi - 9); i < Math.min(pts.length - 1, bi + 9); i++) {
        const a = pts[i];
        const c = pts[i + 1];
        const vx = c.x - a.x;
        const vz = c.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
        const px = a.x + vx * t;
        const pz = a.z + vz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < best.d) best = { d, y: a.y + (c.y - a.y) * t };
      }
      return best;
    },
  };
}
