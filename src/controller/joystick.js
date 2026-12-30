/**
 * A touch joystick. Calls onChange(x, y) with values in [-1, 1]
 * (y > 0 means "up" on the screen).
 */
export function createJoystick(el, onChange) {
  el.innerHTML = '<div class="joy-base"><div class="joy-knob"></div></div>';
  const base = el.querySelector('.joy-base');
  const knob = el.querySelector('.joy-knob');
  let active = null;
  let center = { x: 0, y: 0 };
  let radius = 60;

  const set = (dx, dy) => {
    const d = Math.hypot(dx, dy);
    if (d > radius) {
      dx = (dx / d) * radius;
      dy = (dy / d) * radius;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    let x = dx / radius;
    let y = -dy / radius;
    if (Math.hypot(x, y) < 0.12) x = y = 0; // dead zone
    onChange(x, y);
  };

  el.addEventListener('pointerdown', (e) => {
    if (active !== null) return;
    active = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already released */
    }
    const r = base.getBoundingClientRect();
    radius = r.width / 2 - 10;
    center = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    set(e.clientX - center.x, e.clientY - center.y);
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== active) return;
    set(e.clientX - center.x, e.clientY - center.y);
  });
  const end = (e) => {
    if (e.pointerId !== active) return;
    active = null;
    set(0, 0);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  // A call comes in, or the phone goes into a pocket, with a thumb still on the stick: let go of it.
  const away = () => {
    if (!el.isConnected) return document.removeEventListener('visibilitychange', away);
    if (!document.hidden || active === null) return;
    active = null;
    set(0, 0);
  };
  document.addEventListener('visibilitychange', away);
}

/** Wrap a sender so it fires at most every `ms`, always delivering the latest value. */
export function throttle(fn, ms) {
  let last = 0;
  let timer = null;
  let pending = null;
  return (...args) => {
    pending = args;
    const now = performance.now();
    const due = last + ms - now;
    if (due <= 0) {
      last = now;
      fn(...pending);
      pending = null;
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        last = performance.now();
        if (pending) fn(...pending);
        pending = null;
      }, due);
    }
  };
}
