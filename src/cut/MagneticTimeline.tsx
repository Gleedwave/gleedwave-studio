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
  Scissors,
  Trash2,
  Sparkles,
  Volume2,
  VolumeX,
  Mic,
  Plus,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Eye,
  EyeOff,
  Link2,
  Unlink2,
  Lock,
  Unlock,
  GripVertical,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Film,
  Layers,
  Type,
  Music,
  MousePointer2,
  ArrowLeftRight,
  MoveHorizontal,
  Repeat2,
  SlidersHorizontal,
  Magnet,
  Bookmark,
  FolderOpen,
  Copy,
  ArrowLeft,
  X,
  Activity,
  ListX,
} from 'lucide-react';
import {
  DEFAULT_TRACK_ORDER,
  TRACK_HEIGHT_PRESETS,
  EXTRA_TRACK_PREFIX,
  type ExtraTrack,
  type ExtraTrackKind,
  type LaneId,
  type AudioChannelState,
  type AudioClip,
  type InspectorTabId,
  type MediaAsset,
  type OverlayClip,
  type TextClip,
  type TimelineMarker,
  type TimelineTool,
  type TrackHeightPreset,
  type TrackId,
  type VideoClip,
  clipKey,
  fmtShortTime,
  fmtTimecode,
} from './types';

export type ClipDragMode =
  | 'move'
  | 'trim-left'
  | 'trim-right'
  | 'fade-in'
  | 'fade-out'
  | 'slip'
  | 'slide'
  | 'ripple-left'
  | 'ripple-right'
  | 'roll-left'
  | 'roll-right';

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
  trackOrder?: LaneId[];
  trackHeights?: Partial<Record<LaneId, number>>;
  lockedTracks?: Partial<Record<LaneId, boolean>>;
  extraTracks?: ExtraTrack[];
  hiddenTracks?: Partial<Record<LaneId, boolean>>;
  onAddTrack?: (kind: ExtraTrackKind) => void;
  onRemoveTrack?: (id: LaneId) => void;
  onToggleExtraTrackHidden?: (id: LaneId) => void;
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
  onReorderTracks?: (nextOrder: LaneId[]) => void;
  onSetTrackRowHeight?: (track: LaneId, px: number) => void;
  onApplyTrackHeightPreset?: (preset: TrackHeightPreset) => void;
  onOpenTransitions?: () => void;
  onToggleLockTrack?: (track: LaneId) => void;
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
  onQuickRotateV1?: () => void;
  onFreezeFrame?: () => void;
  onToggleReverseV1?: () => void;
  onToggleVoiceover: () => void;
  onSrtCaptions: () => void;
  onCycleCutTransition: (v1ClipId: string) => void;
  onDropAssetOnLane: (
    assetId: string,
    track: 'V1' | 'V2' | 'A1' | 'A2',
    time: number,
    laneId?: LaneId,
  ) => void;
  /** Drop a stock 4K library clip onto a specific video lane. */
  onDropStockOnLane?: (stockId: string, laneId: LaneId, time: number) => void;
  /** Move a clip (by key) to another lane of the same kind. */
  onMoveClipToLane?: (clipKeyStr: string, laneId: LaneId) => void;
  /** Lane that receives newly added clips (text/overlay/media). */
  activeLane?: LaneId | null;
  onSelectLane?: (laneId: LaneId) => void;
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
  /** Compound / nested clip support */
  activeCompoundName?: string | null;
  onExitCompound?: () => void;
  onCreateCompoundClip?: () => void;
  onOpenCompoundClip?: (clipId: string) => void;
  onUnpackCompoundClip?: (clipId: string) => void;
  /** Marker editing support */
  onUpdateMarker?: (id: string, patch: Partial<TimelineMarker>) => void;
  onDeleteMarker?: (id: string) => void;
  /** Pro trim modes: ripple, roll, slide */
  onRippleTrim?: (track: TrackId, clipId: string, edge: 'left' | 'right', deltaSec: number) => void;
  onRollTrim?: (track: TrackId, clipId: string, edge: 'left' | 'right', deltaSec: number) => void;
  onSlideClip?: (track: TrackId, clipId: string, deltaSec: number) => void;
  onToggleMagneticRipple?: () => void;
  onDetectBeats?: (track?: 'A1' | 'A2') => void;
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
  trackHeight = 56,
  trackOrder,
  trackHeights,
  lockedTracks = {},
  extraTracks,
  hiddenTracks = {},
  onAddTrack,
  onRemoveTrack,
  onToggleExtraTrackHidden,
  trackColors = {},
  inPoint = null,
  outPoint = null,
  tool,
  snapEnabled,
  v2Visible = true,
  t1Visible,
  o1Visible,
  channels,
  canUndo,
  canRedo,
  linkToggleState = 'disabled',
  onUndo,
  onRedo,
  onToggleLinkSelected,
  onSelectTool,
  onSetPlayhead,
  onSetZoom,
  onSetTrackHeight,
  onReorderTracks,
  onSetTrackRowHeight,
  onApplyTrackHeightPreset,
  onToggleLockTrack,
  magneticRipple,
  onRippleDelete,
  onToggleMagneticRipple,
  onDetectBeats,
  onFitZoom,
  onToggleSnap,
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
  onToggleVoiceover,
  onCycleCutTransition,
  onDropAssetOnLane,
  onDropStockOnLane,
  onMoveClipToLane,
  activeLane,
  onSelectLane,
  onStartClipEditHistory,
  onUpdateClipTiming,
  onFinishClipDrag,
  activeCompoundName = null,
  onExitCompound,
  onCreateCompoundClip,
  onOpenCompoundClip,
  onUnpackCompoundClip,
  onUpdateMarker,
  onDeleteMarker,
  onRippleTrim,
  onRollTrim,
  onSlideClip,
}: MagneticTimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const dragRef = useRef<ClipDragSession | null>(null);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [snapGuide, setSnapGuide] = useState<SnapPoint | null>(null);
  const [clipContextMenu, setClipContextMenu] = useState<{
    x: number;
    y: number;
    track: TrackId;
    clipId: string;
    isCompound: boolean;
  } | null>(null);
  const [editingMarkerId, setEditingMarkerId] = useState<string | null>(null);
  const [trimTooltip, setTrimTooltip] = useState<{
    x: number;
    label: string;
  } | null>(null);
  const [draggingTrackId, setDraggingTrackId] = useState<LaneId | null>(null);
  const [addMenu, setAddMenu] = useState<{ x: number; y: number } | null>(null);
  const [trackDropIndicator, setTrackDropIndicator] = useState<{
    trackId: LaneId;
    position: 'before' | 'after';
  } | null>(null);

  const extraById = useMemo(() => {
    const m = new Map<LaneId, ExtraTrack>();
    for (const x of extraTracks ?? []) m.set(x.id, x);
    return m;
  }, [extraTracks]);

  const orderedTracks: LaneId[] = useMemo(() => {
    const base: LaneId[] = trackOrder && trackOrder.length > 0 ? trackOrder : DEFAULT_TRACK_ORDER;
    const unique: LaneId[] = [];
    const known = (id: LaneId) =>
      (DEFAULT_TRACK_ORDER as string[]).includes(id) || extraById.has(id);
    for (const id of base) {
      if (known(id) && !unique.includes(id)) unique.push(id);
    }
    for (const id of DEFAULT_TRACK_ORDER) {
      if (!unique.includes(id)) unique.push(id);
    }
    for (const id of extraById.keys()) {
      if (!unique.includes(id)) unique.unshift(id);
    }
    return unique;
  }, [trackOrder, extraById]);

  const getTrackRowHeight = useCallback(
    (trackId: LaneId): number => {
      const explicit = trackHeights?.[trackId];
      if (typeof explicit === 'number' && Number.isFinite(explicit)) {
        return Math.max(24, Math.min(128, Math.round(explicit)));
      }
      return (TRACK_HEIGHT_PRESETS.M as Record<string, number>)[trackId] ?? 36;
    },
    [trackHeights],
  );

  const activeHeightPreset: TrackHeightPreset | null = useMemo(() => {
    for (const preset of ['S', 'M', 'L'] as const) {
      const map = TRACK_HEIGHT_PRESETS[preset];
      if (DEFAULT_TRACK_ORDER.every((t) => Math.abs(getTrackRowHeight(t) - map[t]) <= 2)) {
        return preset;
      }
    }
    return null;
  }, [getTrackRowHeight]);

  const handleMoveTrack = useCallback(
    (trackId: LaneId, direction: -1 | 1) => {
      if (!onReorderTracks) return;
      const idx = orderedTracks.indexOf(trackId);
      if (idx === -1) return;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= orderedTracks.length) return;
      const next = [...orderedTracks];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      onReorderTracks(next);
    },
    [orderedTracks, onReorderTracks],
  );

  const handleTrackDropOnHeader = useCallback(
    (sourceId: LaneId, targetId: LaneId, position: 'before' | 'after') => {
      if (!onReorderTracks || sourceId === targetId) return;
      const next = orderedTracks.filter((id) => id !== sourceId);
      const targetIdx = next.indexOf(targetId);
      if (targetIdx === -1) return;
      const insertAt = position === 'before' ? targetIdx : targetIdx + 1;
      next.splice(insertAt, 0, sourceId);
      onReorderTracks(next);
    },
    [orderedTracks, onReorderTracks],
  );

  const startTrackHeightResize = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, trackId: LaneId) => {
      e.preventDefault();
      e.stopPropagation();
      const startY = e.clientY;
      const startH = getTrackRowHeight(trackId);

      const onMove = (mv: PointerEvent) => {
        const nextH = Math.max(24, Math.min(128, Math.round(startH + (mv.clientY - startY))));
        if (onSetTrackRowHeight) {
          onSetTrackRowHeight(trackId, nextH);
        } else if (trackId === 'V1' && onSetTrackHeight) {
          onSetTrackHeight(nextH);
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [getTrackRowHeight, onSetTrackRowHeight, onSetTrackHeight],
  );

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

  const openClipContextMenu = (
    e: React.MouseEvent,
    track: TrackId,
    clipId: string,
    isCompound = false,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const key = clipKey(track, clipId);
    if (!safeSelected.includes(key)) {
      onSelectKeys([key]);
    }
    setClipContextMenu({
      x: Math.min(window.innerWidth - 220, e.clientX),
      y: Math.min(window.innerHeight - 280, e.clientY),
      track,
      clipId,
      isCompound,
    });
  };

  const handleClipPointerDown = (
    e: ReactPointerEvent<HTMLElement>,
    track: TrackId,
    clipId: string,
    mode: ClipDragMode,
  ) => {
    if (e.button === 2) return; // handled by onContextMenu
    e.stopPropagation();
    setClipContextMenu(null);

    if (lockedTracks?.[track]) {
      return;
    }

    if (tool === 'blade' && mode === 'move') {
      const clickTime = clientXToTime(e.clientX);
      onSetPlayhead(clickTime);
      onSplitAtTime(clickTime, { track, id: clipId });
      return;
    }

    let effectiveMode: ClipDragMode = mode;
    if (tool === 'slip' && mode === 'move') {
      effectiveMode = 'slip';
    } else if (tool === 'slide' && mode === 'move') {
      effectiveMode = 'slide';
    } else if (tool === 'ripple' && (mode === 'trim-left' || mode === 'trim-right')) {
      effectiveMode = mode === 'trim-left' ? 'ripple-left' : 'ripple-right';
    } else if (tool === 'roll' && (mode === 'trim-left' || mode === 'trim-right')) {
      effectiveMode = mode === 'trim-left' ? 'roll-left' : 'roll-right';
    }

    const key = clipKey(track, clipId);
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      const next = safeSelected.includes(key)
        ? safeSelected.filter((k) => k !== key)
        : [...safeSelected, key];
      onSelectKeys(next);
      if (effectiveMode === 'move') return;
    } else if (!safeSelected.includes(key) || safeSelected.length === 1) {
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

    if (drag.mode === 'slide') {
      const snappedStart = applySnap(drag.origStart + deltaSec, drag.clipId);
      const appliedDelta = Number((snappedStart - drag.origStart).toFixed(2));
      if (onSlideClip) {
        onSlideClip(drag.track, drag.clipId, appliedDelta);
      } else {
        onUpdateClipTiming(drag.track, drag.clipId, { start: snappedStart }, 'slide');
      }
      setTrimTooltip({
        x: snappedStart * zoom,
        label: `Slide ${appliedDelta >= 0 ? '+' : ''}${appliedDelta.toFixed(2)}s`,
      });
      return;
    }

    if (drag.mode === 'ripple-left' || drag.mode === 'ripple-right') {
      const edge = drag.mode === 'ripple-left' ? 'left' : 'right';
      const rawEdgeTime =
        edge === 'left' ? drag.origStart + deltaSec : drag.origStart + drag.origDuration + deltaSec;
      const snappedEdge = applySnap(rawEdgeTime, drag.clipId);
      const appliedDelta = Number(
        (snappedEdge - (edge === 'left' ? drag.origStart : drag.origStart + drag.origDuration)).toFixed(2),
      );
      if (onRippleTrim) {
        onRippleTrim(drag.track, drag.clipId, edge, appliedDelta);
      }
      setTrimTooltip({
        x: snappedEdge * zoom,
        label: `Ripple ${edge === 'left' ? 'In' : 'Out'} ${appliedDelta >= 0 ? '+' : ''}${appliedDelta.toFixed(2)}s`,
      });
      return;
    }

    if (drag.mode === 'roll-left' || drag.mode === 'roll-right') {
      const edge = drag.mode === 'roll-left' ? 'left' : 'right';
      const rawEdgeTime =
        edge === 'left' ? drag.origStart + deltaSec : drag.origStart + drag.origDuration + deltaSec;
      const snappedEdge = applySnap(rawEdgeTime, drag.clipId);
      const appliedDelta = Number(
        (snappedEdge - (edge === 'left' ? drag.origStart : drag.origStart + drag.origDuration)).toFixed(2),
      );
      if (onRollTrim) {
        onRollTrim(drag.track, drag.clipId, edge, appliedDelta);
      }
      setTrimTooltip({
        x: snappedEdge * zoom,
        label: `Roll Cut ${appliedDelta >= 0 ? '+' : ''}${appliedDelta.toFixed(2)}s`,
      });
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

  const handleCanvasPointerUp = (e?: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (drag) {
      onFinishClipDrag(drag.track, drag.moved, drag.mode);
      // Vertical drag: drop the clip on another lane of the same kind.
      if (drag.mode === 'move' && e && onMoveClipToLane) {
        const laneEl = document
          .elementsFromPoint(e.clientX, e.clientY)
          .find((el) => (el as HTMLElement).dataset?.trackLane) as HTMLElement | undefined;
        const targetLane = laneEl?.dataset.trackLane;
        if (targetLane) onMoveClipToLane(clipKey(drag.track, drag.clipId), targetLane);
      }
    }
    dragRef.current = null;
    setSnapGuide(null);
    setTrimTooltip(null);
  };

  const handleLaneDrop = (
    e: DragEvent<HTMLDivElement>,
    track: 'V1' | 'V2' | 'A1' | 'A2',
    laneId: LaneId = track,
  ) => {
    e.preventDefault();
    if (lockedTracks?.[laneId]) return;
    const dropSec = clientXToTime(e.clientX);
    const stockId = e.dataTransfer.getData('text/gleedwave-stock4k-id');
    if (stockId && onDropStockOnLane) {
      onDropStockOnLane(stockId, laneId, dropSec);
      return;
    }
    const assetId = e.dataTransfer.getData('text/gleedwave-asset-id');
    if (!assetId) return;
    onDropAssetOnLane(assetId, track, dropSec, laneId);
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
    rowHeight: number,
    laneId: LaneId = track,
  ) => (
    <div
      key={laneId}
      data-track-lane={laneId}
      className={`cut-lane a1 ${muted ? 'muted-lane' : ''} ${lockedTracks?.[laneId] ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
      style={{ height: `${rowHeight}px`, minHeight: `${rowHeight}px` }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => handleLaneDrop(e, track, laneId)}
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
            onContextMenu={(e) => openClipContextMenu(e, track, clip.id, false)}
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

  const renderTrackHeader = (trackId: LaneId, index: number) => {
    const rowH = getTrackRowHeight(trackId);
    const isLocked = Boolean(lockedTracks?.[trackId]);
    const isDragging = draggingTrackId === trackId;
    const dropPos =
      trackDropIndicator?.trackId === trackId ? trackDropIndicator.position : null;

    const meta: Record<
      TrackId,
      {
        code: string;
        short: string;
        cls: string;
        color: string;
        count: number;
        icon: React.ReactNode;
        addTitle: string;
        addId?: string;
        onAdd?: () => void;
        toggleTitle: string;
        toggleId?: string;
        isMutedOrHidden: boolean;
        isEyeToggle: boolean;
        onToggle?: () => void;
      }
    > = {
      T1: {
        code: 'T1',
        short: 'Text',
        cls: 't1',
        color: trackColors?.T1 ?? '#f59e0b',
        count: safeT1.length,
        icon: <Type size={11} />,
        addTitle: 'Add Title to T1',
        addId: 'cut-add-text-btn',
        onAdd: onAddQuickText,
        toggleTitle: 'Toggle T1 visibility',
        toggleId: 'cut-toggle-t1-btn',
        isMutedOrHidden: !t1Visible,
        isEyeToggle: true,
        onToggle: onToggleT1Visible,
      },
      O1: {
        code: 'O1',
        short: 'Elem',
        cls: 'o1',
        color: trackColors?.O1 ?? '#ec4899',
        count: safeO1.length,
        icon: <Sparkles size={11} />,
        addTitle: 'Add Overlay Element to O1',
        addId: 'cut-add-overlay-btn',
        onAdd: onAddQuickOverlay,
        toggleTitle: 'Toggle O1 visibility',
        toggleId: 'cut-toggle-o1-btn',
        isMutedOrHidden: !o1Visible,
        isEyeToggle: true,
        onToggle: onToggleO1Visible,
      },
      V2: {
        code: 'V2',
        short: 'PIP',
        cls: 'v2',
        color: trackColors?.V2 ?? '#8b5cf6',
        count: safeV2.length,
        icon: <Layers size={11} />,
        addTitle: 'Add Video to V2',
        onAdd: onQuickAddVideo,
        toggleTitle: 'Toggle V2 visibility',
        toggleId: 'cut-toggle-v2-btn',
        isMutedOrHidden: !v2Visible,
        isEyeToggle: true,
        onToggle: onToggleV2Visible,
      },
      V1: {
        code: 'V1',
        short: 'Video',
        cls: 'v1',
        color: trackColors?.V1 ?? '#3b82f6',
        count: safeV1.length,
        icon: <Film size={11} />,
        addTitle: 'Import or add video to V1',
        onAdd: onQuickAddVideo,
        toggleTitle: 'Mute/Unmute V1',
        toggleId: 'cut-mute-v1-btn',
        isMutedOrHidden: v1Muted,
        isEyeToggle: false,
        onToggle: () => onToggleMuteTrack('V1'),
      },
      A1: {
        code: 'A1',
        short: 'Audio',
        cls: 'a1',
        color: trackColors?.A1 ?? '#10b981',
        count: safeA1.length,
        icon: <Music size={11} />,
        addTitle: 'Browse Music / Audio for A1',
        onAdd: onQuickAddAudio,
        toggleTitle: 'Mute/Unmute A1',
        toggleId: 'cut-mute-a1-btn',
        isMutedOrHidden: a1Muted,
        isEyeToggle: false,
        onToggle: () => onToggleMuteTrack('A1'),
      },
      A2: {
        code: 'A2',
        short: 'SFX',
        cls: 'a1',
        color: trackColors?.A2 ?? '#06b6d4',
        count: safeA2.length,
        icon: <Mic size={11} />,
        addTitle: 'Record Voiceover onto A2',
        onAdd: onToggleVoiceover,
        toggleTitle: 'Mute/Unmute A2',
        toggleId: 'cut-mute-a2-btn',
        isMutedOrHidden: a2Muted,
        isEyeToggle: false,
        onToggle: () => onToggleMuteTrack('A2'),
      },
    };

    const extra = extraById.get(trackId);
    const extraHidden = Boolean(hiddenTracks?.[trackId]);
    const extraInfo = extra
      ? {
          code: trackId,
          short:
            extra.kind === 'video'
              ? 'Video'
              : extra.kind === 'text'
                ? 'Text'
                : extra.kind === 'overlay'
                  ? 'Elem'
                  : extra.kind === 'audio'
                    ? 'Audio'
                    : 'SFX',
          cls:
            extra.kind === 'video'
              ? 'v2'
              : extra.kind === 'text'
                ? 't1'
                : extra.kind === 'overlay'
                  ? 'o1'
                  : 'a1',
          color:
            extra.kind === 'video'
              ? '#8b5cf6'
              : extra.kind === 'text'
                ? '#f59e0b'
                : extra.kind === 'overlay'
                  ? '#ec4899'
                  : extra.kind === 'audio'
                    ? '#10b981'
                    : '#06b6d4',
          count: 0,
          icon:
            extra.kind === 'video' ? (
              <Layers size={11} />
            ) : extra.kind === 'text' ? (
              <Type size={11} />
            ) : extra.kind === 'overlay' ? (
              <Sparkles size={11} />
            ) : (
              <Music size={11} />
            ),
          addTitle: '',
          addId: undefined as string | undefined,
          onAdd: undefined as (() => void) | undefined,
          toggleTitle: `Toggle ${trackId} ${extra.kind === 'audio' || extra.kind === 'sfx' ? 'mute' : 'visibility'}`,
          toggleId: undefined as string | undefined,
          isMutedOrHidden: extraHidden,
          isEyeToggle: extra.kind !== 'audio' && extra.kind !== 'sfx',
          onToggle: () => onToggleExtraTrackHidden?.(trackId),
        }
      : null;
    const info = extraInfo ?? meta[trackId as TrackId];
    if (!info) return null;
    const collapsed = rowH <= 28;
    const toggleExpand = () => {
      const m = (TRACK_HEIGHT_PRESETS.M as Record<string, number>)[trackId] ?? 36;
      const l = (TRACK_HEIGHT_PRESETS.L as Record<string, number>)[trackId] ?? 64;
      onSetTrackRowHeight?.(trackId, rowH < l - 2 ? Math.max(l, m + 20) : 24);
    };
    return (
      <div
        key={trackId}
        id={`cut-track-header-${trackId}`}
        data-track-id={trackId}
        draggable={Boolean(onReorderTracks)}
        onDragStart={(e) => {
          setDraggingTrackId(trackId);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/gleedwave-track-reorder', trackId);
        }}
        onDragOver={(e) => {
          if (!draggingTrackId || draggingTrackId === trackId) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const pos = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
          setTrackDropIndicator({ trackId, position: pos });
        }}
        onDragLeave={() => {
          setTrackDropIndicator((prev) => (prev?.trackId === trackId ? null : prev));
        }}
        onDrop={(e) => {
          e.preventDefault();
          const src =
            (e.dataTransfer.getData('text/gleedwave-track-reorder') as LaneId) ||
            draggingTrackId;
          if (src && src !== trackId) {
            const rect = e.currentTarget.getBoundingClientRect();
            const pos = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
            handleTrackDropOnHeader(src, trackId, pos);
          }
          setDraggingTrackId(null);
          setTrackDropIndicator(null);
        }}
        onDragEnd={() => {
          setDraggingTrackId(null);
          setTrackDropIndicator(null);
        }}
        className={`cut-track-header ${info.cls} ${isLocked ? 'locked' : ''} ${isDragging ? 'dragging-track' : ''} ${dropPos ? `drop-${dropPos}` : ''} ${activeLane === trackId ? 'active-lane' : ''}`}
        onClick={() => onSelectLane?.(trackId)}
        style={{
          borderLeftColor: info.color,
          height: `${rowH}px`,
          minHeight: `${rowH}px`,
        }}
      >
        <div className="cut-track-left">
          <span
            className="cut-track-grip"
            title={`Drag ${info.code} vertically to reorder track`}
            aria-hidden="true"
          >
            <GripVertical size={10} />
          </span>
          <span className="cut-track-type-ico" style={{ color: info.color }}>
            {info.icon}
          </span>
          <div className="cut-track-name">
            <span className="cut-track-code">
              {info.code} <small className="cut-track-role">{info.short}</small>
            </span>
          </div>
        </div>

        <div className="vn-track-btns">
          {onReorderTracks && (
            <div className="cut-track-reorder-btns">
              <button
                id={`cut-track-up-${trackId}`}
                type="button"
                className="cut-track-action reorder-arrow"
                disabled={index === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  handleMoveTrack(trackId, -1);
                }}
                title={`Move ${info.code} track up`}
                aria-label={`Move ${info.code} track up`}
              >
                <ChevronUp size={10} />
              </button>
              <button
                id={`cut-track-down-${trackId}`}
                type="button"
                className="cut-track-action reorder-arrow"
                disabled={index === orderedTracks.length - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  handleMoveTrack(trackId, 1);
                }}
                title={`Move ${info.code} track down`}
                aria-label={`Move ${info.code} track down`}
              >
                <ChevronDown size={10} />
              </button>
            </div>
          )}
          <button
            id={`cut-track-expand-${trackId}`}
            type="button"
            className={`cut-track-action ${collapsed ? '' : 'expanded-btn'}`}
            aria-pressed={!collapsed}
            onClick={(e) => {
              e.stopPropagation();
              toggleExpand();
            }}
            title={`${collapsed ? 'Expand' : 'Collapse'} ${info.code} track`}
            aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${info.code} track`}
          >
            <ChevronsUpDown size={10} />
          </button>
          {info.onAdd && (
            <button
              id={info.addId}
              type="button"
              className="cut-track-action"
              onClick={info.onAdd}
              title={info.addTitle}
              aria-label={info.addTitle}
            >
              <Plus size={11} />
            </button>
          )}
          {info.onToggle && (
            <button
              id={`cut-track-vis-${trackId}`}
              data-legacy-id={info.toggleId}
              type="button"
              className={`cut-track-action ${info.isMutedOrHidden ? 'muted' : ''}`}
              aria-pressed={info.isMutedOrHidden}
              onClick={info.onToggle}
              title={info.toggleTitle}
              aria-label={info.toggleTitle}
            >
              {info.isEyeToggle ? (
                info.isMutedOrHidden ? (
                  <EyeOff size={11} />
                ) : (
                  <Eye size={11} />
                )
              ) : info.isMutedOrHidden ? (
                <VolumeX size={11} />
              ) : (
                <Volume2 size={11} />
              )}
            </button>
          )}
          {(trackId === 'A1' || trackId === 'A2') && onDetectBeats && (
            <button
              id={`cut-track-detect-beats-${trackId}`}
              type="button"
              className="cut-track-action"
              onClick={(e) => {
                e.stopPropagation();
                onDetectBeats(trackId);
              }}
              title={`Detect Beats on ${info.code} (Web Audio transient analysis)`}
              aria-label={`Detect Beats on ${info.code}`}
            >
              <Activity size={11} />
            </button>
          )}
          {onToggleLockTrack && (
            <button
              id={`cut-track-lock-${trackId}`}
              type="button"
              aria-pressed={isLocked}
              className={`cut-track-action ${isLocked ? 'locked-btn' : ''}`}
              onClick={() => onToggleLockTrack(trackId)}
              title={isLocked ? `Unlock ${info.code}` : `Lock ${info.code}`}
              aria-label={isLocked ? `Unlock ${info.code}` : `Lock ${info.code}`}
            >
              {isLocked ? <Lock size={10} /> : <Unlock size={10} />}
            </button>
          )}
          {extra && onRemoveTrack && (
            <button
              id={`cut-track-remove-${trackId}`}
              type="button"
              className="cut-track-action"
              onClick={() => onRemoveTrack(trackId)}
              title={`Remove ${info.code} track`}
              aria-label={`Remove ${info.code} track`}
            >
              <Trash2 size={10} />
            </button>
          )}
        </div>

        {/* Draggable Bottom Border to Resize Individual Track Height */}
        <div
          id={`cut-track-resize-${trackId}`}
          className="cut-track-resize-handle"
          role="separator"
          aria-orientation="horizontal"
          aria-label={`Resize ${info.code} track height`}
          title={`Drag to resize ${info.code} height (${rowH}px) · Double-click to reset`}
          draggable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => startTrackHeightResize(e, trackId)}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onSetTrackRowHeight?.(
              trackId,
              (TRACK_HEIGHT_PRESETS.M as Record<string, number>)[trackId] ?? 36,
            );
          }}
        />
      </div>
    );
  };

  const renderTextLane = (laneId: LaneId, clips: TextClip[], hidden: boolean, rowH: number) => (

        <div
          key={laneId}
          data-track-lane={laneId}
          className={`cut-lane t1 ${hidden ? 'muted-lane' : ''} ${lockedTracks?.[laneId] ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
          style={{ height: `${rowH}px`, minHeight: `${rowH}px` }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              onSelectKeys([]);
              onSetPlayhead(clientXToTime(e.clientX));
            }
          }}
        >
          {clips.map((tClip) => {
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
                onContextMenu={(e) => openClipContextMenu(e, 'T1', tClip.id, false)}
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
        );

  const renderOverlayLane = (laneId: LaneId, clips: OverlayClip[], hidden: boolean, rowH: number) => (

        <div
          key={laneId}
          data-track-lane={laneId}
          className={`cut-lane o1 ${hidden ? 'muted-lane' : ''} ${lockedTracks?.[laneId] ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
          style={{ height: `${rowH}px`, minHeight: `${rowH}px` }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              onSelectKeys([]);
              onSetPlayhead(clientXToTime(e.clientX));
            }
          }}
        >
          {clips.map((oClip) => {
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
        );

  const renderUpperVideoLane = (laneId: LaneId, clips: VideoClip[], hidden: boolean, rowH: number) => (

        <div
          key={laneId}
          id={laneId === 'V2' ? 'cut-lane-v2' : `cut-lane-${laneId}`}
          data-track-lane={laneId}
          className={`cut-lane v2 ${hidden ? 'muted-lane' : ''} ${lockedTracks?.[laneId] ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
          style={{ height: `${rowH}px`, minHeight: `${rowH}px` }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleLaneDrop(e, 'V2', laneId)}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              onSelectKeys([]);
              onSetPlayhead(clientXToTime(e.clientX));
            }
          }}
        >
          {clips.map((clip) => {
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
        );

  const renderTrackLane = (trackId: LaneId) => {
    const rowH = getTrackRowHeight(trackId);
    const extra = extraById.get(trackId);
    const hid = Boolean(hiddenTracks?.[trackId]);
    const mine = <T extends { lane?: LaneId }>(clips: T[]): T[] =>
      clips.filter((c) => (extra ? c.lane === trackId : !c.lane || c.lane === trackId));
    if (extra) {
      if (extra.kind === 'video') return renderUpperVideoLane(trackId, mine(sortedV2), hid, rowH);
      if (extra.kind === 'text') return renderTextLane(trackId, mine(safeT1), hid, rowH);
      if (extra.kind === 'overlay') return renderOverlayLane(trackId, mine(safeO1), hid, rowH);
      return renderAudioLane(
        extra.kind === 'audio' ? 'A1' : 'A2',
        mine(extra.kind === 'audio' ? safeA1 : safeA2),
        hid,
        rowH,
        trackId,
      );
    }
    if (trackId === 'A1') return renderAudioLane('A1', mine(safeA1), a1Muted, rowH, 'A1');
    if (trackId === 'A2') return renderAudioLane('A2', mine(safeA2), a2Muted, rowH, 'A2');
    if (trackId === 'T1') return renderTextLane('T1', mine(safeT1), !t1Visible, rowH);
    if (trackId === 'O1') return renderOverlayLane('O1', mine(safeO1), !o1Visible, rowH);
    if (trackId === 'V2') return renderUpperVideoLane('V2', mine(sortedV2), !v2Visible, rowH);

    // V1 Primary Video Lane
    return (
      <div
        key="V1"
        data-track-lane="V1"
        className={`cut-lane v1 ${v1Muted ? 'muted-lane' : ''} ${lockedTracks?.V1 ? 'locked-lane' : ''} ${tool === 'blade' ? 'blade-cursor' : ''}`}
        style={{ height: `${rowH}px`, minHeight: `${rowH}px` }}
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
                data-compound={clip.compound ? 'true' : undefined}
                className={`cut-clip cut-clip-video ${clip.compound ? 'cut-clip-compound' : ''} ${isSel ? 'selected' : ''}`}
                style={{ left: `${clip.start * zoom}px`, width: `${clipW}px` }}
                onPointerDown={(e) => handleClipPointerDown(e, 'V1', clip.id, 'move')}
                onContextMenu={(e) => openClipContextMenu(e, 'V1', clip.id, Boolean(clip.compound))}
                onDoubleClick={() => {
                  if (clip.compound && onOpenCompoundClip) {
                    onOpenCompoundClip(clip.id);
                  }
                }}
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
                    {clip.compound && (
                      <span className="cut-compound-pill" title="Compound Clip (double-click to open)">
                        <Layers size={9} /> NEST
                      </span>
                    )}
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
                      <span
                        className="cut-ramp-pill"
                        title={`Speed Ramp: ${clip.speedRampPreset}`}
                      >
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
    );
  };

  const editingMarker = editingMarkerId
    ? safeMarkers.find((m) => m.id === editingMarkerId) ?? null
    : null;

  return (
    <div className="cut-timeline-dock" style={{ height }}>
      {/* Nested Compound Clip Breadcrumb Bar */}
      {activeCompoundName && onExitCompound && (
        <div id="cut-compound-breadcrumb" className="cut-compound-breadcrumb">
          <button
            id="cut-compound-back-btn"
            type="button"
            className="cut-micro-btn active"
            onClick={onExitCompound}
          >
            <ArrowLeft size={11} />
            <span>Back to Main Timeline</span>
          </button>
          <span className="cut-compound-crumb-path">
            <Layers size={11} color="#a78bfa" />
            <span>Main Timeline</span>
            <span style={{ opacity: 0.45 }}>›</span>
            <strong>{activeCompoundName}</strong>
          </span>
        </div>
      )}

      {/* Single Compact Timeline Top Row: Undo/Redo | Trim Modes (V/B/R/T/Y/U) | Snap/Marker/Delete/+Add Track | Timecode | Zoom + S|M|L */}
      <div
        id="vn-middle-toolbar"
        className="vn-middle-toolbar cut-v2-tl-bar"
        role="toolbar"
        aria-label="Timeline Editing Toolbar"
      >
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
            <Undo2 size={14} />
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
            <Redo2 size={14} />
          </button>

          <span className="cut-tl-sep" aria-hidden="true" />

          {/* Compact 6-Mode Trim Strip: Select (V), Blade (B), Ripple (R), Roll (T), Slip (Y), Slide (U) */}
          <div className="cut-trim-mode-strip" role="group" aria-label="Trim Modes">
            {(
              [
                ['select', 'Select (V)', MousePointer2],
                ['blade', 'Blade / Split (B)', Scissors],
                ['ripple', 'Ripple Trim (R)', ArrowLeftRight],
                ['roll', 'Roll Trim (T)', SlidersHorizontal],
                ['slip', 'Slip Clip (Y)', Repeat2],
                ['slide', 'Slide Clip (U)', MoveHorizontal],
              ] as [TimelineTool, string, typeof MousePointer2][]
            ).map(([modeId, modeTitle, Icon]) => (
              <button
                key={modeId}
                id={modeId === 'blade' ? 'cut-split-btn' : `cut-tool-${modeId}-btn`}
                type="button"
                className={`vn-tb-btn cut-trim-mode-btn ${tool === modeId ? 'active' : ''}`}
                aria-pressed={tool === modeId}
                title={modeTitle}
                aria-label={modeTitle}
                onClick={(e) => {
                  if (modeId === 'blade') {
                    handleBladeOrSplitClick(e);
                  } else {
                    onSelectTool(modeId);
                  }
                }}
              >
                <Icon size={13} />
              </button>
            ))}
          </div>

          <span className="cut-tl-sep" aria-hidden="true" />

          <button
            id="cut-snap-toggle-btn"
            type="button"
            className={`vn-tb-btn ${snapEnabled ? 'active' : ''}`}
            aria-pressed={snapEnabled}
            title={snapEnabled ? 'Magnetic Snapping ON (N)' : 'Magnetic Snapping OFF (N)'}
            aria-label="Toggle Magnetic Snapping"
            onClick={onToggleSnap}
          >
            <Magnet size={14} />
          </button>
          {onToggleMagneticRipple && (
            <button
              id="cut-ripple-mode-btn"
              type="button"
              className={`vn-tb-btn ${magneticRipple ? 'active' : ''}`}
              aria-pressed={magneticRipple}
              title={
                magneticRipple
                  ? 'Ripple Mode ON — edits & deletes close gaps across unlocked tracks'
                  : 'Ripple Mode OFF — click to enable auto-ripple gap closing'
              }
              aria-label="Toggle Ripple Mode"
              onClick={onToggleMagneticRipple}
            >
              <ArrowLeftRight size={14} />
            </button>
          )}
          <button
            id="cut-add-marker-btn"
            type="button"
            className="vn-tb-btn"
            title="Drop Marker at Playhead (M)"
            aria-label="Drop Timeline Marker"
            onClick={onAddMarker}
          >
            <Bookmark size={14} />
          </button>
          <button
            id="cut-delete-btn"
            type="button"
            className="vn-tb-btn danger"
            title="Delete selected clip(s) (Del)"
            aria-label="Delete clip"
            onClick={() => onDeleteSelected()}
            disabled={safeSelected.length === 0}
          >
            <Trash2 size={14} />
          </button>
          {onRippleDelete && (
            <button
              id="cut-toolbar-ripple-delete-btn"
              type="button"
              className="vn-tb-btn danger"
              title="Ripple Delete (Shift+Backspace) — delete and close gaps across linked unlocked tracks"
              aria-label="Ripple Delete selected clip"
              onClick={onRippleDelete}
              disabled={safeSelected.length === 0}
            >
              <ListX size={14} />
            </button>
          )}
          {onAddTrack && (
            <button
              id="cut-add-track-btn"
              type="button"
              className="cut-add-track-pill"
              aria-haspopup="menu"
              aria-expanded={addMenu !== null}
              aria-label="Add Track"
              title="Add Track (Video, Text, Overlay, Audio, SFX)"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setAddMenu((prev) => (prev ? null : { x: r.left, y: r.bottom + 4 }));
              }}
            >
              <Plus size={12} />
              <span>Add Track</span>
            </button>
          )}
        </div>

        <div className="cut-v2-tl-timecode mono" aria-label="Timeline Timecode">
          <span className="cut-v2-tc-cur">{fmtTimecode(playhead)}</span>
          <span className="cut-v2-tc-sep">/</span>
          <span className="cut-v2-tc-tot">{fmtTimecode(totalDuration)}</span>
        </div>

        <div className="vn-tb-group right">
          <button
            id="cut-zoom-out-btn"
            type="button"
            className="vn-tb-btn"
            title="Zoom Out"
            aria-label="Zoom out timeline"
            onClick={() => onSetZoom(Math.max(30, zoom - 20))}
          >
            <ZoomOut size={14} />
          </button>
          <button
            id="cut-zoom-in-btn"
            type="button"
            className="vn-tb-btn"
            title="Zoom In"
            aria-label="Zoom in timeline"
            onClick={() => onSetZoom(Math.min(220, zoom + 20))}
          >
            <ZoomIn size={14} />
          </button>
          <button
            id="cut-fit-zoom-btn"
            type="button"
            className="vn-tb-btn"
            title="Fit Timeline to Window (Shift+Z)"
            aria-label="Fit timeline"
            onClick={() => onFitZoom(scrollRef.current?.clientWidth ?? 760)}
          >
            <Maximize2 size={13} />
          </button>
          <div
            className="cut-track-size-presets"
            role="group"
            aria-label="Track height density"
          >
            {(['S', 'M', 'L'] as const).map((preset) => (
              <button
                key={preset}
                id={`cut-track-size-${preset}`}
                type="button"
                className={`cut-track-preset-btn ${activeHeightPreset === preset ? 'active' : ''}`}
                title={
                  preset === 'S'
                    ? 'Compact track heights'
                    : preset === 'M'
                      ? 'Default medium track heights'
                      : 'Expanded tall track heights'
                }
                onClick={() => {
                  if (onApplyTrackHeightPreset) {
                    onApplyTrackHeightPreset(preset);
                  } else if (onSetTrackHeight) {
                    onSetTrackHeight(TRACK_HEIGHT_PRESETS[preset].V1);
                  }
                }}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </div>

      {addMenu && onAddTrack && (
        <>
          <div className="cut-add-track-scrim" onPointerDown={() => setAddMenu(null)} />
          <div
            id="cut-add-track-menu"
            className="cut-add-track-menu"
            role="menu"
            style={{ left: addMenu.x, top: addMenu.y }}
          >
            {(
              [
                ['video', 'Video / PIP'],
                ['text', 'Text'],
                ['overlay', 'Overlay / Elem'],
                ['audio', 'Audio'],
                ['sfx', 'SFX'],
              ] as [ExtraTrackKind, string][]
            ).map(([kind, label]) => (
              <button
                key={kind}
                id={`cut-add-track-${kind}`}
                type="button"
                role="menuitem"
                onClick={() => {
                  onAddTrack(kind);
                  setAddMenu(null);
                }}
              >
                <span className="cut-add-track-code">{EXTRA_TRACK_PREFIX[kind]}</span>
                {label}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Right-Click Clip Context Menu (Compound Clips, J/L Detach Audio, Split, Ripple Delete) */}
      {clipContextMenu && (
        <>
          <div
            className="cut-add-track-scrim"
            onPointerDown={() => setClipContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setClipContextMenu(null);
            }}
          />
          <div
            id="cut-clip-context-menu"
            className="cut-add-track-menu cut-clip-ctx-menu"
            role="menu"
            style={{ left: clipContextMenu.x, top: clipContextMenu.y }}
          >
            <button
              id="cut-ctx-split-btn"
              type="button"
              role="menuitem"
              onClick={() => {
                onSplitAtTime(playhead, {
                  track: clipContextMenu.track,
                  id: clipContextMenu.clipId,
                });
                setClipContextMenu(null);
              }}
            >
              <Scissors size={12} /> Split at Playhead
            </button>
            {(clipContextMenu.track === 'V1' || clipContextMenu.track === 'A1') &&
              onToggleLinkSelected && (
                <button
                  id="cut-ctx-unlink-btn"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onToggleLinkSelected();
                    setClipContextMenu(null);
                  }}
                >
                  {linkToggleState === 'link' ? <Link2 size={12} /> : <Unlink2 size={12} />}
                  {linkToggleState === 'link'
                    ? 'Link Audio & Video'
                    : 'Detach / Unlink Audio (J/L Cut)'}
                </button>
              )}
            {clipContextMenu.isCompound && onOpenCompoundClip && (
              <button
                id="cut-ctx-open-compound-btn"
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenCompoundClip(clipContextMenu.clipId);
                  setClipContextMenu(null);
                }}
              >
                <FolderOpen size={12} /> Open Compound Clip
              </button>
            )}
            {clipContextMenu.isCompound && onUnpackCompoundClip && (
              <button
                id="cut-ctx-unpack-compound-btn"
                type="button"
                role="menuitem"
                onClick={() => {
                  onUnpackCompoundClip(clipContextMenu.clipId);
                  setClipContextMenu(null);
                }}
              >
                <Layers size={12} /> Unpack Compound Clip
              </button>
            )}
            {!activeCompoundName && onCreateCompoundClip && (
              <button
                id="cut-ctx-create-compound-btn"
                type="button"
                role="menuitem"
                onClick={() => {
                  onCreateCompoundClip();
                  setClipContextMenu(null);
                }}
              >
                <Layers size={12} /> Create Compound Clip
              </button>
            )}
            <button
              id="cut-ctx-duplicate-btn"
              type="button"
              role="menuitem"
              onClick={() => {
                onDuplicateSelected();
                setClipContextMenu(null);
              }}
            >
              <Copy size={12} /> Duplicate
            </button>
            {onRippleDelete && (
              <button
                id="cut-ctx-ripple-delete-btn"
                type="button"
                role="menuitem"
                onClick={() => {
                  onRippleDelete();
                  setClipContextMenu(null);
                }}
              >
                <Trash2 size={12} /> Ripple Delete
              </button>
            )}
            <button
              id="cut-ctx-delete-btn"
              type="button"
              role="menuitem"
              onClick={() => {
                onDeleteSelected();
                setClipContextMenu(null);
              }}
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>
        </>
      )}

      {/* Marker Note Editor Popover */}
      {editingMarker && (
        <div id="cut-marker-popover" className="cut-marker-popover" role="dialog" aria-label="Edit Marker Note">
          <div className="cut-marker-pop-head">
            <span className="mono" style={{ fontSize: '0.7rem', opacity: 0.75 }}>
              Marker · {fmtShortTime(editingMarker.time)}
            </span>
            <button
              type="button"
              className="cut-micro-btn"
              aria-label="Close marker editor"
              onClick={() => setEditingMarkerId(null)}
            >
              <X size={10} />
            </button>
          </div>
          <input
            id="cut-marker-label-input"
            type="text"
            className="cut-nle-input"
            value={editingMarker.label}
            placeholder="Marker label"
            onChange={(e) => onUpdateMarker?.(editingMarker.id, { label: e.target.value })}
          />
          <input
            id="cut-marker-note-input"
            type="text"
            className="cut-nle-input"
            value={editingMarker.note ?? ''}
            placeholder="Optional note..."
            onChange={(e) => onUpdateMarker?.(editingMarker.id, { note: e.target.value })}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
            <div style={{ display: 'flex', gap: 4 }}>
              {['#f59e0b', '#38bdf8', '#a855f7', '#10b981', '#ef4444'].map((col) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Set marker color ${col}`}
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 99,
                    background: col,
                    border: editingMarker.color === col ? '2px solid #fff' : '1px solid rgba(255,255,255,0.2)',
                    cursor: 'pointer',
                  }}
                  onClick={() => onUpdateMarker?.(editingMarker.id, { color: col })}
                />
              ))}
            </div>
            {onDeleteMarker && (
              <button
                id="cut-marker-delete-btn"
                type="button"
                className="cut-micro-btn danger"
                onClick={() => {
                  onDeleteMarker(editingMarker.id);
                  setEditingMarkerId(null);
                }}
              >
                <Trash2 size={10} /> Remove
              </button>
            )}
          </div>
        </div>
      )}

      {/* Multi-Track Viewport (Synchronized vertical scroll for headers & lanes) */}
      <div
        className="cut-timeline-viewport"
        style={
          {
            '--cut-track-h': `${Math.max(36, Math.min(88, trackHeight))}px`,
          } as React.CSSProperties
        }
      >
        <div className="cut-track-headers">
          <div className="cut-ruler-corner" aria-hidden="true" />

          {orderedTracks.map((trackId, index) => renderTrackHeader(trackId, index))}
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
                  title={`${marker.label}${marker.note ? ` — ${marker.note}` : ''} (${fmtShortTime(marker.time)}) · Click to edit`}
                  style={{
                    left: `${marker.time * zoom}px`,
                    background: marker.color || '#f59e0b',
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSetPlayhead(marker.time);
                    setEditingMarkerId((prev) => (prev === marker.id ? null : marker.id));
                  }}
                />
              ))}
            </div>

            {/* Dynamically Ordered & Sized Track Lanes */}
            {orderedTracks.map((trackId) => renderTrackLane(trackId))}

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
