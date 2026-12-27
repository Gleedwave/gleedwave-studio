import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  AudioWaveform,
  Copy,
  Disc3,
  Drum,
  Guitar,
  Magnet,
  Mic,
  Music2,
  Piano,
  Plus,
  Scissors,
  Sliders,
  Trash2,
  Waves,
} from 'lucide-react';
import {
  TRACK_KIND_META,
  formatShortTime,
  type AudioClip,
  type DawTrack,
  type TrackKind,
} from '../types';

interface TimelineWorkspaceProps {
  tracks: DawTrack[];
  clips: AudioClip[];
  selectedTrackId: string | null;
  selectedClipId: string | null;
  currentTimeSec: number;
  totalDurationSec: number;
  zoomPxPerSec: number;
  snapEnabled: boolean;
  bpm: number;
  trackLevels: Record<string, number>;
  isRecording: boolean;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (clipId: string, trackId: string) => void;
  onScrub: (sec: number) => void;
  onToggleRecordArm: () => void;
  onSplitAtPlayhead: () => void;
  onDuplicateClip: () => void;
  onDeleteClip: () => void;
  onAddTrack: (kind: TrackKind) => void;
  onDeleteTrack: (trackId: string) => void;
  onMoveTrack: (trackId: string, dir: -1 | 1) => void;
  onRenameTrack: (trackId: string, name: string) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volumeDb: number) => void;
  onMoveClip: (clipId: string, nextStartSec: number) => void;
  onToggleSnap: () => void;
  onChangeZoom: (pxPerSec: number) => void;
  onOpenTrackEq: (trackId: string) => void;
  onOpenTrackDetailsMobile: (trackId: string) => void;
}

export function TrackKindIcon({ kind, size = 15 }: { kind: TrackKind; size?: number }) {
  switch (kind) {
    case 'vocal':
      return <Mic size={size} />;
    case 'instrument':
      return <Guitar size={size} />;
    case 'drums':
      return <Drum size={size} />;
    case 'bass':
      return <Music2 size={size} />;
    case 'synth':
      return <Waves size={size} />;
    case 'keys':
      return <Piano size={size} />;
    case 'audio':
    default:
      return <AudioWaveform size={size} />;
  }
}

const ADD_TRACK_KINDS: TrackKind[] = [
  'audio',
  'vocal',
  'instrument',
  'drums',
  'bass',
  'synth',
  'keys',
];

function ClipWaveformSvg({ peaks, color }: { peaks: number[]; color: string }) {
  const count = Math.max(12, peaks.length);
  const w = count * 4;
  const h = 44;
  const mid = h / 2;

  return (
    <svg
      className="audio-clip-wave-svg"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {peaks.map((amp, i) => {
        const barH = Math.max(3, amp * (h - 6));
        const x = i * 4 + 1;
        const y = mid - barH / 2;
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width={2.2}
            height={barH}
            rx={1}
            fill={color}
            opacity={0.85}
          />
        );
      })}
    </svg>
  );
}

export function TimelineWorkspace({
  tracks,
  clips,
  selectedTrackId,
  selectedClipId,
  currentTimeSec,
  totalDurationSec,
  zoomPxPerSec,
  snapEnabled,
  bpm,
  trackLevels,
  isRecording,
  onSelectTrack,
  onSelectClip,
  onScrub,
  onToggleRecordArm,
  onSplitAtPlayhead,
  onDuplicateClip,
  onDeleteClip,
  onAddTrack,
  onDeleteTrack,
  onMoveTrack,
  onRenameTrack,
  onToggleMute,
  onToggleSolo,
  onChangeTrackVolume,
  onMoveClip,
  onToggleSnap,
  onChangeZoom,
  onOpenTrackEq,
  onOpenTrackDetailsMobile,
}: TimelineWorkspaceProps) {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [dragClip, setDragClip] = useState<{
    id: string;
    startClientX: number;
    origStartSec: number;
  } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const lanesScrollRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [addMenuOpen]);

  const timelineSeconds = Math.max(60, Math.ceil(totalDurationSec + 10));
  const timelineWidthPx = Math.max(760, Math.round(timelineSeconds * zoomPxPerSec));
  const playheadLeftPx = Math.max(0, currentTimeSec * zoomPxPerSec);

  const tickStepSec = zoomPxPerSec >= 34 ? 5 : zoomPxPerSec >= 18 ? 10 : 15;
  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let s = 0; s <= timelineSeconds; s += tickStepSec) {
      arr.push(s);
    }
    return arr;
  }, [timelineSeconds, tickStepSec]);

  const scrubFromClientX = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = Math.max(0, clientX - rect.left);
    const sec = Math.max(0, Math.min(timelineSeconds, relX / zoomPxPerSec));
    onScrub(sec);
  };

  const handleRulerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    setScrubbing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    setScrubbing(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleClipPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    clip: AudioClip,
  ) => {
    e.stopPropagation();
    onSelectClip(clip.id, clip.trackId);
    setDragClip({
      id: clip.id,
      startClientX: e.clientX,
      origStartSec: clip.startSec,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleClipPointerMove = (
    e: ReactPointerEvent<HTMLDivElement>,
    clip: AudioClip,
  ) => {
    if (!dragClip || dragClip.id !== clip.id) return;
    const dx = e.clientX - dragClip.startClientX;
    let nextSec = Math.max(0, dragClip.origStartSec + dx / zoomPxPerSec);
    if (snapEnabled) {
      const beatSec = 60 / Math.max(40, bpm);
      nextSec = Math.round(nextSec / beatSec) * beatSec;
    }
    onMoveClip(clip.id, Number(nextSec.toFixed(3)));
  };

  const handleClipPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragClip) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDragClip(null);
    }
  };

  const zoomFactor = (zoomPxPerSec / 18).toFixed(1).replace(/\.0$/, '');

  return (
    <section className="audio-timeline-shell" aria-label="Multi-Track Timeline">
      {/* Compact Toolbar Above Ruler */}
      <div className="audio-timeline-toolbar">
        <div className="audio-tl-tool-group">
          <button
            id="audio-tl-record-btn"
            type="button"
            className={`audio-tl-btn ${isRecording ? 'danger-active' : ''}`}
            onClick={onToggleRecordArm}
            title="Record / Arm track"
            aria-label="Record or Arm track"
          >
            <Mic size={14} />
          </button>

          <button
            id="audio-tl-split-btn"
            type="button"
            className="audio-tl-btn"
            disabled={!selectedClipId}
            onClick={onSplitAtPlayhead}
            title="Split clip at playhead"
            aria-label="Split clip at playhead"
          >
            <Scissors size={14} />
          </button>

          <button
            id="audio-tl-duplicate-btn"
            type="button"
            className="audio-tl-btn"
            disabled={!selectedClipId}
            onClick={onDuplicateClip}
            title="Duplicate selected clip"
            aria-label="Duplicate selected clip"
          >
            <Copy size={14} />
          </button>

          <button
            id="audio-tl-delete-clip-btn"
            type="button"
            className="audio-tl-btn"
            disabled={!selectedClipId}
            onClick={onDeleteClip}
            title="Delete selected clip"
            aria-label="Delete selected clip"
          >
            <Trash2 size={14} />
          </button>

          <div className="audio-add-track-wrap" ref={addMenuRef}>
            <button
              id="audio-add-track-btn"
              type="button"
              className="audio-tl-add-btn"
              aria-expanded={addMenuOpen}
              onClick={() => setAddMenuOpen((v) => !v)}
            >
              <Plus size={14} />
              <span>Add Track</span>
            </button>

            {addMenuOpen && (
              <div className="audio-dropdown-menu" role="menu">
                {ADD_TRACK_KINDS.map((kind) => (
                  <button
                    key={kind}
                    id={`audio-add-track-${kind}`}
                    type="button"
                    role="menuitem"
                    className="audio-dropdown-item"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onAddTrack(kind);
                    }}
                  >
                    <span
                      className="audio-color-dot"
                      style={{ backgroundColor: TRACK_KIND_META[kind].color }}
                    />
                    <TrackKindIcon kind={kind} size={13} />
                    <span>{TRACK_KIND_META[kind].label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="audio-tl-right-group">
          <button
            id="audio-snap-toggle"
            type="button"
            className={`audio-tl-btn ${snapEnabled ? 'active' : ''}`}
            onClick={onToggleSnap}
            title={snapEnabled ? 'Grid Snap ON' : 'Grid Snap OFF'}
            aria-label="Toggle Grid Snap"
            aria-pressed={snapEnabled}
          >
            <Magnet size={14} />
          </button>

          <div className="audio-tl-zoom">
            <input
              id="audio-tl-zoom-slider"
              type="range"
              min={10}
              max={90}
              step={1}
              value={zoomPxPerSec}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="audio-range compact"
              aria-label="Timeline horizontal zoom"
            />
            <span className="mono audio-tl-zoom-val">{zoomFactor}x</span>
          </div>
        </div>
      </div>

      {/* Main Split: Track Headers Column + Scrollable Lanes & Ruler */}
      <div className="audio-timeline-grid">
        {/* Left: Track Headers */}
        <div className="audio-headers-col">
          <div className="audio-headers-corner">
            <span>Tracks ({tracks.length})</span>
          </div>
          <div className="audio-headers-list">
            {tracks.map((track, idx) => {
              const selected = track.id === selectedTrackId;
              const lvl = trackLevels[track.id] ?? 0;
              const meterPct = Math.round(Math.min(100, lvl * 100));
              const isEditing = editingTrackId === track.id;

              return (
                <div
                  key={track.id}
                  id={`audio-track-header-${track.id}`}
                  className={`audio-track-header ${selected ? 'selected' : ''} ${
                    track.muted ? 'muted' : ''
                  }`}
                  onClick={() => onSelectTrack(track.id)}
                >
                  <div className="audio-th-top">
                    <span
                      className="audio-th-icon"
                      style={{ color: track.color, borderColor: `${track.color}44` }}
                    >
                      <TrackKindIcon kind={track.kind} size={14} />
                    </span>

                    <div className="audio-th-title-wrap">
                      {isEditing ? (
                        <input
                          type="text"
                          className="audio-th-rename-input"
                          value={editingDraft}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setEditingDraft(e.target.value)}
                          onBlur={() => {
                            if (editingDraft.trim()) {
                              onRenameTrack(track.id, editingDraft.trim());
                            }
                            setEditingTrackId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (editingDraft.trim()) {
                                onRenameTrack(track.id, editingDraft.trim());
                              }
                              setEditingTrackId(null);
                            } else if (e.key === 'Escape') {
                              setEditingTrackId(null);
                            }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="audio-th-name"
                          title="Click to rename track"
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingTrackId(track.id);
                            setEditingDraft(track.name);
                          }}
                        >
                          {track.name}
                        </button>
                      )}
                      <span className="audio-th-type">
                        {TRACK_KIND_META[track.kind].typeLabel}
                      </span>
                    </div>

                    <div className="audio-th-actions">
                      <button
                        type="button"
                        className="audio-th-mini-btn mobile-details-trigger"
                        title="Track Details"
                        aria-label={`Inspect ${track.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTrackDetailsMobile(track.id);
                        }}
                      >
                        <Sliders size={12} />
                      </button>
                      <button
                        type="button"
                        className="audio-th-mini-btn"
                        disabled={idx === 0}
                        title="Move track up"
                        aria-label={`Move ${track.name} up`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveTrack(track.id, -1);
                        }}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="audio-th-mini-btn"
                        disabled={idx === tracks.length - 1}
                        title="Move track down"
                        aria-label={`Move ${track.name} down`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveTrack(track.id, 1);
                        }}
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        id={`audio-track-delete-${track.id}`}
                        type="button"
                        className="audio-th-mini-btn danger"
                        disabled={tracks.length <= 1}
                        title="Delete track"
                        aria-label={`Delete ${track.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTrack(track.id);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  <div className="audio-th-controls">
                    <button
                      id={`audio-track-mute-${track.id}`}
                      type="button"
                      className={`audio-ms-btn mute ${track.muted ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleMute(track.id);
                      }}
                      aria-pressed={track.muted}
                      title="Mute track"
                    >
                      M
                    </button>

                    <button
                      id={`audio-track-solo-${track.id}`}
                      type="button"
                      className={`audio-ms-btn solo ${track.solo ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSolo(track.id);
                      }}
                      aria-pressed={track.solo}
                      title="Solo track"
                    >
                      S
                    </button>

                    <input
                      id={`audio-track-vol-${track.id}`}
                      type="range"
                      min={-48}
                      max={6}
                      step={0.1}
                      value={track.volumeDb}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                      className="audio-range track-vol"
                      style={{ accentColor: track.color }}
                      aria-label={`${track.name} volume`}
                    />

                    <span className="audio-th-db mono">{track.volumeDb.toFixed(1)} dB</span>
                  </div>

                  {/* Subtle live track peak meter */}
                  <div className="audio-th-meter" aria-hidden="true">
                    <div
                      className="audio-th-meter-fill"
                      style={{ width: `${meterPct}%`, backgroundColor: track.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Scrollable Ruler + Clip Lanes + Playhead */}
        <div className="audio-lanes-scroll" ref={lanesScrollRef}>
          <div className="audio-lanes-inner" style={{ width: `${timelineWidthPx}px` }}>
            {/* Time Ruler */}
            <div
              id="audio-timeline-ruler"
              ref={rulerRef}
              className="audio-ruler"
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
              onPointerCancel={handleRulerPointerUp}
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="audio-ruler-tick"
                  style={{ left: `${sec * zoomPxPerSec}px` }}
                >
                  <span className="mono">{formatShortTime(sec)}</span>
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            <div className="audio-lanes-body">
              {tracks.map((track) => {
                const selected = track.id === selectedTrackId;
                const trackClips = clips.filter((c) => c.trackId === track.id);
                return (
                  <div
                    key={track.id}
                    className={`audio-track-lane ${selected ? 'selected' : ''} ${
                      track.muted ? 'muted' : ''
                    }`}
                    onClick={() => onSelectTrack(track.id)}
                  >
                    {trackClips.map((clip) => {
                      const isClipSel = clip.id === selectedClipId;
                      const leftPx = clip.startSec * zoomPxPerSec;
                      const widthPx = Math.max(44, clip.durationSec * zoomPxPerSec);
                      return (
                        <div
                          key={clip.id}
                          id={`audio-clip-${clip.id}`}
                          className={`audio-clip ${isClipSel ? 'selected' : ''}`}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                            borderColor: track.color,
                            background: `linear-gradient(180deg, ${track.color}2b 0%, ${track.color}14 100%)`,
                          }}
                          onPointerDown={(e) => handleClipPointerDown(e, clip)}
                          onPointerMove={(e) => handleClipPointerMove(e, clip)}
                          onPointerUp={handleClipPointerUp}
                          onPointerCancel={handleClipPointerUp}
                        >
                          <span
                            className="audio-clip-accent-bar"
                            style={{ backgroundColor: track.color }}
                          />
                          <div className="audio-clip-header">
                            <span className="audio-clip-name">{clip.name}</span>
                            <button
                              type="button"
                              className="audio-clip-fx-badge"
                              style={{ backgroundColor: `${track.color}38`, color: '#ffffff' }}
                              title="Open Pro EQ for this track"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTrackEq(track.id);
                              }}
                            >
                              fx
                            </button>
                          </div>
                          <div className="audio-clip-wave-wrap">
                            <ClipWaveformSvg peaks={clip.peaks} color={track.color} />
                          </div>
                        </div>
                      );
                    })}

                    {trackClips.length === 0 && (
                      <div className="audio-lane-empty-hint">
                        <Disc3 size={12} />
                        <span>Drop audio from Library or Record onto this track</span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Glowing vertical playhead */}
              <div
                id="audio-playhead"
                className="audio-playhead"
                style={{ left: `${playheadLeftPx}px` }}
                aria-hidden="true"
              >
                <span className="audio-playhead-cap" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
