/**
 * Smart subject-centered Auto-Reframe analyzer for Gleedwave Cut.
 * Samples the active video/image frame on a tiny 64×36 canvas, computes
 * edge/gradient energy weighted with upper-center subject bias, and returns
 * a focal point (x%, y%) for clean framing across 21:9, 16:9, 1:1, 4:5, 9:16.
 */
export function computeSmartReframeFocus(
  source: HTMLVideoElement | HTMLImageElement | null,
): { x: number; y: number } {
  const fallback = { x: 50, y: 44 };
  if (!source || typeof document === 'undefined') return fallback;

  try {
    const isVideo = source instanceof HTMLVideoElement;
    const ready = isVideo
      ? source.readyState >= 2 && source.videoWidth > 0
      : source.complete && source.naturalWidth > 0;
    if (!ready) return fallback;

    const W = 64;
    const H = 36;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;
    ctx.drawImage(source, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;

    let sumW = 0;
    let sumX = 0;
    let sumY = 0;

    const luma = (x: number, y: number) => {
      const i = (y * W + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };

    for (let y = 1; y < H - 1; y += 1) {
      for (let x = 1; x < W - 1; x += 1) {
        const gx = Math.abs(luma(x + 1, y) - luma(x - 1, y));
        const gy = Math.abs(luma(x, y + 1) - luma(x, y - 1));
        const edge = gx + gy;
        if (edge < 14) continue;
        // Gentle Gaussian bias toward center-x and upper-mid-y (faces / subjects)
        const nx = x / W - 0.5;
        const ny = y / H - 0.44;
        const prior = Math.exp(-(nx * nx * 3.5 + ny * ny * 3.5));
        const weight = edge * (0.35 + 0.65 * prior);
        sumW += weight;
        sumX += x * weight;
        sumY += y * weight;
      }
    }

    if (sumW < 1) return fallback;
    const fx = Math.round(Math.max(18, Math.min(82, (sumX / sumW / W) * 100)));
    const fy = Math.round(Math.max(18, Math.min(82, (sumY / sumW / H) * 100)));
    return { x: fx, y: fy };
  } catch {
    return fallback;
  }
}
