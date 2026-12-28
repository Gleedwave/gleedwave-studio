/**
 * STFT Spectrogram Analyzer & Non-Destructive Spot Heal / Spectral Repair Processor.
 * - Computes log-frequency STFT magnitude matrices for Canvas 2D heatmap rendering.
 * - Applies smooth raised-cosine feathered time-frequency attenuation via STFT
 *   overlap-add (75% overlap Hann window) for both real-time playback and offline export.
 */

import type { SpectralHealRegion } from './types';

export const SPECTROGRAM_MIN_HZ = 60;
export const SPECTROGRAM_MAX_HZ = 16000;

/**
 * Maps a normalized Y position (0 = top / high freq, 1 = bottom / low freq)
 * to a logarithmic frequency in Hz.
 */
export function normYToFreqHz(normY: number): number {
  const clamped = Math.max(0, Math.min(1, normY));
  const minLog = Math.log10(SPECTROGRAM_MIN_HZ);
  const maxLog = Math.log10(SPECTROGRAM_MAX_HZ);
  return Math.pow(10, maxLog - clamped * (maxLog - minLog));
}

/**
 * Maps a frequency in Hz to normalized Y (0 = top / high freq, 1 = bottom / low freq).
 */
export function freqHzToNormY(freqHz: number): number {
  const clamped = Math.max(SPECTROGRAM_MIN_HZ, Math.min(SPECTROGRAM_MAX_HZ, freqHz));
  const minLog = Math.log10(SPECTROGRAM_MIN_HZ);
  const maxLog = Math.log10(SPECTROGRAM_MAX_HZ);
  return Math.max(0, Math.min(1, (maxLog - Math.log10(clamped)) / (maxLog - minLog)));
}

/**
 * In-place iterative Cooley-Tukey Radix-2 FFT (`inverse = false`) or IFFT (`inverse = true`).
 */
export function fftRadix2(re: Float32Array, im: Float32Array, inverse = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((2 * Math.PI) / len) * (inverse ? 1 : -1);
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j += 1) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    for (let i = 0; i < n; i += 1) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function getHannWindow(size: number): Float32Array {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return w;
}

/**
 * Computes a compact 2D spectrogram matrix (`cols x rows`, row 0 = high freq)
 * of normalized dB magnitudes [0..1] from an AudioBuffer for Canvas 2D heatmap rendering.
 */
export function computeSpectrogramMatrix(
  buffer: AudioBuffer,
  cols = 180,
  rows = 48,
  fftSize = 512,
): Float32Array {
  const out = new Float32Array(cols * rows);
  const mono = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const hann = getHannWindow(fftSize);
  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  const halfBins = fftSize >> 1;

  // Precompute bin index for each log-spaced row
  const rowBins = new Int32Array(rows);
  for (let r = 0; r < rows; r += 1) {
    const hz = normYToFreqHz(r / Math.max(1, rows - 1));
    rowBins[r] = Math.max(1, Math.min(halfBins - 1, Math.round((hz / (sr * 0.5)) * halfBins)));
  }

  const maxStart = Math.max(0, mono.length - fftSize);
  for (let c = 0; c < cols; c += 1) {
    const start = Math.floor((c / Math.max(1, cols - 1)) * maxStart);
    for (let i = 0; i < fftSize; i += 1) {
      re[i] = (mono[start + i] ?? 0) * hann[i];
      im[i] = 0;
    }
    fftRadix2(re, im, false);

    for (let r = 0; r < rows; r += 1) {
      const bin = rowBins[r];
      const mag = Math.hypot(re[bin], im[bin]) / (fftSize * 0.25);
      const db = 20 * Math.log10(Math.max(1e-5, mag));
      // Map -72 dB .. -4 dB to 0..1
      const norm = Math.max(0, Math.min(1, (db + 72) / 68));
      out[c * rows + r] = norm;
    }
  }

  return out;
}

/**
 * Generates a realistic harmonic spectrogram fallback from clip peaks before AudioBuffer decode.
 */
export function computeFallbackSpectrogramFromPeaks(
  peaks: number[],
  cols = 120,
  rows = 40,
): Float32Array {
  const out = new Float32Array(cols * rows);
  const n = Math.max(1, peaks.length);
  for (let c = 0; c < cols; c += 1) {
    const pIdx = Math.min(n - 1, Math.floor((c / cols) * n));
    const energy = Math.max(0.05, peaks[pIdx] ?? 0.3);
    for (let r = 0; r < rows; r += 1) {
      const normY = r / Math.max(1, rows - 1); // 0 = high, 1 = low
      const lowBias = Math.pow(normY, 1.35);
      const harmonic = 0.5 + 0.5 * Math.sin(normY * 22 + c * 0.14);
      const val = Math.max(0, Math.min(1, energy * (0.28 + 0.72 * lowBias) * (0.65 + 0.35 * harmonic)));
      out[c * rows + r] = val;
    }
  }
  return out;
}

/**
 * Non-destructive STFT Spot Heal / Spectral Attenuation processor.
 * Smoothly attenuates all overlapping `SpectralHealRegion` boxes on `source`
 * (where clip starts at `clipStartSec` in song timeline coordinates).
 */
export function applySpectralHealRegions(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  clipStartSec: number,
  regions: SpectralHealRegion[],
): AudioBuffer {
  if (!regions || regions.length === 0) return source;

  const clipEndSec = clipStartSec + source.duration;
  const active = regions.filter(
    (r) => r.endSec > clipStartSec && r.startSec < clipEndSec && r.attenuationDb < -0.5,
  );
  if (active.length === 0) return source;

  const sr = source.sampleRate;
  const numCh = source.numberOfChannels;
  const len = source.length;
  const outBuf = ctx.createBuffer(numCh, len, sr);

  const fftSize = 1024;
  const hop = fftSize >> 2; // 75% overlap
  const halfBins = fftSize >> 1;
  const binHz = sr / fftSize;
  const hann = getHannWindow(fftSize);
  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);

  for (let ch = 0; ch < numCh; ch += 1) {
    const inData = source.getChannelData(ch);
    const outData = outBuf.getChannelData(ch);
    const normBuf = new Float32Array(len);

    for (let pos = 0; pos < len; pos += hop) {
      const frameCenterSec = clipStartSec + (pos + fftSize * 0.5) / sr;
      // Check if any region intersects this frame in time
      const frameRegions = active.filter(
        (r) => frameCenterSec >= r.startSec - 0.02 && frameCenterSec <= r.endSec + 0.02,
      );

      if (frameRegions.length === 0) {
        // Fast pass-through with Hann overlap-add
        for (let i = 0; i < fftSize; i += 1) {
          const idx = pos + i;
          if (idx >= len) break;
          const w = hann[i];
          outData[idx] += inData[idx] * w * w;
          normBuf[idx] += w * w;
        }
        continue;
      }

      for (let i = 0; i < fftSize; i += 1) {
        const idx = pos + i;
        re[i] = idx < len ? inData[idx] * hann[i] : 0;
        im[i] = 0;
      }
      fftRadix2(re, im, false);

      for (let bin = 0; bin <= halfBins; bin += 1) {
        const hz = bin * binHz;
        let gain = 1.0;
        for (const r of frameRegions) {
          if (hz >= r.minHz * 0.85 && hz <= r.maxHz * 1.15) {
            // Smooth feathering at time & frequency borders
            const tDur = Math.max(0.02, r.endSec - r.startSec);
            const tEdge = Math.min(0.03, tDur * 0.25);
            let tWeight = 1;
            if (frameCenterSec < r.startSec + tEdge) {
              tWeight = Math.max(0, (frameCenterSec - r.startSec) / Math.max(1e-4, tEdge));
            } else if (frameCenterSec > r.endSec - tEdge) {
              tWeight = Math.max(0, (r.endSec - frameCenterSec) / Math.max(1e-4, tEdge));
            }
            const fSpan = Math.max(20, r.maxHz - r.minHz);
            const fEdge = Math.max(15, fSpan * 0.15);
            let fWeight = 1;
            if (hz < r.minHz) {
              fWeight = Math.max(0, 1 - (r.minHz - hz) / fEdge);
            } else if (hz > r.maxHz) {
              fWeight = Math.max(0, 1 - (hz - r.maxHz) / fEdge);
            }
            const w = tWeight * fWeight;
            const targetLin = Math.pow(10, r.attenuationDb / 20);
            const effGain = 1 - w * (1 - targetLin);
            if (effGain < gain) gain = effGain;
          }
        }

        if (gain < 0.999) {
          re[bin] *= gain;
          im[bin] *= gain;
          if (bin > 0 && bin < halfBins) {
            const sym = fftSize - bin;
            re[sym] *= gain;
            im[sym] *= gain;
          }
        }
      }

      fftRadix2(re, im, true);

      for (let i = 0; i < fftSize; i += 1) {
        const idx = pos + i;
        if (idx >= len) break;
        const w = hann[i];
        outData[idx] += re[i] * w;
        normBuf[idx] += w * w;
      }
    }

    for (let i = 0; i < len; i += 1) {
      if (normBuf[i] > 1e-5) {
        outData[i] /= normBuf[i];
      } else {
        outData[i] = inData[i];
      }
    }
  }

  return outBuf;
}

/**
 * Maps normalized spectral energy [0..1] to an obsidian-cyan-magenta-gold heatmap RGBA.
 */
export function spectralMagnitudeToRgb(norm: number): [number, number, number] {
  const v = Math.max(0, Math.min(1, norm));
  if (v < 0.25) {
    const t = v / 0.25;
    return [Math.round(10 + t * 14), Math.round(14 + t * 34), Math.round(26 + t * 76)];
  }
  if (v < 0.55) {
    const t = (v - 0.25) / 0.3;
    return [Math.round(24 + t * 18), Math.round(48 + t * 155), Math.round(102 + t * 136)];
  }
  if (v < 0.82) {
    const t = (v - 0.55) / 0.27;
    return [Math.round(42 + t * 192), Math.round(203 - t * 40), Math.round(238 - t * 68)];
  }
  const t = (v - 0.82) / 0.18;
  return [Math.round(234 + t * 21), Math.round(163 + t * 88), Math.round(170 - t * 50)];
}
