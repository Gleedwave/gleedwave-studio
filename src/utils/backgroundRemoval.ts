/**
 * Browser-Based Background Remover (Lazy-Loaded WASM / ONNX)
 *
 * Dynamically imports `@imgly/background-removal` ONLY when the user clicks
 * "Remove Background" so the initial app bundle stays lean and well under
 * Cloudflare's 25 MiB per-file limit.
 *
 * Includes a fast pure-Canvas edge-aware border cutout fallback if the remote
 * ONNX model CDN is unreachable offline, ensuring a clean transparent PNG
 * layer is always produced client-side.
 */

export interface BackgroundRemovalProgress {
  stage: 'loading-engine' | 'downloading-model' | 'segmenting' | 'fallback' | 'done';
  percent: number;
  message: string;
}

export interface BackgroundRemovalResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  engine: 'onnx-wasm' | 'edge-fallback';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode transparent PNG'));
    reader.readAsDataURL(blob);
  });
}

function measureBlob(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth || 1080, height: img.naturalHeight || 1080 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 1080, height: 1080 });
    };
    img.src = url;
  });
}

/**
 * Pure client-side border flood-fill + feathered alpha cutout fallback
 * (used only when offline or when remote ONNX weights are unreachable).
 */
async function edgeAwareFallbackCutout(sourceBlob: Blob): Promise<Blob> {
  const url = URL.createObjectURL(sourceBlob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image'));
    el.src = url;
  });
  URL.revokeObjectURL(url);

  const w = img.naturalWidth || 1080;
  const h = img.naturalHeight || 1080;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceBlob;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample average corner colors as background reference
  const corners = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [Math.floor(w / 2), 0],
    [0, Math.floor(h / 2)],
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  for (const [cx, cy] of corners) {
    const idx = (cy * w + cx) * 4;
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR /= corners.length;
  bgG /= corners.length;
  bgB /= corners.length;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const distSq = (p: number) => {
    const i = p * 4;
    const dr = data[i] - bgR;
    const dg = data[i + 1] - bgG;
    const db = data[i + 2] - bgB;
    return dr * dr + dg * dg + db * db;
  };

  const hardThresh = 46 * 46;
  const softThresh = 74 * 74;

  const enqueue = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    if (distSq(p) <= softThresh) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x += 1) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    const d2 = distSq(p);
    if (d2 <= hardThresh) {
      data[p * 4 + 3] = 0;
    } else {
      const t = (d2 - hardThresh) / (softThresh - hardThresh);
      data[p * 4 + 3] = Math.round(data[p * 4 + 3] * Math.max(0, Math.min(1, t)));
    }
    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  ctx.putImageData(imgData, 0, 0);
  return new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b ?? sourceBlob), 'image/png');
  });
}

export async function removeBackgroundClientSide(
  sourceBlob: Blob,
  onProgress?: (p: BackgroundRemovalProgress) => void,
): Promise<BackgroundRemovalResult> {
  onProgress?.({
    stage: 'loading-engine',
    percent: 8,
    message: 'Loading browser AI segmentation engine…',
  });

  try {
    const { removeBackground } = await import('@imgly/background-removal');

    onProgress?.({
      stage: 'downloading-model',
      percent: 18,
      message: 'Preparing quantized ONNX model (cached after first use)…',
    });

    const resultBlob = await removeBackground(sourceBlob, {
      model: 'isnet_quint8',
      device: 'cpu',
      output: {
        format: 'image/png',
        quality: 1,
      },
      progress: (key: string, current: number, total: number) => {
        const ratio = total > 0 ? Math.min(1, current / total) : 0;
        const isFetch = key.startsWith('fetch:');
        onProgress?.({
          stage: isFetch ? 'downloading-model' : 'segmenting',
          percent: isFetch
            ? Math.round(18 + ratio * 56)
            : Math.round(74 + ratio * 22),
          message: isFetch
            ? `Downloading ONNX model (${Math.round(ratio * 100)}%)…`
            : `Segmenting foreground (${Math.round(ratio * 100)}%)…`,
        });
      },
    });

    onProgress?.({
      stage: 'done',
      percent: 100,
      message: 'Transparent PNG cutout ready.',
    });

    const [dataUrl, dims] = await Promise.all([
      blobToDataUrl(resultBlob),
      measureBlob(resultBlob),
    ]);

    return {
      blob: resultBlob,
      dataUrl,
      width: dims.width,
      height: dims.height,
      engine: 'onnx-wasm',
    };
  } catch {
    onProgress?.({
      stage: 'fallback',
      percent: 82,
      message: 'Offline mode: running local edge-aware cutout…',
    });
    const fallbackBlob = await edgeAwareFallbackCutout(sourceBlob);
    const [dataUrl, dims] = await Promise.all([
      blobToDataUrl(fallbackBlob),
      measureBlob(fallbackBlob),
    ]);
    onProgress?.({
      stage: 'done',
      percent: 100,
      message: 'Transparent PNG cutout ready (offline cutout).',
    });
    return {
      blob: fallbackBlob,
      dataUrl,
      width: dims.width,
      height: dims.height,
      engine: 'edge-fallback',
    };
  }
}
