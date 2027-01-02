import React, { useEffect, useRef } from 'react';

interface ClipWaveformCanvasProps {
  peaks: number[];
  width: number;
  height: number;
  color?: string;
  centerLineColor?: string;
}

/**
 * High-DPI Canvas2D mirrored audio waveform renderer (DaVinci Resolve style).
 */
export const ClipWaveformCanvas: React.FC<ClipWaveformCanvasProps> = ({
  peaks,
  width,
  height,
  color = 'rgba(236, 253, 245, 0.88)',
  centerLineColor = 'rgba(255, 255, 255, 0.16)',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = Math.max(16, Math.round(width));
    const h = Math.max(14, Math.round(height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const midY = h / 2;

    // Subtle center baseline
    ctx.fillStyle = centerLineColor;
    ctx.fillRect(0, Math.round(midY), w, 1);

    const src =
      peaks.length > 0
        ? peaks
        : [0.22, 0.58, 0.44, 0.86, 0.35, 0.72, 0.61, 0.28, 0.79, 0.48, 0.91, 0.33];

    ctx.fillStyle = color;
    const barStep = 2;
    const barWidth = 1.25;
    const count = Math.max(1, Math.floor(w / barStep));

    for (let i = 0; i < count; i += 1) {
      const idx = Math.floor((i / count) * src.length);
      const raw = src[idx % src.length] ?? 0.35;
      const amp = Math.max(0.08, Math.min(1, raw));
      const halfBar = Math.max(1.5, amp * (h * 0.45));
      ctx.fillRect(i * barStep, midY - halfBar, barWidth, halfBar * 2);
    }
  }, [peaks, width, height, color, centerLineColor]);

  return (
    <canvas
      ref={canvasRef}
      className="cut-desk-tl-wave-canvas"
      style={{ width: '100%', height: '100%', display: 'block' }}
      aria-hidden="true"
    />
  );
};
