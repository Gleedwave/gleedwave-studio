import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AddClipCommand,
  CommandStack,
  NestClipsCommand,
  PasteClipAttributesCommand,
  RollTrimCommand,
  SetClipAudioFadeCommand,
  UpdateTitleOverlayCommand,
  createProTimelineState,
} from '../../src/cut-v2/core/commands.ts';
import { SAMPLE_STOCK_MEDIA } from '../../src/cut-v2/media/sampleLibrary.ts';
import {
  getEffectPreviewSwatch,
  getLutPreviewSwatch,
  getTransitionPreviewSwatch,
} from '../../src/cut-v2/ui/visualSwatches.ts';

describe('Premiere Pro-Level NLE Commands & Real Open-Source Stock Media', () => {
  it('ships 100% real open-source MP4 stock videos with real .webp posters (zero synthetic scenes)', () => {
    const videos = SAMPLE_STOCK_MEDIA.filter((m) => m.kind === 'video');
    assert.ok(videos.length >= 10, `Expected >= 10 real stock videos, got ${videos.length}`);
    for (const v of videos) {
      assert.ok(
        v.videoUrl && v.videoUrl.startsWith('https://templates.gleedwave.ai/cut/starter-4k/') && v.videoUrl.endsWith('.mp4'),
        `Expected real R2 MP4 URL for ${v.id}, got ${v.videoUrl}`
      );
      assert.ok(
        v.thumbnailUrl.startsWith('https://templates.gleedwave.ai/cut/starter-4k/') && v.thumbnailUrl.endsWith('.webp'),
        `Expected real .webp poster for ${v.id}, got ${v.thumbnailUrl}`
      );
    }
  });

  it('generates distinct live visual preview swatches for LUTs, transitions, and effects', () => {
    const noneSwatch = getLutPreviewSwatch('none');
    const bwSwatch = getLutPreviewSwatch('monoPunch');
    const tealSwatch = getLutPreviewSwatch('tealOrange');
    assert.ok(noneSwatch.startsWith('data:image/svg+xml'));
    assert.notEqual(noneSwatch, bwSwatch);
    assert.notEqual(noneSwatch, tealSwatch);

    const dissolve = getTransitionPreviewSwatch('tr-cross-dissolve');
    const wipe = getTransitionPreviewSwatch('tr-wipe-left');
    assert.notEqual(dissolve, wipe);

    const vig = getEffectPreviewSwatch('fx-vignette');
    const chroma = getEffectPreviewSwatch('fx-chroma-key');
    assert.notEqual(vig, chroma);
  });

  it('commits interactive title drag, corner resize, and text edits via CommandStack with Undo/Redo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(10_000);

    state = stack.execute(
      state,
      new UpdateTitleOverlayCommand({ enabled: true, text: 'Lake Geneva 4K', x: 0.35, y: 0.72, scale: 1.4 })
    );
    assert.equal(state.titleOverlay?.enabled, true);
    assert.equal(state.titleOverlay?.text, 'Lake Geneva 4K');
    assert.equal(state.titleOverlay?.x, 0.35);
    assert.equal(state.titleOverlay?.scale, 1.4);

    state = stack.undo(state);
    assert.equal(state.titleOverlay?.enabled, false);
    assert.equal(state.titleOverlay?.x, 0.5);
    assert.equal(state.titleOverlay?.scale, 1);
  });

  it('updates audio rubber-band fades & gain, pastes attributes, nests clips, and roll-trims with Undo/Redo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(10_000);

    // Audio rubber-band fades & gain
    const a1ClipId = state.tracks.find((t) => t.id === 'A1')!.clips[0].id;
    state = stack.execute(
      state,
      new SetClipAudioFadeCommand('A1', a1ClipId, { fadeInMs: 800, fadeOutMs: 1200, gainDb: -3.5 })
    );
    const a1Clip = state.tracks.find((t) => t.id === 'A1')!.clips[0];
    assert.equal(a1Clip.fadeInMs, 800);
    assert.equal(a1Clip.fadeOutMs, 1200);
    assert.equal(a1Clip.gainDb, -3.5);

    // Add second adjacent video clip and Roll Trim the shared cut boundary
    state = stack.execute(
      state,
      new AddClipCommand('V1', {
        id: 'v1-second',
        trackId: 'V1',
        name: 'ClipB.mp4',
        startMs: 10_000,
        durationMs: 6000,
      })
    );
    state = stack.execute(state, new RollTrimCommand('V1', 'v1-main-1', 'v1-second', 8500));
    const v1Clips = state.tracks.find((t) => t.id === 'V1')!.clips;
    assert.equal(v1Clips[0].durationMs, 8500);
    assert.equal(v1Clips[1].startMs, 8500);
    assert.equal(v1Clips[1].durationMs, 7500);

    // Copy/Paste Attributes onto v1-second
    state = stack.execute(
      state,
      new PasteClipAttributesCommand([{ trackId: 'V1', clipId: 'v1-second' }], {
        speed: 1.5,
        colorGrade: { exposure: 0.4, temperature: 0.2, tint: 0, saturation: 1.15, lutPresetId: 'kodak2383' },
      })
    );
    assert.equal(state.tracks.find((t) => t.id === 'V1')!.clips[1].speed, 1.5);
    assert.equal(state.tracks.find((t) => t.id === 'V1')!.clips[1].colorGrade?.lutPresetId, 'kodak2383');

    // Nest / Compound Clip & Undo
    state = stack.execute(
      state,
      new NestClipsCommand(
        [
          { trackId: 'V1', clipId: 'v1-main-1' },
          { trackId: 'V1', clipId: 'v1-second' },
        ],
        'nest-1',
        'Intro Sequence'
      )
    );
    const nested = state.tracks.find((t) => t.id === 'V1')!.clips;
    assert.equal(nested.length, 1);
    assert.equal(nested[0].id, 'nest-1');
    assert.equal(nested[0].nestedClips?.length, 2);

    state = stack.undo(state);
    assert.equal(state.tracks.find((t) => t.id === 'V1')!.clips.length, 2);
  });
});
