/**
 * Native TypeScript + Canvas 2D Retouching, Selection, Frame Mask & Font Export Engine.
 * Zero WASM bloat — 100% COEP-safe and client-side.
 */

import type { FrameMaskKind, PhotoLayer, RetouchBrushSettings, SkinSmoothConfig } from './types';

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

/**
 * Fast client-side edge-preserving separable bilateral skin-tone smoothing.
 * - Detects skin tones smoothly in YCbCr + RGB space across all complexions.
 * - Preserves sharp facial features (eyes, eyelashes, eyebrows, lips, hair) via range-weighted bilateral passes + local gradient protection.
 * - Preserves natural skin pores/micro-texture via the `texture` (0..100) slider.
 * - Supports optional `brushMode` so users can paint only over skin areas.
 */
export function applySkinSmoothing(
  source: HTMLImageElement | HTMLCanvasElement,
  config: SkinSmoothConfig,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const w =
    source instanceof HTMLImageElement
      ? Math.max(1, source.naturalWidth || source.width)
      : Math.max(1, source.width);
  const h =
    source instanceof HTMLImageElement
      ? Math.max(1, source.naturalHeight || source.height)
      : Math.max(1, source.height);

  const out = targetCanvas ?? document.createElement('canvas');
  if (out.width !== w) out.width = w;
  if (out.height !== h) out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  if (!config.enabled || config.amount <= 0) return out;
  if (config.brushMode && (!config.brushStrokes || config.brushStrokes.length === 0)) {
    return out;
  }

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, w, h);
  } catch {
    // Cross-origin tainted canvas guard
    return out;
  }

  const src = imgData.data;
  const totalPx = w * h;
  const strength = Math.max(0, Math.min(1, config.amount / 100));
  const textureKeep = Math.max(0, Math.min(1, config.texture / 100));

  // Build optional painted brush mask (0..1 per pixel)
  let brushMask: Float32Array | null = null;
  if (config.brushMode && config.brushStrokes && config.brushStrokes.length > 0) {
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (mctx) {
      const minDim = Math.min(w, h);
      for (const dab of config.brushStrokes) {
        const cx = dab.x * w;
        const cy = dab.y * h;
        const r = Math.max(4, dab.r * minDim);
        const grad = mctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
        if (dab.erase) {
          mctx.globalCompositeOperation = 'destination-out';
          grad.addColorStop(0, 'rgba(0,0,0,1)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
        } else {
          mctx.globalCompositeOperation = 'source-over';
          grad.addColorStop(0, 'rgba(255,255,255,0.85)');
          grad.addColorStop(1, 'rgba(255,255,255,0)');
        }
        mctx.fillStyle = grad;
        mctx.beginPath();
        mctx.arc(cx, cy, r, 0, Math.PI * 2);
        mctx.fill();
      }
      const mData = mctx.getImageData(0, 0, w, h).data;
      brushMask = new Float32Array(totalPx);
      for (let p = 0; p < totalPx; p++) {
        brushMask[p] = mData[p * 4 + 3] / 255;
      }
    }
  }

  // Adaptive radius based on image size (kept fast for interactive 1080p+ editing)
  const radius = Math.max(2, Math.min(6, Math.round(Math.min(w, h) / 220) + 2));
  const rangeSigma = 18 + strength * 26;
  const invTwoRangeSq = 1 / (2 * rangeSigma * rangeSigma);
  const invTwoSpaceSq = 1 / (2 * radius * radius * 0.65);

  const spaceWeights = new Float32Array(radius * 2 + 1);
  for (let k = -radius; k <= radius; k++) {
    spaceWeights[k + radius] = Math.exp(-(k * k) * invTwoSpaceSq);
  }

  // Precompute luma for fast range weighting & edge protection
  const luma = new Float32Array(totalPx);
  for (let p = 0; p < totalPx; p++) {
    const i = p * 4;
    luma[p] = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  }

  // Pass 1: Horizontal edge-preserving bilateral filter
  const tmpR = new Float32Array(totalPx);
  const tmpG = new Float32Array(totalPx);
  const tmpB = new Float32Array(totalPx);

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const p = rowOff + x;
      const cL = luma[p];
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumW = 0;

      const xMin = Math.max(0, x - radius);
      const xMax = Math.min(w - 1, x + radius);
      for (let nx = xMin; nx <= xMax; nx++) {
        const np = rowOff + nx;
        const dl = luma[np] - cL;
        const wgt = spaceWeights[nx - x + radius] * Math.exp(-(dl * dl) * invTwoRangeSq);
        const ni = np * 4;
        sumR += src[ni] * wgt;
        sumG += src[ni + 1] * wgt;
        sumB += src[ni + 2] * wgt;
        sumW += wgt;
      }

      const invW = sumW > 1e-6 ? 1 / sumW : 1;
      tmpR[p] = sumR * invW;
      tmpG[p] = sumG * invW;
      tmpB[p] = sumB * invW;
    }
  }

  // Pass 2: Vertical edge-preserving bilateral filter + skin-tone & edge-preserving blend
  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-5, e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    const yMin = Math.max(0, y - radius);
    const yMax = Math.min(h - 1, y + radius);
    const yUp = Math.max(0, y - 1) * w;
    const yDn = Math.min(h - 1, y + 1) * w;

    for (let x = 0; x < w; x++) {
      const p = rowOff + x;
      const i = p * 4;
      if (src[i + 3] === 0) continue;

      let maskW = 1;
      if (brushMask) {
        maskW = brushMask[p];
        if (maskW <= 0.004) continue;
      } else {
        // Broad YCbCr skin-tone detector with smooth falloff (supports light through deep skin tones)
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const cbW = smoothstep(72, 86, cb) * (1 - smoothstep(122, 134, cb));
        const crW = smoothstep(128, 138, cr) * (1 - smoothstep(168, 180, cr));
        const warmW = smoothstep(-6, 12, r - b);
        maskW = cbW * crW * warmW;
        if (maskW <= 0.004) continue;
      }

      const cL = luma[p];
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumW = 0;

      for (let ny = yMin; ny <= yMax; ny++) {
        const np = ny * w + x;
        const dl = luma[np] - cL;
        const wgt = spaceWeights[ny - y + radius] * Math.exp(-(dl * dl) * invTwoRangeSq);
        sumR += tmpR[np] * wgt;
        sumG += tmpG[np] * wgt;
        sumB += tmpB[np] * wgt;
        sumW += wgt;
      }

      const invW = sumW > 1e-6 ? 1 / sumW : 1;
      const bilR = sumR * invW;
      const bilG = sumG * invW;
      const bilB = sumB * invW;

      // Local gradient edge protection (keeps eyes, eyelashes, lips, hair strands crisp)
      const xL = x > 0 ? x - 1 : x;
      const xR = x < w - 1 ? x + 1 : x;
      const gx = luma[rowOff + xR] - luma[rowOff + xL];
      const gy = luma[yDn + x] - luma[yUp + x];
      const gradMag = Math.hypot(gx, gy);
      const edgeProtect = Math.exp(-(gradMag * gradMag) / (2 * 26 * 26));

      // High-frequency pore/texture restoration
      const origR = src[i];
      const origG = src[i + 1];
      const origB = src[i + 2];
      const texMix = textureKeep * 0.48;
      const smoothR = bilR + (origR - bilR) * texMix;
      const smoothG = bilG + (origG - bilG) * texMix;
      const smoothB = bilB + (origB - bilB) * texMix;

      const alpha = strength * maskW * (0.25 + 0.75 * edgeProtect);
      const outR = origR + (smoothR - origR) * alpha;
      const outG = origG + (smoothG - origG) * alpha;
      const outB = origB + (smoothB - origB) * alpha;

      src[i] = outR < 0 ? 0 : outR > 255 ? 255 : Math.round(outR);
      src[i + 1] = outG < 0 ? 0 : outG > 255 ? 255 : Math.round(outG);
      src[i + 2] = outB < 0 ? 0 : outB > 255 ? 255 : Math.round(outB);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Converts a white-alpha segmentation mask canvas into a crisp translucent
 * red/rose overlay with an edge contour for visual confirmation on the stage.
 */
export function buildSmartSelectOverlayCanvas(
  maskCanvas: HTMLCanvasElement,
): HTMLCanvasElement {
  const width = Math.max(1, maskCanvas.width);
  const height = Math.max(1, maskCanvas.height);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const srcCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  const outCtx = out.getContext('2d');
  if (!srcCtx || !outCtx) return out;

  const srcData = srcCtx.getImageData(0, 0, width, height).data;
  const dstImg = outCtx.createImageData(width, height);
  const dst = dstImg.data;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      const a = srcData[p * 4 + 3];
      if (a <= 16) continue;

      const isEdge =
        x === 0 ||
        y === 0 ||
        x === width - 1 ||
        y === height - 1 ||
        srcData[(p - 1) * 4 + 3] <= 16 ||
        srcData[(p + 1) * 4 + 3] <= 16 ||
        srcData[(p - width) * 4 + 3] <= 16 ||
        srcData[(p + width) * 4 + 3] <= 16;

      const idx = p * 4;
      if (isEdge) {
        dst[idx] = 255;
        dst[idx + 1] = 255;
        dst[idx + 2] = 255;
        dst[idx + 3] = 235;
      } else {
        dst[idx] = 244;
        dst[idx + 1] = 63;
        dst[idx + 2] = 94;
        dst[idx + 3] = Math.round((a / 255) * 115);
      }
    }
  }

  outCtx.putImageData(dstImg, 0, 0);
  return out;
}

/**
 * Mask-driven object removal (inward boundary diffusion with feathered seam blend)
 * over the masked region of `sourceCanvas`.
 */
export function applyMaskObjectRemoval(
  sourceCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
): HTMLCanvasElement {
  const width = Math.max(1, sourceCanvas.width);
  const height = Math.max(1, sourceCanvas.height);

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const outCtx = out.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return out;
  outCtx.drawImage(sourceCanvas, 0, 0, width, height);

  // Align mask to sourceCanvas dimensions
  const alignedMask = document.createElement('canvas');
  alignedMask.width = width;
  alignedMask.height = height;
  const maskCtx = alignedMask.getContext('2d', { willReadFrequently: true });
  if (!maskCtx) return out;
  maskCtx.drawImage(maskCanvas, 0, 0, width, height);

  const maskData = maskCtx.getImageData(0, 0, width, height).data;

  // Compute tight bounding box of masked pixels
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (maskData[(y * width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return out;

  const pad = Math.min(24, Math.max(8, Math.round(Math.max(maxX - minX, maxY - minY) * 0.1)));
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(width - 1, maxX + pad);
  const y1 = Math.min(height - 1, maxY + pad);
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;

  const imgData = outCtx.getImageData(x0, y0, bw, bh);
  const pixels = imgData.data;
  const origCopy = new Uint8ClampedArray(pixels);
  const total = bw * bh;

  const maskWeight = new Float32Array(total);
  const known = new Uint8Array(total);
  const workR = new Float32Array(total);
  const workG = new Float32Array(total);
  const workB = new Float32Array(total);

  let remaining = 0;
  for (let py = 0; py < bh; py += 1) {
    for (let px = 0; px < bw; px += 1) {
      const p = py * bw + px;
      const mAlpha = maskData[((y0 + py) * width + (x0 + px)) * 4 + 3];
      const i = p * 4;
      workR[p] = pixels[i];
      workG[p] = pixels[i + 1];
      workB[p] = pixels[i + 2];
      if (mAlpha > 24) {
        maskWeight[p] = mAlpha / 255;
        known[p] = 0;
        remaining += 1;
      } else {
        maskWeight[p] = 0;
        known[p] = 1;
      }
    }
  }

  // Fast inward onion-peel fill from known boundary pixels
  const nextKnown = new Uint8Array(known);
  const maxPasses = Math.max(bw, bh);
  for (let pass = 0; pass < maxPasses && remaining > 0; pass += 1) {
    let filledThisPass = 0;
    for (let py = 0; py < bh; py += 1) {
      for (let px = 0; px < bw; px += 1) {
        const p = py * bw + px;
        if (known[p]) continue;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let weightSum = 0;

        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = py + dy;
          if (ny < 0 || ny >= bh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx = px + dx;
            if (nx < 0 || nx >= bw) continue;
            const np = ny * bw + nx;
            if (!known[np]) continue;
            const w = dx === 0 || dy === 0 ? 1.0 : 0.7;
            sumR += workR[np] * w;
            sumG += workG[np] * w;
            sumB += workB[np] * w;
            weightSum += w;
          }
        }

        if (weightSum > 0) {
          workR[p] = sumR / weightSum;
          workG[p] = sumG / weightSum;
          workB[p] = sumB / weightSum;
          nextKnown[p] = 1;
          filledThisPass += 1;
          remaining -= 1;
        }
      }
    }
    if (filledThisPass === 0) break;
    known.set(nextKnown);
  }

  // Smooth diffusion relaxation inside the masked region for natural gradients
  const smoothR = new Float32Array(workR);
  const smoothG = new Float32Array(workG);
  const smoothB = new Float32Array(workB);
  const relaxPasses = 6;
  for (let iter = 0; iter < relaxPasses; iter += 1) {
    for (let py = 1; py < bh - 1; py += 1) {
      for (let px = 1; px < bw - 1; px += 1) {
        const p = py * bw + px;
        if (maskWeight[p] <= 0) continue;
        smoothR[p] =
          (workR[p] * 2 + workR[p - 1] + workR[p + 1] + workR[p - bw] + workR[p + bw]) / 6;
        smoothG[p] =
          (workG[p] * 2 + workG[p - 1] + workG[p + 1] + workG[p - bw] + workG[p + bw]) / 6;
        smoothB[p] =
          (workB[p] * 2 + workB[p - 1] + workB[p + 1] + workB[p - bw] + workB[p + bw]) / 6;
      }
    }
    workR.set(smoothR);
    workG.set(smoothG);
    workB.set(smoothB);
  }

  for (let p = 0; p < total; p += 1) {
    const w = maskWeight[p];
    if (w <= 0) continue;
    const i = p * 4;
    pixels[i] = Math.max(0, Math.min(255, Math.round(origCopy[i] + (workR[p] - origCopy[i]) * w)));
    pixels[i + 1] = Math.max(
      0,
      Math.min(255, Math.round(origCopy[i + 1] + (workG[p] - origCopy[i + 1]) * w)),
    );
    pixels[i + 2] = Math.max(
      0,
      Math.min(255, Math.round(origCopy[i + 2] + (workB[p] - origCopy[i + 2]) * w)),
    );
  }

  outCtx.putImageData(imgData, x0, y0);
  return out;
}


