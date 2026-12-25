/**
 * Pure client-side Device Mockup Renderer (HTML Canvas 2D)
 * Renders Phone, Laptop/Desktop, Tablet, Poster Frame, and Social Feed Card
 * mockups with customizable background gradient, padding, and shadow.
 * Zero server GPU, 100% COOP/COEP-safe.
 */

export type MockupFrameId =
  | 'phone'
  | 'laptop'
  | 'tablet'
  | 'poster'
  | 'social-card';

export interface MockupBackgroundPreset {
  id: string;
  label: string;
  colorA: string;
  colorB: string;
  angle: number;
  transparent?: boolean;
}

export const MOCKUP_BG_PRESETS: MockupBackgroundPreset[] = [
  { id: 'cobalt', label: 'Cobalt Mist', colorA: '#dbeafe', colorB: '#c7d2fe', angle: 135 },
  { id: 'midnight', label: 'Midnight Navy', colorA: '#0f172a', colorB: '#1e3a8a', angle: 140 },
  { id: 'sunset', label: 'Warm Sunset', colorA: '#fde68a', colorB: '#fca5a5', angle: 130 },
  { id: 'emerald', label: 'Studio Mint', colorA: '#d1fae5', colorB: '#bae6fd', angle: 145 },
  { id: 'slate', label: 'Graphite', colorA: '#1e293b', colorB: '#090d16', angle: 160 },
  { id: 'clean', label: 'Paper White', colorA: '#f8fafc', colorB: '#e2e8f0', angle: 180 },
  { id: 'transparent', label: 'Transparent', colorA: '#ffffff', colorB: '#ffffff', angle: 0, transparent: true },
];

export interface MockupRenderOptions {
  frame: MockupFrameId;
  bgPresetId: string;
  paddingPct: number; // 4 .. 24
  shadowPct: number; // 0 .. 100
  captionHandle?: string;
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const sw = source instanceof HTMLCanvasElement ? source.width : source.naturalWidth || source.width;
  const sh = source instanceof HTMLCanvasElement ? source.height : source.naturalHeight || source.height;
  if (sw <= 0 || sh <= 0) return;
  const scale = Math.max(dw / sw, dh / sh);
  const rw = sw * scale;
  const rh = sh * scale;
  ctx.drawImage(source, dx + (dw - rw) / 2, dy + (dh - rh) / 2, rw, rh);
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  preset: MockupBackgroundPreset,
) {
  if (preset.transparent) return;
  const rad = ((preset.angle - 90) * Math.PI) / 180;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.hypot(w, h) / 2;
  const grad = ctx.createLinearGradient(
    cx - Math.cos(rad) * r,
    cy - Math.sin(rad) * r,
    cx + Math.cos(rad) * r,
    cy + Math.sin(rad) * r,
  );
  grad.addColorStop(0, preset.colorA);
  grad.addColorStop(1, preset.colorB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function applyShadow(ctx: CanvasRenderingContext2D, shadowPct: number, scale: number) {
  const alpha = Math.max(0, Math.min(1, shadowPct / 100)) * 0.42;
  if (alpha <= 0.01) {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    return;
  }
  ctx.shadowColor = `rgba(15, 23, 42, ${alpha.toFixed(2)})`;
  ctx.shadowBlur = Math.round(48 * scale * (shadowPct / 100));
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.round(22 * scale * (shadowPct / 100));
}

export function renderMockupToCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  options: MockupRenderOptions,
  outputWidth = 1400,
  outputHeight = 1050,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const preset =
    MOCKUP_BG_PRESETS.find((p) => p.id === options.bgPresetId) ?? MOCKUP_BG_PRESETS[0];
  drawBackground(ctx, outputWidth, outputHeight, preset);

  const padX = outputWidth * (Math.max(4, Math.min(24, options.paddingPct)) / 100);
  const padY = outputHeight * (Math.max(4, Math.min(24, options.paddingPct)) / 100);
  const availW = outputWidth - padX * 2;
  const availH = outputHeight - padY * 2;
  const scale = outputWidth / 1400;

  ctx.save();

  if (options.frame === 'phone') {
    const aspect = 9 / 18.6;
    const h = Math.min(availH, availW / aspect);
    const w = h * aspect;
    const x = (outputWidth - w) / 2;
    const y = (outputHeight - h) / 2;
    const radius = w * 0.14;
    const bezel = Math.max(10 * scale, w * 0.042);

    // Outer titanium chassis with drop shadow
    ctx.save();
    applyShadow(ctx, options.shadowPct, scale);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
    ctx.restore();

    // Subtle metallic rim
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.beginPath();
    ctx.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, radius);
    ctx.stroke();

    // Screen area
    const sx = x + bezel;
    const sy = y + bezel;
    const sw = w - bezel * 2;
    const sh = h - bezel * 2;
    const sRad = Math.max(8, radius - bezel * 0.72);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, sRad);
    ctx.clip();
    drawImageCover(ctx, source, sx, sy, sw, sh);
    ctx.restore();

    // Dynamic Island pill
    const pillW = sw * 0.31;
    const pillH = Math.max(12 * scale, sw * 0.068);
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.roundRect(sx + (sw - pillW) / 2, sy + pillH * 0.52, pillW, pillH, pillH / 2);
    ctx.fill();
  } else if (options.frame === 'laptop') {
    const lidW = Math.min(availW * 0.86, availH * 1.48);
    const lidH = lidW * 0.64;
    const baseW = lidW * 1.15;
    const baseH = Math.max(18 * scale, lidH * 0.058);
    const totalH = lidH + baseH;
    const lx = (outputWidth - lidW) / 2;
    const ly = (outputHeight - totalH) / 2;
    const bezel = Math.max(12 * scale, lidW * 0.022);
    const r = Math.max(14 * scale, lidW * 0.024);

    // Lid chassis + shadow
    ctx.save();
    applyShadow(ctx, options.shadowPct, scale);
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(lx, ly, lidW, lidH, [r, r, 4 * scale, 4 * scale]);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.beginPath();
    ctx.roundRect(lx + 1, ly + 1, lidW - 2, lidH - 2, [r, r, 4 * scale, 4 * scale]);
    ctx.stroke();

    // Screen content
    const sx = lx + bezel;
    const sy = ly + bezel * 1.25;
    const sw = lidW - bezel * 2;
    const sh = lidH - bezel * 2.25;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, 6 * scale);
    ctx.clip();
    drawImageCover(ctx, source, sx, sy, sw, sh);
    ctx.restore();

    // Camera dot
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(lx + lidW / 2, ly + bezel * 0.62, Math.max(2.5, 3.2 * scale), 0, Math.PI * 2);
    ctx.fill();

    // Aluminum base deck
    const bx = (outputWidth - baseW) / 2;
    const by = ly + lidH - 1;
    const deckGrad = ctx.createLinearGradient(bx, by, bx + baseW, by);
    deckGrad.addColorStop(0, '#94a3b8');
    deckGrad.addColorStop(0.12, '#e2e8f0');
    deckGrad.addColorStop(0.5, '#cbd5e1');
    deckGrad.addColorStop(0.88, '#e2e8f0');
    deckGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = deckGrad;
    ctx.beginPath();
    ctx.roundRect(bx, by, baseW, baseH, [2, 2, baseH * 0.65, baseH * 0.65]);
    ctx.fill();

    // Thumb notch
    const notchW = baseW * 0.14;
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.roundRect(bx + (baseW - notchW) / 2, by, notchW, baseH * 0.34, [0, 0, 6 * scale, 6 * scale]);
    ctx.fill();
  } else if (options.frame === 'tablet') {
    const aspect = 4 / 3;
    const w = Math.min(availW, availH * aspect);
    const h = w / aspect;
    const x = (outputWidth - w) / 2;
    const y = (outputHeight - h) / 2;
    const radius = Math.max(20 * scale, w * 0.042);
    const bezel = Math.max(16 * scale, w * 0.036);

    ctx.save();
    applyShadow(ctx, options.shadowPct, scale);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(2, 2.5 * scale);
    ctx.beginPath();
    ctx.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, radius);
    ctx.stroke();

    const sx = x + bezel;
    const sy = y + bezel;
    const sw = w - bezel * 2;
    const sh = h - bezel * 2;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, Math.max(8, radius * 0.45));
    ctx.clip();
    drawImageCover(ctx, source, sx, sy, sw, sh);
    ctx.restore();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(x + w / 2, y + bezel / 2, Math.max(3, 3.5 * scale), 0, Math.PI * 2);
    ctx.fill();
  } else if (options.frame === 'poster') {
    const aspect = 3 / 4;
    const h = Math.min(availH, availW / aspect);
    const w = h * aspect;
    const x = (outputWidth - w) / 2;
    const y = (outputHeight - h) / 2;
    const border = Math.max(16 * scale, w * 0.045);
    const mat = Math.max(24 * scale, w * 0.07);

    // Gallery frame + wall shadow
    ctx.save();
    applyShadow(ctx, options.shadowPct, scale);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // Inner bevel & white museum passe-partout mat
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x + border, y + border, w - border * 2, h - border * 2);

    const ax = x + border + mat;
    const ay = y + border + mat;
    const aw = w - (border + mat) * 2;
    const ah = h - (border + mat) * 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ax, ay, aw, ah);
    ctx.clip();
    drawImageCover(ctx, source, ax, ay, aw, ah);
    ctx.restore();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.strokeRect(ax, ay, aw, ah);
  } else {
    // 'social-card': sleek modern creator feed card
    const aspect = 0.78;
    const h = Math.min(availH, availW / aspect);
    const w = h * aspect;
    const x = (outputWidth - w) / 2;
    const y = (outputHeight - h) / 2;
    const r = Math.max(18 * scale, w * 0.042);
    const headerH = h * 0.12;
    const footerH = h * 0.14;

    ctx.save();
    applyShadow(ctx, options.shadowPct, scale);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.restore();

    // Card header (avatar + handle)
    const avR = headerH * 0.3;
    const avX = x + headerH * 0.56;
    const avY = y + headerH * 0.5;
    const avGrad = ctx.createLinearGradient(avX - avR, avY - avR, avX + avR, avY + avR);
    avGrad.addColorStop(0, '#2563eb');
    avGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = avGrad;
    ctx.beginPath();
    ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${Math.round(18 * scale)}px "Inter", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(options.captionHandle?.trim() || 'gleedwave.studio', avX + avR + 14 * scale, avY - 6 * scale);
    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${Math.round(13 * scale)}px "Inter", sans-serif`;
    ctx.fillText('Featured · Just now', avX + avR + 14 * scale, avY + 13 * scale);

    // Media window
    const mx = x;
    const my = y + headerH;
    const mw = w;
    const mh = h - headerH - footerH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, my, mw, mh);
    ctx.clip();
    drawImageCover(ctx, source, mx, my, mw, mh);
    ctx.restore();

    // Footer interaction dots & caption bar
    const fy = my + mh + footerH * 0.36;
    const fx = x + 22 * scale;
    ['#ef4444', '#0f172a', '#2563eb'].forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(fx + idx * 24 * scale, fy, 7 * scale, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#334155';
    ctx.font = `600 ${Math.round(14 * scale)}px "Inter", sans-serif`;
    ctx.fillText('Created in Gleedwave Studio', fx, fy + 26 * scale);
  }

  ctx.restore();
  return canvas;
}
