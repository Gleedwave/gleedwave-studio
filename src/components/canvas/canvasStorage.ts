import {
  DEFAULT_BRAND_KIT,
  createId,
  type BrandKit,
  type UploadedAsset,
} from './types';

const DB_NAME = 'gleedwave-canvas-assets-v1';
const DB_VERSION = 1;
const ASSETS_STORE = 'assets';
const META_STORE = 'meta';
const BRAND_KIT_KEY = 'brand-kit';

function openCanvasDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(ASSETS_STORE)) {
          db.createObjectStore(ASSETS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadCanvasAssets(): Promise<UploadedAsset[]> {
  const db = await openCanvasDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ASSETS_STORE, 'readonly');
      const req = tx.objectStore(ASSETS_STORE).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result)
          ? (req.result as UploadedAsset[])
          : [];
        resolve(list.sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveCanvasAsset(asset: UploadedAsset): Promise<void> {
  const db = await openCanvasDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(ASSETS_STORE, 'readwrite');
      tx.objectStore(ASSETS_STORE).put(asset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteCanvasAsset(id: string): Promise<void> {
  const db = await openCanvasDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(ASSETS_STORE, 'readwrite');
      tx.objectStore(ASSETS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadBrandKit(): Promise<BrandKit> {
  const db = await openCanvasDb();
  if (!db) return DEFAULT_BRAND_KIT;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).get(BRAND_KIT_KEY);
      req.onsuccess = () => {
        const rec = req.result as { key: string; value: BrandKit } | undefined;
        if (
          rec?.value &&
          Array.isArray(rec.value.palettes) &&
          Array.isArray(rec.value.typographyPairs)
        ) {
          resolve(rec.value);
        } else {
          resolve(DEFAULT_BRAND_KIT);
        }
      };
      req.onerror = () => resolve(DEFAULT_BRAND_KIT);
    } catch {
      resolve(DEFAULT_BRAND_KIT);
    }
  });
}

export async function saveBrandKit(kit: BrandKit): Promise<void> {
  const db = await openCanvasDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).put({ key: BRAND_KIT_KEY, value: kit });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function measureImage(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || 640,
        height: img.naturalHeight || 640,
      });
    };
    img.onerror = () => resolve({ width: 640, height: 640 });
    img.src = dataUrl;
  });
}

export async function ingestImageFile(
  file: File,
  kind: 'upload' | 'logo' = 'upload',
): Promise<UploadedAsset> {
  const dataUrl = await readFileAsDataUrl(file);
  const { width, height } = await measureImage(dataUrl);
  const asset: UploadedAsset = {
    id: createId(kind === 'logo' ? 'logo' : 'asset'),
    name: file.name || 'Uploaded Image',
    mimeType: file.type || 'image/png',
    dataUrl,
    width,
    height,
    sizeBytes: file.size,
    createdAt: Date.now(),
    kind,
  };
  await saveCanvasAsset(asset);
  return asset;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
