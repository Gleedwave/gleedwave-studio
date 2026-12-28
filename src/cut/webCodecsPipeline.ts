/**
 * WebCodecs + MediaBunny Hardware Acceleration Pipeline & LRU Frame Cache for Gleedwave Cut.
 *
 * - Uses native browser `VideoDecoder` / `VideoEncoder` / `AudioEncoder` + `mediabunny`
 *   as the primary hardware-accelerated path for fast scrubbing, preview, and 1080p/4K @ 60fps
 *   MP4/WebM export.
 * - Includes a byte-budget LRU Frame Cache (adapted from OpenReel's byte-budget-cache pattern)
 *   that evicts and `.close()`s GPU `ImageBitmap`s cleanly.
 * - Automatically falls back to the chunked `ffmpeg.wasm` pipeline when WebCodecs isn't
 *   supported or for unsupported codecs/containers.
 */

import type { MediaAsset } from './types';

export interface WebCodecsCapabilities {
  supported: boolean;
  videoDecoder: boolean;
  videoEncoder: boolean;
  audioEncoder: boolean;
  hardwareH264: boolean;
  hardwareVp9: boolean;
  /** Primary engine mode that will be used for MP4/WebM export. */
  engineMode: 'webcodecs' | 'ffmpeg';
  /** Lightweight badge text shown in the Export modal. */
  engineBadge: 'Hardware: WebCodecs' | 'Fallback: FFmpeg WASM';
  label: string;
}

let cachedCaps: WebCodecsCapabilities | null = null;

export function getWebCodecsSyncSupport(): {
  videoDecoder: boolean;
  videoEncoder: boolean;
  audioEncoder: boolean;
  supported: boolean;
} {
  if (typeof window === 'undefined') {
    return { videoDecoder: false, videoEncoder: false, audioEncoder: false, supported: false };
  }
  const w = window as unknown as Record<string, unknown>;
  const videoDecoder = typeof w.VideoDecoder === 'function';
  const videoEncoder = typeof w.VideoEncoder === 'function';
  const audioEncoder = typeof w.AudioEncoder === 'function';
  return {
    videoDecoder,
    videoEncoder,
    audioEncoder,
    supported: videoDecoder && videoEncoder,
  };
}

/**
 * Probes WebCodecs APIs + hardware H.264 / VP9 encoder availability once per session.
 */
export async function detectWebCodecsCapabilities(): Promise<WebCodecsCapabilities> {
  if (cachedCaps) return cachedCaps;
  const sync = getWebCodecsSyncSupport();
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

  const canUseWebCodecs = sync.supported && (hardwareH264 || hardwareVp9 || sync.videoEncoder);
  const engineMode: 'webcodecs' | 'ffmpeg' = canUseWebCodecs ? 'webcodecs' : 'ffmpeg';
  const engineBadge: 'Hardware: WebCodecs' | 'Fallback: FFmpeg WASM' = canUseWebCodecs
    ? 'Hardware: WebCodecs'
    : 'Fallback: FFmpeg WASM';

  const label = canUseWebCodecs
    ? hardwareH264
      ? 'Hardware: WebCodecs + MediaBunny (H.264/VP9)'
      : 'WebCodecs + MediaBunny'
    : 'Fallback: FFmpeg WASM';

  cachedCaps = {
    ...sync,
    hardwareH264,
    hardwareVp9,
    engineMode,
    engineBadge,
    label,
  };
  return cachedCaps;
}

/* ============================================================================
 * BYTE-BUDGET LRU FRAME CACHE (FOR FAST TIMELINE SCRUBBING & PREVIEW)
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
    // Touch LRU order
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

/**
 * Decodes a single scrub frame via MediaBunny + WebCodecs into the LRU cache.
 * Returns null gracefully if WebCodecs or the container isn't supported.
 */
export async function decodeScrubFrameWithMediaBunny(
  asset: MediaAsset,
  timeSec: number,
  targetWidth = 320,
): Promise<ImageBitmap | null> {
  if (asset.kind !== 'video' || !getWebCodecsSyncSupport().videoDecoder) return null;
  const quantizedMs = Math.round(Math.max(0, timeSec) * 15) * Math.round(1000 / 15);
  const cacheKey = `${asset.id}@${quantizedMs}@${targetWidth}`;
  const cached = scrubFrameCache.get(cacheKey);
  if (cached) return cached;

  try {
    const mb = await import('mediabunny');
    const input = new mb.Input({
      source: new mb.BlobSource(asset.blob),
      formats: mb.ALL_FORMATS,
    });
    try {
      const videoTrack = await input.getPrimaryVideoTrack();
      if (!videoTrack) return null;
      const sink = new mb.CanvasSink(videoTrack, {
        width: targetWidth,
        fit: 'contain',
      });
      const wrapped = await sink.getCanvas(Math.max(0, timeSec));
      if (!wrapped?.canvas) return null;
      const bitmap = await createImageBitmap(wrapped.canvas);
      scrubFrameCache.set(cacheKey, bitmap);
      return bitmap;
    } finally {
      input.dispose();
    }
  } catch {
    return null;
  }
}

/**
 * Captures a crisp `ImageBitmap` / data URL frame from an HTMLVideoElement using
 * WebCodecs `VideoFrame` when supported (zero-copy GPU path), falling back to Canvas 2D.
 */
export async function captureAcceleratedVideoFrame(
  video: HTMLVideoElement,
  targetWidth: number,
  targetHeight: number,
): Promise<string | null> {
  if (video.readyState < 2 || video.videoWidth === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const VideoFrameCtor = (
    window as unknown as {
      VideoFrame?: new (src: HTMLVideoElement) => { close: () => void };
    }
  ).VideoFrame;

  if (typeof VideoFrameCtor === 'function') {
    let frame: { close: () => void } | null = null;
    try {
      frame = new VideoFrameCtor(video);
      ctx.drawImage(frame as unknown as CanvasImageSource, 0, 0, targetWidth, targetHeight);
      return canvas.toDataURL('image/jpeg', 0.78);
    } catch {
      // Fallback to standard drawImage below
    } finally {
      try {
        frame?.close();
      } catch {
        // ignore
      }
    }
  }

  try {
    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return null;
  }
}
