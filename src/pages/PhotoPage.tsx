import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  ArrowLeft,
  Download,
  FileJson,
  FolderOpen,
  HelpCircle,
  Image as ImageIcon,
  Moon,
  Redo2,
  Sun,
  Undo2,
  Upload,
} from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import {
  fetchStockPhotoAsFile,
  type StockPhoto,
} from '../lib/stockPhotos';
import { useStudioProject } from '../utils/projectStore';
import { useBrainStore } from '../utils/brainStore';
import {
  scalePhotoAdjustments,
  useColorPresetsStore,
  type SharedColorPreset,
} from '../lib/colorPresets';
import {
  consumeStudioHandoff,
  handoffPayloadToFile,
} from '../lib/studioHandoff';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  DEFAULT_ADJUSTMENTS,
  createLayerId,
  type ColorAdjustments,
  type ExportMime,
  type ImageLayer,
  type PhotoDocumentSnapshot,
  type PhotoLayer,
  type PhotoLeftTab,
  type PhotoProjectState,
  type PhotoTemplatePreset,
  type ShapeKind,
  type ShapeLayer,
  type TextLayer,
} from '../components/photo/types';
import { createDefaultPhotoLayers } from '../components/photo/templates';
import {
  downloadDataUrl,
  downloadTextFile,
  normalizeStoredPhotoProject,
  parsePhotoDocumentJSON,
  readImageFileToLayer,
  serializePhotoDocument,
} from '../components/photo/serializer';
import { KonvaStage, type KonvaStageHandle } from '../components/photo/KonvaStage';
import { LeftRail } from '../components/photo/LeftRail';
import { PropertiesPanel } from '../components/photo/PropertiesPanel';
import type { TextPreset } from '../lib/textPresets';
import '../components/photo/photoEditor.css';

const MAX_HISTORY = 50;

let cachedInitialProject: PhotoProjectState | null = null;

function getInitialPhotoProjectState(): PhotoProjectState {
  if (cachedInitialProject) return cachedInitialProject;
  const starter = createDefaultPhotoLayers();
  cachedInitialProject = {
    version: 3,
    ...starter,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    activePresetId: null,
    theme: 'dark',
    snapEnabled: true,
    showGrid: false,
    exportQuality: 0.92,
  };
  return cachedInitialProject;
}

function extractSnapshot(state: PhotoProjectState): PhotoDocumentSnapshot {
  return {
    docWidth: state.docWidth,
    docHeight: state.docHeight,
    backgroundColor: state.backgroundColor,
    transparentBackground: state.transparentBackground,
    layers: state.layers,
    selectedLayerId: state.selectedLayerId,
    adjustments: state.adjustments,
    activePresetId: state.activePresetId,
  };
}

function slugifyFilename(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gleedwave-photo'
  );
}

export default function PhotoPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeKit } = useBrainStore();
  const {
    presets: colorPresets,
    importCube: importCubePreset,
    removePreset: removeCustomPreset,
  } = useColorPresetsStore();

  const initialData = useMemo(() => getInitialPhotoProjectState(), []);
  const normalize = useCallback(
    (raw: unknown) => normalizeStoredPhotoProject(raw, initialData),
    [initialData],
  );

  const {
    projectName,
    setProjectName,
    data: state,
    setData: setProjectState,
    saveStatus,
  } = useStudioProject<PhotoProjectState>({
    toolId: 'photo',
    defaultName: 'Studio Photo',
    initialData,
    schemaVersion: 3,
    normalize,
    getSummary: (s) =>
      `${s.docWidth}×${s.docHeight} · ${s.layers.length} layer${s.layers.length === 1 ? '' : 's'}`,
  });

  const stageRef = useRef<KonvaStageHandle | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const interactionSnapshotRef = useRef<PhotoDocumentSnapshot | null>(null);
  const consumedHandoffIdRef = useRef<string | null>(null);
  const locationHandoffRef = useRef(false);

  const navigate = useNavigate();
  const [topNavMode, setTopNavMode] = useState<'new' | 'library' | 'edit' | 'save' | 'share'>('edit');
  const [leftTab, setLeftTab] = useState<PhotoLeftTab>('adjustments');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [showBefore, setShowBefore] = useState(false);
  const [defaultFontFamily, setDefaultFontFamily] = useState<string>(
    activeKit.fonts.heading || '"Space Grotesk", sans-serif',
  );
  const [past, setPast] = useState<PhotoDocumentSnapshot[]>([]);
  const [future, setFuture] = useState<PhotoDocumentSnapshot[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [stockPickerOpen, setStockPickerOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  const selectedLayer = useMemo(
    () => state.layers.find((l) => l.id === state.selectedLayerId) ?? null,
    [state.layers, state.selectedLayerId],
  );

  const targetImageLayer = useMemo<ImageLayer | null>(() => {
    if (selectedLayer?.kind === 'image') return selectedLayer;
    for (let i = state.layers.length - 1; i >= 0; i--) {
      if (state.layers[i].kind === 'image') return state.layers[i] as ImageLayer;
    }
    return null;
  }, [selectedLayer, state.layers]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const pastRef = useRef(past);
  pastRef.current = past;
  const futureRef = useRef(future);
  futureRef.current = future;

  // ============================================================
  // Undo / Redo History Engine (React 19 StrictMode-pure)
  // ============================================================

  const commitDocChange = useCallback(
    (updater: (prev: PhotoProjectState) => PhotoProjectState, recordHistory = true) => {
      if (recordHistory) {
        const snap = extractSnapshot(stateRef.current);
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snap]);
        setFuture([]);
      }
      setProjectState(updater);
    },
    [setProjectState],
  );

  const beginInteraction = useCallback(() => {
    if (!interactionSnapshotRef.current) {
      interactionSnapshotRef.current = extractSnapshot(stateRef.current);
    }
  }, []);

  const commitInteraction = useCallback(() => {
    if (interactionSnapshotRef.current) {
      const snap = interactionSnapshotRef.current;
      interactionSnapshotRef.current = null;
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snap]);
      setFuture([]);
    }
  }, []);

  useEffect(() => {
    const onPointerUp = () => commitInteraction();
    window.addEventListener('pointerup', onPointerUp);
    return () => window.removeEventListener('pointerup', onPointerUp);
  }, [commitInteraction]);

  const handleUndo = useCallback(() => {
    interactionSnapshotRef.current = null;
    const currentPast = pastRef.current;
    if (currentPast.length === 0) return;
    const previous = currentPast[currentPast.length - 1];
    const curSnap = extractSnapshot(stateRef.current);
    setPast(currentPast.slice(0, -1));
    setFuture((f) => [curSnap, ...f.slice(0, MAX_HISTORY - 1)]);
    setProjectState((current) => ({ ...current, ...previous }));
  }, [setProjectState]);

  const handleRedo = useCallback(() => {
    interactionSnapshotRef.current = null;
    const currentFuture = futureRef.current;
    if (currentFuture.length === 0) return;
    const next = currentFuture[0];
    const curSnap = extractSnapshot(stateRef.current);
    setFuture(currentFuture.slice(1));
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), curSnap]);
    setProjectState((current) => ({ ...current, ...next }));
  }, [setProjectState]);

  // ============================================================
  // Layer CRUD & Z-Index Operations
  // ============================================================

  const handleUpdateLayer = useCallback(
    (id: string, patch: Partial<PhotoLayer>, recordHistory = true) => {
      commitDocChange(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === id ? ({ ...l, ...patch } as PhotoLayer) : l,
          ),
        }),
        recordHistory,
      );
    },
    [commitDocChange],
  );

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      const idx = state.layers.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const orig = state.layers[idx];
      const copy: PhotoLayer = {
        ...orig,
        id: createLayerId(orig.kind),
        name: `${orig.name} Copy`,
        locked: false,
        x: orig.x + 24,
        y: orig.y + 24,
      };
      commitDocChange((prev) => {
        const next = [...prev.layers];
        next.splice(idx + 1, 0, copy);
        return { ...prev, layers: next, selectedLayerId: copy.id };
      });
    },
    [state.layers, commitDocChange],
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      commitDocChange((prev) => {
        const idx = prev.layers.findIndex((l) => l.id === id);
        const next = prev.layers.filter((l) => l.id !== id);
        const nextSelected =
          prev.selectedLayerId === id
            ? (next[Math.max(0, idx - 1)]?.id ?? next[0]?.id ?? null)
            : prev.selectedLayerId;
        return { ...prev, layers: next, selectedLayerId: nextSelected };
      });
    },
    [commitDocChange],
  );

  const handleReorderLayers = useCallback(
    (fromIndex: number, toIndex: number) => {
      commitDocChange((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.layers.length ||
          toIndex >= prev.layers.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const next = [...prev.layers];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return { ...prev, layers: next };
      });
    },
    [commitDocChange],
  );

  const handleMoveZIndex = useCallback(
    (id: string, mode: 'front' | 'forward' | 'backward' | 'back') => {
      commitDocChange((prev) => {
        const idx = prev.layers.findIndex((l) => l.id === id);
        if (idx < 0) return prev;
        let target = idx;
        if (mode === 'front') target = prev.layers.length - 1;
        else if (mode === 'forward') target = Math.min(prev.layers.length - 1, idx + 1);
        else if (mode === 'backward') target = Math.max(0, idx - 1);
        else if (mode === 'back') target = 0;
        if (target === idx) return prev;
        const next = [...prev.layers];
        const [moved] = next.splice(idx, 1);
        next.splice(target, 0, moved);
        return { ...prev, layers: next };
      });
    },
    [commitDocChange],
  );

  const handleAddShape = useCallback(
    (kind: ShapeKind) => {
      const w = kind === 'line' ? 320 : 220;
      const h = kind === 'line' ? 24 : 220;
      const shapeLayer: ShapeLayer = {
        id: createLayerId('shape'),
        name: `${kind.replace('-', ' ')} ${state.layers.length + 1}`,
        kind: 'shape',
        shapeKind: kind,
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
        fillColor: activeKit.accentColor || '#3b82f6',
        fillEnabled: kind !== 'line',
        strokeColor: '#ffffff',
        strokeWidth: kind === 'line' ? 4 : 0,
        cornerRadius: kind === 'rounded-rect' ? 24 : 0,
        sides: kind === 'polygon' ? 6 : 5,
      };
      commitDocChange((prev) => ({
        ...prev,
        layers: [...prev.layers, shapeLayer],
        selectedLayerId: shapeLayer.id,
      }));
    },
    [state.docWidth, state.docHeight, state.layers.length, activeKit.accentColor, commitDocChange],
  );

  const handleAddTextPreset = useCallback(
    (preset: 'heading' | 'subheading' | 'body' | 'tag' | 'quote') => {
      const presets: Record<
        typeof preset,
        {
          name: string;
          text: string;
          fontSize: number;
          fontWeight: number;
          fontStyle: 'normal' | 'italic';
          fontFamily: string;
          letterSpacing: number;
          width: number;
          height: number;
        }
      > = {
        heading: {
          name: 'Heading',
          text: 'Bold Display Headline',
          fontSize: 72,
          fontWeight: 700,
          fontStyle: 'normal',
          fontFamily: defaultFontFamily,
          letterSpacing: -1,
          width: Math.min(720, Math.round(state.docWidth * 0.72)),
          height: 110,
        },
        subheading: {
          name: 'Subheading',
          text: 'Clean Studio Subheading',
          fontSize: 38,
          fontWeight: 600,
          fontStyle: 'normal',
          fontFamily: defaultFontFamily,
          letterSpacing: -0.4,
          width: Math.min(540, Math.round(state.docWidth * 0.58)),
          height: 70,
        },
        body: {
          name: 'Body Text',
          text: 'Double-click any text layer on the stage to edit directly inline.',
          fontSize: 22,
          fontWeight: 400,
          fontStyle: 'normal',
          fontFamily: activeKit.fonts.body || '"Inter", sans-serif',
          letterSpacing: 0,
          width: Math.min(480, Math.round(state.docWidth * 0.52)),
          height: 74,
        },
        tag: {
          name: 'Monospace Tag',
          text: 'STUDIO EDITION · 01',
          fontSize: 15,
          fontWeight: 600,
          fontStyle: 'normal',
          fontFamily: '"JetBrains Mono", monospace',
          letterSpacing: 2.2,
          width: 300,
          height: 36,
        },
        quote: {
          name: 'Pull Quote',
          text: '“Light reveals texture.”',
          fontSize: 44,
          fontWeight: 600,
          fontStyle: 'italic',
          fontFamily: '"Playfair Display", Georgia, serif',
          letterSpacing: -0.5,
          width: Math.min(580, Math.round(state.docWidth * 0.6)),
          height: 80,
        },
      };

      const cfg = presets[preset];
      const textLayer: TextLayer = {
        id: createLayerId('text'),
        name: cfg.name,
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: Math.round((state.docWidth - cfg.width) / 2),
        y: Math.round((state.docHeight - cfg.height) / 2),
        width: cfg.width,
        height: cfg.height,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: cfg.text,
        fontFamily: cfg.fontFamily,
        fontSize: cfg.fontSize,
        fontWeight: cfg.fontWeight,
        fontStyle: cfg.fontStyle,
        color: state.backgroundColor === '#ffffff' || state.backgroundColor === '#f8fafc' ? '#0f172a' : '#ffffff',
        align: 'center',
        lineHeight: 1.18,
        letterSpacing: cfg.letterSpacing,
      };

      commitDocChange((prev) => ({
        ...prev,
        layers: [...prev.layers, textLayer],
        selectedLayerId: textLayer.id,
      }));
    },
    [
      defaultFontFamily,
      state.docWidth,
      state.docHeight,
      state.backgroundColor,
      activeKit.fonts.body,
      commitDocChange,
    ],
  );

  const handleAddStyledTextPreset = useCallback(
    (preset: TextPreset) => {
      const scale = Math.max(0.75, Math.min(1.5, state.docWidth / 1080));
      const totalH = preset.lines.reduce((acc, l) => acc + Math.round(l.fontSize * scale * 1.25), 0);
      let cursorY = Math.round((state.docHeight - totalH) / 2);

      const newLayers: TextLayer[] = preset.lines.map((line, idx) => {
        const fontSize = Math.round(line.fontSize * scale);
        const h = Math.max(44, Math.round(fontSize * 1.32));
        const w = Math.min(
          Math.round(state.docWidth * 0.84),
          Math.max(260, Math.round(line.text.length * fontSize * 0.72 + 56)),
        );
        const layer: TextLayer = {
          id: createLayerId('text'),
          name: `${preset.name} ${idx + 1}`,
          kind: 'text',
          visible: true,
          locked: false,
          opacity: 100,
          blendMode: 'normal',
          x: Math.round((state.docWidth - w) / 2),
          y: cursorY,
          width: w,
          height: h,
          rotation: line.rotation ?? 0,
          flipX: false,
          flipY: false,
          text: line.uppercase ? line.text.toUpperCase() : line.text,
          fontFamily: line.fontFamily,
          fontSize,
          fontWeight: line.fontWeight,
          fontStyle: line.italic ? 'italic' : 'normal',
          color: line.color,
          align: 'center',
          lineHeight: 1.12,
          letterSpacing: line.letterSpacing ?? 0,
          strokeColor: line.strokeColor,
          strokeWidth: line.strokeWidth,
        };
        cursorY += h + Math.round(4 * scale);
        return layer;
      });

      commitDocChange((prev) => ({
        ...prev,
        layers: [...prev.layers, ...newLayers],
        selectedLayerId: newLayers[newLayers.length - 1]?.id ?? prev.selectedLayerId,
      }));
      showToast(`Added "${preset.name}" text preset`);
    },
    [state.docWidth, state.docHeight, commitDocChange, showToast],
  );

  // ============================================================
  // Image Upload, Replace & Studio Handoff
  // ============================================================

  const importImageFiles = useCallback(
    async (files: FileList | File[], replaceDoc = false) => {
      const list = Array.from(files).filter(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|avif|svg)$/i.test(f.name),
      );
      if (list.length === 0) return;

      const added: PhotoLayer[] = [];
      let nextW = state.docWidth;
      let nextH = state.docHeight;

      for (let i = 0; i < list.length; i++) {
        try {
          const { layer, naturalWidth, naturalHeight } = await readImageFileToLayer(
            list[i],
            nextW,
            nextH,
          );
          if (replaceDoc && i === 0) {
            nextW = naturalWidth;
            nextH = naturalHeight;
            added.push({
              ...layer,
              x: 0,
              y: 0,
              width: naturalWidth,
              height: naturalHeight,
            });
          } else {
            added.push(layer);
          }
        } catch {
          // Skip unreadable image cleanly
        }
      }

      if (added.length === 0) return;

      commitDocChange((prev) => ({
        ...prev,
        docWidth: nextW,
        docHeight: nextH,
        layers: replaceDoc ? added : [...prev.layers, ...added],
        selectedLayerId: added[added.length - 1].id,
      }));
      if (replaceDoc) {
        window.requestAnimationFrame(() => stageRef.current?.fitToScreen(nextW, nextH));
      }
      showToast(`Imported ${added.length} image layer${added.length === 1 ? '' : 's'}.`);
    },
    [state.docWidth, state.docHeight, commitDocChange, showToast],
  );

  const handleImageFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void importImageFiles(e.target.files, false);
      e.target.value = '';
    }
  };

  const handleSelectStockPhoto = useCallback(
    async (photo: StockPhoto) => {
      const file = await fetchStockPhotoAsFile(photo);
      const replaceEmpty = stateRef.current.layers.length === 0;
      await importImageFiles([file], replaceEmpty);
      showToast(`Opened "${photo.title}" on Photo stage.`);
    },
    [importImageFiles, showToast],
  );

  const handleReplaceSelectedImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedLayer || selectedLayer.kind !== 'image') return;
    try {
      const { layer } = await readImageFileToLayer(file, state.docWidth, state.docHeight);
      handleUpdateLayer(selectedLayer.id, {
        src: layer.src,
        naturalWidth: layer.naturalWidth,
        naturalHeight: layer.naturalHeight,
        name: layer.name,
      });
      showToast(`Replaced image with "${file.name}".`);
    } catch {
      showToast('Could not read replacement image.');
    }
  };

  // Support incoming file handoff via router state or ?handoff=<id>
  useEffect(() => {
    if (locationHandoffRef.current) return;
    const handoff = location.state as StudioHandoffState | null;
    if (!handoff) return;
    locationHandoffRef.current = true;
    if (handoff.studioFile) {
      const file = handoff.studioFile;
      setProjectName(file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Studio Photo');
      void importImageFiles([file], true);
    }
  }, [location.state, setProjectName, importImageFiles]);

  const handoffIdParam = searchParams.get('handoff');
  useEffect(() => {
    if (!handoffIdParam || consumedHandoffIdRef.current === handoffIdParam) return;
    consumedHandoffIdRef.current = handoffIdParam;
    void consumeStudioHandoff(handoffIdParam).then((payload) => {
      if (payload) {
        const file = handoffPayloadToFile(payload);
        setProjectName(payload.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Studio Handoff');
        void importImageFiles([file], true);
      }
      const next = new URLSearchParams(window.location.search);
      next.delete('handoff');
      setSearchParams(next, { replace: true });
    });
  }, [handoffIdParam, setProjectName, importImageFiles, setSearchParams]);

  // ============================================================
  // Templates, Adjustments, JSON Save/Load, PNG/JPG Export
  // ============================================================

  const handleApplyTemplate = useCallback(
    (tpl: PhotoTemplatePreset) => {
      const layers = tpl.buildLayers(tpl.docWidth, tpl.docHeight);
      commitDocChange((prev) => ({
        ...prev,
        docWidth: tpl.docWidth,
        docHeight: tpl.docHeight,
        backgroundColor: tpl.backgroundColor,
        transparentBackground: Boolean(tpl.transparentBackground),
        layers,
        selectedLayerId: layers[layers.length - 1]?.id ?? null,
        adjustments: {
          ...DEFAULT_ADJUSTMENTS,
          ...(tpl.adjustments ?? {}),
        },
        activePresetId: null,
      }));
      window.requestAnimationFrame(() =>
        stageRef.current?.fitToScreen(tpl.docWidth, tpl.docHeight),
      );
      showToast(`Applied "${tpl.name}" template.`);
    },
    [commitDocChange, showToast],
  );

  const handleResizeCanvas = useCallback(
    (docWidth: number, docHeight: number) => {
      commitDocChange((prev) => ({
        ...prev,
        docWidth,
        docHeight,
      }));
      window.requestAnimationFrame(() => stageRef.current?.fitToScreen(docWidth, docHeight));
    },
    [commitDocChange],
  );

  const handleChangeAdjustment = useCallback(
    (key: keyof ColorAdjustments, value: number) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image') return l;
          const cur = l.adjustments ?? {};
          const nextAdj: Partial<ColorAdjustments> = {
            exposure: cur.exposure ?? 0,
            contrast: cur.contrast ?? 0,
            highlights: cur.highlights ?? 0,
            shadows: cur.shadows ?? 0,
            temperature: cur.temperature ?? 0,
            tint: cur.tint ?? 0,
            vibrance: cur.vibrance ?? 0,
            saturation: cur.saturation ?? 0,
            ...cur,
            [key]: value,
          };
          // Keep custom .cube LUT active while fine-tuning sliders; clear parametric preset highlight
          const keepLut = l.activeLut?.cubeLut ? l.activeLut : null;
          return {
            ...l,
            adjustments: nextAdj,
            activeLut: keepLut,
          };
        }),
      }));
    },
    [targetImageLayer, setProjectState],
  );

  const handleApplyColorPreset = useCallback(
    (preset: SharedColorPreset) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      setShowBefore(false);
      commitDocChange((prev) => ({
        ...prev,
        activePresetId: preset.id,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image') return l;
          if (preset.cubeLut) {
            return {
              ...l,
              adjustments: {
                exposure: 0,
                contrast: 0,
                highlights: 0,
                shadows: 0,
                temperature: 0,
                tint: 0,
                vibrance: 0,
                saturation: 0,
              },
              activeLut: {
                id: preset.id,
                name: preset.name,
                intensity: 100,
                cubeLut: preset.cubeLut,
              },
            };
          }
          const scaled = scalePhotoAdjustments(preset.photoAdjustments, 100);
          return {
            ...l,
            adjustments: scaled,
            activeLut: {
              id: preset.id,
              name: preset.name,
              intensity: 100,
              cubeLut: null,
            },
          };
        }),
      }));
      showToast(`Applied "${preset.name}" to ${targetImageLayer.name}.`);
    },
    [targetImageLayer, commitDocChange, showToast],
  );

  const handleChangeLutIntensity = useCallback(
    (intensity: number) => {
      if (!targetImageLayer || !targetImageLayer.activeLut) return;
      const targetId = targetImageLayer.id;
      const lutId = targetImageLayer.activeLut.id;
      const presetObj = colorPresets.find((p) => p.id === lutId) ?? null;
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image' || !l.activeLut) return l;
          return {
            ...l,
            activeLut: {
              ...l.activeLut,
              intensity,
            },
            adjustments:
              presetObj && !presetObj.cubeLut
                ? scalePhotoAdjustments(presetObj.photoAdjustments, intensity)
                : l.adjustments,
          };
        }),
      }));
    },
    [targetImageLayer, colorPresets, setProjectState],
  );

  const handleClearActiveLut = useCallback(() => {
    if (!targetImageLayer) return;
    const targetId = targetImageLayer.id;
    commitDocChange((prev) => ({
      ...prev,
      activePresetId: null,
      layers: prev.layers.map((l) =>
        l.id === targetId && l.kind === 'image' ? { ...l, activeLut: null } : l,
      ),
    }));
  }, [targetImageLayer, commitDocChange]);

  const handleImportCubeFile = useCallback(
    async (file: File) => {
      try {
        const preset = await importCubePreset(file);
        handleApplyColorPreset(preset);
        showToast(
          `Loaded .cube LUT "${preset.name}" (${preset.cubeLut?.size ?? 33}³) via WebGL2.`,
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to parse .cube LUT file.');
      }
    },
    [importCubePreset, handleApplyColorPreset, showToast],
  );

  const handleResetAdjustments = useCallback(() => {
    if (!targetImageLayer) return;
    const targetId = targetImageLayer.id;
    setShowBefore(false);
    commitDocChange((prev) => ({
      ...prev,
      activePresetId: null,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      layers: prev.layers.map((l) =>
        l.id === targetId && l.kind === 'image'
          ? {
              ...l,
              adjustments: {
                exposure: 0,
                contrast: 0,
                highlights: 0,
                shadows: 0,
                temperature: 0,
                tint: 0,
                vibrance: 0,
                saturation: 0,
              },
              activeLut: null,
            }
          : l,
      ),
    }));
    showToast(`Reset adjustments on ${targetImageLayer.name}.`);
  }, [targetImageLayer, commitDocChange, showToast]);

  const handleSaveJson = useCallback(() => {
    const json = serializePhotoDocument(extractSnapshot(state), projectName);
    downloadTextFile(`${slugifyFilename(projectName)}.photo.json`, json, 'application/json');
    showToast('Saved canvas state as JSON.');
  }, [state, projectName, showToast]);

  const handleLoadJsonFile = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const { name, snapshot } = parsePhotoDocumentJSON(text);
        commitDocChange((prev) => ({
          ...prev,
          ...snapshot,
        }));
        if (name) setProjectName(name);
        window.requestAnimationFrame(() =>
          stageRef.current?.fitToScreen(snapshot.docWidth, snapshot.docHeight),
        );
        showToast(`Loaded "${file.name}" (${snapshot.layers.length} layers).`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load JSON file.');
      }
    },
    [commitDocChange, setProjectName, showToast],
  );

  const handleExport = useCallback(
    (mime: ExportMime) => {
      const dataUrl = stageRef.current?.exportImage({
        mime,
        quality: state.exportQuality,
        pixelRatio: 1,
      });
      if (!dataUrl) {
        showToast('Could not export stage image.');
        return;
      }
      const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
      downloadDataUrl(`${slugifyFilename(projectName)}.${ext}`, dataUrl);
      showToast(`Exported ${ext.toUpperCase()} (${state.docWidth}×${state.docHeight}px).`);
    },
    [state.exportQuality, state.docWidth, state.docHeight, projectName, showToast],
  );

  // ============================================================
  // Keyboard Shortcuts
  // ============================================================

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
      if ((e.metaKey || e.ctrlKey) && key === 'd' && selectedLayer) {
        e.preventDefault();
        handleDuplicateLayer(selectedLayer.id);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 's') {
        e.preventDefault();
        handleSaveJson();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayer && !selectedLayer.locked) {
        e.preventDefault();
        handleDeleteLayer(selectedLayer.id);
        return;
      }
      if (e.key === 'Escape') {
        setProjectState((prev) => ({ ...prev, selectedLayerId: null }));
        return;
      }
      if (key === '0') {
        e.preventDefault();
        stageRef.current?.fitToScreen();
        return;
      }
      if (
        selectedLayer &&
        !selectedLayer.locked &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        handleUpdateLayer(selectedLayer.id, {
          x: Math.round(selectedLayer.x + dx),
          y: Math.round(selectedLayer.y + dy),
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedLayer,
    handleUndo,
    handleRedo,
    handleDuplicateLayer,
    handleDeleteLayer,
    handleSaveJson,
    handleUpdateLayer,
    setProjectState,
  ]);

  const brandSwatches = useMemo(
    () =>
      [activeKit.accentColor, activeKit.secondaryColor, activeKit.textColor].filter(
        (c): c is string => Boolean(c),
      ),
    [activeKit],
  );

  return (
    <div className={`photo-pro-shell photo-ws photo-v2-slate ${state.theme}`}>
      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        id="photo-upload-image-input"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
        multiple
        onChange={handleImageFileChange}
        style={{ display: 'none' }}
      />
      <input
        ref={replaceImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
        onChange={(e) => void handleReplaceSelectedImage(e)}
        style={{ display: 'none' }}
      />
      <input
        ref={jsonInputRef}
        id="photo-load-json-input"
        type="file"
        accept="application/json,.json"
        onChange={(e) => void handleLoadJsonFile(e)}
        style={{ display: 'none' }}
      />

      {/* Sleek Dark Slate Top Navigation Bar */}
      <header className="photo-v2-topbar" aria-label="Gleedwave Photo Navigation">
        <div className="photo-v2-top-left">
          <button
            type="button"
            className="photo-v2-icon-btn"
            title="Back to Studio Home"
            onClick={() => navigate('/')}
          >
            <ArrowLeft size={15} />
          </button>
          <span className="photo-v2-brand">
            <GleedwaveEmblem size={22} />
            <strong>Photo</strong>
          </span>
          <input
            type="text"
            className="photo-v2-title-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Document Title"
            placeholder="Untitled Photo"
          />
          <span className="photo-v2-save-pill">{saveStatus === 'saving' ? 'Saving…' : 'Saved'}</span>
        </div>

        {/* Horizontal Mode Tabs [ New | Library | Edit | Save | Share ] */}
        <nav className="photo-v2-mode-tabs" role="tablist" aria-label="Photo Modes">
          {(
            [
              { id: 'new', label: 'New' },
              { id: 'library', label: 'Library' },
              { id: 'edit', label: 'Edit' },
              { id: 'save', label: 'Save' },
              { id: 'share', label: 'Share' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              id={`photo-nav-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={topNavMode === tab.id}
              className={`photo-v2-mode-tab ${topNavMode === tab.id ? 'active' : ''}`}
              onClick={() => {
                setTopNavMode(tab.id);
                if (tab.id === 'new') {
                  setLeftTab('templates');
                  setLeftCollapsed(false);
                } else if (tab.id === 'library') {
                  setStockPickerOpen(true);
                } else if (tab.id === 'edit') {
                  setLeftTab('adjustments');
                  setLeftCollapsed(false);
                } else if (tab.id === 'save') {
                  handleSaveJson();
                } else if (tab.id === 'share') {
                  handleExport('image/png');
                }
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="photo-v2-top-right">
          <button
            id="photo-import-btn"
            type="button"
            className="photo-v2-action-btn"
            onClick={() => imageInputRef.current?.click()}
            title="Import image layer"
          >
            <Upload size={13} />
            <span>Import</span>
          </button>
          <button
            id="photo-stock-photos-btn"
            type="button"
            className="photo-v2-icon-btn"
            onClick={() => setStockPickerOpen(true)}
            title="Stock Photos"
          >
            <ImageIcon size={14} />
          </button>
          <button
            id="photo-undo-btn"
            type="button"
            className="photo-v2-icon-btn"
            onClick={handleUndo}
            disabled={past.length === 0}
            title="Undo (Cmd/Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>
          <button
            id="photo-redo-btn"
            type="button"
            className="photo-v2-icon-btn"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Redo (Cmd/Ctrl+Shift+Z)"
          >
            <Redo2 size={14} />
          </button>
          <button
            id="photo-save-json-btn"
            type="button"
            className="photo-v2-icon-btn"
            onClick={handleSaveJson}
            title="Save JSON"
          >
            <FileJson size={14} />
          </button>
          <button
            id="photo-load-json-btn"
            type="button"
            className="photo-v2-icon-btn"
            onClick={() => jsonInputRef.current?.click()}
            title="Load JSON"
          >
            <FolderOpen size={14} />
          </button>
          <button
            id="photo-theme-toggle-btn"
            type="button"
            className="photo-v2-icon-btn"
            onClick={() =>
              setProjectState((prev) => ({
                ...prev,
                theme: prev.theme === 'dark' ? 'light' : 'dark',
              }))
            }
            title={`Switch to ${state.theme === 'dark' ? 'Light' : 'Dark'} theme`}
          >
            {state.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button
            id="photo-export-png-btn"
            type="button"
            className="photo-v2-export-btn"
            onClick={() => handleExport('image/png')}
            title="Export PNG"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
          <button
            id="photo-help-btn"
            type="button"
            className="photo-v2-help-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('gleedwave:open-help'))}
            title="Help & Shortcuts"
          >
            <HelpCircle size={14} />
            <span>Help</span>
          </button>
        </div>
      </header>

      {/* 3-Pane Workspace: Left Rail + Center Konva Stage + Right Properties Panel */}
      <div className="photo-editor-body">
        <LeftRail
          activeTab={leftTab}
          collapsed={leftCollapsed}
          onSelectTab={(tab) => {
            setLeftTab(tab);
            setLeftCollapsed(false);
          }}
          onToggleCollapsed={() => setLeftCollapsed((v) => !v)}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          onApplyTemplate={handleApplyTemplate}
          onResizeCanvas={handleResizeCanvas}
          onUploadImageClick={() => imageInputRef.current?.click()}
          onOpenStockPhotos={() => setStockPickerOpen(true)}
          onAddShape={handleAddShape}
          onQuickColorApply={(hex) => {
            if (!selectedLayer || selectedLayer.locked) return;
            if (selectedLayer.kind === 'text') {
              handleUpdateLayer(selectedLayer.id, { color: hex });
            } else if (selectedLayer.kind === 'shape') {
              handleUpdateLayer(selectedLayer.id, { fillColor: hex, fillEnabled: true });
            }
          }}
          brandColors={brandSwatches}
          defaultFontFamily={defaultFontFamily}
          brandFonts={activeKit.fonts}
          selectedLayer={selectedLayer}
          onDefaultFontChange={(cssFont) => {
            setDefaultFontFamily(cssFont);
            if (selectedLayer && selectedLayer.kind === 'text' && !selectedLayer.locked) {
              handleUpdateLayer(selectedLayer.id, { fontFamily: cssFont });
            }
          }}
          onAddTextPreset={handleAddTextPreset}
          onAddStyledTextPreset={handleAddStyledTextPreset}
          targetImageLayer={targetImageLayer}
          colorPresets={colorPresets}
          showBefore={showBefore}
          onToggleBeforeAfter={() => setShowBefore((v) => !v)}
          onBeginAdjustment={beginInteraction}
          onChangeAdjustment={handleChangeAdjustment}
          onApplyColorPreset={handleApplyColorPreset}
          onChangeLutIntensity={handleChangeLutIntensity}
          onClearActiveLut={handleClearActiveLut}
          onImportCubeFile={(file) => void handleImportCubeFile(file)}
          onDeleteCustomPreset={(id) => {
            removeCustomPreset(id);
            if (targetImageLayer?.activeLut?.id === id) {
              handleClearActiveLut();
            }
          }}
          onResetAdjustments={handleResetAdjustments}
          layers={state.layers}
          selectedLayerId={state.selectedLayerId}
          onSelectLayer={(id) =>
            setProjectState((prev) => ({ ...prev, selectedLayerId: id }))
          }
          onToggleVisibility={(id) => {
            const target = state.layers.find((l) => l.id === id);
            if (target) handleUpdateLayer(id, { visible: !target.visible });
          }}
          onToggleLock={(id) => {
            const target = state.layers.find((l) => l.id === id);
            if (target) handleUpdateLayer(id, { locked: !target.locked });
          }}
          onRenameLayer={(id, name) => handleUpdateLayer(id, { name })}
          onDuplicateLayer={handleDuplicateLayer}
          onDeleteLayer={handleDeleteLayer}
          onReorderLayers={handleReorderLayers}
          onMoveLayerStep={(id, delta) =>
            handleMoveZIndex(id, delta > 0 ? 'forward' : 'backward')
          }
        />

        <KonvaStage
          ref={stageRef}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          backgroundColor={state.backgroundColor}
          transparentBackground={state.transparentBackground}
          layers={state.layers}
          selectedLayerId={state.selectedLayerId}
          adjustments={state.adjustments}
          bypassAdjustments={showBefore}
          theme={state.theme}
          snapEnabled={state.snapEnabled}
          showGrid={state.showGrid}
          onToggleSnap={() =>
            setProjectState((prev) => ({ ...prev, snapEnabled: !prev.snapEnabled }))
          }
          onToggleGrid={() =>
            setProjectState((prev) => ({ ...prev, showGrid: !prev.showGrid }))
          }
          onSelectLayer={(id) =>
            setProjectState((prev) => ({ ...prev, selectedLayerId: id }))
          }
          onBeginInteraction={beginInteraction}
          onUpdateLayerLive={(id, patch) => handleUpdateLayer(id, patch, false)}
          onCommitInteraction={commitInteraction}
          onCommitLayerPatch={(id, patch) => handleUpdateLayer(id, patch, true)}
          onDropFiles={(files) => void importImageFiles(files, false)}
          onUploadImageClick={() => imageInputRef.current?.click()}
          onOpenStockPhotos={() => setStockPickerOpen(true)}
        />

        <PropertiesPanel
          collapsed={rightCollapsed}
          onToggleCollapsed={() => setRightCollapsed((v) => !v)}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          backgroundColor={state.backgroundColor}
          transparentBackground={state.transparentBackground}
          snapEnabled={state.snapEnabled}
          showGrid={state.showGrid}
          exportQuality={state.exportQuality}
          layers={state.layers}
          selectedLayer={selectedLayer}
          brandFonts={activeKit.fonts}
          onUpdateDocument={(patch) => {
            commitDocChange((prev) => ({
              ...prev,
              ...patch,
            }));
            if (patch.docWidth || patch.docHeight) {
              window.requestAnimationFrame(() =>
                stageRef.current?.fitToScreen(
                  patch.docWidth ?? state.docWidth,
                  patch.docHeight ?? state.docHeight,
                ),
              );
            }
          }}
          onBeginEdit={beginInteraction}
          onUpdateLayer={handleUpdateLayer}
          onDuplicateLayer={handleDuplicateLayer}
          onDeleteLayer={handleDeleteLayer}
          onMoveZIndex={handleMoveZIndex}
          onReplaceImageClick={() => replaceImageInputRef.current?.click()}
          onExportPng={() => handleExport('image/png')}
          onExportJpg={() => handleExport('image/jpeg')}
          onSaveJson={handleSaveJson}
          onLoadJsonClick={() => jsonInputRef.current?.click()}
        />
      </div>

      <LazyStockPhotoPicker
        variant="drawer"
        open={stockPickerOpen}
        onClose={() => setStockPickerOpen(false)}
        onSelectPhoto={handleSelectStockPhoto}
        title="Stock Photo Library"
        subtitle="Open on Photo stage for WebGL2 LUTs, adjustments & Remove BG"
      />

      {toast && (
        <div className="photo-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
