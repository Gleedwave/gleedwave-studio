export type WorkspaceView = 'create' | 'timeline' | 'lyrics';
export type LeftRailTab = 'library' | 'ai' | 'tracks';
export type BottomDockTab = 'synth' | 'drums' | 'mic';

export type MusicalKey =
  | 'C Major'
  | 'A Minor'
  | 'G Major'
  | 'E Minor'
  | 'D Major'
  | 'B Minor'
  | 'F Major'
  | 'D Minor'
  | 'Bb Major'
  | 'Eb Major'
  | 'Ab Major'
  | 'F# Minor';

export const MUSICAL_KEYS: MusicalKey[] = [
  'C Major',
  'A Minor',
  'G Major',
  'E Minor',
  'D Major',
  'B Minor',
  'F Major',
  'D Minor',
  'Bb Major',
  'Eb Major',
  'Ab Major',
  'F# Minor',
];

export type TimeSignature = '4/4' | '3/4' | '6/8';
export const TIME_SIGNATURES: TimeSignature[] = ['4/4', '3/4', '6/8'];

export type SectionType =
  | 'intro'
  | 'verse'
  | 'pre-chorus'
  | 'chorus'
  | 'bridge'
  | 'outro';

export interface SectionBlock {
  id: string;
  type: SectionType;
  label: string;
  startSec: number;
  endSec: number;
  color: string;
}

export const SECTION_COLORS: Record<SectionType, string> = {
  intro: '#0ea5e9',
  verse: '#6366f1',
  'pre-chorus': '#f59e0b',
  chorus: '#ec4899',
  bridge: '#14b8a6',
  outro: '#8b5cf6',
};

export const SECTION_TAGS: { type: SectionType; tag: string; label: string }[] = [
  { type: 'intro', tag: '[Intro]', label: 'Intro' },
  { type: 'verse', tag: '[Verse]', label: 'Verse' },
  { type: 'pre-chorus', tag: '[Pre-Chorus]', label: 'Pre-Chorus' },
  { type: 'chorus', tag: '[Chorus]', label: 'Chorus' },
  { type: 'bridge', tag: '[Bridge]', label: 'Bridge' },
  { type: 'outro', tag: '[Outro]', label: 'Outro' },
];

export type TrackKind = 'audio' | 'instrument' | 'drums' | 'vocal';

export type SynthPresetId =
  | 'electric-piano'
  | 'warm-pad'
  | 'pluck'
  | 'bass'
  | 'saw-lead';

export const SYNTH_PRESETS: { id: SynthPresetId; label: string; desc: string }[] = [
  { id: 'electric-piano', label: 'Electric Piano', desc: 'Warm Rhodes bell tine' },
  { id: 'warm-pad', label: 'Warm Pad', desc: 'Lush stereo analog swell' },
  { id: 'pluck', label: 'Pluck', desc: 'Crisp resonant synth pluck' },
  { id: 'bass', label: 'Bass', desc: 'Deep sub + punchy saw' },
  { id: 'saw-lead', label: 'Saw Lead', desc: 'Bright detuned supersaw' },
];

export type DrumLaneId = 'kick' | 'snare' | 'clap' | 'hihat' | 'openhat' | 'perc';

export const DRUM_LANES: { id: DrumLaneId; label: string; short: string; color: string }[] = [
  { id: 'kick', label: 'Kick', short: 'KK', color: '#ef4444' },
  { id: 'snare', label: 'Snare', short: 'SN', color: '#f59e0b' },
  { id: 'clap', label: 'Clap', short: 'CP', color: '#ec4899' },
  { id: 'hihat', label: 'Hi-Hat', short: 'HH', color: '#06b6d4' },
  { id: 'openhat', label: 'Open Hat', short: 'OH', color: '#3b82f6' },
  { id: 'perc', label: 'Perc', short: 'PC', color: '#8b5cf6' },
];

export interface DrumPattern {
  enabled: boolean;
  swing: number; // 0..0.5
  steps: Record<DrumLaneId, number[]>; // 16 steps of velocity 0..1
}

export type FxPresetId =
  | 'flat'
  | 'clean-vocal'
  | 'radio'
  | 'warm-lofi'
  | 'wide-master'
  | 'punchy-drums';

export interface TrackFxConfig {
  preset: FxPresetId;
  eqLowDb: number; // -12..+12
  eqMidDb: number; // -12..+12
  eqHighDb: number; // -12..+12
  compEnabled: boolean;
  compThreshold: number; // -40..0 dB
  compRatio: number; // 1..12
  reverbMix: number; // 0..1
  delayMix: number; // 0..1
  delayTime: number; // 0.06..0.75 s
  saturation: number; // 0..1
  chorusMix: number; // 0..1
}

export const FX_PRESET_MAP: Record<FxPresetId, { label: string; config: TrackFxConfig }> = {
  flat: {
    label: 'Bypass',
    config: {
      preset: 'flat',
      eqLowDb: 0,
      eqMidDb: 0,
      eqHighDb: 0,
      compEnabled: false,
      compThreshold: -18,
      compRatio: 3,
      reverbMix: 0,
      delayMix: 0,
      delayTime: 0.25,
      saturation: 0,
      chorusMix: 0,
    },
  },
  'clean-vocal': {
    label: 'Clean Vocal',
    config: {
      preset: 'clean-vocal',
      eqLowDb: -3,
      eqMidDb: 2.5,
      eqHighDb: 3.5,
      compEnabled: true,
      compThreshold: -22,
      compRatio: 4,
      reverbMix: 0.18,
      delayMix: 0.08,
      delayTime: 0.24,
      saturation: 0.08,
      chorusMix: 0.06,
    },
  },
  radio: {
    label: 'Radio',
    config: {
      preset: 'radio',
      eqLowDb: -8,
      eqMidDb: 6,
      eqHighDb: -5,
      compEnabled: true,
      compThreshold: -28,
      compRatio: 8,
      reverbMix: 0.05,
      delayMix: 0.04,
      delayTime: 0.16,
      saturation: 0.45,
      chorusMix: 0,
    },
  },
  'warm-lofi': {
    label: 'Warm Lo-Fi',
    config: {
      preset: 'warm-lofi',
      eqLowDb: 3.5,
      eqMidDb: -1.5,
      eqHighDb: -5.5,
      compEnabled: true,
      compThreshold: -20,
      compRatio: 3.5,
      reverbMix: 0.34,
      delayMix: 0.16,
      delayTime: 0.375,
      saturation: 0.38,
      chorusMix: 0.28,
    },
  },
  'wide-master': {
    label: 'Wide Master',
    config: {
      preset: 'wide-master',
      eqLowDb: 1.5,
      eqMidDb: 0.5,
      eqHighDb: 2.2,
      compEnabled: true,
      compThreshold: -16,
      compRatio: 2.5,
      reverbMix: 0.12,
      delayMix: 0.05,
      delayTime: 0.25,
      saturation: 0.12,
      chorusMix: 0.35,
    },
  },
  'punchy-drums': {
    label: 'Punchy Drums',
    config: {
      preset: 'punchy-drums',
      eqLowDb: 4.5,
      eqMidDb: -2,
      eqHighDb: 3,
      compEnabled: true,
      compThreshold: -24,
      compRatio: 6,
      reverbMix: 0.08,
      delayMix: 0,
      delayTime: 0.2,
      saturation: 0.28,
      chorusMix: 0,
    },
  },
};

export interface MidiNote {
  id: string;
  pitch: number; // MIDI note number (e.g. 60 = C4)
  startBeat: number;
  durationBeats: number;
  velocity: number; // 0..1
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
  fadeInSec: number;
  fadeOutSec: number;
  gainDb: number; // -24..+12
  pitchSemitones: number; // -12..+12
  playbackRate: number; // 0.5..2.0
  reversed: boolean;
  color: string;
  peaks: number[];
  midiNotes?: MidiNote[];
}

export interface DawTrack {
  id: string;
  name: string;
  kind: TrackKind;
  color: string;
  volumeDb: number; // -36..+6
  pan: number; // -1..+1
  muted: boolean;
  solo: boolean;
  recordArmed: boolean;
  locked: boolean;
  synthPreset?: SynthPresetId;
  fx: TrackFxConfig;
}

export interface LyricLine {
  id: string;
  text: string;
  sectionTag?: string;
  startSec: number | null;
  endSec: number | null;
}

export interface LibraryTrackItem {
  id: string;
  assetId: string;
  name: string;
  category: string;
  source: 'upload' | 'recorded' | 'procedural' | 'drive' | 'ai';
  durationSec: number;
  bpm: number;
  musicalKey?: MusicalKey;
  starred: boolean;
  peaks: number[];
  createdAt: number;
  mime?: string;
}

export interface StyleConsistencyPreset {
  id: string;
  label: string;
  tags: string;
  vocalStyle: string;
}

export const DEFAULT_STYLE_PRESETS: StyleConsistencyPreset[] = [
  {
    id: 'indie-pop',
    label: 'Warm Indie Pop',
    tags: 'dreamy guitars, analog synth, intimate vocals, crisp snare',
    vocalStyle: 'Airy Indie Lead',
  },
  {
    id: 'lofi-tape',
    label: 'Lo-Fi Dusty Tape',
    tags: 'rhodes chords, vinyl warmth, boom bap drums, chill 85-120bpm',
    vocalStyle: 'Soft Whisper Hook',
  },
  {
    id: 'synthwave',
    label: 'Synthwave Neon',
    tags: 'arpeggiated Juno bass, gated reverb snare, retro pads',
    vocalStyle: 'Vocoder + Falsetto',
  },
  {
    id: 'cinematic',
    label: 'Cinematic Pulse',
    tags: 'wide strings, braaam sub, pulsing ostinato, trailer dynamics',
    vocalStyle: 'Ethereal Choir',
  },
  {
    id: 'modern-trap',
    label: 'Modern 808 Trap',
    tags: 'sliding 808 sub, crisp hi-hat rolls, dark bell melody',
    vocalStyle: 'Melodic Rap Flow',
  },
  {
    id: 'acoustic-folk',
    label: 'Acoustic Folk',
    tags: 'fingerpicked guitar, warm room mic, subtle brush drums',
    vocalStyle: 'Close Studio Vocal',
  },
];

export interface AudioStudioProjectState {
  schemaVersion: number;
  bpm: number;
  musicalKey: MusicalKey;
  timeSignature: TimeSignature;
  masterVolumeDb: number;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  metronomeEnabled: boolean;
  snapEnabled: boolean;
  activeView: WorkspaceView;
  tracks: DawTrack[];
  clips: AudioClip[];
  sections: SectionBlock[];
  drumPattern: DrumPattern;
  lyrics: LyricLine[];
  libraryItems: LibraryTrackItem[];
  customStylePresets: StyleConsistencyPreset[];
}

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function dbToLinear(db: number): number {
  if (db <= -60) return 0;
  return Math.pow(10, db / 20);
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const cs = Math.floor((seconds % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function createDefaultDrumPattern(): DrumPattern {
  return {
    enabled: false,
    swing: 0.08,
    steps: {
      kick: [1, 0, 0, 0, 0, 0, 0.85, 0, 1, 0, 0, 0, 0, 0, 0.7, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: [0, 0, 0, 0, 0.85, 0, 0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0.45],
      hihat: [0.8, 0, 0.65, 0, 0.8, 0, 0.65, 0.4, 0.8, 0, 0.65, 0, 0.8, 0, 0.6, 0.5],
      openhat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.75, 0],
      perc: [0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 0.4, 0, 0],
    },
  };
}

export function createDefaultLyrics(): LyricLine[] {
  return [
    { id: 'lyr-1', text: '[Intro]', sectionTag: '[Intro]', startSec: 0, endSec: 2 },
    { id: 'lyr-2', text: 'Midnight glow across the studio glass', startSec: 2, endSec: 5.5 },
    { id: 'lyr-3', text: 'Chasing waveforms while the city sleeps', startSec: 5.5, endSec: 9 },
    { id: 'lyr-4', text: '[Chorus]', sectionTag: '[Chorus]', startSec: 9, endSec: 10 },
    { id: 'lyr-5', text: 'Turn the tempo up and let the rhythm breathe', startSec: 10, endSec: 13.5 },
    { id: 'lyr-6', text: 'Every frequency is shining back at me', startSec: 13.5, endSec: 16 },
  ];
}

export function createDefaultSections(): SectionBlock[] {
  return [
    { id: 'sec-intro', type: 'intro', label: 'Intro', startSec: 0, endSec: 4, color: SECTION_COLORS.intro },
    { id: 'sec-verse', type: 'verse', label: 'Verse 1', startSec: 4, endSec: 10, color: SECTION_COLORS.verse },
    { id: 'sec-chorus', type: 'chorus', label: 'Chorus', startSec: 10, endSec: 16, color: SECTION_COLORS.chorus },
    { id: 'sec-outro', type: 'outro', label: 'Outro', startSec: 16, endSec: 20, color: SECTION_COLORS.outro },
  ];
}

export function createDefaultAudioProjectState(): AudioStudioProjectState {
  return {
    schemaVersion: 2,
    bpm: 120,
    musicalKey: 'C Major',
    timeSignature: '4/4',
    masterVolumeDb: 0,
    loopEnabled: false,
    loopStartSec: 0,
    loopEndSec: 16,
    metronomeEnabled: false,
    snapEnabled: true,
    activeView: 'timeline',
    tracks: [
      {
        id: 'trk-drums',
        name: 'Drum Kit',
        kind: 'drums',
        color: '#ef4444',
        volumeDb: -1.5,
        pan: 0,
        muted: false,
        solo: false,
        recordArmed: false,
        locked: false,
        fx: { ...FX_PRESET_MAP['punchy-drums'].config },
      },
      {
        id: 'trk-chords',
        name: 'Warm Rhodes',
        kind: 'instrument',
        color: '#3b82f6',
        volumeDb: -2.0,
        pan: -0.1,
        muted: false,
        solo: false,
        recordArmed: false,
        locked: false,
        synthPreset: 'electric-piano',
        fx: { ...FX_PRESET_MAP['warm-lofi'].config },
      },
      {
        id: 'trk-lead',
        name: 'Lead / Vocal',
        kind: 'vocal',
        color: '#14b8a6',
        volumeDb: 0,
        pan: 0.08,
        muted: false,
        solo: false,
        recordArmed: true,
        locked: false,
        synthPreset: 'pluck',
        fx: { ...FX_PRESET_MAP['clean-vocal'].config },
      },
    ],
    clips: [
      {
        id: 'clip-starter-drums',
        trackId: 'trk-drums',
        name: 'Boom Bap Groove 120',
        assetId: 'proc-drum-boombap',
        startSec: 0,
        durationSec: 8,
        trimOffsetSec: 0,
        sourceDurationSec: 8,
        fadeInSec: 0.02,
        fadeOutSec: 0.1,
        gainDb: 0,
        pitchSemitones: 0,
        playbackRate: 1,
        reversed: false,
        color: '#ef4444',
        peaks: [0.92, 0.35, 0.55, 0.25, 0.88, 0.4, 0.65, 0.3, 0.94, 0.3, 0.58, 0.28, 0.9, 0.38, 0.72, 0.32, 0.92, 0.35, 0.55, 0.25, 0.88, 0.4, 0.65, 0.3, 0.94, 0.3, 0.58, 0.28, 0.9, 0.38, 0.72, 0.32],
      },
      {
        id: 'clip-starter-drums-2',
        trackId: 'trk-drums',
        name: 'Boom Bap Groove 120',
        assetId: 'proc-drum-boombap',
        startSec: 8,
        durationSec: 8,
        trimOffsetSec: 0,
        sourceDurationSec: 8,
        fadeInSec: 0.02,
        fadeOutSec: 0.2,
        gainDb: 0,
        pitchSemitones: 0,
        playbackRate: 1,
        reversed: false,
        color: '#ef4444',
        peaks: [0.92, 0.35, 0.55, 0.25, 0.88, 0.4, 0.65, 0.3, 0.94, 0.3, 0.58, 0.28, 0.9, 0.38, 0.72, 0.32, 0.92, 0.35, 0.55, 0.25, 0.88, 0.4, 0.65, 0.3, 0.94, 0.3, 0.58, 0.28, 0.9, 0.38, 0.72, 0.32],
      },
      {
        id: 'clip-starter-chords',
        trackId: 'trk-chords',
        name: 'Neo-Soul Rhodes Cmaj9',
        assetId: 'proc-chord-rhodes',
        startSec: 0,
        durationSec: 16,
        trimOffsetSec: 0,
        sourceDurationSec: 16,
        fadeInSec: 0.25,
        fadeOutSec: 0.6,
        gainDb: 0,
        pitchSemitones: 0,
        playbackRate: 1,
        reversed: false,
        color: '#3b82f6',
        peaks: [0.6, 0.72, 0.65, 0.52, 0.48, 0.68, 0.74, 0.58, 0.64, 0.76, 0.62, 0.54, 0.7, 0.78, 0.66, 0.42, 0.6, 0.72, 0.65, 0.52, 0.48, 0.68, 0.74, 0.58, 0.64, 0.76, 0.62, 0.54, 0.7, 0.78, 0.66, 0.42],
      },
      {
        id: 'clip-starter-pluck',
        trackId: 'trk-lead',
        name: 'Shimmer Pluck Hook',
        assetId: 'proc-melody-pluck',
        startSec: 4,
        durationSec: 12,
        trimOffsetSec: 0,
        sourceDurationSec: 12,
        fadeInSec: 0.08,
        fadeOutSec: 0.4,
        gainDb: -1,
        pitchSemitones: 0,
        playbackRate: 1,
        reversed: false,
        color: '#14b8a6',
        peaks: [0.45, 0.78, 0.32, 0.66, 0.84, 0.4, 0.55, 0.72, 0.35, 0.88, 0.48, 0.62, 0.45, 0.78, 0.32, 0.66, 0.84, 0.4, 0.55, 0.72, 0.35, 0.88, 0.48, 0.62],
      },
    ],
    sections: createDefaultSections(),
    drumPattern: createDefaultDrumPattern(),
    lyrics: createDefaultLyrics(),
    libraryItems: [],
    customStylePresets: [],
  };
}

export function normalizeAudioProjectState(raw: unknown): AudioStudioProjectState {
  const def = createDefaultAudioProjectState();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  // Gracefully migrate legacy AudioPage state (schemaVersion absent) into v2 DAW state
  if (typeof r.schemaVersion !== 'number' || r.schemaVersion < 2 || !Array.isArray(r.tracks)) {
    return def;
  }

  const bpm =
    typeof r.bpm === 'number' && Number.isFinite(r.bpm)
      ? Math.max(40, Math.min(240, Math.round(r.bpm)))
      : def.bpm;

  const musicalKey = MUSICAL_KEYS.includes(r.musicalKey as MusicalKey)
    ? (r.musicalKey as MusicalKey)
    : def.musicalKey;

  const timeSignature = TIME_SIGNATURES.includes(r.timeSignature as TimeSignature)
    ? (r.timeSignature as TimeSignature)
    : def.timeSignature;

  const activeView: WorkspaceView =
    r.activeView === 'create' || r.activeView === 'timeline' || r.activeView === 'lyrics'
      ? r.activeView
      : 'timeline';

  const tracks = Array.isArray(r.tracks) && r.tracks.length > 0
    ? (r.tracks as DawTrack[]).map((t) => ({
        ...t,
        fx: {
          ...FX_PRESET_MAP.flat.config,
          ...(t.fx ?? {}),
        },
      }))
    : def.tracks;

  const clips = Array.isArray(r.clips) ? (r.clips as AudioClip[]) : def.clips;
  const sections =
    Array.isArray(r.sections) && r.sections.length > 0
      ? (r.sections as SectionBlock[])
      : def.sections;
  const lyrics = Array.isArray(r.lyrics) ? (r.lyrics as LyricLine[]) : def.lyrics;
  const libraryItems = Array.isArray(r.libraryItems)
    ? (r.libraryItems as LibraryTrackItem[])
    : [];
  const customStylePresets = Array.isArray(r.customStylePresets)
    ? (r.customStylePresets as StyleConsistencyPreset[])
    : [];

  const drumRaw = r.drumPattern as Partial<DrumPattern> | undefined;
  const defaultDrums = createDefaultDrumPattern();
  const drumPattern: DrumPattern = {
    enabled: typeof drumRaw?.enabled === 'boolean' ? drumRaw.enabled : defaultDrums.enabled,
    swing:
      typeof drumRaw?.swing === 'number' && Number.isFinite(drumRaw.swing)
        ? Math.max(0, Math.min(0.5, drumRaw.swing))
        : defaultDrums.swing,
    steps: {
      kick: Array.isArray(drumRaw?.steps?.kick) ? drumRaw.steps.kick : defaultDrums.steps.kick,
      snare: Array.isArray(drumRaw?.steps?.snare) ? drumRaw.steps.snare : defaultDrums.steps.snare,
      clap: Array.isArray(drumRaw?.steps?.clap) ? drumRaw.steps.clap : defaultDrums.steps.clap,
      hihat: Array.isArray(drumRaw?.steps?.hihat) ? drumRaw.steps.hihat : defaultDrums.steps.hihat,
      openhat: Array.isArray(drumRaw?.steps?.openhat) ? drumRaw.steps.openhat : defaultDrums.steps.openhat,
      perc: Array.isArray(drumRaw?.steps?.perc) ? drumRaw.steps.perc : defaultDrums.steps.perc,
    },
  };

  return {
    schemaVersion: 2,
    bpm,
    musicalKey,
    timeSignature,
    masterVolumeDb:
      typeof r.masterVolumeDb === 'number' && Number.isFinite(r.masterVolumeDb)
        ? Math.max(-36, Math.min(6, r.masterVolumeDb))
        : def.masterVolumeDb,
    loopEnabled: typeof r.loopEnabled === 'boolean' ? r.loopEnabled : false,
    loopStartSec:
      typeof r.loopStartSec === 'number' && Number.isFinite(r.loopStartSec)
        ? Math.max(0, r.loopStartSec)
        : def.loopStartSec,
    loopEndSec:
      typeof r.loopEndSec === 'number' && Number.isFinite(r.loopEndSec)
        ? Math.max(1, r.loopEndSec)
        : def.loopEndSec,
    metronomeEnabled: typeof r.metronomeEnabled === 'boolean' ? r.metronomeEnabled : false,
    snapEnabled: typeof r.snapEnabled === 'boolean' ? r.snapEnabled : true,
    activeView,
    tracks,
    clips,
    sections,
    drumPattern,
    lyrics,
    libraryItems,
    customStylePresets,
  };
}
