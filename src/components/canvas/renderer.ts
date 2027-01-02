import {
  applyImageClipMaskToCanvas,
  buildShapeFillDef,
  buildShapeInnerSvg,
  isHexDark,
} from './shapeSvg';
import type { CanvasLayer, CanvasPageData, ExportFormat, ExportSettings } from './types';
import { preloadFontsForCanvasLayers } from '../../utils/fontLibrary';
import { resolveEffectiveTextDirection } from '../../lib/multilingualFonts';
import {
  buildCircularSealBadgeSvg,
  buildInterlockingMonogramSvg,
  getCachedLogoMarkSvg,
  hydratePageLogoMarks,
  renderEditableLetterMarkSvg,
} from '../../utils/logoMarksLibrary';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  letterSpacing: number,
): string[] {
  const measure = (s: string) =>
    ctx.measureText(s).width + Math.max(0, s.length - 1) * letterSpacing;

  const out: string[] = [];
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    if (!para) {
      out.push('');
      continue;
    }
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && measure(candidate) > maxWidth) {
        out.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing: number,
  strokeOnly = false,
) {
  if (!letterSpacing || Math.abs(letterSpacing) < 0.05) {
    if (strokeOnly) ctx.strokeText(text, x, y);
    else ctx.fillText(text, x, y);
    return;
  }
  let cursor = x;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (strokeOnly) ctx.strokeText(ch, cursor, y);
    else ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + letterSpacing;
  }
}

function drawTextureOnCanvas(
  ctx: CanvasRenderingContext2D,
  page: CanvasPageData,
) {
  const { background: bg, width: w, height: h } = page;
  if (bg.texture === 'none' || bg.mode === 'transparent') return;

  const isDark = isHexDark(bg.colorA);
  const ink = isDark ? 'rgba(255,255,255,0.65)' : 'rgba(15,23,42,0.55)';
  const op = Math.max(0.04, Math.min(0.6, bg.textureOpacity));

  ctx.save();
  if (bg.texture === 'dots') {
    ctx.globalAlpha = op;
    ctx.fillStyle = ink;
    for (let y = 12; y < h; y += 24) {
      for (let x = 12; x < w; x += 24) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (bg.texture === 'grid') {
    ctx.globalAlpha = op * 0.7;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 36) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += 36) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  } else if (bg.texture === 'diagonal') {
    ctx.globalAlpha = op * 0.65;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let d = -h; d < w + h; d += 18) {
      ctx.moveTo(d, 0);
      ctx.lineTo(d + h, h);
    }
    ctx.stroke();
  } else if (bg.texture === 'paper') {
    ctx.globalAlpha = op * 0.4;
    ctx.fillStyle = ink;
    for (let y = 7; y < h; y += 14) {
      for (let x = 7; x < w; x += 14) {
        const jitter = ((x * 31 + y * 17) % 5) - 2;
        ctx.fillRect(x + jitter, y, 1.2, 1.2);
      }
    }
  } else if (bg.texture === 'mesh') {
    ctx.globalAlpha = Math.min(0.9, op * 2.5);
    const g1 = ctx.createRadialGradient(
      w * 0.12,
      h * 0.14,
      0,
      w * 0.12,
      h * 0.14,
      Math.max(w, h) * 0.46,
    );
    g1.addColorStop(0, 'rgba(37, 99, 235, 0.36)');
    g1.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(
      w * 0.86,
      h * 0.82,
      0,
      w * 0.86,
      h * 0.82,
      Math.max(w, h) * 0.46,
    );
    g2.addColorStop(0, 'rgba(14, 165, 233, 0.32)');
    g2.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

async function renderShapeToCanvas(
  ctx: CanvasRenderingContext2D,
  layer: CanvasLayer,
  renderScale = 1,
  transparentCutout = false,
) {
  const gradId = `exp-shg-${layer.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { def, fillRef } = buildShapeFillDef(layer, gradId);
  const resolvedCustomSvg = layer.editableLetterMark
    ? renderEditableLetterMarkSvg(layer.editableLetterMark, layer.id)
    : layer.interlockingMonogram
      ? buildInterlockingMonogramSvg(layer.interlockingMonogram, layer.id, transparentCutout)
      : layer.circularBadge
        ? buildCircularSealBadgeSvg(layer.circularBadge, layer.id)
        : layer.customSvg ??
          (layer.logoMarkUrl ? getCachedLogoMarkSvg(layer.logoMarkUrl) ?? undefined : undefined);
  const inner = buildShapeInnerSvg(
    layer.shapeType ?? 'rect',
    layer.w,
    layer.h,
    fillRef,
    layer.stroke ?? 'transparent',
    layer.strokeWidth ?? 0,
    layer.radius ?? 0,
    layer.pathData,
    resolvedCustomSvg,
  );
  const pixelScale = Math.max(1, renderScale);
  const svgW = Math.max(1, Math.round(layer.w * pixelScale));
  const svgH = Math.max(1, Math.round(layer.h * pixelScale));
  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${layer.w} ${layer.h}">${def ? `<defs>${def}</defs>` : ''}${inner}</svg>`;
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;
  const img = await loadImage(dataUrl);
  if (img) {
    ctx.save();
    if (layer.layerBlur && layer.layerBlur > 0) {
      ctx.filter = `blur(${layer.layerBlur}px)`;
    }
    if (layer.flipH || layer.flipV) {
      ctx.translate(layer.flipH ? layer.w : 0, layer.flipV ? layer.h : 0);
      ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
    }
    ctx.drawImage(img, 0, 0, layer.w, layer.h);
    ctx.restore();
  }
}

async function renderImageToCanvas(
  ctx: CanvasRenderingContext2D,
  layer: CanvasLayer,
) {
  if (!layer.src) return;
  const img = await loadImage(layer.src);
  if (!img) return;

  const featherPct =
    typeof layer.featherBottom === 'number' && layer.featherBottom > 0
      ? Math.min(60, Math.max(0, layer.featherBottom))
      : 0;
  const hasClipMask = Boolean(layer.clipMask && layer.clipMask !== 'none');
  const needsOffscreen = featherPct > 0 || (hasClipMask && Boolean(layer.shadow?.enabled));

  let targetCtx = ctx;
  let offscreen: HTMLCanvasElement | null = null;
  if (needsOffscreen && typeof document !== 'undefined') {
    offscreen = document.createElement('canvas');
    offscreen.width = Math.max(1, Math.round(layer.w));
    offscreen.height = Math.max(1, Math.round(layer.h));
    const octx = offscreen.getContext('2d');
    if (octx) targetCtx = octx;
  }

  const rad = Math.min(layer.radius ?? 0, layer.w / 2, layer.h / 2);
  targetCtx.save();
  if (hasClipMask) {
    applyImageClipMaskToCanvas(targetCtx, layer.clipMask, layer.w, layer.h);
  } else if (rad > 0) {
    targetCtx.beginPath();
    targetCtx.roundRect(0, 0, layer.w, layer.h, rad);
    targetCtx.clip();
  }

  const f = layer.filters ?? { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
  const filterParts = [
    f.brightness !== 100 ? `brightness(${f.brightness}%)` : '',
    f.contrast !== 100 ? `contrast(${f.contrast}%)` : '',
    f.saturation !== 100 ? `saturate(${f.saturation}%)` : '',
    f.blur > 0 ? `blur(${f.blur}px)` : '',
  ].filter(Boolean);
  if (filterParts.length > 0) {
    targetCtx.filter = filterParts.join(' ');
  }

  if (layer.flipH || layer.flipV) {
    targetCtx.translate(layer.flipH ? layer.w : 0, layer.flipV ? layer.h : 0);
    targetCtx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
  }

  const iw = img.naturalWidth || layer.w;
  const ih = img.naturalHeight || layer.h;
  const fit = layer.fit ?? 'cover';
  const cr = layer.cropRect;
  const hasCrop = Boolean(
    cr && cr.w > 0.01 && cr.h > 0.01 && (cr.w < 0.999 || cr.h < 0.999 || cr.x > 0.001 || cr.y > 0.001),
  );

  if (hasCrop && cr) {
    const sx = cr.x * iw;
    const sy = cr.y * ih;
    const sw = cr.w * iw;
    const sh = cr.h * ih;
    const scaleRatio = Math.max(layer.w / sw, layer.h / sh);
    const dw = sw * scaleRatio;
    const dh = sh * scaleRatio;
    const dx = (layer.w - dw) / 2;
    const dy = (layer.h - dh) / 2;
    targetCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  } else if (fit === 'fill') {
    targetCtx.drawImage(img, 0, 0, layer.w, layer.h);
  } else {
    const scaleRatio =
      fit === 'contain'
        ? Math.min(layer.w / iw, layer.h / ih)
        : Math.max(layer.w / iw, layer.h / ih);
    const dw = iw * scaleRatio;
    const dh = ih * scaleRatio;
    const dx = (layer.w - dw) / 2;
    const dy = (layer.h - dh) / 2;
    targetCtx.drawImage(img, dx, dy, dw, dh);
  }
  targetCtx.restore();

  // Subtle film/paper grain overlay if enabled
  if (typeof layer.grainOpacity === 'number' && layer.grainOpacity > 0) {
    targetCtx.save();
    if (hasClipMask) {
      applyImageClipMaskToCanvas(targetCtx, layer.clipMask, layer.w, layer.h);
    }
    targetCtx.globalAlpha = Math.min(0.35, layer.grainOpacity * 0.65);
    const step = 6;
    for (let gy = 0; gy < layer.h; gy += step) {
      for (let gx = 0; gx < layer.w; gx += step) {
        const n = ((gx * 73856093) ^ (gy * 19349663)) & 255;
        targetCtx.fillStyle = n > 127 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.22)';
        targetCtx.fillRect(gx, gy, step, step);
      }
    }
    targetCtx.restore();
  }

  // Apply bottom alpha feather mask on offscreen buffer
  if (offscreen && targetCtx !== ctx) {
    if (featherPct > 0) {
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'destination-in';
      const grad = targetCtx.createLinearGradient(0, 0, 0, layer.h);
      const stopStart = Math.max(0, 1 - featherPct / 100);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(stopStart, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      targetCtx.fillStyle = grad;
      targetCtx.fillRect(0, 0, layer.w, layer.h);
      targetCtx.restore();
    }

    ctx.save();
    if (layer.shadow?.enabled) {
      ctx.shadowColor = layer.shadow.color;
      ctx.shadowBlur = layer.shadow.blur;
      ctx.shadowOffsetX = layer.shadow.offsetX;
      ctx.shadowOffsetY = layer.shadow.offsetY;
    }
    ctx.drawImage(offscreen, 0, 0, layer.w, layer.h);
    ctx.restore();
  }
}

async function loadVideoFrameElement(layer: CanvasLayer): Promise<HTMLVideoElement | null> {
  if (typeof document !== 'undefined') {
    const live = document.querySelector<HTMLVideoElement>(
      `video[data-layer-video-id="${layer.id}"]`,
    );
    if (live && live.readyState >= 2 && live.videoWidth > 0) {
      return live;
    }
  }
  if (!layer.src) return null;
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    const done = (res: HTMLVideoElement | null) => {
      window.clearTimeout(timer);
      vid.onloadeddata = null;
      vid.onerror = null;
      resolve(res);
    };
    const timer = window.setTimeout(() => done(null), 2500);
    vid.onloadeddata = () => done(vid);
    vid.onerror = () => done(null);
    vid.src = layer.src!;
  });
}

async function renderVideoToCanvas(
  ctx: CanvasRenderingContext2D,
  layer: CanvasLayer,
) {
  const vid = await loadVideoFrameElement(layer);
  if (!vid) {
    if (layer.poster) {
      await renderImageToCanvas(ctx, { ...layer, kind: 'image', src: layer.poster });
    }
    return;
  }

  const rad = Math.min(layer.radius ?? 0, layer.w / 2, layer.h / 2);
  ctx.save();
  if (rad > 0) {
    ctx.beginPath();
    ctx.roundRect(0, 0, layer.w, layer.h, rad);
    ctx.clip();
  }

  const f = layer.filters ?? { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
  const filterParts = [
    f.brightness !== 100 ? `brightness(${f.brightness}%)` : '',
    f.contrast !== 100 ? `contrast(${f.contrast}%)` : '',
    f.saturation !== 100 ? `saturate(${f.saturation}%)` : '',
    f.blur > 0 ? `blur(${f.blur}px)` : '',
  ].filter(Boolean);
  if (filterParts.length > 0) {
    ctx.filter = filterParts.join(' ');
  }

  if (layer.flipH || layer.flipV) {
    ctx.translate(layer.flipH ? layer.w : 0, layer.flipV ? layer.h : 0);
    ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
  }

  const vw = vid.videoWidth || layer.w;
  const vh = vid.videoHeight || layer.h;
  const fit = layer.fit ?? 'cover';

  if (fit === 'fill') {
    ctx.drawImage(vid, 0, 0, layer.w, layer.h);
  } else {
    const scaleRatio =
      fit === 'contain'
        ? Math.min(layer.w / vw, layer.h / vh)
        : Math.max(layer.w / vw, layer.h / vh);
    const dw = vw * scaleRatio;
    const dh = vh * scaleRatio;
    const dx = (layer.w - dw) / 2;
    const dy = (layer.h - dh) / 2;
    ctx.drawImage(vid, dx, dy, dw, dh);
  }
  ctx.restore();
}

function renderTextToCanvas(ctx: CanvasRenderingContext2D, layer: CanvasLayer) {
  const fontSize = layer.fontSize ?? 48;
  const weight = layer.fontWeight ?? 700;
  const style = layer.fontStyle ?? 'normal';
  const family = layer.fontFamily ?? 'sans-serif';
  const lineHeight = fontSize * (layer.lineHeight ?? 1.18);
  const letterSpacing = layer.letterSpacing ?? 0;
  const padX = layer.textBgEnabled ? (layer.textBgPaddingX ?? 20) : 0;
  const padY = layer.textBgEnabled ? (layer.textBgPaddingY ?? 10) : 0;

  if (layer.textBgEnabled) {
    ctx.save();
    ctx.fillStyle = layer.textBgColor ?? '#2563eb';
    const r = Math.min(layer.textBgRadius ?? 16, layer.w / 2, layer.h / 2);
    ctx.beginPath();
    ctx.roundRect(0, 0, layer.w, layer.h, r);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.font = `${style} ${weight} ${fontSize}px ${family}`;
  ctx.direction = resolveEffectiveTextDirection(
    layer.text,
    layer.textDirection,
    layer.fontFamily,
  );
  ctx.textBaseline = 'top';
  ctx.fillStyle = layer.color ?? '#0f172a';

  if (layer.shadow?.enabled) {
    ctx.shadowColor = layer.shadow.color;
    ctx.shadowBlur = layer.shadow.blur;
    ctx.shadowOffsetX = layer.shadow.offsetX;
    ctx.shadowOffsetY = layer.shadow.offsetY;
  }

  const innerW = Math.max(20, layer.w - padX * 2);
  const lines = wrapLines(ctx, layer.text ?? '', innerW, letterSpacing);
  const totalTextH = lines.length * lineHeight;
  const startY = layer.textBgEnabled
    ? Math.max(padY, (layer.h - totalTextH) / 2 + (lineHeight - fontSize) * 0.12)
    : padY;

  const align = layer.textAlign ?? 'left';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineW =
      ctx.measureText(line).width + Math.max(0, line.length - 1) * letterSpacing;
    let drawX = padX;
    if (align === 'center') {
      drawX = padX + (innerW - lineW) / 2;
    } else if (align === 'right') {
      drawX = padX + innerW - lineW;
    }
    const drawY = startY + i * lineHeight;

    if ((layer.textOutlineWidth ?? 0) > 0) {
      ctx.strokeStyle = layer.textOutlineColor ?? '#0f172a';
      ctx.lineWidth = (layer.textOutlineWidth ?? 0) * 2;
      ctx.lineJoin = 'round';
      drawSpacedText(ctx, line, drawX, drawY, letterSpacing, true);
    }

    drawSpacedText(ctx, line, drawX, drawY, letterSpacing, false);

    if (layer.textDecoration === 'underline' && line.length > 0) {
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillRect(drawX, drawY + fontSize * 1.04, lineW, Math.max(2, fontSize * 0.06));
      ctx.restore();
    }
  }
  ctx.restore();
}

export async function renderPageToCanvas(
  page: CanvasPageData,
  scale: number,
  transparentBg: boolean,
): Promise<HTMLCanvasElement> {
  const hydratedPage = await hydratePageLogoMarks(page);
  const fontLayers: CanvasLayer[] = [
    ...hydratedPage.layers,
    ...hydratedPage.layers
      .filter((l) => Boolean(l.circularBadge?.fontFamily))
      .map((l) => ({
        ...l,
        kind: 'text' as const,
        fontFamily: l.circularBadge!.fontFamily,
      })),
    ...hydratedPage.layers
      .filter((l) => Boolean(l.interlockingMonogram?.fontFamily))
      .map((l) => ({
        ...l,
        kind: 'text' as const,
        fontFamily: l.interlockingMonogram!.fontFamily,
      })),
    ...hydratedPage.layers
      .filter((l) => Boolean(l.editableLetterMark?.fontFamily))
      .map((l) => ({
        ...l,
        kind: 'text' as const,
        fontFamily: l.editableLetterMark!.fontFamily,
      })),
  ];
  await preloadFontsForCanvasLayers(fontLayers);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(hydratedPage.width * scale);
  canvas.height = Math.round(hydratedPage.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.scale(scale, scale);

  const bg = hydratedPage.background;
  const keepTransparent = transparentBg || bg.mode === 'transparent';

  if (!keepTransparent) {
    if (bg.mode === 'solid') {
      ctx.fillStyle = bg.colorA;
      ctx.fillRect(0, 0, hydratedPage.width, hydratedPage.height);
    } else if (bg.mode === 'radial') {
      const cx = hydratedPage.width * 0.5;
      const cy = hydratedPage.height * 0.45;
      const r = Math.hypot(hydratedPage.width, hydratedPage.height) * 0.62;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, bg.colorA);
      grad.addColorStop(1, bg.colorB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, hydratedPage.width, hydratedPage.height);
    } else {
      const rad = ((bg.angle - 90) * Math.PI) / 180;
      const cx = hydratedPage.width / 2;
      const cy = hydratedPage.height / 2;
      const r = Math.hypot(hydratedPage.width, hydratedPage.height) / 2;
      const grad = ctx.createLinearGradient(
        cx - Math.cos(rad) * r,
        cy - Math.sin(rad) * r,
        cx + Math.cos(rad) * r,
        cy + Math.sin(rad) * r,
      );
      grad.addColorStop(0, bg.colorA);
      grad.addColorStop(1, bg.colorB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, hydratedPage.width, hydratedPage.height);
    }
    drawTextureOnCanvas(ctx, hydratedPage);
  }

  for (const layer of hydratedPage.layers) {
    if (!layer.visible) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    const cx = layer.x + layer.w / 2;
    const cy = layer.y + layer.h / 2;
    ctx.translate(cx, cy);
    if (layer.rotation) {
      ctx.rotate((layer.rotation * Math.PI) / 180);
    }
    ctx.translate(-layer.w / 2, -layer.h / 2);

    if (layer.kind !== 'text' && layer.shadow?.enabled) {
      ctx.shadowColor = layer.shadow.color;
      ctx.shadowBlur = layer.shadow.blur;
      ctx.shadowOffsetX = layer.shadow.offsetX;
      ctx.shadowOffsetY = layer.shadow.offsetY;
    }

    if (layer.kind === 'shape') {
      await renderShapeToCanvas(ctx, layer, scale, keepTransparent);
    } else if (layer.kind === 'image') {
      await renderImageToCanvas(ctx, layer);
    } else if (layer.kind === 'video') {
      await renderVideoToCanvas(ctx, layer);
    } else if (layer.kind === 'text') {
      renderTextToCanvas(ctx, layer);
    }

    ctx.restore();
  }

  ctx.restore();
  return canvas;
}

export function buildPageSvg(page: CanvasPageData, transparentBg: boolean): string {
  const defs: string[] = [];
  const bg = page.background;
  let bgMarkup = '';

  const keepTransparent = transparentBg || bg.mode === 'transparent';
  if (!keepTransparent) {
    if (bg.mode === 'solid') {
      bgMarkup = `  <rect width="${page.width}" height="${page.height}" fill="${escapeXml(bg.colorA)}" />`;
    } else if (bg.mode === 'radial') {
      defs.push(
        `<radialGradient id="page-bg" cx="50%" cy="45%" r="70%"><stop offset="0%" stop-color="${escapeXml(bg.colorA)}" /><stop offset="100%" stop-color="${escapeXml(bg.colorB)}" /></radialGradient>`,
      );
      bgMarkup = `  <rect width="${page.width}" height="${page.height}" fill="url(#page-bg)" />`;
    } else {
      const rad = ((bg.angle - 90) * Math.PI) / 180;
      const x1 = 50 - Math.cos(rad) * 50;
      const y1 = 50 - Math.sin(rad) * 50;
      const x2 = 50 + Math.cos(rad) * 50;
      const y2 = 50 + Math.sin(rad) * 50;
      defs.push(
        `<linearGradient id="page-bg" x1="${x1.toFixed(1)}%" y1="${y1.toFixed(1)}%" x2="${x2.toFixed(1)}%" y2="${y2.toFixed(1)}%"><stop offset="0%" stop-color="${escapeXml(bg.colorA)}" /><stop offset="100%" stop-color="${escapeXml(bg.colorB)}" /></linearGradient>`,
      );
      bgMarkup = `  <rect width="${page.width}" height="${page.height}" fill="url(#page-bg)" />`;
    }

    if (bg.texture === 'dots' || bg.texture === 'grid' || bg.texture === 'diagonal') {
      const ink = isHexDark(bg.colorA) ? '#ffffff' : '#0f172a';
      const op = Math.max(0.05, Math.min(0.45, bg.textureOpacity));
      if (bg.texture === 'dots') {
        defs.push(
          `<pattern id="page-tex" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="1.4" fill="${ink}" fill-opacity="${op}" /></pattern>`,
        );
      } else if (bg.texture === 'grid') {
        defs.push(
          `<pattern id="page-tex" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M 36 0 L 0 0 0 36" fill="none" stroke="${ink}" stroke-opacity="${(op * 0.7).toFixed(2)}" stroke-width="1" /></pattern>`,
        );
      } else {
        defs.push(
          `<pattern id="page-tex" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="18" stroke="${ink}" stroke-opacity="${(op * 0.7).toFixed(2)}" stroke-width="1.2" /></pattern>`,
        );
      }
      bgMarkup += `\n  <rect width="${page.width}" height="${page.height}" fill="url(#page-tex)" />`;
    }
  }

  const layersMarkup: string[] = [];

  page.layers.forEach((layer, idx) => {
    if (!layer.visible) return;
    const cx = layer.x + layer.w / 2;
    const cy = layer.y + layer.h / 2;
    const transform = layer.rotation
      ? `translate(${layer.x.toFixed(1)} ${layer.y.toFixed(1)}) rotate(${layer.rotation.toFixed(1)} ${(layer.w / 2).toFixed(1)} ${(layer.h / 2).toFixed(1)})`
      : `translate(${layer.x.toFixed(1)} ${layer.y.toFixed(1)})`;

    let filterAttr = '';
    if (layer.shadow?.enabled) {
      const fid = `shd-${idx}`;
      defs.push(
        `<filter id="${fid}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="${layer.shadow.offsetX}" dy="${layer.shadow.offsetY}" stdDeviation="${(layer.shadow.blur / 2).toFixed(1)}" flood-color="${escapeXml(layer.shadow.color)}" /></filter>`,
      );
      filterAttr = ` filter="url(#${fid})"`;
    }

    if (layer.kind === 'shape') {
      const gradId = `shg-${idx}`;
      const { def, fillRef } = buildShapeFillDef(layer, gradId);
      if (def) defs.push(def);
      const resolvedCustomSvg = layer.editableLetterMark
        ? renderEditableLetterMarkSvg(layer.editableLetterMark, `exp-${idx}`)
        : layer.interlockingMonogram
          ? buildInterlockingMonogramSvg(
              layer.interlockingMonogram,
              `exp-${idx}`,
              transparentBg || page.background.mode === 'transparent',
            )
          : layer.circularBadge
            ? buildCircularSealBadgeSvg(layer.circularBadge, `exp-${idx}`)
            : layer.customSvg ??
              (layer.logoMarkUrl ? getCachedLogoMarkSvg(layer.logoMarkUrl) ?? undefined : undefined);
      const inner = buildShapeInnerSvg(
        layer.shapeType ?? 'rect',
        layer.w,
        layer.h,
        fillRef,
        layer.stroke ?? 'transparent',
        layer.strokeWidth ?? 0,
        layer.radius ?? 0,
        layer.pathData,
        resolvedCustomSvg,
      );
      layersMarkup.push(
        `  <g opacity="${layer.opacity}" transform="${transform}"${filterAttr}>${inner}</g>`,
      );
    } else if (layer.kind === 'image' && layer.src) {
      const clipId = `img-clip-${idx}`;
      const rad = Math.min(layer.radius ?? 0, layer.w / 2, layer.h / 2);
      defs.push(
        `<clipPath id="${clipId}"><rect x="0" y="0" width="${layer.w}" height="${layer.h}" rx="${rad}" ry="${rad}" /></clipPath>`,
      );
      const flipStr =
        layer.flipH || layer.flipV
          ? ` transform="translate(${layer.flipH ? layer.w : 0} ${layer.flipV ? layer.h : 0}) scale(${layer.flipH ? -1 : 1} ${layer.flipV ? -1 : 1})"`
          : '';
      const preserve =
        layer.fit === 'contain'
          ? 'xMidYMid meet'
          : layer.fit === 'fill'
            ? 'none'
            : 'xMidYMid slice';
      layersMarkup.push(
        `  <g opacity="${layer.opacity}" transform="${transform}"${filterAttr}><g clip-path="url(#${clipId})"><image href="${escapeXml(layer.src)}" width="${layer.w}" height="${layer.h}" preserveAspectRatio="${preserve}"${flipStr} /></g></g>`,
      );
    } else if (layer.kind === 'video') {
      const rad = Math.min(layer.radius ?? 0, layer.w / 2, layer.h / 2);
      if (layer.poster) {
        const clipId = `vid-clip-${idx}`;
        defs.push(
          `<clipPath id="${clipId}"><rect x="0" y="0" width="${layer.w}" height="${layer.h}" rx="${rad}" ry="${rad}" /></clipPath>`,
        );
        layersMarkup.push(
          `  <g opacity="${layer.opacity}" transform="${transform}"${filterAttr}><g clip-path="url(#${clipId})"><image href="${escapeXml(layer.poster)}" width="${layer.w}" height="${layer.h}" preserveAspectRatio="xMidYMid slice" /></g></g>`,
        );
      } else {
        layersMarkup.push(
          `  <g opacity="${layer.opacity}" transform="${transform}"${filterAttr}><rect width="${layer.w}" height="${layer.h}" rx="${rad}" ry="${rad}" fill="#0f172a" /></g>`,
        );
      }
    } else if (layer.kind === 'text') {
      const fontSize = layer.fontSize ?? 48;
      const lineHeight = fontSize * (layer.lineHeight ?? 1.18);
      const padX = layer.textBgEnabled ? (layer.textBgPaddingX ?? 20) : 0;
      const padY = layer.textBgEnabled ? (layer.textBgPaddingY ?? 10) : 0;
      const align = layer.textAlign ?? 'left';
      const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
      const anchorX =
        align === 'center' ? layer.w / 2 : align === 'right' ? layer.w - padX : padX;

      const lines = (layer.text ?? '').split('\n');
      const totalH = lines.length * lineHeight;
      const startY = layer.textBgEnabled
        ? Math.max(padY, (layer.h - totalH) / 2) + fontSize * 0.88
        : padY + fontSize * 0.88;

      const pillRect = layer.textBgEnabled
        ? `<rect x="0" y="0" width="${layer.w}" height="${layer.h}" rx="${Math.min(layer.textBgRadius ?? 16, layer.w / 2, layer.h / 2)}" fill="${escapeXml(layer.textBgColor ?? '#2563eb')}" />`
        : '';

      const outlineAttrs =
        (layer.textOutlineWidth ?? 0) > 0
          ? ` stroke="${escapeXml(layer.textOutlineColor ?? '#0f172a')}" stroke-width="${(layer.textOutlineWidth ?? 0) * 2}" paint-order="stroke"`
          : '';

      const tspans = lines
        .map(
          (line, li) =>
            `<tspan x="${anchorX.toFixed(1)}" y="${(startY + li * lineHeight).toFixed(1)}">${escapeXml(line || ' ')}</tspan>`,
        )
        .join('');

      const effDir = resolveEffectiveTextDirection(
        layer.text,
        layer.textDirection,
        layer.fontFamily,
      );
      const dirAttr =
        effDir === 'rtl' ? ' direction="rtl" unicode-bidi="embed"' : ' unicode-bidi="plaintext"';
      const textEl = `<text font-family="${escapeXml(layer.fontFamily ?? 'sans-serif')}" font-size="${fontSize}" font-weight="${layer.fontWeight ?? 700}" font-style="${layer.fontStyle ?? 'normal'}" text-decoration="${layer.textDecoration ?? 'none'}" letter-spacing="${layer.letterSpacing ?? 0}" text-anchor="${anchor}" fill="${escapeXml(layer.color ?? '#0f172a')}"${dirAttr}${outlineAttrs}>${tspans}</text>`;
      layersMarkup.push(
        `  <g opacity="${layer.opacity}" transform="${transform}" data-center="${cx.toFixed(0)},${cy.toFixed(0)}"${filterAttr}>${pillRect}${textEl}</g>`,
      );
    }
  });

  const defsBlock = defs.length > 0 ? `  <defs>\n    ${defs.join('\n    ')}\n  </defs>\n` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${page.width}" height="${page.height}" viewBox="0 0 ${page.width} ${page.height}">\n${defsBlock}${bgMarkup}\n${layersMarkup.join('\n')}\n</svg>`;
}

/**
 * Pure client-side PDF 1.4 builder embedding high-resolution JPEG streams
 * (zero third-party dependencies, 100% COOP/COEP-safe).
 */
export async function renderPagesToPdfBlob(
  pages: CanvasPageData[],
  scale: number,
): Promise<Blob> {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (s: string) => {
    const buf = encoder.encode(s);
    chunks.push(buf);
    bytePos += buf.byteLength;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    bytePos += b.byteLength;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageObjIds: number[] = [];
  let nextObjId = 3; // 1 = Catalog, 2 = Pages

  const rendered: { wPt: number; hPt: number; pxW: number; pxH: number; jpg: Uint8Array }[] = [];
  for (const page of pages) {
    const canvas = await renderPageToCanvas(page, scale, false);
    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? new Blob([])), 'image/jpeg', 0.92);
    });
    const jpg = new Uint8Array(await blob.arrayBuffer());
    rendered.push({
      wPt: Math.round(page.width * 0.75),
      hPt: Math.round(page.height * 0.75),
      pxW: canvas.width,
      pxH: canvas.height,
      jpg,
    });
  }

  // Reserve object numbers: per page -> [imgObj, contentObj, pageObj]
  const pagePlans = rendered.map((r) => {
    const imgId = nextObjId++;
    const contentId = nextObjId++;
    const pageId = nextObjId++;
    pageObjIds.push(pageId);
    return { ...r, imgId, contentId, pageId };
  });

  // Obj 1: Catalog
  offsets[1] = bytePos;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets[2] = bytePos;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`,
  );

  for (const p of pagePlans) {
    offsets[p.imgId] = bytePos;
    pushStr(
      `${p.imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.byteLength} >>\nstream\n`,
    );
    pushBytes(p.jpg);
    pushStr('\nendstream\nendobj\n');

    const content = `q\n${p.wPt} 0 0 ${p.hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets[p.contentId] = bytePos;
    pushStr(
      `${p.contentId} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`,
    );

    offsets[p.pageId] = bytePos;
    pushStr(
      `${p.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.wPt} ${p.hPt}] /Resources << /XObject << /Im0 ${p.imgId} 0 R >> >> /Contents ${p.contentId} 0 R >>\nendobj\n`,
    );
  }

  const xrefOffset = bytePos;
  pushStr(`xref\n0 ${nextObjId}\n0000000000 65535 f \n`);
  for (let i = 1; i < nextObjId; i += 1) {
    pushStr(`${String(offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${nextObjId} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  );

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export async function renderPageToBlob(
  page: CanvasPageData,
  settings: Pick<ExportSettings, 'format' | 'scale' | 'quality' | 'transparentBg'> & {
    useResvg?: boolean;
  },
): Promise<{
  blob: Blob;
  mimeType: string;
  ext: ExportFormat;
  engine?: 'resvg-wasm' | 'canvas-fallback';
  fontBuffersLoaded?: number;
}> {
  if (settings.format === 'svg') {
    const svg = buildPageSvg(page, settings.transparentBg);
    return {
      blob: new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      mimeType: 'image/svg+xml',
      ext: 'svg',
    };
  }

  if (settings.format === 'pdf') {
    const blob = await renderPagesToPdfBlob([page], settings.scale);
    return { blob, mimeType: 'application/pdf', ext: 'pdf' };
  }

  if (settings.format === 'json') {
    const blob = new Blob([JSON.stringify(page, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    return { blob, mimeType: 'application/json', ext: 'json' };
  }

  const allowTransparency = settings.format === 'png' && settings.transparentBg;

  // Pixel-accurate Rust-WASM SVG rasterization for PNG exports (lazy-loaded on demand)
  if (settings.format === 'png' && settings.useResvg !== false) {
    const { exportCanvasPageToPngResvg } = await import('../../design/exportResvg');
    const res = await exportCanvasPageToPngResvg(page, {
      scale: settings.scale,
      transparentBg: allowTransparency,
    });
    return {
      blob: res.blob,
      mimeType: 'image/png',
      ext: 'png',
      engine: res.engine,
      fontBuffersLoaded: res.fontBuffersLoaded,
    };
  }

  const canvas = await renderPageToCanvas(page, settings.scale, allowTransparency);
  const mimeType =
    settings.format === 'jpg'
      ? 'image/jpeg'
      : settings.format === 'webp'
        ? 'image/webp'
        : 'image/png';

  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob(
      (b) => resolve(b ?? new Blob([], { type: mimeType })),
      mimeType,
      settings.format === 'png' ? undefined : settings.quality,
    );
  });

  return { blob, mimeType, ext: settings.format, engine: 'canvas-fallback' };
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
