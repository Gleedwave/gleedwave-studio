#!/usr/bin/env node
/**
 * Stages and (optionally) uploads Gleedwave Studio's heavy WASM engine bundles
 * to the `gleedwave-studio` Cloudflare R2 bucket, served at
 * https://templates.gleedwave.ai/wasm/ (and proxied via /api/r2/wasm/* or
 * /wasm-embed/* for COEP-safe same-origin iframe embeds).
 *
 * Why R2 instead of dist/?
 *   Cloudflare Workers Static Assets enforces a hard 25 MiB per-file limit.
 *   Hosting compiled Rust WASM engines on R2 keeps dist/ lean, supports
 *   immutable content-hashed caching, and ships verbatim upstream NOTICE and
 *   LICENSE files alongside each engine.
 *
 * Usage:
 *   node scripts/upload-wasm-r2.mjs --dry-run
 *   node scripts/upload-wasm-r2.mjs --dry-run --engine stage
 *   node scripts/upload-wasm-r2.mjs --engine audio --source wasm-engines/audio/dist
 *   node scripts/upload-wasm-r2.mjs --bucket gleedwave-studio
 *
 * Flags:
 *   --dry-run              Stage files and manifests locally into <out>/wasm, skip wrangler
 *   --engine <id>          Engine to stage/upload: audio | stage | code | cut | all (default: all)
 *   --source <dir>         Override source dist directory (valid when --engine is a single engine)
 *   --version <ver>        Version path segment under wasm/<engine>/<ver>/ (default: v1)
 *   --bucket <name>        Cloudflare R2 bucket (default: $R2_BUCKET or gleedwave-studio)
 *   --out <dir>            Local staging root (default: r2-staging -> r2-staging/wasm/...)
 *   --public-base <url>    Public URL base written into manifests
 *                          (default: https://templates.gleedwave.ai/wasm)
 *   --concurrency <n>      Parallel wrangler uploads (default: 4)
 *   --allow-empty          Exit 0 even if no engine build outputs exist yet
 *
 * One-time R2 CORS setup for COEP: require-corp fetches:
 *   npx wrangler r2 bucket cors set gleedwave-studio --file r2-staging/wasm-r2-cors.json
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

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
const ALLOW_EMPTY = hasFlag('--allow-empty');
const ENGINE_ARG = getArg('--engine', 'all').toLowerCase();
const SOURCE_OVERRIDE = getArg('--source', '');
const VERSION = getArg('--version', 'v1').replace(/[^a-zA-Z0-9._-]/g, '') || 'v1';
const BUCKET = getArg('--bucket', process.env.R2_BUCKET || 'gleedwave-studio');
const OUT_ROOT = path.resolve(ROOT, getArg('--out', 'r2-staging'));
const WASM_OUT_ROOT = path.join(OUT_ROOT, 'wasm');
const PUBLIC_BASE = getArg('--public-base', 'https://templates.gleedwave.ai/wasm').replace(/\/+$/, '');
const CONCURRENCY = Math.max(1, Number.parseInt(getArg('--concurrency', '4'), 10) || 4);

const CF_WORKERS_ASSET_LIMIT_BYTES = 25 * 1024 * 1024; // 25 MiB
const CACHE_IMMUTABLE = 'public, max-age=31536000, immutable';
const CACHE_DYNAMIC = 'public, max-age=60';
const CACHE_HTML = 'no-cache';

const ENGINE_SPECS = {
  audio: {
    id: 'audio',
    gleedwaveName: 'Gleedwave Audio DSP Engine',
    route: '/audio',
    mode: 'headless-worker',
    upstreamRepo: 'storytold/soundcraft',
    licenseDir: path.join(ROOT, 'THIRD_PARTY_LICENSES/artcraft-upstream/soundcraft'),
    candidateSources: [
      path.join(ROOT, 'wasm-engines/audio/dist'),
      path.join(ROOT, '_tmp_sources/soundcraft/dist/web'),
    ],
  },
  stage: {
    id: 'stage',
    gleedwaveName: 'Gleedwave Stage 3D Texture Paint',
    route: '/stage',
    mode: 'embedded-canvas',
    upstreamRepo: 'storytold/texturecraft',
    licenseDir: path.join(ROOT, 'THIRD_PARTY_LICENSES/artcraft-upstream/texturecraft'),
    candidateSources: [
      path.join(ROOT, 'wasm-engines/stage/dist'),
      path.join(ROOT, '_tmp_sources/texturecraft/dist/web'),
    ],
  },
  code: {
    id: 'code',
    gleedwaveName: 'Gleedwave Code Binary & Bundle Inspector',
    route: '/code',
    mode: 'headless-worker',
    upstreamRepo: 'storytold/craft-anything',
    licenseDir: path.join(ROOT, 'THIRD_PARTY_LICENSES/artcraft-upstream/craft-anything'),
    candidateSources: [
      path.join(ROOT, 'wasm-engines/code/dist'),
      path.join(ROOT, '_tmp_sources/craft-anything/dist/web'),
    ],
  },
  cut: {
    id: 'cut',
    gleedwaveName: 'Gleedwave Cut Media & Codec Worker',
    route: '/cut',
    mode: 'headless-worker',
    upstreamRepo: 'storytold/filmcraft',
    licenseDir: path.join(ROOT, 'THIRD_PARTY_LICENSES/artcraft-upstream/filmcraft'),
    candidateSources: [
      path.join(ROOT, 'wasm-engines/cut/dist'),
      path.join(ROOT, '_tmp_sources/filmcraft/target/web/dist'),
    ],
  },
  'audio-full': {
    id: 'audio-full',
    gleedwaveName: 'Gleedwave Audio Full Desktop Mode',
    route: '/audio',
    mode: 'embedded-canvas',
    upstreamRepo: 'storytold/soundcraft',
    licenseDir: path.join(ROOT, 'THIRD_PARTY_LICENSES/artcraft-upstream/soundcraft'),
    candidateSources: [
      path.join(ROOT, 'wasm-engines/audio-full/dist'),
      path.join(ROOT, '_tmp_sources/soundcraft/dist/web'),
    ],
  },
  'cut-full': {
    id: 'cut-full',
    gleedwaveName: 'Gleedwave Cut Full Desktop Mode',
    route: '/cut',
    mode: 'embedded-canvas',
    upstreamRepo: 'storytold/filmcraft',
    licenseDir: path.join(ROOT, 'THIRD_PARTY_LICENSES/artcraft-upstream/filmcraft'),
    candidateSources: [
      path.join(ROOT, 'wasm-engines/cut-full/dist'),
      path.join(ROOT, '_tmp_sources/filmcraft/target/web/dist'),
    ],
  },
};

function resolveSelectedEngines() {
  if (ENGINE_ARG === 'all') {
    if (SOURCE_OVERRIDE) {
      throw new Error(
        '--source can only be used with a single --engine (audio|stage|code|cut|audio-full|cut-full).',
      );
    }
    return Object.values(ENGINE_SPECS);
  }
  const spec = ENGINE_SPECS[ENGINE_ARG];
  if (!spec) {
    throw new Error(
      `Unknown --engine "${ENGINE_ARG}". Expected one of: audio, stage, code, cut, audio-full, cut-full, all.`,
    );
  }
  return [spec];
}

function guessContentType(relPath) {
  const lower = relPath.toLowerCase();
  if (lower.endsWith('.wasm')) return 'application/wasm';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'text/javascript; charset=utf-8';
  if (lower.endsWith('.html')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  if (lower.endsWith('.ttf')) return 'font/ttf';
  if (lower.endsWith('.otf')) return 'font/otf';
  if (lower.endsWith('.woff2')) return 'font/woff2';
  if (lower.endsWith('.hdr')) return 'image/vnd.radiance';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

function chooseCacheControl(relPath) {
  const base = path.basename(relPath).toLowerCase();
  if (base === 'index.html') return CACHE_HTML;
  if (base === 'manifest.json' || base === 'wasm-index.json') return CACHE_DYNAMIC;
  if (base.endsWith('.txt') || base.endsWith('.md')) return CACHE_DYNAMIC;
  return CACHE_IMMUTABLE;
}

function isGzipBuffer(buf) {
  return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkFiles(dir, baseDir = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.trunk') || entry.name === '.DS_Store') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      out.push({
        absPath: full,
        relPath: path.relative(baseDir, full).split(path.sep).join('/'),
      });
    }
  }
  return out.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function formatMiB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

function findSourceDir(spec) {
  if (SOURCE_OVERRIDE) {
    const resolved = path.resolve(ROOT, SOURCE_OVERRIDE);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`--source directory not found: ${resolved}`);
    }
    return { dir: resolved, origin: 'override' };
  }
  for (const candidate of spec.candidateSources) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      const files = walkFiles(candidate);
      if (files.some((f) => f.relPath.endsWith('.wasm'))) {
        return {
          dir: candidate,
          origin: candidate.includes('_tmp_sources') ? 'tmp-inspection-build' : 'wasm-engines',
        };
      }
    }
  }
  return null;
}

function stageEngine(spec) {
  const found = findSourceDir(spec);
  if (!found) {
    console.log(`[wasm-r2] [${spec.id}] No built .wasm output found yet; skipping.`);
    return null;
  }

  const destDir = path.join(WASM_OUT_ROOT, spec.id, VERSION);
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(destDir, { recursive: true });

  const stagedFiles = [];
  const srcFiles = walkFiles(found.dir);

  for (const file of srcFiles) {
    // Skip raw ArtCraft app-icon PNGs if staging from an un-rebranded _tmp_sources inspection build.
    if (file.relPath.includes('ai.storyteller.')) continue;

    const buf = fs.readFileSync(file.absPath);
    const destPath = path.join(destDir, file.relPath);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, buf);

    const contentType = guessContentType(file.relPath);
    const cacheControl = chooseCacheControl(file.relPath);
    const isWasm = file.relPath.toLowerCase().endsWith('.wasm');
    const gzipEmbedded = isWasm && isGzipBuffer(buf);

    stagedFiles.push({
      path: file.relPath,
      url: `${PUBLIC_BASE}/${spec.id}/${VERSION}/${file.relPath}`,
      key: `wasm/${spec.id}/${VERSION}/${file.relPath}`,
      localPath: destPath,
      bytes: buf.byteLength,
      mib: Number(formatMiB(buf.byteLength)),
      sha256: sha256Hex(buf),
      contentType,
      cacheControl,
      isWasm,
      gzipEmbedded,
      exceedsCfWorkers25MiB: buf.byteLength > CF_WORKERS_ASSET_LIMIT_BYTES,
    });
  }

  // Copy verbatim upstream license & NOTICE files alongside the R2 WASM bundle.
  const licenseCopies = [
    ['NOTICE', 'NOTICE.txt'],
    ['LICENSE-APACHE', 'LICENSE-APACHE.txt'],
    ['LICENSE-MIT', 'LICENSE-MIT.txt'],
  ];
  for (const [srcName, dstName] of licenseCopies) {
    const srcLic = path.join(spec.licenseDir, srcName);
    if (!fs.existsSync(srcLic)) continue;
    const buf = fs.readFileSync(srcLic);
    const destPath = path.join(destDir, dstName);
    fs.writeFileSync(destPath, buf);
    stagedFiles.push({
      path: dstName,
      url: `${PUBLIC_BASE}/${spec.id}/${VERSION}/${dstName}`,
      key: `wasm/${spec.id}/${VERSION}/${dstName}`,
      localPath: destPath,
      bytes: buf.byteLength,
      mib: Number(formatMiB(buf.byteLength)),
      sha256: sha256Hex(buf),
      contentType: 'text/plain; charset=utf-8',
      cacheControl: CACHE_DYNAMIC,
      isWasm: false,
      gzipEmbedded: false,
      exceedsCfWorkers25MiB: false,
    });
  }

  const wasmEntry = stagedFiles.find((f) => f.isWasm) || null;
  const jsEntry =
    stagedFiles.find(
      (f) =>
        f.path.endsWith('.js') &&
        !f.path.includes('snippets/') &&
        !f.path.includes('worklet'),
    ) || null;
  const htmlEntry = stagedFiles.find((f) => f.path === 'index.html') || null;
  const workletEntry = stagedFiles.find((f) => f.path.includes('worklet') && f.path.endsWith('.js')) || null;

  const manifest = {
    schemaVersion: 1,
    engine: spec.id,
    name: spec.gleedwaveName,
    route: spec.route,
    mode: spec.mode,
    version: VERSION,
    sourceOrigin: found.origin,
    upstream: {
      repository: `https://github.com/${spec.upstreamRepo}`,
      license: 'MIT OR Apache-2.0',
      noticeUrl: `${PUBLIC_BASE}/${spec.id}/${VERSION}/NOTICE.txt`,
    },
    generatedAt: new Date().toISOString(),
    entry: {
      wasmUrl: wasmEntry?.url ?? null,
      wasmBytes: wasmEntry?.bytes ?? 0,
      wasmSha256: wasmEntry?.sha256 ?? null,
      gzipEmbedded: wasmEntry?.gzipEmbedded ?? false,
      jsUrl: jsEntry?.url ?? null,
      htmlUrl: htmlEntry?.url ?? null,
      workletUrl: workletEntry?.url ?? null,
    },
    files: stagedFiles.map(({ localPath: _omit, ...pub }) => pub),
  };

  const manifestBuf = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const manifestPath = path.join(destDir, 'manifest.json');
  fs.writeFileSync(manifestPath, manifestBuf);

  const uploadEntries = [
    ...stagedFiles.map((f) => ({
      localPath: f.localPath,
      key: f.key,
      contentType: f.contentType,
      cacheControl: f.cacheControl,
      bytes: f.bytes,
    })),
    {
      localPath: manifestPath,
      key: `wasm/${spec.id}/${VERSION}/manifest.json`,
      contentType: 'application/json; charset=utf-8',
      cacheControl: CACHE_DYNAMIC,
      bytes: manifestBuf.byteLength,
    },
  ];

  return { spec, found, manifest, uploadEntries };
}

async function uploadPool(items, concurrency) {
  let cursor = 0;
  let uploaded = 0;
  const total = items.length;

  async function worker() {
    while (cursor < total) {
      const item = items[cursor];
      cursor += 1;
      await execFileAsync(
        'npx',
        [
          'wrangler',
          'r2',
          'object',
          'put',
          `${BUCKET}/${item.key}`,
          '--remote',
          '--file',
          item.localPath,
          '--content-type',
          item.contentType,
          '--cache-control',
          item.cacheControl,
        ],
        { cwd: ROOT },
      );
      uploaded += 1;
      console.log(
        `[wasm-r2] (${uploaded}/${total}) uploaded ${item.key} (${formatMiB(item.bytes)} MiB, ${item.contentType})`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
}

async function main() {
  const started = Date.now();
  const specs = resolveSelectedEngines();
  fs.mkdirSync(WASM_OUT_ROOT, { recursive: true });

  console.log(
    `[wasm-r2] Mode: ${DRY_RUN ? 'DRY RUN (stage only, no wrangler writes)' : `LIVE UPLOAD -> r2://${BUCKET}/wasm/`}`,
  );
  console.log(`[wasm-r2] Public base: ${PUBLIC_BASE} | Version: ${VERSION}`);

  const results = [];
  for (const spec of specs) {
    const staged = stageEngine(spec);
    if (staged) results.push(staged);
  }

  if (results.length === 0 && !ALLOW_EMPTY) {
    console.warn('[wasm-r2] No built WASM outputs were found to stage. Pass --allow-empty to ignore.');
    process.exit(1);
  }

  // Write top-level wasm-index.json
  const masterIndex = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    publicBase: PUBLIC_BASE,
    engines: Object.fromEntries(
      results.map(({ spec, manifest }) => [
        spec.id,
        {
          name: manifest.name,
          route: manifest.route,
          mode: manifest.mode,
          version: manifest.version,
          sourceOrigin: manifest.sourceOrigin,
          manifestUrl: `${PUBLIC_BASE}/${spec.id}/${manifest.version}/manifest.json`,
          wasmBytes: manifest.entry.wasmBytes,
          wasmMiB: Number(formatMiB(manifest.entry.wasmBytes)),
          gzipEmbedded: manifest.entry.gzipEmbedded,
        },
      ]),
    ),
  };
  const indexPath = path.join(WASM_OUT_ROOT, 'wasm-index.json');
  const indexBuf = Buffer.from(`${JSON.stringify(masterIndex, null, 2)}\n`, 'utf8');
  fs.writeFileSync(indexPath, indexBuf);

  // Write one-time R2 CORS policy (COEP: require-corp compatible)
  const corsPath = path.join(OUT_ROOT, 'wasm-r2-cors.json');
  fs.writeFileSync(
    corsPath,
    `${JSON.stringify(
      {
        rules: [
          {
            allowed: {
              origins: [
                'https://studio.gleedwave.ai',
                'http://localhost:5173',
                'http://localhost:4173',
              ],
              methods: ['GET', 'HEAD'],
              headers: ['*'],
            },
            exposeHeaders: ['Content-Length', 'Content-Type', 'ETag'],
            maxAgeSeconds: 86400,
          },
        ],
      },
      null,
      2,
    )}\n`,
  );

  const allUploads = [
    ...results.flatMap((r) => r.uploadEntries),
    {
      localPath: indexPath,
      key: 'wasm/wasm-index.json',
      contentType: 'application/json; charset=utf-8',
      cacheControl: CACHE_DYNAMIC,
      bytes: indexBuf.byteLength,
    },
  ];

  if (!DRY_RUN) {
    await uploadPool(allUploads, CONCURRENCY);
  }

  console.log('\n──────────── WASM R2 Staging Summary ────────────');
  console.log(`Mode          : ${DRY_RUN ? 'DRY RUN' : 'UPLOADED'}`);
  console.log(`Bucket / Base : ${BUCKET} -> ${PUBLIC_BASE}/`);
  console.log(`Objects       : ${allUploads.length}`);
  for (const { spec, manifest } of results) {
    const wasmFile = manifest.files.find((f) => f.isWasm);
    const cfNote = wasmFile?.exceedsCfWorkers25MiB
      ? ' [>25 MiB — R2 required]'
      : wasmFile?.gzipEmbedded
        ? ' [pre-gzipped in-place]'
        : '';
    console.log(
      `  • ${spec.id.padEnd(6)} (${manifest.version}) | ${formatMiB(manifest.entry.wasmBytes).padStart(6)} MiB | origin=${manifest.sourceOrigin}${cfNote}`,
    );
  }
  console.log(`CORS policy   : ${path.relative(ROOT, corsPath)}`);
  console.log(`Elapsed       : ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error('[wasm-r2] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
