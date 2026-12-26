import { contrast, hashStr, isDark, mix, mulberry32, pick, readable, round1 } from './util.mjs';

// ---------------------------------------------------------------------------
// Geometric / SVG decorative paths (all drawn in a 0..100 box, scaled by layer w/h
// exactly like the Canvix `svg-path` shapes the Canvas renderer already supports).
// ---------------------------------------------------------------------------

const f = (n) => (Math.round(n * 10) / 10).toString();

export function burstPath(points = 12, inner = 0.78) {
  const pts = [];
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? 50 : 50 * inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${f(50 + Math.cos(a) * r)} ${f(50 + Math.sin(a) * r)}`);
  }
  return `M${pts.join(' L')} Z`;
}

export function polyPath(sides, rot = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < sides; i += 1) {
    const a = rot + (Math.PI * 2 * i) / sides;
    pts.push(`${f(50 + Math.cos(a) * 50)} ${f(50 + Math.sin(a) * 50)}`);
  }
  return `M${pts.join(' L')} Z`;
}

/** Smooth organic blob via a closed Catmull-Rom spline converted to cubic Béziers. */
export function blobPath(rng, count = 8) {
  const pts = [];
  for (let i = 0; i < count; i += 1) {
    const a = (Math.PI * 2 * i) / count;
    const r = 34 + rng() * 15;
    pts.push([50 + Math.cos(a) * r, 50 + Math.sin(a) * r]);
  }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < count; i += 1) {
    const p0 = pts[(i - 1 + count) % count];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % count];
    const p3 = pts[(i + 2) % count];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d} Z`;
}

export function scallopPath(n = 8) {
  const r = 50 / n;
  let d = 'M0 100 L0 50';
  for (let i = 0; i < n; i += 1) d += ` A${f(r)} ${f(r)} 0 0 1 ${f((i + 1) * r * 2)} 50`;
  return `${d} L100 100 Z`;
}

export const PATHS = {
  sparkle: 'M50 0 Q54 46 100 50 Q54 54 50 100 Q46 54 0 50 Q46 46 50 0 Z',
  wave: 'M0 55 C15 35 35 35 50 55 S85 75 100 55 L100 100 L0 100 Z',
  wave2: 'M0 40 C20 10 30 10 50 40 S80 70 100 40 L100 100 L0 100 Z',
  arch: 'M0 100 L0 50 A50 50 0 0 1 100 50 L100 100 Z',
  semi: 'M0 100 A50 100 0 0 1 100 100 Z',
  quarter: 'M0 0 L100 0 A100 100 0 0 1 0 100 Z',
  leaf: 'M0 100 C0 40 40 0 100 0 C100 60 60 100 0 100 Z',
  plus: 'M35 0 H65 V35 H100 V65 H65 V100 H35 V65 H0 V35 H35 Z',
  chevron: 'M0 0 H40 L100 50 L40 100 H0 L60 50 Z',
  tri: 'M50 0 L100 100 L0 100 Z',
  rtri: 'M0 0 L100 0 L0 100 Z',
  rtriBR: 'M100 0 L100 100 L0 100 Z',
  diamond: 'M50 0 L100 50 L50 100 L0 50 Z',
  arrow: 'M0 36 H60 V8 L100 50 L60 92 V64 H0 Z',
  zigzag: 'M0 50 L12.5 0 L25 50 L37.5 0 L50 50 L62.5 0 L75 50 L87.5 0 L100 50 L100 100 L0 100 Z',
  pin: 'M50 100 C10 62 5 42 5 32 A45 45 0 0 1 95 32 C95 42 90 62 50 100 Z',
  heart: 'M50 92 C10 62 0 40 0 25 A25 25 0 0 1 50 20 A25 25 0 0 1 100 25 C100 40 90 62 50 92 Z',
  quote:
    'M0 100 V46 Q0 0 38 0 V18 Q22 20 22 46 H40 V100 Z M56 100 V46 Q56 0 94 0 V18 Q78 20 78 46 H96 V100 Z',
  hex: polyPath(6, 0),
  oct: polyPath(8, Math.PI / 8),
  scallop: scallopPath(8),
  burst12: burstPath(12, 0.8),
  burst16: burstPath(16, 0.86),
  burst24: burstPath(24, 0.9),
};

// ---------------------------------------------------------------------------
// Colour selection (guarantees legible text for every palette × background)
// ---------------------------------------------------------------------------

export const BG_STYLES = [
  'paper',
  'tint',
  'ink',
  'primary',
  'grad-light',
  'grad-brand',
  'grad-dark',
  'radial-dark',
  'accent-soft',
];

export function resolveBackground(style, pal, rng, textureChoice) {
  const texture = textureChoice ?? 'none';
  const textureOpacity = texture === 'none' ? 0.14 : 0.1 + rng() * 0.08;
  const base = { angle: 135, texture, textureOpacity: Math.round(textureOpacity * 100) / 100 };
  switch (style) {
    case 'ink':
      return { mode: 'solid', colorA: pal.ink, colorB: pal.ink, ...base };
    case 'primary':
      return { mode: 'solid', colorA: pal.primary, colorB: pal.primary, ...base };
    case 'tint':
      return { mode: 'solid', colorA: pal.tint, colorB: pal.tint, ...base };
    case 'accent-soft':
      return { mode: 'solid', colorA: mix(pal.tint, pal.accent, 0.22), colorB: pal.tint, ...base };
    case 'grad-light':
      return { mode: 'linear', colorA: pal.paper, colorB: pal.tint, ...base, angle: 160 };
    case 'grad-brand':
      return { mode: 'linear', colorA: pal.primary, colorB: pal.accent, ...base, angle: 135 };
    case 'grad-dark':
      return { mode: 'linear', colorA: pal.ink, colorB: mix(pal.ink, pal.primary, 0.55), ...base, angle: 150 };
    case 'radial-dark':
      return { mode: 'radial', colorA: mix(pal.ink, pal.primary, 0.4), colorB: pal.ink, ...base };
    case 'paper':
    default:
      return { mode: 'solid', colorA: pal.paper, colorB: pal.paper, ...base };
  }
}

export function bgColors(bg) {
  return bg.mode === 'solid' ? [bg.colorA] : [bg.colorA, bg.colorB];
}

/** Worst-case contrast of a colour against every stop of the page background. */
export function minContrast(color, backgrounds) {
  return Math.min(...backgrounds.map((b) => contrast(color, b)));
}

function readableOnAll(backgrounds, candidates, min, fallbacks) {
  for (const c of candidates) if (minContrast(c, backgrounds) >= min) return c;
  let best = fallbacks[0];
  for (const c of fallbacks) if (minContrast(c, backgrounds) > minContrast(best, backgrounds)) best = c;
  return best;
}

// ---------------------------------------------------------------------------
// Text measuring (font-metric approximations from per-family avg char widths)
// ---------------------------------------------------------------------------

function textWidth(str, size, em, ls, upper) {
  return str.length * (size * em * (upper ? 1.13 : 1) * 1.06 + ls);
}

function wrapText(text, size, em, ls, maxW, upper) {
  const out = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next, size, em, ls, upper) > maxW) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

export class Builder {
  constructor({ W, H, pal, pair, rng, bgStyle, texture, flip = false, name }) {
    this.W = W;
    this.H = H;
    this.pal = pal;
    this.pair = pair;
    this.rng = rng;
    this.flip = flip;
    this.name = name;
    this.layers = [];
    this.audit = []; // build-time only: text legibility/bounds records
    this.bgStyle = bgStyle;
    this.background = resolveBackground(bgStyle, pal, rng, texture);
    this.bgs = bgColors(this.background);
    const lum = this.bgs.map((c) => isDark(c));
    this.dark = lum.every(Boolean) || (lum.some(Boolean) && minContrast(pal.paper, this.bgs) > minContrast(pal.ink, this.bgs));
    const fallbacks = [pal.ink, pal.paper, '#000000', '#FFFFFF'];
    this.fg = readableOnAll(this.bgs, this.dark ? [pal.paper] : [pal.ink], 7, fallbacks);
    this.hl = readableOnAll(
      this.bgs,
      this.dark ? [pal.accent, pal.tint, pal.paper] : [pal.primary, pal.accent, pal.ink],
      3.2,
      fallbacks,
    );
    this.muted = readableOnAll(this.bgs, [mix(this.fg, this.bgs[0], 0.28)], 4.5, [this.fg]);
    this.u = Math.min(W, H * 1.15) / 1080; // size unit relative to a 1080px canvas
    this.m = Math.round(W * 0.075); // outer margin
  }

  id() {
    return `l${this.layers.length + 1}`;
  }

  /** mirrors an x-range when the blueprint is flipped */
  X(x, w = 0) {
    return this.flip ? this.W - x - w : x;
  }

  al(a) {
    if (!this.flip || a === 'center') return a;
    return a === 'left' ? 'right' : 'left';
  }

  base(kind, name, box, extra) {
    const layer = {
      id: this.id(),
      kind,
      name,
      x: Math.round(box.x),
      y: Math.round(box.y),
      w: Math.max(6, Math.round(box.w)),
      h: Math.max(6, Math.round(box.h)),
      rotation: box.rot ? Math.round(box.rot * 10) / 10 : 0,
      opacity: box.op === undefined ? 1 : round1(box.op * 100) / 100,
      visible: true,
      locked: false,
      ...extra,
    };
    this.layers.push(layer);
    return layer;
  }

  rect(name, o) {
    return this.base('shape', name, o, {
      shapeType: o.pill ? 'pill' : 'rect',
      fill: o.fill,
      ...(o.fillEnd ? { fillEnd: o.fillEnd, fillGradientAngle: o.angle ?? 135 } : {}),
      stroke: o.stroke ?? 'transparent',
      strokeWidth: o.sw ?? 0,
      radius: Math.round(o.r ?? 0),
      ...(o.shadow ? { shadow: o.shadow } : {}),
    });
  }

  circle(name, o) {
    return this.base('shape', name, o, {
      shapeType: 'circle',
      fill: o.fill ?? 'transparent',
      ...(o.fillEnd ? { fillEnd: o.fillEnd, fillGradientAngle: o.angle ?? 135 } : {}),
      stroke: o.stroke ?? 'transparent',
      strokeWidth: o.sw ?? 0,
      radius: 0,
      ...(o.shadow ? { shadow: o.shadow } : {}),
    });
  }

  path(name, key, o) {
    const pathData = PATHS[key] ?? key;
    return this.base('shape', name, o, {
      shapeType: 'svg-path',
      pathData,
      fill: o.fill,
      ...(o.fillEnd ? { fillEnd: o.fillEnd, fillGradientAngle: o.angle ?? 135 } : {}),
      stroke: o.stroke ?? 'transparent',
      strokeWidth: o.sw ?? 0,
      radius: 0,
      ...(o.flipH ? { flipH: true } : {}),
      ...(o.flipV ? { flipV: true } : {}),
    });
  }

  line(name, o) {
    // thin rect keeps lines fully editable (fill colour == line colour)
    return this.rect(name, { ...o, h: o.h ?? Math.max(2, Math.round(3 * this.u)), r: 0 });
  }

  /**
   * Adds an auto-fitted text layer. Returns the measured box.
   * o: x,y,w,size(max),min,lines(max),font('head'|'body'),color,on,align,weight,ls,lh,upper,italic
   */
  text(name, str, o) {
    const font = o.font === 'body' ? this.pair.body : this.pair.head;
    const upper = Boolean(o.upper);
    const content = upper ? String(str).toUpperCase() : String(str);
    const ls = o.ls ?? 0;
    const lh = o.lh ?? (font === this.pair.head ? 1.08 : 1.35);
    const maxLines = o.lines ?? 2;
    const maxSize = o.size;
    const minSize = o.min ?? Math.max(14, Math.round(maxSize * 0.45));
    let size = maxSize;
    let lines = wrapText(content, size, font.em, ls, o.w, upper);
    while (size > minSize && (lines.length > maxLines || lines.some((l) => textWidth(l, size, font.em, ls, upper) > o.w))) {
      size = Math.max(minSize, Math.floor(size * 0.95));
      lines = wrapText(content, size, font.em, ls, o.w, upper);
      if (size === minSize) break;
    }
    const lineCount = lines.length;
    const h = Math.ceil(lineCount * size * lh + size * 0.12);
    const on = o.on ?? null;
    const surfaces = on ? [on] : this.bgs;
    const color = o.color ?? (on ? readable(on, [isDark(on) ? this.pal.paper : this.pal.ink], 4.5, [this.pal.ink, this.pal.paper]) : this.fg);
    const align = o.align ?? 'left';
    const y = o.cy !== undefined ? o.cy - h / 2 : o.y;
    const layer = this.base(
      'text',
      name,
      { x: o.x, y, w: o.w, h, rot: o.rot, op: o.op },
      {
        text: content,
        fontFamily: font.css,
        fontSize: Math.round(size),
        fontWeight: o.weight ?? font.weight,
        fontStyle: o.italic ? 'italic' : 'normal',
        textDecoration: 'none',
        textAlign: align,
        lineHeight: round1(lh * 100) / 100,
        letterSpacing: ls,
        color,
        ...(o.outline ? { textOutlineColor: o.outline, textOutlineWidth: Math.round(o.outlineW ?? size * 0.06) } : {}),
      },
    );
    this.audit.push({
      name,
      x: layer.x,
      y: layer.y,
      w: layer.w,
      h: layer.h,
      lines: lineCount,
      overflow: size === minSize && (lineCount > maxLines || lines.some((l) => textWidth(l, size, font.em, ls, upper) > o.w)),
      contrast: Math.min(...surfaces.map((s) => contrast(color, s))),
      rotated: Boolean(o.rot),
      outline: Boolean(o.outline),
      decorative: Boolean(o.deco),
    });
    return { x: layer.x, y: layer.y, w: layer.w, h: layer.h, bottom: layer.y + layer.h, size, lines: lineCount, color };
  }

  /** Pill label sized to its text. Returns the pill box. */
  chip(name, str, o) {
    const font = o.font === 'head' ? this.pair.head : this.pair.body;
    const size = o.size;
    const upper = o.upper !== false;
    const content = upper ? String(str).toUpperCase() : String(str);
    const ls = o.ls ?? Math.round(size * 0.08);
    const padX = Math.round(size * 0.9);
    const w = Math.round(textWidth(content, size, font.em, ls, upper) + padX * 2);
    const h = Math.round(size * 2.2);
    // 'start' = reading-start edge (left normally, right when the blueprint is mirrored); o.x is the unflipped x.
    let x;
    if (o.align === 'start') x = this.flip ? this.W - o.x - w : o.x;
    else if (o.align === 'center') x = o.x - w / 2;
    else if (o.align === 'right') x = o.x - w;
    else x = o.x;
    this.rect(`${name} Background`, { x, y: o.y, w, h, fill: o.fill, pill: true, op: o.op, stroke: o.stroke, sw: o.sw });
    this.text(`${name}`, str, {
      x,
      y: o.y + (h - size * 1.25) / 2,
      w,
      size,
      min: size,
      lines: 1,
      font: o.font === 'head' ? 'head' : 'body',
      on: o.fill,
      color: o.color,
      align: 'center',
      upper,
      ls,
      weight: o.weight ?? Math.min(800, font.weight + 200),
      lh: 1.1,
    });
    return { x, y: o.y, w, h, bottom: o.y + h, right: x + w };
  }

  button(name, str, o) {
    return this.chip(name, str, { size: Math.round(26 * this.u), ...o, font: o.font ?? 'body' });
  }

  decorate(style) {
    DECOR[style]?.(this);
  }
}

// ---------------------------------------------------------------------------
// Decorative packs: geometric / SVG ornaments drawn behind content
// ---------------------------------------------------------------------------

function decoPair(b) {
  const { pal } = b;
  const clash = (c) => minContrast(c, b.bgs) < 1.35;
  const a = clash(b.dark ? pal.accent : pal.primary) ? b.fg : b.dark ? pal.accent : pal.primary;
  const c = clash(b.dark ? pal.primary : pal.accent) ? b.hl : b.dark ? pal.primary : pal.accent;
  return [a, c];
}

export const DECOR = {
  none() {},
  blobs(b) {
    const [a, c] = decoPair(b);
    b.path('Blob Shape', blobPath(b.rng, 8), { x: b.X(b.W * 0.52, b.W * 0.7), y: -b.H * 0.12, w: b.W * 0.7, h: b.W * 0.7, fill: a, op: 0.22, rot: b.rng() * 60 });
    b.path('Blob Shape 2', blobPath(b.rng, 7), { x: b.X(-b.W * 0.18, b.W * 0.5), y: b.H * 0.72, w: b.W * 0.5, h: b.W * 0.5, fill: c, op: 0.2, rot: b.rng() * 90 });
  },
  rings(b) {
    const [a, c] = decoPair(b);
    const d = b.W * 0.62;
    b.circle('Ring Outline', { x: b.X(b.W * 0.55, d), y: -d * 0.35, w: d, h: d, stroke: a, sw: Math.round(8 * b.u), op: 0.5 });
    b.circle('Ring Fill', { x: b.X(-b.W * 0.08, b.W * 0.3), y: b.H * 0.82, w: b.W * 0.3, h: b.W * 0.3, fill: c, op: 0.25 });
    b.circle('Dot', { x: b.X(b.W * 0.86, 40 * b.u), y: b.H * 0.66, w: 40 * b.u, h: 40 * b.u, fill: a, op: 0.55 });
  },
  burst(b) {
    const [a, c] = decoPair(b);
    b.path('Starburst', 'burst16', { x: b.X(b.W * 0.66, b.W * 0.46), y: -b.W * 0.12, w: b.W * 0.46, h: b.W * 0.46, fill: a, op: 0.26, rot: 8 });
    b.path('Sparkle', 'sparkle', { x: b.X(b.W * 0.06, b.W * 0.1), y: b.H * 0.84, w: b.W * 0.1, h: b.W * 0.1, fill: c, op: 0.6 });
  },
  stripes(b) {
    const [a, c] = decoPair(b);
    const w = b.W * 1.5;
    b.rect('Diagonal Band', { x: b.X(-b.W * 0.25, w), y: b.H * 0.9, w, h: b.H * 0.07, fill: a, op: 0.24, rot: b.flip ? 14 : -14 });
    b.rect('Diagonal Band 2', { x: b.X(-b.W * 0.25, w), y: b.H * 0.98, w, h: b.H * 0.03, fill: c, op: 0.3, rot: b.flip ? 14 : -14 });
  },
  arches(b) {
    const [a, c] = decoPair(b);
    const w = b.W * 0.56;
    b.path('Arch Back', 'arch', { x: b.X(b.W * 0.5, w), y: b.H * 0.72, w, h: b.H * 0.34, fill: a, op: 0.2 });
    b.path('Arch Front', 'arch', { x: b.X(b.W * 0.6, w * 0.62), y: b.H * 0.82, w: w * 0.62, h: b.H * 0.24, fill: c, op: 0.28 });
  },
  sparkles(b) {
    const [a, c] = decoPair(b);
    const spots = [
      [0.84, 0.08, 0.1, a],
      [0.07, 0.2, 0.05, c],
      [0.9, 0.82, 0.07, c],
      [0.12, 0.9, 0.09, a],
    ];
    spots.forEach(([x, y, s, col], i) => {
      const d = b.W * s;
      b.path(`Sparkle ${i + 1}`, 'sparkle', { x: b.X(b.W * x, d), y: b.H * y, w: d, h: d, fill: col, op: 0.55 });
    });
  },
  corners(b) {
    const [a, c] = decoPair(b);
    const s = b.W * 0.34;
    b.path('Corner Triangle', 'rtri', { x: b.X(0, s), y: 0, w: s, h: s, fill: a, op: 0.3, flipH: b.flip });
    b.path('Corner Triangle 2', 'rtriBR', { x: b.X(b.W - s * 0.8, s * 0.8), y: b.H - s * 0.8, w: s * 0.8, h: s * 0.8, fill: c, op: 0.3, flipH: b.flip });
  },
  waves(b) {
    const [a, c] = decoPair(b);
    b.path('Wave Back', 'wave2', { x: 0, y: b.H * 0.86, w: b.W, h: b.H * 0.16, fill: a, op: 0.22 });
    b.path('Wave Front', 'wave', { x: 0, y: b.H * 0.92, w: b.W, h: b.H * 0.1, fill: c, op: 0.3 });
  },
  frame(b) {
    const [a] = decoPair(b);
    const p = Math.round(b.W * 0.035);
    b.rect('Frame Outer', { x: p, y: p, w: b.W - p * 2, h: b.H - p * 2, fill: 'transparent', stroke: a, sw: Math.max(2, Math.round(3 * b.u)), r: 0, op: 0.7 });
    b.rect('Frame Inner', { x: p * 1.8, y: p * 1.8, w: b.W - p * 3.6, h: b.H - p * 3.6, fill: 'transparent', stroke: a, sw: Math.max(1, Math.round(1.5 * b.u)), r: 0, op: 0.4 });
  },
  confetti(b) {
    const [a, c] = decoPair(b);
    const cols = [a, c, b.hl];
    for (let i = 0; i < 9; i += 1) {
      const edge = b.rng();
      const x = edge < 0.5 ? b.rng() * b.W : b.rng() < 0.5 ? b.rng() * b.W * 0.12 : b.W * (0.88 + b.rng() * 0.1);
      const y = edge < 0.5 ? (b.rng() < 0.5 ? b.rng() * b.H * 0.1 : b.H * (0.9 + b.rng() * 0.08)) : b.rng() * b.H;
      const s = (14 + b.rng() * 26) * b.u;
      const kind = i % 3;
      if (kind === 0) b.circle(`Confetti ${i + 1}`, { x, y, w: s, h: s, fill: cols[i % 3], op: 0.6 });
      else if (kind === 1) b.rect(`Confetti ${i + 1}`, { x, y, w: s * 1.8, h: s * 0.5, fill: cols[i % 3], pill: true, op: 0.6, rot: b.rng() * 180 });
      else b.path(`Confetti ${i + 1}`, 'plus', { x, y, w: s, h: s, fill: cols[i % 3], op: 0.6, rot: b.rng() * 45 });
    }
  },
  halfmoons(b) {
    const [a, c] = decoPair(b);
    const d = b.W * 0.36;
    b.path('Half Circle', 'semi', { x: b.X(b.W * 0.64, d), y: -d * 0.1, w: d, h: d * 0.55, fill: a, op: 0.26, flipV: true });
    b.path('Half Circle 2', 'semi', { x: b.X(b.W * 0.04, d * 0.8), y: b.H - d * 0.44, w: d * 0.8, h: d * 0.44, fill: c, op: 0.3 });
  },
  scallops(b) {
    const [a] = decoPair(b);
    b.path('Scallop Edge', 'scallop', { x: 0, y: b.H - b.H * 0.085, w: b.W, h: b.H * 0.09, fill: a, op: 0.3 });
    b.path('Scallop Edge Top', 'scallop', { x: 0, y: 0, w: b.W, h: b.H * 0.06, fill: a, op: 0.22, flipV: true });
  },
  plusgrid(b) {
    const [a] = decoPair(b);
    const s = 22 * b.u;
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        b.path(`Plus ${i * 3 + j + 1}`, 'plus', { x: b.X(b.W * 0.78 + i * s * 1.9, s), y: b.H * 0.05 + j * s * 1.9, w: s, h: s, fill: a, op: 0.4 });
      }
    }
  },
};

export const DECOR_STYLES = Object.keys(DECOR);

export { hashStr, mulberry32, pick };
