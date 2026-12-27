/**
 * Shared COOP/COEP-safe client loader for R2-hosted Gleedwave Studio WASM engines.
 *
 * All heavy Rust WASM modules (>25 MiB raw or multi-MiB codecs/DSP/paint engines)
 * live on Cloudflare R2 (`https://templates.gleedwave.ai/wasm/` or the companion
 * Worker routes `/api/r2/wasm/*` and `/wasm-embed/*`) instead of `dist/`.
 */

export type WasmEngineId =
  | 'audio'
  | 'stage'
  | 'code'
  | 'cut'
  | 'cut-full'
  | 'audio-full';

export interface WasmAssetEntry {
  path: string;
  url: string;
  key: string;
  bytes: number;
  mib: number;
  sha256: string;
  contentType: string;
  cacheControl: string;
  isWasm: boolean;
  gzipEmbedded: boolean;
  exceedsCfWorkers25MiB: boolean;
}

export interface WasmEngineManifest {
  schemaVersion: number;
  engine: WasmEngineId;
  name: string;
  route: string;
  mode: 'headless-worker' | 'embedded-canvas';
  version: string;
  sourceOrigin: string;
  upstream: {
    repository: string;
    license: string;
    noticeUrl: string;
  };
  generatedAt: string;
  entry: {
    wasmUrl: string | null;
    wasmBytes: number;
    wasmSha256: string | null;
    gzipEmbedded: boolean;
    jsUrl: string | null;
    htmlUrl: string | null;
    workletUrl: string | null;
  };
  files: WasmAssetEntry[];
}

export interface WasmDownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
}

export interface WasmEnvironmentCapabilities {
  crossOriginIsolated: boolean;
  hasSharedArrayBuffer: boolean;
  hasDecompressionStream: boolean;
  hasWebGpu: boolean;
  hasWebCodecs: boolean;
  hasAudioWorklet: boolean;
}

const DEFAULT_WASM_R2_BASE = 'https://templates.gleedwave.ai/wasm';

/**
 * Returns the configured R2 base URL for WASM engine assets (CORS + CORP: cross-origin).
 */
export function getWasmBaseUrl(): string {
  const configured = (import.meta.env.VITE_WASM_BASE_URL as string | undefined)?.trim();
  return (configured || DEFAULT_WASM_R2_BASE).replace(/\/+$/, '');
}

/**
 * Returns the same-origin COEP-compliant embed base URL for iframe-mounted WASM apps
 * (e.g., Gleedwave Stage 3D Texture Paint overlay served through `/wasm-embed/`).
 */
export function getWasmEmbedBaseUrl(): string {
  const configured = (import.meta.env.VITE_WASM_EMBED_BASE_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return '/wasm-embed';
}

/**
 * Probes browser isolation and WebAssembly/WebGPU/WebCodecs capabilities.
 */
export function probeWasmCapabilities(): WasmEnvironmentCapabilities {
  const hasWindow = typeof window !== 'undefined';
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { gpu?: unknown }) : null;
  return {
    crossOriginIsolated: hasWindow && Boolean(window.crossOriginIsolated),
    hasSharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    hasDecompressionStream: typeof DecompressionStream !== 'undefined',
    hasWebGpu: Boolean(nav?.gpu),
    hasWebCodecs: typeof VideoDecoder !== 'undefined',
    hasAudioWorklet:
      typeof AudioContext !== 'undefined' &&
      'audioWorklet' in AudioContext.prototype,
  };
}

/**
 * Fetches an engine's versioned R2 manifest with COEP-safe CORS settings.
 */
export async function fetchWasmEngineManifest(
  engine: WasmEngineId,
  version = 'v1',
  signal?: AbortSignal,
): Promise<WasmEngineManifest> {
  const url = `${getWasmBaseUrl()}/${engine}/${version}/manifest.json`;
  const res = await fetch(url, {
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-cache',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${engine} WASM manifest (${res.status} ${res.statusText})`);
  }
  return (await res.json()) as WasmEngineManifest;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser lacks DecompressionStream("gzip") required for compressed WASM.');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Downloads a WASM binary from R2 under COEP: require-corp, tracking progress,
 * optionally verifying SHA-256 of the downloaded payload, and transparently
 * decompressing Trunk-style pre-gzipped `.wasm` payloads.
 */
export async function fetchWasmBinary(
  url: string,
  options: {
    gzipEmbedded?: boolean;
    expectedSha256?: string | null;
    totalBytesHint?: number;
    onProgress?: (progress: WasmDownloadProgress) => void;
    signal?: AbortSignal;
  } = {},
): Promise<Uint8Array> {
  const res = await fetch(url, {
    mode: 'cors',
    credentials: 'omit',
    signal: options.signal,
  });
  if (!res.ok) {
    throw new Error(`WASM download failed (${res.status} ${res.statusText}): ${url}`);
  }

  const headerTotal = Number(res.headers.get('Content-Length') || 0);
  const totalBytes = headerTotal || options.totalBytesHint || 0;

  let rawBytes: Uint8Array;
  if (res.body && options.onProgress) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        options.onProgress({
          loadedBytes,
          totalBytes,
          percent: totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : null,
        });
      }
    }

    rawBytes = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      rawBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    rawBytes = new Uint8Array(await res.arrayBuffer());
    options.onProgress?.({
      loadedBytes: rawBytes.byteLength,
      totalBytes: totalBytes || rawBytes.byteLength,
      percent: 100,
    });
  }

  if (options.expectedSha256 && typeof crypto !== 'undefined' && crypto.subtle) {
    const actual = await computeSha256Hex(rawBytes);
    if (actual !== options.expectedSha256.toLowerCase()) {
      throw new Error(`WASM integrity check failed for ${url} (SHA-256 mismatch).`);
    }
  }

  // Detect gzip magic bytes (0x1f 0x8b) in case the payload is pre-gzipped in-place.
  const isGzip =
    options.gzipEmbedded ||
    (rawBytes.byteLength >= 2 && rawBytes[0] === 0x1f && rawBytes[1] === 0x8b);

  return isGzip ? gunzipBytes(rawBytes) : rawBytes;
}

/**
 * Instantiates a headless WASM module from an R2 engine manifest.
 */
export async function instantiateWasmEngine(
  manifest: WasmEngineManifest,
  imports: WebAssembly.Imports = {},
  options: {
    verifyIntegrity?: boolean;
    onProgress?: (progress: WasmDownloadProgress) => void;
    signal?: AbortSignal;
  } = {},
): Promise<WebAssembly.WebAssemblyInstantiatedSource> {
  const { wasmUrl, wasmBytes, wasmSha256, gzipEmbedded } = manifest.entry;
  if (!wasmUrl) {
    throw new Error(`Manifest for "${manifest.engine}" has no entry.wasmUrl.`);
  }

  const bytes = await fetchWasmBinary(wasmUrl, {
    gzipEmbedded,
    expectedSha256: options.verifyIntegrity ? wasmSha256 : null,
    totalBytesHint: wasmBytes,
    onProgress: options.onProgress,
    signal: options.signal,
  });

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return WebAssembly.instantiate(copy.buffer, imports);
}

/**
 * Fetches an external R2 JavaScript worker or AudioWorklet script under CORS
 * and wraps it in a same-origin `Blob` URL so `new Worker(...)` and
 * `audioContext.audioWorklet.addModule(...)` always succeed under COEP: require-corp.
 *
 * Caller is responsible for revoking the returned URL via `URL.revokeObjectURL`.
 */
export async function createCoepSafeScriptBlobUrl(
  scriptUrl: string,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch(scriptUrl, {
    mode: 'cors',
    credentials: 'omit',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Failed to load worker script (${res.status}): ${scriptUrl}`);
  }
  const source = await res.text();
  const blob = new Blob([source], { type: 'text/javascript; charset=utf-8' });
  return URL.createObjectURL(blob);
}
