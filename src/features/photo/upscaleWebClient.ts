/**
 * Lazy-loaded main-thread client for 2x / 4x AI Upscaling (SPAN `.onnx`) via ONNX Runtime Web.
 *
 * - Never spawns a worker or triggers network downloads on module import.
 * - Reads `VITE_SPAN_ONNX_URL` from env config (defaulting to Cloudflare R2 hosting slot).
 * - Supports cancellation (`AbortSignal`), 2x / 4x scale toggle, and high-quality local fallback.
 */

import type {
  UpscaleBackend,
  UpscaleFactor,
  UpscaleProgressStage,
  UpscaleWorkerRequest,
  UpscaleWorkerResponse,
  UpscaleWorkerResultEvent,
} from './photoUpscale.worker';

export type { UpscaleBackend, UpscaleFactor, UpscaleProgressStage };

export const DEFAULT_SPAN_ONNX_URL =
  'https://templates.gleedwave.ai/models/span_2x_fp16.onnx';

export function getSpanOnnxUrl(): string {
  const configured = import.meta.env.VITE_SPAN_ONNX_URL;
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_SPAN_ONNX_URL;
}

export interface UpscaleProgress {
  stage: UpscaleProgressStage;
  percent: number;
  message: string;
  backend?: UpscaleBackend;
}

export type UpscaleProgressCallback = (progress: UpscaleProgress) => void;

export interface UpscaleOptions {
  modelUrl?: string;
  signal?: AbortSignal;
}

export interface UpscaleResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  scale: UpscaleFactor;
  backend: UpscaleBackend;
  cached: boolean;
  elapsedMs: number;
}

interface PendingJob {
  resolve: (res: UpscaleWorkerResultEvent) => void;
  reject: (err: Error) => void;
  onProgress?: UpscaleProgressCallback;
  cleanupAbort?: () => void;
}

let sharedWorker: Worker | null = null;
let nextRequestId = 1;
const pendingJobs = new Map<number, PendingJob>();

function createAbortError(message = 'AI Upscale request cancelled'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL('./photoUpscale.worker.ts', import.meta.url),
      { type: 'module' },
    );

    sharedWorker.onmessage = (event: MessageEvent<UpscaleWorkerResponse>) => {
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
          : new Error(data.error || 'AI Upscale failed');
        job.reject(err);
        return;
      }

      job.resolve(data);
    };

    sharedWorker.onerror = (err) => {
      const error = new Error(err.message || 'AI Upscale worker crashed');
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

/**
 * Runs tiled SPAN ONNX AI Upscaling (2x or 4x) in the dedicated Web Worker.
 */
export async function upscaleCanvasWithSpan(
  sourceCanvas: HTMLCanvasElement,
  scale: UpscaleFactor,
  onProgress?: UpscaleProgressCallback,
  options?: UpscaleOptions,
): Promise<UpscaleResult> {
  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  const isMobile =
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent || '');
  const maxOutDim = isMobile ? 2560 : 4096;
  const maxInDim = Math.max(256, Math.floor(maxOutDim / scale));

  const rawW = Math.max(1, Math.round(sourceCanvas.width));
  const rawH = Math.max(1, Math.round(sourceCanvas.height));
  const inScale = Math.min(1, maxInDim / Math.max(rawW, rawH));
  const width = Math.max(1, Math.round(rawW * inScale));
  const height = Math.max(1, Math.round(rawH * inScale));

  let workCanvas = sourceCanvas;
  if (width !== rawW || height !== rawH) {
    workCanvas = document.createElement('canvas');
    workCanvas.width = width;
    workCanvas.height = height;
    const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!wctx) {
      throw new Error('Unable to acquire 2D canvas context for AI Upscale.');
    }
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    wctx.drawImage(sourceCanvas, 0, 0, width, height);
  }

  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for AI Upscale.');
  }
  const imgData = ctx.getImageData(0, 0, width, height);
  const rgbaCopy = new Uint8ClampedArray(imgData.data.length);
  rgbaCopy.set(imgData.data);

  const modelUrl = options?.modelUrl ?? getSpanOnnxUrl();
  const worker = getWorker();
  const id = nextRequestId++;

  const res = await new Promise<UpscaleWorkerResultEvent>((resolve, reject) => {
    let cleanupAbort: (() => void) | undefined;
    if (options?.signal) {
      const onAbort = () => {
        const active = pendingJobs.get(id);
        if (!active) return;
        pendingJobs.delete(id);
        cleanupAbort?.();
        try {
          sharedWorker?.postMessage({ type: 'cancel', id } satisfies UpscaleWorkerRequest);
        } catch {
          // Ignore
        }
        reject(createAbortError());
      };
      options.signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => options.signal?.removeEventListener('abort', onAbort);
    }

    pendingJobs.set(id, {
      resolve,
      reject,
      onProgress,
      cleanupAbort,
    });

    const req: UpscaleWorkerRequest = {
      type: 'upscale',
      id,
      modelUrl,
      scale,
      width,
      height,
      rgba: rgbaCopy.buffer,
    };
    worker.postMessage(req, [rgbaCopy.buffer]);
  });

  const outCanvas = document.createElement('canvas');
  outCanvas.width = res.width;
  outCanvas.height = res.height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Unable to create 2D canvas context for upscaled output.');
  }
  outCtx.putImageData(
    new ImageData(new Uint8ClampedArray(res.resultRgba), res.width, res.height),
    0,
    0,
  );

  return {
    canvas: outCanvas,
    width: res.width,
    height: res.height,
    scale: res.scale,
    backend: res.backend,
    cached: res.cached,
    elapsedMs: res.elapsedMs,
  };
}

/**
 * High-quality Canvas2D bicubic + subtle unsharp-mask fallback when the SPAN `.onnx`
 * model URL is unreachable or offline.
 */
export function upscaleCanvasFallback(
  sourceCanvas: HTMLCanvasElement,
  scale: UpscaleFactor,
): HTMLCanvasElement {
  const maxOutDim = 4096;
  const rawW = Math.max(1, Math.round(sourceCanvas.width * scale));
  const rawH = Math.max(1, Math.round(sourceCanvas.height * scale));
  const clampScale = Math.min(1, maxOutDim / Math.max(rawW, rawH));
  const outW = Math.max(1, Math.round(rawW * clampScale));
  const outH = Math.max(1, Math.round(rawH * clampScale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceCanvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, outW, outH);

  // Subtle 3x3 sharpening pass for crisp edges
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;
  const amount = 0.32;

  for (let y = 1; y < outH - 1; y += 1) {
    const row = y * outW;
    for (let x = 1; x < outW - 1; x += 1) {
      const i = (row + x) * 4;
      const l = (row + x - 1) * 4;
      const r = (row + x + 1) * 4;
      const u = ((y - 1) * outW + x) * 4;
      const d = ((y + 1) * outW + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const blur = (src[l + c] + src[r + c] + src[u + c] + src[d + c]) * 0.25;
        const val = src[i + c] + (src[i + c] - blur) * amount;
        dst[i + c] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  console.info('[Photo Upscale] backend=fallback:bicubic-sharpen', {
    scale,
    output: `${outW}x${outH}`,
  });
  return outCanvas;
}

export function cancelPendingUpscaleRequests(): void {
  for (const [id, job] of pendingJobs) {
    job.cleanupAbort?.();
    try {
      sharedWorker?.postMessage({ type: 'cancel', id } satisfies UpscaleWorkerRequest);
    } catch {
      // Ignore
    }
    job.reject(createAbortError());
  }
  pendingJobs.clear();
}

export function disposeUpscaleWorker(): void {
  cancelPendingUpscaleRequests();
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}
