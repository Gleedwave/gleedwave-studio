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

export type FxInsertId =
  | 'noiseGate'
  | 'deEsser'
  | 'compressor'
  | 'saturation'
  | 'stereoWidener'
  | 'convolutionReverb'
  | 'delay'
  | 'chorus'
  | 'limiter';

export const DEFAULT_FX_INSERT_ORDER: FxInsertId[] = [
  'noiseGate',
  'deEsser',
  'compressor',
  'saturation',
  'stereoWidener',
  'convolutionReverb',
  'delay',
  'chorus',
  'limiter',
];

export type ReverbIrPresetId = 'studio-hall' | 'warm-plate' | 'tight-room' | 'custom';

export interface TrackFxConfig {
  insertOrder: FxInsertId[];
  reverbMix: number; // 0..1
  reverbIr: ReverbIrPresetId;
  customIrId: string | null;
  delayMix: number; // 0..1
  delayTime: number; // 0.05..0.85 s
  compAmount: number; // 0..1
  compThreshold: number; // -48..0 dB
  compRatio: number; // 1..20
  compAttack: number; // 0.001..0.2 s
  compRelease: number; // 0.02..1.0 s
  sidechainSourceTrackId: string | null;
  chorusMix: number; // 0..1
  deEsserEnabled: boolean;
  deEsserFreq: number; // 4000..10000 Hz
  deEsserAmount: number; // 0..1
  saturationEnabled: boolean;
  saturationDrive: number; // 0..1
  stereoWidth: number; // 0..200 %
  limiterEnabled: boolean;
  limiterCeiling: number; // -12..0 dB
  noiseGateEnabled: boolean;
  noiseGateThreshold: number; // -80..-10 dB
  customWorkletName: string | null;
  enhanceVoiceEnabled: boolean;
  enhanceVoiceStrength: number; // 0..1
  enhanceVoiceBypass: boolean;
}

export interface SpectralHealRegion {
  id: string;
  startSec: number;
  endSec: number;
  minHz: number;
  maxHz: number;
  attenuationDb: number; // -60..-3 dB
}

export type FadeCurveType = 'linear' | 'equal-power';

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
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: FadeCurveType;
  warpEnabled: boolean;
  sourceBpm?: number;
  stretchRatio: number; // 0.5..2.0
  pitchSemitones: number; // -12..+12
  autoTuneEnabled: boolean;
  autoTuneStrength: number; // 0..1
}

export interface TrackTake {
  id: string;
  name: string;
  assetId: string;
  startSec: number;
  durationSec: number;
  peaks: number[];
  color: string;
}

export interface CompSection {
  id: string;
  takeId: string;
  startSec: number;
  endSec: number;
}

export type AutomationParam =
  | 'volume'
  | 'pan'
  | 'mute'
  | 'eq1Gain'
  | 'eq1Freq'
  | 'eq4Gain'
  | 'eq4Freq';

export interface AutomationPoint {
  id: string;
  timeSec: number;
  value: number;
  curve: 'linear' | 'bezier';
}

export const AUTOMATION_PARAM_META: Record<
  AutomationParam,
  { label: string; min: number; max: number; defaultValue: number; unit: string; color: string }
> = {
  volume: { label: 'Volume', min: -48, max: 6, defaultValue: -3, unit: 'dB', color: '#22d3ee' },
  pan: { label: 'Pan', min: -1, max: 1, defaultValue: 0, unit: '', color: '#a855f7' },
  mute: { label: 'Mute', min: 0, max: 1, defaultValue: 0, unit: '', color: '#ef4444' },
  eq1Gain: { label: 'EQ Band 1 Gain', min: -12, max: 12, defaultValue: 0, unit: 'dB', color: '#10b981' },
  eq1Freq: { label: 'EQ Band 1 Freq', min: 20, max: 400, defaultValue: 72, unit: 'Hz', color: '#14b8a6' },
  eq4Gain: { label: 'EQ Band 4 Gain', min: -12, max: 12, defaultValue: 0, unit: 'dB', color: '#f59e0b' },
  eq4Freq: { label: 'EQ Band 4 Freq', min: 500, max: 8000, defaultValue: 1850, unit: 'Hz', color: '#eab308' },
};

export type EditMode = 'shuffle' | 'spot' | 'slip' | 'grid';
export type GridResolution = '1/4' | '1/8' | '1/16' | '1/32';
export type SpatialMode = 'bed' | 'object';
export type TrackAutomationMode = 'read' | 'write' | 'touch' | 'latch' | 'off';
export type MixerInsertPluginId =
  | 'eq'
  | 'compressor'
  | 'rnnoise'
  | 'saturation'
  | 'chorus'
  | 'convolutionReverb'
  | 'delay'
  | 'limiter'
  | 'deEsser'
  | 'noiseGate';

export interface SpatialPosition {
  x: number; // -1 (left) .. +1 (right)
  y: number; // -1 (rear) .. +1 (front)
  z: number; // 0 (ear level) .. +1 (overhead)
}

export interface TimelineMarker {
  id: string;
  number: number;
  name: string;
  timeSec: number;
  color: string;
}

export interface MidiNote {
  id: string;
  trackId: string;
  pitch: number; // MIDI note 48 (C3) .. 72 (C5)
  startBeat: number;
  durationBeats: number;
  velocity: number; // 1..127
}

export interface AudioBus {
  id: string;
  name: string;
  kind: 'reverb' | 'delay' | 'submix';
  color: string;
  volumeDb: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  reverbIr: ReverbIrPresetId;
  delayTime: number;
  delayFeedback: number;
  compAmount: number;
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
  pfl?: boolean;
  phaseInvert?: boolean;
  hiddenInMixer?: boolean;
  armed: boolean;
  inputMonitor: boolean;
  inputSource: string;
  inputSourceB?: string;
  automationMode: TrackAutomationMode;
  spatialMode: SpatialMode;
  spatialPos: SpatialPosition;
  insertSlots: (MixerInsertPluginId | null)[];
  insertBypassed?: boolean[];
  sendSlots: (string | null)[];
  sampleRate: number;
  bitDepth: string;
  fx: TrackFxConfig;
  eq: ProEqConfig;
  sends: Record<string, number>; // busId -> 0..1
  outputBusId: string; // 'master' | busId
  outputBusIdB?: string; // 'master' | busId | 'off'
  takes: TrackTake[];
  compSections: CompSection[];
  takesExpanded: boolean;
  automationVisible: boolean;
  activeAutomationParam: AutomationParam;
  automation: Partial<Record<AutomationParam, AutomationPoint[]>>;
  spectrumVisible: boolean;
  spectralRegions: SpectralHealRegion[];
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
  schemaVersion: 4;
  bpm: number;
  meter: string;
  editMode: EditMode;
  gridResolution: GridResolution;
  musicalKey: MusicalKey;
  zoomPxPerSec: number; // 10..120
  snapEnabled: boolean;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  punchInEnabled: boolean;
  punchInSec: number;
  punchOutSec: number;
  metronomeEnabled: boolean;
  masterVolumeDb: number;
  masterEq: ProEqConfig;
  markers: TimelineMarker[];
  midiNotes: MidiNote[];
  buses: AudioBus[];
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

export const MIXER_INSERT_META: Record<
  MixerInsertPluginId,
  { shortLabel: string; fullName: string }
> = {
  eq: { shortLabel: 'EQ', fullName: 'Pro EQ (6-Band)' },
  compressor: { shortLabel: 'Compressor', fullName: 'Dynamics Compressor' },
  rnnoise: { shortLabel: 'RNNoise', fullName: 'RNNoise Voice Enhance' },
  saturation: { shortLabel: 'Saturation', fullName: 'Tube Saturator' },
  chorus: { shortLabel: 'Chorus', fullName: 'Stereo Chorus' },
  convolutionReverb: { shortLabel: 'Reverb', fullName: 'Convolution Reverb' },
  delay: { shortLabel: 'Delay', fullName: 'Stereo Delay' },
  limiter: { shortLabel: 'Limiter', fullName: 'Brickwall Limiter' },
  deEsser: { shortLabel: 'De-Esser', fullName: 'Vocal De-Esser' },
  noiseGate: { shortLabel: 'Noise Gate', fullName: 'Noise Gate' },
};

export function createDefaultMarkers(): TimelineMarker[] {
  return [
    { id: 'mk-intro', number: 1, name: 'Intro', timeSec: 0, color: '#eab308' },
    { id: 'mk-verse', number: 2, name: 'Verse', timeSec: 8, color: '#22d3ee' },
    { id: 'mk-chorus', number: 3, name: 'Chorus', timeSec: 24, color: '#a855f7' },
  ];
}

export function createDefaultMidiNotes(): MidiNote[] {
  // Musical B-Minor motif on Synth / Keys tracks across beats 0..32
  const motif: [number, number, number, number][] = [
    [59, 0, 1.5, 104],
    [62, 1.5, 0.5, 92],
    [66, 2, 2, 112],
    [64, 4, 1, 96],
    [62, 5, 1, 88],
    [59, 6, 2, 102],
    [61, 8, 1.5, 98],
    [64, 9.5, 0.5, 86],
    [69, 10, 2, 114],
    [66, 12, 2, 106],
    [62, 14, 2, 94],
    [59, 16, 1.5, 108],
    [66, 17.5, 1, 100],
    [71, 18.5, 1.5, 118],
    [69, 20, 2, 110],
    [66, 22, 2, 102],
  ];
  return motif.map(([pitch, startBeat, durationBeats, velocity], idx) => ({
    id: `midi-init-${idx + 1}`,
    trackId: 'trk-synth',
    pitch,
    startBeat,
    durationBeats,
    velocity,
  }));
}

export function createDefaultBuses(): AudioBus[] {
  return [
    {
      id: 'bus-reverb',
      name: 'Verb',
      kind: 'reverb',
      color: '#38bdf8',
      volumeDb: -4.0,
      pan: 0,
      muted: false,
      solo: false,
      reverbIr: 'warm-plate',
      delayTime: 0.25,
      delayFeedback: 0.3,
      compAmount: 0,
    },
    {
      id: 'bus-delay',
      name: 'Delay',
      kind: 'delay',
      color: '#f472b6',
      volumeDb: -5.5,
      pan: 0,
      muted: false,
      solo: false,
      reverbIr: 'tight-room',
      delayTime: 0.375,
      delayFeedback: 0.38,
      compAmount: 0,
    },
    {
      id: 'bus-submix',
      name: 'Submix',
      kind: 'submix',
      color: '#fbbf24',
      volumeDb: 0.0,
      pan: 0,
      muted: false,
      solo: false,
      reverbIr: 'warm-plate',
      delayTime: 0.25,
      delayFeedback: 0.2,
      compAmount: 0.25,
    },
  ];
}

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
    insertOrder: [...DEFAULT_FX_INSERT_ORDER],
    reverbMix: 0,
    reverbIr: 'studio-hall',
    customIrId: null,
    delayMix: 0,
    delayTime: 0.25,
    compAmount: 0,
    compThreshold: -18,
    compRatio: 3.5,
    compAttack: 0.008,
    compRelease: 0.16,
    sidechainSourceTrackId: null,
    chorusMix: 0,
    deEsserEnabled: false,
    deEsserFreq: 6800,
    deEsserAmount: 0.35,
    saturationEnabled: false,
    saturationDrive: 0.28,
    stereoWidth: 100,
    limiterEnabled: false,
    limiterCeiling: -1.0,
    noiseGateEnabled: false,
    noiseGateThreshold: -48,
    customWorkletName: null,
    enhanceVoiceEnabled: false,
    enhanceVoiceStrength: 0.75,
    enhanceVoiceBypass: false,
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

export function generateSeededPeaks(
  seed: number,
  count = 96,
  style: 'vocal' | 'steady' | 'drums' | 'bass' | 'pad' | 'keys' = 'steady',
): number[] {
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
  const vocalTake1: TrackTake = {
    id: 'take-vocal-1',
    name: 'Take 1 (Warm)',
    assetId: 'proc-melody-pluck',
    startSec: 0,
    durationSec: 28,
    peaks: generateSeededPeaks(101, 96, 'vocal'),
    color: '#7c6ff7',
  };
  const vocalTake2: TrackTake = {
    id: 'take-vocal-2',
    name: 'Take 2 (Bright)',
    assetId: 'proc-melody-pluck',
    startSec: 0,
    durationSec: 28,
    peaks: generateSeededPeaks(155, 96, 'vocal'),
    color: '#a78bfa',
  };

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
      armed: true,
      inputMonitor: false,
      inputSource: 'In 1',
      automationMode: 'read',
      spatialMode: 'bed',
      spatialPos: { x: 0, y: 0.85, z: 0 },
      insertSlots: ['eq', 'compressor', null, null, null],
      sendSlots: ['bus-reverb', 'bus-delay', null, null, null],
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.2, delayMix: 0, compAmount: 0.35, deEsserEnabled: true }),
      eq: createDefaultProEq('vocal-clarity'),
      sends: { 'bus-reverb': 0.28, 'bus-delay': 0.14, 'bus-submix': 0 },
      outputBusId: 'master',
      takes: [vocalTake1, vocalTake2],
      compSections: [
        { id: 'comp-1', takeId: 'take-vocal-1', startSec: 0, endSec: 14 },
        { id: 'comp-2', takeId: 'take-vocal-2', startSec: 14, endSec: 28 },
      ],
      takesExpanded: false,
      automationVisible: false,
      activeAutomationParam: 'volume',
      automation: {
        volume: [
          { id: 'pt-v1', timeSec: 0, value: -4.5, curve: 'linear' },
          { id: 'pt-v2', timeSec: 12, value: -1.8, curve: 'bezier' },
          { id: 'pt-v3', timeSec: 36, value: -2.4, curve: 'linear' },
        ],
      },
      spectrumVisible: false,
      spectralRegions: [],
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
      inputMonitor: false,
      inputSource: 'In 1',
      automationMode: 'read',
      spatialMode: 'bed',
      spatialPos: { x: -0.25, y: 0.78, z: 0 },
      insertSlots: ['compressor', 'chorus', null, null, null],
      sendSlots: ['bus-reverb', null, null, null, null],
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.16, delayMix: 0.14, compAmount: 0.2, chorusMix: 0.12 }),
      eq: createDefaultProEq('default'),
      sends: { 'bus-reverb': 0.22, 'bus-delay': 0.18, 'bus-submix': 0.2 },
      outputBusId: 'master',
      takes: [],
      compSections: [],
      takesExpanded: false,
      automationVisible: false,
      activeAutomationParam: 'volume',
      automation: {},
      spectrumVisible: false,
      spectralRegions: [],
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
      inputMonitor: false,
      inputSource: 'In 1-2',
      automationMode: 'read',
      spatialMode: 'bed',
      spatialPos: { x: 0, y: 0.9, z: 0 },
      insertSlots: ['compressor', 'saturation', null, null, null],
      sendSlots: ['bus-reverb', null, null, null, null],
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.08, delayMix: 0, compAmount: 0.45, saturationEnabled: true, saturationDrive: 0.22 }),
      eq: createDefaultProEq('default'),
      sends: { 'bus-reverb': 0.12, 'bus-delay': 0, 'bus-submix': 0.35 },
      outputBusId: 'master',
      takes: [],
      compSections: [],
      takesExpanded: false,
      automationVisible: false,
      activeAutomationParam: 'volume',
      automation: {},
      spectrumVisible: false,
      spectralRegions: [],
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
      inputMonitor: false,
      inputSource: 'In 1',
      automationMode: 'read',
      spatialMode: 'bed',
      spatialPos: { x: 0, y: 0.85, z: 0 },
      insertSlots: ['eq', 'compressor', 'saturation', null, null],
      sendSlots: [null, null, null, null, null],
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({
        reverbMix: 0,
        delayMix: 0,
        compAmount: 0.45,
        compThreshold: -22,
        compRatio: 5,
        sidechainSourceTrackId: 'trk-drums',
      }),
      eq: createDefaultProEq('warm-bass'),
      sends: { 'bus-reverb': 0, 'bus-delay': 0, 'bus-submix': 0.2 },
      outputBusId: 'master',
      takes: [],
      compSections: [],
      takesExpanded: false,
      automationVisible: false,
      activeAutomationParam: 'volume',
      automation: {},
      spectrumVisible: false,
      spectralRegions: [],
    },
    {
      id: 'trk-synth',
      name: 'Pad',
      kind: 'synth',
      color: '#eab308',
      volumeDb: -4.8,
      pan: -0.45,
      muted: false,
      solo: false,
      armed: false,
      inputMonitor: false,
      inputSource: 'In 1-2',
      automationMode: 'read',
      spatialMode: 'object',
      spatialPos: { x: -0.48, y: 0.45, z: 0.2 },
      insertSlots: ['chorus', 'convolutionReverb', null, null, null],
      sendSlots: ['bus-reverb', 'bus-delay', null, null, null],
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.28, delayMix: 0.2, compAmount: 0.15, chorusMix: 0.25, stereoWidth: 130 }),
      eq: createDefaultProEq('bright-air'),
      sends: { 'bus-reverb': 0.34, 'bus-delay': 0.24, 'bus-submix': 0.15 },
      outputBusId: 'master',
      takes: [],
      compSections: [],
      takesExpanded: false,
      automationVisible: false,
      activeAutomationParam: 'volume',
      automation: {},
      spectrumVisible: false,
      spectralRegions: [],
    },
    {
      id: 'trk-keys',
      name: 'Lead',
      kind: 'keys',
      color: '#10b981',
      volumeDb: -3.2,
      pan: 0.48,
      muted: false,
      solo: false,
      armed: false,
      inputMonitor: false,
      inputSource: 'In 1-2',
      automationMode: 'read',
      spatialMode: 'object',
      spatialPos: { x: 0.48, y: -0.22, z: 0.15 },
      insertSlots: ['eq', 'delay', null, null, null],
      sendSlots: ['bus-reverb', null, null, null, null],
      sampleRate: 48000,
      bitDepth: '32-bit float',
      fx: createDefaultFx({ reverbMix: 0.22, delayMix: 0.08, compAmount: 0.2, chorusMix: 0.15 }),
      eq: createDefaultProEq('default'),
      sends: { 'bus-reverb': 0.25, 'bus-delay': 0.1, 'bus-submix': 0.15 },
      outputBusId: 'master',
      takes: [],
      compSections: [],
      takesExpanded: false,
      automationVisible: false,
      activeAutomationParam: 'volume',
      automation: {},
      spectrumVisible: false,
      spectralRegions: [],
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
      fadeInSec: 0.8,
      fadeOutSec: 1.2,
      fadeCurve: 'equal-power',
      warpEnabled: false,
      sourceBpm: 120,
      stretchRatio: 1,
      pitchSemitones: 0,
      autoTuneEnabled: false,
      autoTuneStrength: 0.7,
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
      fadeInSec: 0.6,
      fadeOutSec: 1.4,
      fadeCurve: 'equal-power',
      warpEnabled: false,
      sourceBpm: 120,
      stretchRatio: 1,
      pitchSemitones: 0,
      autoTuneEnabled: false,
      autoTuneStrength: 0.7,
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
      fadeInSec: 0.5,
      fadeOutSec: 1.5,
      fadeCurve: 'equal-power',
      warpEnabled: false,
      sourceBpm: 120,
      stretchRatio: 1,
      pitchSemitones: 0,
      autoTuneEnabled: false,
      autoTuneStrength: 0.7,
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
      fadeInSec: 0,
      fadeOutSec: 0.5,
      fadeCurve: 'linear',
      warpEnabled: true,
      sourceBpm: 120,
      stretchRatio: 1,
      pitchSemitones: 0,
      autoTuneEnabled: false,
      autoTuneStrength: 0.7,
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
      fadeInSec: 0.3,
      fadeOutSec: 0.8,
      fadeCurve: 'equal-power',
      warpEnabled: true,
      sourceBpm: 120,
      stretchRatio: 1,
      pitchSemitones: 0,
      autoTuneEnabled: false,
      autoTuneStrength: 0.7,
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
      fadeInSec: 1.5,
      fadeOutSec: 2.0,
      fadeCurve: 'equal-power',
      warpEnabled: false,
      sourceBpm: 120,
      stretchRatio: 1,
      pitchSemitones: 0,
      autoTuneEnabled: false,
      autoTuneStrength: 0.7,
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
      fadeInSec: 0.5,
      fadeOutSec: 1.2,
      fadeCurve: 'equal-power',
      warpEnabled: false,
      sourceBpm: 120,
      stretchRatio: 1,
      pitchSemitones: 0,
      autoTuneEnabled: false,
      autoTuneStrength: 0.7,
    },
  ];

  return {
    schemaVersion: 4,
    bpm: 120,
    meter: '4/4',
    editMode: 'grid',
    gridResolution: '1/16',
    musicalKey: 'B Minor',
    zoomPxPerSec: 18,
    snapEnabled: true,
    loopEnabled: false,
    loopStartSec: 0,
    loopEndSec: 56,
    punchInEnabled: false,
    punchInSec: 4,
    punchOutSec: 16,
    metronomeEnabled: false,
    masterVolumeDb: -6.0,
    masterEq: createDefaultProEq('default'),
    markers: createDefaultMarkers(),
    midiNotes: createDefaultMidiNotes(),
    buses: createDefaultBuses(),
    tracks,
    clips,
    library: [],
  };
}

export function normalizeAudioProjectState(raw: unknown): AudioStudioProjectState {
  const fallback = createDefaultAudioProjectState();
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Omit<Partial<AudioStudioProjectState>, 'schemaVersion'> & {
    schemaVersion?: number;
  };
  if (
    (r.schemaVersion !== 3 && r.schemaVersion !== 4) ||
    !Array.isArray(r.tracks) ||
    r.tracks.length === 0
  ) {
    return fallback;
  }

  const buses: AudioBus[] =
    Array.isArray(r.buses) && r.buses.length > 0
      ? r.buses.map((b, idx) => ({
          id: b.id || `bus-${idx + 1}`,
          name: b.name || `Bus ${idx + 1}`,
          kind: b.kind === 'reverb' || b.kind === 'delay' || b.kind === 'submix' ? b.kind : 'submix',
          color: b.color || '#38bdf8',
          volumeDb: typeof b.volumeDb === 'number' ? Math.max(-60, Math.min(6, b.volumeDb)) : -3,
          pan: typeof b.pan === 'number' ? Math.max(-1, Math.min(1, b.pan)) : 0,
          muted: Boolean(b.muted),
          solo: Boolean(b.solo),
          reverbIr: b.reverbIr ?? 'studio-hall',
          delayTime: typeof b.delayTime === 'number' ? Math.max(0.05, Math.min(1.0, b.delayTime)) : 0.375,
          delayFeedback: typeof b.delayFeedback === 'number' ? Math.max(0, Math.min(0.85, b.delayFeedback)) : 0.35,
          compAmount: typeof b.compAmount === 'number' ? Math.max(0, Math.min(1, b.compAmount)) : 0.2,
        }))
      : createDefaultBuses();

  const tracks: DawTrack[] = r.tracks.map((t, idx) => {
    const kind: TrackKind = t.kind && t.kind in TRACK_KIND_META ? t.kind : 'audio';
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
    const fx = createDefaultFx(t.fx);
    if (!Array.isArray(fx.insertOrder) || fx.insertOrder.length !== DEFAULT_FX_INSERT_ORDER.length) {
      fx.insertOrder = [...DEFAULT_FX_INSERT_ORDER];
    }
    const panVal = typeof t.pan === 'number' ? Math.max(-1, Math.min(1, t.pan)) : 0;
    const rawPos = (t as Partial<DawTrack>).spatialPos;
    const spatialPos: SpatialPosition =
      rawPos && typeof rawPos === 'object'
        ? {
            x: typeof rawPos.x === 'number' ? Math.max(-1, Math.min(1, rawPos.x)) : panVal,
            y: typeof rawPos.y === 'number' ? Math.max(-1, Math.min(1, rawPos.y)) : 0.75,
            z: typeof rawPos.z === 'number' ? Math.max(0, Math.min(1, rawPos.z)) : 0,
          }
        : { x: panVal, y: 0.75, z: 0 };
    const defaultInserts: (MixerInsertPluginId | null)[] = [
      eq.enabled ? 'eq' : null,
      fx.compAmount > 0.01 ? 'compressor' : null,
      fx.enhanceVoiceEnabled ? 'rnnoise' : null,
      fx.reverbMix > 0.01 ? 'convolutionReverb' : null,
      fx.delayMix > 0.01 ? 'delay' : fx.chorusMix > 0.01 ? 'chorus' : null,
      fx.limiterEnabled ? 'limiter' : null,
    ];
    const rawInserts = (t as Partial<DawTrack>).insertSlots;
    const insertSlots: (MixerInsertPluginId | null)[] =
      Array.isArray(rawInserts) && rawInserts.length >= 5
        ? [0, 1, 2, 3, 4, 5].map((i) => {
            const s = rawInserts[i];
            return s && s in MIXER_INSERT_META ? s : null;
          })
        : defaultInserts;

    const rawBypassed = (t as Partial<DawTrack>).insertBypassed;
    const insertBypassed: boolean[] = [0, 1, 2, 3, 4, 5].map((i) =>
      Array.isArray(rawBypassed) ? Boolean(rawBypassed[i]) : false,
    );

    const sendsMap =
      t.sends && typeof t.sends === 'object'
        ? { 'bus-reverb': 0, 'bus-delay': 0, 'bus-submix': 0, ...t.sends }
        : { 'bus-reverb': 0, 'bus-delay': 0, 'bus-submix': 0 };
    const rawSendSlots = (t as Partial<DawTrack>).sendSlots;
    const activeBusIds = Object.entries(sendsMap)
      .filter(([, lvl]) => lvl > 0.01)
      .map(([bid]) => bid);
    const sendSlots: (string | null)[] =
      Array.isArray(rawSendSlots) && rawSendSlots.length === 5
        ? rawSendSlots.map((s) => (typeof s === 'string' ? s : null))
        : [
            activeBusIds[0] ?? null,
            activeBusIds[1] ?? null,
            activeBusIds[2] ?? null,
            null,
            null,
          ];

    const rawAutoMode = (t as Partial<DawTrack>).automationMode;
    const automationMode: TrackAutomationMode =
      rawAutoMode === 'write' ||
      rawAutoMode === 'touch' ||
      rawAutoMode === 'latch' ||
      rawAutoMode === 'off'
        ? rawAutoMode
        : 'read';

    return {
      id: t.id || `trk-${idx + 1}`,
      name: t.name || meta.defaultName,
      kind,
      color: t.color || meta.color,
      volumeDb: typeof t.volumeDb === 'number' ? t.volumeDb : -3,
      pan: panVal,
      muted: Boolean(t.muted),
      solo: Boolean(t.solo),
      pfl: Boolean((t as Partial<DawTrack>).pfl),
      phaseInvert: Boolean((t as Partial<DawTrack>).phaseInvert),
      hiddenInMixer: Boolean((t as Partial<DawTrack>).hiddenInMixer),
      armed: Boolean(t.armed),
      inputMonitor: Boolean((t as Partial<DawTrack>).inputMonitor),
      inputSource:
        typeof (t as Partial<DawTrack>).inputSource === 'string'
          ? (t as Partial<DawTrack>).inputSource!
          : 'In 1',
      inputSourceB:
        typeof (t as Partial<DawTrack>).inputSourceB === 'string'
          ? (t as Partial<DawTrack>).inputSourceB!
          : 'Off',
      automationMode,
      spatialMode: (t as Partial<DawTrack>).spatialMode === 'object' ? 'object' : 'bed',
      spatialPos,
      insertSlots,
      insertBypassed,
      sendSlots,
      sampleRate: typeof t.sampleRate === 'number' ? t.sampleRate : 48000,
      bitDepth: typeof t.bitDepth === 'string' ? t.bitDepth : '32-bit float',
      fx,
      eq,
      sends: sendsMap,
      outputBusId: typeof t.outputBusId === 'string' ? t.outputBusId : 'master',
      outputBusIdB:
        typeof (t as Partial<DawTrack>).outputBusIdB === 'string'
          ? (t as Partial<DawTrack>).outputBusIdB!
          : 'master',
      takes: Array.isArray(t.takes) ? t.takes : [],
      compSections: Array.isArray(t.compSections) ? t.compSections : [],
      takesExpanded: Boolean(t.takesExpanded),
      automationVisible: Boolean(t.automationVisible),
      activeAutomationParam:
        t.activeAutomationParam && t.activeAutomationParam in AUTOMATION_PARAM_META
          ? t.activeAutomationParam
          : 'volume',
      automation: t.automation && typeof t.automation === 'object' ? t.automation : {},
      spectrumVisible: Boolean((t as Partial<DawTrack>).spectrumVisible),
      spectralRegions: Array.isArray((t as Partial<DawTrack>).spectralRegions)
        ? (t as Partial<DawTrack>).spectralRegions!
        : [],
    };
  });

  const clips: AudioClip[] = Array.isArray(r.clips)
    ? r.clips.map((c, idx) => ({
        id: c.id || `clip-${idx + 1}`,
        trackId: c.trackId || tracks[0].id,
        name: c.name || `Clip_${idx + 1}.wav`,
        assetId: c.assetId || 'proc-chord-rhodes',
        startSec: Math.max(0, Number(c.startSec) || 0),
        durationSec: Math.max(0.25, Number(c.durationSec) || 8),
        trimOffsetSec: Math.max(0, Number(c.trimOffsetSec) || 0),
        sourceDurationSec: Math.max(0.25, Number(c.sourceDurationSec) || Number(c.durationSec) || 8),
        gainDb: typeof c.gainDb === 'number' ? c.gainDb : 0,
        color: c.color || '#22d3ee',
        peaks:
          Array.isArray(c.peaks) && c.peaks.length >= 8
            ? c.peaks
            : generateSeededPeaks(idx + 17, 64),
        fadeInSec: Math.max(0, Number(c.fadeInSec) || 0),
        fadeOutSec: Math.max(0, Number(c.fadeOutSec) || 0),
        fadeCurve: c.fadeCurve === 'linear' ? 'linear' : 'equal-power',
        warpEnabled: Boolean(c.warpEnabled),
        sourceBpm: typeof c.sourceBpm === 'number' ? c.sourceBpm : undefined,
        stretchRatio:
          typeof c.stretchRatio === 'number' ? Math.max(0.5, Math.min(2.0, c.stretchRatio)) : 1,
        pitchSemitones:
          typeof c.pitchSemitones === 'number'
            ? Math.max(-12, Math.min(12, Math.round(c.pitchSemitones)))
            : 0,
        autoTuneEnabled: Boolean(c.autoTuneEnabled),
        autoTuneStrength:
          typeof c.autoTuneStrength === 'number'
            ? Math.max(0, Math.min(1, c.autoTuneStrength))
            : 0.7,
      }))
    : fallback.clips;

  const masterEq: ProEqConfig =
    r.masterEq && Array.isArray(r.masterEq.bands) && r.masterEq.bands.length === 6
      ? { ...createDefaultProEq('default'), ...r.masterEq }
      : createDefaultProEq('default');

  const markers: TimelineMarker[] =
    Array.isArray(r.markers) && r.markers.length > 0
      ? r.markers.map((m, idx) => ({
          id: m.id || `mk-${idx + 1}`,
          number: typeof m.number === 'number' ? m.number : idx + 1,
          name: m.name || `Marker ${idx + 1}`,
          timeSec: Math.max(0, Number(m.timeSec) || 0),
          color: m.color || '#eab308',
        }))
      : createDefaultMarkers();

  const midiNotes: MidiNote[] = Array.isArray(r.midiNotes)
    ? r.midiNotes.map((n, idx) => ({
        id: n.id || `midi-${idx + 1}`,
        trackId: n.trackId || tracks[0].id,
        pitch: Math.max(36, Math.min(84, Math.round(Number(n.pitch) || 60))),
        startBeat: Math.max(0, Number(n.startBeat) || 0),
        durationBeats: Math.max(0.125, Number(n.durationBeats) || 1),
        velocity: Math.max(1, Math.min(127, Math.round(Number(n.velocity) || 100))),
      }))
    : createDefaultMidiNotes();

  const editMode: EditMode =
    r.editMode === 'shuffle' || r.editMode === 'spot' || r.editMode === 'slip' || r.editMode === 'grid'
      ? r.editMode
      : 'grid';
  const gridResolution: GridResolution =
    r.gridResolution === '1/4' ||
    r.gridResolution === '1/8' ||
    r.gridResolution === '1/16' ||
    r.gridResolution === '1/32'
      ? r.gridResolution
      : '1/16';

  return {
    schemaVersion: 4,
    bpm: typeof r.bpm === 'number' ? Math.max(40, Math.min(240, r.bpm)) : fallback.bpm,
    meter: typeof r.meter === 'string' && r.meter.includes('/') ? r.meter : '4/4',
    editMode,
    gridResolution,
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
    punchInEnabled: Boolean(r.punchInEnabled),
    punchInSec: Math.max(0, Number(r.punchInSec) || 4),
    punchOutSec: Math.max(1, Number(r.punchOutSec) || 16),
    metronomeEnabled: Boolean(r.metronomeEnabled),
    masterVolumeDb:
      typeof r.masterVolumeDb === 'number'
        ? Math.max(-60, Math.min(6, r.masterVolumeDb))
        : -6.0,
    masterEq,
    markers,
    midiNotes,
    buses,
    tracks,
    clips,
    library: Array.isArray(r.library) ? r.library : [],
  };
}
