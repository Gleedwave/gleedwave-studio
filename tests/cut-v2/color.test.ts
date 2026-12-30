import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCubeLut, sampleLut } from '../../src/cut-v2/color/lutParser.ts';
import {
  DEFAULT_COLOR_GRADE,
  applyColorGrade,
  isIdentityGrade,
} from '../../src/cut-v2/color/colorPipeline.ts';
import type { ColorGrade, ImageDataLike } from '../../src/cut-v2/color/colorPipeline.ts';
import { computeVideoScopes } from '../../src/cut-v2/color/scopes.ts';

function assertClose(actual: number, expected: number, eps = 1e-4, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg ?? `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

function makeFrame(width: number, height: number, pixels: number[]): ImageDataLike {
  return {
    width,
    height,
    data: new Uint8ClampedArray(pixels),
  };
}

function makeSolidFrame(width: number, height: number, r: number, g: number, b: number, a = 255): ImageDataLike {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return { width, height, data };
}

describe('lutParser', () => {
  it('parses a 1D .cube LUT with TITLE, DOMAIN_MIN/MAX, comments, and interpolates linearly', () => {
    const cube1d = [
      '# Leading comment',
      'TITLE "Contrast 1D"',
      'LUT_1D_SIZE 3 # inline comment',
      'DOMAIN_MIN 0.1 0.1 0.1',
      'DOMAIN_MAX 0.9 0.9 0.9',
      '',
      '0.0 0.0 0.0',
      '0.25 0.5 0.75',
      '1.0 1.0 1.0',
    ].join('\r\n');

    const lut = parseCubeLut(cube1d);
    assert.equal(lut.title, 'Contrast 1D');
    assert.equal(lut.type, '1d');
    assert.equal(lut.size, 3);
    assert.deepEqual(lut.domainMin, [0.1, 0.1, 0.1]);
    assert.deepEqual(lut.domainMax, [0.9, 0.9, 0.9]);
    assert.equal(lut.channels, 4);
    assert.equal(lut.data.length, 3 * 4);
    assert.equal(lut.data[3], 1.0);

    // Midpoint of [0.1, 0.9] is 0.5 -> maps to entry 1: [0.25, 0.5, 0.75]
    const mid = sampleLut(lut, 0.5, 0.5, 0.5);
    assertClose(mid[0], 0.25);
    assertClose(mid[1], 0.5);
    assertClose(mid[2], 0.75);

    // Quarter-way of [0.1, 0.9] is 0.3 -> halfway between entry 0 and entry 1
    const quarter = sampleLut(lut, 0.3, 0.3, 0.3);
    assertClose(quarter[0], 0.125);
    assertClose(quarter[1], 0.25);
    assertClose(quarter[2], 0.375);

    // Clamps outside domain
    const below = sampleLut(lut, -1, 0, 0.05);
    assert.deepEqual(below, [0, 0, 0]);
    const above = sampleLut(lut, 1.5, 1, 0.95);
    assert.deepEqual(above, [1, 1, 1]);
  });

  it('parses a 3D .cube LUT and performs accurate trilinear interpolation', () => {
    // 2x2x2 3D LUT that swaps Red and Blue channels (R fastest, then G, then B)
    const cube3d = [
      'TITLE "Swap R/B 3D"',
      'LUT_3D_SIZE 2',
      // b=0, g=0, r=0..1
      '0.0 0.0 0.0',
      '0.0 0.0 1.0',
      // b=0, g=1, r=0..1
      '0.0 1.0 0.0',
      '0.0 1.0 1.0',
      // b=1, g=0, r=0..1
      '1.0 0.0 0.0',
      '1.0 0.0 1.0',
      // b=1, g=1, r=0..1
      '1.0 1.0 0.0',
      '1.0 1.0 1.0',
    ].join('\n');

    const lut = parseCubeLut(cube3d);
    assert.equal(lut.type, '3d');
    assert.equal(lut.size, 2);
    assert.equal(lut.data.length, 8 * 4);
    assert.equal(lut.data[7], 1.0); // alpha channel populated for GPU RGBA upload

    const out: [number, number, number] = [0, 0, 0];
    const sampled = sampleLut(lut, 0.2, 0.5, 0.8, out);
    assert.equal(sampled, out);
    assertClose(sampled[0], 0.8);
    assertClose(sampled[1], 0.5);
    assertClose(sampled[2], 0.2);
  });

  it('throws descriptive errors on malformed .cube files', () => {
    assert.throws(() => parseCubeLut('# no size\n0 0 0\n1 1 1'), /Missing LUT_1D_SIZE/);
    assert.throws(() => parseCubeLut('LUT_3D_SIZE 1\n0 0 0'), /Invalid LUT_3D_SIZE/);
    assert.throws(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0\n1 1 1'), /Incomplete 3D LUT data/);
    assert.throws(() => parseCubeLut('LUT_1D_SIZE 2\n0 0 NaN\n1 1 1'), /Non-finite LUT value/);
  });
});

describe('colorPipeline', () => {
  it('treats DEFAULT_COLOR_GRADE as an exact identity without mutating input by default', () => {
    assert.equal(isIdentityGrade(DEFAULT_COLOR_GRADE), true);

    const src = makeFrame(2, 1, [30, 120, 210, 180, 255, 0, 128, 255]);
    const copy = applyColorGrade(src, DEFAULT_COLOR_GRADE);
    assert.notEqual(copy.data, src.data);
    assert.deepEqual(copy.data, src.data);

    const inPlace = applyColorGrade(src, DEFAULT_COLOR_GRADE, { inPlace: true });
    assert.equal(inPlace, src);
  });

  it('applies exposure, white balance/tint, lift/gamma/gain, and saturation in order', () => {
    // Exposure +1 EV doubles mid-gray 64 -> 128, preserving alpha
    const expSrc = makeFrame(1, 1, [64, 64, 64, 200]);
    const expOut = applyColorGrade(expSrc, { ...DEFAULT_COLOR_GRADE, exposure: 1 });
    assert.deepEqual(Array.from(expOut.data), [128, 128, 128, 200]);

    // Warm temperature boosts R and reduces B
    const wbSrc = makeFrame(1, 1, [128, 128, 128, 255]);
    const wbOut = applyColorGrade(wbSrc, { ...DEFAULT_COLOR_GRADE, temperature: 0.5, tint: 0.5 });
    assert.ok(wbOut.data[0] > 128, 'Warm temperature should boost red');
    assert.ok(wbOut.data[1] < 128, 'Positive magenta tint should reduce green');
    assert.ok(wbOut.data[2] < wbOut.data[0], 'Warm temperature should keep blue below red');

    // Lift raises black, gamma > 1 brightens midtones, gain scales highlights
    const lggSrc = makeFrame(2, 1, [0, 0, 0, 255, 128, 128, 128, 255]);
    const lggOut = applyColorGrade(lggSrc, {
      ...DEFAULT_COLOR_GRADE,
      lift: [0.1, 0, 0],
      gamma: [1, 2, 1],
      gain: [1, 1, 0.5],
    });
    assert.equal(lggOut.data[0], Math.round(0.1 * 255)); // black lifted on R
    assert.ok(lggOut.data[5] > 128, 'Gamma > 1 should brighten midtone G');
    assert.equal(lggOut.data[6], 64); // gain 0.5 halves B

    // Saturation = 0 produces Rec.709 grayscale
    const satSrc = makeFrame(1, 1, [200, 100, 50, 255]);
    const satOut = applyColorGrade(satSrc, { ...DEFAULT_COLOR_GRADE, saturation: 0 });
    const expectedLuma = Math.round(0.2126 * 200 + 0.7152 * 100 + 0.0722 * 50);
    assert.equal(satOut.data[0], expectedLuma);
    assert.equal(satOut.data[1], expectedLuma);
    assert.equal(satOut.data[2], expectedLuma);
  });

  it('blends .cube LUT by lutIntensity after primary grading stages', () => {
    const invertLut = parseCubeLut(
      [
        'LUT_1D_SIZE 2',
        '1.0 1.0 1.0',
        '0.0 0.0 0.0',
      ].join('\n')
    );

    const src = makeFrame(1, 1, [50, 100, 200, 255]);

    const halfGrade: ColorGrade = {
      ...DEFAULT_COLOR_GRADE,
      lut: invertLut,
      lutIntensity: 0.5,
    };
    const halfOut = applyColorGrade(src, halfGrade);
    // 50% blend between x and (1 - x) is always 0.5 (~128)
    assert.ok(Math.abs(halfOut.data[0] - 128) <= 1);
    assert.ok(Math.abs(halfOut.data[1] - 128) <= 1);
    assert.ok(Math.abs(halfOut.data[2] - 128) <= 1);

    // Full LUT after exposure +1 EV: 50 -> 100 -> inverted to 155
    const orderedGrade: ColorGrade = {
      ...DEFAULT_COLOR_GRADE,
      exposure: 1,
      lut: invertLut,
      lutIntensity: 1,
    };
    const orderedOut = applyColorGrade(src, orderedGrade);
    assert.equal(orderedOut.data[0], 155);
    assert.equal(orderedOut.data[1], 55);
    assert.equal(orderedOut.data[2], 0);
  });
});

describe('scopes', () => {
  it('places neutral grays at the exact center of the vectorscope and expected waveform bin', () => {
    const frame = makeSolidFrame(16, 16, 128, 128, 128);
    const scopes = computeVideoScopes(frame, {
      waveformWidth: 16,
      waveformBins: 64,
      vectorscopeSize: 65,
      stride: 1,
    });

    assert.equal(scopes.sampledPixels, 256);
    assert.equal(scopes.stride, 1);

    // Center of 65x65 grid is (32, 32)
    const centerIdx = 32 * 65 + 32;
    assert.equal(scopes.vectorscope.data[centerIdx], 256);
    assert.equal(scopes.vectorscope.maxCount, 256);

    // Luma ~ 128/255 * 63 = 31.6 -> bin 32
    const expectedBin = Math.round((128 / 255) * 63);
    for (let col = 0; col < 16; col++) {
      assert.equal(scopes.waveform.data[expectedBin * 16 + col], 16);
    }
  });

  it('maps left/right spatial regions in Waveform and RGB channels in RGB Parade + Vectorscope', () => {
    // 4x2 frame: left half pure red (255,0,0), right half pure blue (0,0,255)
    const pixels: number[] = [];
    for (let y = 0; y < 2; y++) {
      pixels.push(255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255);
    }
    const frame = makeFrame(4, 2, pixels);
    const scopes = computeVideoScopes(frame, {
      waveformWidth: 2,
      waveformBins: 10,
      vectorscopeSize: 65,
      stride: 1,
    });

    const topBin = 9;
    // Left column (col 0): R at topBin (4 pixels), B at bin 0 (4 pixels)
    assert.equal(scopes.parade.r[topBin * 2], 4);
    assert.equal(scopes.parade.b[0], 4);
    // Right column (col 1): B at topBin (4 pixels), R at bin 0 (4 pixels)
    assert.equal(scopes.parade.b[topBin * 2 + 1], 4);
    assert.equal(scopes.parade.r[1], 4);

    // Vectorscope: red has Cr = +0.5 -> vy = 0 (top edge); blue has Cb = +0.5 -> vx = 64 (right edge)
    const redVx = Math.round((-0.1146 + 0.5) * 64);
    assert.equal(scopes.vectorscope.data[redVx], 4);

    const blueVy = Math.round((0.5 - -0.0458) * 64);
    assert.equal(scopes.vectorscope.data[blueVy * 65 + 64], 4);
  });

  it('downsamples large frames automatically and handles empty frames safely', () => {
    const large = makeSolidFrame(400, 300, 255, 255, 255);
    const scopes = computeVideoScopes(large, { maxSamplePixels: 3000 });
    assert.ok(scopes.stride > 1, `Expected stride > 1, got ${scopes.stride}`);
    assert.ok(scopes.sampledPixels <= 3500, `Expected downsampled count, got ${scopes.sampledPixels}`);
    assert.equal(scopes.waveform.maxCount > 0, true);

    const empty = makeFrame(0, 0, []);
    const emptyScopes = computeVideoScopes(empty);
    assert.equal(emptyScopes.sampledPixels, 0);
    assert.equal(emptyScopes.waveform.maxCount, 0);
  });
});
