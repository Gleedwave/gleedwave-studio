import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ChevronLeft,
  PanelLeft,
  Undo2,
  Redo2,
  Save,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize2,
  Minimize2,
  Image as ImageIcon,
  Layers,
  Subtitles,
  Music,
  Volume2,
  Search,
  Plus,
  Star,
  X,
  LayoutTemplate,
  Sparkles,
  Gauge,
  Scissors,
  Maximize,
  Palette,
  SplitSquareHorizontal,
  Crop,
  RotateCw,
  ZoomIn,
  FlipHorizontal2,
  RefreshCw,
  Trash2,
  ArrowLeftRight,
} from 'lucide-react';
import { RESOLVE_LUT_CATALOG, type ResolveLutPreset } from './libraryCatalog';
import { STOCK_4K_CLIPS, type Stock4kClip } from './stock4kCatalog';
import { BUILTIN_SFX_PRESETS, type BuiltinSfxId } from './sfxGenerator';
import {
  DEFAULT_TRANSFORM,
  OVERLAY_ELEMENT_PRESETS,
  clipKey,
  type AspectRatioPreset,
  type AudioClip,
  type MediaAsset,
  type OverlayClip,
  type ReframeMode,
  type TextClip,
  type TrackId,
  type VideoClip,
} from './types';
import type { TitlePresetItem } from './VnMediaLibrary';
import './cutResponsive.css';

export type ResponsiveMediaTab = 'photo' | 'materials' | 'subtitle' | 'music' | 'soundfx';
type SubFilterId = 'upload' | 'favorited' | 'default' | 'stickers' | 'effects' | 'new-library';
type SheetSnap = 'closed' | 'half' | 'expanded';
type BottomToolId =
  | 'template'
  | 'filter'
  | 'speed'
  | 'trim'
  | 'fit'
  | 'volume'
  | 'background'
  | 'split'
  | 'crop'
  | 'rotate'
  | 'zoom'
  | 'flip'
  | 'replace'
  | 'delete';

interface MediaCardItem {
  id: string;
  label: string;
  durationSec: number;
  targetTrack: TrackId;
  thumbUrl?: string;
  badgeText?: string;
  category: ResponsiveMediaTab;
  subTag: 'default' | 'stickers' | 'effects';
  onAdd: (atTime?: number) => void;
}

interface ActiveDragState {
  item: MediaCardItem;
  clientX: number;
  clientY: number;
  overCancel: boolean;
  dropTime: number | null;
  dropTrack: TrackId | null;
}

export interface ResponsiveCutWorkspaceProps {
  isMobile: boolean;
  projectName: string;
  hasUnsavedChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNavigateBack: () => void;
  onSaveProject: () => void;
  onOpenExportModal: () => void;
  aspectRatio: AspectRatioPreset;
  onChangeAspectRatio: (ratio: AspectRatioPreset) => void;
  reframeMode: ReframeMode;
  onToggleReframeMode: () => void;
  viewerNode: ReactNode;
  playhead: number;
  totalDuration: number;
  shuttleRate: number;
  zoom: number;
  onSetZoom: (z: number) => void;
  onSetPlayhead: (t: number) => void;
  onTogglePlay: () => void;
  onPrevCut: () => void;
  onNextCut: () => void;
  mediaBin: MediaAsset[];
  mediaBinById: Map<string, MediaAsset>;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  activeV1Clip: VideoClip | null;
  selectedKeys: string[];
  onSelectKeys: (keys: string[]) => void;
  onTriggerImport: () => void;
  onOpenStockPhotos: () => void;
  onAddStockClip: (clip: Stock4kClip) => void;
  onAddAssetToTimeline: (asset: MediaAsset, track: TrackId, atTime?: number) => void;
  onAddTitlePreset: (clip: TitlePresetItem['clip'], atTime?: number) => void;
  onAddOverlayPreset: (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number], atTime?: number) => void;
  onGenerateSfx: (sfxId: BuiltinSfxId) => void;
  onApplyLutPreset: (lut: ResolveLutPreset) => void;
  onPatchV1: (clipId: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void;
  onCycleCutTransition: (clipId: string) => void;
  onSplitAtTime: (time: number) => void;
  onDeleteSelected: () => void;
  onStartClipEditHistory: () => void;
  onUpdateClipTiming: (
    track: 'V1' | 'V2' | 'A1' | 'A2',
    clipId: string,
    patch: { start?: number; duration?: number; sourceStart?: number },
  ) => void;
  onFinishClipDrag: (track: 'V1' | 'V2' | 'A1' | 'A2', moved: boolean) => void;
  titlePresets: TitlePresetItem[];
}

function fmtMMSScc(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const cs = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function fmtBadgeDur(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const ASPECT_OPTIONS: AspectRatioPreset[] = ['16:9', '9:16', '1:1', '4:5', '21:9'];
const BG_SWATCHES = ['#000000', '#0b0d12', '#1e293b', '#1d4ed8', '#7c3aed', '#0f766e', '#ffffff'];

export function ResponsiveCutWorkspace({
  isMobile,
  hasUnsavedChanges,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNavigateBack,
  onSaveProject,
  onOpenExportModal,
  aspectRatio,
  onChangeAspectRatio,
  reframeMode,
  onToggleReframeMode,
  viewerNode,
  playhead,
  totalDuration,
  shuttleRate,
  zoom,
  onSetZoom,
  onSetPlayhead,
  onTogglePlay,
  onPrevCut,
  onNextCut,
  mediaBin,
  mediaBinById,
  v1Clips,
  v2Clips,
  a1Clips,
  a2Clips,
  t1Clips,
  o1Clips,
  activeV1Clip,
  selectedKeys,
  onSelectKeys,
  onTriggerImport,
  onOpenStockPhotos,
  onAddStockClip,
  onAddAssetToTimeline,
  onAddTitlePreset,
  onAddOverlayPreset,
  onGenerateSfx,
  onApplyLutPreset,
  onPatchV1,
  onCycleCutTransition,
  onSplitAtTime,
  onDeleteSelected,
  onStartClipEditHistory,
  onUpdateClipTiming,
  onFinishClipDrag,
  titlePresets,
}: ResponsiveCutWorkspaceProps) {
  const [tabletSidebarOpen, setTabletSidebarOpen] = useState(true);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('closed');
  const [sheetDragHeight, setSheetDragHeight] = useState<number | null>(null);
  const [mediaTab, setMediaTab] = useState<ResponsiveMediaTab>('materials');
  const [subFilter, setSubFilter] = useState<SubFilterId>('default');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [customLibraries, setCustomLibraries] = useState<string[]>([]);
  const [activeTool, setActiveTool] = useState<BottomToolId | null>(null);
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [canvasBgColor, setCanvasBgColor] = useState('#07090d');
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);

  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineWrapRef = useRef<HTMLDivElement | null>(null);
  const sheetListRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const pinchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchInitialRef = useRef<{ dist: number; zoom: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  // Target clip for contextual tools
  const targetV1 = useMemo(() => {
    const sel = selectedKeys.find((k) => k.startsWith('V1:'));
    if (sel) {
      const id = sel.slice(3);
      const found = v1Clips.find((c) => c.id === id);
      if (found) return found;
    }
    return activeV1Clip ?? v1Clips[0] ?? null;
  }, [selectedKeys, v1Clips, activeV1Clip]);

  // Auto-expand mobile sheet when virtual keyboard opens while search is focused
  useEffect(() => {
    if (!isMobile || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onResize = () => {
      if (sheetSnap === 'half' && vv.height < window.innerHeight * 0.78) {
        setSheetSnap('expanded');
      }
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, [isMobile, sheetSnap]);

  // Safe back navigation
  const handleBack = useCallback(() => {
    if (hasUnsavedChanges) {
      const ok = window.confirm('You have unsaved timeline edits. Return to Gleedwave Studio Home?');
      if (!ok) return;
    }
    onNavigateBack();
  }, [hasUnsavedChanges, onNavigateBack]);

  // Build media cards for the active tab
  const mediaCards = useMemo<MediaCardItem[]>(() => {
    const list: MediaCardItem[] = [];

    if (mediaTab === 'photo') {
      mediaBin
        .filter((a) => a.kind === 'image')
        .forEach((asset) => {
          list.push({
            id: `asset-${asset.id}`,
            label: asset.name,
            durationSec: asset.duration || 4,
            targetTrack: 'V1',
            thumbUrl: asset.url,
            category: 'photo',
            subTag: 'default',
            onAdd: (t) => onAddAssetToTimeline(asset, 'V1', t),
          });
        });
      // Also include stock clips as visual stills/clips if photo bin is empty
      STOCK_4K_CLIPS.slice(0, 6).forEach((clip) => {
        list.push({
          id: `photo-stock-${clip.id}`,
          label: clip.title,
          durationSec: clip.duration || 5,
          targetTrack: 'V1',
          thumbUrl: clip.posterUrl,
          category: 'photo',
          subTag: 'default',
          onAdd: () => onAddStockClip(clip),
        });
      });
    } else if (mediaTab === 'materials') {
      mediaBin
        .filter((a) => a.kind === 'video')
        .forEach((asset) => {
          list.push({
            id: `vid-${asset.id}`,
            label: asset.name,
            durationSec: asset.duration || 6,
            targetTrack: 'V1',
            thumbUrl: asset.thumbnails?.[0],
            category: 'materials',
            subTag: 'default',
            onAdd: (t) => onAddAssetToTimeline(asset, 'V1', t),
          });
        });
      STOCK_4K_CLIPS.forEach((clip) => {
        list.push({
          id: `stock-${clip.id}`,
          label: clip.title,
          durationSec: clip.duration || 6,
          targetTrack: 'V1',
          thumbUrl: clip.posterUrl,
          category: 'materials',
          subTag: 'default',
          onAdd: () => onAddStockClip(clip),
        });
      });
      OVERLAY_ELEMENT_PRESETS.forEach((ov, idx) => {
        const isFx = ov.kind === 'effect' || ov.kind === 'cinema-bars';
        list.push({
          id: `ov-${ov.kind}-${idx}`,
          label: ov.label,
          durationSec: ov.duration || 3,
          targetTrack: 'O1',
          badgeText: isFx ? 'FX' : 'Sticker',
          category: 'materials',
          subTag: isFx ? 'effects' : 'stickers',
          onAdd: (t) => onAddOverlayPreset(ov, t),
        });
      });
    } else if (mediaTab === 'subtitle') {
      titlePresets.forEach((preset) => {
        list.push({
          id: `title-${preset.id}`,
          label: preset.label,
          durationSec: preset.clip.duration,
          targetTrack: 'T1',
          badgeText: 'Text',
          category: 'subtitle',
          subTag: 'default',
          onAdd: (t) => onAddTitlePreset(preset.clip, t),
        });
      });
    } else if (mediaTab === 'music') {
      mediaBin
        .filter((a) => a.kind === 'audio')
        .forEach((asset) => {
          list.push({
            id: `aud-${asset.id}`,
            label: asset.name,
            durationSec: asset.duration || 10,
            targetTrack: 'A1',
            badgeText: 'Audio',
            category: 'music',
            subTag: 'default',
            onAdd: (t) => onAddAssetToTimeline(asset, 'A1', t),
          });
        });
      BUILTIN_SFX_PRESETS.slice(0, 4).forEach((sfx) => {
        list.push({
          id: `music-${sfx.id}`,
          label: sfx.name,
          durationSec: sfx.duration,
          targetTrack: 'A1',
          badgeText: 'Beat',
          category: 'music',
          subTag: 'default',
          onAdd: () => onGenerateSfx(sfx.id),
        });
      });
    } else if (mediaTab === 'soundfx') {
      BUILTIN_SFX_PRESETS.forEach((sfx) => {
        list.push({
          id: `sfx-${sfx.id}`,
          label: sfx.name,
          durationSec: sfx.duration,
          targetTrack: 'A1',
          badgeText: 'SFX',
          category: 'soundfx',
          subTag: 'effects',
          onAdd: () => onGenerateSfx(sfx.id),
        });
      });
    }

    const q = searchQuery.trim().toLowerCase();
    return list.filter((item) => {
      if (subFilter === 'favorited' && !favorites.includes(item.id)) return false;
      if (subFilter === 'stickers' && item.subTag !== 'stickers') return false;
      if (subFilter === 'effects' && item.subTag !== 'effects') return false;
      if (q && !item.label.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [
    mediaTab,
    mediaBin,
    titlePresets,
    subFilter,
    favorites,
    searchQuery,
    onAddAssetToTimeline,
    onAddStockClip,
    onAddOverlayPreset,
    onAddTitlePreset,
    onGenerateSfx,
  ]);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  // Timeline geometry
  const pxPerSec = Math.max(24, Math.min(180, zoom));
  const timelineDuration = Math.max(totalDuration + 6, 30);
  const timelineCanvasWidth = Math.max(760, Math.ceil(timelineDuration * pxPerSec));

  const rulerTicks = useMemo(() => {
    const step = pxPerSec >= 80 ? 1 : pxPerSec >= 45 ? 2 : 5;
    const ticks: number[] = [];
    for (let t = 0; t <= timelineDuration; t += step) ticks.push(t);
    return ticks;
  }, [pxPerSec, timelineDuration]);

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const scroller = timelineScrollRef.current;
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      const x = clientX - rect.left + scroller.scrollLeft;
      const nextTime = Math.max(0, Math.min(timelineDuration, x / pxPerSec));
      onSetPlayhead(nextTime);
    },
    [pxPerSec, timelineDuration, onSetPlayhead],
  );

  // Two-finger pinch-to-zoom on timeline scroll area
  const handleTimelinePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    pinchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchPointersRef.current.size === 2) {
      const pts = Array.from(pinchPointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchInitialRef.current = { dist: Math.max(10, dist), zoom };
    }
  };

  const handleTimelinePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pinchPointersRef.current.has(e.pointerId)) return;
    pinchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchPointersRef.current.size === 2 && pinchInitialRef.current) {
      const pts = Array.from(pinchPointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const scale = dist / pinchInitialRef.current.dist;
      const nextZoom = Math.max(24, Math.min(180, Math.round(pinchInitialRef.current.zoom * scale)));
      onSetZoom(nextZoom);
    }
  };

  const handleTimelinePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pinchPointersRef.current.delete(e.pointerId);
    if (pinchPointersRef.current.size < 2) {
      pinchInitialRef.current = null;
    }
  };

  // Trim handle pointer drag for V1 clips
  const startTrimDrag = (
    e: ReactPointerEvent<HTMLDivElement>,
    clip: VideoClip,
    edge: 'left' | 'right',
  ) => {
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const origStart = clip.start;
    const origDur = clip.duration;
    const origSourceStart = clip.sourceStart;
    let moved = false;
    onStartClipEditHistory();

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 2) moved = true;
      const dt = dx / pxPerSec;
      if (edge === 'right') {
        const nextDur = Math.max(0.5, origDur + dt);
        onUpdateClipTiming('V1', clip.id, { duration: nextDur });
      } else {
        const clampedDt = Math.max(-origStart, Math.min(origDur - 0.5, dt));
        onUpdateClipTiming('V1', clip.id, {
          start: Math.max(0, origStart + clampedDt),
          duration: Math.max(0.5, origDur - clampedDt),
          sourceStart: Math.max(0, origSourceStart + clampedDt),
        });
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onFinishClipDrag('V1', moved);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Pointer Events + setPointerCapture Drag-to-Timeline (180ms long-press pickup)
  const handleCardPointerDown = (e: ReactPointerEvent<HTMLDivElement>, item: MediaCardItem) => {
    // Ignore clicks on favorite or quick-add buttons
    const el = e.target as HTMLElement;
    if (el.closest('button')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const captureEl = e.currentTarget;
    let dragStarted = false;

    const clearTimer = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    const computeDropTarget = (cx: number, cy: number) => {
      const sheetRect = sheetRef.current?.getBoundingClientRect();
      const overSheet = Boolean(
        isMobile && sheetRect && cy >= window.innerHeight * 0.86,
      );
      const tlRect = timelineWrapRef.current?.getBoundingClientRect();
      const scroller = timelineScrollRef.current;
      let dropTime: number | null = null;
      let dropTrack: TrackId | null = null;

      if (!overSheet && tlRect && scroller && cy >= tlRect.top - 24 && cy <= tlRect.bottom + 24) {
        const sRect = scroller.getBoundingClientRect();
        const rawTime = Math.max(0, (cx - sRect.left + scroller.scrollLeft) / pxPerSec);
        // Snap to 0.25s grid
        dropTime = Math.round(rawTime * 4) / 4;
        dropTrack = item.targetTrack;
      }
      return { overCancel: overSheet || dropTime === null, dropTime, dropTrack };
    };

    longPressTimerRef.current = window.setTimeout(() => {
      dragStarted = true;
      try {
        captureEl.setPointerCapture(pointerId);
      } catch {
        // Ignore if pointer already released
      }
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore haptic errors
        }
      }
      const targetInfo = computeDropTarget(startX, startY);
      setActiveDrag({
        item,
        clientX: startX,
        clientY: startY,
        ...targetInfo,
      });
    }, 180);

    const onMove = (ev: PointerEvent) => {
      if (!dragStarted) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
          clearTimer();
          cleanup();
        }
        return;
      }
      const targetInfo = computeDropTarget(ev.clientX, ev.clientY);
      setActiveDrag({
        item,
        clientX: ev.clientX,
        clientY: ev.clientY,
        ...targetInfo,
      });
    };

    const onUp = (ev: PointerEvent) => {
      clearTimer();
      cleanup();
      if (dragStarted) {
        const targetInfo = computeDropTarget(ev.clientX, ev.clientY);
        setActiveDrag(null);
        if (!targetInfo.overCancel && targetInfo.dropTime !== null) {
          item.onAdd(targetInfo.dropTime);
          if (isMobile) setSheetSnap('closed');
        }
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Mobile Bottom Sheet vertical drag (only from handle OR when inner list scrollTop === 0)
  const startSheetDrag = (e: ReactPointerEvent<HTMLDivElement>, fromHandle: boolean) => {
    if (!isMobile || activeDrag) return;
    if (!fromHandle && (sheetListRef.current?.scrollTop ?? 0) > 0) return;

    const startY = e.clientY;
    const vh = window.innerHeight || 812;
    const currentPct = sheetSnap === 'expanded' ? 88 : sheetSnap === 'half' ? 52 : 0;
    const startH = (currentPct / 100) * vh;
    let dragging = fromHandle;

    const onMove = (ev: PointerEvent) => {
      const dy = ev.clientY - startY;
      if (!dragging) {
        // From list content: only hijack drag if pulling downward while scrollTop === 0
        if (dy > 8 && (sheetListRef.current?.scrollTop ?? 0) === 0) {
          dragging = true;
        } else {
          return;
        }
      }
      const nextH = Math.max(0, Math.min(vh * 0.92, startH - dy));
      setSheetDragHeight(nextH);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!dragging) return;
      const dy = ev.clientY - startY;
      const finalPct = ((startH - dy) / vh) * 100;
      setSheetDragHeight(null);
      if (finalPct >= 70) {
        setSheetSnap('expanded');
      } else if (finalPct >= 26) {
        setSheetSnap('half');
      } else {
        setSheetSnap('closed');
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Bottom tool actions
  const handleBottomToolClick = (id: BottomToolId) => {
    if (id === 'split') {
      onSplitAtTime(playhead);
      return;
    }
    if (id === 'delete') {
      onDeleteSelected();
      return;
    }
    if (id === 'fit') {
      onToggleReframeMode();
      return;
    }
    if (id === 'rotate' && targetV1) {
      const nextRot = ((targetV1.transform?.rotation ?? 0) + 90) % 360;
      onPatchV1(targetV1.id, {
        transform: { ...(targetV1.transform ?? DEFAULT_TRANSFORM), rotation: nextRot },
      });
      return;
    }
    if (id === 'flip' && targetV1) {
      const existing = targetV1.effects ?? [];
      const hasFlip = existing.some((fx) => fx.id === 'mirror-flip' && fx.enabled);
      const nextEffects = hasFlip
        ? existing.filter((fx) => fx.id !== 'mirror-flip')
        : [...existing, { id: 'mirror-flip' as const, enabled: true, intensity: 100 }];
      onPatchV1(targetV1.id, { effects: nextEffects });
      return;
    }
    if (id === 'replace') {
      onTriggerImport();
      return;
    }
    setActiveTool((prev) => (prev === id ? null : id));
  };

  const bottomTools: { id: BottomToolId; label: string; icon: ReactNode; danger?: boolean }[] = [
    { id: 'template', label: 'Template', icon: <LayoutTemplate size={16} /> },
    { id: 'filter', label: 'Filter', icon: <Sparkles size={16} /> },
    { id: 'speed', label: 'Speed', icon: <Gauge size={16} /> },
    { id: 'trim', label: 'Trim', icon: <Scissors size={16} /> },
    { id: 'fit', label: reframeMode === 'fill' ? 'Fill' : 'Fit', icon: <Maximize size={16} /> },
    { id: 'volume', label: 'Volume', icon: <Volume2 size={16} /> },
    { id: 'background', label: 'Background', icon: <Palette size={16} /> },
    { id: 'split', label: 'Split', icon: <SplitSquareHorizontal size={16} /> },
    { id: 'crop', label: 'Crop', icon: <Crop size={16} /> },
    { id: 'rotate', label: 'Rotate', icon: <RotateCw size={16} /> },
    { id: 'zoom', label: 'Zoom', icon: <ZoomIn size={16} /> },
    { id: 'flip', label: 'Flip', icon: <FlipHorizontal2 size={16} /> },
    { id: 'replace', label: 'Replace', icon: <RefreshCw size={16} /> },
    { id: 'delete', label: 'Delete', icon: <Trash2 size={16} />, danger: true },
  ];

  // Shared Media Browser content (used in Tablet Sidebar & Mobile Bottom Sheet)
  const renderMediaBrowserContent = () => (
    <>
      <div className="cut-resp-media-tabs" role="tablist" aria-label="Media Browser Categories">
        {(
          [
            ['photo', 'Photo', <ImageIcon key="i" size={15} />],
            ['materials', 'Materials', <Layers key="m" size={15} />],
            ['subtitle', 'Subtitle', <Subtitles key="s" size={15} />],
            ['music', 'Music', <Music key="mu" size={15} />],
            ['soundfx', 'SoundFX', <Volume2 key="fx" size={15} />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            id={`cut-resp-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={mediaTab === id}
            className={`cut-resp-media-tab ${mediaTab === id ? 'active' : ''}`}
            onClick={() => setMediaTab(id)}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="cut-resp-media-search-wrap">
        <div className="cut-resp-search-box">
          <Search size={13} />
          <input
            id="cut-resp-media-search"
            type="search"
            className="cut-resp-search-input"
            placeholder={`Search ${mediaTab}...`}
            value={searchQuery}
            onFocus={() => {
              if (isMobile && sheetSnap === 'half') setSheetSnap('expanded');
            }}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              style={{ border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="cut-resp-subfilters" role="toolbar" aria-label="Media Sub-filters">
          <button
            type="button"
            className="cut-resp-subfilter-pill"
            onClick={() => (mediaTab === 'photo' ? onOpenStockPhotos() : onTriggerImport())}
          >
            Upload / +
          </button>
          {(
            [
              ['favorited', 'Favorited'],
              ['default', 'Default'],
              ['stickers', 'Stickers'],
              ['effects', 'Effects'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`cut-resp-subfilter-pill ${subFilter === id ? 'active' : ''}`}
              onClick={() => setSubFilter(id)}
            >
              {label}
            </button>
          ))}
          {customLibraries.map((lib) => (
            <button key={lib} type="button" className="cut-resp-subfilter-pill">
              {lib}
            </button>
          ))}
          <button
            type="button"
            className="cut-resp-subfilter-pill"
            onClick={() => {
              const name = window.prompt('New Library Name:', `Folder ${customLibraries.length + 1}`);
              if (name?.trim()) setCustomLibraries((prev) => [...prev, name.trim()]);
            }}
          >
            + New Library
          </button>
        </div>
      </div>

      <div
        ref={sheetListRef}
        className="cut-resp-media-list"
        onPointerDown={(e) => startSheetDrag(e, false)}
      >
        <div className="cut-resp-media-grid">
          {mediaCards.map((item) => {
            const isFav = favorites.includes(item.id);
            return (
              <div
                key={item.id}
                className="cut-resp-media-card"
                data-media-id={item.id}
                onPointerDown={(e) => handleCardPointerDown(e, item)}
              >
                {item.thumbUrl ? (
                  <img
                    src={item.thumbUrl}
                    alt={item.label}
                    className="cut-resp-media-thumb"
                    loading="lazy"
                    draggable={false}
                  />
                ) : (
                  <div className="cut-resp-media-placeholder">
                    <span style={{ opacity: 0.75, fontSize: 9, textTransform: 'uppercase' }}>
                      {item.badgeText || item.category}
                    </span>
                    <span>{item.label}</span>
                  </div>
                )}

                <span className="cut-resp-duration-badge cut-resp-mono">
                  {fmtBadgeDur(item.durationSec)}
                </span>

                <button
                  type="button"
                  className={`cut-resp-card-fav-btn ${isFav ? 'active' : ''}`}
                  aria-label={`Favorite ${item.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(item.id);
                  }}
                >
                  <Star size={11} fill={isFav ? 'currentColor' : 'none'} />
                </button>

                <button
                  type="button"
                  className="cut-resp-card-add-btn"
                  title="Add at Playhead"
                  aria-label={`Add ${item.label} at Playhead`}
                  onClick={(e) => {
                    e.stopPropagation();
                    item.onAdd(playhead);
                  }}
                >
                  <Plus size={13} />
                </button>
              </div>
            );
          })}
        </div>
        {mediaCards.length === 0 && (
          <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: '#7c859e' }}>
            No items match this filter. Tap &ldquo;Upload / +&rdquo; to import media.
          </div>
        )}
      </div>
    </>
  );

  const sheetHeightStyle = (() => {
    if (activeDrag) return '12%';
    if (sheetDragHeight !== null) return `${sheetDragHeight}px`;
    if (sheetSnap === 'expanded') return '88%';
    if (sheetSnap === 'half') return '52%';
    return '0px';
  })();

  const sortedV1 = useMemo(() => [...v1Clips].sort((a, b) => a.start - b.start), [v1Clips]);
  const audioClips = useMemo(() => [...a1Clips, ...a2Clips], [a1Clips, a2Clips]);

  return (
    <div
      id="cut-responsive-workspace"
      className={`cut-resp-root ${isMobile ? 'is-mobile' : 'is-tablet'} ${previewFullscreen ? 'is-fullscreen' : ''}`}
      data-cut-layout={isMobile ? 'mobile' : 'tablet'}
    >
      {previewFullscreen && (
        <button
          id="cut-resp-exit-fullscreen"
          type="button"
          className="cut-resp-fs-exit"
          onClick={() => setPreviewFullscreen(false)}
        >
          <Minimize2 size={14} />
          <span>Exit Full Screen</span>
        </button>
      )}

      {/* ── SLIM TOP BAR ──────────────────────────────────────────────────── */}
      <header className="cut-resp-topbar" aria-label="Gleedwave Cut Header">
        <div className="cut-resp-top-left">
          <button
            id="cut-resp-back-btn"
            type="button"
            className="cut-resp-icon-btn"
            title="Back to Studio Home"
            aria-label="Back to Studio Home"
            onClick={handleBack}
          >
            <ChevronLeft size={18} />
          </button>

          <button
            id="cut-resp-media-toggle"
            type="button"
            className={`cut-resp-icon-btn ${(isMobile ? sheetSnap !== 'closed' : tabletSidebarOpen) ? 'active' : ''}`}
            title="Toggle Media Browser"
            aria-label="Toggle Media Browser"
            onClick={() => {
              if (isMobile) {
                setSheetSnap((prev) => (prev === 'closed' ? 'half' : 'closed'));
              } else {
                setTabletSidebarOpen((v) => !v);
              }
            }}
          >
            <PanelLeft size={16} />
          </button>

          {!isMobile && (
            <>
              <button
                type="button"
                className="cut-resp-icon-btn"
                title="Undo"
                aria-label="Undo"
                disabled={!canUndo}
                onClick={onUndo}
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                className="cut-resp-icon-btn"
                title="Redo"
                aria-label="Redo"
                disabled={!canRedo}
                onClick={onRedo}
              >
                <Redo2 size={15} />
              </button>
            </>
          )}
        </div>

        <div className="cut-resp-top-center">
          <select
            id="cut-resp-aspect-select"
            aria-label="Aspect Ratio"
            className="cut-resp-aspect-select"
            value={aspectRatio}
            onChange={(e) => onChangeAspectRatio(e.target.value as AspectRatioPreset)}
          >
            {ASPECT_OPTIONS.map((ratio) => (
              <option key={ratio} value={ratio}>
                {ratio} ▾
              </option>
            ))}
          </select>
        </div>

        <div className="cut-resp-top-right">
          <button
            id="cut-resp-save-btn"
            type="button"
            className="cut-resp-save-btn"
            onClick={onSaveProject}
          >
            <Save size={13} />
            <span>{isMobile ? 'Save' : 'Save Project'}</span>
          </button>
          <button
            id="cut-resp-export-btn"
            type="button"
            className="cut-resp-export-btn"
            onClick={onOpenExportModal}
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* ── UPPER WORKSPACE (Tablet Split / Mobile Preview) ───────────────── */}
      <div className="cut-resp-upper">
        {!isMobile && tabletSidebarOpen && (
          <aside
            id="cut-resp-tablet-media-sidebar"
            className="cut-resp-tablet-sidebar"
            aria-label="Media Browser"
          >
            {renderMediaBrowserContent()}
          </aside>
        )}

        <section
          className="cut-resp-preview-wrap"
          style={{ background: canvasBgColor }}
          aria-label="Video Preview"
        >
          <div className="cut-resp-preview-stage">{viewerNode}</div>
          <button
            id="cut-resp-preview-fullscreen-btn"
            type="button"
            className="cut-resp-preview-fs-btn"
            title={previewFullscreen ? 'Exit Full Screen' : 'Full Screen Preview'}
            aria-label={previewFullscreen ? 'Exit Full Screen' : 'Full Screen Preview'}
            onClick={() => setPreviewFullscreen((v) => !v)}
          >
            {previewFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </section>
      </div>

      {/* ── COMPACT TRANSPORT BAR ─────────────────────────────────────────── */}
      <div className="cut-resp-transport" role="toolbar" aria-label="Playback Transport">
        <div className="cut-resp-timecode cut-resp-mono">
          <strong>{fmtMMSScc(playhead)}</strong> / {fmtMMSScc(totalDuration)}
        </div>

        <div className="cut-resp-transport-controls">
          <button
            type="button"
            className="cut-resp-icon-btn"
            aria-label="Previous Cut"
            onClick={onPrevCut}
          >
            <SkipBack size={14} />
          </button>
          <button
            id="cut-resp-play-btn"
            type="button"
            className="cut-resp-play-btn"
            aria-label={shuttleRate !== 0 ? 'Pause' : 'Play'}
            onClick={onTogglePlay}
          >
            {shuttleRate !== 0 ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button
            type="button"
            className="cut-resp-icon-btn"
            aria-label="Next Cut"
            onClick={onNextCut}
          >
            <SkipForward size={14} />
          </button>
        </div>

        <div className="cut-resp-transport-right">
          {isMobile && (
            <button
              type="button"
              className="cut-resp-icon-btn"
              aria-label="Undo"
              disabled={!canUndo}
              onClick={onUndo}
            >
              <Undo2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* ── COLOR-CODED MULTI-TRACK TIMELINE ──────────────────────────────── */}
      <section
        ref={timelineWrapRef}
        id="cut-resp-timeline"
        className="cut-resp-timeline-wrap"
        aria-label="Multi-track Timeline"
      >
        <div className="cut-resp-tl-body">
          <div className="cut-resp-tl-labels">
            <div className="cut-resp-tl-ruler-corner cut-resp-mono">TC</div>
            <div className="cut-resp-tl-label-cell text">T1</div>
            <div className="cut-resp-tl-label-cell overlay">FX</div>
            <div className="cut-resp-tl-label-cell video">V1</div>
            <div className="cut-resp-tl-label-cell audio">A1</div>
          </div>

          <div
            ref={timelineScrollRef}
            className="cut-resp-tl-scroll"
            onPointerDown={handleTimelinePointerDown}
            onPointerMove={handleTimelinePointerMove}
            onPointerUp={handleTimelinePointerUp}
            onPointerCancel={handleTimelinePointerUp}
          >
            <div className="cut-resp-tl-canvas" style={{ width: timelineCanvasWidth }}>
              {/* Time Ruler */}
              <div
                className="cut-resp-tl-ruler"
                onPointerDown={(e) => {
                  scrubFromClientX(e.clientX);
                  const onMove = (ev: PointerEvent) => scrubFromClientX(ev.clientX);
                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                }}
              >
                {rulerTicks.map((t) => (
                  <div
                    key={t}
                    className="cut-resp-tl-tick cut-resp-mono"
                    style={{ left: t * pxPerSec }}
                  >
                    {fmtBadgeDur(t)}
                  </div>
                ))}
              </div>

              {/* Teal Titles Lane (T1 / V2) */}
              <div
                className={`cut-resp-tl-lane text ${activeDrag?.dropTrack === 'T1' ? 'drop-highlight' : ''}`}
                data-track="T1"
              >
                {t1Clips.map((c) => (
                  <div
                    key={c.id}
                    className={`cut-resp-clip text ${selectedKeys.includes(clipKey('T1', c.id)) ? 'selected' : ''}`}
                    style={{ left: c.start * pxPerSec, width: Math.max(44, c.duration * pxPerSec) }}
                    onClick={() => onSelectKeys([clipKey('T1', c.id)])}
                  >
                    <div className="cut-resp-clip-inner">{c.text}</div>
                  </div>
                ))}
                {v2Clips.map((c) => (
                  <div
                    key={c.id}
                    className={`cut-resp-clip text ${selectedKeys.includes(clipKey('V2', c.id)) ? 'selected' : ''}`}
                    style={{ left: c.start * pxPerSec, width: Math.max(44, c.duration * pxPerSec) }}
                    onClick={() => onSelectKeys([clipKey('V2', c.id)])}
                  >
                    <div className="cut-resp-clip-inner">
                      {mediaBinById.get(c.mediaId)?.name || c.name || 'V2 Overlay'}
                    </div>
                  </div>
                ))}
              </div>

              {/* Blue Overlays/FX Lane (O1) */}
              <div
                className={`cut-resp-tl-lane overlay ${activeDrag?.dropTrack === 'O1' ? 'drop-highlight' : ''}`}
                data-track="O1"
              >
                {o1Clips.map((c) => (
                  <div
                    key={c.id}
                    className={`cut-resp-clip overlay ${selectedKeys.includes(clipKey('O1', c.id)) ? 'selected' : ''}`}
                    style={{ left: c.start * pxPerSec, width: Math.max(44, c.duration * pxPerSec) }}
                    onClick={() => onSelectKeys([clipKey('O1', c.id)])}
                  >
                    <div className="cut-resp-clip-inner">{c.label}</div>
                  </div>
                ))}
              </div>

              {/* Main Video Filmstrip Lane (V1) with white trim handles & clickable transition nodes */}
              <div
                className={`cut-resp-tl-lane video ${activeDrag?.dropTrack === 'V1' ? 'drop-highlight' : ''}`}
                data-track="V1"
              >
                {sortedV1.map((clip, idx) => {
                  const asset = mediaBinById.get(clip.mediaId);
                  const w = Math.max(52, clip.duration * pxPerSec);
                  const left = clip.start * pxPerSec;
                  const key = clipKey('V1', clip.id);
                  const isSel = selectedKeys.includes(key);
                  const thumb = asset?.thumbnails?.[0] || (asset?.kind === 'image' ? asset.url : undefined);
                  const thumbCount = Math.max(2, Math.min(8, Math.ceil(w / 40)));

                  return (
                    <div key={clip.id}>
                      <div
                        className={`cut-resp-clip video ${isSel ? 'selected' : ''}`}
                        style={{ left, width: w }}
                        onClick={() => onSelectKeys([key])}
                      >
                        <div className="cut-resp-clip-inner">
                          {thumb && (
                            <div className="cut-resp-filmstrip">
                              {Array.from({ length: thumbCount }).map((_, ti) => (
                                <div
                                  key={ti}
                                  className="cut-resp-filmstrip-cell"
                                  style={{ backgroundImage: `url(${thumb})` }}
                                />
                              ))}
                            </div>
                          )}
                          <span className="cut-resp-clip-label">
                            {asset?.name || clip.name || `Clip ${idx + 1}`}
                          </span>
                        </div>
                        <div
                          className="cut-resp-trim-handle left"
                          aria-label="Trim clip start"
                          onPointerDown={(e) => startTrimDrag(e, clip, 'left')}
                        >
                          <div className="cut-resp-trim-bar" />
                        </div>
                        <div
                          className="cut-resp-trim-handle right"
                          aria-label="Trim clip end"
                          onPointerDown={(e) => startTrimDrag(e, clip, 'right')}
                        >
                          <div className="cut-resp-trim-bar" />
                        </div>
                      </div>

                      {/* Clickable square transition node between adjacent V1 clips */}
                      {idx < sortedV1.length - 1 && (
                        <button
                          type="button"
                          className={`cut-resp-transition-node ${
                            clip.transitionIn && clip.transitionIn !== 'none' ? 'active' : ''
                          }`}
                          style={{ left: left + w }}
                          title={`Transition: ${clip.transitionIn || 'None'} (tap to cycle)`}
                          aria-label={`Cycle transition after ${asset?.name || clip.name || `Clip ${idx + 1}`}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCycleCutTransition(clip.id);
                          }}
                        >
                          <ArrowLeftRight size={11} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Purple Audio Waveform Lane (A1/A2) */}
              <div
                className={`cut-resp-tl-lane audio ${activeDrag?.dropTrack === 'A1' ? 'drop-highlight' : ''}`}
                data-track="A1"
              >
                {audioClips.map((c) => {
                  const asset = mediaBinById.get(c.mediaId);
                  const w = Math.max(52, c.duration * pxPerSec);
                  const bars = Math.max(8, Math.min(36, Math.floor(w / 6)));
                  return (
                    <div
                      key={c.id}
                      className={`cut-resp-clip audio ${selectedKeys.includes(clipKey('A1', c.id)) ? 'selected' : ''}`}
                      style={{ left: c.start * pxPerSec, width: w }}
                      onClick={() => onSelectKeys([clipKey('A1', c.id)])}
                    >
                      <div className="cut-resp-clip-inner">
                        <div className="cut-resp-waveform">
                          {Array.from({ length: bars }).map((_, bi) => (
                            <div
                              key={bi}
                              className="cut-resp-wave-bar"
                              style={{ height: `${28 + ((bi * 37) % 68)}%` }}
                            />
                          ))}
                        </div>
                        <span className="cut-resp-clip-label">{asset?.name || 'Audio'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Snapping timecode guide line during drag-to-timeline */}
              {activeDrag && activeDrag.dropTime !== null && !activeDrag.overCancel && (
                <div
                  className="cut-resp-snap-guide"
                  style={{ left: activeDrag.dropTime * pxPerSec }}
                >
                  <span className="cut-resp-snap-badge cut-resp-mono">
                    {activeDrag.dropTrack} · {fmtMMSScc(activeDrag.dropTime)}
                  </span>
                </div>
              )}

              {/* Playhead */}
              <div className="cut-resp-playhead" style={{ left: playhead * pxPerSec }} />
            </div>
          </div>
        </div>
      </section>

      {/* ── CONTEXTUAL TOOL STRIP (above bottom icon bar) ─────────────────── */}
      {activeTool && (
        <div className="cut-resp-tool-strip" role="region" aria-label={`${activeTool} controls`}>
          <span className="cut-resp-tool-strip-title" style={{ textTransform: 'capitalize' }}>
            {activeTool}
          </span>

          {activeTool === 'template' &&
            titlePresets.slice(0, 5).map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="cut-resp-pill-chip"
                onClick={() => onAddTitlePreset(preset.clip, playhead)}
              >
                + {preset.label}
              </button>
            ))}

          {activeTool === 'filter' &&
            RESOLVE_LUT_CATALOG.slice(0, 8).map((lut) => (
              <button
                key={lut.id}
                type="button"
                className="cut-resp-pill-chip"
                onClick={() => onApplyLutPreset(lut)}
              >
                {lut.name}
              </button>
            ))}

          {activeTool === 'speed' &&
            [0.5, 0.75, 1, 1.5, 2].map((spd) => (
              <button
                key={spd}
                type="button"
                className={`cut-resp-pill-chip ${(targetV1?.speed ?? 1) === spd ? 'active' : ''}`}
                onClick={() => targetV1 && onPatchV1(targetV1.id, { speed: spd })}
              >
                {spd}×
              </button>
            ))}

          {activeTool === 'trim' && (
            <>
              <button
                type="button"
                className="cut-resp-pill-chip"
                onClick={() =>
                  targetV1 &&
                  onPatchV1(targetV1.id, { duration: Math.max(0.5, targetV1.duration - 0.5) })
                }
              >
                -0.5s End
              </button>
              <button
                type="button"
                className="cut-resp-pill-chip"
                onClick={() =>
                  targetV1 && onPatchV1(targetV1.id, { duration: targetV1.duration + 0.5 })
                }
              >
                +0.5s End
              </button>
              <button
                type="button"
                className="cut-resp-pill-chip"
                onClick={() => onSplitAtTime(playhead)}
              >
                Split at Playhead
              </button>
            </>
          )}

          {activeTool === 'volume' && (
            <>
              <input
                type="range"
                min={0}
                max={200}
                value={Math.round((targetV1?.volume ?? 1) * 100)}
                className="cut-resp-slider"
                aria-label="Clip Volume"
                onChange={(e) =>
                  targetV1 && onPatchV1(targetV1.id, { volume: Number(e.target.value) / 100 })
                }
              />
              <span className="cut-resp-mono" style={{ fontSize: 11 }}>
                {Math.round((targetV1?.volume ?? 1) * 100)}%
              </span>
            </>
          )}

          {activeTool === 'background' &&
            BG_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Background ${hex}`}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  border: canvasBgColor === hex ? '2px solid #3b82f6' : '1px solid #334155',
                  background: hex,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
                onClick={() => setCanvasBgColor(hex)}
              />
            ))}

          {(activeTool === 'crop' || activeTool === 'zoom') && (
            <>
              <input
                type="range"
                min={50}
                max={250}
                value={Math.round((targetV1?.transform?.scale ?? 1) * 100)}
                className="cut-resp-slider"
                aria-label="Clip Scale"
                onChange={(e) =>
                  targetV1 &&
                  onPatchV1(targetV1.id, {
                    transform: {
                      ...(targetV1.transform ?? DEFAULT_TRANSFORM),
                      scale: Number(e.target.value) / 100,
                    },
                  })
                }
              />
              <span className="cut-resp-mono" style={{ fontSize: 11 }}>
                {Math.round((targetV1?.transform?.scale ?? 1) * 100)}%
              </span>
            </>
          )}

          <button
            type="button"
            className="cut-resp-icon-btn"
            style={{ marginLeft: 'auto', width: 28, height: 28, minWidth: 28 }}
            aria-label="Close tool strip"
            onClick={() => setActiveTool(null)}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* ── BOTTOM ICON RAIL (14 tools, >=44x44px tap targets) ────────────── */}
      <nav className="cut-resp-bottom-rail" aria-label="Editing Tools">
        {bottomTools.map((tool) => (
          <button
            key={tool.id}
            id={`cut-resp-tool-${tool.id}`}
            type="button"
            className={`cut-resp-tool-btn ${activeTool === tool.id ? 'active' : ''} ${tool.danger ? 'danger' : ''}`}
            onClick={() => handleBottomToolClick(tool.id)}
          >
            {tool.icon}
            <span>{tool.label}</span>
          </button>
        ))}
      </nav>

      {/* ── MOBILE MEDIA BROWSER BOTTOM SHEET (3 snap points + drag peek) ── */}
      {isMobile && sheetSnap !== 'closed' && (
        <>
          {!activeDrag && (
            <div
              className="cut-resp-sheet-backdrop"
              onClick={() => setSheetSnap('closed')}
              aria-hidden="true"
            />
          )}
          <div
            ref={sheetRef}
            id="cut-resp-media-sheet"
            className={`cut-resp-sheet ${sheetDragHeight !== null ? 'dragging-sheet' : ''}`}
            style={{ height: sheetHeightStyle }}
            data-sheet-snap={activeDrag ? 'peek' : sheetSnap}
            role="dialog"
            aria-label="Mobile Media Browser"
          >
            {activeDrag ? (
              <div className="cut-resp-sheet-peek-bar">
                <X size={14} />
                <span>Drop here to cancel · Drag onto highlighted timeline track to insert</span>
              </div>
            ) : (
              <>
                <div
                  id="cut-resp-sheet-handle"
                  className="cut-resp-sheet-handle-area"
                  onPointerDown={(e) => startSheetDrag(e, true)}
                  onDoubleClick={() =>
                    setSheetSnap((prev) => (prev === 'expanded' ? 'half' : 'expanded'))
                  }
                >
                  <div className="cut-resp-sheet-handle-pill" />
                  <button
                    type="button"
                    className="cut-resp-sheet-close-btn"
                    aria-label="Close Media Browser"
                    onClick={() => setSheetSnap('closed')}
                  >
                    <X size={14} />
                  </button>
                </div>
                {renderMediaBrowserContent()}
              </>
            )}
          </div>
        </>
      )}

      {/* ── FLOATING DRAG-TO-TIMELINE GHOST ───────────────────────────────── */}
      {activeDrag && (
        <div
          id="cut-resp-drag-ghost"
          className={`cut-resp-drag-ghost ${activeDrag.overCancel ? 'canceling' : ''}`}
          style={{ left: activeDrag.clientX, top: activeDrag.clientY }}
        >
          <span className="cut-resp-drag-ghost-title">{activeDrag.item.label}</span>
          <span className="cut-resp-drag-ghost-meta cut-resp-mono">
            {activeDrag.overCancel
              ? 'Release to cancel'
              : `Drop on ${activeDrag.dropTrack} @ ${fmtMMSScc(activeDrag.dropTime ?? 0)}`}
          </span>
        </div>
      )}
    </div>
  );
}
