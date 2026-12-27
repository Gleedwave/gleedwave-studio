import type { MediaAsset, MediaKind, SampleClipId } from './types';
import { makeId } from './types';

export interface SampleClipMeta {
  id: SampleClipId;
  label: string;
  kind: 'video' | 'audio';
  duration: number;
  tagline: string;
  swatch: string;
  fileName: string;
}

export const SAMPLE_CLIP_CATALOG: SampleClipMeta[] = [
  {
    id: 'stereo-synth-loop',
    label: 'Stereo Synth Loop',
    kind: 'audio',
    duration: 5,
    tagline: '5s stereo PCM synth bed for A1/A2',
    swatch: 'linear-gradient(135deg, #14b8a6, #0f766e)',
    fileName: 'stereo-synth-loop.wav',
  },
];

function inferCodecLabel(mime: string, name: string, kind: MediaKind): string {
  const lower = `${mime} ${name}`.toLowerCase();
  if (kind === 'image') {
    if (lower.includes('png')) return 'PNG';
    if (lower.includes('webp')) return 'WebP';
    if (lower.includes('jpg') || lower.includes('jpeg')) return 'JPEG';
    return 'Image';
  }
  if (kind === 'audio') {
    if (lower.includes('wav')) return 'PCM WAV';
    if (lower.includes('mp3') || lower.includes('mpeg')) return 'MP3';
    if (lower.includes('ogg') || lower.includes('opus')) return 'Opus/OGG';
    if (lower.includes('aac') || lower.includes('m4a')) return 'AAC';
    return 'Audio';
  }
  if (lower.includes('webm')) return 'VP8/WebM';
  if (lower.includes('mov') || lower.includes('quicktime')) return 'QuickTime';
  if (lower.includes('mp4')) return 'H.264/MP4';
  return 'Video';
}

function probeVideoMetadata(
  url: string,
): Promise<{ duration: number; width: number; height: number; hintedAudio: boolean }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const finish = (
      duration: number,
      width: number,
      height: number,
      hintedAudio: boolean,
    ) => {
      video.removeAttribute('src');
      video.load();
      resolve({
        duration: Number.isFinite(duration) && duration > 0.1 ? duration : 4,
        width: width || 1280,
        height: height || 720,
        hintedAudio,
      });
    };
    video.onloadedmetadata = () => {
      const v = video as HTMLVideoElement & {
        mozHasAudio?: boolean;
        audioTracks?: { length: number };
      };
      const hinted =
        Boolean(v.mozHasAudio) ||
        Boolean(v.audioTracks && v.audioTracks.length > 0);
      finish(video.duration, video.videoWidth, video.videoHeight, hinted);
    };
    video.onerror = () => finish(4, 1280, 720, false);
    video.src = url;
  });
}

export async function extractVideoThumbnails(
  url: string,
  duration: number,
  count = 6,
): Promise<string[]> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const thumbs: string[] = [];
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      resolve([]);
      return;
    }

    let settled = false;
    const cleanup = () => {
      if (settled) return;
      settled = true;
      video.removeAttribute('src');
      video.load();
      resolve(thumbs);
    };

    const timeout = window.setTimeout(cleanup, 6000);
    const safeDur = Math.max(0.2, duration);
    const timestamps = Array.from({ length: count }, (_, idx) =>
      Math.min(safeDur - 0.05, Math.max(0.02, ((idx + 0.5) / count) * safeDur)),
    );

    let index = 0;

    const captureCurrent = () => {
      try {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const vw = video.videoWidth || 160;
        const vh = video.videoHeight || 90;
        const scale = Math.max(canvas.width / vw, canvas.height / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.drawImage(
          video,
          (canvas.width - dw) / 2,
          (canvas.height - dh) / 2,
          dw,
          dh,
        );
        thumbs.push(canvas.toDataURL('image/jpeg', 0.62));
      } catch {
        // Ignore single frame failure.
      }
      index += 1;
      if (index < timestamps.length) {
        try {
          video.currentTime = timestamps[index];
        } catch {
          window.clearTimeout(timeout);
          cleanup();
        }
      } else {
        window.clearTimeout(timeout);
        cleanup();
      }
    };

    video.onseeked = captureCurrent;
    video.onerror = () => {
      window.clearTimeout(timeout);
      cleanup();
    };
    video.onloadeddata = () => {
      try {
        video.currentTime = timestamps[0];
      } catch {
        window.clearTimeout(timeout);
        cleanup();
      }
    };
    video.src = url;
  });
}

function decodePeaksFromBuffer(decoded: AudioBuffer, barCount: number): number[] {
  const channelData = decoded.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.0001;

  for (let i = 0; i < barCount; i += 1) {
    const start = i * blockSize;
    let peak = 0;
    for (let j = 0; j < blockSize && start + j < channelData.length; j += 4) {
      const v = Math.abs(channelData[start + j]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Math.max(0.08, p / maxPeak));
}

export async function extractAudioWaveform(
  blob: Blob,
  barCount = 84,
): Promise<{ duration: number; peaks: number[] }> {
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const normalized = decodePeaksFromBuffer(decoded, barCount);
    const dur = decoded.duration;
    await ctx.close().catch(() => {});
    return {
      duration: Number.isFinite(dur) && dur > 0.1 ? dur : 4,
      peaks: normalized,
    };
  } catch {
    return {
      duration: 4,
      peaks: Array.from(
        { length: barCount },
        (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.35)),
      ),
    };
  }
}

/**
 * Attempts to decode an embedded audio stream from a video Blob via Web Audio.
 * Returns { hasAudio: true, peaks } when real audio samples are present.
 */
export async function tryExtractVideoAudioWaveform(
  blob: Blob,
  barCount = 84,
): Promise<{ hasAudio: boolean; peaks: number[] }> {
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return { hasAudio: false, peaks: [] };
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const hasChannels = decoded.numberOfChannels > 0 && decoded.length > 0;
    const peaks = hasChannels ? decodePeaksFromBuffer(decoded, barCount) : [];
    await ctx.close().catch(() => {});
    return { hasAudio: hasChannels, peaks };
  } catch {
    return { hasAudio: false, peaks: [] };
  }
}

async function extractImageAsset(
  url: string,
): Promise<{ thumbnail: string; width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const scale = Math.max(
          canvas.width / img.naturalWidth,
          canvas.height / img.naturalHeight,
        );
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(
          img,
          (canvas.width - dw) / 2,
          (canvas.height - dh) / 2,
          dw,
          dh,
        );
      }
      resolve({
        thumbnail: canvas.toDataURL('image/jpeg', 0.72),
        width: img.naturalWidth || 1280,
        height: img.naturalHeight || 720,
      });
    };
    img.onerror = () => resolve({ thumbnail: url, width: 1280, height: 720 });
    img.src = url;
  });
}

export async function createMediaAssetFromBlob(
  blob: Blob,
  name: string,
  kindOverride?: MediaKind,
  extra?: { hasAudio?: boolean; linkedAudioAssetId?: string; waveform?: number[] },
): Promise<MediaAsset> {
  const mime = blob.type.toLowerCase();
  const kind: MediaKind =
    kindOverride ??
    (mime.startsWith('audio/')
      ? 'audio'
      : mime.startsWith('image/')
        ? 'image'
        : 'video');

  const url = URL.createObjectURL(blob);
  const codec = inferCodecLabel(mime, name, kind);

  if (kind === 'video') {
    const meta = await probeVideoMetadata(url);
    const thumbnails = await extractVideoThumbnails(url, meta.duration, 6);

    let hasAudio = Boolean(extra?.hasAudio);
    let waveform = extra?.waveform ?? [];

    if (!extra?.linkedAudioAssetId && waveform.length === 0) {
      const probedAudio = await tryExtractVideoAudioWaveform(blob, 84);
      if (probedAudio.hasAudio) {
        hasAudio = true;
        waveform = probedAudio.peaks;
      } else if (meta.hintedAudio) {
        hasAudio = true;
        waveform = Array.from(
          { length: 84 },
          (_, i) => 0.22 + 0.55 * Math.abs(Math.sin(i * 0.28 + 0.7)),
        );
      }
    }

    return {
      id: makeId('vid'),
      name,
      kind: 'video',
      blob,
      url,
      duration: Number(meta.duration.toFixed(2)),
      width: meta.width,
      height: meta.height,
      fps: 30,
      codec,
      sizeBytes: blob.size,
      thumbnails,
      waveform,
      hasAudio,
      linkedAudioAssetId: extra?.linkedAudioAssetId,
    };
  }

  if (kind === 'audio') {
    const { duration, peaks } = await extractAudioWaveform(blob, 84);
    return {
      id: makeId('aud'),
      name,
      kind: 'audio',
      blob,
      url,
      duration: Number(duration.toFixed(2)),
      width: 0,
      height: 0,
      fps: 0,
      codec,
      sizeBytes: blob.size,
      thumbnails: [],
      waveform: peaks,
      hasAudio: true,
    };
  }

  const imgMeta = await extractImageAsset(url);
  return {
    id: makeId('img'),
    name,
    kind: 'image',
    blob,
    url,
    duration: 4,
    width: imgMeta.width,
    height: imgMeta.height,
    fps: 0,
    codec,
    sizeBytes: blob.size,
    thumbnails: [imgMeta.thumbnail],
    waveform: [],
    hasAudio: false,
  };
}

/**
 * Generates a tailored stereo 16-bit PCM WAV Blob for each procedural sample clip
 * so Fairlight mixing, Web Audio waveforms, and FFmpeg exports all work reliably.
 */
export function generateSampleAudioBlob(
  profile: string = 'stereo-synth-loop',
  durationOverride?: number,
): Blob {
  const sampleRate = 44100;
  const duration =
    durationOverride ?? (profile === 'stereo-synth-loop' ? 5 : 4);
  const frameCount = Math.floor(sampleRate * duration);
  const numChannels = 2;
  const blockAlign = numChannels * 2;
  const dataSize = frameCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i += 1) {
    const t = i / sampleRate;
    let left = 0;
    let right = 0;

    {
      // Stereo Synth Loop (5s rhythmic chord progression)
      const chords = [220, 277.18, 329.63, 440, 329.63];
      const step = Math.min(chords.length - 1, Math.floor(t));
      const localT = t - step;
      const freq = chords[step];
      const pulse =
        Math.sin(Math.min(1, localT / 0.08) * (Math.PI / 2)) *
        Math.exp(-localT * 1.8);
      const beat = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2 * t);
      left =
        (0.45 * Math.sin(2 * Math.PI * freq * t) +
          0.2 * Math.sin(2 * Math.PI * freq * 1.5 * t)) *
        pulse *
        (0.65 + 0.35 * beat);
      right =
        (0.45 * Math.sin(2 * Math.PI * freq * 1.004 * t) +
          0.2 * Math.sin(2 * Math.PI * (freq / 2) * t)) *
        pulse *
        (0.65 + 0.35 * beat);
    }

    for (const sample of [left, right]) {
      const clamped = Math.max(-1, Math.min(1, sample * 0.65));
      view.setInt16(
        offset,
        clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
        true,
      );
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Builds the built-in audio sample bundle. All video starters were removed;
 * stock video now comes from the R2-hosted 4K catalog (see stock4kCatalog.ts).
 */
export async function generateSampleClipBundle(
  sampleId: SampleClipId,
): Promise<{ primary: MediaAsset; pairedAudio?: MediaAsset }> {
  const meta =
    SAMPLE_CLIP_CATALOG.find((item) => item.id === sampleId) ??
    SAMPLE_CLIP_CATALOG[0];
  const blob = generateSampleAudioBlob('stereo-synth-loop', 5);
  const primary = await createMediaAssetFromBlob(blob, meta.fileName, 'audio');
  return { primary };
}
