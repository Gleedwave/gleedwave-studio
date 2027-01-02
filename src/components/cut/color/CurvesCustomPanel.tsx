import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link2, RotateCcw, Unlink2 } from 'lucide-react';
import {
  DEFAULT_CUSTOM_CURVES,
  type CurvePoint,
  type CustomCurvesState,
  type VideoClip,
} from '../../../cut/types';
import { buildMonotoneCubicLut } from '../../../lib/cut/colorPipeline';

export interface CurvesCustomPanelProps {
  clip: VideoClip | null;
  curves: CustomCurvesState;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  playhead: number;
  scopeRedrawTick?: number;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: CustomCurvesState) => void;
}

type CurveChannel = 'y' | 'r' | 'g' | 'b';

const CHANNEL_COLORS: Record<CurveChannel, string> = {
  y: '#e4e4e7',
  r: '#ef4444',
  g: '#22c55e',
  b: '#3b82f6',
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const histSampleCanvas =
  typeof document !== 'undefined' ? document.createElement('canvas') : null;

export const CurvesCustomPanel: React.FC<CurvesCustomPanelProps> = ({
  clip,
  curves,
  videoRef,
  imageRef,
  playhead,
  scopeRedrawTick = 0,
  disabled,
  onStartEdit,
  onChange,
}) => {
  const safe: CustomCurvesState = useMemo(
    () => ({
      ...DEFAULT_CUSTOM_CURVES,
      ...curves,
      activeChannels: {
        ...DEFAULT_CUSTOM_CURVES.activeChannels,
        ...(curves?.activeChannels ?? {}),
      },
      softClipChannels: {
        ...DEFAULT_CUSTOM_CURVES.softClipChannels,
        ...(curves?.softClipChannels ?? {}),
      },
      softClip: {
        ...DEFAULT_CUSTOM_CURVES.softClip,
        ...(curves?.softClip ?? {}),
      },
    }),
    [curves],
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const histRef = useRef<{ r: Float32Array; g: Float32Array; b: Float32Array } | null>(null);
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  // Determine primary editable channel (when linked, edit Y; when unlinked, pick first enabled)
  const editChannel: CurveChannel = safe.linked
    ? 'y'
    : safe.activeChannels.r && !safe.activeChannels.y
      ? 'r'
      : safe.activeChannels.g && !safe.activeChannels.y
        ? 'g'
        : safe.activeChannels.b && !safe.activeChannels.y
          ? 'b'
          : 'y';

  const activePoints = useMemo(() => {
    const raw = safe[editChannel];
    return raw && raw.length >= 2
      ? [...raw].sort((a, b) => a.x - b.x)
      : [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ];
  }, [safe, editChannel]);

  // Sample faint RGB histogram from active video/image frame
  useEffect(() => {
    if (!histSampleCanvas) return;
    const w = 128;
    const h = 72;
    histSampleCanvas.width = w;
    histSampleCanvas.height = h;
    const sCtx = histSampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;

    const src = clip?.kind === 'image' ? imageRef.current : videoRef.current;
    let drew = false;
    if (src instanceof HTMLVideoElement && src.readyState >= 2 && src.videoWidth > 0) {
      try {
        sCtx.drawImage(src, 0, 0, w, h);
        drew = true;
      } catch {
        drew = false;
      }
    } else if (src instanceof HTMLImageElement && src.complete && src.naturalWidth > 0) {
      try {
        sCtx.drawImage(src, 0, 0, w, h);
        drew = true;
      } catch {
        drew = false;
      }
    }

    const bins = 96;
    const rH = new Float32Array(bins);
    const gH = new Float32Array(bins);
    const bH = new Float32Array(bins);
    if (drew) {
      const data = sCtx.getImageData(0, 0, w, h).data;
      let mx = 1;
      for (let i = 0; i < data.length; i += 4) {
        const br = Math.min(bins - 1, Math.floor((data[i] / 255) * bins));
        const bg = Math.min(bins - 1, Math.floor((data[i + 1] / 255) * bins));
        const bb = Math.min(bins - 1, Math.floor((data[i + 2] / 255) * bins));
        rH[br] += 1;
        gH[bg] += 1;
        bH[bb] += 1;
        if (rH[br] > mx) mx = rH[br];
        if (gH[bg] > mx) mx = gH[bg];
        if (bH[bb] > mx) mx = bH[bb];
      }
      for (let i = 0; i < bins; i += 1) {
        rH[i] /= mx;
        gH[i] /= mx;
        bH[i] /= mx;
      }
    }
    histRef.current = { r: rH, g: gH, b: bH };
  }, [clip, videoRef, imageRef, playhead, scopeRedrawTick]);

  // Draw high-DPI curve editor canvas
  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(200, Math.round(rect.width || 480));
    const cssH = Math.max(140, Math.round(rect.height || 200));
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pad = Math.round(10 * dpr);
    const plotW = w - pad * 2;
    const plotH = h - pad * 2;

    // Dark grid background
    ctx.fillStyle = '#18181c';
    ctx.fillRect(0, 0, w, h);

    // Fine 16x16 grid + major 4x4 grid (matches Picture 4)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = Math.max(1, 0.75 * dpr);
    for (let i = 0; i <= 16; i += 1) {
      const gx = Math.round(pad + (i / 16) * plotW) + 0.5;
      const gy = Math.round(pad + (i / 16) * plotH) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, pad);
      ctx.lineTo(gx, pad + plotH);
      ctx.moveTo(pad, gy);
      ctx.lineTo(pad + plotW, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    for (let i = 0; i <= 4; i += 1) {
      const gx = Math.round(pad + (i / 4) * plotW) + 0.5;
      const gy = Math.round(pad + (i / 4) * plotH) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, pad);
      ctx.lineTo(gx, pad + plotH);
      ctx.moveTo(pad, gy);
      ctx.lineTo(pad + plotW, gy);
      ctx.stroke();
    }

    // Faint live RGB histogram along the bottom
    const hist = histRef.current;
    if (hist) {
      const bins = hist.r.length;
      const drawHist = (arr: Float32Array, fill: string, stroke: string) => {
        ctx.beginPath();
        ctx.moveTo(pad, pad + plotH);
        for (let i = 0; i < bins; i += 1) {
          const x = pad + (i / (bins - 1)) * plotW;
          const y = pad + plotH - Math.sqrt(arr[i]) * plotH * 0.28;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(pad + plotW, pad + plotH);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(1, 0.9 * dpr);
        ctx.stroke();
      };
      drawHist(hist.r, 'rgba(239, 68, 68, 0.14)', 'rgba(239, 68, 68, 0.48)');
      drawHist(hist.g, 'rgba(34, 197, 94, 0.12)', 'rgba(34, 197, 94, 0.45)');
      drawHist(hist.b, 'rgba(59, 130, 246, 0.14)', 'rgba(59, 130, 246, 0.48)');
    }

    // Faint identity reference diagonal
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.setLineDash([3 * dpr, 3 * dpr]);
    ctx.beginPath();
    ctx.moveTo(pad, pad + plotH);
    ctx.lineTo(pad + plotW, pad);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw inactive channels subtly, then active channel brightly
    const channelsToDraw: CurveChannel[] = safe.linked
      ? ['y']
      : (['r', 'g', 'b', 'y'] as CurveChannel[]).filter((ch) => safe.activeChannels[ch]);

    for (const ch of channelsToDraw) {
      const gain =
        ch === 'y'
          ? safe.yGain
          : ch === 'r'
            ? safe.rGain
            : ch === 'g'
              ? safe.gGain
              : safe.bGain;
      const sc =
        ch !== 'y' && safe.softClipChannels[ch] ? safe.softClip : undefined;
      const lut = buildMonotoneCubicLut(safe[ch], gain, sc);
      ctx.beginPath();
      for (let i = 0; i < 256; i += 1) {
        const x = pad + (i / 255) * plotW;
        const y = pad + (1 - lut[i]) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = CHANNEL_COLORS[ch];
      ctx.lineWidth = (ch === editChannel ? 1.8 : 1.1) * dpr;
      ctx.globalAlpha = ch === editChannel ? 0.95 : 0.48;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Control points for the active editable channel
    for (let i = 0; i < activePoints.length; i += 1) {
      const pt = activePoints[i];
      const cx = pad + pt.x * plotW;
      const cy = pad + (1 - pt.y) * plotH;
      const isSel = selectedPointIdx === i;
      ctx.beginPath();
      ctx.arc(cx, cy, (isSel ? 5 : 4) * dpr, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? '#ffffff' : CHANNEL_COLORS[editChannel];
      ctx.fill();
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.4 * dpr;
      ctx.stroke();
    }
  }, [safe, editChannel, activePoints, selectedPointIdx]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas, playhead, scopeRedrawTick]);

  const updateChannelPoints = useCallback(
    (nextPts: CurvePoint[]) => {
      const sorted = [...nextPts].sort((a, b) => a.x - b.x);
      if (safe.linked) {
        onChange({ ...safe, y: sorted });
      } else {
        onChange({ ...safe, [editChannel]: sorted });
      }
    },
    [safe, editChannel, onChange],
  );

  const clientToNorm = (clientX: number, clientY: number): CurvePoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0.5, y: 0.5 };
    const rect = canvas.getBoundingClientRect();
    const pad = 10;
    const x = clamp01((clientX - rect.left - pad) / Math.max(1, rect.width - pad * 2));
    const y = clamp01(1 - (clientY - rect.top - pad) / Math.max(1, rect.height - pad * 2));
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    const norm = clientToNorm(e.clientX, e.clientY);

    // Check if clicking near an existing control point
    let hitIdx = -1;
    let bestDist = 0.045;
    for (let i = 0; i < activePoints.length; i += 1) {
      const d = Math.hypot(activePoints[i].x - norm.x, activePoints[i].y - norm.y);
      if (d < bestDist) {
        bestDist = d;
        hitIdx = i;
      }
    }

    onStartEdit?.();
    let workingPts = [...activePoints];
    if (hitIdx === -1) {
      workingPts.push(norm);
      workingPts.sort((a, b) => a.x - b.x);
      hitIdx = workingPts.findIndex((p) => p === norm);
      updateChannelPoints(workingPts);
    }
    setSelectedPointIdx(hitIdx);

    const isFirst = hitIdx === 0;
    const isLast = hitIdx === workingPts.length - 1;
    const draggedIdx = hitIdx;

    const onMove = (ev: PointerEvent) => {
      const pos = clientToNorm(ev.clientX, ev.clientY);
      const next = [...workingPts];
      if (isFirst) {
        next[0] = { x: clamp01(Math.min(pos.x, next[1].x - 0.02)), y: pos.y };
      } else if (isLast) {
        const prevX = next[next.length - 2].x;
        next[next.length - 1] = { x: clamp01(Math.max(pos.x, prevX + 0.02)), y: pos.y };
      } else {
        const lo = next[draggedIdx - 1].x + 0.015;
        const hi = next[draggedIdx + 1].x - 0.015;
        next[draggedIdx] = { x: Math.max(lo, Math.min(hi, pos.x)), y: pos.y };
      }
      workingPts = next;
      updateChannelPoints(next);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      dragCleanupRef.current = null;
    };
    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const norm = clientToNorm(e.clientX, e.clientY);
    // Remove interior control point on double-click
    for (let i = 1; i < activePoints.length - 1; i += 1) {
      if (Math.hypot(activePoints[i].x - norm.x, activePoints[i].y - norm.y) < 0.05) {
        onStartEdit?.();
        const next = activePoints.filter((_, idx) => idx !== i);
        updateChannelPoints(next);
        setSelectedPointIdx(null);
        return;
      }
    }
  };

  const toggleChannel = (ch: CurveChannel) => {
    if (disabled) return;
    onStartEdit?.();
    if (safe.linked) {
      // Unlink and isolate clicked channel
      onChange({
        ...safe,
        linked: false,
        activeChannels: {
          y: ch === 'y',
          r: ch === 'r',
          g: ch === 'g',
          b: ch === 'b',
        },
      });
    } else {
      const nextActive = { ...safe.activeChannels, [ch]: !safe.activeChannels[ch] };
      if (!nextActive.y && !nextActive.r && !nextActive.g && !nextActive.b) {
        nextActive[ch] = true;
      }
      onChange({ ...safe, activeChannels: nextActive });
    }
  };

  return (
    <div className="r21-curves-panel" data-testid="curves-custom-panel">
      {/* Left: Interactive High-DPI Spline Curve Canvas */}
      <div className="r21-curves-graph-wrap">
        <canvas
          ref={canvasRef}
          data-testid="curves-custom-canvas"
          className={`r21-curves-canvas ${disabled ? 'disabled' : ''}`}
          title="Click to add control point · Drag to shape curve · Double-click interior point to remove"
          onPointerDown={handlePointerDown}
          onDoubleClick={handleDoubleClick}
        />
      </div>

      {/* Right: Edit Channel Toggles + Sliders (0-100) + Soft Clip */}
      <div className="r21-curves-sidebar">
        {/* Edit Section */}
        <div className="r21-curves-sec">
          <div className="r21-curves-sec-head">
            <span className="r21-curves-sec-title">Edit</span>
            <div className="r21-curves-ch-row">
              <button
                type="button"
                className={`r21-curves-link-btn ${safe.linked ? 'active' : ''}`}
                title={safe.linked ? 'Unlink YRGB Channels' : 'Link YRGB Channels'}
                disabled={disabled}
                onClick={() => {
                  onStartEdit?.();
                  onChange({
                    ...safe,
                    linked: !safe.linked,
                    activeChannels: !safe.linked
                      ? { y: true, r: true, g: true, b: true }
                      : safe.activeChannels,
                  });
                }}
              >
                {safe.linked ? <Link2 size={11} /> : <Unlink2 size={11} />}
              </button>
              {(['y', 'r', 'g', 'b'] as CurveChannel[]).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  data-testid={`curve-ch-${ch}`}
                  className={`r21-curves-ch-btn ch-${ch} ${safe.activeChannels[ch] ? 'active' : ''}`}
                  disabled={disabled}
                  onClick={() => toggleChannel(ch)}
                >
                  {ch.toUpperCase()}
                </button>
              ))}
              <button
                type="button"
                className="r21-col-icon-btn"
                title="Reset Custom Curves"
                aria-label="Reset Custom Curves"
                disabled={disabled}
                onClick={() => {
                  onStartEdit?.();
                  onChange({
                    ...DEFAULT_CUSTOM_CURVES,
                    y: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                    r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                    g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                    b: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                  });
                }}
              >
                <RotateCcw size={10} />
              </button>
            </div>
          </div>

          <div className="r21-curves-sliders">
            {(
              [
                { ch: 'y', key: 'yGain', val: safe.yGain },
                { ch: 'r', key: 'rGain', val: safe.rGain },
                { ch: 'g', key: 'gGain', val: safe.gGain },
                { ch: 'b', key: 'bGain', val: safe.bGain },
              ] as const
            ).map(({ ch, key, val }) => (
              <div key={ch} className="r21-curves-slider-row">
                <input
                  type="range"
                  className={`r21-curves-range ch-${ch}`}
                  aria-label={`Curve ${ch.toUpperCase()} Output`}
                  min={0}
                  max={100}
                  step={1}
                  value={val}
                  disabled={disabled}
                  onPointerDown={() => onStartEdit?.()}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    if (safe.linked) {
                      onChange({
                        ...safe,
                        yGain: nextVal,
                        rGain: nextVal,
                        gGain: nextVal,
                        bGain: nextVal,
                      });
                    } else {
                      onChange({ ...safe, [key]: nextVal });
                    }
                  }}
                />
                <span className="r21-curves-num">{Math.round(val)}</span>
                <button
                  type="button"
                  className="r21-col-icon-btn"
                  title={`Reset ${ch.toUpperCase()} Curve`}
                  disabled={disabled}
                  onClick={() => {
                    onStartEdit?.();
                    onChange({
                      ...safe,
                      [ch]: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                      [key]: 100,
                    });
                  }}
                >
                  <RotateCcw size={9} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Soft Clip Section */}
        <div className="r21-curves-sec">
          <div className="r21-curves-sec-head">
            <span className="r21-curves-sec-title">Soft Clip</span>
            <div className="r21-curves-ch-row">
              <button
                type="button"
                className={`r21-curves-link-btn ${safe.softClipLinked ? 'active' : ''}`}
                title="Link Soft Clip Channels"
                disabled={disabled}
                onClick={() => {
                  onStartEdit?.();
                  onChange({ ...safe, softClipLinked: !safe.softClipLinked });
                }}
              >
                {safe.softClipLinked ? <Link2 size={11} /> : <Unlink2 size={11} />}
              </button>
              {(['r', 'g', 'b'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`r21-curves-ch-btn ch-${ch} ${safe.softClipChannels[ch] ? 'active' : ''}`}
                  disabled={disabled}
                  onClick={() => {
                    onStartEdit?.();
                    onChange({
                      ...safe,
                      softClipChannels: {
                        ...safe.softClipChannels,
                        [ch]: !safe.softClipChannels[ch],
                      },
                    });
                  }}
                >
                  {ch.toUpperCase()}
                </button>
              ))}
              <button
                type="button"
                className="r21-col-icon-btn"
                title="Reset Soft Clip"
                disabled={disabled}
                onClick={() => {
                  onStartEdit?.();
                  onChange({
                    ...safe,
                    softClip: { ...DEFAULT_CUSTOM_CURVES.softClip },
                  });
                }}
              >
                <RotateCcw size={10} />
              </button>
            </div>
          </div>

          <div className="r21-curves-softclip">
            {(
              [
                { key: 'low', label: 'Low' },
                { key: 'lowSoft', label: 'Low Soft' },
                { key: 'high', label: 'High' },
                { key: 'highSoft', label: 'High Soft' },
              ] as const
            ).map(({ key, label }) => (
              <div key={key} className="r21-curves-sc-row">
                <span className="r21-curves-sc-lbl">{label}</span>
                <input
                  type="range"
                  className="r21-curves-range ch-y"
                  aria-label={`Soft Clip ${label}`}
                  min={0}
                  max={100}
                  step={1}
                  value={safe.softClip[key]}
                  disabled={disabled}
                  onPointerDown={() => onStartEdit?.()}
                  onChange={(e) =>
                    onChange({
                      ...safe,
                      softClip: {
                        ...safe.softClip,
                        [key]: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
