import type { AudioClip, MediaAsset, VideoClip } from './types';

const DB_NAME = 'gleedwave_cut_assets_v1';
const BLOB_STORE = 'asset_blobs';
const TIMELINE_STORE = 'timeline_clips';

interface StoredAssetRecord {
  id: string;
  name: string;
  kind: MediaAsset['kind'];
  blob: Blob;
  duration: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  sizeBytes: number;
  thumbnails: string[];
  waveform: number[];
  hasAudio?: boolean;
  linkedAudioAssetId?: string;
  folder?: string;
  favorite?: boolean;
  savedAt: number;
}

export interface StoredCutTimelineClips {
  projectId: string;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  assetIds: string[];
  updatedAt: number;
}

function openCutDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          db.createObjectStore(BLOB_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(TIMELINE_STORE)) {
          db.createObjectStore(TIMELINE_STORE, { keyPath: 'projectId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function persistCutAsset(asset: MediaAsset): Promise<void> {
  const db = await openCutDb();
  if (!db) return;
  const rec: StoredAssetRecord = {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    blob: asset.blob,
    duration: asset.duration,
    width: asset.width,
    height: asset.height,
    fps: asset.fps,
    codec: asset.codec,
    sizeBytes: asset.sizeBytes,
    thumbnails: asset.thumbnails ?? [],
    waveform: asset.waveform ?? [],
    hasAudio: asset.hasAudio,
    linkedAudioAssetId: asset.linkedAudioAssetId,
    folder: asset.folder,
    favorite: asset.favorite,
    savedAt: Date.now(),
  };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removePersistedCutAsset(assetId: string): Promise<void> {
  const db = await openCutDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).delete(assetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function persistCutTimelineSnapshot(
  snapshot: StoredCutTimelineClips,
): Promise<void> {
  const db = await openCutDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(TIMELINE_STORE, 'readwrite');
      tx.objectStore(TIMELINE_STORE).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function restoreCutTimelineSession(projectId: string): Promise<{
  assets: MediaAsset[];
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
} | null> {
  const db = await openCutDb();
  if (!db) return null;

  const snap = await new Promise<StoredCutTimelineClips | null>((resolve) => {
    try {
      const tx = db.transaction(TIMELINE_STORE, 'readonly');
      const req = tx.objectStore(TIMELINE_STORE).get(projectId);
      req.onsuccess = () =>
        resolve((req.result as StoredCutTimelineClips | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  if (!snap || !Array.isArray(snap.assetIds) || snap.assetIds.length === 0) {
    return null;
  }

  const assets: MediaAsset[] = [];
  for (const id of snap.assetIds) {
    const rec = await new Promise<StoredAssetRecord | null>((resolve) => {
      try {
        const tx = db.transaction(BLOB_STORE, 'readonly');
        const req = tx.objectStore(BLOB_STORE).get(id);
        req.onsuccess = () =>
          resolve((req.result as StoredAssetRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (rec && rec.blob) {
      assets.push({
        id: rec.id,
        name: rec.name,
        kind: rec.kind,
        blob: rec.blob,
        url: URL.createObjectURL(rec.blob),
        duration: rec.duration,
        width: rec.width,
        height: rec.height,
        fps: rec.fps,
        codec: rec.codec,
        sizeBytes: rec.sizeBytes,
        thumbnails: rec.thumbnails ?? [],
        waveform: rec.waveform ?? [],
        hasAudio: rec.hasAudio,
        linkedAudioAssetId: rec.linkedAudioAssetId,
        folder: rec.folder,
        favorite: rec.favorite,
      });
    }
  }

  const validAssetIds = new Set(assets.map((a) => a.id));
  return {
    assets,
    v1Clips: (snap.v1Clips ?? []).filter((c) => validAssetIds.has(c.mediaId)),
    v2Clips: (snap.v2Clips ?? []).filter((c) => validAssetIds.has(c.mediaId)),
    a1Clips: (snap.a1Clips ?? []).filter((c) => validAssetIds.has(c.mediaId)),
    a2Clips: (snap.a2Clips ?? []).filter((c) => validAssetIds.has(c.mediaId)),
  };
}
