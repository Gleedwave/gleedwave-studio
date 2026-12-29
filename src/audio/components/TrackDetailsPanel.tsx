import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Circle,
  GitBranch,
  Loader2,
  Plus,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  TRACK_KIND_META,
  formatShortTime,
  type AudioBus,
  type AudioClip,
  type DawTrack,
  type FadeCurveType,
  type MusicalKey,
  type TrackFxConfig,
} from '../types';
import { evaluateProEqResponseDb } from '../webAudioEngine';
import { TrackKindIcon } from './TimelineWorkspace';

export type EnhanceVoiceLoadState = 'idle' | 'loading' | 'ready' | 'fallback' | 'error';

interface TrackDetailsPanelProps {
  track: DawTrack | null;
  allTracks: DawTrack[];
  selectedClip: AudioClip | null;
  trackClips: AudioClip[];
  buses: AudioBus[];
  musicalKey: MusicalKey;
  currentTimeSec: number;
  open: boolean;
  enhanceVoiceStatus: EnhanceVoiceLoadState;
  trackStereoLevel?: { l: number; r: number };
  mixerOpen?: boolean;
  onClose: () => void;
  onChangeVolume: (volumeDb: number) => void;
  onChangePan: (pan: number) => void;
  onToggleMute: () => void;
  onToggleSolo: () => void;
  onTogglePfl: () => void;
  onChangeFx: (patch: Partial<TrackFxConfig>) => void;
  onToggleEnhanceVoice: (enabled: boolean) => void;
  onChangeSend: (busId: string, level: number) => void;
  onChangeOutputBus: (busId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onOpenProEq: () => void;
  onOpenEffectsDrawer: () => void;
  onOpenMixer: (trackId: string) => void;
}

const MINI_EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000];
const MINI_EQ_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k'];

function sliderFillStyle(value: number, min: number, max: number): React.CSSProperties {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1e-6, max - min)) * 100));
  return { '--slider-pct': `${pct.toFixed(1)}%` } as React.CSSProperties;
}

export function TrackDetailsPanel({
  track,
  allTracks,
  selectedClip,
  trackClips,
  buses,
  musicalKey,
  currentTimeSec,
  open,
  enhanceVoiceStatus,
  trackStereoLevel,
  mixerOpen,
  onClose,
  onChangeVolume,
  onChangePan,
  onToggleMute,
  onToggleSolo,
  onTogglePfl,
  onChangeFx,
  onToggleEnhanceVoice,
  onChangeSend,
  onChangeOutputBus,
  onUpdateClip,
  onOpenProEq,
  onOpenEffectsDrawer,
  onOpenMixer,
}: TrackDetailsPanelProps) {
  const [volPanOpen, setVolPanOpen] = useState(true);
  const [eqOpen, setEqOpen] = useState(true);
  const [fxOpen, setFxOpen] = useState(true);
  const [pitchWarpOpen, setPitchWarpOpen] = useState(false);
  const [compSidechainOpen, setCompSidechainOpen] = useState(false);
  const [routingOpen, setRoutingOpen] = useState(false);
  const [peakHold, setPeakHold] = useState<{ l: number; r: number }>({ l: 0, r: 0 });

  const levelL = Math.max(0, Math.min(1, trackStereoLevel?.l ?? 0));
  const levelR = Math.max(0, Math.min(1, trackStereoLevel?.r ?? 0));

  useEffect(() => {
    setPeakHold((prev) => ({
      l: levelL >= prev.l ? levelL : Math.max(0, prev.l - 0.015),
      r: levelR >= prev.r ? levelR : Math.max(0, prev.r - 0.015),
    }));
  }, [levelL, levelR]);

  const miniEqCurve = useMemo(() => {
    if (!track) return { path: '', area: '', dots: [] as { x: number; y: number; db: number }[] };
    const w = 228;
    const h = 76;
    const midY = h / 2;
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);

    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= 64; i += 1) {
      const norm = i / 64;
      const freq = Math.pow(10, minLog + norm * (maxLog - minLog));
      const db = evaluateProEqResponseDb(track.eq, freq);
      const x = norm * w;
      const y = Math.max(4, Math.min(h - 4, midY - (db / 12) * (h * 0.42)));
      pts.push({ x, y });
    }

    const path = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${path} L ${w} ${midY} L 0 ${midY} Z`;

    const dots = MINI_EQ_FREQS.map((f, idx) => {
      const db = evaluateProEqResponseDb(track.eq, f);
      const x = (idx / (MINI_EQ_FREQS.length - 1)) * (w - 16) + 8;
      const y = Math.max(6, Math.min(h - 6, midY - (db / 12) * (h * 0.42)));
      return { x, y, db };
    });

    return { path, area, dots };
  }, [track]);

  if (!open || !track) return null;

  const totalDur = trackClips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
  const previewPeaks =
    trackClips[0]?.peaks.slice(0, 32) ??
    Array.from({ length: 32 }, (_, i) => 0.2 + 0.65 * Math.abs(Math.sin(i * 0.6)));
  const panPct = Math.round(track.pan * 100);
  const panReadout =
    panPct === 0 ? '0%' : panPct < 0 ? `${Math.abs(panPct)}% L` : `${panPct}% R`;

  const activeClip =
    selectedClip && selectedClip.trackId === track.id ? selectedClip : trackClips[0] ?? null;

  const trackTypeLabel =
    TRACK_KIND_META[track.kind].typeLabel === 'Audio'
      ? 'Audio Track'
      : TRACK_KIND_META[track.kind].typeLabel === 'Instrument'
        ? 'Instrument Track'
        : `${TRACK_KIND_META[track.kind].typeLabel} Track`;

  const sidechainCandidates = allTracks.filter((t) => t.id !== track.id);
  const enhancePct = Math.round((track.fx.enhanceVoiceStrength ?? 0.75) * 100);
  const reverbPct = Math.round(track.fx.reverbMix * 100);
  const delayPct = Math.round(track.fx.delayMix * 100);
  const compPct = Math.round(track.fx.compAmount * 100);
  const chorusPct = Math.round(track.fx.chorusMix * 100);

  return (
    <>
      {/* Mobile backdrop for slide-up bottom sheet */}
      <div
        className="audio-details-mobile-backdrop"
        aria-hidden="true"
        onClick={onClose}
      />
      <aside id="audio-track-details" className="audio-details-panel" aria-label="Track Details">
        <div className="audio-details-sheet-handle" aria-hidden="true" />
        <div className="audio-details-header">
          <div className="audio-details-head-title">
            <Sliders size={14} />
            <span>Track Details</span>
          </div>
          <button
            id="audio-details-close-btn"
            type="button"
            className="audio-mini-close-btn"
            onClick={onClose}
            title="Close Track Details"
            aria-label="Close Track Details"
          >
            <X size={14} />
          </button>
        </div>

        <div className="audio-details-body">
          {/* 1. Selected Track Summary Card */}
          <div className="audio-detail-card">
            <div className="audio-detail-track-row">
              <span
                className="audio-detail-track-icon"
                style={{ color: track.color, borderColor: `${track.color}55` }}
              >
                <TrackKindIcon kind={track.kind} size={16} />
              </span>
              <div className="audio-detail-track-meta">
                <div className="audio-detail-track-name">{track.name}</div>
                <div className="audio-detail-track-sub">{trackTypeLabel}</div>
              </div>
            </div>

            <div className="audio-detail-mini-wave">
              <div className="audio-mini-wave-bars" aria-hidden="true">
                {previewPeaks.map((p, idx) => (
                  <span
                    key={idx}
                    style={{
                      height: `${Math.max(16, Math.round(p * 100))}%`,
                      backgroundColor: idx % 3 === 0 ? track.color : undefined,
                    }}
                  />
                ))}
              </div>
              <span className="mono audio-mini-wave-time">
                {formatShortTime(currentTimeSec)} / {formatShortTime(totalDur)}
              </span>
            </div>

            <div className="audio-detail-specs">
              <div>
                <span className="audio-spec-label">Sample Rate</span>
                <span className="audio-spec-val mono">
                  {(track.sampleRate / 1000).toFixed(3)} kHz
                </span>
              </div>
              <div>
                <span className="audio-spec-label">Bit Depth</span>
                <span className="audio-spec-val mono">{track.bitDepth}</span>
              </div>
            </div>
          </div>

          {/* 2. Volume & Pan (collapsible, double-click to reset) */}
          <div className="audio-detail-section">
            <button
              id="audio-details-volpan-toggle"
              type="button"
              className="audio-detail-collapse-head"
              aria-expanded={volPanOpen}
              onClick={() => setVolPanOpen((v) => !v)}
            >
              <span className="audio-detail-section-title">
                {volPanOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                Volume &amp; Pan
              </span>
            </button>

            {volPanOpen && (
              <div className="audio-detail-collapse-body">
                <div className="audio-pill-slider-row">
                  <span className="audio-pill-slider-label">Volume</span>
                  <input
                    id="audio-details-volume-slider"
                    type="range"
                    min={-48}
                    max={6}
                    step={0.1}
                    value={track.volumeDb}
                    style={sliderFillStyle(track.volumeDb, -48, 6)}
                    onChange={(e) => onChangeVolume(Number(e.target.value))}
                    onDoubleClick={() => onChangeVolume(0)}
                    title="Double-click to reset to 0.0 dB"
                    className="audio-range pill"
                    aria-label="Track Volume"
                  />
                  <span className="mono audio-pill-slider-val">
                    {track.volumeDb.toFixed(1)} dB
                  </span>
                </div>

                <div className="audio-pill-slider-row">
                  <span className="audio-pill-slider-label">Pan</span>
                  <input
                    id="audio-details-pan-slider"
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={track.pan}
                    style={sliderFillStyle(track.pan, -1, 1)}
                    onChange={(e) => onChangePan(Number(e.target.value))}
                    onDoubleClick={() => onChangePan(0)}
                    title="Double-click to reset to Center (0%)"
                    className="audio-range pill"
                    aria-label="Track Pan"
                  />
                  <span className="mono audio-pill-slider-val">{panReadout}</span>
                </div>
              </div>
            )}
          </div>

          {/* 2b. Compact Mixer Strip Summary Card */}
          <div id="audio-details-mixer-strip" className="audio-detail-section mixer-strip-card">
            <div className="audio-detail-section-row">
              <span className="audio-detail-section-title">
                <SlidersHorizontal size={12} className="accent-icon" />
                Mixer Strip
              </span>
              <button
                id="audio-details-open-mixer-btn"
                type="button"
                className={`audio-mixer-open-btn ${mixerOpen ? 'active' : ''}`}
                onClick={() => onOpenMixer(track.id)}
                title="Open full multi-channel Mixer console focused on this track"
              >
                <SlidersHorizontal size={11} />
                <span>{mixerOpen ? 'Focus Mixer' : 'Open Mixer'}</span>
              </button>
            </div>

            <div className="audio-details-mixer-grid">
              {/* Live Vertical L/R Peak Meter */}
              <div
                id="audio-details-peak-meter"
                className="audio-details-lr-meter"
                title="Live Stereo L/R Peak Meter"
                aria-label="Live stereo peak meter"
              >
                <div className="audio-details-lr-bars">
                  <div className="audio-details-lr-bar">
                    <div
                      className="audio-details-lr-fill"
                      style={{ height: `${Math.round(levelL * 100)}%` }}
                    />
                    {peakHold.l > 0.02 && (
                      <span
                        className="audio-details-lr-peak"
                        style={{ bottom: `${Math.min(98, Math.round(peakHold.l * 100))}%` }}
                      />
                    )}
                  </div>
                  <div className="audio-details-lr-bar">
                    <div
                      className="audio-details-lr-fill"
                      style={{ height: `${Math.round(levelR * 100)}%` }}
                    />
                    {peakHold.r > 0.02 && (
                      <span
                        className="audio-details-lr-peak"
                        style={{ bottom: `${Math.min(98, Math.round(peakHold.r * 100))}%` }}
                      />
                    )}
                  </div>
                </div>
                <div className="audio-details-lr-labels mono">
                  <span>L</span>
                  <span>R</span>
                </div>
              </div>

              {/* Right Controls: M / S / PFL + Quick Output Selector */}
              <div className="audio-details-mixer-controls">
                <div className="audio-details-msp-row">
                  <button
                    id="audio-details-mute-btn"
                    type="button"
                    className={`audio-details-msp-btn mute ${track.muted ? 'active' : ''}`}
                    onClick={onToggleMute}
                    aria-pressed={track.muted}
                    title="Mute Track"
                  >
                    M
                  </button>
                  <button
                    id="audio-details-solo-btn"
                    type="button"
                    className={`audio-details-msp-btn solo ${track.solo ? 'active' : ''}`}
                    onClick={onToggleSolo}
                    aria-pressed={track.solo}
                    title="Solo Track"
                  >
                    S
                  </button>
                  <button
                    id="audio-details-pfl-btn"
                    type="button"
                    className={`audio-details-msp-btn pfl ${track.pfl ? 'active' : ''}`}
                    onClick={onTogglePfl}
                    aria-pressed={Boolean(track.pfl)}
                    title="Pre-Fader Listen (PFL)"
                  >
                    PFL
                  </button>
                </div>

                <div className="audio-details-out-row">
                  <span className="audio-spec-label">Output</span>
                  <select
                    id="audio-details-quick-output"
                    className="audio-sub-select"
                    value={track.outputBusId || 'master'}
                    onChange={(e) => onChangeOutputBus(e.target.value)}
                    aria-label="Quick output bus routing"
                  >
                    <option value="master">Master</option>
                    {buses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Enhance Voice (One-Click AI Cleanup) */}
          <div id="audio-enhance-voice-card" className="audio-detail-section enhance-voice">
            <div className="audio-detail-section-row">
              <span className="audio-detail-section-title">
                <Sparkles size={13} className="accent-icon" />
                Enhance Voice
                {enhanceVoiceStatus === 'loading' && (
                  <Loader2 size={11} className="spin accent-icon" />
                )}
              </span>
              <label className="audio-toggle-switch" title="Toggle AI Voice Cleanup (RNNoise WASM)">
                <input
                  id="audio-enhance-voice-toggle"
                  type="checkbox"
                  checked={track.fx.enhanceVoiceEnabled}
                  onChange={(e) => onToggleEnhanceVoice(e.target.checked)}
                />
                <span className="audio-toggle-track" />
              </label>
            </div>

            <div className="audio-pill-slider-row">
              <span className="audio-pill-slider-label">Strength</span>
              <input
                id="audio-enhance-voice-strength"
                type="range"
                min={0}
                max={100}
                step={1}
                value={enhancePct}
                style={sliderFillStyle(enhancePct, 0, 100)}
                disabled={!track.fx.enhanceVoiceEnabled}
                onChange={(e) =>
                  onChangeFx({ enhanceVoiceStrength: Number(e.target.value) / 100 })
                }
                onDoubleClick={() => onChangeFx({ enhanceVoiceStrength: 0.75 })}
                title="Double-click to reset to 75%"
                className="audio-range pill"
                aria-label="Enhance Voice Strength"
              />
              <span className="mono audio-pill-slider-val">{enhancePct}%</span>
            </div>

            <div className="audio-enhance-voice-footer">
              <button
                id="audio-enhance-voice-bypass"
                type="button"
                className={`audio-mini-pill ${track.fx.enhanceVoiceBypass ? 'active warn' : ''}`}
                disabled={!track.fx.enhanceVoiceEnabled}
                onClick={() =>
                  onChangeFx({ enhanceVoiceBypass: !track.fx.enhanceVoiceBypass })
                }
              >
                {track.fx.enhanceVoiceBypass ? 'Before (Bypassed)' : 'After (AI Clean)'}
              </button>
              <span id="audio-enhance-voice-status" className="audio-enhance-status mono">
                {!track.fx.enhanceVoiceEnabled
                  ? 'RNNoise AI'
                  : enhanceVoiceStatus === 'loading'
                    ? 'Loading WASM…'
                    : enhanceVoiceStatus === 'ready'
                      ? 'RNNoise Active'
                      : enhanceVoiceStatus === 'fallback'
                        ? 'Spectral Clean'
                        : 'RNNoise Ready'}
              </span>
            </div>
          </div>

          {/* 4. Equalizer (collapsible mini curve) */}
          <div className="audio-detail-section">
            <div className="audio-detail-section-row">
              <button
                id="audio-details-eq-toggle"
                type="button"
                className="audio-detail-collapse-head inline"
                aria-expanded={eqOpen}
                onClick={() => setEqOpen((v) => !v)}
              >
                <span className="audio-detail-section-title">
                  {eqOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <Zap size={12} /> Equalizer
                </span>
              </button>
              <button type="button" className="audio-link-btn" onClick={onOpenProEq}>
                Pro EQ
              </button>
            </div>

            {eqOpen && (
              <button
                id="audio-details-eq-preview"
                type="button"
                className="audio-eq-mini-card"
                onClick={onOpenProEq}
                title="Click to open interactive 6-band Pro EQ Editor"
              >
                <div className="audio-eq-mini-scale mono">
                  <span>+10</span>
                  <span>0</span>
                  <span>-10</span>
                </div>
                <svg className="audio-eq-mini-svg" viewBox="0 0 228 76" aria-hidden="true">
                  <line
                    x1="0"
                    y1="38"
                    x2="228"
                    y2="38"
                    stroke="currentColor"
                    strokeOpacity="0.18"
                  />
                  <path d={miniEqCurve.area} fill="rgba(34, 211, 238, 0.16)" />
                  <path
                    d={miniEqCurve.path}
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  {miniEqCurve.dots.map((d, idx) => (
                    <circle
                      key={idx}
                      cx={d.x}
                      cy={d.y}
                      r="3"
                      fill="#22d3ee"
                      stroke="#0d0f14"
                      strokeWidth="1.2"
                    />
                  ))}
                </svg>
                <div className="audio-eq-mini-bands mono">
                  {MINI_EQ_LABELS.map((lbl, idx) => {
                    const db = miniEqCurve.dots[idx]?.db ?? 0;
                    return (
                      <div key={lbl} className="audio-eq-mini-band-col">
                        <span>{lbl}</span>
                        <em>{db >= 0 ? `+${db.toFixed(1)}` : db.toFixed(1)}</em>
                      </div>
                    );
                  })}
                </div>
              </button>
            )}
          </div>

          {/* 5. Effects (collapsible, pill sliders, Sidechain, Pitch/Warp, + Add Effect) */}
          <div className="audio-detail-section">
            <button
              id="audio-details-fx-toggle"
              type="button"
              className="audio-detail-collapse-head"
              aria-expanded={fxOpen}
              onClick={() => setFxOpen((v) => !v)}
            >
              <span className="audio-detail-section-title">
                {fxOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                Effects
              </span>
            </button>

            {fxOpen && (
              <div className="audio-detail-collapse-body">
                <div className="audio-fx-quick-row">
                  <span className="audio-fx-quick-label">
                    <Star size={12} /> Reverb
                  </span>
                  <input
                    id="audio-details-reverb-slider"
                    type="range"
                    min={0}
                    max={100}
                    value={reverbPct}
                    style={sliderFillStyle(reverbPct, 0, 100)}
                    onChange={(e) => onChangeFx({ reverbMix: Number(e.target.value) / 100 })}
                    onDoubleClick={() => onChangeFx({ reverbMix: 0 })}
                    className="audio-range pill compact"
                    aria-label="Reverb mix"
                  />
                  <span className="mono audio-fx-pct">{reverbPct}%</span>
                </div>

                <div className="audio-fx-quick-row">
                  <span className="audio-fx-quick-label">
                    <Circle size={12} /> Delay
                  </span>
                  <input
                    id="audio-details-delay-slider"
                    type="range"
                    min={0}
                    max={100}
                    value={delayPct}
                    style={sliderFillStyle(delayPct, 0, 100)}
                    onChange={(e) => onChangeFx({ delayMix: Number(e.target.value) / 100 })}
                    onDoubleClick={() => onChangeFx({ delayMix: 0 })}
                    className="audio-range pill compact"
                    aria-label="Delay mix"
                  />
                  <span className="mono audio-fx-pct">{delayPct}%</span>
                </div>

                <div className="audio-fx-quick-row">
                  <button
                    id="audio-details-comp-sc-toggle"
                    type="button"
                    className="audio-fx-quick-label clickable"
                    onClick={() => setCompSidechainOpen((v) => !v)}
                    title="Click to configure Sidechain Input"
                  >
                    <Square size={12} /> Compressor
                    {track.fx.sidechainSourceTrackId && <em className="audio-sc-badge">SC</em>}
                  </button>
                  <input
                    id="audio-details-comp-slider"
                    type="range"
                    min={0}
                    max={100}
                    value={compPct}
                    style={sliderFillStyle(compPct, 0, 100)}
                    onChange={(e) => onChangeFx({ compAmount: Number(e.target.value) / 100 })}
                    onDoubleClick={() => onChangeFx({ compAmount: 0 })}
                    className="audio-range pill compact"
                    aria-label="Compressor amount"
                  />
                  <span className="mono audio-fx-pct">{compPct}%</span>
                </div>

                {compSidechainOpen && (
                  <div className="audio-inline-subcard">
                    <div className="audio-detail-section-row">
                      <span className="audio-spec-label">Sidechain Input</span>
                      <select
                        id="audio-details-sidechain-select"
                        className="audio-sub-select"
                        value={track.fx.sidechainSourceTrackId ?? ''}
                        onChange={(e) =>
                          onChangeFx({ sidechainSourceTrackId: e.target.value || null })
                        }
                        aria-label="Compressor Sidechain Input"
                      >
                        <option value="">None</option>
                        {sidechainCandidates.map((cand) => (
                          <option key={cand.id} value={cand.id}>
                            {cand.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="audio-fx-quick-row">
                  <span className="audio-fx-quick-label">
                    <Plus size={12} /> Chorus
                  </span>
                  <input
                    id="audio-details-chorus-slider"
                    type="range"
                    min={0}
                    max={100}
                    value={chorusPct}
                    style={sliderFillStyle(chorusPct, 0, 100)}
                    onChange={(e) => onChangeFx({ chorusMix: Number(e.target.value) / 100 })}
                    onDoubleClick={() => onChangeFx({ chorusMix: 0 })}
                    className="audio-range pill compact"
                    aria-label="Chorus mix"
                  />
                  <span className="mono audio-fx-pct">{chorusPct}%</span>
                </div>

                {/* Pitch / Warp Quick Access */}
                {activeClip && (
                  <div className="audio-details-sub-accordion">
                    <button
                      id="audio-details-pitch-warp-toggle"
                      type="button"
                      className="audio-details-sub-btn"
                      aria-expanded={pitchWarpOpen}
                      onClick={() => setPitchWarpOpen((v) => !v)}
                    >
                      <span className="audio-fx-quick-label">
                        <Wand2 size={12} /> Pitch / Warp
                      </span>
                      <span className="mono audio-fx-pct">
                        {activeClip.pitchSemitones === 0
                          ? `${(activeClip.stretchRatio || 1).toFixed(2)}x`
                          : `${activeClip.pitchSemitones > 0 ? '+' : ''}${activeClip.pitchSemitones} st`}
                      </span>
                    </button>

                    {pitchWarpOpen && (
                      <div id="audio-clip-inspector" className="audio-inline-subcard">
                        <div className="audio-detail-section-row">
                          <span className="audio-spec-label">SoundTouch Warp</span>
                          <button
                            id="audio-clip-warp-toggle"
                            type="button"
                            className={`audio-mini-pill ${activeClip.warpEnabled ? 'active' : ''}`}
                            onClick={() =>
                              onUpdateClip(activeClip.id, { warpEnabled: !activeClip.warpEnabled })
                            }
                          >
                            {activeClip.warpEnabled ? 'Warp ON' : 'Warp OFF'}
                          </button>
                        </div>

                        <div className="audio-pill-slider-row">
                          <span className="audio-pill-slider-label">Stretch</span>
                          <input
                            id="audio-clip-stretch-slider"
                            type="range"
                            min={0.5}
                            max={2.0}
                            step={0.05}
                            value={activeClip.stretchRatio || 1}
                            style={sliderFillStyle(activeClip.stretchRatio || 1, 0.5, 2.0)}
                            onChange={(e) => {
                              const ratio = Number(e.target.value);
                              onUpdateClip(activeClip.id, {
                                stretchRatio: ratio,
                                durationSec: Number(
                                  Math.max(0.5, activeClip.sourceDurationSec * ratio).toFixed(2),
                                ),
                              });
                            }}
                            onDoubleClick={() =>
                              onUpdateClip(activeClip.id, {
                                stretchRatio: 1,
                                durationSec: Number(activeClip.sourceDurationSec.toFixed(2)),
                              })
                            }
                            className="audio-range pill compact"
                            aria-label="Clip time stretch ratio"
                          />
                          <span className="mono audio-pill-slider-val">
                            {(activeClip.stretchRatio || 1).toFixed(2)}x
                          </span>
                        </div>

                        <div className="audio-pill-slider-row">
                          <span className="audio-pill-slider-label">Pitch</span>
                          <input
                            id="audio-clip-pitch-slider"
                            type="range"
                            min={-12}
                            max={12}
                            step={1}
                            value={activeClip.pitchSemitones || 0}
                            style={sliderFillStyle(activeClip.pitchSemitones || 0, -12, 12)}
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, {
                                pitchSemitones: Number(e.target.value),
                              })
                            }
                            onDoubleClick={() => onUpdateClip(activeClip.id, { pitchSemitones: 0 })}
                            className="audio-range pill compact"
                            aria-label="Clip pitch shift semitones"
                          />
                          <span className="mono audio-pill-slider-val">
                            {activeClip.pitchSemitones > 0
                              ? `+${activeClip.pitchSemitones}`
                              : activeClip.pitchSemitones}{' '}
                            st
                          </span>
                        </div>

                        <div className="audio-detail-section-row">
                          <span className="audio-spec-label">Auto-Tune ({musicalKey})</span>
                          <button
                            id="audio-clip-autotune-toggle"
                            type="button"
                            className={`audio-mini-pill ${activeClip.autoTuneEnabled ? 'active' : ''}`}
                            onClick={() =>
                              onUpdateClip(activeClip.id, {
                                autoTuneEnabled: !activeClip.autoTuneEnabled,
                              })
                            }
                          >
                            {activeClip.autoTuneEnabled ? 'Key Snap ON' : 'OFF'}
                          </button>
                        </div>

                        <div className="audio-detail-section-row">
                          <span className="audio-spec-label">Fade Curve</span>
                          <div className="audio-seg-tabs compact">
                            {(['linear', 'equal-power'] as FadeCurveType[]).map((fc) => (
                              <button
                                key={fc}
                                id={`audio-clip-fade-curve-${fc}`}
                                type="button"
                                className={`audio-seg-tab ${activeClip.fadeCurve === fc ? 'active' : ''}`}
                                onClick={() => onUpdateClip(activeClip.id, { fadeCurve: fc })}
                              >
                                {fc === 'linear' ? 'Linear' : 'Eq-Power'}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  id="audio-details-add-effect-btn"
                  type="button"
                  className="audio-details-add-fx-btn"
                  onClick={onOpenEffectsDrawer}
                >
                  <Plus size={13} />
                  <span>Add Effect</span>
                </button>
              </div>
            )}
          </div>

          {/* 6. Sends & Bus Routing (collapsed by default to keep inspector crisp) */}
          <div className="audio-detail-section">
            <button
              id="audio-details-routing-toggle"
              type="button"
              className="audio-detail-collapse-head"
              aria-expanded={routingOpen}
              onClick={() => setRoutingOpen((v) => !v)}
            >
              <span className="audio-detail-section-title">
                {routingOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <GitBranch size={12} /> Sends &amp; Routing
              </span>
            </button>

            {routingOpen && (
              <div className="audio-detail-collapse-body">
                <div className="audio-detail-section-row">
                  <span className="audio-spec-label">Output</span>
                  <select
                    id="audio-track-output-bus"
                    className="audio-sub-select"
                    value={track.outputBusId || 'master'}
                    onChange={(e) => onChangeOutputBus(e.target.value)}
                    aria-label="Track output bus"
                  >
                    <option value="master">Out: Master</option>
                    {buses
                      .filter((b) => b.kind === 'submix')
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          Out: {b.name}
                        </option>
                      ))}
                  </select>
                </div>

                {buses.map((bus) => {
                  const val = Math.round((track.sends?.[bus.id] ?? 0) * 100);
                  return (
                    <div key={bus.id} className="audio-fx-quick-row">
                      <span className="audio-fx-quick-label">
                        <span className="audio-color-dot" style={{ backgroundColor: bus.color }} />
                        {bus.name.replace(' Bus', '')}
                      </span>
                      <input
                        id={`audio-send-slider-${bus.id}`}
                        type="range"
                        min={0}
                        max={100}
                        value={val}
                        style={sliderFillStyle(val, 0, 100)}
                        onChange={(e) => onChangeSend(bus.id, Number(e.target.value) / 100)}
                        className="audio-range pill compact"
                        aria-label={`Send to ${bus.name}`}
                      />
                      <span className="mono audio-fx-pct">{val}%</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
