import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Flag,
  History,
  Music,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  createId,
  formatShortTime,
  type DawTrack,
  type GridResolution,
  type MidiNote,
  type TimelineMarker,
} from '../types';

export type BottomDockTab = 'midi' | 'markers' | 'history';

export interface UndoHistoryItem {
  id: string;
  label: string;
  timestamp: number;
}

interface EditBottomDockProps {
  open: boolean;
  activeTab: BottomDockTab;
  heightPx: number;
  selectedTrack: DawTrack | null;
  bpm: number;
  meter: string;
  gridResolution: GridResolution;
  currentTimeSec: number;
  midiNotes: MidiNote[];
  markers: TimelineMarker[];
  undoHistory: UndoHistoryItem[];
  onChangeTab: (tab: BottomDockTab) => void;
  onChangeHeight: (h: number) => void;
  onToggleOpen: () => void;
  onAddMidiNote: (note: MidiNote) => void;
  onUpdateMidiNote: (noteId: string, patch: Partial<MidiNote>) => void;
  onDeleteMidiNote: (noteId: string) => void;
  onPreviewMidiNote: (pitch: number, velocity?: number) => void;
  onScrub: (sec: number) => void;
  onJumpToMarker: (marker: TimelineMarker) => void;
  onAddMarker: (name?: string) => void;
  onDeleteMarker: (markerId: string) => void;
  onRollbackToHistoryIndex: (index: number) => void;
}

const MIN_PITCH = 48; // C3
const MAX_PITCH = 72; // C5
const TOTAL_PITCHES = MAX_PITCH - MIN_PITCH + 1;
const ROW_H = 14;
const TOTAL_BEATS = 32; // 8 bars of 4/4
const BEAT_W = 40;
const GRID_W = TOTAL_BEATS * BEAT_W;
const GRID_H = TOTAL_PITCHES * ROW_H;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function isBlackKey(pitch: number): boolean {
  const n = pitch % 12;
  return n === 1 || n === 3 || n === 6 || n === 8 || n === 10;
}

function pitchName(pitch: number): string {
  const octave = Math.floor(pitch / 12) - 1;
  return `${NOTE_NAMES[pitch % 12]}${octave}`;
}

function resolutionToBeats(res: GridResolution): number {
  switch (res) {
    case '1/4':
      return 1;
    case '1/8':
      return 0.5;
    case '1/32':
      return 0.125;
    case '1/16':
    default:
      return 0.25;
  }
}

export function EditBottomDock({
  open,
  activeTab,
  heightPx,
  selectedTrack,
  bpm,
  meter,
  gridResolution,
  currentTimeSec,
  midiNotes,
  markers,
  undoHistory,
  onChangeTab,
  onChangeHeight,
  onToggleOpen,
  onAddMidiNote,
  onUpdateMidiNote,
  onDeleteMidiNote,
  onPreviewMidiNote,
  onScrub,
  onJumpToMarker,
  onAddMarker,
  onDeleteMarker,
  onRollbackToHistoryIndex,
}: EditBottomDockProps) {
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [newMarkerName, setNewMarkerName] = useState('');
  const [dragState, setDragState] = useState<{
    noteId: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origBeat: number;
    origPitch: number;
    origDur: number;
  } | null>(null);
  const [resizingDock, setResizingDock] = useState<{
    startY: number;
    origH: number;
  } | null>(null);

  const rollGridRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLElement | null>(null);

  const rawTrackId = selectedTrack?.id ?? 'trk-synth';
  const trackColor = selectedTrack?.color ?? '#d946ef';

  const { displayTrackId, trackNotes } = useMemo(() => {
    const own = midiNotes.filter((n) => n.trackId === rawTrackId);
    if (own.length > 0) return { displayTrackId: rawTrackId, trackNotes: own };
    const fallbackId = midiNotes[0]?.trackId ?? rawTrackId;
    return {
      displayTrackId: fallbackId,
      trackNotes: midiNotes.filter((n) => n.trackId === fallbackId),
    };
  }, [midiNotes, rawTrackId]);

  const beatSec = 60 / Math.max(40, bpm);
  const playheadBeat = currentTimeSec / beatSec;
  const playheadX = Math.max(0, Math.min(GRID_W, playheadBeat * BEAT_W));
  const stepBeats = resolutionToBeats(gridResolution);
  const beatsPerBar = Math.max(2, Number(meter.split('/')[0]) || 4);

  // Keyboard Delete / Backspace to remove selected MIDI note
  useEffect(() => {
    if (!open || activeTab !== 'midi' || !selectedNoteId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onDeleteMidiNote(selectedNoteId);
        setSelectedNoteId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, activeTab, selectedNoteId, onDeleteMidiNote]);

  // Vertical dock resize drag
  useEffect(() => {
    if (!resizingDock) return;
    const onMove = (e: PointerEvent) => {
      const dy = resizingDock.startY - e.clientY;
      onChangeHeight(Math.max(170, Math.min(420, resizingDock.origH + dy)));
    };
    const onUp = () => setResizingDock(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizingDock, onChangeHeight]);

  const pitches = useMemo(() => {
    const arr: number[] = [];
    for (let p = MAX_PITCH; p >= MIN_PITCH; p -= 1) arr.push(p);
    return arr;
  }, []);

  const handleGridClick = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.audio-midi-note')) return;
    const grid = rollGridRef.current;
    if (!grid) return;
    const rect = grid.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    const y = Math.max(0, e.clientY - rect.top);
    const rawBeat = x / BEAT_W;
    const startBeat = Math.max(
      0,
      Math.min(TOTAL_BEATS - stepBeats, Math.floor(rawBeat / stepBeats) * stepBeats),
    );
    const rowIdx = Math.max(0, Math.min(TOTAL_PITCHES - 1, Math.floor(y / ROW_H)));
    const pitch = MAX_PITCH - rowIdx;
    const newNote: MidiNote = {
      id: createId('midi'),
      trackId: displayTrackId,
      pitch,
      startBeat: Number(startBeat.toFixed(3)),
      durationBeats: Math.max(0.5, stepBeats * 2),
      velocity: 100,
    };
    onAddMidiNote(newNote);
    setSelectedNoteId(newNote.id);
    onPreviewMidiNote(pitch, 100);
  };

  const handleNotePointerDown = (
    e: ReactPointerEvent<HTMLElement>,
    note: MidiNote,
    mode: 'move' | 'resize',
  ) => {
    e.stopPropagation();
    setSelectedNoteId(note.id);
    setDragState({
      noteId: note.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origBeat: note.startBeat,
      origPitch: note.pitch,
      origDur: note.durationBeats,
    });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleNotePointerMove = (e: ReactPointerEvent<HTMLDivElement>, note: MidiNote) => {
    if (!dragState || dragState.noteId !== note.id) return;
    const dxBeats = (e.clientX - dragState.startClientX) / BEAT_W;
    if (dragState.mode === 'resize') {
      const snappedDur = Math.max(
        stepBeats,
        Math.round((dragState.origDur + dxBeats) / stepBeats) * stepBeats,
      );
      onUpdateMidiNote(note.id, { durationBeats: Number(snappedDur.toFixed(3)) });
    } else {
      const dyRows = Math.round((e.clientY - dragState.startClientY) / ROW_H);
      const nextPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, dragState.origPitch - dyRows));
      const nextBeat = Math.max(
        0,
        Math.min(
          TOTAL_BEATS - note.durationBeats,
          Math.round((dragState.origBeat + dxBeats) / stepBeats) * stepBeats,
        ),
      );
      onUpdateMidiNote(note.id, {
        pitch: nextPitch,
        startBeat: Number(nextBeat.toFixed(3)),
      });
    }
  };

  const handleNotePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setDragState(null);
  };

  const handleVelocityPointer = (e: ReactPointerEvent<HTMLDivElement>, note: MidiNote) => {
    e.stopPropagation();
    const lane = e.currentTarget.parentElement;
    if (!lane) return;
    const rect = lane.getBoundingClientRect();
    const relY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const vel = Math.max(12, Math.min(127, Math.round((1 - relY / rect.height) * 127)));
    setSelectedNoteId(note.id);
    onUpdateMidiNote(note.id, { velocity: vel });
  };

  const formatBarBeat = (sec: number) => {
    const totalBeats = sec / beatSec;
    const bar = Math.floor(totalBeats / beatsPerBar) + 1;
    const beat = Math.floor(totalBeats % beatsPerBar) + 1;
    return `${bar}|${beat}`;
  };

  if (!open) {
    return (
      <div id="audio-bottom-dock-collapsed" className="audio-dock-collapsed-bar">
        <div className="audio-dock-tabs">
          <button
            id="audio-dock-tab-midi"
            type="button"
            className={`audio-dock-tab ${activeTab === 'midi' ? 'active' : ''}`}
            onClick={() => {
              onChangeTab('midi');
              onToggleOpen();
            }}
          >
            MIDI EDITOR
          </button>
          <button
            id="audio-dock-tab-markers"
            type="button"
            className={`audio-dock-tab ${activeTab === 'markers' ? 'active' : ''}`}
            onClick={() => {
              onChangeTab('markers');
              onToggleOpen();
            }}
          >
            MEMORY LOCATIONS
          </button>
          <button
            id="audio-dock-tab-history"
            type="button"
            className={`audio-dock-tab ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => {
              onChangeTab('history');
              onToggleOpen();
            }}
          >
            UNDO HISTORY
          </button>
        </div>
        <button
          id="audio-dock-expand-btn"
          type="button"
          className="audio-dock-toggle-btn"
          onClick={onToggleOpen}
          aria-label="Expand Bottom Dock"
        >
          <ChevronUp size={13} />
          <span>Expand Dock</span>
        </button>
      </div>
    );
  }

  return (
    <section
      id="audio-bottom-dock"
      ref={dockRef}
      className="audio-bottom-dock"
      style={{ height: `${heightPx}px` }}
      aria-label="Edit Bottom Dock"
    >
      {/* Desktop resize handle */}
      <div
        className="audio-dock-resize-handle"
        onPointerDown={(e) => {
          setResizingDock({ startY: e.clientY, origH: heightPx });
        }}
        title="Drag to resize dock"
        aria-hidden="true"
      />

      {/* Dock Header */}
      <div className="audio-dock-header">
        <div className="audio-dock-header-left">
          {activeTab === 'midi' && (
            <>
              <Music size={13} />
              <span className="audio-dock-title">MIDI EDITOR</span>
              <span className="audio-dock-sub">
                {selectedTrack?.name ?? 'Synth'} · {trackNotes.length} notes · click: add · drag:
                move · edge: resize · Delete: remove
              </span>
            </>
          )}
          {activeTab === 'markers' && (
            <>
              <Flag size={13} />
              <span className="audio-dock-title">MEMORY LOCATIONS</span>
              <span className="audio-dock-sub">{markers.length} saved locations</span>
            </>
          )}
          {activeTab === 'history' && (
            <>
              <History size={13} />
              <span className="audio-dock-title">UNDO HISTORY</span>
              <span className="audio-dock-sub">{undoHistory.length} edit steps</span>
            </>
          )}
        </div>

        <div className="audio-dock-header-right">
          {activeTab === 'midi' && selectedNoteId && (
            <button
              id="audio-midi-delete-selected-btn"
              type="button"
              className="audio-dock-action-btn danger"
              onClick={() => {
                onDeleteMidiNote(selectedNoteId);
                setSelectedNoteId(null);
              }}
              title="Delete selected MIDI note"
            >
              <Trash2 size={12} />
              <span>Delete Note</span>
            </button>
          )}
          <button
            id="audio-dock-collapse-btn"
            type="button"
            className="audio-mini-close-btn"
            onClick={onToggleOpen}
            aria-label="Collapse Bottom Dock"
            title="Collapse Dock"
          >
            <ChevronDown size={14} className="desktop-only-icon" />
            <X size={14} className="mobile-only-icon" />
          </button>
        </div>
      </div>

      {/* Dock Body */}
      <div className="audio-dock-body">
        {activeTab === 'midi' && (
          <div id="audio-midi-editor" className="audio-midi-wrap">
            <div className="audio-midi-scroll">
              <div className="audio-midi-inner" style={{ width: `${52 + GRID_W}px` }}>
                {/* Piano Roll Row */}
                <div className="audio-midi-roll-row" style={{ height: `${GRID_H}px` }}>
                  {/* Left Piano Keys */}
                  <div className="audio-piano-keys">
                    {pitches.map((p) => {
                      const black = isBlackKey(p);
                      const isC = p % 12 === 0;
                      return (
                        <button
                          key={p}
                          type="button"
                          className={`audio-piano-key ${black ? 'black' : 'white'} ${isC ? 'is-c' : ''}`}
                          style={{ height: `${ROW_H}px` }}
                          onClick={() => onPreviewMidiNote(p, 100)}
                          title={pitchName(p)}
                        >
                          {isC && <span className="mono">{pitchName(p)}</span>}
                        </button>
                      );
                    })}
                  </div>

                  {/* Interactive Note Grid */}
                  <div
                    id="audio-midi-grid"
                    ref={rollGridRef}
                    className="audio-midi-grid"
                    style={{ width: `${GRID_W}px`, height: `${GRID_H}px` }}
                    onPointerDown={handleGridClick}
                  >
                    {/* Pitch row stripes */}
                    {pitches.map((p, idx) => (
                      <div
                        key={p}
                        className={`audio-midi-row-stripe ${isBlackKey(p) ? 'black' : 'white'}`}
                        style={{ top: `${idx * ROW_H}px`, height: `${ROW_H}px` }}
                      />
                    ))}

                    {/* Vertical beat & bar lines */}
                    {Array.from({ length: TOTAL_BEATS + 1 }).map((_, b) => (
                      <div
                        key={b}
                        className={`audio-midi-beat-line ${b % beatsPerBar === 0 ? 'bar' : ''}`}
                        style={{ left: `${b * BEAT_W}px` }}
                      />
                    ))}

                    {/* MIDI Notes */}
                    {trackNotes.map((note) => {
                      const rowIdx = MAX_PITCH - note.pitch;
                      if (rowIdx < 0 || rowIdx >= TOTAL_PITCHES) return null;
                      const isSel = note.id === selectedNoteId;
                      return (
                        <div
                          key={note.id}
                          id={`audio-midi-note-${note.id}`}
                          className={`audio-midi-note ${isSel ? 'selected' : ''}`}
                          style={{
                            left: `${note.startBeat * BEAT_W}px`,
                            top: `${rowIdx * ROW_H + 1}px`,
                            width: `${Math.max(12, note.durationBeats * BEAT_W - 2)}px`,
                            height: `${ROW_H - 2}px`,
                            backgroundColor: trackColor,
                            opacity: 0.45 + (note.velocity / 127) * 0.55,
                          }}
                          onPointerDown={(e) => handleNotePointerDown(e, note, 'move')}
                          onPointerMove={(e) => handleNotePointerMove(e, note)}
                          onPointerUp={handleNotePointerUp}
                          onPointerCancel={handleNotePointerUp}
                          title={`${pitchName(note.pitch)} · Vel ${note.velocity}`}
                        >
                          <span
                            className="audio-midi-note-resize"
                            onPointerDown={(e) => handleNotePointerDown(e, note, 'resize')}
                          />
                        </div>
                      );
                    })}

                    {/* Synced Timeline Playhead */}
                    <div
                      className="audio-midi-playhead"
                      style={{ transform: `translateX(${playheadX}px)` }}
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {/* Velocity Lane */}
                <div id="audio-midi-velocity-lane" className="audio-midi-vel-row">
                  <div className="audio-midi-vel-label">Velocity</div>
                  <div
                    className="audio-midi-vel-canvas"
                    style={{ width: `${GRID_W}px` }}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const beat = Math.max(0, (e.clientX - rect.left) / BEAT_W);
                      onScrub(beat * beatSec);
                    }}
                  >
                    {trackNotes.map((note) => {
                      const pct = Math.max(8, Math.min(100, Math.round((note.velocity / 127) * 100)));
                      const isSel = note.id === selectedNoteId;
                      return (
                        <div
                          key={note.id}
                          id={`audio-midi-vel-${note.id}`}
                          className={`audio-midi-vel-stem ${isSel ? 'selected' : ''}`}
                          style={{
                            left: `${note.startBeat * BEAT_W + 4}px`,
                            height: `${pct}%`,
                            backgroundColor: trackColor,
                          }}
                          onPointerDown={(e) => handleVelocityPointer(e, note)}
                          onPointerMove={(e) => {
                            if (e.buttons === 1) handleVelocityPointer(e, note);
                          }}
                          title={`Velocity: ${note.velocity} (click/drag to adjust)`}
                        >
                          <span
                            className="audio-midi-vel-dot"
                            style={{ backgroundColor: trackColor }}
                          />
                        </div>
                      );
                    })}
                    <div
                      className="audio-midi-playhead"
                      style={{ transform: `translateX(${playheadX}px)` }}
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'markers' && (
          <div id="audio-memory-locations" className="audio-dock-list-panel">
            <div className="audio-dock-add-row">
              <input
                id="audio-marker-name-input"
                type="text"
                className="audio-dock-input"
                value={newMarkerName}
                onChange={(e) => setNewMarkerName(e.target.value)}
                placeholder={`New location at ${formatShortTime(currentTimeSec)}…`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onAddMarker(newMarkerName.trim() || undefined);
                    setNewMarkerName('');
                  }
                }}
              />
              <button
                id="audio-add-memory-location-btn"
                type="button"
                className="audio-dock-primary-btn"
                onClick={() => {
                  onAddMarker(newMarkerName.trim() || undefined);
                  setNewMarkerName('');
                }}
              >
                <Plus size={13} />
                <span>Add</span>
              </button>
            </div>

            <div className="audio-dock-table">
              {markers.map((mk) => (
                <div
                  key={mk.id}
                  id={`audio-memloc-${mk.id}`}
                  className="audio-dock-row"
                  onClick={() => onJumpToMarker(mk)}
                >
                  <span className="audio-memloc-num mono">{mk.number}</span>
                  <span className="audio-color-dot" style={{ backgroundColor: mk.color }} />
                  <span className="audio-dock-row-name">{mk.name}</span>
                  <span className="audio-dock-row-meta mono">
                    Bar {formatBarBeat(mk.timeSec)} · {formatShortTime(mk.timeSec)}
                  </span>
                  <button
                    type="button"
                    className="audio-th-mini-btn danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteMarker(mk.id);
                    }}
                    aria-label={`Delete marker ${mk.name}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div id="audio-undo-history" className="audio-dock-list-panel">
            {undoHistory.length === 0 ? (
              <div className="audio-dock-empty">
                No edit steps recorded yet. Edit clips, notes, tracks, or mixer settings to build
                rollback history.
              </div>
            ) : (
              <div className="audio-dock-table">
                {[...undoHistory].reverse().map((item, revIdx) => {
                  const origIdx = undoHistory.length - 1 - revIdx;
                  const timeStr = new Date(item.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                  return (
                    <button
                      key={item.id}
                      id={`audio-undo-step-${origIdx}`}
                      type="button"
                      className="audio-dock-row clickable"
                      onClick={() => onRollbackToHistoryIndex(origIdx)}
                      title="Click to roll back to this state"
                    >
                      <span className="audio-memloc-num mono">#{origIdx + 1}</span>
                      <span className="audio-dock-row-name">{item.label}</span>
                      <span className="audio-dock-row-meta mono">{timeStr}</span>
                      <span className="audio-rollback-pill">Rollback</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Tab Bar */}
      <div className="audio-dock-footer">
        <div className="audio-dock-tabs" role="tablist" aria-label="Bottom Dock Tabs">
          <button
            id="audio-dock-tab-midi"
            type="button"
            role="tab"
            aria-selected={activeTab === 'midi'}
            className={`audio-dock-tab ${activeTab === 'midi' ? 'active' : ''}`}
            onClick={() => onChangeTab('midi')}
          >
            MIDI EDITOR
          </button>
          <button
            id="audio-dock-tab-markers"
            type="button"
            role="tab"
            aria-selected={activeTab === 'markers'}
            className={`audio-dock-tab ${activeTab === 'markers' ? 'active' : ''}`}
            onClick={() => onChangeTab('markers')}
          >
            MEMORY LOCATIONS
          </button>
          <button
            id="audio-dock-tab-history"
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`audio-dock-tab ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => onChangeTab('history')}
          >
            UNDO HISTORY
          </button>
        </div>
        <span className="audio-dock-status mono">
          48000 Hz · 32-bit float · {bpm} BPM · {meter}
        </span>
      </div>
    </section>
  );
}
