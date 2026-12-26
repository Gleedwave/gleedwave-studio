#!/usr/bin/env node
/**
 * Stages SIL OFL 1.1 multilingual `.woff2` fonts (Burmese, Chinese SC/TC,
 * Japanese, Korean, Hindi/Devanagari, and Arabic) into a local staging folder
 * outside `dist/` (`_tmp_sources/multilingual-fonts-stage/`), builds
 * `fonts/multilingual-fonts-index.json`, and uploads them to Cloudflare R2
 * (`templates.gleedwave.ai/fonts/`).
 *
 * Usage:
 *   node scripts/upload-multilingual-fonts-r2.mjs --dry-run --bucket gleedwave-studio
 *   node scripts/upload-multilingual-fonts-r2.mjs --bucket gleedwave-studio
 *   node scripts/upload-multilingual-fonts-r2.mjs --bucket gleedwave-studio --concurrency 8
 */

import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const WRANGLER_PATH = path.join(ROOT, 'wrangler.jsonc');
const DEFAULT_STAGE_DIR = path.join(ROOT, '_tmp_sources/multilingual-fonts-stage');

const GF_RAW = 'https://raw.githubusercontent.com/google/fonts/main/ofl';
const SATURNGOD_RAW = 'https://raw.githubusercontent.com/saturngod/myanmar-unicode-fonts/master';
const AUNG_RAW = 'https://raw.githubusercontent.com/AungMyoKyaw/Myanmar-Unicode-Fonts/master';

const SCRIPT_SAMPLES = {
  burmese: 'မင်္ဂလာပါ',
  chinese: '你好世界',
  japanese: 'こんにちは',
  korean: '안녕하세요',
  hindi: 'नमस्ते',
  arabic: 'مرحبا بالعالم',
};

/**
 * Core SIL OFL 1.1 multilingual font pack (variable or regular + bold only).
 */
const CORE_FONT_SPECS = [
  // ---- Myanmar / Burmese ----
  {
    id: 'noto-sans-myanmar',
    family: 'Noto Sans Myanmar',
    script: 'burmese',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notosansmyanmar/NotoSansMyanmar%5Bwdth%2Cwght%5D.ttf` }],
  },
  {
    id: 'noto-serif-myanmar',
    family: 'Noto Serif Myanmar',
    script: 'burmese',
    category: 'serif',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/notoserifmyanmar/NotoSerifMyanmar-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/notoserifmyanmar/NotoSerifMyanmar-Bold.ttf` },
    ],
  },
  {
    id: 'padauk',
    family: 'Padauk',
    script: 'burmese',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/padauk/Padauk-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/padauk/Padauk-Bold.ttf` },
    ],
  },

  // ---- Chinese (Simplified & Traditional) ----
  {
    id: 'noto-sans-sc',
    family: 'Noto Sans SC',
    script: 'chinese',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notosanssc/NotoSansSC%5Bwght%5D.ttf` }],
  },
  {
    id: 'noto-sans-tc',
    family: 'Noto Sans TC',
    script: 'chinese',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notosanstc/NotoSansTC%5Bwght%5D.ttf` }],
  },
  {
    id: 'noto-serif-sc',
    family: 'Noto Serif SC',
    script: 'chinese',
    category: 'serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notoserifsc/NotoSerifSC%5Bwght%5D.ttf` }],
  },
  {
    id: 'noto-serif-tc',
    family: 'Noto Serif TC',
    script: 'chinese',
    category: 'serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notoseriftc/NotoSerifTC%5Bwght%5D.ttf` }],
  },
  {
    id: 'lxgw-wenkai',
    family: 'LXGW WenKai',
    script: 'chinese',
    category: 'handwriting',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/lxgwwenkaitc/LXGWWenKaiTC-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/lxgwwenkaitc/LXGWWenKaiTC-Bold.ttf` },
    ],
  },
  {
    id: 'ma-shan-zheng',
    family: 'Ma Shan Zheng',
    script: 'chinese',
    category: 'handwriting',
    license: 'SIL OFL 1.1',
    weights: [400],
    sources: [{ key: '400', url: `${GF_RAW}/mashanzheng/MaShanZheng-Regular.ttf` }],
  },

  // ---- Japanese ----
  {
    id: 'noto-sans-jp',
    family: 'Noto Sans JP',
    script: 'japanese',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notosansjp/NotoSansJP%5Bwght%5D.ttf` }],
  },
  {
    id: 'noto-serif-jp',
    family: 'Noto Serif JP',
    script: 'japanese',
    category: 'serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notoserifjp/NotoSerifJP%5Bwght%5D.ttf` }],
  },
  {
    id: 'm-plus-rounded-1c',
    family: 'M PLUS Rounded 1c',
    script: 'japanese',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/mplusrounded1c/MPLUSRounded1c-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/mplusrounded1c/MPLUSRounded1c-Bold.ttf` },
    ],
  },
  {
    id: 'shippori-mincho',
    family: 'Shippori Mincho',
    script: 'japanese',
    category: 'serif',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/shipporimincho/ShipporiMincho-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/shipporimincho/ShipporiMincho-Bold.ttf` },
    ],
  },

  // ---- Korean ----
  {
    id: 'noto-sans-kr',
    family: 'Noto Sans KR',
    script: 'korean',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notosanskr/NotoSansKR%5Bwght%5D.ttf` }],
  },
  {
    id: 'noto-serif-kr',
    family: 'Noto Serif KR',
    script: 'korean',
    category: 'serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notoserifkr/NotoSerifKR%5Bwght%5D.ttf` }],
  },
  {
    id: 'pretendard',
    family: 'Pretendard',
    script: 'korean',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [
      {
        key: 'variable',
        url: 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/woff2/PretendardVariable.woff2',
        alreadyWoff2: true,
      },
    ],
  },
  {
    id: 'black-han-sans',
    family: 'Black Han Sans',
    script: 'korean',
    category: 'display',
    license: 'SIL OFL 1.1',
    weights: [400],
    sources: [{ key: '400', url: `${GF_RAW}/blackhansans/BlackHanSans-Regular.ttf` }],
  },

  // ---- Hindi (Devanagari) ----
  {
    id: 'noto-sans-devanagari',
    family: 'Noto Sans Devanagari',
    script: 'hindi',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notosansdevanagari/NotoSansDevanagari%5Bwdth%2Cwght%5D.ttf` }],
  },
  {
    id: 'noto-serif-devanagari',
    family: 'Noto Serif Devanagari',
    script: 'hindi',
    category: 'serif',
    license: 'SIL OFL 1.1',
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notoserifdevanagari/NotoSerifDevanagari%5Bwdth%2Cwght%5D.ttf` }],
  },
  {
    id: 'poppins',
    family: 'Poppins',
    script: 'hindi',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/poppins/Poppins-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/poppins/Poppins-Bold.ttf` },
    ],
  },
  {
    id: 'kalam',
    family: 'Kalam',
    script: 'hindi',
    category: 'handwriting',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/kalam/Kalam-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/kalam/Kalam-Bold.ttf` },
    ],
  },

  // ---- Arabic (RTL) ----
  {
    id: 'noto-sans-arabic',
    family: 'Noto Sans Arabic',
    script: 'arabic',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    rtl: true,
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/notosansarabic/NotoSansArabic%5Bwdth%2Cwght%5D.ttf` }],
  },
  {
    id: 'cairo',
    family: 'Cairo',
    script: 'arabic',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    rtl: true,
    variable: true,
    weights: [400, 700],
    sources: [{ key: 'variable', url: `${GF_RAW}/cairo/Cairo%5Bslnt%2Cwght%5D.ttf` }],
  },
  {
    id: 'tajawal',
    family: 'Tajawal',
    script: 'arabic',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    rtl: true,
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/tajawal/Tajawal-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/tajawal/Tajawal-Bold.ttf` },
    ],
  },
  {
    id: 'amiri',
    family: 'Amiri',
    script: 'arabic',
    category: 'serif',
    license: 'SIL OFL 1.1',
    rtl: true,
    weights: [400, 700],
    sources: [
      { key: '400', url: `${GF_RAW}/amiri/Amiri-Regular.ttf` },
      { key: '700', url: `${GF_RAW}/amiri/Amiri-Bold.ttf` },
    ],
  },
];

// Exclude proprietary, unknown-license, non-Unicode/Zawgyi, or Latin-only fonts from community Myanmar repos
const MYANMAR_EXCLUDE_RE =
  /zawgyi|zawdecode|mmrtext|myanmar.?text|miui|rosemary|samsung|apple|wininnwa|win_|opendyslexic|notosan|notoserif|padauk|myanmarcensus|mon3/i;

const ALLOWED_SATURNGOD_AUTHORS = new Set([
  'khmer',
  'masterpiece',
  'phoenix-digital-art',
  'one-type',
  'aka',
  'saimoon',
  'other',
]);

// Additional open community Unicode fonts in AungMyoKyaw/Myanmar-Unicode-Fonts not in saturngod's allowed list
const AUNG_EXTRA_MYANMAR = [
  {
    family: 'Myanmar Square',
    category: 'display',
    license: 'SIL OFL 1.1',
    url: `${AUNG_RAW}/MyanmarSquare/MyanmarSquare.ttf`,
  },
  {
    family: 'Myanmar Taunggyi',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    url: `${AUNG_RAW}/MyanmarTaungyi/MyanmarTaungyi.ttf`,
  },
  {
    family: 'Myanmar PaOh One',
    category: 'sans-serif',
    license: 'SIL OFL 1.1',
    url: `${AUNG_RAW}/MyanmarPaOhOne/MyanmarPaOhOne.ttf`,
  },
];

function slugify(input) {
  return String(input || 'font')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function humanizeMyanmarName(raw) {
  return String(raw || '')
    .replace(/-Regular$/i, '')
    .replace(/-Light$/i, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapMyanmarStyleToCategory(style) {
  const s = String(style || '').toLowerCase();
  if (s.includes('serif')) return 'serif';
  if (s.includes('hand') || s.includes('script')) return 'handwriting';
  if (s.includes('mono') || s.includes('typewriter')) return 'monospace';
  if (s.includes('display') || s.includes('decorative') || s.includes('square')) return 'display';
  return 'sans-serif';
}

function printUsage() {
  console.log(`Usage: node scripts/upload-multilingual-fonts-r2.mjs [options]

Options:
  --dry-run            Stage/compress all .woff2 fonts + index and print counts & MiB by script without uploading.
  --bucket <name>      Override R2 bucket name (default: wrangler.jsonc or R2_BUCKET).
  --stage-dir <path>   Local staging folder outside dist/ (default: _tmp_sources/multilingual-fonts-stage).
  --concurrency <n>    Parallel downloads/uploads (default: 6).
  --force              Re-upload all files even if matching MD5/ETag already exists in R2.
  -h, --help           Show this help message.
`);
}

function parseCliArgs(argv) {
  const opts = {
    dryRun: false,
    force: false,
    bucket: '',
    stageDir: DEFAULT_STAGE_DIR,
    concurrency: 6,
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
    } else if (arg === '--bucket') {
      opts.bucket = argv[++i] || '';
    } else if (arg.startsWith('--bucket=')) {
      opts.bucket = arg.slice('--bucket='.length);
    } else if (arg === '--stage-dir') {
      opts.stageDir = path.resolve(argv[++i] || '');
    } else if (arg.startsWith('--stage-dir=')) {
      opts.stageDir = path.resolve(arg.slice('--stage-dir='.length));
    } else if (arg === '--concurrency') {
      opts.concurrency = Math.max(1, Math.min(16, Number(argv[++i]) || 6));
    } else if (arg.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Math.min(16, Number(arg.slice('--concurrency='.length)) || 6));
    } else {
      console.error(`Error: Unknown argument "${arg}".`);
      printUsage();
      process.exit(1);
    }
  }
  return opts;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function fileMd5(absPath) {
  return crypto.createHash('md5').update(fs.readFileSync(absPath)).digest('hex');
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function hasWoff2Compress() {
  try {
    execFileSync('which', ['woff2_compress'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'gleedwave-studio-font-packer' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

async function downloadFile(url, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 256) {
    return;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'gleedwave-studio-font-packer' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < 256) throw new Error(`Suspiciously small font (${buf.byteLength}B)`);
      fs.writeFileSync(destPath, buf);
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await sleep(600 * (attempt + 1));
    }
  }
  throw new Error(`Failed downloading ${url}: ${lastErr?.message}`);
}

async function convertToWoff2(inputPath, outWoff2Path) {
  if (fs.existsSync(outWoff2Path) && fs.statSync(outWoff2Path).size > 256) {
    return;
  }
  fs.mkdirSync(path.dirname(outWoff2Path), { recursive: true });
  // woff2_compress writes <basename>.woff2 next to inputPath
  const expectedSidecar = inputPath.replace(/\.(ttf|otf)$/i, '.woff2');
  await new Promise((resolve, reject) => {
    const child = spawn('woff2_compress', [inputPath], { stdio: 'ignore' });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`woff2_compress exited with code ${code}`));
    });
  });
  if (!fs.existsSync(expectedSidecar)) {
    throw new Error(`woff2_compress did not produce ${expectedSidecar}`);
  }
  fs.renameSync(expectedSidecar, outWoff2Path);
}

/**
 * Discovers deduplicated open-source Unicode Burmese fonts from
 * saturngod/myanmar-unicode-fonts and AungMyoKyaw/Myanmar-Unicode-Fonts,
 * strictly excluding proprietary, unknown-license, and Zawgyi fonts.
 */
async function discoverCommunityMyanmarSpecs(existingIds) {
  const specs = [];
  const seenNormalized = new Set(existingIds);

  try {
    const manifest = await fetchJson(`${SATURNGOD_RAW}/source_code/reactjs/fonts.json`);
    const folderByAuthor = new Map(
      (manifest.authors || []).map((a) => [a.key, a.folder]),
    );
    const seenFamilyKey = new Set();

    for (const f of manifest.fonts || []) {
      if (!ALLOWED_SATURNGOD_AUTHORS.has(f.author)) continue;
      if (!f.file || !/\.(ttf|otf)$/i.test(f.file)) continue;
      const folder = folderByAuthor.get(f.author);
      if (!folder) continue;
      const rawCombo = `${f.name} ${f.file}`;
      if (MYANMAR_EXCLUDE_RE.test(rawCombo)) continue;

      const family = humanizeMyanmarName(f.name);
      const id = slugify(family);
      const dedupeKey = id.replace(/-/g, '');
      if (seenNormalized.has(id) || seenFamilyKey.has(dedupeKey)) continue;
      seenNormalized.add(id);
      seenFamilyKey.add(dedupeKey);

      const url = `${SATURNGOD_RAW}/docs/${encodeURIComponent(folder)}/${encodeURIComponent(f.file)}`;
      specs.push({
        id,
        family,
        script: 'burmese',
        category: mapMyanmarStyleToCategory(f.style),
        license: f.author === 'khmer' ? 'SIL OFL 1.1' : 'Open Community Unicode',
        weights: [400],
        sources: [{ key: '400', url }],
      });
    }
  } catch (err) {
    console.warn(`Warning: Could not load saturngod Myanmar manifest: ${err.message}`);
  }

  for (const extra of AUNG_EXTRA_MYANMAR) {
    const id = slugify(extra.family);
    if (seenNormalized.has(id)) continue;
    seenNormalized.add(id);
    specs.push({
      id,
      family: extra.family,
      script: 'burmese',
      category: extra.category,
      license: extra.license,
      weights: [400],
      sources: [{ key: '400', url: extra.url }],
    });
  }

  return specs;
}

// ---------------------------------------------------------------------------
// R2 UPLOAD HELPERS (DIRECT REST API + ETAG DIFF-SYNC + 429 BACKOFF + WRANGLER FALLBACK)
// ---------------------------------------------------------------------------

function parseJsonc(raw) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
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
  return JSON.parse(out.replace(/,\s*([}\]])/g, '$1'));
}

function resolveBucketFromWrangler() {
  if (!fs.existsSync(WRANGLER_PATH)) return '';
  try {
    const cfg = parseJsonc(fs.readFileSync(WRANGLER_PATH, 'utf8'));
    const buckets = Array.isArray(cfg?.r2_buckets) ? cfg.r2_buckets : [];
    const match =
      buckets.find((b) => /template|font|studio/i.test(String(b?.binding || b?.bucket_name || ''))) ||
      buckets[0];
    return match?.bucket_name ? String(match.bucket_name) : '';
  } catch {
    return '';
  }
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
    if (!res.ok) return '';
    const data = await res.json();
    return data?.success && Array.isArray(data.result) && data.result[0]?.id
      ? String(data.result[0].id)
      : '';
  }
  return '';
}

function encodeObjectKey(objectKey) {
  return objectKey.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

async function listExistingR2Objects(accountId, token, bucket, prefix) {
  const existing = new Map();
  let cursor = '';
  for (let page = 0; page < 20; page += 1) {
    const params = new URLSearchParams({ per_page: '1000', prefix });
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

function runWranglerPut(bucket, objectKey, absFile, contentType, cacheControl) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'npx',
      [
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
        '--remote',
      ],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let stderr = '';
    child.stderr.on('data', (c) => {
      stderr += c.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`wrangler exited ${code} for ${objectKey}: ${stderr.trim()}`));
    });
  });
}

let rateLimitUntil = 0;

async function uploadObject(transport, bucket, objectKey, absFile, contentType, cacheControl) {
  const putOnce = async () => {
    if (transport.mode === 'rest') {
      const body = fs.readFileSync(absFile);
      const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(transport.accountId)}/r2/buckets/${encodeURIComponent(bucket)}/objects/${encodeObjectKey(objectKey)}`;
      const res = await fetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${transport.token}`,
          'Content-Type': contentType,
          'Cache-Control': cacheControl,
        },
        body,
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => '');
        const err = new Error(`HTTP ${res.status} for ${objectKey}: ${msg.slice(0, 180)}`);
        err.status = res.status;
        err.retryAfterSec = Number(res.headers.get('retry-after')) || 0;
        throw err;
      }
      return;
    }
    await runWranglerPut(bucket, objectKey, absFile, contentType, cacheControl);
  };

  let lastErr;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const waitMs = rateLimitUntil - Date.now();
    if (waitMs > 0) await sleep(waitMs);
    try {
      await putOnce();
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 5) {
        if (err.status === 429) {
          const waitSec = err.retryAfterSec || Math.min(60, 15 * (attempt + 1));
          rateLimitUntil = Math.max(rateLimitUntil, Date.now() + waitSec * 1000);
          await sleep(waitSec * 1000);
        } else {
          await sleep(600 * (attempt + 1));
        }
      }
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// MAIN PIPELINE
// ---------------------------------------------------------------------------

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!hasWoff2Compress()) {
    console.error('Error: `woff2_compress` is required on PATH (install via `sudo apt-get install woff2` or `brew install woff2`).');
    process.exit(1);
  }

  const cacheDir = path.join(opts.stageDir, '.cache');
  const fontsOutRoot = path.join(opts.stageDir, 'fonts');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(fontsOutRoot, { recursive: true });

  const coreIds = new Set(CORE_FONT_SPECS.map((s) => s.id));
  const communityMyanmar = await discoverCommunityMyanmarSpecs(coreIds);
  const allSpecs = [...CORE_FONT_SPECS, ...communityMyanmar];

  console.log(
    `\nStaging ${allSpecs.length} multilingual SIL OFL font families (${CORE_FONT_SPECS.length} core + ${communityMyanmar.length} deduplicated Myanmar Unicode)...`,
  );

  const indexFonts = [];
  const uploadQueue = [];
  const failures = [];
  let cursor = 0;

  async function stageWorker() {
    while (cursor < allSpecs.length) {
      const idx = cursor;
      cursor += 1;
      const spec = allSpecs[idx];
      const filesMap = {};
      let familyBytes = 0;

      try {
        for (const src of spec.sources) {
          const ext = src.alreadyWoff2 ? '.woff2' : path.extname(new URL(src.url).pathname) || '.ttf';
          const rawPath = path.join(cacheDir, spec.id, `${src.key}${ext}`);
          const relWoff2 = `fonts/${spec.id}/${src.key}.woff2`;
          const absWoff2 = path.join(opts.stageDir, relWoff2);

          await downloadFile(src.url, rawPath);
          if (src.alreadyWoff2) {
            fs.mkdirSync(path.dirname(absWoff2), { recursive: true });
            fs.copyFileSync(rawPath, absWoff2);
          } else {
            await convertToWoff2(rawPath, absWoff2);
          }

          const sz = fs.statSync(absWoff2).size;
          familyBytes += sz;
          filesMap[src.key] = relWoff2;
          uploadQueue.push({
            key: relWoff2,
            abs: absWoff2,
            bytes: sz,
            contentType: 'font/woff2',
            cacheControl: 'public, max-age=31536000, immutable',
            script: spec.script,
          });
        }

        indexFonts.push({
          id: spec.id,
          family: spec.family,
          script: spec.script,
          category: spec.category,
          license: spec.license,
          rtl: Boolean(spec.rtl),
          sample: SCRIPT_SAMPLES[spec.script] || 'Aa',
          variable: Boolean(spec.variable),
          weights: spec.weights,
          files: filesMap,
          bytes: familyBytes,
        });
      } catch (err) {
        failures.push({ family: spec.family, error: err.message });
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency, allSpecs.length) }, () => stageWorker()),
  );

  // Deterministic order: script order, core families first, then alphabetical
  const scriptOrder = ['burmese', 'chinese', 'japanese', 'korean', 'hindi', 'arabic'];
  const coreOrder = new Map(CORE_FONT_SPECS.map((s, i) => [s.id, i]));
  indexFonts.sort((a, b) => {
    const sa = scriptOrder.indexOf(a.script);
    const sb = scriptOrder.indexOf(b.script);
    if (sa !== sb) return sa - sb;
    const ca = coreOrder.has(a.id) ? coreOrder.get(a.id) : 9999;
    const cb = coreOrder.has(b.id) ? coreOrder.get(b.id) : 9999;
    if (ca !== cb) return ca - cb;
    return a.family.localeCompare(b.family);
  });

  const indexRel = 'fonts/multilingual-fonts-index.json';
  const indexAbs = path.join(opts.stageDir, indexRel);
  const indexPayload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    basePath: 'fonts',
    scripts: scriptOrder,
    totalFamilies: indexFonts.length,
    fonts: indexFonts,
  };
  fs.writeFileSync(indexAbs, JSON.stringify(indexPayload, null, 2));
  const indexBytes = fs.statSync(indexAbs).size;

  // ---- Report by script ----
  const byScript = new Map();
  for (const s of scriptOrder) {
    byScript.set(s, { families: 0, files: 0, bytes: 0 });
  }
  for (const f of indexFonts) {
    const row = byScript.get(f.script);
    if (!row) continue;
    row.families += 1;
    row.files += Object.keys(f.files).length;
    row.bytes += f.bytes;
  }

  let totalFiles = uploadQueue.length + 1;
  let totalBytes = uploadQueue.reduce((sum, u) => sum + u.bytes, 0) + indexBytes;

  const bucket = opts.bucket || resolveBucketFromWrangler() || process.env.R2_BUCKET || 'gleedwave-studio';

  console.log(`\nGleedwave Multilingual Font Pack${opts.dryRun ? ' [DRY RUN]' : ''}`);
  console.log(`Stage dir:  ${path.relative(ROOT, opts.stageDir)}`);
  console.log(`R2 bucket:  ${bucket} -> templates.gleedwave.ai/fonts/`);
  console.log('\nBy Script:');
  console.log('  Script      Families   WOFF2 Files        Size');
  console.log('  ----------  --------   -----------   ---------');
  for (const s of scriptOrder) {
    const r = byScript.get(s);
    console.log(
      `  ${s.padEnd(10)}  ${String(r.families).padStart(8)}   ${String(r.files).padStart(11)}   ${formatBytes(r.bytes).padStart(9)}`,
    );
  }
  console.log('  ----------  --------   -----------   ---------');
  console.log(
    `  ${'INDEX'.padEnd(10)}  ${'—'.padStart(8)}   ${String(1).padStart(11)}   ${formatBytes(indexBytes).padStart(9)}`,
  );
  console.log(
    `  ${'TOTAL'.padEnd(10)}  ${String(indexFonts.length).padStart(8)}   ${String(totalFiles).padStart(11)}   ${formatBytes(totalBytes).padStart(9)}`,
  );

  if (failures.length > 0) {
    console.log(`\nSkipped ${failures.length} unavailable source(s):`);
    for (const f of failures) {
      console.log(`  - ${f.family}: ${f.error}`);
    }
  }

  if (opts.dryRun) {
    console.log('\nDry run complete — 0 objects uploaded to R2 (and 0 font blobs added to dist/).');
    return;
  }

  // ---- Upload to R2 ----
  let transport = { mode: 'wrangler', accountId: '', token: '' };
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (apiToken) {
    const accountId = await resolveCloudflareAccountId(apiToken);
    if (accountId) {
      transport = { mode: 'rest', accountId, token: apiToken };
    }
  }

  let toUpload = [...uploadQueue];
  let skippedUnchanged = 0;

  if (transport.mode === 'rest' && !opts.force) {
    const existing = await listExistingR2Objects(transport.accountId, transport.token, bucket, 'fonts/');
    if (existing.size > 0) {
      toUpload = toUpload.filter((item) => {
        const remote = existing.get(item.key);
        if (remote && remote.size === item.bytes && remote.etag === fileMd5(item.abs)) {
          skippedUnchanged += 1;
          return false;
        }
        return true;
      });
    }
  }

  const startedAt = Date.now();
  let uploaded = 0;
  let upCursor = 0;
  const uploadFailures = [];

  async function uploadWorker() {
    while (upCursor < toUpload.length) {
      const i = upCursor;
      upCursor += 1;
      const item = toUpload[i];
      try {
        await uploadObject(transport, bucket, item.key, item.abs, item.contentType, item.cacheControl);
        uploaded += 1;
        if (uploaded % 10 === 0 || uploaded === toUpload.length) {
          console.log(`  Uploaded ${uploaded}/${toUpload.length} font files...`);
        }
      } catch (err) {
        uploadFailures.push({ key: item.key, error: err.message });
      }
    }
  }

  console.log(
    `\nUploading ${toUpload.length} font file(s) + index via ${transport.mode === 'rest' ? 'Cloudflare R2 REST API' : 'wrangler CLI'}...`,
  );
  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency, toUpload.length || 1) }, () => uploadWorker()),
  );

  if (uploadFailures.length === 0) {
    await uploadObject(
      transport,
      bucket,
      indexRel,
      indexAbs,
      'application/json; charset=utf-8',
      'public, max-age=60',
    );
    uploaded += 1;
  }

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `\nDone in ${elapsed}s — uploaded ${uploaded} object(s) (${skippedUnchanged} unchanged skipped; ${totalFiles} total, ${formatBytes(totalBytes)}).`,
  );

  if (uploadFailures.length > 0) {
    console.error(`\n${uploadFailures.length} upload(s) failed:`);
    for (const f of uploadFailures) console.error(`  - ${f.key}: ${f.error}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
