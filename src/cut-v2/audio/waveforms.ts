export type WaveformCombineMode = 'mix' | 'envelope';

export interface WaveformExtractOptions {
  /** Number of horizontal `[min, max]` peak buckets to generate. */
  bucketCount: number;
  /** Optional inclusive start sample index (default: 0). */
  startSample?: number;
  /** Optional exclusive end sample index (default: buffer length). */
  endSample?: number;
  /**
   * How multi-channel PCM buffers are combined per sample:
   * - `'mix'` (default): averages all channels at each sample before taking min/max.
   * - `'envelope'`: takes the outer min/max across all channels (preserves L/R transients).
   */
  combineMode?: WaveformCombineMode;
}

export interface WaveformPeaks {
  /**
   * Interleaved `[min, max]` peak pairs (`length === bucketCount * 2`):
   * `peaks[i * 2]` is the minimum sample in bucket `i`,
   * `peaks[i * 2 + 1]` is the maximum sample in bucket `i`.
   */
  peaks: Float32Array;
  bucketCount: number;
  /** Maximum absolute amplitude across all extracted buckets (useful for normalization). */
  peakAbs: number;
  channelCount: number;
  startSample: number;
  endSample: number;
}

/**
 * Extracts interleaved `[min, max]` peak pairs from mono or multi-channel PCM
 * buffers for fast timeline waveform rendering.
 */
export function extractWaveformPeaks(
  pcm: Float32Array | readonly Float32Array[],
  options: WaveformExtractOptions
): WaveformPeaks {
  const channels: readonly Float32Array[] = Array.isArray(pcm)
    ? (pcm as readonly Float32Array[])
    : [pcm as Float32Array];

  const bucketCount = Math.max(0, Math.floor(options.bucketCount));
  const channelCount = channels.length;

  if (bucketCount === 0 || channelCount === 0) {
    return {
      peaks: new Float32Array(0),
      bucketCount: 0,
      peakAbs: 0,
      channelCount,
      startSample: 0,
      endSample: 0,
    };
  }

  let totalLength = channels[0].length;
  for (let c = 1; c < channelCount; c++) {
    if (channels[c].length < totalLength) {
      totalLength = channels[c].length;
    }
  }

  const startSample = Math.max(0, Math.min(totalLength, Math.floor(options.startSample ?? 0)));
  const endSample = Math.max(
    startSample,
    Math.min(totalLength, Math.floor(options.endSample ?? totalLength))
  );
  const span = endSample - startSample;

  const peaks = new Float32Array(bucketCount * 2);
  if (span === 0) {
    return {
      peaks,
      bucketCount,
      peakAbs: 0,
      channelCount,
      startSample,
      endSample,
    };
  }

  const combineMode = options.combineMode ?? 'mix';
  const samplesPerBucket = span / bucketCount;
  let peakAbs = 0;

  if (channelCount === 1) {
    const ch = channels[0];
    for (let b = 0; b < bucketCount; b++) {
      const s0 = startSample + Math.floor(b * samplesPerBucket);
      const s1 = Math.max(s0 + 1, Math.min(endSample, startSample + Math.floor((b + 1) * samplesPerBucket)));

      let min = Infinity;
      let max = -Infinity;
      for (let i = s0; i < s1; i++) {
        const v = ch[i];
        if (v < min) min = v;
        if (v > max) max = v;
      }

      peaks[b * 2] = min;
      peaks[b * 2 + 1] = max;
      const absMax = Math.max(Math.abs(min), Math.abs(max));
      if (absMax > peakAbs) peakAbs = absMax;
    }
  } else if (combineMode === 'envelope') {
    for (let b = 0; b < bucketCount; b++) {
      const s0 = startSample + Math.floor(b * samplesPerBucket);
      const s1 = Math.max(s0 + 1, Math.min(endSample, startSample + Math.floor((b + 1) * samplesPerBucket)));

      let min = Infinity;
      let max = -Infinity;
      for (let c = 0; c < channelCount; c++) {
        const ch = channels[c];
        for (let i = s0; i < s1; i++) {
          const v = ch[i];
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }

      peaks[b * 2] = min;
      peaks[b * 2 + 1] = max;
      const absMax = Math.max(Math.abs(min), Math.abs(max));
      if (absMax > peakAbs) peakAbs = absMax;
    }
  } else {
    // 'mix': average channels per sample
    const invCh = 1 / channelCount;
    for (let b = 0; b < bucketCount; b++) {
      const s0 = startSample + Math.floor(b * samplesPerBucket);
      const s1 = Math.max(s0 + 1, Math.min(endSample, startSample + Math.floor((b + 1) * samplesPerBucket)));

      let min = Infinity;
      let max = -Infinity;
      for (let i = s0; i < s1; i++) {
        let sum = 0;
        for (let c = 0; c < channelCount; c++) {
          sum += channels[c][i];
        }
        const v = sum * invCh;
        if (v < min) min = v;
        if (v > max) max = v;
      }

      peaks[b * 2] = min;
      peaks[b * 2 + 1] = max;
      const absMax = Math.max(Math.abs(min), Math.abs(max));
      if (absMax > peakAbs) peakAbs = absMax;
    }
  }

  return {
    peaks,
    bucketCount,
    peakAbs,
    channelCount,
    startSample,
    endSample,
  };
}

/**
 * Downsamples an existing interleaved `[min, max]` peak buffer to fewer buckets
 * without re-scanning raw PCM (useful for timeline zoom-out mipmaps).
 */
export function downsampleWaveformPeaks(
  peaks: Float32Array,
  targetBuckets: number
): Float32Array {
  const srcBuckets = Math.floor(peaks.length / 2);
  const dstBuckets = Math.max(0, Math.floor(targetBuckets));
  if (srcBuckets === 0 || dstBuckets === 0) {
    return new Float32Array(0);
  }
  if (dstBuckets >= srcBuckets) {
    return new Float32Array(peaks.subarray(0, srcBuckets * 2));
  }

  const out = new Float32Array(dstBuckets * 2);
  const ratio = srcBuckets / dstBuckets;

  for (let b = 0; b < dstBuckets; b++) {
    const i0 = Math.floor(b * ratio);
    const i1 = Math.max(i0 + 1, Math.min(srcBuckets, Math.floor((b + 1) * ratio)));

    let min = Infinity;
    let max = -Infinity;
    for (let i = i0; i < i1; i++) {
      const pMin = peaks[i * 2];
      const pMax = peaks[i * 2 + 1];
      if (pMin < min) min = pMin;
      if (pMax > max) max = pMax;
    }
    out[b * 2] = min;
    out[b * 2 + 1] = max;
  }

  return out;
}
