// Boten Anna, the race director: 2D art (SVG) for panels, speech bubbles and phones.
// The 3D model (src/host/world/anna.js) shares these colours.

export const ANNA = {
  grey: '#a9a9ad',
  greyDark: '#8e8e93',
  greyLight: '#c9c9cc',
  ink: '#151317',
  eye: '#30287e',
  eyeRing: '#d3121f',
  tie: '#8c1421',
  hand: '#1d1c20',
  teeth: '#f4f2ee',
  b: '#2c2a8c',
  a: '#c8102e',
};

// Arms per pose, in viewBox units: shoulder → elbow → hand, with the glove's angle (deg).
// "R" is Anna's left hand side on screen (viewer's right).
const ARMS = {
  idle: { R: [[188, 168], [200, 204], [200, 240], 0], L: [[72, 168], [60, 204], [60, 240], 0] },
  wave: { R: [[188, 168], [214, 136], [220, 96], 180], L: [[72, 168], [60, 204], [60, 240], 0], wave: true },
  cheer: { R: [[188, 168], [214, 130], [228, 92], 165], L: [[72, 168], [44, 132], [30, 94], 195] },
  point: { R: [[188, 168], [218, 172], [246, 166], -95], L: [[72, 168], [60, 204], [60, 240], 0] },
  present: { R: [[188, 168], [214, 196], [244, 184], -70], L: [[72, 168], [60, 204], [60, 240], 0] },
  think: { R: [[188, 168], [200, 206], [168, 166], 150], L: [[72, 168], [84, 206], [150, 210], -100] },
  shrug: { R: [[188, 168], [210, 200], [232, 174], -150], L: [[72, 168], [50, 200], [28, 174], 150] },
};

const k = (n) => Math.round(n * 10) / 10;

function arm([s, e, h, ang], wave, side) {
  const { grey, greyDark, ink, hand } = ANNA;
  const seg = (a, b, w) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-width="${w}"/>`;
  // forearm + glove in their own group so the wave can rotate them about the elbow
  const fore = `
    <g class="anna-fore${wave ? ' waving' : ''}" style="transform-origin:${e[0]}px ${e[1]}px">
      <g stroke="${ink}" stroke-linecap="round">${seg(e, h, 19)}</g>
      <g stroke="${grey}" stroke-linecap="round">${seg(e, h, 12)}</g>
      <g transform="translate(${h[0]} ${h[1]}) rotate(${ang})">
        <rect x="-11" y="-4" width="22" height="24" rx="7" fill="${hand}" stroke="${ink}" stroke-width="3"/>
        <rect x="${side > 0 ? -16 : 6}" y="-2" width="10" height="15" rx="5" fill="${hand}" stroke="${ink}" stroke-width="3" transform="rotate(${side > 0 ? 25 : -25} ${side > 0 ? -11 : 11} 4)"/>
      </g>
      <circle cx="${e[0]}" cy="${e[1]}" r="9" fill="${greyDark}" stroke="${ink}" stroke-width="3"/>
    </g>`;
  return `
    <g stroke="${ink}" stroke-linecap="round">${seg(s, e, 20)}</g>
    <g stroke="${grey}" stroke-linecap="round">${seg(s, e, 13)}</g>
    ${fore}
    <circle cx="${s[0]}" cy="${s[1]}" r="13" fill="${grey}" stroke="${ink}" stroke-width="3.5"/>`;
}

function headSvg() {
  const { grey, greyDark, ink, eye, eyeRing, teeth } = ANNA;
  const keys = [];
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 12; c++) {
      const x = 87 + c * 7.6 + r * 0.6;
      const y = 112 - c * 0.35 + r * 11;
      keys.push(`<rect class="k k${c}" x="${k(x)}" y="${k(y)}" width="5.2" height="8.5" rx="0.8"/>`);
    }
  return `
    <g class="anna-head">
      <path d="M42 38 L62 24 L70 150 L52 158 Z" fill="${greyDark}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M62 24 L190 20 L196 148 L70 150 Z" fill="${grey}" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/>
      <g class="anna-eye" style="transform-origin:101px 72px">
        <ellipse cx="101" cy="72" rx="28" ry="38" fill="${ink}" transform="rotate(-4 101 72)"/>
        <ellipse cx="101" cy="72" rx="23.5" ry="33.5" fill="${eye}" stroke="${eyeRing}" stroke-width="3.2" transform="rotate(-4 101 72)"/>
        <ellipse cx="93" cy="57" rx="4.5" ry="7" fill="#fff" opacity="0.55" transform="rotate(20 93 57)"/>
      </g>
      <g class="anna-eye" style="transform-origin:158px 70px">
        <ellipse cx="158" cy="70" rx="28" ry="38" fill="${ink}" transform="rotate(-4 158 70)"/>
        <ellipse cx="158" cy="70" rx="23.5" ry="33.5" fill="${eye}" stroke="${eyeRing}" stroke-width="3.2" transform="rotate(-4 158 70)"/>
        <ellipse cx="150" cy="55" rx="4.5" ry="7" fill="#fff" opacity="0.55" transform="rotate(20 150 55)"/>
      </g>
      <path d="M82 108 L182 104 L183 132 L83 136 Z" fill="${ink}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <g class="anna-keys" fill="${teeth}">${keys.join('')}</g>
    </g>`;
}

function bodySvg() {
  const { grey, ink, tie, b, a } = ANNA;
  return `
    <rect x="80" y="154" width="100" height="92" rx="6" fill="${grey}" stroke="${ink}" stroke-width="4"/>
    <g font-family="Georgia, 'Times New Roman', serif" font-weight="900" font-size="56" stroke="${ink}" stroke-width="2.5" paint-order="stroke">
      <text x="98" y="232" fill="${b}">B</text>
      <text x="128" y="236" fill="${a}">A</text>
    </g>
    <g class="anna-tie" stroke="${ink}" stroke-width="3" stroke-linejoin="round" fill="${tie}">
      <path d="M130 158 L102 146 L104 172 Z"/>
      <path d="M130 158 L158 144 L157 170 Z"/>
      <rect x="122" y="151" width="16" height="14" rx="4"/>
    </g>`;
}

function legsSvg() {
  const { grey, greyDark, ink, hand } = ANNA;
  const leg = (x) => `
    <line x1="${x}" y1="244" x2="${x}" y2="296" stroke="${ink}" stroke-width="18" stroke-linecap="round"/>
    <line x1="${x}" y1="244" x2="${x}" y2="296" stroke="${grey}" stroke-width="11" stroke-linecap="round"/>
    <circle cx="${x}" cy="272" r="8" fill="${greyDark}" stroke="${ink}" stroke-width="3"/>
    <rect x="${x - 16}" y="294" width="34" height="15" rx="7" fill="${hand}" stroke="${ink}" stroke-width="3"/>`;
  return leg(110) + leg(150);
}

/**
 * Anna as an SVG string.
 * @param {object} o
 * @param {'idle'|'wave'|'cheer'|'point'|'present'|'think'|'shrug'} [o.pose]
 * @param {number} [o.width] rendered width in px
 * @param {boolean} [o.head] head and bow tie only (for avatars and small speech bubbles)
 * @param {boolean} [o.talking] animate the mouth keys
 */
export function annaSvg({ pose = 'idle', width = 160, head = false, talking = false } = {}) {
  const P = ARMS[pose] || ARMS.idle;
  const vb = head ? '34 12 170 168' : '4 8 272 308';
  const [vx, vy, vw, vh] = vb.split(' ').map(Number);
  const height = Math.round((width * vh) / vw);
  const cls = `anna${talking ? ' talking' : ''} pose-${pose}${head ? ' head-only' : ''}`;
  const body = head
    ? `<g class="anna-tie" stroke="${ANNA.ink}" stroke-width="3" stroke-linejoin="round" fill="${ANNA.tie}">
         <path d="M130 162 L102 150 L104 176 Z"/><path d="M130 162 L158 148 L157 174 Z"/><rect x="122" y="155" width="16" height="14" rx="4"/></g>`
    : `${legsSvg()}${arm(P.L, false, -1)}${bodySvg()}${arm(P.R, !!P.wave, 1)}`;
  return `<svg class="${cls}" viewBox="${vx} ${vy} ${vw} ${vh}" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Boten Anna">
    ${body}${headSvg()}</svg>`;
}
