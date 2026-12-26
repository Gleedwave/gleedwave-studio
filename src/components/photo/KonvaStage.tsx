import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
} from 'react';
import Konva from 'konva';
import { resolveEffectiveTextDirection } from '../../lib/multilingualFonts';
import {
  Ellipse,
  Group,
  Image as KonvaImage,
  Layer as KonvaLayer,
  Line,
  Rect,
  RegularPolygon,
  Stage,
  Star,
  Text as KonvaText,
  Transformer,
} from 'react-konva';
import {
  Grid3x3,
  Image as ImageIcon,
  Magnet,
  Maximize2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  blendModeToCompositeOp,
  type CanvasTheme,
  type ColorAdjustments,
  type ExportMime,
  type ImageLayer,
  type PhotoLayer,
  type ShapeLayer,
  type SnapGuide,
  type TextLayer,
} from './types';
import { useProcessedLayerImage } from './renderPipeline';
import { computeSnapForDrag, ROTATION_SNAP_ANGLES } from './snapEngine';

export interface KonvaStageHandle {
  exportImage: (options: {
    mime: ExportMime;
    quality?: number;
    pixelRatio?: number;
  }) => string | null;
  fitToScreen: (targetW?: number, targetH?: number) => void;
}

interface KonvaStageProps {
  docWidth: number;
  docHeight: number;
  backgroundColor: string;
  transparentBackground: boolean;
  layers: PhotoLayer[];
  selectedLayerId: string | null;
  adjustments: ColorAdjustments;
  bypassAdjustments?: boolean;
  theme: CanvasTheme;
  snapEnabled: boolean;
  showGrid: boolean;
  onToggleSnap: () => void;
  onToggleGrid: () => void;
  onSelectLayer: (id: string | null) => void;
  onBeginInteraction: () => void;
  onUpdateLayerLive: (id: string, patch: Partial<PhotoLayer>) => void;
  onCommitInteraction: () => void;
  onCommitLayerPatch: (id: string, patch: Partial<PhotoLayer>) => void;
  onDropFiles: (files: FileList) => void;
  onUploadImageClick?: () => void;
  onOpenStockPhotos?: () => void;
}

function createCheckerPatternCanvas(theme: CanvasTheme): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const size = 24;
  const half = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = theme === 'dark' ? '#1e2533' : '#e2e8f0';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = theme === 'dark' ? '#283142' : '#ffffff';
  ctx.fillRect(0, 0, half, half);
  ctx.fillRect(half, half, half, half);
  return c;
}

function buildFontStyleString(layer: TextLayer): string {
  const parts: string[] = [];
  if (layer.fontStyle === 'italic') parts.push('italic');
  if (layer.fontWeight >= 600) parts.push('bold');
  return parts.length > 0 ? parts.join(' ') : 'normal';
}

interface LayerNodeProps {
  layer: PhotoLayer;
  globalAdjustments: ColorAdjustments;
  bypassAdjustments: boolean;
  isEditingText: boolean;
  registerNode: (id: string, node: Konva.Group | null) => void;
  onSelect: (id: string) => void;
  onDoubleClickText: (layer: TextLayer) => void;
  onDragStart: (layer: PhotoLayer) => void;
  onDragMove: (layer: PhotoLayer, node: Konva.Group) => void;
  onDragEnd: (layer: PhotoLayer, node: Konva.Group) => void;
  onTransformStart: () => void;
  onTransformEnd: (layer: PhotoLayer, node: Konva.Group) => void;
}

function ImageLayerContent({
  layer,
  globalAdjustments,
  bypassAdjustments,
}: {
  layer: ImageLayer;
  globalAdjustments: ColorAdjustments;
  bypassAdjustments: boolean;
}) {
  const surface = useProcessedLayerImage(
    layer.src,
    globalAdjustments,
    layer.adjustments,
    layer.mask,
    layer.activeLut,
    bypassAdjustments,
  );

  return (
    <KonvaImage
      image={surface ?? undefined}
      x={layer.flipX ? layer.width : 0}
      y={layer.flipY ? layer.height : 0}
      width={layer.width}
      height={layer.height}
      scaleX={layer.flipX ? -1 : 1}
      scaleY={layer.flipY ? -1 : 1}
    />
  );
}

function ShapeLayerContent({ layer }: { layer: ShapeLayer }) {
  const w = layer.width;
  const h = layer.height;
  const fill = layer.fillEnabled && layer.shapeKind !== 'line' ? layer.fillColor : undefined;
  const stroke = layer.strokeWidth > 0 ? layer.strokeColor : undefined;
  const strokeWidth = layer.strokeWidth > 0 ? layer.strokeWidth : 0;

  return (
    <Group
      x={layer.flipX ? w : 0}
      y={layer.flipY ? h : 0}
      scaleX={layer.flipX ? -1 : 1}
      scaleY={layer.flipY ? -1 : 1}
    >
      {/* Transparent hit-box ensures accurate Konva Transformer bounds for all vector shapes */}
      <Rect width={w} height={h} fill="rgba(0,0,0,0)" />

      {layer.shapeKind === 'rect' && (
        <Rect width={w} height={h} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      )}

      {layer.shapeKind === 'rounded-rect' && (
        <Rect
          width={w}
          height={h}
          cornerRadius={Math.min(layer.cornerRadius, Math.min(w, h) / 2)}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      )}

      {layer.shapeKind === 'ellipse' && (
        <Ellipse
          x={w / 2}
          y={h / 2}
          radiusX={Math.max(1, w / 2)}
          radiusY={Math.max(1, h / 2)}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      )}

      {layer.shapeKind === 'triangle' && (
        <Line
          points={[w / 2, 0, w, h, 0, h]}
          closed
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          lineJoin="round"
        />
      )}

      {layer.shapeKind === 'polygon' && (
        <RegularPolygon
          x={w / 2}
          y={h / 2}
          sides={Math.max(3, Math.round(layer.sides ?? 6))}
          radius={Math.max(4, Math.min(w, h) / 2)}
          scaleX={w / Math.max(1, Math.min(w, h))}
          scaleY={h / Math.max(1, Math.min(w, h))}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      )}

      {layer.shapeKind === 'star' && (
        <Star
          x={w / 2}
          y={h / 2}
          numPoints={Math.max(3, Math.round(layer.sides ?? 5))}
          innerRadius={Math.max(2, Math.min(w, h) * 0.22)}
          outerRadius={Math.max(4, Math.min(w, h) * 0.5)}
          scaleX={w / Math.max(1, Math.min(w, h))}
          scaleY={h / Math.max(1, Math.min(w, h))}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      )}

      {layer.shapeKind === 'line' && (
        <Line
          points={[0, h / 2, w, h / 2]}
          stroke={layer.strokeWidth > 0 ? layer.strokeColor : layer.fillColor}
          strokeWidth={Math.max(2, layer.strokeWidth || 4)}
          lineCap="round"
        />
      )}
    </Group>
  );
}

function PhotoLayerNode({
  layer,
  globalAdjustments,
  bypassAdjustments,
  isEditingText,
  registerNode,
  onSelect,
  onDoubleClickText,
  onDragStart,
  onDragMove,
  onDragEnd,
  onTransformStart,
  onTransformEnd,
}: LayerNodeProps) {
  const shadow = layer.shadow;
  const shadowEnabled = Boolean(shadow?.enabled);

  return (
    <Group
      ref={(node) => registerNode(layer.id, node)}
      id={layer.id}
      name="photo-layer-node"
      x={layer.x + layer.width / 2}
      y={layer.y + layer.height / 2}
      offsetX={layer.width / 2}
      offsetY={layer.height / 2}
      width={layer.width}
      height={layer.height}
      rotation={layer.rotation}
      visible={layer.visible}
      opacity={Math.max(0, Math.min(1, layer.opacity / 100))}
      globalCompositeOperation={blendModeToCompositeOp(layer.blendMode)}
      draggable={!layer.locked && !isEditingText}
      listening={!layer.locked}
      shadowEnabled={shadowEnabled}
      shadowColor={shadow?.color ?? '#000000'}
      shadowBlur={shadow?.blur ?? 16}
      shadowOffsetX={shadow?.offsetX ?? 0}
      shadowOffsetY={shadow?.offsetY ?? 6}
      shadowOpacity={shadow?.opacity ?? 0.35}
      onMouseDown={(e) => {
        if (layer.locked) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onTap={(e) => {
        if (layer.locked) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onDblClick={(e) => {
        if (layer.locked || layer.kind !== 'text') return;
        e.cancelBubble = true;
        onDoubleClickText(layer);
      }}
      onDblTap={(e) => {
        if (layer.locked || layer.kind !== 'text') return;
        e.cancelBubble = true;
        onDoubleClickText(layer);
      }}
      onDragStart={() => onDragStart(layer)}
      onDragMove={(e) => onDragMove(layer, e.target as unknown as Konva.Group)}
      onDragEnd={(e) => onDragEnd(layer, e.target as unknown as Konva.Group)}
      onTransformStart={onTransformStart}
      onTransformEnd={(e) => onTransformEnd(layer, e.target as unknown as Konva.Group)}
    >
      {layer.kind === 'image' && (
        <ImageLayerContent
          layer={layer}
          globalAdjustments={globalAdjustments}
          bypassAdjustments={bypassAdjustments}
        />
      )}

      {layer.kind === 'shape' && <ShapeLayerContent layer={layer} />}

      {layer.kind === 'text' && (
        <Group
          x={layer.flipX ? layer.width : 0}
          y={layer.flipY ? layer.height : 0}
          scaleX={layer.flipX ? -1 : 1}
          scaleY={layer.flipY ? -1 : 1}
          visible={!isEditingText}
        >
          <Rect width={layer.width} height={layer.height} fill="rgba(0,0,0,0)" />
          <KonvaText
            text={layer.text}
            width={layer.width}
            height={layer.height}
            fontFamily={layer.fontFamily}
            fontSize={layer.fontSize}
            fontStyle={buildFontStyleString(layer)}
            fill={layer.color}
            align={layer.align}
            direction={resolveEffectiveTextDirection(
              layer.text,
              layer.direction,
              layer.fontFamily,
            )}
            lineHeight={layer.lineHeight}
            letterSpacing={layer.letterSpacing}
            stroke={layer.strokeWidth && layer.strokeWidth > 0 ? layer.strokeColor : undefined}
            strokeWidth={layer.strokeWidth && layer.strokeWidth > 0 ? layer.strokeWidth : 0}
            wrap="word"
          />
        </Group>
      )}
    </Group>
  );
}

export const KonvaStage = forwardRef<KonvaStageHandle, KonvaStageProps>(function KonvaStage(
  {
    docWidth,
    docHeight,
    backgroundColor,
    transparentBackground,
    layers,
    selectedLayerId,
    adjustments,
    bypassAdjustments = false,
    theme,
    snapEnabled,
    showGrid,
    onToggleSnap,
    onToggleGrid,
    onSelectLayer,
    onBeginInteraction,
    onUpdateLayerLive,
    onCommitInteraction,
    onCommitLayerPatch,
    onDropFiles,
    onUploadImageClick,
    onOpenStockPhotos,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const mainLayerRef = useRef<Konva.Layer | null>(null);
  const artboardGroupRef = useRef<Konva.Group | null>(null);
  const checkerRectRef = useRef<Konva.Rect | null>(null);
  const exportBgRectRef = useRef<Konva.Rect | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const nodeRefs = useRef<Map<string, Konva.Group>>(new Map());

  const [viewportSize, setViewportSize] = useState({ width: 960, height: 640 });
  const [zoom, setZoom] = useState(0.65);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingTextDraft, setEditingTextDraft] = useState('');

  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const checkerCanvas = useMemo(() => createCheckerPatternCanvas(theme), [theme]);

  const registerNode = useCallback((id: string, node: Konva.Group | null) => {
    if (node) nodeRefs.current.set(id, node);
    else nodeRefs.current.delete(id);
  }, []);

  const didFitRef = useRef(false);

  // Measure viewport container cleanly via ResizeObserver and auto-fit on first real layout
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const vw = Math.floor(rect.width);
        const vh = Math.floor(rect.height);
        setViewportSize({ width: vw, height: vh });
        if (!didFitRef.current) {
          didFitRef.current = true;
          const pad = 48;
          const availW = Math.max(160, vw - pad);
          const availH = Math.max(160, vh - pad);
          const nextZoom = Math.min(
            availW / Math.max(1, docWidth),
            availH / Math.max(1, docHeight),
            1,
          );
          setZoom(Math.max(0.15, Math.min(4, Number(nextZoom.toFixed(3)))));
          setPan({ x: 0, y: 0 });
        }
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [docWidth, docHeight]);

  const fitToScreen = useCallback(
    (targetW = docWidth, targetH = docHeight) => {
      const el = containerRef.current;
      const vw = el?.clientWidth || viewportSize.width;
      const vh = el?.clientHeight || viewportSize.height;
      const pad = 48;
      const availW = Math.max(160, vw - pad);
      const availH = Math.max(160, vh - pad);
      const nextZoom = Math.min(availW / Math.max(1, targetW), availH / Math.max(1, targetH), 1);
      setZoom(Math.max(0.15, Math.min(4, Number(nextZoom.toFixed(3)))));
      setPan({ x: 0, y: 0 });
    },
    [docWidth, docHeight, viewportSize.width, viewportSize.height],
  );

  // Spacebar hand/pan mode
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        setIsPanning(false);
        panStartRef.current = null;
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  // Attach Konva Transformer to the currently selected unlocked visible layer
  const selectedLayer = useMemo(
    () => layers.find((l) => l.id === selectedLayerId) ?? null,
    [layers, selectedLayerId],
  );

  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (
      !selectedLayer ||
      selectedLayer.locked ||
      !selectedLayer.visible ||
      editingTextId === selectedLayer.id
    ) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }
    const node = nodeRefs.current.get(selectedLayer.id);
    if (node) {
      tr.nodes([node]);
      tr.getLayer()?.batchDraw();
    } else {
      tr.nodes([]);
    }
  }, [selectedLayer, layers, editingTextId]);

  // Expose pixel-exact PNG/JPG export & fitToScreen via ref
  useImperativeHandle(
    ref,
    () => ({
      fitToScreen,
      exportImage: ({ mime, quality = 0.92, pixelRatio = 1 }) => {
        const layer = mainLayerRef.current;
        const artboard = artboardGroupRef.current;
        const tr = transformerRef.current;
        const checker = checkerRectRef.current;
        const exportBg = exportBgRectRef.current;
        if (!layer || !artboard) return null;

        // Snapshot current viewport transform & chrome visibility
        const prevPos = { x: layer.x(), y: layer.y() };
        const prevScale = { x: layer.scaleX(), y: layer.scaleY() };
        const prevTrVisible = tr ? tr.visible() : false;
        const prevCheckerVisible = checker ? checker.visible() : false;
        const prevExportBgVisible = exportBg ? exportBg.visible() : false;

        try {
          if (tr) tr.visible(false);
          if (checker) checker.visible(false);

          // For JPEG, always guarantee an opaque backdrop (white fallback if canvas was transparent)
          if (exportBg) {
            if (mime === 'image/jpeg' && transparentBackground) {
              exportBg.fill('#ffffff');
              exportBg.visible(true);
            } else {
              exportBg.fill(backgroundColor);
              exportBg.visible(!transparentBackground);
            }
          }

          // Reset layer transform to 1:1 document pixels synchronously for pixel-exact export
          layer.position({ x: 0, y: 0 });
          layer.scale({ x: 1, y: 1 });
          layer.draw();

          return artboard.toDataURL({
            x: 0,
            y: 0,
            width: docWidth,
            height: docHeight,
            pixelRatio,
            mimeType: mime,
            quality: mime === 'image/jpeg' ? quality : undefined,
          });
        } finally {
          layer.position(prevPos);
          layer.scale(prevScale);
          if (tr) tr.visible(prevTrVisible);
          if (checker) checker.visible(prevCheckerVisible);
          if (exportBg) {
            exportBg.fill(backgroundColor);
            exportBg.visible(prevExportBgVisible);
          }
          layer.batchDraw();
        }
      },
    }),
    [fitToScreen, docWidth, docHeight, backgroundColor, transparentBackground],
  );

  const artboardX = Math.round((viewportSize.width - docWidth * zoom) / 2 + pan.x);
  const artboardY = Math.round((viewportSize.height - docHeight * zoom) / 2 + pan.y);

  // Drag & snap handlers
  const handleNodeDragStart = useCallback(() => {
    onBeginInteraction();
    setSnapGuides([]);
  }, [onBeginInteraction]);

  const handleNodeDragMove = useCallback(
    (layer: PhotoLayer, node: Konva.Group) => {
      const candX = node.x() - layer.width / 2;
      const candY = node.y() - layer.height / 2;

      if (snapEnabled) {
        const threshold = Math.max(4, 7 / zoom);
        const snapped = computeSnapForDrag({
          movingId: layer.id,
          candidate: {
            x: candX,
            y: candY,
            width: layer.width,
            height: layer.height,
          },
          docWidth,
          docHeight,
          layers,
          threshold,
        });
        node.x(snapped.x + layer.width / 2);
        node.y(snapped.y + layer.height / 2);
        setSnapGuides(snapped.guides);
        onUpdateLayerLive(layer.id, {
          x: Math.round(snapped.x),
          y: Math.round(snapped.y),
        });
      } else {
        setSnapGuides([]);
        onUpdateLayerLive(layer.id, {
          x: Math.round(candX),
          y: Math.round(candY),
        });
      }
    },
    [snapEnabled, zoom, docWidth, docHeight, layers, onUpdateLayerLive],
  );

  const handleNodeDragEnd = useCallback(
    (layer: PhotoLayer, node: Konva.Group) => {
      const nextX = Math.round(node.x() - layer.width / 2);
      const nextY = Math.round(node.y() - layer.height / 2);
      setSnapGuides([]);
      onUpdateLayerLive(layer.id, { x: nextX, y: nextY });
      onCommitInteraction();
    },
    [onUpdateLayerLive, onCommitInteraction],
  );

  const handleNodeTransformStart = useCallback(() => {
    onBeginInteraction();
  }, [onBeginInteraction]);

  const handleNodeTransformEnd = useCallback(
    (layer: PhotoLayer, node: Konva.Group) => {
      const sx = Math.abs(node.scaleX());
      const sy = Math.abs(node.scaleY());
      const nextW = Math.max(16, Math.round(layer.width * sx));
      const nextH = Math.max(16, Math.round(layer.height * sy));
      const nextX = Math.round(node.x() - nextW / 2);
      const nextY = Math.round(node.y() - nextH / 2);
      const nextRot = Math.round(node.rotation() * 10) / 10;

      // Normalize Konva scale back to 1 so state dimensions remain authoritative
      node.scaleX(1);
      node.scaleY(1);

      const patch: Partial<PhotoLayer> = {
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
        rotation: nextRot,
      };

      if (layer.kind === 'text' && Math.abs(sy - 1) > 0.01) {
        (patch as Partial<TextLayer>).fontSize = Math.max(
          8,
          Math.min(600, Math.round(layer.fontSize * sy)),
        );
      }

      onUpdateLayerLive(layer.id, patch);
      onCommitInteraction();
    },
    [onUpdateLayerLive, onCommitInteraction],
  );

  // Double-click inline text edit
  const handleDoubleClickText = useCallback((layer: TextLayer) => {
    setEditingTextId(layer.id);
    setEditingTextDraft(layer.text);
  }, []);

  const commitInlineTextEdit = useCallback(() => {
    if (!editingTextId) return;
    const id = editingTextId;
    const text = editingTextDraft;
    setEditingTextId(null);
    onCommitLayerPatch(id, { text });
  }, [editingTextId, editingTextDraft, onCommitLayerPatch]);

  const editingTextLayer = useMemo(
    () =>
      editingTextId
        ? ((layers.find((l) => l.id === editingTextId && l.kind === 'text') as TextLayer) ?? null)
        : null,
    [editingTextId, layers],
  );

  // Wheel zoom (Ctrl/Cmd + wheel or trackpad pinch; plain wheel pans vertically/horizontally)
  const handleWheel = useCallback(
    (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();
      if (e.evt.ctrlKey || e.evt.metaKey) {
        const factor = e.evt.deltaY > 0 ? 0.92 : 1.08;
        setZoom((z) => Math.max(0.15, Math.min(4, Number((z * factor).toFixed(3)))));
      } else {
        setPan((p) => ({
          x: p.x - e.evt.deltaX * 0.75,
          y: p.y - e.evt.deltaY * 0.75,
        }));
      }
    },
    [],
  );

  // Viewport panning via Space+drag or middle mouse button
  const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (spacePressed || e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleContainerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.clientX;
    const dy = e.clientY - panStartRef.current.clientY;
    setPan({
      x: panStartRef.current.panX + dx,
      y: panStartRef.current.panY + dy,
    });
  };

  const handleContainerPointerUp = () => {
    if (panStartRef.current) {
      panStartRef.current = null;
      setIsPanning(false);
    }
  };

  // Drag-and-drop image import
  const handleDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: ReactDragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) setIsDraggingFile(false);
  };

  const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`photo-stage-viewport ${spacePressed || isPanning ? 'is-panning' : ''}`}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={handleContainerPointerUp}
      onPointerLeave={handleContainerPointerUp}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <Stage
        ref={stageRef}
        width={viewportSize.width}
        height={viewportSize.height}
        onWheel={handleWheel}
        onMouseDown={(e) => {
          if (spacePressed || e.evt.button === 1) return;
          const clickedOnEmpty =
            e.target === e.target.getStage() ||
            e.target.name() === 'artboard-backdrop' ||
            e.target.name() === 'artboard-checker';
          if (clickedOnEmpty) {
            onSelectLayer(null);
          }
        }}
      >
        {/* Main artboard + Transformer layer */}
        <KonvaLayer
          ref={mainLayerRef}
          x={artboardX}
          y={artboardY}
          scaleX={zoom}
          scaleY={zoom}
        >
          {/* Artboard outer drop shadow */}
          <Rect
            x={0}
            y={0}
            width={docWidth}
            height={docHeight}
            fill="transparent"
            shadowColor="rgba(2, 6, 23, 0.55)"
            shadowBlur={28 / zoom}
            shadowOffsetY={10 / zoom}
            listening={false}
          />

          {/* Clipped artboard content */}
          <Group
            ref={artboardGroupRef}
            clipX={0}
            clipY={0}
            clipWidth={docWidth}
            clipHeight={docHeight}
          >
            {/* Transparency checkerboard (hidden during export) */}
            <Rect
              ref={checkerRectRef}
              name="artboard-checker"
              x={0}
              y={0}
              width={docWidth}
              height={docHeight}
              fillPatternImage={
                (checkerCanvas as unknown as HTMLImageElement | null) ?? undefined
              }
              fillPatternRepeat="repeat"
            />

            {/* Artboard solid background color */}
            <Rect
              ref={exportBgRectRef}
              name="artboard-backdrop"
              x={0}
              y={0}
              width={docWidth}
              height={docHeight}
              fill={backgroundColor}
              visible={!transparentBackground}
            />

            {/* User layers rendered bottom-to-top */}
            {layers.map((layer) => (
              <PhotoLayerNode
                key={layer.id}
                layer={layer}
                globalAdjustments={adjustments}
                bypassAdjustments={bypassAdjustments}
                isEditingText={editingTextId === layer.id}
                registerNode={registerNode}
                onSelect={onSelectLayer}
                onDoubleClickText={handleDoubleClickText}
                onDragStart={handleNodeDragStart}
                onDragMove={handleNodeDragMove}
                onDragEnd={handleNodeDragEnd}
                onTransformStart={handleNodeTransformStart}
                onTransformEnd={handleNodeTransformEnd}
              />
            ))}
          </Group>

          {/* Subtle artboard outline */}
          <Rect
            x={0}
            y={0}
            width={docWidth}
            height={docHeight}
            stroke={theme === 'dark' ? 'rgba(148, 163, 184, 0.35)' : 'rgba(15, 23, 42, 0.22)'}
            strokeWidth={1 / zoom}
            listening={false}
          />

          {/* Interactive Konva Transformer (drag, 8-point resize, rotate with angle snaps) */}
          <Transformer
            ref={transformerRef}
            rotateEnabled
            rotationSnaps={snapEnabled ? ROTATION_SNAP_ANGLES : []}
            rotationSnapTolerance={4}
            anchorSize={9}
            anchorCornerRadius={2}
            anchorStroke="#2563eb"
            anchorFill="#ffffff"
            borderStroke="#3b82f6"
            borderStrokeWidth={1.5}
            padding={2}
            flipEnabled={false}
            boundBoxFunc={(oldBox, newBox) => {
              if (Math.abs(newBox.width) < 12 || Math.abs(newBox.height) < 12) {
                return oldBox;
              }
              return newBox;
            }}
          />
        </KonvaLayer>

        {/* Non-listening overlay layer: optional Grid + live magnetic Snap Guides */}
        <KonvaLayer
          x={artboardX}
          y={artboardY}
          scaleX={zoom}
          scaleY={zoom}
          listening={false}
        >
          {showGrid && (
            <>
              {[1 / 3, 2 / 3].map((f) => (
                <Line
                  key={`gv-${f}`}
                  points={[docWidth * f, 0, docWidth * f, docHeight]}
                  stroke="rgba(56, 189, 248, 0.42)"
                  strokeWidth={1 / zoom}
                  dash={[5 / zoom, 5 / zoom]}
                />
              ))}
              {[1 / 3, 2 / 3].map((f) => (
                <Line
                  key={`gh-${f}`}
                  points={[0, docHeight * f, docWidth, docHeight * f]}
                  stroke="rgba(56, 189, 248, 0.42)"
                  strokeWidth={1 / zoom}
                  dash={[5 / zoom, 5 / zoom]}
                />
              ))}
            </>
          )}

          {snapGuides.map((guide, idx) => {
            const color =
              guide.kind === 'canvas-center'
                ? '#f43f5e'
                : guide.kind === 'canvas-edge'
                  ? '#38bdf8'
                  : '#a855f7';
            const points =
              guide.orientation === 'V'
                ? [guide.position, guide.start, guide.position, guide.end]
                : [guide.start, guide.position, guide.end, guide.position];
            return (
              <Line
                key={`snap-${guide.orientation}-${idx}`}
                points={points}
                stroke={color}
                strokeWidth={1.25 / zoom}
                dash={[5 / zoom, 4 / zoom]}
              />
            );
          })}
        </KonvaLayer>
      </Stage>

      {/* Inline Text Editor Overlay (on double-click of any TextLayer) */}
      {editingTextLayer && (
        <textarea
          autoFocus
          dir={editingTextLayer.direction ?? 'auto'}
          className="photo-inline-text-editor"
          value={editingTextDraft}
          onChange={(e) => setEditingTextDraft(e.target.value)}
          onBlur={commitInlineTextEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
              e.preventDefault();
              commitInlineTextEdit();
            }
          }}
          style={{
            left: artboardX + editingTextLayer.x * zoom,
            top: artboardY + editingTextLayer.y * zoom,
            width: Math.max(80, editingTextLayer.width * zoom),
            height: Math.max(36, editingTextLayer.height * zoom),
            fontFamily: editingTextLayer.fontFamily,
            fontSize: `${editingTextLayer.fontSize * zoom}px`,
            fontWeight: editingTextLayer.fontWeight,
            fontStyle: editingTextLayer.fontStyle,
            color: editingTextLayer.color,
            textAlign: editingTextLayer.align,
            lineHeight: editingTextLayer.lineHeight,
            letterSpacing: `${editingTextLayer.letterSpacing * zoom}px`,
            transform: `rotate(${editingTextLayer.rotation}deg)`,
          }}
        />
      )}

      {/* Empty Stage CTA (shown when document has no layers) */}
      {layers.length === 0 && (onUploadImageClick || onOpenStockPhotos) && (
        <div className="photo-empty-stage-cta">
          <div className="photo-empty-stage-card">
            <ImageIcon size={24} style={{ color: 'var(--accent, #2563eb)' }} />
            <h3>Start Editing a Photo</h3>
            <p>
              Import a local image or pick from our open-source Stock Photo Library
              for WebGL2 LUTs, adjustments, and background removal.
            </p>
            <div className="photo-empty-stage-actions">
              {onUploadImageClick && (
                <button
                  id="photo-empty-upload-btn"
                  type="button"
                  className="btn btn-sm"
                  onClick={onUploadImageClick}
                >
                  <Upload size={13} /> Upload Image
                </button>
              )}
              {onOpenStockPhotos && (
                <button
                  id="photo-empty-stock-btn"
                  type="button"
                  className="btn btn-sm btn-accent"
                  onClick={onOpenStockPhotos}
                >
                  <ImageIcon size={13} /> Stock Photos
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Drag-and-Drop Photo Overlay */}
      {isDraggingFile && (
        <div className="photo-drop-overlay">
          <Upload size={28} />
          <strong>Drop image onto canvas</strong>
          <span>PNG, JPG, WebP, or SVG added as a new Konva layer</span>
        </div>
      )}

      {/* Bottom Floating Stage HUD */}
      <div className="photo-stage-hud">
        <span className="photo-hud-dim mono">
          {docWidth} × {docHeight}px
        </span>
        <div className="photo-hud-sep" />
        <button
          id="photo-snap-toggle"
          type="button"
          className={`photo-hud-btn ${snapEnabled ? 'active' : ''}`}
          onClick={onToggleSnap}
          title="Toggle magnetic snap guides"
        >
          <Magnet size={13} />
          <span>Snap</span>
        </button>
        <button
          id="photo-grid-toggle"
          type="button"
          className={`photo-hud-btn ${showGrid ? 'active' : ''}`}
          onClick={onToggleGrid}
          title="Toggle rule-of-thirds grid"
        >
          <Grid3x3 size={13} />
          <span>Grid</span>
        </button>
        <div className="photo-hud-sep" />
        <button
          type="button"
          className="photo-hud-icon"
          onClick={() => setZoom((z) => Math.max(0.15, Number((z / 1.15).toFixed(3))))}
          title="Zoom out"
          aria-label="Zoom out"
        >
          <ZoomOut size={13} />
        </button>
        <button
          type="button"
          className="photo-hud-zoom mono"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          title="Reset to 100%"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="photo-hud-icon"
          onClick={() => setZoom((z) => Math.min(4, Number((z * 1.15).toFixed(3))))}
          title="Zoom in"
          aria-label="Zoom in"
        >
          <ZoomIn size={13} />
        </button>
        <button
          id="photo-fit-btn"
          type="button"
          className="photo-hud-icon"
          onClick={() => fitToScreen()}
          title="Fit canvas to viewport (0)"
          aria-label="Fit canvas to viewport"
        >
          <Maximize2 size={13} />
        </button>
      </div>
    </div>
  );
});
