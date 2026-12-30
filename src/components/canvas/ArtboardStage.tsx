import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  Plus,
  Copy,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Hand,
  RotateCw,
  Lock,
  Grid3x3,
  Maximize2,
  Sparkles,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import { LayerVisual, PageThumbnail, type VideoPlaybackHandle } from './LayerContent';
import { buildBackgroundCss, buildTextureOverlayCss } from './shapeSvg';
import { resolveTemplateAssetUrl } from './templateCatalog';
import type { CanvasLayer, CanvasPageData, SnapGuide } from './types';
import { STOCK_PHOTO_DRAG_MIME, type StockPhoto } from '../../lib/stockPhotos';
import {
  buildVectorStrokeLayer,
  getDrawPreset,
  pointsToCalligraphyRibbonPath,
  pointsToSmoothSvgPath,
  smoothDrawPoints,
  type DrawPoint,
  type DrawToolState,
} from './drawBrushEngine';

export const UPLOAD_ASSET_DRAG_MIME = 'application/x-gleedwave-upload-asset';

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface ArtboardStageProps {
  pages: CanvasPageData[];
  activePage: CanvasPageData;
  selectedIds: string[];
  showCheckerboard: boolean;
  showGuides: boolean;
  snapEnabled: boolean;
  externalZoomCommand?: { mode: 'fit' | 'manual'; scale?: number; seq: number } | null;
  onToggleGuides: () => void;
  onSelectIds: (ids: string[]) => void;
  onLiveUpdateLayers: (updater: (layers: CanvasLayer[]) => CanvasLayer[]) => void;
  onCommitLayersChange: () => void;
  onUpdateLayer?: (layerId: string, patch: Partial<CanvasLayer>) => void;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onDuplicatePage: (pageId: string) => void;
  onMovePage: (pageId: string, dir: -1 | 1) => void;
  onDeletePage: (pageId: string) => void;
  onDropStockPhoto?: (photo: StockPhoto, dropPoint?: { x: number; y: number }) => void;
  onDropFiles?: (files: FileList | File[], dropPoint?: { x: number; y: number }) => void;
  onDropUploadAsset?: (assetId: string, dropPoint?: { x: number; y: number }) => void;
  onRemoveBackground?: (layerId: string) => void;
  onRestoreOriginalImage?: (layerId: string) => void;
  bgRemovalBusyLayerId?: string | null;
  bgRemovalStatus?: string | null;
  drawModeActive?: boolean;
  drawState?: DrawToolState;
  onCommitDrawnLayer?: (layer: CanvasLayer) => void;
  onEraseDrawnLayer?: (layerId: string) => void;
}

interface InteractionState {
  kind: 'move' | 'resize' | 'rotate' | 'pan' | 'marquee';
  handle?: ResizeHandle;
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
  layerIds: string[];
  origins: Record<string, { x: number; y: number; w: number; h: number; rotation: number }>;
  centerClientX?: number;
  centerClientY?: number;
  startAngle?: number;
  marqueeStart?: { x: number; y: number };
  moved?: boolean;
  clickedAlreadySelectedTextId?: string;
}

const RESIZE_HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function ArtboardStage({
  pages,
  activePage,
  selectedIds,
  showCheckerboard,
  showGuides,
  snapEnabled,
  externalZoomCommand,
  onToggleGuides,
  onSelectIds,
  onLiveUpdateLayers,
  onCommitLayersChange,
  onUpdateLayer,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onMovePage,
  onDeletePage,
  onDropStockPhoto,
  onDropFiles,
  onDropUploadAsset,
  onRemoveBackground,
  onRestoreOriginalImage,
  bgRemovalBusyLayerId,
  bgRemovalStatus,
  drawModeActive = false,
  drawState,
  onCommitDrawnLayer,
  onEraseDrawnLayer,
}: ArtboardStageProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement>(null);
  const videoHandlesRef = useRef<Map<string, VideoPlaybackHandle>>(new Map());
  const [viewportSize, setViewportSize] = useState({ w: 960, h: 640 });
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [manualZoom, setManualZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panTool, setPanTool] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [hudBadge, setHudBadge] = useState<string | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [activeStrokePoints, setActiveStrokePoints] = useState<DrawPoint[]>([]);
  const drawingActiveRef = useRef(false);
  const activeStrokeRef = useRef<DrawPoint[]>([]);

  const interactionRef = useRef<InteractionState | null>(null);

  const registerVideoHandle = useCallback(
    (layerId: string, handle: VideoPlaybackHandle | null) => {
      if (handle) {
        videoHandlesRef.current.set(layerId, handle);
      } else {
        videoHandlesRef.current.delete(layerId);
      }
    },
    [],
  );

  const selectedVideoLayerId = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    const found = activePage.layers.find((l) => l.id === selectedIds[0]);
    return found?.kind === 'video' ? found.id : null;
  }, [activePage.layers, selectedIds]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        const target = e.target as HTMLElement | null;
        const isTextInput = Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT' ||
              target.isContentEditable),
        );
        if (isTextInput || editingLayerId) return;

        if (selectedVideoLayerId) {
          e.preventDefault();
          if (!e.repeat) {
            videoHandlesRef.current.get(selectedVideoLayerId)?.togglePlayPause();
          }
          return;
        }

        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selectedVideoLayerId, editingLayerId]);

  const fitScale = useMemo(() => {
    const padX = 96;
    const padY = 88;
    const availW = Math.max(220, viewportSize.w - padX);
    const availH = Math.max(180, viewportSize.h - padY);
    return Math.min(availW / activePage.width, availH / activePage.height, 1.25);
  }, [viewportSize.w, viewportSize.h, activePage.width, activePage.height]);

  const effectiveScale = zoomMode === 'fit' ? fitScale : manualZoom;
  const zoomPercent = Math.round(effectiveScale * 100);

  const handleSetZoom = useCallback((nextScale: number) => {
    const clamped = Math.min(3, Math.max(0.2, nextScale));
    setZoomMode('manual');
    setManualZoom(clamped);
  }, []);

  const handleFitZoom = useCallback(() => {
    setZoomMode('fit');
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!externalZoomCommand) return;
    if (externalZoomCommand.mode === 'fit') {
      handleFitZoom();
    } else if (typeof externalZoomCommand.scale === 'number') {
      handleSetZoom(externalZoomCommand.scale);
    }
  }, [externalZoomCommand, handleFitZoom, handleSetZoom]);

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      handleSetZoom(effectiveScale + delta);
    }
  };

  const computeMoveSnap = (
    movingIds: string[],
    rawDx: number,
    rawDy: number,
    origins: InteractionState['origins'],
  ): { dx: number; dy: number; guides: SnapGuide[] } => {
    if (!snapEnabled) return { dx: rawDx, dy: rawDy, guides: [] };

    const tol = Math.max(5, 8 / effectiveScale);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const id of movingIds) {
      const o = origins[id];
      if (!o) continue;
      minX = Math.min(minX, o.x + rawDx);
      maxX = Math.max(maxX, o.x + o.w + rawDx);
      minY = Math.min(minY, o.y + rawDy);
      maxY = Math.max(maxY, o.y + o.h + rawDy);
    }
    if (!Number.isFinite(minX)) return { dx: rawDx, dy: rawDy, guides: [] };

    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const vTargets: { pos: number; kind: SnapGuide['kind']; start: number; end: number }[] = [
      { pos: activePage.width / 2, kind: 'center', start: 0, end: activePage.height },
      { pos: 0, kind: 'edge', start: 0, end: activePage.height },
      { pos: activePage.width, kind: 'edge', start: 0, end: activePage.height },
    ];
    const hTargets: { pos: number; kind: SnapGuide['kind']; start: number; end: number }[] = [
      { pos: activePage.height / 2, kind: 'center', start: 0, end: activePage.width },
      { pos: 0, kind: 'edge', start: 0, end: activePage.width },
      { pos: activePage.height, kind: 'edge', start: 0, end: activePage.width },
    ];

    for (const other of activePage.layers) {
      if (!other.visible || movingIds.includes(other.id)) continue;
      const oStartY = Math.min(minY, other.y);
      const oEndY = Math.max(maxY, other.y + other.h);
      vTargets.push(
        { pos: other.x, kind: 'layer', start: oStartY, end: oEndY },
        { pos: other.x + other.w / 2, kind: 'layer', start: oStartY, end: oEndY },
        { pos: other.x + other.w, kind: 'layer', start: oStartY, end: oEndY },
      );

      const oStartX = Math.min(minX, other.x);
      const oEndX = Math.max(maxX, other.x + other.w);
      hTargets.push(
        { pos: other.y, kind: 'layer', start: oStartX, end: oEndX },
        { pos: other.y + other.h / 2, kind: 'layer', start: oStartX, end: oEndX },
        { pos: other.y + other.h, kind: 'layer', start: oStartX, end: oEndX },
      );
    }

    let bestSnapX = 0;
    let bestDistX = tol;
    let matchedV: SnapGuide | null = null;
    for (const target of vTargets) {
      for (const edge of [minX, midX, maxX]) {
        const diff = target.pos - edge;
        if (Math.abs(diff) < bestDistX) {
          bestDistX = Math.abs(diff);
          bestSnapX = diff;
          matchedV = {
            orientation: 'v',
            position: target.pos,
            start: target.start,
            end: target.end,
            kind: target.kind,
          };
        }
      }
    }

    let bestSnapY = 0;
    let bestDistY = tol;
    let matchedH: SnapGuide | null = null;
    for (const target of hTargets) {
      for (const edge of [minY, midY, maxY]) {
        const diff = target.pos - edge;
        if (Math.abs(diff) < bestDistY) {
          bestDistY = Math.abs(diff);
          bestSnapY = diff;
          matchedH = {
            orientation: 'h',
            position: target.pos,
            start: target.start,
            end: target.end,
            kind: target.kind,
          };
        }
      }
    }

    const guides: SnapGuide[] = [];
    if (matchedV) guides.push(matchedV);
    if (matchedH) guides.push(matchedH);

    return {
      dx: Math.round(rawDx + bestSnapX),
      dy: Math.round(rawDy + bestSnapY),
      guides,
    };
  };

  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (editingLayerId) setEditingLayerId(null);

    if (panTool || spacePressed || e.button === 1) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        layerIds: [],
        origins: {},
      };
      return;
    }

    const artRect = artboardRef.current?.getBoundingClientRect();
    if (!artRect) {
      onSelectIds([]);
      return;
    }
    const startX = (e.clientX - artRect.left) / effectiveScale;
    const startY = (e.clientY - artRect.top) / effectiveScale;
    onSelectIds([]);
    e.currentTarget.setPointerCapture(e.pointerId);
    interactionRef.current = {
      kind: 'marquee',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      layerIds: [],
      origins: {},
      marqueeStart: { x: startX, y: startY },
    };
  };

  const handleLayerPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    layer: CanvasLayer,
  ) => {
    if (panTool || spacePressed || e.button === 1) return;
    if (editingLayerId === layer.id) return;

    e.stopPropagation();
    setEditingLayerId(null);

    const wasSoleSelectedText =
      layer.kind === 'text' &&
      !layer.locked &&
      selectedIds.length === 1 &&
      selectedIds[0] === layer.id &&
      !e.shiftKey &&
      !e.metaKey &&
      !e.ctrlKey;

    const groupIds =
      layer.groupId && !e.altKey
        ? activePage.layers
            .filter((l) => l.groupId === layer.groupId && l.visible)
            .map((l) => l.id)
        : [layer.id];

    let nextSelected: string[];
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      const already = selectedIds.includes(layer.id);
      nextSelected = already
        ? selectedIds.filter((id) => !groupIds.includes(id))
        : Array.from(new Set([...selectedIds, ...groupIds]));
    } else if (selectedIds.includes(layer.id) && selectedIds.length > 1) {
      nextSelected = selectedIds;
    } else {
      nextSelected = groupIds;
    }

    onSelectIds(nextSelected);

    const unlockedMoving = nextSelected.filter((id) => {
      const target = activePage.layers.find((l) => l.id === id);
      return target && !target.locked;
    });
    if (unlockedMoving.length === 0) return;

    const origins: InteractionState['origins'] = {};
    for (const id of unlockedMoving) {
      const target = activePage.layers.find((l) => l.id === id);
      if (target) {
        origins[id] = {
          x: target.x,
          y: target.y,
          w: target.w,
          h: target.h,
          rotation: target.rotation,
        };
      }
    }

    viewportRef.current?.setPointerCapture(e.pointerId);
    interactionRef.current = {
      kind: 'move',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      layerIds: unlockedMoving,
      origins,
      moved: false,
      clickedAlreadySelectedTextId: wasSoleSelectedText ? layer.id : undefined,
    };
  };

  const handleResizePointerDown = (
    e: ReactPointerEvent<HTMLSpanElement>,
    layer: CanvasLayer,
    handle: ResizeHandle,
  ) => {
    e.stopPropagation();
    if (layer.locked) return;
    viewportRef.current?.setPointerCapture(e.pointerId);
    interactionRef.current = {
      kind: 'resize',
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      layerIds: [layer.id],
      origins: {
        [layer.id]: {
          x: layer.x,
          y: layer.y,
          w: layer.w,
          h: layer.h,
          rotation: layer.rotation,
        },
      },
      moved: false,
    };
  };

  const handleRotatePointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    layer: CanvasLayer,
  ) => {
    e.stopPropagation();
    if (layer.locked) return;
    const artRect = artboardRef.current?.getBoundingClientRect();
    if (!artRect) return;
    const cx = artRect.left + (layer.x + layer.w / 2) * effectiveScale;
    const cy = artRect.top + (layer.y + layer.h / 2) * effectiveScale;
    const startAngle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;

    viewportRef.current?.setPointerCapture(e.pointerId);
    interactionRef.current = {
      kind: 'rotate',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      layerIds: [layer.id],
      origins: {
        [layer.id]: {
          x: layer.x,
          y: layer.y,
          w: layer.w,
          h: layer.h,
          rotation: layer.rotation,
        },
      },
      centerClientX: cx,
      centerClientY: cy,
      startAngle,
      moved: false,
    };
  };

  const handleViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const active = interactionRef.current;
    if (!active) return;

    if (active.kind === 'pan') {
      setPan({
        x: active.startPanX + (e.clientX - active.startClientX),
        y: active.startPanY + (e.clientY - active.startClientY),
      });
      return;
    }

    if (active.kind === 'marquee' && active.marqueeStart) {
      const artRect = artboardRef.current?.getBoundingClientRect();
      if (!artRect) return;
      const curX = (e.clientX - artRect.left) / effectiveScale;
      const curY = (e.clientY - artRect.top) / effectiveScale;
      const rx = Math.min(active.marqueeStart.x, curX);
      const ry = Math.min(active.marqueeStart.y, curY);
      const rw = Math.abs(curX - active.marqueeStart.x);
      const rh = Math.abs(curY - active.marqueeStart.y);
      setMarqueeRect({ x: rx, y: ry, w: rw, h: rh });
      if (rw > 6 || rh > 6) {
        const hits = activePage.layers
          .filter(
            (l) =>
              l.visible &&
              !l.locked &&
              l.x < rx + rw &&
              l.x + l.w > rx &&
              l.y < ry + rh &&
              l.y + l.h > ry,
          )
          .map((l) => l.id);
        onSelectIds(hits);
      }
      return;
    }

    const rawDx = (e.clientX - active.startClientX) / effectiveScale;
    const rawDy = (e.clientY - active.startClientY) / effectiveScale;

    if (active.kind === 'move') {
      if (Math.abs(e.clientX - active.startClientX) > 3 || Math.abs(e.clientY - active.startClientY) > 3) {
        active.moved = true;
      }
      if (!active.moved) return;

      const { dx, dy, guides } = computeMoveSnap(
        active.layerIds,
        rawDx,
        rawDy,
        active.origins,
      );
      setSnapGuides(guides);
      const firstOrig = active.origins[active.layerIds[0]];
      if (firstOrig) {
        setHudBadge(`X ${Math.round(firstOrig.x + dx)} · Y ${Math.round(firstOrig.y + dy)}`);
      }
      onLiveUpdateLayers((layers) =>
        layers.map((l) => {
          const orig = active.origins[l.id];
          if (!orig) return l;
          return { ...l, x: orig.x + dx, y: orig.y + dy };
        }),
      );
      return;
    }

    if (active.kind === 'resize' && active.handle) {
      const id = active.layerIds[0];
      const orig = active.origins[id];
      if (!orig) return;
      active.moved = true;
      const minSize = 20;
      let nextX = orig.x;
      let nextY = orig.y;
      let nextW = orig.w;
      let nextH = orig.h;
      const h = active.handle;

      if (h.includes('e')) nextW = Math.max(minSize, orig.w + rawDx);
      if (h.includes('w')) {
        nextW = Math.max(minSize, orig.w - rawDx);
        nextX = orig.x + (orig.w - nextW);
      }
      if (h.includes('s')) nextH = Math.max(minSize, orig.h + rawDy);
      if (h.includes('n')) {
        nextH = Math.max(minSize, orig.h - rawDy);
        nextY = orig.y + (orig.h - nextH);
      }

      if (e.shiftKey && h.length === 2 && orig.h > 0) {
        const aspect = orig.w / orig.h;
        nextH = Math.max(minSize, nextW / aspect);
        if (h.includes('n')) nextY = orig.y + (orig.h - nextH);
      }

      const guides: SnapGuide[] = [];
      if (snapEnabled) {
        const tol = Math.max(5, 8 / effectiveScale);
        if (h.includes('e') && Math.abs(nextX + nextW - activePage.width) < tol) {
          nextW = activePage.width - nextX;
          guides.push({
            orientation: 'v',
            position: activePage.width,
            start: 0,
            end: activePage.height,
            kind: 'edge',
          });
        }
        if (h.includes('s') && Math.abs(nextY + nextH - activePage.height) < tol) {
          nextH = activePage.height - nextY;
          guides.push({
            orientation: 'h',
            position: activePage.height,
            start: 0,
            end: activePage.width,
            kind: 'edge',
          });
        }
      }
      setSnapGuides(guides);
      setHudBadge(`${Math.round(nextW)} × ${Math.round(nextH)} px`);

      onLiveUpdateLayers((layers) =>
        layers.map((l) =>
          l.id === id
            ? {
                ...l,
                x: Math.round(nextX),
                y: Math.round(nextY),
                w: Math.round(nextW),
                h: Math.round(nextH),
              }
            : l,
        ),
      );
      return;
    }

    if (
      active.kind === 'rotate' &&
      active.centerClientX !== undefined &&
      active.centerClientY !== undefined &&
      active.startAngle !== undefined
    ) {
      const id = active.layerIds[0];
      const orig = active.origins[id];
      if (!orig) return;
      active.moved = true;
      const curAngle =
        (Math.atan2(e.clientY - active.centerClientY, e.clientX - active.centerClientX) *
          180) /
        Math.PI;
      let nextRot = orig.rotation + (curAngle - active.startAngle);
      if (e.shiftKey) {
        nextRot = Math.round(nextRot / 15) * 15;
      } else {
        const nearest90 = Math.round(nextRot / 90) * 90;
        if (Math.abs(nextRot - nearest90) < 3) nextRot = nearest90;
      }
      nextRot = Math.round(((nextRot % 360) + 360) % 360);
      setHudBadge(`${nextRot}°`);
      onLiveUpdateLayers((layers) =>
        layers.map((l) => (l.id === id ? { ...l, rotation: nextRot } : l)),
      );
    }
  };

  const handleViewportPointerUp = () => {
    const active = interactionRef.current;
    interactionRef.current = null;
    setSnapGuides([]);
    setHudBadge(null);
    setMarqueeRect(null);
    if (active?.moved) {
      onCommitLayersChange();
    } else if (active?.clickedAlreadySelectedTextId) {
      // Canva-style click-to-edit on already-selected text
      setEditingLayerId(active.clickedAlreadySelectedTextId);
    }
  };

  const artW = Math.round(activePage.width * effectiveScale);
  const artH = Math.round(activePage.height * effectiveScale);
  const textureCss = buildTextureOverlayCss(activePage.background);
  const isTransparent = activePage.background.mode === 'transparent' || showCheckerboard;
  const activePageIdx = pages.findIndex((p) => p.id === activePage.id);

  const resolveDropPoint = (e: ReactDragEvent<HTMLDivElement>) => {
    const rect = artboardRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return undefined;
    const dropX = ((e.clientX - rect.left) / rect.width) * activePage.width;
    const dropY = ((e.clientY - rect.top) / rect.height) * activePage.height;
    return {
      x: Math.max(0, Math.min(activePage.width, dropX)),
      y: Math.max(0, Math.min(activePage.height, dropY)),
    };
  };

  const handleStageDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    if (
      e.dataTransfer.types.includes(STOCK_PHOTO_DRAG_MIME) ||
      e.dataTransfer.types.includes(UPLOAD_ASSET_DRAG_MIME) ||
      e.dataTransfer.types.includes('Files')
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleStageDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    const dropPoint = resolveDropPoint(e);

    const rawStock = e.dataTransfer.getData(STOCK_PHOTO_DRAG_MIME);
    if (rawStock && onDropStockPhoto) {
      e.preventDefault();
      try {
        const photo = JSON.parse(rawStock) as StockPhoto;
        onDropStockPhoto(photo, dropPoint);
      } catch {
        // Ignore invalid drag payload
      }
      return;
    }

    const assetId = e.dataTransfer.getData(UPLOAD_ASSET_DRAG_MIME);
    if (assetId && onDropUploadAsset) {
      e.preventDefault();
      onDropUploadAsset(assetId, dropPoint);
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropFiles) {
      e.preventDefault();
      onDropFiles(e.dataTransfer.files, dropPoint);
    }
  };

  const bgVideoUrl = resolveTemplateAssetUrl(activePage.backgroundVideo?.url);

  return (
    <div className="cnv-center-col">
      <div
        ref={viewportRef}
        id="canvas-stage-viewport"
        className={`cnv-stage-viewport ${panTool || spacePressed ? 'pan-cursor' : ''}`}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
        onWheel={handleWheel}
        onDragOver={handleStageDragOver}
        onDrop={handleStageDrop}
      >
        <div
          className="cnv-stage-transform"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px)`,
          }}
        >
          <div className="cnv-artboard-meta-bar">
            <span>
              Page {activePageIdx + 1} — {activePage.name} ·{' '}
              <span className="mono">
                {activePage.width}×{activePage.height}
              </span>
            </span>
            {hudBadge && <span className="cnv-hud-pill mono">{hudBadge}</span>}
          </div>

          <div
            ref={artboardRef}
            id="canvas-artboard"
            className={`cnv-artboard ${isTransparent ? 'cnv-checkerboard' : ''}`}
            style={{
              width: artW,
              height: artH,
            }}
          >
            {activePage.background.mode !== 'transparent' && (
              <div
                className="cnv-artboard-bg"
                style={{
                  background: buildBackgroundCss(activePage.background),
                  opacity: showCheckerboard ? 0.88 : 1,
                }}
              />
            )}

            {bgVideoUrl && (
              <video
                className="cnv-artboard-bg-video"
                src={bgVideoUrl}
                crossOrigin="anonymous"
                loop={activePage.backgroundVideo?.loop !== false}
                muted={activePage.backgroundVideo?.muted !== false}
                playsInline
                autoPlay
                style={{
                  opacity: activePage.backgroundVideo?.opacity ?? 0.4,
                }}
              />
            )}

            {textureCss.opacity > 0 && (
              <div
                className="cnv-artboard-texture"
                style={{
                  backgroundImage: textureCss.backgroundImage,
                  backgroundSize: textureCss.backgroundSize,
                  opacity: textureCss.opacity,
                }}
              />
            )}

            {/* Layers */}
            {activePage.layers.map((layer) => {
              if (!layer.visible) return null;
              const isSelected = selectedIds.includes(layer.id);
              const isSingleSelected = isSelected && selectedIds.length === 1;
              const isEditing = editingLayerId === layer.id;

              return (
                <div
                  key={layer.id}
                  data-layer-id={layer.id}
                  data-layer-kind={layer.kind}
                  className={`cnv-layer-box ${isSelected ? 'selected' : ''} ${layer.locked ? 'locked' : ''}`}
                  onPointerDown={(e) => handleLayerPointerDown(e, layer)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (layer.kind === 'text' && !layer.locked) {
                      onSelectIds([layer.id]);
                      setEditingLayerId(layer.id);
                    }
                  }}
                  style={{
                    left: layer.x * effectiveScale,
                    top: layer.y * effectiveScale,
                    width: layer.w * effectiveScale,
                    height: layer.h * effectiveScale,
                    opacity: layer.opacity,
                    transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
                    transformOrigin: 'center center',
                  }}
                >
                  <LayerVisual
                    layer={layer}
                    scale={effectiveScale}
                    editing={isEditing}
                    interactive
                    selected={isSelected}
                    onToggleMute={
                      layer.kind === 'video'
                        ? (muted) => onUpdateLayer?.(layer.id, { muted })
                        : undefined
                    }
                    registerVideoHandle={
                      layer.kind === 'video' ? registerVideoHandle : undefined
                    }
                    onChangeText={(next) => {
                      onLiveUpdateLayers((prev) =>
                        prev.map((l) => (l.id === layer.id ? { ...l, text: next } : l)),
                      );
                    }}
                    onFinishEdit={() => {
                      setEditingLayerId(null);
                      onCommitLayersChange();
                    }}
                  />

                  {isSelected && layer.locked && (
                    <span className="cnv-lock-pill" title="Layer is locked">
                      <Lock size={10} />
                    </span>
                  )}

                  {isSingleSelected && !layer.locked && !isEditing && (
                    <>
                      {RESIZE_HANDLES.map((h) => (
                        <span
                          key={h}
                          data-resize-handle={h}
                          className={`cnv-handle h-${h}`}
                          onPointerDown={(e) => handleResizePointerDown(e, layer, h)}
                        />
                      ))}
                      <span className="cnv-rot-stem" />
                      <button
                        type="button"
                        className="cnv-rot-handle"
                        title="Drag to rotate (Shift = 15° steps)"
                        aria-label="Rotate layer"
                        onPointerDown={(e) => handleRotatePointerDown(e, layer)}
                      >
                        <RotateCw size={10} />
                      </button>
                    </>
                  )}
                </div>
              );
            })}

            {/* Optional Grid & Safe-Margin Guides Overlay */}
            {showGuides && (
              <div className="cnv-guides-overlay" aria-hidden="true">
                <span className="cnv-guide-center-v" />
                <span className="cnv-guide-center-h" />
                <span className="cnv-guide-margin-box" />
              </div>
            )}

            {/* Smart alignment snap guides */}
            {snapGuides.map((g, i) =>
              g.orientation === 'v' ? (
                <div
                  key={`v-${i}`}
                  className={`cnv-snap-guide v ${g.kind}`}
                  style={{
                    left: g.position * effectiveScale,
                    top: g.start * effectiveScale,
                    height: Math.max(4, (g.end - g.start) * effectiveScale),
                  }}
                />
              ) : (
                <div
                  key={`h-${i}`}
                  className={`cnv-snap-guide h ${g.kind}`}
                  style={{
                    top: g.position * effectiveScale,
                    left: g.start * effectiveScale,
                    width: Math.max(4, (g.end - g.start) * effectiveScale),
                  }}
                />
              ),
            )}

            {/* Marquee selection box */}
            {marqueeRect && (marqueeRect.w > 3 || marqueeRect.h > 3) && (
              <div
                className="cnv-marquee-box"
                style={{
                  left: marqueeRect.x * effectiveScale,
                  top: marqueeRect.y * effectiveScale,
                  width: marqueeRect.w * effectiveScale,
                  height: marqueeRect.h * effectiveScale,
                }}
              />
            )}

            {/* Floating Image Quick-Action Bar (Remove Background / Restore Original) */}
            {(() => {
              if (selectedIds.length !== 1 || !onRemoveBackground) return null;
              const imgLayer = activePage.layers.find(
                (l) => l.id === selectedIds[0] && l.kind === 'image' && l.visible && l.src,
              );
              if (!imgLayer) return null;
              const isBusy = bgRemovalBusyLayerId === imgLayer.id;
              const hasOriginal = Boolean(imgLayer.originalSrc);
              const leftPx = (imgLayer.x + imgLayer.w / 2) * effectiveScale;
              const topPx = Math.max(8, imgLayer.y * effectiveScale - 42);
              return (
                <div
                  id="design-image-quick-bar"
                  className="cnv-img-quick-bar"
                  style={{ left: leftPx, top: topPx }}
                  role="toolbar"
                  aria-label="Image Quick Actions"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <button
                    id="design-quick-remove-bg-btn"
                    type="button"
                    className="cnv-img-quick-btn primary"
                    disabled={isBusy}
                    onClick={() => onRemoveBackground(imgLayer.id)}
                  >
                    {isBusy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                    <span>
                      {isBusy ? bgRemovalStatus || 'Removing BG…' : 'Remove Background'}
                    </span>
                  </button>
                  {hasOriginal && onRestoreOriginalImage && (
                    <button
                      id="design-quick-restore-bg-btn"
                      type="button"
                      className="cnv-img-quick-btn"
                      disabled={isBusy}
                      onClick={() => onRestoreOriginalImage(imgLayer.id)}
                    >
                      <RotateCcw size={12} />
                      <span>Restore Original</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Live Vector Drawing Overlay (when Left Rail Draw tab is active) */}
            {drawModeActive && drawState && (() => {
              const preset = getDrawPreset(drawState.toolId);
              const isEraser = drawState.toolId === 'eraser';
              const toArtboardPt = (e: ReactPointerEvent<SVGSVGElement>): DrawPoint | null => {
                const rect = artboardRef.current?.getBoundingClientRect();
                if (!rect) return null;
                return {
                  x: (e.clientX - rect.left) / effectiveScale,
                  y: (e.clientY - rect.top) / effectiveScale,
                  pressure: e.pressure || 0.5,
                };
              };
              const eraseAt = (pt: DrawPoint) => {
                const r = Math.max(12, drawState.size);
                for (let i = activePage.layers.length - 1; i >= 0; i--) {
                  const l = activePage.layers[i];
                  if (!l.id.startsWith('draw-') || l.locked) continue;
                  if (
                    pt.x >= l.x - r &&
                    pt.x <= l.x + l.w + r &&
                    pt.y >= l.y - r &&
                    pt.y <= l.y + l.h + r
                  ) {
                    onEraseDrawnLayer?.(l.id);
                    break;
                  }
                }
              };
              const smoothedPreview =
                activeStrokePoints.length > 0
                  ? smoothDrawPoints(activeStrokePoints, drawState.smoothing)
                  : [];

              return (
                <svg
                  id="canvas-draw-overlay"
                  data-testid="canvas-draw-overlay"
                  className={`cnv-draw-overlay${isEraser ? ' eraser' : ''}`}
                  viewBox={`0 0 ${activePage.width} ${activePage.height}`}
                  preserveAspectRatio="none"
                  onPointerDown={(e) => {
                    if (e.button !== 0 || panTool || spacePressed) return;
                    e.stopPropagation();
                    e.preventDefault();
                    const pt = toArtboardPt(e);
                    if (!pt) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drawingActiveRef.current = true;
                    if (isEraser) {
                      eraseAt(pt);
                      return;
                    }
                    activeStrokeRef.current = [pt];
                    setActiveStrokePoints([pt]);
                  }}
                  onPointerMove={(e) => {
                    if (!drawingActiveRef.current) return;
                    e.stopPropagation();
                    const pt = toArtboardPt(e);
                    if (!pt) return;
                    if (isEraser) {
                      eraseAt(pt);
                      return;
                    }
                    const prev = activeStrokeRef.current[activeStrokeRef.current.length - 1];
                    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.5) return;
                    activeStrokeRef.current = [...activeStrokeRef.current, pt];
                    setActiveStrokePoints(activeStrokeRef.current);
                  }}
                  onPointerUp={(e) => {
                    if (!drawingActiveRef.current) return;
                    e.stopPropagation();
                    drawingActiveRef.current = false;
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    if (!isEraser && activeStrokeRef.current.length > 0) {
                      const newLayer = buildVectorStrokeLayer(activeStrokeRef.current, drawState);
                      if (newLayer) {
                        onCommitDrawnLayer?.(newLayer);
                      }
                    }
                    activeStrokeRef.current = [];
                    setActiveStrokePoints([]);
                  }}
                  onPointerCancel={() => {
                    drawingActiveRef.current = false;
                    activeStrokeRef.current = [];
                    setActiveStrokePoints([]);
                  }}
                >
                  {!isEraser && smoothedPreview.length > 0 && (
                    preset.ribbon ? (
                      <path
                        d={pointsToCalligraphyRibbonPath(smoothedPreview, drawState.size)}
                        fill={drawState.color}
                        opacity={drawState.opacity}
                      />
                    ) : (
                      <path
                        d={pointsToSmoothSvgPath(smoothedPreview)}
                        fill="none"
                        stroke={drawState.color}
                        strokeWidth={drawState.size}
                        strokeLinecap={preset.lineCap}
                        strokeLinejoin="round"
                        strokeDasharray={
                          preset.dashedGrain
                            ? `${Math.max(1.5, drawState.size * 0.45).toFixed(1)} ${(drawState.size * 0.14).toFixed(1)}`
                            : undefined
                        }
                        opacity={drawState.opacity}
                      />
                    )
                  )}
                </svg>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Bottom Status Bar: Page Thumbnails + Add Page | Grid/Guides + Zoom */}
      <footer className="cnv-bottom-bar" aria-label="Pages and zoom status bar">
        <div className="cnv-pages-strip">
          {pages.map((p, idx) => {
            const isActive = p.id === activePage.id;
            return (
              <div
                key={p.id}
                id={`canvas-page-chip-${idx + 1}`}
                className={`cnv-page-pill ${isActive ? 'active' : ''}`}
                onClick={() => onSelectPage(p.id)}
              >
                <div className="cnv-page-pill-thumb">
                  <PageThumbnail page={p} maxWidth={42} maxHeight={28} />
                </div>
                <span className="cnv-page-pill-num mono">{idx + 1}</span>
                {isActive && (
                  <div
                    className="cnv-page-pill-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={idx === 0}
                      title="Move page left"
                      onClick={() => onMovePage(p.id, -1)}
                    >
                      <ChevronLeft size={11} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      title="Move page right"
                      onClick={() => onMovePage(p.id, 1)}
                    >
                      <ChevronRight size={11} />
                    </button>
                    <button
                      type="button"
                      title="Duplicate page"
                      onClick={() => onDuplicatePage(p.id)}
                    >
                      <Copy size={10} />
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        className="danger"
                        title="Delete page"
                        onClick={() => onDeletePage(p.id)}
                      >
                        <Trash2 size={10} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <button
            id="canvas-add-page-btn"
            type="button"
            className="cnv-add-page-btn"
            onClick={onAddPage}
            title="Add new page"
          >
            <Plus size={13} />
            <span>Add page</span>
          </button>
        </div>

        <div className="cnv-zoom-bar">
          <button
            id="canvas-guides-toggle-btn"
            type="button"
            className={`cnv-zoom-pill-btn ${showGuides ? 'active' : ''}`}
            onClick={onToggleGuides}
            title="Toggle Grid & Safe-Margin Guides"
          >
            <Grid3x3 size={13} />
            <span>Grid / Guides</span>
          </button>

          <button
            type="button"
            className={`cnv-zoom-icon ${panTool ? 'active' : ''}`}
            title="Pan artboard (or hold Space + drag)"
            onClick={() => setPanTool((v) => !v)}
          >
            <Hand size={13} />
          </button>

          <button
            type="button"
            className="cnv-zoom-icon"
            title="Zoom out"
            onClick={() => handleSetZoom(effectiveScale - 0.15)}
          >
            <ZoomOut size={13} />
          </button>

          <input
            type="range"
            className="cnv-zoom-slider"
            min={20}
            max={300}
            step={5}
            value={Math.min(300, Math.max(20, zoomPercent))}
            onChange={(e) => handleSetZoom(Number(e.target.value) / 100)}
            aria-label="Zoom level"
          />

          <span className="cnv-zoom-pct mono">{zoomPercent}%</span>

          <button
            type="button"
            className="cnv-zoom-icon"
            title="Zoom in"
            onClick={() => handleSetZoom(effectiveScale + 0.15)}
          >
            <ZoomIn size={13} />
          </button>

          <button
            id="canvas-zoom-fit-btn"
            type="button"
            className={`cnv-zoom-fit ${zoomMode === 'fit' ? 'active' : ''}`}
            onClick={handleFitZoom}
            title="Fit to screen"
          >
            <Maximize2 size={11} />
            <span>Fit</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
