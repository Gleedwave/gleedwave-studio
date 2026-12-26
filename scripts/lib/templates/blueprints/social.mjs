import { fillA, fillB, cw, brandLine } from './shared.mjs';

/** Each blueprint: { id, name, flip?, run(b, t) } — draws into Builder `b` using copy bundle `t`. */

const bullets = (b, t, x, y, w, gap, size, items = t.topic.items, col = b.fg) => {
  let cy = y;
  items.forEach((it, i) => {
    b.circle(`Bullet ${i + 1}`, { x: b.X(x, 14 * b.u), y: cy + size * 0.38, w: 14 * b.u, h: 14 * b.u, fill: fillB(b) });
    const r = b.text(`Feature ${i + 1}`, it, { x: b.X(x + 30 * b.u, w - 30 * b.u), y: cy, w: w - 30 * b.u, size, min: 14, lines: 1, font: 'body', align: b.al('left'), color: col, weight: 600 });
    cy = r.bottom + gap;
  });
  return cy;
};

export const INSTAGRAM_POST = [
  {
    id: 'centered-stack',
    name: 'Centered Stack',
    run(b, t) {
      const { W, H, u, m } = b;
      const k = b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.11, size: 24 * u, fill: fillA(b), align: 'center' });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: k.bottom + H * 0.04, w: cw(b), size: H * 0.115, lines: 3, align: 'center' });
      const sub = b.text('Subheadline', t.topic.sub, { x: W * 0.12, y: hd.bottom + H * 0.03, w: W * 0.76, size: 34 * u, lines: 2, font: 'body', align: 'center', color: b.muted });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(sub.bottom + H * 0.05, H * 0.76), fill: fillB(b), align: 'center' });
      brandLine(b, t, H - m * 1.15);
    },
  },
  {
    id: 'split-color',
    name: 'Split Color Block',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const topH = H * 0.56;
      const fa = fillA(b);
      b.rect('Color Block', { x: 0, y: 0, w: W, h: topH, fill: fa });
      b.text('Kicker', t.topic.kicker, { x: b.X(m, cw(b) * 0.7), y: H * 0.085, w: cw(b) * 0.7, size: 24 * u, lines: 1, font: 'body', upper: true, ls: 4 * u, on: fa, align: b.al('left'), weight: 700 });
      b.text('Headline', t.topic.headline, { x: b.X(m, cw(b) * 0.9), y: H * 0.15, w: cw(b) * 0.9, size: H * 0.095, lines: 2, on: fa, align: b.al('left') });
      const d = W * 0.27;
      const fb = fillB(b) === fa ? b.hl : fillB(b);
      b.circle('Offer Badge', { x: b.X(W - m - d, d), y: topH - d / 2, w: d, h: d, fill: fb, shadow: { enabled: true, color: 'rgba(15,23,42,0.25)', blur: 24, offsetX: 0, offsetY: 12 } });
      b.text('Offer', t.topic.offer, { x: b.X(W - m - d + d * 0.12, d * 0.76), cy: topH, w: d * 0.76, size: d * 0.22, lines: 2, on: fb, align: 'center' });
      b.text('Subheadline', t.topic.sub, { x: b.X(m, cw(b) - d - 30 * u), y: topH + H * 0.07, w: cw(b) - d - 30 * u, size: 32 * u, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
      b.button('Button', t.topic.cta, { x: m, y: H * 0.8, fill: fillB(b), align: 'start' });
      brandLine(b, t, H - m * 1.0, b.al('right'));
    },
  },
  {
    id: 'offer-burst',
    name: 'Offer Starburst',
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.07, size: 24 * u, fill: fillB(b), align: 'center' });
      const d = Math.min(W * 0.78, H * 0.42);
      b.path('Offer Burst', 'burst16', { x: (W - d) / 2, y: H * 0.16, w: d, h: d, fill: fa, rot: 6 });
      b.text('Offer', t.topic.offer, { x: (W - d) / 2 + d * 0.16, cy: H * 0.16 + d / 2, w: d * 0.68, size: d * 0.26, lines: 2, on: fa, align: 'center' });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: H * 0.16 + d + H * 0.035, w: cw(b), size: H * 0.075, lines: 2, align: 'center' });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(hd.bottom + H * 0.03, H * 0.8), fill: fillB(b), align: 'center' });
      brandLine(b, t, H - m * 0.75);
    },
  },
  {
    id: 'left-bar',
    name: 'Accent Bar Left',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const bx = m + 40 * u;
      const bw = W - bx - m;
      const bar = b.rect('Accent Bar', { x: b.X(m, 14 * u), y: H * 0.17, w: 14 * u, h: 200, fill: fillA(b), r: 7 * u });
      const k = b.text('Kicker', t.topic.kicker, { x: b.X(bx, bw), y: H * 0.17, w: bw, size: 26 * u, lines: 1, font: 'body', upper: true, ls: 4 * u, color: b.hl, align: b.al('left'), weight: 700 });
      const hd = b.text('Headline', t.topic.headline, { x: b.X(bx, bw), y: k.bottom + H * 0.025, w: bw, size: H * 0.105, lines: 3, align: b.al('left') });
      const sub = b.text('Subheadline', t.topic.sub, { x: b.X(bx, bw), y: hd.bottom + H * 0.03, w: bw * 0.9, size: 32 * u, lines: 2, font: 'body', align: b.al('left'), color: b.muted });
      const end = bullets(b, t, bx, sub.bottom + H * 0.04, bw, 12 * u, 30 * u);
      bar.h = Math.round(end - bar.y - 12 * u);
      b.button('Button', t.topic.cta, { x: bx, y: Math.max(end + H * 0.03, H * 0.8), fill: fillB(b), align: 'start' });
      brandLine(b, t, H - m * 0.95, b.al('left'), { x: b.X(bx, bw), w: bw });
    },
  },
  {
    id: 'frame-card',
    name: 'Framed Card',
    run(b, t) {
      const { W, H, u, m } = b;
      const p = m * 0.7;
      const card = { x: p, y: H * 0.13, w: W - p * 2, h: H * 0.68 };
      const tint = b.dark ? b.pal.primary : b.pal.tint;
      b.rect('Card', { ...card, fill: tint, r: 28 * u, shadow: { enabled: true, color: 'rgba(15,23,42,0.22)', blur: 36, offsetX: 0, offsetY: 18 } });
      const k = b.text('Kicker', t.topic.kicker, { x: card.x + 40 * u, y: card.y + 56 * u, w: card.w - 80 * u, size: 24 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, on: tint, align: 'center', weight: 700 });
      const hd = b.text('Headline', t.topic.headline, { x: card.x + 48 * u, y: k.bottom + 24 * u, w: card.w - 96 * u, size: H * 0.095, lines: 3, on: tint, align: 'center' });
      b.line('Divider', { x: W / 2 - 50 * u, y: hd.bottom + 26 * u, w: 100 * u, fill: fillB(b) === tint ? b.hl : fillB(b) });
      b.text('Subheadline', t.topic.sub, { x: card.x + 70 * u, y: hd.bottom + 56 * u, w: card.w - 140 * u, size: 30 * u, lines: 3, font: 'body', on: tint, align: 'center' });
      b.button('Button', t.topic.cta, { x: W / 2, y: card.y + card.h - 100 * u, fill: fillA(b), align: 'center' });
      brandLine(b, t, H - m * 1.05);
    },
  },
  {
    id: 'diagonal-band',
    name: 'Diagonal Band',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const rot = b.flip ? 7 : -7;
      const fa = fillA(b);
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.12, size: 24 * u, fill: fillB(b), align: 'center' });
      b.rect('Diagonal Band', { x: -W * 0.15, y: H * 0.34, w: W * 1.3, h: H * 0.27, fill: fa, rot });
      b.text('Headline', t.topic.headline, { x: m, cy: H * 0.475, w: cw(b), size: H * 0.1, lines: 2, on: fa, align: 'center', rot });
      const sub = b.text('Subheadline', t.topic.sub, { x: W * 0.13, y: H * 0.7, w: W * 0.74, size: 32 * u, lines: 2, font: 'body', align: 'center', color: b.muted });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(sub.bottom + H * 0.03, H * 0.83), fill: fillB(b), align: 'center' });
    },
  },
  {
    id: 'big-type',
    name: 'Big Type',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const k = b.text('Kicker', t.topic.kicker, { x: b.X(m, cw(b)), y: H * 0.09, w: cw(b), size: 26 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, color: b.hl, align: b.al('left'), weight: 700 });
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, cw(b)), y: k.bottom + H * 0.03, w: cw(b), size: H * 0.15, min: 56, lines: 3, align: b.al('left'), lh: 1.0, upper: true });
      b.rect('Underline Bar', { x: b.X(m, W * 0.22), y: hd.bottom + H * 0.03, w: W * 0.22, h: 12 * u, fill: fillB(b), r: 6 * u });
      b.text('Subheadline', t.topic.sub, { x: b.X(m, cw(b) * 0.75), y: hd.bottom + H * 0.08, w: cw(b) * 0.75, size: 32 * u, lines: 2, font: 'body', align: b.al('left'), color: b.muted });
      b.button('Button', t.topic.cta, { x: m, y: H * 0.84, fill: fillA(b), align: 'start' });
    },
  },
  {
    id: 'arch-hero',
    name: 'Arch Hero',
    run(b, t) {
      const { W, H, u, m } = b;
      const aw = W * 0.58;
      const ah = H * 0.4;
      const ax = (W - aw) / 2;
      b.path('Arch Panel', 'arch', { x: ax, y: H * 0.09, w: aw, h: ah, fill: fillA(b) });
      b.circle('Sun', { x: ax + aw * 0.3, y: H * 0.09 + ah * 0.28, w: aw * 0.4, h: aw * 0.4, fill: fillB(b) });
      b.path('Sparkle', 'sparkle', { x: ax + aw * 0.72, y: H * 0.09 + ah * 0.1, w: aw * 0.14, h: aw * 0.14, fill: b.dark ? b.pal.paper : b.pal.paper });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: H * 0.09 + ah + H * 0.04, w: cw(b), size: H * 0.085, lines: 2, align: 'center' });
      b.text('Subheadline', t.topic.sub, { x: W * 0.14, y: hd.bottom + H * 0.015, w: W * 0.72, size: 30 * u, lines: 2, font: 'body', align: 'center', color: b.muted });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(H * 0.86, hd.bottom + H * 0.12), fill: fillB(b), align: 'center' });
    },
  },
];

export const INSTAGRAM_STORY = [
  {
    id: 'center-stack',
    name: 'Centered Story',
    run(b, t) {
      const { W, H, u, m } = b;
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.2, size: 28 * u, fill: fillA(b), align: 'center' });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: H * 0.27, w: cw(b), size: 150 * u, lines: 4, align: 'center' });
      const sub = b.text('Subheadline', t.topic.sub, { x: W * 0.11, y: hd.bottom + H * 0.025, w: W * 0.78, size: 40 * u, lines: 3, font: 'body', align: 'center', color: b.muted });
      b.button('Swipe Up', `${t.topic.cta} ↑`, { x: W / 2, y: Math.max(sub.bottom + H * 0.05, H * 0.78), size: 30 * u, fill: fillB(b), align: 'center' });
      brandLine(b, t, H * 0.93);
    },
  },
  {
    id: 'top-arch',
    name: 'Headline + Arch',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, cw(b)), y: H * 0.09, w: cw(b), size: 135 * u, lines: 3, align: b.al('left') });
      const ay = Math.max(hd.bottom + H * 0.03, H * 0.36);
      const aw = W * 0.74;
      const ah = H * 0.34;
      const ax = b.X((W - aw) / 2, aw);
      b.path('Arch Panel', 'arch', { x: ax, y: ay, w: aw, h: ah, fill: fillA(b) });
      b.circle('Sun', { x: ax + aw * 0.3, y: ay + ah * 0.25, w: aw * 0.4, h: aw * 0.4, fill: fillB(b) });
      b.path('Sparkle', 'sparkle', { x: ax + aw * 0.1, y: ay + ah * 0.08, w: aw * 0.12, h: aw * 0.12, fill: b.pal.paper });
      b.text('Subheadline', t.topic.sub, { x: b.X(m, cw(b)), y: ay + ah + H * 0.02, w: cw(b), size: 38 * u, lines: 2, font: 'body', align: b.al('left'), color: b.muted });
      b.button('Button', `${t.topic.cta} →`, { x: m, y: H * 0.87, size: 30 * u, fill: fillB(b), align: 'start' });
    },
  },
  {
    id: 'poll-card',
    name: 'Poll Sticker',
    run(b, t) {
      const { W, H, u, m } = b;
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.17, size: 28 * u, fill: fillB(b), align: 'center' });
      const cardY = H * 0.26;
      const cardH = H * 0.42;
      const tint = b.dark ? b.pal.primary : b.pal.paper;
      b.rect('Poll Card', { x: m * 0.6, y: cardY, w: W - m * 1.2, h: cardH, fill: tint, r: 48 * u, shadow: { enabled: true, color: 'rgba(15,23,42,0.28)', blur: 40, offsetX: 0, offsetY: 20 } });
      const q = b.text('Question', `${t.topic.headline}?`, { x: m * 1.1, y: cardY + 60 * u, w: W - m * 2.2, size: 84 * u, lines: 3, on: tint, align: 'center' });
      const oy = Math.max(q.bottom + 40 * u, cardY + cardH - 270 * u);
      ['A', 'B'].forEach((tag, i) => {
        const fill = i === 0 ? fillA(b) : fillB(b);
        b.rect(`Option ${tag} Background`, { x: m * 1.1, y: oy + i * 118 * u, w: W - m * 2.2, h: 98 * u, fill, pill: true });
        b.text(`Option ${tag}`, t.topic.items[i], { x: m * 1.1 + 40 * u, cy: oy + i * 118 * u + 49 * u, w: W - m * 2.2 - 80 * u, size: 38 * u, min: 22, lines: 1, font: 'body', on: fill, align: 'center', weight: 700 });
      });
      brandLine(b, t, H * 0.9);
    },
  },
  {
    id: 'countdown',
    name: 'Big Number',
    run(b, t) {
      const { W, H, u, m } = b;
      const [val, label] = t.topic.stats[0];
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.14, size: 28 * u, fill: fillB(b), align: 'center' });
      const d = W * 0.86;
      b.circle('Number Disc', { x: (W - d) / 2, y: H * 0.22, w: d, h: d, fill: fillA(b) });
      b.text('Big Number', val, { x: (W - d) / 2 + d * 0.1, cy: H * 0.22 + d / 2, w: d * 0.8, size: d * 0.4, lines: 1, on: fillA(b), align: 'center' });
      b.text('Label', label, { x: m, y: H * 0.22 + d + H * 0.03, w: cw(b), size: 60 * u, lines: 2, align: 'center' });
      b.button('Button', t.topic.cta, { x: W / 2, y: H * 0.84, size: 30 * u, fill: fillB(b), align: 'center' });
      brandLine(b, t, H * 0.93);
    },
  },
  {
    id: 'diagonal-split',
    name: 'Diagonal Split',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      const rot = b.flip ? 12 : -12;
      b.rect('Diagonal Panel', { x: -W * 0.3, y: H * 0.05, w: W * 1.6, h: H * 0.72, fill: fa, rot });
      b.text('Kicker', t.topic.kicker, { x: m, y: H * 0.21, w: cw(b), size: 30 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, on: fa, align: 'center', weight: 700 });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: H * 0.26, w: cw(b), size: 150 * u, lines: 3, on: fa, align: 'center' });
      b.text('Subheadline', t.topic.sub, { x: m, y: Math.max(hd.bottom + H * 0.02, H * 0.52), w: cw(b), size: 38 * u, lines: 2, font: 'body', on: fa, align: 'center' });
      b.button('Button', t.topic.cta, { x: W / 2, y: H * 0.83, size: 32 * u, fill: fillB(b), align: 'center' });
      brandLine(b, t, H * 0.93);
    },
  },
  {
    id: 'quote-story',
    name: 'Quote Story',
    run(b, t) {
      const { W, H, u, m } = b;
      b.path('Quote Mark', 'quote', { x: (W - 170 * u) / 2, y: H * 0.18, w: 170 * u, h: 140 * u, fill: fillA(b) });
      const q = b.text('Quote', t.quote[0], { x: m, y: H * 0.3, w: cw(b), size: 112 * u, lines: 6, align: 'center' });
      b.line('Divider', { x: W / 2 - 60 * u, y: q.bottom + 50 * u, w: 120 * u, fill: fillB(b) });
      b.text('Author', t.quote[1], { x: m, y: q.bottom + 90 * u, w: cw(b), size: 36 * u, lines: 1, font: 'body', align: 'center', color: b.muted, upper: true, ls: 4 * u, weight: 700 });
      brandLine(b, t, H * 0.92);
    },
  },
  {
    id: 'product-reveal',
    name: 'Product Reveal',
    run(b, t) {
      const { W, H, u, m } = b;
      const d = W * 0.84;
      const fa = fillA(b);
      b.circle('Backdrop', { x: (W - d) / 2, y: H * 0.1, w: d, h: d, fill: fillB(b), op: 0.9 });
      b.rect('Product Tile', { x: W * 0.28, y: H * 0.1 + d * 0.22, w: W * 0.44, h: W * 0.44, fill: fa, r: 60 * u, rot: 8, shadow: { enabled: true, color: 'rgba(15,23,42,0.3)', blur: 40, offsetX: 0, offsetY: 24 } });
      b.path('Product Spark', 'sparkle', { x: W * 0.41, y: H * 0.1 + d * 0.33, w: W * 0.18, h: W * 0.18, fill: b.pal.paper, rot: 8 });
      const bd = W * 0.27;
      b.path('Price Burst', 'burst16', { x: W - m - bd, y: H * 0.08, w: bd, h: bd, fill: b.pal.ink === fa ? b.pal.primary : b.pal.ink, rot: 10 });
      b.text('Price', t.topic.price, { x: W - m - bd + bd * 0.15, cy: H * 0.08 + bd / 2, w: bd * 0.7, size: bd * 0.24, lines: 1, on: b.pal.ink === fa ? b.pal.primary : b.pal.ink, align: 'center' });
      const hd = b.text('Product Name', t.topic.product, { x: m, y: H * 0.1 + d + H * 0.03, w: cw(b), size: 100 * u, lines: 2, align: 'center' });
      b.text('Subheadline', t.topic.sub, { x: W * 0.1, y: hd.bottom + 16 * u, w: W * 0.8, size: 34 * u, lines: 2, font: 'body', align: 'center', color: b.muted });
      b.button('Button', t.topic.cta, { x: W / 2, y: H * 0.89, size: 30 * u, fill: fa, align: 'center' });
    },
  },
  {
    id: 'tips-list',
    name: 'Numbered Tips',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, cw(b)), y: H * 0.1, w: cw(b), size: 128 * u, lines: 3, align: b.al('left') });
      let y = Math.max(hd.bottom + H * 0.05, H * 0.38);
      t.topic.steps.forEach((s, i) => {
        const fill = i % 2 === 0 ? fillA(b) : fillB(b);
        b.circle(`Step ${i + 1} Badge`, { x: b.X(m, 110 * u), y, w: 110 * u, h: 110 * u, fill });
        b.text(`Step ${i + 1} Number`, String(i + 1), { x: b.X(m, 110 * u), cy: y + 55 * u, w: 110 * u, size: 62 * u, lines: 1, on: fill, align: 'center' });
        b.text(`Step ${i + 1}`, s, { x: b.X(m + 140 * u, cw(b) - 140 * u), cy: y + 55 * u, w: cw(b) - 140 * u, size: 54 * u, min: 28, lines: 2, font: 'body', align: b.al('left'), weight: 700 });
        y += 190 * u;
      });
      b.button('Button', t.topic.cta, { x: m, y: Math.max(y + H * 0.02, H * 0.84), size: 30 * u, fill: fillB(b), align: 'start' });
    },
  },
];

export const YOUTUBE_THUMBNAIL = [
  {
    id: 'big-words',
    name: 'Big Words + Stat Disc',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const outline = b.dark ? b.pal.ink : b.pal.paper;
      const d = H * 0.6;
      const fa = fillA(b);
      b.circle('Stat Disc', { x: b.X(W - m * 0.7 - d, d), y: H * 0.17, w: d, h: d, fill: fa, shadow: { enabled: true, color: 'rgba(0,0,0,0.3)', blur: 30, offsetX: 0, offsetY: 14 } });
      b.text('Stat', t.topic.stats[0][0], { x: b.X(W - m * 0.7 - d + d * 0.08, d * 0.84), cy: H * 0.17 + d * 0.43, w: d * 0.84, size: d * 0.3, lines: 1, on: fa, align: 'center' });
      b.text('Stat Label', t.topic.stats[0][1], { x: b.X(W - m * 0.7 - d + d * 0.15, d * 0.7), cy: H * 0.17 + d * 0.75, w: d * 0.7, size: d * 0.09, lines: 2, font: 'body', on: fa, align: 'center', weight: 700 });
      b.chip('Kicker', t.topic.kicker, { x: m, y: H * 0.08, size: 20, fill: fillB(b), align: 'start' });
      b.text('Headline', t.topic.headline, { x: b.X(m, W * 0.5), y: H * 0.24, w: W * 0.5, size: H * 0.22, min: 50, lines: 3, upper: true, align: b.al('left'), lh: 1.0, outline, outlineW: 10 });
    },
  },
  {
    id: 'versus',
    name: 'Versus Split',
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      const fb = fillB(b) === fa ? b.hl : fillB(b);
      const d = H * 0.3;
      b.rect('Left Panel', { x: 0, y: 0, w: W / 2, h: H, fill: fa });
      b.rect('Right Panel', { x: W / 2, y: 0, w: W / 2, h: H, fill: fb });
      b.text('Left Word', t.vs[0], { x: m * 0.6, cy: H * 0.42, w: W / 2 - d / 2 - m * 0.6 - 14, size: H * 0.2, min: 40, lines: 2, upper: true, on: fa, align: 'center' });
      b.text('Right Word', t.vs[1], { x: W / 2 + d / 2 + 14, cy: H * 0.42, w: W / 2 - d / 2 - m * 0.6 - 14, size: H * 0.2, min: 40, lines: 2, upper: true, on: fb, align: 'center' });
      b.path('Versus Burst', 'burst16', { x: (W - d) / 2, y: H * 0.5 - d / 2 - H * 0.06, w: d, h: d, fill: b.pal.ink, rot: 8 });
      b.text('Versus', 'VS', { x: (W - d) / 2, cy: H * 0.5 - H * 0.06, w: d, size: d * 0.4, lines: 1, on: b.pal.ink, align: 'center' });
      b.text('Headline', t.topic.headline, { x: m, y: H * 0.78, w: W - m * 2, size: H * 0.11, min: 30, lines: 1, upper: true, color: b.pal.paper === fa ? b.pal.ink : b.pal.ink, align: 'center', outline: b.pal.paper, outlineW: 6 });
    },
  },
  {
    id: 'number-badge',
    name: 'Number Badge',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      const d = H * 0.82;
      b.path('Number Burst', 'burst24', { x: b.X(W - m * 0.5 - d, d), y: H * 0.09, w: d, h: d, fill: fa, rot: 6 });
      b.text('Number', t.topic.stats[0][0], { x: b.X(W - m * 0.5 - d + d * 0.12, d * 0.76), cy: H * 0.09 + d / 2, w: d * 0.76, size: d * 0.36, lines: 1, on: fa, align: 'center' });
      b.chip('Kicker', t.topic.kicker, { x: m, y: H * 0.1, size: 20, fill: fillB(b), align: 'start' });
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, W * 0.5), y: H * 0.26, w: W * 0.5, size: H * 0.2, min: 44, lines: 3, upper: true, align: b.al('left'), lh: 1.0 });
      b.text('Subheadline', t.topic.stats[0][1], { x: b.X(m, W * 0.46), y: hd.bottom + 18, w: W * 0.46, size: 34, lines: 2, font: 'body', align: b.al('left'), color: b.hl, weight: 700 });
    },
  },
  {
    id: 'arrow-callout',
    name: 'Arrow Callout',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, W * 0.7), y: H * 0.1, w: W * 0.7, size: H * 0.2, min: 44, lines: 2, upper: true, align: b.al('left'), lh: 1.0 });
      b.path('Arrow', 'arrow', { x: b.X(m, W * 0.42), y: H * 0.66, w: W * 0.42, h: H * 0.2, fill: fillB(b), flipH: b.flip });
      const d = H * 0.42;
      const rx = b.X(W - m - d, d);
      b.circle('Focus Ring', { x: rx, y: H * 0.5, w: d, h: d, stroke: fillA(b), sw: 16, fill: 'transparent' });
      b.text('Question Mark', '?', { x: rx, cy: H * 0.5 + d / 2, w: d, size: d * 0.8, lines: 1, color: fillA(b), align: 'center', deco: true });
      b.chip('Kicker', t.topic.kicker, { x: m, y: hd.bottom + 18, size: 20, fill: fillA(b), align: 'start' });
    },
  },
  {
    id: 'ribbon-strip',
    name: 'Ribbon Strip',
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      const rot = -8;
      b.rect('Ribbon', { x: -W * 0.05, y: H * 0.74, w: W * 1.1, h: H * 0.16, fill: fa, rot });
      b.text('Ribbon Text', `${t.topic.kicker} • ${t.topic.cta}`, { x: m, cy: H * 0.82, w: W - m * 2, size: H * 0.085, min: 24, lines: 1, upper: true, on: fa, align: 'center', rot, ls: 4 });
      b.text('Headline', t.topic.headline, { x: m, y: H * 0.1, w: W - m * 2, size: H * 0.27, min: 50, lines: 2, upper: true, align: 'center', lh: 1.0, outline: b.dark ? b.pal.ink : b.pal.paper, outlineW: 10 });
    },
  },
  {
    id: 'question-mark',
    name: 'Giant Question',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      b.text('Giant Mark', '?', { x: b.X(W * 0.48, W * 0.5), y: -H * 0.12, w: W * 0.5, size: H * 1.25, min: H, lines: 1, color: fillA(b), align: 'center', op: 0.9, deco: true });
      b.chip('Kicker', t.topic.kicker, { x: m, y: H * 0.1, size: 20, fill: fillB(b), align: 'start' });
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, W * 0.6), y: H * 0.27, w: W * 0.6, size: H * 0.2, min: 44, lines: 3, upper: true, align: b.al('left'), lh: 1.0, outline: b.dark ? b.pal.ink : b.pal.paper, outlineW: 8 });
      b.button('Button', t.topic.cta, { x: m, y: Math.max(hd.bottom + 26, H * 0.78), size: 26, fill: fillB(b), align: 'start' });
    },
  },
  {
    id: 'dramatic-center',
    name: 'Dramatic Center',
    run(b, t) {
      const { W, H, m } = b;
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.1, size: 22, fill: fillA(b), align: 'center' });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: H * 0.24, w: W - m * 2, size: H * 0.24, min: 50, lines: 2, upper: true, align: 'center', lh: 1.0, outline: b.dark ? b.pal.ink : b.pal.paper, outlineW: 10 });
      const sub = fillB(b);
      b.rect('Sub Pill', { x: W * 0.2, y: Math.min(hd.bottom + 28, H * 0.78), w: W * 0.6, h: 74, fill: sub, pill: true });
      b.text('Subheadline', t.topic.sub, { x: W * 0.22, cy: Math.min(hd.bottom + 28, H * 0.78) + 37, w: W * 0.56, size: 30, min: 18, lines: 1, font: 'body', on: sub, align: 'center', weight: 700 });
    },
  },
  {
    id: 'tutorial-steps',
    name: 'Tutorial Steps',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      b.chip('Kicker', 'How To', { x: m, y: H * 0.1, size: 22, fill: fillA(b), align: 'start' });
      b.text('Headline', t.topic.headline, { x: b.X(m, W * 0.46), y: H * 0.25, w: W * 0.46, size: H * 0.15, min: 36, lines: 4, upper: true, align: b.al('left'), lh: 1.02 });
      const cardW = W * 0.4;
      t.topic.steps.forEach((s, i) => {
        const y = H * 0.12 + i * H * 0.27;
        const fill = i % 2 === 0 ? fillA(b) : fillB(b);
        b.rect(`Step ${i + 1} Card`, { x: b.X(W - m - cardW, cardW), y, w: cardW, h: H * 0.22, fill, r: 26 });
        b.text(`Step ${i + 1} Number`, String(i + 1), { x: b.X(W - m - cardW + 22, 72), cy: y + H * 0.11, w: 72, size: 78, lines: 1, on: fill, align: 'center' });
        b.text(`Step ${i + 1}`, s, { x: b.X(W - m - cardW + 104, cardW - 124), cy: y + H * 0.11, w: cardW - 124, size: 34, min: 18, lines: 2, font: 'body', on: fill, align: b.al('left'), weight: 700 });
      });
    },
  },
];
