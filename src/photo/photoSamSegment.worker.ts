/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for client-side Click-to-Select object/person
 * segmentation using SlimSAM (`Xenova/slimsam-77-uniform`) via `@huggingface/transformers`.
 *
 * Design guarantees:
 *  - Lazy-loaded: spawned and initialized ONLY when the user enters Click-to-Select
 *    mode or clicks the image. Zero network requests on initial `/photo` load.
 *  - Backend selection: prefers WebGPU (`device: 'webgpu'`) with automatic fallback
 *    to multi-threaded WASM (`device: 'wasm'`) while respecting COOP/COEP
 *    (`self.crossOriginIsolated === true`).
 *  - Persistent caching: caches model weights in the browser Cache API with an
 *    IndexedDB fallback so the model is only downloaded once.
 *  - Image embedding cache: caches `(image_embeddings, image_positional_embeddings)`
 *    keyed by `imageKey` + dimensions so repeated clicks on the same photo run only
 *    the lightweight prompt encoder + mask decoder in milliseconds.
 */

import {
  AutoProcessor,
  RawImage,
  Sam2Model,
  Tensor,
  env,
  type ProgressInfo,
} from '@huggingface/transformers';

const R2_MODELS_BASE = 'https://templates.gleedwave.ai/models/';
const MODEL_ID = 'sam2.1-hiera-tiny-ONNX';
const CACHE_NAME = 'gleedwave-photo-sam-v2';
const IDB_NAME = 'gleedwave-photo-sam-idb';
const IDB_STORE = 'model-files';

export type SamBackend = 'webgpu' | 'wasm';
export type SamSelectionGranularity = 'part' | 'object' | 'whole';

export interface SamMaskCandidate {
  index: number;
  area: number;
  areaFraction: number;
  iouScore: number;
}

export type SamProgressStage =
  | 'loading-model'
  | 'encoding'
  | 'decoding'
  | 'ready';

export interface SamNormalizedPoint {
  /** Normalized horizontal coordinate in [0, 1] */
  x: number;
  /** Normalized vertical coordinate in [0, 1] */
  y: number;
  /** 1 = positive (include object), 0 = negative (exclude region) */
  label: 1 | 0;
}

export type SamWorkerRequest =
  | {
      type: 'warmup';
      id: number;
    }
  | {
      type: 'encode';
      id: number;
      imageKey: string;
      width: number;
      height: number;
      rgba: ArrayBuffer;
    }
  | {
      type: 'segment';
      id: number;
      imageKey?: string;
      points: SamNormalizedPoint[];
      /** Granularity preference: 'whole' (default, full person/object), 'object', or 'part'. */
      selectionGranularity?: SamSelectionGranularity;
      /** Morphological dilation radius in pixels before feathering (default 3 px to prevent edge halos). */
      dilateRadius?: number;
      /** Feather radius in pixels (0 = crisp binary mask, default = 2 px). */
      featherRadius?: number;
      /** Mask binarization threshold in logit space. Defaults to 0.0. */
      maskThreshold?: number;
    }
  | {
      type: 'cancel';
      id: number;
    }
  | {
      type: 'clear-cache';
      id: number;
    };

export interface SamWorkerProgressEvent {
  type: 'progress';
  id: number;
  stage: SamProgressStage;
  percent: number;
  message: string;
  backend?: SamBackend;
}

export interface SamWorkerWarmupResult {
  type: 'warmup-result';
  id: number;
  backend: SamBackend;
  modelId: string;
  elapsedMs: number;
}

export interface SamWorkerEncodeResult {
  type: 'encode-result';
  id: number;
  imageKey: string;
  width: number;
  height: number;
  cached: boolean;
  backend: SamBackend;
  elapsedMs: number;
}

export interface SamWorkerSegmentResult {
  type: 'segment-result';
  id: number;
  imageKey: string;
  width: number;
  height: number;
  maskImageData: ImageData;
  iouScore: number;
  selectedMaskIndex: number;
  candidates: SamMaskCandidate[];
  backend: SamBackend;
  elapsedMs: number;
}

export interface SamWorkerClearResult {
  type: 'clear-result';
  id: number;
}

export interface SamWorkerErrorEvent {
  type: 'error';
  id: number;
  error: string;
  cancelled?: boolean;
}

export type SamWorkerResponse =
  | SamWorkerProgressEvent
  | SamWorkerWarmupResult
  | SamWorkerEncodeResult
  | SamWorkerSegmentResult
  | SamWorkerClearResult
  | SamWorkerErrorEvent;

interface StoredIdbEntry {
  buffer: ArrayBuffer;
  contentType: string;
  status: number;
}

interface SamProcessorInstance {
  (image: RawImage): Promise<{
    pixel_values: Tensor;
    original_sizes: [number, number][];
    reshaped_input_sizes: [number, number][];
  }>;
  post_process_masks(
    masks: Tensor,
    original_sizes: [number, number][],
    reshaped_input_sizes: [number, number][],
    options?: {
      mask_threshold?: number;
      binarize?: boolean;
    },
  ): Promise<Tensor[]>;
}

interface CachedImageEmbedding {
  cacheKey: string;
  imageKey: string;
  width: number;
  height: number;
  originalSizes: [number, number][];
  reshapedInputSizes: [number, number][];
  embeddings: Record<string, Tensor>;
}

let envConfigured = false;
let activeBackend: SamBackend | null = null;
let loadedModel: Sam2Model | null = null;
let loadedProcessor: SamProcessorInstance | null = null;
let modelLoadPromise: Promise<{
  model: Sam2Model;
  processor: SamProcessorInstance;
  backend: SamBackend;
}> | null = null;
let cachedEmbedding: CachedImageEmbedding | null = null;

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
    // Ignore storage quota or serialization errors; runtime will still proceed.
  }
}

function createHybridModelCache(): NonNullable<typeof env.customCache> {
  return {
    async match(request: string): Promise<Response | undefined> {
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(CACHE_NAME);
          const hit = await cache.match(request);
          if (hit && hit.ok) {
            return hit;
          }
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
// Environment & Backend Detection
// ============================================================

function configureTransformersEnv(): void {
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
    const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(self.navigator?.userAgent || '');
    const maxThreads = isMobile ? 2 : 4;
    env.backends.onnx.wasm.proxy = false;
    // Respect COOP/COEP cross-origin isolation for multi-threaded WASM SIMD.
    env.backends.onnx.wasm.numThreads = self.crossOriginIsolated
      ? Math.min(maxThreads, Math.max(1, hw))
      : 1;
    env.backends.onnx.wasm.wasmPaths = {
      mjs: `${self.location.origin}/ort/ort-wasm-simd-threaded.asyncify.mjs`,
      wasm: `${R2_MODELS_BASE}ort/ort-wasm-simd-threaded.asyncify.wasm`,
    };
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
  stage: SamProgressStage,
  percent: number,
  message: string,
  backend?: SamBackend,
): void {
  if (cancelledIds.has(id)) return;
  const msg: SamWorkerProgressEvent = {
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
    const err = new Error('Smart select request cancelled');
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
    // Ignore disposal errors
  }
}

function clearCachedEmbedding(): void {
  if (!cachedEmbedding) return;
  for (const tensor of Object.values(cachedEmbedding.embeddings)) {
    disposeTensor(tensor);
  }
  cachedEmbedding = null;
}

// ============================================================
// Lazy Model Loading (WebGPU primary -> WASM fallback)
// ============================================================

async function ensureModelLoaded(
  reqId: number,
): Promise<{
  model: Sam2Model;
  processor: SamProcessorInstance;
  backend: SamBackend;
}> {
  if (loadedModel && loadedProcessor && activeBackend) {
    return {
      model: loadedModel,
      processor: loadedProcessor,
      backend: activeBackend,
    };
  }

  if (modelLoadPromise) {
    postProgress(
      reqId,
      'loading-model',
      25,
      'Preparing smart select (one-time)...',
      activeBackend ?? undefined,
    );
    return modelLoadPromise;
  }

  configureTransformersEnv();

  modelLoadPromise = (async () => {
    const hasWebGpu = await detectWebGpu();
    const preferredDevice: SamBackend = hasWebGpu ? 'webgpu' : 'wasm';

    postProgress(
      reqId,
      'loading-model',
      5,
      'Preparing smart select (one-time)...',
      preferredDevice,
    );

    const fileProgress = new Map<string, { loaded: number; total: number }>();

    const onDownloadProgress = (info: ProgressInfo) => {
      if (info.status === 'progress' || info.status === 'done') {
        const key = info.file || 'model';
        const loaded = 'loaded' in info && typeof info.loaded === 'number' ? info.loaded : 0;
        const total = 'total' in info && typeof info.total === 'number' ? info.total : 0;
        if (total > 0) {
          fileProgress.set(key, {
            loaded: info.status === 'done' ? total : loaded,
            total,
          });
        }
        let sumLoaded = 0;
        let sumTotal = 0;
        for (const entry of fileProgress.values()) {
          sumLoaded += entry.loaded;
          sumTotal += entry.total;
        }
        const ratio =
          sumTotal > 0
            ? sumLoaded / sumTotal
            : 'progress' in info && typeof info.progress === 'number'
              ? info.progress / 100
              : 0.2;
        postProgress(
          reqId,
          'loading-model',
          8 + ratio * 82,
          'Preparing smart select (one-time)...',
          activeBackend ?? preferredDevice,
        );
      }
    };

    const processor = (await AutoProcessor.from_pretrained(MODEL_ID, {
      progress_callback: onDownloadProgress,
    })) as unknown as SamProcessorInstance;

    let model: Sam2Model;
    let resolvedBackend: SamBackend = preferredDevice;

    if (preferredDevice === 'webgpu') {
      try {
        model = (await Sam2Model.from_pretrained(MODEL_ID, {
          device: 'webgpu',
          dtype: 'fp16',
          progress_callback: onDownloadProgress,
        })) as Sam2Model;
        resolvedBackend = 'webgpu';
      } catch {
        // Cleanly fall back to WASM if WebGPU session creation fails on this GPU/driver.
        resolvedBackend = 'wasm';
        postProgress(
          reqId,
          'loading-model',
          75,
          'Preparing smart select (one-time)...',
          'wasm',
        );
        model = (await Sam2Model.from_pretrained(MODEL_ID, {
          device: 'wasm',
          dtype: 'q8',
          progress_callback: onDownloadProgress,
        })) as Sam2Model;
      }
    } else {
      model = (await Sam2Model.from_pretrained(MODEL_ID, {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: onDownloadProgress,
      })) as Sam2Model;
    }

    loadedModel = model;
    loadedProcessor = processor;
    activeBackend = resolvedBackend;

    postProgress(reqId, 'ready', 100, 'Detecting object...', resolvedBackend);
    return { model, processor, backend: resolvedBackend };
  })();

  try {
    return await modelLoadPromise;
  } catch (err) {
    modelLoadPromise = null;
    throw err;
  }
}

async function fallbackToWasmModel(reqId: number): Promise<{
  model: Sam2Model;
  processor: SamProcessorInstance;
  backend: SamBackend;
}> {
  clearCachedEmbedding();
  if (loadedModel) {
    try {
      await loadedModel.dispose();
    } catch {
      // Ignore disposal errors
    }
  }
  loadedModel = null;
  activeBackend = 'wasm';

  postProgress(reqId, 'loading-model', 60, 'Preparing smart select (one-time)...', 'wasm');

  const processor =
    loadedProcessor ??
    ((await AutoProcessor.from_pretrained(MODEL_ID)) as unknown as SamProcessorInstance);

  const model = (await Sam2Model.from_pretrained(MODEL_ID, {
    device: 'wasm',
    dtype: 'q8',
  })) as Sam2Model;

  loadedModel = model;
  loadedProcessor = processor;
  activeBackend = 'wasm';
  modelLoadPromise = Promise.resolve({ model, processor, backend: 'wasm' });

  return { model, processor, backend: 'wasm' };
}

// ============================================================
// Mask Post-Processing (Binary + Optional Separable Feathering)
// ============================================================

function featherAlphaMask(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Uint8ClampedArray {
  const r = Math.max(0, Math.min(8, Math.round(radius)));
  if (r <= 0 || width <= 2 || height <= 2) return alpha;

  const temp = new Uint8ClampedArray(alpha.length);
  const out = new Uint8ClampedArray(alpha.length);
  const windowSize = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    let sum = 0;
    for (let dx = -r; dx <= r; dx += 1) {
      const cx = Math.max(0, Math.min(width - 1, dx));
      sum += alpha[rowOffset + cx];
    }
    for (let x = 0; x < width; x += 1) {
      temp[rowOffset + x] = Math.round(sum / windowSize);
      const removeIdx = Math.max(0, x - r);
      const addIdx = Math.min(width - 1, x + r + 1);
      sum += alpha[rowOffset + addIdx] - alpha[rowOffset + removeIdx];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let dy = -r; dy <= r; dy += 1) {
      const cy = Math.max(0, Math.min(height - 1, dy));
      sum += temp[cy * width + x];
    }
    for (let y = 0; y < height; y += 1) {
      out[y * width + x] = Math.round(sum / windowSize);
      const removeRow = Math.max(0, y - r);
      const addRow = Math.min(height - 1, y + r + 1);
      sum += temp[addRow * width + x] - temp[removeRow * width + x];
    }
  }

  return out;
}

function dilateAlphaMask(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Uint8ClampedArray {
  const r = Math.max(0, Math.min(8, Math.round(radius)));
  if (r === 0) return alpha;

  const temp = new Uint8ClampedArray(alpha.length);
  const out = new Uint8ClampedArray(alpha.length);

  // Horizontal max pass
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let maxVal = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let nx = x0; nx <= x1; nx += 1) {
        const v = alpha[row + nx];
        if (v > maxVal) {
          maxVal = v;
          if (maxVal === 255) break;
        }
      }
      temp[row + x] = maxVal;
    }
  }

  // Vertical max pass
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    for (let x = 0; x < width; x += 1) {
      let maxVal = 0;
      for (let ny = y0; ny <= y1; ny += 1) {
        const v = temp[ny * width + x];
        if (v > maxVal) {
          maxVal = v;
          if (maxVal === 255) break;
        }
      }
      out[row + x] = maxVal;
    }
  }

  return out;
}

function measureMaskCandidates(
  maskTensor: Tensor,
  scores: Float32Array,
  width: number,
  height: number,
): SamMaskCandidate[] {
  const dims = maskTensor.dims;
  const data = maskTensor.data as Uint8Array | Int8Array | Float32Array;
  const pixelCount = Math.max(1, width * height);
  const numMasks = dims.length === 4 ? dims[1] : dims.length === 3 ? dims[0] : 1;

  const candidates: SamMaskCandidate[] = [];
  for (let m = 0; m < numMasks; m += 1) {
    const offset = m * pixelCount;
    let area = 0;
    for (let i = 0; i < pixelCount; i += 1) {
      if (data[offset + i] > 0) area += 1;
    }
    const iouScore = m < scores.length ? Number(scores[m]) : 0;
    candidates.push({
      index: m,
      area,
      areaFraction: area / pixelCount,
      iouScore,
    });
  }
  return candidates;
}

function selectCandidateMaskIndex(
  candidates: readonly SamMaskCandidate[],
  granularity: SamSelectionGranularity,
): SamMaskCandidate {
  if (candidates.length === 0) {
    return { index: 0, area: 0, areaFraction: 0, iouScore: 0 };
  }
  if (candidates.length === 1) {
    return candidates[0];
  }

  const maxIou = Math.max(...candidates.map((c) => c.iouScore));
  const nonEmpty = candidates.filter((c) => c.area > 0);
  const pool = nonEmpty.length > 0 ? nonEmpty : [...candidates];

  // Avoid degenerate near-full-canvas background masks (>85% of image) unless all masks are huge
  const sensible = pool.filter((c) => c.areaFraction <= 0.85);
  const boundedPool = sensible.length > 0 ? sensible : pool;

  if (granularity === 'part') {
    return boundedPool.reduce((best, cur) => (cur.iouScore > best.iouScore ? cur : best));
  }

  if (granularity === 'object') {
    const byArea = [...boundedPool].sort((a, b) => a.area - b.area);
    const mid = byArea[Math.floor(byArea.length / 2)];
    if (mid && mid.iouScore >= maxIou - 0.25) {
      return mid;
    }
    return boundedPool.reduce((best, cur) => (cur.iouScore > best.iouScore ? cur : best));
  }

  // Default ('whole'): prefer the largest sensible mask whose IoU is close to max
  // (typically SAM's whole-person / whole-object mask at index 2 rather than a shirt/arm sub-part).
  const iouFloor = Math.min(maxIou - 0.22, 0.55);
  const strongWholePool = boundedPool.filter((c) => c.iouScore >= Math.max(0, iouFloor));
  const finalPool = strongWholePool.length > 0 ? strongWholePool : boundedPool;

  return finalPool.reduce((best, cur) => {
    if (cur.area !== best.area) return cur.area > best.area ? cur : best;
    return cur.iouScore > best.iouScore ? cur : best;
  });
}

function buildMaskImageData(
  maskTensor: Tensor,
  bestMaskIndex: number,
  width: number,
  height: number,
  dilateRadius: number,
  featherRadius: number,
): ImageData {
  const dims = maskTensor.dims;
  const data = maskTensor.data as Uint8Array | Int8Array | Float32Array;
  const pixelCount = width * height;

  // post_process_masks returns shape [1, numMasks, H, W] (or [numMasks, H, W])
  const numMasks = dims.length === 4 ? dims[1] : dims.length === 3 ? dims[0] : 1;
  const safeMaskIdx = Math.max(0, Math.min(numMasks - 1, bestMaskIndex));
  const planeOffset = safeMaskIdx * pixelCount;

  const alpha = new Uint8ClampedArray(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const val = data[planeOffset + i];
    alpha[i] = val > 0 ? 255 : 0;
  }

  const dilatedAlpha =
    dilateRadius > 0 ? dilateAlphaMask(alpha, width, height, dilateRadius) : alpha;
  const finalAlpha =
    featherRadius > 0
      ? featherAlphaMask(dilatedAlpha, width, height, featherRadius)
      : dilatedAlpha;

  // White RGB (255, 255, 255) with soft/binary alpha for masked region;
  // transparent black (0, 0, 0, 0) outside mask.
  const rgba = new Uint8ClampedArray(pixelCount * 4);
  for (let i = 0; i < pixelCount; i += 1) {
    const a = finalAlpha[i];
    if (a > 0) {
      const idx = i * 4;
      rgba[idx] = 255;
      rgba[idx + 1] = 255;
      rgba[idx + 2] = 255;
      rgba[idx + 3] = a;
    }
  }

  return new ImageData(rgba, width, height);
}

// ============================================================
// Request Handlers
// ============================================================

async function handleWarmup(req: Extract<SamWorkerRequest, { type: 'warmup' }>): Promise<void> {
  const t0 = performance.now();
  const { backend } = await ensureModelLoaded(req.id);
  throwIfCancelled(req.id);

  const response: SamWorkerWarmupResult = {
    type: 'warmup-result',
    id: req.id,
    backend,
    modelId: MODEL_ID,
    elapsedMs: Math.round(performance.now() - t0),
  };
  self.postMessage(response);
}

async function handleEncode(req: Extract<SamWorkerRequest, { type: 'encode' }>): Promise<void> {
  const t0 = performance.now();
  const cacheKey = `${req.imageKey}:${req.width}x${req.height}`;

  if (cachedEmbedding && cachedEmbedding.cacheKey === cacheKey && activeBackend) {
    postProgress(req.id, 'ready', 100, 'Detecting object...', activeBackend);
    const response: SamWorkerEncodeResult = {
      type: 'encode-result',
      id: req.id,
      imageKey: req.imageKey,
      width: req.width,
      height: req.height,
      cached: true,
      backend: activeBackend,
      elapsedMs: Math.round(performance.now() - t0),
    };
    self.postMessage(response);
    return;
  }

  let { model, processor, backend } = await ensureModelLoaded(req.id);
  throwIfCancelled(req.id);

  postProgress(req.id, 'encoding', 92, 'Detecting object...', backend);

  const rgbaView = new Uint8ClampedArray(req.rgba);
  const rawImage = new RawImage(rgbaView, req.width, req.height, 4).rgb();
  const processed = await processor(rawImage);
  throwIfCancelled(req.id);

  let embeddings: Record<string, Tensor>;

  try {
    embeddings = await model.get_image_embeddings({
      pixel_values: processed.pixel_values,
    });
  } catch (err) {
    if (backend === 'webgpu') {
      const wasmFallback = await fallbackToWasmModel(req.id);
      model = wasmFallback.model;
      processor = wasmFallback.processor;
      backend = wasmFallback.backend;
      throwIfCancelled(req.id);
      embeddings = await model.get_image_embeddings({
        pixel_values: processed.pixel_values,
      });
    } else {
      disposeTensor(processed.pixel_values);
      throw err;
    }
  } finally {
    disposeTensor(processed.pixel_values);
  }

  throwIfCancelled(req.id);

  clearCachedEmbedding();
  cachedEmbedding = {
    cacheKey,
    imageKey: req.imageKey,
    width: req.width,
    height: req.height,
    originalSizes: processed.original_sizes,
    reshapedInputSizes: processed.reshaped_input_sizes,
    embeddings,
  };

  postProgress(req.id, 'ready', 100, 'Detecting object...', backend);

  const response: SamWorkerEncodeResult = {
    type: 'encode-result',
    id: req.id,
    imageKey: req.imageKey,
    width: req.width,
    height: req.height,
    cached: false,
    backend,
    elapsedMs: Math.round(performance.now() - t0),
  };
  self.postMessage(response);
}

async function handleSegment(
  req: Extract<SamWorkerRequest, { type: 'segment' }>,
): Promise<void> {
  const t0 = performance.now();

  if (!req.points || req.points.length === 0) {
    throw new Error('At least one click point is required for segmentation.');
  }
  if (!cachedEmbedding) {
    throw new Error('No encoded image cached. Call encodeImage() before segmentAtPoints().');
  }
  if (req.imageKey && cachedEmbedding.imageKey !== req.imageKey) {
    throw new Error('Cached image embedding does not match requested imageKey.');
  }

  const { model, processor, backend } = await ensureModelLoaded(req.id);
  throwIfCancelled(req.id);

  postProgress(req.id, 'decoding', 50, 'Detecting object...', backend);

  const [reshapedHeight, reshapedWidth] = cachedEmbedding.reshapedInputSizes[0];
  const pointCount = req.points.length;

  const coords = new Float32Array(pointCount * 2);
  const labels = new BigInt64Array(pointCount);
  for (let i = 0; i < pointCount; i += 1) {
    const pt = req.points[i];
    const nx = Math.max(0, Math.min(1, pt.x));
    const ny = Math.max(0, Math.min(1, pt.y));
    coords[i * 2] = nx * reshapedWidth;
    coords[i * 2 + 1] = ny * reshapedHeight;
    labels[i] = BigInt(pt.label === 0 ? 0 : 1);
  }

  const inputPoints = new Tensor('float32', coords, [1, 1, pointCount, 2]);
  const inputLabels = new Tensor('int64', labels, [1, 1, pointCount]);

  let outputs: { iou_scores: Tensor; pred_masks: Tensor };
  try {
    outputs = await model._call({
      ...cachedEmbedding.embeddings,
      input_points: inputPoints,
      input_labels: inputLabels,
    });
  } finally {
    disposeTensor(inputPoints);
    disposeTensor(inputLabels);
  }

  throwIfCancelled(req.id);

  const scores = new Float32Array(outputs.iou_scores.data as Float32Array);

  const postProcessed = await processor.post_process_masks(
    outputs.pred_masks,
    cachedEmbedding.originalSizes,
    cachedEmbedding.reshapedInputSizes,
    {
      binarize: true,
      mask_threshold: req.maskThreshold ?? 0.0,
    },
  );

  disposeTensor(outputs.pred_masks);
  disposeTensor(outputs.iou_scores);
  throwIfCancelled(req.id);

  const maskTensor = postProcessed[0];
  if (!maskTensor) {
    throw new Error('SlimSAM decoder returned an empty mask tensor.');
  }

  const granularity: SamSelectionGranularity = req.selectionGranularity ?? 'whole';
  const candidates = measureMaskCandidates(
    maskTensor,
    scores,
    cachedEmbedding.width,
    cachedEmbedding.height,
  );
  const chosen = selectCandidateMaskIndex(candidates, granularity);

  const dilateRadius = req.dilateRadius ?? 3;
  const featherRadius = req.featherRadius ?? 2;
  const maskImageData = buildMaskImageData(
    maskTensor,
    chosen.index,
    cachedEmbedding.width,
    cachedEmbedding.height,
    dilateRadius,
    featherRadius,
  );
  disposeTensor(maskTensor);

  console.info(`[Photo SmartSelect] backend=sam:${backend}`, {
    granularity,
    points: pointCount,
    selectedMaskIndex: chosen.index,
    iouScore: Number(chosen.iouScore.toFixed(3)),
    areaPct: Number((chosen.areaFraction * 100).toFixed(1)),
    dilateRadius,
    featherRadius,
    candidates: candidates.map((c) => ({
      idx: c.index,
      iou: Number(c.iouScore.toFixed(3)),
      areaPct: Number((c.areaFraction * 100).toFixed(1)),
    })),
  });

  const response: SamWorkerSegmentResult = {
    type: 'segment-result',
    id: req.id,
    imageKey: cachedEmbedding.imageKey,
    width: cachedEmbedding.width,
    height: cachedEmbedding.height,
    maskImageData,
    iouScore: chosen.iouScore,
    selectedMaskIndex: chosen.index,
    candidates,
    backend,
    elapsedMs: Math.round(performance.now() - t0),
  };

  self.postMessage(response, [maskImageData.data.buffer]);
}

// ============================================================
// Worker Message Loop (serialized queue so WebGPU/WASM runs cleanly)
// ============================================================

let workQueue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<SamWorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req.type !== 'string') return;

  if (req.type === 'cancel') {
    cancelledIds.add(req.id);
    return;
  }

  if (req.type === 'clear-cache') {
    workQueue = workQueue.then(() => {
      clearCachedEmbedding();
      const res: SamWorkerClearResult = { type: 'clear-result', id: req.id };
      self.postMessage(res);
    });
    return;
  }

  workQueue = workQueue.then(async () => {
    if (cancelledIds.has(req.id)) {
      cancelledIds.delete(req.id);
      const errMsg: SamWorkerErrorEvent = {
        type: 'error',
        id: req.id,
        error: 'Smart select request cancelled',
        cancelled: true,
      };
      self.postMessage(errMsg);
      return;
    }

    try {
      if (req.type === 'warmup') {
        await handleWarmup(req);
      } else if (req.type === 'encode') {
        await handleEncode(req);
      } else if (req.type === 'segment') {
        await handleSegment(req);
      }
    } catch (err) {
      const isCancelled =
        cancelledIds.has(req.id) || (err instanceof Error && err.name === 'AbortError');
      const errMsg: SamWorkerErrorEvent = {
        type: 'error',
        id: req.id,
        error: err instanceof Error ? err.message : String(err),
        cancelled: isCancelled,
      };
      self.postMessage(errMsg);
    } finally {
      cancelledIds.delete(req.id);
    }
  });
};
