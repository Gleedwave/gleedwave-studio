import type { FFmpeg } from '@ffmpeg/ffmpeg';
import {
  isLaneVisible,
  laneClips,
  type LaneClipSets,
  type LaneInfo,
  type LayerVisibility,
} from './compositing';
import { drawOverlayClip, loadOverlayImage } from './overlayRender';
import { drawTextClip, ensureClipFontLoaded, textScaleForWidth } from './textEngine';
import type { MediaAsset, OverlayClip, TextClip, VideoClip } from './types';

/** A span of the clip timeline rendered either as one static PNG or a per-frame PNG sequence. */
export interface TextSegment {
  /** Absolute timeline start / end (seconds). */
  t0: number;
  t1: number;
  /** 1 = static PNG; >1 = per-frame sequence at the export fps. */
  frames: number;
}

/**
 * Splits a text clip into animated windows (fade / slide / pop / glitch intro, fade-out
 * outro, whole-clip typewriter) that need per-frame rendering, and a static middle
 * that needs a single PNG. Mirrors the time model in `drawTextClip`.
 */
export function planTextSegments(clip: TextClip, fps: number): TextSegment[] {
  const dur = Math.max(0.05, clip.duration);
  const anim = clip.animation ?? 'none';
  const animDur = Math.min(0.45, Math.max(0.18, dur * 0.25));
  const fi = Math.max(0, clip.fadeIn ?? 0);
  const fo = Math.max(0, clip.fadeOut ?? 0);
  const n = (sec: number) => Math.max(1, Math.ceil(sec * fps));
  if (anim === 'typewriter') {
    return [{ t0: clip.start, t1: clip.start + dur, frames: n(dur) }];
  }
  const introEnd = Math.min(dur, Math.max(fi, anim !== 'none' ? animDur : 0));
  const outroStart = fo > 0 ? Math.max(introEnd, dur - fo) : dur;
  const segs: TextSegment[] = [];
  if (introEnd > 0.001) {
    segs.push({ t0: clip.start, t1: clip.start + introEnd, frames: n(introEnd) });
  }
  if (outroStart - introEnd > 0.001) {
    segs.push({ t0: clip.start + introEnd, t1: clip.start + outroStart, frames: 1 });
  }
  if (dur - outroStart > 0.001) {
    segs.push({ t0: clip.start + outroStart, t1: clip.start + dur, frames: n(dur - outroStart) });
  }
  if (segs.length === 0) segs.push({ t0: clip.start, t1: clip.start + dur, frames: 1 });
  return segs;
}

/** Exact frame time used to render frame `k` of a segment (static PNGs use the midpoint). */
export function segmentFrameTime(seg: TextSegment, k: number, fps: number): number {
  return seg.frames === 1 ? (seg.t0 + seg.t1) / 2 : Math.min(seg.t1 - 0.0005, seg.t0 + k / fps);
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}

async function canvasPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
}

export interface LaneCompositeState {
  inputArgs: string[];
  filterSteps: string[];
  inputIndex: number;
  cleanupFiles: string[];
}

export interface LaneCompositeArgs {
  ffmpeg: FFmpeg;
  /** Visual lanes bottom → top, including V1. */
  stack: LaneInfo[];
  sets: LaneClipSets;
  vis: LayerVisibility;
  mediaBin: Map<string, MediaAsset>;
  outW: number;
  outH: number;
  outFps: number;
  totalDur: number;
  /** Filter label of the already-concatenated V1 sequence. */
  baseLabel: string;
  state: LaneCompositeState;
  stageAsset: (asset: MediaAsset) => Promise<string>;
  burnText: boolean;
  onStatus: (msg: string) => void;
}

export interface LaneCompositeResult {
  label: string;
  /** Bottom → top lane ids that were composited (for diagnostics / tests). */
  order: string[];
  textFrames: number;
}

function laneHasContent(lane: LaneInfo, args: LaneCompositeArgs): boolean {
  if (lane.id === 'V1') return true;
  if (!isLaneVisible(lane, args.vis)) return false;
  if (lane.kind === 'text' && !args.burnText) return false;
  return laneClips(lane, args.sets).length > 0;
}

/**
 * Composites every visual lane (V1, V2, extra video lanes, overlay lanes, text lanes)
 * in the exact bottom→top order of the timeline's track order, so z-order in the
 * exported file matches the live preview.
 */
export async function compositeLanes(args: LaneCompositeArgs): Promise<LaneCompositeResult> {
  const { ffmpeg, stack, state, outW, outH, outFps } = args;
  const order: string[] = [];
  let textFrames = 0;
  let cur: string | null = null;
  let n = 0;
  const newLabel = () => `[lc${n++}]`;

  const v1Pos = stack.findIndex((l) => l.id === 'V1');
  const hasBelow = stack.slice(0, Math.max(0, v1Pos)).some((l) => laneHasContent(l, args));
  if (hasBelow) {
    const idx = state.inputIndex++;
    state.inputArgs.push(
      '-f',
      'lavfi',
      '-t',
      Math.max(0.5, args.totalDur).toFixed(2),
      '-i',
      `color=c=black:s=${outW}x${outH}:r=${outFps}`,
    );
    cur = '[lcblk]';
    state.filterSteps.push(`[${idx}:v]format=yuv420p${cur}`);
  }

  const overlayOnto = (stream: string, opts: string) => {
    const out = newLabel();
    state.filterSteps.push(`${cur}${stream}overlay=${opts}${out}`);
    cur = out;
  };

  const writePng = async (name: string, bytes: Uint8Array) => {
    await ffmpeg.writeFile(name, bytes);
    state.cleanupFiles.push(name);
  };

  for (const lane of stack) {
    if (lane.id === 'V1') {
      if (cur === null) cur = args.baseLabel;
      else overlayOnto(args.baseLabel, 'x=0:y=0:eof_action=pass');
      order.push('V1');
      continue;
    }
    if (!laneHasContent(lane, args)) continue;
    if (cur === null) continue;
    const clips = laneClips(lane, args.sets).sort((a, b) => a.start - b.start);

    if (lane.kind === 'video') {
      for (const raw of clips) {
        const clip = raw as VideoClip;
        const asset = args.mediaBin.get(clip.mediaId);
        if (!asset) continue;
        args.onStatus(`Compositing ${lane.id}: ${clip.name}…`);
        const fsName = await args.stageAsset(asset);
        const idx = state.inputIndex++;
        const segDur = Math.max(0.2, clip.duration);
        const srcDur = Math.max(0.2, segDur * clip.speed);
        if (clip.kind === 'image') {
          state.inputArgs.push('-loop', '1', '-t', segDur.toFixed(2), '-i', fsName);
        } else {
          state.inputArgs.push('-ss', clip.sourceStart.toFixed(2), '-t', srcDur.toFixed(2), '-i', fsName);
        }
        const g = clip.color;
        const chain: string[] = [];
        if (clip.kind === 'video' && clip.reverse) chain.push('reverse');
        chain.push(
          clip.kind === 'video' && Math.abs(clip.speed - 1) > 0.01
            ? `setpts=(PTS-STARTPTS)/${clip.speed.toFixed(3)}`
            : 'setpts=PTS-STARTPTS',
          `fps=${outFps}`,
        );
        if (g) {
          const bright = Math.max(-0.65, Math.min(0.65, g.exposure * 0.18 + (g.shadows + g.highlights) * 0.0008));
          const contrast = Math.max(0.3, Math.min(2.2, g.contrast / 100));
          const sat = Math.max(0, Math.min(2.5, (g.saturation + (g.vibrance ?? 0) * 0.45) / 100));
          if (Math.abs(bright) > 0.01 || Math.abs(contrast - 1) > 0.01 || Math.abs(sat - 1) > 0.01) {
            chain.push(`eq=brightness=${bright.toFixed(3)}:contrast=${contrast.toFixed(2)}:saturation=${sat.toFixed(2)}`);
          }
        }
        const t = clip.transform;
        const S = Math.max(0.05, t.scale);
        chain.push(
          'format=rgba',
          `scale=${outW}:${outH}:force_original_aspect_ratio=decrease`,
          `scale=trunc(iw*${S.toFixed(3)}/2)*2:trunc(ih*${S.toFixed(3)}/2)*2`,
        );
        if (clip.flipH) chain.push('hflip');
        if (clip.flipV) chain.push('vflip');
        if (Math.abs(t.rotation) > 0.1) {
          const rad = ((t.rotation * Math.PI) / 180).toFixed(5);
          chain.push(`rotate=a=${rad}:c=none:ow=rotw(${rad}):oh=roth(${rad})`);
        }
        if (clip.opacity < 0.99) {
          chain.push(`colorchannelmixer=aa=${Math.max(0.02, clip.opacity).toFixed(2)}`);
        }
        chain.push(`setpts=PTS+${clip.start.toFixed(3)}/TB`);
        if (clip.fadeIn > 0.05) {
          chain.push(
            `fade=t=in:st=${clip.start.toFixed(3)}:d=${Math.min(clip.fadeIn, segDur / 2).toFixed(2)}:alpha=1`,
          );
        }
        if (clip.fadeOut > 0.05) {
          const fd = Math.min(clip.fadeOut, segDur / 2);
          chain.push(`fade=t=out:st=${(clip.start + segDur - fd).toFixed(3)}:d=${fd.toFixed(2)}:alpha=1`);
        }
        const sl = `[lv${n}_${idx}]`;
        state.filterSteps.push(`[${idx}:v]${chain.join(',')}${sl}`);
        const x = `(W-w)/2+(${(t.posX / 100).toFixed(4)})*W`;
        const y = `(H-h)/2+(${(t.posY / 100).toFixed(4)})*H`;
        const blendEntry = clip.blendMode && clip.blendMode !== 'normal'
          ? {
              multiply: 'multiply',
              screen: 'screen',
              overlay: 'overlay',
              darken: 'darken',
              lighten: 'lighten',
              'color-dodge': 'dodge',
              'color-burn': 'burn',
              'soft-light': 'softlight',
              'hard-light': 'hardlight',
              difference: 'difference',
              exclusion: 'exclusion',
            }[clip.blendMode]
          : undefined;
        if (blendEntry) {
          const placed = newLabel();
          state.filterSteps.push(
            `color=c=black@0:s=${outW}x${outH}:r=${outFps},format=rgba[bg${n}];[bg${n}]${sl}overlay=x='${x}':y='${y}':eof_action=pass:format=auto${placed}`,
          );
          const blended = newLabel();
          state.filterSteps.push(
            `${cur}${placed}blend=all_mode=${blendEntry}:all_opacity=${Math.max(0.05, clip.opacity).toFixed(2)}:enable='between(t,${clip.start.toFixed(3)},${(clip.start + segDur).toFixed(3)})'${blended}`,
          );
          cur = blended;
        } else {
          overlayOnto(
            sl,
            `x='${x}':y='${y}':enable='between(t,${clip.start.toFixed(3)},${(clip.start + segDur).toFixed(3)})':eof_action=pass:format=auto`,
          );
        }
      }
      order.push(lane.id);
      continue;
    }

    if (lane.kind === 'overlay') {
      for (const raw of clips) {
        const clip = raw as OverlayClip;
        const cv = makeCanvas(outW, outH);
        if (!cv) continue;
        const image = clip.imageUrl ? await loadOverlayImage(clip.imageUrl) : null;
        drawOverlayClip(cv.ctx, clip, { width: outW, height: outH, time: clip.start, image });
        const bytes = await canvasPng(cv.canvas);
        if (bytes.byteLength === 0) continue;
        const name = `ov_${lane.id}_${clip.id}.png`;
        await writePng(name, bytes);
        const idx = state.inputIndex++;
        state.inputArgs.push('-i', name);
        overlayOnto(
          `[${idx}:v]`,
          `x=0:y=0:enable='between(t,${clip.start.toFixed(3)},${(clip.start + clip.duration).toFixed(3)})':eof_action=repeat`,
        );
      }
      order.push(lane.id);
      continue;
    }

    // Text lane: static PNG for steady-state spans, per-frame PNG sequence for animated spans.
    if (lane.kind === 'text') {
      const scale = textScaleForWidth(outW);
      for (const raw of clips) {
        const clip = raw as TextClip;
        if (clip.text.trim().length === 0) continue;
        await ensureClipFontLoaded(clip);
        const cv = makeCanvas(outW, outH);
        if (!cv) continue;
        const segs = planTextSegments(clip, outFps);
        for (let si = 0; si < segs.length; si += 1) {
          const seg = segs[si];
          args.onStatus(`Rendering ${lane.id} title "${clip.text.slice(0, 24)}" (${si + 1}/${segs.length})…`);
          const base = `tx_${lane.id}_${clip.id}_${si}`;
          for (let k = 0; k < seg.frames; k += 1) {
            cv.ctx.clearRect(0, 0, outW, outH);
            drawTextClip(cv.ctx, clip, {
              width: outW,
              height: outH,
              scale,
              time: segmentFrameTime(seg, k, outFps),
            });
            const bytes = await canvasPng(cv.canvas);
            await writePng(
              seg.frames === 1 ? `${base}.png` : `${base}_${String(k).padStart(4, '0')}.png`,
              bytes,
            );
            textFrames += 1;
          }
          const idx = state.inputIndex++;
          const win = `enable='between(t,${seg.t0.toFixed(3)},${seg.t1.toFixed(3)})':eof_action=repeat`;
          if (seg.frames === 1) {
            state.inputArgs.push('-i', `${base}.png`);
            overlayOnto(`[${idx}:v]`, `x=0:y=0:${win}`);
          } else {
            state.inputArgs.push('-framerate', String(outFps), '-start_number', '0', '-i', `${base}_%04d.png`);
            const sl = `[ts${n}_${idx}]`;
            state.filterSteps.push(`[${idx}:v]format=rgba,setpts=PTS-STARTPTS+${seg.t0.toFixed(3)}/TB${sl}`);
            overlayOnto(sl, `x=0:y=0:${win}`);
          }
        }
      }
      order.push(lane.id);
    }
  }

  return { label: cur ?? args.baseLabel, order, textFrames };
}
