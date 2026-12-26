import { createHash } from 'node:crypto';
import { BG_STYLES, Builder, DECOR_STYLES } from './core.mjs';
import { BANNER_LINES, CARDS, INFOGRAPHICS, INVITES, PROMO_BADGES, QUOTES, RESUMES, TOPICS } from './copy.mjs';
import { buildFontPairs, loadCatalog, thumbStack } from './fonts.mjs';
import { PALETTES } from './palettes.mjs';
import { renderThumbSvg } from './thumb.mjs';
import { aspectLabel, hashStr, mulberry32, pick, shuffled, slugify } from './util.mjs';
import { CATEGORY_SPECS } from './blueprints/index.mjs';

/**
 * Parametric originals: category × blueprint × size × palette × font pair × background ×
 * decor × mirror × copy. Everything is deterministic (seeded) so reruns reproduce the same ids.
 */

const VS_PAIRS = [
  ['Before', 'After'],
  ['Old', 'New'],
  ['Myth', 'Fact'],
  ['Good', 'Better'],
  ['Free', 'Pro'],
  ['Them', 'Us'],
  ['Day', 'Night'],
  ['Cheap', 'Pro'],
];
const TEXTURES = ['none', 'none', 'none', 'none', 'dots', 'grid', 'diagonal', 'paper'];
const MAX_ATTEMPTS = 14;
const MAX_PARALLEL_TEXT_OVERLAP = 0.07;

function contentHash(pages) {
  return createHash('sha1').update(JSON.stringify(pages)).digest('hex');
}

function overlapRatio(a, b) {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (ix * iy) / Math.max(1, Math.min(a.w * a.h, b.w * b.h));
}

export function validateBuilder(b) {
  const issues = [];
  const texts = b.audit.filter((a) => !a.decorative);
  for (const t of texts) {
    if (t.overflow) issues.push(`overflow: ${t.name}`);
    if (!t.rotated && (t.x < -2 || t.y < -2 || t.x + t.w > b.W + 2 || t.y + t.h > b.H + 2)) issues.push(`bounds: ${t.name}`);
    if (!t.outline && t.contrast < 3) issues.push(`contrast ${t.contrast.toFixed(2)}: ${t.name}`);
  }
  const flat = texts.filter((t) => !t.rotated);
  for (let i = 0; i < flat.length; i += 1) {
    for (let j = i + 1; j < flat.length; j += 1) {
      if (overlapRatio(flat[i], flat[j]) > MAX_PARALLEL_TEXT_OVERLAP) issues.push(`overlap: ${flat[i].name} × ${flat[j].name}`);
    }
  }
  return issues;
}

function titleFor(cat, bp, t, pal) {
  const lead =
    cat.key === 'invitation' ? t.invite.kind
    : cat.key === 'resume-cv' ? t.resume.title
    : cat.key === 'business-card' ? t.card.title
    : cat.key === 'infographic' ? t.info.title
    : cat.key === 'quote-card' ? 'Quote'
    : t.topic.industry;
  return `${lead} ${bp.name} — ${pal.name}`;
}

export function createGenerator(fontCatalogRaw) {
  const catalog = loadCatalog(fontCatalogRaw);
  const pairs = buildFontPairs(catalog);
  const fontMeta = new Map();
  for (const p of pairs) {
    for (const f of [p.head, p.body]) fontMeta.set(f.css, { em: f.em, generic: thumbStack(f.category) });
  }

  function copyBundle(rng) {
    const topic = pick(rng, TOPICS);
    const inv = pick(rng, INVITES);
    return {
      topic,
      quote: pick(rng, QUOTES),
      vs: pick(rng, VS_PAIRS),
      banner: pick(rng, BANNER_LINES),
      badge: pick(rng, PROMO_BADGES),
      event: { date: inv.date, time: inv.time, place: inv.place },
      resume: pick(rng, RESUMES),
      card: pick(rng, CARDS),
      invite: inv,
      info: pick(rng, INFOGRAPHICS),
    };
  }

  function attempt(cat, i, a) {
    const nb = cat.blueprints.length;
    const bp = cat.blueprints[i % nb];
    const [W, H] = cat.sizes[Math.floor(i / nb) % cat.sizes.length];
    const catSeed = hashStr(cat.key);
    const palOrder = shuffled(PALETTES, mulberry32(catSeed));
    const pairOrder = shuffled(pairs, mulberry32(catSeed ^ 0x9e3779b9));
    const pal = palOrder[(i * 5 + a * 7) % palOrder.length];
    const pair = pairOrder[(i * 13 + a * 29) % pairOrder.length];
    const rng = mulberry32(hashStr(`${cat.key}|${i}|${a}`));
    const bgStyle = pick(rng, bp.bgs ?? BG_STYLES);
    const texture = pick(rng, TEXTURES);
    const decor = rng() < 0.18 ? 'none' : pick(rng, DECOR_STYLES);
    const flip = Boolean(bp.flip) && rng() < 0.5;
    const t = copyBundle(rng);
    const b = new Builder({ W, H, pal, pair, rng, bgStyle, texture, flip, name: bp.id });
    b.decorate(decor);
    bp.run(b, t);
    const issues = validateBuilder(b);
    return { b, bp, pal, pair, t, decor, flip, bgStyle, W, H, issues };
  }

  /** Builds up to `quota` distinct, validated templates for a category. */
  function generateCategory(cat, quota, seen, report) {
    const out = [];
    let i = 0;
    let guard = 0;
    while (out.length < quota && guard < quota * 3) {
      guard += 1;
      const idx = i;
      i += 1;
      let res = null;
      for (let a = 0; a < MAX_ATTEMPTS; a += 1) {
        const r = attempt(cat, idx, a);
        if (r.issues.length === 0) {
          res = r;
          report.retries += a;
          break;
        }
        report.lastIssues.set(`${cat.key}/${r.bp.id}`, r.issues.slice(0, 3));
      }
      if (!res) {
        report.rejected.push(`${cat.key}#${idx}`);
        continue;
      }
      const { b, bp, pal, pair, t, decor, flip, bgStyle, W, H } = res;
      const page = {
        id: 'page-1',
        name: 'Page 1',
        width: W,
        height: H,
        background: b.background,
        layers: b.layers,
      };
      const ch = contentHash([page]);
      if (seen.has(ch)) {
        report.duplicates += 1;
        continue;
      }
      seen.add(ch);
      const id = `gw-${cat.key}-${bp.id}-${slugify(pal.name)}-${ch.slice(0, 5)}`;
      const aspect = aspectLabel(W, H);
      const doc = { schemaVersion: 2, templateId: id, activePageId: 'page-1', pages: [page] };
      const title = titleFor(cat, bp, t, pal);
      const tags = [
        ...new Set([
          ...cat.tags,
          cat.label.toLowerCase(),
          ...bp.name.toLowerCase().split(/\s+/),
          pal.name.toLowerCase(),
          pair.group.replace(/-/g, ' '),
          aspect.toLowerCase(),
          decor === 'none' ? 'minimal' : decor,
          b.dark ? 'dark' : 'light',
          'original',
          'editable',
          cat.key === 'invitation' ? t.invite.kind.toLowerCase() : t.topic.industry.toLowerCase(),
        ]),
      ];
      out.push({
        id,
        title,
        category: cat.label,
        categoryKey: cat.key,
        legacyCategory: cat.legacy,
        width: W,
        height: H,
        aspectRatio: aspect,
        tags,
        palette: pal,
        fonts: [pair.head.family, pair.body.family],
        blueprint: bp.id,
        flip,
        decor,
        bgStyle,
        dark: b.dark,
        doc,
        svg: renderThumbSvg(page, fontMeta),
        layerCount: b.layers.length,
      });
    }
    return out;
  }

  function generateAll({ limit = Infinity, quotaScale = 1 } = {}) {
    const report = { retries: 0, rejected: [], duplicates: 0, lastIssues: new Map(), shortfalls: [] };
    const seen = new Set();
    const all = [];
    for (const cat of CATEGORY_SPECS) {
      const want = Math.max(1, Math.round(cat.quota * quotaScale));
      const made = generateCategory(cat, want, seen, report);
      if (made.length < want) report.shortfalls.push(`${cat.label}: ${made.length}/${want}`);
      all.push(...made);
    }
    return { templates: Number.isFinite(limit) ? all.slice(0, limit) : all, report, fontPairs: pairs.length, fontCatalogTotal: catalog.total };
  }

  return { generateAll, attempt, fontPairs: pairs.length, fontCatalogTotal: catalog.total };
}
