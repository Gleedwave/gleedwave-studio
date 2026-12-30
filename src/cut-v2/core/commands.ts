import type {
  EffectLayerConfig,
  TimeMs,
  TimelineClip,
  TimelineState,
  TimelineTrack,
  TrackId,
  TrackKind,
} from './schema.ts';

export interface TimelineCommand {
  readonly label: string;
  execute(state: TimelineState): TimelineState;
  undo(state: TimelineState): TimelineState;
}

export const MIN_CLIP_DURATION_MS = 200;

export function areTracksCompatible(sourceKind: TrackKind, targetKind: TrackKind): boolean {
  return sourceKind === targetKind;
}

export function snapTimeMs(
  rawMs: number,
  snapTargetsMs: readonly number[],
  thresholdMs = 180
): { snappedMs: number; snappedTo: number | null } {
  const clamped = Math.max(0, Math.round(rawMs));
  let bestTarget: number | null = null;
  let bestDist = thresholdMs + 1;
  for (const target of snapTargetsMs) {
    const dist = Math.abs(clamped - target);
    if (dist <= thresholdMs && dist < bestDist) {
      bestDist = dist;
      bestTarget = target;
    }
  }
  return bestTarget !== null
    ? { snappedMs: Math.max(0, Math.round(bestTarget)), snappedTo: bestTarget }
    : { snappedMs: clamped, snappedTo: null };
}

function updateTrack(
  state: TimelineState,
  trackId: TrackId,
  updater: (track: TimelineTrack) => TimelineTrack
): TimelineState {
  let changed = false;
  const tracks = state.tracks.map((track) => {
    if (track.id !== trackId) return track;
    const next = updater(track);
    if (next !== track) changed = true;
    return next;
  });
  return changed ? { ...state, tracks } : state;
}

/**
 * Adds a clip to a specific `trackId`. Undo removes that exact clip from `trackId`.
 */
export class AddClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clip: TimelineClip;

  constructor(trackId: TrackId, clip: TimelineClip) {
    this.trackId = trackId;
    this.clip = { ...clip, trackId };
    this.label = `Add ${clip.name} to ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      if (track.clips.some((c) => c.id === this.clip.id)) return track;
      return {
        ...track,
        clips: [...track.clips, this.clip].sort((a, b) => a.startMs - b.startMs),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: track.clips.filter((c) => c.id !== this.clip.id),
    }));
  }
}

/**
 * Removes a clip identified by its exact `trackId` + `clipId`.
 * Stores the removed clip and index so `undo()` restores it cleanly.
 */
export class RemoveClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private removedClip: TimelineClip | null = null;
  private removedIndex = -1;

  constructor(trackId: TrackId, clipId: string) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.label = `Remove clip ${clipId} from ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const idx = track.clips.findIndex((c) => c.id === this.clipId);
      if (idx < 0) return track;
      this.removedClip = track.clips[idx];
      this.removedIndex = idx;
      const nextClips = track.clips.slice();
      nextClips.splice(idx, 1);
      return { ...track, clips: nextClips };
    });
  }

  undo(state: TimelineState): TimelineState {
    const clip = this.removedClip;
    if (!clip) return state;
    return updateTrack(state, this.trackId, (track) => {
      if (track.clips.some((c) => c.id === clip.id)) return track;
      const nextClips = track.clips.slice();
      const insertAt = Math.max(0, Math.min(nextClips.length, this.removedIndex));
      nextClips.splice(insertAt, 0, clip);
      return { ...track, clips: nextClips };
    });
  }
}

/**
 * Moves a clip horizontally to `nextStartMs` and optionally vertically to a
 * compatible `targetTrackId` (e.g. V2 <-> V1, A1 <-> A2). Undo restores both
 * the previous `trackId` and `startMs`.
 */
export class MoveClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly sourceTrackId: TrackId;
  private readonly targetTrackId: TrackId;
  private readonly clipId: string;
  private readonly nextStartMs: TimeMs;
  private prevStartMs: TimeMs | null = null;

  constructor(
    trackId: TrackId,
    clipId: string,
    nextStartMs: TimeMs,
    targetTrackId?: TrackId
  ) {
    this.sourceTrackId = trackId;
    this.targetTrackId = targetTrackId ?? trackId;
    this.clipId = clipId;
    this.nextStartMs = Math.max(0, Math.round(nextStartMs));
    this.label =
      this.targetTrackId !== this.sourceTrackId
        ? `Move clip ${clipId} from ${this.sourceTrackId} to ${this.targetTrackId}`
        : `Move clip ${clipId} on ${this.sourceTrackId}`;
  }

  execute(state: TimelineState): TimelineState {
    const srcTrack = state.tracks.find((t) => t.id === this.sourceTrackId);
    const dstTrack = state.tracks.find((t) => t.id === this.targetTrackId);
    if (!srcTrack || !dstTrack) return state;
    if (srcTrack.locked || dstTrack.locked) return state;
    if (!areTracksCompatible(srcTrack.kind, dstTrack.kind)) return state;

    const target = srcTrack.clips.find((c) => c.id === this.clipId);
    if (!target) return state;

    if (this.prevStartMs === null) {
      this.prevStartMs = target.startMs;
    }

    if (this.sourceTrackId === this.targetTrackId) {
      if (target.startMs === this.nextStartMs) return state;
      return updateTrack(state, this.sourceTrackId, (track) => ({
        ...track,
        clips: track.clips
          .map((c) => (c.id === this.clipId ? { ...c, startMs: this.nextStartMs } : c))
          .sort((a, b) => a.startMs - b.startMs),
      }));
    }

    const movedClip: TimelineClip = {
      ...target,
      trackId: this.targetTrackId,
      startMs: this.nextStartMs,
    };

    const tracks = state.tracks.map((track) => {
      if (track.id === this.sourceTrackId) {
        return {
          ...track,
          clips: track.clips.filter((c) => c.id !== this.clipId),
        };
      }
      if (track.id === this.targetTrackId) {
        return {
          ...track,
          clips: [...track.clips.filter((c) => c.id !== this.clipId), movedClip].sort(
            (a, b) => a.startMs - b.startMs
          ),
        };
      }
      return track;
    });
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.prevStartMs === null) return state;
    const restoreMs = this.prevStartMs;

    if (this.sourceTrackId === this.targetTrackId) {
      return updateTrack(state, this.sourceTrackId, (track) => ({
        ...track,
        clips: track.clips
          .map((c) => (c.id === this.clipId ? { ...c, startMs: restoreMs } : c))
          .sort((a, b) => a.startMs - b.startMs),
      }));
    }

    const dstTrack = state.tracks.find((t) => t.id === this.targetTrackId);
    const clip = dstTrack?.clips.find((c) => c.id === this.clipId);
    if (!clip) return state;

    const restoredClip: TimelineClip = {
      ...clip,
      trackId: this.sourceTrackId,
      startMs: restoreMs,
    };

    const tracks = state.tracks.map((track) => {
      if (track.id === this.targetTrackId) {
        return {
          ...track,
          clips: track.clips.filter((c) => c.id !== this.clipId),
        };
      }
      if (track.id === this.sourceTrackId) {
        return {
          ...track,
          clips: [...track.clips.filter((c) => c.id !== this.clipId), restoredClip].sort(
            (a, b) => a.startMs - b.startMs
          ),
        };
      }
      return track;
    });
    return { ...state, tracks };
  }
}

/**
 * Trims a clip's left or right edge (`startMs`, `durationMs`, `sourceOffsetMs`).
 * Undo restores the exact previous bounds.
 */
export class TrimClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly nextStartMs: TimeMs;
  private readonly nextDurationMs: TimeMs;
  private readonly nextSourceOffsetMs?: TimeMs;
  private prevClip: { startMs: TimeMs; durationMs: TimeMs; sourceOffsetMs?: TimeMs } | null = null;

  constructor(
    trackId: TrackId,
    clipId: string,
    nextStartMs: TimeMs,
    nextDurationMs: TimeMs,
    nextSourceOffsetMs?: TimeMs
  ) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.nextStartMs = Math.max(0, Math.round(nextStartMs));
    this.nextDurationMs = Math.max(MIN_CLIP_DURATION_MS, Math.round(nextDurationMs));
    this.nextSourceOffsetMs =
      nextSourceOffsetMs !== undefined ? Math.max(0, Math.round(nextSourceOffsetMs)) : undefined;
    this.label = `Trim clip ${clipId} on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const target = track.clips.find((c) => c.id === this.clipId);
      if (!target) return track;
      if (!this.prevClip) {
        this.prevClip = {
          startMs: target.startMs,
          durationMs: target.durationMs,
          sourceOffsetMs: target.sourceOffsetMs,
        };
      }
      const nextOffset = this.nextSourceOffsetMs ?? target.sourceOffsetMs;
      if (
        target.startMs === this.nextStartMs &&
        target.durationMs === this.nextDurationMs &&
        target.sourceOffsetMs === nextOffset
      ) {
        return track;
      }
      return {
        ...track,
        clips: track.clips
          .map((c) =>
            c.id === this.clipId
              ? {
                  ...c,
                  startMs: this.nextStartMs,
                  durationMs: this.nextDurationMs,
                  ...(nextOffset !== undefined ? { sourceOffsetMs: nextOffset } : {}),
                }
              : c
          )
          .sort((a, b) => a.startMs - b.startMs),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    const prev = this.prevClip;
    if (!prev) return state;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: track.clips
        .map((c) =>
          c.id === this.clipId
            ? {
                ...c,
                startMs: prev.startMs,
                durationMs: prev.durationMs,
                sourceOffsetMs: prev.sourceOffsetMs,
              }
            : c
        )
        .sort((a, b) => a.startMs - b.startMs),
    }));
  }
}

/**
 * Reorders a track up or down among adjacent tracks of the same `TrackKind`.
 */
export class ReorderTrackCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly direction: 'up' | 'down';
  private swappedIndices: [number, number] | null = null;

  constructor(trackId: TrackId, direction: 'up' | 'down') {
    this.trackId = trackId;
    this.direction = direction;
    this.label = `Move track ${trackId} ${direction}`;
  }

  execute(state: TimelineState): TimelineState {
    const idx = state.tracks.findIndex((t) => t.id === this.trackId);
    if (idx < 0) return state;
    const targetIdx = this.direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= state.tracks.length) return state;
    const a = state.tracks[idx];
    const b = state.tracks[targetIdx];
    if (a.kind !== b.kind) return state;

    this.swappedIndices = [idx, targetIdx];
    const nextTracks = state.tracks.slice();
    nextTracks[idx] = b;
    nextTracks[targetIdx] = a;
    return { ...state, tracks: nextTracks };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.swappedIndices) return state;
    const [i, j] = this.swappedIndices;
    if (i < 0 || j < 0 || i >= state.tracks.length || j >= state.tracks.length) return state;
    const nextTracks = state.tracks.slice();
    const tmp = nextTracks[i];
    nextTracks[i] = nextTracks[j];
    nextTracks[j] = tmp;
    return { ...state, tracks: nextTracks };
  }
}

/**
 * Adds a non-destructive Effect Layer clip to an FX track above video tracks.
 * Creates an FX track (`FX1`) automatically if none exists. Never modifies V1/V2/A1/A2.
 */
export class AddEffectLayerCommand implements TimelineCommand {
  readonly label: string;
  private readonly clip: TimelineClip;
  private readonly trackId: TrackId;
  private createdTrack = false;

  constructor(clip: TimelineClip, trackId: TrackId = 'FX1') {
    this.trackId = trackId;
    this.clip = { ...clip, trackId };
    this.label = `Add Effect Layer ${clip.name}`;
  }

  execute(state: TimelineState): TimelineState {
    const existing = state.tracks.find((t) => t.id === this.trackId);
    if (existing) {
      if (existing.locked) return state;
      if (existing.clips.some((c) => c.id === this.clip.id)) return state;
      this.createdTrack = false;
      return updateTrack(state, this.trackId, (track) => ({
        ...track,
        clips: [...track.clips, this.clip].sort((a, b) => a.startMs - b.startMs),
      }));
    }

    this.createdTrack = true;
    const fxTrack: TimelineTrack = {
      id: this.trackId,
      label: this.trackId,
      subtitle: 'Effect Layer (Non-Destructive)',
      kind: 'fx',
      clips: [this.clip],
    };

    // Place FX track above all video tracks
    const firstNonFxIdx = state.tracks.findIndex((t) => t.kind !== 'fx');
    const insertIdx = firstNonFxIdx < 0 ? 0 : firstNonFxIdx;
    const nextTracks = state.tracks.slice();
    nextTracks.splice(insertIdx, 0, fxTrack);
    return { ...state, tracks: nextTracks };
  }

  undo(state: TimelineState): TimelineState {
    const track = state.tracks.find((t) => t.id === this.trackId);
    if (!track) return state;
    const remaining = track.clips.filter((c) => c.id !== this.clip.id);
    if (this.createdTrack && remaining.length === 0) {
      return {
        ...state,
        tracks: state.tracks.filter((t) => t.id !== this.trackId),
      };
    }
    return updateTrack(state, this.trackId, (t) => ({
      ...t,
      clips: remaining,
    }));
  }
}

/**
 * Deletes an Effect Layer clip from an FX track (and removes the FX track if empty)
 * without touching any clips on V1, V2, A1, or A2. Fully reversible via Undo.
 */
export class RemoveEffectLayerCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private removedClip: TimelineClip | null = null;
  private removedClipIndex = -1;
  private removedEmptyTrack: { track: TimelineTrack; index: number } | null = null;

  constructor(trackId: TrackId, clipId: string) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.label = `Delete Effect Layer ${clipId}`;
  }

  execute(state: TimelineState): TimelineState {
    const trackIdx = state.tracks.findIndex((t) => t.id === this.trackId);
    if (trackIdx < 0) return state;
    const track = state.tracks[trackIdx];
    if (track.kind !== 'fx' || track.locked) return state;

    const clipIdx = track.clips.findIndex((c) => c.id === this.clipId);
    if (clipIdx < 0) return state;

    this.removedClip = track.clips[clipIdx];
    this.removedClipIndex = clipIdx;
    const nextClips = track.clips.slice();
    nextClips.splice(clipIdx, 1);

    if (nextClips.length === 0) {
      this.removedEmptyTrack = { track, index: trackIdx };
      const nextTracks = state.tracks.slice();
      nextTracks.splice(trackIdx, 1);
      return { ...state, tracks: nextTracks };
    }

    this.removedEmptyTrack = null;
    return updateTrack(state, this.trackId, (t) => ({
      ...t,
      clips: nextClips,
    }));
  }

  undo(state: TimelineState): TimelineState {
    if (!this.removedClip) return state;
    if (this.removedEmptyTrack) {
      const { track, index } = this.removedEmptyTrack;
      if (state.tracks.some((t) => t.id === track.id)) return state;
      const nextTracks = state.tracks.slice();
      const insertAt = Math.max(0, Math.min(nextTracks.length, index));
      nextTracks.splice(insertAt, 0, track);
      return { ...state, tracks: nextTracks };
    }

    const clip = this.removedClip;
    return updateTrack(state, this.trackId, (track) => {
      if (track.clips.some((c) => c.id === clip.id)) return track;
      const nextClips = track.clips.slice();
      const insertAt = Math.max(0, Math.min(nextClips.length, this.removedClipIndex));
      nextClips.splice(insertAt, 0, clip);
      return { ...track, clips: nextClips };
    });
  }
}

/**
 * Updates parameters on a non-destructive FX clip with Undo/Redo support.
 */
export class UpdateEffectLayerCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly patch: Partial<EffectLayerConfig>;
  private prevEffect: EffectLayerConfig | null = null;

  constructor(trackId: TrackId, clipId: string, patch: Partial<EffectLayerConfig>) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.patch = { ...patch };
    this.label = `Update Effect Layer ${clipId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.kind !== 'fx' || track.locked) return track;
      const target = track.clips.find((c) => c.id === this.clipId);
      if (!target || !target.effect) return track;
      if (!this.prevEffect) {
        this.prevEffect = { ...target.effect };
      }
      return {
        ...track,
        clips: track.clips.map((c) =>
          c.id === this.clipId && c.effect
            ? { ...c, effect: { ...c.effect, ...this.patch } }
            : c
        ),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    const prev = this.prevEffect;
    if (!prev) return state;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: track.clips.map((c) => (c.id === this.clipId ? { ...c, effect: prev } : c)),
    }));
  }
}

/**
 * Splits a clip on `trackId` at `splitAtMs` into two contiguous clips.
 * Undo restores the original unsplit clip.
 */
export class SplitClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly splitAtMs: TimeMs;
  private readonly rightClipId: string;
  private originalClip: TimelineClip | null = null;

  constructor(trackId: TrackId, clipId: string, splitAtMs: TimeMs, rightClipId: string) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.splitAtMs = Math.round(splitAtMs);
    this.rightClipId = rightClipId;
    this.label = `Split clip ${clipId} on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const idx = track.clips.findIndex((c) => c.id === this.clipId);
      if (idx < 0) return track;
      const orig = track.clips[idx];
      const clipEnd = orig.startMs + orig.durationMs;
      if (this.splitAtMs <= orig.startMs + 50 || this.splitAtMs >= clipEnd - 50) {
        return track;
      }

      this.originalClip = orig;
      const leftDuration = this.splitAtMs - orig.startMs;
      const rightDuration = clipEnd - this.splitAtMs;

      const leftClip: TimelineClip = {
        ...orig,
        durationMs: leftDuration,
      };
      const rightClip: TimelineClip = {
        ...orig,
        id: this.rightClipId,
        startMs: this.splitAtMs,
        durationMs: rightDuration,
        sourceOffsetMs: (orig.sourceOffsetMs ?? 0) + leftDuration,
      };

      const nextClips = track.clips.slice();
      nextClips.splice(idx, 1, leftClip, rightClip);
      return { ...track, clips: nextClips };
    });
  }

  undo(state: TimelineState): TimelineState {
    const orig = this.originalClip;
    if (!orig) return state;
    return updateTrack(state, this.trackId, (track) => {
      const idx = track.clips.findIndex((c) => c.id === this.clipId);
      if (idx < 0) return track;
      const nextClips = track.clips
        .filter((c) => c.id !== this.rightClipId)
        .map((c) => (c.id === this.clipId ? orig : c));
      return { ...track, clips: nextClips };
    });
  }
}

export class CommandStack {
  private readonly undoStack: TimelineCommand[] = [];
  private readonly redoStack: TimelineCommand[] = [];
  private readonly maxDepth: number;

  constructor(maxDepth = 100) {
    this.maxDepth = Math.max(1, maxDepth);
  }

  execute(state: TimelineState, command: TimelineCommand): TimelineState {
    const nextState = command.execute(state);
    if (nextState === state) return state;
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxDepth) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
    return nextState;
  }

  undo(state: TimelineState): TimelineState {
    const command = this.undoStack.pop();
    if (!command) return state;
    const prevState = command.undo(state);
    this.redoStack.push(command);
    return prevState;
  }

  redo(state: TimelineState): TimelineState {
    const command = this.redoStack.pop();
    if (!command) return state;
    const nextState = command.execute(state);
    this.undoStack.push(command);
    return nextState;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undoDepth(): number {
    return this.undoStack.length;
  }

  redoDepth(): number {
    return this.redoStack.length;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

/**
 * Creates the default 4-track cut-v2 timeline state:
 * V2 (Overlay / Mask), V1 (Main Video), A1 (Audio Stereo), A2 (Dialogue / SFX).
 */
export function createDefaultTimelineState(durationMs = 10_000): TimelineState {
  return {
    tracks: [
      {
        id: 'V2',
        label: 'V2',
        subtitle: 'Overlay / Mask',
        kind: 'video',
        clips: [
          {
            id: 'v2-overlay-1',
            trackId: 'V2',
            name: 'City Roam Overlay.mp4',
            startMs: 1200,
            durationMs: Math.min(4800, Math.max(1000, durationMs - 1200)),
          },
        ],
      },
      {
        id: 'V1',
        label: 'V1',
        subtitle: 'Main Video',
        kind: 'video',
        clips: [
          {
            id: 'v1-main-1',
            trackId: 'V1',
            name: 'Studio Demo Clip',
            startMs: 0,
            durationMs,
          },
        ],
      },
      {
        id: 'A1',
        label: 'A1',
        subtitle: 'Audio Stereo',
        kind: 'audio',
        clips: [
          {
            id: 'a1-stereo-1',
            trackId: 'A1',
            name: 'Stereo Bed 48kHz',
            startMs: 0,
            durationMs,
          },
        ],
      },
      {
        id: 'A2',
        label: 'A2',
        subtitle: 'Dialogue / SFX',
        kind: 'audio',
        clips: [
          {
            id: 'a2-sfx-1',
            trackId: 'A2',
            name: 'Voiceover / SFX',
            startMs: 800,
            durationMs: Math.min(5400, Math.max(1000, durationMs - 800)),
          },
        ],
      },
    ],
  };
}

/**
 * Creates the full pro NLE timeline state with V2, V1, A1, A2, and A3 (Music).
 * V3 Effect Layer (`kind: 'fx'`) is inserted above V2 when the user adds an FX layer.
 */
export function createProTimelineState(durationMs = 10_000): TimelineState {
  const base = createDefaultTimelineState(durationMs);
  return {
    tracks: [
      ...base.tracks,
      {
        id: 'A3',
        label: 'A3',
        subtitle: 'Music',
        kind: 'audio',
        clips: [
          {
            id: 'a3-music-1',
            trackId: 'A3',
            name: 'Ambient Score Bed',
            startMs: 0,
            durationMs,
          },
        ],
      },
    ],
  };
}
