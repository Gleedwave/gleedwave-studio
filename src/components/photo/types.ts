import type { CubeLutData } from '../../lib/colorPresets';

export type CanvasTheme = 'dark' | 'light';

export type PhotoLeftTab =
  | 'images'
  | 'transform'
  | 'adjust'
  | 'masking'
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
  | 'magic-wand'
  | 'wb-eyedropper'
  | 'mask-brush'
  | 'mask-color-picker'
  | 'layer-mask-brush'
  | 'layer-mask-eraser'
  | 'skin-smooth-brush'
  | 'lens-focus-picker'
  | 'point-color-eyedropper';

export type ObjectRemovalMode = 'brush' | 'click';

export interface SmartSelectPoint {
  x: number;
  y: number;
  label: 1 | 0;
}

export interface LensBlurState {
  enabled: boolean;
  blurStrength: number; // 0..100
  focusDistance: number; // 0..100 (0 = far, 100 = near)
  focusRange: number; // 0..100
  focusPoint: { x: number; y: number } | null;
}

export const DEFAULT_LENS_BLUR: LensBlurState = {
  enabled: false,
  blurStrength: 45,
  focusDistance: 75,
  focusRange: 28,
  focusPoint: null,
};

export interface DepthRelightState {
  enabled: boolean;
  /** Normalized horizontal light position 0..1 */
  lightX: number;
  /** Normalized vertical light position 0..1 */
  lightY: number;
  /** Light depth plane 0 (background) .. 100 (foreground) */
  lightDepth: number;
  /** Light intensity 0..100 */
  intensity: number;
  /** Falloff / radius 10..100 */
  radius: number;
  /** Hex light color */
  lightColor: string;
  /** Ambient balance -50..+50 (dims or lifts unlit regions) */
  ambientBalance: number;
}

export const DEFAULT_DEPTH_RELIGHT: DepthRelightState = {
  enabled: false,
  lightX: 0.34,
  lightY: 0.28,
  lightDepth: 72,
  intensity: 62,
  radius: 56,
  lightColor: '#fff5e4',
  ambientBalance: -15,
};

export interface RelightColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const RELIGHT_COLOR_PRESETS: RelightColorPreset[] = [
  { id: 'neutral', label: 'Neutral', hex: '#ffffff' },
  { id: 'golden', label: 'Golden Sun', hex: '#ffb347' },
  { id: 'cool-rim', label: 'Cool Rim', hex: '#60a5fa' },
  { id: 'softbox', label: 'Softbox', hex: '#fff5e4' },
  { id: 'neon-magenta', label: 'Magenta', hex: '#f43f8e' },
  { id: 'neon-cyan', label: 'Cyan', hex: '#22d3ee' },
];

export interface FaceRestoreState {
  enabled: boolean;
  /** Recovery strength 0..100 (default 65) */
  strength: number;
  /** Eye & feature detail crispness 0..100 (default 40) */
  eyeCrispness: number;
  /** Number of detected faces in active photo */
  detectedFaces: number;
}

export const DEFAULT_FACE_RESTORE: FaceRestoreState = {
  enabled: false,
  strength: 65,
  eyeCrispness: 40,
  detectedFaces: 0,
};

export interface AiDenoiseState {
  enabled: boolean;
  /** Luminance & overall denoise strength 0..100 (default 50) */
  strength: number;
  /** Edge & fine detail preservation 0..100 (default 50) */
  preserveDetail: number;
  /** Chroma / color noise reduction 0..100 (default 60) */
  colorNoise: number;
}

export const DEFAULT_AI_DENOISE: AiDenoiseState = {
  enabled: false,
  strength: 50,
  preserveDetail: 50,
  colorNoise: 60,
};

export interface ColorizeState {
  enabled: boolean;
  /** Blend intensity 0..100 (default 100 = full DDColor-tiny chroma) */
  intensity: number;
  /** CIELAB chroma vibrance 0..100 (50 = 1.0x neutral) */
  vibrance: number;
}

export const DEFAULT_COLORIZE: ColorizeState = {
  enabled: false,
  intensity: 100,
  vibrance: 50,
};

export interface ScratchRepairState {
  enabled: boolean;
  /** Detection sensitivity 0..100 (default 50) */
  sensitivity: number;
  /** Morphological mask dilation in pixels (0..4, default 2) */
  dilationPx: number;
  /** Toggle Rubylith overlay of detected scratches/cracks */
  showMask: boolean;
  /** Detected scratch mask coverage % */
  coveragePct: number;
  /** Number of dirty tiles repaired vs total */
  dirtyTiles: number;
}

export const DEFAULT_SCRATCH_REPAIR: ScratchRepairState = {
  enabled: false,
  sensitivity: 50,
  dilationPx: 2,
  showMask: false,
  coveragePct: 0,
  dirtyTiles: 0,
};

export interface AutoRestoreState {
  enableScratchRepair: boolean;
  enableFaceRestore: boolean;
  enableColorize: boolean;
  enableUpscale2x: boolean;
}

export const DEFAULT_AUTO_RESTORE: AutoRestoreState = {
  enableScratchRepair: true,
  enableFaceRestore: true,
  enableUpscale2x: true,
  enableColorize: true,
};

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
  /** Shift mask edge inward (-20) or outward (+20) without hard binary thresholding */
  edgeShift?: number; // -20..20
  /** Smooth jagged alpha edges (0..20) */
  smooth?: number; // 0..20
  /** Color-bleed / fringe decontamination around semi-transparent hair/fur edges (0..100) */
  decontaminate?: number; // 0..100
  /** Horizon feathering fade for Sky Replace masks (0..100) */
  fadeEdge?: number; // 0..100
  /** Semantic role of this mask */
  kind?: 'cutout' | 'sky' | 'selection' | 'custom';
  /** ONNX model identifier that produced this mask */
  modelId?: string;
  /** Execution provider backend used ('webgpu' | 'wasm') */
  backend?: 'webgpu' | 'wasm';
  /** Grayscale/alpha PNG data URL (white RGB + 8-bit soft alpha matte) */
  maskDataUrl: string | null;
  width: number;
  height: number;
}

export interface SkyLayerConfig {
  presetId: string;
  targetLayerId: string;
  shiftEdge: number; // -20..20
  fadeEdge: number; // 0..100
  brightness: number; // -100..100
  temperature: number; // -100..100
  skyScale: number; // 100..200 (%)
  flipHorizontal: boolean;
  horizonPosition: number; // -50..50 (%)
  foregroundLighting: number; // 0..100
  foregroundColor: number; // 0..100
  waterReflection: boolean;
  reflectionOpacity: number; // 0..100
  horizonY: number; // 0..1 estimated horizon line
  dominantRgb: [number, number, number];
  luminance: number; // 0..1
}

export interface SkyForegroundMatch {
  enabled: boolean;
  lighting: number; // 0..100
  color: number; // 0..100
  dominantRgb: [number, number, number];
  luminance: number; // 0..1
  horizonY: number; // 0..1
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

export interface SkinSmoothConfig {
  enabled: boolean;
  /** Smoothing strength 0..100 */
  amount: number;
  /** Fine skin pore / micro-texture preservation 0..100 */
  texture: number;
  /** When true, only smooths areas painted with the Smooth Skin brush */
  brushMode: boolean;
  /** Normalized 0..1 brush dabs when brushMode is enabled */
  brushStrokes?: LocalMaskBrushStroke[];
}

export const DEFAULT_SKIN_SMOOTH: SkinSmoothConfig = {
  enabled: false,
  amount: 55,
  texture: 45,
  brushMode: false,
  brushStrokes: [],
};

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
  /** Non-destructive Lightroom-style local adjustment masks (Radial, Linear, Sky, Subject, Brush, etc.) */
  localMasks?: PhotoLocalMask[];
  /** Non-destructive client-side edge-preserving skin smoothing retouch */
  skinSmooth?: SkinSmoothConfig | null;
  /** Optional photo frame mask shape that clips the image */
  frameMask?: FrameMaskKind;
  /** Present on dedicated Sky Replace layers */
  skyConfig?: SkyLayerConfig | null;
  /** Present on foreground/background photo layers when Sky Foreground Match is active */
  skyForegroundMatch?: SkyForegroundMatch | null;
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

export type WhiteBalancePreset =
  | 'as-shot'
  | 'auto'
  | 'daylight'
  | 'cloudy'
  | 'shade'
  | 'tungsten'
  | 'fluorescent'
  | 'flash'
  | 'custom';

export const WHITE_BALANCE_PRESETS: {
  id: WhiteBalancePreset;
  label: string;
  temp: number;
  tint: number;
}[] = [
  { id: 'as-shot', label: 'As Shot', temp: 0, tint: 0 },
  { id: 'auto', label: 'Auto', temp: 0, tint: 0 },
  { id: 'daylight', label: 'Daylight', temp: 6, tint: 2 },
  { id: 'cloudy', label: 'Cloudy', temp: 18, tint: 4 },
  { id: 'shade', label: 'Shade', temp: 30, tint: 6 },
  { id: 'tungsten', label: 'Tungsten', temp: -34, tint: -4 },
  { id: 'fluorescent', label: 'Fluorescent', temp: -14, tint: 16 },
  { id: 'flash', label: 'Flash', temp: 10, tint: 0 },
  { id: 'custom', label: 'Custom', temp: 0, tint: 0 },
];

export type BuiltinEditProfileId =
  | 'color'
  | 'portrait'
  | 'landscape'
  | 'vivid'
  | 'neutral'
  | 'monochrome';

export const BUILTIN_EDIT_PROFILES: {
  id: BuiltinEditProfileId;
  label: string;
  adjustments: Partial<ColorAdjustments>;
}[] = [
  { id: 'color', label: 'Color', adjustments: { grayscale: 0 } },
  {
    id: 'portrait',
    label: 'Portrait',
    adjustments: {
      contrast: -6,
      highlights: -10,
      shadows: 12,
      temperature: 6,
      vibrance: 10,
      saturation: -4,
      clarity: -6,
      grayscale: 0,
    },
  },
  {
    id: 'landscape',
    label: 'Landscape',
    adjustments: {
      contrast: 12,
      highlights: -14,
      shadows: 10,
      vibrance: 24,
      saturation: 8,
      clarity: 14,
      dehaze: 10,
      grayscale: 0,
    },
  },
  {
    id: 'vivid',
    label: 'Vivid',
    adjustments: {
      contrast: 18,
      vibrance: 32,
      saturation: 18,
      clarity: 10,
      grayscale: 0,
    },
  },
  {
    id: 'neutral',
    label: 'Neutral',
    adjustments: {
      contrast: -8,
      saturation: -10,
      vibrance: -6,
      grayscale: 0,
    },
  },
  {
    id: 'monochrome',
    label: 'Monochrome / B&W',
    adjustments: {
      grayscale: 100,
      contrast: 14,
    },
  },
];

export interface ColorWheelValue {
  hue: number; // 0..360 deg
  sat: number; // 0..100
  lum: number; // -100..100
}

export interface ColorGradingConfig {
  shadows: ColorWheelValue;
  midtones: ColorWheelValue;
  highlights: ColorWheelValue;
  blending: number; // 0..100 (default 50)
  balance: number; // -100..100 (default 0)
}

export function createDefaultColorGrading(): ColorGradingConfig {
  return {
    shadows: { hue: 0, sat: 0, lum: 0 },
    midtones: { hue: 0, sat: 0, lum: 0 },
    highlights: { hue: 0, sat: 0, lum: 0 },
    blending: 50,
    balance: 0,
  };
}

export function isColorGradingNeutral(cg?: ColorGradingConfig): boolean {
  if (!cg) return true;
  const wheelNeutral = (w?: ColorWheelValue) => !w || (w.sat === 0 && w.lum === 0);
  return wheelNeutral(cg.shadows) && wheelNeutral(cg.midtones) && wheelNeutral(cg.highlights);
}

export type LocalMaskKind =
  | 'subject'
  | 'sky'
  | 'background'
  | 'object'
  | 'face'
  | 'eyes'
  | 'skin-body'
  | 'hair'
  | 'clothes'
  | 'brush'
  | 'linear'
  | 'radial'
  | 'luminance'
  | 'color';

export interface LocalMaskBrushStroke {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  r: number; // 0.01..0.35 normalized radius
  erase?: boolean;
}

export interface LocalMaskAdjustments {
  temperature: number; // -100..100
  tint: number; // -100..100
  exposure: number; // -5..5 EV
  contrast: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  whites: number; // -100..100
  blacks: number; // -100..100
  texture: number; // -100..100
  clarity: number; // -100..100
  dehaze: number; // -100..100
  hue: number; // -180..180
  saturation: number; // -100..100
  sharpness: number; // 0..100
}

export const DEFAULT_LOCAL_MASK_ADJUSTMENTS: LocalMaskAdjustments = {
  temperature: 0,
  tint: 0,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  texture: 0,
  clarity: 0,
  dehaze: 0,
  hue: 0,
  saturation: 0,
  sharpness: 0,
};

export interface PhotoLocalMask {
  id: string;
  name: string;
  kind: LocalMaskKind;
  visible: boolean;
  inverted: boolean;
  mode: 'add' | 'subtract';
  // Geometry (normalized 0..1 relative to image)
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  rotation: number; // degrees
  feather: number; // 0..100
  // Range controls (luminance / color)
  lumaMin: number; // 0..100
  lumaMax: number; // 0..100
  targetColor: [number, number, number]; // 0..1 RGB
  colorRange: number; // 1..100 (Refine)
  colorSamples?: {
    id: string;
    rgb: [number, number, number];
    lab: [number, number, number];
    spread?: [number, number, number];
    mode: 'add' | 'subtract';
  }[];
  shadowInvariant?: boolean;
  // Brush strokes (when kind === 'brush')
  strokes?: LocalMaskBrushStroke[];
  // Compact raster alpha grid (0..255) for AI Object & People Part masks
  alphaGrid?: { w: number; h: number; data: number[] };
  // Per-mask local adjustments
  adjustments: LocalMaskAdjustments;
}

export function createDefaultLocalMask(kind: LocalMaskKind, index = 1): PhotoLocalMask {
  const defaultNames: Record<LocalMaskKind, string> = {
    subject: 'Subject',
    sky: 'Sky',
    background: 'Background',
    object: `Object ${index}`,
    face: `Face ${index}`,
    eyes: `Eyes ${index}`,
    'skin-body': `Skin / Body ${index}`,
    hair: `Hair ${index}`,
    clothes: `Clothes ${index}`,
    brush: `Brush ${index}`,
    linear: `Linear Gradient ${index}`,
    radial: `Radial Gradient ${index}`,
    luminance: `Luminance Range ${index}`,
    color: `Color Range ${index}`,
  };
  return {
    id: createLayerId('mask'),
    name: defaultNames[kind],
    kind,
    visible: true,
    inverted: false,
    mode: 'add',
    cx: 0.5,
    cy: 0.45,
    rx: 0.28,
    ry: 0.24,
    x1: 0.5,
    y1: 0.15,
    x2: 0.5,
    y2: 0.65,
    rotation: 0,
    feather: 50,
    lumaMin: 40,
    lumaMax: 100,
    targetColor: [0.22, 0.52, 0.92],
    colorRange: 38,
    strokes: [],
    adjustments: { ...DEFAULT_LOCAL_MASK_ADJUSTMENTS },
  };
}

export function isLocalMaskAdjustmentsNeutral(adj?: Partial<LocalMaskAdjustments>): boolean {
  if (!adj) return true;
  return (
    (adj.temperature ?? 0) === 0 &&
    (adj.tint ?? 0) === 0 &&
    Math.abs(adj.exposure ?? 0) < 0.001 &&
    (adj.contrast ?? 0) === 0 &&
    (adj.highlights ?? 0) === 0 &&
    (adj.shadows ?? 0) === 0 &&
    (adj.whites ?? 0) === 0 &&
    (adj.blacks ?? 0) === 0 &&
    (adj.texture ?? 0) === 0 &&
    (adj.clarity ?? 0) === 0 &&
    (adj.dehaze ?? 0) === 0 &&
    (adj.hue ?? 0) === 0 &&
    (adj.saturation ?? 0) === 0 &&
    (adj.sharpness ?? 0) === 0
  );
}

export function hasActiveLocalMasks(masks?: PhotoLocalMask[]): boolean {
  if (!masks || masks.length === 0) return false;
  return masks.some((m) => m.visible && !isLocalMaskAdjustmentsNeutral(m.adjustments));
}

/**
 * Shared Lightroom-style color adjustment parameters.
 * Preserved identically for compatibility with src/lib/colorPresets.ts
 * and extended for Lightcraft / Lightroom WebGL2 & Canvas2D grading.
 */
export interface PointColorConfig {
  enabled: boolean;
  /** Sampled target RGB in 0..1 */
  targetRgb: [number, number, number];
  /** Hue shift in degrees: -180..+180 */
  hueShift: number;
  /** Saturation shift: -100..+100 */
  saturationShift: number;
  /** Luminance shift: -100..+100 */
  luminanceShift: number;
  /** Selectivity range: 10..100 */
  range: number;
}

export const DEFAULT_POINT_COLOR: PointColorConfig = {
  enabled: false,
  targetRgb: [0.22, 0.55, 0.92],
  hueShift: 0,
  saturationShift: 0,
  luminanceShift: 0,
  range: 50,
};

export function isPointColorNeutral(pc?: PointColorConfig): boolean {
  if (!pc || !pc.enabled) return true;
  return (
    Math.abs(pc.hueShift) < 0.01 &&
    Math.abs(pc.saturationShift) < 0.01 &&
    Math.abs(pc.luminanceShift) < 0.01
  );
}

export interface ColorAdjustments {
  // Profile & WB
  profile?: string;
  whiteBalance?: WhiteBalancePreset;
  // Light
  exposure: number; // -100..100 (mapped to -5.00..+5.00 EV as exposure/20)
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
  // Detail & Effects
  texture?: number; // -100..100
  clarity: number; // -100..100
  sharpen?: number; // 0..100
  sharpenRadius?: number; // 0.5..5
  sharpenDetail?: number; // 0..100
  sharpenMasking?: number; // 0..100
  noiseReduction?: number; // 0..100
  colorNoiseReduction?: number; // 0..100
  dehaze?: number; // -100..100
  // Levels
  levelsBlack?: number; // 0..240
  levelsMid?: number; // 0.2..3.0 (default 1.0)
  levelsWhite?: number; // 15..255 (default 255)
  // Tone Curve, HSL Mixer, 3-Way Color Grading & Point Color
  toneCurve?: ToneCurveData;
  hsl?: Partial<HslMixerMap>;
  colorGrading?: ColorGradingConfig;
  pointColor?: PointColorConfig;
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
  /** Vertical perspective / keystone correction (-100..+100) */
  perspectiveV?: number;
  /** Horizontal perspective / keystone correction (-100..+100) */
  perspectiveH?: number;
  /** Radial lens barrel/pincushion distortion (-100..+100) */
  lensDistortion?: number;
  /** Chromatic aberration defringe strength (0..100) */
  defringe?: number;
  vignette: number; // -100..100
  vignetteMidpoint?: number; // 0..100
  vignetteRoundness?: number; // -100..100
  vignetteFeather?: number; // 0..100
  grain: number; // 0..100
  grainSize?: number; // 0..100
  grainRoughness?: number; // 0..100
  fade: number; // 0..100
}

export const DEFAULT_ADJUSTMENTS: ColorAdjustments = {
  profile: 'color',
  whiteBalance: 'as-shot',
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
  texture: 0,
  clarity: 0,
  sharpen: 0,
  sharpenRadius: 1.5,
  sharpenDetail: 25,
  sharpenMasking: 0,
  noiseReduction: 0,
  colorNoiseReduction: 0,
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
  perspectiveV: 0,
  perspectiveH: 0,
  lensDistortion: 0,
  defringe: 0,
  vignette: 0,
  vignetteMidpoint: 50,
  vignetteRoundness: 0,
  vignetteFeather: 50,
  grain: 0,
  grainSize: 25,
  grainRoughness: 50,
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
  shadowsClipped?: boolean;
  highlightsClipped?: boolean;
  shadowClipColor?: string;
  highlightClipColor?: string;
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

export type FilmstripFilter = 'all' | 'project' | 'imported' | 'favorites' | 'picks' | 'stock';

export type PhotoFlag = 'none' | 'pick' | 'reject';

export type LibraryViewMode = 'filmstrip' | 'grid' | 'masonry';

export type LibraryCollection =
  | 'all'
  | 'recent'
  | 'picks'
  | 'by-date'
  | 'deleted'
  | `album:${string}`;

export interface PhotoAlbum {
  id: string;
  name: string;
  photoIds: string[];
}

export interface PhotoMeta {
  rating: number; // 0..5
  flag: PhotoFlag;
  deleted?: boolean;
  addedAt?: number;
}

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
  /** Lightweight file reference for lazy decoding & on-demand <=240px thumbnails */
  sourceFile?: File;
}

export interface CopySettingsMask {
  lightTone: boolean;
  colorPoint: boolean;
  toneCurve: boolean;
  colorWheels: boolean;
  detailEffects: boolean;
  preset: boolean;
  crop: boolean;
}

export const DEFAULT_COPY_SETTINGS_MASK: CopySettingsMask = {
  lightTone: true,
  colorPoint: true,
  toneCurve: true,
  colorWheels: true,
  detailEffects: true,
  preset: true,
  crop: false,
};

export interface CopiedPhotoEdits {
  adjustments: Partial<ColorAdjustments>;
  activeLut: ActiveLutState | null;
  localMasks?: PhotoLocalMask[];
  cropAspect?: CropAspectPreset;
  mask?: CopySettingsMask;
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
    (adj.texture ?? 0) === 0 &&
    (adj.clarity ?? 0) === 0 &&
    (adj.sharpen ?? 0) === 0 &&
    (adj.noiseReduction ?? 0) === 0 &&
    (adj.colorNoiseReduction ?? 0) === 0 &&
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
    (adj.perspectiveV ?? 0) === 0 &&
    (adj.perspectiveH ?? 0) === 0 &&
    (adj.lensDistortion ?? 0) === 0 &&
    (adj.defringe ?? 0) === 0 &&
    (adj.vignette ?? 0) === 0 &&
    (adj.grain ?? 0) === 0 &&
    (adj.fade ?? 0) === 0 &&
    isToneCurveNeutral(adj.toneCurve) &&
    isHslNeutral(adj.hsl) &&
    isColorGradingNeutral(adj.colorGrading) &&
    isPointColorNeutral(adj.pointColor)
  );
}

export function applyTextCaseTransform(text: string, mode?: TextCaseTransform): string {
  if (!mode || mode === 'none') return text;
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  return text.replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
}
