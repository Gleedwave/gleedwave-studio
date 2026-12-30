import type { EffectLayerConfig, EffectLayerPreset, TimelineState, TimeMs } from './schema.ts';

export const EFFECT_LAYER_PRESET_LABELS: Record<EffectLayerPreset, string> = {
  colorGrade: 'Color Grade & Vignette (FX)',
  vignette: 'Cinematic Vignette (FX)',
  blur: 'Gaussian Blur (FX)',
  chromaKey: 'Chroma Key Overlay (FX)',
  lut: 'Film LUT Grade (FX)',
  empty: 'Adjustment Effect Layer (FX)',
};

export function createDefaultEffectConfig(preset: EffectLayerPreset = 'colorGrade'): EffectLayerConfig {
  switch (preset) {
    case 'vignette':
      return {
        preset: 'vignette',
        enabled: true,
        exposure: 0,
        temperature: 0,
        tint: 0,
        saturation: 1,
        vignette: 0.6,
        blurPx: 0,
        chromaKeyEnabled: false,
        lutPresetId: 'none',
        lutIntensity: 1,
      };
    case 'blur':
      return {
        preset: 'blur',
        enabled: true,
        exposure: 0,
        temperature: 0,
        tint: 0,
        saturation: 1,
        vignette: 0,
        blurPx: 6,
        chromaKeyEnabled: false,
        lutPresetId: 'none',
        lutIntensity: 1,
      };
    case 'chromaKey':
      return {
        preset: 'chromaKey',
        enabled: true,
        exposure: 0,
        temperature: 0,
        tint: 0,
        saturation: 1,
        vignette: 0,
        blurPx: 0,
        chromaKeyEnabled: true,
        lutPresetId: 'none',
        lutIntensity: 1,
      };
    case 'lut':
      return {
        preset: 'lut',
        enabled: true,
        exposure: 0,
        temperature: 0,
        tint: 0,
        saturation: 1,
        vignette: 0.2,
        blurPx: 0,
        chromaKeyEnabled: false,
        lutPresetId: 'tealOrange',
        lutIntensity: 0.85,
      };
    case 'empty':
      return {
        preset: 'empty',
        enabled: true,
        exposure: 0,
        temperature: 0,
        tint: 0,
        saturation: 1,
        vignette: 0,
        blurPx: 0,
        chromaKeyEnabled: false,
        lutPresetId: 'none',
        lutIntensity: 1,
      };
    case 'colorGrade':
    default:
      return {
        preset: 'colorGrade',
        enabled: true,
        exposure: 0.2,
        temperature: 0.22,
        tint: 0,
        saturation: 1.18,
        vignette: 0.35,
        blurPx: 0,
        chromaKeyEnabled: false,
        lutPresetId: 'none',
        lutIntensity: 0.85,
      };
  }
}

export interface EvaluatedEffectLayers {
  hasActiveFx: boolean;
  activeClipIds: string[];
  exposureDelta: number;
  temperatureDelta: number;
  tintDelta: number;
  saturationMul: number;
  vignette: number;
  blurPx: number;
  chromaKeyEnabled: boolean;
  lutPresetId: string | null;
  lutIntensity: number;
}

/**
 * Evaluates all enabled FX Layer clips active at `playheadMs` and combines their
 * non-destructive adjustments without mutating underlying video tracks.
 */
export function evaluateActiveEffectLayers(
  state: TimelineState,
  playheadMs: TimeMs
): EvaluatedEffectLayers {
  let hasActiveFx = false;
  const activeClipIds: string[] = [];
  let exposureDelta = 0;
  let temperatureDelta = 0;
  let tintDelta = 0;
  let saturationMul = 1;
  let vignette = 0;
  let blurPx = 0;
  let chromaKeyEnabled = false;
  let lutPresetId: string | null = null;
  let lutIntensity = 1;

  for (const track of state.tracks) {
    if (track.kind !== 'fx' || track.muted) continue;
    for (const clip of track.clips) {
      const fx = clip.effect;
      if (!fx || !fx.enabled) continue;
      if (playheadMs < clip.startMs || playheadMs > clip.startMs + clip.durationMs) continue;

      hasActiveFx = true;
      activeClipIds.push(clip.id);
      exposureDelta += fx.exposure;
      temperatureDelta += fx.temperature;
      tintDelta += fx.tint;
      saturationMul *= fx.saturation;
      vignette = Math.min(1, vignette + Math.max(0, fx.vignette));
      blurPx = Math.min(24, blurPx + Math.max(0, fx.blurPx));
      if (fx.chromaKeyEnabled) {
        chromaKeyEnabled = true;
      }
      if (fx.lutPresetId && fx.lutPresetId !== 'none') {
        lutPresetId = fx.lutPresetId;
        lutIntensity = Math.max(0, Math.min(1, fx.lutIntensity));
      }
    }
  }

  return {
    hasActiveFx,
    activeClipIds,
    exposureDelta: Math.max(-3, Math.min(3, exposureDelta)),
    temperatureDelta: Math.max(-1.5, Math.min(1.5, temperatureDelta)),
    tintDelta: Math.max(-1.5, Math.min(1.5, tintDelta)),
    saturationMul: Math.max(0, Math.min(3, saturationMul)),
    vignette,
    blurPx,
    chromaKeyEnabled,
    lutPresetId,
    lutIntensity,
  };
}
