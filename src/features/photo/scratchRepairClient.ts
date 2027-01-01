/**
 * Lazy-loaded main-thread client for Automatic Scratch/Crack Detection & MI-GAN Repair.
 *
 * - Zero top-level ONNX imports and zero network/worker activity on `/photo` load.
 * - Reads `VITE_SCRATCH_DETECT_ONNX_URL` (default `https://templates.gleedwave.ai/models/scratch_detect_fp16.onnx`)
 *   and `VITE_MIGAN_ONNX_URL` (default `https://templates.gleedwave.ai/models/migan_inpaint_fp16.onnx`).
 * - Supports optional Rubylith-style mask preview overlay, live cancellation, sequential session release,
 *   and graceful 404 skipping without mutating the user's canvas.
 */

import type {
  ScratchRepairBackend,
  ScratchRepairWorkerRequest,
  ScratchRepairWorkerResponse,
} from './photoScratchRepair.worker';

export type { ScratchRepairBackend };

export const DEFAULT_SCRATCH_DETECT_ONNX_URL =
  'https://templates.gleedwave.ai/models/scratch_detect_fp16.onnx';
export const DEFAULT_MIGAN_ONNX_URL =
  'https://templates.gleedwave.ai/models/migan_inpaint_fp16.onnx';

export function getScratchDetectOnnxUrl(): string {
  const configured = import.meta.env.VITE_SCRATCH_DETECT_ONNX_URL as string | undefined;
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_SCRATCH_DETECT_ONNX_URL;
}

export function getMiganOnnxUrl(): string {
  const configured = import.meta.env.VITE_MIGAN_ONNX_URL as string | undefined;
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_MIGAN_ONNX_URL;
}

export interface ScratchRepairRunOptions {
  /** Detection sensitivity 0..100 (default 50) */
  sensitivity: number;
  /** Morphological dilation in pixels (0..4, default 2) */
  dilationPx: number;
  maxDimension?: number;
  detectModelUrl?: string;
  inpaintModelUrl?: string;
  /** True during Auto-Restore so MI-GAN session is released immediately before the next stage */
  releaseAfterRun?: boolean;
  /** Include compact binary mask bytes so UI can toggle scratch mask preview */
  returnMask?: boolean;
  signal?: AbortSignal;
  onProgress?: (
    stage: 'detect' | 'inpaint',
    percent: number,
    message: string,
    backend?: ScratchRepairBackend,
  ) => void;
}

export type ScratchRepairRunResult =
  | {
      status: 'ok';
      canvas: HTMLCanvasElement;
      maskBytes?: Uint8Array;
      width: number;
      height: number;
      maskedPixels: number;
      coveragePct: number;
      dirtyTiles: number;
      totalTiles: number;
      backend: ScratchRepairBackend;
      elapsedMs: number;
    }
  | {
      status: 'unavailable';
      stage: 'detect' | 'inpaint';
      message: string;
    };

type PendingWorkerResult =
  | {
      status: 'ok';
      rgba: Uint8ClampedArray;
      maskBytes?: Uint8Array;
      width: number;
      height: number;
      maskedPixels: number;
      coveragePct: number;
      dirtyTiles: number;
      totalTiles: number;
      backend: ScratchRepairBackend;
      elapsedMs: number;
    }
  | {
      status: 'unavailable';
      stage: 'detect' | 'inpaint';
      message: string;
    };

let workerInstance: Worker | null = null;
let nextReqId = 1;
const pending = new Map<
  number,
  {
    resolve: (res: PendingWorkerResult) => void;
    reject: (err: Error) => void;
    onProgress?: (
      stage: 'detect' | 'inpaint',
      percent: number,
      message: string,
      backend?: ScratchRepairBackend,
    ) => void;
  }
>();

function isMobileOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android|Mobile/i.test(ua) || (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua));
}

function createAbortError(msg = 'Scratch repair cancelled'): Error {
  const err = new Error(msg);
  err.name = 'AbortError';
  return err;
}

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('./photoScratchRepair.worker.ts', import.meta.url),
      { type: 'module' },
    );
    workerInstance.onmessage = (event: MessageEvent<ScratchRepairWorkerResponse>) => {
      const msg = event.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      if (msg.type === 'progress') {
        entry.onProgress?.(msg.stage, msg.percent, msg.message, msg.backend);
        return;
      }
      pending.delete(msg.id);
      if (msg.type === 'unavailable') {
        entry.resolve({
          status: 'unavailable',
          stage: msg.stage,
          message: msg.message,
        });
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
        maskBytes: msg.maskBytes ? new Uint8Array(msg.maskBytes) : undefined,
        width: msg.width,
        height: msg.height,
        maskedPixels: msg.maskedPixels,
        coveragePct: msg.coveragePct,
        dirtyTiles: msg.dirtyTiles,
        totalTiles: msg.totalTiles,
        backend: msg.backend,
        elapsedMs: msg.elapsedMs,
      });
    };
    workerInstance.onerror = (ev) => {
      const err = new Error(ev.message || 'Scratch repair worker crashed');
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
 * Renders a Rubylith-tinted overlay of the detected scratch mask over `baseCanvas`
 * for interactive inspection before applying.
 */
export function buildScratchMaskOverlayCanvas(
  baseCanvas: HTMLCanvasElement,
  maskBytes: Uint8Array,
  width: number,
  height: number,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return baseCanvas;
  ctx.drawImage(baseCanvas, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  const len = Math.min(maskBytes.length, width * height);
  for (let i = 0; i < len; i += 1) {
    if (maskBytes[i] > 0) {
      const di = i * 4;
      d[di] = Math.min(255, Math.round(d[di] * 0.35 + 244 * 0.65));
      d[di + 1] = Math.round(d[di + 1] * 0.35 + 63 * 0.65);
      d[di + 2] = Math.round(d[di + 2] * 0.35 + 94 * 0.65);
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Runs automatic scratch/crack detection followed sequentially by tiled MI-GAN repair.
 * Returns `{ status: 'unavailable', stage, message }` cleanly on 404 without throwing or mutating canvas.
 */
export async function runAutoScratchRepair(
  sourceCanvas: HTMLCanvasElement,
  options: ScratchRepairRunOptions,
): Promise<ScratchRepairRunResult> {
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
  if (!wctx) throw new Error('Canvas 2D context unavailable for Scratch Repair.');
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.drawImage(sourceCanvas, 0, 0, w, h);
  const imgData = wctx.getImageData(0, 0, w, h);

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
        worker.postMessage({ type: 'cancel', id } satisfies ScratchRepairWorkerRequest);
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
        type: 'repair-scratches',
        id,
        detectModelUrl: options.detectModelUrl ?? getScratchDetectOnnxUrl(),
        inpaintModelUrl: options.inpaintModelUrl ?? getMiganOnnxUrl(),
        width: w,
        height: h,
        rgba: copyBuf,
        sensitivity: options.sensitivity,
        dilationPx: options.dilationPx,
        releaseAfterRun: options.releaseAfterRun ?? false,
        returnMask: options.returnMask ?? false,
      } satisfies ScratchRepairWorkerRequest,
      [copyBuf],
    );
  });

  if (res.status === 'unavailable') {
    workCanvas.width = 0;
    workCanvas.height = 0;
    return res;
  }

  wctx.putImageData(
    new ImageData(new Uint8ClampedArray(res.rgba), res.width, res.height),
    0,
    0,
  );

  return {
    status: 'ok',
    canvas: workCanvas,
    maskBytes: res.maskBytes,
    width: res.width,
    height: res.height,
    maskedPixels: res.maskedPixels,
    coveragePct: res.coveragePct,
    dirtyTiles: res.dirtyTiles,
    totalTiles: res.totalTiles,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

export function releaseScratchRepairSession(): void {
  try {
    workerInstance?.postMessage({ type: 'release' } satisfies ScratchRepairWorkerRequest);
  } catch {
    // ignore
  }
}

export function cancelPendingScratchRepairRequests(): void {
  if (!workerInstance) return;
  for (const [id, entry] of pending) {
    try {
      workerInstance.postMessage({ type: 'cancel', id } satisfies ScratchRepairWorkerRequest);
    } catch {
      // ignore
    }
    entry.reject(createAbortError());
  }
  pending.clear();
}

export function disposeScratchRepairWorker(): void {
  cancelPendingScratchRepairRequests();
  if (workerInstance) {
    try {
      workerInstance.postMessage({ type: 'dispose' } satisfies ScratchRepairWorkerRequest);
      workerInstance.terminate();
    } catch {
      // ignore
    }
    workerInstance = null;
  }
}
