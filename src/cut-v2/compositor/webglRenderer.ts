import { sampleLut } from '../color/lutParser.ts';
import type { ParsedLut, Vec3 } from '../color/lutParser.ts';
import { DEFAULT_COLOR_GRADE, applyColorGrade } from '../color/colorPipeline.ts';
import type { ColorGrade } from '../color/colorPipeline.ts';
import { DEFAULT_CHROMA_KEY, applyChromaKey } from './chromaKey.ts';
import type { ChromaKeyParams } from './chromaKey.ts';
import { applyMask } from './masks.ts';
import type { MaskParams } from './masks.ts';

export type CubeLut = ParsedLut;

export type VideoFrameSource =
  | VideoFrame
  | ImageBitmap
  | HTMLVideoElement
  | HTMLImageElement
  | HTMLCanvasElement;

export interface VideoDenoiseParams {
  /** Denoise strength in [0, 100] (0 = off / zero extra taps). */
  strength: number;
  /** When true, only filters chroma (Cb/Cr) while preserving sharp luma detail. */
  chromaOnly: boolean;
}

export const DEFAULT_VIDEO_DENOISE: Readonly<VideoDenoiseParams> = {
  strength: 0,
  chromaOnly: false,
};

export interface RenderFrameOptions {
  grade?: ColorGrade;
  chromaKey?: ChromaKeyParams;
  mask?: MaskParams | null;
  videoDenoise?: VideoDenoiseParams;
}

export interface WebGLRendererOptions {
  /** Force the Canvas2D CPU fallback even when WebGL2 is available (useful for testing). */
  forceFallback?: boolean;
}

export interface VideoFrameRenderer {
  readonly backend: 'webgl2' | 'canvas2d';
  resize(width: number, height: number): void;
  setLut(lut: CubeLut | null): void;
  render(source: VideoFrameSource, params?: RenderFrameOptions): void;
  dispose(): void;
}

export interface PackedRenderUniforms {
  resolution: [number, number];
  // Real-time edge-preserving bilateral / chroma denoise
  denoiseStrength: number;
  denoiseChromaOnly: 0 | 1;
  // Chroma key
  chromaEnabled: number;
  keyCbCr: [number, number];
  chromaSimilarity: number;
  chromaSmoothness: number;
  chromaSpill: number;
  chromaDominantChannel: 0 | 1 | 2;
  // SDF Mask (0 = none, 1 = rect, 2 = ellipse)
  maskEnabled: number;
  maskType: 0 | 1 | 2;
  /** For rect: [cx, cy, hx, hy] in pixels. For ellipse: [cx, cy, rx, ry] in pixels. */
  maskGeom: [number, number, number, number];
  maskCornerRadiusPx: number;
  maskFeatherPx: number;
  maskInvert: number;
  maskOpacity: number;
  // Color grade
  exposureMul: number;
  wbMul: Vec3;
  lift: Vec3;
  invGamma: Vec3;
  gain: Vec3;
  saturation: number;
  // 3D LUT
  lutEnabled: number;
  lutSize: number;
  lutIntensity: number;
  lutDomainMin: Vec3;
  lutDomainMax: Vec3;
}

export interface PreparedLutTexture {
  format: 'rgba32f' | 'rgba8';
  size: number;
  data: Float32Array | Uint8Array;
}

export interface WebGLShaderCompilerContext {
  readonly VERTEX_SHADER: number;
  readonly FRAGMENT_SHADER: number;
  readonly COMPILE_STATUS: number;
  readonly LINK_STATUS: number;
  createShader(type: number): WebGLShader | null;
  shaderSource(shader: WebGLShader, source: string): void;
  compileShader(shader: WebGLShader): void;
  getShaderParameter(shader: WebGLShader, pname: number): unknown;
  getShaderInfoLog(shader: WebGLShader): string | null;
  deleteShader(shader: WebGLShader | null): void;
  createProgram(): WebGLProgram | null;
  attachShader(program: WebGLProgram, shader: WebGLShader): void;
  linkProgram(program: WebGLProgram): void;
  getProgramParameter(program: WebGLProgram, pname: number): unknown;
  getProgramInfoLog(program: WebGLProgram): string | null;
  deleteProgram(program: WebGLProgram | null): void;
}

export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
out vec2 vUv;

void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

/**
 * Single-pass GLSL ES 3.00 fragment shader executing in strict order:
 * Edge-Preserving Bilateral / Chroma Denoise (bypassed at 0)
 * -> Chroma Key (YCbCr + despill) -> SDF Mask (rect/ellipse + feather/invert/opacity)
 * -> Exposure -> WB/Tint -> Lift/Gamma/Gain -> Rec.709 Saturation -> 3D .cube LUT blend.
 */
export const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uFrameTex;
uniform sampler3D uLutTex;
uniform vec2 uResolution;

// 0. Real-Time Video Denoise (edge-preserving bilateral / chroma-only)
uniform float uDenoiseStrength;
uniform int uDenoiseChromaOnly;

// 1. Chroma Key
uniform int uChromaEnabled;
uniform vec2 uKeyCbCr;
uniform float uChromaSimilarity;
uniform float uChromaSmoothness;
uniform float uChromaSpill;
uniform int uChromaDominantChannel;

// 2. SDF Mask (1 = rect, 2 = ellipse)
uniform int uMaskEnabled;
uniform int uMaskType;
uniform vec4 uMaskGeom;
uniform float uMaskCornerRadius;
uniform float uMaskFeather;
uniform int uMaskInvert;
uniform float uMaskOpacity;

// 3-6. Color Grade
uniform float uExposureMul;
uniform vec3 uWbMul;
uniform vec3 uLift;
uniform vec3 uInvGamma;
uniform vec3 uGain;
uniform float uSaturation;

// 7. 3D .cube LUT
uniform int uLutEnabled;
uniform float uLutSize;
uniform float uLutIntensity;
uniform vec3 uLutDomainMin;
uniform vec3 uLutDomainMax;

float sdfRect(vec2 p, vec2 c, vec2 h, float r) {
  vec2 q = abs(p - c) - (h - vec2(r));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdfEllipse(vec2 p, vec2 c, vec2 r) {
  vec2 d = p - c;
  if (abs(r.x - r.y) < 1e-4) {
    return length(d) - r.x;
  }
  float k0 = length(d / r);
  if (k0 <= 1e-6) {
    return -min(r.x, r.y);
  }
  float k1 = length(d / (r * r));
  return (k0 * (k0 - 1.0)) / k1;
}

vec3 rgbToYCbCr709(vec3 c) {
  float y  =  0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  float cb = -0.1146 * c.r - 0.3854 * c.g + 0.5000 * c.b;
  float cr =  0.5000 * c.r - 0.4542 * c.g - 0.0458 * c.b;
  return vec3(y, cb, cr);
}

vec3 yCbCr709ToRgb(vec3 ycc) {
  float y = ycc.x;
  float cb = ycc.y;
  float cr = ycc.z;
  float r = y + 1.5748 * cr;
  float g = y - 0.1873 * cb - 0.4681 * cr;
  float b = y + 1.8556 * cb;
  return clamp(vec3(r, g, b), 0.0, 1.0);
}

vec3 applyBilateralDenoise(vec3 centerRgb, vec2 uv, vec2 texelSize, float strength, int chromaOnly) {
  float stepScale = mix(1.0, 1.75, strength);
  float sigmaR = mix(0.035, 0.22, strength);
  float invTwoSigmaR2 = 1.0 / max(2.0 * sigmaR * sigmaR, 1e-5);

  if (chromaOnly == 1) {
    vec3 centerYcc = rgbToYCbCr709(centerRgb);
    vec2 sumChroma = centerYcc.yz;
    float sumWeight = 1.0;

    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        if (dx == 0 && dy == 0) continue;
        vec2 offset = vec2(float(dx), float(dy)) * texelSize * stepScale;
        vec3 nRgb = texture(uFrameTex, clamp(uv + offset, vec2(0.0), vec2(1.0))).rgb;
        vec3 nYcc = rgbToYCbCr709(nRgb);
        float spatialW = (dx != 0 && dy != 0) ? 0.5 : 0.75;
        // Edge-preserving luma + chroma range weight
        float lumaDiff = nYcc.x - centerYcc.x;
        float chromaDiff = length(nYcc.yz - centerYcc.yz);
        float rangeW = exp(-(lumaDiff * lumaDiff * 2.5 + chromaDiff * chromaDiff) * invTwoSigmaR2);
        float w = spatialW * rangeW;
        sumChroma += nYcc.yz * w;
        sumWeight += w;
      }
    }
    vec2 cleanChroma = mix(centerYcc.yz, sumChroma / max(sumWeight, 1e-5), strength);
    return yCbCr709ToRgb(vec3(centerYcc.x, cleanChroma));
  }

  vec3 sumRgb = centerRgb;
  float sumWeight = 1.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) continue;
      vec2 offset = vec2(float(dx), float(dy)) * texelSize * stepScale;
      vec3 nRgb = texture(uFrameTex, clamp(uv + offset, vec2(0.0), vec2(1.0))).rgb;
      float spatialW = (dx != 0 && dy != 0) ? 0.5 : 0.75;
      vec3 diff = nRgb - centerRgb;
      float rangeW = exp(-dot(diff, diff) * invTwoSigmaR2);
      float w = spatialW * rangeW;
      sumRgb += nRgb * w;
      sumWeight += w;
    }
  }
  return mix(centerRgb, sumRgb / max(sumWeight, 1e-5), strength);
}

void main() {
  vec4 texel = texture(uFrameTex, vUv);
  vec3 rgb = texel.rgb;
  float alpha = texel.a;

  // 0. Real-Time Edge-Preserving Bilateral / Chroma Denoise (zero extra taps when 0)
  if (uDenoiseStrength > 0.001) {
    vec2 texelSize = 1.0 / max(uResolution, vec2(1.0));
    rgb = applyBilateralDenoise(rgb, vUv, texelSize, uDenoiseStrength, uDenoiseChromaOnly);
  }

  // 1. Chroma Key (Rec. 709 YCbCr distance + dominant-channel despill)
  if (uChromaEnabled == 1) {
    float cb = -0.1146 * rgb.r - 0.3854 * rgb.g + 0.5000 * rgb.b;
    float cr =  0.5000 * rgb.r - 0.4542 * rgb.g - 0.0458 * rgb.b;
    float dist = length(vec2(cb, cr) - uKeyCbCr);
    float matte = uChromaSmoothness > 0.0
      ? smoothstep(uChromaSimilarity, uChromaSimilarity + uChromaSmoothness, dist)
      : step(uChromaSimilarity, dist);

    if (uChromaSpill > 0.0 && matte > 0.0) {
      if (uChromaDominantChannel == 1) {
        float avgRB = 0.5 * (rgb.r + rgb.b);
        if (rgb.g > avgRB) rgb.g -= (rgb.g - avgRB) * uChromaSpill;
      } else if (uChromaDominantChannel == 2) {
        float avgRG = 0.5 * (rgb.r + rgb.g);
        if (rgb.b > avgRG) rgb.b -= (rgb.b - avgRG) * uChromaSpill;
      } else {
        float avgGB = 0.5 * (rgb.g + rgb.b);
        if (rgb.r > avgGB) rgb.r -= (rgb.r - avgGB) * uChromaSpill;
      }
    }
    alpha *= matte;
  }

  // 2. SDF Mask (rect / ellipse + feather / invert / opacity)
  if (uMaskEnabled == 1 && uMaskType > 0 && uMaskOpacity > 0.0) {
    vec2 px = vUv * uResolution;
    float d = 1e6;
    if (uMaskType == 1) {
      d = sdfRect(px, uMaskGeom.xy, uMaskGeom.zw, uMaskCornerRadius);
    } else if (uMaskType == 2) {
      d = sdfEllipse(px, uMaskGeom.xy, max(uMaskGeom.zw, vec2(1e-4)));
    }
    float maskAlpha = uMaskFeather > 0.0
      ? smoothstep(0.0, 1.0, clamp(0.5 - d / uMaskFeather, 0.0, 1.0))
      : (d <= 0.0 ? 1.0 : 0.0);
    if (uMaskInvert == 1) {
      maskAlpha = 1.0 - maskAlpha;
    }
    alpha *= mix(1.0, maskAlpha, uMaskOpacity);
  }

  // 3. Exposure
  rgb *= uExposureMul;

  // 4. White Balance / Tint
  rgb *= uWbMul;

  // 5. Lift / Gamma / Gain
  rgb = max(vec3(0.0), rgb * uGain + uLift);
  if (any(greaterThan(abs(uInvGamma - vec3(1.0)), vec3(1e-4)))) {
    rgb = pow(max(rgb, vec3(1e-6)), uInvGamma);
  }

  // 6. Rec. 709 Saturation
  if (abs(uSaturation - 1.0) > 1e-4) {
    float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(luma), rgb, uSaturation);
  }

  // 7. 3D .cube LUT blend (hardware trilinear filtering with half-texel inset)
  if (uLutEnabled == 1 && uLutIntensity > 0.0 && uLutSize >= 2.0) {
    vec3 span = max(uLutDomainMax - uLutDomainMin, vec3(1e-5));
    vec3 norm = clamp((rgb - uLutDomainMin) / span, 0.0, 1.0);
    vec3 coord = (0.5 / uLutSize) + norm * ((uLutSize - 1.0) / uLutSize);
    vec3 lutRgb = texture(uLutTex, coord).rgb;
    rgb = mix(rgb, lutRgb, uLutIntensity);
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
`;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Converts a parsed `.cube` LUT's float RGBA table into an 8-bit `RGBA8` `Uint8Array`
 * for GPUs that do not advertise `OES_texture_float_linear`.
 */
export function packLutToRgba8(lut: CubeLut): Uint8Array {
  const src = lut.data;
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i++) {
    out[i] = Math.round(clamp01(src[i]) * 255);
  }
  return out;
}

/**
 * Converts a 1D LUT into a compact `16×16×16` 3D lattice so both 1D and 3D `.cube`
 * files can execute on the single-pass `TEXTURE_3D` pipeline.
 */
function expand1DLutTo3D(lut: CubeLut, targetSize = 16): CubeLut {
  const data = new Float32Array(targetSize * targetSize * targetSize * 4);
  const maxIdx = targetSize - 1;
  const scratch: Vec3 = [0, 0, 0];

  for (let b = 0; b < targetSize; b++) {
    const nb = b / maxIdx;
    for (let g = 0; g < targetSize; g++) {
      const ng = g / maxIdx;
      for (let r = 0; r < targetSize; r++) {
        const nr = r / maxIdx;
        sampleLut(lut, nr, ng, nb, scratch);
        const offset = (b * targetSize * targetSize + g * targetSize + r) * 4;
        data[offset] = scratch[0];
        data[offset + 1] = scratch[1];
        data[offset + 2] = scratch[2];
        data[offset + 3] = 1.0;
      }
    }
  }

  return {
    title: lut.title,
    type: '3d',
    size: targetSize,
    domainMin: [0, 0, 0],
    domainMax: [1, 1, 1],
    data,
    channels: 4,
  };
}

/**
 * Formats a parsed `.cube` LUT for WebGL2 `TEXTURE_3D` upload, choosing `RGBA32F`
 * when `OES_texture_float_linear` is supported and `RGBA8` otherwise.
 */
export function prepareLutTextureData(
  lut: CubeLut,
  supportsFloatLinear: boolean
): PreparedLutTexture {
  const lut3d = lut.type === '3d' ? lut : expand1DLutTo3D(lut);
  if (supportsFloatLinear) {
    return {
      format: 'rgba32f',
      size: lut3d.size,
      data: lut3d.data,
    };
  }
  return {
    format: 'rgba8',
    size: lut3d.size,
    data: packLutToRgba8(lut3d),
  };
}

/**
 * Pure uniform packing helper mapping high-level cut-v2 color/VFX params to
 * GPU uniform values in exact shader order.
 */
export function packRenderUniforms(
  width: number,
  height: number,
  params: RenderFrameOptions = {},
  activeLut: CubeLut | null = null
): PackedRenderUniforms {
  const w = Math.max(1, width);
  const h = Math.max(1, height);

  const ck: ChromaKeyParams = params.chromaKey ?? { ...DEFAULT_CHROMA_KEY, enabled: false };
  const keyR = ck.keyColor[0] / 255;
  const keyG = ck.keyColor[1] / 255;
  const keyB = ck.keyColor[2] / 255;
  const keyCb = -0.1146 * keyR - 0.3854 * keyG + 0.5 * keyB;
  const keyCr = 0.5 * keyR - 0.4542 * keyG - 0.0458 * keyB;
  const dominantChannel: 0 | 1 | 2 =
    keyG >= keyB && keyG >= keyR ? 1 : keyB > keyG && keyB >= keyR ? 2 : 0;

  let maskEnabled = 0;
  let maskType: 0 | 1 | 2 = 0;
  let maskGeom: [number, number, number, number] = [0, 0, 0, 0];
  let maskCornerRadiusPx = 0;
  let maskFeatherPx = 0;
  let maskInvert = 0;
  let maskOpacity = 0;

  const mask = params.mask ?? null;
  if (mask && (mask.opacity ?? 1) > 0) {
    if (mask.shape.type === 'rect') {
      const hx = Math.max(0, mask.shape.width * w * 0.5);
      const hy = Math.max(0, mask.shape.height * h * 0.5);
      const rawR = Math.max(0, (mask.shape.cornerRadius ?? 0) * Math.min(w, h));
      maskEnabled = 1;
      maskType = 1;
      maskGeom = [mask.shape.x * w, mask.shape.y * h, hx, hy];
      maskCornerRadiusPx = Math.min(rawR, hx, hy);
    } else if (mask.shape.type === 'ellipse') {
      maskEnabled = 1;
      maskType = 2;
      maskGeom = [
        mask.shape.cx * w,
        mask.shape.cy * h,
        Math.max(0, mask.shape.rx * w),
        Math.max(0, mask.shape.ry * h),
      ];
    }
    maskFeatherPx = Math.max(0, mask.feather ?? 0);
    maskInvert = mask.invert ? 1 : 0;
    maskOpacity = clamp01(mask.opacity ?? 1);
  }

  const grade: ColorGrade = params.grade ?? DEFAULT_COLOR_GRADE;
  const exposureMul = Math.pow(2, grade.exposure);
  const wbMul: Vec3 = [
    Math.max(0, 1 + grade.temperature * 0.25 + grade.tint * 0.1),
    Math.max(0, 1 - grade.tint * 0.2),
    Math.max(0, 1 - grade.temperature * 0.25 + grade.tint * 0.1),
  ];
  const invGamma: Vec3 = [
    1 / Math.max(0.01, grade.gamma[0]),
    1 / Math.max(0.01, grade.gamma[1]),
    1 / Math.max(0.01, grade.gamma[2]),
  ];

  const lut = activeLut ?? grade.lut ?? null;
  const lutIntensity = lut ? clamp01(grade.lutIntensity) : 0;
  const lutEnabled = lut !== null && lutIntensity > 0 ? 1 : 0;
  const lutSize = lut ? (lut.type === '3d' ? lut.size : 16) : 2;
  const lutDomainMin: Vec3 = lut && lut.type === '3d' ? lut.domainMin : [0, 0, 0];
  const lutDomainMax: Vec3 = lut && lut.type === '3d' ? lut.domainMax : [1, 1, 1];

  const dn = params.videoDenoise ?? DEFAULT_VIDEO_DENOISE;
  const denoiseStrength = clamp01((Number.isFinite(dn.strength) ? dn.strength : 0) / 100);
  const denoiseChromaOnly: 0 | 1 = dn.chromaOnly ? 1 : 0;

  return {
    resolution: [w, h],
    denoiseStrength,
    denoiseChromaOnly,
    chromaEnabled: ck.enabled ? 1 : 0,
    keyCbCr: [keyCb, keyCr],
    chromaSimilarity: Math.max(0, ck.similarity),
    chromaSmoothness: Math.max(0, ck.smoothness),
    chromaSpill: clamp01(ck.spillSuppression),
    chromaDominantChannel: dominantChannel,
    maskEnabled,
    maskType,
    maskGeom,
    maskCornerRadiusPx,
    maskFeatherPx,
    maskInvert,
    maskOpacity,
    exposureMul,
    wbMul,
    lift: grade.lift,
    invGamma,
    gain: grade.gain,
    saturation: grade.saturation,
    lutEnabled,
    lutSize,
    lutIntensity,
    lutDomainMin,
    lutDomainMax,
  };
}

/**
 * Compiles a WebGL shader and cleans up on compilation failure.
 */
export function compileShader(
  gl: WebGLShaderCompilerContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Failed to allocate WebGL shader');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`WebGL shader compilation failed: ${log}`);
  }
  return shader;
}

/**
 * Compiles and links a WebGL program, releasing intermediate shaders and
 * cleaning up the program if linking fails.
 */
export function linkProgram(
  gl: WebGLShaderCompilerContext,
  vertexSource: string,
  fragmentSource: string
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  let fs: WebGLShader | null = null;
  const program = gl.createProgram();
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!program) {
      throw new Error('Failed to allocate WebGL program');
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? 'Unknown program link error';
      gl.deleteProgram(program);
      throw new Error(`WebGL program link failed: ${log}`);
    }
    return program;
  } finally {
    gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
  }
}

function createCanvas2DFallback(canvas: HTMLCanvasElement): VideoFrameRenderer {
  let ctx = canvas.getContext('2d', { willReadFrequently: true });
  let activeLut: CubeLut | null = null;
  let disposed = false;

  return {
    backend: 'canvas2d',

    resize(width: number, height: number): void {
      if (disposed) return;
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
    },

    setLut(lut: CubeLut | null): void {
      if (disposed) return;
      activeLut = lut;
    },

    render(source: VideoFrameSource, params: RenderFrameOptions = {}): void {
      if (disposed || !ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) return;

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(source, 0, 0, w, h);

      const ck = params.chromaKey;
      const mask = params.mask ?? null;
      const grade: ColorGrade = {
        ...(params.grade ?? DEFAULT_COLOR_GRADE),
        lut: activeLut ?? params.grade?.lut ?? null,
      };

      const needsPixels =
        Boolean(ck?.enabled) ||
        Boolean(mask && (mask.opacity ?? 1) > 0) ||
        grade.exposure !== 0 ||
        grade.temperature !== 0 ||
        grade.tint !== 0 ||
        grade.saturation !== 1 ||
        grade.lut !== null ||
        grade.lift[0] !== 0 ||
        grade.lift[1] !== 0 ||
        grade.lift[2] !== 0 ||
        grade.gamma[0] !== 1 ||
        grade.gamma[1] !== 1 ||
        grade.gamma[2] !== 1 ||
        grade.gain[0] !== 1 ||
        grade.gain[1] !== 1 ||
        grade.gain[2] !== 1;

      if (!needsPixels) return;

      const frame = ctx.getImageData(0, 0, w, h);
      if (ck?.enabled) {
        applyChromaKey(frame, ck, { inPlace: true });
      }
      if (mask && (mask.opacity ?? 1) > 0) {
        applyMask(frame, mask, { inPlace: true });
      }
      applyColorGrade(frame, grade, { inPlace: true });
      ctx.putImageData(frame, 0, 0);
    },

    dispose(): void {
      disposed = true;
      activeLut = null;
      ctx = null;
    },
  };
}

/**
 * Creates a single-pass WebGL2 video frame renderer with automatic Canvas2D
 * fallback when WebGL2 is unavailable or shader initialization fails.
 */
export function createWebGLRenderer(
  canvas: HTMLCanvasElement,
  options: WebGLRendererOptions = {}
): VideoFrameRenderer {
  if (options.forceFallback) {
    return createCanvas2DFallback(canvas);
  }

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
  });

  if (!gl) {
    return createCanvas2DFallback(canvas);
  }

  let program: WebGLProgram;
  try {
    program = linkProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);
  } catch {
    return createCanvas2DFallback(canvas);
  }

  const supportsFloatLinear = Boolean(gl.getExtension('OES_texture_float_linear'));

  // Full-screen quad VAO + VBO
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // Source frame TEXTURE_2D (unit 0)
  const frameTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, frameTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  // 3D .cube LUT TEXTURE_3D (unit 1) — initialize with 2x2x2 identity so sampler3D is always complete
  const lutTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_3D, lutTex);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const identityLutBytes = new Uint8Array([
    0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 0, 255,
    0, 0, 255, 255, 255, 0, 255, 255, 0, 255, 255, 255, 255, 255, 255, 255,
  ]);
  gl.texImage3D(
    gl.TEXTURE_3D,
    0,
    gl.RGBA8,
    2,
    2,
    2,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    identityLutBytes
  );

  // Cache uniform locations once
  const loc = {
    uFrameTex: gl.getUniformLocation(program, 'uFrameTex'),
    uLutTex: gl.getUniformLocation(program, 'uLutTex'),
    uResolution: gl.getUniformLocation(program, 'uResolution'),
    uDenoiseStrength: gl.getUniformLocation(program, 'uDenoiseStrength'),
    uDenoiseChromaOnly: gl.getUniformLocation(program, 'uDenoiseChromaOnly'),
    uChromaEnabled: gl.getUniformLocation(program, 'uChromaEnabled'),
    uKeyCbCr: gl.getUniformLocation(program, 'uKeyCbCr'),
    uChromaSimilarity: gl.getUniformLocation(program, 'uChromaSimilarity'),
    uChromaSmoothness: gl.getUniformLocation(program, 'uChromaSmoothness'),
    uChromaSpill: gl.getUniformLocation(program, 'uChromaSpill'),
    uChromaDominantChannel: gl.getUniformLocation(program, 'uChromaDominantChannel'),
    uMaskEnabled: gl.getUniformLocation(program, 'uMaskEnabled'),
    uMaskType: gl.getUniformLocation(program, 'uMaskType'),
    uMaskGeom: gl.getUniformLocation(program, 'uMaskGeom'),
    uMaskCornerRadius: gl.getUniformLocation(program, 'uMaskCornerRadius'),
    uMaskFeather: gl.getUniformLocation(program, 'uMaskFeather'),
    uMaskInvert: gl.getUniformLocation(program, 'uMaskInvert'),
    uMaskOpacity: gl.getUniformLocation(program, 'uMaskOpacity'),
    uExposureMul: gl.getUniformLocation(program, 'uExposureMul'),
    uWbMul: gl.getUniformLocation(program, 'uWbMul'),
    uLift: gl.getUniformLocation(program, 'uLift'),
    uInvGamma: gl.getUniformLocation(program, 'uInvGamma'),
    uGain: gl.getUniformLocation(program, 'uGain'),
    uSaturation: gl.getUniformLocation(program, 'uSaturation'),
    uLutEnabled: gl.getUniformLocation(program, 'uLutEnabled'),
    uLutSize: gl.getUniformLocation(program, 'uLutSize'),
    uLutIntensity: gl.getUniformLocation(program, 'uLutIntensity'),
    uLutDomainMin: gl.getUniformLocation(program, 'uLutDomainMin'),
    uLutDomainMax: gl.getUniformLocation(program, 'uLutDomainMax'),
  };

  gl.useProgram(program);
  gl.uniform1i(loc.uFrameTex, 0);
  gl.uniform1i(loc.uLutTex, 1);

  let activeLut: CubeLut | null = null;
  let disposed = false;

  return {
    backend: 'webgl2',

    resize(width: number, height: number): void {
      if (disposed) return;
      const w = Math.max(1, Math.floor(width));
      const h = Math.max(1, Math.floor(height));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    },

    setLut(lut: CubeLut | null): void {
      if (disposed) return;
      activeLut = lut;
      if (!lut) return;

      const prepared = prepareLutTextureData(lut, supportsFloatLinear);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, lutTex);
      if (prepared.format === 'rgba32f') {
        gl.texImage3D(
          gl.TEXTURE_3D,
          0,
          gl.RGBA32F,
          prepared.size,
          prepared.size,
          prepared.size,
          0,
          gl.RGBA,
          gl.FLOAT,
          prepared.data as Float32Array
        );
      } else {
        gl.texImage3D(
          gl.TEXTURE_3D,
          0,
          gl.RGBA8,
          prepared.size,
          prepared.size,
          prepared.size,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          prepared.data as Uint8Array
        );
      }
    },

    render(source: VideoFrameSource, params: RenderFrameOptions = {}): void {
      if (disposed) return;
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) return;

      // Upload active video frame to TEXTURE_2D (unit 0) preserving full RGB color space
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, frameTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

      const u = packRenderUniforms(w, h, params, activeLut);

      gl.viewport(0, 0, w, h);
      gl.useProgram(program);

      gl.uniform2f(loc.uResolution, u.resolution[0], u.resolution[1]);
      gl.uniform1f(loc.uDenoiseStrength, u.denoiseStrength);
      gl.uniform1i(loc.uDenoiseChromaOnly, u.denoiseChromaOnly);
      gl.uniform1i(loc.uChromaEnabled, u.chromaEnabled);
      gl.uniform2f(loc.uKeyCbCr, u.keyCbCr[0], u.keyCbCr[1]);
      gl.uniform1f(loc.uChromaSimilarity, u.chromaSimilarity);
      gl.uniform1f(loc.uChromaSmoothness, u.chromaSmoothness);
      gl.uniform1f(loc.uChromaSpill, u.chromaSpill);
      gl.uniform1i(loc.uChromaDominantChannel, u.chromaDominantChannel);

      gl.uniform1i(loc.uMaskEnabled, u.maskEnabled);
      gl.uniform1i(loc.uMaskType, u.maskType);
      gl.uniform4f(loc.uMaskGeom, u.maskGeom[0], u.maskGeom[1], u.maskGeom[2], u.maskGeom[3]);
      gl.uniform1f(loc.uMaskCornerRadius, u.maskCornerRadiusPx);
      gl.uniform1f(loc.uMaskFeather, u.maskFeatherPx);
      gl.uniform1i(loc.uMaskInvert, u.maskInvert);
      gl.uniform1f(loc.uMaskOpacity, u.maskOpacity);

      gl.uniform1f(loc.uExposureMul, u.exposureMul);
      gl.uniform3f(loc.uWbMul, u.wbMul[0], u.wbMul[1], u.wbMul[2]);
      gl.uniform3f(loc.uLift, u.lift[0], u.lift[1], u.lift[2]);
      gl.uniform3f(loc.uInvGamma, u.invGamma[0], u.invGamma[1], u.invGamma[2]);
      gl.uniform3f(loc.uGain, u.gain[0], u.gain[1], u.gain[2]);
      gl.uniform1f(loc.uSaturation, u.saturation);

      gl.uniform1i(loc.uLutEnabled, u.lutEnabled);
      gl.uniform1f(loc.uLutSize, u.lutSize);
      gl.uniform1f(loc.uLutIntensity, u.lutIntensity);
      gl.uniform3f(loc.uLutDomainMin, u.lutDomainMin[0], u.lutDomainMin[1], u.lutDomainMin[2]);
      gl.uniform3f(loc.uLutDomainMax, u.lutDomainMax[0], u.lutDomainMax[1], u.lutDomainMax[2]);

      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      activeLut = null;
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, null);
      gl.deleteTexture(frameTex);
      gl.deleteTexture(lutTex);
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
