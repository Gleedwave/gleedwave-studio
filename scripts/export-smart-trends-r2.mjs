#!/usr/bin/env node
/**
 * Exports all 8 Smart Trend Template definitions as clean R2-compatible JSON
 * (schemaVersion: 2) + crisp SVG "after" preview thumbnails into:
 *   public/dist-templates/smart-trends/
 *     - templates-index.json
 *     - items/{id}.json   (8 files)
 *     - thumbs/{id}.svg   (8 files)
 *
 * Uses Vite's ssrLoadModule so src/components/canvas/smartTrendTemplates.ts
 * remains the single source of truth with zero schema duplication.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'public/dist-templates/smart-trends');
const ITEMS_DIR = path.join(OUT_DIR, 'items');
const THUMBS_DIR = path.join(OUT_DIR, 'thumbs');

async function main() {
  const server = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });

  try {
    const mod = await server.ssrLoadModule('/src/components/canvas/smartTrendTemplates.ts');
    const bundle = mod.buildR2SmartTrendExportBundle();

    fs.mkdirSync(ITEMS_DIR, { recursive: true });
    fs.mkdirSync(THUMBS_DIR, { recursive: true });

    // Write R2 index manifest
    fs.writeFileSync(
      path.join(OUT_DIR, 'templates-index.json'),
      JSON.stringify(
        {
          schemaVersion: bundle.schemaVersion,
          generatedAt: bundle.generatedAt,
          count: bundle.entries.length,
          templates: bundle.entries,
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );

    // Write each item JSON + SVG "after" thumbnail
    for (const entry of bundle.entries) {
      const item = bundle.items[entry.id];
      fs.writeFileSync(
        path.join(ITEMS_DIR, `${entry.id}.json`),
        JSON.stringify(item, null, 2) + '\n',
        'utf8',
      );
      const svg = mod.buildSmartTrendThumbSvg(entry.id);
      fs.writeFileSync(path.join(THUMBS_DIR, `${entry.id}.svg`), svg + '\n', 'utf8');
    }

    console.log(
      `Exported ${bundle.entries.length} Smart Trend R2 templates + SVG thumbnails to ${path.relative(ROOT, OUT_DIR)}`,
    );
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
