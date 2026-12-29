export type BrushCategoryId =
  | 'sketching'
  | 'inking'
  | 'drawing'
  | 'painting'
  | 'artistic'
  | 'calligraphy'
  | 'airbrushing'
  | 'textures'
  | 'charcoals'
  | 'spraypaints'
  | 'watercolor'
  | 'smudge-eraser';

export type BrushTipShape =
  | 'round'
  | 'soft'
  | 'flat'
  | 'calligraphy'
  | 'pencil-grain'
  | 'bristle'
  | 'charcoal'
  | 'spatter'
  | 'watercolor'
  | 'texture-halftone'
  | 'texture-crosshatch'
  | 'texture-stipple'
  | 'marker';

export type PaintToolMode = 'brush' | 'smudge' | 'eraser' | 'eyedropper';

export interface BrushCategoryMeta {
  id: BrushCategoryId;
  label: string;
}

export interface BrushPreset {
  id: string;
  name: string;
  category: BrushCategoryId;
  tipShape: BrushTipShape;
  defaultSize: number;
  defaultOpacity: number;
  /** Fraction of brush diameter between consecutive stamps (0.04 - 0.9) */
  spacing: number;
  /** Positional scatter relative to brush radius (0 - 1.5) */
  scatter: number;
  /** Random size variation per stamp (0 - 0.85) */
  sizeJitter: number;
  /** Random opacity variation per stamp (0 - 0.85) */
  opacityJitter: number;
  /** Random rotation jitter (0 - 1, multiplied by 2π) */
  angleJitter: number;
  /** Exponential pointer smoothing (0 - 0.92) */
  smoothing: number;
  /** Radial edge hardness (0 - 1) */
  hardness: number;
  /** Per-stamp opacity accumulation / flow (0.04 - 1) */
  flow: number;
  /** Taper ratio at stroke start (0 - 0.5) */
  taperStart: number;
  /** Taper ratio at stroke end (0 - 0.5) */
  taperEnd: number;
  /** Pressure/velocity influence on stroke size (0 - 1) */
  pressureSize: number;
  /** Pressure/velocity influence on stroke opacity (0 - 1) */
  pressureOpacity: number;
  /** Nib angle in radians (used by calligraphy, flat, marker) */
  nibAngle?: number;
  /** Nib aspect ratio 0.12 - 1 (minor/major axis) */
  nibRatio?: number;
  /** Paper/surface grain modulation (0 - 1) */
  grainAmount?: number;
  /** Watercolor rim/pigment edge accumulation (0 - 1) */
  wetMix?: number;
  /** Default smudge pull strength when used with Smudge tool (0 - 1) */
  smudgeStrength?: number;
  /** Whether the user created or duplicated this brush */
  isCustom?: boolean;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
  time: number;
}
