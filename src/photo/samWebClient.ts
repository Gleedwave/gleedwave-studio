/**
 * Lazy-loaded main-thread client for the SlimSAM (`Xenova/slimsam-77-uniform`)
 * Click-to-Select segmentation worker.
 *
 * - Never spawns a worker or triggers network downloads on module import.
 * - Lazily creates `photoSamSegment.worker.ts` on the first `warmupSam()`,
 *   `encodeImage()`, or `segmentAtPoints()` call.
 * - Caches the active image embedding key (`imageKey + dimensions`) so repeated
 *   clicks on the same photo skip re-encoding and run only the fast mask decoder.
 * - Returns an `HTMLCanvasElement` mask matching the source image dimensions,
 *   directly compatible with `handleRunObjectRemoval(layerId, sourceCanvas, maskCanvas)`.
 */

import type {
  SamBackend,
  SamMaskCandidate,
  SamNormalizedPoint,
  SamProgressStage,
  SamSelectionGranularity,
  SamWorkerClearResult,
  SamWorkerEncodeResult,
  SamWorkerProgressEvent,
  SamWorkerRequest,
  SamWorkerResponse,
  SamWorkerSegmentResult,
  SamWorkerWarmupResult,
} from './photoSamSegment.worker';

export type {
  SamBackend,
  SamMaskCandidate,
  SamNormalizedPoint,
  SamProgressStage,
  SamSelectionGranularity,
};

export interface SamProgress {
  stage: SamProgressStage;
  percent: number;
  message: string;
  backend?: SamBackend;
}

export type SamProgressCallback = (progress: SamProgress) => void;

/**
 * Click prompt point in normalized [0..1] image coordinates.
 * Supports either a `{ x, y, label? }` object or a `[x, y]` tuple (positive point).
 */
export type SamPointInput =
  | readonly [number, number]
  | {
      x: number;
      y: number;
      /** 1 = positive (include object, default), 0 = negative (exclude region) */
      label?: 1 | 0;
    };

export interface SamEncodeResult {
  imageKey: string;
  width: number;
  height: number;
  cached: boolean;
  backend: SamBackend;
  elapsedMs: number;
}

export interface SamSegmentOptions {
  /** Optional guard to verify the cached embedding matches this imageKey */
  imageKey?: string;
  /** Granularity preference: 'whole' (default, full person/object), 'object', or 'part' */
  selectionGranularity?: SamSelectionGranularity;
  /** Morphological dilation radius in pixels before feathering (default = 3) */
  dilateRadius?: number;
  /** Edge feather radius in pixels (0 = crisp binary mask, default = 2) */
  featherRadius?: number;
  /** Logit threshold for mask binarization (default = 0.0) */
  maskThreshold?: number;
  /** Optional AbortSignal to cancel this segmentation request */
  signal?: AbortSignal;
}

export interface SamEncodeOptions {
  /** Optional AbortSignal to cancel this encoding request */
  signal?: AbortSignal;
}

export interface SamSegmentDetailedResult {
  maskCanvas: HTMLCanvasElement;
  maskImageData: ImageData;
  width: number;
  height: number;
  iouScore: number;
  selectedMaskIndex: number;
  candidates: SamMaskCandidate[];
  backend: SamBackend;
  elapsedMs: number;
}

interface PendingJob {
  resolve: (res: SamWorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: SamProgressCallback;
  cleanupAbort?: () => void;
}

let sharedWorker: Worker | null = null;
let nextRequestId = 1;
let lastEncodedCacheKey: string | null = null;
let lastEncodedMeta: {
  imageKey: string;
  width: number;
  height: number;
  backend: SamBackend;
} | null = null;

const pendingJobs = new Map<number, PendingJob>();

function createAbortError(message = 'Smart select request cancelled'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL('./photoSamSegment.worker.ts', import.meta.url),
      { type: 'module' },
    );

    sharedWorker.onmessage = (event: MessageEvent<SamWorkerResponse>) => {
      const data = event.data;
      if (!data || typeof data.id !== 'number') return;

      const job = pendingJobs.get(data.id);
      if (!job) return;

      if (data.type === 'progress') {
        const progressEvent: SamWorkerProgressEvent = data;
        job.onProgress?.({
          stage: progressEvent.stage,
          percent: progressEvent.percent,
          message: progressEvent.message,
          backend: progressEvent.backend,
        });
        return;
      }

      pendingJobs.delete(data.id);
      job.cleanupAbort?.();

      if (data.type === 'error') {
        const err = data.cancelled
          ? createAbortError(data.error)
          : new Error(data.error || 'SlimSAM segmentation failed');
        job.reject(err);
        return;
      }

      job.resolve(data);
    };

    sharedWorker.onerror = (err) => {
      const error = new Error(err.message || 'SlimSAM segmentation worker crashed');
      for (const [, job] of pendingJobs) {
        job.cleanupAbort?.();
        job.reject(error);
      }
      pendingJobs.clear();
      sharedWorker?.terminate();
      sharedWorker = null;
      lastEncodedCacheKey = null;
      lastEncodedMeta = null;
    };
  }

  return sharedWorker;
}

function sendWorkerRequest<T extends SamWorkerResponse>(
  buildRequest: (id: number) => SamWorkerRequest,
  transfer: Transferable[] = [],
  onProgress?: SamProgressCallback,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }

  const worker = getWorker();
  const id = nextRequestId++;

  return new Promise<T>((resolve, reject) => {
    let cleanupAbort: (() => void) | undefined;

    if (signal) {
      const onAbort = () => {
        const activeJob = pendingJobs.get(id);
        if (!activeJob) return;
        pendingJobs.delete(id);
        cleanupAbort?.();
        try {
          sharedWorker?.postMessage({ type: 'cancel', id } satisfies SamWorkerRequest);
        } catch {
          // Ignore if worker was already terminated
        }
        reject(createAbortError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => signal.removeEventListener('abort', onAbort);
    }

    pendingJobs.set(id, {
      resolve: (res) => resolve(res as T),
      reject,
      onProgress,
      cleanupAbort,
    });

    const req = buildRequest(id);
    if (transfer.length > 0) {
      worker.postMessage(req, transfer);
    } else {
      worker.postMessage(req);
    }
  });
}

function normalizePoints(points: readonly SamPointInput[]): SamNormalizedPoint[] {
  return points.map((pt) => {
    if (Array.isArray(pt)) {
      return {
        x: Math.max(0, Math.min(1, Number(pt[0]) || 0)),
        y: Math.max(0, Math.min(1, Number(pt[1]) || 0)),
        label: 1,
      };
    }
    const obj = pt as { x: number; y: number; label?: 1 | 0 };
    return {
      x: Math.max(0, Math.min(1, Number(obj.x) || 0)),
      y: Math.max(0, Math.min(1, Number(obj.y) || 0)),
      label: obj.label === 0 ? 0 : 1,
    };
  });
}

function extractRgbaBuffer(
  imageCanvas: HTMLCanvasElement | OffscreenCanvas,
): { rgba: ArrayBuffer; width: number; height: number } {
  const width = Math.max(1, Math.round(imageCanvas.width));
  const height = Math.max(1, Math.round(imageCanvas.height));

  const ctx = imageCanvas.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;

  if (ctx) {
    const imageData = ctx.getImageData(0, 0, width, height);
    // Copy into a dedicated ArrayBuffer so we can transfer zero-copy without detaching canvas internals.
    const copy = new Uint8ClampedArray(imageData.data.length);
    copy.set(imageData.data);
    return { rgba: copy.buffer, width, height };
  }

  // Fallback when source canvas uses WebGL or another context: blit to a temporary 2D canvas.
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = width;
  tempCanvas.height = height;
  const tempCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
  if (!tempCtx) {
    throw new Error('Unable to acquire 2D canvas context to encode image for smart select.');
  }
  tempCtx.drawImage(imageCanvas as CanvasImageSource, 0, 0, width, height);
  const imageData = tempCtx.getImageData(0, 0, width, height);
  const copy = new Uint8ClampedArray(imageData.data.length);
  copy.set(imageData.data);
  return { rgba: copy.buffer, width, height };
}

function maskImageDataToCanvas(maskImageData: ImageData): HTMLCanvasElement {
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = maskImageData.width;
  maskCanvas.height = maskImageData.height;
  const ctx = maskCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to create 2D canvas context for segmentation mask.');
  }
  ctx.putImageData(maskImageData, 0, 0);
  return maskCanvas;
}

/**
 * Lazily pre-warms the SlimSAM worker and model when the user enters Click-to-Select mode.
 * Safe to call repeatedly; resolves immediately once already loaded.
 */
export async function warmupSam(
  onProgress?: SamProgressCallback,
  signal?: AbortSignal,
): Promise<{ backend: SamBackend; modelId: string; elapsedMs: number }> {
  const res = await sendWorkerRequest<SamWorkerWarmupResult>(
    (id) => ({ type: 'warmup', id }),
    [],
    onProgress,
    signal,
  );
  return {
    backend: res.backend,
    modelId: res.modelId,
    elapsedMs: res.elapsedMs,
  };
}

/**
 * Encodes the active photo and caches its SlimSAM image embedding inside the worker.
 * Repeated calls for the same `imageKey` and canvas dimensions return immediately.
 */
export async function encodeImage(
  imageCanvas: HTMLCanvasElement | OffscreenCanvas,
  imageKey: string,
  onProgress?: SamProgressCallback,
  options?: SamEncodeOptions,
): Promise<SamEncodeResult> {
  const width = Math.max(1, Math.round(imageCanvas.width));
  const height = Math.max(1, Math.round(imageCanvas.height));
  const cacheKey = `${imageKey}:${width}x${height}`;

  if (sharedWorker && lastEncodedCacheKey === cacheKey && lastEncodedMeta) {
    onProgress?.({
      stage: 'ready',
      percent: 100,
      message: 'Detecting object...',
      backend: lastEncodedMeta.backend,
    });
    return {
      imageKey: lastEncodedMeta.imageKey,
      width: lastEncodedMeta.width,
      height: lastEncodedMeta.height,
      cached: true,
      backend: lastEncodedMeta.backend,
      elapsedMs: 0,
    };
  }

  const { rgba } = extractRgbaBuffer(imageCanvas);

  const res = await sendWorkerRequest<SamWorkerEncodeResult>(
    (id) => ({
      type: 'encode',
      id,
      imageKey,
      width,
      height,
      rgba,
    }),
    [rgba],
    onProgress,
    options?.signal,
  );

  lastEncodedCacheKey = cacheKey;
  lastEncodedMeta = {
    imageKey: res.imageKey,
    width: res.width,
    height: res.height,
    backend: res.backend,
  };

  return {
    imageKey: res.imageKey,
    width: res.width,
    height: res.height,
    cached: res.cached,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

/**
 * Runs the SlimSAM mask decoder for one or more normalized click coordinates
 * against the cached image embedding, returning an `HTMLCanvasElement` mask
 * compatible with `handleRunObjectRemoval(layerId, sourceCanvas, maskCanvas)`.
 */
export async function segmentAtPoints(
  points: readonly SamPointInput[],
  onProgress?: SamProgressCallback,
  options?: SamSegmentOptions,
): Promise<HTMLCanvasElement> {
  const detailed = await segmentAtPointsWithMeta(points, onProgress, options);
  return detailed.maskCanvas;
}

/**
 * Same as `segmentAtPoints()`, but also returns the raw `ImageData`, predicted
 * IoU score, active backend (`webgpu` | `wasm`), and decode timing.
 */
export async function segmentAtPointsWithMeta(
  points: readonly SamPointInput[],
  onProgress?: SamProgressCallback,
  options?: SamSegmentOptions,
): Promise<SamSegmentDetailedResult> {
  const normalizedPoints = normalizePoints(points);
  if (normalizedPoints.length === 0) {
    throw new Error('At least one click point is required for smart select.');
  }

  const res = await sendWorkerRequest<SamWorkerSegmentResult>(
    (id) => ({
      type: 'segment',
      id,
      imageKey: options?.imageKey,
      points: normalizedPoints,
      selectionGranularity: options?.selectionGranularity ?? 'whole',
      dilateRadius: options?.dilateRadius ?? 3,
      featherRadius: options?.featherRadius ?? 2,
      maskThreshold: options?.maskThreshold,
    }),
    [],
    onProgress,
    options?.signal,
  );

  const maskCanvas = maskImageDataToCanvas(res.maskImageData);

  return {
    maskCanvas,
    maskImageData: res.maskImageData,
    width: res.width,
    height: res.height,
    iouScore: res.iouScore,
    selectedMaskIndex: res.selectedMaskIndex,
    candidates: res.candidates,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

/**
 * Cancels all in-flight smart select requests without terminating the worker
 * (preserving loaded model weights and cached image embeddings).
 */
export function cancelPendingSamRequests(): void {
  for (const [id, job] of pendingJobs) {
    job.cleanupAbort?.();
    try {
      sharedWorker?.postMessage({ type: 'cancel', id } satisfies SamWorkerRequest);
    } catch {
      // Ignore if worker was already terminated
    }
    job.reject(createAbortError());
  }
  pendingJobs.clear();
}

/**
 * Clears the cached image embedding inside the worker (e.g. when switching photos)
 * while keeping the SlimSAM model loaded for instant subsequent encodings.
 */
export async function clearSamImageCache(): Promise<void> {
  lastEncodedCacheKey = null;
  lastEncodedMeta = null;
  if (!sharedWorker) return;
  try {
    await sendWorkerRequest<SamWorkerClearResult>((id) => ({
      type: 'clear-cache',
      id,
    }));
  } catch {
    // Ignore errors during cache clear
  }
}

/**
 * Terminates the SlimSAM worker and frees all GPU/WASM memory.
 */
export function disposeSamWorker(): void {
  cancelPendingSamRequests();
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
  lastEncodedCacheKey = null;
  lastEncodedMeta = null;
}
