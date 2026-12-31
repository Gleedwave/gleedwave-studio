/**
 * Modular client-side rendering pipeline for /photo.
 *
 * Architecture:
 * - ColorGradingProcessor: Defaults to WebGL2 fragment shader renderer (webglAdjustments.ts)
 *   with automatic Canvas2D fallback when WebGL2 is unavailable.
 * - PixelMaskProcessor: Swappable mask compositing interface (ready for brush/AI pixel masks).
 * - useProcessedLayerImage: React hook returning a non-destructive CanvasImageSource for
 *   react-konva <Image /> (never mutates the original source image).
 */

import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ADJUSTMENTS,
  hasActiveLocalMasks,
  isNeutralAdjustments,
  type ActiveLutState,
  type ColorAdjustments,
  type LayerMaskData,
  type PhotoLocalMask,
  type SkinSmoothConfig,
  type SkyForegroundMatch,
  type SkyLayerConfig,
} from './types';
import { applyColorGradingToImageData, applyLocalMasksToImageData } from './colorEngine';
import { applySkinSmoothing } from './retouchEngine';
import {
  DEFAULT_INTERACTIVE_PREVIEW_MAX_EDGE,
  applyCubeLutToImageData,
  computeCappedDimensions,
  webgl2AdjustmentRenderer,
  type ProcessGradeOptions,
} from './webglAdjustments';

export interface ColorGradingProcessor {
  readonly id: string;
  readonly backend: 'canvas2d' | 'webgl2';
  isSupported(): boolean;
  process(
    source: HTMLImageElement | HTMLCanvasElement,
    adjustments: ColorAdjustments,
    targetCanvas?: HTMLCanvasElement,
    activeLut?: ActiveLutState | null,
    localMasks?: PhotoLocalMask[],
    options?: ProcessGradeOptions,
  ): HTMLCanvasElement;
  dispose?(): void;
}

export interface PixelMaskProcessor {
  readonly id: string;
  readonly backend: 'canvas2d' | 'webgl2';
  applyMask(
    source: HTMLImageElement | HTMLCanvasElement,
    mask: LayerMaskData,
    maskSource: HTMLImageElement | HTMLCanvasElement | null,
    targetCanvas?: HTMLCanvasElement,
  ): HTMLCanvasElement;
  dispose?(): void;
}

function getSourceSize(src: HTMLImageElement | HTMLCanvasElement): { width: number; height: number } {
  if (src instanceof HTMLImageElement) {
    return {
      width: Math.max(1, src.naturalWidth || src.width),
      height: Math.max(1, src.naturalHeight || src.height),
    };
  }
  return {
    width: Math.max(1, src.width),
    height: Math.max(1, src.height),
  };
}

/**
 * Fallback 100% client-side Canvas2D color grading processor (used if WebGL2 is unavailable).
 */
export class Canvas2DColorGradingProcessor implements ColorGradingProcessor {
  readonly id = 'canvas2d-default';
  readonly backend = 'canvas2d' as const;

  isSupported(): boolean {
    return typeof document !== 'undefined';
  }

  process(
    source: HTMLImageElement | HTMLCanvasElement,
    adjustments: ColorAdjustments,
    targetCanvas?: HTMLCanvasElement,
    activeLut?: ActiveLutState | null,
    localMasks?: PhotoLocalMask[],
    options?: ProcessGradeOptions,
  ): HTMLCanvasElement {
    const raw = getSourceSize(source);
    const maxEdge = options?.maxEdge ?? webgl2AdjustmentRenderer.getSafePreviewMaxEdge();
    const { width, height } = computeCappedDimensions(raw.width, raw.height, maxEdge);
    const out = targetCanvas ?? document.createElement('canvas');
    if (out.width !== width) out.width = width;
    if (out.height !== height) out.height = height;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    if (!ctx) return out;

    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = adjustments.blur > 0 ? `blur(${adjustments.blur.toFixed(1)}px)` : 'none';
    ctx.drawImage(source, 0, 0, width, height);
    ctx.filter = 'none';

    const nonBlurAdjustments: ColorAdjustments = { ...adjustments, blur: 0 };
    const hasAdj = !isNeutralAdjustments(nonBlurAdjustments);
    const hasLut = Boolean(activeLut?.cubeLut && activeLut.intensity > 0);
    const hasMasks = hasActiveLocalMasks(localMasks);
    if (hasAdj || hasLut || hasMasks) {
      try {
        const imgData = ctx.getImageData(0, 0, width, height);
        if (hasAdj) {
          applyColorGradingToImageData(imgData, nonBlurAdjustments);
        }
        if (hasMasks) {
          applyLocalMasksToImageData(imgData, localMasks);
        }
        if (hasLut && activeLut?.cubeLut) {
          applyCubeLutToImageData(
            imgData,
            activeLut.cubeLut,
            Math.max(0, Math.min(1, activeLut.intensity / 100)),
          );
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {
        // Cross-origin tainted or OOM canvas fallback: leave drawn source intact
      }
    }
    return out;
  }
}

/**
 * Pro Canvas2D alpha pixel mask processor with:
 *  - Soft 8-bit alpha preservation
 *  - Edge Shift (-20..+20 choke/expand)
 *  - Smooth (0..20 edge smoothing with S-curve recovery)
 *  - Feather (0..50 px Gaussian blur)
 *  - Fade Edge (0..100 horizon feathering for Sky Replace)
 *  - Decontaminate Fringe (0..100 color-bleed removal around hair/fur edges)
 */
export class Canvas2DPixelMaskProcessor implements PixelMaskProcessor {
  readonly id = 'canvas2d-mask-pro';
  readonly backend = 'canvas2d' as const;

  applyMask(
    source: HTMLImageElement | HTMLCanvasElement,
    mask: LayerMaskData,
    maskSource: HTMLImageElement | HTMLCanvasElement | null,
    targetCanvas?: HTMLCanvasElement,
  ): HTMLCanvasElement {
    const { width, height } = getSourceSize(source);
    const out = targetCanvas ?? document.createElement('canvas');
    if (out.width !== width) out.width = width;
    if (out.height !== height) out.height = height;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    if (!ctx) return out;

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    if (!mask.enabled || !maskSource) {
      return out;
    }

    const feather = Math.max(0, mask.feather ?? 0);
    const edgeShift = Math.max(-20, Math.min(20, mask.edgeShift ?? 0));
    const smooth = Math.max(0, Math.min(20, mask.smooth ?? 0));
    const decontaminate = Math.max(0, Math.min(100, mask.decontaminate ?? 0));
    const fadeEdge = Math.max(0, Math.min(100, mask.fadeEdge ?? 0));

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!mctx) return out;

    // Combine smooth + edgeShift blur radius + feather blur
    const preBlur = smooth * 0.45 + Math.abs(edgeShift) * 0.42 + feather + fadeEdge * 0.14;
    if (preBlur > 0.05) {
      mctx.filter = `blur(${preBlur.toFixed(2)}px)`;
    }
    mctx.drawImage(maskSource, 0, 0, width, height);
    mctx.filter = 'none';

    const needsPixelMaskPass =
      Math.abs(edgeShift) > 0.01 ||
      smooth > 0.01 ||
      decontaminate > 0.01 ||
      fadeEdge > 0.01;

    if (!needsPixelMaskPass) {
      ctx.save();
      ctx.globalCompositeOperation = mask.inverted ? 'destination-out' : 'destination-in';
      ctx.drawImage(maskCanvas, 0, 0, width, height);
      ctx.restore();
      return out;
    }

    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      const maskData = mctx.getImageData(0, 0, width, height);
      const px = imgData.data;
      const mp = maskData.data;
      const totalPixels = width * height;

      // 1. Compute refined 8-bit soft alpha matte
      const alphaBuf = new Uint8ClampedArray(totalPixels);
      const shiftBias = (edgeShift / 20) * 0.38; // positive expands, negative shrinks
      const contrastGain = 1 + (smooth / 20) * 1.1 + (Math.abs(edgeShift) / 20) * 0.85;
      const fadeSoftness = 1 - (fadeEdge / 100) * 0.45;

      for (let p = 0; p < totalPixels; p += 1) {
        let a = mp[p * 4 + 3] / 255;
        if (mask.inverted) a = 1 - a;

        // Apply Edge Shift + Smooth contrast curve while keeping continuous 8-bit softness
        a = (a - 0.5 + shiftBias) * (contrastGain * fadeSoftness) + 0.5;
        a = a < 0 ? 0 : a > 1 ? 1 : a;

        // Subtle smoothstep when smooth > 0
        if (smooth > 0) {
          const st = a * a * (3 - 2 * a);
          const mix = Math.min(0.65, smooth / 24);
          a = a * (1 - mix) + st * mix;
        }

        alphaBuf[p] = Math.round(a * 255);
      }

      // 2. Fringe / Color-Bleed Decontamination around semi-transparent hair/fur edges
      if (decontaminate > 0.5) {
        const strength = decontaminate / 100;
        const radius = Math.max(2, Math.min(8, Math.round(2 + strength * 5)));
        // Copy clean opaque RGB so edge pixels sample inward foreground color, not background bleed
        const srcRgb = new Uint8ClampedArray(px);

        for (let y = 0; y < height; y += 1) {
          const row = y * width;
          for (let x = 0; x < width; x += 1) {
            const p = row + x;
            const a = alphaBuf[p];
            // Only decontaminate the semi-transparent fringe band (hair, fur, anti-aliased edges)
            if (a <= 4 || a >= 246) continue;

            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let wSum = 0;

            // Sample 8 radial spokes at radius & half-radius for clean interior foreground color
            const step = Math.max(1, Math.floor(radius / 2));
            for (let dy = -radius; dy <= radius; dy += step) {
              const ny = y + dy;
              if (ny < 0 || ny >= height) continue;
              const nRow = ny * width;
              for (let dx = -radius; dx <= radius; dx += step) {
                const nx = x + dx;
                if (nx < 0 || nx >= width) continue;
                const np = nRow + nx;
                const na = alphaBuf[np];
                if (na > a + 24 && na >= 190) {
                  const weight = (na / 255) * (na / 255);
                  const ni = np * 4;
                  sumR += srcRgb[ni] * weight;
                  sumG += srcRgb[ni + 1] * weight;
                  sumB += srcRgb[ni + 2] * weight;
                  wSum += weight;
                }
              }
            }

            if (wSum > 0.001) {
              const fgR = sumR / wSum;
              const fgG = sumG / wSum;
              const fgB = sumB / wSum;
              const edgeFactor = (1 - a / 255) * strength * 0.92;
              const i = p * 4;
              px[i] = Math.round(px[i] * (1 - edgeFactor) + fgR * edgeFactor);
              px[i + 1] = Math.round(px[i + 1] * (1 - edgeFactor) + fgG * edgeFactor);
              px[i + 2] = Math.round(px[i + 2] * (1 - edgeFactor) + fgB * edgeFactor);
            }
          }
        }
      }

      // 3. Apply refined 8-bit soft alpha to output RGBA
      for (let p = 0; p < totalPixels; p += 1) {
        const i = p * 4 + 3;
        px[i] = Math.round((px[i] * alphaBuf[p]) / 255);
      }

      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Fallback to composite operation if canvas cannot read pixels
      ctx.save();
      ctx.globalCompositeOperation = mask.inverted ? 'destination-out' : 'destination-in';
      ctx.drawImage(maskCanvas, 0, 0, width, height);
      ctx.restore();
    }

    return out;
  }
}

/**
 * Renders a Sky Replace layer with Sky Scale, Horizontal Flip, Horizon Position,
 * Sky Brightness/Temperature, and optional Water / Glass Reflection below the horizon.
 */
function renderSkyLayerSurface(
  source: HTMLImageElement | HTMLCanvasElement,
  skyConfig: SkyLayerConfig,
  outW: number,
  outH: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, outW);
  canvas.height = Math.max(1, outH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  const scale = Math.max(1, (skyConfig.skyScale || 100) / 100);
  const drawW = outW * scale;
  const drawH = outH * scale;
  const dx = (outW - drawW) / 2;
  const dy = (outH - drawH) / 2 + ((skyConfig.horizonPosition || 0) / 100) * outH * 0.6;

  ctx.save();
  if (skyConfig.flipHorizontal) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, dx, dy, drawW, drawH);
  ctx.restore();

  // Apply Sky Brightness & Temperature non-destructively
  const brightness = skyConfig.brightness || 0;
  const temperature = skyConfig.temperature || 0;
  if (Math.abs(brightness) > 0.5 || Math.abs(temperature) > 0.5) {
    try {
      const imgData = ctx.getImageData(0, 0, outW, outH);
      const d = imgData.data;
      const bMul = 1 + brightness / 120;
      const rShift = temperature * 0.65;
      const gShift = temperature * 0.14;
      const bShift = -temperature * 0.65;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] * bMul + rShift;
        const g = d[i + 1] * bMul + gShift;
        const b = d[i + 2] * bMul + bShift;
        d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
        d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Ignore if tainted
    }
  }

  return canvas;
}

/**
 * Composites subtle Water / Glass Reflection (vertically flipped sky) onto the
 * lower portion of the masked sky layer below the detected horizon line.
 */
function compositeSkyWaterReflection(
  maskedSky: HTMLCanvasElement,
  unmaskedSky: HTMLCanvasElement,
  skyConfig: SkyLayerConfig,
): HTMLCanvasElement {
  if (!skyConfig.waterReflection) return maskedSky;
  const w = maskedSky.width;
  const h = maskedSky.height;
  const horizonPx = Math.max(
    Math.round(h * 0.25),
    Math.min(Math.round(h * 0.9), Math.round((skyConfig.horizonY + (skyConfig.horizonPosition || 0) / 200) * h)),
  );
  const reflH = h - horizonPx;
  if (reflH < 12) return maskedSky;

  const reflCanvas = document.createElement('canvas');
  reflCanvas.width = w;
  reflCanvas.height = h;
  const rctx = reflCanvas.getContext('2d');
  if (!rctx) return maskedSky;

  rctx.save();
  rctx.beginPath();
  rctx.rect(0, horizonPx, w, reflH);
  rctx.clip();
  rctx.translate(0, horizonPx * 2);
  rctx.scale(1, -1);
  rctx.filter = 'blur(2.5px)';
  rctx.drawImage(unmaskedSky, 0, 0, w, h);
  rctx.filter = 'none';
  rctx.restore();

  // Fade reflection gently downward from horizon
  rctx.save();
  rctx.globalCompositeOperation = 'destination-in';
  const grad = rctx.createLinearGradient(0, horizonPx, 0, h);
  const baseOpacity = Math.max(0.08, Math.min(0.65, ((skyConfig.reflectionOpacity ?? 38) / 100) * 0.55));
  grad.addColorStop(0, `rgba(255,255,255,${baseOpacity.toFixed(3)})`);
  grad.addColorStop(0.55, `rgba(255,255,255,${(baseOpacity * 0.65).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(255,255,255,0.02)');
  rctx.fillStyle = grad;
  rctx.fillRect(0, horizonPx, w, reflH);
  rctx.restore();

  const ctx = maskedSky.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(reflCanvas, 0, 0);
    ctx.restore();
  }
  return maskedSky;
}

/**
 * Non-destructive Foreground Match relighting & atmospheric haze pass so
 * foreground pixels naturally adopt the dominant hue and luminance of the chosen sky.
 */
function applySkyForegroundMatch(
  source: HTMLImageElement | HTMLCanvasElement,
  match: SkyForegroundMatch,
): HTMLCanvasElement {
  const { width, height } = getSourceSize(source);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  ctx.drawImage(source, 0, 0, width, height);
  if (!match.enabled || (match.lighting <= 0 && match.color <= 0)) {
    return out;
  }

  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const d = imgData.data;
    const [sr, sg, sb] = match.dominantRgb;
    const lightAmt = Math.max(0, Math.min(1, match.lighting / 100));
    const colorAmt = Math.max(0, Math.min(1, match.color / 100));

    // Luminance shift toward sky luminance (night sky darkens foreground; golden/bright lifts warmth)
    const lumaDelta = (match.luminance - 0.52) * 0.68 * lightAmt;
    const lumaMul = Math.max(0.58, Math.min(1.32, 1 + lumaDelta));
    const hazeBase = colorAmt * 0.16;
    const tintBase = colorAmt * 0.28;
    const horizonPx = Math.max(1, match.horizonY * height);

    for (let y = 0; y < height; y += 1) {
      // Stronger atmospheric scatter near the horizon, subtler at bottom foreground
      const distFromHorizon = Math.abs(y - horizonPx) / height;
      const horizonFactor = Math.max(0.25, 1 - distFromHorizon * 1.45);
      const haze = hazeBase * horizonFactor;
      const tint = tintBase * (0.65 + 0.35 * horizonFactor);

      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        const i = rowOffset + x * 4;
        if (d[i + 3] === 0) continue;

        let r = d[i] * lumaMul;
        let g = d[i + 1] * lumaMul;
        let b = d[i + 2] * lumaMul;

        // Soft color-cast blend toward sky dominant hue (preserving local contrast)
        const pixLuma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const skyRefR = sr * (0.45 + 0.75 * pixLuma);
        const skyRefG = sg * (0.45 + 0.75 * pixLuma);
        const skyRefB = sb * (0.45 + 0.75 * pixLuma);

        r = r * (1 - tint) + skyRefR * tint;
        g = g * (1 - tint) + skyRefG * tint;
        b = b * (1 - tint) + skyRefB * tint;

        // Subtle atmospheric horizon haze
        r = r * (1 - haze) + sr * haze;
        g = g * (1 - haze) + sg * haze;
        b = b * (1 - haze) + sb * haze;

        d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
        d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Tainted canvas guard
  }
  return out;
}

// ============================================================
// Pluggable Processor Registry (WebGL2 primary + Canvas2D fallback)
// ============================================================

const canvas2dFallbackProcessor = new Canvas2DColorGradingProcessor();
let activeColorProcessor: ColorGradingProcessor | null = null;
let activeMaskProcessor: PixelMaskProcessor = new Canvas2DPixelMaskProcessor();

export function registerColorGradingProcessor(processor: ColorGradingProcessor): void {
  if (processor.isSupported()) {
    activeColorProcessor = processor;
  }
}

export function getColorGradingProcessor(): ColorGradingProcessor {
  if (!activeColorProcessor || !activeColorProcessor.isSupported()) {
    activeColorProcessor = webgl2AdjustmentRenderer.isSupported()
      ? webgl2AdjustmentRenderer
      : canvas2dFallbackProcessor;
  }
  return activeColorProcessor;
}

export function registerPixelMaskProcessor(processor: PixelMaskProcessor): void {
  activeMaskProcessor = processor;
}

export function getPixelMaskProcessor(): PixelMaskProcessor {
  return activeMaskProcessor;
}

export function mergeAdjustments(
  globalAdj: ColorAdjustments,
  layerAdj?: Partial<ColorAdjustments>,
): ColorAdjustments {
  if (!layerAdj) return { ...DEFAULT_ADJUSTMENTS, ...globalAdj };
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const g = { ...DEFAULT_ADJUSTMENTS, ...globalAdj };
  return {
    ...g,
    profile: layerAdj.profile ?? g.profile,
    whiteBalance: layerAdj.whiteBalance ?? g.whiteBalance,
    exposure: clamp(g.exposure + (layerAdj.exposure ?? 0), -100, 100),
    contrast: clamp(g.contrast + (layerAdj.contrast ?? 0), -100, 100),
    highlights: clamp(g.highlights + (layerAdj.highlights ?? 0), -100, 100),
    shadows: clamp(g.shadows + (layerAdj.shadows ?? 0), -100, 100),
    whites: clamp(g.whites + (layerAdj.whites ?? 0), -100, 100),
    blacks: clamp(g.blacks + (layerAdj.blacks ?? 0), -100, 100),
    temperature: clamp(g.temperature + (layerAdj.temperature ?? 0), -100, 100),
    tint: clamp(g.tint + (layerAdj.tint ?? 0), -100, 100),
    vibrance: clamp(g.vibrance + (layerAdj.vibrance ?? 0), -100, 100),
    saturation: clamp(g.saturation + (layerAdj.saturation ?? 0), -100, 100),
    texture: clamp((g.texture ?? 0) + (layerAdj.texture ?? 0), -100, 100),
    clarity: clamp(g.clarity + (layerAdj.clarity ?? 0), -100, 100),
    sharpen: clamp((g.sharpen ?? 0) + (layerAdj.sharpen ?? 0), 0, 100),
    sharpenRadius: clamp(layerAdj.sharpenRadius ?? g.sharpenRadius ?? 1.5, 0.5, 5),
    sharpenDetail: clamp(layerAdj.sharpenDetail ?? g.sharpenDetail ?? 25, 0, 100),
    sharpenMasking: clamp(layerAdj.sharpenMasking ?? g.sharpenMasking ?? 0, 0, 100),
    noiseReduction: clamp((g.noiseReduction ?? 0) + (layerAdj.noiseReduction ?? 0), 0, 100),
    colorNoiseReduction: clamp(
      (g.colorNoiseReduction ?? 0) + (layerAdj.colorNoiseReduction ?? 0),
      0,
      100,
    ),
    dehaze: clamp((g.dehaze ?? 0) + (layerAdj.dehaze ?? 0), -100, 100),
    levelsBlack: clamp(layerAdj.levelsBlack ?? g.levelsBlack ?? 0, 0, 240),
    levelsMid: clamp(layerAdj.levelsMid ?? g.levelsMid ?? 1, 0.2, 3),
    levelsWhite: clamp(layerAdj.levelsWhite ?? g.levelsWhite ?? 255, 15, 255),
    toneCurve: layerAdj.toneCurve ?? g.toneCurve,
    hsl: layerAdj.hsl ?? g.hsl,
    colorGrading: layerAdj.colorGrading ?? g.colorGrading,
    pointColor: layerAdj.pointColor ?? g.pointColor,
    blur: clamp(g.blur + (layerAdj.blur ?? 0), 0, 20),
    motionBlur: clamp((g.motionBlur ?? 0) + (layerAdj.motionBlur ?? 0), 0, 40),
    glow: clamp((g.glow ?? 0) + (layerAdj.glow ?? 0), 0, 100),
    duotone: clamp((g.duotone ?? 0) + (layerAdj.duotone ?? 0), 0, 100),
    duotoneDark: layerAdj.duotoneDark ?? g.duotoneDark ?? '#0f172a',
    duotoneLight: layerAdj.duotoneLight ?? g.duotoneLight ?? '#38bdf8',
    sepia: clamp((g.sepia ?? 0) + (layerAdj.sepia ?? 0), 0, 100),
    halftone: clamp((g.halftone ?? 0) + (layerAdj.halftone ?? 0), 0, 100),
    pixelate: clamp((g.pixelate ?? 0) + (layerAdj.pixelate ?? 0), 0, 100),
    invert: clamp((g.invert ?? 0) + (layerAdj.invert ?? 0), 0, 100),
    grayscale: clamp((g.grayscale ?? 0) + (layerAdj.grayscale ?? 0), 0, 100),
    chromaticAberration: clamp(
      (g.chromaticAberration ?? 0) + (layerAdj.chromaticAberration ?? 0),
      0,
      100,
    ),
    perspectiveV: clamp((g.perspectiveV ?? 0) + (layerAdj.perspectiveV ?? 0), -100, 100),
    perspectiveH: clamp((g.perspectiveH ?? 0) + (layerAdj.perspectiveH ?? 0), -100, 100),
    lensDistortion: clamp((g.lensDistortion ?? 0) + (layerAdj.lensDistortion ?? 0), -100, 100),
    defringe: clamp((g.defringe ?? 0) + (layerAdj.defringe ?? 0), 0, 100),
    vignette: clamp(g.vignette + (layerAdj.vignette ?? 0), -100, 100),
    vignetteMidpoint: clamp(layerAdj.vignetteMidpoint ?? g.vignetteMidpoint ?? 50, 0, 100),
    vignetteRoundness: clamp(layerAdj.vignetteRoundness ?? g.vignetteRoundness ?? 0, -100, 100),
    vignetteFeather: clamp(layerAdj.vignetteFeather ?? g.vignetteFeather ?? 50, 0, 100),
    grain: clamp(g.grain + (layerAdj.grain ?? 0), 0, 100),
    grainSize: clamp(layerAdj.grainSize ?? g.grainSize ?? 25, 0, 100),
    grainRoughness: clamp(layerAdj.grainRoughness ?? g.grainRoughness ?? 50, 0, 100),
    fade: clamp(g.fade + (layerAdj.fade ?? 0), 0, 100),
  };
}

// Lightweight in-memory image loader cache
const loadedImageCache = new Map<string, HTMLImageElement>();

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  const cached = loadedImageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      loadedImageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

// Cached GPU-safe interactive preview proxies (max Math.min(2560, gl.MAX_TEXTURE_SIZE) on long edge)
// Keyed by HTMLImageElement so original full-res sourceFile/src stays untouched for Export.
const interactivePreviewProxyCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

export function getOrCreateInteractivePreviewSource(
  img: HTMLImageElement,
): HTMLImageElement | HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (natW <= 0 || natH <= 0) return img;

  const maxEdge = webgl2AdjustmentRenderer.getSafePreviewMaxEdge(
    DEFAULT_INTERACTIVE_PREVIEW_MAX_EDGE,
  );
  const { width, height, scaled } = computeCappedDimensions(natW, natH, maxEdge);
  if (!scaled) return img;

  const cached = interactivePreviewProxyCache.get(img);
  if (cached && cached.width === width && cached.height === height) {
    return cached;
  }

  try {
    const proxy = document.createElement('canvas');
    proxy.width = width;
    proxy.height = height;
    const ctx = proxy.getContext('2d');
    if (!ctx) return img;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    interactivePreviewProxyCache.set(img, proxy);
    return proxy;
  } catch {
    return img;
  }
}

/**
 * Loads an image layer's source and runs it non-destructively through the active
 * WebGL2 ColorGradingProcessor (with .cube LUT + Local Masks support) and PixelMaskProcessor.
 * Passing bypassAdjustments=true instantly returns the ungraded source for Before/After comparison.
 */
export function useProcessedLayerImage(
  src: string,
  globalAdjustments: ColorAdjustments,
  layerAdjustments?: Partial<ColorAdjustments>,
  mask?: LayerMaskData | null,
  activeLut?: ActiveLutState | null,
  bypassAdjustments = false,
  localMasks?: PhotoLocalMask[],
  skyConfig?: SkyLayerConfig | null,
  skyForegroundMatch?: SkyForegroundMatch | null,
  skinSmooth?: SkinSmoothConfig | null,
): HTMLImageElement | HTMLCanvasElement | null {
  const [baseImage, setBaseImage] = useState<HTMLImageElement | null>(() => {
    const cached = loadedImageCache.get(src);
    return cached && cached.complete && cached.naturalWidth > 0 ? cached : null;
  });
  const [maskImage, setMaskImage] = useState<HTMLImageElement | null>(null);
  const [surface, setSurface] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const gradeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const skinCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    const cached = loadedImageCache.get(src);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      setBaseImage(cached);
      return;
    }
    loadHtmlImage(src)
      .then((img) => {
        if (active) setBaseImage(img);
      })
      .catch(() => {
        if (active) setBaseImage(null);
      });
    return () => {
      active = false;
    };
  }, [src]);

  const maskDataUrl = mask?.enabled ? mask.maskDataUrl : null;
  useEffect(() => {
    if (!maskDataUrl) {
      setMaskImage(null);
      return;
    }
    let active = true;
    loadHtmlImage(maskDataUrl)
      .then((img) => {
        if (active) setMaskImage(img);
      })
      .catch(() => {
        if (active) setMaskImage(null);
      });
    return () => {
      active = false;
    };
  }, [maskDataUrl]);

  const effectiveAdj = mergeAdjustments(
    globalAdjustments ?? DEFAULT_ADJUSTMENTS,
    layerAdjustments,
  );
  const adjKey = JSON.stringify(effectiveAdj);
  const lutKey = activeLut
    ? `${activeLut.id}:${activeLut.intensity}:${activeLut.cubeLut?.size ?? 0}:${activeLut.cubeLut?.table.length ?? 0}`
    : 'none';
  const maskKey = mask
    ? `${mask.enabled}:${mask.inverted}:${mask.feather}:${mask.edgeShift ?? 0}:${mask.smooth ?? 0}:${mask.decontaminate ?? 0}:${mask.fadeEdge ?? 0}:${mask.maskDataUrl ?? ''}`
    : 'none';
  const localMasksKey = localMasks && localMasks.length > 0 ? JSON.stringify(localMasks) : 'none';
  const skyKey = skyConfig ? JSON.stringify(skyConfig) : 'none';
  const fgMatchKey = skyForegroundMatch ? JSON.stringify(skyForegroundMatch) : 'none';
  const skinKey = skinSmooth?.enabled ? JSON.stringify(skinSmooth) : 'none';

  useEffect(() => {
    if (!baseImage) {
      setSurface(null);
      return;
    }

    const previewSource = getOrCreateInteractivePreviewSource(baseImage);
    const maxPreviewEdge = webgl2AdjustmentRenderer.getSafePreviewMaxEdge(
      DEFAULT_INTERACTIVE_PREVIEW_MAX_EDGE,
    );

    const hasLut = Boolean(activeLut?.cubeLut && activeLut.intensity > 0);
    const hasLocal = hasActiveLocalMasks(localMasks);
    const needsSkinSmooth = Boolean(
      !bypassAdjustments &&
        skinSmooth?.enabled &&
        skinSmooth.amount > 0 &&
        (!skinSmooth.brushMode || (skinSmooth.brushStrokes?.length ?? 0) > 0),
    );
    const needsGrading =
      !bypassAdjustments && (!isNeutralAdjustments(effectiveAdj) || hasLut || hasLocal);
    const needsMask = Boolean(mask?.enabled && maskImage);
    const needsSky = Boolean(skyConfig);
    const needsFgMatch = Boolean(
      !bypassAdjustments &&
        skyForegroundMatch?.enabled &&
        (skyForegroundMatch.lighting > 0 || skyForegroundMatch.color > 0),
    );

    if (!needsSkinSmooth && !needsGrading && !needsMask && !needsSky && !needsFgMatch) {
      setSurface(previewSource);
      return;
    }

    let rafId = 0;
    rafId = window.requestAnimationFrame(() => {
      try {
        let current: HTMLImageElement | HTMLCanvasElement = previewSource;
        let unmaskedSkySurface: HTMLCanvasElement | null = null;

        if (needsSky && skyConfig) {
          const rawW = mask?.width || baseImage.naturalWidth || baseImage.width || 1080;
          const rawH = mask?.height || baseImage.naturalHeight || baseImage.height || 1080;
          const cappedSky = computeCappedDimensions(rawW, rawH, maxPreviewEdge);
          unmaskedSkySurface = renderSkyLayerSurface(
            previewSource,
            skyConfig,
            cappedSky.width,
            cappedSky.height,
          );
          current = unmaskedSkySurface;
        }

        if (needsSkinSmooth && skinSmooth) {
          if (!skinCanvasRef.current) {
            skinCanvasRef.current = document.createElement('canvas');
          }
          current = applySkinSmoothing(current, skinSmooth, skinCanvasRef.current);
        }

        if (needsGrading) {
          if (!gradeCanvasRef.current) {
            gradeCanvasRef.current = document.createElement('canvas');
          }
          const processor = getColorGradingProcessor();
          current = processor.process(
            current,
            effectiveAdj,
            gradeCanvasRef.current,
            activeLut,
            localMasks,
            { maxEdge: maxPreviewEdge },
          );
        }

        if (needsFgMatch && skyForegroundMatch) {
          current = applySkyForegroundMatch(current, skyForegroundMatch);
        }

        if (needsMask && mask) {
          if (!maskCanvasRef.current) {
            maskCanvasRef.current = document.createElement('canvas');
          }
          current = activeMaskProcessor.applyMask(
            current,
            mask,
            maskImage,
            maskCanvasRef.current,
          );
        }

        if (
          needsSky &&
          skyConfig?.waterReflection &&
          unmaskedSkySurface &&
          current instanceof HTMLCanvasElement
        ) {
          current = compositeSkyWaterReflection(current, unmaskedSkySurface, skyConfig);
        }

        const displayCanvas = document.createElement('canvas');
        const rawW = current instanceof HTMLImageElement ? current.naturalWidth : current.width;
        const rawH = current instanceof HTMLImageElement ? current.naturalHeight : current.height;
        if (rawW <= 0 || rawH <= 0) {
          setSurface(previewSource);
          return;
        }
        const cappedOut = computeCappedDimensions(rawW, rawH, maxPreviewEdge);
        displayCanvas.width = cappedOut.width;
        displayCanvas.height = cappedOut.height;
        const dctx = displayCanvas.getContext('2d');
        if (!dctx) {
          setSurface(previewSource);
          return;
        }
        dctx.imageSmoothingEnabled = true;
        dctx.imageSmoothingQuality = 'high';
        dctx.drawImage(current, 0, 0, cappedOut.width, cappedOut.height);
        setSurface(displayCanvas);
      } catch {
        // Never allow the center canvas to turn black if WebGL2/Canvas2D pipeline throws
        setSurface(previewSource);
      }
    });

    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseImage, maskImage, adjKey, lutKey, maskKey, localMasksKey, skyKey, fgMatchKey, skinKey, bypassAdjustments]);

  return surface;
}
