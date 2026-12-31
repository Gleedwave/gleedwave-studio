import type { TimeMs, VideoDenoiseSettings, VoiceDenoiseSettings } from '../core/schema.ts';
import { clampCuesToDuration, shiftCues } from '../graphics/captions.ts';
import type { CaptionCue } from '../graphics/captions.ts';
import { estimateFileSizeBytes } from './exportPresets.ts';
import type { ExportPreset } from './exportPresets.ts';

export type CaptionSidecarFormat = 'none' | 'srt' | 'vtt';
export type ExportRangeMode = 'full' | 'inOut';
export type ExportQualityMode = 'fast' | 'hq';

export interface ExportProjectSummary {
  title?: string;
  durationMs: TimeMs;
  inPointMs?: TimeMs | null;
  outPointMs?: TimeMs | null;
  captions?: readonly CaptionCue[];
  videoDenoise?: VideoDenoiseSettings;
  voiceDenoise?: VoiceDenoiseSettings & { engine?: string };
}

export interface ExportPlanOptions {
  /** Export the full timeline or only `[inPointMs, outPointMs]` (default: `'full'`). */
  range?: ExportRangeMode;
  /** Optional explicit range start override in ms (used when `range === 'inOut'`). */
  inMs?: TimeMs;
  /** Optional explicit range end override in ms (used when `range === 'inOut'`). */
  outMs?: TimeMs;
  /** Optional sidecar caption file format (default: `'none'`). */
  captionSidecar?: CaptionSidecarFormat;
  /** Whether to normalize output audio loudness to `targetLufs` (default: true). */
  normalizeAudio?: boolean;
  /** Target integrated loudness in LUFS (defaults to `preset.defaultTargetLufs`). */
  targetLufs?: number;
  /** `'fast'` trades bitrate/encode speed for quicker drafts; `'hq'` targets full master quality. */
  mode?: ExportQualityMode;
  widthOverride?: number;
  heightOverride?: number;
  fpsOverride?: number;
  videoBitrateBpsOverride?: number;
  audioBitrateBpsOverride?: number;
}

export interface ExportPlan {
  readonly preset: ExportPreset;
  readonly mode: ExportQualityMode;
  readonly rangeMode: ExportRangeMode;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly videoCodec: string | null;
  readonly audioCodec: string;
  readonly videoBitrateBps: number;
  readonly audioBitrateBps: number;
  readonly startMs: TimeMs;
  readonly endMs: TimeMs;
  readonly durationMs: TimeMs;
  readonly durationSec: number;
  readonly frameCount: number;
  readonly captionSidecar: CaptionSidecarFormat;
  /** Captions shifted to 0-based export time and clamped to `[0, durationMs]`. */
  readonly captions: CaptionCue[];
  readonly normalizeAudio: boolean;
  readonly targetLufs: number;
  readonly videoDenoise: { uDenoiseStrength: number; uDenoiseChromaOnly: 0 | 1 };
  readonly voiceDenoise: { enabled: boolean; strength: number; engine?: string };
  readonly estimatedBytes: number;
}

export type ExportValidationCode =
  | 'ZERO_DURATION'
  | 'INVALID_DIMENSIONS'
  | 'ODD_H264_DIMENSIONS'
  | 'INVALID_FPS'
  | 'UNSUPPORTED_CODEC'
  | 'EXCESSIVE_BITRATE';

export interface ExportValidationIssue {
  code: ExportValidationCode;
  field: string;
  message: string;
}

export interface ExportValidationResult {
  valid: boolean;
  errors: ExportValidationIssue[];
}

export interface ValidateExportPlanOptions {
  /** Optional list of codec strings supported by the current runtime/encoder. */
  supportedCodecs?: readonly string[];
  /** Maximum allowed video bitrate in bps (default: 150 Mbps). */
  maxVideoBitrateBps?: number;
  /** Maximum allowed audio bitrate in bps (default: 10 Mbps). */
  maxAudioBitrateBps?: number;
}

const FAST_MODE_BITRATE_SCALE = 0.75;
const DEFAULT_MAX_VIDEO_BITRATE_BPS = 150_000_000;
const DEFAULT_MAX_AUDIO_BITRATE_BPS = 10_000_000;

function clampRange(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

/**
 * Builds a deterministic render plan from project metadata, an `ExportPreset`,
 * and user export options.
 */
export function buildExportPlan(
  project: ExportProjectSummary,
  preset: ExportPreset,
  options: ExportPlanOptions = {}
): ExportPlan {
  const mode: ExportQualityMode = options.mode ?? 'hq';
  const rangeMode: ExportRangeMode = options.range ?? 'full';
  const totalDurationMs = Math.max(0, Number.isFinite(project.durationMs) ? project.durationMs : 0);

  let startMs = 0;
  let endMs = totalDurationMs;

  if (rangeMode === 'inOut') {
    const rawIn = options.inMs ?? project.inPointMs ?? 0;
    const rawOut = options.outMs ?? project.outPointMs ?? totalDurationMs;
    startMs = clampRange(rawIn, 0, totalDurationMs);
    endMs = clampRange(rawOut, 0, totalDurationMs);
  }

  const durationMs = Math.max(0, endMs - startMs);
  const durationSec = durationMs / 1000;

  const isVideo = preset.videoCodec !== null;
  const width = isVideo ? (options.widthOverride ?? preset.width) : 0;
  const height = isVideo ? (options.heightOverride ?? preset.height) : 0;
  const fps = isVideo ? (options.fpsOverride ?? preset.fps) : 0;
  const frameCount = isVideo && fps > 0 ? Math.max(0, Math.round(durationSec * fps)) : 0;

  const bitrateScale = mode === 'fast' ? FAST_MODE_BITRATE_SCALE : 1;
  const videoBitrateBps = isVideo
    ? Math.round(options.videoBitrateBpsOverride ?? preset.videoBitrateBps * bitrateScale)
    : 0;
  const audioBitrateBps = Math.round(options.audioBitrateBpsOverride ?? preset.audioBitrateBps);

  const captionSidecar: CaptionSidecarFormat = options.captionSidecar ?? 'none';
  const rawCaptions = project.captions ?? [];
  const captions =
    captionSidecar !== 'none' && rawCaptions.length > 0 && durationMs > 0
      ? clampCuesToDuration(shiftCues(rawCaptions, -startMs), durationMs)
      : [];

  const normalizeAudio = options.normalizeAudio ?? true;
  const targetLufs = options.targetLufs ?? preset.defaultTargetLufs;

  const effectivePreset: ExportPreset = {
    ...preset,
    width,
    height,
    fps,
    videoBitrateBps,
    audioBitrateBps,
  };
  const estimatedBytes = estimateFileSizeBytes(effectivePreset, durationSec);

  const rawVideoDenoise = project.videoDenoise ?? { strength: 0, chromaOnly: false };
  const videoDenoise = {
    uDenoiseStrength: clampRange(rawVideoDenoise.strength, 0, 100) / 100,
    uDenoiseChromaOnly: (rawVideoDenoise.chromaOnly ? 1 : 0) as 0 | 1,
  };
  const rawVoiceDenoise = project.voiceDenoise ?? { enabled: false, strength: 75 };
  const voiceDenoise = {
    enabled: Boolean(rawVoiceDenoise.enabled),
    strength: clampRange(rawVoiceDenoise.strength, 0, 100),
    ...(rawVoiceDenoise.engine ? { engine: rawVoiceDenoise.engine } : {}),
  };

  return {
    preset,
    mode,
    rangeMode,
    width,
    height,
    fps,
    videoCodec: preset.videoCodec,
    audioCodec: preset.audioCodec,
    videoBitrateBps,
    audioBitrateBps,
    startMs,
    endMs,
    durationMs,
    durationSec,
    frameCount,
    captionSidecar,
    captions,
    normalizeAudio,
    targetLufs,
    videoDenoise,
    voiceDenoise,
    estimatedBytes,
  };
}

/**
 * Validates an `ExportPlan` before encoding starts, catching zero duration,
 * invalid or odd H.264 dimensions, invalid fps, unsupported codecs, or
 * excessive bitrates.
 */
export function validateExportPlan(
  plan: ExportPlan,
  options: ValidateExportPlanOptions = {}
): ExportValidationResult {
  const errors: ExportValidationIssue[] = [];
  const maxVideoBitrateBps = options.maxVideoBitrateBps ?? DEFAULT_MAX_VIDEO_BITRATE_BPS;
  const maxAudioBitrateBps = options.maxAudioBitrateBps ?? DEFAULT_MAX_AUDIO_BITRATE_BPS;

  if (!Number.isFinite(plan.durationMs) || plan.durationMs <= 0) {
    errors.push({
      code: 'ZERO_DURATION',
      field: 'durationMs',
      message: 'Export range has zero duration (check timeline length or in/out points).',
    });
  }

  if (plan.videoCodec !== null) {
    if (
      !Number.isFinite(plan.width) ||
      !Number.isFinite(plan.height) ||
      plan.width <= 0 ||
      plan.height <= 0
    ) {
      errors.push({
        code: 'INVALID_DIMENSIONS',
        field: 'dimensions',
        message: `Invalid video dimensions: ${plan.width}x${plan.height}.`,
      });
    } else if (
      plan.videoCodec.startsWith('avc1') &&
      (plan.width % 2 !== 0 || plan.height % 2 !== 0)
    ) {
      errors.push({
        code: 'ODD_H264_DIMENSIONS',
        field: 'dimensions',
        message: `H.264 (${plan.videoCodec}) requires even width and height, got ${plan.width}x${plan.height}.`,
      });
    }

    if (!Number.isFinite(plan.fps) || plan.fps <= 0) {
      errors.push({
        code: 'INVALID_FPS',
        field: 'fps',
        message: `Invalid frame rate: ${plan.fps}.`,
      });
    }

    if (!Number.isFinite(plan.videoBitrateBps) || plan.videoBitrateBps > maxVideoBitrateBps) {
      errors.push({
        code: 'EXCESSIVE_BITRATE',
        field: 'videoBitrateBps',
        message: `Video bitrate (${plan.videoBitrateBps} bps) exceeds maximum (${maxVideoBitrateBps} bps).`,
      });
    }
  }

  if (!Number.isFinite(plan.audioBitrateBps) || plan.audioBitrateBps > maxAudioBitrateBps) {
    errors.push({
      code: 'EXCESSIVE_BITRATE',
      field: 'audioBitrateBps',
      message: `Audio bitrate (${plan.audioBitrateBps} bps) exceeds maximum (${maxAudioBitrateBps} bps).`,
    });
  }

  if (options.supportedCodecs !== undefined) {
    const supported = new Set(options.supportedCodecs);
    if (plan.videoCodec !== null && !supported.has(plan.videoCodec)) {
      errors.push({
        code: 'UNSUPPORTED_CODEC',
        field: 'videoCodec',
        message: `Video codec "${plan.videoCodec}" is not supported by the current encoder.`,
      });
    }
    if (!supported.has(plan.audioCodec)) {
      errors.push({
        code: 'UNSUPPORTED_CODEC',
        field: 'audioCodec',
        message: `Audio codec "${plan.audioCodec}" is not supported by the current encoder.`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
