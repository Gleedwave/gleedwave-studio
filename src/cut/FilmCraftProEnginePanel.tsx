import type { RefObject } from 'react';
import {
  Activity,
  Cpu,
  PanelRightClose,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import { ColorWheel } from './ColorWheel';
import {
  DEFAULT_COLOR_GRADE,
  type ClipColorGrade,
  type ScopeMode,
  type VideoClip,
} from './types';
import type { CutWasmState } from './wasmCutBridge';

interface FilmCraftProEnginePanelProps {
  width: number;
  scopeCanvasRef: RefObject<HTMLCanvasElement | null>;
  scopeMode: ScopeMode;
  onChangeScopeMode: (mode: ScopeMode) => void;
  targetV1: VideoClip | null;
  cutWasmState: CutWasmState;
  masterAudioLevel: number; // 0..1
  rightPanelTab: 'filmcraft' | 'inspector';
  onChangeRightPanelTab: (tab: 'filmcraft' | 'inspector') => void;
  onToggleCollapse: () => void;
  onPatchV1Color: (id: string, colorPatch: Partial<ClipColorGrade>) => void;
  onResetGrade: () => void;
  onOpenColorPage: () => void;
}

/**
 * Right "FILMCRAFT PRO ENGINE" panel for /cut:
 *  - Live Broadcast Scopes (Vectorscope / Parade / Waveform) + Audio Master Level
 *  - 4 Color Grading Wheels: Lift, Gamma, Gain, Saturation
 *  - WASM-Accelerated badge powered by headless FilmCraft WASM
 */
export function FilmCraftProEnginePanel({
  width,
  scopeCanvasRef,
  scopeMode,
  onChangeScopeMode,
  targetV1,
  cutWasmState,
  masterAudioLevel,
  rightPanelTab,
  onChangeRightPanelTab,
  onToggleCollapse,
  onPatchV1Color,
  onResetGrade,
  onOpenColorPage,
}: FilmCraftProEnginePanelProps) {
  const grade = targetV1?.color ?? DEFAULT_COLOR_GRADE;
  const satPct = Math.round(grade.saturation);
  const satAngle = Math.max(-135, Math.min(135, ((satPct - 100) / 100) * 135));

  const levelL = Math.min(100, Math.round(masterAudioLevel * 100));
  const levelR = Math.min(100, Math.round(masterAudioLevel * 94));
  const dbText =
    masterAudioLevel > 0.004
      ? `${(20 * Math.log10(masterAudioLevel)).toFixed(1)} dB`
      : '-∞ dB';

  const patchTarget = (patch: Partial<ClipColorGrade>) => {
    if (!targetV1) return;
    onPatchV1Color(targetV1.id, patch);
  };

  return (
    <aside
      id="cut-filmcraft-engine-panel"
      className="gw-pro-engine-panel"
      style={{ width }}
      aria-label="FilmCraft Pro Engine Panel"
    >
      {/* Header */}
      <div className="gw-engine-head">
        <div className="gw-engine-title-block">
          <div className="gw-engine-kicker">
            <Cpu size={12} color="#38bdf8" />
            <span>FILMCRAFT PRO ENGINE</span>
          </div>
          <span
            id="cut-wasm-accel-badge"
            className="gw-wasm-accel-badge"
            title={
              cutWasmState.engine === 'wasm'
                ? `FilmCraft Rust WASM v${cutWasmState.version} loaded from ${cutWasmState.source.toUpperCase()}`
                : 'FilmCraft WASM engine warming up'
            }
          >
            <Activity size={10} />
            <span>
              {cutWasmState.engine === 'wasm' ? 'WASM-Accelerated' : 'WASM Engine Ready'}
            </span>
          </span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <div className="gw-engine-tabs" role="tablist" aria-label="Right Panel Mode">
            <button
              id="cut-right-tab-filmcraft"
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'filmcraft'}
              className={`gw-engine-tab-btn ${rightPanelTab === 'filmcraft' ? 'active' : ''}`}
              onClick={() => onChangeRightPanelTab('filmcraft')}
            >
              Pro
            </button>
            <button
              id="cut-right-tab-inspector"
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'inspector'}
              className={`gw-engine-tab-btn ${rightPanelTab === 'inspector' ? 'active' : ''}`}
              onClick={() => onChangeRightPanelTab('inspector')}
            >
              Inspector
            </button>
          </div>
          <button
            id="cut-right-collapse-btn"
            type="button"
            className="gw-hdr-icon-btn"
            title="Collapse right panel"
            aria-label="Collapse right panel"
            onClick={onToggleCollapse}
          >
            <PanelRightClose size={13} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="gw-engine-body">
        {/* 1. Live Broadcast Scopes + Audio Master Level */}
        <section className="gw-engine-card enabled" aria-label="Live Broadcast Scopes">
          <div className="gw-engine-card-head">
            <span className="gw-engine-card-title">
              <Activity size={13} color="#38bdf8" />
              <span>Live Broadcast Scopes</span>
            </span>
            <div className="gw-scope-pills" role="group" aria-label="Scope Type">
              {(
                [
                  ['vectorscope', 'Vec'],
                  ['parade', 'Parade'],
                  ['waveform', 'Wave'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  id={`cut-pro-scope-${id}`}
                  type="button"
                  className={`gw-scope-pill ${scopeMode === id ? 'active' : ''}`}
                  onClick={() => onChangeScopeMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="gw-scope-box">
            <canvas
              ref={scopeCanvasRef}
              id="cut-pro-scope-canvas"
              width={296}
              height={118}
              className="gw-scope-canvas"
            />
          </div>

          {/* Audio Master Level */}
          <div className="gw-stereo-meter" aria-label="Audio Master Level">
            <div className="gw-engine-card-head" style={{ marginTop: 2 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  color: 'var(--gwp-ink-sec)',
                }}
              >
                <Volume2 size={11} color="#10b981" />
                Audio Master Level
              </span>
              <span className="mono" style={{ fontSize: '0.63rem', color: 'var(--gwp-accent)' }}>
                {dbText}
              </span>
            </div>
            <div className="gw-meter-row">
              <span>L</span>
              <div className="gw-meter-track">
                <div className="gw-meter-fill" style={{ width: `${Math.max(4, levelL)}%` }} />
              </div>
              <span>{levelL}%</span>
            </div>
            <div className="gw-meter-row">
              <span>R</span>
              <div className="gw-meter-track">
                <div className="gw-meter-fill" style={{ width: `${Math.max(4, levelR)}%` }} />
              </div>
              <span>{levelR}%</span>
            </div>
          </div>
        </section>

        {/* 2. 4 Color Grading Wheels: Lift, Gamma, Gain, Saturation */}
        <section className="gw-engine-card" aria-label="Color Grading Wheels">
          <div className="gw-engine-card-head">
            <span className="gw-engine-card-title">
              <SlidersHorizontal size={13} color="#a78bfa" />
              <span>Color Grading Wheels</span>
            </span>
            <div style={{ display: 'inline-flex', gap: 4 }}>
              <button
                id="cut-pro-reset-grade-btn"
                type="button"
                className="gw-mini-pill-btn"
                onClick={onResetGrade}
                disabled={!targetV1}
                title="Reset all 4 color grading wheels"
              >
                <RotateCcw size={10} />
                <span>Reset</span>
              </button>
              <button
                id="cut-pro-full-color-btn"
                type="button"
                className="gw-mini-pill-btn primary"
                onClick={onOpenColorPage}
                title="Open full Color Grading suite"
              >
                Full Color
              </button>
            </div>
          </div>

          <div className="gw-wheels-grid">
            <ColorWheel
              id="cut-pro-wheel-lift"
              label="Lift"
              value={grade.lift}
              onChange={(lift) => patchTarget({ lift })}
            />
            <ColorWheel
              id="cut-pro-wheel-gamma"
              label="Gamma"
              value={grade.gamma}
              onChange={(gamma) => patchTarget({ gamma })}
            />
            <ColorWheel
              id="cut-pro-wheel-gain"
              label="Gain"
              value={grade.gain}
              onChange={(gain) => patchTarget({ gain })}
            />

            {/* 4th Wheel: Interactive Saturation Wheel */}
            <div className="gw-sat-wheel-card" id="cut-pro-wheel-saturation">
              <div className="cut-wheel-header">
                <span className="cut-wheel-title">Saturation</span>
                <button
                  id="cut-pro-wheel-saturation-reset"
                  type="button"
                  className="cut-micro-btn"
                  title="Reset Saturation"
                  onClick={() => patchTarget({ saturation: 100, vibrance: 0 })}
                >
                  <RotateCcw size={11} />
                </button>
              </div>

              <div className="gw-sat-ring-wrap" aria-label={`Saturation ${satPct}%`}>
                <svg viewBox="0 0 84 84" width="82" height="82" aria-hidden="true">
                  <defs>
                    <linearGradient id="gwSatGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#38bdf8" />
                      <stop offset="50%" stopColor="#a855f7" />
                      <stop offset="100%" stopColor="#f59e0b" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="42"
                    cy="42"
                    r="34"
                    fill="rgba(15,23,42,0.45)"
                    stroke="rgba(148,163,184,0.22)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="42"
                    cy="42"
                    r="34"
                    fill="none"
                    stroke="url(#gwSatGrad)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(12, Math.min(213, (satPct / 200) * 213))} 214`}
                    transform="rotate(-90 42 42)"
                  />
                  <g transform={`rotate(${satAngle} 42 42)`}>
                    <line
                      x1="42"
                      y1="42"
                      x2="42"
                      y2="13"
                      stroke="#ffffff"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <circle cx="42" cy="14" r="3.5" fill="#38bdf8" />
                  </g>
                </svg>
                <span
                  className="gw-sat-ring-value"
                  style={{ position: 'absolute', bottom: 16 }}
                >
                  {satPct}%
                </span>
              </div>

              <label className="cut-wheel-luma-row">
                <span className="mono">SAT {satPct}%</span>
                <input
                  id="cut-pro-saturation-slider"
                  type="range"
                  min={0}
                  max={200}
                  step={1}
                  value={satPct}
                  onChange={(e) => patchTarget({ saturation: Number(e.target.value) })}
                  className="range-input"
                />
              </label>

              <div className="cut-wheel-rgb mono">
                <span>EXP {grade.exposure >= 0 ? `+${grade.exposure.toFixed(1)}` : grade.exposure.toFixed(1)}</span>
                <span>CON {Math.round(grade.contrast)}%</span>
              </div>
            </div>
          </div>

          {!targetV1 && (
            <p
              style={{
                margin: 0,
                fontSize: '0.68rem',
                color: 'var(--gwp-ink-muted)',
                textAlign: 'center',
              }}
            >
              Add or select a video clip on V1 to live-grade with FilmCraft WASM.
            </p>
          )}
        </section>
      </div>
    </aside>
  );
}
