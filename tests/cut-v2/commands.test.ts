import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AddClipCommand,
  AddEffectLayerCommand,
  CommandStack,
  DuplicateClipCommand,
  LinkClipsCommand,
  MoveClipCommand,
  RemoveClipCommand,
  RemoveEffectLayerCommand,
  ReorderTrackCommand,
  SlipClipCommand,
  SplitClipCommand,
  TrimClipCommand,
  UnlinkClipsCommand,
  UpdateEffectLayerCommand,
  createDefaultTimelineState,
  snapTimeMs,
} from '../../src/cut-v2/core/commands.ts';
import {
  createDefaultEffectConfig,
  evaluateActiveEffectLayers,
} from '../../src/cut-v2/core/effectLayers.ts';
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

  it('moves clips vertically between compatible tracks (V2 <-> V1, A1 <-> A2), blocks incompatible moves, and restores via Undo', () => {
    const stack = new CommandStack();
    let state = createDefaultTimelineState(10_000);

    // Move V2 overlay clip vertically to V1 at 2600ms
    state = stack.execute(state, new MoveClipCommand('V2', 'v2-overlay-1', 2600, 'V1'));
    assert.equal(getTrackClips(state, 'V2').length, 0);
    const movedOnV1 = getTrackClips(state, 'V1').find((c) => c.id === 'v2-overlay-1');
    assert.ok(movedOnV1);
    assert.equal(movedOnV1.trackId, 'V1');
    assert.equal(movedOnV1.startMs, 2600);

    // Incompatible move (V1 video -> A1 audio) is rejected without pushing to undo stack
    const depthBeforeInvalid = stack.undoDepth();
    const rejected = stack.execute(state, new MoveClipCommand('V1', 'v2-overlay-1', 3000, 'A1'));
    assert.equal(rejected, state);
    assert.equal(stack.undoDepth(), depthBeforeInvalid);

    // Undo restores clip to V2 at original 1200ms
    state = stack.undo(state);
    assert.equal(getTrackClips(state, 'V2').length, 1);
    assert.equal(getTrackClips(state, 'V2')[0].startMs, 1200);
    assert.equal(getTrackClips(state, 'V1').length, 1);

    // Audio move A2 -> A1 and Undo
    state = stack.execute(state, new MoveClipCommand('A2', 'a2-sfx-1', 1500, 'A1'));
    assert.equal(getTrackClips(state, 'A2').length, 0);
    assert.equal(getTrackClips(state, 'A1').length, 2);
    state = stack.undo(state);
    assert.equal(getTrackClips(state, 'A2').length, 1);
    assert.equal(getTrackClips(state, 'A2')[0].startMs, 800);
  });

  it('trims clip edges via TrimClipCommand and reorders compatible tracks via ReorderTrackCommand', () => {
    const stack = new CommandStack();
    let state = createDefaultTimelineState(10_000);

    // Trim V2 clip left and right edges
    state = stack.execute(state, new TrimClipCommand('V2', 'v2-overlay-1', 1800, 3200, 600));
    assert.equal(getTrackClips(state, 'V2')[0].startMs, 1800);
    assert.equal(getTrackClips(state, 'V2')[0].durationMs, 3200);
    assert.equal(getTrackClips(state, 'V2')[0].sourceOffsetMs, 600);

    // Undo trim restores exact bounds
    state = stack.undo(state);
    assert.equal(getTrackClips(state, 'V2')[0].startMs, 1200);
    assert.equal(getTrackClips(state, 'V2')[0].durationMs, 4800);

    // Reorder V2 down (swaps V2 and V1)
    state = stack.execute(state, new ReorderTrackCommand('V2', 'down'));
    assert.deepEqual(
      state.tracks.map((t) => t.id),
      ['V1', 'V2', 'A1', 'A2']
    );

    // Cannot reorder V2 across video/audio boundary
    const blocked = stack.execute(state, new ReorderTrackCommand('V2', 'down'));
    assert.equal(blocked, state);

    // Undo reorder restores V2 above V1
    state = stack.undo(state);
    assert.deepEqual(
      state.tracks.map((t) => t.id),
      ['V2', 'V1', 'A1', 'A2']
    );

    // Snap helper snaps within threshold and leaves distant values untouched
    assert.deepEqual(snapTimeMs(1290, [0, 1200, 4000], 180), {
      snappedMs: 1200,
      snappedTo: 1200,
    });
    assert.deepEqual(snapTimeMs(2500, [0, 1200, 4000], 180), {
      snappedMs: 2500,
      snappedTo: null,
    });
  });

  it('adds, updates, evaluates, and deletes non-destructive Effect Layers without affecting V1 or V2', () => {
    const stack = new CommandStack();
    let state = createDefaultTimelineState(10_000);
    const initialV1 = getTrackClips(state, 'V1').map((c) => ({ ...c }));
    const initialV2 = getTrackClips(state, 'V2').map((c) => ({ ...c }));

    // Add FX Layer above video tracks
    const fxClip = {
      id: 'fx-1',
      trackId: 'FX1' as const,
      name: 'Color Grade & Vignette (FX)',
      startMs: 1000,
      durationMs: 4000,
      effect: createDefaultEffectConfig('colorGrade'),
    };
    state = stack.execute(state, new AddEffectLayerCommand(fxClip));
    assert.equal(state.tracks[0].id, 'FX1');
    assert.equal(state.tracks[0].kind, 'fx');
    assert.equal(getTrackClips(state, 'FX1').length, 1);

    // Active inside [1000, 5000], inactive outside
    const inside = evaluateActiveEffectLayers(state, 2500);
    assert.equal(inside.hasActiveFx, true);
    assert.ok(inside.vignette > 0);
    assert.ok(inside.exposureDelta > 0);
    const outside = evaluateActiveEffectLayers(state, 7500);
    assert.equal(outside.hasActiveFx, false);
    assert.equal(outside.vignette, 0);

    // Update FX Layer non-destructively (add blur + LUT)
    state = stack.execute(
      state,
      new UpdateEffectLayerCommand('FX1', 'fx-1', { blurPx: 4, lutPresetId: 'tealOrange' })
    );
    const updated = evaluateActiveEffectLayers(state, 2500);
    assert.equal(updated.blurPx, 4);
    assert.equal(updated.lutPresetId, 'tealOrange');

    // Delete FX Layer -> FX1 track removed, V1 and V2 completely untouched
    state = stack.execute(state, new RemoveEffectLayerCommand('FX1', 'fx-1'));
    assert.equal(
      state.tracks.some((t) => t.id === 'FX1'),
      false
    );
    assert.deepEqual(getTrackClips(state, 'V1'), initialV1);
    assert.deepEqual(getTrackClips(state, 'V2'), initialV2);
    assert.equal(evaluateActiveEffectLayers(state, 2500).hasActiveFx, false);

    // Undo Delete restores FX1 track and fx-1 clip cleanly
    state = stack.undo(state);
    assert.equal(state.tracks[0].id, 'FX1');
    assert.equal(getTrackClips(state, 'FX1').length, 1);
    assert.equal(evaluateActiveEffectLayers(state, 2500).hasActiveFx, true);
  });

  it('links V1 & A1 clips for synchronized Move, Trim, Split, Slip, Duplicate, Delete, and separates cleanly on Unlink', () => {
    const stack = new CommandStack();
    let state = createDefaultTimelineState(10_000);

    // Link V1 and A1
    state = stack.execute(
      state,
      new LinkClipsCommand(
        [
          { trackId: 'V1', clipId: 'v1-main-1' },
          { trackId: 'A1', clipId: 'a1-stereo-1' },
        ],
        'grp-av-1'
      )
    );
    assert.equal(getTrackClips(state, 'V1')[0].linkedGroupId, 'grp-av-1');
    assert.equal(getTrackClips(state, 'A1')[0].linkedGroupId, 'grp-av-1');

    // Moving V1 shifts A1 together
    state = stack.execute(state, new MoveClipCommand('V1', 'v1-main-1', 1500));
    assert.equal(getTrackClips(state, 'V1')[0].startMs, 1500);
    assert.equal(getTrackClips(state, 'A1')[0].startMs, 1500);

    // Slipping V1 shifts sourceOffsetMs on both V1 and A1
    state = stack.execute(state, new SlipClipCommand('V1', 'v1-main-1', 400));
    assert.equal(getTrackClips(state, 'V1')[0].sourceOffsetMs, 400);
    assert.equal(getTrackClips(state, 'A1')[0].sourceOffsetMs, 400);

    // Trimming V1 trims A1 together
    state = stack.execute(state, new TrimClipCommand('V1', 'v1-main-1', 1500, 6000));
    assert.equal(getTrackClips(state, 'V1')[0].durationMs, 6000);
    assert.equal(getTrackClips(state, 'A1')[0].durationMs, 6000);

    // Duplicating V1 duplicates both V1 and A1 with a fresh linkedGroupId
    state = stack.execute(state, new DuplicateClipCommand('V1', 'v1-main-1', '1'));
    assert.equal(getTrackClips(state, 'V1').length, 2);
    assert.equal(getTrackClips(state, 'A1').length, 2);
    state = stack.undo(state);
    assert.equal(getTrackClips(state, 'V1').length, 1);
    assert.equal(getTrackClips(state, 'A1').length, 1);

    // Unlink -> moving V1 leaves A1 untouched
    state = stack.execute(state, new UnlinkClipsCommand('grp-av-1'));
    assert.equal(getTrackClips(state, 'V1')[0].linkedGroupId, undefined);
    assert.equal(getTrackClips(state, 'A1')[0].linkedGroupId, undefined);

    state = stack.execute(state, new MoveClipCommand('V1', 'v1-main-1', 2500));
    assert.equal(getTrackClips(state, 'V1')[0].startMs, 2500);
    assert.equal(getTrackClips(state, 'A1')[0].startMs, 1500);

    // Undo move + Undo unlink -> linked again
    state = stack.undo(state);
    state = stack.undo(state);
    assert.equal(getTrackClips(state, 'V1')[0].linkedGroupId, 'grp-av-1');
    assert.equal(getTrackClips(state, 'A1')[0].linkedGroupId, 'grp-av-1');
  });
});
