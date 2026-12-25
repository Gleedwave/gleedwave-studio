/**
 * Client-side Photo Batch Export, Resize & Brand Kit Watermark -> Single .ZIP
 * Zero server GPU, 100% COOP/COEP-safe via `fflate` (zipSync).
 */
import { zipSync } from 'fflate';
import { getActiveSharedBrandKit } from './brandKitStore';

export type BatchImageFormat = 'image/webp' | 'image/png' | 'image/jpeg';
export type BatchResizeMode = 'max' | 'exact-1080' | 'exact-1920' | 'percent';

export interface PhotoBatchOptions {
  format: BatchImageFormat;
  quality: number; // 0.4 .. 1.0
  resizeMode: BatchResizeMode;
  maxWidth: number;
  maxHeight: number;
  percent: number; // 10 .. 200
  applyBrandWatermark: boolean;
  filenamePrefix: string;
}

export interface PhotoBatchItemInput {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
}

export interface PhotoBatchResult {
  zipBlob: Blob;
  zipFilename: string;
  processedCount: number;
  originalTotalBytes: number;
  outputTotalBytes: number;
}

function extForFormat(format: BatchImageFormat): string {
  if (format === 'image/png') return 'png';
  if (format === 'image/jpeg') return 'jpg';
  return 'webp';
}

function loadImgFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode image'));
    };
    img.src = url;
  });
}

function loadImgFromSrc(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function drawActiveBrandWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const kit = getActiveSharedBrandKit();
  const { position, opacity, scale } = kit.watermarkDefaults;
  const pad = Math.max(14, Math.round(Math.min(width, height) * 0.035));
  const wmSrc = kit.assets.watermark || kit.assets.logoLight || kit.assets.logoDark;

  ctx.save();
  ctx.globalAlpha = Math.max(0.1, Math.min(1, opacity));

  if (wmSrc) {
    const wmImg = await loadImgFromSrc(wmSrc);
    if (wmImg && wmImg.naturalWidth > 0 && wmImg.naturalHeight > 0) {
      const targetW = Math.max(48, Math.round(width * Math.max(0.06, Math.min(0.45, scale))));
      const targetH = Math.max(
        18,
        Math.round((targetW * wmImg.naturalHeight) / wmImg.naturalWidth),
      );
      let x = width - targetW - pad;
      let y = height - targetH - pad;
      if (position === 'top-left') {
        x = pad;
        y = pad;
      } else if (position === 'top-right') {
        x = width - targetW - pad;
        y = pad;
      } else if (position === 'bottom-left') {
        x = pad;
        y = height - targetH - pad;
      } else if (position === 'center') {
        x = Math.round((width - targetW) / 2);
        y = Math.round((height - targetH) / 2);
      }
      ctx.drawImage(wmImg, x, y, targetW, targetH);
      ctx.restore();
      return;
    }
  }

  // Crisp text badge fallback when no image watermark is uploaded
  const fontSize = Math.max(14, Math.round(width * Math.max(0.018, scale * 0.2)));
  ctx.font = `700 ${fontSize}px ${kit.fonts.heading || 'sans-serif'}`;
  const label = kit.name || 'Gleedwave Studio';
  const metrics = ctx.measureText(label);
  const pillW = Math.ceil(metrics.width + fontSize * 1.1);
  const pillH = Math.ceil(fontSize * 1.7);

  let x = width - pillW - pad;
  let y = height - pillH - pad;
  if (position === 'top-left') {
    x = pad;
    y = pad;
  } else if (position === 'top-right') {
    x = width - pillW - pad;
    y = pad;
  } else if (position === 'bottom-left') {
    x = pad;
    y = height - pillH - pad;
  } else if (position === 'center') {
    x = Math.round((width - pillW) / 2);
    y = Math.round((height - pillH) / 2);
  }

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, Math.round(pillH / 2));
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + pillW / 2, y + pillH / 2 + 0.5);
  ctx.restore();
}

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  opts: PhotoBatchOptions,
): { targetW: number; targetH: number; coverCrop: boolean } {
  if (opts.resizeMode === 'exact-1080') {
    return { targetW: 1080, targetH: 1080, coverCrop: true };
  }
  if (opts.resizeMode === 'exact-1920') {
    return { targetW: 1920, targetH: 1080, coverCrop: true };
  }
  if (opts.resizeMode === 'percent') {
    const pct = Math.max(10, Math.min(200, opts.percent || 100)) / 100;
    return {
      targetW: Math.max(16, Math.round(srcW * pct)),
      targetH: Math.max(16, Math.round(srcH * pct)),
      coverCrop: false,
    };
  }
  // 'max': fit inside maxWidth x maxHeight without upscaling unless smaller
  const maxW = Math.max(32, Math.min(8192, opts.maxWidth || 1920));
  const maxH = Math.max(32, Math.min(8192, opts.maxHeight || 1920));
  const scale = Math.min(1, maxW / Math.max(1, srcW), maxH / Math.max(1, srcH));
  return {
    targetW: Math.max(16, Math.round(srcW * scale)),
    targetH: Math.max(16, Math.round(srcH * scale)),
    coverCrop: false,
  };
}

export async function processPhotoBatchToZip(
  items: PhotoBatchItemInput[],
  options: PhotoBatchOptions,
  onProgress?: (done: number, total: number, currentName: string) => void,
): Promise<PhotoBatchResult> {
  const entries: Record<string, Uint8Array> = {};
  const ext = extForFormat(options.format);
  const cleanPrefix = options.filenamePrefix
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-');

  let originalTotalBytes = 0;
  let outputTotalBytes = 0;
  const usedNames = new Set<string>();

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    originalTotalBytes += item.sizeBytes;
    onProgress?.(i, items.length, item.name);

    const img = await loadImgFromBlob(item.file);
    const srcW = img.naturalWidth || 1080;
    const srcH = img.naturalHeight || 1080;
    const { targetW, targetH, coverCrop } = computeTargetDimensions(srcW, srcH, options);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (options.format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    if (coverCrop) {
      const scale = Math.max(targetW / srcW, targetH / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      const dx = (targetW - drawW) / 2;
      const dy = (targetH - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    } else {
      ctx.drawImage(img, 0, 0, targetW, targetH);
    }

    if (options.applyBrandWatermark) {
      await drawActiveBrandWatermark(ctx, targetW, targetH);
    }

    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b ?? new Blob([], { type: options.format })),
        options.format,
        options.format === 'image/png' ? undefined : options.quality,
      );
    });

    const bytes = new Uint8Array(await blob.arrayBuffer());
    outputTotalBytes += bytes.byteLength;

    const base =
      item.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-|-$/g, '') || `image-${i + 1}`;
    let outName = `${cleanPrefix}${base}.${ext}`;
    let dup = 2;
    while (usedNames.has(outName)) {
      outName = `${cleanPrefix}${base}-${dup}.${ext}`;
      dup += 1;
    }
    usedNames.add(outName);
    entries[outName] = bytes;
    onProgress?.(i + 1, items.length, item.name);
  }

  // Store level 0 (images are already compressed) for blazing-fast client-side zipping
  const zipped = zipSync(entries, { level: 0 });
  const zipBlob = new Blob([zipped as unknown as BlobPart], {
    type: 'application/zip',
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    zipBlob,
    zipFilename: `${cleanPrefix || 'gleedwave-batch-'}${stamp}.zip`,
    processedCount: Object.keys(entries).length,
    originalTotalBytes,
    outputTotalBytes,
  };
}
