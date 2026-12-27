/**
 * PhotoCraft-grade 100% client-side WebGL2 Fragment Shader Adjustment & 3D .cube LUT Engine.
 *
 * - Runs non-destructively at 60fps on any HTMLImageElement / HTMLCanvasElement.
 * - Supports: Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Temperature, Tint,
 *   Vibrance, Saturation, Fade, Dehaze, Levels (Black/Mid/White), 1D Tone Curve LUT (RGB + R/G/B),
 *   8-channel HSL Color Mixer, Sharpen & Clarity (unsharp kernel), Noise Reduction,
 *   Vignette, Film Grain, Motion Blur, Glow/Bloom, Duotone, Sepia, Halftone, Pixelate,
 *   Invert, Grayscale, Chromatic Aberration, and WebGL2 TEXTURE_3D `.cube` LUTs.
 * - Automatically falls back to Canvas 2D CPU grading when WebGL2 is unavailable.
 */

import { sampleCubeLutRgb, type CubeLutData } from '../../lib/colorPresets';
import {
  applyColorGradingToImageData,
  buildToneCurveTextureBytes,
  hexToRgb01,
} from './colorEngine';
import {
  DEFAULT_ADJUSTMENTS,
  HSL_CHANNELS,
  isHslNeutral,
  isNeutralAdjustments,
  isToneCurveNeutral,
  type ActiveLutState,
  type ColorAdjustments,
} from './types';

export interface GradeRenderOptions {
  adjustments: ColorAdjustments;
  activeLut?: ActiveLutState | null;
}

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

out vec2 v_uv;

void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = vec2(pos.x, 1.0 - pos.y);
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler3D u_lut;
uniform sampler2D u_curveLut;
uniform vec2 u_texelSize;
uniform vec2 u_resolution;

uniform int u_hasLut;
uniform float u_lutSize;
uniform float u_lutIntensity;
uniform vec3 u_lutDomainMin;
uniform vec3 u_lutDomainMax;
uniform int u_hasCurve;
uniform int u_hasHsl;

// Light & Color
uniform float u_exposure;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_whites;
uniform float u_blacks;
uniform float u_temperature;
uniform float u_tint;
uniform float u_vibrance;
uniform float u_saturation;
uniform float u_fade;
uniform float u_dehaze;

// Detail
uniform float u_clarity;
uniform float u_sharpen;
uniform float u_sharpenRadius;
uniform float u_noiseReduction;

// Levels
uniform float u_levelsBlack;
uniform float u_levelsMid;
uniform float u_levelsWhite;

// 8-channel HSL mixer: (h, s, l) normalized
uniform vec3 u_hsl[8];

// Creative effects
uniform float u_vignette;
uniform float u_grain;
uniform float u_motionBlur;
uniform float u_glow;
uniform float u_duotone;
uniform vec3 u_duotoneDark;
uniform vec3 u_duotoneLight;
uniform float u_sepia;
uniform float u_halftone;
uniform float u_pixelate;
uniform float u_invert;
uniform float u_grayscale;
uniform float u_chromaticAberration;

const float HSL_CENTERS[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 230.0, 275.0, 320.0);

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z) * 2.0 - 1.0;
}

vec3 rgb2hsl(vec3 c) {
  float maxC = max(c.r, max(c.g, c.b));
  float minC = min(c.r, min(c.g, c.b));
  float l = (maxC + minC) * 0.5;
  float d = maxC - minC;
  if (d < 0.0001) return vec3(0.0, 0.0, l);
  float s = l > 0.5 ? d / max(0.0001, 2.0 - maxC - minC) : d / max(0.0001, maxC + minC);
  float h = 0.0;
  if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h * 60.0, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = fract(hsl.x / 360.0);
  float s = clamp(hsl.y, 0.0, 1.0);
  float l = clamp(hsl.z, 0.0, 1.0);
  if (s < 0.0001) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

void main() {
  vec2 uv = v_uv;

  // 0. Pixelate
  if (u_pixelate > 0.001) {
    float blockPx = max(2.0, u_pixelate * 36.0);
    vec2 grid = max(vec2(1.0), u_resolution / blockPx);
    uv = (floor(uv * grid) + 0.5) / grid;
  }

  vec4 tex = texture(u_image, uv);
  vec3 rgb = tex.rgb;

  // 1. Chromatic Aberration
  if (u_chromaticAberration > 0.001) {
    float shift = u_chromaticAberration * 14.0 * u_texelSize.x;
    rgb.r = texture(u_image, vec2(clamp(uv.x + shift, 0.0, 1.0), uv.y)).r;
    rgb.b = texture(u_image, vec2(clamp(uv.x - shift, 0.0, 1.0), uv.y)).b;
  }

  // 2. Motion Blur (directional horizontal)
  if (u_motionBlur > 0.001) {
    vec3 acc = rgb;
    float stepX = u_motionBlur * 0.45 * u_texelSize.x;
    for (int i = 1; i <= 4; i++) {
      float f = float(i) * 0.25;
      acc += texture(u_image, vec2(clamp(uv.x + stepX * f, 0.0, 1.0), uv.y)).rgb;
      acc += texture(u_image, vec2(clamp(uv.x - stepX * f, 0.0, 1.0), uv.y)).rgb;
    }
    rgb = acc / 9.0;
  }

  // 3. Noise Reduction & Sharpen / Clarity (3x3 neighborhood)
  if (u_noiseReduction > 0.001 || abs(u_clarity) > 0.001 || u_sharpen > 0.001) {
    vec2 rad = u_texelSize * max(1.0, u_sharpenRadius);
    vec3 n1 = texture(u_image, uv + vec2(-rad.x, 0.0)).rgb;
    vec3 n2 = texture(u_image, uv + vec2(rad.x, 0.0)).rgb;
    vec3 n3 = texture(u_image, uv + vec2(0.0, -rad.y)).rgb;
    vec3 n4 = texture(u_image, uv + vec2(0.0, rad.y)).rgb;
    vec3 avg = (n1 + n2 + n3 + n4 + rgb * 2.0) / 6.0;

    if (u_noiseReduction > 0.001) {
      float edge = 1.0 - smoothstep(0.02, 0.22, length(rgb - avg));
      rgb = mix(rgb, avg, u_noiseReduction * 0.72 * edge);
    }

    float sharpAmt = u_clarity * 1.15 + u_sharpen * 2.1;
    if (abs(sharpAmt) > 0.001) {
      rgb = rgb + (rgb - avg) * sharpAmt;
    }
  }

  // 4. Exposure
  if (abs(u_exposure) > 0.0001) {
    rgb *= exp2(u_exposure * 1.85);
  }

  // 5. Dehaze
  if (abs(u_dehaze) > 0.0001) {
    rgb -= u_dehaze * 0.06;
  }

  // 6. White Balance (Temperature & Tint)
  if (abs(u_temperature) > 0.0001 || abs(u_tint) > 0.0001) {
    rgb.r += u_temperature * 0.16 + u_tint * 0.06;
    rgb.g -= u_tint * 0.12;
    rgb.b -= u_temperature * 0.16 - u_tint * 0.06;
  }

  // 7. Tone Recovery: Highlights, Shadows, Whites, Blacks
  float luma = dot(clamp(rgb, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
  if (abs(u_highlights) > 0.0001) {
    rgb += u_highlights * 0.35 * smoothstep(0.45, 1.0, luma);
  }
  if (abs(u_shadows) > 0.0001) {
    rgb += u_shadows * 0.35 * (1.0 - smoothstep(0.0, 0.55, luma));
  }
  if (abs(u_whites) > 0.0001) {
    rgb += u_whites * 0.25 * smoothstep(0.7, 1.0, luma);
  }
  if (abs(u_blacks) > 0.0001) {
    rgb += u_blacks * 0.25 * (1.0 - smoothstep(0.0, 0.3, luma));
  }

  // 8. Contrast (+ Dehaze contrast boost)
  float effContrast = u_contrast + u_dehaze * 0.38;
  if (abs(effContrast) > 0.0001) {
    float c = effContrast * 1.35;
    float factor = (1.0 + c) / max(0.05, 1.0 - c * 0.55);
    rgb = (rgb - 0.5) * factor + 0.5;
  }

  // 9. Levels (Black / Mid Gamma / White)
  if (u_levelsBlack > 0.001 || u_levelsWhite < 0.999 || abs(u_levelsMid - 1.0) > 0.005) {
    float range = max(0.01, u_levelsWhite - u_levelsBlack);
    rgb = clamp((rgb - vec3(u_levelsBlack)) / range, 0.0, 1.0);
    rgb = pow(rgb, vec3(1.0 / max(0.15, u_levelsMid)));
  }

  rgb = clamp(rgb, 0.0, 1.0);

  // 10. Tone Curve 1D LUT (R, G, B then Master RGB in alpha)
  if (u_hasCurve == 1) {
    float cr = texture(u_curveLut, vec2(rgb.r, 0.5)).r;
    float cg = texture(u_curveLut, vec2(rgb.g, 0.5)).g;
    float cb = texture(u_curveLut, vec2(rgb.b, 0.5)).b;
    rgb.r = texture(u_curveLut, vec2(cr, 0.5)).a;
    rgb.g = texture(u_curveLut, vec2(cg, 0.5)).a;
    rgb.b = texture(u_curveLut, vec2(cb, 0.5)).a;
  }

  // 11. 8-Channel HSL Color Mixer
  if (u_hasHsl == 1) {
    vec3 hsl = rgb2hsl(rgb);
    if (hsl.y > 0.02) {
      float dh = 0.0;
      float ds = 0.0;
      float dl = 0.0;
      for (int i = 0; i < 8; i++) {
        float dist = abs(hsl.x - HSL_CENTERS[i]);
        if (dist > 180.0) dist = 360.0 - dist;
        float w = max(0.0, 1.0 - dist / 42.0);
        dh += u_hsl[i].x * 35.0 * w;
        ds += u_hsl[i].y * w;
        dl += u_hsl[i].z * 0.35 * w;
      }
      rgb = hsl2rgb(vec3(hsl.x + dh, clamp(hsl.y * (1.0 + ds), 0.0, 1.0), clamp(hsl.z + dl, 0.0, 1.0)));
    }
  }

  // 12. Vibrance (+ Dehaze vibrancy)
  float effVib = u_vibrance + u_dehaze * 0.22;
  if (abs(effVib) > 0.0001) {
    float maxC = max(rgb.r, max(rgb.g, rgb.b));
    float minC = min(rgb.r, min(rgb.g, rgb.b));
    float boost = effVib * (1.0 - (maxC - minC)) * 0.9;
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(lum), rgb, max(0.0, 1.0 + boost));
  }

  // 13. Saturation
  if (abs(u_saturation) > 0.0001) {
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(lum), rgb, max(0.0, 1.0 + u_saturation));
  }

  // 14. Glow / Bloom
  if (u_glow > 0.001) {
    float lum = dot(clamp(rgb, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
    float bloom = smoothstep(0.45, 1.0, lum) * u_glow * 0.45;
    rgb = 1.0 - (1.0 - clamp(rgb, 0.0, 1.0)) * (1.0 - bloom);
  }

  // 15. Sepia
  if (u_sepia > 0.001) {
    vec3 sep = vec3(
      dot(rgb, vec3(0.393, 0.769, 0.189)),
      dot(rgb, vec3(0.349, 0.686, 0.168)),
      dot(rgb, vec3(0.272, 0.534, 0.131))
    );
    rgb = mix(rgb, clamp(sep, 0.0, 1.0), u_sepia);
  }

  // 16. Grayscale
  if (u_grayscale > 0.001) {
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(rgb, vec3(lum), u_grayscale);
  }

  // 17. Duotone
  if (u_duotone > 0.001) {
    float lum = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    vec3 duo = mix(u_duotoneDark, u_duotoneLight, lum);
    rgb = mix(rgb, duo, u_duotone);
  }

  // 18. Invert
  if (u_invert > 0.001) {
    rgb = mix(rgb, 1.0 - rgb, u_invert);
  }

  // 19. Halftone dot screen
  if (u_halftone > 0.001) {
    vec2 cell = fract(gl_FragCoord.xy / 6.0) * 2.0 - 1.0;
    float lum = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    float dotVal = length(cell) < sqrt(1.0 - lum) * 1.15 ? 0.08 : 0.96;
    rgb = mix(rgb, vec3(dotVal), u_halftone);
  }

  // 20. Fade
  if (u_fade > 0.0001) {
    float floorVal = u_fade * 0.22;
    rgb = rgb * (1.0 - floorVal) + floorVal;
  }

  // 21. Vignette
  if (abs(u_vignette) > 0.0001) {
    vec2 centered = v_uv * 2.0 - 1.0;
    float distSq = dot(centered, centered);
    float vig = smoothstep(0.32, 1.65, distSq) * u_vignette * 0.85;
    rgb *= clamp(1.0 - vig, 0.08, 1.45);
  }

  // 22. Film Grain
  if (u_grain > 0.0001) {
    rgb += hash12(gl_FragCoord.xy) * u_grain * 0.12;
  }

  rgb = clamp(rgb, 0.0, 1.0);

  // 23. Optional 3D .cube LUT lookup
  if (u_hasLut == 1 && u_lutIntensity > 0.0001 && u_lutSize >= 2.0) {
    vec3 denom = max(u_lutDomainMax - u_lutDomainMin, vec3(0.0001));
    vec3 norm = clamp((rgb - u_lutDomainMin) / denom, 0.0, 1.0);
    float scale = (u_lutSize - 1.0) / u_lutSize;
    float offset = 0.5 / u_lutSize;
    vec3 lutColor = texture(u_lut, norm * scale + offset).rgb;
    rgb = mix(rgb, lutColor, clamp(u_lutIntensity, 0.0, 1.0));
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), tex.a);
}
`;

function getSourceDimensions(
  src: HTMLImageElement | HTMLCanvasElement,
): { width: number; height: number } {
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

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function packCubeLutToUint8(lut: CubeLutData): Uint8Array {
  const count = lut.size * lut.size * lut.size * 3;
  const bytes = new Uint8Array(count);
  const src = lut.table;
  for (let i = 0; i < count; i++) {
    const v = src[i] ?? 0;
    bytes[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  }
  return bytes;
}

export class WebGL2AdjustmentRenderer {
  readonly id = 'webgl2-photocraft-shader';
  readonly backend = 'webgl2' as const;

  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private imageTexture: WebGLTexture | null = null;
  private lutTexture: WebGLTexture | null = null;
  private curveTexture: WebGLTexture | null = null;
  private uploadedLutKey: string | null = null;
  private uploadedCurveKey: string | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private initialized = false;
  private supported: boolean | null = null;

  isSupported(): boolean {
    if (this.supported !== null) return this.supported;
    if (typeof document === 'undefined') {
      this.supported = false;
      return false;
    }
    this.ensureInit();
    return Boolean(this.supported);
  }

  private ensureInit(): boolean {
    if (this.initialized) return Boolean(this.gl && this.program);
    this.initialized = true;

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        antialias: false,
      });
      if (!gl) {
        this.supported = false;
        return false;
      }

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        this.supported = false;
        return false;
      }

      const program = gl.createProgram();
      if (!program) {
        this.supported = false;
        return false;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        this.supported = false;
        return false;
      }

      const imageTexture = gl.createTexture();
      const lutTexture = gl.createTexture();
      const curveTexture = gl.createTexture();
      if (!imageTexture || !lutTexture || !curveTexture) {
        this.supported = false;
        return false;
      }

      // Source image texture
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      // 1D Tone Curve LUT texture (256x1 RGBA)
      gl.bindTexture(gl.TEXTURE_2D, curveTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const identityCurve = buildToneCurveTextureBytes(undefined);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        256,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        identityCurve,
      );

      // Dummy 2x2x2 identity 3D LUT texture
      gl.bindTexture(gl.TEXTURE_3D, lutTexture);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const identity2 = new Uint8Array([
        0, 0, 0, 255, 0, 0,
        0, 255, 0, 255, 255, 0,
        0, 0, 255, 255, 0, 255,
        0, 255, 255, 255, 255, 255,
      ]);
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGB8,
        2,
        2,
        2,
        0,
        gl.RGB,
        gl.UNSIGNED_BYTE,
        identity2,
      );

      const uniformNames = [
        'u_image',
        'u_lut',
        'u_curveLut',
        'u_texelSize',
        'u_resolution',
        'u_hasLut',
        'u_lutSize',
        'u_lutIntensity',
        'u_lutDomainMin',
        'u_lutDomainMax',
        'u_hasCurve',
        'u_hasHsl',
        'u_exposure',
        'u_contrast',
        'u_highlights',
        'u_shadows',
        'u_whites',
        'u_blacks',
        'u_temperature',
        'u_tint',
        'u_vibrance',
        'u_saturation',
        'u_fade',
        'u_dehaze',
        'u_clarity',
        'u_sharpen',
        'u_sharpenRadius',
        'u_noiseReduction',
        'u_levelsBlack',
        'u_levelsMid',
        'u_levelsWhite',
        'u_hsl',
        'u_vignette',
        'u_grain',
        'u_motionBlur',
        'u_glow',
        'u_duotone',
        'u_duotoneDark',
        'u_duotoneLight',
        'u_sepia',
        'u_halftone',
        'u_pixelate',
        'u_invert',
        'u_grayscale',
        'u_chromaticAberration',
      ];
      for (const name of uniformNames) {
        this.uniforms[name] = gl.getUniformLocation(program, name);
      }

      this.canvas = canvas;
      this.gl = gl;
      this.program = program;
      this.imageTexture = imageTexture;
      this.lutTexture = lutTexture;
      this.curveTexture = curveTexture;
      this.supported = true;
      return true;
    } catch {
      this.supported = false;
      return false;
    }
  }

  private uploadLutIfNeeded(lut: CubeLutData, cacheKey: string) {
    if (!this.gl || !this.lutTexture || this.uploadedLutKey === cacheKey) return;
    const gl = this.gl;
    const bytes = packCubeLutToUint8(lut);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGB8,
      lut.size,
      lut.size,
      lut.size,
      0,
      gl.RGB,
      gl.UNSIGNED_BYTE,
      bytes,
    );
    this.uploadedLutKey = cacheKey;
  }

  process(
    source: HTMLImageElement | HTMLCanvasElement,
    adjustments: ColorAdjustments,
    targetCanvas?: HTMLCanvasElement,
    activeLut?: ActiveLutState | null,
  ): HTMLCanvasElement {
    const { width, height } = getSourceDimensions(source);
    const out = targetCanvas ?? document.createElement('canvas');
    if (out.width !== width) out.width = width;
    if (out.height !== height) out.height = height;

    const adj: ColorAdjustments = { ...DEFAULT_ADJUSTMENTS, ...adjustments };
    const cubeLut = activeLut?.cubeLut ?? null;
    const lutIntensity = activeLut ? Math.max(0, Math.min(1, activeLut.intensity / 100)) : 0;

    if (
      !this.ensureInit() ||
      !this.gl ||
      !this.canvas ||
      !this.program ||
      !this.imageTexture ||
      !this.lutTexture ||
      !this.curveTexture
    ) {
      return renderCanvas2DFallback(source, adj, cubeLut, lutIntensity, out);
    }

    const gl = this.gl;
    try {
      if (this.canvas.width !== width) this.canvas.width = width;
      if (this.canvas.height !== height) this.canvas.height = height;

      gl.viewport(0, 0, width, height);
      gl.useProgram(this.program);

      // TEXTURE0: Source image
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.imageTexture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform1i(this.uniforms.u_image, 0);

      // TEXTURE1: 3D .cube LUT
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
      gl.uniform1i(this.uniforms.u_lut, 1);

      if (cubeLut && lutIntensity > 0.0001) {
        const key = `${activeLut?.id ?? cubeLut.title}:${cubeLut.size}:${cubeLut.table.length}`;
        this.uploadLutIfNeeded(cubeLut, key);
        gl.uniform1i(this.uniforms.u_hasLut, 1);
        gl.uniform1f(this.uniforms.u_lutSize, cubeLut.size);
        gl.uniform1f(this.uniforms.u_lutIntensity, lutIntensity);
        gl.uniform3fv(this.uniforms.u_lutDomainMin, cubeLut.domainMin);
        gl.uniform3fv(this.uniforms.u_lutDomainMax, cubeLut.domainMax);
      } else {
        gl.uniform1i(this.uniforms.u_hasLut, 0);
        gl.uniform1f(this.uniforms.u_lutSize, 2);
        gl.uniform1f(this.uniforms.u_lutIntensity, 0);
        gl.uniform3f(this.uniforms.u_lutDomainMin, 0, 0, 0);
        gl.uniform3f(this.uniforms.u_lutDomainMax, 1, 1, 1);
      }

      // TEXTURE2: 1D Tone Curve LUT
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.curveTexture);
      gl.uniform1i(this.uniforms.u_curveLut, 2);
      const hasCurve = !isToneCurveNeutral(adj.toneCurve);
      gl.uniform1i(this.uniforms.u_hasCurve, hasCurve ? 1 : 0);
      if (hasCurve && adj.toneCurve) {
        const curveKey = JSON.stringify(adj.toneCurve);
        if (curveKey !== this.uploadedCurveKey) {
          const bytes = buildToneCurveTextureBytes(adj.toneCurve);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
          this.uploadedCurveKey = curveKey;
        }
      }

      // 8-Channel HSL uniform array
      const hasHsl = !isHslNeutral(adj.hsl);
      gl.uniform1i(this.uniforms.u_hasHsl, hasHsl ? 1 : 0);
      if (hasHsl && adj.hsl) {
        const flat = new Float32Array(24);
        HSL_CHANNELS.forEach((ch, idx) => {
          const v = adj.hsl?.[ch.id];
          flat[idx * 3] = (v?.h ?? 0) / 100;
          flat[idx * 3 + 1] = (v?.s ?? 0) / 100;
          flat[idx * 3 + 2] = (v?.l ?? 0) / 100;
        });
        gl.uniform3fv(this.uniforms.u_hsl, flat);
      }

      gl.uniform2f(this.uniforms.u_texelSize, 1 / width, 1 / height);
      gl.uniform2f(this.uniforms.u_resolution, width, height);

      gl.uniform1f(this.uniforms.u_exposure, adj.exposure / 100);
      gl.uniform1f(this.uniforms.u_contrast, adj.contrast / 100);
      gl.uniform1f(this.uniforms.u_highlights, adj.highlights / 100);
      gl.uniform1f(this.uniforms.u_shadows, adj.shadows / 100);
      gl.uniform1f(this.uniforms.u_whites, adj.whites / 100);
      gl.uniform1f(this.uniforms.u_blacks, adj.blacks / 100);
      gl.uniform1f(this.uniforms.u_temperature, adj.temperature / 100);
      gl.uniform1f(this.uniforms.u_tint, adj.tint / 100);
      gl.uniform1f(this.uniforms.u_vibrance, adj.vibrance / 100);
      gl.uniform1f(this.uniforms.u_saturation, adj.saturation / 100);
      gl.uniform1f(this.uniforms.u_fade, adj.fade / 100);
      gl.uniform1f(this.uniforms.u_dehaze, (adj.dehaze ?? 0) / 100);

      gl.uniform1f(this.uniforms.u_clarity, (adj.clarity ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_sharpen, (adj.sharpen ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_sharpenRadius, adj.sharpenRadius ?? 1.5);
      gl.uniform1f(this.uniforms.u_noiseReduction, (adj.noiseReduction ?? 0) / 100);

      gl.uniform1f(this.uniforms.u_levelsBlack, (adj.levelsBlack ?? 0) / 255);
      gl.uniform1f(this.uniforms.u_levelsMid, adj.levelsMid ?? 1);
      gl.uniform1f(this.uniforms.u_levelsWhite, (adj.levelsWhite ?? 255) / 255);

      gl.uniform1f(this.uniforms.u_vignette, adj.vignette / 100);
      gl.uniform1f(this.uniforms.u_grain, adj.grain / 100);
      gl.uniform1f(this.uniforms.u_motionBlur, adj.motionBlur ?? 0);
      gl.uniform1f(this.uniforms.u_glow, (adj.glow ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_duotone, (adj.duotone ?? 0) / 100);
      const duoDark = hexToRgb01(adj.duotoneDark ?? '#0f172a', [0.06, 0.09, 0.16]);
      const duoLight = hexToRgb01(adj.duotoneLight ?? '#38bdf8', [0.22, 0.74, 0.97]);
      gl.uniform3f(this.uniforms.u_duotoneDark, duoDark[0], duoDark[1], duoDark[2]);
      gl.uniform3f(this.uniforms.u_duotoneLight, duoLight[0], duoLight[1], duoLight[2]);
      gl.uniform1f(this.uniforms.u_sepia, (adj.sepia ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_halftone, (adj.halftone ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_pixelate, (adj.pixelate ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_invert, (adj.invert ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_grayscale, (adj.grayscale ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_chromaticAberration, (adj.chromaticAberration ?? 0) / 100);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const outCtx = out.getContext('2d');
      if (outCtx) {
        outCtx.clearRect(0, 0, width, height);
        outCtx.filter = adj.blur > 0 ? `blur(${adj.blur.toFixed(1)}px)` : 'none';
        outCtx.drawImage(this.canvas, 0, 0, width, height);
        outCtx.filter = 'none';
      }
      return out;
    } catch {
      return renderCanvas2DFallback(source, adj, cubeLut, lutIntensity, out);
    }
  }

  dispose(): void {
    if (!this.gl) return;
    if (this.imageTexture) this.gl.deleteTexture(this.imageTexture);
    if (this.lutTexture) this.gl.deleteTexture(this.lutTexture);
    if (this.curveTexture) this.gl.deleteTexture(this.curveTexture);
    if (this.program) this.gl.deleteProgram(this.program);
    this.imageTexture = null;
    this.lutTexture = null;
    this.curveTexture = null;
    this.program = null;
    this.gl = null;
    this.canvas = null;
    this.uploadedLutKey = null;
    this.uploadedCurveKey = null;
    this.initialized = false;
  }
}

export function applyCubeLutToImageData(
  imageData: ImageData,
  cubeLut: CubeLutData,
  intensity: number,
): void {
  const { data } = imageData;
  const clamped = Math.max(0, Math.min(1, intensity));
  if (clamped <= 0.0001) return;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = sampleCubeLutRgb(
      data[i] / 255,
      data[i + 1] / 255,
      data[i + 2] / 255,
      cubeLut,
      clamped,
    );
    data[i] = Math.max(0, Math.min(255, Math.round(r * 255)));
    data[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
    data[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
  }
}

function renderCanvas2DFallback(
  source: HTMLImageElement | HTMLCanvasElement,
  adjustments: ColorAdjustments,
  cubeLut: CubeLutData | null,
  lutIntensity: number,
  out: HTMLCanvasElement,
): HTMLCanvasElement {
  const { width, height } = getSourceDimensions(source);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;
  ctx.clearRect(0, 0, width, height);
  ctx.filter = adjustments.blur > 0 ? `blur(${adjustments.blur.toFixed(1)}px)` : 'none';
  ctx.drawImage(source, 0, 0, width, height);
  ctx.filter = 'none';

  const nonBlur: ColorAdjustments = { ...adjustments, blur: 0 };
  const hasAdj = !isNeutralAdjustments(nonBlur);
  const hasLut = Boolean(cubeLut && lutIntensity > 0.0001);
  if (hasAdj || hasLut) {
    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      if (hasAdj) applyColorGradingToImageData(imgData, nonBlur);
      if (hasLut && cubeLut) {
        applyCubeLutToImageData(imgData, cubeLut, lutIntensity);
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Tainted canvas fallback
    }
  }
  return out;
}

export const webgl2AdjustmentRenderer = new WebGL2AdjustmentRenderer();
