import { tyreHex } from './constants.js';

let uid = 0;

/**
 * Side-view SVG of a driver's car (facing right). Used for the phone garage
 * preview and as player avatars in the host HUD. `car` = { primary, accent,
 * livery, number, tyre, helmet }.
 */
export function carSvg(car, opts = {}) {
  const draw = { van: vanSvg, estate: estateSvg, bike: bikeSvg, scooter: scooterSvg }[car?.type];
  return draw ? draw(car, opts) : formulaSvg(car, opts);
}

function formulaSvg(car, { width = 120, number = true } = {}) {
  const id = 'c' + uid++;
  const tyre = tyreHex(car.tyre);
  const body =
    'M26 68 L30 50 Q60 40 86 28 L98 28 L102 44 L126 44 Q150 46 175 54 L205 60 Q211 63 206 67 L150 71 L70 72 Z';
  const livery =
    {
      stripe: `<path d="M24 54 L32 47 Q60 37 86 25 L98 25 L102 41 L126 41 Q150 43 175 51 L208 57" stroke="${car.accent}" stroke-width="7" fill="none"/>`,
      split: `<rect x="0" y="58" width="220" height="30" fill="${car.accent}"/>`,
      arrow: `<path d="M62 46 L200 60 L200 66 L62 72 L92 59 Z" fill="${car.accent}"/>`,
    }[car.livery] || '';
  const wheel = (cx, cy, r) => `
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#141416"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.8}" fill="none" stroke="${tyre}" stroke-width="${r * 0.12}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.36}" fill="#55555c"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.14}" fill="${car.accent}"/>`;
  return `<svg class="car-svg" viewBox="0 0 220 90" width="${width}" height="${(width * 90) / 220}" aria-hidden="true">
    <defs><clipPath id="${id}"><path d="${body}"/></clipPath>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/>
        <stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>
    <ellipse cx="112" cy="84" rx="100" ry="5" fill="#000" opacity=".3"/>
    <rect x="6" y="16" width="7" height="36" rx="2" fill="${car.accent}"/>
    <rect x="8" y="19" width="34" height="9" rx="3" fill="${car.accent}"/>
    <rect x="12" y="31" width="27" height="5" rx="2" fill="${car.accent}"/>
    <path d="M30 36 L40 52" stroke="#2a2a30" stroke-width="4"/>
    <rect x="26" y="69" width="168" height="5" rx="2" fill="#1b1b1f"/>
    <path d="${body}" fill="${car.primary}"/>
    <g clip-path="url(#${id})">${livery}
      <ellipse cx="84" cy="60" rx="34" ry="11" fill="#000" opacity=".12"/>
      <rect width="220" height="90" fill="url(#${id}g)"/></g>
    <path d="${body}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.2"/>
    <circle cx="114" cy="37" r="9.5" fill="${car.helmet}"/>
    <rect x="113" y="32.5" width="11" height="5.5" rx="2.5" fill="#1a1a22"/>
    <path d="M100 44 Q112 24 136 41" stroke="#2c2c33" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <rect x="176" y="72" width="37" height="4.5" rx="2" fill="${car.accent}"/>
    <rect x="207" y="64" width="6" height="14" rx="2" fill="${car.accent}"/>
    ${wheel(50, 64, 18)}${wheel(172, 67, 15)}
    ${
      number
        ? `<circle cx="78" cy="55" r="9.5" fill="#F6F1EC"/>
           <text x="78" y="59.2" text-anchor="middle" font-family="Saira, system-ui, sans-serif" font-weight="800" font-style="italic" font-size="12" fill="#150F11">${Number(car.number) || 0}</text>`
        : ''
    }
  </svg>`;
}

const frame = (width, inner) =>
  `<svg class="car-svg" viewBox="0 0 220 90" width="${width}" height="${(width * 90) / 220}" aria-hidden="true">${inner}</svg>`;

const roundel = (car, cx, cy, r = 9.5) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#F6F1EC"/>
   <text x="${cx}" y="${cy + r * 0.44}" text-anchor="middle" font-family="Saira, system-ui, sans-serif" font-weight="800" font-style="italic" font-size="${r * 1.26}" fill="#150F11">${Number(car.number) || 0}</text>`;

const shade = (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>
  <stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>`;

function roadWheel(cx, cy, r, hub = '#F3EEE4') {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#141416"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.62}" fill="${hub}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.3}" fill="#c9cdd3"/>`;
}

/** Classic split-window camper van, two-tone. */
function vanSvg(car, { width = 120, number = true } = {}) {
  const id = 'v' + uid++;
  const lv = car.livery;
  const top = lv === 'solid' ? car.primary : car.accent;
  const body = 'M24 74 L24 30 Q24 12 44 12 L168 12 Q196 12 200 40 L203 68 Q203 76 194 76 L30 76 Q24 76 24 74 Z';
  return frame(
    width,
    `<defs><clipPath id="${id}"><path d="${body}"/></clipPath>${shade(id + 'g')}</defs>
    <ellipse cx="112" cy="85" rx="96" ry="4.5" fill="#000" opacity=".3"/>
    ${lv === 'surf' ? `<path d="M30 8 Q110 0 192 8 Q110 13 30 8 Z" fill="#F3EEE4"/><path d="M40 8 L182 8" stroke="${car.accent}" stroke-width="2.4"/>` : ''}
    <rect x="44" y="7" width="130" height="3" rx="1.5" fill="#c9cdd3"/>
    <path d="${body}" fill="${car.primary}"/>
    <g clip-path="url(#${id})">
      <rect x="0" y="0" width="220" height="47" fill="${top}"/>
      ${lv === 'stripe' ? `<rect x="0" y="56" width="220" height="7" fill="${car.accent}"/>` : ''}
      <rect x="0" y="46" width="220" height="2.5" fill="#F3EEE4" opacity=".9"/>
      <rect width="220" height="90" fill="url(#${id}g)"/>
    </g>
    ${[38, 72, 106, 140].map((x) => `<rect x="${x}" y="19" width="27" height="20" rx="4" fill="#16202a"/>`).join('')}
    <path d="M176 19 L188 19 Q196 22 197 39 L176 39 Z" fill="#16202a"/>
    <circle cx="199" cy="56" r="4.5" fill="#fff6d8" stroke="#d4d8de" stroke-width="1.5"/>
    <rect x="18" y="69" width="12" height="6" rx="2" fill="#F3EEE4"/><rect x="196" y="69" width="12" height="6" rx="2" fill="#F3EEE4"/>
    <path d="M138 76 L138 48 M139 76 L139 48" stroke="rgba(0,0,0,.18)" stroke-width="1"/>
    ${roadWheel(58, 74, 13)}${roadWheel(170, 74, 13)}
    ${number ? roundel(car, 112, 61, 9) : ''}`,
  );
}

/** Boxy classic estate car. */
function estateSvg(car, { width = 120, number = true } = {}) {
  const id = 'e' + uid++;
  const body = 'M14 66 L14 50 Q14 44 22 43 L40 41 L52 19 Q54 16 60 16 L138 16 Q144 16 147 20 L166 40 L198 44 Q207 45 207 52 L207 64 Q207 70 200 70 L20 70 Q14 70 14 66 Z';
  return frame(
    width,
    `<defs><clipPath id="${id}"><path d="${body}"/></clipPath>${shade(id + 'g')}</defs>
    <ellipse cx="110" cy="84" rx="98" ry="4.5" fill="#000" opacity=".3"/>
    <path d="M58 12 L140 12" stroke="#1F1F24" stroke-width="3" stroke-linecap="round"/>
    <path d="${body}" fill="${car.primary}"/>
    <g clip-path="url(#${id})">
      ${car.livery === 'stripe' ? `<rect x="0" y="14" width="220" height="5" fill="${car.accent}"/><path d="M150 41 L210 45" stroke="${car.accent}" stroke-width="4"/>` : ''}
      <rect x="0" y="60" width="220" height="12" fill="${car.accent}" opacity=".95"/>
      <rect width="220" height="90" fill="url(#${id}g)"/>
    </g>
    <path d="M56 21 L64 21 L64 40 L45 40 Z" fill="#16202a"/>
    <rect x="68" y="21" width="34" height="19" rx="2" fill="#16202a"/>
    <rect x="106" y="21" width="30" height="19" rx="2" fill="#16202a"/>
    <path d="M140 21 Q143 21 145 24 L160 40 L140 40 Z" fill="#16202a"/>
    <rect x="200" y="47" width="7" height="6" rx="1.5" fill="#fff6d8"/><rect x="13" y="46" width="5" height="8" rx="1.5" fill="#c8101e"/>
    <path d="M104 43 L104 66 M139 43 L139 66" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
    ${roadWheel(46, 68, 14, '#9aa0a8')}${roadWheel(174, 68, 14, '#9aa0a8')}
    ${number ? roundel(car, 122, 54, 8.5) : ''}`,
  );
}

function rider(car, { hip, shoulder, hand, knee, foot }) {
  return `<path d="M${hip} L${knee} L${foot}" stroke="#1a1a1d" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M${hip} L${shoulder}" stroke="${car.accent}" stroke-width="13" stroke-linecap="round"/>
    <path d="M${shoulder} L${hand}" stroke="${car.accent}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function helmetAt(car, x, y) {
  return `<circle cx="${x}" cy="${y}" r="9.5" fill="${car.helmet}"/>
    <rect x="${x - 1}" y="${y - 4.5}" width="11" height="5.5" rx="2.5" fill="#1a1a22"/>`;
}

function spokedWheel(cx, cy, r, w = 4) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#141416" stroke-width="${w}"/>
    <circle cx="${cx}" cy="${cy}" r="${r - w}" fill="none" stroke="#c9cdd3" stroke-width="1"/>
    <path d="M${cx - r + w} ${cy} L${cx + r - w} ${cy} M${cx} ${cy - r + w} L${cx} ${cy + r - w}" stroke="#c9cdd3" stroke-width=".8"/>
    <circle cx="${cx}" cy="${cy}" r="2.5" fill="#555"/>`;
}

/** Bicycle with rider. */
function bikeSvg(car, { width = 120, number = true } = {}) {
  const p = car.primary;
  return frame(
    width,
    `<ellipse cx="110" cy="85" rx="70" ry="4" fill="#000" opacity=".3"/>
    ${spokedWheel(66, 62, 22)}${spokedWheel(156, 62, 22)}
    <path d="M66 62 L96 63 L84 34 L140 34 L156 62 M96 63 L140 34 M84 34 L81 27 M140 34 L137 22" stroke="${p}" stroke-width="5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
    <rect x="72" y="24" width="18" height="4.5" rx="2" fill="#2a2420"/>
    <path d="M131 21 L145 19" stroke="#1a1a1d" stroke-width="4" stroke-linecap="round"/>
    ${rider(car, { hip: '82 24', shoulder: '118 2', hand: '140 21', knee: '108 42', foot: '100 66' })}
    ${helmetAt(car, 124, -4)}
    ${number ? roundel(car, 148, 30, 7.5) : ''}`,
  ).replace('viewBox="0 0 220 90"', 'viewBox="0 -18 220 108"');
}

/** Electric kick scooter with a standing rider. */
function scooterSvg(car, { width = 120, number = true } = {}) {
  const p = car.primary;
  return frame(
    width,
    `<ellipse cx="112" cy="85" rx="60" ry="4" fill="#000" opacity=".3"/>
    <rect x="70" y="68" width="80" height="7" rx="3" fill="${p}"/>
    <path d="M150 72 L162 16" stroke="${p}" stroke-width="5" stroke-linecap="round"/>
    <path d="M154 16 L172 14" stroke="#1a1a1d" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M64 66 Q60 60 70 62" stroke="${p}" stroke-width="4" fill="none"/>
    ${roadWheel(72, 76, 9, '#c9cdd3')}${roadWheel(156, 76, 9, '#c9cdd3')}
    ${rider(car, { hip: '108 26', shoulder: '116 -10', hand: '160 15', knee: '118 48', foot: '112 67' })}
    <path d="M108 26 L98 48 L92 67" stroke="#1a1a1d" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${helmetAt(car, 121, -18)}
    ${number ? roundel(car, 155, 42, 7) : ''}`,
  ).replace('viewBox="0 0 220 90"', 'viewBox="0 -32 220 122"');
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
