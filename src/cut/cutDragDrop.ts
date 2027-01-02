import type {
  AudioChannelState,
  AudioClip,
  ClipColorGrade,
  TextClip,
  TransitionKind,
  VideoEffectId,
  VoiceEffectId,
} from './types';

export const GLEEDWAVE_FX_MIME = 'application/x-gleedwave-fx';

export type CutAudioFxId =
  | 'audio-eq-warm'
  | 'audio-eq-presence'
  | 'audio-eq-bass-boost'
  | 'audio-compressor'
  | 'audio-noise-cleanup'
  | 'audio-limiter'
  | 'audio-auto-duck'
  | 'audio-reverb-studio'
  | 'audio-voice-broadcast'
  | 'audio-voice-telephone'
  | 'audio-voice-robot'
  | 'audio-voice-echo';

export interface AudioFxPresetMeta {
  id: CutAudioFxId;
  label: string;
  category: 'Dynamics & EQ' | 'Voice & Cleanup';
  desc: string;
  clipPatch: Partial<AudioClip>;
  channelPatch?: Partial<AudioChannelState>;
  voiceEffect?: VoiceEffectId;
}

export const AUDIO_FX_CATALOG: AudioFxPresetMeta[] = [
  {
    id: 'audio-eq-presence',
    label: 'Vocal Presence EQ',
    category: 'Dynamics & EQ',
    desc: 'Crisp +4 dB mid/high vocal clarity boost',
    clipPatch: { eqLow: -2, eqMid: 4, eqHigh: 3 },
  },
  {
    id: 'audio-eq-warm',
    label: 'Warm Broadcast EQ',
    category: 'Dynamics & EQ',
    desc: 'Rich +4 dB low-end warmth with smooth highs',
    clipPatch: { eqLow: 4, eqMid: 1, eqHigh: -1 },
  },
  {
    id: 'audio-eq-bass-boost',
    label: 'Sub Bass Boost',
    category: 'Dynamics & EQ',
    desc: 'Deep +7 dB low-shelf punch for music & SFX',
    clipPatch: { eqLow: 7, eqMid: -1, eqHigh: 1 },
  },
  {
    id: 'audio-compressor',
    label: 'Compressor (6:1)',
    category: 'Dynamics & EQ',
    desc: 'Studio dynamics leveling & punch',
    clipPatch: { compressor: true },
    channelPatch: { compressor: true },
  },
  {
    id: 'audio-limiter',
    label: 'Brickwall Limiter',
    category: 'Dynamics & EQ',
    desc: 'Prevents clipping above -1 dBFS',
    clipPatch: { compressor: true },
    channelPatch: { limiter: true },
  },
  {
    id: 'audio-auto-duck',
    label: 'Auto-Duck Music',
    category: 'Dynamics & EQ',
    desc: 'Automatically ducks bed audio under dialogue',
    clipPatch: { autoDuck: true, audioRole: 'music' },
    channelPatch: { duckingEnabled: true },
  },
  {
    id: 'audio-noise-cleanup',
    label: 'Noise Cleanup',
    category: 'Voice & Cleanup',
    desc: 'HPF/LPF hum & background noise suppression',
    clipPatch: { noiseReduction: true },
    channelPatch: { humCut: true },
  },
  {
    id: 'audio-reverb-studio',
    label: 'Studio Reverb',
    category: 'Voice & Cleanup',
    desc: 'Lush room ambience & tail',
    clipPatch: { voiceEffect: 'cave' },
    voiceEffect: 'cave',
  },
  {
    id: 'audio-voice-broadcast',
    label: 'Broadcast Megaphone',
    category: 'Voice & Cleanup',
    desc: 'Compressed broadcast vocal presence',
    clipPatch: { voiceEffect: 'megaphone', compressor: true },
    voiceEffect: 'megaphone',
  },
  {
    id: 'audio-voice-telephone',
    label: 'Telephone Bandpass',
    category: 'Voice & Cleanup',
    desc: 'Narrow 300Hz–3.4kHz telephone filter',
    clipPatch: { voiceEffect: 'telephone' },
    voiceEffect: 'telephone',
  },
  {
    id: 'audio-voice-robot',
    label: 'Robot Vocoder',
    category: 'Voice & Cleanup',
    desc: 'Metallic ring-modulated sci-fi voice',
    clipPatch: { voiceEffect: 'robot' },
    voiceEffect: 'robot',
  },
  {
    id: 'audio-voice-echo',
    label: 'Slapback Echo',
    category: 'Voice & Cleanup',
    desc: 'Rhythmic stereo delay feedback',
    clipPatch: { voiceEffect: 'echo' },
    voiceEffect: 'echo',
  },
];

export type CutDragPayload =
  | {
      kind: 'effect';
      id: VideoEffectId;
      label: string;
      category: string;
      defaultParams: { intensity: number };
    }
  | {
      kind: 'transition';
      id: TransitionKind;
      label: string;
      category: string;
      defaultParams: { duration: number };
    }
  | {
      kind: 'filter';
      id: string;
      label: string;
      category: string;
      defaultParams: { grade: Partial<ClipColorGrade> };
    }
  | {
      kind: 'audio-effect';
      id: CutAudioFxId;
      label: string;
      category: string;
      defaultParams: {
        clipPatch: Partial<AudioClip>;
        channelPatch?: Partial<AudioChannelState>;
      };
    }
  | {
      kind: 'audio-transition';
      id: string;
      label: string;
      category: string;
      defaultParams: { fadeIn?: number; fadeOut?: number };
    }
  | {
      kind: 'title';
      id: string;
      label: string;
      category: string;
      clip: Omit<TextClip, 'id' | 'track' | 'start'>;
    };

/**
 * Module-level active drag payload so `dragover` handlers can synchronously
 * check compatibility (browsers hide `dataTransfer.getData` during `dragover`).
 */
let activeCutDragPayload: CutDragPayload | null = null;

export function setActiveCutDragPayload(payload: CutDragPayload | null): void {
  activeCutDragPayload = payload;
}

export function getActiveCutDragPayload(): CutDragPayload | null {
  return activeCutDragPayload;
}

export function writeCutDragPayload(
  dt: DataTransfer,
  payload: CutDragPayload,
): void {
  setActiveCutDragPayload(payload);
  dt.effectAllowed = 'copy';
  const serialized = JSON.stringify(payload);
  try {
    dt.setData(GLEEDWAVE_FX_MIME, serialized);
    dt.setData('text/plain', serialized);
  } catch {
    // Ignore restricted dataTransfer in synthetic environments
  }
}

export function readCutDragPayload(dt: DataTransfer | null): CutDragPayload | null {
  if (dt) {
    try {
      const raw = dt.getData(GLEEDWAVE_FX_MIME) || dt.getData('text/plain');
      if (raw && raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as CutDragPayload;
        if (parsed && typeof parsed.kind === 'string' && typeof parsed.id === 'string') {
          return parsed;
        }
      }
    } catch {
      // Fall through to active payload
    }
  }
  return activeCutDragPayload;
}

export function isCutDragCompatibleWithClip(
  payload: CutDragPayload | null,
  targetKind: 'video' | 'audio',
): boolean {
  if (!payload) return false;
  if (targetKind === 'video') {
    return (
      payload.kind === 'effect' ||
      payload.kind === 'transition' ||
      payload.kind === 'filter'
    );
  }
  return payload.kind === 'audio-effect' || payload.kind === 'audio-transition';
}

export const RESOLVE_CLIP_COLORS: Array<{ id: string; label: string; hex: string }> = [
  { id: 'orange', label: 'Orange', hex: '#d97706' },
  { id: 'apricot', label: 'Apricot', hex: '#ea580c' },
  { id: 'yellow', label: 'Yellow', hex: '#ca8a04' },
  { id: 'lime', label: 'Lime', hex: '#65a30d' },
  { id: 'olive', label: 'Olive', hex: '#4d7c0f' },
  { id: 'green', label: 'Green', hex: '#15803d' },
  { id: 'teal', label: 'Teal', hex: '#0f766e' },
  { id: 'navy', label: 'Navy', hex: '#1d4ed8' },
  { id: 'blue', label: 'Blue', hex: '#2563eb' },
  { id: 'purple', label: 'Purple', hex: '#7c3aed' },
  { id: 'violet', label: 'Violet', hex: '#9333ea' },
  { id: 'pink', label: 'Pink', hex: '#db2777' },
  { id: 'tan', label: 'Tan', hex: '#a16207' },
  { id: 'beige', label: 'Beige', hex: '#78716c' },
  { id: 'brown', label: 'Brown', hex: '#7c2d12' },
  { id: 'chocolate', label: 'Chocolate', hex: '#57534e' },
];
