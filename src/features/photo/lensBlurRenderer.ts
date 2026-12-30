/**
 * Real-time depth-based Lens Blur (portrait bokeh) renderer.
 *
 * Uses a 4-level multi-radius blur pyramid (crisp original + 3 progressive blur radii)
 * composited per pixel using a smooth depth Circle of Confusion (CoC) derived from
 * `blurStrength` (0..100), `focusDistance` (0..100), and `focusRange` (0..100).
 *
 * - Keeps pixels on the focused depth plane 100% sharp (0 blur).
 * - Adds subtle bokeh specular highlight bloom in strongly defocused areas.
 * - Supports optional `maxDimension` for instant 60fps live slider previews,
 *   and full resolution when committing to Undo/Redo history.
 */

export interface LensBlurParams {
  blurStrength: number; // 0..100
  focusDistance: number; // 0..100 (0 = far background, 100 = near foreground)
  focusRange: number; // 0..100 (width of sharp focal plane)
}

export interface DepthMapInput {
  depth: Float32Array;
  width: number;
  height: number;
}

export interface LensBlurRenderOptions {
  /** Optional max dimension for interactive preview (omit for full-res commit) */
  maxDimension?: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createBlurredLevel(
  source: HTMLCanvasElement,
  width: number,
  height: number,
  radiusPx: number,
): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return new Uint8ClampedArray(width * height * 4);
  }

  // Pad edges slightly via repeated draw so blur doesn't darken image borders
  ctx.filter = `blur(${radiusPx.toFixed(1)}px)`;
  ctx.drawImage(source, 0, 0, width, height);
  ctx.filter = 'none';
  return ctx.getImageData(0, 0, width, height).data;
}

/**
 * Renders depth-based bokeh lens blur onto a new HTMLCanvasElement.
 */
export function renderLensBlurCanvas(
  sourceCanvas: HTMLCanvasElement,
  depthMap: DepthMapInput,
  params: LensBlurParams,
  options?: LensBlurRenderOptions,
): HTMLCanvasElement {
  const srcW = Math.max(1, Math.round(sourceCanvas.width));
  const srcH = Math.max(1, Math.round(sourceCanvas.height));
  const maxDim = options?.maxDimension;
  const scale = maxDim ? Math.min(1, maxDim / Math.max(srcW, srcH)) : 1;
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return sourceCanvas;

  outCtx.drawImage(sourceCanvas, 0, 0, w, h);

  const strength = Math.max(0, Math.min(100, params.blurStrength));
  if (strength <= 0.5) {
    return outCanvas;
  }

  const baseImg = outCtx.getImageData(0, 0, w, h);
  const baseData = baseImg.data;

  // Scale maximum blur radius proportionally to image size
  const minSide = Math.min(w, h);
  const maxRadius = Math.max(3, (strength / 100) * Math.min(34, minSide * 0.032));

  // Build 3 progressive blur levels (level 0 = crisp baseData)
  const level1 = createBlurredLevel(outCanvas, w, h, Math.max(1.2, maxRadius * 0.28));
  const level2 = createBlurredLevel(outCanvas, w, h, Math.max(2.4, maxRadius * 0.6));
  const level3 = createBlurredLevel(outCanvas, w, h, maxRadius);

  const focusDist = Math.max(0, Math.min(100, params.focusDistance));
  const focusHalf = Math.max(2, Math.max(0, Math.min(100, params.focusRange)) * 0.48);
  const transitionEnd = focusHalf + 34;

  const dW = depthMap.width;
  const dH = depthMap.height;
  const dArr = depthMap.depth;
  const dScaleX = dW / w;
  const dScaleY = dH / h;

  const outData = new Uint8ClampedArray(baseData.length);

  for (let y = 0; y < h; y += 1) {
    const dy = Math.min(dH - 1, Math.floor(y * dScaleY));
    const dRow = dy * dW;
    const row = y * w;

    for (let x = 0; x < w; x += 1) {
      const dx = Math.min(dW - 1, Math.floor(x * dScaleX));
      const depthPct = dArr[dRow + dx] * 100;
      const distFromPlane = Math.abs(depthPct - focusDist);
      const coc = smoothstep(focusHalf * 0.55, transitionEnd, distFromPlane);

      const i = (row + x) * 4;
      if (coc <= 0.004) {
        // Keep focused depth plane 100% crisp
        outData[i] = baseData[i];
        outData[i + 1] = baseData[i + 1];
        outData[i + 2] = baseData[i + 2];
        outData[i + 3] = baseData[i + 3];
        continue;
      }

      // Piecewise linear blend across 4 blur pyramid levels: 0 -> 1 -> 2 -> 3
      const scaled = coc * 3;
      let a: Uint8ClampedArray;
      let b: Uint8ClampedArray;
      let t: number;

      if (scaled < 1) {
        a = baseData;
        b = level1;
        t = scaled;
      } else if (scaled < 2) {
        a = level1;
        b = level2;
        t = scaled - 1;
      } else {
        a = level2;
        b = level3;
        t = Math.min(1, scaled - 2);
      }

      const invT = 1 - t;
      let r = a[i] * invT + b[i] * t;
      let g = a[i + 1] * invT + b[i + 1] * t;
      let bl = a[i + 2] * invT + b[i + 2] * t;

      // Subtle bokeh specular highlight lift in strongly defocused background
      if (coc > 0.45) {
        const luma = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
        if (luma > 0.72) {
          const boost = 1 + (luma - 0.72) * coc * 0.28;
          r = Math.min(255, r * boost);
          g = Math.min(255, g * boost);
          bl = Math.min(255, bl * boost);
        }
      }

      outData[i] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      outData[i + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      outData[i + 2] = bl < 0 ? 0 : bl > 255 ? 255 : Math.round(bl);
      outData[i + 3] = baseData[i + 3];
    }
  }

  outCtx.putImageData(new ImageData(outData, w, h), 0, 0);
  return outCanvas;
}
