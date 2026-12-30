import type { TimeMs } from '../core/schema.ts';
import type { CaptionCue } from './captions.ts';
import type {
  WhisperExecutionDevice,
  WhisperWorkerPhase,
  WhisperWorkerResponse,
  WhisperWorkerTranscribeMessage,
} from './whisperWorker.ts';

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

export const WHISPER_TARGET_SAMPLE_RATE = 16_000;
export const DEFAULT_WHISPER_MODEL_ID = 'onnx-community/whisper-tiny.en';

/**
 * Resamples a mono PCM buffer to `targetSampleRate` (default 16 kHz for Whisper)
 * using box-averaged downsampling or linear interpolation when upsampling.
 */
export function resampleMonoPcm(
  samples: Float32Array,
  sourceSampleRate: number,
  targetSampleRate = WHISPER_TARGET_SAMPLE_RATE
): Float32Array {
  if (samples.length === 0 || sourceSampleRate <= 0 || targetSampleRate <= 0) {
    return new Float32Array(0);
  }
  if (sourceSampleRate === targetSampleRate) {
    return new Float32Array(samples);
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const targetLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(targetLen);

  if (ratio > 1) {
    // Downsample with box averaging to reduce aliasing
    for (let i = 0; i < targetLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += samples[j];
      }
      out[i] = sum / (end - start);
    }
  } else {
    // Upsample with linear interpolation
    for (let i = 0; i < targetLen; i++) {
      const srcIdx = i * ratio;
      const i0 = Math.min(samples.length - 1, Math.floor(srcIdx));
      const i1 = Math.min(samples.length - 1, i0 + 1);
      const frac = srcIdx - i0;
      out[i] = samples[i0] + (samples[i1] - samples[i0]) * frac;
    }
  }

  return out;
}

/**
 * Decodes an encoded audio/video `ArrayBuffer` and downmixes/resamples it to
 * a 16 kHz mono `Float32Array` via `AudioContext.decodeAudioData` + `OfflineAudioContext`.
 */
export async function extractMono16kPcmFromArrayBuffer(
  encodedBuffer: ArrayBuffer
): Promise<Float32Array> {
  if (typeof AudioContext !== 'function' || typeof OfflineAudioContext !== 'function') {
    throw new Error('Web Audio API (AudioContext / OfflineAudioContext) is unavailable in this environment.');
  }

  const decodeCtx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(encodedBuffer.slice(0));
  } finally {
    await decodeCtx.close();
  }

  const targetLength = Math.max(1, Math.ceil(decoded.duration * WHISPER_TARGET_SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, targetLength, WHISPER_TARGET_SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();
  return new Float32Array(rendered.getChannelData(0));
}

/**
 * Fetches a local object URL or media URL and extracts a 16 kHz mono `Float32Array`.
 */
export async function extractMono16kPcmFromUrl(mediaUrl: string): Promise<Float32Array> {
  const response = await fetch(mediaUrl);
  if (!response.ok) {
    throw new Error(`Failed to read media for transcription (HTTP ${response.status})`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return extractMono16kPcmFromArrayBuffer(arrayBuffer);
}

export interface WhisperProgressEvent {
  phase: WhisperWorkerPhase;
  percent: number;
  message: string;
}

export interface WorkerLike {
  onmessage: ((event: MessageEvent<WhisperWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: WhisperWorkerTranscribeMessage, transfer?: Transferable[]): void;
  terminate(): void;
}

export interface WhisperWorkerAdapterOptions {
  modelId?: string;
  /** Optional factory override for unit testing without a browser Worker runtime. */
  createWorker?: () => WorkerLike;
}

export interface WhisperWorkerTranscribeOptions {
  language?: string;
  wrapOptions?: CaptionWrapOptions;
  onProgress?: (event: WhisperProgressEvent) => void;
}

export interface WhisperWorkerTranscribeResult {
  segments: TranscriptSegment[];
  cues: CaptionCue[];
  engine: 'whisper-transformers' | 'vad-stub';
  device?: WhisperExecutionDevice;
  notice?: string;
}

export interface WhisperWorkerAdapter {
  isWorkerActive(): boolean;
  transcribe(
    audio16k: Float32Array,
    options?: WhisperWorkerTranscribeOptions
  ): Promise<WhisperWorkerTranscribeResult>;
  terminate(): void;
}

/**
 * Creates a lazy Web Worker adapter for Whisper auto-captions.
 * The worker is never spawned until `transcribe()` is called, keeping startup cost at zero.
 */
export function createWhisperWorkerAdapter(
  options: WhisperWorkerAdapterOptions = {}
): WhisperWorkerAdapter {
  const modelId = options.modelId ?? DEFAULT_WHISPER_MODEL_ID;
  const workerFactory =
    options.createWorker ??
    (() => new Worker(new URL('./whisperWorker.ts', import.meta.url), { type: 'module' }));

  let worker: WorkerLike | null = null;
  let nextJobId = 1;

  const ensureWorker = (): WorkerLike => {
    if (!worker) {
      worker = workerFactory();
    }
    return worker;
  };

  return {
    isWorkerActive(): boolean {
      return worker !== null;
    },

    transcribe(
      audio16k: Float32Array,
      transcribeOptions: WhisperWorkerTranscribeOptions = {}
    ): Promise<WhisperWorkerTranscribeResult> {
      const activeWorker = ensureWorker();
      const jobId = nextJobId++;
      // Copy buffer so transferring ownership to the worker never neuters caller memory
      const transferableAudio = new Float32Array(audio16k);

      return new Promise<WhisperWorkerTranscribeResult>((resolve, reject) => {
        const cleanup = () => {
          activeWorker.onmessage = null;
          activeWorker.onerror = null;
        };

        activeWorker.onmessage = (event: MessageEvent<WhisperWorkerResponse>) => {
          const msg = event.data;
          if (!msg || msg.id !== jobId) return;

          if (msg.type === 'progress') {
            transcribeOptions.onProgress?.({
              phase: msg.phase,
              percent: msg.percent,
              message: msg.message,
            });
          } else if (msg.type === 'result') {
            cleanup();
            const cues = segmentsToCaptionCues(msg.segments, transcribeOptions.wrapOptions);
            resolve({
              segments: msg.segments,
              cues,
              engine: msg.engine,
              ...(msg.device !== undefined ? { device: msg.device } : {}),
              ...(msg.notice !== undefined ? { notice: msg.notice } : {}),
            });
          } else if (msg.type === 'error') {
            cleanup();
            reject(new Error(msg.error));
          }
        };

        activeWorker.onerror = (event: ErrorEvent) => {
          cleanup();
          reject(new Error(event.message || 'Whisper Web Worker error'));
        };

        const payload: WhisperWorkerTranscribeMessage = {
          type: 'transcribe',
          id: jobId,
          audio: transferableAudio,
          sampleRate: WHISPER_TARGET_SAMPLE_RATE,
          modelId,
          ...(transcribeOptions.language ? { language: transcribeOptions.language } : {}),
        };

        activeWorker.postMessage(payload, [transferableAudio.buffer]);
      });
    },

    terminate(): void {
      if (worker) {
        worker.terminate();
        worker = null;
      }
    },
  };
}

