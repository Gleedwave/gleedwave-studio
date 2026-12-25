#!/usr/bin/env node
/**
 * Generates `public/google-fonts-catalog.json` from Google Fonts' official
 * open-source metadata registry (`https://fonts.google.com/metadata/fonts`).
 *
 * Output is an ultra-compact manifest sorted by popularity:
 *   { version, total, categories, fonts: [[family, category, weights[]], ...] }
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT_FILE = path.resolve('public/google-fonts-catalog.json');
const LOCAL_CACHE = '/tmp/gf_meta.json';
const METADATA_URL = 'https://fonts.google.com/metadata/fonts';

const CATEGORY_MAP = {
  'Sans Serif': 'sans-serif',
  Serif: 'serif',
  Display: 'display',
  Handwriting: 'handwriting',
  Monospace: 'monospace',
};

async function loadRawMetadata() {
  if (fs.existsSync(LOCAL_CACHE)) {
    return fs.readFileSync(LOCAL_CACHE, 'utf8');
  }
  const res = await fetch(METADATA_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Google Fonts metadata: HTTP ${res.status}`);
  }
  return res.text();
}

async function main() {
  let raw = await loadRawMetadata();
  if (raw.startsWith(")]}'")) {
    raw = raw.slice(raw.indexOf('\n') + 1);
  }
  const parsed = JSON.parse(raw);
  const list = Array.isArray(parsed.familyMetadataList) ? parsed.familyMetadataList : [];

  const entries = list
    .filter((item) => item && typeof item.family === 'string' && item.family.trim())
    .sort((a, b) => (a.popularity ?? 99999) - (b.popularity ?? 99999))
    .map((item) => {
      const category = CATEGORY_MAP[item.category] || 'sans-serif';
      const weightSet = new Set();
      if (item.fonts && typeof item.fonts === 'object') {
        for (const key of Object.keys(item.fonts)) {
          const m = /^(\d{3})/.exec(key);
          if (m) weightSet.add(Number(m[1]));
        }
      }
      if (weightSet.size === 0) weightSet.add(400);
      const weights = Array.from(weightSet).sort((a, b) => a - b);
      return [item.family.trim(), category, weights];
    });

  const payload = {
    version: 1,
    total: entries.length,
    categories: ['sans-serif', 'serif', 'display', 'handwriting', 'monospace'],
    fonts: entries,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload));
  const bytes = fs.statSync(OUT_FILE).size;
  console.log(
    `Wrote ${entries.length} Google Fonts to ${path.relative(process.cwd(), OUT_FILE)} (${(bytes / 1024).toFixed(1)} KB)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
