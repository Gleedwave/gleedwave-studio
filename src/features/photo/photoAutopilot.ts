/**
 * 100% client-side Photo Autopilot analyzer (plain Canvas2D, zero AI models,
 * zero network requests).
 *
 * Downsamples the active photo to <= 256px on the long edge (< 15 ms) and
 * inspects resolution, luminance/histogram, dynamic range, and Laplacian
 * sharpness to surface gentle, natural Lightroom-style suggestions.
 */

import type { ColorAdjustments } from '../../components/photo/types';

export interface AutopilotMetrics {
  meanLuminance: number;
  stdLuminance: number;
  clippedShadowsPct: number;
  clippedHighlightsPct: number;
  laplacianVariance: number;
  centerSharpness: number;
  edgeSharpness: number;
}

export type AutopilotLightAdjustments = Pick<
  ColorAdjustments,
  'exposure' | 'contrast' | 'highlights' | 'shadows' | 'whites' | 'blacks'
>;

export type AutopilotRecommendationKind = 'light' | 'upscale2x' | 'lens-blur';

export interface AutopilotRecommendation {
  id: string;
  kind: AutopilotRecommendationKind;
  label: string;
  reason: string;
  actionLabel: string;
}

export interface AutopilotReport {
  width: number;
  height: number;
  megapixels: number;
  elapsedMs: number;
  metrics: AutopilotMetrics;
  lightAdjustments: AutopilotLightAdjustments;
  hasLightSuggestions: boolean;
  suggestUpscale2x: boolean;
  suggestLensBlur: boolean;
  recommendations: AutopilotRecommendation[];
  summary: string;
}

const MAX_ANALYSIS_EDGE = 256;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundStep(v: number, step: number): number {
  return Math.round(v / step) * step;
}

function formatSigned(v: number, suffix = ''): string {
  const sign = v > 0 ? '+' : '';
  return `${sign}${v}${suffix}`;
}

/**
 * Analyzes `sourceCanvas` in plain Canvas2D (< 15 ms) and returns actionable
 * Light Balance, 2× Upscale, and Lens Blur suggestions.
 */
export function analyzePhotoForAutopilot(
  sourceCanvas: HTMLCanvasElement,
  originalWidth?: number,
  originalHeight?: number,
): AutopilotReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const origW = Math.max(1, Math.round(originalWidth ?? sourceCanvas.width));
  const origH = Math.max(1, Math.round(originalHeight ?? sourceCanvas.height));
  const megapixels = Number(((origW * origH) / 1_000_000).toFixed(2));

  // Downsample to <= 256px on the long edge for sub-15ms analysis
  const longEdge = Math.max(sourceCanvas.width, sourceCanvas.height, 1);
  const scale = longEdge > MAX_ANALYSIS_EDGE ? MAX_ANALYSIS_EDGE / longEdge : 1;
  const w = Math.max(8, Math.round(sourceCanvas.width * scale));
  const h = Math.max(8, Math.round(sourceCanvas.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable for Autopilot analysis.');
  }
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const pixelCount = w * h;
  const lum = new Float32Array(pixelCount);
  const hist = new Uint32Array(256);

  let sumLum = 0;
  let clippedShadows = 0;
  let clippedHighlights = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4;
    const y = (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]) / 255;
    lum[i] = y;
    sumLum += y;
    if (y < 0.04) clippedShadows += 1;
    if (y > 0.96) clippedHighlights += 1;
    const bin = Math.min(255, Math.max(0, Math.round(y * 255)));
    hist[bin] += 1;
  }

  const meanLuminance = sumLum / pixelCount;
  let varSum = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    const d = lum[i] - meanLuminance;
    varSum += d * d;
  }
  const stdLuminance = Math.sqrt(varSum / pixelCount);

  // Percentiles p02 and p98 for gentle black/white point framing
  let acc = 0;
  let p02 = 0;
  let p98 = 1;
  const p02Target = pixelCount * 0.02;
  const p98Target = pixelCount * 0.98;
  for (let b = 0; b < 256; b += 1) {
    acc += hist[b];
    if (p02 === 0 && acc >= p02Target) p02 = b / 255;
    if (acc >= p98Target) {
      p98 = b / 255;
      break;
    }
  }

  const clippedShadowsPct = (clippedShadows / pixelCount) * 100;
  const clippedHighlightsPct = (clippedHighlights / pixelCount) * 100;

  // Lightweight 4-neighbor Laplacian variance (overall, center 50%x50%, outer border)
  const cx0 = Math.floor(w * 0.25);
  const cx1 = Math.ceil(w * 0.75);
  const cy0 = Math.floor(h * 0.25);
  const cy1 = Math.ceil(h * 0.75);

  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;

  let centerSum = 0;
  let centerSqSum = 0;
  let centerCount = 0;

  let edgeSum = 0;
  let edgeSqSum = 0;
  let edgeCount = 0;

  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      const idx = row + x;
      const lap =
        (4 * lum[idx] - lum[idx - 1] - lum[idx + 1] - lum[idx - w] - lum[idx + w]) * 255;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;

      if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) {
        centerSum += lap;
        centerSqSum += lap * lap;
        centerCount += 1;
      } else {
        edgeSum += lap;
        edgeSqSum += lap * lap;
        edgeCount += 1;
      }
    }
  }

  const varianceOf = (sum: number, sqSum: number, count: number) => {
    if (count <= 1) return 0;
    const mean = sum / count;
    return Math.max(0, sqSum / count - mean * mean);
  };

  const laplacianVariance = varianceOf(lapSum, lapSqSum, lapCount);
  const centerSharpness = varianceOf(centerSum, centerSqSum, centerCount);
  const edgeSharpness = varianceOf(edgeSum, edgeSqSum, edgeCount);

  // 1. Compute gentle, natural Light Balance adjustments
  let exposure = 0;
  if (meanLuminance < 0.42) {
    exposure = roundStep(clamp((0.46 - meanLuminance) * 2.2, 0.1, 0.85), 0.05);
  } else if (meanLuminance > 0.58) {
    exposure = roundStep(clamp((0.54 - meanLuminance) * 2.0, -0.75, -0.1), 0.05);
  }
  exposure = Number(exposure.toFixed(2));

  let shadows = 0;
  if (clippedShadowsPct > 6 || meanLuminance < 0.36) {
    shadows = Math.round(clamp(clippedShadowsPct * 0.9 + (0.42 - meanLuminance) * 45, 8, 32));
  } else if (clippedShadowsPct < 0.5 && meanLuminance > 0.58) {
    shadows = -Math.round(clamp((meanLuminance - 0.55) * 35, 6, 14));
  }

  let highlights = 0;
  if (clippedHighlightsPct > 4) {
    highlights = -Math.round(clamp(10 + clippedHighlightsPct * 1.4, 10, 36));
  } else if (p98 < 0.82 && meanLuminance < 0.48) {
    highlights = Math.round(clamp((0.86 - p98) * 60, 6, 16));
  }

  let contrast = 0;
  if (stdLuminance < 0.18) {
    contrast = Math.round(clamp((0.22 - stdLuminance) * 140, 6, 22));
  } else if (stdLuminance > 0.32) {
    contrast = -Math.round(clamp((stdLuminance - 0.3) * 110, 6, 14));
  }

  let whites = 0;
  if (p98 < 0.88 && clippedHighlightsPct < 1) {
    whites = Math.round(clamp((0.92 - p98) * 80, 5, 16));
  } else if (clippedHighlightsPct > 10) {
    whites = -Math.round(clamp(clippedHighlightsPct * 0.6, 5, 14));
  }

  let blacks = 0;
  if (p02 > 0.1 && clippedShadowsPct < 1) {
    blacks = -Math.round(clamp((p02 - 0.06) * 90, 5, 16));
  } else if (clippedShadowsPct > 12) {
    blacks = Math.round(clamp(clippedShadowsPct * 0.45, 5, 14));
  }

  const lightAdjustments: AutopilotLightAdjustments = {
    exposure,
    contrast,
    highlights,
    shadows,
    whites,
    blacks,
  };

  const hasLightSuggestions =
    exposure !== 0 ||
    contrast !== 0 ||
    highlights !== 0 ||
    shadows !== 0 ||
    whites !== 0 ||
    blacks !== 0;

  // 2. Resolution check
  const suggestUpscale2x = Math.max(origW, origH) < 1600 || megapixels < 2.0;

  // 3. Sharpness / busy background check for optional Lens Blur
  const suggestLensBlur =
    centerSharpness >= 180 &&
    edgeSharpness >= 120 &&
    centerSharpness >= edgeSharpness * 0.85;

  // 4. Build concise human-readable recommendations
  const recommendations: AutopilotRecommendation[] = [];

  if (hasLightSuggestions) {
    const parts: string[] = [];
    if (exposure !== 0) parts.push(`${formatSigned(exposure, ' EV')}`);
    if (shadows !== 0) parts.push(`${formatSigned(shadows)} Shadows`);
    if (highlights !== 0) parts.push(`${formatSigned(highlights)} Highlights`);
    if (contrast !== 0) parts.push(`${formatSigned(contrast)} Contrast`);
    if (parts.length < 2 && whites !== 0) parts.push(`${formatSigned(whites)} Whites`);
    if (parts.length < 2 && blacks !== 0) parts.push(`${formatSigned(blacks)} Blacks`);

    const toneLead =
      exposure > 0
        ? 'Slightly underexposed'
        : exposure < 0
          ? 'Slightly bright'
          : contrast > 0
            ? 'Low contrast'
            : highlights < 0
              ? 'Hot highlights'
              : 'Gentle tone balance';

    recommendations.push({
      id: 'light',
      kind: 'light',
      label: 'Light Balance',
      reason: `${toneLead} — ${parts.slice(0, 3).join(', ')}`,
      actionLabel: 'Apply Light Balance',
    });
  }

  if (suggestUpscale2x) {
    recommendations.push({
      id: 'upscale2x',
      kind: 'upscale2x',
      label: '2× Upscale',
      reason: `Low resolution (${origW}×${origH}) — try 2× Upscale`,
      actionLabel: 'Run 2× Upscale',
    });
  }

  if (suggestLensBlur) {
    recommendations.push({
      id: 'lens-blur',
      kind: 'lens-blur',
      label: 'Lens Blur',
      reason: 'Sharp subject & busy background — try subtle Lens Blur',
      actionLabel: 'Open Lens Blur',
    });
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsedMs = Math.max(0.1, Number((t1 - t0).toFixed(1)));

  const summary =
    recommendations.length === 0
      ? `Well-balanced (${origW}×${origH}) · ${elapsedMs}ms`
      : `${recommendations.length} suggestion${recommendations.length === 1 ? '' : 's'} · ${elapsedMs}ms`;

  return {
    width: origW,
    height: origH,
    megapixels,
    elapsedMs,
    metrics: {
      meanLuminance: Number(meanLuminance.toFixed(3)),
      stdLuminance: Number(stdLuminance.toFixed(3)),
      clippedShadowsPct: Number(clippedShadowsPct.toFixed(1)),
      clippedHighlightsPct: Number(clippedHighlightsPct.toFixed(1)),
      laplacianVariance: Math.round(laplacianVariance),
      centerSharpness: Math.round(centerSharpness),
      edgeSharpness: Math.round(edgeSharpness),
    },
    lightAdjustments,
    hasLightSuggestions,
    suggestUpscale2x,
    suggestLensBlur,
    recommendations,
    summary,
  };
}
