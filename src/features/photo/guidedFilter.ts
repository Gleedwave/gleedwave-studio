/**
 * Fast O(N) Box / Integral-Image Guided Filter for `/photo` edge-aware mask refinement.
 *
 * Zero dependencies, memory-safe, and resolution-independent (O(N) regardless of radius).
 * Snaps soft neural masks (256×256 / 512×512) and Color/Luminance masks onto real
 * RGB pixel edges (hair strands, beard, clothing seams, horizons) without halos.
 */

export interface GuidedAlphaGrid {
  w: number;
  h: number;
  /** 0..255 alpha values row-major (length = w * h) */
  data: number[];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Compute O(N) 2D box mean using a Float64 summed-area table (integral image).
 */
function boxMean(src: Float32Array, w: number, h: number, radius: number, out: Float32Array): void {
  const r = Math.max(1, Math.round(radius));
  const stride = w + 1;
  const sat = new Float64Array((w + 1) * (h + 1));

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const srcOff = y * w;
    const curOff = (y + 1) * stride;
    const prevOff = y * stride;
    for (let x = 0; x < w; x++) {
      rowSum += src[srcOff + x];
      sat[curOff + x + 1] = sat[prevOff + x + 1] + rowSum;
    }
  }

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;
    const outOff = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum = sat[r1 + x1 + 1] - sat[r0 + x1 + 1] - sat[r1 + x0] + sat[r0 + x0];
      out[outOff + x] = sum / area;
    }
  }
}

/**
 * Bilinearly upsample/resample a float mask (0..1) to (dstW × dstH).
 */
function resampleFloat(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Float32Array {
  if (srcW === dstW && srcH === dstH) {
    return new Float32Array(src);
  }
  const dst = new Float32Array(dstW * dstH);
  for (let y = 0; y < dstH; y++) {
    const sy = dstH > 1 ? (y / (dstH - 1)) * (srcH - 1) : 0;
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < dstW; x++) {
      const sx = dstW > 1 ? (x / (dstW - 1)) * (srcW - 1) : 0;
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const fx = sx - x0;
      const v00 = src[y0 * srcW + x0] ?? 0;
      const v10 = src[y0 * srcW + x1] ?? 0;
      const v01 = src[y1 * srcW + x0] ?? 0;
      const v11 = src[y1 * srcW + x1] ?? 0;
      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      dst[y * dstW + x] = top + (bot - top) * fy;
    }
  }
  return dst;
}

/**
 * Single-channel O(N) Guided Filter: snaps `p` (0..1) onto guide `I` (0..1).
 */
function guidedFilterSingleChannel(
  I: Float32Array,
  p: Float32Array,
  w: number,
  h: number,
  radius: number,
  eps: number,
): Float32Array {
  const n = w * h;
  const meanI = new Float32Array(n);
  const meanP = new Float32Array(n);
  const II = new Float32Array(n);
  const IP = new Float32Array(n);
  const meanII = new Float32Array(n);
  const meanIP = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const iv = I[i];
    II[i] = iv * iv;
    IP[i] = iv * p[i];
  }

  boxMean(I, w, h, radius, meanI);
  boxMean(p, w, h, radius, meanP);
  boxMean(II, w, h, radius, meanII);
  boxMean(IP, w, h, radius, meanIP);

  // Reuse II and IP buffers for a and b to minimize allocations
  const a = II;
  const b = IP;
  for (let i = 0; i < n; i++) {
    const mI = meanI[i];
    const mP = meanP[i];
    const varI = Math.max(0, meanII[i] - mI * mI);
    const covIP = meanIP[i] - mI * mP;
    const ai = covIP / (varI + eps);
    a[i] = ai;
    b[i] = mP - ai * mI;
  }

  const meanA = meanII;
  const meanB = meanIP;
  boxMean(a, w, h, radius, meanA);
  boxMean(b, w, h, radius, meanB);

  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    q[i] = clamp01(meanA[i] * I[i] + meanB[i]);
  }
  return q;
}

/**
 * Fast RGB-Aware Guided Filter:
 * Snaps a low-res neural or range mask (`0..1` Float32Array) onto real RGB edges
 * in `guideImageData` using luminance + chroma-opponent guidance so both
 * luminance boundaries and isoluminant color boundaries stay razor-sharp.
 */
export function refineMaskWithGuidedFilter(
  lowResMask: Float32Array,
  lowW: number,
  lowH: number,
  guideImageData: ImageData,
  radius = 6,
  eps = 1.2e-3,
): Float32Array {
  const w = guideImageData.width;
  const h = guideImageData.height;
  const n = w * h;
  const rgba = guideImageData.data;

  const p = resampleFloat(lowResMask, lowW, lowH, w, h);

  // Build luminance guide I_luma and red-green / blue-yellow opponent guides
  const luma = new Float32Array(n);
  const rg = new Float32Array(n);
  const by = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4] / 255;
    const g = rgba[i * 4 + 1] / 255;
    const b = rgba[i * 4 + 2] / 255;
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    rg[i] = 0.5 + 0.5 * (r - g);
    by[i] = 0.5 + 0.5 * (b - 0.5 * (r + g));
  }

  // Pass 1: Luminance-guided snap (primary structural edges)
  const qLuma = guidedFilterSingleChannel(luma, p, w, h, radius, eps);
  // Pass 2: Subtle chroma-guided refinement (isoluminant clothing/sky/hair seams)
  const qRg = guidedFilterSingleChannel(rg, qLuma, w, h, Math.max(2, Math.round(radius * 0.65)), eps * 1.6);
  const qBy = guidedFilterSingleChannel(by, qRg, w, h, Math.max(2, Math.round(radius * 0.65)), eps * 1.6);

  return qBy;
}

/**
 * Helper: Extract a bounded guide ImageData from an HTMLImageElement or HTMLCanvasElement
 * at the target working resolution (e.g., maxDim = 256 for crisp edges & fast <12ms filtering).
 */
export function extractGuideImageData(
  source: HTMLImageElement | HTMLCanvasElement,
  maxDim = 256,
): ImageData | null {
  const natW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const natH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const scale = Math.min(1, maxDim / Math.max(1, natW, natH));
  const w = Math.max(32, Math.round(natW * scale));
  const h = Math.max(32, Math.round(natH * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  c.width = 0;
  c.height = 0;
  return imgData;
}

/**
 * Convert a 0..1 Float32Array refined mask into a GuidedAlphaGrid (0..255) + coverage.
 */
export function floatMaskToAlphaGrid(
  mask: Float32Array,
  w: number,
  h: number,
): { alphaGrid: GuidedAlphaGrid; coverage: number } {
  const data = new Array<number>(w * h);
  let active = 0;
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(clamp01(mask[i]) * 255);
    data[i] = v;
    if (v >= 28) active++;
  }
  return {
    alphaGrid: { w, h, data },
    coverage: active / Math.max(1, w * h),
  };
}
