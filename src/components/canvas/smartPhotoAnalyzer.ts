/**
 * Shared Small-AI Photo Analyzer (Client-Side, Cached Per Image ID)
 *
 * Runs once per image ID and caches:
 *  1. Transparent subject cutout PNG (via existing lazy-loaded ONNX/WASM backgroundRemoval utility)
 *  2. Extracted editorial palette: { dominant, mutedBg, accent, darkText, lightText }
 *  3. Alpha bounding box of subject: { x, y, width, height, centerX, topY } (+ normalized 0..1)
 *  4. WCAG luminance contrast helper for text over any background color or photo region
 */

import {
  removeBackgroundClientSide,
  type BackgroundRemovalProgress,
} from '../../utils/backgroundRemoval';

export interface ExtractedPalette {
  dominant: string;
  mutedBg: string;
  accent: string;
  darkText: string;
  lightText: string;
}

export interface SubjectBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  topY: number;
  normX: number;
  normY: number;
  normW: number;
  normH: number;
  normCenterX: number;
  normTopY: number;
}

export interface SmartPhotoAnalysis {
  imageId: string;
  sourceDataUrl: string;
  width: number;
  height: number;
  cutoutDataUrl: string;
  cutoutWidth: number;
  cutoutHeight: number;
  cutoutEngine: 'onnx-wasm' | 'edge-fallback';
  palette: ExtractedPalette;
  subjectBounds: SubjectBounds;
  analyzedAt: number;
}

export interface AnalyzePhotoOptions {
  imageId?: string;
  onProgress?: (progress: BackgroundRemovalProgress) => void;
  /** Skip background removal if a template does not need cutout? Default false so cache is always complete. */
  forceRefresh?: boolean;
}

const analysisCache = new Map<string, SmartPhotoAnalysis>();
const inflightCache = new Map<string, Promise<SmartPhotoAnalysis>>();

/**
 * Computes a deterministic cache key for an image URL / dataUrl when no explicit asset ID is given.
 */
export function computeImageCacheKey(source: string, explicitId?: string): string {
  if (explicitId && explicitId.trim()) return explicitId.trim();
  let hash = 2166136261;
  const len = source.length;
  const step = Math.max(1, Math.floor(len / 512));
  for (let i = 0; i < len; i += step) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= len;
  return `img-${(hash >>> 0).toString(36)}-${len.toString(36)}`;
}

export function getCachedPhotoAnalysis(imageId: string): SmartPhotoAnalysis | null {
  return analysisCache.get(imageId) ?? null;
}

export function clearPhotoAnalysisCache(): void {
  analysisCache.clear();
  inflightCache.clear();
}

// ============================================================
// Color & Contrast Utilities
// ============================================================

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (!Number.isFinite(num)) return { r: 15, g: 23, b: 42 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
}

function mixRgb(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
  t: number,
): { r: number; g: number; b: number } {
  const k = Math.max(0, Math.min(1, t));
  return {
    r: a.r + (b.r - a.r) * k,
    g: a.g + (b.g - a.g) * k,
    b: a.b + (b.b - a.b) * k,
  };
}

/**
 * Computes WCAG 2.1 relative luminance (0..1) from sRGB 0..255 channels.
 */
export function computeRelativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function computeContrastRatio(lumA: number, lumB: number): number {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Returns the highest-contrast text color (darkText vs lightText) for a given hex background.
 */
export function getContrastTextColor(
  bgHex: string,
  darkText = '#111827',
  lightText = '#ffffff',
): string {
  const bg = hexToRgb(bgHex);
  const dark = hexToRgb(darkText);
  const light = hexToRgb(lightText);
  const bgLum = computeRelativeLuminance(bg.r, bg.g, bg.b);
  const darkLum = computeRelativeLuminance(dark.r, dark.g, dark.b);
  const lightLum = computeRelativeLuminance(light.r, light.g, light.b);
  return computeContrastRatio(bgLum, lightLum) >= computeContrastRatio(bgLum, darkLum)
    ? lightText
    : darkText;
}

/**
 * Loads an HTMLImageElement cleanly from dataUrl, blob URL, or CORS-enabled URL.
 */
function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for analysis'));
    img.src = src;
  });
}

/**
 * Converts a dataUrl or remote URL into a Blob for background removal.
 */
async function sourceToBlob(source: string | Blob): Promise<{ blob: Blob; dataUrl: string }> {
  if (source instanceof Blob) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image blob'));
      reader.readAsDataURL(source);
    });
    return { blob: source, dataUrl };
  }
  const resp = await fetch(source);
  const blob = await resp.blob();
  if (source.startsWith('data:')) {
    return { blob, dataUrl: source };
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode image'));
    reader.readAsDataURL(blob);
  });
  return { blob, dataUrl };
}

/**
 * Samples the actual luminance behind a normalized region (0..1) of an image
 * and returns the highest-contrast text color.
 */
export async function sampleRegionContrastColor(
  imageSrc: string,
  region: { x: number; y: number; w: number; h: number },
  darkText = '#111827',
  lightText = '#ffffff',
): Promise<string> {
  try {
    const img = await loadImageElement(imageSrc);
    const sampleW = 120;
    const sampleH = 120;
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return lightText;

    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const rx = Math.max(0, Math.min(sampleW - 1, Math.floor(region.x * sampleW)));
    const ry = Math.max(0, Math.min(sampleH - 1, Math.floor(region.y * sampleH)));
    const rw = Math.max(1, Math.min(sampleW - rx, Math.ceil(region.w * sampleW)));
    const rh = Math.max(1, Math.min(sampleH - ry, Math.ceil(region.h * sampleH)));
    const data = ctx.getImageData(rx, ry, rw, rh).data;

    let lumSum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 20) continue;
      lumSum += computeRelativeLuminance(data[i], data[i + 1], data[i + 2]);
      count += 1;
    }
    const avgLum = count > 0 ? lumSum / count : 0.35;
    const dark = hexToRgb(darkText);
    const light = hexToRgb(lightText);
    const darkLum = computeRelativeLuminance(dark.r, dark.g, dark.b);
    const lightLum = computeRelativeLuminance(light.r, light.g, light.b);
    return computeContrastRatio(avgLum, lightLum) >= computeContrastRatio(avgLum, darkLum)
      ? lightText
      : darkText;
  } catch {
    return lightText;
  }
}

// ============================================================
// Fast Canvas Palette Quantization
// ============================================================

export function extractPaletteFromImageElement(img: HTMLImageElement): ExtractedPalette {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      dominant: '#334155',
      mutedBg: '#ece9e2',
      accent: '#c2410c',
      darkText: '#111827',
      lightText: '#fafaf9',
    };
  }

  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  interface Bucket {
    rSum: number;
    gSum: number;
    bSum: number;
    count: number;
  }
  const buckets = new Map<number, Bucket>();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // 5-bit quantization per channel
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const existing = buckets.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
    } else {
      buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
    }
  }

  const swatches = [...buckets.values()]
    .map((b) => {
      const r = b.rSum / b.count;
      const g = b.gSum / b.count;
      const bl = b.bSum / b.count;
      const hsl = rgbToHsl(r, g, bl);
      return { r, g, b: bl, count: b.count, hsl };
    })
    .sort((a, b) => b.count - a.count);

  if (swatches.length === 0) {
    return {
      dominant: '#334155',
      mutedBg: '#ece9e2',
      accent: '#2563eb',
      darkText: '#111827',
      lightText: '#fafaf9',
    };
  }

  // Pick dominant: prefer a balanced mid-tone if available in top 12 buckets
  const dominantSwatch =
    swatches
      .slice(0, 12)
      .find((s) => s.hsl.l > 0.14 && s.hsl.l < 0.86) ?? swatches[0];

  // Pick accent: highest chromaticity + decent weight, distinct from dominant
  let accentSwatch = dominantSwatch;
  let bestAccentScore = -1;
  for (const s of swatches.slice(0, 48)) {
    const dist = Math.hypot(
      s.r - dominantSwatch.r,
      s.g - dominantSwatch.g,
      s.b - dominantSwatch.b,
    );
    const satBoost = s.hsl.s * (1 - Math.abs(s.hsl.l - 0.5) * 1.4);
    const weightScore = Math.log2(s.count + 1);
    const score = satBoost * 2.4 + (dist > 45 ? 0.5 : 0) + weightScore * 0.12;
    if (score > bestAccentScore && s.hsl.l > 0.16 && s.hsl.l < 0.82) {
      bestAccentScore = score;
      accentSwatch = s;
    }
  }

  const dominantHex = rgbToHex(dominantSwatch.r, dominantSwatch.g, dominantSwatch.b);
  const accentHex = rgbToHex(accentSwatch.r, accentSwatch.g, accentSwatch.b);

  // Editorial muted backdrop: subtle 16% tint of dominant mixed into warm paper off-white
  const mutedRgb = mixRgb({ r: 245, g: 243, b: 238 }, dominantSwatch, 0.16);
  const mutedBg = rgbToHex(mutedRgb.r, mutedRgb.g, mutedRgb.b);

  // Tinted deep ink for high contrast dark text
  const darkRgb = mixRgb({ r: 16, g: 18, b: 23 }, dominantSwatch, 0.12);
  const darkText = rgbToHex(darkRgb.r, darkRgb.g, darkRgb.b);

  // Tinted crisp off-white for light text
  const lightRgb = mixRgb({ r: 255, g: 255, b: 255 }, dominantSwatch, 0.04);
  const lightText = rgbToHex(lightRgb.r, lightRgb.g, lightRgb.b);

  return {
    dominant: dominantHex,
    mutedBg,
    accent: accentHex,
    darkText,
    lightText,
  };
}

// ============================================================
// Alpha Bounding Box Computation
// ============================================================

export function computeSubjectBoundsFromImageElement(
  cutoutImg: HTMLImageElement,
): SubjectBounds {
  const natW = cutoutImg.naturalWidth || 1080;
  const natH = cutoutImg.naturalHeight || 1350;
  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const sw = Math.max(1, Math.round(natW * scale));
  const sh = Math.max(1, Math.round(natH * scale));

  const fallback: SubjectBounds = {
    x: Math.round(natW * 0.18),
    y: Math.round(natH * 0.1),
    width: Math.round(natW * 0.64),
    height: Math.round(natH * 0.85),
    centerX: Math.round(natW * 0.5),
    topY: Math.round(natH * 0.1),
    normX: 0.18,
    normY: 0.1,
    normW: 0.64,
    normH: 0.85,
    normCenterX: 0.5,
    normTopY: 0.1,
  };

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return fallback;

  ctx.clearRect(0, 0, sw, sh);
  ctx.drawImage(cutoutImg, 0, 0, sw, sh);
  const { data } = ctx.getImageData(0, 0, sw, sh);

  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;
  const alphaThreshold = 24;

  for (let y = 0; y < sh; y += 1) {
    const rowOff = y * sw * 4;
    for (let x = 0; x < sw; x += 1) {
      const a = data[rowOff + x * 4 + 3];
      if (a > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return fallback;
  }

  const normX = minX / sw;
  const normY = minY / sh;
  const normW = Math.max(0.05, (maxX - minX + 1) / sw);
  const normH = Math.max(0.05, (maxY - minY + 1) / sh);
  const normCenterX = normX + normW / 2;
  const normTopY = normY;

  return {
    x: Math.round(normX * natW),
    y: Math.round(normY * natH),
    width: Math.round(normW * natW),
    height: Math.round(normH * natH),
    centerX: Math.round(normCenterX * natW),
    topY: Math.round(normTopY * natH),
    normX,
    normY,
    normW,
    normH,
    normCenterX,
    normTopY,
  };
}

// ============================================================
// Main Entry Point (Run Once Per Image ID & Cache)
// ============================================================

export async function analyzePhotoForSmartTrends(
  source: string | Blob,
  options: AnalyzePhotoOptions = {},
): Promise<SmartPhotoAnalysis> {
  const { blob, dataUrl } = await sourceToBlob(source);
  const imageId = computeImageCacheKey(dataUrl, options.imageId);

  if (!options.forceRefresh) {
    const cached = analysisCache.get(imageId);
    if (cached) {
      options.onProgress?.({
        stage: 'done',
        percent: 100,
        message: 'Loaded cached cutout & palette.',
      });
      return cached;
    }
    const inflight = inflightCache.get(imageId);
    if (inflight) return inflight;
  }

  const job = (async (): Promise<SmartPhotoAnalysis> => {
    const sourceImg = await loadImageElement(dataUrl);
    const width = sourceImg.naturalWidth || 1080;
    const height = sourceImg.naturalHeight || 1350;

    // 1. Fast palette extraction (< 5ms)
    const palette = extractPaletteFromImageElement(sourceImg);

    // 2. Client-side background removal (ONNX/WASM with offline edge-aware fallback)
    const cutout = await removeBackgroundClientSide(blob, options.onProgress);

    // 3. Subject alpha bounding box from cutout PNG
    const cutoutImg = await loadImageElement(cutout.dataUrl);
    const subjectBounds = computeSubjectBoundsFromImageElement(cutoutImg);

    const result: SmartPhotoAnalysis = {
      imageId,
      sourceDataUrl: dataUrl,
      width,
      height,
      cutoutDataUrl: cutout.dataUrl,
      cutoutWidth: cutout.width || width,
      cutoutHeight: cutout.height || height,
      cutoutEngine: cutout.engine,
      palette,
      subjectBounds,
      analyzedAt: Date.now(),
    };

    analysisCache.set(imageId, result);
    return result;
  })();

  inflightCache.set(imageId, job);
  try {
    return await job;
  } finally {
    inflightCache.delete(imageId);
  }
}

/**
 * Generates a clean, zero-network editorial sample portrait (with clear subject silhouette
 * against a warm coastal sky gradient) so users can preview any Smart Trend template in 1 click.
 */
export function createSampleEditorialPortraitDataUrl(): string {
  if (typeof document === 'undefined') return '';
  const w = 960;
  const h = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Sky & warm horizon gradient backdrop
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#3b6ea5');
  sky.addColorStop(0.45, '#8bb1d6');
  sky.addColorStop(0.76, '#e7c49e');
  sky.addColorStop(1, '#c9936b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft sun glow
  const sun = ctx.createRadialGradient(w * 0.72, h * 0.24, 10, w * 0.72, h * 0.24, w * 0.36);
  sun.addColorStop(0, 'rgba(255, 248, 232, 0.85)');
  sun.addColorStop(0.5, 'rgba(255, 224, 185, 0.3)');
  sun.addColorStop(1, 'rgba(255, 224, 185, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizon line & sea
  ctx.fillStyle = 'rgba(46, 76, 112, 0.32)';
  ctx.fillRect(0, h * 0.64, w, h * 0.36);

  // Stylized editorial portrait silhouette (coat + shoulders + head + beret)
  ctx.save();
  // Coat / torso
  ctx.beginPath();
  ctx.moveTo(w * 0.2, h);
  ctx.quadraticCurveTo(w * 0.22, h * 0.56, w * 0.37, h * 0.49);
  ctx.lineTo(w * 0.63, h * 0.49);
  ctx.quadraticCurveTo(w * 0.78, h * 0.56, w * 0.8, h);
  ctx.closePath();
  const coat = ctx.createLinearGradient(w * 0.2, h * 0.5, w * 0.8, h);
  coat.addColorStop(0, '#1e293b');
  coat.addColorStop(0.5, '#0f172a');
  coat.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = coat;
  ctx.fill();

  // Warm terracotta scarf accent
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.51, w * 0.14, h * 0.05, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#c2410c';
  ctx.fill();

  // Neck
  ctx.fillStyle = '#d8a684';
  ctx.fillRect(w * 0.45, h * 0.39, w * 0.1, h * 0.11);

  // Head
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.31, w * 0.115, h * 0.115, 0, 0, Math.PI * 2);
  const skin = ctx.createLinearGradient(w * 0.38, h * 0.2, w * 0.62, h * 0.42);
  skin.addColorStop(0, '#eac1a2');
  skin.addColorStop(1, '#c99371');
  ctx.fillStyle = skin;
  ctx.fill();

  // Hair / editorial beret silhouette
  ctx.beginPath();
  ctx.ellipse(w * 0.49, h * 0.215, w * 0.135, h * 0.052, -0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#18181b';
  ctx.fill();

  // Sunglasses
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.roundRect(w * 0.405, h * 0.285, w * 0.082, h * 0.032, 8);
  ctx.roundRect(w * 0.513, h * 0.285, w * 0.082, h * 0.032, 8);
  ctx.fill();
  ctx.fillRect(w * 0.485, h * 0.296, w * 0.03, 5);
  ctx.restore();

  return canvas.toDataURL('image/png');
}
