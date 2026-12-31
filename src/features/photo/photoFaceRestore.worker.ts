/// <reference lib="webworker" />
/**
 * Dedicated Module Web Worker for client-side AI Face Recovery.
 *
 * - Attempts to lazy-load an ONNX face restoration model (e.g., GFPGAN / CodeFormer)
 *   from `https://templates.gleedwave.ai/models/face_restore_fp16.onnx` cached in IndexedDB.
 * - Prefers WebGPU (`['webgpu']`) with automatic WASM fallback (capped to 2 threads on mobile/Safari).
 * - Graceful fallback: if the ONNX model is not yet uploaded to R2 or offline, runs a fast,
 *   high-quality face-aware skin-tone-preserving bilateral smooth + micro-contrast + targeted
 *   eye/feature sharpening pass on the 512x512 aligned face crop.
 */

import type * as OrtModule from 'onnxruntime-web/webgpu';

const IDB_NAME = 'gleedwave-photo-face-restore-idb';
const IDB_STORE = 'models';
const IDB_CHUNK_BYTES = 16 * 1024 * 1024;
const ORT_WASM_URL =
  'https://templates.gleedwave.ai/photo/models/ort/ort-wasm-simd-threaded.jsep.wasm';

export type FaceRestoreBackend = 'webgpu' | 'wasm' | 'fallback';

export interface FaceCropEyeMeta {
  /** Normalized coordinates inside the 512x512 crop (0..1) */
  x: number;
  y: number;
  r: number;
}

export type FaceRestoreWorkerRequest =
  | {
      type: 'restore-crop';
      id: number;
      modelUrl: string;
      width: number;
      height: number;
      rgba: ArrayBuffer;
      strength: number; // 0..100
      eyeCrispness: number; // 0..100
      leftEye: FaceCropEyeMeta;
      rightEye: FaceCropEyeMeta;
    }
  | { type: 'cancel'; id: number }
  | { type: 'dispose' };

export interface FaceRestoreProgressEvent {
  type: 'progress';
  id: number;
  message: string;
  backend?: FaceRestoreBackend;
}

export interface FaceRestoreResultEvent {
  type: 'result';
  id: number;
  width: number;
  height: number;
  resultRgba: ArrayBuffer;
  backend: FaceRestoreBackend;
  usedFallback: boolean;
  elapsedMs: number;
}

export interface FaceRestoreErrorEvent {
  type: 'error';
  id: number;
  error: string;
  cancelled?: boolean;
}

export type FaceRestoreWorkerResponse =
  | FaceRestoreProgressEvent
  | FaceRestoreResultEvent
  | FaceRestoreErrorEvent;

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
    // Best-effort cache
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
      message: 'Preparing Face Recovery AI (one-time)...',
    } satisfies FaceRestoreProgressEvent);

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
                message: `Downloading Face Recovery AI (${pct}%)...`,
              } satisfies FaceRestoreProgressEvent);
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
        // Try next EP
      }
    }
  } catch {
    // Fall through to client-side fallback
  }
  unavailableModelUrls.add(modelUrl);
  return null;
}

/**
 * High-quality client-side face-aware enhancement fallback:
 *  - Skin-tone-preserving bilateral smoothing (reduces blotches/compression noise without plastic blur)
 *  - Adaptive micro-contrast & facial feature clarity
 *  - Targeted eye & lash crispness boost around MediaPipe left/right eye centers
 */
function enhanceFaceCropClientSide(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  strengthPct: number,
  eyeCrispPct: number,
  leftEye: FaceCropEyeMeta,
  rightEye: FaceCropEyeMeta,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const strength = Math.max(0, Math.min(1, strengthPct / 100));
  const eyeBoost = Math.max(0, Math.min(1, eyeCrispPct / 100));
  if (strength <= 0.001 && eyeBoost <= 0.001) {
    out.set(src);
    return out;
  }

  // 1. Fast edge-preserving bilateral smooth buffer (radius 2)
  const smooth = new Float32Array(w * h * 3);
  const sigmaColor = 24 + strength * 22;
  const inv2SigmaC2 = 1 / (2 * sigmaColor * sigmaColor);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ci = (y * w + x) * 4;
      const cr = src[ci];
      const cg = src[ci + 1];
      const cb = src[ci + 2];

      let wr = 0;
      let wg = 0;
      let wb = 0;
      let wSum = 0;

      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy < 0 ? 0 : y + dy >= h ? h - 1 : y + dy;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx < 0 ? 0 : x + dx >= w ? w - 1 : x + dx;
          const ni = (ny * w + nx) * 4;
          const nr = src[ni];
          const ng = src[ni + 1];
          const nb = src[ni + 2];
          const dr = nr - cr;
          const dg = ng - cg;
          const db = nb - cb;
          const dist2 = dr * dr + dg * dg + db * db;
          const spatial = dx * dx + dy * dy <= 2 ? 1.0 : 0.45;
          const weight = spatial * Math.exp(-dist2 * inv2SigmaC2);
          wr += nr * weight;
          wg += ng * weight;
          wb += nb * weight;
          wSum += weight;
        }
      }
      const oi = (y * w + x) * 3;
      const inv = 1 / Math.max(1e-5, wSum);
      smooth[oi] = wr * inv;
      smooth[oi + 1] = wg * inv;
      smooth[oi + 2] = wb * inv;
    }
  }

  // 2. Apply skin-aware bilateral blend + feature micro-contrast + targeted eye sharpening
  const lx = leftEye.x * w;
  const ly = leftEye.y * h;
  const lr2 = Math.max(16, (leftEye.r * Math.max(w, h) * 1.45) ** 2);
  const rx = rightEye.x * w;
  const ry = rightEye.y * h;
  const rr2 = Math.max(16, (rightEye.r * Math.max(w, h) * 1.45) ** 2);

  for (let y = 0; y < h; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x < w - 1 ? x + 1 : w - 1;
      const ci = (y * w + x) * 4;
      const si = (y * w + x) * 3;

      const r = src[ci];
      const g = src[ci + 1];
      const b = src[ci + 2];

      // Skin-tone probability heuristic (YCbCr skin cluster)
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      const skinScore =
        cb >= 77 && cb <= 132 && cr >= 130 && cr <= 178
          ? 1.0
          : cb >= 68 && cb <= 140 && cr >= 122 && cr <= 185
            ? 0.5
            : 0.15;

      // Eye proximity mask (0..1)
      const dl2 = (x - lx) * (x - lx) + (y - ly) * (y - ly);
      const dr2 = (x - rx) * (x - rx) + (y - ry) * (y - ry);
      const eyeMask = Math.max(
        dl2 < lr2 ? Math.pow(1 - dl2 / lr2, 1.5) : 0,
        dr2 < rr2 ? Math.pow(1 - dr2 / rr2, 1.5) : 0,
      );

      // Smooth skin gently while keeping eyes/brows/lips crisp
      const smoothMix = strength * 0.42 * skinScore * (1 - eyeMask * 0.9);
      let nr = r + (smooth[si] - r) * smoothMix;
      let ng = g + (smooth[si + 1] - g) * smoothMix;
      let nb = b + (smooth[si + 2] - b) * smoothMix;

      // Unsharp / micro-detail recovery (stronger on eyes & non-skin edges)
      const iL = (y * w + xm1) * 4;
      const iR = (y * w + xp1) * 4;
      const iU = (ym1 * w + x) * 4;
      const iD = (yp1 * w + x) * 4;
      const blurR = (src[iL] + src[iR] + src[iU] + src[iD]) * 0.25;
      const blurG = (src[iL + 1] + src[iR + 1] + src[iU + 1] + src[iD + 1]) * 0.25;
      const blurB = (src[iL + 2] + src[iR + 2] + src[iU + 2] + src[iD + 2]) * 0.25;

      const hpR = r - blurR;
      const hpG = g - blurG;
      const hpB = b - blurB;

      const detailGain = strength * (0.28 + (1 - skinScore) * 0.35) + eyeBoost * eyeMask * 1.15;
      nr += Math.max(-36, Math.min(36, hpR * detailGain));
      ng += Math.max(-36, Math.min(36, hpG * detailGain));
      nb += Math.max(-36, Math.min(36, hpB * detailGain));

      // Subtle midtone clarity & eye catchlight lift
      const lum = (0.299 * nr + 0.587 * ng + 0.114 * nb) / 255;
      const midLift = (lum - 0.5) * strength * 0.1 * 255;
      const eyeCatchlight = eyeMask * eyeBoost * (lum > 0.45 ? 16 : -6);
      nr += midLift * 0.5 + eyeCatchlight;
      ng += midLift * 0.5 + eyeCatchlight;
      nb += midLift * 0.5 + eyeCatchlight;

      out[ci] = nr < 0 ? 0 : nr > 255 ? 255 : Math.round(nr);
      out[ci + 1] = ng < 0 ? 0 : ng > 255 ? 255 : Math.round(ng);
      out[ci + 2] = nb < 0 ? 0 : nb > 255 ? 255 : Math.round(nb);
      out[ci + 3] = src[ci + 3];
    }
  }

  return out;
}

self.onmessage = async (event: MessageEvent<FaceRestoreWorkerRequest>) => {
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

  const { id, modelUrl, width, height, rgba, strength, eyeCrispness, leftEye, rightEye } = req;
  const t0 = performance.now();
  try {
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      self.postMessage({ type: 'error', id, error: 'Cancelled', cancelled: true } satisfies FaceRestoreErrorEvent);
      return;
    }

    const src = new Uint8ClampedArray(rgba);
    const onnx = await tryGetOnnxSession(modelUrl, id);

    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      self.postMessage({ type: 'error', id, error: 'Cancelled', cancelled: true } satisfies FaceRestoreErrorEvent);
      return;
    }

    if (onnx && ortModule) {
      self.postMessage({
        type: 'progress',
        id,
        message: 'Running neural face recovery...',
        backend: onnx.backend,
      } satisfies FaceRestoreProgressEvent);

      const inputName = onnx.session.inputNames[0];
      const planeSize = width * height;
      const tensorData = new Float32Array(3 * planeSize);
      for (let i = 0; i < planeSize; i++) {
        tensorData[i] = (src[i * 4] / 255) * 2 - 1;
        tensorData[planeSize + i] = (src[i * 4 + 1] / 255) * 2 - 1;
        tensorData[planeSize * 2 + i] = (src[i * 4 + 2] / 255) * 2 - 1;
      }
      const inputTensor = new ortModule.Tensor('float32', tensorData, [1, 3, height, width]);
      try {
        const outputs = await onnx.session.run({ [inputName]: inputTensor });
        const outTensor = outputs[onnx.session.outputNames[0]];
        const outData = outTensor.data as Float32Array;
        // Auto-detect [-1,1] vs [0,1] output range
        let minVal = Infinity;
        for (let i = 0; i < Math.min(2048, outData.length); i++) {
          if (outData[i] < minVal) minVal = outData[i];
        }
        const isNegOne = minVal < -0.05;
        const mix = Math.max(0, Math.min(1, strength / 100));
        const restored = new Uint8ClampedArray(src.length);
        for (let i = 0; i < planeSize; i++) {
          const r0 = isNegOne ? (outData[i] * 0.5 + 0.5) * 255 : outData[i] * 255;
          const g0 = isNegOne ? (outData[planeSize + i] * 0.5 + 0.5) * 255 : outData[planeSize + i] * 255;
          const b0 = isNegOne ? (outData[planeSize * 2 + i] * 0.5 + 0.5) * 255 : outData[planeSize * 2 + i] * 255;
          const oi = i * 4;
          restored[oi] = Math.max(0, Math.min(255, Math.round(src[oi] + (r0 - src[oi]) * mix)));
          restored[oi + 1] = Math.max(0, Math.min(255, Math.round(src[oi + 1] + (g0 - src[oi + 1]) * mix)));
          restored[oi + 2] = Math.max(0, Math.min(255, Math.round(src[oi + 2] + (b0 - src[oi + 2]) * mix)));
          restored[oi + 3] = src[oi + 3];
        }
        // Apply optional eye crispness pass on top of neural output if > 0
        const finalBuf =
          eyeCrispness > 2
            ? enhanceFaceCropClientSide(restored, width, height, 0, eyeCrispness, leftEye, rightEye)
            : restored;

        outTensor.dispose?.();
        const neuralBuf = finalBuf.buffer as ArrayBuffer;
        self.postMessage(
          {
            type: 'result',
            id,
            width,
            height,
            resultRgba: neuralBuf,
            backend: onnx.backend,
            usedFallback: false,
            elapsedMs: Math.round(performance.now() - t0),
          } satisfies FaceRestoreResultEvent,
          [neuralBuf],
        );
        return;
      } finally {
        inputTensor.dispose?.();
      }
    }

    // Fast client-side fallback when ONNX model isn't on R2 yet
    const enhanced = enhanceFaceCropClientSide(
      src,
      width,
      height,
      strength,
      eyeCrispness,
      leftEye,
      rightEye,
    );
    const enhancedBuf = enhanced.buffer as ArrayBuffer;
    self.postMessage(
      {
        type: 'result',
        id,
        width,
        height,
        resultRgba: enhancedBuf,
        backend: 'fallback',
        usedFallback: true,
        elapsedMs: Math.round(performance.now() - t0),
      } satisfies FaceRestoreResultEvent,
      [enhancedBuf],
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      id,
      error: err instanceof Error ? err.message : 'Face recovery worker failed.',
    } satisfies FaceRestoreErrorEvent);
  }
};
