import { renderPageToBlob, triggerBlobDownload } from '../components/canvas/renderer';
import type { CanvasPageData, ExportFormat } from '../components/canvas/types';

export interface SmartResizePreset {
  id: '4x5' | '9x16' | '16x9' | '1x1';
  label: string;
  aspect: string;
  width: number;
  height: number;
}

export const SMART_RESIZE_PRESETS: SmartResizePreset[] = [
  { id: '1x1', label: 'Square Post', aspect: '1:1', width: 1080, height: 1080 },
  { id: '4x5', label: 'Portrait Feed', aspect: '4:5', width: 1080, height: 1350 },
  { id: '9x16', label: 'Reels / Stories', aspect: '9:16', width: 1080, height: 1920 },
  { id: '16x9', label: 'Widescreen / YouTube', aspect: '16:9', width: 1920, height: 1080 },
];

/**
 * Intelligently refits a CanvasPageData to a target aspect ratio while preserving
 * proportions, centering the composition, and scaling typography cleanly.
 */
export function smartResizeCanvasPage(
  page: CanvasPageData,
  targetW: number,
  targetH: number,
): CanvasPageData {
  const srcW = Math.max(1, page.width);
  const srcH = Math.max(1, page.height);
  const fitScale = Math.min(targetW / srcW, targetH / srcH);
  const offsetX = Math.round((targetW - srcW * fitScale) / 2);
  const offsetY = Math.round((targetH - srcH * fitScale) / 2);

  return {
    ...page,
    width: targetW,
    height: targetH,
    layers: page.layers.map((layer) => {
      const next = {
        ...layer,
        x: Math.round(layer.x * fitScale + offsetX),
        y: Math.round(layer.y * fitScale + offsetY),
        w: Math.max(24, Math.round(layer.w * fitScale)),
        h: Math.max(16, Math.round(layer.h * fitScale)),
      };
      if (layer.kind === 'text' && typeof layer.fontSize === 'number') {
        next.fontSize = Math.max(12, Math.round(layer.fontSize * fitScale));
      }
      if (typeof layer.strokeWidth === 'number') {
        next.strokeWidth = Math.max(1, Math.round(layer.strokeWidth * fitScale));
      }
      return next;
    }),
  };
}

export async function batchExportCanvasSmartResizes(
  page: CanvasPageData,
  projectName: string,
  presetIds: SmartResizePreset['id'][],
  format: Extract<ExportFormat, 'png' | 'jpg' | 'webp'> = 'png',
  quality = 0.92,
): Promise<number> {
  const slug =
    (projectName.trim() || 'gleedwave-canvas')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gleedwave-canvas';

  const chosen = SMART_RESIZE_PRESETS.filter((p) => presetIds.includes(p.id));
  for (const preset of chosen) {
    const resized = smartResizeCanvasPage(page, preset.width, preset.height);
    const { blob, ext } = await renderPageToBlob(resized, {
      format,
      scale: 1,
      quality,
      transparentBg: false,
    });
    triggerBlobDownload(blob, `${slug}-${preset.id}.${ext}`);
  }
  return chosen.length;
}

/**
 * Smart-resizes an HTMLCanvasElement (from Photo editor) into 4:5, 9:16, 16:9,
 * and 1:1 cover-cropped variants in one pass.
 */
export async function batchExportPhotoSmartResizes(
  sourceCanvas: HTMLCanvasElement,
  projectName: string,
  presetIds: SmartResizePreset['id'][],
  mime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/webp',
  quality = 0.9,
): Promise<number> {
  const slug =
    (projectName.trim() || 'gleedwave-photo')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gleedwave-photo';
  const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp';
  const chosen = SMART_RESIZE_PRESETS.filter((p) => presetIds.includes(p.id));

  for (const preset of chosen) {
    const out = document.createElement('canvas');
    out.width = preset.width;
    out.height = preset.height;
    const ctx = out.getContext('2d');
    if (!ctx) continue;

    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
    }

    // Center cover crop so the photo fills every social aspect ratio cleanly
    const srcRatio = sourceCanvas.width / Math.max(1, sourceCanvas.height);
    const dstRatio = preset.width / preset.height;
    let sx = 0;
    let sy = 0;
    let sw = sourceCanvas.width;
    let sh = sourceCanvas.height;

    if (srcRatio > dstRatio) {
      sw = Math.round(sourceCanvas.height * dstRatio);
      sx = Math.round((sourceCanvas.width - sw) / 2);
    } else {
      sh = Math.round(sourceCanvas.width / dstRatio);
      sy = Math.round((sourceCanvas.height - sh) / 2);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      out.toBlob((b) => resolve(b), mime, mime === 'image/png' ? undefined : quality),
    );
    if (blob) {
      triggerBlobDownload(blob, `${slug}-${preset.id}.${ext}`);
    }
  }
  return chosen.length;
}

export interface BatchConvertItemResult {
  id: string;
  originalName: string;
  outputName: string;
  originalBytes: number;
  outputBytes: number;
  width: number;
  height: number;
  blob: Blob;
  previewUrl: string;
}

export interface BatchConvertOptions {
  format: 'image/png' | 'image/jpeg' | 'image/webp';
  quality: number; // 0.3..1
  maxDimension: number; // 0 = keep original
  stripMetadata: boolean; // Canvas re-encode always strips EXIF/GPS metadata
}

/**
 * Pure client-side image batch converter, resizer, compressor & EXIF metadata stripper.
 */
export async function convertImageFileClientSide(
  file: File,
  options: BatchConvertOptions,
): Promise<BatchConvertItemResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Invalid image: ${file.name}`));
    el.src = dataUrl;
  });

  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;
  if (options.maxDimension > 0 && Math.max(targetW, targetH) > options.maxDimension) {
    const s = options.maxDimension / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * s));
    targetH = Math.max(1, Math.round(targetH * s));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  if (options.format === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Re-encoding via HTMLCanvasElement inherently strips EXIF / GPS / camera tags
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(
      (b) => resolve(b),
      options.format,
      options.format === 'image/png' ? undefined : options.quality,
    ),
  );
  if (!blob) throw new Error(`Conversion failed for ${file.name}`);

  const ext =
    options.format === 'image/png'
      ? 'png'
      : options.format === 'image/jpeg'
        ? 'jpg'
        : 'webp';
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';

  return {
    id: `${baseName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    originalName: file.name,
    outputName: `${baseName}.${ext}`,
    originalBytes: file.size,
    outputBytes: blob.size,
    width: targetW,
    height: targetH,
    blob,
    previewUrl: URL.createObjectURL(blob),
  };
}
