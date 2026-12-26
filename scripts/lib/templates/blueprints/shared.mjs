import { minContrast } from '../core.mjs';

export function pickFill(b, candidates) {
  for (const c of candidates) if (minContrast(c, b.bgs) >= 2.2) return c;
  return b.hl;
}
export const fillA = (b) => pickFill(b, [b.pal.primary, b.pal.accent, b.hl]);
export const fillB = (b) => pickFill(b, [b.pal.accent, b.pal.primary, b.hl]);
/** colour for large decorative-but-readable type: the swatch if it has enough contrast, else the highlight colour */
export const pop = (b, c) => (minContrast(c, b.bgs) >= 3.2 ? c : b.hl);
export const cw = (b) => b.W - 2 * b.m;

export function brandLine(b, t, y, align = 'center', o = {}) {
  return b.text('Brand Name', t.topic.brand, {
    x: b.m,
    y,
    w: cw(b),
    size: Math.round(24 * b.u),
    min: 14,
    lines: 1,
    font: 'body',
    upper: true,
    ls: Math.max(1, Math.round(3 * b.u)),
    align,
    color: b.muted,
    weight: 700,
    ...o,
  });
}

export function initials(name) {
  return name
    .split(/\s+|&/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

/** Colour for text sitting on a solid fill (contrast guaranteed by Builder.text via `on`). */
export const onFill = (fill) => ({ on: fill });

export const CHECK_PATH = 'M8 54 L36 82 L92 20 L80 10 L36 58 L20 42 Z';
