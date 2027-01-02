/**
 * GPU-Accelerated Blend Mode Compositor Shaders (WebGPU WGSL + WebGL2 GLSL ES 3.00)
 * for Gleedwave Cut, modeled after Sportinger/MASterSelects.
 *
 * Supports 23 NLE / After Effects-style blend modes:
 * - Normal
 * - Darken: Darken, Multiply, Color Burn, Linear Burn
 * - Lighten: Lighten, Screen, Color Dodge, Add (Linear Dodge)
 * - Contrast: Overlay, Soft Light, Hard Light, Vivid Light, Linear Light, Pin Light
 * - Inversion: Difference, Exclusion, Subtract, Divide
 * - Component (HSL): Hue, Saturation, Color, Luminosity
 *
 * Designed so nested clip opacity, transforms, LUT/color grading, and mask passes
 * render cleanly into isolated layer surfaces before GPU blending onto the timeline stack.
 */

import { VIDEO_BLEND_MODES, blendModeToCanvasOp, type VideoBlendMode } from './types';

export type CompositorBackend = 'webgpu' | 'webgl2' | 'canvas2d';

/** Maps a VideoBlendMode id to its numeric shader constant. */
export function getBlendModeShaderId(mode?: VideoBlendMode): number {
  if (!mode || mode === 'normal') return 0;
  const spec = VIDEO_BLEND_MODES.find((m) => m.id === mode);
  return spec ? spec.shaderId : 0;
}

/**
 * WebGPU WGSL full-screen blend compositor shader (vertex + fragment).
 * Uses W3C Compositing & Blending Level 1 / After Effects math for all 23 modes.
 */
export const BLEND_COMPOSITOR_WGSL = /* wgsl */ `
struct Uniforms {
  blendMode: u32,
  opacity: f32,
  _pad0: f32,
  _pad1: f32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var baseTex: texture_2d<f32>;
@group(0) @binding(3) var layerTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vsMain(@builtin(vertex_index) idx: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0),
  );
  var uvs = array<vec2<f32>, 3>(
    vec2<f32>(0.0, 1.0),
    vec2<f32>(2.0, 1.0),
    vec2<f32>(0.0, -1.0),
  );
  var out: VsOut;
  out.pos = vec4<f32>(positions[idx], 0.0, 1.0);
  out.uv = uvs[idx];
  return out;
}

fn lum(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.3, 0.59, 0.11));
}

fn sat(c: vec3<f32>) -> f32 {
  return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

fn clipColor(col: vec3<f32>) -> vec3<f32> {
  var c = col;
  let l = lum(c);
  let n = min(min(c.r, c.g), c.b);
  let x = max(max(c.r, c.g), c.b);
  if (n < 0.0) {
    c = l + ((c - vec3<f32>(l)) * l) / max(l - n, 1e-5);
  }
  if (x > 1.0) {
    c = l + ((c - vec3<f32>(l)) * (1.0 - l)) / max(x - l, 1e-5);
  }
  return clamp(c, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn setLum(c: vec3<f32>, l: f32) -> vec3<f32> {
  let d = l - lum(c);
  return clipColor(c + vec3<f32>(d));
}

fn setSat(col: vec3<f32>, s: f32) -> vec3<f32> {
  var c = col;
  let minVal = min(min(c.r, c.g), c.b);
  let maxVal = max(max(c.r, c.g), c.b);
  let delta = maxVal - minVal;
  if (delta <= 1e-5) {
    return vec3<f32>(0.0);
  }
  c = (c - vec3<f32>(minVal)) * (s / delta);
  return c;
}

fn softLightCh(b: f32, s: f32) -> f32 {
  if (s <= 0.5) {
    return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  }
  var d: f32;
  if (b <= 0.25) {
    d = ((16.0 * b - 12.0) * b + 4.0) * b;
  } else {
    d = sqrt(max(b, 0.0));
  }
  return b + (2.0 * s - 1.0) * (d - b);
}

fn overlayCh(b: f32, s: f32) -> f32 {
  if (b < 0.5) {
    return 2.0 * b * s;
  }
  return 1.0 - 2.0 * (1.0 - b) * (1.0 - s);
}

fn colorDodgeCh(b: f32, s: f32) -> f32 {
  if (b <= 0.0) { return 0.0; }
  if (s >= 1.0) { return 1.0; }
  return min(1.0, b / max(1.0 - s, 1e-5));
}

fn colorBurnCh(b: f32, s: f32) -> f32 {
  if (b >= 1.0) { return 1.0; }
  if (s <= 0.0) { return 0.0; }
  return 1.0 - min(1.0, (1.0 - b) / max(s, 1e-5));
}

fn vividLightCh(b: f32, s: f32) -> f32 {
  if (s <= 0.5) {
    return colorBurnCh(b, 2.0 * s);
  }
  return colorDodgeCh(b, 2.0 * (s - 0.5));
}

fn pinLightCh(b: f32, s: f32) -> f32 {
  if (s <= 0.5) {
    return min(b, 2.0 * s);
  }
  return max(b, 2.0 * (s - 0.5));
}

fn applyBlend(b: vec3<f32>, s: vec3<f32>, mode: u32) -> vec3<f32> {
  switch (mode) {
    case 1u: { return min(b, s); } // darken
    case 2u: { return b * s; } // multiply
    case 3u: { return vec3<f32>(colorBurnCh(b.r, s.r), colorBurnCh(b.g, s.g), colorBurnCh(b.b, s.b)); } // color-burn
    case 4u: { return max(b + s - vec3<f32>(1.0), vec3<f32>(0.0)); } // linear-burn
    case 5u: { return max(b, s); } // lighten
    case 6u: { return vec3<f32>(1.0) - (vec3<f32>(1.0) - b) * (vec3<f32>(1.0) - s); } // screen
    case 7u: { return vec3<f32>(colorDodgeCh(b.r, s.r), colorDodgeCh(b.g, s.g), colorDodgeCh(b.b, s.b)); } // color-dodge
    case 8u: { return min(b + s, vec3<f32>(1.0)); } // add
    case 9u: { return vec3<f32>(overlayCh(b.r, s.r), overlayCh(b.g, s.g), overlayCh(b.b, s.b)); } // overlay
    case 10u: { return vec3<f32>(softLightCh(b.r, s.r), softLightCh(b.g, s.g), softLightCh(b.b, s.b)); } // soft-light
    case 11u: { return vec3<f32>(overlayCh(s.r, b.r), overlayCh(s.g, b.g), overlayCh(s.b, b.b)); } // hard-light
    case 12u: { return vec3<f32>(vividLightCh(b.r, s.r), vividLightCh(b.g, s.g), vividLightCh(b.b, s.b)); } // vivid-light
    case 13u: { return clamp(b + 2.0 * s - vec3<f32>(1.0), vec3<f32>(0.0), vec3<f32>(1.0)); } // linear-light
    case 14u: { return vec3<f32>(pinLightCh(b.r, s.r), pinLightCh(b.g, s.g), pinLightCh(b.b, s.b)); } // pin-light
    case 15u: { return abs(b - s); } // difference
    case 16u: { return b + s - 2.0 * b * s; } // exclusion
    case 17u: { return max(b - s, vec3<f32>(0.0)); } // subtract
    case 18u: { return clamp(b / max(s, vec3<f32>(1e-4)), vec3<f32>(0.0), vec3<f32>(1.0)); } // divide
    case 19u: { return setLum(setSat(s, sat(b)), lum(b)); } // hue
    case 20u: { return setLum(setSat(b, sat(s)), lum(b)); } // saturation
    case 21u: { return setLum(s, lum(b)); } // color
    case 22u: { return setLum(b, lum(s)); } // luminosity
    default: { return s; } // normal
  }
}

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4<f32> {
  let base = textureSample(baseTex, samp, in.uv);
  let layer = textureSample(layerTex, samp, in.uv);

  let srcA = clamp(layer.a * u.opacity, 0.0, 1.0);
  if (srcA <= 1e-5) {
    return base;
  }

  let dstA = clamp(base.a, 0.0, 1.0);
  let dstRgb = select(vec3<f32>(0.0), base.rgb / max(dstA, 1e-5), dstA > 1e-5);
  let srcRgb = select(vec3<f32>(0.0), layer.rgb / max(layer.a, 1e-5), layer.a > 1e-5);

  let blended = applyBlend(dstRgb, srcRgb, u.blendMode);
  let outA = srcA + dstA * (1.0 - srcA);
  let premulRgb =
    (1.0 - dstA) * srcA * srcRgb +
    (1.0 - srcA) * dstA * dstRgb +
    srcA * dstA * blended;

  return vec4<f32>(clamp(premulRgb, vec3<f32>(0.0), vec3<f32>(1.0)), clamp(outA, 0.0, 1.0));
}
`;

/** WebGL2 GLSL ES 3.00 full-screen triangle vertex shader. */
export const BLEND_COMPOSITOR_GLSL_VERT = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 pos[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2( 3.0, -1.0),
    vec2(-1.0,  3.0)
  );
  vec2 uv[3] = vec2[3](
    vec2(0.0, 0.0),
    vec2(2.0, 0.0),
    vec2(0.0, 2.0)
  );
  gl_Position = vec4(pos[gl_VertexID], 0.0, 1.0);
  v_uv = uv[gl_VertexID];
}
`;

/** WebGL2 GLSL ES 3.00 fragment shader implementing all 23 NLE / AE blend modes. */
export const BLEND_COMPOSITOR_GLSL_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_baseTex;
uniform sampler2D u_layerTex;
uniform int u_blendMode;
uniform float u_opacity;

float lum(vec3 c) {
  return dot(c, vec3(0.3, 0.59, 0.11));
}

float sat(vec3 c) {
  return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

vec3 clipColor(vec3 c) {
  float l = lum(c);
  float n = min(min(c.r, c.g), c.b);
  float x = max(max(c.r, c.g), c.b);
  if (n < 0.0) {
    c = l + ((c - l) * l) / max(l - n, 1e-5);
  }
  if (x > 1.0) {
    c = l + ((c - l) * (1.0 - l)) / max(x - l, 1e-5);
  }
  return clamp(c, 0.0, 1.0);
}

vec3 setLum(vec3 c, float l) {
  float d = l - lum(c);
  return clipColor(c + vec3(d));
}

vec3 setSat(vec3 c, float s) {
  float minVal = min(min(c.r, c.g), c.b);
  float maxVal = max(max(c.r, c.g), c.b);
  float delta = maxVal - minVal;
  if (delta <= 1e-5) return vec3(0.0);
  return (c - vec3(minVal)) * (s / delta);
}

float softLightCh(float b, float s) {
  if (s <= 0.5) {
    return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  }
  float d = (b <= 0.25) ? (((16.0 * b - 12.0) * b + 4.0) * b) : sqrt(max(b, 0.0));
  return b + (2.0 * s - 1.0) * (d - b);
}

float overlayCh(float b, float s) {
  return (b < 0.5) ? (2.0 * b * s) : (1.0 - 2.0 * (1.0 - b) * (1.0 - s));
}

float colorDodgeCh(float b, float s) {
  if (b <= 0.0) return 0.0;
  if (s >= 1.0) return 1.0;
  return min(1.0, b / max(1.0 - s, 1e-5));
}

float colorBurnCh(float b, float s) {
  if (b >= 1.0) return 1.0;
  if (s <= 0.0) return 0.0;
  return 1.0 - min(1.0, (1.0 - b) / max(s, 1e-5));
}

float vividLightCh(float b, float s) {
  return (s <= 0.5) ? colorBurnCh(b, 2.0 * s) : colorDodgeCh(b, 2.0 * (s - 0.5));
}

float pinLightCh(float b, float s) {
  return (s <= 0.5) ? min(b, 2.0 * s) : max(b, 2.0 * (s - 0.5));
}

vec3 applyBlend(vec3 b, vec3 s, int mode) {
  if (mode == 1) return min(b, s);
  if (mode == 2) return b * s;
  if (mode == 3) return vec3(colorBurnCh(b.r, s.r), colorBurnCh(b.g, s.g), colorBurnCh(b.b, s.b));
  if (mode == 4) return max(b + s - vec3(1.0), vec3(0.0));
  if (mode == 5) return max(b, s);
  if (mode == 6) return vec3(1.0) - (vec3(1.0) - b) * (vec3(1.0) - s);
  if (mode == 7) return vec3(colorDodgeCh(b.r, s.r), colorDodgeCh(b.g, s.g), colorDodgeCh(b.b, s.b));
  if (mode == 8) return min(b + s, vec3(1.0));
  if (mode == 9) return vec3(overlayCh(b.r, s.r), overlayCh(b.g, s.g), overlayCh(b.b, s.b));
  if (mode == 10) return vec3(softLightCh(b.r, s.r), softLightCh(b.g, s.g), softLightCh(b.b, s.b));
  if (mode == 11) return vec3(overlayCh(s.r, b.r), overlayCh(s.g, b.g), overlayCh(s.b, b.b));
  if (mode == 12) return vec3(vividLightCh(b.r, s.r), vividLightCh(b.g, s.g), vividLightCh(b.b, s.b));
  if (mode == 13) return clamp(b + 2.0 * s - vec3(1.0), 0.0, 1.0);
  if (mode == 14) return vec3(pinLightCh(b.r, s.r), pinLightCh(b.g, s.g), pinLightCh(b.b, s.b));
  if (mode == 15) return abs(b - s);
  if (mode == 16) return b + s - 2.0 * b * s;
  if (mode == 17) return max(b - s, vec3(0.0));
  if (mode == 18) return clamp(b / max(s, vec3(1e-4)), 0.0, 1.0);
  if (mode == 19) return setLum(setSat(s, sat(b)), lum(b));
  if (mode == 20) return setLum(setSat(b, sat(s)), lum(b));
  if (mode == 21) return setLum(s, lum(b));
  if (mode == 22) return setLum(b, lum(s));
  return s;
}

void main() {
  vec4 base = texture(u_baseTex, v_uv);
  vec4 layer = texture(u_layerTex, v_uv);

  float srcA = clamp(layer.a * u_opacity, 0.0, 1.0);
  if (srcA <= 1e-5) {
    outColor = base;
    return;
  }

  float dstA = clamp(base.a, 0.0, 1.0);
  vec3 dstRgb = (dstA > 1e-5) ? (base.rgb / dstA) : vec3(0.0);
  vec3 srcRgb = (layer.a > 1e-5) ? (layer.rgb / layer.a) : vec3(0.0);

  vec3 blended = applyBlend(dstRgb, srcRgb, u_blendMode);
  float outA = srcA + dstA * (1.0 - srcA);
  vec3 premulRgb =
    (1.0 - dstA) * srcA * srcRgb +
    (1.0 - srcA) * dstA * dstRgb +
    srcA * dstA * blended;

  outColor = vec4(clamp(premulRgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
}
`;

/** Checks whether WebGPU is available in the current browser context. */
export async function probeWebGpuCompositorSupport(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  try {
    const adapter = await gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

interface WebGpuState {
  device: unknown;
  canvas: HTMLCanvasElement;
  context: unknown;
  pipeline: unknown;
  sampler: unknown;
  uniformBuffer: unknown;
  format: string;
}

/**
 * Initializes an optional WebGPU WGSL blend pipeline when supported by the browser.
 * Returns null cleanly if WebGPU or adapter creation is unavailable.
 */
async function tryCreateWebGpuState(
  width: number,
  height: number,
): Promise<WebGpuState | null> {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return null;
  const gpu = (
    navigator as Navigator & {
      gpu?: {
        requestAdapter: () => Promise<{ requestDevice: () => Promise<Record<string, unknown>> } | null>;
        getPreferredCanvasFormat?: () => string;
      };
    }
  ).gpu;
  if (!gpu?.requestAdapter) return null;

  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return null;
    const device = (await adapter.requestDevice()) as {
      createShaderModule: (desc: { code: string }) => unknown;
      createRenderPipeline: (desc: unknown) => unknown;
      createSampler: (desc: unknown) => unknown;
      createBuffer: (desc: unknown) => unknown;
      destroy?: () => void;
    };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('webgpu') as {
      configure: (desc: unknown) => void;
    } | null;
    if (!context) {
      device.destroy?.();
      return null;
    }

    const format = gpu.getPreferredCanvasFormat ? gpu.getPreferredCanvasFormat() : 'bgra8unorm';
    context.configure({ device, format, alphaMode: 'premultiplied' });

    const shaderModule = device.createShaderModule({ code: BLEND_COMPOSITOR_WGSL });
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: shaderModule, entryPoint: 'vsMain' },
      fragment: {
        module: shaderModule,
        entryPoint: 'fsMain',
        targets: [{ format }],
      },
      primitive: { topology: 'triangle-list' },
    });

    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    // GPUBufferUsage.UNIFORM (0x40) | GPUBufferUsage.COPY_DST (0x08) = 0x48
    const uniformBuffer = device.createBuffer({ size: 16, usage: 0x48 });

    return { device, canvas, context, pipeline, sampler, uniformBuffer, format };
  } catch {
    return null;
  }
}

interface WebGl2State {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  baseTex: WebGLTexture;
  layerTex: WebGLTexture;
  uBaseTex: WebGLUniformLocation | null;
  uLayerTex: WebGLUniformLocation | null;
  uBlendMode: WebGLUniformLocation | null;
  uOpacity: WebGLUniformLocation | null;
}

function compileGlShader(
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

function tryCreateWebGl2State(width: number, height: number): WebGl2State | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;

  const vs = compileGlShader(gl, gl.VERTEX_SHADER, BLEND_COMPOSITOR_GLSL_VERT);
  const fs = compileGlShader(gl, gl.FRAGMENT_SHADER, BLEND_COMPOSITOR_GLSL_FRAG);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const makeTex = () => {
    const t = gl.createTexture();
    if (!t) return null;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };

  const baseTex = makeTex();
  const layerTex = makeTex();
  if (!baseTex || !layerTex) {
    if (baseTex) gl.deleteTexture(baseTex);
    if (layerTex) gl.deleteTexture(layerTex);
    gl.deleteProgram(program);
    return null;
  }

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);

  return {
    canvas,
    gl,
    program,
    baseTex,
    layerTex,
    uBaseTex: gl.getUniformLocation(program, 'u_baseTex'),
    uLayerTex: gl.getUniformLocation(program, 'u_layerTex'),
    uBlendMode: gl.getUniformLocation(program, 'u_blendMode'),
    uOpacity: gl.getUniformLocation(program, 'u_opacity'),
  };
}

/**
 * Hardware-accelerated GPU Blend Compositor for stacked NLE video/image/text layers.
 *
 * Isolates every layer's LUT/filter, transform, and mask into `layerCanvas` before
 * blending onto `outputCanvas` with exact WGSL/GLSL After Effects blend equations
 * so LUT and masking passes never interfere across tracks.
 */
export class GpuBlendCompositor {
  readonly width: number;
  readonly height: number;
  readonly outputCanvas: HTMLCanvasElement;
  readonly outputCtx: CanvasRenderingContext2D;
  readonly layerCanvas: HTMLCanvasElement;
  readonly layerCtx: CanvasRenderingContext2D;

  private webgpu: WebGpuState | null = null;
  private webgl2: WebGl2State | null = null;
  private _backend: CompositorBackend = 'canvas2d';

  constructor(width: number, height: number) {
    this.width = Math.max(2, Math.round(width));
    this.height = Math.max(2, Math.round(height));

    this.outputCanvas = document.createElement('canvas');
    this.outputCanvas.width = this.width;
    this.outputCanvas.height = this.height;
    const oCtx = this.outputCanvas.getContext('2d');
    if (!oCtx) throw new Error('Canvas 2D output context unavailable.');
    this.outputCtx = oCtx;

    this.layerCanvas = document.createElement('canvas');
    this.layerCanvas.width = this.width;
    this.layerCanvas.height = this.height;
    const lCtx = this.layerCanvas.getContext('2d');
    if (!lCtx) throw new Error('Canvas 2D layer context unavailable.');
    this.layerCtx = lCtx;

    // Immediately initialize synchronous WebGL2 GPU shader path if available
    this.webgl2 = tryCreateWebGl2State(this.width, this.height);
    if (this.webgl2) {
      this._backend = 'webgl2';
    }
  }

  /**
   * Optionally upgrades the compositor to WebGPU WGSL shaders when the browser
   * exposes a valid GPUAdapter & GPUDevice; keeps WebGL2 / Canvas2D fallback intact.
   */
  async initGpu(): Promise<CompositorBackend> {
    if (!this.webgpu) {
      const wg = await tryCreateWebGpuState(this.width, this.height);
      if (wg) {
        this.webgpu = wg;
        this._backend = 'webgpu';
      }
    }
    return this._backend;
  }

  get backend(): CompositorBackend {
    return this._backend;
  }

  /** Clears the composite frame to opaque black at the start of each video frame. */
  beginFrame(fillColor = '#000000'): void {
    const ctx = this.outputCtx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.fillStyle = fillColor;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
  }

  /** Clears the isolated per-layer buffer before drawing a clip's LUT + transform + mask. */
  beginLayer(): CanvasRenderingContext2D {
    const ctx = this.layerCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.clearRect(0, 0, this.width, this.height);
    return ctx;
  }

  /**
   * Composites `layerCanvas` onto `outputCanvas` using the requested blend mode and opacity.
   * Uses WebGPU WGSL -> WebGL2 GLSL ES 3.00 -> Canvas 2D fallback seamlessly.
   */
  blendLayer(blendMode: VideoBlendMode = 'normal', opacity = 1): void {
    const clampedOpacity = Math.max(0, Math.min(1, opacity));
    if (clampedOpacity <= 0.001) return;

    const shaderId = getBlendModeShaderId(blendMode);

    // Fast path for plain normal mode: hardware-accelerated 2D blit
    if (shaderId === 0) {
      const ctx = this.outputCtx;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = clampedOpacity;
      ctx.filter = 'none';
      ctx.drawImage(this.layerCanvas, 0, 0);
      ctx.restore();
      return;
    }

    // 1. WebGPU WGSL GPU pass
    if (this.webgpu && this.blendViaWebGpu(shaderId, clampedOpacity)) {
      return;
    }

    // 2. WebGL2 GLSL ES 3.00 GPU pass (exact 23-mode shader math)
    if (this.webgl2 && this.blendViaWebGl2(shaderId, clampedOpacity)) {
      return;
    }

    // 3. Canvas 2D fallback
    const ctx = this.outputCtx;
    ctx.save();
    ctx.globalCompositeOperation = blendModeToCanvasOp(blendMode);
    ctx.globalAlpha = clampedOpacity;
    ctx.filter = 'none';
    ctx.drawImage(this.layerCanvas, 0, 0);
    ctx.restore();
  }

  private blendViaWebGpu(shaderId: number, opacity: number): boolean {
    const wg = this.webgpu;
    if (!wg) return false;
    try {
      const device = wg.device as {
        createTexture: (desc: unknown) => {
          createView: () => unknown;
          destroy?: () => void;
        };
        queue: {
          copyExternalImageToTexture: (src: unknown, dst: unknown, size: unknown) => void;
          writeBuffer: (buf: unknown, offset: number, data: ArrayBufferView) => void;
          submit: (cmds: unknown[]) => void;
        };
        createBindGroup: (desc: unknown) => unknown;
        createCommandEncoder: () => {
          beginRenderPass: (desc: unknown) => {
            setPipeline: (p: unknown) => void;
            setBindGroup: (idx: number, bg: unknown) => void;
            draw: (count: number) => void;
            end: () => void;
          };
          finish: () => unknown;
        };
      };
      const pipeline = wg.pipeline as { getBindGroupLayout: (idx: number) => unknown };
      const context = wg.context as {
        getCurrentTexture: () => { createView: () => unknown };
      };

      const size = { width: this.width, height: this.height };
      // GPUTextureUsage.TEXTURE_BINDING (0x04) | COPY_DST (0x02) | RENDER_ATTACHMENT (0x10) = 0x16
      const texDesc = { size, format: 'rgba8unorm', usage: 0x16 };
      const baseTex = device.createTexture(texDesc);
      const layerTex = device.createTexture(texDesc);

      device.queue.copyExternalImageToTexture(
        { source: this.outputCanvas },
        { texture: baseTex, premultipliedAlpha: true },
        size,
      );
      device.queue.copyExternalImageToTexture(
        { source: this.layerCanvas },
        { texture: layerTex, premultipliedAlpha: true },
        size,
      );

      const uniformBuf = new ArrayBuffer(16);
      new Uint32Array(uniformBuf, 0, 1)[0] = shaderId;
      new Float32Array(uniformBuf, 4, 1)[0] = opacity;
      device.queue.writeBuffer(wg.uniformBuffer, 0, new Uint8Array(uniformBuf));

      const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: wg.uniformBuffer } },
          { binding: 1, resource: wg.sampler },
          { binding: 2, resource: baseTex.createView() },
          { binding: 3, resource: layerTex.createView() },
        ],
      });

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      pass.setPipeline(wg.pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);

      this.outputCtx.save();
      this.outputCtx.globalCompositeOperation = 'copy';
      this.outputCtx.globalAlpha = 1;
      this.outputCtx.filter = 'none';
      this.outputCtx.drawImage(wg.canvas, 0, 0);
      this.outputCtx.restore();

      baseTex.destroy?.();
      layerTex.destroy?.();
      return true;
    } catch {
      this.webgpu = null;
      this._backend = this.webgl2 ? 'webgl2' : 'canvas2d';
      return false;
    }
  }

  private blendViaWebGl2(shaderId: number, opacity: number): boolean {
    const state = this.webgl2;
    if (!state) return false;
    const { gl } = state;
    try {
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(state.program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.baseTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.outputCanvas);
      gl.uniform1i(state.uBaseTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, state.layerTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.layerCanvas);
      gl.uniform1i(state.uLayerTex, 1);

      gl.uniform1i(state.uBlendMode, shaderId);
      gl.uniform1f(state.uOpacity, opacity);

      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.outputCtx.save();
      this.outputCtx.globalCompositeOperation = 'copy';
      this.outputCtx.globalAlpha = 1;
      this.outputCtx.filter = 'none';
      this.outputCtx.drawImage(state.canvas, 0, 0);
      this.outputCtx.restore();
      return true;
    } catch {
      this.webgl2 = null;
      this._backend = 'canvas2d';
      return false;
    }
  }

  dispose(): void {
    if (this.webgl2) {
      const { gl, baseTex, layerTex, program } = this.webgl2;
      gl.deleteTexture(baseTex);
      gl.deleteTexture(layerTex);
      gl.deleteProgram(program);
      this.webgl2 = null;
    }
    if (this.webgpu) {
      const dev = this.webgpu.device as { destroy?: () => void };
      dev.destroy?.();
      this.webgpu = null;
    }
  }
}
