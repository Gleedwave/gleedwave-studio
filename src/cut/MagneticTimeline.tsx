import {
  useRef,
  useState,
  useMemo,
  useCallback,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Undo2,
  Redo2,
  MousePointer2,
  Scissors,
  Magnet,
  Trash2,
  Copy,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Diamond,
  Sparkles,
  Gauge,
  Volume2,
  VolumeX,
  Crop,
  RotateCw,
  Snowflake,
  ArrowLeftRight,
  Mic,
  Square,
  Subtitles,
  Minus,
  Plus,
  Maximize2,
  Eye,
  EyeOff,
  Link2,
  Unlink2,
  Flag,
  Lock,
  Unlock,
  MoveHorizontal,
  ClipboardCopy,
  ClipboardPaste,
} from 'lucide-react';
import {
  type AudioChannelState,
  type AudioClip,
  type InspectorTabId,
  type MediaAsset,
  type OverlayClip,
  type TextClip,
  type TimelineMarker,
  type TimelineTool,
  type TrackId,
  type VideoClip,
  clipKey,
  fmtShortTime,
  fmtTimecode,
} from './types';

export type ClipDragMode = 'move' | 'trim-left' | 'trim-right' | 'fade-in' | 'fade-out' | 'slip';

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
  v2Clips?: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  markers: TimelineMarker[];
  mediaBinById: Map<string, MediaAsset>;
  selectedKeys: string[];
  playhead: number;
  totalDuration: number;
  zoom: number;
  trackHeight?: number;
  lockedTracks?: Partial<Record<TrackId, boolean>>;
  trackColors?: Partial<Record<TrackId, string>>;
  inPoint?: number | null;
  outPoint?: number | null;
  tool: TimelineTool;
  snapEnabled: boolean;
  magneticRipple: boolean;
  v2Visible?: boolean;
  t1Visible: boolean;
  o1Visible: boolean;
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  isPlaying: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isRecordingVoiceover: boolean;
  activeInspectorTab: InspectorTabId;
  activeV1Reverse?: boolean;
  activeV1Keyframe?: boolean;
  hasCopiedAttributes?: boolean;
  linkToggleState?: 'unlink' | 'link' | 'disabled';
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onPrevCut: () => void;
  onNextCut: () => void;
  onToggleLinkSelected?: () => void;
  onSelectTool: (tool: TimelineTool) => void;
  onSetPlayhead: (time: number) => void;
  onSetZoom: (zoom: number) => void;
  onSetTrackHeight?: (px: number) => void;
  onToggleLockTrack?: (track: TrackId) => void;
  onSetInPoint?: () => void;
  onSetOutPoint?: () => void;
  onClearInOut?: () => void;
  onRippleDelete?: () => void;
  onCopyAttributes?: () => void;
  onPasteAttributes?: () => void;
  onFitZoom: (viewportWidthPx: number) => void;
  onToggleSnap: () => void;
  onToggleMagnetic: () => void;
  onToggleV2Visible?: () => void;
  onToggleT1Visible: () => void;
  onToggleO1Visible: () => void;
  onToggleMuteTrack: (track: 'V1' | 'A1' | 'A2') => void;
  onSelectKeys: (keys: string[]) => void;
  onSplitAtTime: (time: number, specific?: { track: TrackId; id: string }) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onAddMarker: () => void;
  onAddQuickText: () => void;
  onAddQuickOverlay: () => void;
  onQuickAddVideo: () => void;
  onQuickAddAudio: () => void;
  onToggleKeyframe: () => void;
  onOpenInspectorTab: (tab: InspectorTabId) => void;
  onQuickRotateV1: () => void;
  onFreezeFrame: () => void;
  onToggleReverseV1: () => void;
  onToggleVoiceover: () => void;
  onSrtCaptions: () => void;
  onCycleCutTransition: (v1ClipId: string) => void;
  onDropAssetOnLane: (assetId: string, track: 'V1' | 'V2' | 'A1' | 'A2', time: number) => void;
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
  v2Clips = [],
  a1Clips = [],
  a2Clips = [],
  t1Clips = [],
  o1Clips = [],
  markers = [],
  mediaBinById,
  selectedKeys = [],
  playhead,
  totalDuration,
  zoom,
  trackHeight = 54,
  lockedTracks = {},
  trackColors = {},
  inPoint = null,
  outPoint = null,
  tool,
  snapEnabled,
  magneticRipple,
  v2Visible = true,
  t1Visible,
  o1Visible,
  channels,
  isPlaying,
  canUndo,
  canRedo,
  isRecordingVoiceover,
  activeInspectorTab,
  activeV1Reverse = false,
  activeV1Keyframe = false,
  hasCopiedAttributes = false,
  linkToggleState = 'disabled',
  onUndo,
  onRedo,
  onTogglePlay,
  onPrevCut,
  onNextCut,
  onToggleLinkSelected,
  onSelectTool,
  onSetPlayhead,
  onSetZoom,
  onSetTrackHeight,
  onToggleLockTrack,
  onSetInPoint,
  onSetOutPoint,
  onClearInOut,
  onRippleDelete,
  onCopyAttributes,
  onPasteAttributes,
  onFitZoom,
  onToggleSnap,
  onToggleMagnetic,
  onToggleV2Visible,
  onToggleT1Visible,
  onToggleO1Visible,
  onToggleMuteTrack,
  onSelectKeys,
  onSplitAtTime,
  onDeleteSelected,
  onDuplicateSelected,
  onAddMarker,
  onAddQuickText,
  onAddQuickOverlay,
  onQuickAddVideo,
  onQuickAddAudio,
  onToggleKeyframe,
  onOpenInspectorTab,
  onQuickRotateV1,
  onFreezeFrame,
  onToggleReverseV1,
  onToggleVoiceover,
  onSrtCaptions,
  onCycleCutTransition,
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
  const safeV2 = v2Clips ?? [];
  const safeA1 = a1Clips ?? [];
  const safeA2 = a2Clips ?? [];
  const safeT1 = t1Clips ?? [];
  const safeO1 = o1Clips ?? [];
  const safeMarkers = markers ?? [];
  const safeSelected = selectedKeys ?? [];

  const sortedV1 = useMemo(
    () => [...(v1Clips ?? [])].sort((a, b) => a.start - b.start),
    [v1Clips],
  );
  const sortedV2 = useMemo(
    () => [...(v2Clips ?? [])].sort((a, b) => a.start - b.start),
    [v2Clips],
  );

  const timelineWidthPx = Math.max(720, Math.ceil((totalDuration + 2) * zoom));

  const rulerStepSec = zoom >= 130 ? 1 : zoom >= 65 ? 2 : 5;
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
    if (inPoint !== null) pts.push({ time: inPoint, label: 'In' });
    if (outPoint !== null) pts.push({ time: outPoint, label: 'Out' });
    for (const c of safeV1) {
      if (c.id !== excludeId) {
        pts.push(
          { time: c.start, label: 'V1 In' },
          { time: c.start + c.duration, label: 'V1 Out' },
        );
      }
    }
    for (const c of safeV2) {
      if (c.id !== excludeId) {
        pts.push(
          { time: c.start, label: 'V2 In' },
          { time: c.start + c.duration, label: 'V2 Out' },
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
    for (const c of safeO1) {
      if (c.id !== excludeId) {
        pts.push(
          { time: c.start, label: 'O1 In' },
          { time: c.start + c.duration, label: 'O1 Out' },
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

    if (lockedTracks?.[track]) {
      return;
    }

    if (tool === 'blade' && mode === 'move') {
      const clickTime = clientXToTime(e.clientX);
      onSetPlayhead(clickTime);
      onSplitAtTime(clickTime, { track, id: clipId });
      return;
    }

    const effectiveMode: ClipDragMode =
      tool === 'slip' && mode === 'move' ? 'slip' : mode;

    const key = clipKey(track, clipId);
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      const next = safeSelected.includes(key)
        ? safeSelected.filter((k) => k !== key)
        : [...safeSelected, key];
      onSelectKeys(next);
      if (effectiveMode === 'move') return;
    } else if (!safeSelected.includes(key)) {
      onSelectKeys([key]);
    }

    const vClip =
      track === 'V1'
        ? safeV1.find((c) => c.id === clipId)
        : track === 'V2'
          ? safeV2.find((c) => c.id === clipId)
          : null;
    const aClip =
      track === 'A1'
        ? safeA1.find((c) => c.id === clipId)
        : track === 'A2'
          ? safeA2.find((c) => c.id === clipId)
          : null;
    const tClip = track === 'T1' ? safeT1.find((c) => c.id === clipId) : null;
    const oClip = track === 'O1' ? safeO1.find((c) => c.id === clipId) : null;
    const target = vClip ?? aClip ?? tClip ?? oClip;
    if (!target) return;

    onStartClipEditHistory();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      track,
      clipId,
      mode: effectiveMode,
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

    if (drag.mode === 'slip') {
      if ((drag.track === 'V1' || drag.track === 'V2' || drag.track === 'A1' || drag.track === 'A2') && !drag.isImage) {
        const maxSrcStart = Math.max(0, drag.sourceDuration - drag.origDuration * drag.speed);
        const nextSrcStart = Number(
          Math.max(0, Math.min(maxSrcStart, drag.origSourceStart - deltaSec * drag.speed)).toFixed(2),
        );
        onUpdateClipTiming(drag.track, drag.clipId, { sourceStart: nextSrcStart }, 'slip');
        setTrimTooltip({
          x: drag.origStart * zoom,
          label: `Slip Src ${fmtShortTime(nextSrcStart)}`,
        });
      }
      return;
    }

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

      if (
        (drag.track === 'V1' || drag.track === 'V2' || drag.track === 'A1' || drag.track === 'A2') &&
        !drag.isImage
      ) {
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
        setTrimTooltip({
          x: nextStart * zoom,
          label: `In ${fmtShortTime(nextStart)} · ${nextDur.toFixed(1)}s`,
        });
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
    if (
      (drag.track === 'V1' || drag.track === 'V2' || drag.track === 'A1' || drag.track === 'A2') &&
      !drag.isImage
    ) {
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

  const handleLaneDrop = (e: DragEvent<HTMLDivElement>, track: 'V1' | 'V2' | 'A1' | 'A2') => {
    e.preventDefault();
    if (lockedTracks?.[track]) return;
    const assetId = e.dataTransfer.getData('text/gleedwave-asset-id');
    if (!assetId) return;
    const dropSec = clientXToTime(e.clientX);
    onDropAssetOnLane(assetId, track, dropSec);
  };

  const handleBladeOrSplitClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.shiftKey) {
      onSelectTool(tool === 'blade' ? 'select' : 'blade');
      return;
    }
    // Check if playhead sits strictly inside any clip; if so split immediately, otherwise toggle Blade tool!
    const minSlice = 0.2;
    const hasSplitTarget =
      safeV1.some((c) => playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice) ||
      safeV2.some((c) => playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice) ||
      safeA1.some((c) => playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice) ||
      safeA2.some((c) => playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice) ||
      safeT1.some((c) => playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice);

    if (hasSplitTarget) {
      onSplitAtTime(playhead);
    } else {
      onSelectTool(tool === 'blade' ? 'select' : 'blade');
    }
  };

  const renderAudioLane = (
    track: 'A1' | 'A2',
    clips: AudioClip[],
    muted: boolean,
  ) => (
    <div
      className={`cut-lane a1 ${muted ? 'muted-lane' : ''} ${lockedTracks?.[track] ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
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

            {(fadeInPx > 1 || fadeOutPx > 1) && (
              <svg
                className="cut-audio-fade-svg"
                viewBox={`0 0 ${clipW} 38`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {fadeInPx > 1 && (
                  <>
                    <polygon points={`0,0 ${fadeInPx},0 0,38`} fill="rgba(2, 6, 23, 0.56)" />
                    <line x1="0" y1="38" x2={fadeInPx} y2="2" stroke="#5eead4" strokeWidth="1.6" />
                  </>
                )}
                {fadeOutPx > 1 && (
                  <>
                    <polygon
                      points={`${clipW - fadeOutPx},0 ${clipW},0 ${clipW},38`}
                      fill="rgba(2, 6, 23, 0.56)"
                    />
                    <line
                      x1={clipW - fadeOutPx}
                      y1="2"
                      x2={clipW}
                      y2="38"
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
                {clip.voiceEffect && clip.voiceEffect !== 'none' && (
                  <span className="vn-clip-fx-tag">{clip.voiceEffect}</span>
                )}
              </span>
              <span className="cut-clip-dur">{clip.duration.toFixed(1)}s</span>
            </div>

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
      {/* DaVinci Resolve–Style Middle Action Toolbar (BETWEEN Monitor & Tracks) */}
      <div
        id="vn-middle-toolbar"
        className="vn-middle-toolbar"
        role="toolbar"
        aria-label="Timeline Editing Toolbar"
      >
        {/* LEFT GROUP: Undo, Redo, Select (A), Blade/Split, Duplicate, Delete, Magnet/Snap, Link */}
        <div className="vn-tb-group left">
          <button
            id="cut-undo-btn"
            type="button"
            className="vn-tb-btn"
            title="Undo (Cmd/Ctrl+Z)"
            aria-label="Undo"
            onClick={onUndo}
            disabled={!canUndo}
          >
            <Undo2 size={13} />
          </button>
          <button
            id="cut-redo-btn"
            type="button"
            className="vn-tb-btn"
            title="Redo (Cmd/Ctrl+Shift+Z)"
            aria-label="Redo"
            onClick={onRedo}
            disabled={!canRedo}
          >
            <Redo2 size={13} />
          </button>

          <span className="vn-tb-sep" aria-hidden="true" />

          <button
            id="cut-tool-select-btn"
            type="button"
            className={`vn-tb-btn ${tool === 'select' ? 'active' : ''}`}
            title="Select Tool (V / A)"
            aria-label="Select tool"
            onClick={() => onSelectTool('select')}
          >
            <MousePointer2 size={13} />
          </button>
          <button
            id="cut-split-btn"
            type="button"
            className={`vn-tb-btn ${tool === 'blade' ? 'active' : ''}`}
            title="Blade / Split at playhead (B / S / Cmd+K)"
            aria-label="Blade or split clip"
            onClick={handleBladeOrSplitClick}
          >
            <Scissors size={13} />
          </button>
          <button
            id="cut-tool-slip-btn"
            type="button"
            className={`vn-tb-btn ${tool === 'slip' ? 'active' : ''}`}
            title="Slip Trim Tool (Y) — slide source media inside clip bounds"
            aria-label="Slip trim tool"
            onClick={() => onSelectTool(tool === 'slip' ? 'select' : 'slip')}
          >
            <MoveHorizontal size={13} />
          </button>
          <button
            id="cut-duplicate-btn"
            type="button"
            className="vn-tb-btn"
            title="Duplicate selected clip"
            aria-label="Duplicate clip"
            onClick={onDuplicateSelected}
            disabled={safeSelected.length !== 1}
          >
            <Copy size={13} />
          </button>
          {onCopyAttributes && (
            <button
              id="cut-copy-attrs-btn"
              type="button"
              className="vn-tb-btn"
              title="Copy Color/Transform Attributes (Cmd/Ctrl+Shift+C)"
              aria-label="Copy clip attributes"
              onClick={onCopyAttributes}
              disabled={safeSelected.length !== 1}
            >
              <ClipboardCopy size={12} />
            </button>
          )}
          {onPasteAttributes && (
            <button
              id="cut-paste-attrs-btn"
              type="button"
              className={`vn-tb-btn ${hasCopiedAttributes ? 'active' : ''}`}
              title="Paste Attributes to selected clip (Cmd/Ctrl+Shift+V)"
              aria-label="Paste clip attributes"
              onClick={onPasteAttributes}
              disabled={!hasCopiedAttributes || safeSelected.length === 0}
            >
              <ClipboardPaste size={12} />
            </button>
          )}
          <button
            id="cut-delete-btn"
            type="button"
            className="vn-tb-btn danger"
            title="Delete selected clip(s) (Del · Shift+Backspace for Ripple Delete)"
            aria-label="Delete clip"
            onClick={(e) => {
              if (e.shiftKey && onRippleDelete) onRippleDelete();
              else onDeleteSelected();
            }}
            disabled={safeSelected.length === 0}
          >
            <Trash2 size={13} />
          </button>
          <button
            id="cut-snap-btn"
            type="button"
            className={`vn-tb-btn ${snapEnabled ? 'active' : ''}`}
            title={`Magnet / Snap ${snapEnabled ? 'On' : 'Off'} (N) · Magnetic Ripple ${magneticRipple ? 'On' : 'Off'}`}
            aria-label="Toggle magnetic snap"
            onClick={(e) => {
              if (e.shiftKey) onToggleMagnetic();
              else onToggleSnap();
            }}
          >
            <Magnet size={13} />
          </button>
          {onToggleLinkSelected && (
            <button
              id="cut-unlink-btn"
              type="button"
              className={`vn-tb-btn ${linkToggleState === 'unlink' ? 'active' : ''}`}
              title="Link / Unlink V1 + A1 pair (Cmd/Ctrl+L)"
              aria-label="Link or unlink audio"
              onClick={onToggleLinkSelected}
              disabled={linkToggleState === 'disabled'}
            >
              {linkToggleState === 'link' ? <Link2 size={13} /> : <Unlink2 size={13} />}
            </button>
          )}
          <button
            id="cut-marker-btn"
            type="button"
            className="vn-tb-btn"
            title="Add Timeline Marker (M)"
            aria-label="Add marker"
            onClick={onAddMarker}
          >
            <Flag size={12} />
          </button>
          {onSetInPoint && onSetOutPoint && (
            <div className="cut-io-btn-group">
              <button
                id="cut-mark-in-btn"
                type="button"
                className={`vn-tb-btn tiny mono ${inPoint !== null ? 'active' : ''}`}
                title="Mark In Point (I)"
                onClick={onSetInPoint}
              >
                I
              </button>
              <button
                id="cut-mark-out-btn"
                type="button"
                className={`vn-tb-btn tiny mono ${outPoint !== null ? 'active' : ''}`}
                title="Mark Out Point (O) · Double-click to clear"
                onClick={onSetOutPoint}
                onDoubleClick={onClearInOut}
              >
                O
              </button>
            </div>
          )}
        </div>

        {/* CENTER GROUP: Transport Controls (Previous Cut | Play / Pause | Next Cut) */}
        <div className="vn-tb-group center">
          <button
            id="cut-prev-cut-btn"
            type="button"
            className="vn-tb-btn"
            title="Previous Cut / Clip Edge (↑)"
            aria-label="Previous cut"
            onClick={onPrevCut}
          >
            <SkipBack size={13} />
          </button>
          <button
            id="cut-play-btn"
            type="button"
            className={`vn-tb-play-btn ${isPlaying ? 'playing' : ''}`}
            title="Play / Pause (Space)"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={onTogglePlay}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            id="cut-next-cut-btn"
            type="button"
            className="vn-tb-btn"
            title="Next Cut / Clip Edge (↓)"
            aria-label="Next cut"
            onClick={onNextCut}
          >
            <SkipForward size={13} />
          </button>
        </div>

        {/* RIGHT GROUP: Quick Clip Tools + Timeline Zoom (-, slider, +, Fit) */}
        <div className="vn-tb-group right">
          <button
            id="vn-tool-keyframe"
            type="button"
            className={`vn-tb-btn ${activeV1Keyframe ? 'active-accent' : ''}`}
            title="Keyframe — Toggle smooth Ken Burns zoom"
            aria-label="Keyframe"
            onClick={onToggleKeyframe}
          >
            <Diamond size={12} />
          </button>
          <button
            id="vn-tool-filter"
            type="button"
            className={`vn-tb-btn ${activeInspectorTab === 'filters' ? 'active' : ''}`}
            title="Filter & Color Looks"
            aria-label="Filter"
            onClick={() => onOpenInspectorTab('filters')}
          >
            <Sparkles size={13} />
          </button>
          <button
            id="vn-tool-speed"
            type="button"
            className={`vn-tb-btn ${activeInspectorTab === 'speed' ? 'active' : ''}`}
            title="Speed & Retime"
            aria-label="Speed"
            onClick={() => onOpenInspectorTab('speed')}
          >
            <Gauge size={13} />
          </button>
          <button
            id="vn-tool-volume"
            type="button"
            className={`vn-tb-btn ${activeInspectorTab === 'volume' ? 'active' : ''}`}
            title="Volume & Audio Fades"
            aria-label="Volume"
            onClick={() => onOpenInspectorTab('volume')}
          >
            <Volume2 size={13} />
          </button>
          <button
            id="vn-tool-crop"
            type="button"
            className={`vn-tb-btn ${activeInspectorTab === 'crop' ? 'active' : ''}`}
            title="Crop & Transform"
            aria-label="Crop"
            onClick={() => onOpenInspectorTab('crop')}
          >
            <Crop size={13} />
          </button>
          <button
            id="vn-tool-rotate"
            type="button"
            className="vn-tb-btn"
            title="Rotate +90° / Flip"
            aria-label="Rotate or flip"
            onClick={onQuickRotateV1}
          >
            <RotateCw size={13} />
          </button>
          <button
            id="vn-tool-freeze"
            type="button"
            className="vn-tb-btn"
            title="Freeze Frame (insert 2s still at playhead)"
            aria-label="Freeze frame"
            onClick={onFreezeFrame}
          >
            <Snowflake size={13} />
          </button>
          <button
            id="vn-tool-reverse"
            type="button"
            className={`vn-tb-btn ${activeV1Reverse ? 'active-accent' : ''}`}
            title="Reverse Playback"
            aria-label="Reverse clip"
            onClick={onToggleReverseV1}
          >
            <ArrowLeftRight size={13} />
          </button>
          <button
            id="vn-tool-voiceover"
            type="button"
            className={`vn-tb-btn ${isRecordingVoiceover ? 'recording' : ''}`}
            title={
              isRecordingVoiceover
                ? 'Stop Voiceover Recording (saves to A2)'
                : 'Voiceover / Mic Record to A2'
            }
            aria-label="Voiceover microphone"
            onClick={onToggleVoiceover}
          >
            {isRecordingVoiceover ? <Square size={11} /> : <Mic size={13} />}
          </button>
          <button
            id="vn-tool-srt"
            type="button"
            className="vn-tb-btn"
            title="SRT / Captions — Add subtitle at playhead (Shift-click to export .srt)"
            aria-label="SRT Captions"
            onClick={onSrtCaptions}
          >
            <Subtitles size={13} />
          </button>

          <span className="vn-tb-sep" aria-hidden="true" />

          <div className="vn-tb-zoom">
            <button
              id="cut-zoom-out-btn"
              type="button"
              className="vn-tb-btn tiny"
              title="Zoom Out"
              aria-label="Zoom out timeline"
              onClick={() => onSetZoom(Math.max(30, zoom - 20))}
            >
              <Minus size={11} />
            </button>
            <input
              id="cut-zoom-slider"
              type="range"
              min={30}
              max={220}
              step={5}
              value={zoom}
              onChange={(e) => onSetZoom(Number(e.target.value))}
              className="range-input vn-zoom-range"
              aria-label="Timeline zoom"
            />
            <button
              id="cut-zoom-in-btn"
              type="button"
              className="vn-tb-btn tiny"
              title="Zoom In"
              aria-label="Zoom in timeline"
              onClick={() => onSetZoom(Math.min(220, zoom + 20))}
            >
              <Plus size={11} />
            </button>
            <button
              id="cut-fit-zoom-btn"
              type="button"
              className="vn-tb-btn tiny"
              title="Fit Timeline to Window (Shift+Z)"
              aria-label="Fit timeline"
              onClick={() => onFitZoom(scrollRef.current?.clientWidth ?? 760)}
            >
              <Maximize2 size={11} />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Track Viewport */}
      <div
        className="cut-timeline-viewport"
        style={
          {
            '--cut-track-h': `${Math.max(36, Math.min(82, trackHeight))}px`,
          } as React.CSSProperties
        }
      >
        <div className="cut-track-headers">
          <div className="cut-ruler-corner">
            <span>Tracks</span>
            {onSetTrackHeight ? (
              <input
                id="cut-track-height-slider"
                type="range"
                min={38}
                max={74}
                step={2}
                value={trackHeight}
                onChange={(e) => onSetTrackHeight(Number(e.target.value))}
                title={`Track Height (${trackHeight}px)`}
                aria-label="Track height"
                className="cut-track-height-range"
              />
            ) : (
              <span className="mono">{safeMarkers.length}M</span>
            )}
          </div>

          <div
            className={`cut-track-header t1 ${lockedTracks?.T1 ? 'locked' : ''}`}
            style={{ borderLeftColor: trackColors?.T1 ?? '#f59e0b' }}
          >
            <div className="cut-track-name">
              <span className="cut-track-code">T1 · Titles</span>
              <span className="cut-track-sub">{safeT1.length}</span>
            </div>
            <div className="vn-track-btns">
              <button
                id="cut-add-text-btn"
                type="button"
                className="cut-track-action"
                onClick={onAddQuickText}
                title="Add Title to T1"
              >
                <Plus size={11} />
              </button>
              <button
                id="cut-toggle-t1-btn"
                type="button"
                className={`cut-track-action ${!t1Visible ? 'muted' : ''}`}
                onClick={onToggleT1Visible}
                title="Toggle T1 visibility"
              >
                {t1Visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              {onToggleLockTrack && (
                <button
                  id="cut-lock-t1-btn"
                  type="button"
                  className={`cut-track-action ${lockedTracks?.T1 ? 'locked-btn' : ''}`}
                  onClick={() => onToggleLockTrack('T1')}
                  title={lockedTracks?.T1 ? 'Unlock T1' : 'Lock T1'}
                >
                  {lockedTracks?.T1 ? <Lock size={11} /> : <Unlock size={11} />}
                </button>
              )}
            </div>
          </div>

          <div
            className={`cut-track-header o1 ${lockedTracks?.O1 ? 'locked' : ''}`}
            style={{ borderLeftColor: trackColors?.O1 ?? '#ec4899' }}
          >
            <div className="cut-track-name">
              <span className="cut-track-code">O1 · Overlay</span>
              <span className="cut-track-sub">{safeO1.length}</span>
            </div>
            <div className="vn-track-btns">
              <button
                id="cut-add-overlay-btn"
                type="button"
                className="cut-track-action"
                onClick={onAddQuickOverlay}
                title="Add Overlay Element to O1"
              >
                <Plus size={11} />
              </button>
              <button
                id="cut-toggle-o1-btn"
                type="button"
                className={`cut-track-action ${!o1Visible ? 'muted' : ''}`}
                onClick={onToggleO1Visible}
                title="Toggle O1 visibility"
              >
                {o1Visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              {onToggleLockTrack && (
                <button
                  id="cut-lock-o1-btn"
                  type="button"
                  className={`cut-track-action ${lockedTracks?.O1 ? 'locked-btn' : ''}`}
                  onClick={() => onToggleLockTrack('O1')}
                  title={lockedTracks?.O1 ? 'Unlock O1' : 'Lock O1'}
                >
                  {lockedTracks?.O1 ? <Lock size={11} /> : <Unlock size={11} />}
                </button>
              )}
            </div>
          </div>

          <div
            className={`cut-track-header v2 ${lockedTracks?.V2 ? 'locked' : ''}`}
            style={{ borderLeftColor: trackColors?.V2 ?? '#8b5cf6' }}
          >
            <div className="cut-track-name">
              <span className="cut-track-code">V2 · PIP/B-Roll</span>
              <span className="cut-track-sub">{safeV2.length}</span>
            </div>
            <div className="vn-track-btns">
              {onToggleV2Visible && (
                <button
                  id="cut-toggle-v2-btn"
                  type="button"
                  className={`cut-track-action ${!v2Visible ? 'muted' : ''}`}
                  onClick={onToggleV2Visible}
                  title="Toggle V2 visibility"
                >
                  {v2Visible ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
              )}
              {onToggleLockTrack && (
                <button
                  id="cut-lock-v2-btn"
                  type="button"
                  className={`cut-track-action ${lockedTracks?.V2 ? 'locked-btn' : ''}`}
                  onClick={() => onToggleLockTrack('V2')}
                  title={lockedTracks?.V2 ? 'Unlock V2' : 'Lock V2'}
                >
                  {lockedTracks?.V2 ? <Lock size={11} /> : <Unlock size={11} />}
                </button>
              )}
            </div>
          </div>

          <div
            className={`cut-track-header v1 ${lockedTracks?.V1 ? 'locked' : ''}`}
            style={{ borderLeftColor: trackColors?.V1 ?? '#3b82f6' }}
          >
            <div className="cut-track-name">
              <span className="cut-track-code">V1 · Video</span>
              <span className="cut-track-sub">{safeV1.length} clips</span>
            </div>
            <div className="vn-track-btns">
              <button
                type="button"
                className="cut-track-action"
                onClick={onQuickAddVideo}
                title="Import or add video to V1"
              >
                <Plus size={11} />
              </button>
              <button
                id="cut-mute-v1-btn"
                type="button"
                className={`cut-track-action ${v1Muted ? 'muted' : ''}`}
                onClick={() => onToggleMuteTrack('V1')}
                title="Mute/Unmute V1"
              >
                {v1Muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
              </button>
              {onToggleLockTrack && (
                <button
                  id="cut-lock-v1-btn"
                  type="button"
                  className={`cut-track-action ${lockedTracks?.V1 ? 'locked-btn' : ''}`}
                  onClick={() => onToggleLockTrack('V1')}
                  title={lockedTracks?.V1 ? 'Unlock V1' : 'Lock V1'}
                >
                  {lockedTracks?.V1 ? <Lock size={11} /> : <Unlock size={11} />}
                </button>
              )}
            </div>
          </div>

          <div
            className={`cut-track-header a1 ${lockedTracks?.A1 ? 'locked' : ''}`}
            style={{ borderLeftColor: trackColors?.A1 ?? '#10b981' }}
          >
            <div className="cut-track-name">
              <span className="cut-track-code">A1 · Audio</span>
              <span className="cut-track-sub">{safeA1.length} clips</span>
            </div>
            <div className="vn-track-btns">
              <button
                type="button"
                className="cut-track-action"
                onClick={onQuickAddAudio}
                title="Browse Music / Audio for A1"
              >
                <Plus size={11} />
              </button>
              <button
                id="cut-mute-a1-btn"
                type="button"
                className={`cut-track-action ${a1Muted ? 'muted' : ''}`}
                onClick={() => onToggleMuteTrack('A1')}
                title="Mute/Unmute A1"
              >
                {a1Muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
              </button>
              {onToggleLockTrack && (
                <button
                  id="cut-lock-a1-btn"
                  type="button"
                  className={`cut-track-action ${lockedTracks?.A1 ? 'locked-btn' : ''}`}
                  onClick={() => onToggleLockTrack('A1')}
                  title={lockedTracks?.A1 ? 'Unlock A1' : 'Lock A1'}
                >
                  {lockedTracks?.A1 ? <Lock size={11} /> : <Unlock size={11} />}
                </button>
              )}
            </div>
          </div>

          <div
            className={`cut-track-header a1 ${lockedTracks?.A2 ? 'locked' : ''}`}
            style={{ borderLeftColor: trackColors?.A2 ?? '#06b6d4' }}
          >
            <div className="cut-track-name">
              <span className="cut-track-code">A2 · SFX/VO</span>
              <span className="cut-track-sub">{safeA2.length} clips</span>
            </div>
            <div className="vn-track-btns">
              <button
                type="button"
                className="cut-track-action"
                onClick={onToggleVoiceover}
                title="Record Voiceover onto A2"
              >
                <Plus size={11} />
              </button>
              <button
                id="cut-mute-a2-btn"
                type="button"
                className={`cut-track-action ${a2Muted ? 'muted' : ''}`}
                onClick={() => onToggleMuteTrack('A2')}
                title="Mute/Unmute A2"
              >
                {a2Muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
              </button>
              {onToggleLockTrack && (
                <button
                  id="cut-lock-a2-btn"
                  type="button"
                  className={`cut-track-action ${lockedTracks?.A2 ? 'locked-btn' : ''}`}
                  onClick={() => onToggleLockTrack('A2')}
                  title={lockedTracks?.A2 ? 'Unlock A2' : 'Lock A2'}
                >
                  {lockedTracks?.A2 ? <Lock size={11} /> : <Unlock size={11} />}
                </button>
              )}
            </div>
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
            {/* Graduated Time Ruler + In/Out Range + Color Markers */}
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
              {/* In / Out Range Bar */}
              {(inPoint !== null || outPoint !== null) && (
                <div
                  id="cut-inout-range-bar"
                  className="cut-inout-range-bar"
                  style={{
                    left: `${(inPoint ?? 0) * zoom}px`,
                    width: `${Math.max(4, ((outPoint ?? Math.max(totalDuration, (inPoint ?? 0) + 1)) - (inPoint ?? 0)) * zoom)}px`,
                  }}
                  title={`In/Out Range: ${fmtShortTime(inPoint ?? 0)} → ${fmtShortTime(outPoint ?? totalDuration)}`}
                />
              )}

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
                  style={{
                    left: `${marker.time * zoom}px`,
                    background: marker.color || '#f59e0b',
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSetPlayhead(marker.time);
                  }}
                />
              ))}
            </div>

            {/* T1 Titles Track */}
            <div
              className={`cut-lane t1 ${!t1Visible ? 'muted-lane' : ''} ${lockedTracks?.T1 ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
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

            {/* O1 Overlay / Elements Track */}
            <div
              className={`cut-lane o1 ${!o1Visible ? 'muted-lane' : ''} ${lockedTracks?.O1 ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectKeys([]);
                  onSetPlayhead(clientXToTime(e.clientX));
                }
              }}
            >
              {safeO1.map((oClip) => {
                const key = clipKey('O1', oClip.id);
                const isSel = safeSelected.includes(key);
                return (
                  <div
                    key={oClip.id}
                    data-clip-track="O1"
                    data-clip-id={oClip.id}
                    className={`cut-clip cut-clip-overlay ${isSel ? 'selected' : ''}`}
                    style={{
                      left: `${oClip.start * zoom}px`,
                      width: `${Math.max(44, oClip.duration * zoom - 2)}px`,
                    }}
                    onPointerDown={(e) => handleClipPointerDown(e, 'O1', oClip.id, 'move')}
                  >
                    <div className="cut-clip-badge-bar">
                      <span className="cut-clip-label">{oClip.label}</span>
                      <span className="cut-clip-dur">{oClip.duration.toFixed(1)}s</span>
                    </div>
                    <span
                      className="cut-trim-handle left"
                      onPointerDown={(e) => handleClipPointerDown(e, 'O1', oClip.id, 'trim-left')}
                    />
                    <span
                      className="cut-trim-handle right"
                      onPointerDown={(e) => handleClipPointerDown(e, 'O1', oClip.id, 'trim-right')}
                    />
                  </div>
                );
              })}
            </div>

            {/* V2 Secondary Video / B-Roll / PIP Lane */}
            <div
              id="cut-lane-v2"
              className={`cut-lane v2 ${!v2Visible ? 'muted-lane' : ''} ${lockedTracks?.V2 ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleLaneDrop(e, 'V2')}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectKeys([]);
                  onSetPlayhead(clientXToTime(e.clientX));
                }
              }}
            >
              {sortedV2.map((clip) => {
                const key = clipKey('V2', clip.id);
                const isSel = safeSelected.includes(key);
                const asset = mediaBinById.get(clip.mediaId);
                const thumbs = asset?.thumbnails ?? [];
                const clipW = Math.max(40, clip.duration * zoom - 2);
                const tileCount = Math.max(1, Math.min(8, Math.ceil(clipW / 64)));
                return (
                  <div
                    key={clip.id}
                    data-clip-track="V2"
                    data-clip-id={clip.id}
                    className={`cut-clip cut-clip-video v2-clip ${isSel ? 'selected' : ''}`}
                    style={{ left: `${clip.start * zoom}px`, width: `${clipW}px` }}
                    onPointerDown={(e) => handleClipPointerDown(e, 'V2', clip.id, 'move')}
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
                    <div className="cut-clip-badge-bar">
                      <span className="cut-clip-label">{clip.name}</span>
                      <span className="cut-clip-dur">{clip.duration.toFixed(1)}s</span>
                    </div>
                    <span
                      className="cut-trim-handle left"
                      onPointerDown={(e) => handleClipPointerDown(e, 'V2', clip.id, 'trim-left')}
                    />
                    <span
                      className="cut-trim-handle right"
                      onPointerDown={(e) => handleClipPointerDown(e, 'V2', clip.id, 'trim-right')}
                    />
                  </div>
                );
              })}
            </div>

            {/* V1 Primary Video Lane (Filmstrips + Clickable '+' Transition Squares Between Clips) */}
            <div
              className={`cut-lane v1 ${v1Muted ? 'muted-lane' : ''} ${lockedTracks?.V1 ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleLaneDrop(e, 'V1')}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectKeys([]);
                  onSetPlayhead(clientXToTime(e.clientX));
                }
              }}
            >
              {sortedV1.map((clip, index) => {
                const key = clipKey('V1', clip.id);
                const isSel = safeSelected.includes(key);
                const asset = mediaBinById.get(clip.mediaId);
                const thumbs = asset?.thumbnails ?? [];
                const clipW = Math.max(40, clip.duration * zoom - 2);
                const tileCount = Math.max(1, Math.min(12, Math.ceil(clipW / 64)));
                const prevClip = index > 0 ? sortedV1[index - 1] : null;
                const isAdjacentToPrev =
                  prevClip !== null &&
                  Math.abs(clip.start - (prevClip.start + prevClip.duration)) <= 0.15;
                const kfCount = Object.values(clip.keyframes ?? {}).reduce(
                  (acc, list) => acc + (list?.length ?? 0),
                  0,
                );

                return (
                  <div key={clip.id}>
                    <div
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
                              ? 'Dip Black'
                              : clip.transitionIn === 'dip-to-white'
                                ? 'Dip White'
                                : clip.transitionIn === 'whip-pan'
                                  ? 'Whip Pan'
                                  : clip.transitionIn === 'zoom-blur'
                                    ? 'Zoom Blur'
                                    : clip.transitionIn === 'glitch'
                                      ? 'Glitch'
                                      : clip.transitionIn === 'spin'
                                        ? 'Spin'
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
                          {kfCount > 0 && (
                            <span className="cut-kf-pill" title={`${kfCount} keyframes`}>
                              ◆{kfCount}
                            </span>
                          )}
                          {clip.speedRampPreset && clip.speedRampPreset !== 'constant' && (
                            <span className="cut-ramp-pill" title={`Speed Ramp: ${clip.speedRampPreset}`}>
                              RAMP
                            </span>
                          )}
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

                    {/* VN-Style '+' Transition Square Button Between Adjacent V1 Clips */}
                    {isAdjacentToPrev && (
                      <button
                        type="button"
                        className={`vn-cut-trans-btn ${clip.transitionIn !== 'none' ? 'active' : ''}`}
                        style={{ left: `${clip.start * zoom}px` }}
                        title={
                          clip.transitionIn === 'none'
                            ? 'Add Transition (click to cycle transitions)'
                            : `Transition: ${clip.transitionIn} (click to cycle)`
                        }
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCycleCutTransition(clip.id);
                        }}
                      >
                        <Plus size={10} />
                      </button>
                    )}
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

            {/* Crisp Golden Magnetic Snap Guide */}
            {snapGuide !== null && (
              <div
                className="cut-snap-guide"
                style={{ left: `${snapGuide.time * zoom}px` }}
              >
                <span className="cut-snap-guide-badge mono">{snapGuide.label}</span>
              </div>
            )}

            {/* Playhead Needle + Live SMPTE Tooltip */}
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
