import type { MediaAsset, MediaKind } from './types';
import { makeId } from './types';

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
      peaks: Array.from(
        { length: barCount },
        (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.35)),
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
    img.onerror = () => resolve({ thumbnail: url, width: 1280, height: 720 });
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
  const codec = inferCodecLabel(mime, name, kind);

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
      fps: 30,
      codec,
      sizeBytes: blob.size,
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
      width: 0,
      height: 0,
      fps: 0,
      codec,
      sizeBytes: blob.size,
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
    fps: 0,
    codec,
    sizeBytes: blob.size,
    thumbnails: [imgMeta.thumbnail],
    waveform: [],
  };
}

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

  const themes: [string, string, string, string, string][] = [
    ['#0f172a', '#1d4ed8', '#38bdf8', '#f59e0b', 'Golden Coast'],
    ['#0f172a', '#0f766e', '#2dd4bf', '#fb7185', 'Emerald Dusk'],
    ['#1e1b4b', '#4f46e5', '#a5b4fc', '#34d399', 'Studio Prism'],
  ];
  const [bgA, bgB, accentA, accentB, title] =
    themes[(clipIndex - 1) % themes.length];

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

      // Rich dual chromatic orbs so RGB Parade & Vectorscope display lively color distribution
      const orb1X = 110 + t * 420;
      const orb1 = ctx.createRadialGradient(orb1X, 140, 12, orb1X, 140, 130);
      orb1.addColorStop(0, `${accentA}cc`);
      orb1.addColorStop(1, `${accentA}00`);
      ctx.fillStyle = orb1;
      ctx.beginPath();
      ctx.arc(orb1X, 140, 130, 0, Math.PI * 2);
      ctx.fill();

      const orb2X = 520 - t * 380;
      const orb2 = ctx.createRadialGradient(orb2X, 240, 10, orb2X, 240, 120);
      orb2.addColorStop(0, `${accentB}bb`);
      orb2.addColorStop(1, `${accentB}00`);
      ctx.fillStyle = orb2;
      ctx.beginPath();
      ctx.arc(orb2X, 240, 120, 0, Math.PI * 2);
      ctx.fill();

      // Subtle luma ramp bar at bottom-right for grading inspection
      for (let step = 0; step < 8; step += 1) {
        const lum = Math.round((step / 7) * 235) + 10;
        ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
        ctx.fillRect(42 + step * 24, 302, 22, 16);
      }

      ctx.beginPath();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      for (let x = 0; x <= 640; x += 8) {
        const y = 215 + Math.sin(x * 0.02 + t * Math.PI * 6 + clipIndex) * 28;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 30px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(`${title} · Clip #${clipIndex}`, 42, 74);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 17px ui-monospace, monospace';
      ctx.fillText(`30fps · TC ${(elapsed / 1000).toFixed(2)}s / 4.00s`, 42, 108);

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
    const pulse =
      Math.sin(Math.min(1, localT / 0.08) * (Math.PI / 2)) *
      Math.exp(-localT * 1.8);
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
