import { zipSync } from 'fflate';
import {
  LUFS_TARGETS,
  analyzeAudioBufferLoudness,
  normalizeBufferToLufs,
  type LoudnessMeasurement,
  type LufsTargetPreset,
} from './lufsAnalyzer';
import type { AudioStudioProjectState } from './types';
import { isTrackAudible, renderMixdownAudioBuffer } from './webAudioEngine';

export type ExportAudioFormat = 'wav' | 'mp3' | 'flac' | 'ogg';
export type ExportSampleRate = 44100 | 48000;
export type ExportBitDepth = 16 | 24 | 32;
export type ExportMp3Bitrate = 128 | 192 | 320;
export type ExportOggCodec = 'vorbis' | 'opus';

export interface AudioExportOptions {
  format: ExportAudioFormat;
  sampleRate: ExportSampleRate;
  bitDepth: ExportBitDepth;
  mp3Bitrate?: ExportMp3Bitrate;
  oggCodec?: ExportOggCodec;
  lufsTarget?: LufsTargetPreset;
  truePeakCeilingDb?: number;
  exportStems?: boolean;
  includeMasterFxOnStems?: boolean;
}

export interface AudioExportResult {
  blob: Blob;
  ext: string;
  loudness?: LoudnessMeasurement;
  appliedGainDb?: number;
  stemCount?: number;
}

export function slugifyFilename(name: string, fallback = 'gleedwave-session'): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback
  );
}

export function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Encodes an AudioBuffer to a standards-compliant WAV Blob at 16-bit PCM,
 * 24-bit PCM, or 32-bit IEEE Float.
 */
export function encodeAudioBufferToWavBitDepth(
  buffer: AudioBuffer,
  bitDepth: ExportBitDepth = 16,
): Blob {
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');

  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, bitDepth === 32 ? 3 : 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  if (bitDepth === 32) {
    for (let i = 0; i < numFrames; i += 1) {
      for (let ch = 0; ch < numChannels; ch += 1) {
        const s = Math.max(-1, Math.min(1, channels[ch][i]));
        view.setFloat32(offset, s, true);
        offset += 4;
      }
    }
  } else if (bitDepth === 24) {
    for (let i = 0; i < numFrames; i += 1) {
      for (let ch = 0; ch < numChannels; ch += 1) {
        const s = Math.max(-1, Math.min(1, channels[ch][i]));
        const val = s < 0 ? Math.round(s * 0x800000) : Math.round(s * 0x7fffff);
        view.setUint8(offset, val & 0xff);
        view.setUint8(offset + 1, (val >> 8) & 0xff);
        view.setUint8(offset + 2, (val >> 16) & 0xff);
        offset += 3;
      }
    }
  } else {
    for (let i = 0; i < numFrames; i += 1) {
      for (let ch = 0; ch < numChannels; ch += 1) {
        const s = Math.max(-1, Math.min(1, channels[ch][i]));
        const val = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
        view.setInt16(offset, val, true);
        offset += 2;
      }
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

async function transcodeWavWithFfmpeg(
  masterWav: Blob,
  options: AudioExportOptions,
  onProgress?: (pct: number, msg: string) => void,
): Promise<{ blob: Blob; ext: string }> {
  onProgress?.(50, 'Loading local audio encoder…');
  const [{ loadSelfHostedFfmpeg }, { fetchFile }] = await Promise.all([
    import('../cut/ffmpegExport'),
    import('@ffmpeg/util'),
  ]);

  const ffmpeg = await loadSelfHostedFfmpeg(
    (status) => onProgress?.(60, status),
    (pct) => onProgress?.(Math.min(74, 50 + Math.round(pct * 0.24)), 'Preparing encoder…'),
    () => {},
  );

  const ext = options.format;
  const outName = `output.${ext}`;
  const mp3Bitrate = options.mp3Bitrate ?? 320;
  const oggCodec = options.oggCodec ?? 'vorbis';

  const args =
    options.format === 'mp3'
      ? [
          '-i',
          'input.wav',
          '-ar',
          String(options.sampleRate),
          '-c:a',
          'libmp3lame',
          '-b:a',
          `${mp3Bitrate}k`,
          outName,
        ]
      : options.format === 'flac'
        ? ['-i', 'input.wav', '-ar', String(options.sampleRate), '-c:a', 'flac', outName]
        : oggCodec === 'opus'
          ? [
              '-i',
              'input.wav',
              '-ar',
              '48000',
              '-c:a',
              'libopus',
              '-b:a',
              '192k',
              outName,
            ]
          : ['-i', 'input.wav', '-ar', String(options.sampleRate), '-c:a', 'libvorbis', '-q:a', '6', outName];

  onProgress?.(80, `Encoding ${options.format.toUpperCase()}…`);
  await ffmpeg.writeFile('input.wav', await fetchFile(masterWav));
  const code = await ffmpeg.exec(args);
  if (code !== 0) {
    throw new Error(
      `Encoder exited with code ${code} while creating ${options.format.toUpperCase()}.`,
    );
  }

  const raw = await ffmpeg.readFile(outName);
  let bytes: Uint8Array<ArrayBuffer>;
  if (typeof raw === 'string') {
    const encoded = new TextEncoder().encode(raw);
    bytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
    bytes.set(encoded);
  } else {
    bytes = new Uint8Array(new ArrayBuffer(raw.byteLength));
    bytes.set(raw);
  }

  try {
    await ffmpeg.deleteFile('input.wav');
    await ffmpeg.deleteFile(outName);
  } catch {
    // ignore cleanup errors
  }

  const mimeMap: Record<Exclude<ExportAudioFormat, 'wav'>, string> = {
    mp3: 'audio/mpeg',
    flac: 'audio/flac',
    ogg: 'audio/ogg',
  };

  return {
    blob: new Blob([bytes], { type: mimeMap[options.format as Exclude<ExportAudioFormat, 'wav'>] }),
    ext,
  };
}

/**
 * Renders every unmuted track individually (with or without Master FX) and bundles
 * them into a single downloadable `.zip` archive via `fflate`.
 */
export async function exportSessionStemsZip(
  state: AudioStudioProjectState,
  options: AudioExportOptions,
  onProgress?: (pct: number, msg: string) => void,
): Promise<AudioExportResult> {
  const audibleTracks = state.tracks.filter(
    (t) => isTrackAudible(t, state.tracks) && state.clips.some((c) => c.trackId === t.id),
  );
  if (audibleTracks.length === 0) {
    throw new Error('No unmuted tracks with audio clips to export as stems.');
  }

  const zipEntries: Record<string, Uint8Array> = {};
  const lufsPreset = options.lufsTarget ?? 'off';
  const targetLufs = LUFS_TARGETS[lufsPreset]?.targetLufs ?? null;
  const ceiling = options.truePeakCeilingDb ?? -1.0;

  for (let i = 0; i < audibleTracks.length; i += 1) {
    const track = audibleTracks[i];
    const pct = Math.round(10 + ((i + 0.5) / audibleTracks.length) * 78);
    onProgress?.(pct, `Rendering stem ${i + 1}/${audibleTracks.length}: ${track.name}…`);
    const buf = await renderMixdownAudioBuffer(state, options.sampleRate, {
      onlyTrackId: track.id,
      includeMasterFx: options.includeMasterFxOnStems ?? false,
    });
    if (targetLufs !== null) {
      normalizeBufferToLufs(buf, targetLufs, ceiling);
    }
    const wavBlob = encodeAudioBufferToWavBitDepth(buf, options.bitDepth);
    const bytes = new Uint8Array(await wavBlob.arrayBuffer());
    const stemFile = `${String(i + 1).padStart(2, '0')}-${slugifyFilename(track.name, 'track')}.wav`;
    zipEntries[stemFile] = bytes;
  }

  onProgress?.(92, `Packaging ${audibleTracks.length} stems into ZIP…`);
  const zipped = zipSync(zipEntries, { level: 1 });
  const copy = new Uint8Array(new ArrayBuffer(zipped.byteLength));
  copy.set(zipped);
  const blob = new Blob([copy], { type: 'application/zip' });
  onProgress?.(100, `Exported ${audibleTracks.length} individual stems (.zip).`);
  return {
    blob,
    ext: 'stems.zip',
    stemCount: audibleTracks.length,
  };
}

export async function exportSessionAudio(
  state: AudioStudioProjectState,
  options: AudioExportOptions,
  onProgress?: (pct: number, msg: string) => void,
): Promise<AudioExportResult> {
  if (options.exportStems) {
    return exportSessionStemsZip(state, options, onProgress);
  }

  onProgress?.(16, `Rendering multi-track mixdown (${options.sampleRate / 1000} kHz)…`);
  const buffer = await renderMixdownAudioBuffer(state, options.sampleRate);

  const lufsPreset = options.lufsTarget ?? 'off';
  const targetLufs = LUFS_TARGETS[lufsPreset]?.targetLufs ?? null;
  const ceiling = options.truePeakCeilingDb ?? -1.0;

  let loudness: LoudnessMeasurement;
  let appliedGainDb = 0;

  if (targetLufs !== null) {
    onProgress?.(34, `Normalizing to ${targetLufs} LUFS (${ceiling.toFixed(1)} dBTP ceiling)…`);
    const norm = normalizeBufferToLufs(buffer, targetLufs, ceiling);
    loudness = norm.after;
    appliedGainDb = norm.appliedGainDb;
  } else {
    onProgress?.(34, 'Analyzing BS.1770 LUFS & True Peak…');
    loudness = analyzeAudioBufferLoudness(buffer);
  }

  if (options.format === 'wav') {
    onProgress?.(
      78,
      `Encoding ${options.bitDepth}-bit ${options.bitDepth === 32 ? 'float ' : ''}WAV…`,
    );
    const wavBlob = encodeAudioBufferToWavBitDepth(buffer, options.bitDepth);
    onProgress?.(100, 'WAV export complete.');
    return { blob: wavBlob, ext: 'wav', loudness, appliedGainDb };
  }

  onProgress?.(44, 'Encoding master PCM buffer…');
  const masterWav = encodeAudioBufferToWavBitDepth(buffer, 16);
  const transcoded = await transcodeWavWithFfmpeg(masterWav, options, onProgress);
  onProgress?.(100, `${options.format.toUpperCase()} export complete.`);
  return { ...transcoded, loudness, appliedGainDb };
}
