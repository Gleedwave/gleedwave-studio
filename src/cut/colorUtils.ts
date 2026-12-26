import type { ClipColorGrade, CurvePoint, ScopeMode } from './types';
import { renderScopeViaFilmcraftWasm } from './wasmCutBridge';

const offscreenBlitCanvas =
  typeof document !== 'undefined' ? document.createElement('canvas') : null;

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Evaluates a piecewise-linear / smoothed spline curve in [0, 1] -> [0, 1]. */
export function evaluateCurvePoints(points: CurvePoint[] | undefined, x: number): number {
  if (!points || points.length < 2) return clamp01(x);
  const cx = clamp01(x);
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (cx <= sorted[0].x) return clamp01(sorted[0].y);
  const last = sorted[sorted.length - 1];
  if (cx >= last.x) return clamp01(last.y);

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (cx >= a.x && cx <= b.x) {
      const span = Math.max(0.0001, b.x - a.x);
      const t = (cx - a.x) / span;
      const smooth = t * t * (3 - 2 * t);
      return clamp01(a.y + (b.y - a.y) * smooth);
    }
  }
  return cx;
}

/**
 * Computes live CSS filter string + chromatic tint overlay + grain/vignette for real-time 60fps
 * preview in the Program Viewer before rendering through ffmpeg.wasm.
 */
export function buildLiveGradeCss(grade: ClipColorGrade): {
  filter: string;
  tintOverlay: string;
  vignetteOpacity: number;
  grainOpacity: number;
} {
  const offset = grade.offset ?? { r: 0, g: 0, b: 0, y: 0 };
  const pivotShift = ((grade.pivot ?? 50) - 50) * 0.0022;
  const curveMid = evaluateCurvePoints(grade.curves?.yrgb, 0.5) - 0.5;
  const curveSlope =
    (evaluateCurvePoints(grade.curves?.yrgb, 0.78) -
      evaluateCurvePoints(grade.curves?.yrgb, 0.22)) /
      0.56 -
    1;

  const wheelLuma =
    grade.lift.y * 0.18 +
    grade.gamma.y * 0.25 +
    grade.gain.y * 0.28 +
    offset.y * 0.32;
  const exposureMult = Math.pow(2, grade.exposure * 0.45);
  const tonalShift =
    grade.shadows * 0.0018 +
    grade.highlights * 0.0015 +
    (grade.whites ?? 0) * 0.0014 +
    (grade.blacks ?? 0) * 0.0016 +
    curveMid * 0.65 +
    pivotShift;

  const brightnessPct = Math.max(
    18,
    Math.min(
      260,
      Math.round((1 + wheelLuma + tonalShift) * exposureMult * 100),
    ),
  );
  const clarityBoost = (grade.clarity ?? 0) * 0.22 + (grade.sharpen ?? 0) * 0.12;
  const contrastPct = Math.max(
    30,
    Math.min(
      240,
      Math.round(
        grade.contrast +
          (grade.highlights - grade.shadows) * 0.12 +
          ((grade.whites ?? 0) - (grade.blacks ?? 0)) * 0.14 +
          clarityBoost +
          curveSlope * 42,
      ),
    ),
  );
  const hueSatMid =
    (evaluateCurvePoints(grade.curves?.hueVsSat, 0.5) - 0.5) * 110;
  const satPct = Math.max(
    0,
    Math.min(
      260,
      Math.round(grade.saturation + (grade.vibrance ?? 0) * 0.65 + hueSatMid),
    ),
  );
  const hueShiftCurve =
    (evaluateCurvePoints(grade.curves?.hueVsHue, 0.5) - 0.5) * 80;
  const hueDeg = Math.round(
    grade.tint * 0.35 +
      (grade.gamma.b - grade.gamma.r) * 18 +
      (grade.gain.b - grade.gain.r) * 14 +
      (offset.b - offset.r) * 16 +
      hueShiftCurve,
  );
  const sepiaPct =
    grade.temperature > 0 ? Math.round(grade.temperature * 0.28) : 0;

  const filter = `brightness(${brightnessPct}%) contrast(${contrastPct}%) saturate(${satPct}%) hue-rotate(${hueDeg}deg) sepia(${sepiaPct}%)`;

  const rPush =
    grade.lift.r * 55 +
    grade.gamma.r * 75 +
    grade.gain.r * 95 +
    offset.r * 105 +
    Math.max(0, grade.temperature) * 0.85;
  const gPush =
    grade.lift.g * 55 +
    grade.gamma.g * 75 +
    grade.gain.g * 95 +
    offset.g * 105 -
    grade.tint * 0.7;
  const bPush =
    grade.lift.b * 55 +
    grade.gamma.b * 75 +
    grade.gain.b * 95 +
    offset.b * 105 +
    Math.max(0, -grade.temperature) * 0.85;

  const mag = Math.min(
    0.45,
    (Math.abs(rPush) + Math.abs(gPush) + Math.abs(bPush)) / 420,
  );
  const cr = clampByte(Math.round(128 + rPush));
  const cg = clampByte(Math.round(128 + gPush));
  const cb = clampByte(Math.round(128 + bPush));
  const tintOverlay =
    mag > 0.015 ? `rgba(${cr}, ${cg}, ${cb}, ${mag.toFixed(3)})` : 'transparent';

  return {
    filter,
    tintOverlay,
    vignetteOpacity: Math.max(0, Math.min(0.85, grade.vignette / 110)),
    grainOpacity: Math.max(0, Math.min(0.42, (grade.grain ?? 0) / 240)),
  };
}

/**
 * Applies the clip's Lift / Gamma / Gain / Offset, Exposure, Contrast, Pivot,
 * Whites, Blacks, Saturation, Vibrance, Temperature, Tint, and YRGB Curve math
 * directly to RGB pixel values (0..1) so live scopes respond accurately!
 */
export function gradePixel(
  rIn: number,
  gIn: number,
  bIn: number,
  grade: ClipColorGrade,
): [number, number, number] {
  const offset = grade.offset ?? { r: 0, g: 0, b: 0, y: 0 };
  const exp = Math.pow(2, grade.exposure * 0.55);
  const c = grade.contrast / 100;
  const pivot = Math.max(0.15, Math.min(0.85, (grade.pivot ?? 50) / 100));
  const sat = (grade.saturation + (grade.vibrance ?? 0) * 0.55) / 100;
  const temp = grade.temperature / 250;
  const tint = grade.tint / 280;
  const whites = (grade.whites ?? 0) * 0.0018;
  const blacks = (grade.blacks ?? 0) * 0.0018;

  const applyChannel = (
    val: number,
    liftC: number,
    gammaC: number,
    gainC: number,
    offsetC: number,
    shift: number,
  ) => {
    let v = val * exp;
    const liftAmt =
      (liftC + grade.lift.y) * 0.22 + grade.shadows * 0.0012 + blacks;
    const gainAmt =
      1 + (gainC + grade.gain.y) * 0.45 + grade.highlights * 0.0018 + whites;
    const gammaExp = Math.max(0.35, 1 / (1 + (gammaC + grade.gamma.y) * 0.55));
    v = v * gainAmt + liftAmt * (1 - v) + (offsetC + offset.y) * 0.22 + shift;
    v = clamp01(v);
    v = Math.pow(v, gammaExp);
    v = (v - pivot) * c + pivot;
    if (grade.curves?.yrgb && grade.curves.yrgb.length >= 2) {
      v = evaluateCurvePoints(grade.curves.yrgb, v);
    }
    return clamp01(v);
  };

  let r = applyChannel(
    rIn,
    grade.lift.r,
    grade.gamma.r,
    grade.gain.r,
    offset.r,
    temp + tint * 0.4,
  );
  let g = applyChannel(
    gIn,
    grade.lift.g,
    grade.gamma.g,
    grade.gain.g,
    offset.g,
    -tint,
  );
  let b = applyChannel(
    bIn,
    grade.lift.b,
    grade.gamma.b,
    grade.gain.b,
    offset.b,
    -temp + tint * 0.4,
  );

  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  r = clamp01(luma + (r - luma) * sat);
  g = clamp01(luma + (g - luma) * sat);
  b = clamp01(luma + (b - luma) * sat);
  return [r, g, b];
}

const offscreenSampleCanvas =
  typeof document !== 'undefined' ? document.createElement('canvas') : null;

/**
 * Draws real-time DaVinci Resolve-style Waveform, RGB Parade, Vectorscope, or Histogram
 * onto a target Canvas from the current video/image element (or reference bars when idle).
 */
export function renderVideoScope(
  targetCanvas: HTMLCanvasElement,
  source: HTMLVideoElement | HTMLImageElement | null,
  mode: ScopeMode,
  grade: ClipColorGrade,
) {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx || !offscreenSampleCanvas) return;

  const w = targetCanvas.width;
  const h = targetCanvas.height;

  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);

  const sampleW = 144;
  const sampleH = 81;
  offscreenSampleCanvas.width = sampleW;
  offscreenSampleCanvas.height = sampleH;
  const sCtx = offscreenSampleCanvas.getContext('2d', {
    willReadFrequently: true,
  });
  if (!sCtx) return;

  let hasLiveSource = false;
  if (
    source instanceof HTMLVideoElement &&
    source.readyState >= 2 &&
    source.videoWidth > 0
  ) {
    try {
      sCtx.drawImage(source, 0, 0, sampleW, sampleH);
      hasLiveSource = true;
    } catch {
      hasLiveSource = false;
    }
  } else if (
    source instanceof HTMLImageElement &&
    source.complete &&
    source.naturalWidth > 0
  ) {
    try {
      sCtx.drawImage(source, 0, 0, sampleW, sampleH);
      hasLiveSource = true;
    } catch {
      hasLiveSource = false;
    }
  }

  if (!hasLiveSource) {
    const bars = [
      '#e2e8f0',
      '#facc15',
      '#22d3ee',
      '#4ade80',
      '#e879f9',
      '#f87171',
      '#3b82f6',
    ];
    const barW = sampleW / bars.length;
    bars.forEach((col, i) => {
      sCtx.fillStyle = col;
      sCtx.fillRect(i * barW, 0, Math.ceil(barW), sampleH * 0.72);
    });
    const ramp = sCtx.createLinearGradient(0, 0, sampleW, 0);
    ramp.addColorStop(0, '#090d16');
    ramp.addColorStop(1, '#f8fafc');
    sCtx.fillStyle = ramp;
    sCtx.fillRect(0, sampleH * 0.72, sampleW, sampleH * 0.28);
  }

  const pixels = sCtx.getImageData(0, 0, sampleW, sampleH).data;

  if (mode === 'waveform' || mode === 'parade') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    for (const ire of [0, 25, 50, 75, 100]) {
      const y = Math.round(h - 10 - (ire / 100) * (h - 20));
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
      ctx.fillText(String(ire), 4, y - 2);
    }
  }

  // Prefer headless FilmCraft Rust WASM scope rasterizer when loaded from R2
  const wasmScope = renderScopeViaFilmcraftWasm(pixels, sampleW, sampleH, mode, grade);
  if (wasmScope && offscreenBlitCanvas) {
    targetCanvas.dataset.scopeEngine = 'filmcraft-wasm';
    offscreenBlitCanvas.width = wasmScope.width;
    offscreenBlitCanvas.height = wasmScope.height;
    const bCtx = offscreenBlitCanvas.getContext('2d');
    if (bCtx) {
      bCtx.putImageData(
        new ImageData(
          new Uint8ClampedArray(wasmScope.rgba),
          wasmScope.width,
          wasmScope.height,
        ),
        0,
        0,
      );
      if (mode === 'waveform' || mode === 'parade') {
        if (mode === 'parade') {
          const segW = (w - 24) / 3;
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
          for (let i = 1; i < 3; i += 1) {
            const dx = 20 + i * segW;
            ctx.beginPath();
            ctx.moveTo(dx, 6);
            ctx.lineTo(dx, h - 6);
            ctx.stroke();
          }
        }
        ctx.drawImage(offscreenBlitCanvas, 20, 10, w - 24, h - 20);
      } else if (mode === 'vectorscope') {
        const cx = w / 2;
        const cy = h / 2;
        const rad = Math.min(w, h) * 0.43;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.55, 0, Math.PI * 2);
        ctx.stroke();
        // Skin-tone indicator line (123 deg CCW from +Cb)
        const skinRad = (123 * Math.PI) / 180;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(skinRad) * rad, cy - Math.sin(skinRad) * rad);
        ctx.stroke();
        const side = Math.min(w, h) * 0.92;
        ctx.drawImage(offscreenBlitCanvas, (w - side) / 2, (h - side) / 2, side, side);
      } else {
        ctx.drawImage(offscreenBlitCanvas, 6, 8, w - 12, h - 16);
      }
      return;
    }
  }
  targetCanvas.dataset.scopeEngine = 'js-fallback';

  if (mode === 'waveform') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
    for (let x = 0; x < sampleW; x += 1) {
      const plotX = (x / sampleW) * (w - 22) + 20;
      for (let y = 0; y < sampleH; y += 2) {
        const idx = (y * sampleW + x) * 4;
        const [r, g, b] = gradePixel(
          pixels[idx] / 255,
          pixels[idx + 1] / 255,
          pixels[idx + 2] / 255,
          grade,
        );
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const plotY = h - 10 - luma * (h - 20);
        ctx.fillRect(plotX, plotY, 1.8, 1.5);
      }
    }
    return;
  }

  if (mode === 'parade') {
    const segW = (w - 24) / 3;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    for (let i = 1; i < 3; i += 1) {
      const dx = 20 + i * segW;
      ctx.beginPath();
      ctx.moveTo(dx, 6);
      ctx.lineTo(dx, h - 6);
      ctx.stroke();
    }

    for (let x = 0; x < sampleW; x += 2) {
      const relX = (x / sampleW) * (segW - 4);
      for (let y = 0; y < sampleH; y += 2) {
        const idx = (y * sampleW + x) * 4;
        const [r, g, b] = gradePixel(
          pixels[idx] / 255,
          pixels[idx + 1] / 255,
          pixels[idx + 2] / 255,
          grade,
        );
        ctx.fillStyle = 'rgba(248, 113, 113, 0.38)';
        ctx.fillRect(22 + relX, h - 10 - r * (h - 20), 1.6, 1.5);

        ctx.fillStyle = 'rgba(74, 222, 128, 0.38)';
        ctx.fillRect(22 + segW + relX, h - 10 - g * (h - 20), 1.6, 1.5);

        ctx.fillStyle = 'rgba(96, 165, 250, 0.42)';
        ctx.fillRect(22 + segW * 2 + relX, h - 10 - b * (h - 20), 1.6, 1.5);
      }
    }
    return;
  }

  if (mode === 'histogram') {
    const bins = 64;
    const histR = new Uint32Array(bins);
    const histG = new Uint32Array(bins);
    const histB = new Uint32Array(bins);
    let maxBin = 1;

    for (let i = 0; i < pixels.length; i += 8) {
      const [r, g, b] = gradePixel(
        pixels[i] / 255,
        pixels[i + 1] / 255,
        pixels[i + 2] / 255,
        grade,
      );
      const br = Math.min(bins - 1, Math.floor(r * bins));
      const bg = Math.min(bins - 1, Math.floor(g * bins));
      const bb = Math.min(bins - 1, Math.floor(b * bins));
      histR[br] += 1;
      histG[bg] += 1;
      histB[bb] += 1;
      if (histR[br] > maxBin) maxBin = histR[br];
      if (histG[bg] > maxBin) maxBin = histG[bg];
      if (histB[bb] > maxBin) maxBin = histB[bb];
    }

    // Subtle quarter vertical grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    for (let q = 1; q < 4; q += 1) {
      const gx = Math.round((q / 4) * w) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 8);
      ctx.lineTo(gx, h - 8);
      ctx.stroke();
    }

    const drawChannelHist = (
      hist: Uint32Array,
      fill: string,
      stroke: string,
    ) => {
      ctx.beginPath();
      ctx.moveTo(8, h - 10);
      for (let b = 0; b < bins; b += 1) {
        const px = 8 + (b / (bins - 1)) * (w - 16);
        const norm = Math.sqrt(hist[b] / maxBin);
        const py = h - 10 - norm * (h - 22);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(w - 8, h - 10);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    };

    ctx.globalCompositeOperation = 'lighter';
    drawChannelHist(histR, 'rgba(239, 68, 68, 0.28)', 'rgba(248, 113, 113, 0.85)');
    drawChannelHist(histG, 'rgba(34, 197, 94, 0.28)', 'rgba(74, 222, 128, 0.85)');
    drawChannelHist(histB, 'rgba(59, 130, 246, 0.30)', 'rgba(96, 165, 250, 0.9)');
    ctx.globalCompositeOperation = 'source-over';
    return;
  }

  // Vectorscope (Cb/Cr chroma wheel)
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) * 0.42;

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  const targets: [string, number, number, string][] = [
    ['R', -0.25, -0.78, '#f87171'],
    ['Mg', 0.55, -0.64, '#e879f9'],
    ['B', 0.8, 0.16, '#60a5fa'],
    ['Cy', 0.25, 0.78, '#22d3ee'],
    ['G', -0.55, 0.64, '#4ade80'],
    ['Yl', -0.8, -0.16, '#facc15'],
  ];
  ctx.font = '700 8px ui-monospace, monospace';
  for (const [label, tx, ty, col] of targets) {
    const px = cx + tx * radius * 0.9;
    const py = cy + ty * radius * 0.9;
    ctx.strokeStyle = col;
    ctx.strokeRect(px - 3, py - 3, 6, 6);
    ctx.fillStyle = col;
    ctx.fillText(label, px + 5, py + 3);
  }

  for (let x = 0; x < sampleW; x += 2) {
    for (let y = 0; y < sampleH; y += 2) {
      const idx = (y * sampleW + x) * 4;
      const [r, g, b] = gradePixel(
        pixels[idx] / 255,
        pixels[idx + 1] / 255,
        pixels[idx + 2] / 255,
        grade,
      );
      const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
      const px = cx + cb * 2.1 * radius;
      const py = cy - cr * 2.1 * radius;
      ctx.fillStyle = `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, 0.45)`;
      ctx.fillRect(px, py, 1.8, 1.8);
    }
  }
}

export function buildChromaKeyCssFilter(
  chroma: ClipColorGrade['chromaKey'],
): string {
  if (!chroma?.enabled) return '';
  // Subtle visual badge/contrast cue on preview; full per-pixel colorkey executes in WebGL/FFmpeg
  return `saturate(${Math.max(70, 100 - Math.round(chroma.threshold * 0.15))}%)`;
}

/**
 * Generates an FFmpeg video filter fragment (`eq=...`, `hue=...`, `colorkey=...`)
 * approximating the clip's Resolve color grade so Deliver exports match the live preview.
 */
export function buildFfmpegColorFilter(grade: ClipColorGrade): string | null {
  const parts: string[] = [];
  const offset = grade.offset ?? { r: 0, g: 0, b: 0, y: 0 };

  const brightness = Math.max(
    -0.5,
    Math.min(
      0.5,
      grade.exposure * 0.14 +
        (grade.lift.y + grade.gamma.y + grade.gain.y + offset.y) * 0.12 +
        (grade.shadows + grade.highlights + (grade.whites ?? 0) + (grade.blacks ?? 0)) *
          0.0005,
    ),
  );
  const contrast = Math.max(
    0.4,
    Math.min(2.0, grade.contrast / 100 + (grade.clarity ?? 0) * 0.002),
  );
  const saturation = Math.max(
    0,
    Math.min(2.5, (grade.saturation + (grade.vibrance ?? 0) * 0.5) / 100),
  );
  const gamma = Math.max(
    0.4,
    Math.min(2.2, 1 + (grade.gamma.y + grade.gamma.r * 0.25) * 0.35),
  );

  if (
    Math.abs(brightness) > 0.01 ||
    Math.abs(contrast - 1) > 0.02 ||
    Math.abs(saturation - 1) > 0.02 ||
    Math.abs(gamma - 1) > 0.02
  ) {
    parts.push(
      `eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}:saturation=${saturation.toFixed(3)}:gamma=${gamma.toFixed(3)}`,
    );
  }

  const hueShift = Math.round(
    grade.tint * 0.35 + (grade.gain.b - grade.gain.r) * 14,
  );
  if (Math.abs(hueShift) >= 2) {
    parts.push(`hue=h=${hueShift}`);
  }

  if (grade.vignette > 8) {
    const angle = (0.3 + (grade.vignette / 100) * 0.7).toFixed(2);
    parts.push(`vignette=angle=${angle}`);
  }

  if (grade.chromaKey?.enabled && grade.chromaKey.color) {
    const hex = grade.chromaKey.color.replace('#', '0x');
    const sim = Math.max(0.05, Math.min(0.65, grade.chromaKey.threshold / 160)).toFixed(2);
    const blend = Math.max(0.01, Math.min(0.4, grade.chromaKey.feather / 250)).toFixed(2);
    parts.push(`colorkey=${hex}:${sim}:${blend}`);
  }

  return parts.length > 0 ? parts.join(',') : null;
}
