export type CaptionVerticalPosition = 'bottom' | 'middle' | 'top';

export interface CaptionCue {
  id: string;
  start: number; // seconds
  end: number; // seconds
  text: string;
}

export interface CaptionStyle {
  fontSize: number; // 14..42 px
  fontFamily?: string;
  color: string;
  useBrandColor: boolean;
  pillBg: boolean;
  bgColor: string;
  outline: boolean;
  position: CaptionVerticalPosition;
}

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontSize: 22,
  fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  color: '#ffffff',
  useBrandColor: false,
  pillBg: true,
  bgColor: 'rgba(2, 6, 23, 0.78)',
  outline: true,
  position: 'bottom',
};

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function pad3(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(3, '0');
}

/** Formats seconds into standard SRT timestamp: HH:MM:SS,mmm */
export function formatSrtTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`;
}

/** Compact display format MM:SS.d for inline cue inputs */
export function formatCompactCueTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${pad2(m)}:${pad2(s)}.${tenths}`;
}

/**
 * Parses SRT/VTT timestamps (`HH:MM:SS,mmm`, `HH:MM:SS.mmm`, `MM:SS.mmm`, or numeric seconds).
 */
export function parseCueTime(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const v = Number(trimmed);
    return Number.isFinite(v) ? Math.max(0, v) : null;
  }
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return null;
}

/**
 * Parses standard `.srt` and WebVTT `.vtt` subtitle files into normalized CaptionCue entries.
 */
export function parseSrtOrVtt(input: string): CaptionCue[] {
  const cleaned = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = cleaned.split(/\n{2,}/);
  const cues: CaptionCue[] = [];
  let seq = 1;

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;

    // Skip WEBVTT / NOTE / STYLE header blocks
    if (
      lines[0].toUpperCase().startsWith('WEBVTT') ||
      lines[0].toUpperCase().startsWith('NOTE') ||
      lines[0].toUpperCase().startsWith('STYLE')
    ) {
      continue;
    }

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx < 0) continue;

    const timingLine = lines[timingIdx];
    const [startRaw, endRest] = timingLine.split('-->');
    if (!startRaw || !endRest) continue;

    // WebVTT cues may carry settings after the end timestamp (e.g. `align:center`)
    const endToken = endRest.trim().split(/\s+/)[0] ?? '';
    const start = parseCueTime(startRaw);
    const end = parseCueTime(endToken);
    if (start === null || end === null) continue;

    const textLines = lines
      .slice(timingIdx + 1)
      .map((line) => line.replace(/<\/?[^>]+>/g, '').trim())
      .filter((line) => line.length > 0);

    const text = textLines.join('\n').trim();
    if (!text) continue;

    cues.push({
      id: `cap-${Date.now().toString(36)}-${seq++}`,
      start: Number(start.toFixed(2)),
      end: Number(Math.max(start + 0.2, end).toFixed(2)),
      text,
    });
  }

  return cues.sort((a, b) => a.start - b.start);
}

/** Serializes CaptionCue entries into a clean `.srt` string. */
export function serializeToSrt(cues: CaptionCue[]): string {
  const sorted = [...(cues ?? [])]
    .filter((c) => c.text.trim().length > 0)
    .sort((a, b) => a.start - b.start);

  return sorted
    .map((cue, index) => {
      const startStr = formatSrtTimestamp(cue.start);
      const endStr = formatSrtTimestamp(Math.max(cue.start + 0.2, cue.end));
      return `${index + 1}\n${startStr} --> ${endStr}\n${cue.text.trim()}`;
    })
    .join('\n\n')
    .concat(sorted.length > 0 ? '\n' : '');
}

/** Formats seconds into standard WebVTT timestamp: HH:MM:SS.mmm */
export function formatVttTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${pad3(ms)}`;
}

/** Serializes CaptionCue entries into a clean WebVTT `.vtt` string. */
export function serializeToVtt(cues: CaptionCue[]): string {
  const sorted = [...(cues ?? [])]
    .filter((c) => c.text.trim().length > 0)
    .sort((a, b) => a.start - b.start);

  const body = sorted
    .map((cue) => {
      const startStr = formatVttTimestamp(cue.start);
      const endStr = formatVttTimestamp(Math.max(cue.start + 0.2, cue.end));
      return `${startStr} --> ${endStr}\n${cue.text.trim()}`;
    })
    .join('\n\n');

  return `WEBVTT\n\n${body}${sorted.length > 0 ? '\n' : ''}`;
}

/** Triggers a local `.srt` file download in the browser. */
export function downloadSrtFile(cues: CaptionCue[], baseName: string): void {
  const srt = serializeToSrt(cues);
  const blob = new Blob([srt], { type: 'application/x-subrip;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug =
    (baseName.trim() || 'gleedwave-captions')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-') || 'gleedwave-captions';
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.srt`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Triggers a local `.vtt` file download in the browser. */
export function downloadVttFile(cues: CaptionCue[], baseName: string): void {
  const vtt = serializeToVtt(cues);
  const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug =
    (baseName.trim() || 'gleedwave-captions')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-') || 'gleedwave-captions';
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.vtt`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
