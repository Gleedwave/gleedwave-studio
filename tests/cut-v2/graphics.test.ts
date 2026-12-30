import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCuesToDuration,
  formatSrt,
  formatSrtTimestamp,
  formatVtt,
  formatVttTimestamp,
  getActiveCue,
  parseCaptions,
  parseSrt,
  parseTimestampMs,
  parseVtt,
  shiftCues,
  stripCaptionTags,
} from '../../src/cut-v2/graphics/captions.ts';
import type { CaptionCue } from '../../src/cut-v2/graphics/captions.ts';
import {
  TITLE_PRESETS,
  createTitleFromPreset,
  evaluateTitleAnimation,
} from '../../src/cut-v2/graphics/titleTemplates.ts';
import {
  createLazyWhisperAdapter,
  createWhisperWorkerAdapter,
  resampleMonoPcm,
  segmentsToCaptionCues,
} from '../../src/cut-v2/graphics/whisperAdapter.ts';
import type {
  TranscriberFn,
  TranscriptSegment,
  WhisperProgressEvent,
  WorkerLike,
} from '../../src/cut-v2/graphics/whisperAdapter.ts';

function assertClose(actual: number, expected: number, eps = 1e-4, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg ?? `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

describe('captions', () => {
  it('parses and formats SRT and WebVTT timestamps accurately', () => {
    assert.equal(parseTimestampMs('00:01:02,345'), 62_345);
    assert.equal(parseTimestampMs('01:00:00.5'), 3_600_500);
    assert.equal(parseTimestampMs('02:15.040'), 135_040);
    assert.ok(Number.isNaN(parseTimestampMs('00:65:00.000')));
    assert.ok(Number.isNaN(parseTimestampMs('invalid')));

    assert.equal(formatSrtTimestamp(62_345), '00:01:02,345');
    assert.equal(formatVttTimestamp(62_345), '00:01:02.345');
    assert.equal(formatSrtTimestamp(-50), '00:00:00,000');
  });

  it('parses multi-line SRT with HTML tag stripping and round-trips via formatSrt', () => {
    const srt = [
      '1',
      '00:00:01,000 --> 00:00:03,500',
      '<i>Hello</i> &amp; welcome',
      'to <b>Gleedwave</b>!',
      '',
      '2',
      '00:00:04,000 --> 00:00:06,250',
      'Second cue',
    ].join('\r\n');

    const cues = parseSrt(srt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].startMs, 1000);
    assert.equal(cues[0].endMs, 3500);
    assert.equal(cues[0].text, 'Hello & welcome\nto Gleedwave!');
    assert.equal(cues[1].text, 'Second cue');

    const formatted = formatSrt(cues);
    const reparsed = parseSrt(formatted);
    assert.deepEqual(
      reparsed.map((c) => ({ startMs: c.startMs, endMs: c.endMs, text: c.text })),
      cues.map((c) => ({ startMs: c.startMs, endMs: c.endMs, text: c.text }))
    );

    assert.equal(stripCaptionTags('<c.yellow>Hi</c> &quot;there&quot;'), 'Hi "there"');
  });

  it('parses WebVTT with headers, NOTE/STYLE blocks, cue settings, and speaker tags', () => {
    const vtt = [
      'WEBVTT - Demo',
      '',
      'NOTE This is a comment block',
      '',
      'STYLE',
      '::cue { color: white; }',
      '',
      'intro',
      '00:00.500 --> 00:02.000 align:start position:10%',
      '<v Alice>First <00:01.000>line',
      'Second line',
      '',
      '00:03.000 --> 00:05.000',
      'Outro cue',
    ].join('\n');

    const cues = parseCaptions(vtt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].id, 'intro');
    assert.equal(cues[0].speaker, 'Alice');
    assert.equal(cues[0].startMs, 500);
    assert.equal(cues[0].endMs, 2000);
    assert.equal(cues[0].text, 'First line\nSecond line');

    const outVtt = formatVtt(cues);
    assert.ok(outVtt.startsWith('WEBVTT\n\n'));
    assert.ok(outVtt.includes('<v Alice>First line\nSecond line'));
    assert.equal(parseVtt(outVtt).length, 2);
  });

  it('finds active cues via binary search and supports shiftCues / clampCuesToDuration', () => {
    const cues: CaptionCue[] = [
      { id: 'c1', startMs: 1000, endMs: 2000, text: 'One' },
      { id: 'c2', startMs: 2500, endMs: 4000, text: 'Two' },
      { id: 'c3', startMs: 5000, endMs: 7000, text: 'Three' },
    ];

    assert.equal(getActiveCue(cues, 500), null);
    assert.equal(getActiveCue(cues, 1000)?.id, 'c1');
    assert.equal(getActiveCue(cues, 1999)?.id, 'c1');
    assert.equal(getActiveCue(cues, 2000), null); // endMs is exclusive
    assert.equal(getActiveCue(cues, 3000)?.id, 'c2');
    assert.equal(getActiveCue(cues, 6999)?.id, 'c3');
    assert.equal(getActiveCue(cues, 7000), null);

    // Shift backwards by -2200ms: c1 drops completely, c2 shifts to [300, 1800], c3 shifts to [2800, 4800]
    const shifted = shiftCues(cues, -2200);
    assert.equal(shifted.length, 2);
    assert.deepEqual(
      shifted.map((c) => [c.id, c.startMs, c.endMs]),
      [
        ['c2', 300, 1800],
        ['c3', 2800, 4800],
      ]
    );

    // Clamp to 3500ms: c1 unchanged, c2 trimmed to [2500, 3500], c3 dropped
    const clamped = clampCuesToDuration(cues, 3500);
    assert.deepEqual(
      clamped.map((c) => [c.id, c.startMs, c.endMs]),
      [
        ['c1', 1000, 2000],
        ['c2', 2500, 3500],
      ]
    );
  });
});

describe('titleTemplates', () => {
  it('provides all four built-in presets and merges overrides in createTitleFromPreset', () => {
    assert.deepEqual(Object.keys(TITLE_PRESETS).sort(), [
      'calloutPill',
      'centerTitle',
      'lowerThird',
      'subtitleBar',
    ]);

    const overlay = createTitleFromPreset('lowerThird', {
      id: 't1',
      text: 'Jane Doe',
      subtitle: 'Lead Editor',
      startMs: 1000,
      endMs: 5000,
      style: { color: '#f8fafc' },
    });

    assert.equal(overlay.preset, 'lowerThird');
    assert.equal(overlay.animation, 'slideRight');
    assert.equal(overlay.subtitle, 'Lead Editor');
    assert.equal(overlay.style.color, '#f8fafc');
    assert.equal(overlay.style.accentColor, TITLE_PRESETS.lowerThird.style.accentColor);
  });

  it('evaluates smooth slide, fade, pop, and short-duration enter/exit curves', () => {
    const title = createTitleFromPreset('centerTitle', {
      id: 't2',
      text: 'Chapter 1',
      startMs: 1000,
      endMs: 3000,
      enterMs: 400,
      exitMs: 400,
      slideDistancePx: 40,
    });

    const before = evaluateTitleAnimation(title, 999);
    assert.equal(before.visible, false);
    assert.equal(before.phase, 'before');

    // Halfway through enter (t = 0.5): cubic ease-out = 1 - 0.5^3 = 0.875
    const enterMid = evaluateTitleAnimation(title, 1200);
    assert.equal(enterMid.visible, true);
    assert.equal(enterMid.phase, 'enter');
    assertClose(enterMid.opacity, 0.875);
    assertClose(enterMid.offsetY, 40 * (1 - 0.875));

    // Hold phase
    const hold = evaluateTitleAnimation(title, 2000);
    assert.equal(hold.phase, 'hold');
    assert.equal(hold.opacity, 1);
    assert.equal(hold.offsetX, 0);
    assert.equal(hold.offsetY, 0);
    assert.equal(hold.scale, 1);

    // Halfway through exit (t = 0.5): cubic ease-in = 0.125 -> opacity = 0.875
    const exitMid = evaluateTitleAnimation(title, 2800);
    assert.equal(exitMid.phase, 'exit');
    assertClose(exitMid.opacity, 0.875);
    assertClose(exitMid.offsetY, -40 * 0.125);

    const after = evaluateTitleAnimation(title, 3000);
    assert.equal(after.visible, false);
    assert.equal(after.phase, 'after');

    // Pop animation scales from 0.85 -> 1.0 on enter
    const pill = createTitleFromPreset('calloutPill', {
      id: 't3',
      text: 'NEW',
      startMs: 0,
      endMs: 2000,
      enterMs: 200,
      exitMs: 200,
    });
    const popStart = evaluateTitleAnimation(pill, 0);
    assertClose(popStart.scale, 0.85);
    assert.equal(evaluateTitleAnimation(pill, 1000).scale, 1);

    // Short overlay where enterMs + exitMs > duration scales proportionally without NaN
    const shortTitle = createTitleFromPreset('subtitleBar', {
      id: 't4',
      text: 'Quick',
      startMs: 0,
      endMs: 100,
      enterMs: 200,
      exitMs: 200,
    });
    const shortMid = evaluateTitleAnimation(shortTitle, 50);
    assert.equal(shortMid.visible, true);
    assert.equal(shortMid.opacity, 1);
  });
});

describe('whisperAdapter', () => {
  it('wraps word-level Whisper segments into max-length cues and splits on pauses', () => {
    const segments: TranscriptSegment[] = [
      {
        text: 'Welcome back to the studio today we are editing a brand new video',
        startSec: 0,
        endSec: 5.5,
        speaker: 'Host',
        words: [
          { text: 'Welcome', startSec: 0.0, endSec: 0.4 },
          { text: 'back', startSec: 0.4, endSec: 0.7 },
          { text: 'to', startSec: 0.7, endSec: 0.9 },
          { text: 'the', startSec: 0.9, endSec: 1.1 },
          { text: 'studio', startSec: 1.1, endSec: 1.5 },
          // 1.0s pause (> maxGapMs = 700ms) forces a new cue
          { text: 'today', startSec: 2.5, endSec: 2.9 },
          { text: 'we', startSec: 2.9, endSec: 3.1 },
          { text: 'are', startSec: 3.1, endSec: 3.3 },
          { text: 'editing', startSec: 3.3, endSec: 3.8 },
          { text: 'a', startSec: 3.8, endSec: 3.9 },
          { text: 'brand', startSec: 3.9, endSec: 4.3 },
          { text: 'new', startSec: 4.3, endSec: 4.6 },
          { text: 'video', startSec: 4.6, endSec: 5.2 },
        ],
      },
    ];

    const cues = segmentsToCaptionCues(segments, {
      maxCharsPerLine: 20,
      maxLinesPerCue: 2,
      maxGapMs: 700,
    });

    assert.ok(cues.length >= 2, 'Pause should split into at least 2 cues');
    assert.equal(cues[0].speaker, 'Host');
    assert.equal(cues[0].startMs, 0);
    assert.equal(cues[0].endMs, 1500);
    assert.equal(cues[1].startMs, 2500);

    for (let i = 0; i < cues.length; i++) {
      const lines = cues[i].text.split('\n');
      assert.ok(lines.length <= 2, `Expected <= 2 lines, got ${lines.length}`);
      for (const line of lines) {
        assert.ok(line.length <= 20, `Line exceeded 20 chars: "${line}"`);
      }
      if (i > 0) {
        assert.ok(cues[i].startMs >= cues[i - 1].endMs, 'Cues must not overlap');
      }
    }
  });

  it('splits long segment-only transcripts proportionally across wrapped cues', () => {
    const segments: TranscriptSegment[] = [
      {
        text: 'This is a long spoken sentence without word timestamps that must wrap cleanly across multiple cues.',
        startSec: 1.0,
        endSec: 7.0,
      },
    ];

    const cues = segmentsToCaptionCues(segments, {
      maxCharsPerLine: 24,
      maxLinesPerCue: 2,
    });

    assert.ok(cues.length >= 2);
    assert.equal(cues[0].startMs, 1000);
    assert.equal(cues[cues.length - 1].endMs, 7000);
    for (const cue of cues) {
      const lines = cue.text.split('\n');
      assert.ok(lines.length <= 2);
      for (const line of lines) {
        assert.ok(line.length <= 24, `Line exceeded 24 chars: "${line}"`);
      }
    }
  });

  it('lazy-loads the Whisper transcriber once on demand and recovers from loader failure', async () => {
    let loadCalls = 0;
    let shouldFail = true;

    const mockTranscriber: TranscriberFn = async () => ({
      language: 'en',
      segments: [{ text: 'Lazy loaded captions work', startSec: 0, endSec: 2 }],
    });

    const adapter = createLazyWhisperAdapter(async () => {
      loadCalls++;
      if (shouldFail) {
        throw new Error('Model download failed');
      }
      return mockTranscriber;
    });

    // Never loads on creation
    assert.equal(loadCalls, 0);
    assert.equal(adapter.isLoaded(), false);

    // Failed load resets so subsequent retry works
    await assert.rejects(() => adapter.preload(), /Model download failed/);
    assert.equal(adapter.isLoaded(), false);

    shouldFail = false;
    const req = { audio: new Float32Array(1600), sampleRate: 16000, language: 'en' };
    const first = await adapter.transcribe(req);
    const second = await adapter.transcribe(req);

    assert.equal(adapter.isLoaded(), true);
    assert.equal(loadCalls, 2); // 1 failed + 1 memoized success
    assert.equal(first.cues.length, 1);
    assert.equal(first.cues[0].text, 'Lazy loaded captions work');
    assert.equal(second.cues.length, 1);
  });

  it('resamples mono PCM to 16 kHz cleanly for Whisper input', () => {
    // 48 kHz -> 16 kHz (3:1 downsample) preserves constant DC level and exact 1/3 sample count
    const pcm48k = new Float32Array(4800).fill(0.5);
    const pcm16k = resampleMonoPcm(pcm48k, 48_000, 16_000);
    assert.equal(pcm16k.length, 1600);
    assertClose(pcm16k[0], 0.5);
    assertClose(pcm16k[1599], 0.5);

    // Same sample rate returns a cloned copy
    const same = resampleMonoPcm(pcm16k, 16_000, 16_000);
    assert.notEqual(same, pcm16k);
    assert.equal(same.length, 1600);

    // Empty input returns empty buffer
    assert.equal(resampleMonoPcm(new Float32Array(0), 48_000).length, 0);
  });

  it('lazily spawns Whisper Web Worker on transcribe(), streams progress, wraps cues, and terminates cleanly', async () => {
    let workerCreations = 0;
    let terminated = false;

    const createMockWorker = (): WorkerLike => {
      workerCreations++;
      const worker: WorkerLike = {
        onmessage: null,
        onerror: null,
        postMessage(msg) {
          queueMicrotask(() => {
            worker.onmessage?.({
              data: {
                type: 'progress',
                id: msg.id,
                phase: 'downloading',
                percent: 30,
                message: 'Downloading model…',
              },
            } as MessageEvent);
            worker.onmessage?.({
              data: {
                type: 'progress',
                id: msg.id,
                phase: 'transcribing',
                percent: 85,
                message: 'Transcribing…',
              },
            } as MessageEvent);
            worker.onmessage?.({
              data: {
                type: 'result',
                id: msg.id,
                engine: 'vad-stub',
                notice: 'Install @huggingface/transformers',
                segments: [
                  { text: 'Worker caption one', startSec: 0, endSec: 1.5 },
                  { text: 'Worker caption two', startSec: 2.0, endSec: 3.5 },
                ],
              },
            } as MessageEvent);
          });
        },
        terminate() {
          terminated = true;
        },
      };
      return worker;
    };

    const adapter = createWhisperWorkerAdapter({ createWorker: createMockWorker });
    assert.equal(workerCreations, 0);
    assert.equal(adapter.isWorkerActive(), false);

    const progressEvents: WhisperProgressEvent[] = [];
    const res = await adapter.transcribe(new Float32Array(1600), {
      language: 'en',
      onProgress: (ev) => progressEvents.push(ev),
    });

    assert.equal(workerCreations, 1);
    assert.equal(adapter.isWorkerActive(), true);
    assert.deepEqual(
      progressEvents.map((e) => e.phase),
      ['downloading', 'transcribing']
    );
    assert.equal(res.cues.length, 2);
    assert.equal(res.cues[0].text, 'Worker caption one');
    assert.equal(res.engine, 'vad-stub');
    assert.ok(res.notice?.includes('@huggingface/transformers'));

    adapter.terminate();
    assert.equal(terminated, true);
    assert.equal(adapter.isWorkerActive(), false);
  });
});
