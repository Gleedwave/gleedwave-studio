export type TimeMs = number;

export type EasingType = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bezier';

export type CubicBezierPoints = [number, number, number, number];

export interface Keyframe<T = number> {
  timeMs: TimeMs;
  value: T;
  easing?: EasingType;
  bezier?: CubicBezierPoints;
}

export interface TransformKeyframes {
  x?: Keyframe<number>[];
  y?: Keyframe<number>[];
  scaleX?: Keyframe<number>[];
  scaleY?: Keyframe<number>[];
  rotation?: Keyframe<number>[];
  opacity?: Keyframe<number>[];
}

export interface Transform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
  keyframes?: TransformKeyframes;
}

export type TrackId = `V${number}` | `A${number}` | `FX${number}` | `SUB${number}`;

export type TrackKind = 'video' | 'audio' | 'fx' | 'subtitle';

export type TrackHeightPreset = 'compact' | 'normal' | 'large';

export const CUT_DND_MIME = 'application/x-gleedwave-cut';

export type CutDragKind =
  | 'media-video'
  | 'media-audio'
  | 'media-image'
  | 'lut'
  | 'video-transition'
  | 'audio-transition'
  | 'title'
  | 'effect';

export interface CutDragPayload {
  kind: CutDragKind;
  id: string;
  payload: Record<string, unknown>;
}

export interface ClipTransition {
  id: string;
  label: string;
  durationMs: TimeMs;
}

export type EffectLayerPreset =
  | 'colorGrade'
  | 'vignette'
  | 'blur'
  | 'chromaKey'
  | 'lut'
  | 'empty';

export interface EffectLayerConfig {
  preset: EffectLayerPreset;
  enabled: boolean;
  exposure: number;
  temperature: number;
  tint: number;
  saturation: number;
  vignette: number;
  blurPx: number;
  chromaKeyEnabled: boolean;
  lutPresetId: string;
  lutIntensity: number;
}

export type PlaybackQuality = 'full' | 'half' | 'quarter';

export interface TitleOverlayState {
  enabled: boolean;
  preset: 'lowerThird' | 'centerTitle' | 'calloutPill' | 'subtitleBar';
  text: string;
  subtitle: string;
  /** Normalized [0..1] X anchor position on the preview monitor. */
  x: number;
  /** Normalized [0..1] Y anchor position on the preview monitor. */
  y: number;
  /** Visual scale multiplier (0.4..3.0, default 1.0). */
  scale: number;
}

export interface ClipColorGradePatch {
  exposure: number;
  temperature: number;
  tint: number;
  saturation: number;
  lutPresetId?: string;
}

export interface TimelineClip {
  id: string;
  trackId: TrackId;
  name: string;
  startMs: TimeMs;
  durationMs: TimeMs;
  sourceOffsetMs?: TimeMs;
  sourceDurationMs?: TimeMs;
  linkedGroupId?: string;
  looped?: boolean;
  speed?: number;
  reversed?: boolean;
  freezeFrameMs?: TimeMs;
  fadeInMs?: TimeMs;
  fadeOutMs?: TimeMs;
  gainDb?: number;
  colorGrade?: ClipColorGradePatch;
  transform?: Partial<Transform>;
  nestedClips?: TimelineClip[];
  transitionIn?: ClipTransition;
  transitionOut?: ClipTransition;
  titlePresetId?: string;
  subtitleText?: string;
  effect?: EffectLayerConfig;
  thumbnails?: string[];
}

export interface TimelineTrack {
  id: TrackId;
  label: string;
  subtitle: string;
  kind: TrackKind;
  muted?: boolean;
  solo?: boolean;
  locked?: boolean;
  autoSelect?: boolean;
  colorTag?: string;
  heightPreset?: TrackHeightPreset;
  clips: TimelineClip[];
}

export interface VideoDenoiseSettings {
  /** Denoise strength in [0, 100] (0 = off / bypassed). */
  strength: number;
  /** When true, only filters Cb/Cr chroma channels while preserving sharp luma detail. */
  chromaOnly: boolean;
}

export interface VoiceDenoiseSettings {
  enabled: boolean;
  /** Noise reduction wet/dry strength in [0, 100] (default 75). */
  strength: number;
}

export interface TimelineState {
  tracks: TimelineTrack[];
  videoDenoise?: VideoDenoiseSettings;
  voiceDenoise?: VoiceDenoiseSettings;
  titleOverlay?: TitleOverlayState;
}
