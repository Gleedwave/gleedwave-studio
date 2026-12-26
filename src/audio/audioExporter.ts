import { encodeAudioBufferToWav } from '../lib/audioCleanup';
import {
  serializeLyricsToLrc,
  serializeLyricsToSrt,
  serializeLyricsToVtt,
} from './lyricsUtils';
import type { AudioStudioProjectState } from './types';
import { renderMixdownAudioBuffer } from './webAudioEngine';

export function slugifyFilename(name: string, fallback = 'gleedwave-track'): string {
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
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/**
 * Renders project mixdown to a lossless 16-bit PCM WAV Blob.
 */
export async function exportMixdownWav(
  state: AudioStudioProjectState,
  onProgress?: (pct: number, msg: string) => void,
): Promise<Blob> {
  onProgress?.(20, 'Rendering multi-track FX mixdown via OfflineAudioContext…');
  const buf = await renderMixdownAudioBuffer(state);
  onProgress?.(80, 'Encoding 16-bit PCM WAV…');
  const wav = encodeAudioBufferToWav(buf);
  onProgress?.(100, 'WAV mixdown ready.');
  return wav;
}

/**
 * Transcodes project mixdown to MP3 or WebM using the existing self-hosted chunked ffmpeg.wasm
 * (dynamically imported so initial bundle stays lean and under 25 MiB per asset).
 */
export async function exportMixdownEncoded(
  state: AudioStudioProjectState,
  format: 'mp3' | 'webm',
  onProgress?: (pct: number, msg: string) => void,
): Promise<Blob> {
  onProgress?.(12, 'Rendering master WAV mixdown…');
  const wavBlob = await exportMixdownWav(state);

  onProgress?.(32, 'Loading self-hosted ffmpeg.wasm…');
  const [{ loadSelfHostedFfmpeg }, { fetchFile }] = await Promise.all([
    import('../cut/ffmpegExport'),
    import('@ffmpeg/util'),
  ]);

  const ffmpeg = await loadSelfHostedFfmpeg(
    (status) => onProgress?.(48, status),
    (pct) => onProgress?.(Math.min(72, 32 + Math.round(pct * 0.4)), 'Preparing encoder…'),
    () => {},
  );

  onProgress?.(76, `Encoding ${format.toUpperCase()} locally in browser…`);
  await ffmpeg.writeFile('input.wav', await fetchFile(wavBlob));
  const outName = format === 'mp3' ? 'output.mp3' : 'output.webm';
  const args =
    format === 'mp3'
      ? ['-i', 'input.wav', '-c:a', 'libmp3lame', '-b:a', '192k', outName]
      : ['-i', 'input.wav', '-c:a', 'libopus', '-b:a', '160k', outName];

  const code = await ffmpeg.exec(args);
  if (code !== 0) {
    throw new Error(`ffmpeg.wasm exited with code ${code} while encoding ${format.toUpperCase()}.`);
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
    // Ignore virtual FS cleanup errors
  }

  onProgress?.(100, `${format.toUpperCase()} export complete.`);
  return new Blob([bytes], {
    type: format === 'mp3' ? 'audio/mpeg' : 'audio/webm',
  });
}

/**
 * Renders every track with clips individually through its FX rack and packs all WAV stems into a .zip via fflate.
 */
export async function exportStemsZip(
  state: AudioStudioProjectState,
  projectName: string,
  onProgress?: (pct: number, msg: string) => void,
): Promise<Blob> {
  onProgress?.(10, 'Loading ZIP bundler…');
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  const slug = slugifyFilename(projectName);

  const activeTracks = state.tracks.filter((t) =>
    state.clips.some((c) => c.trackId === t.id),
  );

  if (activeTracks.length === 0) {
    const masterWav = await exportMixdownWav(state);
    files[`${slug}-master.wav`] = new Uint8Array(await masterWav.arrayBuffer());
  } else {
    for (let i = 0; i < activeTracks.length; i += 1) {
      const track = activeTracks[i];
      const pct = Math.round(15 + ((i + 1) / activeTracks.length) * 70);
      onProgress?.(pct, `Rendering stem ${i + 1}/${activeTracks.length}: ${track.name}…`);
      const buf = await renderMixdownAudioBuffer(state, track.id);
      const wavBlob = encodeAudioBufferToWav(buf);
      const trackSlug = slugifyFilename(track.name, `track-${i + 1}`);
      files[`${String(i + 1).padStart(2, '0')}-${trackSlug}.wav`] = new Uint8Array(
        await wavBlob.arrayBuffer(),
      );
    }
  }

  if (state.lyrics.length > 0) {
    const srt = serializeLyricsToSrt(state.lyrics);
    files[`${slug}-lyrics.srt`] = new TextEncoder().encode(srt);
  }

  onProgress?.(92, 'Compressing Stems .zip archive…');
  const zipped = zipSync(files, { level: 1 });
  onProgress?.(100, 'Stems .zip ready.');
  const safeZip = new Uint8Array(zipped.byteLength);
  safeZip.set(zipped);
  return new Blob([safeZip], { type: 'application/zip' });
}

export function downloadLyricsFormat(
  state: AudioStudioProjectState,
  projectName: string,
  format: 'lrc' | 'srt' | 'vtt',
): void {
  const slug = slugifyFilename(projectName, 'gleedwave-lyrics');
  if (format === 'lrc') {
    const text = serializeLyricsToLrc(state.lyrics, projectName);
    triggerDownloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${slug}.lrc`);
    return;
  }
  if (format === 'vtt') {
    const text = serializeLyricsToVtt(state.lyrics);
    triggerDownloadBlob(new Blob([text], { type: 'text/vtt;charset=utf-8' }), `${slug}.vtt`);
    return;
  }
  const text = serializeLyricsToSrt(state.lyrics);
  triggerDownloadBlob(
    new Blob([text], { type: 'application/x-subrip;charset=utf-8' }),
    `${slug}.srt`,
  );
}

/**
 * Generates a crisp 1080x1080 square Cover Art starter PNG (incorporating Brand Kit accent if available)
 * for one-click handoff to Gleedwave Design / Canvas.
 */
export async function renderCoverArtStarterBlob(
  title: string,
  subtitle: string,
  peaks: number[],
  brandPrimary = '#2563eb',
  brandSecondary = '#0ea5e9',
): Promise<Blob> {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new Blob([], { type: 'image/png' });
  }

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#0b1020');
  grad.addColorStop(0.52, brandPrimary);
  grad.addColorStop(1, brandSecondary);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Ambient glow orbs
  const orb = ctx.createRadialGradient(size * 0.72, size * 0.28, 30, size * 0.72, size * 0.28, 420);
  orb.addColorStop(0, 'rgba(255,255,255,0.28)');
  orb.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, size, size);

  // Waveform silhouette
  const bars = peaks.length >= 16 ? peaks.slice(0, 48) : Array.from({ length: 40 }, (_, i) => 0.25 + 0.65 * Math.abs(Math.sin(i * 0.45)));
  const barGap = 8;
  const totalW = size - 160;
  const barW = Math.max(6, (totalW - barGap * (bars.length - 1)) / bars.length);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  bars.forEach((p, idx) => {
    const h = Math.max(22, p * 280);
    const x = 80 + idx * (barW + barGap);
    const y = size * 0.52 - h / 2;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, h, barW / 2);
    ctx.fill();
  });

  // Title & Metadata
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '600 28px Inter, system-ui, sans-serif';
  ctx.fillText('GLEEDWAVE AUDIO STUDIO', 80, 128);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 72px Inter, system-ui, sans-serif';
  ctx.fillText((title || 'Untitled Track').slice(0, 26), 80, size - 150);

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '500 32px Inter, system-ui, sans-serif';
  ctx.fillText(subtitle, 80, size - 96);

  return new Promise<Blob>((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? new Blob([], { type: 'image/png' })), 'image/png');
  });
}
