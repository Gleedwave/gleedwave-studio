import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AddClipCommand,
  CommandStack,
  MoveClipCommand,
  RemoveClipCommand,
  SplitClipCommand,
  createDefaultTimelineState,
} from '../../src/cut-v2/core/commands.ts';
import type { TimelineState, TrackId } from '../../src/cut-v2/core/schema.ts';

function getTrackClips(state: TimelineState, trackId: TrackId) {
  const track = state.tracks.find((t) => t.id === trackId);
  assert.ok(track, `Track ${trackId} must exist`);
  return track.clips;
}

describe('cut-v2 CommandStack & RemoveClipCommand', () => {
  it('initializes unique V2, V1, A1, A2 tracks with expected labels', () => {
    const state = createDefaultTimelineState(10_000);
    assert.deepEqual(
      state.tracks.map((t) => [t.id, t.subtitle]),
      [
        ['V2', 'Overlay / Mask'],
        ['V1', 'Main Video'],
        ['A1', 'Audio Stereo'],
        ['A2', 'Dialogue / SFX'],
      ]
    );
  });

  it('deletes a clip on V2 via RemoveClipCommand, restores it on Undo, and re-deletes on Redo', () => {
    const stack = new CommandStack();
    let state = createDefaultTimelineState(10_000);

    // Add a second clip on V2 so we verify exact index restoration too
    state = stack.execute(
      state,
      new AddClipCommand('V2', {
        id: 'v2-city-roam',
        trackId: 'V2',
        name: 'City Roam Street Scene.mp4',
        startMs: 6200,
        durationMs: 3000,
      })
    );

    assert.deepEqual(
      getTrackClips(state, 'V2').map((c) => c.id),
      ['v2-overlay-1', 'v2-city-roam']
    );

    // Delete City Roam Street Scene.mp4 on V2 (must not touch V1, A1, A2)
    state = stack.execute(state, new RemoveClipCommand('V2', 'v2-city-roam'));
    assert.deepEqual(
      getTrackClips(state, 'V2').map((c) => c.id),
      ['v2-overlay-1']
    );
    assert.equal(getTrackClips(state, 'V1').length, 1);
    assert.equal(getTrackClips(state, 'A1').length, 1);
    assert.equal(getTrackClips(state, 'A2').length, 1);
    assert.equal(stack.canUndo(), true);
    assert.equal(stack.canRedo(), false);

    // Undo restores the V2 clip at its exact index
    state = stack.undo(state);
    assert.deepEqual(
      getTrackClips(state, 'V2').map((c) => c.id),
      ['v2-overlay-1', 'v2-city-roam']
    );
    assert.equal(stack.canRedo(), true);

    // Redo re-deletes the V2 clip cleanly
    state = stack.redo(state);
    assert.deepEqual(
      getTrackClips(state, 'V2').map((c) => c.id),
      ['v2-overlay-1']
    );
    assert.equal(stack.canRedo(), false);
  });

  it('supports MoveClipCommand, SplitClipCommand, locked-track guards, and clears redo on new edit', () => {
    const stack = new CommandStack();
    let state = createDefaultTimelineState(10_000);

    // Move A2 clip
    state = stack.execute(state, new MoveClipCommand('A2', 'a2-sfx-1', 2000));
    assert.equal(getTrackClips(state, 'A2')[0].startMs, 2000);

    // Split V1 clip at 4000ms
    state = stack.execute(state, new SplitClipCommand('V1', 'v1-main-1', 4000, 'v1-main-right'));
    assert.deepEqual(
      getTrackClips(state, 'V1').map((c) => [c.id, c.startMs, c.durationMs]),
      [
        ['v1-main-1', 0, 4000],
        ['v1-main-right', 4000, 6000],
      ]
    );

    // Undo split -> single 10s clip again
    state = stack.undo(state);
    assert.deepEqual(
      getTrackClips(state, 'V1').map((c) => [c.id, c.startMs, c.durationMs]),
      [['v1-main-1', 0, 10_000]]
    );
    assert.equal(stack.canRedo(), true);

    // Executing a new command clears redo stack
    state = stack.execute(state, new RemoveClipCommand('A2', 'a2-sfx-1'));
    assert.equal(getTrackClips(state, 'A2').length, 0);
    assert.equal(stack.canRedo(), false);

    // Locked track ignores RemoveClipCommand and does not push to undo stack
    const depthBeforeLock = stack.undoDepth();
    const lockedState: TimelineState = {
      tracks: state.tracks.map((t) => (t.id === 'V2' ? { ...t, locked: true } : t)),
    };
    const afterLockedAttempt = stack.execute(
      lockedState,
      new RemoveClipCommand('V2', 'v2-overlay-1')
    );
    assert.equal(afterLockedAttempt, lockedState);
    assert.equal(getTrackClips(afterLockedAttempt, 'V2').length, 1);
    assert.equal(stack.undoDepth(), depthBeforeLock);
  });
});
