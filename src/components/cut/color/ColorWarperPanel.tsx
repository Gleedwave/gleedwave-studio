import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MousePointer2,
  Pin,
  PlusCircle,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_COLOR_WARPER,
  type ColorWarperPin,
  type ColorWarperState,
  type VideoClip,
} from '../../../cut/types';
import { MAX_WARPER_PINS } from '../../../lib/cut/colorPipeline';

export interface ColorWarperPanelProps {
  clip: VideoClip | null;
  warper: ColorWarperState;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  playhead: number;
  scopeRedrawTick?: number;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: ColorWarperState) => void;
}

type WarperTool = 'add' | 'select' | 'lock' | 'delete';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const sampleCloudCanvas =
  typeof document !== 'undefined' ? document.createElement('canvas') : null;

/**
 * Generates an offscreen CIE/chroma gamut triangle image so redrawing warp pins
 * and image density overlays runs at 60fps with zero per-frame gamut cost.
 */
function buildChromaGamutBitmap(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Map canvas (nx, ny) in [-1, 1] -> opponent chroma (u=Cb*2, v=Cr*2)
  // Using a smooth rounded CIE-like triangle silhouette matching Picture 6
  for (let py = 0; py < size; py += 1) {
    const v = 1 - (py / (size - 1)) * 2; // +v = top (Red/Magenta), -v = bottom (Green/Cyan)
    for (let px = 0; px < size; px += 1) {
      const u = (px / (size - 1)) * 2 - 1; // -u = left (Yellow/Green), +u = right (Blue)

      // Compute neutral mid-luma RGB at (u, v)
      const cb = u * 0.52;
      const cr = v * 0.52;
      const y = 0.44;
      const r = y + 1.402 * cr;
      const g = y - 0.344136 * cb - 0.714136 * cr;
      const b = y + 1.772 * cb;

      // Soft gamut mask (CIE-like curved triangle)
      const inGamut =
        r >= -0.08 &&
        g >= -0.08 &&
        b >= -0.08 &&
        Math.hypot(u * 0.92, v * 0.92) <= 0.98;

      const idx = (py * size + px) * 4;
      const crClamped = clamp(r, 0, 1);
      const cgClamped = clamp(g, 0, 1);
      const cbClamped = clamp(b, 0, 1);

      if (inGamut) {
        d[idx] = Math.round(crClamped * 240);
        d[idx + 1] = Math.round(cgClamped * 240);
        d[idx + 2] = Math.round(cbClamped * 240);
        d[idx + 3] = 255;
      } else {
        // Subtle dark chroma ambient surround
        d[idx] = Math.round(crClamped * 42);
        d[idx + 1] = Math.round(cgClamped * 42);
        d[idx + 2] = Math.round(cbClamped * 42);
        d[idx + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export const ColorWarperPanel: React.FC<ColorWarperPanelProps> = ({
  clip,
  warper,
  videoRef,
  imageRef,
  playhead,
  scopeRedrawTick = 0,
  disabled,
  onStartEdit,
  onChange,
}) => {
  const safe: ColorWarperState = useMemo(
    () => ({
      ...DEFAULT_COLOR_WARPER,
      ...warper,
      pins: warper?.pins ?? [],
    }),
    [warper],
  );

  const [tool, setTool] = useState<WarperTool>('select');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gamutRef = useRef<HTMLCanvasElement | null>(null);
  const cloudPtsRef = useRef<Float32Array>(new Float32Array(0));
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  // Sample live image chroma density cloud (u, v pairs)
  useEffect(() => {
    if (!sampleCloudCanvas) return;
    const w = 96;
    const h = 54;
    sampleCloudCanvas.width = w;
    sampleCloudCanvas.height = h;
    const sCtx = sampleCloudCanvas.getContext('2d', { willReadFrequently: true });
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

    if (!drew) {
      cloudPtsRef.current = new Float32Array(0);
      return;
    }

    const data = sCtx.getImageData(0, 0, w, h).data;
    const pts = new Float32Array((w * h) * 2);
    let outIdx = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const u = (-0.168736 * r - 0.331264 * g + 0.5 * b) * 2.0;
      const v = (0.5 * r - 0.418688 * g - 0.081312 * b) * 2.0;
      pts[outIdx++] = u;
      pts[outIdx++] = v;
    }
    cloudPtsRef.current = pts;
  }, [clip, videoRef, imageRef, playhead, scopeRedrawTick]);

  const drawDiagram = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sideCss = Math.max(150, Math.round(Math.min(rect.width || 240, rect.height || 240)));
    const side = Math.round(sideCss * dpr);
    if (canvas.width !== side || canvas.height !== side) {
      canvas.width = side;
      canvas.height = side;
    }

    if (!gamutRef.current || gamutRef.current.width !== 256) {
      gamutRef.current = buildChromaGamutBitmap(256);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Chromaticity gamut backdrop
    ctx.drawImage(gamutRef.current, 0, 0, side, side);

    // 2. Subtle grid mesh + diagonals (matching Picture 6)
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = Math.max(1, 0.75 * dpr);
    const steps = 10;
    for (let i = 1; i < steps; i += 1) {
      const p = (i / steps) * side;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, side);
      ctx.moveTo(0, p);
      ctx.lineTo(side, p);
      ctx.stroke();
    }
    // Cross diagonals
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(side, side);
    ctx.moveTo(side, 0);
    ctx.lineTo(0, side);
    ctx.stroke();

    // 3. Live image chroma density overlay (translucent white cloud)
    const cloud = cloudPtsRef.current;
    if (cloud.length > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      const dot = Math.max(1, 1.4 * dpr);
      for (let i = 0; i < cloud.length; i += 4) {
        const u = cloud[i];
        const v = cloud[i + 1];
        const cx = ((u + 1) * 0.5) * side;
        const cy = ((1 - v) * 0.5) * side;
        ctx.fillRect(cx, cy, dot, dot);
      }
    }

    // Center white point marker
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2 * dpr;
    ctx.beginPath();
    ctx.arc(side / 2, side / 2, 4 * dpr, 0, Math.PI * 2);
    ctx.stroke();

    // 4. Draw chroma range preview ring around selected pin (or center)
    const selPin = safe.pins.find((p) => p.id === selectedPinId) ?? safe.pins[safe.pins.length - 1];
    const rangeRadius = Math.max(12 * dpr, safe.chromaRange * 2.4 * side);
    const ringX = selPin ? ((selPin.dstU + 1) * 0.5) * side : side / 2;
    const ringY = selPin ? ((1 - selPin.dstV) * 0.5) * side : side / 2;
    ctx.strokeStyle = 'rgba(224, 108, 72, 0.65)';
    ctx.lineWidth = 1.2 * dpr;
    ctx.beginPath();
    ctx.arc(ringX, ringY, rangeRadius, 0, Math.PI * 2);
    ctx.stroke();

    // 5. Draw warp pins & displacement vectors
    for (const pin of safe.pins) {
      const sx = ((pin.srcU + 1) * 0.5) * side;
      const sy = ((1 - pin.srcV) * 0.5) * side;
      const dx = ((pin.dstU + 1) * 0.5) * side;
      const dy = ((1 - pin.dstV) * 0.5) * side;
      const isSel = pin.id === selectedPinId;

      // Vector line from src -> dst
      if (Math.hypot(dx - sx, dy - sy) > 1) {
        ctx.strokeStyle = isSel ? '#f97316' : 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(dx, dy);
        ctx.stroke();

        // Source anchor dot
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Destination draggable handle
      ctx.beginPath();
      ctx.arc(dx, dy, (isSel ? 5.2 : 4.2) * dpr, 0, Math.PI * 2);
      ctx.fillStyle = pin.locked ? '#a1a1aa' : isSel ? '#f97316' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.4 * dpr;
      ctx.stroke();
    }
  }, [safe, selectedPinId]);

  useEffect(() => {
    drawDiagram();
  }, [drawDiagram, playhead, scopeRedrawTick]);

  const clientToUV = (clientX: number, clientY: number): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const u = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -0.95, 0.95);
    const v = clamp(1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2, -0.95, 0.95);
    return [Number(u.toFixed(4)), Number(v.toFixed(4))];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    const [u, v] = clientToUV(e.clientX, e.clientY);

    // Find closest pin
    let hitPin: ColorWarperPin | null = null;
    let bestDist = 0.14;
    for (const pin of safe.pins) {
      const d = Math.hypot(pin.dstU - u, pin.dstV - v);
      if (d < bestDist) {
        bestDist = d;
        hitPin = pin;
      }
    }

    if (tool === 'delete') {
      if (hitPin) {
        onStartEdit?.();
        onChange({ ...safe, pins: safe.pins.filter((p) => p.id !== hitPin!.id) });
        if (selectedPinId === hitPin.id) setSelectedPinId(null);
      }
      return;
    }

    if (tool === 'lock') {
      if (hitPin) {
        onStartEdit?.();
        onChange({
          ...safe,
          pins: safe.pins.map((p) =>
            p.id === hitPin!.id ? { ...p, locked: !p.locked } : p,
          ),
        });
      }
      return;
    }

    onStartEdit?.();
    let workingPins = [...safe.pins];
    let targetId: string;

    if (hitPin && tool !== 'add') {
      targetId = hitPin.id;
      setSelectedPinId(targetId);
    } else if (workingPins.length < MAX_WARPER_PINS) {
      const newPin: ColorWarperPin = {
        id: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        srcU: u,
        srcV: v,
        dstU: u,
        dstV: v,
      };
      workingPins = [...workingPins, newPin];
      targetId = newPin.id;
      setSelectedPinId(targetId);
      onChange({ ...safe, pins: workingPins });
    } else {
      return;
    }

    const onMove = (ev: PointerEvent) => {
      const [nu, nv] = clientToUV(ev.clientX, ev.clientY);
      workingPins = workingPins.map((p) =>
        p.id === targetId && !p.locked ? { ...p, dstU: nu, dstV: nv } : p,
      );
      onChange({ ...safe, pins: workingPins });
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

  return (
    <div className="r21-warper-panel" data-testid="color-warper-panel">
      {/* Left: Interactive 2D Chromaticity Warp Diagram */}
      <div className="r21-warper-stage">
        <canvas
          ref={canvasRef}
          data-testid="color-warper-canvas"
          className={`r21-warper-canvas ${disabled ? 'disabled' : ''}`}
          title="Click & drag to add or warp chromaticity control pins"
          onPointerDown={handlePointerDown}
        />
      </div>

      {/* Right: Tools Row + Stroke Sliders (matching Picture 6) */}
      <div className="r21-warper-sidebar">
        <div className="r21-warper-sec">
          <div className="r21-warper-sec-head">
            <span className="r21-warper-sec-title">Tools</span>
          </div>
          <div className="r21-warper-tools-row" role="group" aria-label="Warper Tools">
            <button
              type="button"
              className={`r21-warper-tool-btn ${tool === 'add' ? 'active' : ''}`}
              title="Add Warp Pin"
              aria-label="Add Warp Pin"
              disabled={disabled}
              onClick={() => setTool('add')}
            >
              <PlusCircle size={13} />
            </button>
            <button
              type="button"
              className={`r21-warper-tool-btn ${tool === 'lock' ? 'active' : ''}`}
              title="Lock / Pin Control Point"
              aria-label="Lock Pin"
              disabled={disabled}
              onClick={() => setTool('lock')}
            >
              <Pin size={13} />
            </button>
            <button
              type="button"
              className={`r21-warper-tool-btn ${tool === 'select' ? 'active' : ''}`}
              title="Select & Drag Warp Pins"
              aria-label="Select Pin"
              disabled={disabled}
              onClick={() => setTool('select')}
            >
              <MousePointer2 size={13} />
            </button>
            <button
              type="button"
              className={`r21-warper-tool-btn ${tool === 'delete' ? 'active' : ''}`}
              title="Delete Pin (click pin on diagram)"
              aria-label="Delete Pin"
              disabled={disabled}
              onClick={() => {
                if (selectedPinId) {
                  onStartEdit?.();
                  onChange({
                    ...safe,
                    pins: safe.pins.filter((p) => p.id !== selectedPinId),
                  });
                  setSelectedPinId(null);
                } else {
                  setTool('delete');
                }
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        <div className="r21-warper-sec">
          <div className="r21-warper-sec-head">
            <span className="r21-warper-sec-title">Stroke</span>
            <button
              type="button"
              className="r21-col-icon-btn"
              title="Reset Color Warper"
              aria-label="Reset Color Warper"
              disabled={disabled}
              onClick={() => {
                onStartEdit?.();
                onChange({ ...DEFAULT_COLOR_WARPER, pins: [] });
                setSelectedPinId(null);
              }}
            >
              <RotateCcw size={10} />
            </button>
          </div>

          <div className="r21-warper-sliders">
            {(
              [
                { key: 'chromaRange', label: 'Chroma Range', min: 0.01, max: 0.5, step: 0.005, def: 0.04 },
                { key: 'tonalRangeLow', label: 'Tonal Range Low', min: 0, max: 1, step: 0.01, def: 1.0 },
                { key: 'tonalRangeHigh', label: 'Tonal Range High', min: 0, max: 1, step: 0.01, def: 1.0 },
                { key: 'tonalRangePivot', label: 'Tonal Range Pivot', min: 0, max: 1, step: 0.01, def: 0.5 },
                { key: 'exposure', label: 'Exposure', min: -2, max: 2, step: 0.01, def: 0.0 },
              ] as const
            ).map(({ key, label, min, max, step, def }) => (
              <div key={key} className="r21-warper-slider-row">
                <div className="r21-warper-slider-meta">
                  <span>{label}</span>
                  <span className="r21-mono">{safe[key].toFixed(3)}</span>
                </div>
                <input
                  type="range"
                  className="r21-cs-mini-range"
                  aria-label={label}
                  min={min}
                  max={max}
                  step={step}
                  value={safe[key]}
                  disabled={disabled}
                  onPointerDown={() => onStartEdit?.()}
                  onDoubleClick={() => {
                    onStartEdit?.();
                    onChange({ ...safe, [key]: def });
                  }}
                  onChange={(e) => onChange({ ...safe, [key]: Number(e.target.value) })}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
