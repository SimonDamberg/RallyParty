// The vehicles, as toys a carpenter might make: bodies sawn from a board and rounded over, with
// windows cut right through, wheels turned on a lathe, wings of plywood, brass wire, printed
// paper numbers, and peg dolls at the wheel.
//
// Every builder adds its parts to `body` (origin on the ground, nose towards +z) and returns what
// the shared animation in car.js needs:
//   { wheels: [{ spin, r }], front: [groups steered about y], twoWheeler, update?(dt, s), steerScale }
// Where the wheels are and how big a vehicle is must stay as it is: the hill climb's physics and
// the pit stop's crews count on it.
import * as THREE from 'three';
import { tyreHex } from '../../../shared/constants.js';
import { Atlas } from '../nye/atlas.js';
import { detailTexture } from '../nye/fields.js';
import { TAU, V3 } from '../nye/kit.js';
import { PALETTE } from '../nye/palette.js';
import { KIND, Pen } from '../nye/pen.js';
import { lettering } from '../nye/pictures.js';
import { clamp, mix, smooth } from '../nye/util.js';
import { BRASS, CARD, CRAFT, MODEL_PALETTE } from './craft.js';
import { SetKit } from './props.js';

const C = { ...PALETTE, ...MODEL_PALETTE };
const RAW = '#e3bd89'; // bare beech
const TYRE = '#2f2a2c';
const INKY = '#1d1518';
const LEATHER = '#6b3f2a';
const TROUSERS = '#33405c';

// ==================================================================== printed bits
let sheet = null;
/** The sheet of paper stickers: windows, a grille, and room for every number from 0 to 99. */
export function toyAtlas() {
  if (sheet) return sheet;
  sheet = new Atlas(1024, 1280);
  const glass = (g, x, y, w, h, r = 9) => {
    const f = g.createLinearGradient(x, y, x + w * 0.4, y + h);
    f.addColorStop(0, '#8fb0c8');
    f.addColorStop(0.5, '#49698a');
    f.addColorStop(1, '#2c425f');
    g.fillStyle = f;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(255,255,255,.2)';
    for (const [a, b] of [[0.12, 0.13], [0.32, 0.05]]) {
      g.beginPath();
      g.moveTo(x + w * (a + 0.22), y);
      g.lineTo(x + w * (a + b + 0.22), y);
      g.lineTo(x + w * (a + b), y + h);
      g.lineTo(x + w * a, y + h);
      g.fill();
    }
    g.restore();
  };
  // a windscreen: one pane or two, on cream paper
  const screen = (key, w, h, panes, wipers) =>
    sheet.add(key, w, h, (g) => {
      g.fillStyle = '#fbf3e2';
      g.fillRect(0, 0, w, h);
      const m = 11;
      const pw = (w - m * (panes + 1)) / panes;
      for (let k = 0; k < panes; k++) glass(g, m + k * (pw + m), m, pw, h - m * 2);
      g.strokeStyle = INKY;
      g.lineWidth = 4;
      g.lineCap = 'round';
      if (wipers) for (let k = 0; k < 2; k++) {
        g.beginPath();
        g.moveTo(w * (0.3 + k * 0.4), h - m - 2);
        g.lineTo(w * (0.16 + k * 0.4), h * 0.42);
        g.stroke();
      }
    });
  screen('screen2', 330, 126, 2, true);
  screen('screen1', 300, 140, 1, true);
  screen('rear', 240, 84, 1, false);
  sheet.add('grille', 260, 60, (g, w, h) => {
    g.fillStyle = '#cfd2d2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#23262c';
    g.fillRect(7, 7, w - 14, h - 14);
    g.fillStyle = '#aeb3b6';
    for (let y = 15; y < h - 10; y += 10) g.fillRect(7, y, w - 14, 3.4);
    g.fillRect(w / 2 - 4, 7, 8, h - 14);
  });
  sheet.add('plate', 150, 40, (g, w, h) => {
    g.fillStyle = '#fbf6ea';
    g.fillRect(0, 0, w, h);
    lettering(g, 'RALLY', w / 2, h / 2 + 1, w - 22, h * 0.78, INKY, { font: 'Saira, sans-serif', weight: 800, track: 2 });
  });
  return sheet;
}
/** The number on its round paper label. */
function number(n) {
  const a = toyAtlas();
  const key = `n${n}`;
  if (a.map.has(key)) return a.get(key);
  const r = a.add(key, 78, 78, (g, w) => {
    g.fillStyle = '#fbf6ea';
    g.fillRect(0, 0, w, w);
    g.strokeStyle = INKY;
    g.lineWidth = 3.4;
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2 - 6, 0, TAU);
    g.stroke();
    g.fillStyle = INKY;
    g.font = `italic 800 ${String(n).length > 1 ? 43 : 52}px Saira, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), w / 2 - 1.5, w / 2 + 4);
  });
  if (a.tex) a.tex.needsUpdate = true;
  return r;
}

let material = null;
/**
 * What the toys are made of outside Model Town (whose scenes light them with their own lamp, and
 * look for userData.toy to do so): the same paint, wood and brass, in ordinary light.
 */
export function toyMaterial() {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({ vertexColors: true, map: toyAtlas().texture(), roughness: 0.62 });
  material.userData.toy = true;
  material.onBeforeCompile = (s) => {
    s.uniforms.uDetail = { value: detailTexture() };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aux;\nvarying vec4 vAux;\nvarying vec3 vOP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux = aux;\nvOP = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vAux;\nvarying vec3 vOP;\nuniform sampler2D uDetail;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float kind = floor(vAux.w * 15.0 + 0.5);
        diffuseColor.rgb *= 0.5 + 0.5 * vAux.x;
        // (pale paint would glow in those worlds: keep it just under white)
        float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        if (lum > 0.5) diffuseColor.rgb *= (0.5 + (lum - 0.5) * 0.3) / lum;
        if (kind == 2.0) diffuseColor.rgb *= 0.86 + 0.24 * texture2D(uDetail, vec2(vOP.z * 0.11 + vOP.x * 0.05, vOP.y * 0.9 + vOP.x * 0.4)).a;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, vAux.z);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (kind == 6.0) metalnessFactor = 0.75;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vAux.y;');
  };
  material.customProgramCacheKey = () => 'toy';
  return material;
}

// ==================================================================== the workbench
/** Paint: very dark colours are lifted a little, so that the shape still shows. */
function paint(hex) {
  const c = new THREE.Color(hex);
  const o = {};
  c.getHSL(o);
  if (o.l < 0.19) c.setHSL(o.h, o.s * 0.9, 0.19);
  return `#${c.getHexString()}`;
}

/** Points round a corner: [[a, b, radius], ...] with the corners rounded off; { arc } entries are kept as they are. */
function rounded(points) {
  const P = points.filter((p) => !p.arc);
  const out = [];
  points.forEach((p) => {
    if (p.arc) {
      const [a, b, R, from, to, n = 10] = p.arc;
      for (let i = 0; i <= n; i++) {
        const t = from + ((to - from) * i) / n;
        out.push([a + Math.cos(t) * R, b + Math.sin(t) * R]);
      }
      return;
    }
    const r = p[2] || 0;
    if (!r) return out.push([p[0], p[1]]);
    const i = P.indexOf(p);
    const [a, b] = [P[(i + P.length - 1) % P.length], P[(i + 1) % P.length]];
    const [ux, uy] = [a[0] - p[0], a[1] - p[1]];
    const [vx, vy] = [b[0] - p[0], b[1] - p[1]];
    const [lu, lv] = [Math.hypot(ux, uy), Math.hypot(vx, vy)];
    const half = Math.acos(clamp((ux * vx + uy * vy) / (lu * lv), -1, 1)) / 2;
    const t = Math.min(r / Math.tan(half), lu * 0.499, lv * 0.499);
    const R = t * Math.tan(half);
    const s = [p[0] + (ux / lu) * t, p[1] + (uy / lu) * t];
    const e = [p[0] + (vx / lv) * t, p[1] + (vy / lv) * t];
    const bis = [ux / lu + vx / lv, uy / lu + vy / lv];
    const bl = Math.hypot(...bis) || 1;
    const c = [p[0] + ((bis[0] / bl) * R) / Math.sin(half), p[1] + ((bis[1] / bl) * R) / Math.sin(half)];
    const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]);
    let da = Math.atan2(e[1] - c[1], e[0] - c[0]) - a0;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    const n = Math.max(2, Math.round(Math.abs(da) / 0.3));
    for (let k = 0; k <= n; k++) out.push([c[0] + Math.cos(a0 + (da * k) / n) * R, c[1] + Math.sin(a0 + (da * k) / n) * R]);
  });
  return out;
}

export class ToyKit extends SetKit {
  /** Vertices with their normals and shades, as a face that looks the way the normals do. */
  facet(P, N, S) {
    const p = this.p;
    const id = P.map((q, i) => p.vert(...q, ...N[i], undefined, undefined, S ? S[i] : 1));
    const [a, b, c] = P;
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const right = nx * N[0][0] + ny * N[0][1] + nz * N[0][2] >= 0;
    for (let i = 1; i < id.length - 1; i++) p.tri(id[0], id[right ? i : i + 1], id[right ? i + 1 : i]);
  }
  /**
   * A piece sawn out of a board: the outline of its side ([[z, y, corner radius], ...], counter-
   * clockwise with z to the right), w wide across x, its edges rounded over by r. holes are sawn
   * right through, and show the bare wood. lean(y): how much narrower it is up there.
   */
  carve(outline, w, color, { r = 0.05, holes = [], raw = RAW, gloss = 0.72, kind = 0, lean = null, foot = 0.62, footH = 0.2, steps = 3 } = {}) {
    const p = this.p;
    const line = rounded(outline).filter((q, i, a) => {
      const b = a[(i + 1) % a.length];
      return Math.hypot(q[0] - b[0], q[1] - b[1]) > 1e-4;
    });
    const n = line.length;
    const y0 = Math.min(...line.map((q) => q[1]));
    const sh = (y) => mix(foot, 1, smooth(y0, y0 + footH, y));
    const nar = lean || (() => 1);
    // the way every edge faces, and how every corner moves inwards
    const edge = line.map((q, i) => {
      const b = line[(i + 1) % n];
      const l = Math.hypot(b[0] - q[0], b[1] - q[1]);
      return [(b[1] - q[1]) / l, -(b[0] - q[0]) / l, l];
    });
    const miter = line.map((_, i) => {
      const [a, b] = [edge[(i + n - 1) % n], edge[i]];
      const k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
      return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
    });
    const soft = (i, e) => {
      const o = edge[(e + (i === e ? n - 1 : 1)) % n];
      const m = edge[e];
      if (m[0] * o[0] + m[1] * o[1] < 0.62) return m;
      const v = [m[0] * m[2] + o[0] * o[2], m[1] * m[2] + o[1] * o[2]];
      const l = Math.hypot(...v);
      return [v[0] / l, v[1] / l];
    };
    const ring = Array.from({ length: steps + 1 }, (_, k) => {
      const t = (k / steps) * (Math.PI / 2);
      return { inset: r * (1 - Math.cos(t)), x: w / 2 - r + r * Math.sin(t), c: Math.cos(t), s: Math.sin(t) };
    });
    const at = (i, k, side) => {
      const y = line[i][1] - miter[i][1] * ring[k].inset;
      return [side * ring[k].x * nar(y), y, line[i][0] - miter[i][0] * ring[k].inset];
    };
    p.ink(color, { gloss, kind });
    for (let e = 0; e < n; e++) {
      const f = (e + 1) % n;
      const [na, nb] = [soft(e, e), soft(f, e)];
      const S = [sh(line[e][1]), sh(line[f][1])];
      this.facet([at(e, 0, -1), at(f, 0, -1), at(f, 0, 1), at(e, 0, 1)], [[0, na[1], na[0]], [0, nb[1], nb[0]], [0, nb[1], nb[0]], [0, na[1], na[0]]], [S[0], S[1], S[1], S[0]]);
      for (const side of [-1, 1])
        for (let k = 0; k < steps; k++) {
          const [a, b] = [ring[k], ring[k + 1]];
          this.facet(
            [at(e, k, side), at(f, k, side), at(f, k + 1, side), at(e, k + 1, side)],
            [[side * a.s, na[1] * a.c, na[0] * a.c], [side * a.s, nb[1] * a.c, nb[0] * a.c], [side * b.s, nb[1] * b.c, nb[0] * b.c], [side * b.s, na[1] * b.c, na[0] * b.c]],
            [S[0], S[1], S[1], S[0]],
          );
        }
    }
    // the flat sides
    const cuts = holes.map((h) => rounded(h));
    const inner = line.map((_, i) => at(i, steps, 1));
    const contour = inner.map((q) => new THREE.Vector2(q[2], q[1]));
    const inside = cuts.map((h) => h.map((q) => new THREE.Vector2(q[0], q[1])));
    const tris = THREE.ShapeUtils.triangulateShape(contour, inside);
    const all = [...contour, ...inside.flat()];
    for (const side of [-1, 1]) {
      const i0 = p.c.n;
      for (const q of all) p.vert(side * (w / 2) * nar(q.y), q.y, q.x, side, 0, 0, undefined, undefined, sh(q.y));
      for (const [a, b, c] of tris) {
        const cross = (all[b].x - all[a].x) * (all[c].y - all[a].y) - (all[b].y - all[a].y) * (all[c].x - all[a].x);
        // (z to the right, y up: seen from -x it is the mirror image)
        if (cross > 0 === side < 0) p.tri(i0 + a, i0 + b, i0 + c);
        else p.tri(i0 + a, i0 + c, i0 + b);
      }
    }
    p.ink(raw, { kind: KIND.wood, gloss: 0.12 });
    for (const h of cuts) {
      const mid = h.reduce((s, q) => [s[0] + q[0] / h.length, s[1] + q[1] / h.length], [0, 0]);
      h.forEach((q, i) => {
        const b = h[(i + 1) % h.length];
        const l = Math.hypot(b[0] - q[0], b[1] - q[1]);
        if (l < 1e-5) return;
        let nn = [-(b[1] - q[1]) / l, (b[0] - q[0]) / l];
        if ((mid[0] - q[0]) * nn[0] + (mid[1] - q[1]) * nn[1] < 0) nn = [-nn[0], -nn[1]];
        const N = [0, nn[1], nn[0]];
        for (const side of [-1, 1])
          this.facet([[side * (w / 2) * nar(q[1]), q[1], q[0]], [side * (w / 2) * nar(b[1]), b[1], b[0]], [0, b[1], b[0]], [0, q[1], q[0]]], [N, N, N, N], [1, 1, 0.42, 0.42]);
      });
    }
    return this;
  }
  /**
   * A piece shaped along z like a boat: stations [z, half width, bottom, top, squareness].
   * from/to: only that part of it; u: only that part of the way round (0.25 is on top); lift: a coat of paint on top of it.
   */
  loft(stations, color, { seg = 22, n = 22, gloss = 0.72, kind = 0, from = 0, to = 1, u = null, lift = 0, foot = 0.6, skew = 0 } = {}) {
    const S = [...stations].sort((a, b) => a[0] - b[0]);
    const zs = S.map((s) => s[0]);
    const get = (z, k) => {
      let i = 0;
      while (i < S.length - 2 && z > zs[i + 1]) i++;
      const [a, b, c, d] = [S[Math.max(0, i - 1)], S[i], S[i + 1], S[Math.min(S.length - 1, i + 2)]];
      const t = clamp((z - b[0]) / (c[0] - b[0]));
      const v = (s) => s[k] ?? 2.4;
      const m1 = ((v(c) - v(a)) / (c[0] - a[0] || 1)) * (c[0] - b[0]);
      const m2 = ((v(d) - v(b)) / (d[0] - b[0] || 1)) * (c[0] - b[0]);
      const h = (2 * t ** 3 - 3 * t ** 2 + 1) * v(b) + (t ** 3 - 2 * t ** 2 + t) * m1 + (3 * t ** 2 - 2 * t ** 3) * v(c) + (t ** 3 - t ** 2) * m2;
      return clamp(h, Math.min(v(b), v(c)), Math.max(v(b), v(c)));
    };
    const [z0, z1] = [zs[0], zs.at(-1)];
    const [a0, a1] = [z0 + (z1 - z0) * from, z0 + (z1 - z0) * to];
    // the rows lie closer where it turns in at the ends
    const V = [...new Set([...zs.filter((z) => z > a0 && z < a1), ...Array.from({ length: n + 1 }, (_, i) => mix(a0, a1, i / n))].map((z) => +((z - a0) / (a1 - a0)).toFixed(4)))].sort((a, b) => a - b);
    const U = u ? Array.from({ length: 7 }, (_, i) => mix(u[0], u[1], i / 6)) : Array.from({ length: seg + 1 }, (_, i) => i / seg);
    const lowest = Math.min(...S.map((s) => s[2]));
    this.p.ink(color, { gloss, kind }).sheet(U, V, (uu, v) => {
      let z = mix(a0, a1, v);
      if (skew) z = clamp(z - Math.abs(uu - 0.25) * skew, z0, z1);
      const e = 2 / get(z, 4);
      const [c, s] = [Math.cos(uu * TAU), Math.sin(uu * TAU)];
      const hh = (get(z, 3) - get(z, 2)) / 2;
      return [(get(z, 1) + lift) * Math.sign(c) * Math.abs(c) ** e, get(z, 2) + hh + (hh + lift) * Math.sign(s) * Math.abs(s) ** e, z];
    }, { closed: !u, shade: (uu, v) => mix(foot, 1, smooth(-0.9, 0.1, Math.sin(uu * TAU))) * (get(mix(a0, a1, v), 2) > lowest + 0.3 ? 1 : 1) });
    return this;
  }
  /** A thin board standing on its edge, its side the outline [[z, y, radius], ...]. */
  ply(outline, t, color, o = {}) {
    return this.carve(outline, t, color, { r: Math.min(0.01, t * 0.4), steps: 1, foot: 0.85, ...o });
  }
  /** A thin board lying flat: [[x, z, radius], ...]. Its sawn edge shows the veneers. */
  shelf(outline, y, t, color, { gloss = 0.66 } = {}) {
    return this.cut(rounded(outline), y, t, color, { edge: RAW, edgeKind: KIND.wood, kind: 0, gloss, bottom: true, foot: 0.8 });
  }
  /** The number, on a paper label of radius r facing local +z. */
  roundel(n, r) {
    this.p.ink('#ffffff', { gloss: 0.25 }).disc(r, 26, { up: false, z: 0.004, uv: number(n) });
    this.p.ink('#d8cdb6').sheet(26, [0, 1], (u, v) => [Math.cos(u * TAU) * r, Math.sin(u * TAU) * r, v ? 0.004 : -0.012], { closed: true, flip: true });
  }
  /** Where a label sits: facing the way (nx, ny, nz) says. */
  stick(x, y, z, { ry = 0, rx = 0 }, fn) {
    this.p.at(x, y, z, { ry, rx }, fn);
  }
  /** A wheel round the x axis: painted tyre, wooden disc with holes drilled in it, brass cap. */
  wheel(r, w, { ring = null, face = RAW, tyre = TYRE, wall = null, holes = 5, rim = 0.64 } = {}) {
    const { p } = this;
    const h = w / 2;
    const c = Math.min(0.055, w * 0.24);
    p.at(0, 0, 0, { rz: -Math.PI / 2 }, () => {
      this.turned([[r * rim, -h], [r - c, -h], [r - c * 0.29, -h + c * 0.29], [r, -h + c], [r, h - c], [r - c * 0.29, h - c * 0.29], [r - c, h], [r * rim, h]], tyre, { seg: 30, gloss: 0.42, crease: 0.9 });
      for (const s of [0, Math.PI]) p.at(0, 0, 0, { rx: s }, () => {
        const y = h - 0.03;
        if (wall) this.turned([[r * 0.88, h + 0.002], [r * (rim + 0.01), h + 0.002]], wall, { seg: 30, gloss: 0.4 });
        if (ring) this.turned([[r * 0.86, h + 0.003], [r * 0.74, h + 0.003]], ring, { seg: 30, gloss: 0.4 });
        this.turned([[r * rim, h], [r * rim, y]], face, { seg: 30, kind: face === RAW ? KIND.wood : 0, shade: () => 0.6 });
        p.ink(face, face === RAW ? { kind: KIND.wood, gloss: 0.3 } : { gloss: 0.7 }).disc(r * rim, 30, { y });
        for (let k = 0; k < holes; k++) {
          const a = (k / holes) * TAU;
          p.ink('#3b2920').at(Math.cos(a) * r * 0.42, 0, Math.sin(a) * r * 0.42, 0, (q) => q.disc(r * 0.095, 10, { y: y + 0.003 }));
        }
        this.turned([[r * 0.22, y], [r * 0.22, y + 0.02], [r * 0.15, y + 0.045], [0, y + 0.055]], BRASS, { seg: 14, kind: KIND.metal, gloss: 0.75, crease: 9 });
      });
    });
  }
  /** A lamp: brass ring and a glass of cream paint, facing +z. */
  headlamp(x, y, z, r) {
    this.p.at(x, y, z, { rx: Math.PI / 2 }, () => {
      this.turned([[r, -0.03], [r * 1.06, 0.02], [r, 0.045], [r * 0.82, 0.045]], BRASS, { seg: 20, kind: KIND.metal, gloss: 0.75, crease: 9 });
      this.turned([[r * 0.84, 0.035], [r * 0.6, 0.055], [0, 0.066]], '#fff2cf', { seg: 18, gloss: 0.7, glow: 0.35, crease: 9 });
    });
  }
  /** A peg doll's head at the origin, looking towards +z, r its radius. */
  head(r, skin, helmet, { full = false, stripe = CARD } = {}) {
    const { p } = this;
    const on = (lat, lon, k = 1) => [Math.sin(lon) * Math.cos(lat) * r * k, Math.sin(lat) * r * k, Math.cos(lon) * Math.cos(lat) * r * k];
    if (full) {
      this.orb(0, 0, 0, r * 1.06, helmet, { gloss: 0.8, seg: 18 });
      p.ink(INKY, { gloss: 0.95 }).sheet(12, 4, (u, v) => on(mix(-0.2, 0.3, v), mix(-1.05, 1.05, u), 1.085));
      p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).tube(Array.from({ length: 13 }, (_, i) => on(0.33, mix(-1.15, 1.15, i / 12), 1.08)), r * 0.035, 5);
    } else {
      this.orb(0, 0, 0, r, skin, { gloss: 0.35, seg: 16 });
      for (const s of [-1, 1]) {
        this.orb(...on(0.02, s * 0.36, 0.985), r * 0.085, INKY, { gloss: 0.9, seg: 7 });
        p.at(...on(-0.24, s * 0.66, 1.004), { ry: s * 0.66, rx: 0.24 }, (q) => q.ink('#d9785f').disc(r * 0.15, 10, { up: false }));
      }
      this.orb(...on(-0.12, 0, 1.02), r * 0.09, skin, { gloss: 0.35, seg: 7 });
      p.ink('#7a3a2c').tube(Array.from({ length: 7 }, (_, i) => on(-0.42 - 0.1 * Math.cos((i / 6 - 0.5) * Math.PI), mix(-0.3, 0.3, i / 6), 1.0)), r * 0.03, 4);
      // the helmet sits on top, tipped back a little
      p.at(0, r * 0.08, -r * 0.04, { rx: -0.16 }, () => {
        this.turned([[r * 1.07, r * 0.12], [r * 1.12, r * 0.2], [r * 1.07, r * 0.48], [r * 0.82, r * 0.83], [r * 0.42, r * 1.06], [0, r * 1.13]], helmet, { seg: 20, gloss: 0.8, crease: 9 });
        this.turned([[r * 0.9, r * 0.1], [r * 1.07, r * 0.12]], INKY, { seg: 20 });
      });
    }
    // a stripe over the top
    p.at(0, full ? 0 : r * 0.08, full ? 0 : -r * 0.04, { rx: full ? 0 : -0.16 }, () => {
      const R = full ? r * 1.072 : r * 1.14;
      p.ink(stripe, { gloss: 0.7 }).sheet([-1, 1], 14, (u, v) => {
        const a = mix(full ? 0.42 : 0.24, full ? 2.9 : 2.8, v);
        return [u * r * 0.15, Math.sin(a) * R, Math.cos(a) * R];
      }, { flip: true });
    });
  }
}

let bench = null;
/** Draw a part, as geometry. */
function make(draw) {
  if (!bench) {
    const atlas = toyAtlas();
    bench = new ToyKit({ pen: new Pen(), atlas, plan: { Y: () => 0, river: { water: 0, w: 4, z: () => 0 } }, colors: C });
  }
  const p = new Pen();
  p.white = bench.atlas.white;
  bench.on(p, () => draw(bench, p));
  return p.geometry('main');
}
const made = new Map();
/** The same, kept for the next vehicle that has the same part. */
function part(key, draw) {
  let g = made.get(key);
  if (g) made.delete(key);
  else g = make(draw);
  made.set(key, g); // the newest last
  if (made.size > 90) made.delete(made.keys().next().value);
  return g;
}
function mesh(geometry, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, toyMaterial());
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
/** A wheel in its place: in a group that steers, if it does. */
function mount(body, geometry, x, y, z) {
  const steer = new THREE.Group();
  steer.position.set(x, y, z);
  body.add(steer);
  return { steer, spin: mesh(geometry, steer) };
}
const looks = (car) => [car.type, car.primary, car.accent, car.livery, car.number, car.helmet].join('|');
const skinOf = (car) => C.skin[(Number(car.number) || 0) % C.skin.length];

// ==================================================================== formula car
const TUB = [[1.77, 0.03, 0.235, 0.275, 2], [1.73, 0.075, 0.19, 0.32, 2.1], [1.5, 0.115, 0.165, 0.365, 2.4], [1.05, 0.165, 0.15, 0.435, 2.7], [0.6, 0.225, 0.14, 0.52, 2.9], [0.25, 0.265, 0.14, 0.575, 3], [-0.2, 0.27, 0.14, 0.595, 3], [-0.6, 0.235, 0.15, 0.55, 2.8], [-1.0, 0.15, 0.18, 0.45, 2.5], [-1.21, 0.085, 0.22, 0.38, 2.2], [-1.26, 0.03, 0.27, 0.33, 2]];
const COVER = [[0.02, 0.07, 0.6, 0.85, 3], [-0.02, 0.092, 0.55, 0.885, 3], [-0.3, 0.1, 0.5, 0.855, 2.8], [-0.7, 0.078, 0.44, 0.71, 2.6], [-1.05, 0.045, 0.38, 0.54, 2.4], [-1.16, 0.015, 0.42, 0.47, 2]];
const POD = [[0.37, 0.1, 0.21, 0.43, 3.4], [0.33, 0.14, 0.18, 0.475, 3.6], [-0.05, 0.16, 0.16, 0.495, 3.6], [-0.45, 0.13, 0.17, 0.44, 3.2], [-0.8, 0.05, 0.2, 0.34, 2.6], [-0.86, 0.015, 0.25, 0.29, 2]];

function drawFormula(K, p, car) {
  const P = paint(car.primary);
  const A = paint(car.accent);
  const L = car.livery;
  // the plank it stands on
  K.shelf([[-0.2, 1.0, 0.06], [0.2, 1.0, 0.06], [0.26, 0.45], [0.55, 0.36, 0.06], [0.55, -0.62, 0.1], [0.3, -1.16, 0.06], [-0.3, -1.16, 0.06], [-0.55, -0.62, 0.1], [-0.55, 0.36, 0.06], [-0.26, 0.45]], 0.115, 0.045, RAW);
  K.loft(TUB, P);
  for (const s of [-1, 1]) p.at(s * 0.4, 0, 0, 0, () => {
    K.loft(POD, L === 'split' ? A : P, { seg: 18, n: 14 });
    p.ink(INKY).disc(0.072, 16, { up: false, y: 0.33, z: 0.373, sz: 1.05 });
  });
  K.loft(COVER, P, { seg: 18, n: 16, foot: 0.9 });
  p.ink(INKY).disc(0.052, 14, { up: false, y: 0.76, z: 0.0235, sz: 1.45 });
  if (L === 'split') K.loft(TUB, A, { lift: 0.004, from: 0.7, n: 12 });
  if (L === 'stripe') {
    for (const s of [-1, 1]) K.loft(TUB, A, { lift: 0.005, from: 0.57, to: 0.965, u: [0.25 + s * 0.036 - 0.022, 0.25 + s * 0.036 + 0.022], foot: 1 });
    K.loft(COVER, A, { lift: 0.005, from: 0.08, to: 0.95, u: [0.215, 0.285], foot: 1 });
  }
  if (L === 'arrow') for (const f of [0.86, 0.79, 0.93]) K.loft(TUB, A, { lift: 0.005, from: f - 0.022, to: f + 0.012, u: [0.1, 0.4], skew: 1.1, n: 3, foot: 1 });
  K.ply([[-0.34, 0.84], [-1.13, 0.5], [-1.15, 0.74, 0.05], [-0.72, 0.93, 0.1]], 0.03, L === 'arrow' || L === 'stripe' ? A : P);

  // the driver, in a padded cockpit
  p.ink(INKY).at(0, 0.578, 0.17, { rx: -0.04 }, (q) => q.disc(0.175, 22, { sz: 1.42 }));
  p.ink(LEATHER, { gloss: 0.4 }).tube(Array.from({ length: 22 }, (_, i) => [Math.cos((i / 22) * TAU) * 0.18, 0.585 - Math.sin((i / 22) * TAU) * 0.012, 0.17 + Math.sin((i / 22) * TAU) * 0.255]), 0.027, 7, { closed: true });
  p.at(0, 0, 0.1, 0, () => K.turned([[0.16, 0.5], [0.155, 0.6], [0.09, 0.66]], A, { seg: 16, gloss: 0.4, crease: 9 }));
  p.at(0, 0.735, 0.12, 0, () => K.head(0.135, skinOf(car), paint(car.helmet), { full: true, stripe: A }));
  p.ink(BRASS, { kind: KIND.metal, gloss: 0.78 });
  p.tube([[-0.19, 0.58, -0.06], [-0.205, 0.72, 0.06], [-0.17, 0.785, 0.24], [-0.09, 0.8, 0.36], [0, 0.803, 0.39], [0.09, 0.8, 0.36], [0.17, 0.785, 0.24], [0.205, 0.72, 0.06], [0.19, 0.58, -0.06]], 0.017, 7);
  p.tube([[0, 0.8, 0.39], [0, 0.7, 0.455], [0, 0.53, 0.5]], 0.015, 6);
  for (const s of [-1, 1]) {
    p.ink(BRASS, { kind: KIND.metal, gloss: 0.78 }).tube([[s * 0.2, 0.52, 0.52], [s * 0.33, 0.61, 0.5]], 0.009, 4);
    K.orb(s * 0.35, 0.625, 0.49, 0.045, A, { gloss: 0.7, seg: 10, sy: 0.8 });
  }

  // wings of plywood
  K.shelf([[-0.65, 1.38, 0.03], [-0.1, 1.44], [0.1, 1.44], [0.65, 1.38, 0.03], [0.65, 1.62, 0.05], [0.16, 1.76, 0.06], [-0.16, 1.76, 0.06], [-0.65, 1.62, 0.05]], 0.1, 0.034, A);
  for (const s of [-1, 1]) {
    p.at(s * 0.4, 0.17, 1.4, { rx: 0.32 }, () => K.shelf([[-0.24, -0.085, 0.02], [0.24, -0.085, 0.02], [0.24, 0.085, 0.02], [-0.24, 0.085, 0.02]], 0, 0.026, A));
    p.at(s * 0.655, 0, 0, 0, () => K.ply([[1.26, 0.075, 0.03], [1.68, 0.075, 0.04], [1.6, 0.27, 0.05], [1.26, 0.3, 0.05]], 0.032, P));
  }
  p.at(0, 0.955, -1.13, { rx: 0.1 }, () => K.shelf([[-0.5, -0.15], [0.5, -0.15], [0.5, 0.15], [-0.5, 0.15]], 0, 0.042, A));
  p.at(0, 0.835, -1.21, { rx: 0.2 }, () => K.shelf([[-0.5, -0.08], [0.5, -0.08], [0.5, 0.08], [-0.5, 0.08]], 0, 0.034, A));
  for (const s of [-1, 1]) {
    p.at(s * 0.505, 0, 0, 0, () => K.ply([[-1.36, 0.66, 0.05], [-1.02, 0.62, 0.08], [-0.92, 1.03, 0.05], [-1.36, 1.05, 0.05]], 0.034, L === 'split' ? P : A));
    K.rod([s * 0.06, 0.4, -1.02], [s * 0.06, 0.96, -1.13], 0.02, BRASS, { seg: 7, kind: KIND.metal, gloss: 0.7 });
  }
  K.orb(0, 0.3, -1.265, 0.04, '#d8202c', { gloss: 0.8, glow: 0.4, seg: 10 });

  // axles of dowel, stays of brass wire
  for (const [z, y, x] of [[1.0, 0.27, 0.56], [-0.85, 0.32, 0.54]]) {
    K.rod([-x, y, z], [x, y, z], 0.03, RAW, { seg: 9, kind: KIND.wood });
    for (const s of [-1, 1]) for (const d of [-0.2, 0.16]) K.rod([s * 0.16, y + 0.08, z + d], [s * (x - 0.05), y + 0.02, z + d * 0.1], 0.011, BRASS, { seg: 5, kind: KIND.metal, gloss: 0.7 });
  }

  // paper numbers
  K.stick(0, 0.462, 0.93, { rx: -Math.PI / 2 + 0.19 }, () => K.roundel(car.number, 0.125));
  for (const s of [-1, 1]) K.stick(s * 0.103, 0.68, -0.36, { ry: (s * Math.PI) / 2, rx: -0.05 }, () => K.roundel(car.number, 0.13));
}

function buildFormula(car, body) {
  mesh(part(`body|${looks(car)}`, (K, p) => drawFormula(K, p, car)), body);
  const ring = tyreHex(car.tyre);
  const front = part(`wheel|f|${ring}`, (K) => K.wheel(0.27, 0.26, { ring }));
  const rear = part(`wheel|r|${ring}`, (K) => K.wheel(0.32, 0.36, { ring }));
  const wheels = [[-0.66, 1.0, 0.27], [0.66, 1.0, 0.27], [-0.68, -0.85, 0.32], [0.68, -0.85, 0.32]].map(([x, z, r]) => ({ ...mount(body, z > 0 ? front : rear, x, r, z), r }));
  return { wheels: wheels.map(({ spin, r }) => ({ spin, r })), front: wheels.slice(0, 2).map((w) => w.steer) };
}

// ==================================================================== camper van
function suitcase(K, p, w, h, d, color, strap) {
  K.block(w, h, d, color, { bevel: 0.03, gloss: 0.3 });
  for (const s of [-1, 1]) p.ink(strap, { gloss: 0.3 }).box(w * 0.1, h + 0.012, d + 0.012, { x: s * w * 0.27, y: -0.006 });
  K.orb(0, h * 0.62, d / 2 + 0.008, 0.02, BRASS, { kind: KIND.metal, gloss: 0.8, seg: 7 });
}
/** Peg dolls behind the windows. */
function passenger(K, p, x, y, z, s, o) {
  K.person({ x, y, z, ry: 0, s, lod: 2, still: true, hue: 0, ...o });
}

function drawVan(K, p, car) {
  const P = paint(car.primary);
  const A = paint(car.accent);
  const lv = car.livery;
  const [belt, top, W] = [0.98, 1.8, 1.5];
  const up = lv === 'solid' ? P : A;
  const lean = (y) => 1 - 0.075 * smooth(belt, top, y);
  const sideX = (y) => (W / 2) * lean(y);
  K.carve([[-1.5, 0.3, 0.12], { arc: [-1.0, 0.33, 0.4, Math.PI + 0.075, -0.075, 14] }, { arc: [0.98, 0.33, 0.4, Math.PI + 0.075, -0.075, 14] }, [1.52, 0.3, 0.16], [1.5, belt + 0.02], [-1.5, belt + 0.02]], W, P, { r: 0.09 });
  const win = (a, b, o = 0) => [[a, 1.15, 0.06], [b, 1.15, 0.06], [b - o, 1.57, 0.08], [a, 1.57, 0.08]];
  K.carve([[-1.5, belt], [1.5, belt], [1.34, top, 0.34], [-1.42, top, 0.28]], W, up, { r: 0.1, lean, foot: 0.95, holes: [win(0.72, 1.23, 0.07), win(0.12, 0.6), win(-0.48, 0), win(-1.12, -0.6)] });
  // moulding at the belt, and what is inside
  K.carve([[-1.52, belt - 0.018], [1.52, belt - 0.018], [1.52, belt + 0.022], [-1.52, belt + 0.022]], W + 0.03, CARD, { r: 0.016, steps: 2, gloss: 0.6, foot: 1 });
  passenger(K, p, 0.36, 0.42, 0.95, 0.86, { hue: car.number, coat: '#2f6f86', hat: C.brand });
  passenger(K, p, -0.36, 0.42, 0.95, 0.86, { hue: car.number + 1, coat: '#c9762f', hat: '#e6b04e' });
  passenger(K, p, 0.38, 0.52, 0.34, 0.74, { hue: car.number + 2, coat: '#7a4a86', hat: '#4f8a5f' });
  // curtains at the back
  for (const s of [-1, 1]) for (const [a, b] of [[-0.48, 0], [-1.12, -0.6]]) for (const [m, dir] of [[a, 1], [b, -1]])
    p.ink('#b8463c', { kind: CRAFT.cloth }).sheet(8, [0, 1], (u, v) => [s * (sideX(1.4) - 0.05 + Math.sin(u * 15) * 0.012), 1.57 - v * (0.4 + 0.02 * Math.sin(u * 9)), m + dir * u * 0.17 * (1 - 0.25 * Math.sin(v * Math.PI))], { flip: s * dir > 0 });

  // the face
  const z = 1.512;
  if (lv === 'split' || lv === 'surf') p.ink(A, { gloss: 0.72 }).poly([[-0.1, 0.52], [0.1, 0.52], [0.64, 0.94], [-0.64, 0.94]], z);
  if (lv === 'stripe') {
    p.ink(A, { gloss: 0.72 }).picture(0, 0.72, z, W - 0.2, 0.13, null);
    for (const s of [-1, 1]) p.at(s * (W / 2 + 0.003), 0, 0, (s * Math.PI) / 2, () => p.picture(0, 0.72, 0, 2.84, 0.13, null));
  }
  for (const s of [-1, 1]) {
    K.headlamp(s * 0.51, 0.76, z - 0.01, 0.13);
    K.orb(s * 0.6, 0.53, z, 0.04, '#e8872a', { gloss: 0.8, glow: 0.2, seg: 9 });
    K.orb(s * 0.58, 0.68, -1.505, 0.06, '#d8202c', { gloss: 0.8, glow: 0.3, seg: 10, sy: 1.3 });
    p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).tube([[s * 0.7, 1.1, 1.38], [s * 0.81, 1.15, 1.42], [s * 0.82, 1.22, 1.42]], 0.011, 5);
    p.at(s * 0.82, 1.24, 1.42, { rx: Math.PI / 2 }, () => K.turned([[0, -0.012], [0.05, -0.012], [0.056, 0], [0.05, 0.02], [0, 0.03]], BRASS, { seg: 14, kind: KIND.metal, gloss: 0.7 }));
    // doors
    for (const zz of [0.66, 0.06]) p.ink(new THREE.Color(P).multiplyScalar(0.5).toArray()).at(s * (W / 2 + 0.002), 0, zz, (s * Math.PI) / 2, (q) => q.picture(0, 0.66, 0, 0.012, 0.5, null));
    K.rod([s * (W / 2 + 0.012), 0.86, 0.54], [s * (W / 2 + 0.012), 0.86, 0.42], 0.013, BRASS, { seg: 5, kind: KIND.metal, gloss: 0.7 });
  }
  p.ink('#ffffff', { gloss: 0.8 }).at(0, 1.355, 1.428, { rx: -0.194 }, (q) => q.picture(0, 0, 0.004, 1.18, 0.45, toyAtlas().get('screen2')));
  p.ink('#ffffff', { gloss: 0.8 }).at(0, 1.37, -1.464, { ry: Math.PI, rx: -0.097 }, (q) => q.picture(0, 0, 0.004, 0.92, 0.32, toyAtlas().get('rear')));
  for (const [zz, s] of [[1.57, 1], [-1.57, -1]]) {
    p.at(0, 0.29, zz, 0, () => K.block(W + 0.08, 0.13, 0.11, CARD, { bevel: 0.045, gloss: 0.62 }));
    p.ink('#ffffff', { gloss: 0.4 }).at(0, 0.36, zz + s * 0.057, s > 0 ? 0 : Math.PI, (q) => q.picture(0, 0, 0, 0.36, 0.096, toyAtlas().get('plate')));
  }
  K.stick(0, 0.72, z + 0.004, {}, () => K.roundel(car.number, 0.165));
  for (const s of [-1, 1]) K.stick(s * (W / 2 + 0.006), 0.67, 0.36, { ry: (s * Math.PI) / 2 }, () => K.roundel(car.number, 0.2));
  // axles
  for (const zz of [0.98, -1.0]) K.rod([-0.6, 0.33, zz], [0.6, 0.33, zz], 0.045, RAW, { seg: 9, kind: KIND.wood });

  // a rack on the roof, and the holiday on top of it
  for (const s of [-1, 1]) {
    K.rod([s * 0.52, top + 0.07, 0.62], [s * 0.52, top + 0.07, -1.0], 0.02, BRASS, { seg: 6, kind: KIND.metal, gloss: 0.7 });
    for (const zz of [0.56, -0.2, -0.94]) K.rod([s * 0.52, top - 0.03, zz], [s * 0.52, top + 0.07, zz], 0.017, BRASS, { seg: 5, kind: KIND.metal, gloss: 0.7 });
  }
  for (let k = 0; k < 6; k++) K.block(1.12, 0.026, 0.1, RAW, { y: top + 0.075, z: 0.5 - k * 0.285, kind: KIND.wood, bevel: 0.008 });
  if (lv === 'surf') {
    const n = 26;
    const board = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      return [Math.cos(a) * 0.29 * (1 - 0.16 * Math.sin(a)), Math.sin(a) * 1.16 - 0.16];
    });
    K.cut(board, top + 0.115, 0.055, CARD, { edge: RAW, edgeKind: KIND.wood, gloss: 0.7, kind: 0 });
    K.cut(board.map(([x, zz]) => [x * 0.24, zz * 0.97]), top + 0.17, 0.004, P, { edge: P, gloss: 0.7, kind: 0 });
    for (const zz of [0.3, -0.62]) p.ink(LEATHER).box(0.66, 0.012, 0.05, { y: top + 0.172, z: zz });
  } else {
    p.at(-0.16, top + 0.1, 0.18, 0.06, () => suitcase(K, p, 0.62, 0.2, 0.42, '#a8683a', LEATHER));
    p.at(0.12, top + 0.1, -0.36, -0.08, () => suitcase(K, p, 0.7, 0.17, 0.46, '#4f7f86', C.gold));
    p.at(0, top + 0.19, -0.84, { rz: Math.PI / 2 }, () => p.at(0, -0.4, 0, 0, () => K.turned([[0, 0], [0.09, 0], [0.1, 0.03], [0.1, 0.77], [0.09, 0.8], [0, 0.8]], '#c94f3d', { seg: 16, kind: CRAFT.cloth, shade: () => 1 })));
  }
}

function buildVan(car, body) {
  mesh(part(`body|${looks(car)}`, (K, p) => drawVan(K, p, car)), body);
  const g = part(`wheel|van|${car.primary}`, (K) => K.wheel(0.33, 0.24, { wall: '#f4ead4', face: paint(car.primary), rim: 0.52, holes: 0 }));
  const wheels = [[-1, 0.98], [1, 0.98], [-1, -1.0], [1, -1.0]].map(([s, z]) => mount(body, g, s * 0.67, 0.33, z));
  return { wheels: wheels.map(({ spin }) => ({ spin, r: 0.33 })), front: wheels.slice(0, 2).map((w) => w.steer) };
}

// ==================================================================== classic estate
function drawEstate(K, p, car) {
  const P = paint(car.primary);
  const A = paint(car.accent);
  const W = 1.2;
  const plain = car.livery === 'plain';
  const lean = (y) => 1 - 0.17 * smooth(0.6, 1.0, y);
  K.carve([[-1.5, 0.17, 0.05], { arc: [-0.84, 0.202, 0.25, Math.PI + 0.13, -0.13, 11] }, { arc: [0.84, 0.202, 0.25, Math.PI + 0.13, -0.13, 11] }, [1.38, 0.17, 0.05], [1.4, 0.53, 0.07], [0.62, 0.605], [-1.5, 0.605, 0.02]], W, P, { r: 0.055 });
  const y0 = 0.665;
  const y1 = 0.915;
  K.carve([[-1.475, 0.59], [0.62, 0.59], [0.24, 1.005, 0.09], [-1.36, 1.02, 0.09]], W * 0.985, P, {
    r: 0.05, lean, foot: 1,
    holes: [[[-0.18, y0, 0.03], [0.43, y0, 0.02], [0.2, y1, 0.04], [-0.18, y1, 0.04]], [[-0.7, y0, 0.03], [-0.25, y0, 0.03], [-0.25, y1, 0.04], [-0.7, y1, 0.04]], [[-1.32, y0, 0.03], [-0.77, y0, 0.03], [-0.77, y1, 0.04], [-1.27, y1, 0.04]]],
  });
  passenger(K, p, 0.26, 0.19, 0.06, 0.55, { hue: car.number, coat: '#4f8a5f', hat: '#e6b04e' });
  if (!plain) passenger(K, p, -0.26, 0.19, 0.06, 0.55, { hue: car.number + 1, coat: '#a5222f', hat: '#2f6f86' });
  if (!plain) p.at(0.05, 0.665, -1.02, 0.2, () => suitcase(K, p, 0.42, 0.16, 0.26, '#a8683a', LEATHER));

  // trim along the sides, bumpers, the face
  for (const s of [-1, 1]) {
    p.at(s * (W / 2 + 0.004), 0, 0, 0, () => K.ply([[-1.47, 0.49], [1.36, 0.47], [1.36, 0.505], [-1.47, 0.525]], 0.022, A));
    K.headlamp(s * 0.43, 0.42, 1.385, 0.082);
    p.ink('#d8202c', { gloss: 0.8, glow: 0.25 }).box(0.075, 0.2, 0.02, { x: s * 0.53, y: 0.36, z: -1.505, bevel: 0.008 });
    p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 }).tube([[s * 0.58, 0.64, 0.42], [s * 0.67, 0.68, 0.44]], 0.01, 5);
    K.orb(s * 0.685, 0.7, 0.44, 0.036, A, { gloss: 0.7, seg: 9 });
    for (const zz of [-0.215, 0.46]) p.ink(new THREE.Color(P).multiplyScalar(0.5).toArray()).at(s * (W / 2 + 0.002), 0, zz, (s * Math.PI) / 2, (q) => q.picture(0, 0.4, 0, 0.01, 0.38, null));
    K.rod([s * (W / 2 + 0.012), 0.565, -0.1], [s * (W / 2 + 0.012), 0.565, -0.02], 0.011, BRASS, { seg: 5, kind: KIND.metal, gloss: 0.7 });
  }
  const print = (key, x, y, z, w, h, o = {}) => p.ink('#ffffff', { gloss: 0.75 }).at(x, y, z, o, (q) => q.picture(0, 0, 0.004, w, h, toyAtlas().get(key)));
  print('grille', 0, 0.42, 1.394, 0.62, 0.143, { rx: -0.05 });
  print('screen1', 0, 0.8, 0.431, 0.88, 0.41, { rx: -0.829 });
  print('rear', 0, 0.8, -1.417, 0.82, 0.287, { ry: Math.PI, rx: -0.267 });
  for (const [zz, s] of [[1.43, 1], [-1.54, -1]]) {
    p.at(0, 0.18, zz, 0, () => K.block(W + 0.05, 0.1, 0.08, TYRE, { bevel: 0.03, gloss: 0.5 }));
    p.ink(A, { gloss: 0.7 }).box(W + 0.055, 0.022, 0.085, { y: 0.225, z: zz });
    print('plate', 0, 0.3, zz - s * 0.03, 0.26, 0.07, { ry: s > 0 ? 0 : Math.PI });
  }
  for (const zz of [0.84, -0.84]) K.rod([-0.45, 0.202, zz], [0.45, 0.202, zz], 0.034, RAW, { seg: 8, kind: KIND.wood });

  // roof rails, and the luggage unless the stripes run there
  for (const s of [-1, 1]) {
    K.rod([s * 0.4, 1.075, 0.1], [s * 0.4, 1.075, -1.26], 0.016, A, { seg: 6, gloss: 0.6 });
    for (const zz of [0.05, -0.58, -1.2]) K.rod([s * 0.4, 1.0, zz], [s * 0.4, 1.075, zz], 0.013, BRASS, { seg: 5, kind: KIND.metal, gloss: 0.7 });
  }
  if (car.livery === 'stripe') {
    for (const s of [-1, 1]) {
      p.ink(A, { gloss: 0.72 });
      p.quad([s * 0.15 - 0.07, 0.541, 1.35], [s * 0.15 + 0.07, 0.541, 1.35], [s * 0.15 + 0.07, 0.609, 0.6], [s * 0.15 - 0.07, 0.609, 0.6]);
      p.quad([s * 0.15 - 0.07, 1.011, 0.17], [s * 0.15 + 0.07, 1.011, 0.17], [s * 0.15 + 0.07, 1.0225, -1.28], [s * 0.15 - 0.07, 1.0225, -1.28]);
    }
  } else if (!plain) {
    for (let k = 0; k < 4; k++) K.block(0.86, 0.02, 0.07, RAW, { y: 1.082, z: -0.05 - k * 0.36, kind: KIND.wood, bevel: 0.006 });
    p.at(-0.06, 1.1, -0.28, 0.05, () => suitcase(K, p, 0.5, 0.15, 0.34, '#4f7f86', C.gold));
    // skis, tied on
    for (const s of [0, 1]) p.at(0.3 + s * 0.085, 1.105, -0.55, 0, () => {
      K.block(0.062, 0.02, 1.3, s ? '#c94f3d' : '#d9a441', { bevel: 0.006, gloss: 0.7 });
      p.ink(s ? '#c94f3d' : '#d9a441', { gloss: 0.7 }).sheet([0, 1], 5, (u, v) => [(u - 0.5) * 0.062, 0.02 + v * v * 0.07, 0.65 + v * 0.13], { flip: true });
      p.sheet([0, 1], 5, (u, v) => [(u - 0.5) * 0.062, v * v * 0.07, 0.65 + v * 0.13]);
    });
    p.at(-0.14, 1.165, -0.92, { rz: Math.PI / 2 }, () => p.at(0, -0.24, 0, 0, () => K.turned([[0, 0], [0.07, 0], [0.078, 0.02], [0.078, 0.46], [0.07, 0.48], [0, 0.48]], '#c9a86a', { seg: 14, kind: CRAFT.cloth, shade: () => 1 })));
  }
  if (!plain) {
    K.stick(0, 0.588, 0.98, { rx: -Math.PI / 2 + 0.095 }, () => K.roundel(car.number, 0.145));
    for (const s of [-1, 1]) K.stick(s * (W / 2 + 0.018), 0.4, 0.12, { ry: (s * Math.PI) / 2 }, () => K.roundel(car.number, 0.15));
  }
}

function buildEstate(car, body) {
  mesh(part(`body|${looks(car)}`, (K, p) => drawEstate(K, p, car)), body);
  const g = part(`wheel|estate|${car.accent}`, (K) => K.wheel(0.202, 0.17, { ring: paint(car.accent), rim: 0.66, holes: 6 }));
  const wheels = [[0.495, 0.84], [-0.495, 0.84], [0.488, -0.84], [-0.488, -0.84]].map(([x, z]) => mount(body, g, x, 0.202, z));
  return { wheels: wheels.map(({ spin }) => ({ spin, r: 0.202 })), front: wheels.slice(0, 2).map((w) => w.steer) };
}

// ==================================================================== a rider with jointed limbs
const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
/** Lay a part that was drawn along y from a towards b. */
function lay(m, a, b) {
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(_up, _d.subVectors(b, a).normalize());
}
const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
/** The joint between a and c (bones l1 and l2 long), bending towards hint. */
function joint(a, c, l1, l2, hint, out) {
  _dir.subVectors(c, a);
  const d = Math.min(_dir.length(), l1 + l2 - 1e-3);
  _dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  _perp.copy(hint).addScaledVector(_dir, -hint.dot(_dir)).normalize();
  return out.copy(a).addScaledVector(_dir, along).addScaledVector(_perp, h);
}
const LEG = 0.46;
const ARM = 0.3;

/** A peg doll with arms and legs of dowel, sitting or standing: pose({ hips, shoulders, feet: [l, r], hands: [l, r] }). */
function makeRider(car, tall, lean) {
  const g = new THREE.Group();
  const A = paint(car.accent);
  const P = paint(car.primary);
  const skin = skinOf(car);
  const limb = (len, r0, r1, color) => (K) => K.turned([[0, -r0], [r0 * 0.75, -r0 * 0.7], [r0, 0], [r1 * 0.92, len * 0.5], [r1, len], [r1 * 0.75, len + r1 * 0.7], [0, len + r1]], color, { seg: 11, gloss: 0.45, crease: 9 });
  const thigh = part('thigh', limb(LEG, 0.085, 0.068, TROUSERS));
  const shin = part('shin', limb(LEG, 0.068, 0.052, TROUSERS));
  const upper = part(`arm|${A}`, limb(ARM, 0.068, 0.054, A));
  const fore = part(`fore|${A}|${skin}`, (K, p) => {
    limb(ARM - 0.04, 0.054, 0.046, A)(K, p);
    K.turned([[0.058, ARM - 0.075], [0.058, ARM - 0.035]], CARD, { seg: 11 });
    K.orb(0, ARM, 0, 0.056, skin, { gloss: 0.35, seg: 10 });
  });
  const shoe = part('shoe', (K) => K.carve([[-0.09, -0.05, 0.03], [0.15, -0.05, 0.02], [0.15, 0.01, 0.05], [0.04, 0.05, 0.03], [-0.09, 0.05, 0.03]], 0.105, '#7a4327', { r: 0.025, gloss: 0.6, foot: 0.7 }));
  const torso = mesh(part(`torso|${A}|${P}|${lean.toFixed(2)}|${car.number}`, (K, p) => {
    K.turned([[0, -0.1], [0.11, -0.085], [0.155, -0.02], [0.165, 0.05]], TROUSERS, { seg: 16, gloss: 0.4, crease: 9 });
    K.turned([[0.168, 0.045], [0.172, 0.075], [0.168, 0.1]], LEATHER, { seg: 16, gloss: 0.5, crease: 9 });
    K.turned([[0.165, 0.095], [0.178, tall * 0.45], [0.18, tall * 0.72], [0.15, tall * 0.95], [0.08, tall + 0.05]], A, { seg: 16, gloss: 0.45, crease: 9 });
    // a knitted scarf in the vehicle's colour
    K.turned([[0.085, tall], [0.13, tall + 0.015], [0.135, tall + 0.06], [0.08, tall + 0.09]], P, { seg: 14, kind: CRAFT.cloth, crease: 9 });
    p.ink(P, { kind: CRAFT.cloth });
    for (const s of [0, 1]) p.at(0.05, tall + 0.035, -0.1, { rx: 0.05 - lean, ry: 0.22 }, () => p.sheet([0, 1], 5, (u, v) => [(u - 0.5) * 0.085, -v * 0.02 + Math.sin(v * 5) * 0.018, -v * 0.3], { flip: !s }));
    K.stick(0, tall * 0.5, -0.176, { ry: Math.PI }, () => K.roundel(car.number, 0.1));
  }), g);
  const head = mesh(part(`head|${skin}|${car.helmet}|${P}`, (K) => K.head(0.165, skin, paint(car.helmet), { stripe: paint(car.helmet) === CARD ? P : CARD })), g);
  const limbs = [0, 1].map(() => ({ thigh: mesh(thigh, g), shin: mesh(shin, g), shoe: mesh(shoe, g), upper: mesh(upper, g), fore: mesh(fore, g) }));
  const [a, k, h, neck] = [V3(0, 0, 0), V3(0, 0, 0), V3(0, 0, 0), V3(0, 0, 0)];
  g.pose = ({ hips, shoulders, feet, hands }) => {
    lay(torso, hips, shoulders);
    neck.subVectors(shoulders, hips).normalize();
    head.position.copy(shoulders).addScaledVector(neck, 0.15).add(h.set(0, 0.075, 0.02));
    limbs.forEach((o, i) => {
      const side = i ? -1 : 1;
      a.set(hips.x + side * 0.095, hips.y, hips.z);
      joint(a, feet[i], LEG, LEG, h.set(side * 0.12, 0.35, 1), k);
      lay(o.thigh, a, k);
      lay(o.shin, k, feet[i]);
      o.shoe.position.set(feet[i].x, feet[i].y - 0.02, feet[i].z + 0.02);
      a.set(shoulders.x + side * 0.175, shoulders.y - 0.05, shoulders.z);
      joint(a, hands[i], ARM, ARM, h.set(side * 0.75, -1, -0.2), k);
      lay(o.upper, a, k);
      lay(o.fore, k, hands[i]);
    });
  };
  return g;
}

/** A thin wheel round the x axis: tyre, wooden rim, wire spokes. */
function spoked(K, p, r) {
  p.at(0, 0, 0, { rz: -Math.PI / 2 }, () => {
    const ring = (r0, r1, w, color, o) => K.turned([[r0, -w], [r1 - 0.012, -w], [r1, -w * 0.4], [r1, w * 0.4], [r1 - 0.012, w], [r0, w], [r0, -w]], color, { seg: 34, crease: 0.9, ...o });
    ring(r * 0.895, r, 0.034, TYRE, { gloss: 0.4 });
    ring(r * 0.82, r * 0.9, 0.026, RAW, { kind: KIND.wood, gloss: 0.3 });
    K.turned([[0, -0.06], [0.03, -0.055], [0.036, 0], [0.03, 0.055], [0, 0.06]], BRASS, { seg: 10, kind: KIND.metal, gloss: 0.75, crease: 9 });
    p.ink(BRASS, { kind: KIND.metal, gloss: 0.7 });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      p.tube([[0, (k % 2 ? 1 : -1) * 0.03, 0], [Math.cos(a) * r * 0.84, 0, Math.sin(a) * r * 0.84]], 0.0065, 3);
    }
  });
}
/** A strip of tin bent over a wheel at the origin. */
function mudguard(p, r, w, from, to, color) {
  for (const s of [0, 1]) p.ink(color, { gloss: 0.7, shade: s ? 0.6 : 1 }).sheet(16, 4, (u, v) => {
    const a = mix(from, to, u);
    const q = r - s * 0.008 - ((v - 0.5) * 2) ** 2 * 0.018;
    return [(v - 0.5) * w, Math.sin(a) * q, Math.cos(a) * q];
  }, { flip: !!s });
}

// ==================================================================== bicycle
function buildBike(car, body) {
  const P = paint(car.primary);
  const [F, B, r] = [[0.35, 0.619], [0.35, -0.828], 0.35]; // the wheels' [y, z]
  const Z = 0.48; // what steers turns round here
  const tube = (p, pts, q = 0.03) => p.ink(P, { gloss: 0.76 }).tube(pts, q, 9);
  const metal = { kind: KIND.metal, gloss: 0.75 };
  mesh(part(`bike|${car.primary}`, (K, p) => {
    tube(p, [[0, 0.35, -0.14], [0, 0.88, -0.41]], 0.032);
    K.rod([0, 0.84, -0.39], [0, 0.99, -0.465], 0.02, BRASS, { seg: 7, ...metal });
    tube(p, [[0, 0.83, -0.385], [0, 0.9, 0.0], [0, 0.95, 0.4]], 0.028);
    tube(p, [[0, 0.35, -0.14], [0, 0.55, 0.14], [0, 0.82, 0.44]], 0.034);
    tube(p, [[0, 0.77, 0.47], [0, 1.0, 0.41]], 0.042);
    for (const s of [-1, 1]) {
      tube(p, [[s * 0.03, 0.35, -0.16], [s * 0.06, 0.35, -0.4], [s * 0.06, B[0], B[1]]], 0.018);
      tube(p, [[s * 0.02, 0.83, -0.4], [s * 0.06, 0.7, -0.5], [s * 0.06, B[0], B[1]]], 0.016);
    }
    // the saddle, a rack with a rolled blanket, a red bead for a lamp
    K.loft([[-0.62, 0.05, 1.0, 1.03, 2.2], [-0.58, 0.095, 0.985, 1.06, 2.4], [-0.46, 0.09, 0.985, 1.055, 2.6], [-0.34, 0.04, 0.99, 1.045, 2.4], [-0.29, 0.02, 1.0, 1.03, 2]], LEATHER, { seg: 14, n: 9, gloss: 0.6, foot: 0.7 });
    p.at(0, B[0], B[1], 0, () => mudguard(p, 0.39, 0.09, 0.35, 2.7, P));
    K.block(0.17, 0.02, 0.36, RAW, { y: 0.775, z: -0.86, kind: KIND.wood, bevel: 0.006 });
    for (const s of [-1, 1]) K.rod([s * 0.065, 0.78, -0.98], [s * 0.065, B[0], B[1]], 0.009, BRASS, { seg: 4, ...metal });
    p.at(0, 0.855, -0.86, { rz: Math.PI / 2 }, () => p.at(0, -0.15, 0, 0, () => K.turned([[0, 0], [0.06, 0], [0.068, 0.02], [0.068, 0.28], [0.06, 0.3], [0, 0.3]], '#c9a86a', { seg: 14, kind: CRAFT.cloth, shade: () => 1 })));
    K.orb(0, 0.66, -1.17, 0.035, '#d8202c', { gloss: 0.85, glow: 0.4, seg: 9 });
  }), body);

  // what turns with the bars: fork, basket, bell
  const steer = new THREE.Group();
  steer.position.set(0, 0, Z);
  body.add(steer);
  mesh(part(`bars|${car.primary}|${car.accent}|${car.number}`, (K, p) => p.at(0, 0, -Z, 0, () => {
    tube(p, [[-0.055, 0.73, 0.49], [0, 0.755, 0.478], [0.055, 0.73, 0.49]], 0.024);
    for (const s of [-1, 1]) tube(p, [[s * 0.055, 0.73, 0.49], [s * 0.06, 0.55, 0.54], [s * 0.06, F[0], F[1]]], 0.018);
    p.at(0, F[0], F[1], 0, () => mudguard(p, 0.39, 0.085, 0.75, 2.5, P));
    K.rod([0, 0.98, 0.415], [0, 1.12, 0.4], 0.022, BRASS, { seg: 7, ...metal });
    p.ink(BRASS, metal).tube([[-0.28, 1.12, 0.3], [-0.22, 1.13, 0.4], [-0.08, 1.12, 0.42], [0.08, 1.12, 0.42], [0.22, 1.13, 0.4], [0.28, 1.12, 0.3]], 0.016, 7);
    for (const s of [-1, 1]) K.rod([s * 0.284, 1.119, 0.29], [s * 0.232, 1.129, 0.385], 0.027, LEATHER, { seg: 8, gloss: 0.4 });
    K.orb(0.1, 1.15, 0.425, 0.036, BRASS, { seg: 10, ...metal });
    // a wicker basket with a parcel in it, and the number on its front
    p.at(0, 0.84, 0.64, 0, () => {
      p.ink('#c99a5b', { kind: CRAFT.cloth }).sheet(20, 3, (u, v) => {
        const a = u * TAU;
        const e = (c) => Math.sign(c) * Math.abs(c) ** 0.6;
        return [e(Math.cos(a)) * mix(0.13, 0.17, v), v * 0.2, -e(Math.sin(a)) * mix(0.09, 0.125, v)];
      }, { closed: true });
      p.tube(Array.from({ length: 20 }, (_, i) => {
        const a = (i / 20) * TAU;
        const e = (c) => Math.sign(c) * Math.abs(c) ** 0.6;
        return [e(Math.cos(a)) * 0.172, 0.2, -e(Math.sin(a)) * 0.127];
      }), 0.014, 5, { closed: true });
      p.at(0.02, 0.1, -0.005, 0.25, () => {
        K.block(0.19, 0.17, 0.16, paint(car.accent), { bevel: 0.012, kind: KIND.print });
        p.ink(C.gold, { gloss: 0.5 }).box(0.03, 0.175, 0.165, { y: -0.002 }).box(0.195, 0.175, 0.026, { y: -0.002 });
        for (const s of [-1, 1]) K.orb(s * 0.032, 0.185, 0, 0.026, C.gold, { gloss: 0.5, seg: 8, sy: 0.7 });
      });
      K.stick(0, 0.085, 0.127, { rx: 0.12 }, () => K.roundel(car.number, 0.105));
    });
  })), steer);
  const wheel = part('spoked', (K, p) => spoked(K, p, r));
  const front = mesh(wheel, steer, 0, F[0], F[1] - Z);
  const back = mesh(wheel, body, 0, B[0], B[1]);
  const bb = V3(0, 0.36, -0.14);
  const cranks = mesh(part('cranks', (K, p) => {
    p.at(0, 0, 0, { rz: -Math.PI / 2 }, () => K.turned([[0.03, 0.045], [0.1, 0.045], [0.104, 0.05], [0.1, 0.055], [0.03, 0.055]], BRASS, { seg: 20, ...metal }));
    for (const s of [1, -1]) {
      K.rod([s * 0.03, 0, 0], [s * 0.08, 0, 0], 0.022, BRASS, { seg: 7, ...metal });
      K.rod([s * 0.08, 0, 0], [s * 0.08, s * 0.16, 0], 0.013, BRASS, { seg: 6, ...metal });
    }
  }), body, 0, bb.y, bb.z);

  const [hips, shoulders] = [V3(0, 1.12, -0.44), V3(0, 1.5, 0.0)];
  const rider = makeRider(car, hips.distanceTo(shoulders), Math.atan2(shoulders.z - hips.z, shoulders.y - hips.y));
  body.add(rider);
  const feet = [V3(0, 0, 0), V3(0, 0, 0)];
  const hands = [V3(0, 0, 0), V3(0, 0, 0)];
  let crank = 0;
  const update = (dt, s) => {
    crank += s.moving * dt * 9;
    cranks.rotation.x = crank;
    for (let i = 0; i < 2; i++) {
      const a = crank + i * Math.PI;
      feet[i].set(i ? -0.13 : 0.13, bb.y + Math.cos(a) * 0.16 + 0.05, bb.z + Math.sin(a) * 0.16);
      const x = i ? -0.258 : 0.258;
      const dz = 0.338 - Z;
      hands[i].set(x * Math.cos(s.steer) + dz * Math.sin(s.steer), 1.15, Z - x * Math.sin(s.steer) + dz * Math.cos(s.steer));
    }
    rider.pose({ hips, shoulders, feet, hands });
  };
  update(0, { moving: 0, steer: 0 });
  return { wheels: [{ spin: front, r }, { spin: back, r }], front: [steer], twoWheeler: true, update, steerScale: 1.4 };
}

// ==================================================================== e-scooter
function buildScooter(car, body) {
  const sc = new THREE.Group();
  sc.scale.setScalar(1.15);
  body.add(sc);
  const P = paint(car.primary);
  const metal = { kind: KIND.metal, gloss: 0.75 };
  const r = 0.12;
  mesh(part(`scooter|${car.primary}`, (K, p) => {
    K.carve([[-0.4, 0.13, 0.03], [0.34, 0.13, 0.05], [0.43, 0.3, 0.02], [0.38, 0.32, 0.02], [0.28, 0.205, 0.06], [-0.4, 0.205, 0.03]], 0.2, P, { r: 0.028, foot: 0.7 });
    p.ink('#4a4346', { kind: CRAFT.cloth }).quad([-0.08, 0.2075, 0.25], [0.08, 0.2075, 0.25], [0.08, 0.2075, -0.37], [-0.08, 0.2075, -0.37]);
    for (const s of [-1, 1]) p.at(s * 0.056, 0, 0, 0, () => K.ply([[-0.47, r - 0.025, 0.02], [-0.3, 0.14, 0.02], [-0.3, 0.19, 0.02], [-0.47, r + 0.025, 0.02]], 0.02, BRASS, { kind: KIND.metal, gloss: 0.7 }));
    p.at(0, r, -0.44, 0, () => mudguard(p, 0.155, 0.11, 0.9, 2.9, P));
    K.orb(0, 0.2, -0.6, 0.026, '#d8202c', { gloss: 0.85, glow: 0.4, seg: 9 });
  }), sc);
  const steer = new THREE.Group();
  steer.position.set(0, 0, 0.44);
  sc.add(steer);
  mesh(part(`stem|${car.primary}|${car.accent}|${car.number}`, (K, p) => {
    p.ink(P, { gloss: 0.76 }).tube([[0, 0.2, 0.01], [0, 1.15, -0.1]], 0.034, 10);
    for (const [y, z] of [[0.24, 0.006], [0.6, -0.036], [1.1, -0.094]]) p.at(0, y, z, { rx: -0.115 }, () => K.turned([[0.036, -0.02], [0.044, -0.015], [0.044, 0.015], [0.036, 0.02]], BRASS, { seg: 12, ...metal }));
    for (const s of [-1, 1]) K.rod([0, 0.27, 0.0], [s * 0.055, r, 0.04], 0.014, BRASS, { seg: 6, ...metal });
    K.rod([-0.27, 1.16, -0.1], [0.27, 1.16, -0.1], 0.022, RAW, { seg: 9, kind: KIND.wood, gloss: 0.3 });
    for (const s of [-1, 1]) K.rod([s * 0.285, 1.16, -0.1], [s * 0.19, 1.16, -0.1], 0.031, LEATHER, { seg: 9, gloss: 0.4 });
    K.orb(0.12, 1.2, -0.09, 0.03, BRASS, { seg: 9, ...metal });
    K.headlamp(0, 0.98, -0.03, 0.055);
    p.at(0, 0.74, -0.012, { rx: -0.115 }, () => {
      p.at(0, 0, 0, { rx: Math.PI / 2 }, () => K.turned([[0.112, -0.012], [0.118, 0], [0.112, 0.012], [0, 0.012]], paint(car.accent), { seg: 24, gloss: 0.6 }));
      K.stick(0, 0, 0.022, {}, () => K.roundel(car.number, 0.096));
    });
  }), steer);
  const wheel = part(`wheel|scooter|${car.accent}`, (K) => K.wheel(r, 0.08, { ring: paint(car.accent), rim: 0.6, holes: 0 }));
  const wheels = [mesh(wheel, steer, 0, r, 0.04), mesh(wheel, sc, 0, r, -0.44)].map((spin) => ({ spin, r: r * 1.15 }));

  // standing with one foot ahead of the other
  const [hips, shoulders] = [V3(0, 0, 0), V3(0, 0, 0)];
  const rider = makeRider(car, 0.47, 0.2);
  sc.add(rider);
  const feet = [V3(0.06, 0.27, 0.14), V3(-0.07, 0.27, -0.22)];
  const hands = [V3(0, 0, 0), V3(0, 0, 0)];
  let t = Math.random() * 5;
  const update = (dt, s) => {
    t += dt;
    const bob = Math.sin(t * 2.2) * 0.012;
    for (let i = 0; i < 2; i++) {
      const x = i ? -0.238 : 0.238;
      hands[i].set(x * Math.cos(s.steer) - 0.1 * Math.sin(s.steer), 1.175, 0.44 - x * Math.sin(s.steer) - 0.1 * Math.cos(s.steer));
    }
    rider.pose({ hips: hips.set(0, 0.98 + bob, -0.06), shoulders: shoulders.set(0, 1.45 + bob, 0.05 + s.moving * 0.05), feet, hands });
  };
  update(0, { moving: 0, steer: 0 });
  return { wheels, front: [steer], twoWheeler: true, update, steerScale: 1.2 };
}

export const TOYS = { f1: buildFormula, van: buildVan, estate: buildEstate, bike: buildBike, scooter: buildScooter };
