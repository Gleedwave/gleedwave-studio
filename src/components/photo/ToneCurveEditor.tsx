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
  { id: 'rgb', label: 'RGB', stroke: '#e5e7eb' },
  { id: 'r', label: 'R', stroke: '#ef4444' },
  { id: 'g', label: 'G', stroke: '#22c55e' },
  { id: 'b', label: 'B', stroke: '#3b82f6' },
];

const SVG_W = 200;
const SVG_H = 160;
const PAD = 10;
const PLOT_W = SVG_W - PAD * 2;
const PLOT_H = SVG_H - PAD * 2;

const toSvgX = (nx: number) => PAD + nx * PLOT_W;
const toSvgY = (ny: number) => PAD + (1 - ny) * PLOT_H;

export function ToneCurveEditor({
  curve,
  onBeginEdit,
  onCommitEdit,
  onChange,
}: ToneCurveEditorProps) {
  const [channel, setChannel] = useState<ToneCurveChannel>('rgb');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const isDraggingRef = useRef(false);
  const dragIndexRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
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
      const x = toSvgX(i / 255);
      const y = toSvgY(lut[i] / 255);
      coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    coords.push(`${toSvgX(1).toFixed(1)},${toSvgY(lut[255] / 255).toFixed(1)}`);
    return coords.join(' ');
  }, [points]);

  const toNormalized = useCallback((clientX: number, clientY: number): ToneCurvePoint => {
    const svg = svgRef.current;
    if (!svg) return [0.5, 0.5];
    const rect = svg.getBoundingClientRect();
    const padX = (PAD / SVG_W) * rect.width;
    const padY = (PAD / SVG_H) * rect.height;
    const innerW = Math.max(1, rect.width - padX * 2);
    const innerH = Math.max(1, rect.height - padY * 2);
    const x = Math.max(0, Math.min(1, (clientX - rect.left - padX) / innerW));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top - padY) / innerH));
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

  const endDrag = useCallback(() => {
    const wasDragging = isDraggingRef.current;
    isDraggingRef.current = false;
    dragIndexRef.current = null;
    activePointerIdRef.current = null;
    setDragIndex(null);
    clearWindowListeners();

    if (wasDragging) {
      onCommitEditRef.current?.();
    }
  }, [clearWindowListeners]);

  const handleDragMove = useCallback(
    (clientX: number, clientY: number) => {
      const idx = dragIndexRef.current;
      if (!isDraggingRef.current || idx === null) return;
      const curPts = pointsRef.current;
      if (idx < 0 || idx >= curPts.length) return;
      const [nx, ny] = toNormalized(clientX, clientY);
      const next = [...curPts];
      if (idx === 0) {
        next[0] = [0, ny];
      } else if (idx === next.length - 1) {
        next[next.length - 1] = [1, ny];
      } else {
        const minX = next[idx - 1][0] + 0.03;
        const maxX = next[idx + 1][0] - 0.03;
        next[idx] = [Math.max(minX, Math.min(maxX, nx)), ny];
      }
      updateChannelPoints(next);
    },
    [toNormalized, updateChannelPoints],
  );

  const startDrag = useCallback(
    (index: number, pointerId: number) => {
      clearWindowListeners();
      isDraggingRef.current = true;
      dragIndexRef.current = index;
      activePointerIdRef.current = pointerId;
      setDragIndex(index);

      const handleWinMove = (ev: PointerEvent) => {
        if (!isDraggingRef.current || (ev.pointerType !== 'touch' && ev.buttons === 0)) {
          endDrag();
          return;
        }
        if (activePointerIdRef.current !== null && ev.pointerId !== activePointerIdRef.current) {
          return;
        }
        ev.preventDefault();
        handleDragMove(ev.clientX, ev.clientY);
      };

      const handleWinUp = () => {
        endDrag();
      };

      const handleWinCancel = () => {
        endDrag();
      };

      const handleWinMouseUp = () => {
        endDrag();
      };

      const handleWinBlur = () => {
        endDrag();
      };

      window.addEventListener('pointermove', handleWinMove, true);
      window.addEventListener('pointerup', handleWinUp, true);
      window.addEventListener('pointercancel', handleWinCancel, true);
      window.addEventListener('mouseup', handleWinMouseUp, true);
      window.addEventListener('blur', handleWinBlur);

      windowCleanupRef.current = () => {
        window.removeEventListener('pointermove', handleWinMove, true);
        window.removeEventListener('pointerup', handleWinUp, true);
        window.removeEventListener('pointercancel', handleWinCancel, true);
        window.removeEventListener('mouseup', handleWinMouseUp, true);
        window.removeEventListener('blur', handleWinBlur);
      };
    },
    [clearWindowListeners, endDrag, handleDragMove],
  );

  // Unmount cleanup
  useEffect(() => {
    return () => {
      isDraggingRef.current = false;
      dragIndexRef.current = null;
      activePointerIdRef.current = null;
      clearWindowListeners();
    };
  }, [clearWindowListeners]);

  return (
    <div className="photo-curve-box">
      <div className="photo-curve-tabs">
        {CHANNEL_TABS.map((tab) => {
          const isActive = channel === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`photo-curve-tab ${isActive ? 'active' : ''}`}
              style={
                isActive
                  ? {
                      borderColor: tab.id === 'rgb' ? 'rgba(255,255,255,0.35)' : tab.stroke,
                      color: tab.id === 'rgb' ? '#ffffff' : tab.stroke,
                    }
                  : undefined
              }
              onClick={() => {
                endDrag();
                setChannel(tab.id);
              }}
            >
              {tab.label}
            </button>
          );
        })}
        <button
          type="button"
          className="photo-icon-mini photo-curve-reset-btn"
          title="Reset curve channel"
          aria-label="Reset curve channel"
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
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        preserveAspectRatio="none"
        style={{
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) {
            endDrag();
            return;
          }
          if ((e.target as Element).tagName === 'circle') return;
          e.preventDefault();
          endDrag();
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
      >
        {/* Non-interactive Grid & Plot Frame */}
        <g pointerEvents="none">
          <rect
            x={PAD}
            y={PAD}
            width={PLOT_W}
            height={PLOT_H}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
          />
          {[0.25, 0.5, 0.75].map((f) => (
            <g key={f}>
              <line
                x1={toSvgX(f)}
                y1={PAD}
                x2={toSvgX(f)}
                y2={PAD + PLOT_H}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth={1}
              />
              <line
                x1={PAD}
                y1={toSvgY(f)}
                x2={PAD + PLOT_W}
                y2={toSvgY(f)}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth={1}
              />
            </g>
          ))}
          <line
            x1={toSvgX(0)}
            y1={toSvgY(0)}
            x2={toSvgX(1)}
            y2={toSvgY(1)}
            stroke="rgba(255,255,255,0.16)"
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
        </g>

        {/* Draggable control points */}
        {points.map(([px, py], idx) => (
          <circle
            key={`${channel}-${idx}`}
            className={`photo-curve-handle ${dragIndex === idx ? 'dragging' : ''}`}
            cx={toSvgX(px)}
            cy={toSvgY(py)}
            r={dragIndex === idx ? 5.75 : 4.75}
            fill="#18181b"
            stroke={
              dragIndex === idx
                ? '#ffffff'
                : channel === 'rgb'
                  ? '#ffffff'
                  : activeMeta.stroke
            }
            strokeWidth={dragIndex === idx ? 2.25 : 1.75}
            style={{ cursor: dragIndex === idx ? 'grabbing' : 'grab' }}
            onPointerDown={(e) => {
              if (e.button !== 0) {
                endDrag();
                return;
              }
              e.stopPropagation();
              e.preventDefault();
              endDrag();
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
        width={268}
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
