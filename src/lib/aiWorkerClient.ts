/**
 * Lazy-spawning typed client for the unified Gleedwave Studio AI Web Worker
 * (`src/workers/aiWorker.ts`).
 *
 * Importing this module loads ZERO AI runtime code or weights; the shared Web Worker
 * is instantiated on demand only when an AI task is actually invoked.
 */

import type {
  AiBackend,
  AiDevicePreference,
  AiErrorCode,
  AiErrorEvent,
  AiProgressEvent,
  AiTaskKind,
  AiWorkerRequest,
  AiWorkerResponse,
  AsrCaptionChunk,
  AsrResultEvent,
  DisposeResultEvent,
  KokoroVoiceId,
  RemoveBgResultEvent,
  SamEncodeResultEvent,
  SamMaskResultEvent,
  SamPromptPoint,
  StatusResultEvent,
  TtsResultEvent,
} from '../workers/aiWorker';

export type {
  AiBackend,
  AiDevicePreference,
  AiErrorCode,
  AiProgressEvent,
  AiTaskKind,
  AsrCaptionChunk,
  KokoroVoiceId,
  SamPromptPoint,
};

export class AiWorkerClientError extends Error {
  readonly code: AiErrorCode;
  readonly userMessage: string;
  readonly status?: number;
  readonly missingUrl?: string;

  constructor(event: AiErrorEvent) {
    super(event.error || event.userMessage);
    this.name = 'AiWorkerClientError';
    this.code = event.code;
    this.userMessage = event.userMessage;
    this.status = event.status;
    this.missingUrl = event.missingUrl;
  }
}

export interface AiCallOptions {
  device?: AiDevicePreference;
  signal?: AbortSignal;
  onProgress?: (event: AiProgressEvent) => void;
}

interface PendingCall {
  resolve: (value: AiWorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: (event: AiProgressEvent) => void;
  cleanupAbort?: () => void;
}

let sharedWorker: Worker | null = null;
let nextRequestId = 1;
const pendingCalls = new Map<number, PendingCall>();

function getOrSpawnWorker(): Worker {
  if (sharedWorker) return sharedWorker;

  const worker = new Worker(new URL('../workers/aiWorker.ts', import.meta.url), {
    type: 'module',
    name: 'gleedwave-ai-worker',
  });

  worker.onmessage = (event: MessageEvent<AiWorkerResponse>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    const pending = pendingCalls.get(msg.id);
    if (!pending) return;

    if (msg.type === 'progress') {
      pending.onProgress?.(msg);
      return;
    }

    pendingCalls.delete(msg.id);
    pending.cleanupAbort?.();

    if (msg.type === 'error') {
      pending.reject(new AiWorkerClientError(msg));
    } else {
      pending.resolve(msg);
    }
  };

  worker.onerror = (event: ErrorEvent) => {
    const detail = event.message || 'Shared AI worker encountered an unexpected error.';
    for (const [id, pending] of pendingCalls.entries()) {
      pendingCalls.delete(id);
      pending.cleanupAbort?.();
      pending.reject(
        new AiWorkerClientError({
          type: 'error',
          id,
          code: 'INFERENCE_ERROR',
          userMessage: 'The local AI runtime encountered an error. Please retry your action.',
          error: detail,
        }),
      );
    }
    sharedWorker = null;
    try {
      worker.terminate();
    } catch {
      // Ignore
    }
  };

  sharedWorker = worker;
  return worker;
}

function sendRequest<TRes extends AiWorkerResponse>(
  buildRequest: (id: number) => AiWorkerRequest,
  transfers: Transferable[] = [],
  options?: Pick<AiCallOptions, 'signal' | 'onProgress'>,
): Promise<TRes> {
  if (options?.signal?.aborted) {
    return Promise.reject(
      new AiWorkerClientError({
        type: 'error',
        id: 0,
        code: 'CANCELLED',
        userMessage: 'AI operation cancelled.',
        error: 'Cancelled',
      }),
    );
  }

  const worker = getOrSpawnWorker();
  const id = nextRequestId++;
  const req = buildRequest(id);

  return new Promise<TRes>((resolve, reject) => {
    let cleanupAbort: (() => void) | undefined;
    if (options?.signal) {
      const onAbort = () => {
        worker.postMessage({ id: nextRequestId++, type: 'cancel', targetId: id } satisfies AiWorkerRequest);
      };
      options.signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => options.signal?.removeEventListener('abort', onAbort);
    }

    pendingCalls.set(id, {
      resolve: (res) => resolve(res as TRes),
      reject,
      onProgress: options?.onProgress,
      cleanupAbort,
    });

    worker.postMessage(req, transfers);
  });
}

export async function runBackgroundRemoval(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: AiCallOptions & { returnCutoutRgba?: boolean },
): Promise<{
  alpha: Uint8ClampedArray;
  cutoutRgba?: Uint8ClampedArray;
  width: number;
  height: number;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}> {
  const rgbaCopy = new Uint8ClampedArray(rgba);
  const res = await sendRequest<RemoveBgResultEvent>(
    (id) => ({
      id,
      type: 'remove-bg',
      width,
      height,
      rgba: rgbaCopy.buffer,
      returnCutoutRgba: options?.returnCutoutRgba,
      device: options?.device ?? 'auto',
    }),
    [rgbaCopy.buffer],
    options,
  );
  return {
    alpha: new Uint8ClampedArray(res.alpha),
    cutoutRgba: res.cutoutRgba ? new Uint8ClampedArray(res.cutoutRgba) : undefined,
    width: res.width,
    height: res.height,
    modelId: res.modelId,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

export async function encodeSam2Image(
  imageKey: string,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: AiCallOptions,
): Promise<{
  imageKey: string;
  width: number;
  height: number;
  cached: boolean;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}> {
  const rgbaCopy = new Uint8ClampedArray(rgba);
  const res = await sendRequest<SamEncodeResultEvent>(
    (id) => ({
      id,
      type: 'sam-encode',
      imageKey,
      width,
      height,
      rgba: rgbaCopy.buffer,
      device: options?.device ?? 'auto',
    }),
    [rgbaCopy.buffer],
    options,
  );
  return {
    imageKey: res.imageKey,
    width: res.width,
    height: res.height,
    cached: res.cached,
    modelId: res.modelId,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

export async function runSam2Mask(
  params: {
    imageKey: string;
    width: number;
    height: number;
    rgba?: Uint8ClampedArray;
    points: SamPromptPoint[];
    normalized?: boolean;
    multimaskOutput?: boolean;
    maskThreshold?: number;
  },
  options?: AiCallOptions,
): Promise<{
  alpha: Uint8ClampedArray;
  imageKey: string;
  width: number;
  height: number;
  iouScore: number;
  selectedMaskIndex: number;
  candidateCount: number;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}> {
  let rgbaBuf: ArrayBuffer | undefined;
  const transfers: Transferable[] = [];
  if (params.rgba) {
    const copy = new Uint8ClampedArray(params.rgba);
    rgbaBuf = copy.buffer;
    transfers.push(rgbaBuf);
  }
  const res = await sendRequest<SamMaskResultEvent>(
    (id) => ({
      id,
      type: 'sam-mask',
      imageKey: params.imageKey,
      width: params.width,
      height: params.height,
      rgba: rgbaBuf,
      points: params.points,
      normalized: params.normalized ?? true,
      multimaskOutput: params.multimaskOutput ?? true,
      maskThreshold: params.maskThreshold ?? 0.0,
      device: options?.device ?? 'auto',
    }),
    transfers,
    options,
  );
  return {
    alpha: new Uint8ClampedArray(res.alpha),
    imageKey: res.imageKey,
    width: res.width,
    height: res.height,
    iouScore: res.iouScore,
    selectedMaskIndex: res.selectedMaskIndex,
    candidateCount: res.candidateCount,
    modelId: res.modelId,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

export async function runKokoroVoiceover(
  text: string,
  options?: AiCallOptions & {
    voice?: KokoroVoiceId | string;
    speed?: number;
    includeWav?: boolean;
  },
): Promise<{
  pcm: Float32Array;
  sampleRate: number;
  durationSec: number;
  wavBlob?: Blob;
  voice: KokoroVoiceId;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}> {
  const res = await sendRequest<TtsResultEvent>(
    (id) => ({
      id,
      type: 'tts',
      text,
      voice: options?.voice,
      speed: options?.speed,
      includeWav: options?.includeWav ?? true,
      device: options?.device ?? 'auto',
    }),
    [],
    options,
  );
  return {
    pcm: new Float32Array(res.pcm),
    sampleRate: res.sampleRate,
    durationSec: res.durationSec,
    wavBlob: res.wav ? new Blob([res.wav], { type: 'audio/wav' }) : undefined,
    voice: res.voice,
    modelId: res.modelId,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

export async function runMoonshineCaptions(
  audioPcm: Float32Array,
  sampleRate = 16000,
  options?: AiCallOptions & {
    chunkLengthS?: number;
    strideLengthS?: number;
    returnTimestamps?: boolean;
  },
): Promise<{
  text: string;
  chunks: AsrCaptionChunk[];
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}> {
  const copy = new Float32Array(audioPcm);
  const res = await sendRequest<AsrResultEvent>(
    (id) => ({
      id,
      type: 'asr',
      audio: copy.buffer,
      sampleRate,
      chunkLengthS: options?.chunkLengthS,
      strideLengthS: options?.strideLengthS,
      returnTimestamps: options?.returnTimestamps ?? false,
      device: options?.device ?? 'auto',
    }),
    [copy.buffer],
    options,
  );
  return {
    text: res.text,
    chunks: res.chunks,
    modelId: res.modelId,
    backend: res.backend,
    elapsedMs: res.elapsedMs,
  };
}

export async function getAiRuntimeStatus(): Promise<Omit<StatusResultEvent, 'type' | 'id' | 'task'>> {
  const res = await sendRequest<StatusResultEvent>((id) => ({ id, type: 'status' }));
  return {
    activeTask: res.activeTask,
    activeModelId: res.activeModelId,
    activeBackend: res.activeBackend,
    webGpuAvailable: res.webGpuAvailable,
    crossOriginIsolated: res.crossOriginIsolated,
    modelsBaseUrl: res.modelsBaseUrl,
    mirroredVoices: res.mirroredVoices,
  };
}

export async function disposeAiRuntime(): Promise<AiTaskKind | null> {
  if (!sharedWorker) return null;
  const res = await sendRequest<DisposeResultEvent>((id) => ({ id, type: 'dispose' }));
  return res.disposedTask;
}

export function terminateAiWorker(): void {
  if (!sharedWorker) return;
  for (const [id, pending] of pendingCalls.entries()) {
    pendingCalls.delete(id);
    pending.cleanupAbort?.();
    pending.reject(
      new AiWorkerClientError({
        type: 'error',
        id,
        code: 'CANCELLED',
        userMessage: 'AI worker was terminated.',
        error: 'Worker terminated',
      }),
    );
  }
  sharedWorker.terminate();
  sharedWorker = null;
}
