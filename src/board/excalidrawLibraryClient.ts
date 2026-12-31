/**
 * Lazy-loaded client for Gleedwave Studio's R2-hosted Excalidraw Libraries catalog
 * (`https://templates.gleedwave.ai/board-libraries/`).
 *
 * Zero `.excalidrawlib` JSON files are bundled into `src/` or `dist/`.
 * Each pack is fetched on demand via CORS (`mode: 'cors'`, COEP-safe) and
 * cached in IndexedDB (with `localStorage` persistence for added pack IDs).
 */

export const EXCALIDRAW_LIBRARY_CATEGORIES = [
  'Software Architecture',
  'Architecture Components',
  'Software Logos',
  'Forms',
  'Data Viz',
  'Cloud',
] as const;

export type ExcalidrawLibraryCategory =
  | (typeof EXCALIDRAW_LIBRARY_CATEGORIES)[number]
  | string;

export interface ExcalidrawLibraryPackMeta {
  id: string;
  name: string;
  category: ExcalidrawLibraryCategory;
  tags: string[];
  author: string;
  authorUrl?: string;
  description: string;
  itemCount: number;
  fileBytes: number;
  file: string;
  url: string;
  preview: string | null;
  source: string;
  license: string;
  updated?: string | null;
}

export interface ExcalidrawLibraryCatalog {
  version: number;
  baseUrl: string;
  updatedAt: string;
  totalLibraries: number;
  categories: string[];
  categoryCounts: Record<string, number>;
  libraries: ExcalidrawLibraryPackMeta[];
}

export interface NormalizedExcalidrawLibraryItem {
  id: string;
  status: 'published' | 'unpublished';
  created: number;
  name?: string;
  elements: readonly Record<string, unknown>[];
}

const CATALOG_R2_URL = 'https://templates.gleedwave.ai/board-libraries/catalog.json';
const CATALOG_LOCAL_FALLBACK_URL = '/board-libraries/catalog.json';

const IDB_NAME = 'gleedwave_board_excalidraw_libs_v1';
const IDB_STORE = 'packs';
const ADDED_PACKS_KEY = 'gleedwave_board_added_excalidraw_packs_v1';

let catalogMemoryCache: ExcalidrawLibraryCatalog | null = null;
let catalogInflight: Promise<ExcalidrawLibraryCatalog> | null = null;
const packMemoryCache = new Map<string, NormalizedExcalidrawLibraryItem[]>();
const packInflight = new Map<string, Promise<NormalizedExcalidrawLibraryItem[]>>();

function openLibraryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readPackFromIdb(
  packId: string,
): Promise<NormalizedExcalidrawLibraryItem[] | null> {
  const db = await openLibraryDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(packId);
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? (val as NormalizedExcalidrawLibraryItem[]) : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writePackToIdb(
  packId: string,
  items: NormalizedExcalidrawLibraryItem[],
): Promise<void> {
  const db = await openLibraryDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(items, packId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function loadAddedPackIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(ADDED_PACKS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function saveAddedPackIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADDED_PACKS_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Normalizes both Excalidraw v1 (`library: Element[][]`) and v2
 * (`libraryItems: LibraryItem[]`) `.excalidrawlib` payloads into a clean
 * `LibraryItems` array ready for `excalidrawAPI.updateLibrary({ libraryItems, merge: true })`.
 */
export function normalizeExcalidrawLibPayload(
  packId: string,
  payload: unknown,
): NormalizedExcalidrawLibraryItem[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const now = Date.now();

  if (Array.isArray(obj.libraryItems)) {
    const items: NormalizedExcalidrawLibraryItem[] = [];
    obj.libraryItems.forEach((raw, idx) => {
      // Some v2 packs store `libraryItems` as Element[][] directly
      if (Array.isArray(raw)) {
        const cleanEls = raw.filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object');
        if (cleanEls.length === 0) return;
        items.push({
          id: `${packId}-item-${idx}`,
          status: 'published',
          created: now + idx,
          elements: cleanEls,
        });
        return;
      }
      if (!raw || typeof raw !== 'object') return;
      const item = raw as Record<string, unknown>;
      if (!Array.isArray(item.elements) || item.elements.length === 0) return;
      const cleanEls = item.elements.filter(
        (e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object',
      );
      if (cleanEls.length === 0) return;
      items.push({
        id:
          typeof item.id === 'string' && item.id.trim().length > 0
            ? item.id
            : `${packId}-item-${idx}`,
        status: item.status === 'unpublished' ? 'unpublished' : 'published',
        created: typeof item.created === 'number' ? item.created : now + idx,
        ...(typeof item.name === 'string' && item.name.trim()
          ? { name: item.name.trim() }
          : {}),
        elements: cleanEls,
      });
    });
    return items;
  }

  if (Array.isArray(obj.library)) {
    const items: NormalizedExcalidrawLibraryItem[] = [];
    obj.library.forEach((elements, idx) => {
      if (!Array.isArray(elements) || elements.length === 0) return;
      const cleanEls = elements.filter(
        (e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object',
      );
      if (cleanEls.length === 0) return;
      items.push({
        id: `${packId}-v1-${idx}`,
        status: 'published',
        created: now + idx,
        elements: cleanEls,
      });
    });
    return items;
  }

  return [];
}

/**
 * Fetches the Excalidraw libraries catalog metadata lazily.
 * Tries the local static copy first (fast, zero-CORS latency, always matches deploy)
 * and falls back to the R2-hosted `catalog.json`.
 */
export async function fetchExcalidrawLibraryCatalog(): Promise<ExcalidrawLibraryCatalog> {
  if (catalogMemoryCache) return catalogMemoryCache;
  if (catalogInflight) return catalogInflight;

  catalogInflight = (async () => {
    const urls = [CATALOG_LOCAL_FALLBACK_URL, CATALOG_R2_URL];
    for (const url of urls) {
      try {
        const isCrossOrigin = url.startsWith('http');
        const res = await fetch(
          url,
          isCrossOrigin
            ? { mode: 'cors', credentials: 'omit' }
            : { credentials: 'same-origin' },
        );
        if (!res.ok) continue;
        const data = (await res.json()) as ExcalidrawLibraryCatalog;
        if (Array.isArray(data?.libraries) && data.libraries.length > 0) {
          catalogMemoryCache = data;
          return data;
        }
      } catch {
        // try next source
      }
    }
    const empty: ExcalidrawLibraryCatalog = {
      version: 1,
      baseUrl: 'https://templates.gleedwave.ai/board-libraries',
      updatedAt: new Date().toISOString(),
      totalLibraries: 0,
      categories: [...EXCALIDRAW_LIBRARY_CATEGORIES],
      categoryCounts: {},
      libraries: [],
    };
    return empty;
  })().finally(() => {
    catalogInflight = null;
  });

  return catalogInflight;
}

/** Returns already-cached items for a pack synchronously if in memory. */
export function getCachedExcalidrawPack(
  packId: string,
): NormalizedExcalidrawLibraryItem[] | null {
  return packMemoryCache.get(packId) ?? null;
}

/**
 * Lazily fetches a single `.excalidrawlib` pack from Cloudflare R2 (`gleedwave-studio`),
 * normalizes its `libraryItems`, and caches it in memory + IndexedDB.
 */
export async function fetchExcalidrawLibraryPack(
  pack: ExcalidrawLibraryPackMeta,
): Promise<NormalizedExcalidrawLibraryItem[]> {
  const mem = packMemoryCache.get(pack.id);
  if (mem) return mem;

  const existing = packInflight.get(pack.id);
  if (existing) return existing;

  const task = (async () => {
    const cached = await readPackFromIdb(pack.id);
    if (cached && cached.length > 0) {
      packMemoryCache.set(pack.id, cached);
      return cached;
    }

    const res = await fetch(pack.url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) {
      throw new Error(`Failed to fetch library pack "${pack.name}" (HTTP ${res.status})`);
    }
    const text = await res.text();
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`Library pack "${pack.name}" returned invalid JSON.`);
    }
    const normalized = normalizeExcalidrawLibPayload(pack.id, payload);
    if (normalized.length === 0) {
      throw new Error(`Library pack "${pack.name}" contained no valid items.`);
    }

    packMemoryCache.set(pack.id, normalized);
    void writePackToIdb(pack.id, normalized);
    return normalized;
  })().finally(() => {
    packInflight.delete(pack.id);
  });

  packInflight.set(pack.id, task);
  return task;
}

export function formatPackSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
