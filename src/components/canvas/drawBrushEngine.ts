/**
 * Vector Brush & Shape-Snap Engine for /design
 *
 * Ports the /board Procreate-inspired brush presets (Studio Pen, Fine Liner,
 * Chisel Marker, Highlighter, 6B Pencil, Calligraphy Brush, Eraser) into pure
 * resolution-independent SVG <path> layers (kind: 'shape', shapeType: 'custom-svg')
 * using `currentColor` so every drawn stroke is selectable, recolorable,
 * transformable, and exports crisply at 2160×2160 PNG or SVG.
 */

import { DEFAULT_BRUSH_PRESETS } from '../../board/brushPresets';
import { createId, type CanvasLayer } from './types';

export type DrawToolId =
  | 'pen'
  | 'fineliner'
  | 'marker'
  | 'highlighter'
  | 'pencil'
  | 'calligraphy'
  | 'eraser';

export interface DrawPoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface DrawBrushPreset {
  id: DrawToolId;
  label: string;
  boardPresetId?: string;
  defaultSize: number;
  defaultOpacity: number;
  defaultSmoothing: number;
  lineCap: 'round' | 'square' | 'butt';
  ribbon?: boolean;
  dashedGrain?: boolean;
  description: string;
}

function boardDefault(id: string, fallbackSize: number, fallbackOpacity: number, fallbackSmooth: number) {
  const found = DEFAULT_BRUSH_PRESETS.find((b) => b.id === id);
  return {
    size: found ? Math.max(2, Math.round(found.defaultSize)) : fallbackSize,
    opacity: found ? found.defaultOpacity : fallbackOpacity,
    smoothing: found ? found.smoothing : fallbackSmooth,
  };
}

const penDefaults = boardDefault('ink-studio', 8, 1, 0.55);
const pencilDefaults = boardDefault('sketch-6b', 6, 0.85, 0.25);

export const DESIGN_DRAW_PRESETS: DrawBrushPreset[] = [
  {
    id: 'pen',
    label: 'Pen',
    boardPresetId: 'ink-studio',
    defaultSize: penDefaults.size,
    defaultOpacity: penDefaults.opacity,
    defaultSmoothing: Math.max(0.45, penDefaults.smoothing),
    lineCap: 'round',
    description: 'Smooth Studio Pen ink',
  },
  {
    id: 'fineliner',
    label: 'Fine Liner',
    boardPresetId: 'sketch-technical',
    defaultSize: 3,
    defaultOpacity: 1,
    defaultSmoothing: 0.45,
    lineCap: 'round',
    description: 'Crisp technical linework',
  },
  {
    id: 'marker',
    label: 'Marker',
    defaultSize: 20,
    defaultOpacity: 0.9,
    defaultSmoothing: 0.45,
    lineCap: 'round',
    description: 'Bold graphic marker',
  },
  {
    id: 'highlighter',
    label: 'Highlighter',
    defaultSize: 38,
    defaultOpacity: 0.38,
    defaultSmoothing: 0.55,
    lineCap: 'butt',
    description: 'Translucent wide highlight',
  },
  {
    id: 'pencil',
    label: 'Pencil',
    boardPresetId: 'sketch-6b',
    defaultSize: pencilDefaults.size,
    defaultOpacity: pencilDefaults.opacity,
    defaultSmoothing: pencilDefaults.smoothing,
    lineCap: 'round',
    dashedGrain: true,
    description: '6B graphite sketch stroke',
  },
  {
    id: 'calligraphy',
    label: 'Calligraphy',
    defaultSize: 16,
    defaultOpacity: 1,
    defaultSmoothing: 0.6,
    lineCap: 'round',
    ribbon: true,
    description: 'Variable-width nib brush',
  },
  {
    id: 'eraser',
    label: 'Eraser',
    boardPresetId: 'se-textured-eraser',
    defaultSize: 24,
    defaultOpacity: 1,
    defaultSmoothing: 0,
    lineCap: 'round',
    description: 'Click or drag to erase drawn strokes',
  },
];

export interface DrawToolState {
  toolId: DrawToolId;
  size: number;
  opacity: number;
  smoothing: number;
  color: string;
  shapeSnap: boolean;
}

export const DEFAULT_DRAW_TOOL_STATE: DrawToolState = {
  toolId: 'pen',
  size: penDefaults.size,
  opacity: 1,
  smoothing: 0.5,
  color: '#1f3a2e',
  shapeSnap: false,
};

export const DRAW_COLOR_SWATCHES = [
  '#1f3a2e',
  '#0f172a',
  '#ffffff',
  '#8c3b2b',
  '#1d4ed8',
  '#eab308',
  '#ec4899',
  '#10b981',
  '#7c3aed',
  '#f97316',
];

export function getDrawPreset(toolId: DrawToolId): DrawBrushPreset {
  return DESIGN_DRAW_PRESETS.find((p) => p.id === toolId) ?? DESIGN_DRAW_PRESETS[0];
}

/**
 * Smooth a polyline using Chaikin / weighted moving-average passes controlled by `smoothing` (0..1).
 */
export function smoothDrawPoints(points: DrawPoint[], smoothing: number): DrawPoint[] {
  if (points.length < 3 || smoothing <= 0.02) return points;
  const passes = smoothing >= 0.65 ? 3 : smoothing >= 0.35 ? 2 : 1;
  const weight = Math.min(0.45, Math.max(0.12, smoothing * 0.45));
  let cur = points;
  for (let p = 0; p < passes; p++) {
    const next: DrawPoint[] = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      const prev = cur[i - 1];
      const curr = cur[i];
      const nxt = cur[i + 1];
      next.push({
        x: curr.x * (1 - 2 * weight) + (prev.x + nxt.x) * weight,
        y: curr.y * (1 - 2 * weight) + (prev.y + nxt.y) * weight,
        pressure: curr.pressure,
      });
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

/**
 * Convert points into a silky quadratic Bezier SVG path string.
 */
export function pointsToSmoothSvgPath(points: DrawPoint[], offsetX = 0, offsetY = 0): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const x = +(points[0].x - offsetX).toFixed(2);
    const y = +(points[0].y - offsetY).toFixed(2);
    return `M ${x} ${y} L ${(x + 0.1).toFixed(2)} ${(y + 0.1).toFixed(2)}`;
  }
  const p0x = +(points[0].x - offsetX).toFixed(2);
  const p0y = +(points[0].y - offsetY).toFixed(2);
  if (points.length === 2) {
    const p1x = +(points[1].x - offsetX).toFixed(2);
    const p1y = +(points[1].y - offsetY).toFixed(2);
    return `M ${p0x} ${p0y} L ${p1x} ${p1y}`;
  }
  let d = `M ${p0x} ${p0y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const cx = +(points[i].x - offsetX).toFixed(2);
    const cy = +(points[i].y - offsetY).toFixed(2);
    const mx = +(((points[i].x + points[i + 1].x) / 2) - offsetX).toFixed(2);
    const my = +(((points[i].y + points[i + 1].y) / 2) - offsetY).toFixed(2);
    d += ` Q ${cx} ${cy} ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` L ${+(last.x - offsetX).toFixed(2)} ${+(last.y - offsetY).toFixed(2)}`;
  return d;
}

/**
 * Build a variable-width filled calligraphy ribbon <path> using a 35-degree nib angle + tapered ends.
 */
export function pointsToCalligraphyRibbonPath(
  points: DrawPoint[],
  baseSize: number,
  offsetX = 0,
  offsetY = 0,
): string {
  if (points.length < 2) {
    const cx = +(points[0]?.x - offsetX || 0).toFixed(2);
    const cy = +(points[0]?.y - offsetY || 0).toFixed(2);
    const r = +(baseSize / 2).toFixed(2);
    return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  }

  const nibAngle = (35 * Math.PI) / 180;
  const leftSide: Array<{ x: number; y: number }> = [];
  const rightSide: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const angle = Math.atan2(dy, dx);

    // Taper smoothly at start and end of stroke
    const t = i / (points.length - 1);
    const taper = Math.min(1, t * 8, (1 - t) * 8);
    // Nib modulation: thick perpendicular to nib, thin along nib
    const nibFactor = 0.28 + 0.72 * Math.abs(Math.sin(angle - nibAngle));
    const halfWidth = Math.max(0.9, (baseSize * 0.55) * nibFactor * (0.35 + 0.65 * taper));

    const px = points[i].x - offsetX;
    const py = points[i].y - offsetY;
    leftSide.push({ x: px + nx * halfWidth, y: py + ny * halfWidth });
    rightSide.push({ x: px - nx * halfWidth, y: py - ny * halfWidth });
  }

  let d = `M ${leftSide[0].x.toFixed(2)} ${leftSide[0].y.toFixed(2)}`;
  for (let i = 1; i < leftSide.length; i++) {
    d += ` L ${leftSide[i].x.toFixed(2)} ${leftSide[i].y.toFixed(2)}`;
  }
  for (let i = rightSide.length - 1; i >= 0; i--) {
    d += ` L ${rightSide[i].x.toFixed(2)} ${rightSide[i].y.toFixed(2)}`;
  }
  d += ' Z';
  return d;
}

export type SnappedGeometry =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number };

/**
 * Lightweight shape-snap recognizer for lines, circles/ellipses, and rectangles.
 */
export function tryRecognizeSnapShape(points: DrawPoint[]): SnappedGeometry | null {
  if (points.length < 6) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLen = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }

  const bw = maxX - minX;
  const bh = maxY - minY;
  const diag = Math.hypot(bw, bh);
  if (diag < 28) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const endDist = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Straight line check
  if (endDist > diag * 0.78 && pathLen < endDist * 1.2) {
    let maxDev = 0;
    for (const p of points) {
      const num = Math.abs(
        (last.y - first.y) * p.x - (last.x - first.x) * p.y + last.x * first.y - last.y * first.x,
      );
      const dev = num / (endDist || 1);
      if (dev > maxDev) maxDev = dev;
    }
    if (maxDev <= Math.max(12, endDist * 0.085)) {
      return { kind: 'line', x1: first.x, y1: first.y, x2: last.x, y2: last.y };
    }
  }

  // 2. Closed shape checks (circle/ellipse or rectangle)
  const isClosed = endDist <= Math.max(52, diag * 0.36) && bw >= 24 && bh >= 24;
  if (!isClosed) return null;

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = bw / 2;
  const ry = bh / 2;

  // Radial error against ellipse
  let ellipseErrSum = 0;
  let rectErrSum = 0;
  for (const p of points) {
    const nx = (p.x - cx) / (rx || 1);
    const ny = (p.y - cy) / (ry || 1);
    ellipseErrSum += Math.abs(Math.hypot(nx, ny) - 1);

    const dEdge = Math.min(
      Math.abs(p.x - minX),
      Math.abs(p.x - maxX),
      Math.abs(p.y - minY),
      Math.abs(p.y - maxY),
    );
    rectErrSum += dEdge / Math.max(bw, bh);
  }

  const avgEllipseErr = ellipseErrSum / points.length;
  const avgRectErr = rectErrSum / points.length;

  if (avgEllipseErr < 0.19 && avgEllipseErr <= avgRectErr + 0.04) {
    // Snap near-circles to perfect circles
    const aspect = rx / ry;
    if (aspect > 0.84 && aspect < 1.18) {
      const r = (rx + ry) / 2;
      return { kind: 'ellipse', cx, cy, rx: r, ry: r };
    }
    return { kind: 'ellipse', cx, cy, rx, ry };
  }

  if (avgRectErr < 0.12) {
    return { kind: 'rect', x: minX, y: minY, w: bw, h: bh };
  }

  return null;
}

/**
 * Commit a finished freehand stroke (or shape-snapped primitive) into a selectable,
 * recolorable `custom-svg` CanvasLayer using `currentColor`.
 */
export function buildVectorStrokeLayer(
  rawPoints: DrawPoint[],
  state: DrawToolState,
): CanvasLayer | null {
  if (rawPoints.length === 0 || state.toolId === 'eraser') return null;

  const preset = getDrawPreset(state.toolId);
  const strokeSize = Math.max(1, state.size);
  const pad = Math.ceil(strokeSize * 0.85) + 4;

  const snapped = state.shapeSnap ? tryRecognizeSnapShape(rawPoints) : null;

  if (snapped) {
    if (snapped.kind === 'line') {
      const minX = Math.min(snapped.x1, snapped.x2) - pad;
      const minY = Math.min(snapped.y1, snapped.y2) - pad;
      const w = Math.max(pad * 2, Math.abs(snapped.x2 - snapped.x1) + pad * 2);
      const h = Math.max(pad * 2, Math.abs(snapped.y2 - snapped.y1) + pad * 2);
      const x1 = +(snapped.x1 - minX).toFixed(2);
      const y1 = +(snapped.y1 - minY).toFixed(2);
      const x2 = +(snapped.x2 - minX).toFixed(2);
      const y2 = +(snapped.y2 - minY).toFixed(2);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" fill="none"><path d="M ${x1} ${y1} L ${x2} ${y2}" stroke="currentColor" stroke-width="${strokeSize}" stroke-linecap="${preset.lineCap}" stroke-linejoin="round"/></svg>`;
      return createStrokeLayer(minX, minY, w, h, svg, state, 'Drawn Line');
    }

    if (snapped.kind === 'ellipse') {
      const minX = snapped.cx - snapped.rx - pad;
      const minY = snapped.cy - snapped.ry - pad;
      const w = snapped.rx * 2 + pad * 2;
      const h = snapped.ry * 2 + pad * 2;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" fill="none"><ellipse cx="${(w / 2).toFixed(2)}" cy="${(h / 2).toFixed(2)}" rx="${snapped.rx.toFixed(2)}" ry="${snapped.ry.toFixed(2)}" stroke="currentColor" stroke-width="${strokeSize}" stroke-linecap="round"/></svg>`;
      return createStrokeLayer(minX, minY, w, h, svg, state, 'Drawn Circle');
    }

    if (snapped.kind === 'rect') {
      const minX = snapped.x - pad;
      const minY = snapped.y - pad;
      const w = snapped.w + pad * 2;
      const h = snapped.h + pad * 2;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" fill="none"><rect x="${pad.toFixed(2)}" y="${pad.toFixed(2)}" width="${snapped.w.toFixed(2)}" height="${snapped.h.toFixed(2)}" rx="4" stroke="currentColor" stroke-width="${strokeSize}" stroke-linejoin="round"/></svg>`;
      return createStrokeLayer(minX, minY, w, h, svg, state, 'Drawn Rectangle');
    }
  }

  const pts = smoothDrawPoints(rawPoints, state.smoothing);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const boxX = minX - pad;
  const boxY = minY - pad;
  const w = Math.max(pad * 2, maxX - minX + pad * 2);
  const h = Math.max(pad * 2, maxY - minY + pad * 2);

  let svg: string;
  if (preset.ribbon) {
    const d = pointsToCalligraphyRibbonPath(pts, strokeSize, boxX, boxY);
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}"><path d="${d}" fill="currentColor"/></svg>`;
  } else {
    const d = pointsToSmoothSvgPath(pts, boxX, boxY);
    const dashAttr = preset.dashedGrain
      ? ` stroke-dasharray="${Math.max(1.5, strokeSize * 0.45).toFixed(1)} ${(strokeSize * 0.14).toFixed(1)}"`
      : '';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" fill="none"><path d="${d}" stroke="currentColor" stroke-width="${strokeSize}" stroke-linecap="${preset.lineCap}" stroke-linejoin="round"${dashAttr}/></svg>`;
  }

  return createStrokeLayer(boxX, boxY, w, h, svg, state, `${preset.label} Stroke`);
}

function createStrokeLayer(
  x: number,
  y: number,
  w: number,
  h: number,
  customSvg: string,
  state: DrawToolState,
  name: string,
): CanvasLayer {
  return {
    id: createId('draw'),
    kind: 'shape',
    name,
    x: Math.round(x),
    y: Math.round(y),
    w: Math.max(8, Math.round(w)),
    h: Math.max(8, Math.round(h)),
    rotation: 0,
    opacity: Math.max(0.05, Math.min(1, state.opacity)),
    visible: true,
    locked: false,
    shapeType: 'custom-svg',
    fill: state.color,
    customSvg,
  };
}
