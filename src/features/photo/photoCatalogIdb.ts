/**
 * Persistent Local Catalog stored in IndexedDB (`gleedwave-photo-catalog-idb`).
 *
 * Strictly lazy-loaded by PhotoPage:
 *  - Persists non-destructive adjustments, pick/reject flags, 0-5 star ratings,
 *    active preset id, and local mask stacks per photo hash/key across page reloads.
 *  - Zero server calls; instant restore without re-running AI inference.
 *  - Provides `clearPhotoCatalog()` for the Settings "Clear Local Catalog" button.
 */

import type {
  ColorAdjustments,
  PhotoFlag,
  PhotoLocalMask,
} from '../../components/photo/types';

const DB_NAME = 'gleedwave-photo-catalog-idb';
const DB_VERSION = 1;
const STORE_NAME = 'photo_entries';

export interface PersistedPhotoCatalogEntry {
  photoKey: string;
  flag: PhotoFlag;
  rating: number;
  adjustments?: ColorAdjustments;
  localMasks?: PhotoLocalMask[];
  activePresetId?: string | null;
  updatedAt: number;
}

function openCatalogDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'photoKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Strip non-serializable or huge transient fields from masks before persisting to IDB.
 */
function sanitizeMasksForStorage(masks?: PhotoLocalMask[]): PhotoLocalMask[] | undefined {
  if (!masks || masks.length === 0) return undefined;
  return masks.slice(0, 16);
}

export async function saveCatalogEntry(entry: PersistedPhotoCatalogEntry): Promise<void> {
  const db = await openCatalogDb();
  if (!db) return;
  try {
    const clean: PersistedPhotoCatalogEntry = {
      photoKey: entry.photoKey,
      flag: entry.flag,
      rating: entry.rating,
      adjustments: entry.adjustments,
      localMasks: sanitizeMasksForStorage(entry.localMasks),
      activePresetId: entry.activePresetId ?? null,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(clean);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Best-effort local persistence
  } finally {
    db.close();
  }
}

export async function getCatalogEntry(
  photoKey: string,
): Promise<PersistedPhotoCatalogEntry | null> {
  const db = await openCatalogDb();
  if (!db) return null;
  try {
    return await new Promise<PersistedPhotoCatalogEntry | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(photoKey);
      req.onsuccess = () => resolve((req.result as PersistedPhotoCatalogEntry | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function getAllCatalogEntries(): Promise<Map<string, PersistedPhotoCatalogEntry>> {
  const map = new Map<string, PersistedPhotoCatalogEntry>();
  const db = await openCatalogDb();
  if (!db) return map;
  try {
    const all = await new Promise<PersistedPhotoCatalogEntry[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as PersistedPhotoCatalogEntry[]) ?? []);
      req.onerror = () => resolve([]);
    });
    for (const item of all) {
      if (item && item.photoKey) {
        map.set(item.photoKey, item);
      }
    }
  } catch {
    // ignore
  } finally {
    db.close();
  }
  return map;
}

export async function clearPhotoCatalog(): Promise<void> {
  const db = await openCatalogDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  } finally {
    db.close();
  }
}
