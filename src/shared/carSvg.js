// The drivers' vehicles from the side, drawn for the phones and the big screen's lists. They are the
// wooden toys of src/host/world/model/toys.js, in the same measures: z forwards (to the right) and
// y up from the ground, so an outline can be copied from one to the other.
import { tyreHex } from './constants.js';

const BEECH = '#e3bd89';
const BRASS = '#d9a441';
const SHINE = '#fbe6a6';
const LEATHER = '#7a4a30';
const TYRE = '#29242a';
const INKY = '#1d1518';
const CARD = '#f7f0e1';
const TROUSERS = '#43537a';
const RED = '#d8202c';
const INSIDE = '#38251f'; // behind a window
const RIM = ' stroke="#fff" stroke-opacity=".16" stroke-width=".9"'; // (so that a tyre shows on a dark screen)
const SKIN = ['#f3d3b0', '#eec59d', '#c98f64', '#96643f', '#f7dcc0'];

let uid = 0;

/**
 * Side-view SVG of a driver's vehicle (facing right). Used for the phone garage
 * preview and as player avatars in the host HUD. `car` = { type, primary, accent,
 * livery, number, tyre, helmet }.
 */
export function carSvg(car, { width = 120, number = true } = {}) {
  const draw = { van, estate, bike, scooter }[car?.type] || formula;
  const { view = '0 0 220 90', shadow, inner } = draw({ ...car, primary: paint(car.primary), accent: paint(car.accent), helmet: paint(car.helmet) }, number, 'c' + uid++);
  return `<svg class="car-svg" viewBox="${view}" width="${width}" height="${(width * 90) / 220}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="${shadow[0]}" cy="85" rx="${shadow[1]}" ry="4.2" fill="#000" opacity=".32"/>${inner}</svg>`;
}

/** Paint: very dark colours are lifted a little, so that the shape still shows. */
function paint(hex) {
  const c = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) || 0);
  const lift = Math.max(0, 62 - (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11)) * 0.6;
  return `#${c.map((v) => Math.min(255, Math.round(v + lift)).toString(16).padStart(2, '0')).join('')}`;
}

const f = (v) => +v.toFixed(1);

/** A drawing board in the toy's own measures: `scale` px to a unit, z0 in the middle; `stretch`: a little longer than life. */
function board(scale, z0, stretch = 1) {
  const X = (z) => f(110 + (z - z0) * scale * stretch);
  const Y = (y) => f(84 - y * scale);
  /** An outline [[z, y, corner radius], ...], its corners rounded off. */
  const d = (points) => {
    const n = points.length;
    const to = ([z, y], [a, b], r) => {
      const l = Math.hypot(a - z, b - y) || 1;
      const t = Math.min(r, l / 2) / l;
      return `${X(z + (a - z) * t)} ${Y(y + (b - y) * t)}`;
    };
    return `M${points.map((q, i) => (q[2] ? `${to(q, points[(i + n - 1) % n], q[2])}Q${X(q[0])} ${Y(q[1])} ${to(q, points[(i + 1) % n], q[2])}` : `${X(q[0])} ${Y(q[1])}`)).join('L')}Z`;
  };
  const line = (points) => `M${points.map(([z, y]) => `${X(z)} ${Y(y)}`).join('L')}`;
  return {
    X,
    Y,
    d,
    px: (r) => f(r * scale),
    fill: (points, color, more = '') => `<path d="${d(points)}" fill="${color}"${more}/>`,
    /** A stroke along the points: r units thick on either side. */
    rod: (points, r, color, more = '') => `<path d="${line(points)}" fill="none" stroke="${color}" stroke-width="${f(r * 2 * scale)}"${more}/>`,
    dot: (z, y, r, color, more = '') => `<circle cx="${X(z)}" cy="${Y(y)}" r="${f(r * scale)}" fill="${color}"${more}/>`,
    /** Part of a circle round (z, y), from angle a to b (anticlockwise from straight ahead). */
    arc: (z, y, r, a, b, w, color) => `<path d="M${X(z + Math.cos(a) * r)} ${Y(y + Math.sin(a) * r)}A${f(r * scale)} ${f(r * scale)} 0 0 0 ${X(z + Math.cos(b) * r)} ${Y(y + Math.sin(b) * r)}" fill="none" stroke="${color}" stroke-width="${f(w * 2 * scale)}"/>`,
  };
}
const box = (z0, z1, y0, y1, r = 0) => [[z0, y0, r], [z1, y0, r], [z1, y1, r], [z0, y1, r]];

/** Painted wood: the outline in a colour with whatever is painted on it, lighter on top and darker below. */
function wood(b, id, outline, color, on = '') {
  const path = b.d(outline);
  return `<clipPath id="${id}"><path d="${path}"/></clipPath><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
    <path d="${path}" fill="${color}"/><g clip-path="url(#${id})">${on}</g><path d="${path}" fill="url(#${id}g)" stroke="#fff" stroke-opacity=".2"/>`;
}
/** A window sawn right through: bare wood in the cut, then whatever is seen inside. */
const sawn = (b, id, outline, inside = '') =>
  `<clipPath id="${id}"><path d="${b.d(outline)}"/></clipPath><path d="${b.d(outline)}" fill="${INSIDE}"/><g clip-path="url(#${id})">${inside}</g><path d="${b.d(outline)}" fill="none" stroke="${BEECH}" stroke-width="1.7"/>`;

/** A turned wheel: painted tyre, a disc of beech with holes drilled in it, a brass cap. */
function wheel(b, z, r, { ring, wall, face = BEECH, holes = 5, rim = 0.64 } = {}) {
  const hole = Array.from({ length: holes }, (_, k) => {
    const a = (k / holes) * Math.PI * 2 - 1.57;
    return b.dot(z + Math.cos(a) * r * 0.42, r + Math.sin(a) * r * 0.42, r * 0.1, '#5a3a24');
  }).join('');
  return `${b.dot(z, r, r, TYRE, RIM)}${wall ? b.dot(z, r, r * 0.86, wall) : ''}${ring ? b.dot(z, r, r * 0.8, 'none', ` stroke="${ring}" stroke-width="${b.px(r * 0.13)}"`) : ''}
    ${b.dot(z, r, r * rim, face, ` stroke="#000" stroke-opacity=".28" stroke-width=".8"`)}${hole}${b.dot(z, r, r * 0.21, BRASS)}${b.dot(z - r * 0.06, r + r * 0.07, r * 0.08, SHINE)}
    ${b.arc(z, r, r * 0.92, 1.75, 2.75, r * 0.03, 'rgba(255,255,255,.22)')}`;
}

/** The number on its round paper label. */
function roundel(b, car, z, y, r) {
  const n = Number(car.number) || 0;
  const px = r * b.px(1);
  return `${b.dot(z, y, r, CARD)}${b.dot(z, y, r * 0.86, 'none', ` stroke="${INKY}" stroke-width="${f(px * 0.09)}"`)}
    <text x="${b.X(z)}" y="${f(b.Y(y) + px * 0.41)}" text-anchor="middle" font-family="Saira, system-ui, sans-serif" font-weight="800" font-style="italic" font-size="${f(px * (n > 9 ? 1.12 : 1.3))}" fill="${INKY}">${n}</text>`;
}

/** A suitcase with two straps, standing at height y. */
const suitcase = (b, z, y, w, h, color, strap) =>
  b.fill(box(z - w / 2, z + w / 2, y, y + h, 0.04), color) + [-0.27, 0.27].map((k) => b.fill(box(z + w * k - 0.022, z + w * k + 0.022, y, y + h), strap)).join('');

/** A peg doll's head at a window, in a knitted hat. */
const passenger = (b, z, y, r, skin, coat, hat) =>
  `${b.dot(z, y - r * 2.1, r * 1.6, coat)}${b.dot(z, y, r, skin)}${b.fill([[z - r * 1.06, y + r * 0.1, r * 0.3], [z + r * 1.06, y + r * 0.34, r * 0.3], [z + r * 0.8, y + r * 1.5, r], [z - r * 0.9, y + r * 1.4, r]], hat)}${b.dot(z + r * 0.55, y - r * 0.05, r * 0.14, INKY)}`;

// ==================================================================== formula car
function formula(car, number, id) {
  const b = board(62, 0.2);
  const { primary: P, accent: A, livery: L } = car;
  const tub = [[-1.26, 0.3, 0.04], [-1.21, 0.22, 0.06], [-0.6, 0.15, 0.2], [0.6, 0.14, 0.2], [1.5, 0.165, 0.2], [1.75, 0.2, 0.05], [1.76, 0.31, 0.05], [1.05, 0.435, 0.3], [0.25, 0.575, 0.2], [-0.2, 0.595, 0.2], [-0.6, 0.55, 0.2], [-1.0, 0.45, 0.2]];
  const cover = [[0.03, 0.55], [0.02, 0.885, 0.07], [-0.12, 0.89, 0.08], [-0.7, 0.71, 0.2], [-1.16, 0.45, 0.05], [-1.0, 0.4, 0.1]];
  const pod = [[0.36, 0.2, 0.05], [0.37, 0.475, 0.06], [-0.05, 0.5, 0.2], [-0.5, 0.43, 0.2], [-0.86, 0.27, 0.05], [-0.4, 0.165, 0.2]];
  const onTub = {
    split: b.fill(box(0.86, 1.8, 0, 1), A),
    stripe: b.rod([[0.46, 0.505], [1.05, 0.395], [1.7, 0.275]], 0.034, A),
    arrow: [1.13, 1.33, 1.53].map((z) => b.fill([[z - 0.2, 0.1], [z - 0.08, 0.1], [z + 0.08, 0.5], [z - 0.04, 0.5]], A)).join(''),
  }[L];
  return {
    shadow: [110, 98],
    inner: `
    ${b.rod([[-1.0, 0.42], [-1.12, 0.8]], 0.02, BRASS)}
    ${b.fill([[-0.34, 0.8], [-1.13, 0.5], [-1.15, 0.74, 0.05], [-0.72, 0.93, 0.1]], L === 'arrow' || L === 'stripe' ? A : P)}
    ${b.fill([[-1.36, 0.66, 0.05], [-1.02, 0.62, 0.08], [-0.92, 1.03, 0.05], [-1.36, 1.05, 0.05]], L === 'split' ? P : A)}
    ${b.rod([[-1.3, 0.96], [-0.99, 0.93]], 0.012, 'rgba(0,0,0,.3)')}${b.rod([[-1.3, 0.81], [-1.06, 0.79]], 0.012, 'rgba(0,0,0,.3)')}
    ${b.fill(box(-1.16, 1.0, 0.1, 0.165, 0.03), BEECH)}
    ${b.dot(0.12, 0.735, 0.152, car.helmet)}${b.arc(0.12, 0.735, 0.125, 0.75, 2.9, 0.026, A)}
    ${b.fill([[0.15, 0.68, 0.03], [0.272, 0.68, 0.03], [0.268, 0.785, 0.03], [0.13, 0.785, 0.03]], INKY)}
    ${wood(b, `${id}a`, tub, P, onTub)}
    ${wood(b, `${id}b`, cover, P, L === 'stripe' ? b.rod([[-0.02, 0.84], [-0.3, 0.8], [-1.05, 0.5]], 0.034, A) : '')}
    ${b.rod([[-0.02, 0.585], [0.42, 0.565]], 0.024, LEATHER)}
    ${b.rod([[0.0, 0.62], [0.1, 0.74], [0.24, 0.79], [0.39, 0.803]], 0.017, BRASS)}${b.rod([[0.39, 0.8], [0.455, 0.7], [0.5, 0.55]], 0.017, BRASS)}
    ${b.rod([[0.5, 0.54], [0.5, 0.6]], 0.01, BRASS)}${b.dot(0.5, 0.63, 0.042, A)}
    ${wood(b, `${id}c`, pod, L === 'split' ? A : P)}${b.fill([[0.33, 0.24, 0.05], [0.375, 0.24, 0.05], [0.38, 0.42, 0.05], [0.33, 0.42, 0.05]], INKY)}
    ${b.dot(-1.27, 0.3, 0.04, RED)}
    ${b.fill(box(1.34, 1.77, 0.09, 0.14, 0.03), A)}${b.fill([[1.26, 0.075, 0.03], [1.68, 0.075, 0.04], [1.6, 0.27, 0.05], [1.26, 0.3, 0.05]], P, ' stroke="#fff" stroke-opacity=".25"')}
    ${number ? roundel(b, car, -0.3, 0.66, 0.15) : ''}
    ${wheel(b, -0.85, 0.32, { ring: tyreHex(car.tyre) })}${wheel(b, 1.0, 0.27, { ring: tyreHex(car.tyre) })}`,
  };
}

// ==================================================================== camper van
function van(car, number, id) {
  const b = board(43, 0, 1.2);
  const { primary: P, accent: A, livery: L } = car;
  const win = (z0, z1, o = 0) => [[z0, 1.15, 0.05], [z1, 1.15, 0.05], [z1 - o, 1.58, 0.07], [z0, 1.58, 0.07]];
  const curtain = (z, dir) => b.fill([[z, 1.6], [z + dir * 0.17, 1.6], [z + dir * 0.1, 1.38], [z + dir * 0.13, 1.1], [z, 1.1]], '#b8463c');
  const luggage =
    L === 'surf'
      ? `${b.fill([[-1.34, 1.9, 0.05], [0.9, 1.9, 0.2], [1.12, 1.99, 0.03], [0.8, 1.98, 0.2], [-1.3, 1.97, 0.05]], CARD)}${b.rod([[-1.24, 1.935], [0.86, 1.945]], 0.014, P)}${[0.3, -0.62].map((z) => b.rod([[z, 1.88], [z, 1.99]], 0.02, LEATHER)).join('')}`
      : `${suitcase(b, 0.16, 1.9, 0.46, 0.22, '#a8683a', LEATHER)}${suitcase(b, -0.38, 1.9, 0.5, 0.18, '#4f7f86', '#e8b53a')}${b.dot(-0.84, 2.0, 0.1, '#c94f3d')}${b.dot(-0.84, 2.0, 0.045, '#8f3226')}`;
  const arch = [0.98, -1.0].map((z) => b.dot(z, 0.33, 0.41, 'rgba(0,0,0,.5)')).join('');
  return {
    view: '0 -10 220 100',
    shadow: [110, 88],
    inner: `
    ${luggage}${b.rod([[-1.0, 1.88], [0.62, 1.88]], 0.022, BRASS)}${[0.56, -0.2, -0.94].map((z) => b.rod([[z, 1.78], [z, 1.88]], 0.018, BRASS)).join('')}
    ${wood(b, `${id}a`, [[-1.5, 0.96], [1.5, 0.96], [1.34, 1.8, 0.36], [-1.42, 1.8, 0.3]], L === 'solid' ? P : A)}
    ${sawn(b, `${id}w`, win(0.72, 1.25, 0.08), passenger(b, 0.97, 1.33, 0.125, SKIN[0], '#2f6f86', '#a3182c'))}
    ${sawn(b, `${id}x`, win(0.12, 0.6), passenger(b, 0.35, 1.28, 0.11, SKIN[2], '#7a4a86', '#4f8a5f'))}
    ${sawn(b, `${id}y`, win(-0.48, 0), curtain(-0.48, 1) + curtain(0, -1))}${sawn(b, `${id}z`, win(-1.12, -0.6), curtain(-1.12, 1) + curtain(-0.6, -1))}
    ${wood(b, `${id}b`, [[-1.5, 0.3, 0.12], [1.52, 0.3, 0.16], [1.5, 1.0], [-1.5, 1.0]], P, `${L === 'stripe' ? b.fill(box(-1.6, 1.6, 0.655, 0.785), A) : ''}${arch}`)}
    ${b.rod([[-1.5, 0.98], [1.5, 0.98]], 0.026, CARD)}
    ${[0.68, 0.06].map((z) => b.rod([[z, 0.44], [z, 0.9]], 0.007, 'rgba(0,0,0,.35)')).join('')}${b.rod([[0.44, 0.86], [0.56, 0.86]], 0.02, BRASS)}
    ${b.fill([[1.44, 0.63, 0.03], [1.55, 0.67, 0.06], [1.55, 0.85, 0.06], [1.44, 0.89, 0.03]], '#fff2cf', ` stroke="${BRASS}" stroke-width="1.6"`)}${b.dot(-1.49, 0.68, 0.055, RED)}${b.dot(1.5, 0.53, 0.04, '#e8872a')}
    ${b.fill(box(1.42, 1.62, 0.28, 0.41, 0.05), CARD)}${b.fill(box(-1.62, -1.42, 0.28, 0.41, 0.05), CARD)}
    ${wheel(b, -1.0, 0.33, { wall: CARD, face: P, rim: 0.54, holes: 0 })}${wheel(b, 0.98, 0.33, { wall: CARD, face: P, rim: 0.54, holes: 0 })}
    ${number ? roundel(b, car, 0.36, 0.67, 0.21) : ''}`,
  };
}

// ==================================================================== classic estate
function estate(car, number, id) {
  const b = board(62, -0.03);
  const { primary: P, accent: A } = car;
  const striped = car.livery === 'stripe';
  const [y0, y1] = [0.665, 0.92];
  const arch = [0.84, -0.84].map((z) => b.dot(z, 0.202, 0.255, 'rgba(0,0,0,.5)')).join('');
  const wheels = { ring: A, rim: 0.66, holes: 6 };
  return {
    shadow: [110, 96],
    inner: `
    ${striped ? '' : `${b.rod([[-1.2, 1.12], [0.06, 1.12], [0.2, 1.18]], 0.014, '#c94f3d')}${suitcase(b, -0.28, 1.1, 0.36, 0.16, '#4f7f86', '#e8b53a')}${b.dot(-0.92, 1.175, 0.078, '#c9a86a')}${b.dot(-0.92, 1.175, 0.036, '#96774a')}`}
    ${b.rod([[-1.26, 1.075], [0.1, 1.075]], 0.017, A)}${[0.05, -0.58, -1.2].map((z) => b.rod([[z, 0.99], [z, 1.075]], 0.014, BRASS)).join('')}
    ${wood(b, `${id}a`, [[-1.475, 0.57], [0.64, 0.57], [0.24, 1.005, 0.09], [-1.36, 1.02, 0.09]], P, striped ? b.rod([[-1.4, 1.0], [0.22, 0.99]], 0.03, A) : '')}
    ${sawn(b, `${id}w`, [[-0.18, y0, 0.03], [0.44, y0, 0.02], [0.2, y1, 0.04], [-0.18, y1, 0.04]], passenger(b, 0.05, 0.79, 0.078, SKIN[1], '#4f8a5f', '#e6b04e'))}
    ${sawn(b, `${id}x`, [[-0.7, y0, 0.03], [-0.25, y0, 0.03], [-0.25, y1, 0.04], [-0.7, y1, 0.04]])}
    ${sawn(b, `${id}y`, [[-1.32, y0, 0.03], [-0.77, y0, 0.03], [-0.77, y1, 0.04], [-1.27, y1, 0.04]], suitcase(b, -1.03, 0.66, 0.36, 0.16, '#a8683a', LEATHER))}
    ${wood(b, `${id}b`, [[-1.5, 0.17, 0.05], [1.38, 0.17, 0.05], [1.41, 0.53, 0.07], [0.62, 0.605, 0.1], [-1.5, 0.605, 0.03]], P, `${striped ? b.rod([[0.64, 0.585], [1.38, 0.518]], 0.024, A) : ''}${b.fill([[-1.6, 0.468], [1.5, 0.445], [1.5, 0.49], [-1.6, 0.513]], A)}${arch}`)}
    ${[-0.215, 0.46].map((z) => b.rod([[z, 0.24], [z, 0.6]], 0.006, 'rgba(0,0,0,.35)')).join('')}${b.rod([[-0.12, 0.558], [-0.03, 0.558]], 0.014, BRASS)}
    ${b.rod([[0.4, 0.62], [0.45, 0.67]], 0.01, BRASS)}${b.dot(0.46, 0.69, 0.038, A, ' stroke="#000" stroke-opacity=".25" stroke-width=".7"')}
    ${b.fill([[1.35, 0.35, 0.02], [1.42, 0.37, 0.04], [1.42, 0.47, 0.04], [1.35, 0.49, 0.02]], '#fff2cf', ` stroke="${BRASS}" stroke-width="1.5"`)}${b.fill(box(-1.52, -1.45, 0.35, 0.55, 0.02), RED)}
    ${b.fill(box(1.3, 1.47, 0.18, 0.27, 0.03), TYRE)}${b.fill(box(-1.58, -1.4, 0.18, 0.27, 0.03), TYRE)}${b.rod([[1.33, 0.245], [1.45, 0.245]], 0.01, A)}${b.rod([[-1.56, 0.245], [-1.42, 0.245]], 0.01, A)}
    ${wheel(b, -0.84, 0.205, wheels)}${wheel(b, 0.84, 0.205, wheels)}
    ${number ? roundel(b, car, 0.13, 0.37, 0.155) : ''}`,
  };
}

// ==================================================================== the riders
/** A peg doll with limbs of dowel; near and far: [knee, foot]. Drawn in two goes, with the vehicle between the legs. */
function rider(b, car, { hips, shoulders, elbow, hand, near, far }) {
  const { primary: P, accent: A } = car;
  const skin = SKIN[(Number(car.number) || 0) % SKIN.length];
  const leg = ([knee, foot], color, shoe) =>
    `${b.rod([hips, knee], 0.078, color)}${b.rod([knee, foot], 0.062, color)}${b.fill([[foot[0] - 0.09, foot[1] - 0.09, 0.03], [foot[0] + 0.17, foot[1] - 0.09, 0.03], [foot[0] + 0.15, foot[1] - 0.01, 0.05], [foot[0] + 0.02, foot[1] + 0.05, 0.04], [foot[0] - 0.09, foot[1] + 0.04, 0.03]], shoe)}`;
  const [z, y] = shoulders;
  const lean = Math.atan2(z - hips[0], y - hips[1]);
  const head = [z + Math.sin(lean) * 0.15 + 0.02, y + Math.cos(lean) * 0.15 + 0.075];
  const r = b.px(0.165);
  const [hx, hy] = [b.X(head[0]), b.Y(head[1])];
  return {
    behind: leg(far, '#313e5e', '#593220'),
    front: `
    ${leg(near, TROUSERS, '#8a4f30')}
    ${b.rod([hips, shoulders], 0.155, A)}${b.rod([hips, [hips[0] + Math.sin(lean) * 0.05, hips[1] + Math.cos(lean) * 0.05]], 0.158, TROUSERS)}
    ${b.fill([[z - 0.02, y + 0.13, 0.03], [z - 0.2, y + 0.1, 0.1], [z - 0.42, y + 0.2, 0.03], [z - 0.38, y + 0.08, 0.03], [z - 0.18, y - 0.01, 0.1], [z + 0.02, y + 0.03, 0.03]], P)}${b.rod([[z - 0.07, y + 0.075], [z + 0.1, y + 0.045]], 0.052, P)}
    ${b.rod([[z + 0.01, y - 0.05], elbow, hand], 0.053, A, ' stroke-opacity="1"')}${b.rod([[z + 0.01, y - 0.05], elbow], 0.053, 'rgba(0,0,0,.14)')}${b.dot(...hand, 0.056, skin)}
    <g transform="rotate(${f((lean * 57.3) / 5)} ${hx} ${hy})"><circle cx="${hx}" cy="${hy}" r="${r}" fill="${skin}"/><circle cx="${f(hx + r * 0.96)}" cy="${f(hy + r * 0.12)}" r="${f(r * 0.13)}" fill="${skin}"/>
      <circle cx="${f(hx + r * 0.62)}" cy="${f(hy - r * 0.02)}" r="${f(r * 0.12)}" fill="${INKY}"/><circle cx="${f(hx + r * 0.42)}" cy="${f(hy + r * 0.34)}" r="${f(r * 0.17)}" fill="#d9785f" opacity=".75"/>
      <path d="M${f(hx - r * 1.12)} ${f(hy - r * 0.08)}A${f(r * 1.12)} ${f(r * 1.12)} 0 0 1 ${f(hx + r * 1.06)} ${f(hy - r * 0.34)}Q${hx} ${f(hy - r * 0.06)} ${f(hx - r * 1.12)} ${f(hy - r * 0.08)}Z" fill="${car.helmet}" stroke="#000" stroke-opacity=".18" stroke-width=".7"/>
      <path d="M${f(hx - r * 0.72)} ${f(hy - r * 0.62)}A${f(r * 0.95)} ${f(r * 0.95)} 0 0 1 ${f(hx + r * 0.62)} ${f(hy - r * 0.7)}" fill="none" stroke="${car.helmet.toLowerCase() > '#e8' ? P : CARD}" stroke-width="${f(r * 0.2)}"/></g>`,
  };
}

/** A thin wheel: tyre, wooden rim, wire spokes. */
const spoked = (b, z, r) =>
  `${b.dot(z, r, r * 1.02, 'none', RIM)}${b.dot(z, r, r * 0.95, 'none', ` stroke="${TYRE}" stroke-width="${b.px(0.055)}"`)}${b.dot(z, r, r * 0.86, 'none', ` stroke="${BEECH}" stroke-width="${b.px(0.034)}"`)}
  ${[0.3, 0.82, 1.35, 1.87, 2.4, 2.92].map((a) => b.rod([[z + Math.cos(a) * r * 0.82, r + Math.sin(a) * r * 0.82], [z - Math.cos(a) * r * 0.82, r - Math.sin(a) * r * 0.82]], 0.008, BRASS)).join('')}${b.dot(z, r, 0.045, BRASS)}`;

// ==================================================================== bicycle
function bike(car, number) {
  const b = board(53, -0.1);
  const { primary: P, accent: A } = car;
  const tube = (points, r = 0.03) => b.rod(points, r, P);
  const man = rider(b, car, { hips: [-0.44, 1.12], shoulders: [0, 1.5], elbow: [0.04, 1.15], hand: [0.33, 1.16], near: [[-0.12, 0.79], [-0.01, 0.36]], far: [[-0.03, 0.91], [-0.27, 0.52]] });
  return {
    view: '0 -18 220 108',
    shadow: [110, 60],
    inner: `
    ${man.behind}${spoked(b, -0.828, 0.35)}${spoked(b, 0.619, 0.35)}
    ${b.arc(-0.828, 0.35, 0.4, 0.35, 2.7, 0.016, P)}${b.arc(0.619, 0.35, 0.4, 0.75, 2.5, 0.016, P)}
    ${b.rod([[-0.98, 0.77], [-0.828, 0.35]], 0.01, BRASS)}${b.rod([[-1.04, 0.785], [-0.66, 0.785]], 0.016, BEECH)}${b.dot(-0.86, 0.865, 0.072, '#c9a86a')}${b.dot(-0.86, 0.865, 0.034, '#96774a')}${b.dot(-1.17, 0.66, 0.036, RED)}
    ${tube([[-0.14, 0.35], [-0.828, 0.35], [-0.4, 0.83]], 0.019)}${tube([[-0.14, 0.35], [-0.41, 0.88]], 0.032)}${tube([[-0.385, 0.83], [0, 0.9], [0.4, 0.95]])}${tube([[-0.14, 0.35], [0.14, 0.55], [0.44, 0.82]], 0.034)}
    ${tube([[0.47, 0.76], [0.41, 1.0]], 0.042)}${tube([[0.48, 0.75], [0.54, 0.55], [0.619, 0.35]], 0.022)}
    ${b.rod([[-0.39, 0.86], [-0.46, 1.0]], 0.02, BRASS)}${b.fill([[-0.64, 1.0, 0.03], [-0.3, 0.99, 0.02], [-0.3, 1.03, 0.02], [-0.6, 1.065, 0.04]], LEATHER)}
    ${b.rod([[0.415, 0.99], [0.4, 1.13]], 0.022, BRASS)}
    ${b.fill(box(0.56, 0.73, 0.94, 1.12, 0.02), A)}${b.rod([[0.645, 0.95], [0.645, 1.13]], 0.015, '#eeb54c')}
    ${b.fill([[0.545, 0.84, 0.03], [0.74, 0.84, 0.03], [0.775, 1.04], [0.51, 1.04]], '#c99a5b')}${b.rod([[0.51, 1.04], [0.775, 1.04]], 0.016, '#a87640')}
    ${b.dot(-0.14, 0.36, 0.1, BRASS)}${b.dot(-0.14, 0.36, 0.05, P)}${b.rod([[-0.14, 0.36], [-0.01, 0.28]], 0.015, BRASS)}
    ${man.front}${b.rod([[0.27, 1.125], [0.4, 1.13]], 0.026, LEATHER)}${b.dot(0.31, 1.17, 0.052, SKIN[(Number(car.number) || 0) % SKIN.length])}
    ${number ? roundel(b, car, 0.645, 0.92, 0.15) : ''}`,
  };
}

// ==================================================================== e-scooter
function scooter(car, number) {
  const b = board(57, 0.02);
  const { primary: P, accent: A } = car;
  const man = rider(b, car, { hips: [-0.06, 0.98], shoulders: [0.05, 1.45], elbow: [0.06, 1.1], hand: [0.33, 1.19], near: [[0.29, 0.69], [0.13, 0.3]], far: [[0.12, 0.57], [-0.22, 0.3]] });
  const wheels = { ring: A, rim: 0.6, holes: 0 };
  return {
    view: '0 -32 220 122',
    shadow: [110, 46],
    inner: `
    ${man.behind}${b.arc(-0.44, 0.12, 0.16, 0.9, 2.9, 0.014, P)}${b.dot(-0.61, 0.2, 0.028, RED)}
    ${b.fill([[-0.4, 0.13, 0.03], [0.34, 0.13, 0.05], [0.44, 0.3, 0.02], [0.38, 0.33, 0.02], [0.28, 0.21, 0.06], [-0.4, 0.21, 0.03]], P, ' stroke="#fff" stroke-opacity=".2"')}
    ${b.rod([[-0.36, 0.215], [0.24, 0.215]], 0.012, '#4a4346')}${b.fill([[-0.47, 0.095, 0.02], [-0.3, 0.14, 0.02], [-0.3, 0.19, 0.02], [-0.47, 0.145, 0.02]], BRASS)}
    ${b.rod([[0.45, 0.2], [0.48, 0.12]], 0.02, BRASS)}${b.rod([[0.45, 0.2], [0.345, 1.15]], 0.036, P)}
    ${[[0.24, 0.446], [0.56, 0.41], [1.1, 0.35]].map(([y, z]) => b.rod([[z - 0.032, y - 0.004], [z + 0.032, y + 0.004]], 0.018, BRASS)).join('')}
    ${b.fill([[0.38, 0.93, 0.02], [0.45, 0.94, 0.03], [0.44, 1.04, 0.03], [0.37, 1.04, 0.02]], '#fff2cf', ` stroke="${BRASS}" stroke-width="1.2"`)}
    ${wheel(b, -0.44, 0.12, wheels)}${wheel(b, 0.48, 0.12, wheels)}
    ${man.front}${b.rod([[0.28, 1.16], [0.39, 1.16]], 0.032, LEATHER)}${b.dot(0.32, 1.2, 0.05, SKIN[(Number(car.number) || 0) % SKIN.length])}
    ${number ? `${b.dot(0.44, 0.76, 0.158, A)}${roundel(b, car, 0.44, 0.76, 0.136)}` : ''}`,
  };
}

/** Small inline icons in the palette's gold. */
export const icons = {
  trophy: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 3h10v2h3v3a5 5 0 0 1-4.6 5A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A5 5 0 0 1 8.6 13 5 5 0 0 1 4 8V5h3V3Zm-1 4v1a3 3 0 0 0 1.8 2.7A7 7 0 0 1 7 7H6Zm11 0a7 7 0 0 1-.8 3.7A3 3 0 0 0 18 8V7h-1Z"/></svg>`,
  coin: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="currentColor"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.6"/><path d="M12 8.5v7" stroke="rgba(0,0,0,.35)" stroke-width="2" stroke-linecap="round"/></svg>`,
  // Team radio cards
  turbo: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 2 4.5 13.5h6L9.5 22l9-11.5h-6L13.5 2Z"/></svg>`,
  tow: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M12 9a5.5 5.5 0 1 0 5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="m15 12.5 2.5 2 2-2.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  magnet: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h4.5v9a2.5 2.5 0 0 0 5 0V3H19v9a7 7 0 0 1-14 0V3Z" fill="currentColor"/><path d="M5 3h4.5v3.5H5zM14.5 3H19v3.5h-4.5z" fill="#ECECEC"/></svg>`,
  flag: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18" stroke="currentColor" stroke-width="2"/><path d="M6 4h13v10H6z" fill="#fff"/><path d="M6 4h3.25v2.5H6zm6.5 0h3.25v2.5H12.5zM9.25 6.5h3.25V9H9.25zm6.5 0H19V9h-3.25zM6 9h3.25v2.5H6zm6.5 0h3.25v2.5H12.5zM9.25 11.5h3.25V14H9.25zm6.5 0H19V14h-3.25z" fill="#150F11"/></svg>`,
};
