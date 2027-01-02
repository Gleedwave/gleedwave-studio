import {
  createId,
  normalizeCanvasDocument,
  type CanvasDocument,
} from './types';
import { createInitialCanvasDocument } from './templates';
import {
  getStarterLogoTemplateDocument,
  STARTER_LOGO_CATALOG_ENTRIES,
} from './logoStarterTemplates';
import { preloadFontsForCanvasLayers } from '../../utils/fontLibrary';
import { hydratePageLogoMarks } from '../../utils/logoMarksLibrary';

/**
 * Single configurable base URL for the Cloudflare R2 template catalog.
 * Defaults to the public R2 custom domain `https://templates.gleedwave.ai`.
 * Set `VITE_TEMPLATES_BASE_URL` to point at a local mirror or staging CDN.
 *
 * Expected R2 bucket layout:
 *   - templates-index.json  (merged manifest of 1,000+ unique templates; max-age=60)
 *   - items/{id}.json       (full schemaVersion 2 CanvasDocument; immutable)
 *   - thumbs/{id}.svg|jpg|webp (lightweight lazy-loaded cover thumbnails; immutable)
 *   - assets/...            (shared template art/photos/icons; immutable)
 */
const DEFAULT_PUBLIC_R2_BASE = 'https://templates.gleedwave.ai';

export const TEMPLATES_BASE_URL =
  (import.meta.env.VITE_TEMPLATES_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '') || DEFAULT_PUBLIC_R2_BASE;

export const CORE_TEMPLATE_CATEGORIES = [
  'Logos',
  'Flyers & Signs',
  'Collages',
  'Instagram Post',
  'Instagram/TikTok Story',
  'YouTube Thumbnail',
  'Presentation Slide',
  'Flyer / Poster',
  'Business Card',
  'Resume / CV',
  'Invitation / Event Card',
  'Infographic',
  'Banner / Header',
  'Quote Card',
  'Product Promo',
] as const;

export type TemplateCatalogCategory = string;

export type TemplateMediaType = 'static' | 'video';
export type TemplateTier = 'free' | 'pro';

export interface TemplateCatalogEntry {
  id: string;
  title: string;
  category: TemplateCatalogCategory;
  legacyCategory?: string;
  tags: string[];
  tier: TemplateTier;
  aspectRatio: string;
  aspect_ratio: string;
  jsonUrl: string;
  thumbUrl: string;
  thumb_url: string;
  license?: string;
  type: TemplateMediaType;
  width: number;
  height: number;
  source: string;
  file?: string;
  thumb?: string;
  video_url?: string;
  duration_sec?: number;
  accent?: string;
  bg?: string;
  bgEnd?: string;
  ink?: string;
  headline?: string;
  swatches?: string[];
  pageCount?: number;
  quickFillFamily?: 'logo' | 'flyer' | 'collage';
}

export function resolveTemplateAssetUrl(relOrAbsolute?: string): string | undefined {
  if (!relOrAbsolute) return undefined;
  if (relOrAbsolute.startsWith('/dist-templates/')) {
    return `${TEMPLATES_BASE_URL}/${relOrAbsolute.slice('/dist-templates/'.length)}`;
  }
  // When VITE_TEMPLATES_BASE_URL overrides the default R2 origin (e.g. local mirror),
  // rewrite absolute URLs pointing at the default R2 host so previews stay self-contained.
  if (
    TEMPLATES_BASE_URL !== DEFAULT_PUBLIC_R2_BASE &&
    relOrAbsolute.startsWith(`${DEFAULT_PUBLIC_R2_BASE}/`)
  ) {
    return `${TEMPLATES_BASE_URL}/${relOrAbsolute.slice(DEFAULT_PUBLIC_R2_BASE.length + 1)}`;
  }
  if (
    /^https?:\/\//i.test(relOrAbsolute) ||
    relOrAbsolute.startsWith('data:') ||
    relOrAbsolute.startsWith('blob:') ||
    relOrAbsolute.startsWith('/')
  ) {
    return relOrAbsolute;
  }
  const clean = relOrAbsolute.replace(/^\/+/, '');
  return `${TEMPLATES_BASE_URL}/${clean}`;
}

export function getTemplateThumbUrl(entry: TemplateCatalogEntry): string | null {
  if (entry.thumbUrl) return entry.thumbUrl;
  if (entry.thumb_url) return entry.thumb_url;
  if (!entry.thumb) return null;
  return `${TEMPLATES_BASE_URL}/${entry.thumb.replace(/^\//, '')}`;
}

interface TemplateItemFile {
  id: string;
  title: string;
  category: TemplateCatalogCategory;
  width: number;
  height: number;
  source: string;
  document: CanvasDocument;
}

let cachedIndex: TemplateCatalogEntry[] | null = null;
let indexPromise: Promise<TemplateCatalogEntry[]> | null = null;
const docCache = new Map<string, CanvasDocument>();
const docInflight = new Map<string, Promise<CanvasDocument | null>>();

function inferAspectLabel(w: number, h: number): string {
  const ratio = w / Math.max(1, h);
  if (Math.abs(ratio - 1) < 0.04) return '1:1';
  if (Math.abs(ratio - 4 / 5) < 0.04) return '4:5';
  if (Math.abs(ratio - 5 / 7) < 0.03) return '5:7';
  if (Math.abs(ratio - 9 / 16) < 0.05) return '9:16';
  if (Math.abs(ratio - 16 / 9) < 0.06) return '16:9';
  if (Math.abs(ratio - 3 / 4) < 0.05) return '3:4';
  if (Math.abs(ratio - 7 / 4) < 0.05) return '7:4';
  if (Math.abs(ratio - 2 / 5) < 0.03) return '2:5';
  if (Math.abs(ratio - 3) < 0.1) return '3:1';
  if (Math.abs(ratio - 4) < 0.1) return '4:1';
  if (Math.abs(ratio - 8.5 / 11) < 0.05 || Math.abs(ratio - 1 / 1.414) < 0.05) return 'Letter';
  return `${w}×${h}`;
}

function normalizeEntry(raw: Record<string, unknown>): TemplateCatalogEntry {
  const id = String(raw.id ?? '');
  const width = Number(raw.width) || 1080;
  const height = Number(raw.height) || 1080;
  const type: TemplateMediaType = raw.type === 'video' ? 'video' : 'static';

  const rawThumb =
    typeof raw.thumbUrl === 'string' && raw.thumbUrl
      ? raw.thumbUrl
      : typeof raw.thumb_url === 'string' && raw.thumb_url
        ? raw.thumb_url
        : typeof raw.thumb === 'string' && raw.thumb
          ? raw.thumb
          : `thumbs/${id}.svg`;

  const rawFile =
    typeof raw.file === 'string' && raw.file
      ? raw.file
      : `items/${id}.json`;

  const rawJsonUrl =
    typeof raw.jsonUrl === 'string' && raw.jsonUrl
      ? raw.jsonUrl
      : rawFile;

  const resolvedThumb =
    resolveTemplateAssetUrl(rawThumb) ?? `${TEMPLATES_BASE_URL}/thumbs/${id}.svg`;
  const resolvedJson =
    resolveTemplateAssetUrl(rawJsonUrl) ?? `${TEMPLATES_BASE_URL}/items/${id}.json`;

  const aspect =
    typeof raw.aspectRatio === 'string' && raw.aspectRatio
      ? raw.aspectRatio
      : typeof raw.aspect_ratio === 'string' && raw.aspect_ratio
        ? raw.aspect_ratio
        : inferAspectLabel(width, height);

  const pageCount = typeof raw.pageCount === 'number' ? raw.pageCount : 1;
  let tier: TemplateTier;
  if (raw.tier === 'pro' || raw.tier === 'free') {
    tier = raw.tier;
  } else if (type === 'video' || pageCount > 1) {
    tier = 'pro';
  } else {
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
      hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    }
    tier = hash % 10 < 3 ? 'pro' : 'free';
  }

  return {
    id,
    title: String(raw.title ?? id),
    category: (typeof raw.category === 'string' && raw.category) ? raw.category : 'Instagram Post',
    legacyCategory: typeof raw.legacyCategory === 'string' ? raw.legacyCategory : undefined,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    tier,
    aspectRatio: aspect,
    aspect_ratio: aspect,
    jsonUrl: resolvedJson,
    thumbUrl: resolvedThumb,
    thumb_url: resolvedThumb,
    license: typeof raw.license === 'string' ? raw.license : undefined,
    thumb: typeof raw.thumb === 'string' ? raw.thumb : rawThumb,
    type,
    width,
    height,
    source: (typeof raw.source === 'string' && raw.source) ? raw.source : 'Studio',
    file: rawFile,
    video_url:
      typeof raw.video_url === 'string' && raw.video_url
        ? resolveTemplateAssetUrl(raw.video_url)
        : undefined,
    duration_sec: typeof raw.duration_sec === 'number' ? raw.duration_sec : undefined,
    accent: typeof raw.accent === 'string' ? raw.accent : undefined,
    bg: typeof raw.bg === 'string' ? raw.bg : undefined,
    bgEnd: typeof raw.bgEnd === 'string' ? raw.bgEnd : undefined,
    ink: typeof raw.ink === 'string' ? raw.ink : undefined,
    headline: typeof raw.headline === 'string' ? raw.headline : undefined,
    swatches: Array.isArray(raw.swatches) ? raw.swatches.map(String) : undefined,
    pageCount,
    quickFillFamily:
      raw.quickFillFamily === 'logo' ||
      raw.quickFillFamily === 'flyer' ||
      raw.quickFillFamily === 'collage'
        ? raw.quickFillFamily
        : undefined,
  };
}

const thumbCache = new Map<string, string>();
const thumbListeners = new Set<() => void>();

export function subscribeThumbCache(listener: () => void): () => void {
  thumbListeners.add(listener);
  return () => {
    thumbListeners.delete(listener);
  };
}

export function getCachedTemplateThumb(entryId: string): string | null {
  return thumbCache.get(entryId) ?? null;
}

export async function ensureThumbPacksForEntries(
  _entries: TemplateCatalogEntry[],
): Promise<void> {
  // Thumbnails are served directly as lazy-loaded SVG/WebP/JPG images from R2.
}

function extractEntriesArray(data: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(data)) {
    return data.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const list = Array.isArray(obj.templates)
      ? obj.templates
      : Array.isArray(obj.items)
        ? obj.items
        : null;
    if (list) {
      return list.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    }
  }
  return null;
}

export async function fetchTemplatesIndex(): Promise<TemplateCatalogEntry[]> {
  if (cachedIndex) return cachedIndex;
  if (indexPromise) return indexPromise;

  const tryFetch = async (url: string): Promise<TemplateCatalogEntry[] | null> => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as unknown;
      const rows = extractEntriesArray(data);
      if (!rows) return null;
      const seen = new Set<string>();
      const out: TemplateCatalogEntry[] = [];
      for (const row of rows) {
        const entry = normalizeEntry(row);
        if (!entry.id) continue;
        const key = entry.id.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(entry);
      }
      return out;
    } catch {
      return null;
    }
  };

  const mergeWithStarters = (remote: TemplateCatalogEntry[]): TemplateCatalogEntry[] => {
    const seen = new Set<string>();
    const merged: TemplateCatalogEntry[] = [];
    const flagship = remote.filter((item) => item.source === 'flagship-curated');
    const restRemote = remote.filter((item) => item.source !== 'flagship-curated');
    for (const item of [...flagship, ...STARTER_LOGO_CATALOG_ENTRIES, ...restRemote]) {
      const key = item.id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged;
  };

  indexPromise = (async () => {
    try {
      const primary = await tryFetch(`${TEMPLATES_BASE_URL}/templates-index.json`);
      if (primary && primary.length > 0) {
        const merged = mergeWithStarters(primary);
        cachedIndex = merged;
        return merged;
      }
      const fallback = await tryFetch(`${TEMPLATES_BASE_URL}/index.json`);
      if (fallback && fallback.length > 0) {
        const merged = mergeWithStarters(fallback);
        cachedIndex = merged;
        return merged;
      }
      const startersOnly = mergeWithStarters([]);
      cachedIndex = startersOnly;
      return startersOnly;
    } catch {
      indexPromise = null;
      return mergeWithStarters([]);
    }
  })();

  return indexPromise;
}

export function getCachedTemplateDocument(id: string): CanvasDocument | null {
  return docCache.get(id) ?? null;
}

export function inferCategoryFromLabelOrSize(
  label?: string,
  width?: number,
  height?: number,
): TemplateCatalogCategory | undefined {
  const hay = (label ?? '').toLowerCase();
  if (/\b(business card|name\s?card|visiting card)\b/.test(hay)) return 'Business Card';
  if (/\b(youtube|thumbnail)\b/.test(hay)) return 'YouTube Thumbnail';
  if (/\b(resume|curriculum|cv)\b/.test(hay)) return 'Resume / CV';
  if (/\b(invitation|invite|wedding|rsvp|certificate|thank[- ]?you)\b/.test(hay)) {
    return 'Invitation / Event Card';
  }
  if (/\b(infographic|checklist)\b/.test(hay)) return 'Infographic';
  if (/\b(presentation|slide|pitch|deck)\b/.test(hay)) return 'Presentation Slide';
  if (/\b(story|reel|tiktok|short)\b/.test(hay)) return 'Instagram/TikTok Story';
  if (/\b(quote)\b/.test(hay)) return 'Quote Card';
  if (/\b(promo|sale|offer|product)\b/.test(hay)) return 'Product Promo';
  if (/\b(banner|header|cover)\b/.test(hay)) return 'Banner / Header';
  if (/\b(flyer|poster|brochure|menu|invoice|a4)\b/.test(hay)) return 'Flyer / Poster';
  if (/\b(instagram|social)\b/.test(hay)) return 'Instagram Post';

  if (width && height) {
    const r = width / Math.max(1, height);
    if (width <= 1200 && height <= 720 && r >= 1.55 && r <= 1.95 && !(width === 1280 && height === 720)) {
      return 'Business Card';
    }
    if (width === 1280 && height === 720) return 'YouTube Thumbnail';
    if (width === 1920 && height === 1080) return 'Presentation Slide';
    if (r >= 2.5) return 'Banner / Header';
    if (r > 0.5 && r < 0.62) return 'Instagram/TikTok Story';
    if (r >= 0.95 && r <= 1.05 && width >= 800) return 'Instagram Post';
    if (r >= 0.66 && r <= 0.76 && height >= 1000) return 'Flyer / Poster';
  }
  return undefined;
}

export async function fetchTemplateDocument(
  entry: TemplateCatalogEntry,
): Promise<CanvasDocument | null> {
  const existing = docCache.get(entry.id);
  if (existing) return existing;

  const inflight = docInflight.get(entry.id);
  if (inflight) return inflight;

  const starterDoc = getStarterLogoTemplateDocument(entry.id);
  if (starterDoc) {
    const req = (async () => {
      const hydratedPages = await Promise.all(
        starterDoc.pages.map((p) => hydratePageLogoMarks(p)),
      );
      const hydrated: CanvasDocument = { ...starterDoc, pages: hydratedPages };
      docCache.set(entry.id, hydrated);
      const allLayers = hydrated.pages.flatMap((p) => [
        ...p.layers,
        ...p.layers
          .filter((l) => Boolean(l.circularBadge?.fontFamily))
          .map((l) => ({ ...l, kind: 'text' as const, fontFamily: l.circularBadge!.fontFamily })),
        ...p.layers
          .filter((l) => Boolean(l.interlockingMonogram?.fontFamily))
          .map((l) => ({
            ...l,
            kind: 'text' as const,
            fontFamily: l.interlockingMonogram!.fontFamily,
          })),
        ...p.layers
          .filter((l) => Boolean(l.editableLetterMark?.fontFamily))
          .map((l) => ({
            ...l,
            kind: 'text' as const,
            fontFamily: l.editableLetterMark!.fontFamily,
          })),
      ]);
      void preloadFontsForCanvasLayers(allLayers);
      return hydrated;
    })().finally(() => {
      docInflight.delete(entry.id);
    });
    docInflight.set(entry.id, req);
    return req;
  }

  const relPath = (entry.file || `items/${entry.id}.json`).replace(/^\/+/, '');
  const url = entry.jsonUrl || `${TEMPLATES_BASE_URL}/${relPath}`;
  const req = fetch(url)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as Partial<TemplateItemFile>;
      const normalized = normalizeCanvasDocument(
        raw.document ?? raw,
        createInitialCanvasDocument(),
      );
      normalized.templateId = entry.id;
      normalized.templateCategory = entry.category;
      normalized.templateMediaType = entry.type;
      for (const page of normalized.pages) {
        for (const layer of page.layers) {
          if ((layer.kind === 'image' || layer.kind === 'video') && layer.src) {
            layer.src = resolveTemplateAssetUrl(layer.src);
          }
        }
      }
      normalized.pages = await Promise.all(
        normalized.pages.map((p) => hydratePageLogoMarks(p)),
      );
      docCache.set(entry.id, normalized);
      // Lazy-load any curated fonts referenced by this template
      const allLayers = normalized.pages.flatMap((p) => p.layers);
      void preloadFontsForCanvasLayers(allLayers);
      return normalized;
    })
    .catch(() => null)
    .finally(() => {
      docInflight.delete(entry.id);
    });

  docInflight.set(entry.id, req);
  return req;
}

/**
 * Clones a loaded template CanvasDocument with fresh page and layer IDs
 * so edits never mutate the cached template definition.
 */
export function instantiateTemplateDocument(
  templateDoc: CanvasDocument,
  templateId: string,
  templateCategory?: string,
  templateMediaType?: 'static' | 'video',
): CanvasDocument {
  const pages = templateDoc.pages.map((p) => {
    const cloned = structuredClone(p);
    return {
      ...cloned,
      id: createId('page'),
      layers: cloned.layers.map((l) => ({
        ...l,
        id: createId(l.kind),
      })),
    };
  });
  return {
    schemaVersion: 2,
    templateId,
    templateCategory: templateCategory ?? templateDoc.templateCategory,
    templateMediaType: templateMediaType ?? templateDoc.templateMediaType,
    ...(templateDoc.quickFill ? { quickFill: structuredClone(templateDoc.quickFill) } : {}),
    activePageId: pages[0]?.id ?? createId('page'),
    pages,
  };
}
