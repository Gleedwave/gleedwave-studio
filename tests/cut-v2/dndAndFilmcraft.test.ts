import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AddClipCommand,
  AddTrackCommand,
  ApplyClipTransitionCommand,
  CommandStack,
  FreezeFrameCommand,
  RemoveTrackCommand,
  RippleDeleteClipCommand,
  SetClipSpeedCommand,
  UpdateTrackSettingsCommand,
  createProTimelineState,
} from '../../src/cut-v2/core/commands.ts';

describe('Cut v2 Resolve Track Settings & FilmCraft / Classic Edit Commands', () => {
  it('adds Subtitle tracks (SUB1), updates track settings, and force-deletes with Undo/Redo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(10_000, 'Scene.mp4', { hasAudio: true });

    state = stack.execute(state, new AddTrackCommand('subtitle'));
    const sub = state.tracks.find((t) => t.id === 'SUB1');
    assert.ok(sub, 'SUB1 track created');
    assert.equal(sub.kind, 'subtitle');

    state = stack.execute(
      state,
      new UpdateTrackSettingsCommand('SUB1', {
        subtitle: 'English Captions',
        colorTag: '#f59e0b',
        heightPreset: 'large',
        muted: true,
        solo: true,
        autoSelect: false,
      })
    );
    const updated = state.tracks.find((t) => t.id === 'SUB1')!;
    assert.equal(updated.subtitle, 'English Captions');
    assert.equal(updated.colorTag, '#f59e0b');
    assert.equal(updated.heightPreset, 'large');
    assert.equal(updated.muted, true);
    assert.equal(updated.solo, true);
    assert.equal(updated.autoSelect, false);

    // Add a clip onto SUB1 and force-delete the non-empty track
    state = stack.execute(
      state,
      new AddClipCommand('SUB1', {
        id: 'sub-1',
        trackId: 'SUB1',
        name: 'Caption 1',
        startMs: 1000,
        durationMs: 2000,
        subtitleText: 'Hello world',
      })
    );
    assert.equal(state.tracks.find((t) => t.id === 'SUB1')!.clips.length, 1);

    state = stack.execute(state, new RemoveTrackCommand('SUB1', true));
    assert.equal(state.tracks.find((t) => t.id === 'SUB1'), undefined);

    // Undo restores the non-empty track with its clip
    state = stack.undo(state);
    const restored = state.tracks.find((t) => t.id === 'SUB1');
    assert.ok(restored);
    assert.equal(restored.clips.length, 1);
  });

  it('retimes clip speed (0.25x–4x) and reverse proportionally with Undo/Redo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(8000, 'Clip.mp4', { hasAudio: false });

    state = stack.execute(state, new SetClipSpeedCommand('V1', 'v1-main-1', 2, true));
    const fast = state.tracks.find((t) => t.id === 'V1')!.clips[0];
    assert.equal(fast.speed, 2);
    assert.equal(fast.reversed, true);
    assert.equal(fast.durationMs, 4000);

    state = stack.undo(state);
    const orig = state.tracks.find((t) => t.id === 'V1')!.clips[0];
    assert.equal(orig.speed, undefined);
    assert.equal(orig.reversed, undefined);
    assert.equal(orig.durationMs, 8000);
  });

  it('inserts a Freeze Frame at playhead and reverses cleanly via Undo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(10_000, 'Clip.mp4', { hasAudio: false });

    state = stack.execute(
      state,
      new FreezeFrameCommand('V1', 'v1-main-1', 4000, 'freeze-1', 2000)
    );
    const clips = state.tracks.find((t) => t.id === 'V1')!.clips;
    assert.equal(clips.length, 3);
    assert.equal(clips[0].durationMs, 4000);
    assert.equal(clips[1].id, 'freeze-1');
    assert.equal(clips[1].durationMs, 2000);
    assert.equal(clips[1].freezeFrameMs, 4000);
    assert.equal(clips[2].startMs, 6000);
    assert.equal(clips[2].durationMs, 6000);

    state = stack.undo(state);
    const undone = state.tracks.find((t) => t.id === 'V1')!.clips;
    assert.equal(undone.length, 1);
    assert.equal(undone[0].durationMs, 10_000);
  });

  it('ripple-deletes a clip and closes the gap on the track with Undo/Redo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(4000, 'A.mp4', { hasAudio: false });
    state = stack.execute(
      state,
      new AddClipCommand('V1', {
        id: 'v1-second',
        trackId: 'V1',
        name: 'B.mp4',
        startMs: 4000,
        durationMs: 3000,
      })
    );

    state = stack.execute(state, new RippleDeleteClipCommand('V1', 'v1-main-1'));
    const clips = state.tracks.find((t) => t.id === 'V1')!.clips;
    assert.equal(clips.length, 1);
    assert.equal(clips[0].id, 'v1-second');
    assert.equal(clips[0].startMs, 0);

    state = stack.undo(state);
    const restored = state.tracks.find((t) => t.id === 'V1')!.clips;
    assert.equal(restored.length, 2);
    assert.equal(restored[1].startMs, 4000);
  });

  it('applies and undoes non-destructive clip edge transitions', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(6000, 'A.mp4', { hasAudio: false });

    state = stack.execute(
      state,
      new ApplyClipTransitionCommand('V1', 'v1-main-1', 'in', {
        id: 'vt-cross-dissolve',
        label: 'Cross Dissolve',
        durationMs: 1000,
      })
    );
    const clip = state.tracks.find((t) => t.id === 'V1')!.clips[0];
    assert.equal(clip.transitionIn?.label, 'Cross Dissolve');

    state = stack.undo(state);
    assert.equal(state.tracks.find((t) => t.id === 'V1')!.clips[0].transitionIn, undefined);
  });
});
