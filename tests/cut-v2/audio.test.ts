import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDIO_STRIP,
  createChannelStrip,
  dbToLinear,
  disposeChannelStrip,
  updateAudioStrip,
} from '../../src/cut-v2/audio/channelStrip.ts';
import type {
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  DynamicsCompressorNodeLike,
  GainNodeLike,
  StereoPannerNodeLike,
} from '../../src/cut-v2/audio/channelStrip.ts';
import {
  LOUDNESS_TARGETS,
  computeTargetGainDb,
  measureLoudness,
} from '../../src/cut-v2/audio/lufsMeter.ts';
import {
  downsampleWaveformPeaks,
  extractWaveformPeaks,
} from '../../src/cut-v2/audio/waveforms.ts';

function assertClose(actual: number, expected: number, eps = 1e-3, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg ?? `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

interface ParamCall {
  method: 'setValueAtTime' | 'setTargetAtTime';
  value: number;
  atTime: number;
  timeConstant?: number;
}

class MockAudioParam implements AudioParamLike {
  value: number;
  calls: ParamCall[] = [];

  constructor(initial = 0) {
    this.value = initial;
  }

  setValueAtTime(value: number, startTime: number): this {
    this.value = value;
    this.calls.push({ method: 'setValueAtTime', value, atTime: startTime });
    return this;
  }

  setTargetAtTime(target: number, startTime: number, timeConstant: number): this {
    this.value = target;
    this.calls.push({ method: 'setTargetAtTime', value: target, atTime: startTime, timeConstant });
    return this;
  }
}

class MockAudioNode implements AudioNodeLike {
  connectedTo: AudioNodeLike[] = [];
  disconnectedCount = 0;

  connect(destination: AudioNodeLike): AudioNodeLike {
    this.connectedTo.push(destination);
    return destination;
  }

  disconnect(): void {
    this.disconnectedCount++;
    this.connectedTo = [];
  }
}

function createMockAudioContext(currentTime = 1.25): AudioContextLike & {
  nodes: MockAudioNode[];
} {
  const nodes: MockAudioNode[] = [];

  return {
    currentTime,
    nodes,
    createBiquadFilter(): BiquadFilterNodeLike {
      const node = Object.assign(new MockAudioNode(), {
        type: 'lowpass' as BiquadFilterType,
        frequency: new MockAudioParam(350),
        Q: new MockAudioParam(1),
        gain: new MockAudioParam(0),
      });
      nodes.push(node);
      return node;
    },
    createDynamicsCompressor(): DynamicsCompressorNodeLike {
      const node = Object.assign(new MockAudioNode(), {
        threshold: new MockAudioParam(-24),
        knee: new MockAudioParam(30),
        ratio: new MockAudioParam(12),
        attack: new MockAudioParam(0.003),
        release: new MockAudioParam(0.25),
      });
      nodes.push(node);
      return node;
    },
    createGain(): GainNodeLike {
      const node = Object.assign(new MockAudioNode(), {
        gain: new MockAudioParam(1),
      });
      nodes.push(node);
      return node;
    },
    createStereoPanner(): StereoPannerNodeLike {
      const node = Object.assign(new MockAudioNode(), {
        pan: new MockAudioParam(0),
      });
      nodes.push(node);
      return node;
    },
  };
}

function generateSine(
  freqHz: number,
  sampleRate: number,
  durationSec: number,
  amplitude = 1.0
): Float32Array {
  const len = Math.round(sampleRate * durationSec);
  const buf = new Float32Array(len);
  const omega = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < len; i++) {
    buf[i] = amplitude * Math.sin(omega * i);
  }
  return buf;
}

describe('channelStrip', () => {
  it('wires HPF -> 3-Band EQ -> Compressor -> Gain -> StereoPanner in order', () => {
    const ctx = createMockAudioContext(0.5);
    const strip = createChannelStrip(ctx);

    assert.equal(strip.input, strip.highPass);
    assert.equal(strip.output, strip.panner);
    assert.equal(strip.highPass.type, 'highpass');
    assert.equal(strip.eqLow.type, 'lowshelf');
    assert.equal(strip.eqMid.type, 'peaking');
    assert.equal(strip.eqHigh.type, 'highshelf');

    assert.deepEqual((strip.highPass as unknown as MockAudioNode).connectedTo, [strip.eqLow]);
    assert.deepEqual((strip.eqLow as unknown as MockAudioNode).connectedTo, [strip.eqMid]);
    assert.deepEqual((strip.eqMid as unknown as MockAudioNode).connectedTo, [strip.eqHigh]);
    assert.deepEqual((strip.eqHigh as unknown as MockAudioNode).connectedTo, [strip.compressor]);
    assert.deepEqual((strip.compressor as unknown as MockAudioNode).connectedTo, [strip.gain]);
    assert.deepEqual((strip.gain as unknown as MockAudioNode).connectedTo, [strip.panner]);

    // Defaults: bypassed HPF (10 Hz), bypassed compressor (ratio 1), unity gain, center pan
    assert.equal(strip.highPass.frequency.value, 10);
    assert.equal(strip.compressor.ratio.value, 1);
    assert.equal(strip.gain.gain.value, 1);
    assert.equal(strip.panner.pan.value, 0);
  });

  it('smoothly updates parameters via setTargetAtTime, supports mute/clamping, and disposes cleanly', () => {
    const ctx = createMockAudioContext(2.0);
    const strip = createChannelStrip(ctx);

    updateAudioStrip(
      strip,
      {
        ...DEFAULT_AUDIO_STRIP,
        highPassEnabled: true,
        highPassHz: 120,
        eqLowGainDb: 3,
        eqMidGainDb: -2,
        eqHighGainDb: 4,
        compressorEnabled: true,
        compressorThresholdDb: -20,
        compressorRatio: 6,
        gainDb: -6,
        pan: 0.75,
      },
      { timeConstantSec: 0.02 }
    );

    const hpParam = strip.highPass.frequency as unknown as MockAudioParam;
    const lastHp = hpParam.calls[hpParam.calls.length - 1];
    assert.equal(lastHp.method, 'setTargetAtTime');
    assert.equal(lastHp.value, 120);
    assert.equal(lastHp.atTime, 2.0);
    assert.equal(lastHp.timeConstant, 0.02);

    assert.equal(strip.eqLow.gain.value, 3);
    assert.equal(strip.eqMid.gain.value, -2);
    assert.equal(strip.eqHigh.gain.value, 4);
    assert.equal(strip.compressor.threshold.value, -20);
    assert.equal(strip.compressor.ratio.value, 6);
    assertClose(strip.gain.gain.value, dbToLinear(-6), 1e-5);
    assert.equal(strip.panner.pan.value, 0.75);

    // Muting forces gain to 0 and out-of-range pan clamps to [-1, 1]
    updateAudioStrip(strip, { ...DEFAULT_AUDIO_STRIP, muted: true, gainDb: 12, pan: 5 });
    assert.equal(strip.gain.gain.value, 0);
    assert.equal(strip.panner.pan.value, 1);

    disposeChannelStrip(strip);
    assert.equal(ctx.nodes.every((n) => n.disconnectedCount === 1), true);
  });
});

describe('lufsMeter', () => {
  it('returns -Infinity for silence and empty buffers', () => {
    const empty = measureLoudness(new Float32Array(0), 48000);
    assert.equal(empty.integratedLufs, -Infinity);
    assert.equal(empty.peakDbfs, -Infinity);
    assert.equal(empty.peakLinear, 0);

    const silence = measureLoudness(new Float32Array(48000), 48000);
    assert.equal(silence.integratedLufs, -Infinity);
    assert.equal(silence.momentaryLufs, -Infinity);
    assert.equal(silence.shortTermLufs, -Infinity);
    assert.equal(silence.peakDbfs, -Infinity);
  });

  it('matches ITU-R BS.1770-4 reference on 1 kHz 0 dBFS sine waves (48 kHz & 44.1 kHz)', () => {
    const mono48 = generateSine(1000, 48000, 4.0, 1.0);
    const monoRes = measureLoudness(mono48, 48000);
    // 1 kHz 0 dBFS mono sine = -3.01 LUFS, 0 dBFS peak
    assertClose(monoRes.integratedLufs, -3.01, 0.1);
    assertClose(monoRes.momentaryLufs, -3.01, 0.1);
    assertClose(monoRes.shortTermLufs, -3.01, 0.1);
    assertClose(monoRes.peakDbfs, 0, 0.01);

    // Dual-mono stereo sums two channels (+3.01 dB -> ~0.0 LUFS)
    const stereoRes = measureLoudness([mono48, mono48], 48000);
    assertClose(stereoRes.integratedLufs, 0.0, 0.1);

    // 44.1 kHz bilinear-transformed K-weighting
    const mono441 = generateSine(1000, 44100, 4.0, 1.0);
    const res441 = measureLoudness(mono441, 44100);
    assertClose(res441.integratedLufs, -3.01, 0.15);
  });

  it('applies K-weighting frequency curve and BS.1770-4 gating on silent pauses', () => {
    // 4 kHz sits on the +4 dB high shelf; 20 Hz is attenuated by the RLB high-pass
    const tone1k = measureLoudness(generateSine(1000, 48000, 2.0, 0.25), 48000);
    const tone4k = measureLoudness(generateSine(4000, 48000, 2.0, 0.25), 48000);
    const tone20 = measureLoudness(generateSine(20, 48000, 2.0, 0.25), 48000);

    assert.ok(tone4k.integratedLufs - tone1k.integratedLufs > 3.0, '4 kHz should be boosted ~+4 dB');
    assert.ok(tone1k.integratedLufs - tone20.integratedLufs > 8.0, '20 Hz should be strongly attenuated');

    // 2 s of tone followed by 4 s of digital silence:
    // Gated integrated LUFS should stay close to the active tone's LUFS, while latest momentary drops to -Infinity.
    const active = generateSine(1000, 48000, 2.0, 0.25);
    const combined = new Float32Array(48000 * 6);
    combined.set(active, 0);
    const gated = measureLoudness(combined, 48000);

    // Pure-silence blocks are gated out (ungated 2s/6s would be ~4.8 LU lower);
    // only the 3 overlapping 400ms blocks crossing the 2.0s boundary slightly lower the average (~0.34 LU).
    assertClose(gated.integratedLufs, tone1k.integratedLufs, 0.5);
    assert.ok(gated.integratedLufs > tone1k.integratedLufs - 1.0);
    assert.equal(gated.momentaryLufs, -Infinity);
    assert.equal(gated.shortTermLufs, -Infinity);
    assertClose(gated.maxMomentaryLufs, tone1k.integratedLufs, 0.15);
  });

  it('computes normalization gain for YouTube/podcast targets with optional peak ceiling', () => {
    assertClose(computeTargetGainDb(-20, LOUDNESS_TARGETS.youtube), 6);
    assertClose(computeTargetGainDb(-18, LOUDNESS_TARGETS.podcast), 2);
    // Peak ceiling prevents clipping: -20 LUFS -> -14 LUFS needs +6 dB, but peak at -3 dBFS with -1 dBFS ceiling caps at +2 dB
    assertClose(computeTargetGainDb(-20, LOUDNESS_TARGETS.youtube, -3, -1), 2);
    assert.equal(computeTargetGainDb(-Infinity, LOUDNESS_TARGETS.youtube), 0);
  });
});

describe('waveforms', () => {
  it('extracts interleaved [min, max] pairs from mono PCM buffers', () => {
    const pcm = new Float32Array([-0.5, 0.25, 0.75, -0.1, -0.9, 0.4, 0.1, 0.6]);
    const res = extractWaveformPeaks(pcm, { bucketCount: 2 });

    assert.equal(res.bucketCount, 2);
    assert.equal(res.channelCount, 1);
    assert.equal(res.peaks.length, 4);
    assertClose(res.peaks[0], -0.5);
    assertClose(res.peaks[1], 0.75);
    assertClose(res.peaks[2], -0.9);
    assertClose(res.peaks[3], 0.6);
    assertClose(res.peakAbs, 0.9);
  });

  it('supports multi-channel mix vs envelope modes and sample slicing', () => {
    // Opposite-phase stereo: averages to 0 in 'mix' mode, preserves [-1, +1] in 'envelope' mode
    const left = new Float32Array([1, 1, -0.5, -0.5]);
    const right = new Float32Array([-1, -1, 0.5, 0.5]);

    const mixed = extractWaveformPeaks([left, right], { bucketCount: 2, combineMode: 'mix' });
    assert.deepEqual(Array.from(mixed.peaks), [0, 0, 0, 0]);
    assert.equal(mixed.peakAbs, 0);

    const env = extractWaveformPeaks([left, right], { bucketCount: 2, combineMode: 'envelope' });
    assert.deepEqual(Array.from(env.peaks), [-1, 1, -0.5, 0.5]);
    assertClose(env.peakAbs, 1);

    // Slice second half only
    const sliced = extractWaveformPeaks(left, {
      bucketCount: 1,
      startSample: 2,
      endSample: 4,
    });
    assert.deepEqual(Array.from(sliced.peaks), [-0.5, -0.5]);
  });

  it('downsamples existing peak pairs accurately and handles empty inputs', () => {
    const src = new Float32Array([-0.2, 0.4, -0.8, 0.3, -0.1, 0.9, -0.3, 0.2]);
    const down = downsampleWaveformPeaks(src, 2);
    assert.equal(down.length, 4);
    assertClose(down[0], -0.8);
    assertClose(down[1], 0.4);
    assertClose(down[2], -0.3);
    assertClose(down[3], 0.9);

    const empty = extractWaveformPeaks(new Float32Array(0), { bucketCount: 4 });
    assert.equal(empty.peaks.length, 8);
    assert.equal(empty.peakAbs, 0);
    assert.equal(downsampleWaveformPeaks(new Float32Array(0), 4).length, 0);
  });
});
