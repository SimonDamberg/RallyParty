// Drawings in Sketchy Signs: the paints, and how a stroke looks. The phone and the big screen
// paint with the same code, so a sign looks the way it was drawn.
//
// A stroke is { c: which paint, w: 1 for the fat brush, p: [x, y, x, y, …] }, with x and y in
// thousandths of the sheet's side.

export const PAPER = '#fbf6ea';
export const INKS = ['#2b2628', '#d3342c', '#f0a51c', '#2f9a58', '#2c6cc0', '#8d5a35', PAPER];
const WIDTHS = [0.022, 0.075];

/** Paint points `from` to `to` of a stroke on the sheet whose corner is at (x, y). Runs through the middle between points, so the line is smooth. */
export function paintStroke(g, s, x, y, size, from = 0, to = Infinity) {
  const k = size / 1000;
  const n = s.p.length / 2;
  const end = Math.min(n, to);
  if (end <= from) return;
  const X = (i) => x + s.p[i * 2] * k;
  const Y = (i) => y + s.p[i * 2 + 1] * k;
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = g.fillStyle = INKS[s.c] || INKS[0];
  g.lineWidth = WIDTHS[s.w ? 1 : 0] * size;
  g.beginPath();
  if (n === 1) {
    g.arc(X(0), Y(0), g.lineWidth / 2, 0, Math.PI * 2);
    g.fill();
    return;
  }
  const a = Math.max(0, from - 1);
  if (a === 0) g.moveTo(X(0), Y(0));
  else g.moveTo((X(a) + X(a - 1)) / 2, (Y(a) + Y(a - 1)) / 2);
  for (let i = Math.max(1, a); i < end; i++) {
    const last = i === n - 1;
    if (last) g.quadraticCurveTo(X(i - 1), Y(i - 1), X(i), Y(i));
    else g.quadraticCurveTo(X(i - 1), Y(i - 1), (X(i) + X(i - 1)) / 2, (Y(i) + Y(i - 1)) / 2);
  }
  g.stroke();
}

/** A stroke from a phone, checked: numbers in range and not too many of them. Null if it isn't one. */
export function cleanStroke(o, max = 160) {
  if (!o || !Array.isArray(o.p) || o.p.length < 2) return null;
  const p = o.p.slice(0, max * 2).map((v) => Math.round(Math.min(1000, Math.max(0, Number(v) || 0))));
  if (p.length % 2) p.pop();
  return { c: Math.min(INKS.length - 1, Math.max(0, Math.floor(Number(o.c) || 0))), w: o.w ? 1 : 0, p };
}
