import {
  useRef,
  useState,
  useMemo,
  useCallback,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  MousePointer2,
  Scissors,
  Magnet,
  Trash2,
  Copy,
  Flag,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Type,
  Link2,
  Unlink2,
} from 'lucide-react';
import {
  type AudioChannelState,
  type AudioClip,
  type MediaAsset,
  type TextClip,
  type TimelineMarker,
  type TimelineTool,
  type TrackId,
  type VideoClip,
  clipKey,
  fmtShortTime,
  fmtTimecode,
} from './types';

export type ClipDragMode = 'move' | 'trim-left' | 'trim-right' | 'fade-in' | 'fade-out';

interface ClipDragSession {
  track: TrackId;
  clipId: string;
  mode: ClipDragMode;
  startClientX: number;
  origStart: number;
  origDuration: number;
  origSourceStart: number;
  origFadeIn: number;
  origFadeOut: number;
  sourceDuration: number;
  speed: number;
  isImage: boolean;
  moved: boolean;
}

interface SnapPoint {
  time: number;
  label: string;
}

interface MagneticTimelineProps {
  height: number;
  v1Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  markers: TimelineMarker[];
  mediaBinById: Map<string, MediaAsset>;
  selectedKeys: string[];
  playhead: number;
  totalDuration: number;
  zoom: number;
  tool: TimelineTool;
  snapEnabled: boolean;
  magneticRipple: boolean;
  t1Visible: boolean;
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  linkToggleState?: 'unlink' | 'link' | 'disabled';
  onToggleLinkSelected?: () => void;
  onSelectTool: (tool: TimelineTool) => void;
  onSetPlayhead: (time: number) => void;
  onSetZoom: (zoom: number) => void;
  onFitZoom: (viewportWidthPx: number) => void;
  onToggleSnap: () => void;
  onToggleMagnetic: () => void;
  onToggleT1Visible: () => void;
  onToggleMuteTrack: (track: 'V1' | 'A1' | 'A2') => void;
  onSelectKeys: (keys: string[]) => void;
  onSplitAtTime: (time: number, specific?: { track: TrackId; id: string }) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onAddMarker: () => void;
  onAddQuickText: () => void;
  onDropAssetOnLane: (assetId: string, track: 'V1' | 'A1' | 'A2', time: number) => void;
  onStartClipEditHistory: () => void;
  onUpdateClipTiming: (
    track: TrackId,
    clipId: string,
    patch: {
      start?: number;
      duration?: number;
      sourceStart?: number;
      fadeIn?: number;
      fadeOut?: number;
    },
    dragMode?: ClipDragMode,
  ) => void;
  onFinishClipDrag: (track: TrackId, moved: boolean, dragMode?: ClipDragMode) => void;
}

export function MagneticTimeline({
  height,
  v1Clips = [],
  a1Clips = [],
  a2Clips = [],
  t1Clips = [],
  markers = [],
  mediaBinById,
  selectedKeys = [],
  playhead,
  totalDuration,
  zoom,
  tool,
  snapEnabled,
  magneticRipple,
  t1Visible,
  channels,
  linkToggleState = 'disabled',
  onToggleLinkSelected,
  onSelectTool,
  onSetPlayhead,
  onSetZoom,
  onFitZoom,
  onToggleSnap,
  onToggleMagnetic,
  onToggleT1Visible,
  onToggleMuteTrack,
  onSelectKeys,
  onSplitAtTime,
  onDeleteSelected,
  onDuplicateSelected,
  onAddMarker,
  onAddQuickText,
  onDropAssetOnLane,
  onStartClipEditHistory,
  onUpdateClipTiming,
  onFinishClipDrag,
}: MagneticTimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const dragRef = useRef<ClipDragSession | null>(null);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [snapGuide, setSnapGuide] = useState<SnapPoint | null>(null);
  const [trimTooltip, setTrimTooltip] = useState<{
    x: number;
    label: string;
  } | null>(null);

  const v1Muted = Boolean(channels?.V1?.muted);
  const a1Muted = Boolean(channels?.A1?.muted);
  const a2Muted = Boolean(channels?.A2?.muted);

  const safeV1 = v1Clips ?? [];
  const safeA1 = a1Clips ?? [];
  const safeA2 = a2Clips ?? [];
  const safeT1 = t1Clips ?? [];
  const safeMarkers = markers ?? [];
  const safeSelected = selectedKeys ?? [];

  const timelineWidthPx = Math.max(720, Math.ceil((totalDuration + 2) * zoom));

  const rulerStepSec = zoom >= 130 ? 0.5 : zoom >= 65 ? 1 : 2;
  const rulerTicks = useMemo(() => {
    const ticks: number[] = [];
    const maxSec = Math.ceil(totalDuration + 2);
    for (let t = 0; t <= maxSec; t += rulerStepSec) {
      ticks.push(Number(t.toFixed(2)));
    }
    return ticks;
  }, [totalDuration, rulerStepSec]);

  const getSnapPoints = (excludeId: string): SnapPoint[] => {
    const pts: SnapPoint[] = [
      { time: 0, label: '00:00' },
      { time: playhead, label: 'Playhead' },
      ...safeMarkers.map((m) => ({
        time: m.time,
        label: m.label || 'Marker',
      })),
    ];
    for (const c of safeV1) {
      if (c.id !== excludeId) {
        pts.push(
          { time: c.start, label: 'V1 In' },
          { time: c.start + c.duration, label: 'V1 Out' },
        );
      }
    }
    for (const c of safeA1) {
      if (c.id !== excludeId) {
        pts.push(
          { time: c.start, label: 'A1 In' },
          { time: c.start + c.duration, label: 'A1 Out' },
        );
      }
    }
    for (const c of safeA2) {
      if (c.id !== excludeId) {
        pts.push(
          { time: c.start, label: 'A2 In' },
          { time: c.start + c.duration, label: 'A2 Out' },
        );
      }
    }
    for (const c of safeT1) {
      if (c.id !== excludeId) {
        pts.push(
          { time: c.start, label: 'T1 In' },
          { time: c.start + c.duration, label: 'T1 Out' },
        );
      }
    }
    return pts;
  };

  const applySnap = (rawTime: number, excludeId: string): number => {
    if (!snapEnabled) {
      setSnapGuide(null);
      return Math.max(0, Number(rawTime.toFixed(2)));
    }
    const threshold = 11 / zoom;
    let best = rawTime;
    let bestDist = threshold;
    let guide: SnapPoint | null = null;
    for (const pt of getSnapPoints(excludeId)) {
      const d = Math.abs(rawTime - pt.time);
      if (d < bestDist) {
        bestDist = d;
        best = pt.time;
        guide = pt;
      }
    }
    setSnapGuide(guide);
    return Math.max(0, Number(best.toFixed(2)));
  };

  const clientXToTime = useCallback(
    (clientX: number): number => {
      const el = canvasRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, clientX - rect.left);
      return Number(Math.min(totalDuration + 1, Math.max(0, x / zoom)).toFixed(2));
    },
    [zoom, totalDuration],
  );

  const handleClipPointerDown = (
    e: ReactPointerEvent<HTMLElement>,
    track: TrackId,
    clipId: string,
    mode: ClipDragMode,
  ) => {
    e.stopPropagation();

    // Blade tool splits immediately at clicked timestamp!
    if (tool === 'blade' && mode === 'move') {
      const clickTime = clientXToTime(e.clientX);
      onSetPlayhead(clickTime);
      onSplitAtTime(clickTime, { track, id: clipId });
      return;
    }

    const key = clipKey(track, clipId);
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      const next = safeSelected.includes(key)
        ? safeSelected.filter((k) => k !== key)
        : [...safeSelected, key];
      onSelectKeys(next);
      if (mode === 'move') return;
    } else if (!safeSelected.includes(key)) {
      onSelectKeys([key]);
    }

    const vClip = track === 'V1' ? safeV1.find((c) => c.id === clipId) : null;
    const aClip =
      track === 'A1'
        ? safeA1.find((c) => c.id === clipId)
        : track === 'A2'
          ? safeA2.find((c) => c.id === clipId)
          : null;
    const tClip = track === 'T1' ? safeT1.find((c) => c.id === clipId) : null;
    const target = vClip ?? aClip ?? tClip;
    if (!target) return;

    onStartClipEditHistory();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      track,
      clipId,
      mode,
      startClientX: e.clientX,
      origStart: target.start,
      origDuration: target.duration,
      origSourceStart: vClip?.sourceStart ?? aClip?.sourceStart ?? 0,
      origFadeIn: vClip?.fadeIn ?? aClip?.fadeIn ?? tClip?.fadeIn ?? 0,
      origFadeOut: vClip?.fadeOut ?? aClip?.fadeOut ?? tClip?.fadeOut ?? 0,
      sourceDuration: vClip?.sourceDuration ?? aClip?.sourceDuration ?? 60,
      speed: vClip?.speed ?? aClip?.speed ?? 1,
      isImage: vClip?.kind === 'image',
      moved: false,
    };
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaSec = (e.clientX - drag.startClientX) / zoom;
    if (Math.abs(deltaSec) > 0.02) drag.moved = true;

    const minDur = 0.25;

    if (drag.mode === 'fade-in') {
      const maxFade = Math.max(0, Number((drag.origDuration - drag.origFadeOut - 0.1).toFixed(2)));
      const nextFadeIn = Number(
        Math.max(0, Math.min(maxFade, drag.origFadeIn + deltaSec)).toFixed(2),
      );
      onUpdateClipTiming(drag.track, drag.clipId, { fadeIn: nextFadeIn }, 'fade-in');
      setTrimTooltip({
        x: (drag.origStart + nextFadeIn) * zoom,
        label: `Fade In ${nextFadeIn.toFixed(2)}s`,
      });
      return;
    }

    if (drag.mode === 'fade-out') {
      const maxFade = Math.max(0, Number((drag.origDuration - drag.origFadeIn - 0.1).toFixed(2)));
      const nextFadeOut = Number(
        Math.max(0, Math.min(maxFade, drag.origFadeOut - deltaSec)).toFixed(2),
      );
      onUpdateClipTiming(drag.track, drag.clipId, { fadeOut: nextFadeOut }, 'fade-out');
      setTrimTooltip({
        x: (drag.origStart + drag.origDuration - nextFadeOut) * zoom,
        label: `Fade Out ${nextFadeOut.toFixed(2)}s`,
      });
      return;
    }

    if (drag.mode === 'move') {
      const nextStart = applySnap(drag.origStart + deltaSec, drag.clipId);
      onUpdateClipTiming(drag.track, drag.clipId, { start: nextStart }, 'move');
      setTrimTooltip({ x: nextStart * zoom, label: `Start ${fmtShortTime(nextStart)}` });
      return;
    }

    if (drag.mode === 'trim-left') {
      const origEnd = drag.origStart + drag.origDuration;
      let nextStart = applySnap(drag.origStart + deltaSec, drag.clipId);
      nextStart = Math.min(origEnd - minDur, Math.max(0, nextStart));

      if ((drag.track === 'V1' || drag.track === 'A1' || drag.track === 'A2') && !drag.isImage) {
        const minDelta = -(drag.origSourceStart / drag.speed);
        const clampedDelta = Math.max(minDelta, nextStart - drag.origStart);
        nextStart = Number((drag.origStart + clampedDelta).toFixed(2));
        const nextDur = Number(Math.max(minDur, origEnd - nextStart).toFixed(2));
        const nextSrcStart = Number(
          Math.max(0, drag.origSourceStart + clampedDelta * drag.speed).toFixed(2),
        );
        onUpdateClipTiming(
          drag.track,
          drag.clipId,
          {
            start: nextStart,
            duration: nextDur,
            sourceStart: nextSrcStart,
          },
          'trim-left',
        );
        setTrimTooltip({ x: nextStart * zoom, label: `In ${fmtShortTime(nextStart)} · ${nextDur.toFixed(1)}s` });
      } else {
        const nextDur = Number(Math.max(minDur, origEnd - nextStart).toFixed(2));
        onUpdateClipTiming(
          drag.track,
          drag.clipId,
          {
            start: Number(nextStart.toFixed(2)),
            duration: nextDur,
          },
          'trim-left',
        );
        setTrimTooltip({ x: nextStart * zoom, label: `Dur ${nextDur.toFixed(1)}s` });
      }
      return;
    }

    // trim-right
    const snappedEnd = applySnap(drag.origStart + drag.origDuration + deltaSec, drag.clipId);
    let nextDur = Math.max(minDur, snappedEnd - drag.origStart);
    if ((drag.track === 'V1' || drag.track === 'A1' || drag.track === 'A2') && !drag.isImage) {
      const maxDur = (drag.sourceDuration - drag.origSourceStart) / drag.speed;
      nextDur = Math.min(Math.max(minDur, maxDur), nextDur);
    }
    const rounded = Number(nextDur.toFixed(2));
    onUpdateClipTiming(drag.track, drag.clipId, { duration: rounded }, 'trim-right');
    setTrimTooltip({
      x: (drag.origStart + rounded) * zoom,
      label: `Out ${fmtShortTime(drag.origStart + rounded)} · ${rounded.toFixed(1)}s`,
    });
  };

  const handleCanvasPointerUp = () => {
    const drag = dragRef.current;
    if (drag) {
      onFinishClipDrag(drag.track, drag.moved, drag.mode);
    }
    dragRef.current = null;
    setSnapGuide(null);
    setTrimTooltip(null);
  };

  const handleLaneDrop = (e: DragEvent<HTMLDivElement>, track: 'V1' | 'A1' | 'A2') => {
    e.preventDefault();
    const assetId = e.dataTransfer.getData('text/gleedwave-asset-id');
    if (!assetId) return;
    const dropSec = clientXToTime(e.clientX);
    onDropAssetOnLane(assetId, track, dropSec);
  };

  const renderAudioLane = (
    track: 'A1' | 'A2',
    clips: AudioClip[],
    muted: boolean,
  ) => (
    <div
      className={`cut-lane a1 ${muted ? 'muted-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => handleLaneDrop(e, track)}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onSelectKeys([]);
          onSetPlayhead(clientXToTime(e.clientX));
        }
      }}
    >
      {(clips ?? []).map((clip) => {
        const key = clipKey(track, clip.id);
        const isSel = safeSelected.includes(key);
        const asset = mediaBinById.get(clip.mediaId);
        const peaks = asset?.waveform ?? [];
        const clipW = Math.max(40, clip.duration * zoom - 2);
        const fadeInPx = Math.min(clipW * 0.48, Math.max(0, clip.fadeIn * zoom));
        const fadeOutPx = Math.min(clipW * 0.48, Math.max(0, clip.fadeOut * zoom));

        return (
          <div
            key={clip.id}
            data-clip-track={track}
            data-clip-id={clip.id}
            className={`cut-clip cut-clip-audio ${track === 'A2' ? 'a2-tint' : ''} ${isSel ? 'selected' : ''}`}
            style={{ left: `${clip.start * zoom}px`, width: `${clipW}px` }}
            onPointerDown={(e) => handleClipPointerDown(e, track, clip.id, 'move')}
          >
            {peaks.length > 0 && (
              <div className="cut-clip-waveform">
                {peaks
                  .slice(0, Math.min(peaks.length, Math.max(16, Math.floor(clipW / 4))))
                  .map((pk, idx) => (
                    <span
                      key={idx}
                      className="cut-wave-bar"
                      style={{ height: `${Math.max(14, Math.round(pk * 100))}%` }}
                    />
                  ))}
              </div>
            )}

            {/* Sloped Volume Envelope Fade In / Fade Out Curve Overlay */}
            {(fadeInPx > 1 || fadeOutPx > 1) && (
              <svg
                className="cut-audio-fade-svg"
                viewBox={`0 0 ${clipW} 40`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {fadeInPx > 1 && (
                  <>
                    <polygon
                      points={`0,0 ${fadeInPx},0 0,40`}
                      fill="rgba(2, 6, 23, 0.56)"
                    />
                    <line
                      x1="0"
                      y1="40"
                      x2={fadeInPx}
                      y2="2"
                      stroke="#5eead4"
                      strokeWidth="1.6"
                    />
                  </>
                )}
                {fadeOutPx > 1 && (
                  <>
                    <polygon
                      points={`${clipW - fadeOutPx},0 ${clipW},0 ${clipW},40`}
                      fill="rgba(2, 6, 23, 0.56)"
                    />
                    <line
                      x1={clipW - fadeOutPx}
                      y1="2"
                      x2={clipW}
                      y2="40"
                      stroke="#5eead4"
                      strokeWidth="1.6"
                    />
                  </>
                )}
              </svg>
            )}

            <div className="cut-clip-badge-bar">
              <span
                className="cut-clip-label"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                {clip.linkedGroupId && (
                  <Link2 size={10} style={{ flexShrink: 0, opacity: 0.92 }} />
                )}
                {clip.name}
              </span>
              <span className="cut-clip-dur">{clip.duration.toFixed(1)}s</span>
            </div>

            {/* Draggable Audio Fade-In & Fade-Out Corner Handles */}
            <span
              className="cut-fade-handle in"
              style={{ left: `${Math.max(4, fadeInPx)}px` }}
              title={`Drag to adjust Fade In (${clip.fadeIn.toFixed(2)}s)`}
              onPointerDown={(e) => handleClipPointerDown(e, track, clip.id, 'fade-in')}
            />
            <span
              className="cut-fade-handle out"
              style={{ right: `${Math.max(4, fadeOutPx)}px` }}
              title={`Drag to adjust Fade Out (${clip.fadeOut.toFixed(2)}s)`}
              onPointerDown={(e) => handleClipPointerDown(e, track, clip.id, 'fade-out')}
            />

            {/* Independent Trim Handles (supports J-cut / L-cut even when linked!) */}
            <span
              className="cut-trim-handle left"
              title="Trim audio In edge (J-cut)"
              onPointerDown={(e) => handleClipPointerDown(e, track, clip.id, 'trim-left')}
            />
            <span
              className="cut-trim-handle right"
              title="Trim audio Out edge (L-cut)"
              onPointerDown={(e) => handleClipPointerDown(e, track, clip.id, 'trim-right')}
            />
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="cut-timeline-dock" style={{ height }}>
      <div className="cut-timeline-toolbar">
        <div className="cut-timeline-group">
          <button
            id="cut-tool-select-btn"
            type="button"
            className={`cut-nle-btn ${tool === 'select' ? 'active' : ''}`}
            title="Select Tool (A)"
            onClick={() => onSelectTool('select')}
          >
            <MousePointer2 size={12} /> A
          </button>
          <button
            id="cut-tool-blade-btn"
            type="button"
            className={`cut-nle-btn ${tool === 'blade' ? 'active' : ''}`}
            title="Blade Tool (B)"
            onClick={() => onSelectTool('blade')}
          >
            <Scissors size={12} /> B
          </button>
          <button
            id="cut-split-btn"
            type="button"
            className="cut-nle-btn"
            title="Split at playhead (S)"
            onClick={() => onSplitAtTime(playhead)}
          >
            Split (S)
          </button>
          <button
            id="cut-magnetic-btn"
            type="button"
            className={`cut-nle-btn ${magneticRipple ? 'active' : ''}`}
            title="Magnetic Ripple Timeline (closes V1 gaps automatically)"
            onClick={onToggleMagnetic}
          >
            <Link2 size={12} /> Magnetic
          </button>
          <button
            id="cut-snap-btn"
            type="button"
            className={`cut-nle-btn ${snapEnabled ? 'active' : ''}`}
            title="Toggle Snapping (N)"
            onClick={onToggleSnap}
          >
            <Magnet size={12} /> Snap (N)
          </button>
          <button
            id="cut-marker-btn"
            type="button"
            className="cut-nle-btn"
            title="Add Timeline Marker (M)"
            onClick={onAddMarker}
          >
            <Flag size={12} /> M
          </button>
          <button
            id="cut-add-text-btn"
            type="button"
            className="cut-nle-btn"
            onClick={onAddQuickText}
          >
            <Type size={12} /> + Title
          </button>
          {onToggleLinkSelected && (
            <button
              id="cut-unlink-btn"
              type="button"
              className={`cut-nle-btn ${linkToggleState === 'unlink' ? 'active' : ''}`}
              title="Link / Unlink selected V1 & A1 pair (Cmd/Ctrl+L)"
              onClick={onToggleLinkSelected}
              disabled={linkToggleState === 'disabled'}
            >
              {linkToggleState === 'link' ? (
                <>
                  <Link2 size={12} /> Link
                </>
              ) : (
                <>
                  <Unlink2 size={12} /> Unlink
                </>
              )}
            </button>
          )}
          <button
            id="cut-duplicate-btn"
            type="button"
            className="cut-nle-btn icon"
            title="Duplicate selected clip"
            onClick={onDuplicateSelected}
            disabled={safeSelected.length !== 1}
          >
            <Copy size={12} />
          </button>
          <button
            id="cut-delete-btn"
            type="button"
            className="cut-nle-btn icon"
            title="Delete selected clip(s) (Del)"
            onClick={onDeleteSelected}
            disabled={safeSelected.length === 0}
          >
            <Trash2 size={12} />
          </button>
        </div>

        <div className="cut-timeline-group">
          <button
            id="cut-fit-zoom-btn"
            type="button"
            className="cut-nle-btn"
            title="Fit timeline to window (Shift+Z)"
            onClick={() => onFitZoom(scrollRef.current?.clientWidth ?? 760)}
          >
            <Maximize2 size={11} /> Fit
          </button>
          <button
            id="cut-zoom-out-btn"
            type="button"
            className="cut-nle-btn icon"
            onClick={() => onSetZoom(Math.max(30, zoom - 20))}
          >
            <ZoomOut size={12} />
          </button>
          <input
            id="cut-zoom-slider"
            type="range"
            min={30}
            max={220}
            step={5}
            value={zoom}
            onChange={(e) => onSetZoom(Number(e.target.value))}
            className="range-input"
            style={{ width: 82 }}
            aria-label="Timeline zoom"
          />
          <button
            id="cut-zoom-in-btn"
            type="button"
            className="cut-nle-btn icon"
            onClick={() => onSetZoom(Math.min(220, zoom + 20))}
          >
            <ZoomIn size={12} />
          </button>
        </div>
      </div>

      <div className="cut-timeline-viewport">
        <div className="cut-track-headers">
          <div className="cut-ruler-corner">
            <span>Tracks</span>
            <span className="mono">{safeMarkers.length}M</span>
          </div>

          <div className="cut-track-header t1">
            <div className="cut-track-name">
              <span className="cut-track-code">T1 · Titles</span>
              <span className="cut-track-sub">{safeT1.length}</span>
            </div>
            <button
              id="cut-toggle-t1-btn"
              type="button"
              className={`cut-track-action ${!t1Visible ? 'muted' : ''}`}
              onClick={onToggleT1Visible}
              title="Toggle T1 visibility"
            >
              {t1Visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
          </div>

          <div className="cut-track-header v1">
            <div className="cut-track-name">
              <span className="cut-track-code">V1 · Primary</span>
              <span className="cut-track-sub">{safeV1.length} clips</span>
            </div>
            <button
              id="cut-mute-v1-btn"
              type="button"
              className={`cut-track-action ${v1Muted ? 'muted' : ''}`}
              onClick={() => onToggleMuteTrack('V1')}
              title="Mute/Unmute V1"
            >
              {v1Muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          </div>

          <div className="cut-track-header a1">
            <div className="cut-track-name">
              <span className="cut-track-code">A1 · Music</span>
              <span className="cut-track-sub">{safeA1.length} clips</span>
            </div>
            <button
              id="cut-mute-a1-btn"
              type="button"
              className={`cut-track-action ${a1Muted ? 'muted' : ''}`}
              onClick={() => onToggleMuteTrack('A1')}
              title="Mute/Unmute A1"
            >
              {a1Muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          </div>

          <div className="cut-track-header a1">
            <div className="cut-track-name">
              <span className="cut-track-code">A2 · SFX/VO</span>
              <span className="cut-track-sub">{safeA2.length} clips</span>
            </div>
            <button
              id="cut-mute-a2-btn"
              type="button"
              className={`cut-track-action ${a2Muted ? 'muted' : ''}`}
              onClick={() => onToggleMuteTrack('A2')}
              title="Mute/Unmute A2"
            >
              {a2Muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          </div>
        </div>

        <div ref={scrollRef} className="cut-tracks-scroll">
          <div
            ref={canvasRef}
            className="cut-tracks-canvas"
            style={{ width: `${timelineWidthPx}px` }}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
          >
            {/* Graduated Time Ruler + Markers */}
            <div
              id="cut-time-ruler"
              className="cut-ruler"
              onPointerDown={(e) => {
                scrubbingRef.current = true;
                setIsScrubbing(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                onSetPlayhead(clientXToTime(e.clientX));
              }}
              onPointerMove={(e) => {
                if (scrubbingRef.current) onSetPlayhead(clientXToTime(e.clientX));
              }}
              onPointerUp={() => {
                scrubbingRef.current = false;
                setIsScrubbing(false);
              }}
            >
              {rulerTicks.map((sec) => (
                <div
                  key={sec}
                  className="cut-ruler-tick"
                  style={{ left: `${sec * zoom}px` }}
                >
                  {sec}s
                </div>
              ))}
              {safeMarkers.map((marker) => (
                <button
                  key={marker.id}
                  type="button"
                  className="cut-marker-flag"
                  title={`${marker.label} (${fmtShortTime(marker.time)})`}
                  style={{ left: `${marker.time * zoom}px` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSetPlayhead(marker.time);
                  }}
                />
              ))}
            </div>

            {/* T1 Titles Track */}
            <div
              className={`cut-lane t1 ${!t1Visible ? 'muted-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectKeys([]);
                  onSetPlayhead(clientXToTime(e.clientX));
                }
              }}
            >
              {safeT1.map((tClip) => {
                const key = clipKey('T1', tClip.id);
                const isSel = safeSelected.includes(key);
                return (
                  <div
                    key={tClip.id}
                    className={`cut-clip cut-clip-text ${isSel ? 'selected' : ''}`}
                    style={{
                      left: `${tClip.start * zoom}px`,
                      width: `${Math.max(44, tClip.duration * zoom - 2)}px`,
                    }}
                    onPointerDown={(e) => handleClipPointerDown(e, 'T1', tClip.id, 'move')}
                  >
                    <div className="cut-clip-badge-bar">
                      <span className="cut-clip-label">{tClip.text || 'Title'}</span>
                      <span className="cut-clip-dur">{tClip.duration.toFixed(1)}s</span>
                    </div>
                    <span
                      className="cut-trim-handle left"
                      onPointerDown={(e) => handleClipPointerDown(e, 'T1', tClip.id, 'trim-left')}
                    />
                    <span
                      className="cut-trim-handle right"
                      onPointerDown={(e) => handleClipPointerDown(e, 'T1', tClip.id, 'trim-right')}
                    />
                  </div>
                );
              })}
            </div>

            {/* V1 Primary Video / Image Magnetic Lane */}
            <div
              className={`cut-lane v1 ${v1Muted ? 'muted-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleLaneDrop(e, 'V1')}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectKeys([]);
                  onSetPlayhead(clientXToTime(e.clientX));
                }
              }}
            >
              {safeV1.map((clip) => {
                const key = clipKey('V1', clip.id);
                const isSel = safeSelected.includes(key);
                const asset = mediaBinById.get(clip.mediaId);
                const thumbs = asset?.thumbnails ?? [];
                const clipW = Math.max(40, clip.duration * zoom - 2);
                const tileCount = Math.max(1, Math.min(12, Math.ceil(clipW / 64)));
                return (
                  <div
                    key={clip.id}
                    data-clip-track="V1"
                    data-clip-id={clip.id}
                    className={`cut-clip cut-clip-video ${isSel ? 'selected' : ''}`}
                    style={{ left: `${clip.start * zoom}px`, width: `${clipW}px` }}
                    onPointerDown={(e) => handleClipPointerDown(e, 'V1', clip.id, 'move')}
                  >
                    {thumbs.length > 0 && (
                      <div className="cut-clip-filmstrip">
                        {Array.from({ length: tileCount }, (_, idx) => {
                          const tIdx = Math.min(
                            thumbs.length - 1,
                            Math.floor((idx / tileCount) * thumbs.length),
                          );
                          return (
                            <img key={idx} src={thumbs[tIdx]} alt="" draggable={false} />
                          );
                        })}
                      </div>
                    )}

                    {clip.transitionIn !== 'none' && (
                      <span className="cut-transition-pill">
                        {clip.transitionIn === 'cross-dissolve'
                          ? 'Dissolve'
                          : clip.transitionIn === 'dip-to-black'
                            ? 'Dip'
                            : 'Slide'}
                      </span>
                    )}

                    <div className="cut-clip-badge-bar">
                      <span
                        className="cut-clip-label"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        {clip.linkedGroupId && (
                          <Link2 size={10} style={{ flexShrink: 0, opacity: 0.92 }} />
                        )}
                        {clip.name}
                      </span>
                      <span className="cut-clip-dur">
                        {clip.speed !== 1 ? `${clip.speed}x · ` : ''}
                        {clip.reverse ? 'REV · ' : ''}
                        {clip.duration.toFixed(1)}s
                      </span>
                    </div>

                    <span
                      className="cut-trim-handle left"
                      onPointerDown={(e) => handleClipPointerDown(e, 'V1', clip.id, 'trim-left')}
                    />
                    <span
                      className="cut-trim-handle right"
                      onPointerDown={(e) => handleClipPointerDown(e, 'V1', clip.id, 'trim-right')}
                    />
                  </div>
                );
              })}
            </div>

            {/* A1 & A2 Audio Lanes */}
            {renderAudioLane('A1', safeA1, a1Muted)}
            {renderAudioLane('A2', safeA2, a2Muted)}

            {/* Live Trim / Fade Duration Tooltip */}
            {trimTooltip && (
              <div
                className="cut-trim-tooltip mono"
                style={{ left: `${trimTooltip.x}px` }}
              >
                {trimTooltip.label}
              </div>
            )}

            {/* Crisp Golden Magnetic Snap Guide + Snap Target Badge */}
            {snapGuide !== null && (
              <div
                className="cut-snap-guide"
                style={{ left: `${snapGuide.time * zoom}px` }}
              >
                <span className="cut-snap-guide-badge mono">{snapGuide.label}</span>
              </div>
            )}

            {/* Playhead Needle + Live SMPTE Timecode Tooltip while Scrubbing */}
            <div
              className="cut-playhead"
              style={{ left: `${playhead * zoom}px` }}
            >
              <div className="cut-playhead-handle" />
              {isScrubbing && (
                <div className="cut-playhead-smpte mono">
                  {fmtTimecode(playhead)}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
