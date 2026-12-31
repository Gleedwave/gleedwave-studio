export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect(): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
  readonly gain: AudioParamLike;
}

export interface DynamicsCompressorNodeLike extends AudioNodeLike {
  readonly threshold: AudioParamLike;
  readonly knee: AudioParamLike;
  readonly ratio: AudioParamLike;
  readonly attack: AudioParamLike;
  readonly release: AudioParamLike;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface StereoPannerNodeLike extends AudioNodeLike {
  readonly pan: AudioParamLike;
}

export interface AudioContextLike {
  readonly currentTime: number;
  createBiquadFilter(): BiquadFilterNodeLike;
  createDynamicsCompressor(): DynamicsCompressorNodeLike;
  createGain(): GainNodeLike;
  createStereoPanner(): StereoPannerNodeLike;
}

export interface AudioStrip {
  highPassEnabled: boolean;
  /** High-pass cutoff frequency in Hz (clamped to [10, 1000]). */
  highPassHz: number;
  /** Low-shelf EQ gain in dB ([-24, 24]). */
  eqLowGainDb: number;
  /** Low-shelf corner frequency in Hz (default 100). */
  eqLowHz: number;
  /** Mid-band peaking EQ gain in dB ([-24, 24]). */
  eqMidGainDb: number;
  /** Mid-band center frequency in Hz (default 1000). */
  eqMidHz: number;
  /** Mid-band Q factor (default 1.0). */
  eqMidQ: number;
  /** High-shelf EQ gain in dB ([-24, 24]). */
  eqHighGainDb: number;
  /** High-shelf corner frequency in Hz (default 8000). */
  eqHighHz: number;
  compressorEnabled: boolean;
  /** Compressor threshold in dBFS ([-100, 0]). */
  compressorThresholdDb: number;
  /** Compressor ratio ([1, 20]). */
  compressorRatio: number;
  /** Compressor knee in dB ([0, 40]). */
  compressorKneeDb: number;
  /** Compressor attack time in seconds ([0.0005, 1]). */
  compressorAttackSec: number;
  /** Compressor release time in seconds ([0.01, 1]). */
  compressorReleaseSec: number;
  /** Output trim/fader gain in dB ([-96, 24]). */
  gainDb: number;
  muted: boolean;
  /** Stereo pan position in [-1, 1] (-1 = hard left, 0 = center, +1 = hard right). */
  pan: number;
  /** Optional Clean Voice noise reduction toggle (default false). */
  cleanVoiceEnabled?: boolean;
  /** Optional Clean Voice strength in [0, 100] (default 75). */
  cleanVoiceStrength?: number;
}

export const DEFAULT_AUDIO_STRIP: Readonly<AudioStrip> = {
  highPassEnabled: false,
  highPassHz: 80,
  eqLowGainDb: 0,
  eqLowHz: 100,
  eqMidGainDb: 0,
  eqMidHz: 1000,
  eqMidQ: 1.0,
  eqHighGainDb: 0,
  eqHighHz: 8000,
  compressorEnabled: false,
  compressorThresholdDb: -18,
  compressorRatio: 4,
  compressorKneeDb: 6,
  compressorAttackSec: 0.005,
  compressorReleaseSec: 0.15,
  gainDb: 0,
  muted: false,
  pan: 0,
  cleanVoiceEnabled: false,
  cleanVoiceStrength: 75,
};

export interface ChannelStripNodes {
  readonly context: AudioContextLike;
  readonly input: BiquadFilterNodeLike;
  readonly highPass: BiquadFilterNodeLike;
  readonly eqLow: BiquadFilterNodeLike;
  readonly eqMid: BiquadFilterNodeLike;
  readonly eqHigh: BiquadFilterNodeLike;
  readonly compressor: DynamicsCompressorNodeLike;
  readonly gain: GainNodeLike;
  readonly panner: StereoPannerNodeLike;
  readonly output: StereoPannerNodeLike;
}

export interface UpdateAudioStripOptions {
  /** Exponential smoothing time constant in seconds (default 0.015s = 15ms). Set 0 for instant update. */
  timeConstantSec?: number;
  /** Override scheduling timestamp (defaults to `nodes.context.currentTime`). */
  atTime?: number;
}

const DEFAULT_SMOOTHING_TC = 0.015;
const BYPASS_HIGHPASS_HZ = 10;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function dbToLinear(db: number): number {
  if (!Number.isFinite(db) || db <= -96) return 0;
  return Math.pow(10, db / 20);
}

function scheduleParam(
  param: AudioParamLike,
  value: number,
  atTime: number,
  timeConstantSec: number
): void {
  if (timeConstantSec > 0) {
    param.setTargetAtTime(value, atTime, timeConstantSec);
  } else {
    param.setValueAtTime(value, atTime);
  }
}

/**
 * Builds a Web Audio channel strip graph:
 * High-Pass -> 3-Band EQ (Low Shelf -> Mid Peaking -> High Shelf) -> Compressor -> Gain -> StereoPanner.
 */
export function createChannelStrip(
  context: AudioContextLike,
  initial: Partial<AudioStrip> = {}
): ChannelStripNodes {
  const highPass = context.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.Q.value = Math.SQRT1_2;

  const eqLow = context.createBiquadFilter();
  eqLow.type = 'lowshelf';

  const eqMid = context.createBiquadFilter();
  eqMid.type = 'peaking';

  const eqHigh = context.createBiquadFilter();
  eqHigh.type = 'highshelf';

  const compressor = context.createDynamicsCompressor();
  const gain = context.createGain();
  const panner = context.createStereoPanner();

  // Wire serial processing chain
  highPass.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(compressor);
  compressor.connect(gain);
  gain.connect(panner);

  const nodes: ChannelStripNodes = {
    context,
    input: highPass,
    highPass,
    eqLow,
    eqMid,
    eqHigh,
    compressor,
    gain,
    panner,
    output: panner,
  };

  updateAudioStrip(nodes, { ...DEFAULT_AUDIO_STRIP, ...initial }, { timeConstantSec: 0 });
  return nodes;
}

/**
 * Updates all parameters on an existing channel strip with de-zippering smoothing.
 */
export function updateAudioStrip(
  nodes: ChannelStripNodes,
  strip: AudioStrip,
  options: UpdateAudioStripOptions = {}
): void {
  const atTime = options.atTime ?? nodes.context.currentTime;
  const tc = Math.max(0, options.timeConstantSec ?? DEFAULT_SMOOTHING_TC);

  // 1. High-Pass (set to 10 Hz transparent bypass when disabled; 85 Hz floor when Clean Voice is active)
  const cleanVoiceHpHz = strip.cleanVoiceEnabled ? 85 : BYPASS_HIGHPASS_HZ;
  const hpHz = strip.highPassEnabled
    ? Math.max(cleanVoiceHpHz, clamp(strip.highPassHz, BYPASS_HIGHPASS_HZ, 1000))
    : cleanVoiceHpHz;
  scheduleParam(nodes.highPass.frequency, hpHz, atTime, tc);

  // 2. 3-Band EQ
  scheduleParam(nodes.eqLow.frequency, clamp(strip.eqLowHz, 20, 1000), atTime, tc);
  scheduleParam(nodes.eqLow.gain, clamp(strip.eqLowGainDb, -24, 24), atTime, tc);

  scheduleParam(nodes.eqMid.frequency, clamp(strip.eqMidHz, 100, 10000), atTime, tc);
  scheduleParam(nodes.eqMid.Q, clamp(strip.eqMidQ, 0.1, 18), atTime, tc);
  scheduleParam(nodes.eqMid.gain, clamp(strip.eqMidGainDb, -24, 24), atTime, tc);

  scheduleParam(nodes.eqHigh.frequency, clamp(strip.eqHighHz, 1000, 20000), atTime, tc);
  scheduleParam(nodes.eqHigh.gain, clamp(strip.eqHighGainDb, -24, 24), atTime, tc);

  // 3. Dynamics Compressor (ratio = 1 & threshold = 0 dB acts as transparent bypass)
  if (strip.compressorEnabled) {
    scheduleParam(nodes.compressor.threshold, clamp(strip.compressorThresholdDb, -100, 0), atTime, tc);
    scheduleParam(nodes.compressor.ratio, clamp(strip.compressorRatio, 1, 20), atTime, tc);
    scheduleParam(nodes.compressor.knee, clamp(strip.compressorKneeDb, 0, 40), atTime, tc);
    scheduleParam(nodes.compressor.attack, clamp(strip.compressorAttackSec, 0.0005, 1), atTime, tc);
    scheduleParam(nodes.compressor.release, clamp(strip.compressorReleaseSec, 0.01, 1), atTime, tc);
  } else {
    scheduleParam(nodes.compressor.threshold, 0, atTime, tc);
    scheduleParam(nodes.compressor.ratio, 1, atTime, tc);
    scheduleParam(nodes.compressor.knee, 0, atTime, tc);
  }

  // 4. Gain (linear) & Mute
  const linearGain = strip.muted ? 0 : dbToLinear(clamp(strip.gainDb, -96, 24));
  scheduleParam(nodes.gain.gain, linearGain, atTime, tc);

  // 5. Stereo Panner
  scheduleParam(nodes.panner.pan, clamp(strip.pan, -1, 1), atTime, tc);
}

/**
 * Disconnects all internal Web Audio nodes in the channel strip.
 */
export function disposeChannelStrip(nodes: ChannelStripNodes): void {
  nodes.highPass.disconnect();
  nodes.eqLow.disconnect();
  nodes.eqMid.disconnect();
  nodes.eqHigh.disconnect();
  nodes.compressor.disconnect();
  nodes.gain.disconnect();
  nodes.panner.disconnect();
}
