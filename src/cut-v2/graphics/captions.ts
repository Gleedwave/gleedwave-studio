import type { TimeMs } from '../core/schema.ts';

export interface CaptionCue {
  id: string;
  startMs: TimeMs;
  endMs: TimeMs;
  /** Cue text; multi-line cues are separated by `\n`. */
  text: string;
  speaker?: string;
}

export interface ParseCaptionsOptions {
  /** Strip HTML and WebVTT inline tags such as `<i>`, `<b>`, `<c>`, `<v>` (default: true). */
  stripHtml?: boolean;
}

const TIMESTAMP_RE = /^(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{1,3})$/;
const CUE_TIMING_RE = /^((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{1,3})/;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function pad3(n: number): string {
  if (n < 10) return `00${n}`;
  if (n < 100) return `0${n}`;
  return `${n}`;
}

/**
 * Parses an SRT (`HH:MM:SS,mmm`) or WebVTT (`HH:MM:SS.mmm` / `MM:SS.mmm`)
 * timestamp into milliseconds. Returns `NaN` if invalid.
 */
export function parseTimestampMs(raw: string): TimeMs {
  const match = TIMESTAMP_RE.exec(raw.trim());
  if (!match) return Number.NaN;

  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  const minutes = Number.parseInt(match[2], 10);
  const seconds = Number.parseInt(match[3], 10);
  const fracStr = match[4];
  const millis = Number.parseInt(fracStr.padEnd(3, '0'), 10);

  if (minutes >= 60 || seconds >= 60) return Number.NaN;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
}

function formatTimestamp(ms: TimeMs, separator: ',' | '.'): string {
  const clamped = Math.max(0, Math.round(Number.isFinite(ms) ? ms : 0));
  const hours = Math.floor(clamped / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1_000);
  const millis = clamped % 1_000;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}${separator}${pad3(millis)}`;
}

export function formatSrtTimestamp(ms: TimeMs): string {
  return formatTimestamp(ms, ',');
}

export function formatVttTimestamp(ms: TimeMs): string {
  return formatTimestamp(ms, '.');
}

/**
 * Strips HTML / WebVTT inline formatting tags (e.g. `<i>`, `<b>`, `<c.yellow>`,
 * `<v Speaker>`, `<00:01:02.500>`) and decodes basic HTML entities.
 */
export function stripCaptionTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function extractVoiceSpeaker(raw: string): string | undefined {
  const match = /<v(?:\.[^>\s]+)?\s+([^>]+)>/i.exec(raw);
  return match ? match[1].trim() : undefined;
}

function parseBlocks(source: string, isVtt: boolean, options: ParseCaptionsOptions = {}): CaptionCue[] {
  const stripHtml = options.stripHtml ?? true;
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: CaptionCue[] = [];

  for (let b = 0; b < blocks.length; b++) {
    const lines = blocks[b]
      .split('\n')
      .map((line) => line.trimEnd())
      .filter((line) => line.trim().length > 0);

    if (lines.length === 0) continue;

    if (isVtt) {
      const first = lines[0].trim();
      if (
        first.startsWith('WEBVTT') ||
        first.startsWith('NOTE') ||
        first.startsWith('STYLE') ||
        first.startsWith('REGION')
      ) {
        continue;
      }
    }

    // Find the timing line (either line 0 or line 1 after a cue id/index)
    let timingLineIdx = -1;
    let timingMatch: RegExpExecArray | null = null;
    for (let i = 0; i < Math.min(2, lines.length); i++) {
      const m = CUE_TIMING_RE.exec(lines[i].trim());
      if (m) {
        timingLineIdx = i;
        timingMatch = m;
        break;
      }
    }

    if (timingLineIdx < 0 || !timingMatch) continue;

    const startMs = parseTimestampMs(timingMatch[1]);
    const endMs = parseTimestampMs(timingMatch[2]);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      continue;
    }

    const rawText = lines.slice(timingLineIdx + 1).join('\n');
    const speaker = isVtt ? extractVoiceSpeaker(rawText) : undefined;
    const text = (stripHtml ? stripCaptionTags(rawText) : rawText).trim();
    const id =
      timingLineIdx > 0 && lines[0].trim().length > 0
        ? lines[0].trim()
        : `cue-${cues.length + 1}`;

    const cue: CaptionCue = { id, startMs, endMs, text };
    if (speaker) {
      cue.speaker = speaker;
    }
    cues.push(cue);
  }

  return cues.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}

export function parseSrt(source: string, options?: ParseCaptionsOptions): CaptionCue[] {
  return parseBlocks(source, false, options);
}

export function parseVtt(source: string, options?: ParseCaptionsOptions): CaptionCue[] {
  return parseBlocks(source, true, options);
}

export function parseCaptions(source: string, options?: ParseCaptionsOptions): CaptionCue[] {
  const trimmed = source.replace(/^\uFEFF/, '').trimStart();
  return trimmed.startsWith('WEBVTT') ? parseVtt(source, options) : parseSrt(source, options);
}

export function formatSrt(cues: readonly CaptionCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${cue.text}`
    )
    .join('\n\n');
}

export function formatVtt(cues: readonly CaptionCue[]): string {
  const body = cues
    .map((cue) => {
      const header = cue.id ? `${cue.id}\n` : '';
      const text = cue.speaker ? `<v ${cue.speaker}>${cue.text}` : cue.text;
      return `${header}${formatVttTimestamp(cue.startMs)} --> ${formatVttTimestamp(cue.endMs)}\n${text}`;
    })
    .join('\n\n');
  return body.length > 0 ? `WEBVTT\n\n${body}` : 'WEBVTT\n';
}

/**
 * Binary-search lookup for the active cue at `timeMs` (`startMs <= timeMs < endMs`).
 * Assumes `cues` is sorted ascending by `startMs`.
 */
export function getActiveCue(cues: readonly CaptionCue[], timeMs: TimeMs): CaptionCue | null {
  if (cues.length === 0) return null;

  // Binary search for the rightmost cue with startMs <= timeMs
  let lo = 0;
  let hi = cues.length - 1;
  let candidate = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].startMs <= timeMs) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (candidate < 0) return null;

  // Walk backwards across any overlapping cues starting <= timeMs
  for (let i = candidate; i >= 0; i--) {
    const cue = cues[i];
    if (timeMs >= cue.startMs && timeMs < cue.endMs) {
      return cue;
    }
    // If cues are non-overlapping, stop immediately when we pass the previous cue
    if (i < candidate && cue.endMs <= cues[candidate].startMs) {
      break;
    }
  }

  return null;
}

/**
 * Shifts all cues by `offsetMs`, clamping `startMs >= 0` and dropping cues
 * whose shifted `endMs <= 0`.
 */
export function shiftCues(cues: readonly CaptionCue[], offsetMs: TimeMs): CaptionCue[] {
  const result: CaptionCue[] = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const startMs = Math.max(0, cue.startMs + offsetMs);
    const endMs = cue.endMs + offsetMs;
    if (endMs <= 0 || endMs <= startMs) continue;
    result.push({ ...cue, startMs, endMs });
  }
  return result;
}

/**
 * Clamps cues to `[0, durationMs]`, dropping cues outside the range or
 * reduced to zero duration.
 */
export function clampCuesToDuration(
  cues: readonly CaptionCue[],
  durationMs: TimeMs
): CaptionCue[] {
  if (durationMs <= 0) return [];
  const result: CaptionCue[] = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const startMs = Math.max(0, Math.min(durationMs, cue.startMs));
    const endMs = Math.max(0, Math.min(durationMs, cue.endMs));
    if (endMs <= startMs) continue;
    result.push({ ...cue, startMs, endMs });
  }
  return result;
}
