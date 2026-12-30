import { useEffect, useRef, useState } from 'react';
import type { VideoScopesResult } from '../color/scopes.ts';

export type ScopeViewMode = 'parade' | 'waveform' | 'vectorscope' | 'histogram';

interface ScopesCanvasProps {
  scopes: VideoScopesResult | null;
}

const LOGICAL_W = 288;
const LOGICAL_H = 152;
const PAD_LEFT = 24;
const PAD_TOP = 8;
const PAD_RIGHT = 6;
const PAD_BOTTOM = 12;

export function ScopesCanvas({ scopes }: ScopesCanvasProps) {
  const [mode, setMode] = useState<ScopeViewMode>('parade');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const physW = Math.round(LOGICAL_W * dpr);
    const physH = Math.round(LOGICAL_H * dpr);
    if (canvas.width !== physW || canvas.height !== physH) {
      canvas.width = physW;
      canvas.height = physH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Flat dark charcoal backdrop
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const plotX = mode === 'vectorscope' ? 8 : PAD_LEFT;
    const plotY = PAD_TOP;
    const plotW = LOGICAL_W - plotX - PAD_RIGHT;
    const plotH = LOGICAL_H - PAD_TOP - PAD_BOTTOM;

    // IRE graticule lines + tabular labels for Parade / Waveform / Histogram
    if (mode !== 'vectorscope') {
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const ireLevels = [100, 75, 50, 25, 0];
      for (const ire of ireLevels) {
        const y = Math.round(plotY + (1 - ire / 100) * plotH) + 0.5;
        ctx.strokeStyle = ire === 0 || ire === 100 ? '#27272a' : 'rgba(63, 63, 70, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(plotX, y);
        ctx.lineTo(plotX + plotW, y);
        ctx.stroke();

        ctx.fillStyle = '#71717a';
        ctx.fillText(String(ire), plotX - 4, y);
      }
    }

    if (!scopes || scopes.sampledPixels === 0) {
      ctx.restore();
      return;
    }

    if (mode === 'waveform') {
      const { width: cols, bins, data, maxCount } = scopes.waveform;
      if (maxCount > 0) {
        const cellW = plotW / cols;
        const cellH = plotH / bins;
        const logDenom = Math.log1p(maxCount);
        ctx.globalCompositeOperation = 'lighter';
        for (let bin = 0; bin < bins; bin++) {
          const y = plotY + plotH - (bin + 1) * cellH;
          for (let col = 0; col < cols; col++) {
            const count = data[bin * cols + col];
            if (count === 0) continue;
            const intensity = Math.min(1, Math.log1p(count) / logDenom);
            ctx.fillStyle = `rgba(96, 165, 250, ${(0.18 + intensity * 0.78).toFixed(3)})`;
            ctx.fillRect(plotX + col * cellW, y, Math.max(1, cellW), Math.max(1, cellH));
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (mode === 'parade') {
      const { width: cols, bins, r, g, b, maxCount } = scopes.parade;
      if (maxCount > 0) {
        const thirdW = plotW / 3;
        // Channel dividers
        ctx.strokeStyle = '#27272a';
        ctx.lineWidth = 1;
        for (let k = 1; k < 3; k++) {
          const x = Math.round(plotX + thirdW * k) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x, plotY);
          ctx.lineTo(x, plotY + plotH);
          ctx.stroke();
        }

        const cellW = (thirdW - 4) / cols;
        const cellH = plotH / bins;
        const logDenom = Math.log1p(maxCount);
        const channels: Array<{ buf: Uint32Array; rgb: string; offsetX: number }> = [
          { buf: r, rgb: '248, 113, 113', offsetX: plotX + 2 },
          { buf: g, rgb: '74, 222, 128', offsetX: plotX + thirdW + 2 },
          { buf: b, rgb: '96, 165, 250', offsetX: plotX + thirdW * 2 + 2 },
        ];

        ctx.globalCompositeOperation = 'lighter';
        for (const ch of channels) {
          for (let bin = 0; bin < bins; bin++) {
            const y = plotY + plotH - (bin + 1) * cellH;
            for (let col = 0; col < cols; col++) {
              const count = ch.buf[bin * cols + col];
              if (count === 0) continue;
              const intensity = Math.min(1, Math.log1p(count) / logDenom);
              ctx.fillStyle = `rgba(${ch.rgb}, ${(0.22 + intensity * 0.78).toFixed(3)})`;
              ctx.fillRect(ch.offsetX + col * cellW, y, Math.max(1, cellW), Math.max(1, cellH));
            }
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (mode === 'histogram') {
      const { width: cols, bins, r, g, b } = scopes.parade;
      const histR = new Uint32Array(bins);
      const histG = new Uint32Array(bins);
      const histB = new Uint32Array(bins);
      let maxBinCount = 1;

      for (let bin = 0; bin < bins; bin++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        const row = bin * cols;
        for (let col = 0; col < cols; col++) {
          sr += r[row + col];
          sg += g[row + col];
          sb += b[row + col];
        }
        histR[bin] = sr;
        histG[bin] = sg;
        histB[bin] = sb;
        if (sr > maxBinCount) maxBinCount = sr;
        if (sg > maxBinCount) maxBinCount = sg;
        if (sb > maxBinCount) maxBinCount = sb;
      }

      const drawChannelCurve = (hist: Uint32Array, fill: string, stroke: string) => {
        ctx.beginPath();
        ctx.moveTo(plotX, plotY + plotH);
        for (let bin = 0; bin < bins; bin++) {
          const x = plotX + (bin / (bins - 1)) * plotW;
          const norm = Math.log1p(hist[bin]) / Math.log1p(maxBinCount);
          const y = plotY + plotH - norm * plotH;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(plotX + plotW, plotY + plotH);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      };

      ctx.globalCompositeOperation = 'lighter';
      drawChannelCurve(histR, 'rgba(239, 68, 68, 0.34)', 'rgba(248, 113, 113, 0.92)');
      drawChannelCurve(histG, 'rgba(34, 197, 94, 0.34)', 'rgba(74, 222, 128, 0.92)');
      drawChannelCurve(histB, 'rgba(59, 130, 246, 0.34)', 'rgba(96, 165, 250, 0.92)');
      ctx.globalCompositeOperation = 'source-over';
    } else {
      // Vectorscope with outer/inner rings, crosshairs, and skin-tone I-line graticule
      const cx = LOGICAL_W / 2;
      const cy = LOGICAL_H / 2;
      const radius = Math.min(LOGICAL_W, LOGICAL_H) * 0.43;

      ctx.strokeStyle = '#27272a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(63, 63, 70, 0.5)';
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
      ctx.stroke();

      // Crosshairs
      ctx.beginPath();
      ctx.moveTo(cx - radius, cy);
      ctx.lineTo(cx + radius, cy);
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx, cy + radius);
      ctx.stroke();

      // Skin-tone indicator line (~123° in Cb/Cr space)
      const skinAngle = (-123 * Math.PI) / 180;
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.42)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(skinAngle) * radius, cy + Math.sin(skinAngle) * radius);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target labels (R, Mg, B, Cy, G, Yl)
      ctx.font = '8.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const targets: Array<[string, number, string]> = [
        ['R', -103, '#f87171'],
        ['Mg', -61, '#e879f9'],
        ['B', -15, '#60a5fa'],
        ['Cy', 77, '#22d3ee'],
        ['G', 119, '#4ade80'],
        ['Yl', 165, '#facc15'],
      ];
      for (const [lbl, deg, col] of targets) {
        const rad = (deg * Math.PI) / 180;
        ctx.fillStyle = col;
        ctx.fillText(lbl, cx + Math.cos(rad) * (radius + 9), cy + Math.sin(rad) * (radius + 9));
      }

      const { size, data, maxCount } = scopes.vectorscope;
      if (maxCount > 0) {
        const logDenom = Math.log1p(maxCount);
        const scale = (radius * 2) / size;
        const startX = cx - radius;
        const startY = cy - radius;
        ctx.globalCompositeOperation = 'lighter';
        for (let vy = 0; vy < size; vy++) {
          for (let vx = 0; vx < size; vx++) {
            const count = data[vy * size + vx];
            if (count === 0) continue;
            const intensity = Math.min(1, Math.log1p(count) / logDenom);
            ctx.fillStyle = `rgba(56, 189, 248, ${(0.24 + intensity * 0.76).toFixed(3)})`;
            ctx.fillRect(
              startX + vx * scale,
              startY + vy * scale,
              Math.max(1.2, scale),
              Math.max(1.2, scale)
            );
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    ctx.restore();
  }, [scopes, mode]);

  return (
    <div data-testid="live-scopes-panel" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
          Live Scopes
        </span>
        <div style={{ display: 'flex', gap: 3 }}>
          {(
            [
              ['parade', 'Parade'],
              ['waveform', 'Wave'],
              ['vectorscope', 'Vector'],
              ['histogram', 'Hist'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-scope-mode={id}
              onClick={() => setMode(id)}
              style={{
                padding: '2px 6px',
                fontSize: 10,
                fontWeight: 600,
                borderRadius: 4,
                border: '1px solid',
                borderColor: mode === id ? '#2563eb' : '#27272a',
                background: mode === id ? 'rgba(37, 99, 235, 0.22)' : '#171717',
                color: mode === id ? '#fafafa' : '#a1a1aa',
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
        data-testid="live-scopes-canvas"
        style={{
          width: '100%',
          height: LOGICAL_H,
          borderRadius: 6,
          border: '1px solid #27272a',
          display: 'block',
          background: '#09090b',
        }}
      />

      <div
        className="cutv2-mono"
        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#71717a' }}
      >
        <span>Sampled: {scopes ? scopes.sampledPixels.toLocaleString() : 0} px</span>
        <span>Rec.709 · {mode.toUpperCase()}</span>
      </div>
    </div>
  );
}
