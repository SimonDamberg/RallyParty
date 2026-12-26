// What every minigame pad on the phone is built from (pads.js, toyPads.js).

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const vibrate = (p) => navigator.vibrate?.(p);

/** Pointer capture keeps a held button pressed when the finger slides off; it throws for a pointer that is already gone. */
export function capture(el, id) {
  try {
    el.setPointerCapture(id);
  } catch {
    /* the press still counts */
  }
}

/** Run fn on a pointer press, ignoring the synthetic mouse events phones send afterwards. */
export function press(el, fn, up) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    fn(e);
  });
  if (up) {
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }
}

export const frame = (v, body, cls = '') => `
  <div class="screen mg-pad ${cls}">
    <div class="mg-title">${esc(v.name)}</div>
    <div class="pad-text">${esc(v.text || '')}</div>
    ${body}
  </div>`;

export function setText(c, v) {
  const t = c.main.querySelector('.pad-text');
  if (t && t.textContent !== (v.text || '')) {
    t.textContent = v.text || '';
    t.classList.remove('pop');
    void t.offsetWidth;
    t.classList.add('pop');
  }
}

/** Send a changing value at most every ms, and always the last one. flush(value) sends right away. */
export function stream(fn, ms = 50) {
  let last = 0;
  let timer = null;
  let next;
  const go = () => {
    timer = null;
    last = performance.now();
    fn(next);
  };
  const send = (value) => {
    next = value;
    if (timer) return;
    const wait = ms - (performance.now() - last);
    if (wait <= 0) go();
    else timer = setTimeout(go, wait);
  };
  send.flush = (value) => {
    clearTimeout(timer);
    next = value;
    go();
  };
  return send;
}

/** A canvas that fills the box `wrap` (square: as large as fits) and stays sharp. draw(ctx, w, h) paints it. */
export function sharpCanvas(wrap, cv, draw, { square = false } = {}) {
  const g = cv.getContext('2d');
  const size = { w: 300, h: 300 };
  let dpr = 1;
  const paint = () => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(g, size.w, size.h);
  };
  const fit = () => {
    const r = wrap.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    size.w = square ? Math.max(110, Math.min(r.width, r.height)) : r.width;
    size.h = square ? size.w : r.height;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    cv.style.width = size.w + 'px';
    cv.style.height = size.h + 'px';
    paint();
  };
  const watch = new ResizeObserver(() => (document.body.contains(cv) ? fit() : watch.disconnect()));
  watch.observe(wrap);
  return { paint, fit, size };
}
