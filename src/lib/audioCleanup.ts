export type AudioCleanupPresetId = 'raw' | 'voice-podcast' | 'warm-broadcast';

export interface AudioCleanupOptions {
  preset: AudioCleanupPresetId;
  noiseGateEnabled: boolean;
  noiseGateThresholdDb: number; // -60 .. -10 dB
}

export interface AudioCleanupPresetMeta {
  id: AudioCleanupPresetId;
  label: string;
  tagline: string;
  details: string;
  hpfHz: number;
  lowShelfHz: number;
  lowShelfDb: number;
  midCutHz: number;
  midCutDb: number;
  presenceHz: number;
  presenceDb: number;
  highShelfHz: number;
  highShelfDb: number;
  compThreshold: number;
  compRatio: number;
  compAttack: number;
  compRelease: number;
  makeupGain: number;
  normalizePeak: boolean;
}

export const AUDIO_CLEANUP_PRESETS: AudioCleanupPresetMeta[] = [
  {
    id: 'raw',
    label: 'Raw',
    tagline: 'Bypass (original signal)',
    details: 'No EQ, compression, or normalization.',
    hpfHz: 20,
    lowShelfHz: 150,
    lowShelfDb: 0,
    midCutHz: 280,
    midCutDb: 0,
    presenceHz: 3200,
    presenceDb: 0,
    highShelfHz: 6500,
    highShelfDb: 0,
    compThreshold: 0,
    compRatio: 1,
    compAttack: 0.005,
    compRelease: 0.15,
    makeupGain: 1,
    normalizePeak: false,
  },
  {
    id: 'voice-podcast',
    label: 'Voice / Podcast',
    tagline: 'HPF 80 Hz · Presence EQ · Limiter',
    details: 'Cuts rumble below 80 Hz, trims mud, boosts vocal clarity, and levels dynamics.',
    hpfHz: 80,
    lowShelfHz: 130,
    lowShelfDb: -1.0,
    midCutHz: 280,
    midCutDb: -2.2,
    presenceHz: 3200,
    presenceDb: 3.6,
    highShelfHz: 8500,
    highShelfDb: 1.2,
    compThreshold: -20,
    compRatio: 4,
    compAttack: 0.006,
    compRelease: 0.16,
    makeupGain: 1.35,
    normalizePeak: false,
  },
  {
    id: 'warm-broadcast',
    label: 'Warm Broadcast',
    tagline: 'Low-mid warmth · De-harsh · Normalize',
    details: 'Rich radio low-mids, tamed sibilance around 5.5 kHz, and peak loudness normalization.',
    hpfHz: 65,
    lowShelfHz: 165,
    lowShelfDb: 3.2,
    midCutHz: 340,
    midCutDb: -1.0,
    presenceHz: 5500,
    presenceDb: -2.6,
    highShelfHz: 10000,
    highShelfDb: 0.8,
    compThreshold: -22,
    compRatio: 4.5,
    compAttack: 0.008,
    compRelease: 0.2,
    makeupGain: 1.4,
    normalizePeak: true,
  },
];

export function getAudioCleanupMeta(id: AudioCleanupPresetId): AudioCleanupPresetMeta {
  return (
    AUDIO_CLEANUP_PRESETS.find((p) => p.id === id) ?? AUDIO_CLEANUP_PRESETS[0]
  );
}

export interface LiveCleanupChain {
  hpf: BiquadFilterNode;
  lowShelf: BiquadFilterNode;
  midCut: BiquadFilterNode;
  presence: BiquadFilterNode;
  highShelf: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  gateGain: GainNode;
  analyser: AnalyserNode;
  input: AudioNode;
  output: AudioNode;
}

/**
 * Builds a reusable Web Audio DSP chain (HPF → EQ → Compressor → Makeup → Noise Gate → Analyser)
 * usable on both live AudioContext playback and OfflineAudioContext WAV rendering.
 */
export function buildCleanupDspChain(
  ctx: BaseAudioContext,
  options: AudioCleanupOptions,
): LiveCleanupChain {
  const hpf = ctx.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.Q.value = 0.72;

  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = 'lowshelf';

  const midCut = ctx.createBiquadFilter();
  midCut.type = 'peaking';
  midCut.Q.value = 1.2;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.Q.value = 1.3;

  const highShelf = ctx.createBiquadFilter();
  highShelf.type = 'highshelf';

  const compressor = ctx.createDynamicsCompressor();
  compressor.knee.value = 12;

  const makeupGain = ctx.createGain();
  const gateGain = ctx.createGain();
  gateGain.gain.value = 1;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;

  hpf.connect(lowShelf);
  lowShelf.connect(midCut);
  midCut.connect(presence);
  presence.connect(highShelf);
  highShelf.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(gateGain);
  gateGain.connect(analyser);

  const chain: LiveCleanupChain = {
    hpf,
    lowShelf,
    midCut,
    presence,
    highShelf,
    compressor,
    makeupGain,
    gateGain,
    analyser,
    input: hpf,
    output: analyser,
  };

  applyCleanupParams(chain, options, ctx.currentTime);
  return chain;
}

export function applyCleanupParams(
  chain: LiveCleanupChain,
  options: AudioCleanupOptions,
  now = 0,
): void {
  const meta = getAudioCleanupMeta(options.preset);
  chain.hpf.frequency.setValueAtTime(meta.hpfHz, now);
  chain.lowShelf.frequency.setValueAtTime(meta.lowShelfHz, now);
  chain.lowShelf.gain.setValueAtTime(meta.lowShelfDb, now);
  chain.midCut.frequency.setValueAtTime(meta.midCutHz, now);
  chain.midCut.gain.setValueAtTime(meta.midCutDb, now);
  chain.presence.frequency.setValueAtTime(meta.presenceHz, now);
  chain.presence.gain.setValueAtTime(meta.presenceDb, now);
  chain.highShelf.frequency.setValueAtTime(meta.highShelfHz, now);
  chain.highShelf.gain.setValueAtTime(meta.highShelfDb, now);

  chain.compressor.threshold.setValueAtTime(meta.compThreshold, now);
  chain.compressor.ratio.setValueAtTime(meta.compRatio, now);
  chain.compressor.attack.setValueAtTime(meta.compAttack, now);
  chain.compressor.release.setValueAtTime(meta.compRelease, now);
  chain.makeupGain.gain.setValueAtTime(meta.makeupGain, now);
}

/**
 * Sample-accurate smooth noise gate applied to an AudioBuffer (attack ~6ms, release ~75ms)
 * so offline WAV exports match the real-time noise gate cleanly without clicks.
 */
function applyOfflineNoiseGate(buffer: AudioBuffer, thresholdDb: number): void {
  const threshLin = Math.pow(10, thresholdDb / 20);
  const sampleRate = buffer.sampleRate;
  const attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.006));
  const releaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.075));
  const envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.015));

  const numCh = buffer.numberOfChannels;
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numCh; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let env = 0;
  let gate = 0;
  const len = buffer.length;

  for (let i = 0; i < len; i += 1) {
    let peak = 0;
    for (let ch = 0; ch < numCh; ch += 1) {
      const a = Math.abs(channels[ch][i]);
      if (a > peak) peak = a;
    }
    env = envCoeff * env + (1 - envCoeff) * peak;
    const target = env >= threshLin ? 1 : 0.04;
    const coeff = target > gate ? attackCoeff : releaseCoeff;
    gate = coeff * gate + (1 - coeff) * target;
    for (let ch = 0; ch < numCh; ch += 1) {
      channels[ch][i] *= gate;
    }
  }
}

/** Peak normalizes an AudioBuffer to target peak (default -1 dBFS ≈ 0.891). */
function normalizeBufferPeak(buffer: AudioBuffer, targetPeak = 0.891): void {
  let maxAbs = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += 1) {
      const v = Math.abs(data[i]);
      if (v > maxAbs) maxAbs = v;
    }
  }
  if (maxAbs < 1e-4) return;
  const scale = targetPeak / maxAbs;
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.max(-0.99, Math.min(0.99, data[i] * scale));
    }
  }
}

/** Encodes a full AudioBuffer into a 16-bit PCM WAV Blob. */
export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const sampleRate = buffer.sampleRate;
  const frameCount = Math.max(1, buffer.length);
  const numChannels = buffer.numberOfChannels;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = frameCount * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < frameCount; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true,
      );
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Renders the trimmed slice [startSec..endSec] offline through Web Audio API
 * (`OfflineAudioContext`) with the active cleanup preset, optional Noise Gate,
 * and Warm Broadcast peak loudness normalization into a downloadable/handoff WAV Blob.
 */
export async function renderCleanedWavBlob(
  sourceBuffer: AudioBuffer,
  startSec: number,
  endSec: number,
  options: AudioCleanupOptions,
): Promise<Blob> {
  const sampleRate = sourceBuffer.sampleRate;
  const numChannels = sourceBuffer.numberOfChannels;
  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(sourceBuffer.length, Math.ceil(endSec * sampleRate));
  const frameCount = Math.max(1, endSample - startSample);

  const offline = new OfflineAudioContext(numChannels, frameCount, sampleRate);
  const sliced = offline.createBuffer(numChannels, frameCount, sampleRate);
  for (let ch = 0; ch < numChannels; ch += 1) {
    const src = sourceBuffer.getChannelData(ch);
    const dst = sliced.getChannelData(ch);
    dst.set(src.subarray(startSample, startSample + frameCount));
  }

  // Apply noise gate cleanly on the sliced input before compression/EQ if enabled
  if (options.noiseGateEnabled) {
    applyOfflineNoiseGate(sliced, options.noiseGateThresholdDb);
  }

  const srcNode = offline.createBufferSource();
  srcNode.buffer = sliced;

  const meta = getAudioCleanupMeta(options.preset);
  if (options.preset === 'raw') {
    srcNode.connect(offline.destination);
  } else {
    const chain = buildCleanupDspChain(offline, options);
    srcNode.connect(chain.input);
    chain.output.connect(offline.destination);
  }

  srcNode.start(0);
  const rendered = await offline.startRendering();

  if (meta.normalizePeak) {
    normalizeBufferPeak(rendered, 0.891);
  }

  return encodeAudioBufferToWav(rendered);
}
