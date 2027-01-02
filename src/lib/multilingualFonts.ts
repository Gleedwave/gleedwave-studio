import type { GoogleFontCategory } from './googleFontsCatalog';

export type MultilingualScript =
  | 'burmese'
  | 'chinese'
  | 'japanese'
  | 'korean'
  | 'hindi'
  | 'arabic';

export type FontScriptFilter = 'all' | 'latin' | MultilingualScript | 'my-fonts';

export interface MultilingualFontEntry {
  id: string;
  family: string;
  script: MultilingualScript;
  category: GoogleFontCategory;
  license: string;
  rtl: boolean;
  sample: string;
  variable: boolean;
  weights: number[];
  files: Record<string, string>;
  bytes?: number;
  cssFamily: string;
}

export interface CustomFontRecord {
  id: string;
  family: string;
  fileName: string;
  format: 'woff2' | 'ttf' | 'otf';
  cssFamily: string;
  bytes: number;
  addedAt: number;
}

interface StoredCustomFontRecord extends CustomFontRecord {
  data: ArrayBuffer;
}

export const FONT_SCRIPT_FILTERS: {
  id: FontScriptFilter;
  label: string;
  sample?: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'latin', label: 'Latin' },
  { id: 'burmese', label: 'Burmese', sample: 'မင်္ဂလာပါ' },
  { id: 'chinese', label: 'Chinese', sample: '你好' },
  { id: 'japanese', label: 'Japanese', sample: 'こんにちは' },
  { id: 'korean', label: 'Korean', sample: '안녕하세요' },
  { id: 'hindi', label: 'Hindi', sample: 'नमस्ते' },
  { id: 'arabic', label: 'Arabic', sample: 'مرحبا' },
  { id: 'my-fonts', label: 'My Fonts' },
];

export const SCRIPT_LABELS: Record<MultilingualScript, string> = {
  burmese: 'Burmese',
  chinese: 'Chinese',
  japanese: 'Japanese',
  korean: 'Korean',
  hindi: 'Hindi',
  arabic: 'Arabic',
};

const SCRIPT_SAMPLES: Record<MultilingualScript, string> = {
  burmese: 'မင်္ဂလာပါ',
  chinese: '你好世界',
  japanese: 'こんにちは',
  korean: '안녕하세요',
  hindi: 'नमस्ते',
  arabic: 'مرحبا',
};

export const MULTILINGUAL_FONTS_BASE_URL = (
  (import.meta.env.VITE_FONTS_BASE_URL as string | undefined) ||
  (import.meta.env.VITE_TEMPLATES_BASE_URL as string | undefined) ||
  'https://templates.gleedwave.ai'
)
  .trim()
  .replace(/\/+$/, '');

function fallbackStackForScript(
  script: MultilingualScript,
  category: GoogleFontCategory,
): string {
  if (category === 'serif') {
    if (script === 'chinese') return '"Songti SC", "Noto Serif CJK SC", Georgia, serif';
    if (script === 'japanese') return '"Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
    if (script === 'korean') return '"AppleMyungjo", "Batang", Georgia, serif';
    return 'Georgia, serif';
  }
  if (category === 'handwriting') {
    return 'system-ui, -apple-system, cursive, sans-serif';
  }
  return 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
}

export function buildMultilingualCssFamily(
  family: string,
  script: MultilingualScript,
  category: GoogleFontCategory,
): string {
  const clean = family.replace(/["']/g, '').trim();
  return `"${clean}", ${fallbackStackForScript(script, category)}`;
}

function makeCoreEntry(spec: {
  id: string;
  family: string;
  script: MultilingualScript;
  category: GoogleFontCategory;
  rtl?: boolean;
  variable?: boolean;
  weights: number[];
  files: Record<string, string>;
}): MultilingualFontEntry {
  return {
    id: spec.id,
    family: spec.family,
    script: spec.script,
    category: spec.category,
    license: 'SIL OFL 1.1',
    rtl: Boolean(spec.rtl),
    sample: SCRIPT_SAMPLES[spec.script],
    variable: Boolean(spec.variable),
    weights: spec.weights,
    files: spec.files,
    cssFamily: buildMultilingualCssFamily(spec.family, spec.script, spec.category),
  };
}

/**
 * Lightweight metadata for the 25 core SIL OFL multilingual families hosted at
 * `templates.gleedwave.ai/fonts/`. Zero font bytes are bundled in `dist/`.
 * Additional deduplicated Myanmar Unicode fonts are merged lazily from
 * `fonts/multilingual-fonts-index.json` on first picker open.
 */
export const CORE_MULTILINGUAL_FONTS: MultilingualFontEntry[] = [
  // Burmese / Myanmar
  makeCoreEntry({
    id: 'noto-sans-myanmar',
    family: 'Noto Sans Myanmar',
    script: 'burmese',
    category: 'sans-serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-sans-myanmar/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'noto-serif-myanmar',
    family: 'Noto Serif Myanmar',
    script: 'burmese',
    category: 'serif',
    weights: [400, 700],
    files: {
      '400': 'fonts/noto-serif-myanmar/400.woff2',
      '700': 'fonts/noto-serif-myanmar/700.woff2',
    },
  }),
  makeCoreEntry({
    id: 'padauk',
    family: 'Padauk',
    script: 'burmese',
    category: 'sans-serif',
    weights: [400, 700],
    files: {
      '400': 'fonts/padauk/400.woff2',
      '700': 'fonts/padauk/700.woff2',
    },
  }),

  // Chinese (SC / TC)
  makeCoreEntry({
    id: 'noto-sans-sc',
    family: 'Noto Sans SC',
    script: 'chinese',
    category: 'sans-serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-sans-sc/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'noto-sans-tc',
    family: 'Noto Sans TC',
    script: 'chinese',
    category: 'sans-serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-sans-tc/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'noto-serif-sc',
    family: 'Noto Serif SC',
    script: 'chinese',
    category: 'serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-serif-sc/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'noto-serif-tc',
    family: 'Noto Serif TC',
    script: 'chinese',
    category: 'serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-serif-tc/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'lxgw-wenkai',
    family: 'LXGW WenKai',
    script: 'chinese',
    category: 'handwriting',
    weights: [400, 700],
    files: {
      '400': 'fonts/lxgw-wenkai/400.woff2',
      '700': 'fonts/lxgw-wenkai/700.woff2',
    },
  }),
  makeCoreEntry({
    id: 'ma-shan-zheng',
    family: 'Ma Shan Zheng',
    script: 'chinese',
    category: 'handwriting',
    weights: [400],
    files: { '400': 'fonts/ma-shan-zheng/400.woff2' },
  }),

  // Japanese
  makeCoreEntry({
    id: 'noto-sans-jp',
    family: 'Noto Sans JP',
    script: 'japanese',
    category: 'sans-serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-sans-jp/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'noto-serif-jp',
    family: 'Noto Serif JP',
    script: 'japanese',
    category: 'serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-serif-jp/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'm-plus-rounded-1c',
    family: 'M PLUS Rounded 1c',
    script: 'japanese',
    category: 'sans-serif',
    weights: [400, 700],
    files: {
      '400': 'fonts/m-plus-rounded-1c/400.woff2',
      '700': 'fonts/m-plus-rounded-1c/700.woff2',
    },
  }),
  makeCoreEntry({
    id: 'shippori-mincho',
    family: 'Shippori Mincho',
    script: 'japanese',
    category: 'serif',
    weights: [400, 700],
    files: {
      '400': 'fonts/shippori-mincho/400.woff2',
      '700': 'fonts/shippori-mincho/700.woff2',
    },
  }),

  // Korean
  makeCoreEntry({
    id: 'noto-sans-kr',
    family: 'Noto Sans KR',
    script: 'korean',
    category: 'sans-serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-sans-kr/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'noto-serif-kr',
    family: 'Noto Serif KR',
    script: 'korean',
    category: 'serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-serif-kr/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'pretendard',
    family: 'Pretendard',
    script: 'korean',
    category: 'sans-serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/pretendard/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'black-han-sans',
    family: 'Black Han Sans',
    script: 'korean',
    category: 'display',
    weights: [400],
    files: { '400': 'fonts/black-han-sans/400.woff2' },
  }),

  // Hindi (Devanagari)
  makeCoreEntry({
    id: 'noto-sans-devanagari',
    family: 'Noto Sans Devanagari',
    script: 'hindi',
    category: 'sans-serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-sans-devanagari/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'noto-serif-devanagari',
    family: 'Noto Serif Devanagari',
    script: 'hindi',
    category: 'serif',
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-serif-devanagari/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'poppins',
    family: 'Poppins',
    script: 'hindi',
    category: 'sans-serif',
    weights: [400, 700],
    files: {
      '400': 'fonts/poppins/400.woff2',
      '700': 'fonts/poppins/700.woff2',
    },
  }),
  makeCoreEntry({
    id: 'kalam',
    family: 'Kalam',
    script: 'hindi',
    category: 'handwriting',
    weights: [400, 700],
    files: {
      '400': 'fonts/kalam/400.woff2',
      '700': 'fonts/kalam/700.woff2',
    },
  }),

  // Arabic (RTL)
  makeCoreEntry({
    id: 'noto-sans-arabic',
    family: 'Noto Sans Arabic',
    script: 'arabic',
    category: 'sans-serif',
    rtl: true,
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/noto-sans-arabic/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'cairo',
    family: 'Cairo',
    script: 'arabic',
    category: 'sans-serif',
    rtl: true,
    variable: true,
    weights: [400, 700],
    files: { variable: 'fonts/cairo/variable.woff2' },
  }),
  makeCoreEntry({
    id: 'tajawal',
    family: 'Tajawal',
    script: 'arabic',
    category: 'sans-serif',
    rtl: true,
    weights: [400, 700],
    files: {
      '400': 'fonts/tajawal/400.woff2',
      '700': 'fonts/tajawal/700.woff2',
    },
  }),
  makeCoreEntry({
    id: 'amiri',
    family: 'Amiri',
    script: 'arabic',
    category: 'serif',
    rtl: true,
    weights: [400, 700],
    files: {
      '400': 'fonts/amiri/400.woff2',
      '700': 'fonts/amiri/700.woff2',
    },
  }),
];

let multilingualCatalog: MultilingualFontEntry[] = [...CORE_MULTILINGUAL_FONTS];
const multilingualByLower = new Map<string, MultilingualFontEntry>();
let remoteIndexFetched = false;
let remoteIndexPromise: Promise<MultilingualFontEntry[]> | null = null;
const loadedMultilingualKeys = new Set<string>();
const inflightMultilingualLoads = new Map<string, Promise<boolean>>();

function rebuildIndexMap(entries: MultilingualFontEntry[]) {
  multilingualByLower.clear();
  for (const entry of entries) {
    multilingualByLower.set(entry.family.toLowerCase(), entry);
    multilingualByLower.set(entry.id.toLowerCase(), entry);
  }
}
rebuildIndexMap(multilingualCatalog);

function extractPrimaryFamily(familyOrCss: string | undefined): string {
  if (!familyOrCss) return '';
  const first = familyOrCss.split(',')[0] ?? '';
  return first.replace(/["']/g, '').trim();
}

export function getMultilingualFonts(): MultilingualFontEntry[] {
  return multilingualCatalog;
}

export function lookupMultilingualFont(
  familyOrCss: string | undefined,
): MultilingualFontEntry | null {
  const primary = extractPrimaryFamily(familyOrCss).toLowerCase();
  if (!primary) return null;
  return multilingualByLower.get(primary) ?? null;
}

export function isRtlFontFamily(familyOrCss: string | undefined): boolean {
  const entry = lookupMultilingualFont(familyOrCss);
  if (entry) return entry.rtl;
  const primary = extractPrimaryFamily(familyOrCss).toLowerCase();
  return /arabic|cairo|tajawal|amiri|almarai|reem kufi|scheherazade|readex pro|noto naskh|noto kufi|ibm plex sans arabic|changa|el messiri|harmattan|lateef|markazi|mirza|rakkas|vazirmatn/i.test(
    primary,
  );
}

const RTL_CHAR_RE = /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;

export function hasRtlCharacters(text: string | undefined): boolean {
  return Boolean(text && RTL_CHAR_RE.test(text));
}

export function resolveEffectiveTextDirection(
  text: string | undefined,
  dir: 'auto' | 'ltr' | 'rtl' | undefined,
  fontFamily?: string,
): 'ltr' | 'rtl' {
  if (dir === 'rtl') return 'rtl';
  if (dir === 'ltr') return 'ltr';
  if (hasRtlCharacters(text)) return 'rtl';
  if (fontFamily && isRtlFontFamily(fontFamily) && !text?.trim()) return 'rtl';
  return 'ltr';
}

interface RemoteMultilingualIndex {
  version?: number;
  fonts?: {
    id: string;
    family: string;
    script: MultilingualScript;
    category?: GoogleFontCategory;
    license?: string;
    rtl?: boolean;
    sample?: string;
    variable?: boolean;
    weights?: number[];
    files?: Record<string, string>;
    bytes?: number;
  }[];
}

const VALID_SCRIPTS = new Set<MultilingualScript>([
  'burmese',
  'chinese',
  'japanese',
  'korean',
  'hindi',
  'arabic',
]);

/**
 * Lazily fetches `fonts/multilingual-fonts-index.json` from `templates.gleedwave.ai`
 * (or `VITE_FONTS_BASE_URL`) using CORS (`credentials: 'omit'`) and merges any
 * additional deduplicated Myanmar Unicode fonts into the in-memory catalog.
 * Fails silently to `CORE_MULTILINGUAL_FONTS` if offline or not yet uploaded.
 */
export async function fetchMultilingualFontsIndex(): Promise<MultilingualFontEntry[]> {
  if (remoteIndexFetched) return multilingualCatalog;
  if (remoteIndexPromise) return remoteIndexPromise;

  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return multilingualCatalog;
  }

  remoteIndexPromise = (async () => {
    try {
      const url = `${MULTILINGUAL_FONTS_BASE_URL}/fonts/multilingual-fonts-index.json`;
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return multilingualCatalog;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('json') && !ct.includes('text/plain')) return multilingualCatalog;

      const json = (await res.json()) as RemoteMultilingualIndex;
      if (!Array.isArray(json.fonts) || json.fonts.length === 0) {
        return multilingualCatalog;
      }

      const merged = new Map<string, MultilingualFontEntry>();
      for (const core of CORE_MULTILINGUAL_FONTS) {
        merged.set(core.id, core);
      }

      for (const raw of json.fonts) {
        if (!raw || typeof raw.family !== 'string' || !VALID_SCRIPTS.has(raw.script)) {
          continue;
        }
        const cat: GoogleFontCategory = raw.category ?? 'sans-serif';
        const entry: MultilingualFontEntry = {
          id: raw.id,
          family: raw.family,
          script: raw.script,
          category: cat,
          license: raw.license || 'SIL OFL 1.1',
          rtl: Boolean(raw.rtl || raw.script === 'arabic'),
          sample: raw.sample || SCRIPT_SAMPLES[raw.script],
          variable: Boolean(raw.variable),
          weights: Array.isArray(raw.weights) && raw.weights.length > 0 ? raw.weights : [400],
          files: raw.files && typeof raw.files === 'object' ? raw.files : {},
          bytes: raw.bytes,
          cssFamily: buildMultilingualCssFamily(raw.family, raw.script, cat),
        };
        merged.set(entry.id, entry);
      }

      multilingualCatalog = Array.from(merged.values());
      rebuildIndexMap(multilingualCatalog);
      remoteIndexFetched = true;
      return multilingualCatalog;
    } catch {
      return multilingualCatalog;
    } finally {
      remoteIndexPromise = null;
    }
  })();

  return remoteIndexPromise;
}

/**
 * Lazily loads a single multilingual font via `fetch(..., { mode: 'cors', credentials: 'omit' })`
 * + `new FontFace(family, arrayBuffer, ...)` (100% COOP/COEP-safe, zero preloading).
 * Returns `true` when loaded from R2 (`templates.gleedwave.ai/fonts/`).
 */
const multilingualBytesCache = new Map<string, Uint8Array>();

export async function fetchMultilingualFontBytes(
  familyOrCss: string,
  weight = 400,
): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  const entry = lookupMultilingualFont(familyOrCss);
  if (!entry) return null;

  const isBold = weight >= 600;
  let fileKey = 'variable';
  if (entry.files.variable) {
    fileKey = 'variable';
  } else if (isBold && entry.files['700']) {
    fileKey = '700';
  } else if (entry.files['400']) {
    fileKey = '400';
  } else {
    const firstKey = Object.keys(entry.files)[0];
    if (!firstKey) return null;
    fileKey = firstKey;
  }

  const cacheKey = `${entry.id}@${fileKey}`;
  const cached = multilingualBytesCache.get(cacheKey);
  if (cached) return cached;

  const relPath = entry.files[fileKey];
  if (!relPath) return null;

  try {
    const url = relPath.startsWith('http')
      ? relPath
      : `${MULTILINGUAL_FONTS_BASE_URL}/${relPath.replace(/^\/+/, '')}`;
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;

    const buf = await res.arrayBuffer();
    if (buf.byteLength < 64) return null;
    const bytes = new Uint8Array(buf);
    multilingualBytesCache.set(cacheKey, bytes);
    return bytes;
  } catch {
    return null;
  }
}

export async function loadMultilingualFont(
  familyOrCss: string,
  weight = 400,
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return false;
  }
  const entry = lookupMultilingualFont(familyOrCss);
  if (!entry) return false;

  const isBold = weight >= 600;
  let fileKey = 'variable';
  let descriptorWeight = '100 900';

  if (entry.files.variable) {
    fileKey = 'variable';
    descriptorWeight = '100 900';
  } else if (isBold && entry.files['700']) {
    fileKey = '700';
    descriptorWeight = '700';
  } else if (entry.files['400']) {
    fileKey = '400';
    descriptorWeight = '400';
  } else {
    const firstKey = Object.keys(entry.files)[0];
    if (!firstKey) return false;
    fileKey = firstKey;
    descriptorWeight = /^\d+$/.test(firstKey) ? firstKey : '400';
  }

  const cacheKey = `${entry.id}@${fileKey}`;
  if (loadedMultilingualKeys.has(cacheKey)) return true;

  const inflight = inflightMultilingualLoads.get(cacheKey);
  if (inflight) return inflight;

  const relPath = entry.files[fileKey];
  if (!relPath) return false;

  const task = (async (): Promise<boolean> => {
    try {
      const url = relPath.startsWith('http')
        ? relPath
        : `${MULTILINGUAL_FONTS_BASE_URL}/${relPath.replace(/^\/+/, '')}`;
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return false;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) return false;

      const buf = await res.arrayBuffer();
      if (buf.byteLength < 64) return false;
      multilingualBytesCache.set(cacheKey, new Uint8Array(buf.slice(0)));

      const face = new FontFace(entry.family, buf, {
        weight: descriptorWeight,
        style: 'normal',
      });
      await face.load();
      document.fonts.add(face);
      loadedMultilingualKeys.add(cacheKey);
      return true;
    } catch {
      return false;
    } finally {
      inflightMultilingualLoads.delete(cacheKey);
    }
  })();

  inflightMultilingualLoads.set(cacheKey, task);
  return task;
}

// ---------------------------------------------------------------------------
// IndexedDB-backed Custom Uploaded Fonts ("My Fonts")
// ---------------------------------------------------------------------------

const CUSTOM_FONTS_DB_NAME = 'gleedwave_custom_fonts_v1';
const CUSTOM_FONTS_DB_VERSION = 1;
const CUSTOM_FONTS_STORE = 'fonts';

const loadedCustomFontIds = new Set<string>();
let cachedCustomFonts: CustomFontRecord[] | null = null;
const customFontListeners = new Set<() => void>();

function notifyCustomFontsChanged() {
  for (const cb of customFontListeners) {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeCustomFonts(listener: () => void): () => void {
  customFontListeners.add(listener);
  return () => customFontListeners.delete(listener);
}

function openCustomFontsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(CUSTOM_FONTS_DB_NAME, CUSTOM_FONTS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CUSTOM_FONTS_STORE)) {
        db.createObjectStore(CUSTOM_FONTS_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open custom fonts DB'));
  });
}

function cleanFontNameFromFile(fileName: string): string {
  const base = fileName
    .replace(/\.(woff2|ttf|otf)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base || 'Custom Font';
}

function detectFontFormat(fileName: string): 'woff2' | 'ttf' | 'otf' | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.woff2')) return 'woff2';
  if (lower.endsWith('.ttf')) return 'ttf';
  if (lower.endsWith('.otf')) return 'otf';
  return null;
}

function stripData(rec: StoredCustomFontRecord): CustomFontRecord {
  return {
    id: rec.id,
    family: rec.family,
    fileName: rec.fileName,
    format: rec.format,
    cssFamily: rec.cssFamily,
    bytes: rec.bytes,
    addedAt: rec.addedAt,
  };
}

async function registerCustomFontFace(rec: StoredCustomFontRecord): Promise<boolean> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return false;
  if (loadedCustomFontIds.has(rec.id)) return true;
  try {
    const face = new FontFace(rec.family, rec.data.slice(0), {
      weight: '100 900',
      style: 'normal',
    });
    await face.load();
    document.fonts.add(face);
    loadedCustomFontIds.add(rec.id);
    return true;
  } catch {
    return false;
  }
}

export async function listCustomFonts(): Promise<CustomFontRecord[]> {
  try {
    const db = await openCustomFontsDb();
    const records = await new Promise<StoredCustomFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_FONTS_STORE, 'readonly');
      const req = tx.objectStore(CUSTOM_FONTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredCustomFontRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read custom fonts'));
    });
    records.sort((a, b) => b.addedAt - a.addedAt);
    const meta = records.map(stripData);
    cachedCustomFonts = meta;
    return meta;
  } catch {
    return cachedCustomFonts ?? [];
  }
}

export function getCachedCustomFonts(): CustomFontRecord[] {
  return cachedCustomFonts ?? [];
}

/**
 * Hydrates all persisted user-uploaded fonts from IndexedDB into `document.fonts`
 * so custom `.ttf`/`.otf`/`.woff2` fonts survive page refreshes.
 */
export async function hydrateCustomFonts(): Promise<CustomFontRecord[]> {
  try {
    const db = await openCustomFontsDb();
    const records = await new Promise<StoredCustomFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_FONTS_STORE, 'readonly');
      const req = tx.objectStore(CUSTOM_FONTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredCustomFontRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to hydrate custom fonts'));
    });
    records.sort((a, b) => b.addedAt - a.addedAt);
    await Promise.allSettled(records.map((rec) => registerCustomFontFace(rec)));
    const meta = records.map(stripData);
    cachedCustomFonts = meta;
    return meta;
  } catch {
    return cachedCustomFonts ?? [];
  }
}

export async function loadCustomFontByFamily(familyOrCss: string): Promise<boolean> {
  const target = extractPrimaryFamily(familyOrCss).toLowerCase();
  if (!target) return false;
  try {
    const db = await openCustomFontsDb();
    const records = await new Promise<StoredCustomFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_FONTS_STORE, 'readonly');
      const req = tx.objectStore(CUSTOM_FONTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredCustomFontRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to look up custom font'));
    });
    const match = records.find((r) => r.family.toLowerCase() === target);
    if (!match) return false;
    return await registerCustomFontFace(match);
  } catch {
    return false;
  }
}

export async function getCustomFontBytesByFamily(
  familyOrCss: string,
): Promise<Uint8Array | null> {
  const target = extractPrimaryFamily(familyOrCss).toLowerCase();
  if (!target) return null;
  try {
    const db = await openCustomFontsDb();
    const records = await new Promise<StoredCustomFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_FONTS_STORE, 'readonly');
      const req = tx.objectStore(CUSTOM_FONTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredCustomFontRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to look up custom font'));
    });
    const match = records.find((r) => r.family.toLowerCase() === target);
    if (!match || !match.data || match.data.byteLength < 64) return null;
    return new Uint8Array(match.data.slice(0));
  } catch {
    return null;
  }
}

/**
 * Validates, registers via `FontFace`, and persists an uploaded `.ttf`, `.otf`,
 * or `.woff2` font file into IndexedDB ("My Fonts").
 */
export async function saveCustomFont(file: File): Promise<CustomFontRecord> {
  const format = detectFontFormat(file.name);
  if (!format) {
    throw new Error('Unsupported font format. Please upload a .ttf, .otf, or .woff2 file.');
  }
  if (file.size > 30 * 1024 * 1024) {
    throw new Error('Font file exceeds 30 MB limit.');
  }

  const data = await file.arrayBuffer();
  if (data.byteLength < 64) {
    throw new Error('Font file appears empty or corrupted.');
  }

  const family = cleanFontNameFromFile(file.name);
  const id = `custom-${family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
  const cssFamily = `"${family}", system-ui, -apple-system, sans-serif`;

  const stored: StoredCustomFontRecord = {
    id,
    family,
    fileName: file.name,
    format,
    cssFamily,
    bytes: data.byteLength,
    addedAt: Date.now(),
    data,
  };

  // Validate that the browser can parse and load this font before saving
  const ok = await registerCustomFontFace(stored);
  if (!ok) {
    throw new Error(`Could not load font "${file.name}". Ensure it is a valid ${format.toUpperCase()} file.`);
  }

  const db = await openCustomFontsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CUSTOM_FONTS_STORE, 'readwrite');
    tx.objectStore(CUSTOM_FONTS_STORE).put(stored);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store custom font'));
  });

  const meta = stripData(stored);
  cachedCustomFonts = [
    meta,
    ...(cachedCustomFonts ?? []).filter((r) => r.id !== meta.id),
  ];
  notifyCustomFontsChanged();
  return meta;
}

export async function deleteCustomFont(id: string): Promise<void> {
  const db = await openCustomFontsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CUSTOM_FONTS_STORE, 'readwrite');
    tx.objectStore(CUSTOM_FONTS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete custom font'));
  });
  loadedCustomFontIds.delete(id);
  cachedCustomFonts = (cachedCustomFonts ?? []).filter((r) => r.id !== id);
  notifyCustomFontsChanged();
}
