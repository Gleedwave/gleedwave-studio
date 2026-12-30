import { useEffect, useRef } from 'react';
import type { WaveformPeaks } from '../audio/waveforms.ts';

interface WaveformCanvasProps {
  waveform: WaveformPeaks | null;
  playheadFraction?: number;
  height?: number;
  color?: string;
}

export function WaveformCanvas({
  waveform,
  playheadFraction = 0,
  height = 56,
  color = '#38bdf8',
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const midY = h / 2;

    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);

    // Center zero-crossing hairline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, midY + 0.5);
    ctx.lineTo(w, midY + 0.5);
    ctx.stroke();

    if (waveform && waveform.bucketCount > 0) {
      const { peaks, bucketCount, peakAbs } = waveform;
      const norm = peakAbs > 0 ? 1 / peakAbs : 1;
      const stepX = w / bucketCount;
      const ampScale = (h * 0.44) * norm;

      ctx.fillStyle = color;
      for (let i = 0; i < bucketCount; i++) {
        const minV = peaks[i * 2];
        const maxV = peaks[i * 2 + 1];
        const yTop = midY - maxV * ampScale;
        const yBot = midY - minV * ampScale;
        const barH = Math.max(1, yBot - yTop);
        ctx.fillRect(i * stepX, yTop, Math.max(1, stepX - 0.5), barH);
      }
    }

    // Playhead indicator
    const clamped = Math.max(0, Math.min(1, playheadFraction));
    const px = Math.round(clamped * w) + 0.5;
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }, [waveform, playheadFraction, color]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={height}
      style={{
        width: '100%',
        height,
        borderRadius: 6,
        border: '1px solid #1f2430',
        display: 'block',
        background: '#09090b',
      }}
    />
  );
}
