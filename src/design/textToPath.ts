/**
 * Client-side Text & Circular Seal Font-to-Path Outlining for `/design`.
 *
 * - Dynamically imports `opentype.js` (MIT) ONLY when the user invokes
 *   "Convert to Outlines" — zero impact on the initial `/design` bundle.
 * - Resolves fonts exclusively from local bundled `@fontsource/*`, IndexedDB
 *   custom uploads ("My Fonts"), or self-hosted R2 font binaries (zero external
 *   font CDNs).
 * - Converts regular text layers, circular `<textPath>` seal badges, and
 *   interlocking monograms into pure editable SVG `<path d="...">` geometry.
 * - Handles missing font files gracefully by returning structured failure info
 *   for a user-facing toast/notice instead of throwing.
 */

import type * as OpenTypeNamespace from 'opentype.js';
import { createId, type CanvasLayer, type CanvasPageData } from '../components/canvas/types';
import {
  computeCircularBadgeFontSize,
  deriveMonogramInitials,
} from '../utils/logoMarksLibrary';
import {
  resolveFontBuffer,
  toOpenTypeArrayBuffer,
  type ResolvedFontBuffer,
} from './fontBufferLoader';

export interface OutlineLayerSuccess {
  ok: true;
  layer: CanvasLayer;
  /** Combined SVG `<path d="...">` string of the outlined glyph geometry. */
  pathData: string;
  resolvedFont: string;
  usedFallbackFont: boolean;
  requestedFont: string;
}

export interface OutlineLayerFailure {
  ok: false;
  reason: string;
  missingFont?: string;
}

export type OutlineLayerResult = OutlineLayerSuccess | OutlineLayerFailure;

export interface OutlinePageResult {
  page: CanvasPageData;
  convertedCount: number;
  skippedCount: number;
  missingFonts: string[];
  usedFallbackNotices: string[];
}

type OpenTypeModule = typeof OpenTypeNamespace;

let openTypePromise: Promise<OpenTypeModule> | null = null;
const parsedFontCache = new WeakMap<ArrayBuffer, OpenTypeNamespace.Font>();

async function getOpenType(): Promise<OpenTypeModule> {
  if (!openTypePromise) {
    openTypePromise = import('opentype.js').then(
      (mod) => ((mod as { default?: OpenTypeModule }).default ?? mod) as OpenTypeModule,
    );
  }
  return openTypePromise;
}

async function loadOpenTypeFont(
  familyOrStack: string | undefined,
  weight: number,
): Promise<{ ok: true; font: OpenTypeNamespace.Font; resolved: ResolvedFontBuffer } | { ok: false; reason: string; missingFont: string }> {
  const requestedPrimary =
    (familyOrStack ?? 'Inter').split(',')[0]?.replace(/^["'\s]+|["'\s]+$/g, '').trim() || 'Inter';

  const resolved = await resolveFontBuffer(familyOrStack, weight, {
    strictNamedFont: true,
  });

  if (!resolved) {
    return {
      ok: false,
      missingFont: requestedPrimary,
      reason: `Font file for "${requestedPrimary}" is not bundled locally or on R2. Switch to Inter, Playfair Display, Space Grotesk, Bebas Neue, JetBrains Mono, or upload the .ttf/.otf/.woff2 in My Fonts.`,
    };
  }

  try {
    const ab = await toOpenTypeArrayBuffer(resolved.bytes);
    let font = parsedFontCache.get(ab);
    if (!font) {
      const opentype = await getOpenType();
      font = opentype.parse(ab);
      parsedFontCache.set(ab, font);
    }
    return { ok: true, font, resolved };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unable to parse font binary';
    return {
      ok: false,
      missingFont: requestedPrimary,
      reason: `Could not parse font "${resolved.family}" for outlining (${detail}).`,
    };
  }
}

/**
 * Returns true if a CanvasLayer contains live text that can be converted to outlines.
 */
export function isOutlinableLayer(layer: CanvasLayer): boolean {
  if (layer.locked || !layer.visible) return false;
  if (layer.kind === 'text' && Boolean(layer.text?.trim())) return true;
  if (layer.kind === 'shape' && Boolean(layer.circularBadge)) return true;
  if (layer.kind === 'shape' && Boolean(layer.interlockingMonogram)) return true;
  return false;
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fmt(n: number): string {
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '0';
}

function commandsToPathData(commands: OpenTypeNamespace.PathCommand[]): string {
  const parts: string[] = [];
  for (const cmd of commands) {
    if (cmd.type === 'M') {
      parts.push(`M${fmt(cmd.x)} ${fmt(cmd.y)}`);
    } else if (cmd.type === 'L') {
      parts.push(`L${fmt(cmd.x)} ${fmt(cmd.y)}`);
    } else if (cmd.type === 'Q') {
      parts.push(`Q${fmt(cmd.x1)} ${fmt(cmd.y1)} ${fmt(cmd.x)} ${fmt(cmd.y)}`);
    } else if (cmd.type === 'C') {
      parts.push(
        `C${fmt(cmd.x1)} ${fmt(cmd.y1)} ${fmt(cmd.x2)} ${fmt(cmd.y2)} ${fmt(cmd.x)} ${fmt(cmd.y)}`,
      );
    } else if (cmd.type === 'Z') {
      parts.push('Z');
    }
  }
  return parts.join('');
}

function transformCommands(
  commands: OpenTypeNamespace.PathCommand[],
  tx: number,
  ty: number,
  rotRad: number,
): OpenTypeNamespace.PathCommand[] {
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  const xform = (x: number, y: number): [number, number] => [
    x * cos - y * sin + tx,
    x * sin + y * cos + ty,
  ];

  return commands.map((cmd): OpenTypeNamespace.PathCommand => {
    if (cmd.type === 'Z') return { type: 'Z' };
    if (cmd.type === 'M' || cmd.type === 'L') {
      const [x, y] = xform(cmd.x, cmd.y);
      return { type: cmd.type, x, y };
    }
    if (cmd.type === 'Q') {
      const [x1, y1] = xform(cmd.x1, cmd.y1);
      const [x, y] = xform(cmd.x, cmd.y);
      return { type: 'Q', x1, y1, x, y };
    }
    const [x1, y1] = xform(cmd.x1, cmd.y1);
    const [x2, y2] = xform(cmd.x2, cmd.y2);
    const [x, y] = xform(cmd.x, cmd.y);
    return { type: 'C', x1, y1, x2, y2, x, y };
  });
}

function measureLineWidth(
  font: OpenTypeNamespace.Font,
  text: string,
  fontSize: number,
  letterSpacing: number,
): number {
  if (!text) return 0;
  const scale = fontSize / (font.unitsPerEm || 1000);
  const glyphs = font.stringToGlyphs(text);
  let width = 0;
  for (let i = 0; i < glyphs.length; i += 1) {
    const g = glyphs[i];
    width += (g.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
    if (i < glyphs.length - 1) {
      const kern = font.getKerningValue(g, glyphs[i + 1]);
      width += kern * scale + letterSpacing;
    }
  }
  return width;
}

function wrapTextLinesWithFont(
  font: OpenTypeNamespace.Font,
  text: string,
  maxWidth: number,
  fontSize: number,
  letterSpacing: number,
): string[] {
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
      if (current && measureLineWidth(font, candidate, fontSize, letterSpacing) > maxWidth) {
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

function appendLineGlyphCommands(
  font: OpenTypeNamespace.Font,
  line: string,
  startX: number,
  baselineY: number,
  fontSize: number,
  letterSpacing: number,
  italicSkew: boolean,
  dest: OpenTypeNamespace.PathCommand[],
): void {
  const scale = fontSize / (font.unitsPerEm || 1000);
  const glyphs = font.stringToGlyphs(line);
  let cursorX = startX;

  for (let i = 0; i < glyphs.length; i += 1) {
    const glyph = glyphs[i];
    const gPath = glyph.getPath(cursorX, baselineY, fontSize);
    if (italicSkew) {
      const skew = -0.21; // ~12 deg faux oblique if italic requested on non-italic face
      for (const cmd of gPath.commands) {
        if (cmd.type === 'Z') {
          dest.push(cmd);
        } else if (cmd.type === 'M' || cmd.type === 'L') {
          dest.push({
            type: cmd.type,
            x: cmd.x + (cmd.y - baselineY) * skew,
            y: cmd.y,
          });
        } else if (cmd.type === 'Q') {
          dest.push({
            type: 'Q',
            x1: cmd.x1 + (cmd.y1 - baselineY) * skew,
            y1: cmd.y1,
            x: cmd.x + (cmd.y - baselineY) * skew,
            y: cmd.y,
          });
        } else {
          dest.push({
            type: 'C',
            x1: cmd.x1 + (cmd.y1 - baselineY) * skew,
            y1: cmd.y1,
            x2: cmd.x2 + (cmd.y2 - baselineY) * skew,
            y2: cmd.y2,
            x: cmd.x + (cmd.y - baselineY) * skew,
            y: cmd.y,
          });
        }
      }
    } else {
      for (const cmd of gPath.commands) {
        dest.push(cmd);
      }
    }
    cursorX += (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
    if (i < glyphs.length - 1) {
      cursorX += font.getKerningValue(glyph, glyphs[i + 1]) * scale + letterSpacing;
    }
  }
}

function computeCommandsBounds(commands: OpenTypeNamespace.PathCommand[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const touch = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const cmd of commands) {
    if (cmd.type === 'Z') continue;
    touch(cmd.x, cmd.y);
    if (cmd.type === 'Q') {
      touch(cmd.x1, cmd.y1);
    } else if (cmd.type === 'C') {
      touch(cmd.x1, cmd.y1);
      touch(cmd.x2, cmd.y2);
    }
  }

  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { minX, minY, maxX, maxY };
}

function normalizeCommandsTo100(
  commands: OpenTypeNamespace.PathCommand[],
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
): string {
  const bw = Math.max(0.01, bounds.maxX - bounds.minX);
  const bh = Math.max(0.01, bounds.maxY - bounds.minY);
  const sx = 100 / bw;
  const sy = 100 / bh;
  const nx = (x: number) => (x - bounds.minX) * sx;
  const ny = (y: number) => (y - bounds.minY) * sy;

  const normalized: OpenTypeNamespace.PathCommand[] = commands.map((cmd) => {
    if (cmd.type === 'Z') return { type: 'Z' };
    if (cmd.type === 'M' || cmd.type === 'L') {
      return { type: cmd.type, x: nx(cmd.x), y: ny(cmd.y) };
    }
    if (cmd.type === 'Q') {
      return {
        type: 'Q',
        x1: nx(cmd.x1),
        y1: ny(cmd.y1),
        x: nx(cmd.x),
        y: ny(cmd.y),
      };
    }
    return {
      type: 'C',
      x1: nx(cmd.x1),
      y1: ny(cmd.y1),
      x2: nx(cmd.x2),
      y2: ny(cmd.y2),
      x: nx(cmd.x),
      y: ny(cmd.y),
    };
  });

  return commandsToPathData(normalized);
}

/**
 * Outlines a regular Canvas text layer into raw SVG vector Bézier `<path>` commands.
 */
async function outlineRegularTextLayer(layer: CanvasLayer): Promise<OutlineLayerResult> {
  const text = layer.text ?? '';
  if (!text.trim()) {
    return { ok: false, reason: 'Text layer is empty.' };
  }

  const fontRes = await loadOpenTypeFont(layer.fontFamily, layer.fontWeight ?? 700);
  if (!fontRes.ok) {
    return fontRes;
  }

  const { font, resolved } = fontRes;
  const fontSize = layer.fontSize ?? 48;
  const lineHeight = fontSize * (layer.lineHeight ?? 1.18);
  const letterSpacing = layer.letterSpacing ?? 0;
  const padX = layer.textBgEnabled ? (layer.textBgPaddingX ?? 20) : 0;
  const padY = layer.textBgEnabled ? (layer.textBgPaddingY ?? 10) : 0;
  const innerW = Math.max(20, layer.w - padX * 2);
  const align = layer.textAlign ?? 'left';

  const lines = wrapTextLinesWithFont(font, text, innerW, fontSize, letterSpacing);
  const totalTextH = lines.length * lineHeight;
  const startY = layer.textBgEnabled
    ? Math.max(padY, (layer.h - totalTextH) / 2 + (lineHeight - fontSize) * 0.12)
    : padY;

  const scale = fontSize / (font.unitsPerEm || 1000);
  const ascenderPx = (font.ascender > 0 ? font.ascender : font.unitsPerEm * 0.8) * scale;
  const italicSkew = layer.fontStyle === 'italic';

  const allCommands: OpenTypeNamespace.PathCommand[] = [];
  const underlines: Array<{ x: number; y: number; w: number; h: number }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const lineW = measureLineWidth(font, line, fontSize, letterSpacing);
    let drawX = padX;
    if (align === 'center') {
      drawX = padX + (innerW - lineW) / 2;
    } else if (align === 'right') {
      drawX = padX + innerW - lineW;
    }
    const drawY = startY + i * lineHeight;
    const baselineY = drawY + ascenderPx;

    appendLineGlyphCommands(
      font,
      line,
      drawX,
      baselineY,
      fontSize,
      letterSpacing,
      italicSkew,
      allCommands,
    );

    if (layer.textDecoration === 'underline') {
      underlines.push({
        x: drawX,
        y: drawY + fontSize * 1.04,
        w: lineW,
        h: Math.max(2, fontSize * 0.06),
      });
    }
  }

  if (allCommands.length === 0) {
    return {
      ok: false,
      reason: `Font "${resolved.family}" did not contain outline glyphs for this text.`,
    };
  }

  const fillColor = layer.color ?? '#0f172a';
  const outlineW = layer.textOutlineWidth ?? 0;
  const outlineColor = layer.textOutlineColor ?? '#0f172a';

  // If the text layer has a background pill or underline, emit a self-contained custom-svg
  // with exact local viewBox so pill + underline + glyph outlines stay locked together.
  if (layer.textBgEnabled || underlines.length > 0) {
    const glyphPathD = commandsToPathData(allCommands);
    const pillMarkup = layer.textBgEnabled
      ? `<rect x="0" y="0" width="${fmt(layer.w)}" height="${fmt(layer.h)}" rx="${fmt(Math.min(layer.textBgRadius ?? 16, layer.w / 2, layer.h / 2))}" fill="${escapeAttr(layer.textBgColor ?? '#2563eb')}" />`
      : '';
    const underlineMarkup = underlines
      .map(
        (u) =>
          `<rect x="${fmt(u.x)}" y="${fmt(u.y)}" width="${fmt(u.w)}" height="${fmt(u.h)}" fill="currentColor" />`,
      )
      .join('');
    const strokeAttrs =
      outlineW > 0
        ? ` stroke="${escapeAttr(outlineColor)}" stroke-width="${fmt(outlineW * 2)}" stroke-linejoin="round" paint-order="stroke"`
        : '';

    const customSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(layer.w)} ${fmt(layer.h)}" preserveAspectRatio="none">${pillMarkup}<path d="${escapeAttr(glyphPathD)}" fill="currentColor" fill-rule="evenodd"${strokeAttrs} />${underlineMarkup}</svg>`;

    const nextLayer: CanvasLayer = {
      id: createId('shape'),
      kind: 'shape',
      shapeType: 'custom-svg',
      name: `${layer.name || 'Text'} (Outlines)`,
      x: layer.x,
      y: layer.y,
      w: layer.w,
      h: layer.h,
      rotation: layer.rotation,
      opacity: layer.opacity,
      visible: layer.visible,
      locked: false,
      groupId: layer.groupId ?? null,
      fill: fillColor,
      stroke: outlineW > 0 ? outlineColor : 'transparent',
      strokeWidth: outlineW,
      radius: 0,
      customSvg,
      shadow: layer.shadow ? { ...layer.shadow } : undefined,
      smartRole: layer.smartRole,
    };

    return {
      ok: true,
      layer: nextLayer,
      pathData: glyphPathD,
      resolvedFont: resolved.family,
      usedFallbackFont: resolved.usedFallback,
      requestedFont: resolved.requestedFamily,
    };
  }

  // Pure text without pill/underline: tighten to exact glyph bounds and output `svg-path`
  // so the outlined text is immediately compatible with Vector Boolean Tools & Color/Border controls!
  const bounds = computeCommandsBounds(allCommands);
  if (!bounds) {
    return { ok: false, reason: 'Could not compute vector bounding box for text outlines.' };
  }

  const bw = Math.max(2, bounds.maxX - bounds.minX);
  const bh = Math.max(2, bounds.maxY - bounds.minY);
  const normalizedPathData = normalizeCommandsTo100(allCommands, bounds);

  // Preserve exact visual center under layer rotation
  const oldCx = layer.x + layer.w / 2;
  const oldCy = layer.y + layer.h / 2;
  const localDx = bounds.minX + bw / 2 - layer.w / 2;
  const localDy = bounds.minY + bh / 2 - layer.h / 2;
  const rotRad = ((layer.rotation || 0) * Math.PI) / 180;
  const newCx = oldCx + localDx * Math.cos(rotRad) - localDy * Math.sin(rotRad);
  const newCy = oldCy + localDx * Math.sin(rotRad) + localDy * Math.cos(rotRad);

  const nextLayer: CanvasLayer = {
    id: createId('shape'),
    kind: 'shape',
    shapeType: 'svg-path',
    name: `${layer.name || 'Text'} (Outlines)`,
    x: Math.round((newCx - bw / 2) * 10) / 10,
    y: Math.round((newCy - bh / 2) * 10) / 10,
    w: Math.round(bw * 10) / 10,
    h: Math.round(bh * 10) / 10,
    rotation: layer.rotation,
    opacity: layer.opacity,
    visible: layer.visible,
    locked: false,
    groupId: layer.groupId ?? null,
    fill: fillColor,
    stroke: outlineW > 0 ? outlineColor : 'transparent',
    strokeWidth: outlineW,
    radius: 0,
    pathData: normalizedPathData,
    shadow: layer.shadow ? { ...layer.shadow } : undefined,
    smartRole: layer.smartRole,
  };

  return {
    ok: true,
    layer: nextLayer,
    pathData: normalizedPathData,
    resolvedFont: resolved.family,
    usedFallbackFont: resolved.usedFallback,
    requestedFont: resolved.requestedFamily,
  };
}

/**
 * Places uppercase text glyphs along a circular arc (top clockwise or bottom counter-clockwise)
 * matching `buildCircularSealBadgeSvg` in `src/utils/logoMarksLibrary.ts`.
 */
function buildCircularArcGlyphCommands(
  font: OpenTypeNamespace.Font,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  fontSize: number,
  letterSpacingPx: number,
  position: 'top' | 'bottom',
): OpenTypeNamespace.PathCommand[] {
  const clean = text.trim();
  if (!clean) return [];

  const scale = fontSize / (font.unitsPerEm || 1000);
  const glyphs = font.stringToGlyphs(clean);
  const advances: number[] = [];
  let totalWidth = 0;

  for (let i = 0; i < glyphs.length; i += 1) {
    const g = glyphs[i];
    let adv = (g.advanceWidth ?? font.unitsPerEm * 0.55) * scale;
    if (i < glyphs.length - 1) {
      adv += font.getKerningValue(g, glyphs[i + 1]) * scale + letterSpacingPx;
    }
    advances.push(adv);
    totalWidth += adv;
  }

  // Vertical offset matching `dominant-baseline="central"` (approx half cap-height)
  const capHeight =
    ((font.tables?.os2?.sCapHeight as number | undefined) ||
      (font.ascender > 0 ? font.ascender * 0.72 : (font.unitsPerEm || 1000) * 0.68)) *
    scale;
  const baselineOffsetY = capHeight * 0.48;

  const totalAngle = totalWidth / Math.max(1, radius);
  const out: OpenTypeNamespace.PathCommand[] = [];

  if (position === 'top') {
    let angle = -Math.PI / 2 - totalAngle / 2;
    for (let i = 0; i < glyphs.length; i += 1) {
      const g = glyphs[i];
      const adv = advances[i];
      const glyphW = (g.advanceWidth ?? font.unitsPerEm * 0.55) * scale;
      const midAngle = angle + (glyphW / 2) / radius;
      const px = cx + radius * Math.cos(midAngle);
      const py = cy + radius * Math.sin(midAngle);
      const rotRad = midAngle + Math.PI / 2;

      const gPath = g.getPath(-glyphW / 2, baselineOffsetY, fontSize);
      const transformed = transformCommands(gPath.commands, px, py, rotRad);
      for (const cmd of transformed) out.push(cmd);

      angle += adv / radius;
    }
  } else {
    // Bottom arc reads left-to-right (sweeping counter-clockwise from 9 o'clock toward 3 o'clock)
    let angle = Math.PI / 2 + totalAngle / 2;
    for (let i = 0; i < glyphs.length; i += 1) {
      const g = glyphs[i];
      const adv = advances[i];
      const glyphW = (g.advanceWidth ?? font.unitsPerEm * 0.55) * scale;
      const midAngle = angle - (glyphW / 2) / radius;
      const px = cx + radius * Math.cos(midAngle);
      const py = cy + radius * Math.sin(midAngle);
      const rotRad = midAngle - Math.PI / 2;

      const gPath = g.getPath(-glyphW / 2, baselineOffsetY, fontSize);
      const transformed = transformCommands(gPath.commands, px, py, rotRad);
      for (const cmd of transformed) out.push(cmd);

      angle -= adv / radius;
    }
  }

  return out;
}

function buildStarDividerPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const parts: string[] = [];
  const step = Math.PI / 5;
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = i * step - Math.PI / 2;
    parts.push(`${i === 0 ? 'M' : 'L'}${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`);
  }
  return `${parts.join(' ')} Z`;
}

/**
 * Outlines a circular `<textPath>` seal badge (`layer.circularBadge`) into a pure
 * vector `<svg viewBox="0 0 1000 1000">` with zero `<text>` or `<textPath>` elements.
 */
async function outlineCircularSealLayer(layer: CanvasLayer): Promise<OutlineLayerResult> {
  const config = layer.circularBadge!;
  const fontFamily = config.fontFamily || '"Cinzel", "Playfair Display", Georgia, serif';
  const fontRes = await loadOpenTypeFont(fontFamily, 600);
  if (!fontRes.ok) {
    return fontRes;
  }

  const { font, resolved } = fontRes;
  const radius = Math.max(280, Math.min(445, config.radius ?? 402));
  const cx = 500;
  const cy = 500;
  const outerRingR = config.outerRingRadius ?? Math.min(486, radius + 68);
  const innerRingR = config.innerRingRadius ?? Math.max(210, radius - 68);
  const ringStyle = config.ringStyle ?? (config.showRings === false ? 'none' : 'double');
  const divider = config.divider === '★' ? '★' : config.divider === 'none' ? 'none' : '•';

  const topText = (config.topText || '').trim().toUpperCase();
  const bottomText = (config.bottomText || '').trim().toUpperCase();

  const topTrackingEm = Math.max(0.04, Math.min(0.45, config.spread ?? 0.24));
  const bottomTrackingEm = Math.min(0.48, topTrackingEm + 0.04);
  const topFontSize = computeCircularBadgeFontSize(topText, radius, 54, 24, topTrackingEm);
  const bottomFontSize = computeCircularBadgeFontSize(bottomText, radius, 38, 20, bottomTrackingEm);
  const bottomRadius = radius + Math.round(bottomFontSize * 0.42);

  const topCmds = buildCircularArcGlyphCommands(
    font,
    topText,
    cx,
    cy,
    radius,
    topFontSize,
    topFontSize * topTrackingEm,
    'top',
  );
  const botCmds = buildCircularArcGlyphCommands(
    font,
    bottomText,
    cx,
    cy,
    bottomRadius,
    bottomFontSize,
    bottomFontSize * bottomTrackingEm,
    'bottom',
  );

  const combinedCmds = [...topCmds, ...botCmds];
  const glyphPathD = commandsToPathData(combinedCmds);

  let ringsMarkup = '';
  if (ringStyle === 'double') {
    ringsMarkup =
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR}" fill="none" stroke="currentColor" stroke-width="5" />` +
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR - 14}" fill="none" stroke="currentColor" stroke-width="1.75" opacity="0.6" />` +
      `<circle cx="${cx}" cy="${cy}" r="${innerRingR}" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.85" />`;
  } else if (ringStyle === 'single') {
    ringsMarkup =
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR}" fill="none" stroke="currentColor" stroke-width="3.5" />` +
      `<circle cx="${cx}" cy="${cy}" r="${innerRingR}" fill="none" stroke="currentColor" stroke-width="2" opacity="0.7" />`;
  } else if (ringStyle === 'dashed') {
    ringsMarkup =
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR}" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="7 12" stroke-linecap="round" />` +
      `<circle cx="${cx}" cy="${cy}" r="${innerRingR}" fill="none" stroke="currentColor" stroke-width="2" opacity="0.75" />`;
  }

  let dividersMarkup = '';
  if (divider === '•') {
    dividersMarkup =
      `<circle cx="${cx - radius}" cy="${cy}" r="9" fill="currentColor" />` +
      `<circle cx="${cx + radius}" cy="${cy}" r="9" fill="currentColor" />`;
  } else if (divider === '★') {
    dividersMarkup =
      `<path d="${buildStarDividerPath(cx - radius, cy, 15, 6.5)}" fill="currentColor" />` +
      `<path d="${buildStarDividerPath(cx + radius, cy, 15, 6.5)}" fill="currentColor" />`;
  }

  const textPathMarkup = glyphPathD
    ? `<path d="${escapeAttr(glyphPathD)}" fill="currentColor" fill-rule="evenodd" />`
    : '';

  const customSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" fill="currentColor">${ringsMarkup}${textPathMarkup}${dividersMarkup}</svg>`;

  const nextLayer: CanvasLayer = {
    ...layer,
    id: createId('shape'),
    kind: 'shape',
    shapeType: 'custom-svg',
    name: `${layer.name || 'Circular Seal'} (Outlines)`,
    circularBadge: undefined,
    customSvg,
  };

  return {
    ok: true,
    layer: nextLayer,
    pathData: glyphPathD,
    resolvedFont: resolved.family,
    usedFallbackFont: resolved.usedFallback,
    requestedFont: resolved.requestedFamily,
  };
}

/**
 * Outlines an interlocking 2-letter monogram (`layer.interlockingMonogram`) into raw `<path>`s.
 */
async function outlineInterlockingMonogramLayer(layer: CanvasLayer): Promise<OutlineLayerResult> {
  const config = layer.interlockingMonogram!;
  const fontRes = await loadOpenTypeFont(
    config.fontFamily || '"Playfair Display", Georgia, serif',
    config.fontWeight ?? 600,
  );
  if (!fontRes.ok) {
    return fontRes;
  }

  const { font, resolved } = fontRes;
  const [fallbackFirst, fallbackSecond] = deriveMonogramInitials(config.brandName);
  const first = (config.firstLetter || fallbackFirst || 'A').trim().slice(0, 1).toUpperCase();
  const second = (config.secondLetter || fallbackSecond || 'B').trim().slice(0, 1).toUpperCase();
  const cutoutColor = config.cutoutColor || '#f4f2ec';
  const frame = config.frame ?? 'none';

  const isDiamond = frame === 'diamond';
  const isCircle = frame === 'circle';
  const fontSize = isDiamond ? 204 : isCircle ? 236 : 264;
  const strokeWidth = isDiamond ? 22 : 26;

  const x1 = isDiamond ? 252 : 240;
  const y1 = isDiamond ? 286 : 272;
  const x2 = isDiamond ? 348 : 360;
  const y2 = isDiamond ? 344 : 344;

  const scale = fontSize / (font.unitsPerEm || 1000);
  const capH =
    ((font.tables?.os2?.sCapHeight as number | undefined) ||
      (font.ascender > 0 ? font.ascender * 0.72 : (font.unitsPerEm || 1000) * 0.68)) *
    scale;
  const baseYOffset = capH * 0.48;

  const w1 = measureLineWidth(font, first, fontSize, 0);
  const w2 = measureLineWidth(font, second, fontSize, 0);
  const cmds1: OpenTypeNamespace.PathCommand[] = [];
  const cmds2: OpenTypeNamespace.PathCommand[] = [];
  appendLineGlyphCommands(font, first, x1 - w1 / 2, y1 + baseYOffset, fontSize, 0, config.fontStyle === 'italic', cmds1);
  appendLineGlyphCommands(font, second, x2 - w2 / 2, y2 + baseYOffset, fontSize, 0, config.fontStyle === 'italic', cmds2);

  const d1 = commandsToPathData(cmds1);
  const d2 = commandsToPathData(cmds2);

  let frameMarkup = '';
  if (frame === 'circle') {
    frameMarkup = '<circle cx="300" cy="300" r="278" fill="none" stroke="currentColor" stroke-width="3.5" />';
  } else if (frame === 'diamond') {
    frameMarkup = '<polygon points="300,22 578,300 300,578 22,300" fill="none" stroke="currentColor" stroke-width="3.5" />';
  } else if (frame === 'rule') {
    frameMarkup = '<line x1="176" y1="538" x2="424" y2="538" stroke="currentColor" stroke-width="3" opacity="0.65" />';
  }

  let lettersMarkup: string;
  if (cutoutColor === 'transparent') {
    const maskId = `mono-outline-cut-${layer.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    lettersMarkup =
      `<defs><mask id="${maskId}"><rect x="0" y="0" width="600" height="600" fill="#ffffff" /><path d="${escapeAttr(d2)}" fill="#000000" stroke="#000000" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke" /></mask></defs>` +
      `<path d="${escapeAttr(d1)}" fill="currentColor" fill-rule="evenodd" mask="url(#${maskId})" />` +
      `<path d="${escapeAttr(d2)}" fill="currentColor" fill-rule="evenodd" />`;
  } else {
    lettersMarkup =
      `<path d="${escapeAttr(d1)}" fill="currentColor" fill-rule="evenodd" />` +
      `<path d="${escapeAttr(d2)}" fill="currentColor" fill-rule="evenodd" stroke="${escapeAttr(cutoutColor)}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke" />`;
  }

  const customSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" fill="currentColor">${frameMarkup}${lettersMarkup}</svg>`;

  const nextLayer: CanvasLayer = {
    ...layer,
    id: createId('shape'),
    kind: 'shape',
    shapeType: 'custom-svg',
    name: `${layer.name || 'Monogram'} (Outlines)`,
    interlockingMonogram: undefined,
    customSvg,
  };

  return {
    ok: true,
    layer: nextLayer,
    pathData: `${d1} ${d2}`.trim(),
    resolvedFont: resolved.family,
    usedFallbackFont: resolved.usedFallback,
    requestedFont: resolved.requestedFamily,
  };
}

/**
 * Converts a single text layer, circular `<textPath>` seal badge, or interlocking
 * monogram into raw editable SVG `<path>` vector outlines using `opentype.js`.
 */
export async function convertLayerTextToOutlines(
  layer: CanvasLayer,
): Promise<OutlineLayerResult> {
  if (layer.kind === 'text') {
    return outlineRegularTextLayer(layer);
  }
  if (layer.kind === 'shape' && layer.circularBadge) {
    return outlineCircularSealLayer(layer);
  }
  if (layer.kind === 'shape' && layer.interlockingMonogram) {
    return outlineInterlockingMonogramLayer(layer);
  }
  return {
    ok: false,
    reason: 'Select a text layer, circular seal, or letter monogram to convert to outlines.',
  };
}

/**
 * Converts all visible, unlocked text and circular seal layers on a page into vector
 * `<path>` outlines (used by the Export modal so SVGs & logos render identically on
 * systems without custom fonts installed).
 */
export async function convertPageTextToOutlines(
  page: CanvasPageData,
): Promise<OutlinePageResult> {
  let convertedCount = 0;
  let skippedCount = 0;
  const missingFonts = new Set<string>();
  const usedFallbackNotices: string[] = [];

  const nextLayers: CanvasLayer[] = [];

  for (const layer of page.layers) {
    if (!isOutlinableLayer(layer)) {
      nextLayers.push(layer);
      continue;
    }
    const res = await convertLayerTextToOutlines(layer);
    if (res.ok) {
      nextLayers.push(res.layer);
      convertedCount += 1;
      if (res.usedFallbackFont) {
        usedFallbackNotices.push(`${res.requestedFont} → ${res.resolvedFont}`);
      }
    } else {
      nextLayers.push(layer);
      skippedCount += 1;
      if (res.missingFont) {
        missingFonts.add(res.missingFont);
      }
    }
  }

  return {
    page: {
      ...page,
      layers: nextLayers,
    },
    convertedCount,
    skippedCount,
    missingFonts: Array.from(missingFonts),
    usedFallbackNotices,
  };
}
