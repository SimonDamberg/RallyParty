// Look B, "Model Town": New Year's Eve as a handmade model on a table, photographed close up.
// Printed card houses with their white cut edges showing, felt snow, bottle-brush trees, peg
// dolls, turned wooden spaces with painted symbols, die-cast cars. It stands on a framed
// board in front of a painted backdrop, with paper stars on threads, in the warm light of a
// lamp, and the lens keeps only the race itself sharp.
import * as THREE from 'three';
import { TRACK_W } from '../circuit.js';
import { CARD, LAMPLIGHT, MODEL_LOOK, MODEL_PALETTE, ModelKit, backdrop, brassPlate, craftHooks, paintedSky, paperMoon, roomDome, roomScene } from '../model/craft.js';
import { Pops } from '../model/pops.js';
import { sceneryTime } from '../scenery/textures.js';
import { townShader } from './fields.js';
import { star } from './kit.js';
import { KIND, stamp } from './pen.js';
import { lettering } from './pictures.js';
import { AREA } from './plan.js';
import { NEW_YEAR, TownWorld, range } from './town.js';
import { smooth } from './util.js';

/** The baseboard the model stands on. */
const BASE = { x: 118, z0: -132, z1: 45 };

export default class ModelWorld extends TownWorld {
  static lookId = 'model';
  static Kit = ModelKit;
  static palette = MODEL_PALETTE;
  static look = {
    ...TownWorld.look,
    ...MODEL_LOOK,
    camOverview: 21,
    fogColor: '#3a2a24',
    fogNear: 900,
    fogFar: 2000,
    flood: 0.75,
    startLights: 0.95,
    dof: { near: [0.95, 1.4], far: [0.2, 1.25], size: 0.0115 },
  };
  framing = { target: [0, -10], dist: 124, lift: 9.5 };

  lightOptions() {
    return { reach: 0.8, colors: { lamp: '#ffcf8a', window: '#ffca80', shop: '#ffd08c' }, power: { lamp: 0.8, window: 0.7, shop: 0.8 }, shade: 0.9 };
  }
  editPlan(plan) {
    const on = (o) => o.z < BASE.z1 - 1.5 && o.z > BASE.z0 + 6 && Math.abs(o.x) < BASE.x - 1.5;
    for (const k of ['houses', 'firs', 'trees', 'people', 'lamps', 'benches', 'sleds', 'boats', 'bridges', 'candles']) plan[k] = plan[k].filter(on);
    // the land lies flat at the front edge, where the frame holds it
    const Y = plan.Y;
    plan.Y = (x, z) => Y(x, z) * (1 - smooth(33, 42, z));
    for (const k of ['firs', 'trees', 'people', 'lamps', 'benches', 'snowmen', 'fires']) for (const o of plan[k]) if (o.z > 32) o.y = plan.Y(o.x, o.z);
    plan.houses = plan.houses.filter((h) => Math.abs(h.x) + h.w / 2 < BASE.x - 0.5 || Math.abs(Math.cos(h.ry)) < 0.5);
  }

  // ------------------------------------------------------------------ the room behind
  buildSky(board) {
    this.sky = roomDome();
    board.scene.add(this.sky);
  }
  envScene() {
    return roomScene();
  }

  // ------------------------------------------------------------------ surfaces
  surface(kind, hooks, ...more) {
    return super.surface(kind, { ...hooks, key: LAMPLIGHT }, ...more);
  }
  carMaterial(m) {
    if (m.userData.toy) return townShader(m.clone(), this.uni, craftHooks({ local: true, more: true }), { aux: true, key: 'model|set', solid: true });
    return townShader(m.clone(), this.uni, { key: LAMPLIGHT }, { aux: false, key: 'model|car', solid: true });
  }
  hooks() {
    return craftHooks();
  }
  groundHooks() {
    return {
      decl: /* glsl */ `uniform sampler2D uSurf; float gPave, gPath, gBump;`,
      albedo: /* glsl */ `
        vec4 S = texture2D(uSurf, fieldUv(vWP.xz));
        vec4 d1 = texture2D(uDetail, vWP.xz * 0.05);
        vec4 d2 = texture2D(uDetail, vWP.xz * 0.62);
        float fw = fwidth(vWP.x) + fwidth(vWP.z);
        // the streets and squares are a printed sheet, cut out and laid into the felt
        float e = max(S.r, S.b);
        gPave = smoothstep(0.47, 0.5, e) * smoothstep(0.86, 0.95, wn.y);
        float edge = smoothstep(0.4, 0.47, e) - gPave;
        // felt, with ribbons of linen sewn on for the paths
        vec3 felt = vec3(0.905, 0.9, 0.88) * (0.9 + 0.1 * d1.g + 0.1 * d2.r);
        gPath = smoothstep(0.42, 0.46, S.g) * (1.0 - gPave);
        vec2 wv = vWP.xz * 9.0;
        float weave = mix(0.5, 0.5 + 0.5 * sin(wv.x) * sin(wv.y), 1.0 - smoothstep(0.03, 0.12, fw));
        felt = mix(felt, vec3(0.73, 0.62, 0.48) * (0.84 + 0.2 * weave + 0.1 * d2.r), gPath * 0.92);
        float cob = mix(texture2D(uDetail, vWP.xz * 0.24).b, 0.8, smoothstep(0.08, 0.34, fw));
        vec3 street = mix(vec3(0.17, 0.14, 0.13), vec3(0.4, 0.335, 0.3) * (0.66 + 0.46 * cob), smoothstep(0.2, 0.44, cob));
        diffuseColor.rgb = mix(felt, street, gPave);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.975, 0.93), edge * 0.8);
        gBump = (d2.r * 0.018 + d2.g * 0.03) * (1.0 - gPave) * (1.0 - smoothstep(0.05, 0.2, fw));`,
      rough: `roughnessFactor = mix(1.0, 0.7, gPave);`,
      normal: `normal = bumpNormal(normal, -vViewPosition, gBump);`,
    };
  }
  trackHooks({ pit = false } = {}) {
    return {
      albedo: /* glsl */ `
        float x = vUv.x * 2.0 - 1.0;
        vec4 d1 = texture2D(uDetail, vWP.xz * 0.5);
        // painted board: brush strokes along the road
        float brush = texture2D(uDetail, vec2(vUv.x * 1.1, vUv.y * 0.02)).a;
        diffuseColor.rgb *= 0.86 + 0.2 * brush + 0.08 * d1.r;
        float aa = fwidth(x) * 1.2;
        ${pit
          ? 'float line = lineOpen * (1.0 - smoothstep(0.05, 0.05 + aa, abs(abs(x) - 0.84))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.62, 0.15), line);'
          : 'float line = lineOpen * (1.0 - smoothstep(0.022, 0.022 + aa, abs(abs(x) - 0.8))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.93, 0.86), line * 0.94);'}
        // the cut edge of the board
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.88, 0.79), smoothstep(${pit ? '0.965, 0.975' : '0.955, 0.965'}, abs(x)));`,
      rough: `roughnessFactor = 0.5 + 0.16 * brush;`,
    };
  }
  waterHooks() {
    return {
      // poured resin with ripples painted on
      albedo: /* glsl */ `
        vec2 q = vWP.xz * vec2(0.055, 0.2);
        float n = texture2D(uDetail, q + vec2(0.0, 0.01 * sin(uTime * 0.4))).g;
        float r = smoothstep(0.03, 0.0, abs(n - 0.52)) * smoothstep(0.35, 0.6, texture2D(uDetail, vWP.xz * 0.013).g);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.4 * n), vec3(0.93, 0.95, 0.94), r * 0.8);
        float off = abs(vUv.x * 2.0 - 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.8, 0.86), smoothstep(0.72, 1.0, off + (n - 0.5) * 0.3) * 0.7);`,
      rough: `roughnessFactor = 0.09;`,
      normal: `normal = bumpNormal(normal, -vViewPosition, texture2D(uDetail, vWP.xz * vec2(0.06, 0.12)).g * 0.16);`,
    };
  }
  iceHooks() {
    return {
      // a sheet of frosted acrylic, scratched by skates
      albedo: /* glsl */ `
        vec2 q = vWP.xz;
        float m = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          vec2 c = q - vec2(-35.5 + sin(fi * 2.4) * 9.0, 3.2 + cos(fi * 3.1) * 6.0);
          float r = length(c) * (0.75 + fi * 0.13);
          m = max(m, smoothstep(0.95, 1.0, abs(fract(r) * 2.0 - 1.0)) * smoothstep(0.5, 0.65, texture2D(uDetail, vec2(atan(c.y, c.x) * 0.24, floor(r) * 0.17)).g));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), m * 0.7 * (1.0 - smoothstep(0.03, 0.2, fwidth(q.x))));`,
      rough: `roughnessFactor = 0.12;`,
    };
  }

  // ------------------------------------------------------------------ the board it stands on
  terrainGrid() {
    const half = this.plan.river.w / 2 + 0.6;
    const toSouth = BASE.z1 + 63.5 - half;
    const toNorth = -63.5 - half - BASE.z0;
    return { cols: range(-BASE.x, BASE.x, 1.7), north: [0, 0.9, ...range(2, toNorth, 1.8)], south: [0, 0.9, ...range(2, toSouth, 1.7)], river: [-BASE.x, BASE.x] };
  }
  buildTrack(board) {
    super.buildTrack(board);
    // a strip of beading either side of the road
    const { pen, C } = this;
    pen.chunk('kerbs');
    const hw = TRACK_W / 2 + 0.35;
    const pit = this.plan.pitPts;
    const near = (p) => pit.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 9);
    let run = [];
    const lay = () => {
      if (run.length > 2)
        for (const s of [1, -1]) {
          const prof = [[hw, 0], [hw, 0.1], [hw + 0.17, 0.1], [hw + 0.17, 0]];
          pen.ink(C.woodLight, { kind: KIND.wood }).sweep(run, s > 0 ? prof : prof.map(([o, y]) => [-o, y]).reverse(), { shade: [0.6, 1, 1, 0.5] });
        }
      run = [];
    };
    const pts = board.trackPts;
    const from = pts.findIndex(near);
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[(from + i) % pts.length];
      if (near(p)) lay();
      else run.push(p);
    }
    lay();
  }
  /** The linen ribbons are sewn on with red thread. */
  stitches() {
    const { pen, C, plan } = this;
    pen.ink(C.thread);
    const sew = (run, off) =>
      plan.along(run, 0.95, off, (p, d) => {
        const e = Math.max(...['r', 'b'].map((k) => this.surfAt(p.x, p.z)[k]));
        if (e > 0.35 || plan.dTrack(p.x, p.z) < 3.6) return;
        this.region(p.x, p.z);
        pen.at(p.x, plan.Y(p.x, p.z) + 0.02, p.z, Math.atan2(d.x, d.z), (q) => q.box(0.1, 0.05, 0.52, { bevel: 0.024, skip: 'd' }));
      });
    for (const w of plan.ways) {
      if (w.kind !== 'path') continue;
      const run = w.closed ? [...w.pts, w.pts[0]] : w.pts;
      for (const s of [-1, 1]) sew(run, s * (w.w / 2 - 0.18));
    }
  }
  /** What the ground plan says is at (x, z): r streets, g paths, b squares (0..1). */
  surfAt(x, z) {
    const { data, width, height } = this.uni.uSurf.value.image;
    const i = Math.max(0, Math.min(width - 1, Math.floor(((x - AREA.x0) / (AREA.x1 - AREA.x0)) * width)));
    const j = Math.max(0, Math.min(height - 1, Math.floor(((z - AREA.z0) / (AREA.z1 - AREA.z0)) * height)));
    const k = (j * width + i) * 4;
    return { r: data[k] / 255, g: data[k + 1] / 255, b: data[k + 2] / 255 };
  }
  extras(board) {
    this.stitches();
    const { pen, C, plan } = this;
    pen.chunk('base');
    // the cut edge of the landscape, and the frame round it
    const low = -4.2;
    const skirt = (pts, shade = 0.9) => {
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        pen.quad([a[0], low, a[2]], [b[0], low, b[2]], b, a, null, [0.6, 0.6, shade, shade]);
      }
    };
    pen.ink('#efe6d3', { kind: KIND.print });
    skirt(range(-BASE.x, BASE.x, 2).map((x) => [x, plan.Y(x, BASE.z1), BASE.z1]));
    const side = (x) => range(BASE.z0, BASE.z1, 2).map((z) => [x, Math.abs(z - plan.river.z(x)) < plan.river.w / 2 ? plan.river.water : plan.Y(x, z), z]);
    skirt(side(BASE.x).reverse());
    skirt(side(-BASE.x));
    const t = 2.3;
    const top = 1.0;
    const wood = { kind: KIND.wood, gloss: 0.22, bevel: 0.16 };
    const bar = (w, d, x, z) => this.kit.block(w, top - low, d, C.frameWood, { x, y: low, z, ...wood });
    bar(BASE.x * 2 + t * 2, t, 0, BASE.z1 + t / 2 + 0.02);
    bar(t, BASE.z1 - BASE.z0, BASE.x + t / 2 + 0.02, (BASE.z0 + BASE.z1) / 2);
    bar(t, BASE.z1 - BASE.z0, -BASE.x - t / 2 - 0.02, (BASE.z0 + BASE.z1) / 2);
    // the brass plate
    const plate = pen.white && this.atlas.get('plate');
    pen.at(0, top + 0.02, BASE.z1 + t / 2 + 0.02, { rx: -Math.PI / 2 }, () => {
      pen.ink(C.gold, { kind: KIND.metal, gloss: 0.7 }).box(15.6, 1.62, 0.05, { y: -0.81, z: 0.02, bevel: 0.02 });
      pen.ink('#ffffff', { gloss: 0.6 }).picture(0, 0, 0.05, 15.2, 15.2 / plate.aspect, plate);
      for (const x of [-7.55, 7.55]) pen.at(x, 0, 0.05, { rx: Math.PI / 2 }, (q) => q.ink('#8a6428', { kind: KIND.metal, gloss: 0.8 }).ball(0.1, 8));
    });
    // the table
    const table = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a2f20', roughness: 0.5 }));
    table.position.y = low - 0.02;
    table.receiveShadow = true;
    board.scene.add(table);
  }
  pictures() {
    return {
      plate: (g, w, h) => {
        brassPlate(g, w, h);
        lettering(g, `UPPSALA  ·  NYÅRSAFTON  ${NEW_YEAR - 1}`, w / 2, h / 2, w * 0.86, h * 0.5, '#4a3210', { track: 5 });
      },
    };
  }

  // ------------------------------------------------------------------ backdrop and paper stars
  buildHorizon(board) {
    // a painted sheet bent round the back of the board
    const sheet = backdrop(paintedSky(), { r: 164, h: 76, arc: 4.5 });
    sheet.position.set(0, 34, 18);
    board.scene.add(sheet);
    // paper stars and a moon on threads
    const parts = [];
    const hang = (x, y, z, s, draw) => {
      const m = new THREE.Mesh(stamp(this.atlas.white, (p) => this.kit.on(p, () => draw(p))), this.material);
      m.position.set(x, y, z);
      m.scale.setScalar(s);
      m.userData.lab = 'sky';
      board.scene.add(m);
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 60, 4), new THREE.MeshStandardMaterial({ color: '#d9cdb8' }));
      line.position.set(x, y + 30 + s * 0.8, z);
      board.scene.add(line);
      parts.push({ m, k: parts.length * 1.7 });
    };
    const gold = (p) => {
      p.ink(this.C.gold, { gloss: 0.8, kind: KIND.metal, glow: 0.12 });
      star(p, 1.5, 0.66, 0.34);
    };
    const white = (p) => {
      p.ink(CARD, { kind: KIND.print });
      star(p, 1.3, 0.5, 0.2);
    };
    for (const [x, y, z, s] of [[-86, 40, -104, 1.6], [-58, 34, -112, 1.1], [-40, 41, -96, 1.3], [30, 37, -110, 1.5], [54, 42, -98, 1.2], [82, 35, -108, 1.7], [104, 33, -60, 1.4], [98, 24, -20, 1.2], [-104, 30, -40, 1.5], [-98, 23, 6, 1.2], [102, 28, 24, 1.3]]) hang(x, y, z, s, x * y % 3 > 1 ? white : gold);
    hang(-23, 42, -116, 1.1, (p) => paperMoon(p));
    board.updaters.push(() => {
      for (const { m, k } of parts) {
        m.rotation.y = Math.sin(sceneryTime.value * 0.5 + k) * 0.7;
        m.rotation.z = Math.sin(sceneryTime.value * 0.8 + k * 2) * 0.05;
      }
    });
  }

  fireworks(board, sparklers) {
    // (in front of the painted sky, among the paper stars)
    const sites = [[-70, -88], [-44, -100], [-12, -106], [16, -104], [44, -98], [72, -86], [106, -52], [108, -26], [108, 0], [-106, -52], [-108, -26], [-108, 0]].map(([x, z]) => ({ x, z, h: [18, 48] }));
    return new Pops(board.scene, { sites, camera: board.camera, sparklers: sparklers.slice(0, 30) });
  }
}
