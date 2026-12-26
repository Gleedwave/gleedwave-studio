import { useRef, useState, type DragEvent, type MouseEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Lock,
  Magnet,
  Mic,
  Plus,
  Repeat,
  Scissors,
  Sparkles,
  Trash2,
  Unlock,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AudioEntitlementConfig } from '../audioEntitlements';
import {
  SECTION_COLORS,
  type AudioClip,
  type DawTrack,
  type SectionBlock,
  type SectionType,
  type TrackKind,
} from '../types';

interface TimelineWorkspaceProps {
  tracks: DawTrack[];
  clips: AudioClip[];
  sections: SectionBlock[];
  bpm: number;
  currentTimeSec: number;
  totalDurationSec: number;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  snapEnabled: boolean;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  selectedSectionId: string | null;
  entitlements: AudioEntitlementConfig;
  onSeek: (sec: number) => void;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (clipId: string | null, trackId?: string) => void;
  onSelectSection: (sectionId: string) => void;
  onToggleSnap: () => void;
  onToggleLoop: () => void;
  onAddTrack: (kind: TrackKind) => void;
  onDeleteTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<DawTrack>) => void;
  onUpdateClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onSplitClipAtPlayhead: () => void;
  onDropSoundOnTrack: (trackId: string, soundId: string, startSec: number) => void;
  onDropFilesOnTrack: (trackId: string, files: FileList, startSec: number) => void;
  onLoopSection: (section: SectionBlock) => void;
  onDuplicateSection: (sectionId: string) => void;
  onMoveSection: (sectionId: string, dir: -1 | 1) => void;
  onResizeSection: (sectionId: string, deltaSec: number) => void;
  onDeleteSection: (sectionId: string) => void;
  onAddSection: (type: SectionType) => void;
  onAiSectionAction: (section: SectionBlock, action: 'replace' | 'extend') => void;
}

type ClipDragMode = 'move' | 'trim-left' | 'trim-right' | 'fade-in' | 'fade-out' | 'gain';

export function TimelineWorkspace({
  tracks,
  clips,
  sections,
  bpm,
  currentTimeSec,
  totalDurationSec,
  loopEnabled,
  loopStartSec,
  loopEndSec,
  snapEnabled,
  selectedTrackId,
  selectedClipId,
  selectedSectionId,
  entitlements,
  onSeek,
  onSelectTrack,
  onSelectClip,
  onSelectSection,
  onToggleSnap,
  onToggleLoop,
  onAddTrack,
  onDeleteTrack,
  onUpdateTrack,
  onUpdateClip,
  onSplitClipAtPlayhead,
  onDropSoundOnTrack,
  onDropFilesOnTrack,
  onLoopSection,
  onDuplicateSection,
  onMoveSection,
  onResizeSection,
  onDeleteSection,
  onAddSection,
  onAiSectionAction,
}: TimelineWorkspaceProps) {
  const [pxPerSec, setPxPerSec] = useState(44);
  const [dragHoverTrackId, setDragHoverTrackId] = useState<string | null>(null);
  const lanesWrapRef = useRef<HTMLDivElement | null>(null);

  const timelineSeconds = Math.max(24, totalDurationSec + 8);
  const timelineWidth = Math.round(timelineSeconds * pxPerSec);
  const beatSec = 60 / Math.max(40, bpm);
  const barSec = beatSec * 4;

  const snapTime = (sec: number): number => {
    const safe = Math.max(0, sec);
    if (!snapEnabled) return Number(safe.toFixed(2));
    const grid = beatSec / 2;
    return Number((Math.round(safe / grid) * grid).toFixed(2));
  };

  const handleRulerMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    onSeek(Number((x / pxPerSec).toFixed(2)));
  };

  const startClipDrag = (
    e: MouseEvent,
    clip: AudioClip,
    mode: ClipDragMode,
    trackLocked: boolean,
  ) => {
    e.stopPropagation();
    onSelectClip(clip.id, clip.trackId);
    if (trackLocked) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origStart = clip.startSec;
    const origDur = clip.durationSec;
    const origTrim = clip.trimOffsetSec;
    const origFadeIn = clip.fadeInSec;
    const origFadeOut = clip.fadeOutSec;
    const origGain = clip.gainDb;

    const onMove = (ev: globalThis.MouseEvent) => {
      const dxSec = (ev.clientX - startX) / pxPerSec;
      const dyPx = startY - ev.clientY;

      if (mode === 'move') {
        const nextStart = snapTime(Math.max(0, origStart + dxSec));
        onUpdateClip(clip.id, { startSec: nextStart });
      } else if (mode === 'trim-right') {
        const maxDur = Math.max(0.25, clip.sourceDurationSec - origTrim);
        const nextDur = Math.max(0.25, Math.min(maxDur, snapTime(origDur + dxSec)));
        onUpdateClip(clip.id, { durationSec: nextDur });
      } else if (mode === 'trim-left') {
        const clampedDelta = Math.max(
          -origTrim,
          Math.min(origDur - 0.25, dxSec),
        );
        const nextStart = snapTime(Math.max(0, origStart + clampedDelta));
        const actualDelta = nextStart - origStart;
        onUpdateClip(clip.id, {
          startSec: nextStart,
          trimOffsetSec: Math.max(0, Number((origTrim + actualDelta).toFixed(2))),
          durationSec: Math.max(0.25, Number((origDur - actualDelta).toFixed(2))),
        });
      } else if (mode === 'fade-in') {
        const nextFade = Math.max(
          0,
          Math.min(origDur * 0.45, Number((origFadeIn + dxSec).toFixed(2))),
        );
        onUpdateClip(clip.id, { fadeInSec: nextFade });
      } else if (mode === 'fade-out') {
        const nextFade = Math.max(
          0,
          Math.min(origDur * 0.45, Number((origFadeOut - dxSec).toFixed(2))),
        );
        onUpdateClip(clip.id, { fadeOutSec: nextFade });
      } else if (mode === 'gain') {
        const nextGain = Math.max(
          -24,
          Math.min(12, Math.round((origGain + dyPx * 0.25) * 2) / 2),
        );
        onUpdateClip(clip.id, { gainDb: nextGain });
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleTrackDrop = (e: DragEvent<HTMLDivElement>, trackId: string) => {
    e.preventDefault();
    setDragHoverTrackId(null);
    const rect = e.currentTarget.getBoundingClientRect();
    const dropSec = snapTime(Math.max(0, (e.clientX - rect.left) / pxPerSec));

    const soundId = e.dataTransfer.getData('application/x-gleedwave-sound');
    if (soundId) {
      onDropSoundOnTrack(trackId, soundId, dropSec);
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFilesOnTrack(trackId, e.dataTransfer.files, dropSec);
    }
  };

  const activeSection =
    sections.find((s) => s.id === selectedSectionId) ?? sections[0] ?? null;

  const barTicks: number[] = [];
  for (let t = 0; t <= timelineSeconds; t += barSec) {
    barTicks.push(t);
  }

  return (
    <section className="as-timeline-workspace" aria-label="Multi-Track DAW Timeline">
      {/* Timeline Utility Toolbar */}
      <div className="as-tl-toolbar">
        <div className="as-tl-tools-left">
          <button
            id="audio-add-track-audio"
            type="button"
            className="as-btn as-btn-xs"
            onClick={() => onAddTrack('audio')}
          >
            <Plus size={12} /> Audio Track
          </button>
          <button
            id="audio-add-track-inst"
            type="button"
            className="as-btn as-btn-xs"
            onClick={() => onAddTrack('instrument')}
          >
            <Plus size={12} /> Synth / MIDI
          </button>
          <button
            id="audio-add-section-btn"
            type="button"
            className="as-btn as-btn-xs"
            onClick={() => onAddSection('verse')}
          >
            <Plus size={12} /> Section Block
          </button>
          <span className="as-v-sep" aria-hidden="true" />
          <button
            id="audio-tl-split-btn"
            type="button"
            className="as-btn as-btn-xs"
            disabled={!selectedClipId}
            onClick={onSplitClipAtPlayhead}
            title="Split selected clip at playhead (B or Cmd/Ctrl+K)"
          >
            <Scissors size={12} /> Split (B)
          </button>
          <button
            id="audio-tl-snap-btn"
            type="button"
            className={`as-btn as-btn-xs ${snapEnabled ? 'active' : ''}`}
            onClick={onToggleSnap}
            title="Snap clips to beat grid"
          >
            <Magnet size={12} /> Snap
          </button>
          <button
            id="audio-tl-loop-btn"
            type="button"
            className={`as-btn as-btn-xs ${loopEnabled ? 'active' : ''}`}
            onClick={onToggleLoop}
          >
            <Repeat size={12} /> Loop {loopStartSec.toFixed(0)}–{loopEndSec.toFixed(0)}s
          </button>
        </div>

        <div className="as-tl-tools-right">
          <button
            type="button"
            className="as-icon-btn sm"
            onClick={() => setPxPerSec((z) => Math.max(22, z - 8))}
            title="Zoom out timeline"
            aria-label="Zoom out timeline"
          >
            <ZoomOut size={13} />
          </button>
          <span className="as-zoom-label mono">{Math.round((pxPerSec / 44) * 100)}%</span>
          <button
            type="button"
            className="as-icon-btn sm"
            onClick={() => setPxPerSec((z) => Math.min(120, z + 10))}
            title="Zoom in timeline"
            aria-label="Zoom in timeline"
          >
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      {/* Active Section Quick-Action Ribbon (ElevenLabs-style Section Controls) */}
      {activeSection && (
        <div className="as-section-action-bar" aria-label="Selected section controls">
          <div className="as-sec-bar-left">
            <span
              className="as-sec-pill"
              style={{
                backgroundColor: `${activeSection.color}22`,
                borderColor: activeSection.color,
                color: activeSection.color,
              }}
            >
              {activeSection.label}
            </span>
            <span className="as-sec-time mono">
              {activeSection.startSec.toFixed(1)}s – {activeSection.endSec.toFixed(1)}s
            </span>
          </div>
          <div className="as-sec-bar-actions">
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onLoopSection(activeSection)}
              title="Loop this section"
            >
              <Repeat size={11} /> Loop
            </button>
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onMoveSection(activeSection.id, -1)}
              title="Move section earlier"
            >
              <ArrowLeft size={11} />
            </button>
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onMoveSection(activeSection.id, 1)}
              title="Move section later"
            >
              <ArrowRight size={11} />
            </button>
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onResizeSection(activeSection.id, 2)}
              title="Extend section duration +2s"
            >
              +2s
            </button>
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onDuplicateSection(activeSection.id)}
              title="Duplicate section"
            >
              <Copy size={11} /> Dup
            </button>
            {sections.length > 1 && (
              <button
                type="button"
                className="as-btn as-btn-xs"
                onClick={() => onDeleteSection(activeSection.id)}
                title="Remove section block"
              >
                <Trash2 size={11} />
              </button>
            )}
            <span className="as-v-sep" aria-hidden="true" />
            <button
              id="audio-section-ai-replace-btn"
              type="button"
              className={`as-btn as-btn-xs ${entitlements.isPaid ? 'as-btn-ai' : 'as-btn-locked-xs'}`}
              onClick={() => onAiSectionAction(activeSection, 'replace')}
            >
              {entitlements.isPaid ? <Wand2 size={11} /> : <Lock size={10} />}
              <span>Replace / Inpaint</span>
            </button>
            <button
              id="audio-section-ai-extend-btn"
              type="button"
              className={`as-btn as-btn-xs ${entitlements.isPaid ? 'as-btn-ai' : 'as-btn-locked-xs'}`}
              onClick={() => onAiSectionAction(activeSection, 'extend')}
            >
              {entitlements.isPaid ? <Sparkles size={11} /> : <Lock size={10} />}
              <span>Extend Track</span>
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Multi-Track DAW Grid */}
      <div className="as-tl-scroll" ref={lanesWrapRef}>
        <div className="as-tl-grid" style={{ minWidth: 210 + timelineWidth }}>
          {/* Row 1: Section Blocks Overlay + Ruler */}
          <div className="as-tl-row as-tl-header-row">
            <div className="as-track-header-cell as-ruler-corner">
              <span>SECTIONS &amp; TIME</span>
              <span className="mono">{bpm} BPM</span>
            </div>
            <div className="as-ruler-stack" style={{ width: timelineWidth }}>
              {/* ElevenLabs-style Section Blocks Overlay */}
              <div className="as-sections-lane" aria-label="Song section blocks">
                {sections.map((sec) => {
                  const left = sec.startSec * pxPerSec;
                  const width = Math.max(36, (sec.endSec - sec.startSec) * pxPerSec);
                  const isSel = sec.id === activeSection?.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      className={`as-section-block ${isSel ? 'selected' : ''}`}
                      style={{
                        left,
                        width,
                        borderColor: sec.color,
                        backgroundColor: `${sec.color}${isSel ? '30' : '1a'}`,
                      }}
                      onClick={() => onSelectSection(sec.id)}
                      onDoubleClick={() => onLoopSection(sec)}
                      title={`${sec.label} (${sec.startSec.toFixed(1)}s–${sec.endSec.toFixed(1)}s) · Double-click to loop`}
                    >
                      <span
                        className="as-section-dot"
                        style={{ backgroundColor: sec.color }}
                      />
                      <span className="as-section-label">{sec.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Time Ruler */}
              <div
                className="as-time-ruler"
                onMouseDown={handleRulerMouseDown}
                role="slider"
                aria-label="Timeline playhead scrubber"
                aria-valuemin={0}
                aria-valuemax={timelineSeconds}
                aria-valuenow={Number(currentTimeSec.toFixed(2))}
                tabIndex={0}
              >
                {loopEnabled && (
                  <div
                    className="as-loop-bracket"
                    style={{
                      left: loopStartSec * pxPerSec,
                      width: Math.max(12, (loopEndSec - loopStartSec) * pxPerSec),
                    }}
                  />
                )}
                {barTicks.map((sec, idx) => (
                  <div
                    key={sec}
                    className="as-ruler-tick"
                    style={{ left: sec * pxPerSec }}
                  >
                    <span className="mono">
                      {idx + 1} · {sec.toFixed(0)}s
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Multi-Track Lanes */}
          <div className="as-tracks-container">
            {tracks.map((track) => {
              const trackClips = clips.filter((c) => c.trackId === track.id);
              const isSelectedTrack = track.id === selectedTrackId;
              return (
                <div
                  key={track.id}
                  className={`as-tl-row as-track-row ${isSelectedTrack ? 'selected' : ''} ${track.muted ? 'muted' : ''}`}
                  onClick={() => onSelectTrack(track.id)}
                >
                  {/* Track Header */}
                  <div className="as-track-header-cell">
                    <div
                      className="as-track-color-bar"
                      style={{ backgroundColor: track.color }}
                    />
                    <div className="as-track-head-main">
                      <div className="as-track-head-top">
                        <input
                          type="text"
                          className="as-track-name-input"
                          value={track.name}
                          onChange={(e) =>
                            onUpdateTrack(track.id, { name: e.target.value })
                          }
                          aria-label={`Track name ${track.name}`}
                          onClick={(e) => e.stopPropagation()}
                        />
                        {tracks.length > 1 && (
                          <button
                            type="button"
                            className="as-track-del-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteTrack(track.id);
                            }}
                            title="Delete track"
                            aria-label={`Delete track ${track.name}`}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>

                      <div className="as-track-controls">
                        <button
                          type="button"
                          className={`as-trk-pill ${track.muted ? 'on-mute' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { muted: !track.muted });
                          }}
                          title="Mute track"
                        >
                          M
                        </button>
                        <button
                          type="button"
                          className={`as-trk-pill ${track.solo ? 'on-solo' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { solo: !track.solo });
                          }}
                          title="Solo track"
                        >
                          S
                        </button>
                        <button
                          type="button"
                          className={`as-trk-pill ${track.recordArmed ? 'on-rec' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { recordArmed: !track.recordArmed });
                          }}
                          title="Record-Arm track for microphone"
                        >
                          <Mic size={10} />
                        </button>
                        <button
                          type="button"
                          className={`as-trk-pill ${track.locked ? 'on-lock' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { locked: !track.locked });
                          }}
                          title={track.locked ? 'Unlock track' : 'Lock track'}
                        >
                          {track.locked ? <Lock size={10} /> : <Unlock size={10} />}
                        </button>
                        <input
                          type="range"
                          min={-36}
                          max={6}
                          step={1}
                          value={track.volumeDb}
                          onChange={(e) =>
                            onUpdateTrack(track.id, { volumeDb: Number(e.target.value) })
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="as-trk-vol-slider"
                          aria-label={`${track.name} volume`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Track Clip Lane */}
                  <div
                    className={`as-track-lane ${dragHoverTrackId === track.id ? 'drag-over' : ''}`}
                    style={{
                      width: timelineWidth,
                      backgroundSize: `${barSec * pxPerSec}px 100%`,
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragHoverTrackId(track.id);
                    }}
                    onDragLeave={() => setDragHoverTrackId(null)}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                  >
                    {trackClips.map((clip) => {
                      const left = clip.startSec * pxPerSec;
                      const width = Math.max(26, clip.durationSec * pxPerSec);
                      const isSelClip = clip.id === selectedClipId;
                      const fadeInW = Math.min(width * 0.45, clip.fadeInSec * pxPerSec);
                      const fadeOutW = Math.min(width * 0.45, clip.fadeOutSec * pxPerSec);
                      const peaks =
                        clip.peaks.length > 0
                          ? clip.peaks
                          : [0.5, 0.75, 0.45, 0.85, 0.6, 0.4, 0.7, 0.5];

                      return (
                        <div
                          key={clip.id}
                          id={`audio-clip-${clip.id}`}
                          className={`as-clip ${isSelClip ? 'selected' : ''} ${clip.reversed ? 'reversed' : ''}`}
                          style={{
                            left,
                            width,
                            borderColor: clip.color,
                            backgroundColor: `${clip.color}24`,
                          }}
                          onMouseDown={(e) => startClipDrag(e, clip, 'move', track.locked)}
                        >
                          {/* Clip Header */}
                          <div
                            className="as-clip-header"
                            style={{ backgroundColor: `${clip.color}cc` }}
                          >
                            <span className="as-clip-name">{clip.name}</span>
                            <span
                              className="as-clip-gain-handle mono"
                              onMouseDown={(e) => startClipDrag(e, clip, 'gain', track.locked)}
                              title="Drag vertically to adjust clip gain (dB)"
                            >
                              {clip.gainDb > 0 ? `+${clip.gainDb}` : clip.gainDb}dB
                            </span>
                          </div>

                          {/* Waveform Bars */}
                          <div className="as-clip-wave" aria-hidden="true">
                            {peaks.map((amp, i) => (
                              <span
                                key={i}
                                style={{
                                  height: `${Math.max(12, Math.round(amp * 92))}%`,
                                  backgroundColor: clip.color,
                                }}
                              />
                            ))}
                          </div>

                          {/* Fade-In / Fade-Out Visual Slopes */}
                          {fadeInW > 3 && (
                            <svg
                              className="as-fade-svg left"
                              width={fadeInW}
                              height="100%"
                              viewBox={`0 0 ${fadeInW} 44`}
                              preserveAspectRatio="none"
                              aria-hidden="true"
                            >
                              <polygon
                                points={`0,0 ${fadeInW},0 0,44`}
                                fill="rgba(15,23,42,0.28)"
                              />
                            </svg>
                          )}
                          {fadeOutW > 3 && (
                            <svg
                              className="as-fade-svg right"
                              width={fadeOutW}
                              height="100%"
                              viewBox={`0 0 ${fadeOutW} 44`}
                              preserveAspectRatio="none"
                              aria-hidden="true"
                            >
                              <polygon
                                points={`0,0 ${fadeOutW},0 ${fadeOutW},44`}
                                fill="rgba(15,23,42,0.28)"
                              />
                            </svg>
                          )}

                          {/* Corner Fade-In / Fade-Out Handles */}
                          <div
                            className="as-fade-handle left"
                            onMouseDown={(e) => startClipDrag(e, clip, 'fade-in', track.locked)}
                            title="Drag horizontally for Fade In"
                          />
                          <div
                            className="as-fade-handle right"
                            onMouseDown={(e) => startClipDrag(e, clip, 'fade-out', track.locked)}
                            title="Drag horizontally for Fade Out"
                          />

                          {/* Edge Trim Handles */}
                          <div
                            className="as-trim-handle left"
                            onMouseDown={(e) => startClipDrag(e, clip, 'trim-left', track.locked)}
                            title="Drag to trim clip start"
                          />
                          <div
                            className="as-trim-handle right"
                            onMouseDown={(e) => startClipDrag(e, clip, 'trim-right', track.locked)}
                            title="Drag to trim clip end"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Full-Height Playhead Line */}
            <div
              className="as-playhead-line"
              style={{ left: 210 + currentTimeSec * pxPerSec }}
              aria-hidden="true"
            >
              <div className="as-playhead-cap" />
            </div>
          </div>
        </div>
      </div>

      {/* Add Section quick pills footer */}
      <div className="as-tl-footer-hint">
        <span>
          Tips: Drag clips to arrange · Corner handles for Fade In/Out · Press <kbd>B</kbd> to split · <kbd>Space</kbd> to play/pause
        </span>
        <div className="as-sec-quick-add">
          {(['intro', 'verse', 'chorus', 'bridge', 'outro'] as SectionType[]).map((st) => (
            <button
              key={st}
              type="button"
              className="as-sec-dot-btn"
              onClick={() => onAddSection(st)}
              title={`Append ${st} section marker`}
            >
              <span style={{ backgroundColor: SECTION_COLORS[st] }} />+{st}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
