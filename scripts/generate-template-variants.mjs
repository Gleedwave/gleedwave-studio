#!/usr/bin/env node
/**
 * 10K-Scale Template Variant Generator (outside the production app bundle).
 *
 * Generates format-resize (1:1, 4:5, 9:16, 16:9, Letter) and curated
 * color/font theme variants from base templates into the R2 catalog layout:
 *   - templates/{id}.json
 *   - thumbs/{id}.webp  (optional via --with-thumbs)
 *   - index.json
 *
 * Generated files write to `r2-staging/scaled/` (gitignored) so thousands of
 * variants are uploaded straight to Cloudflare R2 without polluting Git.
 *
 * Usage:
 *   node scripts/generate-template-variants.mjs --limit 10000
 *   node scripts/generate-template-variants.mjs --source ./my-313-templates --limit 10000 --with-thumbs
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const SOURCE_DIR = path.resolve(
  ROOT,
  getArg('--source', 'public/dist-templates/templates'),
);
const OUT_DIR = path.resolve(ROOT, getArg('--out', 'r2-staging/scaled'));
const LIMIT = Math.max(1, Number(getArg('--limit', '10000')) || 10000);
const WITH_THUMBS = args.includes('--with-thumbs');

const FORMAT_VARIANTS = [
  { id: '1x1', aspect_ratio: '1:1', width: 1080, height: 1080, label: 'Square 1:1' },
  { id: '4x5', aspect_ratio: '4:5', width: 1080, height: 1350, label: 'Portrait 4:5' },
  { id: '9x16', aspect_ratio: '9:16', width: 1080, height: 1920, label: 'Vertical 9:16' },
  { id: '16x9', aspect_ratio: '16:9', width: 1920, height: 1080, label: 'Widescreen 16:9' },
  { id: 'letter', aspect_ratio: 'Letter', width: 1275, height: 1650, label: 'US Letter' },
];

const THEME_VARIANTS = [
  {
    id: 'midnight-cobalt',
    label: 'Midnight Cobalt',
    bgA: '#0b1120',
    bgB: '#1e3a8a',
    ink: '#f8fafc',
    subInk: '#cbd5e1',
    accent: '#38bdf8',
    headingFont: 'Syne, "Avenir Next", sans-serif',
    bodyFont: 'Inter, system-ui, sans-serif',
  },
  {
    id: 'editorial-sand',
    label: 'Editorial Sand',
    bgA: '#faf7f2',
    bgB: '#ece4d7',
    ink: '#1c1917',
    subInk: '#57534e',
    accent: '#d97706',
    headingFont: '"Playfair Display", Georgia, serif',
    bodyFont: '"DM Sans", system-ui, sans-serif',
  },
  {
    id: 'coastal-glass',
    label: 'Coastal Glass',
    bgA: '#042f2e',
    bgB: '#0f766e',
    ink: '#f0fdfa',
    subInk: '#99f6e4',
    accent: '#2dd4bf',
    headingFont: '"Plus Jakarta Sans", system-ui, sans-serif',
    bodyFont: 'Inter, system-ui, sans-serif',
  },
  {
    id: 'arctic-minimal',
    label: 'Arctic Minimal',
    bgA: '#ffffff',
    bgB: '#e0f2fe',
    ink: '#0f172a',
    subInk: '#475569',
    accent: '#2563eb',
    headingFont: 'Outfit, system-ui, sans-serif',
    bodyFont: 'Inter, system-ui, sans-serif',
  },
  {
    id: 'ember-bold',
    label: 'Ember Bold',
    bgA: '#1c1917',
    bgB: '#7c2d12',
    ink: '#fff7ed',
    subInk: '#fed7aa',
    accent: '#f97316',
    headingFont: '"Bebas Neue", Impact, sans-serif',
    bodyFont: '"DM Sans", system-ui, sans-serif',
  },
  {
    id: 'studio-mono',
    label: 'Studio Mono',
    bgA: '#111318',
    bgB: '#1e293b',
    ink: '#f1f5f9',
    subInk: '#94a3b8',
    accent: '#60a5fa',
    headingFont: '"Space Grotesk", system-ui, sans-serif',
    bodyFont: '"JetBrains Mono", ui-monospace, monospace',
  },
  {
    id: 'botanical-sage',
    label: 'Botanical Sage',
    bgA: '#f0fdf4',
    bgB: '#dcfce7',
    ink: '#064e3b',
    subInk: '#047857',
    accent: '#059669',
    headingFont: 'Fraunces, Georgia, serif',
    bodyFont: 'Inter, system-ui, sans-serif',
  },
  {
    id: 'retro-sunset',
    label: 'Retro Sunset',
    bgA: '#fffbeb',
    bgB: '#fde68a',
    ink: '#451a03',
    subInk: '#92400e',
    accent: '#dc2626',
    headingFont: '"Abril Fatface", Georgia, serif',
    bodyFont: '"Plus Jakarta Sans", system-ui, sans-serif',
  },
];

function resizePageSmart(page, targetW, targetH) {
  const srcW = Math.max(1, page.width || 1080);
  const srcH = Math.max(1, page.height || 1080);
  const scale = Math.min(targetW / srcW, targetH / srcH);
  const offsetX = Math.round((targetW - srcW * scale) / 2);
  const offsetY = Math.round((targetH - srcH * scale) / 2);

  return {
    ...page,
    width: targetW,
    height: targetH,
    layers: (page.layers || []).map((layer) => {
      const next = {
        ...layer,
        x: Math.round((layer.x || 0) * scale + offsetX),
        y: Math.round((layer.y || 0) * scale + offsetY),
        w: Math.max(24, Math.round((layer.w || 100) * scale)),
        h: Math.max(16, Math.round((layer.h || 40) * scale)),
      };
      if (layer.kind === 'text' && typeof layer.fontSize === 'number') {
        next.fontSize = Math.max(12, Math.round(layer.fontSize * scale));
      }
      if (typeof layer.strokeWidth === 'number') {
        next.strokeWidth = Math.max(1, Math.round(layer.strokeWidth * scale));
      }
      return next;
    }),
  };
}

function applyThemeVariant(page, theme) {
  const maxTextSize = Math.max(
    24,
    ...(page.layers || [])
      .filter((l) => l.kind === 'text')
      .map((l) => Number(l.fontSize || 24)),
  );
  return {
    ...page,
    background: {
      ...(page.background || { texture: 'none', textureOpacity: 0.14 }),
      mode: 'linear',
      colorA: theme.bgA,
      colorB: theme.bgB,
      angle: 140,
    },
    layers: (page.layers || []).map((layer) => {
      if (layer.kind === 'text') {
        const isHeading = Number(layer.fontSize || 24) >= maxTextSize * 0.65;
        return {
          ...layer,
          color: layer.textBgEnabled ? '#ffffff' : isHeading ? theme.ink : theme.subInk,
          textBgColor: layer.textBgEnabled ? theme.accent : layer.textBgColor,
          fontFamily: isHeading ? theme.headingFont : theme.bodyFont,
        };
      }
      if (layer.kind === 'shape') {
        return {
          ...layer,
          fill: theme.accent,
          stroke: layer.stroke ? theme.accent : layer.stroke,
        };
      }
      return layer;
    }),
  };
}

function run() {
  if (!fs.existsSync(SOURCE_DIR)) {
    console.error(`[scale] Source directory not found: ${SOURCE_DIR}`);
    process.exit(1);
  }

  const baseFiles = fs
    .readdirSync(SOURCE_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const templatesDir = path.join(OUT_DIR, 'templates');
  const thumbsDir = path.join(OUT_DIR, 'thumbs');
  fs.mkdirSync(templatesDir, { recursive: true });
  fs.mkdirSync(thumbsDir, { recursive: true });

  const index = [];
  let generated = 0;

  for (const filename of baseFiles) {
    if (generated >= LIMIT) break;
    const raw = JSON.parse(fs.readFileSync(path.join(SOURCE_DIR, filename), 'utf8'));
    const baseId = raw.id || path.basename(filename, '.json');
    const doc = raw.document || raw;
    if (!Array.isArray(doc.pages) || doc.pages.length === 0) continue;

    for (const fmt of FORMAT_VARIANTS) {
      for (const theme of THEME_VARIANTS) {
        if (generated >= LIMIT) break;
        const variantId = `${baseId}--${fmt.id}--${theme.id}`;
        const nextDoc = {
          ...doc,
          schemaVersion: 2,
          templateId: variantId,
          pages: doc.pages.map((p) =>
            applyThemeVariant(resizePageSmart(p, fmt.width, fmt.height), theme),
          ),
        };
        const record = {
          id: variantId,
          title: `${raw.title || baseId} · ${theme.label}`,
          category: raw.category || 'Social',
          source: raw.source || 'Studio',
          width: fmt.width,
          height: fmt.height,
          aspect_ratio: fmt.aspect_ratio,
          type: raw.type === 'video' ? 'video' : 'static',
          document: nextDoc,
        };
        fs.writeFileSync(
          path.join(templatesDir, `${variantId}.json`),
          JSON.stringify(record),
        );
        index.push({
          id: variantId,
          title: record.title,
          category: record.category,
          tags: Array.from(
            new Set([
              ...(Array.isArray(raw.tags) ? raw.tags : []),
              fmt.aspect_ratio.toLowerCase(),
              theme.id,
              record.type,
            ]),
          ),
          aspect_ratio: fmt.aspect_ratio,
          thumb_url: `thumbs/${variantId}.webp`,
          type: record.type,
          width: fmt.width,
          height: fmt.height,
          source: record.source,
          file: `templates/${variantId}.json`,
          bg: theme.bgA,
          bgEnd: theme.bgB,
          accent: theme.accent,
          ink: theme.ink,
          pageCount: nextDoc.pages.length,
        });
        generated += 1;
      }
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, 'index.json'), JSON.stringify(index));
  console.log(
    `[scale] Generated ${generated} variants from ${baseFiles.length} base templates into ${OUT_DIR}`,
  );

  if (WITH_THUMBS) {
    execFileSync(
      'python3',
      [path.join(ROOT, 'scripts/render-thumbs.py'), templatesDir, thumbsDir, '--width', '480'],
      { stdio: 'inherit' },
    );
  }
}

run();
