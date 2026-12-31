/**
 * Lazy client for AI Face Recovery.
 *
 * - Reuses existing MediaPipe `FaceLandmarker` via `partMaskParser.ts` to detect faces & eye landmarks.
 * - Crops aligned 512x512 face regions, runs `photoFaceRestore.worker.ts` (ONNX WebGPU/WASM with
 *   graceful client-side bilateral + micro-contrast + eye crispness fallback), and composites back
 *   with a soft feathered oval mask so untouched pixels outside the face remain exact.
 * - Strictly lazy-loaded: zero network or worker activity until user toggles Face Recovery.
 */

import {
  detectFaceLandmarksForRecovery,
  type DetectedFaceRegion,
} from './partMaskParser';
import type {
  FaceCropEyeMeta,
  FaceRestoreBackend,
  FaceRestoreWorkerRequest,
  FaceRestoreWorkerResponse,
} from './photoFaceRestore.worker';

export const DEFAULT_FACE_RESTORE_MODEL_URL =
  (import.meta.env.VITE_FACE_RESTORE_ONNX_URL as string | undefined)?.trim() ||
  'https://templates.gleedwave.ai/models/face_restore_fp16.onnx';

export const FACE_RESTORE_FALLBACK_NOTE =
  'Using fast client-side face enhance — upload face_restore_fp16.onnx to R2 for neural recovery';

export interface FaceRestoreRunOptions {
  strength: number;
  eyeCrispness: number;
  maxDimension?: number;
  signal?: AbortSignal;
  onStatus?: (msg: string) => void;
}

export interface FaceRestoreRunResult {
  canvas: HTMLCanvasElement;
  detectedFaces: number;
  backend: FaceRestoreBackend;
  usedFallback: boolean;
}

const CROP_SIZE = 512;

let workerInstance: Worker | null = null;
let nextReqId = 1;
const pending = new Map<
  number,
  {
    resolve: (res: {
      rgba: Uint8ClampedArray;
      backend: FaceRestoreBackend;
      usedFallback: boolean;
    }) => void;
    reject: (err: Error) => void;
    onStatus?: (msg: string) => void;
  }
>();

// Cache detected faces per photo so slider drags don't re-run MediaPipe FaceLandmarker
let lastDetectedCache: {
  photoKey: string;
  faces: DetectedFaceRegion[];
} | null = null;

function isMobileOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua));
}

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('./photoFaceRestore.worker.ts', import.meta.url),
      { type: 'module' },
    );
    workerInstance.onmessage = (event: MessageEvent<FaceRestoreWorkerResponse>) => {
      const msg = event.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      if (msg.type === 'progress') {
        entry.onStatus?.(msg.message);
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
        backend: msg.backend,
        usedFallback: msg.usedFallback,
      });
    };
    workerInstance.onerror = (ev) => {
      for (const [, entry] of pending) {
        entry.reject(new Error(ev.message || 'Face restore worker error'));
      }
      pending.clear();
    };
  }
  return workerInstance;
}

function runWorkerCrop(
  cropRgba: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number,
  eyeCrispness: number,
  leftEye: FaceCropEyeMeta,
  rightEye: FaceCropEyeMeta,
  signal?: AbortSignal,
  onStatus?: (msg: string) => void,
): Promise<{ rgba: Uint8ClampedArray; backend: FaceRestoreBackend; usedFallback: boolean }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error('Cancelled');
      err.name = 'AbortError';
      reject(err);
      return;
    }
    const id = nextReqId++;
    const worker = getWorker();
    const copyBuf = new Uint8ClampedArray(cropRgba).buffer;

    const onAbort = () => {
      worker.postMessage({ type: 'cancel', id } satisfies FaceRestoreWorkerRequest);
      const entry = pending.get(id);
      if (entry) {
        pending.delete(id);
        const err = new Error('Cancelled');
        err.name = 'AbortError';
        entry.reject(err);
      }
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    pending.set(id, {
      resolve: (res) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(res);
      },
      reject: (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
      onStatus,
    });

    worker.postMessage(
      {
        type: 'restore-crop',
        id,
        modelUrl: DEFAULT_FACE_RESTORE_MODEL_URL,
        width,
        height,
        rgba: copyBuf,
        strength,
        eyeCrispness,
        leftEye,
        rightEye,
      } satisfies FaceRestoreWorkerRequest,
      [copyBuf],
    );
  });
}

/**
 * Create a soft feathered oval mask on a 512x512 canvas for seamless face compositing.
 */
function buildFeatheredOvalMask(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(0.92, 1.0);
  const grad = ctx.createRadialGradient(0, 0, size * 0.24, 0, 0, size * 0.48);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.95)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return c;
}

let cachedOvalMask: HTMLCanvasElement | null = null;

/**
 * Detect faces (using cached MediaPipe FaceLandmarker) and restore each face crop.
 */
export async function runFaceRecovery(
  sourceCanvas: HTMLCanvasElement,
  photoKey: string,
  options: FaceRestoreRunOptions,
): Promise<FaceRestoreRunResult> {
  const maxCap = options.maxDimension ?? (isMobileOrSafari() ? 1600 : 2560);
  const scale = Math.min(1, maxCap / Math.max(1, sourceCanvas.width, sourceCanvas.height));
  const outW = Math.max(1, Math.round(sourceCanvas.width * scale));
  const outH = Math.max(1, Math.round(sourceCanvas.height * scale));

  // 1. Detect faces via cached MediaPipe FaceLandmarker
  let faces: DetectedFaceRegion[];
  if (lastDetectedCache && lastDetectedCache.photoKey === photoKey) {
    faces = lastDetectedCache.faces;
  } else {
    options.onStatus?.('Detecting faces...');
    const detected = await detectFaceLandmarksForRecovery(sourceCanvas, photoKey, options.onStatus);
    faces = detected.faces;
    lastDetectedCache = { photoKey, faces };
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Canvas 2D context unavailable for Face Recovery.');
  outCtx.drawImage(sourceCanvas, 0, 0, outW, outH);

  if (faces.length === 0) {
    return {
      canvas: outCanvas,
      detectedFaces: 0,
      backend: 'fallback',
      usedFallback: false,
    };
  }

  if (!cachedOvalMask) {
    cachedOvalMask = buildFeatheredOvalMask(CROP_SIZE);
  }

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = CROP_SIZE;
  cropCanvas.height = CROP_SIZE;
  const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!cropCtx) throw new Error('Canvas 2D crop context unavailable.');

  const blendCanvas = document.createElement('canvas');
  blendCanvas.width = CROP_SIZE;
  blendCanvas.height = CROP_SIZE;
  const blendCtx = blendCanvas.getContext('2d');
  if (!blendCtx) throw new Error('Canvas 2D blend context unavailable.');

  let finalBackend: FaceRestoreBackend = 'fallback';
  let usedFallback = false;

  try {
    for (let i = 0; i < faces.length; i++) {
      if (options.signal?.aborted) {
        const err = new Error('Cancelled');
        err.name = 'AbortError';
        throw err;
      }
      const face = faces[i];
      const fx = face.x * outW;
      const fy = face.y * outH;
      const fw = Math.max(16, face.w * outW);
      const fh = Math.max(16, face.h * outH);
      const cx = fx + fw * 0.5;
      const cy = fy + fh * 0.5;
      const useRoll = Math.abs(face.rollRad) > 0.035 && Math.abs(face.rollRad) < 0.7 ? face.rollRad : 0;

      // Draw aligned 512x512 face crop
      cropCtx.clearRect(0, 0, CROP_SIZE, CROP_SIZE);
      cropCtx.save();
      cropCtx.translate(CROP_SIZE * 0.5, CROP_SIZE * 0.5);
      if (useRoll !== 0) cropCtx.rotate(-useRoll);
      cropCtx.scale(CROP_SIZE / fw, CROP_SIZE / fh);
      cropCtx.drawImage(sourceCanvas, 0, 0, sourceCanvas.width, sourceCanvas.height, -cx, -cy, outW, outH);
      cropCtx.restore();

      const cropData = cropCtx.getImageData(0, 0, CROP_SIZE, CROP_SIZE);
      const leftEyeInCrop: FaceCropEyeMeta = {
        x: Math.max(0, Math.min(1, (face.leftEye.x - face.x) / Math.max(1e-4, face.w))),
        y: Math.max(0, Math.min(1, (face.leftEye.y - face.y) / Math.max(1e-4, face.h))),
        r: Math.max(0.03, face.leftEye.r / Math.max(1e-4, Math.max(face.w, face.h))),
      };
      const rightEyeInCrop: FaceCropEyeMeta = {
        x: Math.max(0, Math.min(1, (face.rightEye.x - face.x) / Math.max(1e-4, face.w))),
        y: Math.max(0, Math.min(1, (face.rightEye.y - face.y) / Math.max(1e-4, face.h))),
        r: Math.max(0.03, face.rightEye.r / Math.max(1e-4, Math.max(face.w, face.h))),
      };

      const res = await runWorkerCrop(
        cropData.data,
        CROP_SIZE,
        CROP_SIZE,
        options.strength,
        options.eyeCrispness,
        leftEyeInCrop,
        rightEyeInCrop,
        options.signal,
        options.onStatus,
      );
      finalBackend = res.backend;
      usedFallback = usedFallback || res.usedFallback;

      // Put restored crop onto blendCanvas and apply feathered oval alpha mask
      const restoredImg = new ImageData(new Uint8ClampedArray(res.rgba), CROP_SIZE, CROP_SIZE);
      blendCtx.globalCompositeOperation = 'source-over';
      blendCtx.clearRect(0, 0, CROP_SIZE, CROP_SIZE);
      blendCtx.putImageData(restoredImg, 0, 0);
      blendCtx.globalCompositeOperation = 'destination-in';
      blendCtx.drawImage(cachedOvalMask, 0, 0);
      blendCtx.globalCompositeOperation = 'source-over';

      // Composite smoothly back onto outCanvas at exact face position/angle
      outCtx.save();
      outCtx.translate(cx, cy);
      if (useRoll !== 0) outCtx.rotate(useRoll);
      outCtx.drawImage(blendCanvas, -fw * 0.5, -fh * 0.5, fw, fh);
      outCtx.restore();
    }
  } finally {
    cropCanvas.width = 0;
    cropCanvas.height = 0;
    blendCanvas.width = 0;
    blendCanvas.height = 0;
  }

  return {
    canvas: outCanvas,
    detectedFaces: faces.length,
    backend: finalBackend,
    usedFallback,
  };
}

export function clearFaceRecoveryCache(): void {
  lastDetectedCache = null;
}

export function disposeFaceRecoveryWorker(): void {
  lastDetectedCache = null;
  if (workerInstance) {
    try {
      workerInstance.postMessage({ type: 'dispose' } satisfies FaceRestoreWorkerRequest);
      workerInstance.terminate();
    } catch {
      // ignore
    }
    workerInstance = null;
  }
  pending.clear();
}
