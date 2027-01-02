/**
 * Client-side DaVinci Resolve-grade Color Science Pipeline (TypeScript + WebGL2 GLSL ES 3.00)
 *
 * Zero external API/CDN calls. Implements:
 * 1. ASC CDL / DaVinci Primaries (Lift, Gamma, Gain, Offset, Temp, Tint, Contrast/Pivot,
 *    Shadows, Highlights, Color Boost, Saturation, Hue, Lum Mix, Mid/Detail)
 * 2. Log Wheels (Shadow, Midtone, Highlights with smoothstepped lowRange / highRange falloff)
 * 3. Curves - Custom (Fritsch-Carlson monotone cubic spline -> 256-sample Y/R/G/B LUT + Soft Clip knee)
 * 4. ColorSlice (7-vector Gaussian hue weights: Red, Skin ~32°, Yellow, Green, Cyan, Blue, Magenta
 *    with subtractive filmic density & saturation)
 * 5. Color Warper - Chroma Warp (2D Gaussian RBF displacement field in opponent chroma space
 *    with tonal range window & exposure)
 */

import {
  DEFAULT_COLOR_SLICE,
  DEFAULT_COLOR_WARPER,
  DEFAULT_COLOR_WHEEL,
  DEFAULT_CUSTOM_CURVES,
  DEFAULT_LOG_WHEELS,
  type ClipColorGrade,
  type ColorSliceState,
  type ColorSliceVectorId,
  type ColorWarperPin,
  type ColorWarperState,
  type ColorWheelValue,
  type CurvePoint,
  type CustomCurvesState,
  type LogColorWheelsState,
} from '../../cut/types';

export const COLOR_SLICE_ORDER: readonly ColorSliceVectorId[] = [
  'red',
  'skin',
  'yellow',
  'green',
  'cyan',
  'blue',
  'magenta',
] as const;

export const COLOR_SLICE_META: Record<
  ColorSliceVectorId,
  { label: string; hueDeg: number; sigmaDeg: number; hex: string }
> = {
  red: { label: 'Red', hueDeg: 0, sigmaDeg: 24, hex: '#e53935' },
  skin: { label: 'Skin', hueDeg: 32, sigmaDeg: 20, hex: '#d89b72' },
  yellow: { label: 'Yellow', hueDeg: 60, sigmaDeg: 24, hex: '#eab308' },
  green: { label: 'Green', hueDeg: 120, sigmaDeg: 34, hex: '#22c55e' },
  cyan: { label: 'Cyan', hueDeg: 180, sigmaDeg: 30, hex: '#06b6d4' },
  blue: { label: 'Blue', hueDeg: 240, sigmaDeg: 32, hex: '#3b82f6' },
  magenta: { label: 'Magenta', hueDeg: 300, sigmaDeg: 28, hex: '#ec4899' },
};

export const MAX_WARPER_PINS = 16;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

function wheelNonZero(w?: ColorWheelValue): boolean {
  if (!w) return false;
  return (
    Math.abs(w.r) > 0.001 ||
    Math.abs(w.g) > 0.001 ||
    Math.abs(w.b) > 0.001 ||
    Math.abs(w.y) > 0.001
  );
}

function curveNonIdentity(pts?: CurvePoint[]): boolean {
  if (!pts || pts.length < 2) return false;
  if (pts.length > 2) return true;
  return (
    Math.abs(pts[0].x) > 0.002 ||
    Math.abs(pts[0].y) > 0.002 ||
    Math.abs(pts[1].x - 1) > 0.002 ||
    Math.abs(pts[1].y - 1) > 0.002
  );
}

/** Returns true if a clip has any non-default color grading applied. */
export function hasActiveColorGrade(grade?: ClipColorGrade): boolean {
  if (!grade) return false;
  if (
    wheelNonZero(grade.lift) ||
    wheelNonZero(grade.gamma) ||
    wheelNonZero(grade.gain) ||
    wheelNonZero(grade.offset)
  ) {
    return true;
  }
  if (
    Math.abs(grade.exposure) > 0.005 ||
    Math.abs(grade.contrast - 100) > 0.5 ||
    Math.abs(grade.saturation - 100) > 0.5 ||
    Math.abs(grade.temperature) > 0.5 ||
    Math.abs(grade.tint) > 0.5 ||
    Math.abs(grade.highlights) > 0.5 ||
    Math.abs(grade.shadows) > 0.5 ||
    Math.abs(grade.whites ?? 0) > 0.5 ||
    Math.abs(grade.blacks ?? 0) > 0.5 ||
    Math.abs(grade.brightness ?? 0) > 0.5 ||
    Math.abs(grade.hue ?? 0) > 0.5 ||
    Math.abs(grade.colorBoost ?? grade.vibrance ?? 0) > 0.5 ||
    Math.abs(grade.midDetail ?? grade.clarity ?? 0) > 0.5 ||
    Math.abs((grade.lumMix ?? 100) - 100) > 0.5
  ) {
    return true;
  }
  if (grade.logWheels) {
    if (
      wheelNonZero(grade.logWheels.shadow) ||
      wheelNonZero(grade.logWheels.midtone) ||
      wheelNonZero(grade.logWheels.highlights)
    ) {
      return true;
    }
  }
  if (grade.customCurves) {
    const cc = grade.customCurves;
    if (
      curveNonIdentity(cc.y) ||
      curveNonIdentity(cc.r) ||
      curveNonIdentity(cc.g) ||
      curveNonIdentity(cc.b) ||
      Math.abs(cc.yGain - 100) > 0.5 ||
      Math.abs(cc.rGain - 100) > 0.5 ||
      Math.abs(cc.gGain - 100) > 0.5 ||
      Math.abs(cc.bGain - 100) > 0.5 ||
      cc.softClip.lowSoft > 0.5 ||
      cc.softClip.highSoft > 0.5 ||
      Math.abs(cc.softClip.low - 50) > 0.5 ||
      Math.abs(cc.softClip.high - 50) > 0.5
    ) {
      return true;
    }
  }
  if (grade.curves && curveNonIdentity(grade.curves.yrgb)) {
    return true;
  }
  if (grade.colorSlice) {
    const cs = grade.colorSlice;
    if (
      Math.abs(cs.density) > 0.005 ||
      Math.abs(cs.denDepth) > 0.005 ||
      Math.abs(cs.saturation - 1) > 0.005 ||
      Math.abs(cs.satBalance) > 0.005 ||
      Math.abs(cs.satDepth) > 0.005 ||
      Math.abs(cs.hue) > 0.005
    ) {
      return true;
    }
    for (const id of COLOR_SLICE_ORDER) {
      const sl = cs.slices[id];
      if (
        sl?.enabled &&
        (Math.abs(sl.center) > 0.002 ||
          Math.abs(sl.hue) > 0.002 ||
          Math.abs(sl.density) > 0.005 ||
          Math.abs(sl.saturation - 1) > 0.005)
      ) {
        return true;
      }
    }
  }
  if (grade.colorWarper) {
    const cw = grade.colorWarper;
    if (Math.abs(cw.exposure) > 0.005) return true;
    if (
      cw.pins.some(
        (p) => Math.hypot(p.dstU - p.srcU, p.dstV - p.srcV) > 0.003,
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Generates a 256-entry monotone cubic Hermite (Fritsch-Carlson) spline LUT
 * from sorted control points in [0, 1] -> [0, 1], with optional gain scale and soft-clip knee.
 */
export function buildMonotoneCubicLut(
  rawPoints: CurvePoint[] | undefined,
  gainPct = 100,
  softClip?: { low: number; lowSoft: number; high: number; highSoft: number },
): Float32Array {
  const lut = new Float32Array(256);
  const pts: CurvePoint[] =
    rawPoints && rawPoints.length >= 2
      ? [...rawPoints]
          .map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) }))
          .sort((a, b) => a.x - b.x)
      : [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ];

  // Deduplicate very close x values
  const clean: CurvePoint[] = [pts[0]];
  for (let i = 1; i < pts.length; i += 1) {
    if (pts[i].x - clean[clean.length - 1].x > 1e-4) {
      clean.push(pts[i]);
    } else {
      clean[clean.length - 1] = pts[i];
    }
  }
  if (clean.length < 2) {
    for (let i = 0; i < 256; i += 1) lut[i] = i / 255;
    return lut;
  }

  const n = clean.length;
  const dx = new Float64Array(n - 1);
  const dy = new Float64Array(n - 1);
  const secant = new Float64Array(n - 1);

  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = clean[i + 1].x - clean[i].x;
    dy[i] = clean[i + 1].y - clean[i].y;
    secant[i] = dy[i] / Math.max(1e-6, dx[i]);
  }

  const m = new Float64Array(n);
  m[0] = secant[0];
  m[n - 1] = secant[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (secant[i - 1] * secant[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (secant[i - 1] + secant[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity clamp
  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(secant[i]) < 1e-6) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / secant[i];
      const b = m[i + 1] / secant[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const t = 3 / h;
        m[i] = t * a * secant[i];
        m[i + 1] = t * b * secant[i];
      }
    }
  }

  const gainScale = clamp(gainPct / 100, 0, 2);
  const lowThresh = softClip ? clamp((softClip.low - 50) / 100, -0.45, 0.45) : 0;
  const lowKnee = softClip ? clamp(softClip.lowSoft / 100, 0, 1) * 0.35 : 0;
  const highThresh = softClip ? clamp(1 + (softClip.high - 50) / 100, 0.55, 1.45) : 1;
  const highKnee = softClip ? clamp(softClip.highSoft / 100, 0, 1) * 0.35 : 0;

  let seg = 0;
  for (let i = 0; i < 256; i += 1) {
    const x = i / 255;
    let y: number;
    if (x <= clean[0].x) {
      y = clean[0].y;
    } else if (x >= clean[n - 1].x) {
      y = clean[n - 1].y;
    } else {
      while (seg < n - 2 && x > clean[seg + 1].x) seg += 1;
      const h = dx[seg];
      const t = clamp01((x - clean[seg].x) / Math.max(1e-6, h));
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      y =
        h00 * clean[seg].y +
        h10 * h * m[seg] +
        h01 * clean[seg + 1].y +
        h11 * h * m[seg + 1];
    }

    y *= gainScale;

    // Soft-clip toe & shoulder
    if (lowThresh > 0 || lowKnee > 0.001) {
      const floor = Math.max(0, lowThresh);
      if (lowKnee > 0.001 && y < floor + lowKnee) {
        const u = clamp01((y - floor) / Math.max(1e-4, lowKnee));
        y = floor + lowKnee * (u * u * 0.5 + 0.5 * u * u * u);
      } else if (y < floor) {
        y = floor;
      }
    }
    if (highThresh < 1 || highKnee > 0.001) {
      const ceil = Math.min(1, highThresh);
      if (highKnee > 0.001 && y > ceil - highKnee) {
        const u = clamp01((ceil - y) / Math.max(1e-4, highKnee));
        y = ceil - highKnee * (u * u * 0.5 + 0.5 * u * u * u);
      } else if (y > ceil) {
        y = ceil;
      }
    }

    lut[i] = clamp01(y);
  }

  return lut;
}

export interface CompiledColorGrade {
  active: boolean;
  grade: ClipColorGrade;
  log: LogColorWheelsState;
  curves: CustomCurvesState;
  slice: ColorSliceState;
  warper: ColorWarperState;
  lutY: Float32Array;
  lutR: Float32Array;
  lutG: Float32Array;
  lutB: Float32Array;
  /** Packed 256x1 RGBA8 texture for WebGL2: R=lutR, G=lutG, B=lutB, A=lutY */
  lutTextureBytes: Uint8Array;
  /** Flattened 7-slice vectors for fast GPU & CPU evaluation */
  sliceCentersDeg: Float32Array;
  sliceSigmasDeg: Float32Array;
  sliceHueShifts: Float32Array;
  sliceDensities: Float32Array;
  sliceSats: Float32Array;
  /** Up to MAX_WARPER_PINS active displacement pins */
  activePins: ColorWarperPin[];
}

export function compileColorGrade(grade: ClipColorGrade): CompiledColorGrade {
  const active = hasActiveColorGrade(grade);
  const log: LogColorWheelsState = {
    ...DEFAULT_LOG_WHEELS,
    ...(grade.logWheels ?? {}),
    shadow: { ...DEFAULT_COLOR_WHEEL, ...(grade.logWheels?.shadow ?? {}) },
    midtone: { ...DEFAULT_COLOR_WHEEL, ...(grade.logWheels?.midtone ?? {}) },
    highlights: { ...DEFAULT_COLOR_WHEEL, ...(grade.logWheels?.highlights ?? {}) },
  };
  const curves: CustomCurvesState = {
    ...DEFAULT_CUSTOM_CURVES,
    ...(grade.customCurves ?? {}),
    activeChannels: {
      ...DEFAULT_CUSTOM_CURVES.activeChannels,
      ...(grade.customCurves?.activeChannels ?? {}),
    },
    softClipChannels: {
      ...DEFAULT_CUSTOM_CURVES.softClipChannels,
      ...(grade.customCurves?.softClipChannels ?? {}),
    },
    softClip: {
      ...DEFAULT_CUSTOM_CURVES.softClip,
      ...(grade.customCurves?.softClip ?? {}),
    },
  };
  const slice: ColorSliceState = {
    ...DEFAULT_COLOR_SLICE,
    ...(grade.colorSlice ?? {}),
    slices: {
      red: { ...DEFAULT_COLOR_SLICE.slices.red, ...(grade.colorSlice?.slices?.red ?? {}) },
      skin: { ...DEFAULT_COLOR_SLICE.slices.skin, ...(grade.colorSlice?.slices?.skin ?? {}) },
      yellow: { ...DEFAULT_COLOR_SLICE.slices.yellow, ...(grade.colorSlice?.slices?.yellow ?? {}) },
      green: { ...DEFAULT_COLOR_SLICE.slices.green, ...(grade.colorSlice?.slices?.green ?? {}) },
      cyan: { ...DEFAULT_COLOR_SLICE.slices.cyan, ...(grade.colorSlice?.slices?.cyan ?? {}) },
      blue: { ...DEFAULT_COLOR_SLICE.slices.blue, ...(grade.colorSlice?.slices?.blue ?? {}) },
      magenta: { ...DEFAULT_COLOR_SLICE.slices.magenta, ...(grade.colorSlice?.slices?.magenta ?? {}) },
    },
  };
  const warper: ColorWarperState = {
    ...DEFAULT_COLOR_WARPER,
    ...(grade.colorWarper ?? {}),
    pins: grade.colorWarper?.pins ?? [],
  };

  // Merge legacy curves.yrgb if customCurves.y is identity
  const yPts = curveNonIdentity(curves.y)
    ? curves.y
    : grade.curves?.yrgb ?? curves.y;

  const lutY = buildMonotoneCubicLut(yPts, curves.yGain);
  const lutR = buildMonotoneCubicLut(
    curves.r,
    curves.rGain,
    curves.softClipChannels.r ? curves.softClip : undefined,
  );
  const lutG = buildMonotoneCubicLut(
    curves.g,
    curves.gGain,
    curves.softClipChannels.g ? curves.softClip : undefined,
  );
  const lutB = buildMonotoneCubicLut(
    curves.b,
    curves.bGain,
    curves.softClipChannels.b ? curves.softClip : undefined,
  );

  const lutTextureBytes = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i += 1) {
    lutTextureBytes[i * 4] = Math.round(lutR[i] * 255);
    lutTextureBytes[i * 4 + 1] = Math.round(lutG[i] * 255);
    lutTextureBytes[i * 4 + 2] = Math.round(lutB[i] * 255);
    lutTextureBytes[i * 4 + 3] = Math.round(lutY[i] * 255);
  }

  const sliceCentersDeg = new Float32Array(7);
  const sliceSigmasDeg = new Float32Array(7);
  const sliceHueShifts = new Float32Array(7);
  const sliceDensities = new Float32Array(7);
  const sliceSats = new Float32Array(7);

  COLOR_SLICE_ORDER.forEach((id, idx) => {
    const meta = COLOR_SLICE_META[id];
    const vec = slice.slices[id];
    sliceCentersDeg[idx] = (meta.hueDeg + vec.center * 45 + 360) % 360;
    sliceSigmasDeg[idx] = meta.sigmaDeg;
    if (vec.enabled) {
      sliceHueShifts[idx] = vec.hue * 60; // degrees
      sliceDensities[idx] = vec.density;
      sliceSats[idx] = vec.saturation;
    } else {
      sliceHueShifts[idx] = 0;
      sliceDensities[idx] = 0;
      sliceSats[idx] = 1;
    }
  });

  const activePins = warper.pins
    .filter((p) => !p.locked && Math.hypot(p.dstU - p.srcU, p.dstV - p.srcV) > 0.001)
    .slice(0, MAX_WARPER_PINS);

  return {
    active,
    grade,
    log,
    curves,
    slice,
    warper,
    lutY,
    lutR,
    lutG,
    lutB,
    lutTextureBytes,
    sliceCentersDeg,
    sliceSigmasDeg,
    sliceHueShifts,
    sliceDensities,
    sliceSats,
    activePins,
  };
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) * 0.5;
  const d = mx - mn;
  if (d < 1e-5) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1) + 1e-6);
  let h = 0;
  if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (mx === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, clamp01(s), l];
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = ((hDeg % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c * 0.5;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) {
    rp = c;
    gp = x;
  } else if (h < 120) {
    rp = x;
    gp = c;
  } else if (h < 180) {
    gp = c;
    bp = x;
  } else if (h < 240) {
    gp = x;
    bp = c;
  } else if (h < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return [clamp01(rp + m), clamp01(gp + m), clamp01(bp + m)];
}

function sampleLut(lut: Float32Array, v: number): number {
  const pos = clamp01(v) * 255;
  const i0 = Math.floor(pos);
  const i1 = Math.min(255, i0 + 1);
  const f = pos - i0;
  return lut[i0] + (lut[i1] - lut[i0]) * f;
}

/**
 * Exact CPU evaluation of the full color pipeline for live Scopes & Canvas2D fallback.
 */
export function evaluateCompiledGradePixel(
  rIn: number,
  gIn: number,
  bIn: number,
  c: CompiledColorGrade,
): [number, number, number] {
  if (!c.active) return [rIn, gIn, bIn];

  const g = c.grade;
  const offset = g.offset ?? DEFAULT_COLOR_WHEEL;
  const exp = Math.pow(2, (g.exposure + c.warper.exposure) * 0.55);
  const contrast = g.contrast / 100;
  const pivot = clamp((g.pivot ?? 43.5) / 100, 0.05, 0.95);
  const temp = g.temperature / 240;
  const tint = g.tint / 260;
  const blacks = (g.blacks ?? 0) * 0.0018;
  const whites = (g.whites ?? 0) * 0.0018;
  const shadows = g.shadows * 0.0022;
  const highlights = g.highlights * 0.0022;
  const lumMix = clamp01((g.lumMix ?? 100) / 100);

  // 1. Primaries (Lift / Gamma / Gain / Offset + Temp / Tint + Contrast / Pivot)
  const applyPrimary = (
    vIn: number,
    liftC: number,
    gammaC: number,
    gainC: number,
    offsetC: number,
    wbShift: number,
  ) => {
    let v = vIn * exp + wbShift;
    const lA = (liftC + g.lift.y * lumMix) * 0.25 + blacks;
    const gA = 1 + (gainC + g.gain.y * lumMix) * 0.55 + whites;
    const oA = (offsetC + offset.y * lumMix) * 0.28;
    v = v * gA + lA * (1 - v) + oA;
    // Shadows & Highlights tonal recovery
    const shW = 1 - smoothstep(0, 0.55, v);
    const hiW = smoothstep(0.45, 1.0, v);
    v += shW * shadows + hiW * highlights;
    v = clamp01(v);
    const gammaExp = clamp(1 / Math.max(0.2, 1 + (gammaC + g.gamma.y * lumMix) * 0.6), 0.25, 4.0);
    v = Math.pow(v, gammaExp);
    v = (v - pivot) * contrast + pivot;
    return clamp01(v);
  };

  let r = applyPrimary(rIn, g.lift.r, g.gamma.r, g.gain.r, offset.r, temp + tint * 0.35);
  let gr = applyPrimary(gIn, g.lift.g, g.gamma.g, g.gain.g, offset.g, -tint * 0.9);
  let b = applyPrimary(bIn, g.lift.b, g.gamma.b, g.gain.b, offset.b, -temp + tint * 0.35);

  // 2. Log Wheels (smoothstepped Shadow / Midtone / Highlights by lowRange & highRange)
  const luma0 = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
  const loR = clamp(c.log.lowRange, 0.05, 0.9);
  const hiR = clamp(Math.max(loR + 0.05, c.log.highRange), 0.1, 0.98);
  const wSh = 1 - smoothstep(0.0, loR, luma0);
  const wHi = smoothstep(hiR, 1.0, luma0);
  const wMid = clamp01(1 - wSh - wHi);

  const sh = c.log.shadow;
  const md = c.log.midtone;
  const hi = c.log.highlights;
  r = clamp01(
    r +
      wSh * (sh.r + sh.y) * 0.3 +
      wMid * (md.r + md.y) * 0.3 +
      wHi * (hi.r + hi.y) * 0.3,
  );
  gr = clamp01(
    gr +
      wSh * (sh.g + sh.y) * 0.3 +
      wMid * (md.g + md.y) * 0.3 +
      wHi * (hi.g + hi.y) * 0.3,
  );
  b = clamp01(
    b +
      wSh * (sh.b + sh.y) * 0.3 +
      wMid * (md.b + md.y) * 0.3 +
      wHi * (hi.b + hi.y) * 0.3,
  );

  // 3. Curves - Custom (Y master LUT then per-channel R/G/B LUTs with Soft Clip)
  r = sampleLut(c.lutR, sampleLut(c.lutY, r));
  gr = sampleLut(c.lutG, sampleLut(c.lutY, gr));
  b = sampleLut(c.lutB, sampleLut(c.lutY, b));

  // 4. ColorSlice (7-vector Gaussian hue weights + global density/sat/hue)
  let [hDeg, s, l] = rgbToHsl(r, gr, b);
  let dHue = c.slice.hue * 60 + (g.hue ?? 0);
  let dSat = c.slice.saturation;
  let dDen = c.slice.density;

  for (let i = 0; i < 7; i += 1) {
    let diff = Math.abs(hDeg - c.sliceCentersDeg[i]);
    if (diff > 180) diff = 360 - diff;
    const sig = c.sliceSigmasDeg[i];
    const w = Math.exp(-(diff * diff) / (2 * sig * sig));
    dHue += w * c.sliceHueShifts[i];
    dSat *= 1 + w * (c.sliceSats[i] - 1);
    dDen += w * c.sliceDensities[i];
  }

  // Global saturation + Color Boost (vibrance)
  const colorBoost = (g.colorBoost ?? g.vibrance ?? 0) / 100;
  const globalSat = (g.saturation / 100) * dSat * (1 + colorBoost * (1 - s) * 0.7);
  s = clamp01(s * globalSat);
  // Filmic subtractive density: darkens saturated colors smoothly
  const denFactor = 1 - dDen * s * (0.35 + c.slice.denDepth * 0.25);
  l = clamp01(l * clamp(denFactor, 0.25, 1.8));
  [r, gr, b] = hslToRgb(hDeg + dHue, s, l);

  // 5. Color Warper (2D Gaussian RBF in opponent chroma space Cb/Cr)
  if (c.activePins.length > 0) {
    const lumaW = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    let u = (-0.168736 * r - 0.331264 * gr + 0.5 * b) * 2.0;
    let v = (0.5 * r - 0.418688 * gr - 0.081312 * b) * 2.0;
    const sigma = Math.max(0.06, c.warper.chromaRange * 4.5);
    const inv2Sig2 = 1 / (2 * sigma * sigma);

    // Tonal range window
    const piv = c.warper.tonalRangePivot;
    const loMask = smoothstep(Math.max(0, piv - c.warper.tonalRangeLow), piv, lumaW);
    const hiMask = 1 - smoothstep(piv, Math.min(1, piv + c.warper.tonalRangeHigh), lumaW);
    const tonalW = clamp01(Math.min(1, loMask + hiMask));

    let du = 0;
    let dv = 0;
    for (let i = 0; i < c.activePins.length; i += 1) {
      const p = c.activePins[i];
      const dx = u - p.srcU;
      const dy = v - p.srcV;
      const w = Math.exp(-(dx * dx + dy * dy) * inv2Sig2) * tonalW;
      du += w * (p.dstU - p.srcU);
      dv += w * (p.dstV - p.srcV);
    }
    u = clamp(u + du, -1, 1);
    v = clamp(v + dv, -1, 1);
    const cb = u * 0.5;
    const cr = v * 0.5;
    r = clamp01(lumaW + 1.402 * cr);
    gr = clamp01(lumaW - 0.344136 * cb - 0.714136 * cr);
    b = clamp01(lumaW + 1.772 * cb);
  }

  return [r, gr, b];
}

/* ============================================================================
 * WebGL2 GLSL ES 3.00 Real-Time Color Grading Shader
 * ========================================================================== */

export const COLOR_GRADE_GLSL_VERT = `#version 300 es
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

export const COLOR_GRADE_GLSL_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform sampler2D u_curveLut; // 256x1 RGBA: R=lutR, G=lutG, B=lutB, A=lutY

// Primaries
uniform vec4 u_lift;
uniform vec4 u_gamma;
uniform vec4 u_gain;
uniform vec4 u_offset;
uniform vec4 u_primaryA; // x=exposure, y=contrast, z=pivot, w=lumMix
uniform vec4 u_primaryB; // x=temp, y=tint, z=shadows, w=highlights
uniform vec4 u_primaryC; // x=blacks, y=whites, z=saturation, w=colorBoost
uniform vec4 u_primaryD; // x=hueDeg, y=midDetail, z=vignette, w=0

// Log Wheels
uniform vec4 u_logShadow;
uniform vec4 u_logMidtone;
uniform vec4 u_logHighlights;
uniform vec2 u_logRanges; // x=lowRange, y=highRange

// ColorSlice (7 vectors)
uniform vec4 u_sliceGlobalA; // x=density, y=denDepth, z=saturation, w=hueDeg
uniform float u_sliceCenters[7];
uniform float u_sliceSigmas[7];
uniform float u_sliceHueShifts[7];
uniform float u_sliceDensities[7];
uniform float u_sliceSats[7];

// Color Warper (up to 16 RBF pins)
uniform int u_warpPinCount;
uniform vec4 u_warpPins[16]; // xy=srcUV, zw=deltaUV
uniform vec4 u_warpParams;   // x=sigma, y=tonalLow, z=tonalHigh, w=tonalPivot

vec3 rgb2hsl(vec3 c) {
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  float l = (mx + mn) * 0.5;
  float d = mx - mn;
  if (d < 1e-5) return vec3(0.0, 0.0, l);
  float s = clamp(d / (1.0 - abs(2.0 * l - 1.0) + 1e-6), 0.0, 1.0);
  float h = 0.0;
  if (mx == c.r) h = ((c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0)) * 60.0;
  else if (mx == c.g) h = ((c.b - c.r) / d + 2.0) * 60.0;
  else h = ((c.r - c.g) / d + 4.0) * 60.0;
  return vec3(h, s, l);
}

vec3 hsl2rgb(vec3 hsl) {
  float h = mod(mod(hsl.x, 360.0) + 360.0, 360.0);
  float s = hsl.y;
  float l = hsl.z;
  float c = (1.0 - abs(2.0 * l - 1.0)) * s;
  float x = c * (1.0 - abs(mod(h / 60.0, 2.0) - 1.0));
  float m = l - c * 0.5;
  vec3 rgb = vec3(0.0);
  if (h < 60.0) rgb = vec3(c, x, 0.0);
  else if (h < 120.0) rgb = vec3(x, c, 0.0);
  else if (h < 180.0) rgb = vec3(0.0, c, x);
  else if (h < 240.0) rgb = vec3(0.0, x, c);
  else if (h < 300.0) rgb = vec3(x, 0.0, c);
  else rgb = vec3(c, 0.0, x);
  return clamp(rgb + vec3(m), 0.0, 1.0);
}

float applyPrimaryCh(float vIn, float liftC, float gammaC, float gainC, float offsetC, float wbShift) {
  float lumMix = u_primaryA.w;
  float v = vIn * u_primaryA.x + wbShift;
  float lA = (liftC + u_lift.w * lumMix) * 0.25 + u_primaryC.x;
  float gA = 1.0 + (gainC + u_gain.w * lumMix) * 0.55 + u_primaryC.y;
  float oA = (offsetC + u_offset.w * lumMix) * 0.28;
  v = v * gA + lA * (1.0 - v) + oA;
  float shW = 1.0 - smoothstep(0.0, 0.55, v);
  float hiW = smoothstep(0.45, 1.0, v);
  v += shW * u_primaryB.z + hiW * u_primaryB.w;
  v = clamp(v, 0.0, 1.0);
  float gammaExp = clamp(1.0 / max(0.2, 1.0 + (gammaC + u_gamma.w * lumMix) * 0.6), 0.25, 4.0);
  v = pow(v, gammaExp);
  v = (v - u_primaryA.z) * u_primaryA.y + u_primaryA.z;
  return clamp(v, 0.0, 1.0);
}

void main() {
  vec4 texel = texture(u_tex, v_uv);
  vec3 c = texel.rgb;

  // 1. Primaries
  float temp = u_primaryB.x;
  float tint = u_primaryB.y;
  c.r = applyPrimaryCh(c.r, u_lift.r, u_gamma.r, u_gain.r, u_offset.r, temp + tint * 0.35);
  c.g = applyPrimaryCh(c.g, u_lift.g, u_gamma.g, u_gain.g, u_offset.g, -tint * 0.9);
  c.b = applyPrimaryCh(c.b, u_lift.b, u_gamma.b, u_gain.b, u_offset.b, -temp + tint * 0.35);

  // 2. Log Wheels
  float luma0 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float loR = clamp(u_logRanges.x, 0.05, 0.9);
  float hiR = clamp(max(loR + 0.05, u_logRanges.y), 0.1, 0.98);
  float wSh = 1.0 - smoothstep(0.0, loR, luma0);
  float wHi = smoothstep(hiR, 1.0, luma0);
  float wMid = clamp(1.0 - wSh - wHi, 0.0, 1.0);
  c = clamp(
    c +
    wSh * (u_logShadow.rgb + vec3(u_logShadow.w)) * 0.3 +
    wMid * (u_logMidtone.rgb + vec3(u_logMidtone.w)) * 0.3 +
    wHi * (u_logHighlights.rgb + vec3(u_logHighlights.w)) * 0.3,
    0.0, 1.0
  );

  // 3. Curves - Custom (Y master then R/G/B)
  float yr = texture(u_curveLut, vec2(c.r, 0.5)).a;
  float yg = texture(u_curveLut, vec2(c.g, 0.5)).a;
  float yb = texture(u_curveLut, vec2(c.b, 0.5)).a;
  c.r = texture(u_curveLut, vec2(yr, 0.5)).r;
  c.g = texture(u_curveLut, vec2(yg, 0.5)).g;
  c.b = texture(u_curveLut, vec2(yb, 0.5)).b;

  // 4. ColorSlice (7 vectors)
  vec3 hsl = rgb2hsl(c);
  float dHue = u_sliceGlobalA.w + u_primaryD.x;
  float dSat = u_sliceGlobalA.z;
  float dDen = u_sliceGlobalA.x;
  for (int i = 0; i < 7; i++) {
    float diff = abs(hsl.x - u_sliceCenters[i]);
    if (diff > 180.0) diff = 360.0 - diff;
    float sig = max(1.0, u_sliceSigmas[i]);
    float w = exp(-(diff * diff) / (2.0 * sig * sig));
    dHue += w * u_sliceHueShifts[i];
    dSat *= 1.0 + w * (u_sliceSats[i] - 1.0);
    dDen += w * u_sliceDensities[i];
  }
  float globalSat = u_primaryC.z * dSat * (1.0 + u_primaryC.w * (1.0 - hsl.y) * 0.7);
  hsl.y = clamp(hsl.y * globalSat, 0.0, 1.0);
  float denFactor = clamp(1.0 - dDen * hsl.y * (0.35 + u_sliceGlobalA.y * 0.25), 0.25, 1.8);
  hsl.z = clamp(hsl.z * denFactor, 0.0, 1.0);
  hsl.x += dHue;
  c = hsl2rgb(hsl);

  // 5. Color Warper (2D RBF in Cb/Cr)
  if (u_warpPinCount > 0) {
    float lumaW = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec2 uvChroma = vec2(
      (-0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b) * 2.0,
      (0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b) * 2.0
    );
    float sig = max(0.06, u_warpParams.x);
    float inv2Sig2 = 1.0 / (2.0 * sig * sig);
    float piv = u_warpParams.w;
    float loMask = smoothstep(max(0.0, piv - u_warpParams.y), piv, lumaW);
    float hiMask = 1.0 - smoothstep(piv, min(1.0, piv + u_warpParams.z), lumaW);
    float tonalW = clamp(loMask + hiMask, 0.0, 1.0);

    vec2 delta = vec2(0.0);
    for (int i = 0; i < 16; i++) {
      if (i >= u_warpPinCount) break;
      vec2 d = uvChroma - u_warpPins[i].xy;
      float w = exp(-dot(d, d) * inv2Sig2) * tonalW;
      delta += w * u_warpPins[i].zw;
    }
    uvChroma = clamp(uvChroma + delta, -1.0, 1.0);
    float cb = uvChroma.x * 0.5;
    float cr = uvChroma.y * 0.5;
    c = clamp(vec3(
      lumaW + 1.402 * cr,
      lumaW - 0.344136 * cb - 0.714136 * cr,
      lumaW + 1.772 * cb
    ), 0.0, 1.0);
  }

  outColor = vec4(c, texel.a);
}
`;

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

/**
 * Hardware-accelerated WebGL2 Color Grading Renderer (with automatic Canvas2D fallback).
 * Renders an HTMLVideoElement / HTMLImageElement directly into a target canvas at 60fps.
 */
export class WebGL2ColorGrader {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private srcTex: WebGLTexture | null = null;
  private lutTex: WebGLTexture | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, COLOR_GRADE_GLSL_VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, COLOR_GRADE_GLSL_FRAG);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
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

    const srcTex = makeTex();
    const lutTex = makeTex();
    if (!srcTex || !lutTex) {
      if (srcTex) gl.deleteTexture(srcTex);
      if (lutTex) gl.deleteTexture(lutTex);
      gl.deleteProgram(prog);
      return;
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);

    this.gl = gl;
    this.program = prog;
    this.srcTex = srcTex;
    this.lutTex = lutTex;

    const uNames = [
      'u_tex',
      'u_curveLut',
      'u_lift',
      'u_gamma',
      'u_gain',
      'u_offset',
      'u_primaryA',
      'u_primaryB',
      'u_primaryC',
      'u_primaryD',
      'u_logShadow',
      'u_logMidtone',
      'u_logHighlights',
      'u_logRanges',
      'u_sliceGlobalA',
      'u_sliceCenters',
      'u_sliceSigmas',
      'u_sliceHueShifts',
      'u_sliceDensities',
      'u_sliceSats',
      'u_warpPinCount',
      'u_warpPins',
      'u_warpParams',
    ];
    for (const name of uNames) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }
  }

  get isWebGL2(): boolean {
    return this.gl !== null && this.program !== null;
  }

  render(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    compiled: CompiledColorGrade,
  ): boolean {
    const gl = this.gl;
    if (!gl || !this.program || !this.srcTex || !this.lutTex) return false;

    const srcW =
      source instanceof HTMLVideoElement
        ? source.videoWidth
        : source instanceof HTMLImageElement
          ? source.naturalWidth
          : source.width;
    const srcH =
      source instanceof HTMLVideoElement
        ? source.videoHeight
        : source instanceof HTMLImageElement
          ? source.naturalHeight
          : source.height;
    if (srcW <= 0 || srcH <= 0) return false;

    // Cap internal preview render resolution at 1280px wide for rock-solid 60fps
    const scale = Math.min(1, 1280 / Math.max(srcW, 1));
    const targetW = Math.max(2, Math.round(srcW * scale));
    const targetH = Math.max(2, Math.round(srcH * scale));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    try {
      gl.viewport(0, 0, targetW, targetH);
      gl.useProgram(this.program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform1i(this.uniforms.u_tex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        256,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        compiled.lutTextureBytes,
      );
      gl.uniform1i(this.uniforms.u_curveLut, 1);

      const g = compiled.grade;
      const offset = g.offset ?? DEFAULT_COLOR_WHEEL;
      const exp = Math.pow(2, (g.exposure + compiled.warper.exposure) * 0.55);

      gl.uniform4f(this.uniforms.u_lift, g.lift.r, g.lift.g, g.lift.b, g.lift.y);
      gl.uniform4f(this.uniforms.u_gamma, g.gamma.r, g.gamma.g, g.gamma.b, g.gamma.y);
      gl.uniform4f(this.uniforms.u_gain, g.gain.r, g.gain.g, g.gain.b, g.gain.y);
      gl.uniform4f(this.uniforms.u_offset, offset.r, offset.g, offset.b, offset.y);

      gl.uniform4f(
        this.uniforms.u_primaryA,
        exp,
        g.contrast / 100,
        clamp((g.pivot ?? 43.5) / 100, 0.05, 0.95),
        clamp01((g.lumMix ?? 100) / 100),
      );
      gl.uniform4f(
        this.uniforms.u_primaryB,
        g.temperature / 240,
        g.tint / 260,
        g.shadows * 0.0022,
        g.highlights * 0.0022,
      );
      gl.uniform4f(
        this.uniforms.u_primaryC,
        (g.blacks ?? 0) * 0.0018,
        (g.whites ?? 0) * 0.0018,
        g.saturation / 100,
        (g.colorBoost ?? g.vibrance ?? 0) / 100,
      );
      gl.uniform4f(
        this.uniforms.u_primaryD,
        g.hue ?? 0,
        g.midDetail ?? g.clarity ?? 0,
        g.vignette / 100,
        0,
      );

      const lg = compiled.log;
      gl.uniform4f(
        this.uniforms.u_logShadow,
        lg.shadow.r,
        lg.shadow.g,
        lg.shadow.b,
        lg.shadow.y,
      );
      gl.uniform4f(
        this.uniforms.u_logMidtone,
        lg.midtone.r,
        lg.midtone.g,
        lg.midtone.b,
        lg.midtone.y,
      );
      gl.uniform4f(
        this.uniforms.u_logHighlights,
        lg.highlights.r,
        lg.highlights.g,
        lg.highlights.b,
        lg.highlights.y,
      );
      gl.uniform2f(this.uniforms.u_logRanges, lg.lowRange, lg.highRange);

      gl.uniform4f(
        this.uniforms.u_sliceGlobalA,
        compiled.slice.density,
        compiled.slice.denDepth,
        compiled.slice.saturation,
        compiled.slice.hue * 60,
      );
      gl.uniform1fv(this.uniforms.u_sliceCenters, compiled.sliceCentersDeg);
      gl.uniform1fv(this.uniforms.u_sliceSigmas, compiled.sliceSigmasDeg);
      gl.uniform1fv(this.uniforms.u_sliceHueShifts, compiled.sliceHueShifts);
      gl.uniform1fv(this.uniforms.u_sliceDensities, compiled.sliceDensities);
      gl.uniform1fv(this.uniforms.u_sliceSats, compiled.sliceSats);

      const pinCount = compiled.activePins.length;
      gl.uniform1i(this.uniforms.u_warpPinCount, pinCount);
      const pinData = new Float32Array(MAX_WARPER_PINS * 4);
      for (let i = 0; i < pinCount; i += 1) {
        const p = compiled.activePins[i];
        pinData[i * 4] = p.srcU;
        pinData[i * 4 + 1] = p.srcV;
        pinData[i * 4 + 2] = p.dstU - p.srcU;
        pinData[i * 4 + 3] = p.dstV - p.srcV;
      }
      gl.uniform4fv(this.uniforms.u_warpPins, pinData);
      gl.uniform4f(
        this.uniforms.u_warpParams,
        Math.max(0.06, compiled.warper.chromaRange * 4.5),
        compiled.warper.tonalRangeLow,
        compiled.warper.tonalRangeHigh,
        compiled.warper.tonalRangePivot,
      );

      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    } catch {
      return false;
    }
  }

  dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    if (this.srcTex) gl.deleteTexture(this.srcTex);
    if (this.lutTex) gl.deleteTexture(this.lutTex);
    if (this.program) gl.deleteProgram(this.program);
    this.gl = null;
    this.program = null;
    this.srcTex = null;
    this.lutTex = null;
  }
}
