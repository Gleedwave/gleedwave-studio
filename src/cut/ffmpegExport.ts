import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import type { AudioClip, MediaAsset, TextClip, VideoClip } from './types';

interface FfmpegManifest {
  coreUrl: string;
  wasmParts: string[];
  totalBytes: number;
}

export interface SequenceExportOptions {
  ffmpeg: FFmpeg;
  mediaBin: Map<string, MediaAsset>;
  v1Clips: VideoClip[];
  a1Clips: AudioClip[];
  t1Clips: TextClip[];
  v1Muted: boolean;
  a1Muted: boolean;
  t1Visible: boolean;
  burnTextOverlays: boolean;
  onStatus: (msg: string) => void;
  onProgress: (pct: number) => void;
}

function getFileExtension(name: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(name);
  return match ? match[1].toLowerCase() : 'mp4';
}

/**
 * Loads the self-hosted chunked ffmpeg.wasm core from /ffmpeg-core/manifest.json
 * (100% same-origin, COEP-safe, < 25 MiB per file for Cloudflare Workers Static Assets).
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
 * Renders a T1 text overlay into a transparent 1280x720 PNG so ffmpeg.wasm can
 * burn overlays cleanly via the built-in `overlay` filter without external .ttf files.
 */
async function renderTextOverlayPng(clip: TextClip): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();

  ctx.clearRect(0, 0, 1280, 720);
  ctx.save();
  ctx.globalAlpha = clip.opacity;

  // Scale font proportionally from 720px preview width to 1280px export width
  const fontSize = Math.round(clip.fontSize * 1.78);
  ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const text = clip.text.trim() || 'Text';
  const metrics = ctx.measureText(text);
  const padX = 34;
  const padY = 18;
  const boxW = Math.min(1160, Math.ceil(metrics.width) + padX * 2);
  const boxH = Math.ceil(fontSize * 1.35) + padY * 2;
  const cx = 640;
  const cy =
    clip.position === 'top'
      ? 48 + boxH / 2
      : clip.position === 'center'
        ? 360
        : 720 - 48 - boxH / 2;

  ctx.fillStyle = clip.bgColor;
  ctx.beginPath();
  ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 18);
  ctx.fill();

  ctx.fillStyle = clip.color;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 12;
  ctx.fillText(text, cx, cy, 1100);
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) return new Uint8Array();
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Fast lossless stream-copy trim for a single selected V1 video clip.
 */
export async function exportSingleClipStreamCopy(
  ffmpeg: FFmpeg,
  clip: VideoClip,
  asset: MediaAsset,
  v1Muted: boolean,
  onStatus: (msg: string) => void,
): Promise<{ blob: Blob; ext: string }> {
  const ext = getFileExtension(asset.name);
  const outExt = ext === 'webm' ? 'webm' : 'mp4';
  const inputFile = `single_in.${ext}`;
  const outputFile = `single_out.${outExt}`;
  const sourceDur = Math.max(0.2, clip.duration * clip.speed);

  onStatus(`Writing "${clip.name}" into FFmpeg memory…`);
  await ffmpeg.writeFile(inputFile, await fetchFile(asset.blob));

  const args = [
    '-ss',
    clip.sourceStart.toFixed(2),
    '-i',
    inputFile,
    '-t',
    sourceDur.toFixed(2),
    ...(v1Muted ? ['-an'] : []),
    '-c',
    'copy',
    outputFile,
  ];

  onStatus(`Stream-copy trimming "${clip.name}"…`);
  const code = await ffmpeg.exec(args);
  if (code !== 0) {
    await ffmpeg.deleteFile(inputFile).catch(() => {});
    throw new Error(
      `Stream-copy exited with code ${code}. Switch to Multi-Clip Sequence MP4.`,
    );
  }

  const raw = await ffmpeg.readFile(outputFile);
  const bytes =
    raw instanceof Uint8Array
      ? new Uint8Array(raw)
      : new TextEncoder().encode(raw);

  await ffmpeg.deleteFile(inputFile).catch(() => {});
  await ffmpeg.deleteFile(outputFile).catch(() => {});

  return {
    blob: new Blob([bytes], {
      type: outExt === 'webm' ? 'video/webm' : 'video/mp4',
    }),
    ext: outExt,
  };
}

/**
 * True multi-clip sequence export: concatenates all V1 clips (video & images)
 * with trims, speed, fades, color grading, optional A1 audio mix, and optional
 * burned-in T1 text overlays into a single H.264/AAC MP4.
 */
export async function exportTimelineSequenceMp4({
  ffmpeg,
  mediaBin,
  v1Clips,
  a1Clips,
  t1Clips,
  v1Muted,
  a1Muted,
  t1Visible,
  burnTextOverlays,
  onStatus,
  onProgress,
}: SequenceExportOptions): Promise<Blob> {
  const sortedV1 = [...v1Clips].sort((a, b) => a.start - b.start);
  if (sortedV1.length === 0) {
    throw new Error('Add at least one clip to V1 before exporting.');
  }

  const cleanupFiles: string[] = [];
  const writtenAssets = new Map<string, string>();
  const inputArgs: string[] = [];
  const filterSteps: string[] = [];

  try {
    onProgress(6);
    onStatus('Staging timeline media into FFmpeg memory…');

    // Stage unique source media files once into virtual FS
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

    const concatInputs: string[] = [];
    let inputIndex = 0;
    let totalExportDur = 0;

    for (let i = 0; i < sortedV1.length; i += 1) {
      const clip = sortedV1[i];
      const asset = mediaBin.get(clip.mediaId);
      if (!asset) continue;
      const fsName = await stageAsset(asset);
      const segDur = Math.max(0.2, clip.duration);
      const srcDur = Math.max(0.2, segDur * clip.speed);
      totalExportDur += segDur;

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

      // Per-clip visual chain: speed, scale+pad 1280x720, color eq, fade in/out
      const bright = ((clip.brightness - 100) / 100) * 0.5;
      const contrast = clip.contrast / 100;
      const sat = clip.saturate / 100;
      const vFilters: string[] = [
        clip.kind === 'video' && Math.abs(clip.speed - 1) > 0.01
          ? `setpts=PTS/${clip.speed.toFixed(2)}`
          : 'setpts=PTS-STARTPTS',
        'scale=1280:720:force_original_aspect_ratio=decrease',
        'pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#0f172a',
        'fps=30',
        'setsar=1',
        `eq=brightness=${bright.toFixed(3)}:contrast=${contrast.toFixed(2)}:saturation=${sat.toFixed(2)}`,
      ];

      if (clip.opacity < 0.99) {
        const op = Math.max(0.05, Math.min(1, clip.opacity)).toFixed(2);
        vFilters.push(`lutrgb=r='val*${op}':g='val*${op}':b='val*${op}'`);
      }

      if (clip.fadeIn > 0.05) {
        vFilters.push(`fade=t=in:st=0:d=${Math.min(clip.fadeIn, segDur / 2).toFixed(2)}`);
      }
      if (clip.fadeOut > 0.05) {
        const st = Math.max(0, segDur - Math.min(clip.fadeOut, segDur / 2));
        vFilters.push(
          `fade=t=out:st=${st.toFixed(2)}:d=${Math.min(clip.fadeOut, segDur / 2).toFixed(2)}`,
        );
      }
      vFilters.push('format=yuv420p');

      filterSteps.push(`[${idx}:v]${vFilters.join(',')}[v${i}]`);
      concatInputs.push(`[v${i}]`);
    }

    if (concatInputs.length === 0) {
      throw new Error('No playable V1 media assets found in memory.');
    }

    // Concatenate all V1 segments into [vbase]
    if (concatInputs.length === 1) {
      filterSteps.push(`${concatInputs[0]}copy[vbase]`);
    } else {
      filterSteps.push(
        `${concatInputs.join('')}concat=n=${concatInputs.length}:v=1:a=0[vbase]`,
      );
    }

    let currentVideoLabel = '[vbase]';

    // Optional burned-in T1 text overlays (rendered to crisp transparent PNGs)
    const activeOverlays =
      burnTextOverlays && t1Visible
        ? t1Clips.filter((t) => t.text.trim().length > 0)
        : [];

    for (let i = 0; i < activeOverlays.length; i += 1) {
      const tClip = activeOverlays[i];
      onStatus(`Rendering T1 overlay ${i + 1}/${activeOverlays.length}…`);
      const pngBytes = await renderTextOverlayPng(tClip);
      if (pngBytes.byteLength === 0) continue;
      const ovName = `t1_${i}.png`;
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

    // Optional A1 audio mix (when A1 clips exist and A1 is not muted)
    const sortedA1 = !a1Muted ? [...a1Clips].sort((a, b) => a.start - b.start) : [];
    const audioLabels: string[] = [];

    for (let i = 0; i < sortedA1.length; i += 1) {
      const aClip = sortedA1[i];
      const asset = mediaBin.get(aClip.mediaId);
      if (!asset) continue;
      const fsName = await stageAsset(asset);
      const segDur = Math.max(0.2, aClip.duration);
      const srcDur = Math.max(0.2, segDur * aClip.speed);
      const aIdx = inputIndex;
      inputIndex += 1;

      inputArgs.push(
        '-ss',
        aClip.sourceStart.toFixed(2),
        '-t',
        srcDur.toFixed(2),
        '-i',
        fsName,
      );

      const delayMs = Math.max(0, Math.round(aClip.start * 1000));
      const aFilters: string[] = [];
      if (Math.abs(aClip.speed - 1) > 0.01) {
        aFilters.push(`atempo=${Math.min(2, Math.max(0.5, aClip.speed)).toFixed(2)}`);
      }
      aFilters.push(`volume=${aClip.volume.toFixed(2)}`);
      if (aClip.fadeIn > 0.05) {
        aFilters.push(`afade=t=in:st=0:d=${Math.min(aClip.fadeIn, segDur / 2).toFixed(2)}`);
      }
      if (aClip.fadeOut > 0.05) {
        const st = Math.max(0, segDur - Math.min(aClip.fadeOut, segDur / 2));
        aFilters.push(
          `afade=t=out:st=${st.toFixed(2)}:d=${Math.min(aClip.fadeOut, segDur / 2).toFixed(2)}`,
        );
      }
      if (delayMs > 0) {
        aFilters.push(`adelay=${delayMs}|${delayMs}`);
      }
      filterSteps.push(`[${aIdx}:a]${aFilters.join(',')}[aud${i}]`);
      audioLabels.push(`[aud${i}]`);
    }

    // If A1 has no clips and single V1 video isn't muted, try keeping V1 audio when present
    let mapAudioArgs: string[] = [];
    if (audioLabels.length === 1) {
      mapAudioArgs = ['-map', audioLabels[0], '-c:a', 'aac', '-b:a', '128k', '-shortest'];
    } else if (audioLabels.length > 1) {
      filterSteps.push(
        `${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0[amixout]`,
      );
      mapAudioArgs = ['-map', '[amixout]', '-c:a', 'aac', '-b:a', '128k', '-t', totalExportDur.toFixed(2)];
    } else if (!v1Muted && sortedV1.length === 1 && sortedV1[0].kind === 'video') {
      // Optional passthrough of single V1 clip's audio stream if it exists (`0:a?`)
      mapAudioArgs = ['-map', '0:a?', '-c:a', 'aac', '-b:a', '128k'];
    } else {
      mapAudioArgs = ['-an'];
    }

    const outputFile = 'sequence_export.mp4';
    cleanupFiles.push(outputFile);

    const args = [
      ...inputArgs,
      '-filter_complex',
      filterSteps.join(';'),
      '-map',
      currentVideoLabel,
      ...mapAudioArgs,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '24',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outputFile,
    ];

    onStatus(
      `Encoding ${sortedV1.length} V1 clip${sortedV1.length === 1 ? '' : 's'}${activeOverlays.length > 0 ? ` + ${activeOverlays.length} T1 overlay(s)` : ''} to MP4…`,
    );
    const code = await ffmpeg.exec(args);
    if (code !== 0) {
      throw new Error(`FFmpeg sequence export failed (exit code ${code}).`);
    }

    const raw = await ffmpeg.readFile(outputFile);
    const bytes =
      raw instanceof Uint8Array
        ? new Uint8Array(raw)
        : new TextEncoder().encode(raw);
    return new Blob([bytes], { type: 'video/mp4' });
  } finally {
    for (const file of cleanupFiles) {
      await ffmpeg.deleteFile(file).catch(() => {});
    }
  }
}
