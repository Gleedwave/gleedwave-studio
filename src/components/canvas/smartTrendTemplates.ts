/**
 * Smart Trend Templates Engine (8 Pro 1-Click Trending IG / Editorial Layouts)
 *
 * - Default 1080×1350 (4:5), fluidly adaptable to 1:1 (1080×1080) and 9:16 (1080×1920)
 * - Consumes cached SmartPhotoAnalysis (cutout PNG, extracted palette, subject alpha bounds)
 * - Every text layer, strip/band dimension, feather fade, blur strength, color accent,
 *   clip mask, and subject position stays live-editable without re-running background removal.
 * - Exports clean R2-compatible JSON (schemaVersion: 2) + crisp SVG "after" thumbnails.
 */

import {
  DEFAULT_FILTERS,
  FONT_OPTIONS,
  type CanvasDocument,
  type CanvasLayer,
  type CanvasPageData,
  type ImageClipMask,
  type NormalizedCropRect,
} from './types';
import {
  getContrastTextColor,
  type ExtractedPalette,
  type SmartPhotoAnalysis,
  type SubjectBounds,
} from './smartPhotoAnalyzer';
import type { TemplateCatalogEntry } from './templateCatalog';

export type SmartTrendTemplateId =
  | 'smart-trend-text-behind'
  | 'smart-trend-vertical-strip'
  | 'smart-trend-horizontal-band'
  | 'smart-trend-glass-polaroid'
  | 'smart-trend-torn-paper'
  | 'smart-trend-swiss-grid'
  | 'smart-trend-ghost-echo'
  | 'smart-trend-auto-bento';

export type SmartTrendAspect = '4:5' | '1:1' | '9:16';

export const SMART_TREND_ASPECTS: Record<
  SmartTrendAspect,
  { width: number; height: number; label: string; shortLabel: string }
> = {
  '4:5': { width: 1080, height: 1350, label: 'IG Portrait (4:5)', shortLabel: '4:5' },
  '1:1': { width: 1080, height: 1080, label: 'IG Square (1:1)', shortLabel: '1:1' },
  '9:16': { width: 1080, height: 1920, label: 'Story / Reel (9:16)', shortLabel: '9:16' },
};

export interface SmartTrendParams {
  aspect: SmartTrendAspect;
  headline: string;
  subhead: string;
  dateText: string;
  indexText: string;
  accentColor: string;
  bgColor: string;
  headlineColor: string;
  stripSizePct: number; // Vertical strip width % or Horizontal band height %
  featherBottom: number; // 0..60 % bottom alpha fade
  blurStrength: number; // 0..56 px
  subjectOffsetX: number; // -200..200 px
  subjectOffsetY: number; // -200..200 px
  subjectScale: number; // 0.7..1.4
  clipMask: ImageClipMask;
  echoOpacity: number; // 0.08..0.6
  echoScale: number; // 1.05..1.55
  grainOpacity: number; // 0..0.35
}

export interface SmartTrendTemplateMeta {
  id: SmartTrendTemplateId;
  name: string;
  shortName: string;
  badge: string;
  description: string;
  category: 'Instagram Post' | 'Flyer / Poster' | 'Instagram/TikTok Story';
  tags: string[];
  usesCutout: boolean;
  controls: {
    strip?: 'vertical' | 'horizontal';
    feather?: boolean;
    featherMax?: number;
    blur?: boolean;
    blurMax?: number;
    clipMask?: boolean;
    subjectPosition?: boolean;
    echo?: boolean;
    grain?: boolean;
    dateText?: boolean;
    indexText?: boolean;
  };
  defaultParams: Partial<SmartTrendParams>;
}

const DISPLAY_FONT = '"Bebas Neue", Impact, "Arial Black", "Helvetica Neue", sans-serif';
const SANS_FONT = '"Space Grotesk", "Inter", -apple-system, BlinkMacSystemFont, sans-serif';
const SERIF_FONT = '"Playfair Display", Georgia, "Times New Roman", serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace';
const GROTESK_FONT = FONT_OPTIONS[2].family;

export const SMART_TREND_TEMPLATES: SmartTrendTemplateMeta[] = [
  {
    id: 'smart-trend-text-behind',
    name: 'Text Behind Subject',
    shortName: 'Text Behind',
    badge: 'DEPTH',
    description: 'Giant auto-contrast headline sandwiched behind the subject cutout with subtle bottom vignette.',
    category: 'Instagram Post',
    tags: ['smart-trend', 'depth', 'text-behind', 'cutout', 'editorial', '4:5'],
    usesCutout: true,
    controls: {
      subjectPosition: true,
    },
    defaultParams: {
      headline: 'BEYOND',
      subhead: 'AUTUMN EDITORIAL  •  ISSUE 09',
      featherBottom: 0,
      blurStrength: 0,
      clipMask: 'none',
    },
  },
  {
    id: 'smart-trend-vertical-strip',
    name: 'Vertical Strip Cutout',
    shortName: 'Vertical Strip',
    badge: 'SPLIT',
    description: 'Clean framed vertical photo strip, optional popping AI cutout, crisp editorial typography clearance.',
    category: 'Instagram Post',
    tags: ['smart-trend', 'vertical-strip', 'cutout', 'minimal', 'editorial', '4:5'],
    usesCutout: true,
    controls: {
      strip: 'vertical',
      feather: true,
      featherMax: 24,
      blur: true,
      blurMax: 6,
      subjectPosition: true,
    },
    defaultParams: {
      headline: 'STILLNESS',
      subhead: 'COASTAL ARCHIVE  /  NO. 04',
      bgColor: '#ffffff',
      stripSizePct: 36,
      featherBottom: 8,
      blurStrength: 2,
      clipMask: 'none',
    },
  },
  {
    id: 'smart-trend-horizontal-band',
    name: 'Horizontal Band Cutout',
    shortName: 'Horizon Band',
    badge: 'BAND',
    description: 'Top 48% photo, warm #F7F6F3 base, horizontal horizon band behind feathered cutout with polygon mask.',
    category: 'Instagram Post',
    tags: ['smart-trend', 'horizontal-band', 'cutout', 'mask', 'editorial', '4:5'],
    usesCutout: true,
    controls: {
      strip: 'horizontal',
      feather: true,
      blur: true,
      clipMask: true,
      subjectPosition: true,
    },
    defaultParams: {
      headline: 'HORIZON',
      subhead: 'FIELD NOTES  •  STUDIO EDITION',
      bgColor: '#f7f6f3',
      stripSizePct: 22,
      featherBottom: 28,
      blurStrength: 10,
      clipMask: 'none',
    },
  },
  {
    id: 'smart-trend-glass-polaroid',
    name: 'Ambient Glass Polaroid',
    shortName: 'Glass Polaroid',
    badge: 'FILM',
    description: 'Heavily blurred ambient backdrop with a sharp rounded polaroid card, soft shadow & film date.',
    category: 'Instagram Post',
    tags: ['smart-trend', 'polaroid', 'glass', 'film', 'ambient', '4:5'],
    usesCutout: false,
    controls: {
      blur: true,
      grain: true,
      dateText: true,
    },
    defaultParams: {
      headline: 'Golden Hour, Coastline',
      subhead: 'KODAK PORTRA 400',
      dateText: 'DEC 28, 2026',
      blurStrength: 34,
      grainOpacity: 0.12,
      clipMask: 'none',
    },
  },
  {
    id: 'smart-trend-torn-paper',
    name: 'Torn Paper Editorial',
    shortName: 'Torn Paper',
    badge: 'PRINT',
    description: 'Off-white tactile paper canvas, deckle torn-paper SVG photo mask with drop shadow, grain & serif.',
    category: 'Instagram Post',
    tags: ['smart-trend', 'torn-paper', 'editorial', 'serif', 'grain', '4:5'],
    usesCutout: false,
    controls: {
      clipMask: true,
      grain: true,
    },
    defaultParams: {
      headline: 'Quiet Luxury in Motion',
      subhead: 'MONOCHROME JOURNAL  •  VOL. IV',
      bgColor: '#f5f2eb',
      clipMask: 'torn-paper',
      grainOpacity: 0.16,
    },
  },
  {
    id: 'smart-trend-swiss-grid',
    name: 'Swiss Grid Poster',
    shortName: 'Swiss Grid',
    badge: 'SWISS',
    description: 'Auto-tinted palette canvas, hairline border frame, oversized "01" index & bold corner typography.',
    category: 'Flyer / Poster',
    tags: ['smart-trend', 'swiss', 'grid', 'poster', 'typography', '4:5'],
    usesCutout: false,
    controls: {
      indexText: true,
    },
    defaultParams: {
      headline: 'FORM & LIGHT',
      subhead: 'ZURICH EXHIBITION  /  2026',
      indexText: '01',
      clipMask: 'none',
    },
  },
  {
    id: 'smart-trend-ghost-echo',
    name: 'Ghost Echo Portrait',
    shortName: 'Ghost Echo',
    badge: 'ECHO',
    description: 'Cutout foreground layered over a zoomed, desaturated 25% opacity echo on a palette-matched backdrop.',
    category: 'Instagram Post',
    tags: ['smart-trend', 'ghost-echo', 'portrait', 'cutout', 'editorial', '4:5'],
    usesCutout: true,
    controls: {
      subjectPosition: true,
      echo: true,
      feather: true,
    },
    defaultParams: {
      headline: 'AFTERIMAGE',
      subhead: 'PORTRAIT SERIES  •  07',
      echoOpacity: 0.25,
      echoScale: 1.28,
      featherBottom: 12,
      clipMask: 'none',
    },
  },
  {
    id: 'smart-trend-auto-bento',
    name: 'Auto-Bento 3-Frame',
    shortName: 'Auto-Bento',
    badge: 'BENTO',
    description: 'Slices 1 photo into 3 synchronized frames (wide, medium subject, tight upper-body) using Subject Bounds.',
    category: 'Instagram Post',
    tags: ['smart-trend', 'bento', '3-frame', 'collage', 'smart-crop', '4:5'],
    usesCutout: true,
    controls: {
      grain: true,
    },
    defaultParams: {
      headline: 'THREE PERSPECTIVES',
      subhead: 'CURATED FRAME STUDY  •  STUDIO',
      grainOpacity: 0.06,
      clipMask: 'none',
    },
  },
];

export function getSmartTrendMeta(id: SmartTrendTemplateId): SmartTrendTemplateMeta {
  return SMART_TREND_TEMPLATES.find((t) => t.id === id) ?? SMART_TREND_TEMPLATES[0];
}

export function createDefaultSmartTrendParams(
  templateId: SmartTrendTemplateId,
  palette: ExtractedPalette,
  aspect: SmartTrendAspect = '4:5',
  headlineContrastColor?: string,
): SmartTrendParams {
  const meta = getSmartTrendMeta(templateId);
  const d = meta.defaultParams;

  const defaultBg =
    d.bgColor ??
    (templateId === 'smart-trend-swiss-grid' ||
    templateId === 'smart-trend-ghost-echo' ||
    templateId === 'smart-trend-auto-bento'
      ? palette.mutedBg
      : '#ffffff');

  const defaultHeadlineColor =
    headlineContrastColor ??
    (templateId === 'smart-trend-text-behind'
      ? palette.lightText
      : getContrastTextColor(defaultBg, palette.darkText, palette.lightText));

  return {
    aspect,
    headline: d.headline ?? 'EDITORIAL',
    subhead: d.subhead ?? 'STUDIO ARCHIVE  •  2026',
    dateText: d.dateText ?? 'DEC 28, 2026',
    indexText: d.indexText ?? '01',
    accentColor: palette.accent,
    bgColor: defaultBg,
    headlineColor: defaultHeadlineColor,
    stripSizePct: d.stripSizePct ?? 20,
    featherBottom: d.featherBottom ?? 0,
    blurStrength: d.blurStrength ?? 16,
    subjectOffsetX: 0,
    subjectOffsetY: 0,
    subjectScale: 1,
    clipMask: d.clipMask ?? 'none',
    echoOpacity: d.echoOpacity ?? 0.25,
    echoScale: d.echoScale ?? 1.28,
    grainOpacity: d.grainOpacity ?? 0,
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Computes synchronized Auto-Bento crops (wide, medium subject, tight upper-body)
 * directly from the cached SubjectBounds alpha bounding box.
 */
function computeBentoCrops(bounds: SubjectBounds): {
  wide: NormalizedCropRect;
  medium: NormalizedCropRect;
  tight: NormalizedCropRect;
} {
  const cx = clamp(bounds.normCenterX, 0.2, 0.8);
  const topY = clamp(bounds.normTopY, 0.02, 0.5);
  const subW = clamp(bounds.normW, 0.25, 0.85);
  const subH = clamp(bounds.normH, 0.3, 0.92);

  // Medium crop: focuses on subject with ~15% breathing room
  const medW = clamp(subW * 1.25, 0.48, 0.92);
  const medH = clamp(subH * 0.88, 0.48, 0.9);
  const medX = clamp(cx - medW / 2, 0, 1 - medW);
  const medY = clamp(topY - 0.04, 0, 1 - medH);

  // Tight upper-body crop: zooms closely onto upper 48% of subject box
  const tightW = clamp(subW * 0.78, 0.32, 0.62);
  const tightH = clamp(subH * 0.46, 0.3, 0.56);
  const tightX = clamp(cx - tightW / 2, 0, 1 - tightW);
  const tightY = clamp(topY - 0.02, 0, 1 - tightH);

  return {
    wide: { x: 0, y: 0, w: 1, h: 1 },
    medium: { x: medX, y: medY, w: medW, h: medH },
    tight: { x: tightX, y: tightY, w: tightW, h: tightH },
  };
}

/**
 * Builds a complete, editable schemaVersion 2 CanvasPageData for any of the 8 Smart Trend templates.
 * Runs synchronously in < 1ms using cached SmartPhotoAnalysis (never re-runs background removal).
 */
export function buildSmartTrendPage(
  templateId: SmartTrendTemplateId,
  analysis: SmartPhotoAnalysis,
  params: SmartTrendParams,
  pageId = 'page-smart-trend',
): CanvasPageData {
  const dims = SMART_TREND_ASPECTS[params.aspect] ?? SMART_TREND_ASPECTS['4:5'];
  const W = dims.width;
  const H = dims.height;
  const isSquare = params.aspect === '1:1';
  const isStory = params.aspect === '9:16';
  const scaleY = H / 1350;
  const palette = analysis.palette;
  const bounds = analysis.subjectBounds;
  const src = analysis.sourceDataUrl;
  const cutout = analysis.cutoutDataUrl || analysis.sourceDataUrl;

  const baseImg = (overrides: Partial<CanvasLayer>): CanvasLayer => ({
    id: `st-${Math.random().toString(36).slice(2, 8)}`,
    kind: 'image',
    name: 'Image',
    x: 0,
    y: 0,
    w: W,
    h: H,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    src,
    assetId: analysis.imageId,
    fit: 'cover',
    radius: 0,
    flipH: false,
    flipV: false,
    filters: { ...DEFAULT_FILTERS },
    ...overrides,
  });

  const baseShape = (overrides: Partial<CanvasLayer>): CanvasLayer => ({
    id: `st-${Math.random().toString(36).slice(2, 8)}`,
    kind: 'shape',
    shapeType: 'rect',
    name: 'Shape',
    x: 0,
    y: 0,
    w: W,
    h: H,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fill: '#ffffff',
    stroke: 'transparent',
    strokeWidth: 0,
    radius: 0,
    ...overrides,
  });

  const baseText = (overrides: Partial<CanvasLayer>): CanvasLayer => ({
    id: `st-${Math.random().toString(36).slice(2, 8)}`,
    kind: 'text',
    name: 'Text',
    x: 64,
    y: 120,
    w: W - 128,
    h: 120,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: 'HEADLINE',
    fontFamily: SANS_FONT,
    fontSize: 72,
    fontWeight: 800,
    fontStyle: 'normal',
    textDecoration: 'none',
    textAlign: 'center',
    lineHeight: 1.05,
    letterSpacing: 0,
    color: palette.darkText,
    ...overrides,
  });

  // Subject transform helper
  const subjScale = clamp(params.subjectScale || 1, 0.7, 1.4);
  const subjW = Math.round(W * subjScale);
  const subjH = Math.round(H * subjScale);
  const subjX = Math.round((W - subjW) / 2 + params.subjectOffsetX);
  const subjY = Math.round((H - subjH) / 2 + params.subjectOffsetY);

  switch (templateId) {
    // ------------------------------------------------------------------------
    // 1. Text Behind Subject
    // ------------------------------------------------------------------------
    case 'smart-trend-text-behind': {
      const headlineSize = isSquare ? 220 : isStory ? 260 : 250;
      const headlineY = Math.round(
        clamp(bounds.normTopY * H + H * 0.04, H * 0.12, H * 0.34),
      );
      const layers: CanvasLayer[] = [
        baseImg({
          id: 'st-bg-photo',
          name: 'Background Photo',
          smartRole: 'background-photo',
          src,
          x: 0,
          y: 0,
          w: W,
          h: H,
          fit: 'cover',
        }),
        baseText({
          id: 'st-headline',
          name: 'Behind Subject Headline',
          smartRole: 'headline',
          text: params.headline.toUpperCase(),
          fontFamily: DISPLAY_FONT,
          fontSize: headlineSize,
          fontWeight: 900,
          letterSpacing: 6,
          lineHeight: 0.94,
          color: params.headlineColor,
          x: 32,
          y: headlineY,
          w: W - 64,
          h: Math.round(headlineSize * 1.15),
          shadow: {
            enabled: true,
            color: 'rgba(0, 0, 0, 0.24)',
            blur: 28,
            offsetX: 0,
            offsetY: 10,
          },
        }),
        baseImg({
          id: 'st-cutout',
          name: 'Subject Cutout PNG',
          smartRole: 'subject-cutout',
          src: cutout,
          x: subjX,
          y: subjY,
          w: subjW,
          h: subjH,
          fit: 'cover',
          featherBottom: params.featherBottom,
        }),
        baseShape({
          id: 'st-vignette',
          name: 'Bottom Vignette',
          smartRole: 'vignette',
          x: 0,
          y: Math.round(H * 0.66),
          w: W,
          h: Math.round(H * 0.34),
          fill: 'rgba(10, 12, 18, 0)',
          fillEnd: 'rgba(10, 12, 18, 0.74)',
          fillGradientAngle: 180,
        }),
        baseText({
          id: 'st-subhead',
          name: 'Editorial Subhead',
          smartRole: 'subhead',
          text: params.subhead,
          fontFamily: MONO_FONT,
          fontSize: isSquare ? 22 : 24,
          fontWeight: 600,
          letterSpacing: 5,
          color: '#f8fafc',
          x: 64,
          y: Math.round(H - 104 * scaleY),
          w: W - 128,
          h: 48,
        }),
      ];

      return {
        id: pageId,
        name: 'Text Behind Subject',
        width: W,
        height: H,
        background: {
          mode: 'solid',
          colorA: '#0f172a',
          colorB: '#0f172a',
          angle: 180,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      };
    }

    // ------------------------------------------------------------------------
    // 2. Vertical Strip Cutout
    // ------------------------------------------------------------------------
    case 'smart-trend-vertical-strip': {
      const bgColor = params.bgColor || '#ffffff';
      const lowerInk =
        params.headlineColor ||
        getContrastTextColor(bgColor, palette.darkText, palette.lightText);

      // Typography zone anchored in the lower editorial area
      const headlineFontSize = isSquare ? 80 : isStory ? 104 : 96;
      const headlineH = isSquare ? 100 : isStory ? 132 : 118;
      const headlineY = Math.round(H * (isSquare ? 0.76 : isStory ? 0.785 : 0.775));
      const subheadY = headlineY + headlineH + Math.round(14 * scaleY);
      const subheadH = 44;

      // Single framed vertical photo strip clamped cleanly above Headline + Subhead
      const stripW = Math.round((W * clamp(params.stripSizePct, 14, 48)) / 100);
      const stripX = Math.round((W - stripW) / 2);
      const stripY = Math.round(H * 0.065);
      const clearanceGap = Math.round(H * 0.045);
      const stripBottom = Math.max(stripY + Math.round(H * 0.42), headlineY - clearanceGap);
      const stripH = stripBottom - stripY;

      // Crisp editorial bounds: Feather Fade 0..24% (within strip), Blur 0..6px
      const clampedFeather = clamp(params.featherBottom, 0, 24);
      const clampedBlur = clamp(params.blurStrength, 0, 6);

      // Aspect-matched cropRect centered on subject with vertical headroom so head/shoulders
      // are never sliced awkwardly at the top edge in either DOM preview or Canvas2D export.
      const imgW = analysis.width || 1080;
      const imgH = analysis.height || 1350;
      const imgAspect = imgW / Math.max(1, imgH);
      const stripAspect = stripW / Math.max(1, stripH);
      const normCenterX = clamp(bounds.normCenterX, 0.18, 0.82);
      const normTopY = clamp(bounds.normTopY, 0, 0.65);
      const normH = clamp(bounds.normH, 0.25, 1);

      let stripCrop: NormalizedCropRect;
      if (stripAspect < imgAspect) {
        const crW = clamp(stripAspect / imgAspect, 0.12, 1);
        const crX = clamp(normCenterX - crW / 2, 0, Math.max(0, 1 - crW));
        stripCrop = { x: crX, y: 0, w: crW, h: 1 };
      } else {
        const crH = clamp(imgAspect / stripAspect, 0.2, 1);
        const idealTop = Math.max(0, normTopY - 0.08);
        const subjectMidY = normTopY + normH * 0.45;
        const crY = clamp(Math.min(subjectMidY - crH / 2, idealTop), 0, Math.max(0, 1 - crH));
        stripCrop = { x: 0, y: crY, w: 1, h: crH };
      }

      const layers: CanvasLayer[] = [
        baseImg({
          id: 'st-vertical-strip',
          name: 'Framed Vertical Photo Strip',
          smartRole: 'strip',
          src,
          x: stripX,
          y: stripY,
          w: stripW,
          h: stripH,
          fit: 'cover',
          cropRect: stripCrop,
          featherBottom: clampedFeather,
          filters: {
            ...DEFAULT_FILTERS,
            blur: clampedBlur,
          },
        }),
      ];

      // Optional AI cutout subject popping cleanly out of the vertical strip
      // (skip when only an edge-fallback vignette is available so background halos never bleed outside the strip)
      const hasRealCutout = Boolean(
        analysis.cutoutEngine === 'onnx-wasm' &&
          analysis.cutoutDataUrl &&
          analysis.cutoutDataUrl !== analysis.sourceDataUrl,
      );
      if (hasRealCutout) {
        const cutoutImgW = analysis.cutoutWidth || imgW;
        const cutoutImgH = analysis.cutoutHeight || imgH;
        const cutoutAspect = cutoutImgW / Math.max(1, cutoutImgH);
        const topSafeY = Math.max(20, Math.round(H * 0.03));

        const maxCutoutH = Math.min(stripH * 0.96 * subjScale, stripBottom - topSafeY);
        const maxCutoutW = W * 0.86 * subjScale;
        const cutoutH = Math.round(
          Math.min(maxCutoutH, maxCutoutW / Math.max(0.25, cutoutAspect)),
        );
        const cutoutW = Math.round(cutoutH * cutoutAspect);
        const cutoutX = Math.round(W / 2 - normCenterX * cutoutW + params.subjectOffsetX);

        const normBottom = clamp(normTopY + normH, normTopY + 0.2, 1);
        const visTopOffset = normTopY * cutoutH;
        const visCenterOffset = (normTopY + normH * 0.5) * cutoutH;
        const stripCenterY = stripY + stripH / 2;
        const idealCutoutY =
          normBottom >= 0.9
            ? stripBottom - cutoutH
            : Math.round(stripCenterY - visCenterOffset);
        const minYForHead = Math.round(topSafeY - visTopOffset);
        const maxYForClearance = stripBottom - cutoutH;
        const baseCutoutY =
          minYForHead <= maxYForClearance
            ? clamp(idealCutoutY, minYForHead, maxYForClearance)
            : maxYForClearance;
        const cutoutY = Math.round(baseCutoutY + params.subjectOffsetY);

        layers.push(
          baseImg({
            id: 'st-cutout',
            name: 'Feathered Subject Cutout',
            smartRole: 'subject-cutout',
            src: cutout,
            x: cutoutX,
            y: cutoutY,
            w: cutoutW,
            h: cutoutH,
            fit: 'contain',
            featherBottom: clampedFeather,
          }),
        );
      }

      layers.push(
        baseText({
          id: 'st-headline',
          name: 'Bold Editorial Title',
          smartRole: 'headline',
          text: params.headline.toUpperCase(),
          fontFamily: SANS_FONT,
          fontSize: headlineFontSize,
          fontWeight: 900,
          letterSpacing: 12,
          color: lowerInk,
          x: 48,
          y: headlineY,
          w: W - 96,
          h: headlineH,
        }),
        baseText({
          id: 'st-subhead',
          name: 'Tracked Subhead',
          smartRole: 'subhead',
          text: params.subhead,
          fontFamily: MONO_FONT,
          fontSize: 22,
          fontWeight: 600,
          letterSpacing: 6,
          color: params.accentColor,
          x: 64,
          y: subheadY,
          w: W - 128,
          h: subheadH,
        }),
      );

      return {
        id: pageId,
        name: 'Vertical Strip Cutout',
        width: W,
        height: H,
        background: {
          mode: 'solid',
          colorA: bgColor,
          colorB: bgColor,
          angle: 180,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      };
    }

    // ------------------------------------------------------------------------
    // 3. Horizontal Band Cutout
    // ------------------------------------------------------------------------
    case 'smart-trend-horizontal-band': {
      const topH = Math.round(H * 0.48);
      const bandH = Math.round(H * clamp(params.stripSizePct, 10, 38) / 100);
      const bandW = Math.round(W * 0.86);
      const bandX = Math.round((W - bandW) / 2);
      const bandY = Math.round(topH - bandH * 0.36);
      const lowerBg = params.bgColor || '#f7f6f3';
      const lowerInk = getContrastTextColor(lowerBg, palette.darkText, palette.lightText);

      const cutoutH = Math.round(H * 0.66 * subjScale);
      const cutoutW = Math.round(W * 0.8 * subjScale);
      const cutoutX = Math.round((W - cutoutW) / 2 + params.subjectOffsetX);
      const cutoutY = Math.round(H * 0.11 + params.subjectOffsetY);

      const layers: CanvasLayer[] = [
        baseShape({
          id: 'st-lower-bg',
          name: 'Bottom Paper Canvas',
          smartRole: 'backdrop-panel',
          x: 0,
          y: topH,
          w: W,
          h: H - topH,
          fill: lowerBg,
        }),
        baseImg({
          id: 'st-top-photo',
          name: 'Top 48% Original Photo',
          smartRole: 'background-photo',
          src,
          x: 0,
          y: 0,
          w: W,
          h: topH,
          fit: 'cover',
        }),
        baseImg({
          id: 'st-horizon-band',
          name: 'Horizontal Horizon Band',
          smartRole: 'band',
          src,
          x: bandX,
          y: bandY,
          w: bandW,
          h: bandH,
          fit: 'cover',
          radius: params.clipMask === 'none' ? 12 : 0,
          clipMask: params.clipMask,
          cropRect: { x: 0.05, y: 0.34, w: 0.9, h: 0.32 },
          filters: {
            ...DEFAULT_FILTERS,
            blur: params.blurStrength,
            contrast: 106,
          },
          shadow: {
            enabled: true,
            color: 'rgba(15, 23, 42, 0.16)',
            blur: 24,
            offsetX: 0,
            offsetY: 10,
          },
        }),
        baseImg({
          id: 'st-cutout',
          name: 'Feathered Subject Cutout',
          smartRole: 'subject-cutout',
          src: cutout,
          x: cutoutX,
          y: cutoutY,
          w: cutoutW,
          h: cutoutH,
          fit: 'contain',
          featherBottom: params.featherBottom,
        }),
        baseShape({
          id: 'st-accent-rule',
          name: 'Horizon Accent Line',
          smartRole: 'accent-shape',
          shapeType: 'line',
          x: Math.round(W * 0.4),
          y: Math.round(H * 0.77),
          w: Math.round(W * 0.2),
          h: 8,
          fill: params.accentColor,
          stroke: params.accentColor,
          strokeWidth: 3,
        }),
        baseText({
          id: 'st-headline',
          name: 'Editorial Title',
          smartRole: 'headline',
          text: params.headline.toUpperCase(),
          fontFamily: SERIF_FONT,
          fontSize: isSquare ? 72 : 84,
          fontWeight: 700,
          letterSpacing: 6,
          color: lowerInk,
          x: 64,
          y: Math.round(H * 0.8),
          w: W - 128,
          h: 104,
        }),
        baseText({
          id: 'st-subhead',
          name: 'Tracked Subhead',
          smartRole: 'subhead',
          text: params.subhead,
          fontFamily: MONO_FONT,
          fontSize: 20,
          fontWeight: 500,
          letterSpacing: 5,
          color: lowerInk,
          opacity: 0.72,
          x: 64,
          y: Math.round(H * 0.895),
          w: W - 128,
          h: 42,
        }),
      ];

      return {
        id: pageId,
        name: 'Horizontal Band Cutout',
        width: W,
        height: H,
        background: {
          mode: 'solid',
          colorA: lowerBg,
          colorB: lowerBg,
          angle: 180,
          texture: 'paper',
          textureOpacity: 0.08,
        },
        layers,
      };
    }

    // ------------------------------------------------------------------------
    // 4. Ambient Glass Polaroid
    // ------------------------------------------------------------------------
    case 'smart-trend-glass-polaroid': {
      const cardW = Math.round(W * (isSquare ? 0.74 : 0.78));
      const cardH = Math.round(H * (isSquare ? 0.78 : isStory ? 0.62 : 0.72));
      const cardX = Math.round((W - cardW) / 2);
      const cardY = Math.round((H - cardH) / 2);
      const innerPad = 32;
      const photoW = cardW - innerPad * 2;
      const photoH = Math.round(cardH * 0.74);

      const layers: CanvasLayer[] = [
        baseImg({
          id: 'st-ambient-bg',
          name: 'Ambient Blurred Photo',
          smartRole: 'background-photo',
          src,
          x: -40,
          y: -40,
          w: W + 80,
          h: H + 80,
          fit: 'cover',
          filters: {
            brightness: 82,
            contrast: 108,
            saturation: 128,
            blur: params.blurStrength,
          },
        }),
        baseShape({
          id: 'st-glass-card',
          name: 'Frosted Polaroid Card',
          smartRole: 'card-frame',
          x: cardX,
          y: cardY,
          w: cardW,
          h: cardH,
          radius: 30,
          fill: 'rgba(255, 255, 255, 0.9)',
          stroke: 'rgba(255, 255, 255, 0.95)',
          strokeWidth: 2,
          shadow: {
            enabled: true,
            color: 'rgba(15, 23, 42, 0.34)',
            blur: 52,
            offsetX: 0,
            offsetY: 26,
          },
        }),
        baseImg({
          id: 'st-polaroid-photo',
          name: 'Sharp Polaroid Photo',
          smartRole: 'card-photo',
          src,
          x: cardX + innerPad,
          y: cardY + innerPad,
          w: photoW,
          h: photoH,
          fit: 'cover',
          radius: 18,
          grainOpacity: params.grainOpacity,
        }),
        baseText({
          id: 'st-headline',
          name: 'Film Caption',
          smartRole: 'headline',
          text: params.headline,
          fontFamily: SERIF_FONT,
          fontStyle: 'italic',
          fontSize: isSquare ? 38 : 44,
          fontWeight: 600,
          textAlign: 'left',
          color: '#18181b',
          x: cardX + innerPad + 6,
          y: cardY + innerPad + photoH + 28,
          w: photoW - 12,
          h: 64,
        }),
        baseText({
          id: 'st-date',
          name: 'Editable Film Date',
          smartRole: 'date',
          text: `${params.dateText}   •   ${params.subhead}`,
          fontFamily: MONO_FONT,
          fontSize: 19,
          fontWeight: 500,
          letterSpacing: 3,
          textAlign: 'left',
          color: '#52525b',
          x: cardX + innerPad + 6,
          y: cardY + cardH - 56,
          w: photoW - 12,
          h: 36,
        }),
      ];

      return {
        id: pageId,
        name: 'Ambient Glass Polaroid',
        width: W,
        height: H,
        background: {
          mode: 'solid',
          colorA: '#0f172a',
          colorB: '#1e293b',
          angle: 135,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      };
    }

    // ------------------------------------------------------------------------
    // 5. Torn Paper Editorial
    // ------------------------------------------------------------------------
    case 'smart-trend-torn-paper': {
      const paperBg = params.bgColor || '#f5f2eb';
      const ink = getContrastTextColor(paperBg, palette.darkText, palette.lightText);
      const photoW = Math.round(W * 0.8);
      const photoH = Math.round(H * (isSquare ? 0.62 : 0.64));
      const photoX = Math.round((W - photoW) / 2);
      const photoY = Math.round(H * 0.11);

      const layers: CanvasLayer[] = [
        baseText({
          id: 'st-subhead',
          name: 'Editorial Kicker',
          smartRole: 'subhead',
          text: params.subhead,
          fontFamily: MONO_FONT,
          fontSize: 20,
          fontWeight: 600,
          letterSpacing: 5,
          color: params.accentColor,
          x: 64,
          y: Math.round(H * 0.05),
          w: W - 128,
          h: 36,
        }),
        baseImg({
          id: 'st-torn-photo',
          name: 'Torn Paper Masked Photo',
          smartRole: 'background-photo',
          src,
          x: photoX,
          y: photoY,
          w: photoW,
          h: photoH,
          fit: 'cover',
          clipMask: params.clipMask === 'none' ? 'torn-paper' : params.clipMask,
          grainOpacity: params.grainOpacity,
          shadow: {
            enabled: true,
            color: 'rgba(28, 25, 23, 0.28)',
            blur: 32,
            offsetX: 0,
            offsetY: 16,
          },
        }),
        baseShape({
          id: 'st-divider',
          name: 'Editorial Rule',
          smartRole: 'accent-shape',
          shapeType: 'line',
          x: Math.round(W * 0.42),
          y: Math.round(photoY + photoH + 34 * scaleY),
          w: Math.round(W * 0.16),
          h: 6,
          fill: params.accentColor,
          stroke: params.accentColor,
          strokeWidth: 2,
        }),
        baseText({
          id: 'st-headline',
          name: 'Editorial Serif Caption',
          smartRole: 'headline',
          text: params.headline,
          fontFamily: SERIF_FONT,
          fontStyle: 'italic',
          fontSize: isSquare ? 56 : 64,
          fontWeight: 600,
          lineHeight: 1.15,
          color: ink,
          x: 84,
          y: Math.round(photoY + photoH + 58 * scaleY),
          w: W - 168,
          h: 150,
        }),
      ];

      return {
        id: pageId,
        name: 'Torn Paper Editorial',
        width: W,
        height: H,
        background: {
          mode: 'solid',
          colorA: paperBg,
          colorB: paperBg,
          angle: 180,
          texture: 'paper',
          textureOpacity: 0.24,
        },
        layers,
      };
    }

    // ------------------------------------------------------------------------
    // 6. Swiss Grid Poster
    // ------------------------------------------------------------------------
    case 'smart-trend-swiss-grid': {
      const bg = params.bgColor || palette.mutedBg;
      const ink = getContrastTextColor(bg, palette.darkText, palette.lightText);
      const margin = 52;
      const innerW = W - margin * 2;
      const innerH = H - margin * 2;
      const headerH = Math.round(innerH * 0.24);
      const footerH = Math.round(innerH * 0.16);
      const photoY = margin + headerH + 22;
      const photoH = innerH - headerH - footerH - 44;

      const layers: CanvasLayer[] = [
        baseShape({
          id: 'st-swiss-border',
          name: 'Hairline Poster Frame',
          smartRole: 'frame-border',
          x: margin,
          y: margin,
          w: innerW,
          h: innerH,
          fill: 'transparent',
          stroke: ink,
          strokeWidth: 2,
        }),
        baseShape({
          id: 'st-swiss-rule-top',
          name: 'Top Grid Divider',
          smartRole: 'grid-rule',
          shapeType: 'line',
          x: margin,
          y: margin + headerH,
          w: innerW,
          h: 4,
          fill: ink,
          stroke: ink,
          strokeWidth: 2,
        }),
        baseShape({
          id: 'st-swiss-rule-bot',
          name: 'Bottom Grid Divider',
          smartRole: 'grid-rule',
          shapeType: 'line',
          x: margin,
          y: margin + innerH - footerH,
          w: innerW,
          h: 4,
          fill: ink,
          stroke: ink,
          strokeWidth: 2,
        }),
        baseText({
          id: 'st-index',
          name: 'Oversized Index',
          smartRole: 'index',
          text: params.indexText || '01',
          fontFamily: GROTESK_FONT,
          fontSize: isSquare ? 156 : 196,
          fontWeight: 900,
          letterSpacing: -8,
          lineHeight: 0.9,
          textAlign: 'left',
          color: params.accentColor,
          x: margin + 24,
          y: margin + 16,
          w: Math.round(innerW * 0.45),
          h: headerH - 20,
        }),
        baseText({
          id: 'st-headline',
          name: 'Swiss Corner Headline',
          smartRole: 'headline',
          text: params.headline.toUpperCase(),
          fontFamily: GROTESK_FONT,
          fontSize: isSquare ? 46 : 54,
          fontWeight: 800,
          letterSpacing: -1,
          lineHeight: 1.05,
          textAlign: 'right',
          color: ink,
          x: margin + Math.round(innerW * 0.42),
          y: margin + 32,
          w: Math.round(innerW * 0.54),
          h: headerH - 40,
        }),
        baseImg({
          id: 'st-swiss-photo',
          name: 'Framed Swiss Photo',
          smartRole: 'background-photo',
          src,
          x: margin + 22,
          y: photoY,
          w: innerW - 44,
          h: photoH,
          fit: 'cover',
        }),
        baseText({
          id: 'st-subhead',
          name: 'Footer Corner Meta',
          smartRole: 'subhead',
          text: params.subhead,
          fontFamily: MONO_FONT,
          fontSize: 22,
          fontWeight: 600,
          letterSpacing: 3,
          textAlign: 'left',
          color: ink,
          x: margin + 24,
          y: margin + innerH - footerH + Math.round(footerH * 0.36),
          w: Math.round(innerW * 0.68),
          h: 48,
        }),
        baseText({
          id: 'st-swiss-tag',
          name: 'Grid Year Stamp',
          smartRole: 'date',
          text: 'SWISS / 26',
          fontFamily: MONO_FONT,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: 3,
          textAlign: 'right',
          color: params.accentColor,
          x: margin + Math.round(innerW * 0.68),
          y: margin + innerH - footerH + Math.round(footerH * 0.36),
          w: Math.round(innerW * 0.28),
          h: 48,
        }),
      ];

      return {
        id: pageId,
        name: 'Swiss Grid Poster',
        width: W,
        height: H,
        background: {
          mode: 'solid',
          colorA: bg,
          colorB: bg,
          angle: 180,
          texture: 'grid',
          textureOpacity: 0.06,
        },
        layers,
      };
    }

    // ------------------------------------------------------------------------
    // 7. Ghost Echo Portrait
    // ------------------------------------------------------------------------
    case 'smart-trend-ghost-echo': {
      const bg = params.bgColor || palette.mutedBg;
      const ink = getContrastTextColor(bg, palette.darkText, palette.lightText);
      const echoScale = clamp(params.echoScale || 1.28, 1.05, 1.55);
      const echoW = Math.round(W * 0.86 * echoScale);
      const echoH = Math.round(H * 0.82 * echoScale);
      const echoX = Math.round((W - echoW) / 2 - 24 + params.subjectOffsetX * 0.45);
      const echoY = Math.round(H * 0.06 + params.subjectOffsetY * 0.45);

      const fgW = Math.round(W * 0.82 * subjScale);
      const fgH = Math.round(H * 0.78 * subjScale);
      const fgX = Math.round((W - fgW) / 2 + params.subjectOffsetX);
      const fgY = Math.round(H * 0.16 + params.subjectOffsetY);

      const layers: CanvasLayer[] = [
        baseShape({
          id: 'st-echo-orb',
          name: 'Palette Aura Orb',
          smartRole: 'accent-shape',
          shapeType: 'circle',
          x: Math.round(W * 0.14),
          y: Math.round(H * 0.12),
          w: Math.round(W * 0.72),
          h: Math.round(W * 0.72),
          fill: params.accentColor,
          opacity: 0.16,
          layerBlur: 44,
        }),
        baseImg({
          id: 'st-ghost-echo',
          name: 'Ghost Echo Cutout (25%)',
          smartRole: 'echo-cutout',
          src: cutout,
          x: echoX,
          y: echoY,
          w: echoW,
          h: echoH,
          fit: 'contain',
          opacity: clamp(params.echoOpacity, 0.08, 0.6),
          filters: {
            brightness: 105,
            contrast: 112,
            saturation: 0,
            blur: 1,
          },
          featherBottom: Math.max(18, params.featherBottom),
        }),
        baseImg({
          id: 'st-cutout',
          name: 'Subject Foreground Cutout',
          smartRole: 'subject-cutout',
          src: cutout,
          x: fgX,
          y: fgY,
          w: fgW,
          h: fgH,
          fit: 'contain',
          featherBottom: params.featherBottom,
          shadow: {
            enabled: true,
            color: 'rgba(15, 23, 42, 0.22)',
            blur: 36,
            offsetX: 0,
            offsetY: 16,
          },
        }),
        baseText({
          id: 'st-headline',
          name: 'Editorial Headline',
          smartRole: 'headline',
          text: params.headline.toUpperCase(),
          fontFamily: DISPLAY_FONT,
          fontSize: isSquare ? 112 : 132,
          fontWeight: 900,
          letterSpacing: 10,
          color: ink,
          x: 48,
          y: Math.round(H * 0.045),
          w: W - 96,
          h: 140,
        }),
        baseText({
          id: 'st-subhead',
          name: 'Tracked Subhead',
          smartRole: 'subhead',
          text: params.subhead,
          fontFamily: MONO_FONT,
          fontSize: 21,
          fontWeight: 600,
          letterSpacing: 6,
          color: params.accentColor,
          x: 64,
          y: Math.round(H - 86 * scaleY),
          w: W - 128,
          h: 42,
        }),
      ];

      return {
        id: pageId,
        name: 'Ghost Echo Portrait',
        width: W,
        height: H,
        background: {
          mode: 'linear',
          colorA: bg,
          colorB: palette.dominant,
          angle: 165,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      };
    }

    // ------------------------------------------------------------------------
    // 8. Auto-Bento 3-Frame
    // ------------------------------------------------------------------------
    case 'smart-trend-auto-bento': {
      const bg = params.bgColor || palette.mutedBg;
      const ink = getContrastTextColor(bg, palette.darkText, palette.lightText);
      const pad = 44;
      const gap = 22;
      const headerSpace = Math.round(112 * scaleY);
      const footerSpace = Math.round(78 * scaleY);
      const gridW = W - pad * 2;
      const gridH = H - pad * 2 - headerSpace - footerSpace;
      const topH = Math.round(gridH * 0.54);
      const botY = pad + headerSpace + topH + gap;
      const botH = gridH - topH - gap;
      const halfW = Math.round((gridW - gap) / 2);

      const crops = computeBentoCrops(bounds);
      const cardRadius = 28;
      const cardShadow = {
        enabled: true,
        color: 'rgba(15, 23, 42, 0.14)',
        blur: 24,
        offsetX: 0,
        offsetY: 10,
      };

      const layers: CanvasLayer[] = [
        baseText({
          id: 'st-headline',
          name: 'Bento Title',
          smartRole: 'headline',
          text: params.headline.toUpperCase(),
          fontFamily: SANS_FONT,
          fontSize: isSquare ? 48 : 56,
          fontWeight: 800,
          letterSpacing: 4,
          textAlign: 'left',
          color: ink,
          x: pad,
          y: pad + 10,
          w: Math.round(gridW * 0.72),
          h: 72,
        }),
        baseShape({
          id: 'st-bento-pill',
          name: 'Accent Pill',
          smartRole: 'accent-shape',
          shapeType: 'pill',
          x: W - pad - 156,
          y: pad + 18,
          w: 156,
          h: 48,
          fill: params.accentColor,
        }),
        baseText({
          id: 'st-bento-badge',
          name: 'Frame Count Badge',
          smartRole: 'badge',
          text: '3 FRAMES',
          fontFamily: MONO_FONT,
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: 2,
          color: getContrastTextColor(params.accentColor, '#0f172a', '#ffffff'),
          x: W - pad - 156,
          y: pad + 31,
          w: 156,
          h: 28,
        }),
        // Frame 1: Wide original
        baseImg({
          id: 'st-bento-wide',
          name: 'Frame 1 — Wide Original',
          smartRole: 'bento-wide',
          src,
          x: pad,
          y: pad + headerSpace,
          w: gridW,
          h: topH,
          radius: cardRadius,
          fit: 'cover',
          cropRect: crops.wide,
          grainOpacity: params.grainOpacity,
          shadow: cardShadow,
        }),
        // Frame 2: Medium subject crop (from Subject Bounds)
        baseImg({
          id: 'st-bento-medium',
          name: 'Frame 2 — Medium Subject Crop',
          smartRole: 'bento-medium',
          src,
          x: pad,
          y: botY,
          w: halfW,
          h: botH,
          radius: cardRadius,
          fit: 'cover',
          cropRect: crops.medium,
          grainOpacity: params.grainOpacity,
          shadow: cardShadow,
        }),
        // Frame 3: Tight upper-body crop (from Subject Bounds)
        baseImg({
          id: 'st-bento-tight',
          name: 'Frame 3 — Tight Upper-Body Crop',
          smartRole: 'bento-tight',
          src,
          x: pad + halfW + gap,
          y: botY,
          w: gridW - halfW - gap,
          h: botH,
          radius: cardRadius,
          fit: 'cover',
          cropRect: crops.tight,
          grainOpacity: params.grainOpacity,
          shadow: cardShadow,
        }),
        baseText({
          id: 'st-subhead',
          name: 'Bento Footer Caption',
          smartRole: 'subhead',
          text: params.subhead,
          fontFamily: MONO_FONT,
          fontSize: 20,
          fontWeight: 600,
          letterSpacing: 4,
          textAlign: 'left',
          color: ink,
          opacity: 0.76,
          x: pad,
          y: H - pad - 34,
          w: gridW,
          h: 36,
        }),
      ];

      return {
        id: pageId,
        name: 'Auto-Bento 3-Frame',
        width: W,
        height: H,
        background: {
          mode: 'solid',
          colorA: bg,
          colorB: bg,
          angle: 180,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      };
    }
  }
}

// ============================================================
// Clean Sidebar "After" Preview SVG Thumbnails (4:5 ratio)
// ============================================================

export function buildSmartTrendThumbSvg(id: SmartTrendTemplateId): string {
  const personSilhouette = (x: number, y: number, scale: number, fill = '#18181b', opacity = 1) =>
    `<g transform="translate(${x} ${y}) scale(${scale})" opacity="${opacity}">
      <ellipse cx="0" cy="-38" rx="18" ry="20" fill="${fill}"/>
      <path d="M-42 64 C-40 10 -24 -8 0 -8 C24 -8 40 10 42 64 Z" fill="${fill}"/>
    </g>`;

  switch (id) {
    case 'smart-trend-text-behind':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <defs>
          <linearGradient id="tb-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#3b6ea5"/>
            <stop offset="65%" stop-color="#d4a373"/>
            <stop offset="100%" stop-color="#1e293b"/>
          </linearGradient>
        </defs>
        <rect width="240" height="300" fill="url(#tb-bg)"/>
        <text x="120" y="138" text-anchor="middle" font-family="Impact, sans-serif" font-size="60" font-weight="900" fill="#ffffff" letter-spacing="3">BEYOND</text>
        ${personSilhouette(120, 210, 1.45, '#0f172a', 1)}
        <rect y="220" width="240" height="80" fill="url(#tb-bg)" opacity="0.45"/>
        <text x="120" y="280" text-anchor="middle" font-family="monospace" font-size="9" fill="#f8fafc" letter-spacing="2">AUTUMN EDITORIAL</text>
      </svg>`;

    case 'smart-trend-vertical-strip':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <defs>
          <linearGradient id="vs-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#3b82f6"/>
            <stop offset="86%" stop-color="#93c5fd" stop-opacity="1"/>
            <stop offset="100%" stop-color="#93c5fd" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="vs-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="84%" stop-color="#1e293b" stop-opacity="1"/>
            <stop offset="100%" stop-color="#1e293b" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <rect width="240" height="300" fill="#ffffff"/>
        <rect x="76" y="20" width="88" height="196" fill="url(#vs-sky)"/>
        ${personSilhouette(120, 142, 1.15, 'url(#vs-fade)', 1)}
        <text x="120" y="248" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="900" fill="#0f172a" letter-spacing="4">STILLNESS</text>
        <text x="120" y="270" text-anchor="middle" font-family="monospace" font-size="8" fill="#c2410c" letter-spacing="2">COASTAL ARCHIVE</text>
      </svg>`;

    case 'smart-trend-horizontal-band':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <defs>
          <linearGradient id="hb-sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#475569"/>
            <stop offset="100%" stop-color="#cbd5e1"/>
          </linearGradient>
        </defs>
        <rect width="240" height="300" fill="#f7f6f3"/>
        <rect width="240" height="144" fill="url(#hb-sky)"/>
        <polygon points="18,128 222,116 222,180 18,192" fill="#94a3b8" opacity="0.88"/>
        ${personSilhouette(120, 162, 1.12, '#0f172a', 0.96)}
        <line x1="94" y1="232" x2="146" y2="232" stroke="#c2410c" stroke-width="2"/>
        <text x="120" y="256" text-anchor="middle" font-family="Georgia, serif" font-size="21" font-weight="700" fill="#111827" letter-spacing="2">HORIZON</text>
        <text x="120" y="276" text-anchor="middle" font-family="monospace" font-size="8" fill="#64748b" letter-spacing="2">FIELD NOTES</text>
      </svg>`;

    case 'smart-trend-glass-polaroid':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <defs>
          <linearGradient id="gp-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1e3a5f"/>
            <stop offset="50%" stop-color="#b45309"/>
            <stop offset="100%" stop-color="#1e293b"/>
          </linearGradient>
        </defs>
        <rect width="240" height="300" fill="url(#gp-bg)"/>
        <rect x="28" y="38" width="184" height="224" rx="14" fill="rgba(255,255,255,0.92)"/>
        <rect x="40" y="50" width="160" height="156" rx="8" fill="#64748b"/>
        ${personSilhouette(120, 166, 0.9, '#1e293b', 0.95)}
        <text x="44" y="228" font-family="Georgia, serif" font-style="italic" font-size="13" fill="#18181b">Golden Hour, Coast</text>
        <text x="44" y="246" font-family="monospace" font-size="7.5" fill="#71717a" letter-spacing="1">DEC 28, 2026 • 35MM</text>
      </svg>`;

    case 'smart-trend-torn-paper':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <rect width="240" height="300" fill="#f5f2eb"/>
        <text x="120" y="24" text-anchor="middle" font-family="monospace" font-size="7.5" fill="#c2410c" letter-spacing="2">MONOCHROME JOURNAL</text>
        <polygon points="30,42 54,37 82,43 114,38 148,43 182,37 210,42 213,92 208,142 213,190 209,224 178,229 144,223 108,229 72,223 32,228 28,180 32,120" fill="#475569"/>
        ${personSilhouette(120, 178, 1.0, '#0f172a', 0.92)}
        <line x1="100" y1="244" x2="140" y2="244" stroke="#c2410c" stroke-width="1.5"/>
        <text x="120" y="268" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="16" fill="#1c1917">Quiet Luxury</text>
      </svg>`;

    case 'smart-trend-swiss-grid':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <rect width="240" height="300" fill="#e9e5dc"/>
        <rect x="14" y="14" width="212" height="272" fill="none" stroke="#111827" stroke-width="1.5"/>
        <line x1="14" y1="80" x2="226" y2="80" stroke="#111827" stroke-width="1.5"/>
        <line x1="14" y1="244" x2="226" y2="244" stroke="#111827" stroke-width="1.5"/>
        <text x="22" y="68" font-family="Helvetica, sans-serif" font-size="52" font-weight="900" fill="#c2410c">01</text>
        <text x="218" y="46" text-anchor="end" font-family="Helvetica, sans-serif" font-size="13" font-weight="800" fill="#111827">FORM &amp;</text>
        <text x="218" y="63" text-anchor="end" font-family="Helvetica, sans-serif" font-size="13" font-weight="800" fill="#111827">LIGHT</text>
        <rect x="22" y="88" width="196" height="148" fill="#64748b"/>
        ${personSilhouette(120, 188, 0.9, '#0f172a', 0.95)}
        <text x="22" y="268" font-family="monospace" font-size="8" fill="#111827">ZURICH / 2026</text>
        <text x="218" y="268" text-anchor="end" font-family="monospace" font-size="8" font-weight="700" fill="#c2410c">SWISS</text>
      </svg>`;

    case 'smart-trend-ghost-echo':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <defs>
          <linearGradient id="ge-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#e7e2d9"/>
            <stop offset="100%" stop-color="#64748b"/>
          </linearGradient>
        </defs>
        <rect width="240" height="300" fill="url(#ge-bg)"/>
        <text x="120" y="42" text-anchor="middle" font-family="Impact, sans-serif" font-size="28" fill="#0f172a" letter-spacing="3">AFTERIMAGE</text>
        ${personSilhouette(112, 186, 1.55, '#334155', 0.25)}
        ${personSilhouette(124, 204, 1.15, '#0f172a', 1)}
        <text x="120" y="282" text-anchor="middle" font-family="monospace" font-size="8" fill="#f8fafc" letter-spacing="2">PORTRAIT SERIES • 07</text>
      </svg>`;

    case 'smart-trend-auto-bento':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">
        <rect width="240" height="300" fill="#edeae2"/>
        <text x="16" y="34" font-family="sans-serif" font-size="13" font-weight="800" fill="#111827" letter-spacing="1">THREE FRAMES</text>
        <rect x="174" y="20" width="50" height="18" rx="9" fill="#c2410c"/>
        <text x="199" y="32" text-anchor="middle" font-family="monospace" font-size="7" font-weight="700" fill="#ffffff">3-UP</text>
        <rect x="16" y="48" width="208" height="118" rx="12" fill="#64748b"/>
        ${personSilhouette(120, 134, 0.72, '#0f172a', 0.9)}
        <rect x="16" y="176" width="99" height="94" rx="12" fill="#475569"/>
        ${personSilhouette(65, 240, 0.68, '#0f172a', 0.95)}
        <rect x="125" y="176" width="99" height="94" rx="12" fill="#334155"/>
        ${personSilhouette(175, 260, 1.05, '#0f172a', 0.95)}
        <text x="16" y="287" font-family="monospace" font-size="7.5" fill="#475569" letter-spacing="1">CURATED FRAME STUDY</text>
      </svg>`;
  }
}

export function getSmartTrendThumbDataUrl(id: SmartTrendTemplateId): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildSmartTrendThumbSvg(id))}`;
}

// ============================================================
// R2 Templates Schema Export (Clean JSON for all 8 templates)
// ============================================================

export interface R2SmartTrendExportBundle {
  schemaVersion: 2;
  generatedAt: string;
  entries: TemplateCatalogEntry[];
  items: Record<
    string,
    {
      id: string;
      title: string;
      category: string;
      width: number;
      height: number;
      source: string;
      smartTrendTemplateId: SmartTrendTemplateId;
      document: CanvasDocument;
    }
  >;
}

const DEFAULT_SAMPLE_ANALYSIS: SmartPhotoAnalysis = {
  imageId: 'sample-editorial-portrait',
  sourceDataUrl: '{{PHOTO_URL}}',
  width: 1080,
  height: 1350,
  cutoutDataUrl: '{{CUTOUT_PNG_URL}}',
  cutoutWidth: 1080,
  cutoutHeight: 1350,
  cutoutEngine: 'onnx-wasm',
  palette: {
    dominant: '#4a6b8a',
    mutedBg: '#eeebe4',
    accent: '#c2410c',
    darkText: '#14181f',
    lightText: '#faf9f6',
  },
  subjectBounds: {
    x: 216,
    y: 230,
    width: 648,
    height: 1120,
    centerX: 540,
    topY: 230,
    normX: 0.2,
    normY: 0.17,
    normW: 0.6,
    normH: 0.83,
    normCenterX: 0.5,
    normTopY: 0.17,
  },
  analyzedAt: 0,
};

/**
 * Exports all 8 Smart Trend template definitions as clean JSON compatible with
 * the Gleedwave R2 templates catalog (`templates-index.json` + `items/{id}.json`).
 */
export function buildR2SmartTrendExportBundle(
  analysis: SmartPhotoAnalysis = DEFAULT_SAMPLE_ANALYSIS,
): R2SmartTrendExportBundle {
  const entries: TemplateCatalogEntry[] = [];
  const items: R2SmartTrendExportBundle['items'] = {};

  for (const meta of SMART_TREND_TEMPLATES) {
    const params = createDefaultSmartTrendParams(meta.id, analysis.palette, '4:5');
    const page = buildSmartTrendPage(meta.id, analysis, params, `page-${meta.id}`);
    const doc: CanvasDocument = {
      schemaVersion: 2,
      templateId: meta.id,
      templateCategory: meta.category,
      templateMediaType: 'static',
      activePageId: page.id,
      pages: [page],
    };

    entries.push({
      id: meta.id,
      title: meta.name,
      category: meta.category,
      tags: meta.tags,
      tier: 'free',
      aspectRatio: '4:5',
      aspect_ratio: '4:5',
      jsonUrl: `items/${meta.id}.json`,
      thumbUrl: `thumbs/${meta.id}.svg`,
      thumb_url: `thumbs/${meta.id}.svg`,
      file: `items/${meta.id}.json`,
      thumb: `thumbs/${meta.id}.svg`,
      license: 'Gleedwave Studio Smart Trend',
      type: 'static',
      width: 1080,
      height: 1350,
      source: 'Smart Trends',
      accent: analysis.palette.accent,
      bg: params.bgColor,
      ink: analysis.palette.darkText,
      headline: params.headline,
      swatches: [
        analysis.palette.dominant,
        analysis.palette.mutedBg,
        analysis.palette.accent,
        analysis.palette.darkText,
        analysis.palette.lightText,
      ],
      pageCount: 1,
    });

    items[meta.id] = {
      id: meta.id,
      title: meta.name,
      category: meta.category,
      width: 1080,
      height: 1350,
      source: 'Smart Trends',
      smartTrendTemplateId: meta.id,
      document: doc,
    };
  }

  return {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    entries,
    items,
  };
}
