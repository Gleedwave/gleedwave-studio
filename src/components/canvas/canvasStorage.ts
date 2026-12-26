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
        const rawList = Array.isArray(req.result)
          ? (req.result as UploadedAsset[])
          : [];
        const hydrated = rawList.map((item) => {
          if (item.blob instanceof Blob && (item.mediaType === 'video' || item.mimeType?.startsWith('video/'))) {
            return {
              ...item,
              mediaType: 'video' as const,
              dataUrl: URL.createObjectURL(item.blob),
            };
          }
          return item;
        });
        resolve(hydrated.sort((a, b) => b.createdAt - a.createdAt));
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

export function isVideoFile(file: File): boolean {
  return (
    file.type.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)
  );
}

function measureVideo(
  url: string,
): Promise<{ width: number; height: number; durationSec: number; posterDataUrl?: string }> {
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'metadata';

    let settled = false;
    const finish = (posterDataUrl?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const w = vid.videoWidth || 1280;
      const h = vid.videoHeight || 720;
      const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
      vid.onloadeddata = null;
      vid.onloadedmetadata = null;
      vid.onerror = null;
      vid.removeAttribute('src');
      vid.load();
      resolve({ width: w, height: h, durationSec: dur, posterDataUrl });
    };

    const timer = window.setTimeout(() => finish(), 3500);

    vid.onloadeddata = () => {
      let posterDataUrl: string | undefined;
      try {
        const w = vid.videoWidth || 640;
        const h = vid.videoHeight || 360;
        const scale = Math.min(1, 320 / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(vid, 0, 0, c.width, c.height);
          posterDataUrl = c.toDataURL('image/jpeg', 0.78);
        }
      } catch {
        // Ignore poster capture failures
      }
      finish(posterDataUrl);
    };

    vid.onerror = () => finish();
    vid.src = url;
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
    mediaType: 'image',
  };
  await saveCanvasAsset(asset);
  return asset;
}

export async function ingestVideoFile(
  file: File,
  kind: 'upload' | 'logo' = 'upload',
): Promise<UploadedAsset> {
  const objectUrl = URL.createObjectURL(file);
  const { width, height, durationSec, posterDataUrl } = await measureVideo(objectUrl);
  const asset: UploadedAsset = {
    id: createId('vid'),
    name: file.name || 'Uploaded Video',
    mimeType: file.type || 'video/mp4',
    dataUrl: objectUrl,
    width,
    height,
    sizeBytes: file.size,
    createdAt: Date.now(),
    kind,
    mediaType: 'video',
    durationSec,
    posterDataUrl,
    blob: file,
  };
  // Persist video blobs up to 35 MB in IndexedDB so refreshes restore cleanly
  if (file.size <= 35 * 1024 * 1024) {
    await saveCanvasAsset(asset);
  }
  return asset;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
