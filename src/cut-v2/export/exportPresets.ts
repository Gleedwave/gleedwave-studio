import { LOUDNESS_TARGETS } from '../audio/lufsMeter.ts';

export type ExportPresetId =
  | 'youtube1080p'
  | 'youtube4k'
  | 'reels9x16'
  | 'social1x1'
  | 'webmDraft'
  | 'audioOnly';

export type ExportContainer = 'mp4' | 'webm' | 'wav';

export interface ExportPreset {
  readonly id: ExportPresetId;
  readonly label: string;
  readonly description: string;
  readonly container: ExportContainer;
  readonly mimeType: string;
  readonly fileExtension: string;
  /** Output video width in pixels (0 for audio-only presets). */
  readonly width: number;
  /** Output video height in pixels (0 for audio-only presets). */
  readonly height: number;
  /** Output video frame rate in fps (0 for audio-only presets). */
  readonly fps: number;
  /** WebCodecs video codec string (e.g. `avc1.640028`, `vp09.00.31.08`), or `null` for audio-only. */
  readonly videoCodec: string | null;
  /** WebCodecs/container audio codec string (`mp4a.40.2`, `opus`, `pcm`). */
  readonly audioCodec: string;
  /** Target video bitrate in bits per second (0 for audio-only). */
  readonly videoBitrateBps: number;
  /** Target audio bitrate in bits per second. */
  readonly audioBitrateBps: number;
  readonly audioSampleRate: number;
  readonly audioChannels: number;
  readonly defaultTargetLufs: number;
}

export const EXPORT_PRESETS: Readonly<Record<ExportPresetId, ExportPreset>> = {
  youtube1080p: {
    id: 'youtube1080p',
    label: 'YouTube 1080p',
    description: 'Full HD 16:9 H.264 MP4 optimized for YouTube and web streaming',
    container: 'mp4',
    mimeType: 'video/mp4',
    fileExtension: 'mp4',
    width: 1920,
    height: 1080,
    fps: 30,
    videoCodec: 'avc1.640028',
    audioCodec: 'mp4a.40.2',
    videoBitrateBps: 12_000_000,
    audioBitrateBps: 192_000,
    audioSampleRate: 48_000,
    audioChannels: 2,
    defaultTargetLufs: LOUDNESS_TARGETS.youtube,
  },
  youtube4k: {
    id: 'youtube4k',
    label: 'YouTube 4K UHD',
    description: 'Ultra HD 2160p 16:9 H.264 MP4 high-bitrate master',
    container: 'mp4',
    mimeType: 'video/mp4',
    fileExtension: 'mp4',
    width: 3840,
    height: 2160,
    fps: 30,
    videoCodec: 'avc1.640033',
    audioCodec: 'mp4a.40.2',
    videoBitrateBps: 40_000_000,
    audioBitrateBps: 256_000,
    audioSampleRate: 48_000,
    audioChannels: 2,
    defaultTargetLufs: LOUDNESS_TARGETS.youtube,
  },
  reels9x16: {
    id: 'reels9x16',
    label: 'Reels / Shorts 9:16',
    description: 'Vertical 1080x1920 H.264 MP4 for Reels, TikTok, and YouTube Shorts',
    container: 'mp4',
    mimeType: 'video/mp4',
    fileExtension: 'mp4',
    width: 1080,
    height: 1920,
    fps: 30,
    videoCodec: 'avc1.640028',
    audioCodec: 'mp4a.40.2',
    videoBitrateBps: 10_000_000,
    audioBitrateBps: 192_000,
    audioSampleRate: 48_000,
    audioChannels: 2,
    defaultTargetLufs: LOUDNESS_TARGETS.youtube,
  },
  social1x1: {
    id: 'social1x1',
    label: 'Social Square 1:1',
    description: 'Square 1080x1080 H.264 MP4 for social feeds',
    container: 'mp4',
    mimeType: 'video/mp4',
    fileExtension: 'mp4',
    width: 1080,
    height: 1080,
    fps: 30,
    videoCodec: 'avc1.640028',
    audioCodec: 'mp4a.40.2',
    videoBitrateBps: 8_000_000,
    audioBitrateBps: 192_000,
    audioSampleRate: 48_000,
    audioChannels: 2,
    defaultTargetLufs: LOUDNESS_TARGETS.youtube,
  },
  webmDraft: {
    id: 'webmDraft',
    label: 'WebM Review Draft',
    description: 'Lightweight 720p VP9 + Opus WebM for fast review shares',
    container: 'webm',
    mimeType: 'video/webm',
    fileExtension: 'webm',
    width: 1280,
    height: 720,
    fps: 30,
    videoCodec: 'vp09.00.31.08',
    audioCodec: 'opus',
    videoBitrateBps: 3_500_000,
    audioBitrateBps: 128_000,
    audioSampleRate: 48_000,
    audioChannels: 2,
    defaultTargetLufs: LOUDNESS_TARGETS.youtube,
  },
  audioOnly: {
    id: 'audioOnly',
    label: 'Audio Only (WAV)',
    description: 'Uncompressed 48 kHz 16-bit stereo PCM WAV for podcasts and stems',
    container: 'wav',
    mimeType: 'audio/wav',
    fileExtension: 'wav',
    width: 0,
    height: 0,
    fps: 0,
    videoCodec: null,
    audioCodec: 'pcm',
    videoBitrateBps: 0,
    audioBitrateBps: 1_536_000, // 48000 Hz * 2 ch * 16 bits
    audioSampleRate: 48_000,
    audioChannels: 2,
    defaultTargetLufs: LOUDNESS_TARGETS.podcast,
  },
};

const WAV_HEADER_BYTES = 44;
const CONTAINER_OVERHEAD_RATIO = 1.01;

/**
 * Estimates final output file size in bytes from preset bitrates and duration.
 */
export function estimateFileSizeBytes(preset: ExportPreset, durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  const totalBitrateBps = Math.max(0, preset.videoBitrateBps) + Math.max(0, preset.audioBitrateBps);
  const rawPayloadBytes = (totalBitrateBps / 8) * durationSec;

  if (preset.container === 'wav') {
    return Math.round(rawPayloadBytes + WAV_HEADER_BYTES);
  }
  return Math.round(rawPayloadBytes * CONTAINER_OVERHEAD_RATIO);
}
