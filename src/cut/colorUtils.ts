import type { ClipColorGrade, ScopeMode } from './types';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Computes live CSS filter string + chromatic tint overlay for real-time 60fps
 * preview in the Program Viewer before rendering through ffmpeg.wasm.
 */
export function buildLiveGradeCss(grade: ClipColorGrade): {
  filter: string;
  tintOverlay: string;
  vignetteOpacity: number;
} {
  const wheelLuma =
    grade.lift.y * 0.18 + grade.gamma.y * 0.25 + grade.gain.y * 0.28;
  const exposureMult = Math.pow(2, grade.exposure * 0.45);
  const shadowHighlightShift =
    grade.shadows * 0.0018 + grade.highlights * 0.0015;
  const brightnessPct = Math.max(
    18,
    Math.min(
      260,
      Math.round((1 + wheelLuma + shadowHighlightShift) * exposureMult * 100),
    ),
  );
  const contrastPct = Math.max(
    30,
    Math.min(
      220,
      Math.round(grade.contrast + (grade.highlights - grade.shadows) * 0.12),
    ),
  );
  const satPct = Math.max(0, Math.min(240, Math.round(grade.saturation)));
  const hueDeg = Math.round(
    grade.tint * 0.35 +
      (grade.gamma.b - grade.gamma.r) * 18 +
      (grade.gain.b - grade.gain.r) * 14,
  );
  const sepiaPct = grade.temperature > 0 ? Math.round(grade.temperature * 0.28) : 0;

  const filter = `brightness(${brightnessPct}%) contrast(${contrastPct}%) saturate(${satPct}%) hue-rotate(${hueDeg}deg) sepia(${sepiaPct}%)`;

  // Subtle translucent chromatic wash representing Lift/Gamma/Gain + Temp/Tint balance
  const rPush =
    grade.lift.r * 55 +
    grade.gamma.r * 75 +
    grade.gain.r * 95 +
    Math.max(0, grade.temperature) * 0.85;
  const gPush =
    grade.lift.g * 55 +
    grade.gamma.g * 75 +
    grade.gain.g * 95 -
    grade.tint * 0.7;
  const bPush =
    grade.lift.b * 55 +
    grade.gamma.b * 75 +
    grade.gain.b * 95 +
    Math.max(0, -grade.temperature) * 0.85;

  const mag = Math.min(0.42, (Math.abs(rPush) + Math.abs(gPush) + Math.abs(bPush)) / 420);
  const cr = clampByte(Math.round(128 + rPush));
  const cg = clampByte(Math.round(128 + gPush));
  const cb = clampByte(Math.round(128 + bPush));
  const tintOverlay =
    mag > 0.015 ? `rgba(${cr}, ${cg}, ${cb}, ${mag.toFixed(3)})` : 'transparent';

  return {
    filter,
    tintOverlay,
    vignetteOpacity: Math.max(0, Math.min(0.85, grade.vignette / 110)),
  };
}

/**
 * Applies the clip's Lift / Gamma / Gain, Exposure, Contrast, Saturation,
 * Temperature, and Tint math directly to RGB pixel values (0..1) so live
 * Waveform / RGB Parade / Vectorscope scopes respond accurately in real time!
 */
function gradePixel(
  rIn: number,
  gIn: number,
  bIn: number,
  grade: ClipColorGrade,
): [number, number, number] {
  const exp = Math.pow(2, grade.exposure * 0.55);
  const c = grade.contrast / 100;
  const sat = grade.saturation / 100;
  const temp = grade.temperature / 250;
  const tint = grade.tint / 280;

  const applyChannel = (
    val: number,
    liftC: number,
    gammaC: number,
    gainC: number,
    shift: number,
  ) => {
    let v = val * exp;
    // Lift (shadows), Gain (highlights), Gamma (midtones)
    const liftAmt = (liftC + grade.lift.y) * 0.22 + grade.shadows * 0.0012;
    const gainAmt = 1 + (gainC + grade.gain.y) * 0.45 + grade.highlights * 0.0018;
    const gammaExp = Math.max(0.35, 1 / (1 + (gammaC + grade.gamma.y) * 0.55));
    v = v * gainAmt + liftAmt * (1 - v) + shift;
    v = Math.max(0, Math.min(1, v));
    v = Math.pow(v, gammaExp);
    v = (v - 0.5) * c + 0.5;
    return Math.max(0, Math.min(1, v));
  };

  let r = applyChannel(rIn, grade.lift.r, grade.gamma.r, grade.gain.r, temp + tint * 0.4);
  let g = applyChannel(gIn, grade.lift.g, grade.gamma.g, grade.gain.g, -tint);
  let b = applyChannel(bIn, grade.lift.b, grade.gamma.b, grade.gain.b, -temp + tint * 0.4);

  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  r = Math.max(0, Math.min(1, luma + (r - luma) * sat));
  g = Math.max(0, Math.min(1, luma + (g - luma) * sat));
  b = Math.max(0, Math.min(1, luma + (b - luma) * sat));
  return [r, g, b];
}

const offscreenSampleCanvas =
  typeof document !== 'undefined' ? document.createElement('canvas') : null;

/**
 * Draws real-time DaVinci Resolve-style Waveform, RGB Parade, or Vectorscope
 * onto a target Canvas from the current video/image element (or a synthetic SMPTE
 * test signal when no video clip is loaded so scopes are always inspectable).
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

  // Background & graticule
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
  if (source instanceof HTMLVideoElement && source.readyState >= 2 && source.videoWidth > 0) {
    try {
      sCtx.drawImage(source, 0, 0, sampleW, sampleH);
      hasLiveSource = true;
    } catch {
      hasLiveSource = false;
    }
  } else if (source instanceof HTMLImageElement && source.complete && source.naturalWidth > 0) {
    try {
      sCtx.drawImage(source, 0, 0, sampleW, sampleH);
      hasLiveSource = true;
    } catch {
      hasLiveSource = false;
    }
  }

  if (!hasLiveSource) {
    // Clean color bar reference signal when idle
    const bars = ['#e2e8f0', '#facc15', '#22d3ee', '#4ade80', '#e879f9', '#f87171', '#3b82f6'];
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

  // Draw subtle IRE grid lines for Waveform / Parade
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
    // Channel dividers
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

  // Vectorscope (Cb / Cr chroma distribution)
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) * 0.43;

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
  ctx.stroke();

  // Crosshair & skin-tone indicator line
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - radius * 0.54, cy - radius * 0.84);
  ctx.stroke();

  // Target markers (R, Mg, B, Cy, G, Yl)
  const targets: [string, number, number, string][] = [
    ['R', -0.24, -0.78, '#f87171'],
    ['Mg', 0.56, -0.62, '#e879f9'],
    ['B', 0.78, 0.18, '#60a5fa'],
    ['Cy', 0.24, 0.78, '#22d3ee'],
    ['G', -0.56, 0.62, '#4ade80'],
    ['Yl', -0.78, -0.18, '#facc15'],
  ];
  ctx.font = '700 9px ui-monospace, monospace';
  for (const [label, tx, ty, col] of targets) {
    ctx.fillStyle = col;
    ctx.fillText(label, cx + tx * radius - 5, cy + ty * radius + 3);
  }

  for (let i = 0; i < pixels.length; i += 8) {
    const [r, g, b] = gradePixel(
      pixels[i] / 255,
      pixels[i + 1] / 255,
      pixels[i + 2] / 255,
      grade,
    );
    const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
    const px = cx + cb * 1.9 * radius;
    const py = cy - cr * 1.9 * radius;
    ctx.fillStyle = `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, 0.42)`;
    ctx.fillRect(px, py, 1.8, 1.8);
  }
}
