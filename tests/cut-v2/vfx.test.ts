import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ImageDataLike } from '../../src/cut-v2/color/colorPipeline.ts';
import {
  DEFAULT_CHROMA_KEY,
  applyChromaKey,
  computeChromaMatte,
} from '../../src/cut-v2/compositor/chromaKey.ts';
import {
  applyMask,
  evaluateMaskAlpha,
  isPointInMask,
  signedDistanceToMask,
} from '../../src/cut-v2/compositor/masks.ts';
import type { MaskShape } from '../../src/cut-v2/compositor/masks.ts';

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

function makeSolidFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a = 255
): ImageDataLike {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return { width, height, data };
}

describe('chromaKey', () => {
  it('bypasses keying cleanly when enabled is false', () => {
    const src = makeFrame(2, 1, [0, 177, 64, 255, 220, 165, 130, 200]);
    const copy = applyChromaKey(src, { ...DEFAULT_CHROMA_KEY, enabled: false });
    assert.notEqual(copy.data, src.data);
    assert.deepEqual(copy.data, src.data);

    const inPlace = applyChromaKey(
      src,
      { ...DEFAULT_CHROMA_KEY, enabled: false },
      { inPlace: true }
    );
    assert.equal(inPlace, src);
  });

  it('keys out green screen, preserves foreground, and ramps smoothly across edge softness', () => {
    // Pixel 0: exact broadcast green -> alpha 0
    // Pixel 1: foreground skin tone -> alpha 255
    // Pixel 2: partially semi-transparent foreground -> preserves original alpha 120
    const src = makeFrame(3, 1, [
      0, 177, 64, 255,
      220, 165, 130, 255,
      220, 165, 130, 120,
    ]);
    const out = applyChromaKey(src, DEFAULT_CHROMA_KEY);

    assert.equal(out.data[3], 0);
    assert.equal(out.data[7], 255);
    assert.equal(out.data[11], 120);

    // Verify smoothstep edge transition in the (similarity, similarity + smoothness) band
    const edgeParams = {
      ...DEFAULT_CHROMA_KEY,
      similarity: 0.1,
      smoothness: 0.3,
    };
    // Muted olive/green sits in the softness band between pure green and gray
    const edgeMatte = computeChromaMatte(90 / 255, 150 / 255, 90 / 255, edgeParams);
    assert.ok(edgeMatte > 0 && edgeMatte < 1, `Expected partial matte in (0,1), got ${edgeMatte}`);
  });

  it('applies green and blue despill suppression without shifting neutral grays', () => {
    // Foreground pixel with mild green spill (outside green similarity) + neutral gray
    const src = makeFrame(2, 1, [
      100, 140, 100, 255,
      128, 128, 128, 255,
    ]);
    const despilled = applyChromaKey(src, {
      ...DEFAULT_CHROMA_KEY,
      similarity: 0.15,
      smoothness: 0.05,
      spillSuppression: 1.0,
    });

    // Full despill pulls excess green (140) down to avg(R,B) = 100
    assert.equal(despilled.data[0], 100);
    assert.equal(despilled.data[1], 100);
    assert.equal(despilled.data[2], 100);
    assert.equal(despilled.data[3], 255);

    // Neutral gray stays untouched
    assert.deepEqual(Array.from(despilled.data.slice(4, 8)), [128, 128, 128, 255]);

    // Blue-screen keying + blue despill
    const blueSrc = makeFrame(2, 1, [
      0, 71, 187, 255, // blue screen -> alpha 0
      140, 120, 150, 255, // foreground with blue spill -> B reduced to avg(140, 120) = 130
    ]);
    const blueOut = applyChromaKey(blueSrc, {
      enabled: true,
      keyColor: [0, 71, 187],
      similarity: 0.15,
      smoothness: 0.05,
      spillSuppression: 1.0,
    });
    assert.equal(blueOut.data[3], 0);
    assert.equal(blueOut.data[7], 255);
    assert.equal(blueOut.data[6], 130);
  });
});

describe('masks', () => {
  it('evaluates rect (including rounded corners), ellipse, and polygon SDF & point-in-mask', () => {
    const rect: MaskShape = { type: 'rect', x: 0.5, y: 0.5, width: 0.5, height: 0.5 };
    // Frame 100x100 -> rect covers [25..75, 25..75]
    assert.equal(isPointInMask(rect, 50, 50, 100, 100), true);
    assertClose(signedDistanceToMask(rect, 50, 50, 100, 100), -25);
    assertClose(signedDistanceToMask(rect, 75, 50, 100, 100), 0);
    assert.equal(isPointInMask(rect, 10, 10, 100, 100), false);

    // Rounded rect excludes sharp corner (25, 25)
    const roundedRect: MaskShape = {
      type: 'rect',
      x: 0.5,
      y: 0.5,
      width: 0.5,
      height: 0.5,
      cornerRadius: 0.1,
    };
    assert.equal(isPointInMask(roundedRect, 25, 25, 100, 100), false);
    assert.equal(isPointInMask(roundedRect, 50, 50, 100, 100), true);

    // Circle / ellipse
    const circle: MaskShape = { type: 'ellipse', cx: 0.5, cy: 0.5, rx: 0.25, ry: 0.25 };
    assertClose(signedDistanceToMask(circle, 50, 50, 100, 100), -25);
    assertClose(signedDistanceToMask(circle, 75, 50, 100, 100), 0);
    assertClose(signedDistanceToMask(circle, 85, 50, 100, 100), 10);

    // Triangle polygon
    const triangle: MaskShape = {
      type: 'polygon',
      points: [
        { x: 0.5, y: 0.1 },
        { x: 0.9, y: 0.9 },
        { x: 0.1, y: 0.9 },
      ],
    };
    assert.equal(isPointInMask(triangle, 50, 60, 100, 100), true);
    assert.equal(isPointInMask(triangle, 10, 10, 100, 100), false);

    // Degenerate polygon (< 3 points) is always outside
    assert.equal(
      isPointInMask({ type: 'polygon', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, 50, 50, 100, 100),
      false
    );
  });

  it('feathers mask edges smoothly via SDF and supports invert toggle', () => {
    const rect: MaskShape = { type: 'rect', x: 0.5, y: 0.5, width: 0.5, height: 0.5 };
    // Right edge at x = 75 with 10px feather -> smooth transition over [70, 80]
    assertClose(evaluateMaskAlpha({ shape: rect, feather: 10 }, 69, 50, 100, 100), 1);
    assertClose(evaluateMaskAlpha({ shape: rect, feather: 10 }, 75, 50, 100, 100), 0.5);
    assertClose(evaluateMaskAlpha({ shape: rect, feather: 10 }, 81, 50, 100, 100), 0);

    const innerMid = evaluateMaskAlpha({ shape: rect, feather: 10 }, 72.5, 50, 100, 100);
    const outerMid = evaluateMaskAlpha({ shape: rect, feather: 10 }, 77.5, 50, 100, 100);
    assert.ok(innerMid > 0.5 && innerMid < 1);
    assert.ok(outerMid > 0 && outerMid < 0.5);
    assertClose(innerMid + outerMid, 1);

    // Inverted mask flips inside/outside
    assertClose(evaluateMaskAlpha({ shape: rect, feather: 0, invert: true }, 50, 50, 100, 100), 0);
    assertClose(evaluateMaskAlpha({ shape: rect, feather: 0, invert: true }, 5, 5, 100, 100), 1);
  });

  it('applies mask alpha to RGBA ImageData while preserving RGB and existing transparency', () => {
    const src = makeSolidFrame(10, 10, 200, 100, 50, 200);
    const rect: MaskShape = { type: 'rect', x: 0.5, y: 0.5, width: 0.4, height: 0.4 };

    const masked = applyMask(src, { shape: rect, feather: 0 });
    assert.notEqual(masked.data, src.data);

    // Center pixel (5, 5) is inside -> retains alpha 200 and exact RGB
    const centerIdx = (5 * 10 + 5) * 4;
    assert.deepEqual(Array.from(masked.data.slice(centerIdx, centerIdx + 4)), [200, 100, 50, 200]);

    // Corner pixel (0, 0) is outside -> alpha becomes 0, RGB preserved
    assert.deepEqual(Array.from(masked.data.slice(0, 4)), [200, 100, 50, 0]);

    // Inverted mask keeps corner and clears center
    const inverted = applyMask(src, { shape: rect, feather: 0, invert: true });
    assert.equal(inverted.data[3], 200);
    assert.equal(inverted.data[centerIdx + 3], 0);

    // Opacity 0 bypasses mask
    const bypassed = applyMask(src, { shape: rect, opacity: 0 }, { inPlace: true });
    assert.equal(bypassed, src);
    assert.equal(bypassed.data[3], 200);
  });
});
