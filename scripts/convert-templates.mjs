#!/usr/bin/env node
/**
 * Converts open-source MIT templates from Canvix and OpenTempl into
 * Gleedwave Canvas JSON format (schemaVersion: 2), with real lightweight
 * thumbnail previews and clean categorization.
 *
 * Usage:
 *   node scripts/convert-templates.mjs            # Convert all valid templates
 *   node scripts/convert-templates.mjs --curated  # Small ~28-template sample
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const CANVIX_DIR = path.join(ROOT, '_tmp_sources/canvix');
const OPENTEMPL_DIR = path.join(ROOT, '_tmp_sources/opentempl');
const OPENTEMPL_THUMBS_DIR = path.join(
  OPENTEMPL_DIR,
  'apps/editor/public/templates/thumbs',
);
const OUT_DIR = path.join(ROOT, 'dist-templates');
const OUT_ITEMS_DIR = path.join(OUT_DIR, 'items');
const OUT_THUMBS_DIR = path.join(OUT_DIR, 'thumbs');
const PUBLIC_MIRROR_DIR = path.join(ROOT, 'public/dist-templates');

const CURATED_ONLY = process.argv.includes('--curated');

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

  // 1. Thumbnails (1280x720 YouTube / video covers)
  if (
    c.includes('thumb') ||
    c === 'youtube' ||
    s.includes('thumb') ||
    t.includes('thumbnail') ||
    (width === 1280 && height === 720)
  ) {
    return 'Thumbnails';
  }

  // 2. Decks / Presentations (16:9 slide decks)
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

  // 3. Quotes (editorial quotes, statements, manifestos, affirmations)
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

  // 4. Cards / Marketing (business cards, invites, promos, ads, logos, banners, OG cards, docs/invoices/certs)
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
    // Keep tall poster-sized business/annual-report posters under Posters
    if (
      (width === 1123 && height === 1587) ||
      s.includes('poster') ||
      t.includes('poster')
    ) {
      return 'Posters';
    }
    // Keep vertical stories under Social even if tagged launch/business
    if (width === 1080 && height === 1920) {
      return 'Social';
    }
    return 'Cards';
  }

  // 5. Posters / Print (A4, Letter, flyers, event posters, menus, zines, magazines, programmes)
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
    // Vertical 1080x1920 stories stay in Social
    if (width === 1080 && height === 1920) {
      return 'Social';
    }
    return 'Posters';
  }

  // 6. Social (posts, carousels, stories, pins)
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

// ---------------------------------------------------------------------------
// 1. LIGHTWEIGHT SVG THUMBNAIL GENERATOR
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

  // Background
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
// 2. CANVIX LOADER & CONVERTER
// ---------------------------------------------------------------------------

function loadCanvixGraphics() {
  const utilsPath = path.join(CANVIX_DIR, 'src/lib/editor-utils.ts');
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
    document: {
      schemaVersion: 2,
      templateId: id,
      activePageId: pages[0].id,
      pages,
    },
  };
}

// ---------------------------------------------------------------------------
// 3. OPENTEMPL LOADER & CONVERTER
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

function convertOpenTemplTemplate(tpl, warnings, skipStats) {
  if (!tpl || !tpl.id || !tpl.name || !Array.isArray(tpl.pages) || tpl.pages.length === 0) {
    skipStats.malformed += 1;
    warnings.push(`[opentempl] Skipped malformed template (${tpl?.id || 'unknown'})`);
    return null;
  }

  const width = Math.round(tpl.width || 1080);
  const height = Math.round(tpl.height || 1080);
  const id = `opentempl-${tpl.id}`;
  const rawTags = [...(Array.isArray(tpl.tags) ? tpl.tags : []), tpl.vibe, tpl.category, 'opentempl'];
  const category = mapCategory(tpl.category, tpl.id, tpl.name, rawTags, width, height);

  // Skip templates that require external unbundled photo/art assets
  for (const p of tpl.pages) {
    for (const el of p.elements || []) {
      if (el?.type === 'image') {
        const assetId = String(el.assetId || '');
        if (!assetId.includes('tex/')) {
          skipStats.unbundledImage += 1;
          return null;
        }
      }
    }
  }

  // Keep up to 8 slides for multi-slide decks so payloads stay fast
  const rawPages = tpl.pages.slice(0, 8);
  if (tpl.pages.length > 8) {
    warnings.push(`[opentempl:${tpl.id}] Trimmed ${tpl.pages.length} slides to 8 for fast loading`);
  }

  let accent = '#2563eb';
  const pages = rawPages.map((p, pageIdx) => {
    const background = convertOpenTemplBackground(p.background);
    const layers = [];

    for (const el of p.elements || []) {
      if (!el) continue;

      if (el.type === 'image' && String(el.assetId || '').includes('tex/')) {
        background.texture = String(el.assetId).includes('halftone') ? 'dots' : 'paper';
        background.textureOpacity = Math.min(0.24, Math.max(0.1, (el.opacity || 0.3) * 0.4));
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
      } else {
        warnings.push(`[opentempl:${tpl.id}] Unsupported element type "${el.type}" skipped`);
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
    skipStats.malformed += 1;
    warnings.push(`[opentempl:${tpl.id}] Skipped empty template`);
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

// ---------------------------------------------------------------------------
// 4. MAIN PIPELINE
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

function main() {
  const warnings = [];
  const converted = [];
  const seenIds = new Set();
  const skipStats = {
    canvixErrors: 0,
    opentemplErrors: 0,
    unbundledImage: 0,
    malformed: 0,
    duplicates: 0,
  };

  // ---- Load ALL Canvix collections ----
  const graphics = loadCanvixGraphics();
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

  let canvixSourceCount = 0;
  for (const file of canvixFiles) {
    const full = path.join(CANVIX_DIR, 'src/lib/templates', file);
    if (!fs.existsSync(full)) {
      warnings.push(`Missing Canvix file: ${file}`);
      continue;
    }
    try {
      const defs = loadCanvixCollection(full, graphics);
      canvixSourceCount += defs.length;
      for (const def of defs) {
        if (CURATED_ONLY && !CURATED_CANVIX_SLUGS.has(def.slug)) continue;
        try {
          const item = convertCanvixTemplate(def, warnings);
          if (!item) {
            skipStats.malformed += 1;
            continue;
          }
          if (seenIds.has(item.id)) {
            skipStats.duplicates += 1;
            continue;
          }
          seenIds.add(item.id);
          converted.push(item);
        } catch (err) {
          skipStats.canvixErrors += 1;
          warnings.push(`[canvix:${def?.slug}] Error: ${err.message}`);
        }
      }
    } catch (err) {
      skipStats.canvixErrors += 1;
      warnings.push(`[canvix:${file}] Failed to load file: ${err.message}`);
    }
  }

  // ---- Load ALL OpenTempl vibe JSONs ----
  const otDir = path.join(OPENTEMPL_DIR, 'apps/editor/public/templates');
  const otFiles = fs.existsSync(otDir)
    ? fs
        .readdirSync(otDir)
        .filter((f) => f.endsWith('.json') && f !== 'index.json')
        .sort()
    : [];

  let otSourceCount = 0;
  for (const file of otFiles) {
    let arr;
    try {
      arr = JSON.parse(fs.readFileSync(path.join(otDir, file), 'utf8'));
    } catch (err) {
      skipStats.opentemplErrors += 1;
      warnings.push(`[opentempl:${file}] Broken JSON skipped: ${err.message}`);
      continue;
    }
    if (!Array.isArray(arr)) continue;
    otSourceCount += arr.length;

    for (const tpl of arr) {
      if (CURATED_ONLY && !CURATED_OPENTEMPL_IDS.has(tpl.id)) continue;
      try {
        const item = convertOpenTemplTemplate(tpl, warnings, skipStats);
        if (!item) continue;
        if (seenIds.has(item.id)) {
          skipStats.duplicates += 1;
          continue;
        }
        seenIds.add(item.id);
        converted.push(item);
      } catch (err) {
        skipStats.opentemplErrors += 1;
        warnings.push(`[opentempl:${tpl?.id}] Error: ${err.message}`);
      }
    }
  }

  // ---- Write dist-templates/ (items + thumbnails + category thumb packs + index) ----
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_ITEMS_DIR, { recursive: true });
  fs.mkdirSync(OUT_THUMBS_DIR, { recursive: true });
  const OUT_PACKS_DIR = path.join(OUT_DIR, 'thumbs-packs');
  fs.mkdirSync(OUT_PACKS_DIR, { recursive: true });

  const indexEntries = [];
  const packsByCategory = new Map();
  const featuredPack = {};
  const featuredPickedByCat = new Map();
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
    // Compact JSON for fast delivery and compact dist/ footprint
    fs.writeFileSync(path.join(OUT_DIR, relFile), JSON.stringify(payload));

    // Generate crisp real vector SVG thumbnail; if huge custom SVG (> 45 KB) and OpenTempl JPG exists, use lightweight JPG
    const firstPage = item.document.pages[0];
    const svgMarkup = renderThumbnailSvg(firstPage);
    let relThumb = `thumbs/${item.id}.svg`;
    let thumbDataUri = '';
    const otJpgPath =
      item.source === 'OpenTempl'
        ? path.join(OPENTEMPL_THUMBS_DIR, `${item.sourceRawId}.jpg`)
        : '';

    if (Buffer.byteLength(svgMarkup, 'utf8') > 45 * 1024 && otJpgPath && fs.existsSync(otJpgPath)) {
      relThumb = `thumbs/${item.id}.jpg`;
      fs.copyFileSync(otJpgPath, path.join(OUT_DIR, relThumb));
      const jpgBuf = fs.readFileSync(otJpgPath);
      thumbDataUri = `data:image/jpeg;base64,${jpgBuf.toString('base64')}`;
      jpgThumbCount += 1;
    } else {
      fs.writeFileSync(path.join(OUT_DIR, relThumb), svgMarkup);
      thumbDataUri = svgMarkup;
      svgThumbCount += 1;
    }

    const catKey = item.category.toLowerCase();
    if (!packsByCategory.has(catKey)) packsByCategory.set(catKey, {});
    packsByCategory.get(catKey)[item.id] = thumbDataUri;

    // Include up to 2 distinct-source samples per category in featured.json for instant Home load
    const picked = featuredPickedByCat.get(catKey) || { canvix: false, opentempl: false, count: 0 };
    const srcKey = item.source === 'Canvix' ? 'canvix' : 'opentempl';
    if (picked.count < 2 && (!picked[srcKey] || picked.count === 0)) {
      featuredPack[item.id] = thumbDataUri;
      picked[srcKey] = true;
      picked.count += 1;
      featuredPickedByCat.set(catKey, picked);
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

    indexEntries.push({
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

  // Write category thumbnail packs (1 HTTP request per category; avoids 24+ parallel image bursts)
  fs.writeFileSync(
    path.join(OUT_PACKS_DIR, 'featured.json'),
    JSON.stringify(featuredPack),
  );
  for (const [catKey, packObj] of packsByCategory.entries()) {
    fs.writeFileSync(
      path.join(OUT_PACKS_DIR, `${catKey}.json`),
      JSON.stringify(packObj),
    );
  }

  fs.writeFileSync(
    path.join(OUT_DIR, 'templates-index.json'),
    JSON.stringify(indexEntries),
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
  for (const e of indexEntries) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    bySource[e.source] = (bySource[e.source] || 0) + 1;
  }

  const { total: totalBytes, maxFile } = dirSizeBytes(OUT_DIR);
  const indexBytes = fs.statSync(path.join(OUT_DIR, 'templates-index.json')).size;
  const totalSkipped =
    skipStats.unbundledImage +
    skipStats.malformed +
    skipStats.canvixErrors +
    skipStats.opentemplErrors +
    skipStats.duplicates;

  console.log(`\nConverted ${indexEntries.length} templates successfully (scanned ${canvixSourceCount} Canvix + ${otSourceCount} OpenTempl = ${canvixSourceCount + otSourceCount} source entries).`);
  console.log(`Skipped:     ${totalSkipped} total`, skipStats);
  console.log('By source:  ', bySource);
  console.log('By category:', byCategory);
  console.log(`Thumbnails:  ${svgThumbCount} SVG, ${jpgThumbCount} JPG`);
  console.log(`Index size:  ${(indexBytes / 1024).toFixed(1)} KB`);
  console.log(`Total size:  ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB (largest file: ${maxFile.file} @ ${(maxFile.bytes / 1024).toFixed(1)} KB)`);
  console.log(`Output:      ${path.relative(ROOT, OUT_DIR)} & ${path.relative(ROOT, PUBLIC_MIRROR_DIR)}`);

  if (warnings.length > 0) {
    console.log(`\nLogged ${warnings.length} notes/adjustments:`);
    for (const w of warnings.slice(0, 20)) {
      console.log(`  - ${w}`);
    }
    if (warnings.length > 20) {
      console.log(`  ... and ${warnings.length - 20} more.`);
    }
  }
}

main();
