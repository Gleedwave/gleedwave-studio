import {
  decodeAudioAsset,
  getCachedAudioBuffer,
} from './audioAssetStore';
import { ensureProceduralSoundAsset } from './synthAndSounds';
import {
  dbToLinear,
  type AudioClip,
  type AudioStudioProjectState,
  type DawTrack,
  type EqBand,
  type EqFilterType,
  type ProEqConfig,
  type TrackFxConfig,
} from './types';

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

const impulseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function getReverbImpulse(ctx: BaseAudioContext): AudioBuffer {
  const existing = impulseCache.get(ctx);
  if (existing) return existing;
  const duration = 0.85;
  const length = Math.floor(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 424242;
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const noise = seed / 1073741823.5 - 1;
      const decay = Math.pow(1 - i / length, 2.5);
      data[i] = noise * decay * 0.55;
    }
  }
  impulseCache.set(ctx, impulse);
  return impulse;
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
      const extraComp = (cfg.bassCompEnabled ? cfg.bassCompAmount * 0.08 : 0) + (cfg.hfCompEnabled ? cfg.hfCompAmount * 0.06 : 0);
      dynamicsComp.threshold.setTargetAtTime(
        Math.max(-48, Math.min(0, cfg.dynamicsThreshold - extraComp)),
        now,
        0.02,
      );
      dynamicsComp.ratio.setTargetAtTime(Math.max(1, Math.min(20, cfg.dynamicsRatio)), now, 0.02);
      dynamicsComp.attack.setTargetAtTime(Math.max(0.001, Math.min(0.2, cfg.dynamicsAttack)), now, 0.02);
      dynamicsComp.release.setTargetAtTime(Math.max(0.02, Math.min(1.0, cfg.dynamicsRelease)), now, 0.02);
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

interface LiveTrackStrip {
  input: AudioNode;
  output: AudioNode;
  analyser: AnalyserNode;
  update: (track: DawTrack, audible: boolean, now: number) => void;
  dispose: () => void;
}

function createLiveTrackStrip(
  ctx: BaseAudioContext,
  track: DawTrack,
  audible: boolean,
): LiveTrackStrip {
  const eqChain = createLiveEqChain(ctx, track.eq);

  const comp = ctx.createDynamicsCompressor();
  const limiter = ctx.createDynamicsCompressor();
  const busSum = ctx.createGain();
  busSum.gain.value = 1;

  // Wet/dry parallel effects
  const reverbConvolver = ctx.createConvolver();
  reverbConvolver.buffer = getReverbImpulse(ctx);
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
  const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.78;

  // Signal flow
  eqChain.output.connect(comp);
  comp.connect(busSum);

  // Parallel Reverb
  comp.connect(reverbConvolver);
  reverbConvolver.connect(reverbWet);
  reverbWet.connect(busSum);

  // Parallel Delay
  comp.connect(delayNode);
  delayNode.connect(delayFb);
  delayFb.connect(delayNode);
  delayNode.connect(delayWet);
  delayWet.connect(busSum);

  // Parallel Chorus
  comp.connect(chorusDelay);
  chorusDelay.connect(chorusWet);
  chorusWet.connect(busSum);

  busSum.connect(limiter);
  if (panner) {
    limiter.connect(panner);
    panner.connect(trackGain);
  } else {
    limiter.connect(trackGain);
  }
  trackGain.connect(analyser);

  const applyFx = (fx: TrackFxConfig, now: number) => {
    const activeComp = fx.compAmount > 0.01;
    const effThreshold = activeComp ? -6 - fx.compAmount * 30 : 0;
    const effRatio = activeComp ? 1 + fx.compAmount * 9 : 1;
    comp.threshold.setTargetAtTime(effThreshold, now, 0.02);
    comp.ratio.setTargetAtTime(effRatio, now, 0.02);
    comp.attack.setTargetAtTime(0.008, now, 0.02);
    comp.release.setTargetAtTime(0.16, now, 0.02);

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
    const gateFactor = nextTrack.fx.noiseGateEnabled && nextTrack.fx.noiseGateThreshold > -25 ? 0.65 : 1;
    const gainVal = isAudible ? dbToLinear(nextTrack.volumeDb) * gateFactor : 0;
    trackGain.gain.setTargetAtTime(gainVal, now, 0.015);
    if (panner) {
      panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, nextTrack.pan)), now, 0.015);
    }
  };

  update(track, audible, ctx.currentTime);

  return {
    input: eqChain.input,
    output: analyser,
    analyser,
    update,
    dispose: () => {
      try {
        chorusLfo.stop();
        chorusLfo.disconnect();
      } catch {
        // ignore
      }
      eqChain.dispose();
      try {
        analyser.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

export function isTrackAudible(track: DawTrack, allTracks: DawTrack[]): boolean {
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

function scheduleClip(
  ctx: BaseAudioContext,
  trackInput: AudioNode,
  clip: AudioClip,
  buffer: AudioBuffer,
  playbackOffsetSec: number,
  contextStartTime: number,
  endLimitSec?: number,
): AudioBufferSourceNode | null {
  const clipStart = clip.startSec;
  const clipEnd = clip.startSec + clip.durationSec;
  if (clipEnd <= playbackOffsetSec) return null;
  if (endLimitSec !== undefined && clipStart >= endLimitSec) return null;

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  // Loop procedural clip cleanly when clip duration exceeds underlying loop duration
  if (clip.durationSec > buffer.duration + 0.1) {
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = buffer.duration;
  }

  const clipGain = ctx.createGain();
  clipGain.gain.value = dbToLinear(clip.gainDb || 0);

  const whenStart =
    clipStart >= playbackOffsetSec
      ? contextStartTime + (clipStart - playbackOffsetSec)
      : contextStartTime;

  const elapsedIntoClip = Math.max(0, playbackOffsetSec - clipStart);
  const remainingClipDur = Math.max(0.02, clip.durationSec - elapsedIntoClip);
  const clampedDur =
    endLimitSec !== undefined
      ? Math.min(remainingClipDur, Math.max(0.02, endLimitSec - Math.max(clipStart, playbackOffsetSec)))
      : remainingClipDur;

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
  private activeSources: AudioBufferSourceNode[] = [];
  private activeStrips = new Map<string, LiveTrackStrip>();
  private metroIntervalId: number | null = null;
  private isPlayingState = false;
  private playOriginCtxTime = 0;
  private playOriginSongSec = 0;
  private lastScheduledBeat = -1;
  private meterBuf = new Float32Array(256);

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

      this.masterGain.connect(this.masterEq.input);
      this.masterEq.output.connect(this.masterAnalyser);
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
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.setMasterVolumeDb(state.masterVolumeDb);
    this.masterEq?.update(state.masterEq, now);
    for (const track of state.tracks) {
      const strip = this.activeStrips.get(track.id);
      if (strip) {
        strip.update(track, isTrackAudible(track, state.tracks), now);
      }
    }
  }

  async auditionAsset(assetId: string, bpm = 120): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    let buf = getCachedAudioBuffer(assetId);
    if (!buf) {
      if (assetId.startsWith('proc-')) {
        const res = await ensureProceduralSoundAsset(assetId, bpm);
        buf = res.buffer;
      } else {
        buf = (await decodeAudioAsset(assetId, ctx)) ?? undefined;
      }
    }
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.75;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(ctx.currentTime + 0.01, 0, Math.min(buf.duration, 4.0));
  }

  stop(): void {
    this.isPlayingState = false;
    if (this.metroIntervalId !== null) {
      window.clearInterval(this.metroIntervalId);
      this.metroIntervalId = null;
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

  getMasterLevel(): number {
    return this.readPeakFromAnalyser(this.masterAnalyser);
  }

  getTrackLevels(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, strip] of this.activeStrips.entries()) {
      out[id] = this.readPeakFromAnalyser(strip.analyser);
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
    const ctx = this.ensureContext(state.masterEq);
    if (!ctx || !this.masterGain) return;

    this.setMasterVolumeDb(state.masterVolumeDb);
    this.masterEq?.update(state.masterEq, ctx.currentTime);

    // Pre-decode/generate all needed clip buffers in parallel
    const neededAssetIds = new Set(state.clips.map((c) => c.assetId));
    await Promise.all(
      [...neededAssetIds].map(async (assetId) => {
        if (getCachedAudioBuffer(assetId)) return;
        if (assetId.startsWith('proc-')) {
          await ensureProceduralSoundAsset(assetId, state.bpm);
        } else {
          await decodeAudioAsset(assetId, ctx);
        }
      }),
    );

    const startCtxTime = ctx.currentTime + 0.03;
    this.playOriginCtxTime = startCtxTime;
    this.playOriginSongSec = fromSec;
    this.isPlayingState = true;

    const endLimit = state.loopEnabled ? state.loopEndSec : undefined;

    for (const track of state.tracks) {
      const trackClips = state.clips.filter((c) => c.trackId === track.id);
      if (trackClips.length === 0) continue;

      const strip = createLiveTrackStrip(ctx, track, isTrackAudible(track, state.tracks));
      strip.output.connect(this.masterGain);
      this.activeStrips.set(track.id, strip);

      for (const clip of trackClips) {
        const buf = getCachedAudioBuffer(clip.assetId);
        if (!buf) continue;
        const node = scheduleClip(ctx, strip.input, clip, buf, fromSec, startCtxTime, endLimit);
        if (node) {
          this.activeSources.push(node);
        }
      }
    }

    // Metronome lookahead
    const beatSec = 60 / Math.max(40, state.bpm);
    this.lastScheduledBeat = Math.floor(fromSec / beatSec) - 1;
    this.metroIntervalId = window.setInterval(() => {
      if (!this.isPlayingState || !this.ctx || !this.masterGain || !state.metronomeEnabled) return;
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

  dispose(): void {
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

function buildOfflineTrackStrip(
  offline: OfflineAudioContext,
  track: DawTrack,
): { input: AudioNode; output: AudioNode } {
  const entry = offline.createGain();
  entry.gain.value = 1;
  let tail: AudioNode = entry;

  // Active 6-band Pro EQ filters only
  if (track.eq.enabled) {
    for (const band of track.eq.bands) {
      if (!band.enabled) continue;
      if (band.type === 'bell' && Math.abs(band.gainDb) < 0.05) continue;
      const f = offline.createBiquadFilter();
      f.type = mapFilterType(band.type);
      f.frequency.value = Math.max(20, Math.min(offline.sampleRate * 0.45, band.freq));
      f.Q.value = Math.max(0.2, Math.min(12, band.q));
      f.gain.value = Math.max(-12, Math.min(12, band.gainDb));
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

  // Compressor only when active
  if (track.fx.compAmount > 0.01) {
    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -6 - track.fx.compAmount * 30;
    comp.ratio.value = 1 + track.fx.compAmount * 9;
    comp.attack.value = 0.008;
    comp.release.value = 0.16;
    tail.connect(comp);
    tail = comp;
  }

  const busSum = offline.createGain();
  busSum.gain.value = 1;
  tail.connect(busSum);

  // Delay only when mix > 1%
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

  // Lightweight stereo reverb only when mix > 1%
  if (track.fx.reverbMix > 0.01) {
    const revDelay = offline.createDelay(0.12);
    revDelay.delayTime.value = 0.032;
    const revFb = offline.createGain();
    revFb.gain.value = 0.38;
    const revDamp = offline.createBiquadFilter();
    revDamp.type = 'lowpass';
    revDamp.frequency.value = 3400;
    const revWet = offline.createGain();
    revWet.gain.value = track.fx.reverbMix * 0.52;
    tail.connect(revDelay);
    revDelay.connect(revDamp);
    revDamp.connect(revFb);
    revFb.connect(revDelay);
    revDamp.connect(revWet);
    revWet.connect(busSum);
  }

  const trackGain = offline.createGain();
  trackGain.gain.value = dbToLinear(track.volumeDb);

  if (typeof offline.createStereoPanner === 'function') {
    const panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, track.pan));
    busSum.connect(panner);
    panner.connect(trackGain);
  } else {
    busSum.connect(trackGain);
  }

  return { input: entry, output: trackGain };
}

export async function renderMixdownAudioBuffer(
  state: AudioStudioProjectState,
  sampleRate: 44100 | 48000 = 48000,
): Promise<AudioBuffer> {
  const totalSec = Math.min(180, getProjectEndSeconds(state));
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  const masterGain = offline.createGain();
  masterGain.gain.value = dbToLinear(state.masterVolumeDb);

  let masterTail: AudioNode = masterGain;
  if (state.masterEq.enabled) {
    for (const band of state.masterEq.bands) {
      if (!band.enabled) continue;
      if (band.type === 'bell' && Math.abs(band.gainDb) < 0.05) continue;
      const f = offline.createBiquadFilter();
      f.type = mapFilterType(band.type);
      f.frequency.value = Math.max(20, Math.min(sampleRate * 0.45, band.freq));
      f.Q.value = Math.max(0.2, Math.min(12, band.q));
      f.gain.value = Math.max(-12, Math.min(12, band.gainDb));
      masterTail.connect(f);
      masterTail = f;
    }
    if (state.masterEq.limiterEnabled) {
      const lim = offline.createDynamicsCompressor();
      lim.threshold.value = -1.2;
      lim.ratio.value = 14;
      lim.attack.value = 0.002;
      lim.release.value = 0.07;
      masterTail.connect(lim);
      masterTail = lim;
    }
  }
  masterTail.connect(offline.destination);

  const audibleTracks = state.tracks.filter((t) => isTrackAudible(t, state.tracks));
  const neededAssets = new Set<string>();
  for (const t of audibleTracks) {
    for (const c of state.clips) {
      if (c.trackId === t.id) neededAssets.add(c.assetId);
    }
  }

  await Promise.all(
    [...neededAssets].map(async (assetId) => {
      if (getCachedAudioBuffer(assetId)) return;
      if (assetId.startsWith('proc-')) {
        await ensureProceduralSoundAsset(assetId, state.bpm);
      } else {
        await decodeAudioAsset(assetId, offline);
      }
    }),
  );

  for (const track of audibleTracks) {
    const trackClips = state.clips.filter((c) => c.trackId === track.id);
    if (trackClips.length === 0) continue;
    const strip = buildOfflineTrackStrip(offline, track);
    strip.output.connect(masterGain);

    for (const clip of trackClips) {
      const buf = getCachedAudioBuffer(clip.assetId);
      if (!buf) continue;
      scheduleClip(offline, strip.input, clip, buf, 0, 0, totalSec);
    }
  }

  return offline.startRendering();
}
