import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCar } from '../../world/car.js';
import { createAnna } from '../../world/anna.js';
import { BOARD_CAR_SCALE } from '../../world/board.js';
import { defaultCar } from '../../../shared/constants.js';
import { ANNA } from '../../../shared/annaSvg.js';
import { addOutlines, canvasTexture, lumpy, noise3, rng, shadeHex, stripeTexture } from '../../world/clay/toolkit.js';

// One small floating island, the same layout for every style: a short loop of
// board spaces, real cars and Boten Anna, a grandstand, houses, trees, a pond,
// hills and clouds. Everything is built through the style kit `K`.

const W = 5.2; // track width, as in the game
const ISLAND = { a: 35, b: 25, n: 3.2 };
// prettier-ignore
const TRACK_PTS = [[-22, 9.5], [-6, 12], [10, 11.5], [21, 7.5], [24.5, -1], [19.5, -9.5], [8, -10.5], [0, -5.5], [-8, -9.5], [-19, -10.5], [-25.5, -2]];
const SPACE_TYPES = 'SBRBLDBQRBUBLBDB';
const KIND = { S: 'start', B: 'boost', R: 'penalty', L: 'radio', U: 'hazard', D: 'drs', Q: 'quiz' };
const CARS = [
  { space: 2, primary: '#830017', type: 'f1', dice: true },
  { space: 1, primary: '#FF7A1A', type: 'f1' },
  { space: 7, primary: '#1E5BFF', type: 'van' },
  { space: 10, primary: '#FFD000', type: 'f1' },
  { space: 13, primary: '#00C2B2', type: 'estate' },
];
const SKIN = ['#f6d2b4', '#e2ab84', '#b97c54', '#8a5a3c', '#ffe1c6'];

function islandXY(theta, a, b, n, wob = 1) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const w = wob ? 1 + 0.022 * Math.sin(3 * theta + 1) + 0.018 * Math.sin(5 * theta + 2) : 1;
  return [a * Math.sign(c) * Math.abs(c) ** (2 / n) * w, b * Math.sign(s) * Math.abs(s) ** (2 / n) * w];
}

export function buildDiorama(K) {
  const root = new THREE.Group();
  const R = rng(7);
  const keep = [];
  const anim = [];
  const C = K.c;

  // --- materials and meshes -------------------------------------------------------
  const cache = new Map();
  const mat = (color, role = 'matte', o = {}) => {
    const hex = typeof color === 'string' ? color : '#' + color.getHexString();
    const key = `${role}|${hex}|${o.map?.uuid || ''}|${o.transparent ? 1 : 0}|${o.side ?? ''}|${o.noBump ? 1 : 0}`;
    let m = cache.get(key);
    if (!m) cache.set(key, (m = K.mat(color, role, o)));
    return m;
  };
  const mesh = (geo, color, role, parent = root, o) => {
    const m = new THREE.Mesh(geo, mat(color, role, o));
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const squish = (geo, amp, seed = 0, freq = 1.6) => (K.lumpy ? lumpy(geo, amp * K.lumpy, freq, seed) : geo);
  const box = (w, h, d, r = K.round) => (r > 0.01 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2)) : new THREE.BoxGeometry(w, h, d));
  const sphere = (r, ws = 28, hs = 18) => new THREE.SphereGeometry(r, ws, hs);
  const cyl = (rt, rb, h, seg = 24) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const pick = (arr) => arr[Math.floor(R() * arr.length)];

  // --- the circuit -------------------------------------------------------------------
  const curve = new THREE.CatmullRomCurve3(
    TRACK_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  const N = 360;
  const length = curve.getLength();
  const S = [];
  for (let i = 0; i <= N; i++) {
    const u = (i / N) % 1;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    S.push({ p, t, n: new THREE.Vector3(t.z, 0, -t.x), s: (i / N) * length });
  }
  const trackDist = (x, z) => {
    let best = Infinity;
    for (let i = 0; i < N; i += 2) {
      const d = (S[i].p.x - x) ** 2 + (S[i].p.z - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  const inIsland = (x, z, margin) => {
    const { a, b, n } = ISLAND;
    return (Math.abs(x) / (a - margin)) ** n + (Math.abs(z) / (b - margin)) ** n < 1;
  };
  const free = (x, z, r, trackMargin = 1.2) => {
    if (!inIsland(x, z, r + 1.2)) return false;
    if (trackDist(x, z) < W / 2 + trackMargin + r) return false;
    for (const k of keep) if ((k.x - x) ** 2 + (k.z - z) ** 2 < (k.r + r) ** 2) return false;
    return true;
  };
  const reserve = (x, z, r) => keep.push({ x, z, r });

  function ribbon(a, b, y, uLen, color, role, o) {
    const pos = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const { p, n, s } = S[i];
      for (const [k, off] of [
        [0, a],
        [1, b],
      ]) {
        pos.push(p.x + n.x * off, y, p.z + n.z * off);
        uv.push(s / uLen, k);
      }
    }
    for (let i = 0; i < N; i++) {
      const A = i * 2;
      idx.push(A, A + 2, A + 1, A + 1, A + 2, A + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    if (geo.attributes.normal.getY(0) < 0) {
      geo.setIndex(idx.map((_, i) => idx[i - (i % 3) + 2 - (i % 3)]));
      geo.computeVertexNormals();
    }
    const m = new THREE.Mesh(geo, mat(color, role, o));
    m.receiveShadow = true;
    m.userData.noOutline = true;
    root.add(m);
    return m;
  }

  function edgeCurve(off) {
    const pts = [];
    for (let i = 0; i < N; i += 3) pts.push(S[i].p.clone().addScaledVector(S[i].n, off));
    return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  }

  // --- island ------------------------------------------------------------------------------
  function islandMesh(a, b, n, depth, bevel, { x = 0, y = 0, z = 0, bottom = true, wob = 1, under = 20, top = true } = {}) {
    const shape = new THREE.Shape();
    const SEG = 128;
    for (let i = 0; i < SEG; i++) {
      const [px, pz] = islandXY((i / SEG) * Math.PI * 2, a, b, n, wob);
      if (i === 0) shape.moveTo(px, -pz);
      else shape.lineTo(px, -pz);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    const H = depth + 2 * bevel;
    geo.translate(0, -(depth + bevel), 0);
    // Side UVs: u around the rim (seam at the back), v = 1 at the grass edge.
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const perim = 2 * Math.PI * Math.sqrt((a * a + b * b) / 2);
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(nor.getY(i)) > 0.995 && (pos.getY(i) > -0.01 || pos.getY(i) < -H + 0.01)) continue;
      const ang = Math.atan2(-pos.getX(i) / a, pos.getZ(i) / b) + Math.PI;
      uv.setXY(i, ((ang / (Math.PI * 2)) * perim) / 9, 1 + pos.getY(i) / H);
    }
    uv.needsUpdate = true;
    // Smooth the rim: average the normals of side vertices that share a position.
    const sum = new Map();
    const keyOf = (i) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    const side = [];
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(nor.getY(i)) > 0.995) continue;
      const k = keyOf(i);
      const v = sum.get(k) || [0, 0, 0];
      v[0] += nor.getX(i);
      v[1] += nor.getY(i);
      v[2] += nor.getZ(i);
      sum.set(k, v);
      side.push(i);
    }
    for (const i of side) {
      const [nx, ny, nz] = sum.get(keyOf(i));
      const l = Math.hypot(nx, ny, nz) || 1;
      nor.setXYZ(i, nx / l, ny / l, nz / l);
    }
    nor.needsUpdate = true;
    const ground = K.groundMap();
    const sideMap = K.sideMap();
    const m = new THREE.Mesh(geo, [mat(C.grass, 'ground', { map: ground }), mat(C.soil, 'side', { map: sideMap, noBump: true })]);
    m.receiveShadow = true;
    m.castShadow = true;
    m.position.set(x, y, z);
    root.add(m);
    if (!top) m.material[0] = mat(C.soil, 'side');
    if (bottom) {
      // Floating-island underside: rings that shrink to a rocky point.
      const levels = [
        [0, 1],
        [0.15, 0.93],
        [0.35, 0.78],
        [0.6, 0.5],
        [0.85, 0.2],
        [1, 0.03],
      ];
      const SEGU = 72;
      const P = [];
      const U = [];
      const I = [];
      levels.forEach(([d, s], li) => {
        for (let j = 0; j <= SEGU; j++) {
          const th = (j / SEGU) * Math.PI * 2;
          const [px, pz] = islandXY(th, a, b, n, wob);
          const jag = K.round > 0.25 && !K.lumpy ? 1 : 1 + (noise3(Math.cos(th) * 3 + li, Math.sin(th) * 3, li * 1.7) - 0.5) * 0.25 * (li ? 1 : 0);
          P.push(px * s * jag, -H - d * under, pz * s * jag);
          U.push(j / 6, 1 - d);
        }
      });
      for (let li = 0; li < levels.length - 1; li++) {
        for (let j = 0; j < SEGU; j++) {
          const A = li * (SEGU + 1) + j;
          const B = A + SEGU + 1;
          I.push(A, B, A + 1, A + 1, B, B + 1);
        }
      }
      const ug = new THREE.BufferGeometry();
      ug.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      ug.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      ug.setIndex(I);
      ug.computeVertexNormals();
      const um = new THREE.Mesh(ug, mat(C.under, 'side', { side: THREE.DoubleSide }));
      um.position.copy(m.position);
      root.add(um);
    }
    return m;
  }

  const isl = K.island;
  islandMesh(ISLAND.a, ISLAND.b, ISLAND.n, isl.depth, isl.bevel, { bottom: isl.bottom });

  // --- track surface, lines and kerbs -------------------------------------------------------
  const trackMap = K.trackMap?.() || null;
  ribbon(-W / 2, W / 2, 0.04, 12, C.track, 'track', { map: trackMap });
  if (K.kerb !== 'rail') {
    ribbon(-W / 2 + 0.28, -W / 2 + 0.46, 0.055, 10, C.line, 'track');
    ribbon(W / 2 - 0.46, W / 2 - 0.28, 0.055, 10, C.line, 'track');
  }
  if (K.kerb === 'flat') {
    const tex = stripeTexture(C.kerb, 1);
    ribbon(-W / 2 - 0.85, -W / 2, 0.05, 2.2, '#ffffff', 'track', { map: tex });
    ribbon(W / 2, W / 2 + 0.85, 0.05, 2.2, '#ffffff', 'track', { map: tex });
  } else if (K.kerb === 'tube' || K.kerb === 'sausage') {
    const r = K.kerb === 'tube' ? 0.42 : 0.3;
    for (const s of [-1, 1]) {
      const c = edgeCurve(s * (W / 2 + r * 0.7));
      const count = Math.round(c.getLength() / (K.kerb === 'tube' ? 2.4 : 1.6));
      const tex = stripeTexture(C.kerb, count);
      let geo = new THREE.TubeGeometry(c, 520, r, K.kerb === 'tube' ? 14 : 10, true);
      if (K.lumpy) geo = lumpy(geo, 0.05, 1.3, s);
      const m = mesh(geo, '#ffffff', 'paint', root, { map: tex });
      m.position.y = r * 0.55;
    }
  } else if (K.kerb === 'rail') {
    const geo = box(0.36, 0.42, 1.0, 0.06);
    for (const s of [-1, 1]) {
      const off = s * (W / 2 + 0.22);
      const count = Math.floor(length / 1.08);
      const meshes = C.kerb.map((c) => new THREE.InstancedMesh(geo, mat(c, 'paint'), Math.ceil(count / 2)));
      const used = [0, 0];
      const o = new THREE.Object3D();
      for (let k = 0; k < count; k++) {
        const u = k / count;
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u);
        o.position.set(p.x + t.z * off, 0.25, p.z - t.x * off);
        o.rotation.set(0, Math.atan2(t.x, t.z), 0);
        o.updateMatrix();
        const which = k % 2;
        meshes[which].setMatrixAt(used[which]++, o.matrix);
      }
      meshes.forEach((m, i) => {
        m.count = used[i];
        m.castShadow = m.receiveShadow = true;
        root.add(m);
      });
    }
  }
  // --- start line and spaces ------------------------------------------------------------
  let iStart = 0;
  let bestD = Infinity;
  for (let i = 0; i < N; i++) {
    const d = (S[i].p.x + 13) ** 2 + (S[i].p.z - 10.8) ** 2;
    if (d < bestD) {
      bestD = d;
      iStart = i;
    }
  }
  const spaceAt = (k) => S[(iStart + Math.round((k * N) / SPACE_TYPES.length)) % N];
  const checker = canvasTexture(256, 64, (g, w, h) => {
    const cs = h / 2;
    for (let x = 0; x < w / cs; x++)
      for (let y = 0; y < 2; y++) {
        g.fillStyle = (x + y) % 2 ? '#1c1a1f' : '#ffffff';
        g.fillRect(x * cs, y * cs, cs, cs);
      }
  });
  {
    const st = S[(iStart - 6 + N) % N];
    const g = new THREE.Group();
    g.position.set(st.p.x, 0.058, st.p.z);
    g.rotation.y = Math.atan2(st.t.x, st.t.z);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(W, W / 8), mat('#ffffff', 'track', { map: checker }));
    strip.rotation.x = -Math.PI / 2;
    strip.receiveShadow = true;
    strip.userData.noOutline = true;
    g.add(strip);
    root.add(g);
  }

  const padTexCache = new Map();
  function padTex(kind) {
    if (padTexCache.has(kind)) return padTexCache.get(kind);
    const color = K.pads[kind] || '#ffffff';
    const t = canvasTexture(256, 256, (g, w) => {
      const c = w / 2;
      g.save();
      g.beginPath();
      g.arc(c, c, 126, 0, Math.PI * 2);
      g.clip();
      if (kind === 'start') {
        const cs = 256 / 6;
        for (let x = 0; x < 6; x++)
          for (let y = 0; y < 6; y++) {
            g.fillStyle = (x + y) % 2 ? '#1c1a1f' : '#ffffff';
            g.fillRect(x * cs, y * cs, cs, cs);
          }
      } else {
        g.fillStyle = color;
        g.fillRect(0, 0, w, w);
        g.fillStyle = 'rgba(255,255,255,.16)';
        g.beginPath();
        g.ellipse(c - 20, c - 34, 84, 56, -0.5, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.lineWidth = 9;
      g.beginPath();
      g.arc(c, c, 104, 0, Math.PI * 2);
      g.stroke();
      const ink = K.outline?.color || 'rgba(0,0,0,.25)';
      const fg = kind === 'hazard' ? '#2a1f14' : '#ffffff';
      g.lineJoin = g.lineCap = 'round';
      const drawIcon = (dx, dy, fill) => {
        g.fillStyle = fill;
        g.strokeStyle = fill;
        if (kind === 'drs') {
          g.lineWidth = 24;
          for (const x of [-34, 30]) {
            g.beginPath();
            g.moveTo(c + x - 22 + dx, c - 50 + dy);
            g.lineTo(c + x + 24 + dx, c + dy);
            g.lineTo(c + x - 22 + dx, c + 50 + dy);
            g.stroke();
          }
        } else if (kind === 'quiz') {
          g.beginPath();
          g.roundRect(c - 60 + dx, c - 36 + dy, 120, 92, 26);
          g.fill();
          g.fillRect(c - 5 + dx, c - 70 + dy, 10, 36);
          g.beginPath();
          g.arc(c + dx, c - 74 + dy, 13, 0, Math.PI * 2);
          g.fill();
          if (fill === '#ffffff') {
            g.fillStyle = color;
            for (const x of [-27, 27]) {
              g.beginPath();
              g.arc(c + x, c + 6, 15, 0, Math.PI * 2);
              g.fill();
            }
            g.fillRect(c - 22, c + 34, 44, 8);
          }
        } else {
          const icon = { boost: '+', penalty: '−', radio: '?', hazard: '!' }[kind];
          if (!icon) return;
          g.font = '900 150px system-ui, Arial, sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(icon, c + dx, c + 10 + dy);
        }
      };
      if (kind !== 'start') {
        drawIcon(0, 8, ink);
        drawIcon(0, 0, fg);
      }
      if (K.outline) {
        g.strokeStyle = K.outline.color;
        g.lineWidth = 7;
        g.beginPath();
        g.arc(c, c, 124, 0, Math.PI * 2);
        g.stroke();
      }
    });
    padTexCache.set(kind, t);
    return t;
  }

  const spaces = [];
  for (let k = 0; k < SPACE_TYPES.length; k++) {
    const sp = spaceAt(k);
    const kind = KIND[SPACE_TYPES[k]];
    spaces.push(sp);
    const g = new THREE.Group();
    g.position.set(sp.p.x, 0.04, sp.p.z);
    root.add(g);
    const color = K.pads[kind] || '#f4f1ec';
    const top = (r, y) => {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 48), mat('#ffffff', 'decal', { map: padTex(kind), noBump: true }));
      d.rotation.x = -Math.PI / 2;
      d.position.y = y;
      d.receiveShadow = true;
      d.userData.noOutline = true;
      g.add(d);
    };
    if (K.pad === 'disc') {
      mesh(cyl(1.28, 1.28, 0.16, 40), shadeHex(color, -0.14), 'matte', g).position.y = 0.08;
      top(1.28, 0.162);
    } else if (K.pad === 'cushion') {
      mesh(cyl(1.12, 1.18, 0.3, 40), shadeHex(color, -0.08), 'paint', g).position.y = 0.15;
      const rim = mesh(new THREE.TorusGeometry(1.12, 0.2, 14, 44), shadeHex(color, 0.1), 'paint', g);
      rim.rotation.x = -Math.PI / 2;
      rim.position.y = 0.24;
      top(1.12, 0.305);
    } else if (K.pad === 'clay') {
      mesh(squish(cyl(1.3, 1.34, 0.24, 36), 0.05, k), shadeHex(color, -0.08), 'matte', g, { noBump: true }).position.y = 0.12;
      top(1.15, 0.27);
      const rim = mesh(squish(new THREE.TorusGeometry(1.2, 0.1, 10, 40), 0.03, k + 3), C.line, 'matte', g);
      rim.rotation.x = -Math.PI / 2;
      rim.position.y = 0.27;
    } else {
      mesh(cyl(1.28, 1.28, 0.34, 40), C.trunk, 'wood', g).position.y = 0.17;
      top(1.2, 0.342);
    }
  }

  // --- cars, dice and Anna --------------------------------------------------------------
  function restyle(obj, { anna = false } = {}) {
    const conv = new Map();
    obj.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material) || o.material.userData.toy) return;
      const m = o.material;
      if (m.isMeshBasicMaterial || m.isShaderMaterial) {
        if (m.side === THREE.BackSide) o.visible = !!K.outline;
        return;
      }
      let nm = conv.get(m);
      if (!nm) {
        const lum = m.color.r * 0.2126 + m.color.g * 0.7152 + m.color.b * 0.0722;
        let role = 'matte';
        if (m.map) role = 'decal';
        else if (m.emissive && m.emissiveIntensity > 0.2 && m.emissive.r + m.emissive.g + m.emissive.b > 0.3) role = 'light';
        else if (m.metalness >= 0.6) role = 'metal';
        else if (m.isMeshPhysicalMaterial && m.clearcoat >= 0.9 && m.roughness <= 0.12 && lum < 0.03) role = 'glass';
        else if (m.roughness >= 0.85 && lum < 0.02) role = 'rubber';
        else if (m.isMeshPhysicalMaterial && m.clearcoat > 0.3) role = 'paint';
        let color = m.color.clone();
        if (anna && m.color.getHexString() === '76767c') color = new THREE.Color(ANNA.grey).multiplyScalar(0.92);
        nm = K.mat(color, role, {
          map: m.map,
          transparent: m.transparent,
          opacity: m.opacity,
          alphaTest: m.alphaTest,
          side: m.side,
          polygonOffset: m.polygonOffset,
          polygonOffsetFactor: m.polygonOffsetFactor,
          depthWrite: m.depthWrite,
          noBump: true,
        });
        conv.set(m, nm);
      }
      o.material = nm;
      o.castShadow = true;
      o.receiveShadow = true;
      if (anna && K.outline) o.userData.noOutline = true;
    });
  }

  const cars = [];
  CARS.forEach((spec, i) => {
    const sp = spaces[spec.space];
    const car = { ...defaultCar(spec.primary, i), type: spec.type };
    if (spec.type === 'van') car.accent = '#F6F1EC';
    const obj = createCar({ id: i, name: 'P' + (i + 1), car });
    obj.scale.setScalar(BOARD_CAR_SCALE);
    obj.position.set(sp.p.x, 0.04 + (K.pad === 'cushion' ? 0.3 : K.pad === 'token' ? 0.34 : K.pad === 'clay' ? 0.27 : 0.16), sp.p.z);
    obj.rotation.y = Math.atan2(sp.t.x, sp.t.z);
    restyle(obj);
    root.add(obj);
    cars.push(obj);
    if (spec.dice) {
      const tex = canvasTexture(256, 256, (g, w) => {
        g.fillStyle = C.dice[0];
        g.fillRect(0, 0, w, w);
        g.fillStyle = C.dice[1];
        g.font = '900 170px system-ui, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        if (K.outline) {
          g.lineWidth = 14;
          g.strokeStyle = K.outline.color;
          g.strokeText('6', w / 2, w / 2 + 12);
        }
        g.fillText('6', w / 2, w / 2 + 12);
      });
      const dice = mesh(box(1.4, 1.4, 1.4, 0.26), '#ffffff', 'matte', root, { map: tex });
      dice.position.set(sp.p.x, 4.1, sp.p.z);
      dice.rotation.set(0.35, 0.6, 0.15);
      anim.push((dt, t) => {
        dice.position.y = 4.1 + Math.sin(t * 2.2) * 0.18;
        dice.rotation.y = 0.6 + t * 0.6;
      });
    }
  });

  const anna = createAnna();
  restyle(anna, { anna: true });
  {
    const ax = -9.5;
    const az = 18.4;
    const stage = mesh(squish(cyl(1.9, 2.1, 0.5, 36), 0.05, 2), C.pedestal, 'paint');
    stage.position.set(ax, 0.25, az);
    const ring = mesh(squish(cyl(2.12, 2.12, 0.14, 36), 0.03, 4), C.post, 'paint');
    ring.position.set(ax, 0.07, az);
    anna.position.set(ax, 0.5, az);
    anna.rotation.y = 0.2;
    root.add(anna);
    reserve(ax, az, 3.2);
    anna.userData.pose('wave');
    for (let i = 0; i < 90; i++) anna.userData.tick(1 / 60, i / 60);
    anim.push((dt, t) => anna.userData.tick(dt, t + 1.5));
  }

  // --- start gantry / inflatable arch ---------------------------------------------------
  {
    const st = S[(iStart - 6 + N) % N];
    const g = new THREE.Group();
    g.position.set(st.p.x, 0, st.p.z);
    g.rotation.y = Math.atan2(st.t.x, st.t.z);
    root.add(g);
    const span = W / 2 + 0.9;
    if (K.arch === 'inflatable') {
      const tex = stripeTexture(C.kerb, 9);
      const arch = mesh(new THREE.TorusGeometry(span, 0.7, 18, 48, Math.PI), '#ffffff', 'paint', g, { map: tex });
      arch.scale.y = 1.25;
      for (const s of [-1, 1]) {
        const foot = mesh(cyl(0.85, 0.95, 0.5, 24), C.kerb[0], 'paint', g);
        foot.position.set(s * span, 0.25, 0);
        // balloon bunch
        for (let b = 0; b < 3; b++) {
          const ball = mesh(sphere(0.42), pick(C.crowd), 'paint', g);
          ball.scale.y = 1.15;
          ball.position.set(s * (span + 0.4) + (b - 1) * 0.45, 5.0 + (b % 2) * 0.5, 0.2 * (b - 1));
        }
      }
      const board = mesh(box(4.2, 1.0, 0.3, 0.14), '#ffffff', 'paint', g, { map: checker });
      board.position.set(0, span * 1.25 + 0.6, 0);
    } else {
      const h = 4.6;
      const postRole = K.id === 'wood' ? 'wood' : 'paint';
      for (const s of [-1, 1]) {
        mesh(squish(box(0.55, h, 0.55), 0.04, s), C.post, postRole, g).position.set(s * span, h / 2, 0);
        mesh(squish(box(1.0, 0.3, 1.0), 0.03, s + 2), C.pedestal, 'paint', g).position.set(s * span, 0.15, 0);
      }
      mesh(squish(box(2 * span + 1.0, 1.0, 0.7), 0.04, 9), C.pedestal, 'paint', g).position.set(0, h, 0);
      for (const z of [-0.36, 0.36]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(2 * span - 0.4, 0.62), mat('#ffffff', 'decal', { map: checker, noBump: true }));
        panel.position.set(0, h, z);
        panel.rotation.y = z < 0 ? Math.PI : 0;
        panel.userData.noOutline = true;
        g.add(panel);
      }
      for (let k = 0; k < 5; k++) {
        for (const z of [-0.37, 0.37]) {
          const lamp = mesh(new THREE.CircleGeometry(0.16, 20), k < 3 ? '#ff3b3b' : '#3a2a2e', 'light', g);
          lamp.position.set((k - 2) * 0.55, h + 0.62, z);
          lamp.rotation.y = z < 0 ? Math.PI : 0;
          lamp.userData.noOutline = true;
        }
      }
      mesh(squish(box(3.4, 0.42, 0.5), 0.03, 11), C.pedestal, 'paint', g).position.set(0, h + 0.62, 0);
    }
    reserve(st.p.x + st.n.x * (span + 0.4), st.p.z + st.n.z * (span + 0.4), 1.6);
    reserve(st.p.x - st.n.x * (span + 0.4), st.p.z - st.n.z * (span + 0.4), 1.6);
  }

  // --- trophy podium in the infield ----------------------------------------------------
  {
    const tx = -9.5;
    const tz = 1;
    const hill = mesh(squish(new THREE.SphereGeometry(4.6, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.15, 5), C.grass2, 'ground');
    hill.scale.y = 0.3;
    hill.position.set(tx, -0.05, tz);
    const ped = mesh(squish(cyl(1.35, 1.6, 1.5, 36), 0.05, 6), C.pedestal, 'paint');
    ped.position.set(tx, 1.95, tz);
    const band = mesh(squish(cyl(1.4, 1.4, 0.22, 36), 0.03, 7), C.gold, 'gold');
    band.position.set(tx, 2.6, tz);
    const prof = [
      [0, 0],
      [0.9, 0],
      [0.92, 0.2],
      [0.34, 0.34],
      [0.22, 0.74],
      [0.3, 0.9],
      [0.82, 1.15],
      [1.04, 1.85],
      [0.96, 1.9],
      [0.8, 1.3],
      [0, 1.22],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const cup = new THREE.Group();
    cup.position.set(tx, 2.7, tz);
    cup.scale.setScalar(1.25);
    root.add(cup);
    mesh(squish(new THREE.LatheGeometry(prof, 36), 0.03, 8), C.gold, 'gold', cup);
    for (const s of [-1, 1]) {
      const h = mesh(new THREE.TorusGeometry(0.36, 0.08, 10, 24, Math.PI * 1.2), C.gold, 'gold', cup);
      h.position.set(s * 0.98, 1.45, 0);
      h.rotation.z = s > 0 ? -Math.PI / 2 - 0.3 : Math.PI / 2 + 0.3 + Math.PI * 0.2;
    }
    anim.push((dt, t) => (cup.rotation.y = t * 0.5));
    reserve(tx, tz, 5);
  }

  // --- grandstand ------------------------------------------------------------------------
  {
    const g = new THREE.Group();
    g.position.set(-2, 0, -18.6);
    root.add(g);
    const Wd = 22;
    const stepH = 0.9;
    const stepD = 1.5;
    for (let k = 0; k < 4; k++) {
      const h = stepH * (k + 1);
      mesh(squish(box(Wd, h, stepD, Math.min(K.round, 0.2)), 0.04, k), k % 2 ? C.stand : shadeHex(C.stand, -0.06), 'paint', g).position.set(0, h / 2, -k * stepD);
    }
    for (const s of [-1, 1]) mesh(squish(box(0.6, 4.4, 6.4, Math.min(K.round, 0.2)), 0.04, s), C.standTrim, 'paint', g).position.set(s * (Wd / 2 + 0.3), 2.2, -2.25);
    // roof on posts with a striped awning and a scalloped edge
    const postRole = K.id === 'wood' ? 'wood' : 'paint';
    for (const x of [-Wd / 2, -Wd / 6, Wd / 6, Wd / 2]) {
      mesh(cyl(0.16, 0.16, 6.6, 12), C.post, postRole, g).position.set(x, 3.3, -5.3);
      mesh(cyl(0.16, 0.16, 6.2, 12), C.post, postRole, g).position.set(x, 3.1, 0.4);
    }
    const awn = stripeTexture(C.awning, 11);
    const roof = mesh(squish(box(Wd + 1.4, 0.32, 6.9, 0.12), 0.03, 3), '#ffffff', 'paint', g, { map: awn });
    roof.position.set(0, 6.45, -2.4);
    roof.rotation.x = 0.1;
    for (let k = 0; k < 18; k++) {
      const sc = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.16, 18, 1, false, 0, Math.PI), C.awning[k % 2], 'paint', g);
      sc.rotation.set(Math.PI / 2, 0, -Math.PI / 2, 'ZYX');
      sc.position.set(-Wd / 2 - 0.1 + (k + 0.5) * ((Wd + 0.2) / 18), 6.12, 1.0);
    }
    // banner
    const bt = canvasTexture(1024, 96, (c2, w, h) => {
      c2.fillStyle = C.standTrim;
      c2.fillRect(0, 0, w, h);
      c2.fillStyle = '#ffffff';
      c2.font = 'italic 900 70px system-ui, Arial, sans-serif';
      c2.textAlign = 'center';
      c2.textBaseline = 'middle';
      c2.fillText('RALLY PARTY  ★  GRAND PRIX  ★  RALLY PARTY', w / 2, h / 2 + 4);
    });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(Wd - 1, 0.7), mat('#ffffff', 'decal', { map: bt, noBump: true }));
    banner.position.set(0, 0.45, stepD / 2 + 0.02);
    banner.userData.noOutline = true;
    g.add(banner);
    // crowd of peg people
    const per = 24;
    const bodyGeo = squish(cyl(0.24, 0.3, 0.68, 12), 0.02, 1);
    const headGeo = sphere(0.27, 16, 12);
    const bodies = new THREE.InstancedMesh(bodyGeo, mat('#ffffff', 'paint'), per * 4);
    const heads = new THREE.InstancedMesh(headGeo, mat('#ffffff', K.id === 'wood' ? 'wood' : 'matte'), per * 4);
    const o = new THREE.Object3D();
    const cc = new THREE.Color();
    const people = [];
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < per; i++) {
        if (R() < 0.12) continue;
        people.push({
          x: -Wd / 2 + 0.8 + (i + 0.5) * ((Wd - 1.6) / per) + (R() - 0.5) * 0.25,
          y: stepH * (k + 1),
          z: -k * stepD - 0.1,
          ry: (R() - 0.5) * 0.6,
        });
        bodies.setColorAt(people.length - 1, cc.set(pick(C.crowd)));
        heads.setColorAt(people.length - 1, cc.set(K.id === 'wood' ? '#ffffff' : pick(SKIN)));
      }
    }
    const n = people.length;
    const place = (t) => {
      people.forEach((q, i) => {
        // a Mexican wave running along the stand
        const hop = Math.max(0, Math.sin(t * 2.4 - q.x * 0.45)) ** 8 * 0.45;
        o.position.set(q.x, q.y + 0.34 + hop, q.z);
        o.rotation.set(0, q.ry, 0);
        o.updateMatrix();
        bodies.setMatrixAt(i, o.matrix);
        o.position.y = q.y + 0.92 + hop;
        o.updateMatrix();
        heads.setMatrixAt(i, o.matrix);
      });
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    };
    place(0);
    bodies.count = heads.count = n;
    for (const m of [bodies, heads]) {
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    anim.push((dt, t) => place(t));
    // flags on the roof
    for (let k = 0; k < 5; k++) {
      const x = -Wd / 2 + 1.5 + k * ((Wd - 3) / 4);
      mesh(cyl(0.06, 0.06, 1.8, 8), C.post, postRole, g).position.set(x, 7.5, -2.4);
      const flag = mesh(triangleGeo(1.1, 0.7), C.crowd[k % C.crowd.length], 'paint', g, { side: THREE.DoubleSide });
      flag.position.set(x, 8.05, -2.4);
    }
    reserve(-2, -21, 13);
  }

  function triangleGeo(w, h) {
    const s = new THREE.Shape();
    s.moveTo(0, h / 2);
    s.lineTo(w, 0);
    s.lineTo(0, -h / 2);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  }

  // --- houses -------------------------------------------------------------------------------
  function house(x, z, rot, wall, roof, s = 1) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    root.add(g);
    const w = 3.4 * s;
    const h = 2.6 * s;
    const d = 3.0 * s;
    mesh(squish(box(w, h, d), 0.05, x), wall, 'paint', g).position.y = h / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 - 0.35, 0);
    shape.lineTo(w / 2 + 0.35, 0);
    shape.lineTo(0, 1.8 * s);
    shape.closePath();
    const rg = new THREE.ExtrudeGeometry(shape, {
      depth: d + 0.5,
      bevelEnabled: K.round > 0.1,
      bevelSize: 0.12,
      bevelThickness: 0.12,
      bevelSegments: 3,
    });
    rg.translate(0, 0, -(d + 0.5) / 2);
    const r = mesh(squish(rg, 0.05, z), roof, 'paint', g);
    r.position.y = h - 0.02;
    mesh(squish(box(0.5 * s, 1.2 * s, 0.5 * s), 0.03, x + 1), shadeHex(roof, -0.12), 'paint', g).position.set(w * 0.25, h + 1.1 * s, -d * 0.15);
    mesh(box(0.8 * s, 1.35 * s, 0.14, 0.06), shadeHex(roof, -0.15), 'paint', g).position.set(-w * 0.18, 0.68 * s, d / 2 + 0.02);
    for (const wx of [w * 0.22]) {
      const win = mesh(box(0.8 * s, 0.75 * s, 0.12, 0.05), '#aee0ff', 'matte', g);
      win.position.set(wx, h * 0.58, d / 2 + 0.02);
      const frame = mesh(box(0.98 * s, 0.14, 0.16, 0.04), '#ffffff', 'paint', g);
      frame.position.set(wx, h * 0.58 - 0.42 * s, d / 2 + 0.04);
    }
    for (const sx of [-1, 1]) {
      const win = mesh(box(0.12, 0.75 * s, 0.8 * s, 0.05), '#aee0ff', 'matte', g);
      win.position.set((sx * w) / 2 + sx * 0.02, h * 0.58, 0);
    }
    reserve(x, z, 2.6 * s);
  }
  house(-29.5, -13.5, 0.5, C.walls[0], C.roofs[0], 1);
  house(-23.2, -20.2, 0.15, C.walls[1], C.roofs[1], 0.95);
  house(-31, -5.6, 1.1, C.walls[2], C.roofs[2], 0.85);

  // --- mountain and hills ------------------------------------------------------------------
  {
    const mx = 26.5;
    const mz = -17.5;
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const y = i / 16;
      const r = (1 - y ** 1.6) * (1 - 0.15 * y);
      pts.push(new THREE.Vector2(Math.max(0.001, r * 6.4), y * 10));
    }
    const mtn = mesh(squish(new THREE.LatheGeometry(pts, 40), 0.35, 12, 0.6), C.mountain, 'matte');
    mtn.position.set(mx, -0.2, mz);
    const cap = pts.filter((p) => p.y >= 6.4).map((p) => new THREE.Vector2(p.x + 0.12, p.y));
    cap.unshift(new THREE.Vector2(cap[0].x * 0.96 + 0.05, cap[0].y - 0.35));
    const snow = mesh(squish(new THREE.LatheGeometry(cap, 40), 0.12, 13, 1.2), C.snow, 'matte');
    snow.position.copy(mtn.position);
    reserve(mx, mz, 6.6);
    for (const [x, z, r, sy, c] of [
      [19.5, -21.5, 5.4, 0.5, C.grass2],
      [32, -9.5, 4.2, 0.55, C.grass],
      [12, -22.8, 3.6, 0.45, C.grass],
      [-12, -23.5, 3.2, 0.45, C.grass2],
      [31, 6, 3.4, 0.5, C.grass2],
    ]) {
      const hill = mesh(squish(new THREE.SphereGeometry(r, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.2, x), c, 'ground');
      hill.scale.y = sy;
      hill.position.set(x, -0.05, z);
      reserve(x, z, r * 0.8);
    }
  }

  // --- pond -------------------------------------------------------------------------------------
  {
    const px = 24.5;
    const pz = 15.5;
    const sand = mesh(new THREE.CircleGeometry(5.1, 48), C.sand, 'ground');
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(px, 0.025, pz);
    sand.userData.noOutline = true;
    const water = mesh(new THREE.CircleGeometry(4.2, 48), C.water, 'water');
    water.rotation.x = -Math.PI / 2;
    water.position.set(px, 0.05, pz);
    water.userData.noOutline = true;
    if (K.id !== 'wood') {
      const foam = mesh(new THREE.RingGeometry(3.85, 4.15, 48), C.foam, 'ground');
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(px, 0.06, pz);
      foam.userData.noOutline = true;
    } else {
      for (const [dx, dz, r] of [
        [-1, -0.8, 1.2],
        [1.2, 0.9, 0.9],
      ]) {
        const wave = mesh(new THREE.RingGeometry(r, r + 0.12, 32, 1, 0.3, 2.2), C.foam, 'ground');
        wave.rotation.x = -Math.PI / 2;
        wave.position.set(px + dx, 0.06, pz + dz);
      }
    }
    for (const [dx, dz] of [
      [-1.6, 1.2],
      [1.4, -1.5],
      [2.1, 1.4],
    ]) {
      const lily = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 20, 1, false, 0.4, Math.PI * 1.75), C.leaves[0], 'matte');
      lily.position.set(px + dx, 0.08, pz + dz);
    }
    // a tiny duck
    const duck = new THREE.Group();
    duck.position.set(px - 0.6, 0.1, pz - 0.4);
    root.add(duck);
    mesh(squish(sphere(0.42), 0.02, 3), '#ffd447', 'paint', duck).scale.set(1, 0.75, 1.25);
    mesh(sphere(0.26), '#ffd447', 'paint', duck).position.set(0, 0.42, 0.32);
    mesh(cyl(0.02, 0.12, 0.26, 12), '#ff8a1f', 'paint', duck).position.set(0, 0.4, 0.62);
    duck.children[2].rotation.x = Math.PI / 2;
    anim.push((dt, t) => {
      duck.position.x = px + Math.cos(t * 0.35) * 1.4;
      duck.position.z = pz + Math.sin(t * 0.35) * 1.4;
      duck.rotation.y = -t * 0.35;
    });
    reserve(px, pz, 5.4);
  }

  // --- trees, bushes, rocks, flowers ---------------------------------------------------------
  function tree(x, z, s) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = R() * 6.28;
    root.add(g);
    const leaf = pick(C.leaves);
    const kind = R();
    const seed = x * 3 + z;
    if (K.tree === 'gumdrop') {
      mesh(cyl(0.15 * s, 0.19 * s, 1.7 * s, 12), C.trunk, 'paint', g).position.y = 0.85 * s;
      if (kind < 0.55) {
        const c = mesh(sphere(1.25 * s), leaf, 'paint', g);
        c.scale.set(1, 1.12, 1);
        c.position.y = 2.45 * s;
      } else if (kind < 0.8) {
        mesh(sphere(1.1 * s), leaf, 'paint', g).position.y = 2.15 * s;
        mesh(sphere(0.78 * s), pick(C.leaves), 'paint', g).position.y = 3.25 * s;
      } else {
        const prof = [];
        for (let i = 0; i <= 12; i++) {
          const y = i / 12;
          prof.push(new THREE.Vector2(Math.max(0.001, Math.sqrt(1 - y ** 2.2) * 1.25 * s * (1 - y * 0.35)), y * 2.6 * s));
        }
        mesh(new THREE.LatheGeometry(prof, 28), leaf, 'paint', g).position.y = 1.3 * s;
      }
    } else if (K.tree === 'puff') {
      if (kind < 0.3) {
        mesh(cyl(0.18 * s, 0.26 * s, 1.2 * s, 10), C.trunk, 'matte', g).position.y = 0.6 * s;
        const dark = shadeHex(C.leaves[2], -0.04);
        [
          [1.5, 1.6, 1.4],
          [1.15, 1.4, 2.3],
          [0.78, 1.2, 3.1],
        ].forEach(([r, h, y]) => (mesh(cyl(0, r * s, h * s, 14), dark, 'matte', g).position.y = y * s));
      } else {
        mesh(cyl(0.17 * s, 0.3 * s, 1.8 * s, 10), C.trunk, 'matte', g).position.y = 0.9 * s;
        mesh(new THREE.IcosahedronGeometry(1.2 * s, 3), leaf, 'matte', g).position.y = 2.45 * s;
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 0.5;
          mesh(new THREE.IcosahedronGeometry(0.8 * s, 3), leaf, 'matte', g).position.set(Math.cos(a) * 0.85 * s, 2.05 * s, Math.sin(a) * 0.85 * s);
        }
        mesh(new THREE.IcosahedronGeometry(0.72 * s, 3), leaf, 'matte', g).position.set(0.1 * s, 3.3 * s, 0.1 * s);
      }
    } else if (K.tree === 'blob') {
      mesh(lumpy(cyl(0.2 * s, 0.3 * s, 1.8 * s, 12), 0.05, 2, seed), C.trunk, 'matte', g).position.y = 0.9 * s;
      if (kind < 0.3) {
        mesh(lumpy(cyl(0, 1.4 * s, 2.0 * s, 18), 0.12, 1.4, seed), C.leaves[2], 'matte', g).position.y = 2.0 * s;
        mesh(lumpy(cyl(0, 1.0 * s, 1.6 * s, 18), 0.1, 1.4, seed + 1), C.leaves[2], 'matte', g).position.y = 3.0 * s;
      } else {
        const c = mesh(lumpy(sphere(1.3 * s, 32, 22), 0.16, 1.3, seed), leaf, 'matte', g);
        c.position.y = 2.55 * s;
        c.scale.set(1, 1.08, 1);
      }
    } else {
      mesh(cyl(0.2 * s, 0.22 * s, 1.9 * s, 16), C.trunk, 'wood', g).position.y = 0.95 * s;
      if (kind < 0.4) mesh(sphere(1.2 * s), leaf, 'paint', g).position.y = 2.6 * s;
      else if (kind < 0.75) mesh(cyl(0.05, 1.2 * s, 2.8 * s, 24), leaf, 'paint', g).position.y = 3.0 * s;
      else {
        const disc = mesh(cyl(1.3 * s, 1.3 * s, 0.5 * s, 32), leaf, 'paint', g);
        disc.rotation.x = Math.PI / 2;
        disc.position.y = 2.7 * s;
      }
    }
    return g;
  }

  function bush(x, z, s) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    root.add(g);
    const c = shadeHex(pick(C.leaves), -0.05);
    const role = K.tree === 'gumdrop' || K.tree === 'peg' ? 'paint' : 'matte';
    for (let i = 0; i < 3; i++) {
      const r = (0.55 + R() * 0.3) * s;
      const geo = K.lumpy ? lumpy(sphere(r, 20, 14), 0.06, 2, x + i) : K.tree === 'puff' ? new THREE.IcosahedronGeometry(r, 2) : sphere(r, 20, 14);
      mesh(geo, c, role, g).position.set((i - 1) * 0.55 * s, r * 0.7, (R() - 0.5) * 0.5 * s);
    }
  }

  function rock(x, z, s) {
    let geo;
    if (K.id === 'gummy') geo = sphere(0.7 * s, 20, 14);
    else if (K.id === 'wood') geo = box(1.1 * s, 0.8 * s, 0.9 * s, 0.12);
    else if (K.lumpy) geo = lumpy(new THREE.DodecahedronGeometry(0.75 * s, 1), 0.08, 2, x);
    else geo = new THREE.DodecahedronGeometry(0.75 * s, 0);
    const r = mesh(geo, C.rock, K.id === 'wood' ? 'paint' : 'matte');
    r.position.set(x, 0.25 * s, z);
    r.rotation.set(R(), R() * 6, R());
    r.scale.y = 0.7;
  }

  // keep the front straight readable from the board camera
  const frontClear = (x, z) => z > 12.5 && x > -12 && x < 19;
  let placed = 0;
  for (let tries = 0; tries < 2500 && placed < 38; tries++) {
    const x = (R() * 2 - 1) * 34;
    const z = (R() * 2 - 1) * 24;
    const s = 0.8 + R() * 0.45;
    if (frontClear(x, z) || !free(x, z, 1.3 * s, 0.8)) continue;
    tree(x, z, s);
    reserve(x, z, 1.4 * s);
    placed++;
  }
  placed = 0;
  for (let tries = 0; tries < 1500 && placed < 26; tries++) {
    const x = (R() * 2 - 1) * 34;
    const z = (R() * 2 - 1) * 24;
    if (!free(x, z, 0.9, 0.5) || (z > 14.5 && x > -7 && x < 10)) continue;
    bush(x, z, 0.8 + R() * 0.4);
    reserve(x, z, 1);
    placed++;
  }
  placed = 0;
  for (let tries = 0; tries < 800 && placed < 10; tries++) {
    const x = (R() * 2 - 1) * 34;
    const z = (R() * 2 - 1) * 24;
    if (!free(x, z, 0.8, 0.6) || inIsland(x, z, 7)) continue;
    rock(x, z, 0.7 + R() * 0.8);
    reserve(x, z, 0.9);
    placed++;
  }
  {
    const count = 170;
    const flat = K.id === 'wood';
    const headGeo = flat ? cyl(0.17, 0.17, 0.1, 10) : sphere(0.17, 12, 8);
    const heads = new THREE.InstancedMesh(headGeo, mat('#ffffff', flat ? 'paint' : 'matte'), count);
    const stems = new THREE.InstancedMesh(cyl(0.035, 0.035, 0.34, 6), mat(shadeHex(C.leaves[2], -0.08), flat ? 'wood' : 'matte'), count);
    const o = new THREE.Object3D();
    const cc = new THREE.Color();
    let n = 0;
    for (let tries = 0; tries < 6000 && n < count; tries++) {
      // flowers grow in little clumps
      const cx = (R() * 2 - 1) * 33;
      const cz = (R() * 2 - 1) * 23;
      if (!free(cx, cz, 0.3, 0.4)) continue;
      const color = pick(C.flowers);
      for (let k = 0; k < 6 && n < count; k++) {
        const x = cx + (R() - 0.5) * 1.6;
        const z = cz + (R() - 0.5) * 1.6;
        if (!free(x, z, 0.15, 0.4)) continue;
        const h = 0.8 + R() * 0.5;
        o.position.set(x, 0.17 * h, z);
        o.scale.set(1, h, 1);
        o.updateMatrix();
        stems.setMatrixAt(n, o.matrix);
        o.position.set(x, 0.36 * h, z);
        o.scale.set(1, 0.55, 1);
        o.updateMatrix();
        heads.setMatrixAt(n, o.matrix);
        heads.setColorAt(n++, cc.set(color));
      }
    }
    for (const m of [heads, stems]) {
      m.count = n;
      m.castShadow = false;
      m.receiveShadow = true;
      m.userData.noOutline = true;
      root.add(m);
    }
  }

  // --- bunting along the front straight -----------------------------------------------------------
  {
    const poles = [];
    for (const di of [-26, 4, 34, 64]) {
      const sp = S[(iStart + di + N) % N];
      const out = sp.n.clone().multiplyScalar(sp.n.dot(sp.p) > 0 ? 1 : -1);
      const p = sp.p.clone().addScaledVector(out, W / 2 + 1.8);
      if (!inIsland(p.x, p.z, 1.5)) continue;
      mesh(cyl(0.09, 0.11, 3.6, 10), C.post, K.id === 'wood' ? 'wood' : 'paint').position.set(p.x, 1.8, p.z);
      poles.push(new THREE.Vector3(p.x, 3.5, p.z));
    }
    let fi = 0;
    for (let k = 0; k < poles.length - 1; k++) {
      const a = poles[k];
      const b = poles[k + 1];
      const flags = 10;
      for (let i = 0; i < flags; i++) {
        const u = (i + 0.5) / flags;
        const p = a.clone().lerp(b, u);
        p.y -= Math.sin(u * Math.PI) * 0.9;
        const s = new THREE.Shape();
        s.moveTo(-0.32, 0);
        s.lineTo(0.32, 0);
        s.lineTo(0, -0.6);
        s.closePath();
        const f = mesh(new THREE.ShapeGeometry(s), C.crowd[fi++ % C.crowd.length], 'paint', root, { side: THREE.DoubleSide });
        f.position.copy(p);
        f.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) - Math.PI / 2;
        f.userData.noOutline = true;
      }
    }
  }

  // --- clouds and little floating islands ---------------------------------------------------------
  function cloud(x, y, z, s) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    root.add(g);
    const parts = [
      [0, 0, 0, 2.2],
      [2.2, -0.4, 0.3, 1.6],
      [-2.3, -0.5, -0.2, 1.5],
      [0.9, 1.2, -0.3, 1.5],
      [-1, 0.9, 0.4, 1.3],
      [3.6, -0.8, 0, 1.0],
      [-3.7, -0.9, 0.1, 0.95],
    ];
    for (const [px, py, pz, r] of parts) {
      const geo = K.lumpy ? lumpy(sphere(r, 24, 16), 0.12, 1, px) : K.tree === 'puff' ? new THREE.IcosahedronGeometry(r, 3) : sphere(r, 26, 18);
      const m = mesh(geo, C.cloud, K.id === 'gummy' || K.id === 'wood' ? 'paint' : 'matte', g);
      m.position.set(px, py, pz);
      m.castShadow = false;
      if (K.id === 'wood') m.scale.z = 0.35;
    }
    g.scale.y = s * 0.8;
    const ph = R() * 6;
    anim.push((dt, t) => (g.position.y = y + Math.sin(t * 0.6 + ph) * 0.4));
  }
  cloud(-30, 15, -36, 1.4);
  cloud(8, 19, -44, 1.9);
  cloud(38, 12, -28, 1.2);
  cloud(-48, 3, 4, 1.15);
  cloud(47, -3, 12, 1.3);
  cloud(-26, -9, 32, 1.0);
  cloud(20, -12, 34, 1.1);

  for (const [x, y, z, a, b, withTree] of [
    [-49, -7, -16, 4.2, 3.4, true],
    [50, -10, -9, 3.4, 2.8, false],
  ]) {
    islandMesh(a, b, 2.6, 1.4, 0.6, { x, y, z, under: 5, wob: 0 });
    if (withTree) {
      const t = tree(x, z, 1);
      t.position.y = y;
    } else {
      rock(x, z, 1.2);
      root.children[root.children.length - 1].position.y = y + 0.3;
    }
  }

  if (K.outline) addOutlines(root, { color: K.outline.color, px: K.outline.px });

  const p1 = cars[0].position.clone();
  return {
    root,
    cars,
    anna,
    views: {
      world: { pos: [0, 31, 76], look: [0, -6, 0], fov: 36 },
      board: { pos: [p1.x, p1.y + 30, p1.z + 27.5], look: [p1.x, p1.y, p1.z], fov: 42 },
      close: { pos: [-5, 6.6, 30.5], look: [-3.2, 1.5, 13], fov: 44 },
    },
    update(dt, t) {
      for (const f of anim) f(dt, t);
    },
  };
}
