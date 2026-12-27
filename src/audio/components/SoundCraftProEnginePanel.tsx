import { useState } from 'react';
import {
  Activity,
  AudioLines,
  Cpu,
  Gauge,
  Mic2,
  RotateCcw,
  Sliders,
  Sparkles,
  Waves,
} from 'lucide-react';
import {
  FX_PRESET_MAP,
  type DawTrack,
  type FxPresetId,
  type TrackFxConfig,
} from '../types';
import type { WasmDspStatus } from '../wasmDspBridge';

interface VisualKnobProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue: string;
  accent?: string;
  onChange: (next: number) => void;
}

function VisualKnob({
  id,
  label,
  value,
  min,
  max,
  step = 0.5,
  displayValue,
  accent = '#38bdf8',
  onChange,
}: VisualKnobProps) {
  const norm = Math.max(0, Math.min(1, (value - min) / Math.max(0.0001, max - min)));
  const angle = -135 + norm * 270;
  const arcLen = Math.max(4, Math.round(norm * 88));

  return (
    <div className="gw-knob-item">
      <div className="gw-knob-dial" title={`${label}: ${displayValue}`}>
        <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
          <circle
            cx="24"
            cy="24"
            r="18"
            fill="rgba(15, 23, 42, 0.35)"
            stroke="rgba(148, 163, 184, 0.24)"
            strokeWidth="3.5"
          />
          <circle
            cx="24"
            cy="24"
            r="18"
            fill="none"
            stroke={accent}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} 120`}
            transform="rotate(135 24 24)"
          />
          <g transform={`rotate(${angle} 24 24)`}>
            <line
              x1="24"
              y1="24"
              x2="24"
              y2="10"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="24" cy="10" r="2.2" fill={accent} />
          </g>
        </svg>
      </div>
      <span className="gw-knob-val">{displayValue}</span>
      <span className="gw-knob-label">{label}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="gw-knob-slider"
      />
    </div>
  );
}

export type LoudnessTargetId = -14 | -16 | -9;

interface SoundCraftProEnginePanelProps {
  selectedTrack: DawTrack | null;
  dspStatus: WasmDspStatus;
  masterVolumeDb: number;
  masterLevel: number; // 0..1
  loudnessTarget: LoudnessTargetId;
  onChangeLoudnessTarget: (target: LoudnessTargetId) => void;
  onMasterVolumeChange: (db: number) => void;
  onUpdateTrackFx: (trackId: string, patch: Partial<TrackFxConfig>) => void;
  onApplyFxPreset: (trackId: string, preset: FxPresetId) => void;
}

/**
 * Right "SOUNDCRAFT PRO ENGINE" panel for /audio:
 *  - One-click cards and visual knobs for:
 *      1) Voice Denoise / Enhance
 *      2) 4-Band EQ (with mini curve preview)
 *      3) Compressor
 *      4) Reverb
 *      5) Loudness / Mastering Target (-14 LUFS)
 */
export function SoundCraftProEnginePanel({
  selectedTrack,
  dspStatus,
  masterVolumeDb,
  masterLevel,
  loudnessTarget,
  onChangeLoudnessTarget,
  onMasterVolumeChange,
  onUpdateTrackFx,
  onApplyFxPreset,
}: SoundCraftProEnginePanelProps) {
  const [voiceDenoiseOn, setVoiceDenoiseOn] = useState(true);
  const [denoiseAmt, setDenoiseAmt] = useState(62);
  const [airBoostDb, setAirBoostDb] = useState(2.0);
  const [masterLimiterOn, setMasterLimiterOn] = useState(true);

  const fx = selectedTrack?.fx ?? FX_PRESET_MAP['clean-vocal'].config;
  const trackId = selectedTrack?.id ?? null;

  const patchFx = (patch: Partial<TrackFxConfig>) => {
    if (!trackId) return;
    onUpdateTrackFx(trackId, patch);
  };

  // Compute live EQ curve points for 4-band visualization (Low, Lo-Mid, Hi-Mid, Air)
  const lowMidDb = Number(((fx.eqLowDb + fx.eqMidDb) * 0.45).toFixed(1));
  const yFromDb = (db: number) => Math.max(6, Math.min(46, 26 - db * 1.5));
  const eqPath = `M 4 ${yFromDb(fx.eqLowDb)} Q 52 ${yFromDb(fx.eqLowDb)}, 86 ${yFromDb(lowMidDb)} T 180 ${yFromDb(fx.eqMidDb)} T 268 ${yFromDb(fx.eqHighDb + airBoostDb * 0.35)}`;

  const reverbActive = fx.reverbMix > 0.02 || fx.delayMix > 0.02;
  const estLufs =
    masterLevel > 0.01
      ? Math.max(-42, Math.min(-4, loudnessTarget - (1 - masterLevel) * 14 + masterVolumeDb * 0.4))
      : loudnessTarget - 18;
  const truePeakDb =
    masterLevel > 0.01 ? Math.min(-0.2, 20 * Math.log10(masterLevel) - 0.8) : -48;

  const wasmLive = dspStatus.mode === 'wasm-worklet' || dspStatus.wasmBytes > 0;

  return (
    <aside
      id="audio-soundcraft-engine-panel"
      className="gw-pro-engine-panel"
      aria-label="SoundCraft Pro Engine Panel"
    >
      {/* Header */}
      <div className="gw-engine-head">
        <div className="gw-engine-title-block">
          <div className="gw-engine-kicker">
            <Cpu size={12} color="#38bdf8" />
            <span>SOUNDCRAFT PRO ENGINE</span>
          </div>
          <span
            id="audio-wasm-accel-badge"
            className="gw-wasm-accel-badge"
            title={
              wasmLive
                ? `SoundCraft Rust WASM AudioWorklet active (${dspStatus.pluginCount ?? 6} DSP nodes)`
                : 'SoundCraft WASM AudioWorklet engine ready'
            }
          >
            <Activity size={10} />
            <span>{wasmLive ? 'WASM-Accelerated' : 'WASM DSP Ready'}</span>
          </span>
        </div>

        <button
          id="audio-pro-reset-fx-btn"
          type="button"
          className="gw-mini-pill-btn"
          disabled={!trackId}
          onClick={() => trackId && onApplyFxPreset(trackId, 'flat')}
          title="Bypass / Reset selected track FX"
        >
          <RotateCcw size={10} />
          <span>Reset</span>
        </button>
      </div>

      {/* Track Target Strip */}
      <div
        style={{
          padding: '6px 11px',
          borderBottom: '1px solid var(--gwp-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.68rem',
          background: 'var(--gwp-panel)',
        }}
      >
        <span style={{ color: 'var(--gwp-ink-muted)', fontWeight: 700 }}>Active Channel</span>
        <span style={{ fontWeight: 800, color: 'var(--gwp-accent)' }}>
          {selectedTrack ? selectedTrack.name : 'Master Bus'}
        </span>
      </div>

      {/* DSP Cards */}
      <div className="gw-engine-body">
        {/* 1. Voice Denoise / Enhance */}
        <section
          id="audio-card-voice-denoise"
          className={`gw-engine-card ${voiceDenoiseOn ? 'enabled' : ''}`}
        >
          <div className="gw-engine-card-head">
            <span className="gw-engine-card-title">
              <Mic2 size={13} color="#14b8a6" />
              <span>Voice Denoise / Enhance</span>
            </span>
            <button
              id="audio-toggle-voice-denoise"
              type="button"
              className={`gw-engine-toggle ${voiceDenoiseOn ? 'on' : ''}`}
              onClick={() => {
                const next = !voiceDenoiseOn;
                setVoiceDenoiseOn(next);
                if (next && trackId) {
                  onApplyFxPreset(trackId, 'clean-vocal');
                }
              }}
            >
              {voiceDenoiseOn ? 'Active' : 'Off'}
            </button>
          </div>
          <div className="gw-knob-grid cols-3">
            <VisualKnob
              id="audio-knob-denoise"
              label="De-Noise"
              value={denoiseAmt}
              min={0}
              max={100}
              step={1}
              displayValue={`${denoiseAmt}%`}
              accent="#14b8a6"
              onChange={(v) => {
                setDenoiseAmt(v);
                setVoiceDenoiseOn(v > 0);
                patchFx({ eqLowDb: Number((-v * 0.06).toFixed(1)) });
              }}
            />
            <VisualKnob
              id="audio-knob-clarity"
              label="Clarity"
              value={fx.eqHighDb}
              min={-12}
              max={12}
              step={0.5}
              displayValue={`${fx.eqHighDb >= 0 ? '+' : ''}${fx.eqHighDb.toFixed(1)}dB`}
              accent="#38bdf8"
              onChange={(v) => patchFx({ eqHighDb: v })}
            />
            <VisualKnob
              id="audio-knob-warmth"
              label="Warmth"
              value={Math.round(fx.saturation * 100)}
              min={0}
              max={100}
              step={1}
              displayValue={`${Math.round(fx.saturation * 100)}%`}
              accent="#f59e0b"
              onChange={(v) => patchFx({ saturation: v / 100 })}
            />
          </div>
        </section>

        {/* 2. 4-Band EQ */}
        <section id="audio-card-eq" className="gw-engine-card enabled">
          <div className="gw-engine-card-head">
            <span className="gw-engine-card-title">
              <Sliders size={13} color="#38bdf8" />
              <span>4-Band EQ</span>
            </span>
            <span className="mono" style={{ fontSize: '0.62rem', color: 'var(--gwp-ink-muted)' }}>
              80Hz · 400Hz · 2.5k · 10k
            </span>
          </div>

          <div
            style={{
              height: 52,
              borderRadius: 8,
              border: '1px solid var(--gwp-border)',
              background: 'var(--gwp-input-bg)',
              overflow: 'hidden',
            }}
          >
            <svg viewBox="0 0 272 52" width="100%" height="52" preserveAspectRatio="none">
              <line
                x1="0"
                y1="26"
                x2="272"
                y2="26"
                stroke="rgba(148,163,184,0.22)"
                strokeDasharray="3 3"
              />
              <path d={eqPath} fill="none" stroke="#38bdf8" strokeWidth="2.2" />
            </svg>
          </div>

          <div className="gw-knob-grid">
            <VisualKnob
              id="audio-eq-low"
              label="Low"
              value={fx.eqLowDb}
              min={-12}
              max={12}
              displayValue={`${fx.eqLowDb >= 0 ? '+' : ''}${fx.eqLowDb.toFixed(0)}dB`}
              accent="#38bdf8"
              onChange={(v) => patchFx({ eqLowDb: v })}
            />
            <VisualKnob
              id="audio-eq-lomid"
              label="Lo-Mid"
              value={lowMidDb}
              min={-12}
              max={12}
              displayValue={`${lowMidDb >= 0 ? '+' : ''}${lowMidDb.toFixed(0)}dB`}
              accent="#6366f1"
              onChange={(v) => patchFx({ eqMidDb: Number((v * 0.9).toFixed(1)) })}
            />
            <VisualKnob
              id="audio-eq-himid"
              label="Hi-Mid"
              value={fx.eqMidDb}
              min={-12}
              max={12}
              displayValue={`${fx.eqMidDb >= 0 ? '+' : ''}${fx.eqMidDb.toFixed(0)}dB`}
              accent="#a855f7"
              onChange={(v) => patchFx({ eqMidDb: v })}
            />
            <VisualKnob
              id="audio-eq-air"
              label="Air"
              value={airBoostDb}
              min={-6}
              max={12}
              displayValue={`${airBoostDb >= 0 ? '+' : ''}${airBoostDb.toFixed(0)}dB`}
              accent="#14b8a6"
              onChange={(v) => {
                setAirBoostDb(v);
                patchFx({ eqHighDb: Math.max(-12, Math.min(12, v)) });
              }}
            />
          </div>
        </section>

        {/* 3. Compressor */}
        <section
          id="audio-card-compressor"
          className={`gw-engine-card ${fx.compEnabled ? 'enabled' : ''}`}
        >
          <div className="gw-engine-card-head">
            <span className="gw-engine-card-title">
              <Gauge size={13} color="#a78bfa" />
              <span>Compressor</span>
            </span>
            <button
              id="audio-toggle-comp"
              type="button"
              className={`gw-engine-toggle ${fx.compEnabled ? 'on' : ''}`}
              onClick={() => patchFx({ compEnabled: !fx.compEnabled })}
            >
              {fx.compEnabled ? 'On' : 'Bypass'}
            </button>
          </div>
          <div className="gw-knob-grid cols-2">
            <VisualKnob
              id="audio-comp-thresh"
              label="Threshold"
              value={fx.compThreshold}
              min={-40}
              max={0}
              step={1}
              displayValue={`${Math.round(fx.compThreshold)} dB`}
              accent="#a78bfa"
              onChange={(v) => patchFx({ compEnabled: true, compThreshold: v })}
            />
            <VisualKnob
              id="audio-comp-ratio"
              label="Ratio"
              value={fx.compRatio}
              min={1}
              max={12}
              step={0.5}
              displayValue={`${fx.compRatio.toFixed(1)}:1`}
              accent="#6366f1"
              onChange={(v) => patchFx({ compEnabled: true, compRatio: v })}
            />
          </div>
        </section>

        {/* 4. Reverb */}
        <section
          id="audio-card-reverb"
          className={`gw-engine-card ${reverbActive ? 'enabled' : ''}`}
        >
          <div className="gw-engine-card-head">
            <span className="gw-engine-card-title">
              <Waves size={13} color="#60a5fa" />
              <span>Reverb</span>
            </span>
            <button
              id="audio-toggle-reverb"
              type="button"
              className={`gw-engine-toggle ${reverbActive ? 'on' : ''}`}
              onClick={() =>
                patchFx({
                  reverbMix: reverbActive ? 0 : 0.24,
                  delayMix: reverbActive ? 0 : 0.08,
                })
              }
            >
              {reverbActive ? 'On' : 'Dry'}
            </button>
          </div>
          <div className="gw-knob-grid cols-2">
            <VisualKnob
              id="audio-reverb-mix"
              label="Room Mix"
              value={Math.round(fx.reverbMix * 100)}
              min={0}
              max={100}
              step={1}
              displayValue={`${Math.round(fx.reverbMix * 100)}%`}
              accent="#60a5fa"
              onChange={(v) => patchFx({ reverbMix: v / 100 })}
            />
            <VisualKnob
              id="audio-reverb-space"
              label="Delay Space"
              value={Math.round(fx.delayMix * 100)}
              min={0}
              max={100}
              step={1}
              displayValue={`${Math.round(fx.delayMix * 100)}%`}
              accent="#38bdf8"
              onChange={(v) => patchFx({ delayMix: v / 100 })}
            />
          </div>
        </section>

        {/* 5. Loudness / Mastering Target (-14 LUFS) */}
        <section
          id="audio-card-mastering"
          className={`gw-engine-card ${masterLimiterOn ? 'enabled' : ''}`}
        >
          <div className="gw-engine-card-head">
            <span className="gw-engine-card-title">
              <Sparkles size={13} color="#10b981" />
              <span>Loudness / Mastering</span>
            </span>
            <button
              id="audio-toggle-master-limiter"
              type="button"
              className={`gw-engine-toggle ${masterLimiterOn ? 'on' : ''}`}
              onClick={() => setMasterLimiterOn((v) => !v)}
            >
              {loudnessTarget} LUFS
            </button>
          </div>

          <div style={{ display: 'flex', gap: 4 }}>
            {(
              [
                [-14, '-14 LUFS'],
                [-16, '-16 Pod'],
                [-9, '-9 Club'],
              ] as const
            ).map(([target, label]) => (
              <button
                key={target}
                id={`audio-lufs-target-${Math.abs(target)}`}
                type="button"
                className={`gw-scope-pill ${loudnessTarget === target ? 'active' : ''}`}
                style={{ flex: 1, height: 24 }}
                onClick={() => onChangeLoudnessTarget(target)}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 6,
              padding: '6px 8px',
              borderRadius: 8,
              background: 'var(--gwp-panel-alt)',
              border: '1px solid var(--gwp-border)',
              fontSize: '0.66rem',
            }}
          >
            <div>
              <div style={{ color: 'var(--gwp-ink-muted)', fontSize: '0.6rem' }}>Integrated</div>
              <div className="mono" style={{ fontWeight: 800, color: '#10b981' }}>
                {estLufs.toFixed(1)} LUFS
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--gwp-ink-muted)', fontSize: '0.6rem' }}>True Peak</div>
              <div className="mono" style={{ fontWeight: 800, color: 'var(--gwp-accent)' }}>
                {truePeakDb.toFixed(1)} dBTP
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.66rem',
            }}
          >
            <AudioLines size={12} color="#10b981" />
            <span style={{ color: 'var(--gwp-ink-sec)', fontWeight: 700 }}>Master</span>
            <input
              id="audio-pro-master-gain"
              type="range"
              min={-24}
              max={6}
              step={0.5}
              value={masterVolumeDb}
              aria-label="Master Output Gain"
              onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
              className="gw-knob-slider"
              style={{ flex: 1 }}
            />
            <span className="mono" style={{ minWidth: 42, textAlign: 'right' }}>
              {masterVolumeDb >= 0 ? `+${masterVolumeDb.toFixed(1)}` : masterVolumeDb.toFixed(1)} dB
            </span>
          </div>
        </section>
      </div>
    </aside>
  );
}
