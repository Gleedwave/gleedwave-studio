/**
 * Lazy-loaded Whisper WASM Web Worker for client-side Auto-Captions.
 *
 * Installation note for full local Whisper ONNX/WASM inference:
 *   npm install @huggingface/transformers
 *
 * When `@huggingface/transformers` is installed, this worker dynamically loads
 * `Xenova/whisper-tiny.en` (or a caller-supplied `modelId`) on demand inside
 * the worker thread so zero model weights or ONNX runtimes are bundled into
 * the main CutV2Page startup chunk.
 *
 * When `@huggingface/transformers` is not installed, the worker falls back to
 * a lightweight RMS energy/VAD segmenter so the UI flow, progress bar, and
 * SRT/VTT export pipeline remain testable end-to-end without blocking startup.
 */
import type { TranscriptSegment, TranscriptWord } from './whisperAdapter.ts';

export type WhisperWorkerPhase = 'downloading' | 'transcribing';

export interface WhisperWorkerTranscribeMessage {
  type: 'transcribe';
  id: number;
  audio: Float32Array;
  sampleRate: number;
  modelId: string;
  language?: string;
}

export interface WhisperWorkerProgressMessage {
  type: 'progress';
  id: number;
  phase: WhisperWorkerPhase;
  percent: number;
  message: string;
}

export interface WhisperWorkerResultMessage {
  type: 'result';
  id: number;
  segments: TranscriptSegment[];
  language?: string;
  engine: 'whisper-transformers' | 'vad-stub';
  notice?: string;
}

export interface WhisperWorkerErrorMessage {
  type: 'error';
  id: number;
  error: string;
}

export type WhisperWorkerResponse =
  | WhisperWorkerProgressMessage
  | WhisperWorkerResultMessage
  | WhisperWorkerErrorMessage;

interface TransformersChunk {
  text?: string;
  timestamp?: [number | null, number | null];
}

interface TransformersAsrOutput {
  text?: string;
  chunks?: TransformersChunk[];
}

type TransformersAsrPipeline = (
  audio: Float32Array,
  options?: {
    return_timestamps?: boolean | 'word';
    chunk_length_s?: number;
    stride_length_s?: number;
    language?: string;
  }
) => Promise<TransformersAsrOutput>;

interface TransformersModule {
  pipeline: (
    task: 'automatic-speech-recognition',
    model: string,
    options?: {
      progress_callback?: (info: { status?: string; progress?: number; file?: string }) => void;
    }
  ) => Promise<TransformersAsrPipeline>;
}

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<WhisperWorkerTranscribeMessage>) => void) | null;
  postMessage(message: WhisperWorkerResponse): void;
}

const workerScope = globalThis as unknown as WorkerScopeLike;

let cachedModelId: string | null = null;
let cachedPipeline: TransformersAsrPipeline | null = null;

function emitProgress(
  id: number,
  phase: WhisperWorkerPhase,
  percent: number,
  message: string
): void {
  workerScope.postMessage({
    type: 'progress',
    id,
    phase,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    message,
  });
}

async function tryLoadTransformersPipeline(
  id: number,
  modelId: string
): Promise<TransformersAsrPipeline | null> {
  if (cachedPipeline && cachedModelId === modelId) {
    return cachedPipeline;
  }

  try {
    // Dynamic specifier prevents Vite from statically bundling optional weights/runtime
    const moduleName = '@huggingface/transformers';
    const mod = (await import(/* @vite-ignore */ moduleName)) as unknown as TransformersModule;
    if (typeof mod.pipeline !== 'function') {
      return null;
    }

    emitProgress(id, 'downloading', 5, `Downloading ${modelId}…`);
    const asr = await mod.pipeline('automatic-speech-recognition', modelId, {
      progress_callback: (info) => {
        const pct = typeof info.progress === 'number' ? info.progress : 25;
        const label = info.file ? `Downloading ${info.file}…` : `Downloading ${modelId}…`;
        emitProgress(id, 'downloading', pct * 0.65, label);
      },
    });
    cachedPipeline = asr;
    cachedModelId = modelId;
    return asr;
  } catch {
    return null;
  }
}

/**
 * Lightweight energy/VAD fallback when `@huggingface/transformers` is not installed.
 * Slices 16 kHz mono PCM into speech-like active windows so caption wrapping & export
 * can be verified cleanly while guiding the user to install Whisper weights.
 */
function buildVadStubSegments(audio: Float32Array, sampleRate: number): TranscriptSegment[] {
  const durationSec = sampleRate > 0 ? audio.length / sampleRate : 0;
  if (durationSec <= 0) return [];

  const windowSamples = Math.max(1, Math.round(sampleRate * 0.25));
  const activeRanges: Array<[number, number]> = [];
  let inSpeech = false;
  let rangeStart = 0;

  for (let offset = 0; offset < audio.length; offset += windowSamples) {
    const end = Math.min(audio.length, offset + windowSamples);
    let sumSq = 0;
    for (let i = offset; i < end; i++) {
      sumSq += audio[i] * audio[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - offset));
    const sec = offset / sampleRate;

    if (rms >= 0.015 && !inSpeech) {
      inSpeech = true;
      rangeStart = sec;
    } else if (rms < 0.015 && inSpeech) {
      inSpeech = false;
      activeRanges.push([rangeStart, sec]);
    }
  }
  if (inSpeech) {
    activeRanges.push([rangeStart, durationSec]);
  }

  const finalRanges =
    activeRanges.length > 0 ? activeRanges : [[0, Math.min(durationSec, 3.0)] as [number, number]];

  const segments: TranscriptSegment[] = [];
  const sliceLenSec = 3.0;
  let segIndex = 1;

  for (const [start, end] of finalRanges) {
    for (let cursor = start; cursor < end; cursor += sliceLenSec) {
      const segEnd = Math.min(end, cursor + sliceLenSec);
      if (segEnd - cursor < 0.2) continue;
      segments.push({
        startSec: Number(cursor.toFixed(2)),
        endSec: Number(segEnd.toFixed(2)),
        text: `[Auto-Caption Segment ${segIndex}] Install @huggingface/transformers for local Whisper transcription.`,
      });
      segIndex++;
    }
  }

  return segments;
}

workerScope.onmessage = async (event: MessageEvent<WhisperWorkerTranscribeMessage>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'transcribe') return;

  const { id, audio, sampleRate, modelId, language } = msg;

  try {
    emitProgress(id, 'downloading', 10, `Downloading model (${modelId})…`);
    const asr = await tryLoadTransformersPipeline(id, modelId);

    if (asr) {
      emitProgress(id, 'transcribing', 72, 'Transcribing audio with Whisper WASM…');
      const output = await asr(audio, {
        return_timestamps: 'word',
        chunk_length_s: 30,
        stride_length_s: 5,
        ...(language ? { language } : {}),
      });

      const chunks = output.chunks ?? [];
      const words: TranscriptWord[] = [];
      for (const chunk of chunks) {
        const text = (chunk.text ?? '').trim();
        if (!text) continue;
        const startSec = chunk.timestamp?.[0] ?? 0;
        const endSec = chunk.timestamp?.[1] ?? startSec + 0.3;
        words.push({ text, startSec, endSec });
      }

      const segments: TranscriptSegment[] =
        words.length > 0
          ? [
              {
                text: (output.text ?? words.map((w) => w.text).join(' ')).trim(),
                startSec: words[0].startSec,
                endSec: words[words.length - 1].endSec,
                words,
              },
            ]
          : output.text
            ? [
                {
                  text: output.text.trim(),
                  startSec: 0,
                  endSec: sampleRate > 0 ? audio.length / sampleRate : 0,
                },
              ]
            : [];

      emitProgress(id, 'transcribing', 100, 'Transcription complete');
      workerScope.postMessage({
        type: 'result',
        id,
        segments,
        language,
        engine: 'whisper-transformers',
      });
      return;
    }

    // Adapter stub fallback when optional @huggingface/transformers package is absent
    emitProgress(id, 'downloading', 45, 'Checking local Whisper runtime…');
    await new Promise((resolve) => setTimeout(resolve, 60));
    emitProgress(id, 'transcribing', 80, 'Transcribing (VAD adapter stub)…');
    const segments = buildVadStubSegments(audio, sampleRate);
    await new Promise((resolve) => setTimeout(resolve, 60));
    emitProgress(id, 'transcribing', 100, 'Captions ready');

    workerScope.postMessage({
      type: 'result',
      id,
      segments,
      language,
      engine: 'vad-stub',
      notice:
        'Whisper WASM runtime (@huggingface/transformers) is not installed; generated VAD-timed stub cues. Run `npm install @huggingface/transformers` to enable full local Whisper transcription.',
    });
  } catch (err: unknown) {
    workerScope.postMessage({
      type: 'error',
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
