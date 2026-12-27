/**
 * Native TypeScript + Canvas 2D Retouching, Selection, Frame Mask & Font Export Engine.
 * Zero WASM bloat — 100% COEP-safe and client-side.
 */

import type { FrameMaskKind, PhotoLayer, RetouchBrushSettings } from './types';

export interface Point2D {
  x: number;
  y: number;
}

export interface MagicWandSelection {
  layerId: string;
  width: number;
  height: number;
  mask: Uint8Array; // 1 = selected, 0 = unselected
  pixelCount: number;
  overlayDataUrl: string;
}

function drawSoftDab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  hardnessPct: number,
  color: string,
  alpha: number,
) {
  const r = Math.max(1, radius);
  const hard = Math.max(0.05, Math.min(0.99, hardnessPct / 100));
  ctx.save();
  ctx.globalAlpha = Math.max(0.01, Math.min(1, alpha));
  if (hard >= 0.95) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const grad = ctx.createRadialGradient(x, y, r * hard * 0.7, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function applyBrushStroke(
  canvas: HTMLCanvasElement,
  from: Point2D,
  to: Point2D,
  settings: RetouchBrushSettings,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const radius = Math.max(1, settings.size / 2);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(1, radius * 0.28);
  const steps = Math.max(1, Math.ceil(dist / step));
  const dabAlpha = Math.min(1, (settings.opacity / 100) * (steps > 1 ? 0.55 : 1));

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    drawSoftDab(ctx, x, y, radius, settings.hardness, settings.color, dabAlpha);
  }
  ctx.restore();
}

export function applyEraserStroke(
  canvas: HTMLCanvasElement,
  from: Point2D,
  to: Point2D,
  settings: RetouchBrushSettings,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const radius = Math.max(1, settings.size / 2);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(1, radius * 0.28);
  const steps = Math.max(1, Math.ceil(dist / step));
  const dabAlpha = Math.min(1, (settings.opacity / 100) * (steps > 1 ? 0.65 : 1));

  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    drawSoftDab(ctx, x, y, radius, settings.hardness, 'rgba(0,0,0,1)', dabAlpha);
  }
  ctx.restore();
}

/**
 * Spot Healing / Blemish Remover:
 * Samples surrounding pixels from an outer ring around (cx, cy) and blends them
 * inward with smooth radial feathering + texture preservation.
 */
export function applySpotHeal(
  canvas: HTMLCanvasElement,
  cx: number,
  cy: number,
  size: number,
  hardnessPct: number,
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const r = Math.max(3, Math.round(size / 2));
  const outerR = Math.round(r * 1.65);
  const x0 = Math.max(0, Math.floor(cx - outerR));
  const y0 = Math.max(0, Math.floor(cy - outerR));
  const x1 = Math.min(canvas.width - 1, Math.ceil(cx + outerR));
  const y1 = Math.min(canvas.height - 1, Math.ceil(cy + outerR));
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  if (bw < 3 || bh < 3) return;

  const imgData = ctx.getImageData(x0, y0, bw, bh);
  const data = imgData.data;
  const srcCopy = new Uint8ClampedArray(data);

  // Collect ring samples around the blemish
  let ringR = 0;
  let ringG = 0;
  let ringB = 0;
  let ringCount = 0;
  const r2 = r * r;
  const outerR2 = outerR * outerR;

  for (let py = 0; py < bh; py++) {
    const dy = y0 + py - cy;
    for (let px = 0; px < bw; px++) {
      const dx = x0 + px - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2 && d2 <= outerR2) {
        const idx = (py * bw + px) * 4;
        if (srcCopy[idx + 3] > 20) {
          ringR += srcCopy[idx];
          ringG += srcCopy[idx + 1];
          ringB += srcCopy[idx + 2];
          ringCount++;
        }
      }
    }
  }
  if (ringCount === 0) return;
  ringR /= ringCount;
  ringG /= ringCount;
  ringB /= ringCount;

  const hard = Math.max(0.15, Math.min(0.95, hardnessPct / 100));
  for (let py = 0; py < bh; py++) {
    const dy = y0 + py - cy;
    for (let px = 0; px < bw; px++) {
      const dx = x0 + px - cx;
      const d = Math.hypot(dx, dy);
      if (d > r) continue;

      const idx = (py * bw + px) * 4;
      // Sample mirrored point from outer ring for natural texture synthesis
      const angle = Math.atan2(dy, dx);
      const sampleDist = r + (r - d) * 0.45 + 2;
      const sx = Math.max(0, Math.min(bw - 1, Math.round(cx - x0 + Math.cos(angle) * sampleDist)));
      const sy = Math.max(0, Math.min(bh - 1, Math.round(cy - y0 + Math.sin(angle) * sampleDist)));
      const sIdx = (sy * bw + sx) * 4;

      const targetR = srcCopy[sIdx] * 0.55 + ringR * 0.45;
      const targetG = srcCopy[sIdx + 1] * 0.55 + ringG * 0.45;
      const targetB = srcCopy[sIdx + 2] * 0.55 + ringB * 0.45;

      const norm = d / r;
      const weight =
        norm <= hard ? 1 : Math.max(0, 1 - (norm - hard) / Math.max(0.05, 1 - hard));
      const smoothW = weight * weight * (3 - 2 * weight);

      data[idx] = Math.round(srcCopy[idx] + (targetR - srcCopy[idx]) * smoothW);
      data[idx + 1] = Math.round(srcCopy[idx + 1] + (targetG - srcCopy[idx + 1]) * smoothW);
      data[idx + 2] = Math.round(srcCopy[idx + 2] + (targetB - srcCopy[idx + 2]) * smoothW);
    }
  }

  ctx.putImageData(imgData, x0, y0);
}

/**
 * Clone Stamp: copies pixels from source (srcX, srcY) onto destination (dstX, dstY)
 * using a feathered circular brush mask.
 */
export function applyCloneStamp(
  canvas: HTMLCanvasElement,
  srcX: number,
  srcY: number,
  dstX: number,
  dstY: number,
  settings: RetouchBrushSettings,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const r = Math.max(2, Math.round(settings.size / 2));
  const diam = r * 2;

  const stamp = document.createElement('canvas');
  stamp.width = diam;
  stamp.height = diam;
  const sctx = stamp.getContext('2d');
  if (!sctx) return;

  // Draw source region
  sctx.drawImage(canvas, srcX - r, srcY - r, diam, diam, 0, 0, diam, diam);
  // Mask with soft radial brush
  sctx.globalCompositeOperation = 'destination-in';
  drawSoftDab(sctx, r, r, r, settings.hardness, 'rgba(0,0,0,1)', settings.opacity / 100);

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(stamp, dstX - r, dstY - r);
  ctx.restore();
}

/**
 * Magic Wand / Quick Selection flood-fill with color tolerance.
 */
export function computeMagicWandSelection(
  canvas: HTMLCanvasElement,
  layerId: string,
  startX: number,
  startY: number,
  tolerance: number,
): MagicWandSelection | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const w = canvas.width;
  const h = canvas.height;
  const sx = Math.max(0, Math.min(w - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(h - 1, Math.round(startY)));

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const seedIdx = (sy * w + sx) * 4;
  const seedR = data[seedIdx];
  const seedG = data[seedIdx + 1];
  const seedB = data[seedIdx + 2];
  const seedA = data[seedIdx + 3];

  const threshSq = Math.max(4, tolerance * tolerance * 3);
  const mask = new Uint8Array(w * h);
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const startPos = sy * w + sx;
  visited[startPos] = 1;
  queue[tail++] = startPos;
  let pixelCount = 0;

  while (head < tail) {
    const pos = queue[head++];
    const pi = pos * 4;
    const dr = data[pi] - seedR;
    const dg = data[pi + 1] - seedG;
    const db = data[pi + 2] - seedB;
    const da = data[pi + 3] - seedA;
    if (dr * dr + dg * dg + db * db + da * da * 0.5 > threshSq) continue;

    mask[pos] = 1;
    pixelCount++;

    const x = pos % w;
    const y = (pos - x) / w;
    if (x > 0 && !visited[pos - 1]) {
      visited[pos - 1] = 1;
      queue[tail++] = pos - 1;
    }
    if (x < w - 1 && !visited[pos + 1]) {
      visited[pos + 1] = 1;
      queue[tail++] = pos + 1;
    }
    if (y > 0 && !visited[pos - w]) {
      visited[pos - w] = 1;
      queue[tail++] = pos - w;
    }
    if (y < h - 1 && !visited[pos + w]) {
      visited[pos + w] = 1;
      queue[tail++] = pos + w;
    }
  }

  // Render translucent blue selection tint + bright edge outline for canvas preview
  const overlay = document.createElement('canvas');
  overlay.width = w;
  overlay.height = h;
  const octx = overlay.getContext('2d');
  if (octx) {
    const oImg = octx.createImageData(w, h);
    const od = oImg.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const pos = y * w + x;
        if (!mask[pos]) continue;
        const isEdge =
          x === 0 ||
          x === w - 1 ||
          y === 0 ||
          y === h - 1 ||
          !mask[pos - 1] ||
          !mask[pos + 1] ||
          !mask[pos - w] ||
          !mask[pos + w];
        const oi = pos * 4;
        if (isEdge) {
          od[oi] = 56;
          od[oi + 1] = 189;
          od[oi + 2] = 248;
          od[oi + 3] = 235;
        } else {
          od[oi] = 59;
          od[oi + 1] = 130;
          od[oi + 2] = 246;
          od[oi + 3] = 70;
        }
      }
    }
    octx.putImageData(oImg, 0, 0);
  }

  return {
    layerId,
    width: w,
    height: h,
    mask,
    pixelCount,
    overlayDataUrl: overlay.toDataURL('image/png'),
  };
}

export function deleteMagicWandSelection(
  canvas: HTMLCanvasElement,
  selection: MagicWandSelection,
): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas.toDataURL('image/png');
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const len = Math.min(selection.mask.length, w * h);
  for (let p = 0; p < len; p++) {
    if (selection.mask[p]) {
      data[p * 4 + 3] = 0;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

export function selectionToMaskDataUrl(
  selection: MagicWandSelection,
  keepSelected: boolean,
): string {
  const c = document.createElement('canvas');
  c.width = selection.width;
  c.height = selection.height;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  const imgData = ctx.createImageData(selection.width, selection.height);
  const d = imgData.data;
  for (let p = 0; p < selection.mask.length; p++) {
    const visible = keepSelected ? selection.mask[p] === 1 : selection.mask[p] === 0;
    const i = p * 4;
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
    d[i + 3] = visible ? 255 : 0;
  }
  ctx.putImageData(imgData, 0, 0);
  return c.toDataURL('image/png');
}

/**
 * Konva clipFunc builder for Photo Mask Frames (circle, rounded, polaroid, phone, laptop, blob, hexagon).
 */
export interface ClipPathContext {
  beginPath(): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  roundRect?(x: number, y: number, w: number, h: number, radii: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
}

export function buildFrameMaskClipFunc(
  frameMask: FrameMaskKind | undefined,
  w: number,
  h: number,
): ((ctx: ClipPathContext) => void) | undefined {
  if (!frameMask || frameMask === 'none') return undefined;

  const drawRounded = (ctx: ClipPathContext, x: number, y: number, rw: number, rh: number, r: number) => {
    if (ctx.roundRect) {
      ctx.roundRect(x, y, rw, rh, r);
    } else {
      ctx.rect(x, y, rw, rh);
    }
  };

  return (ctx: ClipPathContext) => {
    ctx.beginPath();
    if (frameMask === 'circle') {
      const r = Math.min(w, h) / 2;
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    } else if (frameMask === 'rounded') {
      const r = Math.min(w, h) * 0.14;
      drawRounded(ctx, 0, 0, w, h, r);
    } else if (frameMask === 'polaroid') {
      const pad = Math.min(w, h) * 0.06;
      const bottomPad = Math.min(w, h) * 0.2;
      drawRounded(ctx, pad, pad, Math.max(10, w - pad * 2), Math.max(10, h - pad - bottomPad), 4);
    } else if (frameMask === 'phone') {
      const pw = Math.min(w, h * 0.54);
      const ph = Math.min(h, pw / 0.54);
      const px = (w - pw) / 2;
      const py = (h - ph) / 2;
      drawRounded(ctx, px, py, pw, ph, Math.min(pw, ph) * 0.12);
    } else if (frameMask === 'laptop') {
      const lw = w * 0.88;
      const lh = Math.min(h * 0.72, lw * 0.62);
      const lx = (w - lw) / 2;
      const ly = (h - lh) * 0.42;
      drawRounded(ctx, lx, ly, lw, lh, 12);
    } else if (frameMask === 'hexagon') {
      const cx = w / 2;
      const cy = h / 2;
      const rx = w / 2;
      const ry = h / 2;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const x = cx + Math.cos(a) * rx;
        const y = cy + Math.sin(a) * ry;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else if (frameMask === 'blob') {
      const cx = w / 2;
      const cy = h / 2;
      const rx = w * 0.47;
      const ry = h * 0.47;
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const wobble = 1 + 0.11 * Math.sin(theta * 3) + 0.06 * Math.cos(theta * 5);
        const x = cx + Math.cos(theta) * rx * wobble;
        const y = cy + Math.sin(theta) * ry * wobble;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    ctx.closePath();
  };
}

/**
 * Ensures all fonts referenced by TextLayers are loaded before canvas export.
 * Prevents fallback-font flicker for Burmese/Unicode and bundled/R2 fonts.
 */
export async function ensureDocumentFontsLoaded(layers: PhotoLayer[]): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    const loads: Promise<unknown>[] = [];
    const seen = new Set<string>();
    for (const layer of layers) {
      if (layer.kind !== 'text' || !layer.visible) continue;
      const spec = `${layer.fontStyle === 'italic' ? 'italic ' : ''}${layer.fontWeight} ${Math.max(12, Math.round(layer.fontSize))}px ${layer.fontFamily}`;
      if (seen.has(spec)) continue;
      seen.add(spec);
      loads.push(document.fonts.load(spec, layer.text || 'Aa').catch(() => undefined));
    }
    await Promise.all(loads);
    await document.fonts.ready;
  } catch {
    // Ignore font loading errors on unsupported environments
  }
}
