/**
 * Lazy-loaded Whisper WebGPU/WASM Web Worker for client-side Auto-Captions.
 *
 * Dynamically imports `@huggingface/transformers` ONLY inside this Web Worker
 * when the user clicks Auto-Captions, keeping the main `CutV2Page` chunk lean
 * with zero static model weights or ONNX runtime imports on startup.
 *
 * Defaults to `onnx-community/whisper-tiny.en` with quantized WebGPU execution
 * and automatic WASM fallback (`dtype: 'q8'`), caching weights in the browser
 * for offline reuse. If model download fails or the browser is offline with an
 * uncached model, gracefully falls back to the pure-TS RMS energy/VAD segmenter.
 */
import type { TranscriptSegment } from './whisperAdapter.ts';

export type WhisperWorkerPhase = 'downloading' | 'transcribing';
export type WhisperExecutionDevice = 'webgpu' | 'wasm';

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
  device?: WhisperExecutionDevice;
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

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<WhisperWorkerTranscribeMessage>) => void) | null;
  postMessage(message: WhisperWorkerResponse): void;
}

const DEFAULT_MODEL_ID = 'onnx-community/whisper-tiny.en';
const workerScope = globalThis as unknown as WorkerScopeLike;

let cachedModelId: string | null = null;
let cachedDevice: WhisperExecutionDevice | null = null;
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

async function detectWebGpuAdapter(): Promise<boolean> {
  try {
    const nav = globalThis.navigator as
      | (Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } })
      | undefined;
    if (!nav?.gpu || typeof nav.gpu.requestAdapter !== 'function') {
      return false;
    }
    const adapter = await nav.gpu.requestAdapter();
    return adapter !== null;
  } catch {
    return false;
  }
}

async function loadWhisperPipeline(
  id: number,
  modelId: string
): Promise<{ asr: TransformersAsrPipeline; device: WhisperExecutionDevice }> {
  if (cachedPipeline && cachedModelId === modelId && cachedDevice) {
    return { asr: cachedPipeline, device: cachedDevice };
  }

  // Dynamic import keeps @huggingface/transformers completely out of CutV2Page's chunk
  const transformers = await import('@huggingface/transformers');
  transformers.env.allowLocalModels = false;
  transformers.env.useBrowserCache = true;

  const preferWebGpu = await detectWebGpuAdapter();
  const deviceOrder: WhisperExecutionDevice[] = preferWebGpu ? ['webgpu', 'wasm'] : ['wasm'];

  let lastError: unknown = null;

  for (const device of deviceOrder) {
    const deviceLabel = device === 'webgpu' ? 'WebGPU' : 'WASM';
    emitProgress(id, 'downloading', 8, `Downloading ${modelId} (${deviceLabel})…`);

    try {
      const asr = (await transformers.pipeline('automatic-speech-recognition', modelId, {
        device,
        dtype: 'q8',
        progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
          const rawPct = typeof info.progress === 'number' ? info.progress : 20;
          const fileSuffix = info.file ? ` (${info.file.split('/').pop()})` : '';
          emitProgress(
            id,
            'downloading',
            10 + rawPct * 0.6,
            `Downloading model${fileSuffix}…`
          );
        },
      })) as unknown as TransformersAsrPipeline;

      cachedPipeline = asr;
      cachedModelId = modelId;
      cachedDevice = device;
      return { asr, device };
    } catch (err: unknown) {
      lastError = err;
      if (device === 'webgpu') {
        emitProgress(id, 'downloading', 12, 'WebGPU unavailable — falling back to WASM…');
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to load Whisper model for WebGPU or WASM');
}

/**
 * Pure-TS RMS energy/VAD fallback used when model download fails or the
 * browser is offline with an uncached model.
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
        text: `[VAD Speech Segment ${segIndex}]`,
      });
      segIndex++;
    }
  }

  return segments;
}

function mapChunksToSegments(
  output: TransformersAsrOutput,
  durationSec: number
): TranscriptSegment[] {
  const chunks = output.chunks ?? [];
  const segments: TranscriptSegment[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const text = (chunk.text ?? '').trim();
    if (!text) continue;
    const startSec =
      typeof chunk.timestamp?.[0] === 'number' && Number.isFinite(chunk.timestamp[0])
        ? Math.max(0, chunk.timestamp[0])
        : segments.length > 0
          ? segments[segments.length - 1].endSec
          : 0;
    const endSec =
      typeof chunk.timestamp?.[1] === 'number' && Number.isFinite(chunk.timestamp[1])
        ? Math.max(startSec, chunk.timestamp[1])
        : Math.max(startSec + 0.4, durationSec);
    segments.push({ text, startSec, endSec });
  }

  if (segments.length === 0 && output.text && output.text.trim().length > 0) {
    segments.push({
      text: output.text.trim(),
      startSec: 0,
      endSec: Math.max(0.5, durationSec),
    });
  }

  return segments;
}

workerScope.onmessage = async (event: MessageEvent<WhisperWorkerTranscribeMessage>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'transcribe') return;

  const { id, audio, sampleRate, language } = msg;
  const modelId = msg.modelId || DEFAULT_MODEL_ID;
  const durationSec = sampleRate > 0 ? audio.length / sampleRate : 0;

  try {
    emitProgress(id, 'downloading', 5, `Loading ${modelId}…`);
    const { asr, device } = await loadWhisperPipeline(id, modelId);

    const deviceLabel = device === 'webgpu' ? 'WebGPU' : 'WASM';
    emitProgress(id, 'transcribing', 75, `Transcribing audio (${deviceLabel})…`);

    const isEnglishOnly = modelId.endsWith('.en');
    const output = await asr(audio, {
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
      ...(!isEnglishOnly && language ? { language } : {}),
    });

    const segments = mapChunksToSegments(output, durationSec);
    emitProgress(id, 'transcribing', 100, `Transcription complete (${deviceLabel})`);

    workerScope.postMessage({
      type: 'result',
      id,
      segments,
      language,
      engine: 'whisper-transformers',
      device,
    });
  } catch (err: unknown) {
    // Graceful fallback to pure-TS RMS/VAD segmenter when offline or model download fails
    const reason = err instanceof Error ? err.message : String(err);
    emitProgress(id, 'transcribing', 85, 'Model unavailable — running offline VAD fallback…');
    const segments = buildVadStubSegments(audio, sampleRate);
    emitProgress(id, 'transcribing', 100, 'Fallback captions ready');

    workerScope.postMessage({
      type: 'result',
      id,
      segments,
      language,
      engine: 'vad-stub',
      notice: `Whisper model unavailable (${reason}); generated offline VAD fallback segments.`,
    });
  }
};
