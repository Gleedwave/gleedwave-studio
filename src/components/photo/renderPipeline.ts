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
} from './types';
import { applyColorGradingToImageData, applyLocalMasksToImageData } from './colorEngine';
import { applyCubeLutToImageData, webgl2AdjustmentRenderer } from './webglAdjustments';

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
  ): HTMLCanvasElement {
    const { width, height } = getSourceSize(source);
    const out = targetCanvas ?? document.createElement('canvas');
    if (out.width !== width) out.width = width;
    if (out.height !== height) out.height = height;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    if (!ctx) return out;

    ctx.clearRect(0, 0, width, height);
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
        // Cross-origin tainted canvas fallback: leave drawn source intact
      }
    }
    return out;
  }
}

/**
 * Default Canvas2D alpha pixel mask processor.
 */
export class Canvas2DPixelMaskProcessor implements PixelMaskProcessor {
  readonly id = 'canvas2d-mask-default';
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
    const ctx = out.getContext('2d');
    if (!ctx) return out;

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    if (!mask.enabled || !maskSource) {
      return out;
    }

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const mctx = maskCanvas.getContext('2d');
    if (!mctx) return out;

    if (mask.feather > 0) {
      mctx.filter = `blur(${mask.feather.toFixed(1)}px)`;
    }
    mctx.drawImage(maskSource, 0, 0, width, height);
    mctx.filter = 'none';

    ctx.save();
    ctx.globalCompositeOperation = mask.inverted ? 'destination-out' : 'destination-in';
    ctx.drawImage(maskCanvas, 0, 0, width, height);
    ctx.restore();

    return out;
  }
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
  if (!activeColorProcessor) {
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
): HTMLImageElement | HTMLCanvasElement | null {
  const [baseImage, setBaseImage] = useState<HTMLImageElement | null>(() => {
    const cached = loadedImageCache.get(src);
    return cached && cached.complete && cached.naturalWidth > 0 ? cached : null;
  });
  const [maskImage, setMaskImage] = useState<HTMLImageElement | null>(null);
  const [surface, setSurface] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const gradeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);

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
    ? `${mask.enabled}:${mask.inverted}:${mask.feather}:${mask.maskDataUrl ?? ''}`
    : 'none';
  const localMasksKey = localMasks && localMasks.length > 0 ? JSON.stringify(localMasks) : 'none';

  useEffect(() => {
    if (!baseImage) {
      setSurface(null);
      return;
    }

    const hasLut = Boolean(activeLut?.cubeLut && activeLut.intensity > 0);
    const hasLocal = hasActiveLocalMasks(localMasks);
    const needsGrading =
      !bypassAdjustments && (!isNeutralAdjustments(effectiveAdj) || hasLut || hasLocal);
    const needsMask = Boolean(mask?.enabled && maskImage);

    if (!needsGrading && !needsMask) {
      setSurface(baseImage);
      return;
    }

    let rafId = 0;
    rafId = window.requestAnimationFrame(() => {
      let current: HTMLImageElement | HTMLCanvasElement = baseImage;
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
        );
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
      const displayCanvas = document.createElement('canvas');
      const w = current instanceof HTMLImageElement ? current.naturalWidth : current.width;
      const h = current instanceof HTMLImageElement ? current.naturalHeight : current.height;
      displayCanvas.width = Math.max(1, w);
      displayCanvas.height = Math.max(1, h);
      const dctx = displayCanvas.getContext('2d');
      if (dctx) dctx.drawImage(current, 0, 0);
      setSurface(displayCanvas);
    });

    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseImage, maskImage, adjKey, lutKey, maskKey, localMasksKey, bypassAdjustments]);

  return surface;
}
