import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  SplitSquareHorizontal,
  Ruler,
  Grid3x3,
  Upload,
} from 'lucide-react';
import {
  aspectRatioNumber,
  createLayerId,
  type BrushSettings,
  type CanvasTheme,
  type CropRect,
  type PhotoLayer,
  type PhotoTool,
  type RasterLayer,
  type ShapeLayer,
  type ShapeToolSettings,
  type TextLayer,
  type TextToolSettings,
} from './types';
import {
  documentPointToLayerLocal,
  hitTestLayer,
  stampBrushSegment,
  type RasterImageCache,
} from './compositor';

interface CanvasStageProps {
  docWidth: number;
  docHeight: number;
  layers: PhotoLayer[];
  selectedLayerId: string | null;
  activeTool: PhotoTool;
  theme: CanvasTheme;
  showRulers: boolean;
  showGuides: boolean;
  beforeAfterEnabled: boolean;
  beforeAfterSplit: number; // 0..100 (%)
  onBeforeAfterToggle: () => void;
  onBeforeAfterSplitChange: (pct: number) => void;
  onToggleRulers: () => void;
  onToggleGuides: () => void;
  zoom: number; // 0.25..4
  pan: { x: number; y: number };
  onZoomChange: (nextZoom: number) => void;
  onPanChange: (nextPan: { x: number; y: number }) => void;
  onFitToScreen: () => void;
  ungradedCanvas: HTMLCanvasElement | null;
  gradedCanvas: HTMLCanvasElement | null;
  renderVersion: number;
  imageCache: RasterImageCache;
  cropRect: CropRect | null;
  onCropRectChange: (next: CropRect) => void;
  brushSettings: BrushSettings;
  shapeSettings: ShapeToolSettings;
  textSettings: TextToolSettings;
  onSelectLayer: (id: string | null) => void;
  onUpdateLayerLive: (id: string, patch: Partial<PhotoLayer>) => void;
  onCommitLayerTransform: () => void;
  onBeginLayerInteraction: () => void;
  onCreateLayer: (layer: PhotoLayer) => void;
  onSampleColor: (hex: string) => void;
  onDropFiles: (files: FileList) => void;
  viewportRef: React.RefObject<HTMLDivElement | null>;
}

type TransformHandle =
  | 'move'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'rotate';

type CropHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function CanvasStage({
  docWidth,
  docHeight,
  layers,
  selectedLayerId,
  activeTool,
  theme,
  showRulers,
  showGuides,
  beforeAfterEnabled,
  beforeAfterSplit,
  onBeforeAfterToggle,
  onBeforeAfterSplitChange,
  onToggleRulers,
  onToggleGuides,
  zoom,
  pan,
  onZoomChange,
  onPanChange,
  onFitToScreen,
  ungradedCanvas,
  gradedCanvas,
  renderVersion,
  imageCache,
  cropRect,
  onCropRectChange,
  brushSettings,
  shapeSettings,
  textSettings,
  onSelectLayer,
  onUpdateLayerLive,
  onCommitLayerTransform,
  onBeginLayerInteraction,
  onCreateLayer,
  onSampleColor,
  onDropFiles,
  viewportRef,
}: CanvasStageProps) {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const topRulerRef = useRef<HTMLCanvasElement | null>(null);
  const leftRulerRef = useRef<HTMLCanvasElement | null>(null);
  const stageSurfaceRef = useRef<HTMLDivElement | null>(null);

  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [cursorDoc, setCursorDoc] = useState<{ x: number; y: number } | null>(null);
  const [cursorClient, setCursorClient] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [sampledPreview, setSampledPreview] = useState<string | null>(null);
  const [drawingShapePreview, setDrawingShapePreview] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  // Active interaction refs
  const panDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  const transformDragRef = useRef<{
    handle: TransformHandle;
    layerId: string;
    startDocX: number;
    startDocY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origRot: number;
    centerX: number;
    centerY: number;
    startAngle: number;
  } | null>(null);

  const cropDragRef = useRef<{
    handle: CropHandle;
    startDocX: number;
    startDocY: number;
    orig: CropRect;
  } | null>(null);

  const brushStrokeRef = useRef<{
    layerId: string;
    layer: RasterLayer;
    scratchCanvas: HTMLCanvasElement;
    scratchCtx: CanvasRenderingContext2D;
    lastBmpX: number;
    lastBmpY: number;
    dirty: boolean;
  } | null>(null);

  const shapeDragRef = useRef<{
    startDocX: number;
    startDocY: number;
  } | null>(null);

  const splitDragRef = useRef(false);

  // Spacebar temporary hand/pan mode
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Paint the display canvas from ungraded + graded canvases (with live Before/After split & straighten preview)
  useEffect(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    if (canvas.width !== docWidth) canvas.width = docWidth;
    if (canvas.height !== docHeight) canvas.height = docHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, docWidth, docHeight);

    const drawSource = (src: HTMLCanvasElement | null) => {
      if (!src) return;
      ctx.save();
      if (activeTool === 'crop' && cropRect && cropRect.straighten !== 0) {
        const cx = cropRect.x + cropRect.width / 2;
        const cy = cropRect.y + cropRect.height / 2;
        ctx.translate(cx, cy);
        ctx.rotate((cropRect.straighten * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    };

    if (beforeAfterEnabled && ungradedCanvas && gradedCanvas) {
      const splitPx = Math.round((beforeAfterSplit / 100) * docWidth);
      // Left: Before (ungraded)
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitPx, docHeight);
      ctx.clip();
      drawSource(ungradedCanvas);
      ctx.restore();

      // Right: After (graded)
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitPx, 0, docWidth - splitPx, docHeight);
      ctx.clip();
      drawSource(gradedCanvas);
      ctx.restore();
    } else {
      drawSource(gradedCanvas ?? ungradedCanvas);
    }
  }, [
    docWidth,
    docHeight,
    ungradedCanvas,
    gradedCanvas,
    renderVersion,
    beforeAfterEnabled,
    beforeAfterSplit,
    activeTool,
    cropRect,
  ]);

  // Draw crisp dynamic rulers
  useEffect(() => {
    if (!showRulers) return;
    const vp = viewportRef.current;
    const topRuler = topRulerRef.current;
    const leftRuler = leftRulerRef.current;
    if (!vp || !topRuler || !leftRuler) return;

    const vpW = vp.clientWidth;
    const vpH = vp.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    const rulerSize = 20;

    // Document top-left inside viewport coordinates
    const originX = vpW / 2 + pan.x - (docWidth * zoom) / 2;
    const originY = vpH / 2 + pan.y - (docHeight * zoom) / 2;

    const bg = theme === 'dark' ? '#131924' : '#f1f5f9';
    const border = theme === 'dark' ? 'rgba(148,163,184,0.22)' : 'rgba(15,23,42,0.12)';
    const tickColor = theme === 'dark' ? '#94a3b8' : '#64748b';
    const accent = '#3b82f6';

    // Choose clean step in document pixels
    const rawStep = 64 / Math.max(0.1, zoom);
    const steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000];
    const majorStep = steps.find((s) => s >= rawStep) ?? 1000;
    const minorStep = majorStep / 5;

    // Horizontal ruler
    topRuler.width = Math.max(1, Math.floor(vpW * dpr));
    topRuler.height = Math.floor(rulerSize * dpr);
    const hCtx = topRuler.getContext('2d');
    if (hCtx) {
      hCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hCtx.fillStyle = bg;
      hCtx.fillRect(0, 0, vpW, rulerSize);
      hCtx.strokeStyle = border;
      hCtx.beginPath();
      hCtx.moveTo(0, rulerSize - 0.5);
      hCtx.lineTo(vpW, rulerSize - 0.5);
      hCtx.stroke();

      const startDoc = Math.floor((-originX / zoom) / minorStep) * minorStep;
      const endDoc = Math.ceil(((vpW - originX) / zoom) / minorStep) * minorStep;

      hCtx.fillStyle = tickColor;
      hCtx.strokeStyle = tickColor;
      hCtx.font = '10px ui-monospace, SFMono-Regular, monospace';
      hCtx.textBaseline = 'top';

      for (let d = startDoc; d <= endDoc; d += minorStep) {
        const sx = Math.round(originX + d * zoom) + 0.5;
        if (sx < rulerSize || sx > vpW) continue;
        const isMajor = Math.abs(d % majorStep) < 0.001;
        hCtx.beginPath();
        hCtx.moveTo(sx, isMajor ? 2 : 13);
        hCtx.lineTo(sx, rulerSize);
        hCtx.stroke();
        if (isMajor) {
          hCtx.fillText(String(Math.round(d)), sx + 3, 2);
        }
      }

      if (cursorDoc) {
        const cx = originX + cursorDoc.x * zoom;
        if (cx >= rulerSize && cx <= vpW) {
          hCtx.strokeStyle = accent;
          hCtx.lineWidth = 1.5;
          hCtx.beginPath();
          hCtx.moveTo(cx, 0);
          hCtx.lineTo(cx, rulerSize);
          hCtx.stroke();
        }
      }
    }

    // Vertical ruler
    leftRuler.width = Math.floor(rulerSize * dpr);
    leftRuler.height = Math.max(1, Math.floor(vpH * dpr));
    const vCtx = leftRuler.getContext('2d');
    if (vCtx) {
      vCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      vCtx.fillStyle = bg;
      vCtx.fillRect(0, 0, rulerSize, vpH);
      vCtx.strokeStyle = border;
      vCtx.beginPath();
      vCtx.moveTo(rulerSize - 0.5, 0);
      vCtx.lineTo(rulerSize - 0.5, vpH);
      vCtx.stroke();

      const startDoc = Math.floor((-originY / zoom) / minorStep) * minorStep;
      const endDoc = Math.ceil(((vpH - originY) / zoom) / minorStep) * minorStep;

      vCtx.fillStyle = tickColor;
      vCtx.strokeStyle = tickColor;
      vCtx.font = '10px ui-monospace, SFMono-Regular, monospace';

      for (let d = startDoc; d <= endDoc; d += minorStep) {
        const sy = Math.round(originY + d * zoom) + 0.5;
        if (sy < rulerSize || sy > vpH) continue;
        const isMajor = Math.abs(d % majorStep) < 0.001;
        vCtx.beginPath();
        vCtx.moveTo(isMajor ? 2 : 13, sy);
        vCtx.lineTo(rulerSize, sy);
        vCtx.stroke();
        if (isMajor) {
          vCtx.save();
          vCtx.translate(11, sy + 3);
          vCtx.rotate(-Math.PI / 2);
          vCtx.textAlign = 'right';
          vCtx.fillText(String(Math.round(d)), 0, 0);
          vCtx.restore();
        }
      }

      if (cursorDoc) {
        const cy = originY + cursorDoc.y * zoom;
        if (cy >= rulerSize && cy <= vpH) {
          vCtx.strokeStyle = accent;
          vCtx.lineWidth = 1.5;
          vCtx.beginPath();
          vCtx.moveTo(0, cy);
          vCtx.lineTo(rulerSize, cy);
          vCtx.stroke();
        }
      }
    }
  }, [showRulers, zoom, pan, docWidth, docHeight, theme, cursorDoc, viewportRef]);

  const clientToDoc = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const surface = stageSurfaceRef.current;
      if (!surface) return null;
      const rect = surface.getBoundingClientRect();
      return {
        x: (clientX - rect.left) / zoom,
        y: (clientY - rect.top) / zoom,
      };
    },
    [zoom],
  );

  const sampleCanvasAtDoc = useCallback(
    (docX: number, docY: number) => {
      const src = displayCanvasRef.current;
      if (!src) return;
      const px = Math.floor(docX);
      const py = Math.floor(docY);
      if (px < 0 || py < 0 || px >= src.width || py >= src.height) return;
      const ctx = src.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const data = ctx.getImageData(px, py, 1, 1).data;
      const hex = rgbToHex(data[0], data[1], data[2]);
      setSampledPreview(hex);
      onSampleColor(hex);
    },
    [onSampleColor],
  );

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.max(0.25, Math.min(4, Number((zoom * factor).toFixed(3))));
      onZoomChange(next);
    }
  };

  const startBrushStroke = (docPt: { x: number; y: number }) => {
    let target = layers.find((l) => l.id === selectedLayerId && l.kind === 'raster' && !l.locked) as
      | RasterLayer
      | undefined;

    if (!target) {
      // Automatically create a fresh Paint raster layer if active layer isn't paintable
      const blank = document.createElement('canvas');
      blank.width = docWidth;
      blank.height = docHeight;
      const newLayer: RasterLayer = {
        id: createLayerId('paint'),
        name: `Paint Layer ${layers.length + 1}`,
        kind: 'raster',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 0,
        y: 0,
        width: docWidth,
        height: docHeight,
        rotation: 0,
        flipX: false,
        flipY: false,
        dataUrl: blank.toDataURL('image/png'),
        bitmapWidth: docWidth,
        bitmapHeight: docHeight,
      };
      onCreateLayer(newLayer);
      target = newLayer;
    } else {
      onBeginLayerInteraction();
    }

    const scratch = document.createElement('canvas');
    scratch.width = target.bitmapWidth;
    scratch.height = target.bitmapHeight;
    const sCtx = scratch.getContext('2d');
    if (!sCtx) return;

    const existingImg = imageCache.get(target.dataUrl);
    if (existingImg) {
      sCtx.drawImage(existingImg, 0, 0, target.bitmapWidth, target.bitmapHeight);
    }

    const { lx, ly } = documentPointToLayerLocal(target, docPt.x, docPt.y);
    const bmpX = (lx / Math.max(1, target.width)) * target.bitmapWidth;
    const bmpY = (ly / Math.max(1, target.height)) * target.bitmapHeight;

    const scaledSettings: BrushSettings = {
      ...brushSettings,
      size: brushSettings.size * (target.bitmapWidth / Math.max(1, target.width)),
    };

    stampBrushSegment(sCtx, bmpX, bmpY, bmpX, bmpY, scaledSettings, activeTool === 'eraser');

    const nextUrl = scratch.toDataURL('image/png');
    const previewImg = new Image();
    previewImg.src = nextUrl;
    imageCache.prime(nextUrl, previewImg);

    onUpdateLayerLive(target.id, { dataUrl: nextUrl });

    brushStrokeRef.current = {
      layerId: target.id,
      layer: target,
      scratchCanvas: scratch,
      scratchCtx: sCtx,
      lastBmpX: bmpX,
      lastBmpY: bmpY,
      dirty: true,
    };
  };

  const handleViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (splitDragRef.current) return;

    // Middle click, Hand tool, or Spacebar => Pan
    if (e.button === 1 || activeTool === 'hand' || spacePressed) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanning(true);
      panDragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        originPanX: pan.x,
        originPanY: pan.y,
      };
      return;
    }

    if (e.button !== 0) return;

    // Zoom tool click
    if (activeTool === 'zoom') {
      const factor = e.altKey ? 1 / 1.25 : 1.25;
      onZoomChange(Math.max(0.25, Math.min(4, Number((zoom * factor).toFixed(3)))));
      return;
    }

    const docPt = clientToDoc(e.clientX, e.clientY);
    if (!docPt) return;

    if (activeTool === 'eyedropper') {
      e.currentTarget.setPointerCapture(e.pointerId);
      sampleCanvasAtDoc(docPt.x, docPt.y);
      return;
    }

    if (activeTool === 'brush' || activeTool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      startBrushStroke(docPt);
      return;
    }

    if (activeTool === 'text') {
      // Check if clicking an existing text layer first
      const hit = hitTestLayer(layers, docPt.x, docPt.y);
      if (hit && hit.kind === 'text') {
        onSelectLayer(hit.id);
        return;
      }
      const w = Math.min(docWidth * 0.6, 360);
      const h = Math.max(48, Math.round(textSettings.fontSize * 1.6));
      const newText: TextLayer = {
        id: createLayerId('text'),
        name: 'Text Layer',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: Math.round(docPt.x - w / 2),
        y: Math.round(docPt.y - h / 2),
        width: Math.round(w),
        height: h,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'New Headline',
        fontFamily: textSettings.fontFamily,
        fontSize: textSettings.fontSize,
        fontWeight: textSettings.fontWeight,
        color: textSettings.color,
        align: textSettings.align,
        lineHeight: 1.2,
        shadow: textSettings.shadow,
      };
      onCreateLayer(newText);
      return;
    }

    if (activeTool === 'shape') {
      e.currentTarget.setPointerCapture(e.pointerId);
      shapeDragRef.current = { startDocX: docPt.x, startDocY: docPt.y };
      setDrawingShapePreview({ x: docPt.x, y: docPt.y, width: 1, height: 1 });
      return;
    }

    if (activeTool === 'select') {
      const hit = hitTestLayer(layers, docPt.x, docPt.y);
      if (hit) {
        onSelectLayer(hit.id);
        e.currentTarget.setPointerCapture(e.pointerId);
        onBeginLayerInteraction();
        transformDragRef.current = {
          handle: 'move',
          layerId: hit.id,
          startDocX: docPt.x,
          startDocY: docPt.y,
          origX: hit.x,
          origY: hit.y,
          origW: hit.width,
          origH: hit.height,
          origRot: hit.rotation,
          centerX: hit.x + hit.width / 2,
          centerY: hit.y + hit.height / 2,
          startAngle: 0,
        };
      }
    }
  };

  const handleViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    setCursorClient({ x: e.clientX, y: e.clientY });
    const docPt = clientToDoc(e.clientX, e.clientY);
    if (docPt) {
      setCursorDoc({ x: Math.round(docPt.x), y: Math.round(docPt.y) });
    }

    if (splitDragRef.current && stageSurfaceRef.current) {
      const rect = stageSurfaceRef.current.getBoundingClientRect();
      const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      onBeforeAfterSplitChange(Math.round(pct));
      return;
    }

    if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.startClientX;
      const dy = e.clientY - panDragRef.current.startClientY;
      onPanChange({
        x: panDragRef.current.originPanX + dx,
        y: panDragRef.current.originPanY + dy,
      });
      return;
    }

    if (activeTool === 'eyedropper' && e.buttons === 1 && docPt) {
      sampleCanvasAtDoc(docPt.x, docPt.y);
      return;
    }

    if (brushStrokeRef.current && docPt) {
      const st = brushStrokeRef.current;
      const { lx, ly } = documentPointToLayerLocal(st.layer, docPt.x, docPt.y);
      const bmpX = (lx / Math.max(1, st.layer.width)) * st.layer.bitmapWidth;
      const bmpY = (ly / Math.max(1, st.layer.height)) * st.layer.bitmapHeight;
      const scaledSettings: BrushSettings = {
        ...brushSettings,
        size: brushSettings.size * (st.layer.bitmapWidth / Math.max(1, st.layer.width)),
      };
      stampBrushSegment(
        st.scratchCtx,
        st.lastBmpX,
        st.lastBmpY,
        bmpX,
        bmpY,
        scaledSettings,
        activeTool === 'eraser',
      );
      st.lastBmpX = bmpX;
      st.lastBmpY = bmpY;
      const nextUrl = st.scratchCanvas.toDataURL('image/png');
      const img = new Image();
      img.src = nextUrl;
      imageCache.prime(nextUrl, img);
      onUpdateLayerLive(st.layerId, { dataUrl: nextUrl });
      return;
    }

    if (shapeDragRef.current && docPt) {
      const sx = shapeDragRef.current.startDocX;
      const sy = shapeDragRef.current.startDocY;
      let w = docPt.x - sx;
      let h = docPt.y - sy;
      if (e.shiftKey) {
        const side = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * side;
        h = Math.sign(h || 1) * side;
      }
      setDrawingShapePreview({
        x: Math.min(sx, sx + w),
        y: Math.min(sy, sy + h),
        width: Math.abs(w),
        height: Math.abs(h),
      });
      return;
    }

    if (transformDragRef.current && docPt) {
      const t = transformDragRef.current;
      const dx = docPt.x - t.startDocX;
      const dy = docPt.y - t.startDocY;

      if (t.handle === 'move') {
        onUpdateLayerLive(t.layerId, {
          x: Math.round(t.origX + dx),
          y: Math.round(t.origY + dy),
        });
        return;
      }

      if (t.handle === 'rotate') {
        const curAngle = Math.atan2(docPt.y - t.centerY, docPt.x - t.centerX);
        let deg = t.origRot + ((curAngle - t.startAngle) * 180) / Math.PI;
        if (e.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        } else {
          deg = Math.round(deg);
        }
        onUpdateLayerLive(t.layerId, { rotation: deg });
        return;
      }

      // Corner / edge resize
      let nx = t.origX;
      let ny = t.origY;
      let nw = t.origW;
      let nh = t.origH;
      const aspect = t.origW / Math.max(1, t.origH);

      if (t.handle.includes('e')) nw = Math.max(16, t.origW + dx);
      if (t.handle.includes('s')) nh = Math.max(16, t.origH + dy);
      if (t.handle.includes('w')) {
        nw = Math.max(16, t.origW - dx);
        nx = t.origX + (t.origW - nw);
      }
      if (t.handle.includes('n')) {
        nh = Math.max(16, t.origH - dy);
        ny = t.origY + (t.origH - nh);
      }

      if (e.shiftKey && t.handle.length === 2) {
        if (nw / nh > aspect) {
          nh = Math.max(16, nw / aspect);
        } else {
          nw = Math.max(16, nh * aspect);
        }
        if (t.handle.includes('w')) nx = t.origX + (t.origW - nw);
        if (t.handle.includes('n')) ny = t.origY + (t.origH - nh);
      }

      onUpdateLayerLive(t.layerId, {
        x: Math.round(nx),
        y: Math.round(ny),
        width: Math.round(nw),
        height: Math.round(nh),
      });
      return;
    }

    if (cropDragRef.current && docPt) {
      const c = cropDragRef.current;
      const dx = docPt.x - c.startDocX;
      const dy = docPt.y - c.startDocY;
      const ratio = aspectRatioNumber(c.orig.aspect);

      let nx = c.orig.x;
      let ny = c.orig.y;
      let nw = c.orig.width;
      let nh = c.orig.height;

      if (c.handle === 'move') {
        nx = Math.max(0, Math.min(docWidth - nw, c.orig.x + dx));
        ny = Math.max(0, Math.min(docHeight - nh, c.orig.y + dy));
      } else {
        if (c.handle.includes('e')) nw = Math.max(32, Math.min(docWidth - c.orig.x, c.orig.width + dx));
        if (c.handle.includes('s')) nh = Math.max(32, Math.min(docHeight - c.orig.y, c.orig.height + dy));
        if (c.handle.includes('w')) {
          const maxLeft = c.orig.x + c.orig.width - 32;
          nx = Math.max(0, Math.min(maxLeft, c.orig.x + dx));
          nw = c.orig.x + c.orig.width - nx;
        }
        if (c.handle.includes('n')) {
          const maxTop = c.orig.y + c.orig.height - 32;
          ny = Math.max(0, Math.min(maxTop, c.orig.y + dy));
          nh = c.orig.y + c.orig.height - ny;
        }

        if (ratio !== null) {
          if (c.handle === 'n' || c.handle === 's') {
            nw = Math.min(docWidth - nx, nh * ratio);
            nh = nw / ratio;
          } else {
            nh = Math.min(docHeight - ny, nw / ratio);
            nw = nh * ratio;
          }
          if (c.handle.includes('w')) nx = Math.max(0, c.orig.x + c.orig.width - nw);
          if (c.handle.includes('n')) ny = Math.max(0, c.orig.y + c.orig.height - nh);
        }
      }

      onCropRectChange({
        ...c.orig,
        x: Math.round(nx),
        y: Math.round(ny),
        width: Math.max(32, Math.round(nw)),
        height: Math.max(32, Math.round(nh)),
      });
    }
  };

  const handleViewportPointerUp = () => {
    splitDragRef.current = false;
    if (panDragRef.current) {
      panDragRef.current = null;
      setIsPanning(false);
    }
    cropDragRef.current = null;

    if (transformDragRef.current) {
      transformDragRef.current = null;
      onCommitLayerTransform();
    }

    if (brushStrokeRef.current) {
      brushStrokeRef.current = null;
      onCommitLayerTransform();
    }

    if (shapeDragRef.current) {
      shapeDragRef.current = null;
      if (drawingShapePreview && (drawingShapePreview.width > 8 || drawingShapePreview.height > 8)) {
        const w = Math.max(16, Math.round(drawingShapePreview.width));
        const h = Math.max(16, Math.round(drawingShapePreview.height));
        const newShape: ShapeLayer = {
          id: createLayerId('shape'),
          name: `Shape (${shapeSettings.shapeKind})`,
          kind: 'shape',
          visible: true,
          locked: false,
          opacity: 100,
          blendMode: 'normal',
          x: Math.round(drawingShapePreview.x),
          y: Math.round(drawingShapePreview.y),
          width: w,
          height: h,
          rotation: 0,
          flipX: false,
          flipY: false,
          shapeKind: shapeSettings.shapeKind,
          fillColor: shapeSettings.fillColor,
          fillEnabled: shapeSettings.fillEnabled,
          strokeColor: shapeSettings.strokeColor,
          strokeWidth: shapeSettings.strokeWidth,
          cornerRadius: shapeSettings.cornerRadius,
        };
        onCreateLayer(newShape);
      }
      setDrawingShapePreview(null);
    }
  };

  const startLayerTransformHandle = (
    e: ReactPointerEvent<HTMLDivElement>,
    handle: TransformHandle,
    layer: PhotoLayer,
  ) => {
    e.stopPropagation();
    const docPt = clientToDoc(e.clientX, e.clientY);
    if (!docPt || layer.locked) return;
    viewportRef.current?.setPointerCapture(e.pointerId);
    onBeginLayerInteraction();
    const cx = layer.x + layer.width / 2;
    const cy = layer.y + layer.height / 2;
    transformDragRef.current = {
      handle,
      layerId: layer.id,
      startDocX: docPt.x,
      startDocY: docPt.y,
      origX: layer.x,
      origY: layer.y,
      origW: layer.width,
      origH: layer.height,
      origRot: layer.rotation,
      centerX: cx,
      centerY: cy,
      startAngle: Math.atan2(docPt.y - cy, docPt.x - cx),
    };
  };

  const startCropHandle = (e: ReactPointerEvent<HTMLDivElement>, handle: CropHandle) => {
    e.stopPropagation();
    if (!cropRect) return;
    const docPt = clientToDoc(e.clientX, e.clientY);
    if (!docPt) return;
    viewportRef.current?.setPointerCapture(e.pointerId);
    cropDragRef.current = {
      handle,
      startDocX: docPt.x,
      startDocY: docPt.y,
      orig: { ...cropRect },
    };
  };

  const handleDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: ReactDragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;

  let viewportCursor = 'default';
  if (spacePressed || activeTool === 'hand') viewportCursor = isPanning ? 'grabbing' : 'grab';
  else if (activeTool === 'zoom') viewportCursor = 'zoom-in';
  else if (activeTool === 'eyedropper') viewportCursor = 'crosshair';
  else if (activeTool === 'text') viewportCursor = 'text';
  else if (activeTool === 'shape' || activeTool === 'crop') viewportCursor = 'crosshair';
  else if (activeTool === 'brush' || activeTool === 'eraser') viewportCursor = 'none';

  return (
    <div
      className="photo-stage-wrap"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Dynamic Rulers */}
      {showRulers && (
        <>
          <div className="photo-ruler-corner" aria-hidden="true">
            px
          </div>
          <canvas ref={topRulerRef} className="photo-ruler-top" aria-hidden="true" />
          <canvas ref={leftRulerRef} className="photo-ruler-left" aria-hidden="true" />
        </>
      )}

      {/* Main Interactive Viewport */}
      <div
        ref={viewportRef}
        className={`photo-viewport ${showRulers ? 'with-rulers' : ''}`}
        style={{ cursor: viewportCursor }}
        onWheel={handleWheel}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerLeave={() => {
          setCursorClient(null);
          setCursorDoc(null);
        }}
      >
        <div
          ref={stageSurfaceRef}
          className="photo-artboard-frame"
          style={{
            width: docWidth * zoom,
            height: docHeight * zoom,
            transform: `translate(${pan.x}px, ${pan.y}px)`,
          }}
        >
          {/* Checkerboard Canvas */}
          <canvas
            ref={displayCanvasRef}
            id="photo-main-canvas"
            className="photo-display-canvas"
            aria-label="Photo editor composition canvas"
          />

          {/* Guides Overlay */}
          {showGuides && (
            <div className="photo-guides-overlay" aria-hidden="true">
              <div className="photo-guide-v" style={{ left: '50%' }} />
              <div className="photo-guide-h" style={{ top: '50%' }} />
              <div className="photo-guide-v subtle" style={{ left: '33.333%' }} />
              <div className="photo-guide-v subtle" style={{ left: '66.666%' }} />
              <div className="photo-guide-h subtle" style={{ top: '33.333%' }} />
              <div className="photo-guide-h subtle" style={{ top: '66.666%' }} />
            </div>
          )}

          {/* Before / After Split Divider */}
          {beforeAfterEnabled && (
            <div
              className="photo-split-overlay"
              style={{ left: `${beforeAfterSplit}%` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                splitDragRef.current = true;
                viewportRef.current?.setPointerCapture(e.pointerId);
              }}
            >
              <div className="photo-split-line" />
              <div
                id="photo-split-handle"
                className="photo-split-handle"
                role="slider"
                aria-label="Before and after split position"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={beforeAfterSplit}
                tabIndex={0}
              >
                <SplitSquareHorizontal size={14} />
              </div>
              <span className="photo-split-badge before">Before</span>
              <span className="photo-split-badge after">After</span>
            </div>
          )}

          {/* Interactive Layer Transform Bounding Box */}
          {activeTool === 'select' && selectedLayer && selectedLayer.visible && !selectedLayer.locked && (
            <div
              className="photo-transform-box"
              style={{
                left: selectedLayer.x * zoom,
                top: selectedLayer.y * zoom,
                width: selectedLayer.width * zoom,
                height: selectedLayer.height * zoom,
                transform: `rotate(${selectedLayer.rotation}deg)`,
              }}
              onPointerDown={(e) => startLayerTransformHandle(e, 'move', selectedLayer)}
            >
              <div
                className="photo-rotate-stem"
                onPointerDown={(e) => startLayerTransformHandle(e, 'rotate', selectedLayer)}
                title="Drag to rotate (Shift snaps 15°)"
              >
                <span className="photo-rotate-knob" />
              </div>
              {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as TransformHandle[]).map((h) => (
                <div
                  key={h}
                  className={`photo-t-handle handle-${h}`}
                  onPointerDown={(e) => startLayerTransformHandle(e, h, selectedLayer)}
                />
              ))}
            </div>
          )}

          {/* Shape Drag Preview */}
          {drawingShapePreview && (
            <div
              className="photo-shape-preview"
              style={{
                left: drawingShapePreview.x * zoom,
                top: drawingShapePreview.y * zoom,
                width: drawingShapePreview.width * zoom,
                height: drawingShapePreview.height * zoom,
                borderRadius:
                  shapeSettings.shapeKind === 'ellipse'
                    ? '50%'
                    : shapeSettings.shapeKind === 'rounded-rect'
                      ? `${shapeSettings.cornerRadius * zoom}px`
                      : 0,
              }}
            />
          )}

          {/* Interactive Crop Overlay */}
          {activeTool === 'crop' && cropRect && (
            <div className="photo-crop-layer">
              <div
                className="photo-crop-box"
                style={{
                  left: cropRect.x * zoom,
                  top: cropRect.y * zoom,
                  width: cropRect.width * zoom,
                  height: cropRect.height * zoom,
                }}
                onPointerDown={(e) => startCropHandle(e, 'move')}
              >
                {/* Rule of thirds grid */}
                <div className="photo-crop-grid-v" style={{ left: '33.333%' }} />
                <div className="photo-crop-grid-v" style={{ left: '66.666%' }} />
                <div className="photo-crop-grid-h" style={{ top: '33.333%' }} />
                <div className="photo-crop-grid-h" style={{ top: '66.666%' }} />
                <div className="photo-crop-dim-pill mono">
                  {cropRect.width} × {cropRect.height}
                  {cropRect.straighten !== 0 ? ` · ${cropRect.straighten > 0 ? '+' : ''}${cropRect.straighten}°` : ''}
                </div>
                {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as CropHandle[]).map((h) => (
                  <div
                    key={h}
                    className={`photo-crop-handle crop-h-${h}`}
                    onPointerDown={(e) => startCropHandle(e, h)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Custom Brush / Eraser Cursor Ring */}
        {(activeTool === 'brush' || activeTool === 'eraser') && cursorClient && !spacePressed && (
          <div
            className="photo-brush-cursor"
            style={{
              left: cursorClient.x,
              top: cursorClient.y,
              width: Math.max(6, brushSettings.size * zoom),
              height: Math.max(6, brushSettings.size * zoom),
            }}
          />
        )}
      </div>

      {/* Bottom Floating Canvas HUD (Zoom, Rulers, Guides, Before/After, Cursor Readout) */}
      <div className="photo-canvas-hud">
        <div className="photo-hud-group">
          <button
            type="button"
            className="photo-hud-btn"
            onClick={() => onZoomChange(Math.max(0.25, Number((zoom / 1.25).toFixed(2))))}
            title="Zoom Out"
            aria-label="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <select
            id="photo-zoom-select"
            className="photo-hud-select mono"
            value={String(Math.round(zoom * 100))}
            onChange={(e) => {
              if (e.target.value === 'fit') {
                onFitToScreen();
              } else {
                onZoomChange(Number(e.target.value) / 100);
              }
            }}
            aria-label="Canvas zoom level"
          >
            <option value="fit">Fit</option>
            <option value="25">25%</option>
            <option value="50">50%</option>
            <option value="75">75%</option>
            <option value="100">100%</option>
            <option value="150">150%</option>
            <option value="200">200%</option>
            <option value="300">300%</option>
            <option value="400">400%</option>
            {![25, 50, 75, 100, 150, 200, 300, 400].includes(Math.round(zoom * 100)) && (
              <option value={String(Math.round(zoom * 100))}>{Math.round(zoom * 100)}%</option>
            )}
          </select>
          <button
            type="button"
            className="photo-hud-btn"
            onClick={() => onZoomChange(Math.min(4, Number((zoom * 1.25).toFixed(2))))}
            title="Zoom In"
            aria-label="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
          <button
            id="photo-zoom-fit-btn"
            type="button"
            className="photo-hud-btn"
            onClick={onFitToScreen}
            title="Fit to Screen (0)"
          >
            <Maximize2 size={12} /> Fit
          </button>
        </div>

        <div className="photo-hud-sep" />

        <div className="photo-hud-group">
          <button
            id="photo-toggle-rulers-btn"
            type="button"
            className={`photo-hud-btn ${showRulers ? 'active' : ''}`}
            onClick={onToggleRulers}
            title="Toggle Rulers"
          >
            <Ruler size={12} /> Rulers
          </button>
          <button
            id="photo-toggle-guides-btn"
            type="button"
            className={`photo-hud-btn ${showGuides ? 'active' : ''}`}
            onClick={onToggleGuides}
            title="Toggle Composition Guides"
          >
            <Grid3x3 size={12} /> Guides
          </button>
          <button
            id="photo-before-after-btn"
            type="button"
            className={`photo-hud-btn ${beforeAfterEnabled ? 'active' : ''}`}
            onClick={onBeforeAfterToggle}
            title="Before / After Color Grading Split"
          >
            <SplitSquareHorizontal size={12} /> Before / After
          </button>
        </div>

        <div className="photo-hud-sep" />

        <div className="photo-hud-meta mono">
          <span>
            {docWidth} × {docHeight}px
          </span>
          {cursorDoc && (
            <span>
              · X:{cursorDoc.x} Y:{cursorDoc.y}
            </span>
          )}
          {sampledPreview && activeTool === 'eyedropper' && (
            <span className="photo-eyedropper-pill">
              <i style={{ background: sampledPreview }} />
              {sampledPreview.toUpperCase()}
            </span>
          )}
        </div>
      </div>

      {/* Drag & Drop Import Overlay */}
      {isDraggingFile && (
        <div className="photo-drop-overlay">
          <div className="photo-drop-card">
            <Upload size={28} />
            <strong>Drop image to import as layer</strong>
            <span>PNG · JPG · WebP · AVIF · SVG (local Canvas rasterization)</span>
          </div>
        </div>
      )}
    </div>
  );
}
