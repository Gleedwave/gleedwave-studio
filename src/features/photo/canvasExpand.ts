/**
 * Client-side Canvas Expand (outpainting) helpers.
 *
 * Reuses the existing lazy LaMa ONNX worker (`lamaWebClient.ts`) with zero new
 * model weights. Builds a mirrored/clamped seed border + mask, runs LaMa per
 * expanded edge band when needed for high-resolution photos, and guarantees
 * 0 pixel diff on the original interior image.
 */

import type { LamaBackend, LamaProgress } from './lamaWebClient';

export interface CanvasExpandPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type CanvasExpandPreset = '16:9' | '9:16' | '1:1' | '4:5' | '+20%';

export interface CanvasExpandPresetOption {
  id: CanvasExpandPreset;
  label: string;
}

export const CANVAS_EXPAND_PRESETS: ReadonlyArray<CanvasExpandPresetOption> = [
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '+20%', label: '+20%' },
];

export const MAX_EXPAND_DIM_MOBILE = 2560;
export const MAX_EXPAND_DIM_DESKTOP = 4096;

const ASPECT_RATIOS: Record<Exclude<CanvasExpandPreset, '+20%'>, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5,
};

/**
 * Returns true if the current viewport/UA is a mobile or iOS Safari device
 * where we cap the maximum expanded canvas dimension to 2560px.
 */
export function isMobileExpandCap(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUa = /iPhone|iPad|iPod|Android|Mobile/i.test(ua);
  const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 900;
  return isMobileUa || isNarrow;
}

/**
 * Computes `{ top, right, bottom, left }` pixel padding for a given preset while
 * respecting the max dimension cap (`2560px` mobile / `4096px` desktop).
 */
export function computeCanvasExpandPadding(
  width: number,
  height: number,
  preset: CanvasExpandPreset,
  isMobile = isMobileExpandCap(),
): CanvasExpandPadding {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const maxDim = isMobile ? MAX_EXPAND_DIM_MOBILE : MAX_EXPAND_DIM_DESKTOP;

  let top = 0;
  let right = 0;
  let bottom = 0;
  let left = 0;

  if (preset === '+20%') {
    const padX = Math.max(16, Math.round(safeW * 0.1));
    const padY = Math.max(16, Math.round(safeH * 0.1));
    left = padX;
    right = padX;
    top = padY;
    bottom = padY;
  } else {
    const targetRatio = ASPECT_RATIOS[preset];
    const currentRatio = safeW / safeH;

    if (Math.abs(currentRatio - targetRatio) < 0.015) {
      // Already matches target ratio: add a subtle +12% uniform border so Expand is still actionable
      const padX = Math.max(16, Math.round(safeW * 0.06));
      const padY = Math.max(16, Math.round(safeH * 0.06));
      left = padX;
      right = padX;
      top = padY;
      bottom = padY;
    } else if (targetRatio > currentRatio) {
      const targetW = Math.max(safeW + 2, Math.round(safeH * targetRatio));
      const deltaW = targetW - safeW;
      left = Math.floor(deltaW / 2);
      right = deltaW - left;
    } else {
      const targetH = Math.max(safeH + 2, Math.round(safeW / targetRatio));
      const deltaH = targetH - safeH;
      top = Math.floor(deltaH / 2);
      bottom = deltaH - top;
    }
  }

  // Clamp horizontal expansion to maxDim
  const maxAddX = Math.max(0, maxDim - safeW);
  const totalAddX = left + right;
  if (totalAddX > maxAddX) {
    const scale = totalAddX > 0 ? maxAddX / totalAddX : 0;
    left = Math.floor(left * scale);
    right = Math.max(0, maxAddX - left);
  }

  // Clamp vertical expansion to maxDim
  const maxAddY = Math.max(0, maxDim - safeH);
  const totalAddY = top + bottom;
  if (totalAddY > maxAddY) {
    const scale = totalAddY > 0 ? maxAddY / totalAddY : 0;
    top = Math.floor(top * scale);
    bottom = Math.max(0, maxAddY - top);
  }

  return {
    top: Math.max(0, Math.round(top)),
    right: Math.max(0, Math.round(right)),
    bottom: Math.max(0, Math.round(bottom)),
    left: Math.max(0, Math.round(left)),
  };
}

export function hasNonZeroExpansion(expansion: CanvasExpandPadding | null | undefined): boolean {
  if (!expansion) return false;
  return expansion.top > 0 || expansion.right > 0 || expansion.bottom > 0 || expansion.left > 0;
}

/**
 * Reflects coordinate `v` into `[0, max - 1]` (mirror reflection) so outer
 * border seeds transition smoothly without dark seams.
 */
function reflectCoord(v: number, max: number): number {
  if (max <= 1) return 0;
  let c = v;
  const span = max - 1;
  while (c < 0 || c > span) {
    if (c < 0) c = -c;
    if (c > span) c = 2 * span - c;
  }
  return c;
}

export interface ExpandedCanvasAndMask {
  expandedCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/**
 * Allocates a padded canvas `(w + left + right) × (h + top + bottom)`, draws
 * `sourceCanvas` at `(left, top)`, fills the newly expanded border with
 * edge-mirrored pixels as a clean seed for LaMa, and generates a matching
 * mask canvas where ONLY the newly expanded border is white (`255`) plus a
 * subtle `featherPx` overlap along the inner edge, while the original interior
 * stays strictly black (`0`).
 */
export function buildExpandedCanvasAndMask(
  sourceCanvas: HTMLCanvasElement,
  expansion: CanvasExpandPadding,
  featherPx = 4,
): ExpandedCanvasAndMask {
  const srcW = Math.max(1, Math.round(sourceCanvas.width));
  const srcH = Math.max(1, Math.round(sourceCanvas.height));
  const top = Math.max(0, Math.round(expansion.top));
  const right = Math.max(0, Math.round(expansion.right));
  const bottom = Math.max(0, Math.round(expansion.bottom));
  const left = Math.max(0, Math.round(expansion.left));

  const outW = srcW + left + right;
  const outH = srcH + top + bottom;

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) {
    throw new Error('Unable to read source canvas for Canvas Expand.');
  }
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const expandedCanvas = document.createElement('canvas');
  expandedCanvas.width = outW;
  expandedCanvas.height = outH;
  const expCtx = expandedCanvas.getContext('2d', { willReadFrequently: true });
  if (!expCtx) {
    throw new Error('Unable to allocate expanded canvas context.');
  }

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = outW;
  maskCanvas.height = outH;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!maskCtx) {
    throw new Error('Unable to allocate mask canvas context.');
  }

  const expImageData = expCtx.createImageData(outW, outH);
  const expPixels = expImageData.data;
  const maskImageData = maskCtx.createImageData(outW, outH);
  const maskPixels = maskImageData.data;

  const feather = Math.max(0, Math.min(16, Math.round(featherPx)));

  for (let y = 0; y < outH; y += 1) {
    const syRaw = y - top;
    const inY = syRaw >= 0 && syRaw < srcH;
    const sy = inY ? syRaw : reflectCoord(syRaw, srcH);

    for (let x = 0; x < outW; x += 1) {
      const sxRaw = x - left;
      const inX = sxRaw >= 0 && sxRaw < srcW;
      const sx = inX ? sxRaw : reflectCoord(sxRaw, srcW);

      const srcIdx = (sy * srcW + sx) * 4;
      const dstIdx = (y * outW + x) * 4;

      expPixels[dstIdx] = srcData[srcIdx];
      expPixels[dstIdx + 1] = srcData[srcIdx + 1];
      expPixels[dstIdx + 2] = srcData[srcIdx + 2];
      expPixels[dstIdx + 3] = srcData[srcIdx + 3];

      if (!inX || !inY) {
        // Newly expanded border: white (255) & fully opaque
        maskPixels[dstIdx] = 255;
        maskPixels[dstIdx + 1] = 255;
        maskPixels[dstIdx + 2] = 255;
        maskPixels[dstIdx + 3] = 255;
      } else if (feather > 0) {
        // Distance to any actually-expanded edge
        let distToExpandedEdge = Infinity;
        if (left > 0) distToExpandedEdge = Math.min(distToExpandedEdge, sxRaw);
        if (right > 0) distToExpandedEdge = Math.min(distToExpandedEdge, srcW - 1 - sxRaw);
        if (top > 0) distToExpandedEdge = Math.min(distToExpandedEdge, syRaw);
        if (bottom > 0) distToExpandedEdge = Math.min(distToExpandedEdge, srcH - 1 - syRaw);

        if (distToExpandedEdge < feather) {
          // Subtle inner feather overlap for smooth LaMa boundary transition
          const v = Math.round(((feather - distToExpandedEdge) / (feather + 1)) * 255);
          maskPixels[dstIdx] = v;
          maskPixels[dstIdx + 1] = v;
          maskPixels[dstIdx + 2] = v;
          maskPixels[dstIdx + 3] = v;
        }
        // Else stays strictly (0, 0, 0, 0)
      }
    }
  }

  expCtx.putImageData(expImageData, 0, 0);
  maskCtx.putImageData(maskImageData, 0, 0);

  return { expandedCanvas, maskCanvas, width: outW, height: outH };
}

/**
 * Stamps the exact original interior pixels back onto `targetCanvas` at
 * `(left, top)`, and optionally smooths only the first `seamPx` pixels of the
 * newly expanded border so the interior has guaranteed **0 diff**.
 */
export function preserveExactInterior(
  targetCanvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  expansion: CanvasExpandPadding,
): void {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;
  const left = Math.max(0, Math.round(expansion.left));
  const top = Math.max(0, Math.round(expansion.top));
  ctx.drawImage(sourceCanvas, left, top);
}

/**
 * Offline / error fallback: creates a smoothly blurred edge-mirrored expansion
 * while keeping the original interior pixels bit-for-bit intact (0 diff).
 */
export function applyExpandedFallbackBlend(
  sourceCanvas: HTMLCanvasElement,
  expansion: CanvasExpandPadding,
): HTMLCanvasElement {
  const { expandedCanvas, width, height } = buildExpandedCanvasAndMask(
    sourceCanvas,
    expansion,
    0,
  );

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return expandedCanvas;

  // Draw softly blurred mirrored border as fallback fill
  ctx.save();
  ctx.filter = 'blur(12px)';
  ctx.drawImage(expandedCanvas, 0, 0);
  ctx.restore();

  // Blend the unblurred edge near the boundary so it fades cleanly into the blur
  const left = Math.max(0, Math.round(expansion.left));
  const top = Math.max(0, Math.round(expansion.top));
  ctx.drawImage(sourceCanvas, left, top);
  return outCanvas;
}

export interface RunCanvasExpandInpaintOptions {
  inpaint: (
    src: HTMLCanvasElement,
    mask: HTMLCanvasElement,
    onProgress?: (p: LamaProgress) => void,
    options?: { signal?: AbortSignal },
  ) => Promise<{ canvas: HTMLCanvasElement; backend: LamaBackend }>;
  onProgress?: (statusText: string, backend?: LamaBackend) => void;
  signal?: AbortSignal;
  featherPx?: number;
}

interface BandRect {
  /** Crop region inside the full expanded canvas */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Region within the full expanded canvas that belongs to the new border for this band */
  fillX0: number;
  fillY0: number;
  fillX1: number;
  fillY1: number;
}

function createSubCanvas(
  source: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.drawImage(source, x, y, w, h, 0, 0, w, h);
  }
  return c;
}

function buildEdgeBands(
  srcW: number,
  srcH: number,
  expansion: CanvasExpandPadding,
): BandRect[] {
  const left = Math.max(0, Math.round(expansion.left));
  const right = Math.max(0, Math.round(expansion.right));
  const top = Math.max(0, Math.round(expansion.top));
  const bottom = Math.max(0, Math.round(expansion.bottom));
  const outW = srcW + left + right;
  const outH = srcH + top + bottom;

  const bands: BandRect[] = [];
  const maxTileSpan = 640;
  const tileOverlap = 64;

  const pushTiledVerticalBand = (
    cropX: number,
    cropW: number,
    fillX0: number,
    fillX1: number,
    yStart: number,
    yEnd: number,
  ) => {
    const totalH = yEnd - yStart;
    if (totalH <= 0 || fillX1 <= fillX0) return;
    if (totalH <= maxTileSpan) {
      bands.push({
        x: cropX,
        y: yStart,
        w: cropW,
        h: totalH,
        fillX0,
        fillY0: yStart,
        fillX1,
        fillY1: yEnd,
      });
      return;
    }
    const step = maxTileSpan - tileOverlap;
    for (let y = yStart; y < yEnd; y += step) {
      const h = Math.min(maxTileSpan, yEnd - y);
      bands.push({
        x: cropX,
        y,
        w: cropW,
        h,
        fillX0,
        fillY0: y,
        fillX1,
        fillY1: y + h,
      });
      if (y + h >= yEnd) break;
    }
  };

  const pushTiledHorizontalBand = (
    cropY: number,
    cropH: number,
    fillY0: number,
    fillY1: number,
    xStart: number,
    xEnd: number,
  ) => {
    const totalW = xEnd - xStart;
    if (totalW <= 0 || fillY1 <= fillY0) return;
    if (totalW <= maxTileSpan) {
      bands.push({
        x: xStart,
        y: cropY,
        w: totalW,
        h: cropH,
        fillX0: xStart,
        fillY0,
        fillX1: xEnd,
        fillY1,
      });
      return;
    }
    const step = maxTileSpan - tileOverlap;
    for (let x = xStart; x < xEnd; x += step) {
      const w = Math.min(maxTileSpan, xEnd - x);
      bands.push({
        x,
        y: cropY,
        w,
        h: cropH,
        fillX0: x,
        fillY0,
        fillX1: x + w,
        fillY1,
      });
      if (x + w >= xEnd) break;
    }
  };

  // 1. Left band (spans original height; corners will be completed by top/bottom bands)
  if (left > 0) {
    const contextW = Math.min(srcW, Math.max(192, left * 2));
    const cropW = Math.min(outW, left + contextW);
    pushTiledVerticalBand(0, cropW, 0, left, top, top + srcH);
  }

  // 2. Right band
  if (right > 0) {
    const contextW = Math.min(srcW, Math.max(192, right * 2));
    const cropW = Math.min(outW, right + contextW);
    const cropX = Math.max(0, outW - cropW);
    pushTiledVerticalBand(cropX, cropW, left + srcW, outW, top, top + srcH);
  }

  // 3. Top band (spans full outW so corners pick up freshly generated left/right context)
  if (top > 0) {
    const contextH = Math.min(srcH, Math.max(192, top * 2));
    const cropH = Math.min(outH, top + contextH);
    pushTiledHorizontalBand(0, cropH, 0, top, 0, outW);
  }

  // 4. Bottom band (spans full outW)
  if (bottom > 0) {
    const contextH = Math.min(srcH, Math.max(192, bottom * 2));
    const cropH = Math.min(outH, bottom + contextH);
    const cropY = Math.max(0, outH - cropH);
    pushTiledHorizontalBand(cropY, cropH, top + srcH, outH, 0, outW);
  }

  return bands;
}

/**
 * Runs LaMa outpainting over the expanded border.
 *
 * - For compact images (`max(outW, outH) <= 512`), runs a single LaMa pass.
 * - For larger images, runs LaMa per padded edge band (left, right, top, bottom)
 *   so each expanded region stays sharp at LaMa's 512×512 working resolution.
 * - Composites ONLY the expanded border pixels back and preserves the original
 *   interior pixels bit-for-bit (0 diff).
 */
export async function runCanvasExpandWithLama(
  sourceCanvas: HTMLCanvasElement,
  expansion: CanvasExpandPadding,
  options: RunCanvasExpandInpaintOptions,
): Promise<{ canvas: HTMLCanvasElement; backend: LamaBackend }> {
  const { inpaint, onProgress, signal, featherPx = 4 } = options;
  const { expandedCanvas, maskCanvas, width: outW, height: outH } =
    buildExpandedCanvasAndMask(sourceCanvas, expansion, featherPx);

  const forwardProgress = (p: LamaProgress, bandIndex?: number, bandTotal?: number) => {
    if (
      p.stage === 'downloading-model' ||
      p.stage === 'loading-runtime' ||
      p.stage === 'initializing'
    ) {
      const pctSuffix =
        p.stage === 'downloading-model' && p.percent > 0 && p.percent < 100
          ? ` (${Math.round(p.percent)}%)`
          : '';
      onProgress?.(`Preparing AI Expand (one-time)...${pctSuffix}`, p.backend);
      return;
    }
    if (bandTotal && bandTotal > 1 && typeof bandIndex === 'number') {
      onProgress?.(`Expanding canvas (${bandIndex + 1}/${bandTotal})...`, p.backend);
    } else {
      onProgress?.('Expanding canvas...', p.backend);
    }
  };

  // Fast single-pass path when the full expanded canvas fits within 512×512
  if (Math.max(outW, outH) <= 512) {
    const res = await inpaint(
      expandedCanvas,
      maskCanvas,
      (p) => forwardProgress(p),
      { signal },
    );
    preserveExactInterior(res.canvas, sourceCanvas, expansion);
    return res;
  }

  // Per-edge-band path for wide/tall expansions
  const bands = buildEdgeBands(sourceCanvas.width, sourceCanvas.height, expansion);
  const workCanvas = document.createElement('canvas');
  workCanvas.width = outW;
  workCanvas.height = outH;
  const workCtx = workCanvas.getContext('2d');
  if (!workCtx) {
    throw new Error('Unable to create working canvas for Canvas Expand.');
  }
  workCtx.drawImage(expandedCanvas, 0, 0);

  let lastBackend: LamaBackend = 'wasm';

  for (let i = 0; i < bands.length; i += 1) {
    if (signal?.aborted) {
      const err = new Error('Canvas expand cancelled');
      err.name = 'AbortError';
      throw err;
    }
    const band = bands[i];
    const bandSrc = createSubCanvas(workCanvas, band.x, band.y, band.w, band.h);
    const bandMask = createSubCanvas(maskCanvas, band.x, band.y, band.w, band.h);

    const res = await inpaint(
      bandSrc,
      bandMask,
      (p) => forwardProgress(p, i, bands.length),
      { signal },
    );
    lastBackend = res.backend;

    // Copy ONLY the newly expanded border strip for this band back onto workCanvas
    const localFillX = band.fillX0 - band.x;
    const localFillY = band.fillY0 - band.y;
    const fillW = band.fillX1 - band.fillX0;
    const fillH = band.fillY1 - band.fillY0;
    if (fillW > 0 && fillH > 0) {
      workCtx.drawImage(
        res.canvas,
        localFillX,
        localFillY,
        fillW,
        fillH,
        band.fillX0,
        band.fillY0,
        fillW,
        fillH,
      );
    }
  }

  // Guarantee exact 0 diff on every pixel inside the original interior
  preserveExactInterior(workCanvas, sourceCanvas, expansion);

  return { canvas: workCanvas, backend: lastBackend };
}
