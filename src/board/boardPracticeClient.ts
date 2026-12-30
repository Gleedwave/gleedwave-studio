/**
 * Lazy-loaded client for Gleedwave Studio's R2-hosted Board Practice / Trace
 * reference sheets (`https://templates.gleedwave.ai/board-practice/`).
 *
 * Zero SVG practice sheets are bundled into `src/` or `dist/`.
 * Sheets are fetched on demand via CORS (COEP-safe) and cached in IndexedDB.
 */

export const PRACTICE_CATEGORIES = [
  'Basics',
  'Faces & Poses',
  'Objects',
  'UI Frames',
] as const;

export type PracticeCategory = (typeof PRACTICE_CATEGORIES)[number] | string;

export interface PracticeSheetMeta {
  id: string;
  title: string;
  category: PracticeCategory;
  file: string;
  url: string;
  preview: string;
  width: number;
  height: number;
}

export interface PracticeCatalog {
  version: number;
  baseUrl: string;
  updatedAt: string;
  totalSheets: number;
  categories: string[];
  categoryCounts: Record<string, number>;
  sheets: PracticeSheetMeta[];
}

export interface PracticeSheetDataUrl {
  dataUrl: string;
  mimeType: 'image/svg+xml';
  width: number;
  height: number;
}

const PRACTICE_R2_BASE = 'https://templates.gleedwave.ai/board-practice';
const CATALOG_R2_URL = `${PRACTICE_R2_BASE}/catalog.json`;
const CATALOG_LOCAL_FALLBACK_URL = '/board-practice/catalog.json';

const IDB_NAME = 'gleedwave_board_practice_v1';
const IDB_STORE = 'sheets';

let catalogMemoryCache: PracticeCatalog | null = null;
let catalogInflight: Promise<PracticeCatalog> | null = null;
const sheetMemoryCache = new Map<string, string>();
const sheetInflight = new Map<string, Promise<string>>();

function openPracticeDb(): Promise<IDBDatabase | null> {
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

async function readSheetFromIdb(sheetId: string): Promise<string | null> {
  const db = await openPracticeDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(sheetId);
      req.onsuccess = () => {
        resolve(typeof req.result === 'string' && req.result.length > 0 ? req.result : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeSheetToIdb(sheetId: string, svgText: string): Promise<void> {
  const db = await openPracticeDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(svgText, sheetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function svgToBase64DataUrl(svgText: string): string {
  const bytes = new TextEncoder().encode(svgText);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

/**
 * Fetches the practice catalog metadata lazily.
 * Tries the local static `catalog.json` first and falls back to R2.
 */
export async function fetchPracticeCatalog(): Promise<PracticeCatalog> {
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
        const data = (await res.json()) as PracticeCatalog;
        if (Array.isArray(data?.sheets) && data.sheets.length > 0) {
          catalogMemoryCache = data;
          return data;
        }
      } catch {
        // try next source
      }
    }
    return {
      version: 1,
      baseUrl: PRACTICE_R2_BASE,
      updatedAt: new Date().toISOString(),
      totalSheets: 0,
      categories: [...PRACTICE_CATEGORIES],
      categoryCounts: {},
      sheets: [],
    };
  })().finally(() => {
    catalogInflight = null;
  });

  return catalogInflight;
}

/**
 * Fetches a single SVG practice sheet on demand from R2 (with IndexedDB cache)
 * and returns a base64 `data:image/svg+xml` URL ready for Excalidraw image insertion.
 */
export async function fetchPracticeSheetDataUrl(
  sheet: PracticeSheetMeta,
): Promise<PracticeSheetDataUrl> {
  const cachedMem = sheetMemoryCache.get(sheet.id);
  if (cachedMem) {
    return {
      dataUrl: svgToBase64DataUrl(cachedMem),
      mimeType: 'image/svg+xml',
      width: sheet.width,
      height: sheet.height,
    };
  }

  let inflight = sheetInflight.get(sheet.id);
  if (!inflight) {
    inflight = (async () => {
      const cachedIdb = await readSheetFromIdb(sheet.id);
      if (cachedIdb) {
        sheetMemoryCache.set(sheet.id, cachedIdb);
        return cachedIdb;
      }

      const targetUrl = sheet.url || `${PRACTICE_R2_BASE}/${sheet.file}`;
      const res = await fetch(targetUrl, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) {
        throw new Error(`Failed to fetch practice sheet "${sheet.title}" (HTTP ${res.status})`);
      }
      const svgText = await res.text();
      if (!svgText.includes('<svg')) {
        throw new Error(`Practice sheet "${sheet.title}" did not return valid SVG.`);
      }
      sheetMemoryCache.set(sheet.id, svgText);
      void writeSheetToIdb(sheet.id, svgText);
      return svgText;
    })().finally(() => {
      sheetInflight.delete(sheet.id);
    });
    sheetInflight.set(sheet.id, inflight);
  }

  const svgText = await inflight;
  return {
    dataUrl: svgToBase64DataUrl(svgText),
    mimeType: 'image/svg+xml',
    width: sheet.width,
    height: sheet.height,
  };
}
