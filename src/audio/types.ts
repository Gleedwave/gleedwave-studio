export type AudioRailTab = 'tracks' | 'library' | 'record' | 'eq' | 'effects' | 'mixer';

export type TrackKind =
  | 'audio'
  | 'vocal'
  | 'instrument'
  | 'drums'
  | 'bass'
  | 'synth'
  | 'keys';

export const TRACK_KIND_META: Record<
  TrackKind,
  { label: string; typeLabel: string; color: string; defaultName: string }
> = {
  vocal: { label: 'Vocal', typeLabel: 'Audio', color: '#7c6ff7', defaultName: 'Vocal Take' },
  instrument: { label: 'Instrument', typeLabel: 'Instrument', color: '#22d3ee', defaultName: 'Guitar' },
  drums: { label: 'Drums', typeLabel: 'Drum Kit', color: '#a855f7', defaultName: 'Drums' },
  bass: { label: 'Bass', typeLabel: 'Bass', color: '#3b82f6', defaultName: 'Bass' },
  synth: { label: 'Synth', typeLabel: 'Instrument', color: '#eab308', defaultName: 'Synth' },
  keys: { label: 'Keys', typeLabel: 'Instrument', color: '#10b981', defaultName: 'Keys' },
  audio: { label: 'Audio', typeLabel: 'Audio', color: '#06b6d4', defaultName: 'Audio Track' },
};

export type MusicalKey =
  | 'B Minor'
  | 'C Major'
  | 'A Minor'
  | 'G Major'
  | 'E Minor'
  | 'D Major'
  | 'F Major'
  | 'D Minor'
  | 'Eb Minor'
  | 'F# Minor'
  | 'Bb Major'
  | 'Ab Major';

export const MUSICAL_KEYS: MusicalKey[] = [
  'B Minor',
  'C Major',
  'A Minor',
  'G Major',
  'E Minor',
  'D Major',
  'F Major',
  'D Minor',
  'Eb Minor',
  'F# Minor',
  'Bb Major',
  'Ab Major',
];

export type EqFilterType = 'lowcut' | 'lowshelf' | 'bell' | 'highshelf' | 'highcut';
export type EqMidSideMode = 'mid' | 'stereo' | 'side';
export type EqPresetId =
  | 'default'
  | 'vocal-clarity'
  | 'warm-bass'
  | 'podcast-voice'
  | 'bright-air'
  | 'low-cut-cleanup'
  | 'reset';

export interface EqBand {
  id: number; // 1..6
  enabled: boolean;
  freq: number; // 20..20000 Hz
  gainDb: number; // -12..+12 dB
  q: number; // 0.2..12
  type: EqFilterType;
}

export interface ProEqConfig {
  enabled: boolean;
  preset: EqPresetId;
  mode: EqMidSideMode;
  gainMatch: boolean;
  liveAnalyzer: boolean;
  bands: EqBand[];
  dynamicsEnabled: boolean;
  dynamicsThreshold: number; // -48..0 dB
  dynamicsRatio: number; // 1..20
  dynamicsAttack: number; // 0.001..0.2 s
  dynamicsRelease: number; // 0.02..1.0 s
  bassCompEnabled: boolean;
  bassCompFreq: number; // 40..300 Hz
  bassCompAmount: number; // 0..100 %
  monoFreq: number; // 0..400 Hz
  stereoWidth: number; // 0..200 %
  hfCompEnabled: boolean;
  hfCompFreq: number; // 2000..16000 Hz
  hfCompAmount: number; // 0..100 %
  limiterEnabled: boolean;
}

export interface TrackFxConfig {
  reverbMix: number; // 0..1
  delayMix: number; // 0..1
  delayTime: number; // 0.05..0.85 s
  compAmount: number; // 0..1
  compThreshold: number; // -42..0 dB
  compRatio: number; // 1..12
  chorusMix: number; // 0..1
  limiterEnabled: boolean;
  limiterCeiling: number; // -12..0 dB
  noiseGateEnabled: boolean;
  noiseGateThreshold: number; // -80..-10 dB
}

export interface AudioClip {
  id: string;
  trackId: string;
  name: string;
  assetId: string;
  startSec: number;
  durationSec: number;
  trimOffsetSec: number;
  sourceDurationSec: number;
  gainDb: number;
  color: string;
  peaks: number[];
}

export interface DawTrack {
  id: string;
  name: string;
  kind: TrackKind;
  color: string;
  volumeDb: number; // -60..+12
  pan: number; // -1..+1
  muted: boolean;
  solo: boolean;
  armed: boolean;
  sampleRate: number;
  bitDepth: string;
  fx: TrackFxConfig;
  eq: ProEqConfig;
}

export interface LibraryAssetItem {
  id: string;
  name: string;
  assetId: string;
  category: 'Imported' | 'Recorded' | 'Loops' | 'Drums' | 'Chords' | 'Melody' | 'SFX';
  durationSec: number;
  bpm: number;
  color: string;
  peaks: number[];
  createdAt: number;
}

export interface AudioStudioProjectState {
  schemaVersion: 3;
  bpm: number;
  musicalKey: MusicalKey;
  zoomPxPerSec: number; // 10..120
  snapEnabled: boolean;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  metronomeEnabled: boolean;
  masterVolumeDb: number;
  masterEq: ProEqConfig;
  tracks: DawTrack[];
  clips: AudioClip[];
  library: LibraryAssetItem[];
}

export const EQ_PRESET_LABELS: Record<EqPresetId, string> = {
  default: 'Default',
  'vocal-clarity': 'Vocal Clarity',
  'warm-bass': 'Warm Bass',
  'podcast-voice': 'Podcast Voice',
  'bright-air': 'Bright Air',
  'low-cut-cleanup': 'Low-Cut Cleanup',
  reset: 'Reset (Flat)',
};

export function createDefaultEqBands(): EqBand[] {
  return [
    { id: 1, enabled: true, freq: 72, gainDb: 1.8, q: 0.9, type: 'lowshelf' },
    { id: 2, enabled: true, freq: 210, gainDb: -2.4, q: 1.4, type: 'bell' },
    { id: 3, enabled: true, freq: 580, gainDb: 1.6, q: 1.1, type: 'bell' },
    { id: 4, enabled: true, freq: 1850, gainDb: 2.2, q: 1.2, type: 'bell' },
    { id: 5, enabled: true, freq: 4200, gainDb: 0.6, q: 1.4, type: 'bell' },
    { id: 6, enabled: true, freq: 9800, gainDb: 2.0, q: 0.85, type: 'highshelf' },
  ];
}

export function createFlatEqBands(): EqBand[] {
  return [
    { id: 1, enabled: true, freq: 65, gainDb: 0, q: 0.85, type: 'lowshelf' },
    { id: 2, enabled: true, freq: 200, gainDb: 0, q: 1.2, type: 'bell' },
    { id: 3, enabled: true, freq: 600, gainDb: 0, q: 1.2, type: 'bell' },
    { id: 4, enabled: true, freq: 2000, gainDb: 0, q: 1.2, type: 'bell' },
    { id: 5, enabled: true, freq: 5000, gainDb: 0, q: 1.2, type: 'bell' },
    { id: 6, enabled: true, freq: 10000, gainDb: 0, q: 0.85, type: 'highshelf' },
  ];
}

export function createDefaultProEq(preset: EqPresetId = 'default'): ProEqConfig {
  const base: ProEqConfig = {
    enabled: true,
    preset,
    mode: 'stereo',
    gainMatch: false,
    liveAnalyzer: true,
    bands: createDefaultEqBands(),
    dynamicsEnabled: false,
    dynamicsThreshold: -18,
    dynamicsRatio: 4,
    dynamicsAttack: 0.01,
    dynamicsRelease: 0.16,
    bassCompEnabled: false,
    bassCompFreq: 158,
    bassCompAmount: 25,
    monoFreq: 115,
    stereoWidth: 100,
    hfCompEnabled: false,
    hfCompFreq: 5200,
    hfCompAmount: 20,
    limiterEnabled: true,
  };
  return applyEqPreset(base, preset);
}

export function applyEqPreset(eq: ProEqConfig, preset: EqPresetId): ProEqConfig {
  const map: Record<EqPresetId, EqBand[]> = {
    default: createDefaultEqBands(),
    reset: createFlatEqBands(),
    'vocal-clarity': [
      { id: 1, enabled: true, freq: 85, gainDb: -4.5, q: 0.9, type: 'lowcut' },
      { id: 2, enabled: true, freq: 220, gainDb: -2.8, q: 1.6, type: 'bell' },
      { id: 3, enabled: true, freq: 950, gainDb: 1.0, q: 1.1, type: 'bell' },
      { id: 4, enabled: true, freq: 2800, gainDb: 3.6, q: 1.3, type: 'bell' },
      { id: 5, enabled: true, freq: 6200, gainDb: 2.2, q: 1.5, type: 'bell' },
      { id: 6, enabled: true, freq: 11500, gainDb: 3.0, q: 0.8, type: 'highshelf' },
    ],
    'warm-bass': [
      { id: 1, enabled: true, freq: 55, gainDb: 4.5, q: 0.85, type: 'lowshelf' },
      { id: 2, enabled: true, freq: 130, gainDb: 3.2, q: 1.1, type: 'bell' },
      { id: 3, enabled: true, freq: 420, gainDb: -2.4, q: 1.4, type: 'bell' },
      { id: 4, enabled: true, freq: 1600, gainDb: -1.0, q: 1.2, type: 'bell' },
      { id: 5, enabled: true, freq: 4500, gainDb: -2.0, q: 1.0, type: 'bell' },
      { id: 6, enabled: true, freq: 10000, gainDb: -3.2, q: 0.8, type: 'highshelf' },
    ],
    'podcast-voice': [
      { id: 1, enabled: true, freq: 95, gainDb: -6.0, q: 0.9, type: 'lowcut' },
      { id: 2, enabled: true, freq: 185, gainDb: 2.0, q: 1.3, type: 'bell' },
      { id: 3, enabled: true, freq: 480, gainDb: -2.6, q: 1.8, type: 'bell' },
      { id: 4, enabled: true, freq: 2400, gainDb: 3.2, q: 1.2, type: 'bell' },
      { id: 5, enabled: true, freq: 5800, gainDb: 1.8, q: 1.4, type: 'bell' },
      { id: 6, enabled: true, freq: 12000, gainDb: 1.2, q: 0.9, type: 'highshelf' },
    ],
    'bright-air': [
      { id: 1, enabled: true, freq: 70, gainDb: -1.5, q: 0.85, type: 'lowshelf' },
      { id: 2, enabled: true, freq: 250, gainDb: -1.2, q: 1.3, type: 'bell' },
      { id: 3, enabled: true, freq: 1000, gainDb: 0.5, q: 1.1, type: 'bell' },
      { id: 4, enabled: true, freq: 3400, gainDb: 2.8, q: 1.1, type: 'bell' },
      { id: 5, enabled: true, freq: 7200, gainDb: 4.0, q: 1.0, type: 'bell' },
      { id: 6, enabled: true, freq: 13000, gainDb: 5.2, q: 0.75, type: 'highshelf' },
    ],
    'low-cut-cleanup': [
      { id: 1, enabled: true, freq: 110, gainDb: -9.0, q: 0.9, type: 'lowcut' },
      { id: 2, enabled: true, freq: 240, gainDb: -3.2, q: 1.5, type: 'bell' },
      { id: 3, enabled: true, freq: 750, gainDb: 0, q: 1.2, type: 'bell' },
      { id: 4, enabled: true, freq: 2200, gainDb: 0.8, q: 1.2, type: 'bell' },
      { id: 5, enabled: true, freq: 5500, gainDb: 0.4, q: 1.2, type: 'bell' },
      { id: 6, enabled: true, freq: 14000, gainDb: 0, q: 0.85, type: 'highshelf' },
    ],
  };

  return {
    ...eq,
    preset,
    bands: (map[preset] ?? createFlatEqBands()).map((b) => ({ ...b })),
  };
}

export function createDefaultFx(overrides?: Partial<TrackFxConfig>): TrackFxConfig {
  return {
    reverbMix: 0,
    delayMix: 0,
    delayTime: 0.25,
    compAmount: 0,
    compThreshold: -18,
    compRatio: 3.5,
    chorusMix: 0,
    limiterEnabled: false,
    limiterCeiling: -1.0,
    noiseGateEnabled: false,
    noiseGateThreshold: -48,
    ...overrides,
  };
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function dbToLinear(db: number): number {
  if (db <= -60) return 0;
  return Math.pow(10, db / 20);
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const wholeSecs = Math.floor(rem);
  const ms = Math.floor((rem - wholeSecs) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(wholeSecs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatShortTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const wholeSecs = Math.floor(safe % 60);
  return `${mins}:${String(wholeSecs).padStart(2, '0')}`;
}

export function generateSeededPeaks(seed: number, count = 96, style: 'vocal' | 'steady' | 'drums' | 'bass' | 'pad' | 'keys' = 'steady'): number[] {
  const out: number[] = [];
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i += 1) {
    const t = i / count;
    let v = 0.35;
    if (style === 'vocal') {
      const phrase = Math.sin(t * Math.PI * 6) * 0.5 + 0.5;
      v = (0.14 + phrase * 0.65) * (0.45 + rand() * 0.55);
    } else if (style === 'drums') {
      const hit = i % 6 === 0 ? 0.95 : i % 3 === 0 ? 0.62 : 0.16;
      v = hit * (0.75 + rand() * 0.25);
    } else if (style === 'bass') {
      const groove = Math.sin(t * Math.PI * 10) * 0.35 + 0.55;
      v = groove * (0.5 + rand() * 0.45);
    } else if (style === 'pad') {
      const swell = Math.sin(t * Math.PI * 2) * 0.3 + 0.52;
      v = swell * (0.7 + rand() * 0.25);
    } else if (style === 'keys') {
      const arp = Math.abs(Math.sin(t * Math.PI * 14));
      v = (0.2 + arp * 0.65) * (0.65 + rand() * 0.35);
    } else {
      v = (0.25 + Math.abs(Math.sin(t * Math.PI * 8)) * 0.55) * (0.6 + rand() * 0.4);
    }
    out.push(Number(Math.max(0.08, Math.min(1, v)).toFixed(3)));
  }
  return out;
}

export function createDefaultAudioProjectState(): AudioStudioProjectState {
  const tracks: DawTrack[] = [
    {
      id: 'trk-vocal',
      name: 'Vocal Take 1',
      kind: 'vocal',
      color: '#7c6ff7',
      volumeDb: -2.4,
      pan: 0,
      muted: false,
      solo: false,
      armed: false,
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.2, delayMix: 0, compAmount: 0.35, chorusMix: 0 }),
      eq: createDefaultProEq('vocal-clarity'),
    },
    {
      id: 'trk-guitar',
      name: 'Guitar',
      kind: 'instrument',
      color: '#22d3ee',
      volumeDb: -4.1,
      pan: -0.18,
      muted: false,
      solo: false,
      armed: false,
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.16, delayMix: 0.14, compAmount: 0.2, chorusMix: 0.12 }),
      eq: createDefaultProEq('default'),
    },
    {
      id: 'trk-drums',
      name: 'Drums',
      kind: 'drums',
      color: '#a855f7',
      volumeDb: -6.0,
      pan: 0,
      muted: false,
      solo: false,
      armed: false,
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.08, delayMix: 0, compAmount: 0.45, chorusMix: 0 }),
      eq: createDefaultProEq('default'),
    },
    {
      id: 'trk-bass',
      name: 'Bass',
      kind: 'bass',
      color: '#3b82f6',
      volumeDb: -5.6,
      pan: 0,
      muted: false,
      solo: false,
      armed: false,
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0, delayMix: 0, compAmount: 0.4, chorusMix: 0 }),
      eq: createDefaultProEq('warm-bass'),
    },
    {
      id: 'trk-synth',
      name: 'Synth',
      kind: 'synth',
      color: '#eab308',
      volumeDb: -4.8,
      pan: 0.22,
      muted: false,
      solo: false,
      armed: false,
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.28, delayMix: 0.2, compAmount: 0.15, chorusMix: 0.25 }),
      eq: createDefaultProEq('bright-air'),
    },
    {
      id: 'trk-keys',
      name: 'Keys',
      kind: 'keys',
      color: '#10b981',
      volumeDb: -3.2,
      pan: -0.1,
      muted: false,
      solo: false,
      armed: false,
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.22, delayMix: 0.08, compAmount: 0.2, chorusMix: 0.15 }),
      eq: createDefaultProEq('default'),
    },
  ];

  const clips: AudioClip[] = [
    {
      id: 'clip-vocal-1',
      trackId: 'trk-vocal',
      name: 'Vocal_Take1.wav',
      assetId: 'proc-melody-pluck',
      startSec: 0,
      durationSec: 28,
      trimOffsetSec: 0,
      sourceDurationSec: 28,
      gainDb: 0,
      color: '#7c6ff7',
      peaks: generateSeededPeaks(101, 96, 'vocal'),
    },
    {
      id: 'clip-vocal-2',
      trackId: 'trk-vocal',
      name: 'Vocal_Take2.wav',
      assetId: 'proc-melody-pluck',
      startSec: 30,
      durationSec: 26,
      trimOffsetSec: 0,
      sourceDurationSec: 26,
      gainDb: 0,
      color: '#7c6ff7',
      peaks: generateSeededPeaks(202, 88, 'vocal'),
    },
    {
      id: 'clip-guitar-1',
      trackId: 'trk-guitar',
      name: 'Guitar_1.wav',
      assetId: 'proc-chord-rhodes',
      startSec: 0,
      durationSec: 52,
      trimOffsetSec: 0,
      sourceDurationSec: 52,
      gainDb: 0,
      color: '#22d3ee',
      peaks: generateSeededPeaks(303, 120, 'steady'),
    },
    {
      id: 'clip-drums-1',
      trackId: 'trk-drums',
      name: 'Drum_1.wav',
      assetId: 'proc-drum-boombap',
      startSec: 6,
      durationSec: 48,
      trimOffsetSec: 0,
      sourceDurationSec: 48,
      gainDb: 0,
      color: '#a855f7',
      peaks: generateSeededPeaks(404, 120, 'drums'),
    },
    {
      id: 'clip-bass-1',
      trackId: 'trk-bass',
      name: 'Bass_1.wav',
      assetId: 'proc-bass-sub',
      startSec: 12,
      durationSec: 42,
      trimOffsetSec: 0,
      sourceDurationSec: 42,
      gainDb: 0,
      color: '#3b82f6',
      peaks: generateSeededPeaks(505, 110, 'bass'),
    },
    {
      id: 'clip-synth-1',
      trackId: 'trk-synth',
      name: 'Synth_1.wav',
      assetId: 'proc-chord-pad',
      startSec: 0,
      durationSec: 54,
      trimOffsetSec: 0,
      sourceDurationSec: 54,
      gainDb: 0,
      color: '#eab308',
      peaks: generateSeededPeaks(606, 120, 'pad'),
    },
    {
      id: 'clip-keys-1',
      trackId: 'trk-keys',
      name: 'Keys_1.wav',
      assetId: 'proc-chord-rhodes',
      startSec: 0,
      durationSec: 54,
      trimOffsetSec: 0,
      sourceDurationSec: 54,
      gainDb: 0,
      color: '#10b981',
      peaks: generateSeededPeaks(707, 120, 'keys'),
    },
  ];

  return {
    schemaVersion: 3,
    bpm: 120,
    musicalKey: 'B Minor',
    zoomPxPerSec: 18,
    snapEnabled: true,
    loopEnabled: false,
    loopStartSec: 0,
    loopEndSec: 56,
    metronomeEnabled: false,
    masterVolumeDb: -6.0,
    masterEq: createDefaultProEq('default'),
    tracks,
    clips,
    library: [],
  };
}

export function normalizeAudioProjectState(raw: unknown): AudioStudioProjectState {
  const fallback = createDefaultAudioProjectState();
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Partial<AudioStudioProjectState>;
  if (r.schemaVersion !== 3 || !Array.isArray(r.tracks) || r.tracks.length === 0) {
    return fallback;
  }

  const tracks: DawTrack[] = r.tracks.map((t, idx) => {
    const kind: TrackKind =
      t.kind && t.kind in TRACK_KIND_META ? t.kind : 'audio';
    const meta = TRACK_KIND_META[kind];
    const eq: ProEqConfig =
      t.eq && Array.isArray(t.eq.bands) && t.eq.bands.length === 6
        ? {
            ...createDefaultProEq('default'),
            ...t.eq,
            bands: t.eq.bands.map((b, bi) => ({
              id: bi + 1,
              enabled: b.enabled ?? true,
              freq: Math.max(20, Math.min(20000, Number(b.freq) || 1000)),
              gainDb: Math.max(-12, Math.min(12, Number(b.gainDb) || 0)),
              q: Math.max(0.2, Math.min(12, Number(b.q) || 1.2)),
              type: b.type ?? 'bell',
            })),
          }
        : createDefaultProEq('default');
    return {
      id: t.id || `trk-${idx + 1}`,
      name: t.name || meta.defaultName,
      kind,
      color: t.color || meta.color,
      volumeDb: typeof t.volumeDb === 'number' ? t.volumeDb : -3,
      pan: typeof t.pan === 'number' ? Math.max(-1, Math.min(1, t.pan)) : 0,
      muted: Boolean(t.muted),
      solo: Boolean(t.solo),
      armed: Boolean(t.armed),
      sampleRate: typeof t.sampleRate === 'number' ? t.sampleRate : 48000,
      bitDepth: typeof t.bitDepth === 'string' ? t.bitDepth : '32-bit float',
      fx: createDefaultFx(t.fx),
      eq,
    };
  });

  const clips: AudioClip[] = Array.isArray(r.clips)
    ? r.clips.map((c, idx) => ({
        id: c.id || `clip-${idx + 1}`,
        trackId: c.trackId || tracks[0].id,
        name: c.name || `Clip_${idx + 1}.wav`,
        assetId: c.assetId || 'proc-chord-rhodes',
        startSec: Math.max(0, Number(c.startSec) || 0),
        durationSec: Math.max(0.5, Number(c.durationSec) || 8),
        trimOffsetSec: Math.max(0, Number(c.trimOffsetSec) || 0),
        sourceDurationSec: Math.max(0.5, Number(c.sourceDurationSec) || Number(c.durationSec) || 8),
        gainDb: typeof c.gainDb === 'number' ? c.gainDb : 0,
        color: c.color || '#22d3ee',
        peaks: Array.isArray(c.peaks) && c.peaks.length >= 8 ? c.peaks : generateSeededPeaks(idx + 17, 64),
      }))
    : fallback.clips;

  const masterEq: ProEqConfig =
    r.masterEq && Array.isArray(r.masterEq.bands) && r.masterEq.bands.length === 6
      ? { ...createDefaultProEq('default'), ...r.masterEq }
      : createDefaultProEq('default');

  return {
    schemaVersion: 3,
    bpm: typeof r.bpm === 'number' ? Math.max(40, Math.min(240, r.bpm)) : fallback.bpm,
    musicalKey:
      r.musicalKey && MUSICAL_KEYS.includes(r.musicalKey)
        ? r.musicalKey
        : fallback.musicalKey,
    zoomPxPerSec:
      typeof r.zoomPxPerSec === 'number'
        ? Math.max(10, Math.min(120, r.zoomPxPerSec))
        : fallback.zoomPxPerSec,
    snapEnabled: r.snapEnabled ?? true,
    loopEnabled: Boolean(r.loopEnabled),
    loopStartSec: Math.max(0, Number(r.loopStartSec) || 0),
    loopEndSec: Math.max(4, Number(r.loopEndSec) || 56),
    metronomeEnabled: Boolean(r.metronomeEnabled),
    masterVolumeDb:
      typeof r.masterVolumeDb === 'number'
        ? Math.max(-60, Math.min(6, r.masterVolumeDb))
        : -6.0,
    masterEq,
    tracks,
    clips,
    library: Array.isArray(r.library) ? r.library : [],
  };
}
