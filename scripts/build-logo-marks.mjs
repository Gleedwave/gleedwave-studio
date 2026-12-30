#!/usr/bin/env node
/**
 * Builds and optionally uploads a curated, commercial-safe `logo-marks/` vector
 * library for Gleedwave Studio `/design` Logos templates & icon picker, hosted
 * lazily on Cloudflare R2 under `design-assets/logo-marks/` (zero SVGs in `src/`).
 *
 * Licenses (strictly CC0-1.0 / MIT):
 *   - Curated solid emblems from `@phosphor-icons/core` (`fill` weight) — MIT License
 *   - Bespoke geometric logo emblems authored for Gleedwave Studio — CC0 1.0 Universal
 *
 * Normalization via SVGO (installed in gitignored `_tmp_sources/design-icons-deps`):
 *   - Strips fixed `width`/`height`, `class`, embedded `<image>` bitmaps, and empty helper paths
 *   - Preserves crisp `viewBox="0 0 256 256"`
 *   - Normalizes all non-`none` fills/strokes to `currentColor` (zero hardcoded hex colors)
 *
 * Usage:
 *   node scripts/build-logo-marks.mjs                 # build locally into r2-staging/design-assets/logo-marks
 *   node scripts/build-logo-marks.mjs --upload        # build + upload to R2 bucket gleedwave-studio
 *   node scripts/build-logo-marks.mjs --upload --force
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  EXPANSION_CATEGORIES,
  EXPANSION_LOGO_MARKS,
  EXPANSION_SVGS,
} from './logo-marks-expansion.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')
    ? args[idx + 1]
    : fallback;
}

const UPLOAD = args.includes('--upload') && !args.includes('--dry-run');
const SKIP_EXISTING = !args.includes('--force');
const DEPS_DIR = path.resolve(ROOT, getArg('--deps-dir', '_tmp_sources/design-icons-deps'));
const OUT_DIR = path.resolve(ROOT, getArg('--out', 'r2-staging/design-assets/logo-marks'));
const BUCKET = getArg('--bucket', process.env.R2_BUCKET || 'gleedwave-studio');
const PREFIX = getArg('--prefix', 'design-assets/logo-marks').replace(/^\/+|\/+$/g, '');
const CDN_BASE = getArg(
  '--cdn-base',
  'https://templates.gleedwave.ai/design-assets/logo-marks',
).replace(/\/+$/, '');
const CONCURRENCY = Math.max(1, Math.min(6, Number.parseInt(getArg('--concurrency', '4'), 10) || 4));

const CATEGORIES = [
  { id: 'botanical', label: 'Botanical & Floral' },
  { id: 'cafe-food', label: 'Café, Food & Bakery' },
  { id: 'craft-salon', label: 'Craft, Salon & Local Business' },
  { id: 'outdoor-coastal', label: 'Outdoor, Coastal & Lifestyle' },
  ...EXPANSION_CATEGORIES,
];

// Preserve already-uploaded organic v2 hero marks in manifest.json
const V2_HERO_OVERRIDES = {
  'laurel-wreath': `${CDN_BASE}/laurel-wreath-v2.svg`,
  'minimal-rose': `${CDN_BASE}/minimal-rose-v2.svg`,
  croissant: `${CDN_BASE}/croissant-v2.svg`,
  surfboard: `${CDN_BASE}/surfboard-v2.svg`,
};

const CATEGORY_LABEL_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));

/**
 * Bespoke CC0-1.0 Gleedwave Studio original logo marks on a 256x256 artboard.
 * Every mark uses `currentColor` exclusively for 1-click recoloring in `/design`.
 */
const CC0_ORIGINAL_SVGS = {
  'laurel-wreath': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M104 224c-48-16-76-62-70-116 4-36 22-66 48-84a6 6 0 0 1 7 10c-22 16-38 42-42 74-5 48 18 88 61 104a6 6 0 0 1-4 12Z"/>
    <path d="M152 224a6 6 0 0 1-4-12c43-16 66-56 61-104-4-32-20-58-42-74a6 6 0 0 1 7-10c26 18 44 48 48 84 6 54-22 100-70 116Z"/>
    <path d="M68 58c-18-6-26-22-14-34 14 4 24 18 14 34Zm-22 34c-18-2-30-16-20-30 14 2 26 14 20 30Zm-10 38c-18 2-30-10-24-26 14 0 28 10 24 26Zm8 40c-16 6-30-4-26-20 14-2 28 6 26 20Zm24 34c-14 10-30 4-30-12 12-6 28-2 30 12Z"/>
    <path d="M188 58c18-6 26-22 14-34-14 4-24 18-14 34Zm22 34c18-2 30-16 20-30-14 2-26 14-20 30Zm10 38c18 2 30-10 24-26-14 0-28 10-24 26Zm-8 40c16 6 30-4 26-20-14-2-28 6-26 20Zm-24 34c14 10 30 4 30-12-12-6-28-2-30 12Z"/>
    <path d="M114 218h28a6 6 0 0 1 0 12h-28a6 6 0 0 1 0-12Z"/>
  </svg>`,

  'olive-branch': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M36 220a7 7 0 0 1-5-12C76 164 134 108 214 40a7 7 0 1 1 9 11C144 118 86 174 41 218a7 7 0 0 1-5 2Z"/>
    <path d="M108 134c-26-8-44-32-38-58 26 6 44 30 38 58Zm48-44c-24-8-40-30-34-54 24 6 40 28 34 54Zm44-38c-20-8-32-26-26-46 20 6 32 24 26 46Z"/>
    <path d="M126 154c28 4 48 26 44 52-26-4-48-24-44-52Zm46-42c26 4 44 24 40 48-24-4-44-22-40-48Z"/>
    <ellipse cx="94" cy="176" rx="13" ry="17" transform="rotate(-35 94 176)"/>
    <ellipse cx="148" cy="126" rx="12" ry="16" transform="rotate(-35 148 126)"/>
  </svg>`,

  'monstera-leaf': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M128 24c-48 0-88 38-92 86l46-8a6 6 0 0 1 2 12l-46 10c2 14 7 28 15 40l44-14a6 6 0 0 1 4 11l-39 14c14 16 34 27 58 29v24a8 8 0 0 0 16 0v-24c24-2 44-13 58-29l-39-14a6 6 0 0 1 4-11l44 14c8-12 13-26 15-40l-46-10a6 6 0 0 1 2-12l46 8c-4-48-44-86-92-86Zm-24 44c8 0 14 8 14 18s-6 18-14 18-14-8-14-18 6-18 14-18Zm48 0c8 0 14 8 14 18s-6 18-14 18-14-8-14-18 6-18 14-18Zm-24 106V72a6 6 0 0 1 12 0v102a6 6 0 0 1-12 0Z"/>
  </svg>`,

  'minimal-rose': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
    <path d="M128 146c-34 0-58-24-58-58 0-32 24-56 58-56 34 0 58 24 58 56 0 34-24 58-58 58Z"/>
    <path d="M128 122c-20 0-34-14-34-34s14-34 34-34c18 0 32 12 32 30 0 14-10 24-24 24-12 0-20-8-20-18s8-16 16-16"/>
    <path d="M128 146v86"/>
    <path d="M128 196c-28 0-46-14-50-34 24-2 44 10 50 34Z" fill="currentColor" stroke="none"/>
    <path d="M128 184c28 0 46-14 50-34-24-2-44 10-50 34Z" fill="currentColor" stroke="none"/>
  </svg>`,

  'fern-sprig': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M128 24a6 6 0 0 1 6 6v196a6 6 0 0 1-12 0V30a6 6 0 0 1 6-6Z"/>
    <path d="M122 52c-16-10-32-10-44 0 14 10 30 12 44 0Zm12 0c16-10 32-10 44 0-14 10-30 12-44 0Z"/>
    <path d="M122 82c-22-12-44-12-60 2 18 12 40 14 60-2Zm12 0c22-12 44-12 60 2-18 12-40 14-60-2Z"/>
    <path d="M122 114c-26-14-52-14-72 2 22 14 48 16 72-2Zm12 0c26-14 52-14 72 2-22 14-48 16-72-2Z"/>
    <path d="M122 148c-26-14-54-12-74 4 22 14 50 14 74-4Zm12 0c26-14 54-12 74 4-22 14-50 14-74-4Z"/>
    <path d="M122 182c-22-12-46-10-64 4 20 12 44 12 64-4Zm12 0c22-12 46-10 64 4-20 12-44 12-64-4Z"/>
  </svg>`,

  'botanical-sprig-pair': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M116 218c-36-22-60-66-62-120a6 6 0 0 1 12 0c2 50 24 90 56 110a6 6 0 0 1-6 10Z"/>
    <path d="M140 218a6 6 0 0 1-6-10c32-20 54-60 56-110a6 6 0 0 1 12 0c-2 54-26 98-62 120Z"/>
    <path d="M64 98c-20-6-32-24-24-44 20 6 32 24 24 44Zm12 36c-22-2-36-18-30-38 20 2 36 18 30 38Zm18 36c-20 4-36-8-34-28 18-2 36 8 34 28Z"/>
    <path d="M192 98c20-6 32-24 24-44-20 6-32 24-24 44Zm-12 36c22-2 36-18 30-38-20 2-36 18-30 38Zm-18 36c20 4 36-8 34-28-18-2-36 8-34 28Z"/>
    <circle cx="128" cy="112" r="14"/>
  </svg>`,

  croissant: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M96 74c20-12 44-12 64 0l-14 82c-12 6-24 6-36 0L96 74Z"/>
    <path d="M84 82 54 114c-10 12-8 30 4 40l36 6-10-78Z"/>
    <path d="M172 82l30 32c10 12 8 30-4 40l-36 6 10-78Z"/>
    <path d="M46 128c-14 14-18 34-8 48 12 14 34 12 46-4l-38-44Z"/>
    <path d="M210 128c14 14 18 34 8 48-12 14-34 12-46-4l38-44Z"/>
  </svg>`,

  cupcake: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <circle cx="128" cy="46" r="14"/>
    <path d="M128 68c-26 0-46 14-50 32-18 4-30 18-30 34 0 8 6 14 14 14h132c8 0 14-6 14-14 0-16-12-30-30-34-4-18-24-32-50-32Z"/>
    <path d="M62 160h132l-16 62a14 14 0 0 1-14 10H92a14 14 0 0 1-14-10l-16-62Zm34 14 8 44h10l-6-44H96Zm28 0v44h8v-44h-8Zm24 0-6 44h10l8-44h-12Z"/>
  </svg>`,

  teapot: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M120 44a14 14 0 1 1 0 28 14 14 0 0 1 0-28Zm-34 34h68c4 0 8 4 8 8v8H78v-8c0-4 4-8 8-8Z"/>
    <path d="M188 104h-12c-10-4-28-6-56-6s-46 2-56 6c-12 10-20 28-20 46 0 28 16 50 42 56h68c26-6 42-28 42-56 0-4 0-8-1-12h15c14 0 24 8 24 20s-10 20-24 20h-6a8 8 0 0 0 0 16h6c22 0 40-16 40-36s-18-36-40-36h-22v-18Z"/>
    <path d="M52 126c-12 2-24-4-32-14a8 8 0 0 0-12 10c10 14 26 24 44 26v-22Z"/>
  </svg>`,

  'diamond-crest': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M72 52h112l44 48-100 120L28 100l44-48Zm12 16-30 32h48l-18-32Zm44 0-18 32h36l-18-32Zm44 0-18 32h48l-30-32ZM56 116l58 72-18-72H56Zm54 0 18 74 18-74h-36Zm50 0-18 72 58-72h-40Z"/>
  </svg>`,

  'sewing-button': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path fill-rule="evenodd" d="M128 24a104 104 0 1 0 0 208 104 104 0 0 0 0-208Zm0 24a80 80 0 1 0 0 160 80 80 0 0 0 0-160Zm-26 42a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm52 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm-52 52a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm52 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Z"/>
  </svg>`,

  'sun-crescent-moon': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M118 68a60 60 0 0 0 0 120V68Z"/>
    <path d="M118 28a8 8 0 0 1 8 8v18a8 8 0 0 1-16 0V36a8 8 0 0 1 8-8Zm0 174a8 8 0 0 1 8 8v18a8 8 0 0 1-16 0v-18a8 8 0 0 1 8-8ZM36 120h18a8 8 0 0 1 0 16H36a8 8 0 0 1 0-16Zm26-66a8 8 0 0 1 11 0l13 13a8 8 0 0 1-11 11L62 65a8 8 0 0 1 0-11Zm13 124a8 8 0 0 1 11 11l-13 13a8 8 0 0 1-11-11l13-13Z"/>
    <path d="M144 68a60 60 0 0 1 0 120 44 44 0 0 0 0-120Z"/>
    <path d="M210 64l5 12 12 5-12 5-5 12-5-12-12-5 12-5 5-12Z"/>
  </svg>`,

  surfboard: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M188 32c-34 8-76 34-106 70-26 30-42 66-48 100l20 20c34-6 70-22 100-48 36-30 62-72 70-106 2-10-4-20-12-28-6-6-14-10-24-8Zm-92 142 78-78a7 7 0 0 1 10 10l-78 78a7 7 0 0 1-10-10Z"/>
    <path d="M40 218c18 10 38 10 56 0 18-10 38-10 56 0 18 10 38 10 56 0a7 7 0 0 1 6 12c-22 12-46 12-68 0-14-8-30-8-44 0-22 12-46 12-68 0a7 7 0 0 1 6-12Z"/>
  </svg>`,
};

/**
 * Curated catalog of 44 commercial-safe logo marks across 4 cohesive brand categories.
 * Source is either `cc0` (bespoke Gleedwave original) or `phosphor` (MIT `@phosphor-icons/core` fill).
 */
const LOGO_MARKS = [
  // 1. Botanical & Floral (11)
  {
    id: 'laurel-wreath',
    name: 'Laurel Wreath',
    categoryId: 'botanical',
    source: 'cc0',
    tags: ['laurel', 'wreath', 'crest', 'award', 'botanical', 'heritage', 'badge'],
  },
  {
    id: 'olive-branch',
    name: 'Olive Branch',
    categoryId: 'botanical',
    source: 'cc0',
    tags: ['olive', 'branch', 'peace', 'organic', 'mediterranean', 'botanical', 'oil'],
  },
  {
    id: 'monstera-leaf',
    name: 'Monstera Leaf',
    categoryId: 'botanical',
    source: 'cc0',
    tags: ['monstera', 'tropical', 'leaf', 'plant', 'botanical', 'spa', 'resort'],
  },
  {
    id: 'lotus-bloom',
    name: 'Lotus Bloom',
    categoryId: 'botanical',
    source: 'phosphor',
    phosphorName: 'flower-lotus',
    tags: ['lotus', 'flower', 'wellness', 'yoga', 'spa', 'floral', 'zen'],
  },
  {
    id: 'minimal-rose',
    name: 'Minimal Rose',
    categoryId: 'botanical',
    source: 'cc0',
    tags: ['rose', 'floral', 'bloom', 'florist', 'boutique', 'beauty', 'romance'],
  },
  {
    id: 'sunflower-daisy',
    name: 'Sunflower & Daisy',
    categoryId: 'botanical',
    source: 'phosphor',
    phosphorName: 'flower',
    tags: ['sunflower', 'daisy', 'blossom', 'flower', 'floral', 'garden', 'organic'],
  },
  {
    id: 'fern-sprig',
    name: 'Fern Sprig',
    categoryId: 'botanical',
    source: 'cc0',
    tags: ['fern', 'frond', 'sprig', 'forest', 'botanical', 'natural', 'eco'],
  },
  {
    id: 'botanical-sprig-pair',
    name: 'Botanical Sprig Pair',
    categoryId: 'botanical',
    source: 'cc0',
    tags: ['sprig', 'pair', 'frame', 'wedding', 'monogram', 'botanical', 'emblem'],
  },
  {
    id: 'tulip-bloom',
    name: 'Tulip Bloom',
    categoryId: 'botanical',
    source: 'phosphor',
    phosphorName: 'flower-tulip',
    tags: ['tulip', 'flower', 'spring', 'florist', 'floral', 'garden'],
  },
  {
    id: 'botanical-leaf',
    name: 'Botanical Leaf',
    categoryId: 'botanical',
    source: 'phosphor',
    phosphorName: 'leaf',
    tags: ['leaf', 'eco', 'green', 'organic', 'sustainable', 'botanical'],
  },
  {
    id: 'clover-emblem',
    name: 'Four-Leaf Clover',
    categoryId: 'botanical',
    source: 'phosphor',
    phosphorName: 'clover',
    tags: ['clover', 'luck', 'botanical', 'organic', 'fresh', 'herbal'],
  },

  // 2. Café, Food & Bakery (11)
  {
    id: 'espresso-cup',
    name: 'Espresso Cup',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'coffee',
    tags: ['espresso', 'coffee', 'cafe', 'latte', 'roastery', 'drink', 'hot'],
  },
  {
    id: 'coffee-bean',
    name: 'Coffee Bean',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'coffee-bean',
    tags: ['coffee', 'bean', 'roast', 'espresso', 'cafe', 'barista'],
  },
  {
    id: 'croissant',
    name: 'Artisan Croissant',
    categoryId: 'cafe-food',
    source: 'cc0',
    tags: ['croissant', 'bakery', 'pastry', 'patisserie', 'french', 'breakfast', 'cafe'],
  },
  {
    id: 'wheat-sheaf',
    name: 'Wheat Sheaf',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'grains',
    tags: ['wheat', 'grain', 'bakery', 'flour', 'artisan', 'harvest', 'organic'],
  },
  {
    id: 'chef-hat',
    name: 'Chef Toque',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'chef-hat',
    tags: ['chef', 'hat', 'toque', 'kitchen', 'restaurant', 'culinary', 'bistro'],
  },
  {
    id: 'cocktail-glass',
    name: 'Cocktail Glass',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'martini',
    tags: ['cocktail', 'martini', 'bar', 'lounge', 'mixology', 'drinks', 'nightlife'],
  },
  {
    id: 'cupcake',
    name: 'Bakery Cupcake',
    categoryId: 'cafe-food',
    source: 'cc0',
    tags: ['cupcake', 'bakery', 'dessert', 'sweet', 'frosting', 'patisserie', 'cake'],
  },
  {
    id: 'ramen-bowl',
    name: 'Ramen Bowl',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'bowl-steam',
    tags: ['ramen', 'bowl', 'noodles', 'soup', 'restaurant', 'asian', 'kitchen'],
  },
  {
    id: 'teapot',
    name: 'Artisan Teapot',
    categoryId: 'cafe-food',
    source: 'cc0',
    tags: ['teapot', 'tea', 'teahouse', 'matcha', 'herbal', 'cafe', 'brew'],
  },
  {
    id: 'bread-loaf',
    name: 'Artisan Bread Loaf',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'bread',
    tags: ['bread', 'loaf', 'sourdough', 'bakery', 'boulangerie', 'baked'],
  },
  {
    id: 'wine-goblet',
    name: 'Wine Glass',
    categoryId: 'cafe-food',
    source: 'phosphor',
    phosphorName: 'wine',
    tags: ['wine', 'vineyard', 'bistro', 'cellar', 'sommelier', 'dining'],
  },

  // 3. Craft, Salon & Local Business (11)
  {
    id: 'barber-scissors',
    name: 'Vintage Barber Scissors',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'scissors',
    tags: ['scissors', 'barber', 'salon', 'hair', 'grooming', 'tailor', 'craft'],
  },
  {
    id: 'sparkle-star',
    name: 'Sparkle Star',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'sparkle',
    tags: ['sparkle', 'star', 'glam', 'beauty', 'salon', 'luxury', 'magic'],
  },
  {
    id: 'diamond-crest',
    name: 'Diamond Crest',
    categoryId: 'craft-salon',
    source: 'cc0',
    tags: ['diamond', 'gem', 'jewelry', 'luxury', 'crest', 'boutique', 'premium'],
  },
  {
    id: 'needle-thread',
    name: 'Needle & Thread',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'needle',
    tags: ['needle', 'thread', 'sewing', 'tailor', 'embroidery', 'atelier', 'craft'],
  },
  {
    id: 'camera-lens',
    name: 'Camera Aperture Lens',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'aperture',
    tags: ['camera', 'lens', 'aperture', 'photography', 'studio', 'film', 'media'],
  },
  {
    id: 'paw-print',
    name: 'Paw Print',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'paw-print',
    tags: ['paw', 'pet', 'vet', 'grooming', 'animal', 'dog', 'cat'],
  },
  {
    id: 'cat-silhouette',
    name: 'Cat Silhouette',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'cat',
    tags: ['cat', 'feline', 'pet', 'vet', 'grooming', 'cafe', 'animal'],
  },
  {
    id: 'dog-silhouette',
    name: 'Dog Silhouette',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'dog',
    tags: ['dog', 'canine', 'pet', 'vet', 'grooming', 'kennel', 'animal'],
  },
  {
    id: 'paintbrush',
    name: 'Studio Paintbrush',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'paint-brush',
    tags: ['paintbrush', 'art', 'design', 'studio', 'craft', 'creative', 'makeup'],
  },
  {
    id: 'sewing-button',
    name: 'Sewing Button',
    categoryId: 'craft-salon',
    source: 'cc0',
    tags: ['button', 'sewing', 'tailor', 'handmade', 'craft', 'haberdashery', 'atelier'],
  },
  {
    id: 'key-emblem',
    name: 'Heritage Key Emblem',
    categoryId: 'craft-salon',
    source: 'phosphor',
    phosphorName: 'key',
    tags: ['key', 'real-estate', 'locksmith', 'hotel', 'heritage', 'concierge', 'emblem'],
  },

  // 4. Outdoor, Coastal & Lifestyle (11)
  {
    id: 'mountain-peaks',
    name: 'Mountain Peaks',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'mountains',
    tags: ['mountain', 'peaks', 'alpine', 'hiking', 'outdoor', 'adventure', 'summit'],
  },
  {
    id: 'ocean-wave',
    name: 'Ocean Wave',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'waves',
    tags: ['wave', 'ocean', 'surf', 'coastal', 'beach', 'sea', 'water'],
  },
  {
    id: 'pine-tree',
    name: 'Pine Tree',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'tree-evergreen',
    tags: ['pine', 'evergreen', 'forest', 'timber', 'cabin', 'outdoor', 'camping'],
  },
  {
    id: 'compass-rose',
    name: 'Compass Rose',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'compass-rose',
    tags: ['compass', 'rose', 'navigation', 'travel', 'explore', 'adventure', 'nautical'],
  },
  {
    id: 'sun-crescent-moon',
    name: 'Sun & Crescent Moon',
    categoryId: 'outdoor-coastal',
    source: 'cc0',
    tags: ['sun', 'moon', 'crescent', 'celestial', 'boho', 'lifestyle', 'wellness'],
  },
  {
    id: 'surfboard',
    name: 'Coastal Surfboard',
    categoryId: 'outdoor-coastal',
    source: 'cc0',
    tags: ['surfboard', 'surf', 'beach', 'coastal', 'summer', 'ocean', 'club'],
  },
  {
    id: 'anchor-emblem',
    name: 'Nautical Anchor',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'anchor',
    tags: ['anchor', 'nautical', 'maritime', 'harbor', 'sailing', 'coastal', 'marine'],
  },
  {
    id: 'campfire',
    name: 'Campfire',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'campfire',
    tags: ['campfire', 'fire', 'camping', 'wilderness', 'outdoor', 'lodge', 'roast'],
  },
  {
    id: 'expedition-tent',
    name: 'Expedition Tent',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'tent',
    tags: ['tent', 'camp', 'glamping', 'outdoor', 'adventure', 'expedition', 'trail'],
  },
  {
    id: 'bird-in-flight',
    name: 'Bird in Flight',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'bird',
    tags: ['bird', 'flight', 'wing', 'freedom', 'nature', 'coastal', 'lifestyle'],
  },
  {
    id: 'coastal-lighthouse',
    name: 'Coastal Lighthouse',
    categoryId: 'outdoor-coastal',
    source: 'phosphor',
    phosphorName: 'lighthouse',
    tags: ['lighthouse', 'beacon', 'coastal', 'harbor', 'maritime', 'guide', 'ocean'],
  },
];

function ensureDepsInstalled() {
  const phosphorDir = path.join(DEPS_DIR, 'node_modules/@phosphor-icons/core');
  const svgoDir = path.join(DEPS_DIR, 'node_modules/svgo');
  if (fs.existsSync(phosphorDir) && fs.existsSync(svgoDir)) {
    return;
  }
  console.log(
    `[logo-marks] Installing @phosphor-icons/core and svgo into ${path.relative(ROOT, DEPS_DIR)}...`,
  );
  fs.mkdirSync(DEPS_DIR, { recursive: true });
  if (!fs.existsSync(path.join(DEPS_DIR, 'package.json'))) {
    fs.writeFileSync(
      path.join(DEPS_DIR, 'package.json'),
      JSON.stringify({ name: 'design-icons-deps', private: true }, null, 2),
    );
  }
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '@phosphor-icons/core', 'svgo'], {
    cwd: DEPS_DIR,
    stdio: 'inherit',
  });
}

function normalizeLogoSvg(svgoOptimize, rawSvg) {
  const normalizePlugin = {
    name: 'normalizeLogoMark',
    fn: () => ({
      element: {
        enter: (node, parentNode) => {
          // Drop embedded bitmaps and empty full-canvas helper paths
          if (node.name === 'image') {
            node.attributes['data-drop'] = '1';
            return;
          }
          if (
            node.name === 'path' &&
            (node.attributes.d === 'M0 0h24v24H0z' ||
              node.attributes.d === 'M0 0h256v256H0z' ||
              (node.attributes.fill === 'none' && node.attributes.stroke === 'none'))
          ) {
            node.attributes['data-drop'] = '1';
            return;
          }

          if (node.name === 'mask') {
            node.attributes['data-in-mask'] = '1';
            return;
          }
          const insideMask = Boolean(
            parentNode &&
              (parentNode.name === 'mask' || parentNode.attributes?.['data-in-mask'] === '1'),
          );
          if (insideMask) {
            node.attributes['data-in-mask'] = '1';
          }

          delete node.attributes.class;
          delete node.attributes.style;

          if (node.name === 'svg') {
            delete node.attributes.width;
            delete node.attributes.height;
            if (node.attributes.fill && node.attributes.fill !== 'none') {
              node.attributes.fill = 'currentColor';
            }
            if (node.attributes.stroke && node.attributes.stroke !== 'none') {
              node.attributes.stroke = 'currentColor';
            }
            if (!node.attributes.fill && !node.attributes.stroke) {
              node.attributes.fill = 'currentColor';
            }
            return;
          }

          if (insideMask) {
            return;
          }

          if (
            node.attributes.fill &&
            node.attributes.fill !== 'none' &&
            node.attributes.fill !== 'transparent'
          ) {
            node.attributes.fill = 'currentColor';
          }
          if (
            node.attributes.stroke &&
            node.attributes.stroke !== 'none' &&
            node.attributes.stroke !== 'transparent'
          ) {
            node.attributes.stroke = 'currentColor';
          }
        },
        exit: (node, parentNode) => {
          if (node.attributes?.['data-in-mask']) {
            delete node.attributes['data-in-mask'];
          }
          if (
            node.attributes['data-drop'] === '1' &&
            parentNode &&
            Array.isArray(parentNode.children)
          ) {
            parentNode.children = parentNode.children.filter((child) => child !== node);
          }
        },
      },
    }),
  };

  const hasMask = rawSvg.includes('<mask');
  const result = svgoOptimize(rawSvg, {
    multipass: true,
    plugins: [
      {
        name: 'preset-default',
        params: {
          overrides: {
            convertPathData: { floatPrecision: 2 },
            ...(hasMask ? { cleanupIds: false, convertColors: false } : {}),
          },
        },
      },
      'removeDimensions',
      'sortAttrs',
      normalizePlugin,
    ],
  });

  return result.data.trim();
}

function encodeObjectKey(objectKey) {
  return objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function md5Buffer(buf) {
  return crypto.createHash('md5').update(buf).digest('hex');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolveCloudflareAccountId(token) {
  const fromEnv = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (fromEnv) return fromEnv;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await fetch('https://api.cloudflare.com/client/v4/accounts?per_page=5', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 429) {
      const waitSec = Number(res.headers.get('retry-after')) || 15 * (attempt + 1);
      await sleep(waitSec * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`Failed to resolve Cloudflare account: HTTP ${res.status}`);
    const data = await res.json();
    const id = data?.success && Array.isArray(data.result) && data.result[0]?.id
      ? String(data.result[0].id)
      : '';
    if (id) return id;
  }
  throw new Error('Could not resolve Cloudflare account ID from CLOUDFLARE_API_TOKEN');
}

async function listExistingR2Objects(accountId, token, bucket, prefix) {
  const existing = new Map();
  let cursor = '';
  for (let page = 0; page < 20; page += 1) {
    const params = new URLSearchParams({ per_page: '1000' });
    if (prefix) params.set('prefix', `${prefix}/`);
    if (cursor) params.set('cursor', cursor);
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(bucket)}/objects?${params.toString()}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) break;
    const data = await res.json();
    for (const obj of Array.isArray(data?.result) ? data.result : []) {
      if (obj?.key) {
        existing.set(String(obj.key), {
          etag: String(obj.etag || '').replace(/^"|"$/g, ''),
          size: Number(obj.size || 0),
        });
      }
    }
    const nextCursor = data?.result_info?.cursor;
    if (!nextCursor || !data?.result_info?.is_truncated) break;
    cursor = String(nextCursor);
  }
  return existing;
}

async function uploadBatchToR2(files) {
  const token = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!token) throw new Error('CLOUDFLARE_API_TOKEN is required for --upload');

  const accountId = await resolveCloudflareAccountId(token);
  const existing = SKIP_EXISTING
    ? await listExistingR2Objects(accountId, token, BUCKET, PREFIX)
    : new Map();

  let uploaded = 0;
  let skipped = 0;
  const queue = files.filter((f) => {
    const remote = existing.get(f.objectKey);
    if (remote && remote.etag && remote.etag === f.md5 && remote.size === f.body.length) {
      skipped += 1;
      return false;
    }
    return true;
  });

  console.log(
    `[logo-marks] R2 upload plan: ${queue.length} to upload, ${skipped} unchanged (skipped), bucket=${BUCKET}, prefix=${PREFIX}`,
  );

  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const idx = cursor;
      cursor += 1;
      const item = queue[idx];
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(BUCKET)}/objects/${encodeObjectKey(item.objectKey)}`;
        const res = await fetch(url, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': item.contentType,
            'Cache-Control': item.cacheControl,
          },
          body: item.body,
        });
        if (res.status === 429) {
          const retrySec = Number(res.headers.get('retry-after')) || 15 * (attempt + 1);
          await sleep(retrySec * 1000);
          continue;
        }
        if (!res.ok) {
          const txt = await res.text().catch(() => '');
          if (attempt === 4) {
            throw new Error(`Failed ${item.objectKey}: HTTP ${res.status} ${txt.slice(0, 160)}`);
          }
          await sleep(1000 * (attempt + 1));
          continue;
        }
        uploaded += 1;
        break;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(`[logo-marks] R2 upload complete: ${uploaded} uploaded, ${skipped} skipped.`);
}

async function main() {
  ensureDepsInstalled();

  const req = createRequire(path.join(DEPS_DIR, 'package.json'));
  const { optimize: svgoOptimize } = req('svgo');
  const phosphorFillDir = path.join(DEPS_DIR, 'node_modules/@phosphor-icons/core/assets/fill');

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const manifestMarks = [];
  const uploadQueue = [];
  const byCategory = {};
  const byLicense = { 'CC0-1.0': 0, MIT: 0 };
  let totalRawBytes = 0;
  let totalMinBytes = 0;

  const allMarks = [...LOGO_MARKS, ...EXPANSION_LOGO_MARKS];

  for (const mark of allMarks) {
    let rawSvg = '';
    if (mark.source === 'cc0') {
      rawSvg = CC0_ORIGINAL_SVGS[mark.id];
      if (!rawSvg) throw new Error(`Missing CC0 SVG definition for ${mark.id}`);
      byLicense['CC0-1.0'] += 1;
    } else if (mark.source === 'cc0-exp') {
      rawSvg = EXPANSION_SVGS[mark.id];
      if (!rawSvg) throw new Error(`Missing expansion SVG definition for ${mark.id}`);
      byLicense['CC0-1.0'] += 1;
    } else if (mark.source === 'phosphor') {
      const svgPath = path.join(phosphorFillDir, `${mark.phosphorName}-fill.svg`);
      if (!fs.existsSync(svgPath)) {
        throw new Error(`Missing Phosphor SVG for ${mark.id}: ${svgPath}`);
      }
      rawSvg = fs.readFileSync(svgPath, 'utf8');
      byLicense.MIT += 1;
    } else {
      throw new Error(`Unknown source for ${mark.id}: ${mark.source}`);
    }

    const normalized = normalizeLogoSvg(svgoOptimize, rawSvg);
    const relPath = `${mark.categoryId}/${mark.id}.svg`;
    const outPath = path.join(OUT_DIR, relPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, normalized, 'utf8');

    const buf = Buffer.from(normalized, 'utf8');
    totalRawBytes += Buffer.byteLength(rawSvg, 'utf8');
    totalMinBytes += buf.length;

    const categoryLabel = CATEGORY_LABEL_BY_ID[mark.categoryId];
    byCategory[categoryLabel] = (byCategory[categoryLabel] || 0) + 1;

    const v2Url = V2_HERO_OVERRIDES[mark.id];
    const manifestEntry = {
      id: mark.id,
      name: mark.name,
      category: categoryLabel,
      tags: mark.tags,
      url: v2Url || `${CDN_BASE}/${relPath}`,
      license: mark.source === 'phosphor' ? 'MIT' : 'CC0-1.0',
      ...(mark.kind ? { kind: mark.kind } : {}),
      ...(mark.defaultLetter ? { defaultLetter: mark.defaultLetter } : {}),
      ...(mark.defaultFontFamily ? { defaultFontFamily: mark.defaultFontFamily } : {}),
    };
    manifestMarks.push(manifestEntry);

    if (!v2Url) {
      uploadQueue.push({
        objectKey: `${PREFIX}/${relPath}`,
        contentType: 'image/svg+xml; charset=utf-8',
        cacheControl: 'public, max-age=31536000, immutable',
        body: buf,
        md5: md5Buffer(buf),
      });
    }
  }

  const manifestPayload = {
    version: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    baseUrl: CDN_BASE,
    licenses: ['CC0-1.0', 'MIT'],
    categories: CATEGORIES,
    count: manifestMarks.length,
    marks: manifestMarks,
  };

  const manifestBuf = Buffer.from(JSON.stringify(manifestPayload, null, 2), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), manifestBuf);

  // Upload SVGs first, then manifest.json last
  uploadQueue.push({
    objectKey: `${PREFIX}/manifest.json`,
    contentType: 'application/json; charset=utf-8',
    cacheControl: 'public, max-age=300',
    body: manifestBuf,
    md5: md5Buffer(manifestBuf),
  });

  const savedPct = totalRawBytes > 0
    ? (((totalRawBytes - totalMinBytes) / totalRawBytes) * 100).toFixed(1)
    : '0.0';

  console.log(`[logo-marks] Built ${manifestMarks.length} normalized logo marks into ${path.relative(ROOT, OUT_DIR)}`);
  console.log('[logo-marks] Breakdown by category:', byCategory);
  console.log('[logo-marks] Breakdown by license:', byLicense);
  console.log(
    `[logo-marks] SVG size: ${(totalRawBytes / 1024).toFixed(1)} KB -> ${(totalMinBytes / 1024).toFixed(1)} KB (${savedPct}% saved)`,
  );
  console.log(`[logo-marks] manifest.json size: ${(manifestBuf.length / 1024).toFixed(1)} KB`);

  if (UPLOAD) {
    await uploadBatchToR2(uploadQueue);
  }
}

main().catch((err) => {
  console.error('[logo-marks] Fatal error:', err);
  process.exit(1);
});
