/**
 * Lazy-loaded main-thread client for DDColor-tiny B&W -> Color restoration.
 *
 * - Zero top-level ONNX imports and zero network/worker activity on `/photo` load.
 * - Reads `VITE_DDCOLOR_ONNX_URL` (default `https://templates.gleedwave.ai/models/ddcolor_tiny_fp16.onnx`).
 * - Supports instant slider re-compositing (intensity & vibrance over original full-res CIELAB L)
 *   using cached 512x512 predicted chroma planes (~2 MiB), without keeping duplicate full-res buffers.
 * - Gracefully handles 404 / unavailable models without throwing or mutating the canvas.
 */

import { compositeChromaOverOriginalL } from './cielabColor';
import type {
  ColorizeBackend,
  ColorizeWorkerRequest,
  ColorizeWorkerResponse,
} from './photoColorize.worker';

export type { ColorizeBackend };

export const DEFAULT_DDCOLOR_ONNX_URL =
  'https://templates.gleedwave.ai/models/ddcolor_tiny_fp16.onnx';

export function getDdcolorOnnxUrl(): string {
  const configured = import.meta.env.VITE_DDCOLOR_ONNX_URL as string | undefined;
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_DDCOLOR_ONNX_URL;
}

export interface ColorizeRunOptions {
  intensity: number; // 0..100
  vibrance: number; // 0..100 (50 = 1.0x neutral)
  maxDimension?: number;
  modelUrl?: string;
  /** True during Auto-Restore so InferenceSession is released immediately before the next stage */
  releaseAfterRun?: boolean;
  /** Cache compact 512x512 predicted chroma planes for instant slider re-blending */
  cacheKey?: string;
  signal?: AbortSignal;
  onProgress?: (percent: number, message: string, backend?: ColorizeBackend) => void;
}

export type ColorizeRunResult =
  | {
      status: 'ok';
      canvas: HTMLCanvasElement;
      backend: ColorizeBackend;
      cached: boolean;
      elapsedMs: number;
    }
  | {
      status: 'unavailable';
      message: string;
    };

interface CachedChromaPrediction {
  cacheKey: string;
  predW: number;
  predH: number;
  predA: Float32Array;
  predB: Float32Array;
  backend: ColorizeBackend;
}

let workerInstance: Worker | null = null;
let nextReqId = 1;
let cachedChroma: CachedChromaPrediction | null = null;

type PendingWorkerResult =
  | {
      status: 'ok';
      rgba: Uint8ClampedArray;
      width: number;
      height: number;
      predW?: number;
      predH?: number;
      predA?: Float32Array;
      predB?: Float32Array;
      backend: ColorizeBackend;
      cached: boolean;
      elapsedMs: number;
    }
  | {
      status: 'unavailable';
      message: string;
    };

const pending = new Map<
  number,
  {
    resolve: (res: PendingWorkerResult) => void;
    reject: (err: Error) => void;
    onProgress?: (percent: number, message: string, backend?: ColorizeBackend) => void;
  }
>();

function isMobileOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android|Mobile/i.test(ua) || (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua));
}

function createAbortError(msg = 'Colorize cancelled'): Error {
  const err = new Error(msg);
  err.name = 'AbortError';
  return err;
}

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('./photoColorize.worker.ts', import.meta.url),
      { type: 'module' },
    );
    workerInstance.onmessage = (event: MessageEvent<ColorizeWorkerResponse>) => {
      const msg = event.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      if (msg.type === 'progress') {
        entry.onProgress?.(msg.percent, msg.message, msg.backend);
        return;
      }
      pending.delete(msg.id);
      if (msg.type === 'unavailable') {
        entry.resolve({ status: 'unavailable', message: msg.message });
        return;
      }
      if (msg.type === 'error') {
        const err = msg.cancelled ? createAbortError(msg.error) : new Error(msg.error);
        entry.reject(err);
        return;
      }
      entry.resolve({
        status: 'ok',
        rgba: new Uint8ClampedArray(msg.resultRgba),
        width: msg.width,
        height: msg.height,
        predW: msg.predW,
        predH: msg.predH,
        predA: msg.predA ? new Float32Array(msg.predA) : undefined,
        predB: msg.predB ? new Float32Array(msg.predB) : undefined,
        backend: msg.backend,
        cached: msg.cached,
        elapsedMs: msg.elapsedMs,
      });
    };
    workerInstance.onerror = (ev) => {
      const err = new Error(ev.message || 'Colorize worker crashed');
      for (const [, entry] of pending) {
        entry.reject(err);
      }
      pending.clear();
      workerInstance?.terminate();
      workerInstance = null;
    };
  }
  return workerInstance;
}

/**
 * Runs DDColor-tiny colorization and returns a newly rendered colorized canvas,
 * or `{ status: 'unavailable', message }` cleanly if the model is not yet uploaded (404).
 */
export async function runPhotoColorize(
  sourceCanvas: HTMLCanvasElement,
  options: ColorizeRunOptions,
): Promise<ColorizeRunResult> {
  if (options.signal?.aborted) {
    throw createAbortError();
  }

  const maxCap = options.maxDimension ?? (isMobileOrSafari() ? 1600 : 2560);
  const scale = Math.min(1, maxCap / Math.max(1, sourceCanvas.width, sourceCanvas.height));
  const w = Math.max(1, Math.round(sourceCanvas.width * scale));
  const h = Math.max(1, Math.round(sourceCanvas.height * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wctx) throw new Error('Canvas 2D context unavailable for Colorize.');
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.drawImage(sourceCanvas, 0, 0, w, h);
  const imgData = wctx.getImageData(0, 0, w, h);

  // Fast path: re-composite cached 512x512 predicted chroma over original L for instant slider drags
  if (options.cacheKey && cachedChroma && cachedChroma.cacheKey === options.cacheKey) {
    const t0 = performance.now();
    const composited = compositeChromaOverOriginalL(
      imgData.data,
      w,
      h,
      cachedChroma.predA,
      cachedChroma.predB,
      cachedChroma.predW,
      cachedChroma.predH,
      options.intensity,
      options.vibrance,
    );
    wctx.putImageData(new ImageData(new Uint8ClampedArray(composited), w, h), 0, 0);
    return {
      status: 'ok',
      canvas: workCanvas,
      backend: cachedChroma.backend,
      cached: true,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  const res = await new Promise<PendingWorkerResult>((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const id = nextReqId++;
    const worker = getWorker();
    const copyBuf = new Uint8ClampedArray(imgData.data).buffer;

    const onAbort = () => {
      try {
        worker.postMessage({ type: 'cancel', id } satisfies ColorizeWorkerRequest);
      } catch {
        // ignore
      }
      const entry = pending.get(id);
      if (entry) {
        pending.delete(id);
        entry.reject(createAbortError());
      }
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    pending.set(id, {
      resolve: (r) => {
        options.signal?.removeEventListener('abort', onAbort);
        resolve(r);
      },
      reject: (e) => {
        options.signal?.removeEventListener('abort', onAbort);
        reject(e);
      },
      onProgress: options.onProgress,
    });

    worker.postMessage(
      {
        type: 'colorize',
        id,
        modelUrl: options.modelUrl ?? getDdcolorOnnxUrl(),
        width: w,
        height: h,
        rgba: copyBuf,
        intensity: options.intensity,
        vibrance: options.vibrance,
        releaseAfterRun: options.releaseAfterRun ?? false,
        returnChroma: Boolean(options.cacheKey) && !options.releaseAfterRun,
      } satisfies ColorizeWorkerRequest,
      [copyBuf],
    );
  });

  if (res.status === 'unavailable') {
    workCanvas.width = 0;
    workCanvas.height = 0;
    return res;
  }

  if (options.cacheKey && res.predA && res.predB && res.predW && res.predH) {
    cachedChroma = {
      cacheKey: options.cacheKey,
      predW: res.predW,
      predH: res.predH,
      predA: res.predA,
      predB: res.predB,
      backend: res.backend,
    };
  }

  wctx.putImageData(
    new ImageData(new Uint8ClampedArray(res.rgba), res.width, res.height),
    0,
    0,
  );

  return {
    status: 'ok',
    canvas: workCanvas,
    backend: res.backend,
    cached: res.cached,
    elapsedMs: res.elapsedMs,
  };
}

export function clearColorizeChromaCache(): void {
  cachedChroma = null;
}

export function releaseColorizeSession(): void {
  try {
    workerInstance?.postMessage({ type: 'release' } satisfies ColorizeWorkerRequest);
  } catch {
    // ignore
  }
}

export function cancelPendingColorizeRequests(): void {
  if (!workerInstance) return;
  for (const [id, entry] of pending) {
    try {
      workerInstance.postMessage({ type: 'cancel', id } satisfies ColorizeWorkerRequest);
    } catch {
      // ignore
    }
    entry.reject(createAbortError());
  }
  pending.clear();
}

export function disposeColorizeWorker(): void {
  cachedChroma = null;
  cancelPendingColorizeRequests();
  if (workerInstance) {
    try {
      workerInstance.postMessage({ type: 'dispose' } satisfies ColorizeWorkerRequest);
      workerInstance.terminate();
    } catch {
      // ignore
    }
    workerInstance = null;
  }
}
