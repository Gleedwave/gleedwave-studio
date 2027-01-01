import {
  decodeAudioAsset,
  getCachedAudioBuffer,
} from './audioAssetStore';
import {
  createPresetImpulseResponse,
  createTubeSaturationCurve,
  ensureBuiltinWorklets,
  getCustomIrBuffer,
  processWarpAndPitchBuffer,
} from './dspProcessors';
import { estimateLiveLufsFromSamples } from './lufsAnalyzer';
import {
  ensureRnnoiseWorklet,
  loadRnnoiseWasmModule,
  processBufferWithRnnoise,
} from './rnnoiseEngine';
import { fetchAndDecodeR2SoundClip } from './soundLibraryClient';
import { applySpectralHealRegions } from './spectralProcessor';
import { ensureProceduralSoundAsset } from './synthAndSounds';
import {
  dbToLinear,
  type AudioBus,
  type AudioClip,
  type AudioStudioProjectState,
  type AutomationParam,
  type AutomationPoint,
  type DawTrack,
  type EqBand,
  type EqFilterType,
  type FadeCurveType,
  type ProEqConfig,
  type SpectralHealRegion,
  type TrackFxConfig,
} from './types';

export { getCachedAudioBuffer };

function mapFilterType(type: EqFilterType): BiquadFilterType {
  switch (type) {
    case 'lowcut':
      return 'highpass';
    case 'lowshelf':
      return 'lowshelf';
    case 'highshelf':
      return 'highshelf';
    case 'highcut':
      return 'lowpass';
    case 'bell':
    default:
      return 'peaking';
  }
}

/**
 * Exact analytical biquad magnitude response (dB) at freqHz for a single EqBand,
 * following the RBJ Audio EQ Cookbook formulas (matches Web Audio BiquadFilterNode).
 */
export function evaluateBandResponseDb(band: EqBand, freqHz: number, sampleRate = 48000): number {
  if (!band.enabled) return 0;
  const f0 = Math.max(20, Math.min(sampleRate * 0.48, band.freq));
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const Q = Math.max(0.2, Math.min(12, band.q));
  const A = Math.pow(10, band.gainDb / 40);
  const alpha = sinW0 / (2 * Q);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (band.type === 'bell') {
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW0;
    a2 = 1 - alpha / A;
  } else if (band.type === 'lowshelf') {
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
    b2 = A * ((A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = (A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = -2 * ((A - 1) + (A + 1) * cosW0);
    a2 = (A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha;
  } else if (band.type === 'highshelf') {
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
    b2 = A * ((A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = (A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = 2 * ((A - 1) - (A + 1) * cosW0);
    a2 = (A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha;
  } else if (band.type === 'lowcut') {
    b0 = (1 + cosW0) / 2;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (band.type === 'highcut') {
    b0 = (1 - cosW0) / 2;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  }

  const w = (2 * Math.PI * freqHz) / sampleRate;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = Math.cos(2 * w);
  const sin2W = Math.sin(2 * w);

  const numRe = b0 + b1 * cosW + b2 * cos2W;
  const numIm = -b1 * sinW - b2 * sin2W;
  const denRe = a0 + a1 * cosW + a2 * cos2W;
  const denIm = -a1 * sinW - a2 * sin2W;

  const numMag2 = numRe * numRe + numIm * numIm;
  const denMag2 = Math.max(1e-18, denRe * denRe + denIm * denIm);
  const mag = Math.sqrt(numMag2 / denMag2);
  const db = 20 * Math.log10(Math.max(1e-6, mag));
  return Math.max(-24, Math.min(24, db));
}

export function evaluateProEqResponseDb(eq: ProEqConfig, freqHz: number): number {
  if (!eq.enabled) return 0;
  let totalDb = 0;
  for (const band of eq.bands) {
    totalDb += evaluateBandResponseDb(band, freqHz);
  }
  return Math.max(-18, Math.min(18, totalDb));
}

function computeGainMatchDb(eq: ProEqConfig): number {
  if (!eq.enabled || !eq.gainMatch) return 0;
  let sum = 0;
  let count = 0;
  for (const b of eq.bands) {
    if (b.enabled && b.type !== 'lowcut' && b.type !== 'highcut') {
      sum += b.gainDb;
      count += 1;
    }
  }
  if (count === 0) return 0;
  return Math.max(-9, Math.min(9, -(sum / count) * 0.65));
}

const presetIrCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

function getImpulseBuffer(
  ctx: BaseAudioContext,
  preset: 'studio-hall' | 'warm-plate' | 'tight-room' | 'custom',
  customIrId?: string | null,
): AudioBuffer {
  if (preset === 'custom' && customIrId) {
    const custom = getCustomIrBuffer(customIrId);
    if (custom) return custom.buffer;
  }
  const key = preset === 'custom' ? 'studio-hall' : preset;
  let map = presetIrCache.get(ctx);
  if (!map) {
    map = new Map();
    presetIrCache.set(ctx, map);
  }
  const existing = map.get(key);
  if (existing) return existing;
  const ir = createPresetImpulseResponse(ctx, key);
  map.set(key, ir);
  return ir;
}

/**
 * Evaluates an automation lane curve at song time `timeSec`.
 */
export function evaluateAutomationAt(
  points: AutomationPoint[] | undefined,
  timeSec: number,
  fallbackValue: number,
): number {
  if (!points || points.length === 0) return fallbackValue;
  const sorted = [...points].sort((a, b) => a.timeSec - b.timeSec);
  if (timeSec <= sorted[0].timeSec) return sorted[0].value;
  if (timeSec >= sorted[sorted.length - 1].timeSec) return sorted[sorted.length - 1].value;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = Math.max(1e-4, b.timeSec - a.timeSec);
      const t = (timeSec - a.timeSec) / span;
      if (b.curve === 'bezier') {
        // Smoothstep S-curve interpolation
        const s = t * t * (3 - 2 * t);
        return a.value + (b.value - a.value) * s;
      }
      return a.value + (b.value - a.value) * t;
    }
  }
  return fallbackValue;
}

function scheduleAutomationParam(
  param: AudioParam,
  points: AutomationPoint[] | undefined,
  fromSongSec: number,
  startCtxTime: number,
  endSongSec: number,
  transform: (val: number) => number,
): void {
  if (!points || points.length === 0) return;
  const sorted = [...points].sort((a, b) => a.timeSec - b.timeSec);
  const startVal = transform(evaluateAutomationAt(sorted, fromSongSec, sorted[0].value));
  param.cancelScheduledValues(startCtxTime);
  param.setValueAtTime(startVal, startCtxTime);

  for (let i = 0; i < sorted.length; i += 1) {
    const pt = sorted[i];
    if (pt.timeSec <= fromSongSec || pt.timeSec > endSongSec) continue;
    const when = startCtxTime + (pt.timeSec - fromSongSec);
    const val = transform(pt.value);
    if (pt.curve === 'bezier' && i > 0) {
      const prev = sorted[i - 1];
      const segStart = Math.max(fromSongSec, prev.timeSec);
      const segDur = pt.timeSec - segStart;
      if (segDur > 0.04) {
        const steps = 16;
        const curve = new Float32Array(steps);
        for (let k = 0; k < steps; k += 1) {
          const sampleT = segStart + (k / (steps - 1)) * segDur;
          curve[k] = transform(evaluateAutomationAt(sorted, sampleT, pt.value));
        }
        try {
          param.setValueCurveAtTime(curve, startCtxTime + (segStart - fromSongSec), segDur);
          continue;
        } catch {
          // fall back to linear ramp
        }
      }
    }
    param.linearRampToValueAtTime(val, when);
  }
}

function buildFadeCurve(
  direction: 'in' | 'out',
  curveType: FadeCurveType,
  baseGain: number,
  steps = 32,
): Float32Array<ArrayBuffer> {
  const arr = new Float32Array(new ArrayBuffer(steps * 4));
  for (let i = 0; i < steps; i += 1) {
    const u = i / (steps - 1);
    const norm =
      curveType === 'equal-power'
        ? direction === 'in'
          ? Math.sin(u * Math.PI * 0.5)
          : Math.cos(u * Math.PI * 0.5)
        : direction === 'in'
          ? u
          : 1 - u;
    arr[i] = Math.max(0.0001, norm * baseGain);
  }
  return arr;
}

/**
 * Computes automatic overlap crossfades between clips on the same track.
 */
export function computeTrackCrossfades(
  trackClips: AudioClip[],
): Map<string, { autoFadeInSec: number; autoFadeOutSec: number }> {
  const sorted = [...trackClips].sort((a, b) => a.startSec - b.startSec);
  const result = new Map<string, { autoFadeInSec: number; autoFadeOutSec: number }>();
  for (const c of sorted) {
    result.set(c.id, { autoFadeInSec: 0, autoFadeOutSec: 0 });
  }
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const aEnd = a.startSec + a.durationSec;
    if (aEnd > b.startSec + 0.02) {
      const overlap = Math.min(aEnd - b.startSec, a.durationSec * 0.5, b.durationSec * 0.5);
      const entryA = result.get(a.id)!;
      const entryB = result.get(b.id)!;
      entryA.autoFadeOutSec = Math.max(entryA.autoFadeOutSec, overlap);
      entryB.autoFadeInSec = Math.max(entryB.autoFadeInSec, overlap);
    }
  }
  return result;
}

interface LiveEqNodes {
  input: AudioNode;
  output: AudioNode;
  filters: BiquadFilterNode[];
  gainMatchNode: GainNode;
  dynamicsComp: DynamicsCompressorNode;
  limiter: DynamicsCompressorNode;
  update: (eq: ProEqConfig, now: number) => void;
  dispose: () => void;
}

function createLiveEqChain(ctx: BaseAudioContext, eq: ProEqConfig): LiveEqNodes {
  const filters: BiquadFilterNode[] = [];
  for (let i = 0; i < 6; i += 1) {
    const f = ctx.createBiquadFilter();
    filters.push(f);
    if (i > 0) {
      filters[i - 1].connect(f);
    }
  }
  const gainMatchNode = ctx.createGain();
  const dynamicsComp = ctx.createDynamicsCompressor();
  const limiter = ctx.createDynamicsCompressor();

  filters[filters.length - 1].connect(gainMatchNode);
  gainMatchNode.connect(dynamicsComp);
  dynamicsComp.connect(limiter);

  const apply = (cfg: ProEqConfig, now: number) => {
    for (let i = 0; i < 6; i += 1) {
      const band = cfg.bands[i];
      const f = filters[i];
      if (!band || !cfg.enabled || !band.enabled) {
        f.type = 'peaking';
        f.frequency.setTargetAtTime(1000, now, 0.015);
        f.Q.setTargetAtTime(1, now, 0.015);
        f.gain.setTargetAtTime(0, now, 0.015);
      } else {
        f.type = mapFilterType(band.type);
        f.frequency.setTargetAtTime(
          Math.max(20, Math.min(ctx.sampleRate * 0.45, band.freq)),
          now,
          0.015,
        );
        f.Q.setTargetAtTime(Math.max(0.2, Math.min(12, band.q)), now, 0.015);
        f.gain.setTargetAtTime(Math.max(-12, Math.min(12, band.gainDb)), now, 0.015);
      }
    }

    const compDb = computeGainMatchDb(cfg);
    gainMatchNode.gain.setTargetAtTime(dbToLinear(compDb), now, 0.02);

    if (cfg.enabled && (cfg.dynamicsEnabled || cfg.bassCompEnabled || cfg.hfCompEnabled)) {
      const extraComp =
        (cfg.bassCompEnabled ? cfg.bassCompAmount * 0.08 : 0) +
        (cfg.hfCompEnabled ? cfg.hfCompAmount * 0.06 : 0);
      dynamicsComp.threshold.setTargetAtTime(
        Math.max(-48, Math.min(0, cfg.dynamicsThreshold - extraComp)),
        now,
        0.02,
      );
      dynamicsComp.ratio.setTargetAtTime(Math.max(1, Math.min(20, cfg.dynamicsRatio)), now, 0.02);
      dynamicsComp.attack.setTargetAtTime(
        Math.max(0.001, Math.min(0.2, cfg.dynamicsAttack)),
        now,
        0.02,
      );
      dynamicsComp.release.setTargetAtTime(
        Math.max(0.02, Math.min(1.0, cfg.dynamicsRelease)),
        now,
        0.02,
      );
    } else {
      dynamicsComp.threshold.setTargetAtTime(0, now, 0.02);
      dynamicsComp.ratio.setTargetAtTime(1, now, 0.02);
    }

    if (cfg.enabled && cfg.limiterEnabled) {
      limiter.threshold.setTargetAtTime(-1.2, now, 0.015);
      limiter.ratio.setTargetAtTime(14, now, 0.015);
      limiter.attack.setTargetAtTime(0.002, now, 0.01);
      limiter.release.setTargetAtTime(0.07, now, 0.01);
    } else {
      limiter.threshold.setTargetAtTime(0, now, 0.015);
      limiter.ratio.setTargetAtTime(1, now, 0.015);
    }
  };

  apply(eq, ctx.currentTime);

  return {
    input: filters[0],
    output: limiter,
    filters,
    gainMatchNode,
    dynamicsComp,
    limiter,
    update: apply,
    dispose: () => {
      try {
        limiter.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

interface LiveBusStrip {
  busId: string;
  input: GainNode;
  output: GainNode;
  update: (bus: AudioBus, now: number) => void;
  dispose: () => void;
}

function createLiveBusStrip(ctx: BaseAudioContext, bus: AudioBus): LiveBusStrip {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

  let convolver: ConvolverNode | null = null;
  let delay: DelayNode | null = null;
  let delayFb: GainNode | null = null;
  let comp: DynamicsCompressorNode | null = null;
  let tail: AudioNode = input;

  if (bus.kind === 'reverb') {
    if (typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext) {
      const revDelay = ctx.createDelay(0.12);
      revDelay.delayTime.value = 0.04;
      const revFb = ctx.createGain();
      revFb.gain.value = 0.44;
      const revDamp = ctx.createBiquadFilter();
      revDamp.type = 'lowpass';
      revDamp.frequency.value = 3400;
      tail.connect(revDelay);
      revDelay.connect(revDamp);
      revDamp.connect(revFb);
      revFb.connect(revDelay);
      tail = revDamp;
    } else {
      convolver = ctx.createConvolver();
      convolver.buffer = getImpulseBuffer(ctx, bus.reverbIr);
      tail.connect(convolver);
      tail = convolver;
    }
  } else if (bus.kind === 'delay') {
    delay = ctx.createDelay(1.2);
    delay.delayTime.value = bus.delayTime;
    delayFb = ctx.createGain();
    delayFb.gain.value = bus.delayFeedback;
    tail.connect(delay);
    delay.connect(delayFb);
    delayFb.connect(delay);
    tail = delay;
  } else {
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 1 + bus.compAmount * 5;
    tail.connect(comp);
    tail = comp;
  }

  if (panner) {
    tail.connect(panner);
    panner.connect(output);
  } else {
    tail.connect(output);
  }

  const update = (next: AudioBus, now: number) => {
    output.gain.setTargetAtTime(next.muted ? 0 : dbToLinear(next.volumeDb), now, 0.015);
    if (panner) panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, next.pan)), now, 0.015);
    if (delay) delay.delayTime.setTargetAtTime(Math.max(0.05, Math.min(1.0, next.delayTime)), now, 0.02);
    if (delayFb) delayFb.gain.setTargetAtTime(Math.max(0, Math.min(0.85, next.delayFeedback)), now, 0.02);
    if (comp) comp.ratio.setTargetAtTime(1 + next.compAmount * 6, now, 0.02);
  };
  update(bus, ctx.currentTime);

  return {
    busId: bus.id,
    input,
    output,
    update,
    dispose: () => {
      try {
        output.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

interface LiveTrackStrip {
  trackId: string;
  input: AudioNode;
  output: AudioNode;
  analyser: AnalyserNode;
  analyserL: AnalyserNode;
  analyserR: AnalyserNode;
  trackGain: GainNode;
  panner: StereoPannerNode | null;
  sidechainGain: GainNode;
  eqFilters: BiquadFilterNode[];
  sendGains: Map<string, GainNode>;
  update: (track: DawTrack, audible: boolean, now: number) => void;
  applyAutomation: (
    track: DawTrack,
    audible: boolean,
    fromSongSec: number,
    startCtxTime: number,
    endSongSec: number,
  ) => void;
  dispose: () => void;
}

function createLiveTrackStrip(
  ctx: BaseAudioContext,
  track: DawTrack,
  audible: boolean,
  buses: Map<string, LiveBusStrip>,
  workletsReady: boolean,
  rnnoiseReady: boolean,
  rnnoiseModule: WebAssembly.Module | null,
): LiveTrackStrip {
  const eqChain = createLiveEqChain(ctx, track.eq);

  // AI Voice Cleanup (RNNoise WASM AudioWorklet when available)
  let rnnoiseNode: AudioWorkletNode | null = null;
  if (rnnoiseReady && typeof AudioWorkletNode !== 'undefined') {
    try {
      rnnoiseNode = new AudioWorkletNode(ctx, 'gleedwave-rnnoise-enhancer', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      if (rnnoiseModule) {
        rnnoiseNode.port.postMessage({ type: 'init-wasm', module: rnnoiseModule });
      }
    } catch {
      rnnoiseNode = null;
    }
  }

  // Noise Gate (AudioWorklet when available, else GainNode fallback)
  let gateNode: AudioNode | null = null;
  if (workletsReady && typeof AudioWorkletNode !== 'undefined') {
    try {
      gateNode = new AudioWorkletNode(ctx, 'gleedwave-noise-gate');
    } catch {
      gateNode = null;
    }
  }

  // De-Esser (high-frequency peaking cut)
  const deEsserFilter = ctx.createBiquadFilter();
  deEsserFilter.type = 'peaking';
  deEsserFilter.Q.value = 3.2;

  // Compressor + Sidechain Ducking Gain
  const comp = ctx.createDynamicsCompressor();
  const sidechainGain = ctx.createGain();
  sidechainGain.gain.value = 1;

  // Tube Saturation
  const satShaper = ctx.createWaveShaper();
  satShaper.oversample = '2x';
  const satWet = ctx.createGain();
  const satDry = ctx.createGain();
  const satSum = ctx.createGain();

  // Stereo Widener (Mid-Side matrix using channel splitter/merger)
  const widenerIn = ctx.createGain();
  const widenerOut = ctx.createGain();
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);
  const sideBoostL = ctx.createGain();
  const sideBoostR = ctx.createGain();
  widenerIn.connect(widenerOut);
  widenerIn.connect(splitter);
  splitter.connect(sideBoostL, 0);
  splitter.connect(sideBoostR, 1);
  sideBoostL.connect(merger, 0, 1);
  sideBoostR.connect(merger, 0, 0);
  merger.connect(widenerOut);

  const limiter = ctx.createDynamicsCompressor();
  const busSum = ctx.createGain();
  busSum.gain.value = 1;

  // Parallel Reverb (Convolution IR), Delay, Chorus
  const reverbConvolver = ctx.createConvolver();
  reverbConvolver.buffer = getImpulseBuffer(ctx, track.fx.reverbIr, track.fx.customIrId);
  let lastIrKey = `${track.fx.reverbIr}:${track.fx.customIrId ?? ''}`;
  const reverbWet = ctx.createGain();

  const delayNode = ctx.createDelay(1.0);
  const delayFb = ctx.createGain();
  delayFb.gain.value = 0.34;
  const delayWet = ctx.createGain();

  const chorusDelay = ctx.createDelay(0.1);
  chorusDelay.delayTime.value = 0.018;
  const chorusLfo = ctx.createOscillator();
  const chorusLfoGain = ctx.createGain();
  chorusLfo.frequency.value = 1.4;
  chorusLfoGain.gain.value = 0.0038;
  chorusLfo.connect(chorusLfoGain);
  chorusLfoGain.connect(chorusDelay.delayTime);
  chorusLfo.start(0);
  const chorusWet = ctx.createGain();

  const trackGain = ctx.createGain();
  const muteGain = ctx.createGain();
  muteGain.gain.value = 1;
  const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  const hrtfPanner = typeof ctx.createPanner === 'function' ? ctx.createPanner() : null;
  if (hrtfPanner) {
    hrtfPanner.panningModel = 'HRTF';
    hrtfPanner.distanceModel = 'inverse';
    hrtfPanner.refDistance = 1;
    hrtfPanner.maxDistance = 12;
    hrtfPanner.rolloffFactor = 0.75;
    hrtfPanner.coneInnerAngle = 360;
  }
  const bedGain = ctx.createGain();
  const objectGain = ctx.createGain();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.78;

  const meterSplitter = ctx.createChannelSplitter(2);
  const analyserL = ctx.createAnalyser();
  analyserL.fftSize = 512;
  analyserL.smoothingTimeConstant = 0.72;
  const analyserR = ctx.createAnalyser();
  analyserR.fftSize = 512;
  analyserR.smoothingTimeConstant = 0.72;

  // Wire serial chain: [RNNoise] -> EQ -> [Gate] -> DeEsser -> Comp -> SidechainGain -> Saturation -> Widener -> Parallel FX -> Limiter -> (Bed StereoPan | Object HRTF 3D Pan) -> Gain -> MuteGain -> Analyser
  const stripInput: AudioNode = rnnoiseNode ?? eqChain.input;
  if (rnnoiseNode) {
    rnnoiseNode.connect(eqChain.input);
  }
  let tail: AudioNode = eqChain.output;
  if (gateNode) {
    tail.connect(gateNode);
    tail = gateNode;
  }
  tail.connect(deEsserFilter);
  deEsserFilter.connect(comp);
  comp.connect(sidechainGain);

  // Saturation parallel dry/wet
  sidechainGain.connect(satDry);
  sidechainGain.connect(satShaper);
  satShaper.connect(satWet);
  satDry.connect(satSum);
  satWet.connect(satSum);

  satSum.connect(widenerIn);
  widenerOut.connect(busSum);

  // Parallel Reverb
  widenerOut.connect(reverbConvolver);
  reverbConvolver.connect(reverbWet);
  reverbWet.connect(busSum);

  // Parallel Delay
  widenerOut.connect(delayNode);
  delayNode.connect(delayFb);
  delayFb.connect(delayNode);
  delayNode.connect(delayWet);
  delayWet.connect(busSum);

  // Parallel Chorus
  widenerOut.connect(chorusDelay);
  chorusDelay.connect(chorusWet);
  chorusWet.connect(busSum);

  busSum.connect(limiter);
  if (panner && hrtfPanner) {
    limiter.connect(bedGain);
    bedGain.connect(panner);
    panner.connect(trackGain);

    limiter.connect(objectGain);
    objectGain.connect(hrtfPanner);
    hrtfPanner.connect(trackGain);
  } else if (panner) {
    limiter.connect(panner);
    panner.connect(trackGain);
  } else {
    limiter.connect(trackGain);
  }
  trackGain.connect(muteGain);
  muteGain.connect(analyser);
  muteGain.connect(meterSplitter);
  meterSplitter.connect(analyserL, 0);
  meterSplitter.connect(analyserR, 1);

  // Per-track Sends to Buses
  const sendGains = new Map<string, GainNode>();
  for (const [busId, busStrip] of buses.entries()) {
    const sg = ctx.createGain();
    sg.gain.value = 0;
    muteGain.connect(sg);
    sg.connect(busStrip.input);
    sendGains.set(busId, sg);
  }

  const applyFx = (fx: TrackFxConfig, now: number) => {
    if (rnnoiseNode && 'parameters' in rnnoiseNode) {
      const rParams = rnnoiseNode.parameters;
      rParams.get('enabled')?.setTargetAtTime(fx.enhanceVoiceEnabled ? 1 : 0, now, 0.01);
      rParams
        .get('strength')
        ?.setTargetAtTime(Math.max(0, Math.min(1, fx.enhanceVoiceStrength ?? 0.75)), now, 0.01);
      rParams.get('bypass')?.setTargetAtTime(fx.enhanceVoiceBypass ? 1 : 0, now, 0.01);
    }
    if (gateNode && 'parameters' in gateNode) {
      const params = (gateNode as AudioWorkletNode).parameters;
      params.get('enabled')?.setTargetAtTime(fx.noiseGateEnabled ? 1 : 0, now, 0.01);
      params.get('thresholdDb')?.setTargetAtTime(fx.noiseGateThreshold, now, 0.01);
    }

    // De-Esser
    deEsserFilter.frequency.setTargetAtTime(
      Math.max(4000, Math.min(10000, fx.deEsserFreq)),
      now,
      0.015,
    );
    deEsserFilter.gain.setTargetAtTime(
      fx.deEsserEnabled ? -Math.max(0, Math.min(1, fx.deEsserAmount)) * 10 : 0,
      now,
      0.015,
    );

    // Compressor
    const activeComp = fx.compAmount > 0.01;
    const effThreshold = activeComp
      ? Math.min(fx.compThreshold, -6 - fx.compAmount * 30)
      : 0;
    const effRatio = activeComp ? Math.max(fx.compRatio, 1 + fx.compAmount * 9) : 1;
    comp.threshold.setTargetAtTime(Math.max(-48, Math.min(0, effThreshold)), now, 0.02);
    comp.ratio.setTargetAtTime(Math.max(1, Math.min(20, effRatio)), now, 0.02);
    comp.attack.setTargetAtTime(Math.max(0.001, Math.min(0.2, fx.compAttack)), now, 0.02);
    comp.release.setTargetAtTime(Math.max(0.02, Math.min(1.0, fx.compRelease)), now, 0.02);

    // Saturation
    if (fx.saturationEnabled && fx.saturationDrive > 0.01) {
      satShaper.curve = createTubeSaturationCurve(fx.saturationDrive);
      satWet.gain.setTargetAtTime(Math.min(0.85, fx.saturationDrive), now, 0.02);
      satDry.gain.setTargetAtTime(1 - Math.min(0.5, fx.saturationDrive * 0.5), now, 0.02);
    } else {
      satWet.gain.setTargetAtTime(0, now, 0.02);
      satDry.gain.setTargetAtTime(1, now, 0.02);
    }

    // Stereo Widener (100% = neutral, <100% = mono blend, >100% = wider)
    const widthDelta = (Math.max(0, Math.min(200, fx.stereoWidth)) - 100) / 100;
    const cross = -widthDelta * 0.25;
    sideBoostL.gain.setTargetAtTime(cross, now, 0.02);
    sideBoostR.gain.setTargetAtTime(cross, now, 0.02);

    // Convolution Reverb IR swap if changed
    const nextIrKey = `${fx.reverbIr}:${fx.customIrId ?? ''}`;
    if (nextIrKey !== lastIrKey) {
      lastIrKey = nextIrKey;
      try {
        reverbConvolver.buffer = getImpulseBuffer(ctx, fx.reverbIr, fx.customIrId);
      } catch {
        // ignore
      }
    }
    reverbWet.gain.setTargetAtTime(Math.max(0, Math.min(1, fx.reverbMix)) * 0.75, now, 0.02);
    delayNode.delayTime.setTargetAtTime(Math.max(0.05, Math.min(0.85, fx.delayTime)), now, 0.02);
    delayWet.gain.setTargetAtTime(Math.max(0, Math.min(1, fx.delayMix)) * 0.65, now, 0.02);
    chorusWet.gain.setTargetAtTime(Math.max(0, Math.min(1, fx.chorusMix)) * 0.55, now, 0.02);

    if (fx.limiterEnabled) {
      limiter.threshold.setTargetAtTime(Math.max(-12, Math.min(0, fx.limiterCeiling)), now, 0.015);
      limiter.ratio.setTargetAtTime(16, now, 0.015);
      limiter.attack.setTargetAtTime(0.002, now, 0.01);
      limiter.release.setTargetAtTime(0.06, now, 0.01);
    } else {
      limiter.threshold.setTargetAtTime(0, now, 0.015);
      limiter.ratio.setTargetAtTime(1, now, 0.015);
    }
  };

  const update = (nextTrack: DawTrack, isAudible: boolean, now: number) => {
    eqChain.update(nextTrack.eq, now);
    applyFx(nextTrack.fx, now);
    const polarity = nextTrack.phaseInvert ? -1 : 1;
    const baseGain = nextTrack.pfl ? 1 : dbToLinear(nextTrack.volumeDb);
    const gainVal = isAudible ? baseGain * polarity : 0;
    trackGain.gain.setTargetAtTime(gainVal, now, 0.015);
    if (panner) {
      panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, nextTrack.pan)), now, 0.015);
    }
    if (hrtfPanner) {
      const isObj = nextTrack.spatialMode === 'object';
      bedGain.gain.setTargetAtTime(isObj ? 0 : 1, now, 0.02);
      objectGain.gain.setTargetAtTime(isObj ? 1 : 0, now, 0.02);
      const sx = Math.max(-1, Math.min(1, nextTrack.spatialPos?.x ?? nextTrack.pan)) * 3.0;
      const sy = Math.max(0, Math.min(1, nextTrack.spatialPos?.z ?? 0)) * 2.2;
      const sz = -Math.max(-1, Math.min(1, nextTrack.spatialPos?.y ?? 0.75)) * 3.0;
      if (hrtfPanner.positionX) {
        hrtfPanner.positionX.setTargetAtTime(sx, now, 0.02);
        hrtfPanner.positionY.setTargetAtTime(sy, now, 0.02);
        hrtfPanner.positionZ.setTargetAtTime(sz, now, 0.02);
      } else if (typeof hrtfPanner.setPosition === 'function') {
        hrtfPanner.setPosition(sx, sy, sz);
      }
    }
    for (const [busId, sg] of sendGains.entries()) {
      const sendLevel = isAudible ? Math.max(0, Math.min(1, nextTrack.sends?.[busId] ?? 0)) : 0;
      sg.gain.setTargetAtTime(sendLevel * 0.8, now, 0.02);
    }
  };

  const applyAutomation = (
    nextTrack: DawTrack,
    isAudible: boolean,
    fromSongSec: number,
    startCtxTime: number,
    endSongSec: number,
  ) => {
    if (!isAudible) return;
    const auto = nextTrack.automation;
    if (!auto) return;
    if (auto.volume && auto.volume.length > 0) {
      scheduleAutomationParam(trackGain.gain, auto.volume, fromSongSec, startCtxTime, endSongSec, (db) =>
        dbToLinear(db),
      );
    }
    if (auto.mute && auto.mute.length > 0) {
      scheduleAutomationParam(muteGain.gain, auto.mute, fromSongSec, startCtxTime, endSongSec, (m) =>
        m >= 0.5 ? 0 : 1,
      );
    }
    if (panner && auto.pan && auto.pan.length > 0) {
      scheduleAutomationParam(panner.pan, auto.pan, fromSongSec, startCtxTime, endSongSec, (p) =>
        Math.max(-1, Math.min(1, p)),
      );
    }
    if (auto.eq1Gain && auto.eq1Gain.length > 0 && eqChain.filters[0]) {
      scheduleAutomationParam(eqChain.filters[0].gain, auto.eq1Gain, fromSongSec, startCtxTime, endSongSec, (g) =>
        Math.max(-12, Math.min(12, g)),
      );
    }
    if (auto.eq1Freq && auto.eq1Freq.length > 0 && eqChain.filters[0]) {
      scheduleAutomationParam(
        eqChain.filters[0].frequency,
        auto.eq1Freq,
        fromSongSec,
        startCtxTime,
        endSongSec,
        (f) => Math.max(20, Math.min(20000, f)),
      );
    }
    if (auto.eq4Gain && auto.eq4Gain.length > 0 && eqChain.filters[3]) {
      scheduleAutomationParam(eqChain.filters[3].gain, auto.eq4Gain, fromSongSec, startCtxTime, endSongSec, (g) =>
        Math.max(-12, Math.min(12, g)),
      );
    }
    if (auto.eq4Freq && auto.eq4Freq.length > 0 && eqChain.filters[3]) {
      scheduleAutomationParam(
        eqChain.filters[3].frequency,
        auto.eq4Freq,
        fromSongSec,
        startCtxTime,
        endSongSec,
        (f) => Math.max(20, Math.min(20000, f)),
      );
    }
  };

  update(track, audible, ctx.currentTime);

  return {
    trackId: track.id,
    input: stripInput,
    output: analyser,
    analyser,
    analyserL,
    analyserR,
    trackGain,
    panner,
    sidechainGain,
    eqFilters: eqChain.filters,
    sendGains,
    update,
    applyAutomation,
    dispose: () => {
      try {
        chorusLfo.stop();
        chorusLfo.disconnect();
      } catch {
        // ignore
      }
      for (const sg of sendGains.values()) {
        try {
          sg.disconnect();
        } catch {
          // ignore
        }
      }
      eqChain.dispose();
      try {
        analyser.disconnect();
        meterSplitter.disconnect();
        analyserL.disconnect();
        analyserR.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

export function isTrackAudible(track: DawTrack, allTracks: DawTrack[]): boolean {
  const anyPfl = allTracks.some((t) => Boolean(t.pfl));
  if (anyPfl) return Boolean(track.pfl);
  if (track.muted) return false;
  const anySolo = allTracks.some((t) => t.solo);
  if (anySolo && !track.solo) return false;
  return true;
}

export function getProjectEndSeconds(state: AudioStudioProjectState): number {
  let maxSec = 32;
  for (const clip of state.clips) {
    const end = clip.startSec + clip.durationSec;
    if (end > maxSec) maxSec = end;
  }
  return Math.max(16, Math.ceil(maxSec + 2));
}

async function resolveAssetAudioBuffer(
  assetId: string,
  ctx: BaseAudioContext,
  bpm: number,
): Promise<AudioBuffer | null> {
  const cached = getCachedAudioBuffer(assetId);
  if (cached) return cached;
  if (assetId.startsWith('proc-')) {
    const res = await ensureProceduralSoundAsset(assetId, bpm);
    return res.buffer;
  }
  if (assetId.startsWith('r2-')) {
    return fetchAndDecodeR2SoundClip(assetId, ctx);
  }
  return decodeAudioAsset(assetId, ctx);
}

function scheduleClip(
  ctx: BaseAudioContext,
  trackInput: AudioNode,
  clip: AudioClip,
  rawBuffer: AudioBuffer,
  state: AudioStudioProjectState,
  playbackOffsetSec: number,
  contextStartTime: number,
  crossfade: { autoFadeInSec: number; autoFadeOutSec: number },
  endLimitSec?: number,
  spectralRegions?: SpectralHealRegion[],
): AudioBufferSourceNode | null {
  const clipStart = clip.startSec;
  const clipEnd = clip.startSec + clip.durationSec;
  if (clipEnd <= playbackOffsetSec) return null;
  if (endLimitSec !== undefined && clipStart >= endLimitSec) return null;

  // Apply Warp / Tempo-Sync, Time-Stretch, Pitch Shift, or Auto-Tune when active
  let effectiveStretch = clip.stretchRatio || 1;
  if (clip.warpEnabled && clip.sourceBpm && clip.sourceBpm > 0) {
    effectiveStretch *= clip.sourceBpm / Math.max(40, state.bpm);
  }
  const needsDsp =
    Math.abs(effectiveStretch - 1) > 0.01 ||
    Math.abs(clip.pitchSemitones || 0) > 0.05 ||
    clip.autoTuneEnabled;

  let buffer = needsDsp
    ? processWarpAndPitchBuffer(ctx, rawBuffer, {
        stretchRatio: effectiveStretch,
        pitchSemitones: clip.pitchSemitones || 0,
        autoTuneEnabled: clip.autoTuneEnabled,
        autoTuneStrength: clip.autoTuneStrength ?? 0.7,
        musicalKey: state.musicalKey,
      })
    : rawBuffer;

  if (spectralRegions && spectralRegions.length > 0) {
    buffer = applySpectralHealRegions(ctx, buffer, clip.startSec, spectralRegions);
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  if (clip.durationSec > buffer.duration + 0.1) {
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = buffer.duration;
  }

  const clipGain = ctx.createGain();
  const baseGain = dbToLinear(clip.gainDb || 0);
  clipGain.gain.value = baseGain;

  const whenStart =
    clipStart >= playbackOffsetSec
      ? contextStartTime + (clipStart - playbackOffsetSec)
      : contextStartTime;

  const elapsedIntoClip = Math.max(0, playbackOffsetSec - clipStart);
  const remainingClipDur = Math.max(0.02, clip.durationSec - elapsedIntoClip);
  const clampedDur =
    endLimitSec !== undefined
      ? Math.min(
          remainingClipDur,
          Math.max(0.02, endLimitSec - Math.max(clipStart, playbackOffsetSec)),
        )
      : remainingClipDur;

  // Non-destructive fade-in / fade-out + automatic overlap crossfade
  const effFadeIn = Math.min(
    clip.durationSec * 0.48,
    Math.max(clip.fadeInSec || 0, crossfade.autoFadeInSec),
  );
  const effFadeOut = Math.min(
    clip.durationSec * 0.48,
    Math.max(clip.fadeOutSec || 0, crossfade.autoFadeOutSec),
  );
  const curveType: FadeCurveType = clip.fadeCurve === 'linear' ? 'linear' : 'equal-power';

  if (effFadeIn > 0.02 && elapsedIntoClip < effFadeIn) {
    const remFadeIn = Math.min(clampedDur, effFadeIn - elapsedIntoClip);
    if (remFadeIn > 0.01) {
      const curve = buildFadeCurve('in', curveType, baseGain, 24);
      try {
        clipGain.gain.setValueCurveAtTime(curve, whenStart, remFadeIn);
      } catch {
        clipGain.gain.setValueAtTime(0.0001, whenStart);
        clipGain.gain.linearRampToValueAtTime(baseGain, whenStart + remFadeIn);
      }
    }
  }

  if (effFadeOut > 0.02) {
    const fadeOutSongStart = clipEnd - effFadeOut;
    const fadeOutCtxStart =
      fadeOutSongStart >= playbackOffsetSec
        ? contextStartTime + (fadeOutSongStart - playbackOffsetSec)
        : whenStart;
    const fadeOutDur = Math.min(
      effFadeOut,
      Math.max(0.01, whenStart + clampedDur - fadeOutCtxStart),
    );
    if (fadeOutDur > 0.01 && fadeOutCtxStart < whenStart + clampedDur) {
      const curve = buildFadeCurve('out', curveType, baseGain, 24);
      try {
        clipGain.gain.setValueCurveAtTime(curve, fadeOutCtxStart, fadeOutDur);
      } catch {
        clipGain.gain.setValueAtTime(baseGain, fadeOutCtxStart);
        clipGain.gain.linearRampToValueAtTime(0.0001, fadeOutCtxStart + fadeOutDur);
      }
    }
  }

  const sourceOffset = ((clip.trimOffsetSec || 0) + elapsedIntoClip) % Math.max(0.1, buffer.duration);

  src.connect(clipGain);
  clipGain.connect(trackInput);

  try {
    src.start(whenStart, sourceOffset, clampedDur);
  } catch {
    return null;
  }
  return src;
}

export class AudioDawEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterEq: LiveEqNodes | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private activeStrips = new Map<string, LiveTrackStrip>();
  private activeBuses = new Map<string, LiveBusStrip>();
  private auditionSource: AudioBufferSourceNode | null = null;
  private auditionAssetId: string | null = null;
  private metroIntervalId: number | null = null;
  private sidechainIntervalId: number | null = null;
  private isPlayingState = false;
  private playOriginCtxTime = 0;
  private playOriginSongSec = 0;
  private lastScheduledBeat = -1;
  private meterBuf = new Float32Array(512);
  private lastState: AudioStudioProjectState | null = null;

  ensureContext(initialMasterEq?: ProEqConfig): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterEq = createLiveEqChain(
        this.ctx,
        initialMasterEq ?? {
          enabled: true,
          preset: 'default',
          mode: 'stereo',
          gainMatch: false,
          liveAnalyzer: true,
          bands: [],
          dynamicsEnabled: false,
          dynamicsThreshold: -18,
          dynamicsRatio: 4,
          dynamicsAttack: 0.01,
          dynamicsRelease: 0.16,
          bassCompEnabled: false,
          bassCompFreq: 158,
          bassCompAmount: 25,
          monoFreq: 115,
          stereoWidth: 100,
          hfCompEnabled: false,
          hfCompFreq: 5200,
          hfCompAmount: 20,
          limiterEnabled: true,
        },
      );
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 2048;
      this.masterAnalyser.smoothingTimeConstant = 0.78;

      const masterSplitter = this.ctx.createChannelSplitter(2);
      this.masterAnalyserL = this.ctx.createAnalyser();
      this.masterAnalyserL.fftSize = 512;
      this.masterAnalyserL.smoothingTimeConstant = 0.72;
      this.masterAnalyserR = this.ctx.createAnalyser();
      this.masterAnalyserR.fftSize = 512;
      this.masterAnalyserR.smoothingTimeConstant = 0.72;

      this.masterGain.connect(this.masterEq.input);
      this.masterEq.output.connect(this.masterAnalyser);
      this.masterEq.output.connect(masterSplitter);
      masterSplitter.connect(this.masterAnalyserL, 0);
      masterSplitter.connect(this.masterAnalyserR, 1);
      this.masterAnalyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMasterVolumeDb(db: number): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(dbToLinear(db), this.ctx.currentTime, 0.015);
    }
  }

  syncLiveState(state: AudioStudioProjectState): void {
    this.lastState = state;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.setMasterVolumeDb(state.masterVolumeDb);
    this.masterEq?.update(state.masterEq, now);
    for (const bus of state.buses) {
      const bStrip = this.activeBuses.get(bus.id);
      if (bStrip) bStrip.update(bus, now);
    }
    for (const track of state.tracks) {
      const strip = this.activeStrips.get(track.id);
      if (strip) {
        strip.update(track, isTrackAudible(track, state.tracks), now);
      }
    }
  }

  stopAudition(): void {
    if (this.auditionSource) {
      try {
        this.auditionSource.stop();
        this.auditionSource.disconnect();
      } catch {
        // ignore
      }
      this.auditionSource = null;
    }
    this.auditionAssetId = null;
  }

  async auditionAsset(
    assetId: string,
    bpm = 120,
    onEnded?: () => void,
  ): Promise<boolean> {
    if (this.auditionAssetId === assetId && this.auditionSource) {
      this.stopAudition();
      onEnded?.();
      return false;
    }
    this.stopAudition();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;
    const buf = await resolveAssetAudioBuffer(assetId, ctx, bpm);
    if (!buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.78;
    src.connect(g);
    g.connect(this.masterGain);
    this.auditionSource = src;
    this.auditionAssetId = assetId;
    src.onended = () => {
      if (this.auditionSource === src) {
        this.auditionSource = null;
        this.auditionAssetId = null;
        onEnded?.();
      }
    };
    src.start(ctx.currentTime + 0.01, 0, Math.min(buf.duration, 8.0));
    return true;
  }

  stop(): void {
    this.isPlayingState = false;
    if (this.metroIntervalId !== null) {
      window.clearInterval(this.metroIntervalId);
      this.metroIntervalId = null;
    }
    if (this.sidechainIntervalId !== null) {
      window.clearInterval(this.sidechainIntervalId);
      this.sidechainIntervalId = null;
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources = [];
    for (const strip of this.activeStrips.values()) {
      strip.dispose();
    }
    this.activeStrips.clear();
    for (const b of this.activeBuses.values()) {
      b.dispose();
    }
    this.activeBuses.clear();
  }

  isPlaying(): boolean {
    return this.isPlayingState;
  }

  getCurrentTimeSec(): number {
    if (!this.isPlayingState || !this.ctx) return this.playOriginSongSec;
    return Math.max(0, this.playOriginSongSec + (this.ctx.currentTime - this.playOriginCtxTime));
  }

  private readPeakFromAnalyser(analyser: AnalyserNode | null): number {
    if (!analyser || !this.isPlayingState) return 0;
    analyser.getFloatTimeDomainData(this.meterBuf);
    let sum = 0;
    for (let i = 0; i < this.meterBuf.length; i += 1) {
      sum += this.meterBuf[i] * this.meterBuf[i];
    }
    const rms = Math.sqrt(sum / this.meterBuf.length);
    return Math.min(1, rms * 3.6);
  }

  getMasterAnalyserNode(): AnalyserNode | null {
    return this.masterAnalyser;
  }

  getMasterLevel(): number {
    return this.readPeakFromAnalyser(this.masterAnalyser);
  }

  getMasterStereoLevel(): { l: number; r: number } {
    return {
      l: this.readPeakFromAnalyser(this.masterAnalyserL ?? this.masterAnalyser),
      r: this.readPeakFromAnalyser(this.masterAnalyserR ?? this.masterAnalyser),
    };
  }

  getMasterLoudness(): { lufs: number; truePeakDb: number } {
    if (!this.masterAnalyser || !this.isPlayingState) {
      return { lufs: -60, truePeakDb: -60 };
    }
    this.masterAnalyser.getFloatTimeDomainData(this.meterBuf);
    return estimateLiveLufsFromSamples(this.meterBuf);
  }

  getTrackLevels(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, strip] of this.activeStrips.entries()) {
      out[id] = this.readPeakFromAnalyser(strip.analyser);
    }
    return out;
  }

  getTrackStereoLevels(): Record<string, { l: number; r: number }> {
    const out: Record<string, { l: number; r: number }> = {};
    for (const [id, strip] of this.activeStrips.entries()) {
      out[id] = {
        l: this.readPeakFromAnalyser(strip.analyserL),
        r: this.readPeakFromAnalyser(strip.analyserR),
      };
    }
    return out;
  }

  getSpectrumBytes(target: 'master' | string, out: Uint8Array<ArrayBuffer>): boolean {
    const analyser =
      target === 'master'
        ? this.masterAnalyser
        : (this.activeStrips.get(target)?.analyser ?? this.masterAnalyser);
    if (!analyser || !this.isPlayingState) {
      out.fill(0);
      return false;
    }
    analyser.getByteFrequencyData(out);
    return true;
  }

  async startPlayback(state: AudioStudioProjectState, fromSec: number): Promise<void> {
    this.stop();
    this.lastState = state;
    const ctx = this.ensureContext(state.masterEq);
    if (!ctx || !this.masterGain) return;

    const [workletsReady, rnnoiseReady] = await Promise.all([
      ensureBuiltinWorklets(ctx),
      ensureRnnoiseWorklet(ctx),
    ]);
    const anyEnhanceVoice = state.tracks.some((t) => t.fx.enhanceVoiceEnabled);
    const rnnoiseModule = anyEnhanceVoice ? await loadRnnoiseWasmModule() : null;

    this.setMasterVolumeDb(state.masterVolumeDb);
    this.masterEq?.update(state.masterEq, ctx.currentTime);

    // Pre-decode/generate all needed clip buffers in parallel
    const neededAssetIds = new Set(state.clips.map((c) => c.assetId));
    await Promise.all(
      [...neededAssetIds].map((assetId) => resolveAssetAudioBuffer(assetId, ctx, state.bpm)),
    );

    const startCtxTime = ctx.currentTime + 0.03;
    this.playOriginCtxTime = startCtxTime;
    this.playOriginSongSec = fromSec;
    this.isPlayingState = true;

    const endLimit = state.loopEnabled ? state.loopEndSec : undefined;
    const endSongSec = endLimit ?? getProjectEndSeconds(state);

    // Create Bus/Return strips
    for (const bus of state.buses) {
      const busStrip = createLiveBusStrip(ctx, bus);
      busStrip.output.connect(this.masterGain);
      this.activeBuses.set(bus.id, busStrip);
    }

    for (const track of state.tracks) {
      const trackClips = state.clips.filter((c) => c.trackId === track.id);
      if (trackClips.length === 0) continue;

      const audible = isTrackAudible(track, state.tracks);
      const strip = createLiveTrackStrip(
        ctx,
        track,
        audible,
        this.activeBuses,
        workletsReady,
        rnnoiseReady,
        rnnoiseModule,
      );
      const outBus =
        track.outputBusId && track.outputBusId !== 'master'
          ? this.activeBuses.get(track.outputBusId)
          : undefined;
      strip.output.connect(outBus ? outBus.input : this.masterGain);
      strip.applyAutomation(track, audible, fromSec, startCtxTime, endSongSec);
      this.activeStrips.set(track.id, strip);

      const crossfades = computeTrackCrossfades(trackClips);
      for (const clip of trackClips) {
        const buf = getCachedAudioBuffer(clip.assetId);
        if (!buf) continue;
        const cf = crossfades.get(clip.id) ?? { autoFadeInSec: 0, autoFadeOutSec: 0 };
        const node = scheduleClip(
          ctx,
          strip.input,
          clip,
          buf,
          state,
          fromSec,
          startCtxTime,
          cf,
          endLimit,
          track.spectralRegions,
        );
        if (node) {
          this.activeSources.push(node);
        }
      }
    }

    // Real-time Sidechain Compressor envelope ducking loop (40 Hz)
    this.sidechainIntervalId = window.setInterval(() => {
      if (!this.isPlayingState || !this.ctx || !this.lastState) return;
      const now = this.ctx.currentTime;
      for (const track of this.lastState.tracks) {
        const scSrcId = track.fx.sidechainSourceTrackId;
        if (!scSrcId || scSrcId === track.id) continue;
        const targetStrip = this.activeStrips.get(track.id);
        const keyStrip = this.activeStrips.get(scSrcId);
        if (!targetStrip || !keyStrip) continue;
        const keyLevel = this.readPeakFromAnalyser(keyStrip.analyser);
        const keyDb = 20 * Math.log10(Math.max(1e-4, keyLevel));
        const overDb = Math.max(0, keyDb - track.fx.compThreshold);
        const reductionDb = overDb * (1 - 1 / Math.max(1, track.fx.compRatio));
        const duckGain = Math.max(0.12, dbToLinear(-reductionDb));
        const tc = reductionDb > 0.2 ? Math.max(0.005, track.fx.compAttack) : Math.max(0.03, track.fx.compRelease);
        targetStrip.sidechainGain.gain.setTargetAtTime(duckGain, now, tc);
      }
    }, 25);

    // Metronome lookahead
    const beatSec = 60 / Math.max(40, state.bpm);
    this.lastScheduledBeat = Math.floor(fromSec / beatSec) - 1;
    this.metroIntervalId = window.setInterval(() => {
      if (!this.isPlayingState || !this.ctx || !this.masterGain || !this.lastState?.metronomeEnabled) {
        return;
      }
      const nowSong = this.getCurrentTimeSec();
      const targetBeat = Math.floor((nowSong + 0.1) / beatSec);
      for (let b = this.lastScheduledBeat + 1; b <= targetBeat; b += 1) {
        const whenSong = b * beatSec;
        const whenCtx = this.playOriginCtxTime + (whenSong - this.playOriginSongSec);
        if (whenCtx >= this.ctx.currentTime - 0.02) {
          const accent = ((b % 4) + 4) % 4 === 0;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.value = accent ? 1320 : 880;
          const t = Math.max(this.ctx.currentTime, whenCtx);
          g.gain.setValueAtTime(accent ? 0.22 : 0.12, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
          osc.connect(g);
          g.connect(this.masterGain);
          osc.start(t);
          osc.stop(t + 0.05);
        }
      }
      this.lastScheduledBeat = targetBeat;
    }, 40);
  }

  playMidiPreviewNote(pitch: number, velocity = 100): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const freq = 440 * Math.pow(2, (pitch - 69) / 12);
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(8000, freq * 5), now);
      const amp = Math.max(0.05, Math.min(0.32, (velocity / 127) * 0.28));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain ?? ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch {
      // ignore if audio context unavailable
    }
  }

  dispose(): void {
    this.stopAudition();
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.masterEq = null;
    this.masterAnalyser = null;
  }
}

function computeOfflineSidechainDuckCurve(
  keyClips: AudioClip[],
  track: DawTrack,
  totalSec: number,
  stepSec = 0.05,
): Float32Array | null {
  if (keyClips.length === 0 || totalSec <= 0) return null;
  const steps = Math.max(2, Math.ceil(totalSec / stepSec));
  const curve = new Float32Array(steps);
  curve.fill(1.0);

  let anyActive = false;
  for (let s = 0; s < steps; s += 1) {
    const t = s * stepSec;
    let peak = 0;
    for (const clip of keyClips) {
      if (t < clip.startSec || t >= clip.startSec + clip.durationSec) continue;
      const buf = getCachedAudioBuffer(clip.assetId);
      if (!buf) continue;
      const localSec = (t - clip.startSec) % Math.max(0.05, buf.duration);
      const startIdx = Math.floor(localSec * buf.sampleRate);
      const blockLen = Math.min(buf.length - startIdx, Math.floor(stepSec * buf.sampleRate));
      if (blockLen <= 0) continue;
      const data = buf.getChannelData(0);
      const stride = Math.max(1, Math.floor(blockLen / 64));
      for (let i = startIdx; i < startIdx + blockLen; i += stride) {
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
      }
    }
    if (peak > 1e-4) {
      const keyDb = 20 * Math.log10(peak);
      const overDb = Math.max(0, keyDb - track.fx.compThreshold);
      if (overDb > 0.1) {
        anyActive = true;
        const reductionDb = overDb * (1 - 1 / Math.max(1, track.fx.compRatio));
        curve[s] = Math.max(0.12, dbToLinear(-reductionDb));
      }
    }
  }
  return anyActive ? curve : null;
}

function buildOfflineTrackStrip(
  offline: OfflineAudioContext,
  track: DawTrack,
  totalSec: number,
  busInputs: Map<string, GainNode>,
  sidechainCurve: Float32Array | null,
): { input: AudioNode; output: AudioNode } {
  const entry = offline.createGain();
  entry.gain.value = 1;
  let tail: AudioNode = entry;

  // Active 6-band Pro EQ filters
  const eqFilters: BiquadFilterNode[] = [];
  if (track.eq.enabled) {
    for (const band of track.eq.bands) {
      const f = offline.createBiquadFilter();
      eqFilters.push(f);
      if (!band.enabled) {
        f.type = 'peaking';
        f.gain.value = 0;
      } else {
        f.type = mapFilterType(band.type);
        f.frequency.value = Math.max(20, Math.min(offline.sampleRate * 0.45, band.freq));
        f.Q.value = Math.max(0.2, Math.min(12, band.q));
        f.gain.value = Math.max(-12, Math.min(12, band.gainDb));
      }
      tail.connect(f);
      tail = f;
    }
    const gmDb = computeGainMatchDb(track.eq);
    if (Math.abs(gmDb) > 0.05) {
      const gm = offline.createGain();
      gm.gain.value = dbToLinear(gmDb);
      tail.connect(gm);
      tail = gm;
    }
  }

  // De-Esser
  if (track.fx.deEsserEnabled && track.fx.deEsserAmount > 0.01) {
    const deEss = offline.createBiquadFilter();
    deEss.type = 'peaking';
    deEss.frequency.value = Math.max(4000, Math.min(10000, track.fx.deEsserFreq));
    deEss.Q.value = 3.2;
    deEss.gain.value = -track.fx.deEsserAmount * 10;
    tail.connect(deEss);
    tail = deEss;
  }

  // Compressor + Offline Sidechain Ducking
  if (track.fx.compAmount > 0.01) {
    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = Math.min(track.fx.compThreshold, -6 - track.fx.compAmount * 30);
    comp.ratio.value = Math.max(track.fx.compRatio, 1 + track.fx.compAmount * 9);
    comp.attack.value = Math.max(0.001, Math.min(0.2, track.fx.compAttack));
    comp.release.value = Math.max(0.02, Math.min(1.0, track.fx.compRelease));
    tail.connect(comp);
    tail = comp;
  }
  if (sidechainCurve && sidechainCurve.length >= 2) {
    const scGain = offline.createGain();
    scGain.gain.value = 1;
    try {
      scGain.gain.setValueCurveAtTime(sidechainCurve, 0, Math.max(0.1, totalSec));
    } catch {
      // ignore if duration mismatch
    }
    tail.connect(scGain);
    tail = scGain;
  }

  // Tube Saturation
  if (track.fx.saturationEnabled && track.fx.saturationDrive > 0.01) {
    const shaper = offline.createWaveShaper();
    shaper.curve = createTubeSaturationCurve(track.fx.saturationDrive);
    tail.connect(shaper);
    tail = shaper;
  }

  const busSum = offline.createGain();
  busSum.gain.value = 1;
  tail.connect(busSum);

  // Delay
  if (track.fx.delayMix > 0.01) {
    const delayNode = offline.createDelay(1.0);
    delayNode.delayTime.value = Math.max(0.05, Math.min(0.85, track.fx.delayTime));
    const fb = offline.createGain();
    fb.gain.value = 0.3;
    const wet = offline.createGain();
    wet.gain.value = track.fx.delayMix * 0.65;
    tail.connect(delayNode);
    delayNode.connect(fb);
    fb.connect(delayNode);
    delayNode.connect(wet);
    wet.connect(busSum);
  }

  // Reverb (use ConvolverNode for custom IR, fast damped feedback reverb for built-in presets offline)
  if (track.fx.reverbMix > 0.01) {
    if (track.fx.reverbIr === 'custom' && track.fx.customIrId) {
      const rev = offline.createConvolver();
      rev.buffer = getImpulseBuffer(offline, track.fx.reverbIr, track.fx.customIrId);
      const revWet = offline.createGain();
      revWet.gain.value = track.fx.reverbMix * 0.65;
      tail.connect(rev);
      rev.connect(revWet);
      revWet.connect(busSum);
    } else {
      const revDelay = offline.createDelay(0.12);
      revDelay.delayTime.value =
        track.fx.reverbIr === 'studio-hall' ? 0.042 : track.fx.reverbIr === 'warm-plate' ? 0.032 : 0.022;
      const revFb = offline.createGain();
      revFb.gain.value = 0.56;
      const revDamp = offline.createBiquadFilter();
      revDamp.type = 'lowpass';
      revDamp.frequency.value = 3600;
      const revWet = offline.createGain();
      revWet.gain.value = track.fx.reverbMix * 0.55;
      tail.connect(revDelay);
      revDelay.connect(revDamp);
      revDamp.connect(revFb);
      revFb.connect(revDelay);
      revDamp.connect(revWet);
      revWet.connect(busSum);
    }
  }

  const trackGain = offline.createGain();
  trackGain.gain.value = dbToLinear(track.volumeDb);
  const muteGain = offline.createGain();
  muteGain.gain.value = 1;

  let panner: StereoPannerNode | null = null;
  if (typeof offline.createStereoPanner === 'function') {
    panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, track.pan));
    busSum.connect(panner);
    panner.connect(trackGain);
  } else {
    busSum.connect(trackGain);
  }
  trackGain.connect(muteGain);

  // Apply Automation curves offline (volume + mute compose cleanly on separate GainNodes)
  const auto = track.automation;
  if (auto) {
    if (auto.volume?.length) {
      scheduleAutomationParam(trackGain.gain, auto.volume, 0, 0, totalSec, (db) => dbToLinear(db));
    }
    if (auto.mute?.length) {
      scheduleAutomationParam(muteGain.gain, auto.mute, 0, 0, totalSec, (m) => (m >= 0.5 ? 0 : 1));
    }
    if (panner && auto.pan?.length) {
      scheduleAutomationParam(panner.pan, auto.pan, 0, 0, totalSec, (p) => Math.max(-1, Math.min(1, p)));
    }
    if (auto.eq1Gain?.length && eqFilters[0]) {
      scheduleAutomationParam(eqFilters[0].gain, auto.eq1Gain, 0, 0, totalSec, (g) =>
        Math.max(-12, Math.min(12, g)),
      );
    }
    if (auto.eq1Freq?.length && eqFilters[0]) {
      scheduleAutomationParam(eqFilters[0].frequency, auto.eq1Freq, 0, 0, totalSec, (f) =>
        Math.max(20, Math.min(20000, f)),
      );
    }
    if (auto.eq4Gain?.length && eqFilters[3]) {
      scheduleAutomationParam(eqFilters[3].gain, auto.eq4Gain, 0, 0, totalSec, (g) =>
        Math.max(-12, Math.min(12, g)),
      );
    }
    if (auto.eq4Freq?.length && eqFilters[3]) {
      scheduleAutomationParam(eqFilters[3].frequency, auto.eq4Freq, 0, 0, totalSec, (f) =>
        Math.max(20, Math.min(20000, f)),
      );
    }
  }

  // Sends to offline buses
  for (const [busId, busIn] of busInputs.entries()) {
    const lvl = Math.max(0, Math.min(1, track.sends?.[busId] ?? 0));
    if (lvl > 0.01) {
      const sg = offline.createGain();
      sg.gain.value = lvl * 0.8;
      muteGain.connect(sg);
      sg.connect(busIn);
    }
  }

  return { input: entry, output: muteGain };
}

/**
 * Renders the full multi-track session (including Enhance Voice RNNoise, Spot Heal
 * spectral repair, automation, sidechain ducking, fades/crossfades, SoundTouch
 * warp/pitch, sends/buses, and master EQ) into an OfflineAudioContext AudioBuffer.
 */
export async function renderMixdownAudioBuffer(
  state: AudioStudioProjectState,
  sampleRate = 48000,
  options?: { onlyTrackId?: string; includeMasterFx?: boolean },
): Promise<AudioBuffer> {
  const totalSec = getProjectEndSeconds(state);
  const frameCount = Math.max(sampleRate, Math.ceil(totalSec * sampleRate));
  const offline = new OfflineAudioContext(2, frameCount, sampleRate);

  const masterGain = offline.createGain();
  masterGain.gain.value = options?.includeMasterFx === false ? 1 : dbToLinear(state.masterVolumeDb);

  let masterTail: AudioNode = masterGain;
  if (options?.includeMasterFx !== false) {
    const masterEq = createLiveEqChain(offline, state.masterEq);
    masterTail.connect(masterEq.input);
    masterTail = masterEq.output;
  }
  masterTail.connect(offline.destination);

  // Offline Buses
  const busInputs = new Map<string, GainNode>();
  if (options?.includeMasterFx !== false) {
    for (const bus of state.buses) {
      if (bus.muted) continue;
      const bStrip = createLiveBusStrip(offline, bus);
      bStrip.output.connect(masterGain);
      busInputs.set(bus.id, bStrip.input);
    }
  }

  const targetTracks = options?.onlyTrackId
    ? state.tracks.filter((t) => t.id === options.onlyTrackId)
    : state.tracks.filter((t) => isTrackAudible(t, state.tracks));

  const targetTrackIds = new Set(targetTracks.map((t) => t.id));
  // Also include sidechain key track assets so offline sidechain envelopes can be computed
  for (const t of targetTracks) {
    if (t.fx.sidechainSourceTrackId) {
      targetTrackIds.add(t.fx.sidechainSourceTrackId);
    }
  }
  const neededAssetIds = new Set(
    state.clips.filter((c) => targetTrackIds.has(c.trackId)).map((c) => c.assetId),
  );

  await Promise.all(
    [...neededAssetIds].map((assetId) => resolveAssetAudioBuffer(assetId, offline, state.bpm)),
  );

  for (const track of targetTracks) {
    const trackClips = state.clips.filter((c) => c.trackId === track.id);
    if (trackClips.length === 0) continue;

    const scSrcId = track.fx.sidechainSourceTrackId;
    const scCurve =
      scSrcId && scSrcId !== track.id
        ? computeOfflineSidechainDuckCurve(
            state.clips.filter((c) => c.trackId === scSrcId),
            track,
            totalSec,
          )
        : null;

    const strip = buildOfflineTrackStrip(offline, track, totalSec, busInputs, scCurve);
    const outBus =
      options?.includeMasterFx !== false && track.outputBusId && track.outputBusId !== 'master'
        ? busInputs.get(track.outputBusId)
        : undefined;
    strip.output.connect(outBus ?? masterGain);

    const applyEnhance = track.fx.enhanceVoiceEnabled && !track.fx.enhanceVoiceBypass;
    const crossfades = computeTrackCrossfades(trackClips);
    for (const clip of trackClips) {
      let buf = getCachedAudioBuffer(clip.assetId);
      if (!buf) continue;
      if (applyEnhance) {
        buf = await processBufferWithRnnoise(offline, buf, track.fx.enhanceVoiceStrength ?? 0.75);
      }
      const cf = crossfades.get(clip.id) ?? { autoFadeInSec: 0, autoFadeOutSec: 0 };
      scheduleClip(
        offline,
        strip.input,
        clip,
        buf,
        state,
        0,
        0,
        cf,
        undefined,
        track.spectralRegions,
      );
    }
  }

  return offline.startRendering();
}

export type { AutomationParam };
