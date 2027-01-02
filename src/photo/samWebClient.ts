/**
 * Lazy-loaded main-thread client for Click-to-Select object/person segmentation.
 *
 * Delegates directly to our shared lazy AI worker (`src/lib/aiWorkerClient.ts` ->
 * `src/workers/aiWorker.ts`), backed exclusively by Cloudflare R2
 * (`https://templates.gleedwave.ai/models/sam2.1-hiera-tiny-ONNX/`):
 *
 * - Never spawns a worker or triggers network downloads on module import.
 * - Lazily uses `encodeSam2Image()` and `runSam2Mask()` on demand.
 * - Caches the active image embedding key (`imageKey + dimensions`) so repeated
 *   clicks on the same photo skip re-encoding and run only the fast mask decoder.
 * - Returns an `HTMLCanvasElement` mask matching the source image dimensions,
 *   directly compatible with `handleRunObjectRemoval(layerId, sourceCanvas, maskCanvas)`.
 */

import {
  AiWorkerClientError,
  disposeAiRuntime,
  encodeSam2Image,
  getAiRuntimeStatus,
  runSam2Mask,
  type AiBackend,
  type AiProgressEvent,
} from '../lib/aiWorkerClient';

export type SamBackend = AiBackend;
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

let lastEncodedCacheKey: string | null = null;
let lastEncodedMeta: {
  imageKey: string;
  width: number;
  height: number;
  backend: SamBackend;
} | null = null;

const activeAbortControllers = new Set<AbortController>();

function createAbortError(message = 'Smart select request cancelled'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function linkAbortSignal(external?: AbortSignal): {
  controller: AbortController;
  cleanup: () => void;
} {
  const controller = new AbortController();
  activeAbortControllers.add(controller);

  let onExternalAbort: (() => void) | undefined;
  if (external) {
    if (external.aborted) {
      controller.abort();
    } else {
      onExternalAbort = () => controller.abort();
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    controller,
    cleanup: () => {
      activeAbortControllers.delete(controller);
      if (external && onExternalAbort) {
        external.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function normalizeSamError(err: unknown): Error {
  if (err instanceof AiWorkerClientError) {
    if (err.code === 'CANCELLED') {
      return createAbortError(err.userMessage);
    }
    const out = new Error(err.userMessage || err.message);
    Object.assign(out, { code: err.code, status: err.status, missingUrl: err.missingUrl });
    return out;
  }
  return err instanceof Error ? err : new Error(String(err));
}

function mapAiProgress(
  ev: AiProgressEvent,
  fallbackStage: SamProgressStage,
): SamProgress {
  let stage: SamProgressStage = fallbackStage;
  if (ev.stage === 'loading-runtime' || ev.stage === 'downloading-model' || ev.stage === 'initializing') {
    stage = 'loading-model';
  } else if (ev.stage === 'postprocessing') {
    stage = 'ready';
  }
  return {
    stage,
    percent: ev.percent,
    message: ev.message,
    backend: ev.backend,
  };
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

function extractRgba(
  imageCanvas: HTMLCanvasElement | OffscreenCanvas,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const width = Math.max(1, Math.round(imageCanvas.width));
  const height = Math.max(1, Math.round(imageCanvas.height));

  const ctx = imageCanvas.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;

  if (ctx) {
    const imageData = ctx.getImageData(0, 0, width, height);
    return { rgba: new Uint8ClampedArray(imageData.data), width, height };
  }

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = width;
  tempCanvas.height = height;
  const tempCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
  if (!tempCtx) {
    throw new Error('Unable to acquire 2D canvas context to encode image for smart select.');
  }
  tempCtx.drawImage(imageCanvas as CanvasImageSource, 0, 0, width, height);
  const imageData = tempCtx.getImageData(0, 0, width, height);
  return { rgba: new Uint8ClampedArray(imageData.data), width, height };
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

function alphaToMaskImageData(
  rawAlpha: Uint8ClampedArray,
  width: number,
  height: number,
  dilateRadius: number,
  featherRadius: number,
): { maskImageData: ImageData; area: number } {
  const pixelCount = width * height;
  const binary = new Uint8ClampedArray(pixelCount);
  let area = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    if (rawAlpha[i] >= 128) {
      binary[i] = 255;
      area += 1;
    }
  }

  const dilated =
    dilateRadius > 0 ? dilateAlphaMask(binary, width, height, dilateRadius) : binary;
  const finalAlpha =
    featherRadius > 0 ? featherAlphaMask(dilated, width, height, featherRadius) : dilated;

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

  return {
    maskImageData: new ImageData(rgba, width, height),
    area,
  };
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
 * Probes the shared lazy AI worker readiness for SAM 2.1 Click-to-Select.
 * Keeps initial `/photo` load completely model-free; weights load lazily on first `encodeImage()`.
 */
export async function warmupSam(
  onProgress?: SamProgressCallback,
  signal?: AbortSignal,
): Promise<{ backend: SamBackend; modelId: string; elapsedMs: number }> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const t0 = performance.now();
  onProgress?.({
    stage: 'loading-model',
    percent: 25,
    message: 'Preparing SAM 2.1 smart select…',
  });
  try {
    const status = await getAiRuntimeStatus();
    if (signal?.aborted) {
      throw createAbortError();
    }
    const backend: SamBackend = status.webGpuAvailable ? 'webgpu' : 'wasm';
    onProgress?.({
      stage: 'ready',
      percent: 100,
      message: 'Smart select ready',
      backend,
    });
    return {
      backend,
      modelId: 'sam2.1-hiera-tiny-ONNX',
      elapsedMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    throw normalizeSamError(err);
  }
}

/**
 * Encodes the active photo via the shared R2-backed SAM 2.1 worker and caches its embedding.
 * Repeated calls for the same `imageKey` and canvas dimensions return immediately.
 */
export async function encodeImage(
  imageCanvas: HTMLCanvasElement | OffscreenCanvas,
  imageKey: string,
  onProgress?: SamProgressCallback,
  options?: SamEncodeOptions,
): Promise<SamEncodeResult> {
  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  const width = Math.max(1, Math.round(imageCanvas.width));
  const height = Math.max(1, Math.round(imageCanvas.height));
  const cacheKey = `${imageKey}:${width}x${height}`;

  if (lastEncodedCacheKey === cacheKey && lastEncodedMeta) {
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

  const { rgba } = extractRgba(imageCanvas);
  const { controller, cleanup } = linkAbortSignal(options?.signal);

  try {
    const res = await encodeSam2Image(imageKey, rgba, width, height, {
      signal: controller.signal,
      onProgress: onProgress
        ? (ev) => onProgress(mapAiProgress(ev, 'encoding'))
        : undefined,
    });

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
  } catch (err) {
    throw normalizeSamError(err);
  } finally {
    cleanup();
  }
}

/**
 * Runs the SAM 2.1 mask decoder for one or more normalized click coordinates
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
  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  const normalizedPoints = normalizePoints(points);
  if (normalizedPoints.length === 0) {
    throw new Error('At least one click point is required for smart select.');
  }

  const targetImageKey = options?.imageKey ?? lastEncodedMeta?.imageKey;
  const targetWidth = lastEncodedMeta?.width ?? 0;
  const targetHeight = lastEncodedMeta?.height ?? 0;

  if (!targetImageKey || targetWidth <= 0 || targetHeight <= 0) {
    throw new Error('No encoded image found. Call encodeImage() before segmentAtPoints().');
  }

  const { controller, cleanup } = linkAbortSignal(options?.signal);

  try {
    const res = await runSam2Mask(
      {
        imageKey: targetImageKey,
        width: targetWidth,
        height: targetHeight,
        points: normalizedPoints,
        normalized: true,
        multimaskOutput: options?.selectionGranularity !== 'part',
        maskThreshold: options?.maskThreshold ?? 0.0,
      },
      {
        signal: controller.signal,
        onProgress: onProgress
          ? (ev) => onProgress(mapAiProgress(ev, 'decoding'))
          : undefined,
      },
    );

    const { maskImageData, area } = alphaToMaskImageData(
      res.alpha,
      res.width,
      res.height,
      options?.dilateRadius ?? 3,
      options?.featherRadius ?? 2,
    );
    const maskCanvas = maskImageDataToCanvas(maskImageData);
    const pixelCount = Math.max(1, res.width * res.height);

    const candidates: SamMaskCandidate[] = [
      {
        index: res.selectedMaskIndex,
        area,
        areaFraction: area / pixelCount,
        iouScore: res.iouScore,
      },
    ];

    return {
      maskCanvas,
      maskImageData,
      width: res.width,
      height: res.height,
      iouScore: res.iouScore,
      selectedMaskIndex: res.selectedMaskIndex,
      candidates,
      backend: res.backend,
      elapsedMs: res.elapsedMs,
    };
  } catch (err) {
    throw normalizeSamError(err);
  } finally {
    cleanup();
  }
}

/**
 * Cancels all in-flight smart select requests without terminating the shared AI worker.
 */
export function cancelPendingSamRequests(): void {
  for (const controller of activeAbortControllers) {
    controller.abort();
  }
  activeAbortControllers.clear();
}

/**
 * Clears the cached SAM image metadata so the next click re-encodes the new photo.
 */
export async function clearSamImageCache(): Promise<void> {
  lastEncodedCacheKey = null;
  lastEncodedMeta = null;
}

/**
 * Releases the active SAM 2.1 session in the shared AI worker and frees GPU/WASM memory.
 */
export function disposeSamWorker(): void {
  cancelPendingSamRequests();
  lastEncodedCacheKey = null;
  lastEncodedMeta = null;
  void disposeAiRuntime().catch(() => {
    // Ignore disposal errors
  });
}
