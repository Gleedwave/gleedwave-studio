import {
  DEFAULT_CAPTION_STYLE,
  type CaptionCue,
  type CaptionStyle,
} from './srtUtils';

export type MediaKind = 'video' | 'audio' | 'image';
export type TrackId = 'V1' | 'A1' | 'A2' | 'T1' | 'O1';
export type OverlayPosition = 'top' | 'center' | 'bottom';
export type CutPageTab = 'media' | 'edit' | 'color' | 'audio' | 'deliver';
export type TimelineTool = 'select' | 'blade';
export type TransitionKind = 'none' | 'cross-dissolve' | 'dip-to-black' | 'slide-left';
export type ScopeMode = 'waveform' | 'parade' | 'vectorscope';
export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:5';
export type ReframeMode = 'fit' | 'fill';

export const ASPECT_RATIO_DIMENSIONS: Record<
  AspectRatioPreset,
  { width: number; height: number; label: string }
> = {
  '16:9': { width: 1920, height: 1080, label: '16:9 · YouTube / Landscape' },
  '9:16': { width: 1080, height: 1920, label: '9:16 · Shorts / Reels / TikTok' },
  '1:1': { width: 1080, height: 1080, label: '1:1 · Square Feed' },
  '4:5': { width: 1080, height: 1350, label: '4:5 · Portrait Social' },
};

export type InspectorTabId =
  | 'filters'
  | 'speed'
  | 'volume'
  | 'voice'
  | 'mask'
  | 'crop'
  | 'opacity'
  | 'text';
export type VideoMaskShape = 'none' | 'rounded' | 'circle' | 'oval' | 'split-left';
export type VideoBlendMode = 'normal' | 'screen' | 'multiply' | 'overlay' | 'lighten';
export type VoiceEffectId =
  | 'none'
  | 'child'
  | 'man'
  | 'woman'
  | 'robot'
  | 'alien'
  | 'ghost'
  | 'telephone'
  | 'megaphone'
  | 'fan'
  | 'deep'
  | 'duck'
  | 'chipmunk'
  | 'cave'
  | 'echo'
  | 'scratch';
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

export type SampleClipId =
  | 'windy-horizon'
  | 'neon-city-grid'
  | 'warm-sunset'
  | 'minimal-title-card'
  | 'stereo-synth-loop';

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
  hasAudio?: boolean;
  linkedAudioAssetId?: string;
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
  linkedGroupId?: string;
  audioDetached?: boolean;
  flipH?: boolean;
  flipV?: boolean;
  maskShape?: VideoMaskShape;
  blendMode?: VideoBlendMode;
  keyframeZoom?: boolean;
  voiceEffect?: VoiceEffectId;
  colorPresetId?: string | null;
  colorPresetIntensity?: number;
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
  linkedGroupId?: string;
  voiceEffect?: VoiceEffectId;
}

export type ViewerZoomMode = 'fit' | '50' | '100';

export interface TextClip {
  id: string;
  track: 'T1';
  text: string;
  subtitle?: string;
  start: number;
  duration: number;
  color: string;
  bgColor: string;
  pillBg?: boolean;
  textShadow?: boolean;
  fontFamily?: string;
  fontSize: number;
  position: OverlayPosition;
  posX: number; // 5 .. 95 (%)
  posY: number; // 5 .. 95 (%)
  opacity: number;
  fadeIn: number;
  fadeOut: number;
}

export interface OverlayClip {
  id: string;
  track: 'O1';
  kind:
    | 'rec-dot'
    | 'subscribe-pill'
    | 'cinema-bars'
    | 'sparkle-badge'
    | 'arrow-tag'
    | 'brand-logo';
  label: string;
  start: number;
  duration: number;
  posX: number; // 5 .. 95 (%)
  posY: number; // 5 .. 95 (%)
  scale: number;
  opacity: number;
  accentColor: string;
  imageUrl?: string;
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
  burnCaptions: boolean;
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
  outputBlob?: Blob;
  error?: string;
}

export interface TimelineSnapshot {
  v1Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  markers: TimelineMarker[];
}

export interface CutPersistedState {
  darkMode: boolean;
  zoom: number;
  snapEnabled: boolean;
  magneticRipple: boolean;
  safeGuides: boolean;
  aspectRatio: AspectRatioPreset;
  reframeMode: ReframeMode;
  reframeFocusX: number; // 0..100 (%)
  reframeFocusY: number; // 0..100 (%)
  t1Visible: boolean;
  t1Clips: TextClip[];
  o1Visible: boolean;
  o1Clips: OverlayClip[];
  captionsVisible: boolean;
  captionCues: CaptionCue[];
  captionStyle: CaptionStyle;
  markers: TimelineMarker[];
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  deliver: DeliverSettings;
}

export { DEFAULT_CAPTION_STYLE, type CaptionCue, type CaptionStyle };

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

export function fmtMonitorTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function fmtBadgeDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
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

export const CUT_SCHEMA_VERSION = 4;

export const OVERLAY_ELEMENT_PRESETS: {
  kind: OverlayClip['kind'];
  label: string;
  desc: string;
  accentColor: string;
  posX: number;
  posY: number;
  duration: number;
}[] = [
  {
    kind: 'rec-dot',
    label: 'REC Indicator',
    desc: 'Camera viewfinder live recording pill',
    accentColor: '#ef4444',
    posX: 82,
    posY: 14,
    duration: 4,
  },
  {
    kind: 'subscribe-pill',
    label: 'Subscribe CTA',
    desc: 'Creator notification badge',
    accentColor: '#facc15',
    posX: 80,
    posY: 84,
    duration: 3.5,
  },
  {
    kind: 'cinema-bars',
    label: '2.39:1 Letterbox',
    desc: 'Anamorphic widescreen cinema bars',
    accentColor: '#020617',
    posX: 50,
    posY: 50,
    duration: 5,
  },
  {
    kind: 'sparkle-badge',
    label: 'NEW Highlight',
    desc: 'Glowing pill callout sticker',
    accentColor: '#38bdf8',
    posX: 82,
    posY: 18,
    duration: 3,
  },
  {
    kind: 'arrow-tag',
    label: 'Focus Pointer',
    desc: 'Directional callout pointer tag',
    accentColor: '#f59e0b',
    posX: 50,
    posY: 36,
    duration: 3,
  },
];

export const DEFAULT_T1_CLIPS: TextClip[] = [
  {
    id: 't1-intro',
    track: 'T1',
    text: 'Gleedwave Studio',
    subtitle: 'Local-First Cinema Suite',
    start: 0.4,
    duration: 2.8,
    color: '#ffffff',
    bgColor: 'rgba(15, 23, 42, 0.82)',
    pillBg: true,
    textShadow: true,
    fontSize: 26,
    position: 'bottom',
    posX: 50,
    posY: 84,
    opacity: 1,
    fadeIn: 0.25,
    fadeOut: 0.25,
  },
];

export const DEFAULT_DELIVER_SETTINGS: DeliverSettings = {
  presetId: 'youtube-1080p',
  width: 1920,
  height: 1080,
  fps: 30,
  bitrateKbps: 8000,
  burnTextOverlays: true,
  burnCaptions: true,
};

export const DEFAULT_CUT_PERSISTED_STATE: CutPersistedState = {
  darkMode: true,
  zoom: 95,
  snapEnabled: true,
  magneticRipple: true,
  safeGuides: false,
  aspectRatio: '16:9',
  reframeMode: 'fit',
  reframeFocusX: 50,
  reframeFocusY: 50,
  t1Visible: true,
  t1Clips: DEFAULT_T1_CLIPS,
  o1Visible: true,
  o1Clips: [],
  captionsVisible: true,
  captionCues: [],
  captionStyle: DEFAULT_CAPTION_STYLE,
  markers: [],
  channels: DEFAULT_AUDIO_CHANNELS,
  deliver: DEFAULT_DELIVER_SETTINGS,
};

function asFiniteNumber(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function asBoolean(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function normalizeCaptionCue(raw: unknown, idx: number): CaptionCue | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const start = Math.max(0, asFiniteNumber(r.start, idx * 2));
  const end = Math.max(start + 0.2, asFiniteNumber(r.end, start + 2));
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `cap-migrated-${idx}`,
    start: Number(start.toFixed(2)),
    end: Number(end.toFixed(2)),
    text: typeof r.text === 'string' ? r.text : '',
  };
}

function normalizeCaptionStyle(raw: unknown): CaptionStyle {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CAPTION_STYLE };
  }
  const r = raw as Record<string, unknown>;
  const pos =
    r.position === 'top' || r.position === 'middle' || r.position === 'bottom'
      ? r.position
      : DEFAULT_CAPTION_STYLE.position;
  return {
    fontSize: Math.max(
      14,
      Math.min(42, asFiniteNumber(r.fontSize, DEFAULT_CAPTION_STYLE.fontSize)),
    ),
    color:
      typeof r.color === 'string' && r.color ? r.color : DEFAULT_CAPTION_STYLE.color,
    useBrandColor: asBoolean(r.useBrandColor, DEFAULT_CAPTION_STYLE.useBrandColor),
    pillBg: asBoolean(r.pillBg, DEFAULT_CAPTION_STYLE.pillBg),
    bgColor:
      typeof r.bgColor === 'string' && r.bgColor
        ? r.bgColor
        : DEFAULT_CAPTION_STYLE.bgColor,
    outline: asBoolean(r.outline, DEFAULT_CAPTION_STYLE.outline),
    position: pos,
  };
}

function normalizeTextClip(raw: unknown, idx: number): TextClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const posRaw = r.position;
  const position: OverlayPosition =
    posRaw === 'top' || posRaw === 'center' || posRaw === 'bottom'
      ? posRaw
      : 'bottom';
  const defaultPosY = position === 'top' ? 16 : position === 'center' ? 50 : 84;
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `t1-migrated-${idx}`,
    track: 'T1',
    text: typeof r.text === 'string' ? r.text : 'Title',
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : undefined,
    start: Math.max(0, asFiniteNumber(r.start, 0.4)),
    duration: Math.max(0.25, asFiniteNumber(r.duration, 2.8)),
    color: typeof r.color === 'string' && r.color ? r.color : '#ffffff',
    bgColor:
      typeof r.bgColor === 'string' && r.bgColor
        ? r.bgColor
        : 'rgba(15, 23, 42, 0.8)',
    pillBg: asBoolean(r.pillBg, true),
    textShadow: asBoolean(r.textShadow, true),
    fontSize: Math.max(12, Math.min(72, asFiniteNumber(r.fontSize, 26))),
    position,
    posX: Math.max(5, Math.min(95, asFiniteNumber(r.posX, 50))),
    posY: Math.max(5, Math.min(95, asFiniteNumber(r.posY, defaultPosY))),
    opacity: Math.max(0.05, Math.min(1, asFiniteNumber(r.opacity, 1))),
    fadeIn: Math.max(0, asFiniteNumber(r.fadeIn, 0.2)),
    fadeOut: Math.max(0, asFiniteNumber(r.fadeOut, 0.2)),
  };
}

function normalizeOverlayClip(raw: unknown, idx: number): OverlayClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const k = r.kind;
  const kind: OverlayClip['kind'] =
    k === 'rec-dot' ||
    k === 'subscribe-pill' ||
    k === 'cinema-bars' ||
    k === 'sparkle-badge' ||
    k === 'arrow-tag' ||
    k === 'brand-logo'
      ? k
      : 'rec-dot';
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `o1-migrated-${idx}`,
    track: 'O1',
    kind,
    label: typeof r.label === 'string' && r.label ? r.label : 'Overlay',
    start: Math.max(0, asFiniteNumber(r.start, 0)),
    duration: Math.max(0.25, asFiniteNumber(r.duration, 3.5)),
    posX: Math.max(5, Math.min(95, asFiniteNumber(r.posX, 50))),
    posY: Math.max(5, Math.min(95, asFiniteNumber(r.posY, 50))),
    scale: Math.max(0.4, Math.min(2.5, asFiniteNumber(r.scale, 1))),
    opacity: Math.max(0.05, Math.min(1, asFiniteNumber(r.opacity, 1))),
    accentColor:
      typeof r.accentColor === 'string' && r.accentColor ? r.accentColor : '#facc15',
    imageUrl: typeof r.imageUrl === 'string' && r.imageUrl ? r.imageUrl : undefined,
  };
}

function normalizeMarker(raw: unknown, idx: number): TimelineMarker | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `mk-${idx}`,
    time: Math.max(0, asFiniteNumber(r.time, 0)),
    label: typeof r.label === 'string' ? r.label : `Marker ${idx + 1}`,
    color: typeof r.color === 'string' ? r.color : '#f59e0b',
  };
}

function normalizeChannel(
  track: 'V1' | 'A1' | 'A2',
  rawChannel: unknown,
  legacyMuted?: unknown,
): AudioChannelState {
  const base = DEFAULT_AUDIO_CHANNELS[track];
  const r =
    rawChannel && typeof rawChannel === 'object'
      ? (rawChannel as Record<string, unknown>)
      : {};
  return {
    track,
    label: typeof r.label === 'string' && r.label ? r.label : base.label,
    gainDb: Math.max(-48, Math.min(12, asFiniteNumber(r.gainDb, base.gainDb))),
    pan: Math.max(-1, Math.min(1, asFiniteNumber(r.pan, base.pan))),
    muted: asBoolean(r.muted, asBoolean(legacyMuted, base.muted)),
    solo: asBoolean(r.solo, base.solo),
    eqLow: Math.max(-12, Math.min(12, asFiniteNumber(r.eqLow, base.eqLow))),
    eqMid: Math.max(-12, Math.min(12, asFiniteNumber(r.eqMid, base.eqMid))),
    eqHigh: Math.max(-12, Math.min(12, asFiniteNumber(r.eqHigh, base.eqHigh))),
  };
}

/**
 * Migrates and normalizes any legacy or partial Cut project snapshot stored in
 * IndexedDB / localStorage so missing fields default cleanly and never crash.
 */
export function normalizeCutPersistedState(raw: unknown): CutPersistedState {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_CUT_PERSISTED_STATE);
  }
  const r = raw as Record<string, unknown>;

  // Migrate legacy `textClips` or `titleClips` into `t1Clips`
  const rawTitles = Array.isArray(r.t1Clips)
    ? r.t1Clips
    : Array.isArray(r.textClips)
      ? r.textClips
      : Array.isArray(r.titleClips)
        ? r.titleClips
        : null;

  const t1Clips: TextClip[] = rawTitles
    ? rawTitles
        .map((item, idx) => normalizeTextClip(item, idx))
        .filter((item): item is TextClip => item !== null)
    : structuredClone(DEFAULT_T1_CLIPS);

  const o1Clips: OverlayClip[] = Array.isArray(r.o1Clips)
    ? r.o1Clips
        .map((item, idx) => normalizeOverlayClip(item, idx))
        .filter((item): item is OverlayClip => item !== null)
    : [];

  const captionCues: CaptionCue[] = Array.isArray(r.captionCues)
    ? r.captionCues
        .map((item, idx) => normalizeCaptionCue(item, idx))
        .filter((item): item is CaptionCue => item !== null)
    : [];

  const markers: TimelineMarker[] = Array.isArray(r.markers)
    ? r.markers
        .map((item, idx) => normalizeMarker(item, idx))
        .filter((item): item is TimelineMarker => item !== null)
    : [];

  const rawChannels =
    r.channels && typeof r.channels === 'object'
      ? (r.channels as Record<string, unknown>)
      : {};

  const channels: Record<'V1' | 'A1' | 'A2', AudioChannelState> = {
    V1: normalizeChannel('V1', rawChannels.V1, r.v1Muted),
    A1: normalizeChannel('A1', rawChannels.A1, r.a1Muted),
    A2: normalizeChannel('A2', rawChannels.A2, false),
  };

  const rawDeliver =
    r.deliver && typeof r.deliver === 'object'
      ? (r.deliver as Record<string, unknown>)
      : {};
  const presetCandidate = rawDeliver.presetId;
  const presetId: DeliverPresetId =
    typeof presetCandidate === 'string' && presetCandidate in DELIVER_PRESETS
      ? (presetCandidate as DeliverPresetId)
      : DEFAULT_DELIVER_SETTINGS.presetId;
  const presetDefaults = DELIVER_PRESETS[presetId];

  const deliver: DeliverSettings = {
    presetId,
    width: Math.max(0, asFiniteNumber(rawDeliver.width, presetDefaults.width)),
    height: Math.max(0, asFiniteNumber(rawDeliver.height, presetDefaults.height)),
    fps: Math.max(0, asFiniteNumber(rawDeliver.fps, presetDefaults.fps)),
    bitrateKbps: Math.max(
      500,
      asFiniteNumber(rawDeliver.bitrateKbps, presetDefaults.bitrateKbps),
    ),
    burnTextOverlays: asBoolean(
      rawDeliver.burnTextOverlays,
      asBoolean(r.burnTextOverlays, DEFAULT_DELIVER_SETTINGS.burnTextOverlays),
    ),
    burnCaptions: asBoolean(
      rawDeliver.burnCaptions,
      DEFAULT_DELIVER_SETTINGS.burnCaptions,
    ),
  };

  const rawAspect = r.aspectRatio;
  const aspectRatio: AspectRatioPreset =
    rawAspect === '16:9' ||
    rawAspect === '9:16' ||
    rawAspect === '1:1' ||
    rawAspect === '4:5'
      ? rawAspect
      : presetId === 'shorts-9x16'
        ? '9:16'
        : '16:9';

  const reframeMode: ReframeMode =
    r.reframeMode === 'fill' || r.reframeMode === 'fit'
      ? r.reframeMode
      : DEFAULT_CUT_PERSISTED_STATE.reframeMode;

  return {
    darkMode: asBoolean(r.darkMode, DEFAULT_CUT_PERSISTED_STATE.darkMode),
    zoom: Math.max(30, Math.min(220, asFiniteNumber(r.zoom, DEFAULT_CUT_PERSISTED_STATE.zoom))),
    snapEnabled: asBoolean(r.snapEnabled, DEFAULT_CUT_PERSISTED_STATE.snapEnabled),
    magneticRipple: asBoolean(
      r.magneticRipple,
      DEFAULT_CUT_PERSISTED_STATE.magneticRipple,
    ),
    safeGuides: asBoolean(r.safeGuides, DEFAULT_CUT_PERSISTED_STATE.safeGuides),
    aspectRatio,
    reframeMode,
    reframeFocusX: Math.max(
      0,
      Math.min(100, asFiniteNumber(r.reframeFocusX, DEFAULT_CUT_PERSISTED_STATE.reframeFocusX)),
    ),
    reframeFocusY: Math.max(
      0,
      Math.min(100, asFiniteNumber(r.reframeFocusY, DEFAULT_CUT_PERSISTED_STATE.reframeFocusY)),
    ),
    t1Visible: asBoolean(r.t1Visible, DEFAULT_CUT_PERSISTED_STATE.t1Visible),
    t1Clips,
    o1Visible: asBoolean(r.o1Visible, DEFAULT_CUT_PERSISTED_STATE.o1Visible),
    o1Clips,
    captionsVisible: asBoolean(
      r.captionsVisible,
      DEFAULT_CUT_PERSISTED_STATE.captionsVisible,
    ),
    captionCues,
    captionStyle: normalizeCaptionStyle(r.captionStyle),
    markers,
    channels,
    deliver,
  };
}


