/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for Topaz-style tiled AI Denoise.
 *
 * - Attempts to lazy-load a quantized ONNX denoiser (e.g., NAFNet / SCUNet)
 *   from `https://templates.gleedwave.ai/models/denoise_fp16.onnx` cached in IndexedDB.
 * - Runs 256x256 overlapping tiles (32px overlap) with smooth feather blending to stay
 *   within mobile/iOS Safari memory limits (max 2 WASM threads).
 * - Graceful fallback: if the ONNX model is not on R2 yet, runs a fast edge-preserving
 *   YCbCr chrominance + luminance bilateral/NLM-lite denoiser on the worker thread with
 *   row-strip progress & live Cancel support.
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';

const IDB_NAME = 'gleedwave-photo-denoise-idb';
const IDB_STORE = 'models';
const IDB_CHUNK_BYTES = 16 * 1024 * 1024;
const ORT_WASM_URL =
  'https://templates.gleedwave.ai/photo/models/ort/ort-wasm-simd-threaded.jsep.wasm';

const TILE_SIZE = 256;
const TILE_OVERLAP = 32;

export type DenoiseBackend = 'webgpu' | 'wasm' | 'fallback';

export type DenoiseWorkerRequest =
  | {
      type: 'denoise';
      id: number;
      modelUrl: string;
      width: number;
      height: number;
      rgba: ArrayBuffer;
      strength: number; // 0..100
      preserveDetail: number; // 0..100
      colorNoise: number; // 0..100
    }
  | { type: 'cancel'; id: number }
  | { type: 'dispose' };

export interface DenoiseProgressEvent {
  type: 'progress';
  id: number;
  percent: number;
  message: string;
  backend?: DenoiseBackend;
}

export interface DenoiseResultEvent {
  type: 'result';
  id: number;
  width: number;
  height: number;
  resultRgba: ArrayBuffer;
  backend: DenoiseBackend;
  usedFallback: boolean;
  elapsedMs: number;
}

export interface DenoiseErrorEvent {
  type: 'error';
  id: number;
  error: string;
  cancelled?: boolean;
}

export type DenoiseWorkerResponse =
  | DenoiseProgressEvent
  | DenoiseResultEvent
  | DenoiseErrorEvent;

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
  backend: 'webgpu' | 'wasm';
} | null = null;
const unavailableModelUrls = new Set<string>();
const cancelledIds = new Set<number>();

function isMobileOrSafariWorker(): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua));
}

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
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (!val) return null;
    if (val instanceof ArrayBuffer) return new Uint8Array(val);
    if (val instanceof Uint8Array) return val;
    if (typeof val === 'object' && val !== null && (val as IdbChunkManifest).chunked) {
      const manifest = val as IdbChunkManifest;
      const out = new Uint8Array(manifest.totalBytes);
      let offset = 0;
      for (let i = 0; i < manifest.chunkCount; i++) {
        const chunk = await new Promise<ArrayBuffer | Uint8Array | null>((resolve) => {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(`${key}::chunk:${i}`);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => resolve(null);
        });
        if (!chunk) return null;
        const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        out.set(u8, offset);
        offset += u8.byteLength;
      }
      return out;
    }
    return null;
  } catch {
    return null;
  } finally {
    db.close();
  }
}

async function idbPutBytes(key: string, bytes: Uint8Array): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  try {
    if (bytes.byteLength <= IDB_CHUNK_BYTES) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(bytes, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      return;
    }
    const chunkCount = Math.ceil(bytes.byteLength / IDB_CHUNK_BYTES);
    for (let i = 0; i < chunkCount; i++) {
      const slice = bytes.slice(i * IDB_CHUNK_BYTES, Math.min(bytes.byteLength, (i + 1) * IDB_CHUNK_BYTES));
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(slice, `${key}::chunk:${i}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
    const manifest: IdbChunkManifest = { chunked: true, totalBytes: bytes.byteLength, chunkCount };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(manifest, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  } finally {
    db.close();
  }
}

async function ensureOrt(): Promise<typeof OrtModule> {
  if (ortModule && ortConfigured) return ortModule;
  const mod = (await import(
    /* @vite-ignore */ `${self.location.origin}/ort/ort.webgpu.min.mjs`
  )) as typeof OrtModule;
  ortModule = mod;

  let wasmBinary: Uint8Array | null = await idbGetBytes('ort-wasm-jsep');
  if (!wasmBinary) {
    const resp = await fetch(ORT_WASM_URL, { mode: 'cors' });
    if (resp.ok) {
      wasmBinary = new Uint8Array(await resp.arrayBuffer());
      void idbPutBytes('ort-wasm-jsep', wasmBinary);
    }
  }
  const canThreads = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
  const maxThreads = isMobileOrSafariWorker() ? 2 : Math.min(4, navigator.hardwareConcurrency || 4);
  mod.env.wasm.numThreads = canThreads ? maxThreads : 1;
  mod.env.wasm.simd = true;
  mod.env.wasm.wasmPaths = {
    mjs: `${self.location.origin}/ort/ort-wasm-simd-threaded.jsep.mjs`,
    wasm: wasmBinary ? URL.createObjectURL(new Blob([wasmBinary as BlobPart], { type: 'application/wasm' })) : ORT_WASM_URL,
  };
  ortConfigured = true;
  return mod;
}

async function detectWebGpu(): Promise<boolean> {
  if (webGpuSupported !== null) return webGpuSupported;
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } }).gpu;
    if (!gpu) {
      webGpuSupported = false;
      return false;
    }
    const adapter = await gpu.requestAdapter();
    webGpuSupported = Boolean(adapter);
    return webGpuSupported;
  } catch {
    webGpuSupported = false;
    return false;
  }
}

async function tryGetOnnxSession(
  modelUrl: string,
  id: number,
): Promise<{ session: OrtModule.InferenceSession; backend: 'webgpu' | 'wasm' } | null> {
  if (!modelUrl || unavailableModelUrls.has(modelUrl)) return null;
  if (cachedSession && cachedSession.modelUrl === modelUrl) {
    return { session: cachedSession.session, backend: cachedSession.backend };
  }

  let bytes = await idbGetBytes(`model::${modelUrl}`);
  if (!bytes) {
    self.postMessage({
      type: 'progress',
      id,
      percent: 5,
      message: 'Preparing AI Denoise (one-time)...',
    } satisfies DenoiseProgressEvent);

    try {
      const resp = await fetch(modelUrl, { mode: 'cors' });
      if (!resp.ok) {
        unavailableModelUrls.add(modelUrl);
        return null;
      }
      const total = Number(resp.headers.get('content-length') || 0);
      if (resp.body && total > 0) {
        const reader = resp.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        let lastPct = -1;
        while (true) {
          if (cancelledIds.has(id)) {
            await reader.cancel().catch(() => {});
            return null;
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            const pct = Math.min(99, Math.round((received / total) * 100));
            if (pct !== lastPct && (pct % 5 === 0 || pct >= 95)) {
              lastPct = pct;
              self.postMessage({
                type: 'progress',
                id,
                percent: Math.round(pct * 0.4),
                message: `Downloading AI Denoise (${pct}%)...`,
              } satisfies DenoiseProgressEvent);
            }
          }
        }
        bytes = new Uint8Array(received);
        let offset = 0;
        for (const c of chunks) {
          bytes.set(c, offset);
          offset += c.byteLength;
        }
      } else {
        const buf = await resp.arrayBuffer();
        if (buf.byteLength < 1024) {
          unavailableModelUrls.add(modelUrl);
          return null;
        }
        bytes = new Uint8Array(buf);
      }
      if (bytes.byteLength < 1024) {
        unavailableModelUrls.add(modelUrl);
        return null;
      }
      void idbPutBytes(`model::${modelUrl}`, bytes);
    } catch {
      unavailableModelUrls.add(modelUrl);
      return null;
    }
  }

  try {
    const ort = await ensureOrt();
    const hasGpu = await detectWebGpu();
    const order: Array<'webgpu' | 'wasm'> = hasGpu ? ['webgpu', 'wasm'] : ['wasm'];
    for (const ep of order) {
      try {
        const session = await ort.InferenceSession.create(bytes, {
          executionProviders: [ep],
          graphOptimizationLevel: 'all',
        });
        cachedSession = { modelUrl, session, backend: ep };
        return { session, backend: ep };
      } catch {
        // try next EP
      }
    }
  } catch {
    // fall through
  }
  unavailableModelUrls.add(modelUrl);
  return null;
}

function buildTileOrigins(total: number, tileSize: number, overlap: number): number[] {
  if (total <= tileSize) return [0];
  const step = Math.max(16, tileSize - overlap);
  const origins: number[] = [];
  for (let pos = 0; pos < total; pos += step) {
    if (pos + tileSize >= total) {
      origins.push(Math.max(0, total - tileSize));
      break;
    }
    origins.push(pos);
  }
  return origins;
}

async function runTiledOnnxDenoise(
  id: number,
  ort: typeof OrtModule,
  session: OrtModule.InferenceSession,
  backend: 'webgpu' | 'wasm',
  src: Uint8ClampedArray,
  w: number,
  h: number,
  strengthPct: number,
  preserveDetailPct: number,
): Promise<Uint8ClampedArray | null> {
  const xs = buildTileOrigins(w, TILE_SIZE, TILE_OVERLAP);
  const ys = buildTileOrigins(h, TILE_SIZE, TILE_OVERLAP);
  const totalTiles = xs.length * ys.length;

  const accumR = new Float32Array(w * h);
  const accumG = new Float32Array(w * h);
  const accumB = new Float32Array(w * h);
  const accumW = new Float32Array(w * h);

  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const planeSize = TILE_SIZE * TILE_SIZE;
  const tileInput = new Float32Array(3 * planeSize);
  let tileIdx = 0;

  for (const ty of ys) {
    for (const tx of xs) {
      if (cancelledIds.has(id)) return null;
      const tw = Math.min(TILE_SIZE, w - tx);
      const th = Math.min(TILE_SIZE, h - ty);

      for (let py = 0; py < TILE_SIZE; py++) {
        const sy = ty + Math.min(th - 1, py);
        for (let px = 0; px < TILE_SIZE; px++) {
          const sx = tx + Math.min(tw - 1, px);
          const si = (sy * w + sx) * 4;
          const ti = py * TILE_SIZE + px;
          tileInput[ti] = src[si] / 255;
          tileInput[planeSize + ti] = src[si + 1] / 255;
          tileInput[planeSize * 2 + ti] = src[si + 2] / 255;
        }
      }

      const tensor = new ort.Tensor('float32', tileInput, [1, 3, TILE_SIZE, TILE_SIZE]);
      try {
        const outputs = await session.run({ [inputName]: tensor });
        const outTensor = outputs[outputName];
        const outData = outTensor.data as Float32Array;

        for (let py = 0; py < th; py++) {
          const wy =
            ty > 0 && py < TILE_OVERLAP
              ? (py + 1) / (TILE_OVERLAP + 1)
              : ty + th < h && py >= th - TILE_OVERLAP
                ? (th - py) / (TILE_OVERLAP + 1)
                : 1;
          for (let px = 0; px < tw; px++) {
            const wx =
              tx > 0 && px < TILE_OVERLAP
                ? (px + 1) / (TILE_OVERLAP + 1)
                : tx + tw < w && px >= tw - TILE_OVERLAP
                  ? (tw - px) / (TILE_OVERLAP + 1)
                  : 1;
            const weight = Math.max(0.01, wx * wy);
            const ti = py * TILE_SIZE + px;
            const di = (ty + py) * w + (tx + px);
            accumR[di] += Math.max(0, Math.min(1, outData[ti])) * 255 * weight;
            accumG[di] += Math.max(0, Math.min(1, outData[planeSize + ti])) * 255 * weight;
            accumB[di] += Math.max(0, Math.min(1, outData[planeSize * 2 + ti])) * 255 * weight;
            accumW[di] += weight;
          }
        }
        outTensor.dispose?.();
      } finally {
        tensor.dispose?.();
      }

      tileIdx++;
      self.postMessage({
        type: 'progress',
        id,
        percent: Math.round((tileIdx / totalTiles) * 95),
        message: `Denoising tile ${tileIdx}/${totalTiles}...`,
        backend,
      } satisfies DenoiseProgressEvent);
    }
  }

  const mix = Math.max(0, Math.min(1, strengthPct / 100)) * (1 - (preserveDetailPct / 100) * 0.35);
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < w * h; i++) {
    const inv = 1 / Math.max(1e-5, accumW[i]);
    const oi = i * 4;
    out[oi] = Math.round(src[oi] + (accumR[i] * inv - src[oi]) * mix);
    out[oi + 1] = Math.round(src[oi + 1] + (accumG[i] * inv - src[oi + 1]) * mix);
    out[oi + 2] = Math.round(src[oi + 2] + (accumB[i] * inv - src[oi + 2]) * mix);
    out[oi + 3] = src[oi + 3];
  }
  return out;
}

/**
 * Fast edge-preserving YCbCr chrominance + luminance bilateral/NLM-lite denoiser fallback.
 * Yields periodically so Cancel interrupts mid-run without locking up.
 */
async function runEdgePreservingFallbackDenoise(
  id: number,
  src: Uint8ClampedArray,
  w: number,
  h: number,
  strengthPct: number,
  preserveDetailPct: number,
  colorNoisePct: number,
): Promise<Uint8ClampedArray | null> {
  const n = w * h;
  const Y = new Float32Array(n);
  const Cb = new Float32Array(n);
  const Cr = new Float32Array(n);

  // Convert RGB -> YCbCr
  for (let i = 0; i < n; i++) {
    const oi = i * 4;
    const r = src[oi];
    const g = src[oi + 1];
    const b = src[oi + 2];
    Y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    Cb[i] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    Cr[i] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  const strength = Math.max(0, Math.min(1, strengthPct / 100));
  const detailKeep = Math.max(0, Math.min(1, preserveDetailPct / 100));
  const chromaStr = Math.max(0, Math.min(1, colorNoisePct / 100));

  // Sigma calibrated to smooth high-ISO grain while preserving sharp structure
  const sigmaLuma = 12 + strength * 58 * (1 - detailKeep * 0.55);
  const inv2SigmaL2 = 1 / (2 * Math.max(16, sigmaLuma * sigmaLuma));
  const sigmaChroma = 20 + chromaStr * 72;
  const inv2SigmaC2 = 1 / (2 * Math.max(25, sigmaChroma * sigmaChroma));

  const lumaRadius = strength > 0.7 ? 3 : strength > 0.35 ? 2 : 1;
  const chromaRadius = chromaStr > 0.65 ? 3 : chromaStr > 0.25 ? 2 : 1;

  const out = new Uint8ClampedArray(src.length);
  const stripRows = 64;

  for (let y0 = 0; y0 < h; y0 += stripRows) {
    if (cancelledIds.has(id)) return null;
    const yEnd = Math.min(h, y0 + stripRows);

    for (let y = y0; y < yEnd; y++) {
      for (let x = 0; x < w; x++) {
        const ci = y * w + x;
        const y0v = Y[ci];
        const cb0 = Cb[ci];
        const cr0 = Cr[ci];

        // Edge-preserving luminance bilateral pass
        let yOut = y0v;
        if (strength > 0.01) {
          let ySum = 0;
          let wSum = 0;
          for (let dy = -lumaRadius; dy <= lumaRadius; dy++) {
            const ny = y + dy < 0 ? 0 : y + dy >= h ? h - 1 : y + dy;
            for (let dx = -lumaRadius; dx <= lumaRadius; dx++) {
              const nx = x + dx < 0 ? 0 : x + dx >= w ? w - 1 : x + dx;
              const ni = ny * w + nx;
              const dyv = Y[ni] - y0v;
              const spatial = dx * dx + dy * dy <= 2 ? 1.0 : 0.48;
              const wt = spatial * Math.exp(-(dyv * dyv) * inv2SigmaL2);
              ySum += Y[ni] * wt;
              wSum += wt;
            }
          }
          const yFiltered = ySum / Math.max(1e-5, wSum);
          // Blend based on strength + preserveDetail micro-edge recovery
          const lumaMix = strength * (0.92 - detailKeep * 0.28);
          yOut = y0v + (yFiltered - y0v) * lumaMix;
        }

        // Edge-preserving chrominance bilateral pass (eliminates color speckles)
        let cbOut = cb0;
        let crOut = cr0;
        if (chromaStr > 0.01) {
          let cbSum = 0;
          let crSum = 0;
          let cwSum = 0;
          for (let dy = -chromaRadius; dy <= chromaRadius; dy++) {
            const ny = y + dy < 0 ? 0 : y + dy >= h ? h - 1 : y + dy;
            for (let dx = -chromaRadius; dx <= chromaRadius; dx++) {
              const nx = x + dx < 0 ? 0 : x + dx >= w ? w - 1 : x + dx;
              const ni = ny * w + nx;
              // Guide chroma smoothing by luminance edge so colors never bleed across edges
              const dL = Y[ni] - y0v;
              const dCb = Cb[ni] - cb0;
              const dCr = Cr[ni] - cr0;
              const wt = Math.exp(-(dL * dL * 0.65 + dCb * dCb + dCr * dCr) * inv2SigmaC2);
              cbSum += Cb[ni] * wt;
              crSum += Cr[ni] * wt;
              cwSum += wt;
            }
          }
          const invC = 1 / Math.max(1e-5, cwSum);
          cbOut = cb0 + (cbSum * invC - cb0) * chromaStr;
          crOut = cr0 + (crSum * invC - cr0) * chromaStr;
        }

        // Convert YCbCr -> RGB
        const r = yOut + 1.402 * crOut;
        const g = yOut - 0.344136 * cbOut - 0.714136 * crOut;
        const b = yOut + 1.772 * cbOut;

        const oi = ci * 4;
        out[oi] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
        out[oi + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
        out[oi + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
        out[oi + 3] = src[oi + 3];
      }
    }

    self.postMessage({
      type: 'progress',
      id,
      percent: Math.round((yEnd / h) * 95),
      message: `Denoising ${Math.round((yEnd / h) * 100)}%...`,
      backend: 'fallback',
    } satisfies DenoiseProgressEvent);

    // Yield a macrotask tick so incoming `cancel` messages are processed immediately
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  return out;
}

self.onmessage = async (event: MessageEvent<DenoiseWorkerRequest>) => {
  const req = event.data;
  if (req.type === 'cancel') {
    cancelledIds.add(req.id);
    return;
  }
  if (req.type === 'dispose') {
    try {
      await cachedSession?.session.release();
    } catch {
      // ignore
    }
    cachedSession = null;
    return;
  }

  const { id, modelUrl, width, height, rgba, strength, preserveDetail, colorNoise } = req;
  const t0 = performance.now();
  try {
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      self.postMessage({ type: 'error', id, error: 'Cancelled', cancelled: true } satisfies DenoiseErrorEvent);
      return;
    }

    const src = new Uint8ClampedArray(rgba);
    const onnx = await tryGetOnnxSession(modelUrl, id);

    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      self.postMessage({ type: 'error', id, error: 'Cancelled', cancelled: true } satisfies DenoiseErrorEvent);
      return;
    }

    if (onnx && ortModule) {
      const tiled = await runTiledOnnxDenoise(
        id,
        ortModule,
        onnx.session,
        onnx.backend,
        src,
        width,
        height,
        strength,
        preserveDetail,
      );
      if (!tiled) {
        cancelledIds.delete(id);
        self.postMessage({ type: 'error', id, error: 'Cancelled', cancelled: true } satisfies DenoiseErrorEvent);
        return;
      }
      const tiledBuf = tiled.buffer as ArrayBuffer;
      self.postMessage(
        {
          type: 'result',
          id,
          width,
          height,
          resultRgba: tiledBuf,
          backend: onnx.backend,
          usedFallback: false,
          elapsedMs: Math.round(performance.now() - t0),
        } satisfies DenoiseResultEvent,
        [tiledBuf],
      );
      return;
    }

    const fallbackOut = await runEdgePreservingFallbackDenoise(
      id,
      src,
      width,
      height,
      strength,
      preserveDetail,
      colorNoise,
    );
    if (!fallbackOut) {
      cancelledIds.delete(id);
      self.postMessage({ type: 'error', id, error: 'Cancelled', cancelled: true } satisfies DenoiseErrorEvent);
      return;
    }

    const fallbackBuf = fallbackOut.buffer as ArrayBuffer;
    self.postMessage(
      {
        type: 'result',
        id,
        width,
        height,
        resultRgba: fallbackBuf,
        backend: 'fallback',
        usedFallback: true,
        elapsedMs: Math.round(performance.now() - t0),
      } satisfies DenoiseResultEvent,
      [fallbackBuf],
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      id,
      error: err instanceof Error ? err.message : 'AI Denoise worker failed.',
    } satisfies DenoiseErrorEvent);
  }
};
