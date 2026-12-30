/**
 * Lightweight browser memory helpers for large photo batches (100–1,000+ files).
 *
 * - Keeps inactive imported photos as lightweight `File` handles + on-demand
 *   <= 240px JPEG blob thumbnails (~6–12 KB each).
 * - Immediately closes `ImageBitmap` instances and revokes unused `blob:` URLs
 *   so only the single active editing photo is decoded at full resolution.
 */

export const MAX_FILMSTRIP_THUMB_EDGE = 240;

export function revokeManagedBlobUrl(url?: string | null): void {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore already-revoked URLs
    }
  }
}

export async function readImageDimensions(
  url: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      resolve({
        width: Math.max(1, img.naturalWidth || img.width || 1),
        height: Math.max(1, img.naturalHeight || img.height || 1),
      });
    };
    img.onerror = () => reject(new Error('Unable to decode image dimensions.'));
    img.src = url;
  });
}

/**
 * Generates a compact <= 240px JPEG blob thumbnail URL for a `File` on demand,
 * immediately releasing any full-resolution decoded bitmap.
 */
export async function createSmallThumbnailUrl(
  file: File,
  maxEdge = MAX_FILMSTRIP_THUMB_EDGE,
): Promise<{ thumbUrl: string; width: number; height: number }> {
  let srcW = 1;
  let srcH = 1;
  let bitmap: ImageBitmap | null = null;
  let tempUrl: string | null = null;
  let imgEl: HTMLImageElement | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      srcW = Math.max(1, bitmap.width);
      srcH = Math.max(1, bitmap.height);
    } else {
      tempUrl = URL.createObjectURL(file);
      const dims = await readImageDimensions(tempUrl);
      srcW = dims.width;
      srcH = dims.height;
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('Failed to load image for thumbnail.'));
        im.src = tempUrl!;
      });
    }

    const longEdge = Math.max(srcW, srcH, 1);
    const scale = longEdge > maxEdge ? maxEdge / longEdge : 1;
    const tw = Math.max(1, Math.round(srcW * scale));
    const th = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D context unavailable for thumbnail generation.');
    }

    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, tw, th);
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, tw, th);
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.78),
    );
    // Shrink canvas buffer immediately
    canvas.width = 0;
    canvas.height = 0;

    if (!blob) {
      throw new Error('Failed to encode thumbnail blob.');
    }

    return {
      thumbUrl: URL.createObjectURL(blob),
      width: srcW,
      height: srcH,
    };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // Ignore
      }
    }
    if (tempUrl) {
      revokeManagedBlobUrl(tempUrl);
    }
  }
}

/**
 * Creates a clean display title from an uploaded filename (strips extension).
 */
export function titleFromFilename(filename: string, fallback = 'Untitled Photo'): string {
  const cleaned = filename.replace(/\.[^.]+$/, '').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 60) : fallback;
}
