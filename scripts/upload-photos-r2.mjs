#!/usr/bin/env node
/**
 * Curates a batch of ~60–80 CC0 / Public Domain Mark photos from Openverse
 * across Gleedwave Studio's 8 stock categories, builds normalized metadata in
 * `photos-manifest.json`, and uploads images + manifest under `photos/` in the
 * `gleedwave-studio` Cloudflare R2 bucket.
 *
 * Mirrors the conventions of `scripts/migrate-templates-r2.mjs`.
 *
 * Usage:
 *   node scripts/upload-photos-r2.mjs --dry-run
 *   node scripts/upload-photos-r2.mjs --dry-run --limit 64
 *   node scripts/upload-photos-r2.mjs --limit 72 --out ./r2-photos-staging
 *   node scripts/upload-photos-r2.mjs --upload --bucket gleedwave-studio
 *
 * Optional env vars for higher Openverse API throughput:
 *   OPENVERSE_CLIENT_ID, OPENVERSE_CLIENT_SECRET, R2_BUCKET
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')
    ? args[idx + 1]
    : fallback;
}

const DRY_RUN = args.includes('--dry-run');
const UPLOAD = args.includes('--upload') && !DRY_RUN;
const TOTAL_LIMIT = Math.max(
  8,
  Math.min(120, Number.parseInt(getArg('--limit', '72'), 10) || 72),
);
const OUT_DIR = path.resolve(ROOT, getArg('--out', 'r2-photos-staging'));
const BUCKET = getArg('--bucket', process.env.R2_BUCKET || 'gleedwave-studio');
const REQUEST_DELAY_MS = Math.max(
  0,
  Number.parseInt(getArg('--delay-ms', '450'), 10) || 450,
);

const CATEGORIES = [
  { name: 'Portraits', query: 'portrait studio photography' },
  { name: 'Products', query: 'product minimal still life' },
  { name: 'Landscapes', query: 'mountain ocean landscape' },
  { name: 'Textures & Backgrounds', query: 'wood stone paper texture' },
  { name: 'Urban/Street', query: 'city street architecture' },
  { name: 'Minimal Studio', query: 'minimalist interior architecture' },
  { name: 'Abstract', query: 'abstract geometric light' },
  { name: 'Devices/Desk', query: 'laptop desk workspace' },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function slugify(input) {
  return (
    String(input || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42) || 'photo'
  );
}

function normalizeLicense(raw) {
  const val = String(raw || 'cc0').trim().toLowerCase();
  if (val === 'pdm' || val === 'publicdomain') return 'pdm';
  return 'cc0';
}

function inferExtFromContentType(ct) {
  const lower = String(ct || '').toLowerCase();
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('png')) return 'png';
  return 'jpg';
}

function mimeForExt(ext) {
  if (ext === 'webp') return 'image/webp';
  if (ext === 'png') return 'image/png';
  return 'image/jpeg';
}

async function getOptionalOpenverseToken() {
  const clientId = process.env.OPENVERSE_CLIENT_ID?.trim();
  const clientSecret = process.env.OPENVERSE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch('https://api.openverse.org/v1/auth_tokens/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    console.warn(`[photos-r2] Openverse OAuth token request failed (${res.status}); continuing anonymously.`);
    return null;
  }
  const json = await res.json();
  return json.access_token || null;
}

async function fetchCategoryPhotos(category, perCategory, token) {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', category.query);
  url.searchParams.set('license', 'cc0,pdm');
  url.searchParams.set('page_size', String(Math.min(20, Math.max(perCategory + 4, 12))));
  url.searchParams.set('page', '1');

  const headers = {
    Accept: 'application/json',
    'User-Agent': 'GleedwaveStudioR2Seeder/1.0 (+https://studio.gleedwave.ai)',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url.toString(), { headers });
  const remainingSearch = res.headers.get('x-ratelimit-available-anon_search');

  if (res.status === 429) {
    return {
      items: [],
      rateLimited: true,
      remainingSearch,
      error: `HTTP 429 rate limited (x-ratelimit-available-anon_search=${remainingSearch ?? '0'})`,
    };
  }

  if (!res.ok) {
    return {
      items: [],
      rateLimited: false,
      remainingSearch,
      error: `HTTP ${res.status}`,
    };
  }

  const json = await res.json();
  const rawResults = Array.isArray(json.results) ? json.results : [];
  return {
    items: rawResults,
    rateLimited: false,
    remainingSearch,
    error: null,
  };
}

async function downloadBuffer(candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const res = await fetch(candidate, {
        headers: {
          'User-Agent': 'GleedwaveStudioR2Seeder/1.0 (+https://studio.gleedwave.ai)',
        },
      });
      if (!res.ok) continue;
      const ct = res.headers.get('content-type') || 'image/jpeg';
      if (!ct.toLowerCase().startsWith('image/')) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < 1024) continue;
      return { buffer: buf, contentType: ct };
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function uploadObjectToR2(localPath, key, contentType, cacheControl) {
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
}

async function run() {
  const perCategory = Math.max(1, Math.ceil(TOTAL_LIMIT / CATEGORIES.length));
  console.log(
    `[photos-r2] Mode: ${DRY_RUN ? 'DRY RUN (no downloads or R2 writes)' : UPLOAD ? `LIVE UPLOAD -> r2://${BUCKET}/photos/` : 'LOCAL STAGING ONLY'}`,
  );
  console.log(
    `[photos-r2] Target: up to ${TOTAL_LIMIT} CC0/PDM photos (~${perCategory}/category across ${CATEGORIES.length} categories)`,
  );

  const token = await getOptionalOpenverseToken();
  if (token) {
    console.log('[photos-r2] Authenticated with Openverse OAuth token.');
  } else {
    console.log('[photos-r2] Running in keyless anonymous Openverse mode (respecting rate limits).');
  }

  const seenOpenverseIds = new Set();
  const curated = [];
  let hitRateLimit = false;

  for (let i = 0; i < CATEGORIES.length; i += 1) {
    if (curated.length >= TOTAL_LIMIT) break;
    const cat = CATEGORIES[i];

    const result = await fetchCategoryPhotos(cat, perCategory, token);
    if (result.rateLimited) {
      hitRateLimit = true;
      console.warn(
        `[photos-r2] [${cat.name}] Stopped early due to Openverse rate limit: ${result.error}`,
      );
      break;
    }
    if (result.error) {
      console.warn(`[photos-r2] [${cat.name}] Skipped (${result.error})`);
      continue;
    }

    let addedForCat = 0;
    for (const raw of result.items) {
      if (addedForCat >= perCategory || curated.length >= TOTAL_LIMIT) break;
      const ovId = String(raw.id || '').trim();
      if (!ovId || seenOpenverseIds.has(ovId)) continue;
      const license = normalizeLicense(raw.license);
      if (license !== 'cc0' && license !== 'pdm') continue;
      const thumbSource = String(raw.thumbnail || '').trim();
      const fullSource = String(raw.url || thumbSource).trim();
      if (!thumbSource && !fullSource) continue;

      seenOpenverseIds.add(ovId);
      const shortId = `ov-${slugify(cat.name)}-${ovId.slice(0, 8)}`;
      const title =
        String(raw.title || '')
          .replace(/\s+/g, ' ')
          .trim() || `${cat.name} Photo`;
      const creator = String(raw.creator || '').trim() || 'Public Domain Contributor';
      const sourceUrl = String(raw.foreign_landing_url || raw.detail_url || fullSource).trim();
      const attribution =
        String(raw.attribution || '').trim() ||
        `"${title}" by ${creator} (${license.toUpperCase()})`;

      curated.push({
        id: shortId,
        openverseId: ovId,
        title,
        category: cat.name,
        width: Math.max(1, Number(raw.width) || 1200),
        height: Math.max(1, Number(raw.height) || 800),
        license,
        creator,
        sourceUrl,
        attribution,
        remoteThumbUrl: thumbSource || fullSource,
        remoteFullUrl: thumbSource
          ? `${thumbSource}${thumbSource.includes('?') ? '&' : '?'}full_size=true`
          : fullSource,
        remoteOriginUrl: fullSource,
      });
      addedForCat += 1;
    }

    console.log(
      `[photos-r2] [${cat.name}] Selected ${addedForCat} CC0/PDM photos` +
        (result.remainingSearch !== null
          ? ` (anon search quota remaining: ${result.remainingSearch})`
          : ''),
    );

    if (i < CATEGORIES.length - 1 && REQUEST_DELAY_MS > 0) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  const manifestPhotos = [];
  const plannedUploads = [];

  if (DRY_RUN) {
    for (const item of curated) {
      const thumbKey = `photos/thumbs/${item.id}.jpg`;
      const fullKey = `photos/full/${item.id}.jpg`;
      manifestPhotos.push({
        id: item.id,
        title: item.title,
        category: item.category,
        thumbUrl: thumbKey,
        fullUrl: fullKey,
        width: item.width,
        height: item.height,
        license: item.license,
        creator: item.creator,
        sourceUrl: item.sourceUrl,
        attribution: item.attribution,
      });
      plannedUploads.push(thumbKey, fullKey);
    }

    const byCategory = {};
    for (const p of manifestPhotos) {
      byCategory[p.category] = (byCategory[p.category] || 0) + 1;
    }

    console.log('\n[photos-r2] === DRY RUN SUMMARY ===');
    console.log(`[photos-r2] Bucket: r2://${BUCKET}/photos/`);
    console.log(`[photos-r2] Manifest key: photos/photos-manifest.json`);
    console.log(`[photos-r2] Normalized photos: ${manifestPhotos.length}`);
    console.log(`[photos-r2] Planned R2 objects: ${plannedUploads.length + 1} (images + manifest)`);
    console.log('[photos-r2] Per-category breakdown:', JSON.stringify(byCategory, null, 2));
    if (manifestPhotos[0]) {
      console.log('[photos-r2] Sample normalized entry:', JSON.stringify(manifestPhotos[0], null, 2));
    }
    if (hitRateLimit) {
      console.log(
        '[photos-r2] Note: Anonymous Openverse search quota was reached during dry run. Set OPENVERSE_CLIENT_ID & OPENVERSE_CLIENT_SECRET for full 60–80 photo live runs.',
      );
    }
    console.log('[photos-r2] Dry run complete. No files written and no R2 uploads executed.');
    return;
  }

  // Staging mode (downloads images + writes photos-manifest.json)
  const photosDir = path.join(OUT_DIR, 'photos');
  const thumbsDir = path.join(photosDir, 'thumbs');
  const fullDir = path.join(photosDir, 'full');
  fs.mkdirSync(thumbsDir, { recursive: true });
  fs.mkdirSync(fullDir, { recursive: true });

  for (const item of curated) {
    const thumbDownload = await downloadBuffer([item.remoteThumbUrl, item.remoteOriginUrl]);
    const fullDownload = await downloadBuffer([
      item.remoteFullUrl,
      item.remoteOriginUrl,
      item.remoteThumbUrl,
    ]);
    if (!thumbDownload || !fullDownload) {
      console.warn(`[photos-r2] Skipping ${item.id} (failed to download image binaries).`);
      continue;
    }

    const thumbExt = inferExtFromContentType(thumbDownload.contentType);
    const fullExt = inferExtFromContentType(fullDownload.contentType);
    const thumbFile = path.join(thumbsDir, `${item.id}.${thumbExt}`);
    const fullFile = path.join(fullDir, `${item.id}.${fullExt}`);
    fs.writeFileSync(thumbFile, thumbDownload.buffer);
    fs.writeFileSync(fullFile, fullDownload.buffer);

    const thumbKey = `photos/thumbs/${item.id}.${thumbExt}`;
    const fullKey = `photos/full/${item.id}.${fullExt}`;

    manifestPhotos.push({
      id: item.id,
      title: item.title,
      category: item.category,
      thumbUrl: thumbKey,
      fullUrl: fullKey,
      width: item.width,
      height: item.height,
      license: item.license,
      creator: item.creator,
      sourceUrl: item.sourceUrl,
      attribution: item.attribution,
    });

    plannedUploads.push(
      { localPath: thumbFile, key: thumbKey, contentType: mimeForExt(thumbExt) },
      { localPath: fullFile, key: fullKey, contentType: mimeForExt(fullExt) },
    );
  }

  const manifestPath = path.join(photosDir, 'photos-manifest.json');
  const manifestPayload = {
    version: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    photos: manifestPhotos,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifestPayload, null, 2));
  console.log(`[photos-r2] Staged ${manifestPhotos.length} photos + manifest into ${photosDir}`);

  if (UPLOAD) {
    console.log(`[photos-r2] Uploading ${plannedUploads.length + 1} objects to R2 bucket "${BUCKET}"…`);
    uploadObjectToR2(
      manifestPath,
      'photos/photos-manifest.json',
      'application/json; charset=utf-8',
      'public, max-age=300',
    );
    for (const obj of plannedUploads) {
      uploadObjectToR2(
        obj.localPath,
        obj.key,
        obj.contentType,
        'public, max-age=31536000, immutable',
      );
    }
    console.log('[photos-r2] Live R2 upload complete.');
  }
}

run().catch((err) => {
  console.error('[photos-r2] Fatal error:', err);
  process.exit(1);
});
