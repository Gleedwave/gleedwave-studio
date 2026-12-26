import {
  createId,
  normalizeCanvasDocument,
  type CanvasDocument,
} from './types';
import { createInitialCanvasDocument } from './templates';
import { preloadFontsForCanvasLayers } from '../../utils/fontLibrary';

/**
 * Single configurable base URL for the Cloudflare R2 template catalog.
 * Defaults to `/dist-templates` (local R2 fallback mirrored into `public/dist-templates`).
 * Set `VITE_TEMPLATES_BASE_URL` to point directly at your R2 public bucket or Worker CDN
 * (e.g. https://assets.gleedwave.ai).
 *
 * Expected R2 bucket layout:
 *   - index.json            (compact metadata for search, filter & pagination)
 *   - templates/{id}.json   (full schemaVersion 2 CanvasDocument)
 *   - thumbs/{id}.webp      (400–600px wide lazy-loaded cover thumbnails)
 *   - videos/loops/{id}.mp4 (optional reusable muted looping background clips)
 */
export const TEMPLATES_BASE_URL =
  (import.meta.env.VITE_TEMPLATES_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '') || '/dist-templates';

export type TemplateCatalogCategory =
  | 'Social'
  | 'Thumbnails'
  | 'Posters'
  | 'Decks'
  | 'Quotes'
  | 'Cards';

export type TemplateMediaType = 'static' | 'video';

export interface TemplateCatalogEntry {
  id: string;
  title: string;
  category: TemplateCatalogCategory;
  tags: string[];
  aspect_ratio: string;
  thumb_url: string;
  type: TemplateMediaType;
  width: number;
  height: number;
  source: 'Canvix' | 'OpenTempl' | 'OpenDesign' | 'Marketifyall' | 'Studio';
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
}

export function resolveTemplateAssetUrl(relOrAbsolute?: string): string | undefined {
  if (!relOrAbsolute) return undefined;
  if (relOrAbsolute.startsWith('/dist-templates/')) {
    return `${TEMPLATES_BASE_URL}/${relOrAbsolute.slice('/dist-templates/'.length)}`;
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
  if (Math.abs(ratio - 9 / 16) < 0.05) return '9:16';
  if (Math.abs(ratio - 16 / 9) < 0.06) return '16:9';
  if (Math.abs(ratio - 3 / 4) < 0.05) return '3:4';
  if (Math.abs(ratio - 8.5 / 11) < 0.05 || Math.abs(ratio - 1 / 1.414) < 0.05) return 'Letter';
  return `${w}×${h}`;
}

function normalizeEntry(raw: Record<string, unknown>): TemplateCatalogEntry {
  const id = String(raw.id ?? '');
  const width = Number(raw.width) || 1080;
  const height = Number(raw.height) || 1080;
  const type: TemplateMediaType = raw.type === 'video' ? 'video' : 'static';
  const thumbPath =
    typeof raw.thumb_url === 'string' && raw.thumb_url
      ? raw.thumb_url
      : typeof raw.thumb === 'string' && raw.thumb
        ? raw.thumb
        : `thumbs/${id}.webp`;
  const filePath =
    typeof raw.file === 'string' && raw.file
      ? raw.file
      : `templates/${id}.json`;

  return {
    id,
    title: String(raw.title ?? id),
    category: (raw.category as TemplateCatalogCategory) || 'Social',
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    aspect_ratio:
      typeof raw.aspect_ratio === 'string' && raw.aspect_ratio
        ? raw.aspect_ratio
        : inferAspectLabel(width, height),
    thumb_url: resolveTemplateAssetUrl(thumbPath) ?? `${TEMPLATES_BASE_URL}/thumbs/${id}.webp`,
    thumb: thumbPath,
    type,
    width,
    height,
    source: (raw.source as TemplateCatalogEntry['source']) || 'Studio',
    file: filePath,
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
    pageCount: typeof raw.pageCount === 'number' ? raw.pageCount : 1,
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
  // Thumbnails are now served directly as lazy-loaded WebP images (`thumbs/{id}.webp`).
}
export async function fetchTemplatesIndex(): Promise<TemplateCatalogEntry[]> {
  if (cachedIndex) return cachedIndex;
  if (indexPromise) return indexPromise;

  const tryFetch = async (url: string): Promise<TemplateCatalogEntry[] | null> => {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) return null;
    return data
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeEntry);
  };

  indexPromise = (async () => {
    try {
      const primary = await tryFetch(`${TEMPLATES_BASE_URL}/index.json`);
      if (primary) {
        cachedIndex = primary;
        return primary;
      }
      const legacy = await tryFetch(`${TEMPLATES_BASE_URL}/templates-index.json`);
      if (legacy) {
        cachedIndex = legacy;
        return legacy;
      }
      indexPromise = null;
      return [];
    } catch {
      indexPromise = null;
      return [];
    }
  })();

  return indexPromise;
}

export function getCachedTemplateDocument(id: string): CanvasDocument | null {
  return docCache.get(id) ?? null;
}

export async function fetchTemplateDocument(
  entry: TemplateCatalogEntry,
): Promise<CanvasDocument | null> {
  const existing = docCache.get(entry.id);
  if (existing) return existing;

  const inflight = docInflight.get(entry.id);
  if (inflight) return inflight;

  const relPath = (entry.file || `templates/${entry.id}.json`).replace(/^\/+/, '');
  const req = fetch(`${TEMPLATES_BASE_URL}/${relPath}`)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as Partial<TemplateItemFile>;
      const normalized = normalizeCanvasDocument(
        raw.document ?? raw,
        createInitialCanvasDocument(),
      );
      normalized.templateId = entry.id;
      for (const page of normalized.pages) {
        for (const layer of page.layers) {
          if (layer.kind === 'image' && layer.src) {
            layer.src = resolveTemplateAssetUrl(layer.src);
          }
        }
      }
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
    activePageId: pages[0]?.id ?? createId('page'),
    pages,
  };
}
