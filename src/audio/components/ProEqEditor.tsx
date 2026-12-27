import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { Power, RotateCcw, Sliders, X } from 'lucide-react';
import {
  EQ_PRESET_LABELS,
  applyEqPreset,
  type EqBand,
  type EqFilterType,
  type EqMidSideMode,
  type EqPresetId,
  type ProEqConfig,
} from '../types';
import { evaluateProEqResponseDb, type AudioDawEngine } from '../webAudioEngine';

interface ProEqEditorProps {
  eq: ProEqConfig;
  targetLabel: string;
  targetMode: 'track' | 'master';
  onChangeTargetMode: (mode: 'track' | 'master') => void;
  onChangeEq: (next: ProEqConfig) => void;
  onClose: () => void;
  engine: AudioDawEngine;
  analyserTarget: 'master' | string;
  theme: 'dark' | 'light';
}

const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -12;
const MAX_DB = 12;

const FREQ_TICKS = [20, 40, 80, 120, 200, 500, 1000, 2000, 5000, 10000, 20000];
const DB_TICKS = [12, 6, 0, -6, -12];

const FILTER_TYPES: { id: EqFilterType; label: string }[] = [
  { id: 'lowcut', label: 'Low Cut' },
  { id: 'lowshelf', label: 'Low Shelf' },
  { id: 'bell', label: 'Bell' },
  { id: 'highshelf', label: 'High Shelf' },
  { id: 'highcut', label: 'High Cut' },
];

function freqToNorm(freq: number): number {
  const clamped = Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq));
  return Math.log10(clamped / MIN_FREQ) / Math.log10(MAX_FREQ / MIN_FREQ);
}

function normToFreq(norm: number): number {
  const n = Math.max(0, Math.min(1, norm));
  return Math.round(MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, n));
}

function dbToNorm(db: number): number {
  const clamped = Math.max(MIN_DB, Math.min(MAX_DB, db));
  return (MAX_DB - clamped) / (MAX_DB - MIN_DB);
}

function normToDb(norm: number): number {
  const n = Math.max(0, Math.min(1, norm));
  return Number((MAX_DB - n * (MAX_DB - MIN_DB)).toFixed(1));
}

function formatFreqLabel(hz: number): string {
  if (hz >= 1000) {
    const k = hz / 1000;
    return k >= 10 ? `${Math.round(k)}K` : `${Number(k.toFixed(1))}K`;
  }
  return `${Math.round(hz)}`;
}

export function ProEqEditor({
  eq,
  targetLabel,
  targetMode,
  onChangeTargetMode,
  onChangeEq,
  onClose,
  engine,
  analyserTarget,
  theme,
}: ProEqEditorProps) {
  const [selectedBandId, setSelectedBandId] = useState<number>(3);
  const [draggingBandId, setDraggingBandId] = useState<number | null>(null);
  const [meterLevel, setMeterLevel] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const eqRef = useRef(eq);
  const selectedBandIdRef = useRef(selectedBandId);
  const draggingBandIdRef = useRef(draggingBandId);

  useEffect(() => {
    eqRef.current = eq;
  }, [eq]);
  useEffect(() => {
    selectedBandIdRef.current = selectedBandId;
  }, [selectedBandId]);
  useEffect(() => {
    draggingBandIdRef.current = draggingBandId;
  }, [draggingBandId]);

  const selectedBand = eq.bands.find((b) => b.id === selectedBandId) ?? eq.bands[0];

  const updateBand = useCallback(
    (bandId: number, patch: Partial<EqBand>) => {
      onChangeEq({
        ...eqRef.current,
        bands: eqRef.current.bands.map((b) => (b.id === bandId ? { ...b, ...patch } : b)),
      });
    },
    [onChangeEq],
  );

  // Plot padding inside canvas
  const PAD_L = 42;
  const PAD_R = 42;
  const PAD_T = 18;
  const PAD_B = 28;

  const getBandCoords = useCallback(
    (band: EqBand, width: number, height: number) => {
      const plotW = Math.max(10, width - PAD_L - PAD_R);
      const plotH = Math.max(10, height - PAD_T - PAD_B);
      const x = PAD_L + freqToNorm(band.freq) * plotW;
      const y = PAD_T + dbToNorm(band.gainDb) * plotH;
      return { x, y, plotW, plotH };
    },
    [],
  );

  // Canvas animation loop: grid + live FFT spectrum + smooth gradient EQ curve + 6 band nodes
  useEffect(() => {
    let rafId = 0;
    const fftBuf = new Uint8Array(new ArrayBuffer(1024));
    let frameCount = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (canvas && wrap) {
        const rect = wrap.getBoundingClientRect();
        const width = Math.max(260, Math.floor(rect.width));
        const height = Math.max(200, Math.floor(rect.height));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
          canvas.width = Math.floor(width * dpr);
          canvas.height = Math.floor(height * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          const isDark = theme === 'dark';
          const plotW = Math.max(10, width - PAD_L - PAD_R);
          const plotH = Math.max(10, height - PAD_T - PAD_B);
          const zeroY = PAD_T + dbToNorm(0) * plotH;
          const currentEq = eqRef.current;

          // Background
          ctx.fillStyle = isDark ? '#0b0e14' : '#f4f7fb';
          ctx.fillRect(0, 0, width, height);

          // Subtle radial ambient glow
          const bgGlow = ctx.createRadialGradient(
            width * 0.5,
            zeroY,
            10,
            width * 0.5,
            zeroY,
            width * 0.55,
          );
          bgGlow.addColorStop(0, isDark ? 'rgba(34, 211, 238, 0.06)' : 'rgba(6, 182, 212, 0.08)');
          bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = bgGlow;
          ctx.fillRect(PAD_L, PAD_T, plotW, plotH);

          // Gridlines — vertical frequency
          ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.11)' : 'rgba(15, 23, 42, 0.09)';
          ctx.lineWidth = 1;
          ctx.font = '500 10px Inter, system-ui, sans-serif';
          ctx.fillStyle = isDark ? '#7c879d' : '#64748b';
          ctx.textAlign = 'center';

          for (const f of FREQ_TICKS) {
            const x = PAD_L + freqToNorm(f) * plotW;
            ctx.beginPath();
            ctx.moveTo(x, PAD_T);
            ctx.lineTo(x, PAD_T + plotH);
            ctx.stroke();
            ctx.fillText(formatFreqLabel(f), x, height - 9);
          }

          // Gridlines — horizontal dB
          for (const db of DB_TICKS) {
            const y = PAD_T + dbToNorm(db) * plotH;
            ctx.strokeStyle =
              db === 0
                ? isDark
                  ? 'rgba(226, 232, 240, 0.3)'
                  : 'rgba(15, 23, 42, 0.25)'
                : isDark
                  ? 'rgba(148, 163, 184, 0.11)'
                  : 'rgba(15, 23, 42, 0.09)';
            ctx.beginPath();
            ctx.moveTo(PAD_L, y);
            ctx.lineTo(PAD_L + plotW, y);
            ctx.stroke();

            ctx.textAlign = 'right';
            ctx.fillStyle = db === 0 ? (isDark ? '#cbd5e1' : '#334155') : isDark ? '#7c879d' : '#64748b';
            ctx.fillText(db > 0 ? `+${db}` : `${db}`, PAD_L - 8, y + 3);
          }

          // Right spectrum dB labels
          const specLabels = ['0', '-24', '-48', '-72', '-96'];
          ctx.textAlign = 'left';
          ctx.fillStyle = isDark ? '#64748b' : '#94a3b8';
          specLabels.forEach((lbl, idx) => {
            const y = PAD_T + (idx / (specLabels.length - 1)) * plotH;
            ctx.fillText(lbl, PAD_L + plotW + 8, y + 3);
          });

          // Live FFT Spectrum Analyzer behind curve
          if (currentEq.liveAnalyzer) {
            const hasLive = engine.getSpectrumBytes(analyserTarget, fftBuf);
            ctx.save();
            ctx.beginPath();
            ctx.rect(PAD_L, PAD_T, plotW, plotH);
            ctx.clip();

            ctx.beginPath();
            const steps = Math.min(180, Math.floor(plotW / 3));
            for (let i = 0; i <= steps; i += 1) {
              const norm = i / steps;
              const freq = normToFreq(norm);
              const x = PAD_L + norm * plotW;
              let magNorm = 0;
              if (hasLive) {
                const bin = Math.min(
                  fftBuf.length - 1,
                  Math.max(1, Math.round((freq / 24000) * fftBuf.length)),
                );
                magNorm = fftBuf[bin] / 255;
              } else {
                // Gentle idle floor trace so analyzer axis is visually readable
                const t = performance.now() * 0.0008;
                magNorm =
                  0.12 +
                  0.08 * Math.sin(norm * 14 + t) +
                  0.04 * Math.cos(norm * 31 - t * 1.3);
                magNorm *= Math.max(0.15, 1 - norm * 0.55);
              }
              const y = PAD_T + plotH - magNorm * plotH * 0.92;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }

            ctx.strokeStyle = isDark
              ? 'rgba(148, 163, 184, 0.38)'
              : 'rgba(51, 65, 85, 0.28)';
            ctx.lineWidth = 1.1;
            ctx.stroke();

            ctx.lineTo(PAD_L + plotW, PAD_T + plotH);
            ctx.lineTo(PAD_L, PAD_T + plotH);
            ctx.closePath();
            const specFill = ctx.createLinearGradient(0, PAD_T, 0, PAD_T + plotH);
            specFill.addColorStop(0, isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(14, 165, 233, 0.15)');
            specFill.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
            ctx.fillStyle = specFill;
            ctx.fill();
            ctx.restore();
          }

          // Composite EQ Response Curve
          ctx.save();
          ctx.beginPath();
          ctx.rect(PAD_L, PAD_T, plotW, plotH);
          ctx.clip();

          const curvePoints: { x: number; y: number }[] = [];
          const samples = Math.min(260, Math.max(120, Math.floor(plotW / 2)));
          for (let i = 0; i <= samples; i += 1) {
            const norm = i / samples;
            const freq = normToFreq(norm);
            const db = evaluateProEqResponseDb(currentEq, freq);
            const x = PAD_L + norm * plotW;
            const y = PAD_T + dbToNorm(db) * plotH;
            curvePoints.push({ x, y });
          }

          // Gradient fill between curve and 0 dB line
          ctx.beginPath();
          curvePoints.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.lineTo(PAD_L + plotW, zeroY);
          ctx.lineTo(PAD_L, zeroY);
          ctx.closePath();

          const curveGrad = ctx.createLinearGradient(PAD_L, 0, PAD_L + plotW, 0);
          if (currentEq.enabled) {
            curveGrad.addColorStop(0, 'rgba(168, 85, 247, 0.34)');
            curveGrad.addColorStop(0.35, 'rgba(59, 130, 246, 0.36)');
            curveGrad.addColorStop(0.68, 'rgba(34, 211, 238, 0.34)');
            curveGrad.addColorStop(1, 'rgba(168, 85, 247, 0.34)');
          } else {
            curveGrad.addColorStop(0, 'rgba(148, 163, 184, 0.14)');
            curveGrad.addColorStop(1, 'rgba(148, 163, 184, 0.14)');
          }
          ctx.fillStyle = curveGrad;
          ctx.fill();

          // Stroke the EQ response line
          ctx.beginPath();
          curvePoints.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.strokeStyle = currentEq.enabled
            ? isDark
              ? '#38bdf8'
              : '#0284c7'
            : 'rgba(148, 163, 184, 0.5)';
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.restore();

          // 6 Draggable Band Nodes
          for (const band of currentEq.bands) {
            const { x, y } = getBandCoords(band, width, height);
            const isSelected = band.id === selectedBandIdRef.current;
            const isDragging = band.id === draggingBandIdRef.current;
            const radius = isSelected || isDragging ? 13 : 11;

            if (isSelected && currentEq.enabled && band.enabled) {
              ctx.beginPath();
              ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
              ctx.fill();
            }

            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fillStyle = !currentEq.enabled || !band.enabled
              ? isDark
                ? '#262b38'
                : '#cbd5e1'
              : isSelected
                ? '#06b6d4'
                : '#3b82f6';
            ctx.fill();

            ctx.lineWidth = isSelected ? 2 : 1.5;
            ctx.strokeStyle = isSelected ? '#ffffff' : isDark ? '#bae6fd' : '#ffffff';
            ctx.stroke();

            ctx.fillStyle = !currentEq.enabled || !band.enabled
              ? isDark
                ? '#94a3b8'
                : '#475569'
              : '#ffffff';
            ctx.font = '700 10.5px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(band.id), x, y + 0.5);
          }

          ctx.restore();
        }
      }

      frameCount += 1;
      if (frameCount % 4 === 0) {
        const lvl = engine.getMasterLevel();
        setMeterLevel(lvl);
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [analyserTarget, engine, getBandCoords, theme]);

  // Pointer drag handlers for the 6 band nodes
  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // Find closest band node within 24px (48px touch diameter)
    let hitBand: EqBand | null = null;
    let bestDist = 26;
    for (const band of eq.bands) {
      const { x, y } = getBandCoords(band, rect.width, rect.height);
      const dist = Math.hypot(px - x, py - y);
      if (dist <= bestDist) {
        bestDist = dist;
        hitBand = band;
      }
    }

    if (hitBand) {
      setSelectedBandId(hitBand.id);
      setDraggingBandId(hitBand.id);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (draggingBandId === null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const plotW = Math.max(10, rect.width - PAD_L - PAD_R);
    const plotH = Math.max(10, rect.height - PAD_T - PAD_B);
    const normX = (e.clientX - rect.left - PAD_L) / plotW;
    const normY = (e.clientY - rect.top - PAD_T) / plotH;

    updateBand(draggingBandId, {
      enabled: true,
      freq: normToFreq(normX),
      gainDb: normToDb(normY),
    });
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (draggingBandId !== null) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDraggingBandId(null);
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    if (!selectedBand) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    const nextQ = Number(Math.max(0.2, Math.min(12, selectedBand.q + delta)).toFixed(2));
    updateBand(selectedBand.id, { q: nextQ });
  };

  const meterPct = Math.round(Math.min(100, meterLevel * 100));
  const meterDb = meterLevel > 0.001 ? `${(20 * Math.log10(meterLevel)).toFixed(1)} dB` : '-∞ dB';

  return (
    <section id="pro-eq-editor" className="pro-eq-modal" aria-label="Pro EQ Editor">
      {/* Header */}
      <header className="pro-eq-header">
        <div className="pro-eq-title-group">
          <span className="pro-eq-logo-badge">
            <Sliders size={14} />
          </span>
          <h2 className="pro-eq-title">Pro EQ</h2>

          <div className="pro-eq-target-toggle" role="tablist" aria-label="EQ target">
            <button
              id="pro-eq-target-track"
              type="button"
              className={`pro-eq-seg-btn ${targetMode === 'track' ? 'active' : ''}`}
              onClick={() => onChangeTargetMode('track')}
            >
              {targetLabel}
            </button>
            <button
              id="pro-eq-target-master"
              type="button"
              className={`pro-eq-seg-btn ${targetMode === 'master' ? 'active' : ''}`}
              onClick={() => onChangeTargetMode('master')}
            >
              Master
            </button>
          </div>

          <select
            id="pro-eq-preset-select"
            className="pro-eq-select"
            value={eq.preset}
            aria-label="EQ Preset"
            onChange={(e) => {
              const preset = e.target.value as EqPresetId;
              onChangeEq(applyEqPreset(eq, preset));
            }}
          >
            {(Object.keys(EQ_PRESET_LABELS) as EqPresetId[]).map((pid) => (
              <option key={pid} value={pid}>
                {EQ_PRESET_LABELS[pid]}
              </option>
            ))}
          </select>
        </div>

        <div className="pro-eq-header-actions">
          <div className="pro-eq-ms-group" role="group" aria-label="Stereo processing mode">
            {(['mid', 'stereo', 'side'] as EqMidSideMode[]).map((m) => (
              <button
                key={m}
                id={`pro-eq-mode-${m}`}
                type="button"
                className={`pro-eq-seg-btn ${eq.mode === m ? 'active' : ''}`}
                onClick={() => onChangeEq({ ...eq, mode: m })}
              >
                {m.charAt(0).toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>

          <button
            id="pro-eq-gain-match"
            type="button"
            className={`pro-eq-pill-btn ${eq.gainMatch ? 'active' : ''}`}
            onClick={() => onChangeEq({ ...eq, gainMatch: !eq.gainMatch })}
          >
            Gain Match
          </button>

          <button
            id="pro-eq-reset-btn"
            type="button"
            className="pro-eq-icon-btn"
            title="Reset flat"
            aria-label="Reset EQ"
            onClick={() => onChangeEq(applyEqPreset(eq, 'reset'))}
          >
            <RotateCcw size={14} />
          </button>

          <button
            id="pro-eq-bypass-btn"
            type="button"
            className={`pro-eq-power-btn ${eq.enabled ? 'on' : 'off'}`}
            title={eq.enabled ? 'Bypass Pro EQ' : 'Enable Pro EQ'}
            aria-label="Toggle Pro EQ Bypass"
            aria-pressed={eq.enabled}
            onClick={() => onChangeEq({ ...eq, enabled: !eq.enabled })}
          >
            <Power size={15} />
          </button>

          <button
            id="pro-eq-close-btn"
            type="button"
            className="pro-eq-icon-btn"
            title="Close Pro EQ"
            aria-label="Close Pro EQ"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
      </header>

      {/* Interactive Canvas Spectrum & Curve */}
      <div className="pro-eq-canvas-wrap" ref={wrapRef}>
        <canvas
          id="pro-eq-canvas"
          ref={canvasRef}
          className="pro-eq-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        />
      </div>

      {/* Bottom Control Strip */}
      <div className="pro-eq-bottom-strip">
        {/* Left Input Meter + Limiter */}
        <div className="pro-eq-meter-col">
          <span className="pro-eq-meter-readout mono">{meterDb}</span>
          <div className="pro-eq-meter-track" aria-hidden="true">
            <div className="pro-eq-meter-fill" style={{ height: `${meterPct}%` }} />
          </div>
          <span className="pro-eq-meter-label">IN</span>
        </div>

        {/* Center Band Toggles + Selected Band Controls + Dynamics */}
        <div className="pro-eq-controls-center">
          {/* Row 1: Band 1..6 enable toggles + Live toggle */}
          <div className="pro-eq-band-tabs">
            {eq.bands.map((band) => {
              const active = band.id === selectedBandId;
              return (
                <div
                  key={band.id}
                  className={`pro-eq-band-chip ${active ? 'selected' : ''} ${band.enabled ? 'enabled' : ''}`}
                >
                  <button
                    id={`pro-eq-band-toggle-${band.id}`}
                    type="button"
                    className={`pro-eq-mini-switch ${band.enabled ? 'on' : ''}`}
                    aria-label={`Toggle Band ${band.id}`}
                    aria-pressed={band.enabled}
                    onClick={() => updateBand(band.id, { enabled: !band.enabled })}
                  />
                  <button
                    id={`pro-eq-band-select-${band.id}`}
                    type="button"
                    className="pro-eq-band-label-btn"
                    onClick={() => setSelectedBandId(band.id)}
                  >
                    Band {band.id}
                  </button>
                </div>
              );
            })}

            <button
              id="pro-eq-live-toggle"
              type="button"
              className={`pro-eq-pill-btn ${eq.liveAnalyzer ? 'active' : ''}`}
              onClick={() => onChangeEq({ ...eq, liveAnalyzer: !eq.liveAnalyzer })}
            >
              Live
            </button>
          </div>

          {/* Row 2: Selected Band Parameters + Dynamics */}
          <div className="pro-eq-params-grid">
            <div className="pro-eq-band-params">
              <div className="pro-eq-param-field">
                <label htmlFor="pro-eq-filter-type">Filter Type</label>
                <select
                  id="pro-eq-filter-type"
                  className="pro-eq-select compact"
                  value={selectedBand.type}
                  onChange={(e) =>
                    updateBand(selectedBand.id, { type: e.target.value as EqFilterType })
                  }
                >
                  {FILTER_TYPES.map((ft) => (
                    <option key={ft.id} value={ft.id}>
                      {ft.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pro-eq-param-field">
                <div className="pro-eq-param-head">
                  <label htmlFor="pro-eq-freq-slider">Frequency</label>
                  <span className="mono">{formatFreqLabel(selectedBand.freq)} Hz</span>
                </div>
                <input
                  id="pro-eq-freq-slider"
                  type="range"
                  min={0}
                  max={1000}
                  value={Math.round(freqToNorm(selectedBand.freq) * 1000)}
                  onChange={(e) =>
                    updateBand(selectedBand.id, {
                      freq: normToFreq(Number(e.target.value) / 1000),
                    })
                  }
                  className="audio-range"
                />
              </div>

              <div className="pro-eq-param-field">
                <div className="pro-eq-param-head">
                  <label htmlFor="pro-eq-gain-slider">Gain</label>
                  <span className="mono">
                    {selectedBand.gainDb >= 0 ? '+' : ''}
                    {selectedBand.gainDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  id="pro-eq-gain-slider"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.1}
                  value={selectedBand.gainDb}
                  onChange={(e) =>
                    updateBand(selectedBand.id, { gainDb: Number(e.target.value) })
                  }
                  className="audio-range"
                />
              </div>

              <div className="pro-eq-param-field">
                <div className="pro-eq-param-head">
                  <label htmlFor="pro-eq-q-slider">Width / Q</label>
                  <span className="mono">{selectedBand.q.toFixed(2)}</span>
                </div>
                <input
                  id="pro-eq-q-slider"
                  type="range"
                  min={0.2}
                  max={12}
                  step={0.05}
                  value={selectedBand.q}
                  onChange={(e) => updateBand(selectedBand.id, { q: Number(e.target.value) })}
                  className="audio-range"
                />
              </div>
            </div>

            {/* Dynamics section */}
            <div className="pro-eq-dynamics-box">
              <div className="pro-eq-dynamics-head">
                <button
                  id="pro-eq-dynamics-toggle"
                  type="button"
                  className={`pro-eq-pill-btn ${eq.dynamicsEnabled ? 'active' : ''}`}
                  onClick={() => onChangeEq({ ...eq, dynamicsEnabled: !eq.dynamicsEnabled })}
                >
                  Dynamics {eq.dynamicsEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="pro-eq-dynamics-grid">
                <div className="pro-eq-param-field">
                  <div className="pro-eq-param-head">
                    <span>Threshold</span>
                    <span className="mono">{eq.dynamicsThreshold} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-48}
                    max={0}
                    step={1}
                    value={eq.dynamicsThreshold}
                    onChange={(e) =>
                      onChangeEq({ ...eq, dynamicsThreshold: Number(e.target.value) })
                    }
                    className="audio-range"
                  />
                </div>
                <div className="pro-eq-param-field">
                  <div className="pro-eq-param-head">
                    <span>Ratio</span>
                    <span className="mono">{eq.dynamicsRatio.toFixed(1)}:1</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={0.5}
                    value={eq.dynamicsRatio}
                    onChange={(e) => onChangeEq({ ...eq, dynamicsRatio: Number(e.target.value) })}
                    className="audio-range"
                  />
                </div>
                <div className="pro-eq-param-field">
                  <div className="pro-eq-param-head">
                    <span>Attack</span>
                    <span className="mono">{Math.round(eq.dynamicsAttack * 1000)} ms</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={200}
                    step={1}
                    value={Math.round(eq.dynamicsAttack * 1000)}
                    onChange={(e) =>
                      onChangeEq({ ...eq, dynamicsAttack: Number(e.target.value) / 1000 })
                    }
                    className="audio-range"
                  />
                </div>
                <div className="pro-eq-param-field">
                  <div className="pro-eq-param-head">
                    <span>Release</span>
                    <span className="mono">{Math.round(eq.dynamicsRelease * 1000)} ms</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={1000}
                    step={10}
                    value={Math.round(eq.dynamicsRelease * 1000)}
                    onChange={(e) =>
                      onChangeEq({ ...eq, dynamicsRelease: Number(e.target.value) / 1000 })
                    }
                    className="audio-range"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Row 3: Bottom Utility Strip (Bass Comp, Mono Freq, Stereo Width, HF Comp, Limiter) */}
          <div className="pro-eq-utility-strip">
            <div className="pro-eq-util-card">
              <button
                type="button"
                className={`pro-eq-util-toggle ${eq.bassCompEnabled ? 'active' : ''}`}
                onClick={() => onChangeEq({ ...eq, bassCompEnabled: !eq.bassCompEnabled })}
              >
                Bass Comp
              </button>
              <span className="mono">{eq.bassCompFreq}Hz</span>
              <input
                type="range"
                min={40}
                max={300}
                value={eq.bassCompFreq}
                onChange={(e) => onChangeEq({ ...eq, bassCompFreq: Number(e.target.value) })}
                className="audio-range compact"
                aria-label="Bass Comp Frequency"
              />
              <span className="mono">{eq.bassCompAmount}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={eq.bassCompAmount}
                onChange={(e) => onChangeEq({ ...eq, bassCompAmount: Number(e.target.value) })}
                className="audio-range compact"
                aria-label="Bass Comp Amount"
              />
            </div>

            <div className="pro-eq-util-card">
              <span className="pro-eq-util-label">Mono Freq</span>
              <input
                type="range"
                min={0}
                max={400}
                value={eq.monoFreq}
                onChange={(e) => onChangeEq({ ...eq, monoFreq: Number(e.target.value) })}
                className="audio-range compact"
                aria-label="Mono Frequency"
              />
              <span className="mono">{eq.monoFreq}Hz</span>
            </div>

            <div className="pro-eq-util-card">
              <span className="pro-eq-util-label">Stereo Width</span>
              <input
                type="range"
                min={0}
                max={200}
                value={eq.stereoWidth}
                onChange={(e) => onChangeEq({ ...eq, stereoWidth: Number(e.target.value) })}
                className="audio-range compact"
                aria-label="Stereo Width"
              />
              <span className="mono">{eq.stereoWidth}%</span>
            </div>

            <div className="pro-eq-util-card">
              <button
                type="button"
                className={`pro-eq-util-toggle ${eq.hfCompEnabled ? 'active' : ''}`}
                onClick={() => onChangeEq({ ...eq, hfCompEnabled: !eq.hfCompEnabled })}
              >
                HF Comp
              </button>
              <span className="mono">{(eq.hfCompFreq / 1000).toFixed(1)}kHz</span>
              <input
                type="range"
                min={2000}
                max={16000}
                step={100}
                value={eq.hfCompFreq}
                onChange={(e) => onChangeEq({ ...eq, hfCompFreq: Number(e.target.value) })}
                className="audio-range compact"
                aria-label="HF Comp Frequency"
              />
              <span className="mono">{eq.hfCompAmount}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={eq.hfCompAmount}
                onChange={(e) => onChangeEq({ ...eq, hfCompAmount: Number(e.target.value) })}
                className="audio-range compact"
                aria-label="HF Comp Amount"
              />
            </div>

            <button
              id="pro-eq-limiter-toggle"
              type="button"
              className={`pro-eq-pill-btn ${eq.limiterEnabled ? 'active' : ''}`}
              onClick={() => onChangeEq({ ...eq, limiterEnabled: !eq.limiterEnabled })}
            >
              Limiter {eq.limiterEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Right Output Meter */}
        <div className="pro-eq-meter-col">
          <span className="pro-eq-meter-readout mono">{meterDb}</span>
          <div className="pro-eq-meter-track" aria-hidden="true">
            <div className="pro-eq-meter-fill out" style={{ height: `${meterPct}%` }} />
          </div>
          <span className="pro-eq-meter-label">OUT</span>
        </div>
      </div>
    </section>
  );
}
