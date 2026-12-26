import {
  fetchWasmBinary,
  fetchWasmEngineManifest,
  type WasmEngineManifest,
} from '../lib/wasmLoader';

export interface InspectionFactRow {
  label: string;
  value: string;
}

export interface InspectionHexRow {
  offset: string;
  hex: string;
  ascii: string;
}

export interface CodeInspectionReport {
  engine: string;
  fileName: string;
  detectedKind: string;
  summary: string;
  confidence: 'observed' | 'derived' | 'inferred';
  sizeBytes: number;
  sizeLabel: string;
  sha256: string;
  entropyBitsPerByte: number;
  facts: InspectionFactRow[];
  limitations: string[];
  nativeDetails: Record<string, unknown> | null;
  hexPreview: InspectionHexRow[];
}

interface CodeInspectorExports {
  memory: WebAssembly.Memory;
  engine_version: () => number;
  alloc: (len: number) => number;
  dealloc: (ptr: number, len: number) => void;
  inspect_file: (
    namePtr: number,
    nameLen: number,
    dataPtr: number,
    dataLen: number,
  ) => number;
  last_result_len: () => number;
}

interface LoadedCodeInspector {
  exports: CodeInspectorExports;
  source: 'r2' | 'local';
  wasmBytes: number;
  version: number;
}

let cachedInspector: LoadedCodeInspector | null = null;
let inflightInspector: Promise<LoadedCodeInspector> | null = null;

async function fetchLocalCodeManifest(signal?: AbortSignal): Promise<WasmEngineManifest> {
  const res = await fetch('/wasm-local/code/v1/manifest.json', {
    credentials: 'same-origin',
    cache: 'no-cache',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Local code WASM manifest unavailable (${res.status})`);
  }
  const manifest = (await res.json()) as WasmEngineManifest;
  const rewrite = (url: string | null): string | null => {
    if (!url) return null;
    const idx = url.indexOf('/code/v1/');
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

export async function ensureCodeInspectorWasm(
  signal?: AbortSignal,
): Promise<LoadedCodeInspector> {
  if (cachedInspector) return cachedInspector;
  if (inflightInspector) return inflightInspector;

  inflightInspector = (async () => {
    let manifest: WasmEngineManifest;
    let source: 'r2' | 'local';
    try {
      manifest = await fetchWasmEngineManifest('code', 'v1', signal);
      source = 'r2';
    } catch {
      manifest = await fetchLocalCodeManifest(signal);
      source = 'local';
    }

    const wasmUrl = manifest.entry.wasmUrl;
    if (!wasmUrl) {
      throw new Error('Code inspector manifest is missing wasmUrl');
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
    const exports = instance.exports as unknown as CodeInspectorExports;

    const loaded: LoadedCodeInspector = {
      exports,
      source,
      wasmBytes: wasmBytes.byteLength,
      version: exports.engine_version(),
    };
    cachedInspector = loaded;
    return loaded;
  })();

  try {
    return await inflightInspector;
  } finally {
    inflightInspector = null;
  }
}

export async function inspectBytesWithWasm(
  fileName: string,
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<{
  report: CodeInspectionReport;
  source: 'r2' | 'local';
  wasmBytes: number;
}> {
  const { exports, source, wasmBytes } = await ensureCodeInspectorWasm(signal);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const nameBytes = encoder.encode(fileName || 'untitled.bin');
  const namePtr = exports.alloc(nameBytes.byteLength);
  const dataPtr = exports.alloc(Math.max(1, bytes.byteLength));

  try {
    new Uint8Array(exports.memory.buffer, namePtr, nameBytes.byteLength).set(nameBytes);
    if (bytes.byteLength > 0) {
      new Uint8Array(exports.memory.buffer, dataPtr, bytes.byteLength).set(bytes);
    }

    const resultPtr = exports.inspect_file(
      namePtr,
      nameBytes.byteLength,
      dataPtr,
      bytes.byteLength,
    );
    const resultLen = exports.last_result_len();
    const jsonBytes = new Uint8Array(exports.memory.buffer, resultPtr, resultLen);
    const report = JSON.parse(decoder.decode(jsonBytes)) as CodeInspectionReport;

    return { report, source, wasmBytes };
  } finally {
    exports.dealloc(namePtr, nameBytes.byteLength);
    exports.dealloc(dataPtr, Math.max(1, bytes.byteLength));
  }
}
