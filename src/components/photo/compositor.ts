import {
  DEFAULT_ADJUSTMENTS,
  blendModeToCompositeOp,
  createLayerId,
  type BrushSettings,
  type CropRect,
  type PhotoDocumentSnapshot,
  type PhotoLayer,
  type RasterLayer,
  type ResamplingQuality,
  type ShapeLayer,
  type TextLayer,
} from './types';

const MAX_CACHE_ENTRIES = 80;

export class RasterImageCache {
  private map = new Map<string, HTMLImageElement>();
  private listeners = new Map<string, Set<() => void>>();

  get(dataUrl: string, onLoad?: () => void): HTMLImageElement | null {
    if (!dataUrl) return null;
    const cached = this.map.get(dataUrl);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return cached;
    }
    const existingListeners = this.listeners.get(dataUrl);
    if (existingListeners) {
      if (onLoad) existingListeners.add(onLoad);
      return null;
    }

    const listenerSet = new Set<() => void>();
    if (onLoad) listenerSet.add(onLoad);
    this.listeners.set(dataUrl, listenerSet);

    const img = new Image();
    img.onload = () => {
      if (this.map.size >= MAX_CACHE_ENTRIES) {
        const oldest = this.map.keys().next().value;
        if (oldest) this.map.delete(oldest);
      }
      this.map.set(dataUrl, img);
      const pending = this.listeners.get(dataUrl);
      this.listeners.delete(dataUrl);
      if (pending) {
        for (const cb of pending) cb();
      }
    };
    img.onerror = () => {
      this.listeners.delete(dataUrl);
    };
    img.src = dataUrl;
    return null;
  }

  ensureLoaded(dataUrl: string): Promise<HTMLImageElement | null> {
    if (!dataUrl) return Promise.resolve(null);
    const cached = this.map.get(dataUrl);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return Promise.resolve(cached);
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (this.map.size >= MAX_CACHE_ENTRIES) {
          const oldest = this.map.keys().next().value;
          if (oldest) this.map.delete(oldest);
        }
        this.map.set(dataUrl, img);
        const pending = this.listeners.get(dataUrl);
        this.listeners.delete(dataUrl);
        if (pending) {
          for (const cb of pending) cb();
        }
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  prime(dataUrl: string, img: HTMLImageElement): void {
    this.map.set(dataUrl, img);
  }
}

export function createBlankRasterDataUrl(width: number, height: number): string {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c.toDataURL('image/png');
}

/**
 * Generates a vibrant, multi-tonal editorial landscape backdrop so the RGB histogram,
 * blend modes, and Lightroom presets have immediate rich photographic contrast.
 */
function buildStudioBackdropDataUrl(width: number, height: number): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return c.toDataURL('image/png');

  // Twilight-to-golden-hour sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.72);
  sky.addColorStop(0, '#0f172a');
  sky.addColorStop(0.28, '#1e3a5f');
  sky.addColorStop(0.58, '#c26d53');
  sky.addColorStop(0.84, '#f59e0b');
  sky.addColorStop(1, '#fde68a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Glowing golden sun disc + atmospheric bloom
  const sunX = width * 0.68;
  const sunY = height * 0.44;
  const bloom = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, width * 0.34);
  bloom.addColorStop(0, 'rgba(255, 251, 235, 0.96)');
  bloom.addColorStop(0.16, 'rgba(253, 224, 71, 0.72)');
  bloom.addColorStop(0.45, 'rgba(249, 115, 22, 0.25)');
  bloom.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, width, height);

  // Soft studio bokeh clouds
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const cx = width * (0.14 + i * 0.16);
    const cy = height * (0.18 + (i % 2) * 0.09);
    const r = width * (0.12 + (i % 3) * 0.04);
    const cloud = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    cloud.addColorStop(0, 'rgba(255, 237, 213, 0.22)');
    cloud.addColorStop(1, 'rgba(255, 237, 213, 0)');
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.4, r * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Distant mountain ridge
  ctx.beginPath();
  ctx.moveTo(0, height * 0.66);
  ctx.lineTo(width * 0.16, height * 0.5);
  ctx.lineTo(width * 0.31, height * 0.58);
  ctx.lineTo(width * 0.48, height * 0.43);
  ctx.lineTo(width * 0.64, height * 0.56);
  ctx.lineTo(width * 0.82, height * 0.47);
  ctx.lineTo(width, height * 0.57);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  const farMtn = ctx.createLinearGradient(0, height * 0.42, 0, height * 0.74);
  farMtn.addColorStop(0, '#3b4f73');
  farMtn.addColorStop(1, '#1e293b');
  ctx.fillStyle = farMtn;
  ctx.fill();

  // Midground alpine ridge
  ctx.beginPath();
  ctx.moveTo(0, height * 0.73);
  ctx.lineTo(width * 0.22, height * 0.56);
  ctx.lineTo(width * 0.39, height * 0.68);
  ctx.lineTo(width * 0.59, height * 0.55);
  ctx.lineTo(width * 0.78, height * 0.65);
  ctx.lineTo(width, height * 0.59);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  const midMtn = ctx.createLinearGradient(0, height * 0.54, 0, height * 0.82);
  midMtn.addColorStop(0, '#1e3a5f');
  midMtn.addColorStop(1, '#0f172a');
  ctx.fillStyle = midMtn;
  ctx.fill();

  // Reflective alpine lake
  const lakeTop = height * 0.71;
  const lake = ctx.createLinearGradient(0, lakeTop, 0, height);
  lake.addColorStop(0, '#0f2942');
  lake.addColorStop(0.45, '#134e4a');
  lake.addColorStop(1, '#090d16');
  ctx.fillStyle = lake;
  ctx.fillRect(0, lakeTop, width, height - lakeTop);

  // Golden sun shimmer reflection across lake ripples
  for (let row = 0; row < 28; row++) {
    const ry = lakeTop + 6 + row * ((height - lakeTop) / 28);
    const spread = 24 + row * 6.5;
    const alpha = Math.max(0.05, 0.55 - row * 0.017);
    ctx.fillStyle = `rgba(253, 224, 71, ${alpha.toFixed(3)})`;
    ctx.fillRect(sunX - spread * 0.5 + Math.sin(row * 1.7) * 14, ry, spread, 2.5);
  }

  // Foreground dark pine silhouettes left & right for deep blacks
  ctx.fillStyle = '#070b13';
  const drawPine = (px: number, baseH: number, treeH: number, treeW: number) => {
    ctx.beginPath();
    ctx.moveTo(px, baseH - treeH);
    ctx.lineTo(px + treeW * 0.5, baseH);
    ctx.lineTo(px - treeW * 0.5, baseH);
    ctx.closePath();
    ctx.fill();
  };
  for (let i = 0; i < 12; i++) {
    drawPine(
      width * (0.02 + i * 0.026),
      height + 6,
      height * (0.18 + ((i * 7) % 5) * 0.045),
      width * 0.042,
    );
  }
  for (let i = 0; i < 8; i++) {
    drawPine(
      width * (0.82 + i * 0.028),
      height + 6,
      height * (0.14 + ((i * 5) % 4) * 0.04),
      width * 0.038,
    );
  }

  return c.toDataURL('image/png');
}

export function createDefaultPhotoDocument(): PhotoDocumentSnapshot {
  const docWidth = 1280;
  const docHeight = 854;

  const bgLayer: RasterLayer = {
    id: 'layer-backdrop',
    name: 'Alpine Sunset (Background)',
    kind: 'raster',
    visible: true,
    locked: false,
    opacity: 100,
    blendMode: 'normal',
    x: 0,
    y: 0,
    width: docWidth,
    height: docHeight,
    rotation: 0,
    flipX: false,
    flipY: false,
    dataUrl: buildStudioBackdropDataUrl(docWidth, docHeight),
    bitmapWidth: docWidth,
    bitmapHeight: docHeight,
  };

  const accentShape: ShapeLayer = {
    id: 'layer-accent-pill',
    name: 'Glow Accent Badge',
    kind: 'shape',
    visible: true,
    locked: false,
    opacity: 28,
    blendMode: 'screen',
    x: 84,
    y: 78,
    width: 390,
    height: 112,
    rotation: 0,
    flipX: false,
    flipY: false,
    shapeKind: 'rounded-rect',
    fillColor: '#38bdf8',
    fillEnabled: true,
    strokeColor: '#e0f2fe',
    strokeWidth: 2,
    cornerRadius: 22,
  };

  const titleLayer: TextLayer = {
    id: 'layer-title',
    name: 'Editorial Headline',
    kind: 'text',
    visible: true,
    locked: false,
    opacity: 94,
    blendMode: 'normal',
    x: 104,
    y: 94,
    width: 360,
    height: 82,
    rotation: 0,
    flipX: false,
    flipY: false,
    text: 'GLEEDWAVE\nPHOTO STUDIO',
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif',
    fontSize: 32,
    fontWeight: 700,
    color: '#ffffff',
    align: 'left',
    lineHeight: 1.15,
    shadow: true,
  };

  return {
    docWidth,
    docHeight,
    layers: [bgLayer, accentShape, titleLayer],
    selectedLayerId: bgLayer.id,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    activePresetId: null,
  };
}

export function drawShapePath(
  ctx: CanvasRenderingContext2D,
  layer: ShapeLayer,
  w: number,
  h: number,
): void {
  ctx.beginPath();
  switch (layer.shapeKind) {
    case 'rect':
      ctx.rect(-w / 2, -h / 2, w, h);
      break;
    case 'rounded-rect': {
      const r = Math.min(layer.cornerRadius, Math.min(w, h) / 2);
      ctx.roundRect(-w / 2, -h / 2, w, h, r);
      break;
    }
    case 'ellipse':
      ctx.ellipse(0, 0, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
      break;
    case 'triangle':
      ctx.moveTo(0, -h / 2);
      ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(-w / 2, h / 2);
      ctx.closePath();
      break;
    case 'star': {
      const spikes = 5;
      const outerR = Math.min(w, h) / 2;
      const innerR = outerR * 0.44;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? outerR : innerR;
        const angle = (i * Math.PI) / spikes - Math.PI / 2;
        const px = Math.cos(angle) * rad * (w / Math.min(w, h));
        const py = Math.sin(angle) * rad * (h / Math.min(w, h));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'line':
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      break;
  }
}

export function drawLayerToContext(
  ctx: CanvasRenderingContext2D,
  layer: PhotoLayer,
  imageCache: RasterImageCache,
  onImageReady?: () => void,
  resampling: ResamplingQuality = 'smooth',
): void {
  if (!layer.visible || layer.opacity <= 0) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity / 100));
  ctx.globalCompositeOperation = blendModeToCompositeOp(layer.blendMode);
  ctx.imageSmoothingEnabled = resampling === 'smooth';
  if (resampling === 'smooth') {
    ctx.imageSmoothingQuality = 'high';
  }

  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  ctx.translate(cx, cy);
  if (layer.rotation !== 0) {
    ctx.rotate((layer.rotation * Math.PI) / 180);
  }
  if (layer.flipX || layer.flipY) {
    ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
  }

  if (layer.kind === 'raster') {
    const img = imageCache.get(layer.dataUrl, onImageReady);
    if (img) {
      ctx.drawImage(img, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
    }
  } else if (layer.kind === 'shape') {
    drawShapePath(ctx, layer, layer.width, layer.height);
    if (layer.fillEnabled && layer.shapeKind !== 'line') {
      ctx.fillStyle = layer.fillColor;
      ctx.fill();
    }
    if (layer.strokeWidth > 0) {
      ctx.strokeStyle = layer.strokeColor;
      ctx.lineWidth = layer.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  } else if (layer.kind === 'text') {
    const lines = layer.text.split('\n');
    ctx.font = `${layer.fontWeight} ${layer.fontSize}px ${layer.fontFamily}`;
    ctx.fillStyle = layer.color;
    ctx.textAlign = layer.align;
    ctx.textBaseline = 'top';
    if (layer.shadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = Math.max(4, Math.round(layer.fontSize * 0.28));
      ctx.shadowOffsetY = 2;
    }
    const lineH = layer.fontSize * layer.lineHeight;
    const totalH = lines.length * lineH;
    const startY = -totalH / 2;
    const anchorX =
      layer.align === 'left'
        ? -layer.width / 2
        : layer.align === 'right'
          ? layer.width / 2
          : 0;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], anchorX, startY + i * lineH);
    }
  }

  ctx.restore();
}

export function compositeLayers(
  targetCanvas: HTMLCanvasElement,
  docWidth: number,
  docHeight: number,
  layers: PhotoLayer[],
  imageCache: RasterImageCache,
  onImageReady?: () => void,
  resampling: ResamplingQuality = 'smooth',
): void {
  if (targetCanvas.width !== docWidth) targetCanvas.width = docWidth;
  if (targetCanvas.height !== docHeight) targetCanvas.height = docHeight;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, docWidth, docHeight);
  for (let i = 0; i < layers.length; i++) {
    drawLayerToContext(ctx, layers[i], imageCache, onImageReady, resampling);
  }
}

/** Converts a document-space point (dx, dy) into a layer's unrotated local pixel coordinates [0..width, 0..height]. */
export function documentPointToLayerLocal(
  layer: PhotoLayer,
  docX: number,
  docY: number,
): { lx: number; ly: number } {
  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  const dx = docX - cx;
  const dy = docY - cy;
  const rad = (-layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  let rx = dx * cos - dy * sin;
  let ry = dx * sin + dy * cos;
  if (layer.flipX) rx = -rx;
  if (layer.flipY) ry = -ry;
  return {
    lx: rx + layer.width / 2,
    ly: ry + layer.height / 2,
  };
}

/** Hit tests layers from top to bottom and returns the topmost unlocked visible layer containing (docX, docY). */
export function hitTestLayer(
  layers: PhotoLayer[],
  docX: number,
  docY: number,
): PhotoLayer | null {
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (!layer.visible || layer.locked) continue;
    const { lx, ly } = documentPointToLayerLocal(layer, docX, docY);
    if (lx >= 0 && lx <= layer.width && ly >= 0 && ly <= layer.height) {
      return layer;
    }
  }
  return null;
}

/** Paints a smooth brush or eraser dab stroke onto a raster canvas in bitmap coordinates. */
export function stampBrushSegment(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  settings: BrushSettings,
  isEraser: boolean,
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const radius = Math.max(1, settings.size / 2);
  const step = Math.max(1, radius * 0.24);
  const steps = Math.max(1, Math.ceil(dist / step));

  ctx.save();
  ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
  const alpha = Math.max(0.02, Math.min(1, settings.opacity / 100));
  const hardness = Math.max(0, Math.min(100, settings.hardness)) / 100;

  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 1 : i / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;

    if (hardness >= 0.96) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = isEraser ? '#000000' : settings.color;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(px, py, radius * hardness * 0.85, px, py, radius);
      const col = isEraser ? '0, 0, 0' : hexToRgbTuple(settings.color);
      grad.addColorStop(0, `rgba(${col}, ${alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function hexToRgbTuple(hex: string): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = Number.parseInt(full.slice(0, 6), 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `${r}, ${g}, ${b}`;
}

/** Safely rasterizes PNG, JPG, WebP, AVIF, or SVG into a local COOP/COEP-safe RasterLayer. */
export async function importImageFileAsRasterLayer(
  file: File,
  imageCache: RasterImageCache,
): Promise<{ layer: RasterLayer; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to decode image: ${file.name}`));
      el.src = url;
    });

    const natW = Math.max(1, img.naturalWidth || 1024);
    const natH = Math.max(1, img.naturalHeight || 768);
    // Cap extreme dimensions gracefully to keep canvas responsive
    const maxDim = 4096;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const outW = Math.max(1, Math.round(natW * scale));
    const outH = Math.max(1, Math.round(natH * scale));

    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, outW, outH);
    }

    const dataUrl = c.toDataURL('image/png');
    await imageCache.ensureLoaded(dataUrl);

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'Imported Image';
    const layer: RasterLayer = {
      id: createLayerId('img'),
      name: baseName,
      kind: 'raster',
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'normal',
      x: 0,
      y: 0,
      width: outW,
      height: outH,
      rotation: 0,
      flipX: false,
      flipY: false,
      dataUrl,
      bitmapWidth: outW,
      bitmapHeight: outH,
    };

    return { layer, width: outW, height: outH };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Merges an ordered list of layers (bottom-to-top) into a single RasterLayer spanning docWidth x docHeight. */
export async function mergeLayersToRaster(
  layersToMerge: PhotoLayer[],
  docWidth: number,
  docHeight: number,
  name: string,
  imageCache: RasterImageCache,
): Promise<RasterLayer> {
  // Ensure all raster images are decoded before drawing
  await Promise.all(
    layersToMerge
      .filter((l): l is RasterLayer => l.kind === 'raster')
      .map((l) => imageCache.ensureLoaded(l.dataUrl)),
  );

  const c = document.createElement('canvas');
  c.width = docWidth;
  c.height = docHeight;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (const layer of layersToMerge) {
      drawLayerToContext(ctx, layer, imageCache);
    }
  }
  const dataUrl = c.toDataURL('image/png');
  await imageCache.ensureLoaded(dataUrl);

  return {
    id: createLayerId('merged'),
    name,
    kind: 'raster',
    visible: true,
    locked: false,
    opacity: 100,
    blendMode: 'normal',
    x: 0,
    y: 0,
    width: docWidth,
    height: docHeight,
    rotation: 0,
    flipX: false,
    flipY: false,
    dataUrl,
    bitmapWidth: docWidth,
    bitmapHeight: docHeight,
  };
}

/** Crops and optionally straightens the entire document while keeping layers non-destructively editable. */
export async function applyCropToDocument(
  doc: PhotoDocumentSnapshot,
  crop: CropRect,
  imageCache: RasterImageCache,
): Promise<PhotoDocumentSnapshot> {
  const newW = Math.max(16, Math.round(crop.width));
  const newH = Math.max(16, Math.round(crop.height));
  const cropCx = crop.x + crop.width / 2;
  const cropCy = crop.y + crop.height / 2;
  const rad = (crop.straighten * Math.PI) / 180;

  await Promise.all(
    doc.layers
      .filter((l): l is RasterLayer => l.kind === 'raster')
      .map((l) => imageCache.ensureLoaded(l.dataUrl)),
  );

  const nextLayers: PhotoLayer[] = [];

  for (const layer of doc.layers) {
    if (layer.kind === 'raster') {
      const c = document.createElement('canvas');
      c.width = newW;
      c.height = newH;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.translate(newW / 2, newH / 2);
        if (crop.straighten !== 0) {
          ctx.rotate(rad);
        }
        ctx.translate(-cropCx, -cropCy);

        // Draw this raster layer at full opacity/normal mode so layer opacity & blendMode stay non-destructive
        const img = imageCache.get(layer.dataUrl);
        if (img) {
          const lcx = layer.x + layer.width / 2;
          const lcy = layer.y + layer.height / 2;
          ctx.translate(lcx, lcy);
          if (layer.rotation !== 0) {
            ctx.rotate((layer.rotation * Math.PI) / 180);
          }
          if (layer.flipX || layer.flipY) {
            ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
        }
        ctx.restore();
      }
      const dataUrl = c.toDataURL('image/png');
      await imageCache.ensureLoaded(dataUrl);
      nextLayers.push({
        ...layer,
        x: 0,
        y: 0,
        width: newW,
        height: newH,
        rotation: 0,
        flipX: false,
        flipY: false,
        dataUrl,
        bitmapWidth: newW,
        bitmapHeight: newH,
      });
    } else {
      // Reposition text/shape layers cleanly relative to the crop center + straighten angle
      const lcx = layer.x + layer.width / 2;
      const lcy = layer.y + layer.height / 2;
      const dx = lcx - cropCx;
      const dy = lcy - cropCy;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rdx = dx * cos - dy * sin;
      const rdy = dx * sin + dy * cos;
      const nextCx = newW / 2 + rdx;
      const nextCy = newH / 2 + rdy;
      nextLayers.push({
        ...layer,
        x: Math.round(nextCx - layer.width / 2),
        y: Math.round(nextCy - layer.height / 2),
        rotation: layer.rotation + crop.straighten,
      });
    }
  }

  return {
    ...doc,
    docWidth: newW,
    docHeight: newH,
    layers: nextLayers,
  };
}

/** Resizes the document and resamples all layers to the exact target pixel dimensions. */
export async function resizeDocument(
  doc: PhotoDocumentSnapshot,
  targetWidth: number,
  targetHeight: number,
  quality: ResamplingQuality,
  imageCache: RasterImageCache,
): Promise<PhotoDocumentSnapshot> {
  const newW = Math.max(16, Math.min(8192, Math.round(targetWidth)));
  const newH = Math.max(16, Math.min(8192, Math.round(targetHeight)));
  const sx = newW / Math.max(1, doc.docWidth);
  const sy = newH / Math.max(1, doc.docHeight);
  const avgScale = (sx + sy) / 2;

  await Promise.all(
    doc.layers
      .filter((l): l is RasterLayer => l.kind === 'raster')
      .map((l) => imageCache.ensureLoaded(l.dataUrl)),
  );

  const nextLayers: PhotoLayer[] = [];
  for (const layer of doc.layers) {
    const nextW = Math.max(1, Math.round(layer.width * sx));
    const nextH = Math.max(1, Math.round(layer.height * sy));
    const nextX = Math.round(layer.x * sx);
    const nextY = Math.round(layer.y * sy);

    if (layer.kind === 'raster') {
      const img = imageCache.get(layer.dataUrl);
      const bmpW = Math.max(1, Math.round(layer.bitmapWidth * sx));
      const bmpH = Math.max(1, Math.round(layer.bitmapHeight * sy));
      const c = document.createElement('canvas');
      c.width = bmpW;
      c.height = bmpH;
      const ctx = c.getContext('2d');
      if (ctx && img) {
        ctx.imageSmoothingEnabled = quality === 'smooth';
        if (quality === 'smooth') {
          ctx.imageSmoothingQuality = 'high';
        }
        ctx.drawImage(img, 0, 0, bmpW, bmpH);
      }
      const dataUrl = c.toDataURL('image/png');
      await imageCache.ensureLoaded(dataUrl);
      nextLayers.push({
        ...layer,
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
        dataUrl,
        bitmapWidth: bmpW,
        bitmapHeight: bmpH,
      });
    } else if (layer.kind === 'text') {
      nextLayers.push({
        ...layer,
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
        fontSize: Math.max(8, Math.round(layer.fontSize * avgScale)),
      });
    } else {
      nextLayers.push({
        ...layer,
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
        strokeWidth: Math.max(0, Math.round(layer.strokeWidth * avgScale)),
        cornerRadius: Math.max(0, Math.round(layer.cornerRadius * avgScale)),
      });
    }
  }

  return {
    ...doc,
    docWidth: newW,
    docHeight: newH,
    layers: nextLayers,
  };
}
