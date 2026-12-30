import type { ImageDataLike } from '../color/colorPipeline.ts';

export interface ChromaKeyParams {
  enabled: boolean;
  /** Target screen color in 8-bit RGB `[0..255, 0..255, 0..255]` (default: broadcast green `[0, 177, 64]`). */
  keyColor: [number, number, number];
  /**
   * Inner chroma distance threshold in `[0, 1]`.
   * Pixels within this Cb/Cr distance of `keyColor` become fully transparent (`alpha = 0`).
   */
  similarity: number;
  /**
   * Edge softness width in `[0, 1]`.
   * Pixels between `similarity` and `similarity + smoothness` smoothly ramp from 0 to 1.
   */
  smoothness: number;
  /**
   * Despill strength in `[0, 1]`.
   * Suppresses green/blue screen bounce light on foreground edges.
   */
  spillSuppression: number;
}

export const DEFAULT_CHROMA_KEY: Readonly<ChromaKeyParams> = {
  enabled: true,
  keyColor: [0, 177, 64],
  similarity: 0.32,
  smoothness: 0.12,
  spillSuppression: 0.6,
};

export interface ApplyChromaKeyOptions {
  /** When true, mutates `imageData.data` in place instead of allocating a new buffer. */
  inPlace?: boolean;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function rgbToCbCr(r: number, g: number, b: number): [number, number] {
  const cb = -0.1146 * r - 0.3854 * g + 0.5 * b;
  const cr = 0.5 * r - 0.4542 * g - 0.0458 * b;
  return [cb, cr];
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/**
 * Computes the keying matte alpha in `[0, 1]` for a single normalized RGB pixel.
 * Returns `0` for background screen pixels, `1` for foreground pixels, and a smooth
 * Hermite transition in `(0, 1)` along the similarity/smoothness band.
 */
export function computeChromaMatte(
  r: number,
  g: number,
  b: number,
  params: ChromaKeyParams
): number {
  const [keyCb, keyCr] = rgbToCbCr(
    params.keyColor[0] / 255,
    params.keyColor[1] / 255,
    params.keyColor[2] / 255
  );
  const [cb, cr] = rgbToCbCr(r, g, b);
  const dist = Math.hypot(cb - keyCb, cr - keyCr);
  const sim = Math.max(0, params.similarity);
  const smooth = Math.max(0, params.smoothness);

  if (dist <= sim) return 0;
  if (smooth <= 0 || dist >= sim + smooth) return 1;
  return smoothstep01((dist - sim) / smooth);
}

/**
 * Applies YCbCr chroma keying (green/blue/custom screen) with smooth edge softness
 * and dominant-channel despill suppression to an RGBA pixel buffer.
 */
export function applyChromaKey(
  imageData: ImageDataLike,
  params: ChromaKeyParams,
  options: ApplyChromaKeyOptions = {}
): ImageDataLike {
  const { inPlace = false } = options;
  const src = imageData.data;

  if (!params.enabled) {
    if (inPlace) return imageData;
    return {
      width: imageData.width,
      height: imageData.height,
      data: new Uint8ClampedArray(src),
    };
  }

  const dst = inPlace ? src : new Uint8ClampedArray(src.length);
  const inv255 = 1 / 255;

  const keyR = params.keyColor[0] * inv255;
  const keyG = params.keyColor[1] * inv255;
  const keyB = params.keyColor[2] * inv255;
  const [keyCb, keyCr] = rgbToCbCr(keyR, keyG, keyB);

  const inner = Math.max(0, params.similarity);
  const smooth = Math.max(0, params.smoothness);
  const outer = inner + smooth;
  const invSmooth = smooth > 0 ? 1 / smooth : 0;
  const spill = clamp01(params.spillSuppression);

  // Determine dominant channel of the key color for targeted despill suppression
  const dominantChannel: 0 | 1 | 2 =
    keyG >= keyB && keyG >= keyR ? 1 : keyB > keyG && keyB >= keyR ? 2 : 0;

  for (let i = 0; i < src.length; i += 4) {
    let r = src[i] * inv255;
    let g = src[i + 1] * inv255;
    let b = src[i + 2] * inv255;
    const origAlpha = src[i + 3];

    const cb = -0.1146 * r - 0.3854 * g + 0.5 * b;
    const cr = 0.5 * r - 0.4542 * g - 0.0458 * b;
    const dist = Math.hypot(cb - keyCb, cr - keyCr);

    let matte: number;
    if (dist <= inner) {
      matte = 0;
    } else if (smooth <= 0 || dist >= outer) {
      matte = 1;
    } else {
      const t = (dist - inner) * invSmooth;
      matte = t * t * (3 - 2 * t);
    }

    // Despill suppression on retained foreground/edge pixels
    if (spill > 0 && matte > 0) {
      if (dominantChannel === 1) {
        const avgRB = 0.5 * (r + b);
        if (g > avgRB) {
          g -= (g - avgRB) * spill;
        }
      } else if (dominantChannel === 2) {
        const avgRG = 0.5 * (r + g);
        if (b > avgRG) {
          b -= (b - avgRG) * spill;
        }
      } else {
        const avgGB = 0.5 * (g + b);
        if (r > avgGB) {
          r -= (r - avgGB) * spill;
        }
      }
    }

    dst[i] = Math.round(clamp01(r) * 255);
    dst[i + 1] = Math.round(clamp01(g) * 255);
    dst[i + 2] = Math.round(clamp01(b) * 255);
    dst[i + 3] = Math.round(origAlpha * matte);
  }

  return inPlace
    ? imageData
    : {
        width: imageData.width,
        height: imageData.height,
        data: dst,
      };
}
