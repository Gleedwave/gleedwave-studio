import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { getColorPresetById } from '../lib/colorPresets';
import { loadGoogleFontCoepSafe } from '../lib/googleFonts';
import { resolveEffectiveTextDirection } from '../lib/multilingualFonts';
import { waitForFontsReady } from '../utils/fontLibrary';
import {
  type AudioChannelState,
  type AudioClip,
  type CaptionCue,
  type CaptionStyle,
  type DeliverSettings,
  type MediaAsset,
  type ReframeMode,
  type TextClip,
  type VideoClip,
  dbToGain,
} from './types';

interface FfmpegManifest {
  coreUrl: string;
  wasmParts: string[];
  totalBytes: number;
}

export interface DeliverExportOptions {
  ffmpeg: FFmpeg;
  mediaBin: Map<string, MediaAsset>;
  v1Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  t1Visible: boolean;
  captionCues?: CaptionCue[];
  captionStyle?: CaptionStyle;
  captionsVisible?: boolean;
  brandAccentColor?: string;
  reframeMode?: ReframeMode;
  reframeFocusX?: number;
  reframeFocusY?: number;
  inPoint?: number | null;
  outPoint?: number | null;
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  settings: DeliverSettings;
  selectedV1Clip: VideoClip | null;
  onStatus: (msg: string) => void;
  onProgress: (pct: number) => void;
}

function getFileExtension(name: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(name);
  return match ? match[1].toLowerCase() : 'mp4';
}

function isChannelAudible(
  track: 'V1' | 'A1' | 'A2',
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>,
): boolean {
  const anySolo =
    channels.V1.solo || channels.A1.solo || channels.A2.solo;
  const ch = channels[track];
  if (ch.muted) return false;
  if (anySolo && !ch.solo) return false;
  return true;
}

function buildAtempoChain(speed: number): string[] {
  const clamped = Math.max(0.25, Math.min(4, speed));
  if (Math.abs(clamped - 1) < 0.01) return [];
  const filters: string[] = [];
  let remaining = clamped;
  while (remaining > 2) {
    filters.push('atempo=2.0');
    remaining /= 2;
  }
  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining *= 2;
  }
  filters.push(`atempo=${remaining.toFixed(3)}`);
  return filters;
}

/**
 * Loads the self-hosted chunked ffmpeg.wasm core from /ffmpeg-core/manifest.json
 * (100% same-origin, COEP-safe, every file strictly under Cloudflare's 25 MiB limit).
 */
export async function loadSelfHostedFfmpeg(
  onStatus: (msg: string) => void,
  onProgress: (pct: number) => void,
  onLog: (line: string) => void,
): Promise<FFmpeg> {
  onProgress(8);
  onStatus('Fetching self-hosted ffmpeg.wasm manifest…');

  const manifestRes = await fetch('/ffmpeg-core/manifest.json');
  if (!manifestRes.ok) {
    throw new Error(
      `Failed to fetch /ffmpeg-core/manifest.json (${manifestRes.status})`,
    );
  }
  const manifest = (await manifestRes.json()) as FfmpegManifest;

  onStatus('Loading self-hosted ffmpeg-core.js & chunked WASM…');
  const [coreRes, ...partResponses] = await Promise.all([
    fetch(manifest.coreUrl),
    ...manifest.wasmParts.map((partUrl) => fetch(partUrl)),
  ]);

  if (!coreRes.ok) {
    throw new Error(`Failed to fetch ${manifest.coreUrl} (${coreRes.status})`);
  }
  for (const partRes of partResponses) {
    if (!partRes.ok) {
      throw new Error(`Failed to fetch WASM chunk (${partRes.status})`);
    }
  }

  onProgress(52);
  const coreText = await coreRes.text();
  const partBuffers = await Promise.all(partResponses.map((r) => r.arrayBuffer()));
  onProgress(78);

  const coreBlobUrl = URL.createObjectURL(
    new Blob([coreText], { type: 'text/javascript' }),
  );
  const wasmBlobUrl = URL.createObjectURL(
    new Blob(partBuffers, { type: 'application/wasm' }),
  );

  const ffmpeg = new FFmpeg();
  ffmpeg.on('log', ({ message }) => {
    if (message.trim()) onLog(message.trim());
  });
  ffmpeg.on('progress', ({ progress }) => {
    if (Number.isFinite(progress)) {
      onProgress(Math.min(100, Math.max(0, Math.round(progress * 100))));
    }
  });

  onStatus('Initializing FFmpeg WebAssembly worker…');
  await ffmpeg.load({
    coreURL: coreBlobUrl,
    wasmURL: wasmBlobUrl,
  });

  URL.revokeObjectURL(coreBlobUrl);
  URL.revokeObjectURL(wasmBlobUrl);
  onProgress(100);
  onStatus('ffmpeg.wasm loaded and ready locally.');
  return ffmpeg;
}

/**
 * Renders a T1 title / lower-third to a crisp transparent PNG matching the exact
 * Deliver output dimensions so FFmpeg's built-in `overlay` filter composites it
 * reliably with zero external font files required.
 */
async function renderTextOverlayPng(
  clip: TextClip,
  width: number,
  height: number,
): Promise<Uint8Array> {
  const fontStack =
    clip.fontFamily || '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  if (clip.fontFamily) {
    await loadGoogleFontCoepSafe(clip.fontFamily);
    await waitForFontsReady([{ fontFamily: clip.fontFamily, fontWeight: 700 }]);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();

  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.globalAlpha = clip.opacity;

  const scaleFactor = width / 720;
  const fontSize = Math.max(20, Math.round(clip.fontSize * scaleFactor));
  const subSize = Math.max(14, Math.round(fontSize * 0.56));
  const text = clip.text.trim() || 'Title';
  const sub = clip.subtitle?.trim() || '';

  ctx.font = `700 ${fontSize}px ${fontStack}`;
  const mainWidth = ctx.measureText(text).width;
  ctx.font = `500 ${subSize}px ${fontStack}`;
  const subWidth = sub ? ctx.measureText(sub).width : 0;

  const padX = Math.round(28 * scaleFactor);
  const padY = Math.round(14 * scaleFactor);
  const boxW = Math.min(width * 0.9, Math.max(mainWidth, subWidth) + padX * 2);
  const boxH = Math.ceil(fontSize * 1.25 + (sub ? subSize * 1.4 : 0) + padY * 2);

  const cx = (clip.posX / 100) * width;
  const cy = (clip.posY / 100) * height;
  const bx = Math.max(12, Math.min(width - boxW - 12, cx - boxW / 2));
  const by = Math.max(12, Math.min(height - boxH - 12, cy - boxH / 2));

  if (clip.pillBg !== false) {
    ctx.fillStyle = clip.bgColor;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, Math.round(14 * scaleFactor));
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = resolveEffectiveTextDirection(
    text,
    clip.textDirection,
    clip.fontFamily,
  );
  ctx.fillStyle = clip.color;
  if (clip.textShadow !== false) {
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
  } else {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
  }
  ctx.font = `700 ${fontSize}px ${fontStack}`;
  ctx.fillText(
    text,
    bx + boxW / 2,
    sub ? by + padY + fontSize * 0.62 : by + boxH / 2,
    boxW - padX,
  );

  if (sub) {
    ctx.globalAlpha = clip.opacity * 0.85;
    ctx.font = `500 ${subSize}px ${fontStack}`;
    ctx.fillText(
      sub,
      bx + boxW / 2,
      by + boxH - padY - subSize * 0.55,
      boxW - padX,
    );
  }
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) return new Uint8Array();
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Renders a single SRT caption cue to a crisp transparent PNG matching output dimensions
 * so ffmpeg.wasm composites captions with zero external font files required.
 */
async function renderCaptionOverlayPng(
  cue: CaptionCue,
  style: CaptionStyle,
  width: number,
  height: number,
  brandAccentColor?: string,
): Promise<Uint8Array> {
  const fontStack =
    style.fontFamily || '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  if (style.fontFamily) {
    await loadGoogleFontCoepSafe(style.fontFamily);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();

  ctx.clearRect(0, 0, width, height);
  const scaleFactor = Math.min(width, height) / 720;
  const fontSize = Math.max(20, Math.round(style.fontSize * scaleFactor * 1.15));
  const lineHeight = Math.round(fontSize * 1.32);
  ctx.font = `700 ${fontSize}px ${fontStack}`;
  ctx.direction = resolveEffectiveTextDirection(cue.text, 'auto', style.fontFamily);

  const maxLineW = Math.round(width * 0.84);
  const rawLines = cue.text.trim().split('\n');
  const wrappedLines: string[] = [];
  for (const rawLine of rawLines) {
    const words = rawLine.trim().split(/\s+/);
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width > maxLineW && current) {
        wrappedLines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) wrappedLines.push(current);
  }
  if (wrappedLines.length === 0) return new Uint8Array();

  const widest = Math.max(...wrappedLines.map((l) => ctx.measureText(l).width));
  const padX = Math.round(24 * scaleFactor);
  const padY = Math.round(12 * scaleFactor);
  const boxW = Math.min(width * 0.92, widest + padX * 2);
  const boxH = wrappedLines.length * lineHeight + padY * 2;
  const bx = Math.round((width - boxW) / 2);
  const by =
    style.position === 'top'
      ? Math.round(height * 0.1)
      : style.position === 'middle'
        ? Math.round((height - boxH) / 2)
        : Math.round(height * 0.84 - boxH);

  ctx.save();
  if (style.pillBg) {
    ctx.fillStyle = style.bgColor || 'rgba(2, 6, 23, 0.78)';
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, Math.round(12 * scaleFactor));
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fillCol =
    style.useBrandColor && brandAccentColor ? brandAccentColor : style.color || '#ffffff';

  for (let i = 0; i < wrappedLines.length; i += 1) {
    const lineY = by + padY + lineHeight * (i + 0.5);
    if (style.outline) {
      ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.12));
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.lineJoin = 'round';
      ctx.strokeText(wrappedLines[i], width / 2, lineY, boxW - padX);
    }
    ctx.fillStyle = fillCol;
    ctx.fillText(wrappedLines[i], width / 2, lineY, boxW - padX);
  }
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) return new Uint8Array();
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Executes a Deliver render job via self-hosted ffmpeg.wasm for any of the 5 presets:
 * YouTube 1080p, Shorts 9:16, ProRes-style HQ, Fast Stream Copy, or WAV Audio Only.
 */
export async function runDeliverExport({
  ffmpeg,
  mediaBin,
  v1Clips,
  a1Clips,
  a2Clips,
  t1Clips,
  t1Visible,
  captionCues = [],
  captionStyle,
  captionsVisible = true,
  brandAccentColor,
  reframeMode = 'fit',
  reframeFocusX = 50,
  reframeFocusY = 50,
  inPoint = null,
  outPoint = null,
  channels,
  settings,
  selectedV1Clip,
  onStatus,
  onProgress,
}: DeliverExportOptions): Promise<{ blob: Blob; ext: string }> {
  const cleanupFiles: string[] = [];
  const writtenAssets = new Map<string, string>();
  const targetFormat =
    settings.format ?? (settings.presetId === 'wav-audio' ? 'wav' : 'mp4');

  const stageAsset = async (asset: MediaAsset): Promise<string> => {
    const existing = writtenAssets.get(asset.id);
    if (existing) return existing;
    const ext = getFileExtension(asset.name);
    const fsName = `src_${writtenAssets.size}.${ext}`;
    await ffmpeg.writeFile(fsName, await fetchFile(asset.blob));
    writtenAssets.set(asset.id, fsName);
    cleanupFiles.push(fsName);
    return fsName;
  };

  try {
    // 1. Fast Stream Copy preset
    if (settings.presetId === 'fast-copy' && targetFormat === 'mp4') {
      const target = selectedV1Clip ?? v1Clips[0] ?? null;
      if (!target || target.kind === 'image') {
        throw new Error(
          'Fast Stream Copy requires a video clip on V1. Use YouTube 1080p for images or multi-clip edits.',
        );
      }
      const asset = mediaBin.get(target.mediaId);
      if (!asset) throw new Error('Source video asset missing from Media Pool.');
      const ext = getFileExtension(asset.name);
      const outExt = ext === 'webm' ? 'webm' : 'mp4';
      const inName = await stageAsset(asset);
      const outName = `deliver_copy.${outExt}`;
      cleanupFiles.push(outName);
      const srcDur = Math.max(0.2, target.duration * target.speed);
      const v1Audible = isChannelAudible('V1', channels);

      onStatus(`Lossless stream copy of "${target.name}"…`);
      const code = await ffmpeg.exec([
        '-ss',
        target.sourceStart.toFixed(2),
        '-i',
        inName,
        '-t',
        srcDur.toFixed(2),
        ...(v1Audible ? [] : ['-an']),
        '-c',
        'copy',
        outName,
      ]);
      if (code !== 0) {
        throw new Error(`Stream copy failed (exit ${code}). Switch to YouTube 1080p.`);
      }
      const raw = await ffmpeg.readFile(outName);
      const bytes =
        raw instanceof Uint8Array
          ? new Uint8Array(raw)
          : new TextEncoder().encode(raw);
      return {
        blob: new Blob([bytes], {
          type: outExt === 'webm' ? 'video/webm' : 'video/mp4',
        }),
        ext: outExt,
      };
    }

    // 2. Audio-Only Export (WAV or MP3)
    if (settings.presetId === 'wav-audio' || targetFormat === 'wav' || targetFormat === 'mp3') {
      const activeAudioClips: { clip: AudioClip; channel: AudioChannelState }[] = [];
      if (isChannelAudible('A1', channels)) {
        for (const c of a1Clips) activeAudioClips.push({ clip: c, channel: channels.A1 });
      }
      if (isChannelAudible('A2', channels)) {
        for (const c of a2Clips) activeAudioClips.push({ clip: c, channel: channels.A2 });
      }

      const wantMp3 = targetFormat === 'mp3';
      const outExt = wantMp3 ? 'mp3' : 'wav';
      const outName = `deliver_mixdown.${outExt}`;
      const audioCodecArgs = wantMp3
        ? ['-c:a', 'libmp3lame', '-b:a', '320k']
        : ['-c:a', 'pcm_s16le'];
      cleanupFiles.push(outName);

      if (activeAudioClips.length > 0) {
        const inArgs: string[] = [];
        const filters: string[] = [];
        const labels: string[] = [];
        for (let i = 0; i < activeAudioClips.length; i += 1) {
          const { clip, channel } = activeAudioClips[i];
          const asset = mediaBin.get(clip.mediaId);
          if (!asset) continue;
          const fsName = await stageAsset(asset);
          const srcDur = Math.max(0.2, clip.duration * clip.speed);
          inArgs.push('-ss', clip.sourceStart.toFixed(2), '-t', srcDur.toFixed(2), '-i', fsName);

          const gain = clip.volume * dbToGain(channel.gainDb);
          const chain: string[] = [
            ...buildAtempoChain(clip.speed),
            `volume=${gain.toFixed(3)}`,
          ];
          if (channel.humCut) chain.push('highpass=f=60');
          if (clip.fadeIn > 0.05) chain.push(`afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}`);
          if (clip.fadeOut > 0.05) {
            chain.push(
              `afade=t=out:st=${Math.max(0, clip.duration - clip.fadeOut).toFixed(2)}:d=${clip.fadeOut.toFixed(2)}`,
            );
          }
          const delayMs = Math.max(0, Math.round(clip.start * 1000));
          if (delayMs > 0) chain.push(`adelay=${delayMs}|${delayMs}`);
          filters.push(`[${i}:a]${chain.join(',')}[a${i}]`);
          labels.push(`[a${i}]`);
        }

        let mapTarget = labels[0];
        if (labels.length > 1) {
          filters.push(`${labels.join('')}amix=inputs=${labels.length}:duration=longest[amix]`);
          mapTarget = '[amix]';
        }
        onStatus(`Mixing audio tracks to ${outExt.toUpperCase()}…`);
        const code = await ffmpeg.exec([
          ...inArgs,
          '-filter_complex',
          filters.join(';'),
          '-map',
          mapTarget,
          '-ar',
          '48000',
          ...audioCodecArgs,
          outName,
        ]);
        if (code !== 0) throw new Error(`${outExt.toUpperCase()} export failed (exit ${code}).`);
      } else if (v1Clips.length > 0 && v1Clips[0].kind === 'video') {
        const asset = mediaBin.get(v1Clips[0].mediaId);
        if (!asset) throw new Error('No audio or video clips found to export audio.');
        const fsName = await stageAsset(asset);
        onStatus(`Extracting V1 audio to ${outExt.toUpperCase()}…`);
        const code = await ffmpeg.exec([
          '-ss',
          v1Clips[0].sourceStart.toFixed(2),
          '-t',
          (v1Clips[0].duration * v1Clips[0].speed).toFixed(2),
          '-i',
          fsName,
          '-vn',
          '-ar',
          '48000',
          ...audioCodecArgs,
          outName,
        ]);
        if (code !== 0) {
          throw new Error('Selected V1 clip has no audio stream. Add an A1/A2 audio clip.');
        }
      } else {
        throw new Error(`Add an audio clip on A1/A2 to export ${outExt.toUpperCase()}.`);
      }

      const raw = await ffmpeg.readFile(outName);
      const bytes =
        raw instanceof Uint8Array
          ? new Uint8Array(raw)
          : new TextEncoder().encode(raw);
      return {
        blob: new Blob([bytes], { type: wantMp3 ? 'audio/mpeg' : 'audio/wav' }),
        ext: outExt,
      };
    }

    // 3. Full Multi-Clip Sequence Video (MP4 H.264 / WebM VP9 / Animated GIF)
    const sortedV1 = [...v1Clips].sort((a, b) => a.start - b.start);
    if (sortedV1.length === 0) {
      throw new Error('Add at least one video or image clip to V1 before delivering.');
    }

    const outW = settings.width || 1920;
    const outH = settings.height || 1080;
    const outFps = targetFormat === 'gif' ? Math.min(15, settings.fps || 15) : settings.fps || 30;
    const crf =
      settings.qualityPreset === 'master' || settings.presetId === 'prores-hq'
        ? '16'
        : settings.qualityPreset === 'high'
          ? '19'
          : settings.qualityPreset === 'draft'
            ? '28'
            : '23';

    const inputArgs: string[] = [];
    const filterSteps: string[] = [];
    const concatInputs: string[] = [];
    let inputIndex = 0;
    let totalDur = 0;

    onProgress(6);
    onStatus('Staging multi-clip sequence into FFmpeg memory…');

    for (let i = 0; i < sortedV1.length; i += 1) {
      const clip = sortedV1[i];
      const asset = mediaBin.get(clip.mediaId);
      if (!asset) continue;
      const fsName = await stageAsset(asset);
      const segDur = Math.max(0.2, clip.duration);
      const srcDur = Math.max(0.2, segDur * clip.speed);
      totalDur += segDur;

      const idx = inputIndex;
      inputIndex += 1;

      if (clip.kind === 'image') {
        inputArgs.push('-loop', '1', '-t', segDur.toFixed(2), '-i', fsName);
      } else {
        inputArgs.push(
          '-ss',
          clip.sourceStart.toFixed(2),
          '-t',
          srcDur.toFixed(2),
          '-i',
          fsName,
        );
      }

      const g = clip.color;
      const offY = g.offset?.y ?? 0;
      const wheelLuma =
        g.lift.y * 0.16 + g.gamma.y * 0.22 + g.gain.y * 0.24 + offY * 0.2;
      const eqBright = Math.max(
        -0.65,
        Math.min(
          0.65,
          g.exposure * 0.18 + wheelLuma + (g.shadows + g.highlights) * 0.0008,
        ),
      );
      const eqContrast = Math.max(0.3, Math.min(2.2, g.contrast / 100));
      const eqSat = Math.max(
        0,
        Math.min(2.5, (g.saturation + (g.vibrance ?? 0) * 0.45) / 100),
      );
      const hueShift = Math.round(
        g.tint * 0.35 + (g.gamma.b - g.gamma.r) * 18 + (g.gain.b - g.gain.r) * 14,
      );

      const vChain: string[] = [];
      if (clip.kind === 'video' && Math.abs(clip.speed - 1) > 0.01) {
        vChain.push(`setpts=PTS/${clip.speed.toFixed(3)}`);
      } else {
        vChain.push('setpts=PTS-STARTPTS');
      }
      if (clip.kind === 'video' && clip.reverse) {
        vChain.push('reverse');
      }

      // Apply Auto-Reframe: Fill (crop around X/Y focal point) vs Fit (letterbox/pillarbox)
      if (reframeMode === 'fill') {
        const fx = Math.max(0, Math.min(1, reframeFocusX / 100)).toFixed(3);
        const fy = Math.max(0, Math.min(1, reframeFocusY / 100)).toFixed(3);
        vChain.push(
          `scale=${outW}:${outH}:force_original_aspect_ratio=increase`,
          `crop=${outW}:${outH}:floor((iw-${outW})*${fx}):floor((ih-${outH})*${fy})`,
        );
      } else {
        vChain.push(
          `scale=${outW}:${outH}:force_original_aspect_ratio=decrease`,
          `pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#020617`,
        );
      }
      vChain.push(
        `fps=${outFps}`,
        'setsar=1',
        `eq=brightness=${eqBright.toFixed(3)}:contrast=${eqContrast.toFixed(2)}:saturation=${eqSat.toFixed(2)}`,
      );

      // Optional Chroma Key (Green Screen)
      if (g.chromaKey?.enabled) {
        const hex = (g.chromaKey.color || '#00b140').replace('#', '0x');
        const sim = Math.max(0.02, Math.min(0.8, (g.chromaKey.threshold ?? 35) / 100)).toFixed(2);
        const blend = Math.max(0, Math.min(0.6, (g.chromaKey.feather ?? 15) / 100)).toFixed(2);
        vChain.push(`colorkey=${hex}:${sim}:${blend}`);
      }

      // Optional imported .cube 3D LUT staged into ffmpeg.wasm FS
      const activeLutPreset = clip.colorPresetId
        ? getColorPresetById(clip.colorPresetId)
        : null;
      if (activeLutPreset?.cubeLut?.rawText) {
        const lutFile = `lut_${i}.cube`;
        await ffmpeg.writeFile(
          lutFile,
          new TextEncoder().encode(activeLutPreset.cubeLut.rawText),
        );
        cleanupFiles.push(lutFile);
        vChain.push(`lut3d=${lutFile}`);
      }

      if (Math.abs(hueShift) > 1) {
        vChain.push(`hue=h=${hueShift}`);
      }
      if (g.vignette > 5) {
        const angle = (0.35 + (g.vignette / 100) * 0.85).toFixed(2);
        vChain.push(`vignette=a=${angle}`);
      }
      if (clip.opacity < 0.99) {
        const op = Math.max(0.05, Math.min(1, clip.opacity)).toFixed(2);
        vChain.push(`lutrgb=r='val*${op}':g='val*${op}':b='val*${op}'`);
      }

      const effectiveFadeIn = Math.max(
        clip.fadeIn,
        clip.transitionIn === 'cross-dissolve' || clip.transitionIn === 'dip-to-black'
          ? clip.transitionDuration
          : 0,
      );
      if (effectiveFadeIn > 0.05) {
        vChain.push(
          `fade=t=in:st=0:d=${Math.min(effectiveFadeIn, segDur / 2).toFixed(2)}`,
        );
      }
      if (clip.fadeOut > 0.05) {
        const fd = Math.min(clip.fadeOut, segDur / 2);
        vChain.push(
          `fade=t=out:st=${Math.max(0, segDur - fd).toFixed(2)}:d=${fd.toFixed(2)}`,
        );
      }
      vChain.push('format=yuv420p');

      filterSteps.push(`[${idx}:v]${vChain.join(',')}[v${i}]`);
      concatInputs.push(`[v${i}]`);
    }

    if (concatInputs.length === 1) {
      filterSteps.push(`${concatInputs[0]}copy[vbase]`);
    } else {
      filterSteps.push(
        `${concatInputs.join('')}concat=n=${concatInputs.length}:v=1:a=0[vbase]`,
      );
    }

    let currentVideoLabel = '[vbase]';

    // Burn in T1 titles / lower-thirds via transparent PNG overlays
    const activeOverlays =
      settings.burnTextOverlays && t1Visible
        ? (t1Clips ?? []).filter((t) => t.text.trim().length > 0)
        : [];

    for (let i = 0; i < activeOverlays.length; i += 1) {
      const tClip = activeOverlays[i];
      onStatus(`Rendering T1 title ${i + 1}/${activeOverlays.length}…`);
      const pngBytes = await renderTextOverlayPng(tClip, outW, outH);
      if (pngBytes.byteLength === 0) continue;
      const ovName = `t1_ov_${i}.png`;
      await ffmpeg.writeFile(ovName, pngBytes);
      cleanupFiles.push(ovName);

      const ovIdx = inputIndex;
      inputIndex += 1;
      inputArgs.push('-i', ovName);

      const outLabel = `[vov${i}]`;
      const tStart = Math.max(0, tClip.start).toFixed(2);
      const tEnd = Math.max(tClip.start + 0.1, tClip.start + tClip.duration).toFixed(2);
      filterSteps.push(
        `${currentVideoLabel}[${ovIdx}:v]overlay=0:0:enable='between(t,${tStart},${tEnd})'${outLabel}`,
      );
      currentVideoLabel = outLabel;
    }

    // Burn in SRT Captions via transparent PNG overlays (when enabled)
    const activeCaptionOverlays =
      settings.burnCaptions && captionsVisible
        ? (captionCues ?? []).filter((c) => c.text.trim().length > 0)
        : [];
    const effCapStyle: CaptionStyle = captionStyle ?? {
      fontSize: 22,
      color: '#ffffff',
      useBrandColor: false,
      pillBg: true,
      bgColor: 'rgba(2, 6, 23, 0.78)',
      outline: true,
      position: 'bottom',
    };

    for (let i = 0; i < activeCaptionOverlays.length; i += 1) {
      const cue = activeCaptionOverlays[i];
      onStatus(`Rendering SRT caption ${i + 1}/${activeCaptionOverlays.length}…`);
      const pngBytes = await renderCaptionOverlayPng(
        cue,
        effCapStyle,
        outW,
        outH,
        brandAccentColor,
      );
      if (pngBytes.byteLength === 0) continue;
      const capName = `srt_ov_${i}.png`;
      await ffmpeg.writeFile(capName, pngBytes);
      cleanupFiles.push(capName);

      const capIdx = inputIndex;
      inputIndex += 1;
      inputArgs.push('-i', capName);

      const outLabel = `[vcap${i}]`;
      const cStart = Math.max(0, cue.start).toFixed(2);
      const cEnd = Math.max(cue.start + 0.15, cue.end).toFixed(2);
      filterSteps.push(
        `${currentVideoLabel}[${capIdx}:v]overlay=0:0:enable='between(t,${cStart},${cEnd})'${outLabel}`,
      );
      currentVideoLabel = outLabel;
    }

    // Optional In/Out Range Trim
    const rangeArgs: string[] = [];
    if (settings.rangeMode === 'inout' && (inPoint !== null || outPoint !== null)) {
      const rStart = Math.max(0, inPoint ?? 0);
      const rEnd = Math.max(rStart + 0.25, outPoint ?? totalDur);
      rangeArgs.push('-ss', rStart.toFixed(2), '-t', (rEnd - rStart).toFixed(2));
    }

    // Animated GIF Export
    if (targetFormat === 'gif') {
      const outName = 'deliver_sequence.gif';
      cleanupFiles.push(outName);
      onStatus(`Rendering Animated GIF (${Math.min(720, outW)}px @ ${outFps}fps)…`);
      const code = await ffmpeg.exec([
        ...inputArgs,
        '-filter_complex',
        filterSteps.join(';'),
        '-map',
        currentVideoLabel,
        ...rangeArgs,
        '-vf',
        `scale=${Math.min(720, outW)}:-1:flags=lanczos`,
        '-loop',
        '0',
        outName,
      ]);
      if (code !== 0) throw new Error(`GIF render failed (exit code ${code}).`);
      const raw = await ffmpeg.readFile(outName);
      const bytes =
        raw instanceof Uint8Array
          ? new Uint8Array(raw)
          : new TextEncoder().encode(raw);
      return { blob: new Blob([bytes], { type: 'image/gif' }), ext: 'gif' };
    }

    // Mix A1 + A2 audio tracks respecting Fairlight Mute / Solo / dB Gain
    const audioQueue: { clip: AudioClip; channel: AudioChannelState }[] = [];
    if (isChannelAudible('A1', channels)) {
      for (const c of a1Clips) audioQueue.push({ clip: c, channel: channels.A1 });
    }
    if (isChannelAudible('A2', channels)) {
      for (const c of a2Clips) audioQueue.push({ clip: c, channel: channels.A2 });
    }

    const audioLabels: string[] = [];
    for (let i = 0; i < audioQueue.length; i += 1) {
      const { clip, channel } = audioQueue[i];
      const asset = mediaBin.get(clip.mediaId);
      if (!asset) continue;
      const fsName = await stageAsset(asset);
      const srcDur = Math.max(0.2, clip.duration * clip.speed);
      const aIdx = inputIndex;
      inputIndex += 1;

      inputArgs.push('-ss', clip.sourceStart.toFixed(2), '-t', srcDur.toFixed(2), '-i', fsName);

      const gain = clip.volume * dbToGain(channel.gainDb);
      const aFilters: string[] = [
        ...buildAtempoChain(clip.speed),
        `volume=${gain.toFixed(3)}`,
      ];
      if (channel.humCut) aFilters.push('highpass=f=60');
      if (clip.fadeIn > 0.05) {
        aFilters.push(`afade=t=in:st=0:d=${Math.min(clip.fadeIn, clip.duration / 2).toFixed(2)}`);
      }
      if (clip.fadeOut > 0.05) {
        const fd = Math.min(clip.fadeOut, clip.duration / 2);
        aFilters.push(
          `afade=t=out:st=${Math.max(0, clip.duration - fd).toFixed(2)}:d=${fd.toFixed(2)}`,
        );
      }
      const delayMs = Math.max(0, Math.round(clip.start * 1000));
      if (delayMs > 0) aFilters.push(`adelay=${delayMs}|${delayMs}`);

      filterSteps.push(`[${aIdx}:a]${aFilters.join(',')}[aud${i}]`);
      audioLabels.push(`[aud${i}]`);
    }

    const isWebm = targetFormat === 'webm';
    const audioEnc = isWebm ? ['libopus', '160k'] : ['aac', '192k'];

    let mapAudioArgs: string[];
    if (audioLabels.length === 1) {
      mapAudioArgs = ['-map', audioLabels[0], '-c:a', audioEnc[0], '-b:a', audioEnc[1], '-shortest'];
    } else if (audioLabels.length > 1) {
      filterSteps.push(
        `${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0[amixout]`,
      );
      mapAudioArgs = [
        '-map',
        '[amixout]',
        '-c:a',
        audioEnc[0],
        '-b:a',
        audioEnc[1],
        '-t',
        totalDur.toFixed(2),
      ];
    } else if (
      isChannelAudible('V1', channels) &&
      sortedV1.length === 1 &&
      sortedV1[0].kind === 'video' &&
      !sortedV1[0].audioDetached
    ) {
      mapAudioArgs = ['-map', '0:a?', '-c:a', audioEnc[0], '-b:a', audioEnc[1]];
    } else {
      mapAudioArgs = ['-an'];
    }

    const outExt = isWebm ? 'webm' : 'mp4';
    const outName = `deliver_sequence.${outExt}`;
    cleanupFiles.push(outName);

    onStatus(
      `Delivering ${outExt.toUpperCase()} ${outW}×${outH} @ ${outFps}fps (${sortedV1.length} V1 clip${sortedV1.length === 1 ? '' : 's'})…`,
    );

    const videoCodecArgs = isWebm
      ? ['-c:v', 'libvpx-vp9', '-crf', crf, '-b:v', '0', '-deadline', 'realtime']
      : ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', crf, '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

    const code = await ffmpeg.exec([
      ...inputArgs,
      '-filter_complex',
      filterSteps.join(';'),
      '-map',
      currentVideoLabel,
      ...mapAudioArgs,
      ...rangeArgs,
      ...videoCodecArgs,
      outName,
    ]);

    if (code !== 0) {
      throw new Error(`FFmpeg deliver render failed (exit code ${code}).`);
    }

    const raw = await ffmpeg.readFile(outName);
    const bytes =
      raw instanceof Uint8Array
        ? new Uint8Array(raw)
        : new TextEncoder().encode(raw);
    return {
      blob: new Blob([bytes], { type: isWebm ? 'video/webm' : 'video/mp4' }),
      ext: outExt,
    };
  } finally {
    for (const file of cleanupFiles) {
      await ffmpeg.deleteFile(file).catch(() => {});
    }
  }
}
