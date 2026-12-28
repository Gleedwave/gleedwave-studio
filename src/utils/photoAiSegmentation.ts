/**
 * Main-thread controller for the lazy-loaded ONNX / WebGPU photo segmentation worker.
 *
 * - Spawns `photoAiSegmentation.worker.ts` lazily on first Background Remove or Sky Replace click.
 * - Produces true 8-bit soft alpha mattes (`maskDataUrl` with white RGB + soft Alpha)
 *   compatible with both `destination-in` Canvas compositing and B&W Layer Mask thumbnails.
 * - Provides 6 R2-hosted high-res Sky Replace presets + dominant sky RGB/luminance sampling
 *   for Foreground Match relighting.
 */

import type {
  ActiveBackend,
  WorkerErrorEvent,
  WorkerProgressEvent,
  WorkerRequest,
  WorkerResultEvent,
} from '../workers/photoAiSegmentation.worker';

export type { ActiveBackend };

export interface SegmentationProgress {
  stage: WorkerProgressEvent['stage'];
  percent: number;
  message: string;
  modelId?: string;
  backend?: ActiveBackend;
}

export interface BackgroundMaskResult {
  maskDataUrl: string;
  width: number;
  height: number;
  backend: ActiveBackend;
  modelId: string;
  cached: boolean;
  elapsedMs: number;
}

export interface SkyMaskResult {
  maskDataUrl: string;
  width: number;
  height: number;
  horizonY: number; // 0..1
  skyCoverage: number; // 0..1
  backend: ActiveBackend;
  modelId: string;
  cached: boolean;
  elapsedMs: number;
}

export interface SkyPreset {
  id: string;
  name: string;
  url: string;
  /** Dominant sky RGB (0..255) used for instant Foreground Match relighting */
  dominantRgb: [number, number, number];
  /** Average sky luminance (0..1) */
  luminance: number;
  /** Preview gradient for instant swatch render before image decodes */
  swatchGradient: string;
}

const R2_SKIES_BASE = 'https://templates.gleedwave.ai/photo/skies';

export const SKY_PRESETS: readonly SkyPreset[] = [
  {
    id: 'clear-blue',
    name: 'Clear Blue',
    url: `${R2_SKIES_BASE}/clear-blue.jpg`,
    dominantRgb: [108, 174, 232],
    luminance: 0.68,
    swatchGradient: 'linear-gradient(180deg, #185ab2 0%, #408cda 55%, #cee8fa 100%)',
  },
  {
    id: 'golden-sunset',
    name: 'Golden Sunset',
    url: `${R2_SKIES_BASE}/golden-sunset.jpg`,
    dominantRgb: [232, 146, 86],
    luminance: 0.64,
    swatchGradient: 'linear-gradient(180deg, #202a56 0%, #d06c4e 55%, #ffe094 100%)',
  },
  {
    id: 'dramatic-clouds',
    name: 'Dramatic Clouds',
    url: `${R2_SKIES_BASE}/dramatic-clouds.jpg`,
    dominantRgb: [122, 144, 168],
    luminance: 0.56,
    swatchGradient: 'linear-gradient(180deg, #1e3456 0%, #587292 55%, #ccd8e4 100%)',
  },
  {
    id: 'milky-way-night',
    name: 'Milky Way / Night',
    url: `${R2_SKIES_BASE}/milky-way-night.jpg`,
    dominantRgb: [26, 44, 86],
    luminance: 0.19,
    swatchGradient: 'linear-gradient(180deg, #040816 0%, #0e1a3a 60%, #223458 100%)',
  },
  {
    id: 'pastel-dawn',
    name: 'Pastel Dawn',
    url: `${R2_SKIES_BASE}/pastel-dawn.jpg`,
    dominantRgb: [228, 184, 198],
    luminance: 0.74,
    swatchGradient: 'linear-gradient(180deg, #4c6ca8 0%, #e2aec2 60%, #feead0 100%)',
  },
  {
    id: 'stormy',
    name: 'Stormy',
    url: `${R2_SKIES_BASE}/stormy.jpg`,
    dominantRgb: [64, 76, 92],
    luminance: 0.32,
    swatchGradient: 'linear-gradient(180deg, #121824 0%, #3a4452 55%, #667686 100%)',
  },
] as const;

let sharedWorker: Worker | null = null;
let nextRequestId = 1;

interface PendingJob {
  resolve: (res: WorkerResultEvent) => void;
  reject: (err: Error) => void;
  onProgress?: (p: SegmentationProgress) => void;
}

const pendingJobs = new Map<number, PendingJob>();

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL('../workers/photoAiSegmentation.worker.ts', import.meta.url),
      { type: 'module' },
    );
    sharedWorker.onmessage = (event: MessageEvent<WorkerProgressEvent | WorkerResultEvent | WorkerErrorEvent>) => {
      const data = event.data;
      if (!data || typeof data.id !== 'number') return;
      const job = pendingJobs.get(data.id);
      if (!job) return;
      if (data.type === 'progress') {
        job.onProgress?.({
          stage: data.stage,
          percent: data.percent,
          message: data.message,
          modelId: data.modelId,
          backend: data.backend,
        });
      } else if (data.type === 'result') {
        pendingJobs.delete(data.id);
        job.resolve(data);
      } else if (data.type === 'error') {
        pendingJobs.delete(data.id);
        job.reject(new Error(data.error));
      }
    };
    sharedWorker.onerror = (err) => {
      const error = new Error(err.message || 'ONNX segmentation worker crashed');
      for (const [, job] of pendingJobs) {
        job.reject(error);
      }
      pendingJobs.clear();
      sharedWorker?.terminate();
      sharedWorker = null;
    };
  }
  return sharedWorker;
}

function loadCorsImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for segmentation'));
    img.src = src;
  });
}

async function extractRgbaFromSrc(
  src: string,
  maxDimension = 1536,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; naturalWidth: number; naturalHeight: number }> {
  const img = await loadCorsImage(src);
  const naturalWidth = Math.max(1, img.naturalWidth || img.width || 1080);
  const naturalHeight = Math.max(1, img.naturalHeight || img.height || 1080);

  const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(img, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  return {
    rgba: imgData.data,
    width,
    height,
    naturalWidth,
    naturalHeight,
  };
}

/**
 * Encodes an 8-bit soft alpha matte (0..255) into a lossless PNG data URL with
 * white RGB (255,255,255) and Alpha = matte[p].
 * Works seamlessly for BOTH Canvas `destination-in` masking and black-backed B&W mask thumbnails.
 */
export function alphaMatteToMaskDataUrl(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const imgData = ctx.createImageData(width, height);
  const d = imgData.data;
  for (let p = 0; p < alpha.length; p += 1) {
    const i = p * 4;
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
    d[i + 3] = alpha[p];
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Samples dominant RGB color and average luminance from a sky image URL or data URL
 * so Foreground Match can relight the foreground to match any preset or custom sky.
 */
export async function sampleSkyLighting(
  skySrc: string,
): Promise<{ dominantRgb: [number, number, number]; luminance: number }> {
  const presetHit = SKY_PRESETS.find((p) => p.url === skySrc);
  if (presetHit) {
    return {
      dominantRgb: [...presetHit.dominantRgb] as [number, number, number],
      luminance: presetHit.luminance,
    };
  }
  try {
    const img = await loadCorsImage(skySrc);
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { dominantRgb: [135, 175, 220], luminance: 0.6 };
    ctx.drawImage(img, 0, 0, 64, 36);
    const d = ctx.getImageData(0, 0, 64, 36).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let wSum = 0;
    for (let y = 0; y < 36; y += 1) {
      // Weight horizon/mid-sky slightly higher for realistic ambient bounce light
      const wy = 0.7 + (y / 35) * 0.6;
      for (let x = 0; x < 64; x += 1) {
        const i = (y * 64 + x) * 4;
        rSum += d[i] * wy;
        gSum += d[i + 1] * wy;
        bSum += d[i + 2] * wy;
        wSum += wy;
      }
    }
    const r = Math.round(rSum / Math.max(1, wSum));
    const g = Math.round(gSum / Math.max(1, wSum));
    const b = Math.round(bSum / Math.max(1, wSum));
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return { dominantRgb: [r, g, b], luminance };
  } catch {
    return { dominantRgb: [135, 175, 220], luminance: 0.6 };
  }
}

function dispatchWorkerTask(
  req: Omit<WorkerRequest, 'id'>,
  transfer: Transferable[],
  onProgress?: (p: SegmentationProgress) => void,
): Promise<WorkerResultEvent> {
  const worker = getWorker();
  const id = nextRequestId++;
  return new Promise<WorkerResultEvent>((resolve, reject) => {
    pendingJobs.set(id, { resolve, reject, onProgress });
    worker.postMessage({ ...req, id } satisfies WorkerRequest, transfer);
  });
}

export async function probeAiBackend(): Promise<{ backend: ActiveBackend; modelId: string }> {
  const res = await dispatchWorkerTask({ task: 'probe' }, []);
  return { backend: res.backend, modelId: res.modelId };
}

export async function segmentBackgroundOnnx(
  imageSrc: string,
  options?: {
    preferFast?: boolean;
    onProgress?: (p: SegmentationProgress) => void;
  },
): Promise<BackgroundMaskResult> {
  options?.onProgress?.({
    stage: 'loading-runtime',
    percent: 2,
    message: 'Preparing image pixels for ONNX worker…',
  });

  const { rgba, width, height } = await extractRgbaFromSrc(imageSrc, 1536);
  const copy = new Uint8ClampedArray(rgba);

  const res = await dispatchWorkerTask(
    {
      task: 'remove-bg',
      width,
      height,
      rgba: copy.buffer as ArrayBuffer,
      preferFast: options?.preferFast,
    },
    [copy.buffer as ArrayBuffer],
    options?.onProgress,
  );

  if (!res.alpha) {
    throw new Error('Background segmentation returned empty alpha buffer');
  }

  const alpha = new Uint8ClampedArray(res.alpha);
  const maskDataUrl = alphaMatteToMaskDataUrl(alpha, res.width, res.height);

  return {
    maskDataUrl,
    width: res.width,
    height: res.height,
    backend: res.backend,
    modelId: res.modelId,
    cached: res.cached,
    elapsedMs: res.elapsedMs,
  };
}

export async function segmentSkyOnnx(
  imageSrc: string,
  onProgress?: (p: SegmentationProgress) => void,
): Promise<SkyMaskResult> {
  onProgress?.({
    stage: 'loading-runtime',
    percent: 2,
    message: 'Preparing image pixels for Sky AI worker…',
  });

  const { rgba, width, height } = await extractRgbaFromSrc(imageSrc, 1280);
  const copy = new Uint8ClampedArray(rgba);

  const res = await dispatchWorkerTask(
    {
      task: 'segment-sky',
      width,
      height,
      rgba: copy.buffer as ArrayBuffer,
    },
    [copy.buffer as ArrayBuffer],
    onProgress,
  );

  if (!res.alpha) {
    throw new Error('Sky segmentation returned empty alpha buffer');
  }

  const alpha = new Uint8ClampedArray(res.alpha);
  const maskDataUrl = alphaMatteToMaskDataUrl(alpha, res.width, res.height);

  return {
    maskDataUrl,
    width: res.width,
    height: res.height,
    horizonY: res.horizonY ?? 0.55,
    skyCoverage: res.skyCoverage ?? 0.35,
    backend: res.backend,
    modelId: res.modelId,
    cached: res.cached,
    elapsedMs: res.elapsedMs,
  };
}
