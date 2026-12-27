#!/usr/bin/env node
/**
 * Builds the /cut 4K stock catalog from open-licensed Wikimedia Commons footage.
 *
 *  1. Looks up each pick on Commons (license + author + file URL).
 *  2. Streams only the needed segment with ffmpeg (HTTP range seek) and re-encodes
 *     it to H.264 MP4 (3840x2160, 30fps, +faststart so the moov atom is first).
 *  3. Renders a 640px WebP poster, probes the final duration/size.
 *  4. Writes `src/cut/stock4k.json` (consumed by the Media Library) and, with
 *     `--upload`, pushes videos + posters to r2://gleedwave-studio/cut/starter-4k/.
 *
 * Usage:
 *   node scripts/build-stock4k.mjs --out /tmp/stock4k            # encode only
 *   node scripts/build-stock4k.mjs --out /tmp/stock4k --upload   # + R2 upload
 *
 * Nothing produced here is ever placed in dist/ (Workers Assets caps files at 25 MiB).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const arg = (f, d) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const OUT = path.resolve(arg('--out', '/tmp/stock4k'));
const UPLOAD = args.includes('--upload');
const BUCKET = 'gleedwave-studio';
const PREFIX = 'cut/starter-4k';
const PUBLIC_BASE = 'https://templates.gleedwave.ai';
const UA = 'GleedwaveStudioBot/1.0 (https://studio.gleedwave.ai; dev@gleedwave.ai)';

/** @type {{id:string,file:string,title:string,category:string,ss:number,t:number,author?:string}[]} */
const PICKS = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/stock4k-picks.json'), 'utf8'));

const LICENSE_URLS = {
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'Public domain': 'https://creativecommons.org/publicdomain/mark/1.0/',
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function commons(title) {
  for (let k = 0; k < 8; k++) {
    await sleep(1200);
    const u =
      'https://commons.wikimedia.org/w/api.php?format=json&action=query&prop=imageinfo&iiprop=url|size|extmetadata&iiextmetadatafilter=LicenseShortName|Artist&titles=' +
      encodeURIComponent(title);
    const txt = await (await fetch(u, { headers: { 'User-Agent': UA } })).text();
    try {
      const p = Object.values(JSON.parse(txt).query.pages)[0];
      return p.imageinfo?.[0];
    } catch {
      await sleep(5000 * (k + 1));
    }
  }
  throw new Error('Commons rate limited for ' + title);
}

const strip = (h = '') =>
  h
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

fs.mkdirSync(OUT, { recursive: true });
const catalog = [];

for (const pick of PICKS) {
  const title = 'File:' + pick.file;
  const mp4 = path.join(OUT, `${pick.id}.mp4`);
  const poster = path.join(OUT, `${pick.id}.webp`);
  const metaPath = path.join(OUT, `${pick.id}.json`);
  let entry;
  if (fs.existsSync(metaPath) && fs.existsSync(mp4) && fs.existsSync(poster)) {
    entry = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    console.log('cached', pick.id);
  } else {
    const info = await commons(title);
    if (!info) {
      console.warn('SKIP (not found)', pick.file);
      continue;
    }
    const lic = strip(info.extmetadata?.LicenseShortName?.value);
    if (!LICENSE_URLS[lic]) {
      console.warn('SKIP (license)', pick.file, lic);
      continue;
    }
    console.log('encode', pick.id, `${info.width}x${info.height}`, lic);
    const isPortrait = info.height > info.width;
    const vf = isPortrait
      ? 'scale=2160:3840:flags=lanczos,format=yuv420p'
      : 'scale=3840:2160:flags=lanczos,format=yuv420p';
    const r = spawnSync(
      'ffmpeg',
      [
        '-y', '-loglevel', 'error', '-user_agent', UA,
        '-ss', String(pick.ss), '-t', String(pick.t), '-i', info.url,
        '-an', '-vf', vf, '-r', '30',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25',
        '-maxrate', '16M', '-bufsize', '32M', '-profile:v', 'high', '-level', '5.1',
        '-movflags', '+faststart', mp4,
      ],
      { stdio: 'inherit' },
    );
    if (r.status !== 0 || !fs.existsSync(mp4)) {
      console.warn('SKIP (encode failed)', pick.file);
      continue;
    }
    const probe = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,codec_name:format=duration,size', '-select_streams', 'v:0', '-of', 'json', mp4]).toString(),
    );
    const dur = Number(probe.format.duration);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.min(1.5, dur / 2)), '-i', mp4, '-frames:v', '1', '-vf', isPortrait ? 'scale=360:-2' : 'scale=640:-2', '-c:v', 'libwebp', '-quality', '82', poster]);
    const author = pick.author || strip(info.extmetadata?.Artist?.value).slice(0, 60);
    const pageUrl = 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')).replace(/%3A/g, ':');
    const w = probe.streams[0].width;
    const h = probe.streams[0].height;
    entry = {
      id: pick.id,
      title: pick.title,
      category: pick.category,
      width: w,
      height: h,
      duration: Number(dur.toFixed(2)),
      aspect: h > w ? '9:16' : '16:9',
      videoUrl: `${PUBLIC_BASE}/${PREFIX}/${pick.id}.mp4`,
      posterUrl: `${PUBLIC_BASE}/${PREFIX}/${pick.id}.webp`,
      sizeBytes: fs.statSync(mp4).size,
      license: lic,
      licenseUrl: LICENSE_URLS[lic],
      source: 'Wikimedia Commons',
      sourceUrl: pageUrl,
      author,
      attribution:
        lic === 'Public domain' || lic === 'CC0'
          ? `${author} — ${lic} via Wikimedia Commons`
          : `"${pick.title}" by ${author}, ${lic} via Wikimedia Commons (re-encoded/trimmed)`,
    };
    fs.writeFileSync(metaPath, JSON.stringify(entry));
  }
  catalog.push(entry);
}

fs.writeFileSync(path.join(ROOT, 'src/cut/stock4k.json'), JSON.stringify(catalog, null, 2) + '\n');
console.log(`catalog: ${catalog.length} clips`);

if (UPLOAD) {
  const put = (key, file, type) =>
    execFileSync(
      'npx',
      ['wrangler', 'r2', 'object', 'put', `${BUCKET}/${key}`, '--file', file, '--content-type', type, '--cache-control', 'public, max-age=31536000, immutable', '--remote'],
      { stdio: 'inherit', cwd: ROOT },
    );
  for (const c of catalog) {
    put(`${PREFIX}/${c.id}.mp4`, path.join(OUT, `${c.id}.mp4`), 'video/mp4');
    put(`${PREFIX}/${c.id}.webp`, path.join(OUT, `${c.id}.webp`), 'image/webp');
  }
  put(`${PREFIX}/catalog.json`, path.join(ROOT, 'src/cut/stock4k.json'), 'application/json');
}
