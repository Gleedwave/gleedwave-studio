export type MediaKind = 'video' | 'audio' | 'image';
export type TrackId = 'V1' | 'A1' | 'A2' | 'T1';
export type OverlayPosition = 'top' | 'center' | 'bottom';
export type CutPageTab = 'media' | 'edit' | 'color' | 'audio' | 'deliver';
export type TimelineTool = 'select' | 'blade';
export type TransitionKind = 'none' | 'cross-dissolve' | 'dip-to-black' | 'slide-left';
export type ScopeMode = 'waveform' | 'parade' | 'vectorscope';
export type DeliverPresetId =
  | 'youtube-1080p'
  | 'shorts-9x16'
  | 'prores-hq'
  | 'fast-copy'
  | 'wav-audio';

export interface ColorWheelValue {
  r: number; // -1 .. 1
  g: number; // -1 .. 1
  b: number; // -1 .. 1
  y: number; // -1 .. 1 master luminance offset
}

export interface ClipColorGrade {
  lift: ColorWheelValue;
  gamma: ColorWheelValue;
  gain: ColorWheelValue;
  exposure: number; // -2 .. 2 stops
  contrast: number; // 50 .. 160 (%)
  saturation: number; // 0 .. 200 (%)
  temperature: number; // -100 .. 100
  tint: number; // -100 .. 100
  highlights: number; // -100 .. 100
  shadows: number; // -100 .. 100
  vignette: number; // 0 .. 100 (%)
}

export interface ClipTransform {
  scale: number; // 0.25 .. 3
  posX: number; // -50 .. 50 (%)
  posY: number; // -50 .. 50 (%)
  rotation: number; // -180 .. 180 deg
  cropTop: number; // 0 .. 45 (%)
  cropBottom: number; // 0 .. 45 (%)
  cropLeft: number; // 0 .. 45 (%)
  cropRight: number; // 0 .. 45 (%)
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  blob: Blob;
  url: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  sizeBytes: number;
  thumbnails: string[];
  waveform: number[];
}

export interface VideoClip {
  id: string;
  track: 'V1';
  mediaId: string;
  kind: 'video' | 'image';
  name: string;
  start: number;
  duration: number;
  sourceStart: number;
  sourceDuration: number;
  speed: number; // 0.25 .. 4
  reverse: boolean;
  volume: number; // 0 .. 2
  opacity: number; // 0 .. 1
  fadeIn: number;
  fadeOut: number;
  transitionIn: TransitionKind;
  transitionDuration: number;
  transform: ClipTransform;
  color: ClipColorGrade;
}

export interface AudioClip {
  id: string;
  track: 'A1' | 'A2';
  mediaId: string;
  name: string;
  start: number;
  duration: number;
  sourceStart: number;
  sourceDuration: number;
  speed: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

export interface TextClip {
  id: string;
  track: 'T1';
  text: string;
  subtitle?: string;
  start: number;
  duration: number;
  color: string;
  bgColor: string;
  fontSize: number;
  position: OverlayPosition;
  posX: number; // 5 .. 95 (%)
  posY: number; // 5 .. 95 (%)
  opacity: number;
  fadeIn: number;
  fadeOut: number;
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export interface AudioChannelState {
  track: 'V1' | 'A1' | 'A2';
  label: string;
  gainDb: number; // -48 .. +12
  pan: number; // -1 .. 1
  muted: boolean;
  solo: boolean;
  eqLow: number; // -12 .. +12 dB
  eqMid: number; // -12 .. +12 dB
  eqHigh: number; // -12 .. +12 dB
}

export interface DeliverSettings {
  presetId: DeliverPresetId;
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  burnTextOverlays: boolean;
}

export interface DeliverQueueItem {
  id: string;
  name: string;
  presetId: DeliverPresetId;
  resolution: string;
  fps: number;
  bitrateKbps: number;
  status: 'queued' | 'rendering' | 'done' | 'error';
  progress: number;
  outputUrl?: string;
  outputName?: string;
  outputBytes?: number;
  error?: string;
}

export interface TimelineSnapshot {
  v1Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  markers: TimelineMarker[];
}

export interface CutPersistedState {
  darkMode: boolean;
  zoom: number;
  snapEnabled: boolean;
  magneticRipple: boolean;
  safeGuides: boolean;
  t1Visible: boolean;
  t1Clips: TextClip[];
  markers: TimelineMarker[];
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  deliver: DeliverSettings;
}

export const DEFAULT_COLOR_WHEEL: ColorWheelValue = { r: 0, g: 0, b: 0, y: 0 };

export const DEFAULT_COLOR_GRADE: ClipColorGrade = {
  lift: { ...DEFAULT_COLOR_WHEEL },
  gamma: { ...DEFAULT_COLOR_WHEEL },
  gain: { ...DEFAULT_COLOR_WHEEL },
  exposure: 0,
  contrast: 100,
  saturation: 100,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  vignette: 0,
};

export const DEFAULT_TRANSFORM: ClipTransform = {
  scale: 1,
  posX: 0,
  posY: 0,
  rotation: 0,
  cropTop: 0,
  cropBottom: 0,
  cropLeft: 0,
  cropRight: 0,
};

export const DEFAULT_AUDIO_CHANNELS: Record<'V1' | 'A1' | 'A2', AudioChannelState> = {
  V1: {
    track: 'V1',
    label: 'V1 Video',
    gainDb: 0,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  },
  A1: {
    track: 'A1',
    label: 'A1 Music',
    gainDb: 0,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  },
  A2: {
    track: 'A2',
    label: 'A2 SFX / VO',
    gainDb: 0,
    pan: 0,
    muted: false,
    solo: false,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  },
};

export const DELIVER_PRESETS: Record<
  DeliverPresetId,
  {
    label: string;
    desc: string;
    width: number;
    height: number;
    fps: number;
    bitrateKbps: number;
    ext: string;
  }
> = {
  'youtube-1080p': {
    label: 'YouTube 1080p',
    desc: '1920×1080 · 30fps · H.264 MP4',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrateKbps: 8000,
    ext: 'mp4',
  },
  'shorts-9x16': {
    label: 'Shorts / Reels 9:16',
    desc: '1080×1920 · 30fps · Vertical MP4',
    width: 1080,
    height: 1920,
    fps: 30,
    bitrateKbps: 6000,
    ext: 'mp4',
  },
  'prores-hq': {
    label: 'ProRes-Style HQ',
    desc: '1920×1080 · CRF 16 High Bitrate MP4',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrateKbps: 18000,
    ext: 'mp4',
  },
  'fast-copy': {
    label: 'Fast Stream Copy',
    desc: 'Lossless remux of selected V1 clip',
    width: 1280,
    height: 720,
    fps: 30,
    bitrateKbps: 5000,
    ext: 'mp4',
  },
  'wav-audio': {
    label: 'WAV Audio Only',
    desc: '48kHz 16-bit PCM Stereo Mixdown',
    width: 0,
    height: 0,
    fps: 0,
    bitrateKbps: 1536,
    ext: 'wav',
  },
};

export function fmtTimecode(sec: number, fps = 30): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00:00:00';
  const totalFrames = Math.floor(sec * fps);
  const frames = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60) % 60;
  const hrs = Math.floor(totalSec / 3600);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function fmtShortTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

export function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function dbToGain(db: number): number {
  if (db <= -47.5) return 0;
  return Math.pow(10, db / 20);
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function clipKey(track: TrackId, id: string): string {
  return `${track}:${id}`;
}

export function computeFadeMultiplier(
  localTime: number,
  duration: number,
  fadeIn: number,
  fadeOut: number,
): number {
  let mult = 1;
  if (fadeIn > 0.01 && localTime < fadeIn) {
    mult *= Math.max(0, Math.min(1, localTime / fadeIn));
  }
  const timeLeft = duration - localTime;
  if (fadeOut > 0.01 && timeLeft < fadeOut) {
    mult *= Math.max(0, Math.min(1, timeLeft / fadeOut));
  }
  return mult;
}
