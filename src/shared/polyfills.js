// What iPhones a few years old still lack (Safari before 16): loaded first, on every page.
if (!Array.prototype.at) {
  const at = function (i) {
    const n = Math.trunc(i) || 0;
    return this[n < 0 ? this.length + n : n];
  };
  for (const kind of [Array, String]) Object.defineProperty(kind.prototype, 'at', { value: at, configurable: true, writable: true });
}

/** Rounded boxes on a canvas: one radius, or one for each corner from the top left, clockwise. */
function roundRect(x, y, w, h, radii = 0) {
  const r = (Array.isArray(radii) ? radii : [radii]).map(Number);
  const [a, b = a, c = a, d = b] = r;
  const most = Math.min(Math.abs(w), Math.abs(h)) / 2;
  const [tl, tr, br, bl] = [a, b, c, d].map((q) => Math.max(0, Math.min(most, q || 0)));
  this.moveTo(x + tl, y);
  this.arcTo(x + w, y, x + w, y + h, tr);
  this.arcTo(x + w, y + h, x, y + h, br);
  this.arcTo(x, y + h, x, y, bl);
  this.arcTo(x, y, x + w, y, tl);
  this.closePath();
}
for (const kind of ['CanvasRenderingContext2D', 'Path2D']) {
  const proto = globalThis[kind]?.prototype;
  if (proto && !proto.roundRect) proto.roundRect = roundRect;
}
