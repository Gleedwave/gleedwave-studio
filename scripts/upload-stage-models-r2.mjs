#!/usr/bin/env node
/**
 * Builds and (optionally) uploads the Stage 3D Asset & Template Library to the
 * `gleedwave-studio` Cloudflare R2 bucket, served at
 * https://templates.gleedwave.ai/stage/ .
 *
 * Nothing is downloaded by hand: this script
 *   1. fetches CC0 .glb models from pinned open mirrors of Kenney (kenney.nl)
 *      and Quaternius (quaternius.com) packs, verifying each source's CC0
 *      licence text at run time and skipping anything unverified, "exclusive",
 *      > 3 MiB, unsupported (Draco/Meshopt/Basis) or duplicated,
 *   2. makes every model a single self-contained .glb (embeds Kenney's shared
 *      `Textures/colormap.png`) so one CORS-enabled object is all the viewport
 *      needs,
 *   3. pulls 8–12 Poly Haven 1K HDRIs (all CC0),
 *   4. renders transparent 256px WebP thumbnails with headless Chrome,
 *   5. writes stage/models-index.json, stage/hdris-index.json and
 *      stage/scenes-index.json (20 starter scene templates),
 *   6. uploads everything with wrangler (skipped with --dry-run).
 *
 * Usage:
 *   node scripts/upload-stage-models-r2.mjs --dry-run              # stage locally, no upload
 *   node scripts/upload-stage-models-r2.mjs --dry-run --limit 60   # quick smoke run
 *   node scripts/upload-stage-models-r2.mjs --bucket gleedwave-studio
 *
 * Flags:
 *   --dry-run            Download/validate/render into <out>/stage but never call wrangler
 *   --limit <n>          Cap the number of models (round-robin across categories)
 *   --bucket <name>      R2 bucket (default: $R2_BUCKET or gleedwave-studio)
 *   --out <dir>          Staging root (default: r2-staging → r2-staging/stage/…)
 *   --cache <dir>        Raw download cache (default: _tmp_sources/stage-cache)
 *   --public-base <url>  Public URL prefix baked into manifests
 *                        (default: https://templates.gleedwave.ai/stage)
 *   --hdri-count <n>     Poly Haven HDRIs to stage (default 10, allowed 8–12)
 *   --max-mib <n>        Per-file size cap in MiB (default 3)
 *   --no-thumbs          Skip headless-Chrome thumbnail rendering
 *   --chrome <path>      Chrome/Chromium binary (default: autodetect / $CHROME_PATH)
 *   --concurrency <n>    Parallel downloads (default 12)
 *   --upload-concurrency <n>  Parallel wrangler uploads (default 4)
 *
 * The bucket also needs a one-time CORS rule so the Studio origin (served with
 * COEP: require-corp) can fetch assets with crossOrigin="anonymous". A ready
 * rule file is written to <out>/stage-r2-cors.json:
 *   npx wrangler r2 bucket cors set gleedwave-studio --file r2-staging/stage-r2-cors.json
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isGlb, makeSelfContained, parseGlb, validateForStage } from './lib/stage-glb.mjs';
import { buildStarterScenes, modelId } from './lib/stage-scenes.mjs';
import { renderThumbnails } from './lib/stage-thumbs.mjs';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--') ? args[idx + 1] : fallback;
}
const hasFlag = (flag) => args.includes(flag);

if (hasFlag('--help') || hasFlag('-h')) {
  const src = fs.readFileSync(import.meta.filename, 'utf8');
  console.log(src.slice(src.indexOf('/**'), src.indexOf('*/') + 2));
  process.exit(0);
}

const DRY_RUN = hasFlag('--dry-run');
const UPLOAD_ONLY = hasFlag('--upload-only');
const LIMIT = Number.parseInt(getArg('--limit', '0'), 10) || 0;
const BUCKET = getArg('--bucket', process.env.R2_BUCKET || 'gleedwave-studio');
const OUT_ROOT = path.resolve(ROOT, getArg('--out', 'r2-staging'));
const STAGE_DIR = path.join(OUT_ROOT, 'stage');
const CACHE_DIR = path.resolve(ROOT, getArg('--cache', '_tmp_sources/stage-cache'));
const PUBLIC_BASE = getArg('--public-base', 'https://templates.gleedwave.ai/stage').replace(/\/+$/, '');
const HDRI_COUNT = Math.min(12, Math.max(8, Number.parseInt(getArg('--hdri-count', '10'), 10) || 10));
const MAX_BYTES = Math.round((Number.parseFloat(getArg('--max-mib', '3')) || 3) * 1024 * 1024);
const SKIP_THUMBS = hasFlag('--no-thumbs');
const CONCURRENCY = Number.parseInt(getArg('--concurrency', '12'), 10) || 12;
const UPLOAD_CONCURRENCY = Number.parseInt(getArg('--upload-concurrency', '4'), 10) || 4;

const CACHE_CONTROL_ASSET = 'public, max-age=31536000, immutable';
const CACHE_CONTROL_INDEX = 'public, max-age=60';

const CATEGORIES = [
  'Furniture',
  'Electronics',
  'Food & Drink',
  'Nature',
  'Architecture/City',
  'Vehicles',
  'Props/Packaging',
  'Geometric/Podiums',
  'Characters/Simple',
];

// ───────────────────────────── Source definitions ─────────────────────────────

/** Pinned commits keep runs repeatable; override with --kenney-ref / --quaternius-ref. */
const KENNEY_REF = getArg('--kenney-ref', '3694c6879e487c108f55677be7dd2ca75b07cc3b');
const QUATERNIUS_REF = getArg('--quaternius-ref', 'e47a86cdc6a7c57ea8c8e515602953da2e24c50e');

const ELECTRONICS_RE =
  /^(computer|laptop|television|speaker|radio|toaster|ceilingFan|lamp|washer|dryer|kitchen(Blender|CoffeeMachine|Microwave|Fridge|Stove))/i;

/**
 * Kenney kits (https://kenney.nl/assets — all CC0). Each kit maps to a default
 * category; `rules` re-classify individual models; `exclude` drops modular
 * tile/track pieces that are useless as standalone staging props.
 */
const KENNEY_KITS = {
  furniture: { label: 'Furniture Kit', category: 'Furniture', rules: [[ELECTRONICS_RE, 'Electronics'], [/^cardboardBox/i, 'Props/Packaging']] },
  food: {
    label: 'Food Kit',
    category: 'Food & Drink',
    rules: [[/^(pizza-box|styrofoam|carton|bag|can(-|$)|candy-bar-wrapper|chocolate-wrapper|bottle-)/i, 'Props/Packaging']],
  },
  nature: { label: 'Nature Kit', category: 'Nature', exclude: /^(bridge|cliff|ground|path|fence|crops_dirt|platform)/i },
  'mini-forest': { label: 'Mini Forest', category: 'Nature' },
  'city-commercial': { label: 'City Kit: Commercial', category: 'Architecture/City' },
  'city-suburban': { label: 'City Kit: Suburban', category: 'Architecture/City' },
  'city-industrial': { label: 'City Kit: Industrial', category: 'Architecture/City' },
  'modular-buildings': { label: 'Modular Buildings', category: 'Architecture/City' },
  building: { label: 'Building Kit', category: 'Architecture/City' },
  'fantasy-town': { label: 'Fantasy Town Kit', category: 'Architecture/City', exclude: /^road/i },
  castle: { label: 'Castle Kit', category: 'Architecture/City' },
  'retro-urban': { label: 'Retro Urban Kit', category: 'Architecture/City', exclude: /^(road|grass|cliff)/i, rules: [[/^truck/i, 'Vehicles']] },
  car: { label: 'Car Kit', category: 'Vehicles', exclude: /^(debris|wheel)/i },
  'toy-car': { label: 'Toy Car Kit', category: 'Vehicles', exclude: /^(track|supports|smoke|gate|wheel)/i, rules: [[/^item-/i, 'Props/Packaging']] },
  racing: { label: 'Racing Kit', category: 'Props/Packaging', exclude: /^(road|ramp|rail|grass)/i, rules: [[/^raceCar/i, 'Vehicles']] },
  train: { label: 'Train Kit', category: 'Vehicles', exclude: /^(railroad|trainset|track)/i },
  watercraft: { label: 'Watercraft Kit', category: 'Vehicles', rules: [[/^(arrow|buoy|cargo|gate|ramp)/i, 'Props/Packaging']] },
  space: {
    label: 'Space Kit',
    category: 'Props/Packaging',
    exclude: /^(terrain|corridor|monorail|pipe|structure|supports|stairs|platform|hangar_round)/i,
    rules: [[/^(craft|rocket|rover|speeder)/i, 'Vehicles'], [/^(alien|astronaut)/i, 'Characters/Simple']],
  },
  survival: { label: 'Survival Kit', category: 'Props/Packaging', exclude: /^(floor|grass|patch|metal-panel|structure|fence|rock-flat)/i },
  pirate: { label: 'Pirate Kit', category: 'Props/Packaging', exclude: /^(patch|grass|structure|platform|castle|tower|mast)/i, rules: [[/^(boat|ship)/i, 'Vehicles'], [/^palm/i, 'Nature']] },
  holiday: { label: 'Holiday Kit', category: 'Props/Packaging', exclude: /^(cabin|floor|trainset|snow-flat)/i, rules: [[/^(gingerbread|nutcracker|snowman|reindeer)/i, 'Characters/Simple'], [/^train/i, 'Vehicles']] },
  graveyard: { label: 'Graveyard Kit', category: 'Props/Packaging', exclude: /^(brick-wall|fence|border|ground|road|path)/i, rules: [[/^character-/i, 'Characters/Simple'], [/^crypt/i, 'Architecture/City']] },
  weapon: { label: 'Weapon Pack', category: 'Props/Packaging' },
  blaster: { label: 'Blaster Kit', category: 'Props/Packaging' },
  'mini-market': { label: 'Mini Market', category: 'Props/Packaging', rules: [[/^character-/i, 'Characters/Simple']] },
  'mini-arcade': { label: 'Mini Arcade', category: 'Electronics', rules: [[/^(character-|wall|floor|column)/i, 'Characters/Simple'], [/^(wall|floor|column)/i, 'Architecture/City']] },
  'mini-skate': { label: 'Mini Skate', category: 'Props/Packaging' },
  'mini-arena': { label: 'Mini Arena', category: 'Props/Packaging' },
  'mini-dungeon': { label: 'Mini Dungeon', category: 'Props/Packaging' },
  prototype: {
    label: 'Prototype Kit',
    category: 'Geometric/Podiums',
    rules: [
      [/^(animal|figurine|hat|wheelchair)/i, 'Characters/Simple'],
      [/^vehicle/i, 'Vehicles'],
      [/^(weapon|number|coin|flag|crate|lever)/i, 'Props/Packaging'],
      [/^(door|wall-(window|door))/i, 'Architecture/City'],
    ],
  },
  'mini-characters': { label: 'Mini Characters', category: 'Characters/Simple', rules: [[/^(aid|wheelchair)/i, 'Props/Packaging']] },
  'blocky-characters': { label: 'Blocky Characters', category: 'Characters/Simple' },
  'cube-pets': { label: 'Cube Pets', category: 'Characters/Simple' },
};

/** Quaternius pack directories inside the mirror (licence table checked at run time). */
const QUATERNIUS_PACKS = {
  nature_pack: { label: 'Ultimate Nature Pack', category: 'Nature' },
  simple_nature_pack: { label: 'Simple Nature Pack', category: 'Nature' },
  crops_pack: { label: 'Ultimate Crops Pack', category: 'Food & Drink' },
  house_interior_pack: { label: 'Ultimate House Interior Pack', category: 'Furniture', rules: [[/(tv|television|computer|laptop|monitor|radio|speaker|phone|lamp|light|fridge|oven|microwave|washing|stove|fan)/i, 'Electronics']] },
  street_pack: { label: 'Modular Streets Pack', category: 'Architecture/City' },
  medieval_village_pack: { label: 'Medieval Village Pack', category: 'Architecture/City' },
  modular_medieval_buildings_pack: { label: 'Modular Medieval Buildings', category: 'Architecture/City' },
  buildings_pack_3: { label: 'Ultimate Buildings Pack', category: 'Architecture/City' },
  survival_pack: { label: 'Survival Pack', category: 'Props/Packaging' },
  rpg_items_pack: { label: 'Ultimate RPG Pack', category: 'Props/Packaging' },
  spaceships_pack: { label: 'Ultimate Spaceships Pack', category: 'Vehicles' },
  modular_men: { label: 'Ultimate Modular Men', category: 'Characters/Simple' },
  modular_women: { label: 'Ultimate Modular Women', category: 'Characters/Simple' },
  animals_pack: { label: 'Ultimate Animated Animals', category: 'Characters/Simple' },
  cute_fish_pack: { label: 'Animated Cute Fish', category: 'Characters/Simple' },
  // Present in the mirror but deliberately NOT listed above: any pack whose licence
  // row can't be verified as CC0-1.0 is skipped and reported.
};

// ───────────────────────────── Utilities ─────────────────────────────

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const MiB = (bytes) => (bytes / 1024 / 1024).toFixed(2);

function log(msg) {
  console.log(`[stage-r2] ${msg}`);
}

async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function fetchRetry(url, { json = false, text = false } = {}, attempts = 5) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const headers = { 'User-Agent': 'gleedwave-stage-library/1.0' };
      const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
      if (token && url.startsWith('https://api.github.com')) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(url, { headers });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (json) return await res.json();
      if (text) return await res.text();
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * 2 ** i));
    }
  }
  throw new Error(`${url}: ${lastErr?.message ?? lastErr}`);
}

async function cachedGet(cacheKey, url) {
  const file = path.join(CACHE_DIR, cacheKey);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const buf = await fetchRetry(url);
  if (!buf) return null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return buf;
}

const rawUrl = (repo, ref, p) =>
  `https://raw.githubusercontent.com/${repo}/${ref}/${p.split('/').map(encodeURIComponent).join('/')}`;

async function listTree(repo, ref) {
  const cacheFile = path.join(CACHE_DIR, 'trees', `${repo.replace('/', '_')}_${ref}.json`);
  let data;
  if (fs.existsSync(cacheFile)) {
    data = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  } else {
    data = await fetchRetry(`https://api.github.com/repos/${repo}/git/trees/${ref}?recursive=1`, { json: true });
    if (!data || data.truncated) throw new Error(`Could not list a complete tree for ${repo}@${ref}`);
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(data));
  }
  return data.tree.filter((e) => e.type === 'blob');
}

function humanize(raw) {
  return raw
    .replace(/\.glb$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function tagsFor(name, kitLabel, category, source) {
  const words = humanize(name)
    .toLowerCase()
    .split(' ')
    .filter((w) => w.length > 1 && !/^\d+$/.test(w));
  const extra = [...kitLabel.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['kit', 'pack', 'the'].includes(w))];
  const catWords = category.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  return [...new Set([...words, ...extra, ...catWords, source.toLowerCase()])].slice(0, 10);
}

function classify(cfg, baseName) {
  for (const [re, category] of cfg.rules ?? []) {
    if (re.test(baseName)) return category;
  }
  return cfg.category;
}

// ───────────────────────────── Candidate discovery ─────────────────────────────

const stats = {
  skipped: { notCc0: 0, exclusive: 0, excluded: 0, oversize: 0, unsupported: 0, duplicate: 0, failed: 0 },
  skipNotes: [],
};

function skip(kind, note) {
  stats.skipped[kind] += 1;
  if (stats.skipNotes.length < 60) stats.skipNotes.push(`${kind}: ${note}`);
}

async function discoverKenney() {
  const repo = 'shorepine/kenney';
  log(`Kenney mirror ${repo}@${KENNEY_REF.slice(0, 8)} — verifying CC0 licence…`);
  const licenseText = await fetchRetry(rawUrl(repo, KENNEY_REF, 'LICENSE.txt'), { text: true });
  if (!licenseText || !/Creative Commons Zero|CC0/i.test(licenseText)) {
    throw new Error('Kenney LICENSE.txt does not state CC0 — refusing to use this source');
  }
  const tree = await listTree(repo, KENNEY_REF);
  const out = [];
  for (const e of tree) {
    const m = /^3d\/([^/]+)\/([^/]+)\.glb$/i.exec(e.path);
    if (!m) continue;
    const [, kit, baseName] = m;
    const cfg = KENNEY_KITS[kit];
    if (!cfg) {
      continue; // kit not part of the curated library (not counted as a licence skip)
    }
    if (/_exclusive$/i.test(baseName)) {
      skip('exclusive', `kenney/${kit}/${baseName} (marked exclusive upstream)`);
      continue;
    }
    if (cfg.exclude?.test(baseName)) {
      skip('excluded', `kenney/${kit}/${baseName}`);
      continue;
    }
    out.push({
      source: 'Kenney',
      sourceKey: 'kenney',
      sourceUrl: 'https://kenney.nl/assets',
      repo,
      ref: KENNEY_REF,
      path: e.path,
      treeSize: e.size,
      kit,
      kitLabel: cfg.label,
      baseName,
      category: classify(cfg, baseName),
    });
  }
  return { candidates: out, info: { name: 'Kenney', url: 'https://kenney.nl', license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', mirror: `https://github.com/${repo}`, commit: KENNEY_REF } };
}

async function discoverQuaternius() {
  const repo = 'trebeljahr/quaternius-showcase';
  log(`Quaternius mirror ${repo}@${QUATERNIUS_REF.slice(0, 8)} — parsing per-pack licence table…`);
  const md = await fetchRetry(rawUrl(repo, QUATERNIUS_REF, 'LICENSES.md'), { text: true });
  if (!md) throw new Error('Quaternius LICENSES.md missing');
  const packLicense = new Map();
  for (const m of md.matchAll(/^\|\s*`([a-z0-9_]+)`\s*\|[^|]*\|\s*([A-Za-z0-9.\- ]+?)\s*\|/gm)) {
    packLicense.set(m[1], m[2]);
  }
  const dirToPack = new Map();
  for (const m of md.matchAll(/^\|\s*`([a-z0-9_]+)`\s*\|\s*`public\/glb\/([a-z0-9_]+)\/`\s*\|/gm)) {
    dirToPack.set(m[2], m[1]);
  }
  const explicitCc0Dirs = new Set(
    [...md.matchAll(/`public\/glb\/([a-z0-9_]+)\/`\s*holds[\s\S]{0,240}?\(CC0-1\.0\)/g)].map((m) => m[1]),
  );
  const isCc0Dir = (dir) => {
    if (explicitCc0Dirs.has(dir)) return true;
    const pack = dirToPack.get(dir) ?? dir;
    return packLicense.get(pack) === 'CC0-1.0';
  };

  const tree = await listTree(repo, QUATERNIUS_REF);
  const out = [];
  for (const e of tree) {
    const m = /^public\/glb\/([^/]+)\/(.+)\.glb$/i.exec(e.path);
    if (!m) continue;
    const [, dir, baseNameRaw] = m;
    const cfg = QUATERNIUS_PACKS[dir];
    if (!cfg) continue;
    if (!isCc0Dir(dir)) {
      skip('notCc0', `quaternius/${dir}/${baseNameRaw} (pack licence not verified as CC0-1.0)`);
      continue;
    }
    const baseName = baseNameRaw.replace(/\//g, '-');
    out.push({
      source: 'Quaternius',
      sourceKey: 'quaternius',
      sourceUrl: 'https://quaternius.com',
      repo,
      ref: QUATERNIUS_REF,
      path: e.path,
      treeSize: e.size,
      kit: dir.replace(/_/g, '-'),
      kitLabel: cfg.label,
      baseName,
      category: classify(cfg, baseName),
    });
  }
  return { candidates: out, info: { name: 'Quaternius', url: 'https://quaternius.com', license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', mirror: `https://github.com/${repo}`, commit: QUATERNIUS_REF } };
}

function applyLimit(candidates) {
  if (!LIMIT || candidates.length <= LIMIT) return candidates;
  const byCat = new Map(CATEGORIES.map((c) => [c, []]));
  for (const c of candidates) byCat.get(c.category).push(c);
  const picked = [];
  for (let round = 0; picked.length < LIMIT; round += 1) {
    let added = false;
    for (const list of byCat.values()) {
      if (list[round] && picked.length < LIMIT) {
        picked.push(list[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return picked;
}

// ───────────────────────────── Model processing ─────────────────────────────

async function processCandidate(c) {
  if (c.treeSize > MAX_BYTES) {
    skip('oversize', `${c.source}/${c.kit}/${c.baseName} (${MiB(c.treeSize)} MiB)`);
    return null;
  }
  try {
    const original = await cachedGet(`${c.sourceKey}/${c.ref.slice(0, 8)}/${c.path}`, rawUrl(c.repo, c.ref, c.path));
    if (!original || !isGlb(original)) {
      skip('failed', `${c.path} (not a GLB / missing)`);
      return null;
    }
    const parsed = parseGlb(original);
    const verdict = validateForStage(parsed.json);
    if (!verdict.ok) {
      skip('unsupported', `${c.path} (${verdict.reason})`);
      return null;
    }
    const dir = path.posix.dirname(c.path);
    const { buffer } = await makeSelfContained(original, parsed, async (uri) => {
      const rel = path.posix.normalize(path.posix.join(dir, uri));
      return cachedGet(`${c.sourceKey}/${c.ref.slice(0, 8)}/${rel}`, rawUrl(c.repo, c.ref, rel));
    });
    if (buffer.length > MAX_BYTES) {
      skip('oversize', `${c.source}/${c.kit}/${c.baseName} (${MiB(buffer.length)} MiB after texture embed)`);
      return null;
    }
    return { ...c, buffer, hash: sha256(buffer) };
  } catch (err) {
    skip('failed', `${c.path}: ${err.message}`);
    return null;
  }
}

function writeIfChanged(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file) && fs.statSync(file).size === buf.length && sha256(fs.readFileSync(file)) === sha256(buf)) return;
  fs.writeFileSync(file, buf);
}

// ───────────────────────────── Poly Haven HDRIs ─────────────────────────────

const PREFERRED_HDRIS = [
  'studio_small_03',
  'studio_small_08',
  'studio_small_09',
  'photo_studio_loft_hall',
  'brown_photostudio_02',
  'monochrome_studio',
  'empty_warehouse_01',
  'kloofendal_48d_partly_cloudy_puresky',
  'venice_sunset',
  'sunset_fairway',
  'royal_esplanade',
  'autumn_field_puresky',
  'industrial_sunset_02_puresky',
  'symmetrical_garden_02',
];

async function stageHdris() {
  log(`Poly Haven: selecting ${HDRI_COUNT} CC0 1K HDRIs…`);
  const all = await fetchRetry('https://api.polyhaven.com/assets?t=hdris', { json: true });
  if (!all) throw new Error('Poly Haven asset list unavailable');
  const ids = [
    ...PREFERRED_HDRIS.filter((id) => all[id]),
    ...Object.entries(all)
      .sort((a, b) => (b[1].download_count ?? 0) - (a[1].download_count ?? 0))
      .map(([id]) => id),
  ];
  const picked = [];
  const entries = [];
  for (const id of [...new Set(ids)]) {
    if (entries.length >= HDRI_COUNT) break;
    const files = await fetchRetry(`https://api.polyhaven.com/files/${id}`, { json: true });
    const hdr = files?.hdri?.['1k']?.hdr;
    if (!hdr?.url) continue;
    if (hdr.size > MAX_BYTES) {
      skip('oversize', `polyhaven/${id} (${MiB(hdr.size)} MiB)`);
      continue;
    }
    const buf = await cachedGet(`polyhaven/${id}_1k.hdr`, hdr.url);
    if (!buf || buf.subarray(0, 10).toString('latin1') !== '#?RADIANCE') {
      skip('failed', `polyhaven/${id} (not a Radiance HDR)`);
      continue;
    }
    if (hdr.md5 && crypto.createHash('md5').update(buf).digest('hex') !== hdr.md5) {
      skip('failed', `polyhaven/${id} (md5 mismatch)`);
      continue;
    }
    const hash = sha256(buf).slice(0, 8);
    const file = `hdris/${id}_1k.${hash}.hdr`;
    writeIfChanged(path.join(STAGE_DIR, file), buf);

    let thumbFile;
    const thumb = await cachedGet(
      `polyhaven/${id}.thumb.png`,
      `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=256&height=144`,
    );
    if (thumb) {
      thumbFile = `thumbs/hdri-${id}.${sha256(thumb).slice(0, 8)}.png`;
      writeIfChanged(path.join(STAGE_DIR, thumbFile), thumb);
    }
    const meta = all[id];
    picked.push(id);
    entries.push({
      id: `polyhaven-${id}`,
      name: humanize(meta.name ?? id),
      category: (meta.categories ?? []).includes('studio') ? 'Studio' : (meta.categories ?? []).includes('indoor') ? 'Indoor' : 'Outdoor',
      tags: [...new Set([...(meta.categories ?? []), ...(meta.tags ?? [])])].slice(0, 8),
      url: `${PUBLIC_BASE}/${file}`,
      ...(thumbFile ? { thumbUrl: `${PUBLIC_BASE}/${thumbFile}` } : {}),
      sizeBytes: buf.length,
      resolution: '1k',
      license: 'CC0',
      source: 'Poly Haven',
      _file: file,
      _thumbFile: thumbFile,
    });
  }
  if (entries.length < 8) throw new Error(`Only ${entries.length} HDRIs staged (need ≥ 8)`);
  return entries;
}

// ───────────────────────────── Upload ─────────────────────────────

const CONTENT_TYPES = {
  '.glb': 'model/gltf-binary',
  '.hdr': 'image/vnd.radiance',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

async function resolveCloudflareAccountId(token) {
  if (process.env.CLOUDFLARE_ACCOUNT_ID) return process.env.CLOUDFLARE_ACCOUNT_ID;
  const res = await fetch('https://api.cloudflare.com/client/v4/accounts?per_page=50', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Cloudflare accounts lookup failed: HTTP ${res.status}`);
  const data = await res.json();
  const id = data?.result?.[0]?.id;
  if (!id) throw new Error('Cloudflare accounts lookup returned no account ID');
  return id;
}

async function uploadAll(files) {
  const statePath = path.join(STAGE_DIR, '.upload-state.json');
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {};
  const bucketState = (state[BUCKET] ??= {});
  const immutable = files.filter((f) => f.cacheControl === CACHE_CONTROL_ASSET);
  const manifests = files.filter((f) => f.cacheControl === CACHE_CONTROL_INDEX);

  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  let put;
  let concurrency = UPLOAD_CONCURRENCY;

  if (apiToken) {
    const accountId = await resolveCloudflareAccountId(apiToken);
    if (!args.includes('--upload-concurrency')) concurrency = 16;
    const baseUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${encodeURIComponent(BUCKET)}/objects`;
    let cooldownUntil = 0;
    let loggedCooldownUntil = 0;

    const pauseFor = (waitSec, reason) => {
      const target = Date.now() + Math.max(1, waitSec) * 1000;
      if (target > cooldownUntil) cooldownUntil = target;
      if (cooldownUntil > loggedCooldownUntil + 5000) {
        loggedCooldownUntil = cooldownUntil;
        log(`  ${reason} — pausing ${Math.ceil((cooldownUntil - Date.now()) / 1000)}s for rate-limit window reset…`);
        fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
      }
    };

    const parseRateLimit = (headerVal) => {
      if (!headerVal) return null;
      const rMatch = /(?:^|[,;\s])r=(\d+)/.exec(headerVal);
      const tMatch = /(?:^|[,;\s])t=(\d+)/.exec(headerVal);
      return {
        remaining: rMatch ? Number.parseInt(rMatch[1], 10) : null,
        resetSec: tMatch ? Number.parseInt(tMatch[1], 10) : null,
      };
    };

    put = async (f) => {
      const encodedKey = f.key.split('/').map(encodeURIComponent).join('/');
      const body = await fs.promises.readFile(f.abs);
      let lastErr;
      let nonRateErrors = 0;
      for (let attempt = 1; attempt <= 24; attempt += 1) {
        while (Date.now() < cooldownUntil) {
          await new Promise((r) => setTimeout(r, Math.min(5000, Math.max(200, cooldownUntil - Date.now()))));
        }
        try {
          const res = await fetch(`${baseUrl}/${encodedKey}`, {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': f.contentType,
              'Cache-Control': f.cacheControl,
            },
            body,
          });
          const rl = parseRateLimit(res.headers.get('ratelimit'));
          if (res.ok) {
            if (rl && rl.remaining !== null && rl.remaining <= concurrency && rl.resetSec && rl.resetSec > 0) {
              pauseFor(rl.resetSec + 2, `Rate-limit quota low (r=${rl.remaining})`);
            }
            return;
          }
          if (res.status === 429) {
            const retryAfter = Number.parseInt(res.headers.get('retry-after') || '', 10);
            const waitSec = Number.isFinite(retryAfter) && retryAfter > 0
              ? retryAfter + 2
              : rl?.resetSec && rl.resetSec > 0
                ? rl.resetSec + 2
                : 60;
            pauseFor(waitSec, 'HTTP 429 rate limited');
            continue;
          }
          const text = await res.text().catch(() => '');
          lastErr = new Error(`R2 PUT ${f.key}: HTTP ${res.status} ${text.slice(0, 200)}`);
          if (res.status < 500) throw lastErr;
          nonRateErrors += 1;
          if (nonRateErrors >= 4) throw lastErr;
        } catch (err) {
          lastErr = err;
          if (err?.message?.includes('HTTP 4') && !err.message.includes('HTTP 429')) throw err;
          nonRateErrors += 1;
          if (nonRateErrors >= 4) throw lastErr;
        }
        await new Promise((r) => setTimeout(r, 500 * nonRateErrors * nonRateErrors));
      }
      throw lastErr ?? new Error(`R2 PUT ${f.key}: exceeded retry budget`);
    };
    log(`Using Cloudflare R2 REST API (account ${accountId.slice(0, 8)}…, concurrency ${concurrency})`);
  } else {
    put = async (f) => {
      await execFileAsync(
        'npx',
        [
          '--yes',
          'wrangler',
          'r2',
          'object',
          'put',
          `${BUCKET}/${f.key}`,
          '--file',
          f.abs,
          '--content-type',
          f.contentType,
          '--cache-control',
          f.cacheControl,
          '--remote',
        ],
        { cwd: ROOT, maxBuffer: 16 * 1024 * 1024 },
      );
    };
  }

  const pending = immutable.filter((f) => bucketState[f.key] !== f.sha);
  log(`Uploading ${pending.length} new assets (${immutable.length - pending.length} already uploaded) to r2://${BUCKET}/stage/ …`);
  let done = 0;
  await pool(pending, concurrency, async (f) => {
    await put(f);
    bucketState[f.key] = f.sha;
    done += 1;
    if (done % 100 === 0 || done === pending.length) {
      log(`  uploaded ${done}/${pending.length}`);
      fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
    }
  });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));

  // Manifests last so a half-finished run never publishes an index pointing at missing objects.
  for (const f of manifests) {
    await put(f);
    log(`  published ${f.key}`);
  }
}

// ───────────────────────────── Main ─────────────────────────────

async function main() {
  const started = Date.now();
  if (UPLOAD_ONLY) {
    if (DRY_RUN) throw new Error('--upload-only cannot be combined with --dry-run');
    log(`UPLOAD-ONLY — uploading staged files from ${path.relative(ROOT, STAGE_DIR)}/ to r2://${BUCKET}/stage/`);
    const inventory = [];
    const addFile = (rel, cacheControl) => {
      const abs = path.join(STAGE_DIR, rel);
      const buf = fs.readFileSync(abs);
      inventory.push({
        rel,
        abs,
        key: `stage/${rel}`,
        bytes: buf.length,
        sha: sha256(buf),
        contentType: CONTENT_TYPES[path.extname(rel)] ?? 'application/octet-stream',
        cacheControl,
      });
    };
    for (const sub of ['models', 'thumbs', 'hdris']) {
      const dir = path.join(STAGE_DIR, sub);
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).sort()) {
        addFile(`${sub}/${f}`, CACHE_CONTROL_ASSET);
      }
    }
    for (const manifest of ['models-index.json', 'hdris-index.json', 'scenes-index.json']) {
      const abs = path.join(STAGE_DIR, manifest);
      if (!fs.existsSync(abs)) throw new Error(`Missing staged manifest: ${abs}`);
      addFile(manifest, CACHE_CONTROL_INDEX);
    }
    log(`Loaded ${inventory.length} staged files from ${path.relative(ROOT, STAGE_DIR)}/`);
    await uploadAll(inventory);
    log(`Upload complete in ${Math.round((Date.now() - started) / 1000)}s`);
    return;
  }
  log(`${DRY_RUN ? 'DRY RUN — nothing will be uploaded' : `LIVE — uploading to r2://${BUCKET}/stage/`}${LIMIT ? ` (limit ${LIMIT})` : ''}`);
  fs.mkdirSync(path.join(STAGE_DIR, 'models'), { recursive: true });

  // 1. Discover candidates (CC0 verified per source).
  const [kenney, quaternius] = await Promise.all([discoverKenney(), discoverQuaternius()]);
  const sources = [kenney.info, quaternius.info];
  const discovered = [...kenney.candidates, ...quaternius.candidates].sort((a, b) =>
    `${a.sourceKey}/${a.kit}/${a.baseName}`.localeCompare(`${b.sourceKey}/${b.kit}/${b.baseName}`),
  );
  log(`Discovered ${discovered.length} candidate models across ${new Set(discovered.map((c) => `${c.sourceKey}/${c.kit}`)).size} packs`);
  const selected = applyLimit(discovered);

  // 2. Download → validate → self-contain.
  log(`Downloading & validating ${selected.length} models (concurrency ${CONCURRENCY})…`);
  let progress = 0;
  const processed = await pool(selected, CONCURRENCY, async (c) => {
    const r = await processCandidate(c);
    progress += 1;
    if (progress % 250 === 0) log(`  processed ${progress}/${selected.length}`);
    return r;
  });

  // 3. De-duplicate by content hash, assign ids, stage files.
  const seenHash = new Set();
  const usedIds = new Set();
  const models = [];
  for (const p of processed) {
    if (!p) continue;
    if (seenHash.has(p.hash)) {
      skip('duplicate', `${p.source}/${p.kit}/${p.baseName}`);
      continue;
    }
    seenHash.add(p.hash);
    let id = modelId(p.sourceKey, p.kit, p.baseName);
    if (usedIds.has(id)) id = `${id}-${p.hash.slice(0, 4)}`;
    usedIds.add(id);
    const h8 = p.hash.slice(0, 8);
    const file = `models/${id}.${h8}.glb`;
    writeIfChanged(path.join(STAGE_DIR, file), p.buffer);
    models.push({
      id,
      name: humanize(p.baseName),
      category: p.category,
      tags: tagsFor(p.baseName, p.kitLabel, p.category, p.source),
      url: `${PUBLIC_BASE}/${file}`,
      sizeBytes: p.buffer.length,
      license: 'CC0',
      source: p.source,
      kit: p.kitLabel,
      _file: file,
      _hash8: h8,
    });
  }
  if (models.length === 0) throw new Error('No models staged');
  log(`Staged ${models.length} CC0 models`);

  // 4. Thumbnails (headless Chrome → transparent 256px WebP).
  let thumbReport = { rendered: 0, failed: 0, skipped: SKIP_THUMBS ? '--no-thumbs' : null };
  if (!SKIP_THUMBS) {
    const thumbsDir = path.join(STAGE_DIR, 'thumbs');
    fs.mkdirSync(thumbsDir, { recursive: true });
    const jobs = [];
    for (const m of models) {
      const thumbName = `${m.id}.${m._hash8}`;
      if (fs.existsSync(path.join(thumbsDir, `${thumbName}.webp`))) continue;
      jobs.push({ id: thumbName, file: path.basename(m._file) });
    }
    log(`Rendering ${jobs.length} thumbnails (${models.length - jobs.length} cached)…`);
    if (jobs.length > 0) {
      const res = await renderThumbnails({
        jobs,
        glbDir: path.join(STAGE_DIR, 'models'),
        outDir: thumbsDir,
        threeDir: path.join(ROOT, 'node_modules/three'),
        chrome: getArg('--chrome'),
      });
      thumbReport = { rendered: res.ok.size, failed: res.failed.size, skipped: res.skipped ?? null };
      for (const [id, why] of res.failed) log(`  thumbnail failed: ${id}: ${why}`);
      if (res.skipped) log(`  ⚠ thumbnails: ${res.skipped}`);
    }
    for (const m of models) {
      const thumbName = `thumbs/${m.id}.${m._hash8}.webp`;
      if (fs.existsSync(path.join(STAGE_DIR, thumbName))) {
        m.thumbUrl = `${PUBLIC_BASE}/${thumbName}`;
        m._thumbFile = thumbName;
      }
    }
  }

  // 5. HDRIs.
  const hdris = await stageHdris();

  // 6. Manifests.
  const generatedAt = new Date().toISOString();
  const groups = Object.fromEntries(CATEGORIES.map((c) => [c, []]));
  for (const m of models) groups[m.category].push(m);
  for (const list of Object.values(groups)) list.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const strip = ({ _file, _hash8, _thumbFile, ...rest }) => rest;
  const categoryCounts = CATEGORIES.map((name) => ({ name, count: groups[name].length })).filter((c) => c.count > 0);
  const modelsIndex = {
    schema: 1,
    generatedAt,
    license: 'CC0-1.0',
    base: PUBLIC_BASE,
    counts: { models: models.length },
    categories: categoryCounts,
    sources,
    groups: Object.fromEntries(Object.entries(groups).filter(([, v]) => v.length > 0).map(([k, v]) => [k, v.map(strip)])),
  };

  const hdrisIndex = {
    schema: 1,
    generatedAt,
    license: 'CC0-1.0',
    base: PUBLIC_BASE,
    counts: { hdris: hdris.length },
    source: { name: 'Poly Haven', url: 'https://polyhaven.com', license: 'CC0-1.0', licenseUrl: 'https://polyhaven.com/license' },
    hdris: hdris.map(strip),
  };

  const byId = new Map(models.map((m) => [m.id, m]));
  const unresolved = [];
  const scenes = buildStarterScenes().map((scene) => {
    const props = [];
    for (const p of scene.props) {
      const m = byId.get(p.model);
      if (!m) {
        unresolved.push(`${scene.id}: ${p.model}`);
        continue;
      }
      props.push({ modelId: m.id, name: m.name, url: m.url, sizeBytes: m.sizeBytes, position: p.position, rotation: p.rotation, size: p.size });
    }
    return { ...scene, props };
  });
  const scenesIndex = { schema: 1, generatedAt, license: 'CC0-1.0', base: PUBLIC_BASE, counts: { scenes: scenes.length }, scenes };

  const writeJson = (rel, data) => {
    const buf = Buffer.from(JSON.stringify(data));
    fs.writeFileSync(path.join(STAGE_DIR, rel), buf);
    return buf;
  };
  writeJson('models-index.json', modelsIndex);
  writeJson('hdris-index.json', hdrisIndex);
  writeJson('scenes-index.json', scenesIndex);

  // CORS helper (never uploaded as an object).
  fs.writeFileSync(
    path.join(OUT_ROOT, 'stage-r2-cors.json'),
    JSON.stringify(
      {
        rules: [
          {
            allowed: {
              origins: ['https://studio.gleedwave.ai', 'http://localhost:5173', 'http://localhost:4173'],
              methods: ['GET', 'HEAD'],
              headers: ['*'],
            },
            exposeHeaders: ['ETag', 'Content-Length', 'Content-Type'],
            maxAgeSeconds: 86400,
          },
        ],
      },
      null,
      2,
    ),
  );

  // 7. Prune stale staged files (e.g. from an earlier --limit run) so totals are exact.
  const referenced = new Set([
    ...models.flatMap((m) => [m._file, m._thumbFile].filter(Boolean)),
    ...hdris.flatMap((h) => [h._file, h._thumbFile].filter(Boolean)),
    'models-index.json',
    'hdris-index.json',
    'scenes-index.json',
    '.upload-state.json',
  ]);
  for (const sub of ['models', 'thumbs', 'hdris']) {
    const dir = path.join(STAGE_DIR, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!referenced.has(`${sub}/${f}`)) fs.rmSync(path.join(dir, f));
    }
  }

  // 8. Inventory of everything that would be uploaded.
  const inventory = [];
  const addFile = (rel, cacheControl) => {
    const abs = path.join(STAGE_DIR, rel);
    const buf = fs.readFileSync(abs);
    inventory.push({
      rel,
      abs,
      key: `stage/${rel}`,
      bytes: buf.length,
      sha: sha256(buf),
      contentType: CONTENT_TYPES[path.extname(rel)] ?? 'application/octet-stream',
      cacheControl,
    });
  };
  for (const rel of referenced) {
    if (rel.endsWith('.upload-state.json')) continue;
    addFile(rel, rel.endsWith('-index.json') ? CACHE_CONTROL_INDEX : CACHE_CONTROL_ASSET);
  }

  const sum = (pred) => inventory.filter(pred).reduce((n, f) => n + f.bytes, 0);
  const totalBytes = sum(() => true);
  const bytesBy = {
    models: sum((f) => f.rel.startsWith('models/')),
    hdris: sum((f) => f.rel.startsWith('hdris/')),
    thumbs: sum((f) => f.rel.startsWith('thumbs/')),
    manifests: sum((f) => f.rel.endsWith('-index.json')),
  };
  const oversize = inventory.filter((f) => f.bytes > MAX_BYTES);
  const largest = [...inventory].sort((a, b) => b.bytes - a.bytes)[0];

  const bySource = {};
  for (const m of models) bySource[m.source] = (bySource[m.source] ?? 0) + 1;

  const report = {
    mode: DRY_RUN ? 'dry-run' : 'upload',
    bucket: BUCKET,
    publicBase: PUBLIC_BASE,
    generatedAt,
    counts: {
      cc0Models: models.length,
      hdris: hdris.length,
      starterScenes: scenes.length,
      modelThumbnails: models.filter((m) => m.thumbUrl).length,
      hdriThumbnails: hdris.filter((h) => h.thumbUrl).length,
      filesStaged: inventory.length,
    },
    modelsByCategory: Object.fromEntries(categoryCounts.map((c) => [c.name, c.count])),
    modelsBySource: bySource,
    bytes: { total: totalBytes, ...bytesBy },
    totalMiB: Number(MiB(totalBytes)),
    largestFile: { key: largest.key, bytes: largest.bytes },
    filesOverCap: oversize.map((f) => f.key),
    skipped: stats.skipped,
    skipSamples: stats.skipNotes,
    unresolvedSceneProps: unresolved,
    thumbnails: thumbReport,
    cors: 'r2-staging/stage-r2-cors.json (apply once with wrangler r2 bucket cors set)',
    elapsedSec: Math.round((Date.now() - started) / 1000),
  };
  fs.writeFileSync(path.join(OUT_ROOT, 'stage-report.json'), JSON.stringify(report, null, 2));

  // 9. Summary.
  console.log('\n──────────── Stage library summary ────────────');
  console.log(`Mode               : ${report.mode}${DRY_RUN ? ' (no R2 writes)' : ''}`);
  console.log(`Bucket / base      : ${BUCKET} → ${PUBLIC_BASE}/`);
  console.log(`CC0 models         : ${models.length}   (${Object.entries(bySource).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  for (const c of categoryCounts) console.log(`   ${c.name.padEnd(20)} ${c.count}`);
  console.log(`Poly Haven HDRIs   : ${hdris.length}   (1K .hdr, CC0)`);
  console.log(`Starter scenes     : ${scenes.length}`);
  console.log(`Thumbnails         : ${report.counts.modelThumbnails} model + ${report.counts.hdriThumbnails} HDRI`);
  console.log(`Files staged       : ${inventory.length}`);
  console.log(`Total staged       : ${MiB(totalBytes)} MiB  (models ${MiB(bytesBy.models)}, HDRIs ${MiB(bytesBy.hdris)}, thumbs ${MiB(bytesBy.thumbs)}, manifests ${MiB(bytesBy.manifests)})`);
  console.log(`Largest file       : ${largest.key} (${MiB(largest.bytes)} MiB)  — cap ${MiB(MAX_BYTES)} MiB, files over cap: ${oversize.length}`);
  console.log(`Skipped            : ${JSON.stringify(stats.skipped)}`);
  if (unresolved.length) console.log(`⚠ Unresolved scene props (dropped): ${unresolved.join(', ')}`);
  console.log(`Staging dir        : ${path.relative(ROOT, STAGE_DIR)}/   report: ${path.relative(ROOT, path.join(OUT_ROOT, 'stage-report.json'))}`);

  if (oversize.length > 0) throw new Error(`Refusing to continue: ${oversize.length} files exceed the size cap`);

  if (DRY_RUN) {
    console.log('\nDRY RUN complete — no wrangler/R2 calls were made.');
    return;
  }
  await uploadAll(inventory);
  console.log('\nUpload complete.');
}

main().catch((err) => {
  console.error(`[stage-r2] FAILED: ${err.stack || err.message}`);
  process.exit(1);
});
