/**
 * Live Canvas 2D miniature thumbnail generators for Video Effects and Transitions.
 * Captures the current active video/image frame (or scenic fallback) and applies
 * real per-effect / per-transition pixel & compositing passes so every thumbnail
 * is non-blank, live, and visually distinct.
 */
import type { TransitionKind, VideoEffectId } from './types';

const W = 128;
const H = 72;

let cachedScenic: HTMLCanvasElement | null = null;

function getScenicFallback(): HTMLCanvasElement {
  if (cachedScenic) return cachedScenic;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, 44);
    sky.addColorStop(0, '#1e3a8a');
    sky.addColorStop(0.55, '#f97316');
    sky.addColorStop(1, '#fde68a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 44);

    const sun = ctx.createRadialGradient(84, 32, 2, 84, 32, 24);
    sun.addColorStop(0, '#fffbeb');
    sun.addColorStop(0.5, 'rgba(251, 146, 60, 0.72)');
    sun.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(50, 6, 68, 46);

    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.lineTo(28, 22);
    ctx.lineTo(56, 38);
    ctx.lineTo(94, 24);
    ctx.lineTo(W, 40);
    ctx.lineTo(W, 44);
    ctx.closePath();
    ctx.fill();

    const sea = ctx.createLinearGradient(0, 44, 0, H);
    sea.addColorStop(0, '#0d9488');
    sea.addColorStop(1, '#0f172a');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 44, W, 28);

    ctx.fillStyle = '#f5cfa8';
    ctx.beginPath();
    ctx.arc(58, 48, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  cachedScenic = c;
  return c;
}

function isNonBlack(ctx: CanvasRenderingContext2D): boolean {
  const data = ctx.getImageData(0, 0, W, H).data;
  for (let i = 0; i < data.length; i += 64) {
    if (data[i] >= 12 || data[i + 1] >= 12 || data[i + 2] >= 12) return true;
  }
  return false;
}

/** Captures a 128×72 live frame canvas from video/image/poster, falling back to scenic canvas. */
export function captureBaseFrameCanvas(
  videoEl?: HTMLVideoElement | null,
  imageEl?: HTMLImageElement | null,
  fallbackImg?: HTMLImageElement | null,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return getScenicFallback();

  const tryDraw = (src: HTMLVideoElement | HTMLImageElement | null | undefined): boolean => {
    if (!src) return false;
    try {
      if (src instanceof HTMLVideoElement && src.readyState >= 2 && src.videoWidth > 0) {
        ctx.drawImage(src, 0, 0, W, H);
        return isNonBlack(ctx);
      }
      if (src instanceof HTMLImageElement && src.complete && src.naturalWidth > 0) {
        ctx.drawImage(src, 0, 0, W, H);
        return isNonBlack(ctx);
      }
    } catch {
      return false;
    }
    return false;
  };

  if (tryDraw(videoEl)) return c;
  if (tryDraw(imageEl)) return c;
  if (tryDraw(fallbackImg)) return c;
  ctx.drawImage(getScenicFallback(), 0, 0, W, H);
  return c;
}

/** Creates a secondary contrasting clip B canvas for transition previews. */
function makeClipBCanvas(base: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return base;
  ctx.filter = 'hue-rotate(140deg) saturate(135%) brightness(106%)';
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(base, 0, 0, W, H);
  ctx.restore();
  return c;
}

/** Renders a visually distinct live miniature preview for a VideoEffectId. */
export function renderEffectThumbDataUrl(
  baseCanvas: HTMLCanvasElement,
  effectId: VideoEffectId,
): string {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';

  switch (effectId) {
    case 'gaussian-blur': {
      ctx.filter = 'blur(3.5px)';
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      break;
    }
    case 'directional-blur': {
      ctx.globalAlpha = 0.25;
      for (let dx = -6; dx <= 6; dx += 2) {
        ctx.drawImage(baseCanvas, dx, 0, W, H);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'radial-zoom-blur': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.globalAlpha = 0.22;
      for (let s = 1.05; s <= 1.24; s += 0.06) {
        const nw = W * s;
        const nh = H * s;
        ctx.drawImage(baseCanvas, (W - nw) / 2, (H - nh) / 2, nw, nh);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'glow-halation': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = 'blur(5px) brightness(135%)';
      ctx.globalAlpha = 0.72;
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'glitch': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      // Horizontal slice offsets + RGB flash bands
      ctx.drawImage(baseCanvas, 0, 14, W, 12, 9, 14, W, 12);
      ctx.drawImage(baseCanvas, 0, 38, W, 10, -10, 38, W, 10);
      ctx.drawImage(baseCanvas, 0, 56, W, 8, 7, 56, W, 8);
      ctx.fillStyle = 'rgba(0, 255, 255, 0.28)';
      ctx.fillRect(0, 14, W, 4);
      ctx.fillStyle = 'rgba(255, 0, 128, 0.32)';
      ctx.fillRect(0, 42, W, 4);
      break;
    }
    case 'vhs-scanlines': {
      ctx.filter = 'contrast(118%) saturate(85%) sepia(14%)';
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.filter = 'none';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      for (let y = 0; y < H; y += 3) {
        ctx.fillRect(0, y, W, 1);
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(0, 50, W, 3);
      break;
    }
    case 'film-grain': {
      ctx.filter = 'contrast(108%) saturate(92%)';
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.filter = 'none';
      const img = ctx.getImageData(0, 0, W, H);
      const d = img.data;
      let seed = 1337;
      for (let i = 0; i < d.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const n = ((seed % 64) - 32) * 1.1;
        d[i] = Math.max(0, Math.min(255, d[i] + n));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
      }
      ctx.putImageData(img, 0, 0);
      break;
    }
    case 'chromatic-aberration': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      const src = ctx.getImageData(0, 0, W, H);
      const out = ctx.createImageData(W, H);
      const sd = src.data;
      const od = out.data;
      const shift = 4;
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          const i = (y * W + x) * 4;
          const rx = Math.min(W - 1, x + shift);
          const bx = Math.max(0, x - shift);
          od[i] = sd[(y * W + rx) * 4];
          od[i + 1] = sd[i + 1];
          od[i + 2] = sd[(y * W + bx) * 4 + 2];
          od[i + 3] = 255;
        }
      }
      ctx.putImageData(out, 0, 0);
      break;
    }
    case 'split-rgb': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      const src = ctx.getImageData(0, 0, W, H);
      const out = ctx.createImageData(W, H);
      const sd = src.data;
      const od = out.data;
      const shift = 7;
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          const i = (y * W + x) * 4;
          const rx = Math.min(W - 1, x + shift);
          const bx = Math.max(0, x - shift);
          const gy = Math.min(H - 1, y + 3);
          od[i] = sd[(y * W + rx) * 4];
          od[i + 1] = sd[(gy * W + x) * 4 + 1];
          od[i + 2] = sd[(y * W + bx) * 4 + 2];
          od[i + 3] = 255;
        }
      }
      ctx.putImageData(out, 0, 0);
      break;
    }
    case 'vignette': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      const grad = ctx.createRadialGradient(W / 2, H / 2, W * 0.14, W / 2, H / 2, W * 0.62);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case 'camera-shake': {
      ctx.save();
      ctx.translate(W / 2 + 4, H / 2 - 2);
      ctx.rotate(0.06);
      ctx.scale(1.12, 1.12);
      ctx.drawImage(baseCanvas, -W / 2, -H / 2, W, H);
      ctx.globalAlpha = 0.35;
      ctx.drawImage(baseCanvas, -W / 2 - 6, -H / 2 + 3, W, H);
      ctx.restore();
      break;
    }
    case 'zoom-pulse': {
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(1.26, 1.26);
      ctx.drawImage(baseCanvas, -W / 2, -H / 2, W, H);
      ctx.restore();
      ctx.strokeStyle = 'rgba(124, 92, 255, 0.72)';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 8, W - 20, H - 16);
      break;
    }
    case 'halftone': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, W, H);
      const step = 6;
      for (let y = 3; y < H; y += step) {
        for (let x = 3; x < W; x += step) {
          const i = (y * W + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const rad = Math.max(0.8, lum * (step * 0.48));
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'pixelate-mosaic': {
      const tiny = document.createElement('canvas');
      tiny.width = 20;
      tiny.height = 12;
      const tctx = tiny.getContext('2d');
      if (tctx) {
        tctx.drawImage(baseCanvas, 0, 0, 20, 12);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tiny, 0, 0, 20, 12, 0, 0, W, H);
      }
      break;
    }
    case 'old-movie': {
      ctx.filter = 'sepia(88%) contrast(116%) brightness(92%)';
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.filter = 'none';
      // Vertical scratches + dust + heavy vignette
      ctx.strokeStyle = 'rgba(255, 245, 220, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(34, 0);
      ctx.lineTo(36, H);
      ctx.moveTo(96, 0);
      ctx.lineTo(95, H);
      ctx.stroke();
      const g = ctx.createRadialGradient(W / 2, H / 2, W * 0.18, W / 2, H / 2, W * 0.65);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(18, 12, 6, 0.78)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case 'sharpen': {
      ctx.filter = 'contrast(138%) saturate(118%)';
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      break;
    }
    case 'ken-burns': {
      ctx.drawImage(baseCanvas, -12, -7, W + 24, H + 14);
      break;
    }
    case 'mirror-flip': {
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'letterbox-239': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, 12);
      ctx.fillRect(0, H - 12, W, 12);
      break;
    }
    case 'drop-shadow': {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, W, H);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      ctx.drawImage(baseCanvas, 12, 8, W - 24, H - 18);
      break;
    }
    default: {
      ctx.filter = 'contrast(114%) saturate(118%)';
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      break;
    }
  }

  try {
    return c.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}

/** Renders a visually distinct live miniature preview for a TransitionKind using the active frame. */
export function renderTransitionThumbDataUrl(
  baseCanvas: HTMLCanvasElement,
  kind: TransitionKind,
): string {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const clipB = makeClipBCanvas(baseCanvas);

  switch (kind) {
    case 'cross-dissolve': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(clipB, 0, 0, W, H);
      ctx.globalAlpha = 1;
      break;
    }
    case 'dip-to-black': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.08)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.92)');
      g.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case 'dip-to-white': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, 'rgba(255,255,255,0.06)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.92)');
      g.addColorStop(1, 'rgba(255,255,255,0.1)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case 'slide-left': {
      ctx.drawImage(baseCanvas, -W * 0.42, 0, W, H);
      ctx.drawImage(clipB, W * 0.58, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(Math.round(W * 0.58) - 1, 0, 2, H);
      break;
    }
    case 'slide-right': {
      ctx.drawImage(clipB, -W * 0.58, 0, W, H);
      ctx.drawImage(baseCanvas, W * 0.42, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(Math.round(W * 0.42) - 1, 0, 2, H);
      break;
    }
    case 'wipe': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(W * 0.56, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, H);
      ctx.lineTo(W * 0.44, H);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(clipB, 0, 0, W, H);
      ctx.restore();
      ctx.strokeStyle = '#7c5cff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W * 0.56, 0);
      ctx.lineTo(W * 0.44, H);
      ctx.stroke();
      break;
    }
    case 'zoom-in': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = 0.88;
      ctx.drawImage(clipB, W * 0.16, H * 0.16, W * 0.68, H * 0.68);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(W * 0.16, H * 0.16, W * 0.68, H * 0.68);
      ctx.restore();
      break;
    }
    case 'zoom-out': {
      ctx.drawImage(clipB, 0, 0, W, H);
      ctx.save();
      ctx.drawImage(baseCanvas, W * 0.18, H * 0.18, W * 0.64, H * 0.64);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(W * 0.18, H * 0.18, W * 0.64, H * 0.64);
      ctx.restore();
      break;
    }
    case 'whip-pan': {
      ctx.globalAlpha = 0.24;
      for (let dx = -12; dx <= 12; dx += 3) {
        ctx.drawImage(dx < 0 ? baseCanvas : clipB, dx * 1.4, 0, W, H);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'glitch': {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.drawImage(clipB, 0, 12, W, 18, 12, 12, W, 18);
      ctx.drawImage(clipB, 0, 42, W, 16, -10, 42, W, 16);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.fillRect(0, 12, W, 3);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
      ctx.fillRect(0, 42, W, 3);
      break;
    }
    case 'blur-dissolve': {
      ctx.filter = 'blur(4px)';
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(clipB, 0, 0, W, H);
      ctx.globalAlpha = 1;
      ctx.filter = 'none';
      break;
    }
    default: {
      ctx.drawImage(baseCanvas, 0, 0, W, H);
      break;
    }
  }

  try {
    return c.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}
