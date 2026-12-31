import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  MousePointer2,
  Scissors,
  Trash2,
  Magnet,
  Lock,
  Plus,
  ZoomIn,
  ZoomOut,
  Sparkles,
  ChevronUp,
  ChevronDown,
  GripHorizontal,
  Move,
  MoveHorizontal,
  Copy,
  Link2,
  Unlink2,
  Bookmark,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  CheckSquare,
  X,
  ChevronsUpDown,
  Settings,
  Film,
  Music,
  Subtitles,
  VolumeX,
  Headphones,
} from 'lucide-react';
import type {
  CutDragPayload,
  Keyframe,
  TimelineClip,
  TimelineState,
  TimelineTrack,
  TrackHeightPreset,
  TrackId,
  TrackKind,
} from '../core/schema.ts';
import {
  MIN_CLIP_DURATION_MS,
  areTracksCompatible,
  snapTimeMs,
} from '../core/commands.ts';
import type { ClipSelectionRef, TrackSettingsPatch } from '../core/commands.ts';
import { WaveformCanvas } from './WaveformCanvas.tsx';
import type { WaveformPeaks } from '../audio/waveforms.ts';
import { clearActiveCutDragPayload, readCutDragPayload } from './dragDrop.ts';

export type TimelineToolMode = 'select' | 'blade' | 'trim' | 'slip';

const TRACK_COLOR_SWATCHES: readonly { label: string; color: string }[] = [
  { label: 'Blue', color: '#3b82f6' },
  { label: 'Purple', color: '#a855f7' },
  { label: 'Emerald', color: '#10b981' },
  { label: 'Amber', color: '#f59e0b' },
  { label: 'Rose', color: '#f43f5e' },
  { label: 'Cyan', color: '#06b6d4' },
];

interface TimelineDockProps {
  timelineState: TimelineState;
  durationMs: number;
  playheadMs: number;
  fps: number;
  mediaName: string;
  selectedClip: { trackId: TrackId; clipId: string } | null;
  selectedClips?: ClipSelectionRef[];
  activeTool?: TimelineToolMode;
  onChangeTool?: (tool: TimelineToolMode) => void;
  snapEnabled: boolean;
  timelineZoom: number;
  timelineHeight: number;
  waveform: WaveformPeaks;
  hasAudio?: boolean;
  markers?: number[];
  scaleKeyframes: Keyframe<number>[];
  rightSlot?: ReactNode;
  onChangeTimelineHeight: (height: number) => void;
  onToggleSnap: () => void;
  onToggleTrackLock: (trackId: TrackId) => void;
  onChangeZoom: (next: number) => void;
  onSelectClip: (selection: { trackId: TrackId; clipId: string } | null) => void;
  onSelectClips?: (selection: ClipSelectionRef[]) => void;
  onSelectAll?: () => void;
  onMoveMultipleClips?: (deltaMs: number) => void;
  onAddTrack?: (kind: TrackKind) => void;
  onRemoveTrack?: (trackId: TrackId, force?: boolean) => void;
  onUpdateTrackSettings?: (trackId: TrackId, patch: TrackSettingsPatch) => void;
  onDropItem?: (payload: CutDragPayload, targetTrackId: TrackId, dropTimeMs: number) => void;
  onDropExternalFiles?: (files: FileList, targetTrackId?: TrackId, dropTimeMs?: number) => void;
  hasCopiedAttributes?: boolean;
  onCopyClipAttributes?: (trackId: TrackId, clipId: string) => void;
  onPasteClipAttributes?: () => void;
  onNestSelectedClips?: () => void;
  onSetClipAudioFade?: (
    trackId: TrackId,
    clipId: string,
    patch: { fadeInMs?: number; fadeOutMs?: number; gainDb?: number }
  ) => void;
  onRollTrim?: (
    trackId: TrackId,
    leftClipId: string,
    rightClipId: string,
    nextCutMs: number
  ) => void;
  onScrub: (ms: number) => void;
  onSplitSelected: () => void;
  onSplitClipAt?: (trackId: TrackId, clipId: string, splitMs: number) => void;
  onSlipClip?: (trackId: TrackId, clipId: string, nextSourceOffsetMs: number) => void;
  onDuplicateSelected?: () => void;
  onToggleLinkSelected?: () => void;
  onAddMarker?: () => void;
  onDeleteSelected: () => void;
  onRippleDeleteSelected?: () => void;
  onFreezeFrameSelected?: () => void;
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
  mode: 'move' | 'trim-left' | 'trim-right' | 'slip';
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

interface MarqueeBox {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  additive: boolean;
  baseSelection: ClipSelectionRef[];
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

function presetToHeight(preset: TrackHeightPreset): number {
  if (preset === 'compact') return 34;
  if (preset === 'large') return 88;
  return 48;
}

function defaultTrackHeight(track: TimelineTrack): number {
  if (track.heightPreset) return presetToHeight(track.heightPreset);
  if (track.kind === 'subtitle') return 36;
  if (track.kind === 'fx') return 40;
  if (track.id === 'V1') return 48;
  if (track.id === 'A1') return 42;
  return 38;
}

export function TimelineDock({
  timelineState,
  durationMs,
  playheadMs,
  fps,
  mediaName,
  selectedClip,
  selectedClips = [],
  activeTool: controlledTool,
  onChangeTool,
  snapEnabled,
  timelineZoom,
  timelineHeight,
  waveform,
  hasAudio = true,
  markers = [],
  scaleKeyframes,
  rightSlot,
  onChangeTimelineHeight,
  onToggleSnap,
  onToggleTrackLock,
  onChangeZoom,
  onSelectClip,
  onSelectClips,
  onSelectAll,
  onMoveMultipleClips,
  onAddTrack,
  onRemoveTrack,
  onUpdateTrackSettings,
  onDropItem,
  onDropExternalFiles,
  hasCopiedAttributes = false,
  onCopyClipAttributes,
  onPasteClipAttributes,
  onNestSelectedClips,
  onSetClipAudioFade,
  onRollTrim,
  onScrub,
  onSplitSelected,
  onSplitClipAt,
  onSlipClip,
  onDuplicateSelected,
  onToggleLinkSelected,
  onAddMarker,
  onDeleteSelected,
  onRippleDeleteSelected,
  onFreezeFrameSelected,
  onDeleteEffectLayer,
  onMoveClip,
  onTrimClip,
  onReorderTrack,
}: TimelineDockProps) {
  const lanesContentRef = useRef<HTMLDivElement | null>(null);
  const trackRowRefs = useRef<Map<TrackId, HTMLDivElement>>(new Map());
  const clipElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [internalTool, setInternalTool] = useState<TimelineToolMode>('select');
  const activeTool = controlledTool ?? internalTool;
  const setActiveTool = useCallback(
    (next: TimelineToolMode) => {
      setInternalTool(next);
      onChangeTool?.(next);
    },
    [onChangeTool]
  );
  const [trackHeights, setTrackHeights] = useState<Record<string, number>>({});
  const [dragState, setDragState] = useState<ActiveDrag | null>(null);
  const dragSessionRef = useRef<ActiveDrag | null>(null);
  const isDragging = dragState !== null;
  const [scrubbingRuler, setScrubbingRuler] = useState(false);
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null);
  const marqueeRef = useRef<MarqueeBox | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    trackId: TrackId;
    timeMs: number;
  } | null>(null);
  const [hoveredDropClipId, setHoveredDropClipId] = useState<string | null>(null);
  const [clipContextMenu, setClipContextMenu] = useState<{
    trackId: TrackId;
    clipId: string;
    x: number;
    y: number;
  } | null>(null);
  const [addTrackMenuOpen, setAddTrackMenuOpen] = useState(false);
  const [trackSettingsId, setTrackSettingsId] = useState<TrackId | null>(null);
  const [confirmDeleteTrackId, setConfirmDeleteTrackId] = useState<TrackId | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Normalized selection set (supports single click, Shift+Click, Select All, and marquee)
  const effectiveSelectedSet = useMemo(() => {
    const s = new Set<string>();
    for (const ref of selectedClips) {
      s.add(`${ref.trackId}:${ref.clipId}`);
    }
    if (selectedClip) {
      s.add(`${selectedClip.trackId}:${selectedClip.clipId}`);
    }
    return s;
  }, [selectedClips, selectedClip]);

  const hasSelection = effectiveSelectedSet.size > 0;
  const isMultiSelect = effectiveSelectedSet.size > 1;

  // Allow timeline span to expand dynamically beyond short clips
  const timelineSpanMs = useMemo(() => {
    let maxEnd = durationMs;
    for (const t of timelineState.tracks) {
      for (const c of t.clips) {
        maxEnd = Math.max(maxEnd, c.startMs + c.durationMs);
      }
    }
    return Math.max(durationMs, maxEnd);
  }, [durationMs, timelineState.tracks]);

  const selectedClipObj = useMemo(() => {
    if (!selectedClip) return null;
    const tr = timelineState.tracks.find((t) => t.id === selectedClip.trackId);
    return tr?.clips.find((c) => c.id === selectedClip.clipId) ?? null;
  }, [selectedClip, timelineState.tracks]);

  const isSelectedLinked = Boolean(selectedClipObj?.linkedGroupId);

  const playheadFraction =
    timelineSpanMs > 0 ? Math.min(1, Math.max(0, playheadMs / timelineSpanMs)) : 0;

  const getTrackHeight = useCallback(
    (track: TimelineTrack) => trackHeights[track.id] ?? defaultTrackHeight(track),
    [trackHeights]
  );

  const toggleExpandTrack = (track: TimelineTrack) => {
    setTrackHeights((prev) => {
      const base = defaultTrackHeight(track);
      const cur = prev[track.id] ?? base;
      const expanded = cur > base + 12;
      return { ...prev, [track.id]: expanded ? base : Math.max(88, base + 40) };
    });
  };

  const expandAllTracks = () => {
    const next: Record<string, number> = {};
    for (const t of timelineState.tracks) {
      next[t.id] = 84;
    }
    setTrackHeights(next);
  };

  const collapseAllTracks = () => {
    const next: Record<string, number> = {};
    for (const t of timelineState.tracks) {
      next[t.id] = defaultTrackHeight(t);
    }
    setTrackHeights(next);
  };

  // Helper to compute clips intersecting a marquee rectangle
  const computeMarqueeHits = useCallback(
    (box: MarqueeBox): ClipSelectionRef[] => {
      const el = lanesContentRef.current;
      if (!el) return box.additive ? box.baseSelection : [];
      const left = Math.min(box.startX, box.curX);
      const right = Math.max(box.startX, box.curX);
      const top = Math.min(box.startY, box.curY);
      const bottom = Math.max(box.startY, box.curY);
      const containerRect = el.getBoundingClientRect();
      const map = new Map<string, ClipSelectionRef>();
      if (box.additive) {
        for (const b of box.baseSelection) {
          map.set(`${b.trackId}:${b.clipId}`, b);
        }
      }
      for (const [key, clipNode] of clipElRefs.current.entries()) {
        const cr = clipNode.getBoundingClientRect();
        const cLeft = cr.left - containerRect.left;
        const cRight = cr.right - containerRect.left;
        const cTop = cr.top - containerRect.top;
        const cBottom = cr.bottom - containerRect.top;
        const overlaps = cLeft <= right && cRight >= left && cTop <= bottom && cBottom >= top;
        if (overlaps) {
          const colonIdx = key.indexOf(':');
          if (colonIdx > 0) {
            map.set(key, {
              trackId: key.slice(0, colonIdx) as TrackId,
              clipId: key.slice(colonIdx + 1),
            });
          }
        }
      }
      return Array.from(map.values());
    },
    []
  );

  // Rubber-band marquee drag on empty timeline lane space (Select tool active)
  const handleLanesBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || activeTool !== 'select') return;
    const el = lanesContentRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const baseSelection: ClipSelectionRef[] = e.shiftKey
      ? Array.from(effectiveSelectedSet).map((k) => {
          const idx = k.indexOf(':');
          return { trackId: k.slice(0, idx) as TrackId, clipId: k.slice(idx + 1) };
        })
      : [];
    const box: MarqueeBox = {
      startX: x,
      startY: y,
      curX: x,
      curY: y,
      additive: e.shiftKey,
      baseSelection,
    };
    marqueeRef.current = box;
    setMarquee(box);
    if (!e.shiftKey) {
      onSelectClips?.([]);
      onSelectClip(null);
    }
  };

  const isMarqueeActive = marquee !== null;

  useEffect(() => {
    if (!isMarqueeActive) return;
    const onMove = (ev: PointerEvent) => {
      const el = lanesContentRef.current;
      const cur = marqueeRef.current;
      if (!el || !cur) return;
      const rect = el.getBoundingClientRect();
      const next: MarqueeBox = {
        ...cur,
        curX: Math.max(0, Math.min(rect.width, ev.clientX - rect.left)),
        curY: Math.max(0, Math.min(rect.height, ev.clientY - rect.top)),
      };
      marqueeRef.current = next;
      setMarquee(next);
      // Real-time live highlight of intersecting clips while dragging
      if (
        Math.abs(next.curX - next.startX) >= 4 ||
        Math.abs(next.curY - next.startY) >= 4
      ) {
        const hits = computeMarqueeHits(next);
        onSelectClips?.(hits);
        onSelectClip(hits[0] ?? null);
      }
    };
    const onUp = () => {
      const box = marqueeRef.current;
      marqueeRef.current = null;
      setMarquee(null);
      if (!box) return;
      const dx = Math.abs(box.curX - box.startX);
      const dy = Math.abs(box.curY - box.startY);
      if (dx < 4 && dy < 4) return;
      const hits = computeMarqueeHits(box);
      if (hits.length > 0) {
        onSelectClips?.(hits);
        onSelectClip(hits[0]);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isMarqueeActive, computeMarqueeHits, onSelectClips, onSelectClip]);

  const beginTrackHeightResize = (e: React.PointerEvent, track: TimelineTrack) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startH = getTrackHeight(track);
    const onMove = (ev: PointerEvent) => {
      const nextH = Math.max(34, Math.min(124, Math.round(startH + (ev.clientY - startY))));
      setTrackHeights((prev) => ({ ...prev, [track.id]: nextH }));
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

  // Collect snap target timestamps (playhead, 0, 1s grid, other clip boundaries, markers)
  const collectSnapTargets = useCallback(
    (excludeClipId: string): number[] => {
      const targets: number[] = [0, timelineSpanMs, Math.round(playheadMs), ...markers];
      const step = timelineSpanMs > 20_000 ? 2000 : 1000;
      for (let t = step; t < timelineSpanMs; t += step) {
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
    [timelineState.tracks, timelineSpanMs, playheadMs, markers]
  );

  // Compute time from clientX relative to lanesContentRef
  const clientXToMs = useCallback(
    (clientX: number): number => {
      const el = lanesContentRef.current;
      if (!el || timelineSpanMs <= 0) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return Math.round(frac * timelineSpanMs);
    },
    [timelineSpanMs]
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
      const nextH = Math.max(150, Math.min(520, Math.round(startHeight + dy)));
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

  // Start clip move, trim, slip, or blade cut
  const beginClipDrag = (
    e: React.PointerEvent,
    requestedMode: ActiveDrag['mode'],
    track: TimelineTrack,
    clip: TimelineClip
  ) => {
    if (e.button !== 0 || track.locked) return;
    e.stopPropagation();
    e.preventDefault();

    // Blade tool: click anywhere on clip to split at cursor time
    if (requestedMode === 'move' && activeTool === 'blade') {
      const clickMs = clientXToMs(e.clientX);
      onSelectClip({ trackId: track.id, clipId: clip.id });
      if (onSplitClipAt) {
        onSplitClipAt(track.id, clip.id, clickMs);
      } else {
        onSplitSelected();
      }
      return;
    }

    // Resolve effective drag mode from active toolbar tool when dragging clip body
    let mode: ActiveDrag['mode'] = requestedMode;
    if (requestedMode === 'move') {
      if (activeTool === 'slip') {
        mode = 'slip';
      } else if (activeTool === 'trim') {
        const targetRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const relX = e.clientX - targetRect.left;
        mode = relX < targetRect.width * 0.5 ? 'trim-left' : 'trim-right';
      }
    }

    // Shift+Click toggles clip in multi-selection without starting drag
    if (e.shiftKey && requestedMode === 'move' && onSelectClips) {
      const key = `${track.id}:${clip.id}`;
      const currentList: ClipSelectionRef[] = Array.from(effectiveSelectedSet).map((k) => {
        const idx = k.indexOf(':');
        return { trackId: k.slice(0, idx) as TrackId, clipId: k.slice(idx + 1) };
      });
      const exists = effectiveSelectedSet.has(key);
      const nextList = exists
        ? currentList.filter((r) => !(r.trackId === track.id && r.clipId === clip.id))
        : [...currentList, { trackId: track.id, clipId: clip.id }];
      onSelectClips(nextList);
      onSelectClip(nextList[0] ?? null);
      return;
    }

    // Preserve multi-selection when dragging a clip that is already part of it
    const isAlreadyInMulti =
      isMultiSelect && effectiveSelectedSet.has(`${track.id}:${clip.id}`);
    if (!isAlreadyInMulti) {
      onSelectClips?.([{ trackId: track.id, clipId: clip.id }]);
      onSelectClip({ trackId: track.id, clipId: clip.id });
    }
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

  // Track pointermove/pointerup during clip drag/trim/slip
  useEffect(() => {
    const initial = dragSessionRef.current;
    if (!isDragging || !initial) return;
    const snapTargets = collectSnapTargets(initial.clipId);
    const maxExtendEndMs = Math.max(timelineSpanMs + 10_000, durationMs * 2, 30_000);

    const onMove = (ev: PointerEvent) => {
      const el = lanesContentRef.current;
      if (!el || timelineSpanMs <= 0) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const msPerPx = timelineSpanMs / rect.width;
      const rawDeltaMs = Math.round((ev.clientX - initial.startClientX) * msPerPx);

      if (initial.mode === 'move') {
        let nextStart = Math.max(0, Math.min(maxExtendEndMs - MIN_CLIP_DURATION_MS, initial.origStartMs + rawDeltaMs));
        let snappedTo: number | null = null;
        if (snapEnabled) {
          const snapped = snapTimeMs(nextStart, snapTargets, 180);
          nextStart = Math.min(maxExtendEndMs - MIN_CLIP_DURATION_MS, snapped.snappedMs);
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
      } else if (initial.mode === 'slip') {
        const nextOffset = Math.max(0, initial.origSourceOffsetMs + rawDeltaMs);
        setDragState((prev) =>
          prev
            ? {
                ...prev,
                previewSourceOffsetMs: nextOffset,
                deltaMs: nextOffset - prev.origSourceOffsetMs,
                snappedTo: null,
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
        // Allow extending clips smoothly beyond original bar width (loop/hold extend)
        let nextEnd = Math.max(
          initial.origStartMs + MIN_CLIP_DURATION_MS,
          Math.min(maxExtendEndMs, origEnd + rawDeltaMs)
        );
        let snappedTo: number | null = null;
        if (snapEnabled) {
          const snapped = snapTimeMs(nextEnd, snapTargets, 160);
          if (snapped.snappedMs >= initial.origStartMs + MIN_CLIP_DURATION_MS) {
            nextEnd = Math.min(maxExtendEndMs, snapped.snappedMs);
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
            isMultiSelect &&
            onMoveMultipleClips &&
            current.targetTrackId === current.sourceTrackId &&
            current.deltaMs !== 0
          ) {
            onMoveMultipleClips(current.deltaMs);
          } else if (
            current.previewStartMs !== current.origStartMs ||
            current.targetTrackId !== current.sourceTrackId
          ) {
            onMoveClip(
              current.sourceTrackId,
              current.clipId,
              current.previewStartMs,
              current.targetTrackId
            );
            onSelectClips?.([{ trackId: current.targetTrackId, clipId: current.clipId }]);
            onSelectClip({ trackId: current.targetTrackId, clipId: current.clipId });
          }
        } else if (current.mode === 'slip') {
          if (current.previewSourceOffsetMs !== current.origSourceOffsetMs && onSlipClip) {
            onSlipClip(current.sourceTrackId, current.clipId, current.previewSourceOffsetMs);
          }
        } else {
          if (
            current.previewStartMs !== current.origStartMs ||
            current.previewDurationMs !== current.origDurationMs
          ) {
            const trackObj = timelineState.tracks.find((t) => t.id === current.sourceTrackId);
            const origEnd = current.origStartMs + current.origDurationMs;
            if (onRollTrim && trackObj && current.mode === 'trim-right') {
              const adjRight = trackObj.clips.find(
                (c) => c.id !== current.clipId && Math.abs(c.startMs - origEnd) <= 60
              );
              if (adjRight) {
                onRollTrim(
                  current.sourceTrackId,
                  current.clipId,
                  adjRight.id,
                  current.previewStartMs + current.previewDurationMs
                );
                return null;
              }
            } else if (onRollTrim && trackObj && current.mode === 'trim-left') {
              const adjLeft = trackObj.clips.find(
                (c) =>
                  c.id !== current.clipId &&
                  Math.abs(c.startMs + c.durationMs - current.origStartMs) <= 60
              );
              if (adjLeft) {
                onRollTrim(
                  current.sourceTrackId,
                  adjLeft.id,
                  current.clipId,
                  current.previewStartMs
                );
                return null;
              }
            }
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
    isMultiSelect,
    collectSnapTargets,
    timelineSpanMs,
    durationMs,
    snapEnabled,
    timelineState.tracks,
    onMoveClip,
    onMoveMultipleClips,
    onTrimClip,
    onSlipClip,
    onSelectClip,
    onSelectClips,
  ]);

  // Ruler tick marks (every 1s or 2s)
  const rulerTicks = useMemo(() => {
    const stepMs = timelineSpanMs <= 12_000 ? 1000 : timelineSpanMs <= 26_000 ? 2000 : 5000;
    const ticks: number[] = [];
    for (let t = 0; t <= timelineSpanMs; t += stepMs) {
      ticks.push(t);
    }
    return ticks;
  }, [timelineSpanMs]);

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
          {/* 3-Zone Pro NLE Timeline Toolbar: Left (Add/Settings) | Center (Icon-Only Edit Tools) | Right (Zoom) */}
          <div style={{ position: 'relative', flexShrink: 0, zIndex: 25 }}>
            <div
              data-testid="timeline-toolbar"
              style={{
                height: 40,
                padding: '0 8px',
                display: 'grid',
                gridTemplateColumns: 'auto 1fr auto',
                alignItems: 'center',
                gap: 8,
                borderTop: '1px solid #1f1f23',
                borderBottom: '1px solid #27272a',
                background: '#111113',
              }}
            >
              {/* LEFT ZONE: + Add Track/Layer Menu & Track Settings Gear */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-add-track-menu"
                  aria-expanded={addTrackMenuOpen}
                  onClick={() => {
                    setAddTrackMenuOpen((v) => !v);
                    setTrackSettingsId(null);
                    setConfirmDeleteTrackId(null);
                  }}
                  title="Add Track / Layer (+ Video, + Audio, + FX, + Subtitle)"
                  aria-label="Add Track or Layer"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: addTrackMenuOpen ? '#3b82f6' : '#3f3f46',
                    background: addTrackMenuOpen ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                    color: addTrackMenuOpen ? '#60a5fa' : '#e4e4e7',
                  }}
                >
                  <Plus size={15} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-track-settings"
                  aria-expanded={trackSettingsId !== null}
                  onClick={() => {
                    if (trackSettingsId !== null) {
                      setTrackSettingsId(null);
                      setConfirmDeleteTrackId(null);
                      return;
                    }
                    const fallbackId =
                      selectedClip?.trackId ?? timelineState.tracks[0]?.id ?? null;
                    if (fallbackId) {
                      const tr = timelineState.tracks.find((t) => t.id === fallbackId);
                      setRenameDraft(tr?.subtitle ?? '');
                      setTrackSettingsId(fallbackId);
                      setAddTrackMenuOpen(false);
                      setConfirmDeleteTrackId(null);
                    }
                  }}
                  title="Track / Layer Settings (Rename, Color, Height, Mute, Solo, Lock, Delete)"
                  aria-label="Track and Layer Settings"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: trackSettingsId !== null ? '#3b82f6' : '#3f3f46',
                    background: trackSettingsId !== null ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                    color: trackSettingsId !== null ? '#60a5fa' : '#e4e4e7',
                  }}
                >
                  <Settings size={14} />
                </button>
              </div>

              {/* CENTER ZONE: Crisp 32×32 Icon-Only Edit Tools */}
              <div
                data-testid="timeline-center-tools"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'safe center',
                  gap: 2,
                  minWidth: 0,
                  overflowX: 'auto',
                }}
              >
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-tool="select"
                  aria-pressed={activeTool === 'select'}
                  onClick={() => setActiveTool('select')}
                  title="Select / Marquee Tool (A / V)"
                  aria-label="Select Tool (A / V)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: activeTool === 'select' ? '#3b82f6' : '#3f3f46',
                    background: activeTool === 'select' ? 'rgba(37, 99, 235, 0.26)' : '#18181b',
                    color: activeTool === 'select' ? '#60a5fa' : '#e4e4e7',
                  }}
                >
                  <MousePointer2 size={14} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-tool="trim"
                  aria-pressed={activeTool === 'trim'}
                  onClick={() => setActiveTool('trim')}
                  title="Trim Tool (T)"
                  aria-label="Trim Tool (T)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: activeTool === 'trim' ? '#3b82f6' : '#3f3f46',
                    background: activeTool === 'trim' ? 'rgba(37, 99, 235, 0.26)' : '#18181b',
                    color: activeTool === 'trim' ? '#60a5fa' : '#e4e4e7',
                  }}
                >
                  <SlidersHorizontal size={14} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-tool="blade"
                  aria-pressed={activeTool === 'blade'}
                  onClick={() => {
                    if (activeTool === 'blade' && selectedClip) {
                      onSplitSelected();
                    } else {
                      setActiveTool('blade');
                    }
                  }}
                  title="Blade / Split Tool (B · Ctrl+B to split at playhead)"
                  aria-label="Blade Tool (B)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: activeTool === 'blade' ? '#3b82f6' : '#3f3f46',
                    background: activeTool === 'blade' ? 'rgba(37, 99, 235, 0.26)' : '#18181b',
                    color: activeTool === 'blade' ? '#60a5fa' : '#e4e4e7',
                  }}
                >
                  <Scissors size={14} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-tool="slip"
                  aria-pressed={activeTool === 'slip'}
                  onClick={() => setActiveTool('slip')}
                  title="Slip Tool (Y)"
                  aria-label="Slip Tool (Y)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: activeTool === 'slip' ? '#3b82f6' : '#3f3f46',
                    background: activeTool === 'slip' ? 'rgba(37, 99, 235, 0.26)' : '#18181b',
                    color: activeTool === 'slip' ? '#60a5fa' : '#e4e4e7',
                  }}
                >
                  <MoveHorizontal size={14} />
                </button>

                <span style={{ width: 1, height: 18, background: '#3f3f46', margin: '0 2px', flexShrink: 0 }} />

                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-duplicate-btn"
                  onClick={onDuplicateSelected}
                  disabled={!hasSelection || !onDuplicateSelected}
                  title="Duplicate Selected Clip(s) (Ctrl+D)"
                  aria-label="Duplicate (Ctrl+D)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: '#3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                    opacity: !hasSelection || !onDuplicateSelected ? 0.4 : 1,
                  }}
                >
                  <Copy size={14} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-delete-btn"
                  onClick={onDeleteSelected}
                  disabled={!hasSelection}
                  title="Delete Selected Clip(s) (Del · Shift+Del for Ripple Delete)"
                  aria-label="Delete (Del)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: hasSelection ? 'rgba(239, 68, 68, 0.55)' : '#3f3f46',
                    background: hasSelection ? 'rgba(239, 68, 68, 0.14)' : '#18181b',
                    color: hasSelection ? '#fca5a5' : '#e4e4e7',
                    opacity: !hasSelection ? 0.4 : 1,
                  }}
                >
                  <Trash2 size={14} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-select-all"
                  onClick={onSelectAll}
                  disabled={!onSelectAll}
                  title="Select All Clips (Ctrl+A)"
                  aria-label="Select All (Ctrl+A)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: isMultiSelect ? '#3b82f6' : '#3f3f46',
                    background: isMultiSelect ? 'rgba(37, 99, 235, 0.26)' : '#18181b',
                    color: isMultiSelect ? '#60a5fa' : '#e4e4e7',
                    opacity: !onSelectAll ? 0.4 : 1,
                  }}
                >
                  <CheckSquare size={14} />
                </button>

                <span style={{ width: 1, height: 18, background: '#3f3f46', margin: '0 2px', flexShrink: 0 }} />

                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-link-toggle"
                  aria-pressed={isSelectedLinked}
                  disabled={!onToggleLinkSelected}
                  onClick={onToggleLinkSelected}
                  title={
                    isSelectedLinked
                      ? 'Unlink Video & Audio (Ctrl+Alt+L)'
                      : 'Link Video & Audio (Ctrl+Alt+L)'
                  }
                  aria-label={isSelectedLinked ? 'Unlink Clips' : 'Link Clips'}
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: isSelectedLinked ? '#3b82f6' : '#3f3f46',
                    background: isSelectedLinked ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                    color: isSelectedLinked ? '#60a5fa' : '#e4e4e7',
                    opacity: !onToggleLinkSelected ? 0.4 : 1,
                  }}
                >
                  {isSelectedLinked ? <Link2 size={14} /> : <Unlink2 size={14} />}
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-snap-toggle"
                  aria-pressed={snapEnabled}
                  onClick={onToggleSnap}
                  title={snapEnabled ? 'Snapping On (S)' : 'Snapping Off (S)'}
                  aria-label="Toggle Snapping (S)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: snapEnabled ? '#3b82f6' : '#3f3f46',
                    background: snapEnabled ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                    color: snapEnabled ? '#60a5fa' : '#e4e4e7',
                  }}
                >
                  <Magnet size={14} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-add-marker"
                  onClick={onAddMarker}
                  disabled={!onAddMarker}
                  title="Add Marker at Playhead (M)"
                  aria-label="Add Marker (M)"
                  style={{
                    width: 32,
                    minWidth: 32,
                    height: 32,
                    flexShrink: 0,
                    padding: 0,
                    borderColor: '#3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                    opacity: !onAddMarker ? 0.4 : 1,
                  }}
                >
                  <Bookmark size={14} />
                </button>
              </div>

              {/* RIGHT ZONE: Expand/Collapse Track Heights + Zoom (-, slider, +, Fit) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-expand-all-tracks"
                  onClick={expandAllTracks}
                  title="Expand All Track Heights"
                  aria-label="Expand all tracks"
                  style={{
                    width: 24,
                    minWidth: 24,
                    height: 24,
                    padding: 0,
                    borderColor: '#3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                  }}
                >
                  <ChevronsUpDown size={11} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-collapse-all-tracks"
                  onClick={collapseAllTracks}
                  title="Collapse All Track Heights"
                  aria-label="Collapse all tracks"
                  style={{
                    width: 24,
                    minWidth: 24,
                    height: 24,
                    padding: 0,
                    borderColor: '#3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                  }}
                >
                  <Minimize2 size={11} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-zoom-out"
                  aria-label="Zoom out timeline"
                  title="Zoom Out (-)"
                  disabled={timelineZoom <= 1}
                  onClick={() => onChangeZoom(Math.max(1, Number((timelineZoom - 0.5).toFixed(1))))}
                  style={{
                    width: 24,
                    minWidth: 24,
                    height: 24,
                    padding: 0,
                    borderColor: '#3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                    opacity: timelineZoom <= 1 ? 0.4 : 1,
                  }}
                >
                  <ZoomOut size={11} />
                </button>
                <input
                  type="range"
                  aria-label="Timeline zoom"
                  data-testid="toolbar-zoom-slider"
                  min={1}
                  max={3}
                  step={0.1}
                  value={timelineZoom}
                  onChange={(e) => onChangeZoom(Number(e.target.value))}
                  style={{ width: 42, accentColor: '#3b82f6', cursor: 'pointer' }}
                />
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-zoom-in"
                  aria-label="Zoom in timeline"
                  title="Zoom In (+)"
                  disabled={timelineZoom >= 3}
                  onClick={() => onChangeZoom(Math.min(3, Number((timelineZoom + 0.5).toFixed(1))))}
                  style={{
                    width: 24,
                    minWidth: 24,
                    height: 24,
                    padding: 0,
                    borderColor: '#3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                    opacity: timelineZoom >= 3 ? 0.4 : 1,
                  }}
                >
                  <ZoomIn size={11} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  data-testid="toolbar-zoom-fit"
                  onClick={() => onChangeZoom(1)}
                  title="Fit Timeline to View (100%)"
                  style={{
                    height: 24,
                    padding: '0 6px',
                    fontSize: 10,
                    fontWeight: 600,
                    borderColor: '#3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                  }}
                >
                  Fit
                </button>
              </div>
            </div>

            {/* DaVinci Resolve–Style + Add Track / Layer Dropdown */}
            {addTrackMenuOpen && (
              <div
                data-testid="add-track-dropdown"
                role="menu"
                style={{
                  position: 'absolute',
                  left: 8,
                  top: 42,
                  width: 220,
                  background: '#141417',
                  border: '1px solid #3f3f46',
                  borderRadius: 8,
                  padding: 6,
                  boxShadow: '0 14px 36px rgba(0,0,0,0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  zIndex: 40,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '2px 6px 5px',
                    borderBottom: '1px solid #27272a',
                    marginBottom: 2,
                  }}
                >
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#a1a1aa', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Add Track / Layer
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddTrackMenuOpen(false)}
                    aria-label="Close Add Track menu"
                    style={{ background: 'transparent', border: 'none', color: '#a1a1aa', cursor: 'pointer', padding: 2 }}
                  >
                    <X size={11} />
                  </button>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-add-video-track"
                  onClick={() => {
                    onAddTrack?.('video');
                    setAddTrackMenuOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 5,
                    border: 'none',
                    background: 'transparent',
                    color: '#e4e4e7',
                    fontSize: 11.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <Film size={13} style={{ color: '#60a5fa' }} /> Video Track (+ V)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-add-audio-track"
                  onClick={() => {
                    onAddTrack?.('audio');
                    setAddTrackMenuOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 5,
                    border: 'none',
                    background: 'transparent',
                    color: '#e4e4e7',
                    fontSize: 11.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <Music size={13} style={{ color: '#34d399' }} /> Audio Track (+ A)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-add-fx-track"
                  onClick={() => {
                    onAddTrack?.('fx');
                    setAddTrackMenuOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 5,
                    border: 'none',
                    background: 'transparent',
                    color: '#e4e4e7',
                    fontSize: 11.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <Sparkles size={13} style={{ color: '#c084fc' }} /> Effect / Adjustment (+ FX)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-add-subtitle-track"
                  onClick={() => {
                    onAddTrack?.('subtitle');
                    setAddTrackMenuOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 5,
                    border: 'none',
                    background: 'transparent',
                    color: '#e4e4e7',
                    fontSize: 11.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <Subtitles size={13} style={{ color: '#fbbf24' }} /> Subtitle / Caption (+ Sub)
                </button>
              </div>
            )}

            {/* DaVinci Resolve–Style Track / Layer Settings Popover */}
            {trackSettingsId && (() => {
              const targetTrack = timelineState.tracks.find((t) => t.id === trackSettingsId);
              if (!targetTrack) return null;
              const targetIdx = timelineState.tracks.findIndex((t) => t.id === targetTrack.id);
              const canUp =
                targetIdx > 0 && timelineState.tracks[targetIdx - 1].kind === targetTrack.kind;
              const canDown =
                targetIdx < timelineState.tracks.length - 1 &&
                timelineState.tracks[targetIdx + 1].kind === targetTrack.kind;
              const canDelete = targetTrack.id !== 'V1' && targetTrack.id !== 'A1';
              const needsConfirm =
                targetTrack.clips.length > 0 && confirmDeleteTrackId !== targetTrack.id;

              return (
                <div
                  data-testid="track-settings-menu"
                  role="dialog"
                  aria-label={`Track settings for ${targetTrack.id}`}
                  style={{
                    position: 'absolute',
                    left: 44,
                    top: 42,
                    width: 276,
                    background: '#141417',
                    border: '1px solid #3f3f46',
                    borderRadius: 8,
                    padding: 10,
                    boxShadow: '0 16px 40px rgba(0,0,0,0.72)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    zIndex: 45,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#f4f4f5' }}>
                        Track Settings
                      </span>
                      <select
                        data-testid="track-settings-selector"
                        aria-label="Select track to configure"
                        value={targetTrack.id}
                        onChange={(e) => {
                          const nextId = e.target.value as TrackId;
                          const nextTr = timelineState.tracks.find((t) => t.id === nextId);
                          setTrackSettingsId(nextId);
                          setRenameDraft(nextTr?.subtitle ?? '');
                          setConfirmDeleteTrackId(null);
                        }}
                        style={{
                          background: '#09090b',
                          border: '1px solid #3f3f46',
                          borderRadius: 4,
                          color: '#e4e4e7',
                          fontSize: 10.5,
                          padding: '2px 5px',
                        }}
                      >
                        {timelineState.tracks.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {tr.id} · {tr.subtitle}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTrackSettingsId(null);
                        setConfirmDeleteTrackId(null);
                      }}
                      aria-label="Close Track Settings"
                      style={{ background: 'transparent', border: 'none', color: '#a1a1aa', cursor: 'pointer', padding: 2 }}
                    >
                      <X size={12} />
                    </button>
                  </div>

                  {/* Rename Track */}
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      type="text"
                      data-testid="track-settings-rename-input"
                      aria-label="Track name"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && renameDraft.trim()) {
                          onUpdateTrackSettings?.(targetTrack.id, { subtitle: renameDraft.trim() });
                        }
                      }}
                      placeholder="Track name..."
                      style={{
                        flex: 1,
                        height: 25,
                        padding: '0 7px',
                        borderRadius: 4,
                        border: '1px solid #3f3f46',
                        background: '#09090b',
                        color: '#f4f4f5',
                        fontSize: 11,
                      }}
                    />
                    <button
                      type="button"
                      data-testid="track-settings-rename-save"
                      onClick={() => {
                        if (renameDraft.trim()) {
                          onUpdateTrackSettings?.(targetTrack.id, { subtitle: renameDraft.trim() });
                        }
                      }}
                      style={{
                        height: 25,
                        padding: '0 8px',
                        borderRadius: 4,
                        border: '1px solid #3b82f6',
                        background: 'rgba(37, 99, 235, 0.24)',
                        color: '#bfdbfe',
                        fontSize: 10.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Rename
                    </button>
                  </div>

                  {/* Color Tag Swatches */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 10.5, color: '#a1a1aa' }}>Color Tag</span>
                    <div style={{ display: 'flex', gap: 5 }}>
                      {TRACK_COLOR_SWATCHES.map((sw) => (
                        <button
                          key={sw.color}
                          type="button"
                          data-testid={`track-color-${sw.label.toLowerCase()}`}
                          title={sw.label}
                          aria-label={`Set track color ${sw.label}`}
                          onClick={() =>
                            onUpdateTrackSettings?.(targetTrack.id, { colorTag: sw.color })
                          }
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: '50%',
                            background: sw.color,
                            border:
                              targetTrack.colorTag === sw.color
                                ? '2px solid #ffffff'
                                : '1px solid rgba(255,255,255,0.2)',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Height Preset */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 10.5, color: '#a1a1aa' }}>Height</span>
                    <div style={{ display: 'inline-flex', gap: 3 }}>
                      {(['compact', 'normal', 'large'] as const).map((preset) => {
                        const active = (targetTrack.heightPreset ?? 'normal') === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            data-testid={`track-height-${preset}`}
                            onClick={() => {
                              onUpdateTrackSettings?.(targetTrack.id, { heightPreset: preset });
                              setTrackHeights((prev) => ({
                                ...prev,
                                [targetTrack.id]: presetToHeight(preset),
                              }));
                            }}
                            style={{
                              height: 22,
                              padding: '0 7px',
                              borderRadius: 4,
                              border: '1px solid',
                              borderColor: active ? '#3b82f6' : '#3f3f46',
                              background: active ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                              color: active ? '#93c5fd' : '#e4e4e7',
                              fontSize: 10,
                              fontWeight: 600,
                              textTransform: 'capitalize',
                              cursor: 'pointer',
                            }}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Toggle Grid: Auto-Select, Mute, Solo, Lock */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                    <button
                      type="button"
                      data-testid="track-toggle-autoselect"
                      onClick={() =>
                        onUpdateTrackSettings?.(targetTrack.id, {
                          autoSelect: targetTrack.autoSelect === false,
                        })
                      }
                      style={{
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid',
                        borderColor: targetTrack.autoSelect !== false ? '#3b82f6' : '#3f3f46',
                        background:
                          targetTrack.autoSelect !== false ? 'rgba(37, 99, 235, 0.2)' : '#18181b',
                        color: targetTrack.autoSelect !== false ? '#93c5fd' : '#a1a1aa',
                        fontSize: 10.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Auto-Select: {targetTrack.autoSelect !== false ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      data-testid="track-toggle-mute"
                      onClick={() =>
                        onUpdateTrackSettings?.(targetTrack.id, { muted: !targetTrack.muted })
                      }
                      style={{
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid',
                        borderColor: targetTrack.muted ? '#ef4444' : '#3f3f46',
                        background: targetTrack.muted ? 'rgba(239, 68, 68, 0.2)' : '#18181b',
                        color: targetTrack.muted ? '#fca5a5' : '#e4e4e7',
                        fontSize: 10.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {targetTrack.muted ? 'Muted / Off' : 'Mute / Disable'}
                    </button>
                    <button
                      type="button"
                      data-testid="track-toggle-solo"
                      onClick={() =>
                        onUpdateTrackSettings?.(targetTrack.id, { solo: !targetTrack.solo })
                      }
                      style={{
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid',
                        borderColor: targetTrack.solo ? '#eab308' : '#3f3f46',
                        background: targetTrack.solo ? 'rgba(234, 179, 8, 0.2)' : '#18181b',
                        color: targetTrack.solo ? '#fde047' : '#e4e4e7',
                        fontSize: 10.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {targetTrack.solo ? 'Solo Active' : 'Solo'}
                    </button>
                    <button
                      type="button"
                      data-testid="track-toggle-lock"
                      onClick={() => onToggleTrackLock(targetTrack.id)}
                      style={{
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid',
                        borderColor: targetTrack.locked ? '#f59e0b' : '#3f3f46',
                        background: targetTrack.locked ? 'rgba(245, 158, 11, 0.2)' : '#18181b',
                        color: targetTrack.locked ? '#fcd34d' : '#e4e4e7',
                        fontSize: 10.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {targetTrack.locked ? 'Locked' : 'Lock Track'}
                    </button>
                  </div>

                  {/* Move Up / Down & Delete Track */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingTop: 4, borderTop: '1px solid #27272a' }}>
                    <button
                      type="button"
                      disabled={!canUp}
                      onClick={() => onReorderTrack(targetTrack.id, 'up')}
                      style={{
                        flex: 1,
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid #3f3f46',
                        background: '#18181b',
                        color: canUp ? '#e4e4e7' : '#52525b',
                        fontSize: 10.5,
                        cursor: canUp ? 'pointer' : 'not-allowed',
                      }}
                    >
                      Move Up
                    </button>
                    <button
                      type="button"
                      disabled={!canDown}
                      onClick={() => onReorderTrack(targetTrack.id, 'down')}
                      style={{
                        flex: 1,
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid #3f3f46',
                        background: '#18181b',
                        color: canDown ? '#e4e4e7' : '#52525b',
                        fontSize: 10.5,
                        cursor: canDown ? 'pointer' : 'not-allowed',
                      }}
                    >
                      Move Down
                    </button>
                    {canDelete && onRemoveTrack && (
                      <button
                        type="button"
                        data-testid="track-settings-delete-btn"
                        disabled={Boolean(targetTrack.locked)}
                        onClick={() => {
                          if (needsConfirm) {
                            setConfirmDeleteTrackId(targetTrack.id);
                            return;
                          }
                          onRemoveTrack(targetTrack.id, true);
                          setTrackSettingsId(null);
                          setConfirmDeleteTrackId(null);
                        }}
                        style={{
                          height: 24,
                          padding: '0 8px',
                          borderRadius: 4,
                          border: '1px solid rgba(239, 68, 68, 0.6)',
                          background: 'rgba(239, 68, 68, 0.2)',
                          color: '#fca5a5',
                          fontSize: 10.5,
                          fontWeight: 600,
                          cursor: targetTrack.locked ? 'not-allowed' : 'pointer',
                          opacity: targetTrack.locked ? 0.4 : 1,
                        }}
                      >
                        {confirmDeleteTrackId === targetTrack.id ? 'Confirm?' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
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
            width: 156,
            minWidth: 156,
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
            const baseHeight = defaultTrackHeight(track);
            const rowHeight = getTrackHeight(track);
            const isExpanded = rowHeight > baseHeight + 12;
            const badgeColor =
              track.colorTag ??
              (track.kind === 'subtitle'
                ? '#fbbf24'
                : track.kind === 'fx'
                  ? '#c084fc'
                  : track.id === 'V2'
                    ? '#c4b5fd'
                    : track.id === 'V1'
                      ? '#93c5fd'
                      : track.id === 'A1'
                        ? '#6ee7b7'
                        : '#7dd3fc');
            const canMoveUp =
              idx > 0 && timelineState.tracks[idx - 1].kind === track.kind;
            const canMoveDown =
              idx < timelineState.tracks.length - 1 &&
              timelineState.tracks[idx + 1].kind === track.kind;

            return (
              <div
                key={track.id}
                data-track-header={track.id}
                data-track-locked={track.locked ? 'true' : 'false'}
                data-track-muted={track.muted ? 'true' : 'false'}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setRenameDraft(track.subtitle);
                  setTrackSettingsId(track.id);
                  setAddTrackMenuOpen(false);
                  setConfirmDeleteTrackId(null);
                }}
                title="Right-click for Track Settings"
                style={{
                  position: 'relative',
                  height: rowHeight,
                  flexShrink: 0,
                  padding: '0 6px 0 9px',
                  borderBottom: '1px solid #27272a',
                  borderLeft: `3px solid ${track.colorTag ?? (track.kind === 'fx' ? '#a855f7' : track.kind === 'subtitle' ? '#f59e0b' : 'transparent')}`,
                  background:
                    track.kind === 'fx'
                      ? 'rgba(147, 51, 234, 0.1)'
                      : track.kind === 'subtitle'
                        ? 'rgba(245, 158, 11, 0.08)'
                        : '#111113',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 3,
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: badgeColor, lineHeight: 1.2 }}>
                      {track.label}
                    </span>
                    {track.muted && (
                      <VolumeX size={9} style={{ color: '#f87171', flexShrink: 0 }} aria-label="Muted" />
                    )}
                    {track.solo && (
                      <Headphones size={9} style={{ color: '#facc15', flexShrink: 0 }} aria-label="Solo" />
                    )}
                    {track.locked && (
                      <Lock size={9} style={{ color: '#fbbf24', flexShrink: 0 }} aria-label="Locked" />
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 9.5,
                      color:
                        track.kind === 'fx'
                          ? '#d8b4fe'
                          : track.kind === 'subtitle'
                            ? '#fde68a'
                            : '#71717a',
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {track.subtitle}
                  </span>
                </div>

                {/* Delete Empty Extra Track Button */}
                {onRemoveTrack &&
                  track.clips.length === 0 &&
                  track.id !== 'V1' &&
                  track.id !== 'A1' && (
                    <button
                      type="button"
                      data-testid={`track-delete-${track.id}`}
                      onClick={() => onRemoveTrack(track.id)}
                      title={`Delete empty track ${track.id}`}
                      aria-label={`Delete empty track ${track.id}`}
                      style={{
                        width: 17,
                        height: 17,
                        padding: 0,
                        borderRadius: 3,
                        border: '1px solid rgba(239, 68, 68, 0.45)',
                        background: 'rgba(239, 68, 68, 0.14)',
                        color: '#fca5a5',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <X size={9} />
                    </button>
                  )}

                {/* Expand / Collapse Track Height Button */}
                <button
                  type="button"
                  data-testid={`track-expand-${track.id}`}
                  onClick={() => toggleExpandTrack(track)}
                  title={isExpanded ? `Collapse ${track.id} track height` : `Expand ${track.id} track height`}
                  aria-label={isExpanded ? `Collapse ${track.id} track` : `Expand ${track.id} track`}
                  style={{
                    width: 17,
                    height: 17,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid #3f3f46',
                    background: isExpanded ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                    color: isExpanded ? '#60a5fa' : '#d4d4d8',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {isExpanded ? <Minimize2 size={9} /> : <Maximize2 size={9} />}
                </button>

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
                      border: '1px solid #3f3f46',
                      background: '#18181b',
                      color: canMoveUp ? '#e4e4e7' : '#3f3f46',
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
                      border: '1px solid #3f3f46',
                      background: '#18181b',
                      color: canMoveDown ? '#e4e4e7' : '#3f3f46',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: canMoveDown ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <ChevronDown size={10} />
                  </button>
                </div>

                {/* Draggable bottom edge to resize individual track height */}
                <div
                  onPointerDown={(e) => beginTrackHeightResize(e, track)}
                  title={`Drag to resize ${track.id} height`}
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 4,
                    cursor: 'row-resize',
                    zIndex: 4,
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* Right Scrollable Ruler & Track Lanes */}
        <div style={{ flex: 1, minWidth: 0, overflowX: 'auto', overflowY: 'visible' }}>
          <div
            ref={lanesContentRef}
            onPointerDown={handleLanesBackgroundPointerDown}
            style={{
              position: 'relative',
              width: `${Math.round(timelineZoom * 100)}%`,
              minWidth: '100%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Scrubbable Timecode Ruler + Markers */}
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
                const pct = timelineSpanMs > 0 ? (tickMs / timelineSpanMs) * 100 : 0;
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
                    {tickMs < timelineSpanMs ? formatRulerTick(tickMs, fps) : ''}
                  </div>
                );
              })}

              {markers.map((markerMs, mIdx) => {
                const pct =
                  timelineSpanMs > 0 ? Math.min(100, Math.max(0, (markerMs / timelineSpanMs) * 100)) : 0;
                return (
                  <div
                    key={`${markerMs}-${mIdx}`}
                    data-testid="timeline-marker"
                    title={`Marker @ ${formatRulerTick(markerMs, fps)}`}
                    style={{
                      position: 'absolute',
                      left: `calc(${pct}% - 4px)`,
                      top: 2,
                      width: 8,
                      height: 10,
                      background: '#f59e0b',
                      clipPath: 'polygon(0 0, 100% 0, 100% 62%, 50% 100%, 0 62%)',
                      pointerEvents: 'none',
                      zIndex: 5,
                    }}
                  />
                );
              })}
            </div>

            {/* Track Lanes (all flex-shrink: 0) */}
            {timelineState.tracks.map((track) => {
              const rowHeight = getTrackHeight(track);
              const isHtml5DropTarget = dropIndicator?.trackId === track.id;
              const isDropTarget =
                isHtml5DropTarget ||
                (dragState?.mode === 'move' &&
                  dragState.targetTrackId === track.id &&
                  dragState.sourceTrackId !== track.id);

              const clipBg =
                track.kind === 'subtitle'
                  ? 'rgba(245, 158, 11, 0.22)'
                  : track.kind === 'fx'
                    ? 'rgba(147, 51, 234, 0.28)'
                    : track.id === 'V2'
                      ? 'rgba(139, 92, 246, 0.16)'
                      : track.id === 'V1'
                        ? 'rgba(37, 99, 235, 0.18)'
                        : track.id === 'A1'
                          ? 'rgba(16, 185, 129, 0.14)'
                          : 'rgba(14, 165, 233, 0.14)';
              const clipBorder =
                track.kind === 'subtitle'
                  ? 'rgba(251, 191, 36, 0.55)'
                  : track.kind === 'fx'
                    ? 'rgba(192, 132, 252, 0.65)'
                    : track.id === 'V2'
                      ? 'rgba(167, 139, 250, 0.35)'
                      : track.id === 'V1'
                        ? 'rgba(96, 165, 250, 0.35)'
                        : track.id === 'A1'
                          ? 'rgba(52, 211, 153, 0.32)'
                          : 'rgba(56, 189, 248, 0.32)';
              const clipText =
                track.kind === 'subtitle'
                  ? '#fef3c7'
                  : track.kind === 'fx'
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
                  data-drop-active={isHtml5DropTarget ? 'true' : 'false'}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    let dropMs = clientXToMs(e.clientX);
                    if (snapEnabled) {
                      dropMs = snapTimeMs(dropMs, collectSnapTargets(''), 180).snappedMs;
                    }
                    if (
                      !dropIndicator ||
                      dropIndicator.trackId !== track.id ||
                      Math.abs(dropIndicator.timeMs - dropMs) > 20
                    ) {
                      setDropIndicator({ trackId: track.id, timeMs: dropMs });
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDropIndicator((cur) => (cur?.trackId === track.id ? null : cur));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    let dropMs = clientXToMs(e.clientX);
                    if (snapEnabled) {
                      dropMs = snapTimeMs(dropMs, collectSnapTargets(''), 180).snappedMs;
                    }
                    setDropIndicator(null);
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      onDropExternalFiles?.(e.dataTransfer.files, track.id, dropMs);
                      clearActiveCutDragPayload();
                      return;
                    }
                    const payload = readCutDragPayload(e.dataTransfer);
                    clearActiveCutDragPayload();
                    if (payload && onDropItem) {
                      onDropItem(payload, track.id, dropMs);
                    }
                  }}
                  style={{
                    position: 'relative',
                    height: rowHeight,
                    flexShrink: 0,
                    borderBottom: '1px solid #27272a',
                    background: isHtml5DropTarget
                      ? track.kind === 'fx'
                        ? 'rgba(168, 85, 247, 0.24)'
                        : 'rgba(59, 130, 246, 0.2)'
                      : isDropTarget
                        ? 'rgba(37, 99, 235, 0.14)'
                        : track.kind === 'fx'
                          ? 'rgba(147, 51, 234, 0.08)'
                          : track.kind === 'subtitle'
                            ? 'rgba(245, 158, 11, 0.05)'
                            : 'transparent',
                    boxShadow: isHtml5DropTarget
                      ? 'inset 0 0 0 1.5px rgba(96, 165, 250, 0.85)'
                      : undefined,
                    boxSizing: 'border-box',
                    overflow: 'visible',
                  }}
                >
                  {track.clips.map((clip) => {
                    const isBeingTrimmed =
                      dragState &&
                      dragState.clipId === clip.id &&
                      (dragState.mode === 'trim-left' || dragState.mode === 'trim-right');
                    const isBeingSlipped =
                      dragState &&
                      dragState.clipId === clip.id &&
                      dragState.mode === 'slip';
                    const isBeingMoved =
                      dragState &&
                      dragState.clipId === clip.id &&
                      dragState.mode === 'move';

                    const effectiveStart = isBeingTrimmed ? dragState.previewStartMs : clip.startMs;
                    const effectiveDur = isBeingTrimmed ? dragState.previewDurationMs : clip.durationMs;

                    const leftPct =
                      timelineSpanMs > 0
                        ? Math.min(100, Math.max(0, (effectiveStart / timelineSpanMs) * 100))
                        : 0;
                    const widthPct =
                      timelineSpanMs > 0
                        ? Math.min(100 - leftPct, Math.max(4, (effectiveDur / timelineSpanMs) * 100))
                        : 100;
                    const clipKey = `${track.id}:${clip.id}`;
                    const isSelected = effectiveSelectedSet.has(clipKey);

                    const upTrack = getAdjacentCompatibleTrack(track.id, 'up');
                    const downTrack = getAdjacentCompatibleTrack(track.id, 'down');
                    const isExtended =
                      typeof clip.sourceDurationMs === 'number' &&
                      clip.durationMs > clip.sourceDurationMs + 100;

                    const clipCursor =
                      activeTool === 'blade'
                        ? 'crosshair'
                        : activeTool === 'trim'
                          ? 'ew-resize'
                          : activeTool === 'slip'
                            ? 'col-resize'
                            : 'grab';

                    const isDropRingActive = hoveredDropClipId === clip.id;
                    const fadeInPct =
                      clip.durationMs > 0 && clip.fadeInMs
                        ? Math.min(45, (clip.fadeInMs / clip.durationMs) * 100)
                        : 0;
                    const fadeOutPct =
                      clip.durationMs > 0 && clip.fadeOutMs
                        ? Math.min(45, (clip.fadeOutMs / clip.durationMs) * 100)
                        : 0;
                    const gainDb = clip.gainDb ?? 0;
                    // Map [-24..+12] dB -> [86%..14%] Y position
                    const gainLineTopPct = Math.max(12, Math.min(88, 50 - (gainDb / 18) * 34));

                    return (
                      <div
                        key={clip.id}
                        ref={(node) => {
                          if (node) clipElRefs.current.set(clipKey, node);
                          else clipElRefs.current.delete(clipKey);
                        }}
                        data-clip-id={clip.id}
                        data-clip-track={track.id}
                        data-clip-selected={isSelected ? 'true' : 'false'}
                        data-clip-drop-ring={isDropRingActive ? 'true' : 'false'}
                        data-clip-start-ms={clip.startMs}
                        data-clip-duration-ms={clip.durationMs}
                        data-clip-source-offset-ms={clip.sourceOffsetMs ?? 0}
                        data-clip-fade-in-ms={clip.fadeInMs ?? 0}
                        data-clip-fade-out-ms={clip.fadeOutMs ?? 0}
                        data-clip-gain-db={gainDb}
                        data-clip-nested={clip.nestedClips ? 'true' : 'false'}
                        data-clip-linked={clip.linkedGroupId ? 'true' : 'false'}
                        data-linked-group={clip.linkedGroupId ?? ''}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (hoveredDropClipId !== clip.id) setHoveredDropClipId(clip.id);
                        }}
                        onDragLeave={() => {
                          if (hoveredDropClipId === clip.id) setHoveredDropClipId(null);
                        }}
                        onDrop={() => {
                          setHoveredDropClipId(null);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!effectiveSelectedSet.has(clipKey)) {
                            onSelectClips?.([{ trackId: track.id, clipId: clip.id }]);
                            onSelectClip({ trackId: track.id, clipId: clip.id });
                          }
                          setClipContextMenu({
                            trackId: track.id,
                            clipId: clip.id,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        onPointerDown={(e) => {
                          setClipContextMenu(null);
                          beginClipDrag(e, 'move', track, clip);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setClipContextMenu(null);
                          if (!e.shiftKey) {
                            onSelectClips?.([{ trackId: track.id, clipId: clip.id }]);
                            onSelectClip({ trackId: track.id, clipId: clip.id });
                          }
                        }}
                        style={{
                          position: 'absolute',
                          top: 3,
                          bottom: 3,
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          borderRadius: 5,
                          border: '1px solid',
                          borderColor: isDropRingActive
                            ? '#a855f7'
                            : isSelected
                              ? track.kind === 'fx'
                                ? '#c084fc'
                                : '#3b82f6'
                              : clipBorder,
                          boxShadow: isDropRingActive
                            ? '0 0 0 2px #a855f7, 0 0 12px rgba(168, 85, 247, 0.55)'
                            : isSelected
                              ? `inset 0 0 0 1px ${track.kind === 'fx' ? '#c084fc' : '#3b82f6'}`
                              : undefined,
                          background: clip.nestedClips
                            ? 'rgba(6, 182, 212, 0.22)'
                            : clipBg,
                          opacity: isBeingMoved ? 0.35 : 1,
                          padding: '0 10px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          fontSize: 11,
                          fontWeight: 500,
                          color: clipText,
                          cursor: clipCursor,
                          userSelect: 'none',
                          boxSizing: 'border-box',
                          zIndex: isDropRingActive ? 9 : isSelected ? 4 : 1,
                          overflow: 'hidden',
                        }}
                      >
                        {/* Audio Rubber-Band Fade Ramps, Corner Handles & Clip Gain Line */}
                        {track.kind === 'audio' && (
                          <>
                            {(fadeInPct > 0 || fadeOutPct > 0) && (
                              <svg
                                viewBox="0 0 100 100"
                                preserveAspectRatio="none"
                                style={{
                                  position: 'absolute',
                                  inset: 0,
                                  width: '100%',
                                  height: '100%',
                                  pointerEvents: 'none',
                                  zIndex: 3,
                                }}
                              >
                                {fadeInPct > 0 && (
                                  <polygon
                                    points={`0,0 ${fadeInPct},0 0,100`}
                                    fill="rgba(9, 9, 11, 0.58)"
                                  />
                                )}
                                {fadeOutPct > 0 && (
                                  <polygon
                                    points={`${100 - fadeOutPct},0 100,0 100,100`}
                                    fill="rgba(9, 9, 11, 0.58)"
                                  />
                                )}
                              </svg>
                            )}
                            {/* Clip-Level Gain Line */}
                            <div
                              data-testid={`audio-gain-line-${clip.id}`}
                              title={`Clip Gain: ${gainDb >= 0 ? '+' : ''}${gainDb.toFixed(1)} dB (drag up/down)`}
                              onPointerDown={(e) => {
                                if (!onSetClipAudioFade || track.locked) return;
                                e.stopPropagation();
                                e.preventDefault();
                                const startY = e.clientY;
                                const startGain = gainDb;
                                const onMove = (ev: PointerEvent) => {
                                  const deltaDb = Number(((startY - ev.clientY) * 0.4).toFixed(1));
                                  onSetClipAudioFade(track.id, clip.id, {
                                    gainDb: Math.max(-24, Math.min(12, startGain + deltaDb)),
                                  });
                                };
                                const onUp = () => {
                                  window.removeEventListener('pointermove', onMove);
                                  window.removeEventListener('pointerup', onUp);
                                };
                                window.addEventListener('pointermove', onMove);
                                window.addEventListener('pointerup', onUp);
                              }}
                              style={{
                                position: 'absolute',
                                left: 6,
                                right: 6,
                                top: `${gainLineTopPct}%`,
                                height: 2,
                                background: 'rgba(250, 204, 21, 0.72)',
                                cursor: 'ns-resize',
                                zIndex: 5,
                              }}
                            />
                            {/* Fade-In Corner Handle */}
                            <div
                              data-fade-handle="in"
                              data-testid={`fade-in-handle-${clip.id}`}
                              title={`Fade In: ${clip.fadeInMs ?? 0}ms (drag right)`}
                              onPointerDown={(e) => {
                                if (!onSetClipAudioFade || track.locked) return;
                                e.stopPropagation();
                                e.preventDefault();
                                const startX = e.clientX;
                                const startFade = clip.fadeInMs ?? 0;
                                const clipRect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
                                const onMove = (ev: PointerEvent) => {
                                  const dx = ev.clientX - startX;
                                  const deltaMs = clipRect.width > 0 ? (dx / clipRect.width) * clip.durationMs : 0;
                                  onSetClipAudioFade(track.id, clip.id, {
                                    fadeInMs: Math.max(0, Math.round(startFade + deltaMs)),
                                  });
                                };
                                const onUp = () => {
                                  window.removeEventListener('pointermove', onMove);
                                  window.removeEventListener('pointerup', onUp);
                                };
                                window.addEventListener('pointermove', onMove);
                                window.addEventListener('pointerup', onUp);
                              }}
                              style={{
                                position: 'absolute',
                                top: 1,
                                left: `calc(${fadeInPct}% + 2px)`,
                                width: 9,
                                height: 9,
                                borderRadius: 2,
                                background: '#34d399',
                                border: '1px solid #09090b',
                                cursor: 'ew-resize',
                                zIndex: 7,
                              }}
                            />
                            {/* Fade-Out Corner Handle */}
                            <div
                              data-fade-handle="out"
                              data-testid={`fade-out-handle-${clip.id}`}
                              title={`Fade Out: ${clip.fadeOutMs ?? 0}ms (drag left)`}
                              onPointerDown={(e) => {
                                if (!onSetClipAudioFade || track.locked) return;
                                e.stopPropagation();
                                e.preventDefault();
                                const startX = e.clientX;
                                const startFade = clip.fadeOutMs ?? 0;
                                const clipRect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
                                const onMove = (ev: PointerEvent) => {
                                  const dx = startX - ev.clientX;
                                  const deltaMs = clipRect.width > 0 ? (dx / clipRect.width) * clip.durationMs : 0;
                                  onSetClipAudioFade(track.id, clip.id, {
                                    fadeOutMs: Math.max(0, Math.round(startFade + deltaMs)),
                                  });
                                };
                                const onUp = () => {
                                  window.removeEventListener('pointermove', onMove);
                                  window.removeEventListener('pointerup', onUp);
                                };
                                window.addEventListener('pointermove', onMove);
                                window.addEventListener('pointerup', onUp);
                              }}
                              style={{
                                position: 'absolute',
                                top: 1,
                                right: `calc(${fadeOutPct}% + 2px)`,
                                width: 9,
                                height: 9,
                                borderRadius: 2,
                                background: '#34d399',
                                border: '1px solid #09090b',
                                cursor: 'ew-resize',
                                zIndex: 7,
                              }}
                            />
                          </>
                        )}
                        {/* Real Audio Waveform rendered strictly inside actual audio clips */}
                        {track.kind === 'audio' && hasAudio && waveform.peaks.length > 0 && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              opacity: 0.55,
                              pointerEvents: 'none',
                              overflow: 'hidden',
                            }}
                          >
                            <WaveformCanvas
                              waveform={waveform}
                              playheadFraction={playheadFraction}
                              height={Math.max(24, rowHeight - 6)}
                              color={track.id === 'A1' ? '#22c55e' : '#38bdf8'}
                            />
                          </div>
                        )}

                        {/* Filmstrip Thumbnails Strip for V1 Video Clips */}
                        {track.id === 'V1' && clip.thumbnails && clip.thumbnails.length > 0 && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'flex',
                              pointerEvents: 'none',
                              opacity: 0.78,
                            }}
                          >
                            {clip.thumbnails.map((src, tIdx) => (
                              <img
                                key={tIdx}
                                src={src}
                                alt=""
                                crossOrigin="anonymous"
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
                            width: activeTool === 'trim' ? 10 : 7,
                            cursor: 'ew-resize',
                            borderTopLeftRadius: 5,
                            borderBottomLeftRadius: 5,
                            background:
                              isSelected || activeTool === 'trim'
                                ? 'rgba(96, 165, 250, 0.42)'
                                : 'transparent',
                            zIndex: 6,
                          }}
                        />

                        {/* Clip Label + Linked Badge + Grab Indicator */}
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
                          {clip.linkedGroupId && (
                            <span
                              title="Linked video & audio clip"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '1px 3px',
                                borderRadius: 3,
                                background: 'rgba(37, 99, 235, 0.35)',
                                border: '1px solid rgba(96, 165, 250, 0.45)',
                                color: '#bfdbfe',
                                flexShrink: 0,
                              }}
                            >
                              <Link2 size={9} />
                            </span>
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
                          {isExtended && (
                            <span
                              style={{
                                fontSize: 9,
                                padding: '0 4px',
                                borderRadius: 3,
                                background: 'rgba(9, 9, 11, 0.72)',
                                border: '1px solid rgba(148, 163, 184, 0.35)',
                                color: '#a1a1aa',
                                flexShrink: 0,
                              }}
                            >
                              {track.kind === 'audio' ? 'Loop' : 'Hold'}
                            </span>
                          )}
                          {((clip.speed !== undefined && clip.speed !== 1) || clip.reversed) && (
                            <span
                              data-testid={`clip-speed-badge-${clip.id}`}
                              className="cutv2-mono"
                              style={{
                                fontSize: 9,
                                padding: '0 4px',
                                borderRadius: 3,
                                background: 'rgba(59, 130, 246, 0.28)',
                                border: '1px solid rgba(96, 165, 250, 0.5)',
                                color: '#bfdbfe',
                                flexShrink: 0,
                              }}
                            >
                              {clip.speed ?? 1}x{clip.reversed ? ' REV' : ''}
                            </span>
                          )}
                          {clip.freezeFrameMs !== undefined && (
                            <span
                              data-testid={`clip-freeze-badge-${clip.id}`}
                              style={{
                                fontSize: 9,
                                padding: '0 4px',
                                borderRadius: 3,
                                background: 'rgba(6, 182, 212, 0.26)',
                                border: '1px solid rgba(34, 211, 238, 0.55)',
                                color: '#cffafe',
                                flexShrink: 0,
                              }}
                            >
                              FREEZE
                            </span>
                          )}
                          {clip.transitionIn && (
                            <span
                              data-testid={`clip-trans-in-${clip.id}`}
                              title={`Transition In: ${clip.transitionIn.label} (${clip.transitionIn.durationMs}ms)`}
                              style={{
                                fontSize: 8.5,
                                padding: '0 4px',
                                borderRadius: 3,
                                background: 'rgba(168, 85, 247, 0.3)',
                                border: '1px solid rgba(192, 132, 252, 0.55)',
                                color: '#f3e8ff',
                                flexShrink: 0,
                              }}
                            >
                              ◧ {clip.transitionIn.label}
                            </span>
                          )}
                          {clip.transitionOut && (
                            <span
                              data-testid={`clip-trans-out-${clip.id}`}
                              title={`Transition Out: ${clip.transitionOut.label} (${clip.transitionOut.durationMs}ms)`}
                              style={{
                                fontSize: 8.5,
                                padding: '0 4px',
                                borderRadius: 3,
                                background: 'rgba(168, 85, 247, 0.3)',
                                border: '1px solid rgba(192, 132, 252, 0.55)',
                                color: '#f3e8ff',
                                flexShrink: 0,
                              }}
                            >
                              {clip.transitionOut.label} ◨
                            </span>
                          )}
                          {isBeingSlipped && dragState && (
                            <span
                              className="cutv2-mono"
                              style={{
                                fontSize: 9.5,
                                padding: '1px 5px',
                                borderRadius: 3,
                                background: '#09090b',
                                border: '1px solid #3b82f6',
                                color: '#93c5fd',
                                flexShrink: 0,
                              }}
                            >
                              Slip {formatOffsetTimecode(dragState.deltaMs, fps)}
                            </span>
                          )}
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
                                  clip.startMs + 250,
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

                        {/* Right Edge Trim / Extend Handle */}
                        <div
                          data-trim-handle="right"
                          title="Drag to trim or extend clip end"
                          onPointerDown={(e) => beginClipDrag(e, 'trim-right', track, clip)}
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: 0,
                            bottom: 0,
                            width: activeTool === 'trim' ? 10 : 7,
                            cursor: 'ew-resize',
                            borderTopRightRadius: 5,
                            borderBottomRightRadius: 5,
                            background:
                              isSelected || activeTool === 'trim'
                                ? 'rgba(96, 165, 250, 0.42)'
                                : 'transparent',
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
                          left: `${timelineSpanMs > 0 ? (dragState.previewStartMs / timelineSpanMs) * 100 : 0}%`,
                          width: `${timelineSpanMs > 0 ? Math.max(4, (dragState.previewDurationMs / timelineSpanMs) * 100) : 10}%`,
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
                        timelineSpanMs > 0
                          ? Math.min(100, Math.max(0, (kf.timeMs / timelineSpanMs) * 100))
                          : 0;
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
            {dragState && dragState.snappedTo !== null && timelineSpanMs > 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${(dragState.snappedTo / timelineSpanMs) * 100}%`,
                  width: 1,
                  background: '#facc15',
                  pointerEvents: 'none',
                  zIndex: 6,
                }}
              />
            )}

            {/* HTML5 Drag-and-Drop Vertical Drop-Time Indicator */}
            {dropIndicator && timelineSpanMs > 0 && (
              <div
                data-testid="timeline-drop-indicator"
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${Math.min(100, Math.max(0, (dropIndicator.timeMs / timelineSpanMs) * 100))}%`,
                  width: 2,
                  background: '#60a5fa',
                  pointerEvents: 'none',
                  zIndex: 11,
                }}
              >
                <span
                  className="cutv2-mono"
                  style={{
                    position: 'absolute',
                    top: 2,
                    left: 6,
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: '#09090b',
                    border: '1px solid #3b82f6',
                    color: '#bfdbfe',
                    fontSize: 9.5,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Drop @ {formatRulerTick(dropIndicator.timeMs, fps)}
                </span>
              </div>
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

            {/* Rubber-Band Marquee Selection Box */}
            {marquee && (
              <div
                data-testid="timeline-marquee-box"
                style={{
                  position: 'absolute',
                  left: Math.min(marquee.startX, marquee.curX),
                  top: Math.min(marquee.startY, marquee.curY),
                  width: Math.abs(marquee.curX - marquee.startX),
                  height: Math.abs(marquee.curY - marquee.startY),
                  border: '1px solid #60a5fa',
                  background: 'rgba(59, 130, 246, 0.18)',
                  pointerEvents: 'none',
                  zIndex: 12,
                }}
              />
            )}
          </div>
        </div>
      </div>
        </div>
        {rightSlot}
      </div>

      {/* Right-Click Clip Context Menu (Copy/Paste Attributes, Nest/Compound, Freeze Frame, Ripple Delete) */}
      {clipContextMenu && (
        <div
          data-testid="clip-context-menu"
          role="menu"
          style={{
            position: 'fixed',
            left: Math.min(clipContextMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 210),
            top: Math.min(clipContextMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 180),
            width: 196,
            background: '#141417',
            border: '1px solid #3f3f46',
            borderRadius: 8,
            padding: 5,
            boxShadow: '0 14px 36px rgba(0,0,0,0.72)',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            zIndex: 80,
          }}
          onMouseLeave={() => setClipContextMenu(null)}
        >
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-copy-attributes"
            onClick={() => {
              onCopyClipAttributes?.(clipContextMenu.trackId, clipContextMenu.clipId);
              setClipContextMenu(null);
            }}
            style={{
              padding: '6px 8px',
              borderRadius: 5,
              border: 'none',
              background: 'transparent',
              color: '#e4e4e7',
              fontSize: 11.5,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            Copy Attributes
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-paste-attributes"
            disabled={!hasCopiedAttributes}
            onClick={() => {
              onPasteClipAttributes?.();
              setClipContextMenu(null);
            }}
            style={{
              padding: '6px 8px',
              borderRadius: 5,
              border: 'none',
              background: 'transparent',
              color: hasCopiedAttributes ? '#e4e4e7' : '#52525b',
              fontSize: 11.5,
              textAlign: 'left',
              cursor: hasCopiedAttributes ? 'pointer' : 'not-allowed',
            }}
          >
            Paste Attributes
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-nest-clips"
            disabled={effectiveSelectedSet.size < 2}
            onClick={() => {
              onNestSelectedClips?.();
              setClipContextMenu(null);
            }}
            style={{
              padding: '6px 8px',
              borderRadius: 5,
              border: 'none',
              background: 'transparent',
              color: effectiveSelectedSet.size >= 2 ? '#67e8f9' : '#52525b',
              fontSize: 11.5,
              fontWeight: effectiveSelectedSet.size >= 2 ? 600 : 400,
              textAlign: 'left',
              cursor: effectiveSelectedSet.size >= 2 ? 'pointer' : 'not-allowed',
            }}
          >
            Nest / Compound Clip ({effectiveSelectedSet.size})
          </button>
          <div style={{ height: 1, background: '#27272a', margin: '2px 4px' }} />
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-freeze-frame"
            onClick={() => {
              onFreezeFrameSelected?.();
              setClipContextMenu(null);
            }}
            style={{
              padding: '6px 8px',
              borderRadius: 5,
              border: 'none',
              background: 'transparent',
              color: '#e4e4e7',
              fontSize: 11.5,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            Freeze Frame (2s Hold)
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-ripple-delete"
            onClick={() => {
              onRippleDeleteSelected?.();
              setClipContextMenu(null);
            }}
            style={{
              padding: '6px 8px',
              borderRadius: 5,
              border: 'none',
              background: 'transparent',
              color: '#fca5a5',
              fontSize: 11.5,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            Ripple Delete
          </button>
        </div>
      )}
    </section>
  );
}
