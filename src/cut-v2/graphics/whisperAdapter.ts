import type { TimeMs } from '../core/schema.ts';
import type { CaptionCue } from './captions.ts';

export interface TranscriptWord {
  text: string;
  /** Word start time in seconds. */
  startSec: number;
  /** Word end time in seconds. */
  endSec: number;
  confidence?: number;
}

export interface TranscriptSegment {
  text: string;
  /** Segment start time in seconds. */
  startSec: number;
  /** Segment end time in seconds. */
  endSec: number;
  /** Optional word-level timestamps from Whisper (`return_timestamps: 'word'`). */
  words?: readonly TranscriptWord[];
  speaker?: string;
}

export interface TranscriptionRequest {
  /** Mono PCM audio buffer (typically 16 kHz for Whisper). */
  audio: Float32Array;
  sampleRate: number;
  language?: string;
  signal?: AbortSignal;
}

export interface TranscriptionResult {
  segments: TranscriptSegment[];
  language?: string;
}

export type TranscriberFn = (request: TranscriptionRequest) => Promise<TranscriptionResult>;

export interface CaptionWrapOptions {
  /** Maximum characters per caption line (default: 42). */
  maxCharsPerLine?: number;
  /** Maximum lines per caption cue (default: 2). */
  maxLinesPerCue?: number;
  /** Maximum duration of a single cue in ms (default: 5000). */
  maxCueDurationMs?: TimeMs;
  /** Minimum duration of a single cue in ms when space permits (default: 600). */
  minCueDurationMs?: TimeMs;
  /** Pause gap between consecutive words (ms) that forces a new cue (default: 700). */
  maxGapMs?: TimeMs;
  /** Prefix for generated cue IDs (default: 'cap'). */
  idPrefix?: string;
}

export const DEFAULT_CAPTION_WRAP_OPTIONS: Required<CaptionWrapOptions> = {
  maxCharsPerLine: 42,
  maxLinesPerCue: 2,
  maxCueDurationMs: 5000,
  minCueDurationMs: 600,
  maxGapMs: 700,
  idPrefix: 'cap',
};

function secToMs(sec: number): TimeMs {
  return Math.max(0, Math.round((Number.isFinite(sec) ? sec : 0) * 1000));
}

/**
 * Wraps a list of tokens into balanced lines of at most `maxCharsPerLine` characters.
 */
function packWordsIntoLines(words: readonly string[], maxCharsPerLine: number): string[] {
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

function splitLongWord(word: string, maxChars: number): string[] {
  if (word.length <= maxChars) return [word];
  const parts: string[] = [];
  for (let i = 0; i < word.length; i += maxChars) {
    parts.push(word.slice(i, i + maxChars));
  }
  return parts;
}

function normalizeTokens(text: string, maxCharsPerLine: number): string[] {
  const rawTokens = text.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const parts = splitLongWord(rawTokens[i], maxCharsPerLine);
    for (let j = 0; j < parts.length; j++) {
      out.push(parts[j]);
    }
  }
  return out;
}

function finalizeCueTiming(cues: CaptionCue[], minCueDurationMs: TimeMs): CaptionCue[] {
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (cue.endMs < cue.startMs) {
      cue.endMs = cue.startMs;
    }
    if (cue.endMs - cue.startMs < minCueDurationMs) {
      const nextStart = i + 1 < cues.length ? cues[i + 1].startMs : Infinity;
      cue.endMs = Math.min(nextStart, cue.startMs + minCueDurationMs);
    }
    // Enforce non-overlapping order
    if (i > 0 && cue.startMs < cues[i - 1].endMs) {
      cue.startMs = cues[i - 1].endMs;
      if (cue.endMs < cue.startMs) {
        cue.endMs = cue.startMs;
      }
    }
  }
  return cues;
}

/**
 * Converts raw Whisper word-level or segment-level transcription output into
 * clean, line-wrapped `CaptionCue[]` tracks.
 */
export function segmentsToCaptionCues(
  segments: readonly TranscriptSegment[],
  options: CaptionWrapOptions = {}
): CaptionCue[] {
  const maxCharsPerLine = Math.max(8, Math.floor(options.maxCharsPerLine ?? DEFAULT_CAPTION_WRAP_OPTIONS.maxCharsPerLine));
  const maxLinesPerCue = Math.max(1, Math.floor(options.maxLinesPerCue ?? DEFAULT_CAPTION_WRAP_OPTIONS.maxLinesPerCue));
  const maxCueDurationMs = Math.max(200, options.maxCueDurationMs ?? DEFAULT_CAPTION_WRAP_OPTIONS.maxCueDurationMs);
  const minCueDurationMs = Math.max(0, options.minCueDurationMs ?? DEFAULT_CAPTION_WRAP_OPTIONS.minCueDurationMs);
  const maxGapMs = Math.max(0, options.maxGapMs ?? DEFAULT_CAPTION_WRAP_OPTIONS.maxGapMs);
  const idPrefix = options.idPrefix ?? DEFAULT_CAPTION_WRAP_OPTIONS.idPrefix;

  const cues: CaptionCue[] = [];

  const pushCue = (startMs: TimeMs, endMs: TimeMs, lines: string[], speaker?: string) => {
    const text = lines.join('\n').trim();
    if (text.length === 0) return;
    const cue: CaptionCue = {
      id: `${idPrefix}-${cues.length + 1}`,
      startMs,
      endMs: Math.max(startMs, endMs),
      text,
    };
    if (speaker) cue.speaker = speaker;
    cues.push(cue);
  };

  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    const hasWords = seg.words !== undefined && seg.words.length > 0;

    if (hasWords && seg.words) {
      let chunkWords: string[] = [];
      let chunkStartMs = 0;
      let chunkEndMs = 0;

      const flushChunk = () => {
        if (chunkWords.length === 0) return;
        const lines = packWordsIntoLines(chunkWords, maxCharsPerLine);
        pushCue(chunkStartMs, chunkEndMs, lines, seg.speaker);
        chunkWords = [];
      };

      for (let w = 0; w < seg.words.length; w++) {
        const wordObj = seg.words[w];
        const token = wordObj.text.trim();
        if (token.length === 0) continue;

        const wStart = secToMs(wordObj.startSec);
        const wEnd = Math.max(wStart, secToMs(wordObj.endSec));

        if (chunkWords.length === 0) {
          chunkWords.push(token);
          chunkStartMs = wStart;
          chunkEndMs = wEnd;
          continue;
        }

        const gapMs = wStart - chunkEndMs;
        const durationIfAdded = wEnd - chunkStartMs;
        const candidateLines = packWordsIntoLines([...chunkWords, token], maxCharsPerLine);

        const exceedsLines = candidateLines.length > maxLinesPerCue;
        const exceedsDuration = durationIfAdded > maxCueDurationMs;
        const exceedsGap = gapMs > maxGapMs;

        if (exceedsLines || exceedsDuration || exceedsGap) {
          flushChunk();
          chunkWords.push(token);
          chunkStartMs = wStart;
          chunkEndMs = wEnd;
        } else {
          chunkWords.push(token);
          chunkEndMs = wEnd;
        }
      }

      flushChunk();
    } else {
      // Segment-level timestamps only: wrap into lines, group by maxLinesPerCue,
      // and distribute timing proportionally by character count.
      const tokens = normalizeTokens(seg.text, maxCharsPerLine);
      if (tokens.length === 0) continue;

      const allLines = packWordsIntoLines(tokens, maxCharsPerLine);
      const groups: string[][] = [];
      for (let i = 0; i < allLines.length; i += maxLinesPerCue) {
        groups.push(allLines.slice(i, i + maxLinesPerCue));
      }

      const segStartMs = secToMs(seg.startSec);
      const segEndMs = Math.max(segStartMs, secToMs(seg.endSec));
      const segDurationMs = segEndMs - segStartMs;

      const weights = groups.map((g) => Math.max(1, g.join(' ').length));
      const totalWeight = weights.reduce((acc, w) => acc + w, 0);

      let cursorMs = segStartMs;
      for (let g = 0; g < groups.length; g++) {
        const isLast = g === groups.length - 1;
        const sliceMs = isLast
          ? segEndMs - cursorMs
          : Math.round((segDurationMs * weights[g]) / totalWeight);
        const endMs = isLast ? segEndMs : Math.min(segEndMs, cursorMs + sliceMs);
        pushCue(cursorMs, endMs, groups[g], seg.speaker);
        cursorMs = endMs;
      }
    }
  }

  return finalizeCueTiming(cues, minCueDurationMs);
}

export interface LazyWhisperAdapter {
  /** Returns true once the underlying Whisper transcriber has finished loading. */
  isLoaded(): boolean;
  /** Lazily triggers loading of the Whisper transcriber without running inference. */
  preload(): Promise<void>;
  /** Lazily loads the transcriber (if needed), runs transcription, and returns wrapped cues. */
  transcribe(
    request: TranscriptionRequest,
    wrapOptions?: CaptionWrapOptions
  ): Promise<{ result: TranscriptionResult; cues: CaptionCue[] }>;
}

/**
 * Wraps an async dynamic-import loader for a client-side Whisper engine so zero
 * model weights or WASM/WebGPU runtimes are loaded at application startup.
 */
export function createLazyWhisperAdapter(
  loader: () => Promise<TranscriberFn>
): LazyWhisperAdapter {
  let loadedFn: TranscriberFn | null = null;
  let pendingPromise: Promise<TranscriberFn> | null = null;

  const ensureLoaded = (): Promise<TranscriberFn> => {
    if (loadedFn) return Promise.resolve(loadedFn);
    if (!pendingPromise) {
      pendingPromise = loader()
        .then((fn) => {
          loadedFn = fn;
          return fn;
        })
        .catch((err: unknown) => {
          pendingPromise = null;
          throw err;
        });
    }
    return pendingPromise;
  };

  return {
    isLoaded(): boolean {
      return loadedFn !== null;
    },
    async preload(): Promise<void> {
      await ensureLoaded();
    },
    async transcribe(
      request: TranscriptionRequest,
      wrapOptions?: CaptionWrapOptions
    ): Promise<{ result: TranscriptionResult; cues: CaptionCue[] }> {
      const transcriber = await ensureLoaded();
      const result = await transcriber(request);
      const cues = segmentsToCaptionCues(result.segments, wrapOptions);
      return { result, cues };
    },
  };
}
