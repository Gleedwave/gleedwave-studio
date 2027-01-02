import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Link2,
  Magnet,
  MousePointer2,
  Pause,
  Play,
  Repeat,
  Scissors,
  SkipBack,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ClipWaveformCanvas } from './ClipWaveformCanvas';
import type {
  AudioChannelState,
  AudioClip,
  MediaAsset,
  TimelineTool,
} from './types';

export interface ResolveMixerDockProps {
  playhead: number;
  totalDuration: number;
  shuttleRate: number;
  loopPlayback: boolean;
  timelineTool: TimelineTool;
  snapEnabled: boolean;
  linkActive: boolean;
  zoom: number;
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  assetMap: Map<string, MediaAsset>;
  selectedAudioClipId: string | null;
  a1State: AudioChannelState;
  masterGainDb: number;
  masterMuted: boolean;
  monitorDimmed: boolean;
  fmtTimecode: (sec: number) => string;
  onSeek: (sec: number) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onSelectTool: (tool: TimelineTool) => void;
  onToggleSnap: () => void;
  onToggleLink: () => void;
  onSelectAudioClip: (track: 'A1' | 'A2', clipId: string) => void;
  onPatchChannel: (track: 'A1' | 'A2', patch: Partial<AudioChannelState>) => void;
  onMasterGainChange: (gainDb: number) => void;
  onMasterMuteToggle: () => void;
  onToggleDim: () => void;
  onToggleVoiceIso?: () => void;
  onToggleDialogueLeveler?: () => void;
  voiceIsoActive?: boolean;
  dialogueLevelerActive?: boolean;
}

const DB_TICKS = ['0', '5', '10', '15', '20', '30', '40', '50'];

export const ResolveMixerDock: React.FC<ResolveMixerDockProps> = ({
  playhead,
  totalDuration,
  shuttleRate,
  loopPlayback,
  timelineTool,
  snapEnabled,
  linkActive,
  zoom,
  a1Clips,
  a2Clips,
  assetMap,
  selectedAudioClipId,
  a1State,
  masterGainDb,
  masterMuted,
  monitorDimmed,
  fmtTimecode,
  onSeek,
  onTogglePlay,
  onStop,
  onToggleLoop,
  onSelectTool,
  onToggleSnap,
  onToggleLink,
  onSelectAudioClip,
  onPatchChannel,
  onMasterGainChange,
  onMasterMuteToggle,
  onToggleDim,
  onToggleVoiceIso,
  onToggleDialogueLeveler,
  voiceIsoActive = false,
  dialogueLevelerActive = false,
}) => {
  const [loudnessOpen, setLoudnessOpen] = useState(true);
  const [loudIntegrated, setLoudIntegrated] = useState(true);
  const [loudMomentary, setLoudMomentary] = useState(false);
  const [loudShortTerm, setLoudShortTerm] = useState(false);
  const [a1RecordArmed, setA1RecordArmed] = useState(false);
  const [a1InputSlot, setA1InputSlot] = useState('None');
  const [busInputSlot, setBusInputSlot] = useState('None');

  const rulerRef = useRef<HTMLDivElement>(null);

  const pxPerSec = Math.max(42, Math.min(260, zoom * 1.15));
  const timelineSpanSec = Math.max(12, totalDuration + 4);
  const trackWidthPx = Math.max(640, Math.round(timelineSpanSec * pxPerSec));

  const rulerTicks = useMemo(() => {
    const step = pxPerSec >= 120 ? 1 : pxPerSec >= 65 ? 2 : 4;
    const ticks: number[] = [];
    for (let s = 0; s <= Math.ceil(timelineSpanSec); s += step) {
      ticks.push(s);
    }
    return ticks;
  }, [pxPerSec, timelineSpanSec]);

  const handleRulerPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left + el.scrollLeft);
    onSeek(Math.max(0, Math.min(totalDuration, x / pxPerSec)));
  };

  const playheadX = Math.round(playhead * pxPerSec);
  const isPlaying = shuttleRate !== 0;

  // Compute simulated live meter bar width when playing
  const meterPct = masterMuted
    ? 0
    : monitorDimmed
      ? isPlaying
        ? 28
        : 6
      : isPlaying
        ? Math.min(96, Math.max(22, 66 + masterGainDb * 2))
        : 12;

  const panX = Math.max(-1, Math.min(1, a1State.pan ?? 0));

  return (
    <div className="r21-fairlight-dock" data-testid="resolve-mixer-dock">
      {/* 1) Fairlight Slim Top Toolbar */}
      <div className="r21-fl-toolbar" data-testid="mixer-dock-toolbar">
        <div className="r21-fl-tb-left">
          <span className="r21-fl-tc" data-testid="mixer-dock-timecode">
            {fmtTimecode(playhead)}
          </span>
          <span className="r21-fl-tl-name">Timeline 1</span>
        </div>

        <div className="r21-fl-tb-center">
          <button
            type="button"
            className="cut-desk-tl-icon-btn"
            title="Jump to Start"
            aria-label="Jump to Start"
            onClick={() => onSeek(0)}
          >
            <SkipBack size={12} />
          </button>
          <button
            type="button"
            className={`cut-desk-tl-icon-btn ${isPlaying ? 'active' : ''}`}
            title={isPlaying ? 'Pause' : 'Play'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={onTogglePlay}
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <button
            type="button"
            className="cut-desk-tl-icon-btn"
            title="Stop"
            aria-label="Stop"
            onClick={onStop}
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            className={`cut-desk-tl-icon-btn ${loopPlayback ? 'active' : ''}`}
            title="Loop Playback"
            aria-label="Loop Playback"
            onClick={onToggleLoop}
          >
            <Repeat size={12} />
          </button>

          <span className="r21-fl-sep" />

          <button
            type="button"
            className={`cut-desk-tl-icon-btn resolve-select ${timelineTool === 'select' ? 'active' : ''}`}
            title="Select Tool"
            aria-label="Select Tool"
            onClick={() => onSelectTool('select')}
          >
            <MousePointer2 size={12} />
          </button>
          <button
            type="button"
            className={`cut-desk-tl-icon-btn ${timelineTool === 'blade' ? 'active' : ''}`}
            title="Blade Tool"
            aria-label="Blade Tool"
            onClick={() => onSelectTool('blade')}
          >
            <Scissors size={12} />
          </button>
          <button
            type="button"
            className={`cut-desk-tl-icon-btn ${snapEnabled ? 'active' : ''}`}
            title="Toggle Snap"
            aria-label="Toggle Snap"
            onClick={onToggleSnap}
          >
            <Magnet size={12} />
          </button>
          <button
            type="button"
            className={`cut-desk-tl-icon-btn ${linkActive ? 'active' : ''}`}
            title="Toggle Linked Selection"
            aria-label="Toggle Link"
            onClick={onToggleLink}
          >
            <Link2 size={12} />
          </button>
        </div>

        <div className="r21-fl-tb-right">
          <span className="r21-fl-bus-route">Bus 1 → Auto</span>
          <button
            type="button"
            className={`cut-desk-tl-icon-btn ${masterMuted ? 'active' : ''}`}
            title={masterMuted ? 'Unmute Master' : 'Mute Master'}
            aria-label="Toggle Master Mute"
            onClick={onMasterMuteToggle}
          >
            {masterMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
          </button>
          <div className="r21-fl-meter-track" title={`Master Output: ${masterGainDb.toFixed(1)} dB`}>
            <div className="r21-fl-meter-fill" style={{ width: `${meterPct}%` }} />
          </div>
          <button
            type="button"
            className={`r21-fl-dim-btn ${monitorDimmed ? 'active' : ''}`}
            onClick={onToggleDim}
          >
            DIM
          </button>
        </div>
      </div>

      {/* 2) Fairlight 3-Column Body */}
      <div className="r21-fl-body">
        {/* LEFT: Track Header Cards + Loudness History */}
        <div className="r21-fl-headers" data-testid="mixer-dock-headers">
          {/* A1 Audio 1 Card */}
          <div className="r21-fl-track-card">
            <div className="r21-fl-tc-top">
              <span className="r21-fl-badge a1">A1</span>
              <span className="r21-fl-track-name">Audio 1</span>
              <span className="r21-fl-ch-fmt">2.0</span>
            </div>
            <div className="r21-fl-tc-controls">
              <span className="r21-fl-db-box">{a1State.gainDb.toFixed(1)}</span>
              <button
                type="button"
                className={`r21-fl-rsm-btn rec ${a1RecordArmed ? 'active' : ''}`}
                title="Arm for Record"
                onClick={() => setA1RecordArmed((v) => !v)}
              >
                R
              </button>
              <button
                type="button"
                className={`r21-fl-rsm-btn solo ${a1State.solo ? 'active' : ''}`}
                title="Solo A1"
                onClick={() => onPatchChannel('A1', { solo: !a1State.solo })}
              >
                S
              </button>
              <button
                type="button"
                className={`r21-fl-rsm-btn mute ${a1State.muted ? 'active' : ''}`}
                title="Mute A1"
                onClick={() => onPatchChannel('A1', { muted: !a1State.muted })}
              >
                M
              </button>
            </div>
            <select
              aria-label="A1 Input or FX Slot"
              className="r21-fl-slot-select"
              value={a1InputSlot}
              onChange={(e) => setA1InputSlot(e.target.value)}
            >
              <option value="None">None</option>
              <option value="Voice Iso">Voice Isolation</option>
              <option value="EQ">Parametric EQ</option>
              <option value="Compressor">Dynamics</option>
            </select>
            <div className="r21-fl-clip-count">
              {a1Clips.length} {a1Clips.length === 1 ? 'Clip' : 'Clips'}
            </div>
          </div>

          {/* B1 Bus 1 Card */}
          <div className="r21-fl-track-card bus">
            <div className="r21-fl-tc-top">
              <span className="r21-fl-badge bus">B1</span>
              <span className="r21-fl-track-name">Bus 1</span>
              <span className="r21-fl-ch-fmt">2.0</span>
            </div>
            <div className="r21-fl-tc-controls">
              <span className="r21-fl-db-box">{masterGainDb.toFixed(1)}</span>
              <button
                type="button"
                className={`r21-fl-rsm-btn mute ${masterMuted ? 'active' : ''}`}
                title="Mute Bus 1"
                onClick={onMasterMuteToggle}
              >
                M
              </button>
            </div>
            <select
              aria-label="Bus 1 Output Slot"
              className="r21-fl-slot-select"
              value={busInputSlot}
              onChange={(e) => setBusInputSlot(e.target.value)}
            >
              <option value="None">None</option>
              <option value="Limiter">Master Limiter</option>
              <option value="Loudness">EBU R128</option>
            </select>
          </div>

          {/* Collapsible Loudness History */}
          <div className="r21-fl-loudness" data-testid="mixer-loudness-history">
            <button
              type="button"
              className="r21-fl-loud-head"
              aria-expanded={loudnessOpen}
              onClick={() => setLoudnessOpen((v) => !v)}
            >
              {loudnessOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              <span>Loudness History</span>
            </button>
            {loudnessOpen && (
              <div className="r21-fl-loud-list">
                <label className="r21-fl-loud-row">
                  <input
                    type="checkbox"
                    checked={loudIntegrated}
                    onChange={(e) => setLoudIntegrated(e.target.checked)}
                  />
                  <span>Integrated</span>
                </label>
                <label className="r21-fl-loud-row">
                  <input
                    type="checkbox"
                    checked={loudMomentary}
                    onChange={(e) => setLoudMomentary(e.target.checked)}
                  />
                  <span>Momentary</span>
                </label>
                <label className="r21-fl-loud-row">
                  <input
                    type="checkbox"
                    checked={loudShortTerm}
                    onChange={(e) => setLoudShortTerm(e.target.checked)}
                  />
                  <span>Short Term</span>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* CENTER: Expanded High-DPI Green Audio Waveforms + SMPTE Ruler + Red Playhead */}
        <div className="r21-fl-wave-area" ref={rulerRef} data-testid="mixer-waveform-area">
          <div className="r21-fl-wave-inner" style={{ width: trackWidthPx }}>
            {/* SMPTE Ruler */}
            <div
              className="r21-fl-ruler"
              onPointerDown={handleRulerPointer}
              title="Click to move playhead"
            >
              {rulerTicks.map((sec) => (
                <div
                  key={sec}
                  className="r21-fl-tick"
                  style={{ left: Math.round(sec * pxPerSec) }}
                >
                  <span className="r21-fl-tick-label">{fmtTimecode(sec)}</span>
                </div>
              ))}
            </div>

            {/* A1 Expanded Stereo Waveform Lane */}
            <div className="r21-fl-lane a1-lane" data-testid="mixer-lane-a1">
              {a1Clips.length === 0 ? (
                <div className="r21-fl-lane-empty">
                  Drop or import audio clips onto A1 to view high-DPI Fairlight waveforms
                </div>
              ) : (
                a1Clips.map((clip) => {
                  const asset = assetMap.get(clip.mediaId);
                  const peaks = asset?.waveform ?? [];
                  const leftPx = Math.round(clip.start * pxPerSec);
                  const widthPx = Math.max(48, Math.round(clip.duration * pxPerSec));
                  const isSel = selectedAudioClipId === clip.id;
                  const hasFx =
                    (clip.audioEffects && clip.audioEffects.length > 0) ||
                    Boolean(clip.compressor) ||
                    Boolean(clip.noiseReduction);
                  return (
                    <div
                      key={clip.id}
                      data-testid={`mixer-clip-${clip.id}`}
                      className={`r21-fl-clip ${isSel ? 'selected' : ''}`}
                      style={{ left: leftPx, width: widthPx }}
                      onClick={() => onSelectAudioClip('A1', clip.id)}
                    >
                      <div className="r21-fl-clip-waves">
                        <div className="r21-fl-wave-ch">
                          <ClipWaveformCanvas
                            peaks={peaks}
                            width={widthPx}
                            height={44}
                            color="rgba(220, 252, 231, 0.92)"
                            centerLineColor="rgba(22, 101, 52, 0.55)"
                          />
                        </div>
                        <div className="r21-fl-wave-ch">
                          <ClipWaveformCanvas
                            peaks={peaks}
                            width={widthPx}
                            height={44}
                            color="rgba(220, 252, 231, 0.88)"
                            centerLineColor="rgba(22, 101, 52, 0.55)"
                          />
                        </div>
                      </div>
                      <div className="r21-fl-clip-footer">
                        {hasFx && <span className="r21-fl-fx-pill">fx</span>}
                        <span className="r21-fl-clip-name">{clip.name}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* A2 Secondary Lane (if clips exist) */}
            {a2Clips.length > 0 && (
              <div className="r21-fl-lane a2-lane" data-testid="mixer-lane-a2">
                {a2Clips.map((clip) => {
                  const asset = assetMap.get(clip.mediaId);
                  const peaks = asset?.waveform ?? [];
                  const leftPx = Math.round(clip.start * pxPerSec);
                  const widthPx = Math.max(48, Math.round(clip.duration * pxPerSec));
                  const isSel = selectedAudioClipId === clip.id;
                  return (
                    <div
                      key={clip.id}
                      className={`r21-fl-clip compact ${isSel ? 'selected' : ''}`}
                      style={{ left: leftPx, width: widthPx }}
                      onClick={() => onSelectAudioClip('A2', clip.id)}
                    >
                      <div className="r21-fl-clip-waves">
                        <ClipWaveformCanvas
                          peaks={peaks}
                          width={widthPx}
                          height={42}
                          color="rgba(220, 252, 231, 0.9)"
                        />
                      </div>
                      <div className="r21-fl-clip-footer">
                        <span className="r21-fl-clip-name">{clip.name}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Vertical Red Playhead Line */}
            <div className="r21-fl-playhead" style={{ left: playheadX }}>
              <div className="r21-fl-playhead-cap" />
            </div>
          </div>
        </div>

        {/* RIGHT: Full-Height Fairlight Mixer Strip Panel (A1 & Bus 1) */}
        <aside className="r21-fl-mixer-panel" data-testid="fairlight-mixer-strips">
          <div className="r21-fl-mx-head">
            <span>Mixer</span>
            <span className="r21-fl-mx-rate">48kHz</span>
          </div>

          <div className="r21-fl-mx-grid">
            {/* Row labels column + A1 strip + Bus 1 strip */}
            <div className="r21-fl-mx-strip-cols">
              {/* A1 Strip */}
              <div className="r21-fl-strip">
                <div className="r21-fl-strip-id a1">A1</div>
                <div className="r21-fl-slot-box muted">No Input</div>
                <div className="r21-fl-fx-stack">
                  <button
                    type="button"
                    className={`r21-fl-fx-chip ${voiceIsoActive ? 'active' : ''}`}
                    title="Toggle AI Voice Isolation"
                    onClick={() => onToggleVoiceIso?.()}
                  >
                    Voice Iso
                  </button>
                  <button
                    type="button"
                    className={`r21-fl-fx-chip ${dialogueLevelerActive ? 'active' : ''}`}
                    title="Toggle AI Dialogue Leveler"
                    onClick={() => onToggleDialogueLeveler?.()}
                  >
                    Dial Lev
                  </button>
                </div>
                <div className="r21-fl-order-pills">
                  <span className="pill-fx">FX</span>
                  <span className="pill-dy">DY</span>
                  <span className="pill-eq">EQ</span>
                </div>

                {/* Mini Dynamics Curve Preview */}
                <div className="r21-fl-mini-graph" title="Dynamics Compressor Curve">
                  <svg viewBox="0 0 44 26" className="r21-fl-mini-svg">
                    <line x1="0" y1="24" x2="44" y2="2" stroke="#3f3f46" strokeWidth="1" />
                    <polyline
                      points="2,24 24,10 42,6"
                      fill="none"
                      stroke="#eab308"
                      strokeWidth="1.5"
                    />
                  </svg>
                </div>

                {/* Mini EQ Preview */}
                <div className="r21-fl-mini-graph eq" title="Equalizer Response">
                  <svg viewBox="0 0 44 18" className="r21-fl-mini-svg">
                    <line x1="2" y1="9" x2="42" y2="9" stroke="#38bdf8" strokeWidth="1.3" />
                  </svg>
                </div>

                {/* Pan 2D Box */}
                <div
                  className="r21-fl-pan-box"
                  title={`Pan: ${panX.toFixed(2)} (click to adjust)`}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const norm = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                    onPatchChannel('A1', { pan: Number(Math.max(-1, Math.min(1, norm)).toFixed(2)) });
                  }}
                >
                  <span
                    className="r21-fl-pan-dot"
                    style={{ left: `${50 + panX * 38}%` }}
                  />
                </div>

                <div className="r21-fl-bus-out">Bus 1</div>
                <div className="r21-fl-strip-label a1">Audio 1</div>
                <div className="r21-fl-strip-rsm">
                  <button
                    type="button"
                    className={`r21-fl-rsm-btn rec ${a1RecordArmed ? 'active' : ''}`}
                    onClick={() => setA1RecordArmed((v) => !v)}
                  >
                    R
                  </button>
                  <button
                    type="button"
                    className={`r21-fl-rsm-btn solo ${a1State.solo ? 'active' : ''}`}
                    onClick={() => onPatchChannel('A1', { solo: !a1State.solo })}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    className={`r21-fl-rsm-btn mute ${a1State.muted ? 'active' : ''}`}
                    onClick={() => onPatchChannel('A1', { muted: !a1State.muted })}
                  >
                    M
                  </button>
                </div>
                <div className="r21-fl-fader-db">{a1State.gainDb.toFixed(1)}</div>

                {/* Vertical Fader + dB Scale */}
                <div className="r21-fl-fader-area">
                  <div className="r21-fl-db-scale">
                    {DB_TICKS.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label="A1 Fader Gain"
                    data-testid="fairlight-a1-fader"
                    className="r21-fl-fader-input"
                    min={-48}
                    max={12}
                    step={0.5}
                    value={a1State.gainDb}
                    onChange={(e) => onPatchChannel('A1', { gainDb: Number(e.target.value) })}
                  />
                </div>
              </div>

              {/* Bus 1 Strip */}
              <div className="r21-fl-strip bus">
                <div className="r21-fl-strip-id bus">Bus1</div>
                <div className="r21-fl-slot-box muted">Master</div>
                <div className="r21-fl-fx-stack">
                  <span className="r21-fl-fx-chip muted">Limiter</span>
                  <span className="r21-fl-fx-chip muted">—</span>
                </div>
                <div className="r21-fl-order-pills">
                  <span className="pill-dy">DY</span>
                  <span className="pill-eq">EQ</span>
                </div>

                <div className="r21-fl-mini-graph" title="Master Dynamics">
                  <svg viewBox="0 0 44 26" className="r21-fl-mini-svg">
                    <line x1="2" y1="24" x2="42" y2="4" stroke="#eab308" strokeWidth="1.5" />
                  </svg>
                </div>

                <div className="r21-fl-mini-graph eq" title="Master EQ">
                  <svg viewBox="0 0 44 18" className="r21-fl-mini-svg">
                    <line x1="2" y1="9" x2="42" y2="9" stroke="#38bdf8" strokeWidth="1.3" />
                  </svg>
                </div>

                <div className="r21-fl-pan-box muted">
                  <span className="r21-fl-pan-dot" style={{ left: '50%' }} />
                </div>

                <div className="r21-fl-bus-out muted">Main</div>
                <div className="r21-fl-strip-label bus">Bus 1</div>
                <div className="r21-fl-strip-rsm">
                  <button
                    type="button"
                    className={`r21-fl-rsm-btn mute ${masterMuted ? 'active' : ''}`}
                    onClick={onMasterMuteToggle}
                  >
                    M
                  </button>
                </div>
                <div className="r21-fl-fader-db">{masterGainDb.toFixed(1)}</div>

                <div className="r21-fl-fader-area">
                  <div className="r21-fl-db-scale">
                    {DB_TICKS.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label="Bus 1 Master Fader"
                    data-testid="fairlight-bus1-fader"
                    className="r21-fl-fader-input"
                    min={-48}
                    max={12}
                    step={0.5}
                    value={masterGainDb}
                    onChange={(e) => onMasterGainChange(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
