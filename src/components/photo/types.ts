import type { CubeLutData } from '../../lib/colorPresets';

export type CanvasTheme = 'dark' | 'light';

export type PhotoLeftTab =
  | 'images'
  | 'transform'
  | 'adjust'
  | 'effects'
  | 'retouch'
  | 'text'
  | 'shapes'
  | 'frames'
  | 'layers';

export type RetouchTool =
  | 'select'
  | 'pan'
  | 'spot-heal'
  | 'clone-stamp'
  | 'brush'
  | 'eraser'
  | 'magic-wand';

export interface RetouchBrushSettings {
  size: number; // 2..200 px
  hardness: number; // 0..100 %
  opacity: number; // 1..100 %
  color: string;
  tolerance: number; // 0..128 for magic wand
}

export const DEFAULT_RETOUCH_SETTINGS: RetouchBrushSettings = {
  size: 28,
  hardness: 75,
  opacity: 100,
  color: '#3b82f6',
  tolerance: 32,
};

export type CropAspectPreset = 'free' | '1:1' | '4:5' | '16:9' | '9:16' | '3:2';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FrameMaskKind =
  | 'none'
  | 'circle'
  | 'rounded'
  | 'polaroid'
  | 'phone'
  | 'laptop'
  | 'blob'
  | 'hexagon';

export type DocumentBorderStyle = 'none' | 'solid' | 'gradient' | 'inner' | 'outer';

export interface DocumentBorderConfig {
  style: DocumentBorderStyle;
  width: number; // 0..120 px
  color: string;
  color2: string;
  cornerRadius: number; // 0..200 px
  padding: number; // 0..120 px
}

export const DEFAULT_DOCUMENT_BORDER: DocumentBorderConfig = {
  style: 'none',
  width: 16,
  color: '#ffffff',
  color2: '#3b82f6',
  cornerRadius: 0,
  padding: 0,
};

export interface BackgroundGradientConfig {
  enabled: boolean;
  color1: string;
  color2: string;
  angle: number; // 0..360 deg
}

export const DEFAULT_BACKGROUND_GRADIENT: BackgroundGradientConfig = {
  enabled: false,
  color1: '#0f172a',
  color2: '#1d4ed8',
  angle: 135,
};

export type LayerBlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'soft-light'
  | 'hard-light'
  | 'difference';

export const BLEND_MODES: { value: LayerBlendMode; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'color-burn', label: 'Color Burn' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'hard-light', label: 'Hard Light' },
  { value: 'difference', label: 'Difference' },
];

export type LayerKind = 'image' | 'text' | 'shape' | 'adjustment';

export type ShapeKind =
  | 'rect'
  | 'rounded-rect'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'star'
  | 'line'
  | 'arrow'
  | 'polygon'
  | 'badge';

export type TextAlignMode = 'left' | 'center' | 'right';
export type TextCaseTransform = 'none' | 'uppercase' | 'lowercase' | 'capitalize';
export type ExportMime = 'image/png' | 'image/jpeg' | 'image/webp';

/**
 * Serializable pixel mask descriptor attached to any layer.
 */
export interface LayerMaskData {
  enabled: boolean;
  inverted: boolean;
  feather: number; // 0..50 px
  /** Grayscale/alpha PNG data URL (white = visible, black = masked out) */
  maskDataUrl: string | null;
  width: number;
  height: number;
}

export interface LayerShadow {
  enabled: boolean;
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
  opacity: number; // 0..1
}

export const DEFAULT_LAYER_SHADOW: LayerShadow = {
  enabled: false,
  color: '#000000',
  blur: 16,
  offsetX: 0,
  offsetY: 6,
  opacity: 0.35,
};

export interface BaseLayer {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..100
  blendMode: LayerBlendMode;
  x: number; // top-left X in document coordinates
  y: number; // top-left Y in document coordinates
  width: number;
  height: number;
  rotation: number; // degrees
  flipX: boolean;
  flipY: boolean;
  skewX?: number; // -45..45 degrees
  skewY?: number; // -45..45 degrees
  clippedToBelow?: boolean;
  shadow?: LayerShadow;
  /** Extension slot for pixel masks (brush, AI cutout, gradient mask) */
  mask?: LayerMaskData | null;
}

export interface ActiveLutState {
  id: string;
  name: string;
  intensity: number; // 0..100
  /** Embedded .cube 3D LUT table for imported custom LUTs so layer JSON is 100% self-contained */
  cubeLut?: CubeLutData | null;
}

export interface ImageLayer extends BaseLayer {
  kind: 'image';
  /** Data URL or same-origin/CORS-safe image URL (original image is never overwritten) */
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  /** Non-destructive Lightroom-style adjustments stored directly in layer JSON state */
  adjustments?: Partial<ColorAdjustments>;
  /** Active preset or imported .cube LUT stored directly in layer JSON state */
  activeLut?: ActiveLutState | null;
  /** Optional photo frame mask shape that clips the image */
  frameMask?: FrameMaskKind;
}

export interface TextLayer extends BaseLayer {
  kind: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number; // 300..900
  fontStyle: 'normal' | 'italic';
  underline?: boolean;
  strikethrough?: boolean;
  textTransform?: TextCaseTransform;
  color: string;
  fillType?: 'solid' | 'gradient';
  gradientColor2?: string;
  gradientAngle?: number;
  align: TextAlignMode;
  direction?: 'auto' | 'ltr' | 'rtl';
  lineHeight: number;
  letterSpacing: number;
  strokeColor?: string;
  strokeWidth?: number;
  bgEnabled?: boolean;
  bgColor?: string;
  bgPaddingX?: number;
  bgPaddingY?: number;
  bgRadius?: number;
}

export interface ShapeLayer extends BaseLayer {
  kind: 'shape';
  shapeKind: ShapeKind;
  fillColor: string;
  fillEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;
  cornerRadius: number;
  sides?: number; // for polygon / star points
}

export interface AdjustmentLayer extends BaseLayer {
  kind: 'adjustment';
  adjustments: Partial<ColorAdjustments>;
  activeLut?: ActiveLutState | null;
}

export type PhotoLayer = ImageLayer | TextLayer | ShapeLayer | AdjustmentLayer;

export type HslChannel =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export const HSL_CHANNELS: { id: HslChannel; label: string; swatch: string; centerHue: number }[] = [
  { id: 'red', label: 'Red', swatch: '#ef4444', centerHue: 0 },
  { id: 'orange', label: 'Orange', swatch: '#f97316', centerHue: 30 },
  { id: 'yellow', label: 'Yellow', swatch: '#eab308', centerHue: 60 },
  { id: 'green', label: 'Green', swatch: '#22c55e', centerHue: 120 },
  { id: 'aqua', label: 'Aqua', swatch: '#06b6d4', centerHue: 180 },
  { id: 'blue', label: 'Blue', swatch: '#3b82f6', centerHue: 230 },
  { id: 'purple', label: 'Purple', swatch: '#a855f7', centerHue: 275 },
  { id: 'magenta', label: 'Magenta', swatch: '#ec4899', centerHue: 320 },
];

export interface HslChannelValue {
  h: number; // -100..100
  s: number; // -100..100
  l: number; // -100..100
}

export type HslMixerMap = Record<HslChannel, HslChannelValue>;

export function createDefaultHslMixer(): HslMixerMap {
  return {
    red: { h: 0, s: 0, l: 0 },
    orange: { h: 0, s: 0, l: 0 },
    yellow: { h: 0, s: 0, l: 0 },
    green: { h: 0, s: 0, l: 0 },
    aqua: { h: 0, s: 0, l: 0 },
    blue: { h: 0, s: 0, l: 0 },
    purple: { h: 0, s: 0, l: 0 },
    magenta: { h: 0, s: 0, l: 0 },
  };
}

export type ToneCurveChannel = 'rgb' | 'r' | 'g' | 'b';
export type ToneCurvePoint = [number, number]; // [x, y] in 0..1

export interface ToneCurveData {
  rgb: ToneCurvePoint[];
  r: ToneCurvePoint[];
  g: ToneCurvePoint[];
  b: ToneCurvePoint[];
}

export function createDefaultToneCurve(): ToneCurveData {
  return {
    rgb: [
      [0, 0],
      [0.5, 0.5],
      [1, 1],
    ],
    r: [
      [0, 0],
      [1, 1],
    ],
    g: [
      [0, 0],
      [1, 1],
    ],
    b: [
      [0, 0],
      [1, 1],
    ],
  };
}

/**
 * Shared Lightroom-style color adjustment parameters.
 * Preserved identically for compatibility with src/lib/colorPresets.ts
 * and extended for PhotoCraft-grade WebGL2 & Canvas2D grading.
 */
export interface ColorAdjustments {
  // Light
  exposure: number; // -100..100
  contrast: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  whites: number; // -100..100
  blacks: number; // -100..100
  // Color
  temperature: number; // -100..100
  tint: number; // -100..100
  vibrance: number; // -100..100
  saturation: number; // -100..100
  // Detail
  clarity: number; // -100..100
  sharpen?: number; // 0..100
  sharpenRadius?: number; // 0.5..5
  noiseReduction?: number; // 0..100
  dehaze?: number; // -100..100
  // Levels
  levelsBlack?: number; // 0..240
  levelsMid?: number; // 0.2..3.0 (default 1.0)
  levelsWhite?: number; // 15..255 (default 255)
  // Tone Curve & HSL Mixer
  toneCurve?: ToneCurveData;
  hsl?: Partial<HslMixerMap>;
  // Optics & Effects
  blur: number; // 0..20
  motionBlur?: number; // 0..40
  glow?: number; // 0..100
  duotone?: number; // 0..100
  duotoneDark?: string;
  duotoneLight?: string;
  sepia?: number; // 0..100
  halftone?: number; // 0..100
  pixelate?: number; // 0..100
  invert?: number; // 0..100
  grayscale?: number; // 0..100
  chromaticAberration?: number; // 0..100
  vignette: number; // -100..100
  grain: number; // 0..100
  fade: number; // 0..100
}

export const DEFAULT_ADJUSTMENTS: ColorAdjustments = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  clarity: 0,
  sharpen: 0,
  sharpenRadius: 1.5,
  noiseReduction: 0,
  dehaze: 0,
  levelsBlack: 0,
  levelsMid: 1,
  levelsWhite: 255,
  blur: 0,
  motionBlur: 0,
  glow: 0,
  duotone: 0,
  duotoneDark: '#0f172a',
  duotoneLight: '#38bdf8',
  sepia: 0,
  halftone: 0,
  pixelate: 0,
  invert: 0,
  grayscale: 0,
  chromaticAberration: 0,
  vignette: 0,
  grain: 0,
  fade: 0,
};

export type WatermarkCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface BrandWatermarkConfig {
  enabled: boolean;
  mode: 'logo' | 'text';
  corner: WatermarkCorner;
  opacity: number;
}

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxCount: number;
}

export interface PhotoDocumentSnapshot {
  docWidth: number;
  docHeight: number;
  backgroundColor: string;
  transparentBackground: boolean;
  backgroundGradient?: BackgroundGradientConfig;
  border?: DocumentBorderConfig;
  /** Ordered bottom-to-top (index 0 = lowest z-index, last = topmost) */
  layers: PhotoLayer[];
  selectedLayerId: string | null;
  adjustments: ColorAdjustments;
  activePresetId: string | null;
}

export interface PhotoProjectState extends PhotoDocumentSnapshot {
  version: 3;
  theme: CanvasTheme;
  snapEnabled: boolean;
  showGrid: boolean;
  exportQuality: number; // 0.1..1 for JPG/WebP
}

export type FilmstripSource = 'project' | 'imported' | 'stock';

export type FilmstripFilter = 'all' | 'project' | 'imported' | 'favorites' | 'stock';

export interface FilmstripPhotoItem {
  id: string;
  title: string;
  source: FilmstripSource;
  thumbUrl: string;
  fullUrl: string;
  width: number;
  height: number;
  stockId?: string;
  snapshot?: PhotoDocumentSnapshot;
  edited?: boolean;
}

export interface CopiedPhotoEdits {
  adjustments: Partial<ColorAdjustments>;
  activeLut: ActiveLutState | null;
  sourceTitle: string;
}

export interface SnapGuide {
  orientation: 'V' | 'H';
  position: number;
  start: number;
  end: number;
  kind: 'canvas-center' | 'canvas-edge' | 'layer';
}

export interface CanvasSizePreset {
  id: string;
  label: string;
  category: string;
  width: number;
  height: number;
}

export interface PhotoTemplatePreset {
  id: string;
  name: string;
  category: 'social' | 'editorial' | 'product' | 'poster' | 'blank';
  description: string;
  docWidth: number;
  docHeight: number;
  backgroundColor: string;
  transparentBackground?: boolean;
  swatch: [string, string, string];
  buildLayers: (docW: number, docH: number) => PhotoLayer[];
  adjustments?: Partial<ColorAdjustments>;
}

export function createLayerId(prefix = 'layer'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function blendModeToCompositeOp(mode: LayerBlendMode): GlobalCompositeOperation {
  if (mode === 'normal') return 'source-over';
  return mode;
}

export function isToneCurveNeutral(curve?: ToneCurveData): boolean {
  if (!curve) return true;
  const check = (pts: ToneCurvePoint[]) =>
    pts.every(([x, y]) => Math.abs(x - y) < 0.004);
  return check(curve.rgb) && check(curve.r) && check(curve.g) && check(curve.b);
}

export function isHslNeutral(hsl?: Partial<HslMixerMap>): boolean {
  if (!hsl) return true;
  for (const ch of HSL_CHANNELS) {
    const v = hsl[ch.id];
    if (v && (v.h !== 0 || v.s !== 0 || v.l !== 0)) return false;
  }
  return true;
}

export function isNeutralAdjustments(adj: Partial<ColorAdjustments> | undefined): boolean {
  if (!adj) return true;
  return (
    (adj.exposure ?? 0) === 0 &&
    (adj.contrast ?? 0) === 0 &&
    (adj.highlights ?? 0) === 0 &&
    (adj.shadows ?? 0) === 0 &&
    (adj.whites ?? 0) === 0 &&
    (adj.blacks ?? 0) === 0 &&
    (adj.temperature ?? 0) === 0 &&
    (adj.tint ?? 0) === 0 &&
    (adj.vibrance ?? 0) === 0 &&
    (adj.saturation ?? 0) === 0 &&
    (adj.clarity ?? 0) === 0 &&
    (adj.sharpen ?? 0) === 0 &&
    (adj.noiseReduction ?? 0) === 0 &&
    (adj.dehaze ?? 0) === 0 &&
    (adj.levelsBlack ?? 0) === 0 &&
    Math.abs((adj.levelsMid ?? 1) - 1) < 0.005 &&
    (adj.levelsWhite ?? 255) === 255 &&
    (adj.blur ?? 0) === 0 &&
    (adj.motionBlur ?? 0) === 0 &&
    (adj.glow ?? 0) === 0 &&
    (adj.duotone ?? 0) === 0 &&
    (adj.sepia ?? 0) === 0 &&
    (adj.halftone ?? 0) === 0 &&
    (adj.pixelate ?? 0) === 0 &&
    (adj.invert ?? 0) === 0 &&
    (adj.grayscale ?? 0) === 0 &&
    (adj.chromaticAberration ?? 0) === 0 &&
    (adj.vignette ?? 0) === 0 &&
    (adj.grain ?? 0) === 0 &&
    (adj.fade ?? 0) === 0 &&
    isToneCurveNeutral(adj.toneCurve) &&
    isHslNeutral(adj.hsl)
  );
}

export function applyTextCaseTransform(text: string, mode?: TextCaseTransform): string {
  if (!mode || mode === 'none') return text;
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  return text.replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
}
