export type PhotoTool =
  | 'select'
  | 'crop'
  | 'brush'
  | 'eraser'
  | 'text'
  | 'shape'
  | 'eyedropper'
  | 'hand'
  | 'zoom';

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

export type LayerKind = 'raster' | 'text' | 'shape';
export type ShapeKind = 'rect' | 'rounded-rect' | 'ellipse' | 'triangle' | 'star' | 'line';
export type TextAlignMode = 'left' | 'center' | 'right';
export type ExportMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type ResamplingQuality = 'smooth' | 'pixelated';
export type CropAspectPreset = 'free' | '1:1' | '4:5' | '16:9' | '9:16' | '4:3' | '3:2';
export type CanvasTheme = 'dark' | 'light';

export interface BaseLayer {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..100
  blendMode: LayerBlendMode;
  x: number; // top-left X in document pixels
  y: number; // top-left Y in document pixels
  width: number;
  height: number;
  rotation: number; // degrees
  flipX: boolean;
  flipY: boolean;
}

export interface RasterLayer extends BaseLayer {
  kind: 'raster';
  /** PNG data URL representing the raster layer's pixel buffer */
  dataUrl: string;
  /** Intrinsic bitmap dimensions of dataUrl */
  bitmapWidth: number;
  bitmapHeight: number;
}

export interface TextLayer extends BaseLayer {
  kind: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  align: TextAlignMode;
  lineHeight: number;
  shadow: boolean;
}

export interface ShapeLayer extends BaseLayer {
  kind: 'shape';
  shapeKind: ShapeKind;
  fillColor: string;
  fillEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;
  cornerRadius: number;
}

export type PhotoLayer = RasterLayer | TextLayer | ShapeLayer;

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

export interface LookPreset {
  id: string;
  name: string;
  swatch: [string, string, string];
  adjustments: Partial<ColorAdjustments>;
}

export const LOOK_PRESETS: LookPreset[] = [
  {
    id: 'clean-natural',
    name: 'Clean Natural',
    swatch: ['#e0f2fe', '#93c5fd', '#1e293b'],
    adjustments: {
      exposure: 6,
      contrast: 10,
      highlights: -10,
      shadows: 14,
      whites: 8,
      blacks: -4,
      temperature: 4,
      tint: 0,
      vibrance: 14,
      saturation: 4,
      clarity: 12,
      blur: 0,
      vignette: 8,
      grain: 0,
      fade: 0,
    },
  },
  {
    id: 'warm-film',
    name: 'Warm Film',
    swatch: ['#fde68a', '#f59e0b', '#78350f'],
    adjustments: {
      exposure: 8,
      contrast: 14,
      highlights: -18,
      shadows: 18,
      whites: 6,
      blacks: 10,
      temperature: 26,
      tint: 8,
      vibrance: 12,
      saturation: -6,
      clarity: 6,
      blur: 0,
      vignette: 22,
      grain: 22,
      fade: 18,
    },
  },
  {
    id: 'moody-dark',
    name: 'Moody Dark',
    swatch: ['#334155', '#1e293b', '#020617'],
    adjustments: {
      exposure: -14,
      contrast: 26,
      highlights: -26,
      shadows: -12,
      whites: -8,
      blacks: -22,
      temperature: -10,
      tint: -4,
      vibrance: -12,
      saturation: -18,
      clarity: 24,
      blur: 0,
      vignette: 42,
      grain: 14,
      fade: 8,
    },
  },
  {
    id: 'high-contrast-bw',
    name: 'High-Contrast B&W',
    swatch: ['#f8fafc', '#64748b', '#09090b'],
    adjustments: {
      exposure: 4,
      contrast: 46,
      highlights: 12,
      shadows: -16,
      whites: 22,
      blacks: -24,
      temperature: 0,
      tint: 0,
      vibrance: 0,
      saturation: -100,
      clarity: 34,
      blur: 0,
      vignette: 28,
      grain: 18,
      fade: 4,
    },
  },
  {
    id: 'cool-cinema',
    name: 'Cool Cinema',
    swatch: ['#22d3ee', '#0284c7', '#0f172a'],
    adjustments: {
      exposure: -4,
      contrast: 22,
      highlights: -16,
      shadows: 12,
      whites: 4,
      blacks: -12,
      temperature: -24,
      tint: -8,
      vibrance: 18,
      saturation: -8,
      clarity: 18,
      blur: 0,
      vignette: 32,
      grain: 10,
      fade: 10,
    },
  },
];

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
  straighten: number; // -45..45 degrees
  aspect: CropAspectPreset;
}

export interface BrushSettings {
  size: number;
  hardness: number; // 0..100
  opacity: number; // 1..100
  color: string;
}

export interface ShapeToolSettings {
  shapeKind: ShapeKind;
  fillColor: string;
  fillEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;
  cornerRadius: number;
}

export interface TextToolSettings {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  align: TextAlignMode;
  shadow: boolean;
}

export type WatermarkCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface BrandWatermarkConfig {
  enabled: boolean;
  mode: 'logo' | 'text';
  corner: WatermarkCorner;
  opacity: number; // 0.1 .. 1
}

export const DEFAULT_BRAND_WATERMARK: BrandWatermarkConfig = {
  enabled: false,
  mode: 'logo',
  corner: 'bottom-right',
  opacity: 0.78,
};

export interface PhotoDocumentSnapshot {
  docWidth: number;
  docHeight: number;
  layers: PhotoLayer[]; // ordered bottom-to-top (index 0 = background, last = topmost)
  selectedLayerId: string | null;
  adjustments: ColorAdjustments;
  activePresetId: string | null;
}

export interface PhotoProjectState extends PhotoDocumentSnapshot {
  version: 2;
  theme: CanvasTheme;
  showRulers: boolean;
  showGuides: boolean;
  exportFormat: ExportMime;
  exportQuality: number; // 0.1..1
  exportResampling: ResamplingQuality;
  presetIntensity: number; // 0..100
  brandWatermark: BrandWatermarkConfig;
}

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxCount: number;
}

export function createLayerId(prefix = 'layer'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function blendModeToCompositeOp(mode: LayerBlendMode): GlobalCompositeOperation {
  if (mode === 'normal') return 'source-over';
  return mode;
}

export function formatFileBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function mimeToExt(mime: ExportMime): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  return 'png';
}

export function aspectRatioNumber(preset: CropAspectPreset): number | null {
  switch (preset) {
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    case '4:3':
      return 4 / 3;
    case '3:2':
      return 3 / 2;
    case 'free':
    default:
      return null;
  }
}
