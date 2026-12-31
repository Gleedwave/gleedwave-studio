import type {
  ClipColorGradePatch,
  ClipTransition,
  EffectLayerConfig,
  TimeMs,
  TimelineClip,
  TimelineState,
  TimelineTrack,
  TitleOverlayState,
  TrackHeightPreset,
  TrackId,
  TrackKind,
  Transform,
  VideoDenoiseSettings,
  VoiceDenoiseSettings,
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
 * Removes a clip identified by its exact `trackId` + `clipId` (and any linked
 * clips sharing the same `linkedGroupId`). Stores removed clips & indices so
 * `undo()` restores them cleanly.
 */
export class RemoveClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private removedEntries: Array<{ trackId: TrackId; clip: TimelineClip; index: number }> = [];

  constructor(trackId: TrackId, clipId: string) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.label = `Remove clip ${clipId} from ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    const primaryTrack = state.tracks.find((t) => t.id === this.trackId);
    if (!primaryTrack || primaryTrack.locked) return state;
    const primaryIdx = primaryTrack.clips.findIndex((c) => c.id === this.clipId);
    if (primaryIdx < 0) return state;
    const primaryClip = primaryTrack.clips[primaryIdx];
    const groupId = primaryClip.linkedGroupId;

    const removed: Array<{ trackId: TrackId; clip: TimelineClip; index: number }> = [];
    const tracks = state.tracks.map((track) => {
      if (track.locked) return track;
      let trackChanged = false;
      const kept: TimelineClip[] = [];
      track.clips.forEach((c, idx) => {
        const isPrimary = track.id === this.trackId && c.id === this.clipId;
        const isLinked = Boolean(groupId && c.linkedGroupId === groupId);
        if (isPrimary || isLinked) {
          removed.push({ trackId: track.id, clip: c, index: idx });
          trackChanged = true;
        } else {
          kept.push(c);
        }
      });
      return trackChanged ? { ...track, clips: kept } : track;
    });

    if (removed.length === 0) return state;
    this.removedEntries = removed;
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.removedEntries.length === 0) return state;
    let next = state;
    for (const entry of this.removedEntries) {
      next = updateTrack(next, entry.trackId, (track) => {
        if (track.clips.some((c) => c.id === entry.clip.id)) return track;
        const nextClips = track.clips.slice();
        const insertAt = Math.max(0, Math.min(nextClips.length, entry.index));
        nextClips.splice(insertAt, 0, entry.clip);
        return { ...track, clips: nextClips };
      });
    }
    return next;
  }
}

/**
 * Moves a clip horizontally to `nextStartMs` and optionally vertically to a
 * compatible `targetTrackId` (e.g. V2 <-> V1, A1 <-> A2). If the clip has a
 * `linkedGroupId`, all linked clips shift horizontally by the same delta.
 * Undo restores all previous tracks and `startMs` values.
 */
export class MoveClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly sourceTrackId: TrackId;
  private readonly targetTrackId: TrackId;
  private readonly clipId: string;
  private readonly nextStartMs: TimeMs;
  private prevStartMs: TimeMs | null = null;
  private linkedPrevStarts: Array<{ trackId: TrackId; clipId: string; startMs: TimeMs }> = [];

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

    const deltaMs = this.nextStartMs - target.startMs;
    if (this.sourceTrackId === this.targetTrackId && deltaMs === 0) return state;

    const groupId = target.linkedGroupId;
    const prevLinked: Array<{ trackId: TrackId; clipId: string; startMs: TimeMs }> = [];

    const movedPrimary: TimelineClip = {
      ...target,
      trackId: this.targetTrackId,
      startMs: this.nextStartMs,
    };

    const tracks = state.tracks.map((track) => {
      let clips = track.clips;
      let changed = false;

      if (this.sourceTrackId === this.targetTrackId) {
        if (track.id === this.sourceTrackId) {
          clips = clips.map((c) => (c.id === this.clipId ? movedPrimary : c));
          changed = true;
        }
      } else {
        if (track.id === this.sourceTrackId) {
          clips = clips.filter((c) => c.id !== this.clipId);
          changed = true;
        }
        if (track.id === this.targetTrackId) {
          clips = [...clips.filter((c) => c.id !== this.clipId), movedPrimary];
          changed = true;
        }
      }

      if (groupId && !track.locked && deltaMs !== 0) {
        clips = clips.map((c) => {
          if (c.id !== this.clipId && c.linkedGroupId === groupId) {
            prevLinked.push({ trackId: track.id, clipId: c.id, startMs: c.startMs });
            changed = true;
            return { ...c, startMs: Math.max(0, Math.round(c.startMs + deltaMs)) };
          }
          return c;
        });
      }

      return changed ? { ...track, clips: clips.slice().sort((a, b) => a.startMs - b.startMs) } : track;
    });

    if (this.linkedPrevStarts.length === 0) {
      this.linkedPrevStarts = prevLinked;
    }
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.prevStartMs === null) return state;
    const restoreMs = this.prevStartMs;

    let next = state;
    if (this.sourceTrackId === this.targetTrackId) {
      next = updateTrack(next, this.sourceTrackId, (track) => ({
        ...track,
        clips: track.clips
          .map((c) => (c.id === this.clipId ? { ...c, startMs: restoreMs } : c))
          .sort((a, b) => a.startMs - b.startMs),
      }));
    } else {
      const dstTrack = next.tracks.find((t) => t.id === this.targetTrackId);
      const clip = dstTrack?.clips.find((c) => c.id === this.clipId);
      if (clip) {
        const restoredClip: TimelineClip = {
          ...clip,
          trackId: this.sourceTrackId,
          startMs: restoreMs,
        };
        next = {
          ...next,
          tracks: next.tracks.map((track) => {
            if (track.id === this.targetTrackId) {
              return { ...track, clips: track.clips.filter((c) => c.id !== this.clipId) };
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
          }),
        };
      }
    }

    for (const linked of this.linkedPrevStarts) {
      next = updateTrack(next, linked.trackId, (track) => ({
        ...track,
        clips: track.clips
          .map((c) => (c.id === linked.clipId ? { ...c, startMs: linked.startMs } : c))
          .sort((a, b) => a.startMs - b.startMs),
      }));
    }
    return next;
  }
}

/**
 * Trims a clip's left or right edge (`startMs`, `durationMs`, `sourceOffsetMs`),
 * and applies matching trim deltas to any linked clips sharing `linkedGroupId`.
 * Undo restores all previous bounds cleanly.
 */
export class TrimClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly nextStartMs: TimeMs;
  private readonly nextDurationMs: TimeMs;
  private readonly nextSourceOffsetMs?: TimeMs;
  private prevBounds: Array<{
    trackId: TrackId;
    clipId: string;
    startMs: TimeMs;
    durationMs: TimeMs;
    sourceOffsetMs?: TimeMs;
  }> = [];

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
    const primaryTrack = state.tracks.find((t) => t.id === this.trackId);
    if (!primaryTrack || primaryTrack.locked) return state;
    const target = primaryTrack.clips.find((c) => c.id === this.clipId);
    if (!target) return state;

    const nextOffset = this.nextSourceOffsetMs ?? target.sourceOffsetMs;
    if (
      target.startMs === this.nextStartMs &&
      target.durationMs === this.nextDurationMs &&
      target.sourceOffsetMs === nextOffset
    ) {
      return state;
    }

    const deltaStart = this.nextStartMs - target.startMs;
    const deltaDur = this.nextDurationMs - target.durationMs;
    const groupId = target.linkedGroupId;
    const recorded: typeof this.prevBounds = [];

    const tracks = state.tracks.map((track) => {
      if (track.locked) return track;
      let changed = false;
      const nextClips = track.clips.map((c) => {
        if (track.id === this.trackId && c.id === this.clipId) {
          recorded.push({
            trackId: track.id,
            clipId: c.id,
            startMs: c.startMs,
            durationMs: c.durationMs,
            sourceOffsetMs: c.sourceOffsetMs,
          });
          changed = true;
          return {
            ...c,
            startMs: this.nextStartMs,
            durationMs: this.nextDurationMs,
            ...(nextOffset !== undefined ? { sourceOffsetMs: nextOffset } : {}),
          };
        }
        if (groupId && c.linkedGroupId === groupId) {
          recorded.push({
            trackId: track.id,
            clipId: c.id,
            startMs: c.startMs,
            durationMs: c.durationMs,
            sourceOffsetMs: c.sourceOffsetMs,
          });
          changed = true;
          return {
            ...c,
            startMs: Math.max(0, Math.round(c.startMs + deltaStart)),
            durationMs: Math.max(MIN_CLIP_DURATION_MS, Math.round(c.durationMs + deltaDur)),
            ...(c.sourceOffsetMs !== undefined || deltaStart !== 0
              ? { sourceOffsetMs: Math.max(0, Math.round((c.sourceOffsetMs ?? 0) + deltaStart)) }
              : {}),
          };
        }
        return c;
      });
      return changed
        ? { ...track, clips: nextClips.sort((a, b) => a.startMs - b.startMs) }
        : track;
    });

    if (this.prevBounds.length === 0) {
      this.prevBounds = recorded;
    }
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.prevBounds.length === 0) return state;
    let next = state;
    for (const prev of this.prevBounds) {
      next = updateTrack(next, prev.trackId, (track) => ({
        ...track,
        clips: track.clips
          .map((c) =>
            c.id === prev.clipId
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
    return next;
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
 * Splits a clip on `trackId` at `splitAtMs` into two contiguous clips (and any
 * linked clips sharing `linkedGroupId` that span `splitAtMs`).
 * Undo restores all original unsplit clips.
 */
export class SplitClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly splitAtMs: TimeMs;
  private readonly rightClipId: string;
  private splitRecords: Array<{ trackId: TrackId; original: TimelineClip; rightId: string }> = [];

  constructor(trackId: TrackId, clipId: string, splitAtMs: TimeMs, rightClipId: string) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.splitAtMs = Math.round(splitAtMs);
    this.rightClipId = rightClipId;
    this.label = `Split clip ${clipId} on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    const primaryTrack = state.tracks.find((t) => t.id === this.trackId);
    if (!primaryTrack || primaryTrack.locked) return state;
    const primaryOrig = primaryTrack.clips.find((c) => c.id === this.clipId);
    if (!primaryOrig) return state;
    const primaryEnd = primaryOrig.startMs + primaryOrig.durationMs;
    if (this.splitAtMs <= primaryOrig.startMs + 50 || this.splitAtMs >= primaryEnd - 50) {
      return state;
    }

    const groupId = primaryOrig.linkedGroupId;
    const rightGroupId = groupId ? `${groupId}-r-${this.rightClipId.slice(-4)}` : undefined;
    const records: typeof this.splitRecords = [];

    const tracks = state.tracks.map((track) => {
      if (track.locked) return track;
      let changed = false;
      const nextClips: TimelineClip[] = [];
      for (const c of track.clips) {
        const isPrimary = track.id === this.trackId && c.id === this.clipId;
        const isLinked = Boolean(groupId && c.linkedGroupId === groupId);
        const cEnd = c.startMs + c.durationMs;
        if ((isPrimary || isLinked) && this.splitAtMs > c.startMs + 50 && this.splitAtMs < cEnd - 50) {
          const rightId = isPrimary ? this.rightClipId : `${c.id}-r-${this.rightClipId.slice(-4)}`;
          const leftDur = this.splitAtMs - c.startMs;
          const rightDur = cEnd - this.splitAtMs;
          records.push({ trackId: track.id, original: c, rightId });
          nextClips.push(
            { ...c, durationMs: leftDur },
            {
              ...c,
              id: rightId,
              startMs: this.splitAtMs,
              durationMs: rightDur,
              sourceOffsetMs: (c.sourceOffsetMs ?? 0) + leftDur,
              ...(rightGroupId ? { linkedGroupId: rightGroupId } : {}),
            }
          );
          changed = true;
        } else {
          nextClips.push(c);
        }
      }
      return changed ? { ...track, clips: nextClips } : track;
    });

    if (records.length === 0) return state;
    this.splitRecords = records;
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.splitRecords.length === 0) return state;
    let next = state;
    for (const rec of this.splitRecords) {
      next = updateTrack(next, rec.trackId, (track) => ({
        ...track,
        clips: track.clips
          .filter((c) => c.id !== rec.rightId)
          .map((c) => (c.id === rec.original.id ? rec.original : c)),
      }));
    }
    return next;
  }
}

/**
 * Unlinks all clips sharing `linkedGroupId` so they move/trim/delete independently.
 */
export class UnlinkClipsCommand implements TimelineCommand {
  readonly label: string;
  private readonly linkedGroupId: string;
  private affected: Array<{ trackId: TrackId; clipId: string }> = [];

  constructor(linkedGroupId: string) {
    this.linkedGroupId = linkedGroupId;
    this.label = `Unlink group ${linkedGroupId}`;
  }

  execute(state: TimelineState): TimelineState {
    const found: Array<{ trackId: TrackId; clipId: string }> = [];
    const tracks = state.tracks.map((track) => {
      let changed = false;
      const nextClips = track.clips.map((c) => {
        if (c.linkedGroupId === this.linkedGroupId) {
          found.push({ trackId: track.id, clipId: c.id });
          changed = true;
          const rest = { ...c };
          delete rest.linkedGroupId;
          return rest;
        }
        return c;
      });
      return changed ? { ...track, clips: nextClips } : track;
    });
    if (found.length === 0) return state;
    this.affected = found;
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.affected.length === 0) return state;
    let next = state;
    for (const item of this.affected) {
      next = updateTrack(next, item.trackId, (track) => ({
        ...track,
        clips: track.clips.map((c) =>
          c.id === item.clipId ? { ...c, linkedGroupId: this.linkedGroupId } : c
        ),
      }));
    }
    return next;
  }
}

/**
 * Links a set of clips across tracks with a shared `linkedGroupId`.
 */
export class LinkClipsCommand implements TimelineCommand {
  readonly label: string;
  private readonly targets: Array<{ trackId: TrackId; clipId: string }>;
  private readonly linkedGroupId: string;
  private prevGroups: Array<{ trackId: TrackId; clipId: string; prevGroupId?: string }> = [];

  constructor(targets: Array<{ trackId: TrackId; clipId: string }>, linkedGroupId: string) {
    this.targets = targets;
    this.linkedGroupId = linkedGroupId;
    this.label = `Link ${targets.length} clips`;
  }

  execute(state: TimelineState): TimelineState {
    if (this.targets.length < 2) return state;
    const prev: typeof this.prevGroups = [];
    let next = state;
    for (const target of this.targets) {
      next = updateTrack(next, target.trackId, (track) => {
        let changed = false;
        const nextClips = track.clips.map((c) => {
          if (c.id === target.clipId) {
            prev.push({ trackId: track.id, clipId: c.id, prevGroupId: c.linkedGroupId });
            changed = true;
            return { ...c, linkedGroupId: this.linkedGroupId };
          }
          return c;
        });
        return changed ? { ...track, clips: nextClips } : track;
      });
    }
    if (prev.length === 0) return state;
    this.prevGroups = prev;
    return next;
  }

  undo(state: TimelineState): TimelineState {
    if (this.prevGroups.length === 0) return state;
    let next = state;
    for (const entry of this.prevGroups) {
      next = updateTrack(next, entry.trackId, (track) => ({
        ...track,
        clips: track.clips.map((c) => {
          if (c.id !== entry.clipId) return c;
          if (entry.prevGroupId) return { ...c, linkedGroupId: entry.prevGroupId };
          const copy = { ...c };
          delete copy.linkedGroupId;
          return copy;
        }),
      }));
    }
    return next;
  }
}

/**
 * Slips a clip's `sourceOffsetMs` inside its fixed timeline start/duration
 * (and any linked clips sharing `linkedGroupId`).
 */
export class SlipClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly nextSourceOffsetMs: TimeMs;
  private prevOffsets: Array<{ trackId: TrackId; clipId: string; sourceOffsetMs?: TimeMs }> = [];

  constructor(trackId: TrackId, clipId: string, nextSourceOffsetMs: TimeMs) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.nextSourceOffsetMs = Math.max(0, Math.round(nextSourceOffsetMs));
    this.label = `Slip clip ${clipId} on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    const primaryTrack = state.tracks.find((t) => t.id === this.trackId);
    if (!primaryTrack || primaryTrack.locked) return state;
    const target = primaryTrack.clips.find((c) => c.id === this.clipId);
    if (!target) return state;
    const delta = this.nextSourceOffsetMs - (target.sourceOffsetMs ?? 0);
    if (delta === 0) return state;

    const groupId = target.linkedGroupId;
    const prev: typeof this.prevOffsets = [];
    const tracks = state.tracks.map((track) => {
      if (track.locked) return track;
      let changed = false;
      const nextClips = track.clips.map((c) => {
        const isPrimary = track.id === this.trackId && c.id === this.clipId;
        const isLinked = Boolean(groupId && c.linkedGroupId === groupId);
        if (isPrimary || isLinked) {
          prev.push({ trackId: track.id, clipId: c.id, sourceOffsetMs: c.sourceOffsetMs });
          changed = true;
          return {
            ...c,
            sourceOffsetMs: Math.max(0, Math.round((c.sourceOffsetMs ?? 0) + delta)),
          };
        }
        return c;
      });
      return changed ? { ...track, clips: nextClips } : track;
    });

    if (prev.length === 0) return state;
    this.prevOffsets = prev;
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.prevOffsets.length === 0) return state;
    let next = state;
    for (const entry of this.prevOffsets) {
      next = updateTrack(next, entry.trackId, (track) => ({
        ...track,
        clips: track.clips.map((c) =>
          c.id === entry.clipId ? { ...c, sourceOffsetMs: entry.sourceOffsetMs } : c
        ),
      }));
    }
    return next;
  }
}

/**
 * Duplicates a clip (and its linked partner if linked) immediately after the original clip.
 */
export class DuplicateClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly suffix: string;
  private added: Array<{ trackId: TrackId; clipId: string }> = [];

  constructor(trackId: TrackId, clipId: string, suffix: string) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.suffix = suffix;
    this.label = `Duplicate clip ${clipId} on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    const primaryTrack = state.tracks.find((t) => t.id === this.trackId);
    if (!primaryTrack || primaryTrack.locked) return state;
    const orig = primaryTrack.clips.find((c) => c.id === this.clipId);
    if (!orig) return state;

    const groupId = orig.linkedGroupId;
    const newGroupId = groupId ? `${groupId}-dup-${this.suffix}` : undefined;
    const created: Array<{ trackId: TrackId; clipId: string }> = [];

    const tracks = state.tracks.map((track) => {
      if (track.locked) return track;
      const toClone = track.clips.filter(
        (c) =>
          (track.id === this.trackId && c.id === this.clipId) ||
          Boolean(groupId && c.linkedGroupId === groupId)
      );
      if (toClone.length === 0) return track;
      const clones: TimelineClip[] = toClone.map((c) => {
        const cloneId = `${c.id}-dup-${this.suffix}`;
        created.push({ trackId: track.id, clipId: cloneId });
        return {
          ...c,
          id: cloneId,
          startMs: c.startMs + c.durationMs,
          ...(newGroupId ? { linkedGroupId: newGroupId } : {}),
        };
      });
      return {
        ...track,
        clips: [...track.clips, ...clones].sort((a, b) => a.startMs - b.startMs),
      };
    });

    if (created.length === 0) return state;
    this.added = created;
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (this.added.length === 0) return state;
    let next = state;
    for (const item of this.added) {
      next = updateTrack(next, item.trackId, (track) => ({
        ...track,
        clips: track.clips.filter((c) => c.id !== item.clipId),
      }));
    }
    return next;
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
    videoDenoise: { strength: 0, chromaOnly: false },
    voiceDenoise: { enabled: false, strength: 75 },
  };
}

/**
 * Updates Real-Time Video Denoise settings (strength 0–100, chromaOnly) with Undo/Redo.
 */
export class SetVideoDenoiseCommand implements TimelineCommand {
  readonly label = 'Update Video Denoise';
  private readonly next: VideoDenoiseSettings;
  private prev: VideoDenoiseSettings | null = null;

  constructor(next: VideoDenoiseSettings) {
    this.next = {
      strength: Math.max(0, Math.min(100, Math.round(next.strength))),
      chromaOnly: Boolean(next.chromaOnly),
    };
  }

  execute(state: TimelineState): TimelineState {
    if (!this.prev) {
      this.prev = state.videoDenoise
        ? { ...state.videoDenoise }
        : { strength: 0, chromaOnly: false };
    }
    return {
      ...state,
      videoDenoise: { ...this.next },
    };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prev) return state;
    return {
      ...state,
      videoDenoise: { ...this.prev },
    };
  }
}

/**
 * Updates AI Voice Noise Cancellation ("Clean Voice") toggle & strength with Undo/Redo.
 */
export class SetVoiceDenoiseCommand implements TimelineCommand {
  readonly label = 'Update Clean Voice';
  private readonly next: VoiceDenoiseSettings;
  private prev: VoiceDenoiseSettings | null = null;

  constructor(next: VoiceDenoiseSettings) {
    this.next = {
      enabled: Boolean(next.enabled),
      strength: Math.max(0, Math.min(100, Math.round(next.strength))),
    };
  }

  execute(state: TimelineState): TimelineState {
    if (!this.prev) {
      this.prev = state.voiceDenoise
        ? { ...state.voiceDenoise }
        : { enabled: false, strength: 75 };
    }
    return {
      ...state,
      voiceDenoise: { ...this.next },
    };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prev) return state;
    return {
      ...state,
      voiceDenoise: { ...this.prev },
    };
  }
}

/**
 * Dynamically adds a new unlimited Video (Vn), Audio (An), or Effect Layer (FXn) track.
 * Fully reversible via CommandStack.
 */
export class AddTrackCommand implements TimelineCommand {
  readonly label: string;
  readonly kind: TrackKind;
  createdTrackId: TrackId | null = null;
  private insertedIndex = -1;

  constructor(kind: TrackKind, customLabel?: string) {
    this.kind = kind;
    this.label = customLabel ?? `Add ${kind.toUpperCase()} Track`;
  }

  execute(state: TimelineState): TimelineState {
    const existingIds = new Set(state.tracks.map((t) => t.id));
    let nextId: TrackId;
    let subtitle: string;

    if (this.kind === 'video') {
      let maxN = 1;
      for (const t of state.tracks) {
        const m = /^V(\d+)$/.exec(t.id);
        if (m) maxN = Math.max(maxN, Number(m[1]));
      }
      let n = maxN + 1;
      while (existingIds.has(`V${n}` as TrackId)) n++;
      nextId = `V${n}` as TrackId;
      subtitle = `Video Layer ${n}`;
    } else if (this.kind === 'audio') {
      let maxN = 1;
      for (const t of state.tracks) {
        const m = /^A(\d+)$/.exec(t.id);
        if (m) maxN = Math.max(maxN, Number(m[1]));
      }
      let n = maxN + 1;
      while (existingIds.has(`A${n}` as TrackId)) n++;
      nextId = `A${n}` as TrackId;
      subtitle = `Audio Track ${n}`;
    } else if (this.kind === 'subtitle') {
      let maxN = 0;
      for (const t of state.tracks) {
        const m = /^SUB(\d+)$/.exec(t.id);
        if (m) maxN = Math.max(maxN, Number(m[1]));
      }
      let n = maxN + 1;
      while (existingIds.has(`SUB${n}` as TrackId)) n++;
      nextId = `SUB${n}` as TrackId;
      subtitle = `Subtitle / Captions ${n}`;
    } else {
      let maxN = 0;
      for (const t of state.tracks) {
        const m = /^FX(\d+)$/.exec(t.id);
        if (m) maxN = Math.max(maxN, Number(m[1]));
      }
      let n = maxN + 1;
      while (existingIds.has(`FX${n}` as TrackId)) n++;
      nextId = `FX${n}` as TrackId;
      subtitle = 'Effect Layer';
    }

    const newTrack: TimelineTrack = {
      id: nextId,
      label: nextId,
      subtitle,
      kind: this.kind,
      autoSelect: true,
      clips: [],
    };

    const nextTracks = state.tracks.slice();
    let insertIdx = nextTracks.length;
    if (this.kind === 'subtitle') {
      insertIdx = 0;
    } else if (this.kind === 'fx') {
      const firstNonSubIdx = nextTracks.findIndex((t) => t.kind !== 'subtitle');
      insertIdx = firstNonSubIdx >= 0 ? firstNonSubIdx : nextTracks.length;
    } else if (this.kind === 'video') {
      // Insert directly above the first video track (below any subtitle/FX tracks)
      const firstVideoIdx = nextTracks.findIndex((t) => t.kind === 'video');
      insertIdx = firstVideoIdx >= 0 ? firstVideoIdx : 0;
    } else {
      insertIdx = nextTracks.length;
    }

    nextTracks.splice(insertIdx, 0, newTrack);
    this.createdTrackId = nextId;
    this.insertedIndex = insertIdx;
    return { ...state, tracks: nextTracks };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.createdTrackId || this.insertedIndex < 0) return state;
    return {
      ...state,
      tracks: state.tracks.filter((t) => t.id !== this.createdTrackId),
    };
  }
}

/**
 * Removes an extra track (protects core V1 and A1). By default requires an empty
 * track; pass `force = true` after UI confirmation to delete a non-empty track.
 * Fully reversible via CommandStack.
 */
export class RemoveTrackCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly force: boolean;
  private removed: { track: TimelineTrack; index: number } | null = null;

  constructor(trackId: TrackId, force = false) {
    this.trackId = trackId;
    this.force = force;
    this.label = `Remove Track ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    if (this.trackId === 'V1' || this.trackId === 'A1') return state;
    const idx = state.tracks.findIndex((t) => t.id === this.trackId);
    if (idx < 0) return state;
    const track = state.tracks[idx];
    if (track.locked) return state;
    if (!this.force && track.clips.length > 0) return state;
    this.removed = {
      track: { ...track, clips: track.clips.map((c) => ({ ...c })) },
      index: idx,
    };
    const nextTracks = state.tracks.slice();
    nextTracks.splice(idx, 1);
    return { ...state, tracks: nextTracks };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.removed) return state;
    if (state.tracks.some((t) => t.id === this.removed!.track.id)) return state;
    const nextTracks = state.tracks.slice();
    const insertAt = Math.max(0, Math.min(nextTracks.length, this.removed.index));
    nextTracks.splice(insertAt, 0, this.removed.track);
    return { ...state, tracks: nextTracks };
  }
}

export interface ClipSelectionRef {
  trackId: TrackId;
  clipId: string;
}

/**
 * Moves a multi-selection of clips horizontally by `deltaMs` (and optionally shifts
 * linked clips) as a single atomic CommandStack operation.
 */
export class MoveMultipleClipsCommand implements TimelineCommand {
  readonly label: string;
  private readonly targets: ClipSelectionRef[];
  private readonly deltaMs: number;
  private prevTracks: TimelineTrack[] | null = null;

  constructor(targets: readonly ClipSelectionRef[], deltaMs: number) {
    this.targets = targets.map((t) => ({ ...t }));
    this.deltaMs = Math.round(deltaMs);
    this.label = `Move ${targets.length} clips`;
  }

  execute(state: TimelineState): TimelineState {
    if (this.targets.length === 0 || this.deltaMs === 0) return state;
    if (!this.prevTracks) {
      this.prevTracks = state.tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => ({ ...c })),
      }));
    }

    const idSet = new Set(this.targets.map((t) => `${t.trackId}:${t.clipId}`));
    // Also include linked partners of any selected clip
    const linkedGroups = new Set<string>();
    for (const track of state.tracks) {
      for (const clip of track.clips) {
        if (idSet.has(`${track.id}:${clip.id}`) && clip.linkedGroupId) {
          linkedGroups.add(clip.linkedGroupId);
        }
      }
    }

    // Clamp delta so no selected clip goes below 0ms
    let effectiveDelta = this.deltaMs;
    for (const track of state.tracks) {
      if (track.locked) continue;
      for (const clip of track.clips) {
        const hit =
          idSet.has(`${track.id}:${clip.id}`) ||
          (clip.linkedGroupId !== undefined && linkedGroups.has(clip.linkedGroupId));
        if (hit && clip.startMs + effectiveDelta < 0) {
          effectiveDelta = Math.max(effectiveDelta, -clip.startMs);
        }
      }
    }
    if (effectiveDelta === 0) return state;

    return {
      ...state,
      tracks: state.tracks.map((track) => {
        if (track.locked) return track;
        let changed = false;
        const clips = track.clips.map((clip) => {
          const hit =
            idSet.has(`${track.id}:${clip.id}`) ||
            (clip.linkedGroupId !== undefined && linkedGroups.has(clip.linkedGroupId));
          if (!hit) return clip;
          changed = true;
          return { ...clip, startMs: Math.max(0, clip.startMs + effectiveDelta) };
        });
        return changed ? { ...track, clips } : track;
      }),
    };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevTracks) return state;
    return { ...state, tracks: this.prevTracks };
  }
}

/**
 * Deletes a multi-selection of clips (including linked partners) atomically with Undo/Redo.
 */
export class RemoveMultipleClipsCommand implements TimelineCommand {
  readonly label: string;
  private readonly targets: ClipSelectionRef[];
  private prevTracks: TimelineTrack[] | null = null;

  constructor(targets: readonly ClipSelectionRef[]) {
    this.targets = targets.map((t) => ({ ...t }));
    this.label = `Delete ${targets.length} clips`;
  }

  execute(state: TimelineState): TimelineState {
    if (this.targets.length === 0) return state;
    if (!this.prevTracks) {
      this.prevTracks = state.tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => ({ ...c })),
      }));
    }

    const idSet = new Set(this.targets.map((t) => `${t.trackId}:${t.clipId}`));
    const linkedGroups = new Set<string>();
    for (const track of state.tracks) {
      for (const clip of track.clips) {
        if (idSet.has(`${track.id}:${clip.id}`) && clip.linkedGroupId) {
          linkedGroups.add(clip.linkedGroupId);
        }
      }
    }

    return {
      ...state,
      tracks: state.tracks
        .map((track) => {
          if (track.locked) return track;
          const nextClips = track.clips.filter(
            (c) =>
              !idSet.has(`${track.id}:${c.id}`) &&
              !(c.linkedGroupId && linkedGroups.has(c.linkedGroupId))
          );
          return nextClips.length === track.clips.length ? track : { ...track, clips: nextClips };
        })
        // Clean up empty FX tracks if all their FX clips were removed
        .filter((track) => !(track.kind === 'fx' && track.clips.length === 0)),
    };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevTracks) return state;
    return { ...state, tracks: this.prevTracks };
  }
}

/**
 * Duplicates a multi-selection of clips cleanly right after the selection's rightmost edge.
 */
export class DuplicateMultipleClipsCommand implements TimelineCommand {
  readonly label: string;
  private readonly targets: ClipSelectionRef[];
  private readonly idSuffix: string;
  private prevTracks: TimelineTrack[] | null = null;
  createdRefs: ClipSelectionRef[] = [];

  constructor(targets: readonly ClipSelectionRef[], idSuffix: string) {
    this.targets = targets.map((t) => ({ ...t }));
    this.idSuffix = idSuffix;
    this.label = `Duplicate ${targets.length} clips`;
  }

  execute(state: TimelineState): TimelineState {
    if (this.targets.length === 0) return state;
    if (!this.prevTracks) {
      this.prevTracks = state.tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => ({ ...c })),
      }));
    }

    const idSet = new Set(this.targets.map((t) => `${t.trackId}:${t.clipId}`));
    let minStart = Infinity;
    let maxEnd = 0;
    for (const track of state.tracks) {
      if (track.locked) continue;
      for (const clip of track.clips) {
        if (idSet.has(`${track.id}:${clip.id}`)) {
          minStart = Math.min(minStart, clip.startMs);
          maxEnd = Math.max(maxEnd, clip.startMs + clip.durationMs);
        }
      }
    }
    if (!Number.isFinite(minStart)) return state;
    const shiftMs = Math.max(200, maxEnd - minStart);

    const created: ClipSelectionRef[] = [];
    const tracks = state.tracks.map((track) => {
      if (track.locked) return track;
      const additions: TimelineClip[] = [];
      for (const clip of track.clips) {
        if (!idSet.has(`${track.id}:${clip.id}`)) continue;
        const newId = `${clip.id}-d-${this.idSuffix}`;
        additions.push({
          ...clip,
          id: newId,
          startMs: clip.startMs + shiftMs,
          ...(clip.linkedGroupId ? { linkedGroupId: `${clip.linkedGroupId}-d-${this.idSuffix}` } : {}),
        });
        created.push({ trackId: track.id, clipId: newId });
      }
      return additions.length > 0 ? { ...track, clips: [...track.clips, ...additions] } : track;
    });

    this.createdRefs = created;
    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevTracks) return state;
    return { ...state, tracks: this.prevTracks };
  }
}

export interface TrackSettingsPatch {
  label?: string;
  subtitle?: string;
  colorTag?: string;
  heightPreset?: TrackHeightPreset;
  autoSelect?: boolean;
  muted?: boolean;
  solo?: boolean;
  locked?: boolean;
}

/**
 * Updates DaVinci Resolve–style track settings (rename, color tag, height preset,
 * auto-track selector, mute, solo, lock) with Undo/Redo support.
 */
export class UpdateTrackSettingsCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly patch: TrackSettingsPatch;
  private prevSnapshot: TrackSettingsPatch | null = null;

  constructor(trackId: TrackId, patch: TrackSettingsPatch) {
    this.trackId = trackId;
    this.patch = { ...patch };
    this.label = `Update Track ${trackId} Settings`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (!this.prevSnapshot) {
        this.prevSnapshot = {
          label: track.label,
          subtitle: track.subtitle,
          colorTag: track.colorTag,
          heightPreset: track.heightPreset,
          autoSelect: track.autoSelect,
          muted: track.muted,
          solo: track.solo,
          locked: track.locked,
        };
      }
      return { ...track, ...this.patch };
    });
  }

  undo(state: TimelineState): TimelineState {
    const prev = this.prevSnapshot;
    if (!prev) return state;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      label: prev.label ?? track.label,
      subtitle: prev.subtitle ?? track.subtitle,
      colorTag: prev.colorTag,
      heightPreset: prev.heightPreset,
      autoSelect: prev.autoSelect,
      muted: prev.muted,
      solo: prev.solo,
      locked: prev.locked,
    }));
  }
}

/**
 * Updates clip playback speed (0.25x–4x) and/or reverse state, adjusting clip
 * duration proportionally while preserving Undo/Redo.
 */
export class SetClipSpeedCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly nextSpeed: number;
  private readonly nextReversed: boolean;
  private prevSnapshot: {
    speed?: number;
    reversed?: boolean;
    durationMs: TimeMs;
  } | null = null;

  constructor(trackId: TrackId, clipId: string, speed: number, reversed = false) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.nextSpeed = Math.max(0.25, Math.min(4, Number(speed.toFixed(2))));
    this.nextReversed = reversed;
    this.label = `Retime clip ${clipId} (${this.nextSpeed}x${reversed ? ' Rev' : ''})`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const target = track.clips.find((c) => c.id === this.clipId);
      if (!target) return track;
      const curSpeed = target.speed ?? 1;
      const curRev = Boolean(target.reversed);
      if (curSpeed === this.nextSpeed && curRev === this.nextReversed) return track;

      if (!this.prevSnapshot) {
        this.prevSnapshot = {
          speed: target.speed,
          reversed: target.reversed,
          durationMs: target.durationMs,
        };
      }
      const nextDurationMs = Math.max(
        MIN_CLIP_DURATION_MS,
        Math.round(target.durationMs * (curSpeed / this.nextSpeed))
      );
      return {
        ...track,
        clips: track.clips.map((c) =>
          c.id === this.clipId
            ? {
                ...c,
                speed: this.nextSpeed,
                reversed: this.nextReversed,
                durationMs: nextDurationMs,
              }
            : c
        ),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    const prev = this.prevSnapshot;
    if (!prev) return state;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: track.clips.map((c) =>
        c.id === this.clipId
          ? {
              ...c,
              speed: prev.speed,
              reversed: prev.reversed,
              durationMs: prev.durationMs,
            }
          : c
      ),
    }));
  }
}

/**
 * Inserts a Freeze Frame hold clip at `atMs` on `trackId` (splitting the clip if
 * `atMs` is inside it, and shifting subsequent clips forward by `holdDurationMs`).
 * Fully reversible via CommandStack.
 */
export class FreezeFrameCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly atMs: TimeMs;
  private readonly freezeClipId: string;
  private readonly holdDurationMs: TimeMs;
  private prevClips: TimelineClip[] | null = null;

  constructor(
    trackId: TrackId,
    clipId: string,
    atMs: TimeMs,
    freezeClipId: string,
    holdDurationMs = 2000
  ) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.atMs = Math.max(0, Math.round(atMs));
    this.freezeClipId = freezeClipId;
    this.holdDurationMs = Math.max(MIN_CLIP_DURATION_MS, Math.round(holdDurationMs));
    this.label = `Freeze Frame on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const target = track.clips.find((c) => c.id === this.clipId);
      if (!target) return track;
      if (!this.prevClips) {
        this.prevClips = track.clips.map((c) => ({ ...c }));
      }
      const clipEnd = target.startMs + target.durationMs;
      const holdPoint = Math.max(target.startMs, Math.min(clipEnd, this.atMs));
      const frameSourceMs = (target.sourceOffsetMs ?? 0) + (holdPoint - target.startMs);
      const freezeClip: TimelineClip = {
        id: this.freezeClipId,
        trackId: this.trackId,
        name: `${target.name} (Freeze)`,
        startMs: holdPoint,
        durationMs: this.holdDurationMs,
        sourceOffsetMs: frameSourceMs,
        freezeFrameMs: frameSourceMs,
        thumbnails: target.thumbnails,
      };

      const nextClips: TimelineClip[] = [];
      for (const c of track.clips) {
        if (c.id !== this.clipId) {
          if (c.startMs >= holdPoint) {
            nextClips.push({ ...c, startMs: c.startMs + this.holdDurationMs });
          } else {
            nextClips.push(c);
          }
          continue;
        }
        const leftDur = holdPoint - c.startMs;
        const rightDur = clipEnd - holdPoint;
        if (leftDur >= MIN_CLIP_DURATION_MS && rightDur >= MIN_CLIP_DURATION_MS) {
          nextClips.push(
            { ...c, durationMs: leftDur },
            freezeClip,
            {
              ...c,
              id: `${c.id}-postfreeze`,
              startMs: holdPoint + this.holdDurationMs,
              durationMs: rightDur,
              sourceOffsetMs: frameSourceMs,
            }
          );
        } else {
          // Insert freeze frame right after clip end
          const insertAt = clipEnd;
          nextClips.push(c, { ...freezeClip, startMs: insertAt });
        }
      }
      return {
        ...track,
        clips: nextClips.sort((a, b) => a.startMs - b.startMs),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevClips) return state;
    const restore = this.prevClips;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: restore,
    }));
  }
}

/**
 * Ripple-deletes a clip (and linked partner if any), closing the resulting gap
 * on the affected track(s) by shifting all subsequent clips left by `clip.durationMs`.
 * Fully reversible via CommandStack.
 */
export class RippleDeleteClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private prevTracks: TimelineTrack[] | null = null;

  constructor(trackId: TrackId, clipId: string) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.label = `Ripple Delete ${clipId}`;
  }

  execute(state: TimelineState): TimelineState {
    const primaryTrack = state.tracks.find((t) => t.id === this.trackId);
    if (!primaryTrack || primaryTrack.locked) return state;
    const target = primaryTrack.clips.find((c) => c.id === this.clipId);
    if (!target) return state;

    if (!this.prevTracks) {
      this.prevTracks = state.tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => ({ ...c })),
      }));
    }

    const groupId = target.linkedGroupId;
    const tracks = state.tracks.map((track) => {
      if (track.locked) return track;
      const toRemove = track.clips.filter(
        (c) =>
          (track.id === this.trackId && c.id === this.clipId) ||
          Boolean(groupId && c.linkedGroupId === groupId)
      );
      if (toRemove.length === 0) return track;

      const removedEnd = Math.max(...toRemove.map((c) => c.startMs + c.durationMs));
      const removedSpan = Math.max(...toRemove.map((c) => c.durationMs));
      const removeIds = new Set(toRemove.map((c) => c.id));

      const nextClips = track.clips
        .filter((c) => !removeIds.has(c.id))
        .map((c) =>
          c.startMs >= removedEnd - 1
            ? { ...c, startMs: Math.max(0, c.startMs - removedSpan) }
            : c
        )
        .sort((a, b) => a.startMs - b.startMs);

      return { ...track, clips: nextClips };
    });

    return { ...state, tracks };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevTracks) return state;
    return { ...state, tracks: this.prevTracks };
  }
}

/**
 * Applies a Video or Audio Transition non-destructively to the `in` or `out`
 * edge of a clip, with full Undo/Redo support.
 */
export class ApplyClipTransitionCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly edge: 'in' | 'out';
  private readonly transition: ClipTransition | undefined;
  private prevTransition: ClipTransition | undefined;
  private captured = false;

  constructor(
    trackId: TrackId,
    clipId: string,
    edge: 'in' | 'out',
    transition: ClipTransition | undefined
  ) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.edge = edge;
    this.transition = transition ? { ...transition } : undefined;
    this.label = transition
      ? `Apply ${transition.label} (${edge}) on ${clipId}`
      : `Clear ${edge} transition on ${clipId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const target = track.clips.find((c) => c.id === this.clipId);
      if (!target) return track;
      if (!this.captured) {
        this.prevTransition = this.edge === 'in' ? target.transitionIn : target.transitionOut;
        this.captured = true;
      }
      return {
        ...track,
        clips: track.clips.map((c) =>
          c.id === this.clipId
            ? this.edge === 'in'
              ? { ...c, transitionIn: this.transition }
              : { ...c, transitionOut: this.transition }
            : c
        ),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    if (!this.captured) return state;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: track.clips.map((c) =>
        c.id === this.clipId
          ? this.edge === 'in'
            ? { ...c, transitionIn: this.prevTransition }
            : { ...c, transitionOut: this.prevTransition }
          : c
      ),
    }));
  }
}

export const DEFAULT_TITLE_OVERLAY_STATE: TitleOverlayState = {
  enabled: false,
  preset: 'lowerThird',
  text: 'Gleedwave Cut v2',
  subtitle: '',
  x: 0.5,
  y: 0.5,
  scale: 1,
};

/**
 * Commits on-screen title overlay drag, corner resize, preset, or text edits
 * cleanly through CommandStack so Undo/Redo works reliably.
 */
export class UpdateTitleOverlayCommand implements TimelineCommand {
  readonly label: string;
  private readonly patch: Partial<TitleOverlayState>;
  private prev: TitleOverlayState | null = null;

  constructor(patch: Partial<TitleOverlayState>, label = 'Update Title Overlay') {
    this.patch = { ...patch };
    this.label = label;
  }

  execute(state: TimelineState): TimelineState {
    const current = state.titleOverlay ?? DEFAULT_TITLE_OVERLAY_STATE;
    if (!this.prev) {
      this.prev = { ...current };
    }
    const next: TitleOverlayState = {
      ...current,
      ...this.patch,
      x: Math.max(0.05, Math.min(0.95, this.patch.x ?? current.x)),
      y: Math.max(0.05, Math.min(0.95, this.patch.y ?? current.y)),
      scale: Math.max(0.4, Math.min(3, Number((this.patch.scale ?? current.scale).toFixed(2)))),
    };
    return { ...state, titleOverlay: next };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prev) return state;
    return { ...state, titleOverlay: { ...this.prev } };
  }
}

/**
 * Sets audio rubber-band fade-in, fade-out, and/or clip-level gain (dB) on an
 * audio clip with full Undo/Redo support.
 */
export class SetClipAudioFadeCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly patch: { fadeInMs?: TimeMs; fadeOutMs?: TimeMs; gainDb?: number };
  private prev: { fadeInMs?: TimeMs; fadeOutMs?: TimeMs; gainDb?: number } | null = null;

  constructor(
    trackId: TrackId,
    clipId: string,
    patch: { fadeInMs?: TimeMs; fadeOutMs?: TimeMs; gainDb?: number }
  ) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.patch = { ...patch };
    this.label = `Update Audio Fade/Gain on ${clipId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const target = track.clips.find((c) => c.id === this.clipId);
      if (!target) return track;
      if (!this.prev) {
        this.prev = {
          fadeInMs: target.fadeInMs,
          fadeOutMs: target.fadeOutMs,
          gainDb: target.gainDb,
        };
      }
      const maxFade = Math.max(0, Math.round(target.durationMs * 0.5));
      const nextFadeIn =
        this.patch.fadeInMs !== undefined
          ? Math.max(0, Math.min(maxFade, Math.round(this.patch.fadeInMs)))
          : target.fadeInMs;
      const nextFadeOut =
        this.patch.fadeOutMs !== undefined
          ? Math.max(0, Math.min(maxFade, Math.round(this.patch.fadeOutMs)))
          : target.fadeOutMs;
      const nextGain =
        this.patch.gainDb !== undefined
          ? Math.max(-24, Math.min(12, Number(this.patch.gainDb.toFixed(1))))
          : target.gainDb;
      return {
        ...track,
        clips: track.clips.map((c) =>
          c.id === this.clipId
            ? { ...c, fadeInMs: nextFadeIn, fadeOutMs: nextFadeOut, gainDb: nextGain }
            : c
        ),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    const prev = this.prev;
    if (!prev) return state;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: track.clips.map((c) =>
        c.id === this.clipId
          ? { ...c, fadeInMs: prev.fadeInMs, fadeOutMs: prev.fadeOutMs, gainDb: prev.gainDb }
          : c
      ),
    }));
  }
}

export interface CopiedClipAttributes {
  speed?: number;
  reversed?: boolean;
  fadeInMs?: TimeMs;
  fadeOutMs?: TimeMs;
  gainDb?: number;
  colorGrade?: ClipColorGradePatch;
  transform?: Partial<Transform>;
}

/**
 * Pastes copied clip attributes (color grade, transform, speed, audio fades/gain)
 * onto one or more selected clips atomically via CommandStack.
 */
export class PasteClipAttributesCommand implements TimelineCommand {
  readonly label: string;
  private readonly targets: ClipSelectionRef[];
  private readonly attrs: CopiedClipAttributes;
  private prevTracks: TimelineTrack[] | null = null;

  constructor(targets: readonly ClipSelectionRef[], attrs: CopiedClipAttributes) {
    this.targets = targets.map((t) => ({ ...t }));
    this.attrs = { ...attrs };
    this.label = `Paste Attributes (${targets.length} clip${targets.length === 1 ? '' : 's'})`;
  }

  execute(state: TimelineState): TimelineState {
    if (this.targets.length === 0) return state;
    if (!this.prevTracks) {
      this.prevTracks = state.tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => ({ ...c })),
      }));
    }
    const idSet = new Set(this.targets.map((t) => `${t.trackId}:${t.clipId}`));
    return {
      ...state,
      tracks: state.tracks.map((track) => {
        if (track.locked) return track;
        let changed = false;
        const clips = track.clips.map((c) => {
          if (!idSet.has(`${track.id}:${c.id}`)) return c;
          changed = true;
          return {
            ...c,
            ...(this.attrs.speed !== undefined ? { speed: this.attrs.speed } : {}),
            ...(this.attrs.reversed !== undefined ? { reversed: this.attrs.reversed } : {}),
            ...(this.attrs.fadeInMs !== undefined ? { fadeInMs: this.attrs.fadeInMs } : {}),
            ...(this.attrs.fadeOutMs !== undefined ? { fadeOutMs: this.attrs.fadeOutMs } : {}),
            ...(this.attrs.gainDb !== undefined ? { gainDb: this.attrs.gainDb } : {}),
            ...(this.attrs.colorGrade ? { colorGrade: { ...this.attrs.colorGrade } } : {}),
            ...(this.attrs.transform ? { transform: { ...this.attrs.transform } } : {}),
          };
        });
        return changed ? { ...track, clips } : track;
      }),
    };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevTracks) return state;
    return { ...state, tracks: this.prevTracks };
  }
}

/**
 * Nests 2+ selected clips into a single Compound / Nested clip on the primary
 * selected track. Fully reversible via CommandStack.
 */
export class NestClipsCommand implements TimelineCommand {
  readonly label: string;
  private readonly targets: ClipSelectionRef[];
  private readonly compoundId: string;
  private readonly compoundName: string;
  private prevTracks: TimelineTrack[] | null = null;
  createdRef: ClipSelectionRef | null = null;

  constructor(
    targets: readonly ClipSelectionRef[],
    compoundId: string,
    compoundName = 'Nested Sequence 1'
  ) {
    this.targets = targets.map((t) => ({ ...t }));
    this.compoundId = compoundId;
    this.compoundName = compoundName;
    this.label = `Nest ${targets.length} clips`;
  }

  execute(state: TimelineState): TimelineState {
    if (this.targets.length < 2) return state;
    if (!this.prevTracks) {
      this.prevTracks = state.tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => ({ ...c })),
      }));
    }
    const idSet = new Set(this.targets.map((t) => `${t.trackId}:${t.clipId}`));
    const collected: TimelineClip[] = [];
    let targetTrackId: TrackId | null = null;
    for (const track of state.tracks) {
      if (track.locked) continue;
      for (const clip of track.clips) {
        if (idSet.has(`${track.id}:${clip.id}`)) {
          collected.push({ ...clip });
          if (!targetTrackId || track.kind === 'video') {
            targetTrackId = track.id;
          }
        }
      }
    }
    if (collected.length < 2 || !targetTrackId) return state;

    const minStart = Math.min(...collected.map((c) => c.startMs));
    const maxEnd = Math.max(...collected.map((c) => c.startMs + c.durationMs));
    const firstThumb = collected.find((c) => c.thumbnails?.length)?.thumbnails;

    const compoundClip: TimelineClip = {
      id: this.compoundId,
      trackId: targetTrackId,
      name: `${this.compoundName} (${collected.length} clips)`,
      startMs: minStart,
      durationMs: Math.max(MIN_CLIP_DURATION_MS, maxEnd - minStart),
      nestedClips: collected,
      thumbnails: firstThumb,
    };
    this.createdRef = { trackId: targetTrackId, clipId: this.compoundId };

    return {
      ...state,
      tracks: state.tracks.map((track) => {
        if (track.locked) return track;
        const remaining = track.clips.filter((c) => !idSet.has(`${track.id}:${c.id}`));
        if (track.id === targetTrackId) {
          return {
            ...track,
            clips: [...remaining, compoundClip].sort((a, b) => a.startMs - b.startMs),
          };
        }
        return remaining.length === track.clips.length ? track : { ...track, clips: remaining };
      }),
    };
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevTracks) return state;
    return { ...state, tracks: this.prevTracks };
  }
}

/**
 * Rolls the shared cut point between two adjacent clips on the same track
 * without leaving accidental black gaps. Reversible via CommandStack.
 */
export class RollTrimCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly leftClipId: string;
  private readonly rightClipId: string;
  private readonly nextCutMs: TimeMs;
  private prevClips: TimelineClip[] | null = null;

  constructor(
    trackId: TrackId,
    leftClipId: string,
    rightClipId: string,
    nextCutMs: TimeMs
  ) {
    this.trackId = trackId;
    this.leftClipId = leftClipId;
    this.rightClipId = rightClipId;
    this.nextCutMs = Math.max(0, Math.round(nextCutMs));
    this.label = `Roll Edit on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const left = track.clips.find((c) => c.id === this.leftClipId);
      const right = track.clips.find((c) => c.id === this.rightClipId);
      if (!left || !right) return track;
      const minCut = left.startMs + MIN_CLIP_DURATION_MS;
      const maxCut = right.startMs + right.durationMs - MIN_CLIP_DURATION_MS;
      if (minCut >= maxCut) return track;
      const clampedCut = Math.max(minCut, Math.min(maxCut, this.nextCutMs));
      if (!this.prevClips) {
        this.prevClips = track.clips.map((c) => ({ ...c }));
      }
      const rightEnd = right.startMs + right.durationMs;
      const deltaRightStart = clampedCut - right.startMs;
      return {
        ...track,
        clips: track.clips.map((c) => {
          if (c.id === this.leftClipId) {
            return { ...c, durationMs: clampedCut - c.startMs };
          }
          if (c.id === this.rightClipId) {
            return {
              ...c,
              startMs: clampedCut,
              durationMs: rightEnd - clampedCut,
              sourceOffsetMs: Math.max(0, (c.sourceOffsetMs ?? 0) + deltaRightStart),
            };
          }
          return c;
        }),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    if (!this.prevClips) return state;
    const restore = this.prevClips;
    return updateTrack(state, this.trackId, (track) => ({ ...track, clips: restore }));
  }
}
