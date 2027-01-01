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
import type { CanvasExpandPadding } from '../../features/photo/canvasExpand';
import {
  Arrow,
  Circle as KonvaCircle,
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
  Check,
  Grid3x3,
  Hand,
  Image as ImageIcon,
  Magnet,
  Maximize2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  applyTextCaseTransform,
  blendModeToCompositeOp,
  DEFAULT_ADJUSTMENTS,
  type BackgroundGradientConfig,
  type CanvasTheme,
  type ColorAdjustments,
  type CropAspectPreset,
  type CropRect,
  type DocumentBorderConfig,
  type ExportMime,
  type ImageLayer,
  type ObjectRemovalMode,
  type PhotoLayer,
  type PhotoLocalMask,
  type RetouchBrushSettings,
  type RetouchTool,
  type ShapeLayer,
  type SmartSelectPoint,
  type SnapGuide,
  type TextLayer,
} from './types';
import { loadHtmlImage, mergeAdjustments, useProcessedLayerImage } from './renderPipeline';
import { computeSnapForDrag, ROTATION_SNAP_ANGLES } from './snapEngine';
import {
  applyBrushStroke,
  applyCloneStamp,
  applyEraserStroke,
  applySpotHeal,
  buildFrameMaskClipFunc,
  computeMagicWandSelection,
  type MagicWandSelection,
  type Point2D,
} from './retouchEngine';
import { MaskCanvasOverlay } from './MaskCanvasOverlay';

export interface KonvaViewportMetrics {
  zoom: number;
  panX: number;
  panY: number;
  viewportWidth: number;
  viewportHeight: number;
  artboardX: number;
  artboardY: number;
  docWidth: number;
  docHeight: number;
}

export interface KonvaStageHandle {
  exportImage: (options: {
    mime: ExportMime;
    quality?: number;
    pixelRatio?: number;
  }) => string | null;
  fitToScreen: (targetW?: number, targetH?: number) => void;
  setZoomPreset: (preset: 'fit' | 'fill' | number) => void;
  setPan: (x: number, y: number) => void;
  getViewportCenter: () => { x: number; y: number };
}

interface KonvaStageProps {
  docWidth: number;
  docHeight: number;
  backgroundColor: string;
  transparentBackground: boolean;
  backgroundGradient?: BackgroundGradientConfig;
  border?: DocumentBorderConfig;
  layers: PhotoLayer[];
  selectedLayerId: string | null;
  adjustments: ColorAdjustments;
  bypassAdjustments?: boolean;
  theme: CanvasTheme;
  snapEnabled: boolean;
  showGrid: boolean;
  activeTool: RetouchTool;
  objectRemovalMode?: ObjectRemovalMode;
  objectRemovalOp?: 'add' | 'subtract';
  onChangeObjectRemovalOp?: (op: 'add' | 'subtract') => void;
  smartSelectMaskCanvas?: HTMLCanvasElement | null;
  smartSelectOverlayCanvas?: HTMLCanvasElement | null;
  smartSelectPoints?: readonly SmartSelectPoint[];
  smartSelectLayerId?: string | null;
  smartSelectBusy?: boolean;
  onSmartSelectClick?: (
    layerId: string,
    sourceCanvas: HTMLCanvasElement,
    normalizedX: number,
    normalizedY: number,
    isNegative: boolean,
  ) => void;
  onRefineSmartSelectMask?: (layerId: string, nextMaskCanvas: HTMLCanvasElement) => void;
  onClearSmartSelect?: () => void;
  onConfirmSmartSelectRemoval?: () => void;
  lensBlurPreview?: { layerId: string; canvas: HTMLCanvasElement; tick: number } | null;
  onPickLensFocusPoint?: (normalizedX: number, normalizedY: number) => void;
  depthRelight?: {
    enabled: boolean;
    lightX: number;
    lightY: number;
    lightColor: string;
    radius: number;
  } | null;
  depthRelightPreview?: { layerId: string; canvas: HTMLCanvasElement; tick: number } | null;
  onMoveRelightPin?: (normalizedX: number, normalizedY: number) => void;
  faceRestorePreview?: { layerId: string; canvas: HTMLCanvasElement; tick: number } | null;
  aiDenoisePreview?: { layerId: string; canvas: HTMLCanvasElement; tick: number } | null;
  colorizePreview?: { layerId: string; canvas: HTMLCanvasElement; tick: number } | null;
  scratchRepairPreview?: { layerId: string; canvas: HTMLCanvasElement; tick: number } | null;
  originalSrcByLayer?: Record<string, string>;
  brushSettings: RetouchBrushSettings;
  cloneSourcePickMode: boolean;
  onCloneSourcePicked: () => void;
  magicSelection: MagicWandSelection | null;
  onMagicSelectionChange: (sel: MagicWandSelection | null) => void;
  cropRect: CropRect | null;
  cropAspect: CropAspectPreset;
  onCropRectChange: (rect: CropRect) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  expandPreview?: { layerId: string; padding: CanvasExpandPadding } | null;
  straightenPreviewDeg?: number;
  activeLocalMask?: PhotoLocalMask | null;
  showMaskOverlay?: boolean;
  maskOverlayStyle?: 'rubylith' | 'bw';
  maskBrushRadius?: number;
  onUpdateLocalMask?: (id: string, patch: Partial<PhotoLocalMask>, recordHistory?: boolean) => void;
  onSampleWhiteBalance?: (r: number, g: number, b: number) => void;
  onSamplePointColor?: (r: number, g: number, b: number) => void;
  onSampleMaskColor?: (r01: number, g01: number, b01: number) => void;
  onSampleMaskRegion?: (
    u0: number,
    v0: number,
    u1?: number,
    v1?: number,
    isSubtract?: boolean,
  ) => void;
  onPaintMaskBrushDab?: (u: number, v: number, r: number) => void;
  onPaintSkinSmoothDab?: (u: number, v: number, r: number) => void;
  onToggleSnap: () => void;
  onToggleGrid: () => void;
  onTogglePanTool: () => void;
  onOpenResize: () => void;
  onSelectLayer: (id: string | null) => void;
  onBeginInteraction: () => void;
  onUpdateLayerLive: (id: string, patch: Partial<PhotoLayer>) => void;
  onCommitInteraction: () => void;
  onCommitLayerPatch: (id: string, patch: Partial<PhotoLayer>) => void;
  onCommitRetouchImage: (layerId: string, dataUrl: string, w: number, h: number) => void;
  onCommitLayerMask?: (layerId: string, maskDataUrl: string, w: number, h: number) => void;
  onDropFiles: (files: FileList) => void;
  disableLocalDropOverlay?: boolean;
  onUploadImageClick?: () => void;
  onOpenStockPhotos?: () => void;
  mobileMode?: boolean;
  desktopProMode?: boolean;
  onPressHoldBeforeChange?: (holding: boolean) => void;
  onViewportChange?: (metrics: KonvaViewportMetrics) => void;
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

function buildTextDecoration(layer: TextLayer): string {
  const parts: string[] = [];
  if (layer.underline) parts.push('underline');
  if (layer.strikethrough) parts.push('line-through');
  return parts.join(' ');
}

function getAspectRatioNumber(preset: CropAspectPreset): number | null {
  switch (preset) {
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    case '3:2':
      return 3 / 2;
    default:
      return null;
  }
}

interface LayerNodeProps {
  layer: PhotoLayer;
  globalAdjustments: ColorAdjustments;
  bypassAdjustments: boolean;
  isEditingText: boolean;
  isSelectTool: boolean;
  allowTransform?: boolean;
  liveRetouchCanvas: HTMLCanvasElement | null;
  originalSrc?: string;
  straightenDeg: number;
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
  liveRetouchCanvas,
  originalSrc,
}: {
  layer: ImageLayer;
  globalAdjustments: ColorAdjustments;
  bypassAdjustments: boolean;
  liveRetouchCanvas: HTMLCanvasElement | null;
  originalSrc?: string;
}) {
  const effectiveSrc = bypassAdjustments && originalSrc ? originalSrc : layer.src;
  const surface = useProcessedLayerImage(
    effectiveSrc,
    globalAdjustments,
    layer.adjustments,
    layer.mask,
    layer.activeLut,
    bypassAdjustments,
    layer.localMasks,
    layer.skyConfig,
    layer.skyForegroundMatch,
    layer.skinSmooth,
  );

  const [fallbackImg, setFallbackImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let active = true;
    loadHtmlImage(effectiveSrc)
      .then((img) => {
        if (active) setFallbackImg(img);
      })
      .catch(() => {
        if (active) setFallbackImg(null);
      });
    return () => {
      active = false;
    };
  }, [effectiveSrc]);

  const validSurface = useMemo(() => {
    if (!surface) return null;
    const sw = surface instanceof HTMLImageElement ? surface.naturalWidth : surface.width;
    const sh = surface instanceof HTMLImageElement ? surface.naturalHeight : surface.height;
    return sw > 0 && sh > 0 ? surface : null;
  }, [surface]);

  const imageSource =
    (bypassAdjustments ? null : liveRetouchCanvas) ?? validSurface ?? fallbackImg ?? undefined;
  const clipFunc = useMemo(
    () => buildFrameMaskClipFunc(layer.frameMask, layer.width, layer.height),
    [layer.frameMask, layer.width, layer.height],
  );

  const w = layer.width;
  const h = layer.height;

  return (
    <Group>
      {/* Decorative Polaroid / Device Mockup backing */}
      {layer.frameMask === 'polaroid' && (
        <Rect
          width={w}
          height={h}
          fill="#ffffff"
          cornerRadius={6}
          shadowColor="rgba(0,0,0,0.35)"
          shadowBlur={16}
          shadowOffsetY={6}
        />
      )}
      {layer.frameMask === 'phone' && (() => {
        const pw = Math.min(w, h * 0.54);
        const ph = Math.min(h, pw / 0.54);
        const px = (w - pw) / 2;
        const py = (h - ph) / 2;
        return (
          <Rect
            x={px - 10}
            y={py - 12}
            width={pw + 20}
            height={ph + 24}
            fill="#0f172a"
            stroke="#475569"
            strokeWidth={3}
            cornerRadius={Math.min(pw, ph) * 0.14}
          />
        );
      })()}
      {layer.frameMask === 'laptop' && (() => {
        const lw = w * 0.88;
        const lh = Math.min(h * 0.72, lw * 0.62);
        const lx = (w - lw) / 2;
        const ly = (h - lh) * 0.42;
        return (
          <>
            <Rect
              x={lx - 12}
              y={ly - 12}
              width={lw + 24}
              height={lh + 24}
              fill="#0f172a"
              stroke="#475569"
              strokeWidth={3}
              cornerRadius={16}
            />
            <Rect
              x={lx - 34}
              y={ly + lh + 12}
              width={lw + 68}
              height={16}
              fill="#334155"
              cornerRadius={[2, 2, 10, 10]}
            />
          </>
        );
      })()}

      <Group clipFunc={clipFunc}>
        <KonvaImage
          image={imageSource}
          x={layer.flipX ? w : 0}
          y={layer.flipY ? h : 0}
          width={w}
          height={h}
          scaleX={layer.flipX ? -1 : 1}
          scaleY={layer.flipY ? -1 : 1}
        />
      </Group>
    </Group>
  );
}

function ShapeLayerContent({ layer }: { layer: ShapeLayer }) {
  const w = layer.width;
  const h = layer.height;
  const fill =
    layer.fillEnabled && layer.shapeKind !== 'line' && layer.shapeKind !== 'arrow'
      ? layer.fillColor
      : undefined;
  const stroke = layer.strokeWidth > 0 ? layer.strokeColor : undefined;
  const strokeWidth = layer.strokeWidth > 0 ? layer.strokeWidth : 0;

  return (
    <Group
      x={layer.flipX ? w : 0}
      y={layer.flipY ? h : 0}
      scaleX={layer.flipX ? -1 : 1}
      scaleY={layer.flipY ? -1 : 1}
    >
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

      {layer.shapeKind === 'badge' && (
        <Rect
          width={w}
          height={h}
          cornerRadius={Math.min(w, h) / 2}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      )}

      {layer.shapeKind === 'circle' && (
        <KonvaCircle
          x={w / 2}
          y={h / 2}
          radius={Math.max(2, Math.min(w, h) / 2)}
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

      {layer.shapeKind === 'arrow' && (
        <Arrow
          points={[0, h / 2, w, h / 2]}
          stroke={layer.strokeWidth > 0 ? layer.strokeColor : layer.fillColor}
          fill={layer.strokeWidth > 0 ? layer.strokeColor : layer.fillColor}
          strokeWidth={Math.max(3, layer.strokeWidth || 5)}
          pointerLength={Math.max(12, Math.min(28, h * 0.5))}
          pointerWidth={Math.max(12, Math.min(28, h * 0.5))}
          lineCap="round"
        />
      )}
    </Group>
  );
}

function TextLayerContent({
  layer,
  isEditingText,
}: {
  layer: TextLayer;
  isEditingText: boolean;
}) {
  const displayText = applyTextCaseTransform(layer.text, layer.textTransform);
  const isGrad = layer.fillType === 'gradient';
  const angleRad = ((layer.gradientAngle ?? 90) * Math.PI) / 180;
  const cx = layer.width / 2;
  const cy = layer.height / 2;
  const dx = Math.cos(angleRad) * (layer.width / 2);
  const dy = Math.sin(angleRad) * (layer.height / 2);
  const padX = layer.bgEnabled ? (layer.bgPaddingX ?? 16) : 0;
  const padY = layer.bgEnabled ? (layer.bgPaddingY ?? 8) : 0;

  return (
    <Group
      x={layer.flipX ? layer.width : 0}
      y={layer.flipY ? layer.height : 0}
      scaleX={layer.flipX ? -1 : 1}
      scaleY={layer.flipY ? -1 : 1}
      visible={!isEditingText}
    >
      {/* Transparent hit-box */}
      <Rect width={layer.width} height={layer.height} fill="rgba(0,0,0,0)" />

      {/* Optional Background Pill/Box */}
      {layer.bgEnabled && (
        <Rect
          x={0}
          y={0}
          width={layer.width}
          height={layer.height}
          fill={layer.bgColor ?? '#0f172a'}
          cornerRadius={layer.bgRadius ?? 12}
        />
      )}

      <KonvaText
        x={padX}
        y={padY}
        text={displayText}
        width={Math.max(16, layer.width - padX * 2)}
        height={Math.max(16, layer.height - padY * 2)}
        fontFamily={layer.fontFamily}
        fontSize={layer.fontSize}
        fontStyle={buildFontStyleString(layer)}
        textDecoration={buildTextDecoration(layer)}
        fill={isGrad ? undefined : layer.color}
        fillPriority={isGrad ? 'linear-gradient' : 'color'}
        fillLinearGradientStartPoint={isGrad ? { x: cx - dx, y: cy - dy } : undefined}
        fillLinearGradientEndPoint={isGrad ? { x: cx + dx, y: cy + dy } : undefined}
        fillLinearGradientColorStops={
          isGrad ? [0, layer.color, 1, layer.gradientColor2 ?? '#38bdf8'] : undefined
        }
        align={layer.align}
        direction={resolveEffectiveTextDirection(
          displayText,
          layer.direction,
          layer.fontFamily,
        )}
        lineHeight={layer.lineHeight}
        letterSpacing={layer.letterSpacing}
        stroke={layer.strokeWidth && layer.strokeWidth > 0 ? layer.strokeColor : undefined}
        strokeWidth={layer.strokeWidth && layer.strokeWidth > 0 ? layer.strokeWidth : 0}
        fillAfterStrokeEnabled
        wrap="word"
      />
    </Group>
  );
}

function PhotoLayerNode({
  layer,
  globalAdjustments,
  bypassAdjustments,
  isEditingText,
  isSelectTool,
  allowTransform = true,
  liveRetouchCanvas,
  originalSrc,
  straightenDeg,
  registerNode,
  onSelect,
  onDoubleClickText,
  onDragStart,
  onDragMove,
  onDragEnd,
  onTransformStart,
  onTransformEnd,
}: LayerNodeProps) {
  if (layer.kind === 'adjustment') return null;

  const shadow = layer.shadow;
  const shadowEnabled = Boolean(shadow?.enabled);
  const skewXRad = Math.tan(((layer.skewX ?? 0) * Math.PI) / 180);
  const skewYRad = Math.tan(((layer.skewY ?? 0) * Math.PI) / 180);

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
      rotation={layer.rotation + straightenDeg}
      skewX={skewXRad}
      skewY={skewYRad}
      visible={layer.visible}
      opacity={Math.max(0, Math.min(1, layer.opacity / 100))}
      globalCompositeOperation={blendModeToCompositeOp(layer.blendMode)}
      draggable={isSelectTool && allowTransform && !layer.locked && !isEditingText}
      listening={isSelectTool && !layer.locked}
      shadowEnabled={shadowEnabled}
      shadowColor={shadow?.color ?? '#000000'}
      shadowBlur={shadow?.blur ?? 16}
      shadowOffsetX={shadow?.offsetX ?? 0}
      shadowOffsetY={shadow?.offsetY ?? 6}
      shadowOpacity={shadow?.opacity ?? 0.35}
      onMouseDown={(e) => {
        if (!isSelectTool || layer.locked) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onTap={(e) => {
        if (!isSelectTool || layer.locked) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onDblClick={(e) => {
        if (!isSelectTool || layer.locked || layer.kind !== 'text') return;
        e.cancelBubble = true;
        onDoubleClickText(layer);
      }}
      onDblTap={(e) => {
        if (!isSelectTool || layer.locked || layer.kind !== 'text') return;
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
          liveRetouchCanvas={liveRetouchCanvas}
          originalSrc={originalSrc}
        />
      )}

      {layer.kind === 'shape' && <ShapeLayerContent layer={layer} />}

      {layer.kind === 'text' && (
        <TextLayerContent layer={layer} isEditingText={isEditingText} />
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
    backgroundGradient,
    border,
    layers,
    selectedLayerId,
    adjustments,
    bypassAdjustments = false,
    theme,
    snapEnabled,
    showGrid,
    activeTool,
    objectRemovalMode = 'brush',
    objectRemovalOp = 'add',
    onChangeObjectRemovalOp,
    smartSelectMaskCanvas = null,
    smartSelectOverlayCanvas = null,
    smartSelectPoints = [],
    smartSelectLayerId = null,
    smartSelectBusy = false,
    onSmartSelectClick,
    onRefineSmartSelectMask,
    onClearSmartSelect,
    onConfirmSmartSelectRemoval,
    lensBlurPreview = null,
    onPickLensFocusPoint,
    depthRelight = null,
    depthRelightPreview = null,
    onMoveRelightPin,
    faceRestorePreview = null,
    aiDenoisePreview = null,
    colorizePreview = null,
    scratchRepairPreview = null,
    originalSrcByLayer,
    brushSettings,
    cloneSourcePickMode,
    onCloneSourcePicked,
    magicSelection,
    onMagicSelectionChange,
    cropRect,
    cropAspect,
    onCropRectChange,
    onApplyCrop,
    onCancelCrop,
    expandPreview = null,
    straightenPreviewDeg = 0,
    activeLocalMask = null,
    showMaskOverlay = true,
    maskOverlayStyle = 'rubylith',
    maskBrushRadius = 0.08,
    onUpdateLocalMask,
    onSampleWhiteBalance,
    onSamplePointColor,
    onSampleMaskColor,
    onSampleMaskRegion,
    onPaintMaskBrushDab,
    onPaintSkinSmoothDab,
    onToggleSnap,
    onToggleGrid,
    onTogglePanTool,
    onOpenResize,
    onSelectLayer,
    onBeginInteraction,
    onUpdateLayerLive,
    onCommitInteraction,
    onCommitLayerPatch,
    onCommitRetouchImage,
    onCommitLayerMask,
    onDropFiles,
    disableLocalDropOverlay = false,
    onUploadImageClick,
    onOpenStockPhotos,
    mobileMode = false,
    desktopProMode = false,
    onPressHoldBeforeChange,
    onViewportChange,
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

  // Retouch working state
  const retouchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const smartMaskRefineEraseRef = useRef<boolean | null>(null);
  const retouchLayerIdRef = useRef<string | null>(null);
  const retouchLastPtRef = useRef<Point2D | null>(null);
  const [liveRetouchState, setLiveRetouchState] = useState<{
    layerId: string;
    canvas: HTMLCanvasElement;
    tick: number;
  } | null>(null);
  const [cloneSource, setCloneSource] = useState<Point2D | null>(null);
  const cloneOffsetRef = useRef<Point2D | null>(null);
  const [magicOverlayImg, setMagicOverlayImg] = useState<HTMLImageElement | null>(null);

  // Crop drag state
  const cropDragRef = useRef<{
    mode: 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
    startClientX: number;
    startClientY: number;
    startRect: CropRect;
  } | null>(null);

  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const [sampleDragBox, setSampleDragBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    u0: number;
    v0: number;
    u1: number;
    v1: number;
    altKey: boolean;
  } | null>(null);
  const sampleDragRef = useRef<typeof sampleDragBox>(null);

  // Mobile gesture refs (pinch-zoom, 2-finger pan, double-tap fit/zoom, press-and-hold original)
  const userTransformedRef = useRef(false);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    zoom: number;
    panX: number;
    panY: number;
    centerX: number;
    centerY: number;
  } | null>(null);
  const singleTouchStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    time: number;
    moved: boolean;
    panX: number;
    panY: number;
    didPan: boolean;
  } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const isHoldBeforeRef = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  const checkerCanvas = useMemo(() => createCheckerPatternCanvas(theme), [theme]);

  const registerNode = useCallback((id: string, node: Konva.Group | null) => {
    if (node) nodeRefs.current.set(id, node);
    else nodeRefs.current.delete(id);
  }, []);

  const didFitRef = useRef(false);

  const computeFitZoom = useCallback(
    (vw: number, vh: number, targetW = docWidth, targetH = docHeight) => {
      const pad = mobileMode ? 16 : 56;
      const availW = Math.max(80, vw - pad);
      const availH = Math.max(80, vh - pad);
      const nextZoom = Math.min(availW / Math.max(1, targetW), availH / Math.max(1, targetH), 1);
      return Math.max(0.02, Math.min(4, Number(nextZoom.toFixed(3))));
    },
    [docWidth, docHeight, mobileMode],
  );

  // Load magic wand overlay preview image
  useEffect(() => {
    if (!magicSelection?.overlayDataUrl) {
      setMagicOverlayImg(null);
      return;
    }
    let active = true;
    loadHtmlImage(magicSelection.overlayDataUrl)
      .then((img) => {
        if (active) setMagicOverlayImg(img);
      })
      .catch(() => {
        if (active) setMagicOverlayImg(null);
      });
    return () => {
      active = false;
    };
  }, [magicSelection?.overlayDataUrl]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const vw = Math.floor(rect.width);
        const vh = Math.floor(rect.height);
        setViewportSize({ width: vw, height: vh });
        if (!didFitRef.current || ((mobileMode || desktopProMode) && !userTransformedRef.current)) {
          didFitRef.current = true;
          setZoom(computeFitZoom(vw, vh, docWidth, docHeight));
          setPan({ x: 0, y: 0 });
        }
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [docWidth, docHeight, mobileMode, desktopProMode, computeFitZoom]);

  const fitToScreen = useCallback(
    (targetW = docWidth, targetH = docHeight) => {
      const el = containerRef.current;
      const vw = el?.clientWidth || viewportSize.width;
      const vh = el?.clientHeight || viewportSize.height;
      userTransformedRef.current = false;
      setZoom(computeFitZoom(vw, vh, targetW, targetH));
      setPan({ x: 0, y: 0 });
    },
    [docWidth, docHeight, viewportSize.width, viewportSize.height, computeFitZoom],
  );

  const artboardX = Math.round((viewportSize.width - docWidth * zoom) / 2 + pan.x);
  const artboardY = Math.round((viewportSize.height - docHeight * zoom) / 2 + pan.y);

  useEffect(() => {
    onViewportChange?.({
      zoom,
      panX: pan.x,
      panY: pan.y,
      viewportWidth: viewportSize.width,
      viewportHeight: viewportSize.height,
      artboardX,
      artboardY,
      docWidth,
      docHeight,
    });
  }, [
    onViewportChange,
    zoom,
    pan.x,
    pan.y,
    viewportSize.width,
    viewportSize.height,
    artboardX,
    artboardY,
    docWidth,
    docHeight,
  ]);

  // Spacebar hand/pan mode
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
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

  const selectedLayer = useMemo(
    () => layers.find((l) => l.id === selectedLayerId) ?? null,
    [layers, selectedLayerId],
  );

  const targetImageLayer = useMemo<ImageLayer | null>(() => {
    if (selectedLayer?.kind === 'image') return selectedLayer;
    for (let i = layers.length - 1; i >= 0; i--) {
      if (layers[i].kind === 'image') return layers[i] as ImageLayer;
    }
    return null;
  }, [selectedLayer, layers]);

  const basePhotoLayerId = useMemo<string | null>(() => {
    const primary = layers.find(
      (l) => l.kind === 'image' && l.name !== 'Backdrop' && !l.skyConfig,
    );
    if (primary) return primary.id;
    const firstImg = layers.find((l) => l.kind === 'image');
    return firstImg?.id ?? null;
  }, [layers]);

  const isSelectTool = !mobileMode && activeTool === 'select' && !cropRect;
  const isPanMode = spacePressed || activeTool === 'pan';

  // Compute effective global adjustments including any visible Adjustment Layers
  const stackedAdjustments = useMemo<ColorAdjustments>(() => {
    let acc = { ...DEFAULT_ADJUSTMENTS, ...adjustments };
    for (const l of layers) {
      if (l.kind === 'adjustment' && l.visible) {
        acc = mergeAdjustments(acc, l.adjustments);
      }
    }
    return acc;
  }, [adjustments, layers]);

  // Attach Konva Transformer when in select mode (never on base photo or while editing a mask)
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (
      !isSelectTool ||
      !selectedLayer ||
      selectedLayer.kind === 'adjustment' ||
      selectedLayer.locked ||
      !selectedLayer.visible ||
      selectedLayer.id === basePhotoLayerId ||
      Boolean(activeLocalMask && showMaskOverlay) ||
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
  }, [
    isSelectTool,
    selectedLayer,
    basePhotoLayerId,
    activeLocalMask,
    showMaskOverlay,
    layers,
    editingTextId,
  ]);

  // Expose pixel-exact PNG/JPG/WebP export, fitToScreen, and viewport center
  useImperativeHandle(
    ref,
    () => ({
      fitToScreen,
      setZoomPreset: (preset) => {
        if (preset === 'fit') {
          fitToScreen();
          return;
        }
        if (preset === 'fill') {
          const pad = 16;
          const availW = Math.max(120, viewportSize.width - pad * 2);
          const availH = Math.max(120, viewportSize.height - pad * 2);
          const fillZoom = Math.max(availW / Math.max(1, docWidth), availH / Math.max(1, docHeight));
          userTransformedRef.current = true;
          setZoom(Math.max(0.1, Math.min(4, Number(fillZoom.toFixed(3)))));
          setPan({ x: 0, y: 0 });
          return;
        }
        userTransformedRef.current = true;
        setZoom(Math.max(0.1, Math.min(4, preset)));
        setPan({ x: 0, y: 0 });
      },
      setPan: (x: number, y: number) => {
        userTransformedRef.current = true;
        setPan({ x: Math.round(x), y: Math.round(y) });
      },
      getViewportCenter: () => {
        const cx = (viewportSize.width / 2 - artboardX) / Math.max(0.05, zoom);
        const cy = (viewportSize.height / 2 - artboardY) / Math.max(0.05, zoom);
        return {
          x: Math.max(0, Math.min(docWidth, Math.round(cx))),
          y: Math.max(0, Math.min(docHeight, Math.round(cy))),
        };
      },
      exportImage: ({ mime, quality = 0.92, pixelRatio = 1 }) => {
        const layer = mainLayerRef.current;
        const artboard = artboardGroupRef.current;
        const tr = transformerRef.current;
        const checker = checkerRectRef.current;
        const exportBg = exportBgRectRef.current;
        if (!layer || !artboard) return null;

        const prevPos = { x: layer.x(), y: layer.y() };
        const prevScale = { x: layer.scaleX(), y: layer.scaleY() };
        const prevTrVisible = tr ? tr.visible() : false;
        const prevCheckerVisible = checker ? checker.visible() : false;
        const prevExportBgVisible = exportBg ? exportBg.visible() : false;

        try {
          if (tr) tr.visible(false);
          if (checker) checker.visible(false);

          if (exportBg) {
            if (mime === 'image/jpeg' && transparentBackground) {
              exportBg.fill('#ffffff');
              exportBg.visible(true);
            } else {
              exportBg.visible(!transparentBackground);
            }
          }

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
            quality: mime === 'image/png' ? undefined : quality,
          });
        } finally {
          layer.position(prevPos);
          layer.scale(prevScale);
          if (tr) tr.visible(prevTrVisible);
          if (checker) checker.visible(prevCheckerVisible);
          if (exportBg) {
            exportBg.visible(prevExportBgVisible);
          }
          layer.batchDraw();
        }
      },
    }),
    [fitToScreen, viewportSize, artboardX, artboardY, zoom, docWidth, docHeight, transparentBackground],
  );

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
          candidate: { x: candX, y: candY, width: layer.width, height: layer.height },
          docWidth,
          docHeight,
          layers,
          threshold,
        });
        node.x(snapped.x + layer.width / 2);
        node.y(snapped.y + layer.height / 2);
        setSnapGuides(snapped.guides);
        onUpdateLayerLive(layer.id, { x: Math.round(snapped.x), y: Math.round(snapped.y) });
      } else {
        setSnapGuides([]);
        onUpdateLayerLive(layer.id, { x: Math.round(candX), y: Math.round(candY) });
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

  // Convert client pointer to target image layer local pixel coordinates
  const clientToLayerPixel = useCallback(
    (clientX: number, clientY: number, imgLayer: ImageLayer): Point2D | null => {
      const el = containerRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const docX = (clientX - rect.left - artboardX) / zoom;
      const docY = (clientY - rect.top - artboardY) / zoom;
      const relX = (docX - imgLayer.x) / Math.max(1, imgLayer.width);
      const relY = (docY - imgLayer.y) / Math.max(1, imgLayer.height);
      const px = (imgLayer.flipX ? 1 - relX : relX) * imgLayer.naturalWidth;
      const py = (imgLayer.flipY ? 1 - relY : relY) * imgLayer.naturalHeight;
      return { x: px, y: py };
    },
    [artboardX, artboardY, zoom],
  );

  // Interactive Retouch Pointer Down / Move / Up
  const startRetouchAt = useCallback(
    async (clientX: number, clientY: number, altKey: boolean) => {
      if (!targetImageLayer) return;
      const pt = clientToLayerPixel(clientX, clientY, targetImageLayer);
      if (!pt) return;

      // Clone stamp source picking
      if (activeTool === 'clone-stamp' && (altKey || cloneSourcePickMode)) {
        setCloneSource(pt);
        onCloneSourcePicked();
        return;
      }

      // Mask brush painting (non-destructive normalized dabs)
      if (activeTool === 'mask-brush' && onPaintMaskBrushDab) {
        const u = Math.max(0, Math.min(1, pt.x / Math.max(1, targetImageLayer.naturalWidth)));
        const v = Math.max(0, Math.min(1, pt.y / Math.max(1, targetImageLayer.naturalHeight)));
        onBeginInteraction();
        onPaintMaskBrushDab(u, v, maskBrushRadius);
        retouchLayerIdRef.current = targetImageLayer.id;
        retouchLastPtRef.current = pt;
        return;
      }

      // Smooth Skin brush painting (non-destructive normalized dabs)
      if (activeTool === 'skin-smooth-brush' && onPaintSkinSmoothDab) {
        const u = Math.max(0, Math.min(1, pt.x / Math.max(1, targetImageLayer.naturalWidth)));
        const v = Math.max(0, Math.min(1, pt.y / Math.max(1, targetImageLayer.naturalHeight)));
        const minDim = Math.max(1, Math.min(targetImageLayer.width, targetImageLayer.height));
        const r = Math.max(0.015, Math.min(0.25, (brushSettings.size / 2) / minDim));
        onBeginInteraction();
        onPaintSkinSmoothDab(u, v, r);
        retouchLayerIdRef.current = targetImageLayer.id;
        retouchLastPtRef.current = pt;
        return;
      }

      // Interactive Layer Mask Brush (reveal white) / Eraser (hide transparent)
      if (
        (activeTool === 'layer-mask-brush' || activeTool === 'layer-mask-eraser') &&
        onCommitLayerMask
      ) {
        const maskW = Math.max(1, targetImageLayer.mask?.width || targetImageLayer.naturalWidth);
        const maskH = Math.max(1, targetImageLayer.mask?.height || targetImageLayer.naturalHeight);
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = maskW;
        maskCanvas.height = maskH;
        const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
        if (!mctx) return;

        if (targetImageLayer.mask?.maskDataUrl) {
          try {
            const existingMaskImg = await loadHtmlImage(targetImageLayer.mask.maskDataUrl);
            mctx.drawImage(existingMaskImg, 0, 0, maskW, maskH);
          } catch {
            mctx.fillStyle = '#ffffff';
            mctx.fillRect(0, 0, maskW, maskH);
          }
        } else {
          mctx.fillStyle = '#ffffff';
          mctx.fillRect(0, 0, maskW, maskH);
        }

        const scaleX = maskW / Math.max(1, targetImageLayer.naturalWidth);
        const scaleY = maskH / Math.max(1, targetImageLayer.naturalHeight);
        const maskPt = { x: pt.x * scaleX, y: pt.y * scaleY };
        const scaleFactor = maskW / Math.max(1, targetImageLayer.width);
        const maskSettings: RetouchBrushSettings = {
          ...brushSettings,
          color: '#ffffff',
          size: Math.max(4, brushSettings.size * scaleFactor),
        };

        if (activeTool === 'layer-mask-brush') {
          applyBrushStroke(maskCanvas, maskPt, maskPt, maskSettings);
        } else {
          applyEraserStroke(maskCanvas, maskPt, maskPt, maskSettings);
        }

        retouchCanvasRef.current = maskCanvas;
        retouchLayerIdRef.current = targetImageLayer.id;
        retouchLastPtRef.current = maskPt;
        onCommitLayerMask(targetImageLayer.id, maskCanvas.toDataURL('image/png'), maskW, maskH);
        return;
      }

      const img = await loadHtmlImage(targetImageLayer.src);
      const workCanvas = document.createElement('canvas');
      workCanvas.width = Math.max(1, img.naturalWidth || targetImageLayer.naturalWidth);
      workCanvas.height = Math.max(1, img.naturalHeight || targetImageLayer.naturalHeight);
      const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
      if (!wctx) return;
      wctx.drawImage(img, 0, 0, workCanvas.width, workCanvas.height);

      if (activeTool === 'wb-eyedropper' && onSampleWhiteBalance) {
        const sx = Math.max(0, Math.min(workCanvas.width - 1, Math.round(pt.x)));
        const sy = Math.max(0, Math.min(workCanvas.height - 1, Math.round(pt.y)));
        try {
          const px = wctx.getImageData(sx, sy, 1, 1).data;
          onSampleWhiteBalance(px[0], px[1], px[2]);
        } catch {
          // ignore tainted fallback
        }
        return;
      }

      if (activeTool === 'point-color-eyedropper' && onSamplePointColor) {
        const sx = Math.max(0, Math.min(workCanvas.width - 1, Math.round(pt.x)));
        const sy = Math.max(0, Math.min(workCanvas.height - 1, Math.round(pt.y)));
        try {
          const px = wctx.getImageData(sx, sy, 1, 1).data;
          onSamplePointColor(px[0] / 255, px[1] / 255, px[2] / 255);
        } catch {
          // ignore tainted fallback
        }
        return;
      }

      if (activeTool === 'mask-color-picker' && onSampleMaskColor) {
        const sx = Math.max(0, Math.min(workCanvas.width - 1, Math.round(pt.x)));
        const sy = Math.max(0, Math.min(workCanvas.height - 1, Math.round(pt.y)));
        try {
          const px = wctx.getImageData(sx, sy, 1, 1).data;
          onSampleMaskColor(px[0] / 255, px[1] / 255, px[2] / 255);
        } catch {
          // ignore tainted fallback
        }
        return;
      }

      if (activeTool === 'magic-wand') {
        const sel = computeMagicWandSelection(
          workCanvas,
          targetImageLayer.id,
          pt.x,
          pt.y,
          brushSettings.tolerance,
        );
        onMagicSelectionChange(sel);
        return;
      }

      if (activeTool === 'lens-focus-picker' && onPickLensFocusPoint) {
        const nx = Math.max(0, Math.min(1, pt.x / Math.max(1, workCanvas.width)));
        const ny = Math.max(0, Math.min(1, pt.y / Math.max(1, workCanvas.height)));
        onPickLensFocusPoint(nx, ny);
        return;
      }

      if (activeTool === 'spot-heal' && objectRemovalMode === 'click') {
        const nx = Math.max(0, Math.min(1, pt.x / Math.max(1, workCanvas.width)));
        const ny = Math.max(0, Math.min(1, pt.y / Math.max(1, workCanvas.height)));
        onSmartSelectClick?.(
          targetImageLayer.id,
          workCanvas,
          nx,
          ny,
          altKey || objectRemovalOp === 'subtract',
        );
        return;
      }

      if (
        activeTool === 'spot-heal' &&
        objectRemovalMode === 'brush' &&
        onRefineSmartSelectMask
      ) {
        const isErase = altKey || objectRemovalOp === 'subtract';
        const hasExistingMask = Boolean(
          smartSelectMaskCanvas && smartSelectLayerId === targetImageLayer.id,
        );
        if (isErase && !hasExistingMask) {
          return;
        }
        const maskCopy = document.createElement('canvas');
        maskCopy.width = hasExistingMask && smartSelectMaskCanvas
          ? smartSelectMaskCanvas.width
          : workCanvas.width;
        maskCopy.height = hasExistingMask && smartSelectMaskCanvas
          ? smartSelectMaskCanvas.height
          : workCanvas.height;
        const mctx = maskCopy.getContext('2d');
        if (mctx && hasExistingMask && smartSelectMaskCanvas) {
          mctx.drawImage(smartSelectMaskCanvas, 0, 0);
        }
        const scaleX = maskCopy.width / Math.max(1, targetImageLayer.naturalWidth);
        const scaleY = maskCopy.height / Math.max(1, targetImageLayer.naturalHeight);
        const maskPt = { x: pt.x * scaleX, y: pt.y * scaleY };
        const scaleFactor = maskCopy.width / Math.max(1, targetImageLayer.width);
        const maskStrokeSettings: RetouchBrushSettings = {
          ...brushSettings,
          color: '#ffffff',
          opacity: 100,
          hardness: Math.max(70, brushSettings.hardness),
          size: Math.max(4, brushSettings.size * scaleFactor),
        };
        if (isErase) {
          applyEraserStroke(maskCopy, maskPt, maskPt, maskStrokeSettings);
        } else {
          applyBrushStroke(maskCopy, maskPt, maskPt, maskStrokeSettings);
        }
        smartMaskRefineEraseRef.current = isErase;
        retouchCanvasRef.current = maskCopy;
        retouchLayerIdRef.current = targetImageLayer.id;
        retouchLastPtRef.current = maskPt;
        onRefineSmartSelectMask(targetImageLayer.id, maskCopy);
        return;
      }

      retouchCanvasRef.current = workCanvas;
      retouchLayerIdRef.current = targetImageLayer.id;
      retouchLastPtRef.current = pt;

      // Scale brush size to natural image pixels
      const scaleFactor =
        workCanvas.width / Math.max(1, targetImageLayer.width);
      const scaledSettings: RetouchBrushSettings = {
        ...brushSettings,
        size: Math.max(2, brushSettings.size * scaleFactor),
      };

      if (activeTool === 'brush') {
        applyBrushStroke(workCanvas, pt, pt, scaledSettings);
      } else if (activeTool === 'eraser') {
        applyEraserStroke(workCanvas, pt, pt, scaledSettings);
      } else if (activeTool === 'spot-heal') {
        applySpotHeal(workCanvas, pt.x, pt.y, scaledSettings.size, scaledSettings.hardness);
      } else if (activeTool === 'clone-stamp') {
        const src = cloneSource ?? {
          x: Math.max(0, pt.x - scaledSettings.size * 1.5),
          y: pt.y,
        };
        cloneOffsetRef.current = { x: src.x - pt.x, y: src.y - pt.y };
        applyCloneStamp(workCanvas, src.x, src.y, pt.x, pt.y, scaledSettings);
      }

      setLiveRetouchState({
        layerId: targetImageLayer.id,
        canvas: workCanvas,
        tick: Date.now(),
      });
    },
    [
      targetImageLayer,
      clientToLayerPixel,
      activeTool,
      objectRemovalMode,
      objectRemovalOp,
      smartSelectMaskCanvas,
      smartSelectLayerId,
      onSmartSelectClick,
      onRefineSmartSelectMask,
      cloneSourcePickMode,
      onCloneSourcePicked,
      brushSettings,
      onMagicSelectionChange,
      cloneSource,
      onPaintMaskBrushDab,
      onPaintSkinSmoothDab,
      onBeginInteraction,
      maskBrushRadius,
      onSampleWhiteBalance,
      onSamplePointColor,
      onSampleMaskColor,
      onCommitLayerMask,
      onPickLensFocusPoint,
    ],
  );

  const moveRetouchAt = useCallback(
    (clientX: number, clientY: number) => {
      if (activeTool === 'mask-brush' && onPaintMaskBrushDab && targetImageLayer && retouchLayerIdRef.current) {
        const pt = clientToLayerPixel(clientX, clientY, targetImageLayer);
        if (!pt) return;
        const u = Math.max(0, Math.min(1, pt.x / Math.max(1, targetImageLayer.naturalWidth)));
        const v = Math.max(0, Math.min(1, pt.y / Math.max(1, targetImageLayer.naturalHeight)));
        onPaintMaskBrushDab(u, v, maskBrushRadius);
        return;
      }

      if (
        activeTool === 'skin-smooth-brush' &&
        onPaintSkinSmoothDab &&
        targetImageLayer &&
        retouchLayerIdRef.current
      ) {
        const pt = clientToLayerPixel(clientX, clientY, targetImageLayer);
        if (!pt) return;
        const u = Math.max(0, Math.min(1, pt.x / Math.max(1, targetImageLayer.naturalWidth)));
        const v = Math.max(0, Math.min(1, pt.y / Math.max(1, targetImageLayer.naturalHeight)));
        const minDim = Math.max(1, Math.min(targetImageLayer.width, targetImageLayer.height));
        const r = Math.max(0.015, Math.min(0.25, (brushSettings.size / 2) / minDim));
        onPaintSkinSmoothDab(u, v, r);
        return;
      }

      const workCanvas = retouchCanvasRef.current;
      const layerId = retouchLayerIdRef.current;
      const lastPt = retouchLastPtRef.current;
      if (!workCanvas || !layerId || !lastPt || !targetImageLayer) return;

      const pt = clientToLayerPixel(clientX, clientY, targetImageLayer);
      if (!pt) return;

      if (smartMaskRefineEraseRef.current !== null && onRefineSmartSelectMask) {
        const scaleX = workCanvas.width / Math.max(1, targetImageLayer.naturalWidth);
        const scaleY = workCanvas.height / Math.max(1, targetImageLayer.naturalHeight);
        const maskPt = { x: pt.x * scaleX, y: pt.y * scaleY };
        const scaleFactor = workCanvas.width / Math.max(1, targetImageLayer.width);
        const maskStrokeSettings: RetouchBrushSettings = {
          ...brushSettings,
          color: '#ffffff',
          opacity: 100,
          hardness: Math.max(70, brushSettings.hardness),
          size: Math.max(4, brushSettings.size * scaleFactor),
        };
        if (smartMaskRefineEraseRef.current) {
          applyEraserStroke(workCanvas, lastPt, maskPt, maskStrokeSettings);
        } else {
          applyBrushStroke(workCanvas, lastPt, maskPt, maskStrokeSettings);
        }
        retouchLastPtRef.current = maskPt;
        onRefineSmartSelectMask(layerId, workCanvas);
        return;
      }

      if (activeTool === 'layer-mask-brush' || activeTool === 'layer-mask-eraser') {
        const scaleX = workCanvas.width / Math.max(1, targetImageLayer.naturalWidth);
        const scaleY = workCanvas.height / Math.max(1, targetImageLayer.naturalHeight);
        const maskPt = { x: pt.x * scaleX, y: pt.y * scaleY };
        const scaleFactor = workCanvas.width / Math.max(1, targetImageLayer.width);
        const maskSettings: RetouchBrushSettings = {
          ...brushSettings,
          color: '#ffffff',
          size: Math.max(4, brushSettings.size * scaleFactor),
        };
        if (activeTool === 'layer-mask-brush') {
          applyBrushStroke(workCanvas, lastPt, maskPt, maskSettings);
        } else {
          applyEraserStroke(workCanvas, lastPt, maskPt, maskSettings);
        }
        retouchLastPtRef.current = maskPt;
        return;
      }

      const scaleFactor = workCanvas.width / Math.max(1, targetImageLayer.width);
      const scaledSettings: RetouchBrushSettings = {
        ...brushSettings,
        size: Math.max(2, brushSettings.size * scaleFactor),
      };

      if (activeTool === 'brush') {
        applyBrushStroke(workCanvas, lastPt, pt, scaledSettings);
      } else if (activeTool === 'eraser') {
        applyEraserStroke(workCanvas, lastPt, pt, scaledSettings);
      } else if (activeTool === 'spot-heal') {
        applySpotHeal(workCanvas, pt.x, pt.y, scaledSettings.size, scaledSettings.hardness);
      } else if (activeTool === 'clone-stamp' && cloneOffsetRef.current) {
        const sx = pt.x + cloneOffsetRef.current.x;
        const sy = pt.y + cloneOffsetRef.current.y;
        applyCloneStamp(workCanvas, sx, sy, pt.x, pt.y, scaledSettings);
      }

      retouchLastPtRef.current = pt;
      setLiveRetouchState({
        layerId,
        canvas: workCanvas,
        tick: Date.now(),
      });
    },
    [
      targetImageLayer,
      clientToLayerPixel,
      brushSettings,
      activeTool,
      onPaintMaskBrushDab,
      onPaintSkinSmoothDab,
      maskBrushRadius,
      onRefineSmartSelectMask,
    ],
  );

  const finishRetouch = useCallback(() => {
    if (activeTool === 'mask-brush' || activeTool === 'skin-smooth-brush') {
      retouchLayerIdRef.current = null;
      retouchLastPtRef.current = null;
      return;
    }
    const workCanvas = retouchCanvasRef.current;
    const layerId = retouchLayerIdRef.current;
    const wasSmartMaskRefine = smartMaskRefineEraseRef.current !== null;
    if (!workCanvas || !layerId) return;
    smartMaskRefineEraseRef.current = null;
    retouchCanvasRef.current = null;
    retouchLayerIdRef.current = null;
    retouchLastPtRef.current = null;
    cloneOffsetRef.current = null;
    if (wasSmartMaskRefine) {
      onRefineSmartSelectMask?.(layerId, workCanvas);
      return;
    }
    const dataUrl = workCanvas.toDataURL('image/png');
    setLiveRetouchState(null);
    if ((activeTool === 'layer-mask-brush' || activeTool === 'layer-mask-eraser') && onCommitLayerMask) {
      onCommitLayerMask(layerId, dataUrl, workCanvas.width, workCanvas.height);
      return;
    }
    onCommitRetouchImage(layerId, dataUrl, workCanvas.width, workCanvas.height);
  }, [activeTool, onCommitRetouchImage, onCommitLayerMask, onRefineSmartSelectMask]);

  // Crop overlay pointer move/up
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = cropDragRef.current;
      if (!drag) return;
      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;
      const s = drag.startRect;
      const minSize = 32;
      const ratio = getAspectRatioNumber(cropAspect);

      let { x, y, width, height } = s;
      if (drag.mode === 'move') {
        x = Math.max(0, Math.min(docWidth - width, s.x + dx));
        y = Math.max(0, Math.min(docHeight - height, s.y + dy));
      } else {
        if (drag.mode.includes('e')) {
          width = Math.max(minSize, Math.min(docWidth - s.x, s.width + dx));
        }
        if (drag.mode.includes('s')) {
          height = Math.max(minSize, Math.min(docHeight - s.y, s.height + dy));
        }
        if (drag.mode.includes('w')) {
          const clampedDx = Math.max(-s.x, Math.min(s.width - minSize, dx));
          x = s.x + clampedDx;
          width = s.width - clampedDx;
        }
        if (drag.mode.includes('n')) {
          const clampedDy = Math.max(-s.y, Math.min(s.height - minSize, dy));
          y = s.y + clampedDy;
          height = s.height - clampedDy;
        }
        if (ratio) {
          if (drag.mode === 'n' || drag.mode === 's') {
            width = Math.min(docWidth - x, Math.max(minSize, height * ratio));
          } else {
            height = Math.min(docHeight - y, Math.max(minSize, width / ratio));
            width = Math.min(docWidth - x, height * ratio);
          }
        }
      }

      onCropRectChange({
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(minSize, Math.round(width)),
        height: Math.max(minSize, Math.round(height)),
      });
    };
    const onUp = () => {
      cropDragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [zoom, cropAspect, docWidth, docHeight, onCropRectChange]);

  // Wheel zoom
  const handleWheel = useCallback((e: Konva.KonvaEventObject<WheelEvent>) => {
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
  }, []);

  const isRetouchTool =
    !cropRect &&
    (activeTool === 'brush' ||
      activeTool === 'eraser' ||
      activeTool === 'spot-heal' ||
      activeTool === 'clone-stamp' ||
      activeTool === 'magic-wand' ||
      activeTool === 'mask-brush' ||
      activeTool === 'wb-eyedropper' ||
      activeTool === 'mask-color-picker' ||
      activeTool === 'layer-mask-brush' ||
      activeTool === 'layer-mask-eraser' ||
      activeTool === 'skin-smooth-brush' ||
      activeTool === 'lens-focus-picker' ||
      activeTool === 'point-color-eyedropper');

  const clearHoldBefore = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isHoldBeforeRef.current) {
      isHoldBeforeRef.current = false;
      onPressHoldBeforeChange?.(false);
    }
  }, [onPressHoldBeforeChange]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const hitOverlayControl = Boolean(
      target.closest('.photo-stage-hud') ||
        target.closest('.photo-crop-floating-bar') ||
        target.closest('.photo-crop-box') ||
        target.closest('.photo-crop-handle') ||
        target.closest('.lr-mask-overlay'),
    );

    if (mobileMode && !hitOverlayControl) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 2-finger pinch-to-zoom & two-finger pan
      if (activePointersRef.current.size === 2) {
        clearHoldBefore();
        singleTouchStartRef.current = null;
        const pts = [...activePointersRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const rect = containerRef.current?.getBoundingClientRect();
        pinchStartRef.current = {
          dist: Math.max(8, dist),
          midX,
          midY,
          zoom: zoomRef.current,
          panX: panRef.current.x,
          panY: panRef.current.y,
          centerX: rect ? rect.left + rect.width / 2 : viewportSize.width / 2,
          centerY: rect ? rect.top + rect.height / 2 : viewportSize.height / 2,
        };
        if (retouchCanvasRef.current || retouchLayerIdRef.current) {
          finishRetouch();
        }
        return;
      }

      if (activePointersRef.current.size === 1 && !isRetouchTool && !cropRect) {
        singleTouchStartRef.current = {
          pointerId: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          time: Date.now(),
          moved: false,
          panX: panRef.current.x,
          panY: panRef.current.y,
          didPan: false,
        };
        clearHoldBefore();
        holdTimerRef.current = window.setTimeout(() => {
          holdTimerRef.current = null;
          if (
            singleTouchStartRef.current &&
            !singleTouchStartRef.current.moved &&
            activePointersRef.current.size === 1
          ) {
            isHoldBeforeRef.current = true;
            onPressHoldBeforeChange?.(true);
          }
        }, 260);
        return;
      }
    }

    if (isPanMode || e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
      return;
    }
    if (
      activeTool === 'mask-color-picker' &&
      onSampleMaskRegion &&
      targetImageLayer &&
      e.button === 0 &&
      !hitOverlayControl
    ) {
      const rect = containerRef.current?.getBoundingClientRect();
      const pt = clientToLayerPixel(e.clientX, e.clientY, targetImageLayer);
      if (rect && pt) {
        const u = Math.max(0, Math.min(1, pt.x / Math.max(1, targetImageLayer.naturalWidth)));
        const v = Math.max(0, Math.min(1, pt.y / Math.max(1, targetImageLayer.naturalHeight)));
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const box = { x0: lx, y0: ly, x1: lx, y1: ly, u0: u, v0: v, u1: u, v1: v, altKey: e.altKey };
        sampleDragRef.current = box;
        setSampleDragBox(box);
        e.preventDefault();
        return;
      }
    }
    if (isRetouchTool && e.button === 0) {
      if (target.closest('.photo-stage-hud') || target.closest('.photo-crop-floating-bar')) {
        return;
      }
      void startRetouchAt(e.clientX, e.clientY, e.altKey);
    }
  };

  const handleContainerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sampleDragRef.current && targetImageLayer) {
      const rect = containerRef.current?.getBoundingClientRect();
      const pt = clientToLayerPixel(e.clientX, e.clientY, targetImageLayer);
      if (rect && pt) {
        const u1 = Math.max(0, Math.min(1, pt.x / Math.max(1, targetImageLayer.naturalWidth)));
        const v1 = Math.max(0, Math.min(1, pt.y / Math.max(1, targetImageLayer.naturalHeight)));
        const nextBox = {
          ...sampleDragRef.current,
          x1: e.clientX - rect.left,
          y1: e.clientY - rect.top,
          u1,
          v1,
        };
        sampleDragRef.current = nextBox;
        setSampleDragBox(nextBox);
      }
      return;
    }

    if (mobileMode && activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointersRef.current.size >= 2 && pinchStartRef.current) {
        const pts = [...activePointersRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const start = pinchStartRef.current;
        const nextZoom = Math.max(
          0.12,
          Math.min(5, Number((start.zoom * (dist / start.dist)).toFixed(3))),
        );
        const scaleRatio = nextZoom / Math.max(0.05, start.zoom);
        const ox = start.midX - start.centerX;
        const oy = start.midY - start.centerY;
        const nextPanX = start.panX * scaleRatio + (1 - scaleRatio) * ox + (midX - start.midX);
        const nextPanY = start.panY * scaleRatio + (1 - scaleRatio) * oy + (midY - start.midY);
        userTransformedRef.current = true;
        setZoom(nextZoom);
        setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
        return;
      }

      const st = singleTouchStartRef.current;
      if (st && st.pointerId === e.pointerId && !isRetouchTool && !cropRect) {
        const dx = e.clientX - st.x;
        const dy = e.clientY - st.y;
        if (Math.hypot(dx, dy) > 8) {
          st.moved = true;
          clearHoldBefore();
          const fitZ = computeFitZoom(viewportSize.width, viewportSize.height);
          if (zoomRef.current > fitZ * 1.04) {
            st.didPan = true;
            userTransformedRef.current = true;
            setPan({ x: Math.round(st.panX + dx), y: Math.round(st.panY + dy) });
          }
        }
        return;
      }
    }

    if (panStartRef.current) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      setPan({
        x: panStartRef.current.panX + dx,
        y: panStartRef.current.panY + dy,
      });
      return;
    }
    if (retouchCanvasRef.current || retouchLayerIdRef.current) {
      moveRetouchAt(e.clientX, e.clientY);
    }
  };

  const handleContainerPointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (sampleDragRef.current) {
      const box = sampleDragRef.current;
      sampleDragRef.current = null;
      setSampleDragBox(null);
      onSampleMaskRegion?.(box.u0, box.v0, box.u1, box.v1, box.altKey);
      return;
    }

    if (mobileMode && e) {
      const wasHoldBefore = isHoldBeforeRef.current;
      clearHoldBefore();
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }
      const st = singleTouchStartRef.current;
      if (st && st.pointerId === e.pointerId) {
        singleTouchStartRef.current = null;
        const elapsed = Date.now() - st.time;
        // Double-tap to toggle Fit / 2x Zoom
        if (!wasHoldBefore && !st.moved && !st.didPan && elapsed < 260 && !isRetouchTool && !cropRect) {
          const now = Date.now();
          const prevTap = lastTapRef.current;
          if (
            prevTap &&
            now - prevTap.time < 320 &&
            Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 42
          ) {
            lastTapRef.current = null;
            const fitZ = computeFitZoom(viewportSize.width, viewportSize.height);
            if (zoomRef.current > fitZ * 1.15) {
              fitToScreen();
            } else {
              const targetZoom = Math.min(4, Math.max(fitZ * 2.1, 1.35));
              const rect = containerRef.current?.getBoundingClientRect();
              const cx = rect ? rect.left + rect.width / 2 : viewportSize.width / 2;
              const cy = rect ? rect.top + rect.height / 2 : viewportSize.height / 2;
              const scaleRatio = targetZoom / Math.max(0.05, zoomRef.current);
              const ox = e.clientX - cx;
              const oy = e.clientY - cy;
              userTransformedRef.current = true;
              setZoom(Number(targetZoom.toFixed(3)));
              setPan({
                x: Math.round(panRef.current.x * scaleRatio + (1 - scaleRatio) * ox),
                y: Math.round(panRef.current.y * scaleRatio + (1 - scaleRatio) * oy),
              });
            }
          } else {
            lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
          }
        }
      }
    } else if (mobileMode) {
      clearHoldBefore();
      activePointersRef.current.clear();
      pinchStartRef.current = null;
      singleTouchStartRef.current = null;
    }

    if (panStartRef.current) {
      panStartRef.current = null;
      setIsPanning(false);
    }
    if (retouchCanvasRef.current || retouchLayerIdRef.current) {
      finishRetouch();
    }
  };

  const handleDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    if (disableLocalDropOverlay) return;
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: ReactDragEvent<HTMLDivElement>) => {
    if (disableLocalDropOverlay) return;
    if (e.currentTarget === e.target) setIsDraggingFile(false);
  };

  const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    if (disableLocalDropOverlay) return;
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  // Document background gradient points
  const bgGradEnabled = Boolean(backgroundGradient?.enabled && !transparentBackground);
  const bgGradAngleRad = ((backgroundGradient?.angle ?? 135) * Math.PI) / 180;
  const bgDx = Math.cos(bgGradAngleRad) * (docWidth / 2);
  const bgDy = Math.sin(bgGradAngleRad) * (docHeight / 2);

  // Document border rendering helper
  const hasBorder = Boolean(border && border.style !== 'none' && border.width > 0);
  const borderPad = border?.padding ?? 0;

  // Smart Select keyboard shortcuts: Enter to run Remove, Escape to clear mask
  const showSmartSelectActions = Boolean(
    activeTool === 'spot-heal' &&
      smartSelectOverlayCanvas &&
      targetImageLayer &&
      smartSelectLayerId === targetImageLayer.id &&
      !cropRect,
  );

  useEffect(() => {
    if (!showSmartSelectActions) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Enter' && !smartSelectBusy) {
        e.preventDefault();
        e.stopPropagation();
        onConfirmSmartSelectRemoval?.();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClearSmartSelect?.();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    showSmartSelectActions,
    smartSelectBusy,
    onConfirmSmartSelectRemoval,
    onClearSmartSelect,
  ]);

  return (
    <div
      ref={containerRef}
      className={`photo-stage-viewport ${mobileMode ? 'is-mobile-stage' : ''} ${isPanMode || isPanning ? 'is-panning' : ''} ${isRetouchTool ? 'is-retouching' : ''}`}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={(e) => handleContainerPointerUp(e)}
      onPointerCancel={(e) => handleContainerPointerUp(e)}
      onPointerLeave={() => {
        if (!mobileMode) handleContainerPointerUp();
      }}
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
          if (mobileMode || isPanMode || isRetouchTool || cropRect || e.evt.button === 1) return;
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

            {/* Artboard solid or gradient background */}
            <Rect
              ref={exportBgRectRef}
              name="artboard-backdrop"
              x={0}
              y={0}
              width={docWidth}
              height={docHeight}
              fill={bgGradEnabled ? undefined : backgroundColor}
              fillPriority={bgGradEnabled ? 'linear-gradient' : 'color'}
              fillLinearGradientStartPoint={
                bgGradEnabled ? { x: docWidth / 2 - bgDx, y: docHeight / 2 - bgDy } : undefined
              }
              fillLinearGradientEndPoint={
                bgGradEnabled ? { x: docWidth / 2 + bgDx, y: docHeight / 2 + bgDy } : undefined
              }
              fillLinearGradientColorStops={
                bgGradEnabled
                  ? [
                      0,
                      backgroundGradient?.color1 ?? '#0f172a',
                      1,
                      backgroundGradient?.color2 ?? '#1d4ed8',
                    ]
                  : undefined
              }
              visible={!transparentBackground}
            />

            {/* User layers rendered bottom-to-top */}
            {layers.map((layer) => (
              <PhotoLayerNode
                key={layer.id}
                layer={layer}
                globalAdjustments={stackedAdjustments}
                bypassAdjustments={bypassAdjustments}
                isEditingText={editingTextId === layer.id}
                isSelectTool={isSelectTool && !(activeLocalMask && showMaskOverlay)}
                allowTransform={layer.id !== basePhotoLayerId}
                liveRetouchCanvas={
                  liveRetouchState?.layerId === layer.id
                    ? liveRetouchState.canvas
                    : scratchRepairPreview?.layerId === layer.id
                      ? scratchRepairPreview.canvas
                      : colorizePreview?.layerId === layer.id
                        ? colorizePreview.canvas
                        : faceRestorePreview?.layerId === layer.id
                          ? faceRestorePreview.canvas
                          : aiDenoisePreview?.layerId === layer.id
                            ? aiDenoisePreview.canvas
                            : depthRelightPreview?.layerId === layer.id
                              ? depthRelightPreview.canvas
                              : lensBlurPreview?.layerId === layer.id
                                ? lensBlurPreview.canvas
                                : null
                }
                originalSrc={originalSrcByLayer?.[layer.id]}
                straightenDeg={
                  targetImageLayer?.id === layer.id ? straightenPreviewDeg : 0
                }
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

            {/* Document Border Overlay (exported with image!) */}
            {hasBorder && border && (
              <Rect
                x={
                  border.style === 'inner'
                    ? borderPad + border.width / 2
                    : border.width / 2
                }
                y={
                  border.style === 'inner'
                    ? borderPad + border.width / 2
                    : border.width / 2
                }
                width={Math.max(
                  4,
                  docWidth -
                    border.width -
                    (border.style === 'inner' ? borderPad * 2 : 0),
                )}
                height={Math.max(
                  4,
                  docHeight -
                    border.width -
                    (border.style === 'inner' ? borderPad * 2 : 0),
                )}
                cornerRadius={border.cornerRadius}
                stroke={border.style === 'gradient' ? border.color2 : border.color}
                strokeWidth={border.width}
                listening={false}
              />
            )}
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

          {/* Interactive Konva Transformer */}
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

        {/* Non-listening overlay layer: Grid, Snap Guides, Magic Wand Selection, Clone Source */}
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

          {/* Magic Wand Selection Preview */}
          {magicOverlayImg && targetImageLayer && magicSelection?.layerId === targetImageLayer.id && (
            <KonvaImage
              image={magicOverlayImg}
              x={targetImageLayer.x}
              y={targetImageLayer.y}
              width={targetImageLayer.width}
              height={targetImageLayer.height}
            />
          )}

          {/* Smart Select (SlimSAM) Translucent Mask Preview & Click Prompt Markers */}
          {smartSelectOverlayCanvas &&
            targetImageLayer &&
            smartSelectLayerId === targetImageLayer.id && (
              <>
                <KonvaImage
                  image={smartSelectOverlayCanvas}
                  x={targetImageLayer.x}
                  y={targetImageLayer.y}
                  width={targetImageLayer.width}
                  height={targetImageLayer.height}
                />
                {smartSelectPoints.map((pt, idx) => {
                  const px = targetImageLayer.x + pt.x * targetImageLayer.width;
                  const py = targetImageLayer.y + pt.y * targetImageLayer.height;
                  const r = 5 / zoom;
                  return (
                    <KonvaCircle
                      key={`sam-pt-${idx}`}
                      x={px}
                      y={py}
                      radius={r}
                      fill={pt.label === 0 ? '#f43f5e' : '#10b981'}
                      stroke="#ffffff"
                      strokeWidth={1.75 / zoom}
                    />
                  );
                })}
              </>
            )}

          {/* Background Extend Outpainting Frame Preview */}
          {expandPreview &&
            targetImageLayer &&
            expandPreview.layerId === targetImageLayer.id &&
            !cropRect && (() => {
              const sx = targetImageLayer.width / Math.max(1, targetImageLayer.naturalWidth);
              const sy = targetImageLayer.height / Math.max(1, targetImageLayer.naturalHeight);
              const padL = expandPreview.padding.left * sx;
              const padR = expandPreview.padding.right * sx;
              const padT = expandPreview.padding.top * sy;
              const padB = expandPreview.padding.bottom * sy;
              const outerX = targetImageLayer.x - padL;
              const outerY = targetImageLayer.y - padT;
              const outerW = targetImageLayer.width + padL + padR;
              const outerH = targetImageLayer.height + padT + padB;
              const bandFill = 'rgba(59, 130, 246, 0.16)';
              return (
                <Group listening={false} name="canvas-expand-preview">
                  {padT > 0 && (
                    <Rect x={outerX} y={outerY} width={outerW} height={padT} fill={bandFill} />
                  )}
                  {padB > 0 && (
                    <Rect
                      x={outerX}
                      y={targetImageLayer.y + targetImageLayer.height}
                      width={outerW}
                      height={padB}
                      fill={bandFill}
                    />
                  )}
                  {padL > 0 && (
                    <Rect
                      x={outerX}
                      y={targetImageLayer.y}
                      width={padL}
                      height={targetImageLayer.height}
                      fill={bandFill}
                    />
                  )}
                  {padR > 0 && (
                    <Rect
                      x={targetImageLayer.x + targetImageLayer.width}
                      y={targetImageLayer.y}
                      width={padR}
                      height={targetImageLayer.height}
                      fill={bandFill}
                    />
                  )}
                  <Rect
                    x={outerX}
                    y={outerY}
                    width={outerW}
                    height={outerH}
                    stroke="#60a5fa"
                    strokeWidth={1.75 / zoom}
                    dash={[8 / zoom, 5 / zoom]}
                  />
                </Group>
              );
            })()}

          {/* Interactive 3D Depth Relight Light Source Pin */}
          {depthRelight?.enabled &&
            targetImageLayer &&
            !cropRect && (() => {
              const pinX = targetImageLayer.x + depthRelight.lightX * targetImageLayer.width;
              const pinY = targetImageLayer.y + depthRelight.lightY * targetImageLayer.height;
              const lightCol = depthRelight.lightColor || '#fff5e4';
              const haloRadius = Math.max(
                24 / zoom,
                ((depthRelight.radius / 100) * Math.min(targetImageLayer.width, targetImageLayer.height)) * 0.32,
              );
              const coreRadius = 9 / zoom;
              const ringRadius = 17 / zoom;
              return (
                <Group
                  name="relight-light-pin"
                  x={pinX}
                  y={pinY}
                  draggable
                  onMouseEnter={(e) => {
                    const st = e.target.getStage();
                    if (st) st.container().style.cursor = 'grab';
                  }}
                  onMouseLeave={(e) => {
                    const st = e.target.getStage();
                    if (st) st.container().style.cursor = '';
                  }}
                  onMouseDown={(e) => {
                    e.cancelBubble = true;
                  }}
                  onTouchStart={(e) => {
                    e.cancelBubble = true;
                  }}
                  onDragStart={(e) => {
                    e.cancelBubble = true;
                    const st = e.target.getStage();
                    if (st) st.container().style.cursor = 'grabbing';
                  }}
                  onDragMove={(e) => {
                    e.cancelBubble = true;
                    if (!onMoveRelightPin) return;
                    const pos = e.target.position();
                    const nx = Math.max(
                      0,
                      Math.min(1, (pos.x - targetImageLayer.x) / Math.max(1, targetImageLayer.width)),
                    );
                    const ny = Math.max(
                      0,
                      Math.min(1, (pos.y - targetImageLayer.y) / Math.max(1, targetImageLayer.height)),
                    );
                    onMoveRelightPin(nx, ny);
                  }}
                  onDragEnd={(e) => {
                    e.cancelBubble = true;
                    const st = e.target.getStage();
                    if (st) st.container().style.cursor = 'grab';
                  }}
                >
                  {/* Soft falloff indicator ring */}
                  <KonvaCircle
                    x={0}
                    y={0}
                    radius={haloRadius}
                    stroke={lightCol}
                    strokeWidth={1.25 / zoom}
                    dash={[6 / zoom, 5 / zoom]}
                    opacity={0.55}
                    listening={false}
                  />
                  {/* Warm/cool outer rim glow */}
                  <KonvaCircle
                    x={0}
                    y={0}
                    radius={ringRadius}
                    fill={lightCol}
                    opacity={0.28}
                    stroke={lightCol}
                    strokeWidth={1.75 / zoom}
                  />
                  {/* Crisp bulb core */}
                  <KonvaCircle
                    x={0}
                    y={0}
                    radius={coreRadius}
                    fill="#ffffff"
                    stroke="#09090b"
                    strokeWidth={2 / zoom}
                    shadowColor={lightCol}
                    shadowBlur={14 / zoom}
                    shadowOpacity={0.9}
                  />
                </Group>
              );
            })()}

          {/* Clone Stamp Source Crosshair */}
          {activeTool === 'clone-stamp' && cloneSource && targetImageLayer && (() => {
            const sx =
              targetImageLayer.x +
              (cloneSource.x / Math.max(1, targetImageLayer.naturalWidth)) * targetImageLayer.width;
            const sy =
              targetImageLayer.y +
              (cloneSource.y / Math.max(1, targetImageLayer.naturalHeight)) * targetImageLayer.height;
            const r = 10 / zoom;
            return (
              <Group x={sx} y={sy}>
                <KonvaCircle radius={r} stroke="#38bdf8" strokeWidth={1.5 / zoom} />
                <Line points={[-r * 1.4, 0, r * 1.4, 0]} stroke="#38bdf8" strokeWidth={1.5 / zoom} />
                <Line points={[0, -r * 1.4, 0, r * 1.4]} stroke="#38bdf8" strokeWidth={1.5 / zoom} />
              </Group>
            );
          })()}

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

      {/* Compact Smart Select quick Clear / Remove bar */}
      {showSmartSelectActions && (
        <div
          role="toolbar"
          aria-label="Smart Select Actions"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            left: '50%',
            bottom: mobileMode ? 'max(16px, calc(env(safe-area-inset-bottom, 0px) + 12px))' : 22,
            transform: 'translateX(-50%)',
            zIndex: 35,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            maxWidth: 'calc(100% - 24px)',
            padding: '5px 7px',
            borderRadius: 999,
            background: 'rgba(15, 18, 25, 0.86)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            backdropFilter: 'blur(14px) saturate(140%)',
            WebkitBackdropFilter: 'blur(14px) saturate(140%)',
            boxShadow:
              '0 10px 28px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
          }}
        >
          {onChangeObjectRemovalOp && (
            <div
              role="group"
              aria-label="Mask Refinement Operation"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: 2,
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
              }}
            >
              <button
                type="button"
                data-testid="canvas-pill-op-add"
                aria-pressed={objectRemovalOp === 'add'}
                onClick={() => onChangeObjectRemovalOp('add')}
                style={{
                  minHeight: mobileMode ? 26 : 22,
                  padding: '0 8px',
                  borderRadius: 999,
                  border: 'none',
                  background: objectRemovalOp === 'add' ? 'rgba(37, 99, 235, 0.85)' : 'transparent',
                  color: objectRemovalOp === 'add' ? '#ffffff' : '#d4d4d8',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
                title="Add to removal mask"
              >
                + Add
              </button>
              <button
                type="button"
                data-testid="canvas-pill-op-subtract"
                aria-pressed={objectRemovalOp === 'subtract'}
                onClick={() => onChangeObjectRemovalOp('subtract')}
                style={{
                  minHeight: mobileMode ? 26 : 22,
                  padding: '0 8px',
                  borderRadius: 999,
                  border: 'none',
                  background:
                    objectRemovalOp === 'subtract' ? 'rgba(244, 63, 94, 0.85)' : 'transparent',
                  color: objectRemovalOp === 'subtract' ? '#ffffff' : '#d4d4d8',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
                title="Subtract from removal mask"
              >
                - Sub
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={smartSelectBusy}
            onClick={onClearSmartSelect}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              minHeight: mobileMode ? 30 : 26,
              padding: mobileMode ? '0 12px' : '0 10px',
              borderRadius: 999,
              border: '1px solid rgba(255, 255, 255, 0.14)',
              background: 'rgba(255, 255, 255, 0.07)',
              color: '#e5e7eb',
              fontSize: 12,
              fontWeight: 500,
              whiteSpace: 'nowrap',
              opacity: smartSelectBusy ? 0.5 : 1,
              cursor: smartSelectBusy ? 'not-allowed' : 'pointer',
            }}
            title="Clear selection (Esc)"
          >
            <X size={13} />
            <span>Clear</span>
          </button>
          <button
            type="button"
            disabled={smartSelectBusy}
            onClick={onConfirmSmartSelectRemoval}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              minHeight: mobileMode ? 30 : 26,
              padding: mobileMode ? '0 14px' : '0 12px',
              borderRadius: 999,
              border: '1px solid rgba(255, 255, 255, 0.18)',
              background: '#2563eb',
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              opacity: smartSelectBusy ? 0.5 : 1,
              cursor: smartSelectBusy ? 'not-allowed' : 'pointer',
              boxShadow: '0 2px 10px rgba(37, 99, 235, 0.45)',
            }}
            title="Remove selected object (Enter)"
          >
            <Check size={13} />
            <span>Remove</span>
          </button>
        </div>
      )}

      {/* Interactive On-Canvas Local Mask Overlay (Red Rubylith + Draggable Pins) */}
      {activeLocalMask && showMaskOverlay && targetImageLayer && onUpdateLocalMask && !cropRect && (
        <MaskCanvasOverlay
          mask={activeLocalMask}
          left={artboardX + targetImageLayer.x * zoom}
          top={artboardY + targetImageLayer.y * zoom}
          width={targetImageLayer.width * zoom}
          height={targetImageLayer.height * zoom}
          overlayStyle={maskOverlayStyle}
          onBeginEdit={onBeginInteraction}
          onUpdateMask={onUpdateLocalMask}
        />
      )}

      {/* Interactive Drag-Box Color/Luminance Sampler Marquee */}
      {sampleDragBox &&
        (Math.abs(sampleDragBox.x1 - sampleDragBox.x0) > 4 ||
          Math.abs(sampleDragBox.y1 - sampleDragBox.y0) > 4) && (
          <div
            data-testid="color-sample-drag-box"
            style={{
              position: 'absolute',
              left: Math.min(sampleDragBox.x0, sampleDragBox.x1),
              top: Math.min(sampleDragBox.y0, sampleDragBox.y1),
              width: Math.abs(sampleDragBox.x1 - sampleDragBox.x0),
              height: Math.abs(sampleDragBox.y1 - sampleDragBox.y0),
              border: '1.5px dashed #38bdf8',
              background: 'rgba(56, 189, 248, 0.14)',
              boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.5)',
              pointerEvents: 'none',
              zIndex: 42,
            }}
          />
        )}

      {/* Interactive On-Canvas Crop Box Overlay */}
      {cropRect && (
        <div
          className="photo-crop-overlay-layer"
          data-testid="photo-crop-overlay"
          style={{
            left: artboardX,
            top: artboardY,
            width: docWidth * zoom,
            height: docHeight * zoom,
          }}
        >
          {/* Dark outside scrim */}
          <div
            className="photo-crop-scrim"
            style={{ top: 0, left: 0, right: 0, height: cropRect.y * zoom }}
          />
          <div
            className="photo-crop-scrim"
            style={{
              top: (cropRect.y + cropRect.height) * zoom,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          />
          <div
            className="photo-crop-scrim"
            style={{
              top: cropRect.y * zoom,
              left: 0,
              width: cropRect.x * zoom,
              height: cropRect.height * zoom,
            }}
          />
          <div
            className="photo-crop-scrim"
            style={{
              top: cropRect.y * zoom,
              left: (cropRect.x + cropRect.width) * zoom,
              right: 0,
              height: cropRect.height * zoom,
            }}
          />

          {/* Interactive crop frame */}
          <div
            className="photo-crop-box"
            data-testid="photo-crop-box"
            style={{
              left: cropRect.x * zoom,
              top: cropRect.y * zoom,
              width: cropRect.width * zoom,
              height: cropRect.height * zoom,
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              cropDragRef.current = {
                mode: 'move',
                startClientX: e.clientX,
                startClientY: e.clientY,
                startRect: cropRect,
              };
            }}
          >
            {/* Rule of thirds grid */}
            <div className="photo-crop-thirds-v" style={{ left: '33.33%' }} />
            <div className="photo-crop-thirds-v" style={{ left: '66.66%' }} />
            <div className="photo-crop-thirds-h" style={{ top: '33.33%' }} />
            <div className="photo-crop-thirds-h" style={{ top: '66.66%' }} />

            <span className="photo-crop-badge mono">
              {cropRect.width} × {cropRect.height}px
            </span>

            {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((dir) => (
              <div
                key={dir}
                className={`photo-crop-handle handle-${dir}`}
                data-crop-handle={dir}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  cropDragRef.current = {
                    mode: dir,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    startRect: cropRect,
                  };
                }}
              />
            ))}
          </div>

          {/* Floating Apply / Cancel bar (desktop only; mobile uses bottom contextual strip) */}
          {!mobileMode && (
            <div
              className="photo-crop-floating-bar"
              style={{
                left: Math.max(8, cropRect.x * zoom + (cropRect.width * zoom) / 2),
                top: Math.min(docHeight * zoom + 12, (cropRect.y + cropRect.height) * zoom + 12),
              }}
            >
              <button
                id="photo-stage-crop-apply"
                type="button"
                className="photo-crop-bar-btn primary"
                onClick={onApplyCrop}
              >
                <Check size={13} /> Apply Crop
              </button>
              <button
                id="photo-stage-crop-cancel"
                type="button"
                className="photo-crop-bar-btn"
                onClick={onCancelCrop}
              >
                <X size={13} /> Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {/* Inline Text Editor Overlay (on double-click of any TextLayer) */}
      {editingTextLayer && (
        <textarea
          autoFocus
          data-testid="photo-inline-text-editor"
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

      {/* Empty Stage CTA */}
      {layers.length === 0 && (onUploadImageClick || onOpenStockPhotos) && (
        <div className="photo-empty-stage-cta">
          <div className="photo-empty-stage-card">
            <ImageIcon size={24} style={{ color: 'var(--accent, #2563eb)' }} />
            <h3>Start Editing a Photo</h3>
            <p>
              Import a local image or pick from our open-source Stock Photo Library
              for WebGL2 LUTs, adjustments, retouching, and typography.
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
      {!disableLocalDropOverlay && isDraggingFile && (
        <div className="photo-drop-overlay">
          <Upload size={28} />
          <strong>Drop image onto canvas</strong>
          <span>PNG, JPG, WebP, or SVG added as a new layer</span>
        </div>
      )}

      {/* Bottom Canvas Status Bar (tablet only; desktopProMode uses top bar + metadata pill, mobileMode has zero HUD) */}
      {!mobileMode && !desktopProMode && (
        <div className="photo-stage-hud" role="toolbar" aria-label="Canvas status bar">
          <button
            id="photo-hud-dim-btn"
            type="button"
            className="photo-hud-dim mono"
            onClick={onOpenResize}
            title="Click to resize canvas"
          >
            {docWidth} × {docHeight}px
          </button>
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
          <button
            id="photo-pan-toggle"
            type="button"
            className={`photo-hud-btn ${activeTool === 'pan' ? 'active' : ''}`}
            onClick={onTogglePanTool}
            title="Hand / Pan tool (or hold Space)"
          >
            <Hand size={13} />
            <span>Pan</span>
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
      )}
    </div>
  );
});
