/**
 * Cubic-Bezier Keyframe Easing & Interpolation Engine for Gleedwave Cut.
 *
 * Inspired by MASterSelects / After Effects curve evaluators:
 * - Accurate Newton-Raphson solver with bisection fallback for arbitrary
 *   cubic-bezier(x1, y1, x2, y2) control points (precision < 1e-6).
 * - Built-in presets (`linear`, `easeIn`, `easeOut`, `easeInOut`, `overshoot`)
 *   plus backwards-compatible aliases (`ease-in`, `ease-out`, `ease-in-out`, `bezier`).
 * - Eased audio/video fade envelope helper and curve sampling for UI previews.
 */

export type CubicBezierControlPoints = readonly [number, number, number, number];

export type EasingPresetName =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'bezier'
  | 'overshoot'
  | 'custom';

export const CUBIC_BEZIER_PRESETS: Record<
  Exclude<EasingPresetName, 'custom'>,
  CubicBezierControlPoints
> = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  'ease-in': [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  'ease-out': [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
  bezier: [0.25, 0.1, 0.25, 1],
  overshoot: [0.34, 1.56, 0.64, 1],
};

export interface EasingOptionMeta {
  id: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'bezier' | 'overshoot' | 'custom';
  label: string;
  controlPoints: CubicBezierControlPoints;
}

export const KEYFRAME_EASING_OPTIONS: readonly EasingOptionMeta[] = [
  { id: 'bezier', label: 'Bezier (Smooth)', controlPoints: CUBIC_BEZIER_PRESETS.bezier },
  { id: 'ease-in-out', label: 'Ease In-Out', controlPoints: CUBIC_BEZIER_PRESETS.easeInOut },
  { id: 'ease-in', label: 'Ease In', controlPoints: CUBIC_BEZIER_PRESETS.easeIn },
  { id: 'ease-out', label: 'Ease Out', controlPoints: CUBIC_BEZIER_PRESETS.easeOut },
  { id: 'linear', label: 'Linear', controlPoints: CUBIC_BEZIER_PRESETS.linear },
  { id: 'overshoot', label: 'Overshoot', controlPoints: CUBIC_BEZIER_PRESETS.overshoot },
  { id: 'custom', label: 'Custom Bezier', controlPoints: [0.33, 0, 0.2, 1] },
] as const;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/** Evaluates 1D cubic Bernstein polynomial B(u) with P0 = 0, P3 = 1. */
function sampleCurve(u: number, p1: number, p2: number): number {
  const c = 3 * p1;
  const b = 3 * (p2 - p1) - c;
  const a = 1 - c - b;
  return ((a * u + b) * u + c) * u;
}

/** Derivative dB(u)/du of 1D cubic Bernstein polynomial. */
function sampleCurveDerivative(u: number, p1: number, p2: number): number {
  const c = 3 * p1;
  const b = 3 * (p2 - p1) - c;
  const a = 1 - c - b;
  return (3 * a * u + 2 * b) * u + c;
}

/**
 * Solves cubic-bezier(x1, y1, x2, y2) at normalized time `x` in [0, 1].
 * Supports overshoot control points where y1 or y2 fall outside [0, 1].
 */
export function solveCubicBezier(
  x: number,
  controlPoints: CubicBezierControlPoints,
): number {
  const t = clamp01(x);
  if (t === 0) return 0;
  if (t === 1) return 1;

  const [rawX1, y1, rawX2, y2] = controlPoints;
  const x1 = clamp01(rawX1);
  const x2 = clamp01(rawX2);

  // Fast path for exact linear curves
  if (x1 === y1 && x2 === y2) return t;

  // 1. Newton-Raphson iterations (converges in 3-5 steps for typical curves)
  let u = t;
  for (let i = 0; i < 8; i += 1) {
    const err = sampleCurve(u, x1, x2) - t;
    if (Math.abs(err) < 1e-6) {
      return sampleCurve(u, y1, y2);
    }
    const deriv = sampleCurveDerivative(u, x1, x2);
    if (Math.abs(deriv) < 1e-6) break;
    u -= err / deriv;
  }

  // 2. Guaranteed bisection fallback on [0, 1]
  let lo = 0;
  let hi = 1;
  u = t;
  for (let i = 0; i < 20; i += 1) {
    const val = sampleCurve(u, x1, x2);
    const err = val - t;
    if (Math.abs(err) < 1e-6) break;
    if (err < 0) lo = u;
    else hi = u;
    u = 0.5 * (lo + hi);
  }

  return sampleCurve(u, y1, y2);
}

/**
 * Creates a reusable cubic-bezier easing function from custom control points.
 */
export function createCubicBezierEasing(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): (t: number) => number {
  const cp: CubicBezierControlPoints = [x1, y1, x2, y2];
  return (t: number) => solveCubicBezier(t, cp);
}

/**
 * Resolves the active cubic-bezier control points for a preset or custom curve.
 */
export function resolveBezierControlPoints(
  easing: EasingPresetName | string | undefined,
  customControlPoints?: CubicBezierControlPoints,
): CubicBezierControlPoints {
  if (customControlPoints && customControlPoints.length === 4) {
    return customControlPoints;
  }
  if (!easing || easing === 'custom') {
    return CUBIC_BEZIER_PRESETS.easeInOut;
  }
  if (easing in CUBIC_BEZIER_PRESETS) {
    return CUBIC_BEZIER_PRESETS[easing as Exclude<EasingPresetName, 'custom'>];
  }
  return CUBIC_BEZIER_PRESETS.linear;
}

/**
 * Evaluates normalized progress `t` in [0, 1] with any named easing preset
 * (`linear`, `easeIn`, `easeOut`, `easeInOut`, `bezier`, `overshoot`, `custom`)
 * or explicit cubic-bezier control points.
 */
export function evaluateEasing(
  t: number,
  easing: EasingPresetName | string = 'linear',
  customControlPoints?: CubicBezierControlPoints,
): number {
  const x = clamp01(t);
  if (easing === 'linear' && !customControlPoints) return x;
  const cp = resolveBezierControlPoints(easing, customControlPoints);
  return solveCubicBezier(x, cp);
}

/** Named direct helpers for ergonomic call sites. */
export const easingFns = {
  linear: (t: number): number => clamp01(t),
  easeIn: (t: number): number => solveCubicBezier(t, CUBIC_BEZIER_PRESETS.easeIn),
  easeOut: (t: number): number => solveCubicBezier(t, CUBIC_BEZIER_PRESETS.easeOut),
  easeInOut: (t: number): number => solveCubicBezier(t, CUBIC_BEZIER_PRESETS.easeInOut),
  bezier: (t: number): number => solveCubicBezier(t, CUBIC_BEZIER_PRESETS.bezier),
  overshoot: (t: number): number => solveCubicBezier(t, CUBIC_BEZIER_PRESETS.overshoot),
};

/**
 * Computes a smooth cubic-bezier fade multiplier in [0, 1] for video opacity
 * or audio gain envelopes (fade-in ramps with easeOut/easeInOut, fade-out
 * decays smoothly without abrupt clicks or visual snaps).
 */
export function evaluateEasedFade(
  localTime: number,
  duration: number,
  fadeIn: number,
  fadeOut: number,
  easing: EasingPresetName = 'easeInOut',
  customControlPoints?: CubicBezierControlPoints,
): number {
  let mult = 1;
  if (fadeIn > 0.01 && localTime < fadeIn) {
    const raw = clamp01(localTime / fadeIn);
    mult *= clamp01(evaluateEasing(raw, easing, customControlPoints));
  }
  const timeLeft = duration - localTime;
  if (fadeOut > 0.01 && timeLeft < fadeOut) {
    const raw = clamp01(timeLeft / fadeOut);
    mult *= clamp01(evaluateEasing(raw, easing, customControlPoints));
  }
  return mult;
}

/**
 * Samples a cubic-bezier curve into `steps + 1` points for graph/inspector previews.
 */
export function sampleBezierCurve(
  controlPoints: CubicBezierControlPoints,
  steps = 24,
): Array<{ x: number; y: number }> {
  const n = Math.max(2, Math.round(steps));
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n;
    out.push({ x, y: solveCubicBezier(x, controlPoints) });
  }
  return out;
}
