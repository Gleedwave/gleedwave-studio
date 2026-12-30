import type { ImageDataLike } from '../color/colorPipeline.ts';

export interface MaskPoint {
  /** Normalized horizontal coordinate in `[0, 1]`. */
  x: number;
  /** Normalized vertical coordinate in `[0, 1]`. */
  y: number;
}

export interface RectMaskShape {
  type: 'rect';
  /** Normalized center X in `[0, 1]`. */
  x: number;
  /** Normalized center Y in `[0, 1]`. */
  y: number;
  /** Normalized width in `[0, 1]`. */
  width: number;
  /** Normalized height in `[0, 1]`. */
  height: number;
  /** Optional corner radius in normalized units (relative to `min(frameWidth, frameHeight)`). */
  cornerRadius?: number;
}

export interface EllipseMaskShape {
  type: 'ellipse';
  /** Normalized center X in `[0, 1]`. */
  cx: number;
  /** Normalized center Y in `[0, 1]`. */
  cy: number;
  /** Normalized horizontal radius in `[0, 1]`. */
  rx: number;
  /** Normalized vertical radius in `[0, 1]`. */
  ry: number;
}

export interface PolygonMaskShape {
  type: 'polygon';
  /** Closed polygon vertices in normalized `[0, 1]` coordinates (requires >= 3 points). */
  points: readonly MaskPoint[];
}

export type MaskShape = RectMaskShape | EllipseMaskShape | PolygonMaskShape;

export interface MaskParams {
  shape: MaskShape;
  /** Edge feather width in pixels (0 = hard edge). */
  feather?: number;
  /** When true, inverts the mask so the interior is transparent and the exterior is kept. */
  invert?: boolean;
  /** Mask strength in `[0, 1]` (default: `1`; `0` bypasses the mask). */
  opacity?: number;
}

export interface ApplyMaskOptions {
  /** When true, mutates `imageData.data` in place instead of allocating a new buffer. */
  inPlace?: boolean;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0) return Math.hypot(px - ax, py - ay);
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / lenSq);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function signedDistancePolygon(
  points: readonly MaskPoint[],
  px: number,
  py: number,
  width: number,
  height: number
): number {
  const n = points.length;
  if (n < 3) return Infinity;

  let inside = false;
  let minDist = Infinity;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = points[j].x * width;
    const ay = points[j].y * height;
    const bx = points[i].x * width;
    const by = points[i].y * height;

    // Standard ray-casting parity test
    const intersects =
      ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax;
    if (intersects) inside = !inside;

    const d = distanceToSegment(px, py, ax, ay, bx, by);
    if (d < minDist) minDist = d;
  }

  return inside ? -minDist : minDist;
}

/**
 * Computes the signed distance (in pixels) from pixel `(px, py)` to the mask boundary.
 * Negative values are inside the mask, `0` is on the boundary, positive values are outside.
 */
export function signedDistanceToMask(
  shape: MaskShape,
  px: number,
  py: number,
  width: number,
  height: number
): number {
  switch (shape.type) {
    case 'rect': {
      const cx = shape.x * width;
      const cy = shape.y * height;
      const hx = Math.max(0, (shape.width * width) * 0.5);
      const hy = Math.max(0, (shape.height * height) * 0.5);
      const rawRadius = Math.max(0, (shape.cornerRadius ?? 0) * Math.min(width, height));
      const r = Math.min(rawRadius, hx, hy);

      const qx = Math.abs(px - cx) - (hx - r);
      const qy = Math.abs(py - cy) - (hy - r);
      return (
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
        Math.min(Math.max(qx, qy), 0) -
        r
      );
    }

    case 'ellipse': {
      const ecx = shape.cx * width;
      const ecy = shape.cy * height;
      const erx = shape.rx * width;
      const ery = shape.ry * height;
      if (erx <= 0 || ery <= 0) return Infinity;

      const dx = px - ecx;
      const dy = py - ecy;
      if (erx === ery) {
        return Math.hypot(dx, dy) - erx;
      }

      const k0 = Math.hypot(dx / erx, dy / ery);
      if (k0 === 0) return -Math.min(erx, ery);
      const k1 = Math.hypot(dx / (erx * erx), dy / (ery * ery));
      return (k0 * (k0 - 1)) / k1;
    }

    case 'polygon': {
      return signedDistancePolygon(shape.points, px, py, width, height);
    }
  }
}

/**
 * Returns `true` if pixel `(px, py)` lies inside or on the boundary of `shape`.
 */
export function isPointInMask(
  shape: MaskShape,
  px: number,
  py: number,
  width: number,
  height: number
): boolean {
  return signedDistanceToMask(shape, px, py, width, height) <= 0;
}

/**
 * Evaluates the feathered, optionally inverted mask alpha in `[0, 1]` at pixel `(px, py)`.
 */
export function evaluateMaskAlpha(
  params: MaskParams,
  px: number,
  py: number,
  width: number,
  height: number
): number {
  const opacity = clamp01(params.opacity ?? 1);
  if (opacity <= 0) return 1;

  const sdf = signedDistanceToMask(params.shape, px, py, width, height);
  const feather = Math.max(0, params.feather ?? 0);

  let alpha: number;
  if (feather <= 0) {
    alpha = sdf <= 0 ? 1 : 0;
  } else {
    const t = clamp01(0.5 - sdf / feather);
    alpha = t * t * (3 - 2 * t);
  }

  if (params.invert) {
    alpha = 1 - alpha;
  }

  return 1 - opacity + alpha * opacity;
}

/**
 * Applies a geometric alpha mask (`rect`, `ellipse`, or `polygon`) with optional
 * SDF edge feathering and inversion to an RGBA `ImageData` buffer.
 */
export function applyMask(
  imageData: ImageDataLike,
  params: MaskParams,
  options: ApplyMaskOptions = {}
): ImageDataLike {
  const { inPlace = false } = options;
  const { width, height, data: src } = imageData;
  const opacity = clamp01(params.opacity ?? 1);

  if (opacity <= 0 || width <= 0 || height <= 0) {
    if (inPlace) return imageData;
    return {
      width,
      height,
      data: new Uint8ClampedArray(src),
    };
  }

  const dst = inPlace ? src : new Uint8ClampedArray(src.length);

  for (let y = 0; y < height; y++) {
    const py = y + 0.5;
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const maskAlpha = evaluateMaskAlpha(params, x + 0.5, py, width, height);

      if (!inPlace) {
        dst[idx] = src[idx];
        dst[idx + 1] = src[idx + 1];
        dst[idx + 2] = src[idx + 2];
      }
      dst[idx + 3] = Math.round(src[idx + 3] * maskAlpha);
    }
  }

  return inPlace
    ? imageData
    : {
        width,
        height,
        data: dst,
      };
}
