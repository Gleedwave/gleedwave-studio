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

export type TrackId = 'V2' | 'V1' | 'A1' | 'A2';

export type TrackKind = 'video' | 'audio';

export interface TimelineClip {
  id: string;
  trackId: TrackId;
  name: string;
  startMs: TimeMs;
  durationMs: TimeMs;
  sourceOffsetMs?: TimeMs;
}

export interface TimelineTrack {
  id: TrackId;
  label: string;
  subtitle: string;
  kind: TrackKind;
  muted?: boolean;
  locked?: boolean;
  clips: TimelineClip[];
}

export interface TimelineState {
  tracks: TimelineTrack[];
}
