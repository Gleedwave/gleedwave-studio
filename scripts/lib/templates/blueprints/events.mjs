import { mix } from '../util.mjs';
import { fillA, fillB, cw, brandLine, CHECK_PATH } from './shared.mjs';

/** Solid "paper" tone derived from the page background (so text `on` it has a known contrast). */
const soft = (b, amt = 0.14) => mix(b.bgs[0], fillA(b), amt);

/**
 * Event details stack (kicker, title, line, divider, date, time, place, rsvp).
 * Returns the bottom edge. `k` scales sizes for squarer canvases.
 */
function inviteStack(b, t, o) {
  const v = t.invite;
  const { x, w, y, align = 'center', k = 1, on } = o;
  const u = b.u * k;
  const c = on ? {} : { color: b.hl };
  const kk = b.text('Kicker', v.kicker, { x, y, w, size: 28 * u, lines: 1, font: 'body', upper: true, ls: 5 * u, align, weight: 700, on, ...c });
  const ti = b.text('Title', v.title, { x, y: kk.bottom + 18 * u, w, size: 138 * u, min: 44, lines: 2, align, on });
  const ln = b.text('Message', v.line, { x, y: ti.bottom + 14 * u, w: w * 0.92, size: 38 * u, min: 18, lines: 2, font: 'body', align, on });
  const dx = align === 'center' ? x + w / 2 - 60 * u : x;
  b.line('Divider', { x: dx, y: ln.bottom + 34 * u, w: 120 * u, h: 4 * u, fill: on ? b.pal.accent : fillB(b) });
  const d = b.text('Date', v.date, { x, y: ln.bottom + 62 * u, w, size: 48 * u, min: 20, lines: 1, align, upper: true, ls: 2 * u, on });
  const tm = b.text('Time', v.time, { x, y: d.bottom + 8 * u, w, size: 34 * u, min: 16, lines: 1, font: 'body', align, on });
  const pl = b.text('Location', v.place, { x, y: tm.bottom + 4 * u, w, size: 34 * u, min: 16, lines: 1, font: 'body', align, on });
  const rs = b.text('RSVP', v.rsvp, { x, y: pl.bottom + 28 * u, w, size: 24 * u, min: 13, lines: 1, font: 'body', upper: true, ls: 4 * u, align, weight: 700, on, ...(on ? {} : { color: b.muted }) });
  return rs.bottom;
}

const kFor = (b) => Math.min(1, b.H / 1300);
const topY = (b, share) => b.H * share;

export const INVITATION_EVENT = [
  {
    id: 'arch-frame',
    name: 'Arch Frame',
    run(b, t) {
      const { W, H } = b;
      const fill = soft(b, 0.16);
      b.path('Arch Panel', 'arch', { x: W * 0.09, y: H * 0.06, w: W * 0.82, h: H * 0.88, fill });
      b.path('Arch Outline', 'arch', { x: W * 0.12, y: H * 0.085, w: W * 0.76, h: H * 0.835, fill: 'transparent', stroke: fillB(b), sw: 3 * b.u });
      inviteStack(b, t, { x: W * 0.2, w: W * 0.6, y: topY(b, 0.22), k: kFor(b) * 0.92, on: fill });
    },
  },
  {
    id: 'classic-frame',
    name: 'Classic Frame',
    run(b, t) {
      const { W, H, u } = b;
      const p = W * 0.06;
      b.rect('Frame Outer', { x: p, y: p, w: W - 2 * p, h: H - 2 * p, fill: 'transparent', stroke: fillB(b), sw: 4 * u });
      b.rect('Frame Inner', { x: p * 1.6, y: p * 1.6, w: W - 3.2 * p, h: H - 3.2 * p, fill: 'transparent', stroke: fillB(b), sw: 1.5 * u });
      [[p * 1.6, p * 1.6], [W - p * 1.6, p * 1.6], [p * 1.6, H - p * 1.6], [W - p * 1.6, H - p * 1.6]].forEach(([cx, cy], i) => {
        b.path(`Corner Diamond ${i + 1}`, 'diamond', { x: cx - 16 * u, y: cy - 16 * u, w: 32 * u, h: 32 * u, fill: fillA(b) });
      });
      inviteStack(b, t, { x: W * 0.17, w: W * 0.66, y: topY(b, 0.2), k: kFor(b) * 0.95 });
    },
  },
  {
    id: 'modern-band',
    name: 'Modern Band',
    flip: true,
    run(b, t) {
      const { W, H, u } = b;
      const bw = W * 0.2;
      b.rect('Side Band', { x: b.X(0, bw), y: 0, w: bw, h: H, fill: fillA(b) });
      b.path('Band Sparkle', 'sparkle', { x: b.X(bw / 2 - 30 * u, 60 * u), y: H * 0.08, w: 60 * u, h: 60 * u, fill: b.pal.paper });
      b.path('Band Sparkle 2', 'sparkle', { x: b.X(bw / 2 - 20 * u, 40 * u), y: H * 0.88, w: 40 * u, h: 40 * u, fill: b.pal.paper, op: 0.8 });
      const x0 = bw + W * 0.07;
      const w = W - x0 - W * 0.07;
      inviteStack(b, t, { x: b.X(x0, w), w, y: topY(b, 0.2), align: b.al('left'), k: kFor(b) * 0.9 });
    },
  },
  {
    id: 'sun-circle',
    name: 'Sun Circle',
    run(b, t) {
      const { W, H, u } = b;
      const v = t.invite;
      const d = Math.min(W * 0.78, H * 0.5);
      const cx = (W - d) / 2;
      const fa = fillA(b);
      b.circle('Sun Disc', { x: cx, y: H * 0.07, w: d, h: d, fill: fa });
      b.circle('Sun Ring', { x: cx - 24 * u, y: H * 0.07 - 24 * u, w: d + 48 * u, h: d + 48 * u, stroke: fillB(b), sw: 3 * u, fill: 'transparent' });
      const k = kFor(b);
      const kk = b.text('Kicker', v.kicker, { x: cx + d * 0.16, y: H * 0.07 + d * 0.27, w: d * 0.68, size: 26 * u * k, lines: 1, font: 'body', upper: true, ls: 4 * u, align: 'center', weight: 700, on: fa });
      b.text('Title', v.title, { x: cx + d * 0.14, y: kk.bottom + 12 * u, w: d * 0.72, size: 120 * u * k, min: 40, lines: 2, align: 'center', on: fa });
      const y0 = H * 0.07 + d + 70 * u;
      const ln = b.text('Message', v.line, { x: W * 0.14, y: y0, w: W * 0.72, size: 36 * u * k, min: 18, lines: 2, font: 'body', align: 'center' });
      const dt = b.text('Date', v.date, { x: W * 0.1, y: ln.bottom + 22 * u, w: W * 0.8, size: 46 * u * k, min: 20, lines: 1, align: 'center', upper: true, ls: 2 * u });
      const pl = b.text('Location', `${v.time}  ·  ${v.place}`, { x: W * 0.1, y: dt.bottom + 8 * u, w: W * 0.8, size: 30 * u * k, min: 15, lines: 1, font: 'body', align: 'center' });
      b.text('RSVP', v.rsvp, { x: W * 0.1, y: pl.bottom + 20 * u, w: W * 0.8, size: 24 * u * k, min: 13, lines: 1, font: 'body', upper: true, ls: 4 * u, align: 'center', weight: 700, color: b.muted });
    },
  },
  {
    id: 'party-burst',
    name: 'Party Burst',
    run(b, t) {
      const { W, H, u } = b;
      const v = t.invite;
      const k = kFor(b);
      const fa = fillA(b);
      const d = Math.min(W * 0.92, H * 0.6);
      b.path('Party Burst', 'burst24', { x: (W - d) / 2, y: H * 0.05, w: d, h: d * 0.82, fill: fa });
      const kk = b.chip('Kicker', v.kicker, { x: W / 2, y: H * 0.16, size: 22 * u * k, fill: b.pal.paper, color: b.pal.ink, align: 'center' });
      b.text('Title', v.title, { x: W * 0.2, y: kk.bottom + 20 * u, w: W * 0.6, size: 130 * u * k, min: 40, lines: 2, align: 'center', on: fa });
      const y0 = H * 0.05 + d * 0.82 + 40 * u;
      const ln = b.text('Message', v.line, { x: W * 0.14, y: y0, w: W * 0.72, size: 38 * u * k, min: 18, lines: 2, font: 'body', align: 'center' });
      const dt = b.text('Date', v.date, { x: W * 0.1, y: ln.bottom + 22 * u, w: W * 0.8, size: 48 * u * k, min: 20, lines: 1, align: 'center', upper: true });
      const pl = b.text('Location', `${v.time}  ·  ${v.place}`, { x: W * 0.08, y: dt.bottom + 8 * u, w: W * 0.84, size: 30 * u * k, min: 15, lines: 1, font: 'body', align: 'center' });
      b.button('RSVP', v.rsvp, { x: W / 2, y: pl.bottom + 26 * u, size: 24 * u * k, fill: fillB(b), align: 'center' });
    },
  },
  {
    id: 'split-panel',
    name: 'Split Panel',
    run(b, t) {
      const { W, H, u } = b;
      const v = t.invite;
      const k = kFor(b);
      const ph = H * 0.47;
      const fa = fillA(b);
      b.rect('Header Panel', { x: 0, y: 0, w: W, h: ph, fill: fa });
      b.path('Panel Wave', 'wave', { x: 0, y: ph - H * 0.04, w: W, h: H * 0.08, fill: b.bgs[0] });
      b.circle('Panel Ring', { x: W * 0.7, y: -W * 0.16, w: W * 0.5, h: W * 0.5, stroke: b.pal.paper, sw: 6 * u, fill: 'transparent', op: 0.35 });
      const kk = b.text('Kicker', v.kicker, { x: W * 0.1, y: ph * 0.2, w: W * 0.8, size: 28 * u * k, lines: 1, font: 'body', upper: true, ls: 5 * u, align: 'left', weight: 700, on: fa });
      b.text('Title', v.title, { x: W * 0.1, y: kk.bottom + 14 * u, w: W * 0.8, size: 128 * u * k, min: 42, lines: 2, align: 'left', on: fa });
      const ln = b.text('Message', v.line, { x: W * 0.1, y: ph + H * 0.07, w: W * 0.8, size: 38 * u * k, min: 18, lines: 2, font: 'body', align: 'left' });
      b.line('Divider', { x: W * 0.1, y: ln.bottom + 28 * u, w: 120 * u, h: 4 * u, fill: fillB(b) });
      const dt = b.text('Date', v.date, { x: W * 0.1, y: ln.bottom + 56 * u, w: W * 0.8, size: 46 * u * k, min: 20, lines: 1, align: 'left', upper: true, ls: 2 * u });
      const tm = b.text('Time', v.time, { x: W * 0.1, y: dt.bottom + 8 * u, w: W * 0.8, size: 32 * u * k, min: 16, lines: 1, font: 'body', align: 'left' });
      const pl = b.text('Location', v.place, { x: W * 0.1, y: tm.bottom + 4 * u, w: W * 0.8, size: 32 * u * k, min: 16, lines: 1, font: 'body', align: 'left' });
      b.text('RSVP', v.rsvp, { x: W * 0.1, y: pl.bottom + 24 * u, w: W * 0.8, size: 24 * u * k, min: 13, lines: 1, font: 'body', upper: true, ls: 4 * u, align: 'left', weight: 700, color: b.muted });
    },
  },
  {
    id: 'botanical-corners',
    name: 'Botanical Corners',
    run(b, t) {
      const { W, H, u } = b;
      const fa = fillA(b);
      const fb = fillB(b);
      const s = W * 0.3;
      [
        [0, 0, false, false],
        [W - s, 0, true, false],
        [0, H - s, false, true],
        [W - s, H - s, true, true],
      ].forEach(([x, y, fh, fv], i) => {
        b.path(`Leaf ${i + 1}`, 'leaf', { x, y, w: s, h: s, fill: i % 2 ? fb : fa, op: 0.85, flipH: fh, flipV: fv });
        b.path(`Leaf ${i + 1}b`, 'leaf', { x: x + (fh ? -s * 0.16 : s * 0.16), y: y + (fv ? -s * 0.16 : s * 0.16), w: s * 0.6, h: s * 0.6, fill: i % 2 ? fa : fb, op: 0.55, flipH: fh, flipV: fv });
      });
      b.rect('Center Rule', { x: W * 0.46, y: H * 0.12, w: W * 0.08, h: 3 * u, fill: fb });
      inviteStack(b, t, { x: W * 0.16, w: W * 0.68, y: topY(b, 0.2), k: kFor(b) * 0.95 });
    },
  },
  {
    id: 'gala-dark',
    name: 'Gala Night',
    bgs: ['ink', 'grad-dark', 'radial-dark'],
    run(b, t) {
      const { W, H, u } = b;
      const p = W * 0.05;
      b.rect('Gold Frame', { x: p, y: p, w: W - 2 * p, h: H - 2 * p, fill: 'transparent', stroke: b.pal.accent, sw: 3 * u });
      b.path('Top Sparkle', 'sparkle', { x: W / 2 - 28 * u, y: H * 0.1, w: 56 * u, h: 56 * u, fill: b.pal.accent });
      b.path('Bottom Sparkle', 'sparkle', { x: W / 2 - 18 * u, y: H * 0.9, w: 36 * u, h: 36 * u, fill: b.pal.accent, op: 0.8 });
      inviteStack(b, t, { x: W * 0.15, w: W * 0.7, y: topY(b, 0.2), k: kFor(b) * 0.95 });
    },
  },
];

// ---------------------------------------------------------------------------
// Infographics (1080 × 2700 long-form)
// ---------------------------------------------------------------------------

function infoHeader(b, t, align = 'left') {
  const { W, u, m } = b;
  const info = t.info;
  const ax = align === 'center' ? W / 2 : m;
  const k = b.chip('Kicker', t.topic.kicker, { x: ax, y: 110 * u, size: 22 * u, fill: fillA(b), align: align === 'center' ? 'center' : 'start' });
  const hd = b.text('Title', info.title, { x: m, y: k.bottom + 30 * u, w: cw(b), size: 128 * u, min: 48, lines: 2, align });
  const sub = b.text('Subtitle', info.sub, { x: m, y: hd.bottom + 20 * u, w: cw(b) * 0.9, size: 42 * u, min: 20, lines: 2, font: 'body', align, color: b.muted });
  return sub.bottom;
}

/** evenly spaces `n` rows between the header and the footer */
function rows(b, top, n, footer = 150) {
  const avail = b.H - top - footer * b.u;
  return { y0: top, pitch: avail / n };
}

export const INFOGRAPHIC = [
  {
    id: 'vertical-steps',
    name: 'Vertical Steps',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t);
      const { y0, pitch } = rows(b, bottom + 90 * u, 5);
      const d = 120 * u;
      b.rect('Spine', { x: m + d / 2 - 3 * u, y: y0 + d / 2, w: 6 * u, h: pitch * 4, fill: fillB(b), op: 0.5 });
      t.info.items.forEach(([name, desc], i) => {
        const y = y0 + i * pitch;
        const fa = i % 2 ? fillB(b) : fillA(b);
        b.circle(`Step ${i + 1} Badge`, { x: m, y, w: d, h: d, fill: fa });
        b.text(`Step ${i + 1} Number`, String(i + 1), { x: m, cy: y + d / 2, w: d, size: 62 * u, min: 30, lines: 1, align: 'center', on: fa });
        const tx = m + d + 40 * u;
        const w = W - tx - m;
        const n = b.text(`Step ${i + 1} Title`, name, { x: tx, y: y + 4 * u, w, size: 58 * u, min: 26, lines: 1, align: 'left' });
        b.text(`Step ${i + 1} Text`, desc, { x: tx, y: n.bottom + 6 * u, w, size: 34 * u, min: 18, lines: 2, font: 'body', align: 'left', color: b.muted });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
  {
    id: 'zigzag-timeline',
    name: 'Zigzag Timeline',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t, 'center');
      const { y0, pitch } = rows(b, bottom + 90 * u, 5);
      const cx = W / 2;
      b.rect('Timeline', { x: cx - 3 * u, y: y0 + 30 * u, w: 6 * u, h: pitch * 4 + 10 * u, fill: fillB(b), op: 0.55 });
      const colW = W / 2 - m - 50 * u;
      t.info.items.forEach(([name, desc], i) => {
        const y = y0 + i * pitch;
        const fa = i % 2 ? fillB(b) : fillA(b);
        const d = 64 * u;
        b.circle(`Node ${i + 1}`, { x: cx - d / 2, y, w: d, h: d, fill: fa });
        b.text(`Node ${i + 1} Number`, String(i + 1), { x: cx - d / 2, cy: y + d / 2, w: d, size: 34 * u, min: 18, lines: 1, align: 'center', on: fa });
        const left = i % 2 === 0;
        const tx = left ? m : cx + 50 * u;
        const al = left ? 'right' : 'left';
        const n = b.text(`Item ${i + 1} Title`, name, { x: tx, y: y - 4 * u, w: colW, size: 50 * u, min: 24, lines: 1, align: al });
        b.text(`Item ${i + 1} Text`, desc, { x: tx, y: n.bottom + 4 * u, w: colW, size: 30 * u, min: 16, lines: 3, font: 'body', align: al, color: b.muted });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
  {
    id: 'card-grid',
    name: 'Card Grid',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t);
      const items = [...t.info.items, ...t.info.stats.slice(0, 1).map(([v, l]) => [v, l])];
      const gap = 30 * u;
      const cwid = (cw(b) - gap) / 2;
      const top = bottom + 80 * u;
      const ch = (H - top - 170 * u - gap * 2) / 3;
      const cardFill = soft(b, b.dark ? 0.3 : 0.1);
      items.forEach(([name, desc], i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = m + col * (cwid + gap);
        const y = top + row * (ch + gap);
        b.rect(`Card ${i + 1}`, { x, y, w: cwid, h: ch, fill: cardFill, r: 28 * u });
        const fa = i % 2 ? fillB(b) : fillA(b);
        b.circle(`Card ${i + 1} Badge`, { x: x + 32 * u, y: y + 32 * u, w: 72 * u, h: 72 * u, fill: fa });
        b.text(`Card ${i + 1} Number`, String(i + 1), { x: x + 32 * u, cy: y + 32 * u + 36 * u, w: 72 * u, size: 38 * u, min: 18, lines: 1, align: 'center', on: fa });
        const n = b.text(`Card ${i + 1} Title`, name, { x: x + 32 * u, y: y + 128 * u, w: cwid - 64 * u, size: 54 * u, min: 24, lines: 1, align: 'left', on: cardFill });
        b.text(`Card ${i + 1} Text`, desc, { x: x + 32 * u, y: n.bottom + 8 * u, w: cwid - 64 * u, size: 30 * u, min: 16, lines: 3, font: 'body', align: 'left', on: cardFill });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
  {
    id: 'stats-stack',
    name: 'Big Stats',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t);
      const { y0, pitch } = rows(b, bottom + 70 * u, 4);
      t.info.stats.forEach(([val, label], i) => {
        const y = y0 + i * pitch;
        const fa = i % 2 ? fillB(b) : fillA(b);
        b.rect(`Stat ${i + 1} Bar`, { x: m, y, w: 14 * u, h: pitch - 60 * u, fill: fa, r: 7 * u });
        const v = b.text(`Stat ${i + 1} Value`, val, { x: m + 50 * u, y, w: cw(b) - 50 * u, size: 190 * u, min: 60, lines: 1, align: 'left', color: b.hl });
        b.text(`Stat ${i + 1} Label`, label, { x: m + 56 * u, y: v.bottom + 4 * u, w: cw(b) - 50 * u, size: 44 * u, min: 20, lines: 1, font: 'body', align: 'left', upper: true, ls: 3 * u, weight: 700 });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
  {
    id: 'bar-chart',
    name: 'Bar Chart',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t);
      const { y0, pitch } = rows(b, bottom + 80 * u, 4);
      const track = soft(b, b.dark ? 0.25 : 0.1);
      const shares = [0.92, 0.74, 0.56, 0.4];
      t.info.stats.forEach(([val, label], i) => {
        const y = y0 + i * pitch;
        const fa = i % 2 ? fillB(b) : fillA(b);
        const lab = b.text(`Bar ${i + 1} Label`, label, { x: m, y, w: cw(b) * 0.62, size: 42 * u, min: 20, lines: 1, font: 'body', align: 'left', weight: 700 });
        b.text(`Bar ${i + 1} Value`, val, { x: m + cw(b) * 0.6, y: y - 22 * u, w: cw(b) * 0.4, size: 96 * u, min: 40, lines: 1, align: 'right', color: b.hl });
        const by = lab.bottom + 50 * u;
        b.rect(`Bar ${i + 1} Track`, { x: m, y: by, w: cw(b), h: 54 * u, fill: track, pill: true });
        b.rect(`Bar ${i + 1} Fill`, { x: m, y: by, w: cw(b) * shares[i], h: 54 * u, fill: fa, pill: true });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
  {
    id: 'compare-columns',
    name: 'Compare Columns',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t, 'center');
      const gap = 36 * u;
      const cwid = (cw(b) - gap) / 2;
      const top = bottom + 80 * u;
      const ch = H - top - 170 * u;
      const cols = [
        { label: t.vs[0], fill: fillA(b), entries: t.info.items.map(([n]) => n) },
        { label: t.vs[1], fill: fillB(b), entries: t.info.stats.map(([v, l]) => `${v} ${l}`).concat([t.info.items[4][0]]) },
      ];
      const cardFill = soft(b, b.dark ? 0.28 : 0.1);
      cols.forEach((c, ci) => {
        const x = m + ci * (cwid + gap);
        b.rect(`Column ${ci + 1}`, { x, y: top, w: cwid, h: ch, fill: cardFill, r: 30 * u });
        b.rect(`Column ${ci + 1} Header`, { x, y: top, w: cwid, h: 130 * u, fill: c.fill, r: 30 * u });
        b.rect(`Column ${ci + 1} Header Fix`, { x, y: top + 90 * u, w: cwid, h: 40 * u, fill: c.fill });
        b.text(`Column ${ci + 1} Title`, c.label, { x, cy: top + 65 * u, w: cwid, size: 56 * u, min: 26, lines: 1, align: 'center', on: c.fill });
        const pitch = (ch - 190 * u) / 5;
        c.entries.slice(0, 5).forEach((e, i) => {
          const y = top + 160 * u + i * pitch;
          b.circle(`Column ${ci + 1} Dot ${i + 1}`, { x: x + 30 * u, y: y + 14 * u, w: 28 * u, h: 28 * u, fill: c.fill });
          b.text(`Column ${ci + 1} Entry ${i + 1}`, e, { x: x + 78 * u, y, w: cwid - 108 * u, size: 38 * u, min: 18, lines: 2, font: 'body', align: 'left', on: cardFill });
        });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
  {
    id: 'checklist',
    name: 'Checklist',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t);
      const { y0, pitch } = rows(b, bottom + 80 * u, 5);
      t.info.items.forEach(([name, desc], i) => {
        const y = y0 + i * pitch;
        const fa = i % 2 ? fillB(b) : fillA(b);
        b.rect(`Check ${i + 1} Box`, { x: m, y: y + 6 * u, w: 100 * u, h: 100 * u, fill: fa, r: 26 * u });
        b.path(`Check ${i + 1} Mark`, CHECK_PATH, { x: m + 22 * u, y: y + 28 * u, w: 56 * u, h: 56 * u, fill: b.pal.paper });
        const tx = m + 100 * u + 40 * u;
        const w = W - tx - m;
        const n = b.text(`Item ${i + 1} Title`, name, { x: tx, y, w, size: 56 * u, min: 26, lines: 1, align: 'left' });
        b.text(`Item ${i + 1} Text`, desc, { x: tx, y: n.bottom + 4 * u, w, size: 34 * u, min: 18, lines: 2, font: 'body', align: 'left', color: b.muted });
        if (i < 4) b.line(`Item ${i + 1} Rule`, { x: m, y: y + pitch - 30 * u, w: cw(b), h: 2 * u, fill: b.muted, op: 0.35 });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
  {
    id: 'funnel-roadmap',
    name: 'Funnel Roadmap',
    run(b, t) {
      const { u, m, W, H } = b;
      const bottom = infoHeader(b, t, 'center');
      const top = bottom + 80 * u;
      const gap = 22 * u;
      const rh = (H - top - 170 * u - gap * 4) / 5;
      t.info.items.forEach(([name, desc], i) => {
        const w = cw(b) * (1 - i * 0.1);
        const x = (W - w) / 2;
        const y = top + i * (rh + gap);
        const fa = i % 2 ? fillB(b) : fillA(b);
        b.rect(`Stage ${i + 1}`, { x, y, w, h: rh, fill: fa, r: 30 * u });
        const n = b.text(`Stage ${i + 1} Title`, `${i + 1}. ${name}`, { x: x + 30 * u, y: y + rh * 0.16, w: w - 60 * u, size: 54 * u, min: 24, lines: 1, align: 'center', on: fa });
        b.text(`Stage ${i + 1} Text`, desc, { x: x + 30 * u, y: n.bottom + 4 * u, w: w - 60 * u, size: 28 * u, min: 15, lines: 2, font: 'body', align: 'center', on: fa });
      });
      brandLine(b, t, H - m * 0.9);
    },
  },
];
