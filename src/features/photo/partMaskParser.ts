/**
 * Lightweight 100% client-side People/Part & Object mask parser for `/photo`.
 *
 * Runs on a compact 96×96 downsampled Canvas2D buffer (< 15 ms, 0 network downloads,
 * 0 GPU memory risk) to generate soft-feathered alpha grids for:
 * - People Parts: Face, Eyes, Skin / Body, Hair, Clothes
 * - SlimSAM Object masks converted from HTMLCanvasElement
 */

export interface AlphaMaskGrid {
  w: number;
  h: number;
  /** 0..255 alpha values row-major (length = w * h) */
  data: number[];
}

export type PeoplePartMaskKind = 'face' | 'eyes' | 'skin-body' | 'hair' | 'clothes';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Separable 2-pass box blur on a 0..1 float buffer for soft feathered mask edges.
 */
function featherFloatGrid(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let cnt = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        sum += src[row + kx];
        cnt++;
      }
      tmp[row + x] = sum / Math.max(1, cnt);
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let sum = 0;
      let cnt = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      for (let ky = y0; ky <= y1; ky++) {
        sum += tmp[ky * w + x];
        cnt++;
      }
      dst[y * w + x] = sum / Math.max(1, cnt);
    }
  }

  return dst;
}

/**
 * Convert an HTMLCanvasElement mask (white RGB or non-zero alpha) to a compact AlphaMaskGrid.
 */
export function canvasMaskToAlphaGrid(
  maskCanvas: HTMLCanvasElement,
  maxDim = 96,
): AlphaMaskGrid {
  const srcW = Math.max(1, maskCanvas.width);
  const srcH = Math.max(1, maskCanvas.height);
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(16, Math.round(srcW * scale));
  const h = Math.max(16, Math.round(srcH * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  const data = new Array<number>(w * h).fill(0);
  if (!ctx) return { w, h, data };

  ctx.drawImage(maskCanvas, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) {
    const a = img[i * 4 + 3];
    const r = img[i * 4];
    data[i] = Math.round(Math.max(0, Math.min(255, (a / 255) * r)));
  }
  return { w, h, data };
}

/**
 * Compute a soft, chrominance + anatomy-aware part mask on a downsampled image canvas.
 */
export function computePeoplePartMaskGrid(
  source: HTMLImageElement | HTMLCanvasElement,
  kind: PeoplePartMaskKind,
  maxDim = 96,
): AlphaMaskGrid {
  const natW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const natH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const scale = Math.min(1, maxDim / Math.max(1, natW, natH));
  const w = Math.max(24, Math.round(natW * scale));
  const h = Math.max(24, Math.round(natH * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const empty = new Array<number>(w * h).fill(0);
  if (!ctx) return { w, h, data: empty };

  ctx.drawImage(source, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;

  // 1. Compute YCbCr skin probability + luminance per pixel
  const skinProb = new Float32Array(w * h);
  const luma = new Float32Array(w * h);
  let sumX = 0;
  let sumY = 0;
  let sumW = 0;

  for (let y = 0; y < h; y++) {
    const v = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / Math.max(1, w - 1);
      const idx = y * w + x;
      const r = rgba[idx * 4];
      const g = rgba[idx * 4 + 1];
      const b = rgba[idx * 4 + 2];

      const Y = 0.299 * r + 0.587 * g + 0.114 * b;
      const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      luma[idx] = Y / 255;

      // Soft YCbCr skin cluster (broadly inclusive across skin tones)
      const cbScore =
        smoothstep(74, 86, Cb) * (1 - smoothstep(124, 136, Cb));
      const crScore =
        smoothstep(130, 140, Cr) * (1 - smoothstep(170, 184, Cr));
      const yScore = smoothstep(32, 58, Y);
      const rawSkin = cbScore * crScore * yScore;
      skinProb[idx] = rawSkin;

      // Bias face-center estimation toward upper-center 75% of frame
      if (rawSkin > 0.35 && v < 0.72 && u > 0.12 && u < 0.88) {
        const upperBias = 1 - v * 0.45;
        const wt = rawSkin * upperBias;
        sumX += u * wt;
        sumY += v * wt;
        sumW += wt;
      }
    }
  }

  // Estimated face center & radii (graceful portrait fallback if no skin cluster)
  const hasSkin = sumW > w * h * 0.012;
  const faceCx = hasSkin ? clamp01(sumX / sumW) : 0.5;
  const faceCy = hasSkin ? clamp01(sumY / sumW) : 0.36;
  const faceRx = 0.14;
  const faceRy = 0.19;

  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const v = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / Math.max(1, w - 1);
      const idx = y * w + x;
      const sp = skinProb[idx];
      const lum = luma[idx];

      if (kind === 'face') {
        const d = Math.hypot((u - faceCx) / faceRx, (v - faceCy) / faceRy);
        const oval = 1 - smoothstep(0.65, 1.18, d);
        out[idx] = hasSkin ? oval * (0.35 + 0.65 * sp) : oval;
      } else if (kind === 'eyes') {
        // Two eye ovals sitting slightly above face center
        const eyeY = faceCy - faceRy * 0.14;
        const eyeDx = faceRx * 0.36;
        const eyeRx = faceRx * 0.24;
        const eyeRy = faceRy * 0.11;
        const dL = Math.hypot((u - (faceCx - eyeDx)) / eyeRx, (v - eyeY) / eyeRy);
        const dR = Math.hypot((u - (faceCx + eyeDx)) / eyeRx, (v - eyeY) / eyeRy);
        const eyeOval = Math.max(
          1 - smoothstep(0.5, 1.15, dL),
          1 - smoothstep(0.5, 1.15, dR),
        );
        // Emphasize darker iris/lash detail inside the eye region
        const detailBoost = 0.55 + 0.45 * (1 - smoothstep(0.25, 0.78, lum));
        out[idx] = clamp01(eyeOval * detailBoost);
      } else if (kind === 'skin-body') {
        const bodyOval =
          1 - smoothstep(0.55, 1.25, Math.hypot((u - faceCx) / 0.34, (v - (faceCy + 0.18)) / 0.48));
        out[idx] = hasSkin ? clamp01(sp * (0.45 + 0.55 * bodyOval)) : bodyOval;
      } else if (kind === 'hair') {
        // Crown & sides around upper face, excluding skin pixels
        const hairCy = faceCy - faceRy * 0.48;
        const outer =
          1 - smoothstep(0.65, 1.22, Math.hypot((u - faceCx) / (faceRx * 1.48), (v - hairCy) / (faceRy * 1.15)));
        const innerFace =
          1 - smoothstep(0.6, 1.0, Math.hypot((u - faceCx) / (faceRx * 0.85), (v - (faceCy + faceRy * 0.12)) / (faceRy * 0.85)));
        const nonSkin = 1 - sp * 0.85;
        const darkHairBoost = 0.45 + 0.55 * (1 - smoothstep(0.18, 0.72, lum));
        out[idx] = clamp01(outer * (1 - innerFace * 0.9) * nonSkin * darkHairBoost);
      } else if (kind === 'clothes') {
        // Torso/garment region below face/neck, excluding skin
        const torsoCy = Math.min(0.92, faceCy + faceRy * 1.75);
        const torso =
          1 - smoothstep(0.55, 1.2, Math.hypot((u - faceCx) / 0.32, (v - torsoCy) / 0.34));
        const belowChin = smoothstep(faceCy + faceRy * 0.55, faceCy + faceRy * 1.05, v);
        const nonSkin = 1 - sp * 0.82;
        out[idx] = clamp01(torso * belowChin * nonSkin);
      }
    }
  }

  const feathered = featherFloatGrid(out, w, h, kind === 'eyes' ? 1 : 2);
  const data = new Array<number>(w * h);
  for (let i = 0; i < w * h; i++) {
    data[i] = Math.round(clamp01(feathered[i]) * 255);
  }
  return { w, h, data };
}
