/**
 * Shared 2-tier Open-Source Photo Library data layer for Gleedwave Studio.
 *
 * Tier 1 (Source A): Fast R2 Starter Pack (`photos-manifest.json`) with a
 *   100% offline-safe bundled fallback catalog across 8 curated categories.
 * Tier 2 (Source B): Keyless Openverse API live search (CC0, PDM, CC BY, CC BY-SA)
 *   with AbortController support, in-memory + sessionStorage caching, and
 *   graceful rate-limit/offline handling.
 *
 * COOP/COEP Safety:
 *   All image fetches use CORS (`mode: 'cors'` / `crossOrigin = 'anonymous'`).
 *   For Openverse results, full-resolution pixel downloads use Openverse's own
 *   CORS-enabled `/thumb/?full_size=true` endpoint (`Access-Control-Allow-Origin: *`)
 *   so Canvas2D, WebGL2 (/photo, /stage, /cut), Excalidraw (/board), and PNG/ZIP
 *   exports never hit tainted-canvas or CORP/COEP errors.
 */

export const STOCK_PHOTO_CATEGORIES = [
  'Portraits',
  'Products',
  'Landscapes',
  'Textures & Backgrounds',
  'Urban/Street',
  'Minimal Studio',
  'Abstract',
  'Devices/Desk',
] as const;

export type StockPhotoCategory = (typeof STOCK_PHOTO_CATEGORIES)[number];

export type StockPhotoOrientation = 'all' | 'landscape' | 'portrait' | 'square';

export type StockPhotoLicense = 'cc0' | 'pdm' | 'by' | 'by-sa';

export interface StockPhoto {
  id: string;
  title: string;
  thumbUrl: string;
  fullUrl: string;
  width: number;
  height: number;
  license: StockPhotoLicense;
  creator: string;
  sourceUrl: string;
  attribution: string;
  category?: StockPhotoCategory;
  source: 'starter-pack' | 'openverse';
  /** CORS-safe full-resolution URL (e.g. Openverse `/thumb/?full_size=true`) */
  corsFullUrl?: string;
}

export interface StarterPackResult {
  photos: StockPhoto[];
  fromFallback: boolean;
  manifestUrl: string;
}

export interface OpenverseSearchParams {
  query: string;
  page?: number;
  pageSize?: number;
  cc0Only?: boolean;
  signal?: AbortSignal;
}

export interface OpenverseSearchResult {
  items: StockPhoto[];
  totalCount: number;
  page: number;
  pageCount: number;
  cached: boolean;
  rateLimited: boolean;
  offline: boolean;
  error?: string;
}

export const STOCK_PHOTO_DRAG_MIME = 'application/x-gleedwave-stock-photo';

const TEMPLATES_BASE_URL =
  (import.meta.env.VITE_TEMPLATES_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '') || '/dist-templates';

export const PHOTOS_MANIFEST_URL =
  (import.meta.env.VITE_PHOTOS_MANIFEST_URL as string | undefined)?.trim() ||
  `${TEMPLATES_BASE_URL}/photos/photos-manifest.json`;

const RECENT_STORAGE_KEY = 'gleedwave.stockPhotos.recent.v1';
const OPENVERSE_CACHE_KEY = 'gleedwave.stockPhotos.openverseCache.v1';
const OPENVERSE_CACHE_TTL_MS = 30 * 60 * 1000;
const OPENVERSE_CACHE_MAX_ENTRIES = 24;
const MAX_RECENT_PHOTOS = 30;

// ============================================================
// License, Orientation & Formatting Helpers
// ============================================================

export function normalizeLicense(raw: unknown): StockPhotoLicense {
  const s = String(raw ?? 'cc0').trim().toLowerCase();
  if (s === 'pdm' || s === 'public-domain' || s === 'publicdomain') return 'pdm';
  if (s === 'by-sa' || s === 'cc-by-sa' || s === 'cc by-sa') return 'by-sa';
  if (s === 'by' || s === 'cc-by' || s === 'cc by') return 'by';
  return 'cc0';
}

export function isCc0OrPublicDomain(license: StockPhotoLicense): boolean {
  return license === 'cc0' || license === 'pdm';
}

export function isAttributionRequired(license: StockPhotoLicense): boolean {
  return license === 'by' || license === 'by-sa';
}

export function getLicenseBadgeLabel(license: StockPhotoLicense): string {
  switch (license) {
    case 'pdm':
      return 'PDM';
    case 'by':
      return 'CC BY';
    case 'by-sa':
      return 'CC BY-SA';
    default:
      return 'CC0';
  }
}

export function getPhotoOrientation(
  width: number,
  height: number,
): Exclude<StockPhotoOrientation, 'all'> {
  const w = Math.max(1, width || 1);
  const h = Math.max(1, height || 1);
  const ratio = w / h;
  if (Math.abs(ratio - 1) <= 0.12) return 'square';
  return ratio > 1 ? 'landscape' : 'portrait';
}

export function matchesOrientation(
  photo: Pick<StockPhoto, 'width' | 'height'>,
  orientation: StockPhotoOrientation,
): boolean {
  if (orientation === 'all') return true;
  return getPhotoOrientation(photo.width, photo.height) === orientation;
}

export function formatAttributionText(photo: StockPhoto): string {
  if (photo.attribution && photo.attribution.trim()) {
    return photo.attribution.trim();
  }
  const licLabel = getLicenseBadgeLabel(photo.license);
  const title = photo.title || 'Untitled Photo';
  const creator = photo.creator || 'Unknown creator';
  const sourcePart = photo.sourceUrl ? ` (${photo.sourceUrl})` : '';
  return `"${title}" by ${creator} — licensed under ${licLabel}${sourcePart}`;
}

export function slugifyPhotoTitle(title: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'stock-photo'
  );
}

// ============================================================
// Global Attribution Toast Event Bus (for CC BY / CC BY-SA)
// ============================================================

type AttributionListener = (photo: StockPhoto) => void;
const attributionListeners = new Set<AttributionListener>();

export function subscribeStockPhotoAttribution(
  listener: AttributionListener,
): () => void {
  attributionListeners.add(listener);
  return () => {
    attributionListeners.delete(listener);
  };
}

export function notifyStockPhotoInserted(photo: StockPhoto): void {
  recordRecentStockPhoto(photo);
  if (isAttributionRequired(photo.license)) {
    for (const listener of attributionListeners) {
      try {
        listener(photo);
      } catch {
        // Ignore subscriber errors
      }
    }
  }
}

// ============================================================
// Recent Photos (localStorage)
// ============================================================

export function getRecentStockPhotos(): StockPhoto[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is StockPhoto => Boolean(item && typeof item === 'object' && 'id' in item))
      .slice(0, MAX_RECENT_PHOTOS);
  } catch {
    return [];
  }
}

export function recordRecentStockPhoto(photo: StockPhoto): StockPhoto[] {
  if (typeof window === 'undefined') return [];
  const current = getRecentStockPhotos();
  const next = [photo, ...current.filter((p) => p.id !== photo.id)].slice(
    0,
    MAX_RECENT_PHOTOS,
  );
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function clearRecentStockPhotos(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

// ============================================================
// Bundled Offline Fallback Catalog (16 curated CC0/PDM items)
// ============================================================

function makeFallbackSvgDataUrl(
  w: number,
  h: number,
  c1: string,
  c2: string,
  c3: string,
  motif: 'portrait' | 'product' | 'landscape' | 'texture' | 'urban' | 'minimal' | 'abstract' | 'desk',
): string {
  const vbW = 800;
  const vbH = Math.max(400, Math.round((800 * h) / Math.max(1, w)));
  let shapes = '';

  if (motif === 'landscape') {
    shapes = `
      <circle cx="${Math.round(vbW * 0.72)}" cy="${Math.round(vbH * 0.3)}" r="${Math.round(vbW * 0.14)}" fill="${c3}" opacity="0.45"/>
      <path d="M0 ${Math.round(vbH * 0.64)} Q${Math.round(vbW * 0.25)} ${Math.round(vbH * 0.48)} ${Math.round(vbW * 0.52)} ${Math.round(vbH * 0.6)} T${vbW} ${Math.round(vbH * 0.55)} L${vbW} ${vbH} L0 ${vbH} Z" fill="${c2}" opacity="0.8"/>
      <path d="M0 ${Math.round(vbH * 0.76)} Q${Math.round(vbW * 0.35)} ${Math.round(vbH * 0.64)} ${Math.round(vbW * 0.68)} ${Math.round(vbH * 0.74)} T${vbW} ${Math.round(vbH * 0.7)} L${vbW} ${vbH} L0 ${vbH} Z" fill="${c1}" opacity="0.92"/>
    `;
  } else if (motif === 'portrait') {
    shapes = `
      <circle cx="${Math.round(vbW * 0.5)}" cy="${Math.round(vbH * 0.38)}" r="${Math.round(vbW * 0.28)}" fill="${c3}" opacity="0.28"/>
      <circle cx="${Math.round(vbW * 0.5)}" cy="${Math.round(vbH * 0.36)}" r="${Math.round(vbW * 0.13)}" fill="${c1}" opacity="0.86"/>
      <ellipse cx="${Math.round(vbW * 0.5)}" cy="${Math.round(vbH * 0.88)}" rx="${Math.round(vbW * 0.34)}" ry="${Math.round(vbH * 0.32)}" fill="${c1}" opacity="0.9"/>
    `;
  } else if (motif === 'product') {
    shapes = `
      <rect x="0" y="${Math.round(vbH * 0.68)}" width="${vbW}" height="${Math.round(vbH * 0.32)}" fill="${c2}" opacity="0.5"/>
      <rect x="${Math.round(vbW * 0.32)}" y="${Math.round(vbH * 0.56)}" width="${Math.round(vbW * 0.36)}" height="${Math.round(vbH * 0.26)}" rx="18" fill="${c3}" opacity="0.88"/>
      <ellipse cx="${Math.round(vbW * 0.5)}" cy="${Math.round(vbH * 0.56)}" rx="${Math.round(vbW * 0.18)}" ry="${Math.round(vbH * 0.04)}" fill="#ffffff" opacity="0.65"/>
    `;
  } else if (motif === 'urban') {
    shapes = `
      <rect x="48" y="${Math.round(vbH * 0.35)}" width="110" height="${vbH}" fill="${c1}" opacity="0.85"/>
      <rect x="190" y="${Math.round(vbH * 0.22)}" width="130" height="${vbH}" fill="${c1}" opacity="0.9"/>
      <rect x="360" y="${Math.round(vbH * 0.42)}" width="120" height="${vbH}" fill="${c1}" opacity="0.82"/>
      <rect x="520" y="${Math.round(vbH * 0.28)}" width="140" height="${vbH}" fill="${c1}" opacity="0.88"/>
      <circle cx="240" cy="${Math.round(vbH * 0.68)}" r="46" fill="${c3}" opacity="0.32"/>
      <circle cx="590" cy="${Math.round(vbH * 0.72)}" r="58" fill="${c2}" opacity="0.34"/>
    `;
  } else if (motif === 'minimal') {
    shapes = `
      <rect x="${Math.round(vbW * 0.26)}" y="${Math.round(vbH * 0.18)}" width="${Math.round(vbW * 0.48)}" height="${Math.round(vbH * 0.68)}" rx="${Math.round(vbW * 0.24)}" fill="${c2}" opacity="0.55"/>
      <rect x="${Math.round(vbW * 0.31)}" y="${Math.round(vbH * 0.23)}" width="${Math.round(vbW * 0.38)}" height="${Math.round(vbH * 0.63)}" rx="${Math.round(vbW * 0.19)}" fill="${c1}" opacity="0.72"/>
      <polygon points="0,${Math.round(vbH * 0.62)} ${vbW},${Math.round(vbH * 0.32)} ${vbW},${vbH} 0,${vbH}" fill="${c3}" opacity="0.22"/>
    `;
  } else if (motif === 'desk') {
    shapes = `
      <rect x="0" y="${Math.round(vbH * 0.72)}" width="${vbW}" height="${Math.round(vbH * 0.28)}" fill="${c2}" opacity="0.75"/>
      <rect x="${Math.round(vbW * 0.24)}" y="${Math.round(vbH * 0.18)}" width="${Math.round(vbW * 0.52)}" height="${Math.round(vbH * 0.44)}" rx="18" fill="${c1}" opacity="0.92"/>
      <rect x="${Math.round(vbW * 0.27)}" y="${Math.round(vbH * 0.22)}" width="${Math.round(vbW * 0.46)}" height="${Math.round(vbH * 0.36)}" rx="10" fill="${c3}" opacity="0.36"/>
      <rect x="${Math.round(vbW * 0.46)}" y="${Math.round(vbH * 0.62)}" width="${Math.round(vbW * 0.08)}" height="${Math.round(vbH * 0.12)}" fill="${c2}" opacity="0.9"/>
    `;
  } else if (motif === 'texture') {
    shapes = `
      <circle cx="${Math.round(vbW * 0.24)}" cy="${Math.round(vbH * 0.3)}" r="220" fill="${c3}" opacity="0.22"/>
      <circle cx="${Math.round(vbW * 0.78)}" cy="${Math.round(vbH * 0.72)}" r="260" fill="${c1}" opacity="0.2"/>
      <line x1="0" y1="${Math.round(vbH * 0.33)}" x2="${vbW}" y2="${Math.round(vbH * 0.33)}" stroke="${c3}" stroke-opacity="0.18" stroke-width="2"/>
      <line x1="0" y1="${Math.round(vbH * 0.66)}" x2="${vbW}" y2="${Math.round(vbH * 0.66)}" stroke="${c3}" stroke-opacity="0.18" stroke-width="2"/>
    `;
  } else {
    shapes = `
      <circle cx="${Math.round(vbW * 0.26)}" cy="${Math.round(vbH * 0.32)}" r="${Math.round(vbW * 0.28)}" fill="${c2}" opacity="0.55"/>
      <circle cx="${Math.round(vbW * 0.72)}" cy="${Math.round(vbH * 0.62)}" r="${Math.round(vbW * 0.3)}" fill="${c3}" opacity="0.48"/>
      <circle cx="${Math.round(vbW * 0.52)}" cy="${Math.round(vbH * 0.24)}" r="${Math.round(vbW * 0.2)}" fill="${c3}" opacity="0.34"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="55%" stop-color="${c2}"/><stop offset="100%" stop-color="${c3}"/></linearGradient></defs><rect width="${vbW}" height="${vbH}" fill="url(#g)"/>${shapes}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const FALLBACK_SPECS: Array<{
  id: string;
  title: string;
  category: StockPhotoCategory;
  width: number;
  height: number;
  license: StockPhotoLicense;
  c1: string;
  c2: string;
  c3: string;
  motif: 'portrait' | 'product' | 'landscape' | 'texture' | 'urban' | 'minimal' | 'abstract' | 'desk';
}> = [
  { id: 'sp-portrait-golden', title: 'Golden Rim Studio Portrait', category: 'Portraits', width: 1200, height: 1500, license: 'cc0', c1: '#1c1622', c2: '#70362a', c3: '#f4b266', motif: 'portrait' },
  { id: 'sp-portrait-noir', title: 'Editorial Monochrome Silhouette', category: 'Portraits', width: 1200, height: 1200, license: 'pdm', c1: '#0e121a', c2: '#343e4e', c3: '#dae2ec', motif: 'portrait' },
  { id: 'sp-product-pedestal', title: 'Minimal Ceramic Pedestal Stage', category: 'Products', width: 1440, height: 960, license: 'cc0', c1: '#eeeae2', c2: '#cec6bc', c3: '#fffaf4', motif: 'product' },
  { id: 'sp-product-cobalt', title: 'Cobalt Glass Product Plinth', category: 'Products', width: 1200, height: 1200, license: 'cc0', c1: '#0c1834', c2: '#2563eb', c3: '#93c5fd', motif: 'product' },
  { id: 'sp-landscape-alpine', title: 'Alpine Dawn Ridge', category: 'Landscapes', width: 1600, height: 1000, license: 'cc0', c1: '#0f1730', c2: '#445c8a', c3: '#fbb67a', motif: 'landscape' },
  { id: 'sp-landscape-coast', title: 'Misty Pacific Horizon', category: 'Landscapes', width: 1600, height: 1066, license: 'pdm', c1: '#123444', c2: '#388698', c3: '#def0f4', motif: 'landscape' },
  { id: 'sp-texture-linen', title: 'Warm Archival Paper Grain', category: 'Textures & Backgrounds', width: 1440, height: 1080, license: 'cc0', c1: '#f4eee4', c2: '#e1d6c6', c3: '#c2b39e', motif: 'texture' },
  { id: 'sp-texture-slate', title: 'Brushed Graphite Slate', category: 'Textures & Backgrounds', width: 1440, height: 1440, license: 'cc0', c1: '#161a22', c2: '#2c3442', c3: '#566276', motif: 'texture' },
  { id: 'sp-urban-neon', title: 'Rainy Dusk Neon Reflection', category: 'Urban/Street', width: 1600, height: 1066, license: 'cc0', c1: '#0a0e1c', c2: '#be2676', c3: '#38bdf8', motif: 'urban' },
  { id: 'sp-urban-brutalist', title: 'Sunlit Concrete Facade', category: 'Urban/Street', width: 1200, height: 1500, license: 'pdm', c1: '#242a34', c2: '#78808a', c3: '#ebe0ce', motif: 'urban' },
  { id: 'sp-minimal-arch', title: 'Plaster Arch Shadow Study', category: 'Minimal Studio', width: 1200, height: 1500, license: 'cc0', c1: '#f2ece4', c2: '#d4c6b6', c3: '#8a7a6c', motif: 'minimal' },
  { id: 'sp-minimal-cyclorama', title: 'Soft Daylight Cyclorama', category: 'Minimal Studio', width: 1600, height: 1066, license: 'cc0', c1: '#e8eef6', c2: '#f8fafc', c3: '#cbd5e1', motif: 'minimal' },
  { id: 'sp-abstract-prism', title: 'Refracted Prism Aurora', category: 'Abstract', width: 1440, height: 960, license: 'cc0', c1: '#0f172a', c2: '#6366f1', c3: '#2dd4bf', motif: 'abstract' },
  { id: 'sp-abstract-silk', title: 'Liquid Amber Silk Waves', category: 'Abstract', width: 1200, height: 1200, license: 'cc0', c1: '#2a0e18', c2: '#d97706', c3: '#fde047', motif: 'abstract' },
  { id: 'sp-desk-workspace', title: 'Clean Aluminum Desk Setup', category: 'Devices/Desk', width: 1600, height: 1066, license: 'cc0', c1: '#e2e8f0', c2: '#94a3b8', c3: '#1e293b', motif: 'desk' },
  { id: 'sp-desk-night', title: 'Midnight Creative Workstation', category: 'Devices/Desk', width: 1440, height: 960, license: 'cc0', c1: '#0c101c', c2: '#1e3a8a', c3: '#38bdf8', motif: 'desk' },
];

export const BUNDLED_STARTER_PACK: StockPhoto[] = FALLBACK_SPECS.map((spec) => {
  const dataUrl = makeFallbackSvgDataUrl(
    spec.width,
    spec.height,
    spec.c1,
    spec.c2,
    spec.c3,
    spec.motif,
  );
  return {
    id: spec.id,
    title: spec.title,
    thumbUrl: dataUrl,
    fullUrl: dataUrl,
    width: spec.width,
    height: spec.height,
    license: spec.license,
    creator: 'Gleedwave Starter Pack',
    sourceUrl: 'https://studio.gleedwave.ai',
    attribution: `"${spec.title}" — CC0 / Public Domain Starter Pack`,
    category: spec.category,
    source: 'starter-pack',
  };
});

// ============================================================
// Source A: R2 Starter Pack Loader (`photos-manifest.json`)
// ============================================================

let starterPackCache: StarterPackResult | null = null;
let starterPackPromise: Promise<StarterPackResult> | null = null;

function resolveManifestAssetUrl(rawUrl: string, manifestUrl: string): string {
  const trimmed = rawUrl.trim();
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  const clean = trimmed.replace(/^\/+/, '');
  // If manifestUrl is e.g. https://templates.gleedwave.ai/photos/photos-manifest.json
  // and clean starts with "photos/", anchor to the parent of "/photos/".
  const photosIdx = manifestUrl.lastIndexOf('/photos/');
  if (photosIdx >= 0 && clean.startsWith('photos/')) {
    return `${manifestUrl.slice(0, photosIdx)}/${clean}`;
  }
  const dirEnd = manifestUrl.lastIndexOf('/');
  const baseDir = dirEnd >= 0 ? manifestUrl.slice(0, dirEnd) : TEMPLATES_BASE_URL;
  return `${baseDir}/${clean}`;
}

function normalizeCategory(raw: unknown): StockPhotoCategory {
  const val = String(raw ?? '').trim();
  if ((STOCK_PHOTO_CATEGORIES as readonly string[]).includes(val)) {
    return val as StockPhotoCategory;
  }
  const lower = val.toLowerCase();
  if (lower.includes('portrait') || lower.includes('people')) return 'Portraits';
  if (lower.includes('product')) return 'Products';
  if (lower.includes('landscape') || lower.includes('nature')) return 'Landscapes';
  if (lower.includes('texture') || lower.includes('background')) return 'Textures & Backgrounds';
  if (lower.includes('urban') || lower.includes('street') || lower.includes('city')) return 'Urban/Street';
  if (lower.includes('minimal') || lower.includes('studio')) return 'Minimal Studio';
  if (lower.includes('device') || lower.includes('desk') || lower.includes('workspace')) return 'Devices/Desk';
  return 'Abstract';
}

function normalizeManifestEntry(raw: Record<string, unknown>, manifestUrl: string): StockPhoto | null {
  const id = String(raw.id ?? '').trim();
  const thumbRaw = String(raw.thumbUrl ?? raw.thumb_url ?? raw.thumb ?? '').trim();
  const fullRaw = String(raw.fullUrl ?? raw.full_url ?? raw.url ?? thumbRaw).trim();
  if (!id || !thumbRaw) return null;

  const title = String(raw.title ?? id.replace(/[-_]+/g, ' ')).trim() || 'Starter Photo';
  const license = normalizeLicense(raw.license);
  const creator = String(raw.creator ?? 'Gleedwave Starter Pack').trim() || 'Gleedwave Starter Pack';
  const sourceUrl = String(raw.sourceUrl ?? raw.source_url ?? 'https://studio.gleedwave.ai').trim();
  const attribution =
    String(raw.attribution ?? '').trim() ||
    `"${title}" by ${creator} (${getLicenseBadgeLabel(license)})`;

  return {
    id,
    title,
    thumbUrl: resolveManifestAssetUrl(thumbRaw, manifestUrl),
    fullUrl: resolveManifestAssetUrl(fullRaw, manifestUrl),
    width: Math.max(1, Number(raw.width) || 1200),
    height: Math.max(1, Number(raw.height) || 800),
    license,
    creator,
    sourceUrl,
    attribution,
    category: normalizeCategory(raw.category),
    source: 'starter-pack',
  };
}

export async function loadStarterPack(): Promise<StarterPackResult> {
  if (starterPackCache) return starterPackCache;
  if (starterPackPromise) return starterPackPromise;

  starterPackPromise = (async (): Promise<StarterPackResult> => {
    try {
      const res = await fetch(PHOTOS_MANIFEST_URL, {
        mode: 'cors',
        cache: 'default',
      });
      if (!res.ok) {
        throw new Error(`Manifest HTTP ${res.status}`);
      }
      const data = (await res.json()) as unknown;
      const list = Array.isArray(data)
        ? data
        : data && typeof data === 'object' && Array.isArray((data as { photos?: unknown[] }).photos)
          ? (data as { photos: unknown[] }).photos
          : [];

      const normalized = list
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => normalizeManifestEntry(item, PHOTOS_MANIFEST_URL))
        .filter((item): item is StockPhoto => item !== null);

      if (normalized.length > 0) {
        const result: StarterPackResult = {
          photos: normalized,
          fromFallback: false,
          manifestUrl: PHOTOS_MANIFEST_URL,
        };
        starterPackCache = result;
        return result;
      }
    } catch {
      // Fall through cleanly to offline bundled catalog
    }

    const fallbackResult: StarterPackResult = {
      photos: BUNDLED_STARTER_PACK,
      fromFallback: true,
      manifestUrl: PHOTOS_MANIFEST_URL,
    };
    starterPackCache = fallbackResult;
    return fallbackResult;
  })();

  try {
    return await starterPackPromise;
  } finally {
    starterPackPromise = null;
  }
}

// ============================================================
// Source B: Live Search via Keyless Openverse API
// ============================================================

interface CachedOpenversePayload {
  timestamp: number;
  items: StockPhoto[];
  totalCount: number;
  pageCount: number;
}

const memoryOpenverseCache = new Map<string, CachedOpenversePayload>();

function readSessionCache(): Record<string, CachedOpenversePayload> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(OPENVERSE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, CachedOpenversePayload>)
      : {};
  } catch {
    return {};
  }
}

function writeSessionCache(cache: Record<string, CachedOpenversePayload>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(cache)
      .sort((a, b) => b[1].timestamp - a[1].timestamp)
      .slice(0, OPENVERSE_CACHE_MAX_ENTRIES);
    window.sessionStorage.setItem(
      OPENVERSE_CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function getCachedOpenverse(key: string): CachedOpenversePayload | null {
  const now = Date.now();
  const mem = memoryOpenverseCache.get(key);
  if (mem && now - mem.timestamp < OPENVERSE_CACHE_TTL_MS) {
    return mem;
  }
  const session = readSessionCache();
  const entry = session[key];
  if (entry && now - entry.timestamp < OPENVERSE_CACHE_TTL_MS) {
    memoryOpenverseCache.set(key, entry);
    return entry;
  }
  return null;
}

function setCachedOpenverse(key: string, payload: CachedOpenversePayload): void {
  memoryOpenverseCache.set(key, payload);
  const session = readSessionCache();
  session[key] = payload;
  writeSessionCache(session);
}

function appendQueryParam(url: string, key: string, value: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

function normalizeOpenverseItem(raw: Record<string, unknown>): StockPhoto | null {
  const id = String(raw.id ?? '').trim();
  const thumbUrl = String(raw.thumbnail ?? '').trim();
  const fullUrl = String(raw.url ?? thumbUrl).trim();
  if (!id || (!thumbUrl && !fullUrl)) return null;

  const title =
    String(raw.title ?? '')
      .replace(/\s+/g, ' ')
      .trim() || 'Openverse Photo';
  const license = normalizeLicense(raw.license);
  const creator = String(raw.creator ?? '').trim() || 'Unknown creator';
  const sourceUrl =
    String(raw.foreign_landing_url ?? raw.detail_url ?? fullUrl).trim();
  const attribution =
    String(raw.attribution ?? '').trim() ||
    `"${title}" by ${creator} (${getLicenseBadgeLabel(license)})`;

  const resolvedThumb = thumbUrl || fullUrl;
  const corsFullUrl = resolvedThumb.startsWith('https://api.openverse.org/')
    ? appendQueryParam(resolvedThumb, 'full_size', 'true')
    : undefined;

  return {
    id: `ov-${id}`,
    title,
    thumbUrl: resolvedThumb,
    fullUrl,
    width: Math.max(1, Number(raw.width) || 1200),
    height: Math.max(1, Number(raw.height) || 800),
    license,
    creator,
    sourceUrl,
    attribution,
    source: 'openverse',
    corsFullUrl,
  };
}

export async function searchOpenversePhotos({
  query,
  page = 1,
  pageSize = 20,
  cc0Only = false,
  signal,
}: OpenverseSearchParams): Promise<OpenverseSearchResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      items: [],
      totalCount: 0,
      page: 1,
      pageCount: 0,
      cached: false,
      rateLimited: false,
      offline: false,
    };
  }

  // Openverse anonymous API enforces page_size <= 20 (larger values return HTTP 401).
  const safePageSize = Math.max(1, Math.min(20, Math.round(pageSize)));
  const licenseParam = cc0Only ? 'cc0,pdm' : 'cc0,pdm,by,by-sa';
  const cacheKey = `${trimmed.toLowerCase()}::${licenseParam}::${page}::${safePageSize}`;
  const cached = getCachedOpenverse(cacheKey);
  if (cached) {
    return {
      items: cached.items,
      totalCount: cached.totalCount,
      page,
      pageCount: cached.pageCount,
      cached: true,
      rateLimited: false,
      offline: false,
    };
  }

  // If user toggled CC0-only ON and we already have the full commercial query cached,
  // filter locally first to preserve anonymous Openverse rate limits!
  if (cc0Only) {
    const broadKey = `${trimmed.toLowerCase()}::cc0,pdm,by,by-sa::${page}::${safePageSize}`;
    const broadCached = getCachedOpenverse(broadKey);
    if (broadCached) {
      const filtered = broadCached.items.filter((item) => isCc0OrPublicDomain(item.license));
      if (filtered.length > 0) {
        return {
          items: filtered,
          totalCount: filtered.length,
          page,
          pageCount: broadCached.pageCount,
          cached: true,
          rateLimited: false,
          offline: false,
        };
      }
    }
  }

  const endpoint = new URL('https://api.openverse.org/v1/images/');
  endpoint.searchParams.set('q', trimmed);
  endpoint.searchParams.set('license', licenseParam);
  endpoint.searchParams.set('page_size', String(safePageSize));
  endpoint.searchParams.set('page', String(page));

  try {
    const res = await fetch(endpoint.toString(), {
      method: 'GET',
      mode: 'cors',
      headers: {
        Accept: 'application/json',
      },
      signal,
    });

    if (res.status === 429) {
      return {
        items: [],
        totalCount: 0,
        page,
        pageCount: 0,
        cached: false,
        rateLimited: true,
        offline: false,
        error:
          'Openverse anonymous search limit reached for now. You can keep browsing the curated R2 Starter Pack with zero limits.',
      };
    }

    if (!res.ok) {
      return {
        items: [],
        totalCount: 0,
        page,
        pageCount: 0,
        cached: false,
        rateLimited: false,
        offline: false,
        error: `Openverse returned status ${res.status}. Try again shortly or browse the Starter Pack.`,
      };
    }

    const json = (await res.json()) as {
      results?: unknown[];
      result_count?: number;
      page_count?: number;
    };

    const items = (Array.isArray(json.results) ? json.results : [])
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map(normalizeOpenverseItem)
      .filter((r): r is StockPhoto => r !== null);

    const totalCount = Math.max(items.length, Number(json.result_count) || 0);
    const pageCount = Math.max(1, Number(json.page_count) || 1);

    setCachedOpenverse(cacheKey, {
      timestamp: Date.now(),
      items,
      totalCount,
      pageCount,
    });

    return {
      items,
      totalCount,
      page,
      pageCount,
      cached: false,
      rateLimited: false,
      offline: false,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      items: [],
      totalCount: 0,
      page,
      pageCount: 0,
      cached: false,
      rateLimited: false,
      offline: true,
      error:
        'Unable to reach Openverse right now (offline or blocked). The Starter Pack remains available offline.',
    };
  }
}

// ============================================================
// CORS & COEP-Safe Image Fetching / Rasterization Helpers
// ============================================================

function loadImageAnonymous(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to decode image: ${url}`));
    img.src = url;
  });
}

async function rasterizeSvgDataUrlToPngBlob(
  dataUrl: string,
  targetW: number,
  targetH: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await loadImageAnonymous(dataUrl);
  const w = Math.max(64, Math.min(2048, targetW || img.naturalWidth || 1200));
  const h = Math.max(64, Math.min(2048, targetH || img.naturalHeight || 800));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to rasterize SVG'))),
      'image/png',
    );
  });
  return { blob, width: w, height: h };
}

function measureBlobDimensions(
  blob: Blob,
  fallbackW: number,
  fallbackH: number,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || fallbackW || 1200;
      const h = img.naturalHeight || fallbackH || 800;
      URL.revokeObjectURL(url);
      resolve({ width: w, height: h });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: fallbackW || 1200, height: fallbackH || 800 });
    };
    img.src = url;
  });
}

function inferExtensionFromMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  return 'jpg';
}

/**
 * Downloads the selected photo as a clean, same-origin-usable Blob without
 * triggering CORS/CORP/COEP console errors or canvas tainting.
 */
export async function fetchStockPhotoAsBlob(photo: StockPhoto): Promise<{
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
}> {
  // Handle inline SVG fallback data URLs by rasterizing to crisp PNG
  if (photo.fullUrl.startsWith('data:image/svg+xml')) {
    const { blob, width, height } = await rasterizeSvgDataUrlToPngBlob(
      photo.fullUrl,
      photo.width,
      photo.height,
    );
    return { blob, mimeType: 'image/png', width, height };
  }

  // Build ordered candidate list that strictly prioritizes CORS-enabled origins
  // (e.g. Openverse `/thumb/?full_size=true` returns Access-Control-Allow-Origin: *,
  // whereas upstream hosts like staticflickr.com frequently block CORS or 429).
  const candidates: string[] = [];
  if (photo.source === 'openverse') {
    if (photo.corsFullUrl) candidates.push(photo.corsFullUrl);
    if (photo.thumbUrl && !candidates.includes(photo.thumbUrl)) {
      candidates.push(photo.thumbUrl);
    }
    if (photo.fullUrl && !candidates.includes(photo.fullUrl)) {
      candidates.push(photo.fullUrl);
    }
  } else {
    if (photo.fullUrl) candidates.push(photo.fullUrl);
    if (photo.thumbUrl && !candidates.includes(photo.thumbUrl)) {
      candidates.push(photo.thumbUrl);
    }
  }

  let lastError: Error | null = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status} for ${url}`);
        continue;
      }
      const rawBlob = await res.blob();
      if (!rawBlob.size) {
        lastError = new Error('Empty image payload');
        continue;
      }
      const mimeType =
        rawBlob.type && rawBlob.type.startsWith('image/')
          ? rawBlob.type
          : 'image/jpeg';
      const blob =
        rawBlob.type === mimeType
          ? rawBlob
          : new Blob([rawBlob], { type: mimeType });
      const { width, height } = await measureBlobDimensions(
        blob,
        photo.width,
        photo.height,
      );
      return { blob, mimeType, width, height };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Image fetch failed');
    }
  }

  throw lastError ?? new Error('Unable to load selected photo.');
}

export async function fetchStockPhotoAsFile(photo: StockPhoto): Promise<File> {
  const { blob, mimeType } = await fetchStockPhotoAsBlob(photo);
  const ext = inferExtensionFromMime(mimeType);
  const filename = `${slugifyPhotoTitle(photo.title)}.${ext}`;
  return new File([blob], filename, { type: mimeType });
}

export async function fetchStockPhotoAsDataUrl(photo: StockPhoto): Promise<{
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
}> {
  const { blob, mimeType, width, height } = await fetchStockPhotoAsBlob(photo);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to encode photo data URL'));
    reader.readAsDataURL(blob);
  });
  return { dataUrl, mimeType, width, height };
}
