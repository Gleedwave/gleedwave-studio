import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Rows4,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type { ClipColorGrade, ScopeMode, VideoClip } from '../../../cut/types';
import {
  compileColorGrade,
  evaluateCompiledGradePixel,
  type CompiledColorGrade,
} from '../../../lib/cut/colorPipeline';

export interface ColorScopesPanelProps {
  clip: VideoClip | null;
  grade: ClipColorGrade;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  playhead: number;
  shuttleRate: number;
  scopeRedrawTick?: number;
  onCollapse?: () => void;
}

type ScopeLayoutMode = '1up' | '2up' | '4up';

const SCOPE_ORDER: ScopeMode[] = ['parade', 'vectorscope', 'waveform', 'histogram'];

const SCOPE_LABELS: Record<ScopeMode, string> = {
  parade: 'Parade',
  vectorscope: 'Vectorscope',
  waveform: 'Waveform',
  histogram: 'Histogram',
};

const TICKS_10BIT = [0, 128, 256, 384, 512, 640, 768, 896, 1023];

const sampleCanvas =
  typeof document !== 'undefined' ? document.createElement('canvas') : null;

interface SampledFrame {
  width: number;
  height: number;
  /** Graded RGB floats [0..1], length = width * height * 3 */
  rgb: Float32Array;
}

function sampleGradedFrame(
  source: HTMLVideoElement | HTMLImageElement | null,
  compiled: CompiledColorGrade,
): SampledFrame | null {
  if (!sampleCanvas) return null;
  const w = 160;
  const h = 90;
  if (sampleCanvas.width !== w || sampleCanvas.height !== h) {
    sampleCanvas.width = w;
    sampleCanvas.height = h;
  }
  const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return null;

  let hasLive = false;
  if (source instanceof HTMLVideoElement && source.readyState >= 2 && source.videoWidth > 0) {
    try {
      sCtx.drawImage(source, 0, 0, w, h);
      hasLive = true;
    } catch {
      hasLive = false;
    }
  } else if (
    source instanceof HTMLImageElement &&
    source.complete &&
    source.naturalWidth > 0
  ) {
    try {
      sCtx.drawImage(source, 0, 0, w, h);
      hasLive = true;
    } catch {
      hasLive = false;
    }
  }

  if (!hasLive) {
    // SMPTE-inspired reference bars when no active video frame is loaded
    const bars = ['#d4d4d8', '#eab308', '#06b6d4', '#22c55e', '#d946ef', '#ef4444', '#3b82f6'];
    const barW = w / bars.length;
    bars.forEach((col, i) => {
      sCtx.fillStyle = col;
      sCtx.fillRect(i * barW, 0, Math.ceil(barW), h * 0.72);
    });
    const ramp = sCtx.createLinearGradient(0, 0, w, 0);
    ramp.addColorStop(0, '#0a0a0c');
    ramp.addColorStop(1, '#f4f4f5');
    sCtx.fillStyle = ramp;
    sCtx.fillRect(0, h * 0.72, w, h * 0.28);
  }

  const raw = sCtx.getImageData(0, 0, w, h).data;
  const rgb = new Float32Array(w * h * 3);
  for (let i = 0, j = 0; i < raw.length; i += 4, j += 3) {
    const [r, g, b] = evaluateCompiledGradePixel(
      raw[i] / 255,
      raw[i + 1] / 255,
      raw[i + 2] / 255,
      compiled,
    );
    rgb[j] = r;
    rgb[j + 1] = g;
    rgb[j + 2] = b;
  }
  return { width: w, height: h, rgb };
}

function draw10BitYAxis(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  padLeft: number,
  padTop: number,
  padBottom: number,
  dpr: number,
) {
  const plotH = h - padTop - padBottom;
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.2)';
  ctx.lineWidth = Math.max(1, 0.75 * dpr);
  ctx.font = `500 ${Math.round(8.5 * dpr)}px ui-monospace, SFMono-Regular, monospace`;
  ctx.fillStyle = 'rgba(212, 168, 92, 0.78)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  for (const tick of TICKS_10BIT) {
    const norm = tick / 1023;
    const y = Math.round(h - padBottom - norm * plotH) + 0.5;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(w - 4 * dpr, y);
    ctx.stroke();

    // Small tick mark on left edge
    ctx.beginPath();
    ctx.moveTo(padLeft - 3 * dpr, y);
    ctx.lineTo(padLeft, y);
    ctx.stroke();

    ctx.fillText(String(tick), padLeft - 5 * dpr, y);
  }

  // Bottom baseline ticks
  const baseY = h - padBottom;
  const tickCount = 24;
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.28)';
  for (let i = 0; i <= tickCount; i += 1) {
    const x = padLeft + (i / tickCount) * (w - padLeft - 4 * dpr);
    const len = i % 4 === 0 ? 4 * dpr : 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY + len);
    ctx.stroke();
  }
}

function drawParadeScope(
  canvas: HTMLCanvasElement,
  frame: SampledFrame,
  gain: number,
  dpr: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#040406';
  ctx.fillRect(0, 0, w, h);

  const padLeft = Math.round(30 * dpr);
  const padTop = Math.round(8 * dpr);
  const padBottom = Math.round(10 * dpr);
  const plotW = Math.max(10, w - padLeft - 4 * dpr);
  const plotH = Math.max(10, h - padTop - padBottom);

  draw10BitYAxis(ctx, w, h, padLeft, padTop, padBottom, dpr);

  const segW = plotW / 3;
  // Subtle separators between R, G, B columns
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.16)';
  for (let i = 1; i < 3; i += 1) {
    const dx = Math.round(padLeft + i * segW) + 0.5;
    ctx.beginPath();
    ctx.moveTo(dx, padTop);
    ctx.lineTo(dx, h - padBottom);
    ctx.stroke();
  }

  const alpha = Math.min(0.65, 0.26 * gain);
  const dotW = Math.max(1, 1.3 * dpr);
  const dotH = Math.max(1, 1.25 * dpr);
  ctx.globalCompositeOperation = 'lighter';

  for (let x = 0; x < frame.width; x += 2) {
    const relX = (x / frame.width) * (segW - 2 * dpr);
    for (let y = 0; y < frame.height; y += 2) {
      const idx = (y * frame.width + x) * 3;
      const r = frame.rgb[idx];
      const g = frame.rgb[idx + 1];
      const b = frame.rgb[idx + 2];

      ctx.fillStyle = `rgba(245, 75, 75, ${alpha})`;
      ctx.fillRect(padLeft + relX, h - padBottom - r * plotH, dotW, dotH);

      ctx.fillStyle = `rgba(60, 230, 95, ${alpha})`;
      ctx.fillRect(padLeft + segW + relX, h - padBottom - g * plotH, dotW, dotH);

      ctx.fillStyle = `rgba(75, 130, 255, ${alpha * 1.1})`;
      ctx.fillRect(padLeft + segW * 2 + relX, h - padBottom - b * plotH, dotW, dotH);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawVectorscope(
  canvas: HTMLCanvasElement,
  frame: SampledFrame,
  gain: number,
  dpr: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#040406';
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) * 0.44;

  // Outer circle
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.42)';
  ctx.lineWidth = Math.max(1, 0.85 * dpr);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Crosshairs
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.24)';
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  // Perimeter degree ticks every 5 degrees
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.35)';
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const len = deg % 30 === 0 ? 6 * dpr : deg % 10 === 0 ? 4 * dpr : 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * (radius - len), cy + Math.sin(rad) * (radius - len));
    ctx.lineTo(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
    ctx.stroke();
  }

  // Skin-tone I-line (approx 123 deg)
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.18)';
  const skinAngle = (-123 * Math.PI) / 180;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(skinAngle) * radius, cy + Math.sin(skinAngle) * radius);
  ctx.stroke();

  // Corner-bracket R / M / B / C / G / Y target boxes
  const targets: [string, number, number][] = [
    ['R', -0.22, -0.74],
    ['M', 0.56, -0.62],
    ['B', 0.78, 0.18],
    ['C', 0.22, 0.74],
    ['G', -0.56, 0.62],
    ['Y', -0.78, -0.18],
  ];
  const box = Math.max(5 * dpr, radius * 0.09);
  const arm = box * 0.45;
  ctx.font = `600 ${Math.round(8.5 * dpr)}px ui-monospace, SFMono-Regular, monospace`;
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.58)';
  ctx.fillStyle = 'rgba(212, 168, 92, 0.78)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (const [label, tx, ty] of targets) {
    const px = cx + tx * radius * 0.85;
    const py = cy + ty * radius * 0.85;
    ctx.beginPath();
    ctx.moveTo(px - box, py - box + arm);
    ctx.lineTo(px - box, py - box);
    ctx.lineTo(px - box + arm, py - box);

    ctx.moveTo(px + box - arm, py - box);
    ctx.lineTo(px + box, py - box);
    ctx.lineTo(px + box, py - box + arm);

    ctx.moveTo(px + box, py + box - arm);
    ctx.lineTo(px + box, py + box);
    ctx.lineTo(px + box - arm, py + box);

    ctx.moveTo(px - box + arm, py + box);
    ctx.lineTo(px - box, py + box);
    ctx.lineTo(px - box, py + box - arm);
    ctx.stroke();

    ctx.fillText(label, px + box + 2 * dpr, py + box);
  }

  // Live Cb/Cr chroma cloud
  const alpha = Math.min(0.7, 0.34 * gain);
  const dot = Math.max(1, 1.4 * dpr);
  ctx.globalCompositeOperation = 'lighter';
  for (let x = 0; x < frame.width; x += 2) {
    for (let y = 0; y < frame.height; y += 2) {
      const idx = (y * frame.width + x) * 3;
      const r = frame.rgb[idx];
      const g = frame.rgb[idx + 1];
      const b = frame.rgb[idx + 2];
      const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
      const px = cx + cb * 2.0 * radius;
      const py = cy - cr * 2.0 * radius;
      ctx.fillStyle = `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${alpha})`;
      ctx.fillRect(px, py, dot, dot);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawWaveformScope(
  canvas: HTMLCanvasElement,
  frame: SampledFrame,
  gain: number,
  dpr: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#040406';
  ctx.fillRect(0, 0, w, h);

  const padLeft = Math.round(30 * dpr);
  const padTop = Math.round(8 * dpr);
  const padBottom = Math.round(10 * dpr);
  const plotW = Math.max(10, w - padLeft - 4 * dpr);
  const plotH = Math.max(10, h - padTop - padBottom);

  draw10BitYAxis(ctx, w, h, padLeft, padTop, padBottom, dpr);

  const alpha = Math.min(0.6, 0.24 * gain);
  const dotW = Math.max(1, 1.45 * dpr);
  const dotH = Math.max(1, 1.25 * dpr);
  ctx.globalCompositeOperation = 'lighter';

  for (let x = 0; x < frame.width; x += 2) {
    const plotX = padLeft + (x / frame.width) * plotW;
    for (let y = 0; y < frame.height; y += 2) {
      const idx = (y * frame.width + x) * 3;
      const r = frame.rgb[idx];
      const g = frame.rgb[idx + 1];
      const b = frame.rgb[idx + 2];

      ctx.fillStyle = `rgba(240, 72, 72, ${alpha})`;
      ctx.fillRect(plotX, h - padBottom - r * plotH, dotW, dotH);

      ctx.fillStyle = `rgba(64, 224, 96, ${alpha})`;
      ctx.fillRect(plotX, h - padBottom - g * plotH, dotW, dotH);

      ctx.fillStyle = `rgba(72, 128, 255, ${alpha * 1.1})`;
      ctx.fillRect(plotX, h - padBottom - b * plotH, dotW, dotH);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawHistogramScope(
  canvas: HTMLCanvasElement,
  frame: SampledFrame,
  dpr: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#040406';
  ctx.fillRect(0, 0, w, h);

  const padLeft = Math.round(10 * dpr);
  const padRight = Math.round(10 * dpr);
  const padTop = Math.round(18 * dpr);
  const padBottom = Math.round(6 * dpr);
  const plotW = Math.max(10, w - padLeft - padRight);
  const plotH = Math.max(12, h - padTop - padBottom);

  // Top 0..1023 horizontal scale ticks & vertical grid lines (matches Picture 7)
  ctx.strokeStyle = 'rgba(212, 168, 92, 0.2)';
  ctx.lineWidth = Math.max(1, 0.75 * dpr);
  ctx.font = `500 ${Math.round(8 * dpr)}px ui-monospace, SFMono-Regular, monospace`;
  ctx.fillStyle = 'rgba(212, 168, 92, 0.78)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';

  for (const tick of TICKS_10BIT) {
    const norm = tick / 1023;
    const x = Math.round(padLeft + norm * plotW) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, h - padBottom);
    ctx.stroke();
    ctx.fillText(String(tick), x, padTop - 3 * dpr);
  }

  const bins = 96;
  const histR = new Uint32Array(bins);
  const histG = new Uint32Array(bins);
  const histB = new Uint32Array(bins);
  let maxR = 1;
  let maxG = 1;
  let maxB = 1;

  for (let i = 0; i < frame.rgb.length; i += 3) {
    const br = Math.min(bins - 1, Math.floor(frame.rgb[i] * bins));
    const bg = Math.min(bins - 1, Math.floor(frame.rgb[i + 1] * bins));
    const bb = Math.min(bins - 1, Math.floor(frame.rgb[i + 2] * bins));
    histR[br] += 1;
    histG[bg] += 1;
    histB[bb] += 1;
    if (histR[br] > maxR) maxR = histR[br];
    if (histG[bg] > maxG) maxG = histG[bg];
    if (histB[bb] > maxB) maxB = histB[bb];
  }

  // Stacked R, G, B filled bands (matching Picture 7)
  const bandH = plotH / 3;
  const bands: Array<{
    hist: Uint32Array;
    max: number;
    baseY: number;
    fill: string;
    stroke: string;
  }> = [
    {
      hist: histR,
      max: maxR,
      baseY: padTop + bandH * 0.94,
      fill: 'rgba(220, 62, 62, 0.34)',
      stroke: 'rgba(248, 92, 92, 0.92)',
    },
    {
      hist: histG,
      max: maxG,
      baseY: padTop + bandH * 1.94,
      fill: 'rgba(42, 196, 78, 0.34)',
      stroke: 'rgba(74, 222, 128, 0.92)',
    },
    {
      hist: histB,
      max: maxB,
      baseY: padTop + bandH * 2.94,
      fill: 'rgba(56, 118, 246, 0.38)',
      stroke: 'rgba(96, 165, 250, 0.95)',
    },
  ];

  const usableBandH = bandH * 0.8;
  for (const band of bands) {
    ctx.beginPath();
    ctx.moveTo(padLeft, band.baseY);
    for (let b = 0; b < bins; b += 1) {
      const x = padLeft + (b / (bins - 1)) * plotW;
      const norm = Math.sqrt(band.hist[b] / band.max);
      const y = band.baseY - norm * usableBandH;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padLeft + plotW, band.baseY);
    ctx.closePath();
    ctx.fillStyle = band.fill;
    ctx.fill();
    ctx.strokeStyle = band.stroke;
    ctx.lineWidth = Math.max(1, 1.1 * dpr);
    ctx.stroke();
  }
}

export const ColorScopesPanel: React.FC<ColorScopesPanelProps> = ({
  clip,
  grade,
  videoRef,
  imageRef,
  playhead,
  shuttleRate,
  scopeRedrawTick = 0,
}) => {
  const [layout, setLayout] = useState<ScopeLayoutMode>('4up');
  const [singleScope, setSingleScope] = useState<ScopeMode>('parade');
  const [collapsed, setCollapsed] = useState<Record<ScopeMode, boolean>>({
    parade: false,
    vectorscope: false,
    waveform: false,
    histogram: false,
  });
  const [scopeGain, setScopeGain] = useState(1.15);
  const [settingsFor, setSettingsFor] = useState<ScopeMode | null>(null);

  const canvasRefs = useRef<Record<ScopeMode, HTMLCanvasElement | null>>({
    parade: null,
    vectorscope: null,
    waveform: null,
    histogram: null,
  });

  const compiled = useMemo(() => compileColorGrade(grade), [grade]);

  const visibleScopes = useMemo<ScopeMode[]>(() => {
    if (layout === '1up') return [singleScope];
    if (layout === '2up') return ['parade', 'vectorscope'];
    return SCOPE_ORDER;
  }, [layout, singleScope]);

  // Throttled live scope rendering synced to Program Monitor & active grade
  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;

    const drawAll = (now: number) => {
      if (shuttleRate !== 0 && now - lastDraw < 48) {
        rafId = requestAnimationFrame(drawAll);
        return;
      }
      lastDraw = now;

      const src = clip?.kind === 'image' ? imageRef.current : videoRef.current;
      const frame = sampleGradedFrame(src, compiled);
      if (frame) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (const mode of visibleScopes) {
          if (collapsed[mode]) continue;
          const canvas = canvasRefs.current[mode];
          if (!canvas) continue;
          const rect = canvas.getBoundingClientRect();
          const cssW = Math.max(120, Math.round(rect.width || 280));
          const cssH = Math.max(96, Math.round(rect.height || 140));
          const targetW = Math.round(cssW * dpr);
          const targetH = Math.round(cssH * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          if (mode === 'parade') drawParadeScope(canvas, frame, scopeGain, dpr);
          else if (mode === 'vectorscope') drawVectorscope(canvas, frame, scopeGain, dpr);
          else if (mode === 'waveform') drawWaveformScope(canvas, frame, scopeGain, dpr);
          else drawHistogramScope(canvas, frame, dpr);
        }
      }

      if (shuttleRate !== 0) {
        rafId = requestAnimationFrame(drawAll);
      }
    };

    rafId = requestAnimationFrame(drawAll);
    const settle = window.setTimeout(() => drawAll(performance.now()), 120);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settle);
    };
  }, [
    clip,
    compiled,
    playhead,
    shuttleRate,
    scopeRedrawTick,
    videoRef,
    imageRef,
    visibleScopes,
    collapsed,
    scopeGain,
  ]);

  return (
    <div className="r21-scopes-sidebar" data-testid="color-scopes-sidebar">
      {/* Top Scopes Header Bar with 1-up / 2-up / 4-up stacked toggles */}
      <div className="r21-scopes-topbar">
        <span className="r21-scopes-topbar-title">Scopes</span>
        <div className="r21-scopes-layout-btns" role="group" aria-label="Scopes Layout">
          <button
            type="button"
            className={`r21-scopes-layout-btn ${layout === '1up' ? 'active' : ''}`}
            data-testid="scopes-layout-1up"
            title="1-Up Scope"
            aria-label="1-Up Scope"
            onClick={() => setLayout('1up')}
          >
            <Square size={12} />
          </button>
          <button
            type="button"
            className={`r21-scopes-layout-btn ${layout === '2up' ? 'active' : ''}`}
            data-testid="scopes-layout-2up"
            title="2-Up Scopes"
            aria-label="2-Up Scopes"
            onClick={() => setLayout('2up')}
          >
            <Columns2 size={12} />
          </button>
          <button
            type="button"
            className={`r21-scopes-layout-btn ${layout === '4up' ? 'active' : ''}`}
            data-testid="scopes-layout-4up"
            title="4-Up Stacked Scopes"
            aria-label="4-Up Stacked Scopes"
            onClick={() => setLayout('4up')}
          >
            <Rows4 size={12} />
          </button>
        </div>
      </div>

      {/* Stacked Scopes Body */}
      <div className={`r21-scopes-stack layout-${layout}`}>
        {visibleScopes.map((mode) => {
          const isCollapsed = collapsed[mode];
          return (
            <section
              key={mode}
              className={`r21-scope-card ${isCollapsed ? 'is-collapsed' : ''}`}
              data-testid={`scope-card-${mode}`}
            >
              <header className="r21-scope-card-head">
                {layout === '1up' ? (
                  <select
                    className="r21-scope-mode-select"
                    aria-label="Select Active Scope"
                    value={singleScope}
                    onChange={(e) => setSingleScope(e.target.value as ScopeMode)}
                  >
                    {SCOPE_ORDER.map((m) => (
                      <option key={m} value={m}>
                        {SCOPE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="r21-scope-card-title">{SCOPE_LABELS[mode]}</span>
                )}
                <div className="r21-scope-card-actions">
                  <button
                    type="button"
                    className="r21-scope-head-btn"
                    title={isCollapsed ? `Expand ${SCOPE_LABELS[mode]}` : `Collapse ${SCOPE_LABELS[mode]}`}
                    aria-label={isCollapsed ? `Expand ${SCOPE_LABELS[mode]}` : `Collapse ${SCOPE_LABELS[mode]}`}
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [mode]: !prev[mode] }))
                    }
                  >
                    {isCollapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
                  </button>
                  <button
                    type="button"
                    className={`r21-scope-head-btn ${settingsFor === mode ? 'active' : ''}`}
                    title={`${SCOPE_LABELS[mode]} Trace Settings`}
                    aria-label={`${SCOPE_LABELS[mode]} Settings`}
                    onClick={() =>
                      setSettingsFor((cur) => (cur === mode ? null : mode))
                    }
                  >
                    <SlidersHorizontal size={10} />
                  </button>
                </div>
              </header>

              {settingsFor === mode && !isCollapsed && (
                <div className="r21-scope-settings-bar">
                  <label className="r21-scope-gain-label">
                    <span>Trace Gain</span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.4}
                      step={0.05}
                      value={scopeGain}
                      onChange={(e) => setScopeGain(Number(e.target.value))}
                    />
                    <span className="r21-mono">{Math.round(scopeGain * 100)}%</span>
                  </label>
                </div>
              )}

              {!isCollapsed && (
                <div className="r21-scope-canvas-wrap">
                  <canvas
                    ref={(el) => {
                      canvasRefs.current[mode] = el;
                    }}
                    data-testid={`scope-canvas-${mode}`}
                    className="r21-scope-canvas"
                  />
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
