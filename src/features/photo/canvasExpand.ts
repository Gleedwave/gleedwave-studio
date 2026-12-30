/**
 * Client-side Background Extend (outpainting) helpers.
 *
 * Reuses the existing lazy LaMa ONNX worker (`lamaWebClient.ts`) with zero new
 * model weights. Works best for skies, walls, and simple backdrops:
 *  - Soft blurred-edge + border mean-color seeding (no mirrored stripe artifacts)
 *  - Wider interior context strips & 2D distance-weighted corner blending
 *  - Subtle high-pass luminance grain matching on newly generated border pixels
 *  - Bit-exact preservation of the original interior photo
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
export const DEFAULT_EXPAND_FEATHER_PX = 10;

const ASPECT_RATIOS: Record<Exclude<CanvasExpandPreset, '+20%'>, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5,
};

/**
 * Returns true if the current viewport/UA is a mobile or iOS Safari device
 * where we cap the maximum extended canvas dimension to 2560px.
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
      // Already matches target ratio: add a subtle +12% uniform border so Extend is still actionable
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

type Rgb = [number, number, number];

function boxBlurProfile1D(profile: Float32Array, len: number, radius: number): Float32Array {
  if (len <= 1 || radius <= 0) return profile;
  const r = Math.min(radius, Math.max(1, Math.floor(len / 2)));
  const out = new Float32Array(len * 3);

  let sr = 0;
  let sg = 0;
  let sb = 0;
  let count = 0;

  for (let i = 0; i <= r && i < len; i += 1) {
    sr += profile[i * 3];
    sg += profile[i * 3 + 1];
    sb += profile[i * 3 + 2];
    count += 1;
  }

  for (let i = 0; i < len; i += 1) {
    out[i * 3] = sr / count;
    out[i * 3 + 1] = sg / count;
    out[i * 3 + 2] = sb / count;

    const addIdx = i + r + 1;
    if (addIdx < len) {
      sr += profile[addIdx * 3];
      sg += profile[addIdx * 3 + 1];
      sb += profile[addIdx * 3 + 2];
      count += 1;
    }
    const remIdx = i - r;
    if (remIdx >= 0) {
      sr -= profile[remIdx * 3];
      sg -= profile[remIdx * 3 + 1];
      sb -= profile[remIdx * 3 + 2];
      count -= 1;
    }
  }
  return out;
}

interface EdgeSeedStats {
  topProfile: Float32Array;
  bottomProfile: Float32Array;
  leftProfile: Float32Array;
  rightProfile: Float32Array;
  topMean: Rgb;
  bottomMean: Rgb;
  leftMean: Rgb;
  rightMean: Rgb;
}

/**
 * Samples each interior edge strip (8–16 px deep) to compute both its mean RGB
 * color and a heavily smoothed 1D profile along the edge axis so outer seed
 * pixels form a soft, neutral gradient instead of repeating mirrored stripes.
 */
function computeEdgeSeedStats(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
): EdgeSeedStats {
  const depthX = Math.max(1, Math.min(srcW, Math.min(16, Math.max(8, Math.round(srcW * 0.04)))));
  const depthY = Math.max(1, Math.min(srcH, Math.min(16, Math.max(8, Math.round(srcH * 0.04)))));
  const blurRadiusX = Math.max(6, Math.min(28, Math.round(srcW * 0.05)));
  const blurRadiusY = Math.max(6, Math.min(28, Math.round(srcH * 0.05)));

  const rawTop = new Float32Array(srcW * 3);
  const rawBottom = new Float32Array(srcW * 3);
  let tr = 0;
  let tg = 0;
  let tb = 0;
  let br = 0;
  let bg = 0;
  let bb = 0;

  for (let x = 0; x < srcW; x += 1) {
    let colTR = 0;
    let colTG = 0;
    let colTB = 0;
    let colBR = 0;
    let colBG = 0;
    let colBB = 0;
    for (let dy = 0; dy < depthY; dy += 1) {
      const ti = (dy * srcW + x) * 4;
      colTR += srcData[ti];
      colTG += srcData[ti + 1];
      colTB += srcData[ti + 2];

      const bi = ((srcH - 1 - dy) * srcW + x) * 4;
      colBR += srcData[bi];
      colBG += srcData[bi + 1];
      colBB += srcData[bi + 2];
    }
    const o = x * 3;
    rawTop[o] = colTR / depthY;
    rawTop[o + 1] = colTG / depthY;
    rawTop[o + 2] = colTB / depthY;
    rawBottom[o] = colBR / depthY;
    rawBottom[o + 1] = colBG / depthY;
    rawBottom[o + 2] = colBB / depthY;

    tr += rawTop[o];
    tg += rawTop[o + 1];
    tb += rawTop[o + 2];
    br += rawBottom[o];
    bg += rawBottom[o + 1];
    bb += rawBottom[o + 2];
  }

  const rawLeft = new Float32Array(srcH * 3);
  const rawRight = new Float32Array(srcH * 3);
  let lr = 0;
  let lg = 0;
  let lb = 0;
  let rr = 0;
  let rg = 0;
  let rb = 0;

  for (let y = 0; y < srcH; y += 1) {
    let rowLR = 0;
    let rowLG = 0;
    let rowLB = 0;
    let rowRR = 0;
    let rowRG = 0;
    let rowRB = 0;
    const rowBase = y * srcW;
    for (let dx = 0; dx < depthX; dx += 1) {
      const li = (rowBase + dx) * 4;
      rowLR += srcData[li];
      rowLG += srcData[li + 1];
      rowLB += srcData[li + 2];

      const ri = (rowBase + (srcW - 1 - dx)) * 4;
      rowRR += srcData[ri];
      rowRG += srcData[ri + 1];
      rowRB += srcData[ri + 2];
    }
    const o = y * 3;
    rawLeft[o] = rowLR / depthX;
    rawLeft[o + 1] = rowLG / depthX;
    rawLeft[o + 2] = rowLB / depthX;
    rawRight[o] = rowRR / depthX;
    rawRight[o + 1] = rowRG / depthX;
    rawRight[o + 2] = rowRB / depthX;

    lr += rawLeft[o];
    lg += rawLeft[o + 1];
    lb += rawLeft[o + 2];
    rr += rawRight[o];
    rg += rawRight[o + 1];
    rb += rawRight[o + 2];
  }

  // Two box-blur passes approximate a smooth Gaussian blur along each edge
  const topProfile = boxBlurProfile1D(
    boxBlurProfile1D(rawTop, srcW, blurRadiusX),
    srcW,
    blurRadiusX,
  );
  const bottomProfile = boxBlurProfile1D(
    boxBlurProfile1D(rawBottom, srcW, blurRadiusX),
    srcW,
    blurRadiusX,
  );
  const leftProfile = boxBlurProfile1D(
    boxBlurProfile1D(rawLeft, srcH, blurRadiusY),
    srcH,
    blurRadiusY,
  );
  const rightProfile = boxBlurProfile1D(
    boxBlurProfile1D(rawRight, srcH, blurRadiusY),
    srcH,
    blurRadiusY,
  );

  return {
    topProfile,
    bottomProfile,
    leftProfile,
    rightProfile,
    topMean: [tr / srcW, tg / srcW, tb / srcW],
    bottomMean: [br / srcW, bg / srcW, bb / srcW],
    leftMean: [lr / srcH, lg / srcH, lb / srcH],
    rightMean: [rr / srcH, rg / srcH, rb / srcH],
  };
}

/**
 * Estimates the high-frequency luminance noise floor (std-dev of 4-neighbor
 * high-pass residual) inside the interior edge strips of `sourceCanvas`.
 */
function estimateEdgeNoiseStd(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
): number {
  if (srcW < 4 || srcH < 4) return 0;
  const band = Math.min(16, Math.max(4, Math.floor(Math.min(srcW, srcH) * 0.12)));

  let sum = 0;
  let sqSum = 0;
  let count = 0;

  const lumAt = (x: number, y: number): number => {
    const o = (y * srcW + x) * 4;
    return 0.2126 * srcData[o] + 0.7152 * srcData[o + 1] + 0.0722 * srcData[o + 2];
  };

  for (let y = 1; y < srcH - 1; y += 2) {
    const nearY = y <= band || y >= srcH - 1 - band;
    for (let x = 1; x < srcW - 1; x += 2) {
      if (!nearY && x > band && x < srcW - 1 - band) continue;
      const center = lumAt(x, y);
      const avgNeighbors =
        0.25 * (lumAt(x - 1, y) + lumAt(x + 1, y) + lumAt(x, y - 1) + lumAt(x, y + 1));
      const residual = center - avgNeighbors;
      sum += residual;
      sqSum += residual * residual;
      count += 1;
    }
  }

  if (count <= 4) return 0;
  const mean = sum / count;
  return Math.sqrt(Math.max(0, sqSum / count - mean * mean));
}

/**
 * Deterministic zero-mean Gaussian-like pseudo-random value in roughly [-2.5, +2.5]
 * for natural monochromatic film grain matching on extended borders.
 */
function pseudoGaussian(x: number, y: number): number {
  let h1 = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y ^ 0xc2b2ae35, 0x27d4eb2f);
  h1 = Math.imul(h1 ^ (h1 >>> 15), 0x2c1b3c6d);
  h1 ^= h1 >>> 12;

  let h2 = Math.imul((x + 17) ^ 0x517cc1b7, 0x1b873593) ^ Math.imul((y + 31) ^ 0x27d4eb2f, 0x85ebca6b);
  h2 = Math.imul(h2 ^ (h2 >>> 13), 0xc2b2ae35);
  h2 ^= h2 >>> 16;

  // Sum of 3 uniform [-0.5, 0.5] draws approximates a zero-mean Gaussian
  const u1 = ((h1 & 0xffff) / 65535) - 0.5;
  const u2 = (((h1 >>> 16) & 0xffff) / 65535) - 0.5;
  const u3 = ((h2 & 0xffff) / 65535) - 0.5;
  return (u1 + u2 + u3) * 2.0;
}

/**
 * Applies a subtle, clamped monochromatic grain matching the interior edge
 * noise floor + a soft 3px outward seam blend strictly to newly generated
 * border pixels, while keeping every interior pixel bit-for-bit intact (0 diff).
 */
function finalizeExtendedBorder(
  targetCanvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  expansion: CanvasExpandPadding,
): void {
  const outW = targetCanvas.width;
  const outH = targetCanvas.height;
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const left = Math.max(0, Math.round(expansion.left));
  const top = Math.max(0, Math.round(expansion.top));

  const targetCtx = targetCanvas.getContext('2d', { willReadFrequently: true });
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!targetCtx || !srcCtx) {
    preserveExactInterior(targetCanvas, sourceCanvas, expansion);
    return;
  }

  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;
  const outImg = targetCtx.getImageData(0, 0, outW, outH);
  const outData = outImg.data;

  // Estimate gentle monochromatic grain sigma from interior edge strips
  const edgeNoise = estimateEdgeNoiseStd(srcData, srcW, srcH);
  const grainSigma = edgeNoise > 0.6 ? Math.min(5.0, Math.max(0.7, edgeNoise * 0.52)) : 0;
  const seamTransitionPx = 3;

  for (let y = 0; y < outH; y += 1) {
    const sy = y - top;
    const inY = sy >= 0 && sy < srcH;
    const clampedY = Math.max(0, Math.min(srcH - 1, sy));

    for (let x = 0; x < outW; x += 1) {
      const sx = x - left;
      const inX = sx >= 0 && sx < srcW;
      const dstIdx = (y * outW + x) * 4;

      if (inX && inY) {
        // Strict bit-exact interior restore (0 diff)
        const srcIdx = (sy * srcW + sx) * 4;
        outData[dstIdx] = srcData[srcIdx];
        outData[dstIdx + 1] = srcData[srcIdx + 1];
        outData[dstIdx + 2] = srcData[srcIdx + 2];
        outData[dstIdx + 3] = srcData[srcIdx + 3];
        continue;
      }

      // Newly generated outer border pixel: subtle outward seam blend on first 3px
      const dx = sx < 0 ? -sx : sx >= srcW ? sx - (srcW - 1) : 0;
      const dy = sy < 0 ? -sy : sy >= srcH ? sy - (srcH - 1) : 0;
      const distOut = Math.hypot(dx, dy);

      let r = outData[dstIdx];
      let g = outData[dstIdx + 1];
      let b = outData[dstIdx + 2];

      if (distOut <= seamTransitionPx) {
        const clampedX = Math.max(0, Math.min(srcW - 1, sx));
        const edgeIdx = (clampedY * srcW + clampedX) * 4;
        const t = distOut / (seamTransitionPx + 1); // 0.25 .. 0.75
        r = srcData[edgeIdx] * (1 - t) + r * t;
        g = srcData[edgeIdx + 1] * (1 - t) + g * t;
        b = srcData[edgeIdx + 2] * (1 - t) + b * t;
      }

      // Add subtle monochromatic grain solely to newly generated outer pixels
      if (grainSigma > 0) {
        const n = pseudoGaussian(x, y) * grainSigma;
        r += n;
        g += n;
        b += n;
      }

      outData[dstIdx] = Math.max(0, Math.min(255, Math.round(r)));
      outData[dstIdx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      outData[dstIdx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      outData[dstIdx + 3] = 255;
    }
  }

  targetCtx.putImageData(outImg, 0, 0);
}

export interface ExpandedCanvasAndMask {
  expandedCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/**
 * Allocates a padded canvas `(w + left + right) × (h + top + bottom)`, draws
 * `sourceCanvas` at `(left, top)`, seeds the newly expanded border using a
 * heavily blurred edge-strip stretch blended with the adjacent edge mean RGB
 * color (preventing mirrored stripe artifacts), and generates a matching mask
 * canvas with `featherPx` (default 10px) inner overlap for smooth LaMa context.
 */
export function buildExpandedCanvasAndMask(
  sourceCanvas: HTMLCanvasElement,
  expansion: CanvasExpandPadding,
  featherPx = DEFAULT_EXPAND_FEATHER_PX,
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
    throw new Error('Unable to read source canvas for Background Extend.');
  }
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;
  const edgeStats = computeEdgeSeedStats(srcData, srcW, srcH);

  const expandedCanvas = document.createElement('canvas');
  expandedCanvas.width = outW;
  expandedCanvas.height = outH;
  const expCtx = expandedCanvas.getContext('2d', { willReadFrequently: true });
  if (!expCtx) {
    throw new Error('Unable to allocate extended canvas context.');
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

  const feather = Math.max(0, Math.min(20, Math.round(featherPx)));

  for (let y = 0; y < outH; y += 1) {
    const syRaw = y - top;
    const inY = syRaw >= 0 && syRaw < srcH;
    const cy = Math.max(0, Math.min(srcH - 1, syRaw));

    for (let x = 0; x < outW; x += 1) {
      const sxRaw = x - left;
      const inX = sxRaw >= 0 && sxRaw < srcW;
      const cx = Math.max(0, Math.min(srcW - 1, sxRaw));
      const dstIdx = (y * outW + x) * 4;

      if (inX && inY) {
        // Interior pixel: exact copy
        const srcIdx = (syRaw * srcW + sxRaw) * 4;
        expPixels[dstIdx] = srcData[srcIdx];
        expPixels[dstIdx + 1] = srcData[srcIdx + 1];
        expPixels[dstIdx + 2] = srcData[srcIdx + 2];
        expPixels[dstIdx + 3] = srcData[srcIdx + 3];

        if (feather > 0) {
          let distToExpandedEdge = Infinity;
          if (left > 0) distToExpandedEdge = Math.min(distToExpandedEdge, sxRaw);
          if (right > 0) distToExpandedEdge = Math.min(distToExpandedEdge, srcW - 1 - sxRaw);
          if (top > 0) distToExpandedEdge = Math.min(distToExpandedEdge, syRaw);
          if (bottom > 0) distToExpandedEdge = Math.min(distToExpandedEdge, srcH - 1 - syRaw);

          if (distToExpandedEdge < feather) {
            const v = Math.round(((feather - distToExpandedEdge) / (feather + 1)) * 255);
            maskPixels[dstIdx] = v;
            maskPixels[dstIdx + 1] = v;
            maskPixels[dstIdx + 2] = v;
            maskPixels[dstIdx + 3] = v;
          }
        }
        continue;
      }

      // Outer border pixel: soft blurred edge stretch blended toward adjacent edge mean RGB
      const outX = sxRaw < 0 ? -sxRaw : sxRaw >= srcW ? sxRaw - (srcW - 1) : 0;
      const outY = syRaw < 0 ? -syRaw : syRaw >= srcH ? syRaw - (srcH - 1) : 0;

      let r = 0;
      let g = 0;
      let b = 0;

      if (outX > 0 && outY === 0) {
        // Pure left or right border
        const prof = sxRaw < 0 ? edgeStats.leftProfile : edgeStats.rightProfile;
        const mean = sxRaw < 0 ? edgeStats.leftMean : edgeStats.rightMean;
        const padSpan = Math.max(1, sxRaw < 0 ? left : right);
        const mix = Math.min(0.78, 0.22 + (outX / padSpan) * 0.56);
        const o = cy * 3;
        r = prof[o] * (1 - mix) + mean[0] * mix;
        g = prof[o + 1] * (1 - mix) + mean[1] * mix;
        b = prof[o + 2] * (1 - mix) + mean[2] * mix;
      } else if (outY > 0 && outX === 0) {
        // Pure top or bottom border
        const prof = syRaw < 0 ? edgeStats.topProfile : edgeStats.bottomProfile;
        const mean = syRaw < 0 ? edgeStats.topMean : edgeStats.bottomMean;
        const padSpan = Math.max(1, syRaw < 0 ? top : bottom);
        const mix = Math.min(0.78, 0.22 + (outY / padSpan) * 0.56);
        const o = cx * 3;
        r = prof[o] * (1 - mix) + mean[0] * mix;
        g = prof[o + 1] * (1 - mix) + mean[1] * mix;
        b = prof[o + 2] * (1 - mix) + mean[2] * mix;
      } else {
        // Corner region: smooth 2D distance-weighted blend of adjacent horizontal & vertical edge seeds
        const hProf = sxRaw < 0 ? edgeStats.leftProfile : edgeStats.rightProfile;
        const hMean = sxRaw < 0 ? edgeStats.leftMean : edgeStats.rightMean;
        const vProf = syRaw < 0 ? edgeStats.topProfile : edgeStats.bottomProfile;
        const vMean = syRaw < 0 ? edgeStats.topMean : edgeStats.bottomMean;

        const padX = Math.max(1, sxRaw < 0 ? left : right);
        const padY = Math.max(1, syRaw < 0 ? top : bottom);
        const mixH = Math.min(0.82, 0.3 + (outX / padX) * 0.52);
        const mixV = Math.min(0.82, 0.3 + (outY / padY) * 0.52);

        const ho = cy * 3;
        const vo = cx * 3;
        const hr = hProf[ho] * (1 - mixH) + hMean[0] * mixH;
        const hg = hProf[ho + 1] * (1 - mixH) + hMean[1] * mixH;
        const hb = hProf[ho + 2] * (1 - mixH) + hMean[2] * mixH;

        const vr = vProf[vo] * (1 - mixV) + vMean[0] * mixV;
        const vg = vProf[vo + 1] * (1 - mixV) + vMean[1] * mixV;
        const vb = vProf[vo + 2] * (1 - mixV) + vMean[2] * mixV;

        const wH = outX / (outX + outY);
        const wV = 1 - wH;
        r = hr * wH + vr * wV;
        g = hg * wH + vg * wV;
        b = hb * wH + vb * wV;
      }

      expPixels[dstIdx] = Math.max(0, Math.min(255, Math.round(r)));
      expPixels[dstIdx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      expPixels[dstIdx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      expPixels[dstIdx + 3] = 255;

      // Newly expanded border: white (255) & fully opaque
      maskPixels[dstIdx] = 255;
      maskPixels[dstIdx + 1] = 255;
      maskPixels[dstIdx + 2] = 255;
      maskPixels[dstIdx + 3] = 255;
    }
  }

  expCtx.putImageData(expImageData, 0, 0);
  maskCtx.putImageData(maskImageData, 0, 0);

  return { expandedCanvas, maskCanvas, width: outW, height: outH };
}

/**
 * Stamps the exact original interior pixels back onto `targetCanvas` at
 * `(left, top)` so the interior has guaranteed **0 diff**.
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
 * Offline / error fallback: creates a smoothly blurred edge-gradient extension
 * with matching subtle grain while keeping the original interior pixels
 * bit-for-bit intact (0 diff).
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

  ctx.save();
  ctx.filter = 'blur(14px)';
  ctx.drawImage(expandedCanvas, 0, 0);
  ctx.restore();

  finalizeExtendedBorder(outCanvas, sourceCanvas, expansion);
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
  axis: 'horizontal' | 'vertical';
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
  /** Overlap margins along the long axis for smooth tile cross-fading */
  fadeStart: number;
  fadeEnd: number;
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
  const tileOverlap = 96;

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
        axis: 'vertical',
        x: cropX,
        y: yStart,
        w: cropW,
        h: totalH,
        fillX0,
        fillY0: yStart,
        fillX1,
        fillY1: yEnd,
        fadeStart: 0,
        fadeEnd: 0,
      });
      return;
    }
    const step = maxTileSpan - tileOverlap;
    for (let y = yStart; y < yEnd; y += step) {
      const h = Math.min(maxTileSpan, yEnd - y);
      const isFirst = y === yStart;
      const isLast = y + h >= yEnd;
      bands.push({
        axis: 'vertical',
        x: cropX,
        y,
        w: cropW,
        h,
        fillX0,
        fillY0: y,
        fillX1,
        fillY1: y + h,
        fadeStart: isFirst ? 0 : tileOverlap,
        fadeEnd: isLast ? 0 : tileOverlap,
      });
      if (isLast) break;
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
        axis: 'horizontal',
        x: xStart,
        y: cropY,
        w: totalW,
        h: cropH,
        fillX0: xStart,
        fillY0,
        fillX1: xEnd,
        fillY1,
        fadeStart: 0,
        fadeEnd: 0,
      });
      return;
    }
    const step = maxTileSpan - tileOverlap;
    for (let x = xStart; x < xEnd; x += step) {
      const w = Math.min(maxTileSpan, xEnd - x);
      const isFirst = x === xStart;
      const isLast = x + w >= xEnd;
      bands.push({
        axis: 'horizontal',
        x,
        y: cropY,
        w,
        h: cropH,
        fillX0: x,
        fillY0,
        fillX1: x + w,
        fillY1,
        fadeStart: isFirst ? 0 : tileOverlap,
        fadeEnd: isLast ? 0 : tileOverlap,
      });
      if (isLast) break;
    }
  };

  // Wider interior context (up to 3x band thickness, min 256px) so sky gradients & textures carry smoothly.
  // Both vertical and horizontal bands span full outH/outW so corners receive smooth 2D weighted blending.
  if (left > 0) {
    const contextW = Math.min(srcW, Math.max(256, left * 3));
    const cropW = Math.min(outW, left + contextW);
    pushTiledVerticalBand(0, cropW, 0, left, 0, outH);
  }

  if (right > 0) {
    const contextW = Math.min(srcW, Math.max(256, right * 3));
    const cropW = Math.min(outW, right + contextW);
    const cropX = Math.max(0, outW - cropW);
    pushTiledVerticalBand(cropX, cropW, left + srcW, outW, 0, outH);
  }

  if (top > 0) {
    const contextH = Math.min(srcH, Math.max(256, top * 3));
    const cropH = Math.min(outH, top + contextH);
    pushTiledHorizontalBand(0, cropH, 0, top, 0, outW);
  }

  if (bottom > 0) {
    const contextH = Math.min(srcH, Math.max(256, bottom * 3));
    const cropH = Math.min(outH, bottom + contextH);
    const cropY = Math.max(0, outH - cropH);
    pushTiledHorizontalBand(cropY, cropH, top + srcH, outH, 0, outW);
  }

  return bands;
}

/**
 * Runs LaMa outpainting over the extended border.
 *
 * - For compact images (`max(outW, outH) <= 512`), runs a single LaMa pass.
 * - For larger images, runs LaMa per padded edge band with wide interior context
 *   and blends corner/tile overlaps with smooth 2D distance weighting.
 * - Adds subtle grain matching to newly generated borders and preserves every
 *   original interior pixel bit-for-bit (0 diff).
 */
export async function runCanvasExpandWithLama(
  sourceCanvas: HTMLCanvasElement,
  expansion: CanvasExpandPadding,
  options: RunCanvasExpandInpaintOptions,
): Promise<{ canvas: HTMLCanvasElement; backend: LamaBackend }> {
  const { inpaint, onProgress, signal, featherPx = DEFAULT_EXPAND_FEATHER_PX } = options;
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
      onProgress?.(`Preparing Background Extend (one-time)...${pctSuffix}`, p.backend);
      return;
    }
    if (bandTotal && bandTotal > 1 && typeof bandIndex === 'number') {
      onProgress?.(`Extending background (${bandIndex + 1}/${bandTotal})...`, p.backend);
    } else {
      onProgress?.('Extending background...', p.backend);
    }
  };

  // Fast single-pass path when the full extended canvas fits within 512×512
  if (Math.max(outW, outH) <= 512) {
    const res = await inpaint(
      expandedCanvas,
      maskCanvas,
      (p) => forwardProgress(p),
      { signal },
    );
    finalizeExtendedBorder(res.canvas, sourceCanvas, expansion);
    return res;
  }

  // Per-edge-band path with smooth 2D distance-weighted corner & tile overlap blending
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const left = Math.max(0, Math.round(expansion.left));
  const top = Math.max(0, Math.round(expansion.top));
  const bands = buildEdgeBands(srcW, srcH, expansion);

  const pixelCount = outW * outH;
  const accumR = new Float32Array(pixelCount);
  const accumG = new Float32Array(pixelCount);
  const accumB = new Float32Array(pixelCount);
  const accumW = new Float32Array(pixelCount);

  let lastBackend: LamaBackend = 'wasm';

  for (let i = 0; i < bands.length; i += 1) {
    if (signal?.aborted) {
      const err = new Error('Background extend cancelled');
      err.name = 'AbortError';
      throw err;
    }
    const band = bands[i];
    const bandSrc = createSubCanvas(expandedCanvas, band.x, band.y, band.w, band.h);
    const bandMask = createSubCanvas(maskCanvas, band.x, band.y, band.w, band.h);

    const res = await inpaint(
      bandSrc,
      bandMask,
      (p) => forwardProgress(p, i, bands.length),
      { signal },
    );
    lastBackend = res.backend;

    const resCtx = res.canvas.getContext('2d', { willReadFrequently: true });
    if (!resCtx) continue;
    const resData = resCtx.getImageData(0, 0, res.canvas.width, res.canvas.height).data;

    for (let gy = band.fillY0; gy < band.fillY1; gy += 1) {
      const ly = gy - band.y;
      if (ly < 0 || ly >= res.canvas.height) continue;

      // Smooth tile-overlap weight along vertical axis
      let tileW = 1;
      if (band.axis === 'vertical') {
        if (band.fadeStart > 0 && gy - band.fillY0 < band.fadeStart) {
          tileW = Math.min(tileW, (gy - band.fillY0 + 1) / (band.fadeStart + 1));
        }
        if (band.fadeEnd > 0 && band.fillY1 - 1 - gy < band.fadeEnd) {
          tileW = Math.min(tileW, (band.fillY1 - gy) / (band.fadeEnd + 1));
        }
      }

      const sy = gy - top;
      const outY = sy < 0 ? -sy : sy >= srcH ? sy - (srcH - 1) : 0;

      for (let gx = band.fillX0; gx < band.fillX1; gx += 1) {
        const lx = gx - band.x;
        if (lx < 0 || lx >= res.canvas.width) continue;

        let weight = tileW;
        if (band.axis === 'horizontal') {
          if (band.fadeStart > 0 && gx - band.fillX0 < band.fadeStart) {
            weight = Math.min(weight, (gx - band.fillX0 + 1) / (band.fadeStart + 1));
          }
          if (band.fadeEnd > 0 && band.fillX1 - 1 - gx < band.fadeEnd) {
            weight = Math.min(weight, (band.fillX1 - gx) / (band.fadeEnd + 1));
          }
        }

        // Smooth 2D distance weighting in corner regions where horizontal & vertical bands overlap
        const sx = gx - left;
        const outX = sx < 0 ? -sx : sx >= srcW ? sx - (srcW - 1) : 0;
        if (outX > 0 && outY > 0) {
          const cornerWeight =
            band.axis === 'vertical'
              ? outX / (outX + outY)
              : outY / (outX + outY);
          weight *= Math.max(0.05, cornerWeight);
        }

        const rIdx = (ly * res.canvas.width + lx) * 4;
        const gIdx = gy * outW + gx;
        accumR[gIdx] += resData[rIdx] * weight;
        accumG[gIdx] += resData[rIdx + 1] * weight;
        accumB[gIdx] += resData[rIdx + 2] * weight;
        accumW[gIdx] += weight;
      }
    }
  }

  const workCanvas = document.createElement('canvas');
  workCanvas.width = outW;
  workCanvas.height = outH;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) {
    throw new Error('Unable to create working canvas for Background Extend.');
  }
  workCtx.drawImage(expandedCanvas, 0, 0);

  const workImg = workCtx.getImageData(0, 0, outW, outH);
  const workData = workImg.data;
  for (let i = 0; i < pixelCount; i += 1) {
    const w = accumW[i];
    if (w > 0) {
      const o = i * 4;
      workData[o] = Math.max(0, Math.min(255, Math.round(accumR[i] / w)));
      workData[o + 1] = Math.max(0, Math.min(255, Math.round(accumG[i] / w)));
      workData[o + 2] = Math.max(0, Math.min(255, Math.round(accumB[i] / w)));
      workData[o + 3] = 255;
    }
  }
  workCtx.putImageData(workImg, 0, 0);

  // Add subtle grain matching on extended borders + exact 0-diff interior restore
  finalizeExtendedBorder(workCanvas, sourceCanvas, expansion);

  return { canvas: workCanvas, backend: lastBackend };
}
