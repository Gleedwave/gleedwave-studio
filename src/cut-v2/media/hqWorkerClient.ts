/**
 * TypeScript API contract and thin HTTP client for the future paid `hq` GPU worker backend.
 *
 * Free client-side mode leaves `baseUrl` unset so this client stays disabled
 * and performs zero network calls.
 */

export type HqJobType = 'upscale-seedvr2' | 'upscale-flashvsr' | 'roto-sam21';

export type HqJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface HqRotoPrompt {
  frameMs: number;
  /** Normalized horizontal coordinate in [0, 1]. */
  x: number;
  /** Normalized vertical coordinate in [0, 1]. */
  y: number;
  label: 'foreground' | 'background';
}

export interface HqVideoDenoiseUniforms {
  /** Normalized strength in [0, 1] matching WebGL2 `uDenoiseStrength`. */
  uDenoiseStrength: number;
  /** 1 for chroma-only bilateral denoise, 0 for full RGB edge-preserving bilateral denoise. */
  uDenoiseChromaOnly: 0 | 1;
}

export interface HqVoiceDenoiseConfig {
  enabled: boolean;
  /** Wet/dry strength in [0, 100]. */
  strength: number;
  /** Active engine used during preview ('deepfilternet3' | 'rnnoise-wasm' | 'webaudio-fallback'). */
  engine?: string;
}

export interface HqJobRequest {
  jobType: HqJobType;
  sourceUrl: string;
  clipId?: string;
  scaleFactor?: 2 | 4;
  targetFps?: number;
  rotoPrompts?: HqRotoPrompt[];
  videoDenoise?: HqVideoDenoiseUniforms;
  voiceDenoise?: HqVoiceDenoiseConfig;
  idempotencyKey?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface HqJobResult {
  jobId: string;
  jobType: HqJobType;
  status: HqJobStatus;
  /** Completion percentage in [0, 100]. */
  progress: number;
  outputUrl?: string;
  error?: string;
  etaMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface HqCancelResult {
  jobId: string;
  canceled: boolean;
  status: HqJobStatus;
}

export interface HqWorkerClientConfig {
  /** Base URL of the paid HQ GPU worker API. Leave unset/empty in free client-side mode. */
  baseUrl?: string | null;
  /** Optional auth token provider (sent as `Authorization: Bearer <token>`). */
  getAuthToken?: () => string | null | undefined | Promise<string | null | undefined>;
  /** Optional fetch implementation override (defaults to `globalThis.fetch`). */
  fetchImpl?: typeof fetch;
}

export interface HqWorkerClient {
  readonly enabled: boolean;
  readonly baseUrl: string | null;
  submitJob(request: HqJobRequest, signal?: AbortSignal): Promise<HqJobResult>;
  getJobStatus(jobId: string, signal?: AbortSignal): Promise<HqJobResult>;
  cancelJob(jobId: string, signal?: AbortSignal): Promise<HqCancelResult>;
}

export class HqWorkerDisabledError extends Error {
  constructor(operation: string) {
    super(`HQ GPU worker client is disabled (baseUrl not configured); cannot run ${operation}.`);
    this.name = 'HqWorkerDisabledError';
  }
}

export class HqWorkerRequestError extends Error {
  readonly status: number;
  readonly responseBody?: string;

  constructor(message: string, status: number, responseBody?: string) {
    super(message);
    this.name = 'HqWorkerRequestError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

function normalizeBaseUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.replace(/\/+$/, '');
}

function assertValidJobId(jobId: string): string {
  const trimmed = jobId.trim();
  if (!trimmed) {
    throw new Error('jobId must be a non-empty string.');
  }
  return trimmed;
}

export function createHqWorkerClient(config: HqWorkerClientConfig = {}): HqWorkerClient {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  const enabled = baseUrl !== null;

  const resolveFetch = (): typeof fetch => {
    const fn = config.fetchImpl ?? globalThis.fetch;
    if (typeof fn !== 'function') {
      throw new Error('No fetch implementation available for HQ GPU worker client.');
    }
    return fn;
  };

  const buildHeaders = async (
    extra?: Record<string, string>,
  ): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...extra,
    };
    if (config.getAuthToken) {
      const token = await config.getAuthToken();
      if (token && token.trim()) {
        headers.Authorization = `Bearer ${token.trim()}`;
      }
    }
    return headers;
  };

  const parseJsonResponse = async <T>(res: Response, operation: string): Promise<T> => {
    if (!res.ok) {
      let bodyText: string | undefined;
      try {
        bodyText = await res.text();
      } catch {
        bodyText = undefined;
      }
      throw new HqWorkerRequestError(
        `HQ worker ${operation} failed with HTTP ${res.status}`,
        res.status,
        bodyText,
      );
    }
    return (await res.json()) as T;
  };

  return {
    enabled,
    baseUrl,

    async submitJob(request: HqJobRequest, signal?: AbortSignal): Promise<HqJobResult> {
      if (!enabled || !baseUrl) {
        throw new HqWorkerDisabledError('submitJob');
      }
      if (!request.sourceUrl || !request.sourceUrl.trim()) {
        throw new Error('sourceUrl must be a non-empty string.');
      }

      const extraHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (request.idempotencyKey && request.idempotencyKey.trim()) {
        extraHeaders['Idempotency-Key'] = request.idempotencyKey.trim();
      }

      const payload: HqJobRequest = {
        jobType: request.jobType,
        sourceUrl: request.sourceUrl.trim(),
        ...(request.clipId !== undefined ? { clipId: request.clipId } : {}),
        ...(request.scaleFactor !== undefined ? { scaleFactor: request.scaleFactor } : {}),
        ...(request.targetFps !== undefined ? { targetFps: request.targetFps } : {}),
        ...(request.rotoPrompts !== undefined ? { rotoPrompts: request.rotoPrompts } : {}),
        ...(request.videoDenoise !== undefined ? { videoDenoise: request.videoDenoise } : {}),
        ...(request.voiceDenoise !== undefined ? { voiceDenoise: request.voiceDenoise } : {}),
        ...(request.idempotencyKey !== undefined ? { idempotencyKey: request.idempotencyKey.trim() } : {}),
        ...(request.metadata !== undefined ? { metadata: request.metadata } : {}),
      };

      const fetchFn = resolveFetch();
      const headers = await buildHeaders(extraHeaders);
      const res = await fetchFn(`${baseUrl}/v1/hq/jobs`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal,
      });

      return parseJsonResponse<HqJobResult>(res, 'submitJob');
    },

    async getJobStatus(jobId: string, signal?: AbortSignal): Promise<HqJobResult> {
      if (!enabled || !baseUrl) {
        throw new HqWorkerDisabledError('getJobStatus');
      }
      const cleanId = assertValidJobId(jobId);
      const fetchFn = resolveFetch();
      const headers = await buildHeaders();
      const res = await fetchFn(`${baseUrl}/v1/hq/jobs/${encodeURIComponent(cleanId)}`, {
        method: 'GET',
        headers,
        signal,
      });

      return parseJsonResponse<HqJobResult>(res, 'getJobStatus');
    },

    async cancelJob(jobId: string, signal?: AbortSignal): Promise<HqCancelResult> {
      if (!enabled || !baseUrl) {
        throw new HqWorkerDisabledError('cancelJob');
      }
      const cleanId = assertValidJobId(jobId);
      const fetchFn = resolveFetch();
      const headers = await buildHeaders();
      const res = await fetchFn(`${baseUrl}/v1/hq/jobs/${encodeURIComponent(cleanId)}/cancel`, {
        method: 'POST',
        headers,
        signal,
      });

      return parseJsonResponse<HqCancelResult>(res, 'cancelJob');
    },
  };
}
