import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  Upload,
  Undo2,
  Redo2,
  Maximize2,
  Sun,
  Moon,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  DEFAULT_ADJUSTMENTS,
  aspectRatioNumber,
  createLayerId,
  mimeToExt,
  type BrushSettings,
  type ColorAdjustments,
  type CropAspectPreset,
  type CropRect,
  type HistogramData,
  type LookPreset,
  type PhotoDocumentSnapshot,
  type PhotoLayer,
  type PhotoProjectState,
  type PhotoTool,
  type RasterLayer,
  type ResamplingQuality,
  type ShapeLayer,
  type ShapeToolSettings,
  type TextLayer,
  type TextToolSettings,
} from '../components/photo/types';
import {
  computeHistogram,
  renderGradedCanvas,
} from '../components/photo/colorEngine';
import {
  RasterImageCache,
  applyCropToDocument,
  compositeLayers,
  createBlankRasterDataUrl,
  createDefaultPhotoDocument,
  importImageFileAsRasterLayer,
  mergeLayersToRaster,
  resizeDocument,
} from '../components/photo/compositor';
import { ToolsRail } from '../components/photo/ToolsRail';
import { ToolOptionsBar } from '../components/photo/ToolOptionsBar';
import { CanvasStage } from '../components/photo/CanvasStage';
import { AdjustmentsPanel } from '../components/photo/AdjustmentsPanel';
import { LayersPanel } from '../components/photo/LayersPanel';
import { ResizeExportModal } from '../components/photo/ResizeExportModal';
import '../components/photo/photoEditor.css';

const MAX_HISTORY = 40;

let cachedInitialProject: PhotoProjectState | null = null;

function getInitialPhotoProjectState(): PhotoProjectState {
  if (cachedInitialProject) return cachedInitialProject;
  const doc = createDefaultPhotoDocument();
  cachedInitialProject = {
    version: 2,
    ...doc,
    theme: 'dark',
    showRulers: true,
    showGuides: false,
    exportFormat: 'image/webp',
    exportQuality: 0.9,
    exportResampling: 'smooth',
  };
  return cachedInitialProject;
}

function extractSnapshot(state: PhotoProjectState): PhotoDocumentSnapshot {
  return {
    docWidth: state.docWidth,
    docHeight: state.docHeight,
    layers: state.layers,
    selectedLayerId: state.selectedLayerId,
    adjustments: state.adjustments,
    activePresetId: state.activePresetId,
  };
}

function normalizePhotoProject(raw: unknown): PhotoProjectState {
  const defaults = getInitialPhotoProjectState();
  if (!raw || typeof raw !== 'object') return defaults;
  const rec = raw as Partial<PhotoProjectState>;
  if (
    rec.version !== 2 ||
    !Array.isArray(rec.layers) ||
    rec.layers.length === 0 ||
    typeof rec.docWidth !== 'number' ||
    typeof rec.docHeight !== 'number'
  ) {
    return defaults;
  }

  return {
    version: 2,
    docWidth: Math.max(16, Math.min(8192, Math.round(rec.docWidth))),
    docHeight: Math.max(16, Math.min(8192, Math.round(rec.docHeight))),
    layers: rec.layers,
    selectedLayerId:
      typeof rec.selectedLayerId === 'string' &&
      rec.layers.some((l) => l.id === rec.selectedLayerId)
        ? rec.selectedLayerId
        : rec.layers[rec.layers.length - 1]?.id ?? null,
    adjustments: {
      ...DEFAULT_ADJUSTMENTS,
      ...(rec.adjustments && typeof rec.adjustments === 'object' ? rec.adjustments : {}),
    },
    activePresetId: typeof rec.activePresetId === 'string' ? rec.activePresetId : null,
    theme: rec.theme === 'light' ? 'light' : 'dark',
    showRulers: typeof rec.showRulers === 'boolean' ? rec.showRulers : true,
    showGuides: typeof rec.showGuides === 'boolean' ? rec.showGuides : false,
    exportFormat:
      rec.exportFormat === 'image/png' ||
      rec.exportFormat === 'image/jpeg' ||
      rec.exportFormat === 'image/webp'
        ? rec.exportFormat
        : 'image/webp',
    exportQuality:
      typeof rec.exportQuality === 'number'
        ? Math.max(0.1, Math.min(1, rec.exportQuality))
        : 0.9,
    exportResampling: rec.exportResampling === 'pixelated' ? 'pixelated' : 'smooth',
  };
}

function makeCenteredCropForAspect(
  docW: number,
  docH: number,
  aspect: CropAspectPreset,
  straighten: number,
): CropRect {
  const ratio = aspectRatioNumber(aspect);
  if (ratio === null) {
    return { x: 0, y: 0, width: docW, height: docH, straighten, aspect };
  }
  let cw = docW;
  let ch = docH;
  if (docW / docH > ratio) {
    cw = Math.round(docH * ratio);
  } else {
    ch = Math.round(docW / ratio);
  }
  return {
    x: Math.round((docW - cw) / 2),
    y: Math.round((docH - ch) / 2),
    width: Math.max(32, cw),
    height: Math.max(32, ch),
    straighten,
    aspect,
  };
}

export default function PhotoPage() {
  const initialData = useMemo(() => getInitialPhotoProjectState(), []);
  const [imageCache] = useState(() => new RasterImageCache());
  const [ungradedCanvas] = useState(() => document.createElement('canvas'));
  const [gradedCanvas] = useState(() => document.createElement('canvas'));

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const interactionSnapshotRef = useRef<PhotoDocumentSnapshot | null>(null);

  const {
    projectName,
    setProjectName,
    data: state,
    setData: setProjectState,
    saveStatus,
  } = useStudioProject<PhotoProjectState>({
    toolId: 'photo',
    defaultName: 'Studio Photo Edit',
    initialData,
    schemaVersion: 2,
    normalize: normalizePhotoProject,
    getSummary: (s) =>
      `${s.docWidth}×${s.docHeight} · ${s.layers.length} layer${s.layers.length === 1 ? '' : 's'}`,
  });

  const [activeTool, setActiveTool] = useState<PhotoTool>('select');
  const [zoom, setZoom] = useState(0.65);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [beforeAfterEnabled, setBeforeAfterEnabled] = useState(false);
  const [beforeAfterSplit, setBeforeAfterSplit] = useState(50);

  const [rightDockCollapsed, setRightDockCollapsed] = useState(false);
  const [adjustmentsCollapsed, setAdjustmentsCollapsed] = useState(false);
  const [layersCollapsed, setLayersCollapsed] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'resize' | 'export'>('export');

  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [foregroundColor, setForegroundColor] = useState('#38bdf8');
  const [backgroundColor, setBackgroundColor] = useState('#0f172a');

  const [brushSettings, setBrushSettings] = useState<BrushSettings>({
    size: 28,
    hardness: 75,
    opacity: 90,
    color: '#38bdf8',
  });

  const [shapeSettings, setShapeSettings] = useState<ShapeToolSettings>({
    shapeKind: 'rounded-rect',
    fillColor: '#38bdf8',
    fillEnabled: true,
    strokeColor: '#ffffff',
    strokeWidth: 3,
    cornerRadius: 18,
  });

  const [textSettings, setTextSettings] = useState<TextToolSettings>({
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif',
    fontSize: 42,
    fontWeight: 700,
    color: '#ffffff',
    align: 'center',
    shadow: true,
  });

  const [past, setPast] = useState<PhotoDocumentSnapshot[]>([]);
  const [future, setFuture] = useState<PhotoDocumentSnapshot[]>([]);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [imageReadyTick, setImageReadyTick] = useState(0);
  const [renderVersion, setRenderVersion] = useState(0);

  // Sync foreground color into brush/shape/text defaults
  const handleForegroundChange = useCallback((hex: string) => {
    setForegroundColor(hex);
    setBrushSettings((b) => ({ ...b, color: hex }));
    setShapeSettings((s) => ({ ...s, fillColor: hex }));
    setTextSettings((t) => ({ ...t, color: hex }));
  }, []);

  const handleSwapColors = useCallback(() => {
    setForegroundColor(backgroundColor);
    setBackgroundColor(foregroundColor);
    setBrushSettings((b) => ({ ...b, color: backgroundColor }));
    setShapeSettings((s) => ({ ...s, fillColor: backgroundColor }));
    setTextSettings((t) => ({ ...t, color: backgroundColor }));
  }, [foregroundColor, backgroundColor]);

  // Fit artboard to viewport
  const fitToScreen = useCallback(
    (targetW = state.docWidth, targetH = state.docHeight) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const pad = state.showRulers ? 76 : 56;
      const availW = Math.max(160, vp.clientWidth - pad);
      const availH = Math.max(160, vp.clientHeight - pad);
      const fit = Math.min(availW / Math.max(1, targetW), availH / Math.max(1, targetH), 1);
      setZoom(Math.max(0.25, Math.min(4, Number(fit.toFixed(2)))));
      setPan({ x: 0, y: 0 });
    },
    [state.docWidth, state.docHeight, state.showRulers],
  );

  // Auto-fit once on initial mount
  const didInitialFitRef = useRef(false);
  useEffect(() => {
    if (didInitialFitRef.current) return;
    didInitialFitRef.current = true;
    const id = window.requestAnimationFrame(() => fitToScreen());
    return () => window.cancelAnimationFrame(id);
  }, [fitToScreen]);

  // Core document mutation helpers with clean Undo/Redo snapshots
  const commitDocChange = useCallback(
    (
      updater: (prev: PhotoProjectState) => PhotoProjectState,
      recordHistory = true,
    ) => {
      setProjectState((prev) => {
        if (recordHistory) {
          const snap = extractSnapshot(prev);
          setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snap]);
          setFuture([]);
        }
        return updater(prev);
      });
    },
    [setProjectState],
  );

  const beginContinuousEdit = useCallback(() => {
    if (!interactionSnapshotRef.current) {
      interactionSnapshotRef.current = extractSnapshot(state);
    }
  }, [state]);

  const commitContinuousEdit = useCallback(() => {
    if (interactionSnapshotRef.current) {
      const snap = interactionSnapshotRef.current;
      interactionSnapshotRef.current = null;
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snap]);
      setFuture([]);
    }
  }, []);

  const handleUndo = useCallback(() => {
    interactionSnapshotRef.current = null;
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setProjectState((current) => {
        const curSnap = extractSnapshot(current);
        setFuture((f) => [curSnap, ...f.slice(0, MAX_HISTORY - 1)]);
        return { ...current, ...previous };
      });
      return prevPast.slice(0, -1);
    });
  }, [setProjectState]);

  const handleRedo = useCallback(() => {
    interactionSnapshotRef.current = null;
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setProjectState((current) => {
        const curSnap = extractSnapshot(current);
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), curSnap]);
        return { ...current, ...next };
      });
      return prevFuture.slice(1);
    });
  }, [setProjectState]);

  // Activate tool (initialize CropRect when switching to crop)
  const handleSelectTool = useCallback(
    (tool: PhotoTool) => {
      setActiveTool(tool);
      if (tool === 'crop') {
        setCropRect(
          makeCenteredCropForAspect(state.docWidth, state.docHeight, 'free', 0),
        );
      } else {
        setCropRect(null);
      }
    },
    [state.docWidth, state.docHeight],
  );

  // Apply active Crop + Straighten
  const handleApplyCrop = useCallback(async () => {
    if (!cropRect) return;
    const prevSnap = extractSnapshot(state);
    const cropped = await applyCropToDocument(prevSnap, cropRect, imageCache);
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prevSnap]);
    setFuture([]);
    setProjectState((prev) => ({
      ...prev,
      ...cropped,
    }));
    setCropRect(null);
    setActiveTool('select');
    window.requestAnimationFrame(() => fitToScreen(cropped.docWidth, cropped.docHeight));
  }, [cropRect, state, imageCache, setProjectState, fitToScreen]);

  const handleCancelCrop = useCallback(() => {
    setCropRect(null);
    setActiveTool('select');
  }, []);

  // Offscreen Compositor + Lightroom Color Grader + Live RGB Histogram
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      compositeLayers(
        ungradedCanvas,
        state.docWidth,
        state.docHeight,
        state.layers,
        imageCache,
        () => setImageReadyTick((t) => t + 1),
        state.exportResampling,
      );

      const gradedData = renderGradedCanvas(ungradedCanvas, gradedCanvas, state.adjustments);
      if (gradedData) {
        setHistogram(computeHistogram(gradedData));
      }
      setRenderVersion((v) => v + 1);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    ungradedCanvas,
    gradedCanvas,
    state.docWidth,
    state.docHeight,
    state.layers,
    state.adjustments,
    state.exportResampling,
    imageCache,
    imageReadyTick,
  ]);

  // Keyboard shortcuts (Undo/Redo, Tools V/C/B/E/T/U/I/H/Z, X swap, 0 fit, Enter/Esc crop)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (activeTool === 'crop') {
        if (e.key === 'Enter') {
          e.preventDefault();
          void handleApplyCrop();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          handleCancelCrop();
          return;
        }
      }

      const toolMap: Record<string, PhotoTool> = {
        v: 'select',
        c: 'crop',
        b: 'brush',
        e: 'eraser',
        t: 'text',
        u: 'shape',
        i: 'eyedropper',
        h: 'hand',
        z: 'zoom',
      };
      if (toolMap[key]) {
        e.preventDefault();
        handleSelectTool(toolMap[key]);
        return;
      }

      if (key === 'x') {
        e.preventDefault();
        handleSwapColors();
      } else if (key === '0') {
        e.preventDefault();
        fitToScreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTool,
    handleUndo,
    handleRedo,
    handleApplyCrop,
    handleCancelCrop,
    handleSelectTool,
    handleSwapColors,
    fitToScreen,
  ]);

  // Layer operations
  const handleAddRasterLayer = () => {
    const dataUrl = createBlankRasterDataUrl(state.docWidth, state.docHeight);
    const nextLayer: RasterLayer = {
      id: createLayerId('raster'),
      name: `Layer ${state.layers.length + 1}`,
      kind: 'raster',
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'normal',
      x: 0,
      y: 0,
      width: state.docWidth,
      height: state.docHeight,
      rotation: 0,
      flipX: false,
      flipY: false,
      dataUrl,
      bitmapWidth: state.docWidth,
      bitmapHeight: state.docHeight,
    };
    commitDocChange((prev) => ({
      ...prev,
      layers: [...prev.layers, nextLayer],
      selectedLayerId: nextLayer.id,
    }));
  };

  const handleAddTextLayer = () => {
    const w = Math.min(420, Math.round(state.docWidth * 0.55));
    const h = 76;
    const nextLayer: TextLayer = {
      id: createLayerId('text'),
      name: `Text ${state.layers.length + 1}`,
      kind: 'text',
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'normal',
      x: Math.round((state.docWidth - w) / 2),
      y: Math.round((state.docHeight - h) / 2),
      width: w,
      height: h,
      rotation: 0,
      flipX: false,
      flipY: false,
      text: 'Studio Caption',
      fontFamily: textSettings.fontFamily,
      fontSize: textSettings.fontSize,
      fontWeight: textSettings.fontWeight,
      color: textSettings.color,
      align: textSettings.align,
      lineHeight: 1.2,
      shadow: textSettings.shadow,
    };
    commitDocChange((prev) => ({
      ...prev,
      layers: [...prev.layers, nextLayer],
      selectedLayerId: nextLayer.id,
    }));
    setActiveTool('select');
  };

  const handleAddShapeLayer = () => {
    const w = Math.min(280, Math.round(state.docWidth * 0.28));
    const h = Math.min(180, Math.round(state.docHeight * 0.24));
    const nextLayer: ShapeLayer = {
      id: createLayerId('shape'),
      name: `Shape ${state.layers.length + 1}`,
      kind: 'shape',
      visible: true,
      locked: false,
      opacity: 85,
      blendMode: 'normal',
      x: Math.round((state.docWidth - w) / 2),
      y: Math.round((state.docHeight - h) / 2),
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
    commitDocChange((prev) => ({
      ...prev,
      layers: [...prev.layers, nextLayer],
      selectedLayerId: nextLayer.id,
    }));
    setActiveTool('select');
  };

  const handleDuplicateLayer = (id: string) => {
    const idx = state.layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const orig = state.layers[idx];
    const copy: PhotoLayer = {
      ...orig,
      id: createLayerId(orig.kind),
      name: `${orig.name} Copy`,
      x: orig.x + 18,
      y: orig.y + 18,
    };
    commitDocChange((prev) => {
      const next = [...prev.layers];
      next.splice(idx + 1, 0, copy);
      return { ...prev, layers: next, selectedLayerId: copy.id };
    });
  };

  const handleMergeDown = async (id: string) => {
    const idx = state.layers.findIndex((l) => l.id === id);
    if (idx <= 0) return;
    const lower = state.layers[idx - 1];
    const upper = state.layers[idx];
    const prevSnap = extractSnapshot(state);
    const merged = await mergeLayersToRaster(
      [lower, upper],
      state.docWidth,
      state.docHeight,
      lower.name,
      imageCache,
    );
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prevSnap]);
    setFuture([]);
    setProjectState((prev) => {
      const next = [...prev.layers];
      next.splice(idx - 1, 2, merged);
      return { ...prev, layers: next, selectedLayerId: merged.id };
    });
  };

  const handleFlattenAll = async () => {
    if (state.layers.length <= 1) return;
    const prevSnap = extractSnapshot(state);
    const flattened = await mergeLayersToRaster(
      state.layers,
      state.docWidth,
      state.docHeight,
      'Flattened Image',
      imageCache,
    );
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prevSnap]);
    setFuture([]);
    setProjectState((prev) => ({
      ...prev,
      layers: [flattened],
      selectedLayerId: flattened.id,
    }));
  };

  const handleDeleteLayer = (id: string) => {
    if (state.layers.length <= 1) return;
    commitDocChange((prev) => {
      const idx = prev.layers.findIndex((l) => l.id === id);
      const next = prev.layers.filter((l) => l.id !== id);
      const nextSelected =
        prev.selectedLayerId === id
          ? (next[Math.max(0, idx - 1)]?.id ?? next[0]?.id ?? null)
          : prev.selectedLayerId;
      return { ...prev, layers: next, selectedLayerId: nextSelected };
    });
  };

  const handleReorderLayers = (fromIndex: number, toIndex: number) => {
    commitDocChange((prev) => {
      const next = [...prev.layers];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return prev;
      next.splice(toIndex, 0, moved);
      return { ...prev, layers: next };
    });
  };

  const handleUpdateLayer = (
    id: string,
    patch: Partial<PhotoLayer>,
    recordHistory = true,
  ) => {
    commitDocChange(
      (prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === id ? ({ ...l, ...patch } as PhotoLayer) : l,
        ),
      }),
      recordHistory,
    );
  };

  const handleCreateLayerFromStage = (layer: PhotoLayer) => {
    commitDocChange((prev) => ({
      ...prev,
      layers: [...prev.layers, layer],
      selectedLayerId: layer.id,
    }));
  };

  // Import image files (PNG, JPG, WebP, AVIF, SVG)
  const importFiles = useCallback(
    async (files: FileList, replaceDocument = false) => {
      const list = Array.from(files).filter(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|avif|svg)$/i.test(f.name),
      );
      if (list.length === 0) return;

      const prevSnap = extractSnapshot(state);
      const importedLayers: RasterLayer[] = [];
      let nextW = state.docWidth;
      let nextH = state.docHeight;

      for (let i = 0; i < list.length; i++) {
        try {
          const { layer, width, height } = await importImageFileAsRasterLayer(
            list[i],
            imageCache,
          );
          if (replaceDocument && i === 0) {
            nextW = width;
            nextH = height;
            importedLayers.push(layer);
          } else {
            // Fit newly dropped layer nicely inside current document if oversized
            const fitScale = Math.min(1, nextW / width, nextH / height);
            const dw = Math.round(width * fitScale);
            const dh = Math.round(height * fitScale);
            importedLayers.push({
              ...layer,
              x: Math.round((nextW - dw) / 2),
              y: Math.round((nextH - dh) / 2),
              width: dw,
              height: dh,
            });
          }
        } catch {
          // Ignore unreadable file gracefully
        }
      }

      if (importedLayers.length === 0) return;

      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prevSnap]);
      setFuture([]);
      setProjectState((prev) => ({
        ...prev,
        docWidth: nextW,
        docHeight: nextH,
        layers: replaceDocument ? importedLayers : [...prev.layers, ...importedLayers],
        selectedLayerId: importedLayers[importedLayers.length - 1].id,
      }));
      if (replaceDocument) {
        window.requestAnimationFrame(() => fitToScreen(nextW, nextH));
      }
    },
    [state, imageCache, setProjectState, fitToScreen],
  );

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void importFiles(e.target.files, false);
      e.target.value = '';
    }
  };

  const photoLocation = useLocation();
  const photoHandoffRef = useRef(false);
  useEffect(() => {
    if (photoHandoffRef.current) return;
    const handoff = photoLocation.state as StudioHandoffState | null;
    if (!handoff) return;
    photoHandoffRef.current = true;
    if (handoff.studioFile) {
      const file = handoff.studioFile;
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'Studio Photo';
      setProjectName(baseName.slice(0, 40));
      void importImageFileAsRasterLayer(file, imageCache).then(({ layer, width, height }) => {
        setProjectState((prev) => ({
          ...prev,
          docWidth: width,
          docHeight: height,
          layers: [layer],
          selectedLayerId: layer.id,
        }));
        window.requestAnimationFrame(() => fitToScreen(width, height));
      });
      return;
    }
    if (handoff.studioStarter === 'retouch' || handoff.studioPrompt) {
      setRightDockCollapsed(false);
      setAdjustmentsCollapsed(false);
      if (handoff.studioPrompt && handoff.studioStarter === 'prompt') {
        setProjectName(handoff.studioPrompt.trim().slice(0, 40));
      }
    }
  }, [photoLocation.state, imageCache, setProjectName, setProjectState, fitToScreen]);

  // Adjustment mutations
  const handleAdjustmentChange = (key: keyof ColorAdjustments, value: number) => {
    setProjectState((prev) => ({
      ...prev,
      activePresetId: null,
      adjustments: {
        ...prev.adjustments,
        [key]: value,
      },
    }));
  };

  const handleAdjustmentPointerUp = useCallback(() => {
    commitContinuousEdit();
  }, [commitContinuousEdit]);

  useEffect(() => {
    window.addEventListener('pointerup', handleAdjustmentPointerUp);
    return () => window.removeEventListener('pointerup', handleAdjustmentPointerUp);
  }, [handleAdjustmentPointerUp]);

  const handleApplyPreset = (preset: LookPreset) => {
    commitDocChange((prev) => ({
      ...prev,
      activePresetId: preset.id,
      adjustments: {
        ...DEFAULT_ADJUSTMENTS,
        ...preset.adjustments,
      },
    }));
  };

  const handleResetAdjustments = () => {
    commitDocChange((prev) => ({
      ...prev,
      activePresetId: null,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
    }));
  };

  const handleApplyDocumentResize = async (
    width: number,
    height: number,
    quality: ResamplingQuality,
  ) => {
    const prevSnap = extractSnapshot(state);
    const resized = await resizeDocument(prevSnap, width, height, quality, imageCache);
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prevSnap]);
    setFuture([]);
    setProjectState((prev) => ({
      ...prev,
      ...resized,
      exportResampling: quality,
    }));
    window.requestAnimationFrame(() => fitToScreen(resized.docWidth, resized.docHeight));
  };

  const selectedLayer = state.layers.find((l) => l.id === state.selectedLayerId) ?? null;

  return (
    <div className={`photo-pro-shell photo-${state.theme}`}>
      <EditorToolbar
        toolId="photo"
        toolLabel="Photo"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        actions={
          <>
            <input
              ref={fileInputRef}
              id="photo-file-input"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml,.png,.jpg,.jpeg,.webp,.avif,.svg"
              multiple
              onChange={handleFileInputChange}
              style={{ display: 'none' }}
            />
            <button
              id="photo-upload-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
              title="Import PNG, JPG, WebP, AVIF, or SVG as layer"
            >
              <Upload size={14} /> Import
            </button>
            <button
              id="photo-undo-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleUndo}
              disabled={past.length === 0}
              title="Undo (Cmd/Ctrl+Z)"
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              id="photo-redo-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Redo (Cmd/Ctrl+Shift+Z)"
            >
              <Redo2 size={14} /> Redo
            </button>
            <button
              id="photo-resize-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setModalTab('resize');
                setModalOpen(true);
              }}
              title="Image Resize"
            >
              <Maximize2 size={14} /> Resize
            </button>
            <button
              id="photo-theme-toggle-btn"
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setProjectState((prev) => ({
                  ...prev,
                  theme: prev.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              title={`Switch to ${state.theme === 'dark' ? 'Light' : 'Dark'} canvas theme`}
            >
              {state.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              {state.theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </>
        }
        exportId="photo-export-btn"
        exportLabel={`Export ${mimeToExt(state.exportFormat).toUpperCase()}`}
        onExport={() => {
          setModalTab('export');
          setModalOpen(true);
        }}
      />

      <div className={`photo-workspace-grid ${rightDockCollapsed ? 'right-collapsed' : ''}`}>
        {/* Left Compact Tools Rail */}
        <ToolsRail
          activeTool={activeTool}
          onSelectTool={handleSelectTool}
          foregroundColor={foregroundColor}
          backgroundColor={backgroundColor}
          onForegroundChange={handleForegroundChange}
          onBackgroundChange={setBackgroundColor}
          onSwapColors={handleSwapColors}
        />

        {/* Center Options Bar + Full-Bleed Canvas Stage */}
        <div className="photo-center-col">
          <ToolOptionsBar
            activeTool={activeTool}
            selectedLayer={selectedLayer}
            cropRect={cropRect}
            onCropAspectChange={(aspect) =>
              setCropRect((prev) =>
                makeCenteredCropForAspect(
                  state.docWidth,
                  state.docHeight,
                  aspect,
                  prev?.straighten ?? 0,
                ),
              )
            }
            onCropStraightenChange={(deg) =>
              setCropRect((prev) => (prev ? { ...prev, straighten: deg } : prev))
            }
            onApplyCrop={() => void handleApplyCrop()}
            onCancelCrop={handleCancelCrop}
            brushSettings={brushSettings}
            onBrushChange={(patch) => setBrushSettings((b) => ({ ...b, ...patch }))}
            shapeSettings={shapeSettings}
            onShapeSettingsChange={(patch) => setShapeSettings((s) => ({ ...s, ...patch }))}
            textSettings={textSettings}
            onTextSettingsChange={(patch) => setTextSettings((t) => ({ ...t, ...patch }))}
            onUpdateSelectedLayer={(patch, rec = true) => {
              if (selectedLayer) handleUpdateLayer(selectedLayer.id, patch, rec);
            }}
            onRotateLayer90={(dir) => {
              if (!selectedLayer || selectedLayer.locked) return;
              handleUpdateLayer(selectedLayer.id, {
                rotation: (selectedLayer.rotation + dir * 90 + 360) % 360,
              });
            }}
            onFlipLayer={(axis) => {
              if (!selectedLayer || selectedLayer.locked) return;
              handleUpdateLayer(
                selectedLayer.id,
                axis === 'x'
                  ? { flipX: !selectedLayer.flipX }
                  : { flipY: !selectedLayer.flipY },
              );
            }}
          />

          <CanvasStage
            docWidth={state.docWidth}
            docHeight={state.docHeight}
            layers={state.layers}
            selectedLayerId={state.selectedLayerId}
            activeTool={activeTool}
            theme={state.theme}
            showRulers={state.showRulers}
            showGuides={state.showGuides}
            beforeAfterEnabled={beforeAfterEnabled}
            beforeAfterSplit={beforeAfterSplit}
            onBeforeAfterToggle={() => setBeforeAfterEnabled((v) => !v)}
            onBeforeAfterSplitChange={setBeforeAfterSplit}
            onToggleRulers={() =>
              setProjectState((prev) => ({ ...prev, showRulers: !prev.showRulers }))
            }
            onToggleGuides={() =>
              setProjectState((prev) => ({ ...prev, showGuides: !prev.showGuides }))
            }
            zoom={zoom}
            pan={pan}
            onZoomChange={setZoom}
            onPanChange={setPan}
            onFitToScreen={() => fitToScreen()}
            ungradedCanvas={ungradedCanvas}
            gradedCanvas={gradedCanvas}
            renderVersion={renderVersion}
            imageCache={imageCache}
            cropRect={cropRect}
            onCropRectChange={setCropRect}
            brushSettings={brushSettings}
            shapeSettings={shapeSettings}
            textSettings={textSettings}
            onSelectLayer={(id) =>
              setProjectState((prev) => ({ ...prev, selectedLayerId: id }))
            }
            onUpdateLayerLive={(id, patch) => handleUpdateLayer(id, patch, false)}
            onBeginLayerInteraction={beginContinuousEdit}
            onCommitLayerTransform={commitContinuousEdit}
            onCreateLayer={handleCreateLayerFromStage}
            onSampleColor={handleForegroundChange}
            onDropFiles={(files) => void importFiles(files, false)}
            viewportRef={viewportRef}
          />
        </div>

        {/* Right Collapsible Panels: Adjustments & Layers */}
        <aside
          className={`photo-right-dock ${rightDockCollapsed ? 'collapsed' : ''}`}
          aria-label="Photo adjustments and layers"
        >
          {rightDockCollapsed ? (
            <button
              id="photo-expand-right-dock"
              type="button"
              className="photo-icon-mini"
              onClick={() => setRightDockCollapsed(false)}
              title="Expand Adjustments & Layers"
              aria-label="Expand right panels"
            >
              <PanelRightOpen size={15} />
            </button>
          ) : (
            <>
              <div className="photo-dock-topbar">
                <span>Inspector</span>
                <button
                  id="photo-collapse-right-dock"
                  type="button"
                  className="photo-icon-mini"
                  onClick={() => setRightDockCollapsed(true)}
                  title="Collapse Right Panels"
                  aria-label="Collapse right panels"
                >
                  <PanelRightClose size={14} />
                </button>
              </div>
              <div className="photo-dock-scroll">
                <AdjustmentsPanel
                  adjustments={state.adjustments}
                  activePresetId={state.activePresetId}
                  histogram={histogram}
                  theme={state.theme}
                  collapsed={adjustmentsCollapsed}
                  onToggleCollapse={() => setAdjustmentsCollapsed((v) => !v)}
                  onChangeAdjustment={handleAdjustmentChange}
                  onCommitAdjustmentStart={beginContinuousEdit}
                  onApplyPreset={handleApplyPreset}
                  onResetAdjustments={handleResetAdjustments}
                />

                <LayersPanel
                  layers={state.layers}
                  selectedLayerId={state.selectedLayerId}
                  imageCache={imageCache}
                  renderVersion={renderVersion}
                  collapsed={layersCollapsed}
                  onToggleCollapse={() => setLayersCollapsed((v) => !v)}
                  onSelectLayer={(id) =>
                    setProjectState((prev) => ({ ...prev, selectedLayerId: id }))
                  }
                  onAddRasterLayer={handleAddRasterLayer}
                  onAddTextLayer={handleAddTextLayer}
                  onAddShapeLayer={handleAddShapeLayer}
                  onDuplicateLayer={handleDuplicateLayer}
                  onMergeDown={(id) => void handleMergeDown(id)}
                  onFlattenAll={() => void handleFlattenAll()}
                  onDeleteLayer={handleDeleteLayer}
                  onUpdateLayer={handleUpdateLayer}
                  onBeginLayerEdit={beginContinuousEdit}
                  onReorderLayers={handleReorderLayers}
                />
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Image Resize & Export / Drive Modal */}
      {modalOpen && (
        <ResizeExportModal
          open={modalOpen}
          initialTab={modalTab}
          onClose={() => setModalOpen(false)}
          projectName={projectName}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          gradedCanvas={gradedCanvas}
          exportFormat={state.exportFormat}
          exportQuality={state.exportQuality}
          exportResampling={state.exportResampling}
          onExportSettingsChange={(patch) =>
            setProjectState((prev) => ({ ...prev, ...patch }))
          }
          onApplyDocumentResize={handleApplyDocumentResize}
        />
      )}
    </div>
  );
}
