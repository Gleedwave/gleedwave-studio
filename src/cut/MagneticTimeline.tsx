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
} from './types';

interface ClipDragSession {
  track: TrackId;
  clipId: string;
  mode: 'move' | 'trim-left' | 'trim-right';
  startClientX: number;
  origStart: number;
  origDuration: number;
  origSourceStart: number;
  sourceDuration: number;
  speed: number;
  isImage: boolean;
  moved: boolean;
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
  canUnlinkSelected?: boolean;
  onUnlinkSelected?: () => void;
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
    patch: { start?: number; duration?: number; sourceStart?: number },
  ) => void;
  onFinishClipDrag: (track: TrackId, moved: boolean) => void;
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
  canUnlinkSelected = false,
  onUnlinkSelected,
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

  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [trimTooltip, setTrimTooltip] = useState<{
    x: number;
    label: string;
  } | null>(null);

  const v1Muted = Boolean(channels?.V1?.muted);
  const a1Muted = Boolean(channels?.A1?.muted);
  const a2Muted = Boolean(channels?.A2?.muted);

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

  const getSnapPoints = useCallback(
    (excludeId: string): number[] => {
      const pts = [0, playhead, ...(markers ?? []).map((m) => m.time)];
      for (const c of v1Clips ?? []) {
        if (c.id !== excludeId) pts.push(c.start, c.start + c.duration);
      }
      for (const c of a1Clips ?? []) {
        if (c.id !== excludeId) pts.push(c.start, c.start + c.duration);
      }
      for (const c of a2Clips ?? []) {
        if (c.id !== excludeId) pts.push(c.start, c.start + c.duration);
      }
      for (const c of t1Clips ?? []) {
        if (c.id !== excludeId) pts.push(c.start, c.start + c.duration);
      }
      return pts;
    },
    [playhead, markers, v1Clips, a1Clips, a2Clips, t1Clips],
  );

  const applySnap = useCallback(
    (rawTime: number, excludeId: string): number => {
      if (!snapEnabled) {
        setSnapGuideTime(null);
        return Math.max(0, Number(rawTime.toFixed(2)));
      }
      const threshold = 10 / zoom;
      let best = rawTime;
      let bestDist = threshold;
      let guide: number | null = null;
      for (const pt of getSnapPoints(excludeId)) {
        const d = Math.abs(rawTime - pt);
        if (d < bestDist) {
          bestDist = d;
          best = pt;
          guide = pt;
        }
      }
      setSnapGuideTime(guide);
      return Math.max(0, Number(best.toFixed(2)));
    },
    [snapEnabled, zoom, getSnapPoints],
  );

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
    mode: 'move' | 'trim-left' | 'trim-right',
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
      const next = selectedKeys.includes(key)
        ? selectedKeys.filter((k) => k !== key)
        : [...selectedKeys, key];
      onSelectKeys(next);
      if (mode === 'move') return;
    } else if (!selectedKeys.includes(key)) {
      onSelectKeys([key]);
    }

    const vClip = track === 'V1' ? v1Clips.find((c) => c.id === clipId) : null;
    const aClip =
      track === 'A1'
        ? a1Clips.find((c) => c.id === clipId)
        : track === 'A2'
          ? a2Clips.find((c) => c.id === clipId)
          : null;
    const tClip = track === 'T1' ? t1Clips.find((c) => c.id === clipId) : null;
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

    if (drag.mode === 'move') {
      const nextStart = applySnap(drag.origStart + deltaSec, drag.clipId);
      onUpdateClipTiming(drag.track, drag.clipId, { start: nextStart });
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
        onUpdateClipTiming(drag.track, drag.clipId, {
          start: nextStart,
          duration: nextDur,
          sourceStart: nextSrcStart,
        });
        setTrimTooltip({ x: nextStart * zoom, label: `Dur ${nextDur.toFixed(1)}s` });
      } else {
        const nextDur = Number(Math.max(minDur, origEnd - nextStart).toFixed(2));
        onUpdateClipTiming(drag.track, drag.clipId, {
          start: Number(nextStart.toFixed(2)),
          duration: nextDur,
        });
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
    onUpdateClipTiming(drag.track, drag.clipId, { duration: rounded });
    setTrimTooltip({
      x: (drag.origStart + rounded) * zoom,
      label: `Dur ${rounded.toFixed(1)}s`,
    });
  };

  const handleCanvasPointerUp = () => {
    const drag = dragRef.current;
    if (drag) {
      onFinishClipDrag(drag.track, drag.moved);
    }
    dragRef.current = null;
    setSnapGuideTime(null);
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
      {clips.map((clip) => {
        const key = clipKey(track, clip.id);
        const isSel = selectedKeys.includes(key);
        const asset = mediaBinById.get(clip.mediaId);
        const peaks = asset?.waveform ?? [];
        const clipW = Math.max(40, clip.duration * zoom - 2);
        return (
          <div
            key={clip.id}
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
            <div className="cut-clip-badge-bar">
              <span className="cut-clip-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {clip.linkedGroupId && <Link2 size={10} style={{ flexShrink: 0, opacity: 0.9 }} />}
                {clip.name}
              </span>
              <span className="cut-clip-dur">{clip.duration.toFixed(1)}s</span>
            </div>
            <span
              className="cut-trim-handle left"
              onPointerDown={(e) => handleClipPointerDown(e, track, clip.id, 'trim-left')}
            />
            <span
              className="cut-trim-handle right"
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
          {onUnlinkSelected && (
            <button
              id="cut-unlink-btn"
              type="button"
              className="cut-nle-btn"
              title="Unlink selected V1 / A1 clips"
              onClick={onUnlinkSelected}
              disabled={!canUnlinkSelected}
            >
              <Unlink2 size={12} /> Unlink
            </button>
          )}
          <button
            id="cut-duplicate-btn"
            type="button"
            className="cut-nle-btn icon"
            title="Duplicate selected clip"
            onClick={onDuplicateSelected}
            disabled={selectedKeys.length !== 1}
          >
            <Copy size={12} />
          </button>
          <button
            id="cut-delete-btn"
            type="button"
            className="cut-nle-btn icon"
            title="Delete selected clip(s) (Del)"
            onClick={onDeleteSelected}
            disabled={selectedKeys.length === 0}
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
            <span className="mono">{markers.length}M</span>
          </div>

          <div className="cut-track-header t1">
            <div className="cut-track-name">
              <span className="cut-track-code">T1 · Titles</span>
              <span className="cut-track-sub">{t1Clips.length}</span>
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
              <span className="cut-track-sub">{v1Clips.length} clips</span>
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
              <span className="cut-track-sub">{a1Clips.length} clips</span>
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
              <span className="cut-track-sub">{a2Clips.length} clips</span>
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
                e.currentTarget.setPointerCapture(e.pointerId);
                onSetPlayhead(clientXToTime(e.clientX));
              }}
              onPointerMove={(e) => {
                if (scrubbingRef.current) onSetPlayhead(clientXToTime(e.clientX));
              }}
              onPointerUp={() => {
                scrubbingRef.current = false;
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
              {markers.map((marker) => (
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

            {/* T1 Titles Track (above V1 like FCP/Resolve!) */}
            <div
              className={`cut-lane t1 ${!t1Visible ? 'muted-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectKeys([]);
                  onSetPlayhead(clientXToTime(e.clientX));
                }
              }}
            >
              {t1Clips.map((tClip) => {
                const key = clipKey('T1', tClip.id);
                const isSel = selectedKeys.includes(key);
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
              {v1Clips.map((clip) => {
                const key = clipKey('V1', clip.id);
                const isSel = selectedKeys.includes(key);
                const asset = mediaBinById.get(clip.mediaId);
                const thumbs = asset?.thumbnails ?? [];
                const clipW = Math.max(40, clip.duration * zoom - 2);
                const tileCount = Math.max(1, Math.min(12, Math.ceil(clipW / 64)));
                return (
                  <div
                    key={clip.id}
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
                      <span className="cut-clip-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {clip.linkedGroupId && <Link2 size={10} style={{ flexShrink: 0, opacity: 0.9 }} />}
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
            {renderAudioLane('A1', a1Clips, a1Muted)}
            {renderAudioLane('A2', a2Clips, a2Muted)}

            {/* Live Trim Duration Tooltip */}
            {trimTooltip && (
              <div
                className="cut-trim-tooltip mono"
                style={{ left: `${trimTooltip.x}px` }}
              >
                {trimTooltip.label}
              </div>
            )}

            {/* Golden Magnetic Snap Guide */}
            {snapGuideTime !== null && (
              <div
                className="cut-snap-guide"
                style={{ left: `${snapGuideTime * zoom}px` }}
              />
            )}

            {/* Playhead Needle */}
            <div
              className="cut-playhead"
              style={{ left: `${playhead * zoom}px` }}
            >
              <div className="cut-playhead-handle" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
