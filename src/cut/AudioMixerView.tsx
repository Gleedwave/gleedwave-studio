import { Activity, ExternalLink, Flag, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  DEFAULT_AUDIO_CHANNELS,
  type AudioChannelState,
} from './types';

interface AudioMixerViewProps {
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  meterLevels: Record<'V1' | 'A1' | 'A2' | 'MASTER', number>; // 0..1
  beatMarkerCount?: number;
  onUpdateChannel: (
    track: 'V1' | 'A1' | 'A2',
    patch: Partial<AudioChannelState>,
  ) => void;
  onResetMixer: () => void;
  onAutoDetectBeats?: () => void;
  onTapBeat?: () => void;
  onOpenInAudio?: () => void;
}

const STRIP_ORDER: ('V1' | 'A1' | 'A2')[] = ['V1', 'A1', 'A2'];

export function AudioMixerView({
  channels,
  meterLevels,
  beatMarkerCount = 0,
  onUpdateChannel,
  onResetMixer,
  onAutoDetectBeats,
  onTapBeat,
  onOpenInAudio,
}: AudioMixerViewProps) {
  const anySolo = Boolean(
    channels?.V1?.solo || channels?.A1?.solo || channels?.A2?.solo,
  );
  const masterLevel = meterLevels?.MASTER ?? 0;
  const masterClip = masterLevel >= 0.94;

  return (
    <div className="cut-fairlight-page">
      <div className="cut-fairlight-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
            Fairlight-Lite Audio Mixer &amp; FX
          </span>
          <span className="cut-nle-pill mono">
            3-Band EQ · Compressor · LUFS · Pitch
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {onOpenInAudio && (
            <button
              id="cut-mixer-open-audio-btn"
              type="button"
              className="cut-nle-btn active"
              onClick={onOpenInAudio}
              title="Send audio stem to studio.gleedwave.ai/audio for full 6-band Pro EQ mixing"
            >
              <ExternalLink size={13} /> Open in /audio
            </button>
          )}
          {onAutoDetectBeats && (
            <button
              id="mixer-detect-beats-btn"
              type="button"
              className="cut-nle-btn"
              onClick={onAutoDetectBeats}
              title="Analyze active A1/A2 waveform and drop Beat Markers onto the timeline"
            >
              <Sparkles size={13} /> Auto-Detect Beats
            </button>
          )}
          {onTapBeat && (
            <button
              id="mixer-tap-beat-btn"
              type="button"
              className="cut-nle-btn"
              onClick={onTapBeat}
              title="Tap on the beat to drop a marker at the current playhead (M)"
            >
              <Flag size={13} /> Tap Beat (M){beatMarkerCount > 0 ? ` · ${beatMarkerCount}` : ''}
            </button>
          )}
          <button
            id="mixer-reset-btn"
            type="button"
            className="cut-nle-btn"
            onClick={onResetMixer}
          >
            <RotateCcw size={13} /> Reset All Strips
          </button>
        </div>
      </div>

      <div className="cut-fairlight-strips">
        {STRIP_ORDER.map((track) => {
          const ch = channels?.[track] ?? DEFAULT_AUDIO_CHANNELS[track];
          const mutedBySolo = anySolo && !ch.solo;
          const level = ch.muted || mutedBySolo ? 0 : (meterLevels?.[track] ?? 0);
          const levelPct = Math.round(Math.max(0, Math.min(1, level)) * 100);
          const isClipping = level >= 0.94 || (ch.gainDb > 2 && level >= 0.86);
          const dbText =
            ch.gainDb <= -47.5
              ? '-∞ dB'
              : `${ch.gainDb > 0 ? '+' : ''}${ch.gainDb.toFixed(1)} dB`;

          return (
            <div key={track} className="cut-mixer-strip">
              <div className="cut-mixer-strip-title">
                <span>{ch.label}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span
                    className={`cut-clip-led ${isClipping ? 'lit' : ''}`}
                    title={isClipping ? 'Peak clipping (>= 0 dB)' : '0 dB Peak indicator'}
                  >
                    0dB
                  </span>
                  <span className="mono" style={{ opacity: 0.65, fontSize: '0.68rem' }}>
                    {track}
                  </span>
                </span>
              </div>

              {/* 3-Band EQ */}
              <div className="cut-eq-block">
                <div className="cut-eq-heading">3-Band EQ</div>
                {(
                  [
                    ['eqLow', 'LOW 120Hz', ch.eqLow],
                    ['eqMid', 'MID 1kHz', ch.eqMid],
                    ['eqHigh', 'HIGH 8kHz', ch.eqHigh],
                  ] as const
                ).map(([field, label, val]) => (
                  <label key={field} className="cut-eq-row">
                    <span className="cut-eq-label">
                      <span>{label}</span>
                      <span className="mono">
                        {val > 0 ? `+${val}` : val} dB
                      </span>
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={val}
                      onChange={(e) =>
                        onUpdateChannel(track, { [field]: Number(e.target.value) })
                      }
                      className="range-input"
                    />
                  </label>
                ))}
              </div>

              {/* Dynamics & Cleanup FX */}
              <div className="cut-eq-block cut-fx-block">
                <div className="cut-eq-heading" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Activity size={11} /> Dynamics &amp; Cleanup
                </div>
                <div className="cut-fx-toggles">
                  <button
                    id={`mixer-comp-${track.toLowerCase()}`}
                    type="button"
                    className={`cut-fx-pill ${ch.compressor ? 'active' : ''}`}
                    onClick={() => onUpdateChannel(track, { compressor: !ch.compressor })}
                    title="Dynamics Compressor / Limiter"
                  >
                    Comp
                  </button>
                  <button
                    id={`mixer-gate-${track.toLowerCase()}`}
                    type="button"
                    className={`cut-fx-pill ${ch.noiseGate ? 'active' : ''}`}
                    onClick={() => onUpdateChannel(track, { noiseGate: !ch.noiseGate })}
                    title="Noise Gate"
                  >
                    Gate
                  </button>
                  <button
                    id={`mixer-hum-${track.toLowerCase()}`}
                    type="button"
                    className={`cut-fx-pill ${ch.humCut ? 'active' : ''}`}
                    onClick={() => onUpdateChannel(track, { humCut: !ch.humCut })}
                    title="60 Hz High-Pass / Hum Cut"
                  >
                    60Hz
                  </button>
                </div>

                {ch.compressor && (
                  <label className="cut-eq-row">
                    <span className="cut-eq-label">
                      <span>Comp Thresh</span>
                      <span className="mono">{ch.compressorThreshold ?? -18} dB</span>
                    </span>
                    <input
                      type="range"
                      min={-36}
                      max={0}
                      step={1}
                      value={ch.compressorThreshold ?? -18}
                      onChange={(e) =>
                        onUpdateChannel(track, { compressorThreshold: Number(e.target.value) })
                      }
                      className="range-input"
                    />
                  </label>
                )}

                {ch.noiseGate && (
                  <label className="cut-eq-row">
                    <span className="cut-eq-label">
                      <span>Gate Thresh</span>
                      <span className="mono">{ch.noiseGateThreshold ?? -45} dB</span>
                    </span>
                    <input
                      type="range"
                      min={-70}
                      max={-10}
                      step={1}
                      value={ch.noiseGateThreshold ?? -45}
                      onChange={(e) =>
                        onUpdateChannel(track, { noiseGateThreshold: Number(e.target.value) })
                      }
                      className="range-input"
                    />
                  </label>
                )}

                <label className="cut-eq-row">
                  <span className="cut-eq-label">
                    <span>Pitch Shift</span>
                    <span className="mono">
                      {(ch.pitchSemitones ?? 0) > 0
                        ? `+${ch.pitchSemitones}`
                        : (ch.pitchSemitones ?? 0)}{' '}
                      st
                    </span>
                  </span>
                  <input
                    id={`mixer-pitch-${track.toLowerCase()}`}
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={ch.pitchSemitones ?? 0}
                    onChange={(e) =>
                      onUpdateChannel(track, { pitchSemitones: Number(e.target.value) })
                    }
                    className="range-input"
                  />
                </label>

                {track !== 'V1' && (
                  <div className="cut-autoduck-block" id={`mixer-autoduck-${track.toLowerCase()}`}>
                    <label className="cut-eq-label" style={{ cursor: 'pointer' }}>
                      <span style={{ fontWeight: 600 }}>Auto-Duck</span>
                      <input
                        id={`mixer-autoduck-toggle-${track.toLowerCase()}`}
                        type="checkbox"
                        checked={Boolean(ch.duckingEnabled)}
                        onChange={(e) =>
                          onUpdateChannel(track, {
                            duckingEnabled: e.target.checked,
                            duckSensitivity: ch.duckSensitivity ?? 65,
                            duckReductionDb: ch.duckReductionDb ?? 12,
                          })
                        }
                      />
                    </label>
                    {ch.duckingEnabled && (
                      <>
                        <label className="cut-eq-row">
                          <span className="cut-eq-label">
                            <span>Sensitivity</span>
                            <span className="mono">{Math.round(ch.duckSensitivity ?? 65)}%</span>
                          </span>
                          <input
                            id={`mixer-autoduck-sens-${track.toLowerCase()}`}
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={Math.round(ch.duckSensitivity ?? 65)}
                            onChange={(e) =>
                              onUpdateChannel(track, { duckSensitivity: Number(e.target.value) })
                            }
                            className="range-input"
                          />
                        </label>
                        <label className="cut-eq-row">
                          <span className="cut-eq-label">
                            <span>Reduction</span>
                            <span className="mono">-{Math.round(ch.duckReductionDb ?? 12)} dB</span>
                          </span>
                          <input
                            id={`mixer-autoduck-db-${track.toLowerCase()}`}
                            type="range"
                            min={3}
                            max={30}
                            step={1}
                            value={Math.round(ch.duckReductionDb ?? 12)}
                            onChange={(e) =>
                              onUpdateChannel(track, { duckReductionDb: Number(e.target.value) })
                            }
                            className="range-input"
                          />
                        </label>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Pan */}
              <label className="cut-pan-block">
                <span className="cut-eq-label">
                  <span>Pan</span>
                  <span className="mono">
                    {Math.abs(ch.pan) < 0.05
                      ? 'C'
                      : ch.pan < 0
                        ? `L${Math.round(Math.abs(ch.pan) * 100)}`
                        : `R${Math.round(ch.pan * 100)}`}
                  </span>
                </span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={ch.pan}
                  onChange={(e) =>
                    onUpdateChannel(track, { pan: Number(e.target.value) })
                  }
                  className="range-input"
                />
              </label>

              {/* Mute / Solo Buttons */}
              <div className="cut-ms-row">
                <button
                  id={`mixer-mute-${track.toLowerCase()}`}
                  type="button"
                  className={`cut-ms-btn ${ch.muted ? 'mute-on' : ''}`}
                  onClick={() => onUpdateChannel(track, { muted: !ch.muted })}
                >
                  {ch.muted ? <VolumeX size={12} /> : <Volume2 size={12} />} M
                </button>
                <button
                  id={`mixer-solo-${track.toLowerCase()}`}
                  type="button"
                  className={`cut-ms-btn ${ch.solo ? 'solo-on' : ''}`}
                  onClick={() => onUpdateChannel(track, { solo: !ch.solo })}
                >
                  S
                </button>
              </div>

              {/* Vertical Fader + Peak Meter */}
              <div className="cut-fader-well">
                <div className="cut-meter-column" aria-label={`${track} peak meter`}>
                  <div className="cut-meter-track">
                    <div
                      className="cut-meter-fill"
                      style={{ height: `${levelPct}%` }}
                    />
                  </div>
                  <div className="cut-meter-track">
                    <div
                      className="cut-meter-fill"
                      style={{ height: `${Math.max(0, levelPct - 4)}%` }}
                    />
                  </div>
                </div>

                <div className="cut-fader-track-wrap">
                  <input
                    id={`mixer-fader-${track.toLowerCase()}`}
                    type="range"
                    min={-48}
                    max={12}
                    step={0.5}
                    value={ch.gainDb}
                    onChange={(e) =>
                      onUpdateChannel(track, { gainDb: Number(e.target.value) })
                    }
                    className="cut-vertical-fader"
                    aria-label={`${track} gain dB`}
                  />
                </div>
              </div>

              <div className="cut-fader-readout mono">{dbText}</div>
            </div>
          );
        })}

        {/* Master Stereo Bus */}
        <div className="cut-mixer-strip master">
          <div className="cut-mixer-strip-title">
            <span>Master Bus</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span
                className={`cut-clip-led ${masterClip ? 'lit' : ''}`}
                title={masterClip ? 'Master bus peak clipping!' : 'Master 0 dBFS peak LED'}
              >
                CLIP
              </span>
              <span className="mono" style={{ opacity: 0.7, fontSize: '0.68rem' }}>
                MAIN L/R
              </span>
            </span>
          </div>

          <div
            style={{
              fontSize: '0.72rem',
              opacity: 0.72,
              lineHeight: 1.45,
              padding: '4px 0',
            }}
          >
            Real-time stereo sum meter across V1, A1, and A2. EQ, Dynamics,
            Pitch, Mute, and Solo bake directly into Deliver renders.
          </div>

          <div className="cut-fader-well" style={{ flex: 1 }}>
            <div className="cut-meter-column" style={{ gap: 5 }}>
              <div className="cut-meter-track wide">
                <div
                  className="cut-meter-fill"
                  style={{
                    height: `${Math.round(Math.min(1, masterLevel) * 100)}%`,
                  }}
                />
              </div>
              <div className="cut-meter-track wide">
                <div
                  className="cut-meter-fill"
                  style={{
                    height: `${Math.round(Math.min(1, masterLevel * 0.94) * 100)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="cut-fader-readout mono" id="cut-mixer-master-lufs">
            {masterLevel > 0.01
              ? `${(20 * Math.log10(Math.max(0.001, masterLevel)) - 3.2).toFixed(1)} LUFS · ${(20 * Math.log10(Math.max(0.001, masterLevel))).toFixed(1)} dB`
              : '-∞ LUFS · -∞ dBFS'}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AudioMixerView;

