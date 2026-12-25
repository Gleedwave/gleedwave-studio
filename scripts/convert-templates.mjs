#!/usr/bin/env node
/**
 * Converts open-source MIT templates from Canvix and OpenTempl into
 * Gleedwave Canvas JSON format (schemaVersion: 2).
 *
 * Usage:
 *   node scripts/convert-templates.mjs            # Curated test batch (~26 templates)
 *   node scripts/convert-templates.mjs --all      # Convert all clean templates
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const CANVIX_DIR = path.join(ROOT, '_tmp_sources/canvix');
const OPENTEMPL_DIR = path.join(ROOT, '_tmp_sources/opentempl');
const OUT_DIR = path.join(ROOT, 'dist-templates');
const OUT_ITEMS_DIR = path.join(OUT_DIR, 'items');
const PUBLIC_MIRROR_DIR = path.join(ROOT, 'public/dist-templates');

const CONVERT_ALL = process.argv.includes('--all');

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
  if (f.includes('bebas') || f.includes('luckiest') || f.includes('impact') || f.includes('anton') || f.includes('syne')) return FONT_STACKS.display;
  if (f.includes('caveat') || f.includes('sacramento') || f.includes('pacifico') || f.includes('script') || f.includes('dancing')) return FONT_STACKS.script;
  if (f.includes('cormorant') || f.includes('playfair') || f.includes('fraunces') || f.includes('bodoni') || f.includes('instrument serif')) return FONT_STACKS.classicSerif;
  if (f.includes('lora') || f.includes('merriweather') || f.includes('georgia') || f.includes('serif') || f.includes('garamond') || f.includes('newsreader')) return FONT_STACKS.serif;
  if (f.includes('jost') || f.includes('outfit') || f.includes('poppins') || f.includes('space grotesk') || f.includes('bricolage')) return FONT_STACKS.geo;
  if (f.includes('quicksand') || f.includes('nunito') || f.includes('rubik')) return FONT_STACKS.humanist;
  if (f.includes('helvetica') || f.includes('geist') || f.includes('grotesk')) return FONT_STACKS.grotesk;
  return FONT_STACKS.sans;
}

function mapCategory(rawCategory, slug, width, height) {
  const c = String(rawCategory || '').toLowerCase();
  const s = String(slug || '').toLowerCase();
  if (c.includes('thumb') || s.includes('thumb') || (width === 1280 && height === 720)) return 'Thumbnails';
  if (c.includes('deck') || c.includes('presentation') || s.includes('deck') || s.includes('pitch') || (width === 1920 && height === 1080)) return 'Decks';
  if (c.includes('card') || s.includes('card') || s.includes('quote') || s.includes('invitation') || s.includes('certificate') || s.includes('resume') || c === 'doc') return 'Cards';
  if (c.includes('poster') || c.includes('print') || c.includes('event') || c.includes('menu') || s.includes('poster') || s.includes('flyer') || s.includes('menu')) return 'Posters';
  return 'Social';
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

// ---------------------------------------------------------------------------
// 1. CANVIX LOADER & CONVERTER
// ---------------------------------------------------------------------------

function loadCanvixGraphics() {
  const utilsPath = path.join(CANVIX_DIR, 'src/lib/editor-utils.ts');
  if (!fs.existsSync(utilsPath)) return new Map();
  const src = fs.readFileSync(utilsPath, 'utf8');
  const map = new Map();
  const re = /id:\s*'([^']+)'[\s\S]*?path:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    map.set(m[1], m[2]);
  }
  return map;
}

function loadCanvixCollection(filePath, graphicsMap) {
  const rawTs = fs.readFileSync(filePath, 'utf8');
  const exportMatch = /export\s+const\s+(\w+)/.exec(rawTs);
  if (!exportMatch) return [];
  const varName = exportMatch[1];

  // Strip local imports and TS type annotation on the exported template array
  const jsCode = rawTs
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?$/gm, '')
    .replace(/export\s+const\s+(\w+)\s*:\s*[^=]+=/g, 'const $1 =')
    .concat(`\nmodule.exports = ${varName};`);

  const transpiled = jsCode;

  const sandbox = {
    module: { exports: [] },
    exports: {},
    tx: (o = {}) => ({ __kind: 'text', ...o }),
    sh: (shape, o = {}) => ({ __kind: 'shape', shape, ...o }),
    ln: (o = {}) => ({ __kind: 'line', ...o }),
    st: (char, o = {}) => ({ __kind: 'sticker', char, ...o }),
    gr: (graphicId, o = {}) => ({
      __kind: 'graphic',
      graphicId,
      pathData: graphicsMap.get(graphicId) || graphicsMap.values().next().value || '',
      ...o,
    }),
  };

  vm.runInNewContext(transpiled, sandbox, { filename: filePath });
  return Array.isArray(sandbox.module.exports) ? sandbox.module.exports : [];
}

function convertCanvixTemplate(tpl, warnings) {
  const width = Math.round(tpl.width || 1080);
  const height = Math.round(tpl.height || 1080);
  const id = `canvix-${tpl.slug}`;
  const category = mapCategory(tpl.category, tpl.slug, width, height);

  const pages = (tpl.pages || []).map((p, pageIdx) => {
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
        layers.push({
          id: makeLayerId('txt', layers.length),
          kind: 'text',
          name: String(el.text || 'Text').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Text',
          x: Math.round(el.x || 0),
          y: Math.round(el.y || 0),
          w,
          h,
          rotation: Math.round(el.rotation || 0),
          opacity: clampOpacity(el.opacity),
          visible: true,
          locked: false,
          text: String(el.text ?? ''),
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
        // Skip empty invisible full-bleed transparent hitboxes
        if (fill === 'transparent' && strokeWidth === 0) continue;

        const shapeType =
          el.shape === 'ellipse'
            ? 'circle'
            : el.shape === 'triangle'
              ? 'triangle'
              : el.shape === 'star'
                ? 'star'
                : 'rect';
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

  if (pages.length === 0) return null;

  return {
    id,
    title: tpl.name,
    category,
    width,
    height,
    source: 'Canvix',
    tags: [tpl.category, category.toLowerCase(), 'canvix'].filter(Boolean),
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
// 2. OPENTEMPL LOADER & CONVERTER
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

function convertOpenTemplTemplate(tpl, warnings) {
  const width = Math.round(tpl.width || 1080);
  const height = Math.round(tpl.height || 1080);
  const id = `opentempl-${tpl.id}`;
  const category = mapCategory(tpl.category, tpl.id, width, height);

  // Skip templates with external unbundled photo assets (lib:art/... or lib:photo/...)
  for (const p of tpl.pages || []) {
    for (const el of p.elements || []) {
      if (el.type === 'image') {
        const assetId = String(el.assetId || '');
        if (!assetId.includes('tex/')) {
          warnings.push(
            `[opentempl:${tpl.id}] Skipped template (depends on unbundled image "${assetId}")`,
          );
          return null;
        }
      }
    }
  }

  // Cap huge decks cleanly if needed (keep up to 6 slides so JSON stays snappy)
  const rawPages = (tpl.pages || []).slice(0, 6);
  if ((tpl.pages || []).length > 6) {
    warnings.push(
      `[opentempl:${tpl.id}] Trimmed ${tpl.pages.length} slides to 6 for lightweight preview`,
    );
  }

  let accent = '#2563eb';
  const pages = rawPages.map((p, pageIdx) => {
    const background = convertOpenTemplBackground(p.background);
    const layers = [];

    for (const el of p.elements || []) {
      if (!el) continue;

      if (el.type === 'image' && String(el.assetId || '').includes('tex/')) {
        // Map OpenTempl's paper-fibre texture overlay to native Canvas paper texture
        background.texture = 'paper';
        background.textureOpacity = Math.min(0.24, Math.max(0.1, (el.opacity || 0.3) * 0.4));
        continue;
      }

      if (el.type === 'text') {
        const fontSize = Math.max(10, Math.round(el.fontSize || 36));
        const rawText = String(el.text ?? '');
        const text = el.uppercase ? rawText.toUpperCase() : rawText;
        // OpenTempl letterSpacing is 1/1000 em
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

  if (pages.length === 0) return null;

  return {
    id,
    title: tpl.name,
    category,
    width,
    height,
    source: 'OpenTempl',
    tags: [...(Array.isArray(tpl.tags) ? tpl.tags : []), tpl.vibe, 'opentempl'].filter(Boolean),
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
// 3. CURATED BATCH SELECTION & OUTPUT
// ---------------------------------------------------------------------------

const CURATED_CANVIX_SLUGS = new Set([
  // Social (4)
  'realestate-new-listing',
  'no-excuses-bootcamp',
  'restaurant-special',
  'fashion-lookbook',
  // Cards (4)
  'podcast-quote-card',
  'modern-business-card',
  'wedding-invitation',
  'gift-certificate',
  // Thumbnails (4)
  'yt-gaming-thumb',
  'yt-tech-review',
  'yt-vlog-thumb',
  'yt-tutorial-thumb',
  // Posters / Print (2)
  'concert-poster',
  'cafe-menu',
  // Decks (2)
  'investor-pitch',
  'product-launch-deck',
]);

const CURATED_OPENTEMPL_IDS = new Set([
  // Posters (4)
  'bauhaus-room-for-light',
  'bauhaus-checker-warp',
  'dark-summit-poster',
  'aura-festival-poster',
  // Social (4)
  'bauhaus-dot-grid',
  'bauhaus-shapes-carousel',
  'brutalist-redacted',
  'aura-slow-hours-carousel',
  // Cards / Menus (2)
  'food-menu-cafe-nord',
  'academic-orbit-lecture',
  // Decks (2)
  'bauhaus-workshop-deck',
  'corporate-investor-update',
]);

function main() {
  const warnings = [];
  const converted = [];

  // ---- Load Canvix ----
  const graphicsMap = loadCanvixGraphics();
  const canvixFiles = [
    'collection-v08-social.ts',
    'collection-v08-thumbnails.ts',
    'collection-v08-print.ts',
    'collection-v08-decks.ts',
    'collection-v08-docs.ts',
  ];

  const allCanvix = [];
  for (const file of canvixFiles) {
    const full = path.join(CANVIX_DIR, 'src/lib/templates', file);
    if (!fs.existsSync(full)) {
      warnings.push(`Missing Canvix file: ${file}`);
      continue;
    }
    const defs = loadCanvixCollection(full, graphicsMap);
    allCanvix.push(...defs);
  }

  let canvixPicked = 0;
  for (const def of allCanvix) {
    if (!CONVERT_ALL) {
      if (!CURATED_CANVIX_SLUGS.has(def.slug)) continue;
    }
    const item = convertCanvixTemplate(def, warnings);
    if (item) {
      converted.push(item);
      canvixPicked += 1;
    }
  }

  // If any curated slugs weren't found in Canvix, top up cleanly with first available print/card templates
  if (!CONVERT_ALL && canvixPicked < 14) {
    const usedIds = new Set(converted.map((c) => c.id));
    for (const def of allCanvix) {
      if (canvixPicked >= 14) break;
      const candidateId = `canvix-${def.slug}`;
      if (usedIds.has(candidateId)) continue;
      const item = convertCanvixTemplate(def, warnings);
      if (item) {
        converted.push(item);
        usedIds.add(candidateId);
        canvixPicked += 1;
      }
    }
  }

  // ---- Load OpenTempl ----
  const otDir = path.join(OPENTEMPL_DIR, 'apps/editor/public/templates');
  const otFiles = fs.existsSync(otDir)
    ? fs.readdirSync(otDir).filter((f) => f.endsWith('.json')).sort()
    : [];

  let otPicked = 0;
  const otCandidates = [];
  for (const file of otFiles) {
    const arr = JSON.parse(fs.readFileSync(path.join(otDir, file), 'utf8'));
    if (!Array.isArray(arr)) continue;
    for (const tpl of arr) {
      if (!CONVERT_ALL && !CURATED_OPENTEMPL_IDS.has(tpl.id)) {
        otCandidates.push(tpl);
        continue;
      }
      const item = convertOpenTemplTemplate(tpl, warnings);
      if (item) {
        converted.push(item);
        otPicked += 1;
      }
    }
  }

  // Top up OpenTempl if fewer than 12 in curated mode
  if (!CONVERT_ALL && otPicked < 12) {
    const usedIds = new Set(converted.map((c) => c.id));
    for (const tpl of otCandidates) {
      if (otPicked >= 12) break;
      if (usedIds.has(`opentempl-${tpl.id}`)) continue;
      const item = convertOpenTemplTemplate(tpl, warnings);
      if (item) {
        converted.push(item);
        usedIds.add(item.id);
        otPicked += 1;
      }
    }
  }

  // ---- Write dist-templates/ ----
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_ITEMS_DIR, { recursive: true });

  const indexEntries = [];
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
    fs.writeFileSync(path.join(OUT_DIR, relFile), JSON.stringify(payload, null, 2));

    const firstPage = item.document.pages[0];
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

  fs.writeFileSync(
    path.join(OUT_DIR, 'templates-index.json'),
    JSON.stringify(indexEntries, null, 2),
  );

  // Mirror to public/dist-templates so Vite dev/preview/build serves them out of the box
  fs.rmSync(PUBLIC_MIRROR_DIR, { recursive: true, force: true });
  fs.cpSync(OUT_DIR, PUBLIC_MIRROR_DIR, { recursive: true });

  // ---- Validate all generated JSON files ----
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
  }

  // ---- Summary report ----
  const byCategory = {};
  const bySource = {};
  for (const e of indexEntries) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    bySource[e.source] = (bySource[e.source] || 0) + 1;
  }

  console.log(`\nConverted ${indexEntries.length} templates successfully!`);
  console.log('By source:  ', bySource);
  console.log('By category:', byCategory);
  console.log(`Index:       ${path.relative(ROOT, path.join(OUT_DIR, 'templates-index.json'))}`);
  console.log(`Public copy: ${path.relative(ROOT, PUBLIC_MIRROR_DIR)}`);

  if (warnings.length > 0) {
    console.log(`\nLogged ${warnings.length} skipped/adjusted notes:`);
    for (const w of warnings.slice(0, 25)) {
      console.log(`  - ${w}`);
    }
    if (warnings.length > 25) {
      console.log(`  ... and ${warnings.length - 25} more.`);
    }
  }
}

main();
