import { useRef, useState, type DragEvent, type MouseEvent } from 'react';
import {
  Magnet,
  Mic,
  Music,
  Pause,
  Piano,
  Play,
  Plus,
  Repeat,
  Scissors,
  Trash2,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  formatTimecode,
  type AudioClip,
  type DawTrack,
  type MusicalKey,
  type TrackKind,
} from '../types';

interface AudioWaveformStageProps {
  tracks: DawTrack[];
  clips: AudioClip[];
  bpm: number;
  musicalKey: MusicalKey;
  isPlaying: boolean;
  currentTimeSec: number;
  totalDurationSec: number;
  loopEnabled: boolean;
  snapEnabled: boolean;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  masterLevel: number; // 0..1
  dockOpen: boolean;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (clipId: string | null, trackId?: string) => void;
  onToggleSnap: () => void;
  onToggleLoop: () => void;
  onToggleDock: () => void;
  onAddTrack: (kind: TrackKind) => void;
  onDeleteTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<DawTrack>) => void;
  onUpdateClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onSplitClipAtPlayhead: () => void;
  onDropSoundOnTrack: (trackId: string, soundId: string, startSec: number) => void;
  onDropFilesOnTrack: (trackId: string, files: FileList, startSec: number) => void;
}

/**
 * Clean, uncluttered Center Multi-Track Waveform Stage for /audio:
 *  - Horizontal waveform lanes (A1 Vocals/Dialogue, A2 Music, A3 SFX, ...)
 *  - Per-track Solo / Mute / Volume slider controls
 *  - Big playhead scrubber + real-time Stereo Level Meters (L / R)
 */
export function AudioWaveformStage({
  tracks,
  clips,
  bpm,
  musicalKey,
  isPlaying,
  currentTimeSec,
  totalDurationSec,
  loopEnabled,
  snapEnabled,
  selectedTrackId,
  selectedClipId,
  masterLevel,
  dockOpen,
  onTogglePlay,
  onSeek,
  onSelectTrack,
  onSelectClip,
  onToggleSnap,
  onToggleLoop,
  onToggleDock,
  onAddTrack,
  onDeleteTrack,
  onUpdateTrack,
  onUpdateClip,
  onSplitClipAtPlayhead,
  onDropSoundOnTrack,
  onDropFilesOnTrack,
}: AudioWaveformStageProps) {
  const [pxPerSec, setPxPerSec] = useState(46);
  const [dragHoverTrackId, setDragHoverTrackId] = useState<string | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  const stageSeconds = Math.max(24, Math.ceil(totalDurationSec + 8));
  const stageWidth = Math.round(stageSeconds * pxPerSec);
  const beatSec = 60 / Math.max(40, bpm);

  const snapTime = (sec: number): number => {
    const safe = Math.max(0, sec);
    if (!snapEnabled) return Number(safe.toFixed(2));
    const grid = beatSec / 2;
    return Number((Math.round(safe / grid) * grid).toFixed(2));
  };

  const handleRulerSeek = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    onSeek(Number((x / pxPerSec).toFixed(2)));
  };

  const startClipMove = (e: MouseEvent, clip: AudioClip, locked: boolean) => {
    e.stopPropagation();
    onSelectClip(clip.id, clip.trackId);
    if (locked) return;
    const startX = e.clientX;
    const origStart = clip.startSec;

    const onMove = (ev: globalThis.MouseEvent) => {
      const dxSec = (ev.clientX - startX) / pxPerSec;
      onUpdateClip(clip.id, { startSec: snapTime(Math.max(0, origStart + dxSec)) });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleLaneDrop = (e: DragEvent<HTMLDivElement>, trackId: string) => {
    e.preventDefault();
    setDragHoverTrackId(null);
    const rect = e.currentTarget.getBoundingClientRect();
    const dropSec = snapTime(Math.max(0, (e.clientX - rect.left) / pxPerSec));
    const soundId = e.dataTransfer.getData('text/gleedwave-sound-id');
    if (soundId) {
      onDropSoundOnTrack(trackId, soundId, dropSec);
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFilesOnTrack(trackId, e.dataTransfer.files, dropSec);
    }
  };

  const levelL = Math.min(100, Math.round(masterLevel * 100));
  const levelR = Math.min(100, Math.round(masterLevel * 94));
  const dbReadout =
    masterLevel > 0.004 ? `${(20 * Math.log10(masterLevel)).toFixed(1)} dB` : '-∞ dB';

  const rulerTicks: number[] = [];
  for (let s = 0; s <= stageSeconds; s += 2) {
    rulerTicks.push(s);
  }

  return (
    <div className="gw-wf-stage" id="audio-waveform-stage">
      {/* Clean Stage Toolbar */}
      <div className="gw-stage-toolbar">
        <div className="gw-stage-toolbar-group">
          <button
            id="audio-stage-add-track-btn"
            type="button"
            className="gw-stage-chip"
            onClick={() => onAddTrack('audio')}
            title="Add new audio track lane"
          >
            <Plus size={12} />
            <span>Add Track</span>
          </button>
          <button
            id="audio-stage-split-btn"
            type="button"
            className="gw-stage-chip"
            onClick={onSplitClipAtPlayhead}
            disabled={!selectedClipId}
            title="Split selected audio clip at playhead"
          >
            <Scissors size={12} />
            <span>Split</span>
          </button>
          <button
            id="audio-stage-snap-btn"
            type="button"
            className={`gw-stage-chip ${snapEnabled ? 'active' : ''}`}
            onClick={onToggleSnap}
            title="Snap clips to beat grid"
          >
            <Magnet size={12} />
            <span>Snap</span>
          </button>
          <button
            id="audio-stage-loop-btn"
            type="button"
            className={`gw-stage-chip ${loopEnabled ? 'active' : ''}`}
            onClick={onToggleLoop}
            title="Toggle loop playback"
          >
            <Repeat size={12} />
            <span>Loop</span>
          </button>
        </div>

        <div className="gw-stage-toolbar-group">
          <span className="gw-hud-pill">{bpm} BPM</span>
          <span className="gw-hud-pill">{musicalKey}</span>
          <button
            id="audio-stage-zoom-out"
            type="button"
            className="gw-hdr-icon-btn"
            style={{ width: 24, height: 24 }}
            title="Zoom Out"
            onClick={() => setPxPerSec((z) => Math.max(24, z - 8))}
          >
            <ZoomOut size={12} />
          </button>
          <button
            id="audio-stage-zoom-in"
            type="button"
            className="gw-hdr-icon-btn"
            style={{ width: 24, height: 24 }}
            title="Zoom In"
            onClick={() => setPxPerSec((z) => Math.min(110, z + 8))}
          >
            <ZoomIn size={12} />
          </button>
          <button
            id="audio-stage-toggle-dock"
            type="button"
            className={`gw-stage-chip ${dockOpen ? 'active' : ''}`}
            onClick={onToggleDock}
            title="Toggle Synth, Drum Machine & Mic Recorder drawer"
          >
            <Piano size={12} />
            <span>Instruments / Mic</span>
          </button>
        </div>
      </div>

      {/* Time Ruler */}
      <div className="gw-wf-ruler-row">
        <div className="gw-wf-header-spacer">
          <span>Audio Lanes</span>
          <span className="mono">{tracks.length} TRK</span>
        </div>
        <div
          ref={rulerRef}
          className="gw-wf-ruler-scroll"
          onMouseDown={handleRulerSeek}
          title="Click to jump playhead"
        >
          <div style={{ width: stageWidth, height: '100%', position: 'relative' }}>
            {rulerTicks.map((s) => (
              <div
                key={s}
                style={{
                  position: 'absolute',
                  left: s * pxPerSec,
                  top: 0,
                  bottom: 0,
                  borderLeft: '1px solid var(--gwp-border)',
                  paddingLeft: 4,
                  paddingTop: 6,
                  fontSize: '0.62rem',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--gwp-ink-muted)',
                  userSelect: 'none',
                }}
              >
                {s}s
              </div>
            ))}
            <div
              className="gw-wf-playhead"
              style={{ left: currentTimeSec * pxPerSec }}
            />
          </div>
        </div>
      </div>

      {/* Horizontal Waveform Lanes (A1 Vocals/Dialogue, A2 Music, A3 SFX, ...) */}
      <div className="gw-wf-tracks-scroll">
        {tracks.map((track, idx) => {
          const trackCode = `A${idx + 1}`;
          const isSelected = track.id === selectedTrackId;
          const trackClips = clips.filter((c) => c.trackId === track.id);

          return (
            <div
              key={track.id}
              id={`audio-lane-${trackCode.toLowerCase()}`}
              className={`gw-wf-track-row ${isSelected ? 'selected' : ''}`}
              onClick={() => onSelectTrack(track.id)}
            >
              {/* Track Control Header */}
              <div className="gw-wf-track-head">
                <div className="gw-wf-track-top">
                  <div className="gw-wf-track-badge">
                    <span
                      className="gw-wf-track-code"
                      style={{ background: track.color }}
                    >
                      {trackCode}
                    </span>
                    <span className="gw-wf-track-name" title={track.name}>
                      {track.name}
                    </span>
                  </div>
                  {tracks.length > 1 && (
                    <button
                      type="button"
                      className="gw-hdr-icon-btn"
                      style={{ width: 20, height: 20 }}
                      title={`Delete ${track.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTrack(track.id);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>

                {/* Easy Solo / Mute / Volume Sliders */}
                <div className="gw-wf-track-controls">
                  <button
                    id={`audio-track-${trackCode.toLowerCase()}-solo`}
                    type="button"
                    className={`gw-sm-btn solo ${track.solo ? 'active' : ''}`}
                    title={`Solo ${track.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack(track.id, { solo: !track.solo });
                    }}
                  >
                    S
                  </button>
                  <button
                    id={`audio-track-${trackCode.toLowerCase()}-mute`}
                    type="button"
                    className={`gw-sm-btn mute ${track.muted ? 'active' : ''}`}
                    title={`Mute ${track.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack(track.id, { muted: !track.muted });
                    }}
                  >
                    M
                  </button>
                  <input
                    id={`audio-track-${trackCode.toLowerCase()}-vol`}
                    type="range"
                    min={-36}
                    max={6}
                    step={0.5}
                    value={track.volumeDb}
                    aria-label={`${track.name} Volume`}
                    className="gw-wf-vol-slider"
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      onUpdateTrack(track.id, { volumeDb: Number(e.target.value) })
                    }
                  />
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.62rem',
                      color: 'var(--gwp-ink-muted)',
                      minWidth: 34,
                      textAlign: 'right',
                    }}
                  >
                    {track.volumeDb > 0 ? `+${track.volumeDb.toFixed(0)}` : track.volumeDb.toFixed(0)}dB
                  </span>
                </div>
              </div>

              {/* Waveform Clip Lane */}
              <div
                className="gw-wf-lane"
                style={{
                  minWidth: stageWidth,
                  outline:
                    dragHoverTrackId === track.id
                      ? '2px dashed var(--gwp-accent)'
                      : undefined,
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragHoverTrackId(track.id);
                }}
                onDragLeave={() => setDragHoverTrackId(null)}
                onDrop={(e) => handleLaneDrop(e, track.id)}
              >
                {trackClips.length === 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      alignItems: 'center',
                      paddingLeft: 16,
                      gap: 6,
                      fontSize: '0.7rem',
                      color: 'var(--gwp-ink-muted)',
                      pointerEvents: 'none',
                    }}
                  >
                    {track.kind === 'vocal' ? <Mic size={13} /> : <Music size={13} />}
                    <span>Drop audio file or add clip from library onto {trackCode} {track.name}</span>
                  </div>
                )}

                {trackClips.map((clip) => {
                  const clipSel = clip.id === selectedClipId;
                  const bars =
                    clip.peaks && clip.peaks.length > 0
                      ? clip.peaks
                      : [0.3, 0.7, 0.5, 0.9, 0.6, 0.8, 0.4, 0.75, 0.55, 0.85, 0.45, 0.6];
                  return (
                    <div
                      key={clip.id}
                      id={`audio-clip-${clip.id}`}
                      className={`gw-wf-clip ${clipSel ? 'selected' : ''}`}
                      style={{
                        left: clip.startSec * pxPerSec,
                        width: Math.max(44, clip.durationSec * pxPerSec),
                        background: `linear-gradient(180deg, ${track.color}dd 0%, ${track.color}99 100%)`,
                      }}
                      onMouseDown={(e) => startClipMove(e, clip, track.locked)}
                      title={`${clip.name} (${clip.durationSec.toFixed(1)}s) — Drag to reposition`}
                    >
                      <span className="gw-wf-clip-title">{clip.name}</span>
                      <div className="gw-wf-bars" aria-hidden="true">
                        {bars.slice(0, 48).map((p, bIdx) => (
                          <span
                            key={bIdx}
                            className="gw-wf-bar"
                            style={{ height: `${Math.max(14, Math.round(p * 100))}%` }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}

                <div
                  className="gw-wf-playhead"
                  style={{ left: currentTimeSec * pxPerSec }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Big Playhead Scrubber + Real-Time Stereo Level Meters */}
      <div className="gw-wf-scrubber-bar" id="audio-scrubber-meters-bar">
        <div className="gw-scrubber-main">
          <button
            id="audio-scrubber-play-btn"
            type="button"
            className={`gw-hdr-icon-btn ${isPlaying ? 'play-active' : ''}`}
            style={{ width: 30, height: 30, border: '1px solid var(--gwp-border-strong)' }}
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <span className="mono" style={{ fontSize: '0.72rem', fontWeight: 700, minWidth: 58 }}>
            {formatTimecode(currentTimeSec)}
          </span>
          <input
            id="audio-big-playhead-scrubber"
            type="range"
            min={0}
            max={Math.max(4, totalDurationSec)}
            step={0.05}
            value={Math.min(Math.max(4, totalDurationSec), currentTimeSec)}
            aria-label="Playhead Scrubber"
            className="gw-big-scrubber"
            onChange={(e) => onSeek(Number(e.target.value))}
          />
          <span
            className="mono"
            style={{ fontSize: '0.68rem', color: 'var(--gwp-ink-muted)', minWidth: 52 }}
          >
            {formatTimecode(totalDurationSec)}
          </span>
        </div>

        {/* Real-Time Stereo Level Meters (L / R) */}
        <div
          className="gw-stage-meters-box gw-stereo-meter"
          id="audio-stereo-level-meters"
          aria-label="Real-time Stereo Level Meters"
        >
          <div className="gw-meter-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <Volume2 size={10} color="#10b981" />L
            </span>
            <div className="gw-meter-track">
              <div className="gw-meter-fill" style={{ width: `${Math.max(4, levelL)}%` }} />
            </div>
            <span>{dbReadout}</span>
          </div>
          <div className="gw-meter-row">
            <span style={{ paddingLeft: 12 }}>R</span>
            <div className="gw-meter-track">
              <div className="gw-meter-fill" style={{ width: `${Math.max(4, levelR)}%` }} />
            </div>
            <span>{levelR}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
