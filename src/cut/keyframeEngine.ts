import {
  evaluateEasing,
  evaluateEasedFade,
  type CubicBezierControlPoints,
} from './keyframeEasing';
import type {
  AnimatableProp,
  AudioClip,
  ClipTransform,
  KeyframeEasing,
  KeyframePoint,
  SpeedRampPoint,
  SpeedRampPresetId,
  VideoClip,
} from './types';

export const SPEED_RAMP_PRESETS: Record<
  SpeedRampPresetId,
  { label: string; desc: string; points: SpeedRampPoint[] }
> = {
  constant: {
    label: 'Normal',
    desc: 'Flat uniform playback speed',
    points: [
      { t: 0, speed: 1 },
      { t: 1, speed: 1 },
    ],
  },
  hero: {
    label: 'Hero',
    desc: 'Fast entry → dramatic slow-mo peak → fast exit',
    points: [
      { t: 0, speed: 2.5 },
      { t: 0.25, speed: 0.4 },
      { t: 0.72, speed: 0.4 },
      { t: 1, speed: 2.5 },
    ],
  },
  bullet: {
    label: 'Bullet',
    desc: 'Quick burst into ultra slow-motion hold',
    points: [
      { t: 0, speed: 3.2 },
      { t: 0.18, speed: 0.3 },
      { t: 0.85, speed: 0.35 },
      { t: 1, speed: 2.0 },
    ],
  },
  montage: {
    label: 'Montage',
    desc: 'Rhythmic fast-slow-fast beat pulse',
    points: [
      { t: 0, speed: 1.8 },
      { t: 0.28, speed: 0.65 },
      { t: 0.55, speed: 2.8 },
      { t: 0.8, speed: 0.7 },
      { t: 1, speed: 2.0 },
    ],
  },
  'jump-cut': {
    label: 'Jump Cut',
    desc: 'Snappy high-speed jumps between normal-speed beats',
    points: [
      { t: 0, speed: 1.0 },
      { t: 0.2, speed: 3.5 },
      { t: 0.4, speed: 1.0 },
      { t: 0.6, speed: 3.5 },
      { t: 0.8, speed: 1.0 },
      { t: 1, speed: 2.5 },
    ],
  },
  'flash-in': {
    label: 'Flash In',
    desc: 'High-speed whip entry settling to 1x',
    points: [
      { t: 0, speed: 4.5 },
      { t: 0.22, speed: 1.0 },
      { t: 1, speed: 1.0 },
    ],
  },
  'flash-out': {
    label: 'Flash Out',
    desc: 'Normal speed accelerating into exit cut',
    points: [
      { t: 0, speed: 1.0 },
      { t: 0.76, speed: 1.0 },
      { t: 1, speed: 4.5 },
    ],
  },
  custom: {
    label: 'Custom',
    desc: 'Editable multi-point speed curve',
    points: [
      { t: 0, speed: 1.2 },
      { t: 0.35, speed: 0.5 },
      { t: 0.7, speed: 2.2 },
      { t: 1, speed: 1.0 },
    ],
  },
};

export function applyEasing(
  t: number,
  easing: KeyframeEasing,
  customControlPoints?: CubicBezierControlPoints,
): number {
  return evaluateEasing(t, easing, customControlPoints);
}

export function evaluateKeyframes(
  points: KeyframePoint[] | undefined,
  localTime: number,
  fallbackValue: number,
): number {
  if (!points || points.length === 0) return fallbackValue;
  const sorted = [...points].sort((a, b) => a.time - b.time);
  if (localTime <= sorted[0].time) return sorted[0].value;
  const last = sorted[sorted.length - 1];
  if (localTime >= last.time) return last.value;

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const frac = applyEasing((localTime - a.time) / span, a.easing, a.bezier);
      return a.value + (b.value - a.value) * frac;
    }
  }
  return fallbackValue;
}

export function evaluateClipMotionAtTime(
  clip: VideoClip,
  localTime: number,
): {
  transform: ClipTransform;
  opacity: number;
  volume: number;
  filterIntensity: number;
} {
  const kf = clip.keyframes;
  const baseT = clip.transform;
  if (!kf) {
    return {
      transform: baseT,
      opacity: clip.opacity,
      volume: clip.volume,
      filterIntensity: clip.colorPresetIntensity ?? 100,
    };
  }
  return {
    transform: {
      ...baseT,
      posX: evaluateKeyframes(kf.posX, localTime, baseT.posX),
      posY: evaluateKeyframes(kf.posY, localTime, baseT.posY),
      scale: evaluateKeyframes(kf.scale, localTime, baseT.scale),
      rotation: evaluateKeyframes(kf.rotation, localTime, baseT.rotation),
    },
    opacity: Math.max(0, Math.min(1, evaluateKeyframes(kf.opacity, localTime, clip.opacity))),
    volume: Math.max(0, Math.min(2, evaluateKeyframes(kf.volume, localTime, clip.volume))),
    filterIntensity: Math.max(
      0,
      Math.min(100, evaluateKeyframes(kf.filterIntensity, localTime, clip.colorPresetIntensity ?? 100)),
    ),
  };
}

/**
 * Evaluates an audio clip's effective gain at `localTime`, combining volume keyframes
 * (if present) with smooth cubic-bezier fade-in and fade-out curves.
 */
export function evaluateAudioClipVolumeAtTime(
  clip: Pick<AudioClip, 'volume' | 'duration' | 'fadeIn' | 'fadeOut' | 'keyframes'>,
  localTime: number,
): number {
  const keyframedVol = evaluateKeyframes(clip.keyframes?.volume, localTime, clip.volume);
  const fade = evaluateEasedFade(localTime, clip.duration, clip.fadeIn, clip.fadeOut, 'easeInOut');
  return Math.max(0, Math.min(2, keyframedVol * fade));
}

export function hasKeyframeNear(
  points: KeyframePoint[] | undefined,
  localTime: number,
  tolerance = 0.08,
): boolean {
  if (!points || points.length === 0) return false;
  return points.some((p) => Math.abs(p.time - localTime) <= tolerance);
}

export function toggleKeyframeAt(
  existing: KeyframePoint[] | undefined,
  localTime: number,
  value: number,
  easing: KeyframeEasing = 'bezier',
): KeyframePoint[] {
  const list = [...(existing ?? [])];
  const roundedTime = Number(Math.max(0, localTime).toFixed(2));
  const idx = list.findIndex((p) => Math.abs(p.time - roundedTime) <= 0.08);
  if (idx >= 0) {
    list.splice(idx, 1);
    return list.sort((a, b) => a.time - b.time);
  }
  list.push({
    id: `kf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    time: roundedTime,
    value: Number(value.toFixed(3)),
    easing,
  });
  return list.sort((a, b) => a.time - b.time);
}

export function upsertKeyframeAt(
  existing: KeyframePoint[] | undefined,
  localTime: number,
  value: number,
  easing: KeyframeEasing = 'bezier',
): KeyframePoint[] {
  const list = [...(existing ?? [])];
  const roundedTime = Number(Math.max(0, localTime).toFixed(2));
  const idx = list.findIndex((p) => Math.abs(p.time - roundedTime) <= 0.08);
  if (idx >= 0) {
    list[idx] = { ...list[idx], value: Number(value.toFixed(3)) };
  } else {
    list.push({
      id: `kf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      time: roundedTime,
      value: Number(value.toFixed(3)),
      easing,
    });
  }
  return list.sort((a, b) => a.time - b.time);
}

export function evaluateSpeedRamp(
  points: SpeedRampPoint[] | undefined,
  normT: number,
  fallbackSpeed: number,
): number {
  if (!points || points.length < 2) return fallbackSpeed;
  const t = Math.max(0, Math.min(1, normT));
  const sorted = [...points].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) return sorted[0].speed;
  const last = sorted[sorted.length - 1];
  if (t >= last.t) return last.speed;

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const frac = applyEasing((t - a.t) / span, 'bezier');
      return Math.max(0.25, Math.min(8, a.speed + (b.speed - a.speed) * frac));
    }
  }
  return fallbackSpeed;
}

/**
 * Integrates source media offset across a speed-ramped clip using trapezoidal sampling
 * so scrubbing & playback interpolate smoothly through fast/slow regions.
 */
export function computeSpeedRampedSourceOffset(
  clip: VideoClip,
  localTime: number,
): number {
  const points = clip.speedRampPoints;
  if (!points || points.length < 2 || clip.speedRampPreset === 'constant') {
    return localTime * clip.speed;
  }
  const steps = 20;
  const clamped = Math.max(0, Math.min(clip.duration, localTime));
  const dt = clamped / steps;
  let acc = 0;
  for (let i = 0; i < steps; i += 1) {
    const midT = (i + 0.5) * dt;
    const norm = clip.duration > 0 ? midT / clip.duration : 0;
    acc += evaluateSpeedRamp(points, norm, clip.speed) * dt;
  }
  return acc;
}

export const ANIMATABLE_PROP_META: Record<
  AnimatableProp,
  { label: string; min: number; max: number; step: number; unit: string; color: string }
> = {
  posX: { label: 'Pos X', min: -50, max: 50, step: 0.5, unit: '%', color: '#38bdf8' },
  posY: { label: 'Pos Y', min: -50, max: 50, step: 0.5, unit: '%', color: '#818cf8' },
  scale: { label: 'Scale', min: 0.25, max: 3, step: 0.05, unit: 'x', color: '#facc15' },
  rotation: { label: 'Rotation', min: -180, max: 180, step: 1, unit: '°', color: '#f472b6' },
  opacity: { label: 'Opacity', min: 0, max: 1, step: 0.05, unit: '', color: '#34d399' },
  volume: { label: 'Volume', min: 0, max: 2, step: 0.05, unit: '', color: '#fb923c' },
  filterIntensity: { label: 'LUT %', min: 0, max: 100, step: 1, unit: '%', color: '#a78bfa' },
};
