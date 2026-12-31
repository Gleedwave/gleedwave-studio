/**
 * Lazy WASM / Embedded-Preview RAW & DNG Decoder Hook (`rawDecoder.ts`).
 *
 * Strictly lazy-loaded ONLY when a user drops/imports a camera RAW file
 * (`.DNG`, `.CR3`, `.ARW`, `.NEF`, `.RAF`, `.ORF`, `.RW2`).
 *
 * Strategy:
 *  1. Optional `libraw-wasm` hook if registered on `globalThis.__GLEEDWAVE_LIBRAW_DECODE__`.
 *  2. Fast zero-dependency binary scanner that locates embedded full-size JPEG previews
 *     (`0xFF 0xD8` SOI ... `0xFF 0xD9` EOI) inside TIFF/EXIF/ISOBMFF RAW containers and
 *     selects the largest valid JPEG segment so photographers get instant preview & editing
 *     without broken-image placeholders.
 */

export interface DecodedRawResult {
  /** Browser-renderable JPEG File (preserving original filename stem) */
  file: File;
  /** Original RAW format extension (e.g. 'DNG', 'CR3', 'ARW', 'NEF') */
  rawFormat: string;
  /** 'libraw-wasm' | 'embedded-jpeg' */
  method: 'libraw-wasm' | 'embedded-jpeg';
}

type GlobalLibRawHook = (
  buffer: ArrayBuffer,
  filename: string,
) => Promise<Blob | null>;

/**
 * Scan a RAW binary buffer for embedded JPEG streams (SOI 0xFF 0xD8 .. EOI 0xFF 0xD9)
 * and return the largest valid JPEG blob (camera RAWs embed both a tiny 160px thumbnail
 * and a large 1600px-full-res JPEG preview; picking the largest gives crisp editing quality).
 */
function extractLargestEmbeddedJpeg(bytes: Uint8Array): Uint8Array | null {
  const len = bytes.length;
  if (len < 128) return null;

  let bestStart = -1;
  let bestEnd = -1;
  let bestSize = 0;

  let i = 0;
  while (i < len - 4) {
    // Look for JPEG SOI (0xFF 0xD8) followed by a valid marker (0xFF 0xE0..0xFE or 0xDB/0xC0/0xC4)
    if (
      bytes[i] === 0xff &&
      bytes[i + 1] === 0xd8 &&
      bytes[i + 2] === 0xff &&
      bytes[i + 3] >= 0xc0 &&
      bytes[i + 3] <= 0xfe
    ) {
      const start = i;
      // Find matching EOI (0xFF 0xD9)
      let j = start + 4;
      let foundEnd = -1;
      // Cap single preview scan to 25 MB to prevent pathological loops
      const scanLimit = Math.min(len - 1, start + 25 * 1024 * 1024);
      while (j < scanLimit) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          foundEnd = j + 2;
          // Keep scanning briefly if another EOI follows only if size is tiny, otherwise accept
          if (foundEnd - start >= 2048) break;
        }
        j++;
      }
      if (foundEnd > start) {
        const size = foundEnd - start;
        if (size > bestSize) {
          bestSize = size;
          bestStart = start;
          bestEnd = foundEnd;
        }
        i = foundEnd;
        continue;
      }
    }
    i++;
  }

  if (bestStart >= 0 && bestEnd > bestStart && bestSize >= 512) {
    return bytes.slice(bestStart, bestEnd);
  }
  return null;
}

export async function decodeRawPhotoToFile(rawFile: File): Promise<DecodedRawResult | null> {
  const extMatch = rawFile.name.match(/\.([a-z0-9]+)$/i);
  const rawFormat = extMatch ? extMatch[1].toUpperCase() : 'RAW';
  const buf = await rawFile.arrayBuffer();

  // 1. Optional libraw-wasm hook (when/if bundled in future)
  const librawHook = (globalThis as { __GLEEDWAVE_LIBRAW_DECODE__?: GlobalLibRawHook })
    .__GLEEDWAVE_LIBRAW_DECODE__;
  if (typeof librawHook === 'function') {
    try {
      const decodedBlob = await librawHook(buf, rawFile.name);
      if (decodedBlob && decodedBlob.size > 0) {
        return {
          file: new File([decodedBlob], rawFile.name, {
            type: decodedBlob.type || 'image/jpeg',
            lastModified: rawFile.lastModified,
          }),
          rawFormat,
          method: 'libraw-wasm',
        };
      }
    } catch {
      // Fall through to embedded JPEG preview extractor
    }
  }

  // 2. Built-in zero-dependency embedded JPEG preview extraction
  const jpegBytes = extractLargestEmbeddedJpeg(new Uint8Array(buf));
  if (!jpegBytes) return null;

  const previewFile = new File([jpegBytes as BlobPart], rawFile.name, {
    type: 'image/jpeg',
    lastModified: rawFile.lastModified,
  });
  return {
    file: previewFile,
    rawFormat,
    method: 'embedded-jpeg',
  };
}
