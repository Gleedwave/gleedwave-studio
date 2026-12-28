/**
 * Hardware-Accelerated WebCodecs + MediaBunny Export Engine for Gleedwave Cut.
 *
 * Primary fast path for 720p / 1080p / 2K / 4K @ 24/30/60fps MP4 (H.264) & WebM (VP9)
 * exports with non-blocking frame scheduling, full 12-mode compositing blend modes,
 * Split-Screen template masks, WYSIWYG text & captions, and Auto-Ducked audio mixdown.
 *
 * Automatically yields to ffmpeg.wasm fallback if WebCodecs is unavailable or for
 * non-WebCodecs formats (GIF, MP3, WAV).
 */

import {
  compositingStack,
  isLaneVisible,
  laneClips,
  resolveLanes,
  type LaneClipSets,
  type LayerVisibility,
} from './compositing';
import { buildLiveGradeCss } from './colorUtils';
import { evaluateSpeedRamp } from './keyframeEngine';
import {
  collectDialogueIntervals,
  evaluateDuckingGainAtTime,
} from './openReelEngines';
import { drawOverlayClip, loadOverlayImage } from './overlayRender';
import { SPLIT_SCREEN_TEMPLATE_BY_ID } from './splitScreenTemplates';
import type { CaptionCue, CaptionStyle } from './srtUtils';
import { drawTextClip, ensureClipFontLoaded, textScaleForWidth } from './textEngine';
import {
  blendModeToCanvasOp,
  type AudioChannelState,
  type AudioClip,
  type DeliverSettings,
  type ExtraTrack,
  type LaneId,
  type MediaAsset,
  type OverlayClip,
  type ReframeMode,
  type SplitScreenLayoutState,
  type TextClip,
  type VideoClip,
} from './types';

export interface MediaBunnyExportArgs {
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
  splitScreen?: SplitScreenLayoutState | null;
  reframeMode: ReframeMode;
  inPoint?: number | null;
  outPoint?: number | null;
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  settings: DeliverSettings;
  signal?: AbortSignal;
  onStatus: (msg: string) => void;
  onProgress: (pct: number) => void;
}

export interface MediaBunnyExportResult {
  blob: Blob;
  ext: string;
  engine: 'webcodecs';
}

/**
 * Returns true if the requested settings can be handled by the WebCodecs + MediaBunny path.
 */
export function canUseMediaBunnyExport(settings: DeliverSettings): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  if (typeof w.VideoEncoder !== 'function') return false;
  const fmt = settings.format ?? 'mp4';
  return fmt === 'mp4' || fmt === 'webm';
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

async function loadMediaElement(
  asset: MediaAsset,
): Promise<HTMLVideoElement | HTMLImageElement | null> {
  if (asset.kind === 'image') {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = asset.url;
    });
  }
  if (asset.kind === 'video') {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';
      const done = () => {
        v.removeEventListener('loadeddata', done);
        v.removeEventListener('error', fail);
        resolve(v);
      };
      const fail = () => {
        v.removeEventListener('loadeddata', done);
        v.removeEventListener('error', fail);
        resolve(null);
      };
      v.addEventListener('loadeddata', done, { once: true });
      v.addEventListener('error', fail, { once: true });
      v.src = asset.url;
      v.load();
      window.setTimeout(done, 1500);
    });
  }
  return null;
}

function drawFittedMedia(
  ctx: CanvasRenderingContext2D,
  el: HTMLVideoElement | HTMLImageElement,
  outW: number,
  outH: number,
  mode: ReframeMode,
) {
  const sw = el instanceof HTMLVideoElement ? el.videoWidth || outW : el.naturalWidth || outW;
  const sh = el instanceof HTMLVideoElement ? el.videoHeight || outH : el.naturalHeight || outH;
  if (sw <= 0 || sh <= 0) return;
  const scale =
    mode === 'fill' ? Math.max(outW / sw, outH / sh) : Math.min(outW / sw, outH / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(el, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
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
  } else if (shape === 'rounded') {
    const pad = Math.min(w, h) * 0.06;
    const rad = Math.min(w, h) * 0.08;
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, rad);
  } else if (shape === 'split-left') {
    ctx.rect(0, 0, w / 2, h);
  } else {
    ctx.rect(0, 0, w, h);
  }
  ctx.clip();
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

  if (style.bgColor && style.bgColor !== 'transparent') {
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = style.bgColor;
    ctx.beginPath();
    ctx.roundRect((outW - boxW) / 2, centerY - boxH / 2, boxW, boxH, Math.round(10 * scale));
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = style.color || '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = Math.round(6 * scale);
  const startY = centerY - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, outW / 2, startY + idx * lineH, outW * 0.86);
  });
  ctx.restore();
}

/**
 * Offline Audio Mixdown via OfflineAudioContext including per-clip volume,
 * fades, channel gain/mute/solo, and live Auto-Ducking under dialogue tracks.
 */
async function mixTimelineAudioOffline(
  args: MediaBunnyExportArgs,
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

  const sources: {
    blob: Blob;
    start: number;
    duration: number;
    sourceStart: number;
    speed: number;
    gain: number;
    fadeIn: number;
    fadeOut: number;
    track: 'V1' | 'A1' | 'A2';
    autoDuck: boolean;
    duckSens: number;
    duckDb: number;
  }[] = [];

  for (const c of args.v1Clips) {
    if (c.kind !== 'video' || c.audioDetached) continue;
    const asset = args.mediaBin.get(c.mediaId);
    if (!asset?.blob) continue;
    const g = c.volume * chGain('V1');
    if (g <= 0.005) continue;
    sources.push({
      blob: asset.blob,
      start: c.start,
      duration: c.duration,
      sourceStart: c.sourceStart,
      speed: c.speed || 1,
      gain: g,
      fadeIn: c.fadeIn,
      fadeOut: c.fadeOut,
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
      if (c.muted || c.volume <= 0.005) continue;
      const asset = args.mediaBin.get(c.mediaId);
      if (!asset?.blob) continue;
      sources.push({
        blob: asset.blob,
        start: c.start,
        duration: c.duration,
        sourceStart: c.sourceStart,
        speed: c.speed || 1,
        gain: c.volume * trackGain,
        fadeIn: c.fadeIn,
        fadeOut: c.fadeOut,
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

      // Sample ducking + fade envelope in 50ms steps for smooth offline automation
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

      const stepSec = 0.05;
      const steps = Math.max(2, Math.ceil(playDur / stepSec));
      for (let i = 0; i <= steps; i += 1) {
        const localT = Math.min(playDur, i * stepSec);
        const absT = rangeStart + clipLocalStart + localT;
        const relClipT = offsetTrim + localT;
        let env = src.gain;
        if (src.fadeIn > 0.02 && relClipT < src.fadeIn) {
          env *= Math.max(0, relClipT / src.fadeIn);
        }
        if (src.fadeOut > 0.02 && src.duration - relClipT < src.fadeOut) {
          env *= Math.max(0, (src.duration - relClipT) / src.fadeOut);
        }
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
 * Exports the timeline using WebCodecs + MediaBunny (hardware-accelerated MP4/WebM).
 */
export async function exportTimelineWithMediaBunny(
  args: MediaBunnyExportArgs,
): Promise<MediaBunnyExportResult> {
  const { settings, onStatus, onProgress, signal } = args;
  const fmt = settings.format === 'webm' ? 'webm' : 'mp4';
  const outW = Math.max(320, Math.round((settings.width || 1920) / 2) * 2);
  const outH = Math.max(320, Math.round((settings.height || 1080) / 2) * 2);
  const outFps = Math.max(24, Math.min(60, settings.fps || 30));
  const bitrateBps = Math.max(1_500_000, (settings.bitrateKbps || 12000) * 1000);

  const allEnds = [
    ...args.v1Clips.map((c) => c.start + c.duration),
    ...args.v2Clips.map((c) => c.start + c.duration),
    ...args.t1Clips.map((c) => c.start + c.duration),
    ...args.o1Clips.map((c) => c.start + c.duration),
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
  const totalFrames = Math.max(1, Math.ceil(rangeDur * outFps));

  onStatus(`Initializing Hardware WebCodecs (${fmt.toUpperCase()} ${outW}×${outH} @ ${outFps}fps)…`);
  onProgress(3);

  const mb = await import('mediabunny');
  const format = fmt === 'webm' ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format, target });

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for WebCodecs export.');

  // Pick hardware-capable video codec supported by the browser
  const preferredCodecs: ('avc' | 'vp9' | 'vp8')[] = fmt === 'webm' ? ['vp9', 'vp8'] : ['avc'];
  const videoCodec = await mb.getFirstEncodableVideoCodec(preferredCodecs, {
    width: outW,
    height: outH,
    bitrate: bitrateBps,
  });
  if (!videoCodec) {
    throw new Error(`WebCodecs cannot encode ${fmt.toUpperCase()} at ${outW}×${outH}.`);
  }

  const videoSource = new mb.CanvasSource(canvas, {
    codec: videoCodec,
    bitrate: bitrateBps,
    hardwareAcceleration: 'prefer-hardware',
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: outFps });

  // Mix timeline audio offline (with Auto-Ducking) and attach audio track if present
  onStatus('Mixing audio tracks & Auto-Ducking envelope…');
  const mixedAudio = await mixTimelineAudioOffline(args, rangeStart, rangeDur).catch(() => null);
  let audioSource: InstanceType<typeof mb.AudioBufferSource> | null = null;
  if (mixedAudio) {
    const audioCodec = await mb.getFirstEncodableAudioCodec(
      fmt === 'webm' ? ['opus'] : ['aac', 'opus'],
    );
    if (audioCodec) {
      audioSource = new mb.AudioBufferSource({
        codec: audioCodec,
        bitrate: 192_000,
      });
      output.addAudioTrack(audioSource);
    }
  }

  // Preload visual media elements, overlay images, and text fonts
  onStatus('Preparing media & fonts for WebCodecs export…');
  const loadedMedia = new Map<string, HTMLVideoElement | HTMLImageElement>();
  const neededIds = new Set<string>();
  args.v1Clips.forEach((c) => neededIds.add(c.mediaId));
  args.v2Clips.forEach((c) => neededIds.add(c.mediaId));
  args.splitScreen?.slots.forEach((s) => {
    if (s.mediaId) neededIds.add(s.mediaId);
  });

  for (const id of neededIds) {
    const asset = args.mediaBin.get(id);
    if (!asset) continue;
    const el = await loadMediaElement(asset);
    if (el) loadedMedia.set(id, el);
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

  try {
    for (let f = 0; f < totalFrames; f += 1) {
      if (signal?.aborted) {
        throw new Error('Export canceled by user.');
      }
      const relTime = f * frameDur;
      const absTime = rangeStart + relTime;

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.filter = 'none';
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, outW, outH);
      ctx.restore();

      // Split-Screen template rendering (when active)
      const splitTpl = args.splitScreen
        ? SPLIT_SCREEN_TEMPLATE_BY_ID[args.splitScreen.templateId] ?? null
        : null;
      if (args.splitScreen && splitTpl) {
        ctx.save();
        ctx.fillStyle = args.splitScreen.borderColor || '#0f172a';
        ctx.fillRect(0, 0, outW, outH);
        for (const slot of splitTpl.slots) {
          const slotMedia = args.splitScreen.slots.find((s) => s.slotIndex === slot.index);
          const el = slotMedia?.mediaId ? loadedMedia.get(slotMedia.mediaId) : null;
          if (!el) continue;
          if (el instanceof HTMLVideoElement) {
            await seekVideoElement(el, absTime % Math.max(0.5, el.duration || 10));
          }
          ctx.save();
          ctx.beginPath();
          slot.polygon.forEach(([px, py], idx) => {
            const x = (px / 100) * outW;
            const y = (py / 100) * outH;
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.clip();
          drawFittedMedia(ctx, el, outW, outH, 'fill');
          ctx.restore();
        }
        if (args.splitScreen.borderWidth > 0) {
          ctx.strokeStyle = args.splitScreen.borderColor || '#0f172a';
          ctx.lineWidth = Math.max(1, (args.splitScreen.borderWidth / 720) * outH);
          for (const slot of splitTpl.slots) {
            ctx.beginPath();
            slot.polygon.forEach(([px, py], idx) => {
              const x = (px / 100) * outW;
              const y = (py / 100) * outH;
              if (idx === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.closePath();
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Composite all visual lanes bottom → top
      for (const lane of stack) {
        if (!isLaneVisible(lane, vis)) continue;
        if (lane.kind === 'text' && !settings.burnTextOverlays) continue;
        const clips = laneClips(lane, sets).filter(
          (c) => absTime >= c.start && absTime <= c.start + c.duration,
        );

        if (lane.kind === 'video') {
          for (const raw of clips) {
            const clip = raw as VideoClip;
            if (args.splitScreen && lane.id === 'V1') continue;
            const el = loadedMedia.get(clip.mediaId);
            if (!el) continue;

            if (el instanceof HTMLVideoElement) {
              const localT = Math.max(0, absTime - clip.start);
              const norm = Math.min(1, localT / Math.max(0.05, clip.duration));
              const rate =
                clip.speedRampPreset && clip.speedRampPreset !== 'constant' && clip.speedRampPoints
                  ? evaluateSpeedRamp(clip.speedRampPoints, norm, clip.speed || 1)
                  : clip.speed || 1;
              const rawSrc = clip.reverse
                ? clip.sourceStart + Math.max(0, clip.duration * rate - localT * rate)
                : clip.sourceStart + localT * rate;
              await seekVideoElement(el, rawSrc);
            }

            let alpha = Math.max(0, Math.min(1, clip.opacity));
            const localT = absTime - clip.start;
            if (clip.fadeIn > 0.02 && localT < clip.fadeIn) {
              alpha *= Math.max(0, localT / clip.fadeIn);
            }
            if (clip.fadeOut > 0.02 && clip.duration - localT < clip.fadeOut) {
              alpha *= Math.max(0, (clip.duration - localT) / clip.fadeOut);
            }

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.globalCompositeOperation = blendModeToCanvasOp(clip.blendMode);
            ctx.filter = buildLiveGradeCss(clip.color).filter || 'none';

            applyMaskClipPath(ctx, clip, outW, outH);

            const tr = clip.transform;
            ctx.translate(
              outW / 2 + (tr.posX / 100) * outW,
              outH / 2 + (tr.posY / 100) * outH,
            );
            if (Math.abs(tr.rotation) > 0.05) {
              ctx.rotate((tr.rotation * Math.PI) / 180);
            }
            ctx.scale(
              (clip.flipH ? -1 : 1) * (tr.scale || 1),
              (clip.flipV ? -1 : 1) * (tr.scale || 1),
            );
            ctx.translate(-outW / 2, -outH / 2);
            drawFittedMedia(ctx, el, outW, outH, args.reframeMode);
            ctx.restore();
          }
        } else if (lane.kind === 'overlay') {
          for (const raw of clips) {
            const ov = raw as OverlayClip;
            const img = ov.imageUrl ? loadedOverlays.get(ov.imageUrl) ?? null : null;
            drawOverlayClip(ctx, ov, { width: outW, height: outH, time: absTime, image: img });
          }
        } else if (lane.kind === 'text') {
          for (const raw of clips) {
            const tc = raw as TextClip;
            if (!tc.text.trim()) continue;
            drawTextClip(ctx, tc, {
              width: outW,
              height: outH,
              scale: textScale,
              time: absTime,
            });
          }
        }
      }

      // Burned-in captions
      if (settings.burnCaptions && args.captionsVisible && args.captionCues.length > 0) {
        const activeCue = args.captionCues.find((c) => absTime >= c.start && absTime <= c.end);
        if (activeCue) {
          drawCaptionOverlay(ctx, activeCue, args.captionStyle, outW, outH);
        }
      }

      await videoSource.add(relTime, frameDur);

      if (f % 3 === 0 || f === totalFrames - 1) {
        const pct = Math.min(96, Math.round(8 + ((f + 1) / totalFrames) * 88));
        onProgress(pct);
        onStatus(`Encoding WebCodecs frame ${f + 1}/${totalFrames} (${outW}×${outH} ${outFps}fps)…`);
        // Yield to keep UI responsive & non-blocking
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
    return {
      blob: new Blob([buf], { type: fmt === 'webm' ? 'video/webm' : 'video/mp4' }),
      ext: fmt,
      engine: 'webcodecs',
    };
  } finally {
    // Release temporary video elements
    for (const el of loadedMedia.values()) {
      if (el instanceof HTMLVideoElement) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
    }
  }
}
