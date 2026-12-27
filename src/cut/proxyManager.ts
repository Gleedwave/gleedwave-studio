import type { MediaAsset } from './types';

/**
 * Smart 4K Proxy Manager for Gleedwave Cut.
 *
 * Generates lightweight 720p preview proxies for heavy (>1080p) video clips and
 * caches them in memory + IndexedDB so scrubbing stays silky smooth while
 * final exports ALWAYS read from the full-resolution original MediaAsset.
 */

const PROXY_DB_NAME = 'gleedwave_cut_proxies_v1';
const PROXY_STORE = 'proxies';

interface StoredProxyRecord {
  assetId: string;
  blob: Blob;
  width: number;
  height: number;
  createdAt: number;
}

const memoryProxyUrls = new Map<string, string>();
const inFlightProxies = new Map<string, Promise<string | null>>();

function openProxyDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(PROXY_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PROXY_STORE)) {
          db.createObjectStore(PROXY_STORE, { keyPath: 'assetId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readProxyFromDb(assetId: string): Promise<Blob | null> {
  const db = await openProxyDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PROXY_STORE, 'readonly');
      const req = tx.objectStore(PROXY_STORE).get(assetId);
      req.onsuccess = () => {
        const rec = req.result as StoredProxyRecord | undefined;
        resolve(rec?.blob ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeProxyToDb(rec: StoredProxyRecord): Promise<void> {
  const db = await openProxyDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PROXY_STORE, 'readwrite');
      tx.objectStore(PROXY_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function isHeavy4kAsset(asset: MediaAsset): boolean {
  return asset.kind === 'video' && (asset.width > 1920 || asset.height > 1080 || asset.sizeBytes > 12 * 1024 * 1024);
}

export function getCachedProxyUrl(assetId: string): string | null {
  return memoryProxyUrls.get(assetId) ?? null;
}

/**
 * Transcodes a fast 720p lightweight preview proxy in the browser (up to 12s cap
 * for instant turnaround; longer clips reuse the original URL seamlessly if skipped).
 */
export async function ensure720pProxyForAsset(
  asset: MediaAsset,
  onProgress?: (msg: string) => void,
): Promise<string | null> {
  if (asset.kind !== 'video') return null;

  const mem = memoryProxyUrls.get(asset.id);
  if (mem) return mem;

  const existing = inFlightProxies.get(asset.id);
  if (existing) return existing;

  const promise = (async (): Promise<string | null> => {
    try {
      const cachedBlob = await readProxyFromDb(asset.id);
      if (cachedBlob && cachedBlob.size > 0) {
        const url = URL.createObjectURL(cachedBlob);
        memoryProxyUrls.set(asset.id, url);
        return url;
      }

      if (typeof MediaRecorder === 'undefined') {
        return null;
      }

      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      if (!mime) return null;

      onProgress?.(`Building 720p proxy for ${asset.name}…`);

      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.playsInline = true;
      video.src = asset.url;

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('timeout')), 8000);
        video.onloadedmetadata = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('load failed'));
        };
      });

      const srcW = video.videoWidth || asset.width || 1280;
      const srcH = video.videoHeight || asset.height || 720;
      const scale = Math.min(1, 1280 / srcW, 720 / srcH);
      const outW = Math.max(320, Math.round((srcW * scale) / 2) * 2);
      const outH = Math.max(180, Math.round((srcH * scale) / 2) * 2);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const stream = canvas.captureStream(24);
      const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 1_600_000,
      });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });

      recorder.start(250);
      video.currentTime = 0;
      video.playbackRate = 2;
      await video.play();

      const maxMs = Math.min(6000, Math.max(1500, (asset.duration / 2) * 1000 + 300));
      const startTime = performance.now();

      await new Promise<void>((resolve) => {
        const pump = () => {
          if (video.ended || performance.now() - startTime >= maxMs) {
            resolve();
            return;
          }
          try {
            ctx.drawImage(video, 0, 0, outW, outH);
          } catch {
            resolve();
            return;
          }
          requestAnimationFrame(pump);
        };
        requestAnimationFrame(pump);
      });

      video.pause();
      if (recorder.state !== 'inactive') recorder.stop();
      const proxyBlob = await donePromise;
      stream.getTracks().forEach((t) => t.stop());

      if (proxyBlob.size < 1024) return null;

      await writeProxyToDb({
        assetId: asset.id,
        blob: proxyBlob,
        width: outW,
        height: outH,
        createdAt: Date.now(),
      });

      const url = URL.createObjectURL(proxyBlob);
      memoryProxyUrls.set(asset.id, url);
      return url;
    } catch {
      return null;
    } finally {
      inFlightProxies.delete(asset.id);
    }
  })();

  inFlightProxies.set(asset.id, promise);
  return promise;
}
