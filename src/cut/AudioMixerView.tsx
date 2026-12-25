import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  DEFAULT_AUDIO_CHANNELS,
  type AudioChannelState,
} from './types';

interface AudioMixerViewProps {
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  meterLevels: Record<'V1' | 'A1' | 'A2' | 'MASTER', number>; // 0..1
  onUpdateChannel: (
    track: 'V1' | 'A1' | 'A2',
    patch: Partial<AudioChannelState>,
  ) => void;
  onResetMixer: () => void;
}

const STRIP_ORDER: ('V1' | 'A1' | 'A2')[] = ['V1', 'A1', 'A2'];

export function AudioMixerView({
  channels,
  meterLevels,
  onUpdateChannel,
  onResetMixer,
}: AudioMixerViewProps) {
  const anySolo = Boolean(
    channels?.V1?.solo || channels?.A1?.solo || channels?.A2?.solo,
  );
  const masterLevel = meterLevels?.MASTER ?? 0;
  const masterClip = masterLevel >= 0.94;

  return (
    <div className="cut-fairlight-page">
      <div className="cut-fairlight-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
            Fairlight Channel Mixer
          </span>
          <span className="cut-nle-pill mono">Web Audio Analyser · 3-Band EQ</span>
        </div>
        <button
          id="mixer-reset-btn"
          type="button"
          className="cut-nle-btn"
          onClick={onResetMixer}
        >
          <RotateCcw size={13} /> Reset All Strips
        </button>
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
            Real-time stereo sum meter across V1, A1, and A2. Channel gain,
            Mute, and Solo bake directly into Deliver renders.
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

          <div className="cut-fader-readout mono">
            {masterLevel > 0.01
              ? `${(20 * Math.log10(Math.max(0.001, masterLevel))).toFixed(1)} dBFS`
              : '-∞ dBFS'}
          </div>
        </div>
      </div>
    </div>
  );
}
