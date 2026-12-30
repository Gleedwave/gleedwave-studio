#!/usr/bin/env node
/**
 * Builds and optionally uploads a permissive, MIT-only SVG icon library for
 * Gleedwave Studio `/design` (`studio.gleedwave.ai/design`), hosted lazily on
 * Cloudflare R2 under `design-assets/icons/` (zero icons bundled into `src/`).
 *
 * Sources (MIT License, installed in `_tmp_sources/design-icons-deps`, never in app bundle):
 *   - @phosphor-icons/core (`fill` and `duotone` weights)
 *   - @tabler/icons (`filled` and `outline` weights across everyday, business,
 *     food, nature, travel, tech, and shape categories)
 *
 * Normalization via SVGO:
 *   - Strips fixed `width`/`height` and `class` attributes while keeping crisp `viewBox`
 *   - Strips Tabler's empty `M0 0h24v24H0z` bounding-box helper path
 *   - Normalizes non-`none` fills/strokes to `currentColor` while preserving `opacity`
 *     layers on Phosphor `duotone` icons for 1-click recoloring in `/design` & QuickFillInspector
 *
 * Usage:
 *   node scripts/build-design-icons.mjs                       # build locally into r2-staging/design-assets/icons
 *   node scripts/build-design-icons.mjs --upload              # build + upload to R2 bucket gleedwave-studio
 *   node scripts/build-design-icons.mjs --per-weight 300      # customize icons per pack/weight
 *   node scripts/build-design-icons.mjs --all --upload        # include every non-brand icon
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')
    ? args[idx + 1]
    : fallback;
}

const ALL_MODE = args.includes('--all');
const UPLOAD = args.includes('--upload') && !args.includes('--dry-run');
const SKIP_EXISTING = !args.includes('--force');
const PER_WEIGHT = ALL_MODE
  ? Number.POSITIVE_INFINITY
  : Math.max(28, Number.parseInt(getArg('--per-weight', '260'), 10) || 260);
const DEPS_DIR = path.resolve(ROOT, getArg('--deps-dir', '_tmp_sources/design-icons-deps'));
const OUT_DIR = path.resolve(ROOT, getArg('--out', 'r2-staging/design-assets/icons'));
const BUCKET = getArg('--bucket', process.env.R2_BUCKET || 'gleedwave-studio');
const PREFIX = getArg('--prefix', 'design-assets/icons').replace(/^\/+|\/+$/g, '');
const CDN_BASE = getArg('--cdn-base', 'https://templates.gleedwave.ai/design-assets/icons').replace(/\/+$/, '');
const CONCURRENCY = Math.max(1, Math.min(8, Number.parseInt(getArg('--concurrency', '4'), 10) || 4));

const CATEGORIES = ['everyday', 'business', 'food', 'nature', 'travel', 'tech', 'shape'];

// Unified category mapping for Phosphor (excluding `brands` for commercial safety)
const PHOSPHOR_CATEGORY_MAP = {
  objects: 'everyday',
  people: 'everyday',
  communications: 'everyday',
  media: 'everyday',
  'health & wellness': 'everyday',
  games: 'everyday',
  system: 'everyday',
  commerce: 'business',
  finances: 'business',
  office: 'business',
  nature: 'nature',
  weather: 'nature',
  'maps & travel': 'travel',
  'technology & development': 'tech',
  editor: 'tech',
  design: 'shape',
  arrows: 'shape',
};

const FOOD_KEYWORDS = new Set([
  'food',
  'drink',
  'coffee',
  'tea',
  'beer',
  'wine',
  'cocktail',
  'pizza',
  'hamburger',
  'burger',
  'cake',
  'cookie',
  'bread',
  'egg',
  'cheese',
  'fish',
  'carrot',
  'avocado',
  'cherries',
  'orange',
  'pepper',
  'ice-cream',
  'fork',
  'knife',
  'bowl',
  'cooking',
  'restaurant',
  'kitchen',
  'grocery',
  'groceries',
  'fruit',
  'vegetable',
  'bakery',
  'dining',
  'meal',
  'cupcake',
  'popcorn',
  'champagne',
  'brandy',
  'martini',
  'soup',
  'acorn',
  'shrimp',
  'bone',
  'candy',
  'lollipop',
  'mug',
]);

// Unified category mapping for Tabler (excluding `Brand`, `Letters`, `Numbers`, `Text`, etc.)
const TABLER_CATEGORY_MAP = {
  System: 'everyday',
  Communication: 'everyday',
  Media: 'everyday',
  Health: 'everyday',
  Sport: 'everyday',
  Mood: 'everyday',
  Games: 'everyday',
  Photography: 'everyday',
  Laundry: 'everyday',
  Gestures: 'everyday',
  'E-commerce': 'business',
  Document: 'business',
  Buildings: 'business',
  Currencies: 'business',
  Charts: 'business',
  Badges: 'business',
  Food: 'food',
  Nature: 'nature',
  Weather: 'nature',
  Animals: 'nature',
  Map: 'travel',
  Vehicles: 'travel',
  Devices: 'tech',
  Development: 'tech',
  Database: 'tech',
  Electrical: 'tech',
  Computers: 'tech',
  'Version control': 'tech',
  Shapes: 'shape',
  Design: 'shape',
  Arrows: 'shape',
  Symbols: 'shape',
};

// Filter out noisy UI-state variants so `/design` stays high-signal for logos, flyers, badges, and social posts
const NOISY_SUFFIX_RE =
  /(?:-(?:off|cancel|exclamation|question|cog|pause|broken|dashed|dotted|rotated|vibration|charging|2|3|4|5|6|7|8|9|10|11|12|slash|x|minus|plus|check|dollar|euro|pound|yen|bitcoin|code|edit|search|share|pin|bolt|sync|import|export|download|upload|move|copy|cut|paste|undo|redo|refresh|reload|alert|info|help|settings|filter|sort|narrow|wide|horizontal|vertical|alt|old|new))$/;

function ensureDepsInstalled() {
  const phosphorDir = path.join(DEPS_DIR, 'node_modules/@phosphor-icons/core');
  const tablerDir = path.join(DEPS_DIR, 'node_modules/@tabler/icons');
  const svgoDir = path.join(DEPS_DIR, 'node_modules/svgo');
  if (fs.existsSync(phosphorDir) && fs.existsSync(tablerDir) && fs.existsSync(svgoDir)) {
    return;
  }
  console.log(`[design-icons] Installing @phosphor-icons/core, @tabler/icons, svgo into ${path.relative(ROOT, DEPS_DIR)}...`);
  fs.mkdirSync(DEPS_DIR, { recursive: true });
  if (!fs.existsSync(path.join(DEPS_DIR, 'package.json'))) {
    fs.writeFileSync(
      path.join(DEPS_DIR, 'package.json'),
      JSON.stringify({ name: 'design-icons-deps', private: true }, null, 2),
    );
  }
  execFileSync(
    'npm',
    ['install', '--no-audit', '--no-fund', '@phosphor-icons/core', '@tabler/icons', 'svgo'],
    { cwd: DEPS_DIR, stdio: 'inherit' },
  );
}

function toDisplayName(slug) {
  return String(slug)
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function cleanTags(rawTags, slug, category) {
  const seen = new Set();
  const out = [];
  const push = (val) => {
    const t = String(val || '')
      .trim()
      .toLowerCase()
      .replace(/^\*|\*$/g, '');
    if (!t || t === 'new' || t === 'updated' || t.length < 2 || seen.has(t)) return;
    seen.add(t);
    out.push(t);
  };
  for (const part of slug.split('-')) push(part);
  push(category);
  if (Array.isArray(rawTags)) {
    for (const tag of rawTags) push(tag);
  }
  return out.slice(0, 8);
}

function inferPhosphorCategory(icon) {
  const rawCats = Array.isArray(icon.categories) ? icon.categories : [];
  if (rawCats.includes('brands')) return null;

  const slugParts = String(icon.name || '').split('-');
  const tags = Array.isArray(icon.tags) ? icon.tags.map((t) => String(t).toLowerCase()) : [];
  if (
    slugParts.some((p) => FOOD_KEYWORDS.has(p)) ||
    FOOD_KEYWORDS.has(icon.name) ||
    tags.some((t) => t === 'food' || t === 'drink' || t === 'restaurant' || t === 'coffee' || t === 'fruit')
  ) {
    return 'food';
  }

  for (const cat of rawCats) {
    if (PHOSPHOR_CATEGORY_MAP[cat]) return PHOSPHOR_CATEGORY_MAP[cat];
  }
  return 'everyday';
}

function scoreCandidate(slug, hasBothWeights) {
  let score = 0;
  if (hasBothWeights) score += 100;
  const segments = slug.split('-').length;
  // Prefer crisp, iconic 1-2 word base icons over long compound variants
  if (segments === 1) score += 60;
  else if (segments === 2) score += 35;
  else if (segments === 3) score += 10;
  else score -= 15;

  if (NOISY_SUFFIX_RE.test(slug)) score -= 80;
  if (/\d/.test(slug)) score -= 25;
  return score;
}

function selectBalancedByCategory(items, maxCount) {
  if (!Number.isFinite(maxCount) || items.length <= maxCount) {
    return items.slice().sort((a, b) => a.slug.localeCompare(b.slug));
  }

  const byCat = new Map(CATEGORIES.map((c) => [c, []]));
  for (const item of items) {
    const list = byCat.get(item.category);
    if (list) list.push(item);
  }
  for (const list of byCat.values()) {
    list.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  }

  const selected = [];
  const cursors = new Map(CATEGORIES.map((c) => [c, 0]));
  while (selected.length < maxCount) {
    let progressed = false;
    for (const cat of CATEGORIES) {
      if (selected.length >= maxCount) break;
      const list = byCat.get(cat);
      const idx = cursors.get(cat);
      if (list && idx < list.length) {
        selected.push(list[idx]);
        cursors.set(cat, idx + 1);
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return selected.sort((a, b) => a.slug.localeCompare(b.slug));
}

function normalizeSvg(svgoOptimize, rawSvg, weight) {
  const isOutline = weight === 'outline';

  const normalizeColorsPlugin = {
    name: 'normalizeCurrentColor',
    fn: () => ({
      element: {
        enter: (node) => {
          // Drop Tabler's invisible full-canvas helper path (`M0 0h24v24H0z`)
          if (
            node.name === 'path' &&
            (node.attributes.d === 'M0 0h24v24H0z' ||
              (node.attributes.fill === 'none' && node.attributes.stroke === 'none'))
          ) {
            node.attributes['data-drop'] = '1';
            return;
          }

          if (node.name === 'svg') {
            delete node.attributes.width;
            delete node.attributes.height;
            delete node.attributes.class;
            if (isOutline) {
              node.attributes.fill = 'none';
              node.attributes.stroke = 'currentColor';
              if (!node.attributes['stroke-width']) node.attributes['stroke-width'] = '2';
              if (!node.attributes['stroke-linecap']) node.attributes['stroke-linecap'] = 'round';
              if (!node.attributes['stroke-linejoin']) node.attributes['stroke-linejoin'] = 'round';
            } else {
              node.attributes.fill = 'currentColor';
            }
            return;
          }

          delete node.attributes.class;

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
          if (node.attributes['data-drop'] === '1' && parentNode && Array.isArray(parentNode.children)) {
            parentNode.children = parentNode.children.filter((child) => child !== node);
          }
        },
      },
    }),
  };

  const result = svgoOptimize(rawSvg, {
    multipass: true,
    plugins: [
      {
        name: 'preset-default',
        params: {
          overrides: {
            // Preserve duotone opacity layers and crisp viewBox
            mergePaths: weight !== 'duotone',
            convertPathData: { floatPrecision: 2 },
          },
        },
      },
      'removeDimensions',
      'sortAttrs',
      normalizeColorsPlugin,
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
      console.log(`[design-icons] Rate limited resolving account (429) — waiting ${waitSec}s...`);
      await sleep(waitSec * 1000);
      continue;
    }
    if (!res.ok) {
      throw new Error(`Failed to resolve Cloudflare account: HTTP ${res.status}`);
    }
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
  for (let page = 0; page < 50; page += 1) {
    const params = new URLSearchParams({ per_page: '1000' });
    if (prefix) params.set('prefix', `${prefix}/`);
    if (cursor) params.set('cursor', cursor);
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(bucket)}/objects?${params.toString()}`;
    let res;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (res.status !== 429) break;
      const waitSec = Number(res.headers.get('retry-after')) || 15 * (attempt + 1);
      console.log(`[design-icons] Rate limited listing R2 objects — waiting ${waitSec}s...`);
      await sleep(waitSec * 1000);
    }
    if (!res || !res.ok) break;
    const data = await res.json();
    const list = Array.isArray(data?.result) ? data.result : [];
    for (const obj of list) {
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
  if (!token) {
    throw new Error('CLOUDFLARE_API_TOKEN is required for --upload');
  }
  const accountId = await resolveCloudflareAccountId(token);
  const existing = SKIP_EXISTING
    ? await listExistingR2Objects(accountId, token, BUCKET, PREFIX)
    : new Map();

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;
  let nextSlotAt = 0;
  let rateLimitUntil = 0;
  const MIN_INTERVAL_MS = 270; // ~3.7 req/s stays safely under Cloudflare's 1,200 req / 5 min limit

  async function waitForSlot() {
    const now = Date.now();
    const scheduled = Math.max(now, nextSlotAt, rateLimitUntil);
    nextSlotAt = scheduled + MIN_INTERVAL_MS;
    const delay = scheduled - now;
    if (delay > 0) await sleep(delay);
  }

  const queue = files.filter((f) => {
    const remote = existing.get(f.objectKey);
    if (remote && remote.etag && remote.etag === f.md5 && remote.size === f.body.length) {
      skipped += 1;
      return false;
    }
    return true;
  });

  console.log(
    `[design-icons] R2 upload plan: ${queue.length} to upload, ${skipped} unchanged (skipped), bucket=${BUCKET}, prefix=${PREFIX}`,
  );

  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const idx = cursor;
      cursor += 1;
      const item = queue[idx];
      let done = false;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        await waitForSlot();
        try {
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
            const retrySec = Number(res.headers.get('retry-after')) || 20 * (attempt + 1);
            rateLimitUntil = Math.max(rateLimitUntil, Date.now() + retrySec * 1000);
            console.log(`[design-icons] 429 on ${item.objectKey} — backing off ${retrySec}s`);
            continue;
          }
          if (!res.ok) {
            const txt = await res.text().catch(() => '');
            throw new Error(`HTTP ${res.status}: ${txt.slice(0, 160)}`);
          }
          uploaded += 1;
          done = true;
          if (uploaded % 100 === 0 || uploaded === queue.length) {
            console.log(`[design-icons] Uploaded ${uploaded}/${queue.length} objects...`);
          }
          break;
        } catch (err) {
          if (attempt === 5) {
            failed += 1;
            console.error(`[design-icons] Failed ${item.objectKey}: ${err.message}`);
          } else {
            await sleep(1000 * (attempt + 1));
          }
        }
      }
      if (!done && failed > 20) {
        throw new Error('Aborting R2 upload after >20 failures');
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  if (failed > 0) {
    throw new Error(`R2 upload completed with ${failed} failure(s)`);
  }
  console.log(`[design-icons] R2 upload complete: ${uploaded} uploaded, ${skipped} skipped.`);
}

async function main() {
  ensureDepsInstalled();

  const req = createRequire(path.join(DEPS_DIR, 'package.json'));
  const { optimize: svgoOptimize } = req('svgo');

  const phosphorBase = path.join(DEPS_DIR, 'node_modules/@phosphor-icons/core');
  const phosphorMod = await import(pathToFileURL(path.join(phosphorBase, 'dist/index.mjs')).href);
  const tablerBase = path.join(DEPS_DIR, 'node_modules/@tabler/icons');
  const tablerMeta = JSON.parse(fs.readFileSync(path.join(tablerBase, 'icons.json'), 'utf8'));

  // 1. Collect Phosphor candidates (fill + duotone)
  const phosphorCandidates = [];
  for (const ic of phosphorMod.icons) {
    const category = inferPhosphorCategory(ic);
    if (!category) continue;
    const fillPath = path.join(phosphorBase, 'assets/fill', `${ic.name}-fill.svg`);
    const duotonePath = path.join(phosphorBase, 'assets/duotone', `${ic.name}-duotone.svg`);
    const hasFill = fs.existsSync(fillPath);
    const hasDuotone = fs.existsSync(duotonePath);
    if (!hasFill && !hasDuotone) continue;
    phosphorCandidates.push({
      slug: ic.name,
      name: toDisplayName(ic.name),
      category,
      tags: cleanTags(ic.tags, ic.name, category),
      hasFill,
      hasDuotone,
      fillPath,
      duotonePath,
      score: scoreCandidate(ic.name, hasFill && hasDuotone),
    });
  }

  const chosenPhosphor = selectBalancedByCategory(phosphorCandidates, PER_WEIGHT);

  // 2. Collect Tabler candidates (filled + outline across the 7 categories)
  const tablerFilledCandidates = [];
  const tablerOutlineCandidates = [];
  for (const [slug, meta] of Object.entries(tablerMeta)) {
    const category = TABLER_CATEGORY_MAP[meta.category];
    if (!category) continue;
    const filledPath = path.join(tablerBase, 'icons/filled', `${slug}.svg`);
    const outlinePath = path.join(tablerBase, 'icons/outline', `${slug}.svg`);
    const hasFilled = Boolean(meta.styles?.filled) && fs.existsSync(filledPath);
    const hasOutline = Boolean(meta.styles?.outline) && fs.existsSync(outlinePath);
    if (!hasFilled && !hasOutline) continue;

    const baseEntry = {
      slug,
      name: toDisplayName(slug),
      category,
      tags: cleanTags(meta.tags, slug, category),
      score: scoreCandidate(slug, hasFilled && hasOutline),
    };
    if (hasFilled) tablerFilledCandidates.push({ ...baseEntry, svgPath: filledPath });
    if (hasOutline) tablerOutlineCandidates.push({ ...baseEntry, svgPath: outlinePath });
  }

  const chosenTablerFilled = selectBalancedByCategory(tablerFilledCandidates, PER_WEIGHT);
  // Prefer outline icons that also exist in chosenTablerFilled so weight switching feels cohesive,
  // then fill the rest with top-scoring outline icons across all 7 categories.
  const chosenFilledSlugs = new Set(chosenTablerFilled.map((i) => i.slug));
  const prioritizedOutline = tablerOutlineCandidates.map((item) => ({
    ...item,
    score: item.score + (chosenFilledSlugs.has(item.slug) ? 500 : 0),
  }));
  const chosenTablerOutline = selectBalancedByCategory(prioritizedOutline, PER_WEIGHT);

  // 3. Build normalized SVG tasks
  const tasks = [];
  for (const ic of chosenPhosphor) {
    if (ic.hasFill) {
      tasks.push({
        pack: 'phosphor',
        weight: 'fill',
        slug: ic.slug,
        name: ic.name,
        category: ic.category,
        tags: ic.tags,
        srcPath: ic.fillPath,
      });
    }
    if (ic.hasDuotone) {
      tasks.push({
        pack: 'phosphor',
        weight: 'duotone',
        slug: ic.slug,
        name: ic.name,
        category: ic.category,
        tags: ic.tags,
        srcPath: ic.duotonePath,
      });
    }
  }
  for (const ic of chosenTablerFilled) {
    tasks.push({
      pack: 'tabler',
      weight: 'filled',
      slug: ic.slug,
      name: ic.name,
      category: ic.category,
      tags: ic.tags,
      srcPath: ic.svgPath,
    });
  }
  for (const ic of chosenTablerOutline) {
    tasks.push({
      pack: 'tabler',
      weight: 'outline',
      slug: ic.slug,
      name: ic.name,
      category: ic.category,
      tags: ic.tags,
      srcPath: ic.svgPath,
    });
  }

  // 4. Clean output dir and write normalized SVGs
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const indexIcons = [];
  const uploadQueue = [];
  const stats = {
    byPackWeight: {},
    byCategory: {},
    totalRawBytes: 0,
    totalMinBytes: 0,
    duotoneWithOpacity: 0,
  };

  for (const task of tasks) {
    const rawSvg = fs.readFileSync(task.srcPath, 'utf8');
    const normalized = normalizeSvg(svgoOptimize, rawSvg, task.weight);
    const relPath = `${task.pack}/${task.weight}/${task.slug}.svg`;
    const outPath = path.join(OUT_DIR, relPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, normalized, 'utf8');

    const buf = Buffer.from(normalized, 'utf8');
    stats.totalRawBytes += Buffer.byteLength(rawSvg, 'utf8');
    stats.totalMinBytes += buf.length;

    const pwKey = `${task.pack}/${task.weight}`;
    stats.byPackWeight[pwKey] = (stats.byPackWeight[pwKey] || 0) + 1;
    stats.byCategory[task.category] = (stats.byCategory[task.category] || 0) + 1;
    if (task.weight === 'duotone' && /opacity=/.test(normalized)) {
      stats.duotoneWithOpacity += 1;
    }

    indexIcons.push({
      id: `${task.pack}:${task.weight}:${task.slug}`,
      name: task.name,
      pack: task.pack,
      weight: task.weight,
      category: task.category,
      tags: task.tags,
      url: `${CDN_BASE}/${relPath}`,
    });

    uploadQueue.push({
      objectKey: `${PREFIX}/${relPath}`,
      contentType: 'image/svg+xml; charset=utf-8',
      cacheControl: 'public, max-age=31536000, immutable',
      body: buf,
      md5: md5Buffer(buf),
    });
  }

  const indexPayload = {
    version: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    baseUrl: CDN_BASE,
    license: 'MIT',
    packs: [
      { id: 'phosphor', name: 'Phosphor Icons', license: 'MIT', weights: ['fill', 'duotone'] },
      { id: 'tabler', name: 'Tabler Icons', license: 'MIT', weights: ['filled', 'outline'] },
    ],
    categories: CATEGORIES,
    count: indexIcons.length,
    icons: indexIcons,
  };

  const indexJson = JSON.stringify(indexPayload);
  const indexBuf = Buffer.from(indexJson, 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'index.json'), indexBuf);

  // Upload SVGs first, then index.json last so clients never see broken URLs
  uploadQueue.push({
    objectKey: `${PREFIX}/index.json`,
    contentType: 'application/json; charset=utf-8',
    cacheControl: 'public, max-age=300',
    body: indexBuf,
    md5: md5Buffer(indexBuf),
  });

  const savedPct = stats.totalRawBytes > 0
    ? (((stats.totalRawBytes - stats.totalMinBytes) / stats.totalRawBytes) * 100).toFixed(1)
    : '0.0';

  console.log(`[design-icons] Built ${indexIcons.length} normalized SVGs into ${path.relative(ROOT, OUT_DIR)}`);
  console.log(`[design-icons] Breakdown by pack/weight:`, stats.byPackWeight);
  console.log(`[design-icons] Breakdown by category:`, stats.byCategory);
  console.log(`[design-icons] Duotone opacity layers preserved: ${stats.duotoneWithOpacity}/${stats.byPackWeight['phosphor/duotone'] || 0}`);
  console.log(`[design-icons] SVG size: ${(stats.totalRawBytes / 1024).toFixed(1)} KB -> ${(stats.totalMinBytes / 1024).toFixed(1)} KB (${savedPct}% saved)`);
  console.log(`[design-icons] index.json size: ${(indexBuf.length / 1024).toFixed(1)} KB`);

  if (UPLOAD) {
    await uploadBatchToR2(uploadQueue);
  }
}

main().catch((err) => {
  console.error('[design-icons] Fatal error:', err);
  process.exit(1);
});
