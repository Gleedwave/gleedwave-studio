import type { TimeMs, TimelineClip, TimelineState, TimelineTrack, TrackId } from './schema.ts';

export interface TimelineCommand {
  readonly label: string;
  execute(state: TimelineState): TimelineState;
  undo(state: TimelineState): TimelineState;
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
 * Moves a clip on `trackId` to `nextStartMs`. Undo restores the previous `startMs`.
 */
export class MoveClipCommand implements TimelineCommand {
  readonly label: string;
  private readonly trackId: TrackId;
  private readonly clipId: string;
  private readonly nextStartMs: TimeMs;
  private prevStartMs: TimeMs | null = null;

  constructor(trackId: TrackId, clipId: string, nextStartMs: TimeMs) {
    this.trackId = trackId;
    this.clipId = clipId;
    this.nextStartMs = Math.max(0, Math.round(nextStartMs));
    this.label = `Move clip ${clipId} on ${trackId}`;
  }

  execute(state: TimelineState): TimelineState {
    return updateTrack(state, this.trackId, (track) => {
      if (track.locked) return track;
      const target = track.clips.find((c) => c.id === this.clipId);
      if (!target) return track;
      if (this.prevStartMs === null) {
        this.prevStartMs = target.startMs;
      }
      if (target.startMs === this.nextStartMs) return track;
      return {
        ...track,
        clips: track.clips
          .map((c) => (c.id === this.clipId ? { ...c, startMs: this.nextStartMs } : c))
          .sort((a, b) => a.startMs - b.startMs),
      };
    });
  }

  undo(state: TimelineState): TimelineState {
    if (this.prevStartMs === null) return state;
    const restoreMs = this.prevStartMs;
    return updateTrack(state, this.trackId, (track) => ({
      ...track,
      clips: track.clips
        .map((c) => (c.id === this.clipId ? { ...c, startMs: restoreMs } : c))
        .sort((a, b) => a.startMs - b.startMs),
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
