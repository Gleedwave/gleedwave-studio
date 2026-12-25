import type { TextClip } from '../cut/types';
import { getActiveSharedBrandKit } from './brandKitStore';

export interface SubtitleCue {
  id: string;
  start: number; // seconds
  end: number; // seconds
  text: string;
}

export type CaptionStylePresetId =
  | 'bold-outline'
  | 'word-highlight'
  | 'clean-lower-third'
  | 'brand-kit';

export interface CaptionStylePreset {
  id: CaptionStylePresetId;
  name: string;
  description: string;
  fontSize: number;
  color: string;
  bgColor: string;
  yPercent: number;
  xPercent: number;
  bold: boolean;
  outline: boolean;
}

export const CAPTION_STYLE_PRESETS: CaptionStylePreset[] = [
  {
    id: 'bold-outline',
    name: 'Bold Outline',
    description: 'High-impact crisp white caption with strong contrast edge',
    fontSize: 44,
    color: '#ffffff',
    bgColor: 'rgba(15, 23, 42, 0.35)',
    yPercent: 80,
    xPercent: 50,
    bold: true,
    outline: true,
  },
  {
    id: 'word-highlight',
    name: 'Word Highlight',
    description: 'Vibrant cobalt accent pill highlighting active spoken lines',
    fontSize: 40,
    color: '#ffffff',
    bgColor: '#2563eb',
    yPercent: 78,
    xPercent: 50,
    bold: true,
    outline: false,
  },
  {
    id: 'clean-lower-third',
    name: 'Clean Lower-Third',
    description: 'Minimal editorial broadcast caption bar at bottom edge',
    fontSize: 32,
    color: '#f8fafc',
    bgColor: 'rgba(15, 23, 42, 0.82)',
    yPercent: 88,
    xPercent: 50,
    bold: false,
    outline: false,
  },
  {
    id: 'brand-kit',
    name: 'Brand Kit Style',
    description: 'Uses your active Shared Brand Kit primary color & palette',
    fontSize: 38,
    color: '#ffffff',
    bgColor: '#0f172a',
    yPercent: 82,
    xPercent: 50,
    bold: true,
    outline: false,
  },
];

function parseTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

export function formatSrtTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatVttTime(sec: number): string {
  return formatSrtTime(sec).replace(',', '.');
}

/**
 * Parses both `.srt` and `.vtt` subtitle transcripts cleanly in the browser.
 */
export function parseSubtitles(raw: string): SubtitleCue[] {
  const normalized = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .trim();

  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < blocks.length; i += 1) {
    const lines = blocks[i]
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const [startRaw, endRawWithSettings] = lines[arrowIdx].split('-->');
    const endRaw = (endRawWithSettings || '').trim().split(/\s+/)[0] || '';
    const start = parseTimestamp(startRaw);
    const end = Math.max(start + 0.3, parseTimestamp(endRaw));
    const text = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (!text) continue;
    cues.push({
      id: `cue-${i + 1}-${Math.round(start * 100)}`,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      text,
    });
  }

  return cues;
}

export function serializeSrt(cues: SubtitleCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${cue.text}`,
    )
    .join('\n\n');
}

export function serializeVtt(cues: SubtitleCue[]): string {
  const body = cues
    .map(
      (cue) =>
        `${formatVttTime(cue.start)} --> ${formatVttTime(cue.end)}\n${cue.text}`,
    )
    .join('\n\n');
  return `WEBVTT\n\n${body}`;
}

export function resolveCaptionPreset(presetId: CaptionStylePresetId): CaptionStylePreset {
  const base =
    CAPTION_STYLE_PRESETS.find((p) => p.id === presetId) ?? CAPTION_STYLE_PRESETS[0];
  if (presetId !== 'brand-kit') return base;
  const kit = getActiveSharedBrandKit();
  return {
    ...base,
    color: '#ffffff',
    bgColor: kit.colors.primary,
  };
}

/**
 * Converts styled `.srt`/`.vtt` cues into native `Cut` T1 timeline `TextClip`s
 * so they render live in the Program Viewer and burn into exported MP4s.
 */
export function cuesToCutTextClips(
  cues: SubtitleCue[],
  presetId: CaptionStylePresetId,
  fontFamily?: string,
): TextClip[] {
  const style = resolveCaptionPreset(presetId);
  return cues.map((cue, idx) => ({
    id: `t1-sub-${Date.now().toString(36)}-${idx}`,
    track: 'T1',
    text: cue.text,
    start: Math.max(0, cue.start),
    duration: Math.max(0.4, Number((cue.end - cue.start).toFixed(2))),
    fontSize: style.fontSize,
    fontFamily: fontFamily || undefined,
    color: style.color,
    bgColor: style.bgColor,
    pillBg: !style.outline,
    textShadow: style.outline,
    position: 'bottom',
    posX: style.xPercent,
    posY: style.yPercent,
    opacity: 1,
    fadeIn: 0.12,
    fadeOut: 0.12,
  }));
}

export const SAMPLE_SUBTITLE_CUES: SubtitleCue[] = [
  {
    id: 'sample-1',
    start: 0.2,
    end: 2.6,
    text: 'Create studio-grade videos right in your browser.',
  },
  {
    id: 'sample-2',
    start: 2.8,
    end: 5.4,
    text: 'Apply Brand Kit captions & export with zero server GPU.',
  },
];
