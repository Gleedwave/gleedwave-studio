import {
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AudioWaveform,
  Circle,
  Hand,
  MousePointer,
  MousePointer2,
  Pause,
  Pencil,
  Play,
  Repeat,
  Rewind,
  Search,
  SkipBack,
} from 'lucide-react';
import {
  MIXER_INSERT_META,
  MUSICAL_KEYS,
  type AudioClip,
  type DawTrack,
  type EditMode,
  type MusicalKey,
  type TimelineMarker,
} from '../types';

export type HybridEditTool =
  | 'smart'
  | 'selector'
  | 'grabber'
  | 'trim'
  | 'pencil'
  | 'zoom';

export interface HybridDawStageProps {
  tracks: DawTrack[];
  clips: AudioClip[];
  markers: TimelineMarker[];
  selectedTrackId: string | null;
  selectedClipId: string | null;
  currentTimeSec: number;
  totalDurationSec: number;
  zoomPxPerSec: number;
  bpm: number;
  meter: string;
  musicalKey: MusicalKey;
  editMode: EditMode;
  isPlaying: boolean;
  isRecording: boolean;
  loopEnabled: boolean;
  trackLevels: Record<string, number>;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (clipId: string, trackId: string) => void;
  onScrub: (sec: number) => void;
  onTogglePlay: () => void;
  onPause: () => void;
  onSkipStart: () => void;
  onToggleRecord: () => void;
  onToggleLoop: () => void;
  onChangeEditMode: (mode: EditMode) => void;
  onChangeBpm: (bpm: number) => void;
  onChangeMeter: (meter: string) => void;
  onChangeKey: (key: MusicalKey) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onToggleArm: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volumeDb: number) => void;
  onChangeTrackPan: (trackId: string, pan: number) => void;
  onMoveClip: (clipId: string, nextStartSec: number) => void;
  onJumpToMarker: (marker: TimelineMarker) => void;
  onOpenTrackEqDrawer: (trackId: string) => void;
}

const EDIT_MODES: { id: EditMode; label: string }[] = [
  { id: 'shuffle', label: 'SHUFFLE' },
  { id: 'slip', label: 'SLIP' },
  { id: 'spot', label: 'SPOT' },
  { id: 'grid', label: 'GRID' },
];

const METER_OPTIONS = ['4/4', '3/4', '6/8', '5/4', '7/8'];

function getHybridTrackAccent(track: DawTrack, index: number): {
  primary: string;
  secondary?: string;
} {
  const name = track.name.toLowerCase();
  if (track.kind === 'vocal' || name.includes('vocal')) return { primary: '#3b82f6' };
  if (name.includes('guitar')) return { primary: '#a855f7' };
  if (track.kind === 'drums' || name.includes('drum')) {
    return { primary: '#22d3ee', secondary: '#e879f9' };
  }
  if (track.kind === 'bass' || name.includes('bass')) return { primary: '#f59e0b' };
  if (track.kind === 'synth' || name.includes('synth')) return { primary: '#06b6d4' };
  if (name.includes('lead') || track.kind === 'keys') return { primary: '#10b981' };
  const palette = ['#3b82f6', '#a855f7', '#22d3ee', '#f59e0b', '#06b6d4', '#10b981'];
  return { primary: track.color || palette[index % palette.length] };
}

function formatBigCounter(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function formatBarsBeats(sec: number, bpm: number, meter: string): string {
  const safeSec = Math.max(0, sec);
  const beatsPerBar = Math.max(2, Number(meter.split('/')[0]) || 4);
  const totalBeats = (safeSec * Math.max(40, bpm)) / 60;
  const bar = Math.floor(totalBeats / beatsPerBar) + 1;
  const beatInBar = Math.floor(totalBeats % beatsPerBar) + 1;
  const ticks = Math.floor((totalBeats - Math.floor(totalBeats)) * 960);
  return `${bar} | ${beatInBar} | ${String(ticks).padStart(3, '0')}`;
}

function formatRulerTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe - Math.floor(safe)) * 30);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}:00`;
}

function MiniPanKnob({
  value,
  onChange,
  accent,
  ariaLabel,
  size = 24,
}: {
  value: number;
  onChange: (next: number) => void;
  accent: string;
  ariaLabel: string;
  size?: number;
}) {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const clamped = Math.max(-1, Math.min(1, value));
  const angleDeg = clamped * 135;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: clamped };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const next = Math.max(-1, Math.min(1, dragRef.current.startVal + dy / 70));
    onChange(Number(next.toFixed(2)));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="hybrid-pan-knob"
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      title={`${ariaLabel}: ${clamped === 0 ? 'Center' : clamped < 0 ? `${Math.round(Math.abs(clamped) * 100)}% L` : `${Math.round(clamped * 100)}% R`} (drag vertically, double-click to reset)`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(0);
      }}
    >
      <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="11.5" fill="#171b24" stroke="rgba(255,255,255,0.14)" strokeWidth="1.2" />
        <circle cx="14" cy="14" r="8.5" fill="#0f1218" />
        <g transform={`rotate(${angleDeg} 14 14)`}>
          <line
            x1="14"
            y1="14"
            x2="14"
            y2="5.5"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
        <circle cx="14" cy="14" r="2" fill="#94a3b8" />
      </svg>
    </div>
  );
}

function MiniEqCurve({ track, accent }: { track: DawTrack; accent: string }) {
  const pathD = useMemo(() => {
    const bands = track.eq?.bands ?? [];
    const pts: { x: number; y: number }[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const freq = 20 * Math.pow(1000, t);
      let gain = 0;
      for (const b of bands) {
        if (!b.enabled) continue;
        const dist = Math.log2(Math.max(20, freq) / Math.max(20, b.freq));
        const width = Math.max(0.4, 1.5 / Math.max(0.3, b.q || 1));
        gain += b.gainDb * Math.exp(-(dist * dist) / (2 * width * width));
      }
      const clampedGain = Math.max(-12, Math.min(12, gain));
      const x = t * 56;
      const y = 16 - (clampedGain / 12) * 11;
      pts.push({ x, y });
    }
    return pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  }, [track.eq]);

  return (
    <svg className="hybrid-mini-eq-svg" viewBox="0 0 56 32" preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" y1="16" x2="56" y2="16" stroke="rgba(255,255,255,0.08)" strokeWidth="0.75" />
      <line x1="18" y1="0" x2="18" y2="32" stroke="rgba(255,255,255,0.05)" strokeWidth="0.75" />
      <line x1="38" y1="0" x2="38" y2="32" stroke="rgba(255,255,255,0.05)" strokeWidth="0.75" />
      <path d={`${pathD} L 56 32 L 0 32 Z`} fill={accent} fillOpacity="0.16" />
      <path d={pathD} fill="none" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function ClipWaveform({
  peaks,
  primary,
  secondary,
}: {
  peaks: number[];
  primary: string;
  secondary?: string;
}) {
  const safePeaks = peaks.length > 0 ? peaks : [0.2, 0.5, 0.8, 0.4, 0.65, 0.3, 0.7, 0.45];
  const w = Math.max(24, safePeaks.length * 3);
  const h = 42;
  const mid = h / 2;

  return (
    <svg
      className="hybrid-clip-wave-svg"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {safePeaks.map((amp, i) => {
        const clamped = Math.max(0.08, Math.min(1, amp));
        const barH = Math.max(3, clamped * (h - 6));
        const x = i * 3 + 0.6;
        const y = mid - barH / 2;
        const fill = secondary && i % 3 === 1 ? secondary : primary;
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width={1.8}
            height={barH}
            rx={0.8}
            fill={fill}
            opacity={0.9}
          />
        );
      })}
    </svg>
  );
}

export function HybridDawStage({
  tracks,
  clips,
  markers,
  selectedTrackId,
  selectedClipId,
  currentTimeSec,
  totalDurationSec,
  zoomPxPerSec,
  bpm,
  meter,
  musicalKey,
  editMode,
  isPlaying,
  isRecording,
  loopEnabled,
  trackLevels,
  onSelectTrack,
  onSelectClip,
  onScrub,
  onTogglePlay,
  onPause,
  onSkipStart,
  onToggleRecord,
  onToggleLoop,
  onChangeEditMode,
  onChangeBpm,
  onChangeMeter,
  onChangeKey,
  onToggleMute,
  onToggleSolo,
  onToggleArm,
  onChangeTrackVolume,
  onChangeTrackPan,
  onMoveClip,
  onJumpToMarker,
  onOpenTrackEqDrawer,
}: HybridDawStageProps) {
  const [activeTool, setActiveTool] = useState<HybridEditTool>('smart');
  const [dragClip, setDragClip] = useState<{
    clipId: string;
    startClientX: number;
    origStartSec: number;
  } | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  const beatsPerBar = Math.max(2, Number(meter.split('/')[0]) || 4);
  const barSec = (60 / Math.max(40, bpm)) * beatsPerBar;
  const pxPerSec = Math.max(16, zoomPxPerSec * 1.15);
  const totalSec = Math.max(48, totalDurationSec + 12, barSec * 22);
  const timelineWidthPx = Math.max(820, Math.round(totalSec * pxPerSec));
  const playheadX = Math.max(0, Math.min(timelineWidthPx, currentTimeSec * pxPerSec));

  const barMarks = useMemo(() => {
    const marks: { bar: number; sec: number; x: number }[] = [];
    const totalBars = Math.ceil(totalSec / barSec);
    for (let b = 1; b <= totalBars; b += 2) {
      const sec = (b - 1) * barSec;
      marks.push({ bar: b, sec, x: sec * pxPerSec });
    }
    return marks;
  }, [totalSec, barSec, pxPerSec]);

  const selectedTrack =
    tracks.find((t) => t.id === selectedTrackId) ?? tracks[0] ?? null;

  const handleRulerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    onScrub(Number((x / pxPerSec).toFixed(3)));
  };

  const handleClipPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    clip: AudioClip,
  ) => {
    e.stopPropagation();
    onSelectClip(clip.id, clip.trackId);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragClip({
      clipId: clip.id,
      startClientX: e.clientX,
      origStartSec: clip.startSec,
    });
  };

  const handleClipPointerMove = (
    e: ReactPointerEvent<HTMLDivElement>,
    clip: AudioClip,
  ) => {
    if (!dragClip || dragClip.clipId !== clip.id) return;
    const dxSec = (e.clientX - dragClip.startClientX) / pxPerSec;
    const nextStart = Math.max(0, Number((dragClip.origStartSec + dxSec).toFixed(2)));
    onMoveClip(clip.id, nextStart);
  };

  const handleClipPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragClip) return;
    setDragClip(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return (
    <section
      id="hybrid-daw-card"
      className="hybrid-daw-card"
      aria-label="Gleedwave Hybrid Multi-Track DAW"
    >
      {/* 1. Internal Header / Transport & Tools Strip */}
      <div className="hybrid-daw-toolbar">
        {/* Big Counter */}
        <div className="hybrid-big-counter" aria-label="Session Transport Counter">
          <span id="hybrid-big-counter-time" className="hybrid-big-counter-time mono">
            {formatBigCounter(currentTimeSec)}
          </span>
          <div className="hybrid-big-counter-sub">
            <span className="hybrid-big-counter-label">Bars|Beats</span>
            <span className="hybrid-big-counter-bars mono">
              {formatBarsBeats(currentTimeSec, bpm, meter)}
            </span>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="hybrid-toolbar-group" role="group" aria-label="Transport Controls">
          <button
            id="hybrid-transport-rtz"
            type="button"
            className="hybrid-tool-btn"
            onClick={onSkipStart}
            title="Return to Zero"
            aria-label="Return to Zero"
          >
            <SkipBack size={13} />
          </button>
          <button
            id="hybrid-transport-rew"
            type="button"
            className="hybrid-tool-btn"
            onClick={() => onScrub(Math.max(0, currentTimeSec - barSec))}
            title="Rewind 1 Bar"
            aria-label="Rewind 1 Bar"
          >
            <Rewind size={13} />
          </button>
          <button
            id="hybrid-transport-play"
            type="button"
            className={`hybrid-tool-btn ${isPlaying ? 'active-blue' : ''}`}
            onClick={onTogglePlay}
            title={isPlaying ? 'Playing (Space)' : 'Play (Space)'}
            aria-label="Play"
            aria-pressed={isPlaying}
          >
            <Play size={13} fill="currentColor" />
          </button>
          <button
            id="hybrid-transport-pause"
            type="button"
            className="hybrid-tool-btn"
            onClick={onPause}
            title="Pause"
            aria-label="Pause"
          >
            <Pause size={13} />
          </button>
          <button
            id="hybrid-transport-record"
            type="button"
            className={`hybrid-tool-btn record ${isRecording ? 'active-red' : ''}`}
            onClick={onToggleRecord}
            title="Record"
            aria-label="Record"
            aria-pressed={isRecording}
          >
            <Circle size={11} fill="currentColor" />
          </button>
          <button
            id="hybrid-transport-loop"
            type="button"
            className={`hybrid-tool-btn ${loopEnabled ? 'active-blue' : ''}`}
            onClick={onToggleLoop}
            title="Loop Playback"
            aria-label="Loop Playback"
            aria-pressed={loopEnabled}
          >
            <Repeat size={13} />
          </button>
        </div>

        {/* Editing Tools */}
        <div className="hybrid-toolbar-group" role="group" aria-label="Edit Tools">
          {(
            [
              { id: 'smart', label: 'Smart Tool', Icon: MousePointer2 },
              { id: 'selector', label: 'Selector Tool', Icon: MousePointer },
              { id: 'grabber', label: 'Grabber Tool', Icon: Hand },
              { id: 'trim', label: 'Trim Tool', Icon: AudioWaveform },
              { id: 'pencil', label: 'Pencil Tool', Icon: Pencil },
              { id: 'zoom', label: 'Zoom Tool', Icon: Search },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`hybrid-tool-btn ${activeTool === id ? 'active-blue' : ''}`}
              onClick={() => setActiveTool(id)}
              title={label}
              aria-label={label}
              aria-pressed={activeTool === id}
            >
              <Icon size={13} />
            </button>
          ))}
        </div>

        {/* Edit Modes (SHUFFLE / SLIP / SPOT / GRID) */}
        <div className="hybrid-edit-modes" role="group" aria-label="Edit Mode">
          {EDIT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`hybrid-mode-chip ${editMode === m.id ? 'active' : ''}`}
              onClick={() => onChangeEditMode(m.id)}
              aria-pressed={editMode === m.id}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* BPM / Meter / Key Pills */}
        <div className="hybrid-meta-pills">
          <label className="hybrid-meta-pill mono" title="Session Tempo (BPM)">
            <input
              id="hybrid-bpm-input"
              type="number"
              min={40}
              max={240}
              value={bpm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onChangeBpm(Math.max(40, Math.min(240, Math.round(v))));
              }}
              aria-label="Tempo BPM"
            />
            <span>BPM</span>
          </label>

          <select
            id="hybrid-meter-select"
            className="hybrid-meta-select mono"
            value={meter}
            onChange={(e) => onChangeMeter(e.target.value)}
            aria-label="Time Signature"
          >
            {METER_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            id="hybrid-key-select"
            className="hybrid-meta-select"
            value={musicalKey}
            onChange={(e) => onChangeKey(e.target.value as MusicalKey)}
            aria-label="Musical Key"
          >
            {MUSICAL_KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 2. 3-Column DAW Workspace (Track Headers | Timeline Ruler & Clips | Compact Inspector) */}
      <div className="hybrid-daw-body">
        {/* Left Track Headers */}
        <div className="hybrid-track-headers-col">
          <div className="hybrid-corner-head">
            <span>Tracks</span>
            <span className="mono">{tracks.length}</span>
          </div>
          <div className="hybrid-track-headers-list">
            {tracks.map((track, idx) => {
              const accent = getHybridTrackAccent(track, idx);
              const isSelected = track.id === selectedTrack?.id;
              const level = trackLevels[track.id] ?? (isPlaying ? 0.42 : 0.24);
              const meterPct = Math.max(8, Math.min(100, Math.round(level * 100)));

              return (
                <div
                  key={track.id}
                  className={`hybrid-track-header ${isSelected ? 'selected' : ''}`}
                  onClick={() => onSelectTrack(track.id)}
                >
                  <span
                    className="hybrid-track-accent-bar"
                    style={{ backgroundColor: accent.primary }}
                    aria-hidden="true"
                  />
                  <div className="hybrid-track-header-main">
                    <div className="hybrid-track-title-row">
                      <span className="hybrid-track-name">{track.name}</span>
                    </div>
                    <div className="hybrid-track-controls-row">
                      <div className="hybrid-msr-group" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className={`hybrid-msr-btn mute ${track.muted ? 'active' : ''}`}
                          onClick={() => onToggleMute(track.id)}
                          aria-pressed={track.muted}
                          title="Mute"
                        >
                          M
                        </button>
                        <button
                          type="button"
                          className={`hybrid-msr-btn solo ${track.solo ? 'active' : ''}`}
                          onClick={() => onToggleSolo(track.id)}
                          aria-pressed={track.solo}
                          title="Solo"
                        >
                          S
                        </button>
                        <button
                          type="button"
                          className={`hybrid-msr-btn arm ${track.armed ? 'active' : ''}`}
                          onClick={() => onToggleArm(track.id)}
                          aria-pressed={track.armed}
                          title="Record Arm"
                        >
                          R
                        </button>
                      </div>

                      <div className="hybrid-track-meter" aria-hidden="true">
                        <div className="hybrid-track-meter-bar">
                          <div
                            className="hybrid-track-meter-fill"
                            style={{ width: `${meterPct}%` }}
                          />
                        </div>
                        <div className="hybrid-track-meter-bar">
                          <div
                            className="hybrid-track-meter-fill"
                            style={{ width: `${Math.max(6, Math.round(meterPct * 0.9))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="hybrid-track-pan-col" onClick={(e) => e.stopPropagation()}>
                    <MiniPanKnob
                      value={track.pan}
                      accent={accent.primary}
                      ariaLabel={`${track.name} Pan`}
                      onChange={(p) => onChangeTrackPan(track.id, p)}
                    />
                    <span className="hybrid-pan-caption">Pan</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Center Timeline Ruler + Multi-Track Waveforms */}
        <div className="hybrid-timeline-scroll" ref={timelineScrollRef}>
          <div className="hybrid-timeline-canvas" style={{ width: `${timelineWidthPx}px` }}>
            {/* Ruler + Markers */}
            <div
              className="hybrid-timeline-ruler"
              onPointerDown={handleRulerPointerDown}
              role="slider"
              aria-label="Timeline playhead scrub"
              aria-valuemin={0}
              aria-valuemax={Math.round(totalSec)}
              aria-valuenow={Math.round(currentTimeSec)}
              tabIndex={0}
            >
              <div className="hybrid-ruler-bars">
                {barMarks.map((m) => (
                  <div
                    key={m.bar}
                    className="hybrid-ruler-tick"
                    style={{ left: `${m.x}px` }}
                  >
                    <span className="hybrid-ruler-bar-num mono">{m.bar}</span>
                    <span className="hybrid-ruler-time mono">{formatRulerTime(m.sec)}</span>
                  </div>
                ))}
              </div>

              <div className="hybrid-ruler-markers">
                {markers.map((mk) => (
                  <button
                    key={mk.id}
                    type="button"
                    className="hybrid-marker-flag"
                    style={{ left: `${mk.timeSec * pxPerSec}px` }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onJumpToMarker(mk);
                    }}
                    title={`Jump to ${mk.name}`}
                  >
                    <span
                      className="hybrid-marker-dot"
                      style={{ backgroundColor: mk.color || '#a855f7' }}
                    />
                    <span>{mk.name}</span>
                  </button>
                ))}
              </div>

              <div
                className="hybrid-playhead-cap"
                style={{ transform: `translateX(${playheadX}px)` }}
                aria-hidden="true"
              />
            </div>

            {/* Track Lanes */}
            <div className="hybrid-lanes-wrap">
              {/* Vertical Bar Grid Lines */}
              <div className="hybrid-grid-lines" aria-hidden="true">
                {barMarks.map((m) => (
                  <div
                    key={m.bar}
                    className="hybrid-grid-line"
                    style={{ left: `${m.x}px` }}
                  />
                ))}
              </div>

              {tracks.map((track, idx) => {
                const accent = getHybridTrackAccent(track, idx);
                const trackClips = clips.filter((c) => c.trackId === track.id);
                const isSelected = track.id === selectedTrack?.id;
                return (
                  <div
                    key={track.id}
                    className={`hybrid-track-lane ${isSelected ? 'selected' : ''}`}
                    onClick={() => onSelectTrack(track.id)}
                  >
                    {trackClips.map((clip) => {
                      const leftPx = clip.startSec * pxPerSec;
                      const widthPx = Math.max(48, clip.durationSec * pxPerSec);
                      const isClipSel = clip.id === selectedClipId;
                      return (
                        <div
                          key={clip.id}
                          className={`hybrid-clip ${isClipSel ? 'selected' : ''}`}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                            borderColor: `${accent.primary}aa`,
                            background: `linear-gradient(180deg, ${accent.primary}30 0%, ${accent.primary}18 100%)`,
                          }}
                          onPointerDown={(e) => handleClipPointerDown(e, clip)}
                          onPointerMove={(e) => handleClipPointerMove(e, clip)}
                          onPointerUp={handleClipPointerUp}
                          onPointerCancel={handleClipPointerUp}
                          title={`${clip.name} (${clip.durationSec.toFixed(1)}s)`}
                        >
                          <span className="hybrid-clip-label">{clip.name}</span>
                          <ClipWaveform
                            peaks={clip.peaks}
                            primary={accent.primary}
                            secondary={accent.secondary}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              {/* Full-Height Vertical White Playhead Line */}
              <div
                className="hybrid-playhead-line"
                style={{ transform: `translateX(${playheadX}px)` }}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* Right Compact Inspector Strips */}
        <aside className="hybrid-inspector-col" aria-label="Track Inspector Strips">
          <div className="hybrid-inspector-head">
            <div className="hybrid-inspector-master-row">
              <span className="hybrid-inspector-lbl">Gain</span>
              <input
                type="range"
                min={-48}
                max={6}
                step={0.5}
                value={selectedTrack?.volumeDb ?? -3}
                onChange={(e) => {
                  if (selectedTrack) {
                    onChangeTrackVolume(selectedTrack.id, Number(e.target.value));
                  }
                }}
                className="hybrid-mini-slider"
                aria-label="Selected track gain"
              />
              <span className="hybrid-inspector-lbl">Pan</span>
            </div>
          </div>

          <div className="hybrid-inspector-rows">
            {tracks.map((track, idx) => {
              const accent = getHybridTrackAccent(track, idx);
              const isSelected = track.id === selectedTrack?.id;
              const slot0 = track.insertSlots[0] ?? null;
              const slot1 = track.insertSlots[1] ?? null;

              return (
                <div
                  key={track.id}
                  className={`hybrid-inspector-strip ${isSelected ? 'selected' : ''}`}
                  onClick={() => onSelectTrack(track.id)}
                >
                  <div className="hybrid-inspector-left">
                    <div className="hybrid-inspector-top-ctrl" onClick={(e) => e.stopPropagation()}>
                      <MiniPanKnob
                        value={track.pan}
                        accent={accent.primary}
                        ariaLabel={`${track.name} Inspector Pan`}
                        size={20}
                        onChange={(p) => onChangeTrackPan(track.id, p)}
                      />
                      <input
                        type="range"
                        min={-48}
                        max={6}
                        step={0.5}
                        value={track.volumeDb}
                        onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                        className="hybrid-mini-slider"
                        aria-label={`${track.name} gain`}
                      />
                    </div>
                    <div className="hybrid-inspector-inserts" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={`hybrid-insert-pill ${slot0 ? 'filled' : ''}`}
                        onClick={() => onOpenTrackEqDrawer(track.id)}
                        title={slot0 ? MIXER_INSERT_META[slot0].fullName : 'Add Insert Effect'}
                      >
                        {slot0 ? MIXER_INSERT_META[slot0].shortLabel : '+'}
                      </button>
                      <button
                        type="button"
                        className={`hybrid-insert-pill ${slot1 ? 'filled' : ''}`}
                        onClick={() => onOpenTrackEqDrawer(track.id)}
                        title={slot1 ? MIXER_INSERT_META[slot1].fullName : 'Add Insert Effect'}
                      >
                        {slot1 ? MIXER_INSERT_META[slot1].shortLabel : '+'}
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="hybrid-mini-eq-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTrackEqDrawer(track.id);
                    }}
                    title={`Open Pro EQ for ${track.name}`}
                    aria-label={`Open Pro EQ for ${track.name}`}
                  >
                    <MiniEqCurve track={track} accent={accent.primary} />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </section>
  );
}
