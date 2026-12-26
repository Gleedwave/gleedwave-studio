#!/usr/bin/env node
/**
 * Uploads staged template assets (`r2-staging/` by default: `templates-index.json`,
 * `items/*.json`, `thumbs-packs/*.json`, `thumbs/*`, and `assets/*`) to Cloudflare R2
 * via Cloudflare R2 REST API (when CLOUDFLARE_API_TOKEN is set) or `wrangler r2 object put`.
 *
 * Usage:
 *   node scripts/upload-templates-r2.mjs --dry-run
 *   node scripts/upload-templates-r2.mjs --bucket gleedwave-studio --dry-run
 *   node scripts/upload-templates-r2.mjs --bucket gleedwave-studio --limit 50 --dry-run
 *   node scripts/upload-templates-r2.mjs --bucket gleedwave-studio
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const WRANGLER_PATH = path.join(ROOT, 'wrangler.jsonc');
const DEFAULT_SOURCE_DIR = path.join(ROOT, 'r2-staging');
const DEFAULT_BUCKET = 'gleedwave-studio';

const MIME_BY_EXT = {
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

function printUsage() {
  console.log(`Usage: node scripts/upload-templates-r2.mjs [options]

Options:
  --dry-run            Print file counts, Cache-Control, and total size by group without uploading.
  --bucket <name>      Target R2 bucket name (default: wrangler.jsonc, R2_BUCKET, or ${DEFAULT_BUCKET}).
  --binding <name>     Select a specific binding from wrangler.jsonc r2_buckets[].
  --prefix <path>      Optional key prefix inside the R2 bucket (default: none).
  --dir <path>         Source directory to upload (default: r2-staging).
  --limit <n>          Limit upload to at most N non-index objects (plus index files).
  --concurrency <n>    Parallel uploads (default: 6).
  --force              Re-upload all files even if matching MD5/ETag already exists in R2.
  --local              Upload to local Wrangler R2 emulation instead of --remote.
  -h, --help           Show this help message.
`);
}

function parseCliArgs(argv) {
  const opts = {
    dryRun: false,
    force: false,
    bucket: '',
    binding: '',
    prefix: '',
    dir: DEFAULT_SOURCE_DIR,
    limit: Infinity,
    concurrency: 6,
    remote: true,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--local') {
      opts.remote = false;
    } else if (arg === '--remote') {
      opts.remote = true;
    } else if (arg === '--bucket') {
      opts.bucket = argv[++i] || '';
    } else if (arg.startsWith('--bucket=')) {
      opts.bucket = arg.slice('--bucket='.length);
    } else if (arg === '--binding') {
      opts.binding = argv[++i] || '';
    } else if (arg.startsWith('--binding=')) {
      opts.binding = arg.slice('--binding='.length);
    } else if (arg === '--prefix') {
      opts.prefix = argv[++i] || '';
    } else if (arg.startsWith('--prefix=')) {
      opts.prefix = arg.slice('--prefix='.length);
    } else if (arg === '--dir') {
      opts.dir = path.resolve(argv[++i] || '');
    } else if (arg.startsWith('--dir=')) {
      opts.dir = path.resolve(arg.slice('--dir='.length));
    } else if (arg === '--limit') {
      const n = Number(argv[++i]);
      opts.limit = Number.isFinite(n) && n >= 0 ? Math.floor(n) : Infinity;
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      opts.limit = Number.isFinite(n) && n >= 0 ? Math.floor(n) : Infinity;
    } else if (arg === '--concurrency') {
      opts.concurrency = Math.max(1, Math.min(32, Number(argv[++i]) || 6));
    } else if (arg.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Math.min(32, Number(arg.slice('--concurrency='.length)) || 6));
    } else {
      console.error(`Error: Unknown argument "${arg}".`);
      printUsage();
      process.exit(1);
    }
  }

  opts.prefix = opts.prefix.replace(/^\/+|\/+$/g, '');
  return opts;
}

/**
 * Strips // comments, /* comments *\/, and trailing commas from JSONC safely
 * while preserving strings containing "//".
 */
function parseJsonc(raw) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  const withoutTrailingCommas = out.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(withoutTrailingCommas);
}

function resolveBucketFromWrangler(bindingFilter) {
  if (!fs.existsSync(WRANGLER_PATH)) return { bucket: '', binding: '', source: 'none' };
  const raw = fs.readFileSync(WRANGLER_PATH, 'utf8');
  const cfg = parseJsonc(raw);
  const buckets = Array.isArray(cfg?.r2_buckets) ? cfg.r2_buckets : [];
  if (buckets.length === 0) return { bucket: '', binding: '', source: 'wrangler.jsonc (no r2_buckets configured)' };

  const match = bindingFilter
    ? buckets.find((b) => b?.binding === bindingFilter || b?.bucket_name === bindingFilter)
    : buckets.find((b) => /template/i.test(String(b?.binding || b?.bucket_name || ''))) || buckets[0];

  if (!match?.bucket_name) {
    return { bucket: '', binding: '', source: 'wrangler.jsonc (matching r2_buckets entry missing bucket_name)' };
  }
  return {
    bucket: String(match.bucket_name),
    binding: String(match.binding || ''),
    source: 'wrangler.jsonc',
  };
}

const INDEX_FILES = new Set(['templates-index.json', 'stickers-index.json', 'icons-index.json', 'index.json']);

function collectFiles(rootDir) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.isFile()) {
        const rel = path.relative(rootDir, abs).split(path.sep).join('/');
        if (rel === 'build-manifest.json') continue;
        const bytes = fs.statSync(abs).size;
        files.push({ abs, rel, bytes });
      }
    }
  };
  walk(rootDir);
  // Upload index last so R2 never points to objects that are not uploaded yet
  files.sort((a, b) => {
    const ai = INDEX_FILES.has(a.rel) ? 1 : 0;
    const bi = INDEX_FILES.has(b.rel) ? 1 : 0;
    if (ai !== bi) return ai - bi;
    return a.rel.localeCompare(b.rel);
  });
  return files;
}

function classifyGroup(rel) {
  if (INDEX_FILES.has(rel)) {
    return '*-index.json';
  }
  if (rel.startsWith('items/')) return 'items/*.json';
  if (rel.startsWith('thumbs-packs/')) return 'thumbs-packs/*.json';
  if (rel.startsWith('thumbs/')) return 'thumbs/*';
  if (rel.startsWith('assets/stickers/')) return 'assets/stickers/*';
  if (rel.startsWith('assets/icons/')) return 'assets/icons/*';
  if (rel.startsWith('assets/')) return 'assets/*';
  return 'other';
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function getContentType(rel) {
  const ext = path.extname(rel).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function getCacheControl(rel) {
  if (INDEX_FILES.has(rel)) {
    return 'public, max-age=60';
  }
  return 'public, max-age=31536000, immutable';
}

function runWranglerPut(bucket, objectKey, absFile, contentType, cacheControl, remote) {
  return new Promise((resolve, reject) => {
    const args = [
      'wrangler',
      'r2',
      'object',
      'put',
      `${bucket}/${objectKey}`,
      '--file',
      absFile,
      '--content-type',
      contentType,
      '--cache-control',
      cacheControl,
    ];
    if (remote) args.push('--remote');

    const child = spawn('npx', args, {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`wrangler exited ${code} for ${objectKey}: ${stderr.trim()}`));
    });
  });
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
      console.log(`  Rate limited resolving Cloudflare account (429) — waiting ${waitSec}s...`);
      await sleep(waitSec * 1000);
      continue;
    }
    if (!res.ok) return '';
    const data = await res.json();
    return data?.success && Array.isArray(data.result) && data.result[0]?.id
      ? String(data.result[0].id)
      : '';
  }
  return '';
}

function encodeObjectKey(objectKey) {
  return objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function fileMd5(absPath) {
  return crypto.createHash('md5').update(fs.readFileSync(absPath)).digest('hex');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
      const retrySec = Number(res.headers.get('retry-after')) || 15 * (attempt + 1);
      console.log(`  Rate limited while listing R2 objects (429) — waiting ${retrySec}s...`);
      await sleep(retrySec * 1000);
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

async function runDirectR2Put(accountId, token, bucket, objectKey, absFile, contentType, cacheControl) {
  const body = fs.readFileSync(absFile);
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(bucket)}/objects/${encodeObjectKey(objectKey)}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
    },
    body,
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status} for ${objectKey}: ${msg.slice(0, 200)}`);
    err.status = res.status;
    err.retryAfterSec = Number(res.headers.get('retry-after')) || 0;
    throw err;
  }
}

let rateLimitUntil = 0;
let nextRequestAt = 0;
const REST_MIN_INTERVAL_MS = 285; // ~3.5 req/s stays under Cloudflare's 1,200 req / 5 min limit

async function waitForRestSlot() {
  const now = Date.now();
  const scheduled = Math.max(now, nextRequestAt, rateLimitUntil);
  nextRequestAt = scheduled + REST_MIN_INTERVAL_MS;
  const delay = scheduled - now;
  if (delay > 0) await sleep(delay);
}

async function uploadWithRetry(transport, bucket, objectKey, file, remote) {
  const contentType = getContentType(file.rel);
  const cacheControl = getCacheControl(file.rel);
  const putOnce = () =>
    transport.mode === 'rest'
      ? runDirectR2Put(
          transport.accountId,
          transport.token,
          bucket,
          objectKey,
          file.abs,
          contentType,
          cacheControl,
        )
      : runWranglerPut(bucket, objectKey, file.abs, contentType, cacheControl, remote);

  let lastErr;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (transport.mode === 'rest') {
      await waitForRestSlot();
    } else {
      const waitMs = rateLimitUntil - Date.now();
      if (waitMs > 0) await sleep(waitMs);
    }
    try {
      await putOnce();
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 7) {
        if (err.status === 429) {
          const waitSec = err.retryAfterSec || Math.min(60, 15 * (attempt + 1));
          const until = Date.now() + waitSec * 1000;
          if (until > rateLimitUntil) {
            rateLimitUntil = until;
            console.log(`  Cloudflare API rate limit (429) — pausing uploads for ${waitSec}s...`);
          }
          await sleep(waitSec * 1000);
        } else {
          await sleep(500 * (attempt + 1));
        }
      }
    }
  }
  throw lastErr;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));

  if (!fs.existsSync(opts.dir)) {
    console.error(`Error: Template directory not found: ${opts.dir}`);
    console.error('Run `node scripts/build-1000-templates.mjs` first.');
    process.exit(1);
  }

  const fromWrangler = resolveBucketFromWrangler(opts.binding);
  const envBucket = process.env.R2_BUCKET || process.env.CLOUDFLARE_R2_BUCKET || '';
  const bucket = opts.bucket || fromWrangler.bucket || envBucket || DEFAULT_BUCKET;
  const bucketSource = opts.bucket
    ? '--bucket flag'
    : fromWrangler.bucket
      ? `${fromWrangler.source}${fromWrangler.binding ? ` (binding: ${fromWrangler.binding})` : ''}`
      : envBucket
        ? 'R2_BUCKET env var'
        : 'default';

  const allFiles = collectFiles(opts.dir);
  const files = Number.isFinite(opts.limit)
    ? [
        ...allFiles.filter((f) => !INDEX_FILES.has(f.rel)).slice(0, opts.limit),
        ...allFiles.filter((f) => INDEX_FILES.has(f.rel)),
      ]
    : allFiles;
  const groups = new Map();
  let totalBytes = 0;

  for (const f of files) {
    const g = classifyGroup(f.rel);
    const cur = groups.get(g) || { count: 0, bytes: 0, cacheControl: getCacheControl(f.rel) };
    cur.count += 1;
    cur.bytes += f.bytes;
    groups.set(g, cur);
    totalBytes += f.bytes;
  }

  let indexTemplateCount = null;
  const idxPath = path.join(opts.dir, 'templates-index.json');
  if (fs.existsSync(idxPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.templates) ? parsed.templates : [];
      indexTemplateCount = arr.length;
    } catch {
      // ignore parse errors here
    }
  }

  console.log(`\nGleedwave Canvas Templates R2 Uploader${opts.dryRun ? ' [DRY RUN]' : ''}`);
  console.log(`Source dir:  ${path.relative(ROOT, opts.dir) || opts.dir}`);
  console.log(`R2 bucket:   ${bucket} [${bucketSource}]`);
  console.log(`Key prefix:  ${opts.prefix ? `${opts.prefix}/` : '(bucket root)'}`);
  console.log(`Target:      ${opts.remote ? 'remote Cloudflare R2' : 'local Wrangler R2'}`);
  if (Number.isFinite(opts.limit)) {
    console.log(`Limit:       ${opts.limit} non-index objects (+ index files)`);
  }
  if (indexTemplateCount !== null) {
    console.log(`Index count: ${indexTemplateCount} unique templates in templates-index.json`);
  }
  console.log('\nBreakdown:');

  const groupOrder = [
    'items/*.json',
    'thumbs-packs/*.json',
    'thumbs/*',
    'assets/stickers/*',
    'assets/icons/*',
    'assets/*',
    '*-index.json',
    'other',
  ];
  for (const name of groupOrder) {
    const stat = groups.get(name);
    if (!stat) continue;
    console.log(
      `  ${name.padEnd(22)} ${String(stat.count).padStart(5)} files   ${formatBytes(stat.bytes).padStart(10)}   [${stat.cacheControl}]`,
    );
  }
  console.log(`  ${'TOTAL'.padEnd(22)} ${String(files.length).padStart(5)} files   ${formatBytes(totalBytes).padStart(10)}`);

  if (opts.dryRun) {
    console.log('\nDry run complete — 0 objects uploaded.');
    return;
  }

  if (!bucket) {
    console.error('\nError: No R2 bucket configured.');
    console.error('Add `"r2_buckets": [{ "binding": "TEMPLATES_BUCKET", "bucket_name": "<your-bucket>" }]` to wrangler.jsonc,');
    console.error('or pass `--bucket <your-bucket>` / set `R2_BUCKET=<your-bucket>`.');
    process.exit(1);
  }

  // Prefer direct Cloudflare R2 REST API when CLOUDFLARE_API_TOKEN is set (avoids spawning wrangler per file)
  let transport = { mode: 'wrangler', accountId: '', token: '' };
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (opts.remote && apiToken) {
    const accountId = await resolveCloudflareAccountId(apiToken);
    if (accountId) {
      transport = { mode: 'rest', accountId, token: apiToken };
    }
  }

  const startedAt = Date.now();
  let skippedUnchanged = 0;
  let filesToUpload = files;

  if (transport.mode === 'rest' && !opts.force) {
    console.log('\nChecking existing objects in R2 to skip unchanged files...');
    const existing = await listExistingR2Objects(
      transport.accountId,
      transport.token,
      bucket,
      opts.prefix,
    );
    if (existing.size > 0) {
      filesToUpload = files.filter((file) => {
        const key = opts.prefix ? `${opts.prefix}/${file.rel}` : file.rel;
        const remoteObj = existing.get(key);
        if (!remoteObj) return true;
        if (remoteObj.size === file.bytes && remoteObj.etag && remoteObj.etag === fileMd5(file.abs)) {
          skippedUnchanged += 1;
          return false;
        }
        return true;
      });
      console.log(
        `  Found ${existing.size} existing R2 objects — skipping ${skippedUnchanged} unchanged, uploading ${filesToUpload.length} new/changed.`,
      );
    }
  }

  let completed = 0;
  const failures = [];
  let cursor = 0;

  const isIndexFile = (rel) =>
    rel === 'templates-index.json' || rel === 'stickers-index.json' || rel === 'icons-index.json';
  const indexFiles = filesToUpload.filter((f) => isIndexFile(f.rel));
  const batchFiles = filesToUpload.filter((f) => !isIndexFile(f.rel));

  async function worker() {
    while (cursor < batchFiles.length) {
      const idx = cursor;
      cursor += 1;
      const file = batchFiles[idx];
      const objectKey = opts.prefix ? `${opts.prefix}/${file.rel}` : file.rel;
      try {
        await uploadWithRetry(transport, bucket, objectKey, file, opts.remote);
        completed += 1;
        if (completed % 100 === 0 || completed === batchFiles.length) {
          console.log(`  Uploaded ${completed}/${filesToUpload.length} objects...`);
        }
      } catch (err) {
        failures.push({ key: objectKey, error: err.message });
      }
    }
  }

  if (filesToUpload.length > 0) {
    console.log(
      `\nUploading ${filesToUpload.length} objects via ${transport.mode === 'rest' ? 'Cloudflare R2 REST API' : 'wrangler CLI'} (concurrency ${opts.concurrency})...`,
    );
    await Promise.all(
      Array.from({ length: Math.min(opts.concurrency, batchFiles.length || 1) }, () => worker()),
    );

    if (indexFiles.length > 0 && failures.length === 0) {
      for (const indexFile of indexFiles) {
        const indexKey = opts.prefix ? `${opts.prefix}/${indexFile.rel}` : indexFile.rel;
        try {
          await uploadWithRetry(transport, bucket, indexKey, indexFile, opts.remote);
          completed += 1;
        } catch (err) {
          failures.push({ key: indexKey, error: err.message });
        }
      }
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `\nDone in ${elapsedSec}s — uploaded ${completed}/${filesToUpload.length} objects (${skippedUnchanged} unchanged skipped; ${files.length} total in catalog, ${formatBytes(totalBytes)}).`,
  );

  if (failures.length > 0) {
    console.error(`\n${failures.length} upload(s) failed:`);
    for (const f of failures.slice(0, 15)) {
      console.error(`  - ${f.key}: ${f.error}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
