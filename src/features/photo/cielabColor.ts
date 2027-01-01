/**
 * Pure CIELAB color space and bilinear resampling utilities for DDColor-tiny colorization.
 *
 * Keeps fine detail crisp by extracting predicted chroma (a, b) at model resolution (e.g. 512x512),
 * bilinearly upscaling (a, b) to target working resolution, and compositing over the original
 * full-resolution luminance (L) channel in CIELAB.
 */

const SRGB_TO_LINEAR_LUT = new Float32Array(256);
for (let i = 0; i < 256; i += 1) {
  const s = i / 255;
  SRGB_TO_LINEAR_LUT[i] =
    s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

// D65 reference white point
const XN = 0.95047;
const YN = 1.0;
const ZN = 1.08883;
const EPSILON = 216 / 24389; // (6/29)^3 = 0.008856451679...
const KAPPA = 24389 / 27; // 903.296296...
const LAB_DELTA = 6 / 29;
const LAB_DELTA_SQ3 = 3 * LAB_DELTA * LAB_DELTA;
const LAB_OFFSET = 4 / 29;

function labF(t: number): number {
  return t > EPSILON ? Math.cbrt(t) : (KAPPA * t + 16) / 116;
}

function labInvF(t: number): number {
  return t > LAB_DELTA ? t * t * t : LAB_DELTA_SQ3 * (t - LAB_OFFSET);
}

function linearToSrgbByte(c: number): number {
  if (c <= 0) return 0;
  if (c >= 1) return 255;
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  const v = Math.round(s * 255);
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Convert an sRGB pixel (0..255) to CIELAB (L in [0, 100], a/b in ~[-128, 127]).
 */
export function srgbBytesToLab(
  rByte: number,
  gByte: number,
  bByte: number,
): [number, number, number] {
  const r = SRGB_TO_LINEAR_LUT[rByte & 0xff];
  const g = SRGB_TO_LINEAR_LUT[gByte & 0xff];
  const b = SRGB_TO_LINEAR_LUT[bByte & 0xff];

  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / XN;
  const y = (0.2126729 * r + 0.7151522 * g + 0.0721750 * b) / YN;
  const z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / ZN;

  const fx = labF(x);
  const fy = labF(y);
  const fz = labF(z);

  const L = 116 * fy - 16;
  const a = 500 * (fx - fy);
  const bLab = 200 * (fy - fz);
  return [L, a, bLab];
}

/**
 * Convert normalized sRGB float (0..1) to CIELAB (a, b) only.
 */
export function srgbFloatToLabAb(r01: number, g01: number, b01: number): [number, number] {
  const rc = r01 < 0 ? 0 : r01 > 1 ? 1 : r01;
  const gc = g01 < 0 ? 0 : g01 > 1 ? 1 : g01;
  const bc = b01 < 0 ? 0 : b01 > 1 ? 1 : b01;

  const r = rc <= 0.04045 ? rc / 12.92 : Math.pow((rc + 0.055) / 1.055, 2.4);
  const g = gc <= 0.04045 ? gc / 12.92 : Math.pow((gc + 0.055) / 1.055, 2.4);
  const b = bc <= 0.04045 ? bc / 12.92 : Math.pow((bc + 0.055) / 1.055, 2.4);

  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / XN;
  const y = (0.2126729 * r + 0.7151522 * g + 0.0721750 * b) / YN;
  const z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / ZN;

  const fx = labF(x);
  const fy = labF(y);
  const fz = labF(z);
  return [500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * Convert CIELAB (L, a, b) back to clamped sRGB bytes (0..255).
 */
export function labToSrgbBytes(L: number, a: number, bLab: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - bLab / 200;

  const x = XN * labInvF(fx);
  const y = YN * (L > KAPPA * EPSILON ? fy * fy * fy : L / KAPPA);
  const z = ZN * labInvF(fz);

  const rLin = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const gLin = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z;
  const bLin = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

  return [linearToSrgbByte(rLin), linearToSrgbByte(gLin), linearToSrgbByte(bLin)];
}

/**
 * Deterministic bilinear resize of RGBA Uint8ClampedArray (works identically in Web Workers
 * without OffscreenCanvas color-space discrepancies).
 */
export function resizeRgbaBilinear(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8ClampedArray {
  if (srcW === dstW && srcH === dstH) {
    return new Uint8ClampedArray(src);
  }
  const dst = new Uint8ClampedArray(dstW * dstH * 4);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y += 1) {
    const sy = Math.max(0, Math.min(srcH - 1, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const ty = sy - y0;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = y * dstW;

    for (let x = 0; x < dstW; x += 1) {
      const sx = Math.max(0, Math.min(srcW - 1, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const tx = sx - x0;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const i00 = (row0 + x0) * 4;
      const i10 = (row0 + x1) * 4;
      const i01 = (row1 + x0) * 4;
      const i11 = (row1 + x1) * 4;
      const di = (dstRow + x) * 4;

      dst[di] = Math.round(src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11);
      dst[di + 1] = Math.round(
        src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11,
      );
      dst[di + 2] = Math.round(
        src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11,
      );
      dst[di + 3] = Math.round(
        src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11,
      );
    }
  }
  return dst;
}

/**
 * Convert an sRGB pixel to its neutral grayscale sRGB equivalent via CIELAB (L, 0, 0) -> sRGB [0..1].
 * Matches DDColor's canonical preprocessing so yellowed/sepia archival photos get clean neutral luminance input.
 */
export function srgbBytesToNeutralLumaFloat01(rByte: number, gByte: number, bByte: number): number {
  const r = SRGB_TO_LINEAR_LUT[rByte & 0xff];
  const g = SRGB_TO_LINEAR_LUT[gByte & 0xff];
  const b = SRGB_TO_LINEAR_LUT[bByte & 0xff];
  const y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b;
  const clamped = y < 0 ? 0 : y > 1 ? 1 : y;
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

/**
 * Bilinearly upscale predicted CIELAB chroma planes (predA, predB) from (predW x predH)
 * to (targetW x targetH) and composite over the original full-resolution CIELAB L channel.
 *
 * - `intensityPct` (0..100): blends predicted chroma with original chroma (100 = full colorization).
 * - `vibrancePct` (0..100): chroma multiplier (50 = 1.0x neutral, 0 = 0.5x subtle, 100 = 1.5x vivid).
 */
export function compositeChromaOverOriginalL(
  origRgba: Uint8ClampedArray,
  targetW: number,
  targetH: number,
  predA: Float32Array,
  predB: Float32Array,
  predW: number,
  predH: number,
  intensityPct: number,
  vibrancePct: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(targetW * targetH * 4);
  const mix = Math.max(0, Math.min(1, intensityPct / 100));
  const chromaScale = 0.5 + Math.max(0, Math.min(100, vibrancePct)) / 100; // 0.5 .. 1.5 (50 -> 1.0)

  if (mix <= 0.001) {
    out.set(origRgba);
    return out;
  }

  const scaleX = predW / targetW;
  const scaleY = predH / targetH;

  for (let y = 0; y < targetH; y += 1) {
    const sy = Math.max(0, Math.min(predH - 1, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(predH - 1, y0 + 1);
    const ty = sy - y0;
    const pRow0 = y0 * predW;
    const pRow1 = y1 * predW;
    const dstRow = y * targetW;

    for (let x = 0; x < targetW; x += 1) {
      const sx = Math.max(0, Math.min(predW - 1, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(predW - 1, x0 + 1);
      const tx = sx - x0;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const p00 = pRow0 + x0;
      const p10 = pRow0 + x1;
      const p01 = pRow1 + x0;
      const p11 = pRow1 + x1;

      const aPred =
        (predA[p00] * w00 + predA[p10] * w10 + predA[p01] * w01 + predA[p11] * w11) * chromaScale;
      const bPred =
        (predB[p00] * w00 + predB[p10] * w10 + predB[p01] * w01 + predB[p11] * w11) * chromaScale;

      const di = (dstRow + x) * 4;
      const [L, aOrig, bOrig] = srgbBytesToLab(origRgba[di], origRgba[di + 1], origRgba[di + 2]);
      const aFinal = aOrig + (aPred - aOrig) * mix;
      const bFinal = bOrig + (bPred - bOrig) * mix;
      const [rOut, gOut, bOut] = labToSrgbBytes(L, aFinal, bFinal);

      out[di] = rOut;
      out[di + 1] = gOut;
      out[di + 2] = bOut;
      out[di + 3] = origRgba[di + 3];
    }
  }

  return out;
}
