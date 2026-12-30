import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCubeLut } from '../../src/cut-v2/color/lutParser.ts';
import { DEFAULT_COLOR_GRADE } from '../../src/cut-v2/color/colorPipeline.ts';
import { DEFAULT_CHROMA_KEY } from '../../src/cut-v2/compositor/chromaKey.ts';
import {
  FRAGMENT_SHADER_SOURCE,
  VERTEX_SHADER_SOURCE,
  compileShader,
  createWebGLRenderer,
  linkProgram,
  packLutToRgba8,
  packRenderUniforms,
  prepareLutTextureData,
} from '../../src/cut-v2/compositor/webglRenderer.ts';
import type { WebGLShaderCompilerContext } from '../../src/cut-v2/compositor/webglRenderer.ts';

function assertClose(actual: number, expected: number, eps = 1e-4, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg ?? `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

function createMockCompilerGl(opts: {
  compileOk?: boolean;
  linkOk?: boolean;
  allocShader?: boolean;
  allocProgram?: boolean;
} = {}) {
  const {
    compileOk = true,
    linkOk = true,
    allocShader = true,
    allocProgram = true,
  } = opts;

  let nextId = 1;
  const deletedShaders: unknown[] = [];
  const deletedPrograms: unknown[] = [];
  const attached: Array<[unknown, unknown]> = [];

  const gl: WebGLShaderCompilerContext = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    createShader() {
      return allocShader ? ({ id: nextId++ } as unknown as WebGLShader) : null;
    },
    shaderSource() {},
    compileShader() {},
    getShaderParameter(_shader, pname) {
      return pname === 0x8b81 ? compileOk : true;
    },
    getShaderInfoLog() {
      return compileOk ? '' : 'syntax error near line 42';
    },
    deleteShader(shader) {
      if (shader) deletedShaders.push(shader);
    },
    createProgram() {
      return allocProgram ? ({ id: nextId++ } as unknown as WebGLProgram) : null;
    },
    attachShader(program, shader) {
      attached.push([program, shader]);
    },
    linkProgram() {},
    getProgramParameter(_program, pname) {
      return pname === 0x8b82 ? linkOk : true;
    },
    getProgramInfoLog() {
      return linkOk ? '' : 'fragment uniform mismatch';
    },
    deleteProgram(program) {
      if (program) deletedPrograms.push(program);
    },
  };

  return { gl, deletedShaders, deletedPrograms, attached };
}

describe('webglRenderer shaders & compiler guards', () => {
  it('defines GLSL ES 3.00 shaders with the exact required fragment pipeline order', () => {
    assert.ok(VERTEX_SHADER_SOURCE.startsWith('#version 300 es'));
    assert.ok(FRAGMENT_SHADER_SOURCE.startsWith('#version 300 es'));
    assert.ok(FRAGMENT_SHADER_SOURCE.includes('uniform sampler2D uFrameTex;'));
    assert.ok(FRAGMENT_SHADER_SOURCE.includes('uniform sampler3D uLutTex;'));

    const stageMarkers = [
      '// 1. Chroma Key',
      '// 2. SDF Mask',
      '// 3. Exposure',
      '// 4. White Balance / Tint',
      '// 5. Lift / Gamma / Gain',
      '// 6. Rec. 709 Saturation',
      '// 7. 3D .cube LUT blend',
    ];
    let lastIdx = -1;
    for (const marker of stageMarkers) {
      const idx = FRAGMENT_SHADER_SOURCE.indexOf(marker);
      assert.ok(idx > lastIdx, `Expected "${marker}" after index ${lastIdx}, found at ${idx}`);
      lastIdx = idx;
    }
  });

  it('compiles, links, and cleans up intermediate shaders and failed allocations', () => {
    // Happy path: both intermediate shaders are deleted after successful link
    const okMock = createMockCompilerGl();
    const program = linkProgram(okMock.gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);
    assert.ok(program);
    assert.equal(okMock.attached.length, 2);
    assert.equal(okMock.deletedShaders.length, 2);
    assert.equal(okMock.deletedPrograms.length, 0);

    // Compile failure cleans up the allocated shader and throws with info log
    const failCompile = createMockCompilerGl({ compileOk: false });
    assert.throws(
      () => compileShader(failCompile.gl, failCompile.gl.FRAGMENT_SHADER, 'bad'),
      /syntax error near line 42/
    );
    assert.equal(failCompile.deletedShaders.length, 1);

    // Link failure deletes both shaders AND the failed program
    const failLink = createMockCompilerGl({ linkOk: false });
    assert.throws(
      () => linkProgram(failLink.gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE),
      /fragment uniform mismatch/
    );
    assert.equal(failLink.deletedShaders.length, 2);
    assert.equal(failLink.deletedPrograms.length, 1);

    // Null allocation throws cleanly
    const nullAlloc = createMockCompilerGl({ allocShader: false });
    assert.throws(
      () => compileShader(nullAlloc.gl, nullAlloc.gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE),
      /Failed to allocate WebGL shader/
    );
  });
});

describe('webglRenderer uniform packing & LUT formatting', () => {
  const sample3dLut = parseCubeLut(
    [
      'TITLE "Test 3D"',
      'LUT_3D_SIZE 2',
      'DOMAIN_MIN 0.0 0.0 0.0',
      'DOMAIN_MAX 1.0 1.0 1.0',
      '-0.1 0.0 0.0',
      '1.2 0.0 0.0',
      '0.0 1.0 0.0',
      '1.0 1.0 0.0',
      '0.0 0.0 1.0',
      '1.0 0.0 1.0',
      '0.0 1.0 1.0',
      '1.0 1.0 1.0',
    ].join('\n')
  );

  it('packs identity defaults and active Chroma Key, Mask, Color, and LUT uniforms accurately', () => {
    const idle = packRenderUniforms(1920, 1080);
    assert.deepEqual(idle.resolution, [1920, 1080]);
    assert.equal(idle.chromaEnabled, 0);
    assert.equal(idle.maskEnabled, 0);
    assert.equal(idle.lutEnabled, 0);
    assert.equal(idle.exposureMul, 1);
    assert.deepEqual(idle.wbMul, [1, 1, 1]);
    assert.deepEqual(idle.invGamma, [1, 1, 1]);

    const active = packRenderUniforms(
      1000,
      500,
      {
        chromaKey: { ...DEFAULT_CHROMA_KEY, enabled: true, keyColor: [0, 71, 187] },
        mask: {
          shape: { type: 'rect', x: 0.5, y: 0.5, width: 0.5, height: 0.5, cornerRadius: 0.1 },
          feather: 16,
          invert: true,
          opacity: 0.8,
        },
        grade: {
          ...DEFAULT_COLOR_GRADE,
          exposure: 1,
          temperature: 0.4,
          tint: -0.5,
          gamma: [2, 1, 0.5],
          saturation: 1.25,
          lutIntensity: 0.75,
        },
      },
      sample3dLut
    );

    assert.equal(active.chromaEnabled, 1);
    assert.equal(active.chromaDominantChannel, 2); // blue screen
    assert.equal(active.maskEnabled, 1);
    assert.equal(active.maskType, 1);
    assert.deepEqual(active.maskGeom, [500, 250, 250, 125]);
    assert.equal(active.maskCornerRadiusPx, 50); // 0.1 * min(1000, 500)
    assert.equal(active.maskFeatherPx, 16);
    assert.equal(active.maskInvert, 1);
    assertClose(active.maskOpacity, 0.8);
    assertClose(active.exposureMul, 2);
    assertClose(active.invGamma[0], 0.5);
    assertClose(active.invGamma[2], 2);
    assert.equal(active.lutEnabled, 1);
    assert.equal(active.lutSize, 2);
    assertClose(active.lutIntensity, 0.75);
  });

  it('formats 3D and 1D LUTs for RGBA32F or clamped RGBA8 fallback textures', () => {
    const floatTex = prepareLutTextureData(sample3dLut, true);
    assert.equal(floatTex.format, 'rgba32f');
    assert.equal(floatTex.size, 2);
    assert.ok(floatTex.data instanceof Float32Array);
    assert.equal(floatTex.data, sample3dLut.data);

    const byteTex = prepareLutTextureData(sample3dLut, false);
    assert.equal(byteTex.format, 'rgba8');
    assert.equal(byteTex.size, 2);
    assert.ok(byteTex.data instanceof Uint8Array);
    // Out-of-range -0.1 clamps to 0, 1.2 clamps to 255, alpha = 255
    assert.equal(byteTex.data[0], 0);
    assert.equal(byteTex.data[3], 255);
    assert.equal(byteTex.data[4], 255);

    // Direct packLutToRgba8 helper matches
    assert.deepEqual(packLutToRgba8(sample3dLut), byteTex.data);

    // 1D LUT expands into a 16x16x16 3D texture
    const lut1d = parseCubeLut(['LUT_1D_SIZE 2', '0.0 0.0 0.0', '1.0 0.5 0.25'].join('\n'));
    const expanded = prepareLutTextureData(lut1d, false);
    assert.equal(expanded.format, 'rgba8');
    assert.equal(expanded.size, 16);
    assert.equal(expanded.data.length, 16 * 16 * 16 * 4);
    // Corner (15, 15, 15) -> [255, 128, 64, 255]
    const lastOffset = (16 * 16 * 16 - 1) * 4;
    assert.equal(expanded.data[lastOffset], 255);
    assert.equal(expanded.data[lastOffset + 1], 128);
    assert.equal(expanded.data[lastOffset + 2], 64);
    assert.equal(expanded.data[lastOffset + 3], 255);
  });

  it('falls back cleanly to Canvas2D when WebGL2 is unavailable', () => {
    const mockCanvas = {
      width: 320,
      height: 180,
      getContext(type: string) {
        if (type === 'webgl2') return null;
        return {
          clearRect() {},
          drawImage() {},
          getImageData() {
            return { width: 320, height: 180, data: new Uint8ClampedArray(320 * 180 * 4) };
          },
          putImageData() {},
        };
      },
    } as unknown as HTMLCanvasElement;

    const renderer = createWebGLRenderer(mockCanvas);
    assert.equal(renderer.backend, 'canvas2d');
    renderer.resize(640, 360);
    assert.equal(mockCanvas.width, 640);
    assert.equal(mockCanvas.height, 360);
    renderer.setLut(sample3dLut);
    renderer.dispose();
    renderer.dispose(); // idempotent
  });
});
