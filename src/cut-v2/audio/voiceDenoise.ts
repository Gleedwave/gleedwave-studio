import type { VoiceDenoiseSettings } from '../core/schema.ts';

export const DEEPFILTERNET3_MODEL_BASE_URL =
  'https://templates.gleedwave.ai/models/deepfilternet3/';

export const DEFAULT_VOICE_DENOISE: Readonly<VoiceDenoiseSettings> = {
  enabled: false,
  strength: 75,
};

export type VoiceDenoiseEngineKind =
  | 'idle'
  | 'deepfilternet3'
  | 'rnnoise-wasm'
  | 'webaudio-fallback';

export type VoiceDenoiseLoadState = 'idle' | 'loading' | 'ready' | 'fallback';

export interface VoiceDenoiseStatus {
  state: VoiceDenoiseLoadState;
  engine: VoiceDenoiseEngineKind;
  /** Loading progress in [0, 100]. */
  progress: number;
  message: string;
}

export interface OrtSessionLike {
  inputNames?: readonly string[];
  outputNames?: readonly string[];
  run?(feeds: Record<string, unknown>): Promise<Record<string, { data?: Float32Array }>>;
  release?(): Promise<void> | void;
}

export interface OrtModuleLike {
  InferenceSession?: {
    create(
      buffer: Uint8Array | ArrayBuffer,
      options?: Record<string, unknown>
    ): Promise<OrtSessionLike>;
  };
  Tensor?: new (type: string, data: Float32Array, dims: number[]) => unknown;
}

export interface VoiceDenoiseEngineOptions {
  /** Base URL for DeepFilterNet3 ONNX weights (defaults to Gleedwave R2 bucket). */
  modelBaseUrl?: string;
  /** Model filename under `modelBaseUrl` (default `'model.onnx'`). */
  modelFilename?: string;
  /** Fetch implementation override for testing. */
  fetchImpl?: typeof fetch;
  /** Lazy loader for `onnxruntime-web` (defaults to dynamic `import('onnxruntime-web')`). */
  loadOrt?: () => Promise<OrtModuleLike>;
  /** Network fetch timeout in ms before falling back cleanly (default 5000ms). */
  timeoutMs?: number;
  /** Minimum deviceMemory in GB required to attempt DeepFilterNet3 (default 1). */
  minDeviceMemoryGb?: number;
}

export interface VoiceDenoiseEngine {
  getStatus(): VoiceDenoiseStatus;
  ensureLoaded(onStatus?: (status: VoiceDenoiseStatus) => void): Promise<VoiceDenoiseStatus>;
  processPcm(
    input: Float32Array,
    sampleRate?: number,
    strength?: number
  ): Promise<Float32Array>;
  dispose(): void;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pure, non-destructive studio Web Audio DSP fallback voice denoiser:
 * 1) 85 Hz 2nd-order Butterworth high-pass filter (removes rumble & HVAC hum)
 * 2) Adaptive noise-floor RMS expander/gate (estimates 15th-percentile floor)
 * 3) Gentle high-frequency de-hiss during noise-dominated frames
 * 4) Wet/dry mix controlled by `strength` in [0, 100].
 *
 * Always returns a new `Float32Array` without mutating `input`.
 */
export function applyWebAudioVoiceDenoise(
  input: Float32Array,
  sampleRate = 48_000,
  strength = 75
): Float32Array {
  const len = input.length;
  const out = new Float32Array(len);
  if (len === 0) return out;

  const wet = clamp01(strength / 100);
  if (wet <= 0.001) {
    out.set(input);
    return out;
  }

  // 1. 2nd-order Butterworth High-Pass Filter at 85 Hz
  const sr = Math.max(8_000, sampleRate);
  const fc = 85;
  const w0 = (2 * Math.PI * fc) / sr;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = ((1 + cosW0) * 0.5) / a0;
  const b1 = -(1 + cosW0) / a0;
  const b2 = ((1 + cosW0) * 0.5) / a0;
  const a1 = (-2 * cosW0) / a0;
  const a2 = (1 - alpha) / a0;

  const hp = new Float32Array(len);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < len; i++) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    hp[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }

  // 2. Frame-based RMS energy analysis (10 ms frames) to estimate noise floor
  const frameSize = Math.max(64, Math.round(sr * 0.01));
  const frameCount = Math.max(1, Math.ceil(len / frameSize));
  const frameRms = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSize;
    const end = Math.min(len, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = hp[i];
      sumSq += s * s;
    }
    frameRms[f] = Math.sqrt(sumSq / Math.max(1, end - start));
  }

  // Estimate noise floor from 15th percentile frame RMS
  const sortedRms = Float32Array.from(frameRms).sort();
  const floorIdx = Math.min(frameCount - 1, Math.floor(frameCount * 0.15));
  const noiseFloor = Math.max(1e-4, sortedRms[floorIdx]);
  const gateThreshold = noiseFloor * (1.45 + wet * 1.35);
  const minAttenuation = 1 - wet * 0.88; // up to ~18 dB noise reduction

  // 3. Smooth expander gain envelope + gentle de-hiss on attenuated frames
  let envGain = 1;
  let lpState = 0;
  const attackCoeff = 0.35;
  const releaseCoeff = 0.06;

  for (let f = 0; f < frameCount; f++) {
    const rms = frameRms[f];
    const ratio = gateThreshold > 0 ? rms / gateThreshold : 1;
    const targetGain =
      ratio >= 1
        ? 1
        : minAttenuation + (1 - minAttenuation) * Math.pow(clamp01(ratio), 2.2);

    const start = f * frameSize;
    const end = Math.min(len, start + frameSize);
    for (let i = start; i < end; i++) {
      const coeff = targetGain > envGain ? attackCoeff : releaseCoeff;
      envGain += (targetGain - envGain) * coeff;

      const s = hp[i];
      // Gentle one-pole low-pass de-hiss applied proportionally when noise gate is attenuating
      lpState += (s - lpState) * 0.28;
      const hissMix = clamp01((1 - envGain) * 0.65);
      const denoised = (s * (1 - hissMix) + lpState * hissMix) * envGain;

      // Wet/dry blend with original signal
      out[i] = input[i] * (1 - wet) + denoised * wet;
    }
  }

  return out;
}

/**
 * Lazily loads DeepFilterNet3 (48 kHz ONNX) on demand from R2 only when the user
 * enables "Clean Voice", with automatic non-blocking fallback to Web Audio DSP
 * if weights cannot be fetched or device memory / WASM constraints are hit.
 */
export function createVoiceDenoiseEngine(
  options: VoiceDenoiseEngineOptions = {}
): VoiceDenoiseEngine {
  const baseUrl = (options.modelBaseUrl ?? DEEPFILTERNET3_MODEL_BASE_URL).replace(/\/+$/, '') + '/';
  const modelFilename = options.modelFilename ?? 'model.onnx';
  const timeoutMs = options.timeoutMs ?? 5_000;
  const minDeviceMemoryGb = options.minDeviceMemoryGb ?? 1;

  let status: VoiceDenoiseStatus = {
    state: 'idle',
    engine: 'idle',
    progress: 0,
    message: 'Off',
  };
  let ortSession: OrtSessionLike | null = null;
  let ortModule: OrtModuleLike | null = null;
  let loadPromise: Promise<VoiceDenoiseStatus> | null = null;
  let disposed = false;

  const updateStatus = (
    next: VoiceDenoiseStatus,
    cb?: (s: VoiceDenoiseStatus) => void
  ): VoiceDenoiseStatus => {
    status = next;
    cb?.(next);
    return next;
  };

  return {
    getStatus(): VoiceDenoiseStatus {
      return status;
    },

    async ensureLoaded(onStatus?: (s: VoiceDenoiseStatus) => void): Promise<VoiceDenoiseStatus> {
      if (status.state === 'ready' || status.state === 'fallback') {
        onStatus?.(status);
        return status;
      }
      if (loadPromise) {
        const res = await loadPromise;
        onStatus?.(res);
        return res;
      }

      loadPromise = (async () => {
        updateStatus(
          {
            state: 'loading',
            engine: 'deepfilternet3',
            progress: 12,
            message: 'Loading DeepFilterNet3 (48 kHz)…',
          },
          onStatus
        );

        // Guard low-memory devices before allocating ONNX WASM weights
        const navMem =
          typeof navigator !== 'undefined'
            ? (navigator as unknown as { deviceMemory?: number }).deviceMemory
            : undefined;
        if (typeof navMem === 'number' && navMem < minDeviceMemoryGb) {
          return updateStatus(
            {
              state: 'fallback',
              engine: 'webaudio-fallback',
              progress: 100,
              message: 'Fallback DSP (Low-memory mode)',
            },
            onStatus
          );
        }

        const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
        if (!fetchFn) {
          return updateStatus(
            {
              state: 'fallback',
              engine: 'webaudio-fallback',
              progress: 100,
              message: 'Fallback DSP (HPF + Noise Gate)',
            },
            onStatus
          );
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const res = await fetchFn(`${baseUrl}${modelFilename}`, {
            method: 'GET',
            mode: 'cors',
            signal: controller.signal,
          });
          clearTimeout(timer);

          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }

          updateStatus(
            {
              state: 'loading',
              engine: 'deepfilternet3',
              progress: 52,
              message: 'Initializing DeepFilterNet3 runtime…',
            },
            onStatus
          );

          const modelBytes = new Uint8Array(await res.arrayBuffer());
          if (modelBytes.byteLength < 16) {
            throw new Error('Empty model payload');
          }

          const ort = options.loadOrt
            ? await options.loadOrt()
            : ((await import('onnxruntime-web')) as unknown as OrtModuleLike);

          if (!ort.InferenceSession || typeof ort.InferenceSession.create !== 'function') {
            throw new Error('ONNX Runtime InferenceSession unavailable');
          }

          updateStatus(
            {
              state: 'loading',
              engine: 'deepfilternet3',
              progress: 82,
              message: 'Compiling DeepFilterNet3 WASM graph…',
            },
            onStatus
          );

          const session = await ort.InferenceSession.create(modelBytes, {
            executionProviders: ['wasm'],
          });

          if (disposed) {
            void session.release?.();
            return status;
          }

          ortModule = ort;
          ortSession = session;
          return updateStatus(
            {
              state: 'ready',
              engine: 'deepfilternet3',
              progress: 100,
              message: 'DeepFilterNet3 48 kHz active',
            },
            onStatus
          );
        } catch {
          clearTimeout(timer);
          return updateStatus(
            {
              state: 'fallback',
              engine: 'webaudio-fallback',
              progress: 100,
              message: 'Fallback DSP (HPF + Noise Gate)',
            },
            onStatus
          );
        }
      })();

      return loadPromise;
    },

    async processPcm(
      input: Float32Array,
      sampleRate = 48_000,
      strength = 75
    ): Promise<Float32Array> {
      if (input.length === 0) return new Float32Array(0);
      const wet = clamp01(strength / 100);
      if (wet <= 0.001) {
        return Float32Array.from(input);
      }

      // Yield briefly so UI toggle/slider animations remain responsive
      await Promise.resolve();

      if (ortSession && ortSession.run && ortModule?.Tensor) {
        try {
          const inputName = ortSession.inputNames?.[0] ?? 'input';
          const tensor = new ortModule.Tensor('float32', input, [1, input.length]);
          const outputs = await ortSession.run({ [inputName]: tensor });
          const outName = ortSession.outputNames?.[0] ?? Object.keys(outputs)[0];
          const cleaned = outputs[outName]?.data;
          if (cleaned && cleaned.length === input.length) {
            const mixed = new Float32Array(input.length);
            for (let i = 0; i < input.length; i++) {
              mixed[i] = input[i] * (1 - wet) + cleaned[i] * wet;
            }
            return mixed;
          }
        } catch {
          // Fall through cleanly to Web Audio DSP cleaner
        }
      }

      return applyWebAudioVoiceDenoise(input, sampleRate, strength);
    },

    dispose(): void {
      disposed = true;
      if (ortSession?.release) {
        void ortSession.release();
      }
      ortSession = null;
      ortModule = null;
      loadPromise = null;
    },
  };
}
