export type MediaKind = 'video' | 'audio' | 'image';
export type TrackId = 'V1' | 'A1' | 'T1';
export type OverlayPosition = 'top' | 'center' | 'bottom';
export type ExportMode = 'sequence-mp4' | 'single-copy';

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  blob: Blob;
  url: string;
  duration: number;
  width?: number;
  height?: number;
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
  speed: number;
  volume: number;
  opacity: number;
  fadeIn: number;
  fadeOut: number;
  brightness: number;
  contrast: number;
  saturate: number;
}

export interface AudioClip {
  id: string;
  track: 'A1';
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
  start: number;
  duration: number;
  color: string;
  bgColor: string;
  fontSize: number;
  position: OverlayPosition;
  opacity: number;
  fadeIn: number;
  fadeOut: number;
}

export type AnyClip = VideoClip | AudioClip | TextClip;

export interface TimelineSnapshot {
  v1Clips: VideoClip[];
  a1Clips: AudioClip[];
  t1Clips: TextClip[];
}

export interface CutPersistedState {
  exportMode: ExportMode;
  burnTextOverlays: boolean;
  zoom: number;
  snapEnabled: boolean;
  v1Muted: boolean;
  a1Muted: boolean;
  t1Visible: boolean;
  t1Clips: TextClip[];
}

export function fmtTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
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
