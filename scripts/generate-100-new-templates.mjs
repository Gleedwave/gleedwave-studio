#!/usr/bin/env node
/**
 * generate-100-new-templates.mjs
 *
 * Generates 100 clean, editable Gleedwave Studio templates (10 Video, 10 Burmese/Myanmar,
 * 20 Mortgage, 20 Real Estate, 20 Church & Ministry, 20 General Business & Community),
 * renders crisp SVG preview thumbnails, merges them with the live R2 templates-index.json,
 * and writes only the new items + thumbs + updated templates-index.json to ./r2-staging-100/
 * for fast, zero-overwrite upload via scripts/upload-templates-r2.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderThumbSvg } from './lib/templates/thumb.mjs';
import { aspectLabel } from './lib/templates/util.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'r2-staging-100');
const PUBLIC_BASE = 'https://templates.gleedwave.ai';

const FONT_META = new Map([
  ['"Inter", system-ui, sans-serif', { em: 0.52, generic: 'Inter, Helvetica, Arial, sans-serif' }],
  ['"Space Grotesk", "Inter", system-ui, sans-serif', { em: 0.55, generic: 'Space Grotesk, Helvetica, Arial, sans-serif' }],
  ['"Playfair Display", Georgia, serif', { em: 0.54, generic: 'Playfair Display, Georgia, serif' }],
  ['"Bebas Neue", Impact, sans-serif', { em: 0.44, generic: 'Bebas Neue, Impact, Arial Narrow, sans-serif' }],
  ['"JetBrains Mono", monospace', { em: 0.6, generic: 'JetBrains Mono, Menlo, monospace' }],
  ['"Noto Sans Myanmar", "Padauk", system-ui, sans-serif', { em: 0.62, generic: 'Noto Sans Myanmar, Padauk, sans-serif' }],
  ['"Noto Serif Myanmar", "Padauk", Georgia, serif', { em: 0.64, generic: 'Noto Serif Myanmar, Padauk, serif' }],
]);

const SANS = '"Inter", system-ui, sans-serif';
const DISPLAY = '"Space Grotesk", "Inter", system-ui, sans-serif';
const SERIF = '"Playfair Display", Georgia, serif';
const CONDENSED = '"Bebas Neue", Impact, sans-serif';
const MONO = '"JetBrains Mono", monospace';
const MM_SANS = '"Noto Sans Myanmar", "Padauk", system-ui, sans-serif';
const MM_SERIF = '"Noto Serif Myanmar", "Padauk", Georgia, serif';

const PALETTES = {
  navyGold: { bgA: '#0b192c', bgB: '#162d4c', card: '#11223b', fg: '#f8fafc', muted: '#cbd5e1', accent: '#f59e0b', accentText: '#0b192c', soft: '#1e3a5f' },
  emeraldCream: { bgA: '#f4f9f6', bgB: '#e3f1ea', card: '#ffffff', fg: '#064e3b', muted: '#3f6a5c', accent: '#059669', accentText: '#ffffff', soft: '#d1fae5' },
  slateCobalt: { bgA: '#0f172a', bgB: '#1e293b', card: '#162033', fg: '#f8fafc', muted: '#94a3b8', accent: '#38bdf8', accentText: '#0f172a', soft: '#1e3a5f' },
  warmIvory: { bgA: '#fdfbf7', bgB: '#f5efe4', card: '#ffffff', fg: '#1c1917', muted: '#57534e', accent: '#b45309', accentText: '#ffffff', soft: '#fef3c7' },
  royalPlum: { bgA: '#1e1035', bgB: '#351c59', card: '#2a164a', fg: '#faf5ff', muted: '#d8b4fe', accent: '#f472b6', accentText: '#1e1035', soft: '#4c1d95' },
  crimsonInk: { bgA: '#18181b', bgB: '#27272a', card: '#202024', fg: '#fafafa', muted: '#a1a1aa', accent: '#ef4444', accentText: '#ffffff', soft: '#3f1d1d' },
  crispBlue: { bgA: '#f8fafc', bgB: '#e0f2fe', card: '#ffffff', fg: '#0f172a', muted: '#475569', accent: '#2563eb', accentText: '#ffffff', soft: '#dbeafe' },
  sageSand: { bgA: '#f7f6f1', bgB: '#ebe8dc', card: '#ffffff', fg: '#1f2937', muted: '#4b5563', accent: '#0d9488', accentText: '#ffffff', soft: '#ccfbf1' },
  burgundyGold: { bgA: '#3b0a18', bgB: '#5c1428', card: '#4c0f20', fg: '#fffbeb', muted: '#fde68a', accent: '#fbbf24', accentText: '#3b0a18', soft: '#701a32' },
  coralSunset: { bgA: '#fff7ed', bgB: '#ffedd5', card: '#ffffff', fg: '#431407', muted: '#7c2d12', accent: '#ea580c', accentText: '#ffffff', soft: '#fed7aa' },
  midnightCyan: { bgA: '#061224', bgB: '#0c2747', card: '#0d1f3a', fg: '#f0f9ff', muted: '#93c5fd', accent: '#22d3ee', accentText: '#061224', soft: '#153459' },
  forestGold: { bgA: '#0b261d', bgB: '#133d2e', card: '#103226', fg: '#ecfdf5', muted: '#a7f3d0', accent: '#eab308', accentText: '#0b261d', soft: '#1a4d3b' },
};

function makeLayerBase(id, kind, name, x, y, w, h, extra = {}) {
  return {
    id,
    kind,
    name,
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    ...extra,
  };
}

function shapeRect(id, name, x, y, w, h, fill, opts = {}) {
  return makeLayerBase(id, 'shape', name, x, y, w, h, {
    shapeType: opts.pill ? 'pill' : 'rect',
    fill,
    ...(opts.fillEnd ? { fillEnd: opts.fillEnd, fillGradientAngle: opts.angle ?? 135 } : {}),
    stroke: opts.stroke ?? 'transparent',
    strokeWidth: opts.strokeWidth ?? 0,
    radius: opts.radius ?? 0,
    opacity: opts.opacity ?? 1,
    ...(opts.animation ? { animation: opts.animation } : {}),
  });
}

function shapeCircle(id, name, x, y, size, fill, opts = {}) {
  return makeLayerBase(id, 'shape', name, x, y, size, size, {
    shapeType: 'circle',
    fill,
    stroke: opts.stroke ?? 'transparent',
    strokeWidth: opts.strokeWidth ?? 0,
    opacity: opts.opacity ?? 1,
    ...(opts.animation ? { animation: opts.animation } : {}),
  });
}

function textLayer(id, name, x, y, w, h, text, opts = {}) {
  return makeLayerBase(id, 'text', name, x, y, w, h, {
    text,
    fontFamily: opts.font ?? SANS,
    fontSize: opts.size ?? 36,
    fontWeight: opts.weight ?? 700,
    fontStyle: opts.italic ? 'italic' : 'normal',
    textDecoration: 'none',
    textAlign: opts.align ?? 'left',
    lineHeight: opts.lh ?? 1.2,
    letterSpacing: opts.ls ?? 0,
    color: opts.color ?? '#0f172a',
    ...(opts.animation ? { animation: opts.animation } : {}),
  });
}

/**
 * Builds a structured, visually varied CanvasPageData tailored to the template's aspect ratio
 * and layout variant.
 */
function buildLayoutPage(spec) {
  const { id, width: W, height: H, pal, layout, kicker, headline, subhead, bullets, cta, footer, isBurmese, isVideo } = spec;
  const headingFont = isBurmese ? MM_SERIF : (spec.headingFont ?? DISPLAY);
  const bodyFont = isBurmese ? MM_SANS : SANS;
  const u = Math.min(W, H) / 1000;
  const pad = Math.round(W * 0.075);
  const anim = (type, delaySec, direction) =>
    isVideo ? { type, durationSec: 0.75, delaySec, ...(direction ? { direction } : {}) } : undefined;

  const layers = [];
  const bg = {
    mode: layout === 'split' || layout === 'editorial' ? 'solid' : 'linear',
    colorA: pal.bgA,
    colorB: pal.bgB,
    angle: 135,
    texture: spec.texture ?? 'none',
    textureOpacity: 0.08,
  };

  if (layout === 'card-landscape') {
    // Business Card / Landscape Card (e.g., 1050x600 or 1200x840)
    const sideW = Math.round(W * 0.34);
    layers.push(shapeRect(`${id}-band`, 'Accent Panel', 0, 0, sideW, H, pal.accent, {
      fillEnd: pal.soft,
      angle: 160,
    }));
    layers.push(shapeCircle(`${id}-orb`, 'Decor Orb', sideW - Math.round(H * 0.28), Math.round(H * 0.62), Math.round(H * 0.52), pal.card, { opacity: 0.16 }));
    layers.push(shapeRect(`${id}-bar`, 'Divider', sideW + pad * 0.8, Math.round(H * 0.44), Math.round(W * 0.12), Math.max(4, Math.round(H * 0.012)), pal.accent, { radius: 4 }));

    // Left monogram / brand mark
    layers.push(shapeRect(`${id}-mark`, 'Brand Badge', Math.round(sideW * 0.22), Math.round(H * 0.26), Math.round(sideW * 0.56), Math.round(H * 0.26), pal.card, { radius: 18, opacity: 0.92 }));
    layers.push(textLayer(`${id}-kicker`, 'Brand Mark', Math.round(sideW * 0.24), Math.round(H * 0.33), Math.round(sideW * 0.52), Math.round(H * 0.14), kicker, {
      font: bodyFont,
      size: Math.round(24 * u),
      weight: 800,
      align: 'center',
      color: pal.fg,
    }));

    const rx = sideW + Math.round(pad * 0.8);
    const rw = W - rx - Math.round(pad * 0.7);
    layers.push(textLayer(`${id}-title`, 'Name / Title', rx, Math.round(H * 0.15), rw, Math.round(H * 0.18), headline, {
      font: headingFont,
      size: Math.round(52 * u),
      weight: 800,
      color: pal.fg,
      lh: 1.15,
    }));
    layers.push(textLayer(`${id}-sub`, 'Role / Subtitle', rx, Math.round(H * 0.32), rw, Math.round(H * 0.11), subhead, {
      font: bodyFont,
      size: Math.round(28 * u),
      weight: 600,
      color: pal.muted,
    }));
    const detailsText = (bullets && bullets.length ? bullets : [cta, footer]).filter(Boolean).join('\n');
    layers.push(textLayer(`${id}-details`, 'Contact Details', rx, Math.round(H * 0.51), rw, Math.round(H * 0.38), detailsText, {
      font: bodyFont,
      size: Math.round(24 * u),
      weight: 500,
      color: pal.muted,
      lh: 1.55,
    }));
  } else if (layout === 'banner') {
    // Wide Banner / Header (1920x640)
    layers.push(shapeCircle(`${id}-orb1`, 'Glow Left', -Math.round(H * 0.3), -Math.round(H * 0.25), Math.round(H * 1.1), pal.accent, { opacity: 0.16 }));
    layers.push(shapeCircle(`${id}-orb2`, 'Glow Right', W - Math.round(H * 0.75), -Math.round(H * 0.1), Math.round(H * 1.15), pal.soft, { opacity: 0.3 }));
    layers.push(shapeRect(`${id}-frame`, 'Inner Border', Math.round(W * 0.025), Math.round(H * 0.08), Math.round(W * 0.95), Math.round(H * 0.84), 'transparent', {
      stroke: pal.accent,
      strokeWidth: 3,
      radius: 24,
      opacity: 0.45,
    }));
    layers.push(shapeRect(`${id}-pill`, 'Kicker Pill', pad, Math.round(H * 0.17), Math.round(W * 0.24), Math.round(H * 0.11), pal.accent, { pill: true }));
    layers.push(textLayer(`${id}-kicker`, 'Kicker', pad + 12, Math.round(H * 0.195), Math.round(W * 0.24) - 24, Math.round(H * 0.08), kicker, {
      font: bodyFont,
      size: Math.round(32 * u),
      weight: 800,
      align: 'center',
      color: pal.accentText,
    }));
    layers.push(textLayer(`${id}-title`, 'Headline', pad, Math.round(H * 0.33), Math.round(W * 0.62), Math.round(H * 0.32), headline, {
      font: headingFont,
      size: Math.round(96 * u),
      weight: 800,
      color: pal.fg,
      lh: 1.08,
    }));
    layers.push(textLayer(`${id}-sub`, 'Subtitle', pad, Math.round(H * 0.67), Math.round(W * 0.58), Math.round(H * 0.18), subhead, {
      font: bodyFont,
      size: Math.round(36 * u),
      weight: 500,
      color: pal.muted,
    }));
    if (cta) {
      const bx = Math.round(W * 0.71);
      const bw = Math.round(W * 0.21);
      layers.push(shapeRect(`${id}-cta-bg`, 'CTA Button', bx, Math.round(H * 0.4), bw, Math.round(H * 0.18), pal.accent, { radius: 18 }));
      layers.push(textLayer(`${id}-cta`, 'CTA Label', bx + 16, Math.round(H * 0.45), bw - 32, Math.round(H * 0.1), cta, {
        font: bodyFont,
        size: Math.round(36 * u),
        weight: 800,
        align: 'center',
        color: pal.accentText,
      }));
    }
    if (footer) {
      layers.push(textLayer(`${id}-foot`, 'Footer', Math.round(W * 0.69), Math.round(H * 0.66), Math.round(W * 0.25), Math.round(H * 0.12), footer, {
        font: bodyFont,
        size: Math.round(28 * u),
        weight: 600,
        align: 'center',
        color: pal.muted,
      }));
    }
  } else if (layout === 'video-16x9' || layout === 'slide-16x9') {
    // 16:9 Widescreen Video / Presentation / YouTube (1920x1080 or 1280x720)
    layers.push(shapeCircle(`${id}-orb1`, 'Ambient Orb', W - Math.round(W * 0.36), -Math.round(H * 0.18), Math.round(H * 0.85), pal.accent, {
      opacity: 0.18,
      animation: anim('zoom', 0.1),
    }));
    layers.push(shapeRect(`${id}-panel`, 'Accent Card', Math.round(W * 0.62), Math.round(H * 0.14), Math.round(W * 0.31), Math.round(H * 0.72), pal.card, {
      radius: 28,
      stroke: pal.accent,
      strokeWidth: 2,
      opacity: 0.94,
      animation: anim('slide', 0.2, 'right'),
    }));
    layers.push(shapeRect(`${id}-stripe`, 'Top Accent Bar', pad, Math.round(H * 0.14), Math.round(W * 0.08), Math.max(6, Math.round(H * 0.01)), pal.accent, {
      radius: 6,
      animation: anim('fade', 0.05),
    }));
    layers.push(textLayer(`${id}-kicker`, 'Kicker', pad, Math.round(H * 0.18), Math.round(W * 0.5), Math.round(H * 0.07), kicker, {
      font: bodyFont,
      size: Math.round(30 * u),
      weight: 800,
      color: pal.accent,
      ls: 1.5,
      animation: anim('fade', 0.15),
    }));
    layers.push(textLayer(`${id}-title`, 'Main Headline', pad, Math.round(H * 0.27), Math.round(W * 0.51), Math.round(H * 0.34), headline, {
      font: headingFont,
      size: Math.round(84 * u),
      weight: 800,
      color: pal.fg,
      lh: 1.08,
      animation: anim('slide', 0.25, 'up'),
    }));
    layers.push(textLayer(`${id}-sub`, 'Subheadline', pad, Math.round(H * 0.61), Math.round(W * 0.5), Math.round(H * 0.14), subhead, {
      font: bodyFont,
      size: Math.round(32 * u),
      weight: 500,
      color: pal.muted,
      lh: 1.35,
      animation: anim('fade', 0.4),
    }));
    if (cta) {
      layers.push(shapeRect(`${id}-cta-bg`, 'CTA Pill', pad, Math.round(H * 0.78), Math.round(W * 0.26), Math.round(H * 0.095), pal.accent, {
        pill: true,
        animation: anim('zoom', 0.55),
      }));
      layers.push(textLayer(`${id}-cta`, 'CTA Text', pad + 16, Math.round(H * 0.805), Math.round(W * 0.26) - 32, Math.round(H * 0.06), cta, {
        font: bodyFont,
        size: Math.round(28 * u),
        weight: 800,
        align: 'center',
        color: pal.accentText,
        animation: anim('fade', 0.6),
      }));
    }
    const rightItems = (bullets && bullets.length ? bullets : ['Key Highlight 01', 'Key Highlight 02', 'Key Highlight 03']);
    layers.push(textLayer(`${id}-panel-head`, 'Panel Header', Math.round(W * 0.65), Math.round(H * 0.2), Math.round(W * 0.25), Math.round(H * 0.08), footer || 'HIGHLIGHTS', {
      font: bodyFont,
      size: Math.round(24 * u),
      weight: 800,
      color: pal.accent,
      animation: anim('fade', 0.3),
    }));
    rightItems.slice(0, 4).forEach((item, idx) => {
      const iy = Math.round(H * (0.31 + idx * 0.13));
      layers.push(shapeRect(`${id}-bdot-${idx}`, `Bullet ${idx + 1}`, Math.round(W * 0.65), iy + 6, Math.round(W * 0.012), Math.round(H * 0.06), pal.accent, { radius: 4 }));
      layers.push(textLayer(`${id}-btxt-${idx}`, `Point ${idx + 1}`, Math.round(W * 0.675), iy, Math.round(W * 0.23), Math.round(H * 0.1), item, {
        font: bodyFont,
        size: Math.round(26 * u),
        weight: 600,
        color: pal.fg,
        lh: 1.28,
        animation: anim('slide', 0.35 + idx * 0.12, 'left'),
      }));
    });
  } else if (layout === 'video-9x16') {
    // 9:16 Vertical Short-Form Reel / TikTok (1080x1920)
    layers.push(shapeCircle(`${id}-orb1`, 'Top Glow', -180, -140, 760, pal.accent, { opacity: 0.2, animation: anim('zoom', 0.1) }));
    layers.push(shapeCircle(`${id}-orb2`, 'Bottom Glow', W - 460, H - 520, 720, pal.soft, { opacity: 0.26, animation: anim('zoom', 0.2) }));
    layers.push(shapeRect(`${id}-pill`, 'Top Tag', Math.round(W * 0.18), Math.round(H * 0.11), Math.round(W * 0.64), 76, pal.accent, {
      pill: true,
      animation: anim('slide', 0.1, 'down'),
    }));
    layers.push(textLayer(`${id}-kicker`, 'Kicker', Math.round(W * 0.2), Math.round(H * 0.123), Math.round(W * 0.6), 48, kicker, {
      font: bodyFont,
      size: 32,
      weight: 800,
      align: 'center',
      color: pal.accentText,
      animation: anim('fade', 0.15),
    }));
    layers.push(textLayer(`${id}-title`, 'Headline', pad, Math.round(H * 0.22), W - pad * 2, Math.round(H * 0.24), headline, {
      font: headingFont,
      size: isBurmese ? 76 : 96,
      weight: 800,
      align: 'center',
      color: pal.fg,
      lh: 1.12,
      animation: anim('slide', 0.25, 'up'),
    }));
    layers.push(shapeRect(`${id}-card`, 'Feature Card', pad, Math.round(H * 0.48), W - pad * 2, Math.round(H * 0.28), pal.card, {
      radius: 32,
      stroke: pal.accent,
      strokeWidth: 3,
      opacity: 0.92,
      animation: anim('zoom', 0.35),
    }));
    layers.push(textLayer(`${id}-sub`, 'Body Copy', pad + 48, Math.round(H * 0.52), W - pad * 2 - 96, Math.round(H * 0.09), subhead, {
      font: bodyFont,
      size: 36,
      weight: 700,
      align: 'center',
      color: pal.fg,
      lh: 1.3,
      animation: anim('fade', 0.45),
    }));
    if (bullets && bullets.length) {
      layers.push(textLayer(`${id}-list`, 'Highlights', pad + 56, Math.round(H * 0.61), W - pad * 2 - 112, Math.round(H * 0.13), bullets.map((b) => `• ${b}`).join('\n'), {
        font: bodyFont,
        size: 30,
        weight: 500,
        align: 'center',
        color: pal.muted,
        lh: 1.48,
        animation: anim('fade', 0.55),
      }));
    }
    if (cta) {
      layers.push(shapeRect(`${id}-cta-bg`, 'CTA Button', Math.round(W * 0.16), Math.round(H * 0.81), Math.round(W * 0.68), 96, pal.accent, {
        pill: true,
        animation: anim('slide', 0.65, 'up'),
      }));
      layers.push(textLayer(`${id}-cta`, 'CTA Label', Math.round(W * 0.18), Math.round(H * 0.828), Math.round(W * 0.64), 60, cta, {
        font: bodyFont,
        size: 36,
        weight: 800,
        align: 'center',
        color: pal.accentText,
        animation: anim('fade', 0.7),
      }));
    }
    if (footer) {
      layers.push(textLayer(`${id}-foot`, 'Footer', pad, Math.round(H * 0.9), W - pad * 2, 56, footer, {
        font: bodyFont,
        size: 28,
        weight: 600,
        align: 'center',
        color: pal.muted,
      }));
    }
  } else if (layout === 'quote') {
    // Editorial Quote Card (1:1)
    layers.push(shapeRect(`${id}-frame`, 'Frame', Math.round(W * 0.06), Math.round(H * 0.06), Math.round(W * 0.88), Math.round(H * 0.88), pal.card, {
      radius: 28,
      stroke: pal.accent,
      strokeWidth: 3,
      opacity: 0.94,
    }));
    layers.push(shapeRect(`${id}-accent`, 'Top Accent', Math.round(W * 0.44), Math.round(H * 0.14), Math.round(W * 0.12), 8, pal.accent, { radius: 4 }));
    layers.push(textLayer(`${id}-kicker`, 'Category Label', pad, Math.round(H * 0.18), W - pad * 2, 48, kicker, {
      font: bodyFont,
      size: Math.round(26 * u),
      weight: 800,
      align: 'center',
      color: pal.accent,
      ls: 1.5,
    }));
    layers.push(textLayer(`${id}-quote`, 'Quote Text', Math.round(W * 0.12), Math.round(H * 0.28), Math.round(W * 0.76), Math.round(H * 0.42), headline, {
      font: isBurmese ? MM_SERIF : SERIF,
      size: Math.round((isBurmese ? 52 : 62) * u),
      weight: 700,
      italic: !isBurmese,
      align: 'center',
      color: pal.fg,
      lh: 1.32,
    }));
    layers.push(textLayer(`${id}-author`, 'Attribution', Math.round(W * 0.14), Math.round(H * 0.73), Math.round(W * 0.72), 64, subhead, {
      font: bodyFont,
      size: Math.round(30 * u),
      weight: 700,
      align: 'center',
      color: pal.muted,
    }));
    if (footer) {
      layers.push(textLayer(`${id}-foot`, 'Footer', Math.round(W * 0.14), Math.round(H * 0.82), Math.round(W * 0.72), 48, footer, {
        font: bodyFont,
        size: Math.round(22 * u),
        weight: 600,
        align: 'center',
        color: pal.accent,
      }));
    }
  } else {
    // Poster / Flyer / Square Social / Invitation / Checklist / Menu / Invoice
    const isTall = H > W * 1.15;
    layers.push(shapeRect(`${id}-hdr`, 'Header Band', 0, 0, W, Math.round(H * (isTall ? 0.3 : 0.34)), pal.accent, {
      fillEnd: pal.soft,
      angle: 135,
      opacity: isTall ? 0.96 : 0.92,
    }));
    layers.push(shapeCircle(`${id}-orb`, 'Decor Orb', W - Math.round(W * 0.32), -Math.round(W * 0.12), Math.round(W * 0.48), pal.card, { opacity: 0.16 }));
    layers.push(textLayer(`${id}-kicker`, 'Kicker', pad, Math.round(H * 0.055), W - pad * 2, Math.round(H * 0.05), kicker, {
      font: bodyFont,
      size: Math.round((isBurmese ? 28 : 30) * u),
      weight: 800,
      color: pal.accentText,
      ls: isBurmese ? 0 : 1.4,
    }));
    layers.push(textLayer(`${id}-title`, 'Headline', pad, Math.round(H * 0.115), W - pad * 2, Math.round(H * 0.17), headline, {
      font: headingFont,
      size: Math.round((isBurmese ? 58 : isTall ? 72 : 76) * u),
      weight: 800,
      color: pal.accentText,
      lh: 1.14,
    }));

    // Main content card
    const cardY = Math.round(H * (isTall ? 0.33 : 0.37));
    const cardH = Math.round(H * (isTall ? 0.48 : 0.43));
    layers.push(shapeRect(`${id}-card`, 'Content Card', pad, cardY, W - pad * 2, cardH, pal.card, {
      radius: 24,
      stroke: pal.accent,
      strokeWidth: 2,
      opacity: 0.96,
    }));
    layers.push(textLayer(`${id}-sub`, 'Subheadline', pad + Math.round(36 * u), cardY + Math.round(32 * u), W - pad * 2 - Math.round(72 * u), Math.round(cardH * 0.28), subhead, {
      font: bodyFont,
      size: Math.round((isBurmese ? 32 : 36) * u),
      weight: 700,
      color: pal.fg,
      lh: 1.32,
    }));

    const items = bullets && bullets.length ? bullets : [];
    if (items.length > 0) {
      const listY = cardY + Math.round(cardH * 0.34);
      const listH = Math.round(cardH * 0.58);
      layers.push(textLayer(`${id}-bullets`, 'Details List', pad + Math.round(36 * u), listY, W - pad * 2 - Math.round(72 * u), listH, items.map((b) => `•  ${b}`).join('\n'), {
        font: bodyFont,
        size: Math.round((isBurmese ? 28 : 30) * u),
        weight: 500,
        color: pal.muted,
        lh: 1.55,
      }));
    }

    // CTA + Footer row
    const ctaY = Math.round(H * (isTall ? 0.84 : 0.83));
    if (cta) {
      const ctaW = Math.round((W - pad * 2) * (isTall ? 0.62 : 0.58));
      layers.push(shapeRect(`${id}-cta-bg`, 'CTA Pill', pad, ctaY, ctaW, Math.round(H * 0.068), pal.accent, { pill: true }));
      layers.push(textLayer(`${id}-cta`, 'CTA Label', pad + 18, ctaY + Math.round(H * 0.017), ctaW - 36, Math.round(H * 0.045), cta, {
        font: bodyFont,
        size: Math.round((isBurmese ? 26 : 28) * u),
        weight: 800,
        align: 'center',
        color: pal.accentText,
      }));
    }
    if (footer) {
      layers.push(textLayer(`${id}-foot`, 'Footer Info', pad, Math.round(H * 0.925), W - pad * 2, Math.round(H * 0.05), footer, {
        font: bodyFont,
        size: Math.round((isBurmese ? 24 : 25) * u),
        weight: 600,
        color: pal.muted,
      }));
    }
  }

  return {
    id: `${id}-page-1`,
    name: 'Page 1',
    width: W,
    height: H,
    background: bg,
    ...(isVideo ? { durationSec: spec.durationSec ?? 8 } : {}),
    layers,
  };
}

// =============================================================================
// 100 NEW TEMPLATE DEFINITIONS
// =============================================================================

const SPECS = [
  // ---------------------------------------------------------------------------
  // 1. 10 VIDEO TEMPLATES (16:9 & 9:16)
  // ---------------------------------------------------------------------------
  {
    id: 'gw-v2-video-product-promo',
    title: 'Product Launch Promo Video',
    category: 'Product Promo',
    type: 'video',
    isVideo: true,
    durationSec: 8,
    width: 1920,
    height: 1080,
    layout: 'video-16x9',
    pal: PALETTES.slateCobalt,
    kicker: 'NEW PRODUCT LAUNCH',
    headline: 'Meet the Next\nGeneration.',
    subhead: 'Faster performance, cleaner design, and effortless setup out of the box.',
    bullets: ['4K Ready Motion Graphics', 'Instant Brand Color Swap', 'Built for Ads & Social'],
    cta: 'Shop Now',
    footer: 'AVAILABLE WORLDWIDE',
    tags: ['video', 'promo', 'product', 'launch', '16:9', 'motion', 'commercial'],
  },
  {
    id: 'gw-v2-video-reel-tiktok-opener',
    title: 'Reel & TikTok Hook Opener',
    category: 'Instagram/TikTok Story',
    type: 'video',
    isVideo: true,
    durationSec: 6,
    width: 1080,
    height: 1920,
    layout: 'video-9x16',
    pal: PALETTES.royalPlum,
    kicker: 'SHORT-FORM REEL',
    headline: '3 Tips You Need\nToday',
    subhead: 'Grab attention in the first two seconds with kinetic typography.',
    bullets: ['Bold Vertical Framing', 'Staggered Motion Cues', '9:16 Ready Export'],
    cta: 'Follow for More',
    footer: '@YOURBRAND',
    tags: ['video', 'reel', 'tiktok', 'short-form', '9:16', 'motion', 'social'],
  },
  {
    id: 'gw-v2-video-youtube-intro',
    title: 'YouTube Channel Intro',
    category: 'YouTube Thumbnail',
    type: 'video',
    isVideo: true,
    durationSec: 5,
    width: 1920,
    height: 1080,
    layout: 'video-16x9',
    pal: PALETTES.crimsonInk,
    kicker: 'WELCOME BACK',
    headline: 'Studio Deep Dive\nWeekly Show',
    subhead: 'Tutorials, gear reviews, and creator breakdowns every Friday.',
    bullets: ['Clean 5-Second Opener', 'Editable Channel Tagline', 'Crisp 16:9 HD Layout'],
    cta: 'Subscribe',
    footer: 'NEW EPISODES FRIDAY',
    tags: ['video', 'youtube', 'intro', 'opener', '16:9', 'creator', 'motion'],
  },
  {
    id: 'gw-v2-video-youtube-outro',
    title: 'YouTube Subscribe Outro',
    category: 'YouTube Thumbnail',
    type: 'video',
    isVideo: true,
    durationSec: 10,
    width: 1920,
    height: 1080,
    layout: 'video-16x9',
    pal: PALETTES.midnightCyan,
    kicker: 'THANKS FOR WATCHING',
    headline: 'Watch Next &\nSubscribe Now',
    subhead: 'Tap the bell icon so you never miss our next deep-dive episode.',
    bullets: ['Up Next Video Slot', 'Channel Subscribe Callout', 'Social Links Ready'],
    cta: 'Subscribe & Like',
    footer: 'SEE YOU IN THE NEXT VIDEO',
    tags: ['video', 'youtube', 'outro', 'end screen', '16:9', 'motion'],
  },
  {
    id: 'gw-v2-video-product-showcase',
    title: 'Product Feature Showcase Reel',
    category: 'Product Promo',
    type: 'video',
    isVideo: true,
    durationSec: 8,
    width: 1080,
    height: 1920,
    layout: 'video-9x16',
    pal: PALETTES.navyGold,
    kicker: 'FEATURED DROP',
    headline: 'Crafted for\nEveryday Flow',
    subhead: 'Premium materials engineered for comfort and durability.',
    bullets: ['Lightweight Build', '2-Year Warranty', 'Free Express Shipping'],
    cta: 'Order Today',
    footer: 'LIMITED EDITION COLLECTION',
    tags: ['video', 'product', 'showcase', 'reel', 'ecommerce', '9:16', 'motion'],
  },
  {
    id: 'gw-v2-video-event-recap',
    title: 'Event Highlight Recap Video',
    category: 'Presentation Slide',
    type: 'video',
    isVideo: true,
    durationSec: 10,
    width: 1920,
    height: 1080,
    layout: 'video-16x9',
    pal: PALETTES.forestGold,
    kicker: 'EVENT RECAP · 2026',
    headline: 'Unforgettable\nMoments Live',
    subhead: 'Thank you to every speaker, partner, and guest who joined us.',
    bullets: ['1,200+ Attendees', '24 Live Sessions', 'See You Next Year'],
    cta: 'Watch Full Replay',
    footer: 'ANNUAL SUMMIT HIGHLIGHTS',
    tags: ['video', 'event', 'recap', 'conference', 'highlights', '16:9', 'motion'],
  },
  {
    id: 'gw-v2-video-real-estate-walkthrough',
    title: 'Real Estate Property Walkthrough Reel',
    category: 'Instagram/TikTok Story',
    type: 'video',
    isVideo: true,
    durationSec: 9,
    width: 1080,
    height: 1920,
    layout: 'video-9x16',
    pal: PALETTES.navyGold,
    kicker: 'VIRTUAL HOME TOUR',
    headline: 'Modern 4-Bed\nDream Home',
    subhead: '742 Oakridge Terrace · Offered at $685,000',
    bullets: ['4 Beds · 3.5 Baths · 2,840 Sq Ft', 'Chef Kitchen & Heated Pool', 'Open House Sat 1–4 PM'],
    cta: 'Book Private Tour',
    footer: 'SUMMIT REALTY GROUP',
    tags: ['video', 'real estate', 'walkthrough', 'property', 'tour', 'reel', '9:16'],
  },
  {
    id: 'gw-v2-video-sermon-clip',
    title: 'Sunday Sermon Highlight Clip',
    category: 'Instagram/TikTok Story',
    type: 'video',
    isVideo: true,
    durationSec: 10,
    width: 1080,
    height: 1920,
    layout: 'video-9x16',
    pal: PALETTES.burgundyGold,
    kicker: 'SUNDAY MESSAGE CLIP',
    headline: 'Walking in\nUnshakable Hope',
    subhead: '“Peace I leave with you; my peace I give to you.” — John 14:27',
    bullets: ['Sunday Worship at 10:00 AM', 'Grace Community Church', 'Watch Full Sermon Online'],
    cta: 'Join Us Sunday',
    footer: 'GRACE FELLOWSHIP',
    tags: ['video', 'church', 'sermon', 'clip', 'ministry', 'reel', '9:16'],
  },
  {
    id: 'gw-v2-video-client-testimonial',
    title: 'Client Video Testimonial Card',
    category: 'Presentation Slide',
    type: 'video',
    isVideo: true,
    durationSec: 8,
    width: 1920,
    height: 1080,
    layout: 'video-16x9',
    pal: PALETTES.emeraldCream,
    kicker: 'CLIENT STORY',
    headline: '“Our team closed\n2× faster.”',
    subhead: 'Switching our workflow saved 12 hours every single week.',
    bullets: ['★★★★★ Verified Review', 'Elena Carter · Operations Lead', 'Northstar Advisory Group'],
    cta: 'Read Case Study',
    footer: 'TRUSTED BY GROWING TEAMS',
    tags: ['video', 'testimonial', 'review', 'client', 'business', '16:9', 'motion'],
  },
  {
    id: 'gw-v2-video-flash-sale-reel',
    title: 'Flash Sale Short-Form Reel',
    category: 'Product Promo',
    type: 'video',
    isVideo: true,
    durationSec: 6,
    width: 1080,
    height: 1920,
    layout: 'video-9x16',
    pal: PALETTES.crimsonInk,
    kicker: '48-HOUR FLASH SALE',
    headline: 'Up to 40% Off\nEverything',
    subhead: 'Use code SAVE40 at checkout before midnight Sunday.',
    bullets: ['New Arrivals Included', 'Free Shipping Over $50', 'Ends Sunday 11:59 PM'],
    cta: 'Shop the Sale',
    footer: 'WWW.YOURSTORE.COM',
    tags: ['video', 'sale', 'promo', 'reel', 'tiktok', '9:16', 'motion'],
  },

  // ---------------------------------------------------------------------------
  // 2. 10 BURMESE (MYANMAR UNICODE) TEMPLATES
  // ---------------------------------------------------------------------------
  {
    id: 'gw-v2-myanmar-church-service',
    title: 'Burmese Church Service Announcement (တနင်္ဂနွေ ဝတ်ပြုကိုးကွယ်ခြင်း)',
    category: 'Flyer / Poster',
    isBurmese: true,
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal: PALETTES.navyGold,
    kicker: 'တနင်္ဂနွေ ဝတ်ပြုကိုးကွယ်ခြင်း',
    headline: 'ကျေးဇူးတော်\nဝတ်ပြုအစီအစဉ်',
    subhead: 'မိသားစုနှင့်အတူ ဘုရားသခင်အား ချီးမွမ်းကိုးကွယ်ရန် ဖိတ်ခေါ်အပ်ပါသည်။',
    bullets: ['နေ့ရက် — အပတ်စဉ် တနင်္ဂနွေနေ့', 'အချိန် — နံနက် ၁၀:၀၀ နာရီ', 'နေရာ — မြန်မာခရစ်ယာန်အသင်းတော် ခန်းမ'],
    cta: 'အားလုံးကို ကြိုဆိုပါသည်',
    footer: 'ဆက်သွယ်ရန် — 09-123-456-789 · Grace Myanmar Church',
    tags: ['burmese', 'myanmar', 'church', 'ministry', 'sunday', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-community-event',
    title: 'Burmese Community Event Flyer (မြန်မာအသိုင်းအဝိုင်း တွေ့ဆုံပွဲ)',
    category: 'Flyer / Poster',
    isBurmese: true,
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal: PALETTES.emeraldCream,
    kicker: 'မြန်မာအသိုင်းအဝိုင်း ဖိတ်ကြားလွှာ',
    headline: 'မိသားစု စုံညီ\nတွေ့ဆုံပွဲတော်',
    subhead: 'ရိုးရာအစားအစာများ၊ ယဉ်ကျေးမှုအစီအစဉ်များနှင့် မိတ်သဟာယဖွဲ့ခြင်း။',
    bullets: ['စနေနေ့ · နေ့လယ် ၁:၀၀ မှ ညနေ ၅:၀၀', 'ရိုးရာမုန့်များနှင့် လက်ဖက်ရည် ဧည့်ခံမည်', 'ကလေးများအတွက် ပျော်ပွဲရွှင်ပွဲ အစီအစဉ်'],
    cta: 'အခမဲ့ တက်ရောက်နိုင်ပါသည်',
    footer: 'Community Center Hall · မြန်မာမိသားစုများအသင်း',
    tags: ['burmese', 'myanmar', 'community', 'event', 'flyer', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-restaurant-menu',
    title: 'Burmese Restaurant Menu (မြန်မာ့ရိုးရာ စားသောက်ဆိုင် မီနူး)',
    category: 'Flyer / Poster',
    isBurmese: true,
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal: PALETTES.warmIvory,
    kicker: 'ရွှေမြန်မာ စားသောက်ဆိုင်',
    headline: 'မြန်မာ့ရိုးရာ\nအစားအစာ မီနူး',
    subhead: 'လတ်ဆတ်သော ဟင်းလျာများကို နေ့စဉ် ချက်ပြုတ်ရောင်းချပေးနေပါသည်။',
    bullets: ['မုန့်ဟင်းခါး အထူး — $10.50', 'လက်ဖက်သုပ် — $9.00', 'ရှမ်းခေါက်ဆွဲ — $11.50', 'အုန်းနို့ခေါက်ဆွဲ — $11.00', 'မြန်မာလက်ဖက်ရည် — $4.50'],
    cta: 'ဖုန်းဖြင့် မှာယူနိုင်ပါသည်',
    footer: 'နေ့စဉ် ဖွင့်ချိန် 10:00 AM – 9:00 PM · Golden Myanmar Kitchen',
    tags: ['burmese', 'myanmar', 'restaurant', 'menu', 'food', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-business-card',
    title: 'Burmese Business Card (စီးပွားရေး လိပ်စာကတ်)',
    category: 'Business Card',
    isBurmese: true,
    width: 1050,
    height: 600,
    layout: 'card-landscape',
    pal: PALETTES.navyGold,
    kicker: 'ရွှေလမ်း\nလုပ်ငန်းစု',
    headline: 'ဦးကျော်ဇင်ထွန်း',
    subhead: 'အုပ်ချုပ်မှုဒါရိုက်တာ · Managing Director',
    bullets: ['ဖုန်း — +1 (555) 234-8910', 'အီးမေးလ် — kyaw@shwelan.co', 'ဝက်ဘ်ဆိုဒ် — www.shwelan.co'],
    cta: '',
    footer: '',
    tags: ['burmese', 'myanmar', 'business card', 'contact', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-wedding-invite',
    title: 'Burmese Wedding Invitation (မင်္ဂလာဧည့်ခံပွဲ ဖိတ်ကြားလွှာ)',
    category: 'Invitation / Event Card',
    isBurmese: true,
    width: 1200,
    height: 1680,
    layout: 'poster',
    pal: PALETTES.burgundyGold,
    kicker: 'မင်္ဂလာဧည့်ခံပွဲ ဖိတ်ကြားလွှာ',
    headline: 'မောင်အောင်ခန့် နှင့်\nမသီရိမေ',
    subhead: 'နှစ်ဖက်မိဘများ၏ ခွင့်ပြုချက်ဖြင့် မင်္ဂလာဧည့်ခံပွဲသို့ ကြွရောက်ချီးမြှင့်ပါရန် ဖိတ်ကြားအပ်ပါသည်။',
    bullets: ['နေ့ရက် — ၂၀၂၆ ခုနှစ်၊ နိုဝင်ဘာလ ၁၄ ရက်', 'အချိန် — နံနက် ၁၀:၀၀ မှ နေ့လယ် ၁:၀၀', 'နေရာ — Grand Orchid Ballroom'],
    cta: 'မင်္ဂလာပွဲသို့ ကြွရောက်ပါရန်',
    footer: 'RSVP · 09-888-222-111',
    tags: ['burmese', 'myanmar', 'wedding', 'invitation', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-holiday-greeting',
    title: 'Burmese Holiday Greeting (နှစ်သစ်ကူး ဆုမွန်ကောင်း)',
    category: 'Instagram Post',
    isBurmese: true,
    width: 1080,
    height: 1080,
    layout: 'quote',
    pal: PALETTES.coralSunset,
    kicker: 'မင်္ဂလာနှစ်သစ်ကူး',
    headline: 'နှစ်သစ်တွင် စိတ်၏ချမ်းသာခြင်း၊ ကိုယ်၏ကျန်းမာခြင်းနှင့် ပြည့်စုံပါစေ။',
    subhead: 'Wishing You Peace, Joy & Prosperity',
    bullets: [],
    cta: '',
    footer: 'မေတ္တာဖြင့် ဆုတောင်းပေးအပ်ပါသည်',
    tags: ['burmese', 'myanmar', 'holiday', 'greeting', 'new year', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-social-quote',
    title: 'Burmese Social Quote Card (နေ့စဉ် အားပေးစကား)',
    category: 'Quote Card',
    isBurmese: true,
    width: 1080,
    height: 1080,
    layout: 'quote',
    pal: PALETTES.forestGold,
    kicker: 'နေ့စဉ် အားပေးစကား',
    headline: 'ကြိုးစားမှုတိုင်းသည် အနာဂတ်အတွက် အကောင်းဆုံး အုတ်မြစ်ဖြစ်သည်။',
    subhead: 'Every step forward builds your future.',
    bullets: [],
    cta: '',
    footer: '@MYANMARINSPIRATION',
    tags: ['burmese', 'myanmar', 'quote', 'inspiration', 'social', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-shop-promo',
    title: 'Burmese Small Shop Promo (အထူးလျှော့ဈေး ပရိုမိုးရှင်း)',
    category: 'Product Promo',
    isBurmese: true,
    width: 1080,
    height: 1080,
    layout: 'poster',
    pal: PALETTES.crimsonInk,
    kicker: 'အထူးလျှော့ဈေး ပွဲတော်',
    headline: '၃၀% အထိ\nလျှော့ဈေး',
    subhead: 'အရည်အသွေးကောင်း ပစ္စည်းသစ်များကို ဈေးနှုန်းချိုသာစွာဖြင့် ဝယ်ယူနိုင်ပါပြီ။',
    bullets: ['ပစ္စည်းသစ်များ ရောက်ရှိနေပါပြီ', 'အိမ်အရောက် ပို့ဆောင်ပေးသည်'],
    cta: 'ယခုပဲ မှာယူလိုက်ပါ',
    footer: 'ဖုန်း — 09-444-555-666 · နေ့စဉ် ဖွင့်လှစ်သည်',
    tags: ['burmese', 'myanmar', 'shop', 'promo', 'sale', 'discount', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-youth-gathering',
    title: 'Burmese Youth Gathering Poster (လူငယ်မိတ်သဟာယ စုဝေးပွဲ)',
    category: 'Flyer / Poster',
    isBurmese: true,
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal: PALETTES.royalPlum,
    kicker: 'လူငယ်မိတ်သဟာယ အစီအစဉ်',
    headline: 'လူငယ်များ\nစုဝေးပွဲည',
    subhead: 'ဂီတ၊ ဂိမ်းအစီအစဉ်များနှင့် အတူတကွ ခွန်အားယူကြစို့။',
    bullets: ['သောကြာနေ့ ညနေ ၆:၃၀ နာရီ', 'Live Acoustic Worship & Games', 'အစားအသောက်နှင့် မုန့်များ စီစဉ်ထားသည်'],
    cta: 'သူငယ်ချင်းများကို ခေါ်ခဲ့ပါ',
    footer: 'Youth Fellowship Hall · Myanmar Youth Network',
    tags: ['burmese', 'myanmar', 'youth', 'gathering', 'poster', 'church', 'unicode', 'မြန်မာ'],
  },
  {
    id: 'gw-v2-myanmar-thank-you',
    title: 'Burmese Thank-You Card (ကျေးဇူးတင်လွှာ)',
    category: 'Invitation / Event Card',
    isBurmese: true,
    width: 1200,
    height: 840,
    layout: 'card-landscape',
    pal: PALETTES.sageSand,
    kicker: 'ကျေးဇူး\nတင်လွှာ',
    headline: 'အထူးကျေးဇူးတင်ရှိပါသည်',
    subhead: 'Thank You for Your Kind Support',
    bullets: ['လူကြီးမင်း၏ အားပေးကူညီမှုအတွက်', 'ရင်တွင်းမှ လှိုက်လှဲစွာ ကျေးဇူးတင်အပ်ပါသည်။', 'မေတ္တာဖြင့် — ကျွန်ုပ်တို့မိသားစု'],
    cta: '',
    footer: '',
    tags: ['burmese', 'myanmar', 'thank you', 'card', 'gratitude', 'unicode', 'မြန်မာ'],
  },

  // ---------------------------------------------------------------------------
  // 3. 20 MORTGAGE TEMPLATES
  // ---------------------------------------------------------------------------
  ...[
    ['gw-v2-mortgage-card-navy', 'Mortgage Loan Officer Business Card (Navy)', PALETTES.navyGold, 'NMLS #248190', 'David Morales', 'Senior Mortgage Loan Officer', ['Direct: (555) 310-4821', 'david@harborhomeloans.com', 'Conventional · FHA · VA · Jumbo']],
    ['gw-v2-mortgage-card-emerald', 'Home Lending Advisor Business Card', PALETTES.emeraldCream, 'HOME LENDING', 'Rachel Lin', 'Certified Mortgage Advisor', ['Cell: (555) 482-9910', 'rachel@crestviewlending.com', 'Fast 14-Day Pre-Approvals']],
    ['gw-v2-mortgage-card-slate', 'Mortgage Broker Executive Card', PALETTES.slateCobalt, 'APEX MORTGAGE', 'Marcus Bennett', 'Principal Mortgage Broker', ['Office: (555) 890-1122', 'marcus@apexmortgages.co', 'NMLS #198432 · Licensed in 12 States']],
    ['gw-v2-mortgage-card-ivory', 'Refinance Specialist Business Card', PALETTES.warmIvory, 'KEYSTONE LOANS', 'Hannah Brooks', 'Mortgage & Refinance Specialist', ['Phone: (555) 741-2090', 'hannah@keystoneloans.com', 'Free Rate & Equity Review']],
  ].map(([id, title, pal, kicker, headline, subhead, bullets]) => ({
    id,
    title,
    category: 'Business Card',
    width: 1050,
    height: 600,
    layout: 'card-landscape',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    tags: ['mortgage', 'loan officer', 'business card', 'finance', 'home loan', 'lending'],
  })),
  ...[
    ['gw-v2-mortgage-rates-weekly', 'Weekly Mortgage Rate Sheet Flyer', PALETTES.navyGold, 'WEEKLY RATE SHEET', 'Today’s Home\nLoan Rates', 'Lock in competitive rates with transparent closing costs.', ['30-Year Fixed Conventional — 6.125% (6.24% APR)', '15-Year Fixed Conventional — 5.490% (5.62% APR)', '30-Year FHA Home Loan — 5.750% (6.31% APR)', '30-Year VA Zero Down — 5.625% (5.88% APR)'], 'Request Custom Quote', 'Rates subject to credit approval · Equal Housing Lender'],
    ['gw-v2-mortgage-rates-fha-va', 'FHA & VA Low-Down Rate Flyer', PALETTES.crispBlue, 'LOW DOWN PAYMENT', 'Buy Sooner With\n3%–3.5% Down', 'Flexible mortgage programs designed for today’s buyers.', ['FHA Loans from 3.5% Down Payment', 'VA Loans with 0% Down for Veterans', 'Down Payment Assistance Available', 'Same-Day Pre-Approval Letters'], 'Check Your Eligibility', 'NMLS #248190 · Harbor Home Lending'],
    ['gw-v2-mortgage-rates-refi', 'Cash-Out Refinance Rate Sheet', PALETTES.emeraldCream, 'EQUITY & REFINANCE', 'Unlock Your\nHome Equity', 'Lower your monthly payment or fund renovations with confidence.', ['Consolidate High-Interest Debt', 'Shorten Your Loan Term to 15 Years', 'No-Obligation Break-Even Analysis', 'Streamlined Online Closing'], 'Get Free Savings Estimate', 'Equal Housing Opportunity · Licensed Lender'],
    ['gw-v2-mortgage-rates-jumbo', 'Jumbo & Luxury Loan Rate Flyer', PALETTES.slateCobalt, 'PRIVATE WEALTH LENDING', 'Jumbo Mortgage\nSolutions', 'Tailored financing up to $3M for primary and second homes.', ['Loan Amounts $766,550 to $3,000,000', 'Fixed & Adjustable 7/6 ARM Options', 'Dedicated Underwriting Concierge', 'Fast 21-Day Contract Closing'], 'Schedule Rate Consultation', 'Summit Private Mortgage Group'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Flyer / Poster',
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['mortgage', 'rate sheet', 'flyer', 'loan', 'finance', 'refinance'],
  })),
  ...[
    ['gw-v2-mortgage-checklist-first-time', 'First-Time Homebuyer Checklist', PALETTES.crispBlue, 'HOMEBUYER GUIDE', 'First-Time Buyer\nChecklist', 'Five simple steps to get mortgage-ready before touring homes.', ['1. Check credit score & pay down cards', '2. Gather 2 years of W-2s & tax returns', '3. Save for down payment & closing costs', '4. Get pre-approved before making offers', '5. Avoid new loans until closing day'], 'Download Full Guide', 'Ask Your Loan Officer for a Free Readiness Review'],
    ['gw-v2-mortgage-checklist-docs', 'Mortgage Document Prep Checklist', PALETTES.sageSand, 'LOAN APPLICATION PREP', 'Documents Needed\nfor Approval', 'Keep these files handy for a smooth, stress-free underwriting.', ['Last 30 days of pay stubs', '2 months of bank & asset statements', 'Government-issued photo ID', '2 years of W-2s or 1099 returns', 'Current mortgage or rental history'], 'Start Application Online', 'Fast Digital Upload · Secure Portal'],
    ['gw-v2-mortgage-checklist-closing', 'Closing Day Readiness Checklist', PALETTES.warmIvory, 'CLOSING WEEK', '5 Things to Bring\nto Closing Day', 'Everything you need to collect your keys on time.', ['Valid photo ID for all borrowers', 'Verified wire transfer or cashier’s check', 'Final Closing Disclosure (CD) copy', 'Proof of homeowner’s insurance policy', 'Your smile for key-day photos!'], 'Questions? Call Anytime', 'Crestview Home Lending Team'],
    ['gw-v2-mortgage-checklist-credit', 'Mortgage Credit Boost Checklist', PALETTES.emeraldCream, 'CREDIT READINESS', 'Boost Your Score\nBefore Applying', 'Small credit habits that can save thousands over your loan.', ['Keep card balances under 30% limit', 'Pay every bill on time — set autopay', 'Do not close old credit accounts', 'Dispute inaccurate report items early', 'Pause car or furniture financing'], 'Free Credit Review', 'Equal Housing Lender · NMLS #198432'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Infographic',
    width: 1080,
    height: 1350,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['mortgage', 'checklist', 'homebuyer', 'first-time buyer', 'infographic', 'finance'],
  })),
  ...[
    ['gw-v2-mortgage-preapproval-ig1', 'Get Pre-Approved Today Social Post', PALETTES.navyGold, 'READY TO BUY?', 'Get Pre-Approved\nin 24 Hours', 'Stand out to sellers with a verified pre-approval letter in hand.', ['Soft credit pull to explore options', 'Know your exact monthly budget'], 'Apply in 5 Minutes', 'Link in Bio · Equal Housing Lender'],
    ['gw-v2-mortgage-preapproval-ig2', 'Rent vs Buy Mortgage Social Post', PALETTES.crispBlue, 'SMART HOMEOWNERSHIP', 'Stop Paying Your\nLandlord’s Equity', 'You may need less down than you think to own your first home.', ['Programs starting at 3% down', 'Lock in predictable monthly payments'], 'Run Your Numbers', 'DM “HOME” for a Free Breakdown'],
    ['gw-v2-mortgage-preapproval-ig3', 'Myth vs Fact Pre-Approval Post', PALETTES.emeraldCream, 'MORTGAGE MYTH BUSTER', 'You Don’t Need\n20% Down to Buy', 'Explore FHA, VA, and conventional low-down options built for you.', ['Conventional 3% down available', 'Gift funds & grants accepted'], 'See What You Qualify For', 'Free 15-Minute Discovery Call'],
    ['gw-v2-mortgage-preapproval-ig4', 'Rate Drop Alert Mortgage Post', PALETTES.slateCobalt, 'MARKET UPDATE', 'Mortgage Rates\nJust Shifted', 'See how a lower rate changes your purchasing power this month.', ['Compare 30-yr, 15-yr & ARM options', 'Free refinance savings check'], 'Check Today’s Rates', 'Harbor Home Lending · NMLS #248190'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Instagram Post',
    width: 1080,
    height: 1080,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['mortgage', 'pre-approval', 'instagram', 'social', 'home loan', 'finance'],
  })),
  ...[
    ['gw-v2-mortgage-closing-congrats1', 'Closing Day Congratulations Card (Gold)', PALETTES.navyGold, 'CONGRATULATIONS!', 'Welcome to Your\nNew Home', 'It was an honor guiding your mortgage from pre-approval to keys!', ['Closed On Time · Smooth & Stress-Free', 'Wishing you years of joy in your new home.'], 'Happy Closing Day!', 'Funded by Harbor Home Lending'],
    ['gw-v2-mortgage-closing-congrats2', 'Clear to Close Celebration Card', PALETTES.emeraldCream, 'OFFICIALLY CLOSED', 'Keys in Hand,\nDreams Realized', 'Congratulations to the newest homeowners on the block!', ['Thank you for trusting our lending team', 'We are always here whenever you need us.'], 'Welcome Home!', 'Crestview Mortgage Advisors'],
    ['gw-v2-mortgage-closing-congrats3', 'Home Sweet Home Closing Card', PALETTES.warmIvory, 'CLOSING CELEBRATION', 'Home Sweet\nNew Home', 'Warmest wishes as you unpack and make unforgettable memories.', ['Thank you for choosing us as your lender', 'Referrals are the highest compliment!'], 'Cheers to New Beginnings', 'Keystone Home Loans'],
    ['gw-v2-mortgage-closing-congrats4', 'Mortgage Funded Thank-You Card', PALETTES.coralSunset, 'LOAN FUNDED', 'You Did It!\nHappy Closing Day', 'From first phone call to final signature — congratulations!', ['May every room be filled with laughter', 'Reach out anytime for annual equity reviews.'], 'Congratulations!', 'Apex Mortgage Team'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Invitation / Event Card',
    width: 1080,
    height: 1080,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['mortgage', 'closing', 'congratulations', 'homeowner', 'card'],
  })),

  // ---------------------------------------------------------------------------
  // 4. 20 REAL ESTATE TEMPLATES
  // ---------------------------------------------------------------------------
  ...[
    ['gw-v2-re-just-listed-flyer', 'Just Listed Luxury Property Flyer', PALETTES.navyGold, 'JUST LISTED', '4820 Highland\nCrest Drive', 'Offered at $749,000 · Move-In Ready Architectural Gem', ['4 Bedrooms · 3.5 Bathrooms · 3,120 Sq Ft', 'Gourmet Quartz Kitchen & Walk-In Pantry', 'Resort Backyard with Covered Patio', 'Award-Winning School District'], 'Schedule a Private Showing', 'Listed by Elena Vance · Summit Realty · (555) 209-4410'],
    ['gw-v2-re-just-listed-ig1', 'Just Listed Modern Home IG Post', PALETTES.slateCobalt, 'NEW ON MARKET', 'Just Listed in\nOakwood Hills', '$595,000 · 3 Bed · 2.5 Bath · Renovated Throughout', ['Bright open-concept living room', 'Private fenced yard & 2-car garage'], 'DM for Full Tour', 'Summit Realty Group · DRE #0214889'],
    ['gw-v2-re-just-listed-ig2', 'Just Listed Condo Social Post', PALETTES.crispBlue, 'JUST LISTED', 'Downtown Loft\nWith Skyline View', '$465,000 · 2 Bed · 2 Bath · Concierge Building', ['Floor-to-ceiling windows', 'Rooftop terrace & fitness studio'], 'Book Viewing Today', 'Metro Living Realty'],
    ['gw-v2-re-just-listed-flyer2', 'Just Listed Family Home Flyer', PALETTES.emeraldCream, 'NEW LISTING', '114 Maple Grove\nCourt', 'Offered at $525,000 · Quiet Cul-de-Sac Neighborhood', ['4 Beds · 2.5 Baths · 2,450 Sq Ft', 'Newly Remodeled Kitchen & Flooring', 'Minutes from Parks, Dining & Transit'], 'Call for Details Today', 'Jordan Reyes · Evergreen Properties'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: id.includes('flyer') ? 'Flyer / Poster' : 'Instagram Post',
    width: id.includes('flyer') ? 1240 : 1080,
    height: id.includes('flyer') ? 1754 : 1080,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['real estate', 'just listed', 'realtor', 'property', 'housing'],
  })),
  ...[
    ['gw-v2-re-open-house-flyer1', 'Open House Weekend Flyer (Gold)', PALETTES.warmIvory, 'OPEN HOUSE THIS WEEKEND', 'Tour Your Next\nDream Home', 'Saturday & Sunday · 1:00 PM – 4:00 PM · 908 Cedar Lane', ['3 Beds · 2.5 Baths · 2,380 Sq Ft', 'Offered at $615,000', 'Light Refreshments Provided', 'Hosted by Claire Bennett, Realtor®'], 'Stop By — No RSVP Needed', 'Call (555) 612-8834 for Directions'],
    ['gw-v2-re-open-house-flyer2', 'Modern Open House Invitation Flyer', PALETTES.navyGold, 'YOU ARE INVITED', 'Sunday Open\nHouse Showcase', 'Sunday 12:00 PM – 3:00 PM · 2210 Lakeview Blvd', ['5 Beds · 4 Baths · Panoramic Lake Views', 'Chef’s Kitchen & Home Theater', 'Offered at $980,000'], 'RSVP for Early Preview', 'Harborview Luxury Estates'],
    ['gw-v2-re-open-house-ig1', 'Open House Square Social Post', PALETTES.coralSunset, 'OPEN HOUSE', 'See This Beauty\nin Person!', 'Saturday 1–4 PM · 315 Willow Creek Rd · $549,000', ['Sunlit open floor plan', 'Freshly landscaped backyard'], 'Tap for Directions', 'Hosted by Evergreen Realty'],
    ['gw-v2-re-open-house-ig2', 'Twilight Open House IG Post', PALETTES.royalPlum, 'TWILIGHT TOUR', 'Evening Open\nHouse Event', 'Friday 5:00 PM – 7:30 PM · 770 Skyline Terrace', ['Experience sunset views from the deck', 'Wine & light bites hosted on site'], 'Join Us Friday', 'Prestige Property Advisors'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: id.includes('flyer') ? 'Flyer / Poster' : 'Instagram Post',
    width: id.includes('flyer') ? 1240 : 1080,
    height: id.includes('flyer') ? 1754 : 1080,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['real estate', 'open house', 'realtor', 'property', 'weekend'],
  })),
  ...[
    ['gw-v2-re-just-sold-ig1', 'Just Sold Over Asking IG Post', PALETTES.emeraldCream, 'JUST SOLD!', 'Sold in 6 Days\nOver Asking', 'Another happy seller! Thinking of making a move this season?', ['Multiple offers received in week one', 'Free home valuation in 24 hours'], 'What’s Your Home Worth?', 'Elena Vance · Summit Realty'],
    ['gw-v2-re-just-sold-ig2', 'Just Sold Record Price Post', PALETTES.navyGold, 'SOLD · RECORD PRICE', 'Another Home\nSuccessfully Closed', '814 Birchwood Ave · Sold for $692,000', ['Represented Seller · 103% of List Price', 'Ready to list? Let’s talk strategy.'], 'Book Seller Consult', 'Harborview Estates'],
    ['gw-v2-re-price-reduced-flyer', 'Price Reduced Property Flyer', PALETTES.crimsonInk, 'NEW IMPROVED PRICE', 'Price Reduced\nby $25,000!', 'Now Offered at $569,000 · 604 Pinehurst Way', ['4 Beds · 3 Baths · 2,610 Sq Ft', 'Motivated Seller · Quick Close Possible', 'New Roof & HVAC Installed 2025'], 'Schedule Your Tour Now', 'Contact Jordan Reyes · (555) 390-7712'],
    ['gw-v2-re-price-reduced-ig', 'Price Improvement Social Post', PALETTES.coralSunset, 'PRICE IMPROVEMENT', 'Incredible Value\nin Meadowbrook', 'Now $489,000 · Move-In Ready 3 Bed / 2 Bath', ['Updated kitchen & hardwood floors', 'Seller offering closing credit'], 'Message for Details', 'Evergreen Properties'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: id.includes('flyer') ? 'Flyer / Poster' : 'Instagram Post',
    width: id.includes('flyer') ? 1240 : 1080,
    height: id.includes('flyer') ? 1754 : 1080,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['real estate', 'just sold', 'price reduced', 'realtor', 'property'],
  })),
  ...[
    ['gw-v2-re-agent-card1', 'Real Estate Agent Business Card (Navy)', PALETTES.navyGold, 'SUMMIT REALTY', 'Elena Vance', 'Licensed Real Estate Advisor', ['Mobile: (555) 209-4410', 'elena@summitrealty.co', 'Luxury Residential & Relocation']],
    ['gw-v2-re-agent-card2', 'Realtor Business Card (Ivory Gold)', PALETTES.warmIvory, 'HARBORVIEW', 'Claire Bennett', 'Realtor® · Senior Listing Specialist', ['Cell: (555) 612-8834', 'claire@harborviewestates.com', 'DRE #0218940 · Top 1% Producer']],
    ['gw-v2-re-agent-card3', 'Commercial Real Estate Business Card', PALETTES.slateCobalt, 'METRO CRE', 'Daniel Park', 'Commercial Property Broker', ['Direct: (555) 844-1902', 'dpark@metrocregroup.com', 'Retail · Office · Multifamily']],
    ['gw-v2-re-agent-card4', 'Buyer Specialist Realtor Business Card', PALETTES.emeraldCream, 'EVERGREEN', 'Jordan Reyes', 'Buyer & First-Time Home Specialist', ['Phone: (555) 390-7712', 'jordan@evergreenhomes.co', 'www.evergreenhomes.co']],
  ].map(([id, title, pal, kicker, headline, subhead, bullets]) => ({
    id,
    title,
    category: 'Business Card',
    width: 1050,
    height: 600,
    layout: 'card-landscape',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    tags: ['real estate', 'realtor', 'agent', 'business card', 'broker'],
  })),
  ...[
    ['gw-v2-re-market-slide1', 'Real Estate Market Update Slide', 'Presentation Slide', 1920, 1080, 'slide-16x9', PALETTES.navyGold, 'Q4 HOUSING REPORT', 'Local Market\nUpdate 2026', 'Key inventory, median sale price, and buyer demand trends.', ['Median Sale Price: $618,500 (+4.2% YoY)', 'Average Days on Market: 21 Days', 'Active Listings Up 11% This Quarter'], 'Download Full Report', 'MARKET SNAPSHOT'],
    ['gw-v2-re-market-slide2', 'Seller Listing Strategy Slide', 'Presentation Slide', 1920, 1080, 'slide-16x9', PALETTES.crispBlue, 'LISTING PRESENTATION', 'How We Sell\nfor Top Dollar', 'Data-backed pricing, staging, and digital marketing launch.', ['Professional Staging & 4K Video Tour', 'Targeted Social & MLS Syndication', 'Weekly Showing & Feedback Reports'], 'Let’s Get Started', 'OUR 3-STEP PLAN'],
    ['gw-v2-re-brochure-cover1', 'Luxury Property Brochure Cover', 'Flyer / Poster', 1240, 1754, 'poster', PALETTES.slateCobalt, 'EXCLUSIVE PORTFOLIO', 'The Ridgeview\nEstate Collection', 'Architectural Residence · 5 Bed · 4.5 Bath · 4,400 Sq Ft', ['Panoramic Mountain & Valley Views', 'Infinity Pool & Outdoor Kitchen', 'Private 3-Car Collector Garage'], 'Private Tour by Appointment', 'Harborview Luxury Estates'],
    ['gw-v2-re-brochure-cover2', 'Coastal Home Brochure Cover', 'Flyer / Poster', 1240, 1754, 'poster', PALETTES.sageSand, 'FEATURED RESIDENCE', '184 Ocean Breeze\nVilla', 'Timeless Coastal Living Steps from the Shoreline', ['4 Bedrooms · 3.5 Baths · Sunlit Atrium', 'Custom White Oak Cabinetry', 'Offered at $1,250,000'], 'Explore Full Floorplan', 'Coastal Living Realty Group'],
  ].map(([id, title, category, width, height, layout, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category,
    width,
    height,
    layout,
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['real estate', 'market update', 'brochure', 'slide', 'property', 'realtor'],
  })),

  // ---------------------------------------------------------------------------
  // 5. 20 CHURCH & MINISTRY TEMPLATES
  // ---------------------------------------------------------------------------
  ...[
    ['gw-v2-church-sunday-ig1', 'Sunday Service Announcement Post', 'Instagram Post', 1080, 1080, PALETTES.navyGold, 'SUNDAY WORSHIP', 'Join Us This\nSunday Morning', 'Come experience uplifting worship, community, and a practical message.', ['Services at 9:00 AM & 11:00 AM', 'Kids Ministry & Coffee Bar Open'], 'Plan Your Visit', 'Grace Community Church · 420 Hope Ave'],
    ['gw-v2-church-sunday-ig2', 'Welcome Home Sunday IG Post', 'Instagram Post', 1080, 1080, PALETTES.warmIvory, 'YOU BELONG HERE', 'Sunday Service\nat 10:00 AM', 'Bring a friend or family member — there is a seat saved for you.', ['Live Worship & Biblical Teaching', 'Livestream Available Online'], 'See You Sunday', 'New Life Fellowship'],
    ['gw-v2-church-sunday-flyer1', 'Sunday Worship Invitation Flyer', 'Flyer / Poster', 1240, 1754, PALETTES.burgundyGold, 'SUNDAY GATHERING', 'A Place of Hope,\nGrace & Peace', 'Discover meaningful faith and authentic friendships every Sunday.', ['9:30 AM — Sunday School & Prayer', '10:30 AM — Main Worship Service', 'Nursery & Youth Classes Provided', 'Fellowship Lunch Every First Sunday'], 'All Are Welcome', '1280 Oak Street · www.gracefellowship.org'],
    ['gw-v2-church-sunday-flyer2', 'New Sermon Series Flyer', 'Flyer / Poster', 1240, 1754, PALETTES.slateCobalt, 'NEW MESSAGE SERIES', 'Unshakable\nFaith', 'A 4-week journey through the Book of James starting this Sunday.', ['Week 1: Joy in Every Season', 'Week 2: Faith That Moves', 'Week 3: Wisdom for Today', 'Week 4: Living With Purpose'], 'Invite a Friend', 'Sundays at 10:00 AM · Citylight Church'],
  ].map(([id, title, category, width, height, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category,
    width,
    height,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['church', 'ministry', 'sunday service', 'worship', 'faith'],
  })),
  ...[
    ['gw-v2-church-youth-night1', 'Youth Night Poster (Vibrant Plum)', PALETTES.royalPlum, 'FRIDAY YOUTH NIGHT', 'Ignite Youth\nLive!', 'High-energy worship, games, pizza, and real conversations.', ['Fridays · 6:30 PM – 8:30 PM', 'Middle & High School Students', 'Free Pizza & Giveaways'], 'Bring Your Friends', 'Student Center · Citylight Youth'],
    ['gw-v2-church-youth-night2', 'Youth Camp & Retreat Flyer', PALETTES.midnightCyan, 'SUMMER YOUTH CAMP', 'NextGen Retreat\n2026', 'Three unforgettable days of worship, outdoor adventure, and friendship.', ['July 17–19 · Pinecrest Camp', 'Grades 6–12 · Scholarships Available', 'Registration Closes June 30'], 'Register Today', 'Ask Youth Pastor for Details'],
    ['gw-v2-church-youth-night3', 'Youth Game & Worship Night', PALETTES.coralSunset, 'STUDENT MINISTRY', 'Glow Night &\nAcoustic Set', 'An unforgettable Friday evening built just for students.', ['Doors Open 6:00 PM', 'Team Games + Acoustic Worship', 'Free Snacks & Photo Booth'], 'RSVP Free', 'Grace Youth · Room 204'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Flyer / Poster',
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['church', 'youth night', 'ministry', 'poster', 'students'],
  })),
  ...[
    ['gw-v2-church-bible-study1', 'Midweek Bible Study Flyer', 'Flyer / Poster', 1240, 1754, PALETTES.sageSand, 'MIDWEEK GATHERING', 'Wednesday Night\nBible Study', 'Grow deeper in Scripture together in a welcoming small-group setting.', ['Every Wednesday · 7:00 PM', 'Currently Studying: Gospel of John', 'Childcare & Light Coffee Provided'], 'Join a Group', 'Fellowship Hall · Grace Church'],
    ['gw-v2-church-bible-study2', 'Women’s Bible Study Social Post', 'Instagram Post', 1080, 1080, PALETTES.warmIvory, 'WOMEN’S MINISTRY', 'Morning Coffee &\nScripture Study', 'Connect, pray, and encourage one another every Thursday morning.', ['Thursdays · 9:30 AM – 11:00 AM', 'Study guides provided at the door'], 'Sign Up Today', 'Room 102 · New Life Church'],
    ['gw-v2-church-bible-study3', 'Men’s Breakfast & Bible Study', 'Instagram Post', 1080, 1080, PALETTES.navyGold, 'MEN’S FELLOWSHIP', 'Saturday Men’s\nBreakfast Study', 'Good coffee, hearty breakfast, and brotherhood in the Word.', ['First Saturday · 8:00 AM', 'All men welcome — bring a friend'], 'RSVP Free', 'Church Cafe · Grace Fellowship'],
  ].map(([id, title, category, width, height, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category,
    width,
    height,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['church', 'bible study', 'ministry', 'small group', 'faith'],
  })),
  ...[
    ['gw-v2-church-worship-concert1', 'Night of Worship Concert Poster', PALETTES.midnightCyan, 'LIVE WORSHIP EVENT', 'Night of\nWorship & Praise', 'An evening dedicated to lifting our voices in unity and gratitude.', ['Saturday · 7:00 PM · Main Sanctuary', 'Featuring Church Choir & Worship Band', 'Free Admission · Doors Open 6:30 PM'], 'Reserve Free Seats', 'Grace Community Church'],
    ['gw-v2-church-worship-concert2', 'Gospel Choir Concert Flyer', PALETTES.burgundyGold, 'SPECIAL CONCERT', 'Community Choir\nCelebration', 'Experience timeless hymns and uplifting gospel arrangements live.', ['Sunday Evening · 6:00 PM', '80-Voice Choir & Live Orchestra', 'Love Offering Supports Local Outreach'], 'Everyone Is Invited', 'First Baptist Auditorium'],
    ['gw-v2-church-worship-concert3', 'Acoustic Praise & Prayer Night', PALETTES.forestGold, 'PRAYER & WORSHIP', 'Evening of\nQuiet Praise', 'Slow down, breathe deeply, and spend an hour in acoustic worship.', ['First Friday · 7:00 PM', 'Sanctuary Candlelight Setting', 'Prayer Team Available Throughout'], 'Come As You Are', 'Citylight Fellowship'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Flyer / Poster',
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['church', 'worship', 'choir', 'concert', 'ministry', 'poster'],
  })),
  ...[
    ['gw-v2-church-easter-banner', 'Easter Sunday Celebration Banner', PALETTES.warmIvory, 'EASTER SUNDAY', 'He Is Risen — Celebrate With Us', 'Join our joyful Easter worship services at 8:30 AM & 10:30 AM · Kids Egg Hunt Included', 'Plan Your Easter Visit', 'Grace Community Church'],
    ['gw-v2-church-christmas-banner', 'Christmas Eve Candlelight Banner', PALETTES.burgundyGold, 'CHRISTMAS EVE', 'Candlelight Service of Hope', 'Carols, scripture, and warm cider · December 24 at 5:00 PM & 7:00 PM', 'Invite Family & Friends', 'All Are Welcome'],
    ['gw-v2-church-welcome-banner', 'Church Website & Welcome Banner', PALETTES.navyGold, 'WELCOME HOME', 'Loving God & Serving Our City', 'Sundays at 9:00 AM & 11:00 AM · Live In-Person & Online', 'Watch Live', '420 Hope Avenue'],
  ].map(([id, title, pal, kicker, headline, subhead, cta, footer]) => ({
    id,
    title,
    category: 'Banner / Header',
    width: 1920,
    height: 640,
    layout: 'banner',
    pal,
    kicker,
    headline,
    subhead,
    cta,
    footer,
    tags: ['church', 'easter', 'christmas', 'banner', 'header', 'ministry'],
  })),
  ...[
    ['gw-v2-church-outreach-flyer', 'Church Community Food Drive Flyer', 'Flyer / Poster', 1240, 1754, 'poster', PALETTES.emeraldCream, 'COMMUNITY OUTREACH', 'Love Our\nNeighbors Drive', 'Partner with us to provide groceries and essentials to local families.', ['Drop-off: Saturdays 9 AM – 1 PM', 'Non-perishable food & toiletries needed', 'Volunteer teams pack boxes at 1:30 PM'], 'Sign Up to Serve', 'Grace Outreach Center'],
    ['gw-v2-church-baptism-flyer', 'Water Baptism Sunday Flyer', 'Flyer / Poster', 1240, 1754, 'poster', PALETTES.crispBlue, 'NEXT STEPS', 'Baptism\nSunday', 'Ready to take the next step in your faith journey? Celebrate with us!', ['Last Sunday of the Month · 11:00 AM', 'Brief orientation class at 9:45 AM', 'Family & friends invited to cheer'], 'Register for Baptism', 'New Life Church'],
    ['gw-v2-church-quote-card1', 'Daily Scripture Quote Card (Gold)', 'Quote Card', 1080, 1080, 'quote', PALETTES.navyGold, 'SCRIPTURE OF THE DAY', '“The Lord is my shepherd; I shall not want.”', 'Psalm 23:1', [], '', 'GRACE COMMUNITY CHURCH'],
    ['gw-v2-church-quote-card2', 'Faith Encouragement Quote Card', 'Quote Card', 1080, 1080, 'quote', PALETTES.sageSand, 'DAILY ENCOURAGEMENT', '“Be strong and courageous. The Lord your God is with you wherever you go.”', 'Joshua 1:9', [], '', 'SHARE WITH A FRIEND'],
  ].map(([id, title, category, width, height, layout, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category,
    width,
    height,
    layout,
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['church', 'ministry', 'quote', 'scripture', 'event', 'faith'],
  })),

  // ---------------------------------------------------------------------------
  // 6. 20 GENERAL BUSINESS & COMMUNITY TEMPLATES
  // ---------------------------------------------------------------------------
  ...[
    ['gw-v2-biz-card-consulting1', 'Strategy Consulting Business Card', PALETTES.slateCobalt, 'NORTHSTAR', 'Maya Patel', 'Managing Strategy Consultant', ['Tel: (555) 901-3344', 'maya@northstaradvisory.co', 'Growth · Operations · Digital']],
    ['gw-v2-biz-card-consulting2', 'Financial Advisory Business Card', PALETTES.navyGold, 'MERIDIAN CPA', 'Robert Kim, CPA', 'Tax & Business Advisor', ['Office: (555) 722-6100', 'rkim@meridiancpa.com', 'Advisory · Tax Planning · Audit']],
    ['gw-v2-biz-card-consulting3', 'Creative Studio Business Card', PALETTES.warmIvory, 'ATELIER CO', 'Sofia Alvarez', 'Brand & Design Director', ['Mobile: (555) 418-2920', 'sofia@atelierdesign.co', 'Identity · Packaging · Web']],
    ['gw-v2-biz-card-consulting4', 'IT & Cloud Consulting Business Card', PALETTES.midnightCyan, 'CLOUDCRAFT', 'Noah Brooks', 'Principal Solutions Architect', ['Direct: (555) 603-8841', 'noah@cloudcraft.io', 'Cloud Security · Automation']],
  ].map(([id, title, pal, kicker, headline, subhead, bullets]) => ({
    id,
    title,
    category: 'Business Card',
    width: 1050,
    height: 600,
    layout: 'card-landscape',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    tags: ['business', 'consulting', 'business card', 'corporate', 'professional'],
  })),
  ...[
    ['gw-v2-biz-invoice-clean', 'Clean Service Invoice Template', PALETTES.crispBlue, 'INVOICE #2026-041', 'Studio Services\nInvoice', 'Billed To: Horizon Retail Co. · Due Within 14 Days', ['Brand Identity Package — $1,800.00', 'Social Media Kit (12 Assets) — $650.00', 'Print Collateral Formatting — $350.00', 'Subtotal: $2,800.00  |  Total Due: $2,800.00'], 'Pay Online or ACH Transfer', 'Thank you for your business · billing@yourstudio.com'],
    ['gw-v2-biz-invoice-consulting', 'Consulting Retainer Invoice', PALETTES.sageSand, 'INVOICE #INV-884', 'Monthly Advisory\nStatement', 'Client: Summit Logistics · Billing Period: October 2026', ['Executive Strategy Sessions (8 hrs) — $1,600.00', 'Quarterly KPI Dashboard Audit — $900.00', 'Team Workshop Facilitation — $750.00', 'Total Balance Due — $3,250.00'], 'Net 15 · Wire / Check', 'Northstar Advisory LLC · Tax ID 00-0000000'],
    ['gw-v2-biz-invoice-contractor', 'Freelance & Contractor Receipt', PALETTES.warmIvory, 'RECEIPT #4092', 'Project Payment\nReceipt', 'Paid in Full · Thank you for partnering with us!', ['Website Redesign Milestone 2 — $2,200.00', 'Performance & SEO Optimization — $450.00', 'Payment Method: Bank Transfer', 'Amount Paid: $2,650.00 (Balance $0.00)'], 'PAID IN FULL', 'Keep for your accounting records'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Flyer / Poster',
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['business', 'invoice', 'receipt', 'billing', 'freelance'],
  })),
  ...[
    ['gw-v2-biz-grand-opening1', 'Grand Opening Celebration Flyer', 'Flyer / Poster', 1240, 1754, PALETTES.coralSunset, 'YOU’RE INVITED', 'Grand Opening\nWeekend!', 'Celebrate our brand-new flagship storefront with live music & perks.', ['Saturday, Oct 18 · 10:00 AM – 6:00 PM', '25% Off Storewide Opening Day', 'Free Gift Bag for First 50 Guests', 'Local Coffee & Pastries Served'], 'Join the Celebration', '240 Main Street · Downtown Plaza'],
    ['gw-v2-biz-grand-opening2', 'Bakery & Shop Grand Opening Post', 'Product Promo', 1080, 1080, PALETTES.warmIvory, 'NOW OPEN', 'Grand Opening\nSpecial Offer', 'Freshly baked artisan goods and specialty espresso all weekend long.', ['Buy 1 Get 1 50% Off All Drinks', 'Ribbon Cutting at 10:00 AM'], 'Visit Us Today', '88 Market Street · Open Daily'],
    ['gw-v2-biz-grand-opening3', 'Salon & Spa Grand Opening Promo', 'Product Promo', 1080, 1080, PALETTES.royalPlum, 'GRAND OPENING', '20% Off Your\nFirst Visit', 'Experience modern haircare, facials, and relaxing studio treatments.', ['Complimentary consultation included', 'Book online in under 60 seconds'], 'Book Now', 'Lumina Beauty Studio · (555) 311-9040'],
  ].map(([id, title, category, width, height, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category,
    width,
    height,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['business', 'grand opening', 'promo', 'launch', 'local shop'],
  })),
  ...[
    ['gw-v2-biz-fitness-promo1', 'Fitness Gym Membership Promo', 'Product Promo', 1080, 1080, PALETTES.crimsonInk, 'TRANSFORM THIS SEASON', 'First Month\nOnly $29', 'Unlimited strength training, HIIT classes, and recovery lounge access.', ['Zero enrollment fee this week', 'Free 1-on-1 trainer assessment'], 'Claim Your Pass', 'IronPeak Fitness · Open 5 AM – 11 PM'],
    ['gw-v2-biz-fitness-promo2', 'Yoga & Wellness Studio Post', 'Instagram Post', 1080, 1080, PALETTES.emeraldCream, 'MIND & BODY', '7-Day Unlimited\nYoga Pass', 'Restore balance with morning flow, breathwork, and restorative classes.', ['Beginner-friendly daily schedule', 'Mats & towels included free'], 'Start Your 7 Days', 'Solstice Wellness Studio'],
  ].map(([id, title, category, width, height, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category,
    width,
    height,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['fitness', 'gym', 'wellness', 'promo', 'health'],
  })),
  ...[
    ['gw-v2-biz-cafe-menu1', 'Artisan Coffee Shop Menu', PALETTES.warmIvory, 'ROASTED IN-HOUSE', 'Morning Cafe\n& Espresso Menu', 'Small-batch single-origin beans & house-made seasonal syrups.', ['Honey Oat Latte — $5.75', 'Classic Cappuccino — $4.75', 'Matcha Cream Cold Brew — $6.00', 'Almond Croissant — $4.50', 'Avocado Sourdough Toast — $9.50'], 'Order Ahead at Counter', 'Open Daily 6:30 AM – 5:00 PM · Hearth Cafe'],
    ['gw-v2-biz-cafe-menu2', 'Bistro Brunch & Tea Menu', PALETTES.sageSand, 'WEEKEND BRUNCH', 'Garden Bistro\nSignature Menu', 'Locally sourced ingredients served fresh every Saturday & Sunday.', ['Brioche French Toast — $13.50', 'Smoked Salmon Benedict — $15.00', 'Seasonal Harvest Bowl — $12.50', 'Artisan Loose-Leaf Tea Pot — $5.00'], 'Reservations Welcome', 'Sat & Sun 8:00 AM – 2:30 PM · Olive & Thyme'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Flyer / Poster',
    width: 1240,
    height: 1754,
    layout: 'poster',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['cafe', 'menu', 'coffee', 'restaurant', 'bistro'],
  })),
  ...[
    ['gw-v2-biz-workshop-slide1', 'Workshop & Training Title Slide', PALETTES.crispBlue, 'HANDS-ON WORKSHOP', 'Design Systems\nin Practice', 'A practical half-day training for product & marketing teams.', ['Module 1: Tokens & Brand Foundations', 'Module 2: Reusable Template Grids', 'Module 3: Live Team Critique'], 'Let’s Begin', 'WORKSHOP AGENDA'],
    ['gw-v2-biz-workshop-slide2', 'Community Leadership Training Slide', PALETTES.forestGold, 'LEADERSHIP SEMINAR', 'Building High-Trust\nCommunities', 'Actionable frameworks for volunteers, organizers, and team leads.', ['Clear Vision & Shared Values', 'Sustainable Volunteer Rhythms', 'Measuring Real Impact'], 'Session 01', 'KEY TAKEAWAYS'],
  ].map(([id, title, pal, kicker, headline, subhead, bullets, cta, footer]) => ({
    id,
    title,
    category: 'Presentation Slide',
    width: 1920,
    height: 1080,
    layout: 'slide-16x9',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    cta,
    footer,
    tags: ['workshop', 'training', 'presentation', 'slide', 'business', 'community'],
  })),
  ...[
    ['gw-v2-biz-certificate-achievement', 'Certificate of Achievement', PALETTES.navyGold, 'CERTIFICATE OF\nACHIEVEMENT', 'Alexandria Chen', 'Presented in recognition of outstanding completion of the Leadership Program.', ['Awarded: December 2026', 'Director Signature: _______________', 'Gleedwave Community Academy']],
    ['gw-v2-biz-certificate-appreciation', 'Volunteer Appreciation Certificate', PALETTES.emeraldCream, 'CERTIFICATE OF\nAPPRECIATION', 'Michael Torres', 'With sincere gratitude for your dedicated service to our community.', ['2026 Community Impact Award', 'Presented by: Community Board', 'Thank you for making a difference!']],
  ].map(([id, title, pal, kicker, headline, subhead, bullets]) => ({
    id,
    title,
    category: 'Invitation / Event Card',
    width: 1600,
    height: 1120,
    layout: 'card-landscape',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    tags: ['certificate', 'award', 'achievement', 'appreciation', 'community'],
  })),
  ...[
    ['gw-v2-biz-thank-you-client', 'Client Appreciation Thank-You Card', PALETTES.warmIvory, 'THANK\nYOU', 'We Appreciate\nYour Trust', 'Thank you for supporting our small business!', ['Your order means the world to our team.', 'Enjoy 15% off your next visit: THANKS15', 'www.yourbusiness.com']],
    ['gw-v2-biz-thank-you-community', 'Community Donor Thank-You Card', PALETTES.sageSand, 'WITH\nGRATITUDE', 'Thank You for\nYour Generosity', 'Every contribution strengthens our neighborhood.', ['Together we served 450+ local families', 'With heartfelt thanks from our volunteers', 'Community Impact Fund · 2026']],
  ].map(([id, title, pal, kicker, headline, subhead, bullets]) => ({
    id,
    title,
    category: 'Invitation / Event Card',
    width: 1200,
    height: 840,
    layout: 'card-landscape',
    pal,
    kicker,
    headline,
    subhead,
    bullets,
    tags: ['thank you', 'card', 'client', 'community', 'gratitude'],
  })),
];

if (SPECS.length !== 100) {
  throw new Error(`Expected exactly 100 template specs, got ${SPECS.length}`);
}

async function main() {
  console.log(`Generating ${SPECS.length} new templates...`);

  // Fetch live R2 index so we merge cleanly without dropping any existing entries
  const res = await fetch(`${PUBLIC_BASE}/templates-index.json`, {
    headers: { 'cache-control': 'no-cache' },
  });
  if (!res.ok) throw new Error(`Failed to fetch live templates-index.json: HTTP ${res.status}`);
  const liveRaw = await res.json();
  const liveEntries = Array.isArray(liveRaw) ? liveRaw : (liveRaw.templates ?? liveRaw.items ?? []);
  console.log(`Loaded ${liveEntries.length} existing templates from live R2.`);

  const existingIds = new Set(liveEntries.map((e) => String(e.id).toLowerCase()));
  const newEntries = [];

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'items'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'thumbs'), { recursive: true });

  for (const spec of SPECS) {
    const page = buildLayoutPage(spec);
    const doc = {
      schemaVersion: 2,
      templateId: spec.id,
      templateCategory: spec.category,
      templateMediaType: spec.type === 'video' ? 'video' : 'static',
      activePageId: page.id,
      pages: [page],
    };

    const itemPayload = {
      id: spec.id,
      title: spec.title,
      category: spec.category,
      width: spec.width,
      height: spec.height,
      source: 'Gleedwave',
      document: doc,
    };

    const thumbSvg = renderThumbSvg(page, FONT_META, 420);
    const aspect = aspectLabel(spec.width, spec.height);

    fs.writeFileSync(
      path.join(OUT, 'items', `${spec.id}.json`),
      JSON.stringify(itemPayload),
      'utf8',
    );
    fs.writeFileSync(
      path.join(OUT, 'thumbs', `${spec.id}.svg`),
      thumbSvg,
      'utf8',
    );

    const entry = {
      id: spec.id,
      title: spec.title,
      category: spec.category,
      tags: Array.from(new Set([...(spec.tags ?? []), aspect.toLowerCase()])),
      type: spec.type === 'video' ? 'video' : 'static',
      ...(spec.type === 'video' ? { duration_sec: spec.durationSec ?? 8 } : {}),
      width: spec.width,
      height: spec.height,
      source: 'Gleedwave',
      file: `items/${spec.id}.json`,
      thumb: `thumbs/${spec.id}.svg`,
      accent: spec.pal.accent,
      bg: spec.pal.bgA,
      bgEnd: spec.pal.bgB,
      ink: spec.pal.fg,
      headline: spec.headline.replace(/\n/g, ' '),
      swatches: [spec.pal.accent, spec.pal.bgA, spec.pal.fg],
      pageCount: 1,
      aspectRatio: aspect,
      jsonUrl: `${PUBLIC_BASE}/items/${spec.id}.json`,
      thumbUrl: `${PUBLIC_BASE}/thumbs/${spec.id}.svg`,
      license: 'CC0/Original',
    };

    newEntries.push(entry);
  }

  // Merge: place new entries first or deduplicate by id (replace if re-running same gw-v2-* ids)
  const newIdSet = new Set(newEntries.map((e) => e.id.toLowerCase()));
  const keptLive = liveEntries.filter((e) => !newIdSet.has(String(e.id).toLowerCase()));
  const merged = [...newEntries, ...keptLive];

  fs.writeFileSync(
    path.join(OUT, 'templates-index.json'),
    JSON.stringify(merged),
    'utf8',
  );

  // Summary breakdown
  const byType = { static: 0, video: 0 };
  const byCat = {};
  for (const e of newEntries) {
    byType[e.type] = (byType[e.type] || 0) + 1;
    byCat[e.category] = (byCat[e.category] || 0) + 1;
  }
  const overlapping = newEntries.filter((e) => existingIds.has(e.id.toLowerCase())).length;

  console.log(`Staged ${newEntries.length} new templates (${overlapping} replaced) in ${path.relative(ROOT, OUT)}/`);
  console.log('New by type:', byType);
  console.log('New by category:', byCat);
  console.log(`Merged catalog total: ${merged.length} templates (was ${liveEntries.length}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
