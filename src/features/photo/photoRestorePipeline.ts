/**
 * Sequential Auto-Restore Pipeline orchestrator for `/photo`.
 *
 * Exact stage order (skipping any unchecked stage):
 *   1. Scratch Detect + MI-GAN Inpaint (`scratchRepairClient.ts` -> release)
 *   2. GFPGAN v1.4 Face Recovery (reuses existing `faceRestoreClient.ts` -> dispose)
 *   3. SPAN 2× Upscale (reuses existing `upscaleWebClient.ts` + `span_2x_fp16.onnx` -> dispose)
 *   4. DDColor-tiny Colorize (`colorizeClient.ts` — composites chroma over final full-res L -> release)
 *
 * Memory & reliability guarantees:
 *  - Zero top-level ONNX or worker imports (each client is dynamically imported per stage).
 *  - Sequential session disposal: each stage releases its InferenceSession before the next begins.
 *  - Zero duplicate full-res buffers: intermediate canvases are shrunk to 0×0 and released
 *    immediately after the next stage completes.
 *  - Graceful 404 skipping: unavailable models skip cleanly with an inline notice without
 *    breaking GFPGAN or SPAN 2× or mutating the user's canvas if nothing ran.
 *  - Supports live AbortSignal cancellation between stages and between MI-GAN tiles.
 */

export type AutoRestoreStageId = 'scratch' | 'face' | 'upscale' | 'colorize';

export interface AutoRestoreStageSummary {
  stage: AutoRestoreStageId;
  label: string;
  outcome: 'applied' | 'skipped';
  note: string;
}

export interface AutoRestoreOptions {
  enableScratchRepair: boolean;
  enableFaceRestore: boolean;
  enableUpscale2x: boolean;
  enableColorize: boolean;
  scratchSensitivity?: number;
  faceStrength?: number;
  faceEyeCrispness?: number;
  colorizeStrength?: number;
  photoKey: string;
  signal?: AbortSignal;
  onProgress?: (info: {
    stage: AutoRestoreStageId;
    stepIndex: number;
    totalSteps: number;
    message: string;
  }) => void;
}

export interface AutoRestoreResult {
  /** Non-null only when at least one stage actually modified pixels */
  canvas: HTMLCanvasElement | null;
  modified: boolean;
  stages: AutoRestoreStageSummary[];
  statusMessage: string;
  elapsedMs: number;
}

function createAbortError(msg = 'Auto-Restore cancelled'): Error {
  const err = new Error(msg);
  err.name = 'AbortError';
  return err;
}

function releaseCanvas(canvas: HTMLCanvasElement | null, preserve: HTMLCanvasElement): void {
  if (canvas && canvas !== preserve) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Maps Mask Sensitivity (0..100) to balanced 1–2 px morphological dilation for clean scratch edges.
 */
export function dilationFromMaskSensitivity(sensitivity: number): number {
  return sensitivity >= 60 ? 2 : 1;
}

/**
 * Runs the sequential Auto-Restore pipeline on `sourceCanvas`.
 * Never mutates `sourceCanvas` in-place.
 */
export async function runPhotoRestorePipeline(
  sourceCanvas: HTMLCanvasElement,
  options: AutoRestoreOptions,
): Promise<AutoRestoreResult> {
  const t0 = performance.now();
  if (options.signal?.aborted) {
    throw createAbortError();
  }

  // Exact stage order: 1. Scratches -> 2. Faces (GFPGAN) -> 3. Upscale 2x (SPAN) -> 4. Colorize (DDColor)
  const plannedStages: AutoRestoreStageId[] = [];
  if (options.enableScratchRepair) plannedStages.push('scratch');
  if (options.enableFaceRestore) plannedStages.push('face');
  if (options.enableUpscale2x) plannedStages.push('upscale');
  if (options.enableColorize) plannedStages.push('colorize');

  if (plannedStages.length === 0) {
    return {
      canvas: null,
      modified: false,
      stages: [],
      statusMessage: 'Select at least one Auto-Restore stage.',
      elapsedMs: 0,
    };
  }

  let currentCanvas: HTMLCanvasElement = sourceCanvas;
  let modified = false;
  const summaries: AutoRestoreStageSummary[] = [];
  const totalSteps = plannedStages.length;

  try {
    for (let stepIdx = 0; stepIdx < totalSteps; stepIdx += 1) {
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      const stage = plannedStages[stepIdx];

      // ---------------- Stage 1: Scratch Detect + MI-GAN Inpaint ----------------
      if (stage === 'scratch') {
        options.onProgress?.({
          stage,
          stepIndex: stepIdx + 1,
          totalSteps,
          message: 'Detecting scratches…',
        });

        const scratchClient = await import('./scratchRepairClient');
        const sensitivity = options.scratchSensitivity ?? 50;
        try {
          const res = await scratchClient.runAutoScratchRepair(currentCanvas, {
            sensitivity,
            dilationPx: dilationFromMaskSensitivity(sensitivity),
            releaseAfterRun: true,
            returnMask: false,
            signal: options.signal,
            onProgress: (_subStage, _pct, msg) => {
              options.onProgress?.({
                stage,
                stepIndex: stepIdx + 1,
                totalSteps,
                message: msg,
              });
            },
          });

          if (res.status === 'unavailable') {
            summaries.push({
              stage,
              label: 'Fix Scratches',
              outcome: 'skipped',
              note: res.message,
            });
          } else if (res.maskedPixels === 0) {
            releaseCanvas(res.canvas, sourceCanvas);
            summaries.push({
              stage,
              label: 'Fix Scratches',
              outcome: 'skipped',
              note: 'No scratches detected — skipped.',
            });
          } else {
            const prev = currentCanvas;
            currentCanvas = res.canvas;
            releaseCanvas(prev, sourceCanvas);
            modified = true;
            summaries.push({
              stage,
              label: 'Fix Scratches',
              outcome: 'applied',
              note: `Repaired ${res.dirtyTiles}/${res.totalTiles} tiles (${res.coveragePct}% area).`,
            });
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') throw err;
          summaries.push({
            stage,
            label: 'Fix Scratches',
            outcome: 'skipped',
            note: err instanceof Error ? err.message : 'Scratch repair skipped.',
          });
        } finally {
          scratchClient.releaseScratchRepairSession();
        }
      }

      // ---------------- Stage 2: GFPGAN v1.4 Face Recovery ----------------
      if (stage === 'face') {
        options.onProgress?.({
          stage,
          stepIndex: stepIdx + 1,
          totalSteps,
          message: 'Restoring faces…',
        });

        const faceClient = await import('./faceRestoreClient');
        try {
          const res = await faceClient.runFaceRecovery(
            currentCanvas,
            `${options.photoKey}:autorestore:${stepIdx}`,
            {
              strength: options.faceStrength ?? 65,
              eyeCrispness: options.faceEyeCrispness ?? 40,
              signal: options.signal,
              onStatus: (msg) => {
                options.onProgress?.({
                  stage,
                  stepIndex: stepIdx + 1,
                  totalSteps,
                  message: msg.includes('Downloading') ? msg : 'Restoring faces…',
                });
              },
            },
          );

          if (res.detectedFaces === 0) {
            releaseCanvas(res.canvas, sourceCanvas);
            summaries.push({
              stage,
              label: 'Restore Faces',
              outcome: 'skipped',
              note: 'No faces detected — skipped.',
            });
          } else {
            const prev = currentCanvas;
            currentCanvas = res.canvas;
            releaseCanvas(prev, sourceCanvas);
            modified = true;
            summaries.push({
              stage,
              label: 'Restore Faces',
              outcome: 'applied',
              note: `Restored ${res.detectedFaces} ${res.detectedFaces === 1 ? 'face' : 'faces'} (${res.backend.toUpperCase()}).`,
            });
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') throw err;
          summaries.push({
            stage,
            label: 'Restore Faces',
            outcome: 'skipped',
            note: err instanceof Error ? err.message : 'Face recovery skipped.',
          });
        } finally {
          // Release GFPGAN session & worker before starting SPAN 2x
          faceClient.disposeFaceRecoveryWorker();
        }
      }

      // ---------------- Stage 3: SPAN 2× Upscale ----------------
      if (stage === 'upscale') {
        options.onProgress?.({
          stage,
          stepIndex: stepIdx + 1,
          totalSteps,
          message: 'Upscaling 2×…',
        });

        const upscaleClient = await import('./upscaleWebClient');
        try {
          const res = await upscaleClient.upscaleCanvasWithSpan(
            currentCanvas,
            2,
            (p) => {
              options.onProgress?.({
                stage,
                stepIndex: stepIdx + 1,
                totalSteps,
                message: p.stage === 'downloading-model' ? p.message : 'Upscaling 2×…',
              });
            },
            { signal: options.signal },
          );

          const prev = currentCanvas;
          currentCanvas = res.canvas;
          releaseCanvas(prev, sourceCanvas);
          modified = true;
          summaries.push({
            stage,
            label: 'Upscale 2×',
            outcome: 'applied',
            note: `Upscaled 2× to ${res.width}×${res.height} (${res.backend.toUpperCase()}).`,
          });
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') throw err;
          summaries.push({
            stage,
            label: 'Upscale 2×',
            outcome: 'skipped',
            note: 'Upscale 2× model unavailable — skipped.',
          });
        } finally {
          // Release SPAN session & worker before starting DDColor-tiny
          upscaleClient.disposeUpscaleWorker();
        }
      }

      // ---------------- Stage 4: DDColor-tiny Colorize (over final full-res L) ----------------
      if (stage === 'colorize') {
        options.onProgress?.({
          stage,
          stepIndex: stepIdx + 1,
          totalSteps,
          message: 'Compositing color…',
        });

        const colorizeClient = await import('./colorizeClient');
        try {
          const res = await colorizeClient.runPhotoColorize(currentCanvas, {
            intensity: options.colorizeStrength ?? 100,
            vibrance: 50,
            maxDimension: 4096, // Preserve final upscaled resolution when compositing full-res L
            releaseAfterRun: true,
            signal: options.signal,
            onProgress: (_pct, msg) => {
              options.onProgress?.({
                stage,
                stepIndex: stepIdx + 1,
                totalSteps,
                message: msg,
              });
            },
          });

          if (res.status === 'unavailable') {
            summaries.push({
              stage,
              label: 'Colorize',
              outcome: 'skipped',
              note: res.message,
            });
          } else {
            const prev = currentCanvas;
            currentCanvas = res.canvas;
            releaseCanvas(prev, sourceCanvas);
            modified = true;
            summaries.push({
              stage,
              label: 'Colorize',
              outcome: 'applied',
              note: `Colorized via DDColor-tiny (${res.backend.toUpperCase()}).`,
            });
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') throw err;
          summaries.push({
            stage,
            label: 'Colorize',
            outcome: 'skipped',
            note: err instanceof Error ? err.message : 'Colorize skipped.',
          });
        } finally {
          colorizeClient.releaseColorizeSession();
        }
      }
    }
  } catch (err) {
    releaseCanvas(currentCanvas, sourceCanvas);
    throw err;
  }

  const applied = summaries.filter((s) => s.outcome === 'applied');
  const skippedNotes = summaries.filter((s) => s.outcome === 'skipped').map((s) => s.note);

  let statusMessage: string;
  if (applied.length === 0) {
    statusMessage =
      skippedNotes.length > 0
        ? skippedNotes.join(' ')
        : 'No restoration stages applied — canvas untouched.';
  } else if (skippedNotes.length > 0) {
    statusMessage = `Restored (${applied.map((s) => s.label).join(' → ')}). ${skippedNotes.join(' ')}`;
  } else {
    statusMessage = `Auto-Restore complete: ${applied.map((s) => s.label).join(' → ')}.`;
  }

  return {
    canvas: modified ? currentCanvas : null,
    modified,
    stages: summaries,
    statusMessage,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
