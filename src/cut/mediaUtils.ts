import type { MediaAsset, MediaKind } from './types';
import { makeId } from './types';

function probeVideoMetadata(
  url: string,
): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const finish = (duration: number, width: number, height: number) => {
      video.removeAttribute('src');
      video.load();
      resolve({
        duration: Number.isFinite(duration) && duration > 0.1 ? duration : 4,
        width: width || 1280,
        height: height || 720,
      });
    };
    video.onloadedmetadata = () =>
      finish(video.duration, video.videoWidth, video.videoHeight);
    video.onerror = () => finish(4, 1280, 720);
    video.src = url;
  });
}

/**
 * Extracts evenly spaced JPEG filmstrip thumbnails from a local video blob URL.
 */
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
        // Ignore single frame capture error.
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

/**
 * Decodes local audio via Web Audio API and computes normalized waveform peaks.
 */
export async function extractAudioWaveform(
  blob: Blob,
  barCount = 80,
): Promise<{ duration: number; peaks: number[] }> {
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelData = decoded.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
    const peaks: number[] = [];
    let maxPeak = 0.001;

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

    const normalized = peaks.map((p) => Math.max(0.08, p / maxPeak));
    const dur = decoded.duration;
    await ctx.close().catch(() => {});
    return {
      duration: Number.isFinite(dur) && dur > 0.1 ? dur : 4,
      peaks: normalized,
    };
  } catch {
    return {
      duration: 4,
      peaks: Array.from({ length: barCount }, (_, i) =>
        0.25 + 0.55 * Math.abs(Math.sin(i * 0.35)),
      ),
    };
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
    img.onerror = () =>
      resolve({ thumbnail: url, width: 1280, height: 720 });
    img.src = url;
  });
}

export async function createMediaAssetFromBlob(
  blob: Blob,
  name: string,
  kindOverride?: MediaKind,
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

  if (kind === 'video') {
    const meta = await probeVideoMetadata(url);
    const thumbnails = await extractVideoThumbnails(url, meta.duration, 6);
    return {
      id: makeId('vid'),
      name,
      kind: 'video',
      blob,
      url,
      duration: Number(meta.duration.toFixed(2)),
      width: meta.width,
      height: meta.height,
      thumbnails,
      waveform: [],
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
      thumbnails: [],
      waveform: peaks,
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
    thumbnails: [imgMeta.thumbnail],
    waveform: [],
  };
}

/**
 * Generates a real 4-second procedural WebM clip in-browser via Canvas + MediaRecorder.
 */
export async function generateSampleVideoBlob(clipIndex: number): Promise<Blob> {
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

  const themes: [string, string, string, string][] = [
    ['#0f172a', '#1d4ed8', '#38bdf8', 'Studio Horizon'],
    ['#0f172a', '#0f766e', '#2dd4bf', 'Emerald Pulse'],
    ['#1e1b4b', '#4f46e5', '#a5b4fc', 'Indigo Wave'],
  ];
  const [bgA, bgB, accent, title] = themes[(clipIndex - 1) % themes.length];

  recorder.start(100);
  const totalMs = 4000;
  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const drawFrame = () => {
      const elapsed = performance.now() - startMs;
      const t = Math.min(1, elapsed / totalMs);

      const grad = ctx.createLinearGradient(0, 0, 640, 360);
      grad.addColorStop(0, bgA);
      grad.addColorStop(1, bgB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 640, 360);

      // Moving ambient orb
      const orbX = 110 + t * 420;
      const orbY = 170 + Math.sin(t * Math.PI * 2) * 35;
      const orb = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, 130);
      orb.addColorStop(0, `${accent}aa`);
      orb.addColorStop(1, `${accent}00`);
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 130, 0, Math.PI * 2);
      ctx.fill();

      // Animated wave lines
      ctx.beginPath();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.5;
      for (let x = 0; x <= 640; x += 8) {
        const y = 235 + Math.sin(x * 0.02 + t * Math.PI * 6 + clipIndex) * 32;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 30px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(`${title} · #${clipIndex}`, 42, 76);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 18px ui-monospace, monospace';
      ctx.fillText(`TC ${(elapsed / 1000).toFixed(2)}s / 4.00s`, 42, 112);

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
 * Generates a warm 5-second stereo PCM WAV audio bed locally via Web Audio API.
 */
export function generateSampleAudioBlob(): Blob {
  const sampleRate = 44100;
  const duration = 5;
  const frameCount = sampleRate * duration;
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

  const chords = [220, 277.18, 329.63, 440, 329.63];
  let offset = 44;
  for (let i = 0; i < frameCount; i += 1) {
    const t = i / sampleRate;
    const step = Math.min(chords.length - 1, Math.floor(t));
    const localT = t - step;
    const freq = chords[step];
    const pulse = Math.sin(Math.min(1, localT / 0.08) * (Math.PI / 2)) * Math.exp(-localT * 1.8);
    const beat = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2 * t);
    const left =
      (0.45 * Math.sin(2 * Math.PI * freq * t) +
        0.2 * Math.sin(2 * Math.PI * freq * 1.5 * t)) *
      pulse *
      (0.65 + 0.35 * beat);
    const right =
      (0.45 * Math.sin(2 * Math.PI * freq * 1.004 * t) +
        0.2 * Math.sin(2 * Math.PI * (freq / 2) * t)) *
      pulse *
      (0.65 + 0.35 * beat);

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
