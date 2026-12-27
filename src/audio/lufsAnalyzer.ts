/**
 * ITU-R BS.1770-4 K-weighted Integrated LUFS & True Peak (dBTP) analyzer
 * plus offline loudness normalization with -1.0 dBTP true-peak ceiling.
 */

export type LufsTargetPreset = 'off' | 'spotify' | 'youtube' | 'podcast' | 'broadcast';

export const LUFS_TARGETS: Record<
  LufsTargetPreset,
  { label: string; shortLabel: string; targetLufs: number | null; truePeakCeilingDb: number }
> = {
  off: { label: 'Off', shortLabel: 'Off', targetLufs: null, truePeakCeilingDb: -1.0 },
  spotify: { label: 'Spotify (-14 LUFS)', shortLabel: 'Spotify -14', targetLufs: -14, truePeakCeilingDb: -1.0 },
  youtube: { label: 'YouTube (-14 LUFS)', shortLabel: 'YouTube -14', targetLufs: -14, truePeakCeilingDb: -1.0 },
  podcast: { label: 'Podcast (-16 LUFS)', shortLabel: 'Podcast -16', targetLufs: -16, truePeakCeilingDb: -1.0 },
  broadcast: { label: 'Broadcast (-23 LUFS)', shortLabel: 'Broadcast -23', targetLufs: -23, truePeakCeilingDb: -1.0 },
};

export interface LoudnessMeasurement {
  integratedLufs: number;
  shortTermLufs: number;
  truePeakDb: number;
}

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/**
 * BS.1770-4 Stage 1 (pre-filter high-shelf +4 dB @ ~1681 Hz) and
 * Stage 2 (RLB high-pass @ ~38 Hz) computed for arbitrary sample rate.
 */
function computeKWeightingFilters(sampleRate: number): [BiquadCoeffs, BiquadCoeffs] {
  // Stage 1: High-shelf
  const db = 3.999843853973347;
  const f0 = 1681.974450955533;
  const Q1 = 0.7071752369554196;
  const K1 = Math.tan((Math.PI * f0) / sampleRate);
  const Vh = Math.pow(10, db / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  const a0_1 = 1 + K1 / Q1 + K1 * K1;
  const stage1: BiquadCoeffs = {
    b0: (Vh + (Vb * K1) / Q1 + K1 * K1) / a0_1,
    b1: (2 * (K1 * K1 - Vh)) / a0_1,
    b2: (Vh - (Vb * K1) / Q1 + K1 * K1) / a0_1,
    a1: (2 * (K1 * K1 - 1)) / a0_1,
    a2: (1 - K1 / Q1 + K1 * K1) / a0_1,
  };

  // Stage 2: High-pass (RLB)
  const f1 = 38.13547087602444;
  const Q2 = 0.5003270373238773;
  const K2 = Math.tan((Math.PI * f1) / sampleRate);
  const a0_2 = 1 + K2 / Q2 + K2 * K2;
  const stage2: BiquadCoeffs = {
    b0: 1 / a0_2,
    b1: -2 / a0_2,
    b2: 1 / a0_2,
    a1: (2 * (K2 * K2 - 1)) / a0_2,
    a2: (1 - K2 / Q2 + K2 * K2) / a0_2,
  };

  return [stage1, stage2];
}

function applyBiquad(input: Float32Array, c: BiquadCoeffs): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  const { b0, b1, b2, a1, a2 } = c;
  for (let i = 0; i < input.length; i += 1) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/**
 * Estimates 4x interpolated True Peak across all channels in dBTP.
 */
export function measureTruePeakDb(buffer: AudioBuffer): number {
  let maxPeak = 1e-6;
  const numCh = Math.min(2, buffer.numberOfChannels);
  for (let ch = 0; ch < numCh; ch += 1) {
    const data = buffer.getChannelData(ch);
    const len = data.length;
    for (let i = 1; i < len - 2; i += 1) {
      const y1 = data[i];
      const a0 = y1 < 0 ? -y1 : y1;
      if (a0 > maxPeak) maxPeak = a0;
      // Only run 4x Catmull-Rom inter-sample interpolation near high peaks
      if (a0 > maxPeak * 0.7) {
        const y0 = data[i - 1];
        const y2 = data[i + 1];
        const y3 = data[i + 2];
        const c1 = 0.5 * (y2 - y0);
        const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
        const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
        const p1 = Math.abs(y1 + 0.25 * (c1 + 0.25 * (c2 + 0.25 * c3)));
        const p2 = Math.abs(y1 + 0.5 * (c1 + 0.5 * (c2 + 0.5 * c3)));
        const p3 = Math.abs(y1 + 0.75 * (c1 + 0.75 * (c2 + 0.75 * c3)));
        if (p1 > maxPeak) maxPeak = p1;
        if (p2 > maxPeak) maxPeak = p2;
        if (p3 > maxPeak) maxPeak = p3;
      }
    }
  }
  return Number((20 * Math.log10(Math.max(1e-6, maxPeak))).toFixed(2));
}

/**
 * Computes ITU-R BS.1770-4 gated integrated loudness (LUFS), max short-term
 * loudness (3s window), and True Peak (dBTP).
 */
export function analyzeAudioBufferLoudness(buffer: AudioBuffer): LoudnessMeasurement {
  const sr = buffer.sampleRate;
  const numCh = Math.min(2, buffer.numberOfChannels);
  const [f1, f2] = computeKWeightingFilters(sr);

  const weighted: Float32Array[] = [];
  for (let ch = 0; ch < numCh; ch += 1) {
    const s1 = applyBiquad(buffer.getChannelData(ch), f1);
    weighted.push(applyBiquad(s1, f2));
  }

  const blockLen = Math.max(1, Math.round(sr * 0.4)); // 400 ms block
  const hopLen = Math.max(1, Math.round(sr * 0.1)); // 100 ms hop (75% overlap)
  const totalFrames = buffer.length;
  const blockPowers: number[] = [];

  for (let start = 0; start + blockLen <= totalFrames; start += hopLen) {
    let sumEnergy = 0;
    for (let ch = 0; ch < numCh; ch += 1) {
      const data = weighted[ch];
      let chSum = 0;
      for (let i = start; i < start + blockLen; i += 1) {
        const v = data[i];
        chSum += v * v;
      }
      sumEnergy += chSum / blockLen;
    }
    blockPowers.push(sumEnergy);
  }

  // Fallback for very short clips (< 400 ms)
  if (blockPowers.length === 0) {
    let sumEnergy = 0;
    for (let ch = 0; ch < numCh; ch += 1) {
      const data = weighted[ch];
      let chSum = 0;
      for (let i = 0; i < data.length; i += 1) chSum += data[i] * data[i];
      sumEnergy += chSum / Math.max(1, data.length);
    }
    blockPowers.push(sumEnergy);
  }

  // Absolute gate: -70 LUFS => z > 10^((-70 + 0.691) / 10)
  const absGateThresh = Math.pow(10, (-70 + 0.691) / 10);
  const aboveAbs = blockPowers.filter((z) => z > absGateThresh);

  let integratedLufs = -70;
  if (aboveAbs.length > 0) {
    const meanAbs = aboveAbs.reduce((a, b) => a + b, 0) / aboveAbs.length;
    const relGateLufs = -0.691 + 10 * Math.log10(Math.max(1e-12, meanAbs)) - 10;
    const relGateThresh = Math.pow(10, (relGateLufs + 0.691) / 10);
    const aboveRel = aboveAbs.filter((z) => z > relGateThresh);
    const finalBlocks = aboveRel.length > 0 ? aboveRel : aboveAbs;
    const finalMean = finalBlocks.reduce((a, b) => a + b, 0) / finalBlocks.length;
    integratedLufs = -0.691 + 10 * Math.log10(Math.max(1e-12, finalMean));
  }

  // Short-term (3s = 30 hops) max loudness
  let maxShortPower = 1e-12;
  const shortWin = Math.min(blockPowers.length, 30);
  for (let i = 0; i <= blockPowers.length - shortWin; i += 1) {
    let acc = 0;
    for (let j = 0; j < shortWin; j += 1) acc += blockPowers[i + j];
    const avg = acc / shortWin;
    if (avg > maxShortPower) maxShortPower = avg;
  }
  const shortTermLufs = Math.max(-70, -0.691 + 10 * Math.log10(maxShortPower));
  const truePeakDb = measureTruePeakDb(buffer);

  return {
    integratedLufs: Number(Math.max(-70, Math.min(6, integratedLufs)).toFixed(1)),
    shortTermLufs: Number(Math.max(-70, Math.min(6, shortTermLufs)).toFixed(1)),
    truePeakDb,
  };
}

/**
 * Normalizes an AudioBuffer in-place to hit `targetLufs` with a soft-knee
 * true-peak limiter ceiling (`ceilingDb`, default -1.0 dBTP).
 */
export function normalizeBufferToLufs(
  buffer: AudioBuffer,
  targetLufs: number,
  ceilingDb = -1.0,
): { before: LoudnessMeasurement; after: LoudnessMeasurement; appliedGainDb: number } {
  const before = analyzeAudioBufferLoudness(buffer);
  if (before.integratedLufs <= -68) {
    return { before, after: before, appliedGainDb: 0 };
  }

  const gainDb = Math.max(-24, Math.min(24, targetLufs - before.integratedLufs));
  const linearGain = Math.pow(10, gainDb / 20);
  const ceilingLin = Math.pow(10, ceilingDb / 20);
  const kneeStart = ceilingLin * 0.85;

  const numCh = buffer.numberOfChannels;
  for (let ch = 0; ch < numCh; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += 1) {
      let s = data[i] * linearGain;
      const absS = Math.abs(s);
      if (absS > kneeStart) {
        const excess = absS - kneeStart;
        const span = Math.max(1e-4, ceilingLin - kneeStart);
        const limited = kneeStart + span * Math.tanh(excess / span);
        s = Math.sign(s) * Math.min(ceilingLin, limited);
      }
      data[i] = s;
    }
  }

  const after = analyzeAudioBufferLoudness(buffer);
  return {
    before,
    after,
    appliedGainDb: Number(gainDb.toFixed(2)),
  };
}

/**
 * Fast momentary LUFS estimate from a live time-domain buffer (for Master meter).
 */
export function estimateLiveLufsFromSamples(samples: Float32Array): {
  lufs: number;
  truePeakDb: number;
} {
  let sumSq = 0;
  let peak = 1e-6;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sumSq += v * v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  const rms = sumSq / Math.max(1, samples.length);
  const lufs = rms < 1e-9 ? -60 : Math.max(-60, Math.min(0, -0.691 + 10 * Math.log10(rms)));
  const truePeakDb = Math.max(-60, Math.min(3, 20 * Math.log10(peak)));
  return {
    lufs: Number(lufs.toFixed(1)),
    truePeakDb: Number(truePeakDb.toFixed(1)),
  };
}
