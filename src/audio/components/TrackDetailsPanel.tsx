import { useMemo } from 'react';
import {
  Circle,
  GitBranch,
  Plus,
  Sliders,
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

interface TrackDetailsPanelProps {
  track: DawTrack | null;
  selectedClip: AudioClip | null;
  trackClips: AudioClip[];
  buses: AudioBus[];
  musicalKey: MusicalKey;
  currentTimeSec: number;
  open: boolean;
  onClose: () => void;
  onChangeVolume: (volumeDb: number) => void;
  onChangePan: (pan: number) => void;
  onChangeFx: (patch: Partial<TrackFxConfig>) => void;
  onChangeSend: (busId: string, level: number) => void;
  onChangeOutputBus: (busId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onOpenProEq: () => void;
}

const MINI_EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000];
const MINI_EQ_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k'];

export function TrackDetailsPanel({
  track,
  selectedClip,
  trackClips,
  buses,
  musicalKey,
  currentTimeSec,
  open,
  onClose,
  onChangeVolume,
  onChangePan,
  onChangeFx,
  onChangeSend,
  onChangeOutputBus,
  onUpdateClip,
  onOpenProEq,
}: TrackDetailsPanelProps) {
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

  return (
    <aside id="audio-track-details" className="audio-details-panel" aria-label="Track Details">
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
        {/* Selected Track Card */}
        <div className="audio-detail-card">
          <div className="audio-detail-track-row">
            <span
              className="audio-detail-track-icon"
              style={{ color: track.color, borderColor: `${track.color}55` }}
            >
              <TrackKindIcon kind={track.kind} size={16} />
            </span>
            <div>
              <div className="audio-detail-track-name">{track.name}</div>
              <div className="audio-detail-track-sub">
                {TRACK_KIND_META[track.kind].label} Track
              </div>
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

        {/* Clip Warp, Pitch Shift, Auto-Tune & Fades */}
        {activeClip && (
          <div id="audio-clip-inspector" className="audio-detail-section">
            <div className="audio-detail-section-row">
              <span className="audio-detail-section-title">
                <Wand2 size={13} /> Clip Warp &amp; Pitch
              </span>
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

            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Time Stretch</span>
                <span className="mono">{(activeClip.stretchRatio || 1).toFixed(2)}x</span>
              </div>
              <input
                id="audio-clip-stretch-slider"
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={activeClip.stretchRatio || 1}
                onChange={(e) => {
                  const ratio = Number(e.target.value);
                  onUpdateClip(activeClip.id, {
                    stretchRatio: ratio,
                    durationSec: Number(
                      Math.max(0.5, activeClip.sourceDurationSec * ratio).toFixed(2),
                    ),
                  });
                }}
                className="audio-range compact"
                aria-label="Clip time stretch ratio"
              />
            </div>

            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Pitch Shift</span>
                <span className="mono">
                  {activeClip.pitchSemitones > 0
                    ? `+${activeClip.pitchSemitones}`
                    : activeClip.pitchSemitones}{' '}
                  st
                </span>
              </div>
              <input
                id="audio-clip-pitch-slider"
                type="range"
                min={-12}
                max={12}
                step={1}
                value={activeClip.pitchSemitones || 0}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { pitchSemitones: Number(e.target.value) })
                }
                className="audio-range compact"
                aria-label="Clip pitch shift semitones"
              />
            </div>

            <div className="audio-detail-section-row">
              <span className="audio-spec-label">Auto-Tune ({musicalKey})</span>
              <button
                id="audio-clip-autotune-toggle"
                type="button"
                className={`audio-mini-pill ${activeClip.autoTuneEnabled ? 'active' : ''}`}
                onClick={() =>
                  onUpdateClip(activeClip.id, { autoTuneEnabled: !activeClip.autoTuneEnabled })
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

        {/* Volume & Pan */}
        <div className="audio-detail-section">
          <div className="audio-detail-section-title">Volume &amp; Pan</div>

          <div className="audio-slider-row">
            <div className="audio-slider-head">
              <span>Volume</span>
              <span className="mono">{track.volumeDb.toFixed(1)} dB</span>
            </div>
            <input
              id="audio-details-volume-slider"
              type="range"
              min={-48}
              max={6}
              step={0.1}
              value={track.volumeDb}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              className="audio-range"
            />
          </div>

          <div className="audio-slider-row">
            <div className="audio-slider-head">
              <span>Pan</span>
              <span className="mono">{panReadout}</span>
            </div>
            <input
              id="audio-details-pan-slider"
              type="range"
              min={-1}
              max={1}
              step={0.02}
              value={track.pan}
              onChange={(e) => onChangePan(Number(e.target.value))}
              className="audio-range"
            />
          </div>
        </div>

        {/* Sends & Bus Routing */}
        <div className="audio-detail-section">
          <div className="audio-detail-section-row">
            <span className="audio-detail-section-title">
              <GitBranch size={13} /> Sends &amp; Routing
            </span>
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
                  onChange={(e) => onChangeSend(bus.id, Number(e.target.value) / 100)}
                  className="audio-range compact"
                  aria-label={`Send to ${bus.name}`}
                />
                <span className="mono audio-fx-pct">{val}%</span>
              </div>
            );
          })}
        </div>

        {/* Equalizer Mini-Curve Preview */}
        <div className="audio-detail-section">
          <div className="audio-detail-section-row">
            <span className="audio-detail-section-title">
              <Zap size={13} /> Equalizer
            </span>
            <button type="button" className="audio-link-btn" onClick={onOpenProEq}>
              Open Pro EQ
            </button>
          </div>

          <button
            id="audio-details-eq-preview"
            type="button"
            className="audio-eq-mini-card"
            onClick={onOpenProEq}
            title="Click to open interactive Pro EQ Editor"
          >
            <div className="audio-eq-mini-scale mono">
              <span>+10</span>
              <span>0</span>
              <span>-10</span>
            </div>
            <svg className="audio-eq-mini-svg" viewBox="0 0 228 76" aria-hidden="true">
              <line x1="0" y1="38" x2="228" y2="38" stroke="currentColor" strokeOpacity="0.18" />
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
        </div>

        {/* Effects Quick Sliders */}
        <div className="audio-detail-section">
          <div className="audio-detail-section-title">
            <Sparkles size={13} /> Effects
          </div>

          <div className="audio-fx-quick-row">
            <span className="audio-fx-quick-label">
              <Star size={12} /> Reverb
            </span>
            <input
              id="audio-details-reverb-slider"
              type="range"
              min={0}
              max={100}
              value={Math.round(track.fx.reverbMix * 100)}
              onChange={(e) => onChangeFx({ reverbMix: Number(e.target.value) / 100 })}
              className="audio-range compact"
              aria-label="Reverb mix"
            />
            <span className="mono audio-fx-pct">{Math.round(track.fx.reverbMix * 100)}%</span>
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
              value={Math.round(track.fx.delayMix * 100)}
              onChange={(e) => onChangeFx({ delayMix: Number(e.target.value) / 100 })}
              className="audio-range compact"
              aria-label="Delay mix"
            />
            <span className="mono audio-fx-pct">{Math.round(track.fx.delayMix * 100)}%</span>
          </div>

          <div className="audio-fx-quick-row">
            <span className="audio-fx-quick-label">
              <Square size={12} /> Compressor
            </span>
            <input
              id="audio-details-comp-slider"
              type="range"
              min={0}
              max={100}
              value={Math.round(track.fx.compAmount * 100)}
              onChange={(e) => onChangeFx({ compAmount: Number(e.target.value) / 100 })}
              className="audio-range compact"
              aria-label="Compressor amount"
            />
            <span className="mono audio-fx-pct">{Math.round(track.fx.compAmount * 100)}%</span>
          </div>

          <div className="audio-fx-quick-row">
            <span className="audio-fx-quick-label">
              <Plus size={12} /> Chorus
            </span>
            <input
              id="audio-details-chorus-slider"
              type="range"
              min={0}
              max={100}
              value={Math.round(track.fx.chorusMix * 100)}
              onChange={(e) => onChangeFx({ chorusMix: Number(e.target.value) / 100 })}
              className="audio-range compact"
              aria-label="Chorus mix"
            />
            <span className="mono audio-fx-pct">{Math.round(track.fx.chorusMix * 100)}%</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
