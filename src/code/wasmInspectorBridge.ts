/**
 * Pure browser-native binary & file inspector for Gleedwave Code.
 * Uses Web Crypto (SHA-256), Shannon entropy analysis, magic-byte signatures,
 * and hex/ASCII dumps with zero external WASM dependencies.
 */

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

interface LoadedCodeInspector {
  source: 'native';
  wasmBytes: number;
  version: number;
}

export async function ensureCodeInspectorWasm(
  _signal?: AbortSignal,
): Promise<LoadedCodeInspector> {
  return { source: 'native', wasmBytes: 0, version: 1 };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function computeEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const freq = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i += 1) {
    freq[bytes[i]] += 1;
  }
  let h = 0;
  const n = bytes.length;
  for (let i = 0; i < 256; i += 1) {
    if (freq[i] === 0) continue;
    const p = freq[i] / n;
    h -= p * Math.log2(p);
  }
  return Math.round(h * 1000) / 1000;
}

function detectFileKind(fileName: string, bytes: Uint8Array): { kind: string; summary: string } {
  const b0 = bytes[0] ?? 0;
  const b1 = bytes[1] ?? 0;
  const b2 = bytes[2] ?? 0;
  const b3 = bytes[3] ?? 0;
  if (bytes.length >= 4 && b0 === 0x00 && b1 === 0x61 && b2 === 0x73 && b3 === 0x6d) {
    return { kind: 'WebAssembly Binary (.wasm)', summary: 'Valid WebAssembly module magic header (\\0asm).' };
  }
  if (bytes.length >= 4 && b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47) {
    return { kind: 'PNG Image', summary: 'Portable Network Graphics image container.' };
  }
  if (bytes.length >= 3 && b0 === 0xff && b1 === 0xd8 && b2 === 0xff) {
    return { kind: 'JPEG Image', summary: 'JPEG/JFIF compressed raster image.' };
  }
  if (bytes.length >= 4 && b0 === 0x50 && b1 === 0x4b && b2 === 0x03 && b3 === 0x04) {
    return { kind: 'ZIP Archive', summary: 'PKZIP archive container.' };
  }
  if (bytes.length >= 4 && b0 === 0x25 && b1 === 0x50 && b2 === 0x44 && b3 === 0x46) {
    return { kind: 'PDF Document', summary: 'Portable Document Format header (%PDF).' };
  }
  if (bytes.length >= 4 && b0 === 0x7f && b1 === 0x45 && b2 === 0x4c && b3 === 0x46) {
    return { kind: 'ELF Executable', summary: 'Unix/Linux Executable and Linkable Format binary.' };
  }
  if (bytes.length >= 4 && b0 === 0x67 && b1 === 0x6c && b2 === 0x54 && b3 === 0x46) {
    return { kind: 'glTF Binary (.glb)', summary: 'Khronos binary glTF 3D scene container.' };
  }
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
    return { kind: 'JavaScript / TypeScript Source', summary: `UTF-8 source file (.${ext}).` };
  }
  if (['json', 'jsonc'].includes(ext)) {
    return { kind: 'JSON Data', summary: 'Structured JSON text document.' };
  }
  if (['html', 'css', 'svg', 'xml', 'md', 'txt'].includes(ext)) {
    return { kind: `Text / Markup (.${ext})`, summary: `UTF-8 text document (.${ext}).` };
  }
  return { kind: 'Binary / Generic File', summary: 'Inspectable byte stream analyzed via native browser engine.' };
}

function buildHexPreview(bytes: Uint8Array, maxBytes = 256): InspectionHexRow[] {
  const limit = Math.min(bytes.length, maxBytes);
  const rows: InspectionHexRow[] = [];
  for (let offset = 0; offset < limit; offset += 16) {
    const slice = bytes.subarray(offset, Math.min(offset + 16, limit));
    const hex = Array.from(slice)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    const ascii = Array.from(slice)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    rows.push({
      offset: offset.toString(16).padStart(8, '0'),
      hex,
      ascii,
    });
  }
  return rows;
}

export async function inspectBytesWithWasm(
  fileName: string,
  bytes: Uint8Array,
  _signal?: AbortSignal,
): Promise<{
  report: CodeInspectionReport;
  source: 'native';
  wasmBytes: number;
  version: number;
}> {
  let sha256 = 'unavailable';
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
    sha256 = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    // Fallback if crypto.subtle unavailable
  }

  const entropy = computeEntropy(bytes);
  const { kind, summary } = detectFileKind(fileName, bytes);
  const sizeLabel = formatBytes(bytes.byteLength);

  const report: CodeInspectionReport = {
    engine: 'gleedwave-native-inspector',
    fileName,
    detectedKind: kind,
    summary,
    confidence: 'observed',
    sizeBytes: bytes.byteLength,
    sizeLabel,
    sha256,
    entropyBitsPerByte: entropy,
    facts: [
      { label: 'File Name', value: fileName },
      { label: 'Detected Format', value: kind },
      { label: 'Size', value: `${sizeLabel} (${bytes.byteLength.toLocaleString()} bytes)` },
      { label: 'Shannon Entropy', value: `${entropy.toFixed(3)} bits/byte` },
      { label: 'SHA-256', value: sha256.slice(0, 16) + '…' },
    ],
    limitations: [],
    nativeDetails: {
      magicHex: Array.from(bytes.subarray(0, 8))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join(' '),
    },
    hexPreview: buildHexPreview(bytes, 256),
  };

  return {
    report,
    source: 'native',
    wasmBytes: 0,
    version: 1,
  };
}
