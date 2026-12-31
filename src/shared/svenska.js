// The game speaks Swedish. Where it puts words together by itself (names, numbers), these get the
// endings right.

/** Whose: "Adas tur", "Lukas tur" and "Max tur" (nothing after an s, x or z), "Ada 2:s tur" and "Ada!:s tur". */
export const whose = (name) => {
  const n = String(name).trimEnd();
  return /[sxz]$/i.test(n) ? n : /\p{L}$/u.test(n) ? `${n}s` : `${n}:s`;
};

/** A place: 1:a, 2:a, 3:e, 4:e … */
export const nth = (n) => `${n}:${n % 10 > 0 && n % 10 < 3 && Math.floor(n / 10) % 10 !== 1 ? 'a' : 'e'}`;

/** A number with a decimal comma: 3.25 → "3,25". */
export const num = (x, decimals = 0) => x.toFixed(decimals).replace('.', ',');

/** So many of something: count(1, 'ruta', 'rutor') → "1 ruta". */
export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** A number stays on the same line as its unit: "10,95 s", "16 p", "42 %". */
export const tight = (text) => String(text).replace(/(\d) (?=(?:p|s|m|ms|km\/h|%)(?![\wåäö]))/g, '$1\u00a0');

/** "Ada", "Ada och Bo", "Ada, Bo och Cleo". */
export const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} och ${names[names.length - 1]}`);
