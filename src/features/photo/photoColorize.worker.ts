/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for client-side B&W -> Color restoration via DDColor-tiny FP16 ONNX.
 *
 * - Zero top-level ONNX imports: dynamically loads ORT only on first request.
 * - Uses `graphOptimizationLevel: 'disabled'` for fp16 RAM safety.
 * - Dynamic I/O inspection: reads `session.inputNames`, `session.outputNames`, shapes, and dtypes
 *   (`float16` / `float32` / `uint8`) at runtime.
 * - Resizes input to 512x512 (or model's static HxW), extracts predicted CIELAB chroma (a, b),
 *   bilinearly upscales chroma back to target resolution, and composites over the original
 *   full-resolution luminance (L) channel so fine detail stays sharp.
 * - Graceful 404/network handling: returns `unavailable` status without throwing.
 * - Sequential disposal: releases session immediately when `releaseAfterRun` is true (Auto-Restore),
 *   or after a 60s idle timeout for standalone runs.
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';
import {
  compositeChromaOverOriginalL,
  resizeRgbaBilinear,
  srgbBytesToLab,
  srgbBytesToNeutralLumaFloat01,
  srgbFloatToLabAb,
} from './cielabColor';
import {
  createTypedInputTensor,
  extractTensorDataAsFloat32,
  getStaticDim,
  inspectSessionInputs,
  ManagedFp16Session,
  ModelUnavailableError,
  type Fp16OnnxBackend,
} from './photoFp16OnnxRuntime';

export type ColorizeBackend = Fp16OnnxBackend;

export type ColorizeWorkerRequest =
  | {
      type: 'colorize';
      id: number;
      modelUrl: string;
      width: number;
      height: number;
      rgba: ArrayBuffer;
      intensity: number; // 0..100
      vibrance: number; // 0..100 (50 = 1.0x neutral)
      releaseAfterRun?: boolean;
      returnChroma?: boolean;
    }
  | { type: 'cancel'; id: number }
  | { type: 'release' }
  | { type: 'dispose' };

export interface ColorizeProgressEvent {
  type: 'progress';
  id: number;
  percent: number;
  message: string;
  backend?: ColorizeBackend;
}

export interface ColorizeResultEvent {
  type: 'result';
  id: number;
  width: number;
  height: number;
  resultRgba: ArrayBuffer;
  predW?: number;
  predH?: number;
  predA?: ArrayBuffer;
  predB?: ArrayBuffer;
  backend: ColorizeBackend;
  cached: boolean;
  elapsedMs: number;
}

export interface ColorizeUnavailableEvent {
  type: 'unavailable';
  id: number;
  message: string;
}

export interface ColorizeErrorEvent {
  type: 'error';
  id: number;
  error: string;
  cancelled?: boolean;
}

export type ColorizeWorkerResponse =
  | ColorizeProgressEvent
  | ColorizeResultEvent
  | ColorizeUnavailableEvent
  | ColorizeErrorEvent;

const DEFAULT_DDCOLOR_SIZE = 512;
const UNAVAILABLE_MESSAGE = 'Colorize model not yet available on server — skipped.';

const sessionManager = new ManagedFp16Session();
const cancelledIds = new Set<number>();

function throwIfCancelled(id: number): void {
  if (cancelledIds.has(id)) {
    const err = new Error('Colorize request cancelled');
    err.name = 'AbortError';
    throw err;
  }
}

function postProgress(
  id: number,
  percent: number,
  message: string,
  backend?: ColorizeBackend,
): void {
  if (cancelledIds.has(id)) return;
  self.postMessage({
    type: 'progress',
    id,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    message,
    backend,
  } satisfies ColorizeProgressEvent);
}

/**
 * Inspects dynamic input shape/dtype and prepares DDColor-tiny tensor at 512x512 (or static HxW).
 */
function buildDdcolorInputTensor(
  ort: typeof OrtModule,
  session: OrtModule.InferenceSession,
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
): { inputName: string; tensor: OrtModule.Tensor; inW: number; inH: number } {
  const inputs = inspectSessionInputs(session);
  const spec = inputs[0] ?? {
    name: session.inputNames[0] ?? 'input',
    type: 'float32',
    shape: [1, 3, DEFAULT_DDCOLOR_SIZE, DEFAULT_DDCOLOR_SIZE],
  };

  const shape = spec.shape;
  const isNhwc =
    shape.length === 4 &&
    (shape[3] === 1 || shape[3] === 3) &&
    shape[1] !== 1 &&
    shape[1] !== 3;

  const channels = isNhwc
    ? getStaticDim(shape[3], 3)
    : getStaticDim(shape[1], 3);
  const inH = isNhwc
    ? getStaticDim(shape[1], DEFAULT_DDCOLOR_SIZE)
    : getStaticDim(shape[2], DEFAULT_DDCOLOR_SIZE);
  const inW = isNhwc
    ? getStaticDim(shape[2], DEFAULT_DDCOLOR_SIZE)
    : getStaticDim(shape[3], DEFAULT_DDCOLOR_SIZE);

  const resized = resizeRgbaBilinear(srcRgba, srcW, srcH, inW, inH);
  const planeSize = inW * inH;
  const isLabInput =
    channels === 1 || /\blab\b|_l$|input_l/i.test(spec.name);
  const scaleTo255 = spec.type === 'uint8';

  const data = new Float32Array(channels * planeSize);

  for (let i = 0; i < planeSize; i += 1) {
    const ri = i * 4;
    const r = resized[ri];
    const g = resized[ri + 1];
    const b = resized[ri + 2];

    if (channels === 1) {
      const [L] = srgbBytesToLab(r, g, b);
      // Single-channel L input: [0..100] if named 'l'/'lab', else normalized [0..1]
      const val = isLabInput && !scaleTo255 ? L : (L / 100) * (scaleTo255 ? 255 : 1);
      data[i] = val;
    } else if (isLabInput && channels === 3 && !scaleTo255) {
      const [L] = srgbBytesToLab(r, g, b);
      if (isNhwc) {
        data[i * 3] = L;
        data[i * 3 + 1] = 0;
        data[i * 3 + 2] = 0;
      } else {
        data[i] = L;
        data[planeSize + i] = 0;
        data[planeSize * 2 + i] = 0;
      }
    } else {
      // Canonical DDColor input: neutral grayscale RGB reconstructed from Lab (L, 0, 0)
      const gray = srgbBytesToNeutralLumaFloat01(r, g, b) * (scaleTo255 ? 255 : 1);
      if (isNhwc) {
        data[i * 3] = gray;
        data[i * 3 + 1] = gray;
        data[i * 3 + 2] = gray;
      } else {
        data[i] = gray;
        data[planeSize + i] = gray;
        data[planeSize * 2 + i] = gray;
      }
    }
  }

  const dims = isNhwc ? [1, inH, inW, channels] : [1, channels, inH, inW];
  const tensor = createTypedInputTensor(ort, data, dims, spec.type);
  return { inputName: spec.name, tensor, inW, inH };
}

/**
 * Extracts predicted CIELAB chroma (a, b) planes from either a 2-channel ab output
 * or a 3-channel RGB/LAB output tensor.
 */
function extractPredictedChromaAb(
  outTensor: OrtModule.Tensor,
  outputName: string,
  fallbackW: number,
  fallbackH: number,
): { predA: Float32Array; predB: Float32Array; predW: number; predH: number } {
  const dims = outTensor.dims.map((d) => Number(d));
  const raw = extractTensorDataAsFloat32(outTensor);

  let isNhwc = false;
  let channels = 2;
  let predH = fallbackH;
  let predW = fallbackW;

  if (dims.length === 4) {
    if ((dims[3] === 2 || dims[3] === 3) && dims[1] !== 2 && dims[1] !== 3) {
      isNhwc = true;
      predH = dims[1] || fallbackH;
      predW = dims[2] || fallbackW;
      channels = dims[3] || 2;
    } else {
      channels = dims[1] || 2;
      predH = dims[2] || fallbackH;
      predW = dims[3] || fallbackW;
    }
  } else if (dims.length === 3) {
    if (dims[0] === 2 || dims[0] === 3) {
      channels = dims[0];
      predH = dims[1] || fallbackH;
      predW = dims[2] || fallbackW;
    } else {
      isNhwc = true;
      predH = dims[0] || fallbackH;
      predW = dims[1] || fallbackW;
      channels = dims[2] || 2;
    }
  }

  const plane = predW * predH;
  const predA = new Float32Array(plane);
  const predB = new Float32Array(plane);

  // Sample stats to auto-detect value range ([-1,1], [0,1], [0,255], or raw CIELAB [-128,127])
  let minV = Infinity;
  let maxV = -Infinity;
  const step = Math.max(1, Math.floor(raw.length / 2048));
  for (let i = 0; i < raw.length; i += step) {
    const v = raw[i];
    if (Number.isFinite(v)) {
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  const maxAbs = Math.max(Math.abs(minV), Math.abs(maxV));

  if (channels === 2) {
    // Direct predicted chroma (a, b) channels (canonical DDColor-tiny head)
    const scale = maxAbs <= 2.2 ? 128 : 1;
    for (let i = 0; i < plane; i += 1) {
      const aRaw = isNhwc ? raw[i * 2] : raw[i];
      const bRaw = isNhwc ? raw[i * 2 + 1] : raw[plane + i];
      predA[i] = Math.max(-128, Math.min(127, aRaw * scale));
      predB[i] = Math.max(-128, Math.min(127, bRaw * scale));
    }
    return { predA, predB, predW, predH };
  }

  // 3-channel output: check if LAB or RGB
  const isLabOut = /\blab\b/i.test(outputName) && minV < -2 && maxV > 2;
  if (isLabOut) {
    for (let i = 0; i < plane; i += 1) {
      const aVal = isNhwc ? raw[i * 3 + 1] : raw[plane + i];
      const bVal = isNhwc ? raw[i * 3 + 2] : raw[plane * 2 + i];
      predA[i] = Math.max(-128, Math.min(127, aVal));
      predB[i] = Math.max(-128, Math.min(127, bVal));
    }
    return { predA, predB, predW, predH };
  }

  // 3-channel predicted RGB -> convert to CIELAB and extract chroma (a, b)
  const isNegOneToOne = minV < -0.05 && maxV <= 1.5;
  const is0To255 = maxV > 2.5;
  const isBgr = /\bbgr\b/i.test(outputName);

  for (let i = 0; i < plane; i += 1) {
    let c0 = isNhwc ? raw[i * 3] : raw[i];
    let c1 = isNhwc ? raw[i * 3 + 1] : raw[plane + i];
    let c2 = isNhwc ? raw[i * 3 + 2] : raw[plane * 2 + i];

    if (isNegOneToOne) {
      c0 = c0 * 0.5 + 0.5;
      c1 = c1 * 0.5 + 0.5;
      c2 = c2 * 0.5 + 0.5;
    } else if (is0To255) {
      c0 /= 255;
      c1 /= 255;
      c2 /= 255;
    }

    const [aVal, bVal] = isBgr ? srgbFloatToLabAb(c2, c1, c0) : srgbFloatToLabAb(c0, c1, c2);
    predA[i] = aVal;
    predB[i] = bVal;
  }

  return { predA, predB, predW, predH };
}

async function handleColorize(
  req: Extract<ColorizeWorkerRequest, { type: 'colorize' }>,
): Promise<void> {
  const t0 = performance.now();
  const isCancelled = () => cancelledIds.has(req.id);
  throwIfCancelled(req.id);

  postProgress(req.id, 4, 'Preparing DDColor…');
  const srcRgba = new Uint8ClampedArray(req.rgba);

  const { result, backend, cached } = await sessionManager.runWithSession(
    req.modelUrl,
    {
      unavailableMessage: UNAVAILABLE_MESSAGE,
      releaseAfterRun: Boolean(req.releaseAfterRun),
      isCancelled,
      onDownloadProgress: (pct) => {
        postProgress(req.id, 5 + pct * 0.55, `Downloading DDColor (${pct}%)…`);
      },
      onInitializing: (ep, wasCached) => {
        postProgress(
          req.id,
          64,
          wasCached ? 'Compositing color…' : 'Initializing DDColor…',
          ep,
        );
      },
    },
    async (ort, session, activeBackend) => {
      throwIfCancelled(req.id);
      postProgress(req.id, 72, 'Compositing color…', activeBackend);

      const { inputName, tensor, inW, inH } = buildDdcolorInputTensor(
        ort,
        session,
        srcRgba,
        req.width,
        req.height,
      );

      let outputs: OrtModule.InferenceSession.OnnxValueMapType | null = null;
      try {
        outputs = await session.run({ [inputName]: tensor });
        throwIfCancelled(req.id);

        const outName = session.outputNames[0] ?? Object.keys(outputs)[0];
        const outTensor = outputs[outName];
        if (!outTensor) {
          throw new Error('DDColor-tiny ONNX model returned empty output tensor.');
        }

        postProgress(req.id, 88, 'Compositing color…', activeBackend);
        const { predA, predB, predW, predH } = extractPredictedChromaAb(
          outTensor,
          outName,
          inW,
          inH,
        );

        const resultRgba = compositeChromaOverOriginalL(
          srcRgba,
          req.width,
          req.height,
          predA,
          predB,
          predW,
          predH,
          req.intensity,
          req.vibrance,
        );

        return { resultRgba, predA, predB, predW, predH };
      } finally {
        try {
          tensor.dispose?.();
        } catch {
          // ignore
        }
        if (outputs) {
          for (const t of Object.values(outputs)) {
            try {
              t?.dispose?.();
            } catch {
              // ignore
            }
          }
        }
      }
    },
  );

  throwIfCancelled(req.id);

  const resultBuf = result.resultRgba.buffer as ArrayBuffer;
  const transferables: Transferable[] = [resultBuf];

  const payload: ColorizeResultEvent = {
    type: 'result',
    id: req.id,
    width: req.width,
    height: req.height,
    resultRgba: resultBuf,
    backend,
    cached,
    elapsedMs: Math.round(performance.now() - t0),
  };

  if (req.returnChroma) {
    const predABuf = result.predA.buffer as ArrayBuffer;
    const predBBuf = result.predB.buffer as ArrayBuffer;
    payload.predW = result.predW;
    payload.predH = result.predH;
    payload.predA = predABuf;
    payload.predB = predBBuf;
    transferables.push(predABuf, predBBuf);
  }

  self.postMessage(payload, transferables);
}

let workQueue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<ColorizeWorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req.type !== 'string') return;

  if (req.type === 'cancel') {
    cancelledIds.add(req.id);
    return;
  }

  if (req.type === 'release' || req.type === 'dispose') {
    workQueue = workQueue.then(async () => {
      await sessionManager.release();
    });
    return;
  }

  workQueue = workQueue.then(async () => {
    if (cancelledIds.has(req.id)) {
      cancelledIds.delete(req.id);
      self.postMessage({
        type: 'error',
        id: req.id,
        error: 'Cancelled',
        cancelled: true,
      } satisfies ColorizeErrorEvent);
      return;
    }

    try {
      await handleColorize(req);
    } catch (err) {
      if (err instanceof ModelUnavailableError) {
        self.postMessage({
          type: 'unavailable',
          id: req.id,
          message: err.userMessage,
        } satisfies ColorizeUnavailableEvent);
        return;
      }
      const isCancelled =
        cancelledIds.has(req.id) || (err instanceof Error && err.name === 'AbortError');
      self.postMessage({
        type: 'error',
        id: req.id,
        error: err instanceof Error ? err.message : 'Colorize worker failed.',
        cancelled: isCancelled,
      } satisfies ColorizeErrorEvent);
    } finally {
      cancelledIds.delete(req.id);
    }
  });
};
