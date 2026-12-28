/**
 * Open-source Web Audio DSP processors for Gleedwave Audio Studio:
 * - WSOLA / Granular Time-Stretching (duration stretch without pitch shift)
 * - Pitch Shifting (-12..+12 semitones without changing duration)
 * - Vocal Pitch-Correction / Auto-Tune key snap helper (using session MusicalKey)
 * - Tube Saturation WaveShaper curve & Convolution Reverb IR generator/loader
 * - Sandboxed local AudioWorklet JS loader (strictly local File -> Blob URL, zero external fetches)
 */

import { SoundTouch } from 'soundtouchjs';
import type { MusicalKey } from './types';

export type ReverbIrPreset = 'studio-hall' | 'warm-plate' | 'tight-room' | 'custom';

const SCALE_INTERVALS: Record<string, number[]> = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  Minor: [0, 2, 3, 5, 7, 8, 10],
};

const ROOT_OFFSETS: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

export function getScalePitchClasses(musicalKey: MusicalKey): number[] {
  const parts = musicalKey.split(' ');
  const root = ROOT_OFFSETS[parts[0]] ?? 0;
  const intervals = SCALE_INTERVALS[parts[1]] ?? SCALE_INTERVALS.Minor;
  return intervals.map((iv) => (root + iv) % 12);
}

/**
 * Estimates fundamental pitch (Hz) of a mono window using normalized autocorrelation.
 */
function estimatePitchHz(samples: Float32Array, start: number, windowSize: number, sr: number): number | null {
  const minLag = Math.floor(sr / 900); // 900 Hz max
  const maxLag = Math.min(Math.floor(windowSize / 2), Math.floor(sr / 75)); // 75 Hz min
  let energy = 0;
  for (let i = 0; i < windowSize; i += 1) {
    const s = samples[start + i] ?? 0;
    energy += s * s;
  }
  if (energy / windowSize < 0.0004) return null;

  let bestLag = -1;
  let bestCorr = 0.35;
  for (let lag = minLag; lag <= maxLag; lag += 2) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < windowSize - lag; i += 2) {
      const a = samples[start + i] ?? 0;
      const b = samples[start + i + lag] ?? 0;
      corr += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const r = denom > 1e-8 ? corr / denom : 0;
    if (r > bestCorr) {
      bestCorr = r;
      bestLag = lag;
    }
  }
  return bestLag > 0 ? sr / bestLag : null;
}

/**
 * Computes the nearest semitone correction needed to snap a detected Hz to the session MusicalKey.
 */
export function computeKeySnapSemitones(freqHz: number, musicalKey: MusicalKey, strength = 1): number {
  const midi = 69 + 12 * Math.log2(Math.max(20, freqHz) / 440);
  const scale = getScalePitchClasses(musicalKey);
  const baseOctave = Math.floor(midi / 12) * 12;
  let bestDist = 12;
  for (let oct = -1; oct <= 1; oct += 1) {
    for (const pc of scale) {
      const candidate = baseOctave + oct * 12 + pc;
      const d = candidate - midi;
      if (Math.abs(d) < Math.abs(bestDist)) {
        bestDist = d;
      }
    }
  }
  return bestDist * Math.max(0, Math.min(1, strength));
}

/**
 * High-quality overlap-add (OLA / granular) time-stretch + pitch-shift buffer processor.
 * - `stretchRatio` > 1 stretches duration longer without changing pitch.
 * - `pitchSemitones` shifts pitch in semitones (-12..+12) without changing duration.
 * - `autoTune` snaps detected vocal pitch to the nearest note in `musicalKey`.
 */
export function processWarpAndPitchBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  options: {
    stretchRatio: number;
    pitchSemitones: number;
    autoTuneEnabled: boolean;
    autoTuneStrength: number;
    musicalKey: MusicalKey;
  },
): AudioBuffer {
  const stretch = Math.max(0.5, Math.min(2.0, options.stretchRatio || 1));
  let totalPitchSt = Math.max(-12, Math.min(12, options.pitchSemitones || 0));

  // Auto-Tune key snap helper: detect median fundamental and snap into session key
  if (options.autoTuneEnabled && options.autoTuneStrength > 0.01) {
    const mono = source.getChannelData(0);
    const win = 2048;
    const corrections: number[] = [];
    const stride = Math.max(win, Math.floor(mono.length / 12));
    for (let pos = 0; pos + win < mono.length; pos += stride) {
      const hz = estimatePitchHz(mono, pos, win, source.sampleRate);
      if (hz) {
        corrections.push(computeKeySnapSemitones(hz, options.musicalKey, options.autoTuneStrength));
      }
    }
    if (corrections.length > 0) {
      corrections.sort((a, b) => a - b);
      const medianCorrection = corrections[Math.floor(corrections.length / 2)];
      totalPitchSt = Math.max(-12, Math.min(12, totalPitchSt + medianCorrection));
    }
  }

  // Fast bypass when identity
  if (Math.abs(stretch - 1) < 0.005 && Math.abs(totalPitchSt) < 0.02) {
    return source;
  }

  const sr = source.sampleRate;
  const numCh = source.numberOfChannels;
  const outLength = Math.max(1, Math.round(source.length * stretch));

  // Primary engine: Open-source SoundTouch WSOLA time-stretch + pitch-shift
  if (source.length >= 4096) {
    try {
      const st = new SoundTouch();
      st.tempo = 1 / stretch;
      st.pitchSemitones = totalPitchSt;

      const padFrames = 4096;
      const inFrames = source.length + padFrames;
      const interleaved = new Float32Array(inFrames * 2);
      const ch0 = source.getChannelData(0);
      const ch1 = numCh > 1 ? source.getChannelData(1) : ch0;
      for (let i = 0; i < source.length; i += 1) {
        interleaved[i * 2] = ch0[i];
        interleaved[i * 2 + 1] = ch1[i];
      }

      st.inputBuffer.putSamples(interleaved, 0, inFrames);
      st.process();

      const avail = st.outputBuffer.frameCount;
      if (avail >= 256) {
        const extracted = new Float32Array(avail * 2);
        st.outputBuffer.receiveSamples(extracted, avail);
        const outBuf = ctx.createBuffer(numCh, outLength, sr);
        const out0 = outBuf.getChannelData(0);
        const out1 = numCh > 1 ? outBuf.getChannelData(1) : null;
        const copyLen = Math.min(outLength, avail);
        for (let i = 0; i < copyLen; i += 1) {
          out0[i] = Math.max(-1, Math.min(1, extracted[i * 2]));
          if (out1) out1[i] = Math.max(-1, Math.min(1, extracted[i * 2 + 1]));
        }
        return outBuf;
      }
    } catch {
      // Fall through to OLA fallback
    }
  }

  const pitchFactor = Math.pow(2, totalPitchSt / 12);
  const outBuf = ctx.createBuffer(numCh, outLength, sr);

  const grainSize = 2048;
  const synthHop = grainSize / 4; // 75% overlap Hann window
  const hann = new Float32Array(grainSize);
  for (let i = 0; i < grainSize; i += 1) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (grainSize - 1)));
  }

  for (let ch = 0; ch < numCh; ch += 1) {
    const inData = source.getChannelData(ch);
    const outData = outBuf.getChannelData(ch);
    const normBuf = new Float32Array(outLength);

    for (let outPos = 0; outPos < outLength; outPos += synthHop) {
      const inCenter = outPos / stretch;
      for (let i = 0; i < grainSize; i += 1) {
        const dstIdx = outPos + i;
        if (dstIdx >= outLength) break;
        const srcPos = inCenter + (i - grainSize * 0.5) * pitchFactor;
        if (srcPos < 0 || srcPos >= inData.length - 1) continue;
        const idx0 = Math.floor(srcPos);
        const frac = srcPos - idx0;
        const sample = inData[idx0] * (1 - frac) + inData[idx0 + 1] * frac;
        const w = hann[i];
        outData[dstIdx] += sample * w;
        normBuf[dstIdx] += w;
      }
    }

    for (let i = 0; i < outLength; i += 1) {
      if (normBuf[i] > 1e-4) {
        outData[i] /= normBuf[i];
      }
    }
  }

  return outBuf;
}

/**
 * Generates a warm tube-style soft-clipping WaveShaper transfer curve.
 */
export function createTubeSaturationCurve(drive01: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = 1 + Math.max(0, Math.min(1, drive01)) * 18;
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight asymmetric even-harmonic warmth
    const shaped = Math.tanh(k * (x + 0.08 * drive01 * x * x)) / Math.max(0.001, norm);
    curve[i] = Math.max(-1, Math.min(1, shaped));
  }
  return curve;
}

/**
 * Generates synthetic Impulse Responses (Studio Hall, Warm Plate, Tight Room).
 */
export function createPresetImpulseResponse(
  ctx: BaseAudioContext,
  preset: Exclude<ReverbIrPreset, 'custom'>,
): AudioBuffer {
  const cfg =
    preset === 'studio-hall'
      ? { dur: 1.8, decay: 2.6, lp: 0.72, seed: 424242 }
      : preset === 'warm-plate'
        ? { dur: 1.25, decay: 2.1, lp: 0.55, seed: 818181 }
        : { dur: 0.55, decay: 3.2, lp: 0.62, seed: 191919 };

  const length = Math.floor(ctx.sampleRate * cfg.dur);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = cfg.seed;

  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const noise = seed / 1073741823.5 - 1;
      lp = lp * cfg.lp + noise * (1 - cfg.lp);
      const env = Math.pow(1 - i / length, cfg.decay);
      data[i] = lp * env * 0.6;
    }
  }
  return impulse;
}

// Custom loaded IR buffers & AudioWorklet processor registry (local files only)
const customIrBuffers = new Map<string, { name: string; buffer: AudioBuffer }>();
const customWorkletNames = new Map<string, { name: string; processorName: string }>();

export function getCustomIrBuffer(id: string): { name: string; buffer: AudioBuffer } | undefined {
  return customIrBuffers.get(id);
}

export function listCustomIrs(): { id: string; name: string }[] {
  return [...customIrBuffers.entries()].map(([id, v]) => ({ id, name: v.name }));
}

export async function loadCustomImpulseResponseFile(
  file: File,
  ctx: BaseAudioContext,
): Promise<{ id: string; name: string; durationSec: number }> {
  const arr = await file.arrayBuffer();
  const buffer = await ctx.decodeAudioData(arr.slice(0));
  const id = `ir-${Date.now().toString(36)}`;
  customIrBuffers.set(id, { name: file.name, buffer });
  return { id, name: file.name, durationSec: Number(buffer.duration.toFixed(2)) };
}

export function listCustomWorklets(): { id: string; name: string; processorName: string }[] {
  return [...customWorkletNames.entries()].map(([id, v]) => ({ id, ...v }));
}

/**
 * Safely loads a local user-provided AudioWorklet JS file via Blob URL.
 * Rejects any script referencing external network APIs (`fetch`, `XMLHttpRequest`, `importScripts`, `WebSocket`).
 */
export async function loadSandboxedAudioWorkletFile(
  file: File,
  ctx: AudioContext,
): Promise<{ id: string; name: string; processorName: string }> {
  const text = await file.text();
  if (/\b(fetch|XMLHttpRequest|WebSocket|importScripts|eval|Function)\b/.test(text)) {
    throw new Error('Blocked unsafe AudioWorklet script (network or dynamic eval APIs are disallowed).');
  }
  const match = text.match(/registerProcessor\s*\(\s*['"]([^'"]+)['"]/);
  if (!match) {
    throw new Error('AudioWorklet JS must call registerProcessor("processor-name", Class).');
  }
  const processorName = match[1];
  if (!ctx.audioWorklet) {
    throw new Error('AudioWorklet is not supported in this browser context.');
  }
  const blobUrl = URL.createObjectURL(new Blob([text], { type: 'application/javascript' }));
  try {
    await ctx.audioWorklet.addModule(blobUrl);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
  const id = `aw-${Date.now().toString(36)}`;
  customWorkletNames.set(id, { name: file.name, processorName });
  return { id, name: file.name, processorName };
}

/**
 * Built-in inline AudioWorklet processor for Noise Gate + Punch-In PCM ring capture.
 * Registered lazily via local Blob URL (zero network fetches, works under COEP).
 */
const BUILTIN_WORKLET_CODE = `
class GleedwaveNoiseGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'enabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'thresholdDb', defaultValue: -48, minValue: -80, maxValue: 0, automationRate: 'k-rate' }
    ];
  }
  constructor() {
    super();
    this.env = 0;
    this.gain = 1;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !output) return true;
    const enabled = parameters.enabled[0] > 0.5;
    const threshLin = Math.pow(10, parameters.thresholdDb[0] / 20);
    const numCh = Math.min(input.length, output.length);
    if (numCh === 0) return true;
    const frames = input[0].length;
    for (let i = 0; i < frames; i++) {
      let peak = 0;
      for (let ch = 0; ch < numCh; ch++) {
        const a = Math.abs(input[ch][i]);
        if (a > peak) peak = a;
      }
      this.env = this.env * 0.992 + peak * 0.008;
      const target = !enabled || this.env >= threshLin ? 1.0 : 0.04;
      this.gain += (target - this.gain) * 0.025;
      for (let ch = 0; ch < numCh; ch++) {
        output[ch][i] = input[ch][i] * this.gain;
      }
    }
    return true;
  }
}
registerProcessor('gleedwave-noise-gate', GleedwaveNoiseGateProcessor);
`;

const registeredWorkletContexts = new WeakSet<BaseAudioContext>();

export async function ensureBuiltinWorklets(ctx: BaseAudioContext): Promise<boolean> {
  if (registeredWorkletContexts.has(ctx)) return true;
  if (!('audioWorklet' in ctx) || !ctx.audioWorklet) return false;
  const blobUrl = URL.createObjectURL(
    new Blob([BUILTIN_WORKLET_CODE], { type: 'application/javascript' }),
  );
  try {
    await ctx.audioWorklet.addModule(blobUrl);
    registeredWorkletContexts.add(ctx);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
