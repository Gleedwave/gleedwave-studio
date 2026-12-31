import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VIDEO_DENOISE,
  FRAGMENT_SHADER_SOURCE,
  packRenderUniforms,
} from '../../src/cut-v2/compositor/webglRenderer.ts';
import {
  applyWebAudioVoiceDenoise,
  createVoiceDenoiseEngine,
} from '../../src/cut-v2/audio/voiceDenoise.ts';
import {
  CommandStack,
  SetVideoDenoiseCommand,
  SetVoiceDenoiseCommand,
  createProTimelineState,
} from '../../src/cut-v2/core/commands.ts';
import { createHqWorkerClient } from '../../src/cut-v2/media/hqWorkerClient.ts';
import { buildExportPlan } from '../../src/cut-v2/export/exportPlanner.ts';
import { EXPORT_PRESETS } from '../../src/cut-v2/export/exportPresets.ts';

describe('Real-Time Video Denoise (WebGL2 uniforms & shader)', () => {
  it('defaults to 0 strength (bypassed) and chromaOnly=false', () => {
    const u = packRenderUniforms(1920, 1080);
    assert.equal(u.denoiseStrength, 0);
    assert.equal(u.denoiseChromaOnly, 0);
    assert.equal(DEFAULT_VIDEO_DENOISE.strength, 0);
    assert.equal(DEFAULT_VIDEO_DENOISE.chromaOnly, false);
  });

  it('packs normalized strength [0..1] and chromaOnly flag and exposes GLSL uniforms', () => {
    const u = packRenderUniforms(1280, 720, {
      videoDenoise: { strength: 65, chromaOnly: true },
    });
    assert.ok(Math.abs(u.denoiseStrength - 0.65) < 1e-6);
    assert.equal(u.denoiseChromaOnly, 1);

    const clamped = packRenderUniforms(1280, 720, {
      videoDenoise: { strength: 180, chromaOnly: false },
    });
    assert.equal(clamped.denoiseStrength, 1);
    assert.equal(clamped.denoiseChromaOnly, 0);

    assert.ok(FRAGMENT_SHADER_SOURCE.includes('uniform float uDenoiseStrength;'));
    assert.ok(FRAGMENT_SHADER_SOURCE.includes('uniform int uDenoiseChromaOnly;'));
    assert.ok(FRAGMENT_SHADER_SOURCE.includes('applyBilateralDenoise'));
  });
});

describe('AI Voice Noise Cancellation (Clean Voice engine & fallback)', () => {
  it('applyWebAudioVoiceDenoise is non-destructive and attenuates low-level noise/rumble', () => {
    const sr = 48_000;
    const len = 4800; // 100 ms
    const input = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // First half: low-frequency 40Hz rumble + quiet hiss; second half: strong 440Hz voice tone
      input[i] =
        i < len / 2
          ? 0.04 * Math.sin(2 * Math.PI * 40 * t) + 0.015 * Math.sin(2 * Math.PI * 6000 * t)
          : 0.45 * Math.sin(2 * Math.PI * 440 * t);
    }
    const snapshot = Float32Array.from(input);

    const bypass = applyWebAudioVoiceDenoise(input, sr, 0);
    assert.deepEqual(Array.from(bypass), Array.from(snapshot));

    const cleaned = applyWebAudioVoiceDenoise(input, sr, 85);
    // Input must never be mutated
    assert.deepEqual(Array.from(input), Array.from(snapshot));

    // Noise-only section RMS should be reduced
    let rawNoiseSq = 0;
    let cleanNoiseSq = 0;
    for (let i = 480; i < len / 2; i++) {
      rawNoiseSq += input[i] * input[i];
      cleanNoiseSq += cleaned[i] * cleaned[i];
    }
    assert.ok(cleanNoiseSq < rawNoiseSq * 0.5, 'Expected noise section energy to drop > 50%');
  });

  it('loads lazily (0 fetches before ensureLoaded) and falls back cleanly on R2 404', async () => {
    let fetchCalls = 0;
    const engine = createVoiceDenoiseEngine({
      fetchImpl: (async () => {
        fetchCalls++;
        return new Response('Not Found', { status: 404 });
      }) as typeof fetch,
    });

    assert.equal(fetchCalls, 0);
    assert.equal(engine.getStatus().state, 'idle');

    const status = await engine.ensureLoaded();
    assert.equal(fetchCalls, 1);
    assert.equal(status.state, 'fallback');
    assert.equal(status.engine, 'webaudio-fallback');

    const pcm = new Float32Array(960).fill(0.05);
    const out = await engine.processPcm(pcm, 48_000, 75);
    assert.equal(out.length, pcm.length);
    engine.dispose();
  });

  it('uses DeepFilterNet3 ONNX session when weights and ORT load cleanly', async () => {
    const engine = createVoiceDenoiseEngine({
      fetchImpl: (async () => new Response(new Uint8Array(64), { status: 200 })) as typeof fetch,
      loadOrt: async () => ({
        Tensor: class MockTensor {
          readonly data: Float32Array;
          constructor(_t: string, data: Float32Array) {
            this.data = data;
          }
        },
        InferenceSession: {
          create: async () => ({
            inputNames: ['input'],
            outputNames: ['output'],
            run: async () => ({
              output: { data: new Float32Array([0.1, 0.2, 0.3, 0.4]) },
            }),
            release: () => {},
          }),
        },
      }),
    });

    const status = await engine.ensureLoaded();
    assert.equal(status.state, 'ready');
    assert.equal(status.engine, 'deepfilternet3');

    const input = new Float32Array([1.0, 1.0, 1.0, 1.0]);
    const out = await engine.processPcm(input, 48_000, 50);
    // 50% wet/dry blend between 1.0 and [0.1, 0.2, 0.3, 0.4]
    assert.ok(Math.abs(out[0] - 0.55) < 1e-5);
    assert.ok(Math.abs(out[3] - 0.7) < 1e-5);
    engine.dispose();
  });
});

describe('CommandStack Undo/Redo & Export / HQ Worker Sync', () => {
  it('tracks Video Denoise and Clean Voice edits via CommandStack undo/redo', () => {
    const stack = new CommandStack();
    let state = createProTimelineState(10_000);

    assert.deepEqual(state.videoDenoise, { strength: 0, chromaOnly: false });
    assert.deepEqual(state.voiceDenoise, { enabled: false, strength: 75 });

    state = stack.execute(state, new SetVideoDenoiseCommand({ strength: 45, chromaOnly: true }));
    assert.deepEqual(state.videoDenoise, { strength: 45, chromaOnly: true });

    state = stack.execute(state, new SetVoiceDenoiseCommand({ enabled: true, strength: 90 }));
    assert.deepEqual(state.voiceDenoise, { enabled: true, strength: 90 });

    state = stack.undo(state);
    assert.deepEqual(state.voiceDenoise, { enabled: false, strength: 75 });

    state = stack.undo(state);
    assert.deepEqual(state.videoDenoise, { strength: 0, chromaOnly: false });

    state = stack.redo(state);
    assert.deepEqual(state.videoDenoise, { strength: 45, chromaOnly: true });

    state = stack.redo(state);
    assert.deepEqual(state.voiceDenoise, { enabled: true, strength: 90 });
  });

  it('forwards exact videoDenoise uniforms and voiceDenoise config through hqWorkerClient & buildExportPlan', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    const client = createHqWorkerClient({
      baseUrl: 'https://hq.gleedwave.ai',
      fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify({
            jobId: 'job-denoise-1',
            jobType: 'upscale-seedvr2',
            status: 'queued',
            progress: 0,
            createdAt: '2026-12-30T00:00:00Z',
            updatedAt: '2026-12-30T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch,
    });

    await client.submitJob({
      jobType: 'upscale-seedvr2',
      sourceUrl: 'https://r2.gleedwave.ai/clip.mp4',
      videoDenoise: { uDenoiseStrength: 0.4, uDenoiseChromaOnly: 1 },
      voiceDenoise: { enabled: true, strength: 80, engine: 'deepfilternet3' },
    });

    assert.deepEqual(capturedBody?.videoDenoise, { uDenoiseStrength: 0.4, uDenoiseChromaOnly: 1 });
    assert.deepEqual(capturedBody?.voiceDenoise, {
      enabled: true,
      strength: 80,
      engine: 'deepfilternet3',
    });

    const plan = buildExportPlan(
      {
        title: 'Denoised Master',
        durationMs: 5000,
        videoDenoise: { strength: 40, chromaOnly: true },
        voiceDenoise: { enabled: true, strength: 80, engine: 'deepfilternet3' },
      },
      EXPORT_PRESETS.youtube1080p
    );
    assert.deepEqual(plan.videoDenoise, { uDenoiseStrength: 0.4, uDenoiseChromaOnly: 1 });
    assert.deepEqual(plan.voiceDenoise, {
      enabled: true,
      strength: 80,
      engine: 'deepfilternet3',
    });
  });
});
