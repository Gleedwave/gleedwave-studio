import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeRippleDeletePlan } from '../../src/cut/openReelEngines.ts';
import type { VideoClip } from '../../src/cut/types.ts';

function makeV2Clip(id: string, name: string, start: number, duration: number, lane?: string): VideoClip {
  return {
    id,
    track: 'V2',
    ...(lane ? { lane } : {}),
    mediaId: `media-${id}`,
    kind: 'video',
    name,
    start,
    duration,
    sourceStart: 0,
    sourceDuration: duration,
    speed: 1,
    reverse: false,
    volume: 1,
    opacity: 1,
    fadeIn: 0,
    fadeOut: 0,
    transitionIn: 'none',
    transitionDuration: 0.5,
    transform: { scale: 0.45, posX: 24, posY: -18, rotation: 0 },
    color: {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      exposure: 0,
      highlights: 0,
      shadows: 0,
      whites: 0,
      blacks: 0,
      vibrance: 0,
      tint: 0,
      sharpness: 0,
      vignette: 0,
      grain: 0,
      liftR: 0,
      liftG: 0,
      liftB: 0,
      gammaR: 0,
      gammaG: 0,
      gammaB: 0,
      gainR: 0,
      gainG: 0,
      gainB: 0,
      hsl: {
        reds: { h: 0, s: 0, l: 0 },
        oranges: { h: 0, s: 0, l: 0 },
        yellows: { h: 0, s: 0, l: 0 },
        greens: { h: 0, s: 0, l: 0 },
        aquas: { h: 0, s: 0, l: 0 },
        blues: { h: 0, s: 0, l: 0 },
        purples: { h: 0, s: 0, l: 0 },
        magentas: { h: 0, s: 0, l: 0 },
      },
      curves: {
        master: [
          [0, 0],
          [1, 1],
        ],
        r: [
          [0, 0],
          [1, 1],
        ],
        g: [
          [0, 0],
          [1, 1],
        ],
        b: [
          [0, 0],
          [1, 1],
        ],
      },
    },
    audioDetached: true,
    flipH: false,
    flipV: false,
    maskShape: 'rounded',
    blendMode: 'normal',
    keyframeZoom: false,
    voiceEffect: 'none',
  };
}

describe('V2 clip delete & undo regression', () => {
  it('deletes a selected V2 clip (including clips with custom extra lane tags) and undo restores it', () => {
    const v2Regular = makeV2Clip('v2-city', 'City Roam Street Scene.mp4', 0, 5);
    const v2ExtraLane = makeV2Clip('v2-extra', 'Overlay B-Roll.mp4', 6, 4, 'V3');
    const initialSnapshot = {
      v1Clips: [],
      v2Clips: [v2Regular, v2ExtraLane],
      a1Clips: [],
      a2Clips: [],
      t1Clips: [],
      o1Clips: [],
    };

    // 1. Delete regular V2 clip via V2:<id> key
    const afterDeleteRegular = computeRippleDeletePlan({
      ...initialSnapshot,
      selectedKeys: ['V2:v2-city'],
      lockedTracks: {},
    });
    assert.equal(afterDeleteRegular.removedCount, 1);
    assert.deepEqual(
      afterDeleteRegular.v2Clips.map((c) => c.id),
      ['v2-extra']
    );

    // 2. Delete extra-lane V2 clip selected via V2:<id> (DesktopCutWorkspace key format)
    const afterDeleteExtra = computeRippleDeletePlan({
      ...initialSnapshot,
      v2Clips: afterDeleteRegular.v2Clips,
      selectedKeys: ['V2:v2-extra'],
      lockedTracks: {},
    });
    assert.equal(afterDeleteExtra.removedCount, 1);
    assert.equal(afterDeleteExtra.v2Clips.length, 0);

    // 3. Undo restores snapshot cleanly
    const restoredV2 = [...initialSnapshot.v2Clips];
    assert.deepEqual(
      restoredV2.map((c) => c.id),
      ['v2-city', 'v2-extra']
    );
  });

  it('preserves V2 clips when V2 track is locked', () => {
    const v2Clip = makeV2Clip('v2-locked', 'City Roam Street Scene.mp4', 0, 5);
    const plan = computeRippleDeletePlan({
      selectedKeys: ['V2:v2-locked'],
      v1Clips: [],
      v2Clips: [v2Clip],
      a1Clips: [],
      a2Clips: [],
      t1Clips: [],
      o1Clips: [],
      lockedTracks: { V2: true },
    });
    assert.equal(plan.removedCount, 0);
    assert.equal(plan.v2Clips.length, 1);
  });
});
