/**
 * Single Canvas 2D text renderer shared by the live Program Monitor preview,
 * the Text preset gallery and the FFmpeg export path, so what you see is what
 * you export.
 *
 * Coordinate model: `clip.fontSize` and all px-valued style fields are expressed
 * in a 720px-wide reference frame. `scale` = canvasWidth / 720 (see
 * `textScaleForWidth`). Preview and export therefore lay out identically for the
 * same aspect ratio.
 */
import { loadGoogleFontCoepSafe } from '../lib/googleFonts';
import { resolveEffectiveTextDirection } from '../lib/multilingualFonts';
import {
  computeFadeMultiplier,
  type TextBackgroundSpec,
  type TextClip,
  type TextShadowSpec,
} from './types';

export const TEXT_REFERENCE_WIDTH = 720;

export function textScaleForWidth(width: number): number {
  return width / TEXT_REFERENCE_WIDTH;
}

export interface TextRenderOptions {
  width: number;
  height: number;
  /** Absolute timeline time (seconds). Defaults to the clip midpoint (steady state). */
  time?: number;
  scale: number;
}

export interface TextClipLayout {
  /** Center of the text block in canvas px. */
  cx: number;
  cy: number;
  /** Block size (incl. padding) in canvas px, before rotation. */
  w: number;
  h: number;
  rotation: number;
}

const SYSTEM_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Myanmar", sans-serif';

export function resolveClipShadow(clip: TextClip): TextShadowSpec | null {
  if (clip.shadow) {
    return clip.shadow.opacity > 0 ? clip.shadow : null;
  }
  if (clip.textShadow === false) return null;
  return { color: '#000000', opacity: 0.72, blur: 10, distance: 2 };
}

export function resolveClipBackground(clip: TextClip): TextBackgroundSpec {
  if (clip.background) return clip.background;
  return {
    enabled: clip.pillBg !== false,
    color: clip.bgColor,
    opacity: 1,
    radius: 14,
  };
}

function withAlpha(color: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(color.trim());
  if (rgba) {
    const parts = rgba[1].split(',').map((p) => p.trim());
    const baseA = parts[3] !== undefined ? parseFloat(parts[3]) : 1;
    return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${(baseA * a).toFixed(3)})`;
  }
  return color;
}

export function applyTextCase(text: string, mode: TextClip['textCase']): string {
  if (mode === 'upper') return text.toLocaleUpperCase();
  if (mode === 'lower') return text.toLocaleLowerCase();
  if (mode === 'title') {
    return text
      .toLocaleLowerCase()
      .replace(/(^|[\s\-_(["'])(\p{L})/gu, (_m, p: string, c: string) => p + c.toLocaleUpperCase());
  }
  return text;
}

function fontStackFor(clip: TextClip): string {
  return clip.fontFamily?.trim() ? `${clip.fontFamily}, ${SYSTEM_STACK}` : SYSTEM_STACK;
}

function fontString(clip: TextClip, px: number, weight?: number): string {
  return `${clip.italic ? 'italic ' : ''}${weight ?? clip.fontWeight ?? 700} ${px}px ${fontStackFor(clip)}`;
}

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  measureCanvas ??= document.createElement('canvas');
  return measureCanvas.getContext('2d');
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
      `${px}px`;
  }
}

interface LayoutLine {
  text: string;
  width: number;
  fontPx: number;
  weight: number;
  opacity: number;
  isSub: boolean;
}

interface FullLayout extends TextClipLayout {
  lines: LayoutLine[];
  lineH: number;
  padX: number;
  padY: number;
  contentW: number;
  contentH: number;
  dir: 'ltr' | 'rtl';
  subGap: number;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  raw: string,
  maxW: number,
): string[] {
  const out: string[] = [];
  for (const para of raw.split(/\r?\n/)) {
    if (ctx.measureText(para).width <= maxW || !para.includes(' ')) {
      out.push(para);
      continue;
    }
    let cur = '';
    for (const word of para.split(' ')) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && ctx.measureText(next).width > maxW) {
        out.push(cur);
        cur = word;
      } else {
        cur = next;
      }
    }
    out.push(cur);
  }
  return out;
}

function typewriterText(text: string, localT: number, duration: number): string {
  const chars = Array.from(text);
  const progress = Math.min(1, localT / Math.max(0.6, duration * 0.55));
  const count = Math.max(1, Math.ceil(chars.length * progress));
  return chars.slice(0, count).join('');
}

function layoutClip(
  ctx: CanvasRenderingContext2D,
  clip: TextClip,
  opts: TextRenderOptions,
  displayText: string,
): FullLayout {
  const { width, height, scale } = opts;
  const fontPx = Math.max(4, clip.fontSize * scale);
  const subPx = Math.max(4, fontPx * 0.56);
  const lineH = fontPx * (clip.lineHeight ?? 1.2);
  const bg = resolveClipBackground(clip);
  const padX = bg.enabled ? (bg.padX ?? 28) * scale : 0;
  const padY = bg.enabled ? (bg.padY ?? 14) * scale : 0;
  const widthFrac = Math.max(0.2, Math.min(0.92, (clip.maxWidthPct ?? 90) / 100));
  const maxW = Math.max(40, width * widthFrac - padX * 2);
  const baseText = applyTextCase(displayText, clip.textCase);
  const dir = resolveEffectiveTextDirection(
    clip.text,
    clip.textDirection,
    clip.fontFamily,
  );

  ctx.save();
  ctx.direction = dir;
  setLetterSpacing(ctx, (clip.letterSpacing ?? 0) * scale);
  ctx.font = fontString(clip, fontPx);
  const mainLines = wrapLines(ctx, baseText.length ? baseText : ' ', maxW).map(
    (t): LayoutLine => ({
      text: t,
      width: ctx.measureText(t).width,
      fontPx,
      weight: clip.fontWeight ?? 700,
      opacity: 1,
      isSub: false,
    }),
  );
  const lines = [...mainLines];
  const sub = clip.subtitle?.trim();
  if (sub) {
    ctx.font = fontString(clip, subPx, 500);
    const text = applyTextCase(sub, clip.textCase);
    for (const t of wrapLines(ctx, text, maxW)) {
      lines.push({
        text: t,
        width: ctx.measureText(t).width,
        fontPx: subPx,
        weight: 500,
        opacity: 0.88,
        isSub: true,
      });
    }
  }
  ctx.restore();

  const subGap = sub ? 2 * scale : 0;
  const measuredW = Math.max(1, ...lines.map((l) => l.width));
  const contentW = clip.maxWidthPct ? Math.max(measuredW, maxW) : measuredW;
  const contentH =
    lines.reduce((acc, l) => acc + (l.isSub ? l.fontPx * (clip.lineHeight ?? 1.2) : lineH), 0) +
    subGap;
  return {
    cx: (clip.posX / 100) * width,
    cy: (clip.posY / 100) * height,
    w: contentW + padX * 2,
    h: contentH + padY * 2,
    rotation: clip.rotation ?? 0,
    lines,
    lineH,
    padX,
    padY,
    contentW,
    contentH,
    dir,
    subGap,
  };
}

/** Bounding box of the clip's text block (pre-rotation, scaled), used for hit-testing. */
export function measureTextClip(
  clip: TextClip,
  opts: Pick<TextRenderOptions, 'width' | 'height' | 'scale'>,
): TextClipLayout {
  const ctx = getMeasureCtx();
  if (!ctx) {
    return {
      cx: (clip.posX / 100) * opts.width,
      cy: (clip.posY / 100) * opts.height,
      w: 0,
      h: 0,
      rotation: clip.rotation ?? 0,
    };
  }
  const l = layoutClip(ctx, clip, opts, clip.text);
  const clipScale = clip.scale ?? 1;
  return {
    cx: l.cx,
    cy: l.cy,
    w: l.w * clipScale,
    h: l.h * clipScale,
    rotation: l.rotation,
  };
}

/** Loads the clip's font (exact weight/style) and waits for all fonts to settle. */
export async function ensureClipFontLoaded(clip: TextClip): Promise<void> {
  const weight = clip.fontWeight ?? 700;
  if (clip.fontFamily) {
    await loadGoogleFontCoepSafe(clip.fontFamily, weight).catch(() => false);
  }
  if (typeof document !== 'undefined' && 'fonts' in document) {
    const sample = `${clip.text} ${clip.subtitle ?? ''}`.trim() || 'Aa';
    const family = fontStackFor(clip);
    const style = clip.italic ? 'italic ' : '';
    await Promise.all([
      document.fonts.load(`${style}${weight} 32px ${family}`, sample).catch(() => []),
      document.fonts.load(`${style}500 32px ${family}`, sample).catch(() => []),
    ]);
    await document.fonts.ready;
  }
}

/**
 * Draws a text clip onto `ctx` (does NOT clear the canvas). Returns the layout
 * box so callers can position selection handles. Returns null if the clip is
 * invisible at `time`.
 */
export function drawTextClip(
  ctx: CanvasRenderingContext2D,
  clip: TextClip,
  opts: TextRenderOptions,
): TextClipLayout | null {
  const { scale } = opts;
  const time = opts.time ?? clip.start + clip.duration / 2;
  const localT = Math.max(0, time - clip.start);
  const fade = computeFadeMultiplier(localT, clip.duration, clip.fadeIn, clip.fadeOut);
  const anim = clip.animation ?? 'none';
  const animDur = Math.min(0.45, Math.max(0.18, clip.duration * 0.25));
  const animP = Math.max(0, Math.min(1, localT / animDur));

  let animOpacity = 1;
  let animScale = 1;
  let animDx = 0;
  let animDy = 0;
  let display = clip.text;
  if (anim === 'fade') {
    animOpacity = animP;
  } else if (anim === 'pop') {
    animScale = 0.65 + 0.35 * (1 - Math.pow(1 - animP, 3));
    animOpacity = Math.min(1, animP * 1.6);
  } else if (anim === 'slide') {
    animDy = (1 - animP) * 26 * scale;
    animOpacity = animP;
  } else if (anim === 'typewriter') {
    display = typewriterText(clip.text, localT, clip.duration);
  } else if (anim === 'glitch' && animP < 1) {
    animDx = Math.sin(localT * 60) * (1 - animP) * 6 * scale;
  }

  const alpha = Math.max(0, Math.min(1, clip.opacity * fade * animOpacity));
  const layout = layoutClip(ctx, clip, opts, display);
  // Layout box is computed from the *full* text for stable hit-boxes/alignment.
  const stable =
    anim === 'typewriter' ? layoutClip(ctx, clip, opts, clip.text) : layout;
  if (alpha <= 0.001) return stable;

  const bg = resolveClipBackground(clip);
  const shadow = resolveClipShadow(clip);
  const align = clip.align ?? 'center';
  const strokeW = (clip.strokeWidth ?? 0) * scale;

  const clipScale = clip.scale ?? 1;
  const totalScale = animScale * clipScale;

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(layout.cx + animDx, layout.cy + animDy);
  if (layout.rotation) ctx.rotate((layout.rotation * Math.PI) / 180);
  if (totalScale !== 1) ctx.scale(totalScale, totalScale);

  const boxW = stable.w;
  const boxH = layout.h;
  const left = -boxW / 2;
  const top = -boxH / 2;

  if (bg.enabled && bg.opacity > 0) {
    ctx.save();
    ctx.fillStyle = withAlpha(bg.color, bg.opacity);
    ctx.beginPath();
    const r = Math.max(0, bg.radius * scale);
    if (typeof ctx.roundRect === 'function') ctx.roundRect(left, top, boxW, boxH, r);
    else ctx.rect(left, top, boxW, boxH);
    ctx.fill();
    ctx.restore();
  }

  let fillStyle: string | CanvasGradient = clip.color;
  if (clip.fillGradient?.enabled) {
    const rad = ((clip.fillGradient.angle ?? 90) * Math.PI) / 180;
    const dx = Math.cos(rad) * (boxW / 2);
    const dy = Math.sin(rad) * (boxH / 2);
    const grad = ctx.createLinearGradient(-dx, -dy, dx, dy);
    grad.addColorStop(0, clip.fillGradient.from || '#7C5CFF');
    grad.addColorStop(1, clip.fillGradient.to || '#EC4899');
    fillStyle = grad;
  }

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.direction = layout.dir;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  setLetterSpacing(ctx, (clip.letterSpacing ?? 0) * scale);

  let y = top + layout.padY;
  for (const line of layout.lines) {
    const lh = line.isSub ? line.fontPx * (clip.lineHeight ?? 1.2) : layout.lineH;
    const cy = y + lh / 2;
    const innerLeft = left + layout.padX;
    const innerW = boxW - layout.padX * 2;
    let x: number;
    if (align === 'left') x = innerLeft;
    else if (align === 'right') x = innerLeft + innerW - line.width;
    else x = innerLeft + (innerW - line.width) / 2;

    ctx.font = fontString(clip, line.fontPx, line.weight);
    ctx.save();
    ctx.globalAlpha *= line.opacity;
    const setShadow = () => {
      if (!shadow) return;
      ctx.shadowColor = withAlpha(shadow.color, shadow.opacity);
      ctx.shadowBlur = shadow.blur * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = shadow.distance * scale;
    };
    const clearShadow = () => {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    };

    if (strokeW > 0) {
      setShadow();
      ctx.strokeStyle = clip.strokeColor || '#020617';
      ctx.lineWidth = strokeW * 2;
      ctx.strokeText(line.text, x, cy);
      clearShadow();
      ctx.fillStyle = fillStyle;
      ctx.fillText(line.text, x, cy);
    } else {
      setShadow();
      ctx.fillStyle = fillStyle;
      ctx.fillText(line.text, x, cy);
      clearShadow();
    }

    if (clip.underline || clip.strikethrough) {
      const thick = Math.max(1, line.fontPx / 15);
      ctx.fillStyle = fillStyle;
      if (clip.underline) {
        ctx.fillRect(x, cy + line.fontPx * 0.4, line.width, thick);
      }
      if (clip.strikethrough) {
        ctx.fillRect(x, cy - thick / 2, line.width, thick);
      }
    }
    ctx.restore();
    y += lh;
  }
  ctx.restore();
  return {
    cx: stable.cx,
    cy: stable.cy,
    w: stable.w * clipScale,
    h: stable.h * clipScale,
    rotation: stable.rotation,
  };
}
