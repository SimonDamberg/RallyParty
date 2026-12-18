// The world around the circuit: Uppsala.
//
//   north  – Fyrisån with quays, bridges and Valborg rafts; the old town with
//            Domkyrkan, the Gustavianum, University Hall and city blocks
//   west   – the castle and Gunillaklockan on their ridge, villa streets
//   east   – the royal mounds and church of Gamla Uppsala, rapeseed and wheat,
//            Falu-red farms
//   around – birch and spruce woods, lime avenues, Swedish flags, bikes,
//            and gentle forested hills on the horizon under drifting clouds
//
// Repeated things (houses, trees, lamps, bikes) are instanced; see scenery/.
import * as THREE from 'three';
import { LOW_FX } from '../engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './scenery/canvas.js';
import { Forest } from './scenery/trees.js';
import { Town, painted } from './scenery/buildings.js';
import { cathedral, castle, bellTower, gustavianum, universityHall, oldChurch } from './scenery/landmarks.js';
import { makeHeight, terrainMesh, drapedPatch, riverZ, RIVER_W, fbm } from './scenery/terrain.js';
import { buildRiver, bridge } from './scenery/water.js';
import {
  cobbleTexture,
  pavingTexture,
  roadTexture,
  fieldTexture,
  cloudTexture,
  swedishFlagTexture,
  sceneryTime,
} from './scenery/textures.js';

const PLASTER = ['#d9a441', '#e8cc7a', '#e2b38a', '#d98c6a', '#e7a8a0', '#ede6d6', '#c9d3b5', '#e6d3a8', '#b9573e', '#f0e2c4', '#cf9a5c'];
const METAL_ROOFS = ['#2e2d31', '#38373b', '#3f3c40', '#454a48', '#4a3a34'];
const WOOD_PAINT = ['#8e2a1c', '#8e2a1c', '#93321f', '#7f261a', '#e2c46e', '#ede6d6', '#d9cbb0'];
const TILE_ROOFS = ['#9c4a32', '#8a3b28', '#a85a3c', '#3a3a3e'];

const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

export class Uppsala {
  /**
   * @param {THREE.Scene} scene
   * @param {{ updaters: Function[], isTrackArea(x, z, r): boolean, reserve: {x,z,r}[], lawn: {x0,x1,z0,z1} }} opts
   */
  constructor(scene, { updaters, isTrackArea, reserve = [], lawn }) {
    this.scene = scene;
    this.updaters = updaters;
    this.isTrackArea = isTrackArea;
    this.lawn = lawn;
    this.r = rng(1286);
    this.circles = reserve.map((c) => ({ x: c.x, z: c.z, r: c.r }));
    this.rects = [];
    this.forest = new Forest();
    this.town = new Town();

    this.features = {
      hills: [
        { x: -150, z: 0, rx: 64, rz: 70, h: 13, flat: 0.6 }, // the castle ridge
        { x: -40, z: -345, rx: 150, rz: 70, h: 18 }, // wooded hill behind the town
        { x: 260, z: 140, rx: 120, rz: 90, h: 14 },
      ],
      mounds: [
        { x: 120, z: -8, r: 14, h: 6.5 },
        { x: 140, z: 6, r: 15, h: 7 },
        { x: 124, z: 24, r: 13, h: 6 },
      ],
    };
    this.height = makeHeight(this.features);
    updaters.push((dt, t) => (sceneryTime.value = t));

    scene.add(Object.assign(terrainMesh(this.height, { segments: LOW_FX ? 200 : 300 }), { userData: { lab: 'ground' } }));
    this.lawnRect();
    this.river();
    this.roads();
    this.oldTown();
    this.castleHill();
    this.gamlaUppsala();
    this.countryside();
    this.villas();
    this.circuitSurrounds();
    this.woods();
    this.clouds();
    this.forest.build(scene);
    this.town.build(scene);
  }

  // ------------------------------------------------------------ bookkeeping
  lawnRect() {
    const { x0, x1, z0, z1 } = this.lawn;
    this.rects.push([x0 - 2, x1 + 2, z0 - 2, z1 + 2]);
  }

  reserveRect(x0, x1, z0, z1) {
    this.rects.push([Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)]);
  }

  free(x, z, r = 1) {
    if (this.isTrackArea(x, z, r)) return false;
    for (const c of this.circles) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    for (const [x0, x1, z0, z1] of this.rects) if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return false;
    if (Math.abs(z - riverZ(x)) < RIVER_W / 2 + 7 + r) return false;
    return true;
  }

  claim(x, z, r) {
    this.circles.push({ x, z, r });
  }

  place(obj, x, z, rotY = 0, sink = 0.2) {
    obj.position.set(x, this.height(x, z) - sink, z);
    obj.rotation.y = rotY;
    obj.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
    });
    this.scene.add(obj);
    return obj;
  }

  tree(kind, x, z, s = 1) {
    this.forest.add(kind, x, z, s, this.height(x, z) - 0.1);
  }

  // ------------------------------------------------------------ Fyrisån
  river() {
    this.scene.add(buildRiver({ qx0: -175, qx1: 175 }));
    this.bridges = [-84, -8, 78];
    for (const x of this.bridges) {
      const b = bridge(x);
      this.scene.add(b.mesh);
    }
    // lime trees along both promenades, Valborg rafts on the water
    const r = this.r;
    for (let x = -170; x < 170; x += 9 + r() * 2) {
      if (this.bridges.some((b) => Math.abs(b - x) < 8)) continue;
      for (const s of [-1, 1]) this.tree('lime', x, riverZ(x) + s * (RIVER_W / 2 + 4.2), 0.8 + r() * 0.15);
    }
    this.rafts();
  }

  rafts() {
    const cols = ['#E5333F', '#FFC21A', '#3B82F6', '#22B573', '#FF7A1A', '#7B3FE4', '#ffffff'];
    const flag = new THREE.MeshStandardMaterial({ map: swedishFlagTexture(), side: THREE.DoubleSide });
    const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    for (let i = 0; i < 7; i++) {
      const raft = new THREE.Group();
      const parts = [
        painted(new THREE.CylinderGeometry(0.3, 0.3, 2.6, 10).rotateZ(Math.PI / 2).translate(0, -0.05, -0.55), '#2a4f8a'),
        painted(new THREE.CylinderGeometry(0.3, 0.3, 2.6, 10).rotateZ(Math.PI / 2).translate(0, -0.05, 0.55), '#2a4f8a'),
        painted(new THREE.BoxGeometry(2.6, 0.12, 1.8).translate(0, 0.3, 0), '#b08a5a'),
        painted(new THREE.BoxGeometry(1.2, 0.9, 1.1).translate(-0.5, 0.8, 0), cols[i]),
        painted(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 5).translate(0.8, 1.1, 0), '#eeeeee'),
      ];
      for (let k = 0; k < 3; k++) parts.push(painted(new THREE.CapsuleGeometry(0.16, 0.4, 4, 8).translate(0.25 + k * 0.35, 0.62, (k % 2) * 0.5 - 0.25), ['#ffffff', '#1E5BFF', '#FFD000', '#E5333F'][(i + k) % 4]));
      const body = new THREE.Mesh(mergeGeometries(parts), vc);
      body.castShadow = true;
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), flag);
      sail.position.set(1.2, 1.6, 0);
      raft.add(body, sail);
      this.scene.add(raft);
      const phase = i / 7;
      this.updaters.push((dt, t) => {
        const x = -170 + (((t * 2.4) / 340 + phase) % 1) * 340;
        raft.position.set(x, -0.62 + Math.sin(t * 2 + i) * 0.05, riverZ(x) + Math.sin(i * 3) * 2);
        raft.rotation.y = Math.sin(t * 0.6 + i) * 0.25;
      });
    }
  }

  // ------------------------------------------------------------ roads
  road(x0, z0, x1, z1, w = 7, y = 0.06) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const tex = roadTexture().clone();
    tex.repeat.set(1, len / 8);
    tex.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(x1 - x0, z1 - z0);
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.scene.add(m);
    const h = w / 2 + 1;
    this.rects.push([Math.min(x0, x1) - h, Math.max(x0, x1) + h, Math.min(z0, z1) - h, Math.max(z0, z1) + h]);
  }

  roads() {
    // ring road south of the circuit, avenues up to the bridges
    this.road(-250, 64, 250, 64, 8, 0.07);
    this.road(-84, 64, -84, riverZ(-84) + 11);
    this.road(78, 64, 78, riverZ(78) + 11);
    // a street lamp every 18 m along them
    const lamps = [];
    for (let x = -240; x <= 240; x += 18) lamps.push([x, 69]);
    for (let z = 56; z > -50; z -= 18) lamps.push([-89, z], [73, z]);
    this.lamps(lamps);
    // car park behind the main grandstand
    this.carPark(-62, 84, 44, 26);
    // bicycle racks by the circuit gates (it's Uppsala after all)
    const bikes = [];
    for (let i = 0; i < 26; i++) bikes.push({ x: -40 + i * 0.75, z: 58.6, rot: Math.PI / 2 });
    for (let i = 0; i < 18; i++) bikes.push({ x: 12 + i * 0.75, z: 58.6, rot: Math.PI / 2 });
    for (let i = 0; i < 14; i++) bikes.push({ x: -78.5, z: -40 + i * 0.75, rot: 0 });
    this.bikeList = bikes;
  }

  lamps(spots) {
    const pole = new THREE.CylinderGeometry(0.07, 0.11, 4.6, 8).translate(0, 2.3, 0);
    const arm = new THREE.BoxGeometry(0.06, 0.06, 0.9).translate(0, 4.5, 0.4);
    const head = new THREE.CylinderGeometry(0.12, 0.32, 0.4, 10).translate(0, 4.4, 0.85);
    const ironGeo = mergeGeometries([pole.toNonIndexed(), arm.toNonIndexed(), head.toNonIndexed()]);
    const glowGeo = new THREE.CircleGeometry(0.26, 12).rotateX(Math.PI / 2).translate(0, 4.19, 0.85);
    const iron = new THREE.InstancedMesh(ironGeo, new THREE.MeshStandardMaterial({ color: '#25272b', metalness: 0.6, roughness: 0.4 }), spots.length);
    const glow = new THREE.InstancedMesh(glowGeo, new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffe2a0', emissiveIntensity: 0.25 }), spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach(([x, z, rot = 0], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      m.compose(new THREE.Vector3(x, this.height(x, z), z), q, new THREE.Vector3(1, 1, 1));
      iron.setMatrixAt(i, m);
      glow.setMatrixAt(i, m);
    });
    iron.castShadow = true;
    this.scene.add(iron, glow);
  }

  bikes(list) {
    const parts = [];
    for (const z of [-0.55, 0.55]) parts.push(new THREE.TorusGeometry(0.33, 0.028, 6, 18).translate(0, 0.35, z));
    const tube = (a, b, r = 0.022) => {
      const d = b.clone().sub(a);
      const g = new THREE.CylinderGeometry(r, r, d.length(), 5);
      g.translate(0, d.length() / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      g.translate(a.x, a.y, a.z);
      return g;
    };
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    parts.push(tube(V(0, 0.35, -0.55), V(0, 0.75, -0.15)), tube(V(0, 0.75, -0.15), V(0, 0.8, 0.45)), tube(V(0, 0.35, -0.55), V(0, 0.38, 0.05)));
    parts.push(tube(V(0, 0.38, 0.05), V(0, 0.75, -0.15)), tube(V(0, 0.38, 0.05), V(0, 0.8, 0.45)), tube(V(0, 0.35, 0.55), V(0, 0.95, 0.42)));
    parts.push(tube(V(-0.25, 0.97, 0.42), V(0.25, 0.97, 0.42)), new THREE.BoxGeometry(0.12, 0.05, 0.25).translate(0, 0.82, -0.15));
    const geo = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.4 }), list.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const r = this.r;
    list.forEach((b, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot + (r() - 0.5) * 0.15);
      m.compose(new THREE.Vector3(b.x, this.height(b.x, b.z), b.z), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(i, m);
      im.setColorAt(i, c.set(pick(r, ['#1d1d1f', '#2f4f7f', '#8e1b1b', '#e8e3d6', '#2e5d3a', '#6b6b70', '#c9a24a'])));
    });
    im.castShadow = true;
    this.scene.add(im);
  }

  // ------------------------------------------------------------ old town
  oldTown() {
    const r = this.r;
    const X0 = -175;
    const X1 = 175;
    const Z0 = -101; // southern edge of the town (north of the river promenade)
    const Z1 = -270;
    // granite-paved town floor
    const cob = cobbleTexture().clone();
    cob.repeat.set((X1 - X0) / 2, (Z0 - Z1) / 2);
    cob.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z0 - Z1), new THREE.MeshStandardMaterial({ map: cob, roughness: 0.95, color: '#c9c3ba' }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((X0 + X1) / 2, 0.03, (Z0 + Z1) / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.reserveRect(X0, X1, Z0 + 2, Z1);

    // street grid
    const ew = [-106, -150, -194, -238];
    const ns = [-160, -136, -84, -8, 40, 78, 124, 170];
    const SW = 8;
    for (const z of ew) {
      // no street through the cathedral
      if (z === -150) {
        this.road(X0, z, -84, z, SW, 0.06);
        this.road(-8, z, X1, z, SW, 0.06);
      } else this.road(X0, z, X1, z, SW, 0.06);
    }
    for (const x of ns) this.road(x, -96, x, Z1, SW, 0.055);
    // main street continues south over the middle bridge and to the river
    const lamps = [];
    for (const z of ew) for (let x = X0 + 6; x < X1; x += 16) if (z !== -150 || x < -84 || x > -8) lamps.push([x, z + SW / 2 - 0.4, Math.PI]);
    for (let x = -170; x < 170; x += 14) lamps.push([x, riverZ(x) - RIVER_W / 2 - 1.3, 0], [x, riverZ(x) + RIVER_W / 2 + 1.3, Math.PI]);
    this.lamps(lamps);

    // landmarks
    const land = (obj, x, z, rot, rx, rz) => {
      this.place(obj, x, z, rot, 0.05);
      return { x, z, rx, rz };
    };
    land(cathedral(), -46, -111, 0);
    land(gustavianum(), 16, -122, 0);
    land(universityHall(), -110, -129, 0);
    // Domkyrkoplan: paved square in front of the cathedral with lindens
    for (const [x, z] of [[-75, -116], [-75, -136], [-76, -158], [-17, -122], [-17, -142], [-16, -164], [-75, -180], [-17, -184]]) this.tree('lime', x, z, 0.9);

    // fill the remaining blocks with town houses along their edges
    const xs = [X0, ...ns, X1];
    const zs = [Z0 - 4, ...ew, Z1];
    const skip = (bx0, bx1, bz0, bz1) => {
      const cx = (bx0 + bx1) / 2;
      const cz = (bz0 + bz1) / 2;
      if (cx > -84 && cx < -8 && cz > -194) return true; // cathedral block
      if (cx > -136 && cx < -84 && cz > -150) return true; // University Hall
      return false;
    };
    const kinds = ['t7', 't10', 't13', 't13h', 't16', 't18h'];
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = 0; j < zs.length - 1; j++) {
        const bx0 = xs[i] + SW / 2 + 0.5;
        const bx1 = xs[i + 1] - SW / 2 - 0.5;
        const bz0 = zs[j] - SW / 2 - 0.5; // south edge (larger z)
        const bz1 = zs[j + 1] + SW / 2 + 0.5; // north edge
        if (bx1 - bx0 < 14 || bz0 - bz1 < 14) continue;
        if (skip(bx0, bx1, bz0, bz1)) {
          // the Gustavianum shares its block with a few houses on the far side
          continue;
        }
        const gustav = 16 > bx0 && 16 < bx1 && -122 < bz0 && -122 > bz1;
        this.block(bx0, bx1, bz0, bz1, kinds, gustav ? ['south', 'west', 'east'] : []);
      }
    }
  }

  /** Perimeter block: houses along each street edge, a green courtyard inside. */
  block(x0, x1, zS, zN, kinds, skipSides) {
    const r = this.r;
    const D = 12; // typical depth
    const edge = (side) => {
      // run along the edge, picking prototypes that fit
      const horizontal = side === 'south' || side === 'north';
      const a0 = horizontal ? x0 + (side === 'south' ? 0 : D) : zN + D;
      const a1 = horizontal ? x1 - (side === 'south' ? D : 0) : zS - D;
      let a = a0;
      while (a < a1 - 6) {
        const kind = pick(r, kinds);
        const p = this.town.proto(kind);
        const w = p.footprint[0];
        if (a + w > a1 + 1) {
          if (a1 - a < 7.8) break;
          continue; // try another (narrower) prototype
        }
        const mid = a + w / 2;
        const d = p.footprint[1];
        let x;
        let z;
        let rot;
        if (side === 'south') [x, z, rot] = [mid, zS - d / 2, 0];
        if (side === 'north') [x, z, rot] = [mid, zN + d / 2, Math.PI];
        if (side === 'west') [x, z, rot] = [x0 + d / 2, mid, -Math.PI / 2];
        if (side === 'east') [x, z, rot] = [x1 - d / 2, mid, Math.PI / 2];
        const metal = pick(r, METAL_ROOFS);
        this.town.add(kind, x, z, rot, pick(r, PLASTER), r() < 0.15 ? '#8a3b28' : metal, 0.03);
        a += w + (r() < 0.12 ? 0.6 : 0);
      }
    };
    for (const side of ['south', 'north', 'west', 'east']) if (!skipSides.includes(side)) edge(side);
    // courtyard trees
    const cx = (x0 + x1) / 2;
    const cz = (zS + zN) / 2;
    const iw = x1 - x0 - 2 * D - 4;
    const id = zS - zN - 2 * D - 4;
    if (iw > 4 && id > 4) for (let k = 0; k < 2; k++) this.tree(r() < 0.5 ? 'lime' : 'birch', cx + (r() - 0.5) * iw, cz + (r() - 0.5) * id, 0.8);
  }

  // ------------------------------------------------------------ castle ridge (west)
  castleHill() {
    const cx = -150;
    const cz = 0;
    this.place(castle(), cx, cz, Math.PI / 2, 0.6);
    this.place(bellTower(), -120, -38, 0.3, 0.6);
    this.claim(cx, cz, 46);
    this.claim(-120, -38, 6);
    // gravel forecourt with a double row of limes leading to the gate
    const gravel = new THREE.MeshStandardMaterial({ map: pavingTexture(), color: '#d8ccb4', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.scene.add(drapedPatch(this.height, cx + 22, cz, 22, 46, 0, gravel, { lift: 0.06, uvScale: 2, step: 2 }));
    for (let z = cz - 20; z <= cz + 20; z += 8) for (const dx of [14, 30]) this.tree('lime', cx + dx, z, 0.8);
    // trees down the slopes and an avenue up the hill
    const r = this.r;
    for (let i = 0; i < 160; i++) {
      const a = r() * Math.PI * 2;
      const d = 48 + r() * 28;
      const x = cx + Math.cos(a) * d * 0.95;
      const z = cz + Math.sin(a) * d;
      if (!this.free(x, z, 1.5)) continue;
      this.tree(r() < 0.55 ? 'lime' : 'birch', x, z, 0.85 + r() * 0.3);
    }
  }

  // ------------------------------------------------------------ villas (west and south-west)
  villas() {
    const r = this.r;
    for (let i = 0; i < 220; i++) {
      const x = -76 - r() * 60;
      const z = -48 + r() * 150;
      if (!this.free(x, z, 7)) continue;
      const kind = r() < 0.6 ? 'villa' : 'cottage';
      const rot = Math.round(r() * 3) * (Math.PI / 2) + (r() - 0.5) * 0.12;
      this.town.add(kind, x, z, rot, pick(r, WOOD_PAINT), pick(r, TILE_ROOFS), this.height(x, z) - 0.1);
      this.claim(x, z, 7.5);
      // garden trees
      for (let k = 0; k < 2; k++) {
        const tx = x + (r() - 0.5) * 16;
        const tz = z + (r() - 0.5) * 16;
        if (this.free(tx, tz, 1.2)) this.tree(r() < 0.6 ? 'birch' : 'lime', tx, tz, 0.75 + r() * 0.3);
      }
    }
  }

  // ------------------------------------------------------------ Gamla Uppsala (east)
  gamlaUppsala() {
    for (const m of this.features.mounds) this.claim(m.x, m.z, m.r + 1);
    this.place(oldChurch(), 158, -22, -0.4, 0.2);
    this.claim(158, -26, 18);
    const r = this.r;
    // churchyard trees
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.tree('lime', 158 + Math.cos(a) * 17, -26 + Math.sin(a) * 15, 0.9 + r() * 0.2);
    }
  }

  // ------------------------------------------------------------ fields and farms
  countryside() {
    const r = this.r;
    const fieldMat = (kind, scale) => new THREE.MeshStandardMaterial({ map: fieldTexture(kind), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const mats = { rapeseed: fieldMat('rapeseed'), wheat: fieldMat('wheat'), ley: fieldMat('ley') };
    const fields = [
      // east
      [92, 30, 26, 40, 'rapeseed', 0.04],
      [96, -30, 30, 26, 'wheat', -0.05],
      [180, 40, 50, 46, 'rapeseed', 0.1],
      [200, -20, 40, 50, 'wheat', 0.02],
      [160, 80, 60, 30, 'ley', -0.08],
      [105, 92, 40, 34, 'wheat', 0.05],
      // south
      [-30, 100, 60, 40, 'rapeseed', 0.02],
      [40, 104, 50, 44, 'wheat', -0.03],
      [-110, 110, 50, 40, 'ley', 0.06],
      [110, 150, 60, 50, 'rapeseed', 0.08],
      [-10, 160, 70, 46, 'ley', 0],
      [-130, 170, 60, 50, 'wheat', -0.1],
    ];
    for (const [x, z, w, d, kind, rot] of fields) {
      this.scene.add(drapedPatch(this.height, x, z, w, d, rot, mats[kind], { lift: 0.05, uvScale: 6 }));
      this.reserveRect(x - w / 2 - 1, x + w / 2 + 1, z - d / 2 - 1, z + d / 2 + 1);
      // hedgerow along one long edge
      for (let t = -0.5; t <= 0.5; t += 0.06 + r() * 0.04) {
        const ex = x + Math.cos(rot) * t * w + Math.sin(rot) * (d / 2 + 2.5);
        const ez = z - Math.sin(rot) * t * w + Math.cos(rot) * (d / 2 + 2.5);
        if (this.free(ex, ez, 0.5)) this.tree(r() < 0.7 ? 'birch' : 'lime', ex, ez, 0.7 + r() * 0.3);
      }
    }
    // farmsteads: red barn, farmhouse, shed
    for (const [x, z, rot] of [[100, 60, 0.2], [70, -52, -0.3], [-60, 132, 0.4], [70, 132, 0], [212, 12, 0.6], [-150, 70, 0.25]]) {
      if (!this.free(x, z, 10)) continue;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      this.town.add('barn', x, z, rot, '#8e2a1c', '#3a3a3e', this.height(x, z) - 0.1);
      this.town.add('villa', x + c * 16, z - s * 16, rot + Math.PI / 2, pick(r, ['#8e2a1c', '#e2c46e', '#ede6d6']), pick(r, TILE_ROOFS), this.height(x + c * 16, z - s * 16) - 0.1);
      this.town.add('shed', x - s * 13, z - c * 13, rot, '#8e2a1c', '#3a3a3e', this.height(x - s * 13, z - c * 13) - 0.1);
      this.claim(x, z, 22);
      for (let k = 0; k < 5; k++) this.tree(r() < 0.5 ? 'lime' : 'birch', x + (r() - 0.5) * 34, z + (r() - 0.5) * 34, 0.9);
    }
    // scattered stugor
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2;
      const d = 90 + r() * 150;
      const x = Math.cos(a) * d * 1.2;
      const z = Math.sin(a) * d;
      if (z < -60 || !this.free(x, z, 7)) continue;
      this.town.add('cottage', x, z, r() * Math.PI, pick(r, WOOD_PAINT), pick(r, TILE_ROOFS), this.height(x, z) - 0.1);
      this.claim(x, z, 6);
    }
  }

  // ------------------------------------------------------------ right around the circuit
  circuitSurrounds() {
    const r = this.r;
    const { x0, x1, z0, z1 } = this.lawn;
    // a line of birches and limes along the lawn's edges, gaps for gates
    for (let x = x0 + 4; x < x1 - 4; x += 7 + r() * 3) {
      if (Math.abs(x + 14) > 14) this.tree(r() < 0.6 ? 'birch' : 'lime', x, z1 + 5 + r() * 2, 0.85 + r() * 0.3);
      const zz = z0 - 5 - r() * 2;
      if (Math.abs(zz - riverZ(x)) > RIVER_W / 2 + 4) this.tree(r() < 0.6 ? 'birch' : 'lime', x, zz, 0.85 + r() * 0.3);
    }
    for (let z = z0 + 4; z < z1 - 4; z += 7 + r() * 3) {
      this.tree(r() < 0.6 ? 'birch' : 'lime', x0 - 5 - r() * 2, z, 0.85 + r() * 0.3);
      this.tree(r() < 0.6 ? 'birch' : 'lime', x1 + 5 + r() * 2, z, 0.85 + r() * 0.3);
    }
    // Swedish flags on tall poles at the lawn corners and along the main straight
    const spots = [[x0 + 8, z1 - 6], [x1 - 8, z1 - 6], [x0 + 8, z0 + 6], [x1 - 8, z0 + 6], [-34, 46], [-20, 46], [6, 46], [20, 46]];
    const pole = new THREE.CylinderGeometry(0.08, 0.11, 10, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: 0.35 });
    const flagMat = new THREE.MeshStandardMaterial({ map: swedishFlagTexture(), side: THREE.DoubleSide, roughness: 0.8 });
    for (const [x, z] of spots) {
      const p = new THREE.Mesh(pole, poleMat);
      p.position.set(x, 5, z);
      p.castShadow = true;
      this.scene.add(p);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshStandardMaterial({ color: '#d9a23a', metalness: 0.8, roughness: 0.3 }));
      knob.position.set(x, 10.05, z);
      this.scene.add(knob);
      const geo = new THREE.PlaneGeometry(2.6, 1.6, 12, 3);
      geo.translate(1.3, 0, 0);
      const flag = new THREE.Mesh(geo, flagMat);
      flag.position.set(x + 0.09, 9.1, z);
      flag.castShadow = true;
      this.scene.add(flag);
      const base = geo.attributes.position.array.slice();
      const ph = x * 0.3 + z;
      this.updaters.push((dt, t) => {
        const a = geo.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const bx = base[i * 3];
          a.setZ(i, Math.sin(bx * 2.1 - t * 5 + ph) * 0.13 * bx);
          a.setY(i, base[i * 3 + 1] - bx * 0.05);
        }
        a.needsUpdate = true;
        geo.computeVertexNormals();
      });
    }
    this.bikes(this.bikeList);
  }

  carPark(cx, cz, W, D) {
    const tex = pavingTexture();
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: roadTexture(), color: '#bdbdbd', roughness: 0.95 }));
    void tex;
    lot.rotation.x = -Math.PI / 2;
    lot.position.set(cx, 0.06, cz);
    lot.receiveShadow = true;
    this.scene.add(lot);
    this.reserveRect(cx - W / 2 - 1, cx + W / 2 + 1, cz - D / 2 - 1, cz + D / 2 + 1);
    const r = this.r;
    const spots = [];
    for (const zz of [-D / 2 + 3, -2.6, 2.6, D / 2 - 3])
      for (let x = -W / 2 + 1.6; x < W / 2 - 1; x += 2.7) if (r() < 0.82) spots.push({ x: cx + x, z: cz + zz, rot: zz < 0 ? 0 : Math.PI });
    // simple hatchback / estate bodies
    const body = new THREE.BoxGeometry(1.8, 0.7, 4.3).translate(0, 0.55, 0);
    const cabin = new THREE.BoxGeometry(1.6, 0.62, 2.4).translate(0, 1.2, -0.3);
    const wheels = [];
    for (const sx of [-0.85, 0.85]) for (const sz of [-1.35, 1.35]) wheels.push(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12).rotateZ(Math.PI / 2).translate(sx, 0.32, sz));
    const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshPhysicalMaterial({ roughness: 0.35, metalness: 0.3, clearcoat: 0.6 }), spots.length);
    bodies.geometry = body;
    const cabins = new THREE.InstancedMesh(cabin, new THREE.MeshStandardMaterial({ color: '#1e2a35', roughness: 0.15, metalness: 0.5 }), spots.length);
    const tyres = new THREE.InstancedMesh(mergeGeometries(wheels.map((w) => w.toNonIndexed())), new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }), spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    spots.forEach((p, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot + (r() - 0.5) * 0.06);
      m.compose(new THREE.Vector3(p.x, 0.06, p.z), q, new THREE.Vector3(1, 1, 1));
      bodies.setMatrixAt(i, m);
      cabins.setMatrixAt(i, m);
      tyres.setMatrixAt(i, m);
      bodies.setColorAt(i, c.set(pick(r, ['#c7ccd1', '#1f2a36', '#8e1b1b', '#f2f2f0', '#2f5d8a', '#3a3a3d', '#6b7f5b', '#b8a27a', '#111111'])));
    });
    for (const im of [bodies, cabins, tyres]) {
      im.castShadow = im.receiveShadow = true;
      this.scene.add(im);
    }
  }

  // ------------------------------------------------------------ woods
  woods() {
    const r = this.r;
    // groves and forest: denser where the noise says so, spruce further out
    let near = 0;
    let far = 0;
    const NEAR = LOW_FX ? 700 : 1300;
    const FAR = LOW_FX ? 1000 : 2000;
    for (let tries = 0; tries < 26000 && (near < NEAR || far < FAR); tries++) {
      const x = (r() - 0.5) * 900;
      const z = (r() - 0.5) * 760;
      const d = Math.hypot(x / 1.2, z);
      if (d < 70) continue;
      const dens = fbm(x * 0.012 + 11, z * 0.012 - 4, 3);
      const want = d > 230 ? 0.38 : 0.55;
      if (dens < want) continue;
      if (!this.free(x, z, 1.4)) continue;
      if (d > 230) {
        if (far++ < FAR) this.forest.add('spruceFar', x, z, 1.1 + r() * 0.6, this.height(x, z) - 0.2);
      } else if (near++ < NEAR) this.tree(r() < 0.55 ? 'spruce' : r() < 0.7 ? 'birch' : 'lime', x, z, 0.85 + r() * 0.45);
    }
    // the far treeline: an unbroken ring of forest on the horizon
    for (let i = 0; i < (LOW_FX ? 700 : 1200); i++) {
      const a = r() * Math.PI * 2;
      const d = 470 + r() * 160;
      const x = Math.cos(a) * d * 1.2;
      const z = Math.sin(a) * d;
      this.forest.add('spruceFar', x, z, 1.4 + r() * 0.8, this.height(x, z) - 0.3);
    }
  }

  // ------------------------------------------------------------ sky
  clouds() {
    const r = this.r;
    const group = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({ map: cloudTexture(i % 4), transparent: true, depthWrite: false, fog: false, opacity: 0.85 });
      const s = new THREE.Sprite(mat);
      const a = (i / 16) * Math.PI * 2 + r() * 0.3;
      const d = 520 + r() * 220;
      s.position.set(Math.cos(a) * d, 110 + r() * 120, Math.sin(a) * d);
      const w = 180 + r() * 160;
      s.scale.set(w, w * 0.42, 1);
      s.renderOrder = -0.5;
      group.add(s);
    }
    this.scene.add(group);
    this.updaters.push((dt) => (group.rotation.y += dt * 0.002));
  }
}
