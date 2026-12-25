export type HandoffToolId =
  | 'cut'
  | 'photo'
  | 'canvas'
  | 'audio'
  | 'stage'
  | 'board'
  | 'code';
export type HandoffInsertMode = 'replace' | 'background' | 'layer' | 'media';

export interface StudioHandoffPayload {
  id: string;
  sourceTool: HandoffToolId;
  targetTool: HandoffToolId;
  mode: HandoffInsertMode;
  name: string;
  mime: string;
  width?: number;
  height?: number;
  blob: Blob;
  createdAt: number;
}

const DB_NAME = 'gleedwave_studio_handoff_v1';
const STORE_NAME = 'handoffs';
const MAX_AGE_MS = 1000 * 60 * 30; // 30 min TTL for ephemeral transfers

// Fast in-memory cache so SPA route jumps complete instantaneously without waiting on IDB deserialization
const memoryCache = new Map<string, StudioHandoffPayload>();

function openHandoffDb(): Promise<IDBDatabase | null> {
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

function makeHandoffId(): string {
  return `ho-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Stores a Blob transfer in memory + IndexedDB and returns its handoff ID
 * for passing cleanly via `?handoff=<id>` route query params (zero download/re-upload).
 */
export async function createStudioHandoff(input: {
  sourceTool: HandoffToolId;
  targetTool: HandoffToolId;
  mode: HandoffInsertMode;
  name: string;
  blob: Blob;
  width?: number;
  height?: number;
}): Promise<string> {
  const id = makeHandoffId();
  const payload: StudioHandoffPayload = {
    id,
    sourceTool: input.sourceTool,
    targetTool: input.targetTool,
    mode: input.mode,
    name: input.name,
    mime: input.blob.type || 'image/png',
    width: input.width,
    height: input.height,
    blob: input.blob,
    createdAt: Date.now(),
  };

  memoryCache.set(id, payload);

  const db = await openHandoffDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(payload);
        // Opportunistically prune expired entries
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const val = cursor.value as StudioHandoffPayload | undefined;
          if (val && Date.now() - val.createdAt > MAX_AGE_MS) {
            cursor.delete();
          }
          cursor.continue();
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return id;
}

/**
 * Reads and consumes a handoff payload by ID (checks fast memory cache first, then IndexedDB).
 */
export async function consumeStudioHandoff(
  id: string,
): Promise<StudioHandoffPayload | null> {
  if (!id) return null;

  const mem = memoryCache.get(id);
  if (mem) {
    memoryCache.delete(id);
    const db = await openHandoffDb();
    if (db) {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
      } catch {
        // Ignore cleanup errors
      }
    }
    return mem;
  }

  const db = await openHandoffDb();
  if (!db) return null;

  return new Promise<StudioHandoffPayload | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const found = (getReq.result as StudioHandoffPayload | undefined) ?? null;
        if (found) {
          try {
            store.delete(id);
          } catch {
            // Ignore
          }
        }
        resolve(found);
      };
      getReq.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Builds a File object from a handoff payload so existing tool importers can ingest it directly.
 */
export function handoffPayloadToFile(payload: StudioHandoffPayload): File {
  const safeExt =
    payload.mime === 'image/jpeg'
      ? 'jpg'
      : payload.mime === 'image/webp'
        ? 'webp'
        : payload.mime === 'image/svg+xml'
          ? 'svg'
          : payload.mime.startsWith('video/webm')
            ? 'webm'
            : payload.mime.startsWith('video/mp4')
              ? 'mp4'
              : payload.mime.startsWith('audio/wav')
                ? 'wav'
                : payload.mime.startsWith('audio/webm')
                  ? 'webm'
                  : 'png';
  const hasExt = /\.[a-z0-9]{2,5}$/i.test(payload.name);
  const fileName = hasExt ? payload.name : `${payload.name}.${safeExt}`;
  return new File([payload.blob], fileName, {
    type: payload.mime || 'image/png',
    lastModified: payload.createdAt,
  });
}

export const DRIVE_API_ENDPOINT =
  (import.meta.env.VITE_DRIVE_API_URL as string | undefined)?.trim() ?? '';

/**
 * Uploads a rendered Blob to Gleedwave Drive / R2 when VITE_DRIVE_API_URL is configured,
 * or returns a graceful status message directing the user to drive.gleedwave.ai.
 */
export async function saveBlobToGleedwaveDrive(
  blob: Blob,
  fileName: string,
): Promise<{ ok: boolean; message: string; url?: string }> {
  if (!DRIVE_API_ENDPOINT) {
    return {
      ok: false,
      message:
        'Drive R2 endpoint not configured yet — connect VITE_DRIVE_API_URL or upload manually at drive.gleedwave.ai.',
      url: 'https://drive.gleedwave.ai',
    };
  }
  try {
    const form = new FormData();
    form.append('file', new File([blob], fileName, { type: blob.type || 'image/png' }));
    const res = await fetch(DRIVE_API_ENDPOINT, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      return {
        ok: false,
        message: `Drive upload returned HTTP ${res.status}.`,
      };
    }
    return {
      ok: true,
      message: `Saved "${fileName}" to Gleedwave Drive.`,
      url: 'https://drive.gleedwave.ai',
    };
  } catch {
    return {
      ok: false,
      message: 'Could not reach Drive R2 endpoint. Open drive.gleedwave.ai to check connection.',
      url: 'https://drive.gleedwave.ai',
    };
  }
}
