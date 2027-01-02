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
  onCommitEdit?: () => void;
  onChange: (next: ToneCurveData) => void;
}

const CHANNEL_TABS: { id: ToneCurveChannel; label: string; stroke: string }[] = [
  { id: 'rgb', label: 'RGB', stroke: '#e2e8f0' },
  { id: 'r', label: 'R', stroke: '#f87171' },
  { id: 'g', label: 'G', stroke: '#4ade80' },
  { id: 'b', label: 'B', stroke: '#60a5fa' },
];

export function ToneCurveEditor({
  curve,
  onBeginEdit,
  onCommitEdit,
  onChange,
}: ToneCurveEditorProps) {
  const [channel, setChannel] = useState<ToneCurveChannel>('rgb');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ index: number; pointerId: number } | null>(null);
  const windowCleanupRef = useRef<(() => void) | null>(null);

  const effectiveCurve = useMemo(() => curve ?? createDefaultToneCurve(), [curve]);
  const points = effectiveCurve[channel];
  const activeMeta = CHANNEL_TABS.find((c) => c.id === channel) ?? CHANNEL_TABS[0];

  const effectiveCurveRef = useRef(effectiveCurve);
  effectiveCurveRef.current = effectiveCurve;
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const channelRef = useRef(channel);
  channelRef.current = channel;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCommitEditRef = useRef(onCommitEdit);
  onCommitEditRef.current = onCommitEdit;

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

  const updateChannelPoints = useCallback((nextPts: ToneCurvePoint[]) => {
    pointsRef.current = nextPts;
    const nextCurve: ToneCurveData = {
      ...effectiveCurveRef.current,
      [channelRef.current]: nextPts,
    };
    effectiveCurveRef.current = nextCurve;
    onChangeRef.current(nextCurve);
  }, []);

  const clearWindowListeners = useCallback(() => {
    if (windowCleanupRef.current) {
      windowCleanupRef.current();
      windowCleanupRef.current = null;
    }
  }, []);

  const endDrag = useCallback(
    (pointerId?: number) => {
      const active = dragRef.current;
      if (!active) return;
      if (pointerId !== undefined && active.pointerId !== pointerId) return;

      dragRef.current = null;
      setDragIndex(null);
      clearWindowListeners();

      const svg = svgRef.current;
      if (svg) {
        try {
          if (typeof svg.hasPointerCapture === 'function' && svg.hasPointerCapture(active.pointerId)) {
            svg.releasePointerCapture(active.pointerId);
          }
        } catch {
          // Ignore already-released pointer capture errors
        }
      }

      onCommitEditRef.current?.();
    },
    [clearWindowListeners],
  );

  const startDrag = useCallback(
    (index: number, pointerId: number) => {
      clearWindowListeners();
      dragRef.current = { index, pointerId };
      setDragIndex(index);

      const svg = svgRef.current;
      if (svg) {
        try {
          svg.setPointerCapture(pointerId);
        } catch {
          // Ignore if capture is unsupported in synthetic events
        }
      }

      const handleWinUp = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) endDrag(pointerId);
      };
      const handleWinCancel = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) endDrag(pointerId);
      };
      const handleWinBlur = () => {
        endDrag();
      };

      window.addEventListener('pointerup', handleWinUp, true);
      window.addEventListener('pointercancel', handleWinCancel, true);
      window.addEventListener('blur', handleWinBlur);

      windowCleanupRef.current = () => {
        window.removeEventListener('pointerup', handleWinUp, true);
        window.removeEventListener('pointercancel', handleWinCancel, true);
        window.removeEventListener('blur', handleWinBlur);
      };
    },
    [clearWindowListeners, endDrag],
  );

  const handleDragMove = useCallback(
    (clientX: number, clientY: number) => {
      const active = dragRef.current;
      if (!active) return;
      const curPts = pointsRef.current;
      if (active.index < 0 || active.index >= curPts.length) return;
      const [nx, ny] = toNormalized(clientX, clientY);
      const next = [...curPts];
      if (active.index === 0) {
        next[0] = [0, ny];
      } else if (active.index === next.length - 1) {
        next[next.length - 1] = [1, ny];
      } else {
        const minX = next[active.index - 1][0] + 0.03;
        const maxX = next[active.index + 1][0] - 0.03;
        next[active.index] = [Math.max(minX, Math.min(maxX, nx)), ny];
      }
      updateChannelPoints(next);
    },
    [toNormalized, updateChannelPoints],
  );

  // Unmount cleanup
  useEffect(() => {
    return () => {
      dragRef.current = null;
      clearWindowListeners();
    };
  }, [clearWindowListeners]);

  return (
    <div className="photo-curve-box">
      <div className="photo-curve-tabs">
        {CHANNEL_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`photo-curve-tab ${channel === tab.id ? 'active' : ''}`}
            style={channel === tab.id ? { borderColor: tab.stroke, color: tab.stroke } : undefined}
            onClick={() => {
              endDrag();
              setChannel(tab.id);
            }}
          >
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          className="photo-icon-mini"
          title="Reset curve channel"
          onClick={() => {
            endDrag();
            onBeginEdit();
            const def = createDefaultToneCurve();
            updateChannelPoints(def[channel]);
            onCommitEdit?.();
          }}
        >
          <RotateCcw size={11} />
        </button>
      </div>

      <svg
        ref={svgRef}
        className="photo-curve-svg"
        viewBox="0 0 180 140"
        style={{
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if ((e.target as Element).tagName === 'circle') return;
          e.preventDefault();
          const [nx, ny] = toNormalized(e.clientX, e.clientY);
          onBeginEdit();
          const next = [...pointsRef.current, [nx, ny] as ToneCurvePoint].sort(
            (a, b) => a[0] - b[0],
          );
          const idx = next.findIndex((p) => p[0] === nx && p[1] === ny);
          updateChannelPoints(next);
          if (idx >= 0) {
            startDrag(idx, e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          const active = dragRef.current;
          if (!active || active.pointerId !== e.pointerId) return;
          if (e.pointerType === 'mouse' && e.buttons === 0) {
            endDrag(e.pointerId);
            return;
          }
          e.preventDefault();
          handleDragMove(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          endDrag(e.pointerId);
        }}
        onPointerCancel={(e) => {
          endDrag(e.pointerId);
        }}
        onLostPointerCapture={(e) => {
          endDrag(e.pointerId);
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
            r={dragIndex === idx ? 6 : 5}
            fill="#0f172a"
            stroke={activeMeta.stroke}
            strokeWidth={2}
            style={{ cursor: dragIndex === idx ? 'grabbing' : 'grab' }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.preventDefault();
              onBeginEdit();
              startDrag(idx, e.pointerId);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              endDrag();
              if (idx === 0 || idx === points.length - 1 || points.length <= 2) return;
              onBeginEdit();
              updateChannelPoints(points.filter((_, i) => i !== idx));
              onCommitEdit?.();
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
  height = 68,
}: {
  histogram: HistogramData | null;
  theme: CanvasTheme;
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (canvasRef.current) {
      drawHistogramToCanvas(canvasRef.current, histogram, theme);
    }
  }, [histogram, theme]);

  const shadowsClipped = Boolean(histogram?.shadowsClipped);
  const highlightsClipped = Boolean(histogram?.highlightsClipped);

  return (
    <div className="photo-histogram-wrap" data-testid="photo-live-histogram">
      <canvas
        ref={canvasRef}
        width={240}
        height={height}
        className="photo-histogram-canvas"
        style={{ height }}
        aria-label="Live RGB luminance histogram"
      />
      <span
        className={`photo-hist-clip-indicator shadow ${shadowsClipped ? 'clipped' : ''}`}
        style={
          shadowsClipped
            ? { color: histogram?.shadowClipColor ?? '#60a5fa' }
            : undefined
        }
        title={shadowsClipped ? 'Shadows clipping (0)' : 'No shadow clipping'}
        aria-label={shadowsClipped ? 'Shadows clipped' : 'Shadows not clipped'}
        data-testid="histogram-shadow-clip"
      >
        ▲
      </span>
      <span
        className={`photo-hist-clip-indicator highlight ${highlightsClipped ? 'clipped' : ''}`}
        style={
          highlightsClipped
            ? { color: histogram?.highlightClipColor ?? '#f87171' }
            : undefined
        }
        title={highlightsClipped ? 'Highlights clipping (255)' : 'No highlight clipping'}
        aria-label={highlightsClipped ? 'Highlights clipped' : 'Highlights not clipped'}
        data-testid="histogram-highlight-clip"
      >
        ▲
      </span>
    </div>
  );
}
