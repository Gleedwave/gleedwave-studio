export interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface LufsMeterOptions {
  /**
   * Optional per-channel ITU-R BS.1770-4 loudness weights.
   * Defaults to `[1]` (mono), `[1, 1]` (stereo), `[1, 1, 1, 0, 1.41, 1.41]` (5.1),
   * or `1.0` for all channels otherwise.
   */
  channelWeights?: readonly number[];
}

export interface LoudnessMetrics {
  /** Latest 400 ms momentary loudness in LUFS (-Infinity for silence). */
  momentaryLufs: number;
  /** Maximum 400 ms momentary loudness observed across the buffer. */
  maxMomentaryLufs: number;
  /** Latest 3 s short-term loudness in LUFS (-Infinity for silence). */
  shortTermLufs: number;
  /** Maximum 3 s short-term loudness observed across the buffer. */
  maxShortTermLufs: number;
  /** Gated integrated loudness per ITU-R BS.1770-4 (-70 LUFS abs gate, -10 LU rel gate). */
  integratedLufs: number;
  /** Sample peak in dBFS (-Infinity for silence). */
  peakDbfs: number;
  /** Peak linear sample amplitude in [0, +Infinity). */
  peakLinear: number;
}

export const LOUDNESS_TARGETS = {
  youtube: -14,
  spotify: -14,
  podcast: -16,
  applePodcasts: -16,
  broadcastEbu: -23,
  broadcastAtsc: -24,
} as const;

const LUFS_OFFSET = -0.691;
const ABSOLUTE_GATE_LUFS = -70;
const RELATIVE_GATE_OFFSET_LU = -10;
const MOMENTARY_WINDOW_SEC = 0.4;
const SHORT_TERM_WINDOW_SEC = 3.0;
const HOP_SEC = 0.1;

// Exact ITU-R BS.1770-4 Table 1 & Table 2 coefficients for 48 kHz
const STAGE1_48K: BiquadCoefficients = {
  b0: 1.53512485958697,
  b1: -2.69169618940638,
  b2: 1.19839281085285,
  a1: -1.69065929318241,
  a2: 0.73248077421585,
};

const STAGE2_48K: BiquadCoefficients = {
  b0: 1.0,
  b1: -2.0,
  b2: 1.0,
  a1: -1.99004745483398,
  a2: 0.99007225036621,
};

/**
 * Returns the two-stage ITU-R BS.1770-4 K-weighting biquad filters for `sampleRate`.
 * Uses exact BS.1770-4 table coefficients at 48 kHz and bilinear-transformed
 * prototype coefficients for all other sample rates.
 */
export function getKWeightingCoefficients(
  sampleRate: number
): [BiquadCoefficients, BiquadCoefficients] {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error(`Invalid sampleRate: ${sampleRate}`);
  }
  if (sampleRate === 48000) {
    return [STAGE1_48K, STAGE2_48K];
  }

  // Stage 1: High-shelf pre-filter (+4 dB above ~1682 Hz)
  const db = 3.999843853973347;
  const f0Shelf = 1681.974450955533;
  const qShelf = 0.7071752369554196;
  const k1 = Math.tan((Math.PI * f0Shelf) / sampleRate);
  const vh = Math.pow(10, db / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  const a0Shelf = 1 + k1 / qShelf + k1 * k1;
  const stage1: BiquadCoefficients = {
    b0: (vh + (vb * k1) / qShelf + k1 * k1) / a0Shelf,
    b1: (2 * (k1 * k1 - vh)) / a0Shelf,
    b2: (vh - (vb * k1) / qShelf + k1 * k1) / a0Shelf,
    a1: (2 * (k1 * k1 - 1)) / a0Shelf,
    a2: (1 - k1 / qShelf + k1 * k1) / a0Shelf,
  };

  // Stage 2: RLB high-pass weighting filter (~38 Hz)
  const f0Hp = 38.13547087602444;
  const qHp = 0.5003270373238773;
  const k2 = Math.tan((Math.PI * f0Hp) / sampleRate);
  const a0Hp = 1 + k2 / qHp + k2 * k2;
  const stage2: BiquadCoefficients = {
    b0: 1.0,
    b1: -2.0,
    b2: 1.0,
    a1: (2 * (k2 * k2 - 1)) / a0Hp,
    a2: (1 - k2 / qHp + k2 * k2) / a0Hp,
  };

  return [stage1, stage2];
}

function defaultChannelWeights(channelCount: number): number[] {
  if (channelCount === 6) {
    // 5.1: L, R, C, LFE (excluded), Ls (+1.5 dB), Rs (+1.5 dB)
    return [1.0, 1.0, 1.0, 0.0, 1.41, 1.41];
  }
  return new Array<number>(channelCount).fill(1.0);
}

function energyToLufs(energy: number): number {
  if (energy <= 0) return -Infinity;
  return LUFS_OFFSET + 10 * Math.log10(energy);
}

function applyKWeightingInPlace(
  input: Float32Array,
  output: Float32Array,
  s1: BiquadCoefficients,
  s2: BiquadCoefficients
): void {
  let z1a = 0;
  let z2a = 0;
  let z1b = 0;
  let z2b = 0;

  const { b0: b0a, b1: b1a, b2: b2a, a1: a1a, a2: a2a } = s1;
  const { b0: b0b, b1: b1b, b2: b2b, a1: a1b, a2: a2b } = s2;

  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    // Stage 1 (Direct Form II Transposed)
    const y1 = b0a * x + z1a;
    z1a = b1a * x - a1a * y1 + z2a;
    z2a = b2a * x - a2a * y1;

    // Stage 2 (Direct Form II Transposed)
    const y2 = b0b * y1 + z1b;
    z1b = b1b * y1 - a1b * y2 + z2b;
    z2b = b2b * y1 - a2b * y2;

    output[i] = y2;
  }
}

/**
 * Measures ITU-R BS.1770-4 K-weighted loudness (momentary 400 ms, short-term 3 s,
 * gated integrated LUFS) and sample peak dBFS for mono or multi-channel PCM.
 */
export function measureLoudness(
  pcm: Float32Array | readonly Float32Array[],
  sampleRate: number,
  options: LufsMeterOptions = {}
): LoudnessMetrics {
  const channels: readonly Float32Array[] = Array.isArray(pcm)
    ? (pcm as readonly Float32Array[])
    : [pcm as Float32Array];

  if (channels.length === 0 || channels[0].length === 0) {
    return {
      momentaryLufs: -Infinity,
      maxMomentaryLufs: -Infinity,
      shortTermLufs: -Infinity,
      maxShortTermLufs: -Infinity,
      integratedLufs: -Infinity,
      peakDbfs: -Infinity,
      peakLinear: 0,
    };
  }

  const [stage1, stage2] = getKWeightingCoefficients(sampleRate);
  const length = channels[0].length;
  const weights = options.channelWeights ?? defaultChannelWeights(channels.length);

  // Measure unweighted peak and accumulate weighted K-filtered energy per sample
  let peakLinear = 0;
  const weightedSq = new Float64Array(length);
  const scratch = new Float32Array(length);

  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    const chLen = Math.min(ch.length, length);
    for (let i = 0; i < chLen; i++) {
      const abs = Math.abs(ch[i]);
      if (abs > peakLinear) peakLinear = abs;
    }

    const weight = weights[c] ?? 1.0;
    if (weight <= 0) continue;

    applyKWeightingInPlace(ch.subarray(0, chLen), scratch, stage1, stage2);
    for (let i = 0; i < chLen; i++) {
      const v = scratch[i];
      weightedSq[i] += weight * v * v;
    }
  }

  const peakDbfs = peakLinear > 0 ? 20 * Math.log10(peakLinear) : -Infinity;

  // Prefix sums allow O(1) window energy queries for 400 ms and 3 s blocks
  const prefix = new Float64Array(length + 1);
  for (let i = 0; i < length; i++) {
    prefix[i + 1] = prefix[i] + weightedSq[i];
  }

  const momentarySamples = Math.max(1, Math.round(sampleRate * MOMENTARY_WINDOW_SEC));
  const shortTermSamples = Math.max(1, Math.round(sampleRate * SHORT_TERM_WINDOW_SEC));
  const hopSamples = Math.max(1, Math.round(sampleRate * HOP_SEC));

  const windowMeanEnergy = (start: number, end: number): number => {
    const count = end - start;
    if (count <= 0) return 0;
    return (prefix[end] - prefix[start]) / count;
  };

  // Momentary (400 ms) blocks with 75% overlap (100 ms hop) for BS.1770-4 gating
  const blockEnergies: number[] = [];
  let maxMomentaryEnergy = 0;

  if (length < momentarySamples) {
    const e = windowMeanEnergy(0, length);
    blockEnergies.push(e);
    maxMomentaryEnergy = e;
  } else {
    for (let start = 0; start + momentarySamples <= length; start += hopSamples) {
      const e = windowMeanEnergy(start, start + momentarySamples);
      blockEnergies.push(e);
      if (e > maxMomentaryEnergy) maxMomentaryEnergy = e;
    }
  }

  const latestMomentaryStart = Math.max(0, length - momentarySamples);
  const latestMomentaryEnergy = windowMeanEnergy(latestMomentaryStart, length);
  if (latestMomentaryEnergy > maxMomentaryEnergy) {
    maxMomentaryEnergy = latestMomentaryEnergy;
  }

  // Short-term (3 s) blocks at 100 ms hop
  let maxShortTermEnergy = 0;
  if (length < shortTermSamples) {
    maxShortTermEnergy = windowMeanEnergy(0, length);
  } else {
    for (let start = 0; start + shortTermSamples <= length; start += hopSamples) {
      const e = windowMeanEnergy(start, start + shortTermSamples);
      if (e > maxShortTermEnergy) maxShortTermEnergy = e;
    }
  }
  const latestShortTermStart = Math.max(0, length - shortTermSamples);
  const latestShortTermEnergy = windowMeanEnergy(latestShortTermStart, length);
  if (latestShortTermEnergy > maxShortTermEnergy) {
    maxShortTermEnergy = latestShortTermEnergy;
  }

  // BS.1770-4 two-stage gating for Integrated LUFS
  // Stage 1: Absolute gate (> -70 LUFS)
  const absThresholdEnergy = Math.pow(10, (ABSOLUTE_GATE_LUFS - LUFS_OFFSET) / 10);
  let absSum = 0;
  let absCount = 0;
  for (let i = 0; i < blockEnergies.length; i++) {
    const e = blockEnergies[i];
    if (e > absThresholdEnergy) {
      absSum += e;
      absCount++;
    }
  }

  let integratedLufs = -Infinity;
  if (absCount > 0) {
    const ungatedMean = absSum / absCount;
    const relThresholdLufs = energyToLufs(ungatedMean) + RELATIVE_GATE_OFFSET_LU;
    const relThresholdEnergy = Math.pow(10, (relThresholdLufs - LUFS_OFFSET) / 10);

    let relSum = 0;
    let relCount = 0;
    for (let i = 0; i < blockEnergies.length; i++) {
      const e = blockEnergies[i];
      if (e > absThresholdEnergy && e > relThresholdEnergy) {
        relSum += e;
        relCount++;
      }
    }

    if (relCount > 0) {
      integratedLufs = energyToLufs(relSum / relCount);
    }
  }

  return {
    momentaryLufs: energyToLufs(latestMomentaryEnergy),
    maxMomentaryLufs: energyToLufs(maxMomentaryEnergy),
    shortTermLufs: energyToLufs(latestShortTermEnergy),
    maxShortTermLufs: energyToLufs(maxShortTermEnergy),
    integratedLufs,
    peakDbfs,
    peakLinear,
  };
}

/**
 * Computes the gain adjustment (in dB) needed to normalize a clip from
 * `integratedLufs` to `targetLufs` (e.g. -14 LUFS for YouTube, -16 LUFS for podcasts),
 * optionally limiting gain so sample peak stays below `maxPeakDbfs` (e.g. -1 dBFS).
 */
export function computeTargetGainDb(
  integratedLufs: number,
  targetLufs: number,
  peakDbfs?: number,
  maxPeakDbfs?: number
): number {
  if (!Number.isFinite(integratedLufs) || !Number.isFinite(targetLufs)) {
    return 0;
  }
  let gainDb = targetLufs - integratedLufs;
  if (
    peakDbfs !== undefined &&
    maxPeakDbfs !== undefined &&
    Number.isFinite(peakDbfs) &&
    Number.isFinite(maxPeakDbfs)
  ) {
    const maxAllowedGain = maxPeakDbfs - peakDbfs;
    if (gainDb > maxAllowedGain) {
      gainDb = maxAllowedGain;
    }
  }
  return gainDb;
}
