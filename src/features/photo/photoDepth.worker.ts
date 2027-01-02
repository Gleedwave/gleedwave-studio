/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for client-side AI Lens Blur depth estimation
 * using Depth Anything V2 Small (quantized) via `@huggingface/transformers`.
 *
 * - Lazy-loaded ONLY when the user enables/opens Lens Blur on `/photo`.
 * - Auto-selects WebGPU (`device: 'webgpu'`) with clean fallback to multi-threaded WASM (`device: 'wasm'`).
 * - Persists downloaded model weights in Cache API with IndexedDB fallback so weights download once.
 * - Caches normalized `Float32Array` depth maps keyed by `${imageKey}:${width}x${height}`.
 */

import {
  AutoImageProcessor,
  AutoModelForDepthEstimation,
  RawImage,
  env,
  type ProgressInfo,
  type Tensor,
} from '@huggingface/transformers';

const R2_MODELS_BASE = 'https://templates.gleedwave.ai/models/';
const MODEL_ID = 'depth-anything-v2-small';
const CACHE_NAME = 'gleedwave-photo-depth-v2';
const IDB_NAME = 'gleedwave-photo-depth-idb';
const IDB_STORE = 'model-files';

export type DepthBackend = 'webgpu' | 'wasm';
export type DepthProgressStage = 'loading-model' | 'analyzing' | 'ready';

export type DepthWorkerRequest =
  | {
      type: 'estimate';
      id: number;
      imageKey: string;
      width: number;
      height: number;
      rgba: ArrayBuffer;
    }
  | {
      type: 'cancel';
      id: number;
    }
  | {
      type: 'clear-cache';
      id: number;
    };

export interface DepthWorkerProgressEvent {
  type: 'progress';
  id: number;
  stage: DepthProgressStage;
  percent: number;
  message: string;
  backend?: DepthBackend;
}

export interface DepthWorkerResultEvent {
  type: 'result';
  id: number;
  imageKey: string;
  width: number;
  height: number;
  /** Normalized depth map in [0..1] (0 = far background, 1 = near foreground) */
  depth: ArrayBuffer;
  backend: DepthBackend;
  cached: boolean;
  elapsedMs: number;
}

export interface DepthWorkerClearResult {
  type: 'clear-result';
  id: number;
}

export interface DepthWorkerErrorEvent {
  type: 'error';
  id: number;
  error: string;
  code?: 'MODEL_UNAVAILABLE' | 'REMOTE_HOST_BLOCKED' | 'CANCELLED' | 'INFERENCE_ERROR';
  cancelled?: boolean;
}

export type DepthWorkerResponse =
  | DepthWorkerProgressEvent
  | DepthWorkerResultEvent
  | DepthWorkerClearResult
  | DepthWorkerErrorEvent;

interface StoredIdbEntry {
  buffer: ArrayBuffer;
  contentType: string;
  status: number;
}

interface DepthProcessorInstance {
  (image: RawImage): Promise<{ pixel_values: Tensor }>;
}

interface DepthModelInstance {
  (inputs: { pixel_values: Tensor }): Promise<{ predicted_depth: Tensor }>;
}

let envConfigured = false;
let activeBackend: DepthBackend | null = null;
let loadedModel: DepthModelInstance | null = null;
let loadedProcessor: DepthProcessorInstance | null = null;
let modelLoadPromise: Promise<{
  model: DepthModelInstance;
  processor: DepthProcessorInstance;
  backend: DepthBackend;
}> | null = null;

const depthCache = new Map<
  string,
  { width: number; height: number; depth: Float32Array; backend: DepthBackend }
>();
const cancelledIds = new Set<number>();

// ============================================================
// Cache API + IndexedDB Hybrid Model Cache
// ============================================================

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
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

async function readIdbResponse(key: string): Promise<Response | undefined> {
  const db = await openIdb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const entry = req.result as StoredIdbEntry | undefined;
        if (entry && entry.buffer instanceof ArrayBuffer && entry.buffer.byteLength > 0) {
          resolve(
            new Response(entry.buffer, {
              status: entry.status || 200,
              headers: {
                'Content-Type': entry.contentType || 'application/octet-stream',
                'Content-Length': String(entry.buffer.byteLength),
              },
            }),
          );
          return;
        }
        resolve(undefined);
      };
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function writeIdbResponse(key: string, response: Response): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  try {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) return;
    const entry: StoredIdbEntry = {
      buffer,
      contentType: response.headers.get('Content-Type') || 'application/octet-stream',
      status: response.status || 200,
    };
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(entry, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Ignore storage quota errors
  }
}

function createHybridModelCache() {
  return {
    async match(request: string): Promise<Response | undefined> {
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(CACHE_NAME);
          const hit = await cache.match(request);
          if (hit && hit.ok) return hit;
        } catch {
          // Fall through to IndexedDB
        }
      }
      return readIdbResponse(request);
    },
    async put(request: string, response: Response): Promise<void> {
      let storedInCacheApi = false;
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
          storedInCacheApi = true;
        } catch {
          storedInCacheApi = false;
        }
      }
      if (!storedInCacheApi) {
        await writeIdbResponse(request, response.clone());
      }
    },
    async delete(request: string): Promise<boolean> {
      let deleted = false;
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(CACHE_NAME);
          deleted = await cache.delete(request);
        } catch {
          // Ignore
        }
      }
      const db = await openIdb();
      if (db) {
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).delete(request);
            tx.oncomplete = () => {
              deleted = true;
              resolve();
            };
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }
      return deleted;
    },
  };
}

// ============================================================
// Environment, Fetch Guard & Backend Setup (R2-Only)
// ============================================================

class DepthModelUnavailableError extends Error {
  readonly code = 'MODEL_UNAVAILABLE' as const;

  constructor(message: string) {
    super(message);
    this.name = 'DepthModelUnavailableError';
  }
}

class BlockedRemoteHostError extends Error {
  readonly code = 'REMOTE_HOST_BLOCKED' as const;

  constructor(url: string) {
    super(`Blocked external model host request (${url}). Models must load from Gleedwave R2.`);
    this.name = 'BlockedRemoteHostError';
  }
}

let fetchGuardInstalled = false;

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'huggingface.co' ||
    h.endsWith('.huggingface.co') ||
    h === 'hf.co' ||
    h.endsWith('.hf.co') ||
    h === 'cdn.jsdelivr.net'
  );
}

function installR2OnlyFetchGuard(): void {
  if (fetchGuardInstalled) return;
  fetchGuardInstalled = true;
  const nativeFetch = self.fetch.bind(self);
  const r2Host = new URL(R2_MODELS_BASE).host.toLowerCase();

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    try {
      const parsed = new URL(rawUrl, self.location.origin);
      if (isBlockedHostname(parsed.hostname)) {
        throw new BlockedRemoteHostError(rawUrl);
      }
      if (parsed.host.toLowerCase() === r2Host) {
        const corsInit: RequestInit = {
          ...init,
          mode: 'cors',
          credentials: 'omit',
        };
        return input instanceof Request
          ? nativeFetch(new Request(input, corsInit))
          : nativeFetch(input, corsInit);
      }
    } catch (err) {
      if (err instanceof BlockedRemoteHostError) throw err;
    }

    return nativeFetch(input, init);
  };
}

function configureTransformersEnv(): void {
  installR2OnlyFetchGuard();
  if (envConfigured) return;
  envConfigured = true;

  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = R2_MODELS_BASE;
  env.useBrowserCache = true;
  env.useCustomCache = true;
  env.customCache = createHybridModelCache();
  env.useWasmCache = true;
  env.cacheKey = CACHE_NAME;

  if (env.backends?.onnx?.wasm) {
    const hw =
      typeof self.navigator?.hardwareConcurrency === 'number'
        ? self.navigator.hardwareConcurrency
        : 2;
    env.backends.onnx.wasm.proxy = false;
    const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(self.navigator?.userAgent || '');
    const maxThreads = isMobile ? 2 : 4;
    env.backends.onnx.wasm.numThreads = self.crossOriginIsolated
      ? Math.min(maxThreads, Math.max(1, hw))
      : 1;
    env.backends.onnx.wasm.wasmPaths = {
      mjs: `${self.location.origin}/ort/ort-wasm-simd-threaded.asyncify.mjs`,
      wasm: `${R2_MODELS_BASE}ort/ort-wasm-simd-threaded.asyncify.wasm`,
    };
  }
}

async function verifyR2DepthModelAvailable(): Promise<void> {
  const configUrl = `${R2_MODELS_BASE}${MODEL_ID}/config.json`;
  try {
    const res = await self.fetch(configUrl, {
      method: 'HEAD',
      mode: 'cors',
      credentials: 'omit',
    });
    if (!res.ok) {
      throw new DepthModelUnavailableError(
        'AI depth model (Depth Anything V2) is not currently mirrored on Gleedwave R2. Using radial lens blur fallback.',
      );
    }
  } catch (err) {
    if (err instanceof DepthModelUnavailableError || err instanceof BlockedRemoteHostError) {
      throw err;
    }
    throw new DepthModelUnavailableError(
      'Unable to reach AI depth model on Gleedwave R2. Using radial lens blur fallback.',
    );
  }
}

async function detectWebGpu(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & {
      gpu?: {
        requestAdapter: (opts?: { powerPreference?: string }) => Promise<unknown | null>;
      };
    };
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
    return Boolean(adapter);
  } catch {
    return false;
  }
}

function postProgress(
  id: number,
  stage: DepthProgressStage,
  percent: number,
  message: string,
  backend?: DepthBackend,
): void {
  if (cancelledIds.has(id)) return;
  const msg: DepthWorkerProgressEvent = {
    type: 'progress',
    id,
    stage,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    message,
    backend,
  };
  self.postMessage(msg);
}

function throwIfCancelled(id: number): void {
  if (cancelledIds.has(id)) {
    const err = new Error('Lens blur depth request cancelled');
    err.name = 'AbortError';
    throw err;
  }
}

function disposeTensor(tensor: Tensor | null | undefined): void {
  if (!tensor) return;
  const maybeDisposable = tensor as Tensor & { dispose?: () => void };
  try {
    maybeDisposable.dispose?.();
  } catch {
    // Ignore
  }
}

async function loadModelWithBackend(
  reqId: number,
  backend: DepthBackend,
): Promise<{
  model: DepthModelInstance;
  processor: DepthProcessorInstance;
  backend: DepthBackend;
}> {
  const fileProgress = new Map<string, { loaded: number; total: number }>();

  const progressCallback = (info: ProgressInfo) => {
    if (cancelledIds.has(reqId)) return;
    if (info.status === 'progress' && info.file) {
      fileProgress.set(info.file, {
        loaded: info.loaded ?? 0,
        total: info.total ?? 0,
      });
      let sumLoaded = 0;
      let sumTotal = 0;
      for (const entry of fileProgress.values()) {
        sumLoaded += entry.loaded;
        sumTotal += entry.total;
      }
      const ratio = sumTotal > 0 ? Math.min(1, sumLoaded / sumTotal) : 0.5;
      const pct = Math.min(99, Math.round(ratio * 100));
      postProgress(
        reqId,
        'loading-model',
        5 + ratio * 75,
        `Preparing lens blur (one-time)... ${pct}%`,
        backend,
      );
    } else if (info.status === 'initiate') {
      postProgress(reqId, 'loading-model', 6, 'Preparing lens blur (one-time)...', backend);
    }
  };

  const [processor, model] = await Promise.all([
    AutoImageProcessor.from_pretrained(MODEL_ID, {
      progress_callback: progressCallback,
    }) as Promise<unknown> as Promise<DepthProcessorInstance>,
    AutoModelForDepthEstimation.from_pretrained(MODEL_ID, {
      device: backend,
      dtype: 'q8',
      progress_callback: progressCallback,
    }) as Promise<unknown> as Promise<DepthModelInstance>,
  ]);

  return { model, processor, backend };
}

async function ensureModelLoaded(reqId: number): Promise<{
  model: DepthModelInstance;
  processor: DepthProcessorInstance;
  backend: DepthBackend;
}> {
  if (loadedModel && loadedProcessor && activeBackend) {
    return { model: loadedModel, processor: loadedProcessor, backend: activeBackend };
  }

  if (modelLoadPromise) {
    return modelLoadPromise;
  }

  configureTransformersEnv();

  modelLoadPromise = (async () => {
    postProgress(reqId, 'loading-model', 3, 'Preparing lens blur (one-time)...');
    await verifyR2DepthModelAvailable();
    const canWebGpu = await detectWebGpu();

    if (canWebGpu) {
      try {
        const res = await loadModelWithBackend(reqId, 'webgpu');
        loadedModel = res.model;
        loadedProcessor = res.processor;
        activeBackend = 'webgpu';
        return res;
      } catch (err) {
        if (err instanceof DepthModelUnavailableError || err instanceof BlockedRemoteHostError) {
          throw err;
        }
        // Fall back cleanly to WASM
      }
    }

    const res = await loadModelWithBackend(reqId, 'wasm');
    loadedModel = res.model;
    loadedProcessor = res.processor;
    activeBackend = 'wasm';
    return res;
  })();

  try {
    return await modelLoadPromise;
  } catch (err) {
    modelLoadPromise = null;
    throw err;
  }
}

/**
 * Resamples predicted depth tensor to target (dstW x dstH) via bilinear interpolation
 * and normalizes values to [0..1] (0 = far background, 1 = near foreground).
 */
function normalizeAndResizeDepth(
  tensor: Tensor,
  dstW: number,
  dstH: number,
): Float32Array {
  const dims = tensor.dims;
  const srcH = dims.length === 3 ? dims[1] : dims.length === 4 ? dims[2] : dims[0];
  const srcW = dims.length === 3 ? dims[2] : dims.length === 4 ? dims[3] : dims[1];
  const raw = tensor.data as Float32Array;

  let minVal = Infinity;
  let maxVal = -Infinity;
  const srcLen = srcW * srcH;
  for (let i = 0; i < srcLen; i += 1) {
    const v = raw[i];
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }
  const invSpan = maxVal > minVal + 1e-6 ? 1 / (maxVal - minVal) : 0;

  const out = new Float32Array(dstW * dstH);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y += 1) {
    const fy = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(fy)));
    const y1 = Math.min(srcH - 1, y0 + 1);
    const wy = Math.max(0, fy - y0);
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = y * dstW;

    for (let x = 0; x < dstW; x += 1) {
      const fx = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(fx)));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const wx = Math.max(0, fx - x0);

      const v00 = raw[row0 + x0];
      const v10 = raw[row0 + x1];
      const v01 = raw[row1 + x0];
      const v11 = raw[row1 + x1];

      const top = v00 + (v10 - v00) * wx;
      const bot = v01 + (v11 - v01) * wx;
      const val = top + (bot - top) * wy;
      const norm = invSpan > 0 ? (val - minVal) * invSpan : 0.5;
      out[dstRow + x] = norm < 0 ? 0 : norm > 1 ? 1 : norm;
    }
  }

  return out;
}

async function handleEstimate(
  req: Extract<DepthWorkerRequest, { type: 'estimate' }>,
): Promise<void> {
  const t0 = performance.now();
  const cacheKey = `${req.imageKey}:${req.width}x${req.height}`;

  const hit = depthCache.get(cacheKey);
  if (hit) {
    const copy = new Float32Array(hit.depth);
    const res: DepthWorkerResultEvent = {
      type: 'result',
      id: req.id,
      imageKey: req.imageKey,
      width: hit.width,
      height: hit.height,
      depth: copy.buffer,
      backend: hit.backend,
      cached: true,
      elapsedMs: Math.round(performance.now() - t0),
    };
    self.postMessage(res, [copy.buffer]);
    return;
  }

  let { model, processor, backend } = await ensureModelLoaded(req.id);
  throwIfCancelled(req.id);

  postProgress(req.id, 'analyzing', 86, 'Analyzing depth...', backend);

  const rgbaView = new Uint8ClampedArray(req.rgba);
  const rawImage = new RawImage(rgbaView, req.width, req.height, 4).rgb();
  const processed = await processor(rawImage);
  throwIfCancelled(req.id);

  let output: { predicted_depth: Tensor };
  try {
    output = await model({ pixel_values: processed.pixel_values });
  } catch (err) {
    if (backend === 'webgpu') {
      const prevModel = loadedModel as (DepthModelInstance & { dispose?: () => Promise<void> }) | null;
      loadedModel = null;
      loadedProcessor = null;
      activeBackend = null;
      modelLoadPromise = null;
      try {
        await prevModel?.dispose?.();
      } catch {
        // Ignore disposal error
      }
      const wasmRes = await loadModelWithBackend(req.id, 'wasm');
      model = wasmRes.model;
      processor = wasmRes.processor;
      backend = 'wasm';
      loadedModel = model;
      loadedProcessor = processor;
      activeBackend = 'wasm';
      throwIfCancelled(req.id);
      output = await model({ pixel_values: processed.pixel_values });
    } else {
      disposeTensor(processed.pixel_values);
      throw err;
    }
  } finally {
    disposeTensor(processed.pixel_values);
  }

  throwIfCancelled(req.id);

  const depth = normalizeAndResizeDepth(output.predicted_depth, req.width, req.height);
  disposeTensor(output.predicted_depth);

  // Keep bounded cache of recent depth maps (tighter on mobile/iOS Safari)
  const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(self.navigator?.userAgent || '');
  const maxCacheEntries = isMobile ? 2 : 4;
  while (depthCache.size >= maxCacheEntries) {
    const oldestKey = depthCache.keys().next().value;
    if (oldestKey) depthCache.delete(oldestKey);
    else break;
  }
  depthCache.set(cacheKey, { width: req.width, height: req.height, depth, backend });

  console.info(`[Photo LensBlur] backend=depth:${backend}`, {
    modelId: MODEL_ID,
    width: req.width,
    height: req.height,
    elapsedMs: Math.round(performance.now() - t0),
  });

  const copy = new Float32Array(depth);
  const res: DepthWorkerResultEvent = {
    type: 'result',
    id: req.id,
    imageKey: req.imageKey,
    width: req.width,
    height: req.height,
    depth: copy.buffer,
    backend,
    cached: false,
    elapsedMs: Math.round(performance.now() - t0),
  };
  self.postMessage(res, [copy.buffer]);
}

let workQueue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<DepthWorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req.type !== 'string') return;

  if (req.type === 'cancel') {
    cancelledIds.add(req.id);
    return;
  }

  if (req.type === 'clear-cache') {
    workQueue = workQueue.then(() => {
      depthCache.clear();
      const res: DepthWorkerClearResult = { type: 'clear-result', id: req.id };
      self.postMessage(res);
    });
    return;
  }

  workQueue = workQueue.then(async () => {
    if (cancelledIds.has(req.id)) {
      cancelledIds.delete(req.id);
      const errMsg: DepthWorkerErrorEvent = {
        type: 'error',
        id: req.id,
        error: 'Lens blur depth request cancelled',
        cancelled: true,
      };
      self.postMessage(errMsg);
      return;
    }

    try {
      if (req.type === 'estimate') {
        await handleEstimate(req);
      }
    } catch (err) {
      const isCancelled =
        cancelledIds.has(req.id) || (err instanceof Error && err.name === 'AbortError');
      const rawMsg = err instanceof Error ? err.message : String(err);
      const isMissing =
        err instanceof DepthModelUnavailableError ||
        (err instanceof Error && err.name === 'ModelFileNotFoundError') ||
        /404|not found|could not locate file/i.test(rawMsg);
      const code: DepthWorkerErrorEvent['code'] = isCancelled
        ? 'CANCELLED'
        : err instanceof BlockedRemoteHostError
          ? 'REMOTE_HOST_BLOCKED'
          : isMissing
            ? 'MODEL_UNAVAILABLE'
            : 'INFERENCE_ERROR';
      const errMsg: DepthWorkerErrorEvent = {
        type: 'error',
        id: req.id,
        code,
        error: isMissing
          ? 'AI depth model (Depth Anything V2) is not currently mirrored on Gleedwave R2. Using radial lens blur fallback.'
          : rawMsg,
        cancelled: isCancelled,
      };
      self.postMessage(errMsg);
    } finally {
      cancelledIds.delete(req.id);
    }
  });
};
