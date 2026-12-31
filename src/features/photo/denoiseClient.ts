/**
 * Lazy client for Topaz-style tiled AI Denoise.
 *
 * - Spawns `photoDenoise.worker.ts` ONLY when the user enables/runs AI Denoise.
 * - Supports live cancellation via `AbortSignal` and `cancelPendingDenoiseRequests()`.
 * - Caps working resolution safely on mobile/Safari (`<= 2560px`).
 */

import type {
  DenoiseBackend,
  DenoiseWorkerRequest,
  DenoiseWorkerResponse,
} from './photoDenoise.worker';

export const DEFAULT_DENOISE_MODEL_URL =
  (import.meta.env.VITE_DENOISE_ONNX_URL as string | undefined)?.trim() ||
  'https://templates.gleedwave.ai/models/denoise_fp16.onnx';

export const DENOISE_FALLBACK_NOTE =
  'Using fast edge-preserving denoiser — upload denoise_fp16.onnx to R2 for neural denoise';

export interface DenoiseRunOptions {
  strength: number;
  preserveDetail: number;
  colorNoise: number;
  maxDimension?: number;
  signal?: AbortSignal;
  onProgress?: (percent: number, message: string, backend?: DenoiseBackend) => void;
}

export interface DenoiseRunResult {
  canvas: HTMLCanvasElement;
  backend: DenoiseBackend;
  usedFallback: boolean;
  elapsedMs: number;
}

let workerInstance: Worker | null = null;
let nextReqId = 1;
const pending = new Map<
  number,
  {
    resolve: (res: {
      rgba: Uint8ClampedArray;
      width: number;
      height: number;
      backend: DenoiseBackend;
      usedFallback: boolean;
      elapsedMs: number;
    }) => void;
    reject: (err: Error) => void;
    onProgress?: (percent: number, message: string, backend?: DenoiseBackend) => void;
  }
>();

function isMobileOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua));
}

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('./photoDenoise.worker.ts', import.meta.url),
      { type: 'module' },
    );
    workerInstance.onmessage = (event: MessageEvent<DenoiseWorkerResponse>) => {
      const msg = event.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      if (msg.type === 'progress') {
        entry.onProgress?.(msg.percent, msg.message, msg.backend);
        return;
      }
      pending.delete(msg.id);
      if (msg.type === 'error') {
        const err = new Error(msg.error);
        if (msg.cancelled) err.name = 'AbortError';
        entry.reject(err);
        return;
      }
      entry.resolve({
        rgba: new Uint8ClampedArray(msg.resultRgba),
        width: msg.width,
        height: msg.height,
        backend: msg.backend,
        usedFallback: msg.usedFallback,
        elapsedMs: msg.elapsedMs,
      });
    };
    workerInstance.onerror = (ev) => {
      for (const [, entry] of pending) {
        entry.reject(new Error(ev.message || 'AI Denoise worker error'));
      }
      pending.clear();
    };
  }
  return workerInstance;
}

export async function runAiDenoise(
  sourceCanvas: HTMLCanvasElement,
  options: DenoiseRunOptions,
): Promise<DenoiseRunResult> {
  const maxCap = options.maxDimension ?? (isMobileOrSafari() ? 1600 : 2560);
  const scale = Math.min(1, maxCap / Math.max(1, sourceCanvas.width, sourceCanvas.height));
  const w = Math.max(1, Math.round(sourceCanvas.width * scale));
  const h = Math.max(1, Math.round(sourceCanvas.height * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wctx) throw new Error('Canvas 2D context unavailable for AI Denoise.');
  wctx.drawImage(sourceCanvas, 0, 0, w, h);
  const imgData = wctx.getImageData(0, 0, w, h);

  const workerResult = await new Promise<{
    rgba: Uint8ClampedArray;
    width: number;
    height: number;
    backend: DenoiseBackend;
    usedFallback: boolean;
    elapsedMs: number;
  }>((resolve, reject) => {
    if (options.signal?.aborted) {
      const err = new Error('Cancelled');
      err.name = 'AbortError';
      reject(err);
      return;
    }
    const id = nextReqId++;
    const worker = getWorker();
    const copyBuf = new Uint8ClampedArray(imgData.data).buffer;

    const onAbort = () => {
      worker.postMessage({ type: 'cancel', id } satisfies DenoiseWorkerRequest);
      const entry = pending.get(id);
      if (entry) {
        pending.delete(id);
        const err = new Error('Cancelled');
        err.name = 'AbortError';
        entry.reject(err);
      }
    };
    if (options.signal) {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    pending.set(id, {
      resolve: (res) => {
        options.signal?.removeEventListener('abort', onAbort);
        resolve(res);
      },
      reject: (err) => {
        options.signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
      onProgress: options.onProgress,
    });

    worker.postMessage(
      {
        type: 'denoise',
        id,
        modelUrl: DEFAULT_DENOISE_MODEL_URL,
        width: w,
        height: h,
        rgba: copyBuf,
        strength: options.strength,
        preserveDetail: options.preserveDetail,
        colorNoise: options.colorNoise,
      } satisfies DenoiseWorkerRequest,
      [copyBuf],
    );
  });

  wctx.putImageData(
    new ImageData(new Uint8ClampedArray(workerResult.rgba), workerResult.width, workerResult.height),
    0,
    0,
  );

  return {
    canvas: workCanvas,
    backend: workerResult.backend,
    usedFallback: workerResult.usedFallback,
    elapsedMs: workerResult.elapsedMs,
  };
}

export function cancelPendingDenoiseRequests(): void {
  if (!workerInstance) return;
  for (const [id, entry] of pending) {
    workerInstance.postMessage({ type: 'cancel', id } satisfies DenoiseWorkerRequest);
    const err = new Error('Cancelled');
    err.name = 'AbortError';
    entry.reject(err);
  }
  pending.clear();
}

export function disposeDenoiseWorker(): void {
  cancelPendingDenoiseRequests();
  if (workerInstance) {
    try {
      workerInstance.postMessage({ type: 'dispose' } satisfies DenoiseWorkerRequest);
      workerInstance.terminate();
    } catch {
      // ignore
    }
    workerInstance = null;
  }
}
