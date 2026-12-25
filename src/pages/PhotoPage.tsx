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
  Send,
  ChevronDown,
  LayoutTemplate,
  Scissors,
  CloudUpload,
  Archive,
  Eraser,
  Loader2,
} from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
import { useBrainStore } from '../utils/brainStore';
import {
  scalePhotoAdjustments,
  useColorPresetsStore,
  type SharedColorPreset,
} from '../lib/colorPresets';
import {
  DRIVE_API_ENDPOINT,
  consumeStudioHandoff,
  createStudioHandoff,
  handoffPayloadToFile,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  removeBackgroundClientSide,
  type BackgroundRemovalProgress,
} from '../utils/backgroundRemoval';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_BRAND_WATERMARK,
  aspectRatioNumber,
  createLayerId,
  mimeToExt,
  type BrandWatermarkConfig,
  type BrushSettings,
  type ColorAdjustments,
  type CropAspectPreset,
  type CropRect,
  type HistogramData,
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
import { PhotoBatchModal } from '../components/photo/PhotoBatchModal';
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
    presetIntensity: 100,
    brandWatermark: { ...DEFAULT_BRAND_WATERMARK },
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
    presetIntensity:
      typeof rec.presetIntensity === 'number' && Number.isFinite(rec.presetIntensity)
        ? Math.max(0, Math.min(100, Math.round(rec.presetIntensity)))
        : 100,
    brandWatermark: {
      ...DEFAULT_BRAND_WATERMARK,
      ...(rec.brandWatermark && typeof rec.brandWatermark === 'object'
        ? rec.brandWatermark
        : {}),
    },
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
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeKit } = useBrainStore();
  const {
    presets: colorPresets,
    savePreset: saveSharedPreset,
    importCube: importCubePreset,
    removePreset: deleteSharedPreset,
  } = useColorPresetsStore();

  const initialData = useMemo(() => getInitialPhotoProjectState(), []);
  const [imageCache] = useState(() => new RasterImageCache());
  const [ungradedCanvas] = useState(() => document.createElement('canvas'));
  const [gradedCanvas] = useState(() => document.createElement('canvas'));

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const interactionSnapshotRef = useRef<PhotoDocumentSnapshot | null>(null);
  const consumedHandoffIdRef = useRef<string | null>(null);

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
  const [batchOpen, setBatchOpen] = useState(false);
  const [bgRemoving, setBgRemoving] = useState(false);
  const [bgProgress, setBgProgress] = useState<BackgroundRemovalProgress | null>(null);
  const [bgCutoutReady, setBgCutoutReady] = useState(false);
  const [sendMenuOpen, setSendMenuOpen] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [photoToast, setPhotoToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setPhotoToast(msg);
    window.setTimeout(() => {
      setPhotoToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  useEffect(() => {
    if (!sendMenuOpen) return;
    const onDown = () => setSendMenuOpen(false);
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [sendMenuOpen]);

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

  const activePresetObj = useMemo(
    () => colorPresets.find((p) => p.id === state.activePresetId) ?? null,
    [colorPresets, state.activePresetId],
  );

  // Offscreen Compositor + Lightroom Color Grader + 3D .cube LUT + Brand Watermark + Live RGB Histogram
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

      const wmLogoSrc = activeKit.logos?.light ?? activeKit.logos?.dark ?? '';
      const wmLogoImg =
        state.brandWatermark.enabled &&
        state.brandWatermark.mode === 'logo' &&
        wmLogoSrc
          ? imageCache.get(wmLogoSrc, () => setImageReadyTick((t) => t + 1))
          : null;

      const gradedData = renderGradedCanvas(
        ungradedCanvas,
        gradedCanvas,
        state.adjustments,
        activePresetObj?.cubeLut ?? null,
        state.presetIntensity,
        {
          config: state.brandWatermark,
          logoImage: wmLogoImg,
          text: activeKit.watermarkText || activeKit.name,
          accentColor: activeKit.accentColor,
          textColor: activeKit.textColor,
          fontFamily: activeKit.fonts.heading,
        },
      );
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
    state.presetIntensity,
    state.brandWatermark,
    state.exportResampling,
    activePresetObj,
    activeKit,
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
    queueMicrotask(() => {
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
    });
  }, [photoLocation.state, imageCache, setProjectName, setProjectState, fitToScreen]);

  // Consume incoming cross-app handoff (?handoff=<id>) from Cut or Canvas
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handoffIdParam = searchParams.get('handoff');
  useEffect(() => {
    if (!handoffIdParam || consumedHandoffIdRef.current === handoffIdParam) return;
    consumedHandoffIdRef.current = handoffIdParam;

    void consumeStudioHandoff(handoffIdParam).then(async (payload) => {
      if (!isMountedRef.current) return;
      if (!payload) {
        const nextParams = new URLSearchParams(window.location.search);
        nextParams.delete('handoff');
        setSearchParams(nextParams, { replace: true });
        return;
      }

      const file = handoffPayloadToFile(payload);
      const baseName = payload.name.replace(/\.[^.]+$/, '') || 'Studio Handoff';
      setProjectName(baseName.slice(0, 40));
      const { layer, width, height } = await importImageFileAsRasterLayer(
        file,
        imageCache,
      );
      if (!isMountedRef.current) return;
      setProjectState((prev) => ({
        ...prev,
        docWidth: width,
        docHeight: height,
        layers: [layer],
        selectedLayerId: layer.id,
      }));
      setRightDockCollapsed(false);
      setAdjustmentsCollapsed(false);
      showToast(`Loaded "${baseName}" from ${payload.sourceTool.toUpperCase()} — ready to grade!`);
      window.requestAnimationFrame(() => fitToScreen(width, height));

      const nextParams = new URLSearchParams(window.location.search);
      nextParams.delete('handoff');
      setSearchParams(nextParams, { replace: true });
    });
  }, [handoffIdParam, setSearchParams, imageCache, setProjectName, setProjectState, fitToScreen, showToast]);

  // Adjustment mutations
  const handleAdjustmentChange = (key: keyof ColorAdjustments, value: number) => {
    setProjectState((prev) => ({
      ...prev,
      activePresetId: activePresetObj?.cubeLut ? prev.activePresetId : null,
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

  const handleApplyPreset = (preset: SharedColorPreset, intensityPct = 100) => {
    commitDocChange((prev) => ({
      ...prev,
      activePresetId: preset.id,
      presetIntensity: intensityPct,
      adjustments: preset.cubeLut
        ? { ...DEFAULT_ADJUSTMENTS }
        : scalePhotoAdjustments(preset.photoAdjustments, intensityPct),
    }));
    showToast(`Applied "${preset.name}" (${intensityPct}%).`);
  };

  const handleChangePresetIntensity = (intensityPct: number) => {
    const preset = colorPresets.find((p) => p.id === state.activePresetId) ?? null;
    setProjectState((prev) => ({
      ...prev,
      presetIntensity: intensityPct,
      adjustments:
        preset && !preset.cubeLut
          ? scalePhotoAdjustments(preset.photoAdjustments, intensityPct)
          : prev.adjustments,
    }));
  };

  const handleImportCubeFile = async (file: File) => {
    try {
      const preset = await importCubePreset(file);
      handleApplyPreset(preset, 100);
      showToast(`Imported .cube LUT "${preset.name}" (now available in Photo & Cut).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to parse .cube LUT file.');
    }
  };

  const handleSaveCurrentPreset = (name: string) => {
    const saved = saveSharedPreset({
      name,
      photoAdjustments: state.adjustments,
    });
    setProjectState((prev) => ({
      ...prev,
      activePresetId: saved.id,
      presetIntensity: 100,
    }));
    showToast(`Saved "${saved.name}" to shared Photo + Cut presets.`);
  };

  const handleChangeBrandWatermark = (patch: Partial<BrandWatermarkConfig>) => {
    setProjectState((prev) => ({
      ...prev,
      brandWatermark: { ...prev.brandWatermark, ...patch },
    }));
  };

  const handleResetAdjustments = () => {
    commitDocChange((prev) => ({
      ...prev,
      activePresetId: null,
      presetIntensity: 100,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
    }));
  };

  const exportFlattenedPngBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      gradedCanvas.toBlob((blob) => resolve(blob), 'image/png', 0.95);
    });

  const handlePhotoHandoff = async (target: 'canvas' | 'cut') => {
    setSendMenuOpen(false);
    setHandoffBusy(true);
    try {
      const blob = await exportFlattenedPngBlob();
      if (!blob) {
        showToast('Could not flatten photo canvas.');
        return;
      }
      const baseName = (projectName.trim() || 'Photo Edit').slice(0, 48);
      const id = await createStudioHandoff({
        sourceTool: 'photo',
        targetTool: target,
        mode: target === 'canvas' ? 'layer' : 'media',
        name: `${baseName}.png`,
        blob,
        width: state.docWidth,
        height: state.docHeight,
      });
      const dest =
        target === 'canvas'
          ? `/canvas/edit?handoff=${encodeURIComponent(id)}`
          : `/cut?handoff=${encodeURIComponent(id)}`;
      navigate(dest);
    } finally {
      setHandoffBusy(false);
    }
  };

  const handlePhotoSaveDrive = async () => {
    setSendMenuOpen(false);
    setHandoffBusy(true);
    try {
      const blob = await exportFlattenedPngBlob();
      if (!blob) return;
      const slug =
        (projectName.trim() || 'studio-photo')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-') || 'studio-photo';
      const res = await saveBlobToGleedwaveDrive(blob, `${slug}.png`);
      showToast(res.message);
    } finally {
      setHandoffBusy(false);
    }
  };

  const exportCurrentPhotoAsFile = async (): Promise<File | null> => {
    const blob = await exportFlattenedPngBlob();
    if (!blob) return null;
    const slug =
      (projectName.trim() || 'studio-photo')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-') || 'studio-photo';
    return new File([blob], `${slug}.png`, { type: 'image/png' });
  };

  const handleRemoveBackground = async () => {
    if (bgRemoving) return;
    const sourceBlob = await exportFlattenedPngBlob();
    if (!sourceBlob) {
      showToast('No photo layer available to segment.');
      return;
    }
    setBgRemoving(true);
    setBgCutoutReady(false);
    setBgProgress({
      stage: 'loading-engine',
      percent: 5,
      message: 'Initializing browser background remover…',
    });
    try {
      const result = await removeBackgroundClientSide(sourceBlob, (p) => {
        setBgProgress(p);
      });
      const layerId = createLayerId('cutout');
      const cutoutLayer: RasterLayer = {
        id: layerId,
        kind: 'raster',
        name: 'Subject Cutout (Transparent PNG)',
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
        dataUrl: result.dataUrl,
        bitmapWidth: result.width,
        bitmapHeight: result.height,
      };
      commitDocChange((prev) => ({
        ...prev,
        // Hide existing layers underneath so transparency checkerboard is immediately clear
        layers: [
          ...prev.layers.map((l) => ({ ...l, visible: false })),
          cutoutLayer,
        ],
        selectedLayerId: layerId,
      }));
      setBgCutoutReady(true);
      showToast(
        result.engine === 'onnx-wasm'
          ? 'Background removed via client-side ONNX WASM — transparent PNG layer added.'
          : 'Background removed (offline edge cutout) — transparent PNG layer added.',
      );
    } catch {
      showToast('Background removal failed. Please try again.');
    } finally {
      setBgRemoving(false);
    }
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
              id="photo-batch-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => setBatchOpen(true)}
              title="Batch Export, Resize & Watermark to .ZIP"
            >
              <Archive size={14} /> Batch
            </button>
            <button
              id="photo-remove-bg-btn"
              type="button"
              className="btn btn-sm"
              disabled={bgRemoving}
              onClick={() => void handleRemoveBackground()}
              title="One-click client-side AI background remover (lazy WASM/ONNX)"
            >
              {bgRemoving ? (
                <>
                  <Loader2 size={14} className="spin" /> {bgProgress?.percent ?? 10}%
                </>
              ) : (
                <>
                  <Eraser size={14} /> Remove BG
                </>
              )}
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

            <div
              className="studio-handoff-anchor"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                id="photo-send-to-btn"
                type="button"
                className="btn btn-sm"
                disabled={handoffBusy}
                onClick={() => setSendMenuOpen((v) => !v)}
                title="Send edited photo directly to Canvas, Cut, or Drive"
              >
                <Send size={13} /> Send to <ChevronDown size={12} />
              </button>
              {sendMenuOpen && (
                <div className="studio-handoff-menu" role="menu">
                  <button
                    id="photo-handoff-canvas-btn"
                    type="button"
                    role="menuitem"
                    className="studio-handoff-item"
                    onClick={() => void handlePhotoHandoff('canvas')}
                  >
                    <LayoutTemplate size={14} color="#38bdf8" />
                    <div>
                      <strong>Open in Canvas</strong>
                      <span>Place in poster / social post</span>
                    </div>
                  </button>
                  <button
                    id="photo-handoff-cut-btn"
                    type="button"
                    role="menuitem"
                    className="studio-handoff-item"
                    onClick={() => void handlePhotoHandoff('cut')}
                  >
                    <Scissors size={14} color="#facc15" />
                    <div>
                      <strong>Send to Cut</strong>
                      <span>Drop into video Media Library</span>
                    </div>
                  </button>
                  <div className="studio-handoff-sep" />
                  <button
                    id="photo-handoff-drive-btn"
                    type="button"
                    role="menuitem"
                    className="studio-handoff-item"
                    onClick={() => void handlePhotoSaveDrive()}
                  >
                    <CloudUpload size={14} color="#22c55e" />
                    <div>
                      <strong>Save to Drive</strong>
                      <span>
                        {DRIVE_API_ENDPOINT ? 'Upload to R2' : 'drive.gleedwave.ai'}
                      </span>
                    </div>
                  </button>
                </div>
              )}
            </div>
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
            brandFonts={activeKit.fonts}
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
                  presetIntensity={state.presetIntensity}
                  presets={colorPresets}
                  activeBrandKit={activeKit}
                  brandWatermark={state.brandWatermark}
                  histogram={histogram}
                  theme={state.theme}
                  collapsed={adjustmentsCollapsed}
                  onToggleCollapse={() => setAdjustmentsCollapsed((v) => !v)}
                  onChangeAdjustment={handleAdjustmentChange}
                  onCommitAdjustmentStart={beginContinuousEdit}
                  onApplyPreset={handleApplyPreset}
                  onChangePresetIntensity={handleChangePresetIntensity}
                  onImportCubeFile={(file) => void handleImportCubeFile(file)}
                  onSaveCurrentPreset={handleSaveCurrentPreset}
                  onDeleteCustomPreset={deleteSharedPreset}
                  onChangeBrandWatermark={handleChangeBrandWatermark}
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

      {(bgRemoving || bgCutoutReady) && (
        <div
          id="photo-bg-status-bar"
          className="photo-bg-status-bar"
          role="status"
          aria-live="polite"
        >
          {bgRemoving && bgProgress ? (
            <>
              <Loader2 size={14} className="spin" />
              <div className="photo-bg-progress-meta">
                <span>{bgProgress.message}</span>
                <div className="photo-bg-progress-track">
                  <div
                    className="photo-bg-progress-fill"
                    style={{ width: `${bgProgress.percent}%` }}
                  />
                </div>
              </div>
              <span className="mono">{bgProgress.percent}%</span>
            </>
          ) : (
            <>
              <span>Transparent PNG cutout added as top layer.</span>
              <div className="photo-bg-handoff-actions">
                <button
                  id="photo-cutout-open-canvas-btn"
                  type="button"
                  className="btn btn-sm"
                  disabled={handoffBusy}
                  onClick={() => void handlePhotoHandoff('canvas')}
                >
                  <LayoutTemplate size={13} /> Open in Canvas
                </button>
                <button
                  id="photo-cutout-send-cut-btn"
                  type="button"
                  className="btn btn-sm"
                  disabled={handoffBusy}
                  onClick={() => void handlePhotoHandoff('cut')}
                >
                  <Scissors size={13} /> Send to Cut
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setBgCutoutReady(false)}
                >
                  Dismiss
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {photoToast && (
        <div className="studio-handoff-toast" role="status" aria-live="polite">
          {photoToast}
        </div>
      )}

      {/* Batch Export & Resize (.ZIP) Modal */}
      <PhotoBatchModal
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        onExportCurrentPhotoFile={exportCurrentPhotoAsFile}
      />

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
