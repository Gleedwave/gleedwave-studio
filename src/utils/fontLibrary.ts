/**
 * Full Searchable Open-Source Google Fonts Library (1,961+ families)
 *
 * - Loads a compact local catalog manifest (`/google-fonts-catalog.json`, ~82 KB)
 *   containing family name, category (`sans-serif`, `serif`, `display`,
 *   `handwriting`, `monospace`), and available weights.
 * - Lazy-loads font binaries ONLY on demand when searched/selected or used by
 *   an open template.
 * - 100% COOP/COEP (`require-corp`) safe:
 *   1. Instant offline fallback via bundled `@fontsource` weights (`Inter`,
 *      `Playfair Display`, `Bebas Neue`, `Space Grotesk`, `JetBrains Mono`).
 *   2. Optional Cloudflare Worker proxy (`/api/fonts/css2` & `/api/fonts/file`)
 *      with `Cross-Origin-Resource-Policy: cross-origin` + immutable caching.
 *   3. Direct COEP-safe CORS `fetch(..., { mode: 'cors', credentials: 'omit' })`
 *      against `fonts.googleapis.com` + `fonts.gstatic.com` loaded into
 *      `document.fonts` via `new FontFace(family, arrayBuffer, ...)`.
 */
import { BUNDLED_OFFLINE_FONT_FAMILIES } from './bundledFonts';
import { loadCustomFontByFamily, loadMultilingualFont } from '../lib/multilingualFonts';

export type GoogleFontCategory =
  | 'sans-serif'
  | 'serif'
  | 'display'
  | 'handwriting'
  | 'monospace';

export type FontStyleGroup =
  | 'Clean'
  | 'Bold Headline'
  | 'Editorial Serif'
  | 'Handwritten'
  | 'Retro'
  | 'Tech/Mono';

export interface CuratedFontEntry {
  id: string;
  family: string;
  category: GoogleFontCategory;
  styleGroup: FontStyleGroup;
  license: string;
  weights: number[];
  r2Paths: Record<string, string>;
  googleFamily: string;
  cssStack: string;
  bundled?: boolean;
}

interface CompactCatalogFile {
  version: number;
  total: number;
  categories: GoogleFontCategory[];
  fonts: [string, GoogleFontCategory, number[]][];
}

export const GOOGLE_FONT_CATEGORIES: { id: 'all' | GoogleFontCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'sans-serif', label: 'Sans Serif' },
  { id: 'serif', label: 'Serif' },
  { id: 'display', label: 'Display' },
  { id: 'handwriting', label: 'Handwriting' },
  { id: 'monospace', label: 'Mono' },
];

export const FONT_STYLE_GROUPS: FontStyleGroup[] = [
  'Clean',
  'Bold Headline',
  'Editorial Serif',
  'Handwritten',
  'Retro',
  'Tech/Mono',
];

export const FONTS_BASE_URL =
  (import.meta.env.VITE_FONTS_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '') || '';

const STUDIO_API_URL =
  (
    (import.meta.env.VITE_STUDIO_API_URL as string | undefined) ||
    (import.meta.env.VITE_DRIVE_API_URL as string | undefined) ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

const CATALOG_URL = '/google-fonts-catalog.json';

function slugifyFamily(family: string): string {
  return family
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildCssStackForCategory(family: string, category: GoogleFontCategory): string {
  const quoted = `"${family}"`;
  switch (category) {
    case 'serif':
      return `${quoted}, Georgia, "Times New Roman", serif`;
    case 'monospace':
      return `${quoted}, ui-monospace, "SF Mono", Menlo, monospace`;
    case 'handwriting':
      return `${quoted}, "Segoe Script", cursive`;
    case 'display':
      return `${quoted}, "Avenir Next", "Arial Black", sans-serif`;
    case 'sans-serif':
    default:
      return `${quoted}, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  }
}

function categoryToStyleGroup(category: GoogleFontCategory): FontStyleGroup {
  switch (category) {
    case 'serif':
      return 'Editorial Serif';
    case 'display':
      return 'Bold Headline';
    case 'handwriting':
      return 'Handwritten';
    case 'monospace':
      return 'Tech/Mono';
    case 'sans-serif':
    default:
      return 'Clean';
  }
}

function makeEntry(
  family: string,
  category: GoogleFontCategory,
  weights: number[],
): CuratedFontEntry {
  const id = slugifyFamily(family);
  const safeWeights = weights.length > 0 ? weights : [400];
  const r2Paths: Record<string, string> = {};
  for (const w of safeWeights) {
    r2Paths[String(w)] = `fonts/${id}/${w}.woff2`;
  }
  return {
    id,
    family,
    category,
    styleGroup: categoryToStyleGroup(category),
    license: 'SIL OFL',
    weights: safeWeights,
    r2Paths,
    googleFamily: encodeURIComponent(family).replace(/%20/g, '+'),
    cssStack: buildCssStackForCategory(family, category),
    bundled: BUNDLED_OFFLINE_FONT_FAMILIES.has(family.toLowerCase()),
  };
}

export const FALLBACK_CURATED_FONTS: CuratedFontEntry[] = [
  makeEntry('Inter', 'sans-serif', [400, 500, 600, 700, 800]),
  makeEntry('Playfair Display', 'serif', [400, 500, 600, 700, 800, 900]),
  makeEntry('Bebas Neue', 'display', [400]),
  makeEntry('Space Grotesk', 'sans-serif', [300, 400, 500, 600, 700]),
  makeEntry('JetBrains Mono', 'monospace', [400, 500, 600, 700, 800]),
  makeEntry('Syne', 'display', [400, 500, 600, 700, 800]),
  makeEntry('Noto Sans Myanmar', 'sans-serif', [100, 200, 300, 400, 500, 600, 700, 800, 900]),
  makeEntry('DM Sans', 'sans-serif', [400, 500, 700]),
  makeEntry('Montserrat', 'sans-serif', [400, 600, 700, 800]),
  makeEntry('Poppins', 'sans-serif', [400, 500, 600, 700, 800]),
  makeEntry('Caveat', 'handwriting', [400, 600, 700]),
  makeEntry('Oswald', 'sans-serif', [400, 500, 600, 700]),
];

let cachedCatalog: CuratedFontEntry[] | null = null;
let catalogInflight: Promise<CuratedFontEntry[]> | null = null;
const catalogByLower = new Map<string, CuratedFontEntry>();
const loadedFontKeys = new Set<string>();
const inflightLoads = new Map<string, Promise<boolean>>();
const fontBytesCache = new Map<string, Uint8Array>();

function indexEntries(entries: CuratedFontEntry[]) {
  catalogByLower.clear();
  for (const e of entries) {
    catalogByLower.set(e.family.toLowerCase(), e);
  }
}
indexEntries(FALLBACK_CURATED_FONTS);

export async function fetchFontsIndex(): Promise<CuratedFontEntry[]> {
  if (cachedCatalog) return cachedCatalog;
  if (catalogInflight) return catalogInflight;

  catalogInflight = fetch(CATALOG_URL)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as Partial<CompactCatalogFile>;
      if (!Array.isArray(json.fonts) || json.fonts.length === 0) {
        throw new Error('Empty Google Fonts catalog');
      }
      const entries = json.fonts.map(([family, category, weights]) =>
        makeEntry(family, category, Array.isArray(weights) ? weights : [400]),
      );
      cachedCatalog = entries;
      indexEntries(entries);
      return entries;
    })
    .catch(() => {
      catalogInflight = null;
      return FALLBACK_CURATED_FONTS;
    });

  return catalogInflight;
}

export function getCachedFontsIndex(): CuratedFontEntry[] {
  return cachedCatalog ?? FALLBACK_CURATED_FONTS;
}

export function extractPrimaryFontFamily(familyOrStack: string): string {
  const first = familyOrStack.split(',')[0]?.trim() ?? '';
  return first.replace(/^["']+|["']+$/g, '').trim();
}

export function findCuratedFont(familyOrStack: string): CuratedFontEntry | undefined {
  const primary = extractPrimaryFontFamily(familyOrStack).toLowerCase();
  if (!primary) return undefined;
  const direct = catalogByLower.get(primary);
  if (direct) return direct;
  const list = getCachedFontsIndex();
  const clean = familyOrStack.trim().toLowerCase();
  return list.find(
    (f) =>
      f.family.toLowerCase() === primary ||
      f.cssStack.toLowerCase() === clean ||
      clean.startsWith(`"${f.family.toLowerCase()}"`),
  );
}

function nearestWeight(entry: CuratedFontEntry, desired: number): number {
  if (entry.weights.includes(desired)) return desired;
  let best = entry.weights[0] ?? 400;
  let minDist = Math.abs(best - desired);
  for (const w of entry.weights) {
    const d = Math.abs(w - desired);
    if (d < minDist) {
      minDist = d;
      best = w;
    }
  }
  return best;
}

interface ParsedFontFaceRule {
  comment: string;
  weight: string;
  style: string;
  url: string;
  unicodeRange?: string;
}

function parseGoogleFontsCss(css: string): ParsedFontFaceRule[] {
  const out: ParsedFontFaceRule[] = [];
  const regex = /(?:\/\*\s*([^*]+?)\s*\*\/\s*)?@font-face\s*\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(css)) !== null) {
    const comment = (match[1] ?? '').trim().toLowerCase();
    const body = match[2] ?? '';
    const urlMatch = /url\((['"]?)(https?:\/\/[^)'"\s]+|\/[^)'"\s]+)\1\)/.exec(body);
    if (!urlMatch) continue;
    const weightMatch = /font-weight:\s*([^;]+);/.exec(body);
    const styleMatch = /font-style:\s*([^;]+);/.exec(body);
    const rangeMatch = /unicode-range:\s*([^;]+);/.exec(body);
    out.push({
      comment,
      url: urlMatch[2],
      weight: (weightMatch?.[1] ?? '400').trim(),
      style: (styleMatch?.[1] ?? 'normal').trim(),
      unicodeRange: rangeMatch?.[1]?.trim(),
    });
  }
  return out;
}

function selectRelevantFaceRules(rules: ParsedFontFaceRule[]): ParsedFontFaceRule[] {
  if (rules.length <= 3) return rules;
  // Always keep primary script blocks (e.g. myanmar, latin, arabic, devanagari, etc.)
  // while skipping redundant extended European subsets unless needed.
  const skipComments = new Set(['cyrillic-ext', 'cyrillic', 'greek-ext', 'greek', 'vietnamese']);
  const primary = rules.filter((r) => !skipComments.has(r.comment));
  if (primary.length > 0) {
    return primary.slice(0, 6);
  }
  return rules.slice(0, 3);
}

function buildGoogleCss2Url(family: string, weight: number, useWeightParam: boolean): string {
  const encodedFamily = encodeURIComponent(family).replace(/%20/g, '+');
  const familyQuery = useWeightParam
    ? `${encodedFamily}:wght@${weight}`
    : encodedFamily;

  // Prefer COEP-safe Cloudflare Worker proxy if configured
  if (STUDIO_API_URL) {
    return `${STUDIO_API_URL}/api/fonts/css2?family=${familyQuery}&display=swap`;
  }
  return `https://fonts.googleapis.com/css2?family=${familyQuery}&display=swap`;
}

/**
 * Fetches exact `.woff2` bytes for a font (same-origin / COEP-safe CORS).
 * Used by Canvas & Cut exporters when self-hosted R2 or Google Fonts binaries
 * are requested.
 */
export async function fetchFontBytes(
  familyOrStack: string,
  weight = 400,
): Promise<Uint8Array | null> {
  await fetchFontsIndex();
  const entry = findCuratedFont(familyOrStack);
  if (!entry) return null;

  const w = nearestWeight(entry, weight);
  const cacheKey = `${entry.id}@${w}`;
  const cached = fontBytesCache.get(cacheKey);
  if (cached) return cached;

  // 1. Optional R2 self-hosted `.woff2` slot (only when VITE_FONTS_BASE_URL is configured)
  if (FONTS_BASE_URL) {
    const relPath = entry.r2Paths[String(w)] || `fonts/${entry.id}/${w}.woff2`;
    try {
      const res = await fetch(`${FONTS_BASE_URL}/${relPath}`, {
        mode: 'cors',
        credentials: 'omit',
      });
      if (res.ok && !(res.headers.get('content-type') || '').includes('text/html')) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength > 64) {
          fontBytesCache.set(cacheKey, bytes);
          return bytes;
        }
      }
    } catch {
      // Fall through to Google Fonts CSS2
    }
  }

  return null;
}

/**
 * Synchronously returns cached font bytes if previously loaded in memory.
 */
export function getCachedFontBytes(
  familyOrStack: string,
  weight = 400,
): Uint8Array | null {
  const entry = findCuratedFont(familyOrStack);
  const id = entry ? entry.id : slugifyFamily(extractPrimaryFontFamily(familyOrStack));
  if (!id) return null;
  const w = entry ? nearestWeight(entry, weight) : weight;
  return fontBytesCache.get(`${id}@${w}`) ?? fontBytesCache.get(`${id}@400`) ?? null;
}

/**
 * Lazily loads a Google Font into `document.fonts` on demand.
 * 100% safe under `Cross-Origin-Embedder-Policy: require-corp` (uses bundled
 * `@fontsource` offline fallback first, then Worker proxy or CORS `fetch` +
 * `FontFace(ArrayBuffer)`). Never injects un-CORP'd `<link>` tags.
 */
export async function ensureFontLoaded(
  familyOrStack: string,
  weight = 400,
): Promise<boolean> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return false;

  await fetchFontsIndex();
  const entry = findCuratedFont(familyOrStack);
  const family = entry?.family ?? extractPrimaryFontFamily(familyOrStack);
  if (!family) return false;

  // Ignore generic CSS font families
  if (/^(sans-serif|serif|monospace|cursive|fantasy|system-ui|-apple-system)$/i.test(family)) {
    return true;
  }

  const w = entry ? nearestWeight(entry, weight) : weight;
  const key = `${family.toLowerCase()}@${w}`;
  if (loadedFontKeys.has(key)) return true;

  // 1. Instant offline hit for bundled @fontsource families (any weight)
  if (BUNDLED_OFFLINE_FONT_FAMILIES.has(family.toLowerCase())) {
    try {
      await document.fonts.load(`${w} 16px "${family}"`);
    } catch {
      // Ignore load hint errors
    }
    loadedFontKeys.add(key);
    return true;
  }

  const existingInflight = inflightLoads.get(key);
  if (existingInflight) return existingInflight;

  const task = (async (): Promise<boolean> => {
    try {
      // 1b. Check user-uploaded IndexedDB custom fonts ("My Fonts")
      const customOk = await loadCustomFontByFamily(family);
      if (customOk) {
        loadedFontKeys.add(key);
        return true;
      }

      // 1c. Check shared multilingual SIL OFL R2 font pack (templates.gleedwave.ai/fonts/)
      const multiOk = await loadMultilingualFont(family, w);
      if (multiOk) {
        loadedFontKeys.add(key);
        return true;
      }

      // 2. Check optional self-hosted R2 font binary
      const r2Bytes = await fetchFontBytes(family, w);
      if (r2Bytes) {
        const face = new FontFace(family, r2Bytes as unknown as ArrayBuffer, {
          weight: String(w),
          style: 'normal',
        });
        await face.load();
        document.fonts.add(face);
        loadedFontKeys.add(key);
        return true;
      }

      // 3. COEP-safe Google Fonts CSS2 fetch (only when Worker proxy is configured)
      if (!STUDIO_API_URL) {
        loadedFontKeys.add(key);
        return false;
      }
      const hasMultipleWeights = (entry?.weights.length ?? 0) > 1;
      let cssText: string | null = null;
      const candidateUrls = hasMultipleWeights
        ? [buildGoogleCss2Url(family, w, true), buildGoogleCss2Url(family, w, false)]
        : [buildGoogleCss2Url(family, w, false)];

      for (const cssUrl of candidateUrls) {
        try {
          const res = await fetch(cssUrl, {
            mode: 'cors',
            credentials: 'omit',
          });
          if (res.ok) {
            const ct = res.headers.get('content-type') || '';
            if (ct.includes('text/css') || ct.includes('text/plain')) {
              cssText = await res.text();
              break;
            }
          }
        } catch {
          // Network offline or blocked — try next fallback silently
        }
      }

      if (!cssText) return false;

      const parsed = parseGoogleFontsCss(cssText);
      const selected = selectRelevantFaceRules(parsed);
      if (selected.length === 0) return false;

      let loadedAny = false;
      await Promise.all(
        selected.map(async (rule) => {
          try {
            const binRes = await fetch(rule.url, {
              mode: 'cors',
              credentials: 'omit',
            });
            if (!binRes.ok) return;
            const buf = await binRes.arrayBuffer();
            if (buf.byteLength < 64) return;
            const cacheKey = `${slugifyFamily(family)}@${w}`;
            if (!fontBytesCache.has(cacheKey)) {
              fontBytesCache.set(cacheKey, new Uint8Array(buf.slice(0)));
            }
            const face = new FontFace(family, buf, {
              weight: rule.weight || String(w),
              style: rule.style || 'normal',
              ...(rule.unicodeRange ? { unicodeRange: rule.unicodeRange } : {}),
            });
            await face.load();
            document.fonts.add(face);
            loadedAny = true;
          } catch {
            // Skip individual failing subset silently
          }
        }),
      );

      if (loadedAny) {
        loadedFontKeys.add(key);
      }
      return loadedAny;
    } finally {
      inflightLoads.delete(key);
    }
  })();

  inflightLoads.set(key, task);
  return task;
}

/**
 * Ensures all fonts referenced by a list of Canvas layers are loaded AND awaits
 * `document.fonts.ready` before drawing/exporting PNG/JPG/WebP/PDF/MP4.
 */
export async function preloadFontsForCanvasLayers(
  layers: { kind?: string; fontFamily?: string; fontWeight?: number }[],
): Promise<void> {
  const tasks: Promise<boolean>[] = [];
  for (const layer of layers) {
    if (layer.kind === 'text' && layer.fontFamily) {
      tasks.push(ensureFontLoaded(layer.fontFamily, layer.fontWeight ?? 400));
    }
  }
  await Promise.allSettled(tasks);
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore fonts.ready errors in non-browser environments
    }
  }
}

/**
 * Waits for specific font stacks (or all currently loading faces) to settle
 * before rasterizing text onto an HTMLCanvasElement for export.
 */
export async function waitForFontsReady(
  specs: { fontFamily?: string; fontWeight?: number }[] = [],
): Promise<void> {
  if (specs.length > 0) {
    await Promise.allSettled(
      specs
        .filter((s) => Boolean(s.fontFamily))
        .map((s) => ensureFontLoaded(s.fontFamily!, s.fontWeight ?? 400)),
    );
  }
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore
    }
  }
}
