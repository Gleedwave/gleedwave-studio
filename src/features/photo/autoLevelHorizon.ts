/**
 * Fast client-side Auto-Level Horizon angle estimator (zero AI models).
 *
 * Downsamples the active photo to <= 320px, computes Sobel gradients, and builds
 * a weighted orientation histogram around near-horizontal (0 deg) and near-vertical
 * (90 deg) edges within +/-15 deg to detect dominant horizon/architectural tilt.
 */

export interface HorizonEstimateResult {
  /** Recommended straightening rotation in degrees (-15..+15) to level the photo */
  angleDeg: number;
  /** Confidence 0..1 */
  confidence: number;
}

export function estimateHorizonAngleDeg(
  source: HTMLCanvasElement | HTMLImageElement,
): HorizonEstimateResult {
  const natW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const natH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (!natW || !natH) return { angleDeg: 0, confidence: 0 };

  const maxSide = 320;
  const scale = Math.min(1, maxSide / Math.max(natW, natH));
  const w = Math.max(32, Math.round(natW * scale));
  const h = Math.max(32, Math.round(natH * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { angleDeg: 0, confidence: 0 };
  ctx.drawImage(source, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  work.width = 0;
  work.height = 0;

  // Grayscale luminance buffer
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const oi = i * 4;
    lum[i] = 0.299 * data[oi] + 0.587 * data[oi + 1] + 0.114 * data[oi + 2];
  }

  // Histogram over [-15.0, +15.0] degrees in 0.25-degree bins (121 bins)
  const MAX_ANGLE = 15;
  const BIN_STEP = 0.25;
  const BIN_COUNT = Math.round((MAX_ANGLE * 2) / BIN_STEP) + 1;
  const hist = new Float32Array(BIN_COUNT);
  let totalEdgeEnergy = 0;
  let candidateEnergy = 0;

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      // 3x3 Sobel
      const gx =
        -lum[(y - 1) * w + (x - 1)] +
        lum[(y - 1) * w + (x + 1)] -
        2 * lum[y * w + (x - 1)] +
        2 * lum[y * w + (x + 1)] -
        lum[(y + 1) * w + (x - 1)] +
        lum[(y + 1) * w + (x + 1)];
      const gy =
        -lum[(y - 1) * w + (x - 1)] -
        2 * lum[(y - 1) * w + x] -
        lum[(y - 1) * w + (x + 1)] +
        lum[(y + 1) * w + (x - 1)] +
        2 * lum[(y + 1) * w + x] +
        lum[(y + 1) * w + (x + 1)];

      const mag = Math.hypot(gx, gy);
      if (mag < 28) continue;
      totalEdgeEnergy += mag;

      // Edge tangent direction perpendicular to gradient: atan2(gx, -gy)
      // Horizontal line has gy != 0, gx ~ 0 -> tangent angle near 0 deg
      let deg = (Math.atan2(gx, -gy) * 180) / Math.PI;
      // Fold to [-45, 45] (handles both horizontal horizons and vertical architectural lines)
      while (deg > 45) deg -= 90;
      while (deg < -45) deg += 90;

      if (Math.abs(deg) <= MAX_ANGLE) {
        // Weight horizontal edges slightly higher (typical horizon lines)
        const isHorizontal = Math.abs(gy) >= Math.abs(gx);
        const weight = mag * (isHorizontal ? 1.35 : 0.85);
        const fBin = (deg + MAX_ANGLE) / BIN_STEP;
        const b0 = Math.floor(fBin);
        const frac = fBin - b0;
        if (b0 >= 0 && b0 < BIN_COUNT) hist[b0] += weight * (1 - frac);
        if (b0 + 1 >= 0 && b0 + 1 < BIN_COUNT) hist[b0 + 1] += weight * frac;
        candidateEnergy += weight;
      }
    }
  }

  if (candidateEnergy < 100 || totalEdgeEnergy < 100) {
    return { angleDeg: 0, confidence: 0 };
  }

  // Smooth histogram with a 3-tap kernel to suppress quantization jitter
  let bestBin = Math.floor(BIN_COUNT / 2);
  let bestScore = -1;
  for (let i = 1; i < BIN_COUNT - 1; i++) {
    const score = hist[i - 1] * 0.25 + hist[i] * 0.5 + hist[i + 1] * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestBin = i;
    }
  }

  // Parabolic sub-bin refinement
  const prev = hist[Math.max(0, bestBin - 1)];
  const curr = hist[bestBin];
  const next = hist[Math.min(BIN_COUNT - 1, bestBin + 1)];
  const denom = prev - 2 * curr + next;
  const subOffset = Math.abs(denom) > 1e-4 ? Math.max(-0.5, Math.min(0.5, (0.5 * (prev - next)) / denom)) : 0;

  const detectedTilt = -MAX_ANGLE + (bestBin + subOffset) * BIN_STEP;
  // Counter-rotate to level the horizon, rounded to 0.1 deg
  const correctionDeg = Math.round(-detectedTilt * 10) / 10;
  const confidence = Math.max(0, Math.min(1, bestScore / Math.max(1, candidateEnergy * 0.18)));

  // Snap tiny noise < 0.2 deg to 0
  return {
    angleDeg: Math.abs(correctionDeg) < 0.2 ? 0 : Math.max(-15, Math.min(15, correctionDeg)),
    confidence,
  };
}
