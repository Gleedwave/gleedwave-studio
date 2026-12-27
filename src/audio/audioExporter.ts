import type { AudioStudioProjectState } from './types';
import { renderMixdownAudioBuffer } from './webAudioEngine';

export type ExportAudioFormat = 'wav' | 'mp3' | 'flac' | 'ogg';
export type ExportSampleRate = 44100 | 48000;
export type ExportBitDepth = 16 | 24 | 32;

export interface AudioExportOptions {
  format: ExportAudioFormat;
  sampleRate: ExportSampleRate;
  bitDepth: ExportBitDepth;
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

  // RIFF header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');

  // fmt chunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM / IEEE Float chunk size
  view.setUint16(20, bitDepth === 32 ? 3 : 1, true); // 3 = IEEE float, 1 = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  // data chunk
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

export async function exportSessionAudio(
  state: AudioStudioProjectState,
  options: AudioExportOptions,
  onProgress?: (pct: number, msg: string) => void,
): Promise<{ blob: Blob; ext: string }> {
  onProgress?.(18, `Rendering multi-track mixdown (${options.sampleRate / 1000} kHz)…`);
  const buffer = await renderMixdownAudioBuffer(state, options.sampleRate);

  if (options.format === 'wav') {
    onProgress?.(78, `Encoding ${options.bitDepth}-bit ${options.bitDepth === 32 ? 'float ' : ''}WAV…`);
    const wavBlob = encodeAudioBufferToWavBitDepth(buffer, options.bitDepth);
    onProgress?.(100, 'WAV export complete.');
    return { blob: wavBlob, ext: 'wav' };
  }

  // Transcode via lazy-loaded self-hosted ffmpeg.wasm
  onProgress?.(36, 'Encoding master PCM buffer…');
  const masterWav = encodeAudioBufferToWavBitDepth(buffer, 16);

  onProgress?.(48, 'Loading local audio encoder…');
  const [{ loadSelfHostedFfmpeg }, { fetchFile }] = await Promise.all([
    import('../cut/ffmpegExport'),
    import('@ffmpeg/util'),
  ]);

  const ffmpeg = await loadSelfHostedFfmpeg(
    (status) => onProgress?.(58, status),
    (pct) => onProgress?.(Math.min(72, 48 + Math.round(pct * 0.24)), 'Preparing encoder…'),
    () => {},
  );

  const ext = options.format;
  const outName = `output.${ext}`;
  const args =
    options.format === 'mp3'
      ? ['-i', 'input.wav', '-ar', String(options.sampleRate), '-c:a', 'libmp3lame', '-b:a', '256k', outName]
      : options.format === 'flac'
        ? ['-i', 'input.wav', '-ar', String(options.sampleRate), '-c:a', 'flac', outName]
        : ['-i', 'input.wav', '-ar', String(options.sampleRate), '-c:a', 'libvorbis', '-q:a', '6', outName];

  onProgress?.(78, `Encoding ${options.format.toUpperCase()}…`);
  await ffmpeg.writeFile('input.wav', await fetchFile(masterWav));
  const code = await ffmpeg.exec(args);
  if (code !== 0) {
    throw new Error(`Encoder exited with code ${code} while creating ${options.format.toUpperCase()}.`);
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

  onProgress?.(100, `${options.format.toUpperCase()} export complete.`);
  return {
    blob: new Blob([bytes], { type: mimeMap[options.format] }),
    ext,
  };
}
