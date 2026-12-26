import {
  formatSrtTimestamp,
  parseSrtOrVtt,
  serializeToSrt,
  type CaptionCue,
} from '../cut/srtUtils';
import { createId, type LyricLine } from './types';

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function formatLrcTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `[${pad2(mins)}:${pad2(secs)}.${pad2(cs)}]`;
}

export function formatVttTimestamp(seconds: number): string {
  return formatSrtTimestamp(seconds).replace(',', '.');
}

export function isSectionTagLine(text: string): boolean {
  return /^\[[^\]]+\]$/.test(text.trim());
}

/**
 * Converts plain multiline lyrics text into LyricLine items while preserving
 * existing timestamps where line text matches or by index fallback.
 */
export function syncLinesFromPlainText(
  rawText: string,
  previous: LyricLine[],
): LyricLine[] {
  const rawLines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  return rawLines.map((line, idx) => {
    const prev = previous[idx];
    const tagMatch = /^\[[^\]]+\]$/.test(line) ? line : undefined;
    return {
      id: prev?.id ?? createId('lyr'),
      text: line,
      sectionTag: tagMatch,
      startSec: prev && prev.text === line ? prev.startSec : prev?.startSec ?? null,
      endSec: prev && prev.text === line ? prev.endSec : prev?.endSec ?? null,
    };
  });
}

export function lyricsToPlainText(lines: LyricLine[]): string {
  return lines.map((l) => l.text).join('\n');
}

/**
 * Converts timed LyricLine entries into CaptionCue entries (skipping structural [Tag] markers)
 * ready for SRT/VTT export or direct /cut captions handoff.
 */
export function lyricsToCaptionCues(lines: LyricLine[], totalDurationSec = 30): CaptionCue[] {
  const singable = lines.filter(
    (l) => l.text.trim().length > 0 && !isSectionTagLine(l.text),
  );
  const timed = singable.filter((l) => typeof l.startSec === 'number');

  if (timed.length === 0) {
    if (singable.length === 0) return [];
    const step = Math.max(1.5, totalDurationSec / singable.length);
    return singable.map((line, i) => ({
      id: line.id,
      start: Number((i * step).toFixed(2)),
      end: Number(((i + 1) * step - 0.1).toFixed(2)),
      text: line.text.trim(),
    }));
  }

  return timed.map((line, idx) => {
    const start = line.startSec ?? 0;
    const nextStart = timed[idx + 1]?.startSec;
    const fallbackEnd =
      typeof nextStart === 'number' && nextStart > start + 0.25
        ? nextStart - 0.05
        : start + 3.0;
    const end =
      typeof line.endSec === 'number' && line.endSec > start + 0.2
        ? line.endSec
        : fallbackEnd;
    return {
      id: line.id,
      start: Number(start.toFixed(2)),
      end: Number(Math.max(start + 0.25, end).toFixed(2)),
      text: line.text.trim(),
    };
  });
}

export function serializeLyricsToLrc(lines: LyricLine[], title?: string): string {
  const header: string[] = [];
  if (title) {
    header.push(`[ti:${title}]`);
    header.push('[by:Gleedwave Studio]');
  }
  const body = lines
    .filter((l) => l.text.trim().length > 0)
    .map((line) => {
      const ts = formatLrcTimestamp(line.startSec ?? 0);
      return `${ts}${line.text.trim()}`;
    });
  return [...header, ...body].join('\n').concat('\n');
}

export function serializeLyricsToSrt(lines: LyricLine[], totalDurationSec = 30): string {
  return serializeToSrt(lyricsToCaptionCues(lines, totalDurationSec));
}

export function serializeLyricsToVtt(lines: LyricLine[], totalDurationSec = 30): string {
  const cues = lyricsToCaptionCues(lines, totalDurationSec);
  const body = cues
    .map((cue) => {
      const start = formatVttTimestamp(cue.start);
      const end = formatVttTimestamp(Math.max(cue.start + 0.25, cue.end));
      return `${start} --> ${end}\n${cue.text}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}${body ? '\n' : ''}`;
}

export function parseLrc(input: string): LyricLine[] {
  const lines = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const parsed: LyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    // Skip metadata tags like [ti:...], [ar:...], [al:...], [by:...]
    if (/^\[(ti|ar|al|by|offset|length):/i.test(trimmed)) continue;

    const matches = [...trimmed.matchAll(timeRegex)];
    const text = trimmed.replace(timeRegex, '').trim();
    if (!text) continue;

    if (matches.length === 0) {
      parsed.push({
        id: createId('lyr'),
        text,
        sectionTag: isSectionTagLine(text) ? text : undefined,
        startSec: null,
        endSec: null,
      });
    } else {
      for (const m of matches) {
        const mins = Number(m[1]);
        const secs = Number(m[2]);
        const fracRaw = m[3] ?? '0';
        const frac =
          fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / 100;
        const startSec = Number((mins * 60 + secs + frac).toFixed(2));
        parsed.push({
          id: createId('lyr'),
          text,
          sectionTag: isSectionTagLine(text) ? text : undefined,
          startSec,
          endSec: null,
        });
      }
    }
  }

  parsed.sort((a, b) => (a.startSec ?? 1e9) - (b.startSec ?? 1e9));
  for (let i = 0; i < parsed.length; i += 1) {
    const cur = parsed[i];
    const next = parsed[i + 1];
    if (cur.startSec !== null && next?.startSec !== null && next && next.startSec > cur.startSec) {
      cur.endSec = Number((next.startSec - 0.05).toFixed(2));
    } else if (cur.startSec !== null) {
      cur.endSec = Number((cur.startSec + 3.0).toFixed(2));
    }
  }
  return parsed;
}

export function parseLyricsFile(fileName: string, content: string): LyricLine[] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.srt') || lower.endsWith('.vtt') || content.includes('-->')) {
    const cues = parseSrtOrVtt(content);
    return cues.map((cue) => ({
      id: createId('lyr'),
      text: cue.text,
      startSec: cue.start,
      endSec: cue.end,
    }));
  }
  if (lower.endsWith('.lrc') || /\[\d{1,2}:\d{2}/.test(content)) {
    return parseLrc(content);
  }
  return syncLinesFromPlainText(content, []);
}
