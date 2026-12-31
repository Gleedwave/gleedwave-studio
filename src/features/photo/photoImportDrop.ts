import { createSmallThumbnailUrl, revokeManagedBlobUrl } from './batchPhotoMemory';

const RAW_PHOTO_EXT_RE = /\.(dng|cr3|cr2|arw|nef|raf|orf|rw2)$/i;
const SUPPORTED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|svg|dng|cr3|cr2|arw|nef|raf|orf|rw2)$/i;
const IGNORED_SYSTEM_FILES = new Set(['thumbs.db', 'desktop.ini', '.ds_store']);

export function isRawPhotoFile(file: File): boolean {
  if (!file || !file.name) return false;
  return RAW_PHOTO_EXT_RE.test(file.name);
}

interface WebkitFileSystemEntry {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly name: string;
}

interface WebkitFileSystemFileEntry extends WebkitFileSystemEntry {
  file(
    successCallback: (file: File) => void,
    errorCallback?: (err: DOMException) => void,
  ): void;
}

interface WebkitFileSystemDirectoryReader {
  readEntries(
    successCallback: (entries: WebkitFileSystemEntry[]) => void,
    errorCallback?: (err: DOMException) => void,
  ): void;
}

interface WebkitFileSystemDirectoryEntry extends WebkitFileSystemEntry {
  createReader(): WebkitFileSystemDirectoryReader;
}

type DataTransferItemWithEntry = {
  readonly kind: string;
  webkitGetAsEntry?: () => WebkitFileSystemEntry | null;
};

export function isIgnoredSystemOrHiddenName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (trimmed.startsWith('.') || lower === '__macosx') return true;
  return IGNORED_SYSTEM_FILES.has(lower);
}

export function isSupportedImportImageFile(file: File): boolean {
  if (!file || !file.name) return false;
  if (isIgnoredSystemOrHiddenName(file.name)) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return SUPPORTED_IMAGE_EXT_RE.test(file.name);
}

/**
 * Returns true only when the drag payload contains OS/browser files
 * so normal UI/Konva dragging is never hijacked.
 */
export function hasFileDragPayload(dataTransfer: DataTransfer | null | undefined): boolean {
  if (!dataTransfer) return false;
  const types = dataTransfer.types;
  if (!types) return false;
  for (let i = 0; i < types.length; i += 1) {
    if (types[i] === 'Files') return true;
  }
  return false;
}

function readAllDirectoryEntries(
  dirEntry: WebkitFileSystemDirectoryEntry,
): Promise<WebkitFileSystemEntry[]> {
  return new Promise((resolve) => {
    const reader = dirEntry.createReader();
    const collected: WebkitFileSystemEntry[] = [];

    const readNextBatch = () => {
      try {
        reader.readEntries(
          (batch) => {
            if (!batch || batch.length === 0) {
              resolve(collected);
              return;
            }
            for (const entry of batch) {
              collected.push(entry);
            }
            readNextBatch();
          },
          () => resolve(collected),
        );
      } catch {
        resolve(collected);
      }
    };

    readNextBatch();
  });
}

function readFileEntry(fileEntry: WebkitFileSystemFileEntry): Promise<File | null> {
  return new Promise((resolve) => {
    try {
      fileEntry.file(
        (file) => resolve(file),
        () => resolve(null),
      );
    } catch {
      resolve(null);
    }
  });
}

async function collectFilesFromEntry(
  entry: WebkitFileSystemEntry,
  out: File[],
  depth = 0,
): Promise<void> {
  if (!entry || depth > 12) return;
  if (isIgnoredSystemOrHiddenName(entry.name)) return;

  if (entry.isFile) {
    const file = await readFileEntry(entry as WebkitFileSystemFileEntry);
    if (file && isSupportedImportImageFile(file)) {
      out.push(file);
    }
    return;
  }

  if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry as WebkitFileSystemDirectoryEntry);
    for (const child of children) {
      await collectFilesFromEntry(child, out, depth + 1);
    }
  }
}

/**
 * Extracts supported image files from a drop event's DataTransfer,
 * recursively traversing dropped folders via webkitGetAsEntry() when available.
 */
export async function extractImageFilesFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined,
): Promise<File[]> {
  if (!dataTransfer) return [];

  const collected: File[] = [];
  const items = dataTransfer.items;

  if (items && items.length > 0) {
    const entries: WebkitFileSystemEntry[] = [];
    let usedEntries = false;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i] as DataTransferItemWithEntry;
      if (item.kind !== 'file') continue;
      if (typeof item.webkitGetAsEntry === 'function') {
        const entry = item.webkitGetAsEntry();
        if (entry) {
          usedEntries = true;
          entries.push(entry);
        }
      }
    }

    if (usedEntries && entries.length > 0) {
      for (const entry of entries) {
        await collectFilesFromEntry(entry, collected, 0);
      }
      if (collected.length > 0) {
        return collected;
      }
    }
  }

  // Fallback for browsers or synthetic drop events without webkitGetAsEntry
  const fallbackFiles = Array.from(dataTransfer.files ?? []);
  return fallbackFiles.filter(isSupportedImportImageFile);
}

export function getFileDuplicateKey(file: { name: string; size: number }): string {
  return `${file.name.trim().toLowerCase()}::${file.size}`;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export interface GeneratedThumbInfo {
  thumbUrl: string;
  width: number;
  height: number;
}

/**
 * Lazily decodes camera RAW/DNG files (.DNG, .CR3, .ARW, .NEF, etc.) via `./rawDecoder`
 * (embedded JPEG preview extraction / libraw-wasm hook). Non-RAW files return unchanged
 * with zero dynamic import overhead.
 */
export async function decodeFileIfRaw(file: File): Promise<File> {
  if (!isRawPhotoFile(file)) return file;
  const { decodeRawPhotoToFile } = await import('./rawDecoder');
  const decoded = await decodeRawPhotoToFile(file);
  return decoded ? decoded.file : file;
}

/**
 * Generates <=240px thumbnails asynchronously in small concurrent batches (default 5)
 * so importing 100–1,000+ photos never freezes the UI or spikes mobile Safari RAM.
 */
export async function runBatchedThumbnailQueue(
  files: File[],
  onThumbReady: (file: File, result: GeneratedThumbInfo | null) => void,
  options?: {
    concurrency?: number;
    maxEdge?: number;
    signal?: AbortSignal;
  },
): Promise<void> {
  const concurrency = Math.max(1, Math.min(options?.concurrency ?? 5, 6));
  const maxEdge = options?.maxEdge ?? 240;
  const signal = options?.signal;
  if (files.length === 0 || signal?.aborted) return;

  let cursor = 0;

  const worker = async () => {
    while (cursor < files.length) {
      if (signal?.aborted) return;
      const idx = cursor;
      cursor += 1;
      const file = files[idx];
      if (!file) continue;

      try {
        const renderableFile = isRawPhotoFile(file) ? await decodeFileIfRaw(file) : file;
        const result = await createSmallThumbnailUrl(renderableFile, maxEdge);
        if (signal?.aborted) {
          revokeManagedBlobUrl(result.thumbUrl);
          return;
        }
        onThumbReady(file, result);
      } catch {
        if (signal?.aborted) return;
        onThumbReady(file, null);
      }
    }
  };

  const workerCount = Math.min(concurrency, files.length);
  const runners: Promise<void>[] = [];
  for (let i = 0; i < workerCount; i += 1) {
    runners.push(worker());
  }
  await Promise.all(runners);
}
