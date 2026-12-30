import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateTransform,
  sampleKeyframes,
} from '../../src/cut-v2/compositor/keyframes.ts';
import type { Keyframe, Transform } from '../../src/cut-v2/core/schema.ts';

function assertClose(actual: number, expected: number, eps = 1e-4, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg ?? `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

describe('sampleKeyframes', () => {
  it('returns fallback when keyframes are undefined or empty', () => {
    assert.equal(sampleKeyframes(undefined, 500, 42), 42);
    assert.equal(sampleKeyframes([], 500, -7), -7);
  });

  it('returns the single keyframe value at any timestamp', () => {
    const kfs: Keyframe<number>[] = [{ timeMs: 200, value: 15 }];
    assert.equal(sampleKeyframes(kfs, 0, 0), 15);
    assert.equal(sampleKeyframes(kfs, 200, 0), 15);
    assert.equal(sampleKeyframes(kfs, 1000, 0), 15);
  });

  it('clamps to first and last keyframe values outside the range', () => {
    const kfs: Keyframe<number>[] = [
      { timeMs: 100, value: 10 },
      { timeMs: 300, value: 50 },
    ];
    assert.equal(sampleKeyframes(kfs, 0, 0), 10);
    assert.equal(sampleKeyframes(kfs, 100, 0), 10);
    assert.equal(sampleKeyframes(kfs, 300, 0), 50);
    assert.equal(sampleKeyframes(kfs, 999, 0), 50);
  });

  it('interpolates linearly by default and when easing is "linear"', () => {
    const implicitLinear: Keyframe<number>[] = [
      { timeMs: 0, value: 0 },
      { timeMs: 1000, value: 200 },
    ];
    assert.equal(sampleKeyframes(implicitLinear, 250, 0), 50);
    assert.equal(sampleKeyframes(implicitLinear, 500, 0), 100);

    const explicitLinear: Keyframe<number>[] = [
      { timeMs: 0, value: 100, easing: 'linear' },
      { timeMs: 1000, value: 0, easing: 'linear' },
    ];
    assert.equal(sampleKeyframes(explicitLinear, 250, 0), 75);
  });

  it('applies easeIn, easeOut, and easeInOut curves', () => {
    const easeIn: Keyframe<number>[] = [
      { timeMs: 0, value: 0, easing: 'easeIn' },
      { timeMs: 1000, value: 100 },
    ];
    assertClose(sampleKeyframes(easeIn, 500, 0), 25);

    const easeOut: Keyframe<number>[] = [
      { timeMs: 0, value: 0, easing: 'easeOut' },
      { timeMs: 1000, value: 100 },
    ];
    assertClose(sampleKeyframes(easeOut, 500, 0), 75);

    const easeInOut: Keyframe<number>[] = [
      { timeMs: 0, value: 0, easing: 'easeInOut' },
      { timeMs: 1000, value: 100 },
    ];
    assertClose(sampleKeyframes(easeInOut, 250, 0), 12.5);
    assertClose(sampleKeyframes(easeInOut, 500, 0), 50);
    assertClose(sampleKeyframes(easeInOut, 750, 0), 87.5);
  });

  it('evaluates default and custom cubic-bezier curves accurately', () => {
    const defaultBezier: Keyframe<number>[] = [
      { timeMs: 0, value: 0, easing: 'bezier' },
      { timeMs: 1000, value: 100 },
    ];
    assertClose(sampleKeyframes(defaultBezier, 500, 0), 50);

    const linearBezier: Keyframe<number>[] = [
      { timeMs: 0, value: 0, easing: 'bezier', bezier: [0, 0, 1, 1] },
      { timeMs: 1000, value: 100 },
    ];
    for (const ms of [100, 250, 500, 750, 900]) {
      assertClose(sampleKeyframes(linearBezier, ms, 0), ms / 10, 1e-5);
    }
  });

  it('converges via bisection fallback on steep/degenerate bezier curves', () => {
    // p1x=1, p2x=0 has a vertical/flat derivative region where Newton-Raphson can stall or overshoot
    const steepCases: [number, number, number, number][] = [
      [1, 0, 0, 1],
      [0, 0, 0, 1],
      [1, 0, 1, 1],
      [0, 1, 1, 0],
    ];

    for (const bezier of steepCases) {
      const kfs: Keyframe<number>[] = [
        { timeMs: 0, value: 0, easing: 'bezier', bezier },
        { timeMs: 1000, value: 1 },
      ];
      let prev = 0;
      for (let ms = 0; ms <= 1000; ms += 25) {
        const val = sampleKeyframes(kfs, ms, -1);
        assert.ok(Number.isFinite(val), `Non-finite result for bezier ${bezier} at ${ms}ms`);
        assert.ok(val >= -1e-4 && val <= 1 + 1e-4, `Out of [0,1] range: ${val}`);
        assert.ok(
          val + 1e-5 >= prev,
          `Expected monotonic output for bezier ${bezier}: ${prev} -> ${val} at ${ms}ms`
        );
        prev = val;
      }
    }

    // Verify exact analytical value for [1, 0, 0, 1] at t = 0.5 (by symmetry u = 0.5, y(0.5) = 0.5)
    const symSteep: Keyframe<number>[] = [
      { timeMs: 0, value: 0, easing: 'bezier', bezier: [1, 0, 0, 1] },
      { timeMs: 1000, value: 100 },
    ];
    assertClose(sampleKeyframes(symSteep, 500, 0), 50, 1e-3);
  });

  it('supports bezier overshoot when control point Y is outside [0, 1]', () => {
    const bounce: Keyframe<number>[] = [
      { timeMs: 0, value: 0, easing: 'bezier', bezier: [0.34, 1.56, 0.64, 1] },
      { timeMs: 1000, value: 100 },
    ];
    const peak = sampleKeyframes(bounce, 500, 0);
    assert.ok(peak > 100, `Expected overshoot > 100, got ${peak}`);
  });

  it('handles unsorted keyframes without mutating the input array', () => {
    const unsorted: Keyframe<number>[] = [
      { timeMs: 1000, value: 100 },
      { timeMs: 0, value: 0 },
      { timeMs: 500, value: 80 },
    ];
    const snapshot = unsorted.map((k) => ({ ...k }));

    assert.equal(sampleKeyframes(unsorted, 250, -1), 40);
    assert.equal(sampleKeyframes(unsorted, 750, -1), 90);
    assert.deepEqual(unsorted, snapshot);
  });

  it('uses the sorted fast path cleanly on frozen arrays', () => {
    const frozen = Object.freeze([
      Object.freeze({ timeMs: 0, value: 0 }),
      Object.freeze({ timeMs: 500, value: 50 }),
      Object.freeze({ timeMs: 1000, value: 100 }),
    ]);
    assert.equal(sampleKeyframes(frozen, 250, -1), 25);
    assert.equal(sampleKeyframes(frozen, 750, -1), 75);
  });

  it('handles duplicate timestamps without dividing by zero', () => {
    const step: Keyframe<number>[] = [
      { timeMs: 0, value: 0 },
      { timeMs: 500, value: 10 },
      { timeMs: 500, value: 90 },
      { timeMs: 1000, value: 100 },
    ];
    // At t = 500, matches first segment [0, 500] at right endpoint -> 10
    assert.equal(sampleKeyframes(step, 500, -1), 10);
    // Just after 500, interpolates from 90 -> 100
    assert.equal(sampleKeyframes(step, 750, -1), 95);

    // Direct duplicate-only pair
    const dupOnly: Keyframe<number>[] = [
      { timeMs: 100, value: 10 },
      { timeMs: 100, value: 90 },
    ];
    assert.equal(sampleKeyframes(dupOnly, 100, -1), 10);
  });
});

describe('evaluateTransform', () => {
  it('returns base transform values without keyframes property when no keyframes exist', () => {
    const base: Transform = {
      x: 10,
      y: 20,
      scaleX: 1.5,
      scaleY: 0.75,
      rotation: 45,
      opacity: 0.8,
    };
    const result = evaluateTransform(base, 500);
    assert.deepEqual(result, {
      x: 10,
      y: 20,
      scaleX: 1.5,
      scaleY: 0.75,
      rotation: 45,
      opacity: 0.8,
    });
    assert.equal('keyframes' in result, false);
  });

  it('evaluates animated channels and falls back for non-animated channels', () => {
    const transform: Transform = {
      x: 0,
      y: 50,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      keyframes: {
        x: [
          { timeMs: 0, value: 0 },
          { timeMs: 1000, value: 100 },
        ],
        scaleX: [
          { timeMs: 0, value: 1, easing: 'easeIn' },
          { timeMs: 1000, value: 3 },
        ],
        rotation: [
          { timeMs: 0, value: 0 },
          { timeMs: 1000, value: 180 },
        ],
        opacity: [
          { timeMs: 0, value: 0 },
          { timeMs: 1000, value: 1 },
        ],
      },
    };

    const result = evaluateTransform(transform, 500);
    assert.equal(result.x, 50);
    assert.equal(result.y, 50);
    assertClose(result.scaleX, 1.5);
    assert.equal(result.scaleY, 1);
    assert.equal(result.rotation, 90);
    assert.equal(result.opacity, 0.5);
    assert.equal('keyframes' in result, false);
  });

  it('clamps opacity to [0, 1] including bezier overshoot and out-of-range base values', () => {
    const overshootTransform: Transform = {
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1.5,
      keyframes: {
        opacity: [
          { timeMs: 0, value: 0, easing: 'bezier', bezier: [0.34, 1.56, 0.64, 1] },
          { timeMs: 1000, value: 1 },
        ],
      },
    };
    assert.equal(evaluateTransform(overshootTransform, 500).opacity, 1);

    const negativeTransform: Transform = {
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: -0.5,
    };
    assert.equal(evaluateTransform(negativeTransform, 0).opacity, 0);
  });
});
