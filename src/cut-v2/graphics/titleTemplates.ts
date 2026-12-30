import type { TimeMs } from '../core/schema.ts';

export type TitlePresetId = 'lowerThird' | 'centerTitle' | 'calloutPill' | 'subtitleBar';

export type TitleAnimationType =
  | 'none'
  | 'fade'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'pop';

export interface TitleStyle {
  fontFamily: string;
  fontSizePx: number;
  fontWeight: number;
  color: string;
  backgroundColor: string;
  borderRadiusPx: number;
  paddingX: number;
  paddingY: number;
  align: 'left' | 'center' | 'right';
  letterSpacingEm?: number;
  shadow?: string;
  accentColor?: string;
}

export interface TitleOverlay {
  id: string;
  preset: TitlePresetId;
  text: string;
  subtitle?: string;
  startMs: TimeMs;
  endMs: TimeMs;
  /** Normalized horizontal anchor in [0, 1]. */
  x: number;
  /** Normalized vertical anchor in [0, 1]. */
  y: number;
  /** Enter animation duration in ms. */
  enterMs: TimeMs;
  /** Exit animation duration in ms. */
  exitMs: TimeMs;
  animation: TitleAnimationType;
  /** Slide travel distance in pixels for slide animations. */
  slideDistancePx: number;
  style: TitleStyle;
}

export interface TitlePresetDefinition {
  id: TitlePresetId;
  label: string;
  x: number;
  y: number;
  enterMs: TimeMs;
  exitMs: TimeMs;
  animation: TitleAnimationType;
  slideDistancePx: number;
  style: TitleStyle;
}

export const TITLE_PRESETS: Record<TitlePresetId, TitlePresetDefinition> = {
  lowerThird: {
    id: 'lowerThird',
    label: 'Lower Third',
    x: 0.08,
    y: 0.84,
    enterMs: 320,
    exitMs: 260,
    animation: 'slideRight',
    slideDistancePx: 36,
    style: {
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSizePx: 28,
      fontWeight: 700,
      color: '#ffffff',
      backgroundColor: 'rgba(15, 23, 42, 0.84)',
      borderRadiusPx: 8,
      paddingX: 20,
      paddingY: 12,
      align: 'left',
      letterSpacingEm: -0.01,
      accentColor: '#38bdf8',
      shadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
    },
  },
  centerTitle: {
    id: 'centerTitle',
    label: 'Center Title',
    x: 0.5,
    y: 0.5,
    enterMs: 420,
    exitMs: 350,
    animation: 'slideUp',
    slideDistancePx: 28,
    style: {
      fontFamily: '"Space Grotesk", Inter, sans-serif',
      fontSizePx: 56,
      fontWeight: 800,
      color: '#ffffff',
      backgroundColor: 'transparent',
      borderRadiusPx: 0,
      paddingX: 0,
      paddingY: 0,
      align: 'center',
      letterSpacingEm: -0.02,
      shadow: '0 6px 28px rgba(0, 0, 0, 0.55)',
    },
  },
  calloutPill: {
    id: 'calloutPill',
    label: 'Callout Pill',
    x: 0.5,
    y: 0.16,
    enterMs: 260,
    exitMs: 220,
    animation: 'pop',
    slideDistancePx: 16,
    style: {
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSizePx: 20,
      fontWeight: 700,
      color: '#0f172a',
      backgroundColor: '#facc15',
      borderRadiusPx: 999,
      paddingX: 18,
      paddingY: 8,
      align: 'center',
      letterSpacingEm: 0.02,
      shadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
    },
  },
  subtitleBar: {
    id: 'subtitleBar',
    label: 'Subtitle Bar',
    x: 0.5,
    y: 0.9,
    enterMs: 140,
    exitMs: 140,
    animation: 'fade',
    slideDistancePx: 0,
    style: {
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSizePx: 24,
      fontWeight: 600,
      color: '#ffffff',
      backgroundColor: 'rgba(0, 0, 0, 0.72)',
      borderRadiusPx: 6,
      paddingX: 16,
      paddingY: 8,
      align: 'center',
      shadow: '0 2px 10px rgba(0, 0, 0, 0.45)',
    },
  },
};

export interface CreateTitleOptions {
  id: string;
  text: string;
  subtitle?: string;
  startMs: TimeMs;
  endMs: TimeMs;
  x?: number;
  y?: number;
  enterMs?: TimeMs;
  exitMs?: TimeMs;
  animation?: TitleAnimationType;
  slideDistancePx?: number;
  style?: Partial<TitleStyle>;
}

/**
 * Instantiates a `TitleOverlay` from one of the built-in presets with optional overrides.
 */
export function createTitleFromPreset(
  presetId: TitlePresetId,
  options: CreateTitleOptions
): TitleOverlay {
  const preset = TITLE_PRESETS[presetId];
  return {
    id: options.id,
    preset: presetId,
    text: options.text,
    ...(options.subtitle !== undefined ? { subtitle: options.subtitle } : {}),
    startMs: options.startMs,
    endMs: options.endMs,
    x: options.x ?? preset.x,
    y: options.y ?? preset.y,
    enterMs: options.enterMs ?? preset.enterMs,
    exitMs: options.exitMs ?? preset.exitMs,
    animation: options.animation ?? preset.animation,
    slideDistancePx: options.slideDistancePx ?? preset.slideDistancePx,
    style: {
      ...preset.style,
      ...options.style,
    },
  };
}

export type TitleAnimationPhase = 'before' | 'enter' | 'hold' | 'exit' | 'after';

export interface TitleAnimationState {
  visible: boolean;
  /** Opacity in [0, 1]. */
  opacity: number;
  /** Horizontal translation offset in pixels. */
  offsetX: number;
  /** Vertical translation offset in pixels. */
  offsetY: number;
  /** Uniform scale factor (1 = resting size). */
  scale: number;
  phase: TitleAnimationPhase;
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

function easeInCubic(t: number): number {
  const c = clamp01(t);
  return c * c * c;
}

function applyMotionOffset(
  animation: TitleAnimationType,
  remaining: number,
  distancePx: number,
  directionSign: 1 | -1
): { offsetX: number; offsetY: number; scale: number } {
  const travel = remaining * distancePx * directionSign;
  switch (animation) {
    case 'slideUp':
      return { offsetX: 0, offsetY: travel, scale: 1 };
    case 'slideDown':
      return { offsetX: 0, offsetY: -travel, scale: 1 };
    case 'slideLeft':
      return { offsetX: travel, offsetY: 0, scale: 1 };
    case 'slideRight':
      return { offsetX: -travel, offsetY: 0, scale: 1 };
    case 'pop':
      return { offsetX: 0, offsetY: 0, scale: 0.85 + 0.15 * (1 - remaining) };
    case 'fade':
    case 'none':
    default:
      return { offsetX: 0, offsetY: 0, scale: 1 };
  }
}

/**
 * Evaluates smooth cubic slide/fade/pop enter and exit curves for a `TitleOverlay`
 * at a given timeline timestamp.
 */
export function evaluateTitleAnimation(
  overlay: TitleOverlay,
  timelineMs: TimeMs
): TitleAnimationState {
  const duration = overlay.endMs - overlay.startMs;
  if (duration <= 0 || timelineMs < overlay.startMs) {
    return { visible: false, opacity: 0, offsetX: 0, offsetY: 0, scale: 1, phase: 'before' };
  }
  if (timelineMs >= overlay.endMs) {
    return { visible: false, opacity: 0, offsetX: 0, offsetY: 0, scale: 1, phase: 'after' };
  }

  if (overlay.animation === 'none') {
    return { visible: true, opacity: 1, offsetX: 0, offsetY: 0, scale: 1, phase: 'hold' };
  }

  // Proportionally scale enter/exit durations if their sum exceeds the overlay's duration
  let enterMs = Math.max(0, overlay.enterMs);
  let exitMs = Math.max(0, overlay.exitMs);
  if (enterMs + exitMs > duration) {
    const scale = duration / (enterMs + exitMs);
    enterMs *= scale;
    exitMs *= scale;
  }

  const localMs = timelineMs - overlay.startMs;
  const dist = overlay.slideDistancePx;

  // Enter phase: smooth ease-out from displaced/transparent -> resting
  if (enterMs > 0 && localMs < enterMs) {
    const progress = easeOutCubic(localMs / enterMs);
    const remaining = 1 - progress;
    const { offsetX, offsetY, scale } = applyMotionOffset(overlay.animation, remaining, dist, 1);
    return {
      visible: true,
      opacity: progress,
      offsetX,
      offsetY,
      scale,
      phase: 'enter',
    };
  }

  // Exit phase: smooth ease-in from resting -> displaced/transparent
  const exitStart = duration - exitMs;
  if (exitMs > 0 && localMs > exitStart) {
    const exitProgress = easeInCubic((localMs - exitStart) / exitMs);
    const { offsetX, offsetY, scale } = applyMotionOffset(
      overlay.animation,
      exitProgress,
      dist,
      -1
    );
    return {
      visible: true,
      opacity: 1 - exitProgress,
      offsetX,
      offsetY,
      scale,
      phase: 'exit',
    };
  }

  return { visible: true, opacity: 1, offsetX: 0, offsetY: 0, scale: 1, phase: 'hold' };
}
