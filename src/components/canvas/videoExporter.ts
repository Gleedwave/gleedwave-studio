import { loadSelfHostedFfmpeg } from '../../cut/ffmpegExport';
import { preloadFontsForCanvasLayers } from '../../utils/fontLibrary';
import { resolveTemplateAssetUrl } from './templateCatalog';
import { renderPageToCanvas } from './renderer';
import type { CanvasLayer, CanvasPageData } from './types';

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Computes a frame-specific clone of a CanvasPageData at time `tSec`
 * applying per-layer animation properties (`fade`, `slide`, `zoom`,
 * `typewriter`, and `ken-burns`).
 */
export function evaluateAnimatedPageAtTime(
  page: CanvasPageData,
  tSec: number,
): CanvasPageData {
  const layers: CanvasLayer[] = page.layers.map((layer) => {
    const anim = layer.animation;
    if (!anim || anim.type === 'none') return layer;

    const delay = Math.max(0, anim.delaySec || 0);
    const dur = Math.max(0.15, anim.durationSec || 1);
    const rawProgress = (tSec - delay) / dur;
    const progress = Math.max(0, Math.min(1, rawProgress));
    const eased = easeOutCubic(progress);

    if (anim.type === 'fade') {
      return { ...layer, opacity: layer.opacity * eased };
    }

    if (anim.type === 'slide') {
      const dist = Math.round(Math.min(page.width, page.height) * 0.08);
      const dir = anim.direction ?? 'up';
      const offset = (1 - eased) * dist;
      const dx = dir === 'left' ? offset : dir === 'right' ? -offset : 0;
      const dy = dir === 'up' ? offset : dir === 'down' ? -offset : 0;
      return {
        ...layer,
        x: layer.x + dx,
        y: layer.y + dy,
        opacity: layer.opacity * Math.min(1, progress * 1.6),
      };
    }

    if (anim.type === 'zoom') {
      const scale = 0.82 + 0.18 * eased;
      const nw = layer.w * scale;
      const nh = layer.h * scale;
      return {
        ...layer,
        x: layer.x + (layer.w - nw) / 2,
        y: layer.y + (layer.h - nh) / 2,
        w: nw,
        h: nh,
        opacity: layer.opacity * Math.min(1, progress * 1.5),
      };
    }

    if (anim.type === 'typewriter' && layer.kind === 'text' && layer.text) {
      const visibleChars = Math.max(
        0,
        Math.round(layer.text.length * progress),
      );
      return {
        ...layer,
        text: layer.text.slice(0, visibleChars),
        opacity: tSec < delay ? 0 : layer.opacity,
      };
    }

    if (anim.type === 'ken-burns') {
      const totalDur = Math.max(2, page.durationSec || 5);
      const p = Math.max(0, Math.min(1, tSec / totalDur));
      const scale = 1 + 0.08 * p;
      const nw = layer.w * scale;
      const nh = layer.h * scale;
      return {
        ...layer,
        x: layer.x + (layer.w - nw) / 2 - p * 18,
        y: layer.y + (layer.h - nh) / 2 - p * 10,
        w: nw,
        h: nh,
      };
    }

    return layer;
  });

  return { ...page, layers };
}

async function loadOptionalBackgroundVideo(
  url?: string,
): Promise<HTMLVideoElement | null> {
  const resolved = resolveTemplateAssetUrl(url);
  if (!resolved) return null;
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    const cleanup = () => {
      vid.onloadeddata = null;
      vid.onerror = null;
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 3500);
    vid.onloadeddata = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(vid);
    };
    vid.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };
    vid.src = resolved;
  });
}

async function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  if (!Number.isFinite(video.duration) || video.duration <= 0) return;
  const target = timeSec % video.duration;
  if (Math.abs(video.currentTime - target) < 0.02) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      video.removeEventListener('seeked', done);
      resolve();
    };
    video.addEventListener('seeked', done);
    video.currentTime = target;
    window.setTimeout(done, 120);
  });
}

export interface CanvasVideoExportOptions {
  page: CanvasPageData;
  fps?: number;
  maxSide?: number;
  onStatus?: (msg: string) => void;
  onProgress?: (pct: number) => void;
}

/**
 * Renders an animated Canvas page (with optional looping R2 background video)
 * entirely client-side into an H.264/MP4 blob using self-hosted `ffmpeg.wasm`.
 * Zero server GPU required.
 */
export async function exportCanvasPageToMp4({
  page,
  fps = 24,
  maxSide = 1080,
  onStatus,
  onProgress,
}: CanvasVideoExportOptions): Promise<{ blob: Blob; durationSec: number }> {
  const durationSec = Math.min(30, Math.max(2, page.durationSec || 5));
  const scale = Math.min(1, maxSide / Math.max(page.width, page.height));
  // H.264 yuv420p requires even dimensions
  const outW = Math.max(2, Math.floor((page.width * scale) / 2) * 2);
  const outH = Math.max(2, Math.floor((page.height * scale) / 2) * 2);

  onStatus?.('Preloading template fonts & background media…');
  onProgress?.(4);
  await preloadFontsForCanvasLayers(page.layers);
  const bgVideo = await loadOptionalBackgroundVideo(page.backgroundVideo?.url);

  // Sync any mounted video layers to each frame timestamp during MP4 rendering
  const mountedVideoLayers: { layer: CanvasLayer; el: HTMLVideoElement; origTime: number }[] = [];
  if (typeof document !== 'undefined') {
    for (const layer of page.layers) {
      if (layer.kind === 'video' && layer.visible) {
        const el = document.querySelector<HTMLVideoElement>(
          `video[data-layer-video-id="${layer.id}"]`,
        );
        if (el) {
          el.pause();
          mountedVideoLayers.push({ layer, el, origTime: el.currentTime });
        }
      }
    }
  }

  const ffmpeg = await loadSelfHostedFfmpeg(
    (msg) => onStatus?.(msg),
    (pct) => onProgress?.(Math.round(5 + pct * 0.2)),
    () => {},
  );

  const totalFrames = Math.max(12, Math.round(durationSec * fps));
  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = outW;
  compositeCanvas.height = outH;
  const compCtx = compositeCanvas.getContext('2d');
  if (!compCtx) throw new Error('Canvas 2D context unavailable');

  const frameNames: string[] = [];

  try {
    for (let i = 0; i < totalFrames; i += 1) {
      const tSec = i / fps;
      for (const item of mountedVideoLayers) {
        await seekVideo(item.el, tSec);
      }
      const framePage = evaluateAnimatedPageAtTime(page, tSec);
      const rendered = await renderPageToCanvas(framePage, scale, false);

      compCtx.clearRect(0, 0, outW, outH);
      compCtx.drawImage(rendered, 0, 0, outW, outH);

      if (bgVideo) {
        await seekVideo(bgVideo, tSec * (page.backgroundVideo?.playbackRate ?? 1));
        compCtx.save();
        compCtx.globalAlpha = page.backgroundVideo?.opacity ?? 0.35;
        compCtx.globalCompositeOperation = 'screen';
        compCtx.drawImage(bgVideo, 0, 0, outW, outH);
        compCtx.restore();
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        compositeCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
      );
      if (!blob) throw new Error('Frame capture failed');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const name = `f_${String(i).padStart(4, '0')}.jpg`;
      await ffmpeg.writeFile(name, bytes);
      frameNames.push(name);

      if (i % 6 === 0 || i === totalFrames - 1) {
        const pct = Math.round(25 + ((i + 1) / totalFrames) * 50);
        onProgress?.(pct);
        onStatus?.(`Rendering animation frames (${i + 1}/${totalFrames})…`);
      }
    }
  } finally {
    for (const item of mountedVideoLayers) {
      item.el.currentTime = item.origTime;
    }
  }

  onStatus?.('Encoding MP4 video in browser (ffmpeg.wasm)…');
  onProgress?.(78);

  const outName = 'canvas-motion.mp4';
  const exitCode = await ffmpeg.exec([
    '-framerate',
    String(fps),
    '-i',
    'f_%04d.jpg',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-preset',
    'ultrafast',
    '-crf',
    '23',
    outName,
  ]);

  if (exitCode !== 0) {
    throw new Error(`FFmpeg MP4 encode exited with code ${exitCode}`);
  }

  const rawOut = await ffmpeg.readFile(outName);
  const rawBytes =
    rawOut instanceof Uint8Array
      ? rawOut
      : new TextEncoder().encode(String(rawOut));
  const safeCopy = new Uint8Array(rawBytes.byteLength);
  safeCopy.set(rawBytes);

  // Clean up virtual FS files
  for (const fname of frameNames) {
    await ffmpeg.deleteFile(fname).catch(() => {});
  }
  await ffmpeg.deleteFile(outName).catch(() => {});

  onProgress?.(100);
  onStatus?.('MP4 export ready.');
  return {
    blob: new Blob([safeCopy.buffer], { type: 'video/mp4' }),
    durationSec,
  };
}
