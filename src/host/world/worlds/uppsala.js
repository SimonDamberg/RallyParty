// Uppsala: the cathedral town, the river, castle hill and the countryside
// around the circuit (scenery in ../uppsala.js), plus the infield fan zone.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addSunLights, addSky } from '../../engine.js';
import { palette } from '../../../shared/palette.js';
import { bannerTexture } from '../textures.js';
import { Uppsala } from '../uppsala.js';
import { waterMaterial } from '../scenery/water.js';
import { Forest } from '../scenery/trees.js';
import { World } from './base.js';
import { Flora, verge } from './flora.js';
import { Taken } from './props.js';

export default class UppsalaWorld extends World {
  static id = 'uppsala';
  ads = ['RALLYPARTY', 'UPPSALA GP', 'FULL GAS', 'DEPÅSTOPP', 'GRAND PRIX', 'VALBORG', 'GASEN I BOTTEN', 'SNABBASTE VARV'];

  /** Uppsala keeps its original late-afternoon sky and lighting. */
  setupEnvironment(b) {
    b.sky = addSky(b.scene, { fog: [170, 640], radius: 900 });
    b.sky.userData.lab = 'sky';
    const { sun, hemi } = addSunLights(b.scene, { size: 60 });
    b.sun = sun;
    b.hemi = hemi;
    b._sunOffset = new THREE.Vector3(48, 70, -20);
    sun.shadow.camera.far = 260;
    b._shadowSize = 60;
    this.board = b;
  }

  applyLook() {}

  buildScenery(b) {
    const s = b.scene;
    // The surrounding world: Uppsala (see uppsala.js)
    this.town = new Uppsala(s, {
      updaters: b.updaters,
      occluder: (o) => b._occluder(o),
      isTrackArea: (x, z, r) => b.isTrackArea(x, z, 7 + r),
      reserve: this.grandstandReserve(b),
      lawn: b.lawnBounds,
      trackPts: b.trackPts,
    });

    // Hospitality tents in the infield
    const canvas = new THREE.MeshStandardMaterial({ color: palette.ivory, roughness: 0.8 });
    const canvasRed = new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.7 });
    for (const [x, z] of [[-37, -19], [-31, -21], [-25, -19], [20, -19], [26, -21]]) {
      const tent = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 4), canvas);
      base.position.y = 1;
      const top = new THREE.Mesh(new THREE.ConeGeometry(3.1, 2.2, 4), canvasRed);
      top.position.y = 3.1;
      top.rotation.y = Math.PI / 4;
      tent.add(base, top);
      tent.traverse((o) => (o.castShadow = o.receiveShadow = true));
      tent.position.set(x, 0, z);
      b._occluder(tent);
      s.add(tent);
    }
    // Giant screen
    const screen = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 0.4), new THREE.MeshStandardMaterial({ color: palette.carbon[800] }));
    frame.position.y = 5;
    const display = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 3.4),
      new THREE.MeshBasicMaterial({ map: bannerTexture('RALLYPARTY', { w: 512, h: 272, bg: palette.brand[700] }) }),
    );
    display.position.set(0, 5, 0.21);
    const displayBack = display.clone();
    displayBack.rotation.y = Math.PI;
    displayBack.position.z = -0.21;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3, 0.4), frame.material);
    leg.position.y = 1.5;
    screen.add(frame, display, displayBack, leg);
    screen.position.set(30, 0, -5);
    screen.scale.setScalar(1.4);
    screen.traverse((o) => (o.castShadow = true));
    s.add(screen);
    b._occluder(screen);

    // A blimp lazily circling the circuit
    const blimp = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshStandardMaterial({ color: palette.brand[600], roughness: 0.4, metalness: 0.1 }),
    );
    hull.scale.set(2.2, 2.2, 7);
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 2), new THREE.MeshStandardMaterial({ color: palette.carbon[800] }));
    gondola.position.y = -2.3;
    blimp.add(hull, gondola);
    for (const rx of [0, Math.PI / 2]) {
      const finMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3, 1.6), new THREE.MeshStandardMaterial({ color: palette.gold[500] }));
      finMesh.position.z = -6.2;
      finMesh.rotation.z = rx;
      blimp.add(finMesh);
    }
    for (const sgn of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.1), new THREE.MeshBasicMaterial({ map: bannerTexture('RALLYPARTY', { bg: palette.brand[600] }) }));
      side.position.x = sgn * 2.23;
      side.rotation.y = sgn * Math.PI / 2;
      blimp.add(side);
    }
    s.add(blimp);
    b.updaters.push((dt, t) => {
      const a = t * 0.04;
      blimp.position.set(Math.cos(a) * 85, 42 + Math.sin(t * 0.3), Math.sin(a) * 60 - 12);
      blimp.rotation.y = -a;
    });

    this.buildFanZone(b);

    // a grass verge along the circuit with Swedish meadow flowers:
    // daisies, buttercups, cornflowers, poppies, lupins
    const flora = new Flora({ grass: { base: '#376f2a', tip: '#a2cc5e', dry: '#cfc58a' }, seed: 1477 });
    const taken = new Taken();
    for (const g of this.grandstandReserve(b)) taken.add(g.x, g.z, g.r);
    for (const [x, z] of [[-37, -19], [-31, -21], [-25, -19], [20, -19], [26, -21]]) taken.add(x, z, 4);
    verge(b, flora, { colors: ['#f7f5ef', '#f3cf3a', '#4d6fe0', '#e0453a', '#9a76d8'], taken, seed: 31, flowerEvery: 4 });
    flora.build(s);
  }

  /** Infield fan zone: a Ferris wheel, market stalls, a pond and birch groves. */
  buildFanZone(b) {
    const s = b.scene;
    // Ferris wheel: static frame + one merged rotor + instanced cabins
    const wheel = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#9aa3ab', metalness: 0.6, roughness: 0.4 });
    const R = 9;
    const hub = new THREE.Vector3(0, R + 1.8, 0);
    const legLen = Math.hypot(R * 0.55, hub.y);
    const frame = [];
    for (const sz of [-1.1, 1.1])
      for (const sx of [-1, 1])
        frame.push(
          new THREE.CylinderGeometry(0.18, 0.24, legLen, 8)
            .rotateZ(-sx * Math.atan2(R * 0.55, hub.y))
            .translate((sx * R * 0.55) / 2, hub.y / 2, sz * 1.6)
            .toNonIndexed(),
        );
    frame.push(new THREE.CylinderGeometry(0.45, 0.45, 3.4, 12).rotateX(Math.PI / 2).translate(hub.x, hub.y, 0).toNonIndexed());
    wheel.add(new THREE.Mesh(mergeGeometries(frame), steel));
    const N = 16;
    const rotorGeos = [];
    for (const sz of [-0.9, 0.9]) {
      rotorGeos.push(new THREE.TorusGeometry(R, 0.14, 8, 64).translate(0, 0, sz).toNonIndexed());
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        rotorGeos.push(new THREE.CylinderGeometry(0.05, 0.05, R, 4).rotateZ(a - Math.PI / 2).translate((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, sz).toNonIndexed());
      }
    }
    const rotor = new THREE.Mesh(mergeGeometries(rotorGeos), steel);
    rotor.position.copy(hub);
    wheel.add(rotor);
    const cabinGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.75, 0.6, 1.1, 10).translate(0, -0.9, 0).toNonIndexed(),
      new THREE.ConeGeometry(0.85, 0.45, 10).translate(0, -0.15, 0).toNonIndexed(),
    ]);
    const cabins = new THREE.InstancedMesh(cabinGeo, new THREE.MeshStandardMaterial({ roughness: 0.5 }), N);
    const cabinCols = [palette.brand[600], palette.gold[400], palette.flag.blue, palette.flag.green, palette.ivory, '#FF7A1A'];
    for (let i = 0; i < N; i++) cabins.setColorAt(i, new THREE.Color(cabinCols[i % cabinCols.length]));
    cabins.position.copy(hub);
    wheel.add(cabins);
    const booth = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 2.4), new THREE.MeshStandardMaterial({ color: palette.brand[700], roughness: 0.6 }));
    booth.position.set(0, 1.1, 3.4);
    wheel.add(booth);
    wheel.traverse((o) => (o.castShadow = o.isMesh));
    wheel.position.set(-36, 0, -2);
    wheel.rotation.y = Math.PI / 2;
    s.add(wheel);
    b._occluder(wheel);
    const cm = new THREE.Matrix4();
    b.updaters.push((dt) => {
      rotor.rotation.z += dt * 0.12;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + rotor.rotation.z;
        cabins.setMatrixAt(i, cm.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, 0));
      }
      cabins.instanceMatrix.needsUpdate = true;
    });

    // market stalls with striped awnings
    const stripes = document.createElement('canvas');
    stripes.width = 64;
    stripes.height = 8;
    const g = stripes.getContext('2d');
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? palette.ivory : palette.brand[600];
      g.fillRect(i * 8, 0, 8, 8);
    }
    const stripeTex = new THREE.CanvasTexture(stripes);
    stripeTex.colorSpace = THREE.SRGBColorSpace;
    const awning = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.7 });
    const wood = new THREE.MeshStandardMaterial({ color: '#b48a5c', roughness: 0.85 });
    for (const [x, z, ry] of [[-41, 12, 0.2], [-35, 14, 0], [-29, 13, -0.15], [-23, 10, -0.3]]) {
      const st = new THREE.Group();
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 1.4), wood);
      counter.position.y = 0.55;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.4, 0.15), wood);
      back.position.set(0, 1.2, -0.75);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 2), awning);
      roof.position.set(0, 2.5, 0.1);
      roof.rotation.x = 0.25;
      st.add(counter, back, roof);
      st.traverse((o) => (o.castShadow = o.receiveShadow = o.isMesh));
      st.position.set(x, 0, z);
      st.rotation.y = ry + Math.PI;
      s.add(st);
    }

    // a pond with a stone rim in the east infield
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), waterMaterial());
    pond.scale.set(8, 1, 5);
    pond.position.set(31, 0.04, 11);
    s.add(pond);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a9a297', roughness: 0.9 }));
    rim.scale.set(8, 3, 5);
    rim.position.set(31, 0.05, 11);
    rim.receiveShadow = true;
    s.add(rim);

    // birch groves in the infield corners
    const trees = new Forest();
    const spots = [[23, 6], [38, 4], [40, 15], [22, 16], [36, 18], [-44, 3], [-45, -10], [-25, 3], [-24, -8], [-20, 18], [-44, 19], [18, -10], [42, -10], [44, -2]];
    for (const [x, z] of spots) if (b._clearance(x, z) > 7) trees.add(Math.abs(x) > 41 || z > 17 ? 'lime' : 'birch', x, z, 0.75);
    trees.build(s);
  }
}
