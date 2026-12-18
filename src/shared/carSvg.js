import { tyreHex } from './constants.js';

let uid = 0;

/**
 * Side-view SVG of a driver's car (facing right). Used for the phone garage
 * preview and as player avatars in the host HUD. `car` = { primary, accent,
 * livery, number, tyre, helmet }.
 */
export function carSvg(car, { width = 120, number = true } = {}) {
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

/** Small inline icons in the palette's gold. */
export const icons = {
  trophy: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 3h10v2h3v3a5 5 0 0 1-4.6 5A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A5 5 0 0 1 8.6 13 5 5 0 0 1 4 8V5h3V3Zm-1 4v1a3 3 0 0 0 1.8 2.7A7 7 0 0 1 7 7H6Zm11 0a7 7 0 0 1-.8 3.7A3 3 0 0 0 18 8V7h-1Z"/></svg>`,
  coin: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="currentColor"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.6"/><path d="M12 8.5v7" stroke="rgba(0,0,0,.35)" stroke-width="2" stroke-linecap="round"/></svg>`,
  flag: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18" stroke="currentColor" stroke-width="2"/><path d="M6 4h13v10H6z" fill="#fff"/><path d="M6 4h3.25v2.5H6zm6.5 0h3.25v2.5H12.5zM9.25 6.5h3.25V9H9.25zm6.5 0H19V9h-3.25zM6 9h3.25v2.5H6zm6.5 0h3.25v2.5H12.5zM9.25 11.5h3.25V14H9.25zm6.5 0H19V14h-3.25z" fill="#150F11"/></svg>`,
};
