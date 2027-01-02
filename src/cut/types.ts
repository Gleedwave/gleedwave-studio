import {
  DEFAULT_CAPTION_STYLE,
  type CaptionCue,
  type CaptionStyle,
} from './srtUtils';
import {
  evaluateEasedFade,
  type CubicBezierControlPoints,
  type EasingPresetName,
} from './keyframeEasing';

export type MediaKind = 'video' | 'audio' | 'image';
export type TrackId = 'V2' | 'V1' | 'A1' | 'A2' | 'T1' | 'O1';
export type TrackHeightPreset = 'S' | 'M' | 'L';
/** Lane id: a core TrackId or a user-added lane such as 'V3', 'T2', 'O2', 'A3', 'S1'. */
export type LaneId = string;
export type ExtraTrackKind = 'video' | 'text' | 'overlay' | 'audio' | 'sfx';
export interface ExtraTrack {
  id: LaneId;
  kind: ExtraTrackKind;
}
export const EXTRA_TRACK_PREFIX: Record<ExtraTrackKind, string> = {
  video: 'V',
  text: 'T',
  overlay: 'O',
  audio: 'A',
  sfx: 'S',
};
export const DEFAULT_TRACK_ORDER: TrackId[] = ['T1', 'O1', 'V2', 'V1', 'A1', 'A2'];
export const TRACK_HEIGHT_PRESETS: Record<TrackHeightPreset, Record<TrackId, number>> = {
  S: { T1: 34, O1: 34, V2: 48, V1: 48, A1: 42, A2: 42 },
  M: { T1: 36, O1: 36, V2: 50, V1: 52, A1: 44, A2: 44 },
  L: { T1: 42, O1: 42, V2: 64, V1: 72, A1: 58, A2: 56 },
};
export type OverlayPosition = 'top' | 'center' | 'bottom';
export type CutPageTab = 'media' | 'edit' | 'color' | 'deliver';
export type TimelineTool = 'select' | 'blade' | 'ripple' | 'roll' | 'slip' | 'slide';
export type ProxyQuality = 'full' | 'half' | 'quarter';
export type TransitionKind =
  | 'none'
  | 'cross-dissolve'
  | 'dip-to-black'
  | 'dip-to-white'
  | 'slide-left'
  | 'slide-right'
  | 'wipe'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-blur'
  | 'whip-pan'
  | 'glitch'
  | 'blur-dissolve'
  | 'spin';
export type ScopeMode = 'waveform' | 'parade' | 'vectorscope' | 'histogram';
export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:5' | '21:9';
export type ReframeMode = 'fit' | 'fill';
export type SpeedRampPresetId =
  | 'constant'
  | 'hero'
  | 'bullet'
  | 'montage'
  | 'jump-cut'
  | 'flash-in'
  | 'flash-out'
  | 'custom';
export type KeyframeEasing =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'bezier'
  | 'overshoot'
  | 'custom';
export type AnimatableProp =
  | 'posX'
  | 'posY'
  | 'scale'
  | 'rotation'
  | 'opacity'
  | 'volume'
  | 'filterIntensity';
export type TitleAnimationId =
  | 'none'
  | 'fade'
  | 'pop'
  | 'slide'
  | 'typewriter'
  | 'glitch';
export type ExportFormatId = 'mp4' | 'webm' | 'mov' | 'mkv' | 'gif' | 'mp3' | 'flac' | 'wav';
export type ResolutionTier = '720p' | '1080p' | '2k' | '4k';
export type ExportQualityPreset = 'draft' | 'web' | 'high' | 'master';
export type ExportRangeMode = 'entire' | 'inout';

export interface SpeedRampPoint {
  t: number; // 0 .. 1 normalized clip position
  speed: number; // 0.25 .. 8
}

export interface KeyframePoint {
  id: string;
  time: number; // local seconds from clip start
  value: number;
  easing: KeyframeEasing;
  /** Optional custom cubic-bezier(x1, y1, x2, y2) control points. */
  bezier?: [number, number, number, number];
}

export interface CurvePoint {
  x: number; // 0 .. 1
  y: number; // 0 .. 1
}

export interface ColorCurvesState {
  yrgb: CurvePoint[];
  hueVsHue: CurvePoint[];
  hueVsSat: CurvePoint[];
  hueVsLum: CurvePoint[];
}

export interface ChromaKeyState {
  enabled: boolean;
  color: string; // hex e.g. #00b140
  threshold: number; // 0 .. 100 (Similarity)
  feather: number; // 0 .. 100 (Smoothness)
  spill?: number; // 0 .. 100 (Spill suppression)
}

export const ASPECT_RATIO_DIMENSIONS: Record<
  AspectRatioPreset,
  { width: number; height: number; label: string }
> = {
  '16:9': { width: 1920, height: 1080, label: '16:9 · YouTube / Landscape' },
  '9:16': { width: 1080, height: 1920, label: '9:16 · Shorts / Reels / TikTok' },
  '1:1': { width: 1080, height: 1080, label: '1:1 · Square Feed' },
  '4:5': { width: 1080, height: 1350, label: '4:5 · Portrait Social' },
  '21:9': { width: 2560, height: 1080, label: '21:9 · Cinema Ultrawide' },
};

export type InspectorTabId =
  | 'filters'
  | 'adjust'
  | 'effects'
  | 'captions'
  | 'speed'
  | 'fade'
  | 'volume'
  | 'voice'
  | 'mask'
  | 'crop'
  | 'opacity'
  | 'text';
export type VideoMaskShape =
  | 'none'
  | 'linear'
  | 'radial'
  | 'rectangle'
  | 'rounded'
  | 'circle'
  | 'oval'
  | 'split-left';
export type VideoBlendModeGroup =
  | 'Normal'
  | 'Darken'
  | 'Lighten'
  | 'Contrast'
  | 'Inversion'
  | 'Component';

export type VideoBlendMode =
  | 'normal'
  | 'darken'
  | 'multiply'
  | 'color-burn'
  | 'linear-burn'
  | 'lighten'
  | 'screen'
  | 'color-dodge'
  | 'add'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'vivid-light'
  | 'linear-light'
  | 'pin-light'
  | 'difference'
  | 'exclusion'
  | 'subtract'
  | 'divide'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

export type CssMixBlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'
  | 'plus-lighter';

export interface VideoBlendModeSpec {
  id: VideoBlendMode;
  label: string;
  group: VideoBlendModeGroup;
  shaderId: number;
  cssOp: CssMixBlendMode;
  canvasOp: GlobalCompositeOperation;
  ffmpegMode: string;
}

export const VIDEO_BLEND_MODES: readonly VideoBlendModeSpec[] = [
  { id: 'normal', label: 'Normal', group: 'Normal', shaderId: 0, cssOp: 'normal', canvasOp: 'source-over', ffmpegMode: 'normal' },
  { id: 'darken', label: 'Darken', group: 'Darken', shaderId: 1, cssOp: 'darken', canvasOp: 'darken', ffmpegMode: 'darken' },
  { id: 'multiply', label: 'Multiply', group: 'Darken', shaderId: 2, cssOp: 'multiply', canvasOp: 'multiply', ffmpegMode: 'multiply' },
  { id: 'color-burn', label: 'Color Burn', group: 'Darken', shaderId: 3, cssOp: 'color-burn', canvasOp: 'color-burn', ffmpegMode: 'burn' },
  { id: 'linear-burn', label: 'Linear Burn', group: 'Darken', shaderId: 4, cssOp: 'multiply', canvasOp: 'multiply', ffmpegMode: 'burn' },
  { id: 'lighten', label: 'Lighten', group: 'Lighten', shaderId: 5, cssOp: 'lighten', canvasOp: 'lighten', ffmpegMode: 'lighten' },
  { id: 'screen', label: 'Screen', group: 'Lighten', shaderId: 6, cssOp: 'screen', canvasOp: 'screen', ffmpegMode: 'screen' },
  { id: 'color-dodge', label: 'Color Dodge', group: 'Lighten', shaderId: 7, cssOp: 'color-dodge', canvasOp: 'color-dodge', ffmpegMode: 'dodge' },
  { id: 'add', label: 'Add (Linear Dodge)', group: 'Lighten', shaderId: 8, cssOp: 'plus-lighter', canvasOp: 'lighter', ffmpegMode: 'addition' },
  { id: 'overlay', label: 'Overlay', group: 'Contrast', shaderId: 9, cssOp: 'overlay', canvasOp: 'overlay', ffmpegMode: 'overlay' },
  { id: 'soft-light', label: 'Soft Light', group: 'Contrast', shaderId: 10, cssOp: 'soft-light', canvasOp: 'soft-light', ffmpegMode: 'softlight' },
  { id: 'hard-light', label: 'Hard Light', group: 'Contrast', shaderId: 11, cssOp: 'hard-light', canvasOp: 'hard-light', ffmpegMode: 'hardlight' },
  { id: 'vivid-light', label: 'Vivid Light', group: 'Contrast', shaderId: 12, cssOp: 'hard-light', canvasOp: 'hard-light', ffmpegMode: 'vividlight' },
  { id: 'linear-light', label: 'Linear Light', group: 'Contrast', shaderId: 13, cssOp: 'hard-light', canvasOp: 'hard-light', ffmpegMode: 'linearlight' },
  { id: 'pin-light', label: 'Pin Light', group: 'Contrast', shaderId: 14, cssOp: 'hard-light', canvasOp: 'hard-light', ffmpegMode: 'pinlight' },
  { id: 'difference', label: 'Difference', group: 'Inversion', shaderId: 15, cssOp: 'difference', canvasOp: 'difference', ffmpegMode: 'difference' },
  { id: 'exclusion', label: 'Exclusion', group: 'Inversion', shaderId: 16, cssOp: 'exclusion', canvasOp: 'exclusion', ffmpegMode: 'exclusion' },
  { id: 'subtract', label: 'Subtract', group: 'Inversion', shaderId: 17, cssOp: 'difference', canvasOp: 'difference', ffmpegMode: 'subtract' },
  { id: 'divide', label: 'Divide', group: 'Inversion', shaderId: 18, cssOp: 'color-dodge', canvasOp: 'color-dodge', ffmpegMode: 'divide' },
  { id: 'hue', label: 'Hue', group: 'Component', shaderId: 19, cssOp: 'hue', canvasOp: 'hue', ffmpegMode: 'normal' },
  { id: 'saturation', label: 'Saturation', group: 'Component', shaderId: 20, cssOp: 'saturation', canvasOp: 'saturation', ffmpegMode: 'normal' },
  { id: 'color', label: 'Color', group: 'Component', shaderId: 21, cssOp: 'color', canvasOp: 'color', ffmpegMode: 'normal' },
  { id: 'luminosity', label: 'Luminosity', group: 'Component', shaderId: 22, cssOp: 'luminosity', canvasOp: 'luminosity', ffmpegMode: 'normal' },
] as const;

export function blendModeToCanvasOp(mode?: VideoBlendMode): GlobalCompositeOperation {
  const found = VIDEO_BLEND_MODES.find((m) => m.id === mode);
  return found ? found.canvasOp : 'source-over';
}

export function blendModeToCss(mode?: VideoBlendMode): CssMixBlendMode {
  const found = VIDEO_BLEND_MODES.find((m) => m.id === mode);
  return found ? found.cssOp : 'normal';
}

export function blendModeToFfmpeg(mode?: VideoBlendMode): string | undefined {
  if (!mode || mode === 'normal') return undefined;
  const found = VIDEO_BLEND_MODES.find((m) => m.id === mode);
  return found && found.ffmpegMode !== 'normal' ? found.ffmpegMode : undefined;
}
export type VoiceEffectId =
  | 'none'
  | 'child'
  | 'man'
  | 'woman'
  | 'robot'
  | 'alien'
  | 'ghost'
  | 'telephone'
  | 'megaphone'
  | 'fan'
  | 'deep'
  | 'duck'
  | 'chipmunk'
  | 'cave'
  | 'echo'
  | 'scratch';
export type DeliverPresetId =
  | 'youtube-1080p'
  | 'shorts-9x16'
  | 'prores-hq'
  | 'fast-copy'
  | 'wav-audio';

export interface ColorWheelValue {
  r: number; // -1 .. 1
  g: number; // -1 .. 1
  b: number; // -1 .. 1
  y: number; // -1 .. 1 master luminance offset
}

export interface LogColorWheelsState {
  shadow: ColorWheelValue;
  midtone: ColorWheelValue;
  highlights: ColorWheelValue;
  lowRange: number; // 0 .. 1 (default 0.333)
  highRange: number; // 0 .. 1 (default 0.550)
}

export interface CustomCurvesState {
  linked: boolean;
  activeChannels: { y: boolean; r: boolean; g: boolean; b: boolean };
  y: CurvePoint[];
  r: CurvePoint[];
  g: CurvePoint[];
  b: CurvePoint[];
  yGain: number; // 0 .. 100 (default 100)
  rGain: number; // 0 .. 100 (default 100)
  gGain: number; // 0 .. 100 (default 100)
  bGain: number; // 0 .. 100 (default 100)
  softClipLinked: boolean;
  softClipChannels: { r: boolean; g: boolean; b: boolean };
  softClip: {
    low: number; // 0 .. 100 (default 50)
    lowSoft: number; // 0 .. 100 (default 0)
    high: number; // 0 .. 100 (default 50)
    highSoft: number; // 0 .. 100 (default 0)
  };
}

export type ColorSliceVectorId =
  | 'red'
  | 'skin'
  | 'yellow'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'magenta';

export interface ColorSliceVector {
  enabled: boolean;
  center: number; // -0.5 .. 0.5 (default 0.000)
  hue: number; // -0.5 .. 0.5 (default 0.000)
  density: number; // -1 .. 1 (default 0.00)
  saturation: number; // 0 .. 2 (default 1.00)
}

export interface ColorSliceState {
  density: number; // -1 .. 1 (default 0.00)
  denDepth: number; // -1 .. 1 (default 0.00)
  saturation: number; // 0 .. 2 (default 1.00)
  satBalance: number; // -1 .. 1 (default 0.00)
  satDepth: number; // -1 .. 1 (default 0.00)
  hue: number; // -1 .. 1 (default 0.00)
  slices: Record<ColorSliceVectorId, ColorSliceVector>;
}

export interface ColorWarperPin {
  id: string;
  srcU: number; // -1 .. 1
  srcV: number; // -1 .. 1
  dstU: number; // -1 .. 1
  dstV: number; // -1 .. 1
  locked?: boolean;
}

export interface ColorWarperState {
  pins: ColorWarperPin[];
  chromaRange: number; // 0.01 .. 0.50 (default 0.040)
  tonalRangeLow: number; // 0 .. 1 (default 1.000)
  tonalRangeHigh: number; // 0 .. 1 (default 1.000)
  tonalRangePivot: number; // 0 .. 1 (default 0.500)
  exposure: number; // -2 .. 2 (default 0.000)
}

export interface ClipColorGrade {
  lift: ColorWheelValue;
  gamma: ColorWheelValue;
  gain: ColorWheelValue;
  offset?: ColorWheelValue;
  exposure: number; // -2 .. 2 stops
  contrast: number; // 50 .. 160 (%)
  pivot?: number; // 0 .. 100 (default 50)
  saturation: number; // 0 .. 200 (%)
  vibrance?: number; // -100 .. 100
  temperature: number; // -100 .. 100
  tint: number; // -100 .. 100
  highlights: number; // -100 .. 100
  shadows: number; // -100 .. 100
  whites?: number; // -100 .. 100
  blacks?: number; // -100 .. 100
  clarity?: number; // -100 .. 100
  sharpen?: number; // 0 .. 100
  brightness?: number; // -100 .. 100
  hue?: number; // -180 .. 180 deg
  blur?: number; // 0 .. 100 (%)
  vignette: number; // 0 .. 100 (%)
  grain?: number; // 0 .. 100 (%)
  colorBoost?: number; // -100 .. 100 (Resolve Color Boost)
  midDetail?: number; // -100 .. 100 (Resolve Mid/Detail)
  lumMix?: number; // 0 .. 100 (Resolve Lum Mix, default 100)
  curves?: ColorCurvesState;
  chromaKey?: ChromaKeyState;
  logWheels?: LogColorWheelsState;
  customCurves?: CustomCurvesState;
  colorSlice?: ColorSliceState;
  colorWarper?: ColorWarperState;
}

export interface ClipTransform {
  scale: number; // 0.25 .. 3
  posX: number; // -50 .. 50 (%)
  posY: number; // -50 .. 50 (%)
  rotation: number; // -180 .. 180 deg
  cropTop: number; // 0 .. 45 (%)
  cropBottom: number; // 0 .. 45 (%)
  cropLeft: number; // 0 .. 45 (%)
  cropRight: number; // 0 .. 45 (%)
}

export type SampleClipId = 'stereo-synth-loop';

export type VideoEffectId =
  | 'gaussian-blur'
  | 'directional-blur'
  | 'radial-zoom-blur'
  | 'glow-halation'
  | 'glitch'
  | 'vignette'
  | 'film-grain'
  | 'chromatic-aberration'
  | 'split-rgb'
  | 'vhs-scanlines'
  | 'zoom-pulse'
  | 'halftone'
  | 'pixelate-mosaic'
  | 'old-movie'
  | 'sharpen'
  | 'camera-shake'
  | 'ken-burns'
  | 'letterbox-239'
  | 'drop-shadow'
  | 'mirror-flip'
  | 'adjustment-clip';

export interface AppliedVideoEffect {
  id: VideoEffectId;
  enabled: boolean;
  intensity: number; // 0 .. 100
  speed?: number; // 0.25 .. 3.0
}

export interface MatteFinesseState {
  preFilter: number; // 0 .. 100
  cleanBlack: number; // 0 .. 100
  cleanWhite: number; // 0 .. 100
  blurRadius: number; // 0 .. 100
  morphOp: 'shrink' | 'grow' | 'none';
  morphRadius: number; // 0 .. 100
  denoise: number; // 0 .. 100
  postFilter: number; // 0 .. 100
  blackClip: number; // 0 .. 100
  whiteClip: number; // 0 .. 100
  inOutRatio: number; // -100 .. 100
  shadow: number; // 0 .. 100
  midtone: number; // 0 .. 100
  highlight: number; // 0 .. 100
}

export const DEFAULT_MATTE_FINESSE: MatteFinesseState = {
  preFilter: 0,
  cleanBlack: 0,
  cleanWhite: 0,
  blurRadius: 0,
  morphOp: 'shrink',
  morphRadius: 0,
  denoise: 0,
  postFilter: 0,
  blackClip: 0,
  whiteClip: 100,
  inOutRatio: 0,
  shadow: 100,
  midtone: 100,
  highlight: 100,
};

export interface HslQualifierState {
  enabled: boolean;
  hueCenter: number; // 0 .. 360
  hueWidth: number; // 10 .. 180
  satMin: number; // 0 .. 100
  satMax: number; // 0 .. 100
  lumMin: number; // 0 .. 100
  lumMax: number; // 0 .. 100
  softness: number; // 0 .. 100
  highlightMask: boolean;
  hueShift: number; // -180 .. 180
  satBoost: number; // -100 .. 100
  lumShift: number; // -100 .. 100
  hueEnabled?: boolean;
  satEnabled?: boolean;
  lumEnabled?: boolean;
  hueSym?: number; // 0 .. 100 (default 50)
  satLowSoft?: number; // 0 .. 100
  satHighSoft?: number; // 0 .. 100
  lumLowSoft?: number; // 0 .. 100
  lumHighSoft?: number; // 0 .. 100
  invert?: boolean;
  pickerMode?: 'pick' | 'add' | 'sub';
  matteFinesse?: MatteFinesseState;
}

export const DEFAULT_HSL_QUALIFIER: HslQualifierState = {
  enabled: false,
  hueCenter: 180,
  hueWidth: 100,
  satMin: 0,
  satMax: 100,
  lumMin: 0,
  lumMax: 100,
  softness: 0,
  highlightMask: false,
  hueShift: 0,
  satBoost: 0,
  lumShift: 0,
  hueEnabled: true,
  satEnabled: true,
  lumEnabled: true,
  hueSym: 50,
  satLowSoft: 0,
  satHighSoft: 0,
  lumLowSoft: 0,
  lumHighSoft: 0,
  invert: false,
  pickerMode: 'pick',
  matteFinesse: { ...DEFAULT_MATTE_FINESSE },
};

export interface ColorPipelineNode {
  id: string;
  index: number;
  label: string;
  kind: 'primaries' | 'lut' | 'qualifier' | 'fx';
  enabled: boolean;
}

export const DEFAULT_COLOR_NODES: ColorPipelineNode[] = [
  { id: 'node-01', index: 1, label: '01 · Primaries', kind: 'primaries', enabled: true },
  { id: 'node-02', index: 2, label: '02 · LUT / Look', kind: 'lut', enabled: true },
  { id: 'node-03', index: 3, label: '03 · Qualifier & FX', kind: 'fx', enabled: true },
];

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  blob: Blob;
  url: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  sizeBytes: number;
  thumbnails: string[];
  waveform: number[];
  hasAudio?: boolean;
  linkedAudioAssetId?: string;
  folder?: string;
  favorite?: boolean;
}

export interface CompoundClipData {
  id: string;
  name: string;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
}

export interface VideoClip {
  id: string;
  track: 'V1' | 'V2';
  /** Extra video lane (e.g. 'V3'). Unset = the core lane for `track`. */
  lane?: LaneId;
  mediaId: string;
  kind: 'video' | 'image';
  name: string;
  start: number;
  duration: number;
  sourceStart: number;
  sourceDuration: number;
  speed: number; // 0.25 .. 8
  speedRampPreset?: SpeedRampPresetId;
  speedRampPoints?: SpeedRampPoint[];
  reverse: boolean;
  volume: number; // 0 .. 2
  opacity: number; // 0 .. 1
  fadeIn: number;
  fadeOut: number;
  transitionIn: TransitionKind;
  transitionDuration: number;
  transform: ClipTransform;
  color: ClipColorGrade;
  effects?: AppliedVideoEffect[];
  colorNodes?: ColorPipelineNode[];
  hslQualifier?: HslQualifierState;
  keyframes?: Partial<Record<AnimatableProp, KeyframePoint[]>>;
  linkedGroupId?: string;
  audioDetached?: boolean;
  flipH?: boolean;
  flipV?: boolean;
  maskShape?: VideoMaskShape;
  maskInvert?: boolean;
  maskFeather?: number; // 0 .. 100
  blendMode?: VideoBlendMode;
  keyframeZoom?: boolean;
  voiceEffect?: VoiceEffectId;
  colorPresetId?: string | null;
  colorPresetIntensity?: number;
  /** Nested compound clip payload when this clip groups multiple child clips. */
  compound?: CompoundClipData;
  /** When true, clip is bypassed/disabled in playback and export (DaVinci 'D' toggle). */
  disabled?: boolean;
  /** Optional Resolve-style clip color tag hex (tints timeline clip footer). */
  clipColor?: string;
}

export interface AppliedAudioEffect {
  id: string;
  label: string;
  enabled: boolean;
  intensity: number; // 0 .. 100
}

export interface AudioClip {
  id: string;
  track: 'A1' | 'A2';
  /** Extra audio/SFX lane (e.g. 'A3', 'S1'). Unset = core lane. */
  lane?: LaneId;
  mediaId: string;
  name: string;
  start: number;
  duration: number;
  sourceStart: number;
  sourceDuration: number;
  speed: number;
  volume: number;
  pan?: number; // -1 .. 1
  muted?: boolean;
  noiseReduction?: boolean;
  eqLow?: number; // -12 .. +12 dB
  eqMid?: number; // -12 .. +12 dB
  eqHigh?: number; // -12 .. +12 dB
  compressor?: boolean;
  fadeIn: number;
  fadeOut: number;
  linkedGroupId?: string;
  voiceEffect?: VoiceEffectId;
  /** Audio role used by live Auto-Ducking (dialogue triggers ducking on music/sfx). */
  audioRole?: 'dialogue' | 'music' | 'sfx';
  /** Per-clip Auto-Duck override (when true, ducks under dialogue tracks). */
  autoDuck?: boolean;
  /** Duck sensitivity 0..100 (higher = ducks more aggressively / longer hold). */
  duckSensitivity?: number;
  /** Duck reduction in dB (3..30 dB, default 12 dB). */
  duckReductionDb?: number;
  keyframes?: Partial<Record<'volume', KeyframePoint[]>>;
  /** Attached Audio FX stack (dragged from Effects panel). */
  audioEffects?: AppliedAudioEffect[];
  /** AI Voice Isolation amount 0..100 (paired with noiseReduction). */
  voiceIsolationAmount?: number;
  /** AI Dialogue Leveler toggle. */
  dialogueLeveler?: boolean;
  /** AI Music Remixer toggle. */
  musicRemixer?: boolean;
  /** Pitch shift in semitones (-12..+12). */
  pitchSemitones?: number;
  /** Pitch fine-tune in cents (-100..+100). */
  pitchCents?: number;
  /** When true, clip is bypassed/disabled in playback and export (DaVinci 'D' toggle). */
  disabled?: boolean;
  /** Optional Resolve-style clip color tag hex (tints timeline clip footer). */
  clipColor?: string;
}

export type ViewerZoomMode = 'fit' | '50' | '100' | '200';

export interface TextGradientSpec {
  enabled: boolean;
  from: string;
  to: string;
  angle: number; // deg
}

export interface TextClip {
  id: string;
  track: 'T1';
  /** Extra text lane (e.g. 'T2'). Unset = core T1. */
  lane?: LaneId;
  text: string;
  subtitle?: string;
  start: number;
  duration: number;
  color: string;
  fillGradient?: TextGradientSpec;
  bgColor: string;
  pillBg?: boolean;
  textShadow?: boolean;
  fontFamily?: string;
  textDirection?: 'auto' | 'ltr' | 'rtl';
  fontSize: number;
  scale?: number; // 0.25 .. 3
  strokeColor?: string;
  strokeWidth?: number; // 0 .. 8
  letterSpacing?: number; // -2 .. 12 px
  lineHeight?: number; // 0.9 .. 2.0
  animation?: TitleAnimationId;
  fontWeight?: number; // 100 .. 900
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  textCase?: TextCase;
  align?: TextAlign;
  rotation?: number; // deg
  shadow?: TextShadowSpec;
  background?: TextBackgroundSpec;
  /** Optional custom text box width in % of stage width (20..92) adjusted via edge handles. */
  maxWidthPct?: number;
  position: OverlayPosition;
  posX: number; // 5 .. 95 (%)
  posY: number; // 5 .. 95 (%)
  opacity: number;
  fadeIn: number;
  fadeOut: number;
}

export type TextCase = 'none' | 'upper' | 'lower' | 'title';
export type TextAlign = 'left' | 'center' | 'right';
export interface TextShadowSpec {
  color: string;
  opacity: number; // 0 .. 1
  blur: number; // px at preview scale
  distance: number; // px at preview scale
}
export interface TextBackgroundSpec {
  enabled: boolean;
  color: string;
  opacity: number; // 0 .. 1
  radius: number; // px
  padX?: number; // px at 720p ref (default 28)
  padY?: number; // px at 720p ref (default 14)
}

export interface OverlayClip {
  id: string;
  track: 'O1';
  /** Extra overlay lane (e.g. 'O2'). Unset = core O1. */
  lane?: LaneId;
  kind:
    | 'rec-dot'
    | 'subscribe-pill'
    | 'cinema-bars'
    | 'sparkle-badge'
    | 'arrow-tag'
    | 'brand-logo'
    | 'effect';
  /** Video effect ID when kind === 'effect' */
  effectId?: VideoEffectId;
  label: string;
  start: number;
  duration: number;
  posX: number; // 5 .. 95 (%)
  posY: number; // 5 .. 95 (%)
  scale: number;
  opacity: number;
  accentColor: string;
  imageUrl?: string;
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  note?: string;
  color: string;
  kind?: 'marker' | 'beat';
  strength?: number;
  bpm?: number;
}

export interface AudioChannelState {
  track: 'V1' | 'A1' | 'A2';
  label: string;
  gainDb: number; // -48 .. +12
  pan: number; // -1 .. 1
  muted: boolean;
  solo: boolean;
  eqLow: number; // -12 .. +12 dB
  eqMid: number; // -12 .. +12 dB
  eqHigh: number; // -12 .. +12 dB
  compressor?: boolean;
  compressorThreshold?: number; // -36 .. 0 dB
  limiter?: boolean;
  noiseGate?: boolean;
  noiseGateThreshold?: number; // -60 .. -10 dB
  humCut?: boolean;
  pitchSemitones?: number; // -12 .. +12
  /** Track-level Auto-Ducking under dialogue/voiceover tracks (for Music/SFX). */
  duckingEnabled?: boolean;
  /** Auto-Duck sensitivity (0..100, default 65). */
  duckSensitivity?: number;
  /** Auto-Duck gain reduction in dB (3..30, default 12). */
  duckReductionDb?: number;
}

export interface DeliverSettings {
  presetId: DeliverPresetId;
  format?: ExportFormatId;
  resolutionTier?: ResolutionTier;
  qualityPreset?: ExportQualityPreset;
  rangeMode?: ExportRangeMode;
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  burnTextOverlays: boolean;
  burnCaptions: boolean;
}

export interface DeliverQueueItem {
  id: string;
  name: string;
  presetId: DeliverPresetId;
  format?: ExportFormatId;
  resolution: string;
  fps: number;
  bitrateKbps: number;
  status: 'queued' | 'rendering' | 'done' | 'error';
  progress: number;
  outputUrl?: string;
  outputName?: string;
  outputBytes?: number;
  outputBlob?: Blob;
  error?: string;
}

export interface TimelineSnapshot {
  v1Clips: VideoClip[];
  v2Clips?: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  markers: TimelineMarker[];
}

export interface CutPersistedState {
  darkMode: boolean;
  zoom: number;
  trackHeight?: number; // 36 .. 80 px
  trackOrder?: LaneId[];
  trackHeights?: Partial<Record<LaneId, number>>;
  lockedTracks?: Partial<Record<LaneId, boolean>>;
  /** User-added lanes beyond the core six. */
  extraTracks?: ExtraTrack[];
  /** Hidden/muted state for extra lanes (core lanes use their dedicated flags). */
  hiddenTracks?: Partial<Record<LaneId, boolean>>;
  trackColors?: Partial<Record<TrackId, string>>;
  snapEnabled: boolean;
  magneticRipple: boolean;
  safeGuides: boolean;
  ruleOfThirds?: boolean;
  proxyQuality?: ProxyQuality;
  inPoint?: number | null;
  outPoint?: number | null;
  aspectRatio: AspectRatioPreset;
  autoReframe?: boolean;
  reframeMode: ReframeMode;
  reframeFocusX: number; // 0..100 (%)
  reframeFocusY: number; // 0..100 (%)
  v2Visible?: boolean;
  t1Visible: boolean;
  t1Clips: TextClip[];
  o1Visible: boolean;
  o1Clips: OverlayClip[];
  captionsVisible: boolean;
  captionCues: CaptionCue[];
  captionStyle: CaptionStyle;
  markers: TimelineMarker[];
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  deliver: DeliverSettings;
}

export { DEFAULT_CAPTION_STYLE, type CaptionCue, type CaptionStyle };

export const DEFAULT_COLOR_WHEEL: ColorWheelValue = { r: 0, g: 0, b: 0, y: 0 };

export const DEFAULT_COLOR_CURVES: ColorCurvesState = {
  yrgb: [
    { x: 0, y: 0 },
    { x: 0.25, y: 0.25 },
    { x: 0.5, y: 0.5 },
    { x: 0.75, y: 0.75 },
    { x: 1, y: 1 },
  ],
  hueVsHue: [
    { x: 0, y: 0.5 },
    { x: 0.33, y: 0.5 },
    { x: 0.66, y: 0.5 },
    { x: 1, y: 0.5 },
  ],
  hueVsSat: [
    { x: 0, y: 0.5 },
    { x: 0.33, y: 0.5 },
    { x: 0.66, y: 0.5 },
    { x: 1, y: 0.5 },
  ],
  hueVsLum: [
    { x: 0, y: 0.5 },
    { x: 0.33, y: 0.5 },
    { x: 0.66, y: 0.5 },
    { x: 1, y: 0.5 },
  ],
};

export const DEFAULT_CHROMA_KEY: ChromaKeyState = {
  enabled: false,
  color: '#00b140',
  threshold: 38,
  feather: 18,
  spill: 25,
};

export const DEFAULT_LOG_WHEELS: LogColorWheelsState = {
  shadow: { ...DEFAULT_COLOR_WHEEL },
  midtone: { ...DEFAULT_COLOR_WHEEL },
  highlights: { ...DEFAULT_COLOR_WHEEL },
  lowRange: 0.333,
  highRange: 0.55,
};

export const DEFAULT_CUSTOM_CURVES: CustomCurvesState = {
  linked: true,
  activeChannels: { y: true, r: true, g: true, b: true },
  y: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  r: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  g: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  b: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  yGain: 100,
  rGain: 100,
  gGain: 100,
  bGain: 100,
  softClipLinked: true,
  softClipChannels: { r: true, g: true, b: true },
  softClip: {
    low: 50,
    lowSoft: 0,
    high: 50,
    highSoft: 0,
  },
};

export const DEFAULT_COLOR_SLICE_VECTOR: ColorSliceVector = {
  enabled: true,
  center: 0,
  hue: 0,
  density: 0,
  saturation: 1,
};

export const DEFAULT_COLOR_SLICE: ColorSliceState = {
  density: 0,
  denDepth: 0,
  saturation: 1,
  satBalance: 0,
  satDepth: 0,
  hue: 0,
  slices: {
    red: { ...DEFAULT_COLOR_SLICE_VECTOR },
    skin: { ...DEFAULT_COLOR_SLICE_VECTOR },
    yellow: { ...DEFAULT_COLOR_SLICE_VECTOR },
    green: { ...DEFAULT_COLOR_SLICE_VECTOR },
    cyan: { ...DEFAULT_COLOR_SLICE_VECTOR },
    blue: { ...DEFAULT_COLOR_SLICE_VECTOR },
    magenta: { ...DEFAULT_COLOR_SLICE_VECTOR },
  },
};

export const DEFAULT_COLOR_WARPER: ColorWarperState = {
  pins: [],
  chromaRange: 0.04,
  tonalRangeLow: 1,
  tonalRangeHigh: 1,
  tonalRangePivot: 0.5,
  exposure: 0,
};

export const DEFAULT_COLOR_GRADE: ClipColorGrade = {
  lift: { ...DEFAULT_COLOR_WHEEL },
  gamma: { ...DEFAULT_COLOR_WHEEL },
  gain: { ...DEFAULT_COLOR_WHEEL },
  offset: { ...DEFAULT_COLOR_WHEEL },
  exposure: 0,
  contrast: 100,
  pivot: 50,
  saturation: 100,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  clarity: 0,
  sharpen: 0,
  brightness: 0,
  hue: 0,
  blur: 0,
  vignette: 0,
  grain: 0,
  curves: {
    yrgb: DEFAULT_COLOR_CURVES.yrgb.map((p) => ({ ...p })),
    hueVsHue: DEFAULT_COLOR_CURVES.hueVsHue.map((p) => ({ ...p })),
    hueVsSat: DEFAULT_COLOR_CURVES.hueVsSat.map((p) => ({ ...p })),
    hueVsLum: DEFAULT_COLOR_CURVES.hueVsLum.map((p) => ({ ...p })),
  },
  chromaKey: { ...DEFAULT_CHROMA_KEY },
};

export const DEFAULT_TRANSFORM: ClipTransform = {
  scale: 1,
  posX: 0,
  posY: 0,
  rotation: 0,
  cropTop: 0,
  cropBottom: 0,
  cropLeft: 0,
  cropRight: 0,
};

export const DEFAULT_AUDIO_CHANNELS: Record<'V1' | 'A1' | 'A2', AudioChannelState> = {
  V1: {
    track: 'V1',
    label: 'V1 Video',
    gainDb: 0,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  },
  A1: {
    track: 'A1',
    label: 'A1 Music',
    gainDb: 0,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  },
  A2: {
    track: 'A2',
    label: 'A2 SFX / VO',
    gainDb: 0,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  },
};

export const DELIVER_PRESETS: Record<
  DeliverPresetId,
  {
    label: string;
    desc: string;
    width: number;
    height: number;
    fps: number;
    bitrateKbps: number;
    ext: string;
  }
> = {
  'youtube-1080p': {
    label: 'YouTube 1080p',
    desc: '1920×1080 · 30fps · H.264 MP4',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrateKbps: 8000,
    ext: 'mp4',
  },
  'shorts-9x16': {
    label: 'Shorts / Reels 9:16',
    desc: '1080×1920 · 30fps · Vertical MP4',
    width: 1080,
    height: 1920,
    fps: 30,
    bitrateKbps: 6000,
    ext: 'mp4',
  },
  'prores-hq': {
    label: 'ProRes-Style HQ',
    desc: '1920×1080 · CRF 16 High Bitrate MP4',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrateKbps: 18000,
    ext: 'mp4',
  },
  'fast-copy': {
    label: 'Fast Stream Copy',
    desc: 'Lossless remux of selected V1 clip',
    width: 1280,
    height: 720,
    fps: 30,
    bitrateKbps: 5000,
    ext: 'mp4',
  },
  'wav-audio': {
    label: 'WAV Audio Only',
    desc: '48kHz 16-bit PCM Stereo Mixdown',
    width: 0,
    height: 0,
    fps: 0,
    bitrateKbps: 1536,
    ext: 'wav',
  },
};

export function fmtTimecode(sec: number, fps = 30): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00:00:00';
  const totalFrames = Math.floor(sec * fps);
  const frames = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60) % 60;
  const hrs = Math.floor(totalSec / 3600);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function fmtShortTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

export function fmtMonitorTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function fmtBadgeDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function dbToGain(db: number): number {
  if (db <= -47.5) return 0;
  return Math.pow(10, db / 20);
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function clipKey(track: TrackId, id: string): string {
  return `${track}:${id}`;
}

export function computeFadeMultiplier(
  localTime: number,
  duration: number,
  fadeIn: number,
  fadeOut: number,
  easing: EasingPresetName = 'easeInOut',
  customControlPoints?: CubicBezierControlPoints,
): number {
  return evaluateEasedFade(localTime, duration, fadeIn, fadeOut, easing, customControlPoints);
}

export const CUT_SCHEMA_VERSION = 4;

export const OVERLAY_ELEMENT_PRESETS: {
  kind: OverlayClip['kind'];
  label: string;
  desc: string;
  accentColor: string;
  posX: number;
  posY: number;
  duration: number;
}[] = [
  {
    kind: 'rec-dot',
    label: 'REC Indicator',
    desc: 'Camera viewfinder live recording pill',
    accentColor: '#ef4444',
    posX: 82,
    posY: 14,
    duration: 4,
  },
  {
    kind: 'subscribe-pill',
    label: 'Subscribe CTA',
    desc: 'Creator notification badge',
    accentColor: '#facc15',
    posX: 80,
    posY: 84,
    duration: 3.5,
  },
  {
    kind: 'cinema-bars',
    label: '2.39:1 Letterbox',
    desc: 'Anamorphic widescreen cinema bars',
    accentColor: '#020617',
    posX: 50,
    posY: 50,
    duration: 5,
  },
  {
    kind: 'sparkle-badge',
    label: 'NEW Highlight',
    desc: 'Glowing pill callout sticker',
    accentColor: '#38bdf8',
    posX: 82,
    posY: 18,
    duration: 3,
  },
  {
    kind: 'arrow-tag',
    label: 'Focus Pointer',
    desc: 'Directional callout pointer tag',
    accentColor: '#f59e0b',
    posX: 50,
    posY: 36,
    duration: 3,
  },
];

export const DEFAULT_T1_CLIPS: TextClip[] = [
  {
    id: 't1-intro',
    track: 'T1',
    text: 'Gleedwave Studio',
    subtitle: 'Local-First Cinema Suite',
    start: 0.4,
    duration: 2.8,
    color: '#ffffff',
    bgColor: 'rgba(15, 23, 42, 0.82)',
    pillBg: true,
    textShadow: true,
    fontSize: 26,
    position: 'bottom',
    posX: 50,
    posY: 84,
    opacity: 1,
    fadeIn: 0.25,
    fadeOut: 0.25,
  },
];

export const DEFAULT_DELIVER_SETTINGS: DeliverSettings = {
  presetId: 'youtube-1080p',
  format: 'mp4',
  resolutionTier: '1080p',
  qualityPreset: 'high',
  rangeMode: 'entire',
  width: 1920,
  height: 1080,
  fps: 30,
  bitrateKbps: 8000,
  burnTextOverlays: true,
  burnCaptions: true,
};

export const DEFAULT_CUT_PERSISTED_STATE: CutPersistedState = {
  darkMode: true,
  zoom: 95,
  trackHeight: 56,
  trackOrder: [...DEFAULT_TRACK_ORDER],
  extraTracks: [],
  hiddenTracks: {},
  trackHeights: { ...TRACK_HEIGHT_PRESETS.M },
  lockedTracks: {},
  trackColors: {
    V2: '#6366f1',
    V1: '#2563eb',
    T1: '#f59e0b',
    O1: '#ec4899',
    A1: '#10b981',
    A2: '#06b6d4',
  },
  snapEnabled: true,
  magneticRipple: true,
  safeGuides: false,
  ruleOfThirds: false,
  proxyQuality: 'full',
  inPoint: null,
  outPoint: null,
  aspectRatio: '16:9',
  reframeMode: 'fit',
  reframeFocusX: 50,
  reframeFocusY: 50,
  v2Visible: true,
  t1Visible: true,
  t1Clips: DEFAULT_T1_CLIPS,
  o1Visible: true,
  o1Clips: [],
  captionsVisible: true,
  captionCues: [],
  captionStyle: DEFAULT_CAPTION_STYLE,
  markers: [],
  channels: DEFAULT_AUDIO_CHANNELS,
  deliver: DEFAULT_DELIVER_SETTINGS,
};

function asFiniteNumber(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function asBoolean(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function normalizeCaptionCue(raw: unknown, idx: number): CaptionCue | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const start = Math.max(0, asFiniteNumber(r.start, idx * 2));
  const end = Math.max(start + 0.2, asFiniteNumber(r.end, start + 2));
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `cap-migrated-${idx}`,
    start: Number(start.toFixed(2)),
    end: Number(end.toFixed(2)),
    text: typeof r.text === 'string' ? r.text : '',
  };
}

function normalizeCaptionStyle(raw: unknown): CaptionStyle {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CAPTION_STYLE };
  }
  const r = raw as Record<string, unknown>;
  const pos =
    r.position === 'top' || r.position === 'middle' || r.position === 'bottom'
      ? r.position
      : DEFAULT_CAPTION_STYLE.position;
  return {
    fontSize: Math.max(
      14,
      Math.min(42, asFiniteNumber(r.fontSize, DEFAULT_CAPTION_STYLE.fontSize)),
    ),
    fontFamily:
      typeof r.fontFamily === 'string' && r.fontFamily
        ? r.fontFamily
        : DEFAULT_CAPTION_STYLE.fontFamily,
    color:
      typeof r.color === 'string' && r.color ? r.color : DEFAULT_CAPTION_STYLE.color,
    useBrandColor: asBoolean(r.useBrandColor, DEFAULT_CAPTION_STYLE.useBrandColor),
    pillBg: asBoolean(r.pillBg, DEFAULT_CAPTION_STYLE.pillBg),
    bgColor:
      typeof r.bgColor === 'string' && r.bgColor
        ? r.bgColor
        : DEFAULT_CAPTION_STYLE.bgColor,
    outline: asBoolean(r.outline, DEFAULT_CAPTION_STYLE.outline),
    position: pos,
  };
}

function normalizeTextShadow(raw: unknown): TextShadowSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return {
    color: typeof r.color === 'string' && r.color ? r.color : '#000000',
    opacity: Math.max(0, Math.min(1, asFiniteNumber(r.opacity, 0.6))),
    blur: Math.max(0, Math.min(60, asFiniteNumber(r.blur, 6))),
    distance: Math.max(0, Math.min(60, asFiniteNumber(r.distance, 2))),
  };
}

function normalizeTextBackground(raw: unknown): TextBackgroundSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return {
    enabled: asBoolean(r.enabled, false),
    color: typeof r.color === 'string' && r.color ? r.color : '#0f172a',
    opacity: Math.max(0, Math.min(1, asFiniteNumber(r.opacity, 0.8))),
    radius: Math.max(0, Math.min(80, asFiniteNumber(r.radius, 12))),
    padX: typeof r.padX === 'number' && Number.isFinite(r.padX) ? Math.max(0, Math.min(80, r.padX)) : undefined,
    padY: typeof r.padY === 'number' && Number.isFinite(r.padY) ? Math.max(0, Math.min(60, r.padY)) : undefined,
  };
}

function normalizeTextClip(raw: unknown, idx: number): TextClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const posRaw = r.position;
  const position: OverlayPosition =
    posRaw === 'top' || posRaw === 'center' || posRaw === 'bottom'
      ? posRaw
      : 'bottom';
  const defaultPosY = position === 'top' ? 16 : position === 'center' ? 50 : 84;
  const animRaw = r.animation;
  const animation: TitleAnimationId =
    animRaw === 'fade' ||
    animRaw === 'pop' ||
    animRaw === 'slide' ||
    animRaw === 'typewriter' ||
    animRaw === 'glitch'
      ? animRaw
      : 'none';
  const rawGrad = r.fillGradient as Record<string, unknown> | undefined;
  const fillGradient =
    rawGrad && typeof rawGrad === 'object'
      ? {
          enabled: asBoolean(rawGrad.enabled, false),
          from: typeof rawGrad.from === 'string' && rawGrad.from ? rawGrad.from : '#7C5CFF',
          to: typeof rawGrad.to === 'string' && rawGrad.to ? rawGrad.to : '#EC4899',
          angle: asFiniteNumber(rawGrad.angle, 90),
        }
      : undefined;
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `t1-migrated-${idx}`,
    track: 'T1',
    lane: typeof r.lane === 'string' && r.lane ? r.lane : undefined,
    text: typeof r.text === 'string' ? r.text : 'Title',
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : undefined,
    start: Math.max(0, asFiniteNumber(r.start, 0.4)),
    duration: Math.max(0.25, asFiniteNumber(r.duration, 2.8)),
    color: typeof r.color === 'string' && r.color ? r.color : '#ffffff',
    fillGradient,
    bgColor:
      typeof r.bgColor === 'string' && r.bgColor
        ? r.bgColor
        : 'rgba(15, 23, 42, 0.8)',
    pillBg: asBoolean(r.pillBg, true),
    textShadow: asBoolean(r.textShadow, true),
    fontFamily:
      typeof r.fontFamily === 'string' && r.fontFamily ? r.fontFamily : undefined,
    textDirection:
      r.textDirection === 'rtl' || r.textDirection === 'ltr'
        ? r.textDirection
        : 'auto',
    fontSize: Math.max(12, Math.min(96, asFiniteNumber(r.fontSize, 26))),
    scale:
      typeof r.scale === 'number' && Number.isFinite(r.scale)
        ? Math.max(0.25, Math.min(3, r.scale))
        : undefined,
    strokeColor:
      typeof r.strokeColor === 'string' && r.strokeColor ? r.strokeColor : '#020617',
    strokeWidth: Math.max(0, Math.min(8, asFiniteNumber(r.strokeWidth, 0))),
    letterSpacing: Math.max(-2, Math.min(12, asFiniteNumber(r.letterSpacing, 0))),
    lineHeight: Math.max(0.9, Math.min(2, asFiniteNumber(r.lineHeight, 1.2))),
    animation,
    fontWeight: Math.max(100, Math.min(900, asFiniteNumber(r.fontWeight, 700))),
    italic: asBoolean(r.italic, false),
    underline: asBoolean(r.underline, false),
    strikethrough: asBoolean(r.strikethrough, false),
    textCase:
      r.textCase === 'upper' || r.textCase === 'lower' || r.textCase === 'title'
        ? r.textCase
        : 'none',
    align:
      r.align === 'left' || r.align === 'right' || r.align === 'center'
        ? r.align
        : 'center',
    rotation: Math.max(-360, Math.min(360, asFiniteNumber(r.rotation, 0))),
    shadow: normalizeTextShadow(r.shadow),
    background: normalizeTextBackground(r.background),
    maxWidthPct:
      typeof r.maxWidthPct === 'number' && Number.isFinite(r.maxWidthPct)
        ? Math.max(20, Math.min(92, r.maxWidthPct))
        : undefined,
    position,
    posX: Math.max(5, Math.min(95, asFiniteNumber(r.posX, 50))),
    posY: Math.max(5, Math.min(95, asFiniteNumber(r.posY, defaultPosY))),
    opacity: Math.max(0.05, Math.min(1, asFiniteNumber(r.opacity, 1))),
    fadeIn: Math.max(0, asFiniteNumber(r.fadeIn, 0.2)),
    fadeOut: Math.max(0, asFiniteNumber(r.fadeOut, 0.2)),
  };
}

function normalizeOverlayClip(raw: unknown, idx: number): OverlayClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const k = r.kind;
  const kind: OverlayClip['kind'] =
    k === 'rec-dot' ||
    k === 'subscribe-pill' ||
    k === 'cinema-bars' ||
    k === 'sparkle-badge' ||
    k === 'arrow-tag' ||
    k === 'brand-logo' ||
    k === 'effect'
      ? k
      : 'rec-dot';
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `o1-migrated-${idx}`,
    track: 'O1',
    lane: typeof r.lane === 'string' && r.lane ? r.lane : undefined,
    kind,
    effectId: typeof r.effectId === 'string' && r.effectId ? (r.effectId as VideoEffectId) : undefined,
    label: typeof r.label === 'string' && r.label ? r.label : 'Overlay',
    start: Math.max(0, asFiniteNumber(r.start, 0)),
    duration: Math.max(0.25, asFiniteNumber(r.duration, 3.5)),
    posX: Math.max(5, Math.min(95, asFiniteNumber(r.posX, 50))),
    posY: Math.max(5, Math.min(95, asFiniteNumber(r.posY, 50))),
    scale: Math.max(0.4, Math.min(2.5, asFiniteNumber(r.scale, 1))),
    opacity: Math.max(0.05, Math.min(1, asFiniteNumber(r.opacity, 1))),
    accentColor:
      typeof r.accentColor === 'string' && r.accentColor ? r.accentColor : '#a8d8ea',
    imageUrl: typeof r.imageUrl === 'string' && r.imageUrl ? r.imageUrl : undefined,
  };
}

function normalizeMarker(raw: unknown, idx: number): TimelineMarker | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `mk-${idx}`,
    time: Math.max(0, asFiniteNumber(r.time, 0)),
    label: typeof r.label === 'string' ? r.label : `Marker ${idx + 1}`,
    color: typeof r.color === 'string' ? r.color : '#f59e0b',
  };
}

function normalizeChannel(
  track: 'V1' | 'A1' | 'A2',
  rawChannel: unknown,
  legacyMuted?: unknown,
): AudioChannelState {
  const base = DEFAULT_AUDIO_CHANNELS[track];
  const r =
    rawChannel && typeof rawChannel === 'object'
      ? (rawChannel as Record<string, unknown>)
      : {};
  return {
    track,
    label: typeof r.label === 'string' && r.label ? r.label : base.label,
    gainDb: Math.max(-48, Math.min(12, asFiniteNumber(r.gainDb, base.gainDb))),
    pan: Math.max(-1, Math.min(1, asFiniteNumber(r.pan, base.pan))),
    muted: asBoolean(r.muted, asBoolean(legacyMuted, base.muted)),
    solo: asBoolean(r.solo, base.solo),
    eqLow: Math.max(-12, Math.min(12, asFiniteNumber(r.eqLow, base.eqLow))),
    eqMid: Math.max(-12, Math.min(12, asFiniteNumber(r.eqMid, base.eqMid))),
    eqHigh: Math.max(-12, Math.min(12, asFiniteNumber(r.eqHigh, base.eqHigh))),
    compressor: asBoolean(r.compressor, false),
    compressorThreshold: Math.max(-36, Math.min(0, asFiniteNumber(r.compressorThreshold, -18))),
    noiseGate: asBoolean(r.noiseGate, false),
    noiseGateThreshold: Math.max(-60, Math.min(-10, asFiniteNumber(r.noiseGateThreshold, -42))),
    humCut: asBoolean(r.humCut, false),
    pitchSemitones: Math.max(-12, Math.min(12, asFiniteNumber(r.pitchSemitones, 0))),
  };
}

/**
 * Migrates and normalizes any legacy or partial Cut project snapshot stored in
 * IndexedDB / localStorage so missing fields default cleanly and never crash.
 */
export function normalizeCutPersistedState(raw: unknown): CutPersistedState {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_CUT_PERSISTED_STATE);
  }
  const r = raw as Record<string, unknown>;

  const rawTitles = Array.isArray(r.t1Clips)
    ? r.t1Clips
    : Array.isArray(r.textClips)
      ? r.textClips
      : Array.isArray(r.titleClips)
        ? r.titleClips
        : null;

  const t1Clips: TextClip[] = rawTitles
    ? rawTitles
        .map((item, idx) => normalizeTextClip(item, idx))
        .filter((item): item is TextClip => item !== null)
    : structuredClone(DEFAULT_T1_CLIPS);

  const o1Clips: OverlayClip[] = Array.isArray(r.o1Clips)
    ? r.o1Clips
        .map((item, idx) => normalizeOverlayClip(item, idx))
        .filter((item): item is OverlayClip => item !== null)
    : [];

  const captionCues: CaptionCue[] = Array.isArray(r.captionCues)
    ? r.captionCues
        .map((item, idx) => normalizeCaptionCue(item, idx))
        .filter((item): item is CaptionCue => item !== null)
    : [];

  const markers: TimelineMarker[] = Array.isArray(r.markers)
    ? r.markers
        .map((item, idx) => normalizeMarker(item, idx))
        .filter((item): item is TimelineMarker => item !== null)
    : [];

  const rawChannels =
    r.channels && typeof r.channels === 'object'
      ? (r.channels as Record<string, unknown>)
      : {};

  const channels: Record<'V1' | 'A1' | 'A2', AudioChannelState> = {
    V1: normalizeChannel('V1', rawChannels.V1, r.v1Muted),
    A1: normalizeChannel('A1', rawChannels.A1, r.a1Muted),
    A2: normalizeChannel('A2', rawChannels.A2, false),
  };

  const rawDeliver =
    r.deliver && typeof r.deliver === 'object'
      ? (r.deliver as Record<string, unknown>)
      : {};
  const presetCandidate = rawDeliver.presetId;
  const presetId: DeliverPresetId =
    typeof presetCandidate === 'string' && presetCandidate in DELIVER_PRESETS
      ? (presetCandidate as DeliverPresetId)
      : DEFAULT_DELIVER_SETTINGS.presetId;
  const presetDefaults = DELIVER_PRESETS[presetId];
  const rawFormat = rawDeliver.format;
  const format: ExportFormatId =
    rawFormat === 'mp4' ||
    rawFormat === 'webm' ||
    rawFormat === 'mov' ||
    rawFormat === 'mkv' ||
    rawFormat === 'gif' ||
    rawFormat === 'mp3' ||
    rawFormat === 'flac' ||
    rawFormat === 'wav'
      ? rawFormat
      : presetId === 'wav-audio'
        ? 'wav'
        : 'mp4';
  const rawTier = rawDeliver.resolutionTier;
  const resolutionTier: ResolutionTier =
    rawTier === '720p' || rawTier === '1080p' || rawTier === '2k' || rawTier === '4k'
      ? rawTier
      : '1080p';
  const rawQual = rawDeliver.qualityPreset;
  const qualityPreset: ExportQualityPreset =
    rawQual === 'draft' || rawQual === 'web' || rawQual === 'high' || rawQual === 'master'
      ? rawQual
      : 'high';
  const rangeMode: ExportRangeMode =
    rawDeliver.rangeMode === 'inout' ? 'inout' : 'entire';

  const deliver: DeliverSettings = {
    presetId,
    format,
    resolutionTier,
    qualityPreset,
    rangeMode,
    width: Math.max(0, asFiniteNumber(rawDeliver.width, presetDefaults.width)),
    height: Math.max(0, asFiniteNumber(rawDeliver.height, presetDefaults.height)),
    fps: Math.max(0, asFiniteNumber(rawDeliver.fps, presetDefaults.fps)),
    bitrateKbps: Math.max(
      500,
      asFiniteNumber(rawDeliver.bitrateKbps, presetDefaults.bitrateKbps),
    ),
    burnTextOverlays: asBoolean(
      rawDeliver.burnTextOverlays,
      asBoolean(r.burnTextOverlays, DEFAULT_DELIVER_SETTINGS.burnTextOverlays),
    ),
    burnCaptions: asBoolean(
      rawDeliver.burnCaptions,
      DEFAULT_DELIVER_SETTINGS.burnCaptions,
    ),
  };

  const rawAspect = r.aspectRatio;
  const aspectRatio: AspectRatioPreset =
    rawAspect === '16:9' ||
    rawAspect === '9:16' ||
    rawAspect === '1:1' ||
    rawAspect === '4:5' ||
    rawAspect === '21:9'
      ? rawAspect
      : presetId === 'shorts-9x16'
        ? '9:16'
        : '16:9';

  const reframeMode: ReframeMode =
    r.reframeMode === 'fill' || r.reframeMode === 'fit'
      ? r.reframeMode
      : DEFAULT_CUT_PERSISTED_STATE.reframeMode;

  const rawProxy = r.proxyQuality;
  const proxyQuality: ProxyQuality =
    rawProxy === 'full' || rawProxy === 'half' || rawProxy === 'quarter'
      ? rawProxy
      : 'full';

  const rawTrackOrder = Array.isArray(r.trackOrder) ? r.trackOrder : [];
  const validTrackOrder: LaneId[] = [];
  const extraTracks: ExtraTrack[] = [];
  if (Array.isArray(r.extraTracks)) {
    for (const e of r.extraTracks as unknown[]) {
      const o = e as { id?: unknown; kind?: unknown } | null;
      if (
        o &&
        typeof o.id === 'string' &&
        /^[VTOAS][0-9]{1,2}$/.test(o.id) &&
        (o.kind === 'video' || o.kind === 'text' || o.kind === 'overlay' || o.kind === 'audio' || o.kind === 'sfx') &&
        !extraTracks.some((x) => x.id === o.id) &&
        !(DEFAULT_TRACK_ORDER as string[]).includes(o.id)
      ) {
        extraTracks.push({ id: o.id, kind: o.kind });
      }
    }
  }
  for (const t of rawTrackOrder) {
    if (
      typeof t === 'string' &&
      ((DEFAULT_TRACK_ORDER as string[]).includes(t) || extraTracks.some((x) => x.id === t)) &&
      !validTrackOrder.includes(t)
    ) {
      validTrackOrder.push(t);
    }
  }
  for (const x of extraTracks) {
    if (!validTrackOrder.includes(x.id)) validTrackOrder.unshift(x.id);
  }
  for (const t of DEFAULT_TRACK_ORDER) {
    if (!validTrackOrder.includes(t)) validTrackOrder.push(t);
  }

  const rawTrackHeights =
    r.trackHeights && typeof r.trackHeights === 'object'
      ? (r.trackHeights as Record<string, unknown>)
      : {};
  const normalizedTrackHeights: Partial<Record<LaneId, number>> = {
    ...TRACK_HEIGHT_PRESETS.M,
  };
  for (const t of [...DEFAULT_TRACK_ORDER, ...extraTracks.map((x) => x.id)]) {
    const val = rawTrackHeights[t];
    if (typeof val === 'number' && Number.isFinite(val)) {
      normalizedTrackHeights[t] = Math.max(24, Math.min(128, Math.round(val)));
    }
  }

  return {
    darkMode: asBoolean(r.darkMode, DEFAULT_CUT_PERSISTED_STATE.darkMode),
    zoom: Math.max(30, Math.min(220, asFiniteNumber(r.zoom, DEFAULT_CUT_PERSISTED_STATE.zoom))),
    trackHeight: Math.max(36, Math.min(88, asFiniteNumber(r.trackHeight, 56))),
    trackOrder: validTrackOrder,
    extraTracks,
    hiddenTracks:
      r.hiddenTracks && typeof r.hiddenTracks === 'object'
        ? (r.hiddenTracks as Partial<Record<LaneId, boolean>>)
        : {},
    trackHeights: normalizedTrackHeights,
    lockedTracks:
      r.lockedTracks && typeof r.lockedTracks === 'object'
        ? (r.lockedTracks as Partial<Record<LaneId, boolean>>)
        : {},
    trackColors:
      r.trackColors && typeof r.trackColors === 'object'
        ? {
            ...DEFAULT_CUT_PERSISTED_STATE.trackColors,
            ...(r.trackColors as Partial<Record<TrackId, string>>),
          }
        : { ...DEFAULT_CUT_PERSISTED_STATE.trackColors },
    snapEnabled: asBoolean(r.snapEnabled, DEFAULT_CUT_PERSISTED_STATE.snapEnabled),
    magneticRipple: asBoolean(
      r.magneticRipple,
      DEFAULT_CUT_PERSISTED_STATE.magneticRipple,
    ),
    safeGuides: asBoolean(r.safeGuides, DEFAULT_CUT_PERSISTED_STATE.safeGuides),
    ruleOfThirds: asBoolean(r.ruleOfThirds, false),
    proxyQuality,
    inPoint: typeof r.inPoint === 'number' && Number.isFinite(r.inPoint) ? Math.max(0, r.inPoint) : null,
    outPoint: typeof r.outPoint === 'number' && Number.isFinite(r.outPoint) ? Math.max(0, r.outPoint) : null,
    aspectRatio,
    autoReframe: asBoolean(r.autoReframe, true),
    reframeMode,
    reframeFocusX: Math.max(
      0,
      Math.min(100, asFiniteNumber(r.reframeFocusX, DEFAULT_CUT_PERSISTED_STATE.reframeFocusX)),
    ),
    reframeFocusY: Math.max(
      0,
      Math.min(100, asFiniteNumber(r.reframeFocusY, DEFAULT_CUT_PERSISTED_STATE.reframeFocusY)),
    ),
    v2Visible: asBoolean(r.v2Visible, true),
    t1Visible: asBoolean(r.t1Visible, DEFAULT_CUT_PERSISTED_STATE.t1Visible),
    t1Clips,
    o1Visible: asBoolean(r.o1Visible, DEFAULT_CUT_PERSISTED_STATE.o1Visible),
    o1Clips,
    captionsVisible: asBoolean(
      r.captionsVisible,
      DEFAULT_CUT_PERSISTED_STATE.captionsVisible,
    ),
    captionCues,
    captionStyle: normalizeCaptionStyle(r.captionStyle),
    markers,
    channels,
    deliver,
  };
}


