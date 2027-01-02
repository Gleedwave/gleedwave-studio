/// <reference lib="webworker" />
/**
 * Unified Lazy Client-Side AI Web Worker for Gleedwave Studio (`studio.gleedwave.ai`).
 *
 * Backed exclusively by Cloudflare R2 (`https://templates.gleedwave.ai/models/`) using
 * `@huggingface/transformers` v4 and `kokoro-js` with ZERO runtime calls to Hugging Face:
 *  - Background Removal : `BiRefNet_lite-ONNX` (MIT, fp16)
 *  - Click-to-Select    : `sam2.1-hiera-tiny-ONNX` (Apache-2.0, fp16 / q8)
 *  - AI Voiceover TTS   : `Kokoro-82M-ONNX` via `kokoro-js` (Apache-2.0, q8)
 *  - Auto-Captions ASR  : `moonshine-base-ONNX` (MIT, q8)
 *
 * Design guarantees:
 *  - Dynamic imports + lazy initialization: zero AI runtime or weights loaded on initial
 *    page load of `/photo`, `/cut`, or `/audio`.
 *  - Single active model session at a time: disposes the previous session before loading
 *    a new one to keep GPU VRAM and WASM heap light.
 *  - WebGPU acceleration with automatic fallback to multi-threaded WASM (`device: 'auto'`).
 *  - Self-hosted COEP-safe ONNX Runtime Web loaders (`/ort/*.mjs` + R2 `models/ort/*.wasm`).
 *  - Graceful handling of missing/404 R2 files with a clear user-facing notice.
 */

import type * as TransformersModule from '@huggingface/transformers';
import type * as KokoroModule from 'kokoro-js';

// ============================================================
// Configuration & Constants
// ============================================================

const DEFAULT_R2_MODELS_BASE = 'https://templates.gleedwave.ai/models/';

function resolveR2ModelsBase(): string {
  const configured =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_AI_MODELS_BASE_URL === 'string' &&
    import.meta.env.VITE_AI_MODELS_BASE_URL.trim().length > 0
      ? import.meta.env.VITE_AI_MODELS_BASE_URL.trim()
      : DEFAULT_R2_MODELS_BASE;
  return configured.endsWith('/') ? configured : `${configured}/`;
}

export const AI_R2_MODELS_BASE = resolveR2ModelsBase();

export const AI_MODEL_IDS = {
  removeBg: 'BiRefNet_lite-ONNX',
  samMask: 'sam2.1-hiera-tiny-ONNX',
  tts: 'Kokoro-82M-ONNX',
  asr: 'moonshine-base-ONNX',
} as const;

export const AI_MODEL_LABELS: Record<AiTaskKind, string> = {
  'remove-bg': 'BiRefNet Background Removal',
  'sam-mask': 'SAM 2.1 Click-to-Select Masking',
  tts: 'Kokoro-82M AI Voiceover',
  asr: 'Moonshine Auto-Captions',
};

/**
 * Mirrored voice embeddings hosted under `models/Kokoro-82M-ONNX/voices/*.bin`
 * that are also recognized by `kokoro-js`.
 */
export const KOKORO_MIRRORED_VOICES = [
  'af_bella',
  'af_nicole',
  'af_sarah',
  'af_sky',
  'am_adam',
  'am_michael',
  'bf_emma',
  'bf_isabella',
  'bm_george',
  'bm_lewis',
] as const;

export type KokoroVoiceId = (typeof KOKORO_MIRRORED_VOICES)[number];
const KOKORO_MIRRORED_VOICE_SET = new Set<string>(KOKORO_MIRRORED_VOICES);
const DEFAULT_KOKORO_VOICE: KokoroVoiceId = 'af_bella';

const MODEL_CACHE_KEY = 'gleedwave-ai-runtime-v1';

// ============================================================
// Public Typed Worker Message Protocol
// ============================================================

export type AiTaskKind = 'remove-bg' | 'sam-mask' | 'tts' | 'asr';
export type AiBackend = 'webgpu' | 'wasm';
export type AiDevicePreference = 'auto' | 'webgpu' | 'wasm';

export interface SamPromptPoint {
  /** X coordinate: normalized in [0, 1] when `normalized !== false`, or pixel coordinate otherwise. */
  x: number;
  /** Y coordinate: normalized in [0, 1] when `normalized !== false`, or pixel coordinate otherwise. */
  y: number;
  /** 1 = positive (include), 0 = negative (exclude). */
  label: 1 | 0;
}

export interface RemoveBgRequest {
  id: number;
  type: 'remove-bg';
  width: number;
  height: number;
  /** RGBA Uint8ClampedArray bytes (width * height * 4). */
  rgba: ArrayBuffer;
  /** If true, also returns cutout RGBA pixels with the computed soft alpha applied. */
  returnCutoutRgba?: boolean;
  device?: AiDevicePreference;
}

export interface SamEncodeRequest {
  id: number;
  type: 'sam-encode';
  imageKey: string;
  width: number;
  height: number;
  /** RGBA Uint8ClampedArray bytes (width * height * 4). */
  rgba: ArrayBuffer;
  device?: AiDevicePreference;
}

export interface SamMaskRequest {
  id: number;
  type: 'sam-mask';
  imageKey: string;
  width: number;
  height: number;
  /** Optional when `imageKey` is already encoded in the active SAM2 session. */
  rgba?: ArrayBuffer;
  points: SamPromptPoint[];
  /** Defaults to true (coordinates in [0, 1]). */
  normalized?: boolean;
  /** If true, selects best mask across multi-mask candidates. Defaults to true. */
  multimaskOutput?: boolean;
  /** Logit threshold for mask binarization (default 0.0). */
  maskThreshold?: number;
  device?: AiDevicePreference;
}

export interface TtsRequest {
  id: number;
  type: 'tts';
  text: string;
  voice?: KokoroVoiceId | string;
  speed?: number;
  /** If true, includes a RIFF PCM 16-bit WAV ArrayBuffer alongside raw Float32 PCM. */
  includeWav?: boolean;
  device?: AiDevicePreference;
}

export interface AsrRequest {
  id: number;
  type: 'asr';
  /** Mono Float32Array PCM samples. */
  audio: ArrayBuffer;
  /** Sample rate of `audio` in Hz (defaults to 16000; resampled to 16000 if different). */
  sampleRate?: number;
  chunkLengthS?: number;
  strideLengthS?: number;
  returnTimestamps?: boolean;
  device?: AiDevicePreference;
}

export interface DisposeRequest {
  id: number;
  type: 'dispose';
}

export interface CancelRequest {
  id: number;
  type: 'cancel';
  targetId: number;
}

export interface StatusRequest {
  id: number;
  type: 'status';
}

export type AiWorkerRequest =
  | RemoveBgRequest
  | SamEncodeRequest
  | SamMaskRequest
  | TtsRequest
  | AsrRequest
  | DisposeRequest
  | CancelRequest
  | StatusRequest;

export interface AiProgressEvent {
  type: 'progress';
  id: number;
  task: AiTaskKind;
  stage: 'loading-runtime' | 'downloading-model' | 'initializing' | 'inferring' | 'postprocessing';
  percent: number;
  message: string;
  modelId?: string;
  backend?: AiBackend;
  file?: string;
}

export interface RemoveBgResultEvent {
  type: 'result';
  id: number;
  task: 'remove-bg';
  width: number;
  height: number;
  /** Soft 8-bit alpha matte (`Uint8ClampedArray` bytes, length = width * height). */
  alpha: ArrayBuffer;
  /** Optional cutout RGBA (`Uint8ClampedArray` bytes, length = width * height * 4). */
  cutoutRgba?: ArrayBuffer;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}

export interface SamEncodeResultEvent {
  type: 'result';
  id: number;
  task: 'sam-encode';
  imageKey: string;
  width: number;
  height: number;
  cached: boolean;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}

export interface SamMaskResultEvent {
  type: 'result';
  id: number;
  task: 'sam-mask';
  imageKey: string;
  width: number;
  height: number;
  /** Binary/soft 8-bit mask (`Uint8ClampedArray` bytes, length = width * height). */
  alpha: ArrayBuffer;
  iouScore: number;
  selectedMaskIndex: number;
  candidateCount: number;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}

export interface TtsResultEvent {
  type: 'result';
  id: number;
  task: 'tts';
  /** Raw mono Float32Array PCM samples. */
  pcm: ArrayBuffer;
  sampleRate: number;
  durationSec: number;
  /** Optional 16-bit PCM WAV buffer when `includeWav` is true. */
  wav?: ArrayBuffer;
  voice: KokoroVoiceId;
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}

export interface AsrCaptionChunk {
  text: string;
  timestamp: [number, number | null];
}

export interface AsrResultEvent {
  type: 'result';
  id: number;
  task: 'asr';
  text: string;
  chunks: AsrCaptionChunk[];
  modelId: string;
  backend: AiBackend;
  elapsedMs: number;
}

export interface DisposeResultEvent {
  type: 'result';
  id: number;
  task: 'dispose';
  disposedTask: AiTaskKind | null;
}

export interface StatusResultEvent {
  type: 'result';
  id: number;
  task: 'status';
  activeTask: AiTaskKind | null;
  activeModelId: string | null;
  activeBackend: AiBackend | null;
  webGpuAvailable: boolean;
  crossOriginIsolated: boolean;
  modelsBaseUrl: string;
  mirroredVoices: readonly KokoroVoiceId[];
}

export type AiErrorCode =
  | 'MODEL_UNAVAILABLE'
  | 'REMOTE_HOST_BLOCKED'
  | 'CANCELLED'
  | 'INVALID_INPUT'
  | 'INFERENCE_ERROR';

export interface AiErrorEvent {
  type: 'error';
  id: number;
  task?: AiTaskKind | 'dispose' | 'status';
  code: AiErrorCode;
  /** Safe, clear user-facing notice suitable for displaying in a toast or banner. */
  userMessage: string;
  /** Diagnostic detail for logging. */
  error: string;
  status?: number;
  missingUrl?: string;
}

export type AiWorkerResponse =
  | AiProgressEvent
  | RemoveBgResultEvent
  | SamEncodeResultEvent
  | SamMaskResultEvent
  | TtsResultEvent
  | AsrResultEvent
  | DisposeResultEvent
  | StatusResultEvent
  | AiErrorEvent;

// ============================================================
// Structured Error Classes
// ============================================================

class ModelUnavailableError extends Error {
  readonly code: AiErrorCode = 'MODEL_UNAVAILABLE';
  readonly userMessage: string;
  readonly status?: number;
  readonly missingUrl?: string;

  constructor(userMessage: string, detail: string, status?: number, missingUrl?: string) {
    super(detail);
    this.name = 'ModelUnavailableError';
    this.userMessage = userMessage;
    this.status = status;
    this.missingUrl = missingUrl;
  }
}

class BlockedRemoteHostError extends Error {
  readonly code: AiErrorCode = 'REMOTE_HOST_BLOCKED';
  readonly userMessage: string;
  readonly blockedUrl: string;

  constructor(blockedUrl: string) {
    const msg =
      'Blocked an unexpected request to an external model host. Gleedwave Studio only loads AI models from its Cloudflare R2 mirror.';
    super(`${msg} (${blockedUrl})`);
    this.name = 'BlockedRemoteHostError';
    this.userMessage = msg;
    this.blockedUrl = blockedUrl;
  }
}

class CancelledError extends Error {
  readonly code: AiErrorCode = 'CANCELLED';

  constructor() {
    super('AI task was cancelled.');
    this.name = 'AbortError';
  }
}

// ============================================================
// Worker-Level Fetch Guard (Zero Hugging Face Calls Guarantee)
// ============================================================

const KOKORO_HF_VOICE_RE =
  /^https?:\/\/(?:www\.)?huggingface\.co\/onnx-community\/Kokoro-82M(?:-v1\.0)?-ONNX\/resolve\/main\/voices\/([a-z0-9_.-]+\.bin)(?:\?.*)?$/i;

const BLOCKED_REMOTE_HOSTS = new Set([
  'huggingface.co',
  'hf.co',
  'cdn-lfs.huggingface.co',
  'cdn-lfs-us-1.huggingface.co',
  'cdn-lfs-eu-1.huggingface.co',
  'cdn.jsdelivr.net',
]);

function isBlockedRemoteHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (BLOCKED_REMOTE_HOSTS.has(lower)) return true;
  return lower.endsWith('.huggingface.co') || lower.endsWith('.hf.co');
}

interface MissingAssetRecord {
  url: string;
  status: number;
  timestamp: number;
}

let fetchGuardInstalled = false;
let lastMissingAsset: MissingAssetRecord | null = null;
const r2Host = (() => {
  try {
    return new URL(AI_R2_MODELS_BASE).host.toLowerCase();
  } catch {
    return 'templates.gleedwave.ai';
  }
})();

function installR2OnlyFetchGuard(): void {
  if (fetchGuardInstalled) return;
  fetchGuardInstalled = true;

  const nativeFetch = self.fetch.bind(self);

  const guardedFetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    let effectiveUrl = rawUrl;

    // Transparently redirect kokoro-js hardcoded voice fetches to our R2 bucket mirror
    const kokoroVoiceMatch = KOKORO_HF_VOICE_RE.exec(rawUrl);
    if (kokoroVoiceMatch) {
      effectiveUrl = `${AI_R2_MODELS_BASE}${AI_MODEL_IDS.tts}/voices/${kokoroVoiceMatch[1]}`;
    } else {
      try {
        const parsed = new URL(rawUrl, self.location.origin);
        if (isBlockedRemoteHostname(parsed.hostname)) {
          throw new BlockedRemoteHostError(rawUrl);
        }
      } catch (err) {
        if (err instanceof BlockedRemoteHostError) throw err;
      }
    }

    let isR2Request = false;
    try {
      const parsed = new URL(effectiveUrl, self.location.origin);
      isR2Request = parsed.host.toLowerCase() === r2Host;
    } catch {
      isR2Request = false;
    }

    const nextInit: RequestInit = isR2Request
      ? {
          ...init,
          mode: 'cors',
          credentials: 'omit',
        }
      : (init ?? {});

    let response: Response;
    try {
      if (effectiveUrl !== rawUrl) {
        response = await nativeFetch(effectiveUrl, nextInit);
      } else if (isR2Request && input instanceof Request) {
        response = await nativeFetch(new Request(input, nextInit));
      } else {
        response = await nativeFetch(input, nextInit);
      }
    } catch (networkErr) {
      if (isR2Request) {
        lastMissingAsset = { url: effectiveUrl, status: 0, timestamp: Date.now() };
      }
      throw networkErr;
    }

    if (isR2Request && (response.status === 404 || response.status === 403 || response.status >= 500)) {
      lastMissingAsset = {
        url: effectiveUrl,
        status: response.status,
        timestamp: Date.now(),
      };
    }

    return response;
  };

  self.fetch = guardedFetch;
}

// ============================================================
// Lazy Dynamic Imports & Environment Setup
// ============================================================

let transformersPromise: Promise<typeof TransformersModule> | null = null;
let kokoroPromise: Promise<typeof KokoroModule> | null = null;
let envConfigured = false;
let webGpuCache: boolean | null = null;
let webGpuFp16Cache: boolean | null = null;

async function detectWebGpu(): Promise<boolean> {
  if (webGpuCache !== null) return webGpuCache;
  try {
    const nav = self.navigator as Navigator & {
      gpu?: {
        requestAdapter: (opts?: { powerPreference?: string }) => Promise<{
          features?: { has?: (name: string) => boolean };
        } | null>;
      };
    };
    if (!nav?.gpu) {
      webGpuCache = false;
      webGpuFp16Cache = false;
      return false;
    }
    const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
    webGpuCache = Boolean(adapter);
    webGpuFp16Cache = Boolean(adapter?.features?.has?.('shader-f16'));
    return webGpuCache;
  } catch {
    webGpuCache = false;
    webGpuFp16Cache = false;
    return false;
  }
}

async function detectWebGpuFp16(): Promise<boolean> {
  if (webGpuFp16Cache !== null) return webGpuFp16Cache;
  await detectWebGpu();
  return Boolean(webGpuFp16Cache);
}

async function loadTransformers(): Promise<typeof TransformersModule> {
  installR2OnlyFetchGuard();
  if (!transformersPromise) {
    transformersPromise = import('@huggingface/transformers');
  }
  const mod = await transformersPromise;
  if (!envConfigured) {
    envConfigured = true;
    const { env } = mod;
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = AI_R2_MODELS_BASE;
    env.useBrowserCache = true;
    env.useWasmCache = true;
    env.cacheKey = MODEL_CACHE_KEY;

    // Self-hosted COEP-safe ONNX Runtime Web loaders (.mjs same-origin, .wasm from R2)
    // so zero requests ever hit jsdelivr or other external CDNs.
    if (env.backends?.onnx?.wasm) {
      const ua = self.navigator?.userAgent || '';
      const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(ua);
      const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|Edg/i.test(ua);
      const hw =
        typeof self.navigator?.hardwareConcurrency === 'number'
          ? self.navigator.hardwareConcurrency
          : 2;
      const maxThreads = isMobile ? 2 : 4;
      const hasWebGpu = await detectWebGpu();

      env.backends.onnx.wasm.proxy = false;
      env.backends.onnx.wasm.numThreads = self.crossOriginIsolated
        ? Math.min(maxThreads, Math.max(1, hw))
        : 1;

      const suffix = isSafari && !hasWebGpu ? '' : '.asyncify';
      env.backends.onnx.wasm.wasmPaths = {
        mjs: `${self.location.origin}/ort/ort-wasm-simd-threaded${suffix}.mjs`,
        wasm: `${AI_R2_MODELS_BASE}ort/ort-wasm-simd-threaded${suffix}.wasm`,
      };
    }
  }
  return mod;
}

async function loadKokoro(): Promise<typeof KokoroModule> {
  // Always configure the shared @huggingface/transformers v4 env first!
  await loadTransformers();
  if (!kokoroPromise) {
    kokoroPromise = import('kokoro-js');
  }
  return kokoroPromise;
}

// ============================================================
// Single Active Session Manager (Auto-Dispose Previous Model)
// ============================================================

interface DisposableLike {
  dispose?: () => Promise<unknown> | unknown;
}

interface SamEmbeddingEntry {
  imageKey: string;
  width: number;
  height: number;
  embeddings: Record<string, TransformersModule.Tensor>;
  originalSizes: number[][];
  reshapedInputSizes: number[][];
}

type ActiveSession =
  | {
      task: 'remove-bg';
      modelId: string;
      backend: AiBackend;
      model: TransformersModule.PreTrainedModel;
      processor: TransformersModule.Processor;
    }
  | {
      task: 'sam-mask';
      modelId: string;
      backend: AiBackend;
      model: TransformersModule.Sam2Model;
      processor: TransformersModule.Processor;
      cachedEmbedding: SamEmbeddingEntry | null;
    }
  | {
      task: 'tts';
      modelId: string;
      backend: AiBackend;
      tts: KokoroModule.KokoroTTS;
    }
  | {
      task: 'asr';
      modelId: string;
      backend: AiBackend;
      pipeline: TransformersModule.AutomaticSpeechRecognitionPipeline;
    };

let activeSession: ActiveSession | null = null;
const cancelledIds = new Set<number>();

function disposeTensorSafe(tensor: unknown): void {
  const disposable = tensor as DisposableLike | null | undefined;
  try {
    void disposable?.dispose?.();
  } catch {
    // Ignore already-disposed tensors
  }
}

function clearSamEmbedding(entry: SamEmbeddingEntry | null | undefined): void {
  if (!entry) return;
  for (const val of Object.values(entry.embeddings)) {
    disposeTensorSafe(val);
  }
}

async function disposeActiveSession(): Promise<AiTaskKind | null> {
  const prev = activeSession;
  activeSession = null;
  if (!prev) return null;

  try {
    switch (prev.task) {
      case 'remove-bg': {
        await (prev.model as DisposableLike).dispose?.();
        break;
      }
      case 'sam-mask': {
        clearSamEmbedding(prev.cachedEmbedding);
        prev.cachedEmbedding = null;
        await (prev.model as DisposableLike).dispose?.();
        break;
      }
      case 'tts': {
        await (prev.tts.model as DisposableLike | undefined)?.dispose?.();
        break;
      }
      case 'asr': {
        await (prev.pipeline as DisposableLike).dispose?.();
        break;
      }
    }
  } catch {
    // Ignore disposal errors (e.g. lost WebGPU device)
  }

  return prev.task;
}

// ============================================================
// Progress & Cancellation Helpers
// ============================================================

function checkCancelled(id: number): void {
  if (cancelledIds.has(id)) {
    throw new CancelledError();
  }
}

function postProgress(
  id: number,
  task: AiTaskKind,
  stage: AiProgressEvent['stage'],
  percent: number,
  message: string,
  extra?: { modelId?: string; backend?: AiBackend; file?: string },
): void {
  if (cancelledIds.has(id)) return;
  const msg: AiProgressEvent = {
    type: 'progress',
    id,
    task,
    stage,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    message,
    modelId: extra?.modelId,
    backend: extra?.backend,
    file: extra?.file,
  };
  self.postMessage(msg);
}

function createProgressCallback(
  id: number,
  task: AiTaskKind,
  modelId: string,
  backend: AiBackend,
): TransformersModule.ProgressCallback {
  const label = AI_MODEL_LABELS[task];
  let lastPct = -1;
  return (info: TransformersModule.ProgressInfo) => {
    if (cancelledIds.has(id)) return;
    if (info.status === 'progress') {
      const rawPct = typeof info.progress === 'number' ? info.progress : 0;
      const mapped = Math.round(10 + Math.max(0, Math.min(100, rawPct)) * 0.65);
      if (mapped !== lastPct && (mapped % 3 === 0 || mapped >= 73)) {
        lastPct = mapped;
        const fileName = 'file' in info && typeof info.file === 'string' ? info.file : undefined;
        postProgress(
          id,
          task,
          'downloading-model',
          mapped,
          `Downloading ${label} (${Math.round(rawPct)}%)…`,
          { modelId, backend, file: fileName },
        );
      }
    } else if (info.status === 'initiate') {
      const fileName = 'file' in info && typeof info.file === 'string' ? info.file : undefined;
      postProgress(id, task, 'downloading-model', 10, `Fetching ${label} from Gleedwave R2…`, {
        modelId,
        backend,
        file: fileName,
      });
    } else if (info.status === 'ready') {
      postProgress(id, task, 'initializing', 78, `${label} ready (${backend.toUpperCase()}).`, {
        modelId,
        backend,
      });
    }
  };
}

/**
 * Resolves the requested device option to `@huggingface/transformers` v4's `device` value
 * (`'auto'` by default so WebGPU is used when available and automatically falls back to WASM),
 * while also determining the expected active backend label.
 */
async function resolveDevicePlan(
  preference: AiDevicePreference = 'auto',
): Promise<{ deviceArg: 'auto' | 'webgpu' | 'wasm'; expectedBackend: AiBackend }> {
  if (preference === 'wasm') {
    return { deviceArg: 'wasm', expectedBackend: 'wasm' };
  }
  const hasWebGpu = await detectWebGpu();
  if (preference === 'webgpu') {
    return hasWebGpu
      ? { deviceArg: 'webgpu', expectedBackend: 'webgpu' }
      : { deviceArg: 'wasm', expectedBackend: 'wasm' };
  }
  return {
    deviceArg: 'auto',
    expectedBackend: hasWebGpu ? 'webgpu' : 'wasm',
  };
}

function classifyModelLoadError(err: unknown, task: AiTaskKind, modelId: string): ModelUnavailableError | null {
  if (err instanceof ModelUnavailableError) return err;
  const label = AI_MODEL_LABELS[task];
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMessage.toLowerCase();

  // Check if our R2 fetch guard observed a recent 404/403/5xx/network failure
  const recentMissing =
    lastMissingAsset && Date.now() - lastMissingAsset.timestamp < 15_000 ? lastMissingAsset : null;

  const isNotFound =
    (err instanceof Error && err.name === 'ModelFileNotFoundError') ||
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('could not locate file') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    Boolean(recentMissing);

  if (!isNotFound) return null;

  const status = recentMissing?.status || (lower.includes('404') ? 404 : undefined);
  const missingUrl = recentMissing?.url;
  const userMessage =
    status === 404
      ? `${label} weights are temporarily unavailable on our model server (404). Please try again shortly — other studio tools remain unaffected.`
      : `Could not reach the ${label} model files on our R2 storage. Check your internet connection and try again.`;

  return new ModelUnavailableError(
    userMessage,
    `${label} (${modelId}) failed to load: ${rawMessage}`,
    status,
    missingUrl,
  );
}

// ============================================================
// Image & Audio Conversion Utilities
// ============================================================

function bilinearUpsampleAlpha(
  srcProb: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dstW * dstH);
  if (srcW === dstW && srcH === dstH) {
    for (let i = 0; i < out.length; i += 1) {
      const v = srcProb[i];
      out[i] = Math.max(0, Math.min(255, Math.round(v * 255)));
    }
    return out;
  }

  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y += 1) {
    const fy = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(fy)));
    const y1 = Math.min(srcH - 1, y0 + 1);
    const wy = Math.max(0, fy - y0);
    const invWy = 1 - wy;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = y * dstW;

    for (let x = 0; x < dstW; x += 1) {
      const fx = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(fx)));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const wx = Math.max(0, fx - x0);
      const invWx = 1 - wx;

      const v =
        srcProb[row0 + x0] * invWx * invWy +
        srcProb[row0 + x1] * wx * invWy +
        srcProb[row1 + x0] * invWx * wy +
        srcProb[row1 + x1] * wx * wy;

      out[dstRow + x] = Math.max(0, Math.min(255, Math.round(v * 255)));
    }
  }
  return out;
}

function tensorDataToFloat32(tensor: TransformersModule.Tensor): Float32Array {
  const data = tensor.data;
  if (data instanceof Float32Array) return data;
  const len = data.length;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = Number(data[i]);
  }
  return out;
}

function resampleMonoFloat32(
  samples: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (!Number.isFinite(fromRate) || fromRate <= 0 || fromRate === toRate) {
    return samples;
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
  }
  return out;
}

function encodeMonoWav16Bit(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

// ============================================================
// Handler 1: Background Removal (BiRefNet_lite-ONNX)
// ============================================================

async function ensureBiRefNetSession(
  reqId: number,
  devicePref: AiDevicePreference = 'auto',
): Promise<Extract<ActiveSession, { task: 'remove-bg' }>> {
  if (activeSession?.task === 'remove-bg') {
    return activeSession;
  }

  await disposeActiveSession();
  checkCancelled(reqId);

  const modelId = AI_MODEL_IDS.removeBg;
  postProgress(reqId, 'remove-bg', 'loading-runtime', 5, 'Loading Transformers.js v4 runtime…', {
    modelId,
  });
  const tf = await loadTransformers();
  checkCancelled(reqId);

  const { deviceArg, expectedBackend } = await resolveDevicePlan(devicePref);
  lastMissingAsset = null;

  const tryLoad = async (
    device: 'auto' | 'webgpu' | 'wasm',
    backendLabel: AiBackend,
  ): Promise<Extract<ActiveSession, { task: 'remove-bg' }>> => {
    const progressCallback = createProgressCallback(reqId, 'remove-bg', modelId, backendLabel);
    const [model, processor] = await Promise.all([
      tf.AutoModel.from_pretrained(modelId, {
        device,
        dtype: 'fp16',
        progress_callback: progressCallback,
      }),
      tf.AutoProcessor.from_pretrained(modelId, {
        progress_callback: progressCallback,
      }),
    ]);
    return {
      task: 'remove-bg',
      modelId,
      backend: backendLabel,
      model,
      processor,
    };
  };

  try {
    const session = await tryLoad(deviceArg, expectedBackend);
    activeSession = session;
    return session;
  } catch (err) {
    if (err instanceof BlockedRemoteHostError || err instanceof CancelledError) throw err;
    const missingErr = classifyModelLoadError(err, 'remove-bg', modelId);
    if (missingErr) throw missingErr;

    // Fallback cleanly to WASM if WebGPU/auto failed during initialization
    if (expectedBackend === 'webgpu') {
      postProgress(
        reqId,
        'remove-bg',
        'initializing',
        72,
        'WebGPU unavailable for BiRefNet; falling back to multi-threaded WASM…',
        { modelId, backend: 'wasm' },
      );
      try {
        const wasmSession = await tryLoad('wasm', 'wasm');
        activeSession = wasmSession;
        return wasmSession;
      } catch (wasmErr) {
        const wasmMissing = classifyModelLoadError(wasmErr, 'remove-bg', modelId);
        if (wasmMissing) throw wasmMissing;
        throw wasmErr;
      }
    }
    throw err;
  }
}

async function handleRemoveBg(req: RemoveBgRequest): Promise<RemoveBgResultEvent> {
  const t0 = performance.now();
  const { id, width, height, rgba, returnCutoutRgba = false, device = 'auto' } = req;
  if (!rgba || width <= 0 || height <= 0 || rgba.byteLength < width * height * 4) {
    throw Object.assign(new Error('Invalid RGBA image buffer for background removal.'), {
      code: 'INVALID_INPUT' as AiErrorCode,
    });
  }

  const tf = await loadTransformers();
  let session = await ensureBiRefNetSession(id, device);
  checkCancelled(id);

  postProgress(
    id,
    'remove-bg',
    'inferring',
    82,
    `Running BiRefNet background removal (${session.backend.toUpperCase()})…`,
    { modelId: session.modelId, backend: session.backend },
  );

  const rgbaView = new Uint8ClampedArray(rgba);
  const rawImage = new tf.RawImage(rgbaView, width, height, 4).rgb();

  const runInference = async (s: Extract<ActiveSession, { task: 'remove-bg' }>) => {
    const inputs = await s.processor(rawImage);
    try {
      const output = (await s.model({ input_image: inputs.pixel_values })) as Record<
        string,
        TransformersModule.Tensor
      >;
      const outTensor =
        output.output_image ?? output.logits ?? output.output ?? Object.values(output)[0];
      if (!outTensor) {
        throw new Error('BiRefNet returned no segmentation output tensor.');
      }
      const dims = outTensor.dims;
      const outH = Number(dims[dims.length - 2] || 1024);
      const outW = Number(dims[dims.length - 1] || 1024);
      const rawLogits = tensorDataToFloat32(outTensor);
      disposeTensorSafe(outTensor);
      return { rawLogits, outW, outH };
    } finally {
      disposeTensorSafe(inputs?.pixel_values);
    }
  };

  let rawLogits: Float32Array;
  let outW: number;
  let outH: number;
  try {
    ({ rawLogits, outW, outH } = await runInference(session));
  } catch (err) {
    if (session.backend === 'webgpu' && !(err instanceof CancelledError)) {
      postProgress(
        id,
        'remove-bg',
        'initializing',
        75,
        'Retrying BiRefNet on WASM fallback…',
        { modelId: session.modelId, backend: 'wasm' },
      );
      session = await ensureBiRefNetSession(id, 'wasm');
      ({ rawLogits, outW, outH } = await runInference(session));
    } else {
      throw err;
    }
  }

  checkCancelled(id);
  postProgress(id, 'remove-bg', 'postprocessing', 94, 'Refining soft alpha matte…', {
    modelId: session.modelId,
    backend: session.backend,
  });

  // BiRefNet outputs logits -> apply sigmoid for natural soft alpha around hair/edges
  const prob = new Float32Array(outW * outH);
  for (let i = 0; i < prob.length; i += 1) {
    const z = rawLogits[i];
    prob[i] = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
  }

  const alpha = bilinearUpsampleAlpha(prob, outW, outH, width, height);

  let cutoutRgba: ArrayBuffer | undefined;
  if (returnCutoutRgba) {
    const outRgba = new Uint8ClampedArray(width * height * 4);
    for (let p = 0; p < width * height; p += 1) {
      const i = p * 4;
      outRgba[i] = rgbaView[i];
      outRgba[i + 1] = rgbaView[i + 1];
      outRgba[i + 2] = rgbaView[i + 2];
      outRgba[i + 3] = Math.round((rgbaView[i + 3] * alpha[p]) / 255);
    }
    cutoutRgba = outRgba.buffer;
  }

  return {
    type: 'result',
    id,
    task: 'remove-bg',
    width,
    height,
    alpha: alpha.buffer as ArrayBuffer,
    cutoutRgba,
    modelId: session.modelId,
    backend: session.backend,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// ============================================================
// Handler 2: Click-to-Select Masking (sam2.1-hiera-tiny-ONNX)
// ============================================================

async function ensureSam2Session(
  reqId: number,
  devicePref: AiDevicePreference = 'auto',
): Promise<Extract<ActiveSession, { task: 'sam-mask' }>> {
  if (activeSession?.task === 'sam-mask') {
    return activeSession;
  }

  await disposeActiveSession();
  checkCancelled(reqId);

  const modelId = AI_MODEL_IDS.samMask;
  postProgress(reqId, 'sam-mask', 'loading-runtime', 5, 'Loading Transformers.js v4 runtime…', {
    modelId,
  });
  const tf = await loadTransformers();
  checkCancelled(reqId);

  const { deviceArg, expectedBackend } = await resolveDevicePlan(devicePref);
  const canWebGpuFp16 = expectedBackend === 'webgpu' && (await detectWebGpuFp16());
  const preferredDtype: 'fp16' | 'q8' = canWebGpuFp16 ? 'fp16' : 'q8';
  lastMissingAsset = null;

  const tryLoad = async (
    device: 'auto' | 'webgpu' | 'wasm',
    dtype: 'fp16' | 'q8',
    backendLabel: AiBackend,
  ): Promise<Extract<ActiveSession, { task: 'sam-mask' }>> => {
    const progressCallback = createProgressCallback(reqId, 'sam-mask', modelId, backendLabel);
    const [model, processor] = await Promise.all([
      tf.Sam2Model.from_pretrained(modelId, {
        device,
        dtype,
        progress_callback: progressCallback,
      }),
      tf.AutoProcessor.from_pretrained(modelId, {
        progress_callback: progressCallback,
      }),
    ]);
    return {
      task: 'sam-mask',
      modelId,
      backend: backendLabel,
      model: model as TransformersModule.Sam2Model,
      processor,
      cachedEmbedding: null,
    };
  };

  try {
    const session = await tryLoad(deviceArg, preferredDtype, expectedBackend);
    activeSession = session;
    return session;
  } catch (err) {
    if (err instanceof BlockedRemoteHostError || err instanceof CancelledError) throw err;
    const missingErr = classifyModelLoadError(err, 'sam-mask', modelId);
    if (missingErr) throw missingErr;

    if (expectedBackend === 'webgpu') {
      postProgress(
        reqId,
        'sam-mask',
        'initializing',
        72,
        'WebGPU unavailable for SAM 2.1; falling back to multi-threaded WASM (q8)…',
        { modelId, backend: 'wasm' },
      );
      try {
        const wasmSession = await tryLoad('wasm', 'q8', 'wasm');
        activeSession = wasmSession;
        return wasmSession;
      } catch (wasmErr) {
        const wasmMissing = classifyModelLoadError(wasmErr, 'sam-mask', modelId);
        if (wasmMissing) throw wasmMissing;
        throw wasmErr;
      }
    }
    throw err;
  }
}

async function encodeImageForSam2(
  reqId: number,
  session: Extract<ActiveSession, { task: 'sam-mask' }>,
  imageKey: string,
  width: number,
  height: number,
  rgba: ArrayBuffer,
): Promise<{ entry: SamEmbeddingEntry; cached: boolean }> {
  if (
    session.cachedEmbedding &&
    session.cachedEmbedding.imageKey === imageKey &&
    session.cachedEmbedding.width === width &&
    session.cachedEmbedding.height === height
  ) {
    return { entry: session.cachedEmbedding, cached: true };
  }

  clearSamEmbedding(session.cachedEmbedding);
  session.cachedEmbedding = null;

  const tf = await loadTransformers();
  postProgress(
    reqId,
    'sam-mask',
    'inferring',
    82,
    `Encoding image with SAM 2.1 (${session.backend.toUpperCase()})…`,
    { modelId: session.modelId, backend: session.backend },
  );

  const rawImage = new tf.RawImage(new Uint8ClampedArray(rgba), width, height, 4).rgb();
  const processed = await session.processor(rawImage);
  try {
    const embeddings = await session.model.get_image_embeddings({
      pixel_values: processed.pixel_values,
    });
    const entry: SamEmbeddingEntry = {
      imageKey,
      width,
      height,
      embeddings,
      originalSizes: processed.original_sizes,
      reshapedInputSizes: processed.reshaped_input_sizes,
    };
    session.cachedEmbedding = entry;
    return { entry, cached: false };
  } finally {
    disposeTensorSafe(processed?.pixel_values);
  }
}

async function handleSamEncode(req: SamEncodeRequest): Promise<SamEncodeResultEvent> {
  const t0 = performance.now();
  const { id, imageKey, width, height, rgba, device = 'auto' } = req;
  if (!rgba || width <= 0 || height <= 0 || rgba.byteLength < width * height * 4) {
    throw Object.assign(new Error('Invalid RGBA image buffer for SAM 2.1 encoding.'), {
      code: 'INVALID_INPUT' as AiErrorCode,
    });
  }

  const session = await ensureSam2Session(id, device);
  checkCancelled(id);
  const { cached } = await encodeImageForSam2(id, session, imageKey, width, height, rgba);

  return {
    type: 'result',
    id,
    task: 'sam-encode',
    imageKey,
    width,
    height,
    cached,
    modelId: session.modelId,
    backend: session.backend,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

async function handleSamMask(req: SamMaskRequest): Promise<SamMaskResultEvent> {
  const t0 = performance.now();
  const {
    id,
    imageKey,
    width,
    height,
    rgba,
    points,
    normalized = true,
    multimaskOutput = true,
    maskThreshold = 0.0,
    device = 'auto',
  } = req;

  if (!Array.isArray(points) || points.length === 0) {
    throw Object.assign(new Error('At least one click point is required for SAM 2.1 masking.'), {
      code: 'INVALID_INPUT' as AiErrorCode,
    });
  }

  const tf = await loadTransformers();
  const session = await ensureSam2Session(id, device);
  checkCancelled(id);

  let entry = session.cachedEmbedding;
  if (!entry || entry.imageKey !== imageKey || entry.width !== width || entry.height !== height) {
    if (!rgba || rgba.byteLength < width * height * 4) {
      throw Object.assign(
        new Error('RGBA image data is required to encode this image before click-to-select.'),
        { code: 'INVALID_INPUT' as AiErrorCode },
      );
    }
    ({ entry } = await encodeImageForSam2(id, session, imageKey, width, height, rgba));
  }

  checkCancelled(id);
  postProgress(id, 'sam-mask', 'inferring', 88, 'Decoding click-to-select mask…', {
    modelId: session.modelId,
    backend: session.backend,
  });

  // Transform click coordinates into processor reshaped input space
  const origH = entry.originalSizes[0]?.[0] ?? height;
  const origW = entry.originalSizes[0]?.[1] ?? width;
  const reshapedH = entry.reshapedInputSizes[0]?.[0] ?? origH;
  const reshapedW = entry.reshapedInputSizes[0]?.[1] ?? origW;

  const scaleX = reshapedW / Math.max(1, origW);
  const scaleY = reshapedH / Math.max(1, origH);

  const coordsData = new Float32Array(points.length * 2);
  const labelsData = new BigInt64Array(points.length);
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const px = normalized ? pt.x * origW : pt.x;
    const py = normalized ? pt.y * origH : pt.y;
    coordsData[i * 2] = Math.max(0, Math.min(reshapedW, px * scaleX));
    coordsData[i * 2 + 1] = Math.max(0, Math.min(reshapedH, py * scaleY));
    labelsData[i] = BigInt(pt.label === 0 ? 0 : 1);
  }

  const inputPoints = new tf.Tensor('float32', coordsData, [1, 1, points.length, 2]);
  const inputLabels = new tf.Tensor('int64', labelsData, [1, 1, points.length]);

  try {
    const outputs = await session.model({
      ...entry.embeddings,
      input_points: inputPoints,
      input_labels: inputLabels,
      multimask_output: multimaskOutput,
    });

    postProgress(id, 'sam-mask', 'postprocessing', 95, 'Resizing segmentation mask…', {
      modelId: session.modelId,
      backend: session.backend,
    });

    const samProcessor = session.processor as TransformersModule.Processor & {
      post_process_masks: (
        masks: TransformersModule.Tensor,
        originalSizes: number[][],
        reshapedInputSizes: number[][],
        options?: { mask_threshold?: number; binarize?: boolean },
      ) => Promise<TransformersModule.Tensor[]>;
    };

    const postMasks = await samProcessor.post_process_masks(
      outputs.pred_masks,
      entry.originalSizes,
      entry.reshapedInputSizes,
      { mask_threshold: maskThreshold, binarize: false },
    );

    const iouData = tensorDataToFloat32(outputs.iou_scores);
    const candidateCount = Math.max(1, iouData.length);
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < candidateCount; i += 1) {
      if (iouData[i] > bestScore) {
        bestScore = iouData[i];
        bestIdx = i;
      }
    }

    const maskTensor = postMasks[0];
    const maskDims = maskTensor.dims;
    const maskH = Number(maskDims[maskDims.length - 2] || height);
    const maskW = Number(maskDims[maskDims.length - 1] || width);
    const maskPlane = maskW * maskH;
    const allLogits = tensorDataToFloat32(maskTensor);
    const offset = bestIdx * maskPlane;

    const alphaProb = new Float32Array(maskPlane);
    for (let i = 0; i < maskPlane; i += 1) {
      const z = allLogits[offset + i] - maskThreshold;
      alphaProb[i] = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
    }
    const alpha = bilinearUpsampleAlpha(alphaProb, maskW, maskH, width, height);

    disposeTensorSafe(outputs.pred_masks);
    disposeTensorSafe(outputs.iou_scores);
    disposeTensorSafe(outputs.object_score_logits);
    for (const t of postMasks) {
      disposeTensorSafe(t);
    }

    return {
      type: 'result',
      id,
      task: 'sam-mask',
      imageKey,
      width,
      height,
      alpha: alpha.buffer as ArrayBuffer,
      iouScore: Number.isFinite(bestScore) ? bestScore : 0,
      selectedMaskIndex: bestIdx,
      candidateCount,
      modelId: session.modelId,
      backend: session.backend,
      elapsedMs: Math.round(performance.now() - t0),
    };
  } finally {
    disposeTensorSafe(inputPoints);
    disposeTensorSafe(inputLabels);
  }
}

// ============================================================
// Handler 3: Text-to-Speech Voiceover (Kokoro-82M-ONNX via kokoro-js)
// ============================================================

function resolveKokoroVoice(requested?: string): KokoroVoiceId {
  if (requested && KOKORO_MIRRORED_VOICE_SET.has(requested)) {
    return requested as KokoroVoiceId;
  }
  return DEFAULT_KOKORO_VOICE;
}

async function ensureKokoroSession(
  reqId: number,
  devicePref: AiDevicePreference = 'auto',
): Promise<Extract<ActiveSession, { task: 'tts' }>> {
  if (activeSession?.task === 'tts') {
    return activeSession;
  }

  await disposeActiveSession();
  checkCancelled(reqId);

  const modelId = AI_MODEL_IDS.tts;
  postProgress(reqId, 'tts', 'loading-runtime', 5, 'Loading Kokoro TTS runtime…', { modelId });
  const kokoro = await loadKokoro();
  checkCancelled(reqId);

  const { deviceArg, expectedBackend } = await resolveDevicePlan(devicePref);
  lastMissingAsset = null;

  const tryLoad = async (
    device: 'auto' | 'webgpu' | 'wasm',
    backendLabel: AiBackend,
  ): Promise<Extract<ActiveSession, { task: 'tts' }>> => {
    const progressCallback = createProgressCallback(reqId, 'tts', modelId, backendLabel);
    const tts = await kokoro.KokoroTTS.from_pretrained(modelId, {
      dtype: 'q8',
      // kokoro-js passes `device` straight through to @huggingface/transformers v4
      device: device as 'webgpu' | 'wasm',
      progress_callback: progressCallback,
    });
    return {
      task: 'tts',
      modelId,
      backend: backendLabel,
      tts,
    };
  };

  try {
    const session = await tryLoad(deviceArg, expectedBackend);
    activeSession = session;
    return session;
  } catch (err) {
    if (err instanceof BlockedRemoteHostError || err instanceof CancelledError) throw err;
    const missingErr = classifyModelLoadError(err, 'tts', modelId);
    if (missingErr) throw missingErr;

    if (expectedBackend === 'webgpu') {
      postProgress(
        reqId,
        'tts',
        'initializing',
        72,
        'WebGPU unavailable for Kokoro TTS; falling back to multi-threaded WASM (q8)…',
        { modelId, backend: 'wasm' },
      );
      try {
        const wasmSession = await tryLoad('wasm', 'wasm');
        activeSession = wasmSession;
        return wasmSession;
      } catch (wasmErr) {
        const wasmMissing = classifyModelLoadError(wasmErr, 'tts', modelId);
        if (wasmMissing) throw wasmMissing;
        throw wasmErr;
      }
    }
    throw err;
  }
}

async function handleTts(req: TtsRequest): Promise<TtsResultEvent> {
  const t0 = performance.now();
  const { id, text, voice, speed = 1.0, includeWav = false, device = 'auto' } = req;
  const cleaned = typeof text === 'string' ? text.trim() : '';
  if (!cleaned) {
    throw Object.assign(new Error('Text input is required to generate voiceover audio.'), {
      code: 'INVALID_INPUT' as AiErrorCode,
    });
  }

  const resolvedVoice = resolveKokoroVoice(voice);
  const clampedSpeed = Math.max(0.5, Math.min(2.0, Number.isFinite(speed) ? speed : 1.0));
  let session = await ensureKokoroSession(id, device);
  checkCancelled(id);

  postProgress(
    id,
    'tts',
    'inferring',
    82,
    `Synthesizing voiceover (${resolvedVoice}, ${session.backend.toUpperCase()})…`,
    { modelId: session.modelId, backend: session.backend },
  );

  interface RawAudioLike {
    audio: Float32Array | Float32Array[];
    sampling_rate: number;
  }

  let rawAudio: RawAudioLike;
  try {
    rawAudio = (await session.tts.generate(cleaned, {
      voice: resolvedVoice,
      speed: clampedSpeed,
    })) as unknown as RawAudioLike;
  } catch (err) {
    if (err instanceof BlockedRemoteHostError || err instanceof CancelledError) throw err;
    const missingErr = classifyModelLoadError(err, 'tts', session.modelId);
    if (missingErr) throw missingErr;

    if (session.backend === 'webgpu') {
      postProgress(
        id,
        'tts',
        'initializing',
        76,
        'Retrying Kokoro voiceover on WASM fallback…',
        { modelId: session.modelId, backend: 'wasm' },
      );
      session = await ensureKokoroSession(id, 'wasm');
      rawAudio = (await session.tts.generate(cleaned, {
        voice: resolvedVoice,
        speed: clampedSpeed,
      })) as unknown as RawAudioLike;
    } else {
      throw err;
    }
  }

  checkCancelled(id);
  const rawSamples = Array.isArray(rawAudio.audio) ? rawAudio.audio[0] : rawAudio.audio;
  const pcmCopy = new Float32Array(rawSamples);
  const sampleRate = rawAudio.sampling_rate || 24000;
  const durationSec = pcmCopy.length / sampleRate;
  const wav = includeWav ? encodeMonoWav16Bit(pcmCopy, sampleRate) : undefined;

  return {
    type: 'result',
    id,
    task: 'tts',
    pcm: pcmCopy.buffer,
    sampleRate,
    durationSec,
    wav,
    voice: resolvedVoice,
    modelId: session.modelId,
    backend: session.backend,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// ============================================================
// Handler 4: Speech-to-Text Captions (moonshine-base-ONNX)
// ============================================================

async function ensureMoonshineSession(
  reqId: number,
  devicePref: AiDevicePreference = 'auto',
): Promise<Extract<ActiveSession, { task: 'asr' }>> {
  if (activeSession?.task === 'asr') {
    return activeSession;
  }

  await disposeActiveSession();
  checkCancelled(reqId);

  const modelId = AI_MODEL_IDS.asr;
  postProgress(reqId, 'asr', 'loading-runtime', 5, 'Loading Transformers.js v4 runtime…', {
    modelId,
  });
  const tf = await loadTransformers();
  checkCancelled(reqId);

  const { deviceArg, expectedBackend } = await resolveDevicePlan(devicePref);
  lastMissingAsset = null;

  const tryLoad = async (
    device: 'auto' | 'webgpu' | 'wasm',
    backendLabel: AiBackend,
  ): Promise<Extract<ActiveSession, { task: 'asr' }>> => {
    const progressCallback = createProgressCallback(reqId, 'asr', modelId, backendLabel);
    const asrPipe = await tf.pipeline('automatic-speech-recognition', modelId, {
      dtype: 'q8',
      device,
      progress_callback: progressCallback,
    });
    return {
      task: 'asr',
      modelId,
      backend: backendLabel,
      pipeline: asrPipe,
    };
  };

  try {
    const session = await tryLoad(deviceArg, expectedBackend);
    activeSession = session;
    return session;
  } catch (err) {
    if (err instanceof BlockedRemoteHostError || err instanceof CancelledError) throw err;
    const missingErr = classifyModelLoadError(err, 'asr', modelId);
    if (missingErr) throw missingErr;

    if (expectedBackend === 'webgpu') {
      postProgress(
        reqId,
        'asr',
        'initializing',
        72,
        'WebGPU unavailable for Moonshine ASR; falling back to multi-threaded WASM (q8)…',
        { modelId, backend: 'wasm' },
      );
      try {
        const wasmSession = await tryLoad('wasm', 'wasm');
        activeSession = wasmSession;
        return wasmSession;
      } catch (wasmErr) {
        const wasmMissing = classifyModelLoadError(wasmErr, 'asr', modelId);
        if (wasmMissing) throw wasmMissing;
        throw wasmErr;
      }
    }
    throw err;
  }
}

async function handleAsr(req: AsrRequest): Promise<AsrResultEvent> {
  const t0 = performance.now();
  const {
    id,
    audio,
    sampleRate = 16000,
    chunkLengthS = 30,
    strideLengthS = 5,
    returnTimestamps = false,
    device = 'auto',
  } = req;

  if (!audio || audio.byteLength < 4) {
    throw Object.assign(new Error('Mono Float32 PCM audio buffer is required for auto-captions.'), {
      code: 'INVALID_INPUT' as AiErrorCode,
    });
  }

  let session = await ensureMoonshineSession(id, device);
  checkCancelled(id);

  postProgress(
    id,
    'asr',
    'inferring',
    82,
    `Transcribing audio with Moonshine (${session.backend.toUpperCase()})…`,
    { modelId: session.modelId, backend: session.backend },
  );

  const rawSamples = new Float32Array(audio);
  const pcm16k = resampleMonoFloat32(rawSamples, sampleRate, 16000);

  const runPipe = async (s: Extract<ActiveSession, { task: 'asr' }>) => {
    const out = await s.pipeline(pcm16k, {
      chunk_length_s: chunkLengthS,
      stride_length_s: strideLengthS,
      return_timestamps: returnTimestamps,
    });
    return Array.isArray(out) ? out[0] : out;
  };

  let output: { text: string; chunks?: Array<{ text: string; timestamp: [number, number | null] }> };
  try {
    output = await runPipe(session);
  } catch (err) {
    if (err instanceof BlockedRemoteHostError || err instanceof CancelledError) throw err;
    if (session.backend === 'webgpu') {
      postProgress(
        id,
        'asr',
        'initializing',
        76,
        'Retrying Moonshine auto-captions on WASM fallback…',
        { modelId: session.modelId, backend: 'wasm' },
      );
      session = await ensureMoonshineSession(id, 'wasm');
      output = await runPipe(session);
    } else {
      throw err;
    }
  }

  checkCancelled(id);
  const text = (output?.text ?? '').trim();
  const chunks: AsrCaptionChunk[] = Array.isArray(output?.chunks)
    ? output.chunks.map((c) => ({
        text: (c.text ?? '').trim(),
        timestamp: [
          typeof c.timestamp?.[0] === 'number' ? c.timestamp[0] : 0,
          typeof c.timestamp?.[1] === 'number' ? c.timestamp[1] : null,
        ],
      }))
    : text
      ? [{ text, timestamp: [0, pcm16k.length / 16000] }]
      : [];

  return {
    type: 'result',
    id,
    task: 'asr',
    text,
    chunks,
    modelId: session.modelId,
    backend: session.backend,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// ============================================================
// Worker Message Router
// ============================================================

function formatErrorEvent(
  id: number,
  task: AiErrorEvent['task'],
  err: unknown,
): AiErrorEvent {
  if (err instanceof CancelledError || (err instanceof Error && err.name === 'AbortError')) {
    return {
      type: 'error',
      id,
      task,
      code: 'CANCELLED',
      userMessage: 'AI operation cancelled.',
      error: 'Cancelled',
    };
  }
  if (err instanceof BlockedRemoteHostError) {
    return {
      type: 'error',
      id,
      task,
      code: 'REMOTE_HOST_BLOCKED',
      userMessage: err.userMessage,
      error: err.message,
      missingUrl: err.blockedUrl,
    };
  }
  if (err instanceof ModelUnavailableError) {
    return {
      type: 'error',
      id,
      task,
      code: 'MODEL_UNAVAILABLE',
      userMessage: err.userMessage,
      error: err.message,
      status: err.status,
      missingUrl: err.missingUrl,
    };
  }

  const maybeCode = (err as { code?: AiErrorCode } | null)?.code;
  const detail = err instanceof Error ? err.message : String(err ?? 'Unknown AI runtime error');
  if (maybeCode === 'INVALID_INPUT') {
    return {
      type: 'error',
      id,
      task,
      code: 'INVALID_INPUT',
      userMessage: detail,
      error: detail,
    };
  }

  const label = task && task in AI_MODEL_LABELS ? AI_MODEL_LABELS[task as AiTaskKind] : 'AI Runtime';
  return {
    type: 'error',
    id,
    task,
    code: 'INFERENCE_ERROR',
    userMessage: `${label} could not complete on this device. Please try again or reload the page.`,
    error: detail,
  };
}

self.onmessage = async (event: MessageEvent<AiWorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req !== 'object') return;

  if (req.type === 'cancel') {
    cancelledIds.add(req.targetId);
    return;
  }

  const taskForError: AiErrorEvent['task'] =
    req.type === 'sam-encode' ? 'sam-mask' : req.type;

  try {
    switch (req.type) {
      case 'status': {
        const webGpuAvailable = await detectWebGpu();
        const res: StatusResultEvent = {
          type: 'result',
          id: req.id,
          task: 'status',
          activeTask: activeSession?.task ?? null,
          activeModelId: activeSession?.modelId ?? null,
          activeBackend: activeSession?.backend ?? null,
          webGpuAvailable,
          crossOriginIsolated: Boolean(self.crossOriginIsolated),
          modelsBaseUrl: AI_R2_MODELS_BASE,
          mirroredVoices: KOKORO_MIRRORED_VOICES,
        };
        self.postMessage(res);
        break;
      }

      case 'dispose': {
        const disposedTask = await disposeActiveSession();
        const res: DisposeResultEvent = {
          type: 'result',
          id: req.id,
          task: 'dispose',
          disposedTask,
        };
        self.postMessage(res);
        break;
      }

      case 'remove-bg': {
        const res = await handleRemoveBg(req);
        const transfers: Transferable[] = [res.alpha];
        if (res.cutoutRgba) transfers.push(res.cutoutRgba);
        self.postMessage(res, transfers);
        break;
      }

      case 'sam-encode': {
        const res = await handleSamEncode(req);
        self.postMessage(res);
        break;
      }

      case 'sam-mask': {
        const res = await handleSamMask(req);
        self.postMessage(res, [res.alpha]);
        break;
      }

      case 'tts': {
        const res = await handleTts(req);
        const transfers: Transferable[] = [res.pcm];
        if (res.wav) transfers.push(res.wav);
        self.postMessage(res, transfers);
        break;
      }

      case 'asr': {
        const res = await handleAsr(req);
        self.postMessage(res);
        break;
      }
    }
  } catch (err) {
    self.postMessage(formatErrorEvent(req.id, taskForError, err));
  } finally {
    cancelledIds.delete(req.id);
  }
};
