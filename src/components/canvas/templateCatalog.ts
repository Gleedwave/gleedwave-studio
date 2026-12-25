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
  | 'Posters'
  | 'Thumbnails'
  | 'Cards'
  | 'Decks';

export interface TemplateCatalogEntry {
  id: string;
  title: string;
  category: TemplateCatalogCategory;
  width: number;
  height: number;
  source: 'Canvix' | 'OpenTempl' | 'Studio';
  file: string;
  tags?: string[];
  accent?: string;
  bg?: string;
  bgEnd?: string;
  ink?: string;
  headline?: string;
  swatches?: string[];
  pageCount?: number;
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
