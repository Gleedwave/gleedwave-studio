/**
 * Backwards-compatible WebCodecs pipeline exports delegating to `src/cut/mediaEngine.ts`.
 */

import {
  FrameLruCache,
  decodeScrubFrame,
  detectMediaEngineCapabilities,
  getWebCodecsFeatureSupport,
  scrubFrameCache,
  type MediaEngineCapabilities,
} from './mediaEngine';

export type WebCodecsCapabilities = MediaEngineCapabilities;

export { FrameLruCache, scrubFrameCache };

export function getWebCodecsSyncSupport() {
  return getWebCodecsFeatureSupport();
}

export function detectWebCodecsCapabilities(): Promise<WebCodecsCapabilities> {
  return detectMediaEngineCapabilities();
}

export const decodeScrubFrameWithMediaBunny = decodeScrubFrame;

/**
 * Captures a crisp data URL frame from an HTMLVideoElement using WebCodecs
 * `VideoFrame` when supported (zero-copy GPU path), falling back to Canvas 2D.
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
