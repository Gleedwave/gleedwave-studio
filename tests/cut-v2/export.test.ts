import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LOUDNESS_TARGETS } from '../../src/cut-v2/audio/lufsMeter.ts';
import type { CaptionCue } from '../../src/cut-v2/graphics/captions.ts';
import {
  EXPORT_PRESETS,
  estimateFileSizeBytes,
} from '../../src/cut-v2/export/exportPresets.ts';
import {
  buildExportPlan,
  validateExportPlan,
} from '../../src/cut-v2/export/exportPlanner.ts';
import {
  ExportCancelledError,
  createExportRunner,
} from '../../src/cut-v2/export/exportRunner.ts';
import type {
  EncoderBackend,
  ExportProgress,
} from '../../src/cut-v2/export/exportRunner.ts';

describe('exportPresets', () => {
  it('defines all six standard presets with valid codecs, containers, and dimensions', () => {
    assert.deepEqual(Object.keys(EXPORT_PRESETS).sort(), [
      'audioOnly',
      'reels9x16',
      'social1x1',
      'webmDraft',
      'youtube1080p',
      'youtube4k',
    ]);

    assert.equal(EXPORT_PRESETS.youtube1080p.width, 1920);
    assert.equal(EXPORT_PRESETS.youtube1080p.height, 1080);
    assert.ok(EXPORT_PRESETS.youtube1080p.videoCodec?.startsWith('avc1'));
    assert.equal(EXPORT_PRESETS.youtube1080p.container, 'mp4');

    assert.equal(EXPORT_PRESETS.youtube4k.width, 3840);
    assert.equal(EXPORT_PRESETS.youtube4k.height, 2160);

    assert.equal(EXPORT_PRESETS.reels9x16.width, 1080);
    assert.equal(EXPORT_PRESETS.reels9x16.height, 1920);

    assert.equal(EXPORT_PRESETS.social1x1.width, 1080);
    assert.equal(EXPORT_PRESETS.social1x1.height, 1080);

    assert.equal(EXPORT_PRESETS.webmDraft.container, 'webm');
    assert.ok(EXPORT_PRESETS.webmDraft.videoCodec?.startsWith('vp09'));

    assert.equal(EXPORT_PRESETS.audioOnly.container, 'wav');
    assert.equal(EXPORT_PRESETS.audioOnly.videoCodec, null);
    assert.equal(EXPORT_PRESETS.audioOnly.defaultTargetLufs, LOUDNESS_TARGETS.podcast);
  });

  it('estimates file size in bytes accurately for video and WAV presets', () => {
    assert.equal(estimateFileSizeBytes(EXPORT_PRESETS.youtube1080p, 0), 0);
    assert.equal(estimateFileSizeBytes(EXPORT_PRESETS.youtube1080p, -5), 0);

    // 10s of 48kHz 16-bit stereo WAV = 1,920,000 bytes + 44 byte header
    assert.equal(estimateFileSizeBytes(EXPORT_PRESETS.audioOnly, 10), 1_920_044);

    const size1080 = estimateFileSizeBytes(EXPORT_PRESETS.youtube1080p, 60);
    const size4k = estimateFileSizeBytes(EXPORT_PRESETS.youtube4k, 60);
    const sizeDraft = estimateFileSizeBytes(EXPORT_PRESETS.webmDraft, 60);
    assert.ok(size4k > size1080 && size1080 > sizeDraft);
  });
});

describe('exportPlanner', () => {
  const sampleCaptions: CaptionCue[] = [
    { id: 'c1', startMs: 0, endMs: 1500, text: 'Intro' },
    { id: 'c2', startMs: 2000, endMs: 5000, text: 'Main body' },
    { id: 'c3', startMs: 6000, endMs: 9000, text: 'Outro' },
  ];

  it('builds deterministic full and in/out range plans with shifted captions and fast/hq modes', () => {
    const project = {
      durationMs: 10_000,
      inPointMs: 2_000,
      outPointMs: 7_000,
      captions: sampleCaptions,
    };

    const fullPlan = buildExportPlan(project, EXPORT_PRESETS.youtube1080p, {
      mode: 'hq',
      captionSidecar: 'srt',
    });
    assert.equal(fullPlan.startMs, 0);
    assert.equal(fullPlan.endMs, 10_000);
    assert.equal(fullPlan.frameCount, 300);
    assert.equal(fullPlan.videoBitrateBps, EXPORT_PRESETS.youtube1080p.videoBitrateBps);
    assert.equal(fullPlan.captions.length, 3);
    assert.equal(fullPlan.targetLufs, LOUDNESS_TARGETS.youtube);

    const inOutFast = buildExportPlan(project, EXPORT_PRESETS.youtube1080p, {
      range: 'inOut',
      mode: 'fast',
      captionSidecar: 'vtt',
      targetLufs: LOUDNESS_TARGETS.podcast,
    });
    assert.equal(inOutFast.startMs, 2_000);
    assert.equal(inOutFast.endMs, 7_000);
    assert.equal(inOutFast.durationMs, 5_000);
    assert.equal(inOutFast.frameCount, 150);
    assert.equal(
      inOutFast.videoBitrateBps,
      Math.round(EXPORT_PRESETS.youtube1080p.videoBitrateBps * 0.75)
    );
    assert.equal(inOutFast.targetLufs, LOUDNESS_TARGETS.podcast);
    // c1 dropped (< 2000ms), c2 shifted to [0, 3000], c3 shifted & clamped to [4000, 5000]
    assert.deepEqual(
      inOutFast.captions.map((c) => [c.id, c.startMs, c.endMs]),
      [
        ['c2', 0, 3000],
        ['c3', 4000, 5000],
      ]
    );

    const audioPlan = buildExportPlan(project, EXPORT_PRESETS.audioOnly);
    assert.equal(audioPlan.frameCount, 0);
    assert.equal(audioPlan.videoCodec, null);
  });

  it('validates odd H.264 dimensions, zero duration, unsupported codecs, and excessive bitrate', () => {
    const validPlan = buildExportPlan({ durationMs: 5_000 }, EXPORT_PRESETS.youtube1080p);
    assert.equal(validateExportPlan(validPlan).valid, true);

    // Odd H.264 width/height
    const oddPlan = buildExportPlan({ durationMs: 5_000 }, EXPORT_PRESETS.youtube1080p, {
      widthOverride: 1919,
      heightOverride: 1080,
    });
    const oddValidation = validateExportPlan(oddPlan);
    assert.equal(oddValidation.valid, false);
    assert.ok(oddValidation.errors.some((e) => e.code === 'ODD_H264_DIMENSIONS'));

    // Zero duration (in >= out)
    const zeroPlan = buildExportPlan({ durationMs: 5_000 }, EXPORT_PRESETS.youtube1080p, {
      range: 'inOut',
      inMs: 4_000,
      outMs: 2_000,
    });
    assert.ok(validateExportPlan(zeroPlan).errors.some((e) => e.code === 'ZERO_DURATION'));

    // Missing codec support
    const codecValidation = validateExportPlan(validPlan, {
      supportedCodecs: ['vp09.00.31.08', 'opus'],
    });
    assert.equal(codecValidation.valid, false);
    assert.equal(
      codecValidation.errors.filter((e) => e.code === 'UNSUPPORTED_CODEC').length,
      2
    );

    // Excessive bitrate
    const hugeBitratePlan = buildExportPlan({ durationMs: 5_000 }, EXPORT_PRESETS.youtube4k, {
      videoBitrateBpsOverride: 300_000_000,
    });
    assert.ok(
      validateExportPlan(hugeBitratePlan).errors.some((e) => e.code === 'EXCESSIVE_BITRATE')
    );
  });
});

describe('exportRunner', () => {
  it('lazy-loads fallback encoder when WebCodecs is unavailable, emits progress/ETA, and generates SRT/VTT sidecars', async () => {
    const plan = buildExportPlan(
      {
        durationMs: 2_000,
        captions: [
          { id: 'c1', startMs: 0, endMs: 1000, text: 'Hello' },
          { id: 'c2', startMs: 1000, endMs: 2000, text: 'World' },
        ],
      },
      EXPORT_PRESETS.youtube1080p,
      { fpsOverride: 2, captionSidecar: 'srt' }
    );

    let webCodecsLoads = 0;
    let fallbackLoads = 0;
    let fakeClock = 1000;
    const events: ExportProgress[] = [];

    const mockFallback: EncoderBackend = {
      kind: 'fallback',
      async encode(p, hooks) {
        for (let f = 1; f <= p.frameCount; f++) {
          fakeClock += 100;
          hooks.onFrame(f, p.frameCount);
        }
        hooks.onPhase('muxing', 'Muxing MP4');
        return new Blob([new Uint8Array([1, 2, 3, 4])], { type: p.preset.mimeType });
      },
    };

    const runner = createExportRunner({
      plan,
      baseFilename: 'my-video',
      detectWebCodecs: () => false,
      loadWebCodecsBackend: async () => {
        webCodecsLoads++;
        return { kind: 'webcodecs', async encode() { return new Blob(); } };
      },
      loadFallbackBackend: async () => {
        fallbackLoads++;
        return mockFallback;
      },
      now: () => fakeClock,
      onProgress: (ev) => events.push(ev),
    });

    // Neither loader is called before start()
    assert.equal(runner.getState(), 'idle');
    assert.equal(webCodecsLoads, 0);
    assert.equal(fallbackLoads, 0);

    const result = await runner.start();

    assert.equal(webCodecsLoads, 0);
    assert.equal(fallbackLoads, 1);
    assert.equal(runner.getState(), 'done');
    assert.equal(result.backend, 'fallback');
    assert.equal(result.filename, 'my-video.mp4');
    assert.equal(result.framesEncoded, 4);
    assert.equal(result.mediaBlob.size, 4);

    // Sidecar SRT blob generated via formatSrt
    assert.ok(result.sidecar);
    assert.equal(result.sidecar.format, 'srt');
    assert.equal(result.sidecar.filename, 'my-video.srt');
    const sidecarText = await result.sidecar.blob.text();
    assert.ok(sidecarText.includes('00:00:00,000 --> 00:00:01,000\nHello'));
    assert.ok(sidecarText.includes('00:00:01,000 --> 00:00:02,000\nWorld'));

    // Progress phases & ETA sanity
    const phases = events.map((e) => e.phase);
    assert.equal(phases[0], 'preparing');
    assert.ok(phases.includes('encoding'));
    assert.ok(phases.includes('muxing'));
    assert.ok(phases.includes('captions'));
    assert.equal(phases[phases.length - 1], 'done');

    const firstFrameEv = events.find((e) => e.phase === 'encoding' && e.frame === 1);
    assert.ok(firstFrameEv && firstFrameEv.etaMs !== null && firstFrameEv.etaMs > 0);
  });

  it('supports WebVTT sidecar export and WebCodecs backend selection when available', async () => {
    const plan = buildExportPlan(
      {
        durationMs: 1_000,
        captions: [{ id: 'intro', startMs: 0, endMs: 1000, text: 'WebVTT line', speaker: 'Host' }],
      },
      EXPORT_PRESETS.webmDraft,
      { fpsOverride: 1, captionSidecar: 'vtt' }
    );

    const runner = createExportRunner({
      plan,
      baseFilename: 'draft',
      detectWebCodecs: () => true,
      loadWebCodecsBackend: async () => ({
        kind: 'webcodecs',
        async encode(p, hooks) {
          hooks.onFrame(1, p.frameCount);
          return new Blob(['webm'], { type: p.preset.mimeType });
        },
      }),
    });

    const result = await runner.start();
    assert.equal(result.backend, 'webcodecs');
    assert.equal(result.filename, 'draft.webm');
    assert.ok(result.sidecar);
    assert.equal(result.sidecar.filename, 'draft.vtt');
    const vttText = await result.sidecar.blob.text();
    assert.ok(vttText.startsWith('WEBVTT\n\n'));
    assert.ok(vttText.includes('<v Host>WebVTT line'));
  });

  it('transitions cleanly to cancelled when cancel() is called mid-export or before start()', async () => {
    const plan = buildExportPlan({ durationMs: 2_000 }, EXPORT_PRESETS.youtube1080p, {
      fpsOverride: 4,
    });

    // 1. Cancel before start()
    let preCancelLoads = 0;
    const preCancelRunner = createExportRunner({
      plan,
      detectWebCodecs: () => false,
      loadFallbackBackend: async () => {
        preCancelLoads++;
        return { kind: 'fallback', async encode() { return new Blob(); } };
      },
    });
    preCancelRunner.cancel();
    assert.equal(preCancelRunner.getState(), 'cancelled');
    await assert.rejects(() => preCancelRunner.start(), ExportCancelledError);
    assert.equal(preCancelLoads, 0);

    // 2. Cancel mid-encode
    const runner = createExportRunner({
      plan,
      detectWebCodecs: () => false,
      loadFallbackBackend: async () => ({
        kind: 'fallback',
        async encode(p, hooks) {
          for (let f = 1; f <= p.frameCount; f++) {
            if (hooks.signal.aborted) {
              throw new ExportCancelledError();
            }
            hooks.onFrame(f, p.frameCount);
            if (f === 2) {
              runner.cancel();
            }
          }
          return new Blob();
        },
      }),
    });

    await assert.rejects(() => runner.start(), ExportCancelledError);
    assert.equal(runner.getState(), 'cancelled');
  });
});
