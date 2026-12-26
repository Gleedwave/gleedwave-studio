import { contrast } from '../util.mjs';
import { minContrast } from '../core.mjs';
import { fillA, fillB, cw, brandLine, CHECK_PATH } from './shared.mjs';

export const BANNER_HEADER = [
  {
    id: 'left-headline',
    name: 'Headline + Shapes',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const hd = b.text('Headline', t.banner[0], { x: b.X(m, W * 0.56), y: H * 0.15, w: W * 0.56, size: H * 0.21, min: 20, lines: 2, align: b.al('left') });
      b.text('Subheadline', t.banner[1], { x: b.X(m, W * 0.5), y: hd.bottom + H * 0.03, w: W * 0.5, size: H * 0.1, min: 14, lines: 1, font: 'body', upper: true, ls: 3, align: b.al('left'), color: b.hl, weight: 700 });
      const d = H * 0.95;
      b.circle('Disc', { x: b.X(W * 0.74, d), y: H * 0.1, w: d, h: d, fill: fillA(b) });
      b.path('Arch', 'arch', { x: b.X(W * 0.86, d * 0.6), y: H * 0.35, w: d * 0.6, h: d * 0.65, fill: fillB(b), op: 0.95 });
      b.path('Sparkle', 'sparkle', { x: b.X(W * 0.67, d * 0.2), y: H * 0.14, w: d * 0.2, h: d * 0.2, fill: b.hl });
    },
  },
  {
    id: 'centered-tagline',
    name: 'Centered Tagline',
    run(b, t) {
      const { W, H, m } = b;
      const hd = b.text('Headline', t.banner[0], { x: m, cy: H * 0.43, w: W - m * 2, size: H * 0.28, min: 22, lines: 1, align: 'center' });
      b.line('Rule Left', { x: m, y: H * 0.78, w: W * 0.2, fill: fillA(b), h: 4 });
      b.line('Rule Right', { x: W - m - W * 0.2, y: H * 0.78, w: W * 0.2, fill: fillA(b), h: 4 });
      b.text('Subheadline', t.banner[1], { x: W * 0.3, cy: H * 0.78 + 2, w: W * 0.4, size: H * 0.09, min: 12, lines: 1, font: 'body', upper: true, ls: 4, align: 'center', color: b.muted, weight: 700 });
      b.path('Sparkle', 'sparkle', { x: W / 2 - H * 0.06, y: Math.max(8, hd.y - H * 0.16), w: H * 0.12, h: H * 0.12, fill: fillB(b) });
    },
  },
  {
    id: 'chips-stripe',
    name: 'Gradient Stripe + Chips',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      b.rect('Stripe', { x: b.X(W * 0.62, W * 0.7), y: -H * 0.2, w: W * 0.7, h: H * 1.5, fill: fa, fillEnd: fillB(b), angle: 135, rot: b.flip ? -14 : 14 });
      const hd = b.text('Headline', t.banner[0], { x: b.X(m, W * 0.5), y: H * 0.14, w: W * 0.5, size: H * 0.25, min: 22, lines: 2, align: b.al('left') });
      let x = m;
      t.topic.items.forEach((it, i) => {
        const c = b.chip(`Chip ${i + 1}`, it, { x: b.flip ? W - x : x, y: Math.max(hd.bottom + H * 0.07, H * 0.68), size: Math.max(12, H * 0.055), fill: i % 2 ? fillB(b) : fillA(b), align: b.flip ? 'right' : 'left', upper: false, ls: 0 });
        x += c.w + 12;
      });
    },
  },
  {
    id: 'avatar-offset',
    name: 'Avatar Safe Zone',
    flip: true,
    run(b, t) {
      const { W, H } = b;
      const left = W * 0.3;
      b.circle('Avatar Zone', { x: b.X(W * 0.06, H * 0.78), y: H * 0.11, w: H * 0.78, h: H * 0.78, fill: 'transparent', stroke: fillA(b), sw: 6 });
      const hd = b.text('Headline', t.banner[0], { x: b.X(left, W - left - W * 0.05), y: H * 0.2, w: W - left - W * 0.05, size: H * 0.26, min: 22, lines: 2, align: b.al('left') });
      b.text('Subheadline', t.banner[1], { x: b.X(left, W - left - W * 0.05), y: hd.bottom + H * 0.05, w: W - left - W * 0.05, size: H * 0.1, min: 14, lines: 1, font: 'body', align: b.al('left'), color: b.muted, weight: 600 });
      b.rect('Accent Tab', { x: b.X(left, 80), y: hd.y - H * 0.09, w: 80, h: 8, fill: fillB(b), r: 4 });
    },
  },
  {
    id: 'two-tone',
    name: 'Two-Tone Split',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      b.rect('Brand Panel', { x: b.X(0, W * 0.38), y: 0, w: W * 0.38, h: H, fill: fa });
      b.text('Brand', t.topic.brand, { x: b.X(m * 0.7, W * 0.38 - m * 1.4), cy: H * 0.5, w: W * 0.38 - m * 1.4, size: H * 0.24, min: 18, lines: 2, on: fa, align: 'center' });
      b.text('Headline', t.banner[0], { x: b.X(W * 0.38 + m * 0.6, W * 0.62 - m * 1.2), cy: H * 0.4, w: W * 0.62 - m * 1.2, size: H * 0.24, min: 20, lines: 2, align: b.al('left') });
      b.text('Subheadline', t.banner[1], { x: b.X(W * 0.38 + m * 0.6, W * 0.62 - m * 1.2), y: H * 0.7, w: W * 0.62 - m * 1.2, size: H * 0.09, min: 12, lines: 1, font: 'body', upper: true, ls: 3, align: b.al('left'), color: b.hl, weight: 700 });
    },
  },
  {
    id: 'announcement',
    name: 'Announcement Bar',
    run(b, t) {
      const { W, H, m } = b;
      const pad = H * 0.16;
      const tint = b.dark ? b.pal.primary : b.pal.tint;
      b.rect('Bar', { x: m * 0.5, y: pad, w: W - m, h: H - pad * 2, fill: tint, r: (H - pad * 2) / 2, shadow: { enabled: true, color: 'rgba(15,23,42,0.2)', blur: 24, offsetX: 0, offsetY: 10 } });
      const k = b.chip('Kicker', t.topic.kicker, { x: m * 0.5 + (H - pad * 2) * 0.2, y: H * 0.38, size: Math.max(12, H * 0.07), fill: fillA(b), align: 'left' });
      const btn = b.button('Button', t.topic.cta, { x: W - m * 0.5 - (H - pad * 2) * 0.2, y: H * 0.5 - H * 0.075, size: Math.max(12, H * 0.07), fill: fillB(b), align: 'right' });
      b.text('Headline', t.banner[0], { x: k.right + 24, cy: H * 0.5, w: btn.x - 24 - (k.right + 24), size: H * 0.2, min: 16, lines: 2, on: tint, align: 'left' });
    },
  },
  {
    id: 'minimal-line',
    name: 'Minimal Line',
    run(b, t) {
      const { W, H, m } = b;
      b.text('Brand', t.topic.brand, { x: m, cy: H * 0.4, w: W - m * 2, size: H * 0.25, min: 18, lines: 1, upper: true, ls: Math.round(H * 0.04), align: 'center' });
      b.line('Rule', { x: W * 0.36, y: H * 0.64, w: W * 0.28, fill: fillA(b), h: 4 });
      b.text('Tagline', t.banner[1], { x: m, cy: H * 0.78, w: W - m * 2, size: H * 0.085, min: 12, lines: 1, font: 'body', align: 'center', color: b.muted, upper: true, ls: 4, weight: 600 });
      [0.05, 0.95].forEach((p, i) => b.path(`Plus ${i + 1}`, 'plus', { x: W * p - H * 0.05, y: H * 0.4 - H * 0.05, w: H * 0.1, h: H * 0.1, fill: fillB(b), op: 0.9 }));
    },
  },
];

const quoteSize = (b, area = 1) => b.H * 0.075 * area;

export const QUOTE_CARD = [
  {
    id: 'big-mark',
    name: 'Giant Quote Mark',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const wide = W > H * 1.3;
      const ms = (wide ? H * 0.2 : 170 * u);
      b.path('Quote Mark', 'quote', { x: b.X(m, ms), y: H * 0.1, w: ms, h: ms * 0.8, fill: fillA(b) });
      const q = b.text('Quote', t.quote[0], { x: b.X(m, cw(b)), y: H * 0.1 + ms * 0.8 + H * 0.04, w: cw(b), size: H * (wide ? 0.13 : 0.088), min: 30, lines: 5, align: b.al('left') });
      b.line('Divider', { x: b.X(m, 90 * u), y: q.bottom + H * 0.035, w: 90 * u, fill: fillB(b) });
      b.text('Author', t.quote[1], { x: b.X(m, cw(b)), y: q.bottom + H * 0.07, w: cw(b), size: 30 * u, lines: 1, font: 'body', align: b.al('left'), color: b.muted, upper: true, ls: 4 * u, weight: 700 });
      brandLine(b, t, H - m * 0.9, b.al('right'));
    },
  },
  {
    id: 'left-bar',
    name: 'Left Accent Bar',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const bx = m + 44 * u;
      const bw = W - bx - m;
      const q = b.text('Quote', t.quote[0], { x: b.X(bx, bw), cy: H * 0.46, w: bw, size: H * 0.1, min: 30, lines: 5, align: b.al('left') });
      b.rect('Accent Bar', { x: b.X(m, 14 * u), y: q.y, w: 14 * u, h: q.h + 90 * u, fill: fillA(b), r: 7 * u });
      b.text('Author', t.quote[1], { x: b.X(bx, bw), y: q.bottom + 30 * u, w: bw, size: 32 * u, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 4 * u, weight: 700 });
      brandLine(b, t, H - m * 0.9, b.al('left'), { x: b.X(bx, bw), w: bw });
    },
  },
  {
    id: 'card-on-color',
    name: 'Card on Color',
    run(b, t) {
      const { W, H, u, m } = b;
      const tint = b.dark ? b.pal.primary : b.pal.paper;
      const card = { x: m * 0.8, y: H * 0.14, w: W - m * 1.6, h: H * 0.72 };
      b.rect('Card', { ...card, fill: tint, r: 32 * u, shadow: { enabled: true, color: 'rgba(15,23,42,0.25)', blur: 40, offsetX: 0, offsetY: 20 } });
      b.path('Quote Mark', 'quote', { x: W / 2 - 40 * u, y: card.y + 50 * u, w: 80 * u, h: 64 * u, fill: fillA(b) === tint ? b.hl : fillA(b) });
      const q = b.text('Quote', t.quote[0], { x: card.x + 60 * u, y: card.y + 150 * u, w: card.w - 120 * u, size: H * 0.075, min: 28, lines: 5, on: tint, align: 'center' });
      b.text('Author', t.quote[1], { x: card.x + 60 * u, y: Math.min(q.bottom + 30 * u, card.y + card.h - 90 * u), w: card.w - 120 * u, size: 28 * u, lines: 1, font: 'body', on: tint, align: 'center', upper: true, ls: 4 * u, weight: 700 });
      brandLine(b, t, H - m * 0.95);
    },
  },
  {
    id: 'centered-minimal',
    name: 'Centered Minimal',
    run(b, t) {
      const { W, H, u, m } = b;
      b.path('Sparkle', 'sparkle', { x: W / 2 - 34 * u, y: H * 0.16, w: 68 * u, h: 68 * u, fill: fillA(b) });
      const q = b.text('Quote', t.quote[0], { x: m * 1.2, cy: H * 0.48, w: W - m * 2.4, size: H * 0.088, min: 30, lines: 5, align: 'center' });
      b.text('Author', `— ${t.quote[1]}`, { x: m, y: q.bottom + 40 * u, w: cw(b), size: 30 * u, lines: 1, font: 'body', align: 'center', color: b.muted, weight: 600 });
      brandLine(b, t, H - m * 0.95);
    },
  },
  {
    id: 'arch-panel',
    name: 'Arch Panel',
    run(b, t) {
      const { W, H, u, m } = b;
      const aw = W - m * 2;
      const fa = fillA(b);
      b.path('Arch Panel', 'arch', { x: m, y: H * 0.08, w: aw, h: H * 0.8, fill: fa });
      const q = b.text('Quote', t.quote[0], { x: m + aw * 0.12, cy: H * 0.52, w: aw * 0.76, size: H * 0.07, min: 26, lines: 5, on: fa, align: 'center' });
      b.text('Author', t.quote[1], { x: m + aw * 0.12, y: q.bottom + 34 * u, w: aw * 0.76, size: 26 * u, lines: 1, font: 'body', on: fa, align: 'center', upper: true, ls: 4 * u, weight: 700 });
      b.path('Sparkle', 'sparkle', { x: W / 2 - 30 * u, y: H * 0.2, w: 60 * u, h: 60 * u, fill: b.pal.paper });
      brandLine(b, t, H - m * 0.7);
    },
  },
  {
    id: 'bottom-band',
    name: 'Bottom Author Band',
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      const bh = H * 0.18;
      b.rect('Author Band', { x: 0, y: H - bh, w: W, h: bh, fill: fa });
      b.text('Quote', t.quote[0], { x: m, cy: (H - bh) / 2 + H * 0.02, w: cw(b), size: H * 0.095, min: 30, lines: 5, align: 'left' });
      b.text('Author', t.quote[1], { x: m, cy: H - bh / 2, w: cw(b) * 0.55, size: 32 * u, lines: 1, font: 'body', on: fa, align: 'left', upper: true, ls: 3 * u, weight: 700 });
      b.text('Brand', t.topic.brand, { x: W - m - cw(b) * 0.4, cy: H - bh / 2, w: cw(b) * 0.4, size: 24 * u, lines: 1, font: 'body', on: fa, align: 'right', upper: true, ls: 3 * u, weight: 600 });
      b.path('Quote Mark', 'quote', { x: m, y: H * 0.07, w: 90 * u, h: 72 * u, fill: fillB(b) });
    },
  },
  {
    id: 'circle-frame',
    name: 'Circle Frame',
    run(b, t) {
      const { W, H, u, m } = b;
      const d = Math.min(W, H) * 0.78;
      b.circle('Frame Ring', { x: (W - d) / 2, y: (H - d) / 2 - H * 0.02, w: d, h: d, stroke: fillA(b), sw: 10 * u, fill: 'transparent' });
      b.circle('Frame Dot', { x: (W + d) / 2 - 40 * u, y: (H - d) / 2 + d * 0.14, w: 56 * u, h: 56 * u, fill: fillB(b) });
      const q = b.text('Quote', t.quote[0], { x: (W - d) / 2 + d * 0.14, cy: H / 2 - H * 0.04, w: d * 0.72, size: d * 0.1, min: 26, lines: 5, align: 'center' });
      b.text('Author', t.quote[1], { x: (W - d) / 2 + d * 0.14, y: q.bottom + 24 * u, w: d * 0.72, size: 26 * u, lines: 1, font: 'body', color: b.muted, align: 'center', upper: true, ls: 4 * u, weight: 700 });
      brandLine(b, t, H - m * 0.7);
    },
  },
  {
    id: 'highlight-last',
    name: 'Highlighted Ending',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const words = t.quote[0].split(' ');
      const tail = words.slice(-2).join(' ');
      const lead = words.slice(0, -2).join(' ');
      const lead1 = b.text('Quote', lead, { x: b.X(m, cw(b)), y: H * 0.2, w: cw(b), size: H * 0.115, min: 30, lines: 3, align: b.al('left'), lh: 1.02 });
      const tail1 = b.text('Quote Highlight', tail, { x: b.X(m, cw(b)), y: lead1.bottom + 6, w: cw(b), size: lead1.size, min: 30, lines: 2, align: b.al('left'), color: b.hl, lh: 1.02 });
      b.text('Author', t.quote[1], { x: b.X(m, cw(b)), y: tail1.bottom + 40 * u, w: cw(b), size: 30 * u, lines: 1, font: 'body', align: b.al('left'), color: b.muted, upper: true, ls: 4 * u, weight: 700 });
      b.rect('Accent Tab', { x: b.X(m, 120 * u), y: H * 0.11, w: 120 * u, h: 14 * u, fill: fillA(b), r: 7 * u });
    },
  },
];

export const PRODUCT_PROMO = [
  {
    id: 'pedestal',
    name: 'Product Pedestal',
    run(b, t) {
      const { W, H, u, m } = b;
      const tall = H > W * 1.2;
      const d = W * 0.66;
      const cy = H * (tall ? 0.36 : 0.38);
      const fa = fillA(b);
      b.circle('Backdrop', { x: (W - d) / 2, y: cy - d / 2, w: d, h: d, fill: fillB(b), op: 0.92 });
      b.rect('Product Tile', { x: W / 2 - d * 0.2, y: cy - d * 0.2, w: d * 0.4, h: d * 0.4, fill: fa, r: d * 0.08, rot: -10, shadow: { enabled: true, color: 'rgba(15,23,42,0.3)', blur: 40, offsetX: 0, offsetY: 24 } });
      b.path('Product Spark', 'sparkle', { x: W / 2 - d * 0.09, y: cy - d * 0.09, w: d * 0.18, h: d * 0.18, fill: b.pal.paper, rot: -10 });
      b.chip('Kicker', t.badge, { x: W / 2, y: H * 0.06, size: 26 * u, fill: fa, align: 'center' });
      const bd = W * 0.24;
      b.circle('Price Badge', { x: W - m - bd, y: cy + d * 0.2, w: bd, h: bd, fill: b.pal.ink === fa ? b.pal.primary : b.pal.ink, shadow: { enabled: true, color: 'rgba(15,23,42,0.3)', blur: 24, offsetX: 0, offsetY: 12 } });
      b.text('Price', t.topic.price, { x: W - m - bd + bd * 0.1, cy: cy + d * 0.2 + bd / 2, w: bd * 0.8, size: bd * 0.28, min: 16, lines: 1, on: b.pal.ink === fa ? b.pal.primary : b.pal.ink, align: 'center' });
      const hy = cy + d / 2 + H * 0.025;
      const hd = b.text('Product Name', t.topic.product, { x: m, y: hy, w: cw(b), size: H * 0.058, min: 26, lines: 2, align: 'center' });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(hd.bottom + H * 0.025, H * 0.88), fill: fillB(b), align: 'center' });
    },
  },
  {
    id: 'split-sale',
    name: 'Split Sale',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const tall = H > W * 1.2;
      const k = b.chip('Kicker', t.badge, { x: m, y: H * 0.08, size: 24 * u, fill: fillA(b), align: 'start' });
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, cw(b)), y: k.bottom + H * 0.03, w: cw(b) * (tall ? 1 : 0.72), size: H * 0.085, min: 30, lines: 3, align: b.al('left') });
      b.text('Subheadline', t.topic.sub, { x: b.X(m, cw(b) * 0.62), y: hd.bottom + H * 0.02, w: cw(b) * 0.62, size: 30 * u, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
      const d = W * (tall ? 0.8 : 0.7);
      const cy = H * (tall ? 0.62 : 0.66);
      b.circle('Product Disc', { x: b.X(W - d * 0.72, d), y: cy - d / 2, w: d, h: d, fill: fillB(b) });
      b.path('Product Arch', 'arch', { x: b.X(W - d * 0.72 + d * 0.28, d * 0.44), y: cy - d * 0.34, w: d * 0.44, h: d * 0.6, fill: fillA(b), rot: b.flip ? 6 : -6 });
      b.text('Price', t.topic.price, { x: b.X(m, 400 * u), y: H * 0.74, w: 400 * u, size: H * 0.11, min: 36, lines: 1, align: b.al('left'), color: b.hl });
      b.button('Button', t.topic.cta, { x: m, y: H * 0.88, fill: fillA(b), align: 'start' });
    },
  },
  {
    id: 'flash-sale',
    name: 'Flash Sale Countdown',
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      b.chip('Kicker', 'Flash Deal', { x: W / 2, y: H * 0.07, size: 28 * u, fill: fillB(b), align: 'center' });
      const off = b.text('Offer', t.topic.offer, { x: m, y: H * 0.15, w: cw(b), size: H * 0.19, min: 40, lines: 2, align: 'center', color: minContrast(fa, b.bgs) >= 3 ? fa : b.hl, lh: 1.0, upper: true });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: off.bottom + H * 0.02, w: cw(b), size: H * 0.06, min: 24, lines: 2, font: 'body', align: 'center', color: b.fg, weight: 700 });
      const pw = 190 * u;
      const gap = 40 * u;
      const total = pw * 3 + gap * 2;
      const py = Math.max(hd.bottom + H * 0.04, H * 0.6);
      [['02', 'Hours'], ['14', 'Mins'], ['36', 'Secs']].forEach(([v, l], i) => {
        const x = (W - total) / 2 + i * (pw + gap);
        const f = i === 2 ? fa : b.dark ? b.pal.primary : b.pal.ink;
        b.rect(`Timer ${l} Box`, { x, y: py, w: pw, h: pw * 1.1, fill: f, r: 28 * u });
        b.text(`Timer ${l}`, v, { x, cy: py + pw * 0.4, w: pw, size: pw * 0.55, lines: 1, on: f, align: 'center' });
        b.text(`Timer ${l} Label`, l, { x, y: py + pw * 0.8 + 8 * u, w: pw, size: 22 * u, lines: 1, font: 'body', on: f, align: 'center', upper: true, ls: 3 * u, weight: 700 });
      });
      b.button('Button', t.topic.cta, { x: W / 2, y: py + pw * 1.1 + H * 0.035, size: 30 * u, fill: fillB(b), align: 'center' });
    },
  },
  {
    id: 'feature-callouts',
    name: 'Feature Callouts',
    run(b, t) {
      const { W, H, u, m } = b;
      const d = W * 0.46;
      const cy = H * 0.46;
      const fa = fillA(b);
      b.text('Product Name', t.topic.product, { x: m, y: H * 0.07, w: cw(b), size: H * 0.07, min: 26, lines: 2, align: 'center' });
      b.circle('Product Disc', { x: (W - d) / 2, y: cy - d / 2, w: d, h: d, fill: fa });
      b.path('Product Spark', 'sparkle', { x: W / 2 - d * 0.2, y: cy - d * 0.2, w: d * 0.4, h: d * 0.4, fill: b.pal.paper });
      const spots = [
        [0.04, -0.34, 'left'],
        [0.5, -0.34, 'right'],
        [0.26, 0.44, 'center'],
      ];
      t.topic.items.forEach((it, i) => {
        const [fx, fy, al] = spots[i];
        const cw2 = W * 0.46;
        const x = al === 'center' ? (W - cw2) / 2 : al === 'left' ? W * 0.04 : W * 0.5;
        const fill = i % 2 ? fillB(b) : b.dark ? b.pal.primary : b.pal.tint;
        const cyy = cy + d * fy * (i === 2 ? 1.0 : 1.05) + (i === 2 ? d * 0.08 : 0);
        b.rect(`Callout ${i + 1} Background`, { x, y: cyy - 40 * u, w: cw2, h: 80 * u, fill, pill: true });
        b.text(`Callout ${i + 1}`, it, { x: x + 24 * u, cy: cyy, w: cw2 - 48 * u, size: 28 * u, min: 16, lines: 1, font: 'body', on: fill, align: 'center', weight: 700 });
      });
      b.button('Button', `${t.topic.cta} · ${t.topic.price}`, { x: W / 2, y: H * 0.88, fill: fillB(b), align: 'center' });
    },
  },
  {
    id: 'new-arrival',
    name: 'New Arrival Arch',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const aw = W * 0.5;
      const ah = H * 0.5;
      const fa = fillA(b);
      b.path('Arch', 'arch', { x: b.X(W - m - aw, aw), y: H * 0.1, w: aw, h: ah, fill: fa });
      b.circle('Orb', { x: b.X(W - m - aw + aw * 0.25, aw * 0.5), y: H * 0.1 + ah * 0.3, w: aw * 0.5, h: aw * 0.5, fill: fillB(b) });
      b.rect('Product Tile', { x: b.X(W - m - aw + aw * 0.32, aw * 0.36), y: H * 0.1 + ah * 0.34, w: aw * 0.36, h: aw * 0.36, fill: b.pal.paper, r: aw * 0.06, rot: 8 });
      b.chip('Kicker', t.badge, { x: m, y: H * 0.12, size: 24 * u, fill: fa, align: 'start' });
      const hd = b.text('Product Name', t.topic.product, { x: b.X(m, W * 0.38), y: H * 0.22, w: W * 0.38, size: H * 0.075, min: 26, lines: 4, align: b.al('left') });
      b.text('Price', t.topic.price, { x: b.X(m, W * 0.38), y: hd.bottom + 20 * u, w: W * 0.38, size: H * 0.07, min: 26, lines: 1, align: b.al('left'), color: b.hl });
      const sub = b.text('Subheadline', t.topic.sub, { x: b.X(m, cw(b)), y: H * 0.1 + ah + H * 0.05, w: cw(b), size: 34 * u, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
      b.button('Button', t.topic.cta, { x: m, y: Math.max(sub.bottom + H * 0.04, H * 0.82), fill: fillB(b), align: 'start' });
    },
  },
  {
    id: 'bundle-deal',
    name: 'Bundle Deal',
    run(b, t) {
      const { W, H, u, m } = b;
      const d = W * 0.32;
      const y = H * 0.2;
      const fa = fillA(b);
      const fb = fillB(b);
      b.chip('Kicker', t.badge, { x: W / 2, y: H * 0.08, size: 26 * u, fill: fa, align: 'center' });
      b.circle('Item One', { x: W * 0.1, y, w: d, h: d, fill: fa });
      b.circle('Item Two', { x: W * 0.9 - d, y, w: d, h: d, fill: fb });
      b.path('Plus Sign', 'plus', { x: W / 2 - 36 * u, y: y + d / 2 - 36 * u, w: 72 * u, h: 72 * u, fill: b.hl });
      b.text('Item One Label', t.topic.items[0], { x: W * 0.1 + d * 0.1, cy: y + d / 2, w: d * 0.8, size: d * 0.14, min: 14, lines: 3, font: 'body', on: fa, align: 'center', weight: 700 });
      b.text('Item Two Label', t.topic.items[1], { x: W * 0.9 - d + d * 0.1, cy: y + d / 2, w: d * 0.8, size: d * 0.14, min: 14, lines: 3, font: 'body', on: fb, align: 'center', weight: 700 });
      const off = b.text('Offer', t.topic.offer, { x: m, y: y + d + H * 0.04, w: cw(b), size: H * 0.095, min: 36, lines: 1, align: 'center', color: b.hl, upper: true, lh: 1.0 });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: off.bottom + H * 0.02, w: cw(b), size: H * 0.05, min: 22, lines: 2, font: 'body', align: 'center', weight: 700 });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(hd.bottom + H * 0.035, H * 0.86), fill: fb, align: 'center' });
    },
  },
  {
    id: 'price-card',
    name: 'Price Card',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const tint = b.dark ? b.pal.primary : b.pal.paper;
      const card = { x: m * 0.9, y: H * 0.12, w: W - m * 1.8, h: H * 0.72 };
      b.rect('Card', { ...card, fill: tint, r: 36 * u, shadow: { enabled: true, color: 'rgba(15,23,42,0.28)', blur: 44, offsetX: 0, offsetY: 22 } });
      const bd = W * 0.22;
      const fa = fillA(b);
      b.path('Badge', 'burst16', { x: b.X(W - m * 0.9 - bd * 0.7, bd), y: card.y - bd * 0.4, w: bd, h: bd, fill: fa, rot: 12 });
      b.text('Badge Text', t.badge, { x: b.X(W - m * 0.9 - bd * 0.7 + bd * 0.14, bd * 0.72), cy: card.y - bd * 0.4 + bd / 2, w: bd * 0.72, size: bd * 0.18, min: 12, lines: 2, on: fa, align: 'center', rot: 12 });
      const pn = b.text('Product Name', t.topic.product, { x: b.X(card.x + 48 * u, card.w * 0.68), y: card.y + 70 * u, w: card.w * 0.68, size: H * 0.06, min: 26, lines: 2, on: tint, align: b.al('left') });
      const pr = b.text('Price', t.topic.price, { x: b.X(card.x + 48 * u, card.w - 96 * u), y: pn.bottom + 20 * u, w: card.w - 96 * u, size: H * 0.13, min: 40, lines: 1, align: b.al('left'), color: contrast(fa, tint) >= 3 ? fa : undefined, on: tint });
      let y = pr.bottom + 26 * u;
      t.topic.items.forEach((it, i) => {
        b.path(`Check ${i + 1}`, CHECK_PATH, { x: b.X(card.x + 48 * u, 34 * u), y: y + 4 * u, w: 34 * u, h: 34 * u, fill: fillB(b) === tint ? b.hl : fillB(b) });
        const r = b.text(`Feature ${i + 1}`, it, { x: b.X(card.x + 100 * u, card.w - 148 * u), y, w: card.w - 148 * u, size: 32 * u, min: 16, lines: 1, font: 'body', on: tint, align: b.al('left'), weight: 600 });
        y = r.bottom + 18 * u;
      });
      b.button('Button', t.topic.cta, { x: card.x + 48 * u, y: Math.max(y + 24 * u, card.y + card.h - 130 * u), fill: fa, align: 'start' });
      brandLine(b, t, H - m * 0.75);
    },
  },
  {
    id: 'lifestyle-band',
    name: 'Lifestyle Band',
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      const by = H * 0.34;
      const bh = H * 0.3;
      b.rect('Band', { x: 0, y: by, w: W, h: bh, fill: fa, fillEnd: fillB(b), angle: 100 });
      [0.1, 0.45, 0.78].forEach((p, i) => b.circle(`Band Orb ${i + 1}`, { x: W * p, y: by + bh * (i === 1 ? 0.55 : 0.1), w: bh * (i === 1 ? 0.7 : 0.9), h: bh * (i === 1 ? 0.7 : 0.9), fill: b.pal.paper, op: 0.18 }));
      b.text('Band Headline', t.topic.headline, { x: m, cy: by + bh / 2, w: cw(b), size: H * 0.09, min: 28, lines: 2, on: fa, align: 'center' });
      b.chip('Kicker', t.badge, { x: W / 2, y: H * 0.14, size: 26 * u, fill: fillB(b), align: 'center' });
      const pn = b.text('Product Name', t.topic.product, { x: m, y: by + bh + H * 0.04, w: cw(b), size: H * 0.055, min: 26, lines: 2, align: 'center' });
      const pr = b.text('Price', t.topic.price, { x: m, y: pn.bottom + H * 0.01, w: cw(b), size: H * 0.08, min: 30, lines: 1, align: 'center', color: b.hl });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(pr.bottom + H * 0.03, H * 0.86), fill: fillB(b), align: 'center' });
    },
  },
];
