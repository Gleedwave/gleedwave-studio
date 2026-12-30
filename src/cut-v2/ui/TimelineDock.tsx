import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  MousePointer2,
  Scissors,
  Trash2,
  Magnet,
  Lock,
  Unlock,
  Plus,
  ZoomIn,
  ZoomOut,
  Sparkles,
  ChevronUp,
  ChevronDown,
  GripHorizontal,
  Move,
} from 'lucide-react';
import type { TimelineClip, TimelineState, TimelineTrack, TrackId } from '../core/schema.ts';
import {
  MIN_CLIP_DURATION_MS,
  areTracksCompatible,
  snapTimeMs,
} from '../core/commands.ts';
import { WaveformCanvas } from './WaveformCanvas.tsx';
import type { WaveformPeaks } from '../audio/waveforms.ts';
import type { Keyframe } from '../core/schema.ts';

interface TimelineDockProps {
  timelineState: TimelineState;
  durationMs: number;
  playheadMs: number;
  fps: number;
  mediaName: string;
  selectedClip: { trackId: TrackId; clipId: string } | null;
  snapEnabled: boolean;
  timelineZoom: number;
  timelineHeight: number;
  waveform: WaveformPeaks;
  scaleKeyframes: Keyframe<number>[];
  rightSlot?: ReactNode;
  onChangeTimelineHeight: (height: number) => void;
  onToggleSnap: () => void;
  onToggleTrackLock: (trackId: TrackId) => void;
  onChangeZoom: (next: number) => void;
  onSelectClip: (selection: { trackId: TrackId; clipId: string } | null) => void;
  onScrub: (ms: number) => void;
  onSplitSelected: () => void;
  onDeleteSelected: () => void;
  onAddKeyframe: () => void;
  onAddEffectLayer: () => void;
  onDeleteEffectLayer: (trackId: TrackId, clipId: string) => void;
  onMoveClip: (
    sourceTrackId: TrackId,
    clipId: string,
    nextStartMs: number,
    targetTrackId?: TrackId
  ) => void;
  onTrimClip: (
    trackId: TrackId,
    clipId: string,
    nextStartMs: number,
    nextDurationMs: number,
    nextSourceOffsetMs?: number
  ) => void;
  onReorderTrack: (trackId: TrackId, direction: 'up' | 'down') => void;
}

interface ActiveDrag {
  mode: 'move' | 'trim-left' | 'trim-right';
  sourceTrackId: TrackId;
  sourceKind: TimelineTrack['kind'];
  targetTrackId: TrackId;
  clipId: string;
  clipName: string;
  startClientX: number;
  origStartMs: number;
  origDurationMs: number;
  origSourceOffsetMs: number;
  previewStartMs: number;
  previewDurationMs: number;
  previewSourceOffsetMs: number;
  deltaMs: number;
  snappedTo: number | null;
}

function formatOffsetTimecode(deltaMs: number, fps = 30): string {
  const sign = deltaMs < 0 ? '-' : '+';
  const absMs = Math.abs(Math.round(deltaMs));
  const totalSec = Math.floor(absMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const frames = Math.floor(((absMs % 1000) / 1000) * fps);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${sign}${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

function formatRulerTick(ms: number, fps = 30): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const frames = Math.floor(((safe % 1000) / 1000) * fps);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

export function TimelineDock({
  timelineState,
  durationMs,
  playheadMs,
  fps,
  mediaName,
  selectedClip,
  snapEnabled,
  timelineZoom,
  timelineHeight,
  waveform,
  scaleKeyframes,
  rightSlot,
  onChangeTimelineHeight,
  onToggleSnap,
  onToggleTrackLock,
  onChangeZoom,
  onSelectClip,
  onScrub,
  onSplitSelected,
  onDeleteSelected,
  onAddKeyframe,
  onAddEffectLayer,
  onDeleteEffectLayer,
  onMoveClip,
  onTrimClip,
  onReorderTrack,
}: TimelineDockProps) {
  const lanesContentRef = useRef<HTMLDivElement | null>(null);
  const trackRowRefs = useRef<Map<TrackId, HTMLDivElement>>(new Map());
  const [dragState, setDragState] = useState<ActiveDrag | null>(null);
  const dragSessionRef = useRef<ActiveDrag | null>(null);
  const isDragging = dragState !== null;
  const [scrubbingRuler, setScrubbingRuler] = useState(false);

  const playheadFraction = durationMs > 0 ? Math.min(1, Math.max(0, playheadMs / durationMs)) : 0;

  // Collect snap target timestamps (playhead, 0, 1s grid, other clip boundaries)
  const collectSnapTargets = useCallback(
    (excludeClipId: string): number[] => {
      const targets: number[] = [0, durationMs, Math.round(playheadMs)];
      for (let t = 1000; t < durationMs; t += 1000) {
        targets.push(t);
      }
      for (const track of timelineState.tracks) {
        for (const c of track.clips) {
          if (c.id === excludeClipId) continue;
          targets.push(c.startMs, c.startMs + c.durationMs);
        }
      }
      return targets;
    },
    [timelineState.tracks, durationMs, playheadMs]
  );

  // Compute time from clientX relative to lanesContentRef
  const clientXToMs = useCallback(
    (clientX: number): number => {
      const el = lanesContentRef.current;
      if (!el || durationMs <= 0) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return Math.round(frac * durationMs);
    },
    [durationMs]
  );

  // Smooth timeline ruler scrubbing
  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setScrubbingRuler(true);
    onScrub(clientXToMs(e.clientX));
  };

  useEffect(() => {
    if (!scrubbingRuler) return;
    const onMove = (e: PointerEvent) => {
      onScrub(clientXToMs(e.clientX));
    };
    const onUp = () => setScrubbingRuler(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [scrubbingRuler, clientXToMs, onScrub]);

  // Horizontal resize handle above timeline toolbar (row-resize)
  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = timelineHeight;

    const onMove = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      const nextH = Math.max(150, Math.min(480, Math.round(startHeight + dy)));
      onChangeTimelineHeight(nextH);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Start clip move or left/right edge trim
  const beginClipDrag = (
    e: React.PointerEvent,
    mode: ActiveDrag['mode'],
    track: TimelineTrack,
    clip: TimelineClip
  ) => {
    if (e.button !== 0 || track.locked) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectClip({ trackId: track.id, clipId: clip.id });
    const session: ActiveDrag = {
      mode,
      sourceTrackId: track.id,
      sourceKind: track.kind,
      targetTrackId: track.id,
      clipId: clip.id,
      clipName: track.id === 'V1' && clip.id === 'v1-main-1' ? mediaName : clip.name,
      startClientX: e.clientX,
      origStartMs: clip.startMs,
      origDurationMs: clip.durationMs,
      origSourceOffsetMs: clip.sourceOffsetMs ?? 0,
      previewStartMs: clip.startMs,
      previewDurationMs: clip.durationMs,
      previewSourceOffsetMs: clip.sourceOffsetMs ?? 0,
      deltaMs: 0,
      snappedTo: null,
    };
    dragSessionRef.current = session;
    setDragState(session);
  };

  // Track pointermove/pointerup during clip drag/trim
  useEffect(() => {
    const initial = dragSessionRef.current;
    if (!isDragging || !initial) return;
    const snapTargets = collectSnapTargets(initial.clipId);

    const onMove = (ev: PointerEvent) => {
      const el = lanesContentRef.current;
      if (!el || durationMs <= 0) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const msPerPx = durationMs / rect.width;
      const rawDeltaMs = Math.round((ev.clientX - initial.startClientX) * msPerPx);

      if (initial.mode === 'move') {
        let nextStart = Math.max(0, Math.min(durationMs - MIN_CLIP_DURATION_MS, initial.origStartMs + rawDeltaMs));
        let snappedTo: number | null = null;
        if (snapEnabled) {
          const snapped = snapTimeMs(nextStart, snapTargets, 180);
          nextStart = Math.min(durationMs - MIN_CLIP_DURATION_MS, snapped.snappedMs);
          snappedTo = snapped.snappedTo;
        }

        // Detect compatible vertical track target from pointer clientY
        let nextTrackId = initial.sourceTrackId;
        for (const t of timelineState.tracks) {
          if (!areTracksCompatible(initial.sourceKind, t.kind) || t.locked) continue;
          const rowEl = trackRowRefs.current.get(t.id);
          if (!rowEl) continue;
          const r = rowEl.getBoundingClientRect();
          if (ev.clientY >= r.top && ev.clientY <= r.bottom) {
            nextTrackId = t.id;
            break;
          }
        }

        setDragState((prev) =>
          prev
            ? {
                ...prev,
                targetTrackId: nextTrackId,
                previewStartMs: nextStart,
                deltaMs: nextStart - prev.origStartMs,
                snappedTo,
              }
            : null
        );
      } else if (initial.mode === 'trim-left') {
        const origEnd = initial.origStartMs + initial.origDurationMs;
        let nextStart = Math.max(
          0,
          Math.min(origEnd - MIN_CLIP_DURATION_MS, initial.origStartMs + rawDeltaMs)
        );
        let snappedTo: number | null = null;
        if (snapEnabled) {
          const snapped = snapTimeMs(nextStart, snapTargets, 160);
          if (snapped.snappedMs <= origEnd - MIN_CLIP_DURATION_MS) {
            nextStart = snapped.snappedMs;
            snappedTo = snapped.snappedTo;
          }
        }
        const delta = nextStart - initial.origStartMs;
        const nextDur = Math.max(MIN_CLIP_DURATION_MS, origEnd - nextStart);
        const nextOffset = Math.max(0, initial.origSourceOffsetMs + delta);
        setDragState((prev) =>
          prev
            ? {
                ...prev,
                previewStartMs: nextStart,
                previewDurationMs: nextDur,
                previewSourceOffsetMs: nextOffset,
                deltaMs: delta,
                snappedTo,
              }
            : null
        );
      } else if (initial.mode === 'trim-right') {
        const origEnd = initial.origStartMs + initial.origDurationMs;
        let nextEnd = Math.max(
          initial.origStartMs + MIN_CLIP_DURATION_MS,
          Math.min(durationMs, origEnd + rawDeltaMs)
        );
        let snappedTo: number | null = null;
        if (snapEnabled) {
          const snapped = snapTimeMs(nextEnd, snapTargets, 160);
          if (snapped.snappedMs >= initial.origStartMs + MIN_CLIP_DURATION_MS) {
            nextEnd = Math.min(durationMs, snapped.snappedMs);
            snappedTo = snapped.snappedTo;
          }
        }
        const nextDur = Math.max(MIN_CLIP_DURATION_MS, nextEnd - initial.origStartMs);
        setDragState((prev) =>
          prev
            ? {
                ...prev,
                previewDurationMs: nextDur,
                deltaMs: nextDur - prev.origDurationMs,
                snappedTo,
              }
            : null
        );
      }
    };

    const onUp = () => {
      dragSessionRef.current = null;
      setDragState((current) => {
        if (!current) return null;
        if (current.mode === 'move') {
          if (
            current.previewStartMs !== current.origStartMs ||
            current.targetTrackId !== current.sourceTrackId
          ) {
            onMoveClip(
              current.sourceTrackId,
              current.clipId,
              current.previewStartMs,
              current.targetTrackId
            );
            onSelectClip({ trackId: current.targetTrackId, clipId: current.clipId });
          }
        } else {
          if (
            current.previewStartMs !== current.origStartMs ||
            current.previewDurationMs !== current.origDurationMs
          ) {
            onTrimClip(
              current.sourceTrackId,
              current.clipId,
              current.previewStartMs,
              current.previewDurationMs,
              current.previewSourceOffsetMs
            );
          }
        }
        return null;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [
    isDragging,
    collectSnapTargets,
    durationMs,
    snapEnabled,
    timelineState.tracks,
    onMoveClip,
    onTrimClip,
    onSelectClip,
  ]);

  // Ruler tick marks (every 1s or 2s)
  const rulerTicks = useMemo(() => {
    const stepMs = durationMs <= 12_000 ? 1000 : 2000;
    const ticks: number[] = [];
    for (let t = 0; t <= durationMs; t += stepMs) {
      ticks.push(t);
    }
    return ticks;
  }, [durationMs]);

  // Helper to find adjacent compatible track for ▲ / ▼ quick-move buttons on selected clip
  const getAdjacentCompatibleTrack = (
    trackId: TrackId,
    dir: 'up' | 'down'
  ): TrackId | null => {
    const idx = timelineState.tracks.findIndex((t) => t.id === trackId);
    if (idx < 0) return null;
    const cur = timelineState.tracks[idx];
    const step = dir === 'up' ? -1 : 1;
    for (let i = idx + step; i >= 0 && i < timelineState.tracks.length; i += step) {
      const cand = timelineState.tracks[i];
      if (areTracksCompatible(cur.kind, cand.kind) && !cand.locked) {
        return cand.id;
      }
    }
    return null;
  };

  return (
    <section
      className="cutv2-timeline"
      data-testid="cutv2-timeline"
      style={{ height: timelineHeight, minHeight: 150, maxHeight: 480 }}
    >
      {/* Horizontal Resize Handle (row-resize) above timeline toolbar */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize timeline height"
        data-testid="timeline-resize-handle"
        onPointerDown={handleResizePointerDown}
        title="Drag to resize timeline height"
        style={{
          height: 8,
          flexShrink: 0,
          cursor: 'row-resize',
          background: '#111113',
          borderTop: '1px solid #27272a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          userSelect: 'none',
          touchAction: 'none',
          position: 'relative',
          zIndex: 10,
        }}
      >
        <GripHorizontal size={12} style={{ color: '#52525b', pointerEvents: 'none' }} />
      </div>

      {/* Bottom Split: Left Timeline Column + Optional Right Audio Mixer */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', minWidth: 0 }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {/* Slim Timeline Toolbar */}
          <div
            style={{
              height: 36,
              padding: '0 10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'nowrap',
              overflowX: 'auto',
              gap: 8,
              borderTop: '1px solid #1f1f23',
              borderBottom: '1px solid #27272a',
              background: '#111113',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'nowrap', flexShrink: 0 }}>
              <button
                type="button"
                className="cutv2-icon-btn"
                title="Select / Move Tool"
                style={{
                  height: 23,
                  padding: '0 6px',
                  gap: 3,
                  fontSize: 10.5,
                  borderColor: '#2563eb',
                  color: '#93c5fd',
                }}
              >
                <MousePointer2 size={10} /> Select
              </button>
              <button
                type="button"
                className="cutv2-icon-btn"
                onClick={onSplitSelected}
                disabled={!selectedClip}
                title="Split selected clip at playhead"
                style={{ height: 23, padding: '0 6px', gap: 3, fontSize: 10.5 }}
              >
                <Scissors size={10} /> Split
              </button>
              <button
                type="button"
                className="cutv2-icon-btn"
                onClick={onDeleteSelected}
                disabled={!selectedClip}
                title="Delete selected clip (Delete / Backspace)"
                style={{
                  height: 23,
                  padding: '0 6px',
                  gap: 3,
                  fontSize: 10.5,
                  borderColor: selectedClip ? 'rgba(239, 68, 68, 0.45)' : '#27272a',
                  color: selectedClip ? '#fca5a5' : '#71717a',
                }}
              >
                <Trash2 size={10} /> Delete
              </button>
              <button
                type="button"
                className="cutv2-icon-btn"
                aria-pressed={snapEnabled}
                onClick={onToggleSnap}
                title={snapEnabled ? 'Snap enabled' : 'Snap disabled'}
                style={{
                  height: 23,
                  padding: '0 6px',
                  gap: 3,
                  fontSize: 10.5,
                  borderColor: snapEnabled ? '#2563eb' : '#27272a',
                  color: snapEnabled ? '#93c5fd' : '#a1a1aa',
                }}
              >
                <Magnet size={10} /> Snap
              </button>
              <button
                type="button"
                className="cutv2-icon-btn"
                disabled={!selectedClip}
                onClick={() => {
                  if (selectedClip) onToggleTrackLock(selectedClip.trackId);
                }}
                title="Toggle Lock on selected track"
                style={{ height: 23, padding: '0 6px', gap: 3, fontSize: 10.5 }}
              >
                {selectedClip && timelineState.tracks.find((t) => t.id === selectedClip.trackId)?.locked ? (
                  <Lock size={10} />
                ) : (
                  <Unlock size={10} />
                )}{' '}
                Lock
              </button>
              <button
                type="button"
                className="cutv2-icon-btn"
                data-testid="toolbar-add-fx-layer"
                onClick={onAddEffectLayer}
                title="Add a non-destructive Effect Layer above video tracks"
                style={{
                  height: 23,
                  padding: '0 6px',
                  gap: 3,
                  fontSize: 10.5,
                  borderColor: 'rgba(168, 85, 247, 0.5)',
                  background: 'rgba(147, 51, 234, 0.16)',
                  color: '#e9d5ff',
                }}
              >
                <Sparkles size={10} /> + Add Effect Layer
              </button>
              <button
                type="button"
                className="cutv2-icon-btn"
                onClick={onAddKeyframe}
                title="Add scale keyframe at playhead"
                style={{ height: 23, padding: '0 6px', gap: 3, fontSize: 10.5 }}
              >
                <Plus size={10} /> Keyframe
              </button>
            </div>

            {/* Timeline Zoom Slider (100% - 300%) + Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
              <button
                type="button"
                className="cutv2-icon-btn"
                aria-label="Zoom out timeline"
                title="Zoom out timeline"
                disabled={timelineZoom <= 1}
                onClick={() => onChangeZoom(Math.max(1, Number((timelineZoom - 0.5).toFixed(1))))}
                style={{ height: 23, minWidth: 22, padding: 0 }}
              >
                <ZoomOut size={11} />
              </button>
              <input
                type="range"
                aria-label="Timeline zoom"
                min={1}
                max={3}
                step={0.1}
                value={timelineZoom}
                onChange={(e) => onChangeZoom(Number(e.target.value))}
                style={{ width: 46, accentColor: '#2563eb', cursor: 'pointer' }}
              />
              <span
                className="cutv2-mono"
                style={{ fontSize: 10, color: '#a1a1aa', minWidth: 32, textAlign: 'center' }}
              >
                {Math.round(timelineZoom * 100)}%
              </span>
              <button
                type="button"
                className="cutv2-icon-btn"
                aria-label="Zoom in timeline"
                title="Zoom in timeline"
                disabled={timelineZoom >= 3}
                onClick={() => onChangeZoom(Math.min(3, Number((timelineZoom + 0.5).toFixed(1))))}
                style={{ height: 23, minWidth: 22, padding: 0 }}
              >
                <ZoomIn size={11} />
              </button>
            </div>
          </div>

          {/* Scrollable Multi-Track Body (Headers flex-shrink: 0 + Ruler/Lanes) */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              background: '#09090b',
              overflowY: 'auto',
              overflowX: 'hidden',
            }}
          >
        {/* Left Fixed Track Headers Column */}
        <div
          style={{
            width: 152,
            minWidth: 152,
            flexShrink: 0,
            borderRight: '1px solid #27272a',
            background: '#111113',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Ruler corner cell */}
          <div
            className="cutv2-mono"
            style={{
              height: 22,
              flexShrink: 0,
              padding: '0 10px',
              borderBottom: '1px solid #27272a',
              display: 'flex',
              alignItems: 'center',
              fontSize: 10,
              color: '#71717a',
              background: '#111113',
              boxSizing: 'border-box',
            }}
          >
            {formatRulerTick(playheadMs, fps)}
          </div>

          {timelineState.tracks.map((track, idx) => {
            const rowHeight = track.kind === 'fx' ? 40 : track.id === 'V1' ? 42 : track.id === 'A1' ? 38 : 38;
            const badgeColor =
              track.kind === 'fx'
                ? '#c084fc'
                : track.id === 'V2'
                  ? '#c4b5fd'
                  : track.id === 'V1'
                    ? '#93c5fd'
                    : track.id === 'A1'
                      ? '#6ee7b7'
                      : '#7dd3fc';
            const canMoveUp =
              idx > 0 && timelineState.tracks[idx - 1].kind === track.kind;
            const canMoveDown =
              idx < timelineState.tracks.length - 1 &&
              timelineState.tracks[idx + 1].kind === track.kind;

            return (
              <div
                key={track.id}
                data-track-header={track.id}
                style={{
                  height: rowHeight,
                  flexShrink: 0,
                  padding: '0 6px 0 10px',
                  borderBottom: '1px solid #27272a',
                  background: track.kind === 'fx' ? 'rgba(147, 51, 234, 0.1)' : '#111113',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 4,
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: badgeColor, lineHeight: 1.2 }}>
                    {track.label}
                  </span>
                  <span
                    style={{
                      fontSize: 9.5,
                      color: track.kind === 'fx' ? '#d8b4fe' : '#71717a',
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {track.subtitle}
                  </span>
                </div>

                {/* ▲ ▼ Track Reorder Buttons */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1, flexShrink: 0 }}>
                  <button
                    type="button"
                    data-testid={`track-up-${track.id}`}
                    disabled={!canMoveUp}
                    onClick={() => onReorderTrack(track.id, 'up')}
                    title={`Move ${track.id} track up`}
                    aria-label={`Move ${track.id} track up`}
                    style={{
                      width: 16,
                      height: 13,
                      padding: 0,
                      borderRadius: 3,
                      border: '1px solid #27272a',
                      background: '#171717',
                      color: canMoveUp ? '#a1a1aa' : '#3f3f46',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: canMoveUp ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <ChevronUp size={10} />
                  </button>
                  <button
                    type="button"
                    data-testid={`track-down-${track.id}`}
                    disabled={!canMoveDown}
                    onClick={() => onReorderTrack(track.id, 'down')}
                    title={`Move ${track.id} track down`}
                    aria-label={`Move ${track.id} track down`}
                    style={{
                      width: 16,
                      height: 13,
                      padding: 0,
                      borderRadius: 3,
                      border: '1px solid #27272a',
                      background: '#171717',
                      color: canMoveDown ? '#a1a1aa' : '#3f3f46',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: canMoveDown ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <ChevronDown size={10} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Scrollable Ruler & Track Lanes */}
        <div style={{ flex: 1, minWidth: 0, overflowX: 'auto', overflowY: 'visible' }}>
          <div
            ref={lanesContentRef}
            style={{
              position: 'relative',
              width: `${Math.round(timelineZoom * 100)}%`,
              minWidth: '100%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Scrubbable Timecode Ruler */}
            <div
              data-testid="timeline-ruler"
              onPointerDown={handleRulerPointerDown}
              style={{
                position: 'relative',
                height: 22,
                flexShrink: 0,
                borderBottom: '1px solid #27272a',
                background: '#111113',
                cursor: 'ew-resize',
                userSelect: 'none',
                boxSizing: 'border-box',
              }}
            >
              {rulerTicks.map((tickMs) => {
                const pct = durationMs > 0 ? (tickMs / durationMs) * 100 : 0;
                return (
                  <div
                    key={tickMs}
                    style={{
                      position: 'absolute',
                      left: `${pct}%`,
                      top: 0,
                      bottom: 0,
                      borderLeft: '1px solid #27272a',
                      paddingLeft: 4,
                      display: 'flex',
                      alignItems: 'center',
                      fontSize: 9.5,
                      color: '#71717a',
                      pointerEvents: 'none',
                    }}
                    className="cutv2-mono"
                  >
                    {tickMs < durationMs ? formatRulerTick(tickMs, fps) : ''}
                  </div>
                );
              })}
            </div>

            {/* Track Lanes (all flex-shrink: 0) */}
            {timelineState.tracks.map((track) => {
              const rowHeight = track.kind === 'fx' ? 40 : track.id === 'V1' ? 42 : track.id === 'A1' ? 38 : 38;
              const isDropTarget =
                dragState?.mode === 'move' &&
                dragState.targetTrackId === track.id &&
                dragState.sourceTrackId !== track.id;

              const clipBg =
                track.kind === 'fx'
                  ? 'rgba(147, 51, 234, 0.28)'
                  : track.id === 'V2'
                    ? 'rgba(139, 92, 246, 0.16)'
                    : track.id === 'V1'
                      ? 'rgba(37, 99, 235, 0.18)'
                      : track.id === 'A1'
                        ? 'rgba(16, 185, 129, 0.14)'
                        : 'rgba(14, 165, 233, 0.14)';
              const clipBorder =
                track.kind === 'fx'
                  ? 'rgba(192, 132, 252, 0.65)'
                  : track.id === 'V2'
                    ? 'rgba(167, 139, 250, 0.35)'
                    : track.id === 'V1'
                      ? 'rgba(96, 165, 250, 0.35)'
                      : track.id === 'A1'
                        ? 'rgba(52, 211, 153, 0.32)'
                        : 'rgba(56, 189, 248, 0.32)';
              const clipText =
                track.kind === 'fx'
                  ? '#f3e8ff'
                  : track.id === 'V2'
                    ? '#ddd6fe'
                    : track.id === 'V1'
                      ? '#dbeafe'
                      : track.id === 'A1'
                        ? '#d1fae5'
                        : '#e0f2fe';

              return (
                <div
                  key={track.id}
                  ref={(node) => {
                    if (node) trackRowRefs.current.set(track.id, node);
                    else trackRowRefs.current.delete(track.id);
                  }}
                  data-track-id={track.id}
                  data-track-kind={track.kind}
                  style={{
                    position: 'relative',
                    height: rowHeight,
                    flexShrink: 0,
                    borderBottom: '1px solid #27272a',
                    background: isDropTarget
                      ? 'rgba(37, 99, 235, 0.14)'
                      : track.kind === 'fx'
                        ? 'rgba(147, 51, 234, 0.08)'
                        : 'transparent',
                    boxSizing: 'border-box',
                    overflow: 'visible',
                  }}
                >
                  {/* Embedded green audio waveform backdrop on A1, A2, A3 */}
                  {track.kind === 'audio' && track.clips.length > 0 && (
                    <div style={{ position: 'absolute', inset: 0, opacity: track.id === 'A1' ? 0.42 : 0.28, pointerEvents: 'none', overflow: 'hidden' }}>
                      <WaveformCanvas
                        waveform={waveform}
                        playheadFraction={playheadFraction}
                        height={rowHeight}
                        color="#22c55e"
                      />
                    </div>
                  )}

                  {track.clips.map((clip) => {
                    const isBeingTrimmed =
                      dragState &&
                      dragState.clipId === clip.id &&
                      dragState.mode !== 'move';
                    const isBeingMoved =
                      dragState &&
                      dragState.clipId === clip.id &&
                      dragState.mode === 'move';

                    const effectiveStart = isBeingTrimmed ? dragState.previewStartMs : clip.startMs;
                    const effectiveDur = isBeingTrimmed ? dragState.previewDurationMs : clip.durationMs;

                    const leftPct =
                      durationMs > 0 ? Math.min(100, Math.max(0, (effectiveStart / durationMs) * 100)) : 0;
                    const widthPct =
                      durationMs > 0
                        ? Math.min(100 - leftPct, Math.max(4, (effectiveDur / durationMs) * 100))
                        : 100;
                    const isSelected =
                      selectedClip?.trackId === track.id && selectedClip?.clipId === clip.id;

                    const upTrack = getAdjacentCompatibleTrack(track.id, 'up');
                    const downTrack = getAdjacentCompatibleTrack(track.id, 'down');

                    return (
                      <div
                        key={clip.id}
                        data-clip-id={clip.id}
                        data-clip-track={track.id}
                        data-clip-start-ms={clip.startMs}
                        data-clip-duration-ms={clip.durationMs}
                        onPointerDown={(e) => beginClipDrag(e, 'move', track, clip)}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectClip({ trackId: track.id, clipId: clip.id });
                        }}
                        style={{
                          position: 'absolute',
                          top: 3,
                          bottom: 3,
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          borderRadius: 5,
                          border: '1px solid',
                          borderColor: isSelected
                            ? track.kind === 'fx'
                              ? '#c084fc'
                              : '#3b82f6'
                            : clipBorder,
                          boxShadow: isSelected
                            ? `inset 0 0 0 1px ${track.kind === 'fx' ? '#c084fc' : '#3b82f6'}`
                            : undefined,
                          background: clipBg,
                          opacity: isBeingMoved ? 0.35 : 1,
                          padding: '0 10px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          fontSize: 11,
                          fontWeight: 500,
                          color: clipText,
                          cursor: 'grab',
                          userSelect: 'none',
                          boxSizing: 'border-box',
                          zIndex: isSelected ? 4 : 1,
                          overflow: 'hidden',
                        }}
                      >
                        {/* Filmstrip Thumbnails Strip for V1 Video Clips */}
                        {track.id === 'V1' && clip.thumbnails && clip.thumbnails.length > 0 && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'flex',
                              pointerEvents: 'none',
                              opacity: 0.72,
                            }}
                          >
                            {clip.thumbnails.map((src, tIdx) => (
                              <img
                                key={tIdx}
                                src={src}
                                alt=""
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  height: '100%',
                                  objectFit: 'cover',
                                  borderRight: '1px solid rgba(9, 9, 11, 0.45)',
                                }}
                              />
                            ))}
                            <div
                              style={{
                                position: 'absolute',
                                inset: 0,
                                background:
                                  'linear-gradient(180deg, rgba(9,9,11,0.12) 0%, rgba(9,9,11,0.68) 100%)',
                              }}
                            />
                          </div>
                        )}

                        {/* Left Edge Trim Handle */}
                        <div
                          data-trim-handle="left"
                          title="Drag to trim clip start"
                          onPointerDown={(e) => beginClipDrag(e, 'trim-left', track, clip)}
                          style={{
                            position: 'absolute',
                            left: 0,
                            top: 0,
                            bottom: 0,
                            width: 7,
                            cursor: 'ew-resize',
                            borderTopLeftRadius: 5,
                            borderBottomLeftRadius: 5,
                            background: isSelected ? 'rgba(96, 165, 250, 0.35)' : 'transparent',
                            zIndex: 6,
                          }}
                        />

                        {/* Clip Label + Grab Indicator */}
                        <div
                          style={{
                            position: 'relative',
                            zIndex: 2,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            minWidth: 0,
                            flex: 1,
                            overflow: 'hidden',
                          }}
                        >
                          {track.kind === 'fx' && (
                            <Sparkles size={11} style={{ color: '#d8b4fe', flexShrink: 0 }} />
                          )}
                          {isSelected && (
                            <Move
                              size={10}
                              aria-label="Drag handle"
                              style={{ color: '#93c5fd', flexShrink: 0 }}
                            />
                          )}
                          <span
                            style={{
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              textShadow:
                                track.id === 'V1' && clip.thumbnails?.length
                                  ? '0 1px 3px rgba(0,0,0,0.9)'
                                  : undefined,
                            }}
                          >
                            {track.id === 'V1' && clip.id === 'v1-main-1' ? mediaName : clip.name}
                          </span>
                        </div>

                        {/* Direct Delete FX Layer button on FX clips */}
                        {track.kind === 'fx' && (
                          <button
                            type="button"
                            data-testid="fx-clip-delete-btn"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteEffectLayer(track.id, clip.id);
                            }}
                            title="Delete FX Layer (Non-Destructive — leaves V1 & V2 untouched)"
                            style={{
                              position: 'relative',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              height: 20,
                              padding: '0 6px',
                              borderRadius: 4,
                              border: '1px solid rgba(239, 68, 68, 0.5)',
                              background: 'rgba(9, 9, 11, 0.78)',
                              color: '#fca5a5',
                              fontSize: 10,
                              fontWeight: 600,
                              cursor: 'pointer',
                              flexShrink: 0,
                              zIndex: 5,
                            }}
                          >
                            <Trash2 size={10} /> Delete FX Layer
                          </button>
                        )}

                        {/* Selected Clip Directional Indicator Arrows (◀ ▶ ▲ ▼) */}
                        {isSelected && !dragState && (
                          <div
                            onPointerDown={(e) => e.stopPropagation()}
                            style={{
                              position: 'relative',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 2,
                              flexShrink: 0,
                              zIndex: 5,
                            }}
                          >
                            <button
                              type="button"
                              aria-label="Nudge clip left"
                              title="Nudge clip left (-250ms)"
                              onClick={(e) => {
                                e.stopPropagation();
                                onMoveClip(track.id, clip.id, Math.max(0, clip.startMs - 250), track.id);
                              }}
                              style={{
                                width: 16,
                                height: 16,
                                padding: 0,
                                borderRadius: 3,
                                border: '1px solid rgba(147, 197, 253, 0.4)',
                                background: 'rgba(9, 9, 11, 0.75)',
                                color: '#bfdbfe',
                                fontSize: 9,
                                lineHeight: 1,
                                cursor: 'pointer',
                              }}
                            >
                              ◀
                            </button>
                            <button
                              type="button"
                              aria-label="Nudge clip right"
                              title="Nudge clip right (+250ms)"
                              onClick={(e) => {
                                e.stopPropagation();
                                onMoveClip(
                                  track.id,
                                  clip.id,
                                  Math.min(durationMs - MIN_CLIP_DURATION_MS, clip.startMs + 250),
                                  track.id
                                );
                              }}
                              style={{
                                width: 16,
                                height: 16,
                                padding: 0,
                                borderRadius: 3,
                                border: '1px solid rgba(147, 197, 253, 0.4)',
                                background: 'rgba(9, 9, 11, 0.75)',
                                color: '#bfdbfe',
                                fontSize: 9,
                                lineHeight: 1,
                                cursor: 'pointer',
                              }}
                            >
                              ▶
                            </button>
                            {upTrack && (
                              <button
                                type="button"
                                aria-label={`Move clip up to ${upTrack}`}
                                title={`Move clip up to ${upTrack}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMoveClip(track.id, clip.id, clip.startMs, upTrack);
                                  onSelectClip({ trackId: upTrack, clipId: clip.id });
                                }}
                                style={{
                                  width: 16,
                                  height: 16,
                                  padding: 0,
                                  borderRadius: 3,
                                  border: '1px solid rgba(147, 197, 253, 0.4)',
                                  background: 'rgba(9, 9, 11, 0.75)',
                                  color: '#bfdbfe',
                                  fontSize: 9,
                                  lineHeight: 1,
                                  cursor: 'pointer',
                                }}
                              >
                                ▲
                              </button>
                            )}
                            {downTrack && (
                              <button
                                type="button"
                                aria-label={`Move clip down to ${downTrack}`}
                                title={`Move clip down to ${downTrack}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMoveClip(track.id, clip.id, clip.startMs, downTrack);
                                  onSelectClip({ trackId: downTrack, clipId: clip.id });
                                }}
                                style={{
                                  width: 16,
                                  height: 16,
                                  padding: 0,
                                  borderRadius: 3,
                                  border: '1px solid rgba(147, 197, 253, 0.4)',
                                  background: 'rgba(9, 9, 11, 0.75)',
                                  color: '#bfdbfe',
                                  fontSize: 9,
                                  lineHeight: 1,
                                  cursor: 'pointer',
                                }}
                              >
                                ▼
                              </button>
                            )}
                          </div>
                        )}

                        {/* Right Edge Trim Handle */}
                        <div
                          data-trim-handle="right"
                          title="Drag to trim clip end"
                          onPointerDown={(e) => beginClipDrag(e, 'trim-right', track, clip)}
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: 0,
                            bottom: 0,
                            width: 7,
                            cursor: 'ew-resize',
                            borderTopRightRadius: 5,
                            borderBottomRightRadius: 5,
                            background: isSelected ? 'rgba(96, 165, 250, 0.35)' : 'transparent',
                            zIndex: 6,
                          }}
                        />
                      </div>
                    );
                  })}

                  {/* Ghost Preview + Live Timecode Offset Tooltip during Move Drag */}
                  {dragState &&
                    dragState.mode === 'move' &&
                    dragState.targetTrackId === track.id && (
                      <div
                        data-testid="clip-drag-ghost"
                        style={{
                          position: 'absolute',
                          top: 3,
                          bottom: 3,
                          left: `${durationMs > 0 ? (dragState.previewStartMs / durationMs) * 100 : 0}%`,
                          width: `${durationMs > 0 ? Math.max(4, (dragState.previewDurationMs / durationMs) * 100) : 10}%`,
                          borderRadius: 5,
                          border: '1.5px dashed #60a5fa',
                          background: 'rgba(59, 130, 246, 0.24)',
                          pointerEvents: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          padding: '0 8px',
                          zIndex: 8,
                          boxSizing: 'border-box',
                        }}
                      >
                        <span
                          data-testid="clip-drag-tooltip"
                          className="cutv2-mono"
                          style={{
                            position: 'absolute',
                            top: -22,
                            left: 6,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: '#09090b',
                            border: '1px solid #3b82f6',
                            color: '#fafafa',
                            fontSize: 10,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
                          }}
                        >
                          {formatOffsetTimecode(dragState.deltaMs, fps)}
                          {dragState.targetTrackId !== dragState.sourceTrackId
                            ? ` → ${dragState.targetTrackId}`
                            : ''}
                          {dragState.snappedTo !== null ? ' · Snap' : ''}
                        </span>
                      </div>
                    )}

                  {/* V1 Keyframe Diamonds */}
                  {track.id === 'V1' &&
                    scaleKeyframes.map((kf) => {
                      const pct =
                        durationMs > 0 ? Math.min(100, Math.max(0, (kf.timeMs / durationMs) * 100)) : 0;
                      return (
                        <button
                          key={kf.timeMs}
                          type="button"
                          title={`Scale keyframe ${kf.value}x @ ${kf.timeMs}ms (${kf.easing ?? 'linear'})`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onScrub(kf.timeMs);
                          }}
                          style={{
                            position: 'absolute',
                            left: `calc(${pct}% - 4px)`,
                            top: '50%',
                            width: 8,
                            height: 8,
                            padding: 0,
                            transform: 'translateY(-50%) rotate(45deg)',
                            background: '#facc15',
                            border: '1px solid #09090b',
                            cursor: 'pointer',
                            zIndex: 5,
                          }}
                        />
                      );
                    })}
                </div>
              );
            })}

            {/* Snap Guide Line */}
            {dragState && dragState.snappedTo !== null && durationMs > 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${(dragState.snappedTo / durationMs) * 100}%`,
                  width: 1,
                  background: '#facc15',
                  pointerEvents: 'none',
                  zIndex: 6,
                }}
              />
            )}

            {/* Crisp Vertical Playhead Line with Scrubbable Top Handle */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${playheadFraction * 100}%`,
                width: 1.5,
                background: '#3b82f6',
                pointerEvents: 'none',
                zIndex: 7,
              }}
            >
              <div
                onPointerDown={handleRulerPointerDown}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 11,
                  height: 9,
                  background: '#3b82f6',
                  clipPath: 'polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%)',
                  pointerEvents: 'auto',
                  cursor: 'ew-resize',
                }}
              />
            </div>
          </div>
        </div>
      </div>
        </div>
        {rightSlot}
      </div>
    </section>
  );
}
