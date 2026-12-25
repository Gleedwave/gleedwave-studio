import type { ColorAdjustments, HistogramData } from './types';

export function isNeutralAdjustments(adj: ColorAdjustments): boolean {
  return (
    adj.exposure === 0 &&
    adj.contrast === 0 &&
    adj.highlights === 0 &&
    adj.shadows === 0 &&
    adj.whites === 0 &&
    adj.blacks === 0 &&
    adj.temperature === 0 &&
    adj.tint === 0 &&
    adj.vibrance === 0 &&
    adj.saturation === 0 &&
    adj.clarity === 0 &&
    adj.blur === 0 &&
    adj.vignette === 0 &&
    adj.grain === 0 &&
    adj.fade === 0
  );
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Deterministic fast pseudo-random [-1, 1] per pixel index for stable film grain */
function pixelNoise(idx: number): number {
  let x = (idx ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return (x / 2147483647.5) - 1;
}

/**
 * Applies full Lightroom-style non-destructive color grading + effects to ImageData in-place.
 */
export function applyColorGradingToImageData(
  imageData: ImageData,
  adj: ColorAdjustments,
): void {
  const { data, width, height } = imageData;
  const len = data.length;

  const hasExposure = adj.exposure !== 0;
  const expMult = hasExposure ? Math.pow(2, adj.exposure / 55) : 1;

  const contrastFactor =
    adj.contrast !== 0
      ? (259 * (adj.contrast * 1.4 + 255)) / (255 * (259 - adj.contrast * 1.4))
      : 1;

  const hiAmt = adj.highlights / 100;
  const shAmt = adj.shadows / 100;
  const whAmt = adj.whites / 100;
  const blAmt = adj.blacks / 100;

  const tempR = (adj.temperature / 100) * 0.16;
  const tempB = -(adj.temperature / 100) * 0.16;
  const tintG = -(adj.tint / 100) * 0.12;
  const tintRB = (adj.tint / 100) * 0.06;

  const vibAmt = adj.vibrance / 100;
  const satAmt = 1 + adj.saturation / 100;
  const fadeFloor = (adj.fade / 100) * 0.22;
  const grainAmp = (adj.grain / 100) * 0.13;
  const vigAmt = adj.vignette / 100;

  const hasToneOrColor =
    hasExposure ||
    adj.contrast !== 0 ||
    hiAmt !== 0 ||
    shAmt !== 0 ||
    whAmt !== 0 ||
    blAmt !== 0 ||
    adj.temperature !== 0 ||
    adj.tint !== 0 ||
    vibAmt !== 0 ||
    adj.saturation !== 0 ||
    fadeFloor !== 0 ||
    grainAmp !== 0 ||
    vigAmt !== 0;

  // 1. Optional Clarity / Sharpness (3x3 unsharp mask on RGB)
  if (adj.clarity !== 0 && width >= 3 && height >= 3) {
    const srcCopy = new Uint8ClampedArray(data);
    const amount = (adj.clarity / 100) * 1.35;
    const rowStride = width * 4;

    for (let y = 1; y < height - 1; y++) {
      const rowOffset = y * rowStride;
      for (let x = 1; x < width - 1; x++) {
        const i = rowOffset + x * 4;
        if (srcCopy[i + 3] === 0) continue;

        for (let c = 0; c < 3; c++) {
          const idx = i + c;
          const center = srcCopy[idx];
          const avg =
            (srcCopy[idx - rowStride - 4] +
              srcCopy[idx - rowStride] * 2 +
              srcCopy[idx - rowStride + 4] +
              srcCopy[idx - 4] * 2 +
              center * 4 +
              srcCopy[idx + 4] * 2 +
              srcCopy[idx + rowStride - 4] +
              srcCopy[idx + rowStride] * 2 +
              srcCopy[idx + rowStride + 4]) *
            0.0625;
          const sharpened = center + (center - avg) * amount;
          data[idx] = clamp255(sharpened);
        }
      }
    }
  }

  if (!hasToneOrColor) return;

  const invW = width > 1 ? 2 / (width - 1) : 0;
  const invH = height > 1 ? 2 / (height - 1) : 0;

  let pixelIndex = 0;
  for (let y = 0; y < height; y++) {
    const ny = y * invH - 1;
    const ny2 = ny * ny;

    for (let x = 0; x < width; x++, pixelIndex++) {
      const i = pixelIndex * 4;
      const a = data[i + 3];
      if (a === 0) continue;

      let r = data[i] / 255;
      let g = data[i + 1] / 255;
      let b = data[i + 2] / 255;

      // Exposure
      if (hasExposure) {
        r *= expMult;
        g *= expMult;
        b *= expMult;
      }

      // White balance: Temperature & Tint
      if (adj.temperature !== 0 || adj.tint !== 0) {
        r += tempR + tintRB;
        g += tintG;
        b += tempB + tintRB;
      }

      // Tonal zones: Highlights, Shadows, Whites, Blacks
      if (hiAmt !== 0 || shAmt !== 0 || whAmt !== 0 || blAmt !== 0) {
        const luma = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
        let delta = 0;
        if (hiAmt !== 0) {
          delta += smoothstep(0.45, 1.0, luma) * hiAmt * 0.35;
        }
        if (shAmt !== 0) {
          delta += (1 - smoothstep(0.0, 0.55, luma)) * shAmt * 0.35;
        }
        if (whAmt !== 0) {
          delta += smoothstep(0.7, 1.0, luma) * whAmt * 0.25;
        }
        if (blAmt !== 0) {
          delta += (1 - smoothstep(0.0, 0.3, luma)) * blAmt * 0.25;
        }
        r += delta;
        g += delta;
        b += delta;
      }

      // Contrast around 0.5 pivot
      if (adj.contrast !== 0) {
        r = (r - 0.5) * contrastFactor + 0.5;
        g = (g - 0.5) * contrastFactor + 0.5;
        b = (b - 0.5) * contrastFactor + 0.5;
      }

      r = clamp01(r);
      g = clamp01(g);
      b = clamp01(b);

      // Vibrance (boosts less-saturated pixels more strongly)
      if (vibAmt !== 0) {
        const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
        const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
        const curSat = maxC - minC;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const boost = vibAmt * (1 - curSat);
        r += (r - luma) * boost;
        g += (g - luma) * boost;
        b += (b - luma) * boost;
      }

      // Saturation
      if (adj.saturation !== 0) {
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = luma + (r - luma) * satAmt;
        g = luma + (g - luma) * satAmt;
        b = luma + (b - luma) * satAmt;
      }

      // Fade (lifted blacks matte film look)
      if (fadeFloor !== 0) {
        r = fadeFloor + r * (1 - fadeFloor);
        g = fadeFloor + g * (1 - fadeFloor);
        b = fadeFloor + b * (1 - fadeFloor);
      }

      // Vignette
      if (vigAmt !== 0) {
        const nx = x * invW - 1;
        const dist = Math.sqrt(nx * nx + ny2);
        const mask = smoothstep(0.52, 1.42, dist);
        const factor = 1 - mask * vigAmt * 0.78;
        r *= factor;
        g *= factor;
        b *= factor;
      }

      // Film grain
      if (grainAmp !== 0) {
        const n = pixelNoise(pixelIndex) * grainAmp;
        r += n;
        g += n;
        b += n;
      }

      data[i] = clamp255(r * 255);
      data[i + 1] = clamp255(g * 255);
      data[i + 2] = clamp255(b * 255);
    }
  }

  // Silence unused lint if len isn't read elsewhere
  void len;
}

/**
 * Renders the graded version of sourceCanvas into targetCanvas.
 * Applies Gaussian blur first (when blur > 0) and then pixel-level color grading.
 */
export function renderGradedCanvas(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  adj: ColorAdjustments,
): ImageData | null {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w === 0 || h === 0) return null;

  if (targetCanvas.width !== w) targetCanvas.width = w;
  if (targetCanvas.height !== h) targetCanvas.height = h;

  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  if (adj.blur > 0) {
    ctx.filter = `blur(${adj.blur}px)`;
  }
  ctx.drawImage(sourceCanvas, 0, 0);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, w, h);
  if (!isNeutralAdjustments(adj)) {
    applyColorGradingToImageData(imgData, adj);
    ctx.putImageData(imgData, 0, 0);
  }
  return imgData;
}

export function computeHistogram(imageData: ImageData): HistogramData {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);

  const { data, width, height } = imageData;
  const totalPixels = width * height;
  // Stride sampling for huge canvases keeps histogram computation under 2ms
  const stride = totalPixels > 250000 ? Math.ceil(totalPixels / 250000) : 1;
  const step = stride * 4;

  for (let i = 0; i < data.length; i += step) {
    if (data[i + 3] < 8) continue;
    const rv = data[i];
    const gv = data[i + 1];
    const bv = data[i + 2];
    r[rv]++;
    g[gv]++;
    b[bv]++;
    const lv = (rv * 54 + gv * 183 + bv * 19) >> 8;
    luma[lv]++;
  }

  // Ignore extreme 0 / 255 clipping spikes when computing vertical scale so curves stay legible
  let maxCount = 1;
  for (let i = 2; i < 254; i++) {
    if (r[i] > maxCount) maxCount = r[i];
    if (g[i] > maxCount) maxCount = g[i];
    if (b[i] > maxCount) maxCount = b[i];
  }
  if (maxCount < 4) {
    for (let i = 0; i < 256; i++) {
      if (r[i] > maxCount) maxCount = r[i];
      if (g[i] > maxCount) maxCount = g[i];
      if (b[i] > maxCount) maxCount = b[i];
    }
  }

  return { r, g, b, luma, maxCount };
}

export function drawHistogramToCanvas(
  canvas: HTMLCanvasElement,
  hist: HistogramData | null,
  theme: 'dark' | 'light',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Background
  ctx.fillStyle = theme === 'dark' ? '#0b0f17' : '#f1f5f9';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical quartile grid lines
  ctx.strokeStyle =
    theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1;
  for (let q = 1; q <= 3; q++) {
    const gx = Math.round((w * q) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }

  if (!hist) return;

  const drawChannel = (bins: Uint32Array, fill: string, stroke: string) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * w;
      const norm = Math.min(1, bins[i] / hist.maxCount);
      const y = h - norm * (h - 6);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  ctx.save();
  ctx.globalCompositeOperation = theme === 'dark' ? 'screen' : 'source-over';
  drawChannel(
    hist.luma,
    theme === 'dark' ? 'rgba(203, 213, 225, 0.16)' : 'rgba(100, 116, 139, 0.15)',
    theme === 'dark' ? 'rgba(226, 232, 240, 0.35)' : 'rgba(71, 85, 105, 0.35)',
  );
  drawChannel(hist.r, 'rgba(239, 68, 68, 0.34)', 'rgba(248, 113, 113, 0.85)');
  drawChannel(hist.g, 'rgba(34, 197, 94, 0.32)', 'rgba(74, 222, 128, 0.85)');
  drawChannel(hist.b, 'rgba(59, 130, 246, 0.36)', 'rgba(96, 165, 250, 0.9)');
  ctx.restore();
}
