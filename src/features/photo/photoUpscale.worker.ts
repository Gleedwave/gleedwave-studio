/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for client-side 2x / 4x AI Upscaling via ONNX Runtime Web
 * using a compact quantized SPAN `.onnx` model.
 *
 * Design guarantees:
 *  - Lazy-loaded: spawned and initialized ONLY when the user runs AI Upscale.
 *    Zero network requests on initial `/photo` load.
 *  - COOP/COEP-safe: loads same-origin `/ort/ort.webgpu.min.mjs` + `/ort/ort-wasm-simd-threaded.jsep.mjs`
 *    and lazily fetches + caches the ONNX WASM binary and SPAN `.onnx` weights.
 *  - Backend selection: prefers WebGPU (`['webgpu']`) with automatic fallback to WASM (`['wasm']`).
 *  - Persistent caching: stores `.onnx` weights in IndexedDB (`gleedwave-photo-upscale-idb`).
 *  - Tiled inference: 256x256 tiles with 24px overlap and smooth feather blending so high-res
 *    photos stay within GPU/WASM memory limits with zero visible tile seams.
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';

const IDB_NAME = 'gleedwave-photo-upscale-idb';
const IDB_STORE = 'models';
const IDB_CHUNK_BYTES = 16 * 1024 * 1024;
const ORT_WASM_URL =
  'https://templates.gleedwave.ai/photo/models/ort/ort-wasm-simd-threaded.jsep.wasm';

const TILE_SIZE = 256;
const TILE_OVERLAP = 24;

export type UpscaleBackend = 'webgpu' | 'wasm';
export type UpscaleFactor = 2 | 4;
export type UpscaleProgressStage =
  | 'loading-runtime'
  | 'downloading-model'
  | 'initializing'
  | 'upscaling';

export type UpscaleWorkerRequest =
  | {
      type: 'upscale';
      id: number;
      modelUrl: string;
      scale: UpscaleFactor;
      width: number;
      height: number;
      rgba: ArrayBuffer;
    }
  | {
      type: 'cancel';
      id: number;
    };

export interface UpscaleWorkerProgressEvent {
  type: 'progress';
  id: number;
  stage: UpscaleProgressStage;
  percent: number;
  message: string;
  backend?: UpscaleBackend;
}

export interface UpscaleWorkerResultEvent {
  type: 'result';
  id: number;
  width: number;
  height: number;
  scale: UpscaleFactor;
  resultRgba: ArrayBuffer;
  backend: UpscaleBackend;
  cached: boolean;
  elapsedMs: number;
}

export interface UpscaleWorkerErrorEvent {
  type: 'error';
  id: number;
  error: string;
  cancelled?: boolean;
}

export type UpscaleWorkerResponse =
  | UpscaleWorkerProgressEvent
  | UpscaleWorkerResultEvent
  | UpscaleWorkerErrorEvent;

interface IdbChunkManifest {
  chunked: true;
  totalBytes: number;
  chunkCount: number;
}

let ortModule: typeof OrtModule | null = null;
let ortConfigured = false;
let webGpuSupported: boolean | null = null;
let cachedSession: {
  modelUrl: string;
  session: OrtModule.InferenceSession;
  backend: UpscaleBackend;
} | null = null;

const cancelledIds = new Set<number>();

// ============================================================
// IndexedDB Binary Cache (`gleedwave-photo-upscale-idb`)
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

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function idbPut(db: IDBDatabase, key: string, value: unknown): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function readBinaryFromIdb(key: string): Promise<ArrayBuffer | null> {
  const db = await openIdb();
  if (!db) return null;
  const entry = await idbGet<ArrayBuffer | IdbChunkManifest>(db, key);
  if (!entry) return null;
  if (entry instanceof ArrayBuffer) {
    return entry.byteLength > 1024 ? entry : null;
  }
  if (entry && typeof entry === 'object' && entry.chunked) {
    const merged = new Uint8Array(entry.totalBytes);
    let offset = 0;
    for (let i = 0; i < entry.chunkCount; i += 1) {
      const chunk = await idbGet<ArrayBuffer>(db, `${key}::part${i}`);
      if (!(chunk instanceof ArrayBuffer)) return null;
      merged.set(new Uint8Array(chunk), offset);
      offset += chunk.byteLength;
    }
    return merged.buffer;
  }
  return null;
}

async function writeBinaryToIdb(key: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  if (buffer.byteLength <= IDB_CHUNK_BYTES) {
    await idbPut(db, key, buffer.slice(0));
    return;
  }
  const chunkCount = Math.ceil(buffer.byteLength / IDB_CHUNK_BYTES);
  for (let i = 0; i < chunkCount; i += 1) {
    const start = i * IDB_CHUNK_BYTES;
    const end = Math.min(buffer.byteLength, start + IDB_CHUNK_BYTES);
    const ok = await idbPut(db, `${key}::part${i}`, buffer.slice(start, end));
    if (!ok) return;
  }
  const manifest: IdbChunkManifest = {
    chunked: true,
    totalBytes: buffer.byteLength,
    chunkCount,
  };
  await idbPut(db, key, manifest);
}

async function fetchCachedBinary(
  reqId: number,
  url: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ buffer: ArrayBuffer; cached: boolean }> {
  const idbHit = await readBinaryFromIdb(url);
  if (idbHit && idbHit.byteLength > 1024) {
    onProgress?.(idbHit.byteLength, idbHit.byteLength);
    return { buffer: idbHit, cached: true };
  }

  throwIfCancelled(reqId);

  const isCrossOrigin =
    /^https?:\/\//i.test(url) && !url.startsWith(self.location.origin);
  const res = await fetch(
    url,
    isCrossOrigin
      ? { mode: 'cors', credentials: 'omit' }
      : { credentials: 'same-origin' },
  );
  if (!res.ok) {
    throw new Error(`Model fetch failed (HTTP ${res.status}) for ${url}`);
  }

  const total = Number(res.headers.get('Content-Length') || '0');
  let buffer: ArrayBuffer;

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
      throwIfCancelled(reqId);
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(loaded, total || loaded);
      }
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = merged.buffer;
  } else {
    buffer = await res.arrayBuffer();
    onProgress?.(buffer.byteLength, total || buffer.byteLength);
  }

  if (buffer.byteLength < 1024) {
    throw new Error('Downloaded SPAN ONNX model is unexpectedly small or invalid.');
  }

  await writeBinaryToIdb(url, buffer);
  return { buffer, cached: false };
}

// ============================================================
// ONNX Runtime Web Setup (WebGPU primary -> WASM fallback)
// ============================================================

function postProgress(
  id: number,
  stage: UpscaleProgressStage,
  percent: number,
  message: string,
  backend?: UpscaleBackend,
): void {
  if (cancelledIds.has(id)) return;
  const msg: UpscaleWorkerProgressEvent = {
    type: 'progress',
    id,
    stage,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    message,
    backend,
  };
  self.postMessage(msg);
}

function throwIfCancelled(id: number): void {
  if (cancelledIds.has(id)) {
    const err = new Error('AI Upscale request cancelled');
    err.name = 'AbortError';
    throw err;
  }
}

async function loadOrtModule(): Promise<typeof OrtModule> {
  if (ortModule) return ortModule;
  const modUrl = `${self.location.origin}/ort/ort.webgpu.min.mjs`;
  const imported = (await import(/* @vite-ignore */ modUrl)) as typeof OrtModule & {
    default?: typeof OrtModule;
  };
  ortModule = imported.InferenceSession ? imported : (imported.default ?? imported);
  return ortModule;
}

async function detectWebGpu(): Promise<boolean> {
  if (webGpuSupported !== null) return webGpuSupported;
  try {
    const nav = self.navigator as Navigator & {
      gpu?: {
        requestAdapter: (opts?: { powerPreference?: string }) => Promise<unknown | null>;
      };
    };
    if (!nav?.gpu) {
      webGpuSupported = false;
      return false;
    }
    const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
    webGpuSupported = Boolean(adapter);
    return webGpuSupported;
  } catch {
    webGpuSupported = false;
    return false;
  }
}

async function ensureOrtConfigured(reqId: number): Promise<typeof OrtModule> {
  const ort = await loadOrtModule();
  if (ortConfigured) return ort;

  postProgress(reqId, 'loading-runtime', 4, 'Preparing AI Upscale (one-time)...');

  const origin = self.location.origin;
  const hw =
    typeof self.navigator?.hardwareConcurrency === 'number'
      ? self.navigator.hardwareConcurrency
      : 2;

  ort.env.wasm.proxy = false;
  ort.env.wasm.simd = true;
  const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(self.navigator?.userAgent || '');
  const maxThreads = isMobile ? 2 : 4;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(maxThreads, Math.max(1, hw)) : 1;

  const { buffer: wasmBuf } = await fetchCachedBinary(reqId, ORT_WASM_URL, (loaded, total) => {
    const pct = total > 0 ? 4 + (loaded / total) * 8 : 8;
    postProgress(reqId, 'loading-runtime', pct, 'Preparing AI Upscale (one-time)...');
  });

  ort.env.wasm.wasmBinary = wasmBuf;
  ort.env.wasm.wasmPaths = {
    mjs: `${origin}/ort/ort-wasm-simd-threaded.jsep.mjs`,
  };

  ortConfigured = true;
  return ort;
}

async function getOrCreateSession(
  reqId: number,
  modelUrl: string,
): Promise<{
  session: OrtModule.InferenceSession;
  backend: UpscaleBackend;
  cached: boolean;
}> {
  if (cachedSession && cachedSession.modelUrl === modelUrl) {
    return {
      session: cachedSession.session,
      backend: cachedSession.backend,
      cached: true,
    };
  }

  const ort = await ensureOrtConfigured(reqId);
  const preferWebGpu = await detectWebGpu();

  const { buffer, cached } = await fetchCachedBinary(reqId, modelUrl, (loaded, total) => {
    if (total > 0) {
      const pct = Math.min(99, Math.round((loaded / total) * 100));
      postProgress(
        reqId,
        'downloading-model',
        12 + (loaded / total) * 38,
        `Preparing AI Upscale (one-time)... ${pct}%`,
        preferWebGpu ? 'webgpu' : 'wasm',
      );
    } else {
      postProgress(
        reqId,
        'downloading-model',
        30,
        'Preparing AI Upscale (one-time)...',
        preferWebGpu ? 'webgpu' : 'wasm',
      );
    }
  });

  throwIfCancelled(reqId);
  postProgress(
    reqId,
    'initializing',
    52,
    cached ? 'Upscaling image...' : 'Preparing AI Upscale (one-time)...',
    preferWebGpu ? 'webgpu' : 'wasm',
  );

  const bytes = new Uint8Array(buffer);

  if (preferWebGpu) {
    try {
      const session = await ort.InferenceSession.create(bytes, {
        executionProviders: ['webgpu'],
        graphOptimizationLevel: 'all',
      });
      cachedSession = { modelUrl, session, backend: 'webgpu' };
      return { session, backend: 'webgpu', cached };
    } catch {
      // Clean fallback to WASM if WebGPU EP fails for any SPAN operator
    }
  }

  const session = await ort.InferenceSession.create(bytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  cachedSession = { modelUrl, session, backend: 'wasm' };
  return { session, backend: 'wasm', cached };
}

// ============================================================
// Tiled SPAN Inference with Overlap & Feather Blending
// ============================================================

function extractTileNchw(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  x0: number,
  y0: number,
  tileW: number,
  tileH: number,
): Float32Array {
  const plane = tileW * tileH;
  const out = new Float32Array(3 * plane);
  const inv255 = 1 / 255;

  for (let ty = 0; ty < tileH; ty += 1) {
    const sy = Math.max(0, Math.min(srcH - 1, y0 + ty));
    const sRow = sy * srcW;
    const dRow = ty * tileW;
    for (let tx = 0; tx < tileW; tx += 1) {
      const sx = Math.max(0, Math.min(srcW - 1, x0 + tx));
      const si = (sRow + sx) * 4;
      const p = dRow + tx;
      out[p] = rgba[si] * inv255;
      out[plane + p] = rgba[si + 1] * inv255;
      out[2 * plane + p] = rgba[si + 2] * inv255;
    }
  }
  return out;
}

function downsampleRgbaBy2(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const dstW = Math.max(1, Math.round(srcW / 2));
  const dstH = Math.max(1, Math.round(srcH / 2));
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  for (let y = 0; y < dstH; y += 1) {
    const sy0 = Math.min(srcH - 1, y * 2);
    const sy1 = Math.min(srcH - 1, sy0 + 1);
    for (let x = 0; x < dstW; x += 1) {
      const sx0 = Math.min(srcW - 1, x * 2);
      const sx1 = Math.min(srcW - 1, sx0 + 1);
      const i00 = (sy0 * srcW + sx0) * 4;
      const i10 = (sy0 * srcW + sx1) * 4;
      const i01 = (sy1 * srcW + sx0) * 4;
      const i11 = (sy1 * srcW + sx1) * 4;
      const di = (y * dstW + x) * 4;
      out[di] = Math.round((rgba[i00] + rgba[i10] + rgba[i01] + rgba[i11]) * 0.25);
      out[di + 1] = Math.round(
        (rgba[i00 + 1] + rgba[i10 + 1] + rgba[i01 + 1] + rgba[i11 + 1]) * 0.25,
      );
      out[di + 2] = Math.round(
        (rgba[i00 + 2] + rgba[i10 + 2] + rgba[i01 + 2] + rgba[i11 + 2]) * 0.25,
      );
      out[di + 3] = Math.round(
        (rgba[i00 + 3] + rgba[i10 + 3] + rgba[i01 + 3] + rgba[i11 + 3]) * 0.25,
      );
    }
  }
  return { rgba: out, width: dstW, height: dstH };
}

function buildTileCoords(totalLen: number, tileSize: number, overlap: number): number[] {
  if (totalLen <= tileSize) return [0];
  const stride = Math.max(32, tileSize - overlap * 2);
  const coords: number[] = [];
  for (let pos = 0; pos < totalLen; pos += stride) {
    const clamped = Math.min(pos, totalLen - tileSize);
    if (coords.length === 0 || coords[coords.length - 1] !== clamped) {
      coords.push(Math.max(0, clamped));
    }
    if (clamped + tileSize >= totalLen) break;
  }
  return coords;
}

async function runSingleTiledPass(
  reqId: number,
  ort: typeof OrtModule,
  session: OrtModule.InferenceSession,
  backend: UpscaleBackend,
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  progressStart: number,
  progressSpan: number,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; modelScale: number }> {
  const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(self.navigator?.userAgent || '');
  const effectiveTileSize = isMobile ? 192 : TILE_SIZE;
  const tileW = Math.min(effectiveTileSize, srcW);
  const tileH = Math.min(effectiveTileSize, srcH);
  const xs = buildTileCoords(srcW, tileW, TILE_OVERLAP);
  const ys = buildTileCoords(srcH, tileH, TILE_OVERLAP);
  const totalTiles = xs.length * ys.length;

  const inputName = session.inputNames[0] ?? 'input';
  let modelScale = 0;
  let dstW = 0;
  let dstH = 0;
  let accR: Float32Array | null = null;
  let accG: Float32Array | null = null;
  let accB: Float32Array | null = null;
  let accW: Float32Array | null = null;

  let doneTiles = 0;

  for (let yi = 0; yi < ys.length; yi += 1) {
    const y0 = ys[yi];
    const isTopEdge = yi === 0;
    const isBotEdge = yi === ys.length - 1;

    for (let xi = 0; xi < xs.length; xi += 1) {
      throwIfCancelled(reqId);
      const x0 = xs[xi];
      const isLeftEdge = xi === 0;
      const isRightEdge = xi === xs.length - 1;

      const tileInput = extractTileNchw(rgba, srcW, srcH, x0, y0, tileW, tileH);
      const inputTensor = new ort.Tensor('float32', tileInput, [1, 3, tileH, tileW]);
      let outputs: OrtModule.InferenceSession.OnnxValueMapType | null = null;
      try {
        outputs = await session.run({ [inputName]: inputTensor });
        const outName = session.outputNames[0] ?? Object.keys(outputs)[0];
        const outTensor = outputs[outName];
        if (!outTensor) {
          throw new Error('SPAN ONNX model returned empty output tensor.');
        }

        const outDims = outTensor.dims;
        const outTileH = Number(outDims[outDims.length - 2] || tileH * 2);
        const outTileW = Number(outDims[outDims.length - 1] || tileW * 2);

        if (modelScale === 0) {
          modelScale = Math.max(1, Math.round(outTileW / tileW));
          dstW = srcW * modelScale;
          dstH = srcH * modelScale;
          const totalOut = dstW * dstH;
          accR = new Float32Array(totalOut);
          accG = new Float32Array(totalOut);
          accB = new Float32Array(totalOut);
          accW = new Float32Array(totalOut);
        }

        const outData = outTensor.data as Float32Array;
        const outPlane = outTileW * outTileH;
        // Auto-detect [0..1] vs [0..255] output range
        let maxSample = 0;
        const step = Math.max(1, Math.floor(outData.length / 512));
        for (let k = 0; k < outData.length; k += step) {
          if (outData[k] > maxSample) maxSample = outData[k];
        }
        const valScale = maxSample <= 2.5 ? 255 : 1;

        const feather = Math.max(2, TILE_OVERLAP * modelScale);
        const dstX0 = x0 * modelScale;
        const dstY0 = y0 * modelScale;

        for (let ty = 0; ty < outTileH; ty += 1) {
          const dy = dstY0 + ty;
          if (dy >= dstH) break;

          let wy = 1;
          if (!isTopEdge && ty < feather) {
            wy = Math.min(wy, (ty + 1) / (feather + 1));
          }
          if (!isBotEdge && outTileH - 1 - ty < feather) {
            wy = Math.min(wy, (outTileH - ty) / (feather + 1));
          }

          const dstRow = dy * dstW;
          const tRow = ty * outTileW;

          for (let tx = 0; tx < outTileW; tx += 1) {
            const dx = dstX0 + tx;
            if (dx >= dstW) break;

            let wx = 1;
            if (!isLeftEdge && tx < feather) {
              wx = Math.min(wx, (tx + 1) / (feather + 1));
            }
            if (!isRightEdge && outTileW - 1 - tx < feather) {
              wx = Math.min(wx, (outTileW - tx) / (feather + 1));
            }

            const wgt = wx * wy;
            const p = tRow + tx;
            const dp = dstRow + dx;
            accR![dp] += Math.max(0, Math.min(255, outData[p] * valScale)) * wgt;
            accG![dp] += Math.max(0, Math.min(255, outData[outPlane + p] * valScale)) * wgt;
            accB![dp] += Math.max(0, Math.min(255, outData[2 * outPlane + p] * valScale)) * wgt;
            accW![dp] += wgt;
          }
        }
      } finally {
        try {
          inputTensor.dispose();
        } catch {
          // Ignore
        }
        if (outputs) {
          for (const tensor of Object.values(outputs)) {
            try {
              tensor?.dispose();
            } catch {
              // Ignore
            }
          }
        }
      }

      doneTiles += 1;
      const pct = progressStart + (doneTiles / Math.max(1, totalTiles)) * progressSpan;
      postProgress(
        reqId,
        'upscaling',
        pct,
        `Upscaling image... ${Math.round((doneTiles / totalTiles) * 100)}%`,
        backend,
      );
    }
  }

  const outRgba = new Uint8ClampedArray(dstW * dstH * 4);
  for (let y = 0; y < dstH; y += 1) {
    const sy = Math.min(srcH - 1, Math.floor(y / modelScale));
    const sRow = sy * srcW;
    const dRow = y * dstW;
    for (let x = 0; x < dstW; x += 1) {
      const dp = dRow + x;
      const invW = accW![dp] > 1e-5 ? 1 / accW![dp] : 1;
      const di = dp * 4;
      const sx = Math.min(srcW - 1, Math.floor(x / modelScale));
      outRgba[di] = Math.max(0, Math.min(255, Math.round(accR![dp] * invW)));
      outRgba[di + 1] = Math.max(0, Math.min(255, Math.round(accG![dp] * invW)));
      outRgba[di + 2] = Math.max(0, Math.min(255, Math.round(accB![dp] * invW)));
      outRgba[di + 3] = rgba[(sRow + sx) * 4 + 3];
    }
  }

  return { rgba: outRgba, width: dstW, height: dstH, modelScale };
}

async function handleUpscale(
  req: Extract<UpscaleWorkerRequest, { type: 'upscale' }>,
): Promise<void> {
  const t0 = performance.now();
  let { session, backend, cached } = await getOrCreateSession(req.id, req.modelUrl);
  const ort = await loadOrtModule();
  throwIfCancelled(req.id);

  postProgress(req.id, 'upscaling', 55, 'Upscaling image...', backend);

  const srcRgba = new Uint8ClampedArray(req.rgba);
  let pass1: { rgba: Uint8ClampedArray; width: number; height: number; modelScale: number };

  const runPasses = async (
    activeSession: OrtModule.InferenceSession,
    activeBackend: UpscaleBackend,
  ) => {
    let result = await runSingleTiledPass(
      req.id,
      ort,
      activeSession,
      activeBackend,
      srcRgba,
      req.width,
      req.height,
      55,
      req.scale === 4 ? 22 : 43,
    );

    if (req.scale === 4 && result.modelScale === 2) {
      result = await runSingleTiledPass(
        req.id,
        ort,
        activeSession,
        activeBackend,
        result.rgba,
        result.width,
        result.height,
        77,
        21,
      );
    } else if (req.scale === 2 && result.modelScale === 4) {
      const down = downsampleRgbaBy2(result.rgba, result.width, result.height);
      result = { ...down, modelScale: 2 };
    }
    return result;
  };

  try {
    pass1 = await runPasses(session, backend);
  } catch (err) {
    if (backend === 'webgpu' && !(err instanceof Error && err.name === 'AbortError')) {
      // Release WebGPU session on runtime OOM / GPU failure and retry cleanly on WASM
      try {
        await session.release();
      } catch {
        // Ignore release errors
      }
      cachedSession = null;
      webGpuSupported = false;
      const { buffer } = await fetchCachedBinary(req.id, req.modelUrl);
      session = await ort.InferenceSession.create(new Uint8Array(buffer), {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      backend = 'wasm';
      cachedSession = { modelUrl: req.modelUrl, session, backend: 'wasm' };
      postProgress(req.id, 'upscaling', 56, 'Upscaling image...', 'wasm');
      pass1 = await runPasses(session, 'wasm');
    } else {
      throw err;
    }
  }

  console.info(`[Photo Upscale] backend=span:${backend}`, {
    scale: req.scale,
    input: `${req.width}x${req.height}`,
    output: `${pass1.width}x${pass1.height}`,
    cached,
    elapsedMs: Math.round(performance.now() - t0),
  });

  const result: UpscaleWorkerResultEvent = {
    type: 'result',
    id: req.id,
    width: pass1.width,
    height: pass1.height,
    scale: req.scale,
    resultRgba: pass1.rgba.buffer as ArrayBuffer,
    backend,
    cached,
    elapsedMs: Math.round(performance.now() - t0),
  };

  self.postMessage(result, [pass1.rgba.buffer as ArrayBuffer]);
}

let workQueue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<UpscaleWorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req.type !== 'string') return;

  if (req.type === 'cancel') {
    cancelledIds.add(req.id);
    return;
  }

  workQueue = workQueue.then(async () => {
    if (cancelledIds.has(req.id)) {
      cancelledIds.delete(req.id);
      const errMsg: UpscaleWorkerErrorEvent = {
        type: 'error',
        id: req.id,
        error: 'AI Upscale request cancelled',
        cancelled: true,
      };
      self.postMessage(errMsg);
      return;
    }

    try {
      if (req.type === 'upscale') {
        await handleUpscale(req);
      }
    } catch (err) {
      const isCancelled =
        cancelledIds.has(req.id) || (err instanceof Error && err.name === 'AbortError');
      const errMsg: UpscaleWorkerErrorEvent = {
        type: 'error',
        id: req.id,
        error: err instanceof Error ? err.message : String(err),
        cancelled: isCancelled,
      };
      self.postMessage(errMsg);
    } finally {
      cancelledIds.delete(req.id);
    }
  });
};
