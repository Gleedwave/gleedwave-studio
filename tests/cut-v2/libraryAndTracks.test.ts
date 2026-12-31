import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AddTrackCommand,
  CommandStack,
  DuplicateMultipleClipsCommand,
  MoveClipCommand,
  MoveMultipleClipsCommand,
  RemoveMultipleClipsCommand,
  RemoveTrackCommand,
  createProTimelineState,
} from '../../src/cut-v2/core/commands.ts';
import {
  AUDIO_TRANSITIONS_CATALOG,
  BUILTIN_LUTS,
  EFFECTS_GENERATORS_CATALOG,
  SAMPLE_STOCK_MEDIA,
  TITLES_CATALOG,
  VIDEO_TRANSITIONS_CATALOG,
  synthesizeSampleAudioPcm,
} from '../../src/cut-v2/media/sampleLibrary.ts';
import { parseCubeLut } from '../../src/cut-v2/color/lutParser.ts';

describe('Unlimited Tracks & Multi-Select Batch Commands', () => {
  it('adds unlimited video/audio/fx tracks, moves clips vertically onto them, and removes empty tracks with Undo/Redo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(10_000);

    const addV = new AddTrackCommand('video');
    state = stack.execute(state, addV);
    assert.equal(addV.createdTrackId, 'V3');
    assert.ok(state.tracks.some((t) => t.id === 'V3' && t.kind === 'video'));

    const addA = new AddTrackCommand('audio');
    state = stack.execute(state, addA);
    assert.equal(addA.createdTrackId, 'A4');
    assert.ok(state.tracks.some((t) => t.id === 'A4' && t.kind === 'audio'));

    // Move V1 clip vertically onto newly created V3 track
    state = stack.execute(state, new MoveClipCommand('V1', 'v1-main-1', 500, 'V3'));
    assert.equal(state.tracks.find((t) => t.id === 'V3')?.clips[0]?.id, 'v1-main-1');
    assert.equal(state.tracks.find((t) => t.id === 'V1')?.clips.length, 0);

    // Remove empty A4 track, then undo to restore
    state = stack.execute(state, new RemoveTrackCommand('A4'));
    assert.ok(!state.tracks.some((t) => t.id === 'A4'));
    state = stack.undo(state);
    assert.ok(state.tracks.some((t) => t.id === 'A4'));

    // Undo move restores v1-main-1 to V1
    state = stack.undo(state);
    assert.equal(state.tracks.find((t) => t.id === 'V1')?.clips[0]?.id, 'v1-main-1');
  });

  it('moves, duplicates, and deletes multiple selected clips atomically via CommandStack', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(10_000);

    const allRefs = state.tracks.flatMap((t) =>
      t.clips.map((c) => ({ trackId: t.id, clipId: c.id }))
    );
    assert.ok(allRefs.length >= 4);

    // Move all selected clips right by 1000ms
    state = stack.execute(state, new MoveMultipleClipsCommand(allRefs, 1000));
    assert.equal(state.tracks.find((t) => t.id === 'V1')?.clips[0]?.startMs, 1000);
    assert.equal(state.tracks.find((t) => t.id === 'A1')?.clips[0]?.startMs, 1000);

    // Duplicate all selected clips
    state = stack.execute(state, new DuplicateMultipleClipsCommand(allRefs, 'batch1'));
    assert.equal(state.tracks.find((t) => t.id === 'V1')?.clips.length, 2);

    // Undo duplicate -> back to 1 clip per track
    state = stack.undo(state);
    assert.equal(state.tracks.find((t) => t.id === 'V1')?.clips.length, 1);

    // Delete all selected clips atomically, then undo restores all
    state = stack.execute(state, new RemoveMultipleClipsCommand(allRefs));
    const totalAfterDelete = state.tracks.reduce((sum, t) => sum + t.clips.length, 0);
    assert.equal(totalAfterDelete, 0);

    state = stack.undo(state);
    const totalAfterUndo = state.tracks.reduce((sum, t) => sum + t.clips.length, 0);
    assert.equal(totalAfterUndo, allRefs.length);
  });
});

describe('DaVinci-Style Library Catalog & Sample Stock Media', () => {
  it('ships 15+ valid parseable .cube LUTs, 12+ transitions, 10+ titles, 12+ effects, and stock media with real thumbnails', () => {
    const nonBypassLuts = Object.values(BUILTIN_LUTS).filter((l) => l.cube !== null);
    assert.ok(nonBypassLuts.length >= 15, `Expected >= 15 LUTs, got ${nonBypassLuts.length}`);
    for (const lut of nonBypassLuts) {
      const parsed = parseCubeLut(lut.cube!);
      assert.equal(parsed.type, '3d');
      assert.equal(parsed.size, 2);
    }

    assert.ok(VIDEO_TRANSITIONS_CATALOG.length >= 12);
    assert.ok(AUDIO_TRANSITIONS_CATALOG.length >= 4);
    assert.ok(TITLES_CATALOG.length >= 10);
    assert.ok(EFFECTS_GENERATORS_CATALOG.length >= 12);

    const stockVideos = SAMPLE_STOCK_MEDIA.filter((m) => m.bin === 'stock');
    const stockAudio = SAMPLE_STOCK_MEDIA.filter((m) => m.bin === 'audio');
    assert.ok(stockVideos.length >= 8);
    assert.ok(stockAudio.length >= 6);
    for (const item of SAMPLE_STOCK_MEDIA) {
      if (item.kind === 'video') {
        assert.ok(
          item.thumbnailUrl.startsWith('https://') && item.thumbnailUrl.endsWith('.webp'),
          `Expected real .webp poster for ${item.id}`
        );
      } else {
        assert.ok(
          item.thumbnailUrl.startsWith('data:image/svg+xml'),
          `Expected SVG waveform thumbnail for ${item.id}`
        );
      }
    }

    const pcm = synthesizeSampleAudioPcm('ambient-pad', 0.5, 48_000);
    assert.equal(pcm.length, 24_000);
    assert.ok(pcm.some((v) => Math.abs(v) > 0.01));
  });
});
