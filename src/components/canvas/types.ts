export type LayerKind = 'text' | 'shape' | 'image' | 'video';

export type ShapeType =
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'hexagon'
  | 'pill'
  | 'line'
  | 'dashed-line'
  | 'arrow-right'
  | 'double-arrow'
  | 'curved-arrow'
  | 'badge-burst'
  | 'frame-browser'
  | 'frame-phone'
  | 'frame-polaroid'
  | 'frame-arch'
  | 'icon-sparkles'
  | 'icon-check'
  | 'icon-play'
  | 'icon-zap'
  | 'icon-globe'
  | 'icon-heart'
  | 'icon-megaphone'
  | 'icon-flame'
  | 'icon-award'
  | 'icon-rocket'
  | 'icon-quote'
  | 'icon-stars5'
  | 'svg-path'
  | 'custom-svg';

export type TextAlign = 'left' | 'center' | 'right';
export type TextDirection = 'auto' | 'ltr' | 'rtl';
export type ImageFit = 'cover' | 'contain' | 'fill';
export type BackgroundMode = 'solid' | 'linear' | 'radial' | 'transparent';
export type BackgroundTexture =
  | 'none'
  | 'dots'
  | 'grid'
  | 'diagonal'
  | 'paper'
  | 'mesh';

export interface LayerShadow {
  enabled: boolean;
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
}

export type ImageClipMask =
  | 'none'
  | 'torn-paper'
  | 'diagonal-slash'
  | 'chevron-band'
  | 'arch';

export interface NormalizedCropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0.05..1
  h: number; // 0.05..1
}

export interface ImageFilters {
  brightness: number; // 0..200, default 100
  contrast: number; // 0..200, default 100
  saturation: number; // 0..200, default 100
  blur: number; // 0..60 px, default 0
}

export type LayerAnimationType =
  | 'none'
  | 'fade'
  | 'slide'
  | 'zoom'
  | 'typewriter'
  | 'ken-burns';

export interface LayerAnimation {
  type: LayerAnimationType;
  durationSec: number;
  delaySec: number;
  direction?: 'up' | 'down' | 'left' | 'right';
}

export interface PageBackgroundVideo {
  url: string;
  loop?: boolean;
  muted?: boolean;
  opacity?: number;
  playbackRate?: number;
}

export type CircularSealRingStyle = 'double' | 'single' | 'dashed' | 'none';

export interface CircularSealBadgeConfig {
  topText: string;
  bottomText: string;
  divider: '•' | '★' | 'none';
  fontFamily: string;
  radius?: number;
  outerRingRadius?: number;
  innerRingRadius?: number;
  showRings?: boolean;
  ringStyle?: CircularSealRingStyle;
  spread?: number; // letter-spacing in em (0.06..0.42)
}

export type InterlockingMonogramFrame = 'circle' | 'diamond' | 'rule' | 'none';

export interface InterlockingMonogramConfig {
  firstLetter: string;
  secondLetter: string;
  fontFamily: string;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic';
  cutoutColor: string;
  frame: InterlockingMonogramFrame;
  brandName?: string;
}

export interface EditableLetterMarkConfig {
  templateSvg: string;
  letter: string;
  fontFamily: string;
}

export interface CanvasLayer {
  id: string;
  kind: LayerKind;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  groupId?: string | null;

  // Text properties
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline';
  textAlign?: TextAlign;
  textDirection?: TextDirection;
  lineHeight?: number;
  letterSpacing?: number; // px
  color?: string;
  textOutlineColor?: string;
  textOutlineWidth?: number;
  textBgEnabled?: boolean;
  textBgColor?: string;
  textBgRadius?: number;
  textBgPaddingX?: number;
  textBgPaddingY?: number;

  // Shape / Element properties
  shapeType?: ShapeType;
  fill?: string;
  fillEnd?: string;
  fillGradientAngle?: number;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  pathData?: string; // 0..100 SVG path (e.g. Canvix graphics)
  customSvg?: string; // Full inline <svg> markup (e.g. OpenTempl vector art or hydrated R2 mark)
  logoMarkId?: string; // R2 logo-marks manifest ID (e.g. "laurel-wreath")
  logoMarkUrl?: string; // Lazy-loaded R2 logo-mark SVG URL
  circularBadge?: CircularSealBadgeConfig; // Editable circular <textPath> seal badge config
  interlockingMonogram?: InterlockingMonogramConfig; // Editable interlocking 2-letter serif monogram
  editableLetterMark?: EditableLetterMarkConfig; // Editable R2 Letter Style text-icon mark
  layerBlur?: number; // Soft shape blur in px (e.g. gradient aura orbs)

  // Image & Video shared properties
  src?: string;
  originalSrc?: string;
  bgRemoved?: boolean;
  assetId?: string;
  fit?: ImageFit;
  flipH?: boolean;
  flipV?: boolean;
  filters?: ImageFilters;
  cropRect?: NormalizedCropRect; // Normalized 0..1 source crop for synchronized multi-frame & strips
  featherBottom?: number; // 0..60% bottom alpha feather fade
  clipMask?: ImageClipMask; // Editorial polygon / torn-paper SVG clip mask
  grainOpacity?: number; // 0..0.4 subtle film/paper grain overlay

  // Video properties
  muted?: boolean;
  loop?: boolean;
  poster?: string;
  durationSec?: number;

  // Motion & Animation properties (Short Video Templates)
  animation?: LayerAnimation;

  // Smart Trend template semantic role tag (for live inspector updates)
  smartRole?: string;

  // Shared shadow
  shadow?: LayerShadow;
}

export interface PageBackground {
  mode: BackgroundMode;
  colorA: string;
  colorB: string;
  angle: number;
  texture: BackgroundTexture;
  textureOpacity: number;
}

export interface CanvasPageData {
  id: string;
  name: string;
  width: number;
  height: number;
  background: PageBackground;
  backgroundVideo?: PageBackgroundVideo;
  durationSec?: number;
  layers: CanvasLayer[];
}

export type QuickFillFamily = 'logo' | 'flyer' | 'collage';

export interface QuickFillPalettePreset {
  id: string;
  name: string;
  bg: string;
  bgEnd?: string;
  primary: string;
  accent: string;
  ink: string;
  muted?: string;
  card?: string;
}

export interface QuickFillConfig {
  family: QuickFillFamily;
  supportsTransparentBg?: boolean;
  palettes?: QuickFillPalettePreset[];
  photoSlotCount?: number;
  defaultGap?: number;
  qrPlaceholderUrl?: string;
}

export interface CanvasDocument {
  schemaVersion: 2;
  templateId?: string;
  templateCategory?: string;
  templateMediaType?: 'static' | 'video';
  quickFill?: QuickFillConfig;
  activePageId: string;
  pages: CanvasPageData[];
}

export interface UploadedAsset {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: number;
  kind: 'upload' | 'logo';
  mediaType?: 'image' | 'video';
  durationSec?: number;
  posterDataUrl?: string;
  blob?: Blob;
}

export interface BrandPalette {
  id: string;
  name: string;
  colors: string[];
}

export interface BrandTypographyPair {
  id: string;
  name: string;
  headingFont: string;
  headingWeight: number;
  bodyFont: string;
  bodyWeight: number;
}

export interface BrandKit {
  palettes: BrandPalette[];
  typographyPairs: BrandTypographyPair[];
}

export interface CanvasSizePreset {
  id: string;
  label: string;
  category: 'Social' | 'Video' | 'Banner' | 'Print' | 'Deck';
  width: number;
  height: number;
}

export interface StarterTemplate {
  id: string;
  name: string;
  category: 'Social' | 'Video' | 'Marketing' | 'Presentation' | 'Print';
  tags: string[];
  page: Omit<CanvasPageData, 'id'>;
}

export interface SnapGuide {
  orientation: 'v' | 'h';
  position: number;
  start: number;
  end: number;
  kind: 'center' | 'edge' | 'layer';
}

export type ExportFormat = 'png' | 'jpg' | 'webp' | 'svg' | 'pdf' | 'mp4' | 'json';

export interface ExportSettings {
  format: ExportFormat;
  scale: 1 | 2 | 3;
  quality: number; // 0.5..1 for jpg/webp
  transparentBg: boolean;
  scope: 'current' | 'all';
}

export interface FontOption {
  id: string;
  label: string;
  family: string;
  category: string;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'inter-sans',
    label: 'Modern Sans',
    family:
      '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    category: 'Sans',
  },
  {
    id: 'geometric',
    label: 'Geometric',
    family: '"Avenir Next", Avenir, "Century Gothic", "Trebuchet MS", sans-serif',
    category: 'Sans',
  },
  {
    id: 'grotesk',
    label: 'Neo Grotesk',
    family: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    category: 'Sans',
  },
  {
    id: 'editorial-serif',
    label: 'Editorial Serif',
    family: 'Georgia, "Times New Roman", Cambria, serif',
    category: 'Serif',
  },
  {
    id: 'classic-serif',
    label: 'Classic Didone',
    family: '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
    category: 'Serif',
  },
  {
    id: 'display-bold',
    label: 'Poster Display',
    family: 'Impact, "Arial Black", "Helvetica Neue", sans-serif',
    category: 'Display',
  },
  {
    id: 'humanist',
    label: 'Humanist Rounded',
    family: '"Trebuchet MS", "Gill Sans", "Segoe UI", sans-serif',
    category: 'Sans',
  },
  {
    id: 'mono-tech',
    label: 'Studio Mono',
    family: 'ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace',
    category: 'Mono',
  },
  {
    id: 'script-brush',
    label: 'Signature Script',
    family: '"Brush Script MT", "Snell Roundhand", "Segoe Script", cursive',
    category: 'Script',
  },
];

export const CANVAS_SIZE_PRESETS: CanvasSizePreset[] = [
  { id: 'ig-post', label: 'Instagram Post', category: 'Social', width: 1080, height: 1080 },
  { id: 'ig-portrait', label: 'Instagram Portrait', category: 'Social', width: 1080, height: 1350 },
  { id: 'story-reel', label: 'Story / Reel Cover', category: 'Social', width: 1080, height: 1920 },
  { id: 'yt-thumb', label: 'YouTube Thumbnail', category: 'Video', width: 1280, height: 720 },
  { id: 'x-banner', label: 'Twitter / X Banner', category: 'Banner', width: 1500, height: 500 },
  { id: 'li-banner', label: 'LinkedIn Banner', category: 'Banner', width: 1584, height: 396 },
  { id: 'poster', label: 'Flyer / Poster', category: 'Print', width: 1200, height: 1600 },
  { id: 'letter', label: 'US Letter', category: 'Print', width: 1275, height: 1650 },
  { id: 'a4', label: 'A4 Document', category: 'Print', width: 1240, height: 1754 },
  { id: 'slide-deck', label: 'Slide Deck (16:9)', category: 'Deck', width: 1920, height: 1080 },
];

export const DEFAULT_BRAND_KIT: BrandKit = {
  palettes: [
    {
      id: 'gleedwave-core',
      name: 'Gleedwave Studio',
      colors: ['#0f172a', '#2563eb', '#0ea5e9', '#f8fafc', '#ffffff'],
    },
    {
      id: 'editorial-warm',
      name: 'Editorial Sand',
      colors: ['#1c1917', '#c2410c', '#ea580c', '#fed7aa', '#faf7f2'],
    },
    {
      id: 'botanical-mint',
      name: 'Forest & Mint',
      colors: ['#064e3b', '#059669', '#34d399', '#d1fae5', '#f8faf9'],
    },
  ],
  typographyPairs: [
    {
      id: 'modern-product',
      name: 'Modern Product',
      headingFont: FONT_OPTIONS[0].family,
      headingWeight: 800,
      bodyFont: FONT_OPTIONS[0].family,
      bodyWeight: 500,
    },
    {
      id: 'editorial-mag',
      name: 'Editorial Magazine',
      headingFont: FONT_OPTIONS[3].family,
      headingWeight: 700,
      bodyFont: FONT_OPTIONS[2].family,
      bodyWeight: 400,
    },
    {
      id: 'tech-brief',
      name: 'Tech Spec',
      headingFont: FONT_OPTIONS[1].family,
      headingWeight: 800,
      bodyFont: FONT_OPTIONS[7].family,
      bodyWeight: 500,
    },
  ],
};

export const DEFAULT_SHADOW: LayerShadow = {
  enabled: false,
  color: 'rgba(15, 23, 42, 0.22)',
  blur: 24,
  offsetX: 0,
  offsetY: 12,
};

export const DEFAULT_FILTERS: ImageFilters = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
};

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Normalizes both v2 multi-page CanvasDocument snapshots and legacy v1 single-page
 * CanvasProjectState snapshots from IndexedDB safely.
 */
export function normalizeCanvasDocument(
  raw: unknown,
  fallback: CanvasDocument,
): CanvasDocument {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;

  // V2 document
  if (obj.schemaVersion === 2 && Array.isArray(obj.pages) && obj.pages.length > 0) {
    const pages: CanvasPageData[] = [];
    for (let i = 0; i < obj.pages.length; i += 1) {
      const p = obj.pages[i];
      if (!p || typeof p !== 'object') continue;
      const po = p as Record<string, unknown>;
      const bgRaw = (po.background ?? {}) as Record<string, unknown>;
      const layersRaw = Array.isArray(po.layers) ? po.layers : [];
      const layers: CanvasLayer[] = layersRaw
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
        .map((l) => normalizeLayer(l));

      pages.push({
        id: typeof po.id === 'string' && po.id ? po.id : createId('page'),
        name: typeof po.name === 'string' && po.name ? po.name : `Page ${i + 1}`,
        width:
          typeof po.width === 'number' && po.width >= 100 && po.width <= 8000
            ? Math.round(po.width)
            : 1080,
        height:
          typeof po.height === 'number' && po.height >= 100 && po.height <= 8000
            ? Math.round(po.height)
            : 1080,
        background: {
          mode:
            bgRaw.mode === 'solid' ||
            bgRaw.mode === 'linear' ||
            bgRaw.mode === 'radial' ||
            bgRaw.mode === 'transparent'
              ? bgRaw.mode
              : 'solid',
          colorA: typeof bgRaw.colorA === 'string' ? bgRaw.colorA : '#ffffff',
          colorB: typeof bgRaw.colorB === 'string' ? bgRaw.colorB : '#e0f2fe',
          angle: typeof bgRaw.angle === 'number' ? bgRaw.angle : 135,
          texture:
            bgRaw.texture === 'none' ||
            bgRaw.texture === 'dots' ||
            bgRaw.texture === 'grid' ||
            bgRaw.texture === 'diagonal' ||
            bgRaw.texture === 'paper' ||
            bgRaw.texture === 'mesh'
              ? bgRaw.texture
              : 'none',
          textureOpacity:
            typeof bgRaw.textureOpacity === 'number' ? bgRaw.textureOpacity : 0.14,
        },
        ...(po.backgroundVideo &&
        typeof po.backgroundVideo === 'object' &&
        typeof (po.backgroundVideo as Record<string, unknown>).url === 'string'
          ? {
              backgroundVideo: {
                url: String((po.backgroundVideo as Record<string, unknown>).url),
                loop: (po.backgroundVideo as Record<string, unknown>).loop !== false,
                muted: (po.backgroundVideo as Record<string, unknown>).muted !== false,
                opacity:
                  typeof (po.backgroundVideo as Record<string, unknown>).opacity === 'number'
                    ? Math.min(
                        1,
                        Math.max(
                          0,
                          Number((po.backgroundVideo as Record<string, unknown>).opacity),
                        ),
                      )
                    : 0.4,
                playbackRate:
                  typeof (po.backgroundVideo as Record<string, unknown>).playbackRate ===
                  'number'
                    ? Number((po.backgroundVideo as Record<string, unknown>).playbackRate)
                    : 1,
              },
            }
          : {}),
        ...(typeof po.durationSec === 'number' && po.durationSec > 0
          ? { durationSec: Math.min(60, Math.max(1, po.durationSec)) }
          : {}),
        layers,
      });
    }

    if (pages.length === 0) return fallback;
    const activePageId =
      typeof obj.activePageId === 'string' && pages.some((p) => p.id === obj.activePageId)
        ? obj.activePageId
        : pages[0].id;

    let quickFill: QuickFillConfig | undefined;
    if (obj.quickFill && typeof obj.quickFill === 'object') {
      const qf = obj.quickFill as Record<string, unknown>;
      if (qf.family === 'logo' || qf.family === 'flyer' || qf.family === 'collage') {
        quickFill = {
          family: qf.family,
          ...(typeof qf.supportsTransparentBg === 'boolean'
            ? { supportsTransparentBg: qf.supportsTransparentBg }
            : {}),
          ...(Array.isArray(qf.palettes) ? { palettes: qf.palettes as QuickFillPalettePreset[] } : {}),
          ...(typeof qf.photoSlotCount === 'number' ? { photoSlotCount: qf.photoSlotCount } : {}),
          ...(typeof qf.defaultGap === 'number' ? { defaultGap: qf.defaultGap } : {}),
          ...(typeof qf.qrPlaceholderUrl === 'string' ? { qrPlaceholderUrl: qf.qrPlaceholderUrl } : {}),
        };
      }
    }

    return {
      schemaVersion: 2,
      templateId: typeof obj.templateId === 'string' ? obj.templateId : undefined,
      templateCategory:
        typeof obj.templateCategory === 'string' && obj.templateCategory
          ? obj.templateCategory
          : undefined,
      templateMediaType:
        obj.templateMediaType === 'video' || obj.templateMediaType === 'static'
          ? obj.templateMediaType
          : undefined,
      ...(quickFill ? { quickFill } : {}),
      activePageId,
      pages,
    };
  }

  // Legacy V1 CanvasProjectState migration
  if (typeof obj.width === 'number' && typeof obj.height === 'number' && Array.isArray(obj.layers)) {
    const pageId = createId('page');
    const migratedLayers: CanvasLayer[] = obj.layers
      .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
      .map((l) => {
        const legacyKind = l.kind;
        if (legacyKind === 'rect' || legacyKind === 'circle') {
          return {
            id: typeof l.id === 'string' ? l.id : createId('shape'),
            kind: 'shape' as const,
            shapeType: legacyKind === 'circle' ? ('circle' as const) : ('rect' as const),
            name: typeof l.label === 'string' ? l.label : 'Shape',
            x: typeof l.x === 'number' ? l.x : 100,
            y: typeof l.y === 'number' ? l.y : 100,
            w: typeof l.w === 'number' ? l.w : 200,
            h: typeof l.h === 'number' ? l.h : 200,
            rotation: 0,
            opacity: typeof l.opacity === 'number' ? l.opacity : 1,
            visible: true,
            locked: false,
            fill:
              typeof l.background === 'string'
                ? l.background
                : typeof l.color === 'string'
                  ? l.color
                  : '#2563eb',
            radius: typeof l.radius === 'number' ? l.radius : 0,
            stroke: 'transparent',
            strokeWidth: 0,
          };
        }
        return {
          id: typeof l.id === 'string' ? l.id : createId('text'),
          kind: 'text' as const,
          name: typeof l.label === 'string' ? l.label : 'Text',
          x: typeof l.x === 'number' ? l.x : 100,
          y: typeof l.y === 'number' ? l.y : 100,
          w: typeof l.w === 'number' ? l.w : 400,
          h: typeof l.h === 'number' ? l.h : 120,
          rotation: 0,
          opacity: typeof l.opacity === 'number' ? l.opacity : 1,
          visible: true,
          locked: false,
          text: typeof l.text === 'string' ? l.text : 'Text',
          fontFamily: FONT_OPTIONS[0].family,
          fontSize: typeof l.fontSize === 'number' ? l.fontSize : 48,
          fontWeight: typeof l.fontWeight === 'number' ? l.fontWeight : 700,
          fontStyle: 'normal',
          textDecoration: 'none',
          textAlign: 'left',
          lineHeight: 1.15,
          letterSpacing: -0.5,
          color: typeof l.color === 'string' ? l.color : '#0f172a',
        };
      });

    return {
      schemaVersion: 2,
      templateId: typeof obj.templateId === 'string' ? obj.templateId : undefined,
      activePageId: pageId,
      pages: [
        {
          id: pageId,
          name: 'Page 1',
          width: Math.round(obj.width),
          height: Math.round(obj.height),
          background: {
            mode: obj.bgMode === 'solid' ? 'solid' : 'linear',
            colorA: typeof obj.bgColorA === 'string' ? obj.bgColorA : '#ffffff',
            colorB: typeof obj.bgColorB === 'string' ? obj.bgColorB : '#dbeafe',
            angle: typeof obj.bgAngle === 'number' ? obj.bgAngle : 135,
            texture: 'none',
            textureOpacity: 0.14,
          },
          layers: migratedLayers,
        },
      ],
    };
  }

  return fallback;
}

function normalizeLayer(l: Record<string, unknown>): CanvasLayer {
  const kind: LayerKind =
    l.kind === 'text' || l.kind === 'shape' || l.kind === 'image' || l.kind === 'video'
      ? l.kind
      : 'shape';
  const base: CanvasLayer = {
    id: typeof l.id === 'string' && l.id ? l.id : createId(kind),
    kind,
    name: typeof l.name === 'string' && l.name ? l.name : 'Layer',
    x: typeof l.x === 'number' ? l.x : 0,
    y: typeof l.y === 'number' ? l.y : 0,
    w: typeof l.w === 'number' && l.w >= 1 ? l.w : 160,
    h: typeof l.h === 'number' && l.h >= 1 ? l.h : 100,
    rotation: typeof l.rotation === 'number' ? l.rotation : 0,
    opacity: typeof l.opacity === 'number' ? Math.min(1, Math.max(0, l.opacity)) : 1,
    visible: typeof l.visible === 'boolean' ? l.visible : true,
    locked: typeof l.locked === 'boolean' ? l.locked : false,
    groupId: typeof l.groupId === 'string' ? l.groupId : null,
  };

  if (l.animation && typeof l.animation === 'object') {
    const a = l.animation as Record<string, unknown>;
    const validTypes = ['none', 'fade', 'slide', 'zoom', 'typewriter', 'ken-burns'] as const;
    const rawType = typeof a.type === 'string' ? a.type : 'none';
    const animType = (
      validTypes.includes(rawType as (typeof validTypes)[number]) ? rawType : 'none'
    ) as LayerAnimationType;
    if (animType !== 'none') {
      base.animation = {
        type: animType,
        durationSec:
          typeof a.durationSec === 'number' && a.durationSec > 0
            ? Math.min(30, a.durationSec)
            : 1,
        delaySec:
          typeof a.delaySec === 'number' && a.delaySec >= 0 ? Math.min(30, a.delaySec) : 0,
        direction:
          a.direction === 'up' ||
          a.direction === 'down' ||
          a.direction === 'left' ||
          a.direction === 'right'
            ? a.direction
            : undefined,
      };
    }
  }

  if (l.shadow && typeof l.shadow === 'object') {
    const s = l.shadow as Record<string, unknown>;
    base.shadow = {
      enabled: Boolean(s.enabled),
      color: typeof s.color === 'string' ? s.color : DEFAULT_SHADOW.color,
      blur: typeof s.blur === 'number' ? s.blur : DEFAULT_SHADOW.blur,
      offsetX: typeof s.offsetX === 'number' ? s.offsetX : DEFAULT_SHADOW.offsetX,
      offsetY: typeof s.offsetY === 'number' ? s.offsetY : DEFAULT_SHADOW.offsetY,
    };
  }

  if (kind === 'text') {
    base.text = typeof l.text === 'string' ? l.text : 'Headline';
    base.fontFamily =
      typeof l.fontFamily === 'string' ? l.fontFamily : FONT_OPTIONS[0].family;
    base.fontSize = typeof l.fontSize === 'number' ? l.fontSize : 48;
    base.fontWeight = typeof l.fontWeight === 'number' ? l.fontWeight : 700;
    base.fontStyle = l.fontStyle === 'italic' ? 'italic' : 'normal';
    base.textDecoration = l.textDecoration === 'underline' ? 'underline' : 'none';
    base.textAlign =
      l.textAlign === 'center' || l.textAlign === 'right' ? l.textAlign : 'left';
    base.textDirection =
      l.textDirection === 'rtl' || l.textDirection === 'ltr'
        ? l.textDirection
        : 'auto';
    base.lineHeight = typeof l.lineHeight === 'number' ? l.lineHeight : 1.18;
    base.letterSpacing = typeof l.letterSpacing === 'number' ? l.letterSpacing : 0;
    base.color = typeof l.color === 'string' ? l.color : '#0f172a';
    base.textOutlineColor =
      typeof l.textOutlineColor === 'string' ? l.textOutlineColor : '#0f172a';
    base.textOutlineWidth =
      typeof l.textOutlineWidth === 'number' ? l.textOutlineWidth : 0;
    base.textBgEnabled = Boolean(l.textBgEnabled);
    base.textBgColor = typeof l.textBgColor === 'string' ? l.textBgColor : '#2563eb';
    base.textBgRadius = typeof l.textBgRadius === 'number' ? l.textBgRadius : 16;
    base.textBgPaddingX = typeof l.textBgPaddingX === 'number' ? l.textBgPaddingX : 20;
    base.textBgPaddingY = typeof l.textBgPaddingY === 'number' ? l.textBgPaddingY : 10;
  } else if (kind === 'shape') {
    base.shapeType = (typeof l.shapeType === 'string' ? l.shapeType : 'rect') as ShapeType;
    base.fill = typeof l.fill === 'string' ? l.fill : '#2563eb';
    base.fillEnd = typeof l.fillEnd === 'string' ? l.fillEnd : undefined;
    base.fillGradientAngle =
      typeof l.fillGradientAngle === 'number' ? l.fillGradientAngle : 135;
    base.stroke = typeof l.stroke === 'string' ? l.stroke : 'transparent';
    base.strokeWidth = typeof l.strokeWidth === 'number' ? l.strokeWidth : 0;
    base.radius = typeof l.radius === 'number' ? l.radius : 0;
    base.pathData = typeof l.pathData === 'string' ? l.pathData : undefined;
    base.customSvg = typeof l.customSvg === 'string' ? l.customSvg : undefined;
    base.logoMarkId = typeof l.logoMarkId === 'string' ? l.logoMarkId : undefined;
    base.logoMarkUrl = typeof l.logoMarkUrl === 'string' ? l.logoMarkUrl : undefined;
    if (l.circularBadge && typeof l.circularBadge === 'object') {
      const cb = l.circularBadge as Record<string, unknown>;
      const ringStyle =
        cb.ringStyle === 'double' ||
        cb.ringStyle === 'single' ||
        cb.ringStyle === 'dashed' ||
        cb.ringStyle === 'none'
          ? cb.ringStyle
          : undefined;
      base.circularBadge = {
        topText: typeof cb.topText === 'string' ? cb.topText : '',
        bottomText: typeof cb.bottomText === 'string' ? cb.bottomText : '',
        divider: cb.divider === '★' ? '★' : cb.divider === 'none' ? 'none' : '•',
        fontFamily: typeof cb.fontFamily === 'string' ? cb.fontFamily : '"Cinzel", Georgia, serif',
        radius: typeof cb.radius === 'number' ? cb.radius : undefined,
        outerRingRadius: typeof cb.outerRingRadius === 'number' ? cb.outerRingRadius : undefined,
        innerRingRadius: typeof cb.innerRingRadius === 'number' ? cb.innerRingRadius : undefined,
        showRings: typeof cb.showRings === 'boolean' ? cb.showRings : undefined,
        ringStyle,
        spread: typeof cb.spread === 'number' ? cb.spread : undefined,
      };
    }
    if (l.interlockingMonogram && typeof l.interlockingMonogram === 'object') {
      const im = l.interlockingMonogram as Record<string, unknown>;
      const frame =
        im.frame === 'circle' || im.frame === 'diamond' || im.frame === 'rule' || im.frame === 'none'
          ? im.frame
          : 'none';
      base.interlockingMonogram = {
        firstLetter: typeof im.firstLetter === 'string' ? im.firstLetter.slice(0, 1) : 'A',
        secondLetter: typeof im.secondLetter === 'string' ? im.secondLetter.slice(0, 1) : 'B',
        fontFamily:
          typeof im.fontFamily === 'string' ? im.fontFamily : '"Playfair Display", Georgia, serif',
        fontWeight: typeof im.fontWeight === 'number' ? im.fontWeight : 600,
        fontStyle: im.fontStyle === 'italic' ? 'italic' : 'normal',
        cutoutColor: typeof im.cutoutColor === 'string' ? im.cutoutColor : '#f4f2ec',
        frame,
        brandName: typeof im.brandName === 'string' ? im.brandName : undefined,
      };
    }
    if (l.editableLetterMark && typeof l.editableLetterMark === 'object') {
      const elm = l.editableLetterMark as Record<string, unknown>;
      if (typeof elm.templateSvg === 'string' && elm.templateSvg.includes('<svg')) {
        base.editableLetterMark = {
          templateSvg: elm.templateSvg,
          letter: typeof elm.letter === 'string' ? elm.letter.slice(0, 3) : 'A',
          fontFamily:
            typeof elm.fontFamily === 'string'
              ? elm.fontFamily
              : '"Playfair Display", Georgia, serif',
        };
      }
    }
    base.layerBlur = typeof l.layerBlur === 'number' ? l.layerBlur : undefined;
    base.flipH = Boolean(l.flipH);
    base.flipV = Boolean(l.flipV);
  }

  if (typeof l.smartRole === 'string' && l.smartRole) {
    base.smartRole = l.smartRole;
  }

  if (kind === 'image' || kind === 'video') {
    base.src = typeof l.src === 'string' ? l.src : '';
    base.assetId = typeof l.assetId === 'string' ? l.assetId : undefined;
    base.fit =
      l.fit === 'contain' || l.fit === 'fill' ? l.fit : 'cover';
    base.radius = typeof l.radius === 'number' ? l.radius : 0;
    base.flipH = Boolean(l.flipH);
    base.flipV = Boolean(l.flipV);
    const f = (l.filters ?? {}) as Record<string, unknown>;
    base.filters = {
      brightness: typeof f.brightness === 'number' ? f.brightness : 100,
      contrast: typeof f.contrast === 'number' ? f.contrast : 100,
      saturation: typeof f.saturation === 'number' ? f.saturation : 100,
      blur: typeof f.blur === 'number' ? f.blur : 0,
    };
    if (l.cropRect && typeof l.cropRect === 'object') {
      const cr = l.cropRect as Record<string, unknown>;
      if (
        typeof cr.x === 'number' &&
        typeof cr.y === 'number' &&
        typeof cr.w === 'number' &&
        typeof cr.h === 'number' &&
        cr.w > 0.01 &&
        cr.h > 0.01
      ) {
        base.cropRect = {
          x: Math.max(0, Math.min(0.99, cr.x)),
          y: Math.max(0, Math.min(0.99, cr.y)),
          w: Math.max(0.05, Math.min(1, cr.w)),
          h: Math.max(0.05, Math.min(1, cr.h)),
        };
      }
    }
    if (typeof l.featherBottom === 'number' && l.featherBottom > 0) {
      base.featherBottom = Math.min(60, Math.max(0, l.featherBottom));
    }
    if (
      l.clipMask === 'torn-paper' ||
      l.clipMask === 'diagonal-slash' ||
      l.clipMask === 'chevron-band' ||
      l.clipMask === 'arch'
    ) {
      base.clipMask = l.clipMask;
    }
    if (typeof l.grainOpacity === 'number' && l.grainOpacity > 0) {
      base.grainOpacity = Math.min(0.4, Math.max(0, l.grainOpacity));
    }
    if (kind === 'video') {
      base.muted = typeof l.muted === 'boolean' ? l.muted : false;
      base.loop = typeof l.loop === 'boolean' ? l.loop : true;
      base.poster = typeof l.poster === 'string' ? l.poster : undefined;
      base.durationSec =
        typeof l.durationSec === 'number' && Number.isFinite(l.durationSec) && l.durationSec >= 0
          ? l.durationSec
          : undefined;
    }
  }

  return base;
}
