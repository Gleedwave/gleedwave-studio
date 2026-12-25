import type { VoiceEffectId } from './types';

export interface VoiceEffectPresetMeta {
  id: VoiceEffectId;
  label: string;
  shortDesc: string;
  playbackRate: number;
  lowGain: number;
  midFreq: number;
  midGain: number;
  highGain: number;
  highpassHz: number;
  lowpassHz: number;
  delaySec: number;
  delayFeedback: number;
  distortion: number;
  modFreqHz: number;
  modDepth: number;
}

export const VOICE_EFFECT_PRESETS: VoiceEffectPresetMeta[] = [
  {
    id: 'none',
    label: 'None',
    shortDesc: 'Original dry signal',
    playbackRate: 1,
    lowGain: 0,
    midFreq: 1000,
    midGain: 0,
    highGain: 0,
    highpassHz: 20,
    lowpassHz: 20000,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 0,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'child',
    label: 'Child',
    shortDesc: 'Higher bright vocal pitch',
    playbackRate: 1.24,
    lowGain: -5,
    midFreq: 1600,
    midGain: 3,
    highGain: 5,
    highpassHz: 180,
    lowpassHz: 16000,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 0,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'man',
    label: 'Man',
    shortDesc: 'Warm baritone low-mid boost',
    playbackRate: 0.88,
    lowGain: 6,
    midFreq: 420,
    midGain: 3,
    highGain: -2,
    highpassHz: 60,
    lowpassHz: 10500,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 0,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'woman',
    label: 'Woman',
    shortDesc: 'Crisp lifted airy formant',
    playbackRate: 1.12,
    lowGain: -3,
    midFreq: 2100,
    midGain: 4,
    highGain: 4,
    highpassHz: 140,
    lowpassHz: 17000,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 0,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'robot',
    label: 'Robot',
    shortDesc: 'Metallic ring-mod comb tone',
    playbackRate: 1,
    lowGain: -2,
    midFreq: 1200,
    midGain: 8,
    highGain: 2,
    highpassHz: 220,
    lowpassHz: 6500,
    delaySec: 0.018,
    delayFeedback: 0.62,
    distortion: 18,
    modFreqHz: 52,
    modDepth: 0.45,
  },
  {
    id: 'alien',
    label: 'Alien',
    shortDesc: 'Warbled sci-fi modulation',
    playbackRate: 0.94,
    lowGain: -1,
    midFreq: 950,
    midGain: 6,
    highGain: 5,
    highpassHz: 150,
    lowpassHz: 11000,
    delaySec: 0.045,
    delayFeedback: 0.55,
    distortion: 10,
    modFreqHz: 14,
    modDepth: 0.55,
  },
  {
    id: 'ghost',
    label: 'Ghost',
    shortDesc: 'Hollow eerie haunting echo',
    playbackRate: 0.84,
    lowGain: -4,
    midFreq: 800,
    midGain: 5,
    highGain: 4,
    highpassHz: 260,
    lowpassHz: 5500,
    delaySec: 0.24,
    delayFeedback: 0.58,
    distortion: 0,
    modFreqHz: 3.5,
    modDepth: 0.28,
  },
  {
    id: 'telephone',
    label: 'Telephone',
    shortDesc: 'Narrow 300Hz–3.2kHz band',
    playbackRate: 1,
    lowGain: -12,
    midFreq: 1500,
    midGain: 7,
    highGain: -12,
    highpassHz: 340,
    lowpassHz: 3100,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 24,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'megaphone',
    label: 'Megaphone',
    shortDesc: 'Overdriven PA horn punch',
    playbackRate: 1,
    lowGain: -10,
    midFreq: 1800,
    midGain: 10,
    highGain: -4,
    highpassHz: 460,
    lowpassHz: 4200,
    delaySec: 0.025,
    delayFeedback: 0.2,
    distortion: 58,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'fan',
    label: 'Fan',
    shortDesc: 'Chopping rotary tremolo',
    playbackRate: 1,
    lowGain: 1,
    midFreq: 900,
    midGain: 2,
    highGain: -2,
    highpassHz: 90,
    lowpassHz: 8500,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 6,
    modFreqHz: 18,
    modDepth: 0.72,
  },
  {
    id: 'deep',
    label: 'Deep',
    shortDesc: 'Sub-bass cinema trailer voice',
    playbackRate: 0.74,
    lowGain: 10,
    midFreq: 280,
    midGain: 4,
    highGain: -6,
    highpassHz: 40,
    lowpassHz: 6200,
    delaySec: 0.03,
    delayFeedback: 0.18,
    distortion: 4,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'duck',
    label: 'Duck',
    shortDesc: 'Nasal cartoon formant peak',
    playbackRate: 1.32,
    lowGain: -8,
    midFreq: 2400,
    midGain: 11,
    highGain: -3,
    highpassHz: 320,
    lowpassHz: 5200,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 14,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'chipmunk',
    label: 'Chipmunk',
    shortDesc: 'Fast squeaky high pitch',
    playbackRate: 1.55,
    lowGain: -9,
    midFreq: 2800,
    midGain: 6,
    highGain: 7,
    highpassHz: 260,
    lowpassHz: 18000,
    delaySec: 0,
    delayFeedback: 0,
    distortion: 0,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'cave',
    label: 'Cave',
    shortDesc: 'Deep cavern multi-tap reverb',
    playbackRate: 0.96,
    lowGain: 4,
    midFreq: 640,
    midGain: 2,
    highGain: -5,
    highpassHz: 80,
    lowpassHz: 4800,
    delaySec: 0.32,
    delayFeedback: 0.62,
    distortion: 0,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'echo',
    label: 'Echo',
    shortDesc: 'Crisp slapback stadium repeat',
    playbackRate: 1,
    lowGain: 0,
    midFreq: 1300,
    midGain: 2,
    highGain: 2,
    highpassHz: 110,
    lowpassHz: 13500,
    delaySec: 0.22,
    delayFeedback: 0.48,
    distortion: 0,
    modFreqHz: 0,
    modDepth: 0,
  },
  {
    id: 'scratch',
    label: 'Scratch',
    shortDesc: 'Vinyl radio grit & flutter',
    playbackRate: 1.04,
    lowGain: -7,
    midFreq: 2200,
    midGain: 6,
    highGain: 4,
    highpassHz: 280,
    lowpassHz: 5800,
    delaySec: 0.015,
    delayFeedback: 0.22,
    distortion: 42,
    modFreqHz: 26,
    modDepth: 0.35,
  },
];

export function getVoiceEffectPreset(id?: VoiceEffectId): VoiceEffectPresetMeta {
  return (
    VOICE_EFFECT_PRESETS.find((p) => p.id === id) ?? VOICE_EFFECT_PRESETS[0]
  );
}

/**
 * Generates a smooth nonlinear overdrive curve for Web Audio WaveShaperNode.
 */
export function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  if (amount <= 0.1) {
    for (let i = 0; i < samples; i += 1) {
      curve[i] = (i * 2) / samples - 1;
    }
    return curve;
  }
  const k = amount;
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}
