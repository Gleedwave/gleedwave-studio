#!/usr/bin/env node
/**
 * Converts open-source MIT templates from Canvix, OpenTempl, and OpenDesign
 * (Fabric.js JSON) into Gleedwave Canvas JSON format (schemaVersion: 2), with
 * lightweight thumbnails, category thumbnail packs, and bundled local image assets.
 *
 * Usage:
 *   node scripts/convert-templates.mjs                        # Convert all Canvix + OpenTempl
 *   node scripts/convert-templates.mjs --source <path>        # Incrementally merge a source repo (e.g. ~/_tmp_sources/opendesign)
 *   node scripts/convert-templates.mjs --curated              # Small ~28-template sample
 *   node scripts/convert-templates.mjs --no-bundle-images     # Use placeholder slots instead of copying image assets
 *   node scripts/convert-templates.mjs --overwrite            # Allow --source merge to replace existing IDs
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_CANVIX_DIR = path.join(ROOT, '_tmp_sources/canvix');
const DEFAULT_OPENTEMPL_DIR = path.join(ROOT, '_tmp_sources/opentempl');
const OUT_DIR = path.join(ROOT, 'dist-templates');
const OUT_ITEMS_DIR = path.join(OUT_DIR, 'items');
const OUT_THUMBS_DIR = path.join(OUT_DIR, 'thumbs');
const OUT_PACKS_DIR = path.join(OUT_DIR, 'thumbs-packs');
const PUBLIC_MIRROR_DIR = path.join(ROOT, 'public/dist-templates');

// ---------------------------------------------------------------------------
// 0. STRICT CLI ARGUMENT PARSING
// ---------------------------------------------------------------------------

function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function printUsage() {
  console.log(`Usage: node scripts/convert-templates.mjs [options]

Options:
  --source <path>      Convert and incrementally merge templates from a local directory
                       (supports OpenDesign Fabric.js JSON, Canvix, or OpenTempl).
                       Does not overwrite existing entries unless --overwrite is passed.
  --all                Convert all valid Canvix and OpenTempl templates (default when no --source).
  --curated            Convert only the curated ~28-template starter sample.
  --no-bundle-images   Replace image slots with clean placeholder frames instead of copying assets.
  --overwrite          Allow --source merges to overwrite existing template IDs.
  -h, --help           Show this help message.
`);
}

function parseCliArgs(argv) {
  const opts = {
    sources: [],
    curated: false,
    all: false,
    bundleImages: true,
    overwrite: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    } else if (arg === '--all') {
      opts.all = true;
    } else if (arg === '--curated') {
      opts.curated = true;
    } else if (arg === '--no-bundle-images') {
      opts.bundleImages = false;
    } else if (arg === '--overwrite') {
      opts.overwrite = true;
    } else if (arg === '--source') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        console.error('Error: --source requires a directory path.');
        printUsage();
        process.exit(1);
      }
      opts.sources.push(path.resolve(expandHome(next)));
      i += 1;
    } else if (arg.startsWith('--source=')) {
      const val = arg.slice('--source='.length).trim();
      if (!val) {
        console.error('Error: --source= requires a non-empty directory path.');
        printUsage();
        process.exit(1);
      }
      opts.sources.push(path.resolve(expandHome(val)));
    } else {
      console.error(`Error: Unknown argument "${arg}".`);
      printUsage();
      process.exit(1);
    }
  }

  for (const srcPath of opts.sources) {
    if (!fs.existsSync(srcPath)) {
      console.error(`Error: --source path does not exist: ${srcPath}`);
      process.exit(1);
    }
  }

  return opts;
}

// ---------------------------------------------------------------------------
// 1. SHARED HELPERS & CATEGORY CLASSIFICATION
// ---------------------------------------------------------------------------

// COOP/COEP-safe Gleedwave Studio font stacks matching src/components/canvas/types.ts
const FONT_STACKS = {
  sans: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  geo: '"Avenir Next", Avenir, "Century Gothic", "Trebuchet MS", sans-serif',
  grotesk: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", Cambria, serif',
  classicSerif: '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
  display: 'Impact, "Arial Black", "Helvetica Neue", sans-serif',
  humanist: '"Trebuchet MS", "Gill Sans", "Segoe UI", sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace',
  script: '"Brush Script MT", "Snell Roundhand", "Segoe Script", cursive',
};

function mapFontFamily(raw) {
  if (!raw || typeof raw !== 'string') return FONT_STACKS.sans;
  const f = raw.toLowerCase();
  if (f.includes('mono') || f.includes('code') || f.includes('courier')) return FONT_STACKS.mono;
  if (
    f.includes('bebas') ||
    f.includes('luckiest') ||
    f.includes('impact') ||
    f.includes('anton') ||
    f.includes('syne') ||
    f.includes('bungee') ||
    f.includes('oswald')
  ) {
    return FONT_STACKS.display;
  }
  if (
    f.includes('caveat') ||
    f.includes('sacramento') ||
    f.includes('pacifico') ||
    f.includes('script') ||
    f.includes('dancing') ||
    f.includes('cursive')
  ) {
    return FONT_STACKS.script;
  }
  if (
    f.includes('cormorant') ||
    f.includes('playfair') ||
    f.includes('fraunces') ||
    f.includes('bodoni') ||
    f.includes('instrument serif') ||
    f.includes('libre baskerville')
  ) {
    return FONT_STACKS.classicSerif;
  }
  if (
    f.includes('lora') ||
    f.includes('merriweather') ||
    f.includes('georgia') ||
    f.includes('serif') ||
    f.includes('garamond') ||
    f.includes('newsreader')
  ) {
    return FONT_STACKS.serif;
  }
  if (
    f.includes('jost') ||
    f.includes('outfit') ||
    f.includes('poppins') ||
    f.includes('space grotesk') ||
    f.includes('bricolage') ||
    f.includes('montserrat')
  ) {
    return FONT_STACKS.geo;
  }
  if (f.includes('quicksand') || f.includes('nunito') || f.includes('rubik')) {
    return FONT_STACKS.humanist;
  }
  if (f.includes('helvetica') || f.includes('geist') || f.includes('grotesk')) {
    return FONT_STACKS.grotesk;
  }
  return FONT_STACKS.sans;
}

/**
 * Maps raw source metadata into Gleedwave Canvas's 6 canonical categories:
 *   Social | Thumbnails | Posters | Decks | Quotes | Cards
 */
function mapCategory(rawCategory, slug, title, tags, width, height) {
  const c = String(rawCategory || '').toLowerCase();
  const s = String(slug || '').toLowerCase();
  const t = String(title || '').toLowerCase();
  const tagList = (Array.isArray(tags) ? tags : []).map((x) => String(x).toLowerCase());
  const hay = [c, s, t, ...tagList].join(' ');

  if (
    c.includes('thumb') ||
    c === 'youtube' ||
    s.includes('thumb') ||
    t.includes('thumbnail') ||
    (width === 1280 && height === 720)
  ) {
    return 'Thumbnails';
  }

  if (
    c.includes('deck') ||
    c.includes('presentation') ||
    s.includes('deck') ||
    s.includes('pitch') ||
    t.includes('deck') ||
    t.includes('presentation') ||
    (width === 1920 && height === 1080)
  ) {
    return 'Decks';
  }

  if (
    !s.includes('proposal') &&
    !t.includes('proposal') &&
    (s.includes('quote') ||
      t.includes('quote') ||
      tagList.includes('quote') ||
      s.includes('manifesto') ||
      t.includes('manifesto') ||
      s.includes('statement') ||
      t.includes('statement') ||
      s.includes('dream-bigger') ||
      s.includes('affirmation') ||
      s.includes('wisdom') ||
      s.includes('proverb') ||
      s.includes('testimonial') ||
      s.includes('redacted') ||
      s.includes('motto') ||
      t.includes('thought') ||
      t.includes('saying') ||
      s.includes('editorial-note'))
  ) {
    return 'Quotes';
  }

  if (
    c.includes('card') ||
    c === 'logo' ||
    c === 'document' ||
    c === 'doc' ||
    c === 'marketing' ||
    c === 'invitation' ||
    c === 'email' ||
    c === 'banner' ||
    c === 'cover' ||
    c === 'report' ||
    c === 'business' ||
    s.includes('card') ||
    s.includes('invite') ||
    s.includes('invitation') ||
    s.includes('certificate') ||
    s.includes('resume') ||
    s.includes('invoice') ||
    s.includes('logo') ||
    s.includes('banner') ||
    s.includes('header') ||
    s.includes('newsletter') ||
    s.includes('promo') ||
    s.includes('sale') ||
    s.includes('discount') ||
    s.includes('coupon') ||
    s.includes('voucher') ||
    s.includes('gift') ||
    s.includes('announce') ||
    s.includes('hiring') ||
    s.includes('funding') ||
    s.includes('release-og') ||
    s.includes('spec-sheet') ||
    s.includes('proposal') ||
    s.includes('save-the-date') ||
    (width === 1004 && height === 650) ||
    (width === 1200 && height === 630) ||
    (width === 1640 && height === 624) ||
    (width === 1200 && height === 400) ||
    (width === 480 && height === 673) ||
    (width === 800 && height === 800)
  ) {
    if (
      (width === 1123 && height === 1587) ||
      s.includes('poster') ||
      t.includes('poster')
    ) {
      return 'Posters';
    }
    if (width === 1080 && height === 1920) {
      return 'Social';
    }
    return 'Cards';
  }

  if (
    c.includes('poster') ||
    c.includes('print') ||
    c.includes('event') ||
    c.includes('menu') ||
    c.includes('flyer') ||
    c.includes('magazine') ||
    c.includes('food') ||
    c.includes('notice') ||
    c.includes('programme') ||
    c.includes('education') ||
    s.includes('poster') ||
    s.includes('flyer') ||
    s.includes('menu') ||
    s.includes('zine') ||
    s.includes('programme') ||
    s.includes('concert') ||
    s.includes('festival') ||
    hay.includes('a4') ||
    (width === 1123 && height === 1587) ||
    (width === 794 && height === 1123) ||
    (width === 1240 && height === 1754) ||
    (width === 559 && height === 794)
  ) {
    if (width === 1080 && height === 1920) {
      return 'Social';
    }
    return 'Posters';
  }

  return 'Social';
}

function buildSearchTags(category, rawTags) {
  const set = new Set();
  for (const t of rawTags) {
    const clean = String(t || '').trim().toLowerCase();
    if (clean) set.add(clean);
  }
  set.add(category.toLowerCase());
  if (category === 'Posters') {
    set.add('print');
    set.add('poster');
  } else if (category === 'Decks') {
    set.add('presentation');
    set.add('slides');
  } else if (category === 'Cards') {
    set.add('marketing');
    set.add('card');
  } else if (category === 'Quotes') {
    set.add('quote');
    set.add('editorial');
  } else if (category === 'Thumbnails') {
    set.add('youtube');
    set.add('thumbnail');
  } else if (category === 'Social') {
    set.add('social');
  }
  return Array.from(set).slice(0, 12);
}

function slugify(input) {
  return String(input || 'template')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'template';
}

function humanizeSlug(slug) {
  return String(slug || 'Template')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function safeColor(val, fallback = '#0f172a') {
  if (typeof val === 'string' && val.trim()) return val.trim();
  return fallback;
}

function clampOpacity(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return 1;
  return Math.max(0, Math.min(1, Number(val.toFixed(3))));
}

function makeLayerId(prefix, idx) {
  return `${prefix}-${idx + 1}`;
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildQrPlaceholderSvg(fg = '#0f172a', bg = '#ffffff') {
  const safeFg = escapeXml(safeColor(fg, '#0f172a'));
  const safeBg = escapeXml(safeColor(bg, '#ffffff'));
  // Clean 11x11 stylized vector QR finder + data modules
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 110">` +
    `<rect width="110" height="110" rx="6" fill="${safeBg}"/>` +
    `<rect x="10" y="10" width="30" height="30" fill="none" stroke="${safeFg}" stroke-width="6"/>` +
    `<rect x="19" y="19" width="12" height="12" fill="${safeFg}"/>` +
    `<rect x="70" y="10" width="30" height="30" fill="none" stroke="${safeFg}" stroke-width="6"/>` +
    `<rect x="79" y="19" width="12" height="12" fill="${safeFg}"/>` +
    `<rect x="10" y="70" width="30" height="30" fill="none" stroke="${safeFg}" stroke-width="6"/>` +
    `<rect x="19" y="79" width="12" height="12" fill="${safeFg}"/>` +
    `<path d="M50 12h8v8h-8zm0 16h8v12h-8zm-40 22h10v8H10zm18 0h12v8H28zm20 0h14v10H48zm24 0h10v8H72zm18 0h10v18H90zM50 68h10v10H50zm18 0h14v8H68zm-18 18h10v14H50zm18 0h10v10H68zm18 4h14v10H86z" fill="${safeFg}"/>` +
    `</svg>`;
}

function buildImagePlaceholderLayer(id, x, y, w, h, rotation, opacity, radius, name = 'Image Slot (Replace)') {
  return {
    id,
    kind: 'shape',
    shapeType: 'rect',
    name,
    x: Math.round(x || 0),
    y: Math.round(y || 0),
    w: Math.max(16, Math.round(w || 240)),
    h: Math.max(16, Math.round(h || 240)),
    rotation: Math.round(rotation || 0),
    opacity: clampOpacity(opacity),
    visible: true,
    locked: false,
    fill: '#e2e8f0',
    fillEnd: '#cbd5e1',
    fillGradientAngle: 135,
    stroke: '#94a3b8',
    strokeWidth: 2,
    radius: Math.round(radius || 0),
  };
}

// ---------------------------------------------------------------------------
// 2. LIGHTWEIGHT SVG THUMBNAIL GENERATOR
// ---------------------------------------------------------------------------

function buildStarPoints(cx, cy, outerR, innerR, points) {
  const coords = [];
  const step = Math.PI / points;
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = i * step - Math.PI / 2;
    coords.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return coords.join(' ');
}

function buildPolygonPoints(w, h, sides, pad) {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(1, w / 2 - pad);
  const ry = Math.max(1, h / 2 - pad);
  const coords = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = (i * 2 * Math.PI) / sides - Math.PI / 2;
    coords.push(`${(cx + Math.cos(angle) * rx).toFixed(1)},${(cy + Math.sin(angle) * ry).toFixed(1)}`);
  }
  return coords.join(' ');
}

function wrapTextLines(text, maxWidth, fontSize) {
  const avgChar = Math.max(4, fontSize * 0.54);
  const maxChars = Math.max(4, Math.floor(maxWidth / avgChar));
  const out = [];
  for (const para of String(text || '').split('\n')) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (next.length > maxChars && line) {
        out.push(line);
        line = w;
      } else {
        line = next;
      }
      if (out.length >= 8) break;
    }
    if (line && out.length < 8) out.push(line);
    if (out.length >= 8) break;
  }
  return out;
}

function renderThumbnailSvg(page) {
  const w = page.width;
  const h = page.height;
  const defs = [];
  const body = [];

  const bg = page.background || { mode: 'solid', colorA: '#ffffff', colorB: '#ffffff', angle: 135 };
  if (bg.mode === 'linear') {
    const rad = (((bg.angle ?? 135) - 90) * Math.PI) / 180;
    const x1 = (50 - Math.cos(rad) * 50).toFixed(1);
    const y1 = (50 - Math.sin(rad) * 50).toFixed(1);
    const x2 = (50 + Math.cos(rad) * 50).toFixed(1);
    const y2 = (50 + Math.sin(rad) * 50).toFixed(1);
    defs.push(
      `<linearGradient id="bg" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%"><stop offset="0%" stop-color="${escapeXml(bg.colorA)}"/><stop offset="100%" stop-color="${escapeXml(bg.colorB)}"/></linearGradient>`,
    );
    body.push(`<rect width="${w}" height="${h}" fill="url(#bg)"/>`);
  } else if (bg.mode === 'radial') {
    defs.push(
      `<radialGradient id="bg" cx="50%" cy="45%" r="65%"><stop offset="0%" stop-color="${escapeXml(bg.colorA)}"/><stop offset="100%" stop-color="${escapeXml(bg.colorB)}"/></radialGradient>`,
    );
    body.push(`<rect width="${w}" height="${h}" fill="url(#bg)"/>`);
  } else {
    body.push(`<rect width="${w}" height="${h}" fill="${escapeXml(bg.colorA || '#ffffff')}"/>`);
  }

  let gradCounter = 0;

  for (const layer of page.layers || []) {
    if (layer.visible === false) continue;
    const lx = Number(layer.x || 0);
    const ly = Number(layer.y || 0);
    const lw = Math.max(1, Number(layer.w || 10));
    const lh = Math.max(1, Number(layer.h || 10));
    const rot = Number(layer.rotation || 0);
    const op = typeof layer.opacity === 'number' ? layer.opacity : 1;

    const transforms = [`translate(${lx} ${ly})`];
    if (rot) transforms.push(`rotate(${rot} ${(lw / 2).toFixed(1)} ${(lh / 2).toFixed(1)})`);
    const gAttrs = [
      `transform="${transforms.join(' ')}"`,
      op < 0.999 ? `opacity="${op.toFixed(2)}"` : '',
    ]
      .filter(Boolean)
      .join(' ');

    if (layer.kind === 'image') {
      const rx = Math.min(Number(layer.radius || 0), lw / 2, lh / 2);
      body.push(
        `<g ${gAttrs}><rect width="${lw}" height="${lh}"${rx > 0 ? ` rx="${rx}"` : ''} fill="#cbd5e1" stroke="#94a3b8" stroke-width="2"/><path d="M${(lw * 0.18).toFixed(1)} ${(lh * 0.72).toFixed(1)} L${(lw * 0.42).toFixed(1)} ${(lh * 0.45).toFixed(1)} L${(lw * 0.62).toFixed(1)} ${(lh * 0.64).toFixed(1)} L${(lw * 0.76).toFixed(1)} ${(lh * 0.50).toFixed(1)} L${(lw * 0.88).toFixed(1)} ${(lh * 0.72).toFixed(1)} Z" fill="#94a3b8" opacity="0.55"/></g>`,
      );
      continue;
    }

    if (layer.kind === 'shape') {
      let fillRef = layer.fill || 'transparent';
      if (layer.fillEnd && fillRef !== 'transparent') {
        gradCounter += 1;
        const gid = `g${gradCounter}`;
        const rad = (((layer.fillGradientAngle ?? 135) - 90) * Math.PI) / 180;
        const x1 = (50 - Math.cos(rad) * 50).toFixed(1);
        const y1 = (50 - Math.sin(rad) * 50).toFixed(1);
        const x2 = (50 + Math.cos(rad) * 50).toFixed(1);
        const y2 = (50 + Math.sin(rad) * 50).toFixed(1);
        defs.push(
          `<linearGradient id="${gid}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%"><stop offset="0%" stop-color="${escapeXml(fillRef)}"/><stop offset="100%" stop-color="${escapeXml(layer.fillEnd)}"/></linearGradient>`,
        );
        fillRef = `url(#${gid})`;
      }

      const sw = Math.max(0, Number(layer.strokeWidth || 0));
      const pad = sw / 2;
      const strokeAttr =
        layer.stroke && layer.stroke !== 'transparent' && sw > 0
          ? `stroke="${escapeXml(layer.stroke)}" stroke-width="${sw}"`
          : 'stroke="none"';
      const fillAttr =
        fillRef === 'transparent' ? 'fill="none"' : `fill="${escapeXml(fillRef)}"`;
      const st = layer.shapeType || 'rect';

      let inner = '';
      if (st === 'rect') {
        const rx = Math.min(Number(layer.radius || 0), lw / 2, lh / 2);
        inner = `<rect x="${pad}" y="${pad}" width="${Math.max(1, lw - sw)}" height="${Math.max(1, lh - sw)}"${rx > 0 ? ` rx="${rx}"` : ''} ${fillAttr} ${strokeAttr}/>`;
      } else if (st === 'pill') {
        const rx = Math.min(lw, lh) / 2;
        inner = `<rect x="${pad}" y="${pad}" width="${Math.max(1, lw - sw)}" height="${Math.max(1, lh - sw)}" rx="${rx}" ${fillAttr} ${strokeAttr}/>`;
      } else if (st === 'circle') {
        inner = `<ellipse cx="${(lw / 2).toFixed(1)}" cy="${(lh / 2).toFixed(1)}" rx="${Math.max(1, lw / 2 - pad).toFixed(1)}" ry="${Math.max(1, lh / 2 - pad).toFixed(1)}" ${fillAttr} ${strokeAttr}/>`;
      } else if (st === 'triangle') {
        const pts = `${(lw / 2).toFixed(1)},${(pad + 1).toFixed(1)} ${(lw - pad - 1).toFixed(1)},${(lh - pad - 1).toFixed(1)} ${(pad + 1).toFixed(1)},${(lh - pad - 1).toFixed(1)}`;
        inner = `<polygon points="${pts}" ${fillAttr} ${strokeAttr}/>`;
      } else if (st === 'diamond') {
        const pts = `${(lw / 2).toFixed(1)},${pad} ${lw - pad},${(lh / 2).toFixed(1)} ${(lw / 2).toFixed(1)},${lh - pad} ${pad},${(lh / 2).toFixed(1)}`;
        inner = `<polygon points="${pts}" ${fillAttr} ${strokeAttr}/>`;
      } else if (st === 'hexagon') {
        inner = `<polygon points="${buildPolygonPoints(lw, lh, 6, pad)}" ${fillAttr} ${strokeAttr}/>`;
      } else if (st === 'star') {
        const r = Math.min(lw, lh) / 2 - pad;
        inner = `<polygon points="${buildStarPoints(lw / 2, lh / 2, Math.max(2, r), Math.max(1, r * 0.44), 5)}" ${fillAttr} ${strokeAttr}/>`;
      } else if (st === 'line' || st === 'dashed-line') {
        const lColor =
          layer.stroke && layer.stroke !== 'transparent'
            ? layer.stroke
            : layer.fill && layer.fill !== 'transparent'
              ? layer.fill
              : '#0f172a';
        const lSw = Math.max(1.5, sw || 4);
        const dash = st === 'dashed-line' ? ` stroke-dasharray="${Math.max(8, lSw * 2.4)} ${Math.max(6, lSw * 1.9)}"` : '';
        if (lh > lw * 1.5) {
          inner = `<line x1="${(lw / 2).toFixed(1)}" y1="${(lSw / 2).toFixed(1)}" x2="${(lw / 2).toFixed(1)}" y2="${Math.max(lSw, lh - lSw / 2).toFixed(1)}" stroke="${escapeXml(lColor)}" stroke-width="${lSw}" stroke-linecap="round"${dash}/>`;
        } else {
          inner = `<line x1="${(lSw / 2).toFixed(1)}" y1="${(lh / 2).toFixed(1)}" x2="${Math.max(lSw, lw - lSw / 2).toFixed(1)}" y2="${(lh / 2).toFixed(1)}" stroke="${escapeXml(lColor)}" stroke-width="${lSw}" stroke-linecap="round"${dash}/>`;
        }
      } else if (st === 'svg-path' && layer.pathData) {
        const sx = (lw / 100).toFixed(4);
        const sy = (lh / 100).toFixed(4);
        inner = `<g transform="scale(${sx} ${sy})"><path d="${escapeXml(layer.pathData)}" ${fillAttr} ${strokeAttr}/></g>`;
      } else if (st === 'custom-svg' && layer.customSvg) {
        const cleaned = layer.customSvg
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
        const vbMatch = /viewBox\s*=\s*["']([^"']+)["']/i.exec(cleaned);
        const innerMatch = /<svg[^>]*>([\s\S]*?)<\/svg>/i.exec(cleaned);
        const vb = vbMatch ? vbMatch[1] : `0 0 ${lw} ${lh}`;
        const svgInner = innerMatch ? innerMatch[1] : cleaned;
        inner = `<svg x="0" y="0" width="${lw}" height="${lh}" viewBox="${escapeXml(vb)}" preserveAspectRatio="none">${svgInner}</svg>`;
      }

      if (inner) body.push(`<g ${gAttrs}>${inner}</g>`);
    } else if (layer.kind === 'text' && layer.text) {
      const fs = Math.max(8, Number(layer.fontSize || 28));
      const lhPx = fs * (Number(layer.lineHeight) || 1.18);
      const align = layer.textAlign === 'center' ? 'middle' : layer.textAlign === 'right' ? 'end' : 'start';
      const tx = align === 'middle' ? lw / 2 : align === 'end' ? lw : 0;
      const lines = wrapTextLines(layer.text, lw, fs);
      const fw = layer.fontWeight || 500;
      const fStyle = layer.fontStyle === 'italic' ? ' font-style="italic"' : '';
      const ls = layer.letterSpacing ? ` letter-spacing="${layer.letterSpacing}"` : '';
      const fam = escapeXml(layer.fontFamily || FONT_STACKS.sans);
      const color = escapeXml(layer.color || '#0f172a');

      const tspans = lines
        .map(
          (line, idx) =>
            `<tspan x="${tx.toFixed(1)}" y="${(fs * 0.92 + idx * lhPx).toFixed(1)}">${escapeXml(line)}</tspan>`,
        )
        .join('');
      body.push(
        `<g ${gAttrs}><text font-family="${fam}" font-size="${fs}" font-weight="${fw}"${fStyle}${ls} fill="${color}" text-anchor="${align}">${tspans}</text></g>`,
      );
    }
  }

  const defsBlock = defs.length > 0 ? `<defs>${defs.join('')}</defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defsBlock}${body.join('')}</svg>`;
}

// ---------------------------------------------------------------------------
// 3. CANVIX ADAPTER
// ---------------------------------------------------------------------------

function loadCanvixGraphics(canvixDir) {
  const utilsPath = path.join(canvixDir, 'src/lib/editor-utils.ts');
  if (!fs.existsSync(utilsPath)) return { list: [], map: new Map() };
  const src = fs.readFileSync(utilsPath, 'utf8');
  const list = [];
  const map = new Map();
  const re = /id:\s*'([^']+)'[\s\S]*?path:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    list.push({ id: m[1], path: m[2] });
    map.set(m[1], m[2]);
  }
  return { list, map };
}

function loadCanvixCollection(filePath, graphics) {
  const rawTs = fs.readFileSync(filePath, 'utf8');
  const exportMatch = /export\s+const\s+(\w+)/.exec(rawTs);
  if (!exportMatch) return [];
  const varName = exportMatch[1];

  const jsCode = rawTs
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?$/gm, '')
    .replace(/export\s+const\s+(\w+)\s*:\s*[^=]+=/g, 'const $1 =')
    .concat(`\nmodule.exports = ${varName};`);

  const sandbox = {
    module: { exports: [] },
    exports: {},
    GRAPHICS: graphics.list,
    tx: (o = {}) => ({ __kind: 'text', ...o }),
    sh: (shape, o = {}) => ({ __kind: 'shape', shape, ...o }),
    ln: (o = {}) => ({ __kind: 'line', ...o }),
    st: (char, o = {}) => ({ __kind: 'sticker', char, ...o }),
    gr: (graphicId, o = {}) => ({
      __kind: 'graphic',
      graphicId,
      pathData: graphics.map.get(graphicId) || graphics.list[0]?.path || '',
      ...o,
    }),
  };

  vm.runInNewContext(jsCode, sandbox, { filename: filePath });
  return Array.isArray(sandbox.module.exports) ? sandbox.module.exports : [];
}

function resolveTemplateFields(text, fields) {
  if (!Array.isArray(fields) || fields.length === 0) return text;
  let out = String(text ?? '');
  for (const field of fields) {
    if (!field?.key) continue;
    const replacement = String(field.example || field.label || field.key);
    out = out.replaceAll(`{{${field.key}}}`, replacement);
  }
  return out;
}

function convertCanvixTemplate(tpl, warnings) {
  if (!tpl || !tpl.slug || !tpl.name || !Array.isArray(tpl.pages) || tpl.pages.length === 0) {
    warnings.push(`[canvix] Skipped malformed template entry (${tpl?.slug || 'unknown'})`);
    return null;
  }

  const width = Math.round(tpl.width || 1080);
  const height = Math.round(tpl.height || 1080);
  const id = `canvix-${tpl.slug}`;
  const category = mapCategory(tpl.category, tpl.slug, tpl.name, [tpl.category], width, height);

  const pages = tpl.pages.map((p, pageIdx) => {
    const bgRaw = p.background || { type: 'solid', color: '#ffffff' };
    const background =
      bgRaw.type === 'gradient'
        ? {
            mode: 'linear',
            colorA: safeColor(bgRaw.from, '#ffffff'),
            colorB: safeColor(bgRaw.to, '#dbeafe'),
            angle: typeof bgRaw.angle === 'number' ? bgRaw.angle : 135,
            texture: 'none',
            textureOpacity: 0.14,
          }
        : {
            mode: 'solid',
            colorA: safeColor(bgRaw.color, '#ffffff'),
            colorB: safeColor(bgRaw.color, '#ffffff'),
            angle: 135,
            texture: 'none',
            textureOpacity: 0.14,
          };

    const layers = [];
    for (let i = 0; i < (p.elements || []).length; i += 1) {
      const el = p.elements[i];
      if (!el) continue;

      if (el.__kind === 'text') {
        const fontSize = Math.round(el.fontSize || 40);
        const w = Math.max(20, Math.round(el.width || 300));
        const h = Math.max(20, Math.round(el.height || fontSize * 1.4));
        const resolvedText = resolveTemplateFields(String(el.text ?? ''), tpl.fields);
        layers.push({
          id: makeLayerId('txt', layers.length),
          kind: 'text',
          name: resolvedText.replace(/\s+/g, ' ').trim().slice(0, 28) || 'Text',
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w,
          h,
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          text: resolvedText,
          fontFamily: mapFontFamily(el.fontFamily),
          fontSize,
          fontWeight: el.bold ? 800 : typeof el.fontWeight === 'number' ? el.fontWeight : 500,
          fontStyle: el.italic ? 'italic' : 'normal',
          textDecoration: el.underline ? 'underline' : 'none',
          textAlign: el.align === 'center' || el.align === 'right' ? el.align : 'left',
          lineHeight: typeof el.lineHeight === 'number' ? el.lineHeight : 1.18,
          letterSpacing: typeof el.letterSpacing === 'number' ? el.letterSpacing : 0,
          color: safeColor(el.fill || el.color, '#0f172a'),
        });
      } else if (el.__kind === 'sticker') {
        const fontSize = Math.round(el.fontSize || 120);
        layers.push({
          id: makeLayerId('stk', layers.length),
          kind: 'text',
          name: `Sticker ${el.char || ''}`.trim(),
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(40, Math.round(el.width || fontSize * 1.2)),
          h: Math.max(40, Math.round(el.height || fontSize * 1.2)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          text: String(el.char || '✨'),
          fontFamily: FONT_STACKS.sans,
          fontSize,
          fontWeight: 400,
          fontStyle: 'normal',
          textDecoration: 'none',
          textAlign: 'center',
          lineHeight: 1.05,
          letterSpacing: 0,
          color: '#0f172a',
        });
      } else if (el.__kind === 'line') {
        const sw = Math.max(2, Math.round(el.strokeWidth || 4));
        const rawW = Math.round(el.width || 0);
        const rawH = Math.round(el.height || 0);
        const isVertical = rawH > rawW;
        const w = isVertical ? Math.max(sw + 4, 16) : Math.max(20, rawW);
        const h = isVertical ? Math.max(20, rawH) : Math.max(sw + 4, 16);
        layers.push({
          id: makeLayerId('ln', layers.length),
          kind: 'shape',
          shapeType: el.dashed ? 'dashed-line' : 'line',
          name: isVertical ? 'Vertical Divider' : 'Divider Line',
          x: Math.round((el.x || 0) - (isVertical ? w / 2 : 0)),
          y: Math.round((el.y || 0) - (isVertical ? 0 : h / 2)),
          w,
          h,
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          fill: safeColor(el.stroke, '#0f172a'),
          stroke: safeColor(el.stroke, '#0f172a'),
          strokeWidth: sw,
          radius: 0,
        });
      } else if (el.__kind === 'graphic') {
        if (!el.pathData) {
          warnings.push(`[canvix:${tpl.slug}] Skipped graphic "${el.graphicId}" (missing SVG path)`);
          continue;
        }
        layers.push({
          id: makeLayerId('gr', layers.length),
          kind: 'shape',
          shapeType: 'svg-path',
          name: el.graphicId ? `Graphic (${el.graphicId})` : 'Graphic',
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(16, Math.round(el.width || 80)),
          h: Math.max(16, Math.round(el.height || 80)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          fill: safeColor(el.fill, '#2563eb'),
          stroke: el.stroke ? safeColor(el.stroke, 'transparent') : 'transparent',
          strokeWidth: typeof el.strokeWidth === 'number' ? el.strokeWidth : 0,
          radius: 0,
          pathData: el.pathData,
        });
      } else if (el.__kind === 'shape') {
        const fill = safeColor(el.fill, '#2563eb');
        const stroke = el.stroke ? safeColor(el.stroke, 'transparent') : 'transparent';
        const strokeWidth = typeof el.strokeWidth === 'number' ? el.strokeWidth : 0;
        if (fill === 'transparent' && strokeWidth === 0) continue;

        if (el.shape === 'path' && el.pathData) {
          layers.push({
            id: makeLayerId('gr', layers.length),
            kind: 'shape',
            shapeType: 'svg-path',
            name: 'Vector Shape',
            x: Math.round(el.x || 0),
            y: Math.round(el.y || 0),
            w: Math.max(16, Math.round(el.width || 120)),
            h: Math.max(16, Math.round(el.height || 120)),
            rotation: Math.round(el.rotation || 0),
            opacity: clampOpacity(el.opacity),
            visible: true,
            locked: false,
            fill,
            stroke,
            strokeWidth,
            radius: 0,
            pathData: el.pathData,
          });
          continue;
        }

        const shapeMap = {
          ellipse: 'circle',
          circle: 'circle',
          triangle: 'triangle',
          star: 'star',
          diamond: 'diamond',
          hexagon: 'hexagon',
          pill: 'pill',
        };
        const shapeType = shapeMap[el.shape] || 'rect';
        layers.push({
          id: makeLayerId('sh', layers.length),
          kind: 'shape',
          shapeType,
          name: shapeType === 'circle' ? 'Circle' : shapeType === 'rect' ? 'Rectangle' : shapeType,
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(8, Math.round(el.width || 120)),
          h: Math.max(8, Math.round(el.height || 120)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          fill,
          stroke,
          strokeWidth,
          radius: Math.round(el.cornerRadius || 0),
        });
      } else {
        warnings.push(`[canvix:${tpl.slug}] Unsupported element kind "${el.__kind}" skipped`);
      }
    }

    return {
      id: `page-${pageIdx + 1}`,
      name: tpl.pages.length > 1 ? `Slide ${pageIdx + 1}` : tpl.name,
      width,
      height,
      background,
      layers,
    };
  });

  if (pages.length === 0 || pages.every((p) => p.layers.length === 0)) {
    warnings.push(`[canvix:${tpl.slug}] Skipped empty template`);
    return null;
  }

  return {
    id,
    title: tpl.name,
    category,
    width,
    height,
    source: 'Canvix',
    sourceRawId: tpl.slug,
    tags: buildSearchTags(category, [tpl.category, 'canvix', tpl.slug.replace(/-/g, ' ')]),
    accent: safeColor(tpl.accent, '#2563eb'),
    bg: pages[0].background.colorA,
    pageCount: pages.length,
    hasRasterImages: false,
    document: {
      schemaVersion: 2,
      templateId: id,
      activePageId: pages[0].id,
      pages,
    },
  };
}

function loadAllFromCanvix(canvixDir, opts, ctx) {
  const graphics = loadCanvixGraphics(canvixDir);
  const canvixFiles = [
    'collection-v07.ts',
    'collection-v08-social.ts',
    'collection-v08-thumbnails.ts',
    'collection-v08-print.ts',
    'collection-v08-decks.ts',
    'collection-v08-docs.ts',
    'collection-v08-logos.ts',
    'collection-v17-fields.ts',
  ];

  for (const file of canvixFiles) {
    const full = path.join(canvixDir, 'src/lib/templates', file);
    if (!fs.existsSync(full)) {
      ctx.warnings.push(`Missing Canvix file: ${file}`);
      continue;
    }
    try {
      const defs = loadCanvixCollection(full, graphics);
      ctx.scanned += defs.length;
      for (const def of defs) {
        if (opts.curated && !CURATED_CANVIX_SLUGS.has(def.slug)) continue;
        try {
          const item = convertCanvixTemplate(def, ctx.warnings);
          if (!item) {
            ctx.skipStats.malformed += 1;
            continue;
          }
          ctx.addItem(item);
        } catch (err) {
          ctx.skipStats.errors += 1;
          ctx.warnings.push(`[canvix:${def?.slug}] Error: ${err.message}`);
        }
      }
    } catch (err) {
      ctx.skipStats.errors += 1;
      ctx.warnings.push(`[canvix:${file}] Failed to load file: ${err.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. OPENTEMPL ADAPTER (UNLOCKS ALL 146 IMAGE TEMPLATES + MAPS QR CLEANLY)
// ---------------------------------------------------------------------------

function convertOpenTemplBackground(bgRaw) {
  if (!bgRaw || typeof bgRaw !== 'object') {
    return { mode: 'solid', colorA: '#ffffff', colorB: '#ffffff', angle: 135, texture: 'none', textureOpacity: 0.14 };
  }
  if (bgRaw.type === 'pattern') {
    const tex =
      bgRaw.kind === 'dots'
        ? 'dots'
        : bgRaw.kind === 'grid'
          ? 'grid'
          : bgRaw.kind === 'diagonal' || bgRaw.kind === 'stripes'
            ? 'diagonal'
            : 'dots';
    return {
      mode: 'solid',
      colorA: safeColor(bgRaw.background, '#0b1120'),
      colorB: safeColor(bgRaw.background, '#0b1120'),
      angle: 135,
      texture: tex,
      textureOpacity: 0.16,
    };
  }
  if (bgRaw.type === 'gradient') {
    const stops = Array.isArray(bgRaw.stops) ? bgRaw.stops : [];
    const cA = stops[0]?.color || bgRaw.from || '#0f172a';
    const cB = stops[stops.length - 1]?.color || bgRaw.to || '#1e3a8a';
    return {
      mode: bgRaw.kind === 'radial' ? 'radial' : 'linear',
      colorA: safeColor(cA, '#0f172a'),
      colorB: safeColor(cB, '#1e3a8a'),
      angle: typeof bgRaw.angle === 'number' ? bgRaw.angle : 135,
      texture: 'none',
      textureOpacity: 0.14,
    };
  }
  return {
    mode: 'solid',
    colorA: safeColor(bgRaw.color, '#ffffff'),
    colorB: safeColor(bgRaw.color, '#ffffff'),
    angle: 135,
    texture: 'none',
    textureOpacity: 0.14,
  };
}

function resolveOpenTemplImageAsset(assetId, opentemplDir, opts, assetQueue) {
  const cleanId = String(assetId || '').replace(/^lib:/i, '').replace(/^\/+/, '');
  if (!cleanId) return null;

  const libraryRoot = path.join(opentemplDir, 'apps/editor/public/library');
  const candidate = path.resolve(libraryRoot, cleanId);
  if (!candidate.startsWith(libraryRoot) || !fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
    return null;
  }

  if (!opts.bundleImages) {
    return null;
  }

  const relOut = path.posix.join('assets', 'opentempl', cleanId.split(path.sep).join('/'));
  assetQueue.set(relOut, candidate);
  return {
    relOut,
    src: `/dist-templates/${relOut}`,
    assetId: `opentempl/${cleanId.split(path.sep).join('/')}`,
  };
}

function convertOpenTemplTemplate(tpl, opentemplDir, opts, ctx) {
  if (!tpl || !tpl.id || !tpl.name || !Array.isArray(tpl.pages) || tpl.pages.length === 0) {
    ctx.skipStats.malformed += 1;
    ctx.warnings.push(`[opentempl] Skipped malformed template (${tpl?.id || 'unknown'})`);
    return null;
  }

  const width = Math.round(tpl.width || 1080);
  const height = Math.round(tpl.height || 1080);
  const id = `opentempl-${tpl.id}`;
  const rawTags = [...(Array.isArray(tpl.tags) ? tpl.tags : []), tpl.vibe, tpl.category, 'opentempl'];
  const category = mapCategory(tpl.category, tpl.id, tpl.name, rawTags, width, height);

  const rawPages = tpl.pages.slice(0, 8);
  if (tpl.pages.length > 8) {
    ctx.warnings.push(`[opentempl:${tpl.id}] Trimmed ${tpl.pages.length} slides to 8 for fast loading`);
  }

  let accent = '#2563eb';
  let hasRasterImages = false;

  const pages = rawPages.map((p, pageIdx) => {
    const background = convertOpenTemplBackground(p.background);
    const layers = [];

    for (const el of p.elements || []) {
      if (!el) continue;

      if (el.type === 'image') {
        const rawAssetId = String(el.assetId || '');
        if (rawAssetId.includes('tex/')) {
          background.texture = rawAssetId.includes('halftone') ? 'dots' : 'paper';
          background.textureOpacity = Math.min(0.24, Math.max(0.1, (el.opacity || 0.3) * 0.4));
          continue;
        }

        const resolved = resolveOpenTemplImageAsset(rawAssetId, opentemplDir, opts, ctx.assetQueue);
        const w = Math.max(16, Math.round(el.w || 300));
        const h = Math.max(16, Math.round(el.h || 300));
        const radius =
          el.mask === 'ellipse' || el.mask === 'circle'
            ? Math.round(Math.min(w, h) / 2)
            : Math.round(el.radius || 0);

        if (resolved) {
          hasRasterImages = true;
          ctx.stats.bundledImages += 1;
          layers.push({
            id: makeLayerId('img', layers.length),
            kind: 'image',
            name: el.name || humanizeSlug(path.basename(rawAssetId, path.extname(rawAssetId))),
            x: Math.round(el.x || 0),
            y: Math.round(el.y || 0),
            w,
            h,
            rotation: Math.round(el.rotation || 0),
            opacity: clampOpacity(el.opacity),
            visible: true,
            locked: false,
            src: resolved.src,
            assetId: resolved.assetId,
            fit: el.fit === 'contain' || el.fit === 'fill' ? el.fit : 'cover',
            radius,
            ...(el.flipX ? { flipH: true } : {}),
            ...(el.flipY ? { flipV: true } : {}),
          });
        } else {
          ctx.stats.imagePlaceholders += 1;
          layers.push(
            buildImagePlaceholderLayer(
              makeLayerId('imgslot', layers.length),
              el.x,
              el.y,
              w,
              h,
              el.rotation,
              el.opacity,
              radius,
              el.name ? `Image Slot (${el.name})` : 'Image Slot (Replace)',
            ),
          );
        }
        continue;
      }

      if (el.type === 'text') {
        const fontSize = Math.max(10, Math.round(el.fontSize || 36));
        const rawText = String(el.text ?? '');
        const text = el.uppercase ? rawText.toUpperCase() : rawText;
        const letterSpacing =
          typeof el.letterSpacing === 'number'
            ? Number(((el.letterSpacing / 1000) * fontSize).toFixed(2))
            : 0;
        const color = safeColor(el.color, '#0f172a');
        if (accent === '#2563eb' && color.toLowerCase() !== '#ffffff' && color.toLowerCase() !== '#141414') {
          accent = color;
        }
        layers.push({
          id: makeLayerId('txt', layers.length),
          kind: 'text',
          name: text.replace(/\s+/g, ' ').trim().slice(0, 28) || 'Text',
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(24, Math.round(el.w || 300)),
          h: Math.max(20, Math.round(el.h || fontSize * 1.3)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          text,
          fontFamily: mapFontFamily(el.fontFamily),
          fontSize,
          fontWeight: typeof el.fontWeight === 'number' ? el.fontWeight : 500,
          fontStyle: el.italic ? 'italic' : 'normal',
          textDecoration: el.underline ? 'underline' : 'none',
          textAlign: el.align === 'center' || el.align === 'right' ? el.align : 'left',
          lineHeight: typeof el.lineHeight === 'number' ? el.lineHeight : 1.2,
          letterSpacing,
          color,
        });
      } else if (el.type === 'line') {
        const sw = Math.max(1.5, Number(el.width || 2));
        layers.push({
          id: makeLayerId('ln', layers.length),
          kind: 'shape',
          shapeType: el.dash && el.dash !== 'solid' ? 'dashed-line' : 'line',
          name: 'Rule Line',
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(12, Math.round(el.w || 100)),
          h: Math.max(12, Math.round(el.h || 16)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          fill: safeColor(el.color, '#0f172a'),
          stroke: safeColor(el.color, '#0f172a'),
          strokeWidth: sw,
          radius: 0,
        });
      } else if (el.type === 'shape') {
        const fillObj = el.fill;
        if (fillObj && typeof fillObj === 'object' && fillObj.type === 'image' && fillObj.assetId) {
          const resolved = resolveOpenTemplImageAsset(fillObj.assetId, opentemplDir, opts, ctx.assetQueue);
          const w = Math.max(16, Math.round(el.w || 120));
          const h = Math.max(16, Math.round(el.h || 120));
          const radius =
            el.shape === 'ellipse' || el.shape === 'circle'
              ? Math.round(Math.min(w, h) / 2)
              : Math.round(el.radius || 0);
          if (resolved) {
            hasRasterImages = true;
            ctx.stats.bundledImages += 1;
            layers.push({
              id: makeLayerId('img', layers.length),
              kind: 'image',
              name: el.name || 'Image Shape',
              x: Math.round(el.x || 0),
              y: Math.round(el.y || 0),
              w,
              h,
              rotation: Math.round(el.rotation || 0),
              opacity: clampOpacity(el.opacity),
              visible: true,
              locked: false,
              src: resolved.src,
              assetId: resolved.assetId,
              fit: 'cover',
              radius,
            });
          } else {
            ctx.stats.imagePlaceholders += 1;
            layers.push(
              buildImagePlaceholderLayer(
                makeLayerId('imgslot', layers.length),
                el.x,
                el.y,
                w,
                h,
                el.rotation,
                el.opacity,
                radius,
                el.name || 'Image Slot (Replace)',
              ),
            );
          }
          continue;
        }

        let fill = 'transparent';
        let fillEnd;
        let fillGradientAngle;
        if (fillObj && typeof fillObj === 'object') {
          if (fillObj.type === 'solid') {
            fill = safeColor(fillObj.color, '#2563eb');
          } else if (fillObj.type === 'gradient') {
            const stops = Array.isArray(fillObj.stops) ? fillObj.stops : [];
            fill = safeColor(stops[0]?.color || fillObj.from, '#2563eb');
            fillEnd = safeColor(stops[stops.length - 1]?.color || fillObj.to, '#0ea5e9');
            fillGradientAngle = typeof fillObj.angle === 'number' ? fillObj.angle : 135;
          }
        } else if (typeof fillObj === 'string') {
          fill = fillObj;
        }
        const stroke = el.stroke?.color ? safeColor(el.stroke.color, 'transparent') : 'transparent';
        const strokeWidth = typeof el.stroke?.width === 'number' ? el.stroke.width : 0;
        const shapeMap = {
          rect: 'rect',
          ellipse: 'circle',
          circle: 'circle',
          triangle: 'triangle',
          diamond: 'diamond',
          star: 'star',
          hexagon: 'hexagon',
          pill: 'pill',
        };
        const shapeType = shapeMap[el.shape] || 'rect';
        if (accent === '#2563eb' && fill !== 'transparent' && fill.toLowerCase() !== '#ffffff') {
          accent = fill;
        }
        layers.push({
          id: makeLayerId('sh', layers.length),
          kind: 'shape',
          shapeType,
          name: el.name || (shapeType === 'circle' ? 'Circle' : 'Shape'),
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(8, Math.round(el.w || 120)),
          h: Math.max(8, Math.round(el.h || 120)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          fill,
          ...(fillEnd ? { fillEnd, fillGradientAngle } : {}),
          stroke,
          strokeWidth,
          radius: Math.round(el.radius || 0),
          ...(typeof el.blur === 'number' && el.blur > 0 ? { layerBlur: Math.round(el.blur) } : {}),
        });
      } else if (el.type === 'svg' && typeof el.svg === 'string') {
        layers.push({
          id: makeLayerId('svg', layers.length),
          kind: 'shape',
          shapeType: 'custom-svg',
          name: el.name || 'Vector Artwork',
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(16, Math.round(el.w || 200)),
          h: Math.max(16, Math.round(el.h || 200)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          fill: 'transparent',
          stroke: 'transparent',
          strokeWidth: 0,
          radius: 0,
          customSvg: el.svg,
        });
      } else if (el.type === 'qr') {
        ctx.stats.qrMapped += 1;
        layers.push({
          id: makeLayerId('qr', layers.length),
          kind: 'shape',
          shapeType: 'custom-svg',
          name: el.name || 'QR Code',
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w: Math.max(24, Math.round(el.w || 120)),
          h: Math.max(24, Math.round(el.h || 120)),
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          fill: 'transparent',
          stroke: 'transparent',
          strokeWidth: 0,
          radius: 0,
          customSvg: buildQrPlaceholderSvg(el.fg || el.color || '#0f172a', el.bg || '#ffffff'),
        });
      } else {
        ctx.warnings.push(`[opentempl:${tpl.id}] Unsupported element type "${el.type}" skipped`);
      }
    }

    return {
      id: `page-${pageIdx + 1}`,
      name: rawPages.length > 1 ? `Page ${pageIdx + 1}` : tpl.name,
      width,
      height,
      background,
      layers,
    };
  });

  if (pages.length === 0 || pages.every((p) => p.layers.length === 0)) {
    ctx.skipStats.malformed += 1;
    ctx.warnings.push(`[opentempl:${tpl.id}] Skipped empty template`);
    return null;
  }

  return {
    id,
    title: tpl.name,
    category,
    width,
    height,
    source: 'OpenTempl',
    sourceRawId: tpl.id,
    opentemplThumbsDir: path.join(opentemplDir, 'apps/editor/public/templates/thumbs'),
    hasRasterImages,
    tags: buildSearchTags(category, rawTags),
    accent,
    bg: pages[0].background.colorA,
    pageCount: pages.length,
    document: {
      schemaVersion: 2,
      templateId: id,
      activePageId: pages[0].id,
      pages,
    },
  };
}

function loadAllFromOpenTempl(opentemplDir, opts, ctx) {
  const otDir = path.join(opentemplDir, 'apps/editor/public/templates');
  if (!fs.existsSync(otDir)) {
    ctx.warnings.push(`Missing OpenTempl templates dir: ${otDir}`);
    return;
  }

  const otFiles = fs
    .readdirSync(otDir)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')
    .sort();

  for (const file of otFiles) {
    let arr;
    try {
      arr = JSON.parse(fs.readFileSync(path.join(otDir, file), 'utf8'));
    } catch (err) {
      ctx.skipStats.errors += 1;
      ctx.warnings.push(`[opentempl:${file}] Broken JSON skipped: ${err.message}`);
      continue;
    }
    if (!Array.isArray(arr)) continue;
    ctx.scanned += arr.length;

    for (const tpl of arr) {
      if (opts.curated && !CURATED_OPENTEMPL_IDS.has(tpl.id)) continue;
      try {
        const item = convertOpenTemplTemplate(tpl, opentemplDir, opts, ctx);
        if (!item) continue;
        ctx.addItem(item);
      } catch (err) {
        ctx.skipStats.errors += 1;
        ctx.warnings.push(`[opentempl:${tpl?.id}] Error: ${err.message}`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 5. OPENDESIGN / FABRIC.JS JSON ADAPTER
// ---------------------------------------------------------------------------

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  '.turbo',
  'dist',
  'build',
  'coverage',
  '.vscode',
]);

const IGNORED_JSON_NAMES = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'jsconfig.json',
  'components.json',
  'manifest.json',
  'templates-index.json',
  'composer.json',
  'biome.json',
  'vercel.json',
  'turbo.json',
]);

function walkJsonFiles(dirPath) {
  const results = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        walk(path.join(d, entry.name));
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        const lower = entry.name.toLowerCase();
        if (IGNORED_JSON_NAMES.has(lower) || lower.startsWith('tsconfig.') || lower.includes('eslint')) {
          continue;
        }
        results.push(path.join(d, entry.name));
      }
    }
  };
  walk(dirPath);
  return results.sort();
}

function parseFabricColor(raw, fallback = '#0f172a') {
  if (!raw) return { fill: fallback };
  if (typeof raw === 'string') return { fill: raw.trim() || fallback };
  if (typeof raw === 'object') {
    // Fabric.js Gradient object { type: 'linear'|'radial', colorStops: [{ offset, color }] }
    const stops = Array.isArray(raw.colorStops)
      ? raw.colorStops
      : raw.colorStops && typeof raw.colorStops === 'object'
        ? Object.entries(raw.colorStops).map(([k, color]) => ({ offset: Number(k), color }))
        : [];
    if (stops.length >= 2) {
      const sorted = [...stops].sort((a, b) => (a.offset ?? 0) - (b.offset ?? 0));
      return {
        fill: safeColor(sorted[0].color, fallback),
        fillEnd: safeColor(sorted[sorted.length - 1].color, fallback),
        gradientType: raw.type === 'radial' ? 'radial' : 'linear',
        fillGradientAngle: typeof raw.angle === 'number' ? raw.angle : 135,
      };
    }
    if (stops.length === 1) return { fill: safeColor(stops[0].color, fallback) };
    if (typeof raw.color === 'string') return { fill: raw.color };
  }
  return { fill: fallback };
}

function parseFabricBackground(rawBg) {
  if (!rawBg) {
    return { mode: 'solid', colorA: '#ffffff', colorB: '#ffffff', angle: 135, texture: 'none', textureOpacity: 0.14 };
  }
  const parsed = parseFabricColor(rawBg, '#ffffff');
  if (parsed.fillEnd) {
    return {
      mode: parsed.gradientType === 'radial' ? 'radial' : 'linear',
      colorA: parsed.fill,
      colorB: parsed.fillEnd,
      angle: parsed.fillGradientAngle ?? 135,
      texture: 'none',
      textureOpacity: 0.14,
    };
  }
  return {
    mode: 'solid',
    colorA: parsed.fill,
    colorB: parsed.fill,
    angle: 135,
    texture: 'none',
    textureOpacity: 0.14,
  };
}

function resolveFabricTopLeft(obj, w, h, offsetX = 0, offsetY = 0) {
  let x = Number(obj.left ?? obj.x ?? 0) + offsetX;
  let y = Number(obj.top ?? obj.y ?? 0) + offsetY;
  if (obj.originX === 'center') x -= w / 2;
  else if (obj.originX === 'right') x -= w;
  if (obj.originY === 'center') y -= h / 2;
  else if (obj.originY === 'bottom') y -= h;
  return { x: Math.round(x), y: Math.round(y) };
}

function resolveOpenDesignImage(srcRaw, sourceDir, fileDir, opts, assetQueue) {
  if (!srcRaw || typeof srcRaw !== 'string') return null;
  const trimmed = srcRaw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    return { src: trimmed, assetId: undefined };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    // External remote URLs break under COEP: require-corp; emit placeholder slot instead
    return null;
  }

  const cleaned = trimmed.replace(/^\/+/, '');
  const candidates = [
    path.resolve(fileDir, trimmed),
    path.resolve(sourceDir, cleaned),
    path.resolve(sourceDir, 'public', cleaned),
    path.resolve(sourceDir, 'assets', cleaned),
  ];

  for (const cand of candidates) {
    if (cand.startsWith(sourceDir) && fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      if (!opts.bundleImages) return null;
      const rel = path.relative(sourceDir, cand).split(path.sep).join('/');
      const relOut = path.posix.join('assets', 'opendesign', rel);
      assetQueue.set(relOut, cand);
      return { src: `/dist-templates/${relOut}`, assetId: `opendesign/${rel}` };
    }
  }
  return null;
}

function fabricPathToString(pathArr) {
  if (typeof pathArr === 'string') return pathArr;
  if (!Array.isArray(pathArr)) return '';
  return pathArr
    .map((seg) => (Array.isArray(seg) ? seg.join(' ') : String(seg)))
    .join(' ');
}

function convertFabricObjects(objects, layers, parentOffset, sourceDir, fileDir, opts, ctx, meta) {
  if (!Array.isArray(objects)) return;

  for (const obj of objects) {
    if (!obj || typeof obj !== 'object') continue;
    if (obj.visible === false) continue;

    const rawType = String(obj.type || obj.kind || '').toLowerCase();
    const scaleX = typeof obj.scaleX === 'number' ? obj.scaleX : 1;
    const scaleY = typeof obj.scaleY === 'number' ? obj.scaleY : 1;

    // Flatten Fabric groups cleanly into individual layers
    if (rawType === 'group' && Array.isArray(obj.objects)) {
      const gw = Math.max(1, Number(obj.width || 0) * Math.abs(scaleX));
      const gh = Math.max(1, Number(obj.height || 0) * Math.abs(scaleY));
      const pos = resolveFabricTopLeft(obj, gw, gh, parentOffset.x, parentOffset.y);
      // Fabric group children are relative to group center
      const childOffset = { x: pos.x + gw / 2, y: pos.y + gh / 2 };
      convertFabricObjects(obj.objects, layers, childOffset, sourceDir, fileDir, opts, ctx, meta);
      continue;
    }

    const rotation = Math.round(Number(obj.angle ?? obj.rotation ?? 0));
    const opacity = clampOpacity(obj.opacity);

    if (rawType === 'textbox' || rawType === 'i-text' || rawType === 'itext' || rawType === 'text') {
      const text = String(obj.text ?? '');
      if (!text.trim()) continue;
      const fontSize = Math.max(10, Math.round(Number(obj.fontSize || 36) * Math.abs(scaleY)));
      const w = Math.max(24, Math.round(Number(obj.width || fontSize * 8) * Math.abs(scaleX)));
      const h = Math.max(20, Math.round(Number(obj.height || fontSize * 1.4) * Math.abs(scaleY)));
      const pos = resolveFabricTopLeft(obj, w, h, parentOffset.x, parentOffset.y);
      const colorInfo = parseFabricColor(obj.fill || obj.color, '#0f172a');
      const fw =
        obj.fontWeight === 'bold'
          ? 800
          : obj.fontWeight === 'normal'
            ? 500
            : Number(obj.fontWeight) || 600;
      const letterSpacing =
        typeof obj.charSpacing === 'number'
          ? Number(((obj.charSpacing / 1000) * fontSize).toFixed(2))
          : 0;
      if (meta.accent === '#2563eb' && colorInfo.fill.toLowerCase() !== '#ffffff' && colorInfo.fill.toLowerCase() !== '#000000') {
        meta.accent = colorInfo.fill;
      }

      layers.push({
        id: makeLayerId('txt', layers.length),
        kind: 'text',
        name: obj.name || text.replace(/\s+/g, ' ').trim().slice(0, 28) || 'Text',
        x: pos.x,
        y: pos.y,
        w,
        h,
        rotation,
        opacity,
        visible: true,
        locked: Boolean(obj.lockMovementX && obj.lockMovementY),
        text,
        fontFamily: mapFontFamily(obj.fontFamily),
        fontSize,
        fontWeight: fw,
        fontStyle: obj.fontStyle === 'italic' ? 'italic' : 'normal',
        textDecoration: obj.underline ? 'underline' : 'none',
        textAlign: obj.textAlign === 'center' || obj.textAlign === 'right' ? obj.textAlign : 'left',
        lineHeight: typeof obj.lineHeight === 'number' ? obj.lineHeight : 1.18,
        letterSpacing,
        color: colorInfo.fill,
        ...(obj.textBackgroundColor
          ? {
              textBgEnabled: true,
              textBgColor: safeColor(obj.textBackgroundColor, '#2563eb'),
              textBgRadius: 8,
              textBgPaddingX: 12,
              textBgPaddingY: 6,
            }
          : {}),
      });
      continue;
    }

    if (rawType === 'image') {
      const w = Math.max(16, Math.round(Number(obj.width || 320) * Math.abs(scaleX)));
      const h = Math.max(16, Math.round(Number(obj.height || 320) * Math.abs(scaleY)));
      const pos = resolveFabricTopLeft(obj, w, h, parentOffset.x, parentOffset.y);
      const radius = Math.round(Number(obj.rx || obj.radius || 0) * Math.abs(scaleX));
      const resolved = resolveOpenDesignImage(obj.src, sourceDir, fileDir, opts, ctx.assetQueue);
      if (resolved) {
        meta.hasRasterImages = true;
        ctx.stats.bundledImages += 1;
        layers.push({
          id: makeLayerId('img', layers.length),
          kind: 'image',
          name: obj.name || 'Image',
          x: pos.x,
          y: pos.y,
          w,
          h,
          rotation,
          opacity,
          visible: true,
          locked: false,
          src: resolved.src,
          ...(resolved.assetId ? { assetId: resolved.assetId } : {}),
          fit: 'cover',
          radius,
          ...(obj.flipX ? { flipH: true } : {}),
          ...(obj.flipY ? { flipV: true } : {}),
        });
      } else {
        ctx.stats.imagePlaceholders += 1;
        layers.push(
          buildImagePlaceholderLayer(
            makeLayerId('imgslot', layers.length),
            pos.x,
            pos.y,
            w,
            h,
            rotation,
            opacity,
            radius,
            obj.name || 'Image Slot (Replace)',
          ),
        );
      }
      continue;
    }

    if (rawType === 'line') {
      const x1 = Number(obj.x1 || 0) * scaleX;
      const y1 = Number(obj.y1 || 0) * scaleY;
      const x2 = Number(obj.x2 || obj.width || 120) * scaleX;
      const y2 = Number(obj.y2 || 0) * scaleY;
      const sw = Math.max(2, Math.round(Number(obj.strokeWidth || 3)));
      const rawW = Math.abs(x2 - x1);
      const rawH = Math.abs(y2 - y1);
      const w = Math.max(sw + 4, Math.round(rawW || Number(obj.width || 120) * Math.abs(scaleX)));
      const h = Math.max(sw + 4, Math.round(rawH || sw + 4));
      const pos = resolveFabricTopLeft(obj, w, h, parentOffset.x, parentOffset.y);
      const stroke = safeColor(typeof obj.stroke === 'string' ? obj.stroke : '#0f172a', '#0f172a');
      layers.push({
        id: makeLayerId('ln', layers.length),
        kind: 'shape',
        shapeType: Array.isArray(obj.strokeDashArray) && obj.strokeDashArray.length > 0 ? 'dashed-line' : 'line',
        name: obj.name || 'Line',
        x: pos.x,
        y: pos.y,
        w,
        h,
        rotation,
        opacity,
        visible: true,
        locked: false,
        fill: stroke,
        stroke,
        strokeWidth: sw,
        radius: 0,
      });
      continue;
    }

    if (rawType === 'path' && obj.path) {
      const w = Math.max(16, Math.round(Number(obj.width || 120) * Math.abs(scaleX)));
      const h = Math.max(16, Math.round(Number(obj.height || 120) * Math.abs(scaleY)));
      const pos = resolveFabricTopLeft(obj, w, h, parentOffset.x, parentOffset.y);
      const fillInfo = parseFabricColor(obj.fill, '#2563eb');
      const stroke = typeof obj.stroke === 'string' ? obj.stroke : 'transparent';
      const strokeWidth = typeof obj.strokeWidth === 'number' ? obj.strokeWidth : 0;
      const d = fabricPathToString(obj.path);
      if (d) {
        const vbW = Math.max(1, Number(obj.width || 100));
        const vbH = Math.max(1, Number(obj.height || 100));
        const customSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}"><path d="${escapeXml(d)}" fill="${escapeXml(fillInfo.fill)}" stroke="${escapeXml(stroke === 'transparent' ? 'none' : stroke)}" stroke-width="${strokeWidth}"/></svg>`;
        layers.push({
          id: makeLayerId('svg', layers.length),
          kind: 'shape',
          shapeType: 'custom-svg',
          name: obj.name || 'Vector Path',
          x: pos.x,
          y: pos.y,
          w,
          h,
          rotation,
          opacity,
          visible: true,
          locked: false,
          fill: fillInfo.fill,
          stroke,
          strokeWidth,
          radius: 0,
          customSvg,
        });
      }
      continue;
    }

    if (
      rawType === 'rect' ||
      rawType === 'circle' ||
      rawType === 'ellipse' ||
      rawType === 'triangle' ||
      rawType === 'polygon' ||
      rawType === 'polyline'
    ) {
      const rawW =
        rawType === 'circle' && typeof obj.radius === 'number'
          ? obj.radius * 2
          : rawType === 'ellipse' && typeof obj.rx === 'number'
            ? obj.rx * 2
            : Number(obj.width || 120);
      const rawH =
        rawType === 'circle' && typeof obj.radius === 'number'
          ? obj.radius * 2
          : rawType === 'ellipse' && typeof obj.ry === 'number'
            ? obj.ry * 2
            : Number(obj.height || 120);
      const w = Math.max(8, Math.round(rawW * Math.abs(scaleX)));
      const h = Math.max(8, Math.round(rawH * Math.abs(scaleY)));
      const pos = resolveFabricTopLeft(obj, w, h, parentOffset.x, parentOffset.y);
      const fillInfo = parseFabricColor(obj.fill, 'transparent');
      const stroke = typeof obj.stroke === 'string' && obj.stroke ? obj.stroke : 'transparent';
      const strokeWidth = typeof obj.strokeWidth === 'number' ? obj.strokeWidth : 0;
      if (fillInfo.fill === 'transparent' && strokeWidth === 0) continue;

      const shapeType =
        rawType === 'circle' || rawType === 'ellipse'
          ? 'circle'
          : rawType === 'triangle'
            ? 'triangle'
            : rawType === 'polygon' && Array.isArray(obj.points) && obj.points.length === 10
              ? 'star'
              : rawType === 'polygon' && Array.isArray(obj.points) && obj.points.length === 6
                ? 'hexagon'
                : 'rect';
      if (meta.accent === '#2563eb' && fillInfo.fill !== 'transparent' && fillInfo.fill.toLowerCase() !== '#ffffff') {
        meta.accent = fillInfo.fill;
      }

      layers.push({
        id: makeLayerId('sh', layers.length),
        kind: 'shape',
        shapeType,
        name: obj.name || (shapeType === 'circle' ? 'Circle' : 'Shape'),
        x: pos.x,
        y: pos.y,
        w,
        h,
        rotation,
        opacity,
        visible: true,
        locked: false,
        fill: fillInfo.fill,
        ...(fillInfo.fillEnd
          ? { fillEnd: fillInfo.fillEnd, fillGradientAngle: fillInfo.fillGradientAngle ?? 135 }
          : {}),
        stroke,
        strokeWidth,
        radius: rawType === 'rect' ? Math.round(Number(obj.rx || obj.ry || 0) * Math.abs(scaleX)) : 0,
      });
    }
  }
}

function extractFabricPages(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // Multi-page format: { pages: [{ objects, background, width, height }] }
  if (Array.isArray(raw.pages) && raw.pages.length > 0 && raw.pages.some((p) => Array.isArray(p?.objects) || Array.isArray(p?.canvas?.objects))) {
    return raw.pages.slice(0, 8).map((p) => {
      const c = p.canvas || p.json || p.state || p;
      return {
        objects: Array.isArray(c.objects) ? c.objects : [],
        background: c.background ?? c.backgroundColor ?? p.background ?? raw.background,
        width: Number(c.width || p.width || raw.width || 1080),
        height: Number(c.height || p.height || raw.height || 1080),
        name: p.name || p.title,
      };
    });
  }

  // Wrapped single-page format: { canvas | json | state | data | design | fabric: { objects: [...] } }
  const inner = raw.canvas || raw.json || raw.state || raw.data || raw.design || raw.fabric || raw;
  const parsedInner =
    typeof inner === 'string'
      ? (() => {
          try {
            return JSON.parse(inner);
          } catch {
            return null;
          }
        })()
      : inner;

  if (parsedInner && Array.isArray(parsedInner.objects)) {
    return [
      {
        objects: parsedInner.objects,
        background: parsedInner.background ?? parsedInner.backgroundColor ?? raw.background ?? raw.backgroundColor,
        width: Number(
          parsedInner.width ||
            raw.width ||
            raw.size?.width ||
            parsedInner.clipPath?.width ||
            1080,
        ),
        height: Number(
          parsedInner.height ||
            raw.height ||
            raw.size?.height ||
            parsedInner.clipPath?.height ||
            1080,
        ),
        name: raw.name || raw.title,
      },
    ];
  }

  return null;
}

function convertOpenDesignEntry(raw, fallbackSlug, sourceDir, fileDir, opts, ctx) {
  const fabricPages = extractFabricPages(raw);
  if (!fabricPages || fabricPages.length === 0) return null;

  const width = Math.max(100, Math.round(fabricPages[0].width || 1080));
  const height = Math.max(100, Math.round(fabricPages[0].height || 1080));
  const rawSlug = slugify(raw.id || raw.slug || raw.name || raw.title || fallbackSlug);
  const id = rawSlug.startsWith('opendesign-') ? rawSlug : `opendesign-${rawSlug}`;
  const title = String(raw.title || raw.name || humanizeSlug(fallbackSlug)).trim();
  const rawTags = [
    ...(Array.isArray(raw.tags) ? raw.tags : []),
    raw.category,
    raw.type,
    'opendesign',
  ].filter(Boolean);
  const category = mapCategory(raw.category || raw.type, rawSlug, title, rawTags, width, height);

  const meta = { accent: '#2563eb', hasRasterImages: false };
  const pages = fabricPages.map((fp, idx) => {
    const background = parseFabricBackground(fp.background);
    const layers = [];
    convertFabricObjects(
      fp.objects,
      layers,
      { x: 0, y: 0 },
      sourceDir,
      fileDir,
      opts,
      ctx,
      meta,
    );
    return {
      id: `page-${idx + 1}`,
      name: fp.name || (fabricPages.length > 1 ? `Page ${idx + 1}` : title),
      width: Math.max(100, Math.round(fp.width || width)),
      height: Math.max(100, Math.round(fp.height || height)),
      background,
      layers,
    };
  });

  if (pages.every((p) => p.layers.length === 0)) {
    ctx.skipStats.malformed += 1;
    return null;
  }

  return {
    id,
    title,
    category,
    width,
    height,
    source: 'OpenDesign',
    sourceRawId: rawSlug,
    hasRasterImages: meta.hasRasterImages,
    tags: buildSearchTags(category, rawTags),
    accent: meta.accent,
    bg: pages[0].background.colorA,
    pageCount: pages.length,
    document: {
      schemaVersion: 2,
      templateId: id,
      activePageId: pages[0].id,
      pages,
    },
  };
}

function loadAllFromOpenDesign(sourceDir, opts, ctx) {
  const jsonFiles = walkJsonFiles(sourceDir);
  if (jsonFiles.length === 0) {
    ctx.warnings.push(`[opendesign] No JSON template files found under ${sourceDir}`);
    return;
  }

  for (const filePath of jsonFiles) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      ctx.skipStats.errors += 1;
      ctx.warnings.push(`[opendesign:${path.relative(sourceDir, filePath)}] Invalid JSON skipped: ${err.message}`);
      continue;
    }

    const relSlug = slugify(
      path.relative(sourceDir, filePath).replace(/\.json$/i, '').replace(/[\\/]+/g, '-'),
    );
    const fileDir = path.dirname(filePath);

    // Handle array of templates inside one JSON file (or { templates: [...] })
    const candidates = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.templates)
        ? parsed.templates
        : [parsed];

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const candidate = candidates[idx];
      if (!candidate || typeof candidate !== 'object') continue;
      // Ignore non-Fabric config JSON files cleanly
      if (!extractFabricPages(candidate)) continue;
      ctx.scanned += 1;
      try {
        const fallback = candidates.length > 1 ? `${relSlug}-${idx + 1}` : relSlug;
        const item = convertOpenDesignEntry(candidate, fallback, sourceDir, fileDir, opts, ctx);
        if (item) ctx.addItem(item);
      } catch (err) {
        ctx.skipStats.errors += 1;
        ctx.warnings.push(`[opendesign:${relSlug}] Error: ${err.message}`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 5b. MARKETIFYALL (SCENIFY SDK JSON) ADAPTER
// ---------------------------------------------------------------------------

function decodeSvgDataUri(src) {
  if (typeof src !== 'string') return null;
  if (src.startsWith('data:image/svg+xml;base64,')) {
    try {
      return Buffer.from(src.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8');
    } catch {
      return null;
    }
  }
  if (src.startsWith('data:image/svg+xml;charset=utf-8,') || src.startsWith('data:image/svg+xml,')) {
    try {
      const comma = src.indexOf(',');
      return decodeURIComponent(src.slice(comma + 1));
    } catch {
      return null;
    }
  }
  return null;
}

function convertMarketifyallEntry(tpl, usedIds, ctx) {
  if (!tpl || !tpl.json) {
    ctx.skipStats.malformed += 1;
    return null;
  }

  let parsed;
  try {
    parsed = typeof tpl.json === 'string' ? JSON.parse(tpl.json) : tpl.json;
  } catch (err) {
    ctx.skipStats.errors += 1;
    ctx.warnings.push(`[marketifyall:${tpl.id || tpl.name}] Broken JSON skipped: ${err.message}`);
    return null;
  }

  const objects = Array.isArray(parsed?.objects) ? parsed.objects : [];
  if (objects.length === 0) {
    ctx.skipStats.malformed += 1;
    return null;
  }

  // Strictly skip any template relying on external/missing image assets
  for (const obj of objects) {
    const src = obj?.metadata?.src || obj?.src || '';
    if (typeof src === 'string' && src.trim() && !src.startsWith('data:')) {
      ctx.skipStats.externalAsset += 1;
      return null;
    }
  }

  const bgObj = objects.find((o) => String(o?.type || '').toLowerCase() === 'background');
  const width = Math.max(
    100,
    Math.round(Number(tpl.width || bgObj?.metadata?.width || bgObj?.width || 1080)),
  );
  const height = Math.max(
    100,
    Math.round(Number(tpl.height || bgObj?.metadata?.height || bgObj?.height || 1080)),
  );

  const rawTitle = String(tpl.name || 'Untitled Template').trim();
  const baseSlug = slugify(rawTitle);
  let id = `marketifyall-${baseSlug}`;
  if (usedIds.has(id)) {
    id = `marketifyall-${baseSlug}-${slugify(String(tpl.id || '')).slice(0, 6)}`;
  }
  usedIds.add(id);

  const rawBgFill = bgObj?.metadata?.fill || bgObj?.fill || '#ffffff';
  const background = parseFabricBackground(rawBgFill);
  const layers = [];
  let accent = '#2563eb';
  let hasRasterImages = false;

  for (const obj of objects) {
    if (!obj || typeof obj !== 'object') continue;
    const t = String(obj.type || '').toLowerCase();
    if (t === 'background') continue;

    const meta = obj.metadata || {};
    const scaleX = typeof obj.scaleX === 'number' ? obj.scaleX : 1;
    const scaleY = typeof obj.scaleY === 'number' ? obj.scaleY : 1;
    const rotation = Math.round(Number(obj.angle || 0));
    const opacity = clampOpacity(obj.opacity);

    if (t === 'statictext' || t === 'text' || t === 'textbox' || t === 'i-text') {
      const text = String(meta.text ?? obj.text ?? '');
      if (!text.trim()) continue;
      const fontSize = Math.max(10, Math.round(Number(meta.fontSize ?? obj.fontSize ?? 36) * Math.abs(scaleY)));
      const w = Math.max(24, Math.round(Number(obj.width || fontSize * 6) * Math.abs(scaleX)));
      const h = Math.max(20, Math.round(Number(obj.height || fontSize * 1.4) * Math.abs(scaleY)));
      const pos = resolveFabricTopLeft(obj, w, h, 0, 0);
      const colorInfo = parseFabricColor(meta.fill ?? obj.fill, '#0f172a');
      const fwRaw = meta.fontWeight ?? obj.fontWeight;
      const fontWeight =
        fwRaw === 'bold' ? 800 : fwRaw === 'normal' ? 500 : Number(fwRaw) || 600;
      const charSpacing = Number(meta.charSpacing ?? obj.charSpacing ?? 0);
      const letterSpacing = charSpacing ? Number(((charSpacing / 1000) * fontSize).toFixed(2)) : 0;
      const lineHeight = Number(meta.lineheight ?? meta.lineHeight ?? obj.lineHeight ?? 1.18) || 1.18;
      const align = meta.textAlign ?? obj.textAlign;

      if (
        accent === '#2563eb' &&
        colorInfo.fill.toLowerCase() !== '#ffffff' &&
        colorInfo.fill.toLowerCase() !== '#000000' &&
        colorInfo.fill !== 'rgba(0,0,0,1)' &&
        colorInfo.fill !== 'rgba(255,255,255,1)'
      ) {
        accent = colorInfo.fill;
      }

      layers.push({
        id: makeLayerId('txt', layers.length),
        kind: 'text',
        name: text.replace(/\s+/g, ' ').trim().slice(0, 28) || 'Text',
        x: pos.x,
        y: pos.y,
        w,
        h,
        rotation,
        opacity,
        visible: true,
        locked: false,
        text,
        fontFamily: mapFontFamily(meta.fontFamily ?? obj.fontFamily),
        fontSize,
        fontWeight,
        fontStyle: (meta.fontStyle ?? obj.fontStyle) === 'italic' ? 'italic' : 'normal',
        textDecoration: meta.underline || obj.underline ? 'underline' : 'none',
        textAlign: align === 'center' || align === 'right' ? align : 'left',
        lineHeight,
        letterSpacing,
        color: colorInfo.fill,
      });
      continue;
    }

    if (t === 'staticimage' || t === 'image') {
      const src = String(meta.src ?? obj.src ?? '').trim();
      if (!src) continue;
      const w = Math.max(12, Math.round(Number(obj.width || 200) * Math.abs(scaleX)));
      const h = Math.max(12, Math.round(Number(obj.height || 200) * Math.abs(scaleY)));
      const pos = resolveFabricTopLeft(obj, w, h, 0, 0);

      const decodedSvg = decodeSvgDataUri(src);
      if (decodedSvg) {
        layers.push({
          id: makeLayerId('svg', layers.length),
          kind: 'shape',
          shapeType: 'custom-svg',
          name: obj.name || 'Vector Graphic',
          x: pos.x,
          y: pos.y,
          w,
          h,
          rotation,
          opacity,
          visible: true,
          locked: false,
          fill: 'transparent',
          stroke: 'transparent',
          strokeWidth: 0,
          radius: 0,
          customSvg: decodedSvg,
        });
      } else if (src.startsWith('data:image/')) {
        hasRasterImages = true;
        layers.push({
          id: makeLayerId('img', layers.length),
          kind: 'image',
          name: obj.name || 'Embedded Image',
          x: pos.x,
          y: pos.y,
          w,
          h,
          rotation,
          opacity,
          visible: true,
          locked: false,
          src,
          fit: 'cover',
          radius: 0,
          ...(obj.flipX ? { flipH: true } : {}),
          ...(obj.flipY ? { flipV: true } : {}),
        });
      }
      continue;
    }
  }

  if (layers.length === 0) {
    ctx.skipStats.malformed += 1;
    return null;
  }

  const category = mapCategory('', baseSlug, rawTitle, ['marketifyall'], width, height);
  const pages = [
    {
      id: 'page-1',
      name: rawTitle,
      width,
      height,
      background,
      layers,
    },
  ];

  return {
    id,
    title: rawTitle,
    category,
    width,
    height,
    source: 'Marketifyall',
    sourceRawId: String(tpl.id || baseSlug),
    hasRasterImages,
    tags: buildSearchTags(category, ['marketifyall', baseSlug.replace(/-/g, ' ')]),
    accent,
    bg: background.colorA,
    pageCount: 1,
    document: {
      schemaVersion: 2,
      templateId: id,
      activePageId: 'page-1',
      pages,
    },
  };
}

function loadAllFromMarketifyall(sourceDir, _opts, ctx) {
  const tplJsonPath = path.join(sourceDir, 'public/data/template.json');
  if (!fs.existsSync(tplJsonPath)) {
    ctx.warnings.push(`[marketifyall] Missing public/data/template.json in ${sourceDir}`);
    return;
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(tplJsonPath, 'utf8'));
  } catch (err) {
    ctx.skipStats.errors += 1;
    ctx.warnings.push(`[marketifyall] Failed to parse template.json: ${err.message}`);
    return;
  }

  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
  const usedIds = new Set();
  for (const tpl of list) {
    ctx.scanned += 1;
    try {
      const item = convertMarketifyallEntry(tpl, usedIds, ctx);
      if (item) ctx.addItem(item);
    } catch (err) {
      ctx.skipStats.errors += 1;
      ctx.warnings.push(`[marketifyall:${tpl?.id || tpl?.name}] Error: ${err.message}`);
    }
  }
}

function detectSourceKind(sourceDir) {
  if (fs.existsSync(path.join(sourceDir, 'src/lib/templates/collection-v07.ts'))) {
    return 'canvix';
  }
  if (fs.existsSync(path.join(sourceDir, 'apps/editor/public/templates'))) {
    return 'opentempl';
  }
  if (fs.existsSync(path.join(sourceDir, 'public/data/template.json'))) {
    return 'marketifyall';
  }
  return 'opendesign';
}

// ---------------------------------------------------------------------------
// 6. CURATED LISTS, MERGE PIPELINE & OUTPUT
// ---------------------------------------------------------------------------

const CURATED_CANVIX_SLUGS = new Set([
  'realestate-new-listing',
  'no-excuses-bootcamp',
  'restaurant-special',
  'fashion-lookbook',
  'podcast-quote-card',
  'modern-business-card',
  'wedding-invitation',
  'gift-certificate',
  'yt-gaming-thumb',
  'yt-tech-review',
  'yt-vlog-thumb',
  'yt-tutorial-thumb',
  'concert-poster',
  'cafe-menu',
  'investor-pitch',
  'product-launch-deck',
]);

const CURATED_OPENTEMPL_IDS = new Set([
  'bauhaus-room-for-light',
  'bauhaus-checker-warp',
  'dark-summit-poster',
  'aura-festival-poster',
  'bauhaus-dot-grid',
  'bauhaus-shapes-carousel',
  'brutalist-redacted',
  'aura-slow-hours-carousel',
  'food-menu-cafe-nord',
  'academic-orbit-lecture',
  'bauhaus-workshop-deck',
  'corporate-investor-update',
]);

function dirSizeBytes(dirPath) {
  let total = 0;
  let maxFile = { file: '', bytes: 0 };
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const sz = fs.statSync(full).size;
        total += sz;
        if (sz > maxFile.bytes) {
          maxFile = { file: path.relative(OUT_DIR, full), bytes: sz };
        }
      }
    }
  };
  walk(dirPath);
  return { total, maxFile };
}

function readExistingCatalog() {
  const indexPath = path.join(OUT_DIR, 'templates-index.json');
  if (!fs.existsSync(indexPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readThumbPayloadForPack(thumbRelPath) {
  const full = path.join(OUT_DIR, thumbRelPath);
  if (!fs.existsSync(full)) return null;
  if (thumbRelPath.toLowerCase().endsWith('.svg')) {
    return fs.readFileSync(full, 'utf8');
  }
  const ext = path.extname(thumbRelPath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const incrementalMerge = opts.sources.length > 0;

  const existingIndex = incrementalMerge ? readExistingCatalog() : [];
  const existingById = new Map(existingIndex.map((e) => [e.id, e]));

  const converted = [];
  const seenIds = new Set();

  const ctx = {
    scanned: 0,
    warnings: [],
    assetQueue: new Map(), // relOut -> absolute source file
    skipStats: {
      errors: 0,
      malformed: 0,
      duplicates: 0,
      existing: 0,
      externalAsset: 0,
    },
    stats: {
      bundledImages: 0,
      imagePlaceholders: 0,
      qrMapped: 0,
    },
    addItem(item) {
      if (seenIds.has(item.id)) {
        ctx.skipStats.duplicates += 1;
        return;
      }
      if (incrementalMerge && !opts.overwrite && existingById.has(item.id)) {
        ctx.skipStats.existing += 1;
        return;
      }
      seenIds.add(item.id);
      converted.push(item);
    },
  };

  if (incrementalMerge) {
    for (const srcPath of opts.sources) {
      const kind = detectSourceKind(srcPath);
      console.log(`Incremental merge from "${srcPath}" (detected adapter: ${kind})...`);
      if (kind === 'canvix') {
        loadAllFromCanvix(srcPath, opts, ctx);
      } else if (kind === 'opentempl') {
        loadAllFromOpenTempl(srcPath, opts, ctx);
      } else if (kind === 'marketifyall') {
        loadAllFromMarketifyall(srcPath, opts, ctx);
      } else {
        loadAllFromOpenDesign(srcPath, opts, ctx);
      }
    }
  } else {
    if (fs.existsSync(DEFAULT_CANVIX_DIR)) {
      loadAllFromCanvix(DEFAULT_CANVIX_DIR, opts, ctx);
    } else {
      ctx.warnings.push(`Canvix source directory not found: ${DEFAULT_CANVIX_DIR}`);
    }
    if (fs.existsSync(DEFAULT_OPENTEMPL_DIR)) {
      loadAllFromOpenTempl(DEFAULT_OPENTEMPL_DIR, opts, ctx);
    } else {
      ctx.warnings.push(`OpenTempl source directory not found: ${DEFAULT_OPENTEMPL_DIR}`);
    }
  }

  // ---- Prepare output directories ----
  if (!incrementalMerge) {
    fs.rmSync(OUT_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(OUT_ITEMS_DIR, { recursive: true });
  fs.mkdirSync(OUT_THUMBS_DIR, { recursive: true });
  fs.mkdirSync(OUT_PACKS_DIR, { recursive: true });

  // ---- Copy bundled image assets (deduplicated) ----
  let assetsCopied = 0;
  for (const [relOut, absSrc] of ctx.assetQueue.entries()) {
    const dest = path.join(OUT_DIR, relOut);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(absSrc, dest);
    assetsCopied += 1;
  }

  // ---- Write newly converted items & thumbnails ----
  const newEntries = [];
  let svgThumbCount = 0;
  let jpgThumbCount = 0;

  for (const item of converted) {
    const relFile = `items/${item.id}.json`;
    const payload = {
      id: item.id,
      title: item.title,
      category: item.category,
      width: item.width,
      height: item.height,
      source: item.source,
      tags: item.tags,
      document: item.document,
    };
    fs.writeFileSync(path.join(OUT_DIR, relFile), JSON.stringify(payload));

    const firstPage = item.document.pages[0];
    const svgMarkup = renderThumbnailSvg(firstPage);
    let relThumb = `thumbs/${item.id}.svg`;
    const otJpgPath =
      item.source === 'OpenTempl' && item.opentemplThumbsDir
        ? path.join(item.opentemplThumbsDir, `${item.sourceRawId}.jpg`)
        : '';

    const preferJpgThumb =
      otJpgPath &&
      fs.existsSync(otJpgPath) &&
      (item.hasRasterImages || Buffer.byteLength(svgMarkup, 'utf8') > 45 * 1024);

    if (preferJpgThumb) {
      relThumb = `thumbs/${item.id}.jpg`;
      fs.copyFileSync(otJpgPath, path.join(OUT_DIR, relThumb));
      jpgThumbCount += 1;
    } else {
      fs.writeFileSync(path.join(OUT_DIR, relThumb), svgMarkup);
      svgThumbCount += 1;
    }

    const firstText = firstPage.layers
      .filter((l) => l.kind === 'text' && (l.text || '').trim().length > 1)
      .sort((a, b) => (b.fontSize || 0) - (a.fontSize || 0))[0];
    const shapeColors = Array.from(
      new Set(
        firstPage.layers
          .filter((l) => l.kind === 'shape' && l.fill && l.fill !== 'transparent')
          .map((l) => l.fill),
      ),
    ).slice(0, 3);

    newEntries.push({
      id: item.id,
      title: item.title,
      category: item.category,
      width: item.width,
      height: item.height,
      source: item.source,
      file: relFile,
      thumb: relThumb,
      tags: item.tags,
      accent: item.accent,
      bg: firstPage.background.colorA,
      bgEnd:
        firstPage.background.mode === 'linear' || firstPage.background.mode === 'radial'
          ? firstPage.background.colorB
          : undefined,
      ink: firstText?.color || '#0f172a',
      headline: firstText
        ? String(firstText.text).replace(/\s+/g, ' ').trim().slice(0, 26)
        : item.title,
      swatches: shapeColors,
      pageCount: item.pageCount,
    });
  }

  // ---- Merge index entries (preserve existing entries during --source merge) ----
  let mergedEntries;
  if (incrementalMerge) {
    const map = new Map(existingIndex.map((e) => [e.id, e]));
    for (const entry of newEntries) {
      if (opts.overwrite || !map.has(entry.id)) {
        map.set(entry.id, entry);
      }
    }
    mergedEntries = Array.from(map.values());
  } else {
    mergedEntries = newEntries;
  }

  // ---- Rebuild category thumbnail packs across the full merged index ----
  const packsByCategory = new Map();
  const featuredPack = {};
  const featuredPickedByCat = new Map();

  for (const entry of mergedEntries) {
    const thumbData = entry.thumb ? readThumbPayloadForPack(entry.thumb) : null;
    if (!thumbData) continue;

    const catKey = String(entry.category || 'social').toLowerCase();
    if (!packsByCategory.has(catKey)) packsByCategory.set(catKey, {});
    packsByCategory.get(catKey)[entry.id] = thumbData;

    const picked = featuredPickedByCat.get(catKey) || { sources: new Set(), count: 0 };
    const srcKey = String(entry.source || 'Studio').toLowerCase();
    if (picked.count < 2 && (!picked.sources.has(srcKey) || picked.count === 0)) {
      featuredPack[entry.id] = thumbData;
      picked.sources.add(srcKey);
      picked.count += 1;
      featuredPickedByCat.set(catKey, picked);
    }
  }

  fs.writeFileSync(path.join(OUT_PACKS_DIR, 'featured.json'), JSON.stringify(featuredPack));
  for (const [catKey, packObj] of packsByCategory.entries()) {
    fs.writeFileSync(path.join(OUT_PACKS_DIR, `${catKey}.json`), JSON.stringify(packObj));
  }

  fs.writeFileSync(
    path.join(OUT_DIR, 'templates-index.json'),
    JSON.stringify(mergedEntries),
  );

  // Mirror to public/dist-templates so Vite dev/preview/build serves them out of the box
  fs.rmSync(PUBLIC_MIRROR_DIR, { recursive: true, force: true });
  fs.cpSync(OUT_DIR, PUBLIC_MIRROR_DIR, { recursive: true });

  // ---- Validate all generated JSON & thumbnail files ----
  const parsedIndex = JSON.parse(
    fs.readFileSync(path.join(OUT_DIR, 'templates-index.json'), 'utf8'),
  );
  for (const entry of parsedIndex) {
    const parsedItem = JSON.parse(
      fs.readFileSync(path.join(OUT_DIR, entry.file), 'utf8'),
    );
    if (!parsedItem.document || !Array.isArray(parsedItem.document.pages)) {
      throw new Error(`Invalid template JSON structure in ${entry.file}`);
    }
    if (!entry.thumb || !fs.existsSync(path.join(OUT_DIR, entry.thumb))) {
      throw new Error(`Missing thumbnail file ${entry.thumb} for ${entry.id}`);
    }
  }

  // ---- Summary report ----
  const byCategory = {};
  const bySource = {};
  for (const e of mergedEntries) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    bySource[e.source] = (bySource[e.source] || 0) + 1;
  }

  const { total: totalBytes, maxFile } = dirSizeBytes(OUT_DIR);
  const indexBytes = fs.statSync(path.join(OUT_DIR, 'templates-index.json')).size;
  const totalSkipped =
    ctx.skipStats.errors +
    ctx.skipStats.malformed +
    ctx.skipStats.duplicates +
    ctx.skipStats.existing +
    ctx.skipStats.externalAsset;

  console.log(
    `\n${incrementalMerge ? 'Merged' : 'Converted'} ${newEntries.length} new templates (catalog total: ${mergedEntries.length}; scanned ${ctx.scanned}).`,
  );
  console.log(`Skipped:     ${totalSkipped} total`, ctx.skipStats);
  console.log('By source:  ', bySource);
  console.log('By category:', byCategory);
  console.log(
    `Assets:      ${assetsCopied} unique image files bundled (${ctx.stats.bundledImages} layers), ${ctx.stats.imagePlaceholders} placeholder slots, ${ctx.stats.qrMapped} QR vectors mapped`,
  );
  console.log(`New thumbs:  ${svgThumbCount} SVG, ${jpgThumbCount} JPG`);
  console.log(`Index size:  ${(indexBytes / 1024).toFixed(1)} KB`);
  console.log(
    `Total size:  ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB (largest file: ${maxFile.file} @ ${(maxFile.bytes / 1024).toFixed(1)} KB)`,
  );
  console.log(
    `Output:      ${path.relative(ROOT, OUT_DIR)} & ${path.relative(ROOT, PUBLIC_MIRROR_DIR)}`,
  );

  if (ctx.warnings.length > 0) {
    console.log(`\nLogged ${ctx.warnings.length} notes/adjustments:`);
    for (const w of ctx.warnings.slice(0, 20)) {
      console.log(`  - ${w}`);
    }
    if (ctx.warnings.length > 20) {
      console.log(`  ... and ${ctx.warnings.length - 20} more.`);
    }
  }
}

main();
