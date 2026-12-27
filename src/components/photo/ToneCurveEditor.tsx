import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  createDefaultToneCurve,
  type CanvasTheme,
  type HistogramData,
  type ToneCurveChannel,
  type ToneCurveData,
  type ToneCurvePoint,
} from './types';
import { drawHistogramToCanvas, evaluateToneCurveLut } from './colorEngine';

interface ToneCurveEditorProps {
  curve: ToneCurveData | undefined;
  onBeginEdit: () => void;
  onChange: (next: ToneCurveData) => void;
}

const CHANNEL_TABS: { id: ToneCurveChannel; label: string; stroke: string }[] = [
  { id: 'rgb', label: 'RGB', stroke: '#e2e8f0' },
  { id: 'r', label: 'R', stroke: '#f87171' },
  { id: 'g', label: 'G', stroke: '#4ade80' },
  { id: 'b', label: 'B', stroke: '#60a5fa' },
];

export function ToneCurveEditor({ curve, onBeginEdit, onChange }: ToneCurveEditorProps) {
  const [channel, setChannel] = useState<ToneCurveChannel>('rgb');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const effectiveCurve = useMemo(() => curve ?? createDefaultToneCurve(), [curve]);
  const points = effectiveCurve[channel];
  const activeMeta = CHANNEL_TABS.find((c) => c.id === channel) ?? CHANNEL_TABS[0];

  const polylinePoints = useMemo(() => {
    const lut = evaluateToneCurveLut(points);
    const coords: string[] = [];
    for (let i = 0; i < 256; i += 4) {
      const x = (i / 255) * 180;
      const y = (1 - lut[i] / 255) * 140;
      coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    coords.push(`180.0,${((1 - lut[255] / 255) * 140).toFixed(1)}`);
    return coords.join(' ');
  }, [points]);

  const toNormalized = useCallback((clientX: number, clientY: number): ToneCurvePoint => {
    const svg = svgRef.current;
    if (!svg) return [0.5, 0.5];
    const rect = svg.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    return [Number(x.toFixed(3)), Number(y.toFixed(3))];
  }, []);

  const updateChannelPoints = useCallback(
    (nextPts: ToneCurvePoint[]) => {
      onChange({
        ...effectiveCurve,
        [channel]: nextPts,
      });
    },
    [effectiveCurve, channel, onChange],
  );

  useEffect(() => {
    if (dragIndex === null) return;
    const onMove = (e: PointerEvent) => {
      const [nx, ny] = toNormalized(e.clientX, e.clientY);
      const next = [...points];
      if (dragIndex === 0) {
        next[0] = [0, ny];
      } else if (dragIndex === next.length - 1) {
        next[next.length - 1] = [1, ny];
      } else {
        const minX = next[dragIndex - 1][0] + 0.03;
        const maxX = next[dragIndex + 1][0] - 0.03;
        next[dragIndex] = [Math.max(minX, Math.min(maxX, nx)), ny];
      }
      updateChannelPoints(next);
    };
    const onUp = () => setDragIndex(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragIndex, points, toNormalized, updateChannelPoints]);

  return (
    <div className="photo-curve-box">
      <div className="photo-curve-tabs">
        {CHANNEL_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`photo-curve-tab ${channel === tab.id ? 'active' : ''}`}
            style={channel === tab.id ? { borderColor: tab.stroke, color: tab.stroke } : undefined}
            onClick={() => setChannel(tab.id)}
          >
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          className="photo-icon-mini"
          title="Reset curve channel"
          onClick={() => {
            onBeginEdit();
            const def = createDefaultToneCurve();
            updateChannelPoints(def[channel]);
          }}
        >
          <RotateCcw size={11} />
        </button>
      </div>

      <svg
        ref={svgRef}
        className="photo-curve-svg"
        viewBox="0 0 180 140"
        onPointerDown={(e) => {
          if ((e.target as Element).tagName === 'circle') return;
          const [nx, ny] = toNormalized(e.clientX, e.clientY);
          onBeginEdit();
          const next = [...points, [nx, ny] as ToneCurvePoint].sort((a, b) => a[0] - b[0]);
          const idx = next.findIndex((p) => p[0] === nx && p[1] === ny);
          updateChannelPoints(next);
          if (idx >= 0) setDragIndex(idx);
        }}
      >
        {/* Grid */}
        {[0.25, 0.5, 0.75].map((f) => (
          <g key={f}>
            <line
              x1={f * 180}
              y1={0}
              x2={f * 180}
              y2={140}
              stroke="rgba(148,163,184,0.18)"
              strokeWidth={1}
            />
            <line
              x1={0}
              y1={f * 140}
              x2={180}
              y2={f * 140}
              stroke="rgba(148,163,184,0.18)"
              strokeWidth={1}
            />
          </g>
        ))}
        <line
          x1={0}
          y1={140}
          x2={180}
          y2={0}
          stroke="rgba(148,163,184,0.28)"
          strokeDasharray="3 3"
          strokeWidth={1}
        />

        {/* Smooth evaluated curve */}
        <polyline
          fill="none"
          stroke={activeMeta.stroke}
          strokeWidth={2}
          points={polylinePoints}
        />

        {/* Draggable control points */}
        {points.map(([px, py], idx) => (
          <circle
            key={`${channel}-${idx}`}
            cx={px * 180}
            cy={(1 - py) * 140}
            r={5}
            fill="#0f172a"
            stroke={activeMeta.stroke}
            strokeWidth={2}
            style={{ cursor: 'grab' }}
            onPointerDown={(e) => {
              e.stopPropagation();
              onBeginEdit();
              setDragIndex(idx);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (idx === 0 || idx === points.length - 1 || points.length <= 2) return;
              onBeginEdit();
              updateChannelPoints(points.filter((_, i) => i !== idx));
            }}
          />
        ))}
      </svg>
    </div>
  );
}

export function LiveHistogram({
  histogram,
  theme,
}: {
  histogram: HistogramData | null;
  theme: CanvasTheme;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (canvasRef.current) {
      drawHistogramToCanvas(canvasRef.current, histogram, theme);
    }
  }, [histogram, theme]);

  return (
    <canvas
      ref={canvasRef}
      width={220}
      height={68}
      className="photo-histogram-canvas"
      aria-label="Live RGB luminance histogram"
    />
  );
}
