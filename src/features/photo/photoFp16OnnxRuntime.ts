/// <reference lib="webworker" />
/**
 * Shared FP16 ONNX Runtime Web helper for lazy photo restoration workers
 * (DDColor-tiny colorization, Scratch Detector, MI-GAN inpainting).
 *
 * Enforces all memory & runtime safety rules:
 *  - Zero top-level ONNX Runtime imports (dynamic import from same-origin `/ort/ort.webgpu.min.mjs`).
 *  - `graphOptimizationLevel: 'disabled'` on every fp16 InferenceSession to prevent constant-folding
 *    Cast nodes into a second fp32 copy in RAM.
 *  - Fallback chain: tries `['webgpu', 'wasm']` first; on WebGPU adapter loss, OOM, or unsupported
 *    fp16 shader error (e.g. Safari/iOS), releases the failed session cleanly and retries once on
 *    `['wasm']` without surfacing unhandled rejections.
 *  - Streaming R2 download with progress + chunked IndexedDB (and Cache API fallback) caching.
 *  - Explicit 404 / network unavailability classification (`ModelUnavailableError`) so missing models
 *    skip cleanly without breaking other tools.
 *  - Sequential session disposal: `releaseAfterRun` releases immediately after each stage (for
 *    Auto-Restore), while standalone runs auto-release after a 60s idle timeout.
 *  - Dynamic I/O inspection via `session.inputNames`, `session.outputNames`, `inputMetadata`, and
 *    `outputMetadata` with full IEEE-754 `float16` <-> `float32` conversion support.
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';

const IDB_NAME = 'gleedwave-photo-restore-models-idb';
const IDB_STORE = 'models';
const IDB_CHUNK_BYTES = 16 * 1024 * 1024; // Well below Chromium 128 MB IDB IPC limit
const CACHE_API_NAME = 'gleedwave-photo-restore-models-v1';
const ORT_WASM_URL =
  'https://templates.gleedwave.ai/photo/models/ort/ort-wasm-simd-threaded.jsep.wasm';

export const STANDALONE_SESSION_IDLE_MS = 60_000;

export type Fp16OnnxBackend = 'webgpu' | 'wasm';

export class ModelUnavailableError extends Error {
  readonly status?: number;
  readonly url: string;
  readonly userMessage: string;

  constructor(url: string, userMessage: string, status?: number) {
    super(userMessage);
    this.name = 'ModelUnavailableError';
    this.url = url;
    this.status = status;
    this.userMessage = userMessage;
  }
}

interface IdbChunkManifest {
  chunked: true;
  totalBytes: number;
  chunkCount: number;
}

export interface TensorIoSpec {
  name: string;
  type: string;
  shape: ReadonlyArray<number | string>;
}

let ortModule: typeof OrtModule | null = null;
let ortConfigured = false;
let webGpuAvailable: boolean | null = null;
let webGpuFp16Broken = false;

export function isMobileOrSafariWorker(): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return (
    /iPhone|iPad|iPod|Android|Mobile/i.test(ua) ||
    (/Safari/i.test(ua) && !/Chrome|CriOS|Edg/i.test(ua))
  );
}

// ============================================================
// Chunked IndexedDB + Cache API Binary Model Cache
// ============================================================

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetBytes(key: string): Promise<Uint8Array | null> {
  const db = await openIdb();
  if (!db) return null;
  try {
    const val = await new Promise<unknown>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (!val) return null;
    if (val instanceof ArrayBuffer) {
      return val.byteLength > 1024 ? new Uint8Array(val) : null;
    }
    if (val instanceof Uint8Array) {
      return val.byteLength > 1024 ? val : null;
    }
    if (
      typeof val === 'object' &&
      val !== null &&
      (val as IdbChunkManifest).chunked === true &&
      (val as IdbChunkManifest).totalBytes > 1024
    ) {
      const manifest = val as IdbChunkManifest;
      const out = new Uint8Array(manifest.totalBytes);
      let offset = 0;
      for (let i = 0; i < manifest.chunkCount; i += 1) {
        const chunk = await new Promise<ArrayBuffer | Uint8Array | null>((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(`${key}::chunk:${i}`);
            req.onsuccess = () => resolve((req.result as ArrayBuffer | Uint8Array) ?? null);
            req.onerror = () => resolve(null);
            tx.onabort = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
        if (!chunk) return null;
        const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        if (offset + u8.byteLength > out.byteLength) return null;
        out.set(u8, offset);
        offset += u8.byteLength;
      }
      return offset === manifest.totalBytes ? out : null;
    }
    return null;
  } catch {
    return null;
  } finally {
    try {
      db.close();
    } catch {
      // ignore
    }
  }
}

async function idbPutBytes(key: string, bytes: Uint8Array): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  try {
    if (bytes.byteLength <= IDB_CHUNK_BYTES) {
      const ok = await new Promise<boolean>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(bytes.slice(0), key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
      return ok;
    }
    const chunkCount = Math.ceil(bytes.byteLength / IDB_CHUNK_BYTES);
    for (let i = 0; i < chunkCount; i += 1) {
      const start = i * IDB_CHUNK_BYTES;
      const end = Math.min(bytes.byteLength, start + IDB_CHUNK_BYTES);
      const slice = bytes.slice(start, end);
      const ok = await new Promise<boolean>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(slice, `${key}::chunk:${i}`);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
      if (!ok) return false;
    }
    const manifest: IdbChunkManifest = {
      chunked: true,
      totalBytes: bytes.byteLength,
      chunkCount,
    };
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(manifest, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  } catch {
    return false;
  } finally {
    try {
      db.close();
    } catch {
      // ignore
    }
  }
}

async function cacheApiGetBytes(url: string): Promise<Uint8Array | null> {
  try {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(CACHE_API_NAME);
    const match = await cache.match(url);
    if (!match || !match.ok) return null;
    const buf = await match.arrayBuffer();
    return buf.byteLength > 1024 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
}

async function cacheApiPutBytes(url: string, bytes: Uint8Array): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(CACHE_API_NAME);
    const resp = new Response(bytes.slice(0), {
      status: 200,
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    await cache.put(url, resp);
  } catch {
    // best-effort cache
  }
}

export interface FetchModelOptions {
  unavailableMessage: string;
  isCancelled: () => boolean;
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void;
}

/**
 * Fetches an ONNX model binary from IndexedDB / Cache API or streams from R2 with live progress.
 * Throws `ModelUnavailableError` cleanly on HTTP 404 or network unavailability.
 */
export async function fetchCachedModelBytes(
  url: string,
  options: FetchModelOptions,
): Promise<{ bytes: Uint8Array; cached: boolean }> {
  const cacheKey = `model::${url}`;
  const idbHit = await idbGetBytes(cacheKey);
  if (idbHit) {
    options.onProgress?.(100, idbHit.byteLength, idbHit.byteLength);
    return { bytes: idbHit, cached: true };
  }

  const cacheHit = await cacheApiGetBytes(url);
  if (cacheHit) {
    options.onProgress?.(100, cacheHit.byteLength, cacheHit.byteLength);
    return { bytes: cacheHit, cached: true };
  }

  if (options.isCancelled()) {
    const err = new Error('Cancelled');
    err.name = 'AbortError';
    throw err;
  }

  let resp: Response;
  try {
    const isCrossOrigin =
      /^https?:\/\//i.test(url) && !url.startsWith(self.location.origin);
    resp = await fetch(
      url,
      isCrossOrigin ? { mode: 'cors', credentials: 'omit' } : { credentials: 'same-origin' },
    );
  } catch {
    throw new ModelUnavailableError(url, options.unavailableMessage);
  }

  if (!resp.ok) {
    throw new ModelUnavailableError(url, options.unavailableMessage, resp.status);
  }

  const total = Number(resp.headers.get('content-length') || 0);
  let bytes: Uint8Array;

  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    let lastReportedPct = -1;

    try {
      while (true) {
        if (options.isCancelled()) {
          await reader.cancel().catch(() => {});
          const err = new Error('Cancelled');
          err.name = 'AbortError';
          throw err;
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          const pct = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 50;
          if (pct !== lastReportedPct && (pct % 5 === 0 || pct >= 95)) {
            lastReportedPct = pct;
            options.onProgress?.(pct, received, total || received);
          }
        }
      }
    } catch (err) {
      await reader.cancel().catch(() => {});
      if (err instanceof Error && err.name === 'AbortError') throw err;
      throw new ModelUnavailableError(url, options.unavailableMessage);
    }

    bytes = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) {
      bytes.set(c, offset);
      offset += c.byteLength;
    }
  } else {
    try {
      const buf = await resp.arrayBuffer();
      bytes = new Uint8Array(buf);
      options.onProgress?.(100, bytes.byteLength, total || bytes.byteLength);
    } catch {
      throw new ModelUnavailableError(url, options.unavailableMessage);
    }
  }

  if (bytes.byteLength < 1024) {
    throw new ModelUnavailableError(url, options.unavailableMessage);
  }

  // Persist to IndexedDB (chunked) with Cache API fallback (non-blocking)
  void idbPutBytes(cacheKey, bytes).then((saved) => {
    if (!saved) void cacheApiPutBytes(url, bytes);
  });

  return { bytes, cached: false };
}

// ============================================================
// Lazy Dynamic ONNX Runtime Web Bootstrap (Zero Top-Level Import)
// ============================================================

export async function ensureFp16Ort(isCancelled: () => boolean): Promise<typeof OrtModule> {
  if (ortModule && ortConfigured) return ortModule;

  if (!ortModule) {
    const modUrl = `${self.location.origin}/ort/ort.webgpu.min.mjs`;
    const imported = (await import(/* @vite-ignore */ modUrl)) as typeof OrtModule & {
      default?: typeof OrtModule;
    };
    ortModule = imported.InferenceSession ? imported : (imported.default ?? imported);
  }

  if (!ortConfigured) {
    if (isCancelled()) {
      const err = new Error('Cancelled');
      err.name = 'AbortError';
      throw err;
    }

    let wasmBinary = await idbGetBytes('ort-wasm-jsep');
    if (!wasmBinary) {
      try {
        const resp = await fetch(ORT_WASM_URL, { mode: 'cors', credentials: 'omit' });
        if (resp.ok) {
          wasmBinary = new Uint8Array(await resp.arrayBuffer());
          void idbPutBytes('ort-wasm-jsep', wasmBinary);
        }
      } catch {
        // Best-effort prefetch; ORT will fall back to wasmPaths URL if needed
      }
    }

    const canThreads = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
    const hw =
      typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
        ? navigator.hardwareConcurrency
        : 2;
    const maxThreads = isMobileOrSafariWorker() ? 2 : Math.min(4, Math.max(1, hw));

    ortModule.env.wasm.proxy = false;
    ortModule.env.wasm.simd = true;
    ortModule.env.wasm.numThreads = canThreads ? maxThreads : 1;
    if (wasmBinary) {
      ortModule.env.wasm.wasmBinary = wasmBinary.buffer.slice(
        wasmBinary.byteOffset,
        wasmBinary.byteOffset + wasmBinary.byteLength,
      );
    }
    ortModule.env.wasm.wasmPaths = {
      mjs: `${self.location.origin}/ort/ort-wasm-simd-threaded.jsep.mjs`,
      ...(wasmBinary ? {} : { wasm: ORT_WASM_URL }),
    };
    ortConfigured = true;
  }

  return ortModule;
}

export async function detectWebGpuSupport(): Promise<boolean> {
  if (webGpuFp16Broken) return false;
  if (webGpuAvailable !== null) return webGpuAvailable;
  try {
    const nav = self.navigator as Navigator & {
      gpu?: {
        requestAdapter: (opts?: { powerPreference?: string }) => Promise<unknown | null>;
      };
    };
    if (!nav?.gpu) {
      webGpuAvailable = false;
      return false;
    }
    const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
    webGpuAvailable = Boolean(adapter);
    return webGpuAvailable;
  } catch {
    webGpuAvailable = false;
    return false;
  }
}

/**
 * Creates an FP16 ONNX session with `graphOptimizationLevel: 'disabled'` to prevent constant-folding
 * Cast nodes into a duplicate fp32 copy in RAM.
 * Tries `['webgpu', 'wasm']` first, then cleanly retries once with `['wasm']` if WebGPU fails.
 */
async function createFp16Session(
  ort: typeof OrtModule,
  modelBytes: Uint8Array,
  tryWebGpu: boolean,
): Promise<{ session: OrtModule.InferenceSession; backend: Fp16OnnxBackend }> {
  if (tryWebGpu && !webGpuFp16Broken) {
    try {
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['webgpu', 'wasm'],
        graphOptimizationLevel: 'disabled',
      });
      return { session, backend: 'webgpu' };
    } catch {
      // WebGPU adapter loss, OOM, or unsupported fp16 shader — retry cleanly on WASM once.
      webGpuFp16Broken = true;
    }
  }

  const session = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'disabled',
  });
  return { session, backend: 'wasm' };
}

/**
 * Manages a single active FP16 InferenceSession at a time with:
 *  - Immediate sequential disposal (`releaseAfterRun: true` during Auto-Restore)
 *  - Automatic 60s idle timeout disposal for standalone runs
 *  - Automatic WebGPU -> WASM retry on runtime adapter loss / OOM / fp16 shader error
 */
export class ManagedFp16Session {
  private current: {
    modelUrl: string;
    session: OrtModule.InferenceSession;
    backend: Fp16OnnxBackend;
  } | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  async release(): Promise<void> {
    this.clearIdleTimer();
    const prev = this.current;
    this.current = null;
    if (prev) {
      try {
        await prev.session.release();
      } catch {
        // Ignore release errors on already-lost GPU contexts
      }
    }
  }

  scheduleIdleRelease(ms = STANDALONE_SESSION_IDLE_MS): void {
    this.clearIdleTimer();
    if (!this.current) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      void this.release();
    }, ms);
  }

  async runWithSession<T>(
    modelUrl: string,
    opts: {
      unavailableMessage: string;
      releaseAfterRun: boolean;
      isCancelled: () => boolean;
      onDownloadProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void;
      onInitializing?: (backend: Fp16OnnxBackend, cached: boolean) => void;
    },
    execute: (
      ort: typeof OrtModule,
      session: OrtModule.InferenceSession,
      backend: Fp16OnnxBackend,
      cached: boolean,
    ) => Promise<T>,
  ): Promise<{ result: T; backend: Fp16OnnxBackend; cached: boolean }> {
    this.clearIdleTimer();

    // Release any different model session before creating a new one (max 1 session in RAM)
    if (this.current && this.current.modelUrl !== modelUrl) {
      await this.release();
    }

    let cached = true;
    let modelBytesRef: Uint8Array | null = null;

    // Fetch/verify model bytes FIRST so a 404 skips cleanly without downloading the ORT WASM runtime
    if (!this.current) {
      const fetched = await fetchCachedModelBytes(modelUrl, {
        unavailableMessage: opts.unavailableMessage,
        isCancelled: opts.isCancelled,
        onProgress: opts.onDownloadProgress,
      });
      cached = fetched.cached;
      modelBytesRef = fetched.bytes;
    }

    const ort = await ensureFp16Ort(opts.isCancelled);

    if (!this.current && modelBytesRef) {
      const canGpu = await detectWebGpuSupport();
      opts.onInitializing?.(canGpu ? 'webgpu' : 'wasm', cached);

      const created = await createFp16Session(ort, modelBytesRef, canGpu);
      this.current = {
        modelUrl,
        session: created.session,
        backend: created.backend,
      };
    }

    const active = this.current;
    if (!active) {
      throw new ModelUnavailableError(modelUrl, opts.unavailableMessage);
    }
    try {
      const result = await execute(ort, active.session, active.backend, cached);
      const resolvedBackend = active.backend;
      if (opts.releaseAfterRun) {
        await this.release();
      } else {
        this.scheduleIdleRelease();
      }
      return { result, backend: resolvedBackend, cached };
    } catch (err) {
      // Never retry cancellations or unavailable-model errors
      if (
        (err instanceof Error && err.name === 'AbortError') ||
        err instanceof ModelUnavailableError
      ) {
        if (opts.releaseAfterRun) {
          await this.release();
        }
        throw err;
      }

      // If WebGPU failed mid-run (adapter lost, OOM, unsupported fp16 shader), release and retry once on WASM
      if (active.backend === 'webgpu') {
        webGpuFp16Broken = true;
        await this.release();

        if (!modelBytesRef) {
          const refetched = await fetchCachedModelBytes(modelUrl, {
            unavailableMessage: opts.unavailableMessage,
            isCancelled: opts.isCancelled,
          });
          modelBytesRef = refetched.bytes;
        }
        opts.onInitializing?.('wasm', true);
        const wasmCreated = await createFp16Session(ort, modelBytesRef, false);
        modelBytesRef = null;
        this.current = {
          modelUrl,
          session: wasmCreated.session,
          backend: 'wasm',
        };
        try {
          const retryResult = await execute(ort, wasmCreated.session, 'wasm', cached);
          if (opts.releaseAfterRun) {
            await this.release();
          } else {
            this.scheduleIdleRelease();
          }
          return { result: retryResult, backend: 'wasm', cached };
        } catch (retryErr) {
          await this.release();
          throw retryErr;
        }
      }

      if (opts.releaseAfterRun) {
        await this.release();
      } else {
        this.scheduleIdleRelease();
      }
      throw err;
    }
  }
}

// ============================================================
// Dynamic I/O Metadata Inspection & Float16 Tensor Conversion
// ============================================================

export function inspectSessionInputs(session: OrtModule.InferenceSession): TensorIoSpec[] {
  const metaList = Array.isArray(session.inputMetadata) ? session.inputMetadata : [];
  return session.inputNames.map((name, idx) => {
    const meta = metaList.find((m) => m?.name === name) ?? metaList[idx];
    if (meta && 'isTensor' in meta && meta.isTensor) {
      return {
        name,
        type: String(meta.type || 'float32'),
        shape: Array.isArray(meta.shape) ? meta.shape : [],
      };
    }
    return { name, type: 'float32', shape: [] };
  });
}

export function inspectSessionOutputs(session: OrtModule.InferenceSession): TensorIoSpec[] {
  const metaList = Array.isArray(session.outputMetadata) ? session.outputMetadata : [];
  return session.outputNames.map((name, idx) => {
    const meta = metaList.find((m) => m?.name === name) ?? metaList[idx];
    if (meta && 'isTensor' in meta && meta.isTensor) {
      return {
        name,
        type: String(meta.type || 'float32'),
        shape: Array.isArray(meta.shape) ? meta.shape : [],
      };
    }
    return { name, type: 'float32', shape: [] };
  });
}

const f32ViewBuf = new ArrayBuffer(4);
const f32View = new Float32Array(f32ViewBuf);
const u32View = new Uint32Array(f32ViewBuf);

/**
 * IEEE-754 float32 -> float16 bit encoding (round-to-nearest-even).
 */
export function float32ToFloat16Bits(src: Float32Array): Uint16Array {
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i += 1) {
    f32View[0] = src[i];
    const x = u32View[0];
    const sign = (x >>> 16) & 0x8000;
    const exp = (x >>> 23) & 0xff;
    const mant = x & 0x7fffff;

    if (exp === 0xff) {
      // Inf or NaN
      out[i] = sign | 0x7c00 | (mant ? 0x0200 | (mant >>> 13) : 0);
    } else if (exp > 142) {
      // Overflow -> max finite fp16 (65504)
      out[i] = sign | 0x7bff;
    } else if (exp < 113) {
      // Subnormal or underflow to zero
      if (exp < 103) {
        out[i] = sign;
      } else {
        const m = mant | 0x800000;
        const shift = 126 - exp;
        out[i] = sign | ((m + (1 << (shift - 1))) >>> shift);
      }
    } else {
      const halfExp = (exp - 112) << 10;
      const halfMant = (mant + 0x1000) >>> 13;
      out[i] = sign | (halfExp + halfMant);
    }
  }
  return out;
}

/**
 * IEEE-754 float16 bit decoding -> float32.
 */
export function float16BitsToFloat32(src: Uint16Array): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 1) {
    const h = src[i];
    const sign = (h & 0x8000) << 16;
    const exp = (h >>> 10) & 0x1f;
    const mant = h & 0x03ff;

    if (exp === 0) {
      if (mant === 0) {
        u32View[0] = sign;
      } else {
        // Subnormal
        let m = mant;
        let e = -1;
        while ((m & 0x0400) === 0) {
          m <<= 1;
          e -= 1;
        }
        m &= 0x03ff;
        u32View[0] = sign | ((127 - 14 + e) << 23) | (m << 13);
      }
    } else if (exp === 31) {
      u32View[0] = sign | 0x7f800000 | (mant << 13);
    } else {
      u32View[0] = sign | ((exp + 112) << 23) | (mant << 13);
    }
    out[i] = f32View[0];
  }
  return out;
}

/**
 * Creates an ORT Tensor matching the model's dynamically inspected input dtype
 * (`float16`, `float32`, or `uint8`).
 */
export function createTypedInputTensor(
  ort: typeof OrtModule,
  float32Data: Float32Array,
  dims: number[],
  targetType: string,
): OrtModule.Tensor {
  if (targetType === 'float16') {
    const bits = float32ToFloat16Bits(float32Data);
    return new ort.Tensor('float16', bits, dims);
  }
  if (targetType === 'uint8') {
    const u8 = new Uint8Array(float32Data.length);
    for (let i = 0; i < float32Data.length; i += 1) {
      const v = Math.round(float32Data[i]);
      u8[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    return new ort.Tensor('uint8', u8, dims);
  }
  return new ort.Tensor('float32', float32Data, dims);
}

/**
 * Extracts any ONNX output tensor (`float32`, `float16` via Float16Array or Uint16Array, `uint8`,
 * `int32`) into a `Float32Array` for uniform post-processing.
 */
export function extractTensorDataAsFloat32(tensor: OrtModule.Tensor): Float32Array {
  const data = tensor.data;
  if (data instanceof Float32Array) {
    return data;
  }
  if (tensor.type === 'float16') {
    // Modern engines (Chrome 134+, Safari 18+) return native Float16Array where elements are already numeric floats.
    const maybeFloat16Ctor = (globalThis as unknown as { Float16Array?: Function }).Float16Array;
    if (maybeFloat16Ctor && data instanceof maybeFloat16Ctor) {
      const f16 = data as unknown as ArrayLike<number>;
      const out = new Float32Array(f16.length);
      for (let i = 0; i < f16.length; i += 1) {
        out[i] = f16[i];
      }
      return out;
    }
    if (data instanceof Uint16Array) {
      return float16BitsToFloat32(data);
    }
  }
  if (data instanceof Uint8Array || data instanceof Uint8ClampedArray || data instanceof Int32Array || data instanceof Float64Array) {
    const out = new Float32Array(data.length);
    for (let i = 0; i < data.length; i += 1) {
      out[i] = data[i];
    }
    return out;
  }
  const arr = data as unknown as ArrayLike<number>;
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i += 1) {
    out[i] = Number(arr[i]) || 0;
  }
  return out;
}

/**
 * Returns a positive finite integer dimension from metadata if static, else `fallback`.
 */
export function getStaticDim(dim: number | string | undefined, fallback: number): number {
  return typeof dim === 'number' && Number.isFinite(dim) && dim > 0 ? Math.round(dim) : fallback;
}
