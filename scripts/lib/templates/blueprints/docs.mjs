import { fillA, fillB, cw, brandLine, initials, CHECK_PATH, pop } from './shared.mjs';

export const PRESENTATION_SLIDE = [
  {
    id: 'title-left',
    name: 'Title Left + Art',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const w1 = W * 0.42;
      const k = b.chip('Kicker', t.topic.kicker, { x: m, y: H * 0.17, size: 22 * u, fill: fillA(b), align: 'start' });
      const hd = b.text('Title', t.topic.headline, { x: b.X(m, w1), y: k.bottom + 36 * u, w: w1, size: 120 * u, lines: 3, align: b.al('left') });
      b.text('Subtitle', t.topic.sub, { x: b.X(m, w1 * 0.9), y: hd.bottom + 28 * u, w: w1 * 0.9, size: 36 * u, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
      brandLine(b, t, H - m * 0.7, b.al('left'), { x: b.X(m, w1), w: w1 });
      const d = H * 0.8;
      const x = b.X(W - m * 0.6 - d, d);
      b.circle('Art Disc', { x, y: H * 0.1, w: d, h: d, fill: fillA(b) });
      b.path('Art Arch', 'arch', { x: b.X(W - m * 0.6 - d * 0.7, d * 0.5), y: H * 0.1 + d * 0.38, w: d * 0.5, h: d * 0.62, fill: fillB(b) });
      b.circle('Art Ring', { x: b.X(W - m * 0.6 - d * 0.98, d * 0.42), y: H * 0.1 + d * 0.06, w: d * 0.42, h: d * 0.42, stroke: b.hl, sw: 10 * u, fill: 'transparent' });
      b.path('Art Sparkle', 'sparkle', { x: b.X(W - m * 0.6 - d * 0.3, d * 0.16), y: H * 0.1 + d * 0.12, w: d * 0.16, h: d * 0.16, fill: b.pal.paper });
    },
  },
  {
    id: 'title-center',
    name: 'Title Centered',
    run(b, t) {
      const { W, H, u, m } = b;
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.22, size: 22 * u, fill: fillA(b), align: 'center' });
      const hd = b.text('Title', t.topic.headline, { x: W * 0.12, y: H * 0.32, w: W * 0.76, size: 150 * u, lines: 2, align: 'center' });
      b.line('Divider', { x: W / 2 - 70 * u, y: hd.bottom + 36 * u, w: 140 * u, fill: fillB(b) });
      b.text('Subtitle', t.topic.sub, { x: W * 0.2, y: hd.bottom + 70 * u, w: W * 0.6, size: 38 * u, lines: 2, font: 'body', align: 'center', color: b.muted });
      brandLine(b, t, H - m * 0.7);
    },
  },
  {
    id: 'section-number',
    name: 'Section Number',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      b.text('Section Number', '01', { x: b.X(m, W * 0.38), cy: H * 0.5, w: W * 0.38, size: H * 0.54, min: 200, lines: 1, color: fillA(b), align: b.al('left'), lh: 1.0, deco: true });
      const x = W * 0.46;
      const w = W - x - m;
      b.rect('Divider Bar', { x: b.X(x - 36 * u, 10 * u), y: H * 0.3, w: 10 * u, h: H * 0.4, fill: fillB(b), r: 5 * u });
      const k = b.text('Kicker', 'Section One', { x: b.X(x, w), y: H * 0.3, w, size: 26 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, color: b.hl, align: b.al('left'), weight: 700 });
      const hd = b.text('Section Title', t.topic.headline, { x: b.X(x, w), y: k.bottom + 20 * u, w, size: 96 * u, lines: 3, align: b.al('left') });
      b.text('Section Summary', t.topic.sub, { x: b.X(x, w), y: hd.bottom + 20 * u, w: w * 0.9, size: 32 * u, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
    },
  },
  {
    id: 'three-columns',
    name: 'Three Columns',
    run(b, t) {
      const { W, H, u, m } = b;
      const hd = b.text('Title', t.topic.headline, { x: m, y: H * 0.1, w: cw(b), size: 84 * u, lines: 1, align: 'left' });
      const gap = 36 * u;
      const cwid = (cw(b) - gap * 2) / 3;
      const tint = b.dark ? b.pal.primary : b.pal.tint;
      t.topic.steps.forEach((s, i) => {
        const x = m + i * (cwid + gap);
        const y = Math.max(hd.bottom + 60 * u, H * 0.34);
        b.rect(`Card ${i + 1}`, { x, y, w: cwid, h: H * 0.5, fill: tint, r: 28 * u });
        const f = i % 2 ? fillB(b) : fillA(b);
        b.circle(`Card ${i + 1} Icon`, { x: x + 36 * u, y: y + 36 * u, w: 84 * u, h: 84 * u, fill: f });
        b.text(`Card ${i + 1} Number`, String(i + 1), { x: x + 36 * u, cy: y + 36 * u + 42 * u, w: 84 * u, size: 46 * u, lines: 1, on: f, align: 'center' });
        const ct = b.text(`Card ${i + 1} Title`, s, { x: x + 36 * u, y: y + 150 * u, w: cwid - 72 * u, size: 48 * u, min: 24, lines: 2, on: tint, align: 'left' });
        b.text(`Card ${i + 1} Body`, t.topic.items[i], { x: x + 36 * u, y: ct.bottom + 14 * u, w: cwid - 72 * u, size: 30 * u, min: 16, lines: 3, font: 'body', on: tint, align: 'left' });
      });
    },
  },
  {
    id: 'stats-row',
    name: 'Big Stats Row',
    run(b, t) {
      const { W, H, u, m } = b;
      const hd = b.text('Title', t.topic.headline, { x: m, y: H * 0.12, w: cw(b), size: 84 * u, lines: 1, align: 'center' });
      const colW = cw(b) / 3;
      t.topic.stats.forEach(([v, l], i) => {
        const x = m + i * colW;
        const f = i % 2 ? fillB(b) : fillA(b);
        const vv = b.text(`Stat ${i + 1} Value`, v, { x: x + 20 * u, cy: H * 0.55, w: colW - 40 * u, size: 190 * u, min: 60, lines: 1, color: pop(b, f), align: 'center' });
        b.text(`Stat ${i + 1} Label`, l, { x: x + 20 * u, y: vv.bottom + 6 * u, w: colW - 40 * u, size: 36 * u, min: 18, lines: 2, font: 'body', align: 'center', color: b.muted, weight: 600 });
        if (i > 0) b.rect(`Separator ${i}`, { x: x - 2 * u, y: H * 0.38, w: 3 * u, h: H * 0.34, fill: b.muted, op: 0.35 });
      });
      b.line('Title Rule', { x: W / 2 - 60 * u, y: hd.bottom + 26 * u, w: 120 * u, fill: fillB(b) });
    },
  },
  {
    id: 'quote-slide',
    name: 'Quote Slide',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      b.path('Quote Mark', 'quote', { x: b.X(m, 180 * u), y: H * 0.14, w: 180 * u, h: 144 * u, fill: fillA(b) });
      const w = W * 0.72;
      const q = b.text('Quote', t.quote[0], { x: b.X(m, w), y: H * 0.14 + 190 * u, w, size: 100 * u, lines: 3, align: b.al('left') });
      b.rect('Accent Bar', { x: b.X(m, 12 * u), y: q.bottom + 40 * u, w: 12 * u, h: 80 * u, fill: fillB(b), r: 6 * u });
      b.text('Author', t.quote[1], { x: b.X(m + 36 * u, w), y: q.bottom + 52 * u, w, size: 34 * u, lines: 1, font: 'body', align: b.al('left'), color: b.muted, upper: true, ls: 4 * u, weight: 700 });
      brandLine(b, t, H - m * 0.7, b.al('left'), { x: b.X(m, w), w });
    },
  },
  {
    id: 'agenda-list',
    name: 'Agenda List',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const lw = W * 0.34;
      b.chip('Kicker', 'Agenda', { x: m, y: H * 0.2, size: 22 * u, fill: fillA(b), align: 'start' });
      b.text('Title', t.topic.headline, { x: b.X(m, lw), y: H * 0.3, w: lw, size: 92 * u, lines: 4, align: b.al('left') });
      const rx = W * 0.46;
      const rw = W - rx - m;
      const rows = [...t.topic.steps, 'Questions & Next Steps'];
      rows.forEach((r, i) => {
        const y = H * 0.16 + i * H * 0.2;
        const f = i % 2 ? fillB(b) : fillA(b);
        b.circle(`Row ${i + 1} Badge`, { x: b.X(rx, 80 * u), y, w: 80 * u, h: 80 * u, fill: f });
        b.text(`Row ${i + 1} Number`, `0${i + 1}`, { x: b.X(rx, 80 * u), cy: y + 40 * u, w: 80 * u, size: 34 * u, lines: 1, on: f, align: 'center' });
        b.text(`Row ${i + 1} Title`, r, { x: b.X(rx + 112 * u, rw - 112 * u), y: y - 2 * u, w: rw - 112 * u, size: 46 * u, min: 22, lines: 1, align: b.al('left') });
        b.text(`Row ${i + 1} Detail`, t.topic.items[i % 3], { x: b.X(rx + 112 * u, rw - 112 * u), y: y + 52 * u, w: rw - 112 * u, size: 26 * u, min: 14, lines: 1, font: 'body', align: b.al('left'), color: b.muted });
        if (i < rows.length - 1) b.rect(`Row ${i + 1} Rule`, { x: b.X(rx + 112 * u, rw - 112 * u), y: y + 100 * u, w: rw - 112 * u, h: 2 * u, fill: b.muted, op: 0.3 });
      });
    },
  },
  {
    id: 'split-panel',
    name: 'Color Panel Split',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const pw = W * 0.42;
      const fa = fillA(b);
      b.rect('Color Panel', { x: b.X(0, pw), y: 0, w: pw, h: H, fill: fa });
      b.circle('Panel Disc', { x: b.X(pw * 0.15, pw * 0.7), y: H * 0.2, w: pw * 0.7, h: pw * 0.7, fill: fillB(b) });
      b.path('Panel Sparkle', 'sparkle', { x: b.X(pw * 0.3, pw * 0.4), y: H * 0.2 + pw * 0.15, w: pw * 0.4, h: pw * 0.4, fill: b.pal.paper });
      b.text('Panel Brand', t.topic.brand, { x: b.X(m * 0.6, pw - m * 1.2), y: H * 0.8, w: pw - m * 1.2, size: 34 * u, lines: 2, on: fa, align: 'center', font: 'body', upper: true, ls: 4 * u, weight: 700 });
      const x = pw + m * 0.9;
      const w = W - x - m;
      const k = b.text('Kicker', t.topic.kicker, { x: b.X(x, w), y: H * 0.22, w, size: 26 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, color: b.hl, align: b.al('left'), weight: 700 });
      const hd = b.text('Title', t.topic.headline, { x: b.X(x, w), y: k.bottom + 20 * u, w, size: 100 * u, lines: 3, align: b.al('left') });
      const sub = b.text('Subtitle', t.topic.sub, { x: b.X(x, w), y: hd.bottom + 24 * u, w, size: 34 * u, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
      b.button('Button', t.topic.cta, { x: x, y: Math.max(sub.bottom + 44 * u, H * 0.74), size: 30 * u, fill: fillB(b), align: 'start' });
    },
  },
  {
    id: 'timeline',
    name: 'Horizontal Timeline',
    run(b, t) {
      const { W, H, u, m } = b;
      b.text('Title', t.topic.headline, { x: m, y: H * 0.1, w: cw(b), size: 84 * u, lines: 1, align: 'left' });
      const ly = H * 0.52;
      b.rect('Timeline', { x: m, y: ly - 4 * u, w: cw(b), h: 8 * u, fill: fillA(b), r: 4 * u, op: 0.5 });
      const nodes = [...t.topic.steps, 'Review'];
      const step = cw(b) / nodes.length;
      nodes.forEach((n, i) => {
        const cx = m + step * i + step / 2;
        const f = i % 2 ? fillB(b) : fillA(b);
        b.circle(`Node ${i + 1}`, { x: cx - 36 * u, y: ly - 36 * u, w: 72 * u, h: 72 * u, fill: f, stroke: b.bgs[0], sw: 8 * u });
        b.text(`Node ${i + 1} Number`, String(i + 1), { x: cx - 36 * u, cy: ly, w: 72 * u, size: 32 * u, lines: 1, on: f, align: 'center' });
        const above = i % 2 === 0;
        b.text(`Node ${i + 1} Title`, n, { x: cx - step * 0.45, y: above ? ly - 190 * u : ly + 70 * u, w: step * 0.9, size: 40 * u, min: 18, lines: 2, align: 'center' });
        b.text(`Node ${i + 1} Detail`, t.topic.items[i % 3], { x: cx - step * 0.45, y: above ? ly - 100 * u : ly + 70 * u + 90 * u, w: step * 0.9, size: 24 * u, min: 14, lines: 2, font: 'body', align: 'center', color: b.muted });
      });
    },
  },
  {
    id: 'closing',
    name: 'Thank You',
    run(b, t) {
      const { W, H, u, m } = b;
      b.circle('Orb', { x: W * 0.5 - H * 0.46, y: H * 0.04, w: H * 0.92, h: H * 0.92, fill: fillA(b), op: 0.2 });
      const hd = b.text('Title', 'Thank You', { x: m, cy: H * 0.44, w: cw(b), size: 210 * u, lines: 1, align: 'center' });
      b.text('Subtitle', t.topic.sub, { x: W * 0.2, y: hd.bottom + 30 * u, w: W * 0.6, size: 36 * u, lines: 2, font: 'body', align: 'center', color: b.muted });
      b.button('Contact', `hello@${t.topic.brand.toLowerCase().replace(/[^a-z]/g, '')}.com`, { x: W / 2, y: H * 0.78, size: 28 * u, fill: fillB(b), align: 'center', upper: false, ls: 1 });
    },
  },
];

const eventLine = (t) => [t.event.date, t.event.time, t.event.place];

export const FLYER_POSTER = [
  {
    id: 'event-bold',
    name: 'Bold Event',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      b.chip('Kicker', t.topic.kicker, { x: m, y: H * 0.06, size: 26 * u, fill: fillA(b), align: 'start' });
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, cw(b)), y: H * 0.14, w: cw(b), size: H * 0.115, min: 60, lines: 4, upper: true, align: b.al('left'), lh: 1.0 });
      const fb = fillB(b);
      const by = Math.max(hd.bottom + H * 0.04, H * 0.5);
      b.rect('Date Block', { x: b.X(m, cw(b)), y: by, w: cw(b), h: H * 0.16, fill: fb, r: 20 * u });
      b.text('Date', t.event.date, { x: b.X(m + 30 * u, cw(b) - 60 * u), y: by + 22 * u, w: cw(b) - 60 * u, size: 60 * u, min: 24, lines: 1, on: fb, align: b.al('left') });
      b.text('Time and Place', `${t.event.time} · ${t.event.place}`, { x: b.X(m + 30 * u, cw(b) - 60 * u), y: by + 22 * u + 78 * u, w: cw(b) - 60 * u, size: 30 * u, min: 16, lines: 1, font: 'body', on: fb, align: b.al('left'), weight: 600 });
      const sub = b.text('Details', t.topic.sub, { x: b.X(m, cw(b) * 0.8), y: by + H * 0.16 + 36 * u, w: cw(b) * 0.8, size: 34 * u, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
      b.rect('Footer Band', { x: 0, y: H - H * 0.1, w: W, h: H * 0.1, fill: fillA(b) });
      b.text('Footer Brand', t.topic.brand, { x: b.X(m, cw(b) * 0.55), cy: H - H * 0.05, w: cw(b) * 0.55, size: 34 * u, lines: 1, font: 'body', on: fillA(b), upper: true, ls: 4 * u, weight: 700, align: b.al('left') });
      b.text('Footer CTA', t.topic.cta, { x: b.X(W - m - cw(b) * 0.4, cw(b) * 0.4), cy: H - H * 0.05, w: cw(b) * 0.4, size: 34 * u, lines: 1, font: 'body', on: fillA(b), weight: 700, align: b.al('right') });
    },
  },
  {
    id: 'sale-burst',
    name: 'Sale Burst',
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.05, size: 26 * u, fill: fillB(b), align: 'center' });
      const d = W * 0.62;
      b.path('Offer Burst', 'burst24', { x: (W - d) / 2, y: H * 0.12, w: d, h: d, fill: fa, rot: 4 });
      b.text('Offer', t.topic.offer, { x: (W - d) / 2 + d * 0.15, cy: H * 0.12 + d / 2, w: d * 0.7, size: d * 0.22, min: 40, lines: 2, on: fa, align: 'center', upper: true });
      const hd = b.text('Headline', t.topic.headline, { x: m, y: H * 0.12 + d + H * 0.03, w: cw(b), size: H * 0.06, min: 30, lines: 2, align: 'center' });
      let y = hd.bottom + H * 0.03;
      t.topic.items.forEach((it, i) => {
        b.path(`Check ${i + 1}`, CHECK_PATH, { x: W * 0.24, y: y + 6 * u, w: 36 * u, h: 36 * u, fill: fillB(b) });
        const r = b.text(`Feature ${i + 1}`, it, { x: W * 0.24 + 56 * u, y, w: W * 0.52, size: 36 * u, min: 18, lines: 1, font: 'body', align: 'left', weight: 600 });
        y = r.bottom + 16 * u;
      });
      b.button('Button', t.topic.cta, { x: W / 2, y: Math.max(y + 20 * u, H * 0.88), size: 32 * u, fill: fa, align: 'center' });
    },
  },
  {
    id: 'minimal-grid',
    name: 'Minimal Info Grid',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const k = b.text('Kicker', t.topic.kicker, { x: b.X(m, cw(b)), y: H * 0.07, w: cw(b), size: 26 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, color: b.hl, align: b.al('left'), weight: 700 });
      b.line('Top Rule', { x: m, y: k.bottom + 20 * u, w: cw(b), fill: b.fg, h: 3 * u });
      const hd = b.text('Headline', t.topic.headline, { x: b.X(m, cw(b)), y: k.bottom + 60 * u, w: cw(b), size: H * 0.13, min: 60, lines: 4, align: b.al('left'), lh: 0.98 });
      const iy = Math.max(hd.bottom + H * 0.05, H * 0.62);
      b.line('Info Rule', { x: m, y: iy, w: cw(b), fill: b.fg, h: 3 * u });
      const cols = [['When', `${t.event.date}\n${t.event.time}`], ['Where', t.event.place], ['Entry', t.topic.price]];
      const cwid = cw(b) / 3;
      cols.forEach(([l, v], i) => {
        const x = m + i * cwid;
        b.text(`${l} Label`, l, { x: b.X(x, cwid - 20 * u), y: iy + 28 * u, w: cwid - 20 * u, size: 22 * u, lines: 1, font: 'body', upper: true, ls: 4 * u, color: b.hl, align: b.al('left'), weight: 700 });
        b.text(`${l} Value`, v, { x: b.X(x, cwid - 20 * u), y: iy + 70 * u, w: cwid - 20 * u, size: 34 * u, min: 16, lines: 3, font: 'body', align: b.al('left'), weight: 600 });
      });
      b.button('Button', t.topic.cta, { x: m, y: H * 0.86, size: 30 * u, fill: fillA(b), align: 'start' });
      brandLine(b, t, H * 0.945, b.al('right'));
    },
  },
  {
    id: 'sun-arches',
    name: 'Sun & Arches',
    run(b, t) {
      const { W, H, u, m } = b;
      const hd = b.text('Headline', t.topic.headline, { x: m, y: H * 0.07, w: cw(b), size: H * 0.085, min: 40, lines: 3, upper: true, align: 'center', lh: 1.02 });
      const d = W * 0.5;
      const sy = Math.max(hd.bottom + H * 0.03, H * 0.3);
      b.circle('Sun', { x: (W - d) / 2, y: sy, w: d, h: d, fill: fillB(b) });
      const aw = W * 0.9;
      b.path('Arch Back', 'arch', { x: (W - aw) / 2, y: sy + d * 0.5, w: aw, h: H - sy - d * 0.5, fill: fillA(b) });
      const iw = aw * 0.7;
      b.path('Arch Front', 'arch', { x: (W - iw) / 2, y: sy + d * 0.7, w: iw, h: H - sy - d * 0.7, fill: b.dark ? b.pal.ink : b.pal.paper, op: 0.92 });
      const dt = b.text('Date', t.event.date, { x: (W - iw) / 2 + 20, y: sy + d * 0.7 + iw * 0.4, w: iw - 40, size: 52 * u, min: 22, lines: 1, on: b.dark ? b.pal.ink : b.pal.paper, align: 'center' });
      const pl = b.text('Place', `${t.event.time} · ${t.event.place}`, { x: (W - iw) / 2 + 20, y: dt.bottom + 8 * u, w: iw - 40, size: 28 * u, min: 14, lines: 2, font: 'body', on: b.dark ? b.pal.ink : b.pal.paper, align: 'center', weight: 600 });
      b.text('Brand', t.topic.brand, { x: (W - iw) / 2 + 20, y: Math.max(pl.bottom + 24 * u, H - 100 * u), w: iw - 40, size: 24 * u, lines: 1, font: 'body', on: b.dark ? b.pal.ink : b.pal.paper, align: 'center', upper: true, ls: 4 * u, weight: 700 });
    },
  },
  {
    id: 'diagonal-split',
    name: 'Diagonal Split',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      const rot = b.flip ? 10 : -10;
      b.rect('Diagonal Panel', { x: -W * 0.2, y: H * 0.1, w: W * 1.4, h: H * 0.5, fill: fa, rot });
      b.text('Kicker', t.topic.kicker, { x: m, y: H * 0.22, w: cw(b), size: 28 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, on: fa, align: 'center', weight: 700 });
      b.text('Headline', t.topic.headline, { x: m, y: H * 0.29, w: cw(b), size: H * 0.085, min: 44, lines: 3, on: fa, align: 'center', upper: true });
      b.text('Date', t.event.date, { x: m, y: H * 0.7, w: cw(b), size: 62 * u, min: 26, lines: 1, align: 'center', color: b.hl });
      b.text('Place', `${t.event.time} · ${t.event.place}`, { x: m, y: H * 0.7 + 90 * u, w: cw(b), size: 32 * u, min: 16, lines: 2, font: 'body', align: 'center', color: b.muted, weight: 600 });
      b.button('Button', t.topic.cta, { x: W / 2, y: H * 0.88, size: 30 * u, fill: fillB(b), align: 'center' });
    },
  },
  {
    id: 'stacked-words',
    name: 'Stacked Words',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const words = t.topic.headline.split(' ').slice(0, 4);
      let y = H * 0.08;
      words.forEach((w, i) => {
        const r = b.text(`Word ${i + 1}`, w, { x: b.X(m, cw(b)), y, w: cw(b), size: H * 0.125, min: 50, lines: 1, upper: true, align: b.al('left'), lh: 0.95, color: i % 2 ? pop(b, fillA(b)) : b.fg });
        y = r.bottom + 4 * u;
      });
      const fb = fillB(b);
      b.rect('Ticker Band', { x: 0, y: Math.max(y + H * 0.04, H * 0.66), w: W, h: H * 0.1, fill: fb });
      b.text('Ticker', `${t.topic.sub}`, { x: m, cy: Math.max(y + H * 0.04, H * 0.66) + H * 0.05, w: cw(b), size: 34 * u, min: 16, lines: 1, font: 'body', on: fb, align: 'center', weight: 700 });
      b.text('Date', `${t.event.date} · ${t.event.time}`, { x: b.X(m, cw(b)), y: H * 0.82, w: cw(b), size: 44 * u, min: 20, lines: 1, align: b.al('left') });
      b.text('Place', t.event.place, { x: b.X(m, cw(b)), y: H * 0.82 + 66 * u, w: cw(b), size: 30 * u, min: 16, lines: 1, font: 'body', align: b.al('left'), color: b.muted });
    },
  },
  {
    id: 'circle-frame',
    name: 'Circle Frame',
    run(b, t) {
      const { W, H, u, m } = b;
      b.chip('Kicker', t.topic.kicker, { x: W / 2, y: H * 0.06, size: 26 * u, fill: fillB(b), align: 'center' });
      const d = W * 0.84;
      const cy = H * 0.43;
      b.circle('Ring Outer', { x: (W - d) / 2, y: cy - d / 2, w: d, h: d, stroke: fillA(b), sw: 14 * u, fill: 'transparent' });
      b.circle('Disc', { x: (W - d * 0.86) / 2, y: cy - d * 0.43, w: d * 0.86, h: d * 0.86, fill: fillA(b), op: 0.16 });
      b.text('Headline', t.topic.headline, { x: (W - d) / 2 + d * 0.14, cy, w: d * 0.72, size: d * 0.14, min: 40, lines: 4, align: 'center', upper: true, lh: 1.02 });
      b.path('Sparkle', 'sparkle', { x: W * 0.78, y: cy - d * 0.46, w: 90 * u, h: 90 * u, fill: fillB(b) });
      b.text('Date', t.event.date, { x: m, y: cy + d / 2 + H * 0.04, w: cw(b), size: 58 * u, min: 24, lines: 1, align: 'center', color: b.hl });
      b.text('Place', `${t.event.time} · ${t.event.place}`, { x: m, y: cy + d / 2 + H * 0.04 + 80 * u, w: cw(b), size: 32 * u, min: 16, lines: 2, font: 'body', align: 'center', color: b.muted, weight: 600 });
    },
  },
  {
    id: 'schedule',
    name: 'Schedule List',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const fa = fillA(b);
      b.rect('Header Block', { x: 0, y: 0, w: W, h: H * 0.3, fill: fa });
      b.text('Headline', t.topic.headline, { x: b.X(m, cw(b)), cy: H * 0.15, w: cw(b), size: H * 0.09, min: 40, lines: 3, on: fa, align: b.al('left') });
      const rows = [
        ['10:00', t.topic.items[0]],
        ['12:00', t.topic.items[1]],
        ['14:00', t.topic.items[2]],
        ['16:00', t.topic.steps[0]],
        ['18:00', t.topic.steps[1]],
      ];
      rows.forEach(([time, label], i) => {
        const y = H * 0.36 + i * H * 0.095;
        b.text(`Row ${i + 1} Time`, time, { x: b.X(m, 180 * u), y, w: 180 * u, size: 44 * u, min: 20, lines: 1, align: b.al('left'), color: b.hl });
        b.text(`Row ${i + 1} Label`, label, { x: b.X(m + 200 * u, cw(b) - 200 * u), y: y + 4 * u, w: cw(b) - 200 * u, size: 40 * u, min: 18, lines: 1, font: 'body', align: b.al('left'), weight: 600 });
        b.rect(`Row ${i + 1} Rule`, { x: m, y: y + H * 0.078, w: cw(b), h: 2 * u, fill: b.muted, op: 0.3 });
      });
      b.button('Button', t.topic.cta, { x: m, y: H * 0.88, size: 30 * u, fill: fillB(b), align: 'start' });
      brandLine(b, t, H * 0.945, b.al('right'));
    },
  },
];

export const BUSINESS_CARD = [
  {
    id: 'left-block',
    name: 'Brand Block Left',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      const pw = W * 0.34;
      b.rect('Brand Panel', { x: b.X(0, pw), y: 0, w: pw, h: H, fill: fa });
      const d = pw * 0.52;
      const fb = fillB(b) === fa ? b.pal.paper : fillB(b);
      b.circle('Monogram Disc', { x: b.X((pw - d) / 2, d), y: H * 0.22, w: d, h: d, fill: fb });
      b.text('Monogram', initials(t.card.name), { x: b.X((pw - d) / 2, d), cy: H * 0.22 + d / 2, w: d, size: d * 0.42, lines: 1, on: fb, align: 'center' });
      b.text('Company', t.card.company, { x: b.X(pw * 0.1, pw * 0.8), y: H * 0.22 + d + 24, w: pw * 0.8, size: 24, min: 14, lines: 2, font: 'body', on: fa, align: 'center', upper: true, ls: 2, weight: 700 });
      const x = pw + m * 0.7;
      const w = W - x - m * 0.7;
      const nm = b.text('Name', t.card.name, { x: b.X(x, w), y: H * 0.2, w, size: 58, min: 26, lines: 1, align: b.al('left') });
      const tt = b.text('Title', t.card.title, { x: b.X(x, w), y: nm.bottom + 4, w, size: 26, min: 14, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 3, weight: 700 });
      [t.card.phone, t.card.email, t.card.web].forEach((v, i) => {
        const y = Math.max(tt.bottom + 34, H * 0.5) + i * 44;
        b.circle(`Bullet ${i + 1}`, { x: b.X(x, 12), y: y + 10, w: 12, h: 12, fill: fillB(b) });
        b.text(`Contact ${i + 1}`, v, { x: b.X(x + 28, w - 28), y, w: w - 28, size: 26, min: 14, lines: 1, font: 'body', align: b.al('left') });
      });
    },
  },
  {
    id: 'centered-minimal',
    name: 'Centered Minimal',
    run(b, t) {
      const { W, H, m } = b;
      b.path('Mark', 'sparkle', { x: W / 2 - 24, y: H * 0.14, w: 48, h: 48, fill: fillA(b) });
      const nm = b.text('Name', t.card.name, { x: m, y: H * 0.32, w: W - m * 2, size: 60, min: 26, lines: 1, align: 'center' });
      b.text('Title', t.card.title, { x: m, y: nm.bottom + 4, w: W - m * 2, size: 24, min: 14, lines: 1, font: 'body', align: 'center', color: b.hl, upper: true, ls: 4, weight: 700 });
      b.line('Divider', { x: W / 2 - 40, y: H * 0.62, w: 80, fill: fillB(b), h: 3 });
      b.text('Contact', `${t.card.phone}  ·  ${t.card.email}`, { x: m, y: H * 0.7, w: W - m * 2, size: 22, min: 12, lines: 1, font: 'body', align: 'center', color: b.muted });
      b.text('Web', t.card.web, { x: m, y: H * 0.8, w: W - m * 2, size: 22, min: 12, lines: 1, font: 'body', align: 'center', color: b.fg, weight: 700 });
    },
  },
  {
    id: 'top-stripe',
    name: 'Top Stripe',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      b.rect('Top Stripe', { x: 0, y: 0, w: W, h: H * 0.17, fill: fa });
      b.text('Company', t.card.company, { x: b.X(m, W - m * 2), cy: H * 0.085, w: W - m * 2, size: 26, min: 14, lines: 1, font: 'body', on: fa, align: b.al('left'), upper: true, ls: 4, weight: 700 });
      const nm = b.text('Name', t.card.name, { x: b.X(m, W * 0.5), y: H * 0.32, w: W * 0.5, size: 54, min: 24, lines: 1, align: b.al('left') });
      b.text('Title', t.card.title, { x: b.X(m, W * 0.5), y: nm.bottom + 6, w: W * 0.5, size: 24, min: 14, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 3, weight: 700 });
      const rx = W * 0.56;
      [t.card.phone, t.card.email, t.card.web, t.card.address].forEach((v, i) => {
        b.text(`Contact ${i + 1}`, v, { x: b.X(rx, W - rx - m), y: H * 0.34 + i * 46, w: W - rx - m, size: 24, min: 12, lines: 1, font: 'body', align: b.al('left') });
      });
      b.rect('Bottom Accent', { x: 0, y: H - H * 0.04, w: W, h: H * 0.04, fill: fillB(b) });
    },
  },
  {
    id: 'corner-triangles',
    name: 'Corner Triangles',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      b.path('Corner Top', 'rtri', { x: b.X(W - H * 0.8, H * 0.8), y: 0, w: H * 0.8, h: H * 0.8, fill: fillA(b), flipH: !b.flip });
      b.path('Corner Bottom', 'rtriBR', { x: b.X(0, H * 0.5), y: H * 0.5, w: H * 0.5, h: H * 0.5, fill: fillB(b), flipH: !b.flip, op: 0.9 });
      const nm = b.text('Name', t.card.name, { x: b.X(m, W * 0.55), y: H * 0.22, w: W * 0.55, size: 56, min: 24, lines: 1, align: b.al('left') });
      b.text('Title', t.card.title, { x: b.X(m, W * 0.55), y: nm.bottom + 4, w: W * 0.55, size: 24, min: 14, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 3, weight: 700 });
      [t.card.phone, t.card.email, t.card.web].forEach((v, i) => {
        b.text(`Contact ${i + 1}`, v, { x: b.X(m, W * 0.55), y: H * 0.52 + i * 42, w: W * 0.55, size: 24, min: 12, lines: 1, font: 'body', align: b.al('left') });
      });
    },
  },
  {
    id: 'back-brand',
    name: 'Brand Back Side',
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      b.rect('Brand Background', { x: 0, y: 0, w: W, h: H, fill: fa, fillEnd: fillB(b), angle: 135 });
      b.circle('Orb', { x: W * 0.62, y: -H * 0.3, w: H * 1.1, h: H * 1.1, fill: b.pal.paper, op: 0.12 });
      b.text('Company', t.card.company, { x: m, cy: H * 0.45, w: W - m * 2, size: 72, min: 28, lines: 2, on: fa, align: 'center' });
      b.text('Tagline', t.topic.sub, { x: m * 1.4, y: H * 0.68, w: W - m * 2.8, size: 22, min: 12, lines: 2, font: 'body', on: fa, align: 'center' });
      b.text('Web', t.card.web, { x: m, y: H * 0.88 - 20, w: W - m * 2, size: 20, min: 12, lines: 1, font: 'body', on: fa, align: 'center', upper: true, ls: 4, weight: 700 });
    },
  },
  {
    id: 'split-horizontal',
    name: 'Horizontal Split',
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      b.rect('Top Panel', { x: 0, y: 0, w: W, h: H * 0.5, fill: fa });
      const nm = b.text('Name', t.card.name, { x: m, y: H * 0.11, w: W - m * 2, size: 56, min: 24, lines: 1, on: fa, align: 'left' });
      b.text('Title', t.card.title, { x: m, y: nm.bottom + 2, w: W - m * 2, size: 24, min: 14, lines: 1, font: 'body', on: fa, align: 'left', upper: true, ls: 3, weight: 700 });
      const cwid = (W - m * 2) / 2;
      [[t.card.phone, t.card.email], [t.card.web, t.card.address]].forEach((col, ci) => {
        col.forEach((v, i) => b.text(`Contact ${ci * 2 + i + 1}`, v, { x: m + ci * cwid, y: H * 0.6 + i * 50, w: cwid - 10, size: 24, min: 12, lines: 1, font: 'body', align: 'left' }));
      });
    },
  },
  {
    id: 'arch-monogram',
    name: 'Arch Monogram',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      const fa = fillA(b);
      const aw = W * 0.26;
      b.path('Arch', 'arch', { x: b.X(m, aw), y: H * 0.14, w: aw, h: H * 0.72, fill: fa });
      b.text('Monogram', initials(t.card.name), { x: b.X(m, aw), cy: H * 0.45, w: aw, size: aw * 0.46, lines: 1, on: fa, align: 'center' });
      b.circle('Dot', { x: b.X(m + aw * 0.4, aw * 0.2), y: H * 0.68, w: aw * 0.2, h: aw * 0.2, fill: fillB(b) });
      const x = m + aw + 50;
      const w = W - x - m;
      const nm = b.text('Name', t.card.name, { x: b.X(x, w), y: H * 0.2, w, size: 52, min: 24, lines: 1, align: b.al('left') });
      b.text('Title', t.card.title, { x: b.X(x, w), y: nm.bottom + 4, w, size: 22, min: 14, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 3, weight: 700 });
      [t.card.phone, t.card.email, t.card.web].forEach((v, i) => b.text(`Contact ${i + 1}`, v, { x: b.X(x, w), y: H * 0.5 + i * 42, w, size: 24, min: 12, lines: 1, font: 'body', align: b.al('left') }));
    },
  },
  {
    id: 'big-name',
    name: 'Big Name',
    flip: true,
    run(b, t) {
      const { W, H, m } = b;
      b.circle('Ring', { x: b.X(W * 0.62, H * 0.9), y: -H * 0.25, w: H * 0.9, h: H * 0.9, stroke: fillA(b), sw: 10, fill: 'transparent', op: 0.6 });
      b.circle('Dot', { x: b.X(W * 0.82, H * 0.22), y: H * 0.18, w: H * 0.22, h: H * 0.22, fill: fillB(b) });
      b.text('Contact Top', `${t.card.phone}  ·  ${t.card.email}`, { x: b.X(m, W * 0.6), y: H * 0.1, w: W * 0.6, size: 22, min: 12, lines: 2, font: 'body', align: b.al('left'), color: b.muted });
      const nm = b.text('Name', t.card.name, { x: b.X(m, W - m * 2), y: H * 0.48, w: W - m * 2, size: 92, min: 30, lines: 1, align: b.al('left'), lh: 1.0 });
      b.text('Title', `${t.card.title} · ${t.card.company}`, { x: b.X(m, W - m * 2), y: nm.bottom + 8, w: W - m * 2, size: 24, min: 12, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 3, weight: 700 });
    },
  },
];

export const RESUME_CV = [
  {
    id: 'sidebar',
    name: 'Colored Sidebar',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const r = t.resume;
      const fa = fillA(b);
      const sw = W * 0.32;
      b.rect('Sidebar', { x: b.X(0, sw), y: 0, w: sw, h: H, fill: fa });
      const d = sw * 0.5;
      const fb = fillB(b) === fa ? b.pal.paper : fillB(b);
      b.circle('Avatar Disc', { x: b.X((sw - d) / 2, d), y: H * 0.06, w: d, h: d, fill: fb });
      b.text('Initials', initials(r.name), { x: b.X((sw - d) / 2, d), cy: H * 0.06 + d / 2, w: d, size: d * 0.4, lines: 1, on: fb, align: 'center' });
      const sx = b.X(m * 0.6, sw - m * 1.2);
      const sww = sw - m * 1.2;
      let y = H * 0.06 + d + 50 * u;
      const sec = (title, lines) => {
        const h = b.text(`${title} Heading`, title, { x: sx, y, w: sww, size: 22 * u, lines: 1, font: 'body', on: fa, align: 'left', upper: true, ls: 4 * u, weight: 800 });
        y = h.bottom + 10 * u;
        lines.forEach((ln, i) => {
          const rr = b.text(`${title} ${i + 1}`, ln, { x: sx, y, w: sww, size: 24 * u, min: 13, lines: 2, font: 'body', on: fa, align: 'left' });
          y = rr.bottom + 6 * u;
        });
        y += 26 * u;
      };
      sec('Contact', r.contact);
      sec('Skills', r.skills);
      sec('Education', [r.edu]);
      const mx = sw + m * 0.7;
      const mw = W - mx - m * 0.8;
      const nm = b.text('Name', r.name, { x: b.X(mx, mw), y: H * 0.07, w: mw, size: 84 * u, min: 36, lines: 2, align: b.al('left') });
      const tt = b.text('Title', r.title, { x: b.X(mx, mw), y: nm.bottom + 4 * u, w: mw, size: 30 * u, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 4 * u, weight: 700 });
      b.line('Rule', { x: mx, y: tt.bottom + 26 * u, w: mw, fill: fillB(b), h: 3 * u });
      const sm = b.text('Summary', r.summary, { x: b.X(mx, mw), y: tt.bottom + 50 * u, w: mw, size: 27 * u, min: 14, lines: 5, font: 'body', align: b.al('left'), color: b.muted });
      let jy = sm.bottom + 44 * u;
      const eh = b.text('Experience Heading', 'Experience', { x: b.X(mx, mw), y: jy, w: mw, size: 24 * u, lines: 1, font: 'body', align: b.al('left'), upper: true, ls: 4 * u, weight: 800, color: b.hl });
      jy = eh.bottom + 20 * u;
      r.jobs.forEach(([role, org, dates, line], i) => {
        const a = b.text(`Job ${i + 1} Role`, role, { x: b.X(mx, mw), y: jy, w: mw, size: 36 * u, min: 18, lines: 1, align: b.al('left') });
        const c = b.text(`Job ${i + 1} Company`, `${org} · ${dates}`, { x: b.X(mx, mw), y: a.bottom + 2 * u, w: mw, size: 24 * u, min: 13, lines: 1, font: 'body', align: b.al('left'), color: b.hl, weight: 700 });
        const d2 = b.text(`Job ${i + 1} Details`, line, { x: b.X(mx, mw), y: c.bottom + 8 * u, w: mw, size: 25 * u, min: 13, lines: 3, font: 'body', align: b.al('left'), color: b.muted });
        jy = d2.bottom + 36 * u;
      });
    },
  },
  {
    id: 'header-band',
    name: 'Header Band',
    run(b, t) {
      const { W, H, u, m } = b;
      const r = t.resume;
      const fa = fillA(b);
      const bh = H * 0.19;
      b.rect('Header Band', { x: 0, y: 0, w: W, h: bh, fill: fa });
      const nm = b.text('Name', r.name, { x: m, y: bh * 0.2, w: cw(b), size: 88 * u, min: 36, lines: 1, on: fa, align: 'left' });
      b.text('Title', r.title, { x: m, y: nm.bottom + 4 * u, w: cw(b), size: 30 * u, lines: 1, font: 'body', on: fa, align: 'left', upper: true, ls: 5 * u, weight: 700 });
      const lw = cw(b) * 0.6;
      const rw = cw(b) - lw - 50 * u;
      const rx = m + lw + 50 * u;
      const top = bh + 60 * u;
      const sm = b.text('Summary', r.summary, { x: m, y: top, w: lw, size: 27 * u, min: 14, lines: 5, font: 'body', align: 'left', color: b.muted });
      let jy = sm.bottom + 40 * u;
      const eh = b.text('Experience Heading', 'Experience', { x: m, y: jy, w: lw, size: 24 * u, lines: 1, font: 'body', align: 'left', upper: true, ls: 4 * u, weight: 800, color: b.hl });
      jy = eh.bottom + 18 * u;
      r.jobs.forEach(([role, org, dates, line], i) => {
        const a = b.text(`Job ${i + 1} Role`, role, { x: m, y: jy, w: lw, size: 36 * u, min: 18, lines: 1, align: 'left' });
        const c = b.text(`Job ${i + 1} Company`, `${org} · ${dates}`, { x: m, y: a.bottom + 2 * u, w: lw, size: 24 * u, min: 13, lines: 1, font: 'body', align: 'left', color: b.hl, weight: 700 });
        const d2 = b.text(`Job ${i + 1} Details`, line, { x: m, y: c.bottom + 8 * u, w: lw, size: 25 * u, min: 13, lines: 3, font: 'body', align: 'left', color: b.muted });
        jy = d2.bottom + 36 * u;
      });
      let ry = top;
      [['Contact', r.contact], ['Skills', r.skills], ['Education', [r.edu]]].forEach(([title, lines]) => {
        const h = b.text(`${title} Heading`, title, { x: rx, y: ry, w: rw, size: 22 * u, lines: 1, font: 'body', align: 'left', upper: true, ls: 4 * u, weight: 800, color: b.hl });
        ry = h.bottom + 10 * u;
        lines.forEach((ln, i) => {
          const rr = b.text(`${title} ${i + 1}`, ln, { x: rx, y: ry, w: rw, size: 24 * u, min: 13, lines: 2, font: 'body', align: 'left' });
          ry = rr.bottom + 6 * u;
        });
        ry += 30 * u;
      });
    },
  },
  {
    id: 'minimal-rules',
    name: 'Minimal Rules',
    run(b, t) {
      const { W, H, u, m } = b;
      const r = t.resume;
      const nm = b.text('Name', r.name, { x: m, y: H * 0.06, w: cw(b), size: 100 * u, min: 40, lines: 1, align: 'left', lh: 1.0 });
      const tt = b.text('Title', r.title, { x: m, y: nm.bottom + 6 * u, w: cw(b), size: 30 * u, lines: 1, font: 'body', align: 'left', color: b.hl, upper: true, ls: 5 * u, weight: 700 });
      b.line('Rule', { x: m, y: tt.bottom + 30 * u, w: cw(b), fill: b.fg, h: 3 * u });
      b.text('Contact', r.contact.join('   ·   '), { x: m, y: tt.bottom + 52 * u, w: cw(b), size: 22 * u, min: 12, lines: 1, font: 'body', align: 'left', color: b.muted });
      const lw = cw(b) * 0.24;
      const rx = m + lw + 40 * u;
      const rw = cw(b) - lw - 40 * u;
      let y = tt.bottom + 130 * u;
      const section = (title, fn) => {
        b.text(`${title} Heading`, title, { x: m, y, w: lw, size: 22 * u, lines: 1, font: 'body', align: 'left', upper: true, ls: 3 * u, weight: 800, color: b.hl });
        y = fn(y) + 34 * u;
        b.rect(`${title} Rule`, { x: m, y: y - 18 * u, w: cw(b), h: 2 * u, fill: b.muted, op: 0.3 });
        y += 18 * u;
      };
      section('Profile', (yy) => b.text('Summary', r.summary, { x: rx, y: yy, w: rw, size: 26 * u, min: 14, lines: 5, font: 'body', align: 'left' }).bottom);
      section('Experience', (yy) => {
        let jy = yy;
        r.jobs.forEach(([role, org, dates, line], i) => {
          const a = b.text(`Job ${i + 1} Role`, `${role} — ${org}`, { x: rx, y: jy, w: rw, size: 34 * u, min: 16, lines: 2, align: 'left' });
          const c = b.text(`Job ${i + 1} Dates`, dates, { x: rx, y: a.bottom + 2 * u, w: rw, size: 22 * u, min: 12, lines: 1, font: 'body', align: 'left', color: b.hl, weight: 700 });
          const d2 = b.text(`Job ${i + 1} Details`, line, { x: rx, y: c.bottom + 6 * u, w: rw, size: 25 * u, min: 13, lines: 3, font: 'body', align: 'left', color: b.muted });
          jy = d2.bottom + 30 * u;
        });
        return jy - 30 * u;
      });
      section('Skills', (yy) => b.text('Skills', r.skills.join('  ·  '), { x: rx, y: yy, w: rw, size: 26 * u, min: 14, lines: 3, font: 'body', align: 'left' }).bottom);
      section('Education', (yy) => b.text('Education', r.edu, { x: rx, y: yy, w: rw, size: 26 * u, min: 14, lines: 2, font: 'body', align: 'left' }).bottom);
    },
  },
  {
    id: 'cards-timeline',
    name: 'Timeline Cards',
    flip: true,
    run(b, t) {
      const { W, H, u, m } = b;
      const r = t.resume;
      const fa = fillA(b);
      const hx = b.X(m, cw(b) * 0.6);
      const nm = b.text('Name', r.name, { x: hx, y: H * 0.06, w: cw(b) * 0.6, size: 80 * u, min: 34, lines: 2, align: b.al('left') });
      b.text('Title', r.title, { x: hx, y: nm.bottom + 4 * u, w: cw(b) * 0.6, size: 28 * u, lines: 1, font: 'body', align: b.al('left'), color: b.hl, upper: true, ls: 4 * u, weight: 700 });
      b.path('Header Art', 'burst12', { x: b.X(W - m - 150 * u, 150 * u), y: H * 0.05, w: 150 * u, h: 150 * u, fill: fa, op: 0.9 });
      b.text('Header Art Initials', initials(r.name), { x: b.X(W - m - 150 * u, 150 * u), cy: H * 0.05 + 75 * u, w: 150 * u, size: 54 * u, lines: 1, on: fa, align: 'center' });
      let y = Math.max(nm.bottom + 120 * u, H * 0.25);
      const lx = b.X(m + 12 * u, 6 * u);
      const line = b.rect('Timeline Line', { x: lx, y, w: 6 * u, h: 100, fill: fa, r: 3 * u, op: 0.6 });
      const tint = b.dark ? b.pal.primary : b.pal.tint;
      r.jobs.forEach(([role, org, dates, text], i) => {
        const cx = b.X(m + 48 * u, cw(b) - 48 * u);
        b.circle(`Job ${i + 1} Dot`, { x: b.X(m, 30 * u), y: y + 10 * u, w: 30 * u, h: 30 * u, fill: fillB(b), stroke: b.bgs[0], sw: 6 * u });
        b.rect(`Job ${i + 1} Card`, { x: cx, y, w: cw(b) - 48 * u, h: 200 * u, fill: tint, r: 20 * u });
        b.text(`Job ${i + 1} Role`, role, { x: cx + 26 * u, y: y + 18 * u, w: cw(b) - 100 * u, size: 34 * u, min: 16, lines: 1, on: tint, align: b.al('left') });
        b.text(`Job ${i + 1} Company`, `${org} · ${dates}`, { x: cx + 26 * u, y: y + 64 * u, w: cw(b) - 100 * u, size: 22 * u, min: 12, lines: 1, font: 'body', on: tint, align: b.al('left'), weight: 700 });
        b.text(`Job ${i + 1} Details`, text, { x: cx + 26 * u, y: y + 104 * u, w: cw(b) - 100 * u, size: 24 * u, min: 13, lines: 3, font: 'body', on: tint, align: b.al('left') });
        y += 240 * u;
      });
      line.h = Math.round(y - line.y - 40 * u);
      const sh = b.text('Skills Heading', 'Skills', { x: b.X(m, cw(b)), y: y + 10 * u, w: cw(b), size: 24 * u, lines: 1, font: 'body', align: b.al('left'), upper: true, ls: 4 * u, weight: 800, color: b.hl });
      let cx2 = m;
      let cy2 = sh.bottom + 16 * u;
      r.skills.forEach((s, i) => {
        const wEst = s.length * 15 * u + 56 * u;
        if (cx2 + wEst > W - m) {
          cx2 = m;
          cy2 += 70 * u;
        }
        const c = b.chip(`Skill ${i + 1}`, s, { x: b.flip ? W - cx2 : cx2, y: cy2, size: 20 * u, fill: i % 2 ? fillB(b) : fa, align: b.flip ? 'right' : 'left', upper: false, ls: 0 });
        cx2 += c.w + 14 * u;
      });
      b.text('Contact', r.contact.join('   ·   '), { x: b.X(m, cw(b)), y: Math.max(cy2 + 110 * u, H - m * 1.2), w: cw(b), size: 22 * u, min: 12, lines: 1, font: 'body', align: b.al('left'), color: b.muted });
    },
  },
  {
    id: 'initials-block',
    name: 'Initials Block',
    run(b, t) {
      const { W, H, u, m } = b;
      const r = t.resume;
      const fa = fillA(b);
      const d = 220 * u;
      b.rect('Initials Block', { x: m, y: H * 0.06, w: d, h: d, fill: fa, r: 36 * u });
      b.text('Initials', initials(r.name), { x: m, cy: H * 0.06 + d / 2, w: d, size: d * 0.46, lines: 1, on: fa, align: 'center' });
      const nx = m + d + 40 * u;
      const nw = W - nx - m;
      const nm = b.text('Name', r.name, { x: nx, y: H * 0.065, w: nw, size: 84 * u, min: 34, lines: 2, align: 'left' });
      b.text('Title', r.title, { x: nx, y: nm.bottom + 4 * u, w: nw, size: 28 * u, lines: 1, font: 'body', align: 'left', color: b.hl, upper: true, ls: 4 * u, weight: 700 });
      const sm = b.text('Summary', r.summary, { x: m, y: H * 0.06 + d + 50 * u, w: cw(b), size: 27 * u, min: 14, lines: 4, font: 'body', align: 'left', color: b.muted });
      let y = sm.bottom + 50 * u;
      const eh = b.text('Experience Heading', 'Experience', { x: m, y, w: cw(b), size: 24 * u, lines: 1, font: 'body', align: 'left', upper: true, ls: 4 * u, weight: 800, color: b.hl });
      y = eh.bottom + 16 * u;
      r.jobs.forEach(([role, org, dates, line], i) => {
        const a = b.text(`Job ${i + 1} Role`, `${role} · ${org}`, { x: m, y, w: cw(b), size: 34 * u, min: 16, lines: 2, align: 'left' });
        const c = b.text(`Job ${i + 1} Dates`, dates, { x: m, y: a.bottom + 2 * u, w: cw(b), size: 22 * u, min: 12, lines: 1, font: 'body', align: 'left', color: b.hl, weight: 700 });
        const d2 = b.text(`Job ${i + 1} Details`, line, { x: m, y: c.bottom + 6 * u, w: cw(b), size: 25 * u, min: 13, lines: 3, font: 'body', align: 'left', color: b.muted });
        y = d2.bottom + 32 * u;
      });
      const sh = b.text('Skills Heading', 'Skills', { x: m, y, w: cw(b), size: 24 * u, lines: 1, font: 'body', align: 'left', upper: true, ls: 4 * u, weight: 800, color: b.hl });
      let cx = m;
      let cy = sh.bottom + 16 * u;
      r.skills.forEach((s, i) => {
        const est = s.length * 15 * u + 56 * u;
        if (cx + est > W - m) {
          cx = m;
          cy += 70 * u;
        }
        const c = b.chip(`Skill ${i + 1}`, s, { x: cx, y: cy, size: 20 * u, fill: i % 2 ? fillB(b) : fa, align: 'left', upper: false, ls: 0 });
        cx += c.w + 14 * u;
      });
      b.text('Contact', r.contact.join('   ·   '), { x: m, y: Math.max(cy + 110 * u, H - m * 1.2), w: cw(b), size: 22 * u, min: 12, lines: 1, font: 'body', align: 'left', color: b.muted });
      b.text('Education', r.edu, { x: m, y: Math.max(cy + 110 * u, H - m * 1.2) - 52 * u, w: cw(b), size: 24 * u, min: 13, lines: 1, font: 'body', align: 'left' });
    },
  },
  {
    id: 'centered-header',
    name: 'Centered Header',
    run(b, t) {
      const { W, H, u, m } = b;
      const r = t.resume;
      const nm = b.text('Name', r.name, { x: m, y: H * 0.06, w: cw(b), size: 96 * u, min: 38, lines: 1, align: 'center' });
      b.text('Title', r.title, { x: m, y: nm.bottom + 4 * u, w: cw(b), size: 28 * u, lines: 1, font: 'body', align: 'center', color: b.hl, upper: true, ls: 6 * u, weight: 700 });
      const ct = b.text('Contact', r.contact.join('   ·   '), { x: m, y: nm.bottom + 70 * u, w: cw(b), size: 22 * u, min: 12, lines: 1, font: 'body', align: 'center', color: b.muted });
      b.path('Divider Mark', 'diamond', { x: W / 2 - 14 * u, y: ct.bottom + 28 * u, w: 28 * u, h: 28 * u, fill: fillA(b) });
      b.line('Rule L', { x: m, y: ct.bottom + 41 * u, w: W / 2 - m - 40 * u, fill: b.muted, h: 2 * u });
      b.line('Rule R', { x: W / 2 + 40 * u, y: ct.bottom + 41 * u, w: W / 2 - m - 40 * u, fill: b.muted, h: 2 * u });
      let y = ct.bottom + 90 * u;
      const head = (txt) => {
        const h = b.text(`${txt} Heading`, txt, { x: m, y, w: cw(b), size: 24 * u, lines: 1, font: 'body', align: 'center', upper: true, ls: 6 * u, weight: 800, color: b.hl });
        y = h.bottom + 18 * u;
      };
      head('Profile');
      y = b.text('Summary', r.summary, { x: m * 1.4, y, w: cw(b) - m * 0.8, size: 27 * u, min: 14, lines: 4, font: 'body', align: 'center', color: b.muted }).bottom + 40 * u;
      head('Experience');
      r.jobs.forEach(([role, org, dates, line], i) => {
        const a = b.text(`Job ${i + 1} Role`, `${role} · ${org}`, { x: m, y, w: cw(b), size: 34 * u, min: 16, lines: 2, align: 'center' });
        const c = b.text(`Job ${i + 1} Dates`, dates, { x: m, y: a.bottom + 2 * u, w: cw(b), size: 22 * u, min: 12, lines: 1, font: 'body', align: 'center', color: b.hl, weight: 700 });
        const d2 = b.text(`Job ${i + 1} Details`, line, { x: m * 1.4, y: c.bottom + 6 * u, w: cw(b) - m * 0.8, size: 25 * u, min: 13, lines: 3, font: 'body', align: 'center', color: b.muted });
        y = d2.bottom + 32 * u;
      });
      head('Skills');
      y = b.text('Skills', r.skills.join('  ·  '), { x: m, y, w: cw(b), size: 26 * u, min: 14, lines: 2, font: 'body', align: 'center' }).bottom + 36 * u;
      head('Education');
      b.text('Education', r.edu, { x: m, y, w: cw(b), size: 26 * u, min: 14, lines: 2, font: 'body', align: 'center' });
    },
  },
];
