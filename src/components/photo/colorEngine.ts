import {
  HSL_CHANNELS,
  isColorGradingNeutral,
  isHslNeutral,
  isLocalMaskAdjustmentsNeutral,
  isNeutralAdjustments as isNeutralAdjBase,
  isPointColorNeutral,
  isToneCurveNeutral,
  type BrandWatermarkConfig,
  type ColorAdjustments,
  type ColorWheelValue,
  type HistogramData,
  type PhotoLocalMask,
  type ToneCurveData,
  type ToneCurvePoint,
} from './types';
import { sampleCubeLutRgb, type CubeLutData } from '../../lib/colorPresets';

export function isNeutralAdjustments(adj: ColorAdjustments): boolean {
  return isNeutralAdjBase(adj);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function hexToRgb01(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return fallback;
}

/** Deterministic fast pseudo-random [-1, 1] per pixel index for stable film grain */
function pixelNoise(idx: number): number {
  let x = (idx ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 2147483647.5 - 1;
}

/**
 * Evaluates a monotone cubic spline (Fritsch-Carlson) for a list of [x, y] control points in [0, 1]
 * into a 256-entry lookup table [0..255].
 */
export function evaluateToneCurveLut(points: ToneCurvePoint[] | undefined): Uint8Array {
  const lut = new Uint8Array(256);
  if (!points || points.length < 2) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  const sorted = [...points]
    .map(([x, y]): ToneCurvePoint => [clamp01(x), clamp01(y)])
    .sort((a, b) => a[0] - b[0]);

  // Deduplicate nearly identical X values
  const pts: ToneCurvePoint[] = [];
  for (const pt of sorted) {
    if (pts.length === 0 || pt[0] - pts[pts.length - 1][0] > 0.002) {
      pts.push(pt);
    } else {
      pts[pts.length - 1] = pt;
    }
  }
  if (pts.length < 2) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  const n = pts.length;
  const dx = new Float64Array(n - 1);
  const dy = new Float64Array(n - 1);
  const m = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-6, pts[i + 1][0] - pts[i][0]);
    dy[i] = pts[i + 1][1] - pts[i][1];
    m[i] = dy[i] / dx[i];
  }

  const tangents = new Float64Array(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const s = 3 / h;
        tangents[i] = s * a * m[i];
        tangents[i + 1] = s * b * m[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= pts[0][0]) {
      lut[i] = Math.round(clamp01(pts[0][1]) * 255);
      continue;
    }
    if (x >= pts[n - 1][0]) {
      lut[i] = Math.round(clamp01(pts[n - 1][1]) * 255);
      continue;
    }
    while (seg < n - 2 && x > pts[seg + 1][0]) seg++;
    const t = (x - pts[seg][0]) / dx[seg];
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y =
      h00 * pts[seg][1] +
      h10 * dx[seg] * tangents[seg] +
      h01 * pts[seg + 1][1] +
      h11 * dx[seg] * tangents[seg + 1];
    lut[i] = Math.round(clamp01(y) * 255);
  }
  return lut;
}

/**
 * Packs ToneCurveData (R, G, B, Master RGB) into a 256x1 RGBA Uint8Array for WebGL2 1D LUT lookup.
 * Channels: R=redCurve, G=greenCurve, B=blueCurve, A=masterRgbCurve.
 */
export function buildToneCurveTextureBytes(curve?: ToneCurveData): Uint8Array {
  const bytes = new Uint8Array(256 * 4);
  const rLut = evaluateToneCurveLut(curve?.r);
  const gLut = evaluateToneCurveLut(curve?.g);
  const bLut = evaluateToneCurveLut(curve?.b);
  const mLut = evaluateToneCurveLut(curve?.rgb);
  for (let i = 0; i < 256; i++) {
    bytes[i * 4] = rLut[i];
    bytes[i * 4 + 1] = gLut[i];
    bytes[i * 4 + 2] = bLut[i];
    bytes[i * 4 + 3] = mLut[i];
  }
  return bytes;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = r > g ? (r > b ? r : b) : g > b ? g : b;
  const min = r < g ? (r < b ? r : b) : g < b ? g : b;
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h * 360, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  if (s <= 0.0001) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

/**
 * Analyzes an image's actual pixel histogram to compute one-click Auto-Fix adjustments
 * (auto-levels, auto-contrast, subtle vibrance & clarity balance).
 */
export function computeAutoFixAdjustments(
  source: HTMLImageElement | HTMLCanvasElement,
): Partial<ColorAdjustments> {
  const w = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const sw = Math.min(256, Math.max(16, w));
  const sh = Math.min(256, Math.max(16, h));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { exposure: 8, contrast: 14, vibrance: 16, clarity: 12 };
  }
  ctx.drawImage(source, 0, 0, sw, sh);
  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, sw, sh);
  } catch {
    return { exposure: 8, contrast: 14, vibrance: 16, clarity: 12 };
  }

  const hist = computeHistogram(imgData);
  let total = 0;
  let sumLuma = 0;
  for (let i = 0; i < 256; i++) {
    total += hist.luma[i];
    sumLuma += hist.luma[i] * i;
  }
  if (total === 0) {
    return { exposure: 8, contrast: 14, vibrance: 16, clarity: 12 };
  }

  // Find 1.5% and 98.5% luminance percentiles for auto-levels
  const lowTarget = total * 0.015;
  const highTarget = total * 0.985;
  let acc = 0;
  let lowBin = 0;
  let highBin = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist.luma[i];
    if (acc >= lowTarget) {
      lowBin = i;
      break;
    }
  }
  acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist.luma[i];
    if (acc >= highTarget) {
      highBin = i;
      break;
    }
  }

  const meanLuma = sumLuma / total;
  const spread = Math.max(32, highBin - lowBin);
  const exposure = Math.max(-24, Math.min(28, Math.round(((128 - meanLuma) / 128) * 28)));
  const contrast = Math.max(6, Math.min(34, Math.round((220 - spread) * 0.18 + 10)));
  const levelsBlack = Math.min(60, Math.max(0, Math.round(lowBin * 0.65)));
  const levelsWhite = Math.max(195, Math.min(255, Math.round(255 - (255 - highBin) * 0.65)));

  return {
    exposure: exposure === 0 ? 6 : exposure,
    contrast,
    highlights: -8,
    shadows: 12,
    vibrance: 16,
    clarity: 12,
    levelsBlack,
    levelsWhite,
    levelsMid: 1,
  };
}

/**
 * Applies full PhotoCraft-grade non-destructive color grading + creative effects to ImageData in-place.
 */
export function applyColorGradingToImageData(
  imageData: ImageData,
  adj: ColorAdjustments,
): void {
  const { data, width, height } = imageData;

  // 0. Pixelate (pre-pass on grid blocks)
  const pixelateAmt = adj.pixelate ?? 0;
  if (pixelateAmt > 0 && width >= 4 && height >= 4) {
    const blockSize = Math.max(2, Math.round((pixelateAmt / 100) * 36));
    for (let by = 0; by < height; by += blockSize) {
      for (let bx = 0; bx < width; bx += blockSize) {
        const sy = Math.min(height - 1, by + (blockSize >> 1));
        const sx = Math.min(width - 1, bx + (blockSize >> 1));
        const si = (sy * width + sx) * 4;
        const r = data[si];
        const g = data[si + 1];
        const b = data[si + 2];
        const a = data[si + 3];
        const maxY = Math.min(height, by + blockSize);
        const maxX = Math.min(width, bx + blockSize);
        for (let y = by; y < maxY; y++) {
          let row = (y * width + bx) * 4;
          for (let x = bx; x < maxX; x++, row += 4) {
            data[row] = r;
            data[row + 1] = g;
            data[row + 2] = b;
            data[row + 3] = a;
          }
        }
      }
    }
  }

  // 0b. Geometry: Perspective Keystone (V/H) + Radial Lens Distortion
  const pV = (adj.perspectiveV ?? 0) / 100;
  const pH = (adj.perspectiveH ?? 0) / 100;
  const lDist = (adj.lensDistortion ?? 0) / 100;
  if ((Math.abs(pV) > 0.001 || Math.abs(pH) > 0.001 || Math.abs(lDist) > 0.001) && width >= 4 && height >= 4) {
    const srcCopy = new Uint8ClampedArray(data);
    const autoZoom = Math.max(
      0.58,
      1.0 - Math.abs(pV) * 0.22 - Math.abs(pH) * 0.22 - Math.max(0, -lDist) * 0.16,
    );
    const kv = pV * 0.38;
    const kh = pH * 0.38;
    const k1 = lDist * 0.32;
    for (let y = 0; y < height; y++) {
      const ny = (y / Math.max(1, height - 1)) * 2 - 1;
      for (let x = 0; x < width; x++) {
        const nx = (x / Math.max(1, width - 1)) * 2 - 1;
        let px = nx * autoZoom;
        let py = ny * autoZoom;
        if (Math.abs(pV) > 0.001 || Math.abs(pH) > 0.001) {
          const denom = Math.max(0.25, 1 + kv * py + kh * px);
          px /= denom;
          py /= denom;
        }
        if (Math.abs(lDist) > 0.001) {
          const r2 = px * px + py * py;
          const f = 1 + k1 * r2;
          px *= f;
          py *= f;
        }
        const u = px * 0.5 + 0.5;
        const v = py * 0.5 + 0.5;
        const di = (y * width + x) * 4;
        if (u < 0 || u > 1 || v < 0 || v > 1) {
          data[di] = 0;
          data[di + 1] = 0;
          data[di + 2] = 0;
          data[di + 3] = 0;
          continue;
        }
        const sx = u * (width - 1);
        const sy = v * (height - 1);
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const x1 = Math.min(width - 1, x0 + 1);
        const y1 = Math.min(height - 1, y0 + 1);
        const fx = sx - x0;
        const fy = sy - y0;
        const i00 = (y0 * width + x0) * 4;
        const i10 = (y0 * width + x1) * 4;
        const i01 = (y1 * width + x0) * 4;
        const i11 = (y1 * width + x1) * 4;
        for (let c = 0; c < 4; c++) {
          const top = srcCopy[i00 + c] * (1 - fx) + srcCopy[i10 + c] * fx;
          const bot = srcCopy[i01 + c] * (1 - fx) + srcCopy[i11 + c] * fx;
          data[di + c] = Math.round(top * (1 - fy) + bot * fy);
        }
      }
    }
  }

  // 1. Chromatic Aberration (horizontal R/B channel shift)
  const caAmt = adj.chromaticAberration ?? 0;
  if (caAmt > 0 && width >= 4) {
    const shift = Math.max(1, Math.round((caAmt / 100) * 14));
    const srcCopy = new Uint8ClampedArray(data);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const i = (row + x) * 4;
        const rx = Math.min(width - 1, x + shift);
        const bx = Math.max(0, x - shift);
        data[i] = srcCopy[(row + rx) * 4];
        data[i + 2] = srcCopy[(row + bx) * 4 + 2];
      }
    }
  }

  // 1b. Chromatic Aberration Defringe
  const defringeAmt = (adj.defringe ?? 0) / 100;
  if (defringeAmt > 0.001 && width >= 4 && height >= 4) {
    const srcCopy = new Uint8ClampedArray(data);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = (y * width + x) * 4;
        const r = srcCopy[i] / 255;
        const g = srcCopy[i + 1] / 255;
        const b = srcCopy[i + 2] / 255;
        const iL = i - 4;
        const iR = i + 4;
        const iU = i - width * 4;
        const iD = i + width * 4;
        const edge =
          (Math.abs(srcCopy[iR] - srcCopy[iL]) +
            Math.abs(srcCopy[iR + 1] - srcCopy[iL + 1]) +
            Math.abs(srcCopy[iD] - srcCopy[iU]) +
            Math.abs(srcCopy[iD + 1] - srcCopy[iU + 1])) /
          510;
        const edgeMask = Math.max(0, Math.min(1, (edge - 0.06) / 0.36));
        const purpleFringe = Math.max(0, Math.min(r, b) - g);
        const greenFringe = Math.max(0, g - Math.max(r, b));
        const fringeAmt = Math.min(1, (purpleFringe + greenFringe) * 3.5) * edgeMask * defringeAmt * 0.85;
        if (fringeAmt > 0.001) {
          const gray = (0.299 * r + 0.587 * g + 0.114 * b) * 255;
          data[i] = Math.round(srcCopy[i] + (gray - srcCopy[i]) * fringeAmt);
          data[i + 1] = Math.round(srcCopy[i + 1] + (gray - srcCopy[i + 1]) * fringeAmt);
          data[i + 2] = Math.round(srcCopy[i + 2] + (gray - srcCopy[i + 2]) * fringeAmt);
        }
      }
    }
  }

  // 2. Motion Blur (horizontal directional average)
  const motionBlurAmt = adj.motionBlur ?? 0;
  if (motionBlurAmt > 0 && width >= 4) {
    const radius = Math.max(1, Math.round(motionBlurAmt * 0.45));
    const srcCopy = new Uint8ClampedArray(data);
    const invCount = 1 / (radius * 2 + 1);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        for (let k = -radius; k <= radius; k++) {
          const sx = Math.max(0, Math.min(width - 1, x + k));
          const si = (row + sx) * 4;
          sr += srcCopy[si];
          sg += srcCopy[si + 1];
          sb += srcCopy[si + 2];
        }
        const i = (row + x) * 4;
        data[i] = clamp255(sr * invCount);
        data[i + 1] = clamp255(sg * invCount);
        data[i + 2] = clamp255(sb * invCount);
      }
    }
  }

  // 3. Noise Reduction (edge-preserving 3x3 smoothing)
  const nrAmt = adj.noiseReduction ?? 0;
  if (nrAmt > 0 && width >= 3 && height >= 3) {
    const srcCopy = new Uint8ClampedArray(data);
    const blend = (nrAmt / 100) * 0.72;
    const rowStride = width * 4;
    for (let y = 1; y < height - 1; y++) {
      const rowOffset = y * rowStride;
      for (let x = 1; x < width - 1; x++) {
        const i = rowOffset + x * 4;
        if (srcCopy[i + 3] === 0) continue;
        for (let c = 0; c < 3; c++) {
          const idx = i + c;
          const center = srcCopy[idx];
          const avg =
            (srcCopy[idx - rowStride - 4] +
              srcCopy[idx - rowStride] * 2 +
              srcCopy[idx - rowStride + 4] +
              srcCopy[idx - 4] * 2 +
              center * 4 +
              srcCopy[idx + 4] * 2 +
              srcCopy[idx + rowStride - 4] +
              srcCopy[idx + rowStride] * 2 +
              srcCopy[idx + rowStride + 4]) *
            0.0625;
          // Preserve strong edges
          const diff = Math.abs(center - avg);
          const edgeWeight = Math.max(0, 1 - diff / 42);
          data[idx] = clamp255(center + (avg - center) * blend * edgeWeight);
        }
      }
    }
  }

  // 4. Separate High-Frequency Texture, Fine Sharpen, Midtone Clarity & Dark-Channel Dehaze
  const texAmt = (adj.texture ?? 0) / 100;
  const clarAmt = (adj.clarity ?? 0) / 100;
  const sharpAmt = (adj.sharpen ?? 0) * 0.022;
  const dehazeAmt = (adj.dehaze ?? 0) / 100;
  const sharpenMasking = (adj.sharpenMasking ?? 0) / 100;

  if (
    (Math.abs(texAmt) > 0.001 ||
      Math.abs(clarAmt) > 0.001 ||
      sharpAmt > 0.001 ||
      Math.abs(dehazeAmt) > 0.001) &&
    width >= 5 &&
    height >= 5
  ) {
    const srcCopy = new Uint8ClampedArray(data);
    const rowStride = width * 4;
    const midOff = Math.min(5, Math.max(2, Math.floor(Math.min(width, height) / 40)));
    for (let y = 1; y < height - 1; y++) {
      const rowOffset = y * rowStride;
      const yUp = Math.max(0, y - midOff) * rowStride;
      const yDn = Math.min(height - 1, y + midOff) * rowStride;
      for (let x = 1; x < width - 1; x++) {
        const i = rowOffset + x * 4;
        if (srcCopy[i + 3] === 0) continue;
        const xLt = Math.max(0, x - midOff) * 4;
        const xRt = Math.min(width - 1, x + midOff) * 4;

        // Fine 3x3 average + wider mid-frequency 5-tap average
        let r = srcCopy[i] / 255;
        let g = srcCopy[i + 1] / 255;
        let b = srcCopy[i + 2] / 255;

        if (Math.abs(texAmt) > 0.001 || sharpAmt > 0.001) {
          const avgR =
            (srcCopy[i - rowStride] + srcCopy[i + rowStride] + srcCopy[i - 4] + srcCopy[i + 4] + srcCopy[i] * 2) /
            (6 * 255);
          const avgG =
            (srcCopy[i - rowStride + 1] + srcCopy[i + rowStride + 1] + srcCopy[i - 3] + srcCopy[i + 5] + srcCopy[i + 1] * 2) /
            (6 * 255);
          const avgB =
            (srcCopy[i - rowStride + 2] + srcCopy[i + rowStride + 2] + srcCopy[i - 2] + srcCopy[i + 6] + srcCopy[i + 2] * 2) /
            (6 * 255);

          if (Math.abs(texAmt) > 0.001) {
            r = clamp01(r + Math.max(-0.18, Math.min(0.18, r - avgR)) * texAmt * 1.45);
            g = clamp01(g + Math.max(-0.18, Math.min(0.18, g - avgG)) * texAmt * 1.45);
            b = clamp01(b + Math.max(-0.18, Math.min(0.18, b - avgB)) * texAmt * 1.45);
          }
          if (sharpAmt > 0.001) {
            const dr = r - avgR;
            const dg = g - avgG;
            const db = b - avgB;
            const mag = Math.hypot(dr, dg, db);
            if (!(sharpenMasking > 0.01 && mag < sharpenMasking * 0.14)) {
              r = clamp01(r + dr * sharpAmt);
              g = clamp01(g + dg * sharpAmt);
              b = clamp01(b + db * sharpAmt);
            }
          }
        }

        if (Math.abs(clarAmt) > 0.001 || Math.abs(dehazeAmt) > 0.001) {
          const blurMidR =
            (srcCopy[yUp + x * 4] + srcCopy[yDn + x * 4] + srcCopy[rowOffset + xLt] + srcCopy[rowOffset + xRt] + srcCopy[i]) /
            (5 * 255);
          const blurMidG =
            (srcCopy[yUp + x * 4 + 1] + srcCopy[yDn + x * 4 + 1] + srcCopy[rowOffset + xLt + 1] + srcCopy[rowOffset + xRt + 1] + srcCopy[i + 1]) /
            (5 * 255);
          const blurMidB =
            (srcCopy[yUp + x * 4 + 2] + srcCopy[yDn + x * 4 + 2] + srcCopy[rowOffset + xLt + 2] + srcCopy[rowOffset + xRt + 2] + srcCopy[i + 2]) /
            (5 * 255);

          if (Math.abs(clarAmt) > 0.001) {
            const lumM = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
            const midW = 0.2 + 0.8 * clamp01(4 * lumM * (1 - lumM));
            r = clamp01(r + (r - blurMidR) * clarAmt * 1.15 * midW);
            g = clamp01(g + (g - blurMidG) * clarAmt * 1.15 * midW);
            b = clamp01(b + (b - blurMidB) * clarAmt * 1.15 * midW);
          }

          if (Math.abs(dehazeAmt) > 0.001) {
            const darkLocal = Math.min(blurMidR, blurMidG, blurMidB);
            const darkPx = Math.min(r, g, b);
            const hazeEst = darkLocal * 0.65 + darkPx * 0.35;
            if (dehazeAmt > 0) {
              const t = Math.max(0.28, Math.min(1, 1 - dehazeAmt * 0.68 * hazeEst));
              const recR = (r - 0.92 * (1 - t) * 0.82) / t;
              const recG = (g - 0.94 * (1 - t) * 0.82) / t;
              const recB = (b - 0.97 * (1 - t) * 0.82) / t;
              const lumD = 0.2126 * clamp01(recR) + 0.7152 * clamp01(recG) + 0.0722 * clamp01(recB);
              const satBoost = 1 + dehazeAmt * 0.18;
              r = clamp01(lumD + (recR - lumD) * satBoost);
              g = clamp01(lumD + (recG - lumD) * satBoost);
              b = clamp01(lumD + (recB - lumD) * satBoost);
            } else {
              const mist = Math.max(0, Math.min(0.78, -dehazeAmt * 0.55 * (0.45 + 0.55 * (1 - hazeEst))));
              r = r + (0.92 - r) * mist;
              g = g + (0.94 - g) * mist;
              b = b + (0.97 - b) * mist;
            }
          }
        }

        data[i] = clamp255(Math.round(r * 255));
        data[i + 1] = clamp255(Math.round(g * 255));
        data[i + 2] = clamp255(Math.round(b * 255));
      }
    }
  }

  const hasExposure = adj.exposure !== 0;
  const expMult = hasExposure ? Math.pow(2, adj.exposure / 20) : 1;
  const effectiveContrast = adj.contrast;
  const contrastFactor =
    effectiveContrast !== 0
      ? (259 * (effectiveContrast * 1.4 + 255)) /
        (255 * Math.max(12, 259 - effectiveContrast * 1.4))
      : 1;

  const hiAmt = adj.highlights / 100;
  const shAmt = adj.shadows / 100;
  const whAmt = adj.whites / 100;
  const blAmt = adj.blacks / 100;
  const tempR = (adj.temperature / 100) * 0.16;
  const tempB = -(adj.temperature / 100) * 0.16;
  const tintG = -(adj.tint / 100) * 0.12;
  const tintRB = (adj.tint / 100) * 0.06;
  const vibAmt = adj.vibrance / 100 + dehazeAmt * 0.22;
  const satAmt = 1 + adj.saturation / 100;
  const fadeFloor = (adj.fade / 100) * 0.22;
  const grainAmp = (adj.grain / 100) * 0.13 * (0.75 + ((adj.grainRoughness ?? 50) / 100) * 0.5);
  const grainScale = Math.max(1, Math.round(1 + ((adj.grainSize ?? 25) / 100) * 2.5));
  const vigAmt = adj.vignette / 100;
  const vigMid = 0.25 + ((adj.vignetteMidpoint ?? 50) / 100) * 0.65;
  const vigFeather = Math.max(0.12, 0.2 + ((adj.vignetteFeather ?? 50) / 100) * 0.95);
  const vigRound = (adj.vignetteRoundness ?? 0) / 100;

  const levelsBlack = (adj.levelsBlack ?? 0) / 255;
  const levelsWhite = Math.max(levelsBlack + 0.02, (adj.levelsWhite ?? 255) / 255);
  const levelsMid = Math.max(0.15, Math.min(4, adj.levelsMid ?? 1));
  const hasLevels = levelsBlack > 0.001 || levelsWhite < 0.999 || Math.abs(levelsMid - 1) > 0.005;

  const hasCurve = !isToneCurveNeutral(adj.toneCurve);
  const rCurveLut = hasCurve ? evaluateToneCurveLut(adj.toneCurve?.r) : null;
  const gCurveLut = hasCurve ? evaluateToneCurveLut(adj.toneCurve?.g) : null;
  const bCurveLut = hasCurve ? evaluateToneCurveLut(adj.toneCurve?.b) : null;
  const mCurveLut = hasCurve ? evaluateToneCurveLut(adj.toneCurve?.rgb) : null;

  const hasHsl = !isHslNeutral(adj.hsl);
  const hasColorGrading = !isColorGradingNeutral(adj.colorGrading);
  const wheelToRgbOffset = (w?: ColorWheelValue): [number, number, number, number] => {
    if (!w) return [0, 0, 0, 0];
    const [wr, wg, wb] = hslToRgb(w.hue, 1, 0.5);
    const s = (w.sat / 100) * 0.26;
    return [(wr - 0.5) * s, (wg - 0.5) * s, (wb - 0.5) * s, (w.lum / 100) * 0.18];
  };
  const cgSh = wheelToRgbOffset(adj.colorGrading?.shadows);
  const cgMid = wheelToRgbOffset(adj.colorGrading?.midtones);
  const cgHi = wheelToRgbOffset(adj.colorGrading?.highlights);
  const cgBalance = ((adj.colorGrading?.balance ?? 0) / 100) * 0.25;
  const cgBlend = 0.22 + ((adj.colorGrading?.blending ?? 50) / 100) * 0.45;
  const glowAmt = (adj.glow ?? 0) / 100;
  const sepiaAmt = (adj.sepia ?? 0) / 100;
  const grayAmt = (adj.grayscale ?? 0) / 100;
  const invertAmt = (adj.invert ?? 0) / 100;
  const duotoneAmt = (adj.duotone ?? 0) / 100;
  const duotoneDark = hexToRgb01(adj.duotoneDark ?? '#0f172a', [0.06, 0.09, 0.16]);
  const duotoneLight = hexToRgb01(adj.duotoneLight ?? '#38bdf8', [0.22, 0.74, 0.97]);
  const halftoneAmt = (adj.halftone ?? 0) / 100;

  const invW = width > 1 ? 2 / (width - 1) : 0;
  const invH = height > 1 ? 2 / (height - 1) : 0;

  let pixelIndex = 0;
  for (let y = 0; y < height; y++) {
    const ny = y * invH - 1;
    const ny2 = ny * ny;

    for (let x = 0; x < width; x++, pixelIndex++) {
      const i = pixelIndex * 4;
      const a = data[i + 3];
      if (a === 0) continue;

      let r = data[i] / 255;
      let g = data[i + 1] / 255;
      let b = data[i + 2] / 255;

      // Exposure
      if (hasExposure) {
        r *= expMult;
        g *= expMult;
        b *= expMult;
      }

      // Dehaze black-point tightening
      if (Math.abs(dehazeAmt) > 0.001) {
        r -= dehazeAmt * 0.06;
        g -= dehazeAmt * 0.06;
        b -= dehazeAmt * 0.06;
      }

      // White balance
      if (adj.temperature !== 0 || adj.tint !== 0) {
        r += tempR + tintRB;
        g += tintG;
        b += tempB + tintRB;
      }

      // Tonal zones
      if (hiAmt !== 0 || shAmt !== 0 || whAmt !== 0 || blAmt !== 0) {
        const luma = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
        let delta = 0;
        if (hiAmt !== 0) delta += smoothstep(0.45, 1.0, luma) * hiAmt * 0.35;
        if (shAmt !== 0) delta += (1 - smoothstep(0.0, 0.55, luma)) * shAmt * 0.35;
        if (whAmt !== 0) delta += smoothstep(0.7, 1.0, luma) * whAmt * 0.25;
        if (blAmt !== 0) delta += (1 - smoothstep(0.0, 0.3, luma)) * blAmt * 0.25;
        r += delta;
        g += delta;
        b += delta;
      }

      // Contrast
      if (effectiveContrast !== 0) {
        r = (r - 0.5) * contrastFactor + 0.5;
        g = (g - 0.5) * contrastFactor + 0.5;
        b = (b - 0.5) * contrastFactor + 0.5;
      }

      // Levels (Black / Mid Gamma / White)
      if (hasLevels) {
        const invRange = 1 / (levelsWhite - levelsBlack);
        const invGamma = 1 / levelsMid;
        r = Math.pow(clamp01((r - levelsBlack) * invRange), invGamma);
        g = Math.pow(clamp01((g - levelsBlack) * invRange), invGamma);
        b = Math.pow(clamp01((b - levelsBlack) * invRange), invGamma);
      }

      r = clamp01(r);
      g = clamp01(g);
      b = clamp01(b);

      // Tone Curve
      if (hasCurve && rCurveLut && gCurveLut && bCurveLut && mCurveLut) {
        r = mCurveLut[rCurveLut[Math.round(r * 255)]] / 255;
        g = mCurveLut[gCurveLut[Math.round(g * 255)]] / 255;
        b = mCurveLut[bCurveLut[Math.round(b * 255)]] / 255;
      }

      // 8-Channel HSL Color Mixer
      if (hasHsl && adj.hsl) {
        const [hue, sat, lig] = rgbToHsl(r, g, b);
        if (sat > 0.02) {
          let dh = 0;
          let ds = 0;
          let dl = 0;
          for (const ch of HSL_CHANNELS) {
            const v = adj.hsl[ch.id];
            if (!v || (v.h === 0 && v.s === 0 && v.l === 0)) continue;
            let dist = Math.abs(hue - ch.centerHue);
            if (dist > 180) dist = 360 - dist;
            const wgt = Math.max(0, 1 - dist / 42);
            if (wgt > 0) {
              dh += (v.h / 100) * 35 * wgt;
              ds += (v.s / 100) * wgt;
              dl += (v.l / 100) * 0.35 * wgt;
            }
          }
          if (dh !== 0 || ds !== 0 || dl !== 0) {
            const [nr, ng, nb] = hslToRgb(
              hue + dh,
              clamp01(sat * (1 + ds)),
              clamp01(lig + dl),
            );
            r = nr;
            g = ng;
            b = nb;
          }
        }
      }

      // Point Color (Targeted Hue / Saturation / Luminance shift)
      if (!isPointColorNeutral(adj.pointColor) && adj.pointColor) {
        const pc = adj.pointColor;
        const [pcH, pcS, pcL] = rgbToHsl(r, g, b);
        const [tgtH, tgtS, tgtL] = rgbToHsl(pc.targetRgb[0], pc.targetRgb[1], pc.targetRgb[2]);
        const range01 = clamp01(Math.max(10, Math.min(100, pc.range)) / 100);
        const hueSpan = 16 + range01 * 56;
        const satSpan = 0.22 + range01 * 0.55;
        const lumSpan = 0.3 + range01 * 0.65;
        let dHue = Math.abs(pcH - tgtH);
        if (dHue > 180) dHue = 360 - dHue;
        const wHue = tgtS < 0.08 ? 1 : 1 - smoothstep(hueSpan * 0.25, hueSpan, dHue);
        const wSat = 1 - smoothstep(satSpan * 0.3, satSpan, Math.abs(pcS - tgtS));
        const wLum = 1 - smoothstep(lumSpan * 0.35, lumSpan, Math.abs(pcL - tgtL));
        const wPc = clamp01(wHue * wSat * wLum);
        if (wPc > 0.001) {
          const satShift = pc.saturationShift / 100;
          const lumShift = pc.luminanceShift / 100;
          const nextH = pcH + pc.hueShift * wPc;
          const nextS = clamp01(
            pcS * (1 + satShift * wPc) + (satShift > 0 ? satShift * 0.12 * wPc : 0),
          );
          const nextL = clamp01(pcL + lumShift * 0.38 * wPc);
          const [nr, ng, nb] = hslToRgb(nextH, nextS, nextL);
          r = nr;
          g = ng;
          b = nb;
        }
      }

      // 3-Way Color Grading (Shadows / Midtones / Highlights)
      if (hasColorGrading) {
        const lum = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b + cgBalance);
        const wSh = 1 - smoothstep(0.0, 0.5 + cgBlend * 0.4, lum);
        const wHi = smoothstep(0.5 - cgBlend * 0.4, 1.0, lum);
        const wMid = clamp01(1 - Math.abs(lum - 0.5) * (2.2 - cgBlend * 0.8));
        r += cgSh[0] * wSh + cgMid[0] * wMid + cgHi[0] * wHi + cgSh[3] * wSh + cgMid[3] * wMid + cgHi[3] * wHi;
        g += cgSh[1] * wSh + cgMid[1] * wMid + cgHi[1] * wHi + cgSh[3] * wSh + cgMid[3] * wMid + cgHi[3] * wHi;
        b += cgSh[2] * wSh + cgMid[2] * wMid + cgHi[2] * wHi + cgSh[3] * wSh + cgMid[3] * wMid + cgHi[3] * wHi;
      }

      // Vibrance
      if (vibAmt !== 0) {
        const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
        const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
        const curSat = maxC - minC;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const boost = vibAmt * (1 - curSat);
        r += (r - luma) * boost;
        g += (g - luma) * boost;
        b += (b - luma) * boost;
      }

      // Saturation
      if (adj.saturation !== 0) {
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = luma + (r - luma) * satAmt;
        g = luma + (g - luma) * satAmt;
        b = luma + (b - luma) * satAmt;
      }

      // Glow / Bloom (highlight lift)
      if (glowAmt > 0) {
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const bloom = smoothstep(0.45, 1.0, luma) * glowAmt * 0.42;
        r = 1 - (1 - clamp01(r)) * (1 - bloom);
        g = 1 - (1 - clamp01(g)) * (1 - bloom);
        b = 1 - (1 - clamp01(b)) * (1 - bloom);
      }

      // Sepia
      if (sepiaAmt > 0) {
        const sr = clamp01(r * 0.393 + g * 0.769 + b * 0.189);
        const sg = clamp01(r * 0.349 + g * 0.686 + b * 0.168);
        const sb = clamp01(r * 0.272 + g * 0.534 + b * 0.131);
        r = r + (sr - r) * sepiaAmt;
        g = g + (sg - g) * sepiaAmt;
        b = b + (sb - b) * sepiaAmt;
      }

      // Grayscale
      if (grayAmt > 0) {
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = r + (luma - r) * grayAmt;
        g = g + (luma - g) * grayAmt;
        b = b + (luma - b) * grayAmt;
      }

      // Duotone
      if (duotoneAmt > 0) {
        const luma = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
        const dr = duotoneDark[0] + (duotoneLight[0] - duotoneDark[0]) * luma;
        const dg = duotoneDark[1] + (duotoneLight[1] - duotoneDark[1]) * luma;
        const db = duotoneDark[2] + (duotoneLight[2] - duotoneDark[2]) * luma;
        r = r + (dr - r) * duotoneAmt;
        g = g + (dg - g) * duotoneAmt;
        b = b + (db - b) * duotoneAmt;
      }

      // Invert
      if (invertAmt > 0) {
        r = r + (1 - r - r) * invertAmt;
        g = g + (1 - g - g) * invertAmt;
        b = b + (1 - b - b) * invertAmt;
      }

      // Halftone dot screen
      if (halftoneAmt > 0) {
        const cell = 6;
        const gx = ((x % cell) / cell) * 2 - 1;
        const gy = ((y % cell) / cell) * 2 - 1;
        const dist = Math.hypot(gx, gy);
        const luma = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
        const dot = dist < Math.sqrt(1 - luma) * 1.15 ? 0.08 : 0.96;
        r = r + (dot - r) * halftoneAmt;
        g = g + (dot - g) * halftoneAmt;
        b = b + (dot - b) * halftoneAmt;
      }

      // Fade
      if (fadeFloor !== 0) {
        r = fadeFloor + r * (1 - fadeFloor);
        g = fadeFloor + g * (1 - fadeFloor);
        b = fadeFloor + b * (1 - fadeFloor);
      }

      // Vignette (Amount, Midpoint, Roundness, Feather)
      if (vigAmt !== 0) {
        const nx = x * invW - 1;
        const radial = Math.sqrt(nx * nx + ny2);
        const boxDist = Math.max(Math.abs(nx), Math.abs(ny));
        const dist = vigRound < 0 ? radial + (boxDist - radial) * (-vigRound) : radial * (1 + vigRound * 0.15);
        const mask = smoothstep(vigMid, vigMid + vigFeather, dist);
        const factor = Math.max(0.06, Math.min(1.5, 1 - mask * vigAmt * 0.82));
        r *= factor;
        g *= factor;
        b *= factor;
      }

      // Film grain (Amount, Size, Roughness)
      if (grainAmp !== 0) {
        const gx = Math.floor(x / grainScale);
        const gy = Math.floor(y / grainScale);
        const n = pixelNoise(gy * 4099 + gx) * grainAmp;
        r += n;
        g += n;
        b += n;
      }

      data[i] = clamp255(r * 255);
      data[i + 1] = clamp255(g * 255);
      data[i + 2] = clamp255(b * 255);
    }
  }
}

export interface PhotoWatermarkDrawOptions {
  config: BrandWatermarkConfig;
  logoImage: HTMLImageElement | null;
  text: string;
  accentColor: string;
  textColor: string;
  fontFamily: string;
}

export function renderGradedCanvas(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  adj: ColorAdjustments,
  cubeLut?: CubeLutData | null,
  lutIntensityPct = 100,
  watermark?: PhotoWatermarkDrawOptions | null,
  maxEdge = 2560,
): ImageData | null {
  const rawW = sourceCanvas.width;
  const rawH = sourceCanvas.height;
  if (rawW === 0 || rawH === 0) return null;

  const longest = Math.max(rawW, rawH);
  const scale = maxEdge > 0 && longest > maxEdge ? maxEdge / longest : 1;
  const w = Math.max(1, Math.round(rawW * scale));
  const h = Math.max(1, Math.round(rawH * scale));

  if (targetCanvas.width !== w) targetCanvas.width = w;
  if (targetCanvas.height !== h) targetCanvas.height = h;

  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (adj.blur > 0) {
    ctx.filter = `blur(${adj.blur}px)`;
  }
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  ctx.restore();

  const hasAdj = !isNeutralAdjustments(adj);
  const lutStrength =
    cubeLut && lutIntensityPct > 0 ? Math.max(0, Math.min(1, lutIntensityPct / 100)) : 0;

  let imgData: ImageData | null = null;
  if (hasAdj || lutStrength > 0) {
    try {
      imgData = ctx.getImageData(0, 0, w, h);
      if (hasAdj) {
        applyColorGradingToImageData(imgData, adj);
      }
      if (cubeLut && lutStrength > 0) {
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] === 0) continue;
          const [rr, gg, bb] = sampleCubeLutRgb(
            data[i] / 255,
            data[i + 1] / 255,
            data[i + 2] / 255,
            cubeLut,
            lutStrength,
          );
          data[i] = clamp255(rr * 255);
          data[i + 1] = clamp255(gg * 255);
          data[i + 2] = clamp255(bb * 255);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Leave cleanly drawn source image intact if ImageData allocation fails
      imgData = null;
    }
  }

  if (watermark && watermark.config.enabled) {
    const pad = Math.max(18, Math.round(Math.min(w, h) * 0.035));
    const alpha = Math.max(0.1, Math.min(1, watermark.config.opacity));
    ctx.save();
    ctx.globalAlpha = alpha;
    if (watermark.config.mode === 'logo' && watermark.logoImage) {
      const img = watermark.logoImage;
      const maxW = Math.max(100, Math.round(w * 0.22));
      const ratio =
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? img.naturalWidth / img.naturalHeight
          : 3.6;
      const drawW = maxW;
      const drawH = Math.max(24, Math.round(drawW / ratio));
      const x =
        watermark.config.corner === 'top-left' || watermark.config.corner === 'bottom-left'
          ? pad
          : w - pad - drawW;
      const y =
        watermark.config.corner === 'top-left' || watermark.config.corner === 'top-right'
          ? pad
          : h - pad - drawH;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 10;
      ctx.drawImage(img, x, y, drawW, drawH);
    } else {
      const label = watermark.text.trim() || 'studio.gleedwave.ai';
      const fontSize = Math.max(15, Math.round(Math.min(w, h) * 0.026));
      ctx.font = `700 ${fontSize}px ${watermark.fontFamily || 'sans-serif'}`;
      const metrics = ctx.measureText(label);
      const boxPadX = Math.round(fontSize * 0.72);
      const boxPadY = Math.round(fontSize * 0.38);
      const boxW = Math.ceil(metrics.width + boxPadX * 2);
      const boxH = Math.ceil(fontSize * 1.2 + boxPadY * 2);
      const x =
        watermark.config.corner === 'top-left' || watermark.config.corner === 'bottom-left'
          ? pad
          : w - pad - boxW;
      const y =
        watermark.config.corner === 'top-left' || watermark.config.corner === 'top-right'
          ? pad
          : h - pad - boxH;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, Math.round(fontSize * 0.45));
      ctx.fill();
      ctx.strokeStyle = watermark.accentColor;
      ctx.lineWidth = Math.max(1.5, Math.round(fontSize * 0.08));
      ctx.stroke();

      ctx.fillStyle = watermark.textColor || '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + boxW / 2, y + boxH / 2 + 1);
    }
    ctx.restore();
  }

  return imgData;
}

export function computeHistogram(imageData: ImageData): HistogramData {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);

  const { data, width, height } = imageData;
  const totalPixels = width * height;
  const stride = totalPixels > 250000 ? Math.ceil(totalPixels / 250000) : 1;
  const step = stride * 4;

  let sampledPixels = 0;
  for (let i = 0; i < data.length; i += step) {
    if (data[i + 3] < 8) continue;
    sampledPixels++;
    const rv = data[i];
    const gv = data[i + 1];
    const bv = data[i + 2];
    r[rv]++;
    g[gv]++;
    b[bv]++;
    const lv = (rv * 54 + gv * 183 + bv * 19) >> 8;
    luma[lv]++;
  }

  let maxCount = 1;
  for (let i = 2; i < 254; i++) {
    if (r[i] > maxCount) maxCount = r[i];
    if (g[i] > maxCount) maxCount = g[i];
    if (b[i] > maxCount) maxCount = b[i];
  }
  if (maxCount < 4) {
    for (let i = 0; i < 256; i++) {
      if (r[i] > maxCount) maxCount = r[i];
      if (g[i] > maxCount) maxCount = g[i];
      if (b[i] > maxCount) maxCount = b[i];
    }
  }

  const clipThreshold = Math.max(2, Math.floor(sampledPixels * 0.002));
  const rShadow = r[0] >= clipThreshold;
  const gShadow = g[0] >= clipThreshold;
  const bShadow = b[0] >= clipThreshold;
  const shadowsClipped = rShadow || gShadow || bShadow;

  const rHigh = r[255] >= clipThreshold;
  const gHigh = g[255] >= clipThreshold;
  const bHigh = b[255] >= clipThreshold;
  const highlightsClipped = rHigh || gHigh || bHigh;

  const pickClipColor = (rc: boolean, gc: boolean, bc: boolean, fallback: string) => {
    const count = (rc ? 1 : 0) + (gc ? 1 : 0) + (bc ? 1 : 0);
    if (count === 0) return fallback;
    if (count === 3) return '#f8fafc';
    if (rc && gc) return '#facc15';
    if (rc && bc) return '#e879f9';
    if (gc && bc) return '#22d3ee';
    if (rc) return '#f87171';
    if (gc) return '#4ade80';
    return '#60a5fa';
  };

  return {
    r,
    g,
    b,
    luma,
    maxCount,
    shadowsClipped,
    highlightsClipped,
    shadowClipColor: pickClipColor(rShadow, gShadow, bShadow, '#60a5fa'),
    highlightClipColor: pickClipColor(rHigh, gHigh, bHigh, '#f87171'),
  };
}

export function computeHistogramFromSource(
  source: HTMLImageElement | HTMLCanvasElement,
): HistogramData | null {
  const w = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (w <= 0 || h <= 0) return null;
  const sw = Math.min(256, w);
  const sh = Math.min(256, h);
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, sw, sh);
  try {
    return computeHistogram(ctx.getImageData(0, 0, sw, sh));
  } catch {
    return null;
  }
}

export function computeWhiteBalanceFromSampleRgb(
  r255: number,
  g255: number,
  b255: number,
): { temperature: number; tint: number } {
  const r = Math.max(8, r255);
  const g = Math.max(8, g255);
  const b = Math.max(8, b255);
  const avg = (r + g + b) / 3;
  // If blue > red, neutralize by warming (+temperature); if red > blue, cool (-temperature)
  const tempRaw = ((b - r) / Math.max(24, avg)) * 110;
  // If green > avg(r,b), neutralize with +tint (magenta); if magenta, neutralize with -tint (green)
  const tintRaw = ((g - (r + b) * 0.5) / Math.max(24, avg)) * 110;
  return {
    temperature: Math.max(-100, Math.min(100, Math.round(tempRaw))),
    tint: Math.max(-100, Math.min(100, Math.round(tintRaw))),
  };
}

export function computeAutoWhiteBalanceFromSource(
  source: HTMLImageElement | HTMLCanvasElement,
): { temperature: number; tint: number } {
  const w = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const sw = Math.min(128, Math.max(8, w));
  const sh = Math.min(128, Math.max(8, h));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { temperature: 0, tint: 0 };
  ctx.drawImage(source, 0, 0, sw, sh);
  try {
    const { data } = ctx.getImageData(0, 0, sw, sh);
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 16) continue;
      sr += data[i];
      sg += data[i + 1];
      sb += data[i + 2];
      count++;
    }
    if (count === 0) return { temperature: 0, tint: 0 };
    return computeWhiteBalanceFromSampleRgb(sr / count, sg / count, sb / count);
  } catch {
    return { temperature: 0, tint: 0 };
  }
}

export function evaluateLocalMaskWeight(
  mask: PhotoLocalMask,
  u: number,
  v: number,
  r: number,
  g: number,
  b: number,
): number {
  let w = 0;
  const feather = Math.max(0.02, mask.feather / 100);

  if (mask.alphaGrid && mask.alphaGrid.w > 0 && mask.alphaGrid.h > 0 && mask.alphaGrid.data.length >= mask.alphaGrid.w * mask.alphaGrid.h) {
    const { w: gw, h: gh, data: gdata } = mask.alphaGrid;
    const gx = clamp01(u) * (gw - 1);
    const gy = clamp01(v) * (gh - 1);
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const fx = gx - x0;
    const fy = gy - y0;
    const v00 = gdata[y0 * gw + x0] / 255;
    const v10 = gdata[y0 * gw + x1] / 255;
    const v01 = gdata[y1 * gw + x0] / 255;
    const v11 = gdata[y1 * gw + x1] / 255;
    const top = v00 + (v10 - v00) * fx;
    const bot = v01 + (v11 - v01) * fx;
    w = top + (bot - top) * fy;
  } else if (mask.kind === 'radial') {
    const dx0 = u - mask.cx;
    const dy0 = v - mask.cy;
    const rad = (-mask.rotation * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const rx = Math.max(0.02, mask.rx);
    const ry = Math.max(0.02, mask.ry);
    const lx = (dx0 * cosA - dy0 * sinA) / rx;
    const ly = (dx0 * sinA + dy0 * cosA) / ry;
    const d = Math.hypot(lx, ly);
    const inner = Math.max(0, 1 - feather);
    w = 1 - smoothstep(inner, 1 + feather * 0.35, d);
  } else if (mask.kind === 'linear') {
    const vx = mask.x2 - mask.x1;
    const vy = mask.y2 - mask.y1;
    const lenSq = Math.max(0.0004, vx * vx + vy * vy);
    const t = ((u - mask.x1) * vx + (v - mask.y1) * vy) / lenSq;
    w = 1 - smoothstep(0, 1, t);
  } else if (mask.kind === 'sky') {
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const vert = 1 - smoothstep(0.18, 0.68, v);
    const brightCool = smoothstep(0.25, 0.75, lum + (b - r) * 0.35);
    w = clamp01(vert * (0.55 + 0.45 * brightCool));
  } else if (
    mask.kind === 'object' ||
    mask.kind === 'face' ||
    mask.kind === 'eyes' ||
    mask.kind === 'skin-body' ||
    mask.kind === 'hair' ||
    mask.kind === 'clothes'
  ) {
    // Neural part/object masks require a real alphaGrid; never draw a fake ellipse
    w = 0;
  } else if (mask.kind === 'subject' || mask.kind === 'background') {
    const dx = (u - 0.5) / 0.32;
    const dy = (v - 0.5) / 0.38;
    const d = Math.hypot(dx, dy);
    const subj = 1 - smoothstep(0.45, 1.12, d);
    w = mask.kind === 'background' ? 1 - subj : subj;
  } else if (mask.kind === 'luminance') {
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) * 100;
    const f = Math.max(3, mask.feather * 0.35);
    const lo = smoothstep(mask.lumaMin - f, mask.lumaMin + f * 0.5, lum);
    const hi = 1 - smoothstep(mask.lumaMax - f * 0.5, mask.lumaMax + f, lum);
    w = clamp01(lo * hi);
  } else if (mask.kind === 'color') {
    const [tr, tg, tb] = mask.targetColor;
    const dist = Math.hypot(r - tr, g - tg, b - tb);
    const tol = Math.max(0.06, (mask.colorRange / 100) * 0.85);
    w = 1 - smoothstep(tol * 0.35, tol, dist);
  } else if (mask.kind === 'brush') {
    const strokes = mask.strokes ?? [];
    for (let s = 0; s < strokes.length; s++) {
      const st = strokes[s];
      const d = Math.hypot(u - st.x, v - st.y) / Math.max(0.008, st.r);
      const sw = 1 - smoothstep(Math.max(0, 1 - feather), 1, d);
      if (st.erase) {
        w = Math.max(0, w - sw);
      } else {
        w = Math.max(w, sw);
      }
    }
  }

  if (mask.inverted) w = 1 - w;
  if (mask.mode === 'subtract') w = 1 - w;
  return clamp01(w);
}

export function applyLocalMasksToImageData(
  imageData: ImageData,
  localMasks?: PhotoLocalMask[],
): void {
  if (!localMasks || localMasks.length === 0) return;
  const active = localMasks.filter((m) => m.visible && !isLocalMaskAdjustmentsNeutral(m.adjustments));
  if (active.length === 0) return;

  const { data, width, height } = imageData;
  const invW = width > 1 ? 1 / (width - 1) : 0;
  const invH = height > 1 ? 1 / (height - 1) : 0;

  for (let y = 0; y < height; y++) {
    const v = y * invH;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;
      const u = x * invW;
      let r = data[i] / 255;
      let g = data[i + 1] / 255;
      let b = data[i + 2] / 255;

      for (let mIdx = 0; mIdx < active.length; mIdx++) {
        const mask = active[mIdx];
        const w = evaluateLocalMaskWeight(mask, u, v, r, g, b);
        if (w <= 0.002) continue;

        const a = mask.adjustments;
        let nr = r;
        let ng = g;
        let nb = b;

        if (Math.abs(a.exposure) > 0.001) {
          const mult = Math.pow(2, a.exposure);
          nr *= mult;
          ng *= mult;
          nb *= mult;
        }
        if (a.dehaze !== 0) {
          const dh = a.dehaze / 100;
          nr -= dh * 0.06;
          ng -= dh * 0.06;
          nb -= dh * 0.06;
        }
        if (a.temperature !== 0 || a.tint !== 0) {
          const tR = (a.temperature / 100) * 0.16;
          const tG = -(a.tint / 100) * 0.12;
          const tRB = (a.tint / 100) * 0.06;
          nr += tR + tRB;
          ng += tG;
          nb += -tR + tRB;
        }
        if (a.highlights !== 0 || a.shadows !== 0 || a.whites !== 0 || a.blacks !== 0) {
          const lum = clamp01(0.2126 * nr + 0.7152 * ng + 0.0722 * nb);
          let delta = 0;
          if (a.highlights !== 0) delta += smoothstep(0.45, 1, lum) * (a.highlights / 100) * 0.35;
          if (a.shadows !== 0) delta += (1 - smoothstep(0, 0.55, lum)) * (a.shadows / 100) * 0.35;
          if (a.whites !== 0) delta += smoothstep(0.7, 1, lum) * (a.whites / 100) * 0.25;
          if (a.blacks !== 0) delta += (1 - smoothstep(0, 0.3, lum)) * (a.blacks / 100) * 0.25;
          nr += delta;
          ng += delta;
          nb += delta;
        }
        const effC = a.contrast + a.dehaze * 0.35 + a.clarity * 0.2 + a.texture * 0.12 + a.sharpness * 0.12;
        if (Math.abs(effC) > 0.1) {
          const cf = (259 * (effC * 1.35 + 255)) / (255 * Math.max(12, 259 - effC * 1.35));
          nr = (nr - 0.5) * cf + 0.5;
          ng = (ng - 0.5) * cf + 0.5;
          nb = (nb - 0.5) * cf + 0.5;
        }
        nr = clamp01(nr);
        ng = clamp01(ng);
        nb = clamp01(nb);

        if (a.hue !== 0) {
          const [hh, ss, ll] = rgbToHsl(nr, ng, nb);
          const [hr, hg, hb] = hslToRgb(hh + a.hue, ss, ll);
          nr = hr;
          ng = hg;
          nb = hb;
        }
        if (a.saturation !== 0) {
          const lum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
          const sm = Math.max(0, 1 + a.saturation / 100);
          nr = lum + (nr - lum) * sm;
          ng = lum + (ng - lum) * sm;
          nb = lum + (nb - lum) * sm;
        }

        r = r + (clamp01(nr) - r) * w;
        g = g + (clamp01(ng) - g) * w;
        b = b + (clamp01(nb) - b) * w;
      }

      data[i] = clamp255(r * 255);
      data[i + 1] = clamp255(g * 255);
      data[i + 2] = clamp255(b * 255);
    }
  }
}

export function drawHistogramToCanvas(
  canvas: HTMLCanvasElement,
  hist: HistogramData | null,
  theme: 'dark' | 'light',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = theme === 'dark' ? '#18181A' : '#f1f5f9';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle =
    theme === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1;
  for (let q = 1; q <= 3; q++) {
    const gx = Math.round((w * q) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }

  if (!hist) return;

  const drawChannel = (bins: Uint32Array, fill: string, stroke: string) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * w;
      const norm = Math.min(1, bins[i] / hist.maxCount);
      const y = h - norm * (h - 6);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  };

  ctx.save();
  ctx.globalCompositeOperation = theme === 'dark' ? 'screen' : 'source-over';
  drawChannel(
    hist.luma,
    theme === 'dark' ? 'rgba(180, 185, 195, 0.22)' : 'rgba(100, 116, 139, 0.15)',
    theme === 'dark' ? 'rgba(220, 224, 232, 0.42)' : 'rgba(71, 85, 105, 0.35)',
  );
  drawChannel(hist.r, 'rgba(239, 68, 68, 0.28)', 'rgba(248, 113, 113, 0.88)');
  drawChannel(hist.g, 'rgba(34, 197, 94, 0.26)', 'rgba(74, 222, 128, 0.88)');
  drawChannel(hist.b, 'rgba(59, 130, 246, 0.32)', 'rgba(96, 165, 250, 0.92)');
  ctx.restore();
}
