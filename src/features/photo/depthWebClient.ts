/**
 * Lazy-loaded main-thread client for AI Lens Blur depth estimation
 * (`onnx-community/depth-anything-v2-small` quantized via `photoDepth.worker.ts`).
 *
 * - Never spawns a worker or triggers any network download on import.
 * - Caches normalized `Float32Array` depth maps keyed by `${imageKey}:${width}x${height}`
 *   so dragging Blur / Focus / Range sliders is 100% real-time with zero re-inference.
 */

import type {
  DepthBackend,
  DepthProgressStage,
  DepthWorkerClearResult,
  DepthWorkerRequest,
  DepthWorkerResponse,
  DepthWorkerResultEvent,
} from './photoDepth.worker';

export type { DepthBackend, DepthProgressStage };

export interface DepthProgress {
  stage: DepthProgressStage;
  percent: number;
  message: string;
  backend?: DepthBackend;
}

export type DepthProgressCallback = (progress: DepthProgress) => void;

export interface DepthMapResult {
  depth: Float32Array;
  width: number;
  height: number;
  backend: DepthBackend | 'fallback';
  cached: boolean;
  elapsedMs: number;
}

export interface DepthEstimateOptions {
  /** Max dimension for depth map computation (default 518 px, upsampled smoothly during blur) */
  maxDimension?: number;
  signal?: AbortSignal;
}

interface PendingJob {
  resolve: (res: DepthWorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: DepthProgressCallback;
  cleanupAbort?: () => void;
}

let sharedWorker: Worker | null = null;
let nextRequestId = 1;
const pendingJobs = new Map<number, PendingJob>();
const clientDepthCache = new Map<string, DepthMapResult>();

function createAbortError(message = 'Depth estimation request cancelled'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL('./photoDepth.worker.ts', import.meta.url),
      { type: 'module' },
    );

    sharedWorker.onmessage = (event: MessageEvent<DepthWorkerResponse>) => {
      const data = event.data;
      if (!data || typeof data.id !== 'number') return;
      const job = pendingJobs.get(data.id);
      if (!job) return;

      if (data.type === 'progress') {
        job.onProgress?.({
          stage: data.stage,
          percent: data.percent,
          message: data.message,
          backend: data.backend,
        });
        return;
      }

      pendingJobs.delete(data.id);
      job.cleanupAbort?.();

      if (data.type === 'error') {
        const err = data.cancelled
          ? createAbortError(data.error)
          : Object.assign(new Error(data.error || 'Depth estimation failed'), {
              code: data.code,
            });
        job.reject(err);
        return;
      }

      job.resolve(data);
    };

    sharedWorker.onerror = (err) => {
      const error = new Error(err.message || 'Depth worker crashed');
      for (const [, job] of pendingJobs) {
        job.cleanupAbort?.();
        job.reject(error);
      }
      pendingJobs.clear();
      sharedWorker?.terminate();
      sharedWorker = null;
    };
  }
  return sharedWorker;
}

function extractResizedRgba(
  sourceCanvas: HTMLCanvasElement,
  maxDimension: number,
): { rgba: ArrayBuffer; width: number; height: number } {
  const srcW = Math.max(1, Math.round(sourceCanvas.width));
  const srcH = Math.max(1, Math.round(sourceCanvas.height));
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const tmp = document.createElement('canvas');
  tmp.width = width;
  tmp.height = height;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to create 2D canvas context for depth estimation.');
  }
  ctx.drawImage(sourceCanvas, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const copy = new Uint8ClampedArray(data.length);
  copy.set(data);
  return { rgba: copy.buffer, width, height };
}

/**
 * Computes (or returns cached) normalized depth map (`Float32Array`, 0 = far, 1 = near)
 * keyed by `${imageKey}:${width}x${height}`.
 */
export async function estimateDepthMap(
  sourceCanvas: HTMLCanvasElement,
  imageKey: string,
  onProgress?: DepthProgressCallback,
  options?: DepthEstimateOptions,
): Promise<DepthMapResult> {
  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  const isMobile =
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent || '');
  const maxDim = options?.maxDimension ?? (isMobile ? 384 : 518);
  const srcW = Math.max(1, Math.round(sourceCanvas.width));
  const srcH = Math.max(1, Math.round(sourceCanvas.height));
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));
  const cacheKey = `${imageKey}:${targetW}x${targetH}`;

  const hit = clientDepthCache.get(cacheKey);
  if (hit) {
    return { ...hit, cached: true, elapsedMs: 0 };
  }

  const { rgba, width, height } = extractResizedRgba(sourceCanvas, maxDim);
  const worker = getWorker();
  const id = nextRequestId++;

  const res = await new Promise<DepthWorkerResultEvent>((resolve, reject) => {
    let cleanupAbort: (() => void) | undefined;
    if (options?.signal) {
      const onAbort = () => {
        const active = pendingJobs.get(id);
        if (!active) return;
        pendingJobs.delete(id);
        cleanupAbort?.();
        try {
          sharedWorker?.postMessage({ type: 'cancel', id } satisfies DepthWorkerRequest);
        } catch {
          // Ignore
        }
        reject(createAbortError());
      };
      options.signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => options.signal?.removeEventListener('abort', onAbort);
    }

    pendingJobs.set(id, {
      resolve: (r) => resolve(r as DepthWorkerResultEvent),
      reject,
      onProgress,
      cleanupAbort,
    });

    const req: DepthWorkerRequest = {
      type: 'estimate',
      id,
      imageKey,
      width,
      height,
      rgba,
    };
    worker.postMessage(req, [rgba]);
  });

  const depthResult: DepthMapResult = {
    depth: new Float32Array(res.depth),
    width: res.width,
    height: res.height,
    backend: res.backend,
    cached: res.cached,
    elapsedMs: res.elapsedMs,
  };

  if (clientDepthCache.size >= 4) {
    const oldest = clientDepthCache.keys().next().value;
    if (oldest) clientDepthCache.delete(oldest);
  }
  clientDepthCache.set(cacheKey, depthResult);
  return depthResult;
}

/**
 * Generates a graceful portrait-centric radial depth map fallback if the browser is offline
 * or HuggingFace is unreachable/rate-limited so Lens Blur never crashes.
 */
export function buildFallbackRadialDepthMap(
  width: number,
  height: number,
  centerX = 0.5,
  centerY = 0.45,
): DepthMapResult {
  const w = Math.max(1, Math.min(256, Math.round(width)));
  const h = Math.max(1, Math.min(256, Math.round(height)));
  const depth = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const ny = y / Math.max(1, h - 1);
    const dy = (ny - centerY) * 1.15;
    for (let x = 0; x < w; x += 1) {
      const nx = x / Math.max(1, w - 1);
      const dx = (nx - centerX) * 1.35;
      const dist = Math.hypot(dx, dy);
      depth[y * w + x] = Math.max(0, Math.min(1, 1 - dist * 1.15));
    }
  }
  console.info('[Photo LensBlur] backend=fallback:radial', { width: w, height: h });
  return {
    depth,
    width: w,
    height: h,
    backend: 'fallback',
    cached: false,
    elapsedMs: 1,
  };
}

/**
 * Samples the normalized focus distance (0..100) at a clicked normalized point (nx, ny)
 * by averaging a 5x5 neighborhood around the click for noise resilience.
 */
export function sampleFocusDistanceAtPoint(
  depthMap: { depth: Float32Array; width: number; height: number },
  nx: number,
  ny: number,
): number {
  const cx = Math.max(0, Math.min(depthMap.width - 1, Math.round(nx * (depthMap.width - 1))));
  const cy = Math.max(0, Math.min(depthMap.height - 1, Math.round(ny * (depthMap.height - 1))));
  let sum = 0;
  let count = 0;
  for (let dy = -2; dy <= 2; dy += 1) {
    const y = Math.max(0, Math.min(depthMap.height - 1, cy + dy));
    const row = y * depthMap.width;
    for (let dx = -2; dx <= 2; dx += 1) {
      const x = Math.max(0, Math.min(depthMap.width - 1, cx + dx));
      sum += depthMap.depth[row + x];
      count += 1;
    }
  }
  const avg = count > 0 ? sum / count : 0.5;
  return Math.max(0, Math.min(100, Math.round(avg * 100)));
}

export function cancelPendingDepthRequests(): void {
  for (const [id, job] of pendingJobs) {
    job.cleanupAbort?.();
    try {
      sharedWorker?.postMessage({ type: 'cancel', id } satisfies DepthWorkerRequest);
    } catch {
      // Ignore
    }
    job.reject(createAbortError());
  }
  pendingJobs.clear();
}

export async function clearDepthCache(): Promise<void> {
  clientDepthCache.clear();
  if (!sharedWorker) return;
  const id = nextRequestId++;
  try {
    await new Promise<DepthWorkerClearResult>((resolve, reject) => {
      pendingJobs.set(id, {
        resolve: (r) => resolve(r as DepthWorkerClearResult),
        reject,
      });
      sharedWorker?.postMessage({ type: 'clear-cache', id } satisfies DepthWorkerRequest);
    });
  } catch {
    // Ignore
  }
}

export function disposeDepthWorker(): void {
  cancelPendingDepthRequests();
  clientDepthCache.clear();
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}
