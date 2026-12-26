import {
  fetchWasmBinary,
  fetchWasmEngineManifest,
  type WasmEngineManifest,
} from '../lib/wasmLoader';
import type { ClipColorGrade, ScopeMode } from './types';

export interface CutWasmState {
  engine: 'loading' | 'wasm' | 'fallback';
  source: 'r2' | 'local' | 'none';
  wasmBytes: number;
  version: number;
}

export interface MediaContainerProbeResult {
  ok: boolean;
  engine: string;
  container: string;
  codecLabel: string;
  videoCodec: string | null;
  audioCodec: string | null;
  width: number | null;
  height: number | null;
  trackCount: number;
}

export interface CubeLutInfoResult {
  ok: boolean;
  title: string;
  has1d: boolean;
  has3d: boolean;
  size3d: number;
  error: string | null;
}

interface CutWasmExports {
  memory: WebAssembly.Memory;
  engine_version: () => number;
  alloc: (len: number) => number;
  dealloc: (ptr: number, len: number) => void;
  last_buf_len: () => number;
  render_scope_rgba: (
    rgbaPtr: number,
    srcW: number,
    srcH: number,
    mode: number,
    gradePtr: number,
    outDimsPtr: number,
  ) => number;
  probe_media_container: (bytesPtr: number, bytesLen: number) => number;
  parse_cube_lut_info: (textPtr: number, textLen: number) => number;
}

let cachedExports: CutWasmExports | null = null;
let cachedState: CutWasmState = {
  engine: 'loading',
  source: 'none',
  wasmBytes: 0,
  version: 0,
};
let inflightLoad: Promise<CutWasmState> | null = null;
const listeners = new Set<(state: CutWasmState) => void>();

function notifyListeners() {
  for (const fn of listeners) {
    try {
      fn(cachedState);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeCutWasmState(fn: (state: CutWasmState) => void): () => void {
  listeners.add(fn);
  fn(cachedState);
  return () => {
    listeners.delete(fn);
  };
}

export function getCutWasmState(): CutWasmState {
  return cachedState;
}

async function fetchLocalCutManifest(signal?: AbortSignal): Promise<WasmEngineManifest> {
  const res = await fetch('/wasm-local/cut/v1/manifest.json', {
    credentials: 'same-origin',
    cache: 'no-cache',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Local cut WASM manifest unavailable (${res.status})`);
  }
  const manifest = (await res.json()) as WasmEngineManifest;
  const rewrite = (url: string | null): string | null => {
    if (!url) return null;
    const idx = url.indexOf('/cut/v1/');
    return idx >= 0 ? `/wasm-local${url.slice(idx)}` : url;
  };
  return {
    ...manifest,
    entry: {
      ...manifest.entry,
      wasmUrl: rewrite(manifest.entry.wasmUrl),
    },
    files: manifest.files.map((f) => ({
      ...f,
      url: rewrite(f.url) || f.url,
    })),
  };
}

export async function warmCutWasmEngine(signal?: AbortSignal): Promise<CutWasmState> {
  if (cachedExports) return cachedState;
  if (inflightLoad) return inflightLoad;

  inflightLoad = (async () => {
    try {
      let manifest: WasmEngineManifest;
      let source: 'r2' | 'local';
      try {
        manifest = await fetchWasmEngineManifest('cut', 'v1', signal);
        source = 'r2';
      } catch {
        manifest = await fetchLocalCutManifest(signal);
        source = 'local';
      }

      const wasmUrl = manifest.entry.wasmUrl;
      if (!wasmUrl) {
        throw new Error('Cut WASM manifest is missing wasmUrl');
      }

      const wasmBytes = await fetchWasmBinary(wasmUrl, {
        gzipEmbedded: manifest.entry.gzipEmbedded,
        expectedSha256: manifest.entry.wasmSha256,
        totalBytesHint: manifest.entry.wasmBytes,
        signal,
      });

      const wasmBuffer = wasmBytes.buffer.slice(
        wasmBytes.byteOffset,
        wasmBytes.byteOffset + wasmBytes.byteLength,
      ) as ArrayBuffer;
      const mod = await WebAssembly.compile(wasmBuffer);
      const importObj: Record<string, Record<string, () => number>> = {};
      for (const imp of WebAssembly.Module.imports(mod)) {
        if (!importObj[imp.module]) importObj[imp.module] = {};
        importObj[imp.module][imp.name] = () => 0;
      }
      const instance = await WebAssembly.instantiate(mod, importObj);
      const exports = instance.exports as unknown as CutWasmExports;

      cachedExports = exports;
      cachedState = {
        engine: 'wasm',
        source,
        wasmBytes: wasmBytes.byteLength,
        version: exports.engine_version(),
      };
      notifyListeners();
      return cachedState;
    } catch {
      cachedState = {
        engine: 'fallback',
        source: 'none',
        wasmBytes: 0,
        version: 0,
      };
      notifyListeners();
      return cachedState;
    }
  })();

  try {
    return await inflightLoad;
  } finally {
    inflightLoad = null;
  }
}

const SCOPE_MODE_NUM: Record<ScopeMode, number> = {
  waveform: 0,
  parade: 1,
  vectorscope: 2,
  histogram: 3,
};

/**
 * Computes a graded broadcast Waveform, RGB Parade, Vectorscope, or Histogram
 * via the headless `filmcraft-scopes` + `filmcraft-color` Rust WASM engine.
 * Returns `null` if the WASM engine is still warming up so callers fall back seamlessly.
 */
export function renderScopeViaFilmcraftWasm(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  mode: ScopeMode,
  grade: ClipColorGrade,
): { width: number; height: number; rgba: Uint8ClampedArray } | null {
  const ex = cachedExports;
  if (!ex || srcW <= 0 || srcH <= 0) return null;

  const offset = grade.offset ?? { r: 0, g: 0, b: 0, y: 0 };
  const packedGrade = new Float32Array([
    grade.exposure,
    grade.contrast,
    grade.pivot ?? 50,
    grade.saturation,
    grade.vibrance ?? 0,
    grade.temperature,
    grade.tint,
    grade.whites ?? 0,
    grade.blacks ?? 0,
    grade.shadows,
    grade.highlights,
    grade.lift.r,
    grade.lift.g,
    grade.lift.b,
    grade.lift.y,
    grade.gamma.r,
    grade.gamma.g,
    grade.gamma.b,
    grade.gamma.y,
    grade.gain.r,
    grade.gain.g,
    grade.gain.b,
    grade.gain.y,
    offset.r,
    offset.g,
    offset.b,
    offset.y,
  ]);

  const pxPtr = ex.alloc(rgba.byteLength);
  const gradePtr = ex.alloc(packedGrade.byteLength);
  const dimsPtr = ex.alloc(8);

  try {
    new Uint8Array(ex.memory.buffer, pxPtr, rgba.byteLength).set(rgba);
    new Uint8Array(ex.memory.buffer, gradePtr, packedGrade.byteLength).set(
      new Uint8Array(packedGrade.buffer),
    );

    const outPtr = ex.render_scope_rgba(
      pxPtr,
      srcW,
      srcH,
      SCOPE_MODE_NUM[mode] ?? 0,
      gradePtr,
      dimsPtr,
    );
    const outLen = ex.last_buf_len();
    if (!outPtr || outLen === 0) return null;

    const dims = new Uint32Array(ex.memory.buffer, dimsPtr, 2);
    const outW = dims[0];
    const outH = dims[1];
    if (!outW || !outH || outLen < outW * outH * 4) return null;

    const copy = new Uint8ClampedArray(outW * outH * 4);
    copy.set(new Uint8Array(ex.memory.buffer, outPtr, outW * outH * 4));
    return { width: outW, height: outH, rgba: copy };
  } catch {
    return null;
  } finally {
    ex.dealloc(pxPtr, rgba.byteLength);
    ex.dealloc(gradePtr, packedGrade.byteLength);
    ex.dealloc(dimsPtr, 8);
  }
}

/**
 * Probes MP4/MOV (`filmcraft-isobmff`) and WebM/MKV (`filmcraft-matroska`)
 * container metadata in Rust WebAssembly.
 */
export async function probeMediaContainerViaWasm(
  bytes: Uint8Array,
): Promise<MediaContainerProbeResult | null> {
  if (!cachedExports) {
    await warmCutWasmEngine();
  }
  const ex = cachedExports;
  if (!ex || bytes.byteLength === 0) return null;

  const ptr = ex.alloc(bytes.byteLength);
  try {
    new Uint8Array(ex.memory.buffer, ptr, bytes.byteLength).set(bytes);
    const resPtr = ex.probe_media_container(ptr, bytes.byteLength);
    const resLen = ex.last_buf_len();
    if (!resPtr || resLen === 0) return null;
    const jsonText = new TextDecoder().decode(
      new Uint8Array(ex.memory.buffer, resPtr, resLen),
    );
    const parsed = JSON.parse(jsonText) as MediaContainerProbeResult;
    return parsed.ok ? parsed : null;
  } catch {
    return null;
  } finally {
    ex.dealloc(ptr, bytes.byteLength);
  }
}

/**
 * Validates and parses `.cube` / `.3dl` LUT files via `filmcraft-color` WASM.
 */
export async function parseCubeLutViaWasm(text: string): Promise<CubeLutInfoResult | null> {
  if (!cachedExports) {
    await warmCutWasmEngine();
  }
  const ex = cachedExports;
  if (!ex || !text) return null;

  const encoded = new TextEncoder().encode(text);
  const ptr = ex.alloc(encoded.byteLength);
  try {
    new Uint8Array(ex.memory.buffer, ptr, encoded.byteLength).set(encoded);
    const resPtr = ex.parse_cube_lut_info(ptr, encoded.byteLength);
    const resLen = ex.last_buf_len();
    if (!resPtr || resLen === 0) return null;
    const jsonText = new TextDecoder().decode(
      new Uint8Array(ex.memory.buffer, resPtr, resLen),
    );
    return JSON.parse(jsonText) as CubeLutInfoResult;
  } catch {
    return null;
  } finally {
    ex.dealloc(ptr, encoded.byteLength);
  }
}
