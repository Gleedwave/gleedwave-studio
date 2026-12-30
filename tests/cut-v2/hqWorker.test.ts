import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  createHqWorkerClient,
  HqWorkerDisabledError,
  HqWorkerRequestError,
} from '../../src/cut-v2/media/hqWorkerClient.ts';
import type {
  HqCancelResult,
  HqJobRequest,
  HqJobResult,
  HqJobType,
} from '../../src/cut-v2/media/hqWorkerClient.ts';

interface CapturedCall {
  url: string;
  init?: RequestInit;
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('hqWorkerClient', () => {
  describe('disabled-mode guards (free client-side path)', () => {
    it('defaults to disabled when baseUrl is omitted, null, or whitespace and makes zero fetch calls', async () => {
      let fetchCalls = 0;
      let tokenCalls = 0;
      const mockFetch: typeof fetch = async () => {
        fetchCalls += 1;
        return makeJsonResponse({});
      };

      for (const baseUrl of [undefined, null, '', '   ']) {
        const client = createHqWorkerClient({
          baseUrl,
          getAuthToken: () => {
            tokenCalls += 1;
            return 'should-not-be-used';
          },
          fetchImpl: mockFetch,
        });

        assert.equal(client.enabled, false);
        assert.equal(client.baseUrl, null);

        await assert.rejects(
          () =>
            client.submitJob({
              jobType: 'upscale-seedvr2',
              sourceUrl: 'https://cdn.example.com/clip.mp4',
            }),
          HqWorkerDisabledError,
        );
        await assert.rejects(() => client.getJobStatus('job-123'), HqWorkerDisabledError);
        await assert.rejects(() => client.cancelJob('job-123'), HqWorkerDisabledError);
      }

      assert.equal(fetchCalls, 0);
      assert.equal(tokenCalls, 0);
    });
  });

  describe('request payload formatting & auth headers', () => {
    it('normalizes baseUrl, attaches Bearer + Idempotency-Key headers, and serializes request payload', async () => {
      const calls: CapturedCall[] = [];
      const mockResult: HqJobResult = {
        jobId: 'job_seedvr2_01',
        jobType: 'upscale-seedvr2',
        status: 'queued',
        progress: 0,
        createdAt: '2026-12-30T17:00:00.000Z',
        updatedAt: '2026-12-30T17:00:00.000Z',
      };

      const mockFetch: typeof fetch = async (input, init) => {
        calls.push({ url: String(input), init });
        return makeJsonResponse(mockResult, 202);
      };

      const client = createHqWorkerClient({
        baseUrl: 'https://hq.studio.gleedwave.ai///',
        getAuthToken: async () => 'tok_live_abc123',
        fetchImpl: mockFetch,
      });

      assert.equal(client.enabled, true);
      assert.equal(client.baseUrl, 'https://hq.studio.gleedwave.ai');

      const req: HqJobRequest = {
        jobType: 'upscale-seedvr2',
        sourceUrl: '  https://r2.gleedwave.ai/raw/scene-01.mp4  ',
        clipId: 'v1-clip-1',
        scaleFactor: 4,
        targetFps: 60,
        idempotencyKey: 'idem-001',
        metadata: { project: 'promo', hdr: false },
      };

      const result = await client.submitJob(req);
      assert.deepEqual(result, mockResult);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'https://hq.studio.gleedwave.ai/v1/hq/jobs');
      assert.equal(calls[0].init?.method, 'POST');

      const headers = calls[0].init?.headers as Record<string, string>;
      assert.equal(headers['Content-Type'], 'application/json');
      assert.equal(headers.Accept, 'application/json');
      assert.equal(headers.Authorization, 'Bearer tok_live_abc123');
      assert.equal(headers['Idempotency-Key'], 'idem-001');

      const parsedBody = JSON.parse(String(calls[0].init?.body)) as HqJobRequest;
      assert.deepEqual(parsedBody, {
        jobType: 'upscale-seedvr2',
        sourceUrl: 'https://r2.gleedwave.ai/raw/scene-01.mp4',
        clipId: 'v1-clip-1',
        scaleFactor: 4,
        targetFps: 60,
        idempotencyKey: 'idem-001',
        metadata: { project: 'promo', hdr: false },
      });
    });

    it('supports all HqJobType variants including roto-sam21 prompts and omits empty auth token', async () => {
      const capturedBodies: HqJobRequest[] = [];
      const capturedHeaders: Array<Record<string, string>> = [];

      const mockFetch: typeof fetch = async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as HqJobRequest;
        capturedBodies.push(body);
        capturedHeaders.push((init?.headers as Record<string, string>) ?? {});
        return makeJsonResponse({
          jobId: `job_${body.jobType}`,
          jobType: body.jobType,
          status: 'queued',
          progress: 0,
          createdAt: '2026-12-30T17:00:00.000Z',
          updatedAt: '2026-12-30T17:00:00.000Z',
        } satisfies HqJobResult);
      };

      const client = createHqWorkerClient({
        baseUrl: 'https://hq.studio.gleedwave.ai',
        getAuthToken: () => '   ',
        fetchImpl: mockFetch,
      });

      const jobTypes: HqJobType[] = ['upscale-seedvr2', 'upscale-flashvsr', 'roto-sam21'];
      for (const jobType of jobTypes) {
        await client.submitJob({
          jobType,
          sourceUrl: 'https://r2.gleedwave.ai/input.mp4',
          ...(jobType === 'roto-sam21'
            ? {
                rotoPrompts: [{ frameMs: 1200, x: 0.45, y: 0.52, label: 'foreground' }],
              }
            : { scaleFactor: 2 }),
        });
      }

      assert.equal(capturedBodies.length, 3);
      assert.equal(capturedBodies[1].jobType, 'upscale-flashvsr');
      assert.equal(capturedBodies[1].scaleFactor, 2);
      assert.equal(capturedBodies[2].jobType, 'roto-sam21');
      assert.deepEqual(capturedBodies[2].rotoPrompts, [
        { frameMs: 1200, x: 0.45, y: 0.52, label: 'foreground' },
      ]);
      for (const h of capturedHeaders) {
        assert.equal('Authorization' in h, false);
      }
    });
  });

  describe('status transitions, cancellation, and error handling', () => {
    it('tracks queued -> running -> completed transitions via getJobStatus', async () => {
      const sequence: HqJobResult[] = [
        {
          jobId: 'job/42',
          jobType: 'upscale-flashvsr',
          status: 'queued',
          progress: 0,
          createdAt: '2026-12-30T17:00:00.000Z',
          updatedAt: '2026-12-30T17:00:01.000Z',
        },
        {
          jobId: 'job/42',
          jobType: 'upscale-flashvsr',
          status: 'running',
          progress: 58,
          etaMs: 4200,
          createdAt: '2026-12-30T17:00:00.000Z',
          updatedAt: '2026-12-30T17:00:05.000Z',
        },
        {
          jobId: 'job/42',
          jobType: 'upscale-flashvsr',
          status: 'completed',
          progress: 100,
          outputUrl: 'https://r2.gleedwave.ai/out/job_42_4k.mp4',
          createdAt: '2026-12-30T17:00:00.000Z',
          updatedAt: '2026-12-30T17:00:10.000Z',
        },
      ];
      let idx = 0;
      const urls: string[] = [];

      const mockFetch: typeof fetch = async (input) => {
        urls.push(String(input));
        return makeJsonResponse(sequence[idx++]);
      };

      const client = createHqWorkerClient({
        baseUrl: 'https://hq.studio.gleedwave.ai',
        fetchImpl: mockFetch,
      });

      const s1 = await client.getJobStatus('job/42');
      const s2 = await client.getJobStatus('job/42');
      const s3 = await client.getJobStatus('job/42');

      assert.equal(s1.status, 'queued');
      assert.equal(s2.status, 'running');
      assert.equal(s2.progress, 58);
      assert.equal(s3.status, 'completed');
      assert.equal(s3.outputUrl, 'https://r2.gleedwave.ai/out/job_42_4k.mp4');
      assert.equal(urls[0], 'https://hq.studio.gleedwave.ai/v1/hq/jobs/job%2F42');
    });

    it('handles failed status, cancelJob(), and HTTP error responses', async () => {
      const calls: CapturedCall[] = [];
      let callIndex = 0;

      const mockFetch: typeof fetch = async (input, init) => {
        calls.push({ url: String(input), init });
        const step = callIndex++;
        if (step === 0) {
          return makeJsonResponse({
            jobId: 'job_fail',
            jobType: 'roto-sam21',
            status: 'failed',
            progress: 35,
            error: 'GPU OOM on 8K frame',
            createdAt: '2026-12-30T17:00:00.000Z',
            updatedAt: '2026-12-30T17:00:08.000Z',
          } satisfies HqJobResult);
        }
        if (step === 1) {
          return makeJsonResponse({
            jobId: 'job_cancel',
            canceled: true,
            status: 'failed',
          } satisfies HqCancelResult);
        }
        return new Response('Rate limit exceeded', { status: 429 });
      };

      const client = createHqWorkerClient({
        baseUrl: 'https://hq.studio.gleedwave.ai',
        fetchImpl: mockFetch,
      });

      const failed = await client.getJobStatus('job_fail');
      assert.equal(failed.status, 'failed');
      assert.equal(failed.error, 'GPU OOM on 8K frame');

      const canceled = await client.cancelJob('job_cancel');
      assert.equal(canceled.canceled, true);
      assert.equal(calls[1].url, 'https://hq.studio.gleedwave.ai/v1/hq/jobs/job_cancel/cancel');
      assert.equal(calls[1].init?.method, 'POST');

      await assert.rejects(
        () =>
          client.submitJob({
            jobType: 'upscale-seedvr2',
            sourceUrl: 'https://r2.gleedwave.ai/clip.mp4',
          }),
        (err: unknown) => {
          assert.ok(err instanceof HqWorkerRequestError);
          assert.equal(err.status, 429);
          assert.equal(err.responseBody, 'Rate limit exceeded');
          return true;
        },
      );
    });
  });
});
