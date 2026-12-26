const DB_NAME = 'gleedwave_audio_studio_assets_v1';
const STORE_NAME = 'blobs';

export interface StoredAudioAsset {
  id: string;
  name: string;
  mime: string;
  blob: Blob;
  durationSec: number;
  peaks: number[];
  updatedAt: number;
}

const blobMemoryCache = new Map<string, StoredAudioAsset>();
const decodedBufferCache = new Map<string, AudioBuffer>();

function openAssetDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 64): number[] {
  const count = Math.max(8, Math.min(256, bars));
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / count));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < count; i += 1) {
    const start = i * blockSize;
    const end = Math.min(data.length, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += step) {
      const a = Math.abs(data[j]);
      if (a > peak) peak = a;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Number(Math.max(0.08, Math.min(1, p / maxPeak)).toFixed(3)));
}

export async function saveAudioAsset(
  asset: StoredAudioAsset,
  decodedBuffer?: AudioBuffer,
): Promise<void> {
  blobMemoryCache.set(asset.id, asset);
  if (decodedBuffer) {
    decodedBufferCache.set(asset.id, decodedBuffer);
  }

  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(asset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadAudioAsset(id: string): Promise<StoredAudioAsset | null> {
  const mem = blobMemoryCache.get(id);
  if (mem) return mem;

  const db = await openAssetDb();
  if (!db) return null;

  return new Promise<StoredAudioAsset | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const found = (req.result as StoredAudioAsset | undefined) ?? null;
        if (found) blobMemoryCache.set(id, found);
        resolve(found);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function getCachedAudioBuffer(id: string): AudioBuffer | undefined {
  return decodedBufferCache.get(id);
}

export function setCachedAudioBuffer(id: string, buffer: AudioBuffer): void {
  decodedBufferCache.set(id, buffer);
}

export async function decodeAudioAsset(
  id: string,
  ctx: BaseAudioContext,
): Promise<AudioBuffer | null> {
  const cached = decodedBufferCache.get(id);
  if (cached) return cached;

  const stored = await loadAudioAsset(id);
  if (!stored) return null;

  try {
    const arr = await stored.blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    decodedBufferCache.set(id, decoded);
    return decoded;
  } catch {
    return null;
  }
}

export async function decodeBlobToAudioBuffer(
  blob: Blob,
  ctx: BaseAudioContext,
): Promise<AudioBuffer> {
  const arr = await blob.arrayBuffer();
  return ctx.decodeAudioData(arr.slice(0));
}
