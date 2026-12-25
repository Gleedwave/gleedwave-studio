#!/usr/bin/env node
/**
 * Migrates converted Studio templates into the Cloudflare R2 catalog layout:
 *   - templates/{id}.json
 *   - thumbs/{id}.webp   (480px wide)
 *   - index.json         (compact metadata for 10K-scale browsing & pagination)
 *
 * Also appends curated Short Video / Motion starter templates (`type: "video"`)
 * with Canvas layer animations and optional R2 background loop URLs.
 *
 * Usage:
 *   node scripts/migrate-templates-r2.mjs
 *   node scripts/migrate-templates-r2.mjs --source ./my-313-templates --out ./r2-staging
 *   node scripts/migrate-templates-r2.mjs --mirror-public
 *   node scripts/migrate-templates-r2.mjs --upload --bucket gleedwave-studio-assets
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
  getArg(
    '--source',
    fs.existsSync(path.join(ROOT, 'public/dist-templates/templates'))
      ? 'public/dist-templates/templates'
      : 'public/dist-templates/items',
  ),
);
const OUT_DIR = path.resolve(ROOT, getArg('--out', 'r2-staging'));
const MIRROR_PUBLIC = args.includes('--mirror-public');
const UPLOAD = args.includes('--upload');
const BUCKET = getArg('--bucket', process.env.R2_BUCKET || 'gleedwave-studio-assets');

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

export function inferAspectRatio(width, height) {
  const w = Math.max(1, Math.round(width || 1080));
  const h = Math.max(1, Math.round(height || 1080));
  const r = w / h;
  if (Math.abs(r - 1) < 0.04) return '1:1';
  if (Math.abs(r - 4 / 5) < 0.04) return '4:5';
  if (Math.abs(r - 9 / 16) < 0.05) return '9:16';
  if (Math.abs(r - 16 / 9) < 0.06) return '16:9';
  if (Math.abs(r - 3 / 4) < 0.05) return '3:4';
  if (Math.abs(r - 8.5 / 11) < 0.05 || Math.abs(r - 1 / 1.414) < 0.05) return 'Letter';
  const d = gcd(w, h);
  return `${Math.round(w / d)}:${Math.round(h / d)}`;
}

function buildMotionTemplates() {
  return [
    {
      id: 'studio-video-launch-reel',
      title: 'Product Launch Reel',
      category: 'Social',
      source: 'Studio',
      type: 'video',
      duration_sec: 6,
      video_url: 'videos/loops/ambient-cobalt-wave.mp4',
      tags: ['video', 'reel', 'launch', 'motion', '9:16'],
      document: {
        schemaVersion: 2,
        activePageId: 'page-reel-1',
        pages: [
          {
            id: 'page-reel-1',
            name: 'Launch Reel',
            width: 1080,
            height: 1920,
            durationSec: 6,
            backgroundVideo: {
              url: 'videos/loops/ambient-cobalt-wave.mp4',
              loop: true,
              muted: true,
              opacity: 0.42,
              playbackRate: 1,
            },
            background: {
              mode: 'linear',
              colorA: '#0b1120',
              colorB: '#1d4ed8',
              angle: 150,
              texture: 'dots',
              textureOpacity: 0.14,
            },
            layers: [
              {
                id: 'shape-halo',
                kind: 'shape',
                shapeType: 'circle',
                name: 'Aura Orb',
                x: 560,
                y: -140,
                w: 720,
                h: 720,
                rotation: 0,
                opacity: 0.25,
                visible: true,
                locked: false,
                fill: '#38bdf8',
                animation: { type: 'ken-burns', durationSec: 6, delaySec: 0 },
              },
              {
                id: 'txt-kicker',
                kind: 'text',
                name: 'Launch Pill',
                x: 110,
                y: 340,
                w: 440,
                h: 70,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: 'NEW RELEASE · 2026',
                fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                fontSize: 28,
                fontWeight: 700,
                textAlign: 'center',
                lineHeight: 1.2,
                letterSpacing: 2,
                color: '#e0f2fe',
                textBgEnabled: true,
                textBgColor: '#2563eb',
                textBgRadius: 999,
                textBgPaddingX: 24,
                textBgPaddingY: 12,
                animation: { type: 'fade', durationSec: 0.9, delaySec: 0.15 },
              },
              {
                id: 'txt-hero',
                kind: 'text',
                name: 'Hero Headline',
                x: 110,
                y: 520,
                w: 860,
                h: 520,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: 'Ship faster.\nCreate locally.',
                fontFamily: 'Syne, "Avenir Next", sans-serif',
                fontSize: 118,
                fontWeight: 800,
                textAlign: 'left',
                lineHeight: 1.05,
                letterSpacing: -2,
                color: '#ffffff',
                animation: { type: 'slide', durationSec: 1.1, delaySec: 0.4, direction: 'up' },
              },
              {
                id: 'txt-sub',
                kind: 'text',
                name: 'Subtitle',
                x: 110,
                y: 1100,
                w: 820,
                h: 220,
                rotation: 0,
                opacity: 0.9,
                visible: true,
                locked: false,
                text: 'Zero-GPU motion design, smart resize, and instant MP4 export right inside your browser.',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 42,
                fontWeight: 500,
                textAlign: 'left',
                lineHeight: 1.35,
                letterSpacing: 0,
                color: '#cbd5e1',
                animation: { type: 'typewriter', durationSec: 2.2, delaySec: 1.0 },
              },
            ],
          },
        ],
      },
    },
    {
      id: 'studio-video-kinetic-quote',
      title: 'Kinetic Quote Motion Card',
      category: 'Cards',
      source: 'Studio',
      type: 'video',
      duration_sec: 5,
      video_url: 'videos/loops/editorial-paper-drift.mp4',
      tags: ['video', 'quote', 'typewriter', 'editorial', '1:1'],
      document: {
        schemaVersion: 2,
        activePageId: 'page-quote-1',
        pages: [
          {
            id: 'page-quote-1',
            name: 'Kinetic Quote',
            width: 1080,
            height: 1080,
            durationSec: 5,
            backgroundVideo: {
              url: 'videos/loops/editorial-paper-drift.mp4',
              loop: true,
              muted: true,
              opacity: 0.25,
              playbackRate: 1,
            },
            background: {
              mode: 'linear',
              colorA: '#faf7f2',
              colorB: '#ece4d7',
              angle: 160,
              texture: 'paper',
              textureOpacity: 0.14,
            },
            layers: [
              {
                id: 'shape-bar',
                kind: 'shape',
                shapeType: 'line',
                name: 'Accent Bar',
                x: 110,
                y: 220,
                w: 160,
                h: 12,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                fill: '#d97706',
                stroke: '#d97706',
                strokeWidth: 8,
                animation: { type: 'slide', durationSec: 0.8, delaySec: 0.1, direction: 'right' },
              },
              {
                id: 'txt-quote',
                kind: 'text',
                name: 'Editorial Quote',
                x: 110,
                y: 300,
                w: 860,
                h: 420,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: '“Simplicity is the ultimate creative speed.”',
                fontFamily: '"Playfair Display", Georgia, serif',
                fontSize: 82,
                fontWeight: 700,
                textAlign: 'left',
                lineHeight: 1.18,
                letterSpacing: -1,
                color: '#1c1917',
                animation: { type: 'typewriter', durationSec: 2.4, delaySec: 0.4 },
              },
              {
                id: 'txt-author',
                kind: 'text',
                name: 'Attribution',
                x: 110,
                y: 820,
                w: 620,
                h: 70,
                rotation: 0,
                opacity: 0.85,
                visible: true,
                locked: false,
                text: 'GLEEDWAVE STUDIO · MOTION EDITION',
                fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                fontSize: 24,
                fontWeight: 600,
                textAlign: 'left',
                lineHeight: 1.2,
                letterSpacing: 2.4,
                color: '#57534e',
                animation: { type: 'fade', durationSec: 0.9, delaySec: 2.2 },
              },
            ],
          },
        ],
      },
    },
    {
      id: 'studio-video-yt-intro-16x9',
      title: 'YouTube Opener Bumper',
      category: 'Thumbnails',
      source: 'Studio',
      type: 'video',
      duration_sec: 5,
      video_url: 'videos/loops/slate-grid-pulse.mp4',
      tags: ['video', 'youtube', 'intro', 'zoom', '16:9'],
      document: {
        schemaVersion: 2,
        activePageId: 'page-yt-1',
        pages: [
          {
            id: 'page-yt-1',
            name: 'Intro Bumper',
            width: 1920,
            height: 1080,
            durationSec: 5,
            backgroundVideo: {
              url: 'videos/loops/slate-grid-pulse.mp4',
              loop: true,
              muted: true,
              opacity: 0.35,
              playbackRate: 1,
            },
            background: {
              mode: 'linear',
              colorA: '#0f172a',
              colorB: '#0369a1',
              angle: 135,
              texture: 'grid',
              textureOpacity: 0.14,
            },
            layers: [
              {
                id: 'shape-ring',
                kind: 'shape',
                shapeType: 'circle',
                name: 'Spotlight Ring',
                x: 1180,
                y: 120,
                w: 640,
                h: 640,
                rotation: 0,
                opacity: 0.22,
                visible: true,
                locked: false,
                fill: '#38bdf8',
                animation: { type: 'zoom', durationSec: 1.5, delaySec: 0.1 },
              },
              {
                id: 'txt-title',
                kind: 'text',
                name: 'Episode Title',
                x: 160,
                y: 340,
                w: 1420,
                h: 260,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: 'BUILD IN THE BROWSER',
                fontFamily: '"Bebas Neue", Impact, sans-serif',
                fontSize: 154,
                fontWeight: 800,
                textAlign: 'left',
                lineHeight: 1.02,
                letterSpacing: 3,
                color: '#f8fafc',
                animation: { type: 'zoom', durationSec: 0.9, delaySec: 0.2 },
              },
              {
                id: 'txt-ep',
                kind: 'text',
                name: 'Episode Subtitle',
                x: 160,
                y: 620,
                w: 1060,
                h: 96,
                rotation: 0,
                opacity: 0.92,
                visible: true,
                locked: false,
                text: 'EPISODE 04 · LOCAL-FIRST CREATIVE WORKFLOWS',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 38,
                fontWeight: 600,
                textAlign: 'left',
                lineHeight: 1.3,
                letterSpacing: 1.2,
                color: '#bae6fd',
                animation: { type: 'slide', durationSec: 0.9, delaySec: 0.7, direction: 'up' },
              },
            ],
          },
        ],
      },
    },
    {
      id: 'studio-video-promo-portrait',
      title: 'Flash Promo Motion 4:5',
      category: 'Social',
      source: 'Studio',
      type: 'video',
      duration_sec: 5,
      video_url: 'videos/loops/warm-amber-glow.mp4',
      tags: ['video', 'promo', 'sale', 'instagram', '4:5'],
      document: {
        schemaVersion: 2,
        activePageId: 'page-promo-1',
        pages: [
          {
            id: 'page-promo-1',
            name: 'Flash Promo',
            width: 1080,
            height: 1350,
            durationSec: 5,
            backgroundVideo: {
              url: 'videos/loops/warm-amber-glow.mp4',
              loop: true,
              muted: true,
              opacity: 0.3,
              playbackRate: 1,
            },
            background: {
              mode: 'linear',
              colorA: '#1c1917',
              colorB: '#7c2d12',
              angle: 145,
              texture: 'dots',
              textureOpacity: 0.14,
            },
            layers: [
              {
                id: 'txt-tag',
                kind: 'text',
                name: 'Badge',
                x: 110,
                y: 200,
                w: 380,
                h: 72,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: 'LIMITED DROP',
                fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                fontSize: 30,
                fontWeight: 700,
                textAlign: 'center',
                lineHeight: 1.2,
                letterSpacing: 2.5,
                color: '#1c1917',
                textBgEnabled: true,
                textBgColor: '#fbbf24',
                textBgRadius: 999,
                textBgPaddingX: 22,
                textBgPaddingY: 12,
                animation: { type: 'zoom', durationSec: 0.7, delaySec: 0.1 },
              },
              {
                id: 'txt-main',
                kind: 'text',
                name: 'Promo Headline',
                x: 110,
                y: 380,
                w: 860,
                h: 460,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: 'STUDIO PRO\nWINTER KIT',
                fontFamily: 'Syne, Impact, sans-serif',
                fontSize: 114,
                fontWeight: 800,
                textAlign: 'left',
                lineHeight: 1.04,
                letterSpacing: -2,
                color: '#fffbeb',
                animation: { type: 'slide', durationSec: 0.9, delaySec: 0.35, direction: 'left' },
              },
              {
                id: 'txt-cta',
                kind: 'text',
                name: 'CTA',
                x: 110,
                y: 980,
                w: 760,
                h: 120,
                rotation: 0,
                opacity: 0.9,
                visible: true,
                locked: false,
                text: 'Swipe up or tap to remix in Gleedwave Canvas',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 36,
                fontWeight: 500,
                textAlign: 'left',
                lineHeight: 1.35,
                letterSpacing: 0,
                color: '#fed7aa',
                animation: { type: 'fade', durationSec: 1.0, delaySec: 0.9 },
              },
            ],
          },
        ],
      },
    },
    {
      id: 'studio-video-event-poster',
      title: 'Live Event Motion Poster',
      category: 'Posters',
      source: 'Studio',
      type: 'video',
      duration_sec: 6,
      video_url: 'videos/loops/coastal-teal-shimmer.mp4',
      tags: ['video', 'poster', 'event', 'ken-burns', '3:4'],
      document: {
        schemaVersion: 2,
        activePageId: 'page-event-1',
        pages: [
          {
            id: 'page-event-1',
            name: 'Event Motion',
            width: 1200,
            height: 1600,
            durationSec: 6,
            backgroundVideo: {
              url: 'videos/loops/coastal-teal-shimmer.mp4',
              loop: true,
              muted: true,
              opacity: 0.36,
              playbackRate: 1,
            },
            background: {
              mode: 'linear',
              colorA: '#042f2e',
              colorB: '#0f766e',
              angle: 155,
              texture: 'mesh',
              textureOpacity: 0.14,
            },
            layers: [
              {
                id: 'shape-orb',
                kind: 'shape',
                shapeType: 'circle',
                name: 'Teal Glow',
                x: 640,
                y: 880,
                w: 740,
                h: 740,
                rotation: 0,
                opacity: 0.25,
                visible: true,
                locked: false,
                fill: '#5eead4',
                animation: { type: 'ken-burns', durationSec: 6, delaySec: 0 },
              },
              {
                id: 'txt-date',
                kind: 'text',
                name: 'Date Line',
                x: 110,
                y: 190,
                w: 980,
                h: 70,
                rotation: 0,
                opacity: 0.92,
                visible: true,
                locked: false,
                text: 'OCTOBER 18 · SAN FRANCISCO & LIVESTREAM',
                fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                fontSize: 28,
                fontWeight: 600,
                textAlign: 'left',
                lineHeight: 1.2,
                letterSpacing: 2.2,
                color: '#99f6e4',
                animation: { type: 'fade', durationSec: 0.9, delaySec: 0.15 },
              },
              {
                id: 'txt-event',
                kind: 'text',
                name: 'Event Title',
                x: 110,
                y: 360,
                w: 980,
                h: 540,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: 'OPEN\nCREATIVE\nSUMMIT',
                fontFamily: 'Syne, "Avenir Next", sans-serif',
                fontSize: 132,
                fontWeight: 800,
                textAlign: 'left',
                lineHeight: 1.02,
                letterSpacing: -2.4,
                color: '#f0fdfa',
                animation: { type: 'slide', durationSec: 1.1, delaySec: 0.4, direction: 'up' },
              },
            ],
          },
        ],
      },
    },
    {
      id: 'studio-video-deck-opener',
      title: 'Pitch Deck Motion Cover',
      category: 'Decks',
      source: 'Studio',
      type: 'video',
      duration_sec: 5,
      video_url: 'videos/loops/arctic-slate-flow.mp4',
      tags: ['video', 'deck', 'pitch', 'presentation', '16:9'],
      document: {
        schemaVersion: 2,
        activePageId: 'page-deck-1',
        pages: [
          {
            id: 'page-deck-1',
            name: 'Motion Cover',
            width: 1920,
            height: 1080,
            durationSec: 5,
            backgroundVideo: {
              url: 'videos/loops/arctic-slate-flow.mp4',
              loop: true,
              muted: true,
              opacity: 0.3,
              playbackRate: 1,
            },
            background: {
              mode: 'linear',
              colorA: '#0b1120',
              colorB: '#1e293b',
              angle: 140,
              texture: 'dots',
              textureOpacity: 0.12,
            },
            layers: [
              {
                id: 'txt-company',
                kind: 'text',
                name: 'Brand Kicker',
                x: 160,
                y: 230,
                w: 720,
                h: 64,
                rotation: 0,
                opacity: 0.9,
                visible: true,
                locked: false,
                text: 'SERIES A · PRODUCT OVERVIEW',
                fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                fontSize: 28,
                fontWeight: 700,
                textAlign: 'left',
                lineHeight: 1.2,
                letterSpacing: 3,
                color: '#38bdf8',
                animation: { type: 'fade', durationSec: 0.8, delaySec: 0.1 },
              },
              {
                id: 'txt-deck-title',
                kind: 'text',
                name: 'Deck Title',
                x: 160,
                y: 350,
                w: 1440,
                h: 340,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                text: 'Local-First Creative Suite for Everyone',
                fontFamily: '"Plus Jakarta Sans", Inter, sans-serif',
                fontSize: 104,
                fontWeight: 800,
                textAlign: 'left',
                lineHeight: 1.08,
                letterSpacing: -2.2,
                color: '#f8fafc',
                animation: { type: 'slide', durationSec: 1.0, delaySec: 0.35, direction: 'up' },
              },
            ],
          },
        ],
      },
    },
  ];
}

function extractEntryMeta(raw, fallbackId) {
  const id = raw.id || fallbackId;
  const doc = raw.document || raw;
  const page = doc.pages?.[0] || {};
  const width = Number(raw.width || page.width || 1080);
  const height = Number(raw.height || page.height || 1080);
  const layers = Array.isArray(page.layers) ? page.layers : [];
  const textLayer = layers.find((l) => l.kind === 'text' && l.text);
  const shapeColors = layers
    .filter((l) => l.kind === 'shape' && typeof l.fill === 'string')
    .map((l) => l.fill);
  const bg = page.background?.colorA || raw.bg || '#ffffff';
  const bgEnd = page.background?.mode !== 'solid' ? page.background?.colorB : undefined;
  const hasAnim =
    raw.type === 'video' ||
    Boolean(page.backgroundVideo?.url) ||
    layers.some((l) => l.animation && l.animation.type && l.animation.type !== 'none');

  const category = raw.category || 'Social';
  const aspect_ratio = raw.aspect_ratio || inferAspectRatio(width, height);
  const tags = Array.from(
    new Set([
      ...(Array.isArray(raw.tags) ? raw.tags : []),
      String(category).toLowerCase(),
      aspect_ratio.toLowerCase(),
      hasAnim ? 'video' : 'static',
    ]),
  );

  return {
    id,
    title: raw.title || id.replace(/[-_]+/g, ' '),
    category,
    tags,
    aspect_ratio,
    thumb_url: `thumbs/${id}.webp`,
    type: hasAnim ? 'video' : 'static',
    width,
    height,
    source: raw.source || 'Studio',
    file: `templates/${id}.json`,
    ...(page.backgroundVideo?.url || raw.video_url
      ? { video_url: page.backgroundVideo?.url || raw.video_url }
      : {}),
    ...(hasAnim ? { duration_sec: Number(page.durationSec || raw.duration_sec || 5) } : {}),
    accent: raw.accent || shapeColors[0] || '#2563eb',
    bg,
    ...(bgEnd ? { bgEnd } : {}),
    ink: textLayer?.color || raw.ink || '#0f172a',
    headline: String(textLayer?.text || raw.title || '').slice(0, 48),
    swatches: Array.from(new Set(shapeColors)).slice(0, 3),
    pageCount: Array.isArray(doc.pages) ? doc.pages.length : 1,
  };
}

function run() {
  const templatesOutDir = path.join(OUT_DIR, 'templates');
  const thumbsOutDir = path.join(OUT_DIR, 'thumbs');
  fs.mkdirSync(templatesOutDir, { recursive: true });
  fs.mkdirSync(thumbsOutDir, { recursive: true });

  const oldIndexMap = new Map();
  for (const idxCandidate of [
    path.join(ROOT, 'public/dist-templates/index.json'),
    path.join(ROOT, 'public/dist-templates/templates-index.json'),
  ]) {
    if (fs.existsSync(idxCandidate)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(idxCandidate, 'utf8'));
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item?.id) oldIndexMap.set(item.id, item);
          }
        }
      } catch {
        // Ignore unreadable legacy index
      }
    }
  }

  const indexEntries = [];
  const seenIds = new Set();

  if (fs.existsSync(SOURCE_DIR)) {
    const files = fs
      .readdirSync(SOURCE_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();

    for (const filename of files) {
      const full = path.join(SOURCE_DIR, filename);
      const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
      const id = raw.id || path.basename(filename, '.json');
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const legacy = oldIndexMap.get(id) || {};
      const merged = { ...legacy, ...raw, id };
      fs.writeFileSync(
        path.join(templatesOutDir, `${id}.json`),
        JSON.stringify(merged),
      );
      indexEntries.push(extractEntryMeta(merged, id));
    }
  }

  // Append curated short-video / motion templates
  for (const tpl of buildMotionTemplates()) {
    if (seenIds.has(tpl.id)) continue;
    seenIds.add(tpl.id);
    fs.writeFileSync(
      path.join(templatesOutDir, `${tpl.id}.json`),
      JSON.stringify(tpl),
    );
    indexEntries.push(extractEntryMeta(tpl, tpl.id));
  }

  // Render crisp 480px WebP thumbnails via scripts/render-thumbs.py
  execFileSync('python3', [
    path.join(ROOT, 'scripts/render-thumbs.py'),
    templatesOutDir,
    thumbsOutDir,
    '--width',
    '480',
  ], { stdio: 'inherit' });

  // Write compact index.json
  fs.writeFileSync(
    path.join(OUT_DIR, 'index.json'),
    JSON.stringify(indexEntries, null, 2),
  );

  console.log(
    `[r2-migrate] Packaged ${indexEntries.length} templates (${indexEntries.filter((e) => e.type === 'video').length} video/motion) into ${OUT_DIR}`,
  );

  if (MIRROR_PUBLIC) {
    const pubDir = path.join(ROOT, 'public/dist-templates');
    fs.rmSync(pubDir, { recursive: true, force: true });
    fs.mkdirSync(pubDir, { recursive: true });
    fs.cpSync(templatesOutDir, path.join(pubDir, 'templates'), { recursive: true });
    fs.cpSync(thumbsOutDir, path.join(pubDir, 'thumbs'), { recursive: true });
    fs.copyFileSync(path.join(OUT_DIR, 'index.json'), path.join(pubDir, 'index.json'));
    console.log(`[r2-migrate] Mirrored R2 fallback catalog into ${pubDir}`);
  }

  if (UPLOAD) {
    console.log(`[r2-migrate] Uploading catalog to R2 bucket "${BUCKET}"…`);
    const uploadObject = (localPath, key, contentType, cacheControl) => {
      execFileSync(
        'npx',
        [
          'wrangler',
          'r2',
          'object',
          'put',
          `${BUCKET}/${key}`,
          '--file',
          localPath,
          '--content-type',
          contentType,
          '--cache-control',
          cacheControl,
        ],
        { stdio: 'inherit' },
      );
    };
    uploadObject(
      path.join(OUT_DIR, 'index.json'),
      'index.json',
      'application/json; charset=utf-8',
      'public, max-age=300',
    );
    for (const entry of indexEntries) {
      uploadObject(
        path.join(templatesOutDir, `${entry.id}.json`),
        `templates/${entry.id}.json`,
        'application/json; charset=utf-8',
        'public, max-age=31536000, immutable',
      );
      const thumbPath = path.join(thumbsOutDir, `${entry.id}.webp`);
      if (fs.existsSync(thumbPath)) {
        uploadObject(
          thumbPath,
          `thumbs/${entry.id}.webp`,
          'image/webp',
          'public, max-age=31536000, immutable',
        );
      }
    }
    console.log('[r2-migrate] Upload complete.');
  }
}

run();
