/**
 * Curated Free Font Library (.woff2) — Commercial-safe SIL OFL / Apache 2.0
 *
 * Loads `fonts-index.json` once, groups fonts by style (`Clean`, `Bold Headline`,
 * `Editorial Serif`, `Handwritten`, `Retro`, `Tech/Mono`), and lazy-loads exact
 * `.woff2` bytes only when a font is selected or referenced by an open template.
 *
 * Same-origin / COEP-safe: resolves R2 `.woff2` slots (`VITE_FONTS_BASE_URL` or
 * `/fonts/{family}/{weight}.woff2`) first, and optionally fetches CORS-clean
 * Google Fonts `.woff2` only when COEP allows it or via the R2 font proxy.
 */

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
  styleGroup: FontStyleGroup;
  license: string;
  weights: number[];
  r2Paths: Record<string, string>;
  googleFamily: string;
  cssStack: string;
}

export interface FontsIndexFile {
  version: number;
  basePath: string;
  groups: FontStyleGroup[];
  fonts: CuratedFontEntry[];
}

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

const INDEX_URL = FONTS_BASE_URL
  ? `${FONTS_BASE_URL}/fonts-index.json`
  : '/fonts-index.json';

let cachedIndex: CuratedFontEntry[] | null = null;
let indexInflight: Promise<CuratedFontEntry[]> | null = null;
const loadedFontKeys = new Set<string>();
const fontBytesCache = new Map<string, Uint8Array>();

export const FALLBACK_CURATED_FONTS: CuratedFontEntry[] = [
  {
    id: 'inter',
    family: 'Inter',
    styleGroup: 'Clean',
    license: 'SIL OFL 1.1',
    weights: [400, 600, 700, 800],
    r2Paths: { '400': 'fonts/inter/400.woff2', '700': 'fonts/inter/700.woff2' },
    googleFamily: 'Inter:wght@400;600;700;800',
    cssStack: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'syne',
    family: 'Syne',
    styleGroup: 'Bold Headline',
    license: 'SIL OFL 1.1',
    weights: [700, 800],
    r2Paths: { '700': 'fonts/syne/700.woff2', '800': 'fonts/syne/800.woff2' },
    googleFamily: 'Syne:wght@600;700;800',
    cssStack: '"Syne", "Avenir Next", "Arial Black", sans-serif',
  },
  {
    id: 'playfair-display',
    family: 'Playfair Display',
    styleGroup: 'Editorial Serif',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    r2Paths: { '400': 'fonts/playfair-display/400.woff2', '700': 'fonts/playfair-display/700.woff2' },
    googleFamily: 'Playfair+Display:wght@400;600;700;800',
    cssStack: '"Playfair Display", Georgia, "Times New Roman", serif',
  },
  {
    id: 'caveat',
    family: 'Caveat',
    styleGroup: 'Handwritten',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    r2Paths: { '400': 'fonts/caveat/400.woff2', '700': 'fonts/caveat/700.woff2' },
    googleFamily: 'Caveat:wght@400;600;700',
    cssStack: '"Caveat", "Segoe Script", "Brush Script MT", cursive',
  },
  {
    id: 'space-grotesk',
    family: 'Space Grotesk',
    styleGroup: 'Retro',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    r2Paths: { '400': 'fonts/space-grotesk/400.woff2', '700': 'fonts/space-grotesk/700.woff2' },
    googleFamily: 'Space+Grotesk:wght@400;600;700',
    cssStack: '"Space Grotesk", "Helvetica Neue", sans-serif',
  },
  {
    id: 'jetbrains-mono',
    family: 'JetBrains Mono',
    styleGroup: 'Tech/Mono',
    license: 'SIL OFL 1.1',
    weights: [400, 700],
    r2Paths: { '400': 'fonts/jetbrains-mono/400.woff2', '700': 'fonts/jetbrains-mono/700.woff2' },
    googleFamily: 'JetBrains+Mono:wght@400;600;700',
    cssStack: '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace',
  },
];

export async function fetchFontsIndex(): Promise<CuratedFontEntry[]> {
  if (cachedIndex) return cachedIndex;
  if (indexInflight) return indexInflight;

  indexInflight = fetch(INDEX_URL)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as Partial<FontsIndexFile>;
      if (!Array.isArray(json.fonts) || json.fonts.length === 0) {
        throw new Error('Empty font index');
      }
      cachedIndex = json.fonts;
      return cachedIndex;
    })
    .catch(() => {
      indexInflight = null;
      return FALLBACK_CURATED_FONTS;
    });

  return indexInflight;
}

export function getCachedFontsIndex(): CuratedFontEntry[] {
  return cachedIndex ?? FALLBACK_CURATED_FONTS;
}

export function findCuratedFont(familyOrStack: string): CuratedFontEntry | undefined {
  const clean = familyOrStack.trim().toLowerCase();
  const list = getCachedFontsIndex();
  return list.find(
    (f) =>
      f.family.toLowerCase() === clean ||
      f.cssStack.toLowerCase() === clean ||
      clean.startsWith(`"${f.family.toLowerCase()}"`) ||
      clean.startsWith(f.family.toLowerCase()),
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

/**
 * Fetches exact `.woff2` bytes for a curated font (same-origin / CORS-safe).
 * Used by Canvas renderer & Cut FFmpeg exporter when self-hosted R2 `.woff2`
 * files are deployed under `VITE_FONTS_BASE_URL` or `/fonts/{family}/{weight}.woff2`.
 */
export async function fetchFontBytes(
  familyOrStack: string,
  weight = 400,
): Promise<Uint8Array | null> {
  const list = await fetchFontsIndex();
  const clean = familyOrStack.trim().toLowerCase();
  const entry = list.find(
    (f) =>
      f.family.toLowerCase() === clean ||
      f.cssStack.toLowerCase() === clean ||
      clean.startsWith(`"${f.family.toLowerCase()}"`) ||
      clean.startsWith(f.family.toLowerCase()),
  );
  if (!entry) return null;

  const w = nearestWeight(entry, weight);
  const cacheKey = `${entry.id}@${w}`;
  const cached = fontBytesCache.get(cacheKey);
  if (cached) return cached;

  const relPath = entry.r2Paths[String(w)] || `fonts/${entry.id}/${w}.woff2`;
  const r2Url = FONTS_BASE_URL ? `${FONTS_BASE_URL}/${relPath}` : `/${relPath}`;

  try {
    const res = await fetch(r2Url, { mode: 'cors' });
    if (res.ok) {
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('text/html')) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength > 64) {
          fontBytesCache.set(cacheKey, bytes);
          return bytes;
        }
      }
    }
  } catch {
    // Graceful fallback when R2 woff2 asset is not yet uploaded
  }

  return null;
}

/**
 * Lazily loads a font `.woff2` into `document.fonts` when selected or opened
 * in a template. Strictly respects Cross-Origin Isolation so zero COEP console
 * errors occur when R2 fonts are not yet uploaded.
 */
export async function ensureFontLoaded(
  familyOrStack: string,
  weight = 400,
): Promise<boolean> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return false;
  const list = await fetchFontsIndex();
  const clean = familyOrStack.trim().toLowerCase();
  const entry = list.find(
    (f) =>
      f.family.toLowerCase() === clean ||
      f.cssStack.toLowerCase() === clean ||
      clean.startsWith(`"${f.family.toLowerCase()}"`) ||
      clean.startsWith(f.family.toLowerCase()),
  );
  if (!entry) return false;

  const w = nearestWeight(entry, weight);
  const key = `${entry.id}@${w}`;
  if (loadedFontKeys.has(key)) return true;

  // 1. Prefer self-hosted R2 `.woff2` bytes (100% COEP & CORS-safe)
  const bytes = await fetchFontBytes(entry.family, w);
  if (bytes) {
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const face = new FontFace(entry.family, copy.buffer, {
        weight: String(w),
        style: 'normal',
        display: 'swap',
      });
      const loaded = await face.load();
      document.fonts.add(loaded);
      loadedFontKeys.add(key);
      return true;
    } catch {
      // Fall through gracefully
    }
  }

  // 2. If explicitly enabled via VITE_ALLOW_GOOGLE_FONTS_CSS and not COEP-restricted
  const allowGoogleCss =
    (import.meta.env.VITE_ALLOW_GOOGLE_FONTS_CSS as string | undefined) === 'true' &&
    !window.crossOriginIsolated;
  if (allowGoogleCss) {
    const linkId = `gw-gfont-${entry.id}`;
    if (!document.getElementById(linkId)) {
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.crossOrigin = 'anonymous';
      link.href = `https://fonts.googleapis.com/css2?family=${entry.googleFamily}&display=swap`;
      document.head.appendChild(link);
    }
    loadedFontKeys.add(key);
    return true;
  }

  loadedFontKeys.add(key);
  return false;
}

export async function preloadFontsForCanvasLayers(
  layers: Array<{ kind: string; fontFamily?: string; fontWeight?: number }>,
): Promise<void> {
  const seen = new Set<string>();
  const tasks: Promise<boolean>[] = [];
  for (const layer of layers) {
    if (layer.kind !== 'text' || !layer.fontFamily) continue;
    const w = layer.fontWeight ?? 400;
    const k = `${layer.fontFamily}@${w}`;
    if (seen.has(k)) continue;
    seen.add(k);
    tasks.push(ensureFontLoaded(layer.fontFamily, w));
  }
  await Promise.allSettled(tasks);
}
