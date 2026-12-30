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
