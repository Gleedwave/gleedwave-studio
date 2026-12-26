#!/usr/bin/env node
/**
 * Exports MIT-licensed vector stickers and icons from `_tmp_sources/canvix`
 * into `dist-templates/assets/stickers/` and `dist-templates/assets/icons/`,
 * generates lightweight JSON indexes (`stickers-index.json`, `icons-index.json`),
 * and mirrors them into `public/dist-templates/`.
 *
 * Usage:
 *   node scripts/export-canvix-assets.mjs
 *   node scripts/export-canvix-assets.mjs --source _tmp_sources/canvix
 *   node scripts/export-canvix-assets.mjs --force
 */

import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_CANVIX_DIR = path.join(ROOT, '_tmp_sources/canvix');
const OUT_DIR = path.join(ROOT, 'dist-templates');
const PUBLIC_MIRROR_DIR = path.join(ROOT, 'public/dist-templates');

function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function parseArgs(argv) {
  const opts = { sourceDir: DEFAULT_CANVIX_DIR, force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--source') {
      const next = argv[++i];
      if (!next || next.startsWith('-')) {
        console.error('Error: --source requires a directory path.');
        process.exit(1);
      }
      opts.sourceDir = path.resolve(expandHome(next));
    } else if (arg.startsWith('--source=')) {
      opts.sourceDir = path.resolve(expandHome(arg.slice('--source='.length)));
    } else {
      console.error(`Error: Unknown argument "${arg}".`);
      process.exit(1);
    }
  }
  return opts;
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeFilename(id) {
  return String(id || 'asset')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Loads a Canvix sticker pack TS module (e.g. `src/lib/stickers/arrows.ts`)
 * using Node's built-in TypeScript type stripper (zero external packages).
 */
function loadStickerPackTs(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const exportMatch = /export\s+const\s+(\w+)/.exec(raw);
  if (!exportMatch) return null;
  const varName = exportMatch[1];

  const stripped = stripTypeScriptTypes(raw, { mode: 'strip' })
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?$/gm, '')
    .replace(/\bexport\s+const\b/g, 'const')
    .concat(`\nmodule.exports = ${varName};`);

  const sandbox = { module: { exports: null }, exports: {} };
  vm.runInNewContext(stripped, sandbox, { filename: filePath });
  return sandbox.module.exports;
}

/**
 * Loads Canvix's `ICONS` array from `src/lib/assets/icon-pack.ts`.
 */
function loadIconsTs(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const stripped = stripTypeScriptTypes(raw, { mode: 'strip' })
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?$/gm, '')
    .replace(/\bexport\s+(const|function)\b/g, '$1')
    .concat('\nmodule.exports = ICONS;');

  const sandbox = { module: { exports: [] }, exports: {} };
  vm.runInNewContext(stripped, sandbox, { filename: filePath });
  return Array.isArray(sandbox.module.exports) ? sandbox.module.exports : [];
}

function mirrorFile(relPath) {
  const src = path.join(OUT_DIR, relPath);
  const dst = path.join(PUBLIC_MIRROR_DIR, relPath);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.sourceDir)) {
    console.error(`Error: Canvix source directory not found: ${opts.sourceDir}`);
    process.exit(1);
  }

  const stickersOutDir = path.join(OUT_DIR, 'assets/stickers');
  const iconsOutDir = path.join(OUT_DIR, 'assets/icons');
  fs.mkdirSync(stickersOutDir, { recursive: true });
  fs.mkdirSync(iconsOutDir, { recursive: true });

  // ---- 1. Export Vector Stickers ----
  const stickersSrcDir = path.join(opts.sourceDir, 'src/lib/stickers');
  const stickerIndexPath = path.join(OUT_DIR, 'stickers-index.json');
  const stickerEntries = [];
  const seenStickerIds = new Set();
  let stickersWritten = 0;
  let stickerBytes = 0;

  if (fs.existsSync(stickersSrcDir)) {
    const packFiles = fs
      .readdirSync(stickersSrcDir)
      .filter((f) => f.endsWith('.ts') && f !== 'index.ts' && !f.endsWith('.test.ts'))
      .sort();

    for (const file of packFiles) {
      const pack = loadStickerPackTs(path.join(stickersSrcDir, file));
      if (!pack || !Array.isArray(pack.stickers)) continue;
      for (const s of pack.stickers) {
        if (!s?.id || typeof s.svg !== 'string') continue;
        const safeId = sanitizeFilename(s.id);
        if (seenStickerIds.has(safeId)) continue;
        seenStickerIds.add(safeId);

        const relFile = `assets/stickers/${safeId}.svg`;
        const absFile = path.join(OUT_DIR, relFile);
        const svgContent = s.svg.trim();
        if (opts.force || !fs.existsSync(absFile)) {
          fs.writeFileSync(absFile, svgContent);
          mirrorFile(relFile);
          stickersWritten += 1;
        }
        stickerBytes += Buffer.byteLength(svgContent, 'utf8');

        stickerEntries.push({
          id: safeId,
          name: String(s.name || safeId),
          pack: String(pack.id || path.basename(file, '.ts')),
          packName: String(pack.name || pack.id || 'Stickers'),
          keywords: Array.isArray(s.keywords) ? s.keywords : [],
          file: relFile,
          source: 'Canvix',
        });
      }
    }
  }

  let stickerIndexWritten = false;
  if (stickerEntries.length > 0 && (opts.force || !fs.existsSync(stickerIndexPath))) {
    fs.writeFileSync(stickerIndexPath, JSON.stringify(stickerEntries));
    mirrorFile('stickers-index.json');
    stickerIndexWritten = true;
  }

  // ---- 2. Export Vector Icons ----
  const iconsSrcFile = path.join(opts.sourceDir, 'src/lib/assets/icon-pack.ts');
  const iconIndexPath = path.join(OUT_DIR, 'icons-index.json');
  const iconEntries = [];
  const seenIconIds = new Set();
  let iconsWritten = 0;
  let iconBytes = 0;

  if (fs.existsSync(iconsSrcFile)) {
    const icons = loadIconsTs(iconsSrcFile);
    for (const icon of icons) {
      if (!icon?.id || typeof icon.d !== 'string') continue;
      const safeId = sanitizeFilename(icon.id);
      if (seenIconIds.has(safeId)) continue;
      seenIconIds.add(safeId);

      const relFile = `assets/icons/${safeId}.svg`;
      const absFile = path.join(OUT_DIR, relFile);
      const svgContent =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="${escapeXml(icon.d)}"/></svg>`;

      if (opts.force || !fs.existsSync(absFile)) {
        fs.writeFileSync(absFile, svgContent);
        mirrorFile(relFile);
        iconsWritten += 1;
      }
      iconBytes += Buffer.byteLength(svgContent, 'utf8');

      iconEntries.push({
        id: safeId,
        name: String(icon.name || safeId),
        tags: Array.isArray(icon.tags) ? icon.tags : [],
        file: relFile,
        source: 'Canvix',
      });
    }
  }

  let iconIndexWritten = false;
  if (iconEntries.length > 0 && (opts.force || !fs.existsSync(iconIndexPath))) {
    fs.writeFileSync(iconIndexPath, JSON.stringify(iconEntries));
    mirrorFile('icons-index.json');
    iconIndexWritten = true;
  }

  console.log('\nCanvix Asset Export Summary:');
  console.log(
    `  Stickers: ${stickerEntries.length} total (${stickersWritten} newly written, ${(stickerBytes / 1024).toFixed(1)} KB) -> dist-templates/assets/stickers/`,
  );
  console.log(
    `  Icons:    ${iconEntries.length} total (${iconsWritten} newly written, ${(iconBytes / 1024).toFixed(1)} KB) -> dist-templates/assets/icons/`,
  );
  console.log(
    `  Indexes:  stickers-index.json (${stickerIndexWritten ? 'created' : 'kept existing'}), icons-index.json (${iconIndexWritten ? 'created' : 'kept existing'})`,
  );
}

main();
