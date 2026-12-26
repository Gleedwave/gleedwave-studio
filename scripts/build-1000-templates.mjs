#!/usr/bin/env node
/**
 * build-1000-templates.mjs — repeatable builder for the Gleedwave Studio template library.
 *
 *   node scripts/build-1000-templates.mjs --dry-run            # compute + report, write nothing
 *   node scripts/build-1000-templates.mjs                      # write the upload set into ./r2-staging
 *   node scripts/build-1000-templates.mjs --limit 50 --dry-run # quick smoke run (50 generated originals)
 *
 * Flags
 *   --dry-run            Build everything in memory, print the report, write no files.
 *   --limit N            Cap the number of *generated* originals (for quick iterations).
 *   --bucket NAME        R2 bucket the output is destined for (default: gleedwave-studio).
 *   --out DIR            Staging directory (default: r2-staging, git-ignored).
 *   --public-base URL    Public origin that serves the bucket (default: https://templates.gleedwave.ai).
 *   --target N           Minimum unique templates required (default: 1000, exit 1 if not reached).
 *   --no-remote          Do not GET the live templates-index.json (use the cached copy / local sources only).
 *
 * What it merges (never overwrites a prior batch — everything is merged and de-duplicated by id/source):
 *   1. the live R2 index (`<public-base>/templates-index.json`, read-only GET),
 *   2. legacy converted templates in `public/dist-templates` (or ./dist-templates, or git HEAD) —
 *      only entries missing from R2 are staged for upload,
 *   3. any previously staged index in the output directory,
 *   4. ~780 parametric Gleedwave originals generated in the Canvas JSON schema
 *      (see scripts/lib/templates/*).
 * It never touches the network except for that one GET and never uploads anything.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGenerator } from './lib/templates/generate.mjs';
import { CATEGORY_SPECS } from './lib/templates/blueprints/index.mjs';
import { aspectLabel, slugify } from './lib/templates/util.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ----------------------------------------------------------------------------- CLI
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};
const DRY = flag('dry-run');
const LIMIT = opt('limit') ? Number(opt('limit')) : Infinity;
const BUCKET = opt('bucket', 'gleedwave-studio');
const OUT = path.resolve(ROOT, opt('out', 'r2-staging'));
const PUBLIC_BASE = String(opt('public-base', 'https://templates.gleedwave.ai')).replace(/\/+$/, '');
const TARGET = Number(opt('target', 1000));
const NO_REMOTE = flag('no-remote');

const MiB = (n) => (n / 1048576).toFixed(2);
const log = (...a) => console.log(...a);

const CACHE_INDEX = 'public, max-age=60';
const CACHE_IMMUTABLE = 'public, max-age=31536000, immutable';

// ----------------------------------------------------------------------------- helpers
const LICENSE_BY_SOURCE = {
  Gleedwave: 'CC0/Original',
  Studio: 'CC0/Original',
  Canvix: 'MIT',
  OpenTempl: 'MIT',
  OpenDesign: 'MIT',
  Marketifyall: 'Open-source (verify upstream)',
};

function licenseFor(source) {
  return LICENSE_BY_SOURCE[source] ?? 'Open-source (see OPEN_SOURCE_CREDITS.md)';
}

const CAT = Object.fromEntries(CATEGORY_SPECS.map((c) => [c.key, c]));

const L = (key) => CAT[key].label;
const LEGACY_NAMES = ['Social', 'Thumbnails', 'Posters', 'Decks', 'Quotes', 'Cards'];

/** Re-map any historical entry onto the 12 core categories (tags/title first, then geometry). */
function classify(e) {
  const hay = `${e.title ?? ''} ${(e.tags ?? []).join(' ')}`.toLowerCase();
  const w = Number(e.width) || 1080;
  const h = Number(e.height) || 1080;
  const r = w / h;
  const legacy = e.category;
  const has = (re) => re.test(hay);
  if (has(/\b(resume|curriculum|cv)\b/)) return L('resume-cv');
  if (has(/infographic/)) return L('infographic');
  if (has(/\b(invitation|invite|rsvp|wedding|save the date|baby shower)\b/)) return L('invitation');
  if (has(/business card|namecard|name card/) || (w <= 1200 && h <= 700 && r > 1.5 && r < 1.95)) return L('business-card');
  if (r >= 2.6) return L('banner-header');
  if (r > 0.5 && r < 0.62) return L('story');
  if (has(/\b(youtube|thumbnail)\b/) || legacy === 'Thumbnails') return L('youtube-thumbnail');
  if (has(/\b(slide|deck|presentation|pitch)\b/) || legacy === 'Decks') return r > 1.3 ? L('presentation') : L('flyer-poster');
  if (r > 1.6 && r < 1.95) return w >= 1600 ? L('presentation') : L('youtube-thumbnail');
  if (r >= 1.95) return L('banner-header');
  if (has(/\b(story|reel|tiktok|vertical)\b/)) return L('story');
  if (has(/\bquote\b/) || legacy === 'Quotes') return L('quote-card');
  if (has(/\b(flyer|poster|brochure|leaflet|menu)\b/) || legacy === 'Posters') return r < 0.9 ? L('flyer-poster') : L('instagram-post');
  if (has(/\b(sale|promo|product|offer|discount|shop|launch)\b/)) return L('product-promo');
  if (has(/\b(banner|header|cover)\b/)) return L('banner-header');
  if (r < 0.7) return L('flyer-poster');
  return L('instagram-post');
}

const LEGACY_OF_CATEGORY = Object.fromEntries(CATEGORY_SPECS.map((c) => [c.label, c.legacy]));

function readJsonIfExists(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function gitShow(rel) {
  try {
    return execFileSync('git', ['show', `HEAD:${rel}`], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

function normalizeIndexShape(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.templates)) return raw.templates;
  if (raw && Array.isArray(raw.items)) return raw.items;
  return [];
}

// ----------------------------------------------------------------------------- 1. live R2 index
async function loadLiveIndex() {
  const cacheFile = path.join(OUT, '.cache', 'live-index.json');
  const fromCache = (why) => {
    const cached = readJsonIfExists(cacheFile);
    return cached ? { entries: normalizeIndexShape(cached), origin: `cache ${path.relative(ROOT, cacheFile)} (${why})` } : null;
  };
  if (NO_REMOTE) return fromCache('--no-remote') ?? { entries: [], origin: 'skipped (--no-remote)' };
  try {
    const res = await fetch(`${PUBLIC_BASE}/templates-index.json`, { headers: { 'cache-control': 'no-cache' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const entries = normalizeIndexShape(JSON.parse(text));
    if (!DRY) {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile, text);
    }
    return { entries, origin: `live GET ${PUBLIC_BASE}/templates-index.json` };
  } catch (err) {
    const cached = fromCache(`fetch failed: ${err.message}`);
    if (cached) return cached;
    log(`  ! could not read the live index (${err.message}); continuing without it`);
    return { entries: [], origin: `unavailable (${err.message})` };
  }
}

// ----------------------------------------------------------------------------- 2. legacy local dist-templates
function loadLegacyLocal() {
  const candidates = [path.join(ROOT, 'dist-templates'), path.join(ROOT, 'public', 'dist-templates')];
  for (const dir of candidates) {
    const idx = readJsonIfExists(path.join(dir, 'index.json'));
    if (idx) {
      return {
        origin: path.relative(ROOT, dir),
        entries: normalizeIndexShape(idx),
        read: (rel) => {
          try {
            return fs.readFileSync(path.join(dir, rel));
          } catch {
            return null;
          }
        },
      };
    }
  }
  const raw = gitShow('public/dist-templates/index.json');
  if (raw) {
    return {
      origin: 'git HEAD:public/dist-templates',
      entries: normalizeIndexShape(JSON.parse(raw.toString('utf8'))),
      read: (rel) => gitShow(`public/dist-templates/${rel}`),
    };
  }
  return { origin: 'none', entries: [], read: () => null };
}

// ----------------------------------------------------------------------------- main
async function main() {
  const started = Date.now();
  log(`\n=== Gleedwave template library build ${DRY ? '(DRY RUN — nothing is written)' : ''} ===`);
  log(`bucket: ${BUCKET}   public base: ${PUBLIC_BASE}   out: ${path.relative(ROOT, OUT) || '.'}`);

  /** id -> { entry, files: [{key, data}] , origin } */
  const byId = new Map();
  const notes = { droppedDuplicates: [], sourcesOrigins: {} };
  const staged = []; // { key, data(Buffer|string), contentType }

  const addEntry = (entry, origin) => {
    const idKey = String(entry.id).toLowerCase();
    if (byId.has(idKey)) {
      notes.droppedDuplicates.push(`${entry.id} (${origin}; already from ${byId.get(idKey).origin})`);
      return false;
    }
    byId.set(idKey, { entry, origin });
    return true;
  };

  // 1. live R2 ---------------------------------------------------------------
  const live = await loadLiveIndex();
  notes.sourcesOrigins.live = `${live.origin}: ${live.entries.length} entries`;
  for (const e of live.entries) addEntry({ ...e, _from: 'r2' }, 'live R2');

  // 2. legacy dist-templates -------------------------------------------------
  const legacy = loadLegacyLocal();
  notes.sourcesOrigins.legacy = `${legacy.origin}: ${legacy.entries.length} entries`;
  let legacyOnly = 0;
  for (const raw of legacy.entries) {
    if (byId.has(String(raw.id).toLowerCase())) continue;
    const jsonRel = raw.file ?? `templates/${raw.id}.json`;
    const thumbRel = raw.thumb_url ?? raw.thumb ?? `thumbs/${raw.id}.webp`;
    const json = legacy.read(jsonRel);
    const thumb = legacy.read(thumbRel);
    if (!json || !thumb) {
      log(`  ! legacy ${raw.id}: missing ${!json ? jsonRel : thumbRel} — skipped`);
      continue;
    }
    const ext = path.extname(thumbRel) || '.webp';
    const entry = { ...raw, file: `items/${raw.id}.json`, thumb: `thumbs/${raw.id}${ext}`, _from: 'legacy' };
    delete entry.thumb_url;
    delete entry.aspect_ratio;
    if (addEntry(entry, 'legacy dist-templates')) {
      legacyOnly += 1;
      staged.push({ key: entry.file, data: json, contentType: 'application/json' });
      staged.push({ key: entry.thumb, data: thumb, contentType: ext === '.webp' ? 'image/webp' : ext === '.svg' ? 'image/svg+xml' : 'image/jpeg' });
    }
  }

  // 3. prior staged index (never drop an earlier batch) --------------------------
  const priorStaged = normalizeIndexShape(readJsonIfExists(path.join(OUT, 'templates-index.json')) ?? []);
  const priorIds = new Set(priorStaged.map((e) => String(e.id).toLowerCase()));

  // 4. parametric originals ---------------------------------------------------
  const fontCatalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'google-fonts-catalog.json'), 'utf8'));
  const gen = createGenerator(fontCatalog);
  const { templates, report } = gen.generateAll({ limit: LIMIT });
  log(`generated ${templates.length} originals (font pairs: ${gen.fontPairs} from the ${gen.fontCatalogTotal}-family Google Fonts catalog; validator retries: ${report.retries}, rejected: ${report.rejected.length})`);
  if (report.shortfalls.length) log(`  ! category shortfalls: ${report.shortfalls.join(', ')}`);

  let generatedAdded = 0;
  for (const t of templates) {
    const entry = {
      id: t.id,
      title: t.title,
      category: t.category,
      aspectRatio: t.aspectRatio,
      width: t.width,
      height: t.height,
      tags: t.tags,
      jsonUrl: `${PUBLIC_BASE}/items/${t.id}.json`,
      thumbUrl: `${PUBLIC_BASE}/thumbs/${t.id}.svg`,
      license: 'CC0/Original',
      source: 'Gleedwave',
      // backwards-compatible fields used by older Studio builds
      file: `items/${t.id}.json`,
      thumb: `thumbs/${t.id}.svg`,
      type: 'static',
      legacyCategory: t.legacyCategory,
      accent: t.palette.primary,
      bg: t.doc.pages[0].background.colorA,
      bgEnd: t.doc.pages[0].background.colorB,
      ink: t.palette.ink,
      swatches: t.palette.colors,
      pageCount: 1,
      fonts: t.fonts,
      _from: 'generated',
    };
    if (!addEntry(entry, 'generated')) continue;
    generatedAdded += 1;
    const item = {
      id: t.id,
      title: t.title,
      category: t.category,
      width: t.width,
      height: t.height,
      source: 'Gleedwave',
      license: 'CC0/Original',
      tags: t.tags,
      document: t.doc,
    };
    staged.push({ key: `items/${t.id}.json`, data: JSON.stringify(item), contentType: 'application/json' });
    staged.push({ key: `thumbs/${t.id}.svg`, data: t.svg, contentType: 'image/svg+xml' });
  }

  // 5. prior staged entries that are not part of this run (kept, never dropped) -----
  let keptFromPrior = 0;
  for (const e of priorStaged) {
    if (byId.has(String(e.id).toLowerCase())) continue;
    if (addEntry({ ...e, _from: 'prior' }, 'prior staged batch')) keptFromPrior += 1;
  }

  // 6. finalise entries --------------------------------------------------------
  const finalEntries = [];
  for (const { entry } of byId.values()) {
    const e = { ...entry };
    const from = e._from;
    delete e._from;
    if (from !== 'generated' && from !== 'prior') {
      // re-categorise historical entries into the 12 core categories (keep the old one for older clients)
      const oldCategory = e.category;
      e.category = classify(e);
      e.legacyCategory = LEGACY_NAMES.includes(oldCategory) ? oldCategory : LEGACY_OF_CATEGORY[e.category];
      e.aspectRatio = e.aspectRatio ?? e.aspect_ratio ?? aspectLabel(e.width, e.height);
      delete e.aspect_ratio;
      e.jsonUrl = e.jsonUrl ?? `${PUBLIC_BASE}/${e.file ?? `items/${e.id}.json`}`;
      e.thumbUrl = e.thumbUrl ?? `${PUBLIC_BASE}/${e.thumb ?? e.thumb_url ?? `thumbs/${e.id}.svg`}`;
      delete e.thumb_url;
      e.license = e.license ?? licenseFor(e.source);
      const spec = CATEGORY_SPECS.find((c) => c.label === e.category);
      e.tags = [...new Set([...(e.tags ?? []), ...(spec ? spec.tags.slice(0, 2) : [])])];
    }
    finalEntries.push(e);
  }
  // stable order: category order, then source, then title
  const catOrder = Object.fromEntries(CATEGORY_SPECS.map((c, i) => [c.label, i]));
  finalEntries.sort(
    (a, b) =>
      (catOrder[a.category] ?? 99) - (catOrder[b.category] ?? 99) ||
      String(a.source).localeCompare(String(b.source)) ||
      String(a.title).localeCompare(String(b.title)) ||
      String(a.id).localeCompare(String(b.id)),
  );

  // 7. validation -----------------------------------------------------------------
  const problems = [];
  const required = ['id', 'title', 'category', 'aspectRatio', 'width', 'height', 'tags', 'jsonUrl', 'thumbUrl', 'license', 'source'];
  const ids = new Set();
  for (const e of finalEntries) {
    for (const k of required) if (e[k] === undefined || e[k] === null || e[k] === '') problems.push(`${e.id}: missing ${k}`);
    if (ids.has(e.id.toLowerCase())) problems.push(`${e.id}: duplicate id`);
    ids.add(e.id.toLowerCase());
  }

  const indexJson = JSON.stringify(finalEntries);
  staged.push({ key: 'templates-index.json', data: indexJson, contentType: 'application/json' });

  // 8. write ---------------------------------------------------------------------
  const sizeOf = (d) => (typeof d === 'string' ? Buffer.byteLength(d) : d.length);
  if (!DRY) {
    fs.mkdirSync(OUT, { recursive: true });
    for (const f of staged) {
      const target = path.join(OUT, f.key);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, f.data);
    }
    fs.writeFileSync(
      path.join(OUT, 'build-manifest.json'),
      JSON.stringify(
        {
          builtAt: new Date().toISOString(),
          bucket: BUCKET,
          publicBase: PUBLIC_BASE,
          cacheControl: { 'templates-index.json': CACHE_INDEX, 'items/*, thumbs/*, assets/*': CACHE_IMMUTABLE },
          total: finalEntries.length,
        },
        null,
        1,
      ),
    );
  }

  // 9. report ---------------------------------------------------------------------
  const count = (arr, f) => {
    const m = new Map();
    for (const x of arr) m.set(f(x), (m.get(f(x)) ?? 0) + 1);
    return m;
  };
  const table = (m, order) => {
    const keys = order ?? [...m.keys()].sort();
    const w = Math.max(...keys.map((k) => String(k).length)) + 2;
    for (const k of keys) log(`  ${String(k).padEnd(w)}${String(m.get(k) ?? 0).padStart(5)}`);
  };

  log('\n--- sources ---');
  for (const [k, v] of Object.entries(notes.sourcesOrigins)) log(`  ${k}: ${v}`);
  log(`  legacy-only entries staged for upload: ${legacyOnly}   generated originals added: ${generatedAdded}   kept from earlier staged batches: ${keptFromPrior}`);
  if (notes.droppedDuplicates.length) log(`  duplicates dropped: ${notes.droppedDuplicates.length}\n    ${notes.droppedDuplicates.slice(0, 10).join('\n    ')}`);
  else log('  duplicates dropped: 0');

  log('\n--- breakdown by category ---');
  table(count(finalEntries, (e) => e.category), [...CATEGORY_SPECS.map((c) => c.label), ...[...new Set(finalEntries.map((e) => e.category))].filter((c) => !catOrder[c] && catOrder[c] !== 0)]);
  log('\n--- breakdown by source ---');
  table(count(finalEntries, (e) => e.source));
  log('\n--- breakdown by license ---');
  table(count(finalEntries, (e) => e.license));
  log('\n--- breakdown by aspect ratio ---');
  table(count(finalEntries, (e) => e.aspectRatio));
  if (!count(finalEntries, (e) => e.source).has('OpenDesign')) {
    log('\n  note: OpenDesign contributes 0 entries — no OpenDesign templates exist in R2 or in any recoverable local copy (_tmp_sources/ is gitignored and absent).');
  }

  const bytesBy = (pred) => staged.filter(pred).reduce((n, f) => n + sizeOf(f.data), 0);
  const stagedJson = staged.filter((f) => f.key.startsWith('items/'));
  const stagedThumbs = staged.filter((f) => f.key.startsWith('thumbs/'));
  const totalBytes = bytesBy(() => true);
  log('\n--- staged for upload (new files only; existing R2 objects are untouched) ---');
  log(`  template JSON : ${String(stagedJson.length).padStart(5)} files  ${MiB(bytesBy((f) => f.key.startsWith('items/'))).padStart(7)} MiB`);
  log(`  thumbnails    : ${String(stagedThumbs.length).padStart(5)} files  ${MiB(bytesBy((f) => f.key.startsWith('thumbs/'))).padStart(7)} MiB`);
  log(`  index         : ${String(1).padStart(5)} file   ${MiB(sizeOf(indexJson)).padStart(7)} MiB  (Cache-Control: ${CACHE_INDEX})`);
  log(`  TOTAL STAGED  : ${String(staged.length).padStart(5)} files  ${MiB(totalBytes).padStart(7)} MiB   (items/thumbs: Cache-Control: ${CACHE_IMMUTABLE})`);
  const biggest = staged.reduce((a, f) => (sizeOf(f.data) > sizeOf(a.data) ? f : a), staged[0]);
  log(`  largest object: ${biggest.key} (${(sizeOf(biggest.data) / 1024).toFixed(1)} KiB)`);

  log('\n--- result ---');
  log(`  UNIQUE TEMPLATES IN MERGED templates-index.json: ${finalEntries.length}  (target ≥ ${TARGET}: ${finalEntries.length >= TARGET ? 'MET' : 'NOT MET'})`);
  log(`  validation problems: ${problems.length}`);
  for (const p of problems.slice(0, 15)) log(`    - ${p}`);
  log(`  ${DRY ? 'dry run: no files written' : `written to ${path.relative(ROOT, OUT)}/`}   (${((Date.now() - started) / 1000).toFixed(1)}s)\n`);

  if (problems.length || finalEntries.length < TARGET) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
