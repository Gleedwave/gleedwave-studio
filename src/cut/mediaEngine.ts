/**
 * Hardware-Accelerated WebCodecs Media Engine (`mediabunny` + lazy `ffmpeg.wasm` fallback)
 * for Gleedwave Cut (`studio.gleedwave.ai/cut`).
 *
 * - 100% browser-native, zero backend calls, zero external CDNs.
 * - Dynamically imports `mediabunny` (MPL-2.0) on demand so it stays out of the initial
 *   page load bundle.
 * - Keeps `ffmpeg.wasm` strictly behind a lazy dynamic import so it only loads when
 *   WebCodecs lacks support or encounters an exotic codec/container (e.g. GIF).
 * - Streams metadata, filmstrips, audio waveforms, and scrub frames directly over local
 *   `File`/`Blob` handles via `BlobSource` without loading whole videos into memory.
 * - Routes MP4, MOV, WebM, MKV, MP3, FLAC, and WAV reads/writes/transcodes through
 *   hardware-accelerated WebCodecs + `mediabunny`.
 */

import type { FFmpeg } from '@ffmpeg/ffmpeg';
import {
  compositingStack,
  isLaneVisible,
  laneClips,
  resolveLanes,
  type LaneClipSets,
  type LayerVisibility,
} from './compositing';
import { GpuBlendCompositor, type CompositorBackend } from './compositorShaders';
import { buildLiveGradeCss } from './colorUtils';
import {
  evaluateAudioClipVolumeAtTime,
  evaluateClipMotionAtTime,
  evaluateSpeedRamp,
} from './keyframeEngine';
import { evaluateEasedFade } from './keyframeEasing';
import {
  collectDialogueIntervals,
  evaluateDuckingGainAtTime,
} from './openReelEngines';
import { drawOverlayClip, loadOverlayImage } from './overlayRender';
import type { CaptionCue, CaptionStyle } from './srtUtils';
import { drawTextClip, ensureClipFontLoaded, textScaleForWidth } from './textEngine';
import {
  type AudioChannelState,
  type AudioClip,
  type DeliverSettings,
  type ExportFormatId,
  type ExtraTrack,
  type LaneId,
  type MediaAsset,
  type OverlayClip,
  type ReframeMode,
  type TextClip,
  type VideoClip,
} from './types';

/* ============================================================================
 * 1. LAZY MODULE LOADERS (OUT OF INITIAL PAGE LOAD BUNDLE)
 * ============================================================================ */

type MediaBunnyModule = typeof import('mediabunny');
type FfmpegExportModule = typeof import('./ffmpegExport');

let mediaBunnyPromise: Promise<MediaBunnyModule> | null = null;
let ffmpegExportPromise: Promise<FfmpegExportModule> | null = null;

/** Lazily imports `mediabunny` only when `/cut` performs a media operation. */
export function loadMediaBunny(): Promise<MediaBunnyModule> {
  if (!mediaBunnyPromise) {
    mediaBunnyPromise = import('mediabunny');
  }
  return mediaBunnyPromise;
}

/** Lazily imports the self-hosted `ffmpeg.wasm` fallback only when needed. */
export function loadFfmpegFallbackModule(): Promise<FfmpegExportModule> {
  if (!ffmpegExportPromise) {
    ffmpegExportPromise = import('./ffmpegExport');
  }
  return ffmpegExportPromise;
}

/* ============================================================================
 * 2. FEATURE DETECTION (VideoDecoder / VideoEncoder / AudioDecoder / AudioEncoder)
 * ============================================================================ */

export type MediaEngineMode = 'webcodecs' | 'ffmpeg';
export type MediaEngineStatusLabel = 'Hardware WebCodecs' | 'Compatibility Mode';

export interface MediaEngineCapabilities {
  supported: boolean;
  videoDecoder: boolean;
  videoEncoder: boolean;
  audioDecoder: boolean;
  audioEncoder: boolean;
  hardwareH264: boolean;
  hardwareVp9: boolean;
  engineMode: MediaEngineMode;
  /** Subtle status label displayed during export and in the Export modal. */
  statusLabel: MediaEngineStatusLabel;
  /** Legacy badge text preserved for existing UI callers. */
  engineBadge: 'Hardware: WebCodecs' | 'Fallback: FFmpeg WASM';
  label: string;
}

let cachedEngineCaps: MediaEngineCapabilities | null = null;

export function getWebCodecsFeatureSupport(): {
  videoDecoder: boolean;
  videoEncoder: boolean;
  audioDecoder: boolean;
  audioEncoder: boolean;
  supported: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      videoDecoder: false,
      videoEncoder: false,
      audioDecoder: false,
      audioEncoder: false,
      supported: false,
    };
  }
  const w = window as unknown as Record<string, unknown>;
  const videoDecoder = typeof w.VideoDecoder === 'function';
  const videoEncoder = typeof w.VideoEncoder === 'function';
  const audioDecoder = typeof w.AudioDecoder === 'function';
  const audioEncoder = typeof w.AudioEncoder === 'function';
  return {
    videoDecoder,
    videoEncoder,
    audioDecoder,
    audioEncoder,
    supported: videoDecoder && videoEncoder,
  };
}

/**
 * Probes browser WebCodecs APIs (`VideoDecoder`, `VideoEncoder`, `AudioDecoder`,
 * `AudioEncoder`) and hardware H.264 / VP9 availability once per session.
 */
export async function detectMediaEngineCapabilities(): Promise<MediaEngineCapabilities> {
  if (cachedEngineCaps) return cachedEngineCaps;
  const sync = getWebCodecsFeatureSupport();
  let hardwareH264 = false;
  let hardwareVp9 = false;

  if (sync.videoEncoder) {
    const VideoEncoderCtor = (
      window as unknown as {
        VideoEncoder: {
          isConfigSupported: (cfg: Record<string, unknown>) => Promise<{ supported?: boolean }>;
        };
      }
    ).VideoEncoder;

    try {
      const h264 = await VideoEncoderCtor.isConfigSupported({
        codec: 'avc1.42001f',
        width: 1280,
        height: 720,
        bitrate: 4_000_000,
        framerate: 30,
        hardwareAcceleration: 'prefer-hardware',
      });
      hardwareH264 = Boolean(h264?.supported);
    } catch {
      hardwareH264 = false;
    }

    try {
      const vp9 = await VideoEncoderCtor.isConfigSupported({
        codec: 'vp09.00.10.08',
        width: 1280,
        height: 720,
        bitrate: 4_000_000,
        framerate: 30,
        hardwareAcceleration: 'prefer-hardware',
      });
      hardwareVp9 = Boolean(vp9?.supported);
    } catch {
      hardwareVp9 = false;
    }
  }

  const canUseWebCodecs = sync.supported;
  const engineMode: MediaEngineMode = canUseWebCodecs ? 'webcodecs' : 'ffmpeg';
  const statusLabel: MediaEngineStatusLabel = canUseWebCodecs
    ? 'Hardware WebCodecs'
    : 'Compatibility Mode';
  const engineBadge: 'Hardware: WebCodecs' | 'Fallback: FFmpeg WASM' = canUseWebCodecs
    ? 'Hardware: WebCodecs'
    : 'Fallback: FFmpeg WASM';

  const label = canUseWebCodecs
    ? hardwareH264
      ? 'Hardware WebCodecs · MediaBunny (H.264 / VP9)'
      : 'Hardware WebCodecs · MediaBunny'
    : 'Compatibility Mode · FFmpeg.wasm';

  cachedEngineCaps = {
    ...sync,
    hardwareH264,
    hardwareVp9,
    engineMode,
    statusLabel,
    engineBadge,
    label,
  };
  return cachedEngineCaps;
}

export const MEDIABUNNY_SUPPORTED_FORMATS: readonly ExportFormatId[] = [
  'mp4',
  'mov',
  'webm',
  'mkv',
  'mp3',
  'flac',
  'wav',
] as const;

export function isStandardMediaBunnyFormat(fmt: ExportFormatId): boolean {
  return MEDIABUNNY_SUPPORTED_FORMATS.includes(fmt);
}

export function canUseWebCodecsForSettings(settings: DeliverSettings): boolean {
  const sync = getWebCodecsFeatureSupport();
  const fmt: ExportFormatId =
    settings.format ?? (settings.presetId === 'wav-audio' ? 'wav' : 'mp4');
  if (settings.presetId === 'fast-copy') return false;
  if (fmt === 'gif') return false;
  if (fmt === 'wav' || fmt === 'flac' || fmt === 'mp3') {
    // WAV PCM writes directly via MediaBunny without AudioEncoder; MP3/FLAC check AudioEncoder
    return fmt === 'wav' || sync.audioEncoder;
  }
  return sync.videoEncoder && isStandardMediaBunnyFormat(fmt);
}

/* ============================================================================
 * 3. STREAMING DEMUXING, METADATA, FILMSTRIPS & WAVEFORMS (BlobSource)
 * ============================================================================ */

export interface ProbedAudioTrackInfo {
  id: number;
  codec: string | null;
  channels: number;
  sampleRate: number;
  canDecode: boolean;
}

export interface ProbedMediaMetadata {
  container: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string | null;
  audioTracks: ProbedAudioTrackInfo[];
  hasVideo: boolean;
  hasAudio: boolean;
  canDecodeVideo: boolean;
  canDecodeAudio: boolean;
  usedMediaBunny: boolean;
}

function formatCodecDisplay(
  videoCodec: string | null,
  audioCodec: string | null,
  container: string,
): string {
  const vMap: Record<string, string> = {
    avc: 'H.264',
    hevc: 'H.265/HEVC',
    vp9: 'VP9',
    vp8: 'VP8',
    av1: 'AV1',
    prores: 'ProRes',
  };
  const aMap: Record<string, string> = {
    aac: 'AAC',
    opus: 'Opus',
    mp3: 'MP3',
    flac: 'FLAC',
    vorbis: 'Vorbis',
    'pcm-s16': 'PCM WAV',
    'pcm-s24': 'PCM 24-bit',
    'pcm-f32': 'PCM Float',
  };
  const cLabel = container.toUpperCase();
  if (videoCodec) {
    const v = vMap[videoCodec] ?? videoCodec.toUpperCase();
    return cLabel ? `${v}/${cLabel}` : v;
  }
  if (audioCodec) {
    return aMap[audioCodec] ?? audioCodec.toUpperCase();
  }
  return cLabel || 'Media';
}

/**
 * Demuxes container headers and extracts duration, resolution, frame rate, and
 * audio track descriptors directly over a local `File`/`Blob` handle via
 * `mediabunny` `BlobSource` (zero full-file memory copy).
 */
export async function probeMediaWithMediaBunny(
  blob: Blob,
): Promise<(ProbedMediaMetadata & { codecLabel: string }) | null> {
  if (!blob || blob.size === 0) return null;
  try {
    const mb = await loadMediaBunny();
    const input = new mb.Input({
      source: new mb.BlobSource(blob),
      formats: mb.ALL_FORMATS,
    });
    try {
      const format = await input.getFormat();
      const container = format.name || 'media';
      const [metaDur, videoTrack, audioTracksRaw] = await Promise.all([
        input.getDurationFromMetadata().catch(() => null),
        input.getPrimaryVideoTrack().catch(() => null),
        input.getAudioTracks().catch(() => []),
      ]);

      let duration =
        metaDur != null && Number.isFinite(metaDur) && metaDur > 0.05 ? metaDur : 0;
      if (duration <= 0.05) {
        const computed = await input.computeDuration().catch(() => 0);
        if (Number.isFinite(computed) && computed > 0.05) duration = computed;
      }

      let width = 0;
      let height = 0;
      let fps = 0;
      let videoCodec: string | null = null;
      let canDecodeVideo = false;

      if (videoTrack) {
        const [dw, dh, vc, dec] = await Promise.all([
          videoTrack.getDisplayWidth().catch(() => 0),
          videoTrack.getDisplayHeight().catch(() => 0),
          videoTrack.getCodec().catch(() => null),
          videoTrack.canDecode().catch(() => false),
        ]);
        width = dw || 0;
        height = dh || 0;
        videoCodec = vc ?? null;
        canDecodeVideo = dec;

        try {
          const metrics = await videoTrack.computeFrameRateMetrics({ targetPacketCount: 64 });
          const rawFps = metrics.bestGuessFrameRate || metrics.averageFrameRate || 30;
          fps = Number.isFinite(rawFps) && rawFps > 1 && rawFps <= 240 ? Math.round(rawFps * 100) / 100 : 30;
        } catch {
          try {
            const stats = await videoTrack.computePacketStats(64);
            const avg = stats.averagePacketRate;
            fps = Number.isFinite(avg) && avg > 1 && avg <= 240 ? Math.round(avg * 100) / 100 : 30;
          } catch {
            fps = 30;
          }
        }
      }

      const audioTracks: ProbedAudioTrackInfo[] = [];
      for (const at of audioTracksRaw) {
        const [ac, ch, sr, dec] = await Promise.all([
          at.getCodec().catch(() => null),
          at.getNumberOfChannels().catch(() => 2),
          at.getSampleRate().catch(() => 48000),
          at.canDecode().catch(() => false),
        ]);
        audioTracks.push({
          id: at.id,
          codec: ac ?? null,
          channels: ch || 2,
          sampleRate: sr || 48000,
          canDecode: dec,
        });
      }

      const primaryAudioCodec = audioTracks[0]?.codec ?? null;
      const canDecodeAudio = audioTracks.some((t) => t.canDecode);
      const codecLabel = formatCodecDisplay(videoCodec, primaryAudioCodec, container);

      return {
        container,
        duration: duration > 0.05 ? duration : 4,
        width,
        height,
        fps,
        videoCodec,
        audioTracks,
        hasVideo: Boolean(videoTrack),
        hasAudio: audioTracks.length > 0,
        canDecodeVideo,
        canDecodeAudio,
        usedMediaBunny: true,
        codecLabel,
      };
    } finally {
      input.dispose();
    }
  } catch {
    return null;
  }
}

/**
 * Extracts timeline filmstrip thumbnails using `mediabunny` `CanvasSink` over
 * `BlobSource` with monotonic single-pass decoding (no full video buffering).
 */
export async function extractFilmstripWithMediaBunny(
  blob: Blob,
  duration: number,
  count = 6,
  thumbWidth = 160,
  thumbHeight = 90,
): Promise<string[]> {
  if (!getWebCodecsFeatureSupport().videoDecoder) return [];
  try {
    const mb = await loadMediaBunny();
    const input = new mb.Input({
      source: new mb.BlobSource(blob),
      formats: mb.ALL_FORMATS,
    });
    try {
      const videoTrack = await input.getPrimaryVideoTrack();
      if (!videoTrack || !(await videoTrack.canDecode())) return [];

      const safeDur = Math.max(0.2, duration);
      const timestamps = Array.from({ length: count }, (_, idx) =>
        Math.min(safeDur - 0.05, Math.max(0.02, ((idx + 0.5) / count) * safeDur)),
      );

      const sink = new mb.CanvasSink(videoTrack, {
        width: thumbWidth,
        height: thumbHeight,
        fit: 'cover',
        poolSize: 2,
      });

      const outCanvas = document.createElement('canvas');
      outCanvas.width = thumbWidth;
      outCanvas.height = thumbHeight;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) return [];

      const thumbs: string[] = [];
      for await (const wrapped of sink.canvasesAtTimestamps(timestamps)) {
        if (!wrapped?.canvas) continue;
        outCtx.fillStyle = '#0f172a';
        outCtx.fillRect(0, 0, thumbWidth, thumbHeight);
        outCtx.drawImage(wrapped.canvas, 0, 0, thumbWidth, thumbHeight);
        thumbs.push(outCanvas.toDataURL('image/jpeg', 0.64));
      }
      return thumbs;
    } finally {
      input.dispose();
    }
  } catch {
    return [];
  }
}

/**
 * Streams audio packets via `mediabunny` `AudioBufferSink` directly from a local
 * `File`/`Blob` handle to compute normalized waveform peaks without calling
 * `blob.arrayBuffer()` on multi-gigabyte videos.
 */
export async function extractWaveformWithMediaBunny(
  blob: Blob,
  barCount = 84,
  maxAnalysisSec = 180,
): Promise<{ hasAudio: boolean; duration: number; peaks: number[] } | null> {
  if (!getWebCodecsFeatureSupport().audioDecoder) return null;
  try {
    const mb = await loadMediaBunny();
    const input = new mb.Input({
      source: new mb.BlobSource(blob),
      formats: mb.ALL_FORMATS,
    });
    try {
      const audioTrack = await input.getPrimaryAudioTrack();
      if (!audioTrack || !(await audioTrack.canDecode())) {
        return { hasAudio: false, duration: 0, peaks: [] };
      }
      const trackDur =
        (await audioTrack.getDurationFromMetadata().catch(() => null)) ??
        (await audioTrack.computeDuration().catch(() => 0));
      const safeDur = Number.isFinite(trackDur) && trackDur > 0.05 ? trackDur : 4;
      const span = Math.min(safeDur, maxAnalysisSec);
      const binPeaks = new Float32Array(barCount);
      const sink = new mb.AudioBufferSink(audioTrack);

      for await (const wrapped of sink.buffers(0, span)) {
        const ch = wrapped.buffer.getChannelData(0);
        const startT = Math.max(0, wrapped.timestamp);
        const bufDur = Math.max(0.0001, wrapped.duration);
        const stride = Math.max(1, Math.floor(ch.length / 256));
        for (let i = 0; i < ch.length; i += stride) {
          const sampleT = startT + (i / ch.length) * bufDur;
          const bin = Math.min(barCount - 1, Math.max(0, Math.floor((sampleT / span) * barCount)));
          const amp = Math.abs(ch[i]);
          if (amp > binPeaks[bin]) binPeaks[bin] = amp;
        }
      }

      let maxPeak = 0.0001;
      for (let i = 0; i < barCount; i += 1) {
        if (binPeaks[i] > maxPeak) maxPeak = binPeaks[i];
      }
      const peaks = Array.from(binPeaks, (p) => Math.max(0.08, p / maxPeak));
      return { hasAudio: true, duration: safeDur, peaks };
    } finally {
      input.dispose();
    }
  } catch {
    return null;
  }
}

/* ============================================================================
 * 4. POOLED WEBCODECS SCRUB DECODER + LRU IMAGEBITMAP FRAME CACHE
 * ============================================================================ */

interface CachedFrameEntry {
  key: string;
  bitmap: ImageBitmap;
  bytes: number;
}

export class FrameLruCache {
  private readonly maxBytes: number;
  private readonly maxEntries: number;
  private readonly map = new Map<string, CachedFrameEntry>();
  private totalBytes = 0;

  constructor(maxBytes = 96 * 1024 * 1024, maxEntries = 180) {
    this.maxBytes = maxBytes;
    this.maxEntries = maxEntries;
  }

  get(key: string): ImageBitmap | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.bitmap;
  }

  set(key: string, bitmap: ImageBitmap): void {
    const existing = this.map.get(key);
    if (existing) {
      this.totalBytes -= existing.bytes;
      try {
        existing.bitmap.close();
      } catch {
        // ignore
      }
      this.map.delete(key);
    }
    const bytes = Math.max(4096, bitmap.width * bitmap.height * 4);
    this.map.set(key, { key, bitmap, bytes });
    this.totalBytes += bytes;
    this.evictIfNeeded();
  }

  private evictIfNeeded(): void {
    while (this.map.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const entry = this.map.get(oldestKey);
      if (entry) {
        this.totalBytes -= entry.bytes;
        try {
          entry.bitmap.close();
        } catch {
          // ignore
        }
      }
      this.map.delete(oldestKey);
    }
  }

  clear(): void {
    for (const entry of this.map.values()) {
      try {
        entry.bitmap.close();
      } catch {
        // ignore
      }
    }
    this.map.clear();
    this.totalBytes = 0;
  }

  stats(): { entries: number; bytes: number; maxBytes: number } {
    return {
      entries: this.map.size,
      bytes: this.totalBytes,
      maxBytes: this.maxBytes,
    };
  }
}

export const scrubFrameCache = new FrameLruCache();

interface PooledScrubDecoder {
  input: InstanceType<MediaBunnyModule['Input']>;
  sink: InstanceType<MediaBunnyModule['CanvasSink']>;
  targetWidth: number;
}

const MAX_POOLED_SCRUB_INPUTS = 6;
const scrubDecoderPool = new Map<string, PooledScrubDecoder>();

export function disposeScrubDecoder(assetId?: string): void {
  if (assetId) {
    for (const [key, entry] of scrubDecoderPool.entries()) {
      if (key.startsWith(`${assetId}@`)) {
        try {
          entry.input.dispose();
        } catch {
          // ignore
        }
        scrubDecoderPool.delete(key);
      }
    }
    return;
  }
  for (const entry of scrubDecoderPool.values()) {
    try {
      entry.input.dispose();
    } catch {
      // ignore
    }
  }
  scrubDecoderPool.clear();
}

/**
 * Decodes a single scrub frame via pooled `mediabunny` `BlobSource` + `CanvasSink`
 * directly into the GPU `ImageBitmap` LRU cache.
 */
export async function decodeScrubFrame(
  asset: MediaAsset,
  timeSec: number,
  targetWidth = 320,
): Promise<ImageBitmap | null> {
  if (asset.kind !== 'video' || !getWebCodecsFeatureSupport().videoDecoder) return null;
  const quantizedMs = Math.round(Math.max(0, timeSec) * 15) * Math.round(1000 / 15);
  const cacheKey = `${asset.id}@${quantizedMs}@${targetWidth}`;
  const cached = scrubFrameCache.get(cacheKey);
  if (cached) return cached;

  const poolKey = `${asset.id}@${targetWidth}`;
  try {
    let pooled = scrubDecoderPool.get(poolKey);
    if (!pooled) {
      const mb = await loadMediaBunny();
      const input = new mb.Input({
        source: new mb.BlobSource(asset.blob),
        formats: mb.ALL_FORMATS,
      });
      const videoTrack = await input.getPrimaryVideoTrack();
      if (!videoTrack || !(await videoTrack.canDecode())) {
        input.dispose();
        return null;
      }
      const sink = new mb.CanvasSink(videoTrack, {
        width: targetWidth,
        fit: 'contain',
        poolSize: 2,
      });
      pooled = { input, sink, targetWidth };
      scrubDecoderPool.set(poolKey, pooled);

      while (scrubDecoderPool.size > MAX_POOLED_SCRUB_INPUTS) {
        const oldest = scrubDecoderPool.keys().next().value;
        if (!oldest) break;
        const evict = scrubDecoderPool.get(oldest);
        try {
          evict?.input.dispose();
        } catch {
          // ignore
        }
        scrubDecoderPool.delete(oldest);
      }
    } else {
      // Touch LRU order
      scrubDecoderPool.delete(poolKey);
      scrubDecoderPool.set(poolKey, pooled);
    }

    const wrapped = await pooled.sink.getCanvas(Math.max(0, timeSec));
    if (!wrapped?.canvas) return null;
    const bitmap = await createImageBitmap(wrapped.canvas);
    scrubFrameCache.set(cacheKey, bitmap);
    return bitmap;
  } catch {
    const failed = scrubDecoderPool.get(poolKey);
    if (failed) {
      try {
        failed.input.dispose();
      } catch {
        // ignore
      }
      scrubDecoderPool.delete(poolKey);
    }
    return null;
  }
}

/* ============================================================================
 * 5. DIRECT FORMAT TRANSCODING (MP4, MOV, WebM, MKV, MP3, FLAC, WAV)
 * ============================================================================ */

export type TranscodeFormat = 'mp4' | 'mov' | 'webm' | 'mkv' | 'mp3' | 'flac' | 'wav';

function createMediaBunnyOutputFormat(mb: MediaBunnyModule, format: TranscodeFormat) {
  switch (format) {
    case 'mov':
      return new mb.MovOutputFormat({ fastStart: 'in-memory' });
    case 'webm':
      return new mb.WebMOutputFormat();
    case 'mkv':
      return new mb.MkvOutputFormat();
    case 'mp3':
      return new mb.Mp3OutputFormat();
    case 'flac':
      return new mb.FlacOutputFormat();
    case 'wav':
      return new mb.WavOutputFormat();
    case 'mp4':
    default:
      return new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
  }
}

function mimeForFormat(format: ExportFormatId): string {
  switch (format) {
    case 'mov':
      return 'video/quicktime';
    case 'webm':
      return 'video/webm';
    case 'mkv':
      return 'video/x-matroska';
    case 'mp3':
      return 'audio/mpeg';
    case 'flac':
      return 'audio/flac';
    case 'wav':
      return 'audio/wav';
    case 'gif':
      return 'image/gif';
    case 'mp4':
    default:
      return 'video/mp4';
  }
}

/**
 * Transcodes or remuxes a local `File`/`Blob` into MP4, MOV, WebM, MKV, MP3, FLAC,
 * or WAV through hardware-accelerated WebCodecs + `mediabunny`.
 */
export async function transcodeMediaBlob(options: {
  source: Blob;
  targetFormat: TranscodeFormat;
  trim?: { start?: number; end?: number };
  width?: number;
  height?: number;
  onProgress?: (pct: number) => void;
}): Promise<{ blob: Blob; ext: TranscodeFormat; engine: MediaEngineMode }> {
  const mb = await loadMediaBunny();
  const input = new mb.Input({
    source: new mb.BlobSource(options.source),
    formats: mb.ALL_FORMATS,
  });
  try {
    const outFormat = createMediaBunnyOutputFormat(mb, options.targetFormat);
    const target = new mb.BufferTarget();
    const output = new mb.Output({ format: outFormat, target });
    const isAudioOnly =
      options.targetFormat === 'mp3' ||
      options.targetFormat === 'flac' ||
      options.targetFormat === 'wav';

    const conversion = await mb.Conversion.init({
      input,
      output,
      trim: options.trim,
      video: isAudioOnly
        ? { discard: true }
        : options.width || options.height
          ? { width: options.width, height: options.height, fit: 'contain' }
          : undefined,
      showWarnings: false,
    });

    if (!conversion.isValid) {
      throw new Error(
        `WebCodecs transcode to ${options.targetFormat.toUpperCase()} not supported for this stream.`,
      );
    }

    conversion.onProgress = (ratio: number) => {
      options.onProgress?.(Math.min(100, Math.max(0, Math.round(ratio * 100))));
    };
    await conversion.execute();

    const buf = target.buffer;
    if (!buf || buf.byteLength === 0) {
      throw new Error('MediaBunny transcode produced an empty buffer.');
    }
    return {
      blob: new Blob([buf], { type: mimeForFormat(options.targetFormat) }),
      ext: options.targetFormat,
      engine: 'webcodecs',
    };
  } finally {
    input.dispose();
  }
}

/* ============================================================================
 * 6. HARDWARE WEBCODECS + GPU COMPOSITOR TIMELINE EXPORT (+ LAZY FFMPEG FALLBACK)
 * ============================================================================ */

export interface ExportProgressMetrics {
  progress: number; // 0 .. 100
  fps: number | null; // live encoding frames/sec
  encodedFrames: number;
  totalFrames: number;
  engine: MediaEngineMode;
  engineLabel: MediaEngineStatusLabel;
  compositorBackend?: CompositorBackend;
}

export interface TimelineExportArgs {
  mediaBin: Map<string, MediaAsset>;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  trackOrder?: LaneId[];
  extraTracks?: ExtraTrack[];
  t1Visible: boolean;
  v2Visible: boolean;
  o1Visible: boolean;
  hiddenTracks?: Partial<Record<LaneId, boolean>>;
  captionCues: CaptionCue[];
  captionStyle: CaptionStyle;
  captionsVisible: boolean;
  brandAccentColor?: string;
  reframeMode: ReframeMode;
  reframeFocusX?: number;
  reframeFocusY?: number;
  inPoint?: number | null;
  outPoint?: number | null;
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  settings: DeliverSettings;
  selectedV1Clip?: VideoClip | null;
  signal?: AbortSignal;
  /** Optional lazy FFmpeg loader callback so CutPage can reuse/terminate its FFmpeg instance. */
  ensureFfmpeg?: () => Promise<FFmpeg>;
  onStatus: (msg: string) => void;
  onProgress: (pct: number) => void;
  onMetrics?: (metrics: ExportProgressMetrics) => void;
}

export interface TimelineExportResult {
  blob: Blob;
  ext: string;
  engine: MediaEngineMode;
  engineLabel: MediaEngineStatusLabel;
  averageFps: number | null;
  compositorBackend?: CompositorBackend;
}

interface ExportVideoDecoderHandle {
  kind: 'mediabunny' | 'html-video' | 'image';
  image?: HTMLImageElement;
  videoEl?: HTMLVideoElement;
  mbInput?: InstanceType<MediaBunnyModule['Input']>;
  mbSink?: InstanceType<MediaBunnyModule['CanvasSink']>;
}

function seekVideoElement(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(Math.max(0, (video.duration || 100) - 0.02), timeSec));
    if (Math.abs(video.currentTime - clamped) < 0.015 && video.readyState >= 2) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', finish);
      video.removeEventListener('error', finish);
      resolve();
    };
    video.addEventListener('seeked', finish, { once: true });
    video.addEventListener('error', finish, { once: true });
    video.currentTime = clamped;
    window.setTimeout(finish, 450);
  });
}

async function openExportVideoHandle(
  asset: MediaAsset,
  mb: MediaBunnyModule,
  preferMediaBunnyDecode: boolean,
): Promise<ExportVideoDecoderHandle | null> {
  if (asset.kind === 'image') {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = asset.url;
    });
    return img ? { kind: 'image', image: img } : null;
  }

  if (asset.kind === 'video') {
    // Primary path: MediaBunny BlobSource + WebCodecs VideoDecoder (zero HTMLVideoElement seek lag)
    if (preferMediaBunnyDecode && getWebCodecsFeatureSupport().videoDecoder && asset.blob?.size > 0) {
      try {
        const input = new mb.Input({
          source: new mb.BlobSource(asset.blob),
          formats: mb.ALL_FORMATS,
        });
        const track = await input.getPrimaryVideoTrack();
        if (track && (await track.canDecode())) {
          const sink = new mb.CanvasSink(track, { poolSize: 3 });
          return { kind: 'mediabunny', mbInput: input, mbSink: sink };
        }
        input.dispose();
      } catch {
        // Fall through to HTMLVideoElement decode below
      }
    }

    const v = await new Promise<HTMLVideoElement | null>((resolve) => {
      const el = document.createElement('video');
      el.muted = true;
      el.playsInline = true;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      const done = () => {
        el.removeEventListener('loadeddata', done);
        el.removeEventListener('error', fail);
        resolve(el);
      };
      const fail = () => {
        el.removeEventListener('loadeddata', done);
        el.removeEventListener('error', fail);
        resolve(null);
      };
      el.addEventListener('loadeddata', done, { once: true });
      el.addEventListener('error', fail, { once: true });
      el.src = asset.url;
      el.load();
      window.setTimeout(done, 1500);
    });
    return v ? { kind: 'html-video', videoEl: v } : null;
  }

  return null;
}

function closeExportVideoHandle(handle: ExportVideoDecoderHandle): void {
  if (handle.mbInput) {
    try {
      handle.mbInput.dispose();
    } catch {
      // ignore
    }
  }
  if (handle.videoEl) {
    handle.videoEl.pause();
    handle.videoEl.removeAttribute('src');
    handle.videoEl.load();
  }
}

function drawFittedSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas,
  outW: number,
  outH: number,
  mode: ReframeMode,
) {
  let sw = outW;
  let sh = outH;
  if (source instanceof HTMLVideoElement) {
    sw = source.videoWidth || outW;
    sh = source.videoHeight || outH;
  } else if (source instanceof HTMLImageElement) {
    sw = source.naturalWidth || outW;
    sh = source.naturalHeight || outH;
  } else {
    sw = source.width || outW;
    sh = source.height || outH;
  }
  if (sw <= 0 || sh <= 0) return;
  const scale =
    mode === 'fill' ? Math.max(outW / sw, outH / sh) : Math.min(outW / sw, outH / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(source, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
}

function applyMaskClipPath(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  w: number,
  h: number,
) {
  const shape = clip.maskShape ?? 'none';
  if (shape === 'none') return;
  ctx.beginPath();
  if (shape === 'circle') {
    const r = Math.min(w, h) * 0.42;
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
  } else if (shape === 'oval') {
    ctx.ellipse(w / 2, h / 2, w * 0.44, h * 0.38, 0, 0, Math.PI * 2);
  } else if (shape === 'rectangle') {
    ctx.rect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
  } else if (shape === 'rounded') {
    const pad = Math.min(w, h) * 0.06;
    const rad = Math.min(w, h) * 0.08;
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, rad);
  } else if (shape === 'split-left') {
    if (clip.maskInvert) ctx.rect(w / 2, 0, w / 2, h);
    else ctx.rect(0, 0, w / 2, h);
  } else {
    ctx.rect(0, 0, w, h);
  }
  ctx.clip();
}

function applyAlphaGradientMask(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  w: number,
  h: number,
) {
  const shape = clip.maskShape ?? 'none';
  if (shape !== 'linear' && shape !== 'radial') return;
  const feather = Math.max(0, Math.min(100, clip.maskFeather ?? 12));
  const inv = Boolean(clip.maskInvert);

  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.filter = 'none';
  if (shape === 'linear') {
    const stopA = Math.max(0.05, (50 - feather * 0.45) / 100);
    const stopB = Math.min(0.95, (50 + feather * 0.45) / 100);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (inv) {
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(stopA, 'rgba(0,0,0,0)');
      grad.addColorStop(stopB, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,1)');
    } else {
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(stopA, 'rgba(0,0,0,1)');
      grad.addColorStop(stopB, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else {
    const inner = Math.max(0.1, (56 - feather * 0.45) / 100) * Math.min(w, h) * 0.5;
    const outer = Math.min(0.98, (56 + feather * 0.4) / 100) * Math.min(w, h) * 0.5;
    const grad = ctx.createRadialGradient(w / 2, h / 2, inner, w / 2, h / 2, Math.max(inner + 1, outer));
    if (inv) {
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,1)');
    } else {
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  cue: CaptionCue,
  style: CaptionStyle,
  outW: number,
  outH: number,
) {
  const scale = outW / 1280;
  const fontSize = Math.round((style.fontSize || 34) * scale);
  const fontFamily = style.fontFamily || 'Inter, sans-serif';
  ctx.save();
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = cue.text.split('\n').filter(Boolean);
  const lineH = fontSize * 1.28;
  const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
  const padX = Math.round(18 * scale);
  const padY = Math.round(10 * scale);
  const boxW = Math.min(outW * 0.9, maxW + padX * 2);
  const boxH = lines.length * lineH + padY * 2;
  const centerY =
    style.position === 'top'
      ? outH * 0.14
      : style.position === 'middle'
        ? outH * 0.5
        : outH * 0.87;

  if (style.pillBg && style.bgColor && style.bgColor !== 'transparent') {
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = style.bgColor;
    ctx.beginPath();
    ctx.roundRect((outW - boxW) / 2, centerY - boxH / 2, boxW, boxH, Math.round(10 * scale));
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = style.color || '#ffffff';
  const startY = centerY - ((lines.length - 1) * lineH) / 2;
  if (style.outline) {
    ctx.lineWidth = Math.max(2, Math.round(4 * scale));
    ctx.strokeStyle = 'rgba(0,0,0,0.92)';
    ctx.lineJoin = 'round';
    lines.forEach((line, idx) => {
      ctx.strokeText(line, outW / 2, startY + idx * lineH, outW * 0.86);
    });
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = Math.round(8 * scale);
    ctx.shadowOffsetY = Math.round(2 * scale);
  }
  lines.forEach((line, idx) => {
    ctx.fillText(line, outW / 2, startY + idx * lineH, outW * 0.86);
  });
  ctx.restore();
}

/**
 * Offline Audio Mixdown via `OfflineAudioContext` with cubic-bezier volume keyframes,
 * cubic-bezier audio fades, channel gain/mute/solo, and Auto-Ducking.
 */
async function mixTimelineAudioOffline(
  args: TimelineExportArgs,
  rangeStart: number,
  rangeDur: number,
): Promise<AudioBuffer | null> {
  const sampleRate = 48000;
  const totalSamples = Math.max(1, Math.ceil(rangeDur * sampleRate));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const anySolo = Boolean(
    args.channels.V1?.solo || args.channels.A1?.solo || args.channels.A2?.solo,
  );
  const chGain = (tr: 'V1' | 'A1' | 'A2') => {
    const ch = args.channels[tr];
    if (!ch) return 1;
    if (ch.muted || (anySolo && !ch.solo)) return 0;
    return Math.pow(10, (ch.gainDb ?? 0) / 20);
  };

  interface AudioMixSource {
    blob: Blob;
    start: number;
    duration: number;
    sourceStart: number;
    speed: number;
    trackGain: number;
    clip: Pick<AudioClip, 'volume' | 'duration' | 'fadeIn' | 'fadeOut' | 'keyframes'>;
    track: 'V1' | 'A1' | 'A2';
    autoDuck: boolean;
    duckSens: number;
    duckDb: number;
  }

  const sources: AudioMixSource[] = [];

  for (const c of args.v1Clips) {
    if (c.kind !== 'video' || c.audioDetached) continue;
    const asset = args.mediaBin.get(c.mediaId);
    if (!asset?.blob) continue;
    const tg = chGain('V1');
    if (tg <= 0.005) continue;
    sources.push({
      blob: asset.blob,
      start: c.start,
      duration: c.duration,
      sourceStart: c.sourceStart,
      speed: c.speed || 1,
      trackGain: tg,
      clip: {
        volume: c.volume,
        duration: c.duration,
        fadeIn: c.fadeIn,
        fadeOut: c.fadeOut,
        keyframes: c.keyframes?.volume ? { volume: c.keyframes.volume } : undefined,
      },
      track: 'V1',
      autoDuck: false,
      duckSens: 65,
      duckDb: 12,
    });
  }

  const pushAudioTrack = (tr: 'A1' | 'A2', clips: AudioClip[]) => {
    const trackGain = chGain(tr);
    const ch = args.channels[tr];
    if (trackGain <= 0.005) return;
    for (const c of clips) {
      if (c.muted) continue;
      const asset = args.mediaBin.get(c.mediaId);
      if (!asset?.blob) continue;
      sources.push({
        blob: asset.blob,
        start: c.start,
        duration: c.duration,
        sourceStart: c.sourceStart,
        speed: c.speed || 1,
        trackGain,
        clip: c,
        track: tr,
        autoDuck: Boolean(c.autoDuck || ch?.duckingEnabled),
        duckSens: c.duckSensitivity ?? ch?.duckSensitivity ?? 65,
        duckDb: c.duckReductionDb ?? ch?.duckReductionDb ?? 12,
      });
    }
  };
  pushAudioTrack('A1', args.a1Clips);
  pushAudioTrack('A2', args.a2Clips);

  if (sources.length === 0) return null;

  const offline = new OfflineCtx(2, totalSamples, sampleRate);
  let scheduled = 0;

  for (const src of sources) {
    if (src.start + src.duration <= rangeStart || src.start >= rangeStart + rangeDur) continue;
    try {
      const ab = await src.blob.arrayBuffer();
      const decoded = await offline.decodeAudioData(ab.slice(0));
      const node = offline.createBufferSource();
      node.buffer = decoded;
      node.playbackRate.value = Math.max(0.25, Math.min(4, src.speed));

      const gainNode = offline.createGain();
      const clipLocalStart = Math.max(0, src.start - rangeStart);
      const offsetTrim = Math.max(0, rangeStart - src.start);
      const playDur = Math.min(src.duration - offsetTrim, rangeDur - clipLocalStart);
      if (playDur <= 0.02) continue;

      const intervals =
        src.autoDuck && (src.track === 'A1' || src.track === 'A2')
          ? collectDialogueIntervals({
              targetTrack: src.track,
              v1Clips: args.v1Clips,
              a1Clips: args.a1Clips,
              a2Clips: args.a2Clips,
              channels: args.channels,
              sensitivity: src.duckSens,
            })
          : [];

      // Sample cubic-bezier fade, volume keyframes, and Auto-Ducking in 40ms steps
      const stepSec = 0.04;
      const steps = Math.max(2, Math.ceil(playDur / stepSec));
      for (let i = 0; i <= steps; i += 1) {
        const localT = Math.min(playDur, i * stepSec);
        const absT = rangeStart + clipLocalStart + localT;
        const relClipT = offsetTrim + localT;
        let env = evaluateAudioClipVolumeAtTime(src.clip, relClipT) * src.trackGain;
        if (src.autoDuck && intervals.length > 0) {
          env *= evaluateDuckingGainAtTime(absT, intervals, {
            enabled: true,
            sensitivity: src.duckSens,
            reductionDb: src.duckDb,
          });
        }
        if (i === 0) {
          gainNode.gain.setValueAtTime(env, clipLocalStart);
        } else {
          gainNode.gain.linearRampToValueAtTime(env, clipLocalStart + localT);
        }
      }

      node.connect(gainNode);
      gainNode.connect(offline.destination);
      node.start(clipLocalStart, Math.max(0, src.sourceStart + offsetTrim * src.speed), playDur);
      scheduled += 1;
    } catch {
      // Skip video clips without audio tracks
    }
  }

  if (scheduled === 0) return null;
  return offline.startRendering();
}

/**
 * Exports an audio-only timeline mixdown to WAV, FLAC, or MP3 via `mediabunny`.
 */
async function exportAudioWithMediaBunny(
  args: TimelineExportArgs,
  fmt: 'wav' | 'flac' | 'mp3',
  rangeStart: number,
  rangeDur: number,
): Promise<TimelineExportResult> {
  const { onStatus, onProgress, onMetrics } = args;
  onStatus(`Mixing audio tracks for ${fmt.toUpperCase()} (Hardware WebCodecs)…`);
  onProgress(15);
  onMetrics?.({
    progress: 15,
    fps: null,
    encodedFrames: 0,
    totalFrames: 0,
    engine: 'webcodecs',
    engineLabel: 'Hardware WebCodecs',
  });

  const mixedAudio = await mixTimelineAudioOffline(args, rangeStart, rangeDur);
  if (!mixedAudio) {
    throw new Error(`Add an audio clip on A1/A2 or video with audio to export ${fmt.toUpperCase()}.`);
  }

  const mb = await loadMediaBunny();
  const codecCandidates: ('pcm-s16' | 'flac' | 'mp3')[] =
    fmt === 'wav' ? ['pcm-s16'] : fmt === 'flac' ? ['flac'] : ['mp3'];
  const audioCodec =
    fmt === 'wav'
      ? ('pcm-s16' as const)
      : await mb.getFirstEncodableAudioCodec(codecCandidates);

  if (!audioCodec) {
    throw new Error(`WebCodecs AudioEncoder does not support ${fmt.toUpperCase()} in this browser.`);
  }

  onStatus(`Encoding ${fmt.toUpperCase()} via MediaBunny…`);
  onProgress(60);

  const outputFormat = createMediaBunnyOutputFormat(mb, fmt);
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: outputFormat, target });

  const audioSource = new mb.AudioBufferSource({
    codec: audioCodec,
    bitrate: fmt === 'mp3' ? 320_000 : undefined,
  });
  output.addAudioTrack(audioSource);
  await output.start();
  await audioSource.add(mixedAudio);
  audioSource.close();
  await output.finalize();

  const buf = target.buffer;
  if (!buf || buf.byteLength === 0) {
    throw new Error(`MediaBunny produced an empty ${fmt.toUpperCase()} buffer.`);
  }
  onProgress(100);
  onMetrics?.({
    progress: 100,
    fps: null,
    encodedFrames: 0,
    totalFrames: 0,
    engine: 'webcodecs',
    engineLabel: 'Hardware WebCodecs',
  });

  return {
    blob: new Blob([buf], { type: mimeForFormat(fmt) }),
    ext: fmt,
    engine: 'webcodecs',
    engineLabel: 'Hardware WebCodecs',
    averageFps: null,
  };
}

/**
 * Hardware-accelerated WebCodecs + MediaBunny + GPU Blend Compositor timeline export
 * for MP4, MOV, WebM, MKV, WAV, FLAC, and MP3.
 */
export async function exportTimelineWithWebCodecs(
  args: TimelineExportArgs,
): Promise<TimelineExportResult> {
  const { settings, onStatus, onProgress, onMetrics, signal } = args;
  const requestedFmt: ExportFormatId =
    settings.format ?? (settings.presetId === 'wav-audio' ? 'wav' : 'mp4');

  const allEnds = [
    ...args.v1Clips.map((c) => c.start + c.duration),
    ...args.v2Clips.map((c) => c.start + c.duration),
    ...args.t1Clips.map((c) => c.start + c.duration),
    ...args.o1Clips.map((c) => c.start + c.duration),
    ...args.a1Clips.map((c) => c.start + c.duration),
    ...args.a2Clips.map((c) => c.start + c.duration),
  ];
  const timelineEnd = Math.max(1, ...allEnds);
  const useInOut =
    settings.rangeMode === 'inout' &&
    args.inPoint != null &&
    args.outPoint != null &&
    args.outPoint > args.inPoint + 0.1;
  const rangeStart = useInOut ? args.inPoint! : 0;
  const rangeEnd = useInOut ? Math.min(timelineEnd, args.outPoint!) : timelineEnd;
  const rangeDur = Math.max(0.25, rangeEnd - rangeStart);

  // Audio-only fast path (WAV / FLAC / MP3)
  if (requestedFmt === 'wav' || requestedFmt === 'flac' || requestedFmt === 'mp3') {
    return exportAudioWithMediaBunny(args, requestedFmt, rangeStart, rangeDur);
  }

  const videoFmt: 'mp4' | 'mov' | 'webm' | 'mkv' =
    requestedFmt === 'webm' || requestedFmt === 'mov' || requestedFmt === 'mkv'
      ? requestedFmt
      : 'mp4';

  const outW = Math.max(320, Math.round((settings.width || 1920) / 2) * 2);
  const outH = Math.max(320, Math.round((settings.height || 1080) / 2) * 2);
  const outFps = Math.max(24, Math.min(60, settings.fps || 30));
  const bitrateBps = Math.max(1_500_000, (settings.bitrateKbps || 12000) * 1000);
  const totalFrames = Math.max(1, Math.ceil(rangeDur * outFps));

  onStatus(`Initializing Hardware WebCodecs (${videoFmt.toUpperCase()} ${outW}×${outH} @ ${outFps}fps)…`);
  onProgress(3);
  onMetrics?.({
    progress: 3,
    fps: null,
    encodedFrames: 0,
    totalFrames,
    engine: 'webcodecs',
    engineLabel: 'Hardware WebCodecs',
  });

  const mb = await loadMediaBunny();
  const format = createMediaBunnyOutputFormat(mb, videoFmt);
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format, target });

  // Initialize GPU Blend Compositor (WebGPU WGSL -> WebGL2 GLSL ES 3.00 -> Canvas2D)
  const compositor = new GpuBlendCompositor(outW, outH);
  const compositorBackend = await compositor.initGpu();

  const preferredCodecs: ('avc' | 'vp9' | 'vp8' | 'av1')[] =
    videoFmt === 'webm'
      ? ['vp9', 'vp8', 'av1']
      : videoFmt === 'mkv'
        ? ['avc', 'vp9', 'vp8']
        : ['avc'];

  const videoCodec = await mb.getFirstEncodableVideoCodec(preferredCodecs, {
    width: outW,
    height: outH,
    bitrate: bitrateBps,
  });
  if (!videoCodec) {
    compositor.dispose();
    throw new Error(`WebCodecs cannot encode ${videoFmt.toUpperCase()} at ${outW}×${outH}.`);
  }

  const preferHw = await mb
    .canEncodeVideo(videoCodec, {
      width: outW,
      height: outH,
      bitrate: bitrateBps,
      hardwareAcceleration: 'prefer-hardware',
    })
    .catch(() => false);

  const videoSource = new mb.CanvasSource(compositor.outputCanvas, {
    codec: videoCodec,
    bitrate: bitrateBps,
    hardwareAcceleration: preferHw ? 'prefer-hardware' : 'no-preference',
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: outFps });

  // Mix timeline audio offline (cubic-bezier fades + volume keyframes + Auto-Ducking)
  onStatus('Mixing audio tracks & cubic-bezier fades…');
  const mixedAudio = await mixTimelineAudioOffline(args, rangeStart, rangeDur).catch(() => null);
  let audioSource: InstanceType<MediaBunnyModule['AudioBufferSource']> | null = null;
  if (mixedAudio) {
    const audioCodec = await mb.getFirstEncodableAudioCodec(
      videoFmt === 'webm' ? ['opus'] : ['aac', 'opus'],
    );
    if (audioCodec) {
      audioSource = new mb.AudioBufferSource({
        codec: audioCodec,
        bitrate: 192_000,
      });
      output.addAudioTrack(audioSource);
    }
  }

  // Open WebCodecs MediaBunny decoders (or image/video handles) for needed media assets
  onStatus('Preparing MediaBunny decoders & fonts…');
  const loadedHandles = new Map<string, ExportVideoDecoderHandle>();
  const neededIds = new Set<string>();
  args.v1Clips.forEach((c) => neededIds.add(c.mediaId));
  args.v2Clips.forEach((c) => neededIds.add(c.mediaId));

  for (const id of neededIds) {
    const asset = args.mediaBin.get(id);
    if (!asset) continue;
    const handle = await openExportVideoHandle(asset, mb, true);
    if (handle) loadedHandles.set(id, handle);
  }

  const loadedOverlays = new Map<string, HTMLImageElement | null>();
  for (const ov of args.o1Clips) {
    if (ov.imageUrl && !loadedOverlays.has(ov.imageUrl)) {
      loadedOverlays.set(ov.imageUrl, await loadOverlayImage(ov.imageUrl));
    }
  }
  if (settings.burnTextOverlays && args.t1Visible) {
    for (const tc of args.t1Clips) {
      await ensureClipFontLoaded(tc);
    }
  }

  await output.start();
  if (audioSource && mixedAudio) {
    await audioSource.add(mixedAudio);
    audioSource.close();
  }

  const lanes = resolveLanes(args.trackOrder, args.extraTracks);
  const stack = compositingStack(lanes);
  const sets: LaneClipSets = {
    v1Clips: args.v1Clips,
    v2Clips: args.v2Clips,
    t1Clips: args.t1Clips,
    o1Clips: args.o1Clips,
    a1Clips: args.a1Clips,
    a2Clips: args.a2Clips,
  };
  const vis: LayerVisibility = {
    v2Visible: args.v2Visible,
    t1Visible: args.t1Visible,
    o1Visible: args.o1Visible,
    hiddenTracks: args.hiddenTracks,
  };
  const textScale = textScaleForWidth(outW);
  const frameDur = 1 / outFps;
  const encodeStartMs = performance.now();
  let lastAverageFps: number | null = null;

  try {
    for (let f = 0; f < totalFrames; f += 1) {
      if (signal?.aborted) {
        throw new Error('Export canceled by user.');
      }
      const relTime = f * frameDur;
      const absTime = rangeStart + relTime;

      compositor.beginFrame('#000000');

      // Composite visual lanes bottom -> top with isolated per-layer LUT, mask & GPU blend
      for (const lane of stack) {
        if (!isLaneVisible(lane, vis)) continue;
        if (lane.kind === 'text' && !settings.burnTextOverlays) continue;
        const clips = laneClips(lane, sets).filter(
          (c) => absTime >= c.start && absTime <= c.start + c.duration,
        );

        if (lane.kind === 'video') {
          for (const raw of clips) {
            const clip = raw as VideoClip;
            const handle = loadedHandles.get(clip.mediaId);
            if (!handle) continue;

            const localT = Math.max(0, absTime - clip.start);
            let frameSource: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas | null = null;

            if (handle.kind === 'image' && handle.image) {
              frameSource = handle.image;
            } else {
              const norm = Math.min(1, localT / Math.max(0.05, clip.duration));
              const rate =
                clip.speedRampPreset && clip.speedRampPreset !== 'constant' && clip.speedRampPoints
                  ? evaluateSpeedRamp(clip.speedRampPoints, norm, clip.speed || 1)
                  : clip.speed || 1;
              const rawSrc = clip.reverse
                ? clip.sourceStart + Math.max(0, clip.duration * rate - localT * rate)
                : clip.sourceStart + localT * rate;

              if (handle.kind === 'mediabunny' && handle.mbSink) {
                const wrapped = await handle.mbSink.getCanvas(Math.max(0, rawSrc)).catch(() => null);
                if (wrapped?.canvas) {
                  frameSource = wrapped.canvas;
                }
              } else if (handle.kind === 'html-video' && handle.videoEl) {
                await seekVideoElement(handle.videoEl, rawSrc);
                frameSource = handle.videoEl;
              }
            }

            if (!frameSource) continue;

            // Evaluate cubic-bezier motion keyframes & eased opacity fades
            const evaluated = evaluateClipMotionAtTime(clip, localT);
            const fade = evaluateEasedFade(localT, clip.duration, clip.fadeIn, clip.fadeOut, 'easeInOut');
            const layerOpacity = Math.max(0, Math.min(1, evaluated.opacity * fade));
            if (layerOpacity <= 0.001) continue;

            // Render clip into isolated layer buffer with LUT/color grade, transform, and mask
            const lCtx = compositor.beginLayer();
            lCtx.save();
            lCtx.filter = buildLiveGradeCss(clip.color).filter || 'none';
            applyMaskClipPath(lCtx, clip, outW, outH);

            const tr = evaluated.transform;
            lCtx.translate(
              outW / 2 + (tr.posX / 100) * outW,
              outH / 2 + (tr.posY / 100) * outH,
            );
            if (Math.abs(tr.rotation) > 0.05) {
              lCtx.rotate((tr.rotation * Math.PI) / 180);
            }
            lCtx.scale(
              (clip.flipH ? -1 : 1) * (tr.scale || 1),
              (clip.flipV ? -1 : 1) * (tr.scale || 1),
            );
            lCtx.translate(-outW / 2, -outH / 2);
            drawFittedSource(lCtx, frameSource, outW, outH, args.reframeMode);
            lCtx.restore();

            // Apply gradient feather masks (linear/radial) inside isolated layer before blending
            applyAlphaGradientMask(lCtx, clip, outW, outH);

            // GPU blend pass (WebGPU WGSL / WebGL2 GLSL / Canvas2D fallback)
            compositor.blendLayer(clip.blendMode ?? 'normal', layerOpacity);
          }
        } else if (lane.kind === 'overlay') {
          for (const raw of clips) {
            const ov = raw as OverlayClip;
            const img = ov.imageUrl ? loadedOverlays.get(ov.imageUrl) ?? null : null;
            drawOverlayClip(compositor.outputCtx, ov, {
              width: outW,
              height: outH,
              time: absTime,
              image: img,
            });
          }
        } else if (lane.kind === 'text') {
          for (const raw of clips) {
            const tc = raw as TextClip;
            if (!tc.text.trim()) continue;
            drawTextClip(compositor.outputCtx, tc, {
              width: outW,
              height: outH,
              scale: textScale,
              time: absTime,
            });
          }
        }
      }

      if (settings.burnCaptions && args.captionsVisible && args.captionCues.length > 0) {
        const activeCue = args.captionCues.find((c) => absTime >= c.start && absTime <= c.end);
        if (activeCue) {
          drawCaptionOverlay(compositor.outputCtx, activeCue, args.captionStyle, outW, outH);
        }
      }

      await videoSource.add(relTime, frameDur);

      if (f % 3 === 0 || f === totalFrames - 1) {
        const elapsedSec = Math.max(0.001, (performance.now() - encodeStartMs) / 1000);
        const liveFps = Number(((f + 1) / elapsedSec).toFixed(1));
        lastAverageFps = liveFps;
        const pct = Math.min(96, Math.round(8 + ((f + 1) / totalFrames) * 88));
        onProgress(pct);
        onMetrics?.({
          progress: pct,
          fps: liveFps,
          encodedFrames: f + 1,
          totalFrames,
          engine: 'webcodecs',
          engineLabel: 'Hardware WebCodecs',
          compositorBackend,
        });
        onStatus(
          `Hardware WebCodecs · Frame ${f + 1}/${totalFrames} (${liveFps} fps · ${outW}×${outH})…`,
        );
        await new Promise((r) => window.setTimeout(r, 0));
      }
    }

    videoSource.close();
    onStatus('Finalizing container with MediaBunny…');
    await output.finalize();
    const buf = target.buffer;
    if (!buf || buf.byteLength === 0) {
      throw new Error('MediaBunny produced an empty output buffer.');
    }
    onProgress(100);
    onMetrics?.({
      progress: 100,
      fps: lastAverageFps,
      encodedFrames: totalFrames,
      totalFrames,
      engine: 'webcodecs',
      engineLabel: 'Hardware WebCodecs',
      compositorBackend,
    });
    return {
      blob: new Blob([buf], { type: mimeForFormat(videoFmt) }),
      ext: videoFmt,
      engine: 'webcodecs',
      engineLabel: 'Hardware WebCodecs',
      averageFps: lastAverageFps,
      compositorBackend,
    };
  } finally {
    compositor.dispose();
    for (const handle of loadedHandles.values()) {
      closeExportVideoHandle(handle);
    }
  }
}

/**
 * Top-level `/cut` export orchestrator:
 * 1. Routes MP4, MOV, WebM, MKV, MP3, FLAC, and WAV through `mediabunny` WebCodecs.
 * 2. If WebCodecs is unavailable or rejects an exotic codec/format (e.g. GIF),
 *    lazily loads `ffmpeg.wasm` (`Compatibility Mode`) and completes the export.
 */
export async function exportTimelineWithMediaEngine(
  args: TimelineExportArgs,
): Promise<TimelineExportResult> {
  const { settings, signal, onStatus, onProgress, onMetrics } = args;
  const caps = await detectMediaEngineCapabilities();
  const totalFrames = Math.max(
    1,
    Math.ceil(
      Math.max(
        1,
        ...args.v1Clips.map((c) => c.start + c.duration),
        ...args.v2Clips.map((c) => c.start + c.duration),
      ) * (settings.fps || 30),
    ),
  );

  if (caps.engineMode === 'webcodecs' && canUseWebCodecsForSettings(settings)) {
    try {
      return await exportTimelineWithWebCodecs(args);
    } catch (err) {
      if (signal?.aborted) throw err;
      onStatus('WebCodecs unavailable for this codec — switching to Compatibility Mode (FFmpeg.wasm)…');
    }
  }

  // Lazy dynamic import of ffmpeg.wasm fallback (never bundled into /cut initial load)
  const fallbackStartMs = performance.now();
  onMetrics?.({
    progress: 5,
    fps: null,
    encodedFrames: 0,
    totalFrames,
    engine: 'ffmpeg',
    engineLabel: 'Compatibility Mode',
  });

  const ffmpegMod = await loadFfmpegFallbackModule();
  const ffmpeg = args.ensureFfmpeg
    ? await args.ensureFfmpeg()
    : await ffmpegMod.loadSelfHostedFfmpeg(onStatus, onProgress, () => {});

  const wrappedProgress = (pct: number) => {
    onProgress(pct);
    const elapsedSec = Math.max(0.05, (performance.now() - fallbackStartMs) / 1000);
    const estFrames = Math.round((Math.max(0, Math.min(100, pct)) / 100) * totalFrames);
    const estFps = estFrames > 0 ? Number((estFrames / elapsedSec).toFixed(1)) : null;
    onMetrics?.({
      progress: pct,
      fps: estFps,
      encodedFrames: estFrames,
      totalFrames,
      engine: 'ffmpeg',
      engineLabel: 'Compatibility Mode',
    });
  };

  const res = await ffmpegMod.runDeliverExport({
    ffmpeg,
    mediaBin: args.mediaBin,
    v1Clips: args.v1Clips,
    a1Clips: args.a1Clips,
    a2Clips: args.a2Clips,
    t1Clips: args.t1Clips,
    t1Visible: args.t1Visible,
    v2Clips: args.v2Clips,
    o1Clips: args.o1Clips,
    trackOrder: args.trackOrder,
    extraTracks: args.extraTracks,
    v2Visible: args.v2Visible,
    o1Visible: args.o1Visible,
    hiddenTracks: args.hiddenTracks,
    captionCues: args.captionCues,
    captionStyle: args.captionStyle,
    captionsVisible: args.captionsVisible,
    brandAccentColor: args.brandAccentColor,
    reframeMode: args.reframeMode,
    reframeFocusX: args.reframeFocusX,
    reframeFocusY: args.reframeFocusY,
    inPoint: args.inPoint,
    outPoint: args.outPoint,
    channels: args.channels,
    settings: args.settings,
    selectedV1Clip: args.selectedV1Clip ?? args.v1Clips[0] ?? null,
    onStatus,
    onProgress: wrappedProgress,
  });

  const elapsedSec = Math.max(0.05, (performance.now() - fallbackStartMs) / 1000);
  const avgFps = Number((totalFrames / elapsedSec).toFixed(1));
  onMetrics?.({
    progress: 100,
    fps: avgFps,
    encodedFrames: totalFrames,
    totalFrames,
    engine: 'ffmpeg',
    engineLabel: 'Compatibility Mode',
  });

  return {
    blob: res.blob,
    ext: res.ext,
    engine: 'ffmpeg',
    engineLabel: 'Compatibility Mode',
    averageFps: avgFps,
  };
}
