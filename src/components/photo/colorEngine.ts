import {
  HSL_CHANNELS,
  isHslNeutral,
  isNeutralAdjustments as isNeutralAdjBase,
  isToneCurveNeutral,
  type BrandWatermarkConfig,
  type ColorAdjustments,
  type HistogramData,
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

  // 4. Clarity + Sharpen (3x3 unsharp mask)
  const sharpTotal = (adj.clarity ?? 0) * 0.012 + (adj.sharpen ?? 0) * 0.022;
  if (Math.abs(sharpTotal) > 0.001 && width >= 3 && height >= 3) {
    const srcCopy = new Uint8ClampedArray(data);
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
          data[idx] = clamp255(center + (center - avg) * sharpTotal);
        }
      }
    }
  }

  const hasExposure = adj.exposure !== 0;
  const expMult = hasExposure ? Math.pow(2, adj.exposure / 55) : 1;
  const dehazeAmt = (adj.dehaze ?? 0) / 100;
  const effectiveContrast = adj.contrast + dehazeAmt * 38;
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
  const grainAmp = (adj.grain / 100) * 0.13;
  const vigAmt = adj.vignette / 100;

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

      // Vignette
      if (vigAmt !== 0) {
        const nx = x * invW - 1;
        const dist = Math.sqrt(nx * nx + ny2);
        const mask = smoothstep(0.52, 1.42, dist);
        const factor = 1 - mask * vigAmt * 0.78;
        r *= factor;
        g *= factor;
        b *= factor;
      }

      // Film grain
      if (grainAmp !== 0) {
        const n = pixelNoise(pixelIndex) * grainAmp;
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
): ImageData | null {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w === 0 || h === 0) return null;

  if (targetCanvas.width !== w) targetCanvas.width = w;
  if (targetCanvas.height !== h) targetCanvas.height = h;

  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  if (adj.blur > 0) {
    ctx.filter = `blur(${adj.blur}px)`;
  }
  ctx.drawImage(sourceCanvas, 0, 0);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, w, h);
  const hasAdj = !isNeutralAdjustments(adj);
  const lutStrength =
    cubeLut && lutIntensityPct > 0 ? Math.max(0, Math.min(1, lutIntensityPct / 100)) : 0;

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
  if (hasAdj || lutStrength > 0) {
    ctx.putImageData(imgData, 0, 0);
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

  for (let i = 0; i < data.length; i += step) {
    if (data[i + 3] < 8) continue;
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

  return { r, g, b, luma, maxCount };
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

  ctx.fillStyle = theme === 'dark' ? '#0b0f17' : '#f1f5f9';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle =
    theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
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
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  ctx.save();
  ctx.globalCompositeOperation = theme === 'dark' ? 'screen' : 'source-over';
  drawChannel(
    hist.luma,
    theme === 'dark' ? 'rgba(203, 213, 225, 0.16)' : 'rgba(100, 116, 139, 0.15)',
    theme === 'dark' ? 'rgba(226, 232, 240, 0.35)' : 'rgba(71, 85, 105, 0.35)',
  );
  drawChannel(hist.r, 'rgba(239, 68, 68, 0.34)', 'rgba(248, 113, 113, 0.85)');
  drawChannel(hist.g, 'rgba(34, 197, 94, 0.32)', 'rgba(74, 222, 128, 0.85)');
  drawChannel(hist.b, 'rgba(59, 130, 246, 0.36)', 'rgba(96, 165, 250, 0.9)');
  ctx.restore();
}
