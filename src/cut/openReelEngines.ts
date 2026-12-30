/**
 * OpenReel-inspired Timeline & Audio Engines for Gleedwave Cut.
 *
 * Selectively adapted from MIT-licensed patterns in Augani/openreel-video:
 * - Web Audio RMS/transient Beat Detection (adapted from beat-detection-engine.ts)
 * - Live Dialogue-Aware Audio Ducking (adapted from live-ducking.ts)
 * - Lock- & Marker-Preserving Ripple Delete (adapted from ripple-delete.ts)
 */

import type {
  AudioChannelState,
  AudioClip,
  LaneId,
  OverlayClip,
  TextClip,
  VideoClip,
} from './types';

/* ============================================================================
 * 1. WEB AUDIO TRANSIENT / ENERGY BEAT DETECTION
 * ============================================================================ */

export interface DetectedBeat {
  time: number;
  strength: number; // 0..1
  index: number;
  isDownbeat: boolean;
}

export interface BeatDetectionResult {
  bpm: number;
  confidence: number; // 0..1
  beats: DetectedBeat[];
  method: 'webaudio' | 'waveform-fallback';
}

export interface BeatDetectionOptions {
  minBpm?: number;
  maxBpm?: number;
  sensitivity?: number; // 0..1 (default 0.55)
  maxBeats?: number;
  clipStart?: number;
  clipDuration?: number;
  sourceStart?: number;
}

/**
 * Runs Web Audio transient/energy onset analysis on an audio/video Blob or URL.
 * Decodes PCM via AudioContext, computes windowed RMS energy + smoothed positive
 * spectral flux, detects adaptive peaks, estimates BPM, and maps beats to timeline time.
 */
export async function detectBeatsFromAudioSource(
  source: Blob | string,
  options: BeatDetectionOptions = {},
): Promise<BeatDetectionResult> {
  const minBpm = options.minBpm ?? 60;
  const maxBpm = options.maxBpm ?? 195;
  const sensitivity = Math.max(0.1, Math.min(0.95, options.sensitivity ?? 0.55));
  const maxBeats = options.maxBeats ?? 64;
  const clipStart = options.clipStart ?? 0;
  const sourceStart = options.sourceStart ?? 0;

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (!AudioCtx) {
    return { bpm: 120, confidence: 0, beats: [], method: 'waveform-fallback' };
  }

  let ctx: AudioContext | null = null;
  try {
    const arrayBuffer =
      typeof source === 'string'
        ? await (await fetch(source)).arrayBuffer()
        : await source.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const result = analyzeAudioBufferBeats(audioBuffer, {
      minBpm,
      maxBpm,
      sensitivity,
      maxBeats,
      clipStart,
      clipDuration: options.clipDuration ?? audioBuffer.duration,
      sourceStart,
    });
    return result;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

/**
 * Pure PCM beat analysis on a decoded AudioBuffer.
 */
export function analyzeAudioBufferBeats(
  audioBuffer: AudioBuffer,
  options: Required<
    Pick<
      BeatDetectionOptions,
      'minBpm' | 'maxBpm' | 'sensitivity' | 'maxBeats' | 'clipStart' | 'clipDuration' | 'sourceStart'
    >
  >,
): BeatDetectionResult {
  const sr = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const startSample = Math.max(0, Math.min(totalSamples - 1, Math.floor(options.sourceStart * sr)));
  const endSample = Math.min(
    totalSamples,
    startSample + Math.ceil(Math.max(0.5, options.clipDuration) * sr),
  );
  const length = Math.max(0, endSample - startSample);

  // Mix down to mono for reliable transient energy
  const mono = new Float32Array(length);
  const channels = Math.min(2, audioBuffer.numberOfChannels);
  for (let ch = 0; ch < channels; ch += 1) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      mono[i] += data[startSample + i] / channels;
    }
  }

  const windowSize = 2048;
  const hopSize = 512;
  const numFrames = Math.floor((length - windowSize) / hopSize);
  if (numFrames < 6) {
    return { bpm: 120, confidence: 0, beats: [], method: 'webaudio' };
  }

  // Step 1: Windowed RMS energy
  const energies = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f += 1) {
    const offset = f * hopSize;
    let sumSq = 0;
    for (let j = 0; j < windowSize; j += 1) {
      const s = mono[offset + j];
      sumSq += s * s;
    }
    energies[f] = Math.sqrt(sumSq / windowSize);
  }

  // Step 2: 5-frame moving average smoothing + positive transient flux
  const smoothed = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f += 1) {
    let acc = 0;
    let cnt = 0;
    for (let k = -2; k <= 2; k += 1) {
      const idx = f + k;
      if (idx >= 0 && idx < numFrames) {
        acc += energies[idx];
        cnt += 1;
      }
    }
    smoothed[f] = acc / Math.max(1, cnt);
  }

  const flux = new Float32Array(numFrames);
  let maxFlux = 0;
  for (let f = 1; f < numFrames; f += 1) {
    const diff = Math.max(0, smoothed[f] - smoothed[f - 1]);
    flux[f] = diff;
    if (diff > maxFlux) maxFlux = diff;
  }

  if (maxFlux <= 1e-6) {
    return { bpm: 120, confidence: 0, beats: [], method: 'webaudio' };
  }

  // Step 3: Adaptive local threshold + peak picking with min spacing
  const minSpacingSec = 60 / options.maxBpm;
  const minSpacingFrames = Math.max(2, Math.floor((minSpacingSec * sr) / hopSize));
  const localHalfWin = 18;
  const mult = 2.05 - options.sensitivity * 1.05; // ~1.47 at sensitivity 0.55

  const rawPeaks: { frame: number; strength: number }[] = [];
  let lastPeakFrame = -minSpacingFrames;

  for (let f = 2; f < numFrames - 2; f += 1) {
    const val = flux[f];
    if (val <= flux[f - 1] || val < flux[f + 1]) continue;

    let localSum = 0;
    let localCnt = 0;
    for (let k = Math.max(0, f - localHalfWin); k <= Math.min(numFrames - 1, f + localHalfWin); k += 1) {
      localSum += flux[k];
      localCnt += 1;
    }
    const localMean = localSum / Math.max(1, localCnt);
    if (val > Math.max(localMean * mult, maxFlux * 0.14) && f - lastPeakFrame >= minSpacingFrames) {
      rawPeaks.push({ frame: f, strength: Math.min(1, val / maxFlux) });
      lastPeakFrame = f;
    }
  }

  // Step 4: Estimate BPM from inter-onset intervals
  const ioiCounts = new Map<number, number>();
  for (let i = 1; i < rawPeaks.length; i += 1) {
    const dt = ((rawPeaks[i].frame - rawPeaks[i - 1].frame) * hopSize) / sr;
    if (dt <= 0.15 || dt > 1.5) continue;
    let bpm = Math.round(60 / dt);
    while (bpm < options.minBpm) bpm *= 2;
    while (bpm > options.maxBpm) bpm = Math.round(bpm / 2);
    const bucket = Math.round(bpm / 2) * 2;
    ioiCounts.set(bucket, (ioiCounts.get(bucket) ?? 0) + 1);
  }

  let bestBpm = 120;
  let bestCount = 0;
  for (const [bpm, cnt] of ioiCounts.entries()) {
    if (cnt > bestCount) {
      bestCount = cnt;
      bestBpm = bpm;
    }
  }
  const confidence = rawPeaks.length > 2 ? Math.min(1, bestCount / Math.max(1, rawPeaks.length - 1)) : 0;

  // Step 5: Cap to strongest beats if very long clip, preserve chronological order
  const selected =
    rawPeaks.length > options.maxBeats
      ? [...rawPeaks]
          .sort((a, b) => b.strength - a.strength)
          .slice(0, options.maxBeats)
          .sort((a, b) => a.frame - b.frame)
      : rawPeaks;

  const beats: DetectedBeat[] = selected.map((p, idx) => ({
    time: Number((options.clipStart + (p.frame * hopSize) / sr).toFixed(2)),
    strength: Number(p.strength.toFixed(2)),
    index: idx,
    isDownbeat: idx % 4 === 0,
  }));

  return {
    bpm: bestBpm,
    confidence: Number(confidence.toFixed(2)),
    beats,
    method: 'webaudio',
  };
}

/* ============================================================================
 * 2. LIVE AUDIO DUCKING (ADAPTED FROM OPENREEL live-ducking.ts)
 * ============================================================================ */

export interface DuckingInterval {
  start: number;
  end: number;
}

export interface DuckingParams {
  enabled: boolean;
  /** 0..100: higher = faster attack & longer hold under dialogue */
  sensitivity: number;
  /** 3..30 dB reduction */
  reductionDb: number;
}

export interface DuckingAutomationPoint {
  time: number;
  gain: number; // linear 0..1
}

/**
 * Collects timeline intervals where dialogue/voiceover is active:
 * - Audible V1 video clips (unless muted or audio-detached)
 * - Any A1/A2 clip explicitly tagged `audioRole === 'dialogue'`
 * - If ducking is enabled on A2 (SFX/Music), active non-ducking A1 clips act as dialogue/voiceover
 */
export function collectDialogueIntervals(args: {
  targetTrack: 'A1' | 'A2';
  v1Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  sensitivity: number;
}): DuckingInterval[] {
  const { targetTrack, v1Clips, a1Clips, a2Clips, channels, sensitivity } = args;
  const raw: DuckingInterval[] = [];

  // V1 embedded dialogue
  if (!channels.V1?.muted) {
    for (const c of v1Clips) {
      if (c.kind === 'video' && !c.audioDetached && c.volume > 0.02 && c.duration > 0.05) {
        raw.push({ start: c.start, end: c.start + c.duration });
      }
    }
  }

  // Explicitly tagged dialogue clips on any unmuted audio track (excluding self track if same)
  const checkAudio = (track: 'A1' | 'A2', clips: AudioClip[]) => {
    if (channels[track]?.muted) return;
    for (const c of clips) {
      if (c.muted || c.volume <= 0.02 || c.duration <= 0.05) continue;
      const isDialogue =
        c.audioRole === 'dialogue' ||
        (targetTrack === 'A2' && track === 'A1' && !channels.A1?.duckingEnabled && !c.autoDuck);
      if (isDialogue) {
        raw.push({ start: c.start, end: c.start + c.duration });
      }
    }
  };
  checkAudio('A1', a1Clips);
  checkAudio('A2', a2Clips);

  if (raw.length === 0) return [];
  raw.sort((a, b) => a.start - b.start);

  // Higher sensitivity merges wider pauses between spoken phrases into one smooth duck
  const holdSec = 0.12 + (Math.max(0, Math.min(100, sensitivity)) / 100) * 0.55;
  const merged: DuckingInterval[] = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && r.start - last.end <= holdSec) {
      last.end = Math.max(last.end, r.end);
    } else {
      merged.push({ start: r.start, end: r.end });
    }
  }
  return merged;
}

/**
 * Computes piecewise-linear gain automation points (1.0 = untouched, <1.0 = ducked).
 */
export function buildDuckingEnvelope(
  intervals: readonly DuckingInterval[],
  params: DuckingParams,
): DuckingAutomationPoint[] {
  if (!params.enabled || intervals.length === 0) return [];
  const sens = Math.max(0, Math.min(100, params.sensitivity));
  const reductionDb = Math.max(1, Math.min(36, params.reductionDb));
  const duckedGain = Math.pow(10, -reductionDb / 20);
  // Sensitivity controls ramp responsiveness
  const attackSec = Math.max(0.08, 0.36 - (sens / 100) * 0.24);
  const releaseSec = Math.max(0.18, 0.24 + (sens / 100) * 0.38);

  const pts: DuckingAutomationPoint[] = [];
  for (const r of intervals) {
    pts.push({ time: Math.max(0, r.start - attackSec), gain: 1 });
    pts.push({ time: r.start, gain: duckedGain });
    pts.push({ time: r.end, gain: duckedGain });
    pts.push({ time: r.end + releaseSec, gain: 1 });
  }
  return pts;
}

/**
 * Evaluates instantaneous linear ducking gain (0..1) at `timeSec`.
 */
export function evaluateDuckingGainAtTime(
  timeSec: number,
  intervals: readonly DuckingInterval[],
  params: DuckingParams,
): number {
  if (!params.enabled || intervals.length === 0) return 1;
  const sens = Math.max(0, Math.min(100, params.sensitivity));
  const reductionDb = Math.max(1, Math.min(36, params.reductionDb));
  const duckedGain = Math.pow(10, -reductionDb / 20);
  const attackSec = Math.max(0.08, 0.36 - (sens / 100) * 0.24);
  const releaseSec = Math.max(0.18, 0.24 + (sens / 100) * 0.38);

  let gain = 1;
  for (const r of intervals) {
    if (timeSec >= r.start && timeSec <= r.end) {
      return duckedGain;
    }
    if (timeSec >= r.start - attackSec && timeSec < r.start) {
      const t = (timeSec - (r.start - attackSec)) / attackSec;
      gain = Math.min(gain, 1 - (1 - duckedGain) * t);
    } else if (timeSec > r.end && timeSec <= r.end + releaseSec) {
      const t = (timeSec - r.end) / releaseSec;
      gain = Math.min(gain, duckedGain + (1 - duckedGain) * t);
    }
  }
  return gain;
}

/* ============================================================================
 * 3. SYNC-LOCK & MARKER-PRESERVING RIPPLE DELETE (ADAPTED FROM ripple-delete.ts)
 * ============================================================================ */

export interface RippleDeleteInput {
  selectedKeys: string[];
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  lockedTracks: Partial<Record<LaneId, boolean>>;
}

export interface RippleDeleteOutput {
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  removedCount: number;
  closedGapSec: number;
}

function mergeIntervals(ranges: { start: number; end: number }[]): { start: number; end: number }[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end + 1e-4) {
      last.end = Math.max(last.end, r.end);
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

/**
 * Removes selected clips (plus linked video/audio partners on unlocked tracks)
 * and ripples all subsequent clips on unlocked tracks left to close every gap,
 * while strictly preserving locked tracks and timeline/beat markers.
 */
export function computeRippleDeletePlan(input: RippleDeleteInput): RippleDeleteOutput {
  const { selectedKeys, lockedTracks } = input;
  const keySet = new Set(selectedKeys);

  // Collect linkedGroupIds of any selected unlocked clips so linked V/A pairs delete cleanly together
  const linkedGroups = new Set<string>();
  const isLockedLane = (defaultLane: LaneId, lane: LaneId): boolean =>
    Boolean(lockedTracks[lane] || lockedTracks[defaultLane]);

  const matchesSelection = (defaultLane: LaneId, lane: LaneId, id: string): boolean =>
    keySet.has(`${defaultLane}:${id}`) || keySet.has(`${lane}:${id}`);

  const collectGroup = (defaultLane: LaneId, lane: LaneId, id: string, group?: string) => {
    if (isLockedLane(defaultLane, lane)) return;
    if (matchesSelection(defaultLane, lane, id) && group) linkedGroups.add(group);
  };
  input.v1Clips.forEach((c) => collectGroup('V1', c.lane ?? 'V1', c.id, c.linkedGroupId));
  input.v2Clips.forEach((c) => collectGroup('V2', c.lane ?? 'V2', c.id, c.linkedGroupId));
  input.a1Clips.forEach((c) => collectGroup('A1', c.lane ?? 'A1', c.id, c.linkedGroupId));
  input.a2Clips.forEach((c) => collectGroup('A2', c.lane ?? 'A2', c.id, c.linkedGroupId));

  const isClipDoomed = (
    defaultLane: LaneId,
    lane: LaneId,
    id: string,
    group?: string,
  ): boolean => {
    if (isLockedLane(defaultLane, lane)) return false;
    return matchesSelection(defaultLane, lane, id) || Boolean(group && linkedGroups.has(group));
  };

  const deletedSpans: { start: number; end: number }[] = [];
  let removedCount = 0;

  const filterList = <T extends { id: string; start: number; duration: number; lane?: LaneId; linkedGroupId?: string }>(
    list: T[],
    defaultLane: LaneId,
  ): T[] => {
    const kept: T[] = [];
    for (const c of list) {
      const lane = c.lane ?? defaultLane;
      if (isClipDoomed(defaultLane, lane, c.id, c.linkedGroupId)) {
        deletedSpans.push({ start: c.start, end: c.start + c.duration });
        removedCount += 1;
      } else {
        kept.push(c);
      }
    }
    return kept;
  };

  const v1Kept = filterList(input.v1Clips, 'V1');
  const v2Kept = filterList(input.v2Clips, 'V2');
  const a1Kept = filterList(input.a1Clips, 'A1');
  const a2Kept = filterList(input.a2Clips, 'A2');
  const t1Kept = filterList(input.t1Clips, 'T1');
  const o1Kept = filterList(input.o1Clips, 'O1');

  const intervals = mergeIntervals(deletedSpans);
  const closedGapSec = intervals.reduce((acc, r) => acc + Math.max(0, r.end - r.start), 0);

  // Shift every clip on unlocked tracks left by the sum of merged deleted intervals before its start
  const shiftClipList = <T extends { start: number; lane?: LaneId }>(
    list: T[],
    defaultLane: LaneId,
  ): T[] =>
    list.map((c) => {
      const lane = c.lane ?? defaultLane;
      if (lockedTracks[lane]) return c;
      let shift = 0;
      for (const r of intervals) {
        if (c.start >= r.end - 0.015) {
          shift += r.end - r.start;
        }
      }
      if (shift <= 1e-4) return c;
      return { ...c, start: Number(Math.max(0, c.start - shift).toFixed(3)) };
    });

  return {
    v1Clips: shiftClipList(v1Kept, 'V1'),
    v2Clips: shiftClipList(v2Kept, 'V2'),
    a1Clips: shiftClipList(a1Kept, 'A1'),
    a2Clips: shiftClipList(a2Kept, 'A2'),
    t1Clips: shiftClipList(t1Kept, 'T1'),
    o1Clips: shiftClipList(o1Kept, 'O1'),
    removedCount,
    closedGapSec: Number(closedGapSec.toFixed(2)),
  };
}
