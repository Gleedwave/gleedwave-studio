/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for Automatic Scratch/Crack Detection & MI-GAN Repair.
 *
 * Two sequential FP16 ONNX stages (at most ONE InferenceSession resident in RAM at a time):
 *  1. Scratch Detector (`scratch_detect_fp16.onnx`):
 *     - Caps max side at 1024px–1280px matching model shape (multiple-of-16 aligned when dynamic).
 *     - Outputs single-channel binary repair mask (thresholded + configurable 1–2px dilation).
 *     - Upscales mask to working resolution and IMMEDIATELY releases the detector session.
 *  2. MI-GAN Inpaint (`migan_inpaint_fp16.onnx`):
 *     - Processes overlapping 512x512 tiles (~32px overlap with smooth feathered blend)
 *       ONLY for tiles that contain masked pixels; skips clean tiles completely.
 *     - Composites only masked pixels back onto the original image so clean areas have 0 diff.
 *     - Releases immediately when `releaseAfterRun` is true (Auto-Restore), or after 60s idle timeout.
 *
 * Enforces `graphOptimizationLevel: 'disabled'`, WebGPU -> WASM fallback, dynamic I/O inspection,
 * streaming R2 download with IDB/Cache API caching, and graceful 404 skipping.
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';
import { resizeRgbaBilinear } from './cielabColor';
import {
  createTypedInputTensor,
  extractTensorDataAsFloat32,
  getStaticDim,
  inspectSessionInputs,
  isMobileOrSafariWorker,
  ManagedFp16Session,
  ModelUnavailableError,
  type Fp16OnnxBackend,
  type TensorIoSpec,
} from './photoFp16OnnxRuntime';

export type ScratchRepairBackend = Fp16OnnxBackend;

export type ScratchRepairWorkerRequest =
  | {
      type: 'repair-scratches';
      id: number;
      detectModelUrl: string;
      inpaintModelUrl: string;
      width: number;
      height: number;
      rgba: ArrayBuffer;
      /** Detection sensitivity 0..100 (default 50) */
      sensitivity: number;
      /** Morphological mask dilation in pixels (0..4, default 2) */
      dilationPx: number;
      /** Release MI-GAN session immediately after run (true during Auto-Restore) */
      releaseAfterRun?: boolean;
      /** Return compact 1-byte/px binary mask for optional UI mask overlay */
      returnMask?: boolean;
    }
  | { type: 'cancel'; id: number }
  | { type: 'release' }
  | { type: 'dispose' };

export interface ScratchRepairProgressEvent {
  type: 'progress';
  id: number;
  stage: 'detect' | 'inpaint';
  percent: number;
  message: string;
  backend?: ScratchRepairBackend;
}

export interface ScratchRepairResultEvent {
  type: 'result';
  id: number;
  width: number;
  height: number;
  resultRgba: ArrayBuffer;
  maskBytes?: ArrayBuffer;
  maskedPixels: number;
  coveragePct: number;
  dirtyTiles: number;
  totalTiles: number;
  backend: ScratchRepairBackend;
  elapsedMs: number;
}

export interface ScratchRepairUnavailableEvent {
  type: 'unavailable';
  id: number;
  stage: 'detect' | 'inpaint';
  message: string;
}

export interface ScratchRepairErrorEvent {
  type: 'error';
  id: number;
  error: string;
  cancelled?: boolean;
}

export type ScratchRepairWorkerResponse =
  | ScratchRepairProgressEvent
  | ScratchRepairResultEvent
  | ScratchRepairUnavailableEvent
  | ScratchRepairErrorEvent;

const TILE_SIZE = 512;
const TILE_OVERLAP = 32;
const DETECT_UNAVAILABLE_MSG = 'Scratch detector model not yet available on server — skipped.';
const INPAINT_UNAVAILABLE_MSG = 'MI-GAN scratch repair model not yet available on server — skipped.';

// Single managed session slot guarantees Detector & MI-GAN never coexist in RAM
const sessionManager = new ManagedFp16Session();
const cancelledIds = new Set<number>();

function throwIfCancelled(id: number): void {
  if (cancelledIds.has(id)) {
    const err = new Error('Scratch repair cancelled');
    err.name = 'AbortError';
    throw err;
  }
}

function postProgress(
  id: number,
  stage: 'detect' | 'inpaint',
  percent: number,
  message: string,
  backend?: ScratchRepairBackend,
): void {
  if (cancelledIds.has(id)) return;
  self.postMessage({
    type: 'progress',
    id,
    stage,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    message,
    backend,
  } satisfies ScratchRepairProgressEvent);
}

// ============================================================
// Stage 1: Scratch / Crack Detector (1024px–1280px max side)
// ============================================================

function resolveDetectorDimensions(
  spec: TensorIoSpec,
  srcW: number,
  srcH: number,
): { inW: number; inH: number; channels: number; isNhwc: boolean } {
  const shape = spec.shape;
  const isNhwc =
    shape.length === 4 &&
    (shape[3] === 1 || shape[3] === 3) &&
    shape[1] !== 1 &&
    shape[1] !== 3;

  const channels = isNhwc ? getStaticDim(shape[3], 3) : getStaticDim(shape[1], 3);
  const staticH = isNhwc ? getStaticDim(shape[1], 0) : getStaticDim(shape[2], 0);
  const staticW = isNhwc ? getStaticDim(shape[2], 0) : getStaticDim(shape[3], 0);

  if (staticH > 0 && staticW > 0) {
    return { inW: staticW, inH: staticH, channels, isNhwc };
  }

  // Dynamic spatial dims: cap max side at 1024px (mobile/Safari) or 1280px (desktop), align to 16px
  const maxSide = isMobileOrSafariWorker() ? 1024 : 1280;
  const scale = Math.min(1, maxSide / Math.max(1, srcW, srcH));
  const rawW = Math.max(64, Math.round(srcW * scale));
  const rawH = Math.max(64, Math.round(srcH * scale));
  const align16 = (v: number) => Math.max(16, Math.round(v / 16) * 16);

  return {
    inW: Math.min(maxSide, align16(rawW)),
    inH: Math.min(maxSide, align16(rawH)),
    channels,
    isNhwc,
  };
}

function buildDetectorInputTensor(
  ort: typeof OrtModule,
  spec: TensorIoSpec,
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
): { tensor: OrtModule.Tensor; inW: number; inH: number } {
  const { inW, inH, channels, isNhwc } = resolveDetectorDimensions(spec, srcW, srcH);
  const resized = resizeRgbaBilinear(srcRgba, srcW, srcH, inW, inH);
  const plane = inW * inH;
  const data = new Float32Array(channels * plane);
  const scale = spec.type === 'uint8' ? 1 : 1 / 255;

  for (let i = 0; i < plane; i += 1) {
    const ri = i * 4;
    const r = resized[ri] * scale;
    const g = resized[ri + 1] * scale;
    const b = resized[ri + 2] * scale;

    if (channels === 1) {
      data[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    } else if (isNhwc) {
      data[i * 3] = r;
      data[i * 3 + 1] = g;
      data[i * 3 + 2] = b;
    } else {
      data[i] = r;
      data[plane + i] = g;
      data[plane * 2 + i] = b;
    }
  }

  const dims = isNhwc ? [1, inH, inW, channels] : [1, channels, inH, inW];
  const tensor = createTypedInputTensor(ort, data, dims, spec.type);
  return { tensor, inW, inH };
}

function sigmoid(x: number): number {
  if (x >= 15) return 1;
  if (x <= -15) return 0;
  return 1 / (1 + Math.exp(-x));
}

function dilateBinaryMask(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const r = Math.max(0, Math.min(4, Math.round(radius)));
  if (r === 0) return mask;

  // Separable 1D horizontal + vertical morphological dilation for speed
  const tmp = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (mask[row + x] > 0) {
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(width - 1, x + r);
        for (let nx = x0; nx <= x1; nx += 1) {
          tmp[row + nx] = 255;
        }
      }
    }
  }

  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (tmp[row + x] > 0) {
        const y0 = Math.max(0, y - r);
        const y1 = Math.min(height - 1, y + r);
        for (let ny = y0; ny <= y1; ny += 1) {
          out[ny * width + x] = 255;
        }
      }
    }
  }
  return out;
}

function upscaleBinaryMask(
  srcMask: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): { mask: Uint8Array; maskedPixels: number } {
  if (srcW === dstW && srcH === dstH) {
    let count = 0;
    for (let i = 0; i < srcMask.length; i += 1) {
      if (srcMask[i] > 0) count += 1;
    }
    return { mask: srcMask, maskedPixels: count };
  }

  const dst = new Uint8Array(dstW * dstH);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;
  let count = 0;

  for (let y = 0; y < dstH; y += 1) {
    const sy = Math.max(0, Math.min(srcH - 1, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const ty = sy - y0;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dRow = y * dstW;

    for (let x = 0; x < dstW; x += 1) {
      const sx = Math.max(0, Math.min(srcW - 1, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const tx = sx - x0;

      const v =
        srcMask[row0 + x0] * (1 - tx) * (1 - ty) +
        srcMask[row0 + x1] * tx * (1 - ty) +
        srcMask[row1 + x0] * (1 - tx) * ty +
        srcMask[row1 + x1] * tx * ty;

      if (v >= 127.5) {
        dst[dRow + x] = 255;
        count += 1;
      }
    }
  }
  return { mask: dst, maskedPixels: count };
}

function extractBinaryScratchMask(
  outTensor: OrtModule.Tensor,
  fallbackW: number,
  fallbackH: number,
  sensitivity: number,
  dilationPx: number,
): { mask: Uint8Array; width: number; height: number } {
  const dims = outTensor.dims.map((d) => Number(d));
  const raw = extractTensorDataAsFloat32(outTensor);

  let isNhwc = false;
  let channels = 1;
  let outH = fallbackH;
  let outW = fallbackW;

  if (dims.length === 4) {
    if ((dims[3] === 1 || dims[3] === 2) && dims[1] !== 1 && dims[1] !== 2) {
      isNhwc = true;
      outH = dims[1] || fallbackH;
      outW = dims[2] || fallbackW;
      channels = dims[3] || 1;
    } else {
      channels = dims[1] || 1;
      outH = dims[2] || fallbackH;
      outW = dims[3] || fallbackW;
    }
  } else if (dims.length === 3) {
    outH = dims[1] || fallbackH;
    outW = dims[2] || fallbackW;
    channels = 1;
  } else if (dims.length === 2) {
    outH = dims[0] || fallbackH;
    outW = dims[1] || fallbackW;
    channels = 1;
  }

  const plane = outW * outH;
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
  const needsSigmoid = minV < -0.05 || maxV > 1.05;
  const is0To255 = minV >= -0.05 && maxV > 2.5;

  // Map sensitivity (0..100) -> probability threshold (0.72 down to 0.20; 50 -> 0.46)
  const clampedSens = Math.max(0, Math.min(100, sensitivity));
  const threshold = 0.72 - (clampedSens / 100) * 0.52;

  const mask = new Uint8Array(plane);

  if (channels === 2) {
    // 2-class segmentation output: channel 0 = background, channel 1 = scratch
    for (let i = 0; i < plane; i += 1) {
      const c0 = isNhwc ? raw[i * 2] : raw[i];
      const c1 = isNhwc ? raw[i * 2 + 1] : raw[plane + i];
      let prob: number;
      if (needsSigmoid) {
        const m = Math.max(c0, c1);
        const e0 = Math.exp(c0 - m);
        const e1 = Math.exp(c1 - m);
        prob = e1 / (e0 + e1);
      } else {
        prob = is0To255 ? c1 / 255 : c1;
      }
      if (prob >= threshold) mask[i] = 255;
    }
  } else {
    for (let i = 0; i < plane; i += 1) {
      const v = raw[i];
      const prob = is0To255 ? v / 255 : needsSigmoid ? sigmoid(v) : v;
      if (prob >= threshold) mask[i] = 255;
    }
  }

  const dilated = dilateBinaryMask(mask, outW, outH, dilationPx);
  return { mask: dilated, width: outW, height: outH };
}

// ============================================================
// Stage 2: Tiled MI-GAN Inpainting (512x512, ~32px overlap, dirty tiles only)
// ============================================================

function buildTileCoords(totalLen: number, tileSize: number, overlap: number): number[] {
  if (totalLen <= tileSize) return [0];
  const stride = Math.max(64, tileSize - overlap);
  const coords: number[] = [];
  for (let pos = 0; pos < totalLen; pos += stride) {
    const clamped = Math.min(pos, totalLen - tileSize);
    if (coords.length === 0 || coords[coords.length - 1] !== clamped) {
      coords.push(Math.max(0, clamped));
    }
    if (clamped + tileSize >= totalLen) break;
  }
  return coords;
}

function tileHasMaskedPixels(
  mask: Uint8Array,
  imgW: number,
  imgH: number,
  x0: number,
  y0: number,
  tileW: number,
  tileH: number,
): boolean {
  const xEnd = Math.min(imgW, x0 + tileW);
  const yEnd = Math.min(imgH, y0 + tileH);
  for (let y = y0; y < yEnd; y += 1) {
    const row = y * imgW;
    for (let x = x0; x < xEnd; x += 1) {
      if (mask[row + x] > 0) return true;
    }
  }
  return false;
}

function buildMiganFeeds(
  ort: typeof OrtModule,
  specs: TensorIoSpec[],
  srcRgba: Uint8ClampedArray,
  mask: Uint8Array,
  imgW: number,
  imgH: number,
  x0: number,
  y0: number,
  tileSize: number,
): Record<string, OrtModule.Tensor> {
  const plane = tileSize * tileSize;

  // Case A: Single 4-channel MI-GAN core tensor ([mask - 0.5, rgb_norm * knownMask])
  if (specs.length === 1) {
    const spec = specs[0];
    const shape = spec.shape;
    const isNhwc = shape.length === 4 && shape[3] === 4 && shape[1] !== 4;
    const data = new Float32Array(4 * plane);

    for (let ty = 0; ty < tileSize; ty += 1) {
      const sy = Math.max(0, Math.min(imgH - 1, y0 + ty));
      const sRow = sy * imgW;
      const dRow = ty * tileSize;
      for (let tx = 0; tx < tileSize; tx += 1) {
        const sx = Math.max(0, Math.min(imgW - 1, x0 + tx));
        const p = dRow + tx;
        const si = (sRow + sx) * 4;
        const isHole = mask[sRow + sx] > 0;
        const known = isHole ? 0 : 1;
        const r = (srcRgba[si] / 127.5 - 1) * known;
        const g = (srcRgba[si + 1] / 127.5 - 1) * known;
        const b = (srcRgba[si + 2] / 127.5 - 1) * known;
        if (isNhwc) {
          data[p * 4] = known - 0.5;
          data[p * 4 + 1] = r;
          data[p * 4 + 2] = g;
          data[p * 4 + 3] = b;
        } else {
          data[p] = known - 0.5;
          data[plane + p] = r;
          data[plane * 2 + p] = g;
          data[plane * 3 + p] = b;
        }
      }
    }

    const dims = isNhwc ? [1, tileSize, tileSize, 4] : [1, 4, tileSize, tileSize];
    return {
      [spec.name]: createTypedInputTensor(ort, data, dims, spec.type),
    };
  }

  // Case B: Two-input MI-GAN / Inpaint pipeline (`image` + `mask`)
  const findMaskSpec = (list: TensorIoSpec[]): TensorIoSpec => {
    const byName = list.find((s) => /mask/i.test(s.name));
    if (byName) return byName;
    const byCh = list.find((s) => s.shape.length === 4 && (s.shape[1] === 1 || s.shape[3] === 1));
    return byCh ?? list[1];
  };
  const maskSpec = findMaskSpec(specs);
  const imgSpec = specs.find((s) => s.name !== maskSpec.name) ?? specs[0];

  const imgIsNhwc = imgSpec.shape.length === 4 && imgSpec.shape[3] === 3 && imgSpec.shape[1] !== 3;
  const maskIsNhwc = maskSpec.shape.length === 4 && maskSpec.shape[3] === 1 && maskSpec.shape[1] !== 1;
  const imgIsUint8 = imgSpec.type === 'uint8';
  const maskIsUint8 = maskSpec.type === 'uint8';
  // Picsart MI-GAN ONNX pipeline convention: known=1 (or 255), hole=0; unless input name indicates hole/inpaint mask
  const maskHoleIsOne = /hole|scratch|defect|inpaint/i.test(maskSpec.name);

  const imgData = new Float32Array(3 * plane);
  const maskData = new Float32Array(plane);

  for (let ty = 0; ty < tileSize; ty += 1) {
    const sy = Math.max(0, Math.min(imgH - 1, y0 + ty));
    const sRow = sy * imgW;
    const dRow = ty * tileSize;
    for (let tx = 0; tx < tileSize; tx += 1) {
      const sx = Math.max(0, Math.min(imgW - 1, x0 + tx));
      const p = dRow + tx;
      const si = (sRow + sx) * 4;
      const isHole = mask[sRow + sx] > 0;

      const r = imgIsUint8 ? srcRgba[si] : srcRgba[si] / 255;
      const g = imgIsUint8 ? srcRgba[si + 1] : srcRgba[si + 1] / 255;
      const b = imgIsUint8 ? srcRgba[si + 2] : srcRgba[si + 2] / 255;

      if (imgIsNhwc) {
        imgData[p * 3] = r;
        imgData[p * 3 + 1] = g;
        imgData[p * 3 + 2] = b;
      } else {
        imgData[p] = r;
        imgData[plane + p] = g;
        imgData[plane * 2 + p] = b;
      }

      const maskBit = maskHoleIsOne ? (isHole ? 1 : 0) : isHole ? 0 : 1;
      maskData[p] = maskIsUint8 ? maskBit * 255 : maskBit;
    }
  }

  const imgDims = imgIsNhwc ? [1, tileSize, tileSize, 3] : [1, 3, tileSize, tileSize];
  const maskDims = maskIsNhwc ? [1, tileSize, tileSize, 1] : [1, 1, tileSize, tileSize];

  return {
    [imgSpec.name]: createTypedInputTensor(ort, imgData, imgDims, imgSpec.type),
    [maskSpec.name]: createTypedInputTensor(ort, maskData, maskDims, maskSpec.type),
  };
}

function decodeMiganOutputTile(
  outTensor: OrtModule.Tensor,
  tileSize: number,
): Float32Array {
  const dims = outTensor.dims.map((d) => Number(d));
  const raw = extractTensorDataAsFloat32(outTensor);
  const isNhwc = dims.length === 4 && dims[3] === 3 && dims[1] !== 3;
  const outH = isNhwc ? (dims[1] || tileSize) : (dims[2] || tileSize);
  const outW = isNhwc ? (dims[2] || tileSize) : (dims[3] || tileSize);
  const plane = outW * outH;

  let minV = Infinity;
  let maxV = -Infinity;
  const step = Math.max(1, Math.floor(raw.length / 1024));
  for (let i = 0; i < raw.length; i += step) {
    const v = raw[i];
    if (Number.isFinite(v)) {
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  const isNegOne = minV < -0.05 && maxV <= 1.5;
  const is0To1 = !isNegOne && maxV <= 2.5;

  // Return planar [3, outH, outW] in [0..255]
  const rgb255 = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i += 1) {
    let r = isNhwc ? raw[i * 3] : raw[i];
    let g = isNhwc ? raw[i * 3 + 1] : raw[plane + i];
    let b = isNhwc ? raw[i * 3 + 2] : raw[plane * 2 + i];

    if (isNegOne) {
      r = (r * 0.5 + 0.5) * 255;
      g = (g * 0.5 + 0.5) * 255;
      b = (b * 0.5 + 0.5) * 255;
    } else if (is0To1) {
      r *= 255;
      g *= 255;
      b *= 255;
    }

    rgb255[i] = r < 0 ? 0 : r > 255 ? 255 : r;
    rgb255[plane + i] = g < 0 ? 0 : g > 255 ? 255 : g;
    rgb255[plane * 2 + i] = b < 0 ? 0 : b > 255 ? 255 : b;
  }
  return rgb255;
}

/**
 * Composites repaired pixels ONLY where mask > 0 (with subtle 1px edge feather) so unmasked
 * pixels remain bit-exact to `srcRgba`.
 */
function compositeRepairedOverOriginal(
  srcRgba: Uint8ClampedArray,
  mask: Uint8Array,
  accR: Float32Array,
  accG: Float32Array,
  accB: Float32Array,
  accW: Float32Array,
  width: number,
  height: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(srcRgba);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = row + x;
      const wgt = accW[idx];
      if (wgt <= 1e-5) continue;

      let alpha = mask[idx] > 0 ? 1 : 0;
      if (alpha === 0) {
        // Subtle 1px edge feather where adjacent to repaired scratch mask
        let neighbors = 0;
        if (x > 0 && mask[idx - 1] > 0) neighbors += 1;
        if (x + 1 < width && mask[idx + 1] > 0) neighbors += 1;
        if (y > 0 && mask[idx - width] > 0) neighbors += 1;
        if (y + 1 < height && mask[idx + width] > 0) neighbors += 1;
        if (neighbors === 0) continue;
        alpha = neighbors * 0.12;
      }

      const invW = 1 / wgt;
      const rr = accR[idx] * invW;
      const rg = accG[idx] * invW;
      const rb = accB[idx] * invW;
      const di = idx * 4;

      if (alpha >= 0.999) {
        out[di] = Math.max(0, Math.min(255, Math.round(rr)));
        out[di + 1] = Math.max(0, Math.min(255, Math.round(rg)));
        out[di + 2] = Math.max(0, Math.min(255, Math.round(rb)));
      } else {
        out[di] = Math.max(0, Math.min(255, Math.round(srcRgba[di] + (rr - srcRgba[di]) * alpha)));
        out[di + 1] = Math.max(
          0,
          Math.min(255, Math.round(srcRgba[di + 1] + (rg - srcRgba[di + 1]) * alpha)),
        );
        out[di + 2] = Math.max(
          0,
          Math.min(255, Math.round(srcRgba[di + 2] + (rb - srcRgba[di + 2]) * alpha)),
        );
      }
    }
  }
  return out;
}

async function handleRepairScratches(
  req: Extract<ScratchRepairWorkerRequest, { type: 'repair-scratches' }>,
): Promise<void> {
  const t0 = performance.now();
  const isCancelled = () => cancelledIds.has(req.id);
  throwIfCancelled(req.id);

  const srcRgba = new Uint8ClampedArray(req.rgba);

  // ---- STAGE 1: Scratch Detector (always release session before loading MI-GAN) ----
  postProgress(req.id, 'detect', 4, 'Detecting scratches…');

  let detectResult: {
    mask: Uint8Array;
    maskedPixels: number;
    backend: ScratchRepairBackend;
  };

  try {
    const { result, backend } = await sessionManager.runWithSession(
      req.detectModelUrl,
      {
        unavailableMessage: DETECT_UNAVAILABLE_MSG,
        releaseAfterRun: true, // Always release detector session BEFORE loading MI-GAN!
        isCancelled,
        onDownloadProgress: (pct) => {
          postProgress(req.id, 'detect', 4 + pct * 0.28, `Downloading Scratch Detector (${pct}%)…`);
        },
        onInitializing: (ep, wasCached) => {
          postProgress(
            req.id,
            'detect',
            34,
            wasCached ? 'Detecting scratches…' : 'Initializing Scratch Detector…',
            ep,
          );
        },
      },
      async (ort, session, activeBackend) => {
        throwIfCancelled(req.id);
        postProgress(req.id, 'detect', 38, 'Detecting scratches…', activeBackend);
        const inputs = inspectSessionInputs(session);
        const spec = inputs[0] ?? {
          name: session.inputNames[0] ?? 'input',
          type: 'float32',
          shape: [1, 3, -1, -1],
        };
        const { tensor, inW, inH } = buildDetectorInputTensor(
          ort,
          spec,
          srcRgba,
          req.width,
          req.height,
        );

        let outputs: OrtModule.InferenceSession.OnnxValueMapType | null = null;
        try {
          outputs = await session.run({ [spec.name]: tensor });
          throwIfCancelled(req.id);
          const outName = session.outputNames[0] ?? Object.keys(outputs)[0];
          const outTensor = outputs[outName];
          if (!outTensor) {
            throw new Error('Scratch detector returned empty output tensor.');
          }
          const rawMask = extractBinaryScratchMask(
            outTensor,
            inW,
            inH,
            req.sensitivity,
            req.dilationPx,
          );
          const upscaled = upscaleBinaryMask(
            rawMask.mask,
            rawMask.width,
            rawMask.height,
            req.width,
            req.height,
          );
          return upscaled;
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

    detectResult = {
      mask: result.mask,
      maskedPixels: result.maskedPixels,
      backend,
    };
  } catch (err) {
    if (err instanceof ModelUnavailableError) {
      self.postMessage({
        type: 'unavailable',
        id: req.id,
        stage: 'detect',
        message: err.userMessage,
      } satisfies ScratchRepairUnavailableEvent);
      return;
    }
    throw err;
  }

  throwIfCancelled(req.id);
  const totalPixels = Math.max(1, req.width * req.height);
  const coveragePct = Number(((detectResult.maskedPixels / totalPixels) * 100).toFixed(2));

  // If zero scratches detected, skip MI-GAN completely!
  if (detectResult.maskedPixels === 0) {
    const outCopy = new Uint8ClampedArray(srcRgba);
    const outBuf = outCopy.buffer as ArrayBuffer;
    const transferables: Transferable[] = [outBuf];
    const msg: ScratchRepairResultEvent = {
      type: 'result',
      id: req.id,
      width: req.width,
      height: req.height,
      resultRgba: outBuf,
      maskedPixels: 0,
      coveragePct: 0,
      dirtyTiles: 0,
      totalTiles: 0,
      backend: detectResult.backend,
      elapsedMs: Math.round(performance.now() - t0),
    };
    if (req.returnMask) {
      const mBuf = detectResult.mask.buffer as ArrayBuffer;
      msg.maskBytes = mBuf;
      transferables.push(mBuf);
    }
    self.postMessage(msg, transferables);
    return;
  }

  // ---- STAGE 2: Tiled MI-GAN Inpainting (only dirty tiles!) ----
  postProgress(req.id, 'inpaint', 46, 'Preparing MI-GAN…');

  let inpaintResult: {
    resultRgba: Uint8ClampedArray;
    dirtyTiles: number;
    totalTiles: number;
    backend: ScratchRepairBackend;
  };

  try {
    const { result, backend } = await sessionManager.runWithSession(
      req.inpaintModelUrl,
      {
        unavailableMessage: INPAINT_UNAVAILABLE_MSG,
        releaseAfterRun: Boolean(req.releaseAfterRun),
        isCancelled,
        onDownloadProgress: (pct) => {
          postProgress(req.id, 'inpaint', 46 + pct * 0.24, `Downloading MI-GAN (${pct}%)…`);
        },
        onInitializing: (ep, wasCached) => {
          postProgress(
            req.id,
            'inpaint',
            72,
            wasCached ? 'Repairing scratched tiles…' : 'Initializing MI-GAN…',
            ep,
          );
        },
      },
      async (ort, session, activeBackend) => {
        throwIfCancelled(req.id);
        const inputSpecs = inspectSessionInputs(session);
        const refSpec = inputSpecs[0];
        const shape = refSpec?.shape ?? [];
        const isNhwc = shape.length === 4 && (shape[3] === 3 || shape[3] === 4) && shape[1] !== 3 && shape[1] !== 4;
        const modelTileSize = isNhwc
          ? getStaticDim(shape[1], TILE_SIZE)
          : getStaticDim(shape[2], TILE_SIZE);

        const xs = buildTileCoords(req.width, modelTileSize, TILE_OVERLAP);
        const ys = buildTileCoords(req.height, modelTileSize, TILE_OVERLAP);
        const totalTiles = xs.length * ys.length;

        // Collect ONLY tiles containing masked scratch pixels; skip clean tiles completely
        const dirtyTileCoords: Array<{ x0: number; y0: number; xi: number; yi: number }> = [];
        for (let yi = 0; yi < ys.length; yi += 1) {
          for (let xi = 0; xi < xs.length; xi += 1) {
            if (
              tileHasMaskedPixels(
                detectResult.mask,
                req.width,
                req.height,
                xs[xi],
                ys[yi],
                modelTileSize,
                modelTileSize,
              )
            ) {
              dirtyTileCoords.push({ x0: xs[xi], y0: ys[yi], xi, yi });
            }
          }
        }

        if (dirtyTileCoords.length === 0) {
          return {
            resultRgba: new Uint8ClampedArray(srcRgba),
            dirtyTiles: 0,
            totalTiles,
          };
        }

        const accR = new Float32Array(req.width * req.height);
        const accG = new Float32Array(req.width * req.height);
        const accB = new Float32Array(req.width * req.height);
        const accW = new Float32Array(req.width * req.height);

        const plane = modelTileSize * modelTileSize;

        for (let t = 0; t < dirtyTileCoords.length; t += 1) {
          throwIfCancelled(req.id);
          const { x0, y0, xi, yi } = dirtyTileCoords[t];
          const isLeftEdge = xi === 0;
          const isRightEdge = xi === xs.length - 1;
          const isTopEdge = yi === 0;
          const isBotEdge = yi === ys.length - 1;

          const feeds = buildMiganFeeds(
            ort,
            inputSpecs,
            srcRgba,
            detectResult.mask,
            req.width,
            req.height,
            x0,
            y0,
            modelTileSize,
          );

          let outputs: OrtModule.InferenceSession.OnnxValueMapType | null = null;
          try {
            outputs = await session.run(feeds);
            const outName = session.outputNames[0] ?? Object.keys(outputs)[0];
            const outTensor = outputs[outName];
            if (!outTensor) {
              throw new Error('MI-GAN returned empty output tensor.');
            }
            const rgb255 = decodeMiganOutputTile(outTensor, modelTileSize);
            const validW = Math.min(modelTileSize, req.width - x0);
            const validH = Math.min(modelTileSize, req.height - y0);

            for (let ty = 0; ty < validH; ty += 1) {
              const dy = y0 + ty;
              let wy = 1;
              if (!isTopEdge && ty < TILE_OVERLAP) {
                wy = Math.min(wy, (ty + 1) / (TILE_OVERLAP + 1));
              }
              if (!isBotEdge && validH - 1 - ty < TILE_OVERLAP) {
                wy = Math.min(wy, (validH - ty) / (TILE_OVERLAP + 1));
              }
              const dRow = dy * req.width;
              const tRow = ty * modelTileSize;

              for (let tx = 0; tx < validW; tx += 1) {
                const dx = x0 + tx;
                let wx = 1;
                if (!isLeftEdge && tx < TILE_OVERLAP) {
                  wx = Math.min(wx, (tx + 1) / (TILE_OVERLAP + 1));
                }
                if (!isRightEdge && validW - 1 - tx < TILE_OVERLAP) {
                  wx = Math.min(wx, (validW - tx) / (TILE_OVERLAP + 1));
                }
                const wgt = Math.max(0.01, wx * wy);
                const tp = tRow + tx;
                const dp = dRow + dx;
                accR[dp] += rgb255[tp] * wgt;
                accG[dp] += rgb255[plane + tp] * wgt;
                accB[dp] += rgb255[plane * 2 + tp] * wgt;
                accW[dp] += wgt;
              }
            }
          } finally {
            for (const tensor of Object.values(feeds)) {
              try {
                tensor?.dispose?.();
              } catch {
                // ignore
              }
            }
            if (outputs) {
              for (const tensor of Object.values(outputs)) {
                try {
                  tensor?.dispose?.();
                } catch {
                  // ignore
                }
              }
            }
          }

          const pct = 72 + ((t + 1) / dirtyTileCoords.length) * 26;
          postProgress(
            req.id,
            'inpaint',
            pct,
            `Repairing tile ${t + 1}/${dirtyTileCoords.length}…`,
            activeBackend,
          );
        }

        const resultRgba = compositeRepairedOverOriginal(
          srcRgba,
          detectResult.mask,
          accR,
          accG,
          accB,
          accW,
          req.width,
          req.height,
        );

        return {
          resultRgba,
          dirtyTiles: dirtyTileCoords.length,
          totalTiles,
        };
      },
    );

    inpaintResult = {
      resultRgba: result.resultRgba,
      dirtyTiles: result.dirtyTiles,
      totalTiles: result.totalTiles,
      backend,
    };
  } catch (err) {
    if (err instanceof ModelUnavailableError) {
      self.postMessage({
        type: 'unavailable',
        id: req.id,
        stage: 'inpaint',
        message: err.userMessage,
      } satisfies ScratchRepairUnavailableEvent);
      return;
    }
    throw err;
  }

  throwIfCancelled(req.id);

  const outBuf = inpaintResult.resultRgba.buffer as ArrayBuffer;
  const transferables: Transferable[] = [outBuf];
  const msg: ScratchRepairResultEvent = {
    type: 'result',
    id: req.id,
    width: req.width,
    height: req.height,
    resultRgba: outBuf,
    maskedPixels: detectResult.maskedPixels,
    coveragePct,
    dirtyTiles: inpaintResult.dirtyTiles,
    totalTiles: inpaintResult.totalTiles,
    backend: inpaintResult.backend,
    elapsedMs: Math.round(performance.now() - t0),
  };

  if (req.returnMask) {
    const maskBuf = detectResult.mask.buffer as ArrayBuffer;
    msg.maskBytes = maskBuf;
    transferables.push(maskBuf);
  }

  self.postMessage(msg, transferables);
}

let workQueue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<ScratchRepairWorkerRequest>) => {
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
      } satisfies ScratchRepairErrorEvent);
      return;
    }

    try {
      await handleRepairScratches(req);
    } catch (err) {
      const isCancelled =
        cancelledIds.has(req.id) || (err instanceof Error && err.name === 'AbortError');
      self.postMessage({
        type: 'error',
        id: req.id,
        error: err instanceof Error ? err.message : 'Scratch repair worker failed.',
        cancelled: isCancelled,
      } satisfies ScratchRepairErrorEvent);
    } finally {
      cancelledIds.delete(req.id);
    }
  });
};
