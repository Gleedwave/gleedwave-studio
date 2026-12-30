import type { Keyframe, TimeMs, Transform } from '../core/schema';

const BEZIER_EPSILON = 1e-6;

function cubicBezier(t: number, p1x: number, p1y: number, p2x: number, p2y: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleDx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;

  // Newton-Raphson solve for curve parameter u where x(u) = t
  let u = t;
  for (let i = 0; i < 6; i++) {
    const xErr = sampleX(u) - t;
    if (Math.abs(xErr) < BEZIER_EPSILON) {
      return sampleY(u);
    }
    const dx = sampleDx(u);
    if (Math.abs(dx) < BEZIER_EPSILON) break;
    const nextU = u - xErr / dx;
    if (nextU < 0 || nextU > 1) break;
    u = nextU;
  }

  if (Math.abs(sampleX(u) - t) < BEZIER_EPSILON) {
    return sampleY(u);
  }

  // Bisection fallback when Newton-Raphson fails to converge
  let lo = 0;
  let hi = 1;
  u = t;
  for (let i = 0; i < 20; i++) {
    const xErr = sampleX(u) - t;
    if (Math.abs(xErr) < BEZIER_EPSILON) break;
    if (xErr < 0) {
      lo = u;
    } else {
      hi = u;
    }
    u = 0.5 * (lo + hi);
  }

  return sampleY(u);
}

function applyEasing(t: number, kf: Keyframe<number>): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (kf.easing) {
    case 'easeIn':
      return clamped * clamped;
    case 'easeOut':
      return 1 - (1 - clamped) * (1 - clamped);
    case 'easeInOut':
      return clamped < 0.5
        ? 2 * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
    case 'bezier': {
      const [p1x, p1y, p2x, p2y] = kf.bezier ?? [0.42, 0, 0.58, 1];
      return cubicBezier(clamped, p1x, p1y, p2x, p2y);
    }
    case 'linear':
    default:
      return clamped;
  }
}

function isSortedByTime(keyframes: readonly Keyframe<number>[]): boolean {
  for (let i = 1; i < keyframes.length; i++) {
    if (keyframes[i].timeMs < keyframes[i - 1].timeMs) {
      return false;
    }
  }
  return true;
}

export function sampleKeyframes(
  keyframes: readonly Keyframe<number>[] | undefined,
  clipRelativeMs: TimeMs,
  fallback: number
): number {
  if (!keyframes || keyframes.length === 0) return fallback;
  const sorted = isSortedByTime(keyframes)
    ? keyframes
    : [...keyframes].sort((a, b) => a.timeMs - b.timeMs);

  if (clipRelativeMs <= sorted[0].timeMs) return sorted[0].value;
  const last = sorted[sorted.length - 1];
  if (clipRelativeMs >= last.timeMs) return last.value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (clipRelativeMs >= a.timeMs && clipRelativeMs <= b.timeMs) {
      const span = b.timeMs - a.timeMs;
      if (span <= 0) return b.value;
      const eased = applyEasing((clipRelativeMs - a.timeMs) / span, a);
      return a.value + (b.value - a.value) * eased;
    }
  }
  return fallback;
}

export function evaluateTransform(transform: Transform, clipRelativeMs: TimeMs): Omit<Transform, 'keyframes'> {
  const kf = transform.keyframes;
  return {
    x: sampleKeyframes(kf?.x, clipRelativeMs, transform.x),
    y: sampleKeyframes(kf?.y, clipRelativeMs, transform.y),
    scaleX: sampleKeyframes(kf?.scaleX, clipRelativeMs, transform.scaleX),
    scaleY: sampleKeyframes(kf?.scaleY, clipRelativeMs, transform.scaleY),
    rotation: sampleKeyframes(kf?.rotation, clipRelativeMs, transform.rotation),
    opacity: Math.max(0, Math.min(1, sampleKeyframes(kf?.opacity, clipRelativeMs, transform.opacity))),
  };
}
