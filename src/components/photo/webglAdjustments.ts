/**
 * Lightweight 100% client-side WebGL2 Fragment Shader Adjustment & 3D .cube LUT Engine.
 *
 * - Runs non-destructively on any HTMLImageElement / HTMLCanvasElement (never mutates original image).
 * - Uses native WebGL2 TEXTURE_3D hardware trilinear interpolation for Adobe/DaVinci `.cube` LUTs.
 * - Reuses a single WebGL2 context, compiled shader program, and cached 2D/3D textures for 60fps sliders.
 * - Gracefully falls back to Canvas2D CPU grading when WebGL2 is unavailable.
 */

import { sampleCubeLutRgb, type CubeLutData } from '../../lib/colorPresets';
import { applyColorGradingToImageData } from './colorEngine';
import {
  DEFAULT_ADJUSTMENTS,
  isNeutralAdjustments,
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
  // Fullscreen triangle covering [-1, 1] clip space with zero vertex buffers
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
uniform int u_hasLut;
uniform float u_lutSize;
uniform float u_lutIntensity;
uniform vec3 u_lutDomainMin;
uniform vec3 u_lutDomainMax;

// Lightroom-style normalized uniforms (-1..1 unless noted)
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
uniform float u_vignette;
uniform float u_grain;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z) * 2.0 - 1.0;
}

void main() {
  vec4 tex = texture(u_image, v_uv);
  vec3 rgb = tex.rgb;

  // 1. Exposure (photographic stops)
  if (abs(u_exposure) > 0.0001) {
    rgb *= exp2(u_exposure * 1.85);
  }

  // 2. White Balance (Temperature & Tint)
  if (abs(u_temperature) > 0.0001 || abs(u_tint) > 0.0001) {
    rgb.r += u_temperature * 0.16 + u_tint * 0.06;
    rgb.g -= u_tint * 0.12;
    rgb.b -= u_temperature * 0.16 - u_tint * 0.06;
  }

  // 3. Tone Recovery: Highlights, Shadows, Whites, Blacks
  float luma = dot(clamp(rgb, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
  if (abs(u_highlights) > 0.0001) {
    float hiMask = smoothstep(0.45, 1.0, luma);
    rgb += u_highlights * 0.35 * hiMask;
  }
  if (abs(u_shadows) > 0.0001) {
    float shMask = 1.0 - smoothstep(0.0, 0.55, luma);
    rgb += u_shadows * 0.35 * shMask;
  }
  if (abs(u_whites) > 0.0001) {
    float whMask = smoothstep(0.7, 1.0, luma);
    rgb += u_whites * 0.25 * whMask;
  }
  if (abs(u_blacks) > 0.0001) {
    float blMask = 1.0 - smoothstep(0.0, 0.3, luma);
    rgb += u_blacks * 0.25 * blMask;
  }

  // 4. Contrast around 0.5 midpoint
  if (abs(u_contrast) > 0.0001) {
    float c = u_contrast * 1.35;
    float factor = (1.0 + c) / max(0.05, 1.0 - c * 0.55);
    rgb = (rgb - 0.5) * factor + 0.5;
  }

  rgb = clamp(rgb, 0.0, 1.0);

  // 5. Vibrance (selective saturation protecting already-saturated colors)
  if (abs(u_vibrance) > 0.0001) {
    float maxC = max(rgb.r, max(rgb.g, rgb.b));
    float minC = min(rgb.r, min(rgb.g, rgb.b));
    float curSat = maxC - minC;
    float boost = u_vibrance * (1.0 - curSat) * 0.9;
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(lum), rgb, max(0.0, 1.0 + boost));
  }

  // 6. Saturation
  if (abs(u_saturation) > 0.0001) {
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(lum), rgb, max(0.0, 1.0 + u_saturation));
  }

  // 7. Fade (lifted black floor)
  if (u_fade > 0.0001) {
    float floorVal = u_fade * 0.22;
    rgb = rgb * (1.0 - floorVal) + floorVal;
  }

  // 8. Vignette
  if (abs(u_vignette) > 0.0001) {
    vec2 centered = v_uv * 2.0 - 1.0;
    float distSq = dot(centered, centered);
    float vig = smoothstep(0.32, 1.65, distSq) * u_vignette * 0.85;
    rgb *= clamp(1.0 - vig, 0.08, 1.45);
  }

  // 9. Deterministic Film Grain
  if (u_grain > 0.0001) {
    float n = hash12(gl_FragCoord.xy) * u_grain * 0.12;
    rgb += n;
  }

  rgb = clamp(rgb, 0.0, 1.0);

  // 10. Optional 3D .cube LUT lookup with hardware trilinear filtering
  if (u_hasLut == 1 && u_lutIntensity > 0.0001 && u_lutSize >= 2.0) {
    vec3 denom = max(u_lutDomainMax - u_lutDomainMin, vec3(0.0001));
    vec3 norm = clamp((rgb - u_lutDomainMin) / denom, 0.0, 1.0);
    float scale = (u_lutSize - 1.0) / u_lutSize;
    float offset = 0.5 / u_lutSize;
    vec3 lutCoord = norm * scale + offset;
    vec3 lutColor = texture(u_lut, lutCoord).rgb;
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
  readonly id = 'webgl2-lightroom-shader';
  readonly backend = 'webgl2' as const;

  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private imageTexture: WebGLTexture | null = null;
  private lutTexture: WebGLTexture | null = null;
  private uploadedLutKey: string | null = null;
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
      if (!imageTexture || !lutTexture) {
        this.supported = false;
        return false;
      }

      // Initialize 2D source image texture
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      // Initialize dummy 2x2x2 identity 3D LUT texture so sampler3D is always complete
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
        'u_hasLut',
        'u_lutSize',
        'u_lutIntensity',
        'u_lutDomainMin',
        'u_lutDomainMax',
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
        'u_vignette',
        'u_grain',
      ];
      for (const name of uniformNames) {
        this.uniforms[name] = gl.getUniformLocation(program, name);
      }

      this.canvas = canvas;
      this.gl = gl;
      this.program = program;
      this.imageTexture = imageTexture;
      this.lutTexture = lutTexture;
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

  /**
   * Renders the graded image non-destructively into a separate output 2D canvas
   * so multiple layers can coexist cleanly without overwriting the shared WebGL surface.
   */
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
      !this.lutTexture
    ) {
      return renderCanvas2DFallback(source, adj, cubeLut, lutIntensity, out);
    }

    const gl = this.gl;
    try {
      if (this.canvas.width !== width) this.canvas.width = width;
      if (this.canvas.height !== height) this.canvas.height = height;

      gl.viewport(0, 0, width, height);
      gl.useProgram(this.program);

      // Upload source image to TEXTURE0
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.imageTexture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform1i(this.uniforms.u_image, 0);

      // Optional 3D .cube LUT on TEXTURE1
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

      // Bind normalized Lightroom uniforms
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
      gl.uniform1f(this.uniforms.u_vignette, adj.vignette / 100);
      gl.uniform1f(this.uniforms.u_grain, adj.grain / 100);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Copy GPU output into the layer's independent 2D canvas (applying optional CSS blur)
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
    if (this.program) this.gl.deleteProgram(this.program);
    this.imageTexture = null;
    this.lutTexture = null;
    this.program = null;
    this.gl = null;
    this.canvas = null;
    this.uploadedLutKey = null;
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
