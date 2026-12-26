import type { MediaAsset, MediaKind, SampleClipId } from './types';
import { makeId } from './types';
import { probeMediaContainerViaWasm } from './wasmCutBridge';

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
    id: 'warm-sunset',
    label: 'Warm Sunset Gradient',
    kind: 'video',
    duration: 3,
    tagline: 'Golden dusk bokeh + calibration strip',
    swatch: 'linear-gradient(135deg, #f97316, #be123c)',
    fileName: 'warm-sunset-gradient.webm',
  },
  {
    id: 'dark-studio-grid',
    label: 'Dark Studio Grid',
    kind: 'video',
    duration: 3,
    tagline: '3D neon perspective grid + scan sweep',
    swatch: 'linear-gradient(135deg, #0f172a, #4f46e5)',
    fileName: 'dark-studio-grid.webm',
  },
  {
    id: 'abstract-motion-waves',
    label: 'Abstract Motion Waves',
    kind: 'video',
    duration: 3,
    tagline: 'Flowing aurora sine ribbons in motion',
    swatch: 'linear-gradient(135deg, #0ea5e9, #1e3a8a)',
    fileName: 'abstract-motion-waves.webm',
  },
  {
    id: 'neon-light-leaks',
    label: 'Neon Light Leaks',
    kind: 'video',
    duration: 3,
    tagline: 'Anamorphic magenta & amber prism flares',
    swatch: 'linear-gradient(135deg, #ec4899, #f59e0b)',
    fileName: 'neon-light-leaks.webm',
  },
  {
    id: 'film-grain-overlay',
    label: 'Film Grain Overlay',
    kind: 'video',
    duration: 3,
    tagline: '35mm organic grain + dust speckle loop',
    swatch: 'linear-gradient(135deg, #475569, #09090b)',
    fileName: 'film-grain-overlay.webm',
  },
  {
    id: 'color-bars-tone',
    label: 'Color Bars & Tone',
    kind: 'video',
    duration: 3,
    tagline: 'SMPTE HD color bars + 1 kHz reference tone',
    swatch: 'linear-gradient(90deg, #e2e8f0 0 14%, #eab308 14% 28%, #06b6d4 28% 42%, #22c55e 42% 57%, #d946ef 57% 71%, #ef4444 71% 85%, #2563eb 85% 100%)',
    fileName: 'color-bars-tone.webm',
  },
  {
    id: 'countdown-leader',
    label: 'Countdown Leader (5→1)',
    kind: 'video',
    duration: 3,
    tagline: 'Classic Academy 5→1 radar sweep leader',
    swatch: 'linear-gradient(135deg, #334155, #0f172a)',
    fileName: 'countdown-leader.webm',
  },
  {
    id: 'talking-head-card',
    label: 'Talking-Head Test Card',
    kind: 'video',
    duration: 3,
    tagline: 'Eye-line rule-of-thirds & skin-tone chart',
    swatch: 'linear-gradient(135deg, #0f766e, #1e293b)',
    fileName: 'talking-head-test-card.webm',
  },
  {
    id: 'split-screen-bg',
    label: 'Split-Screen Background',
    kind: 'video',
    duration: 3,
    tagline: 'Dual-pane editorial comparison backdrop',
    swatch: 'linear-gradient(90deg, #1e3a8a 50%, #7c2d12 50%)',
    fileName: 'split-screen-bg.webm',
  },
  {
    id: 'matte-solid',
    label: 'Matte Black / Solid',
    kind: 'video',
    duration: 3,
    tagline: 'Clean deep charcoal matte generator',
    swatch: 'linear-gradient(135deg, #111827, #020617)',
    fileName: 'matte-black-solid.webm',
  },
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
  let codec = inferCodecLabel(mime, name, kind);

  if (kind === 'video' || kind === 'audio') {
    try {
      const probeSlice = blob.size <= 4 * 1024 * 1024 ? blob : blob.slice(0, 1024 * 1024);
      const probed = await probeMediaContainerViaWasm(new Uint8Array(await probeSlice.arrayBuffer()));
      if (probed?.ok && probed.codecLabel) {
        codec = probed.codecLabel;
      }
    } catch {
      // Keep inferred codec label if container is fragmented or non-ISOBMFF/MKV
    }
  }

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
  profile: SampleClipId = 'stereo-synth-loop',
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
  let noiseState = 1234567;
  const nextNoise = () => {
    noiseState = (noiseState * 16807) % 2147483647;
    return (noiseState / 1073741823.5) - 1;
  };

  for (let i = 0; i < frameCount; i += 1) {
    const t = i / sampleRate;
    const envFade =
      Math.min(1, t / 0.12) * Math.min(1, (duration - t) / 0.18);
    let left = 0;
    let right = 0;

    if (profile === 'windy-horizon') {
      // Soft coastal ocean breeze swell + airy major-9 chord
      const swell = 0.45 + 0.45 * Math.sin(2 * Math.PI * 0.35 * t);
      const breeze = nextNoise() * 0.12 * swell;
      const chordL =
        0.3 * Math.sin(2 * Math.PI * 196 * t) +
        0.22 * Math.sin(2 * Math.PI * 246.94 * t) +
        0.16 * Math.sin(2 * Math.PI * 293.66 * t);
      const chordR =
        0.3 * Math.sin(2 * Math.PI * 197.2 * t) +
        0.22 * Math.sin(2 * Math.PI * 329.63 * t) +
        0.14 * Math.sin(2 * Math.PI * 392 * t);
      left = (chordL * (0.6 + 0.4 * swell) + breeze) * envFade;
      right = (chordR * (0.6 + 0.4 * swell) - breeze * 0.8) * envFade;
    } else if (profile === 'neon-city-grid') {
      // Punchy synthwave 16th-note arpeggio + sub bass
      const arp = [146.83, 220, 293.66, 349.23, 440, 349.23, 293.66, 220];
      const stepIdx = Math.floor(t * 6) % arp.length;
      const stepLocal = (t * 6) % 1;
      const pluck = Math.exp(-stepLocal * 4.2);
      const f = arp[stepIdx];
      const saw =
        0.4 * Math.sin(2 * Math.PI * f * t) +
        0.2 * Math.sin(2 * Math.PI * f * 2 * t) +
        0.1 * Math.sin(2 * Math.PI * f * 3 * t);
      const bass = 0.35 * Math.sin(2 * Math.PI * 73.42 * t);
      left = (saw * pluck * 0.9 + bass) * envFade;
      right = (saw * pluck * 0.75 * Math.sin(t * 3 + 1) + bass) * envFade;
    } else if (profile === 'warm-sunset') {
      // Golden dusk lush warm pad + gentle shimmer
      const mod = 0.7 + 0.3 * Math.sin(2 * Math.PI * 0.5 * t);
      const padL =
        0.34 * Math.sin(2 * Math.PI * 174.61 * t) +
        0.25 * Math.sin(2 * Math.PI * 220 * t) +
        0.18 * Math.sin(2 * Math.PI * 261.63 * t);
      const padR =
        0.34 * Math.sin(2 * Math.PI * 175.4 * t) +
        0.25 * Math.sin(2 * Math.PI * 261.63 * t) +
        0.18 * Math.sin(2 * Math.PI * 329.63 * t);
      left = padL * mod * envFade;
      right = padR * mod * envFade;
    } else if (profile === 'minimal-title-card') {
      // Crisp editorial bell chime hit + clean sub swell
      const hit1 = Math.exp(-t * 2.1);
      const hit2 = t > 1.4 ? Math.exp(-(t - 1.4) * 2.5) : 0;
      const bellL =
        0.5 * Math.sin(2 * Math.PI * 523.25 * t) * hit1 +
        0.42 * Math.sin(2 * Math.PI * 659.25 * t) * hit2;
      const bellR =
        0.45 * Math.sin(2 * Math.PI * 524.5 * t) * hit1 +
        0.48 * Math.sin(2 * Math.PI * 783.99 * t) * hit2;
      const sub = 0.24 * Math.sin(2 * Math.PI * 130.81 * t) * Math.sin((t / duration) * Math.PI);
      left = (bellL + sub) * envFade;
      right = (bellR + sub) * envFade;
    } else {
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

function drawSampleFrame(
  ctx: CanvasRenderingContext2D,
  sampleId: Exclude<SampleClipId, 'stereo-synth-loop'>,
  t: number,
  elapsedSec: number,
) {
  const W = 640;
  const H = 360;

  if (sampleId === 'windy-horizon') {
    // Coastal sky + horizon + animated rolling sea waves + clouds + sun
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    sky.addColorStop(0, '#0c4a6e');
    sky.addColorStop(0.55, '#0284c7');
    sky.addColorStop(1, '#7dd3fc');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.62);

    // Warm sun gliding slightly
    const sunX = 460 + t * 50;
    const sun = ctx.createRadialGradient(sunX, 118, 12, sunX, 118, 115);
    sun.addColorStop(0, '#fef08a');
    sun.addColorStop(0.4, 'rgba(253, 224, 71, 0.45)');
    sun.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(sunX, 118, 115, 0, Math.PI * 2);
    ctx.fill();

    // Drifting clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    for (let c = 0; c < 4; c += 1) {
      const cx = ((c * 195 + t * 180) % (W + 160)) - 80;
      const cy = 54 + c * 24;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 74, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ocean body
    const sea = ctx.createLinearGradient(0, H * 0.56, 0, H);
    sea.addColorStop(0, '#0369a1');
    sea.addColorStop(1, '#082f49');
    ctx.fillStyle = sea;
    ctx.fillRect(0, H * 0.56, W, H * 0.44);

    // 4 layered windy wave ribbons
    for (let layer = 0; layer < 4; layer += 1) {
      ctx.beginPath();
      const baseY = 216 + layer * 32;
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 10) {
        const y =
          baseY +
          Math.sin(x * 0.018 + t * Math.PI * (4 + layer * 1.4) + layer) *
            (10 + layer * 3);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = `rgba(56, 189, 248, ${0.18 + layer * 0.09})`;
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Windy Horizon', 34, 54);
    ctx.fillStyle = 'rgba(224, 242, 254, 0.88)';
    ctx.font = '600 14px ui-monospace, monospace';
    ctx.fillText(`30fps · TC ${elapsedSec.toFixed(2)}s / 4.00s`, 34, 80);
    return;
  }

  if (sampleId === 'neon-city-grid') {
    // Deep cyber night sky
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#090319');
    bg.addColorStop(0.54, '#2e1065');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Retro synthwave sun behind skyline
    const sunGrad = ctx.createLinearGradient(0, 52, 0, 210);
    sunGrad.addColorStop(0, '#fde047');
    sunGrad.addColorStop(0.5, '#f43f5e');
    sunGrad.addColorStop(1, '#a855f7');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(W / 2, 160, 74, 0, Math.PI * 2);
    ctx.fill();

    // Horizontal scan cutouts on synth sun
    ctx.fillStyle = '#240b52';
    for (let s = 0; s < 5; s += 1) {
      ctx.fillRect(W / 2 - 80, 156 + s * 13, 160, 3 + s * 0.8);
    }

    // Skyline silhouettes with pulsing cyan/magenta windows
    const heights = [62, 110, 84, 134, 72, 122, 95, 140, 82, 108, 68, 96];
    const bw = W / heights.length;
    heights.forEach((bh, idx) => {
      const bx = idx * bw;
      const by = 212 - bh;
      ctx.fillStyle = '#0f0728';
      ctx.fillRect(bx + 2, by, bw - 4, bh);
      ctx.strokeStyle = idx % 2 === 0 ? '#22d3ee' : '#ec4899';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 2, by, bw - 4, bh);
    });

    // Scrolling perspective neon grid
    ctx.fillStyle = '#09041c';
    ctx.fillRect(0, 212, W, H - 212);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.lineWidth = 1.6;
    for (let i = -8; i <= 8; i += 1) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 24, 212);
      ctx.lineTo(W / 2 + i * 118, H);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(236, 72, 153, 0.75)';
    for (let row = 0; row < 9; row += 1) {
      const prog = ((row + (t * 8) % 1) / 9);
      const y = 212 + prog * prog * (H - 212);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Neon City Grid', 32, 48);
    ctx.fillStyle = '#67e8f9';
    ctx.font = '600 14px ui-monospace, monospace';
    ctx.fillText(`SYNTH 30fps · ${elapsedSec.toFixed(2)}s`, 32, 72);
    return;
  }

  if (sampleId === 'warm-sunset') {
    // Rich golden/amber/crimson dusk for color grading & vectorscope testing
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#450a0a');
    grad.addColorStop(0.42, '#c2410c');
    grad.addColorStop(0.76, '#f59e0b');
    grad.addColorStop(1, '#fef3c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Drifting lens flare bokeh spheres
    const bokeh = [
      { x: 110 + t * 220, y: 120 + Math.sin(t * 5) * 18, r: 78, c: 'rgba(254, 240, 138, 0.48)' },
      { x: 520 - t * 210, y: 175 + Math.cos(t * 4) * 22, r: 96, c: 'rgba(251, 113, 133, 0.42)' },
      { x: 310 + Math.sin(t * 6) * 90, y: 240, r: 62, c: 'rgba(253, 186, 116, 0.45)' },
    ];
    for (const b of bokeh) {
      const rg = ctx.createRadialGradient(b.x, b.y, 8, b.x, b.y, b.r);
      rg.addColorStop(0, b.c);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layered rolling dusk hills
    ctx.fillStyle = 'rgba(67, 20, 7, 0.65)';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) {
      const y = 266 + Math.sin(x * 0.011 + 0.8) * 24 - Math.cos(x * 0.005) * 14;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Color checker ramp bottom left for grading calibration
    const swatches = ['#ef4444', '#f59e0b', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#ffffff', '#0f172a'];
    swatches.forEach((hex, idx) => {
      ctx.fillStyle = hex;
      ctx.fillRect(32 + idx * 24, 314, 22, 16);
    });

    ctx.fillStyle = '#fffbeb';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Warm Sunset', 32, 56);
    ctx.fillStyle = 'rgba(255, 251, 235, 0.85)';
    ctx.font = '600 14px ui-monospace, monospace';
    ctx.fillText(`GOLDEN HOUR · ${elapsedSec.toFixed(2)}s / 4.00s`, 32, 82);
    return;
  }

  if (sampleId === 'dark-studio-grid') {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(0.55, '#0f172a');
    bg.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Horizon glow
    const glow = ctx.createRadialGradient(W / 2, H * 0.46, 10, W / 2, H * 0.46, 220);
    glow.addColorStop(0, 'rgba(99, 102, 241, 0.55)');
    glow.addColorStop(0.6, 'rgba(56, 189, 248, 0.18)');
    glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Perspective floor grid
    const horizonY = H * 0.48;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 1.2;
    for (let i = -8; i <= 8; i += 1) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 24, horizonY);
      ctx.lineTo(W / 2 + i * 115, H);
      ctx.stroke();
    }
    for (let r = 0; r < 10; r += 1) {
      const p = ((r / 10 + t * 0.8) % 1) ** 1.8;
      const y = horizonY + p * (H - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('DARK STUDIO GRID', 28, 48);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '600 13px ui-monospace, monospace';
    ctx.fillText(`3D STAGE · ${elapsedSec.toFixed(2)}s`, 28, 70);
    return;
  }

  if (sampleId === 'abstract-motion-waves') {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#042f2e');
    bg.addColorStop(0.5, '#0c4a6e');
    bg.addColorStop(1, '#312e81');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const colors = [
      'rgba(56, 189, 248, 0.55)',
      'rgba(45, 212, 191, 0.48)',
      'rgba(167, 139, 250, 0.45)',
      'rgba(244, 114, 182, 0.36)',
    ];
    for (let w = 0; w < 4; w += 1) {
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 12) {
        const y =
          120 +
          w * 46 +
          Math.sin(x * 0.014 + t * Math.PI * 2 * (1.2 + w * 0.35) + w * 1.4) * 34 +
          Math.cos(x * 0.008 - t * Math.PI * 2) * 16;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = colors[w];
      ctx.fill();
    }
    ctx.fillStyle = '#f0f9ff';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ABSTRACT MOTION WAVES', 28, 48);
    return;
  }

  if (sampleId === 'neon-light-leaks') {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, W, H);
    const orbs = [
      { x: 120 + Math.sin(t * Math.PI * 2) * 120, y: 120 + Math.cos(t * Math.PI * 2) * 45, r: 210, c: 'rgba(236, 72, 153, 0.72)' },
      { x: 480 + Math.cos(t * Math.PI * 2) * 110, y: 210 - Math.sin(t * Math.PI * 2) * 60, r: 230, c: 'rgba(249, 115, 22, 0.68)' },
      { x: 310 + Math.sin(t * Math.PI * 4) * 70, y: 190, r: 170, c: 'rgba(56, 189, 248, 0.55)' },
    ];
    ctx.globalCompositeOperation = 'screen';
    for (const o of orbs) {
      const g = ctx.createRadialGradient(o.x, o.y, 10, o.x, o.y, o.r);
      g.addColorStop(0, o.c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // Anamorphic horizontal streak
    const streakY = 165 + Math.sin(t * Math.PI * 2) * 28;
    const st = ctx.createLinearGradient(0, streakY - 12, 0, streakY + 12);
    st.addColorStop(0, 'rgba(255,255,255,0)');
    st.addColorStop(0.5, 'rgba(254, 215, 170, 0.55)');
    st.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = st;
    ctx.fillRect(0, streakY - 12, W, 24);
    ctx.globalCompositeOperation = 'source-over';
    return;
  }

  if (sampleId === 'film-grain-overlay') {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, W, H);
    let seed = Math.floor(t * 9000) + 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 650; i += 1) {
      const gx = rnd() * W;
      const gy = rnd() * H;
      const lum = Math.floor(90 + rnd() * 145);
      ctx.fillStyle = `rgba(${lum},${lum},${lum},${(0.18 + rnd() * 0.3).toFixed(2)})`;
      ctx.fillRect(gx, gy, 2.2, 2.2);
    }
    // Subtle vertical film scratch
    if (rnd() > 0.45) {
      const sx = rnd() * W;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + (rnd() - 0.5) * 6, H);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(248,250,252,0.75)';
    ctx.font = '600 13px ui-monospace, monospace';
    ctx.fillText('35MM FILM GRAIN OVERLAY · BLEND: SCREEN / OVERLAY', 24, 34);
    return;
  }

  if (sampleId === 'color-bars-tone') {
    const bars = ['#e5e7eb', '#eab308', '#06b6d4', '#22c55e', '#d946ef', '#ef4444', '#2563eb'];
    const bw = W / bars.length;
    bars.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * bw, 0, bw + 1, H * 0.68);
    });
    const sub = ['#2563eb', '#111827', '#d946ef', '#111827', '#06b6d4', '#111827', '#e5e7eb'];
    sub.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * bw, H * 0.68, bw + 1, H * 0.1);
    });
    // PLUGE bottom strip
    const pluge = ['#0f172a', '#ffffff', '#1e1b4b', '#09090b', '#020617', '#18181b', '#27272a'];
    pluge.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * bw, H * 0.78, bw + 1, H * 0.22);
    });
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(W / 2 - 140, H * 0.38, 280, 44);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '700 18px ui-monospace, monospace';
    ctx.fillText(`SMPTE HD BARS · 1kHz · ${elapsedSec.toFixed(1)}s`, W / 2, H * 0.38 + 28);
    ctx.textAlign = 'left';
    return;
  }

  if (sampleId === 'countdown-leader') {
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H / 2;
    const countNum = Math.max(1, 5 - Math.floor(t * 5));
    const subSweep = (t * 5) % 1;

    // Radar sweep sector
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 140, -Math.PI / 2, -Math.PI / 2 + subSweep * Math.PI * 2);
    ctx.closePath();
    ctx.fill();

    // Target rings & crosshairs
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 130, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(W, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, H);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 116px ui-monospace, monospace';
    ctx.fillText(String(countNum), cx, cy + 4);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    return;
  }

  if (sampleId === 'talking-head-card') {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(1, '#134e4a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Rule of thirds + eye-line guide
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 3, 0); ctx.lineTo(W / 3, H);
    ctx.moveTo((W * 2) / 3, 0); ctx.lineTo((W * 2) / 3, H);
    ctx.moveTo(0, H / 3); ctx.lineTo(W, H / 3);
    ctx.moveTo(0, (H * 2) / 3); ctx.lineTo(W, (H * 2) / 3);
    ctx.stroke();

    // Subject silhouette + warm skin-tone reference disc
    const bob = Math.sin(t * Math.PI * 2) * 3;
    ctx.fillStyle = '#e5b899';
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.34 + bob, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.78 + bob, 118, 92, 0, Math.PI, 0, false);
    ctx.fill();

    // Eye-line label
    ctx.strokeStyle = '#fbbf24';
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(40, H * 0.33);
    ctx.lineTo(W - 40, H * 0.33);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fef3c7';
    ctx.font = '700 13px ui-monospace, monospace';
    ctx.fillText('EYE LINE (UPPER THIRD) · SKIN TONE REF', 24, 30);
    return;
  }

  if (sampleId === 'split-screen-bg') {
    const leftG = ctx.createLinearGradient(0, 0, W / 2, H);
    leftG.addColorStop(0, '#0f172a');
    leftG.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = leftG;
    ctx.fillRect(0, 0, W / 2, H);

    const rightG = ctx.createLinearGradient(W / 2, 0, W, H);
    rightG.addColorStop(0, '#7c2d12');
    rightG.addColorStop(1, '#ea580c');
    ctx.fillStyle = rightG;
    ctx.fillRect(W / 2, 0, W / 2, H);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(W / 2 - 2, 0, 4, H);

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('SCENE A', W * 0.25, H / 2);
    ctx.fillText('SCENE B', W * 0.75, H / 2);
    ctx.textAlign = 'left';
    return;
  }

  if (sampleId === 'matte-solid') {
    const bg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.65);
    bg.addColorStop(0, '#18181b');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.strokeRect(20, 20, W - 40, H - 40);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.font = '600 12px ui-monospace, monospace';
    ctx.fillText('MATTE SOLID GENERATOR · #09090B', 32, H - 30);
    return;
  }

  // minimal-title-card
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#020617');
  bg.addColorStop(0.55, '#0f172a');
  bg.addColorStop(1, '#1e293b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
  ctx.lineWidth = 1;
  for (let gx = 40; gx < W; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 40; gy < H; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  const sheenX = -160 + t * (W + 320);
  const sheen = ctx.createLinearGradient(sheenX - 90, 0, sheenX + 90, H);
  sheen.addColorStop(0, 'rgba(56, 189, 248, 0)');
  sheen.addColorStop(0.5, 'rgba(56, 189, 248, 0.22)');
  sheen.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 32, W - 72, H - 64);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(140, 206, Math.round((W - 280) * Math.min(1, t * 1.15)), 3);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 36px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('GLEEDWAVE STUDIO', W / 2, 162);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 15px ui-monospace, monospace';
  ctx.fillText('MINIMAL TITLE CARD · PRO EDIT REEL', W / 2, 192);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`TC 00:00:0${Math.floor(elapsedSec)}:${String(Math.floor((elapsedSec % 1) * 30)).padStart(2, '0')}`, W / 2, 236);
  ctx.textAlign = 'left';
}

const samplePreviewCache = new Map<string, string>();

/** Renders an instant crisp 160×90 preview data URL for any procedural sample tile. */
export function renderSamplePreviewDataUrl(sampleId: SampleClipId): string {
  if (sampleId === 'stereo-synth-loop') return '';
  const cached = samplePreviewCache.get(sampleId);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';
  const full = document.createElement('canvas');
  full.width = 640;
  full.height = 360;
  const fctx = full.getContext('2d');
  if (!fctx) return '';
  drawSampleFrame(fctx, sampleId, 0.35, 1.05);

  const thumb = document.createElement('canvas');
  thumb.width = 160;
  thumb.height = 90;
  const tctx = thumb.getContext('2d');
  if (!tctx) return '';
  tctx.drawImage(full, 0, 0, 160, 90);
  try {
    const url = thumb.toDataURL('image/jpeg', 0.78);
    samplePreviewCache.set(sampleId, url);
    return url;
  } catch {
    return '';
  }
}

export async function generateSampleVideoBlob(
  sampleId: Exclude<SampleClipId, 'stereo-synth-loop'> = 'warm-sunset',
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const mimeCandidates = [
    'video/webm;codecs=vp8',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  const mimeType =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(
    stream,
    mimeType ? { mimeType } : undefined,
  );
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
  });

  recorder.start(100);
  const totalMs = 2600;
  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const drawFrame = () => {
      const elapsed = performance.now() - startMs;
      const t = Math.min(1, elapsed / totalMs);
      drawSampleFrame(ctx, sampleId, t, elapsed / 1000);
      if (elapsed < totalMs) {
        requestAnimationFrame(drawFrame);
      } else {
        resolve();
      }
    };
    drawFrame();
  });

  recorder.stop();
  stream.getTracks().forEach((tr) => tr.stop());
  return stopped;
}

/**
 * Generates a complete procedural sample clip (and paired stereo WAV audio asset
 * for video samples so adding it automatically populates linked V1 + A1 tracks!).
 */
export async function generateSampleClipBundle(
  sampleId: SampleClipId,
): Promise<{ primary: MediaAsset; pairedAudio?: MediaAsset }> {
  const meta =
    SAMPLE_CLIP_CATALOG.find((item) => item.id === sampleId) ??
    SAMPLE_CLIP_CATALOG[0];

  if (meta.kind === 'audio' || sampleId === 'stereo-synth-loop') {
    const blob = generateSampleAudioBlob('stereo-synth-loop', 5);
    const primary = await createMediaAssetFromBlob(blob, meta.fileName, 'audio');
    return { primary };
  }

  const videoBlob = await generateSampleVideoBlob(sampleId);
  const audioBlob = generateSampleAudioBlob(sampleId, 3);
  const pairedAudio = await createMediaAssetFromBlob(
    audioBlob,
    `${meta.label} (Audio).wav`,
    'audio',
  );
  const primary = await createMediaAssetFromBlob(
    videoBlob,
    meta.fileName,
    'video',
    {
      hasAudio: true,
      linkedAudioAssetId: pairedAudio.id,
      waveform: pairedAudio.waveform,
    },
  );
  return { primary, pairedAudio };
}

