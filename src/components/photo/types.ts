import type { CubeLutData } from '../../lib/colorPresets';

export type CanvasTheme = 'dark' | 'light';

export type PhotoLeftTab =
  | 'templates'
  | 'elements'
  | 'text'
  | 'adjustments'
  | 'layers';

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
  { value: 'difference', label: 'Difference' },
];

export type LayerKind = 'image' | 'text' | 'shape';
export type ShapeKind =
  | 'rect'
  | 'rounded-rect'
  | 'ellipse'
  | 'triangle'
  | 'star'
  | 'polygon'
  | 'line';
export type TextAlignMode = 'left' | 'center' | 'right';
export type ExportMime = 'image/png' | 'image/jpeg';

/**
 * Serializable pixel mask descriptor attached to any layer.
 * Designed as a clean extension point for brush / selection / AI pixel masks.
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
}

export interface TextLayer extends BaseLayer {
  kind: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number; // 300..900
  fontStyle: 'normal' | 'italic';
  color: string;
  align: TextAlignMode;
  direction?: 'auto' | 'ltr' | 'rtl';
  lineHeight: number;
  letterSpacing: number;
  strokeColor?: string;
  strokeWidth?: number;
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

export type PhotoLayer = ImageLayer | TextLayer | ShapeLayer;

/**
 * Shared Lightroom-style color adjustment parameters.
 * Preserved identically for compatibility with src/lib/colorPresets.ts
 * and ready to feed both Canvas2D and upcoming WebGL2 shader uniforms.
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
  // Effects
  clarity: number; // -100..100
  blur: number; // 0..20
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
  blur: 0,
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
  exportQuality: number; // 0.1..1 for JPG
}

export interface SnapGuide {
  orientation: 'V' | 'H';
  /** Coordinate along the perpendicular axis in document space */
  position: number;
  /** Visible segment start/end along the guide axis */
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
    (adj.blur ?? 0) === 0 &&
    (adj.vignette ?? 0) === 0 &&
    (adj.grain ?? 0) === 0 &&
    (adj.fade ?? 0) === 0
  );
}
