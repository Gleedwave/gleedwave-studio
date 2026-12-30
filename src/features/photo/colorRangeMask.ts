/**
 * Lightroom-grade perceptual Color Range (CIELAB L*a*b* + Shadow-Invariant Chroma)
 * and Luminance Range masking engine with Fast Guided Filter edge snapping.
 *
 * Strictly lazy-loaded — 0 impact on initial `/photo` bundle or load time.
 */

import {
  extractGuideImageData,
  floatMaskToAlphaGrid,
  refineMaskWithGuidedFilter,
  type GuidedAlphaGrid,
} from './guidedFilter';

export interface LabColorSample {
  id: string;
  rgb: [number, number, number]; // 0..1 sRGB
  lab: [number, number, number]; // L* (0..100), a* (-128..127), b* (-128..127)
  /** Optional standard deviation from a dragged box sample */
  spread?: [number, number, number];
  /** 'add' includes color, 'subtract' excludes spill color */
  mode: 'add' | 'subtract';
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Exact sRGB (0..1) -> CIELAB (D65) conversion.
 * L* in [0, 100], a* and b* roughly in [-128, 127].
 */
export function rgb01ToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = r <= 0.04045 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
  const gl = g <= 0.04045 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
  const bl = b <= 0.04045 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);

  // sRGB D65 -> XYZ
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750) / 1.0;
  const z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / 1.08883;

  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const fx = x > eps ? Math.cbrt(x) : (kappa * x + 16) / 116;
  const fy = y > eps ? Math.cbrt(y) : (kappa * y + 16) / 116;
  const fz = z > eps ? Math.cbrt(z) : (kappa * z + 16) / 116;

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * Sample either a single point (5×5 neighborhood) or a dragged rectangle (normalized 0..1)
 * from an image/canvas, returning mean sRGB, mean CIELAB, and CIELAB spread (std-dev).
 */
export function sampleLabRegionFromSource(
  source: HTMLImageElement | HTMLCanvasElement,
  u0: number,
  v0: number,
  u1?: number,
  v1?: number,
): {
  rgb: [number, number, number];
  lab: [number, number, number];
  spread: [number, number, number];
} {
  const guide = extractGuideImageData(source, 256);
  if (!guide) {
    return {
      rgb: [0.5, 0.5, 0.5],
      lab: [53.6, 0, 0],
      spread: [8, 6, 6],
    };
  }
  const { width: w, height: h, data } = guide;
  const nu0 = clamp01(u1 !== undefined ? Math.min(u0, u1) : u0);
  const nv0 = clamp01(v1 !== undefined ? Math.min(v0, v1) : v0);
  const nu1 = clamp01(u1 !== undefined ? Math.max(u0, u1) : u0);
  const nv1 = clamp01(v1 !== undefined ? Math.max(v0, v1) : v0);

  const isBox = Math.abs(nu1 - nu0) > 0.008 || Math.abs(nv1 - nv0) > 0.008;
  const xStart = Math.max(0, Math.min(w - 1, Math.floor(nu0 * (w - 1)) - (isBox ? 0 : 2)));
  const xEnd = Math.max(0, Math.min(w - 1, Math.ceil(nu1 * (w - 1)) + (isBox ? 0 : 2)));
  const yStart = Math.max(0, Math.min(h - 1, Math.floor(nv0 * (h - 1)) - (isBox ? 0 : 2)));
  const yEnd = Math.max(0, Math.min(h - 1, Math.ceil(nv1 * (h - 1)) + (isBox ? 0 : 2)));

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumL = 0;
  let sumA = 0;
  let sumBv = 0;
  let sumL2 = 0;
  let sumA2 = 0;
  let sumB2 = 0;
  let count = 0;

  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx] / 255;
      const g = data[idx + 1] / 255;
      const b = data[idx + 2] / 255;
      const [L, a, bv] = rgb01ToLab(r, g, b);
      sumR += r;
      sumG += g;
      sumB += b;
      sumL += L;
      sumA += a;
      sumBv += bv;
      sumL2 += L * L;
      sumA2 += a * a;
      sumB2 += bv * bv;
      count++;
    }
  }

  const n = Math.max(1, count);
  const mL = sumL / n;
  const mA = sumA / n;
  const mB = sumBv / n;
  const stdL = Math.sqrt(Math.max(0, sumL2 / n - mL * mL));
  const stdA = Math.sqrt(Math.max(0, sumA2 / n - mA * mA));
  const stdB = Math.sqrt(Math.max(0, sumB2 / n - mB * mB));

  return {
    rgb: [sumR / n, sumG / n, sumB / n],
    lab: [mL, mA, mB],
    spread: [
      Math.max(4, Math.min(28, stdL)),
      Math.max(3, Math.min(24, stdA)),
      Math.max(3, Math.min(24, stdB)),
    ],
  };
}

/**
 * Sample perceptual luminance (0..100) at a point or dragged box on canvas.
 */
export function sampleLuminanceFromSource(
  source: HTMLImageElement | HTMLCanvasElement,
  u: number,
  v: number,
): { luma: number; lumaMin: number; lumaMax: number } {
  const { lab, spread } = sampleLabRegionFromSource(source, u, v);
  const luma = Math.round(Math.max(0, Math.min(100, lab[0])));
  const halfSpan = Math.max(12, Math.min(28, Math.round(spread[0] * 1.8)));
  return {
    luma,
    lumaMin: Math.max(0, luma - halfSpan),
    lumaMax: Math.min(100, luma + halfSpan),
  };
}

/**
 * Compute Lightroom-grade CIELAB Color Range alpha grid with:
 * - Multi-sample `+` (up to 5) & `-` exclude samples
 * - Shadow-invariant chromaticity weighting (a*, b* weighted 2.4× higher than L*)
 * - Smooth cosine roll-off controlled by `refine` (1..100)
 * - Fast Guided Filter edge snapping so pixel noise disappears
 */
export function computeColorRangeAlphaGrid(
  source: HTMLImageElement | HTMLCanvasElement,
  options: {
    samples: readonly LabColorSample[];
    fallbackRgb: [number, number, number];
    refine: number; // 1..100
    shadowInvariant?: boolean;
    edgeRefine?: number; // 0..100
  },
): { alphaGrid: GuidedAlphaGrid; coverage: number } {
  const guide = extractGuideImageData(source, 256);
  if (!guide) {
    return { alphaGrid: { w: 32, h: 32, data: new Array(1024).fill(0) }, coverage: 0 };
  }
  const { width: w, height: h, data: rgba } = guide;
  const n = w * h;

  const activeSamples: LabColorSample[] =
    options.samples.length > 0
      ? [...options.samples]
      : [
          {
            id: 'default',
            rgb: options.fallbackRgb,
            lab: rgb01ToLab(options.fallbackRgb[0], options.fallbackRgb[1], options.fallbackRgb[2]),
            mode: 'add',
          },
        ];

  const posSamples = activeSamples.filter((s) => s.mode === 'add');
  const negSamples = activeSamples.filter((s) => s.mode === 'subtract');

  const refineNorm = Math.max(0.02, Math.min(1, options.refine / 100));
  // Base Delta-E radius controlled by Refine (1..100 -> ~6..62 Delta-E)
  const baseThreshold = 6 + refineNorm * 56;
  const shadowInvariant = options.shadowInvariant !== false;
  // Shadow-invariant mode downweights L* difference so sunlit & shaded areas of same hue match cleanly
  const lWeight = shadowInvariant ? 0.38 : 0.85;
  const abWeight = 1.0;

  const rawMask = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4] / 255;
    const g = rgba[i * 4 + 1] / 255;
    const b = rgba[i * 4 + 2] / 255;
    const [L, a, bv] = rgb01ToLab(r, g, b);

    let posWeight = 0;
    for (let s = 0; s < posSamples.length; s++) {
      const sample = posSamples[s];
      const [sL, sA, sB] = sample.lab;
      const spreadBoost = sample.spread
        ? Math.hypot(sample.spread[1], sample.spread[2]) * 0.65
        : 0;
      const radius = baseThreshold + spreadBoost;
      const inner = radius * 0.38;

      const dL = (L - sL) * lWeight;
      const dA = (a - sA) * abWeight;
      const dB = (bv - sB) * abWeight;
      const dist = Math.hypot(dL, dA, dB);

      if (dist <= inner) {
        posWeight = 1;
        break;
      } else if (dist < radius) {
        // Smooth cosine roll-off
        const t = (dist - inner) / Math.max(1e-4, radius - inner);
        const wSample = 0.5 * (1 + Math.cos(Math.PI * t));
        if (wSample > posWeight) posWeight = wSample;
      }
    }

    if (posWeight > 0 && negSamples.length > 0) {
      let negWeight = 0;
      for (let s = 0; s < negSamples.length; s++) {
        const sample = negSamples[s];
        const [sL, sA, sB] = sample.lab;
        const radius = Math.max(8, baseThreshold * 0.75);
        const inner = radius * 0.35;
        const dist = Math.hypot(
          (L - sL) * lWeight,
          (a - sA) * abWeight,
          (bv - sB) * abWeight,
        );
        if (dist <= inner) {
          negWeight = 1;
          break;
        } else if (dist < radius) {
          const t = (dist - inner) / Math.max(1e-4, radius - inner);
          const wNeg = 0.5 * (1 + Math.cos(Math.PI * t));
          if (wNeg > negWeight) negWeight = wNeg;
        }
      }
      posWeight = Math.max(0, posWeight - negWeight);
    }

    rawMask[i] = posWeight;
  }

  // Snap to real image edges via Fast Guided Filter
  const edgeAmt = options.edgeRefine ?? 40;
  const gfRadius = Math.max(2, Math.round(3 + (edgeAmt / 100) * 6));
  const gfEps = 0.0006 + (edgeAmt / 100) * 0.003;
  const refined = refineMaskWithGuidedFilter(rawMask, w, h, guide, gfRadius, gfEps);

  return floatMaskToAlphaGrid(refined, w, h);
}

/**
 * Compute Lightroom-grade Luminance Range alpha grid with smooth cosine falloff
 * and Fast Guided Filter edge snapping.
 */
export function computeLuminanceRangeAlphaGrid(
  source: HTMLImageElement | HTMLCanvasElement,
  options: {
    lumaMin: number; // 0..100
    lumaMax: number; // 0..100
    smoothness: number; // 0..100 (falloff width)
    edgeRefine?: number; // 0..100
  },
): { alphaGrid: GuidedAlphaGrid; coverage: number } {
  const guide = extractGuideImageData(source, 256);
  if (!guide) {
    return { alphaGrid: { w: 32, h: 32, data: new Array(1024).fill(0) }, coverage: 0 };
  }
  const { width: w, height: h, data: rgba } = guide;
  const n = w * h;

  const lo = Math.min(options.lumaMin, options.lumaMax);
  const hi = Math.max(options.lumaMin, options.lumaMax);
  const falloff = Math.max(2, (options.smoothness / 100) * 32);

  const rawMask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4] / 255;
    const g = rgba[i * 4 + 1] / 255;
    const b = rgba[i * 4 + 2] / 255;
    // Perceptual CIE luminance (L*)
    const [L] = rgb01ToLab(r, g, b);

    let wLo = 1;
    if (L < lo) {
      const t = clamp01((lo - L) / falloff);
      wLo = 0.5 * (1 + Math.cos(Math.PI * t));
    }
    let wHi = 1;
    if (L > hi) {
      const t = clamp01((L - hi) / falloff);
      wHi = 0.5 * (1 + Math.cos(Math.PI * t));
    }
    rawMask[i] = wLo * wHi;
  }

  const edgeAmt = options.edgeRefine ?? 35;
  const gfRadius = Math.max(2, Math.round(3 + (edgeAmt / 100) * 5));
  const gfEps = 0.0008 + (edgeAmt / 100) * 0.0035;
  const refined = refineMaskWithGuidedFilter(rawMask, w, h, guide, gfRadius, gfEps);

  return floatMaskToAlphaGrid(refined, w, h);
}
