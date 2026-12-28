/// <reference lib="webworker" />
/**
 * Dedicated Web Worker for browser-native ONNX / WebGPU photo segmentation.
 *
 * Models hosted lazily on Cloudflare R2 (COEP-safe CORS):
 *  - Background Remove (Primary WebGPU): BiRefNet-lite 1024 fp16 (109 MB)
 *  - Background Remove (Fast/Mobile WASM fallback): MODNet (24.7 MB)
 *  - Sky Replace (Semantic ADE20K): SegFormer-B0 ADE20K (4.2 MB q8 / 14.6 MB fp32)
 *
 * Runtime:
 *  - onnxruntime-web/webgpu (WebGPU EP primary, WASM SIMD threaded fallback)
 *  - Tiny .mjs pthread loader served same-origin from /ort/ for COEP safety
 *  - Large .wasm binary + ONNX weights fetched lazily from R2 and cached in Cache API / IndexedDB
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';

const R2_MODELS_BASE = 'https://templates.gleedwave.ai/photo/models';
const CACHE_NAME = 'gleedwave-photo-onnx-v1';
const IDB_NAME = 'gleedwave-photo-onnx-idb';
const IDB_STORE = 'binaries';

const MODEL_URLS = {
  birefnet: `${R2_MODELS_BASE}/birefnet-lite-1024-fp16.onnx`,
  modnet: `${R2_MODELS_BASE}/modnet.onnx`,
  segformerQ8: `${R2_MODELS_BASE}/segformer-b0-ade20k-q8.onnx`,
  segformerFp32: `${R2_MODELS_BASE}/segformer-b0-ade20k-fp32.onnx`,
  ortJsepWasm: `${R2_MODELS_BASE}/ort/ort-wasm-simd-threaded.jsep.wasm`,
} as const;

export type ActiveBackend = 'webgpu' | 'wasm';
export type BgModelId = 'birefnet-lite-1024-fp16' | 'modnet';
export type SkyModelId = 'segformer-b0-ade20k-fp32' | 'segformer-b0-ade20k-q8';

export interface WorkerRequest {
  id: number;
  task: 'remove-bg' | 'segment-sky' | 'probe';
  width?: number;
  height?: number;
  rgba?: ArrayBuffer;
  preferFast?: boolean;
}

export interface WorkerProgressEvent {
  type: 'progress';
  id: number;
  stage: 'loading-runtime' | 'downloading-model' | 'initializing' | 'inferring' | 'refining';
  percent: number;
  message: string;
  modelId?: string;
  backend?: ActiveBackend;
}

export interface WorkerResultEvent {
  type: 'result';
  id: number;
  task: 'remove-bg' | 'segment-sky' | 'probe';
  width: number;
  height: number;
  alpha?: ArrayBuffer; // Uint8ClampedArray (0..255) soft 8-bit alpha matte
  horizonY?: number; // 0..1 estimated horizon line for sky
  skyCoverage?: number; // 0..1 fraction of pixels detected as sky
  backend: ActiveBackend;
  modelId: string;
  cached: boolean;
  elapsedMs: number;
}

export interface WorkerErrorEvent {
  type: 'error';
  id: number;
  error: string;
}

let ortModule: typeof OrtModule | null = null;
let ortConfigured = false;
let webGpuSupported: boolean | null = null;
const sessionCache = new Map<string, { session: OrtModule.InferenceSession; backend: ActiveBackend }>();

async function loadOrtModule(): Promise<typeof OrtModule> {
  if (ortModule) return ortModule;
  const modUrl = `${self.location.origin}/ort/ort.webgpu.min.mjs`;
  const imported = (await import(/* @vite-ignore */ modUrl)) as typeof OrtModule & {
    default?: typeof OrtModule;
  };
  ortModule = imported.InferenceSession ? imported : (imported.default ?? imported);
  return ortModule;
}

function postProgress(
  id: number,
  stage: WorkerProgressEvent['stage'],
  percent: number,
  message: string,
  modelId?: string,
  backend?: ActiveBackend,
): void {
  const msg: WorkerProgressEvent = {
    type: 'progress',
    id,
    stage,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    message,
    modelId,
    backend,
  };
  self.postMessage(msg);
}

// ============================================================
// Cache API + IndexedDB Binary Persistence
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

async function readFromIdb(key: string): Promise<ArrayBuffer | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result;
        resolve(val instanceof ArrayBuffer ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIdb(key: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(buffer, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function fetchCachedBinary(
  url: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ buffer: ArrayBuffer; cached: boolean }> {
  // 1. Try Cache API
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(url);
      if (hit && hit.ok) {
        const buf = await hit.arrayBuffer();
        if (buf.byteLength > 1024) {
          onProgress?.(buf.byteLength, buf.byteLength);
          return { buffer: buf, cached: true };
        }
      }
    } catch {
      // Fall through to IndexedDB / network
    }
  }

  // 2. Try IndexedDB fallback
  const idbHit = await readFromIdb(url);
  if (idbHit && idbHit.byteLength > 1024) {
    onProgress?.(idbHit.byteLength, idbHit.byteLength);
    return { buffer: idbHit, cached: true };
  }

  // 3. Lazy CORS fetch from R2 (COEP-safe: mode='cors', credentials='omit')
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!res.ok) {
    throw new Error(`Model fetch failed (${res.status}) for ${url}`);
  }

  const total = Number(res.headers.get('Content-Length') || '0');
  let buffer: ArrayBuffer;

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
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

  // 4. Persist in Cache API (primary) or IndexedDB (fallback)
  let storedInCache = false;
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      const respToStore = new Response(buffer.slice(0), {
        status: 200,
        headers: {
          'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream',
          'Content-Length': String(buffer.byteLength),
        },
      });
      await cache.put(url, respToStore);
      storedInCache = true;
    } catch {
      storedInCache = false;
    }
  }
  if (!storedInCache) {
    await writeToIdb(url, buffer.slice(0));
  }

  return { buffer, cached: false };
}

// ============================================================
// Runtime & WebGPU Detection
// ============================================================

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

function isLowMemoryOrMobileDevice(): boolean {
  const nav = self.navigator as Navigator & { deviceMemory?: number };
  const ua = nav.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const lowMem = typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory < 4;
  return isMobile || lowMem;
}

async function ensureOrtConfigured(reqId: number): Promise<typeof OrtModule> {
  const ort = await loadOrtModule();
  if (ortConfigured) return ort;

  postProgress(reqId, 'loading-runtime', 5, 'Loading ONNX Runtime Web (WebGPU / WASM SIMD)…');

  const origin = self.location.origin;
  const hw = typeof self.navigator?.hardwareConcurrency === 'number'
    ? self.navigator.hardwareConcurrency
    : 2;

  ort.env.wasm.proxy = false;
  ort.env.wasm.simd = true;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, hw)) : 1;

  // Serve small .mjs pthread loader same-origin (/ort/) for COEP safety;
  // fetch the large .wasm binary lazily from R2 and cache it in browser Cache API.
  const { buffer: wasmBuf } = await fetchCachedBinary(
    MODEL_URLS.ortJsepWasm,
    (loaded, total) => {
      const pct = total > 0 ? 5 + (loaded / total) * 10 : 10;
      postProgress(reqId, 'loading-runtime', pct, 'Downloading ONNX WASM/WebGPU runtime…');
    },
  );

  ort.env.wasm.wasmBinary = wasmBuf;
  ort.env.wasm.wasmPaths = {
    mjs: `${origin}/ort/ort-wasm-simd-threaded.jsep.mjs`,
  };

  ortConfigured = true;
  return ort;
}

async function getOrCreateSession(
  reqId: number,
  cacheKey: string,
  modelUrl: string,
  modelLabel: string,
  preferWebGpu: boolean,
): Promise<{ session: OrtModule.InferenceSession; backend: ActiveBackend; cached: boolean }> {
  const ort = await loadOrtModule();
  const existing = sessionCache.get(cacheKey);
  if (existing) {
    return { session: existing.session, backend: existing.backend, cached: true };
  }

  const { buffer, cached } = await fetchCachedBinary(modelUrl, (loaded, total) => {
    const mbDone = (loaded / 1024 / 1024).toFixed(1);
    const mbTotal = total > 0 ? (total / 1024 / 1024).toFixed(1) : '?';
    const ratio = total > 0 ? loaded / total : 0.5;
    postProgress(
      reqId,
      'downloading-model',
      15 + ratio * 55,
      loaded >= total && total > 0
        ? `Loading ${modelLabel}…`
        : `Downloading ${modelLabel} (${mbDone} / ${mbTotal} MB)…`,
      cacheKey,
      preferWebGpu ? 'webgpu' : 'wasm',
    );
  });

  postProgress(
    reqId,
    'initializing',
    72,
    `Initializing ${modelLabel} (${preferWebGpu ? 'WebGPU' : 'WASM SIMD'})…`,
    cacheKey,
    preferWebGpu ? 'webgpu' : 'wasm',
  );

  const bytes = new Uint8Array(buffer);
  if (preferWebGpu) {
    try {
      const session = await ort.InferenceSession.create(bytes, {
        executionProviders: ['webgpu'],
        graphOptimizationLevel: 'all',
      });
      sessionCache.set(cacheKey, { session, backend: 'webgpu' });
      return { session, backend: 'webgpu', cached };
    } catch {
      // Fallback gracefully to WASM SIMD if WebGPU EP fails for this model
    }
  }

  const session = await ort.InferenceSession.create(bytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  sessionCache.set(cacheKey, { session, backend: 'wasm' });
  return { session, backend: 'wasm', cached };
}

// ============================================================
// Image Tensor Preprocessing & Soft Matte Postprocessing
// ============================================================

function rgbaToNchwFloat32(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mean: readonly [number, number, number],
  std: readonly [number, number, number],
): Float32Array {
  const plane = dstW * dstH;
  const out = new Float32Array(3 * plane);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;
  const inv255 = 1 / 255;

  const rMean = mean[0];
  const gMean = mean[1];
  const bMean = mean[2];
  const invRStd = 1 / std[0];
  const invGStd = 1 / std[1];
  const invBStd = 1 / std[2];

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

      const i00 = (row0 + x0) * 4;
      const i10 = (row0 + x1) * 4;
      const i01 = (row1 + x0) * 4;
      const i11 = (row1 + x1) * 4;

      const w00 = invWx * invWy;
      const w10 = wx * invWy;
      const w01 = invWx * wy;
      const w11 = wx * wy;

      const r = (rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11) * inv255;
      const g = (rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11) * inv255;
      const b = (rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11) * inv255;

      const dstIdx = dstRow + x;
      out[dstIdx] = (r - rMean) * invRStd;
      out[plane + dstIdx] = (g - gMean) * invGStd;
      out[2 * plane + dstIdx] = (b - bMean) * invBStd;
    }
  }

  return out;
}

function bilinearUpsampleAlpha(
  srcProb: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dstW * dstH);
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

/**
 * Lightweight edge-aware guided refinement for the upsampled SegFormer 128->full-res
 * sky probability matte so fine tree branches, power lines, and rooflines stay crisp.
 */
function refineSkyAlphaEdgeAware(
  alpha: Uint8ClampedArray,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  // Estimate mean sky RGB from confident sky pixels (alpha > 200)
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  const stride = Math.max(1, Math.floor((width * height) / 40000));
  for (let p = 0; p < width * height; p += stride) {
    if (alpha[p] > 200) {
      const i = p * 4;
      sumR += rgba[i];
      sumG += rgba[i + 1];
      sumB += rgba[i + 2];
      count += 1;
    }
  }
  if (count < 24) return alpha;

  const skyR = sumR / count;
  const skyG = sumG / count;
  const skyB = sumB / count;
  const skyLuma = 0.299 * skyR + 0.587 * skyG + 0.114 * skyB;

  const refined = new Uint8ClampedArray(alpha.length);
  for (let p = 0; p < width * height; p += 1) {
    const a = alpha[p];
    // Only refine the soft transition band (leaves, wires, roofline edges)
    if (a <= 12 || a >= 244) {
      refined[p] = a;
      continue;
    }
    const i = p * 4;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const dr = r - skyR;
    const dg = g - skyG;
    const db = b - skyB;
    const colorDist = Math.sqrt(dr * dr + dg * dg + db * db) / 441.67;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const lumaDiff = Math.abs(luma - skyLuma) / 255;

    // Pixels visually close to sky stay soft-sky; dark/high-contrast foliage/wires pull cleanly toward foreground
    const colorAffinity = Math.max(0, Math.min(1, 1 - colorDist * 1.45 - lumaDiff * 0.45));
    const baseProb = a / 255;
    const blended = baseProb * 0.72 + baseProb * colorAffinity * 0.28 + (colorAffinity - 0.5) * 0.12 * (1 - Math.abs(baseProb * 2 - 1));
    refined[p] = Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(1, blended)) * 255)));
  }
  return refined;
}

// ============================================================
// Task 1: Background Remove (BiRefNet-lite 1024 fp16 + MODNet)
// ============================================================

async function runBackgroundRemove(
  reqId: number,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  preferFast: boolean,
): Promise<WorkerResultEvent> {
  const t0 = performance.now();
  const ort = await ensureOrtConfigured(reqId);
  const hasWebGpu = await detectWebGpu();
  const useBiRefNet = hasWebGpu && !preferFast && !isLowMemoryOrMobileDevice();

  let modelId: BgModelId = useBiRefNet ? 'birefnet-lite-1024-fp16' : 'modnet';
  let session: OrtModule.InferenceSession;
  let backend: ActiveBackend;
  let cached: boolean;

  if (useBiRefNet) {
    try {
      const res = await getOrCreateSession(
        reqId,
        'birefnet-lite-1024-fp16',
        MODEL_URLS.birefnet,
        'BiRefNet-lite 1024 (fp16)',
        true,
      );
      session = res.session;
      backend = res.backend;
      cached = res.cached;
      if (backend !== 'webgpu') {
        // BiRefNet on CPU WASM is heavy; fall back to fast MODNet when WebGPU EP isn't active
        throw new Error('BiRefNet requires WebGPU; falling back to MODNet');
      }
    } catch {
      modelId = 'modnet';
      const res = await getOrCreateSession(
        reqId,
        'modnet',
        MODEL_URLS.modnet,
        'MODNet (Fast Cutout)',
        false,
      );
      session = res.session;
      backend = res.backend;
      cached = res.cached;
    }
  } else {
    const res = await getOrCreateSession(
      reqId,
      'modnet',
      MODEL_URLS.modnet,
      'MODNet (Fast Cutout)',
      false,
    );
    session = res.session;
    backend = res.backend;
    cached = res.cached;
  }

  postProgress(
    reqId,
    'inferring',
    82,
    modelId === 'birefnet-lite-1024-fp16'
      ? 'Running BiRefNet-lite 1024 on WebGPU…'
      : 'Running MODNet segmentation…',
    modelId,
    backend,
  );

  const isBiRefNet = modelId === 'birefnet-lite-1024-fp16';
  const targetSize = isBiRefNet ? 1024 : 512;
  const mean: readonly [number, number, number] = isBiRefNet
    ? [0.485, 0.456, 0.406]
    : [0.5, 0.5, 0.5];
  const std: readonly [number, number, number] = isBiRefNet
    ? [0.229, 0.224, 0.225]
    : [0.5, 0.5, 0.5];

  const inputData = rgbaToNchwFloat32(rgba, width, height, targetSize, targetSize, mean, std);
  const inputName = session.inputNames[0] || (isBiRefNet ? 'input_image' : 'input');
  const outputName = session.outputNames[0] || (isBiRefNet ? 'output_image' : 'output');
  const inputTensor = new ort.Tensor('float32', inputData, [1, 3, targetSize, targetSize]);

  const outputs = await session.run({ [inputName]: inputTensor });
  const outTensor = outputs[outputName];
  const outDims = outTensor.dims;
  const outH = Number(outDims[outDims.length - 2] || targetSize);
  const outW = Number(outDims[outDims.length - 1] || targetSize);
  const raw = outTensor.data as Float32Array;

  postProgress(reqId, 'refining', 94, 'Generating 8-bit soft alpha matte…', modelId, backend);

  // Compute true continuous 8-bit soft alpha probabilities (NO hard binary thresholding!)
  const prob = new Float32Array(outW * outH);
  if (isBiRefNet) {
    // BiRefNet outputs logits -> apply sigmoid for natural hair/fur soft alpha
    for (let i = 0; i < prob.length; i += 1) {
      const z = raw[i];
      prob[i] = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
    }
  } else {
    // MODNet outputs [0, 1] soft alpha matte directly
    for (let i = 0; i < prob.length; i += 1) {
      const v = raw[i];
      prob[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }

  const alpha = bilinearUpsampleAlpha(prob, outW, outH, width, height);

  return {
    type: 'result',
    id: reqId,
    task: 'remove-bg',
    width,
    height,
    alpha: alpha.buffer as ArrayBuffer,
    backend,
    modelId,
    cached,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// ============================================================
// Task 2: Semantic Sky Segmentation (SegFormer-B0 ADE20K)
// ============================================================

const ADE20K_SKY_CLASS = 2;

async function runSkySegmentation(
  reqId: number,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<WorkerResultEvent> {
  const t0 = performance.now();
  const ort = await ensureOrtConfigured(reqId);
  const hasWebGpu = await detectWebGpu();

  let modelId: SkyModelId = hasWebGpu ? 'segformer-b0-ade20k-fp32' : 'segformer-b0-ade20k-q8';
  let session: OrtModule.InferenceSession;
  let backend: ActiveBackend;
  let cached: boolean;

  if (hasWebGpu) {
    try {
      const res = await getOrCreateSession(
        reqId,
        'segformer-b0-ade20k-fp32',
        MODEL_URLS.segformerFp32,
        'SegFormer-B0 ADE20K (Sky)',
        true,
      );
      session = res.session;
      backend = res.backend;
      cached = res.cached;
    } catch {
      modelId = 'segformer-b0-ade20k-q8';
      const res = await getOrCreateSession(
        reqId,
        'segformer-b0-ade20k-q8',
        MODEL_URLS.segformerQ8,
        'SegFormer-B0 ADE20K q8 (Sky)',
        false,
      );
      session = res.session;
      backend = res.backend;
      cached = res.cached;
    }
  } else {
    const res = await getOrCreateSession(
      reqId,
      'segformer-b0-ade20k-q8',
      MODEL_URLS.segformerQ8,
      'SegFormer-B0 ADE20K q8 (Sky)',
      false,
    );
    session = res.session;
    backend = res.backend;
    cached = res.cached;
  }

  postProgress(
    reqId,
    'inferring',
    82,
    `Segmenting sky via SegFormer-B0 (${backend.toUpperCase()})…`,
    modelId,
    backend,
  );

  const inputSize = 512;
  const inputData = rgbaToNchwFloat32(
    rgba,
    width,
    height,
    inputSize,
    inputSize,
    [0.485, 0.456, 0.406],
    [0.229, 0.224, 0.225],
  );
  const inputName = session.inputNames[0] || 'pixel_values';
  const outputName = session.outputNames[0] || 'logits';
  const inputTensor = new ort.Tensor('float32', inputData, [1, 3, inputSize, inputSize]);

  const outputs = await session.run({ [inputName]: inputTensor });
  const outTensor = outputs[outputName];
  const [, numClassesRaw, outHRaw, outWRaw] = outTensor.dims;
  const numClasses = Number(numClassesRaw || 150);
  const outH = Number(outHRaw || 128);
  const outW = Number(outWRaw || 128);
  const logits = outTensor.data as Float32Array;
  const spatial = outH * outW;

  postProgress(reqId, 'refining', 92, 'Refining sky horizon & foliage edges…', modelId, backend);

  // Softmax across all 150 ADE20K classes to get continuous sky probability (class 2)
  const skyProb = new Float32Array(spatial);
  let skySum = 0;
  let horizonAcc = 0;
  let horizonCount = 0;

  for (let idx = 0; idx < spatial; idx += 1) {
    let maxVal = -Infinity;
    for (let c = 0; c < numClasses; c += 1) {
      const v = logits[c * spatial + idx];
      if (v > maxVal) maxVal = v;
    }
    let expSum = 0;
    let skyExp = 0;
    for (let c = 0; c < numClasses; c += 1) {
      const e = Math.exp(logits[c * spatial + idx] - maxVal);
      expSum += e;
      if (c === ADE20K_SKY_CLASS) skyExp = e;
    }
    const p = expSum > 0 ? skyExp / expSum : 0;
    skyProb[idx] = p;
    skySum += p;
  }

  // Estimate horizonY (average lowest sky row across columns that contain sky)
  for (let x = 0; x < outW; x += 1) {
    let lowestY = -1;
    for (let y = 0; y < outH; y += 1) {
      if (skyProb[y * outW + x] > 0.35) {
        lowestY = y;
      }
    }
    if (lowestY >= 0) {
      horizonAcc += (lowestY + 1) / outH;
      horizonCount += 1;
    }
  }

  const skyCoverage = skySum / Math.max(1, spatial);
  const horizonY = horizonCount > 0 ? Math.max(0.15, Math.min(0.92, horizonAcc / horizonCount)) : 0.55;

  const upsampled = bilinearUpsampleAlpha(skyProb, outW, outH, width, height);
  const refined = refineSkyAlphaEdgeAware(upsampled, rgba, width, height);

  return {
    type: 'result',
    id: reqId,
    task: 'segment-sky',
    width,
    height,
    alpha: refined.buffer as ArrayBuffer,
    horizonY,
    skyCoverage,
    backend,
    modelId,
    cached,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

// ============================================================
// Message Dispatcher
// ============================================================

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req.id !== 'number') return;

  try {
    if (req.task === 'probe') {
      const hasWebGpu = await detectWebGpu();
      const res: WorkerResultEvent = {
        type: 'result',
        id: req.id,
        task: 'probe',
        width: 0,
        height: 0,
        backend: hasWebGpu ? 'webgpu' : 'wasm',
        modelId: hasWebGpu ? 'birefnet-lite-1024-fp16' : 'modnet',
        cached: false,
        elapsedMs: 0,
      };
      self.postMessage(res);
      return;
    }

    if (!req.rgba || !req.width || !req.height) {
      throw new Error('Missing image RGBA buffer or dimensions');
    }

    const rgba = new Uint8ClampedArray(req.rgba);
    const result =
      req.task === 'remove-bg'
        ? await runBackgroundRemove(req.id, rgba, req.width, req.height, Boolean(req.preferFast))
        : await runSkySegmentation(req.id, rgba, req.width, req.height);

    if (result.alpha) {
      self.postMessage(result, [result.alpha]);
    } else {
      self.postMessage(result);
    }
  } catch (err) {
    const msg: WorkerErrorEvent = {
      type: 'error',
      id: req.id,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(msg);
  }
};
