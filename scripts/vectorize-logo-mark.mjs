#!/usr/bin/env node
/**
 * Reusable helper script to vectorize (PNG/JPG/WebP -> SVG via vtracer or potrace)
 * and/or normalize an SVG logo mark onto a crisp 256x256 `currentColor` artboard,
 * and optionally upload a versioned `<slug>.svg` + update `manifest.json` on R2
 * without breaking immutable R2 caching.
 *
 * Usage:
 *   node scripts/vectorize-logo-mark.mjs \
 *     --input <path-to-png-or-svg> \
 *     --slug <target-slug> \
 *     --category <category-id> \
 *     [--label "<Display Name>"] \
 *     [--id "<manifest-id>"] \
 *     [--tags "tag1,tag2"] \
 *     [--license "CC0-1.0"] \
 *     [--padding 14] \
 *     [--upload]
 *
 * Valid <category-id> values (matching manifest.json):
 *   botanical | cafe-food | craft-salon | outdoor-coastal
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function getArg(flag, fallback = '') {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')
    ? args[idx + 1]
    : fallback;
}

function hasFlag(flag) {
  return args.includes(flag);
}

function printUsageAndExit(msg, code = 1) {
  if (msg) console.error(`[vectorize-logo-mark] Error: ${msg}\n`);
  console.error(`Usage:
  node scripts/vectorize-logo-mark.mjs \\
    --input <path-to-png-or-svg> \\
    --slug <target-slug> \\
    --category <botanical|cafe-food|craft-salon|outdoor-coastal> \\
    [--label "<Display Name>"] \\
    [--id "<manifest-entry-id>"] \\
    [--tags "tag1,tag2,tag3"] \\
    [--license "CC0-1.0|custom-traced"] \\
    [--padding 14] \\
    [--upload]
`);
  process.exit(code);
}

if (hasFlag('--help') || hasFlag('-h')) {
  printUsageAndExit('', 0);
}

const CATEGORIES = [
  { id: 'botanical', label: 'Botanical & Floral' },
  { id: 'cafe-food', label: 'Café, Food & Bakery' },
  { id: 'craft-salon', label: 'Craft, Salon & Local Business' },
  { id: 'outdoor-coastal', label: 'Outdoor, Coastal & Lifestyle' },
];
const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

const INPUT_RAW = getArg('--input');
const SLUG_RAW = getArg('--slug');
const CATEGORY_ID = getArg('--category');
const LABEL_RAW = getArg('--label');
const ENTRY_ID_RAW = getArg('--id');
const TAGS_RAW = getArg('--tags');
const LICENSE = getArg('--license', 'CC0-1.0').trim() || 'CC0-1.0';
const PADDING = Math.max(8, Math.min(32, Number.parseFloat(getArg('--padding', '14')) || 14));
const UPLOAD = hasFlag('--upload') && !hasFlag('--dry-run');
const DEPS_DIR = path.resolve(ROOT, getArg('--deps-dir', '_tmp_sources/design-icons-deps'));
const STAGE_DIR = path.resolve(ROOT, getArg('--out-dir', '_tmp_sources/logo-marks-staged'));
const BUCKET = getArg('--bucket', process.env.R2_BUCKET || 'gleedwave-studio');
const PREFIX = getArg('--prefix', 'design-assets/logo-marks').replace(/^\/+|\/+$/g, '');
const CDN_BASE = getArg(
  '--cdn-base',
  'https://templates.gleedwave.ai/design-assets/logo-marks',
).replace(/\/+$/, '');

// 1. Validate CLI flags
if (!INPUT_RAW) printUsageAndExit('Missing required --input <path-to-png-or-svg>');
if (!SLUG_RAW) printUsageAndExit('Missing required --slug <target-slug>');
if (!CATEGORY_ID) printUsageAndExit('Missing required --category <category-id>');

const INPUT_PATH = path.resolve(process.cwd(), INPUT_RAW);
if (!fs.existsSync(INPUT_PATH)) {
  printUsageAndExit(`Input file not found: ${INPUT_PATH}`);
}

const SLUG = SLUG_RAW.trim().toLowerCase().replace(/\.svg$/i, '');
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(SLUG)) {
  printUsageAndExit(
    `Invalid --slug "${SLUG_RAW}". Use lowercase kebab-case (e.g. "laurel-wreath-v2").`,
  );
}

const CATEGORY = CATEGORY_BY_ID[CATEGORY_ID];
if (!CATEGORY) {
  printUsageAndExit(
    `Invalid --category "${CATEGORY_ID}". Expected one of: ${CATEGORIES.map((c) => c.id).join(', ')}`,
  );
}

function toDisplayName(slug) {
  return slug
    .replace(/-v\d+$/i, '')
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

const DISPLAY_LABEL = LABEL_RAW.trim() || toDisplayName(SLUG);
const RASTER_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const INPUT_EXT = path.extname(INPUT_PATH).toLowerCase();

if (INPUT_EXT !== '.svg' && !RASTER_EXTS.has(INPUT_EXT)) {
  printUsageAndExit(
    `Unsupported input extension "${INPUT_EXT}". Provide an .svg, .png, .jpg, .jpeg, or .webp file.`,
  );
}

function commandExists(cmd) {
  const res = spawnSync('which', [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function ensureSvgoInstalled() {
  const svgoDir = path.join(DEPS_DIR, 'node_modules/svgo');
  if (fs.existsSync(svgoDir)) return;
  console.log(
    `[vectorize-logo-mark] Installing svgo into ${path.relative(ROOT, DEPS_DIR)}...`,
  );
  fs.mkdirSync(DEPS_DIR, { recursive: true });
  if (!fs.existsSync(path.join(DEPS_DIR, 'package.json'))) {
    fs.writeFileSync(
      path.join(DEPS_DIR, 'package.json'),
      JSON.stringify({ name: 'design-icons-deps', private: true }, null, 2),
    );
  }
  execFileSync('npm', ['install', '--no-audit', '--no-fund', 'svgo'], {
    cwd: DEPS_DIR,
    stdio: 'inherit',
  });
}

/**
 * Vectorizes a raster PNG/JPG/WebP into a monochrome SVG via `vtracer` (preferred)
 * or `potrace` (fallback via ImageMagick or Python Pillow PBM conversion).
 */
function traceRasterToSvg(rasterPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-vectorize-'));
  const tracedSvgPath = path.join(tmpDir, `${SLUG}.svg`);

  try {
    if (commandExists('vtracer')) {
      console.log('[vectorize-logo-mark] Tracing raster with vtracer (monochrome binary mode)...');
      execFileSync(
        'vtracer',
        [
          '--colormode',
          'binary',
          '--hierarchical',
          'stacked',
          '--mode',
          'spline',
          '--filter_speckle',
          '6',
          '--corner_threshold',
          '60',
          '--input',
          rasterPath,
          '--output',
          tracedSvgPath,
        ],
        { stdio: 'inherit' },
      );
      return fs.readFileSync(tracedSvgPath, 'utf8');
    }

    if (commandExists('potrace')) {
      console.log('[vectorize-logo-mark] Tracing raster with potrace...');
      const pbmPath = path.join(tmpDir, `${SLUG}.pbm`);
      if (commandExists('magick')) {
        execFileSync(
          'magick',
          [rasterPath, '-background', 'white', '-alpha', 'remove', '-alpha', 'off', '-colorspace', 'Gray', '-threshold', '55%', pbmPath],
          { stdio: 'inherit' },
        );
      } else if (commandExists('convert')) {
        execFileSync(
          'convert',
          [rasterPath, '-background', 'white', '-alpha', 'remove', '-alpha', 'off', '-colorspace', 'Gray', '-threshold', '55%', pbmPath],
          { stdio: 'inherit' },
        );
      } else if (commandExists('python3')) {
        execFileSync(
          'python3',
          [
            '-c',
            `
from PIL import Image
im = Image.open(${JSON.stringify(rasterPath)}).convert("RGBA")
bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
comp = Image.alpha_composite(bg, im).convert("L")
bw = comp.point(lambda p: 0 if p < 140 else 255, "1")
bw.save(${JSON.stringify(pbmPath)})
`,
          ],
          { stdio: 'inherit' },
        );
      } else {
        throw new Error(
          'potrace requires ImageMagick (`magick`/`convert`) or Python Pillow to convert PNG/JPG/WebP to PBM.',
        );
      }

      execFileSync(
        'potrace',
        ['-s', '--tight', '--turdsize', '4', '--opttolerance', '0.2', '-o', tracedSvgPath, pbmPath],
        { stdio: 'inherit' },
      );
      return fs.readFileSync(tracedSvgPath, 'utf8');
    }

    console.error(`[vectorize-logo-mark] Error: Neither "vtracer" nor "potrace" is installed on PATH.

Install one of them to trace raster PNG/JPG/WebP inputs:
  macOS (Homebrew):
    brew install vtracer
    # or:
    brew install potrace imagemagick

  Linux (Ubuntu/Debian or Cargo):
    cargo install vtracer
    # or:
    sudo apt-get update && sudo apt-get install -y potrace imagemagick
`);
    process.exit(1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function parseSourceViewBox(svgStr) {
  const openTag = /<svg([^>]*)>/i.exec(svgStr)?.[1] || '';
  const vbMatch = /viewBox\s*=\s*["']\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)\s*["']/i.exec(
    openTag,
  );
  if (vbMatch) {
    const minX = Number.parseFloat(vbMatch[1]);
    const minY = Number.parseFloat(vbMatch[2]);
    const width = Number.parseFloat(vbMatch[3]);
    const height = Number.parseFloat(vbMatch[4]);
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
      return { minX, minY, width, height };
    }
  }
  const wMatch = /\bwidth\s*=\s*["']\s*([\d.]+)/i.exec(openTag);
  const hMatch = /\bheight\s*=\s*["']\s*([\d.]+)/i.exec(openTag);
  const width = wMatch ? Number.parseFloat(wMatch[1]) : 256;
  const height = hMatch ? Number.parseFloat(hMatch[1]) : 256;
  return {
    minX: 0,
    minY: 0,
    width: Number.isFinite(width) && width > 0 ? width : 256,
    height: Number.isFinite(height) && height > 0 ? height : 256,
  };
}

function isLightBackgroundFill(val) {
  if (!val) return false;
  const v = val.trim().toLowerCase();
  return v === '#fff' || v === '#ffffff' || v === 'white' || v === 'rgb(255,255,255)';
}

/**
 * Normalizes any SVG onto `viewBox="0 0 256 256"` with balanced padding (~14px inset),
 * strips fixed dimensions/class/style/bitmaps/helper paths, and converts all non-`none`
 * fills & strokes to `currentColor` with zero hardcoded hex colors.
 */
function normalizeLogoSvg(svgoOptimize, rawSvg, paddingPx) {
  const { minX, minY, width: srcW, height: srcH } = parseSourceViewBox(rawSvg);

  // Pass 1: sanitize attributes, drop bitmaps/helper paths, normalize fills/strokes to currentColor
  const sanitizePlugin = {
    name: 'sanitizeAndCurrentColor',
    fn: () => ({
      element: {
        enter: (node) => {
          if (node.name === 'image' || node.name === 'script' || node.name === 'style') {
            node.attributes['data-drop'] = '1';
            return;
          }
          if (
            (node.name === 'rect' || node.name === 'path') &&
            isLightBackgroundFill(node.attributes.fill)
          ) {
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
          if (
            node.attributes['data-drop'] === '1' &&
            parentNode &&
            Array.isArray(parentNode.children)
          ) {
            parentNode.children = parentNode.children.filter((c) => c !== node);
          }
        },
      },
    }),
  };

  const pass1 = svgoOptimize(rawSvg, {
    multipass: true,
    plugins: [
      {
        name: 'preset-default',
        params: {
          overrides: {
            convertPathData: { floatPrecision: 2 },
          },
        },
      },
      'removeDimensions',
      sanitizePlugin,
    ],
  }).data.trim();

  // Extract root presentation attrs & inner content so we can re-box onto 256x256 with balanced padding
  const openTagMatch = /<svg([^>]*)>/i.exec(pass1);
  const rootAttrsRaw = openTagMatch ? openTagMatch[1] : '';
  const innerMatch = /<svg[^>]*>([\s\S]*?)<\/svg>/i.exec(pass1);
  const inner = innerMatch ? innerMatch[1].trim() : pass1;

  const targetInner = 256 - paddingPx * 2;
  const scale = Math.min(targetInner / srcW, targetInner / srcH);
  const scaledW = srcW * scale;
  const scaledH = srcH * scale;
  const tx = (256 - scaledW) / 2 - minX * scale;
  const ty = (256 - scaledH) / 2 - minY * scale;

  const preservedAttrs = [];
  for (const attr of [
    'fill',
    'stroke',
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
    'fill-rule',
  ]) {
    const m = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, 'i').exec(rootAttrsRaw);
    if (m) {
      let val = m[1];
      if (attr === 'stroke-width') {
        const num = Number.parseFloat(val);
        if (Number.isFinite(num) && num > 0) {
          val = (num * scale).toFixed(2).replace(/\.?0+$/, '');
        }
      }
      preservedAttrs.push(`${attr}="${val}"`);
    }
  }
  if (!preservedAttrs.some((a) => a.startsWith('fill=') || a.startsWith('stroke='))) {
    preservedAttrs.push('fill="currentColor"');
  }

  const reboxed =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" ${preservedAttrs.join(' ')}>` +
    `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})">${inner}</g>` +
    '</svg>';

  // Pass 2: final SVGO pass to fold/minify paths & sort attributes cleanly
  const finalSvg = svgoOptimize(reboxed, {
    multipass: true,
    plugins: [
      {
        name: 'preset-default',
        params: {
          overrides: {
            convertPathData: { floatPrecision: 2 },
          },
        },
      },
      'removeDimensions',
      'sortAttrs',
      sanitizePlugin,
    ],
  }).data.trim();

  // Safety validation
  if (!/viewBox="0 0 256 256"/.test(finalSvg)) {
    throw new Error('Normalized SVG is missing viewBox="0 0 256 256"');
  }
  if (!/\bcurrentColor\b/.test(finalSvg)) {
    throw new Error('Normalized SVG does not contain currentColor');
  }
  if (/(?:fill|stroke)="#/i.test(finalSvg)) {
    throw new Error('Normalized SVG still contains a hardcoded hex color');
  }
  if (/<image\b/i.test(finalSvg)) {
    throw new Error('Normalized SVG still contains an embedded <image>');
  }

  return finalSvg;
}

function encodeObjectKey(objectKey) {
  return objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function resolveCloudflareAccountId(token) {
  const fromEnv = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (fromEnv) return fromEnv;
  const res = await fetch('https://api.cloudflare.com/client/v4/accounts?per_page=5', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Failed to resolve Cloudflare account: HTTP ${res.status}`);
  const data = await res.json();
  const id = data?.success && Array.isArray(data.result) && data.result[0]?.id
    ? String(data.result[0].id)
    : '';
  if (!id) throw new Error('Could not resolve Cloudflare account ID from CLOUDFLARE_API_TOKEN');
  return id;
}

async function putR2Object(accountId, token, objectKey, bodyBuf, contentType, cacheControl) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(BUCKET)}/objects/${encodeObjectKey(objectKey)}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
    },
    body: bodyBuf,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`R2 PUT failed for ${objectKey}: HTTP ${res.status} ${txt.slice(0, 160)}`);
  }
}

async function fetchCurrentManifest() {
  const manifestUrl = `${CDN_BASE}/manifest.json`;
  try {
    const res = await fetch(manifestUrl);
    if (res.ok) {
      const json = await res.json();
      if (json && Array.isArray(json.marks)) return json;
    }
  } catch {
    // fall back to local staging manifest if offline
  }
  const localManifest = path.join(ROOT, 'r2-staging/design-assets/logo-marks/manifest.json');
  if (fs.existsSync(localManifest)) {
    return JSON.parse(fs.readFileSync(localManifest, 'utf8'));
  }
  return {
    version: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    baseUrl: CDN_BASE,
    licenses: ['CC0-1.0', 'MIT'],
    categories: CATEGORIES,
    count: 0,
    marks: [],
  };
}

async function uploadAndVerify(normalizedSvg) {
  const token = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!token) {
    throw new Error('CLOUDFLARE_API_TOKEN is required when --upload is passed');
  }
  const accountId = await resolveCloudflareAccountId(token);
  const svgKey = `${PREFIX}/${SLUG}.svg`;
  const svgUrl = `${CDN_BASE}/${SLUG}.svg`;
  const svgBuf = Buffer.from(normalizedSvg, 'utf8');

  console.log(`[vectorize-logo-mark] Uploading ${svgKey} (${svgBuf.length} bytes) to R2...`);
  await putR2Object(
    accountId,
    token,
    svgKey,
    svgBuf,
    'image/svg+xml; charset=utf-8',
    'public, max-age=31536000, immutable',
  );

  // Fetch, update/insert entry, and upload manifest.json
  const manifest = await fetchCurrentManifest();
  const baseIdFromSlug = SLUG.replace(/-v\d+$/i, '');
  const targetId =
    ENTRY_ID_RAW.trim() ||
    (manifest.marks.some((m) => m.id === baseIdFromSlug) ? baseIdFromSlug : SLUG);

  const customTags = TAGS_RAW
    ? TAGS_RAW.split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    : [];

  const existingIdx = manifest.marks.findIndex((m) => m.id === targetId);
  if (existingIdx >= 0) {
    const prev = manifest.marks[existingIdx];
    manifest.marks[existingIdx] = {
      ...prev,
      name: LABEL_RAW.trim() || prev.name || DISPLAY_LABEL,
      category: CATEGORY.label,
      tags: customTags.length > 0 ? customTags : prev.tags,
      url: svgUrl,
      license: LICENSE,
    };
    console.log(`[vectorize-logo-mark] Updated manifest entry "${targetId}" -> ${svgUrl}`);
  } else {
    const defaultTags = Array.from(
      new Set([...targetId.split('-').filter((t) => t.length >= 2), CATEGORY_ID, ...customTags]),
    );
    manifest.marks.push({
      id: targetId,
      name: DISPLAY_LABEL,
      category: CATEGORY.label,
      tags: defaultTags,
      url: svgUrl,
      license: LICENSE,
    });
    console.log(`[vectorize-logo-mark] Inserted new manifest entry "${targetId}" -> ${svgUrl}`);
  }

  manifest.updatedAt = new Date().toISOString().slice(0, 10);
  manifest.count = manifest.marks.length;
  if (Array.isArray(manifest.licenses) && !manifest.licenses.includes(LICENSE)) {
    manifest.licenses.push(LICENSE);
  }

  const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
  await putR2Object(
    accountId,
    token,
    `${PREFIX}/manifest.json`,
    manifestBuf,
    'application/json; charset=utf-8',
    'public, max-age=300',
  );

  // Live verification against studio.gleedwave.ai CORS origin
  const origin = 'https://studio.gleedwave.ai';
  const [svgRes, manRes] = await Promise.all([
    fetch(svgUrl, { headers: { Origin: origin } }),
    fetch(`${CDN_BASE}/manifest.json`, { headers: { Origin: origin } }),
  ]);
  const liveSvgBody = await svgRes.text();
  console.log('\n[vectorize-logo-mark] Live R2 Verification Summary:');
  console.log('  SVG URL:', svgUrl);
  console.log('  SVG HTTP:', svgRes.status, '| Content-Type:', svgRes.headers.get('content-type'));
  console.log('  SVG Cache-Control:', svgRes.headers.get('cache-control'));
  console.log('  SVG ACAO:', svgRes.headers.get('access-control-allow-origin'));
  console.log(
    '  SVG currentColor:',
    /\bcurrentColor\b/.test(liveSvgBody),
    '| viewBox 256:',
    /viewBox="0 0 256 256"/.test(liveSvgBody),
  );
  console.log(
    '  manifest.json HTTP:',
    manRes.status,
    '| ACAO:',
    manRes.headers.get('access-control-allow-origin'),
    '| Cache-Control:',
    manRes.headers.get('cache-control'),
  );
}

async function main() {
  ensureSvgoInstalled();
  const req = createRequire(path.join(DEPS_DIR, 'package.json'));
  const { optimize: svgoOptimize } = req('svgo');

  const rawSvg =
    INPUT_EXT === '.svg' ? fs.readFileSync(INPUT_PATH, 'utf8') : traceRasterToSvg(INPUT_PATH);

  const normalizedSvg = normalizeLogoSvg(svgoOptimize, rawSvg, PADDING);

  fs.mkdirSync(STAGE_DIR, { recursive: true });
  const stagedPath = path.join(STAGE_DIR, `${SLUG}.svg`);
  fs.writeFileSync(stagedPath, normalizedSvg, 'utf8');

  const byteSize = Buffer.byteLength(normalizedSvg, 'utf8');
  console.log(
    `[vectorize-logo-mark] Staged normalized SVG: ${path.relative(ROOT, stagedPath)} (${byteSize} bytes)`,
  );
  console.log(
    `[vectorize-logo-mark] Metadata: slug=${SLUG}, category="${CATEGORY.label}" (${CATEGORY_ID}), label="${DISPLAY_LABEL}", license="${LICENSE}"`,
  );

  if (UPLOAD) {
    await uploadAndVerify(normalizedSvg);
  } else {
    console.log('[vectorize-logo-mark] Dry run complete (pass --upload to publish to R2).');
  }
}

main().catch((err) => {
  console.error('[vectorize-logo-mark] Fatal error:', err);
  process.exit(1);
});
