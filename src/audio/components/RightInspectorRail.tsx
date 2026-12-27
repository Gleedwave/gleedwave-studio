import { useState } from 'react';
import {
  Copy,
  Cpu,
  Crown,
  GitBranch,
  Lock,
  Mic,
  Music,
  RefreshCw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { AudioEntitlementConfig } from '../audioEntitlements';
import {
  FX_PRESET_MAP,
  type AudioClip,
  type DawTrack,
  type FxPresetId,
  type TrackFxConfig,
} from '../types';

interface RightInspectorRailProps {
  selectedTrack: DawTrack | null;
  selectedClip: AudioClip | null;
  entitlements: AudioEntitlementConfig;
  aiBusy: boolean;
  onUpdateTrack: (trackId: string, patch: Partial<DawTrack>) => void;
  onUpdateTrackFx: (trackId: string, patch: Partial<TrackFxConfig>) => void;
  onApplyFxPreset: (trackId: string, preset: FxPresetId) => void;
  onUpdateClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onSplitSelectedClip: () => void;
  onDuplicateSelectedClip: () => void;
  onDeleteSelectedClip: () => void;
  onAiTransform: (
    action: 'split-stems' | 'add-vocals' | 'add-instrumental' | 'audio-to-cover',
  ) => void;
  onAiReplaceActiveSection: () => void;
  onAiExtendTrack: () => void;
}

const FX_PRESET_ORDER: FxPresetId[] = [
  'clean-vocal',
  'radio',
  'warm-lofi',
  'wide-master',
  'punchy-drums',
  'flat',
];

export function RightInspectorRail({
  selectedTrack,
  selectedClip,
  entitlements,
  aiBusy,
  onUpdateTrack,
  onUpdateTrackFx,
  onApplyFxPreset,
  onUpdateClip,
  onSplitSelectedClip,
  onDuplicateSelectedClip,
  onDeleteSelectedClip,
  onAiTransform,
  onAiReplaceActiveSection,
  onAiExtendTrack,
}: RightInspectorRailProps) {
  const [voiceDenoise, setVoiceDenoise] = useState(42);
  const [lufsMasterEnabled, setLufsMasterEnabled] = useState(true);
  const [eqBands, setEqBands] = useState({ low: 1.5, lowMid: -0.5, highMid: 2.0, high: 1.2 });

  const renderSoundCraftProBanner = () => (
    <div
      id="soundcraft-pro-engine-banner"
      style={{
        padding: '8px 11px',
        background: 'linear-gradient(135deg, rgba(37,99,235,0.18) 0%, rgba(124,58,237,0.18) 100%)',
        borderBottom: '1px solid rgba(148,163,184,0.18)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.67rem',
            fontWeight: 800,
            letterSpacing: '0.07em',
            color: '#93c5fd',
            textTransform: 'uppercase',
          }}
        >
          <Cpu size={12} color="#60a5fa" />
          SOUNDCRAFT PRO ENGINE
        </span>
        <span
          className="mono"
          style={{
            fontSize: '0.63rem',
            fontWeight: 700,
            padding: '2px 6px',
            borderRadius: 999,
            background: lufsMasterEnabled ? 'rgba(16,185,129,0.18)' : 'rgba(148,163,184,0.18)',
            color: lufsMasterEnabled ? '#6ee7b7' : '#cbd5e1',
          }}
        >
          {lufsMasterEnabled ? '-14.0 LUFS' : 'Bypass'}
        </span>
      </div>

      {/* Voice Denoise / Enhance */}
      <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: '0.68rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Voice Denoise / Enhance</span>
          <span className="mono">{voiceDenoise}%</span>
        </div>
        <input
          id="soundcraft-voice-denoise"
          type="range"
          min={0}
          max={100}
          value={voiceDenoise}
          onChange={(e) => setVoiceDenoise(Number(e.target.value))}
          style={{ width: '100%' }}
        />
      </label>

      {/* 4-Band EQ */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4 }}>
        {(
          [
            ['low', '80Hz'],
            ['lowMid', '320Hz'],
            ['highMid', '2.4k'],
            ['high', '10k'],
          ] as const
        ).map(([band, label]) => (
          <label
            key={band}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 2,
              fontSize: '0.6rem',
              background: 'rgba(15,23,42,0.45)',
              padding: '4px 3px',
              borderRadius: 6,
            }}
          >
            <span className="mono">{eqBands[band] > 0 ? `+${eqBands[band].toFixed(1)}` : eqBands[band].toFixed(1)}</span>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={eqBands[band]}
              onChange={(e) => {
                const v = Number(e.target.value);
                setEqBands((prev) => ({ ...prev, [band]: v }));
                if (selectedTrack) {
                  if (band === 'low') onUpdateTrackFx(selectedTrack.id, { eqLowDb: v });
                  else if (band === 'high') onUpdateTrackFx(selectedTrack.id, { eqHighDb: v });
                  else onUpdateTrackFx(selectedTrack.id, { eqMidDb: v });
                }
              }}
              aria-label={`4-Band EQ ${label}`}
              style={{ width: '100%' }}
            />
            <span style={{ opacity: 0.72 }}>{label}</span>
          </label>
        ))}
      </div>

      {/* -14 LUFS Mastering Toggle */}
      <button
        id="soundcraft-lufs-master-btn"
        type="button"
        onClick={() => setLufsMasterEnabled((v) => !v)}
        style={{
          width: '100%',
          height: 26,
          borderRadius: 7,
          border: '1px solid rgba(96,165,250,0.34)',
          background: lufsMasterEnabled ? 'rgba(37,99,235,0.28)' : 'rgba(15,23,42,0.5)',
          color: '#f8fafc',
          fontSize: '0.68rem',
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        {lufsMasterEnabled ? '✓ -14 LUFS Broadcast Mastering Active' : 'Enable -14 LUFS Mastering'}
      </button>
    </div>
  );

  if (!selectedTrack) {
    return (
      <aside className="as-right-rail" aria-label="SOUNDCRAFT PRO ENGINE Inspector">
        {renderSoundCraftProBanner()}
        <div className="as-empty-card">
          <Sliders size={18} />
          <strong>Inspector</strong>
          <p>Select a track or clip on the timeline to mix volume, pan, pitch, Compressor, Reverb, and Web Audio FX.</p>
        </div>
      </aside>
    );
  }

  const fx = selectedTrack.fx;

  return (
    <aside className="as-right-rail" aria-label="SOUNDCRAFT PRO ENGINE Inspector">
      {renderSoundCraftProBanner()}
      <div className="as-inspector-head">
        <div>
          <div className="as-inspector-kicker">
            {selectedClip ? 'Clip & Track Inspector' : 'Track Inspector'}
          </div>
          <strong className="as-inspector-title">
            {selectedClip ? selectedClip.name : selectedTrack.name}
          </strong>
        </div>
        <span
          className="as-track-dot"
          style={{ backgroundColor: selectedClip?.color ?? selectedTrack.color }}
        />
      </div>

      <div className="as-rail-body">
        {/* 1. CLIP / TRACK MIXER */}
        <section className="as-insp-section" aria-label="Clip and Track Mixer">
          <div className="as-subhead-row">
            <span className="as-subhead">Mixer &amp; Clip Transform</span>
            {selectedClip && (
              <div className="as-mini-btn-row">
                <button
                  id="audio-insp-split-btn"
                  type="button"
                  className="as-icon-btn sm"
                  onClick={onSplitSelectedClip}
                  title="Split clip at playhead (B)"
                >
                  <Scissors size={12} />
                </button>
                <button
                  type="button"
                  className="as-icon-btn sm"
                  onClick={onDuplicateSelectedClip}
                  title="Duplicate clip"
                >
                  <Copy size={12} />
                </button>
                <button
                  type="button"
                  className="as-icon-btn sm danger"
                  onClick={onDeleteSelectedClip}
                  title="Delete clip"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            )}
          </div>

          <label className="as-slider-row">
            <div className="as-slider-top">
              <span>Track Volume</span>
              <strong className="mono">
                {selectedTrack.volumeDb > 0 ? `+${selectedTrack.volumeDb}` : selectedTrack.volumeDb} dB
              </strong>
            </div>
            <input
              id="audio-insp-volume"
              type="range"
              min={-36}
              max={6}
              step={0.5}
              value={selectedTrack.volumeDb}
              onChange={(e) =>
                onUpdateTrack(selectedTrack.id, { volumeDb: Number(e.target.value) })
              }
              className="as-range"
            />
          </label>

          <label className="as-slider-row">
            <div className="as-slider-top">
              <span>Pan</span>
              <strong className="mono">
                {Math.abs(selectedTrack.pan) < 0.04
                  ? 'C'
                  : selectedTrack.pan < 0
                    ? `L${Math.round(Math.abs(selectedTrack.pan) * 100)}`
                    : `R${Math.round(selectedTrack.pan * 100)}`}
              </strong>
            </div>
            <input
              id="audio-insp-pan"
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={selectedTrack.pan}
              onChange={(e) =>
                onUpdateTrack(selectedTrack.id, { pan: Number(e.target.value) })
              }
              className="as-range"
            />
          </label>

          {selectedClip && (
            <>
              <label className="as-slider-row">
                <div className="as-slider-top">
                  <span>Pitch Shift</span>
                  <strong className="mono">
                    {selectedClip.pitchSemitones > 0
                      ? `+${selectedClip.pitchSemitones}`
                      : selectedClip.pitchSemitones}{' '}
                    st
                  </strong>
                </div>
                <input
                  id="audio-insp-pitch"
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={selectedClip.pitchSemitones}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      pitchSemitones: Number(e.target.value),
                    })
                  }
                  className="as-range"
                />
              </label>

              <label className="as-slider-row">
                <div className="as-slider-top">
                  <span>Time-Stretch / Speed</span>
                  <strong className="mono">{selectedClip.playbackRate.toFixed(2)}x</strong>
                </div>
                <input
                  id="audio-insp-speed"
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.05}
                  value={selectedClip.playbackRate}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      playbackRate: Number(e.target.value),
                    })
                  }
                  className="as-range"
                />
              </label>

              <div className="as-inline-two">
                <label className="as-slider-row">
                  <div className="as-slider-top">
                    <span>Fade In</span>
                    <strong className="mono">{selectedClip.fadeInSec.toFixed(2)}s</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.min(4, selectedClip.durationSec * 0.45)}
                    step={0.05}
                    value={selectedClip.fadeInSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { fadeInSec: Number(e.target.value) })
                    }
                    className="as-range"
                  />
                </label>
                <label className="as-slider-row">
                  <div className="as-slider-top">
                    <span>Fade Out</span>
                    <strong className="mono">{selectedClip.fadeOutSec.toFixed(2)}s</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.min(4, selectedClip.durationSec * 0.45)}
                    step={0.05}
                    value={selectedClip.fadeOutSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { fadeOutSec: Number(e.target.value) })
                    }
                    className="as-range"
                  />
                </label>
              </div>

              <button
                id="audio-insp-reverse-btn"
                type="button"
                className={`as-btn as-btn-subtle as-btn-full ${selectedClip.reversed ? 'active' : ''}`}
                onClick={() =>
                  onUpdateClip(selectedClip.id, { reversed: !selectedClip.reversed })
                }
              >
                <RefreshCw size={13} />
                <span>{selectedClip.reversed ? 'Reversed (Active)' : 'Reverse Clip'}</span>
              </button>
            </>
          )}
        </section>

        {/* 2. WEB AUDIO FX RACK */}
        <section className="as-insp-section" aria-label="Web Audio FX Rack">
          <div className="as-subhead-row">
            <span className="as-subhead">FX Chain (Web Audio)</span>
            <span className="as-free-pill">{FX_PRESET_MAP[fx.preset].label}</span>
          </div>

          <div className="as-chip-row">
            {FX_PRESET_ORDER.map((presetId) => (
              <button
                key={presetId}
                id={`audio-fx-preset-${presetId}`}
                type="button"
                className={`as-chip-btn ${fx.preset === presetId ? 'active' : ''}`}
                onClick={() => onApplyFxPreset(selectedTrack.id, presetId)}
              >
                {FX_PRESET_MAP[presetId].label}
              </button>
            ))}
          </div>

          <div className="as-eq-grid">
            <label className="as-eq-col">
              <span>Low</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={fx.eqLowDb}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { eqLowDb: Number(e.target.value) })
                }
                className="as-range"
              />
              <small className="mono">{fx.eqLowDb > 0 ? `+${fx.eqLowDb}` : fx.eqLowDb}</small>
            </label>
            <label className="as-eq-col">
              <span>Mid</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={fx.eqMidDb}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { eqMidDb: Number(e.target.value) })
                }
                className="as-range"
              />
              <small className="mono">{fx.eqMidDb > 0 ? `+${fx.eqMidDb}` : fx.eqMidDb}</small>
            </label>
            <label className="as-eq-col">
              <span>High</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={fx.eqHighDb}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { eqHighDb: Number(e.target.value) })
                }
                className="as-range"
              />
              <small className="mono">{fx.eqHighDb > 0 ? `+${fx.eqHighDb}` : fx.eqHighDb}</small>
            </label>
          </div>

          <div className="as-fx-card">
            <label className="as-toggle-label">
              <input
                id="audio-fx-comp-toggle"
                type="checkbox"
                checked={fx.compEnabled}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { compEnabled: e.target.checked })
                }
              />
              <span>Compressor / Limiter</span>
            </label>
            {fx.compEnabled && (
              <div className="as-inline-two" style={{ marginTop: 6 }}>
                <label className="as-slider-row">
                  <div className="as-slider-top">
                    <span>Thresh</span>
                    <strong className="mono">{fx.compThreshold}dB</strong>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={0}
                    step={1}
                    value={fx.compThreshold}
                    onChange={(e) =>
                      onUpdateTrackFx(selectedTrack.id, {
                        compThreshold: Number(e.target.value),
                      })
                    }
                    className="as-range"
                  />
                </label>
                <label className="as-slider-row">
                  <div className="as-slider-top">
                    <span>Ratio</span>
                    <strong className="mono">{fx.compRatio}:1</strong>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={0.5}
                    value={fx.compRatio}
                    onChange={(e) =>
                      onUpdateTrackFx(selectedTrack.id, {
                        compRatio: Number(e.target.value),
                      })
                    }
                    className="as-range"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="as-inline-two">
            <label className="as-slider-row">
              <div className="as-slider-top">
                <span>Reverb</span>
                <strong className="mono">{Math.round(fx.reverbMix * 100)}%</strong>
              </div>
              <input
                id="audio-fx-reverb"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={fx.reverbMix}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { reverbMix: Number(e.target.value) })
                }
                className="as-range"
              />
            </label>
            <label className="as-slider-row">
              <div className="as-slider-top">
                <span>Delay</span>
                <strong className="mono">{Math.round(fx.delayMix * 100)}%</strong>
              </div>
              <input
                id="audio-fx-delay"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={fx.delayMix}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { delayMix: Number(e.target.value) })
                }
                className="as-range"
              />
            </label>
          </div>

          <div className="as-inline-two">
            <label className="as-slider-row">
              <div className="as-slider-top">
                <span>Saturation</span>
                <strong className="mono">{Math.round(fx.saturation * 100)}%</strong>
              </div>
              <input
                id="audio-fx-saturation"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={fx.saturation}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { saturation: Number(e.target.value) })
                }
                className="as-range"
              />
            </label>
            <label className="as-slider-row">
              <div className="as-slider-top">
                <span>Chorus</span>
                <strong className="mono">{Math.round(fx.chorusMix * 100)}%</strong>
              </div>
              <input
                id="audio-fx-chorus"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={fx.chorusMix}
                onChange={(e) =>
                  onUpdateTrackFx(selectedTrack.id, { chorusMix: Number(e.target.value) })
                }
                className="as-range"
              />
            </label>
          </div>
        </section>

        {/* 3. AI ACTIONS (PAID TIER) */}
        <section className="as-insp-section" aria-label="Paid AI Track Actions">
          <div className="as-subhead-row">
            <span className="as-subhead">AI Actions</span>
            <span className={`as-tier-mini ${entitlements.isPaid ? 'paid' : 'free'}`}>
              {entitlements.isPaid ? <Crown size={10} /> : <Lock size={10} />}
              {entitlements.isPaid ? 'AI Ready' : 'Paid Tier'}
            </span>
          </div>

          <div className="as-ai-actions-grid">
            <button
              id="audio-ai-split-stems-btn"
              type="button"
              className={`as-ai-action-btn ${!entitlements.isPaid ? 'locked' : ''}`}
              disabled={aiBusy}
              onClick={() => onAiTransform('split-stems')}
            >
              <GitBranch size={13} />
              <div>
                <strong>Split Stems</strong>
                <span>Vocals · Drums · Bass · Other</span>
              </div>
              {!entitlements.isPaid && <Lock size={11} className="as-lock-end" />}
            </button>

            <button
              id="audio-ai-replace-section-btn"
              type="button"
              className={`as-ai-action-btn ${!entitlements.isPaid ? 'locked' : ''}`}
              disabled={aiBusy}
              onClick={onAiReplaceActiveSection}
            >
              <Wand2 size={13} />
              <div>
                <strong>Replace Section</strong>
                <span>Inpaint active marker block</span>
              </div>
              {!entitlements.isPaid && <Lock size={11} className="as-lock-end" />}
            </button>

            <button
              id="audio-ai-extend-btn"
              type="button"
              className={`as-ai-action-btn ${!entitlements.isPaid ? 'locked' : ''}`}
              disabled={aiBusy}
              onClick={onAiExtendTrack}
            >
              <Sparkles size={13} />
              <div>
                <strong>Extend Track</strong>
                <span>Continue arrangement seamlessly</span>
              </div>
              {!entitlements.isPaid && <Lock size={11} className="as-lock-end" />}
            </button>

            <div className="as-inline-two">
              <button
                id="audio-ai-add-vocals-btn"
                type="button"
                className={`as-ai-action-btn compact ${!entitlements.isPaid ? 'locked' : ''}`}
                disabled={aiBusy}
                onClick={() => onAiTransform('add-vocals')}
              >
                <Mic size={12} />
                <span>Add Vocals</span>
              </button>
              <button
                id="audio-ai-add-inst-btn"
                type="button"
                className={`as-ai-action-btn compact ${!entitlements.isPaid ? 'locked' : ''}`}
                disabled={aiBusy}
                onClick={() => onAiTransform('add-instrumental')}
              >
                <Music size={12} />
                <span>Add Inst.</span>
              </button>
            </div>

            <button
              id="audio-ai-cover-btn"
              type="button"
              className={`as-ai-action-btn ${!entitlements.isPaid ? 'locked' : ''}`}
              disabled={aiBusy}
              onClick={() => onAiTransform('audio-to-cover')}
            >
              <RefreshCw size={13} />
              <div>
                <strong>Audio-to-Cover</strong>
                <span>Re-style track into another genre</span>
              </div>
              {!entitlements.isPaid && <Lock size={11} className="as-lock-end" />}
            </button>
          </div>
        </section>
      </div>
    </aside>
  );
}
