/**
 * Lightcraft-style 3D Depth Relight renderer (zero extra AI models).
 *
 * Reuses the cached normalized Depth Anything V2 Float32Array depth map (0=far, 1=near),
 * reconstructs smooth screen-space surface normals (nx, ny, nz), and illuminates the scene
 * with a draggable virtual 3D point light in WebGL2 (with automatic Canvas2D CPU fallback).
 */

import type { DepthRelightState, RelightColorPreset } from '../../components/photo/types';
import { DEFAULT_DEPTH_RELIGHT, RELIGHT_COLOR_PRESETS } from '../../components/photo/types';

export type { DepthRelightState, RelightColorPreset };
export { DEFAULT_DEPTH_RELIGHT, RELIGHT_COLOR_PRESETS };

export interface RelightDepthMapInput {
  depth: Float32Array;
  width: number;
  height: number;
}

export interface RelightRenderOptions {
  /** Cap longest edge for interactive preview (default 1280px). Pass 0 for full source size. */
  maxDimension?: number;
  reuseCanvas?: HTMLCanvasElement | null;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return [1, 0.96, 0.89];
}

const VERT_SRC = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = vec2(pos.x, 1.0 - pos.y);
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler2D u_depth;
uniform vec2 u_depthTexel;
uniform vec2 u_aspect;
uniform vec3 u_lightPos;      // x, y in 0..1; z in 0..1.5
uniform vec3 u_lightColor;    // RGB 0..1
uniform float u_intensity;    // 0..1
uniform float u_radius;       // 0.1..1.0
uniform float u_ambient;      // -0.5..+0.5

float sampleDepthSmooth(vec2 uv) {
  vec2 d = u_depthTexel * 2.0;
  float c = texture(u_depth, uv).r * 2.0;
  c += texture(u_depth, uv + vec2(-d.x, 0.0)).r;
  c += texture(u_depth, uv + vec2(d.x, 0.0)).r;
  c += texture(u_depth, uv + vec2(0.0, -d.y)).r;
  c += texture(u_depth, uv + vec2(0.0, d.y)).r;
  return c / 6.0;
}

void main() {
  vec4 src = texture(u_image, v_uv);
  vec3 rgb = src.rgb;

  // 1. Reconstruct smooth screen-space 3D surface normal from depth gradients
  float dC = sampleDepthSmooth(v_uv);
  vec2 stepUv = u_depthTexel * 2.5;
  float dL = sampleDepthSmooth(v_uv - vec2(stepUv.x, 0.0));
  float dR = sampleDepthSmooth(v_uv + vec2(stepUv.x, 0.0));
  float dU = sampleDepthSmooth(v_uv - vec2(0.0, stepUv.y));
  float dD = sampleDepthSmooth(v_uv + vec2(0.0, stepUv.y));

  float gx = (dR - dL) * 4.2;
  float gy = (dD - dU) * 4.2;
  vec3 normal = normalize(vec3(-gx, -gy, 0.42));

  // 2. 3D light vector (aspect-corrected XY + depth plane Z)
  vec3 surfPos = vec3(v_uv.x * u_aspect.x, v_uv.y * u_aspect.y, dC);
  vec3 lightPos = vec3(u_lightPos.x * u_aspect.x, u_lightPos.y * u_aspect.y, u_lightPos.z);
  vec3 toLight = lightPos - surfPos;
  float dist = length(toLight);
  vec3 L = toLight / max(0.0001, dist);

  // 3. Smooth radial + depth-plane attenuation
  float rad = 0.22 + u_radius * 1.15;
  float atten = 1.0 / (1.0 + (dist / rad) * (dist / rad) * 2.8);
  float depthMatch = exp(-abs(dC - u_lightPos.z) * 1.45);
  float falloff = atten * (0.45 + 0.55 * depthMatch);

  // 4. Lambertian diffuse + subtle grazing rim light
  float ndotl = max(0.0, dot(normal, L));
  float rim = pow(clamp(1.0 - normal.z, 0.0, 1.0), 1.8) * max(0.0, dot(normalize(vec3(normal.xy, 0.0)), normalize(vec3(L.xy, 0.001))));
  float lightAmt = u_intensity * falloff * (0.28 + 0.92 * ndotl + 0.45 * rim);

  // 5. Ambient balance (dim or lift unlit background areas cleanly)
  float ambientScale = 1.0 + u_ambient * (1.0 - clamp(falloff * 1.35, 0.0, 1.0));
  vec3 lit = rgb * max(0.25, ambientScale);

  // 6. Add colored 3D light with soft filmic highlight shoulder
  vec3 added = (rgb * 0.72 + vec3(0.28)) * u_lightColor * lightAmt * 1.25;
  vec3 combined = lit + added;
  // Soft highlight compression so bright areas stay rich instead of harsh clipping
  combined = combined / (vec3(1.0) + max(vec3(0.0), combined - vec3(0.85)) * 0.55);

  outColor = vec4(clamp(combined, 0.0, 1.0), src.a);
}
`;

class WebGL2DepthRelightRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private imgTex: WebGLTexture | null = null;
  private depthTex: WebGLTexture | null = null;
  private lastDepthRef: Float32Array | null = null;
  private maxTexSize = 4096;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private initialized = false;
  private failed = false;

  private ensureInit(): boolean {
    if (this.failed) return false;
    if (this.initialized) {
      if (this.gl && !this.gl.isContextLost() && this.program) return true;
      this.failed = true;
      return false;
    }
    this.initialized = true;

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        antialias: false,
      });
      if (!gl || gl.isContextLost()) {
        this.failed = true;
        return false;
      }

      const compile = (type: number, src: string): WebGLShader | null => {
        const s = gl.createShader(type);
        if (!s) return null;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          gl.deleteShader(s);
          return null;
        }
        return s;
      };

      const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        this.failed = true;
        return false;
      }

      const program = gl.createProgram();
      if (!program) {
        this.failed = true;
        return false;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        this.failed = true;
        return false;
      }

      const imgTex = gl.createTexture();
      const depthTex = gl.createTexture();
      if (!imgTex || !depthTex) {
        this.failed = true;
        return false;
      }

      for (const tex of [imgTex, depthTex]) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }

      this.maxTexSize = Math.max(1024, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096);
      const names = [
        'u_image',
        'u_depth',
        'u_depthTexel',
        'u_aspect',
        'u_lightPos',
        'u_lightColor',
        'u_intensity',
        'u_radius',
        'u_ambient',
      ];
      for (const name of names) {
        this.uniforms[name] = gl.getUniformLocation(program, name);
      }

      this.canvas = canvas;
      this.gl = gl;
      this.program = program;
      this.imgTex = imgTex;
      this.depthTex = depthTex;
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  render(
    sourceCanvas: HTMLCanvasElement,
    depthMap: RelightDepthMapInput,
    state: DepthRelightState,
    targetW: number,
    targetH: number,
    outCanvas: HTMLCanvasElement,
  ): boolean {
    if (!this.ensureInit() || !this.gl || !this.canvas || !this.program || !this.imgTex || !this.depthTex) {
      return false;
    }
    const gl = this.gl;
    if (gl.isContextLost()) return false;

    const safeMax = Math.min(this.maxTexSize, 2560);
    const scale = Math.max(targetW, targetH) > safeMax ? safeMax / Math.max(targetW, targetH) : 1;
    const w = Math.max(1, Math.round(targetW * scale));
    const h = Math.max(1, Math.round(targetH * scale));

    try {
      let uploadSrc: HTMLCanvasElement = sourceCanvas;
      if (sourceCanvas.width !== w || sourceCanvas.height !== h) {
        const tmp = document.createElement('canvas');
        tmp.width = w;
        tmp.height = h;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.imageSmoothingEnabled = true;
          tctx.imageSmoothingQuality = 'high';
          tctx.drawImage(sourceCanvas, 0, 0, w, h);
          uploadSrc = tmp;
        }
      }

      if (this.canvas.width !== w) this.canvas.width = w;
      if (this.canvas.height !== h) this.canvas.height = h;

      gl.viewport(0, 0, w, h);
      gl.useProgram(this.program);

      while (gl.getError() !== gl.NO_ERROR) {
        // drain prior GL errors
      }

      // TEXTURE0: Source image
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadSrc);
      if (gl.getError() !== gl.NO_ERROR) return false;
      gl.uniform1i(this.uniforms.u_image, 0);

      // TEXTURE1: Depth map (upload only when depth Float32Array changes)
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
      if (this.lastDepthRef !== depthMap.depth) {
        const dw = Math.max(1, depthMap.width);
        const dh = Math.max(1, depthMap.height);
        const rgba = new Uint8Array(dw * dh * 4);
        const dArr = depthMap.depth;
        for (let i = 0; i < dw * dh; i += 1) {
          const v = Math.max(0, Math.min(255, Math.round((dArr[i] ?? 0) * 255)));
          const o = i * 4;
          rgba[o] = v;
          rgba[o + 1] = v;
          rgba[o + 2] = v;
          rgba[o + 3] = 255;
        }
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, dw, dh, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        if (gl.getError() !== gl.NO_ERROR) return false;
        this.lastDepthRef = depthMap.depth;
      }
      gl.uniform1i(this.uniforms.u_depth, 1);

      const maxDim = Math.max(w, h);
      const [lr, lg, lb] = hexToRgb01(state.lightColor);
      gl.uniform2f(this.uniforms.u_depthTexel, 1 / Math.max(1, depthMap.width), 1 / Math.max(1, depthMap.height));
      gl.uniform2f(this.uniforms.u_aspect, w / maxDim, h / maxDim);
      gl.uniform3f(
        this.uniforms.u_lightPos,
        Math.max(0, Math.min(1, state.lightX)),
        Math.max(0, Math.min(1, state.lightY)),
        (Math.max(0, Math.min(100, state.lightDepth)) / 100) * 1.25 + 0.08,
      );
      gl.uniform3f(this.uniforms.u_lightColor, lr, lg, lb);
      gl.uniform1f(this.uniforms.u_intensity, Math.max(0, Math.min(100, state.intensity)) / 100);
      gl.uniform1f(this.uniforms.u_radius, Math.max(10, Math.min(100, state.radius)) / 100);
      gl.uniform1f(this.uniforms.u_ambient, Math.max(-50, Math.min(50, state.ambientBalance)) / 100);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return false;

      if (outCanvas.width !== targetW) outCanvas.width = targetW;
      if (outCanvas.height !== targetH) outCanvas.height = targetH;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) return false;
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.clearRect(0, 0, targetW, targetH);
      outCtx.drawImage(this.canvas, 0, 0, targetW, targetH);
      return true;
    } catch {
      return false;
    }
  }
}

const webglRelightRenderer = new WebGL2DepthRelightRenderer();

function renderDepthRelightCanvas2DFallback(
  sourceCanvas: HTMLCanvasElement,
  depthMap: RelightDepthMapInput,
  state: DepthRelightState,
  targetW: number,
  targetH: number,
  outCanvas: HTMLCanvasElement,
): HTMLCanvasElement {
  if (outCanvas.width !== targetW) outCanvas.width = targetW;
  if (outCanvas.height !== targetH) outCanvas.height = targetH;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return outCanvas;
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);

  try {
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const data = imgData.data;
    const dw = Math.max(1, depthMap.width);
    const dh = Math.max(1, depthMap.height);
    const dArr = depthMap.depth;
    const [lr, lg, lb] = hexToRgb01(state.lightColor);
    const intensity = Math.max(0, Math.min(100, state.intensity)) / 100;
    const radius = 0.22 + (Math.max(10, Math.min(100, state.radius)) / 100) * 1.15;
    const ambient = Math.max(-50, Math.min(50, state.ambientBalance)) / 100;
    const lightZ = (Math.max(0, Math.min(100, state.lightDepth)) / 100) * 1.25 + 0.08;
    const maxDim = Math.max(targetW, targetH);
    const ax = targetW / maxDim;
    const ay = targetH / maxDim;
    const lx = state.lightX * ax;
    const ly = state.lightY * ay;

    for (let y = 0; y < targetH; y += 1) {
      const v = y / Math.max(1, targetH - 1);
      const dy = Math.min(dh - 1, Math.max(0, Math.round(v * (dh - 1))));
      const dyU = Math.max(0, dy - 1);
      const dyD = Math.min(dh - 1, dy + 1);
      const sy = v * ay;
      for (let x = 0; x < targetW; x += 1) {
        const u = x / Math.max(1, targetW - 1);
        const dx = Math.min(dw - 1, Math.max(0, Math.round(u * (dw - 1))));
        const dxL = Math.max(0, dx - 1);
        const dxR = Math.min(dw - 1, dx + 1);

        const dC = dArr[dy * dw + dx] ?? 0.5;
        const gx = ((dArr[dy * dw + dxR] ?? dC) - (dArr[dy * dw + dxL] ?? dC)) * 4.2;
        const gy = ((dArr[dyD * dw + dx] ?? dC) - (dArr[dyU * dw + dx] ?? dC)) * 4.2;
        const nLen = Math.hypot(-gx, -gy, 0.42) || 1;
        const nx = -gx / nLen;
        const ny = -gy / nLen;
        const nz = 0.42 / nLen;

        const tx = lx - u * ax;
        const ty = ly - sy;
        const tz = lightZ - dC;
        const dist = Math.hypot(tx, ty, tz) || 0.0001;
        const ndotl = Math.max(0, (nx * tx + ny * ty + nz * tz) / dist);
        const atten = 1 / (1 + (dist / radius) * (dist / radius) * 2.8);
        const depthMatch = Math.exp(-Math.abs(dC - lightZ) * 1.45);
        const falloff = atten * (0.45 + 0.55 * depthMatch);
        const lightAmt = intensity * falloff * (0.28 + 0.92 * ndotl);
        const ambScale = Math.max(0.25, 1 + ambient * (1 - Math.min(1, falloff * 1.35)));

        const idx = (y * targetW + x) * 4;
        const r0 = data[idx] / 255;
        const g0 = data[idx + 1] / 255;
        const b0 = data[idx + 2] / 255;

        const r1 = r0 * ambScale + (r0 * 0.72 + 0.28) * lr * lightAmt * 1.25;
        const g1 = g0 * ambScale + (g0 * 0.72 + 0.28) * lg * lightAmt * 1.25;
        const b1 = b0 * ambScale + (b0 * 0.72 + 0.28) * lb * lightAmt * 1.25;

        data[idx] = Math.max(0, Math.min(255, Math.round((r1 / (1 + Math.max(0, r1 - 0.85) * 0.55)) * 255)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round((g1 / (1 + Math.max(0, g1 - 0.85) * 0.55)) * 255)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round((b1 / (1 + Math.max(0, b1 - 0.85) * 0.55)) * 255)));
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Keep drawn source image intact
  }
  return outCanvas;
}

export function renderDepthRelightCanvas(
  sourceCanvas: HTMLCanvasElement,
  depthMap: RelightDepthMapInput,
  state: DepthRelightState,
  options?: RelightRenderOptions,
): HTMLCanvasElement {
  const maxDimension = options?.maxDimension ?? 1280;
  const rawW = Math.max(1, sourceCanvas.width);
  const rawH = Math.max(1, sourceCanvas.height);
  const scale =
    maxDimension > 0 && Math.max(rawW, rawH) > maxDimension
      ? maxDimension / Math.max(rawW, rawH)
      : 1;
  const targetW = Math.max(1, Math.round(rawW * scale));
  const targetH = Math.max(1, Math.round(rawH * scale));
  const out = options?.reuseCanvas ?? document.createElement('canvas');

  if (webglRelightRenderer.render(sourceCanvas, depthMap, state, targetW, targetH, out)) {
    return out;
  }
  return renderDepthRelightCanvas2DFallback(sourceCanvas, depthMap, state, targetW, targetH, out);
}
