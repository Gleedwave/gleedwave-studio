import { useEffect, useRef, useState } from 'react';
import type { VideoScopesResult } from '../color/scopes.ts';

export type ScopeViewMode = 'waveform' | 'parade' | 'vectorscope';

interface ScopesCanvasProps {
  scopes: VideoScopesResult | null;
}

export function ScopesCanvas({ scopes }: ScopesCanvasProps) {
  const [mode, setMode] = useState<ScopeViewMode>('waveform');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);

    // Subtle graticule lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = Math.round((h * i) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (!scopes || scopes.sampledPixels === 0) return;

    if (mode === 'waveform') {
      const { width: cols, bins, data, maxCount } = scopes.waveform;
      if (maxCount === 0) return;
      const cellW = w / cols;
      const cellH = h / bins;
      const logDenom = Math.log1p(maxCount);

      for (let bin = 0; bin < bins; bin++) {
        const y = h - (bin + 1) * cellH;
        for (let col = 0; col < cols; col++) {
          const count = data[bin * cols + col];
          if (count === 0) continue;
          const intensity = Math.min(1, Math.log1p(count) / logDenom);
          ctx.fillStyle = `rgba(96, 165, 250, ${(0.18 + intensity * 0.82).toFixed(3)})`;
          ctx.fillRect(col * cellW, y, Math.ceil(cellW), Math.ceil(cellH));
        }
      }
    } else if (mode === 'parade') {
      const { width: cols, bins, r, g, b, maxCount } = scopes.parade;
      if (maxCount === 0) return;
      const thirdW = w / 3;
      const cellW = thirdW / cols;
      const cellH = h / bins;
      const logDenom = Math.log1p(maxCount);
      const channels: Array<{ buf: Uint32Array; rgb: string; offsetX: number }> = [
        { buf: r, rgb: '248, 113, 113', offsetX: 0 },
        { buf: g, rgb: '74, 222, 128', offsetX: thirdW },
        { buf: b, rgb: '96, 165, 250', offsetX: thirdW * 2 },
      ];

      for (const ch of channels) {
        for (let bin = 0; bin < bins; bin++) {
          const y = h - (bin + 1) * cellH;
          for (let col = 0; col < cols; col++) {
            const count = ch.buf[bin * cols + col];
            if (count === 0) continue;
            const intensity = Math.min(1, Math.log1p(count) / logDenom);
            ctx.fillStyle = `rgba(${ch.rgb}, ${(0.2 + intensity * 0.8).toFixed(3)})`;
            ctx.fillRect(ch.offsetX + col * cellW, y, Math.ceil(cellW), Math.ceil(cellH));
          }
        }
      }
    } else {
      // Vectorscope graticule circle + crosshairs
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.44;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - radius, cy);
      ctx.lineTo(cx + radius, cy);
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx, cy + radius);
      ctx.stroke();

      const { size, data, maxCount } = scopes.vectorscope;
      if (maxCount === 0) return;
      const logDenom = Math.log1p(maxCount);
      const scale = (radius * 2) / size;
      const startX = cx - radius;
      const startY = cy - radius;

      for (let vy = 0; vy < size; vy++) {
        for (let vx = 0; vx < size; vx++) {
          const count = data[vy * size + vx];
          if (count === 0) continue;
          const intensity = Math.min(1, Math.log1p(count) / logDenom);
          ctx.fillStyle = `rgba(56, 189, 248, ${(0.2 + intensity * 0.8).toFixed(3)})`;
          ctx.fillRect(startX + vx * scale, startY + vy * scale, Math.ceil(scale), Math.ceil(scale));
        }
      }
    }
  }, [scopes, mode]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
          Live Scopes
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          {(
            [
              ['waveform', 'Luma'],
              ['parade', 'Parade'],
              ['vectorscope', 'Vector'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              style={{
                padding: '3px 8px',
                fontSize: 11,
                fontWeight: 600,
                borderRadius: 5,
                border: '1px solid',
                borderColor: mode === id ? '#2563eb' : '#1f2430',
                background: mode === id ? 'rgba(37, 99, 235, 0.2)' : '#09090b',
                color: mode === id ? '#f8fafc' : '#94a3b8',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={280}
        height={132}
        style={{
          width: '100%',
          height: 132,
          borderRadius: 8,
          border: '1px solid #1f2430',
          display: 'block',
          background: '#09090b',
        }}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748b' }}>
        <span>Sampled: {scopes ? scopes.sampledPixels.toLocaleString() : 0} px</span>
        <span>Stride: {scopes ? `${scopes.stride}x` : '—'}</span>
      </div>
    </div>
  );
}
