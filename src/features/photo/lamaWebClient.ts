/**
 * Lazy-loaded main-thread client for the LaMa (`lama_fp32.onnx`) object removal worker.
 *
 * - Never spawns a worker or triggers network downloads on module import.
 * - Reads `VITE_LAMA_ONNX_URL` (defaulting to the R2-hosted `lama_fp32.onnx`).
 * - Transfers RGBA buffers zero-copy to `photoLamaInpaint.worker.ts` and returns a
 *   new `HTMLCanvasElement` where unmasked pixels are guaranteed bit-for-bit identical.
 */

import type {
  LamaBackend,
  LamaProgressStage,
  LamaWorkerRequest,
  LamaWorkerResponse,
  LamaWorkerResultEvent,
} from './photoLamaInpaint.worker';

export type { LamaBackend, LamaProgressStage };

export const DEFAULT_LAMA_ONNX_URL =
  'https://templates.gleedwave.ai/models/lama_fp32.onnx';

export function getLamaOnnxUrl(): string {
  const configured = import.meta.env.VITE_LAMA_ONNX_URL;
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_LAMA_ONNX_URL;
}

export interface LamaProgress {
  stage: LamaProgressStage;
  percent: number;
  message: string;
  backend?: LamaBackend;
}

export type LamaProgressCallback = (progress: LamaProgress) => void;

export interface LamaInpaintOptions {
  modelUrl?: string;
  signal?: AbortSignal;
}

export interface LamaInpaintResult {
  canvas: HTMLCanvasElement;
  backend: LamaBackend;
  cached: boolean;
  elapsedMs: number;
}

interface PendingJob {
  resolve: (res: LamaWorkerResultEvent) => void;
  reject: (err: Error) => void;
  onProgress?: LamaProgressCallback;
  cleanupAbort?: () => void;
}

let sharedWorker: Worker | null = null;
let nextRequestId = 1;
const pendingJobs = new Map<number, PendingJob>();

function createAbortError(message = 'Object removal request cancelled'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL('./photoLamaInpaint.worker.ts', import.meta.url),
      { type: 'module' },
    );

    sharedWorker.onmessage = (event: MessageEvent<LamaWorkerResponse>) => {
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
          : new Error(data.error || 'LaMa object removal failed');
        job.reject(err);
        return;
      }

      job.resolve(data);
    };

    sharedWorker.onerror = (err) => {
      const error = new Error(err.message || 'LaMa inpaint worker crashed');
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

function readCanvasRgba(
  canvas: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
): ArrayBuffer {
  if (canvas.width === targetWidth && canvas.height === targetHeight) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      const copy = new Uint8ClampedArray(imgData.data.length);
      copy.set(imgData.data);
      return copy.buffer;
    }
  }

  const aligned = document.createElement('canvas');
  aligned.width = targetWidth;
  aligned.height = targetHeight;
  const ctx = aligned.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for LaMa inpainting.');
  }
  ctx.drawImage(canvas, 0, 0, targetWidth, targetHeight);
  const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const copy = new Uint8ClampedArray(imgData.data.length);
  copy.set(imgData.data);
  return copy.buffer;
}

/**
 * Runs LaMa ONNX object removal on `sourceCanvas` using `maskCanvas`
 * (non-zero alpha pixels mark the region to remove).
 */
export async function inpaintWithLama(
  sourceCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  onProgress?: LamaProgressCallback,
  options?: LamaInpaintOptions,
): Promise<LamaInpaintResult> {
  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  const width = Math.max(1, Math.round(sourceCanvas.width));
  const height = Math.max(1, Math.round(sourceCanvas.height));
  const sourceRgba = readCanvasRgba(sourceCanvas, width, height);
  const maskRgba = readCanvasRgba(maskCanvas, width, height);
  const modelUrl = options?.modelUrl ?? getLamaOnnxUrl();

  const worker = getWorker();
  const id = nextRequestId++;

  const result = await new Promise<LamaWorkerResultEvent>((resolve, reject) => {
    let cleanupAbort: (() => void) | undefined;

    if (options?.signal) {
      const onAbort = () => {
        const active = pendingJobs.get(id);
        if (!active) return;
        pendingJobs.delete(id);
        cleanupAbort?.();
        try {
          sharedWorker?.postMessage({ type: 'cancel', id } satisfies LamaWorkerRequest);
        } catch {
          // Ignore if already terminated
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

    const req: LamaWorkerRequest = {
      type: 'inpaint',
      id,
      modelUrl,
      width,
      height,
      sourceRgba,
      maskRgba,
    };
    worker.postMessage(req, [sourceRgba, maskRgba]);
  });

  const outCanvas = document.createElement('canvas');
  outCanvas.width = result.width;
  outCanvas.height = result.height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Unable to create 2D canvas context for LaMa output.');
  }
  const outImageData = new ImageData(
    new Uint8ClampedArray(result.resultRgba),
    result.width,
    result.height,
  );
  outCtx.putImageData(outImageData, 0, 0);

  return {
    canvas: outCanvas,
    backend: result.backend,
    cached: result.cached,
    elapsedMs: result.elapsedMs,
  };
}

/**
 * Cancels any pending LaMa inpaint requests without terminating the worker.
 */
export function cancelPendingLamaRequests(): void {
  for (const [id, job] of pendingJobs) {
    job.cleanupAbort?.();
    try {
      sharedWorker?.postMessage({ type: 'cancel', id } satisfies LamaWorkerRequest);
    } catch {
      // Ignore
    }
    job.reject(createAbortError());
  }
  pendingJobs.clear();
}

/**
 * Terminates the LaMa worker and frees GPU/WASM memory.
 */
export function disposeLamaWorker(): void {
  cancelPendingLamaRequests();
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}
