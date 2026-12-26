import {
  decodeAudioAsset,
  getCachedAudioBuffer,
} from './audioAssetStore';
import {
  ensureProceduralSoundAsset,
  triggerDrumVoice,
  triggerSynthNote,
} from './synthAndSounds';
import {
  dbToLinear,
  type AudioClip,
  type AudioStudioProjectState,
  type DawTrack,
  type DrumLaneId,
  type SynthPresetId,
  type TrackFxConfig,
} from './types';
import {
  createWasmMasterDspNode,
  createWasmTrackDspNode,
  ensureAudioWorkletRegistered,
  getCachedAudioWasmBundle,
  loadAudioWasmBundle,
  type LoadedAudioWasmBundle,
  type MasterDspWorkletHandle,
  type TrackDspNodeHandle,
  type WasmMasterTelemetry,
} from './wasmDspBridge';

function makeSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const drive = Math.max(0.01, amount * 28);
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((1 + drive) * x) / (1 + drive * Math.abs(x));
  }
  return curve;
}

const impulseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function getReverbImpulse(ctx: BaseAudioContext): AudioBuffer {
  const existing = impulseCache.get(ctx);
  if (existing) return existing;
  const duration = 0.65;
  const length = Math.floor(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 424242;
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed / 1073741823.5) - 1;
      const decay = Math.pow(1 - i / length, 2.6);
      data[i] = noise * decay * 0.55;
    }
  }
  impulseCache.set(ctx, impulse);
  return impulse;
}

function getReversedBuffer(ctx: BaseAudioContext, src: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  for (let ch = 0; ch < src.numberOfChannels; ch += 1) {
    const srcData = src.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    for (let i = 0; i < src.length; i += 1) {
      dstData[i] = srcData[src.length - 1 - i];
    }
  }
  return out;
}

/**
 * Builds the full Web Audio API Track FX Rack:
 * 3-Band EQ -> Compressor -> Saturation -> Chorus -> Delay -> Reverb -> Pan -> Track Gain.
 */
export function buildTrackFxChain(
  ctx: BaseAudioContext,
  fx: TrackFxConfig,
  pan: number,
  volumeDb: number,
): { input: AudioNode; output: AudioNode } {
  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 120;
  eqLow.gain.value = fx.eqLowDb;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1200;
  eqMid.Q.value = 1.1;
  eqMid.gain.value = fx.eqMidDb;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 6500;
  eqHigh.gain.value = fx.eqHighDb;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = fx.compEnabled ? fx.compThreshold : 0;
  comp.ratio.value = fx.compEnabled ? fx.compRatio : 1;
  comp.attack.value = 0.008;
  comp.release.value = 0.16;

  const shaper = ctx.createWaveShaper();
  if (fx.saturation > 0.01) {
    shaper.curve = makeSaturationCurve(fx.saturation);
    shaper.oversample = '2x';
  }

  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(comp);
  comp.connect(shaper);

  // Parallel wet/dry mixer for Chorus, Delay, and Reverb
  const busSum = ctx.createGain();
  busSum.gain.value = 1;
  shaper.connect(busSum);

  if (fx.chorusMix > 0.01) {
    const chorusDelay = ctx.createDelay(0.1);
    chorusDelay.delayTime.value = 0.018;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 1.4;
    lfoGain.gain.value = 0.004;
    lfo.connect(lfoGain);
    lfoGain.connect(chorusDelay.delayTime);
    lfo.start(0);

    const chorusWet = ctx.createGain();
    chorusWet.gain.value = fx.chorusMix * 0.55;
    shaper.connect(chorusDelay);
    chorusDelay.connect(chorusWet);
    chorusWet.connect(busSum);
  }

  if (fx.delayMix > 0.01) {
    const delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.value = Math.max(0.05, Math.min(0.85, fx.delayTime));
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const delayWet = ctx.createGain();
    delayWet.gain.value = fx.delayMix * 0.65;

    shaper.connect(delayNode);
    delayNode.connect(fb);
    fb.connect(delayNode);
    delayNode.connect(delayWet);
    delayWet.connect(busSum);
  }

  if (fx.reverbMix > 0.01) {
    const convolver = ctx.createConvolver();
    convolver.buffer = getReverbImpulse(ctx);
    const revWet = ctx.createGain();
    revWet.gain.value = fx.reverbMix * 0.72;
    shaper.connect(convolver);
    convolver.connect(revWet);
    revWet.connect(busSum);
  }

  const trackGain = ctx.createGain();
  trackGain.gain.value = dbToLinear(volumeDb);

  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    busSum.connect(panner);
    panner.connect(trackGain);
  } else {
    busSum.connect(trackGain);
  }

  return { input: eqLow, output: trackGain };
}

export function isTrackAudible(track: DawTrack, allTracks: DawTrack[]): boolean {
  if (track.muted) return false;
  const anySolo = allTracks.some((t) => t.solo);
  if (anySolo && !track.solo) return false;
  return true;
}

export function getProjectEndSeconds(state: AudioStudioProjectState): number {
  let maxSec = 16;
  for (const clip of state.clips) {
    const end = clip.startSec + clip.durationSec;
    if (end > maxSec) maxSec = end;
  }
  for (const sec of state.sections) {
    if (sec.endSec > maxSec) maxSec = sec.endSec;
  }
  return Math.max(8, Math.ceil(maxSec));
}

function scheduleClipOnContext(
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
  src.buffer = clip.reversed ? getReversedBuffer(ctx, buffer) : buffer;

  const rate = Math.max(0.5, Math.min(2, clip.playbackRate || 1));
  const pitchFactor = Math.pow(2, (clip.pitchSemitones || 0) / 12);
  const effectiveRate = Math.max(0.25, Math.min(4, rate * pitchFactor));
  src.playbackRate.value = effectiveRate;

  const clipGain = ctx.createGain();
  const baseGain = dbToLinear(clip.gainDb || 0);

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

  const sourceOffset = Math.max(
    0,
    Math.min(buffer.duration - 0.02, (clip.trimOffsetSec || 0) + elapsedIntoClip * effectiveRate),
  );

  // Apply fade-in & fade-out envelopes
  const fadeIn = Math.max(0, Math.min(clip.fadeInSec || 0, clip.durationSec * 0.45));
  const fadeOut = Math.max(0, Math.min(clip.fadeOutSec || 0, clip.durationSec * 0.45));

  clipGain.gain.setValueAtTime(baseGain, whenStart);
  if (fadeIn > 0.01 && elapsedIntoClip < fadeIn) {
    const startRatio = elapsedIntoClip / fadeIn;
    clipGain.gain.setValueAtTime(Math.max(0.0001, baseGain * startRatio), whenStart);
    clipGain.gain.linearRampToValueAtTime(baseGain, whenStart + (fadeIn - elapsedIntoClip));
  }
  if (fadeOut > 0.01) {
    const fadeOutStartAt = whenStart + Math.max(0, clampedDur - fadeOut);
    clipGain.gain.setValueAtTime(baseGain, fadeOutStartAt);
    clipGain.gain.linearRampToValueAtTime(0.0001, whenStart + clampedDur);
  }

  src.connect(clipGain);
  clipGain.connect(trackInput);

  try {
    src.start(whenStart, sourceOffset, clampedDur * effectiveRate);
  } catch {
    return null;
  }
  return src;
}

/**
 * Builds a track FX chain backed by the headless `soundcraft-dsp` WASM AudioWorklet
 * when registered on `ctx`, falling back seamlessly to native Web Audio nodes.
 */
function buildAdaptiveTrackFxChain(
  ctx: BaseAudioContext,
  fx: TrackFxConfig,
  pan: number,
  volumeDb: number,
  wasmBundle: LoadedAudioWasmBundle | null,
  workletReady: boolean,
): TrackDspNodeHandle {
  if (wasmBundle && workletReady) {
    const wasmHandle = createWasmTrackDspNode(ctx, wasmBundle, fx, pan, volumeDb);
    if (wasmHandle) return wasmHandle;
  }

  const fallback = buildTrackFxChain(ctx, fx, pan, volumeDb);
  return {
    input: fallback.input,
    output: fallback.output,
    isWasm: false,
    updateParams: () => {
      // Static Web Audio fallback nodes are rebuilt on next transport start
    },
    dispose: () => {
      try {
        fallback.output.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    },
  };
}

/**
 * Live Multi-Track Web Audio DAW Engine powered by the headless `soundcraft-dsp`
 * AudioWorklet WASM worker (with transparent Web Audio fallback), Master LUFS/Peak
 * Metering, Live Synth, Drum Sequencer & Metronome.
 */
export class AudioDawEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterWasm: MasterDspWorkletHandle | null = null;
  private analyser: AnalyserNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private activeTrackChains = new Map<string, TrackDspNodeHandle>();
  private stepIntervalId: number | null = null;
  private isPlayingState = false;
  private playOriginCtxTime = 0;
  private playOriginSongSec = 0;
  private lastScheduledStep = -1;
  private lastScheduledBeat = -1;
  private meterBuf = new Float32Array(256);
  private wasmWorkletReady = false;
  private wasmInitPromise: Promise<boolean> | null = null;
  private masterTelemetry: WasmMasterTelemetry = {
    peakLinear: 0,
    momentaryLufs: -70,
    shortTermLufs: -70,
    truePeakDb: -96,
    gainReductionDb: 0,
  };

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -1.5;
      this.masterLimiter.ratio.value = 12;
      this.masterLimiter.attack.value = 0.003;
      this.masterLimiter.release.value = 0.08;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;

      this.masterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      // Warm up the R2-hosted headless soundcraft-dsp AudioWorklet asynchronously
      void this.ensureWasmDspReady();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Ensures the headless `soundcraft-dsp` WASM bundle is loaded and registered on
   * the live AudioContext, upgrading the Master Bus from DynamicsCompressorNode
   * to the Rust Maximizer + ITU-R BS.1770 LoudnessMeter AudioWorkletNode.
   */
  async ensureWasmDspReady(): Promise<boolean> {
    if (this.wasmWorkletReady && this.masterWasm) return true;
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.analyser) return false;
    if (this.wasmInitPromise) return this.wasmInitPromise;

    this.wasmInitPromise = (async () => {
      const bundle = await loadAudioWasmBundle();
      if (!bundle || this.ctx !== ctx) return false;

      const registered = await ensureAudioWorkletRegistered(ctx, bundle);
      if (!registered || this.ctx !== ctx) return false;

      this.wasmWorkletReady = true;

      // Upgrade Master Bus in-place: masterGain -> soundcraft Maximizer/LUFS -> analyser -> destination
      if (!this.masterWasm && this.masterGain && this.analyser) {
        const masterNode = createWasmMasterDspNode(ctx, bundle, 0, (telemetry) => {
          this.masterTelemetry = telemetry;
        });
        if (masterNode) {
          try {
            this.masterGain.disconnect();
            this.masterLimiter?.disconnect();
          } catch {
            // Ignore disconnect errors on initial swap
          }
          this.masterGain.connect(masterNode.node);
          masterNode.node.connect(this.analyser);
          this.masterWasm = masterNode;
        }
      }
      return true;
    })();

    try {
      return await this.wasmInitPromise;
    } finally {
      this.wasmInitPromise = null;
    }
  }

  isUsingWasmDsp(): boolean {
    return this.wasmWorkletReady && this.masterWasm !== null;
  }

  getMasterTelemetry(): WasmMasterTelemetry {
    return this.masterTelemetry;
  }

  setMasterVolumeDb(db: number): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(dbToLinear(db), this.ctx.currentTime, 0.015);
    }
  }

  /**
   * Pushes live FX, pan, and volume edits directly to active Rust AudioWorklet track
   * chains without interrupting playback.
   */
  syncLiveTrackParams(tracks: DawTrack[]): void {
    if (!this.isPlayingState || this.activeTrackChains.size === 0) return;
    for (const track of tracks) {
      const handle = this.activeTrackChains.get(track.id);
      if (handle?.isWasm) {
        handle.updateParams(track.fx, track.pan, track.volumeDb);
      }
    }
  }

  playLiveSynthNote(preset: SynthPresetId, midi: number, durationSec = 0.55): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    triggerSynthNote(ctx, this.masterGain, preset, midi, ctx.currentTime + 0.005, durationSec, 0.8);
  }

  playLiveDrumHit(lane: DrumLaneId, velocity = 0.9): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    triggerDrumVoice(ctx, this.masterGain, lane, ctx.currentTime + 0.005, velocity);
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
    g.gain.value = 0.85;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(ctx.currentTime + 0.01, 0, Math.min(buf.duration, 4.5));
  }

  stop(): void {
    this.isPlayingState = false;
    if (this.stepIntervalId !== null) {
      window.clearInterval(this.stepIntervalId);
      this.stepIntervalId = null;
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources = [];
    for (const chain of this.activeTrackChains.values()) {
      chain.dispose();
    }
    this.activeTrackChains.clear();
  }

  getCurrentTimeSec(): number {
    if (!this.isPlayingState || !this.ctx) return this.playOriginSongSec;
    return Math.max(0, this.playOriginSongSec + (this.ctx.currentTime - this.playOriginCtxTime));
  }

  getMasterLevel(): number {
    let analyserLvl = 0;
    if (this.analyser) {
      this.analyser.getFloatTimeDomainData(this.meterBuf);
      let sum = 0;
      for (let i = 0; i < this.meterBuf.length; i += 1) {
        sum += this.meterBuf[i] * this.meterBuf[i];
      }
      const rms = Math.sqrt(sum / this.meterBuf.length);
      analyserLvl = Math.min(1, rms * 3.4);
    }
    if (this.isUsingWasmDsp()) {
      return Math.min(1, Math.max(analyserLvl, this.masterTelemetry.peakLinear));
    }
    return analyserLvl;
  }

  async startPlayback(
    state: AudioStudioProjectState,
    fromSec: number,
    onStepChange?: (stepIndex: number) => void,
  ): Promise<void> {
    this.stop();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.setMasterVolumeDb(state.masterVolumeDb);

    // Pre-decode/generate all needed clip buffers & ensure WASM AudioWorklet is ready in parallel
    const neededAssetIds = new Set(state.clips.map((c) => c.assetId));
    await Promise.all([
      this.ensureWasmDspReady(),
      ...[...neededAssetIds].map(async (assetId) => {
        if (getCachedAudioBuffer(assetId)) return;
        if (assetId.startsWith('proc-')) {
          await ensureProceduralSoundAsset(assetId, state.bpm);
        } else {
          await decodeAudioAsset(assetId, ctx);
        }
      }),
    ]);

    const wasmBundle = getCachedAudioWasmBundle();
    const startCtxTime = ctx.currentTime + 0.03;
    this.playOriginCtxTime = startCtxTime;
    this.playOriginSongSec = fromSec;
    this.isPlayingState = true;

    const endLimit = state.loopEnabled ? state.loopEndSec : undefined;

    for (const track of state.tracks) {
      if (!isTrackAudible(track, state.tracks)) continue;
      const trackClips = state.clips.filter((c) => c.trackId === track.id);
      if (trackClips.length === 0) continue;

      const chain = buildAdaptiveTrackFxChain(
        ctx,
        track.fx,
        track.pan,
        track.volumeDb,
        wasmBundle,
        this.wasmWorkletReady,
      );
      chain.output.connect(this.masterGain);
      this.activeTrackChains.set(track.id, chain);

      for (const clip of trackClips) {
        const buf = getCachedAudioBuffer(clip.assetId);
        if (!buf) continue;
        const node = scheduleClipOnContext(
          ctx,
          chain.input,
          clip,
          buf,
          fromSec,
          startCtxTime,
          endLimit,
        );
        if (node) {
          this.activeSources.push(node);
        }
      }
    }

    // Real-time Drum Sequencer & Metronome step lookahead scheduler
    const stepSec = 60 / Math.max(40, state.bpm) / 4;
    const beatSec = 60 / Math.max(40, state.bpm);
    this.lastScheduledStep = Math.floor(fromSec / stepSec) - 1;
    this.lastScheduledBeat = Math.floor(fromSec / beatSec) - 1;

    const lanes: DrumLaneId[] = ['kick', 'snare', 'clap', 'hihat', 'openhat', 'perc'];

    this.stepIntervalId = window.setInterval(() => {
      if (!this.isPlayingState || !this.ctx || !this.masterGain) return;
      const nowSong = this.getCurrentTimeSec();
      const lookahead = nowSong + 0.1;

      const currentStep = Math.floor(nowSong / stepSec);
      onStepChange?.(((currentStep % 16) + 16) % 16);

      if (state.drumPattern.enabled) {
        const targetStep = Math.floor(lookahead / stepSec);
        for (let s = this.lastScheduledStep + 1; s <= targetStep; s += 1) {
          const idx = ((s % 16) + 16) % 16;
          const swingOff = idx % 2 === 1 ? state.drumPattern.swing * stepSec : 0;
          const whenSong = s * stepSec + swingOff;
          const whenCtx = this.playOriginCtxTime + (whenSong - this.playOriginSongSec);
          if (whenCtx >= this.ctx.currentTime - 0.02) {
            for (const lane of lanes) {
              const vel = state.drumPattern.steps[lane]?.[idx] ?? 0;
              if (vel > 0.05) {
                triggerDrumVoice(this.ctx, this.masterGain, lane, Math.max(this.ctx.currentTime, whenCtx), vel * 0.72);
              }
            }
          }
        }
        this.lastScheduledStep = targetStep;
      }

      if (state.metronomeEnabled) {
        const targetBeat = Math.floor(lookahead / beatSec);
        const beatsPerBar =
          state.timeSignature === '3/4' ? 3 : state.timeSignature === '6/8' ? 6 : 4;
        for (let b = this.lastScheduledBeat + 1; b <= targetBeat; b += 1) {
          const whenSong = b * beatSec;
          const whenCtx = this.playOriginCtxTime + (whenSong - this.playOriginSongSec);
          if (whenCtx >= this.ctx.currentTime - 0.02) {
            const accent = ((b % beatsPerBar) + beatsPerBar) % beatsPerBar === 0;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.value = accent ? 1320 : 880;
            const t = Math.max(this.ctx.currentTime, whenCtx);
            g.gain.setValueAtTime(accent ? 0.24 : 0.14, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
            osc.connect(g);
            g.connect(this.masterGain);
            osc.start(t);
            osc.stop(t + 0.05);
          }
        }
        this.lastScheduledBeat = targetBeat;
      }
    }, 35);
  }

  dispose(): void {
    this.stop();
    if (this.masterWasm) {
      this.masterWasm.dispose();
      this.masterWasm = null;
    }
    this.wasmWorkletReady = false;
    this.wasmInitPromise = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.masterLimiter = null;
    this.analyser = null;
  }
}

/**
 * Offline multi-track mixdown via OfflineAudioContext (applies headless `soundcraft-dsp`
 * AudioWorklet FX + Maximizer when available, with native Web Audio fallback; handles
 * fades, gain, pan, speed, pitch, reverse, solo/mute, and live drum pattern).
 */
export async function renderMixdownAudioBuffer(
  state: AudioStudioProjectState,
  onlyTrackId?: string,
): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const totalSec = getProjectEndSeconds(state);
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  const wasmBundle = await loadAudioWasmBundle();
  const offlineWorkletReady = wasmBundle
    ? await ensureAudioWorkletRegistered(offline, wasmBundle)
    : false;

  const masterGain = offline.createGain();
  masterGain.gain.value = dbToLinear(state.masterVolumeDb);

  const offlineMasterWasm =
    wasmBundle && offlineWorkletReady
      ? createWasmMasterDspNode(offline, wasmBundle, 0)
      : null;

  if (offlineMasterWasm) {
    masterGain.connect(offlineMasterWasm.node);
    offlineMasterWasm.node.connect(offline.destination);
  } else {
    const limiter = offline.createDynamicsCompressor();
    limiter.threshold.value = -1.2;
    limiter.ratio.value = 10;
    masterGain.connect(limiter);
    limiter.connect(offline.destination);
  }

  const tracksToRender = onlyTrackId
    ? state.tracks.filter((t) => t.id === onlyTrackId)
    : state.tracks.filter((t) => isTrackAudible(t, state.tracks));

  const neededAssets = new Set<string>();
  for (const t of tracksToRender) {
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

  for (const track of tracksToRender) {
    const trackClips = state.clips.filter((c) => c.trackId === track.id);
    if (trackClips.length === 0) continue;
    const chain = buildAdaptiveTrackFxChain(
      offline,
      track.fx,
      track.pan,
      track.volumeDb,
      wasmBundle,
      offlineWorkletReady,
    );
    chain.output.connect(masterGain);

    for (const clip of trackClips) {
      const buf = getCachedAudioBuffer(clip.assetId);
      if (!buf) continue;
      scheduleClipOnContext(offline, chain.input, clip, buf, 0, 0, totalSec);
    }
  }

  if (!onlyTrackId && state.drumPattern.enabled) {
    const stepSec = 60 / Math.max(40, state.bpm) / 4;
    const totalSteps = Math.floor(totalSec / stepSec);
    const lanes: DrumLaneId[] = ['kick', 'snare', 'clap', 'hihat', 'openhat', 'perc'];
    for (let s = 0; s < totalSteps; s += 1) {
      const idx = s % 16;
      const swingOff = idx % 2 === 1 ? state.drumPattern.swing * stepSec : 0;
      const t = s * stepSec + swingOff;
      if (t >= totalSec - 0.05) break;
      for (const lane of lanes) {
        const vel = state.drumPattern.steps[lane]?.[idx] ?? 0;
        if (vel > 0.05) {
          triggerDrumVoice(offline, masterGain, lane, t, vel * 0.72);
        }
      }
    }
  }

  return offline.startRendering();
}
