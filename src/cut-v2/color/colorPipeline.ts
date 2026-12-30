import { sampleLut } from './lutParser.ts';
import type { ParsedLut, Vec3 } from './lutParser.ts';

export interface ImageDataLike {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface ColorGrade {
  /** Exposure adjustment in EV stops (0 = neutral, +1 = 2x brighter, -1 = 0.5x). */
  exposure: number;
  /** White balance temperature shift in [-1, 1] (negative = cooler/blue, positive = warmer/amber). */
  temperature: number;
  /** White balance tint shift in [-1, 1] (negative = green, positive = magenta). */
  tint: number;
  /** Shadow offset per RGB channel (0 = neutral). */
  lift: Vec3;
  /** Midtone gamma per RGB channel (1 = neutral, >1 brightens midtones, <1 darkens). */
  gamma: Vec3;
  /** Highlight multiplier per RGB channel (1 = neutral). */
  gain: Vec3;
  /** Saturation multiplier (0 = Rec.709 grayscale, 1 = neutral, >1 = boosted). */
  saturation: number;
  /** Optional parsed `.cube` 1D/3D LUT applied at the end of the pipeline. */
  lut?: ParsedLut | null;
  /** Blend factor [0, 1] between graded RGB and LUT-mapped RGB (1 = full LUT). */
  lutIntensity: number;
}

export const DEFAULT_COLOR_GRADE: Readonly<ColorGrade> = {
  exposure: 0,
  temperature: 0,
  tint: 0,
  lift: [0, 0, 0],
  gamma: [1, 1, 1],
  gain: [1, 1, 1],
  saturation: 1,
  lut: null,
  lutIntensity: 1,
};

export interface ApplyColorGradeOptions {
  /** When true, mutates `imageData.data` in place instead of allocating a new buffer. */
  inPlace?: boolean;
}

const REC709_R = 0.2126;
const REC709_G = 0.7152;
const REC709_B = 0.0722;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function isVec3Equal(a: Vec3, b0: number, b1: number, b2: number): boolean {
  return a[0] === b0 && a[1] === b1 && a[2] === b2;
}

export function isIdentityGrade(grade: ColorGrade): boolean {
  const hasLut = grade.lut != null && grade.lutIntensity > 0;
  return (
    !hasLut &&
    grade.exposure === 0 &&
    grade.temperature === 0 &&
    grade.tint === 0 &&
    isVec3Equal(grade.lift, 0, 0, 0) &&
    isVec3Equal(grade.gamma, 1, 1, 1) &&
    isVec3Equal(grade.gain, 1, 1, 1) &&
    grade.saturation === 1
  );
}

/**
 * Applies the ordered cut-v2 color grade pipeline to RGBA ImageData on the CPU:
 * Exposure -> WB/Tint -> Lift/Gamma/Gain -> Saturation -> .cube LUT intensity blend.
 */
export function applyColorGrade(
  imageData: ImageDataLike,
  grade: ColorGrade,
  options: ApplyColorGradeOptions = {}
): ImageDataLike {
  const { inPlace = false } = options;
  const src = imageData.data;

  if (isIdentityGrade(grade)) {
    if (inPlace) return imageData;
    return {
      width: imageData.width,
      height: imageData.height,
      data: new Uint8ClampedArray(src),
    };
  }

  const dst = inPlace ? src : new Uint8ClampedArray(src.length);

  // Precompute per-frame constants outside the pixel loop
  const hasExposure = grade.exposure !== 0;
  const exposureMul = hasExposure ? Math.pow(2, grade.exposure) : 1;

  const hasWb = grade.temperature !== 0 || grade.tint !== 0;
  const wbR = Math.max(0, 1 + grade.temperature * 0.25 + grade.tint * 0.1);
  const wbG = Math.max(0, 1 - grade.tint * 0.2);
  const wbB = Math.max(0, 1 - grade.temperature * 0.25 + grade.tint * 0.1);

  const [liftR, liftG, liftB] = grade.lift;
  const [gainR, gainG, gainB] = grade.gain;
  const hasLiftGain =
    liftR !== 0 || liftG !== 0 || liftB !== 0 || gainR !== 1 || gainG !== 1 || gainB !== 1;

  const [gammaR, gammaG, gammaB] = grade.gamma;
  const hasGamma = gammaR !== 1 || gammaG !== 1 || gammaB !== 1;
  const invGammaR = 1 / Math.max(0.01, gammaR);
  const invGammaG = 1 / Math.max(0.01, gammaG);
  const invGammaB = 1 / Math.max(0.01, gammaB);

  const hasSaturation = grade.saturation !== 1;
  const sat = grade.saturation;

  const lut = grade.lut ?? null;
  const lutIntensity = lut ? clamp01(grade.lutIntensity) : 0;
  const hasLut = lut !== null && lutIntensity > 0;
  const lutScratch: Vec3 = [0, 0, 0];

  const inv255 = 1 / 255;

  for (let i = 0; i < src.length; i += 4) {
    let r = src[i] * inv255;
    let g = src[i + 1] * inv255;
    let b = src[i + 2] * inv255;

    // 1. Exposure
    if (hasExposure) {
      r *= exposureMul;
      g *= exposureMul;
      b *= exposureMul;
    }

    // 2. White Balance / Tint
    if (hasWb) {
      r *= wbR;
      g *= wbG;
      b *= wbB;
    }

    // 3. Lift / Gamma / Gain
    if (hasLiftGain) {
      r = Math.max(0, r * gainR + liftR);
      g = Math.max(0, g * gainG + liftG);
      b = Math.max(0, b * gainB + liftB);
    }
    if (hasGamma) {
      r = r > 0 ? Math.pow(r, invGammaR) : 0;
      g = g > 0 ? Math.pow(g, invGammaG) : 0;
      b = b > 0 ? Math.pow(b, invGammaB) : 0;
    }

    // 4. Saturation (Rec. 709 luma)
    if (hasSaturation) {
      const luma = REC709_R * r + REC709_G * g + REC709_B * b;
      r = luma + (r - luma) * sat;
      g = luma + (g - luma) * sat;
      b = luma + (b - luma) * sat;
    }

    // 5. .cube LUT intensity blend
    if (hasLut && lut !== null) {
      sampleLut(lut, r, g, b, lutScratch);
      r = r + (lutScratch[0] - r) * lutIntensity;
      g = g + (lutScratch[1] - g) * lutIntensity;
      b = b + (lutScratch[2] - b) * lutIntensity;
    }

    dst[i] = Math.round(clamp01(r) * 255);
    dst[i + 1] = Math.round(clamp01(g) * 255);
    dst[i + 2] = Math.round(clamp01(b) * 255);
    dst[i + 3] = src[i + 3];
  }

  return inPlace
    ? imageData
    : {
        width: imageData.width,
        height: imageData.height,
        data: dst,
      };
}
