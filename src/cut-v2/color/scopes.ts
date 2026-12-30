import type { ImageDataLike } from './colorPipeline.ts';

export interface ScopeOptions {
  /** Number of horizontal columns for Waveform and RGB Parade (default: 128). */
  waveformWidth?: number;
  /** Number of vertical intensity bins for Waveform and RGB Parade (default: 64). */
  waveformBins?: number;
  /** Width and height of the square Vectorscope Cb/Cr grid (default: 128). */
  vectorscopeSize?: number;
  /**
   * Target maximum pixels to sample per frame for non-blocking main-thread updates
   * (default: 65536). Ignored if `stride` is explicitly provided.
   */
  maxSamplePixels?: number;
  /** Explicit integer pixel stride (samples every `stride`-th pixel in X and Y). */
  stride?: number;
}

export interface WaveformHistogram {
  width: number;
  bins: number;
  /** Flat array of length `width * bins`, indexed as `bin * width + col` (bin 0 = black). */
  data: Uint32Array;
  maxCount: number;
}

export interface RgbParadeHistogram {
  width: number;
  bins: number;
  /** Red channel histogram (`width * bins`, indexed as `bin * width + col`). */
  r: Uint32Array;
  /** Green channel histogram (`width * bins`, indexed as `bin * width + col`). */
  g: Uint32Array;
  /** Blue channel histogram (`width * bins`, indexed as `bin * width + col`). */
  b: Uint32Array;
  maxCount: number;
}

export interface VectorscopeHistogram {
  size: number;
  /**
   * Flat `size * size` Cb/Cr chrominance histogram indexed as `y * size + x`.
   * X axis = Cb (-0.5 left to +0.5 right), Y axis = Cr (+0.5 top to -0.5 bottom).
   * Neutral grays (Cb = 0, Cr = 0) land at the center.
   */
  data: Uint32Array;
  maxCount: number;
}

export interface VideoScopesResult {
  waveform: WaveformHistogram;
  parade: RgbParadeHistogram;
  vectorscope: VectorscopeHistogram;
  sampledPixels: number;
  stride: number;
}

const DEFAULT_WAVEFORM_WIDTH = 128;
const DEFAULT_WAVEFORM_BINS = 64;
const DEFAULT_VECTORSCOPE_SIZE = 128;
const DEFAULT_MAX_SAMPLE_PIXELS = 65_536;

function resolveStride(width: number, height: number, options: ScopeOptions): number {
  if (options.stride !== undefined) {
    return Math.max(1, Math.floor(options.stride));
  }
  const totalPixels = width * height;
  const maxSamples = Math.max(1, Math.floor(options.maxSamplePixels ?? DEFAULT_MAX_SAMPLE_PIXELS));
  if (totalPixels <= maxSamples) return 1;
  return Math.max(1, Math.ceil(Math.sqrt(totalPixels / maxSamples)));
}

function clampBin(value: number, maxBin: number): number {
  const b = Math.round(value * maxBin);
  return b < 0 ? 0 : b > maxBin ? maxBin : b;
}

/**
 * Computes downsampled Luma Waveform, RGB Parade, and Rec.709 Cb/Cr Vectorscope
 * histograms in a single pass over the frame.
 */
export function computeVideoScopes(
  frame: ImageDataLike,
  options: ScopeOptions = {}
): VideoScopesResult {
  const wfWidth = Math.max(1, Math.floor(options.waveformWidth ?? DEFAULT_WAVEFORM_WIDTH));
  const wfBins = Math.max(2, Math.floor(options.waveformBins ?? DEFAULT_WAVEFORM_BINS));
  const vsSize = Math.max(2, Math.floor(options.vectorscopeSize ?? DEFAULT_VECTORSCOPE_SIZE));

  const wfData = new Uint32Array(wfWidth * wfBins);
  const paradeR = new Uint32Array(wfWidth * wfBins);
  const paradeG = new Uint32Array(wfWidth * wfBins);
  const paradeB = new Uint32Array(wfWidth * wfBins);
  const vsData = new Uint32Array(vsSize * vsSize);

  const { width, height, data } = frame;
  if (width <= 0 || height <= 0 || data.length === 0) {
    return {
      waveform: { width: wfWidth, bins: wfBins, data: wfData, maxCount: 0 },
      parade: { width: wfWidth, bins: wfBins, r: paradeR, g: paradeG, b: paradeB, maxCount: 0 },
      vectorscope: { size: vsSize, data: vsData, maxCount: 0 },
      sampledPixels: 0,
      stride: 1,
    };
  }

  const stride = resolveStride(width, height, options);
  const maxBin = wfBins - 1;
  const maxVsIdx = vsSize - 1;
  const inv255 = 1 / 255;
  const colScale = wfWidth / width;

  let wfMax = 0;
  let paradeMax = 0;
  let vsMax = 0;
  let sampledPixels = 0;

  for (let y = 0; y < height; y += stride) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += stride) {
      const idx = rowOffset + x * 4;
      const r = data[idx] * inv255;
      const g = data[idx + 1] * inv255;
      const b = data[idx + 2] * inv255;

      const col = Math.min(wfWidth - 1, Math.floor(x * colScale));

      // Rec. 709 Luma Waveform
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const lumaBin = clampBin(luma, maxBin);
      const wfIdx = lumaBin * wfWidth + col;
      const wfCount = ++wfData[wfIdx];
      if (wfCount > wfMax) wfMax = wfCount;

      // RGB Parade
      const rBin = clampBin(r, maxBin);
      const gBin = clampBin(g, maxBin);
      const bBin = clampBin(b, maxBin);

      const rCount = ++paradeR[rBin * wfWidth + col];
      if (rCount > paradeMax) paradeMax = rCount;

      const gCount = ++paradeG[gBin * wfWidth + col];
      if (gCount > paradeMax) paradeMax = gCount;

      const bCount = ++paradeB[bBin * wfWidth + col];
      if (bCount > paradeMax) paradeMax = bCount;

      // Rec. 709 Vectorscope (Cb on X, -Cr on Y so +Cr/red is up)
      const cb = -0.1146 * r - 0.3854 * g + 0.5 * b;
      const cr = 0.5 * r - 0.4542 * g - 0.0458 * b;
      const vx = clampBin(cb + 0.5, maxVsIdx);
      const vy = clampBin(0.5 - cr, maxVsIdx);
      const vsCount = ++vsData[vy * vsSize + vx];
      if (vsCount > vsMax) vsMax = vsCount;

      sampledPixels++;
    }
  }

  return {
    waveform: { width: wfWidth, bins: wfBins, data: wfData, maxCount: wfMax },
    parade: {
      width: wfWidth,
      bins: wfBins,
      r: paradeR,
      g: paradeG,
      b: paradeB,
      maxCount: paradeMax,
    },
    vectorscope: { size: vsSize, data: vsData, maxCount: vsMax },
    sampledPixels,
    stride,
  };
}
