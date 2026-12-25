import {
  createId,
  normalizeCanvasDocument,
  type CanvasDocument,
} from './types';
import { createInitialCanvasDocument } from './templates';

/**
 * Single configurable base URL for the externalized template catalog.
 * Defaults to `/dist-templates` (mirrored into `public/dist-templates` for
 * local dev & static edge delivery). Set `VITE_TEMPLATES_BASE_URL` to point
 * directly at a Cloudflare R2 public bucket URL (e.g. https://cdn.gleedwave.ai/templates).
 */
export const TEMPLATES_BASE_URL =
  (import.meta.env.VITE_TEMPLATES_BASE_URL as string | undefined)
    ?.trim()
    .replace(/\/$/, '') || '/dist-templates';

export type TemplateCatalogCategory =
  | 'Social'
  | 'Thumbnails'
  | 'Posters'
  | 'Decks'
  | 'Quotes'
  | 'Cards';

export interface TemplateCatalogEntry {
  id: string;
  title: string;
  category: TemplateCatalogCategory;
  width: number;
  height: number;
  source: 'Canvix' | 'OpenTempl' | 'Studio';
  file: string;
  thumb?: string;
  tags?: string[];
  accent?: string;
  bg?: string;
  bgEnd?: string;
  ink?: string;
  headline?: string;
  swatches?: string[];
  pageCount?: number;
}

export function getTemplateThumbUrl(entry: TemplateCatalogEntry): string | null {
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

const thumbCache = new Map<string, string>();
const loadedThumbPacks = new Set<string>();
const thumbPackInflight = new Map<string, Promise<void>>();
const thumbListeners = new Set<() => void>();

function notifyThumbListeners(): void {
  for (const listener of thumbListeners) {
    listener();
  }
}

export function subscribeThumbCache(listener: () => void): () => void {
  thumbListeners.add(listener);
  return () => {
    thumbListeners.delete(listener);
  };
}

export function getCachedTemplateThumb(entryId: string): string | null {
  return thumbCache.get(entryId) ?? null;
}

export async function fetchThumbPack(packName: string): Promise<void> {
  const key = packName.trim().toLowerCase();
  if (!key || loadedThumbPacks.has(key)) return;
  const inflight = thumbPackInflight.get(key);
  if (inflight) return inflight;

  const req = fetch(`${TEMPLATES_BASE_URL}/thumbs-packs/${encodeURIComponent(key)}.json`)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Record<string, string>;
      let added = false;
      for (const [id, raw] of Object.entries(data)) {
        if (typeof raw !== 'string' || !raw) continue;
        const uri = raw.startsWith('data:')
          ? raw
          : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
        thumbCache.set(id, uri);
        added = true;
      }
      loadedThumbPacks.add(key);
      if (added) notifyThumbListeners();
    })
    .catch(() => {
      // Fall back cleanly if pack isn't present
    })
    .finally(() => {
      thumbPackInflight.delete(key);
    });

  thumbPackInflight.set(key, req);
  return req;
}

export async function ensureThumbPacksForEntries(
  entries: TemplateCatalogEntry[],
): Promise<void> {
  const packs = Array.from(
    new Set(
      entries
        .filter((e) => !thumbCache.has(e.id))
        .map((e) => e.category.toLowerCase()),
    ),
  );
  if (packs.length === 0) return;
  // Fetch sequentially in small batches (2 at a time) so we never burst connections
  for (let i = 0; i < packs.length; i += 2) {
    await Promise.all(packs.slice(i, i + 2).map((p) => fetchThumbPack(p)));
  }
}

export async function fetchTemplatesIndex(): Promise<TemplateCatalogEntry[]> {
  if (cachedIndex) return cachedIndex;
  if (indexPromise) return indexPromise;

  indexPromise = fetch(`${TEMPLATES_BASE_URL}/templates-index.json`)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as unknown;
      if (!Array.isArray(data)) throw new Error('Invalid templates index format');
      cachedIndex = data as TemplateCatalogEntry[];
      return cachedIndex;
    })
    .catch(() => {
      indexPromise = null;
      return [];
    });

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

  const relPath = entry.file.replace(/^\//, '');
  const req = fetch(`${TEMPLATES_BASE_URL}/${relPath}`)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as Partial<TemplateItemFile>;
      const normalized = normalizeCanvasDocument(
        raw.document ?? raw,
        createInitialCanvasDocument(),
      );
      normalized.templateId = entry.id;
      docCache.set(entry.id, normalized);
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
