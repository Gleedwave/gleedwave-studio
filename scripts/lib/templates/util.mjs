/**
 * Deterministic helpers shared by the parametric template generator:
 * seeded PRNG, colour maths (WCAG contrast), aspect-ratio labelling.
 */

export function hashStr(input) {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

/** Deterministic Fisher–Yates shuffle (returns a new array). */
export function shuffled(arr, rng) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function hexToRgb(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]) {
  const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`.toUpperCase();
}

export function mix(a, b, t) {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  return rgbToHex(ra.map((v, i) => v + (rb[i] - v) * t));
}

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export function isDark(hex) {
  return luminance(hex) < 0.22;
}

/** First candidate meeting `min` contrast on `bg`; otherwise the best of ink/paper. */
export function readable(bg, candidates, min, fallbacks) {
  for (const c of candidates) if (contrast(c, bg) >= min) return c;
  let best = fallbacks[0];
  for (const c of fallbacks) if (contrast(c, bg) > contrast(best, bg)) best = c;
  return best;
}

const KNOWN_RATIOS = [
  ['1:1', 1],
  ['4:5', 4 / 5],
  ['5:7', 5 / 7],
  ['9:16', 9 / 16],
  ['16:9', 16 / 9],
  ['3:4', 3 / 4],
  ['2:5', 2 / 5],
  ['3:1', 3],
  ['4:1', 4],
  ['7:4', 7 / 4],
];

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Same label vocabulary as `inferAspectLabel` in templateCatalog.ts (+ print/banner ratios). */
export function aspectLabel(w, h) {
  const ratio = w / Math.max(1, h);
  for (const [label, r] of KNOWN_RATIOS) {
    if (Math.abs(ratio - r) < 0.012 * Math.max(1, r / 2)) return label;
  }
  if (Math.abs(ratio - 8.5 / 11) < 0.012) return 'Letter';
  const g = gcd(Math.round(w), Math.round(h));
  const rw = Math.round(w) / g;
  const rh = Math.round(h) / g;
  if (rw <= 20 && rh <= 20) return `${rw}:${rh}`;
  return ratio > 1.05 ? 'Landscape' : ratio < 0.95 ? 'Portrait' : 'Square';
}

export const round1 = (n) => Math.round(n * 10) / 10;
export const roundInt = (n) => Math.round(n);

export function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
