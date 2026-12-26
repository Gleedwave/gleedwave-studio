import type { PhotoLayer, SnapGuide } from './types';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapResult {
  x: number;
  y: number;
  guides: SnapGuide[];
}

interface SnapStop {
  value: number;
  kind: 'canvas-center' | 'canvas-edge' | 'layer';
  refStart: number;
  refEnd: number;
}

/**
 * Computes axis-aligned bounding box of a layer (approximated for rotated layers).
 */
export function getLayerAabb(layer: PhotoLayer): BoundingBox {
  const { x, y, width, height, rotation } = layer;
  if (!rotation || Math.abs(rotation % 360) < 0.01) {
    return { x, y, width, height };
  }
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const cx = x + width / 2;
  const cy = y + height / 2;
  const bw = width * cos + height * sin;
  const bh = width * sin + height * cos;
  return {
    x: cx - bw / 2,
    y: cy - bh / 2,
    width: bw,
    height: bh,
  };
}

/**
 * Computes snapped X/Y position and visible alignment guides for a dragged layer
 * against artboard edges/center and all visible unlocked sibling layers.
 */
export function computeSnapForDrag(params: {
  movingId: string;
  candidate: BoundingBox;
  docWidth: number;
  docHeight: number;
  layers: PhotoLayer[];
  threshold: number;
}): SnapResult {
  const { movingId, candidate, docWidth, docHeight, layers, threshold } = params;

  const verticalStops: SnapStop[] = [
    { value: 0, kind: 'canvas-edge', refStart: 0, refEnd: docHeight },
    { value: docWidth / 2, kind: 'canvas-center', refStart: 0, refEnd: docHeight },
    { value: docWidth, kind: 'canvas-edge', refStart: 0, refEnd: docHeight },
  ];

  const horizontalStops: SnapStop[] = [
    { value: 0, kind: 'canvas-edge', refStart: 0, refEnd: docWidth },
    { value: docHeight / 2, kind: 'canvas-center', refStart: 0, refEnd: docWidth },
    { value: docHeight, kind: 'canvas-edge', refStart: 0, refEnd: docWidth },
  ];

  for (const other of layers) {
    if (other.id === movingId || !other.visible) continue;
    const box = getLayerAabb(other);
    verticalStops.push(
      { value: box.x, kind: 'layer', refStart: box.y, refEnd: box.y + box.height },
      { value: box.x + box.width / 2, kind: 'layer', refStart: box.y, refEnd: box.y + box.height },
      { value: box.x + box.width, kind: 'layer', refStart: box.y, refEnd: box.y + box.height },
    );
    horizontalStops.push(
      { value: box.y, kind: 'layer', refStart: box.x, refEnd: box.x + box.width },
      { value: box.y + box.height / 2, kind: 'layer', refStart: box.x, refEnd: box.x + box.width },
      { value: box.y + box.height, kind: 'layer', refStart: box.x, refEnd: box.x + box.width },
    );
  }

  const movingXEdges = [
    { offset: 0, pos: candidate.x },
    { offset: candidate.width / 2, pos: candidate.x + candidate.width / 2 },
    { offset: candidate.width, pos: candidate.x + candidate.width },
  ];

  const movingYEdges = [
    { offset: 0, pos: candidate.y },
    { offset: candidate.height / 2, pos: candidate.y + candidate.height / 2 },
    { offset: candidate.height, pos: candidate.y + candidate.height },
  ];

  let bestDx: number | null = null;
  let bestXDist = threshold + 0.001;
  let bestVStop: SnapStop | null = null;

  for (const edge of movingXEdges) {
    for (const stop of verticalStops) {
      const diff = stop.value - edge.pos;
      const dist = Math.abs(diff);
      if (dist < bestXDist) {
        bestXDist = dist;
        bestDx = diff;
        bestVStop = stop;
      }
    }
  }

  let bestDy: number | null = null;
  let bestYDist = threshold + 0.001;
  let bestHStop: SnapStop | null = null;

  for (const edge of movingYEdges) {
    for (const stop of horizontalStops) {
      const diff = stop.value - edge.pos;
      const dist = Math.abs(diff);
      if (dist < bestYDist) {
        bestYDist = dist;
        bestDy = diff;
        bestHStop = stop;
      }
    }
  }

  const snappedX = bestDx !== null ? candidate.x + bestDx : candidate.x;
  const snappedY = bestDy !== null ? candidate.y + bestDy : candidate.y;
  const guides: SnapGuide[] = [];

  if (bestVStop) {
    guides.push({
      orientation: 'V',
      position: bestVStop.value,
      start: Math.min(bestVStop.refStart, snappedY),
      end: Math.max(bestVStop.refEnd, snappedY + candidate.height),
      kind: bestVStop.kind,
    });
  }

  if (bestHStop) {
    guides.push({
      orientation: 'H',
      position: bestHStop.value,
      start: Math.min(bestHStop.refStart, snappedX),
      end: Math.max(bestHStop.refEnd, snappedX + candidate.width),
      kind: bestHStop.kind,
    });
  }

  return {
    x: snappedX,
    y: snappedY,
    guides,
  };
}

export const ROTATION_SNAP_ANGLES = [0, 45, 90, 135, 180, -45, -90, -135, -180];
