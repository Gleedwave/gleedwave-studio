/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for client-side LaMa (`lama_fp32.onnx`) object removal.
 *
 * Design guarantees:
 *  - Lazy-loaded: spawned and initialized ONLY when the user triggers Remove.
 *    Zero network requests on initial `/photo` load.
 *  - COOP/COEP-safe: loads same-origin `/ort/ort.webgpu.min.mjs` + `/ort/ort-wasm-simd-threaded.jsep.mjs`
 *    and lazily fetches + caches the ONNX WASM binary and `lama_fp32.onnx` weights.
 *  - Backend selection: prefers WebGPU (`['webgpu']`) with automatic fallback to WASM (`['wasm']`).
 *  - Persistent caching: stores `lama_fp32.onnx` in IndexedDB (`gleedwave-photo-lama-idb`).
 *  - Exact pixel fidelity: pads/crops around the mask for 512x512 LaMa inference and
 *    composites ONLY masked pixels back so every unmasked pixel has 0 diff.
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';

const IDB_NAME = 'gleedwave-photo-lama-idb';
const IDB_STORE = 'models';
const ORT_WASM_URL =
  'https://templates.gleedwave.ai/photo/models/ort/ort-wasm-simd-threaded.jsep.wasm';
const LAMA_SIZE = 512;

export type LamaBackend = 'webgpu' | 'wasm';

export type LamaProgressStage =
  | 'loading-runtime'
  | 'downloading-model'
  | 'initializing'
  | 'inpainting';

export type LamaWorkerRequest =
  | {
      type: 'inpaint';
      id: number;
      modelUrl: string;
      width: number;
      height: number;
      sourceRgba: ArrayBuffer;
      maskRgba: ArrayBuffer;
    }
  | {
      type: 'cancel';
      id: number;
    };

export interface LamaWorkerProgressEvent {
  type: 'progress';
  id: number;
  stage: LamaProgressStage;
  percent: number;
  message: string;
  backend?: LamaBackend;
}

export interface LamaWorkerResultEvent {
  type: 'result';
  id: number;
  width: number;
  height: number;
  resultRgba: ArrayBuffer;
  backend: LamaBackend;
  cached: boolean;
  elapsedMs: number;
}

export interface LamaWorkerErrorEvent {
  type: 'error';
  id: number;
  error: string;
  cancelled?: boolean;
}

export type LamaWorkerResponse =
  | LamaWorkerProgressEvent
  | LamaWorkerResultEvent
  | LamaWorkerErrorEvent;

let ortModule: typeof OrtModule | null = null;
let ortConfigured = false;
let webGpuSupported: boolean | null = null;
let cachedSession: {
  modelUrl: string;
  session: OrtModule.InferenceSession;
  backend: LamaBackend;
} | null = null;

const cancelledIds = new Set<number>();

// ============================================================
// IndexedDB Binary Cache (`gleedwave-photo-lama-idb`)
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

const IDB_CHUNK_BYTES = 16 * 1024 * 1024; // Keep every IndexedDB record well below Chromium's 128 MB IPC limit

interface IdbChunkManifest {
  chunked: true;
  totalBytes: number;
  chunkCount: number;
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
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
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function readFromIdb(key: string): Promise<ArrayBuffer | null> {
  const db = await openIdb();
  if (!db) return null;
  const entry = await idbGet<ArrayBuffer | IdbChunkManifest>(db, key);
  if (!entry) return null;
  if (entry instanceof ArrayBuffer && entry.byteLength > 1024) {
    return entry;
  }
  if (
    typeof entry === 'object' &&
    'chunked' in entry &&
    entry.chunked === true &&
    entry.totalBytes > 1024 &&
    entry.chunkCount > 0
  ) {
    const merged = new Uint8Array(entry.totalBytes);
    let offset = 0;
    for (let i = 0; i < entry.chunkCount; i += 1) {
      const part = await idbGet<ArrayBuffer>(db, `${key}#part:${i}`);
      if (!(part instanceof ArrayBuffer)) return null;
      merged.set(new Uint8Array(part), offset);
      offset += part.byteLength;
    }
    return offset === entry.totalBytes ? merged.buffer : null;
  }
  return null;
}

async function writeToIdb(key: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  if (buffer.byteLength <= IDB_CHUNK_BYTES) {
    await idbPut(db, key, buffer);
    return;
  }
  const totalBytes = buffer.byteLength;
  const chunkCount = Math.ceil(totalBytes / IDB_CHUNK_BYTES);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < chunkCount; i += 1) {
    const start = i * IDB_CHUNK_BYTES;
    const end = Math.min(totalBytes, start + IDB_CHUNK_BYTES);
    const slice = view.slice(start, end).buffer;
    const ok = await idbPut(db, `${key}#part:${i}`, slice);
    if (!ok) return;
  }
  const manifest: IdbChunkManifest = { chunked: true, totalBytes, chunkCount };
  await idbPut(db, key, manifest);
}

async function fetchCachedBinary(
  url: string,
  reqId: number,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ buffer: ArrayBuffer; cached: boolean }> {
  const idbHit = await readFromIdb(url);
  if (idbHit) {
    onProgress?.(idbHit.byteLength, idbHit.byteLength);
    return { buffer: idbHit, cached: true };
  }

  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!res.ok) {
    throw new Error(`LaMa model fetch failed (${res.status}) for ${url}`);
  }

  const total = Number(res.headers.get('Content-Length') || '0');
  let buffer: ArrayBuffer;

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    if (total > 0) {
      const target = new Uint8Array(total);
      let offset = 0;
      while (true) {
        throwIfCancelled(reqId);
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          if (offset + value.byteLength <= total) {
            target.set(value, offset);
          }
          offset += value.byteLength;
          onProgress?.(offset, total);
        }
      }
      buffer = offset === total ? target.buffer : target.slice(0, offset).buffer;
    } else {
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      while (true) {
        throwIfCancelled(reqId);
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          onProgress?.(loaded, loaded);
        }
      }
      const merged = new Uint8Array(loaded);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      buffer = merged.buffer;
    }
  } else {
    buffer = await res.arrayBuffer();
    onProgress?.(buffer.byteLength, total || buffer.byteLength);
  }

  // Persist to IndexedDB asynchronously in 16 MB chunks so session creation starts immediately
  void writeToIdb(url, buffer);
  return { buffer, cached: false };
}

// ============================================================
// Runtime & Session Management
// ============================================================

function postProgress(
  id: number,
  stage: LamaProgressStage,
  percent: number,
  message: string,
  backend?: LamaBackend,
): void {
  if (cancelledIds.has(id)) return;
  const msg: LamaWorkerProgressEvent = {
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
    const err = new Error('Object removal request cancelled');
    err.name = 'AbortError';
    throw err;
  }
}

async function detectWebGpu(): Promise<boolean> {
  if (webGpuSupported !== null) return webGpuSupported;
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: (opts?: { powerPreference?: string }) => Promise<unknown | null> };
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

async function loadOrtModule(): Promise<typeof OrtModule> {
  if (ortModule) return ortModule;
  const modUrl = `${self.location.origin}/ort/ort.webgpu.min.mjs`;
  const imported = (await import(/* @vite-ignore */ modUrl)) as typeof OrtModule & {
    default?: typeof OrtModule;
  };
  ortModule = imported.InferenceSession ? imported : (imported.default ?? imported);
  return ortModule;
}

async function ensureOrtConfigured(reqId: number): Promise<typeof OrtModule> {
  const ort = await loadOrtModule();
  if (ortConfigured) return ort;

  postProgress(reqId, 'loading-runtime', 5, 'Preparing AI Remove (one-time)...');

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

  const { buffer: wasmBuf } = await fetchCachedBinary(
    ORT_WASM_URL,
    reqId,
    (loaded, total) => {
      const ratio = total > 0 ? loaded / total : 0.5;
      postProgress(
        reqId,
        'loading-runtime',
        5 + ratio * 10,
        'Preparing AI Remove (one-time)...',
      );
    },
  );

  ort.env.wasm.wasmBinary = wasmBuf;
  ort.env.wasm.wasmPaths = {
    mjs: `${origin}/ort/ort-wasm-simd-threaded.jsep.mjs`,
  };

  ortConfigured = true;
  return ort;
}

async function createSessionForBackend(
  ort: typeof OrtModule,
  modelBytes: Uint8Array,
  backend: LamaBackend,
): Promise<OrtModule.InferenceSession> {
  return ort.InferenceSession.create(modelBytes, {
    executionProviders: [backend],
    graphOptimizationLevel: 'all',
  });
}

async function getOrCreateSession(
  reqId: number,
  modelUrl: string,
): Promise<{
  ort: typeof OrtModule;
  session: OrtModule.InferenceSession;
  backend: LamaBackend;
  cached: boolean;
}> {
  const ort = await ensureOrtConfigured(reqId);
  throwIfCancelled(reqId);

  if (cachedSession && cachedSession.modelUrl === modelUrl) {
    return {
      ort,
      session: cachedSession.session,
      backend: cachedSession.backend,
      cached: true,
    };
  }

  const preferWebGpu = await detectWebGpu();
  const { buffer, cached } = await fetchCachedBinary(modelUrl, reqId, (loaded, total) => {
    const ratio = total > 0 ? loaded / total : 0.5;
    postProgress(
      reqId,
      'downloading-model',
      15 + ratio * 55,
      'Preparing AI Remove (one-time)...',
      preferWebGpu ? 'webgpu' : 'wasm',
    );
  });
  throwIfCancelled(reqId);

  const modelBytes = new Uint8Array(buffer);
  postProgress(
    reqId,
    'initializing',
    75,
    'Preparing AI Remove (one-time)...',
    preferWebGpu ? 'webgpu' : 'wasm',
  );

  let session: OrtModule.InferenceSession;
  let resolvedBackend: LamaBackend = preferWebGpu ? 'webgpu' : 'wasm';

  if (preferWebGpu) {
    try {
      session = await createSessionForBackend(ort, modelBytes, 'webgpu');
      resolvedBackend = 'webgpu';
    } catch {
      resolvedBackend = 'wasm';
      postProgress(reqId, 'initializing', 82, 'Preparing AI Remove (one-time)...', 'wasm');
      session = await createSessionForBackend(ort, modelBytes, 'wasm');
    }
  } else {
    session = await createSessionForBackend(ort, modelBytes, 'wasm');
  }

  cachedSession = { modelUrl, session, backend: resolvedBackend };
  return { ort, session, backend: resolvedBackend, cached };
}

// ============================================================
// Crop / Pad to 512x512 & 0-Diff Masked Compositing
// ============================================================

interface CropBox {
  x0: number;
  y0: number;
  cropW: number;
  cropH: number;
  side: number;
}

function computeMaskCropBox(
  maskRgba: Uint8ClampedArray,
  width: number,
  height: number,
): CropBox | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (maskRgba[(row + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const maskW = maxX - minX + 1;
  const maskH = maxY - minY + 1;
  const maxDim = Math.max(width, height);
  const desiredSide = Math.max(LAMA_SIZE, Math.round(Math.max(maskW, maskH) * 2.1));
  const side = Math.min(maxDim, desiredSide);

  const cx = (minX + maxX + 1) * 0.5;
  const cy = (minY + maxY + 1) * 0.5;

  const cropW = Math.min(width, side);
  const cropH = Math.min(height, side);
  const x0 = Math.max(0, Math.min(width - cropW, Math.round(cx - cropW * 0.5)));
  const y0 = Math.max(0, Math.min(height - cropH, Math.round(cy - cropH * 0.5)));

  return { x0, y0, cropW, cropH, side: Math.max(cropW, cropH) };
}

function sampleClampedRgb(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
): [number, number, number] {
  const cx = Math.max(0, Math.min(width - 1, fx));
  const cy = Math.max(0, Math.min(height - 1, fy));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = cx - x0;
  const ty = cy - y0;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  return [
    rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11,
    rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11,
    rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11,
  ];
}

function dilateBinaryMask(mask: Float32Array, size: number, radius: number): Float32Array {
  if (radius <= 0) return mask;
  const out = new Float32Array(mask.length);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let hit = 0;
      for (let dy = -radius; dy <= radius && !hit; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) continue;
        for (let dx = -radius; dx <= radius; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= size) continue;
          if (mask[ny * size + nx] > 0.5) {
            hit = 1;
            break;
          }
        }
      }
      out[y * size + x] = hit;
    }
  }
  return out;
}

function prepareLamaInputs(
  sourceRgba: Uint8ClampedArray,
  maskRgba: Uint8ClampedArray,
  width: number,
  height: number,
  box: CropBox,
): { imageData: Float32Array; maskData: Float32Array } {
  const plane = LAMA_SIZE * LAMA_SIZE;
  const imageData = new Float32Array(3 * plane);
  const rawMask = new Float32Array(plane);

  const scale = box.side / LAMA_SIZE;

  for (let y = 0; y < LAMA_SIZE; y += 1) {
    const sy = box.y0 + Math.min(box.cropH - 1, (y + 0.5) * scale - 0.5);
    const inPadY = (y + 0.5) * scale > box.cropH;
    for (let x = 0; x < LAMA_SIZE; x += 1) {
      const sx = box.x0 + Math.min(box.cropW - 1, (x + 0.5) * scale - 0.5);
      const inPadX = (x + 0.5) * scale > box.cropW;

      const [r, g, b] = sampleClampedRgb(sourceRgba, width, height, sx, sy);
      const p = y * LAMA_SIZE + x;
      imageData[p] = r / 255;
      imageData[plane + p] = g / 255;
      imageData[plane * 2 + p] = b / 255;

      if (!inPadX && !inPadY) {
        const mx = Math.max(0, Math.min(width - 1, Math.round(sx)));
        const my = Math.max(0, Math.min(height - 1, Math.round(sy)));
        rawMask[p] = maskRgba[(my * width + mx) * 4 + 3] > 16 ? 1.0 : 0.0;
      }
    }
  }

  // Lightly dilate mask in 512x512 model space so object boundary pixels are cleanly inpainted
  const maskData = dilateBinaryMask(rawMask, LAMA_SIZE, 2);
  return { imageData, maskData };
}

function compositeLamaOutput(
  sourceRgba: Uint8ClampedArray,
  maskRgba: Uint8ClampedArray,
  width: number,
  box: CropBox,
  outputTensorData: Float32Array,
): Uint8ClampedArray<ArrayBuffer> {
  // Start with an exact bit-for-bit copy so unmasked pixels are guaranteed 0 diff
  const out = new Uint8ClampedArray(new ArrayBuffer(sourceRgba.byteLength));
  out.set(sourceRgba);
  const plane = LAMA_SIZE * LAMA_SIZE;

  // Detect whether model output is [0..1] or [0..255]
  let maxVal = 0;
  const sampleStep = Math.max(1, Math.floor(outputTensorData.length / 4096));
  for (let i = 0; i < outputTensorData.length; i += sampleStep) {
    if (outputTensorData[i] > maxVal) maxVal = outputTensorData[i];
  }
  const valueScale = maxVal <= 1.5 ? 255 : 1;

  const invScale = LAMA_SIZE / box.side;

  for (let cy = 0; cy < box.cropH; cy += 1) {
    const iy = box.y0 + cy;
    const ty = Math.max(0, Math.min(LAMA_SIZE - 1, (cy + 0.5) * invScale - 0.5));
    const y0 = Math.floor(ty);
    const y1 = Math.min(LAMA_SIZE - 1, y0 + 1);
    const fy = ty - y0;

    for (let cx = 0; cx < box.cropW; cx += 1) {
      const ix = box.x0 + cx;
      const idx = (iy * width + ix) * 4;
      const mAlpha = maskRgba[idx + 3];
      // Strictly preserve every unmasked pixel with 0 diff
      if (mAlpha === 0) continue;

      const tx = Math.max(0, Math.min(LAMA_SIZE - 1, (cx + 0.5) * invScale - 0.5));
      const x0 = Math.floor(tx);
      const x1 = Math.min(LAMA_SIZE - 1, x0 + 1);
      const fx = tx - x0;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const p00 = y0 * LAMA_SIZE + x0;
      const p10 = y0 * LAMA_SIZE + x1;
      const p01 = y1 * LAMA_SIZE + x0;
      const p11 = y1 * LAMA_SIZE + x1;

      const predR =
        (outputTensorData[p00] * w00 +
          outputTensorData[p10] * w10 +
          outputTensorData[p01] * w01 +
          outputTensorData[p11] * w11) *
        valueScale;
      const predG =
        (outputTensorData[plane + p00] * w00 +
          outputTensorData[plane + p10] * w10 +
          outputTensorData[plane + p01] * w01 +
          outputTensorData[plane + p11] * w11) *
        valueScale;
      const predB =
        (outputTensorData[plane * 2 + p00] * w00 +
          outputTensorData[plane * 2 + p10] * w10 +
          outputTensorData[plane * 2 + p01] * w01 +
          outputTensorData[plane * 2 + p11] * w11) *
        valueScale;

      const blend = mAlpha / 255;
      const r = sourceRgba[idx] + (predR - sourceRgba[idx]) * blend;
      const g = sourceRgba[idx + 1] + (predG - sourceRgba[idx + 1]) * blend;
      const b = sourceRgba[idx + 2] + (predB - sourceRgba[idx + 2]) * blend;

      out[idx] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      out[idx + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      out[idx + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    }
  }

  return out;
}

async function handleInpaint(
  req: Extract<LamaWorkerRequest, { type: 'inpaint' }>,
): Promise<void> {
  const t0 = performance.now();
  const sourceRgba = new Uint8ClampedArray(req.sourceRgba);
  const maskRgba = new Uint8ClampedArray(req.maskRgba);

  const box = computeMaskCropBox(maskRgba, req.width, req.height);
  if (!box) {
    const unchanged = new Uint8ClampedArray(sourceRgba);
    const res: LamaWorkerResultEvent = {
      type: 'result',
      id: req.id,
      width: req.width,
      height: req.height,
      resultRgba: unchanged.buffer,
      backend: cachedSession?.backend ?? 'wasm',
      cached: true,
      elapsedMs: Math.round(performance.now() - t0),
    };
    self.postMessage(res, [unchanged.buffer]);
    return;
  }

  let { ort, session, backend, cached } = await getOrCreateSession(req.id, req.modelUrl);
  throwIfCancelled(req.id);

  postProgress(req.id, 'inpainting', 88, 'Removing object...', backend);

  const { imageData, maskData } = prepareLamaInputs(
    sourceRgba,
    maskRgba,
    req.width,
    req.height,
    box,
  );

  const imageInputName =
    session.inputNames.find((n) => n.toLowerCase().includes('image')) ??
    session.inputNames[0] ??
    'image';
  const maskInputName =
    session.inputNames.find((n) => n.toLowerCase().includes('mask')) ??
    session.inputNames[1] ??
    'mask';

  const imageTensor = new ort.Tensor('float32', imageData, [1, 3, LAMA_SIZE, LAMA_SIZE]);
  const maskTensor = new ort.Tensor('float32', maskData, [1, 1, LAMA_SIZE, LAMA_SIZE]);
  const feeds: Record<string, OrtModule.Tensor> = {
    [imageInputName]: imageTensor,
    [maskInputName]: maskTensor,
  };

  let outputs: OrtModule.InferenceSession.OnnxValueMapType | null = null;
  try {
    try {
      outputs = await session.run(feeds);
    } catch (err) {
      if (backend === 'webgpu') {
        // Release failed WebGPU session before retrying cleanly on WASM
        try {
          await session.release();
        } catch {
          // Ignore release errors
        }
        cachedSession = null;
        webGpuSupported = false;
        const { buffer } = await fetchCachedBinary(req.modelUrl, req.id);
        session = await createSessionForBackend(ort, new Uint8Array(buffer), 'wasm');
        backend = 'wasm';
        cachedSession = { modelUrl: req.modelUrl, session, backend: 'wasm' };
        postProgress(req.id, 'inpainting', 90, 'Removing object...', 'wasm');
        outputs = await session.run(feeds);
      } else {
        throw err;
      }
    }

    throwIfCancelled(req.id);

    const outputName = session.outputNames[0];
    const outputTensor = outputs[outputName];
    if (!outputTensor) {
      throw new Error('LaMa ONNX session returned an empty output tensor.');
    }

    const outputData = outputTensor.data as Float32Array;
    const resultRgba = compositeLamaOutput(
      sourceRgba,
      maskRgba,
      req.width,
      box,
      outputData,
    );

    const res: LamaWorkerResultEvent = {
      type: 'result',
      id: req.id,
      width: req.width,
      height: req.height,
      resultRgba: resultRgba.buffer,
      backend,
      cached,
      elapsedMs: Math.round(performance.now() - t0),
    };
    self.postMessage(res, [resultRgba.buffer]);
  } finally {
    try {
      imageTensor.dispose();
    } catch {
      // Ignore
    }
    try {
      maskTensor.dispose();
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
}

// ============================================================
// Serialized Worker Queue
// ============================================================

let workQueue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<LamaWorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req.type !== 'string') return;

  if (req.type === 'cancel') {
    cancelledIds.add(req.id);
    return;
  }

  workQueue = workQueue.then(async () => {
    if (cancelledIds.has(req.id)) {
      cancelledIds.delete(req.id);
      const errMsg: LamaWorkerErrorEvent = {
        type: 'error',
        id: req.id,
        error: 'Object removal request cancelled',
        cancelled: true,
      };
      self.postMessage(errMsg);
      return;
    }

    try {
      await handleInpaint(req);
    } catch (err) {
      const isCancelled =
        cancelledIds.has(req.id) || (err instanceof Error && err.name === 'AbortError');
      const errMsg: LamaWorkerErrorEvent = {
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
