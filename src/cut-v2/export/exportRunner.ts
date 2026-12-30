import type { TimeMs } from '../core/schema.ts';
import { formatSrt, formatVtt } from '../graphics/captions.ts';
import { validateExportPlan } from './exportPlanner.ts';
import type { ExportPlan, ValidateExportPlanOptions } from './exportPlanner.ts';

export type ExportPhase =
  | 'idle'
  | 'preparing'
  | 'encoding'
  | 'muxing'
  | 'captions'
  | 'done'
  | 'cancelled'
  | 'error';

export type ExportBackendKind = 'webcodecs' | 'fallback';

export interface ExportProgress {
  phase: ExportPhase;
  frame: number;
  totalFrames: number;
  /** Completion percentage in [0, 100]. */
  percent: number;
  /** Estimated remaining time in ms, or `null` when not yet computable. */
  etaMs: number | null;
  message?: string;
}

export interface ExportSidecarOutput {
  format: 'srt' | 'vtt';
  filename: string;
  mimeType: string;
  content: string;
  blob: Blob;
}

export interface ExportResult {
  backend: ExportBackendKind;
  mediaBlob: Blob;
  mimeType: string;
  filename: string;
  durationMs: TimeMs;
  framesEncoded: number;
  sidecar?: ExportSidecarOutput;
}

export interface EncoderBackendHooks {
  readonly signal: AbortSignal;
  onFrame(frame: number, totalFrames: number): void;
  onPhase(phase: ExportPhase, message?: string): void;
}

export interface EncoderBackend {
  readonly kind: ExportBackendKind;
  encode(plan: ExportPlan, hooks: EncoderBackendHooks): Promise<Blob>;
}

export interface ExportRunnerOptions {
  plan: ExportPlan;
  /** Base filename without extension (default: `'export'`). */
  baseFilename?: string;
  /** Optional validation constraints applied before encoding starts. */
  validationOptions?: ValidateExportPlanOptions;
  onProgress?: (progress: ExportProgress) => void;
  /** Override WebCodecs detection (defaults to checking `globalThis.VideoEncoder` & `AudioEncoder`). */
  detectWebCodecs?: () => boolean;
  /** Lazy loader for WebCodecs encoder/muxer backend (only called on demand when available). */
  loadWebCodecsBackend?: () => Promise<EncoderBackend>;
  /** Lazy loader for fallback software/MediaRecorder encoder when WebCodecs is unavailable. */
  loadFallbackBackend?: () => Promise<EncoderBackend>;
  /** Injectable monotonic clock in ms (defaults to `Date.now`). */
  now?: () => number;
}

export interface ExportRunner {
  getState(): ExportPhase;
  start(): Promise<ExportResult>;
  cancel(): void;
}

export class ExportCancelledError extends Error {
  constructor(message = 'Export cancelled') {
    super(message);
    this.name = 'ExportCancelledError';
  }
}

/**
 * Checks whether WebCodecs (`VideoEncoder` and `AudioEncoder`) are available
 * in the current runtime.
 */
export function isWebCodecsAvailable(): boolean {
  const g = globalThis as Record<string, unknown>;
  return typeof g.VideoEncoder === 'function' && typeof g.AudioEncoder === 'function';
}

/**
 * Builds an SRT or WebVTT sidecar Blob from the plan's shifted/clamped captions.
 */
export function buildCaptionSidecar(
  plan: ExportPlan,
  baseFilename: string
): ExportSidecarOutput | undefined {
  if (plan.captionSidecar === 'none') return undefined;

  const isSrt = plan.captionSidecar === 'srt';
  const content = isSrt ? formatSrt(plan.captions) : formatVtt(plan.captions);
  const mimeType = isSrt ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8';
  const filename = `${baseFilename}.${plan.captionSidecar}`;
  const blob = new Blob([content], { type: mimeType });

  return {
    format: plan.captionSidecar,
    filename,
    mimeType,
    content,
    blob,
  };
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 100 ? 100 : value;
}

/**
 * Creates a cancellable, lazy-loaded client-side export runner with automatic
 * graceful fallback when WebCodecs is unavailable.
 */
export function createExportRunner(options: ExportRunnerOptions): ExportRunner {
  const { plan, onProgress } = options;
  const baseFilename = options.baseFilename?.trim() || 'export';
  const detectWebCodecs = options.detectWebCodecs ?? isWebCodecsAvailable;
  const now = options.now ?? Date.now;

  let state: ExportPhase = 'idle';
  let started = false;
  let cancelled = false;
  let lastFrame = 0;
  const totalFrames = plan.frameCount;
  const controller = new AbortController();

  const emit = (
    phase: ExportPhase,
    frame: number,
    percent: number,
    etaMs: number | null,
    message?: string
  ): void => {
    state = phase;
    onProgress?.({
      phase,
      frame,
      totalFrames,
      percent: clampPercent(percent),
      etaMs,
      ...(message !== undefined ? { message } : {}),
    });
  };

  const checkCancelled = (): void => {
    if (cancelled || controller.signal.aborted) {
      throw new ExportCancelledError();
    }
  };

  return {
    getState(): ExportPhase {
      return state;
    },

    cancel(): void {
      if (cancelled || state === 'done' || state === 'error') return;
      cancelled = true;
      controller.abort();
      emit('cancelled', lastFrame, totalFrames > 0 ? (lastFrame / totalFrames) * 100 : 0, null);
    },

    async start(): Promise<ExportResult> {
      if (cancelled) {
        throw new ExportCancelledError();
      }
      if (started) {
        throw new Error('ExportRunner.start() can only be called once per runner instance');
      }
      started = true;

      const validation = validateExportPlan(plan, options.validationOptions);
      if (!validation.valid) {
        const msg = validation.errors.map((e) => e.message).join('; ');
        emit('error', 0, 0, null, msg);
        throw new Error(`Invalid export plan: ${msg}`);
      }

      emit('preparing', 0, 0, null);
      const startedAt = now();

      try {
        checkCancelled();

        const useWebCodecs = detectWebCodecs() && options.loadWebCodecsBackend !== undefined;
        let backend: EncoderBackend;

        if (useWebCodecs && options.loadWebCodecsBackend) {
          backend = await options.loadWebCodecsBackend();
        } else if (options.loadFallbackBackend) {
          backend = await options.loadFallbackBackend();
        } else {
          throw new Error(
            'WebCodecs (VideoEncoder/AudioEncoder) is unavailable and no fallback encoder backend was provided.'
          );
        }

        checkCancelled();
        emit('encoding', 0, 0, null, `Using ${backend.kind} backend`);

        const mediaBlob = await backend.encode(plan, {
          signal: controller.signal,
          onFrame: (frame, total) => {
            if (cancelled || controller.signal.aborted) return;
            const denom = total > 0 ? total : totalFrames;
            lastFrame = frame;
            const elapsedMs = Math.max(0, now() - startedAt);
            const pct = denom > 0 ? (frame / denom) * 90 : 0;
            const etaMs =
              frame > 0 && denom > 0
                ? Math.max(0, Math.round((elapsedMs / frame) * Math.max(0, denom - frame)))
                : null;
            emit('encoding', frame, pct, etaMs);
          },
          onPhase: (phase, message) => {
            if (cancelled || controller.signal.aborted) return;
            const pct = phase === 'muxing' ? 92 : totalFrames > 0 ? (lastFrame / totalFrames) * 90 : 50;
            emit(phase, lastFrame, pct, phase === 'muxing' ? 0 : null, message);
          },
        });

        checkCancelled();

        let sidecar: ExportSidecarOutput | undefined;
        if (plan.captionSidecar !== 'none') {
          emit('captions', totalFrames, 96, 0, `Generating ${plan.captionSidecar.toUpperCase()} sidecar`);
          sidecar = buildCaptionSidecar(plan, baseFilename);
        }

        checkCancelled();
        emit('done', totalFrames, 100, 0);

        return {
          backend: backend.kind,
          mediaBlob,
          mimeType: plan.preset.mimeType,
          filename: `${baseFilename}.${plan.preset.fileExtension}`,
          durationMs: plan.durationMs,
          framesEncoded: totalFrames,
          ...(sidecar !== undefined ? { sidecar } : {}),
        };
      } catch (err: unknown) {
        if (err instanceof ExportCancelledError || cancelled || controller.signal.aborted) {
          if (state !== 'cancelled') {
            emit('cancelled', lastFrame, totalFrames > 0 ? (lastFrame / totalFrames) * 100 : 0, null);
          }
          throw err instanceof ExportCancelledError ? err : new ExportCancelledError();
        }
        const message = err instanceof Error ? err.message : String(err);
        emit('error', lastFrame, 0, null, message);
        throw err;
      }
    },
  };
}
