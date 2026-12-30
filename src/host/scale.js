/**
 * A TV is looked at from the sofa. In a window larger than DESIGN, everything on the big screen that
 * isn't 3D grows with it: a copy of the stylesheet, every px in it times `k` (those of the media queries too),
 * takes the place of the original. So the layout is a laptop window's, only larger. Laptops,
 * phones and the demo keep the stylesheet as it is.
 */
const DESIGN = { w: 1536, h: 864 };
const STEP = 0.05;

let k = 1;

/** A size in px that is set from JavaScript, grown like the rest. */
export const grown = (px) => px * k;

const wanted = () => Math.max(1, Math.floor(Math.min(innerWidth / DESIGN.w, innerHeight / DESIGN.h) / STEP + 1e-6) * STEP);

const LENGTHS = /url\((?:"[^"]*"|'[^']*'|[^)]*)\)|(\d*\.?\d+(?:e[+-]?\d+)?)px\b/gi;
const times = (css, by) => css.replace(LENGTHS, (all, n) => (n ? `${+(n * by).toFixed(3)}px` : all));

/** Keep it that way from now on. If the stylesheet can't be read, everything stays as designed. */
export async function growWithWindow() {
  // (the second one is Vite's, while developing)
  const el = document.querySelector('link[rel="stylesheet"][href^="/"], style[data-vite-dev-id]');
  if (!el) return;
  let css = el.textContent;
  if (el.href) {
    const res = await fetch(el.href);
    if (!res.ok) return;
    css = await res.text();
  }
  const large = document.createElement('style');
  const fit = () => {
    const to = wanted();
    if (to === k || !el.sheet) return;
    k = to;
    large.textContent = k > 1 ? times(css, k) : '';
    el.after(large);
    el.sheet.disabled = k > 1;
    dispatchEvent(new Event('resize')); // (some things were placed by the sizes from before)
  };
  addEventListener('resize', fit);
  fit();
}
