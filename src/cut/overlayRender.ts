import { fmtMonitorTime, type OverlayClip } from './types';

/** Reference width (px) the overlay badge sizes below are authored against. */
const REF_W = 720;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
export function loadOverlayImage(url: string): Promise<HTMLImageElement | null> {
  let p = imageCache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return p;
}

/**
 * Draws an O1 / overlay-lane graphic element (REC dot, CTA pills, badges,
 * logo, cinema bars) onto `ctx` for export compositing. Mirrors the live
 * preview's `.vn-ov-*` styling.
 */
export function drawOverlayClip(
  ctx: CanvasRenderingContext2D,
  clip: OverlayClip,
  opts: { width: number; height: number; time: number; image?: HTMLImageElement | null },
): void {
  const { width: W, height: H } = opts;
  const k = W / REF_W;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, clip.opacity));

  if (clip.kind === 'cinema-bars') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H * 0.11);
    ctx.fillRect(0, H * 0.89, W, H * 0.11);
    ctx.restore();
    return;
  }

  const font = (px: number, weight = 800) =>
    `${weight} ${px * k * clip.scale}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Myanmar", sans-serif`;
  const cx = (clip.posX / 100) * W;
  const cy = (clip.posY / 100) * H;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const pill = (
    label: string,
    px: number,
    fill: string,
    color: string,
    border?: string,
    lead = 0,
  ): { w: number; h: number; x: number; y: number; padX: number } => {
    ctx.font = font(px);
    const s = k * clip.scale;
    const padX = 10 * s;
    const h = px * s + 8 * s;
    const w = ctx.measureText(label).width + padX * 2 + lead;
    const x = cx - w / 2;
    const y = cy - h / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 14 * s;
    ctx.shadowOffsetY = 4 * s;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
    if (border) {
      rr(ctx, x, y, w, h, h / 2);
      ctx.lineWidth = 1.5 * s;
      ctx.strokeStyle = border;
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.fillText(label, x + padX + lead, cy + 0.5 * s);
    return { w, h, x, y, padX };
  };

  const s = k * clip.scale;
  if (clip.kind === 'rec-dot') {
    const label = `REC · ${fmtMonitorTime(opts.time)}`;
    const p = pill(label, 11, 'rgba(2, 6, 23, 0.78)', '#f8fafc', undefined, 14 * s);
    ctx.fillStyle = clip.accentColor;
    ctx.beginPath();
    ctx.arc(p.x + p.padX + 4 * s, cy, 4 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (clip.kind === 'subscribe-pill') {
    pill(`🔔 ${clip.label}`, 12, clip.accentColor, '#0f172a');
  } else if (clip.kind === 'sparkle-badge') {
    pill(`✦ ${clip.label}`, 11, 'rgba(15, 23, 42, 0.84)', '#f8fafc', clip.accentColor);
  } else if (clip.kind === 'arrow-tag') {
    pill(`↗ ${clip.label}`, 12, clip.accentColor, '#0f172a');
  } else if (clip.kind === 'brand-logo') {
    if (opts.image) {
      const maxH = 30 * s;
      const maxW = 136 * s;
      const r = Math.min(maxW / opts.image.width, maxH / opts.image.height);
      const w = opts.image.width * r;
      const h = opts.image.height * r;
      const pad = 8 * s;
      rr(ctx, cx - w / 2 - pad, cy - h / 2 - pad * 0.6, w + pad * 2, h + pad * 1.2, 9 * s);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fill();
      ctx.drawImage(opts.image, cx - w / 2, cy - h / 2, w, h);
    } else {
      pill(clip.label, 11, 'rgba(15, 23, 42, 0.84)', '#f8fafc', clip.accentColor);
    }
  }
  ctx.restore();
}
